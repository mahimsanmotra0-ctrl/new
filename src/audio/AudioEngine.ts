/**
 * AbleMini Pi Audio OS - Precision Audio Engine & WebAudio DSP
 * Supports polyphonic synthesis, audio sample playback, simple effects, and WAV rendering
 */

import { DrumPad, ProjectState, Track } from '../types/daw';
import { SoundfontManager } from './SoundfontManager';
import { EffectNodeChain, MODULAR_EFFECTS_REGISTRY } from './ModularEffectsRack';
import { getTrackAudioClips } from '../utils/timelineClips';

export class AudioEngine {
  private static instance: AudioEngine;
  private ctx: AudioContext | null = null;
  private initPromise: Promise<AudioContext> | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private masterGain: GainNode | null = null;
  private masterLimiter: DynamicsCompressorNode | null = null;
  private masterAnalyser: AnalyserNode | null = null;
  private playbackStartTime: number = 0;
  private startPlaybackBeat: number = 0;
  private pendingTracks: Map<string, Track> = new Map();
  public onContextInitialized?: (ctx: AudioContext) => void;

  // Track nodes: trackId -> { input, output, panner, filter, driveGain, shaper, delay, delayFeedback, delayGain, reverb, reverbGain, compressor }
  private trackNodes: Map<
    string,
    {
      input: GainNode;
      output: GainNode;
      panner: StereoPannerNode;
      filter: BiquadFilterNode;
      driveGain: GainNode;
      shaper: WaveShaperNode;
      delay: DelayNode;
      delayFeedback: GainNode;
      delayGain: GainNode;
      reverb: ConvolverNode;
      reverbGain: GainNode;
      compressor: DynamicsCompressorNode;
    }
  > = new Map();

  // Buffer cache: bufferId -> AudioBuffer
  private audioBuffers: Map<string, AudioBuffer> = new Map();

  // Active voice oscillators: key -> nodes
  private activeVoices: Map<
    string,
    { osc: OscillatorNode; gain: GainNode; filter: BiquadFilterNode; osc2?: OscillatorNode; osc2Gain?: GainNode }
  > = new Map();

  // Active sample buffer voices (chromatic simpler in piano roll): key -> { source, gain }
  private activeSampleVoices: Map<string, { source: AudioBufferSourceNode; gain: GainNode }> = new Map();

  // Active buffer playback sources
  private activeBufferSources: AudioBufferSourceNode[] = [];

  // Timeline playback state
  private isPlaying: boolean = false;
  private currentBeat: number = 0;
  private bpm: number = 128.0;
  private loopStartBeat: number = 0;
  private loopEndBeat: number = 32;
  private isLooping: boolean = true;
  private metronomeEnabled: boolean = false;

  private timerWorkerId: number | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private impulseBuffer: AudioBuffer | null = null;

  // Callbacks
  public onBeatTick?: (beat: number, barNumber: number, quarterBeat: number, sixteenth: number) => void;
  public onPlaybackStateChange?: (isPlaying: boolean) => void;
  public onEngineStatusChange?: (status: { isWasmActive: boolean; engineType: string }) => void;
  private isWasmActive: boolean = false;

  public getEngineStatus(): { isWasmActive: boolean; engineType: string } {
    return {
      isWasmActive: this.isWasmActive,
      engineType: this.isWasmActive ? 'Rust / WebAssembly SIMD' : 'WebAudio AudioWorklet',
    };
  }

  private constructor() {}

  public static getInstance(): AudioEngine {
    if (!AudioEngine.instance) {
      AudioEngine.instance = new AudioEngine();
    }
    return AudioEngine.instance;
  }

  public async initContext(): Promise<AudioContext> {
    if (!this.ctx) {
      const AudioCtxClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtxClass({ latencyHint: 'interactive' });

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(0.85, this.ctx.currentTime);

      // Studio Brickwall Limiter: prevents DAC clipping and digital cracking on chords
      this.masterLimiter = this.ctx.createDynamicsCompressor();
      this.masterLimiter.threshold.setValueAtTime(-1.0, this.ctx.currentTime);
      this.masterLimiter.knee.setValueAtTime(3.0, this.ctx.currentTime);
      this.masterLimiter.ratio.setValueAtTime(16.0, this.ctx.currentTime);
      this.masterLimiter.attack.setValueAtTime(0.002, this.ctx.currentTime);
      this.masterLimiter.release.setValueAtTime(0.08, this.ctx.currentTime);

      this.masterAnalyser = this.ctx.createAnalyser();
      this.masterAnalyser.fftSize = 256;
      this.masterAnalyser.smoothingTimeConstant = 0.8;

      this.masterGain.connect(this.masterLimiter);
      this.masterLimiter.connect(this.masterAnalyser);
      this.masterAnalyser.connect(this.ctx.destination);

      this.initNoiseBuffer();
      this.initReverbImpulse();
      this.initDefaultBuffers();

      // Register any tracks that were created before AudioContext existed
      this.pendingTracks.forEach((trk) => {
        this.registerTrack(trk);
      });

      this.onContextInitialized?.(this.ctx);
    }

    if (this.ctx.state === 'suspended') {
      if (!this.initPromise) {
        this.initPromise = this.ctx.resume().then(() => {
          this.initPromise = null;
          return this.ctx!;
        }).catch(() => {
          this.initPromise = null;
          return this.ctx!;
        });
      }
      await this.initPromise;
    }

    return this.ctx;
  }

  public getContext(): AudioContext | null {
    return this.ctx;
  }

  public getAudioBuffer(id: string): AudioBuffer | undefined {
    return this.audioBuffers.get(id);
  }

  public hasAudioBuffer(id: string): boolean {
    return this.audioBuffers.has(id);
  }

  public storeAudioBuffer(id: string, buffer: AudioBuffer) {
    this.audioBuffers.set(id, buffer);
  }

  private initDefaultBuffers() {
    if (!this.ctx) return;
    if (!this.audioBuffers.has('default_sampler')) {
      const rate = this.ctx.sampleRate;
      const length = Math.floor(rate * 1.6);
      const buffer = this.ctx.createBuffer(2, length, rate);
      const left = buffer.getChannelData(0);
      const right = buffer.getChannelData(1);
      const baseFreq = 261.63; // C4

      for (let i = 0; i < length; i++) {
        const t = i / rate;
        const env = Math.exp(-t * 2.8);
        const harm1 = Math.sin(2 * Math.PI * baseFreq * t);
        const harm2 = 0.35 * Math.sin(2 * Math.PI * baseFreq * 2 * t) * Math.exp(-t * 3.5);
        const harm3 = 0.15 * Math.sin(2 * Math.PI * baseFreq * 3 * t) * Math.exp(-t * 4.5);
        const val = (harm1 + harm2 + harm3) * env * 0.7;
        left[i] = val;
        right[i] = val;
      }
      this.audioBuffers.set('default_sampler', buffer);
    }

    if (!this.audioBuffers.has('default_drums')) {
      const rate = this.ctx.sampleRate;
      const length = Math.floor(rate * 2.0);
      const buffer = this.ctx.createBuffer(2, length, rate);
      const left = buffer.getChannelData(0);
      const right = buffer.getChannelData(1);

      for (let i = 0; i < length; i++) {
        const t = i / rate;
        let s = 0;
        [0, 1.0].forEach((kT) => {
          if (t >= kT && t < kT + 0.3) {
            const dt = t - kT;
            s += Math.sin(2 * Math.PI * (120 - dt * 250) * dt) * Math.exp(-dt * 15) * 0.7;
          }
        });
        [0.5, 1.5].forEach((sT) => {
          if (t >= sT && t < sT + 0.25) {
            const dt = t - sT;
            s += (Math.random() * 2 - 1) * Math.exp(-dt * 16) * 0.45;
          }
        });
        for (let h = 0; h < 8; h++) {
          const hT = h * 0.25;
          if (t >= hT && t < hT + 0.08) {
            const dt = t - hT;
            s += (Math.random() * 2 - 1) * Math.exp(-dt * 45) * 0.25;
          }
        }
        left[i] = Math.max(-1, Math.min(1, s));
        right[i] = left[i];
      }
      this.audioBuffers.set('default_drums', buffer);
    }
  }

  private initNoiseBuffer() {
    if (!this.ctx) return;
    const bufferSize = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const output = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      output[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
  }

  private initReverbImpulse() {
    if (!this.ctx) return;
    const rate = this.ctx.sampleRate;
    const length = rate * 1.5;
    const impulse = this.ctx.createBuffer(2, length, rate);
    const left = impulse.getChannelData(0);
    const right = impulse.getChannelData(1);
    const decay = 2.0;

    for (let i = 0; i < length; i++) {
      const n = i / length;
      const factor = Math.exp(-n * decay);
      left[i] = (Math.random() * 2 - 1) * factor;
      right[i] = (Math.random() * 2 - 1) * factor;
    }
    this.impulseBuffer = impulse;
  }

  public setMasterVolume(val: number) {
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(Math.max(0, Math.min(1.5, val)), this.ctx.currentTime, 0.02);
    }
  }

  public getMasterPeakLevels(): { left: number; right: number } {
    if (!this.masterAnalyser) return { left: 0, right: 0 };
    const data = new Uint8Array(this.masterAnalyser.frequencyBinCount);
    this.masterAnalyser.getByteTimeDomainData(data);

    let maxVal = 0;
    for (let i = 0; i < data.length; i++) {
      const val = Math.abs(data[i] - 128);
      if (val > maxVal) maxVal = val;
    }
    const peak = maxVal / 128;
    return {
      left: Math.min(100, Math.round(peak * 100)),
      right: Math.min(100, Math.round(peak * 96)),
    };
  }

  public registerTrack(track: Track) {
    this.pendingTracks.set(track.id, track);
    if (!this.ctx || !this.masterGain) return;

    let nodes = this.trackNodes.get(track.id);
    if (!nodes) {
      const input = this.ctx.createGain();
      const output = this.ctx.createGain();
      const panner = this.ctx.createStereoPanner();

      // 1. Multi-mode Filter (Cutoff + Resonance)
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = track.fx.filterCutoff || 16000;
      filter.Q.value = track.fx.resonance ?? 1;

      // 2. Drive / Distortion Saturation
      const shaper = this.ctx.createWaveShaper();
      const curve = new Float32Array(512);
      const k = (track.fx.drive || 0.2) * 8;
      const deg = Math.PI / 180;
      for (let i = 0; i < 512; i++) {
        const x = (i * 2) / 512 - 1;
        curve[i] = ((3 + k) * x * 20 * deg) / (Math.PI + k * Math.abs(x));
      }
      shaper.curve = curve as any;
      const driveGain = this.ctx.createGain();
      driveGain.gain.value = track.fx.drive || 0;

      // 3. Stereo Feedback Delay (Echo)
      const delay = this.ctx.createDelay(2.0);
      delay.delayTime.value = track.fx.delayTime || 0.28;
      const delayFeedback = this.ctx.createGain();
      delayFeedback.gain.value = 0.38;
      const delayGain = this.ctx.createGain();
      delayGain.gain.value = track.fx.delayMix || 0;

      // 4. Studio Convolver Reverb
      const reverb = this.ctx.createConvolver();
      if (this.impulseBuffer) {
        reverb.buffer = this.impulseBuffer;
      }
      const reverbGain = this.ctx.createGain();
      reverbGain.gain.value = track.fx.reverbMix || 0;

      // 5. Punch Dynamics Compressor
      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -18;
      compressor.knee.value = 12;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.15;

      // Routing: Input -> Filter -> [Drive & Clean] -> Compressor -> [Reverb & Delay & Dry] -> Output -> Panner -> Master
      input.connect(filter);
      
      // Filter to Shaper Drive
      filter.connect(shaper);
      shaper.connect(driveGain);
      driveGain.connect(compressor);
      filter.connect(compressor);

      // Compressor to Delay loop
      compressor.connect(delay);
      delay.connect(delayFeedback);
      delayFeedback.connect(delay);
      delay.connect(delayGain);
      delayGain.connect(output);

      // Compressor to Reverb
      compressor.connect(reverb);
      reverb.connect(reverbGain);
      reverbGain.connect(output);

      // Compressor Dry to Output
      compressor.connect(output);

      output.connect(panner);
      panner.connect(this.masterGain);

      nodes = {
        input,
        output,
        panner,
        filter,
        driveGain,
        shaper,
        delay,
        delayFeedback,
        delayGain,
        reverb,
        reverbGain,
        compressor,
      };
      this.trackNodes.set(track.id, nodes);
    }

    const now = this.ctx.currentTime;
    nodes.output.gain.setTargetAtTime(track.mute ? 0 : track.volume, now, 0.02);
    nodes.panner.pan.setTargetAtTime(track.pan, now, 0.02);
    nodes.filter.frequency.setTargetAtTime(track.fx.filterCutoff || 16000, now, 0.02);
    nodes.filter.Q.setTargetAtTime(track.fx.resonance ?? 1, now, 0.02);
    nodes.reverbGain.gain.setTargetAtTime(track.fx.reverbMix || 0, now, 0.02);
    nodes.delayGain.gain.setTargetAtTime(track.fx.delayMix || 0, now, 0.02);
    nodes.delay.delayTime.setTargetAtTime(track.fx.delayTime || 0.28, now, 0.02);
    nodes.driveGain.gain.setTargetAtTime(track.fx.drive || 0, now, 0.02);

    if (track.fx.compression !== undefined) {
      nodes.compressor.threshold.setTargetAtTime(-8 - (track.fx.compression * 28), now, 0.02);
      nodes.compressor.ratio.setTargetAtTime(1 + (track.fx.compression * 12), now, 0.02);
    }
  }

  public unregisterTrack(trackId: string) {
    this.pendingTracks.delete(trackId);
    const nodes = this.trackNodes.get(trackId);
    if (nodes) {
      nodes.output.disconnect();
      this.trackNodes.delete(trackId);
    }
  }

  public getTrackInput(trackId: string): GainNode | null {
    const nodes = this.trackNodes.get(trackId);
    return nodes ? nodes.input : this.masterGain;
  }

  /**
   * Polyphonic Note Synthesis & Real Instruments (Piano, Rhodes, Pluck, Lead, Bass, Pad)
   */
  public noteOn(pitch: number, velocity: number = 100, track: Track, time: number = 0) {
    if (!this.ctx) {
      void this.initContext();
    }
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!this.trackNodes.has(track.id)) {
      this.registerTrack(track);
    }

    const now = time > 0 ? time : this.ctx.currentTime;
    const dest = this.getTrackInput(track.id) || this.masterGain;
    if (!dest) return;

    const key = `${track.id}_${pitch}`;
    this.noteOff(pitch, track.id, now);

    // 0. Drum Kit Sequencer: plays corresponding drum pad from Drum Rack
    if (track.instrumentType === 'drums' || (track.drumPads && track.drumPads.length > 0)) {
      const pads = track.drumPads || [];
      const gmPitchToPadIdx: Record<number, number> = {
        36: 0, 35: 14, 38: 1, 40: 1, 39: 2, 42: 3, 44: 3, 46: 4,
        41: 5, 43: 5, 45: 6, 47: 7, 49: 8, 51: 9, 54: 10, 37: 11,
        56: 12, 58: 13, 60: 15,
      };
      let pad = pads.find((p) => p.id === pitch - 36);
      if (!pad && gmPitchToPadIdx[pitch] !== undefined && pads[gmPitchToPadIdx[pitch]]) {
        pad = pads[gmPitchToPadIdx[pitch]];
      }
      if (!pad && pitch >= 36 && pitch < 36 + pads.length) {
        pad = pads[pitch - 36];
      }
      if (!pad && pads.length > 0) {
        pad = pads[pitch % pads.length];
      }
      if (pad) {
        this.triggerDrumPad(pad, track.id, now);
        return;
      }
    }

    // 0.5 Soundfont 30+ Instruments Engine
    if (track.soundfontInstrumentId) {
      const sfInst = SoundfontManager.getInstance().getInstrumentById(track.soundfontInstrumentId);
      if (sfInst) {
        SoundfontManager.getInstance().playNote(this.ctx, dest, sfInst, pitch, velocity, 0.5, now);
        return;
      }
    }

    // 1. Chromatic Sampler / Audio-Track Note Instrument: plays loaded audio sample pitched to piano roll note
    const firstAudioClip = getTrackAudioClips(track)[0];
    const effectiveSampleBufferId =
      track.sampleBufferId && this.audioBuffers.has(track.sampleBufferId)
        ? track.sampleBufferId
        : track.type === 'audio' && firstAudioClip?.bufferId && this.audioBuffers.has(firstAudioClip.bufferId)
        ? firstAudioClip.bufferId
        : undefined;

    if (effectiveSampleBufferId) {
      const buffer = this.audioBuffers.get(effectiveSampleBufferId)!;
      const source = this.ctx.createBufferSource();
      source.buffer = buffer;

      // C4 (MIDI pitch 60) is the base pitch 1.0x + optional pitch transpose
      const semitonesOffset = (track.fx.pitchSemitones ?? track.samplePitchSemitones ?? 0);
      const pitchRatio = Math.pow(2, (pitch - 60 + semitonesOffset) / 12);
      source.playbackRate.setValueAtTime(pitchRatio, now);

      const gain = this.ctx.createGain();
      const peakGain = (velocity / 127) * (track.volume || 0.85);
      const attack = Math.max(0.005, track.attack || 0.01);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(peakGain, now + attack);

      source.connect(gain);
      gain.connect(dest);

      const trimStartNorm = track.sampleTrimStart ?? firstAudioClip?.trimStart ?? 0;
      const trimEndNorm = track.sampleTrimEnd ?? firstAudioClip?.trimEnd ?? 1;
      const startSec = trimStartNorm * buffer.duration;
      const durSec = Math.max(0.02, (trimEndNorm - trimStartNorm) * buffer.duration);

      source.start(now, startSec, durSec);
      this.activeBufferSources.push(source);

      // Track active sample voice for smooth noteOff release
      if ((track.samplePlaybackMode ?? 'classic') !== 'oneshot') {
        this.activeSampleVoices.set(key, { source, gain });
      }
      return;
    }

    // 2. Real Instruments & Polyphonic Synthesizer
    const synthPitchOffset = track.fx.pitchSemitones ?? 0;
    const freq = 440 * Math.pow(2, (pitch + synthPitchOffset - 69) / 12);
    const osc = this.ctx.createOscillator();
    let osc2: OscillatorNode | undefined;
    let osc2Gain: GainNode | undefined;
    const gain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();

    const instType = track.instrumentType || 'piano';
    const peakGain = (velocity / 127) * 0.45;

    if (track.activeVstInstrument) {
      const vst = track.activeVstInstrument;
      const p = vst.parameters;
      if (vst.pluginId === 'vst_analog_synth') {
        const waveIdx = Math.round(p.oscWave ?? 0);
        const waves: OscillatorType[] = ['sawtooth', 'square', 'triangle', 'sine'];
        osc.type = waves[waveIdx] || 'sawtooth';
        osc.frequency.setValueAtTime(freq, now);

        // Sub / Detuned second osc
        osc2 = this.ctx.createOscillator();
        osc2.type = 'sawtooth';
        const detuneCents = p.detune ?? 12;
        osc2.frequency.setValueAtTime(freq * Math.pow(2, detuneCents / 1200), now);
        osc2Gain = this.ctx.createGain();
        osc2Gain.gain.setValueAtTime(p.subOsc ?? 0.35, now);
        osc2.connect(osc2Gain);
        osc2Gain.connect(filter);
        osc2.start(now);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(p.cutoff ?? 3500, now);
        filter.Q.setValueAtTime(p.resonance ?? 4.5, now);

        const attack = Math.max(0.005, p.attack ?? 0.015);
        const decay = Math.max(0.01, p.decay ?? 0.35);
        const sustain = Math.max(0.05, Math.min(1.0, p.sustain ?? 0.65));

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(peakGain, now + attack);
        gain.gain.linearRampToValueAtTime(peakGain * sustain, now + attack + decay);
      } else if (vst.pluginId === 'vst_acid_bassline') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, now);

        filter.type = 'lowpass';
        const baseCutoff = p.cutoff ?? 850;
        const envMod = p.envMod ?? 0.75;
        filter.frequency.setValueAtTime(baseCutoff + envMod * 3000, now);
        filter.frequency.exponentialRampToValueAtTime(baseCutoff, now + Math.max(0.05, p.decay ?? 0.2));
        filter.Q.setValueAtTime(p.resonance ?? 9.5, now);

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(peakGain * (1.0 + (p.accent ?? 0.5) * 0.4), now + 0.005);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + Math.max(0.05, p.decay ?? 0.2) + 0.1);
      } else if (vst.pluginId === 'vst_fm_modular') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);

        // FM Modulator operator
        osc2 = this.ctx.createOscillator();
        osc2.type = 'sine';
        const ratio = p.fmHarmonicRatio ?? 2.0;
        osc2.frequency.setValueAtTime(freq * ratio, now);
        osc2Gain = this.ctx.createGain();
        const modDepth = (p.fmModIndex ?? 3.2) * freq;
        osc2Gain.gain.setValueAtTime(modDepth, now);
        osc2Gain.gain.exponentialRampToValueAtTime(Math.max(1, modDepth * 0.1), now + Math.max(0.1, p.decay ?? 0.6));
        osc2.connect(osc2Gain);
        osc2Gain.connect(osc.frequency);
        osc2.start(now);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(p.brightness ?? 5000, now);

        const attack = Math.max(0.005, p.attack ?? 0.008);
        const decay = Math.max(0.01, p.decay ?? 0.6);
        const sustain = Math.max(0.05, Math.min(1.0, p.sustain ?? 0.3));

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(peakGain, now + attack);
        gain.gain.linearRampToValueAtTime(peakGain * sustain, now + attack + decay);

      } else if (vst.pluginId === 'vst_vital_serum' || vst.pluginId === 'vst_serum_wavetable' || vst.pluginId === 'vst_vital_synth') {
        // Vital / Serum Wavetable Synthesizer Engine
        const wtPos = Math.max(0, Math.min(100, p.wtPos ?? 25));
        // Morph wave: 0-25: Sine/Tri, 25-50: Saw, 50-75: Square, 75-100: Pulse/Acid
        if (wtPos < 25) {
          osc.type = wtPos < 12 ? 'sine' : 'triangle';
        } else if (wtPos < 60) {
          osc.type = 'sawtooth';
        } else {
          osc.type = 'square';
        }
        osc.frequency.setValueAtTime(freq, now);

        // Unison Detuned 2nd Oscillator
        const unisonDetune = p.unisonDetune ?? 16;
        osc2 = this.ctx.createOscillator();
        osc2.type = 'sawtooth';
        osc2.frequency.setValueAtTime(freq * Math.pow(2, unisonDetune / 1200), now);
        osc2Gain = this.ctx.createGain();
        osc2Gain.gain.setValueAtTime(0.5, now);
        osc2.connect(osc2Gain);
        osc2Gain.connect(filter);
        osc2.start(now);

        // Sub Oscillator (1 octave down)
        const subLevel = p.subOsc ?? 0.3;
        if (subLevel > 0.05) {
          const subOscNode = this.ctx.createOscillator();
          subOscNode.type = 'sine';
          subOscNode.frequency.setValueAtTime(freq * 0.5, now);
          const subGain = this.ctx.createGain();
          subGain.gain.setValueAtTime(subLevel * 0.7, now);
          subOscNode.connect(subGain);
          subGain.connect(filter);
          subOscNode.start(now);
          subOscNode.stop(now + 4);
        }

        filter.type = (p.filterType === 1 ? 'highpass' : p.filterType === 2 ? 'bandpass' : 'lowpass') as BiquadFilterType;
        filter.frequency.setValueAtTime(p.cutoff ?? 4200, now);
        filter.Q.setValueAtTime(p.resonance ?? 4.0, now);

        const attack = Math.max(0.003, p.attack ?? 0.012);
        const decay = Math.max(0.01, p.decay ?? 0.4);
        const sustain = Math.max(0.05, Math.min(1.0, p.sustain ?? 0.7));

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(peakGain * (1.0 + (p.drive ?? 0.2) * 0.3), now + attack);
        gain.gain.linearRampToValueAtTime(peakGain * sustain, now + attack + decay);
      } else if (vst.pluginId === 'vst_surge_xt') {
        // Surge XT Hybrid Synth Engine
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, now);

        osc2 = this.ctx.createOscillator();
        osc2.type = 'square';
        osc2.frequency.setValueAtTime(freq * 1.006, now);
        osc2Gain = this.ctx.createGain();
        osc2Gain.gain.setValueAtTime(0.4, now);
        osc2.connect(osc2Gain);
        osc2Gain.connect(filter);
        osc2.start(now);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(p.cutoff ?? 3800, now);
        filter.Q.setValueAtTime(p.resonance ?? 5.0, now);

        const attack = Math.max(0.004, p.attack ?? 0.01);
        const decay = Math.max(0.01, p.decay ?? 0.35);
        const sustain = Math.max(0.05, Math.min(1.0, p.sustain ?? 0.6));

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(peakGain, now + attack);
        gain.gain.linearRampToValueAtTime(peakGain * sustain, now + attack + decay);
      }
    } else if (instType === 'piano') {
      // Acoustic Grand Piano: rich fundamental triangle + soft octave overtone
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);

      osc2 = this.ctx.createOscillator();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(freq * 2, now); // 2nd harmonic
      osc2Gain = this.ctx.createGain();
      osc2Gain.gain.setValueAtTime(0.22, now);
      osc2.connect(osc2Gain);
      osc2Gain.connect(filter);
      osc2.start(now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(Math.min(12000, 2400 + freq * 2), now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peakGain, now + 0.004);
      gain.gain.exponentialRampToValueAtTime(peakGain * 0.4, now + 0.35);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.5);
    } else if (instType === 'rhodes') {
      // Electric Piano / Rhodes: pure sine + bell tine chime
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);

      osc2 = this.ctx.createOscillator();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(freq * 3, now); // chime harmonic
      osc2Gain = this.ctx.createGain();
      osc2Gain.gain.setValueAtTime(0.18, now);
      osc2Gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
      osc2.connect(osc2Gain);
      osc2Gain.connect(filter);
      osc2.start(now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(4500, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peakGain * 0.9, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(peakGain * 0.35, now + 0.6);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.2);
    } else if (instType === 'pluck') {
      // Acoustic Pluck / Guitar: plucked string transient with fast decaying filter
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(6500, now);
      filter.frequency.exponentialRampToValueAtTime(800, now + 0.25);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peakGain, now + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.65);
    } else {
      // Standard Subtractive (Lead, Bass, Pad, Keys)
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(track.fx.filterCutoff || 4000, now);
      osc.type = track.waveform || 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);

      const attack = Math.max(0.005, track.attack || 0.02);
      const decay = Math.max(0.01, track.decay || 0.12);
      const sustain = Math.max(0.05, Math.min(1.0, track.sustain ?? 0.7));

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peakGain, now + attack);
      gain.gain.linearRampToValueAtTime(peakGain * sustain, now + attack + decay);
    }

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    osc.start(now);
    this.activeVoices.set(key, { osc, gain, filter, osc2, osc2Gain });
  }

  public noteOff(pitch: number, trackId: string, time: number = 0, releaseTime: number = 0.15) {
    if (!this.ctx) return;
    const now = time > 0 ? time : this.ctx.currentTime;
    const key = `${trackId}_${pitch}`;

    if (this.workletNode) {
      try {
        this.workletNode.port.postMessage({
          type: 'note-off',
          id: key,
        });
      } catch {
        // ignore
      }
    }

    // Smooth release for chromatic sample voices
    const sampleVoice = this.activeSampleVoices.get(key);
    if (sampleVoice) {
      const rel = Math.max(0.03, releaseTime || 0.15);
      try {
        sampleVoice.gain.gain.cancelScheduledValues(now);
        sampleVoice.gain.gain.setTargetAtTime(0.00001, now, rel * 0.35);
        sampleVoice.source.stop(now + rel * 1.5);
      } catch {
        // ignore
      }
      this.activeSampleVoices.delete(key);
    }

    // Smooth release for synth & VST instrument voices
    const voice = this.activeVoices.get(key);
    if (!voice) return;

    const rel = Math.max(0.03, releaseTime || 0.15);
    try {
      voice.gain.gain.cancelScheduledValues(now);
      voice.gain.gain.setTargetAtTime(0.00001, now, rel * 0.35);
      const stopTime = now + rel * 1.5;
      voice.osc.stop(stopTime);
      if (voice.osc2) {
        voice.osc2.stop(stopTime);
      }
    } catch {
      // ignore
    }
    this.activeVoices.delete(key);
  }

  /**
   * Drum synthesis & Drum Pad triggering for Drum Rack
   */
  public triggerDrumPad(pad: DrumPad, trackId: string, time: number = 0) {
    if (!this.ctx) return;
    const now = time > 0 ? time : this.ctx.currentTime;
    const dest = this.getTrackInput(trackId) || this.masterGain;
    if (!dest) return;

    if (pad.bufferId && this.audioBuffers.has(pad.bufferId)) {
      const buffer = this.audioBuffers.get(pad.bufferId)!;
      const source = this.ctx.createBufferSource();
      source.buffer = buffer;
      const pitchRatio = Math.pow(2, (pad.pitchSemitones || 0) / 12);
      source.playbackRate.setValueAtTime(pitchRatio, now);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(Math.max(0, Math.min(1.5, pad.volume || 1.0)), now);

      const panner = this.ctx.createStereoPanner();
      panner.pan.setValueAtTime(pad.pan || 0, now);

      source.connect(gain);
      gain.connect(panner);
      panner.connect(dest);

      const trimStartSec = (pad.trimStart || 0) * buffer.duration;
      const trimEndSec = (pad.trimEnd || 1) * buffer.duration;
      const durSec = Math.max(0.01, trimEndSec - trimStartSec);

      source.start(now, trimStartSec, durSec);
      this.activeBufferSources.push(source);
      return;
    }

    // Procedural drum synthesis
    this.triggerDrumSound(pad.soundType as any, trackId, now, pad.pitchSemitones, pad.volume);
  }

  public triggerDrumSound(
    type: 'kick' | 'snare' | 'clap' | 'hihat' | 'openhat' | 'tom' | 'crash' | 'ride' | 'rimshot' | 'shaker' | 'bass808' | 'perc',
    trackId: string,
    time: number = 0,
    pitchSemitones: number = 0,
    vol: number = 1.0
  ) {
    if (!this.ctx) return;
    const now = time > 0 ? time : this.ctx.currentTime;
    const dest = this.getTrackInput(trackId) || this.masterGain;
    if (!dest) return;

    const pitchMul = Math.pow(2, (pitchSemitones || 0) / 12);
    const gainMul = Math.max(0.1, Math.min(1.5, vol || 1.0));

    if (type === 'kick') {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.frequency.setValueAtTime(145 * pitchMul, now);
      osc.frequency.exponentialRampToValueAtTime(45 * pitchMul, now + 0.08);
      osc.frequency.exponentialRampToValueAtTime(35 * pitchMul, now + 0.35);
      gain.gain.setValueAtTime(0.85 * gainMul, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.38);
    } else if (type === 'bass808') {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(75 * pitchMul, now);
      osc.frequency.exponentialRampToValueAtTime(40 * pitchMul, now + 0.15);
      gain.gain.setValueAtTime(0.9 * gainMul, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.7);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.75);
    } else if (type === 'snare') {
      const osc = this.ctx.createOscillator();
      const oscGain = this.ctx.createGain();
      osc.frequency.setValueAtTime(190 * pitchMul, now);
      osc.frequency.exponentialRampToValueAtTime(100 * pitchMul, now + 0.07);
      oscGain.gain.setValueAtTime(0.5 * gainMul, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(oscGain);
      oscGain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.14);

      if (this.noiseBuffer) {
        const noise = this.ctx.createBufferSource();
        noise.buffer = this.noiseBuffer;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'highpass';
        filter.frequency.setValueAtTime(1200 * pitchMul, now);
        const noiseGain = this.ctx.createGain();
        noiseGain.gain.setValueAtTime(0.65 * gainMul, now);
        noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        noise.connect(filter);
        filter.connect(noiseGain);
        noiseGain.connect(dest);
        noise.start(now);
        noise.stop(now + 0.25);
      }
    } else if (type === 'clap') {
      if (this.noiseBuffer) {
        [0, 0.012, 0.024, 0.036].forEach((offset, idx) => {
          const noise = this.ctx!.createBufferSource();
          noise.buffer = this.noiseBuffer;
          const filter = this.ctx!.createBiquadFilter();
          filter.type = 'bandpass';
          filter.frequency.setValueAtTime(1100 * pitchMul, now + offset);
          const gain = this.ctx!.createGain();
          const pGain = (idx === 3 ? 0.7 : 0.4) * gainMul;
          gain.gain.setValueAtTime(pGain, now + offset);
          gain.gain.exponentialRampToValueAtTime(0.001, now + offset + (idx === 3 ? 0.2 : 0.04));
          noise.connect(filter);
          filter.connect(gain);
          gain.connect(dest);
          noise.start(now + offset);
          noise.stop(now + offset + 0.25);
        });
      }
    } else if (type === 'hihat') {
      if (this.noiseBuffer) {
        const noise = this.ctx.createBufferSource();
        noise.buffer = this.noiseBuffer;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'highpass';
        filter.frequency.setValueAtTime(8500 * pitchMul, now);
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.55 * gainMul, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
        noise.connect(filter);
        filter.connect(gain);
        gain.connect(dest);
        noise.start(now);
        noise.stop(now + 0.09);
      }
    } else if (type === 'openhat' || type === 'crash' || type === 'ride') {
      if (this.noiseBuffer) {
        const noise = this.ctx.createBufferSource();
        noise.buffer = this.noiseBuffer;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime((type === 'crash' ? 5000 : 7500) * pitchMul, now);
        const gain = this.ctx.createGain();
        const dur = type === 'crash' ? 0.9 : 0.38;
        gain.gain.setValueAtTime(0.6 * gainMul, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
        noise.connect(filter);
        filter.connect(gain);
        gain.connect(dest);
        noise.start(now);
        noise.stop(now + dur + 0.05);
      }
    } else if (type === 'tom') {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.frequency.setValueAtTime(160 * pitchMul, now);
      osc.frequency.exponentialRampToValueAtTime(70 * pitchMul, now + 0.2);
      gain.gain.setValueAtTime(0.65 * gainMul, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.28);
    } else {
      // Shaker / Rimshot / Perc
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.frequency.setValueAtTime(650 * pitchMul, now);
      gain.gain.setValueAtTime(0.4 * gainMul, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 0.1);
    }
  }

  /**
   * Play decoded audio buffer with precise offset and duration clipping
   */
  public playAudioBuffer(
    bufferId: string,
    trackId: string,
    time: number = 0,
    offsetSec: number = 0,
    durationSec?: number,
    pitchSemitones: number = 0,
    clipVolume: number = 1.0
  ): AudioBufferSourceNode | undefined {
    if (!this.ctx || !this.audioBuffers.has(bufferId)) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    const buffer = this.audioBuffers.get(bufferId)!;
    const dest = this.getTrackInput(trackId) || this.masterGain;
    if (!dest) return;

    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    if (pitchSemitones !== 0) {
      source.playbackRate.setValueAtTime(Math.pow(2, pitchSemitones / 12), time > 0 ? time : this.ctx.currentTime);
    }

    const clipGain = this.ctx.createGain();
    clipGain.gain.setValueAtTime(Math.max(0, Math.min(1.5, clipVolume)), time > 0 ? time : this.ctx.currentTime);
    source.connect(clipGain);
    clipGain.connect(dest);

    const startAt = time > 0 ? time : this.ctx.currentTime;
    const safeOffset = Math.max(0, Math.min(buffer.duration - 0.01, offsetSec));
    const maxDur = Math.max(0.02, buffer.duration - safeOffset);
    const playDur = durationSec !== undefined ? Math.max(0.02, Math.min(durationSec, maxDur)) : maxDur;

    source.start(startAt, safeOffset, playDur);
    this.activeBufferSources.push(source);
    return source;
  }

  /**
   * Decode any audio format (MP3, WAV, OGG, FLAC, AAC, M4A)
   */
  public async decodeAudioFile(file: File): Promise<{ bufferId: string; buffer: AudioBuffer; peaks: number[] }> {
    await this.initContext();
    const arrayBuffer = await file.arrayBuffer();
    const audioBuffer = await this.ctx!.decodeAudioData(arrayBuffer);
    const bufferId = `buf_${Date.now()}`;
    this.audioBuffers.set(bufferId, audioBuffer);
    const peaks = this.extractPeaks(audioBuffer, 100);
    return { bufferId, buffer: audioBuffer, peaks };
  }

  public extractPeaks(buffer: AudioBuffer, numPoints: number = 100): number[] {
    const data = buffer.getChannelData(0);
    const step = Math.ceil(data.length / numPoints);
    const peaks: number[] = [];

    for (let i = 0; i < numPoints; i++) {
      const start = i * step;
      let max = 0;
      for (let j = 0; j < step && start + j < data.length; j++) {
        const val = Math.abs(data[start + j]);
        if (val > max) max = val;
      }
      peaks.push(Math.round(max * 100) / 100);
    }
    return peaks;
  }

  /**
   * Crop / Cut Audio Buffer between normalized trimStart and trimEnd (0 to 1)
   */
  public cropAudioBuffer(bufferId: string, trimStart: number, trimEnd: number): { bufferId: string; buffer: AudioBuffer; peaks: number[] } | null {
    if (!this.ctx || !this.audioBuffers.has(bufferId)) return null;
    const orig = this.audioBuffers.get(bufferId)!;
    const startSample = Math.max(0, Math.floor(trimStart * orig.length));
    const endSample = Math.min(orig.length, Math.floor(trimEnd * orig.length));
    const newLen = Math.max(128, endSample - startSample);

    const cropped = this.ctx.createBuffer(orig.numberOfChannels, newLen, orig.sampleRate);
    for (let c = 0; c < orig.numberOfChannels; c++) {
      const src = orig.getChannelData(c);
      const dest = cropped.getChannelData(c);
      for (let i = 0; i < newLen; i++) {
        dest[i] = src[startSample + i];
      }
    }
    const newId = `buf_${Date.now()}`;
    this.audioBuffers.set(newId, cropped);
    const peaks = this.extractPeaks(cropped, 100);
    return { bufferId: newId, buffer: cropped, peaks };
  }

  /**
   * Reverse Audio Buffer
   */
  public reverseAudioBuffer(bufferId: string): { bufferId: string; buffer: AudioBuffer; peaks: number[] } | null {
    if (!this.ctx || !this.audioBuffers.has(bufferId)) return null;
    const orig = this.audioBuffers.get(bufferId)!;
    const reversed = this.ctx.createBuffer(orig.numberOfChannels, orig.length, orig.sampleRate);
    for (let c = 0; c < orig.numberOfChannels; c++) {
      const src = orig.getChannelData(c);
      const dest = reversed.getChannelData(c);
      for (let i = 0; i < orig.length; i++) {
        dest[i] = src[orig.length - 1 - i];
      }
    }
    const newId = `buf_${Date.now()}`;
    this.audioBuffers.set(newId, reversed);
    const peaks = this.extractPeaks(reversed, 100);
    return { bufferId: newId, buffer: reversed, peaks };
  }

  /**
   * Professional Studio Metronome (Ableton/Logic Pro style acoustic woodblock/clave click)
   */
  private triggerMetronome(isDownbeat: boolean, time: number) {
    if (!this.ctx || !this.metronomeEnabled || !this.masterGain) return;

    // Component 1: Resonant tonal woodblock ping
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();

    // High crisp acoustic click for downbeat (bar 1), warm wooden rim for offbeats (beats 2, 3, 4)
    const baseFreq = isDownbeat ? 2200 : 1200;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq * 1.4, time);
    osc.frequency.exponentialRampToValueAtTime(baseFreq, time + 0.003);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(baseFreq, time);
    filter.Q.setValueAtTime(3.5, time);

    const volume = isDownbeat ? 0.35 : 0.22;
    const clickDuration = isDownbeat ? 0.022 : 0.016;

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(volume, time + 0.001);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + clickDuration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    osc.start(time);
    osc.stop(time + clickDuration + 0.005);

    // Component 2: Subtle high-frequency wood stick acoustic impact transient
    const noiseLen = Math.floor(this.ctx.sampleRate * 0.003); // 3ms burst
    const noiseBuf = this.ctx.createBuffer(1, noiseLen, this.ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < noiseLen; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (noiseLen * 0.3));
    }
    const noiseSource = this.ctx.createBufferSource();
    noiseSource.buffer = noiseBuf;

    const noiseFilter = this.ctx.createBiquadFilter();
    noiseFilter.type = 'highpass';
    noiseFilter.frequency.setValueAtTime(isDownbeat ? 3500 : 2500, time);

    const noiseGain = this.ctx.createGain();
    noiseGain.gain.setValueAtTime(isDownbeat ? 0.15 : 0.08, time);
    noiseGain.gain.exponentialRampToValueAtTime(0.0001, time + 0.003);

    noiseSource.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(this.masterGain);

    noiseSource.start(time);
  }

  public setMetronome(enabled: boolean) {
    this.metronomeEnabled = enabled;
  }

  public isMetronomeOn(): boolean {
    return this.metronomeEnabled;
  }

  public setBpm(val: number) {
    this.bpm = Math.max(40, Math.min(240, val));
  }

  public setLoop(startBeat: number, endBeat: number, isLooping: boolean) {
    this.loopStartBeat = Math.max(0, startBeat);
    this.loopEndBeat = Math.max(this.loopStartBeat + 4, endBeat);
    this.isLooping = isLooping;
  }

  public setPlayheadBeat(beat: number) {
    this.currentBeat = Math.max(0, beat);
    this.startPlaybackBeat = this.currentBeat;
    if (this.ctx) {
      this.playbackStartTime = this.ctx.currentTime;
    }
  }

  public getPlayheadBeat(): number {
    return this.currentBeat;
  }

  /**
   * Microsecond precision continuous beat position for locked 60 FPS direct DOM playhead rendering
   */
  public getExactContinuousBeat(): number {
    if (!this.isPlaying || !this.ctx) return this.currentBeat;
    const elapsedSec = Math.max(0, this.ctx.currentTime - this.playbackStartTime);
    let beat = this.startPlaybackBeat + elapsedSec * (this.bpm / 60);
    if (this.isLooping && this.loopEndBeat > this.loopStartBeat) {
      const loopLen = this.loopEndBeat - this.loopStartBeat;
      if (beat >= this.loopEndBeat) {
        beat = this.loopStartBeat + ((beat - this.loopStartBeat) % loopLen);
      }
    }
    return Math.max(0, beat);
  }

  public isRunning(): boolean {
    return this.isPlaying;
  }

  /**
   * Timeline playback scheduler
   */
  public async startPlayback(getTracksCallback: () => Track[]) {
    await this.initContext();
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }

    if (this.isPlaying) return;
    this.isPlaying = true;
    this.playbackStartTime = this.ctx.currentTime;
    this.startPlaybackBeat = this.currentBeat;

    if (this.onPlaybackStateChange) {
      this.onPlaybackStateChange(true);
    }

    // Stop all active buffer sources before starting
    this.activeBufferSources.forEach((s) => {
      try {
        s.stop();
        s.disconnect();
      } catch {
        // ignore
      }
    });
    this.activeBufferSources = [];

    // Ensure all tracks have WebAudio routing nodes registered before triggering
    const currentStartBeat = this.currentBeat;
    const initialTracks = getTracksCallback();
    initialTracks.forEach((t) => {
      if (!this.trackNodes.has(t.id)) {
        this.registerTrack(t);
      }
    });

    const hasSoloTracks = initialTracks.some((t) => t.solo);

    // If starting playback directly in the middle of any audio clip, play the remaining section
    initialTracks.forEach((track) => {
      if (track.mute || (hasSoloTracks && !track.solo)) return;
      const clips = getTrackAudioClips(track);
      clips.forEach((clip) => {
        if (!clip.bufferId || !this.audioBuffers.has(clip.bufferId)) return;
        const clipStart = clip.startBeat || 0;
        const clipDur = clip.durationBeats || 4;
        if (currentStartBeat > clipStart && currentStartBeat < clipStart + clipDur) {
          const beatsIn = currentStartBeat - clipStart;
          const secIn = (beatsIn / (this.bpm || 120)) * 60;
          const remainingBeats = (clipStart + clipDur) - currentStartBeat;
          const remainingTimelineSec = (remainingBeats / (this.bpm || 120)) * 60;
          const buffer = this.audioBuffers.get(clip.bufferId)!;
          const trimStartSec = (clip.trimStart ?? 0) * buffer.duration;
          const trimEndSec = (clip.trimEnd ?? 1) * buffer.duration;
          const maxClipAudioSec = Math.max(0.02, trimEndSec - (trimStartSec + secIn));
          const playDur = Math.min(remainingTimelineSec, maxClipAudioSec);
          if (playDur > 0.02) {
            this.playAudioBuffer(
              clip.bufferId,
              track.id,
              this.ctx!.currentTime + 0.02,
              trimStartSec + secIn,
              playDur,
              (clip.pitchSemitones ?? 0) + (track.fx?.pitchSemitones ?? 0),
              clip.volume ?? 1
            );
          }
        }
      });
    });

    const stepSeconds = (60 / this.bpm) / 4; // 16th note in seconds
    let nextStepTime = this.ctx.currentTime + 0.03;
    let current16th = Math.floor(this.currentBeat * 4);

    const schedule = () => {
      if (!this.isPlaying || !this.ctx) return;

      // Ultra-smooth 120ms lookahead audio scheduling window: eliminates any thread jitter
      while (nextStepTime < this.ctx.currentTime + 0.12) {
        const beatPosition = current16th / 4;
        const barNumber = Math.floor(beatPosition / 4) + 1;
        const quarter = (Math.floor(beatPosition) % 4) + 1;
        const sixteenth = (current16th % 4) + 1;

        if (current16th % 4 === 0) {
          const isDownbeat = current16th % 16 === 0;
          this.triggerMetronome(isDownbeat, nextStepTime);
        }

        const schedTime = nextStepTime;
        const beatVal = beatPosition;
        setTimeout(() => {
          if (this.isPlaying && this.onBeatTick) {
            this.currentBeat = beatVal;
            this.onBeatTick(beatVal, barNumber, quarter, sixteenth);
          }
        }, Math.max(0, (schedTime - this.ctx.currentTime) * 1000));

        // Note & clip triggers across tracks
        const tracks = getTracksCallback();
        const hasSolo = tracks.some((t) => t.solo);

        tracks.forEach((track) => {
          if (track.mute || (hasSolo && !track.solo)) return;

          // 1. Sequenced Notes across ALL track types (MIDI, Synth, Drum, Sampler, or Audio tracks with notes)
          if (track.notes && track.notes.length > 0) {
            track.notes.forEach((note) => {
              const note16th = Math.round(note.startBeat * 4);
              if (note16th === current16th) {
                this.noteOn(note.pitch, note.velocity, track, nextStepTime);
                const noteDurSec = Math.max(0.04, (60 / this.bpm) * note.durationBeats);
                this.noteOff(note.pitch, track.id, nextStepTime + noteDurSec, track.release);
              }
            });
          }

          // 2. Audio Clips (supports single or multiple sliced/dropped clips on any track lane)
          const clips = getTrackAudioClips(track);
          if (clips.length > 0) {
            clips.forEach((clip) => {
              if (!clip.bufferId || !this.audioBuffers.has(clip.bufferId)) return;
              const clipStart16th = Math.round((clip.startBeat || 0) * 4);
              if (current16th === clipStart16th) {
                const buffer = this.audioBuffers.get(clip.bufferId)!;
                const trimStartSec = (clip.trimStart ?? 0) * buffer.duration;
                const trimEndSec = (clip.trimEnd ?? 1) * buffer.duration;
                const trimmedAudioDur = Math.max(0.02, trimEndSec - trimStartSec);
                const timelineDurSec = Math.max(0.04, (60 / this.bpm) * (clip.durationBeats || 4));
                const playDur = Math.min(trimmedAudioDur, timelineDurSec);
                this.playAudioBuffer(
                  clip.bufferId,
                  track.id,
                  nextStepTime,
                  trimStartSec,
                  playDur,
                  (clip.pitchSemitones ?? 0) + (track.fx?.pitchSemitones ?? 0),
                  clip.volume ?? 1
                );
              }
            });
          } else if (track.type === 'audio' && (!track.notes || track.notes.length === 0) && track.name.toLowerCase().includes('drum') && (!track.drumPads || track.drumPads.length === 0)) {
            if (current16th % 16 === 0 || current16th % 16 === 8) {
              this.triggerDrumSound('kick', track.id, nextStepTime);
            }
            if (current16th % 16 === 4 || current16th % 16 === 12) {
              this.triggerDrumSound('snare', track.id, nextStepTime);
            }
            if (current16th % 2 === 0) {
              this.triggerDrumSound('hihat', track.id, nextStepTime);
            }
          }
        });

        nextStepTime += stepSeconds;
        current16th++;

        if (this.isLooping && current16th >= this.loopEndBeat * 4) {
          current16th = Math.floor(this.loopStartBeat * 4);
        }
      }

      this.timerWorkerId = window.setTimeout(schedule, 12);
    };

    schedule();
  }

  public stopPlayback() {
    this.isPlaying = false;
    if (this.timerWorkerId !== null) {
      clearTimeout(this.timerWorkerId);
      this.timerWorkerId = null;
    }

    try {
      this.workletNode?.port.postMessage({ type: 'all-notes-off' });
    } catch {
      // ignore
    }

    // Stop all active buffer playback sources immediately
    this.activeBufferSources.forEach((s) => {
      try {
        s.stop();
        s.disconnect();
      } catch {
        // ignore
      }
    });
    this.activeBufferSources = [];

    this.activeVoices.forEach((v) => {
      try {
        v.gain.gain.setValueAtTime(0.001, this.ctx?.currentTime || 0);
        v.osc.stop();
      } catch {
        // ignore
      }
    });
    this.activeVoices.clear();

    this.activeSampleVoices.forEach((v) => {
      try {
        v.gain.gain.setValueAtTime(0.001, this.ctx?.currentTime || 0);
        v.source.stop();
      } catch {
        // ignore
      }
    });
    this.activeSampleVoices.clear();

    this.activeBufferSources.forEach((s) => {
      try {
        s.stop();
      } catch {
        // ignore
      }
    });
    this.activeBufferSources = [];

    if (this.onPlaybackStateChange) {
      this.onPlaybackStateChange(false);
    }
  }

  /**
   * Final Audio Rendering / Export to WAV format
   */
  public async renderProjectToWav(project: ProjectState, numBars: number = 8): Promise<Blob> {
    const sampleRate = 44100;
    const secondsPerBar = (60 / project.bpm) * 4;
    const totalDurationSeconds = numBars * secondsPerBar;
    const totalSamples = Math.floor(totalDurationSeconds * sampleRate);

    const offlineCtx = new OfflineAudioContext(2, totalSamples, sampleRate);

    const masterGain = offlineCtx.createGain();
    masterGain.gain.setValueAtTime(project.masterVolume, 0);
    masterGain.connect(offlineCtx.destination);

    project.tracks.forEach((track) => {
      if (track.mute) return;

      const trackGain = offlineCtx.createGain();
      trackGain.gain.setValueAtTime(track.volume, 0);

      const panner = offlineCtx.createStereoPanner();
      panner.pan.setValueAtTime(track.pan, 0);

      const filter = offlineCtx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(track.fx.filterCutoff || 16000, 0);

      filter.connect(trackGain);
      trackGain.connect(panner);
      panner.connect(masterGain);

      // Render Audio Clips (works for any track containing audio clips)
      const clips = getTrackAudioClips(track);
      clips.forEach((clip) => {
        if (!clip.bufferId || !this.audioBuffers.has(clip.bufferId)) return;
        const buf = this.audioBuffers.get(clip.bufferId)!;
        const startSec = (clip.startBeat || 0) * (60 / project.bpm);
        if (startSec >= totalDurationSeconds) return;
        const trimStartSec = (clip.trimStart ?? 0) * buf.duration;
        const trimEndSec = (clip.trimEnd ?? 1) * buf.duration;
        const maxClipAudioSec = Math.max(0.02, trimEndSec - trimStartSec);
        const timelineDurSec = (clip.durationBeats || 4) * (60 / project.bpm);
        const playDur = Math.min(maxClipAudioSec, timelineDurSec);

        const source = offlineCtx.createBufferSource();
        source.buffer = buf;
        const semitones = (clip.pitchSemitones ?? 0) + (track.fx.pitchSemitones ?? 0);
        if (semitones !== 0) {
          source.playbackRate.setValueAtTime(Math.pow(2, semitones / 12), startSec);
        }
        const clipGain = offlineCtx.createGain();
        clipGain.gain.setValueAtTime(clip.volume ?? 1, startSec);
        source.connect(clipGain);
        clipGain.connect(filter);
        source.start(startSec, trimStartSec, playDur);
      });

      // Render Sequenced Notes
      if (track.notes && track.notes.length > 0) {
        if (track.sampleBufferId && this.audioBuffers.has(track.sampleBufferId)) {
          const sampleBuf = this.audioBuffers.get(track.sampleBufferId)!;
          track.notes.forEach((note) => {
            const noteStartSec = note.startBeat * (60 / project.bpm);
            if (noteStartSec >= totalDurationSeconds) return;

            const source = offlineCtx.createBufferSource();
            source.buffer = sampleBuf;
            const pitchRatio = Math.pow(2, (note.pitch - 60) / 12);
            source.playbackRate.setValueAtTime(pitchRatio, noteStartSec);

            const noteGain = offlineCtx.createGain();
            const peak = (note.velocity / 127) * 0.7;
            noteGain.gain.setValueAtTime(peak, noteStartSec);

            source.connect(noteGain);
            noteGain.connect(filter);
            source.start(noteStartSec);
          });
        } else {
          track.notes.forEach((note) => {
            const noteStartSec = note.startBeat * (60 / project.bpm);
            const noteDurSec = Math.max(0.05, note.durationBeats * (60 / project.bpm));
            if (noteStartSec >= totalDurationSeconds) return;

            const freq = 440 * Math.pow(2, (note.pitch - 69) / 12);
            const osc = offlineCtx.createOscillator();
            osc.type = track.waveform || 'triangle';
            osc.frequency.setValueAtTime(freq, noteStartSec);

            const noteGain = offlineCtx.createGain();
            const peak = (note.velocity / 127) * 0.4;
            noteGain.gain.setValueAtTime(0.0001, noteStartSec);
            noteGain.gain.linearRampToValueAtTime(peak, noteStartSec + 0.02);
            noteGain.gain.exponentialRampToValueAtTime(0.0001, noteStartSec + noteDurSec);

            osc.connect(noteGain);
            noteGain.connect(filter);

            osc.start(noteStartSec);
            osc.stop(noteStartSec + noteDurSec + 0.05);
          });
        }
      }
    });

    const renderedBuffer = await offlineCtx.startRendering();
    return this.encodeWav(renderedBuffer);
  }

  private encodeWav(audioBuffer: AudioBuffer): Blob {
    const numChannels = audioBuffer.numberOfChannels;
    const sampleRate = audioBuffer.sampleRate;
    const left = audioBuffer.getChannelData(0);
    const right = numChannels > 1 ? audioBuffer.getChannelData(1) : left;
    const length = left.length * numChannels * 2;
    const buffer = new ArrayBuffer(44 + length);
    const view = new DataView(buffer);

    const writeString = (offset: number, str: string) => {
      for (let i = 0; i < str.length; i++) {
        view.setUint8(offset + i, str.charCodeAt(i));
      }
    };

    writeString(0, 'RIFF');
    view.setUint32(4, 36 + length, true);
    writeString(8, 'WAVE');
    writeString(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, numChannels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * numChannels * 2, true);
    view.setUint16(32, numChannels * 2, true);
    view.setUint16(34, 16, true);
    writeString(36, 'data');
    view.setUint32(40, length, true);

    let offset = 44;
    for (let i = 0; i < left.length; i++) {
      let sL = Math.max(-1, Math.min(1, left[i]));
      view.setInt16(offset, sL < 0 ? sL * 0x8000 : sL * 0x7fff, true);
      offset += 2;

      let sR = Math.max(-1, Math.min(1, right[i]));
      view.setInt16(offset, sR < 0 ? sR * 0x8000 : sR * 0x7fff, true);
      offset += 2;
    }

    return new Blob([view], { type: 'audio/wav' });
  }
}
