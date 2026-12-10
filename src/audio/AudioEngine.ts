/**
 * AbleMini Pi Audio OS - Precision Audio Engine & WebAudio DSP
 * Supports polyphonic synthesis, audio sample playback, simple effects, and WAV rendering
 */

import {
  AudioClipData,
  DrumPad,
  MasterControlRoomState,
  MasterFxCardNode,
  MasterFxChainNode,
  MasterLimiterClipperState,
  ProjectState,
  Track,
  VcaGroup,
  WarpAlgorithm,
} from '../types/daw';
import { SoundfontManager } from './SoundfontManager';
import { EffectNodeChain, MODULAR_EFFECTS_REGISTRY } from './ModularEffectsRack';
import { getTrackAudioClips, getTrackMidiClips } from '../utils/timelineClips';
import { getActiveAbleEqProFromChain, getActiveParametricEqBands } from '../utils/masterFxRack';
import { AbleEqAudioProcessor } from './AbleEqAudioProcessor';
import {
  findOverlappingSlideTargets,
  resolveNoteEffectiveTrigger,
} from '../utils/pianoRollChordsAndTools';
import {
  computeGraillonConfigSignature,
  fxParamsToGraillonConfig,
  processGraillonPcmChannels,
} from '../utils/graillonDsp';
import type { GraillonVocalConfig } from '../types/pitchEditor';
import { loadPcmBufferFromCache, savePcmBufferToCache } from '../utils/audioBufferCache';
import { isSynthInstrumentId } from '../utils/synthInstruments';
import { isOrchestraInstrumentId } from '../utils/orchestraInstruments';
import { isDrumVocalInstrumentId } from '../utils/drumVocalInstruments';
import { isAetherWaveInstrumentId } from '../utils/aetherWave';
import { isAbleReelProInstrumentId } from '../utils/ableReelPro';
import { NativeVstBridge } from '../utils/nativeVstBridge';
import {
  StereoLevels,
  computePeakFromSamples,
  peakToMeterPercent,
} from '../utils/trackMetering';
import { globalScoreLog } from '../utils/scoreLog';
import {
  buildCosineFadeCurve,
  computeMicroFadeSec,
} from '../utils/audioDeclick';
import {
  WaveformFadeCurve,
  buildWebAudioFadeCurve,
} from '../utils/waveformFades';
import {
  TruePeakDetectorState,
  evaluateTruePeakLatch,
  linearToDbTP,
} from '../utils/truePeak';
import {
  computeLoopedAudioScheduleSegments,
  computeMidClipPlaybackWindow,
  computeNext16thStepIndex,
} from '../utils/loopSchedulerMath';
import {
  getEffectiveSampleBufferKey,
  reverseFloat32Channels,
} from '../utils/sampleReverse';
import { PIANO_KEYS_SET_1 } from '../utils/pianoKeysStage';
import { SpessaSf3WorkletEngine } from './SpessaSf3WorkletEngine';
import {
  ActiveNoteSnapshot,
  AudioRuntimeMode,
  VoicePoolTracker,
  resolveSet1VoicingProfile,
  selectAudioRuntimeMode,
} from './pianoKeysVoicing';
import { evaluateGroupAndTrackMute, isReturnTrack } from '../utils/trackGrouping';
import {
  BpmDetectionResult,
  computeClipWarpPlaybackRate,
  detectBpmFromPcmChannels,
} from '../utils/bpmDetector';
import {
  buildSoftClipperCurve,
  computeClipPlaybackParams,
  dbToLinear,
  evaluateMasterDynamicsSnapshot,
} from '../utils/clipWarping';
import {
  createDefaultMasterControlRoom,
  createDefaultMasterDynamics,
} from '../utils/defaults';
import {
  computeConsoleStereoMatrix,
  dbToLinearSafe,
  resolveEffectiveTrackOutputGain,
} from '../utils/ableConsolePro';
import {
  denormalizeAutomationValue,
  evaluateAllUniversalKnobTargets,
  evaluateAutomationAtBeat,
} from '../utils/automationEngine';
import {
  SEQ_CLOCK_STEP_BEATS,
  evaluateSeqCondition,
  expandStepToTriggerEvents,
  resolveStepIndexForDirection,
} from '../utils/ultimateSequencer';
import { ClipFxDspSummary, summarizeClipFxForDsp } from '../utils/fxDropRouting';
import {
  applyGainToChannelsInPlace,
  computeAdaptivePeakBinCount,
  computeRenderNormalizationGain,
  extractStereoPeaksFromChannels,
} from '../utils/renderedAudioClip';

const SET1_SOUNDFONT_BY_KEY_ID = new Map<string, string>(
  PIANO_KEYS_SET_1.map((preset) => [preset.keyInstrumentId, preset.soundfontInstrumentId])
);

export class AudioEngine {
  private static instance: AudioEngine;
  private ctx: AudioContext | null = null;
  private initPromise: Promise<AudioContext> | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private masterGain: GainNode | null = null;
  // Live Master Bus FX + Stage 1 Soft Clipper + Stage 2 Brickwall Limiter
  private masterEqFilters: [BiquadFilterNode, BiquadFilterNode, BiquadFilterNode, BiquadFilterNode] | null = null;
  private masterAbleEq: AbleEqAudioProcessor | null = null;
  private masterFilter: BiquadFilterNode | null = null;
  private masterSoftClipGain: GainNode | null = null;
  private masterSoftClipper: WaveShaperNode | null = null;
  private masterSoftClipDry: GainNode | null = null;
  private masterSoftClipWet: GainNode | null = null;
  private masterLookaheadDelay: DelayNode | null = null;
  private masterLimiterDrive: GainNode | null = null;
  private masterLimiter: DynamicsCompressorNode | null = null;
  private masterSafetyClamp: WaveShaperNode | null = null;
  private masterDynamicsState: MasterLimiterClipperState = createDefaultMasterDynamics();
  private masterFxChainState: MasterFxChainNode[] = [];
  private masterIntegratedLufsSum: number = 0;
  private masterIntegratedLufsCount: number = 0;

  private masterSplitter: ChannelSplitterNode | null = null;
  private masterAnalyserL: AnalyserNode | null = null;
  private masterAnalyserR: AnalyserNode | null = null;
  private masterSpecSplitter: ChannelSplitterNode | null = null;
  private masterSpecAnalyserL: AnalyserNode | null = null;
  private masterSpecAnalyserR: AnalyserNode | null = null;
  private masterDryGain: GainNode | null = null;
  private masterMixMonitorGain: GainNode | null = null;
  private masterMonoGainLL: GainNode | null = null;
  private masterMonoGainLR: GainNode | null = null;
  private masterMonoGainRL: GainNode | null = null;
  private masterMonoGainRR: GainNode | null = null;
  private masterDimGain: GainNode | null = null;
  private masterControlRoomState: MasterControlRoomState = createDefaultMasterControlRoom();
  private consoleVcaGroups: VcaGroup[] = [];
  private consoleVcaSuspended: boolean = false;
  private consoleCrossfaderPos: number = 0;
  private referenceAudioBuffer: AudioBuffer | null = null;
  private referenceSourceNode: AudioBufferSourceNode | null = null;
  private referenceGainNode: GainNode | null = null;
  private masterSweepFilter: BiquadFilterNode | null = null;
  private masterSweepMakeUp: GainNode | null = null;
  private masterSweepWetGain: GainNode | null = null;
  private trackSpecTaps: Map<
    string,
    { splitter: ChannelSplitterNode; analyserL: AnalyserNode; analyserR: AnalyserNode }
  > = new Map();
  private inspectedSpectrumTrackIds: Set<string> = new Set();
  private masterSampleBuf: Float32Array<ArrayBuffer> = new Float32Array(512);
  private masterPeakBufL: Float32Array<ArrayBuffer> = new Float32Array(512);
  private masterPeakBufR: Float32Array<ArrayBuffer> = new Float32Array(512);
  private trackSampleBuf: Float32Array<ArrayBuffer> = new Float32Array(256);
  private wasmTrackPeaks: Float32Array = new Float32Array(32);
  private wasmPeakUpdatedAt: number = 0;
  private truePeakNode: AudioWorkletNode | null = null;
  private truePeakSilentSink: GainNode | null = null;
  private fallbackTruePeakDetector: TruePeakDetectorState = new TruePeakDetectorState();
  private truePeakWorkletUpdatedAt: number = 0;
  private masterTruePeakDbtp: number = -96.0;
  private masterTruePeakMaxDbtp: number = -96.0;
  private masterTruePeakClipped: boolean = false;
  private masterTruePeakCeilingDbtp: number = -0.3;
  private unitCosineInCurve: Float32Array<ArrayBuffer> = buildCosineFadeCurve(64, 'in');
  private unitCosineOutCurve: Float32Array<ArrayBuffer> = buildCosineFadeCurve(64, 'out');
  private playbackStartTime: number = 0;
  private startPlaybackBeat: number = 0;
  private pendingTracks: Map<string, Track> = new Map();
  private trackNativeVstMap: Map<string, string> = new Map();
  private lastActiveMidiPitchByTrack: Map<string, number> = new Map();
  public onContextInitialized?: (ctx: AudioContext) => void;

  // Track nodes: trackId -> { input, output, panner, splitter, analyserL, analyserR, ... }
  private trackNodes: Map<
    string,
    {
      input: GainNode;
      inputTrimGain: GainNode;
      consoleHpf: BiquadFilterNode;
      consoleLow: BiquadFilterNode;
      consoleMid: BiquadFilterNode;
      consoleHigh: BiquadFilterNode;
      trackDelayNode: DelayNode;
      sidechainDuckGain: GainNode;
      output: GainNode;
      panner: StereoPannerNode;
      splitter: ChannelSplitterNode;
      analyserL: AnalyserNode;
      analyserR: AnalyserNode;
      highpass: BiquadFilterNode;
      lowShelf: BiquadFilterNode;
      highShelf: BiquadFilterNode;
      eqFilters: [BiquadFilterNode, BiquadFilterNode, BiquadFilterNode, BiquadFilterNode];
      ableEq: AbleEqAudioProcessor;
      filter: BiquadFilterNode;
      driveGain: GainNode;
      shaper: WaveShaperNode;
      delay: DelayNode;
      delayFeedback: GainNode;
      delayGain: GainNode;
      reverb: ConvolverNode;
      reverbGain: GainNode;
      compressor: DynamicsCompressorNode;
      widthDryGain: GainNode;
      widthWetGain: GainNode;
      matrixSplitter: ChannelSplitterNode;
      matrixGainLL: GainNode;
      matrixGainLR: GainNode;
      matrixGainRL: GainNode;
      matrixGainRR: GainNode;
      matrixMerger: ChannelMergerNode;
      destinationGroupId: string | null;
      sendTaps: Map<string, { gain: GainNode; preFader: boolean; isSidechain?: boolean }>;
    }
  > = new Map();
  private sidechainSourcesByTarget: Map<string, Set<string>> = new Map();

  // Active drum pad / slice voices for Trigger/Gate/Thru & Choke Group control
  private activeDrumPadVoices: Map<
    string,
    {
      source: AudioBufferSourceNode;
      gain: GainNode;
      trackId: string;
      padId: number;
      chokeGroup: string;
      triggerBehavior: string;
    }
  > = new Map();

  // Buffer cache: bufferId -> AudioBuffer
  private audioBuffers: Map<string, AudioBuffer> = new Map();
  private graillonBufferCache: Map<string, AudioBuffer> = new Map();

  // Pure PCM preview channels cache (works immediately even before AudioContext is unlocked)
  private previewChannelsCache: Map<
    string,
    { sampleRate: number; duration: number; channels: Float32Array[] }
  > = new Map();

  // Cached rendered waveform previews per MIDI/Instrument clip: `${trackId}:${clipId}` -> { signature, bufferId }
  private clipPreviewBufferMap: Map<string, { signature: string; bufferId: string }> = new Map();
  private clipPreviewPendingMap: Map<string, Promise<{ signature: string; bufferId: string } | null>> = new Map();
  // Temporary non-destructive live preview buffers from Vocal Pitch Editor: clipId -> tempBufferId
  private pitchPreviewBufferMap: Map<string, string> = new Map();

  // Active audition source for Simpler click-anywhere playback
  private activeAuditionNode: AudioBufferSourceNode | null = null;
  private activeAuditionGain: GainNode | null = null;
  private activeAuditionTimer: number | null = null;

  // Active voice oscillators: key -> nodes
  private activeVoices: Map<
    string,
    {
      osc: OscillatorNode;
      gain: GainNode;
      filter: BiquadFilterNode;
      osc2?: OscillatorNode;
      osc2Gain?: GainNode;
      trackId?: string;
      basePitch?: number;
      osc2Multiplier?: number;
    }
  > = new Map();

  // Active sample buffer voices (chromatic simpler in piano roll): key -> { source, gain }
  private activeSampleVoices: Map<
    string,
    { source: AudioBufferSourceNode; gain: GainNode; trackId?: string; basePitch?: number }
  > = new Map();

  // Active soundfont voices: key -> { stop, setBrightness? }
  private activeSoundfontVoices: Map<
    string,
    {
      stop: (releaseOverrideSec?: number, isVoiceSteal?: boolean) => void;
      setBrightness?: (cutoffHz: number) => void;
    }
  > = new Map();

  // Sustain pedal hold tracking per track for live interactive playability
  private sustainPedalTracks: Set<string> = new Set();
  private sustainedNotesByTrack: Map<string, Set<number>> = new Map();
  private set1VoicePool: VoicePoolTracker = new VoicePoolTracker(24, 16);
  private sf3Worklet: SpessaSf3WorkletEngine | null = null;
  private activeSf3Notes: Map<string, { trackId: string; pitch: number }> = new Map();
  private activeNoteListeners: Set<(trackId: string) => void> = new Set();
  private lastDesktopMacroByTrack: Map<string, { bank: number; prog: number; cutoff: number; reverb: number; vol: number }> = new Map();
  private trackPitchBendSemitones: Map<string, number> = new Map();

  // Active buffer playback sources & clip live pitch metadata
  private activeBufferSources: AudioBufferSourceNode[] = [];
  private activeClipSources: Array<{
    source: AudioBufferSourceNode;
    fadeGain: GainNode;
    trackId: string;
    clipPitchSemitones: number;
    trackPitchSemitones: number;
    warpRate: number;
    warpToProjectBpm: boolean;
    sourceBpm?: number;
    warpAlgorithm?: WarpAlgorithm;
    fineTuneCents?: number;
  }> = [];
  private activeOneShotNodes: AudioScheduledSourceNode[] = [];

  // Timeline playback state
  private isPlaying: boolean = false;
  private currentBeat: number = 0;
  private bpm: number = 128.0;
  private loopStartBeat: number = 0;
  private loopEndBeat: number = 32;
  private isLooping: boolean = true;
  private loopWrapEnabledForCurrentRun: boolean = false;
  private metronomeEnabled: boolean = false;
  private playbackSessionId: number = 0;
  private scheduledBeatTimers: number[] = [];

  private timerWorkerId: number | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private impulseBuffer: AudioBuffer | null = null;

  // Callbacks
  public onBeatTick?: (beat: number, barNumber: number, quarterBeat: number, sixteenth: number) => void;
  public onPlaybackStateChange?: (isPlaying: boolean) => void;
  public onEngineStatusChange?: (status: { isWasmActive: boolean; engineType: string }) => void;
  public onBeforePlayback?: () => Promise<void>;
  private isWasmActive: boolean = false;
  private workletInitStarted: boolean = false;
  private trackBusIndices: Map<string, number> = new Map();
  private scheduledWorkletTimers: number[] = [];
  private workletNoteSeq: number = 0;
  private activeWorkletNoteSeq: Map<string, number> = new Map();
  private bufferLoadedListeners: Set<(bufferId: string) => void> = new Set();
  private beatTickListeners: Set<
    (beat: number, barNumber: number, quarterBeat: number, sixteenth: number) => void
  > = new Set();
  private hydratingBufferIds: Set<string> = new Set();
  private decodeWorker: Worker | null = null;
  private lastMasterVolume: number = 0.85;

  public subscribeBeatTick(
    cb: (beat: number, barNumber: number, quarterBeat: number, sixteenth: number) => void
  ): () => void {
    this.beatTickListeners.add(cb);
    return () => {
      this.beatTickListeners.delete(cb);
    };
  }

  public subscribeActiveNotes(cb: (trackId: string) => void): () => void {
    this.activeNoteListeners.add(cb);
    return () => {
      this.activeNoteListeners.delete(cb);
    };
  }

  private emitActiveNotesChanged(trackId: string) {
    this.activeNoteListeners.forEach((cb) => {
      try {
        cb(trackId);
      } catch {
        // ignore listener errors
      }
    });
  }

  public getActiveNotesForTrack(trackId: string): Map<number, ActiveNoteSnapshot> {
    return this.set1VoicePool.getActiveNotesForTrack(trackId);
  }

  private getElectronIpc(): { send: (channel: string, payload: unknown) => void } | null {
    if (typeof window === 'undefined') return null;
    const req = (window as unknown as { require?: (mod: string) => { ipcRenderer?: { send: (c: string, p: unknown) => void } } }).require;
    if (!req) return null;
    try {
      return req('electron')?.ipcRenderer ?? null;
    } catch {
      return null;
    }
  }

  public async loadCoreSoundFontBuffer(arrayBuffer: ArrayBuffer): Promise<boolean> {
    const ctx = await this.initContext();
    if (!this.sf3Worklet) {
      this.sf3Worklet = new SpessaSf3WorkletEngine(() => {
        this.onEngineStatusChange?.(this.getEngineStatus());
      });
    }
    const target = this.masterGain || ctx.destination;
    const loaded = await this.sf3Worklet.loadSoundFontBuffer(ctx, target, arrayBuffer);
    if (loaded) {
      this.onEngineStatusChange?.(this.getEngineStatus());
    }
    return loaded;
  }

  public getSet1RuntimeStatus(): {
    mode: AudioRuntimeMode;
    sf3Loaded: boolean;
    activeVoices: number;
  } {
    const isElectronNative = Boolean(this.getElectronIpc());
    const sf3Ready = Boolean(this.sf3Worklet?.isSoundBankReady());
    return {
      mode: selectAudioRuntimeMode({ isElectronNative, sf3Ready }),
      sf3Loaded: sf3Ready,
      activeVoices: this.set1VoicePool.getVoiceCount(),
    };
  }

  private emitBeatTick(beat: number, barNumber: number, quarterBeat: number, sixteenth: number) {
    if (this.onBeatTick) {
      this.onBeatTick(beat, barNumber, quarterBeat, sixteenth);
    }
    this.beatTickListeners.forEach((cb) => {
      try {
        cb(beat, barNumber, quarterBeat, sixteenth);
      } catch {
        // ignore listener errors
      }
    });
  }

  public getEngineStatus(): { isWasmActive: boolean; engineType: string } {
    const sf3Ready = Boolean(this.sf3Worklet?.isSoundBankReady());
    return {
      isWasmActive: this.isWasmActive,
      engineType: sf3Ready
        ? 'SpessaSynth SF3 AudioWorklet + WASM DSP'
        : this.isWasmActive
        ? 'WebAssembly Two-Thread Engine'
        : 'WebAudio Engine',
    };
  }

  private getOrAssignTrackBusIndex(trackId: string): number {
    const existing = this.trackBusIndices.get(trackId);
    if (existing !== undefined) return existing;
    const nextIdx = this.trackBusIndices.size % 16;
    this.trackBusIndices.set(trackId, nextIdx);
    return nextIdx;
  }

  private async initWorkletEngine() {
    if (!this.ctx || this.workletInitStarted || !this.ctx.audioWorklet) return;
    this.workletInitStarted = true;
    try {
      await this.ctx.audioWorklet.addModule('/dsp-processor.js');
      const node = new AudioWorkletNode(this.ctx, 'daw-dsp-processor', {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [2],
      });
      if (this.masterLimiter) {
        node.connect(this.masterLimiter);
      } else if (this.masterGain) {
        node.connect(this.masterGain);
      }

      node.port.onmessage = (ev) => {
        const msg = ev.data;
        if (!msg) return;
        if (msg.type === 'track-peaks' && Array.isArray(msg.peaks)) {
          const len = Math.min(32, msg.peaks.length);
          for (let i = 0; i < len; i++) {
            this.wasmTrackPeaks[i] = msg.peaks[i] || 0;
          }
          this.wasmPeakUpdatedAt = performance.now();
          return;
        }
        if (msg.type === 'wasm-ready') {
          this.isWasmActive = true;
          this.onEngineStatusChange?.(this.getEngineStatus());
          // Flush initial master gain, transport, and track bus configurations
          node.port.postMessage({
            type: 'set-param',
            masterGain: this.lastMasterVolume,
            filterCutoff: 16000,
            filterResonance: 1.0,
          });
          node.port.postMessage({
            type: 'set-transport',
            playing: this.isPlaying,
            bpm: this.bpm,
            beatPos: this.currentBeat,
            loopStart: this.loopStartBeat,
            loopEnd: this.loopEndBeat,
            isLooping: this.isLooping,
          });
          const hasSolo = Array.from(this.pendingTracks.values()).some((pt) => pt.solo);
          this.pendingTracks.forEach((t) => {
            const effectiveMute = t.mute || (hasSolo && !t.solo);
            node.port.postMessage({
              type: 'set-track-bus',
              trackIndex: this.getOrAssignTrackBusIndex(t.id),
              volume: t.volume,
              pan: t.pan,
              mute: effectiveMute,
              filterCutoff: t.fx.filterCutoff || 16000,
              resonance: t.fx.resonance ?? 1,
            });
          });
        }
      };

      this.workletNode = node;

      // Zero-allocation 4x Oversampling True Peak Tap on Master Output
      try {
        const tpNode = new AudioWorkletNode(this.ctx, 'daw-true-peak-processor', {
          numberOfInputs: 1,
          numberOfOutputs: 1,
          outputChannelCount: [2],
        });
        const silentSink = this.ctx.createGain();
        silentSink.gain.setValueAtTime(0, this.ctx.currentTime);
        if (this.masterLimiter) {
          this.masterLimiter.connect(tpNode);
        } else if (this.masterGain) {
          this.masterGain.connect(tpNode);
        }
        tpNode.connect(silentSink);
        silentSink.connect(this.ctx.destination);
        tpNode.port.onmessage = (ev) => {
          const msg = ev.data;
          if (!msg || msg.type !== 'true-peak') return;
          const peakLinear = typeof msg.peakLinear === 'number' ? msg.peakLinear : 0;
          this.recordMasterTruePeakLinear(peakLinear);
          this.truePeakWorkletUpdatedAt = performance.now();
        };
        this.truePeakNode = tpNode;
        this.truePeakSilentSink = silentSink;
      } catch {
        // Fallback pre-allocated TruePeakDetectorState handles true-peak analysis seamlessly
      }

      const resp = await fetch('/dsp-engine.wasm');
      if (resp.ok) {
        const bytes = await resp.arrayBuffer();
        const wasmModule = await WebAssembly.compile(bytes);
        node.port.postMessage({ type: 'init-wasm', module: wasmModule });
      }
    } catch {
      // Fallback cleanly to WebAudio graph when AudioWorklet/fetch is unavailable
    }
  }

  private getDecodeWorker(): Worker | null {
    if (typeof Worker === 'undefined') return null;
    if (!this.decodeWorker) {
      try {
        this.decodeWorker = new Worker('/audio-decode-worker.js');
      } catch {
        return null;
      }
    }
    return this.decodeWorker;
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
      this.masterGain.gain.setValueAtTime(this.lastMasterVolume, this.ctx.currentTime);

      // Master Parametric / AbleEQ Pro Processor (live hot-swappable during playback)
      this.masterEqFilters = [
        this.ctx.createBiquadFilter(),
        this.ctx.createBiquadFilter(),
        this.ctx.createBiquadFilter(),
        this.ctx.createBiquadFilter(),
      ];
      for (const eqf of this.masterEqFilters) {
        eqf.type = 'peaking';
        eqf.frequency.value = 1000;
        eqf.Q.value = 1.4;
        eqf.gain.value = 0;
      }
      this.masterAbleEq = new AbleEqAudioProcessor(this.ctx);

      this.masterFilter = this.ctx.createBiquadFilter();
      this.masterFilter.type = 'lowpass';
      this.masterFilter.frequency.setValueAtTime(20000, this.ctx.currentTime);
      this.masterFilter.Q.setValueAtTime(0.7, this.ctx.currentTime);

      // Stage 1: Analog Soft Clipper (Dry/Wet bypassable waveshaper)
      this.masterSoftClipGain = this.ctx.createGain();
      this.masterSoftClipGain.gain.setValueAtTime(1, this.ctx.currentTime);
      this.masterSoftClipDry = this.ctx.createGain();
      this.masterSoftClipWet = this.ctx.createGain();
      this.masterSoftClipper = this.ctx.createWaveShaper();
      this.masterSoftClipper.oversample = '4x';
      this.masterSoftClipper.curve = buildSoftClipperCurve({
        knee: this.masterDynamicsState.softClipKnee,
        thresholdDb: this.masterDynamicsState.softClipThresholdDb,
        driveDb: this.masterDynamicsState.softClipDriveDb,
        harmonicsPct: this.masterDynamicsState.softClipHarmonics,
      }) as Float32Array<ArrayBuffer>;

      // Stage 2: Lookahead + Drive + Brickwall Limiter + Auto-Safety Clamp
      this.masterLookaheadDelay = this.ctx.createDelay(0.05);
      this.masterLookaheadDelay.delayTime.setValueAtTime(0.002, this.ctx.currentTime);
      this.masterLimiterDrive = this.ctx.createGain();
      this.masterLimiterDrive.gain.setValueAtTime(dbToLinear(this.masterDynamicsState.limiterDriveDb), this.ctx.currentTime);

      this.masterLimiter = this.ctx.createDynamicsCompressor();
      this.masterLimiter.threshold.setValueAtTime(this.masterDynamicsState.limiterCeilingDb, this.ctx.currentTime);
      this.masterLimiter.knee.setValueAtTime(0.5, this.ctx.currentTime);
      this.masterLimiter.ratio.setValueAtTime(20.0, this.ctx.currentTime);
      this.masterLimiter.attack.setValueAtTime(0.0005, this.ctx.currentTime);
      this.masterLimiter.release.setValueAtTime(0.085, this.ctx.currentTime);

      this.masterSafetyClamp = this.ctx.createWaveShaper();
      this.masterSafetyClamp.oversample = '4x';
      this.masterSafetyClamp.curve = buildSoftClipperCurve({
        knee: 'hard_clip',
        thresholdDb: -0.1,
        driveDb: 0,
        harmonicsPct: 0,
      }) as Float32Array<ArrayBuffer>;

      this.masterSplitter = this.ctx.createChannelSplitter(2);
      this.masterAnalyserL = this.ctx.createAnalyser();
      this.masterAnalyserL.fftSize = 512;
      this.masterAnalyserL.smoothingTimeConstant = 0.55;
      this.masterAnalyserR = this.ctx.createAnalyser();
      this.masterAnalyserR.fftSize = 512;
      this.masterAnalyserR.smoothingTimeConstant = 0.55;

      this.masterDryGain = this.ctx.createGain();
      this.masterDryGain.gain.setValueAtTime(1, this.ctx.currentTime);

      // Master Control Room Monitor Matrix (Mono Check, -20dB Dim, Reference Track A/B)
      this.masterMixMonitorGain = this.ctx.createGain();
      this.masterMixMonitorGain.gain.setValueAtTime(1, this.ctx.currentTime);
      const monSplitter = this.ctx.createChannelSplitter(2);
      const monMerger = this.ctx.createChannelMerger(2);
      this.masterMonoGainLL = this.ctx.createGain();
      this.masterMonoGainLR = this.ctx.createGain();
      this.masterMonoGainRL = this.ctx.createGain();
      this.masterMonoGainRR = this.ctx.createGain();
      this.masterMonoGainLL.gain.setValueAtTime(1, this.ctx.currentTime);
      this.masterMonoGainLR.gain.setValueAtTime(0, this.ctx.currentTime);
      this.masterMonoGainRL.gain.setValueAtTime(0, this.ctx.currentTime);
      this.masterMonoGainRR.gain.setValueAtTime(1, this.ctx.currentTime);
      this.masterDimGain = this.ctx.createGain();
      this.masterDimGain.gain.setValueAtTime(1, this.ctx.currentTime);
      this.referenceGainNode = this.ctx.createGain();
      this.referenceGainNode.gain.setValueAtTime(0, this.ctx.currentTime);

      this.masterSweepFilter = this.ctx.createBiquadFilter();
      this.masterSweepFilter.type = 'bandpass';
      this.masterSweepFilter.frequency.setValueAtTime(1000, this.ctx.currentTime);
      this.masterSweepFilter.Q.setValueAtTime(6.5, this.ctx.currentTime);

      this.masterSweepMakeUp = this.ctx.createGain();
      this.masterSweepMakeUp.gain.setValueAtTime(2.4, this.ctx.currentTime);

      this.masterSweepWetGain = this.ctx.createGain();
      this.masterSweepWetGain.gain.setValueAtTime(0, this.ctx.currentTime);

      // Master graph: masterGain -> masterAbleEq -> masterFilter -> [SoftClip Wet | Dry] -> Lookahead -> Drive -> Limiter -> SafetyClamp -> ControlRoom -> Out/Analysers
      this.masterGain.connect(this.masterAbleEq.input);
      this.masterAbleEq.output.connect(this.masterFilter);

      this.masterFilter.connect(this.masterSoftClipGain);
      this.masterSoftClipGain.connect(this.masterSoftClipper);
      this.masterSoftClipper.connect(this.masterSoftClipWet);
      this.masterSoftClipWet.connect(this.masterLookaheadDelay);

      this.masterSoftClipGain.connect(this.masterSoftClipDry);
      this.masterSoftClipDry.connect(this.masterLookaheadDelay);

      this.masterLookaheadDelay.connect(this.masterLimiterDrive);
      this.masterLimiterDrive.connect(this.masterLimiter);
      this.masterLimiter.connect(this.masterSafetyClamp);

      this.masterSafetyClamp.connect(this.masterDryGain);
      this.masterDryGain.connect(monSplitter);
      monSplitter.connect(this.masterMonoGainLL, 0);
      monSplitter.connect(this.masterMonoGainLR, 1);
      monSplitter.connect(this.masterMonoGainRL, 0);
      monSplitter.connect(this.masterMonoGainRR, 1);
      this.masterMonoGainLL.connect(monMerger, 0, 0);
      this.masterMonoGainLR.connect(monMerger, 0, 0);
      this.masterMonoGainRL.connect(monMerger, 0, 1);
      this.masterMonoGainRR.connect(monMerger, 0, 1);
      monMerger.connect(this.masterMixMonitorGain);
      this.masterMixMonitorGain.connect(this.masterDimGain);
      this.masterDimGain.connect(this.ctx.destination);
      this.referenceGainNode.connect(this.masterDimGain);

      this.masterSafetyClamp.connect(this.masterSweepFilter);
      this.masterSweepFilter.connect(this.masterSweepMakeUp);
      this.masterSweepMakeUp.connect(this.masterSweepWetGain);
      this.masterSweepWetGain.connect(this.ctx.destination);

      this.masterSafetyClamp.connect(this.masterSplitter);
      this.masterSplitter.connect(this.masterAnalyserL, 0);
      this.masterSplitter.connect(this.masterAnalyserR, 1);

      this.applyControlRoomState(this.masterControlRoomState);

      this.applyLiveMasterBusState(this.masterFxChainState, this.masterDynamicsState);

      this.initNoiseBuffer();
      this.initReverbImpulse();
      this.initDefaultBuffers();

      // Register any tracks that were created before AudioContext existed
      this.pendingTracks.forEach((trk) => {
        this.registerTrack(trk);
      });

      void this.initWorkletEngine();
      if (!this.sf3Worklet) {
        this.sf3Worklet = new SpessaSf3WorkletEngine(() => {
          this.onEngineStatusChange?.(this.getEngineStatus());
        });
      }
      void this.sf3Worklet.tryAutoInitialize(this.ctx, this.masterGain);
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

  public getLiveBaseLatencyMs(): number {
    if (!this.ctx) return 5.8;
    const baseSec = (this.ctx as unknown as { baseLatency?: number }).baseLatency || 0.00267;
    const outSec = (this.ctx as unknown as { outputLatency?: number }).outputLatency || 0.00533;
    const totalMs = (baseSec + outSec) * 1000;
    return Number(totalMs.toFixed(2));
  }

  public async recreateContextWithConfig(sampleRate: number): Promise<AudioContext> {
    if (this.ctx) {
      try {
        await this.ctx.close();
      } catch {
        // ignore
      }
      this.ctx = null;
      this.workletNode = null;
      this.truePeakNode = null;
      this.truePeakSilentSink = null;
      this.workletInitStarted = false;
      this.isWasmActive = false;
      this.sf3Worklet?.dispose();
      this.sf3Worklet = null;
      this.trackNodes.clear();
      this.trackSpecTaps.clear();
      this.masterSpecSplitter = null;
      this.masterSpecAnalyserL = null;
      this.masterSpecAnalyserR = null;
      this.masterDryGain = null;
      this.masterSweepFilter = null;
      this.masterSweepMakeUp = null;
      this.masterSweepWetGain = null;
      this.activeVoices.clear();
      this.activeSampleVoices.clear();
      this.activeSoundfontVoices.clear();
    }
    const AudioCtxClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new AudioCtxClass({
      sampleRate: sampleRate > 8000 ? sampleRate : 48000,
      latencyHint: 'interactive',
    });
    return this.initContext();
  }

  public async setAudioOutputDevice(sinkId: string): Promise<void> {
    if (!this.ctx) return;
    const ctxWithSink = this.ctx as unknown as { setSinkId?: (id: string) => Promise<void> };
    if (typeof ctxWithSink.setSinkId === 'function') {
      try {
        await ctxWithSink.setSinkId(sinkId);
      } catch (err) {
        console.warn('AudioContext.setSinkId failed:', err);
      }
    }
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

  public subscribeBufferLoaded(listener: (bufferId: string) => void): () => void {
    this.bufferLoadedListeners.add(listener);
    return () => {
      this.bufferLoadedListeners.delete(listener);
    };
  }

  public storeAudioBuffer(id: string, buffer: AudioBuffer) {
    this.audioBuffers.set(id, buffer);
    const channels: Float32Array[] = [];
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      channels.push(new Float32Array(buffer.getChannelData(c)));
    }
    this.previewChannelsCache.set(id, {
      sampleRate: buffer.sampleRate,
      duration: buffer.duration,
      channels,
    });
    void savePcmBufferToCache({
      bufferId: id,
      sampleRate: buffer.sampleRate,
      duration: buffer.duration,
      channels,
    });
    this.bufferLoadedListeners.forEach((cb) => {
      try {
        cb(id);
      } catch {
        // ignore
      }
    });
  }

  public storePcmBuffer(
    id: string,
    channels: Float32Array[],
    sampleRate: number
  ): AudioBuffer | null {
    if (!channels.length || channels[0].length === 0) return null;
    const sr = sampleRate > 8000 ? sampleRate : 44100;
    const duration = channels[0].length / sr;
    const cloned = channels.map((ch) => new Float32Array(ch));
    this.previewChannelsCache.set(id, {
      sampleRate: sr,
      duration,
      channels: cloned,
    });
    void savePcmBufferToCache({
      bufferId: id,
      sampleRate: sr,
      duration,
      channels: cloned,
    });

    let created: AudioBuffer | null = null;
    if (this.ctx) {
      created = this.ctx.createBuffer(cloned.length, cloned[0].length, sr);
      for (let c = 0; c < cloned.length; c++) {
        created.getChannelData(c).set(cloned[c]);
      }
      this.audioBuffers.set(id, created);
    }
    this.bufferLoadedListeners.forEach((cb) => {
      try {
        cb(id);
      } catch {
        // ignore
      }
    });
    return created;
  }

  public setPitchPreviewBuffer(
    clipId: string,
    channels: Float32Array[],
    sampleRate: number
  ): string | null {
    if (!clipId || !channels.length || channels[0].length === 0) return null;
    const previewId = `__pitch_preview_${clipId}`;
    const sr = sampleRate > 8000 ? sampleRate : 44100;
    const duration = channels[0].length / sr;
    const cloned = channels.map((ch) => new Float32Array(ch));
    this.previewChannelsCache.set(previewId, {
      sampleRate: sr,
      duration,
      channels: cloned,
    });
    if (this.ctx) {
      const created = this.ctx.createBuffer(cloned.length, cloned[0].length, sr);
      for (let c = 0; c < cloned.length; c++) {
        created.getChannelData(c).set(cloned[c]);
      }
      this.audioBuffers.set(previewId, created);
    } else {
      this.audioBuffers.delete(previewId);
    }
    this.pitchPreviewBufferMap.set(clipId, previewId);
    return previewId;
  }

  public clearPitchPreviewBuffer(clipId: string): void {
    const previewId = this.pitchPreviewBufferMap.get(clipId) || `__pitch_preview_${clipId}`;
    this.pitchPreviewBufferMap.delete(clipId);
    this.audioBuffers.delete(previewId);
    this.previewChannelsCache.delete(previewId);
  }

  public clearAllPitchPreviewBuffers(): void {
    for (const previewId of this.pitchPreviewBufferMap.values()) {
      this.audioBuffers.delete(previewId);
      this.previewChannelsCache.delete(previewId);
    }
    this.pitchPreviewBufferMap.clear();
  }

  public previewPitchEditorTone(params: {
    freqHz: number;
    durationSec?: number;
    formantSt?: number;
    gainDb?: number;
    bufferId?: string;
    offsetSec?: number;
    semitoneShift?: number;
    isSibilant?: boolean;
  }) {
    if (!this.ctx || !this.masterGain) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    const now = this.ctx.currentTime;
    const dur = Math.max(0.06, Math.min(0.42, params.durationSec ?? 0.22));
    const gainLin = Math.max(0.04, Math.min(0.95, 0.34 * Math.pow(10, (params.gainDb ?? 0) / 20)));
    const formantRatio = Math.pow(2, (params.formantSt ?? 0) / 12);

    const outGain = this.ctx.createGain();
    outGain.gain.setValueAtTime(0.0001, now);
    outGain.gain.linearRampToValueAtTime(gainLin, now + 0.01);
    outGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    const formantFilter = this.ctx.createBiquadFilter();
    if (params.isSibilant) {
      formantFilter.type = 'highpass';
      formantFilter.frequency.setValueAtTime(2400, now);
      formantFilter.Q.setValueAtTime(0.7, now);
    } else {
      formantFilter.type = 'peaking';
      formantFilter.frequency.setValueAtTime(
        Math.max(240, Math.min(4800, 1050 * formantRatio)),
        now
      );
      formantFilter.Q.setValueAtTime(1.1, now);
      formantFilter.gain.setValueAtTime(Math.abs(params.formantSt ?? 0) > 0.2 ? 4.5 : 1.2, now);
    }

    formantFilter.connect(outGain);
    outGain.connect(this.masterGain);

    const buf = params.bufferId ? this.ensureSamplerAudioBuffer(params.bufferId) : undefined;
    if (buf && params.offsetSec !== undefined && params.offsetSec >= 0 && params.offsetSec < buf.duration - 0.02) {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const ratio = params.isSibilant ? 1 : Math.pow(2, (params.semitoneShift ?? 0) / 12);
      src.playbackRate.setValueAtTime(Math.max(0.25, Math.min(4, ratio)), now);
      src.connect(formantFilter);
      src.start(now, Math.max(0, params.offsetSec), dur);
      src.stop(now + dur + 0.02);
      return;
    }

    const freq = Math.max(28, Math.min(4200, params.freqHz || 220));
    const osc = this.ctx.createOscillator();
    osc.type = params.isSibilant ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    osc.connect(formantFilter);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  public async hydrateBufferFromCache(bufferId: string): Promise<boolean> {
    if (
      !bufferId ||
      bufferId === 'default_sampler' ||
      bufferId === 'default_drums' ||
      this.previewChannelsCache.has(bufferId) ||
      this.audioBuffers.has(bufferId) ||
      this.hydratingBufferIds.has(bufferId)
    ) {
      return false;
    }
    this.hydratingBufferIds.add(bufferId);
    try {
      const cached = await loadPcmBufferFromCache(bufferId);
      if (!cached || cached.channels.length === 0) return false;
      this.previewChannelsCache.set(bufferId, {
        sampleRate: cached.sampleRate,
        duration: cached.duration,
        channels: cached.channels,
      });
      if (this.ctx && !this.audioBuffers.has(bufferId)) {
        const buf = this.ctx.createBuffer(
          cached.channels.length,
          cached.channels[0].length,
          cached.sampleRate || this.ctx.sampleRate
        );
        for (let c = 0; c < cached.channels.length; c++) {
          buf.getChannelData(c).set(cached.channels[c]);
        }
        this.audioBuffers.set(bufferId, buf);
      }
      this.bufferLoadedListeners.forEach((cb) => {
        try {
          cb(bufferId);
        } catch {
          // ignore
        }
      });
      return true;
    } finally {
      this.hydratingBufferIds.delete(bufferId);
    }
  }

  /**
   * Deterministic seeded pseudo-random generator for reproducible drum & noise waveforms
   */
  private createNoiseSample(seedIdx: number): number {
    const x = Math.sin((seedIdx + 1) * 12.9898 + 78.233) * 43758.5453;
    return (x - Math.floor(x)) * 2 - 1;
  }

  /**
   * Build stereo or mono Float32Array PCM channels for built-in Simpler / Drum Pad sounds
   * so waveforms render real oscillation curves & noise transients immediately without AudioContext.
   */
  public getOrCreateDefaultSamplerChannels(): { sampleRate: number; duration: number; channels: Float32Array[] } {
    const existing = this.previewChannelsCache.get('default_sampler');
    if (existing) return existing;

    const rate = this.ctx?.sampleRate || 44100;
    const duration = 1.6;
    const length = Math.floor(rate * duration);
    const left = new Float32Array(length);
    const right = new Float32Array(length);
    const baseFreq = 261.63; // C4

    for (let i = 0; i < length; i++) {
      const t = i / rate;
      const env = Math.exp(-t * 2.8) * Math.min(1, t / 0.004);
      const harm1 = Math.sin(2 * Math.PI * baseFreq * t);
      const harm2 = 0.35 * Math.sin(2 * Math.PI * baseFreq * 2 * t) * Math.exp(-t * 3.5);
      const harm3 = 0.15 * Math.sin(2 * Math.PI * baseFreq * 3 * t) * Math.exp(-t * 4.5);
      const panOffset = 0.06 * Math.sin(2 * Math.PI * 3.2 * t);
      const val = (harm1 + harm2 + harm3) * env * 0.72;
      left[i] = Math.max(-1, Math.min(1, val * (1 + panOffset)));
      right[i] = Math.max(-1, Math.min(1, val * (1 - panOffset)));
    }

    const entry = { sampleRate: rate, duration, channels: [left, right] };
    this.previewChannelsCache.set('default_sampler', entry);
    return entry;
  }

  public getOrCreateDrumPadChannels(pad: DrumPad): { sampleRate: number; duration: number; channels: Float32Array[] } {
    const cacheKey = pad.bufferId || `pad_${pad.soundType}_${pad.pitchSemitones || 0}_${pad.durationSeconds}`;
    const existing = this.previewChannelsCache.get(cacheKey);
    if (existing) return existing;

    const rate = this.ctx?.sampleRate || 44100;
    const dur = Math.max(0.08, Math.min(2.0, pad.durationSeconds || 0.35));
    const length = Math.max(256, Math.floor(rate * dur));
    const pitchMul = Math.pow(2, (pad.pitchSemitones || 0) / 12);
    const sType = pad.soundType;

    // Hi-hats / shakers / closed hats render mono crisp transient noise (matching classic ASR mono display)
    const isMonoNoise = sType === 'hihat' || sType === 'shaker';
    const left = new Float32Array(length);
    const right = isMonoNoise ? null : new Float32Array(length);

    let phase = 0;
    for (let i = 0; i < length; i++) {
      const t = i / rate;
      const noise = this.createNoiseSample(i + (pad.id || 0) * 19937);
      let sample = 0;

      if (sType === 'kick' || sType === 'bass808') {
        const startF = (sType === 'kick' ? 155 : 85) * pitchMul;
        const endF = (sType === 'kick' ? 42 : 38) * pitchMul;
        const freq = endF + (startF - endF) * Math.exp(-t * 28);
        phase += (2 * Math.PI * freq) / rate;
        const click = t < 0.012 ? noise * Math.exp(-t * 320) * 0.45 : 0;
        const body = Math.sin(phase) * Math.exp(-t * (sType === 'kick' ? 6.5 : 3.2)) * 0.88;
        sample = Math.max(-1, Math.min(1, body + click));
      } else if (sType === 'snare') {
        const freq = (195 - 70 * (1 - Math.exp(-t * 20))) * pitchMul;
        phase += (2 * Math.PI * freq) / rate;
        const tone = Math.sin(phase) * Math.exp(-t * 14) * 0.55;
        const snap = noise * Math.exp(-t * 16) * 0.5;
        sample = Math.max(-1, Math.min(1, tone + snap));
      } else if (sType === 'hihat') {
        const metal = (Math.sin(2 * Math.PI * 3400 * t) + Math.sin(2 * Math.PI * 5230 * t)) * 0.15;
        sample = Math.max(-1, Math.min(1, (noise * 0.85 + metal) * Math.exp(-t * 22)));
      } else if (sType === 'openhat' || sType === 'crash' || sType === 'ride') {
        const decay = sType === 'crash' ? 3.2 : 6.5;
        const ring = sType === 'ride' ? Math.sin(2 * Math.PI * 1850 * t) * 0.25 : 0;
        sample = Math.max(-1, Math.min(1, (noise * 0.72 + ring) * Math.exp(-t * decay)));
      } else if (sType === 'clap') {
        const burst =
          Math.exp(-Math.max(0, t - 0.0) * 180) +
          Math.exp(-Math.max(0, t - 0.012) * 180) +
          Math.exp(-Math.max(0, t - 0.024) * 180) +
          Math.exp(-Math.max(0, t - 0.036) * 14);
        sample = Math.max(-1, Math.min(1, noise * Math.min(1, burst) * 0.75));
      } else if (sType === 'tom') {
        const freq = (165 - 85 * (1 - Math.exp(-t * 12))) * pitchMul;
        phase += (2 * Math.PI * freq) / rate;
        sample = Math.max(-1, Math.min(1, Math.sin(phase) * Math.exp(-t * 8) * 0.85));
      } else {
        const freq = 580 * pitchMul;
        phase += (2 * Math.PI * freq) / rate;
        sample = Math.max(-1, Math.min(1, (Math.sin(phase) * 0.6 + noise * 0.25) * Math.exp(-t * 18)));
      }

      left[i] = sample;
      if (right) {
        right[i] = sample;
      }
    }

    const channels = right ? [left, right] : [left];
    const entry = { sampleRate: rate, duration: dur, channels };
    this.previewChannelsCache.set(cacheKey, entry);
    return entry;
  }

  private getReversedPreviewChannels(
    baseKey: string,
    forward: { sampleRate: number; duration: number; channels: Float32Array[] }
  ): { sampleRate: number; duration: number; channels: Float32Array[] } {
    const revKey = getEffectiveSampleBufferKey(baseKey, true);
    const cached = this.previewChannelsCache.get(revKey);
    if (cached && cached.channels.length === forward.channels.length && cached.channels[0]?.length === forward.channels[0]?.length) {
      return cached;
    }
    const entry = {
      sampleRate: forward.sampleRate,
      duration: forward.duration,
      channels: reverseFloat32Channels(forward.channels),
    };
    this.previewChannelsCache.set(revKey, entry);
    return entry;
  }

  private getDrumPadForwardCacheKey(pad: DrumPad): string {
    return pad.bufferId || `pad_${pad.soundType}_${pad.pitchSemitones || 0}_${pad.durationSeconds}`;
  }

  public getReversedAudioBuffer(bufferId: string, drumPad?: DrumPad): AudioBuffer | undefined {
    if (!this.ctx) return undefined;
    const baseKey = drumPad && !drumPad.bufferId ? this.getDrumPadForwardCacheKey(drumPad) : bufferId;
    const revKey = getEffectiveSampleBufferKey(baseKey, true);
    const existingRev = this.audioBuffers.get(revKey);
    if (existingRev) return existingRev;

    if (drumPad && !drumPad.bufferId) {
      const revChannels = this.getWaveformChannels(undefined, drumPad, true);
      if (!revChannels || revChannels.channels.length === 0) return undefined;
      const buf = this.ctx.createBuffer(
        revChannels.channels.length,
        revChannels.channels[0].length,
        revChannels.sampleRate || this.ctx.sampleRate
      );
      for (let c = 0; c < revChannels.channels.length; c++) {
        buf.getChannelData(c).set(revChannels.channels[c]);
      }
      this.audioBuffers.set(revKey, buf);
      return buf;
    }

    const orig = this.ensureSamplerAudioBuffer(bufferId);
    if (!orig) return undefined;
    const revBuf = this.ctx.createBuffer(orig.numberOfChannels, orig.length, orig.sampleRate);
    for (let c = 0; c < orig.numberOfChannels; c++) {
      const src = orig.getChannelData(c);
      const dest = revBuf.getChannelData(c);
      const last = orig.length - 1;
      for (let i = 0; i < orig.length; i++) {
        dest[i] = src[last - i];
      }
    }
    this.audioBuffers.set(revKey, revBuf);
    return revBuf;
  }

  private ensureDrumPadPcmBuffer(pad: DrumPad): { buffer: AudioBuffer; pitchBakedIn: boolean } | undefined {
    if (!this.ctx) return undefined;
    if (pad.bufferId) {
      const buffer = pad.reverse
        ? this.getReversedAudioBuffer(pad.bufferId)
        : this.ensureSamplerAudioBuffer(pad.bufferId);
      return buffer ? { buffer, pitchBakedIn: false } : undefined;
    }
    const baseKey = this.getDrumPadForwardCacheKey(pad);
    const targetKey = getEffectiveSampleBufferKey(baseKey, pad.reverse);
    const existing = this.audioBuffers.get(targetKey);
    if (existing) {
      return { buffer: existing, pitchBakedIn: true };
    }
    const pcm = this.getWaveformChannels(undefined, pad, pad.reverse);
    if (!pcm || pcm.channels.length === 0) return undefined;
    const buf = this.ctx.createBuffer(
      pcm.channels.length,
      pcm.channels[0].length,
      pcm.sampleRate || this.ctx.sampleRate
    );
    for (let c = 0; c < pcm.channels.length; c++) {
      buf.getChannelData(c).set(pcm.channels[c]);
    }
    this.audioBuffers.set(targetKey, buf);
    return { buffer: buf, pitchBakedIn: true };
  }

  /**
   * Retrieve genuine PCM Float32Array[] channels for high-detail CanvasWaveform rendering.
   */
  public getWaveformChannels(
    bufferId?: string,
    drumPad?: DrumPad,
    reverse?: boolean
  ): { sampleRate: number; duration: number; channels: Float32Array[] } | null {
    const wantReverse = Boolean(reverse ?? drumPad?.reverse);

    if (bufferId) {
      let forward: { sampleRate: number; duration: number; channels: Float32Array[] } | null = null;
      const buf = this.audioBuffers.get(bufferId);
      if (buf && buf.length > 0) {
        const channels: Float32Array[] = [];
        for (let c = 0; c < buf.numberOfChannels; c++) {
          channels.push(buf.getChannelData(c));
        }
        forward = { sampleRate: buf.sampleRate, duration: buf.duration, channels };
      } else {
        const cached = this.previewChannelsCache.get(bufferId);
        if (cached) {
          forward = cached;
        } else if (bufferId === 'default_sampler') {
          forward = this.getOrCreateDefaultSamplerChannels();
        }
      }
      if (forward) {
        return wantReverse ? this.getReversedPreviewChannels(bufferId, forward) : forward;
      }
    }
    if (drumPad) {
      const forward = this.getOrCreateDrumPadChannels(drumPad);
      if (!wantReverse) return forward;
      return this.getReversedPreviewChannels(this.getDrumPadForwardCacheKey(drumPad), forward);
    }
    return null;
  }

  private ensureSamplerAudioBuffer(bufferId: string): AudioBuffer | undefined {
    if (!this.ctx) return undefined;
    if (this.audioBuffers.has(bufferId)) {
      return this.audioBuffers.get(bufferId);
    }
    if (bufferId === 'default_sampler') {
      this.initDefaultBuffers();
      return this.audioBuffers.get('default_sampler');
    }
    const cached = this.previewChannelsCache.get(bufferId);
    if (cached && cached.channels.length > 0) {
      const buf = this.ctx.createBuffer(
        cached.channels.length,
        cached.channels[0].length,
        cached.sampleRate || this.ctx.sampleRate
      );
      for (let c = 0; c < cached.channels.length; c++) {
        buf.getChannelData(c).set(cached.channels[c]);
      }
      this.audioBuffers.set(bufferId, buf);
      return buf;
    }
    return undefined;
  }

  private initDefaultBuffers() {
    if (!this.ctx) return;
    if (!this.audioBuffers.has('default_sampler')) {
      const def = this.getOrCreateDefaultSamplerChannels();
      const buffer = this.ctx.createBuffer(
        def.channels.length,
        def.channels[0].length,
        this.ctx.sampleRate
      );
      for (let c = 0; c < def.channels.length; c++) {
        buffer.getChannelData(c).set(def.channels[c]);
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

  private createReverbImpulseBuffer(targetCtx: BaseAudioContext): AudioBuffer {
    const rate = targetCtx.sampleRate;
    const length = Math.max(1, Math.floor(rate * 1.5));
    const impulse = targetCtx.createBuffer(2, length, rate);
    const left = impulse.getChannelData(0);
    const right = impulse.getChannelData(1);
    const decay = 2.0;

    for (let i = 0; i < length; i++) {
      const n = i / length;
      const factor = Math.exp(-n * decay);
      left[i] = (Math.random() * 2 - 1) * factor;
      right[i] = (Math.random() * 2 - 1) * factor;
    }
    return impulse;
  }

  private initReverbImpulse() {
    if (!this.ctx) return;
    this.impulseBuffer = this.createReverbImpulseBuffer(this.ctx);
  }

  public setMasterVolume(val: number) {
    this.lastMasterVolume = Math.max(0, Math.min(1.5, val));
    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime;
      const param = this.masterGain.gain;
      param.cancelScheduledValues(now);
      param.setValueAtTime(param.value, now);
      param.linearRampToValueAtTime(this.lastMasterVolume, now + 0.004);
    }
    if (this.workletNode) {
      this.workletNode.port.postMessage({
        type: 'set-param',
        masterGain: this.lastMasterVolume,
      });
    }
  }

  private recordMasterTruePeakLinear(peakLinear: number) {
    const dbtp = linearToDbTP(peakLinear);
    this.masterTruePeakDbtp = dbtp;
    const latched = evaluateTruePeakLatch({
      currentDbtp: dbtp,
      ceilingDbtp: this.masterTruePeakCeilingDbtp,
      prevClipped: this.masterTruePeakClipped,
      prevMaxDbtp: this.masterTruePeakMaxDbtp,
    });
    this.masterTruePeakClipped = latched.clipped;
    this.masterTruePeakMaxDbtp = latched.maxDbtp;
  }

  public getMasterTruePeakStatus(): {
    currentDbtp: number;
    maxDbtp: number;
    clipped: boolean;
    ceilingDbtp: number;
  } {
    const workletFresh = performance.now() - this.truePeakWorkletUpdatedAt < 250;
    if (!workletFresh && this.ctx && this.masterAnalyserL && this.masterAnalyserR) {
      if (
        typeof this.masterAnalyserL.getFloatTimeDomainData === 'function' &&
        typeof this.masterAnalyserR.getFloatTimeDomainData === 'function'
      ) {
        this.masterAnalyserL.getFloatTimeDomainData(this.masterPeakBufL);
        this.masterAnalyserR.getFloatTimeDomainData(this.masterPeakBufR);
        const peakLinear = this.fallbackTruePeakDetector.processBlock(
          this.masterPeakBufL,
          this.masterPeakBufR
        );
        this.recordMasterTruePeakLinear(peakLinear);
      }
    }
    return {
      currentDbtp: this.masterTruePeakDbtp,
      maxDbtp: this.masterTruePeakMaxDbtp,
      clipped: this.masterTruePeakClipped,
      ceilingDbtp: this.masterTruePeakCeilingDbtp,
    };
  }

  public setMasterTruePeakCeiling(ceilingDbtp: number) {
    this.masterTruePeakCeilingDbtp = ceilingDbtp <= -0.5 ? -1.0 : 0.0;
  }

  public resetMasterTruePeakClip() {
    this.masterTruePeakClipped = false;
    this.masterTruePeakMaxDbtp = this.masterTruePeakDbtp;
  }

  /**
   * Diagnostic / test helper: evaluate pre-allocated 4x True Peak buffer directly on master meter
   */
  public pushMasterTruePeakTestPeak(peakLinear: number) {
    this.truePeakWorkletUpdatedAt = performance.now();
    this.recordMasterTruePeakLinear(peakLinear);
  }

  private readAnalyserPeak(analyser: AnalyserNode | null, scratch: Float32Array<ArrayBuffer>): number {
    if (!analyser) return 0;
    if (typeof analyser.getFloatTimeDomainData === 'function') {
      const len = Math.min(scratch.length, analyser.fftSize);
      const view = len === scratch.length ? scratch : new Float32Array(len);
      analyser.getFloatTimeDomainData(view);
      return computePeakFromSamples(view);
    }
    const byteData = new Uint8Array(analyser.frequencyBinCount);
    analyser.getByteTimeDomainData(byteData);
    let maxVal = 0;
    for (let i = 0; i < byteData.length; i++) {
      const val = Math.abs(byteData[i] - 128) / 128;
      if (val > maxVal) maxVal = val;
    }
    return maxVal;
  }

  public applyLiveMasterBusState(
    masterFxChain?: MasterFxChainNode[],
    dynamics?: MasterLimiterClipperState
  ) {
    if (masterFxChain) this.masterFxChainState = masterFxChain;
    if (dynamics) this.masterDynamicsState = dynamics;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const tc = 0.012;

    // 1. Live Master AbleEQ Pro + Legacy 4-Band EQ hot-swappable during active playback
    const activeMasterPro = getActiveAbleEqProFromChain(this.masterFxChainState);
    if (this.masterAbleEq) {
      this.masterAbleEq.applyState(activeMasterPro, !activeMasterPro);
    }
    const bands = getActiveParametricEqBands(this.masterFxChainState);
    if (this.masterEqFilters && !activeMasterPro) {
      for (let i = 0; i < 4; i++) {
        const node = this.masterEqFilters[i];
        const b = bands?.[i];
        if (b && b.enabled) {
          if (node.type !== b.type) node.type = b.type;
          node.frequency.setTargetAtTime(Math.max(20, Math.min(20000, b.freqHz)), now, tc);
          node.Q.setTargetAtTime(Math.max(0.25, Math.min(18, b.q)), now, tc);
          node.gain.setTargetAtTime(Math.max(-18, Math.min(18, b.gainDb)), now, tc);
        } else {
          node.gain.setTargetAtTime(0, now, tc);
        }
      }
    }

    // Check if masterFxChain has a brickwall_limiter card overriding dynamics
    const findCards = (nodes: MasterFxChainNode[]): MasterFxCardNode[] =>
      nodes.flatMap((n) => (n.kind === 'effect' ? [n] : findCards(n.children)));
    const allMasterCards = findCards(this.masterFxChainState).filter((c) => c.enabled);
    const limiterCard = allMasterCards.find((c) => c.effectId === 'brickwall_limiter');
    const dyn = this.masterDynamicsState;

    // 2. Stage 1 Analog Soft Clipper
    if (this.masterSoftClipper && this.masterSoftClipWet && this.masterSoftClipDry) {
      if (dyn.softClipEnabled) {
        this.masterSoftClipper.curve = buildSoftClipperCurve({
          knee: dyn.softClipKnee,
          thresholdDb: dyn.softClipThresholdDb,
          driveDb: dyn.softClipDriveDb,
          harmonicsPct: dyn.softClipHarmonics,
        }) as Float32Array<ArrayBuffer>;
        this.masterSoftClipWet.gain.setTargetAtTime(1, now, tc);
        this.masterSoftClipDry.gain.setTargetAtTime(0, now, tc);
      } else {
        this.masterSoftClipWet.gain.setTargetAtTime(0, now, tc);
        this.masterSoftClipDry.gain.setTargetAtTime(1, now, tc);
      }
    }

    // 3. Stage 2 True-Peak Brickwall Limiter
    const limActive = dyn.limiterEnabled || Boolean(limiterCard);
    const limDriveDb = limiterCard
      ? Number((limiterCard.activeSlot === 'A' ? limiterCard.paramsA : limiterCard.paramsB).gainBoost ?? dyn.limiterDriveDb)
      : dyn.limiterDriveDb;
    const limCeilingDb = limiterCard
      ? Number((limiterCard.activeSlot === 'A' ? limiterCard.paramsA : limiterCard.paramsB).ceiling ?? dyn.limiterCeilingDb)
      : dyn.limiterCeilingDb;
    const limReleaseMs = dyn.limiterAutoRelease
      ? 65
      : limiterCard
        ? Number((limiterCard.activeSlot === 'A' ? limiterCard.paramsA : limiterCard.paramsB).release ?? dyn.limiterReleaseMs)
        : dyn.limiterReleaseMs;

    if (this.masterLookaheadDelay) {
      this.masterLookaheadDelay.delayTime.setTargetAtTime(
        limActive ? Math.max(0, Math.min(0.01, dyn.limiterLookaheadMs / 1000)) : 0,
        now,
        tc
      );
    }
    if (this.masterLimiterDrive) {
      this.masterLimiterDrive.gain.setTargetAtTime(
        limActive ? dbToLinear(Math.max(0, Math.min(24, limDriveDb))) : 1,
        now,
        tc
      );
    }
    if (this.masterLimiter) {
      this.masterLimiter.threshold.setTargetAtTime(
        limActive ? Math.max(-24, Math.min(0, limCeilingDb)) : 0,
        now,
        tc
      );
      this.masterLimiter.ratio.setTargetAtTime(limActive ? 20 : 1, now, tc);
      this.masterLimiter.release.setTargetAtTime(
        Math.max(0.005, Math.min(0.5, limReleaseMs / 1000)),
        now,
        tc
      );
    }
    if (this.masterSafetyClamp) {
      const clampCeiling = dyn.autoSafetyClamp ? Math.min(-0.1, limCeilingDb) : 0;
      this.masterSafetyClamp.curve = buildSoftClipperCurve({
        knee: 'hard_clip',
        thresholdDb: clampCeiling,
        driveDb: 0,
        harmonicsPct: 0,
      }) as Float32Array<ArrayBuffer>;
    }
    this.masterTruePeakCeilingDbtp = limCeilingDb;
  }

  public getMasterDynamicsTelemetry(): {
    gainReductionDb: number;
    shortTermLufs: number;
    integratedLufs: number;
    outputPeakDbTP: number;
    safetyClamped: boolean;
  } {
    let peakLin = 0;
    let rmsLin = 0;
    if (this.masterAnalyserL && this.masterAnalyserR) {
      this.masterAnalyserL.getFloatTimeDomainData(this.masterPeakBufL);
      this.masterAnalyserR.getFloatTimeDomainData(this.masterPeakBufR);
      let sumSq = 0;
      const n = this.masterPeakBufL.length;
      for (let i = 0; i < n; i++) {
        const sL = this.masterPeakBufL[i];
        const sR = this.masterPeakBufR[i];
        peakLin = Math.max(peakLin, Math.abs(sL), Math.abs(sR));
        sumSq += 0.5 * (sL * sL + sR * sR);
      }
      rmsLin = Math.sqrt(sumSq / Math.max(1, n));
    }

    const snap = evaluateMasterDynamicsSnapshot({
      inputPeakLinear: peakLin,
      inputRmsLinear: rmsLin,
      dynamics: this.masterDynamicsState,
    });
    const nodeGr = this.masterLimiter ? Math.max(0, -(this.masterLimiter.reduction || 0)) : 0;
    const grDb = Number(Math.max(nodeGr, snap.gainReductionDb).toFixed(1));

    if (rmsLin > 0.0005) {
      this.masterIntegratedLufsSum += snap.shortTermLufs;
      this.masterIntegratedLufsCount += 1;
    }
    const integratedLufs =
      this.masterIntegratedLufsCount > 0
        ? Number((this.masterIntegratedLufsSum / this.masterIntegratedLufsCount).toFixed(1))
        : snap.shortTermLufs;

    return {
      gainReductionDb: grDb,
      shortTermLufs: snap.shortTermLufs,
      integratedLufs,
      outputPeakDbTP: snap.outputPeakDbTP,
      safetyClamped: snap.safetyClamped,
    };
  }

  public resetIntegratedLufs() {
    this.masterIntegratedLufsSum = 0;
    this.masterIntegratedLufsCount = 0;
  }

  public setConsoleMixState(opts: {
    vcaGroups?: VcaGroup[];
    vcaGroupsSuspended?: boolean;
    crossfaderPosition?: number;
    controlRoom?: MasterControlRoomState;
  }) {
    if (opts.vcaGroups) this.consoleVcaGroups = opts.vcaGroups;
    if (opts.vcaGroupsSuspended !== undefined) this.consoleVcaSuspended = opts.vcaGroupsSuspended;
    if (opts.crossfaderPosition !== undefined) this.consoleCrossfaderPos = opts.crossfaderPosition;
    if (opts.controlRoom) {
      this.applyControlRoomState(opts.controlRoom);
    }
    if (this.ctx) {
      const now = this.ctx.currentTime;
      const allTracksList = Array.from(this.pendingTracks.values());
      this.pendingTracks.forEach((pt) => {
        const ptNodes = this.trackNodes.get(pt.id);
        if (!ptNodes) return;
        const muted = evaluateGroupAndTrackMute(pt, allTracksList);
        const eff = resolveEffectiveTrackOutputGain({
          track: pt,
          vcaGroups: this.consoleVcaGroups,
          vcaGroupsSuspended: this.consoleVcaSuspended,
          crossfaderPosition: this.consoleCrossfaderPos,
        });
        const target = muted || eff.vcaMuted ? 0 : eff.gain;
        ptNodes.output.gain.setTargetAtTime(target, now, 0.008);
      });
    }
  }

  public applyControlRoomState(state: MasterControlRoomState) {
    this.masterControlRoomState = { ...state };
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const tc = 0.01;
    if (this.masterMonoGainLL && this.masterMonoGainLR && this.masterMonoGainRL && this.masterMonoGainRR) {
      if (state.monoCheck) {
        this.masterMonoGainLL.gain.setTargetAtTime(0.5, now, tc);
        this.masterMonoGainLR.gain.setTargetAtTime(0.5, now, tc);
        this.masterMonoGainRL.gain.setTargetAtTime(0.5, now, tc);
        this.masterMonoGainRR.gain.setTargetAtTime(0.5, now, tc);
      } else {
        this.masterMonoGainLL.gain.setTargetAtTime(1, now, tc);
        this.masterMonoGainLR.gain.setTargetAtTime(0, now, tc);
        this.masterMonoGainRL.gain.setTargetAtTime(0, now, tc);
        this.masterMonoGainRR.gain.setTargetAtTime(1, now, tc);
      }
    }
    if (this.masterDimGain) {
      const dimMul = state.dimEnabled ? dbToLinearSafe(state.dimDb ?? -20) : 1;
      this.masterDimGain.gain.setTargetAtTime(dimMul, now, tc);
    }
    const useRefFile = Boolean(state.referenceActive && this.referenceAudioBuffer);
    if (this.masterMixMonitorGain && this.referenceGainNode) {
      this.masterMixMonitorGain.gain.setTargetAtTime(useRefFile ? 0 : 1, now, tc);
      this.referenceGainNode.gain.setTargetAtTime(
        useRefFile ? Math.max(0, Math.min(1.2, state.referenceVolume ?? 0.85)) : 0,
        now,
        tc
      );
    }
  }

  public async loadReferenceTrackFile(file: File): Promise<{ label: string; durationSec: number }> {
    const ctx = await this.initContext();
    const arr = await file.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arr);
    this.referenceAudioBuffer = decoded;
    return { label: file.name.replace(/\.[^.]+$/, ''), durationSec: decoded.duration };
  }

  public hasLoadedReferenceBuffer(): boolean {
    return Boolean(this.referenceAudioBuffer);
  }

  public startReferencePlayback(offsetSec: number = 0) {
    if (!this.ctx || !this.referenceAudioBuffer || !this.referenceGainNode) return;
    this.stopReferencePlayback();
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = this.referenceAudioBuffer;
      src.loop = true;
      src.connect(this.referenceGainNode);
      const safeOffset =
        this.referenceAudioBuffer.duration > 0.1
          ? Math.max(0, offsetSec % this.referenceAudioBuffer.duration)
          : 0;
      src.start(this.ctx.currentTime, safeOffset);
      this.referenceSourceNode = src;
    } catch {
      // ignore
    }
  }

  public stopReferencePlayback() {
    if (this.referenceSourceNode) {
      try {
        this.referenceSourceNode.stop();
        this.referenceSourceNode.disconnect();
      } catch {
        // ignore
      }
      this.referenceSourceNode = null;
    }
  }

  /**
   * Computes live Master Control Room telemetry (LUFS, Peak/RMS dB, Stereo Phase Correlation & Balance).
   */
  public getControlRoomTelemetry(): {
    shortTermLufs: number;
    integratedLufs: number;
    peakDb: number;
    rmsDb: number;
    correlation: number;
    balance: number;
  } {
    const dyn = this.getMasterDynamicsTelemetry();
    let sumL2 = 0;
    let sumR2 = 0;
    let sumLR = 0;
    let peak = 0;
    const n = this.masterPeakBufL.length;
    if (this.masterAnalyserL && this.masterAnalyserR) {
      for (let i = 0; i < n; i++) {
        const l = this.masterPeakBufL[i];
        const r = this.masterPeakBufR[i];
        sumL2 += l * l;
        sumR2 += r * r;
        sumLR += l * r;
        const aL = Math.abs(l);
        const aR = Math.abs(r);
        if (aL > peak) peak = aL;
        if (aR > peak) peak = aR;
      }
    }
    const rmsL = Math.sqrt(sumL2 / Math.max(1, n));
    const rmsR = Math.sqrt(sumR2 / Math.max(1, n));
    const rmsAvg = 0.5 * (rmsL + rmsR);
    const denom = Math.sqrt(sumL2 * sumR2);
    const correlation = denom > 1e-8 ? Math.max(-1, Math.min(1, sumLR / denom)) : 1;
    const balSum = rmsL + rmsR;
    const balance = balSum > 1e-6 ? Math.max(-1, Math.min(1, (rmsR - rmsL) / balSum)) : 0;
    const peakDb = peak > 1e-5 ? 20 * Math.log10(peak) : -96;
    const rmsDb = rmsAvg > 1e-5 ? 20 * Math.log10(rmsAvg) : -96;
    return {
      shortTermLufs: dyn.shortTermLufs,
      integratedLufs: dyn.integratedLufs,
      peakDb: Number(peakDb.toFixed(1)),
      rmsDb: Number(rmsDb.toFixed(1)),
      correlation: Number(correlation.toFixed(2)),
      balance: Number(balance.toFixed(2)),
    };
  }

  /**
   * Zero-allocation per-track time-domain samples for Alt/Opt+W scrolling waveform meter mode.
   */
  public readTrackMeterTimeDomain(trackId: string, outSamples: Float32Array<ArrayBuffer>): boolean {
    if (!this.ctx) return false;
    const nodes = this.trackNodes.get(trackId);
    if (!nodes) return false;
    if (typeof nodes.analyserL.getFloatTimeDomainData === 'function') {
      nodes.analyserL.getFloatTimeDomainData(outSamples);
      return true;
    }
    return false;
  }

  public getMasterPeakLevels(): StereoLevels {
    if (!this.masterAnalyserL || !this.masterAnalyserR) return { left: 0, right: 0 };
    const peakL = this.readAnalyserPeak(this.masterAnalyserL, this.masterSampleBuf);
    const peakR = this.readAnalyserPeak(this.masterAnalyserR, this.masterSampleBuf);
    return {
      left: peakToMeterPercent(peakL),
      right: peakToMeterPercent(peakR),
    };
  }

  /**
   * Zero-allocation readout for FL-style Toolbar Master Output Monitor (Oscilloscope / Spectrogram + L/R Peaks).
   */
  public getMasterOutputMonitorData(
    timeL: Float32Array<ArrayBuffer>,
    timeR: Float32Array<ArrayBuffer>,
    freqBytes: Uint8Array<ArrayBuffer>
  ): {
    sampleRate: number;
    peakL: number;
    peakR: number;
    hasSignal: boolean;
  } {
    if (!this.ctx || !this.masterAnalyserL || !this.masterAnalyserR) {
      timeL.fill(0);
      timeR.fill(0);
      freqBytes.fill(0);
      return { sampleRate: 48000, peakL: 0, peakR: 0, hasSignal: false };
    }

    this.masterAnalyserL.getFloatTimeDomainData(timeL);
    this.masterAnalyserR.getFloatTimeDomainData(timeR);
    this.masterAnalyserL.getByteFrequencyData(freqBytes);

    let peakL = 0;
    let peakR = 0;
    for (let i = 0; i < timeL.length; i++) {
      const aL = Math.abs(timeL[i]);
      if (aL > peakL) peakL = aL;
    }
    for (let i = 0; i < timeR.length; i++) {
      const aR = Math.abs(timeR[i]);
      if (aR > peakR) peakR = aR;
    }

    return {
      sampleRate: this.ctx.sampleRate || 48000,
      peakL,
      peakR,
      hasSignal: peakL > 0.0005 || peakR > 0.0005,
    };
  }

  public getTrackPeakLevels(tracks: Track[]): Record<string, StereoLevels> {
    const out: Record<string, StereoLevels> = {};
    const hasFreshWasm = performance.now() - this.wasmPeakUpdatedAt < 250;

    for (const track of tracks) {
      const effectiveMute = evaluateGroupAndTrackMute(track, tracks);
      if (effectiveMute) {
        out[track.id] = { left: 0, right: 0 };
        continue;
      }

      let peakL = 0;
      let peakR = 0;

      const nodes = this.trackNodes.get(track.id);
      if (nodes) {
        peakL = Math.max(peakL, this.readAnalyserPeak(nodes.analyserL, this.trackSampleBuf));
        peakR = Math.max(peakR, this.readAnalyserPeak(nodes.analyserR, this.trackSampleBuf));
      }

      if (hasFreshWasm) {
        const busIdx = this.trackBusIndices.get(track.id);
        if (busIdx !== undefined) {
          peakL = Math.max(peakL, this.wasmTrackPeaks[busIdx * 2] || 0);
          peakR = Math.max(peakR, this.wasmTrackPeaks[busIdx * 2 + 1] || 0);
        }
      }

      out[track.id] = {
        left: peakToMeterPercent(peakL),
        right: peakToMeterPercent(peakR),
      };
    }

    return out;
  }

  public setSpectrumInspectedTracks(trackIds: string[]) {
    this.inspectedSpectrumTrackIds.clear();
    for (const id of trackIds) {
      if (id && id !== 'master') {
        this.inspectedSpectrumTrackIds.add(id);
      }
    }
  }

  private ensureMasterSpectrumTap(): { analyserL: AnalyserNode; analyserR: AnalyserNode } | null {
    if (!this.ctx || !this.masterLimiter) return null;
    if (!this.masterSpecAnalyserL || !this.masterSpecAnalyserR) {
      const splitter = this.ctx.createChannelSplitter(2);
      const analyserL = this.ctx.createAnalyser();
      analyserL.fftSize = 8192;
      analyserL.smoothingTimeConstant = 0;
      const analyserR = this.ctx.createAnalyser();
      analyserR.fftSize = 8192;
      analyserR.smoothingTimeConstant = 0;

      this.masterLimiter.connect(splitter);
      splitter.connect(analyserL, 0);
      splitter.connect(analyserR, 1);

      this.masterSpecSplitter = splitter;
      this.masterSpecAnalyserL = analyserL;
      this.masterSpecAnalyserR = analyserR;
    }
    return {
      analyserL: this.masterSpecAnalyserL,
      analyserR: this.masterSpecAnalyserR,
    };
  }

  private ensureTrackSpectrumTap(
    trackId: string
  ): { analyserL: AnalyserNode; analyserR: AnalyserNode } | null {
    if (!this.ctx) return null;
    const existing = this.trackSpecTaps.get(trackId);
    if (existing) return existing;
    const nodes = this.trackNodes.get(trackId);
    if (!nodes) return null;

    const splitter = this.ctx.createChannelSplitter(2);
    const analyserL = this.ctx.createAnalyser();
    analyserL.fftSize = 8192;
    analyserL.smoothingTimeConstant = 0;
    const analyserR = this.ctx.createAnalyser();
    analyserR.fftSize = 8192;
    analyserR.smoothingTimeConstant = 0;

    nodes.panner.connect(splitter);
    splitter.connect(analyserL, 0);
    splitter.connect(analyserR, 1);

    const tap = { splitter, analyserL, analyserR };
    this.trackSpecTaps.set(trackId, tap);
    return tap;
  }

  /**
   * Non-blocking stereo ring-buffer capture into caller-owned pre-allocated Float32Arrays.
   * Zero allocations on the audio callback or animation loop.
   */
  public readStereoSpectrumTimeDomain(
    sourceId: 'master' | string,
    outLeft: Float32Array<ArrayBuffer>,
    outRight: Float32Array<ArrayBuffer>
  ): { sampleRate: number; active: boolean } {
    if (!this.ctx) {
      outLeft.fill(0);
      outRight.fill(0);
      return { sampleRate: 48000, active: false };
    }

    const tap =
      sourceId === 'master'
        ? this.ensureMasterSpectrumTap()
        : this.ensureTrackSpectrumTap(sourceId);

    if (!tap) {
      outLeft.fill(0);
      outRight.fill(0);
      return { sampleRate: this.ctx.sampleRate || 48000, active: false };
    }

    if (typeof tap.analyserL.getFloatTimeDomainData === 'function') {
      tap.analyserL.getFloatTimeDomainData(outLeft);
      tap.analyserR.getFloatTimeDomainData(outRight);
    } else {
      outLeft.fill(0);
      outRight.fill(0);
    }

    return {
      sampleRate: this.ctx.sampleRate || 48000,
      active: this.ctx.state === 'running',
    };
  }

  public readAbleEqPrePostTimeDomain(
    targetId: 'master' | string,
    preL: Float32Array<ArrayBuffer>,
    preR: Float32Array<ArrayBuffer>,
    postL: Float32Array<ArrayBuffer>,
    postR: Float32Array<ArrayBuffer>
  ): { sampleRate: number; active: boolean } {
    if (!this.ctx) {
      preL.fill(0);
      preR.fill(0);
      postL.fill(0);
      postR.fill(0);
      return { sampleRate: 48000, active: false };
    }
    const eqProc =
      targetId === 'master' ? this.masterAbleEq : this.trackNodes.get(targetId)?.ableEq ?? null;
    if (!eqProc) {
      const res = this.readStereoSpectrumTimeDomain(targetId, postL, postR);
      preL.set(postL);
      preR.set(postR);
      return res;
    }
    eqProc.readPreTimeDomain(preL, preR);
    eqProc.readPostTimeDomain(postL, postR);
    return {
      sampleRate: this.ctx.sampleRate || 48000,
      active: this.ctx.state === 'running',
    };
  }

  public getTrackRmsDbForDynamicEq(sourceId: 'master' | string, selfTargetId: 'master' | string): number {
    if (!this.ctx) return -96;
    const resolvedId = sourceId === 'self' ? selfTargetId : sourceId;
    if (resolvedId === 'master') {
      if (!this.masterAnalyserL) return -96;
      this.masterAnalyserL.getFloatTimeDomainData(this.masterSampleBuf);
      let sum = 0;
      for (let i = 0; i < this.masterSampleBuf.length; i++) {
        sum += this.masterSampleBuf[i] * this.masterSampleBuf[i];
      }
      const rms = Math.sqrt(sum / this.masterSampleBuf.length);
      return rms > 1e-6 ? 20 * Math.log10(rms) : -96;
    }
    const tNodes = this.trackNodes.get(resolvedId);
    if (!tNodes) return -96;
    tNodes.analyserL.getFloatTimeDomainData(this.trackSampleBuf);
    let sum = 0;
    for (let i = 0; i < this.trackSampleBuf.length; i++) {
      sum += this.trackSampleBuf[i] * this.trackSampleBuf[i];
    }
    const rms = Math.sqrt(sum / this.trackSampleBuf.length);
    return rms > 1e-6 ? 20 * Math.log10(rms) : -96;
  }

  public getActiveMidiPitchForDynamicEq(
    sourceId: 'master' | string,
    selfTargetId: 'master' | string
  ): number | null {
    const resolvedId = sourceId === 'self' ? selfTargetId : sourceId;
    if (resolvedId === 'master') {
      const vals = Array.from(this.lastActiveMidiPitchByTrack.values());
      return vals.length > 0 ? vals[vals.length - 1] : null;
    }
    return this.lastActiveMidiPitchByTrack.get(resolvedId) ?? null;
  }

  public getAbleEqLiveMetrics(targetId: 'master' | string): {
    dynamicOffsets: Record<string, number>;
    midiFreqs: Record<string, number>;
  } {
    const eqProc =
      targetId === 'master' ? this.masterAbleEq : this.trackNodes.get(targetId)?.ableEq ?? null;
    if (!eqProc) return { dynamicOffsets: {}, midiFreqs: {} };
    return {
      dynamicOffsets: eqProc.activeDynamicOffsets,
      midiFreqs: eqProc.activeMidiFreqOverrides,
    };
  }

  public tickAbleEqDynamicsForTarget(targetId: 'master' | string): Record<string, number> {
    const eqProc =
      targetId === 'master' ? this.masterAbleEq : this.trackNodes.get(targetId)?.ableEq ?? null;
    if (!eqProc) return {};
    eqProc.tickDynamics(
      (scId) => this.getTrackRmsDbForDynamicEq(scId, targetId),
      (scId) => this.getActiveMidiPitchForDynamicEq(scId, targetId)
    );
    return eqProc.activeDynamicOffsets;
  }

  /**
   * Ctrl + Click narrow-band solo sweep filter on the master monitoring stage.
   * Spectrum visual tap sits upstream of this filter so the full spectrum stays visible while sweeping.
   */
  public setSpectrumSoloSweep(active: boolean, freqHz: number, q: number = 6.5) {
    if (!this.ctx || !this.masterDryGain || !this.masterSweepWetGain || !this.masterSweepFilter) {
      return;
    }
    const now = this.ctx.currentTime;
    const clampedFreq = Math.max(20, Math.min(20000, freqHz));
    const clampedQ = Math.max(1.5, Math.min(18, q));

    this.masterSweepFilter.frequency.setTargetAtTime(clampedFreq, now, 0.01);
    this.masterSweepFilter.Q.setTargetAtTime(clampedQ, now, 0.015);
    this.masterDryGain.gain.setTargetAtTime(active ? 0 : 1, now, 0.008);
    this.masterSweepWetGain.gain.setTargetAtTime(active ? 1 : 0, now, 0.008);
  }

  public registerTrack(track: Track) {
    this.pendingTracks.set(track.id, track);
    if (!this.ctx || !this.masterGain) return;

    let nodes = this.trackNodes.get(track.id);
    if (!nodes) {
      const input = this.ctx.createGain();
      const inputTrimGain = this.ctx.createGain();
      inputTrimGain.gain.value = dbToLinearSafe(track.inputGainDb ?? 0);

      // Console Strip 4-Band EQ (HPF + Low Shelf + Mid Bell + High Shelf)
      const consoleHpf = this.ctx.createBiquadFilter();
      consoleHpf.type = 'highpass';
      consoleHpf.frequency.value = track.consoleEq?.enabled ? Math.max(20, track.consoleEq.hpfHz) : 20;
      consoleHpf.Q.value = 0.707;

      const consoleLow = this.ctx.createBiquadFilter();
      consoleLow.type = 'lowshelf';
      consoleLow.frequency.value = 120;
      consoleLow.gain.value = track.consoleEq?.enabled ? track.consoleEq.lowGainDb : 0;

      const consoleMid = this.ctx.createBiquadFilter();
      consoleMid.type = 'peaking';
      consoleMid.frequency.value = track.consoleEq?.midFreqHz ?? 1100;
      consoleMid.Q.value = 1.1;
      consoleMid.gain.value = track.consoleEq?.enabled ? track.consoleEq.midGainDb : 0;

      const consoleHigh = this.ctx.createBiquadFilter();
      consoleHigh.type = 'highshelf';
      consoleHigh.frequency.value = 6500;
      consoleHigh.gain.value = track.consoleEq?.enabled ? track.consoleEq.highGainDb : 0;

      const sidechainDuckGain = this.ctx.createGain();
      sidechainDuckGain.gain.value = 1;

      const trackDelayNode = this.ctx.createDelay(0.25);
      trackDelayNode.delayTime.value = Math.max(0, (track.delayMs ?? 0) / 1000);

      const output = this.ctx.createGain();
      const panner = this.ctx.createStereoPanner();

      // 0. High-Pass & 2-Band Musical EQ Shelves
      const highpass = this.ctx.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.value = track.fx.highpassHz ?? 20;
      highpass.Q.value = 0.707;

      const lowShelf = this.ctx.createBiquadFilter();
      lowShelf.type = 'lowshelf';
      lowShelf.frequency.value = 140;
      lowShelf.gain.value = track.fx.lowShelfGainDb ?? 0;

      const highShelf = this.ctx.createBiquadFilter();
      highShelf.type = 'highshelf';
      highShelf.frequency.value = 5200;
      highShelf.gain.value = track.fx.highShelfGainDb ?? 0;

      // 0b. AbleEQ Pro + Legacy 4-Band Parametric EQ (synced with track.masterFxChain)
      const eqFilters: [BiquadFilterNode, BiquadFilterNode, BiquadFilterNode, BiquadFilterNode] = [
        this.ctx.createBiquadFilter(),
        this.ctx.createBiquadFilter(),
        this.ctx.createBiquadFilter(),
        this.ctx.createBiquadFilter(),
      ];
      for (const eqf of eqFilters) {
        eqf.type = 'peaking';
        eqf.frequency.value = 1000;
        eqf.Q.value = 1.4;
        eqf.gain.value = 0;
      }
      const ableEq = new AbleEqAudioProcessor(this.ctx);

      // 1. Multi-mode Lowpass Filter (Cutoff + Resonance)
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = track.fx.filterCutoff || 16000;
      filter.Q.value = track.fx.resonance ?? 1;

      // 2. Drive / Distortion Saturation
      const shaper = this.ctx.createWaveShaper();
      const curve = new Float32Array(512);
      const k = 4.5;
      const deg = Math.PI / 180;
      for (let i = 0; i < 512; i++) {
        const x = (i * 2) / 512 - 1;
        curve[i] = ((3 + k) * x * 20 * deg) / (Math.PI + k * Math.abs(x));
      }
      shaper.curve = curve as any;
      shaper.oversample = '2x';
      const driveGain = this.ctx.createGain();
      driveGain.gain.value = track.fx.drive || 0;

      // 3. Stereo Feedback Delay (Echo)
      const delay = this.ctx.createDelay(2.0);
      delay.delayTime.value = track.fx.delayTime || 0.28;
      const delayFeedback = this.ctx.createGain();
      delayFeedback.gain.value = track.fx.delayFeedback ?? 0.38;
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

      // 6. Real Stereo Haas/Chorus Widener Stage (WIDTH knob)
      const widthDryGain = this.ctx.createGain();
      widthDryGain.gain.value = 1;
      const widthWetGain = this.ctx.createGain();
      widthWetGain.gain.value = (track.fx.chorus ?? 0) * 0.65;
      const widthDelayL = this.ctx.createDelay(0.1);
      widthDelayL.delayTime.value = 0.004;
      const widthDelayR = this.ctx.createDelay(0.1);
      widthDelayR.delayTime.value = 0.015;
      const widthMerger = this.ctx.createChannelMerger(2);

      // Routing: Input -> Trim -> Console 4-Band EQ -> HPF -> LowShelf -> HighShelf -> AbleEQ Pro -> Filter -> [Drive & Clean] -> Compressor -> [Reverb, Delay, Dry] -> SidechainDuck -> TrackDelay -> Output
      input.connect(inputTrimGain);
      inputTrimGain.connect(consoleHpf);
      consoleHpf.connect(consoleLow);
      consoleLow.connect(consoleMid);
      consoleMid.connect(consoleHigh);
      consoleHigh.connect(highpass);
      highpass.connect(lowShelf);
      lowShelf.connect(highShelf);
      highShelf.connect(ableEq.input);
      ableEq.output.connect(filter);

      filter.connect(shaper);
      shaper.connect(driveGain);
      driveGain.connect(compressor);
      filter.connect(compressor);

      // Compressor to Delay loop
      compressor.connect(delay);
      delay.connect(delayFeedback);
      delayFeedback.connect(delay);
      delay.connect(delayGain);
      delayGain.connect(sidechainDuckGain);

      // Compressor to Reverb
      compressor.connect(reverb);
      reverb.connect(reverbGain);
      reverbGain.connect(sidechainDuckGain);

      // Compressor Dry -> SidechainDuck -> TrackDelay -> Output
      compressor.connect(sidechainDuckGain);
      sidechainDuckGain.connect(trackDelayNode);
      trackDelayNode.connect(output);

      // Stereo Width Stage -> FL-Style 2x2 Stereo Matrix (Phase Invert, Swap L/R, Stereo Separation, Split Pan) -> Panner
      const matrixSplitter = this.ctx.createChannelSplitter(2);
      const matrixGainLL = this.ctx.createGain();
      const matrixGainLR = this.ctx.createGain();
      const matrixGainRL = this.ctx.createGain();
      const matrixGainRR = this.ctx.createGain();
      matrixGainLL.gain.value = 1;
      matrixGainLR.gain.value = 0;
      matrixGainRL.gain.value = 0;
      matrixGainRR.gain.value = 1;
      const matrixMerger = this.ctx.createChannelMerger(2);

      matrixSplitter.connect(matrixGainLL, 0);
      matrixSplitter.connect(matrixGainLR, 1);
      matrixSplitter.connect(matrixGainRL, 0);
      matrixSplitter.connect(matrixGainRR, 1);
      matrixGainLL.connect(matrixMerger, 0, 0);
      matrixGainLR.connect(matrixMerger, 0, 0);
      matrixGainRL.connect(matrixMerger, 0, 1);
      matrixGainRR.connect(matrixMerger, 0, 1);
      matrixMerger.connect(panner);

      output.connect(widthDryGain);
      widthDryGain.connect(matrixSplitter);

      output.connect(widthWetGain);
      widthWetGain.connect(widthDelayL);
      widthWetGain.connect(widthDelayR);
      widthDelayL.connect(widthMerger, 0, 0);
      widthDelayR.connect(widthMerger, 0, 1);
      widthMerger.connect(matrixSplitter);

      const splitter = this.ctx.createChannelSplitter(2);
      const analyserL = this.ctx.createAnalyser();
      analyserL.fftSize = 256;
      analyserL.smoothingTimeConstant = 0.45;
      const analyserR = this.ctx.createAnalyser();
      analyserR.fftSize = 256;
      analyserR.smoothingTimeConstant = 0.45;

      panner.connect(this.masterGain);
      panner.connect(splitter);
      splitter.connect(analyserL, 0);
      splitter.connect(analyserR, 1);

      nodes = {
        input,
        inputTrimGain,
        consoleHpf,
        consoleLow,
        consoleMid,
        consoleHigh,
        trackDelayNode,
        sidechainDuckGain,
        output,
        panner,
        splitter,
        analyserL,
        analyserR,
        highpass,
        lowShelf,
        highShelf,
        eqFilters,
        ableEq,
        filter,
        driveGain,
        shaper,
        delay,
        delayFeedback,
        delayGain,
        reverb,
        reverbGain,
        compressor,
        widthDryGain,
        widthWetGain,
        matrixSplitter,
        matrixGainLL,
        matrixGainLR,
        matrixGainRL,
        matrixGainRR,
        matrixMerger,
        destinationGroupId: null,
        sendTaps: new Map(),
      };
      this.trackNodes.set(track.id, nodes);
    }

    // Dynamic Output / Group Bus Routing: supports 'master', 'none' (sidechain-only), or another bus/track id
    const isMutedOutput = track.outputTargetId === 'none';
    const explicitOutId =
      track.outputTargetId &&
      track.outputTargetId !== 'master' &&
      track.outputTargetId !== 'none' &&
      track.outputTargetId !== track.id &&
      this.trackNodes.has(track.outputTargetId)
        ? track.outputTargetId
        : null;
    const desiredGroupId = isMutedOutput
      ? '__none__'
      : explicitOutId ||
        (track.groupId && track.groupId !== track.id && this.trackNodes.has(track.groupId)
          ? track.groupId
          : null);
    if (nodes.destinationGroupId !== desiredGroupId) {
      try {
        nodes.panner.disconnect();
      } catch {
        // ignore
      }
      if (desiredGroupId !== '__none__') {
        const groupTarget = desiredGroupId ? this.trackNodes.get(desiredGroupId)?.input : null;
        nodes.panner.connect(groupTarget || this.masterGain);
      }
      nodes.panner.connect(nodes.splitter);
      // Reconnect post-fader sends cleanly after panner disconnect
      nodes.sendTaps.forEach((tap, retId) => {
        if (!tap.preFader && !tap.isSidechain) {
          const retNode = this.trackNodes.get(retId);
          if (retNode) {
            try {
              nodes!.panner.connect(tap.gain);
            } catch {
              // ignore
            }
          }
        }
      });
      const specTap = this.trackSpecTaps.get(track.id);
      if (specTap) {
        nodes.panner.connect(specTap.splitter);
      }
      nodes.destinationGroupId = desiredGroupId;
    }

    // Dynamic Send -> Return / Bus Routing (Pre/Post-Fader, up to 125%, plus silent Sidechain feeds)
    this.sidechainSourcesByTarget.forEach((srcSet) => {
      srcSet.delete(track.id);
    });
    if (!isReturnTrack(track)) {
      const desiredSends = track.sends || {};
      const allReturnIds = new Set(Object.keys(desiredSends));
      nodes.sendTaps.forEach((_, existingRetId) => {
        if (!allReturnIds.has(existingRetId)) {
          allReturnIds.add(existingRetId);
        }
      });
      allReturnIds.forEach((retId) => {
        const retNodes = this.trackNodes.get(retId);
        const cfg = desiredSends[retId];
        let tap = nodes!.sendTaps.get(retId);

        if (cfg?.isSidechain) {
          let scSet = this.sidechainSourcesByTarget.get(retId);
          if (!scSet) {
            scSet = new Set();
            this.sidechainSourcesByTarget.set(retId, scSet);
          }
          scSet.add(track.id);
          if (tap) {
            tap.gain.gain.setTargetAtTime(0, this.ctx!.currentTime, 0.008);
            tap.isSidechain = true;
          }
          return;
        }

        if (!retNodes || !cfg || cfg.level <= 0.001) {
          if (tap) {
            tap.gain.gain.setTargetAtTime(0, this.ctx!.currentTime, 0.01);
          }
          return;
        }

        const clampedSend = Math.max(0, Math.min(1.25, cfg.level));
        if (!tap || tap.preFader !== Boolean(cfg.preFader) || tap.isSidechain) {
          if (tap) {
            try {
              tap.gain.disconnect();
            } catch {
              // ignore
            }
          }
          const sendGain = this.ctx!.createGain();
          sendGain.gain.setValueAtTime(clampedSend, this.ctx!.currentTime);
          if (cfg.preFader) {
            nodes!.filter.connect(sendGain);
          } else {
            nodes!.panner.connect(sendGain);
          }
          sendGain.connect(retNodes.input);
          tap = { gain: sendGain, preFader: Boolean(cfg.preFader), isSidechain: false };
          nodes!.sendTaps.set(retId, tap);
        } else {
          tap.gain.gain.setTargetAtTime(clampedSend, this.ctx!.currentTime, 0.01);
        }
      });
    }

    // Also refresh any child tracks waiting for this group track to register
    if (track.type === 'group' || track.isGroup) {
      this.pendingTracks.forEach((child) => {
        if (child.groupId === track.id && (!child.outputTargetId || child.outputTargetId === 'master')) {
          const childNodes = this.trackNodes.get(child.id);
          if (childNodes && childNodes.destinationGroupId !== track.id) {
            try {
              childNodes.panner.disconnect();
            } catch {
              // ignore
            }
            childNodes.panner.connect(nodes!.input);
            childNodes.panner.connect(childNodes.splitter);
            const cSpecTap = this.trackSpecTaps.get(child.id);
            if (cSpecTap) {
              childNodes.panner.connect(cSpecTap.splitter);
            }
            childNodes.destinationGroupId = track.id;
          }
        }
      });
    }

    const now = this.ctx.currentTime;
    const tc = 0.008; // Responsive 8ms smoothing for instant knob response without clicks
    const rampSec = 0.004; // Sample-accurate 4ms ramp for click-free mute/solo transitions
    const allTracksList = Array.from(this.pendingTracks.values());
    const effectiveMute = evaluateGroupAndTrackMute(track, allTracksList);
    const effGain = resolveEffectiveTrackOutputGain({
      track,
      vcaGroups: this.consoleVcaGroups,
      vcaGroupsSuspended: this.consoleVcaSuspended,
      crossfaderPosition: this.consoleCrossfaderPos,
    });

    const targetOutGain = effectiveMute || effGain.vcaMuted ? 0 : effGain.gain;
    nodes.output.gain.cancelScheduledValues(now);
    nodes.output.gain.setValueAtTime(nodes.output.gain.value, now);
    nodes.output.gain.linearRampToValueAtTime(targetOutGain, now + rampSec);
    nodes.panner.pan.setTargetAtTime(track.panMode === 'split' ? 0 : track.pan, now, tc);

    // Input Trim, Track Delay & Console Strip 4-Band EQ
    nodes.inputTrimGain.gain.setTargetAtTime(dbToLinearSafe(track.inputGainDb ?? 0), now, tc);
    nodes.trackDelayNode.delayTime.setTargetAtTime(
      Math.max(0, Math.min(0.15, (track.delayMs ?? 0) / 1000)),
      now,
      tc
    );

    const cEq = track.consoleEq;
    const cEqOn = Boolean(cEq?.enabled && !track.fxBypassed);
    nodes.consoleHpf.frequency.setTargetAtTime(
      cEqOn ? Math.max(20, Math.min(500, cEq?.hpfHz ?? 20)) : 20,
      now,
      tc
    );
    nodes.consoleLow.gain.setTargetAtTime(cEqOn ? Math.max(-15, Math.min(15, cEq?.lowGainDb ?? 0)) : 0, now, tc);
    nodes.consoleMid.frequency.setTargetAtTime(
      Math.max(180, Math.min(7500, cEq?.midFreqHz ?? 1100)),
      now,
      tc
    );
    nodes.consoleMid.gain.setTargetAtTime(cEqOn ? Math.max(-15, Math.min(15, cEq?.midGainDb ?? 0)) : 0, now, tc);
    nodes.consoleHigh.gain.setTargetAtTime(cEqOn ? Math.max(-15, Math.min(15, cEq?.highGainDb ?? 0)) : 0, now, tc);

    // Apply 2x2 Stereo Matrix (Phase Invert, Swap L/R Stereo, Stereo Separation, Split L/R Pan)
    const mat = computeConsoleStereoMatrix({
      phaseInvert: track.phaseInvert,
      swapStereo: track.swapStereo,
      stereoSeparation: track.stereoSeparation,
      panMode: track.panMode,
      panLeft: track.panLeft,
      panRight: track.panRight,
    });
    nodes.matrixGainLL.gain.setTargetAtTime(mat.ll, now, tc);
    nodes.matrixGainLR.gain.setTargetAtTime(mat.lr, now, tc);
    nodes.matrixGainRL.gain.setTargetAtTime(mat.rl, now, tc);
    nodes.matrixGainRR.gain.setTargetAtTime(mat.rr, now, tc);

    const allFxBypassed = Boolean(track.fxBypassed);
    nodes.highpass.frequency.setTargetAtTime(allFxBypassed ? 20 : Math.max(20, Math.min(2500, track.fx.highpassHz ?? 20)), now, tc);
    nodes.lowShelf.gain.setTargetAtTime(allFxBypassed ? 0 : Math.max(-12, Math.min(12, track.fx.lowShelfGainDb ?? 0)), now, tc);
    nodes.highShelf.gain.setTargetAtTime(allFxBypassed ? 0 : Math.max(-12, Math.min(12, track.fx.highShelfGainDb ?? 0)), now, tc);

    const activeAbleEqPro = allFxBypassed ? null : getActiveAbleEqProFromChain(track.masterFxChain);
    nodes.ableEq.applyState(activeAbleEqPro, !activeAbleEqPro);

    const activeEqBands = allFxBypassed ? null : getActiveParametricEqBands(track.masterFxChain);
    if (!activeAbleEqPro) {
      for (let i = 0; i < 4; i++) {
        const filterNode = nodes.eqFilters[i];
        const band = activeEqBands?.[i];
        if (!allFxBypassed && band && band.enabled) {
          if (filterNode.type !== band.type) filterNode.type = band.type;
          filterNode.frequency.setTargetAtTime(Math.max(20, Math.min(20000, band.freqHz)), now, tc);
          filterNode.Q.setTargetAtTime(Math.max(0.25, Math.min(18, band.q)), now, tc);
          filterNode.gain.setTargetAtTime(Math.max(-18, Math.min(18, band.gainDb)), now, tc);
        } else {
          filterNode.gain.setTargetAtTime(0, now, tc);
        }
      }
    }

    // Aggregate FX Strip cards from track.masterFxChain cleanly onto WebAudio DSP nodes
    let fxReverbMix = track.fx.reverbMix || 0;
    let fxDelayMix = track.fx.delayMix || 0;
    let fxDelayTime = track.fx.delayTime || 0.28;
    let fxDelayFb = track.fx.delayFeedback ?? 0.38;
    const consoleDrive = Math.max(0, Math.min(1, track.consoleCompDrive ?? 0));
    let fxDrive = (track.fx.drive || 0) + consoleDrive * 0.32;
    let fxWidth = track.fx.chorus ?? 0;
    let fxComp = (track.fx.compression ?? 0) + consoleDrive * 0.55;

    let fxGraillonPitchSt = 0;

    if (!allFxBypassed && track.masterFxChain && track.masterFxChain.length > 0) {
      const flatten = (ns: MasterFxChainNode[]): MasterFxCardNode[] =>
        ns.flatMap((n) => (n.kind === 'effect' ? [n] : n.enabled ? flatten(n.children) : []));
      for (const card of flatten(track.masterFxChain)) {
        if (!card.enabled) continue;
        const p = card.activeSlot === 'A' ? card.paramsA : card.paramsB;
        const wet = Math.max(0, Math.min(1, (card.mix ?? 100) / 100));
        if (card.effectId === 'algorithmic_reverb') {
          fxReverbMix = Math.max(fxReverbMix, wet);
        } else if (card.effectId === 'pingpong_delay') {
          fxDelayMix = Math.max(fxDelayMix, wet * 0.85);
          fxDelayTime = Math.max(0.04, Math.min(1.2, Number(p.leftMs ?? 375) / 1000));
          fxDelayFb = Math.max(0, Math.min(0.85, Number(p.feedback ?? 48) / 100));
        } else if (card.effectId === 'multimode_distortion' || card.effectId === 'tape_saturator') {
          const dVal = Number(p.drive ?? p.saturation ?? 45) / 100;
          fxDrive = Math.max(fxDrive, dVal * wet);
        } else if (card.effectId === 'dynamic_compressor' || card.effectId === 'multiband_dynamics') {
          fxComp = Math.max(fxComp, 0.55 * wet);
        } else if (card.effectId === 'stereo_imager' || card.effectId === 'chorus_phaser' || card.effectId === 'hyper_dimension') {
          fxWidth = Math.max(fxWidth, 0.65 * wet);
        } else if (card.effectId === 'graillon_vocal') {
          const gCfg = fxParamsToGraillonConfig(p, card.mix ?? 100, true, card.presetName);
          fxDrive = Math.max(fxDrive, (gCfg.preampDrive / 100) * wet * 0.85);
          fxComp = Math.max(fxComp, (gCfg.fetOptoComp / 100) * wet * 0.8);
          fxWidth = Math.max(fxWidth, (Math.max(gCfg.doublerMix, gCfg.chorusMix) / 100) * wet * 0.85);
          fxGraillonPitchSt += gCfg.pitchShiftSt * wet;
          if (gCfg.lowCutHz > 25) {
            nodes.highpass.frequency.setTargetAtTime(Math.max(track.fx.highpassHz ?? 20, gCfg.lowCutHz), now, tc);
          }
        }
      }
    }

    nodes.filter.frequency.setTargetAtTime(allFxBypassed ? 18000 : (track.fx.filterCutoff || 16000), now, tc);
    nodes.filter.Q.setTargetAtTime(allFxBypassed ? 1 : (track.fx.resonance ?? 1), now, tc);
    nodes.reverbGain.gain.setTargetAtTime(allFxBypassed ? 0 : fxReverbMix, now, tc);
    nodes.delayGain.gain.setTargetAtTime(allFxBypassed ? 0 : fxDelayMix, now, tc);
    nodes.delay.delayTime.setTargetAtTime(Math.max(0.02, Math.min(1.5, fxDelayTime)), now, tc);
    nodes.delayFeedback.gain.setTargetAtTime(Math.max(0, Math.min(0.88, fxDelayFb)), now, tc);
    nodes.driveGain.gain.setTargetAtTime(allFxBypassed ? 0 : fxDrive * 1.35, now, tc);

    const widthAmt = allFxBypassed ? 0 : Math.max(0, Math.min(1, fxWidth));
    nodes.widthWetGain.gain.setTargetAtTime(widthAmt * 0.65, now, tc);
    nodes.widthDryGain.gain.setTargetAtTime(1 - widthAmt * 0.25, now, tc);

    nodes.compressor.threshold.setTargetAtTime(allFxBypassed ? 0 : -8 - (fxComp * 28), now, tc);
    nodes.compressor.ratio.setTargetAtTime(allFxBypassed ? 1 : 1 + (fxComp * 12), now, tc);

    // Real-time modulation on actively sounding synth voices, sample voices, and playing audio clips!
    const totalPitchOffset = (track.fx.pitchSemitones ?? 0) + ((track.fx.fineTuneCents ?? 0) / 100) + fxGraillonPitchSt;
    this.activeVoices.forEach((v) => {
      if (v.trackId !== track.id) return;
      try {
        v.filter.frequency.setTargetAtTime(Math.max(40, Math.min(18000, track.fx.filterCutoff || 16000)), now, tc);
        v.filter.Q.setTargetAtTime(Math.max(0.1, track.fx.resonance ?? 1), now, tc);
        if (v.basePitch !== undefined) {
          const liveFreq = 440 * Math.pow(2, (v.basePitch + totalPitchOffset - 69) / 12);
          v.osc.frequency.setTargetAtTime(liveFreq, now, tc);
          if (v.osc2) {
            v.osc2.frequency.setTargetAtTime(liveFreq * (v.osc2Multiplier ?? 1), now, tc);
          }
        }
      } catch {
        // ignore ended nodes
      }
    });

    this.activeSampleVoices.forEach((sv) => {
      if (sv.trackId !== track.id || sv.basePitch === undefined) return;
      try {
        const pitchRatio = Math.pow(2, (sv.basePitch - 60 + totalPitchOffset) / 12);
        sv.source.playbackRate.setTargetAtTime(pitchRatio, now, tc);
      } catch {
        // ignore ended nodes
      }
    });

    this.activeClipSources.forEach((cs) => {
      if (cs.trackId !== track.id) return;
      try {
        const rate = Math.pow(2, (cs.clipPitchSemitones + totalPitchOffset) / 12) * (cs.warpRate || 1);
        cs.source.playbackRate.setTargetAtTime(rate, now, tc);
      } catch {
        // ignore ended nodes
      }
    });

    // Sync Set 1 live macro parameters smoothly across Worklet, Soundfont fallback voices & Desktop Rust Engine
    const set1Profile = resolveSet1VoicingProfile({
      keyInstrumentId: track.keyInstrumentId,
      soundfontInstrumentId: track.soundfontInstrumentId,
      gmBank: track.gmBank,
      gmProgram: track.gmProgram,
    });
    if (set1Profile) {
      if (this.sf3Worklet?.isSoundBankReady()) {
        this.sf3Worklet.syncTrackPreset(track);
      }

      const cutoffVal = track.fx.filterCutoff || 16000;
      const reverbVal = track.fx.reverbMix ?? set1Profile.reverbSendDefault;
      const volVal = effectiveMute ? 0 : track.volume ?? 0.85;

      // Update sounding WebAudio Set 1 fallback voices smoothly without clicks
      this.activeSoundfontVoices.forEach((sfVoice, voiceKey) => {
        if (voiceKey.startsWith(`${track.id}_`) && sfVoice.setBrightness) {
          sfVoice.setBrightness(cutoffVal);
        }
      });

      // Sync Native Desktop Electron ASIO / CPAL Engine macros smoothly per block
      const ipc = this.getElectronIpc();
      if (ipc) {
        const prevMacro = this.lastDesktopMacroByTrack.get(track.id);
        if (
          !prevMacro ||
          prevMacro.bank !== set1Profile.gmBank ||
          prevMacro.prog !== set1Profile.gmProgram
        ) {
          ipc.send('asio:program-change', {
            bank: set1Profile.gmBank,
            program: set1Profile.gmProgram,
            skinId: set1Profile.skinId,
          });
        }
        if (
          !prevMacro ||
          Math.abs(prevMacro.cutoff - cutoffVal) > 12 ||
          Math.abs(prevMacro.reverb - reverbVal) > 0.01 ||
          Math.abs(prevMacro.vol - volVal) > 0.01
        ) {
          ipc.send('asio:set-macros', {
            cutoff: cutoffVal,
            reverb: reverbVal,
            volume: volVal,
            skinId: set1Profile.skinId,
          });
        }
        this.lastDesktopMacroByTrack.set(track.id, {
          bank: set1Profile.gmBank,
          prog: set1Profile.gmProgram,
          cutoff: cutoffVal,
          reverb: reverbVal,
          vol: volVal,
        });
      }
    }

    // Sync solo/mute across all registered tracks whenever any track changes (smooth 4ms sample-rate ramp)
    this.pendingTracks.forEach((pt) => {
      const ptNodes = this.trackNodes.get(pt.id);
      const ptEffectiveMute = evaluateGroupAndTrackMute(pt, allTracksList);
      if (ptNodes && pt.id !== track.id) {
        const target = ptEffectiveMute ? 0 : pt.volume;
        ptNodes.output.gain.cancelScheduledValues(now);
        ptNodes.output.gain.setValueAtTime(ptNodes.output.gain.value, now);
        ptNodes.output.gain.linearRampToValueAtTime(target, now + rampSec);
      }
      if (this.workletNode) {
        this.workletNode.port.postMessage({
          type: 'set-track-bus',
          trackIndex: this.getOrAssignTrackBusIndex(pt.id),
          volume: pt.volume,
          pan: pt.pan,
          mute: ptEffectiveMute,
          filterCutoff: pt.fx.filterCutoff || 16000,
          resonance: pt.fx.resonance ?? 1,
        });
      }
    });
  }

  /**
   * Direct low-latency modulator parameter override (called at ~30Hz by ModulationEngine without React state churn).
   */
  public applyModulatedTrackParam(trackId: string, targetKey: string, modulatedVal: number) {
    if (!this.ctx) return;
    const nodes = this.trackNodes.get(trackId);
    const track = this.pendingTracks.get(trackId);
    if (!nodes || !track) return;
    const now = this.ctx.currentTime;
    const tc = 0.012;

    switch (targetKey) {
      case 'track:volume': {
        const muted = evaluateGroupAndTrackMute(track, Array.from(this.pendingTracks.values()));
        const eff = resolveEffectiveTrackOutputGain({
          track,
          vcaGroups: this.consoleVcaGroups,
          vcaGroupsSuspended: this.consoleVcaSuspended,
          crossfaderPosition: this.consoleCrossfaderPos,
          baseVolumeOverride: modulatedVal,
        });
        nodes.output.gain.setTargetAtTime(muted || eff.vcaMuted ? 0 : eff.gain, now, tc);
        break;
      }
      case 'track:relativeTrimDb': {
        const muted = evaluateGroupAndTrackMute(track, Array.from(this.pendingTracks.values()));
        const eff = resolveEffectiveTrackOutputGain({
          track: { ...track, relativeTrimDb: modulatedVal },
          vcaGroups: this.consoleVcaGroups,
          vcaGroupsSuspended: this.consoleVcaSuspended,
          crossfaderPosition: this.consoleCrossfaderPos,
        });
        nodes.output.gain.setTargetAtTime(muted || eff.vcaMuted ? 0 : eff.gain, now, tc);
        break;
      }
      case 'track:inputGainDb':
        nodes.inputTrimGain.gain.setTargetAtTime(dbToLinearSafe(modulatedVal), now, tc);
        break;
      case 'track:mute': {
        const isMuted = modulatedVal >= 0.5;
        const eff = resolveEffectiveTrackOutputGain({
          track,
          vcaGroups: this.consoleVcaGroups,
          vcaGroupsSuspended: this.consoleVcaSuspended,
          crossfaderPosition: this.consoleCrossfaderPos,
        });
        nodes.output.gain.setTargetAtTime(isMuted || eff.vcaMuted ? 0 : eff.gain, now, tc);
        break;
      }
      case 'track:pan':
        if (track.panMode !== 'split') {
          nodes.panner.pan.setTargetAtTime(Math.max(-1, Math.min(1, modulatedVal)), now, tc);
        }
        break;
      case 'track:panLeft':
      case 'track:panRight':
      case 'track:stereoSeparation': {
        const mat = computeConsoleStereoMatrix({
          phaseInvert: track.phaseInvert,
          swapStereo: track.swapStereo,
          stereoSeparation: targetKey === 'track:stereoSeparation' ? modulatedVal : track.stereoSeparation,
          panMode: track.panMode,
          panLeft: targetKey === 'track:panLeft' ? modulatedVal : track.panLeft,
          panRight: targetKey === 'track:panRight' ? modulatedVal : track.panRight,
        });
        nodes.matrixGainLL.gain.setTargetAtTime(mat.ll, now, tc);
        nodes.matrixGainLR.gain.setTargetAtTime(mat.lr, now, tc);
        nodes.matrixGainRL.gain.setTargetAtTime(mat.rl, now, tc);
        nodes.matrixGainRR.gain.setTargetAtTime(mat.rr, now, tc);
        break;
      }
      case 'fx:filterCutoff': {
        const hz = Math.max(20, Math.min(18000, modulatedVal));
        nodes.filter.frequency.setTargetAtTime(hz, now, tc);
        this.activeVoices.forEach((v) => {
          if (v.trackId === trackId) v.filter.frequency.setTargetAtTime(hz, now, tc);
        });
        break;
      }
      case 'fx:resonance':
        nodes.filter.Q.setTargetAtTime(Math.max(0.1, Math.min(15, modulatedVal)), now, tc);
        break;
      case 'fx:reverbMix':
        nodes.reverbGain.gain.setTargetAtTime(Math.max(0, Math.min(1, modulatedVal)), now, tc);
        break;
      case 'fx:delayMix':
        nodes.delayGain.gain.setTargetAtTime(Math.max(0, Math.min(1, modulatedVal)), now, tc);
        break;
      case 'fx:drive':
        nodes.driveGain.gain.setTargetAtTime(Math.max(0, Math.min(1.5, modulatedVal * 1.35)), now, tc);
        break;
      case 'fx:highpassHz':
        nodes.highpass.frequency.setTargetAtTime(Math.max(20, Math.min(2500, modulatedVal)), now, tc);
        break;
      case 'fx:chorus': {
        const w = Math.max(0, Math.min(1, modulatedVal));
        nodes.widthWetGain.gain.setTargetAtTime(w * 0.65, now, tc);
        nodes.widthDryGain.gain.setTargetAtTime(1 - w * 0.25, now, tc);
        break;
      }
      case 'fx:pitchSemitones':
      case 'fx:fineTuneCents': {
        const st =
          targetKey === 'fx:pitchSemitones'
            ? modulatedVal + (track.fx.fineTuneCents ?? 0) / 100
            : (track.fx.pitchSemitones ?? 0) + modulatedVal / 100;
        this.activeVoices.forEach((v) => {
          if (v.trackId === trackId && v.basePitch !== undefined) {
            const liveFreq = 440 * Math.pow(2, (v.basePitch + st - 69) / 12);
            v.osc.frequency.setTargetAtTime(liveFreq, now, tc);
            if (v.osc2) v.osc2.frequency.setTargetAtTime(liveFreq * (v.osc2Multiplier ?? 1), now, tc);
          }
        });
        this.activeClipSources.forEach((cs) => {
          if (cs.trackId === trackId) {
            const rate = Math.pow(2, (cs.clipPitchSemitones + st) / 12) * (cs.warpRate || 1);
            cs.source.playbackRate.setTargetAtTime(rate, now, tc);
          }
        });
        break;
      }
      case 'fx:lowShelfGainDb':
        nodes.lowShelf.gain.setTargetAtTime(Math.max(-18, Math.min(18, modulatedVal)), now, tc);
        break;
      case 'fx:highShelfGainDb':
        nodes.highShelf.gain.setTargetAtTime(Math.max(-18, Math.min(18, modulatedVal)), now, tc);
        break;
      case 'fx:delayTime':
        nodes.delay.delayTime.setTargetAtTime(Math.max(0.02, Math.min(1.5, modulatedVal)), now, tc);
        break;
      case 'fx:delayFeedback':
        nodes.delayFeedback.gain.setTargetAtTime(Math.max(0, Math.min(0.88, modulatedVal)), now, tc);
        break;
      case 'fx:compression': {
        const comp = Math.max(0, Math.min(1, modulatedVal));
        nodes.compressor.threshold.setTargetAtTime(-8 - comp * 28, now, tc);
        nodes.compressor.ratio.setTargetAtTime(1 + comp * 12, now, tc);
        break;
      }
      case 'fx:attack':
        track.attack = Math.max(0.001, Math.min(1.5, modulatedVal));
        break;
      case 'fx:release':
        track.release = Math.max(0.02, Math.min(3.0, modulatedVal));
        break;
      default: {
        if (targetKey.startsWith('send:')) {
          const destId = targetKey.slice(5);
          const tap = nodes.sendTaps.get(destId);
          if (tap && !tap.isSidechain) {
            tap.gain.gain.setTargetAtTime(Math.max(0, Math.min(1.25, modulatedVal)), now, tc);
          }
        }
        break;
      }
    }
  }

  /**
   * Read instantaneous raw peak (0..1 linear) for a track or master bus (used by Envelope Follower modulators).
   */
  public getRawBusPeakLinear(sourceId: string): number {
    if (!this.ctx) return 0;
    if (sourceId === 'master') {
      const pL = this.readAnalyserPeak(this.masterAnalyserL, this.masterSampleBuf);
      const pR = this.readAnalyserPeak(this.masterAnalyserR, this.masterSampleBuf);
      return Math.max(pL, pR);
    }
    const nodes = this.trackNodes.get(sourceId);
    if (!nodes) return 0;
    const pL = this.readAnalyserPeak(nodes.analyserL, this.trackSampleBuf);
    const pR = this.readAnalyserPeak(nodes.analyserR, this.trackSampleBuf);
    return Math.max(pL, pR);
  }

  public unregisterTrack(trackId: string) {
    this.pendingTracks.delete(trackId);
    this.set1VoicePool.clearTrack(trackId);
    this.sustainPedalTracks.delete(trackId);
    this.sustainedNotesByTrack.delete(trackId);
    this.trackPitchBendSemitones.delete(trackId);
    this.lastDesktopMacroByTrack.delete(trackId);
    const tap = this.trackSpecTaps.get(trackId);
    if (tap) {
      try {
        tap.splitter.disconnect();
      } catch {
        // ignore
      }
      this.trackSpecTaps.delete(trackId);
    }
    const nodes = this.trackNodes.get(trackId);
    if (nodes) {
      try {
        nodes.output.disconnect();
        nodes.panner.disconnect();
        nodes.splitter.disconnect();
      } catch {
        // ignore
      }
      this.trackNodes.delete(trackId);
    }
  }

  public getTrackInput(trackId: string): GainNode | null {
    const nodes = this.trackNodes.get(trackId);
    return nodes ? nodes.input : this.masterGain;
  }

  public async playTestTone(): Promise<void> {
    const ctx = await this.initContext();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    const dest = this.masterGain || ctx.destination;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(440, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + 0.48);
  }

  /**
   * Polyphonic Note Synthesis & Real Instruments (Piano, Rhodes, Pluck, Lead, Bass, Pad)
   */
  public noteOn(pitch: number, velocity: number = 100, track: Track, time: number = 0) {
    // Native CLAP / VST3 Instrument (e.g. Vital via Tauri Host): forward MIDI immediately even before WebAudio ctx starts
    const nativeInstId = track.activeVstInstrument?.nativeInstanceId;
    if (nativeInstId && !track.activeVstInstrument?.bypassed && !track.mute) {
      this.trackNativeVstMap.set(track.id, nativeInstId);
      if (time === 0) {
        globalScoreLog.recordNoteOn(pitch, velocity, track.id);
      }
      const delayMs = time > 0 && this.ctx ? Math.max(0, (time - this.ctx.currentTime) * 1000) : 0;
      const p = Math.max(0, Math.min(127, Math.round(pitch)));
      const v = Math.max(1, Math.min(127, Math.round(velocity)));
      if (delayMs > 4) {
        setTimeout(() => {
          void NativeVstBridge.getInstance().auditionNativeNote(nativeInstId, p, v, true);
        }, delayMs);
      } else {
        void NativeVstBridge.getInstance().auditionNativeNote(nativeInstId, p, v, true);
      }
      return;
    }

    // Group C, Group D, Group E, and AbleReel Pro are UI preview instruments (no sound for now)
    if (
      isSynthInstrumentId(track.keyInstrumentId) ||
      isOrchestraInstrumentId(track.keyInstrumentId) ||
      isDrumVocalInstrumentId(track.keyInstrumentId) ||
      isAbleReelProInstrumentId(track.keyInstrumentId)
    ) {
      return;
    }

    // Empty MIDI tracks hold notes for editing & MIDI export but remain silent until an instrument/sampler is loaded
    const isExplicitlyEmpty =
      (track.instrumentType === 'empty' || track.instrumentType === 'none') &&
      !track.activeVstInstrument &&
      !track.soundfontInstrumentId &&
      !track.sampleBufferId &&
      !(track.drumPads && track.drumPads.length > 0);
    if (isExplicitlyEmpty) {
      return;
    }

    if (!this.ctx || (time === 0 && this.ctx.state === 'suspended')) {
      void this.initContext().then(() => {
        if (time === 0) {
          this.noteOn(pitch, velocity, track, 0);
        }
      });
      if (!this.ctx) return;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!this.trackNodes.has(track.id)) {
      this.registerTrack(track);
    }

    const now = time > 0 ? time : this.ctx.currentTime;
    const dest = this.getTrackInput(track.id) || this.masterGain;
    if (!dest) return;

    if (time === 0) {
      globalScoreLog.recordNoteOn(pitch, velocity, track.id);
    }
    this.lastActiveMidiPitchByTrack.set(track.id, pitch);

    const isMicrotonal = Math.abs(pitch - Math.round(pitch)) > 1e-4;
    const key = isMicrotonal ? `${track.id}_${pitch.toFixed(4)}` : `${track.id}_${Math.round(pitch)}`;

    // Clean up only WebAudio / Soundfont voices on retrigger (WASM voices retrigger in-place cleanly without a racing note-off)
    const prevSampleVoice = this.activeSampleVoices.get(key);
    if (prevSampleVoice) {
      try {
        prevSampleVoice.gain.gain.cancelScheduledValues(now);
        prevSampleVoice.gain.gain.setTargetAtTime(0.00001, now, 0.02);
        prevSampleVoice.source.stop(now + 0.04);
      } catch {
        // ignore
      }
      this.activeSampleVoices.delete(key);
    }
    const prevVoice = this.activeVoices.get(key);
    if (prevVoice) {
      try {
        prevVoice.gain.gain.cancelScheduledValues(now);
        prevVoice.gain.gain.setTargetAtTime(0.00001, now, 0.02);
        prevVoice.osc.stop(now + 0.04);
        if (prevVoice.osc2) prevVoice.osc2.stop(now + 0.04);
      } catch {
        // ignore
      }
      this.activeVoices.delete(key);
    }
    const prevSfVoice = this.activeSoundfontVoices.get(key);
    if (prevSfVoice) {
      try {
        prevSfVoice.stop();
      } catch {
        // ignore
      }
      this.activeSoundfontVoices.delete(key);
    }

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
        this.triggerDrumPad(pad, track.id, now, velocity);
        return;
      }
    }

    // Clear any deferred sustain-queue marker on retrigger
    const roundedPitch = Math.round(pitch);
    this.sustainedNotesByTrack.get(track.id)?.delete(roundedPitch);

    // 0.5 Soundfont 30+ Instruments & Set 1 Pianos & Keys Dual-Runtime Engine
    const set1Profile = resolveSet1VoicingProfile({
      keyInstrumentId: track.keyInstrumentId,
      soundfontInstrumentId: track.soundfontInstrumentId,
      gmBank: track.gmBank,
      gmProgram: track.gmProgram,
    });
    const resolvedSoundfontId =
      track.soundfontInstrumentId ||
      set1Profile?.soundfontId ||
      (track.keyInstrumentId ? SET1_SOUNDFONT_BY_KEY_ID.get(track.keyInstrumentId) : undefined);

    if (resolvedSoundfontId) {
      const bendSemi = this.trackPitchBendSemitones.get(track.id) ?? 0;
      const effPitch = pitch + (track.fx?.pitchSemitones ?? 0) + ((track.fx?.fineTuneCents ?? 0) / 100) + bendSemi;
      const noteSource: 'live' | 'timeline' = time === 0 ? 'live' : 'timeline';

      // Enforce capped polyphony & clean voice stealing across active voices
      const { stolenKeys } = this.set1VoicePool.allocateVoice(key, track.id, pitch, velocity, noteSource);
      for (const sKey of stolenKeys) {
        const victim = this.activeSoundfontVoices.get(sKey);
        if (victim) {
          try {
            victim.stop(0.018, true);
          } catch {
            // ignore
          }
          this.activeSoundfontVoices.delete(sKey);
        }
        const sf3Victim = this.activeSf3Notes.get(sKey);
        if (sf3Victim) {
          this.sf3Worklet?.noteOff(sf3Victim.trackId, sf3Victim.pitch);
          this.activeSf3Notes.delete(sKey);
        }
      }

      // Track desktop IPC dispatch for Set 1 Native Rust Engine when running under Electron
      const ipc = this.getElectronIpc();
      if (ipc && set1Profile) {
        ipc.send('asio:note-on', {
          pitch: Math.max(0, Math.min(127, Math.round(effPitch))),
          velocity: Math.max(1, Math.min(127, Math.round(velocity))),
          bank: set1Profile.gmBank,
          program: set1Profile.gmProgram,
          skinId: set1Profile.skinId,
          cutoff: track.fx?.filterCutoff ?? (set1Profile.baseCutoffHz + set1Profile.velocityCutoffBoostHz),
          reverb: track.fx?.reverbMix ?? set1Profile.reverbSendDefault,
          volume: track.volume ?? 0.85,
          wt_pos: 38,
          detune: set1Profile.chorusShimmerCents || 0,
        });
      }

      // Runtime 1 (Browser AudioWorklet SF3): off-thread sample playback via spessasynth_lib
      if (this.sf3Worklet?.isSoundBankReady() && this.sf3Worklet.noteOn(track, effPitch, velocity, time > 0 ? time : undefined)) {
        this.activeSf3Notes.set(key, { trackId: track.id, pitch: Math.round(effPitch) });
        this.emitActiveNotesChanged(track.id);
        return;
      }

      // Runtime 2 (Browser Fallback): high-musicality Set 1 Web Audio polyphonic synth
      const sfInst = SoundfontManager.getInstance().getInstrumentById(resolvedSoundfontId);
      if (sfInst) {
        const handle = SoundfontManager.getInstance().playNote(
          this.ctx,
          dest,
          sfInst,
          effPitch,
          velocity,
          set1Profile?.archetype === 'clavinet_pluck' ? 1.8 : 6.0,
          now,
          { cutoffOverrideHz: track.fx?.filterCutoff }
        );
        this.activeSoundfontVoices.set(key, handle);
        this.emitActiveNotesChanged(track.id);
        return;
      }
    }

    // 1. Chromatic Sampler / Audio-Track Note Instrument: plays selected trimmed portion pitched to piano roll note
    const firstAudioClip = getTrackAudioClips(track)[0];
    const requestedSampleId =
      track.sampleBufferId ||
      (track.type === 'audio' ? firstAudioClip?.bufferId : undefined);
    if (requestedSampleId && !this.audioBuffers.has(requestedSampleId)) {
      this.ensureSamplerAudioBuffer(requestedSampleId);
    }
    const effectiveSampleBufferId =
      track.sampleBufferId && this.audioBuffers.has(track.sampleBufferId)
        ? track.sampleBufferId
        : track.type === 'audio' && firstAudioClip?.bufferId && this.audioBuffers.has(firstAudioClip.bufferId)
        ? firstAudioClip.bufferId
        : undefined;

    if (effectiveSampleBufferId) {
      const buffer = track.sampleReverse
        ? (this.getReversedAudioBuffer(effectiveSampleBufferId) || this.audioBuffers.get(effectiveSampleBufferId)!)
        : this.audioBuffers.get(effectiveSampleBufferId)!;
      const source = this.ctx.createBufferSource();
      source.buffer = buffer;

      // C4 (MIDI pitch 60) is the base pitch 1.0x + optional pitch transpose + fine tune
      const semitonesOffset =
        (track.fx?.pitchSemitones ?? track.samplePitchSemitones ?? 0) +
        ((track.fx?.fineTuneCents ?? 0) / 100);
      const pitchRatio = Math.pow(2, (pitch - 60 + semitonesOffset) / 12);
      source.playbackRate.setValueAtTime(pitchRatio, now);

      const trimStartNorm = Math.max(0, Math.min(0.999, track.sampleTrimStart ?? firstAudioClip?.trimStart ?? 0));
      const trimEndNorm = Math.max(trimStartNorm + 0.0002, Math.min(1, track.sampleTrimEnd ?? firstAudioClip?.trimEnd ?? 1));
      const startSec = trimStartNorm * buffer.duration;
      const sliceBufferDurSec = Math.max(0.01, (trimEndNorm - trimStartNorm) * buffer.duration);
      const realSliceDurSec = sliceBufferDurSec / Math.max(0.05, pitchRatio);

      const gain = this.ctx.createGain();
      const sampleGain = Math.max(0, Math.min(1.5, track.sampleGain ?? 1));
      const peakGain = Math.max(0.001, (velocity / 127) * (track.volume || 0.85) * sampleGain);
      const userFadeInSec = Math.max(0, Math.min(realSliceDurSec * 0.9, (track.sampleFadeInNorm || 0) * realSliceDurSec));
      const attack = Math.max(0.004, Math.min(realSliceDurSec * 0.35, track.attack || 0.008), userFadeInSec);
      const userFadeOutSec = Math.max(0, Math.min(realSliceDurSec - attack, (track.sampleFadeOutNorm || 0) * realSliceDurSec));
      const fadeOutSec = Math.max(Math.min(0.025, realSliceDurSec * 0.2), userFadeOutSec);
      gain.gain.setValueAtTime(0.001, now);
      if (userFadeInSec > 0.008) {
        gain.gain.setValueCurveAtTime(
          buildWebAudioFadeCurve(48, 'in', track.sampleFadeInCurve || 'scurve', peakGain),
          now,
          attack
        );
      } else {
        gain.gain.linearRampToValueAtTime(peakGain, now + attack);
      }
      if (realSliceDurSec > fadeOutSec + attack + 0.001) {
        const outStart = now + realSliceDurSec - fadeOutSec;
        gain.gain.setValueAtTime(peakGain, outStart);
        if (userFadeOutSec > 0.008) {
          gain.gain.setValueCurveAtTime(
            buildWebAudioFadeCurve(48, 'out', track.sampleFadeOutCurve || 'scurve', peakGain),
            outStart,
            fadeOutSec
          );
        } else {
          gain.gain.exponentialRampToValueAtTime(0.0001, now + realSliceDurSec);
        }
      }

      source.connect(gain);
      gain.connect(dest);

      source.start(now, startSec, sliceBufferDurSec);
      this.activeBufferSources.push(source);

      // Track active sample voice for smooth noteOff release & real-time pitch modulation
      this.activeSampleVoices.set(key, { source, gain, trackId: track.id, basePitch: pitch });
      return;
    }

    const instType = track.instrumentType || 'piano';

    // 1.5 Real-Time Two-Thread AudioWorklet Engine Path for standard synth/key voices (routes to WebAudio per-track FX & analyser when inspected or micro-tonal)
    if (!isMicrotonal && !this.inspectedSpectrumTrackIds.has(track.id) && this.isWasmActive && this.workletNode && !track.activeVstInstrument && !isAetherWaveInstrumentId(track.keyInstrumentId as unknown as import('../types/daw').KeyInstrumentId)) {
      const busIndex = this.getOrAssignTrackBusIndex(track.id);
      const effectivePitch = pitch + (track.fx.pitchSemitones ?? 0) + ((track.fx.fineTuneCents ?? 0) / 100);
      const waveform =
        track.waveform ||
        (instType === 'piano' || instType === 'pluck'
          ? 'triangle'
          : instType === 'rhodes' || instType === 'pad' || instType === 'organ'
          ? 'sine'
          : 'sawtooth');
      const attack =
        instType === 'piano' || instType === 'pluck' || instType === 'harpsichord'
          ? 0.004
          : instType === 'rhodes' || instType === 'organ'
          ? 0.008
          : Math.max(0.005, track.attack || 0.015);
      const release = Math.max(0.03, track.release || 0.25);
      const filterCutoff = track.fx.filterCutoff || (instType === 'bass' ? 1200 : 12000);
      const numericId = ((busIndex & 15) * 256) + (effectivePitch & 127);

      const seq = ++this.workletNoteSeq;
      this.activeWorkletNoteSeq.set(key, seq);

      const postNoteOn = () => {
        this.workletNode?.port.postMessage({
          type: 'note-on',
          id: numericId,
          trackIndex: busIndex,
          pitch: effectivePitch,
          velocity: Math.max(1, Math.min(127, velocity)),
          waveform,
          attack,
          release,
          filterCutoff,
        });
      };

      const delayMs = Math.max(0, (now - this.ctx.currentTime) * 1000);
      if (delayMs <= 4) {
        postNoteOn();
      } else {
        const timerId = window.setTimeout(postNoteOn, delayMs);
        this.scheduledWorkletTimers.push(timerId);
      }
      return;
    }

    // 2. Real Instruments & Polyphonic Synthesizer (VST instruments / Aether Wave / fallback)
    const synthPitchOffset = (track.fx.pitchSemitones ?? 0) + ((track.fx.fineTuneCents ?? 0) / 100);
    const freq = 440 * Math.pow(2, (pitch + synthPitchOffset - 69) / 12);
    const osc = this.ctx.createOscillator();
    let osc2: OscillatorNode | undefined;
    let osc2Gain: GainNode | undefined;
    const gain = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();

    const peakGain = (velocity / 127) * 0.45;

    // 2.0 Aether Wave Flagship Dual-Wavetable & fundsp DSP Synthesis Engine
    if (isAetherWaveInstrumentId(track.keyInstrumentId as unknown as import('../types/daw').KeyInstrumentId)) {
      const aether = track.instrumentSettings?.aetherWave;
      const osc1State = aether?.oscs?.[0];
      const osc2State = aether?.oscs?.[1];
      const f1 = aether?.filters?.[0];
      const env1 = aether?.envelopes?.[0];

      // Oscillators morph & wavetable synthesis
      const wtPos1 = osc1State?.position ?? 38;
      const wave1 = wtPos1 < 25 ? 'sine' : wtPos1 < 50 ? 'triangle' : wtPos1 < 75 ? 'sawtooth' : 'square';
      osc.type = wave1;
      const semi1 = osc1State?.semitone ?? 0;
      const freq1 = 440 * Math.pow(2, (pitch + semi1 + (track.fx.pitchSemitones ?? 0) - 69) / 12);
      osc.frequency.setValueAtTime(freq1, now);

      if (osc2State && osc2State.enabled) {
        osc2 = this.ctx.createOscillator();
        const wtPos2 = osc2State.position ?? 64;
        const wave2 = wtPos2 < 25 ? 'sine' : wtPos2 < 55 ? 'sawtooth' : 'square';
        osc2.type = wave2;
        const semi2 = osc2State.semitone ?? 12;
        const detuneCents = (osc2State.unisonDetune ?? 25) * 0.5;
        const freq2 = 440 * Math.pow(2, (pitch + semi2 + (track.fx.pitchSemitones ?? 0) - 69) / 12);
        osc2.frequency.setValueAtTime(freq2 * Math.pow(2, detuneCents / 1200), now);
        osc2Gain = this.ctx.createGain();
        osc2Gain.gain.setValueAtTime(((osc2State.level ?? 68) / 100) * 0.45, now);
        osc2.connect(osc2Gain);
        osc2Gain.connect(filter);
        osc2.start(now);
      }

      // Filter 1 (Analog Ladder 24dB / Formant / LP model)
      const cutoffHz = f1?.cutoffHz ?? 3200;
      const resVal = Math.max(1, ((f1?.resonance ?? 34) / 100) * 12);
      filter.type = f1?.model?.includes('High') ? 'highpass' : f1?.model?.includes('Band') ? 'bandpass' : 'lowpass';
      filter.frequency.setValueAtTime(cutoffHz, now);
      filter.Q.setValueAtTime(resVal, now);

      // ADSR Envelope 1
      const atk = Math.max(0.003, env1?.attackSec ?? 0.015);
      const dec = Math.max(0.01, env1?.decaySec ?? 0.45);
      const sus = Math.max(0.05, Math.min(1.0, (env1?.sustainPct ?? 72) / 100));

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peakGain * 1.15, now + atk);
      gain.gain.linearRampToValueAtTime(peakGain * sus * 1.15, now + atk + dec);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(dest);
      osc.start(now);
      this.activeVoices.set(key, { osc, gain, filter, osc2, osc2Gain });

      // Forward to Native ASIO & fundsp DSP Engine when active
      if (typeof window !== 'undefined' && (window as unknown as { require?: (mod: string) => { ipcRenderer?: any } }).require) {
        try {
          const electron = (window as unknown as { require: (mod: string) => { ipcRenderer: any } }).require('electron');
          electron.ipcRenderer.send('asio:note-on', {
            pitch: pitch + semi1 + (track.fx.pitchSemitones ?? 0),
            velocity,
            wt_pos: wtPos1,
            cutoff: cutoffHz,
            detune: osc2State?.unisonDetune ?? 18,
          });
        } catch {
          // ignore
        }
      }
      return;
    }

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
    this.activeVoices.set(key, {
      osc,
      gain,
      filter,
      osc2,
      osc2Gain,
      trackId: track.id,
      basePitch: pitch,
      osc2Multiplier: instType === 'piano' ? 2 : instType === 'rhodes' ? 3 : 1,
    });
  }

  public scheduleVoicePitchSlide(
    trackId: string,
    basePitch: number,
    targetPitch: number,
    slideStartTime: number,
    slideDurationSec: number
  ) {
    if (!this.ctx) return;
    const isMicrotonal = Math.abs(basePitch - Math.round(basePitch)) > 1e-4;
    const key = isMicrotonal ? `${trackId}_${basePitch.toFixed(4)}` : `${trackId}_${Math.round(basePitch)}`;
    const voice = this.activeVoices.get(key);
    const startT = Math.max(this.ctx.currentTime, slideStartTime);
    const endT = startT + Math.max(0.02, slideDurationSec);
    if (voice) {
      const startFreq = 440 * Math.pow(2, (basePitch - 69) / 12);
      const targetFreq = Math.max(16, 440 * Math.pow(2, (targetPitch - 69) / 12));
      try {
        voice.osc.frequency.setValueAtTime(startFreq, startT);
        voice.osc.frequency.exponentialRampToValueAtTime(targetFreq, endT);
        if (voice.osc2) {
          const mul = voice.osc2Multiplier || 1;
          voice.osc2.frequency.setValueAtTime(startFreq * mul, startT);
          voice.osc2.frequency.exponentialRampToValueAtTime(targetFreq * mul, endT);
        }
      } catch {
        // ignore audio param scheduling overlap
      }
    }
    const sampleVoice = this.activeSampleVoices.get(key);
    if (sampleVoice) {
      try {
        const semiDelta = targetPitch - basePitch;
        const baseRate = sampleVoice.source.playbackRate.value || 1;
        const targetRate = Math.max(0.1, baseRate * Math.pow(2, semiDelta / 12));
        sampleVoice.source.playbackRate.setValueAtTime(baseRate, startT);
        sampleVoice.source.playbackRate.exponentialRampToValueAtTime(targetRate, endT);
      } catch {
        // ignore
      }
    }
    this.lastActiveMidiPitchByTrack.set(trackId, targetPitch);
  }

  public isSustainPedalHeld(trackId: string): boolean {
    return this.sustainPedalTracks.has(trackId) || this.set1VoicePool.isSustainHeld(trackId);
  }

  public setPitchBend(trackId: string, normalizedMinus1To1: number) {
    const clamped = Math.max(-1, Math.min(1, normalizedMinus1To1));
    const semitones = clamped * 2;
    this.trackPitchBendSemitones.set(trackId, semitones);
    this.sf3Worklet?.setPitchBend(trackId, clamped);
    const ipc = this.getElectronIpc();
    if (ipc) {
      ipc.send('asio:pitch-bend', { value: clamped, semitones });
    }
  }

  public setSustainPedal(trackId: string, held: boolean, releaseTime: number = 0.28) {
    if (held) {
      this.sustainPedalTracks.add(trackId);
    } else {
      this.sustainPedalTracks.delete(trackId);
    }

    this.sf3Worklet?.setSustainPedal(trackId, held);
    const ipc = this.getElectronIpc();
    if (ipc) {
      ipc.send('asio:cc', { cc: 64, value: held ? 127 : 0 });
    }

    const releasedKeys = this.set1VoicePool.setSustain(trackId, held);
    if (held) {
      this.emitActiveNotesChanged(trackId);
      return;
    }

    for (const rKey of releasedKeys) {
      const sfVoice = this.activeSoundfontVoices.get(rKey);
      if (sfVoice) {
        try {
          sfVoice.stop(releaseTime);
        } catch {
          // ignore
        }
        this.activeSoundfontVoices.delete(rKey);
      }
      const sf3Note = this.activeSf3Notes.get(rKey);
      if (sf3Note) {
        this.sf3Worklet?.noteOff(sf3Note.trackId, sf3Note.pitch);
        this.activeSf3Notes.delete(rKey);
      }
      this.set1VoicePool.removeVoice(rKey);
    }

    const heldSet = this.sustainedNotesByTrack.get(trackId);
    if (heldSet && heldSet.size > 0) {
      const pitchesToRelease = Array.from(heldSet);
      heldSet.clear();
      this.sustainedNotesByTrack.delete(trackId);
      for (const p of pitchesToRelease) {
        this.noteOff(p, trackId, 0, releaseTime);
      }
    }
    this.emitActiveNotesChanged(trackId);
  }

  public noteOff(pitch: number, trackId: string, time: number = 0, releaseTime: number = 0.15) {
    const nativeInstId = this.trackNativeVstMap.get(trackId);
    if (nativeInstId) {
      if (time === 0) {
        globalScoreLog.recordNoteOff(pitch, trackId);
      }
      const delayMs = time > 0 && this.ctx ? Math.max(0, (time - this.ctx.currentTime) * 1000) : 0;
      const p = Math.max(0, Math.min(127, Math.round(pitch)));
      if (delayMs > 4) {
        setTimeout(() => {
          void NativeVstBridge.getInstance().auditionNativeNote(nativeInstId, p, 0, false);
        }, delayMs);
      } else {
        void NativeVstBridge.getInstance().auditionNativeNote(nativeInstId, p, 0, false);
      }
      return;
    }
    if (!this.ctx) return;
    if (time === 0) {
      globalScoreLog.recordNoteOff(pitch, trackId);
    }
    const isMicrotonal = Math.abs(pitch - Math.round(pitch)) > 1e-4;
    const key = isMicrotonal ? `${trackId}_${pitch.toFixed(4)}` : `${trackId}_${Math.round(pitch)}`;

    // Track CC 64 Sustain Pedal state cleanly across VoicePoolTracker + legacy sustainedNotes
    const poolResult = this.set1VoicePool.requestRelease(key, trackId, time === 0);
    if (poolResult.heldByPedal) {
      let set = this.sustainedNotesByTrack.get(trackId);
      if (!set) {
        set = new Set<number>();
        this.sustainedNotesByTrack.set(trackId, set);
      }
      set.add(Math.round(pitch));
      // Trim overflow sustained voices if runway sustained limit exceeded
      for (const overflowKey of poolResult.releaseKeys) {
        const ovSf = this.activeSoundfontVoices.get(overflowKey);
        if (ovSf) {
          try {
            ovSf.stop(releaseTime, true);
          } catch {
            // ignore
          }
          this.activeSoundfontVoices.delete(overflowKey);
        }
        this.set1VoicePool.removeVoice(overflowKey);
      }
      this.emitActiveNotesChanged(trackId);
      return;
    }

    const now = time > 0 ? time : this.ctx.currentTime;

    // Release SF3 Worklet voice if active
    const sf3Entry = this.activeSf3Notes.get(key);
    if (sf3Entry) {
      this.sf3Worklet?.noteOff(sf3Entry.trackId, sf3Entry.pitch, time > 0 ? time : undefined);
      this.activeSf3Notes.delete(key);
      this.set1VoicePool.removeVoice(key);
      this.emitActiveNotesChanged(trackId);
    }

    if (!isMicrotonal && this.workletNode) {
      const trk = this.pendingTracks.get(trackId);
      const busIndex = this.getOrAssignTrackBusIndex(trackId);
      const effectivePitch = pitch + (trk?.fx.pitchSemitones ?? 0);
      const numericId = ((busIndex & 15) * 256) + (effectivePitch & 127);
      const expectedSeq = this.activeWorkletNoteSeq.get(key);
      const postNoteOff = () => {
        if (expectedSeq !== undefined && this.activeWorkletNoteSeq.get(key) !== expectedSeq) {
          return;
        }
        try {
          this.workletNode?.port.postMessage({
            type: 'note-off',
            id: numericId,
            pitch: effectivePitch,
          });
        } catch {
          // ignore
        }
      };
      const delayMs = Math.max(0, (now - this.ctx.currentTime) * 1000);
      if (delayMs <= 4) {
        postNoteOff();
      } else {
        const timerId = window.setTimeout(postNoteOff, delayMs);
        this.scheduledWorkletTimers.push(timerId);
      }
    }

    // Smooth release for Soundfont / Set 1 Fallback voices
    const sfVoice = this.activeSoundfontVoices.get(key);
    if (sfVoice) {
      const sfDelayMs = Math.max(0, (now - this.ctx.currentTime) * 1000);
      if (sfDelayMs <= 4) {
        try {
          sfVoice.stop(releaseTime);
        } catch {
          // ignore
        }
        this.activeSoundfontVoices.delete(key);
        this.set1VoicePool.removeVoice(key);
        this.emitActiveNotesChanged(trackId);
      } else {
        const timerId = window.setTimeout(() => {
          if (this.activeSoundfontVoices.get(key) === sfVoice) {
            try {
              sfVoice.stop(releaseTime);
            } catch {
              // ignore
            }
            this.activeSoundfontVoices.delete(key);
            this.set1VoicePool.removeVoice(key);
            this.emitActiveNotesChanged(trackId);
          }
        }, sfDelayMs);
        this.scheduledWorkletTimers.push(timerId);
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

    const ipc = this.getElectronIpc();
    if (ipc) {
      ipc.send('asio:note-off', { pitch });
    }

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
   * Release handler for Drum Rack Gate / Thru slice pads
   */
  public releaseDrumPad(padId: number, trackId: string, releaseSec?: number) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const fadeSec = Math.max(0.015, Math.min(2.5, releaseSec ?? 0.025));
    this.activeDrumPadVoices.forEach((voice, key) => {
      if (voice.trackId === trackId && voice.padId === padId && (voice.triggerBehavior === 'gate' || voice.triggerBehavior === 'thru')) {
        try {
          voice.gain.gain.cancelScheduledValues(now);
          voice.gain.gain.setValueAtTime(Math.max(0.0001, voice.gain.gain.value), now);
          voice.gain.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
          voice.source.stop(now + fadeSec + 0.01);
        } catch {
          // ignore
        }
        this.activeDrumPadVoices.delete(key);
      }
    });
  }

  /**
   * Drum synthesis & Drum Pad triggering for Drum Rack (supports Trigger / Gate / Thru, Choke Groups A-H, Micro-Fade, Filter & Reverse)
   */
  public triggerDrumPad(pad: DrumPad, trackId: string, time: number = 0, velocity: number = 127) {
    if (!this.ctx || (time === 0 && this.ctx.state === 'suspended')) {
      void this.initContext().then(() => {
        if (time === 0) {
          this.triggerDrumPad(pad, trackId, 0, velocity);
        }
      });
      if (!this.ctx) return;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!this.trackNodes.has(trackId) && this.pendingTracks.has(trackId)) {
      this.registerTrack(this.pendingTracks.get(trackId)!);
    }
    const now = time > 0 ? time : this.ctx.currentTime;
    const dest = this.getTrackInput(trackId) || this.masterGain;
    if (!dest) return;

    if (pad.isEmpty && !pad.bufferId) {
      return;
    }

    if (time === 0) {
      const midiPitch = 36 + Math.max(0, pad.id);
      globalScoreLog.recordNoteOn(midiPitch, velocity, trackId);
      globalScoreLog.recordNoteOff(midiPitch, trackId, Date.now() + 180);
    }

    // Choke Group (A-H) or Mono self-choke: smoothly fade active overlapping hits
    const chokeGrp = pad.chokeGroup || '';
    const isMonoSelf = (pad.polyMode || 'mono') === 'mono';
    this.activeDrumPadVoices.forEach((voice, key) => {
      if (voice.trackId !== trackId) return;
      const shouldChoke =
        (isMonoSelf && voice.padId === pad.id) ||
        (chokeGrp !== '' && voice.chokeGroup === chokeGrp);
      if (shouldChoke) {
        try {
          voice.gain.gain.cancelScheduledValues(now);
          voice.gain.gain.setValueAtTime(voice.gain.gain.value, now);
          voice.gain.gain.linearRampToValueAtTime(0.0001, now + 0.004);
          voice.source.stop(now + 0.006);
        } catch {
          // ignore
        }
        this.activeDrumPadVoices.delete(key);
      }
    });

    const velMul = Math.max(1, Math.min(127, velocity)) / 127;

    const hasTrim = (pad.trimStart || 0) > 0.001 || (pad.trimEnd ?? 1) < 0.999;
    if (pad.bufferId || pad.reverse || hasTrim) {
      const resolved = this.ensureDrumPadPcmBuffer(pad);
      if (resolved) {
        const { buffer, pitchBakedIn } = resolved;
        const source = this.ctx.createBufferSource();
        source.buffer = buffer;
        const semi = (pad.pitchSemitones || 0) + ((pad.fineTuneCents || 0) / 100);
        const pitchRatio = pitchBakedIn ? Math.pow(2, (pad.fineTuneCents || 0) / 1200) : Math.pow(2, semi / 12);
        source.playbackRate.setValueAtTime(pitchRatio, now);

        const padFilter = this.ctx.createBiquadFilter();
        padFilter.type = pad.filterType || 'lowpass';
        padFilter.frequency.setValueAtTime(pad.filterCutoff ?? 18000, now);
        padFilter.Q.setValueAtTime(pad.filterResonance ?? 0.8, now);

        const safeTrimStart = Math.max(0, Math.min(0.9999, pad.trimStart || 0));
        const trigMode = pad.triggerBehavior || 'trigger';
        const effectiveEnd = trigMode === 'thru' ? 1 : (pad.trimEnd ?? 1);
        const safeTrimEnd = Math.max(safeTrimStart + 0.0001, Math.min(1, effectiveEnd));
        const trimStartSec = safeTrimStart * buffer.duration;
        const trimEndSec = safeTrimEnd * buffer.duration;
        const durSec = Math.max(0.01, trimEndSec - trimStartSec);
        const realDur = durSec / Math.max(0.1, pitchRatio);

        const targetVol = Math.max(0.001, Math.min(1.5, (pad.volume ?? 1.0) * velMul));
        const userFadeIn = Math.max(0, (pad.fadeInNorm || 0) * realDur);
        const rawAtk = Math.max(0.002, pad.attack ?? 0.003, userFadeIn);
        const userFadeOut = Math.max(0, (pad.fadeOutNorm || 0) * realDur);
        const rawFadeOut = Math.max(Math.min(realDur * 0.4, Math.max(0.003, pad.release ?? 0.004)), userFadeOut);
        const maxTotalPadFade = Math.max(0.003, realDur - 0.002);
        let atk = rawAtk;
        let fadeOut = rawFadeOut;
        if (atk + fadeOut > maxTotalPadFade) {
          const ratio = maxTotalPadFade / Math.max(1e-6, atk + fadeOut);
          atk *= ratio;
          fadeOut *= ratio;
        }
        atk = Math.max(0.0015, atk);
        fadeOut = Math.max(0.0015, fadeOut);
        const padInEnd = now + atk;
        const padOutStart = Math.max(padInEnd + 0.0005, now + realDur - fadeOut);
        const padActualOut = Math.max(0.0015, now + realDur - padOutStart);

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.0001, now);
        if (userFadeIn > 0.008) {
          gain.gain.setValueCurveAtTime(
            buildWebAudioFadeCurve(40, 'in', pad.fadeInCurve || 'scurve', targetVol),
            now,
            atk
          );
        } else {
          gain.gain.linearRampToValueAtTime(targetVol, padInEnd);
        }
        gain.gain.setValueAtTime(targetVol, padInEnd + 0.0001);
        gain.gain.setValueAtTime(targetVol, padOutStart);
        if (userFadeOut > 0.008) {
          gain.gain.setValueCurveAtTime(
            buildWebAudioFadeCurve(40, 'out', pad.fadeOutCurve || 'scurve', targetVol),
            padOutStart,
            padActualOut
          );
        } else {
          gain.gain.linearRampToValueAtTime(0.0001, now + realDur);
        }

        const panner = this.ctx.createStereoPanner();
        panner.pan.setValueAtTime(pad.pan || 0, now);

        source.connect(padFilter);
        padFilter.connect(gain);
        gain.connect(panner);
        panner.connect(dest);

        source.start(now, trimStartSec, durSec);
        this.activeBufferSources.push(source);

        const voiceKey = `${trackId}_${pad.id}_${now.toFixed(4)}_${Math.random().toString(36).slice(2, 5)}`;
        this.activeDrumPadVoices.set(voiceKey, {
          source,
          gain,
          trackId,
          padId: pad.id,
          chokeGroup: chokeGrp,
          triggerBehavior: trigMode,
        });
        source.onended = () => {
          this.activeDrumPadVoices.delete(voiceKey);
        };
        return;
      }
    }

    // Procedural drum synthesis scaled by pad volume & MIDI note velocity
    this.triggerDrumSound(
      pad.soundType as any,
      trackId,
      now,
      pad.pitchSemitones,
      (pad.volume ?? 1.0) * velMul
    );
  }

  private registerOneShotNode(node: AudioScheduledSourceNode) {
    this.activeOneShotNodes.push(node);
    node.onended = () => {
      const idx = this.activeOneShotNodes.indexOf(node);
      if (idx !== -1) this.activeOneShotNodes.splice(idx, 1);
    };
  }

  public triggerDrumSound(
    type: 'kick' | 'snare' | 'clap' | 'hihat' | 'openhat' | 'tom' | 'crash' | 'ride' | 'rimshot' | 'shaker' | 'bass808' | 'perc',
    trackId: string,
    time: number = 0,
    pitchSemitones: number = 0,
    vol: number = 1.0
  ) {
    if (!this.ctx) {
      void this.initContext().then(() => {
        if (time === 0) {
          this.triggerDrumSound(type, trackId, 0, pitchSemitones, vol);
        }
      });
      return;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    const now = time > 0 ? time : this.ctx.currentTime;
    const dest = this.getTrackInput(trackId) || this.masterGain;
    if (!dest) return;

    const pitchMul = Math.pow(2, (pitchSemitones || 0) / 12);
    const gainMul = Math.max(0.01, Math.min(1.5, vol ?? 1.0));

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
      this.registerOneShotNode(osc);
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
      this.registerOneShotNode(osc);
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
      this.registerOneShotNode(osc);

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
        this.registerOneShotNode(noise);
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
          this.registerOneShotNode(noise);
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
        this.registerOneShotNode(noise);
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
        this.registerOneShotNode(noise);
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
      this.registerOneShotNode(osc);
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
      this.registerOneShotNode(osc);
    }
  }

  private getOrProcessGraillonBuffer(
    baseBuffer: AudioBuffer,
    bufferId: string,
    config: GraillonVocalConfig
  ): AudioBuffer {
    if (!this.ctx || !config.enabled) return baseBuffer;
    const key = `${bufferId}::grail::${computeGraillonConfigSignature(config)}`;
    const hit = this.graillonBufferCache.get(key);
    if (hit) return hit;

    const chs: Float32Array[] = [];
    for (let c = 0; c < Math.min(2, baseBuffer.numberOfChannels); c++) {
      chs.push(baseBuffer.getChannelData(c));
    }
    const processed = processGraillonPcmChannels({
      channels: chs,
      sampleRate: baseBuffer.sampleRate,
      config,
    });
    const outChs = processed.length > 1 ? processed : [processed[0], processed[0]];
    const outBuf = this.ctx.createBuffer(outChs.length, outChs[0].length, baseBuffer.sampleRate);
    for (let c = 0; c < outChs.length; c++) {
      outBuf.copyToChannel(new Float32Array(outChs[c]), c);
    }
    if (this.graillonBufferCache.size > 24) {
      const oldestKey = this.graillonBufferCache.keys().next().value;
      if (oldestKey) this.graillonBufferCache.delete(oldestKey);
    }
    this.graillonBufferCache.set(key, outBuf);
    return outBuf;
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
    clipVolume: number = 1.0,
    trackPitchSemitones: number = 0,
    warpRate: number = 1,
    reverse: boolean = false,
    detuneCents: number = 0,
    clipFxSummary?: ClipFxDspSummary | null,
    clipFades?: {
      fadeInSec?: number;
      fadeOutSec?: number;
      fadeInCurve?: WaveformFadeCurve;
      fadeOutCurve?: WaveformFadeCurve;
    } | null,
    warpMeta?: {
      warpToProjectBpm?: boolean;
      sourceBpm?: number;
      warpAlgorithm?: WarpAlgorithm;
      fineTuneCents?: number;
    }
  ): AudioBufferSourceNode | undefined {
    if (!this.ctx || !this.audioBuffers.has(bufferId)) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    const rawBuffer = reverse
      ? this.getReversedAudioBuffer(bufferId) || this.audioBuffers.get(bufferId)!
      : this.audioBuffers.get(bufferId)!;
    const buffer =
      clipFxSummary?.graillonConfig?.enabled
        ? this.getOrProcessGraillonBuffer(rawBuffer, `${bufferId}${reverse ? '_rev' : ''}`, clipFxSummary.graillonConfig)
        : rawBuffer;
    const dest = this.getTrackInput(trackId) || this.masterGain;
    if (!dest) return;

    const startAt = time > 0 ? time : this.ctx.currentTime;
    const totalPitch = pitchSemitones + trackPitchSemitones;
    const safeWarp = Math.max(0.25, Math.min(4.0, warpRate || 1));
    const rate = (totalPitch !== 0 ? Math.pow(2, totalPitch / 12) : 1) * safeWarp;

    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    if (Math.abs(rate - 1) > 1e-4) {
      source.playbackRate.setValueAtTime(rate, startAt);
    }
    if (Math.abs(detuneCents) > 0.5) {
      source.detune.setValueAtTime(Math.max(-2400, Math.min(2400, detuneCents)), startAt);
    }

    const safeOffset = Math.max(0, Math.min(buffer.duration - 0.005, offsetSec));
    const maxDur = Math.max(0.01, buffer.duration - safeOffset);
    const playDur = durationSec !== undefined ? Math.max(0.01, Math.min(durationSec, maxDur)) : maxDur;
    const realPlaySec = playDur / Math.max(0.05, rate);
    const microFadeSec = computeMicroFadeSec(realPlaySec, 3.5);
    const reqFadeIn = Math.max(microFadeSec, clipFades?.fadeInSec ?? 0);
    const reqFadeOut = Math.max(microFadeSec, clipFades?.fadeOutSec ?? 0);
    const maxTotalFade = Math.max(0.002, realPlaySec - 0.002);
    let fadeInSec = reqFadeIn;
    let fadeOutSec = reqFadeOut;
    if (fadeInSec + fadeOutSec > maxTotalFade) {
      const ratio = maxTotalFade / Math.max(1e-6, fadeInSec + fadeOutSec);
      fadeInSec *= ratio;
      fadeOutSec *= ratio;
    }
    fadeInSec = Math.max(0.001, fadeInSec);
    fadeOutSec = Math.max(0.001, fadeOutSec);
    const fadeInEndAt = startAt + fadeInSec;
    const fadeOutStart = Math.max(fadeInEndAt + 0.0005, startAt + realPlaySec - fadeOutSec);
    const actualOutDur = Math.max(0.001, startAt + realPlaySec - fadeOutStart);

    const fadeGain = this.ctx.createGain();
    fadeGain.gain.setValueAtTime(0, startAt);
    const inCurve =
      clipFades?.fadeInCurve && clipFades.fadeInCurve !== 'scurve' && fadeInSec > microFadeSec + 0.002
        ? buildWebAudioFadeCurve(64, 'in', clipFades.fadeInCurve, 1)
        : this.unitCosineInCurve;
    fadeGain.gain.setValueCurveAtTime(inCurve, startAt, fadeInSec);
    fadeGain.gain.setValueAtTime(1, fadeInEndAt + 0.0001);
    const outCurve =
      clipFades?.fadeOutCurve && clipFades.fadeOutCurve !== 'scurve' && actualOutDur > microFadeSec + 0.002
        ? buildWebAudioFadeCurve(64, 'out', clipFades.fadeOutCurve, 1)
        : this.unitCosineOutCurve;
    fadeGain.gain.setValueAtTime(1, fadeOutStart);
    fadeGain.gain.setValueCurveAtTime(outCurve, fadeOutStart, actualOutDur);

    const clipGain = this.ctx.createGain();
    const fxGainMul = clipFxSummary ? Math.max(0.15, Math.min(2.5, clipFxSummary.gainMul)) : 1;
    clipGain.gain.setValueAtTime(Math.max(0, Math.min(1.5, clipVolume * fxGainMul)), startAt);

    source.connect(fadeGain);
    fadeGain.connect(clipGain);

    let tailNode: AudioNode = clipGain;
    if (clipFxSummary) {
      if (clipFxSummary.highpassHz > 25) {
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.setValueAtTime(Math.max(20, Math.min(12000, clipFxSummary.highpassHz)), startAt);
        tailNode.connect(hp);
        tailNode = hp;
      }
      if (Math.abs(clipFxSummary.lowShelfDb) > 0.2) {
        const ls = this.ctx.createBiquadFilter();
        ls.type = 'lowshelf';
        ls.frequency.setValueAtTime(140, startAt);
        ls.gain.setValueAtTime(Math.max(-18, Math.min(18, clipFxSummary.lowShelfDb)), startAt);
        tailNode.connect(ls);
        tailNode = ls;
      }
      if (Math.abs(clipFxSummary.highShelfDb) > 0.2) {
        const hs = this.ctx.createBiquadFilter();
        hs.type = 'highshelf';
        hs.frequency.setValueAtTime(4200, startAt);
        hs.gain.setValueAtTime(Math.max(-18, Math.min(18, clipFxSummary.highShelfDb)), startAt);
        tailNode.connect(hs);
        tailNode = hs;
      }
      if (clipFxSummary.cutoffHz < 19500) {
        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(Math.max(60, Math.min(20000, clipFxSummary.cutoffHz)), startAt);
        tailNode.connect(lp);
        tailNode = lp;
      }
      if (clipFxSummary.driveAmount > 0.02) {
        const shaper = this.ctx.createWaveShaper();
        shaper.curve = buildSoftClipperCurve({
          knee: 'soft_analog',
          thresholdDb: -4,
          driveDb: clipFxSummary.driveAmount * 14,
          harmonicsPct: 45,
        }) as Float32Array<ArrayBuffer>;
        tailNode.connect(shaper);
        tailNode = shaper;
      }
    }
    tailNode.connect(dest);

    source.start(startAt, safeOffset, playDur);
    this.activeBufferSources.push(source);
    const clipEntry = {
      source,
      fadeGain,
      trackId,
      clipPitchSemitones: pitchSemitones,
      trackPitchSemitones,
      warpRate: safeWarp,
      warpToProjectBpm: Boolean(warpMeta?.warpToProjectBpm),
      sourceBpm: warpMeta?.sourceBpm,
      warpAlgorithm: warpMeta?.warpAlgorithm,
      fineTuneCents: warpMeta?.fineTuneCents,
    };
    this.activeClipSources.push(clipEntry);
    source.onended = () => {
      const idx = this.activeClipSources.indexOf(clipEntry);
      if (idx !== -1) this.activeClipSources.splice(idx, 1);
      const bIdx = this.activeBufferSources.indexOf(source);
      if (bIdx !== -1) this.activeBufferSources.splice(bIdx, 1);
    };
    return source;
  }

  /**
   * Detect tempo (BPM) and confidence from a loaded AudioBuffer or cached PCM channels.
   */
  public analyzeBufferBpm(bufferId: string): BpmDetectionResult | null {
    const audioBuf = this.audioBuffers.get(bufferId);
    if (audioBuf) {
      const chs: Float32Array[] = [];
      for (let c = 0; c < Math.min(2, audioBuf.numberOfChannels); c++) {
        chs.push(audioBuf.getChannelData(c));
      }
      return detectBpmFromPcmChannels(chs, audioBuf.sampleRate);
    }
    const cached = this.previewChannelsCache.get(bufferId);
    if (cached && cached.channels.length > 0) {
      return detectBpmFromPcmChannels(cached.channels, cached.sampleRate);
    }
    return null;
  }

  /**
   * Decode any audio format (MP3, WAV, OGG, FLAC, AAC, M4A)
   */
  public async decodeAudioFile(file: File): Promise<{ bufferId: string; buffer: AudioBuffer; peaks: number[] }> {
    await this.initContext();
    const arrayBuffer = await file.arrayBuffer();
    const audioBuffer = await this.ctx!.decodeAudioData(arrayBuffer);
    const bufferId = `buf_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    this.storeAudioBuffer(bufferId, audioBuffer);
    const adaptivePeakBins = Math.min(8192, Math.max(512, Math.ceil(audioBuffer.duration * 24)));
    const peaks = await this.extractPeaksAsync(audioBuffer, adaptivePeakBins);
    return { bufferId, buffer: audioBuffer, peaks };
  }

  public async extractPeaksAsync(buffer: AudioBuffer, numPoints: number = 100): Promise<number[]> {
    const worker = this.getDecodeWorker();
    if (!worker) {
      return this.extractPeaks(buffer, numPoints);
    }
    const copy = new Float32Array(buffer.getChannelData(0));
    return new Promise((resolve) => {
      const reqId = Math.random().toString(36).slice(2);
      const timer = window.setTimeout(() => {
        worker.removeEventListener('message', onMsg);
        resolve(this.extractPeaks(buffer, numPoints));
      }, 1200);
      const onMsg = (ev: MessageEvent) => {
        if (ev.data?.id === reqId && ev.data?.type === 'peaks-ready') {
          window.clearTimeout(timer);
          worker.removeEventListener('message', onMsg);
          resolve(ev.data.peaks);
        }
      };
      worker.addEventListener('message', onMsg);
      worker.postMessage(
        { id: reqId, type: 'extract-peaks', channelData: copy.buffer, numPoints },
        [copy.buffer]
      );
    });
  }

  public extractPeaks(buffer: AudioBuffer, numPoints: number = 100): number[] {
    const channels: Float32Array[] = [];
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      channels.push(buffer.getChannelData(c));
    }
    return extractStereoPeaksFromChannels(channels, numPoints);
  }

  public stopSampleAudition() {
    if (this.activeAuditionTimer !== null) {
      window.clearTimeout(this.activeAuditionTimer);
      this.activeAuditionTimer = null;
    }
    if (this.activeAuditionNode) {
      try {
        this.activeAuditionNode.stop();
        this.activeAuditionNode.disconnect();
      } catch {
        // ignore
      }
      this.activeAuditionNode = null;
    }
    if (this.activeAuditionGain) {
      try {
        this.activeAuditionGain.disconnect();
      } catch {
        // ignore
      }
      this.activeAuditionGain = null;
    }
  }

  /**
   * Audition any normalized [startNorm .. endNorm] segment of a sample buffer (e.g. clicking inside Simpler waveform).
   */
  public async auditionSampleSegment(
    bufferId: string,
    startNorm: number,
    endNorm: number,
    track?: Track,
    onEnded?: () => void
  ): Promise<{ started: boolean; durationSec: number }> {
    await this.initContext();
    if (!this.ctx) return { started: false, durationSec: 0 };
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }

    const forwardBuf =
      this.audioBuffers.get(bufferId) ||
      this.ensureSamplerAudioBuffer(bufferId) ||
      this.ensureSamplerAudioBuffer('default_sampler');
    const buffer =
      track?.sampleReverse && forwardBuf
        ? (this.getReversedAudioBuffer(this.audioBuffers.has(bufferId) ? bufferId : 'default_sampler') || forwardBuf)
        : forwardBuf;
    if (!buffer) return { started: false, durationSec: 0 };

    this.stopSampleAudition();

    const safeStart = Math.max(0, Math.min(0.995, startNorm));
    const safeEnd = Math.max(safeStart + 0.005, Math.min(1, endNorm));
    const offsetSec = safeStart * buffer.duration;
    const playDurSec = Math.max(0.02, (safeEnd - safeStart) * buffer.duration);

    if (track && !this.trackNodes.has(track.id)) {
      this.registerTrack(track);
    }
    const dest = (track && this.getTrackInput(track.id)) || this.masterGain;
    if (!dest) return { started: false, durationSec: 0 };

    const now = this.ctx.currentTime;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;

    const semitonesOffset = track?.fx?.pitchSemitones ?? track?.samplePitchSemitones ?? 0;
    const rate = Math.pow(2, semitonesOffset / 12);
    source.playbackRate.setValueAtTime(rate, now);

    const gain = this.ctx.createGain();
    const sampleGain = Math.max(0, Math.min(1.5, track?.sampleGain ?? 1));
    const targetGain = Math.max(0.001, (track?.volume ?? 0.9) * sampleGain);
    const realDur = playDurSec / Math.max(0.05, rate);
    const fadeIn = Math.max(computeMicroFadeSec(realDur, 3.5), (track?.sampleFadeInNorm || 0) * realDur);
    const fadeOut = Math.max(computeMicroFadeSec(realDur, 4.0), (track?.sampleFadeOutNorm || 0) * realDur);
    const maxTotal = Math.max(0.002, realDur - 0.002);
    let clampedIn = fadeIn;
    let clampedOut = fadeOut;
    if (clampedIn + clampedOut > maxTotal) {
      const ratio = maxTotal / Math.max(1e-6, clampedIn + clampedOut);
      clampedIn *= ratio;
      clampedOut *= ratio;
    }
    clampedIn = Math.max(0.001, clampedIn);
    clampedOut = Math.max(0.001, clampedOut);
    const inEnd = now + clampedIn;
    const outStart = Math.max(inEnd + 0.0005, now + realDur - clampedOut);
    const actualOutDur = Math.max(0.001, now + realDur - outStart);

    gain.gain.setValueAtTime(0, now);
    if (clampedIn > 0.008) {
      gain.gain.setValueCurveAtTime(
        buildWebAudioFadeCurve(48, 'in', track?.sampleFadeInCurve || 'scurve', targetGain),
        now,
        clampedIn
      );
    } else {
      gain.gain.linearRampToValueAtTime(targetGain, inEnd);
    }
    gain.gain.setValueAtTime(targetGain, inEnd + 0.0001);
    gain.gain.setValueAtTime(targetGain, outStart);
    if (actualOutDur > 0.008) {
      gain.gain.setValueCurveAtTime(
        buildWebAudioFadeCurve(48, 'out', track?.sampleFadeOutCurve || 'scurve', targetGain),
        outStart,
        actualOutDur
      );
    } else {
      gain.gain.linearRampToValueAtTime(0, now + realDur);
    }

    source.connect(gain);
    gain.connect(dest);

    this.activeAuditionNode = source;
    this.activeAuditionGain = gain;

    source.onended = () => {
      if (this.activeAuditionNode === source) {
        this.activeAuditionNode = null;
        this.activeAuditionGain = null;
        if (this.activeAuditionTimer !== null) {
          window.clearTimeout(this.activeAuditionTimer);
          this.activeAuditionTimer = null;
        }
        onEnded?.();
      }
    };

    source.start(now, offsetSec, playDurSec);
    this.activeAuditionTimer = window.setTimeout(() => {
      if (this.activeAuditionNode === source) {
        this.stopSampleAudition();
        onEnded?.();
      }
    }, Math.ceil(realDur * 1000) + 40);

    return { started: true, durationSec: realDur };
  }

  /**
   * Crop / Cut Audio Buffer between normalized trimStart and trimEnd (0 to 1)
   */
  public cropAudioBuffer(bufferId: string, trimStart: number, trimEnd: number): { bufferId: string; buffer: AudioBuffer; peaks: number[] } | null {
    if (!this.ctx) return null;
    const orig = this.audioBuffers.get(bufferId) || this.ensureSamplerAudioBuffer(bufferId);
    if (!orig) return null;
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
    const newId = `buf_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    this.storeAudioBuffer(newId, cropped);
    const peaks = this.extractPeaks(cropped, 512);
    return { bufferId: newId, buffer: cropped, peaks };
  }

  /**
   * Reverse Audio Buffer (works reliably on both uploaded files and built-in default sampler buffers)
   */
  public reverseAudioBuffer(bufferId: string): { bufferId: string; buffer: AudioBuffer; peaks: number[] } | null {
    if (!this.ctx) return null;
    const orig =
      this.audioBuffers.get(bufferId) ||
      this.ensureSamplerAudioBuffer(bufferId) ||
      this.ensureSamplerAudioBuffer('default_sampler');
    if (!orig) return null;
    const reversed = this.ctx.createBuffer(orig.numberOfChannels, orig.length, orig.sampleRate);
    for (let c = 0; c < orig.numberOfChannels; c++) {
      const src = orig.getChannelData(c);
      const dest = reversed.getChannelData(c);
      for (let i = 0; i < orig.length; i++) {
        dest[i] = src[orig.length - 1 - i];
      }
    }
    const newId = `buf_rev_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    this.storeAudioBuffer(newId, reversed);
    const peaks = this.extractPeaks(reversed, 512);
    return { bufferId: newId, buffer: reversed, peaks };
  }

  /**
   * Merge multiple sequential audio clips into a single contiguous AudioBuffer & peak contour
   */
  public mergeAudioClipBuffers(
    segments: Array<{
      bufferId: string;
      startBeat: number;
      durationBeats: number;
      trimStart?: number;
      trimEnd?: number;
    }>,
    mergedStartBeat: number,
    mergedEndBeat: number,
    bpm: number
  ): { bufferId: string; buffer: AudioBuffer; peaks: number[] } | null {
    if (!this.ctx || segments.length === 0) return null;
    const valid = segments
      .map((s) => ({ s, buf: this.audioBuffers.get(s.bufferId) }))
      .filter((x): x is { s: typeof segments[number]; buf: AudioBuffer } => Boolean(x.buf));
    if (valid.length === 0) return null;

    const sampleRate = valid[0].buf.sampleRate || this.ctx.sampleRate;
    const channels = Math.max(...valid.map((v) => v.buf.numberOfChannels));
    const secPerBeat = 60 / Math.max(20, bpm || 128);
    const totalSec = Math.max(0.05, (mergedEndBeat - mergedStartBeat) * secPerBeat);
    const totalFrames = Math.max(128, Math.round(totalSec * sampleRate));

    const merged = this.ctx.createBuffer(channels, totalFrames, sampleRate);
    const fadeFrames = Math.min(96, Math.floor(sampleRate * 0.002));

    for (const { s, buf } of valid) {
      const trimStart = Math.max(0, Math.min(1, s.trimStart ?? 0));
      const trimEnd = Math.max(trimStart + 0.001, Math.min(1, s.trimEnd ?? 1));
      const srcStart = Math.max(0, Math.floor(trimStart * buf.length));
      const srcEnd = Math.min(buf.length, Math.floor(trimEnd * buf.length));
      const srcLen = Math.max(1, srcEnd - srcStart);

      const destStart = Math.max(0, Math.round((s.startBeat - mergedStartBeat) * secPerBeat * sampleRate));
      const segFrames = Math.max(1, Math.round(s.durationBeats * secPerBeat * sampleRate));
      const copyFrames = Math.min(segFrames, totalFrames - destStart);
      if (copyFrames <= 0) continue;

      for (let c = 0; c < channels; c++) {
        const srcData = buf.getChannelData(Math.min(c, buf.numberOfChannels - 1));
        const destData = merged.getChannelData(c);
        for (let i = 0; i < copyFrames; i++) {
          const srcOffset = Math.min(srcLen - 1, Math.floor((i / copyFrames) * srcLen));
          let sample = srcData[srcStart + srcOffset];
          if (i < fadeFrames) sample *= i / fadeFrames;
          if (i >= copyFrames - fadeFrames) sample *= (copyFrames - 1 - i) / fadeFrames;
          destData[destStart + i] = Math.max(-1, Math.min(1, destData[destStart + i] + sample));
        }
      }
    }

    const newId = `buf_merged_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    this.storeAudioBuffer(newId, merged);
    const peaks = this.extractPeaks(merged, 512);
    return { bufferId: newId, buffer: merged, peaks };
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
    this.activeOneShotNodes.push(osc);
    osc.onended = () => {
      const i = this.activeOneShotNodes.indexOf(osc);
      if (i !== -1) this.activeOneShotNodes.splice(i, 1);
    };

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
    this.activeOneShotNodes.push(noiseSource);
    noiseSource.onended = () => {
      const i = this.activeOneShotNodes.indexOf(noiseSource);
      if (i !== -1) this.activeOneShotNodes.splice(i, 1);
    };
  }

  public setMetronome(enabled: boolean) {
    this.metronomeEnabled = enabled;
  }

  public isMetronomeOn(): boolean {
    return this.metronomeEnabled;
  }

  public setBpm(val: number) {
    const nextBpm = Math.max(40, Math.min(240, Number(val) || 120));
    if (this.isPlaying && this.ctx && Math.abs(nextBpm - this.bpm) > 1e-4) {
      const exactBeatNow = this.getExactContinuousBeat();
      this.currentBeat = exactBeatNow;
      this.startPlaybackBeat = exactBeatNow;
      this.playbackStartTime = this.ctx.currentTime;
    }
    this.bpm = nextBpm;
    if (this.ctx && this.activeClipSources.length > 0) {
      const now = this.ctx.currentTime;
      const tc = 0.015;
      for (const cs of this.activeClipSources) {
        if (!cs.warpToProjectBpm || !cs.sourceBpm || cs.sourceBpm <= 0) continue;
        const warpParams = computeClipPlaybackParams({
          clip: {
            sourceBpm: cs.sourceBpm,
            warpToProjectBpm: true,
            warpAlgorithm: cs.warpAlgorithm,
            pitchSemitones: cs.clipPitchSemitones,
            fineTuneCents: cs.fineTuneCents,
          },
          projectBpm: nextBpm,
        });
        const newWarpRate = computeClipWarpPlaybackRate(cs.sourceBpm, nextBpm, true);
        cs.warpRate = newWarpRate;
        const totalRate =
          Math.pow(2, (cs.clipPitchSemitones + cs.trackPitchSemitones) / 12) * newWarpRate;
        const detuneCents = warpParams.detuneCents - cs.clipPitchSemitones * 100;
        try {
          cs.source.playbackRate.setTargetAtTime(totalRate, now, tc);
          cs.source.detune.setTargetAtTime(Math.max(-2400, Math.min(2400, detuneCents)), now, tc);
        } catch {
          // ignore ended sources
        }
      }
    }
    if (this.workletNode) {
      this.workletNode.port.postMessage({
        type: 'set-transport',
        playing: this.isPlaying,
        bpm: this.bpm,
        beatPos: -1,
        loopStart: this.loopStartBeat,
        loopEnd: this.loopEndBeat,
        isLooping: this.isLooping,
      });
    }
  }

  public getLoopState(): { startBeat: number; endBeat: number; isLooping: boolean } {
    return {
      startBeat: this.loopStartBeat,
      endBeat: this.loopEndBeat,
      isLooping: this.isLooping,
    };
  }

  public setLoop(startBeat: number, endBeat: number, isLooping: boolean) {
    this.loopStartBeat = Math.max(0, startBeat);
    this.loopEndBeat = Math.max(this.loopStartBeat + 0.5, endBeat);
    this.isLooping = isLooping;
    const refBeat = this.isPlaying ? this.currentBeat : this.currentBeat;
    this.loopWrapEnabledForCurrentRun =
      this.isLooping && this.loopEndBeat > this.loopStartBeat && refBeat < this.loopEndBeat;
    if (this.workletNode) {
      this.workletNode.port.postMessage({
        type: 'set-transport',
        playing: this.isPlaying,
        bpm: this.bpm,
        beatPos: -1,
        loopStart: this.loopStartBeat,
        loopEnd: this.loopEndBeat,
        isLooping: this.isLooping,
      });
    }
  }

  public setPlayheadBeat(beat: number) {
    this.currentBeat = Math.max(0, beat);
    this.startPlaybackBeat = this.currentBeat;
    this.loopWrapEnabledForCurrentRun =
      this.isLooping && this.loopEndBeat > this.loopStartBeat && this.currentBeat < this.loopEndBeat;
    if (this.ctx) {
      this.playbackStartTime = this.ctx.currentTime;
    }
    const barNumber = Math.floor(this.currentBeat / 4) + 1;
    const quarterBeat = (Math.floor(this.currentBeat) % 4) + 1;
    const sixteenth = (Math.floor(this.currentBeat * 4) % 4) + 1;
    this.emitBeatTick(this.currentBeat, barNumber, quarterBeat, sixteenth);
    if (this.workletNode) {
      this.workletNode.port.postMessage({
        type: 'set-transport',
        playing: this.isPlaying,
        bpm: this.bpm,
        beatPos: this.currentBeat,
        loopStart: this.loopStartBeat,
        loopEnd: this.loopEndBeat,
        isLooping: this.isLooping,
      });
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
    if (this.isLooping && this.loopWrapEnabledForCurrentRun && this.loopEndBeat > this.loopStartBeat) {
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

  private clearScheduledTransportTimers() {
    if (this.timerWorkerId !== null) {
      clearTimeout(this.timerWorkerId);
      this.timerWorkerId = null;
    }
    for (const tid of this.scheduledWorkletTimers) {
      clearTimeout(tid);
    }
    this.scheduledWorkletTimers = [];
    for (const bid of this.scheduledBeatTimers) {
      clearTimeout(bid);
    }
    this.scheduledBeatTimers = [];
  }

  private stopAllActiveSourcesAndVoices() {
    const now = this.ctx ? this.ctx.currentTime : 0;
    const stopRampSec = 0.004; // 4ms sample-rate ramp prevents electrical click/pop on abrupt stop
    const fadedSet = new Set<AudioBufferSourceNode>();

    this.activeClipSources.forEach((cs) => {
      fadedSet.add(cs.source);
      try {
        if (this.ctx) {
          cs.fadeGain.gain.cancelScheduledValues(now);
          cs.fadeGain.gain.setValueAtTime(cs.fadeGain.gain.value, now);
          cs.fadeGain.gain.linearRampToValueAtTime(0, now + stopRampSec);
          cs.source.stop(now + stopRampSec + 0.001);
        } else {
          cs.source.stop();
          cs.source.disconnect();
        }
      } catch {
        // ignore
      }
    });
    this.activeClipSources = [];

    this.activeBufferSources.forEach((s) => {
      if (fadedSet.has(s)) return;
      try {
        s.stop(this.ctx ? now + stopRampSec + 0.001 : undefined);
      } catch {
        // ignore
      }
    });
    this.activeBufferSources = [];

    this.activeOneShotNodes.forEach((n) => {
      try {
        n.stop();
        n.disconnect();
      } catch {
        // ignore
      }
    });
    this.activeOneShotNodes = [];

    this.activeVoices.forEach((v) => {
      try {
        if (this.ctx) {
          v.gain.gain.cancelScheduledValues(now);
          v.gain.gain.setValueAtTime(v.gain.gain.value, now);
          v.gain.gain.linearRampToValueAtTime(0, now + stopRampSec);
          v.osc.stop(now + stopRampSec + 0.001);
          if (v.osc2) v.osc2.stop(now + stopRampSec + 0.001);
        } else {
          v.osc.stop();
          if (v.osc2) v.osc2.stop();
        }
      } catch {
        // ignore
      }
    });
    this.activeVoices.clear();
    this.lastActiveMidiPitchByTrack.clear();

    this.activeSampleVoices.forEach((v) => {
      try {
        if (this.ctx) {
          v.gain.gain.cancelScheduledValues(now);
          v.gain.gain.setValueAtTime(v.gain.gain.value, now);
          v.gain.gain.linearRampToValueAtTime(0, now + stopRampSec);
          v.source.stop(now + stopRampSec + 0.001);
        } else {
          v.source.stop();
        }
      } catch {
        // ignore
      }
    });
    this.activeSampleVoices.clear();

    this.activeSoundfontVoices.forEach((v) => {
      try {
        v.stop(0.04, true);
      } catch {
        // ignore
      }
    });
    this.activeSoundfontVoices.clear();
    this.activeSf3Notes.clear();
    this.sf3Worklet?.stopAll();
    this.set1VoicePool.clearAll();
    this.pendingTracks.forEach((_, tid) => this.emitActiveNotesChanged(tid));
    this.activeWorkletNoteSeq.clear();
  }

  /**
   * Jump playhead to any beat on the timeline and immediately begin playing from there without glitch or overlap
   */
  public async playFromBeat(beat: number, getTracksCallback: () => Track[]) {
    const safeBeat = Math.max(0, beat);
    // Invalidate any pending async playback start immediately before awaiting
    this.playbackSessionId += 1;
    this.clearScheduledTransportTimers();
    this.stopAllActiveSourcesAndVoices();
    try {
      this.workletNode?.port.postMessage({ type: 'all-notes-off' });
    } catch {
      // ignore
    }
    this.isPlaying = false;
    this.setPlayheadBeat(safeBeat);
    await this.startPlayback(getTracksCallback);
  }

  /**
   * Timeline playback scheduler (generational-guarded + loop-capped)
   */
  public async startPlayback(getTracksCallback: () => Track[]) {
    const mySessionId = ++this.playbackSessionId;

    await this.initContext();
    if (!this.ctx || this.playbackSessionId !== mySessionId) return;
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    if (this.playbackSessionId !== mySessionId) return;

    if (this.onBeforePlayback) {
      await this.onBeforePlayback();
    }
    if (this.playbackSessionId !== mySessionId) return;

    this.clearScheduledTransportTimers();
    this.stopAllActiveSourcesAndVoices();

    const startedWithinLoopRange =
      this.isLooping && this.loopEndBeat > this.loopStartBeat && this.currentBeat < this.loopEndBeat;
    this.loopWrapEnabledForCurrentRun = startedWithinLoopRange;

    const firstStepDelay = 0.025;
    const baseCtxTime = this.ctx.currentTime + firstStepDelay;

    this.isPlaying = true;
    this.playbackStartTime = baseCtxTime;
    this.startPlaybackBeat = this.currentBeat;

    if (this.workletNode) {
      this.workletNode.port.postMessage({
        type: 'set-transport',
        playing: true,
        bpm: this.bpm,
        beatPos: this.currentBeat,
        loopStart: this.loopStartBeat,
        loopEnd: this.loopEndBeat,
        isLooping: this.isLooping,
      });
    }

    if (this.onPlaybackStateChange) {
      this.onPlaybackStateChange(true);
    }

    const currentStartBeat = this.currentBeat;
    const initialTracks = getTracksCallback();
    initialTracks.forEach((t) => {
      if (!this.trackNodes.has(t.id)) {
        this.registerTrack(t);
      }
    });

    const resumedMidClipIds = new Set<string>();

    // Resume any audio clip already spanning across currentStartBeat (capped cleanly to loopEndBeat)
    initialTracks.forEach((track) => {
      if (evaluateGroupAndTrackMute(track, initialTracks)) return;
      const clips = getTrackAudioClips(track);
      const trackPitch = (track.fx?.pitchSemitones ?? 0) + ((track.fx?.fineTuneCents ?? 0) / 100);
      clips.forEach((clip) => {
        const effectiveBufferId = this.pitchPreviewBufferMap.get(clip.id) || clip.bufferId;
        if (!effectiveBufferId) return;
        const buffer = this.audioBuffers.get(effectiveBufferId) || this.ensureSamplerAudioBuffer(effectiveBufferId);
        if (!buffer) return;

        const warpRate = computeClipWarpPlaybackRate(clip.sourceBpm ?? clip.detectedBpm, this.bpm, clip.warpToProjectBpm);
        const win = computeMidClipPlaybackWindow({
          clipStartBeat: clip.startBeat || 0,
          clipDurationBeats: clip.durationBeats || 4,
          sourceDurationBeats: clip.sourceDurationBeats,
          playFromBeat: currentStartBeat,
          loopStartBeat: this.loopStartBeat,
          loopEndBeat: this.loopEndBeat,
          isLooping: this.isLooping && this.loopWrapEnabledForCurrentRun,
          bpm: this.bpm / warpRate,
          bufferDurationSec: buffer.duration,
          trimStart: clip.trimStart ?? 0,
          trimEnd: clip.trimEnd ?? 1,
        });

        if (win.shouldPlay) {
          resumedMidClipIds.add(clip.id);
          const warpParams = computeClipPlaybackParams({ clip, projectBpm: this.bpm });
          const secPerBeat = 60 / Math.max(20, this.bpm || 128);
          this.playAudioBuffer(
            effectiveBufferId,
            track.id,
            baseCtxTime,
            win.offsetSec,
            win.playDurationSec,
            clip.pitchSemitones ?? 0,
            clip.volume ?? 1,
            trackPitch,
            warpRate,
            Boolean(clip.reverse),
            warpParams.detuneCents - ((clip.pitchSemitones ?? 0) * 100),
            summarizeClipFxForDsp(clip.fxChain),
            {
              fadeInSec: Math.max(0, (clip.fadeInBeats || 0) - Math.max(0, currentStartBeat - (clip.startBeat || 0))) * secPerBeat,
              fadeOutSec: (clip.fadeOutBeats || 0) * secPerBeat,
              fadeInCurve: clip.fadeInCurve,
              fadeOutCurve: clip.fadeOutCurve,
            },
            {
              warpToProjectBpm: clip.warpToProjectBpm,
              sourceBpm: clip.sourceBpm ?? clip.detectedBpm,
              warpAlgorithm: clip.warpAlgorithm,
              fineTuneCents: clip.fineTuneCents,
            }
          );
        }
      });
    });

    let nextStepTime = baseCtxTime;
    let current16th = computeNext16thStepIndex(this.currentBeat);

    const schedule = () => {
      if (!this.isPlaying || !this.ctx || this.playbackSessionId !== mySessionId) return;

      // Generous 125ms WebAudio lookahead window keeps DSP scheduling solid even if UI frames dip on low-end GPUs
      while (nextStepTime < this.ctx.currentTime + 0.125) {
        if (!this.isPlaying || this.playbackSessionId !== mySessionId) return;
        const secPerBeat = 60 / Math.max(40, this.bpm);
        const stepSeconds = secPerBeat / 4; // 16th note in seconds dynamically synced to live BPM

        const beatPosition = current16th / 4;
        const stepBeatEnd = (current16th + 1) / 4;
        const barNumber = Math.floor(beatPosition / 4) + 1;
        const quarter = (Math.floor(beatPosition) % 4) + 1;
        const sixteenth = (current16th % 4) + 1;

        if (current16th % 4 === 0) {
          const isDownbeat = current16th % 16 === 0;
          this.triggerMetronome(isDownbeat, nextStepTime);
        }

        const schedTime = nextStepTime;
        const beatVal = beatPosition;
        const beatTid = window.setTimeout(() => {
          const idx = this.scheduledBeatTimers.indexOf(beatTid);
          if (idx !== -1) this.scheduledBeatTimers.splice(idx, 1);
          if (this.isPlaying && this.playbackSessionId === mySessionId) {
            this.currentBeat = beatVal;
            this.emitBeatTick(beatVal, barNumber, quarter, sixteenth);
          }
        }, Math.max(0, (schedTime - this.ctx.currentTime) * 1000));
        this.scheduledBeatTimers.push(beatTid);

        const tracks = getTracksCallback();

        tracks.forEach((track) => {
          if (evaluateGroupAndTrackMute(track, tracks)) return;
          const trackPitch = (track.fx?.pitchSemitones ?? 0) + ((track.fx?.fineTuneCents ?? 0) / 100);

          // 1. Sequenced Notes across ALL track types (with Chance, Velocity Deviation & FL Slide Notes)
          if (track.notes && track.notes.length > 0) {
            track.notes.forEach((note) => {
              if (note.startBeat >= beatPosition - 1e-5 && note.startBeat < stepBeatEnd - 1e-5) {
                if (note.isSlide) {
                  // Slide notes glide overlapping sustained base notes rather than triggering a new voice
                  const hasBase = track.notes.some(
                    (bn) =>
                      bn.id !== note.id &&
                      !bn.isSlide &&
                      !bn.muted &&
                      bn.startBeat <= note.startBeat + 1e-4 &&
                      bn.startBeat + bn.durationBeats > note.startBeat + 1e-4
                  );
                  if (hasBase) return;
                }
                const trig = resolveNoteEffectiveTrigger(note);
                if (!trig.shouldPlay) return;
                const offsetSec = Math.max(0, (note.startBeat - beatPosition) * secPerBeat);
                const noteOnTime = nextStepTime + offsetSec;
                this.noteOn(note.pitch, trig.velocity, track, noteOnTime);
                const slideTargets = findOverlappingSlideTargets(note, track.notes);
                for (const st of slideTargets) {
                  const slideStart = nextStepTime + Math.max(0, (st.startBeat - beatPosition) * secPerBeat);
                  this.scheduleVoicePitchSlide(
                    track.id,
                    note.pitch,
                    st.targetPitch,
                    slideStart,
                    st.durationBeats * secPerBeat
                  );
                }
                const noteDurSec = Math.max(0.035, secPerBeat * note.durationBeats);
                this.noteOff(note.pitch, track.id, noteOnTime + noteDurSec, track.release);
              }
            });
          }

          // 1b. Ultimate Sequencer real-time polymetric scheduling
          if (track.sequencer?.enabled) {
            const seq = track.sequencer;
            const chain = seq.patternChain.length > 0 ? seq.patternChain : [seq.activePattern];
            const patternSlot = chain[Math.floor(beatPosition / 4) % chain.length] || seq.activePattern;
            const pat = seq.patterns[patternSlot];
            if (pat) {
              const hasSeqSolo = pat.lanes.some((l) => l.solo);
              for (const lane of pat.lanes) {
                if (lane.mute || (hasSeqSolo && !lane.solo)) continue;
                const laneStepBeats = SEQ_CLOCK_STEP_BEATS[lane.clockDivider] || 0.25;
                const startTick = Math.ceil((beatPosition - 1e-5) / laneStepBeats);
                const endTick = Math.floor((stepBeatEnd - 1e-5) / laneStepBeats);
                for (let t = startTick; t <= endTick; t++) {
                  if (t < 0) continue;
                  const stepBeat = t * laneStepBeats;
                  if (stepBeat < beatPosition - 1e-5 || stepBeat >= stepBeatEnd - 1e-5) continue;
                  const cycleIdx = Math.floor(t / Math.max(1, lane.stepCount));
                  const stepIdx = resolveStepIndexForDirection(t, lane.stepCount, lane.direction, t + 11);
                  const step = lane.steps[stepIdx];
                  if (!step || !step.active) continue;
                  if (!evaluateSeqCondition(step.condition, cycleIdx, seq.fillActive)) continue;
                  if (step.probability < 100 && Math.random() * 100 > step.probability) continue;

                  const subEvents = expandStepToTriggerEvents({
                    lane,
                    step,
                    stepSlotIndex: t,
                    stepBeat,
                    stepDurationBeats: laneStepBeats,
                    globalSwingPct: seq.globalSwingPct,
                    lockToScale: seq.lockToScale,
                    scaleRoot: seq.scaleRoot,
                    scaleMode: seq.scaleMode,
                  });
                  for (const ev of subEvents) {
                    const evTime = nextStepTime + Math.max(0, (ev.startBeat - beatPosition) * secPerBeat);
                    const evDur = Math.max(0.03, ev.durationBeats * secPerBeat);
                    if (lane.sourceMode === 'audio_file' && lane.customAudioBufferId) {
                      const buf =
                        this.audioBuffers.get(lane.customAudioBufferId) ||
                        this.ensureSamplerAudioBuffer(lane.customAudioBufferId);
                      if (buf) {
                        const pitchDiff = ev.midiNote - lane.midiNote;
                        const gain = Math.max(0.02, Math.min(1.5, (lane.volume ?? 0.9) * (ev.velocity / 110)));
                        this.playAudioBuffer(
                          lane.customAudioBufferId,
                          track.id,
                          evTime,
                          0,
                          Math.min(Math.max(0.06, buf.duration), Math.max(0.18, evDur * 2)),
                          pitchDiff,
                          gain,
                          0
                        );
                        continue;
                      }
                    }
                    if ((lane.sourceMode === 'drum_pad' || lane.sourceMode === 'slice') && track.drumPads && lane.padIndex !== undefined) {
                      const pad = track.drumPads[lane.padIndex];
                      if (pad) {
                        this.triggerDrumPad({ ...pad, pan: ev.pan }, track.id, evTime, ev.velocity);
                        continue;
                      }
                    }
                    this.noteOn(ev.midiNote, ev.velocity, track, evTime);
                    this.noteOff(ev.midiNote, track.id, evTime + evDur, track.release);
                  }
                }
              }
            }
          }

          // 2. Audio Clips (including looped repetitions when expanded past sourceDurationBeats)
          const clips = getTrackAudioClips(track);
          if (clips.length > 0) {
            clips.forEach((clip) => {
              const effectiveBufferId = this.pitchPreviewBufferMap.get(clip.id) || clip.bufferId;
              if (!effectiveBufferId) return;
              const buffer = this.audioBuffers.get(effectiveBufferId) || this.ensureSamplerAudioBuffer(effectiveBufferId);
              if (!buffer) return;
              const warpRate = computeClipWarpPlaybackRate(clip.sourceBpm ?? clip.detectedBpm, this.bpm, clip.warpToProjectBpm);
              const segs = computeLoopedAudioScheduleSegments({
                clipStartBeat: clip.startBeat || 0,
                clipDurationBeats: clip.durationBeats || 4,
                sourceDurationBeats: clip.sourceDurationBeats,
                loopStartBeat: this.loopStartBeat,
                loopEndBeat: this.loopEndBeat,
                isLooping: this.isLooping && this.loopWrapEnabledForCurrentRun,
                bpm: this.bpm / warpRate,
                bufferDurationSec: buffer.duration,
                trimStart: clip.trimStart ?? 0,
                trimEnd: clip.trimEnd ?? 1,
              });
              for (const seg of segs) {
                const segStart16th = Math.round(seg.startBeat * 4);
                if (current16th !== segStart16th) continue;
                if (seg.isFirstCycle && resumedMidClipIds.has(clip.id)) {
                  resumedMidClipIds.delete(clip.id);
                  continue;
                }
                const warpParams = computeClipPlaybackParams({ clip, projectBpm: this.bpm });
                this.playAudioBuffer(
                  effectiveBufferId,
                  track.id,
                  nextStepTime,
                  seg.offsetSec,
                  seg.playDurationSec,
                  clip.pitchSemitones ?? 0,
                  clip.volume ?? 1,
                  trackPitch,
                  warpRate,
                  Boolean(clip.reverse),
                  warpParams.detuneCents - ((clip.pitchSemitones ?? 0) * 100),
                  summarizeClipFxForDsp(clip.fxChain),
                  {
                    fadeInSec: seg.isFirstCycle ? (clip.fadeInBeats || 0) * secPerBeat : 0,
                    fadeOutSec: seg.isLastCycle ? (clip.fadeOutBeats || 0) * secPerBeat : 0,
                    fadeInCurve: clip.fadeInCurve,
                    fadeOutCurve: clip.fadeOutCurve,
                  },
                  {
                    warpToProjectBpm: clip.warpToProjectBpm,
                    sourceBpm: clip.sourceBpm ?? clip.detectedBpm,
                    warpAlgorithm: clip.warpAlgorithm,
                    fineTuneCents: clip.fineTuneCents,
                  }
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

        if (
          this.isLooping &&
          this.loopWrapEnabledForCurrentRun &&
          current16th >= Math.round(this.loopEndBeat * 4)
        ) {
          current16th = Math.floor(this.loopStartBeat * 4);
          resumedMidClipIds.clear();
        }
      }

      this.timerWorkerId = window.setTimeout(schedule, 18);
    };

    schedule();
  }

  /**
   * Automation Auto-Chase + Universal Knobs Zero-Zipper DSP update
   */
  public applyLiveAutomationAndUniversalKnobs(project: ProjectState, beat: number) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const tc = 0.014;

    if (project.vcaGroups) this.consoleVcaGroups = project.vcaGroups;
    if (project.vcaGroupsSuspended !== undefined) this.consoleVcaSuspended = project.vcaGroupsSuspended;
    if (project.crossfaderPosition !== undefined) this.consoleCrossfaderPos = project.crossfaderPosition;

    // 1. Apply Universal Knobs mapped targets smoothly
    if (project.universalKnobs && project.universalKnobs.length > 0) {
      const overrides = evaluateAllUniversalKnobTargets(project.universalKnobs);
      for (const ov of overrides) {
        if (ov.targetTrackId === 'master') {
          if (ov.paramPath === 'master:volume') {
            this.masterGain?.gain.setTargetAtTime(Math.max(0, Math.min(1.5, ov.value)), now, tc);
          } else if (ov.paramPath === 'master:filterCutoff') {
            this.masterFilter?.frequency.setTargetAtTime(Math.max(40, Math.min(20000, ov.value)), now, tc);
          } else if (ov.paramPath === 'master:crossfader') {
            this.consoleCrossfaderPos = Math.max(-1, Math.min(1, ov.value));
          }
        } else {
          this.applyModulatedTrackParam(ov.targetTrackId, ov.paramPath, ov.value);
        }
      }
    }

    // 2. Auto-Chase active un-bypassed Automation Lanes (Master/Project + Per-Track)
    const allLanes: import('../types/daw').AutomationLane[] = [
      ...(project.automationLanes || []),
      ...project.tracks.flatMap((t) => t.automationLanes || []),
    ];
    for (const lane of allLanes) {
      if (lane.bypassed) continue;
      const normVal = evaluateAutomationAtBeat(lane, beat);
      if (normVal === null) continue;
      const domainVal = denormalizeAutomationValue(lane, normVal);
      if (lane.trackId === 'master') {
        if (lane.paramId === 'master:volume') {
          this.masterGain?.gain.setTargetAtTime(Math.max(0, Math.min(1.5, domainVal)), now, tc);
        } else if (lane.paramId === 'master:filterCutoff') {
          this.masterFilter?.frequency.setTargetAtTime(Math.max(40, Math.min(20000, domainVal)), now, tc);
        } else if (lane.paramId === 'master:crossfader') {
          this.consoleCrossfaderPos = Math.max(-1, Math.min(1, domainVal));
        }
      } else {
        this.applyModulatedTrackParam(lane.trackId, lane.paramId, domainVal);
      }
    }

    // 3. Live Sidechain Ducking (tracks receiving silent FL sidechain triggers)
    this.sidechainSourcesByTarget.forEach((sources, targetId) => {
      const targetNodes = this.trackNodes.get(targetId);
      if (!targetNodes) return;
      if (sources.size === 0) {
        targetNodes.sidechainDuckGain.gain.setTargetAtTime(1, now, 0.025);
        return;
      }
      let keyPeak = 0;
      sources.forEach((srcId) => {
        const p = this.getRawBusPeakLinear(srcId);
        if (p > keyPeak) keyPeak = p;
      });
      const duckAmt = Math.max(0, Math.min(0.82, (keyPeak - 0.06) * 1.4));
      const gainTarget = 1 - duckAmt;
      targetNodes.sidechainDuckGain.gain.setTargetAtTime(
        gainTarget,
        now,
        gainTarget < targetNodes.sidechainDuckGain.gain.value ? 0.004 : 0.045
      );
    });
  }

  public stopPlayback() {
    this.playbackSessionId += 1;
    this.isPlaying = false;
    this.stopReferencePlayback();
    this.clearScheduledTransportTimers();

    try {
      this.workletNode?.port.postMessage({
        type: 'set-transport',
        playing: false,
        bpm: this.bpm,
        beatPos: this.currentBeat,
        loopStart: this.loopStartBeat,
        loopEnd: this.loopEndBeat,
        isLooping: this.isLooping,
      });
      this.workletNode?.port.postMessage({ type: 'all-notes-off' });
    } catch {
      // ignore
    }

    this.stopAllActiveSourcesAndVoices();

    if (this.onPlaybackStateChange) {
      this.onPlaybackStateChange(false);
    }
  }

  /**
   * FL Studio Ctrl+H: Immediately kill all active notes, drum pads, and lingering reverb/delay feedback tails.
   */
  public killLingeringTails() {
    this.stopPlayback();
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    this.activeDrumPadVoices.forEach((v) => {
      try {
        v.gain.gain.cancelScheduledValues(now);
        v.gain.gain.setValueAtTime(v.gain.gain.value, now);
        v.gain.gain.linearRampToValueAtTime(0, now + 0.004);
        v.source.stop(now + 0.006);
      } catch {
        // ignore
      }
    });
    this.activeDrumPadVoices.clear();

    this.trackNodes.forEach((nodes, trackId) => {
      const trk = this.pendingTracks.get(trackId);
      const restoreDelayFb = trk?.fx?.delayFeedback ?? 0.38;
      const restoreDelayMix = trk?.fx?.delayMix ?? 0;
      const restoreRevMix = trk?.fx?.reverbMix ?? 0;

      try {
        nodes.delayFeedback.gain.cancelScheduledValues(now);
        nodes.delayFeedback.gain.setValueAtTime(0, now);
        nodes.delayGain.gain.cancelScheduledValues(now);
        nodes.delayGain.gain.setValueAtTime(0, now);
        nodes.reverbGain.gain.cancelScheduledValues(now);
        nodes.reverbGain.gain.setValueAtTime(0, now);

        // Flush Convolver impulse memory instantaneously then restore cleanly after 60ms silence
        if (this.impulseBuffer) {
          nodes.reverb.buffer = null;
          window.setTimeout(() => {
            if (!this.ctx || !this.impulseBuffer) return;
            nodes.reverb.buffer = this.impulseBuffer;
            const tNow = this.ctx.currentTime;
            nodes.delayFeedback.gain.setTargetAtTime(restoreDelayFb, tNow, 0.015);
            nodes.delayGain.gain.setTargetAtTime(restoreDelayMix, tNow, 0.015);
            nodes.reverbGain.gain.setTargetAtTime(restoreRevMix, tNow, 0.015);
          }, 65);
        }
      } catch {
        // ignore
      }
    });
  }

  public pausePlayback() {
    const exactBeat = this.isPlaying ? this.getExactContinuousBeat() : this.currentBeat;
    this.currentBeat = exactBeat;
    this.stopPlayback();
    this.emitBeatTick(
      exactBeat,
      Math.floor(exactBeat / 4) + 1,
      (Math.floor(exactBeat) % 4) + 1,
      (Math.floor(exactBeat * 4) % 4) + 1
    );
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

      // Render Audio Clips (including looped repetitions when expanded past sourceDurationBeats)
      const clips = getTrackAudioClips(track);
      clips.forEach((clip) => {
        if (!clip.bufferId || !this.audioBuffers.has(clip.bufferId)) return;
        const buf = this.audioBuffers.get(clip.bufferId)!;
        const warpRate = computeClipWarpPlaybackRate(clip.sourceBpm ?? clip.detectedBpm, project.bpm, clip.warpToProjectBpm);
        const segs = computeLoopedAudioScheduleSegments({
          clipStartBeat: clip.startBeat || 0,
          clipDurationBeats: clip.durationBeats || 4,
          sourceDurationBeats: clip.sourceDurationBeats,
          loopStartBeat: 0,
          loopEndBeat: project.bpm * 1000,
          isLooping: false,
          bpm: project.bpm / warpRate,
          bufferDurationSec: buf.duration,
          trimStart: clip.trimStart ?? 0,
          trimEnd: clip.trimEnd ?? 1,
        });

        for (const seg of segs) {
          const startSec = seg.startBeat * (60 / project.bpm);
          if (startSec >= totalDurationSeconds) continue;
          const playDur = seg.playDurationSec;
          const trimStartSec = seg.offsetSec;

          const source = offlineCtx.createBufferSource();
          source.buffer = buf;
          const semitones = (clip.pitchSemitones ?? 0) + (track.fx.pitchSemitones ?? 0);
          const totalRate = Math.pow(2, semitones / 12) * warpRate;
          if (Math.abs(totalRate - 1) > 1e-4) {
            source.playbackRate.setValueAtTime(totalRate, startSec);
          }
          const clipGain = offlineCtx.createGain();
          const peakClipVol = Math.max(0, Math.min(1.5, clip.volume ?? 1));
          const secPerBeat = 60 / Math.max(20, project.bpm || 128);
          const realPlay = playDur / Math.max(0.05, totalRate);
          const reqIn = seg.isFirstCycle ? Math.max(0.0035, (clip.fadeInBeats || 0) * secPerBeat) : 0.002;
          const reqOut = seg.isLastCycle ? Math.max(0.0035, (clip.fadeOutBeats || 0) * secPerBeat) : 0.002;
          const maxTotalOfflineFade = Math.max(0.002, realPlay - 0.002);
          let fIn = reqIn;
          let fOut = reqOut;
          if (fIn + fOut > maxTotalOfflineFade) {
            const ratio = maxTotalOfflineFade / Math.max(1e-6, fIn + fOut);
            fIn *= ratio;
            fOut *= ratio;
          }
          fIn = Math.max(0.001, fIn);
          fOut = Math.max(0.001, fOut);
          const fInEnd = startSec + fIn;
          const fOutStart = Math.max(fInEnd + 0.0005, startSec + realPlay - fOut);
          const fOutDur = Math.max(0.001, startSec + realPlay - fOutStart);
          clipGain.gain.setValueAtTime(0, startSec);
          clipGain.gain.setValueCurveAtTime(
            buildWebAudioFadeCurve(48, 'in', clip.fadeInCurve || 'scurve', peakClipVol),
            startSec,
            fIn
          );
          clipGain.gain.setValueAtTime(peakClipVol, fInEnd + 0.0001);
          clipGain.gain.setValueAtTime(peakClipVol, fOutStart);
          clipGain.gain.setValueCurveAtTime(
            buildWebAudioFadeCurve(48, 'out', clip.fadeOutCurve || 'scurve', peakClipVol),
            fOutStart,
            fOutDur
          );
          source.connect(clipGain);
          clipGain.connect(filter);
          source.start(startSec, trimStartSec, playDur);
        }
      });

      // Render Sequenced Notes
      if (track.notes && track.notes.length > 0) {
        if (track.instrumentType === 'drums') {
          const pads = track.drumPads || [];
          track.notes.forEach((note) => {
            const padIdx = Math.max(0, Math.min(35, note.pitch - 36));
            const pad = pads[padIdx];
            const noteStartSec = note.startBeat * (60 / project.bpm);
            if (noteStartSec >= totalDurationSeconds) return;
            if (pad) {
              const pBuf = this.resolveOfflineAudioBuffer(offlineCtx, pad.bufferId, pad, pad.reverse);
              if (pBuf) {
                const src = offlineCtx.createBufferSource();
                src.buffer = pBuf;
                if (pad.bufferId && pad.pitchSemitones) {
                  src.playbackRate.setValueAtTime(Math.pow(2, pad.pitchSemitones / 12), noteStartSec);
                }
                const velMul = Math.max(1, Math.min(127, note.velocity ?? 100)) / 127;
                const g = offlineCtx.createGain();
                g.gain.setValueAtTime((pad.volume ?? 1) * velMul, noteStartSec);
                src.connect(g);
                g.connect(filter);
                const sOff = (pad.trimStart || 0) * pBuf.duration;
                const eOff = (pad.trimEnd || 1) * pBuf.duration;
                src.start(noteStartSec, sOff, Math.max(0.01, eOff - sOff));
                return;
              }
            }
          });
        } else if (track.sampleBufferId && (this.audioBuffers.has(track.sampleBufferId) || track.sampleReverse)) {
          const sampleBuf =
            this.resolveOfflineAudioBuffer(offlineCtx, track.sampleBufferId, undefined, track.sampleReverse) ||
            this.audioBuffers.get(track.sampleBufferId);
          if (sampleBuf) {
            const tStart = Math.max(0, Math.min(0.999, track.sampleTrimStart ?? 0));
            const tEnd = Math.max(tStart + 0.001, Math.min(1, track.sampleTrimEnd ?? 1));
            const offSec = tStart * sampleBuf.duration;
            const sliceSec = Math.max(0.015, (tEnd - tStart) * sampleBuf.duration);
            track.notes.forEach((note) => {
              const noteStartSec = note.startBeat * (60 / project.bpm);
              if (noteStartSec >= totalDurationSeconds) return;

              const source = offlineCtx.createBufferSource();
              source.buffer = sampleBuf;
              const pitchRatio = Math.pow(
                2,
                (note.pitch - 60 + (track.samplePitchSemitones ?? 0) + (track.fx?.pitchSemitones ?? 0)) / 12
              );
              source.playbackRate.setValueAtTime(pitchRatio, noteStartSec);

              const noteGain = offlineCtx.createGain();
              const peak = (note.velocity / 127) * 0.7;
              noteGain.gain.setValueAtTime(peak, noteStartSec);

              source.connect(noteGain);
              noteGain.connect(filter);
              source.start(noteStartSec, offSec, sliceSec);
            });
          }
        } else {
          const set1OfflineProfile = resolveSet1VoicingProfile({
            keyInstrumentId: track.keyInstrumentId,
            soundfontInstrumentId: track.soundfontInstrumentId,
            gmBank: track.gmBank,
            gmProgram: track.gmProgram,
          });
          track.notes.forEach((note) => {
            if (note.isSlide) return;
            const trig = resolveNoteEffectiveTrigger(note);
            if (!trig.shouldPlay) return;
            const noteStartSec = note.startBeat * (60 / project.bpm);
            const noteDurSec = Math.max(0.05, note.durationBeats * (60 / project.bpm));
            if (noteStartSec >= totalDurationSeconds) return;

            if (set1OfflineProfile) {
              const effPitch = note.pitch + (track.fx?.pitchSemitones ?? 0);
              SoundfontManager.getInstance().playSet1Voice(
                offlineCtx,
                filter,
                set1OfflineProfile,
                effPitch,
                trig.velocity,
                noteDurSec,
                noteStartSec,
                { cutoffOverrideHz: track.fx?.filterCutoff }
              );
              return;
            }

            const freq = 440 * Math.pow(2, (note.pitch - 69) / 12);
            const osc = offlineCtx.createOscillator();
            osc.type = track.waveform || 'triangle';
            osc.frequency.setValueAtTime(freq, noteStartSec);
            const slides = findOverlappingSlideTargets(note, track.notes);
            for (const st of slides) {
              const sStart = st.startBeat * (60 / project.bpm);
              const sEnd = sStart + Math.max(0.02, st.durationBeats * (60 / project.bpm));
              const tFreq = Math.max(16, 440 * Math.pow(2, (st.targetPitch - 69) / 12));
              osc.frequency.setValueAtTime(freq, sStart);
              osc.frequency.exponentialRampToValueAtTime(tFreq, sEnd);
            }

            const noteGain = offlineCtx.createGain();
            const peak = (trig.velocity / 127) * 0.4;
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

  private resolveDrumPadForPitch(pads: DrumPad[], pitch: number): { pad?: DrumPad; padIdx: number } {
    if (!pads || pads.length === 0) {
      return { pad: undefined, padIdx: Math.max(0, Math.min(35, pitch - 36)) };
    }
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
    if (!pad) {
      pad = pads[Math.abs(Math.round(pitch)) % pads.length];
    }
    const resolvedIdx = Math.max(0, pads.indexOf(pad));
    return { pad, padIdx: resolvedIdx };
  }

  private scheduleOfflineAetherWaveNote(
    offlineCtx: OfflineAudioContext,
    dest: AudioNode,
    track: Track,
    pitch: number,
    velocity: number,
    noteDurSec: number,
    relStartSec: number,
    totalDurationSec: number
  ) {
    const aether = track.instrumentSettings?.aetherWave;
    const osc1State = aether?.oscs?.[0];
    const osc2State = aether?.oscs?.[1];
    const f1 = aether?.filters?.[0];
    const env1 = aether?.envelopes?.[0];

    const wtPos1 = osc1State?.position ?? 38;
    const wave1: OscillatorType = wtPos1 < 25 ? 'sine' : wtPos1 < 50 ? 'triangle' : wtPos1 < 75 ? 'sawtooth' : 'square';
    const semi1 = osc1State?.semitone ?? 0;
    const freq1 = 440 * Math.pow(2, (pitch + semi1 + (track.fx?.pitchSemitones ?? 0) - 69) / 12);

    const osc1 = offlineCtx.createOscillator();
    osc1.type = wave1;
    osc1.frequency.setValueAtTime(freq1, relStartSec);

    const voiceFilter = offlineCtx.createBiquadFilter();
    const cutoffHz = f1?.cutoffHz ?? track.fx?.filterCutoff ?? 3200;
    const resVal = Math.max(1, ((f1?.resonance ?? 34) / 100) * 12);
    voiceFilter.type = f1?.model?.includes('High') ? 'highpass' : f1?.model?.includes('Band') ? 'bandpass' : 'lowpass';
    voiceFilter.frequency.setValueAtTime(cutoffHz, relStartSec);
    voiceFilter.Q.setValueAtTime(resVal, relStartSec);

    const voiceGain = offlineCtx.createGain();
    const peakGain = Math.max(0.01, (velocity / 127) * 0.48);
    const atk = Math.max(0.003, env1?.attackSec ?? 0.015);
    const dec = Math.max(0.01, env1?.decaySec ?? 0.35);
    const sus = Math.max(0.08, Math.min(1.0, (env1?.sustainPct ?? 72) / 100));
    const rel = Math.max(0.03, Math.min(0.45, env1?.releaseSec ?? track.release ?? 0.22));
    const sustainEnd = Math.max(relStartSec + atk, relStartSec + noteDurSec);
    const stopAt = Math.min(totalDurationSec, sustainEnd + rel);

    voiceGain.gain.setValueAtTime(0.0001, relStartSec);
    voiceGain.gain.linearRampToValueAtTime(peakGain, relStartSec + atk);
    voiceGain.gain.linearRampToValueAtTime(Math.max(0.0002, peakGain * sus), Math.min(sustainEnd, relStartSec + atk + dec));
    voiceGain.gain.setValueAtTime(Math.max(0.0002, peakGain * sus), sustainEnd);
    voiceGain.gain.exponentialRampToValueAtTime(0.0001, stopAt);

    osc1.connect(voiceFilter);
    osc1.start(relStartSec);
    osc1.stop(stopAt + 0.01);

    if (osc2State && osc2State.enabled) {
      const osc2 = offlineCtx.createOscillator();
      const wtPos2 = osc2State.position ?? 64;
      osc2.type = wtPos2 < 25 ? 'sine' : wtPos2 < 55 ? 'sawtooth' : 'square';
      const semi2 = osc2State.semitone ?? 12;
      const detuneCents = (osc2State.unisonDetune ?? 25) * 0.5;
      const freq2 = 440 * Math.pow(2, (pitch + semi2 + (track.fx?.pitchSemitones ?? 0) - 69) / 12);
      osc2.frequency.setValueAtTime(freq2 * Math.pow(2, detuneCents / 1200), relStartSec);
      const osc2Gain = offlineCtx.createGain();
      osc2Gain.gain.setValueAtTime(((osc2State.level ?? 68) / 100) * 0.45, relStartSec);
      osc2.connect(osc2Gain);
      osc2Gain.connect(voiceFilter);
      osc2.start(relStartSec);
      osc2.stop(stopAt + 0.01);
    }

    voiceFilter.connect(voiceGain);
    voiceGain.connect(dest);
  }

  private scheduleOfflineAudioClip(
    offlineCtx: OfflineAudioContext,
    dest: AudioNode,
    aClip: AudioClipData,
    track: Track,
    clipOriginBeat: number,
    bpm: number,
    totalDurationSec: number
  ) {
    const effectiveBufferId = this.pitchPreviewBufferMap.get(aClip.id) || aClip.bufferId;
    if (!effectiveBufferId) return;
    const rawBuf =
      this.resolveOfflineAudioBuffer(offlineCtx, effectiveBufferId, undefined, Boolean(aClip.reverse)) ||
      this.ensureSamplerAudioBuffer(effectiveBufferId);
    if (!rawBuf) return;

    const clipFxSummary = summarizeClipFxForDsp(aClip.fxChain);
    const buf =
      clipFxSummary?.graillonConfig?.enabled
        ? this.getOrProcessGraillonBuffer(
            rawBuf,
            `${effectiveBufferId}${aClip.reverse ? '_rev' : ''}`,
            clipFxSummary.graillonConfig
          )
        : rawBuf;

    const safeBpm = Math.max(20, bpm || 120);
    const secPerBeat = 60 / safeBpm;
    const warpRate = computeClipWarpPlaybackRate(
      aClip.sourceBpm ?? aClip.detectedBpm,
      safeBpm,
      aClip.warpToProjectBpm
    );
    const warpParams = computeClipPlaybackParams({ clip: aClip, projectBpm: safeBpm });
    const detuneCents = warpParams.detuneCents - (aClip.pitchSemitones ?? 0) * 100;
    const semitones = (aClip.pitchSemitones ?? 0) + (track.fx?.pitchSemitones ?? 0);
    const totalRate = Math.pow(2, semitones / 12) * warpRate;

    const segs = computeLoopedAudioScheduleSegments({
      clipStartBeat: aClip.startBeat || 0,
      clipDurationBeats: Math.max(0.05, aClip.durationBeats || 4),
      sourceDurationBeats: aClip.sourceDurationBeats,
      loopStartBeat: 0,
      loopEndBeat: safeBpm * 1000,
      isLooping: false,
      bpm: safeBpm / warpRate,
      bufferDurationSec: buf.duration,
      trimStart: aClip.trimStart ?? 0,
      trimEnd: aClip.trimEnd ?? 1,
    });

    for (const seg of segs) {
      const startSec = Math.max(0, (seg.startBeat - clipOriginBeat) * secPerBeat);
      if (startSec >= totalDurationSec) continue;
      const maxBufPlay = Math.max(0.01, buf.duration - seg.offsetSec);
      const playDur = Math.min(seg.playDurationSec, maxBufPlay);
      const realPlay = playDur / Math.max(0.05, totalRate);
      if (realPlay <= 0.005) continue;

      const src = offlineCtx.createBufferSource();
      src.buffer = buf;
      if (Math.abs(totalRate - 1) > 1e-4) {
        src.playbackRate.setValueAtTime(totalRate, startSec);
      }
      if (Math.abs(detuneCents) > 0.5) {
        src.detune.setValueAtTime(Math.max(-2400, Math.min(2400, detuneCents)), startSec);
      }

      const fxGainMul = clipFxSummary ? Math.max(0.15, Math.min(2.5, clipFxSummary.gainMul)) : 1;
      const peakClipVol = Math.max(0, Math.min(1.5, (aClip.volume ?? 1) * fxGainMul));
      const reqIn = seg.isFirstCycle ? Math.max(0.0035, (aClip.fadeInBeats || 0) * secPerBeat) : 0.002;
      const reqOut = seg.isLastCycle ? Math.max(0.0035, (aClip.fadeOutBeats || 0) * secPerBeat) : 0.002;
      const maxTotalFade = Math.max(0.002, realPlay - 0.002);
      let fIn = reqIn;
      let fOut = reqOut;
      if (fIn + fOut > maxTotalFade) {
        const ratio = maxTotalFade / Math.max(1e-6, fIn + fOut);
        fIn *= ratio;
        fOut *= ratio;
      }
      fIn = Math.max(0.001, fIn);
      fOut = Math.max(0.001, fOut);
      const fInEnd = startSec + fIn;
      const fOutStart = Math.max(fInEnd + 0.0005, startSec + realPlay - fOut);
      const fOutDur = Math.max(0.001, startSec + realPlay - fOutStart);

      const clipGain = offlineCtx.createGain();
      clipGain.gain.setValueAtTime(0, startSec);
      clipGain.gain.setValueCurveAtTime(
        buildWebAudioFadeCurve(48, 'in', aClip.fadeInCurve || 'scurve', peakClipVol),
        startSec,
        fIn
      );
      clipGain.gain.setValueAtTime(peakClipVol, fInEnd + 0.0001);
      clipGain.gain.setValueAtTime(peakClipVol, fOutStart);
      clipGain.gain.setValueCurveAtTime(
        buildWebAudioFadeCurve(48, 'out', aClip.fadeOutCurve || 'scurve', peakClipVol),
        fOutStart,
        fOutDur
      );

      src.connect(clipGain);
      let tailNode: AudioNode = clipGain;

      if (clipFxSummary) {
        if (clipFxSummary.highpassHz > 25) {
          const hp = offlineCtx.createBiquadFilter();
          hp.type = 'highpass';
          hp.frequency.setValueAtTime(Math.max(20, Math.min(12000, clipFxSummary.highpassHz)), startSec);
          tailNode.connect(hp);
          tailNode = hp;
        }
        if (Math.abs(clipFxSummary.lowShelfDb) > 0.2) {
          const ls = offlineCtx.createBiquadFilter();
          ls.type = 'lowshelf';
          ls.frequency.setValueAtTime(140, startSec);
          ls.gain.setValueAtTime(Math.max(-18, Math.min(18, clipFxSummary.lowShelfDb)), startSec);
          tailNode.connect(ls);
          tailNode = ls;
        }
        if (Math.abs(clipFxSummary.highShelfDb) > 0.2) {
          const hs = offlineCtx.createBiquadFilter();
          hs.type = 'highshelf';
          hs.frequency.setValueAtTime(4200, startSec);
          hs.gain.setValueAtTime(Math.max(-18, Math.min(18, clipFxSummary.highShelfDb)), startSec);
          tailNode.connect(hs);
          tailNode = hs;
        }
        if (clipFxSummary.cutoffHz < 19500) {
          const lp = offlineCtx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.setValueAtTime(Math.max(60, Math.min(20000, clipFxSummary.cutoffHz)), startSec);
          tailNode.connect(lp);
          tailNode = lp;
        }
        if (clipFxSummary.driveAmount > 0.02) {
          const shaper = offlineCtx.createWaveShaper();
          shaper.curve = buildSoftClipperCurve({
            knee: 'soft_analog',
            thresholdDb: -4,
            driveDb: clipFxSummary.driveAmount * 14,
            harmonicsPct: 45,
          }) as Float32Array<ArrayBuffer>;
          tailNode.connect(shaper);
          tailNode = shaper;
        }
      }

      tailNode.connect(dest);
      src.start(startSec, seg.offsetSec, playDur);
    }
  }

  private normalizeRenderedBufferInPlace(renderedBuffer: AudioBuffer, isSynthesized: boolean) {
    const channels: Float32Array[] = [];
    for (let c = 0; c < renderedBuffer.numberOfChannels; c++) {
      channels.push(renderedBuffer.getChannelData(c));
    }
    const normGain = computeRenderNormalizationGain(channels, { isSynthesized });
    applyGainToChannelsInPlace(channels, normGain);
  }

  /**
   * Render a single selected MIDI, Drum Rack, Simpler, or Audio clip offline into a real
   * stereo PCM AudioBuffer stored immediately for in-place replacement on the timeline.
   */
  public async renderClipInPlaceToBuffer(
    track: Track,
    clipInfo: {
      clipKind: 'audio' | 'midi';
      startBeat: number;
      durationBeats: number;
      audioClip?: AudioClipData;
    },
    bpm: number,
    allowSynthesizeAll: boolean = true
  ): Promise<{ bufferId: string; buffer: AudioBuffer; peaks: number[]; durationSeconds: number } | null> {
    await this.initContext();
    const safeBpm = Math.max(20, bpm || 120);
    const secPerBeat = 60 / safeBpm;
    const clipStartBeat = Math.max(0, clipInfo.startBeat);
    const clipEndBeat = clipStartBeat + Math.max(0.05, clipInfo.durationBeats);
    const totalDurationSec = Math.max(0.05, (clipEndBeat - clipStartBeat) * secPerBeat);
    const sampleRate = this.ctx?.sampleRate || 44100;
    const totalSamples = Math.max(256, Math.ceil(totalDurationSec * sampleRate));

    const offlineCtx = new OfflineAudioContext(2, totalSamples, sampleRate);

    // Offline track FX chain (unity track gain/pan so track fader stays non-destructive)
    const filter = offlineCtx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(track.fx?.filterCutoff || 16000, 0);
    filter.Q.setValueAtTime(track.fx?.resonance ?? 1, 0);

    const outBus = offlineCtx.createGain();
    outBus.gain.setValueAtTime(1.0, 0);
    filter.connect(outBus);

    // Optional delay FX
    const delayMix = track.fx?.delayMix ?? 0;
    if (delayMix > 0.01) {
      const delay = offlineCtx.createDelay(2.0);
      delay.delayTime.setValueAtTime(track.fx?.delayTime || 0.28, 0);
      const fb = offlineCtx.createGain();
      fb.gain.setValueAtTime(0.35, 0);
      const dGain = offlineCtx.createGain();
      dGain.gain.setValueAtTime(delayMix, 0);
      filter.connect(delay);
      delay.connect(fb);
      fb.connect(delay);
      delay.connect(dGain);
      dGain.connect(outBus);
    }

    // Optional reverb FX (generate impulse directly on offlineCtx so sampleRate always matches)
    const reverbMix = track.fx?.reverbMix ?? 0;
    if (reverbMix > 0.01) {
      const convolver = offlineCtx.createConvolver();
      convolver.buffer = this.createReverbImpulseBuffer(offlineCtx);
      const rGain = offlineCtx.createGain();
      rGain.gain.setValueAtTime(reverbMix * 0.7, 0);
      filter.connect(convolver);
      convolver.connect(rGain);
      rGain.connect(outBus);
    }

    outBus.connect(offlineCtx.destination);

    // Offline noise buffer for fallback drum synthesis
    const offlineNoiseBuf = offlineCtx.createBuffer(1, sampleRate * 2, sampleRate);
    const noiseData = offlineNoiseBuf.getChannelData(0);
    for (let i = 0; i < noiseData.length; i++) {
      noiseData[i] = this.createNoiseSample(i + 77);
    }

    if (clipInfo.clipKind === 'audio' && clipInfo.audioClip) {
      this.scheduleOfflineAudioClip(
        offlineCtx,
        filter,
        clipInfo.audioClip,
        track,
        clipStartBeat,
        safeBpm,
        totalDurationSec
      );
    } else {
      const clipNotes = (track.notes || []).filter(
        (n) => n.startBeat + n.durationBeats > clipStartBeat + 1e-4 && n.startBeat < clipEndBeat - 1e-4
      );

      if (track.instrumentType === 'drums') {
        const pads = track.drumPads || [];
        const resolvedPadBufs = new Map<number, AudioBuffer>();
        clipNotes.forEach((note) => {
          const { pad, padIdx } = this.resolveDrumPadForPitch(pads, note.pitch);
          const relStart = Math.max(0, note.startBeat - clipStartBeat) * secPerBeat;
          if (relStart >= totalDurationSec) return;
          const velMul = Math.max(1, Math.min(127, note.velocity ?? 100)) / 127;

          if (pad) {
            let pBuf = resolvedPadBufs.get(padIdx);
            if (!pBuf) {
              pBuf = this.resolveOfflineAudioBuffer(offlineCtx, pad.bufferId, pad, pad.reverse);
              if (pBuf) resolvedPadBufs.set(padIdx, pBuf);
            }
            if (pBuf) {
              const src = offlineCtx.createBufferSource();
              src.buffer = pBuf;
              if (pad.bufferId && pad.pitchSemitones) {
                src.playbackRate.setValueAtTime(Math.pow(2, pad.pitchSemitones / 12), relStart);
              }
              const g = offlineCtx.createGain();
              g.gain.setValueAtTime((pad.volume ?? 1) * velMul, relStart);
              const pan = offlineCtx.createStereoPanner();
              pan.pan.setValueAtTime(pad.pan || 0, relStart);
              src.connect(g);
              g.connect(pan);
              pan.connect(filter);
              const sOff = (pad.trimStart || 0) * pBuf.duration;
              const eOff = (pad.trimEnd || 1) * pBuf.duration;
              src.start(relStart, sOff, Math.max(0.01, eOff - sOff));
              return;
            }
          }

          // Synthesized offline Drum Pad fallback when no pad buffer exists
          const sType = pad?.soundType || (padIdx === 0 ? 'kick' : padIdx === 1 ? 'snare' : 'hihat');
          const pitchMul = Math.pow(2, (pad?.pitchSemitones || 0) / 12);
          const vol = Math.max(0.01, Math.min(1.5, (pad?.volume ?? 1) * velMul));

          if (sType === 'kick' || sType === 'bass808') {
            const osc = offlineCtx.createOscillator();
            const g = offlineCtx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime((sType === 'kick' ? 145 : 75) * pitchMul, relStart);
            osc.frequency.exponentialRampToValueAtTime(40 * pitchMul, relStart + 0.12);
            const dur = sType === 'kick' ? 0.36 : 0.7;
            g.gain.setValueAtTime(0.88 * vol, relStart);
            g.gain.exponentialRampToValueAtTime(0.001, relStart + dur);
            osc.connect(g);
            g.connect(filter);
            osc.start(relStart);
            osc.stop(Math.min(totalDurationSec, relStart + dur + 0.02));
          } else if (sType === 'snare') {
            const osc = offlineCtx.createOscillator();
            const og = offlineCtx.createGain();
            osc.frequency.setValueAtTime(190 * pitchMul, relStart);
            osc.frequency.exponentialRampToValueAtTime(100 * pitchMul, relStart + 0.07);
            og.gain.setValueAtTime(0.5 * vol, relStart);
            og.gain.exponentialRampToValueAtTime(0.001, relStart + 0.12);
            osc.connect(og);
            og.connect(filter);
            osc.start(relStart);
            osc.stop(Math.min(totalDurationSec, relStart + 0.14));

            const nSrc = offlineCtx.createBufferSource();
            nSrc.buffer = offlineNoiseBuf;
            const hp = offlineCtx.createBiquadFilter();
            hp.type = 'highpass';
            hp.frequency.setValueAtTime(1200 * pitchMul, relStart);
            const ng = offlineCtx.createGain();
            ng.gain.setValueAtTime(0.65 * vol, relStart);
            ng.gain.exponentialRampToValueAtTime(0.001, relStart + 0.22);
            nSrc.connect(hp);
            hp.connect(ng);
            ng.connect(filter);
            nSrc.start(relStart);
            nSrc.stop(Math.min(totalDurationSec, relStart + 0.24));
          } else if (sType === 'tom') {
            const osc = offlineCtx.createOscillator();
            const g = offlineCtx.createGain();
            osc.frequency.setValueAtTime(160 * pitchMul, relStart);
            osc.frequency.exponentialRampToValueAtTime(70 * pitchMul, relStart + 0.2);
            g.gain.setValueAtTime(0.65 * vol, relStart);
            g.gain.exponentialRampToValueAtTime(0.001, relStart + 0.25);
            osc.connect(g);
            g.connect(filter);
            osc.start(relStart);
            osc.stop(Math.min(totalDurationSec, relStart + 0.28));
          } else {
            const nSrc = offlineCtx.createBufferSource();
            nSrc.buffer = offlineNoiseBuf;
            const bp = offlineCtx.createBiquadFilter();
            bp.type = sType === 'hihat' ? 'highpass' : 'bandpass';
            bp.frequency.setValueAtTime((sType === 'hihat' ? 8500 : sType === 'clap' ? 1100 : 6500) * pitchMul, relStart);
            const dur = sType === 'crash' ? 0.85 : sType === 'openhat' ? 0.35 : sType === 'clap' ? 0.22 : 0.08;
            const g = offlineCtx.createGain();
            g.gain.setValueAtTime(0.6 * vol, relStart);
            g.gain.exponentialRampToValueAtTime(0.001, relStart + dur);
            nSrc.connect(bp);
            bp.connect(g);
            g.connect(filter);
            nSrc.start(relStart);
            nSrc.stop(Math.min(totalDurationSec, relStart + dur + 0.03));
          }
        });
      } else if (track.instrumentType === 'sampler') {
        const bufId = track.sampleBufferId || 'default_sampler';
        const sBuf = this.resolveOfflineAudioBuffer(offlineCtx, bufId, undefined, track.sampleReverse);
        if (sBuf) {
          const tStart = Math.max(0, Math.min(0.99, track.sampleTrimStart ?? 0));
          const tEnd = Math.max(tStart + 0.005, Math.min(1, track.sampleTrimEnd ?? 1));
          const offSec = tStart * sBuf.duration;
          const sliceSec = Math.max(0.015, (tEnd - tStart) * sBuf.duration);

          clipNotes.forEach((note) => {
            const clippedStart = Math.max(clipStartBeat, note.startBeat);
            const clippedEnd = Math.min(clipEndBeat, note.startBeat + note.durationBeats);
            const relStart = (clippedStart - clipStartBeat) * secPerBeat;
            const noteDur = Math.max(0.03, (clippedEnd - clippedStart) * secPerBeat);
            const pitchRatio = Math.pow(
              2,
              (note.pitch - 60 + (track.samplePitchSemitones ?? 0) + (track.fx?.pitchSemitones ?? 0)) / 12
            );
            const maxPlaySec = sliceSec / Math.max(0.05, pitchRatio);
            const playSec = Math.min(noteDur + 0.08, maxPlaySec);

            const src = offlineCtx.createBufferSource();
            src.buffer = sBuf;
            src.playbackRate.setValueAtTime(pitchRatio, relStart);

            const g = offlineCtx.createGain();
            const peak = ((note.velocity ?? 100) / 127) * 0.85;
            const atk = Math.max(0.003, Math.min(0.08, track.attack ?? 0.01));
            g.gain.setValueAtTime(0.0001, relStart);
            g.gain.linearRampToValueAtTime(peak, relStart + atk);
            const fadeAt = Math.max(relStart + atk, relStart + playSec - 0.02);
            g.gain.setValueAtTime(peak, fadeAt);
            g.gain.linearRampToValueAtTime(0.0001, relStart + playSec);

            src.connect(g);
            g.connect(filter);
            src.start(relStart, offSec, sliceSec);
            src.stop(Math.min(totalDurationSec, relStart + playSec + 0.01));
          });
        }
      } else if (
        isAbleReelProInstrumentId(track.keyInstrumentId) ||
        (!allowSynthesizeAll &&
          (isSynthInstrumentId(track.keyInstrumentId) ||
            isOrchestraInstrumentId(track.keyInstrumentId) ||
            isDrumVocalInstrumentId(track.keyInstrumentId) ||
            isAetherWaveInstrumentId(track.keyInstrumentId)))
      ) {
        // Silent for AbleReel Pro (UI-only) or when caller explicitly requests allowSynthesizeAll = false
      } else if (isAetherWaveInstrumentId(track.keyInstrumentId)) {
        clipNotes.forEach((note) => {
          const clippedStart = Math.max(clipStartBeat, note.startBeat);
          const clippedEnd = Math.min(clipEndBeat, note.startBeat + note.durationBeats);
          const relStart = (clippedStart - clipStartBeat) * secPerBeat;
          const noteDur = Math.max(0.04, (clippedEnd - clippedStart) * secPerBeat);
          this.scheduleOfflineAetherWaveNote(
            offlineCtx,
            filter,
            track,
            note.pitch,
            note.velocity ?? 100,
            noteDur,
            relStart,
            totalDurationSec
          );
        });
      } else {
        // Polyphonic synthesizer / Set 1 Pianos & Keys / Rhodes / Pluck / Lead / Bass / Pad offline render
        const set1OfflineProfile = resolveSet1VoicingProfile({
          keyInstrumentId: track.keyInstrumentId,
          soundfontInstrumentId: track.soundfontInstrumentId,
          gmBank: track.gmBank,
          gmProgram: track.gmProgram,
        });
        clipNotes.forEach((note) => {
          const clippedStart = Math.max(clipStartBeat, note.startBeat);
          const clippedEnd = Math.min(clipEndBeat, note.startBeat + note.durationBeats);
          const relStart = (clippedStart - clipStartBeat) * secPerBeat;
          const noteDur = Math.max(0.04, (clippedEnd - clippedStart) * secPerBeat);
          const effPitch = note.pitch + (track.fx?.pitchSemitones ?? 0);

          if (set1OfflineProfile) {
            SoundfontManager.getInstance().playSet1Voice(
              offlineCtx,
              filter,
              set1OfflineProfile,
              effPitch,
              note.velocity ?? 100,
              noteDur,
              relStart,
              { cutoffOverrideHz: track.fx?.filterCutoff }
            );
            return;
          }

          const freq = 440 * Math.pow(2, (effPitch - 69) / 12);
          const osc = offlineCtx.createOscillator();
          const osc2 = offlineCtx.createOscillator();
          const osc2Gain = offlineCtx.createGain();
          const g = offlineCtx.createGain();

          if (track.instrumentType === 'piano') {
            osc.type = 'triangle';
            osc2.type = 'sine';
            osc2.frequency.setValueAtTime(freq * 2, relStart);
            osc2Gain.gain.setValueAtTime(0.22, relStart);
          } else if (track.instrumentType === 'rhodes') {
            osc.type = 'sine';
            osc2.type = 'sine';
            osc2.frequency.setValueAtTime(freq * 3, relStart);
            osc2Gain.gain.setValueAtTime(0.16, relStart);
          } else if (track.instrumentType === 'harpsichord') {
            osc.type = 'sawtooth';
            osc2.type = 'square';
            osc2.frequency.setValueAtTime(freq * 2, relStart);
            osc2Gain.gain.setValueAtTime(0.24, relStart);
          } else if (track.instrumentType === 'organ') {
            osc.type = 'sine';
            osc2.type = 'triangle';
            osc2.frequency.setValueAtTime(freq * 2, relStart);
            osc2Gain.gain.setValueAtTime(0.35, relStart);
          } else {
            osc.type = track.waveform || 'sawtooth';
            osc2.type = track.waveform || 'sawtooth';
            osc2.frequency.setValueAtTime(freq * 1.004, relStart);
            osc2Gain.gain.setValueAtTime(0.28, relStart);
          }

          osc.frequency.setValueAtTime(freq, relStart);

          const peak = ((note.velocity ?? 100) / 127) * 0.48;
          const atk = Math.max(0.004, Math.min(0.25, track.attack ?? 0.015));
          const rel = Math.max(0.03, Math.min(0.4, track.release ?? 0.2));
          const sustainEnd = Math.max(relStart + atk, relStart + noteDur);
          const stopAt = Math.min(totalDurationSec, sustainEnd + rel);

          g.gain.setValueAtTime(0.0001, relStart);
          g.gain.linearRampToValueAtTime(peak, relStart + atk);
          g.gain.setValueAtTime(peak * (track.sustain ?? 0.72), sustainEnd);
          g.gain.exponentialRampToValueAtTime(0.0001, stopAt);

          osc.connect(g);
          osc2.connect(osc2Gain);
          osc2Gain.connect(g);
          g.connect(filter);

          osc.start(relStart);
          osc2.start(relStart);
          osc.stop(stopAt + 0.01);
          osc2.stop(stopAt + 0.01);
        });
      }
    }

    const renderedBuffer = await offlineCtx.startRendering();
    this.normalizeRenderedBufferInPlace(renderedBuffer, clipInfo.clipKind === 'midi');
    const newBufferId = `rendered_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    this.storeAudioBuffer(newBufferId, renderedBuffer);
    const adaptivePeakBins = computeAdaptivePeakBinCount(renderedBuffer.duration);
    const peaks = this.extractPeaks(renderedBuffer, adaptivePeakBins);

    return {
      bufferId: newBufferId,
      buffer: renderedBuffer,
      peaks,
      durationSeconds: renderedBuffer.duration,
    };
  }

  /**
   * Render an entire track (all its Audio clips + MIDI/Synth/Drum/Simpler notes) or a specific
   * dropped-on clip directly into a stereo PCM AudioBuffer ready to play & slice inside Simpler.
   */
  public async renderTrackToSimplerBuffer(
    track: Track,
    bpm: number,
    targetClip?: { clipKind: 'audio' | 'midi'; clipId: string }
  ): Promise<{ bufferId: string; buffer: AudioBuffer; peaks: number[]; durationSeconds: number } | null> {
    await this.initContext();
    const audioClips = getTrackAudioClips(track);
    const midiClips = getTrackMidiClips(track);
    const notes = track.notes || [];

    if (targetClip) {
      if (targetClip.clipKind === 'audio') {
        const ac = audioClips.find((c) => c.id === targetClip.clipId);
        if (ac) {
          return this.renderClipInPlaceToBuffer(
            track,
            {
              clipKind: 'audio',
              startBeat: ac.startBeat || 0,
              durationBeats: Math.max(0.05, ac.durationBeats || 4),
              audioClip: ac,
            },
            bpm,
            true
          );
        }
      } else {
        const mc = midiClips.find((c) => c.id === targetClip.clipId);
        if (mc) {
          return this.renderClipInPlaceToBuffer(
            track,
            {
              clipKind: 'midi',
              startBeat: mc.startBeat,
              durationBeats: Math.max(0.05, mc.durationBeats || 4),
            },
            bpm,
            true
          );
        }
      }
    }

    if (audioClips.length === 0 && notes.length === 0 && midiClips.length === 0) {
      return null;
    }

    const starts: number[] = [];
    const ends: number[] = [];
    audioClips.forEach((c) => {
      const s = Math.max(0, c.startBeat || 0);
      starts.push(s);
      ends.push(s + Math.max(0.05, c.durationBeats || 4));
    });
    notes.forEach((n) => {
      const s = Math.max(0, n.startBeat || 0);
      starts.push(s);
      ends.push(s + Math.max(0.05, n.durationBeats || 0.25));
    });
    if (starts.length === 0) {
      midiClips.forEach((mc) => {
        const s = Math.max(0, mc.startBeat || 0);
        starts.push(s);
        ends.push(s + Math.max(0.05, mc.durationBeats || 4));
      });
    }
    if (starts.length === 0) return null;

    const minStartBeat = Math.min(...starts);
    const rawMaxEnd = Math.max(...ends);
    const spanBeats = Math.min(256, Math.max(0.25, rawMaxEnd - minStartBeat));
    const safeBpm = Math.max(20, bpm || 120);
    const secPerBeat = 60 / safeBpm;
    const totalDurationSec = Math.max(0.05, spanBeats * secPerBeat);
    const sampleRate = this.ctx?.sampleRate || 44100;
    const totalSamples = Math.max(256, Math.ceil(totalDurationSec * sampleRate));

    const offlineCtx = new OfflineAudioContext(2, totalSamples, sampleRate);
    const filter = offlineCtx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(track.fx?.filterCutoff || 16000, 0);
    filter.Q.setValueAtTime(track.fx?.resonance ?? 1, 0);

    const outBus = offlineCtx.createGain();
    outBus.gain.setValueAtTime(1.0, 0);
    filter.connect(outBus);

    const delayMix = track.fx?.delayMix ?? 0;
    if (delayMix > 0.01) {
      const delay = offlineCtx.createDelay(2.0);
      delay.delayTime.setValueAtTime(track.fx?.delayTime || 0.28, 0);
      const fb = offlineCtx.createGain();
      fb.gain.setValueAtTime(0.35, 0);
      const dGain = offlineCtx.createGain();
      dGain.gain.setValueAtTime(delayMix, 0);
      filter.connect(delay);
      delay.connect(fb);
      fb.connect(delay);
      delay.connect(dGain);
      dGain.connect(outBus);
    }

    const reverbMix = track.fx?.reverbMix ?? 0;
    if (reverbMix > 0.01) {
      const convolver = offlineCtx.createConvolver();
      convolver.buffer = this.createReverbImpulseBuffer(offlineCtx);
      const rGain = offlineCtx.createGain();
      rGain.gain.setValueAtTime(reverbMix * 0.7, 0);
      filter.connect(convolver);
      convolver.connect(rGain);
      rGain.connect(outBus);
    }

    outBus.connect(offlineCtx.destination);

    // 1. Schedule all audio clips on the track (preserving reverse, warp, loops, fades, and clip FX)
    audioClips.forEach((aClip) => {
      this.scheduleOfflineAudioClip(
        offlineCtx,
        filter,
        aClip,
        track,
        minStartBeat,
        safeBpm,
        totalDurationSec
      );
    });

    // 2. Schedule all MIDI notes (drums, sampler, AetherWave, or synth/piano/rhodes)
    if (notes.length > 0) {
      const offlineNoiseBuf = offlineCtx.createBuffer(1, sampleRate * 2, sampleRate);
      const noiseData = offlineNoiseBuf.getChannelData(0);
      for (let i = 0; i < noiseData.length; i++) {
        noiseData[i] = this.createNoiseSample(i + 77);
      }
      const endBoundBeat = minStartBeat + spanBeats;
      const validNotes = notes.filter(
        (n) => n.startBeat + n.durationBeats > minStartBeat + 1e-4 && n.startBeat < endBoundBeat - 1e-4
      );
      if (track.instrumentType === 'drums') {
        const pads = track.drumPads || [];
        const resolvedPadBufs = new Map<number, AudioBuffer>();
        validNotes.forEach((note) => {
          const { pad, padIdx } = this.resolveDrumPadForPitch(pads, note.pitch);
          const relStart = Math.max(0, note.startBeat - minStartBeat) * secPerBeat;
          if (relStart >= totalDurationSec) return;
          const velMul = Math.max(1, Math.min(127, note.velocity ?? 100)) / 127;
          if (pad) {
            let pBuf = resolvedPadBufs.get(padIdx);
            if (!pBuf) {
              pBuf = this.resolveOfflineAudioBuffer(offlineCtx, pad.bufferId, pad, pad.reverse);
              if (pBuf) resolvedPadBufs.set(padIdx, pBuf);
            }
            if (pBuf) {
              const src = offlineCtx.createBufferSource();
              src.buffer = pBuf;
              if (pad.bufferId && pad.pitchSemitones) {
                src.playbackRate.setValueAtTime(Math.pow(2, pad.pitchSemitones / 12), relStart);
              }
              const g = offlineCtx.createGain();
              g.gain.setValueAtTime((pad.volume ?? 1) * velMul, relStart);
              const pan = offlineCtx.createStereoPanner();
              pan.pan.setValueAtTime(pad.pan || 0, relStart);
              src.connect(g);
              g.connect(pan);
              pan.connect(filter);
              const sOff = (pad.trimStart || 0) * pBuf.duration;
              const eOff = (pad.trimEnd || 1) * pBuf.duration;
              src.start(relStart, sOff, Math.max(0.01, eOff - sOff));
              return;
            }
          }
          const sType = pad?.soundType || (padIdx === 0 ? 'kick' : padIdx === 1 ? 'snare' : 'hihat');
          const pitchMul = Math.pow(2, (pad?.pitchSemitones || 0) / 12);
          const vol = Math.max(0.01, Math.min(1.5, (pad?.volume ?? 1) * velMul));
          if (sType === 'kick' || sType === 'bass808') {
            const osc = offlineCtx.createOscillator();
            const g = offlineCtx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime((sType === 'kick' ? 145 : 75) * pitchMul, relStart);
            osc.frequency.exponentialRampToValueAtTime(40 * pitchMul, relStart + 0.12);
            const dur = sType === 'kick' ? 0.36 : 0.7;
            g.gain.setValueAtTime(0.88 * vol, relStart);
            g.gain.exponentialRampToValueAtTime(0.001, relStart + dur);
            osc.connect(g);
            g.connect(filter);
            osc.start(relStart);
            osc.stop(Math.min(totalDurationSec, relStart + dur + 0.02));
          } else {
            const nSrc = offlineCtx.createBufferSource();
            nSrc.buffer = offlineNoiseBuf;
            const bp = offlineCtx.createBiquadFilter();
            bp.type = sType === 'hihat' ? 'highpass' : 'bandpass';
            bp.frequency.setValueAtTime((sType === 'hihat' ? 8500 : sType === 'snare' ? 1600 : 1100) * pitchMul, relStart);
            const dur = sType === 'snare' ? 0.2 : sType === 'clap' ? 0.22 : 0.08;
            const g = offlineCtx.createGain();
            g.gain.setValueAtTime(0.65 * vol, relStart);
            g.gain.exponentialRampToValueAtTime(0.001, relStart + dur);
            nSrc.connect(bp);
            bp.connect(g);
            g.connect(filter);
            nSrc.start(relStart);
            nSrc.stop(Math.min(totalDurationSec, relStart + dur + 0.03));
          }
        });
      } else if (track.instrumentType === 'sampler') {
        const sBuf = this.resolveOfflineAudioBuffer(
          offlineCtx,
          track.sampleBufferId || 'default_sampler',
          undefined,
          track.sampleReverse
        );
        if (sBuf) {
          const tStart = Math.max(0, Math.min(0.99, track.sampleTrimStart ?? 0));
          const tEnd = Math.max(tStart + 0.005, Math.min(1, track.sampleTrimEnd ?? 1));
          const offSec = tStart * sBuf.duration;
          const sliceSec = Math.max(0.015, (tEnd - tStart) * sBuf.duration);
          validNotes.forEach((note) => {
            const relStart = Math.max(0, note.startBeat - minStartBeat) * secPerBeat;
            const noteDur = Math.max(0.03, note.durationBeats * secPerBeat);
            const pitchRatio = Math.pow(
              2,
              (note.pitch - 60 + (track.samplePitchSemitones ?? 0) + (track.fx?.pitchSemitones ?? 0)) / 12
            );
            const playSec = Math.min(noteDur + 0.08, sliceSec / Math.max(0.05, pitchRatio));
            const src = offlineCtx.createBufferSource();
            src.buffer = sBuf;
            src.playbackRate.setValueAtTime(pitchRatio, relStart);
            const g = offlineCtx.createGain();
            const peak = ((note.velocity ?? 100) / 127) * 0.85;
            g.gain.setValueAtTime(0.0001, relStart);
            g.gain.linearRampToValueAtTime(peak, relStart + 0.01);
            g.gain.linearRampToValueAtTime(0.0001, relStart + playSec);
            src.connect(g);
            g.connect(filter);
            src.start(relStart, offSec, sliceSec);
            src.stop(Math.min(totalDurationSec, relStart + playSec + 0.01));
          });
        }
      } else if (isAbleReelProInstrumentId(track.keyInstrumentId)) {
        // AbleReel Pro is UI-only (no audio engine)
      } else if (isAetherWaveInstrumentId(track.keyInstrumentId)) {
        validNotes.forEach((note) => {
          const relStart = Math.max(0, note.startBeat - minStartBeat) * secPerBeat;
          const noteDur = Math.max(0.04, note.durationBeats * secPerBeat);
          this.scheduleOfflineAetherWaveNote(
            offlineCtx,
            filter,
            track,
            note.pitch,
            note.velocity ?? 100,
            noteDur,
            relStart,
            totalDurationSec
          );
        });
      } else {
        const set1OfflineProfile = resolveSet1VoicingProfile({
          keyInstrumentId: track.keyInstrumentId,
          soundfontInstrumentId: track.soundfontInstrumentId,
          gmBank: track.gmBank,
          gmProgram: track.gmProgram,
        });
        validNotes.forEach((note) => {
          const relStart = Math.max(0, note.startBeat - minStartBeat) * secPerBeat;
          const noteDur = Math.max(0.04, note.durationBeats * secPerBeat);
          const effPitch = note.pitch + (track.fx?.pitchSemitones ?? 0);

          if (set1OfflineProfile) {
            SoundfontManager.getInstance().playSet1Voice(
              offlineCtx,
              filter,
              set1OfflineProfile,
              effPitch,
              note.velocity ?? 100,
              noteDur,
              relStart,
              { cutoffOverrideHz: track.fx?.filterCutoff }
            );
            return;
          }

          const freq = 440 * Math.pow(2, (effPitch - 69) / 12);
          const osc = offlineCtx.createOscillator();
          const osc2 = offlineCtx.createOscillator();
          const osc2Gain = offlineCtx.createGain();
          const g = offlineCtx.createGain();
          osc.type = track.instrumentType === 'piano' ? 'triangle' : track.instrumentType === 'rhodes' || track.instrumentType === 'organ' ? 'sine' : track.waveform || 'sawtooth';
          osc2.type = track.instrumentType === 'piano' || track.instrumentType === 'rhodes' ? 'sine' : track.waveform || 'sawtooth';
          osc.frequency.setValueAtTime(freq, relStart);
          osc2.frequency.setValueAtTime(freq * (track.instrumentType === 'piano' || track.instrumentType === 'organ' ? 2 : 1.004), relStart);
          osc2Gain.gain.setValueAtTime(0.25, relStart);
          const peak = ((note.velocity ?? 100) / 127) * 0.48;
          const atk = Math.max(0.004, Math.min(0.25, track.attack ?? 0.015));
          const rel = Math.max(0.03, Math.min(0.4, track.release ?? 0.2));
          const stopAt = Math.min(totalDurationSec, relStart + noteDur + rel);
          g.gain.setValueAtTime(0.0001, relStart);
          g.gain.linearRampToValueAtTime(peak, relStart + atk);
          g.gain.setValueAtTime(peak * (track.sustain ?? 0.72), Math.max(relStart + atk, relStart + noteDur));
          g.gain.exponentialRampToValueAtTime(0.0001, stopAt);
          osc.connect(g);
          osc2.connect(osc2Gain);
          osc2Gain.connect(g);
          g.connect(filter);
          osc.start(relStart);
          osc2.start(relStart);
          osc.stop(stopAt + 0.01);
          osc2.stop(stopAt + 0.01);
        });
      }
    }

    const renderedBuffer = await offlineCtx.startRendering();
    this.normalizeRenderedBufferInPlace(renderedBuffer, audioClips.length === 0);
    const newBufferId = `rendered_simpler_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    this.storeAudioBuffer(newBufferId, renderedBuffer);
    const adaptivePeakBins = computeAdaptivePeakBinCount(renderedBuffer.duration);
    const peaks = this.extractPeaks(renderedBuffer, adaptivePeakBins);

    return {
      bufferId: newBufferId,
      buffer: renderedBuffer,
      peaks,
      durationSeconds: renderedBuffer.duration,
    };
  }

  private resolveOfflineAudioBuffer(
    targetCtx: BaseAudioContext,
    bufferId?: string,
    drumPad?: DrumPad,
    reverse?: boolean
  ): AudioBuffer | undefined {
    const createFromChannels = (info: { sampleRate: number; channels: Float32Array[] } | null) => {
      if (!info || info.channels.length === 0 || info.channels[0].length === 0) return undefined;
      const rate = info.sampleRate || targetCtx.sampleRate || 44100;
      const buf = targetCtx.createBuffer(info.channels.length, info.channels[0].length, rate);
      for (let c = 0; c < info.channels.length; c++) {
        buf.getChannelData(c).set(info.channels[c]);
      }
      return buf;
    };

    const channelsInfo = this.getWaveformChannels(bufferId, drumPad, reverse);
    if (channelsInfo) {
      return createFromChannels(channelsInfo);
    }
    return undefined;
  }

  public getClipPreviewSignature(
    track: Track,
    clip: { id: string; startBeat: number; durationBeats: number },
    bpm: number
  ): string {
    const clipStart = Math.max(0, clip.startBeat);
    const clipEnd = clipStart + Math.max(0.05, clip.durationBeats);
    const notesInClip = (track.notes || [])
      .filter((n) => n.startBeat + n.durationBeats > clipStart + 1e-4 && n.startBeat < clipEnd - 1e-4)
      .map((n) => `${n.pitch}:${n.startBeat.toFixed(4)}:${n.durationBeats.toFixed(4)}:${n.velocity ?? 100}`)
      .join('|');
    if (!notesInClip) return '';

    const padSig =
      track.instrumentType === 'drums'
        ? (track.drumPads || [])
            .slice(0, 36)
            .map(
              (p) =>
                `${p.soundType}:${p.bufferId || ''}:${p.reverse ? 1 : 0}:${p.trimStart}:${p.trimEnd}:${p.pitchSemitones || 0}:${p.volume}`
            )
            .join(';')
        : '';

    return [
      bpm.toFixed(2),
      clipStart.toFixed(4),
      clip.durationBeats.toFixed(4),
      track.instrumentType,
      track.waveform,
      track.attack ?? 0.01,
      track.release ?? 0.2,
      track.sustain ?? 0.72,
      track.sampleBufferId || '',
      track.sampleReverse ? 1 : 0,
      track.sampleTrimStart ?? 0,
      track.sampleTrimEnd ?? 1,
      track.samplePitchSemitones ?? 0,
      track.fx?.filterCutoff ?? 16000,
      track.fx?.resonance ?? 1,
      track.fx?.reverbMix ?? 0,
      track.fx?.delayMix ?? 0,
      track.fx?.pitchSemitones ?? 0,
      padSig,
      notesInClip,
    ].join('~');
  }

  public getCachedClipPreviewBufferId(
    trackId: string,
    clipId: string,
    signature: string
  ): string | null {
    if (!signature) return null;
    const entry = this.clipPreviewBufferMap.get(`${trackId}:${clipId}`);
    if (entry && entry.signature === signature && this.previewChannelsCache.has(entry.bufferId)) {
      return entry.bufferId;
    }
    return null;
  }

  /**
   * Renders a pure-PCM preview waveform for any MIDI / Simpler / Drum Rack / Synth clip
   * completely offline (without requiring an active AudioContext or mutating project state).
   */
  public async renderClipWaveformPreview(
    track: Track,
    clip: { id: string; startBeat: number; durationBeats: number },
    bpm: number
  ): Promise<{ signature: string; bufferId: string } | null> {
    const signature = this.getClipPreviewSignature(track, clip, bpm);
    if (!signature) return null;

    const mapKey = `${track.id}:${clip.id}`;
    const existing = this.clipPreviewBufferMap.get(mapKey);
    if (existing && existing.signature === signature && this.previewChannelsCache.has(existing.bufferId)) {
      return existing;
    }

    const pendingKey = `${mapKey}:${signature}`;
    const inFlight = this.clipPreviewPendingMap.get(pendingKey);
    if (inFlight) return inFlight;

    const job = (async () => {
      try {
        const OfflineCtxClass =
          window.OfflineAudioContext ||
          (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext })
            .webkitOfflineAudioContext;
        if (!OfflineCtxClass) return null;

        const safeBpm = Math.max(20, bpm || 120);
        const secPerBeat = 60 / safeBpm;
        const clipStartBeat = Math.max(0, clip.startBeat);
        const clipEndBeat = clipStartBeat + Math.max(0.05, clip.durationBeats);
        const totalDurationSec = Math.max(0.05, (clipEndBeat - clipStartBeat) * secPerBeat);
        const sampleRate = this.ctx?.sampleRate || 44100;
        const totalSamples = Math.max(256, Math.ceil(totalDurationSec * sampleRate));

        const offlineCtx = new OfflineCtxClass(2, totalSamples, sampleRate);
        const filter = offlineCtx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(track.fx?.filterCutoff || 16000, 0);
        filter.Q.setValueAtTime(track.fx?.resonance ?? 1, 0);

        const outBus = offlineCtx.createGain();
        outBus.gain.setValueAtTime(1.0, 0);
        filter.connect(outBus);

        const reverbMix = track.fx?.reverbMix ?? 0;
        if (reverbMix > 0.01) {
          const convolver = offlineCtx.createConvolver();
          convolver.buffer = this.createReverbImpulseBuffer(offlineCtx);
          const rGain = offlineCtx.createGain();
          rGain.gain.setValueAtTime(reverbMix * 0.55, 0);
          filter.connect(convolver);
          convolver.connect(rGain);
          rGain.connect(outBus);
        }

        outBus.connect(offlineCtx.destination);

        const clipNotes = (track.notes || []).filter(
          (n) => n.startBeat + n.durationBeats > clipStartBeat + 1e-4 && n.startBeat < clipEndBeat - 1e-4
        );

        if (track.instrumentType === 'drums') {
          const pads = track.drumPads || [];
          const resolvedPadBufs = new Map<number, AudioBuffer>();
          clipNotes.forEach((note) => {
            const padIdx = Math.max(0, Math.min(35, note.pitch - 36));
            const pad = pads[padIdx];
            const relStart = Math.max(0, note.startBeat - clipStartBeat) * secPerBeat;
            if (relStart >= totalDurationSec) return;
            const velMul = Math.max(1, Math.min(127, note.velocity ?? 100)) / 127;

            let pBuf = resolvedPadBufs.get(padIdx);
            if (!pBuf && pad) {
              pBuf = this.resolveOfflineAudioBuffer(offlineCtx, pad.bufferId, pad, pad.reverse);
              if (pBuf) resolvedPadBufs.set(padIdx, pBuf);
            }
            if (pBuf && pad) {
              const src = offlineCtx.createBufferSource();
              src.buffer = pBuf;
              if (pad.bufferId && pad.pitchSemitones) {
                src.playbackRate.setValueAtTime(Math.pow(2, pad.pitchSemitones / 12), relStart);
              }
              const g = offlineCtx.createGain();
              g.gain.setValueAtTime((pad.volume ?? 1) * velMul, relStart);
              const pan = offlineCtx.createStereoPanner();
              pan.pan.setValueAtTime(pad.pan || 0, relStart);
              src.connect(g);
              g.connect(pan);
              pan.connect(filter);
              const sOff = (pad.trimStart || 0) * pBuf.duration;
              const eOff = (pad.trimEnd || 1) * pBuf.duration;
              src.start(relStart, sOff, Math.max(0.01, eOff - sOff));
            }
          });
        } else if (track.instrumentType === 'sampler') {
          const bufId = track.sampleBufferId || 'default_sampler';
          const sBuf = this.resolveOfflineAudioBuffer(offlineCtx, bufId, undefined, track.sampleReverse);
          if (sBuf) {
            const tStart = Math.max(0, Math.min(0.99, track.sampleTrimStart ?? 0));
            const tEnd = Math.max(tStart + 0.005, Math.min(1, track.sampleTrimEnd ?? 1));
            const offSec = tStart * sBuf.duration;
            const sliceSec = Math.max(0.015, (tEnd - tStart) * sBuf.duration);

            clipNotes.forEach((note) => {
              const clippedStart = Math.max(clipStartBeat, note.startBeat);
              const clippedEnd = Math.min(clipEndBeat, note.startBeat + note.durationBeats);
              const relStart = (clippedStart - clipStartBeat) * secPerBeat;
              const noteDur = Math.max(0.03, (clippedEnd - clippedStart) * secPerBeat);
              const pitchRatio = Math.pow(
                2,
                (note.pitch - 60 + (track.samplePitchSemitones ?? 0) + (track.fx?.pitchSemitones ?? 0)) / 12
              );
              const maxPlaySec = sliceSec / Math.max(0.05, pitchRatio);
              const playSec = Math.min(noteDur + 0.08, maxPlaySec);

              const src = offlineCtx.createBufferSource();
              src.buffer = sBuf;
              src.playbackRate.setValueAtTime(pitchRatio, relStart);

              const g = offlineCtx.createGain();
              const peak = ((note.velocity ?? 100) / 127) * 0.85;
              const atk = Math.max(0.003, Math.min(0.08, track.attack ?? 0.01));
              g.gain.setValueAtTime(0.0001, relStart);
              g.gain.linearRampToValueAtTime(peak, relStart + atk);
              const fadeAt = Math.max(relStart + atk, relStart + playSec - 0.02);
              g.gain.setValueAtTime(peak, fadeAt);
              g.gain.linearRampToValueAtTime(0.0001, relStart + playSec);

              src.connect(g);
              g.connect(filter);
              src.start(relStart, offSec, sliceSec);
              src.stop(Math.min(totalDurationSec, relStart + playSec + 0.01));
            });
          }
        } else {
          const set1OfflineProfile = resolveSet1VoicingProfile({
            keyInstrumentId: track.keyInstrumentId,
            soundfontInstrumentId: track.soundfontInstrumentId,
            gmBank: track.gmBank,
            gmProgram: track.gmProgram,
          });
          clipNotes.forEach((note) => {
            const clippedStart = Math.max(clipStartBeat, note.startBeat);
            const clippedEnd = Math.min(clipEndBeat, note.startBeat + note.durationBeats);
            const relStart = (clippedStart - clipStartBeat) * secPerBeat;
            const noteDur = Math.max(0.04, (clippedEnd - clippedStart) * secPerBeat);
            const effPitch = note.pitch + (track.fx?.pitchSemitones ?? 0);

            if (set1OfflineProfile) {
              SoundfontManager.getInstance().playSet1Voice(
                offlineCtx,
                filter,
                set1OfflineProfile,
                effPitch,
                note.velocity ?? 100,
                noteDur,
                relStart,
                { cutoffOverrideHz: track.fx?.filterCutoff }
              );
              return;
            }

            const freq = 440 * Math.pow(2, (effPitch - 69) / 12);

            const osc = offlineCtx.createOscillator();
            const osc2 = offlineCtx.createOscillator();
            const osc2Gain = offlineCtx.createGain();
            const g = offlineCtx.createGain();

            if (track.instrumentType === 'piano') {
              osc.type = 'triangle';
              osc2.type = 'sine';
              osc2.frequency.setValueAtTime(freq * 2, relStart);
              osc2Gain.gain.setValueAtTime(0.22, relStart);
            } else if (track.instrumentType === 'rhodes') {
              osc.type = 'sine';
              osc2.type = 'sine';
              osc2.frequency.setValueAtTime(freq * 3, relStart);
              osc2Gain.gain.setValueAtTime(0.16, relStart);
            } else {
              osc.type = track.waveform || 'sawtooth';
              osc2.type = track.waveform || 'sawtooth';
              osc2.frequency.setValueAtTime(freq * 1.004, relStart);
              osc2Gain.gain.setValueAtTime(0.28, relStart);
            }

            osc.frequency.setValueAtTime(freq, relStart);

            const peak = ((note.velocity ?? 100) / 127) * 0.45;
            const atk = Math.max(0.004, Math.min(0.25, track.attack ?? 0.015));
            const rel = Math.max(0.03, Math.min(0.4, track.release ?? 0.2));
            const sustainEnd = Math.max(relStart + atk, relStart + noteDur);
            const stopAt = Math.min(totalDurationSec, sustainEnd + rel);

            g.gain.setValueAtTime(0.0001, relStart);
            g.gain.linearRampToValueAtTime(peak, relStart + atk);
            g.gain.setValueAtTime(peak * (track.sustain ?? 0.72), sustainEnd);
            g.gain.exponentialRampToValueAtTime(0.0001, stopAt);

            osc.connect(g);
            osc2.connect(osc2Gain);
            osc2Gain.connect(g);
            g.connect(filter);

            osc.start(relStart);
            osc2.start(relStart);
            osc.stop(stopAt + 0.01);
            osc2.stop(stopAt + 0.01);
          });
        }

        const rendered = await offlineCtx.startRendering();
        const prev = this.clipPreviewBufferMap.get(mapKey);
        if (prev && prev.bufferId !== '') {
          this.previewChannelsCache.delete(prev.bufferId);
          this.audioBuffers.delete(prev.bufferId);
        }

        const previewBufferId = `clip_preview_${mapKey}_${Date.now().toString(36)}`;
        const channels: Float32Array[] = [];
        for (let c = 0; c < rendered.numberOfChannels; c++) {
          channels.push(new Float32Array(rendered.getChannelData(c)));
        }
        this.previewChannelsCache.set(previewBufferId, {
          sampleRate: rendered.sampleRate,
          duration: rendered.duration,
          channels,
        });

        const result = { signature, bufferId: previewBufferId };
        this.clipPreviewBufferMap.set(mapKey, result);
        return result;
      } catch {
        return null;
      } finally {
        this.clipPreviewPendingMap.delete(pendingKey);
      }
    })();

    this.clipPreviewPendingMap.set(pendingKey, job);
    return job;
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
