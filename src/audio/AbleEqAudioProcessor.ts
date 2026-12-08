import {
  AbleEqBand,
  AbleEqCharacterMode,
  AbleEqProState,
} from '../types/ableEqPro';
import {
  computeAutoGainCompensationDb,
  computeSpectralResonanceFactor,
  getAbleEqPdcLatency,
  midiPitchToTrackedFreqHz,
} from '../utils/ableEqProDsp';

function dbToLin(db: number): number {
  return Math.pow(10, db / 20);
}

function buildCharacterCurve(mode: AbleEqCharacterMode, drivePct: number): Float32Array<ArrayBuffer> {
  const n = 512;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  const drive = Math.max(0, Math.min(1, drivePct / 100));
  const gain = 1 + drive * 2.2;

  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    const d = x * gain;
    let y = x;
    if (mode === 'warm_tube') {
      y = (Math.tanh(d + 0.085 * d * d) - 0.04 * drive) / Math.max(1, gain);
    } else if (mode === 'console_ssl') {
      const sat = Math.tanh(d * 1.15);
      y = (sat + 0.05 * drive * d * Math.max(0, 1 - d * d)) / Math.max(1, gain);
    } else if (mode === 'pultec_trick') {
      y = Math.tanh(d * 0.92 + 0.06 * drive * d * d * d) / Math.max(1, gain * 0.92);
    }
    curve[i] = Math.max(-1, Math.min(1, y));
  }
  return curve;
}

interface AllocatedBandNodes {
  bandId: string;
  stereoMode: AbleEqBand['stereoMode'];
  stagesL: BiquadFilterNode[];
  stagesR: BiquadFilterNode[];
  primaryGainNodes: BiquadFilterNode[];
}

/**
 * AbleEQ Pro Real-Time Web Audio Processor
 * - Supports up to 24 bands, 10 shapes, slopes 6..96 dB/oct (multi-stage biquads)
 * - True Per-Band Stereo (L+R), Mid (M), Side (S), Left (L), and Right (R) matrix routing
 * - Analog Character Waveshaper (Clean / Warm Tube / Console SSL / Pultec)
 * - Auto-Gain Compensation, Output Level, Phase Invert (Ø), Pan, Dry/Wet Mix, PDC Delay
 * - Real-time Dynamic EQ / Spectral suppression envelope follower + Solo audition filter
 */
export class AbleEqAudioProcessor {
  private ctx: AudioContext;
  public readonly input: GainNode;
  public readonly output: GainNode;

  // Routing backbone
  private dryGain: GainNode;
  private wetInput: GainNode;

  // L / R channel strip for Stereo, LeftOnly, RightOnly bands
  private lrSplitter: ChannelSplitterNode;
  private lrInL: GainNode;
  private lrInR: GainNode;
  private lrOutL: GainNode;
  private lrOutR: GainNode;
  private lrMerger: ChannelMergerNode;

  // M / S matrix strip for MidOnly, SideOnly bands
  private msEncSplitter: ChannelSplitterNode;
  private msEncSumMidL: GainNode;
  private msEncSumMidR: GainNode;
  private msEncSumSideL: GainNode;
  private msEncSumSideR: GainNode;
  private midBusIn: GainNode;
  private sideBusIn: GainNode;
  private midBusOut: GainNode;
  private sideBusOut: GainNode;
  private msDecLFromMid: GainNode;
  private msDecLFromSide: GainNode;
  private msDecRFromMid: GainNode;
  private msDecRFromSide: GainNode;
  private msDecMerger: ChannelMergerNode;

  // Character, PDC delay, AutoGain, Output, Phase Invert, Pan
  private charDry: GainNode;
  private charWet: GainNode;
  private charShaper: WaveShaperNode;
  private pdcDelay: DelayNode;
  private autoGainNode: GainNode;
  private wetMixGain: GainNode;
  private wetSumNode: GainNode;
  private outputStageGain: GainNode;
  private panner: StereoPannerNode;

  // Band Solo Audition path
  private soloMonitorFilter: BiquadFilterNode;
  private soloMonitorGain: GainNode;
  private mainPassGain: GainNode;

  // Dynamic Band Slots
  private bandNodes: AllocatedBandNodes[] = [];
  private activeTopologyKey = '';
  private currentState: AbleEqProState | null = null;
  private dynamicEnvelopes: Map<string, number> = new Map();
  private autoThreshEma: Map<string, number> = new Map();
  public readonly activeDynamicOffsets: Record<string, number> = {};
  public readonly activeMidiFreqOverrides: Record<string, number> = {};
  private spectralFreqBinsDb: Float32Array<ArrayBuffer> | null = null;

  // Lazy Pre/Post FFT Taps (8192)
  private preSplitter: ChannelSplitterNode | null = null;
  private preAnalyserL: AnalyserNode | null = null;
  private preAnalyserR: AnalyserNode | null = null;
  private postSplitter: ChannelSplitterNode | null = null;
  private postAnalyserL: AnalyserNode | null = null;
  private postAnalyserR: AnalyserNode | null = null;

  constructor(ctx: AudioContext) {
    this.ctx = ctx;
    const now = ctx.currentTime;

    this.input = ctx.createGain();
    this.output = ctx.createGain();
    this.dryGain = ctx.createGain();
    this.dryGain.gain.setValueAtTime(0, now);

    this.wetInput = ctx.createGain();

    // L/R Splitter -> chains -> Merger
    this.lrSplitter = ctx.createChannelSplitter(2);
    this.lrInL = ctx.createGain();
    this.lrInR = ctx.createGain();
    this.lrOutL = ctx.createGain();
    this.lrOutR = ctx.createGain();
    this.lrMerger = ctx.createChannelMerger(2);

    this.wetInput.connect(this.lrSplitter);
    this.lrSplitter.connect(this.lrInL, 0);
    this.lrSplitter.connect(this.lrInR, 1);
    this.lrInL.connect(this.lrOutL);
    this.lrInR.connect(this.lrOutR);
    this.lrOutL.connect(this.lrMerger, 0, 0);
    this.lrOutR.connect(this.lrMerger, 0, 1);

    // M/S Encode: M = (L+R)*0.7071, S = (L-R)*0.7071
    this.msEncSplitter = ctx.createChannelSplitter(2);
    this.msEncSumMidL = ctx.createGain();
    this.msEncSumMidR = ctx.createGain();
    this.msEncSumSideL = ctx.createGain();
    this.msEncSumSideR = ctx.createGain();
    this.msEncSumMidL.gain.setValueAtTime(Math.SQRT1_2, now);
    this.msEncSumMidR.gain.setValueAtTime(Math.SQRT1_2, now);
    this.msEncSumSideL.gain.setValueAtTime(Math.SQRT1_2, now);
    this.msEncSumSideR.gain.setValueAtTime(-Math.SQRT1_2, now);

    this.midBusIn = ctx.createGain();
    this.sideBusIn = ctx.createGain();
    this.midBusOut = ctx.createGain();
    this.sideBusOut = ctx.createGain();

    this.lrMerger.connect(this.msEncSplitter);
    this.msEncSplitter.connect(this.msEncSumMidL, 0);
    this.msEncSplitter.connect(this.msEncSumMidR, 1);
    this.msEncSplitter.connect(this.msEncSumSideL, 0);
    this.msEncSplitter.connect(this.msEncSumSideR, 1);
    this.msEncSumMidL.connect(this.midBusIn);
    this.msEncSumMidR.connect(this.midBusIn);
    this.msEncSumSideL.connect(this.sideBusIn);
    this.msEncSumSideR.connect(this.sideBusIn);

    this.midBusIn.connect(this.midBusOut);
    this.sideBusIn.connect(this.sideBusOut);

    // M/S Decode: L = (M+S)*0.7071, R = (M-S)*0.7071
    this.msDecLFromMid = ctx.createGain();
    this.msDecLFromSide = ctx.createGain();
    this.msDecRFromMid = ctx.createGain();
    this.msDecRFromSide = ctx.createGain();
    this.msDecLFromMid.gain.setValueAtTime(Math.SQRT1_2, now);
    this.msDecLFromSide.gain.setValueAtTime(Math.SQRT1_2, now);
    this.msDecRFromMid.gain.setValueAtTime(Math.SQRT1_2, now);
    this.msDecRFromSide.gain.setValueAtTime(-Math.SQRT1_2, now);
    this.msDecMerger = ctx.createChannelMerger(2);

    this.midBusOut.connect(this.msDecLFromMid);
    this.sideBusOut.connect(this.msDecLFromSide);
    this.midBusOut.connect(this.msDecRFromMid);
    this.sideBusOut.connect(this.msDecRFromSide);
    this.msDecLFromMid.connect(this.msDecMerger, 0, 0);
    this.msDecLFromSide.connect(this.msDecMerger, 0, 0);
    this.msDecRFromMid.connect(this.msDecMerger, 0, 1);
    this.msDecRFromSide.connect(this.msDecMerger, 0, 1);

    // Character + PDC + Auto-Gain + WetMix
    this.charDry = ctx.createGain();
    this.charWet = ctx.createGain();
    this.charDry.gain.setValueAtTime(1, now);
    this.charWet.gain.setValueAtTime(0, now);
    this.charShaper = ctx.createWaveShaper();
    this.charShaper.oversample = '2x';
    this.charShaper.curve = buildCharacterCurve('clean_digital', 0);

    this.pdcDelay = ctx.createDelay(0.05);
    this.pdcDelay.delayTime.setValueAtTime(0, now);

    this.autoGainNode = ctx.createGain();
    this.autoGainNode.gain.setValueAtTime(1, now);

    this.wetMixGain = ctx.createGain();
    this.wetMixGain.gain.setValueAtTime(1, now);

    this.wetSumNode = ctx.createGain();
    this.mainPassGain = ctx.createGain();
    this.mainPassGain.gain.setValueAtTime(1, now);

    // Band Solo monitor
    this.soloMonitorFilter = ctx.createBiquadFilter();
    this.soloMonitorFilter.type = 'bandpass';
    this.soloMonitorFilter.frequency.setValueAtTime(1000, now);
    this.soloMonitorFilter.Q.setValueAtTime(3.0, now);
    this.soloMonitorGain = ctx.createGain();
    this.soloMonitorGain.gain.setValueAtTime(0, now);

    this.outputStageGain = ctx.createGain();
    this.outputStageGain.gain.setValueAtTime(1, now);
    this.panner = ctx.createStereoPanner();
    this.panner.pan.setValueAtTime(0, now);

    // Wire downstream
    this.input.connect(this.dryGain);
    this.input.connect(this.wetInput);

    this.msDecMerger.connect(this.charDry);
    this.msDecMerger.connect(this.charShaper);
    this.charShaper.connect(this.charWet);

    this.charDry.connect(this.pdcDelay);
    this.charWet.connect(this.pdcDelay);
    this.pdcDelay.connect(this.autoGainNode);
    this.autoGainNode.connect(this.wetMixGain);

    this.dryGain.connect(this.wetSumNode);
    this.wetMixGain.connect(this.wetSumNode);

    this.wetSumNode.connect(this.mainPassGain);
    this.mainPassGain.connect(this.outputStageGain);

    this.input.connect(this.soloMonitorFilter);
    this.soloMonitorFilter.connect(this.soloMonitorGain);
    this.soloMonitorGain.connect(this.outputStageGain);

    this.outputStageGain.connect(this.panner);
    this.panner.connect(this.output);
  }

  public getInputLevelDb(): number {
    if (!this.preAnalyserL) return -96;
    const buf = new Float32Array(256);
    this.preAnalyserL.getFloatTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
    const rms = Math.sqrt(sum / buf.length);
    return rms > 1e-6 ? 20 * Math.log10(rms) : -96;
  }

  public readPreTimeDomain(
    outL: Float32Array<ArrayBuffer>,
    outR: Float32Array<ArrayBuffer>
  ): boolean {
    if (!this.preAnalyserL || !this.preAnalyserR) {
      const split = this.ctx.createChannelSplitter(2);
      const aL = this.ctx.createAnalyser();
      const aR = this.ctx.createAnalyser();
      aL.fftSize = 8192;
      aR.fftSize = 8192;
      aL.smoothingTimeConstant = 0;
      aR.smoothingTimeConstant = 0;
      this.input.connect(split);
      split.connect(aL, 0);
      split.connect(aR, 1);
      this.preSplitter = split;
      this.preAnalyserL = aL;
      this.preAnalyserR = aR;
    }
    this.preAnalyserL.getFloatTimeDomainData(outL);
    this.preAnalyserR.getFloatTimeDomainData(outR);
    return true;
  }

  public readPostTimeDomain(
    outL: Float32Array<ArrayBuffer>,
    outR: Float32Array<ArrayBuffer>
  ): boolean {
    if (!this.postAnalyserL || !this.postAnalyserR) {
      const split = this.ctx.createChannelSplitter(2);
      const aL = this.ctx.createAnalyser();
      const aR = this.ctx.createAnalyser();
      aL.fftSize = 8192;
      aR.fftSize = 8192;
      aL.smoothingTimeConstant = 0;
      aR.smoothingTimeConstant = 0;
      this.output.connect(split);
      split.connect(aL, 0);
      split.connect(aR, 1);
      this.postSplitter = split;
      this.postAnalyserL = aL;
      this.postAnalyserR = aR;
    }
    this.postAnalyserL.getFloatTimeDomainData(outL);
    this.postAnalyserR.getFloatTimeDomainData(outR);
    return true;
  }

  private getStageCountForBand(band: AbleEqBand, character: AbleEqCharacterMode): number {
    if (!band.enabled) return 0;
    if (band.shape === 'lowcut' || band.shape === 'highcut') {
      return Math.max(1, Math.min(8, Math.ceil(band.slope / 12)));
    }
    if (band.shape === 'tiltshelf' || band.shape === 'flattilt') {
      return 2;
    }
    if (character === 'pultec_trick' && band.shape === 'lowshelf' && band.gainDb > 0.5) {
      return 2;
    }
    return 1;
  }

  private buildTopologyKey(state: AbleEqProState): string {
    return state.bands
      .map((b) => `${b.id}:${b.enabled ? 1 : 0}:${b.stereoMode}:${b.shape}:${this.getStageCountForBand(b, state.characterMode)}`)
      .join('|');
  }

  private rebuildFilterGraph(state: AbleEqProState) {
    // Disconnect old routing cleanly
    this.lrInL.disconnect();
    this.lrInR.disconnect();
    this.midBusIn.disconnect();
    this.sideBusIn.disconnect();
    for (const bn of this.bandNodes) {
      bn.stagesL.forEach((n) => n.disconnect());
      bn.stagesR.forEach((n) => n.disconnect());
    }
    this.bandNodes = [];

    let tailL: AudioNode = this.lrInL;
    let tailR: AudioNode = this.lrInR;
    let tailM: AudioNode = this.midBusIn;
    let tailS: AudioNode = this.sideBusIn;

    for (const band of state.bands) {
      const stageCount = this.getStageCountForBand(band, state.characterMode);
      if (stageCount === 0) continue;

      const stagesL: BiquadFilterNode[] = [];
      const stagesR: BiquadFilterNode[] = [];
      const primaryGainNodes: BiquadFilterNode[] = [];

      if (band.stereoMode === 'stereo') {
        for (let s = 0; s < stageCount; s++) {
          const fL = this.ctx.createBiquadFilter();
          const fR = this.ctx.createBiquadFilter();
          tailL.connect(fL);
          tailR.connect(fR);
          tailL = fL;
          tailR = fR;
          stagesL.push(fL);
          stagesR.push(fR);
          if (s === 0) primaryGainNodes.push(fL, fR);
        }
      } else if (band.stereoMode === 'left') {
        for (let s = 0; s < stageCount; s++) {
          const fL = this.ctx.createBiquadFilter();
          tailL.connect(fL);
          tailL = fL;
          stagesL.push(fL);
          if (s === 0) primaryGainNodes.push(fL);
        }
      } else if (band.stereoMode === 'right') {
        for (let s = 0; s < stageCount; s++) {
          const fR = this.ctx.createBiquadFilter();
          tailR.connect(fR);
          tailR = fR;
          stagesR.push(fR);
          if (s === 0) primaryGainNodes.push(fR);
        }
      } else if (band.stereoMode === 'mid') {
        for (let s = 0; s < stageCount; s++) {
          const fM = this.ctx.createBiquadFilter();
          tailM.connect(fM);
          tailM = fM;
          stagesL.push(fM);
          if (s === 0) primaryGainNodes.push(fM);
        }
      } else if (band.stereoMode === 'side') {
        for (let s = 0; s < stageCount; s++) {
          const fS = this.ctx.createBiquadFilter();
          tailS.connect(fS);
          tailS = fS;
          stagesR.push(fS);
          if (s === 0) primaryGainNodes.push(fS);
        }
      }

      this.bandNodes.push({
        bandId: band.id,
        stereoMode: band.stereoMode,
        stagesL,
        stagesR,
        primaryGainNodes,
      });
    }

    tailL.connect(this.lrOutL);
    tailR.connect(this.lrOutR);
    tailM.connect(this.midBusOut);
    tailS.connect(this.sideBusOut);
  }

  private applyFilterCoeffsToNodePair(
    nodes: BiquadFilterNode[],
    type: BiquadFilterType,
    freqHz: number,
    q: number,
    gainDb: number,
    now: number,
    tc: number
  ) {
    for (const node of nodes) {
      if (node.type !== type) node.type = type;
      node.frequency.setTargetAtTime(freqHz, now, tc);
      node.Q.setTargetAtTime(q, now, tc);
      node.gain.setTargetAtTime(gainDb, now, tc);
    }
  }

  public applyState(state: AbleEqProState | null, masterBypass = false) {
    this.currentState = state;
    const now = this.ctx.currentTime;
    const tc = 0.01;

    if (!state || masterBypass) {
      this.dryGain.gain.setTargetAtTime(1, now, tc);
      this.wetMixGain.gain.setTargetAtTime(0, now, tc);
      this.soloMonitorGain.gain.setTargetAtTime(0, now, tc);
      this.mainPassGain.gain.setTargetAtTime(1, now, tc);
      this.outputStageGain.gain.setTargetAtTime(1, now, tc);
      this.panner.pan.setTargetAtTime(0, now, tc);
      return;
    }

    const topoKey = this.buildTopologyKey(state);
    if (topoKey !== this.activeTopologyKey) {
      this.rebuildFilterGraph(state);
      this.activeTopologyKey = topoKey;
    }

    // Update each band's filter parameters smoothly
    for (const bn of this.bandNodes) {
      const band = state.bands.find((b) => b.id === bn.bandId);
      if (!band || !band.enabled) continue;

      const sr = this.ctx.sampleRate || 48000;
      const f0 = Math.max(15, Math.min(sr * 0.48, band.freqHz));
      const sign = band.invertGain ? -1 : 1;
      const dynOffset = this.activeDynamicOffsets[band.id] ?? 0;
      const effGain = Math.max(-30, Math.min(30, (band.gainDb + dynOffset) * sign));

      let effQ = Math.max(0.1, Math.min(24, band.q));
      if (band.qMode === 'proportional' || state.characterMode === 'console_ssl') {
        effQ = Math.min(24, effQ * (1 + (Math.abs(effGain) / 14) * 0.65));
      }

      const combinedStages = [...bn.stagesL, ...bn.stagesR];

      if (band.shape === 'tiltshelf' || band.shape === 'flattilt') {
        const shelfQ = band.shape === 'flattilt' ? 0.38 : Math.max(0.3, Math.min(2, effQ));
        const loNodes = [bn.stagesL[0], bn.stagesR[0]].filter(Boolean);
        const hiNodes = [bn.stagesL[1], bn.stagesR[1]].filter(Boolean);
        this.applyFilterCoeffsToNodePair(loNodes, 'lowshelf', f0, shelfQ, -effGain * 0.5, now, tc);
        this.applyFilterCoeffsToNodePair(hiNodes, 'highshelf', f0, shelfQ, effGain * 0.5, now, tc);
      } else if (band.shape === 'lowcut' || band.shape === 'highcut') {
        const type: BiquadFilterType = band.shape === 'lowcut' ? 'highpass' : 'lowpass';
        const stageCount = Math.max(bn.stagesL.length, bn.stagesR.length);
        for (let s = 0; s < stageCount; s++) {
          const pair = [bn.stagesL[s], bn.stagesR[s]].filter(Boolean);
          const stageQ = s === stageCount - 1 ? Math.max(0.707, Math.min(12, effQ)) : 0.707;
          this.applyFilterCoeffsToNodePair(pair, type, f0, stageQ, 0, now, tc);
        }
      } else if (state.characterMode === 'pultec_trick' && band.shape === 'lowshelf' && effGain > 0.5) {
        const mainNodes = [bn.stagesL[0], bn.stagesR[0]].filter(Boolean);
        const dipNodes = [bn.stagesL[1], bn.stagesR[1]].filter(Boolean);
        this.applyFilterCoeffsToNodePair(mainNodes, 'lowshelf', f0, effQ, effGain, now, tc);
        this.applyFilterCoeffsToNodePair(
          dipNodes,
          'peaking',
          Math.min(sr * 0.45, f0 * 1.48),
          1.15,
          -effGain * 0.35,
          now,
          tc
        );
      } else {
        const bType: BiquadFilterType =
          band.shape === 'lowshelf'
            ? 'lowshelf'
            : band.shape === 'highshelf'
            ? 'highshelf'
            : band.shape === 'notch'
            ? 'notch'
            : band.shape === 'bandpass'
            ? 'bandpass'
            : band.shape === 'allpass'
            ? 'allpass'
            : 'peaking';
        this.applyFilterCoeffsToNodePair(combinedStages, bType, f0, effQ, effGain, now, tc);
      }
    }

    // Analog Character Waveshaper
    const charActive = state.characterMode !== 'clean_digital' && state.drivePct > 0.5;
    if (charActive) {
      this.charShaper.curve = buildCharacterCurve(state.characterMode, state.drivePct);
      this.charDry.gain.setTargetAtTime(0, now, tc);
      this.charWet.gain.setTargetAtTime(1, now, tc);
    } else {
      this.charDry.gain.setTargetAtTime(1, now, tc);
      this.charWet.gain.setTargetAtTime(0, now, tc);
    }

    // Linear Phase PDC delay readout compensation
    const pdc = getAbleEqPdcLatency(state.phaseMode, state.linearResolution, this.ctx.sampleRate || 48000);
    this.pdcDelay.delayTime.setTargetAtTime(pdc.samples / (this.ctx.sampleRate || 48000), now, tc);

    // Auto-Gain Compensation
    const makeupDb = state.autoGainEnabled ? computeAutoGainCompensationDb(state) : 0;
    this.autoGainNode.gain.setTargetAtTime(dbToLin(makeupDb), now, 0.02);

    // Dry/Wet Mix
    const wet = Math.max(0, Math.min(1, state.dryWetMix / 100));
    this.dryGain.gain.setTargetAtTime(1 - wet, now, tc);
    this.wetMixGain.gain.setTargetAtTime(wet, now, tc);

    // Band Solo audition
    const soloed = state.bands.find((b) => b.enabled && b.solo);
    if (soloed) {
      this.soloMonitorFilter.frequency.setTargetAtTime(
        Math.max(20, Math.min(20000, soloed.freqHz)),
        now,
        tc
      );
      this.soloMonitorFilter.Q.setTargetAtTime(Math.max(0.5, Math.min(14, soloed.q * 1.4)), now, tc);
      this.soloMonitorGain.gain.setTargetAtTime(1.8, now, 0.008);
      this.mainPassGain.gain.setTargetAtTime(0, now, 0.008);
    } else {
      this.soloMonitorGain.gain.setTargetAtTime(0, now, 0.008);
      this.mainPassGain.gain.setTargetAtTime(1, now, 0.008);
    }

    // Output Gain, Phase Invert (Ø), Pan
    const phaseSign = state.phaseInvert ? -1 : 1;
    const outLin = dbToLin(Math.max(-24, Math.min(24, state.outputGainDb))) * phaseSign;
    this.outputStageGain.gain.setTargetAtTime(outLin, now, tc);
    this.panner.pan.setTargetAtTime(Math.max(-1, Math.min(1, state.pan)), now, tc);
  }

  /**
   * 60Hz real-time Dynamic EQ, Spectral Resonance Suppression, and MIDI Pitch-Tracking modulator.
   */
  public tickDynamics(
    getTrackRmsDb: (trackId: string) => number,
    getTrackActiveMidiPitch?: (trackId: string) => number | null
  ): boolean {
    const state = this.currentState;
    if (!state) return false;
    let hasActiveMod = false;
    const now = this.ctx.currentTime;
    const sr = this.ctx.sampleRate || 48000;

    // Lazily read pre-EQ FFT bins only if at least one band has Spectral Dynamics enabled
    let spectralFftBins: Float32Array<ArrayBuffer> | null = null;
    const needsSpectralFft = state.bands.some((b) => b.enabled && b.spectralEnabled);
    if (needsSpectralFft) {
      if (!this.preAnalyserL || !this.preAnalyserR) {
        const split = this.ctx.createChannelSplitter(2);
        const aL = this.ctx.createAnalyser();
        const aR = this.ctx.createAnalyser();
        aL.fftSize = 8192;
        aR.fftSize = 8192;
        aL.smoothingTimeConstant = 0;
        aR.smoothingTimeConstant = 0;
        this.input.connect(split);
        split.connect(aL, 0);
        split.connect(aR, 1);
        this.preSplitter = split;
        this.preAnalyserL = aL;
        this.preAnalyserR = aR;
      }
      if (this.preAnalyserL) {
        const binCount = this.preAnalyserL.frequencyBinCount;
        if (!this.spectralFreqBinsDb || this.spectralFreqBinsDb.length !== binCount) {
          this.spectralFreqBinsDb = new Float32Array(new ArrayBuffer(binCount * 4));
        }
        this.preAnalyserL.getFloatFrequencyData(this.spectralFreqBinsDb);
        spectralFftBins = this.spectralFreqBinsDb;
      }
    }

    for (const band of state.bands) {
      const bn = this.bandNodes.find((n) => n.bandId === band.id);

      // 1. Live MIDI Pitch-Tracking EQ Band Frequency
      let effectiveFreqHz = Math.max(15, Math.min(sr * 0.48, band.freqHz));
      if (band.enabled && band.midiTrackEnabled && getTrackActiveMidiPitch) {
        hasActiveMod = true;
        const activePitch = getTrackActiveMidiPitch(band.midiSourceTrackId || 'self');
        if (activePitch !== null && Number.isFinite(activePitch)) {
          effectiveFreqHz = Math.max(
            15,
            Math.min(sr * 0.48, midiPitchToTrackedFreqHz(activePitch, band.midiHarmonicRatio ?? 1))
          );
          this.activeMidiFreqOverrides[band.id] = effectiveFreqHz;
        } else {
          delete this.activeMidiFreqOverrides[band.id];
        }
        if (bn) {
          const glideSec = Math.max(0.004, Math.min(0.25, (band.midiGlideMs ?? 18) / 1000));
          for (const node of [...bn.stagesL, ...bn.stagesR]) {
            node.frequency.setTargetAtTime(effectiveFreqHz, now, glideSec);
          }
        }
      } else if (this.activeMidiFreqOverrides[band.id] !== undefined) {
        delete this.activeMidiFreqOverrides[band.id];
      }

      // 2. Dynamic EQ + Pro-Q 4 Spectral Resonance Suppression
      if (!band.enabled || (!band.dynamicEnabled && !band.spectralEnabled)) {
        if (this.activeDynamicOffsets[band.id]) {
          this.activeDynamicOffsets[band.id] = 0;
        }
        continue;
      }
      hasActiveMod = true;
      const srcDb = getTrackRmsDb(band.sidechainTrackId || 'self');
      const prevEnv = this.dynamicEnvelopes.get(band.id) ?? -72;
      const attAlpha = Math.max(0.08, Math.min(0.95, 16 / Math.max(1, band.attackMs)));
      const relAlpha = Math.max(0.02, Math.min(0.6, 16 / Math.max(5, band.releaseMs)));
      const alpha = srcDb > prevEnv ? attAlpha : relAlpha;
      const envDb = prevEnv + (srcDb - prevEnv) * alpha;
      this.dynamicEnvelopes.set(band.id, envDb);

      let thresh = band.dynamicThresholdDb;
      if (band.autoThreshold) {
        const prevAuto = this.autoThreshEma.get(band.id) ?? -32;
        const nextAuto = prevAuto * 0.96 + envDb * 0.04;
        this.autoThreshEma.set(band.id, nextAuto);
        thresh = Math.max(-52, Math.min(-6, nextAuto + 2.5));
      }

      const overDb = Math.max(0, envDb - thresh);
      const ratioNorm = Math.min(1, overDb / 18);

      let spectralResFactor = 0;
      if (band.spectralEnabled && spectralFftBins) {
        spectralResFactor = computeSpectralResonanceFactor({
          fftMagDb: spectralFftBins,
          sampleRate: sr,
          targetHz: effectiveFreqHz,
          q: band.q,
          densityPct: band.spectralDensity,
        });
      }

      const dynOffset = band.spectralEnabled
        ? -Math.abs(Math.min(0, band.dynamicRangeDb) || -6) *
          Math.min(1, Math.max(ratioNorm * 0.55, spectralResFactor))
        : band.dynamicRangeDb * ratioNorm;

      this.activeDynamicOffsets[band.id] = dynOffset;

      if (bn && (band.shape === 'bell' || band.shape === 'lowshelf' || band.shape === 'highshelf')) {
        const sign = band.invertGain ? -1 : 1;
        const targetGain = Math.max(-30, Math.min(30, (band.gainDb + dynOffset) * sign));
        for (const node of bn.primaryGainNodes) {
          node.gain.setTargetAtTime(targetGain, now, 0.012);
        }
      }
    }
    return hasActiveMod;
  }

  public dispose() {
    try {
      this.preSplitter?.disconnect();
      this.postSplitter?.disconnect();
      this.input.disconnect();
      this.output.disconnect();
    } catch {
      // ignore cleanup errors
    }
  }
}
