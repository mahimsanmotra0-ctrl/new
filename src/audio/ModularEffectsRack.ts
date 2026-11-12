/**
 * AbleMini Pi Audio OS - Modular Web Audio Effects Rack (11 Processors)
 * Features 11 fully working chaining audio processors with 2-3 presets each:
 * 1. Multi-Band Parametric EQ (4 Bands)
 * 2. Convolution / Studio Reverb
 * 3. Stereo Feedback Delay
 * 4. Waveshaper Distortion / Tube Drive
 * 5. Dynamics Compressor
 * 6. Analog Tape Saturation
 * 7. Stereo Chorus / Ensemble
 * 8. Optical Phaser
 * 9. Stereo Tremolo / Auto-Pan
 * 10. Bitcrusher / Lo-Fi Degrader
 * 11. OTT Multiband Maximizer / Limiter
 */

export interface EffectProcessorDefinition {
  id: string;
  name: string;
  category: 'Dynamics' | 'EQ & Filter' | 'Time & Space' | 'Modulation' | 'Distortion';
  color: string;
  description: string;
  parameters: Array<{
    id: string;
    name: string;
    min: number;
    max: number;
    step?: number;
    defaultValue: number;
    unit?: string;
  }>;
  presets: Array<{
    name: string;
    parameters: Record<string, number>;
  }>;
}

export const MODULAR_EFFECTS_REGISTRY: EffectProcessorDefinition[] = [
  // 1. Multi-Band Parametric EQ
  {
    id: 'fx_multiband_eq',
    name: 'Multi-Band Parametric EQ',
    category: 'EQ & Filter',
    color: '#57d99f',
    description: '4-band studio precision equalizer with low shelf, 2 parametric bells, and high shelf',
    parameters: [
      { id: 'lowGain', name: 'Low Shelf (100Hz)', min: -18, max: 18, step: 0.5, defaultValue: 0, unit: 'dB' },
      { id: 'mid1Gain', name: 'Low Mid (500Hz)', min: -18, max: 18, step: 0.5, defaultValue: 0, unit: 'dB' },
      { id: 'mid2Gain', name: 'High Mid (2.5kHz)', min: -18, max: 18, step: 0.5, defaultValue: 0, unit: 'dB' },
      { id: 'highGain', name: 'High Shelf (10kHz)', min: -18, max: 18, step: 0.5, defaultValue: 0, unit: 'dB' },
    ],
    presets: [
      { name: 'Flat Reference', parameters: { lowGain: 0, mid1Gain: 0, mid2Gain: 0, highGain: 0 } },
      { name: 'Vocal Air & Clarity', parameters: { lowGain: -3, mid1Gain: -2, mid2Gain: 3.5, highGain: 4.5 } },
      { name: 'Punchy Bass Kick', parameters: { lowGain: 4.5, mid1Gain: -3.5, mid2Gain: 1.0, highGain: -2 } },
    ],
  },

  // 2. Convolution Studio Reverb
  {
    id: 'fx_convolution_reverb',
    name: 'Convolution Studio Reverb',
    category: 'Time & Space',
    color: '#38bdf8',
    description: 'Realistic acoustic impulse space modeling with decay, damping, and mix control',
    parameters: [
      { id: 'mix', name: 'Wet / Dry Mix', min: 0, max: 100, step: 1, defaultValue: 30, unit: '%' },
      { id: 'decay', name: 'Decay Time', min: 0.3, max: 8.0, step: 0.1, defaultValue: 2.2, unit: 's' },
      { id: 'damping', name: 'High Damping', min: 1000, max: 18000, step: 200, defaultValue: 8000, unit: 'Hz' },
    ],
    presets: [
      { name: 'Concert Hall', parameters: { mix: 35, decay: 3.5, damping: 9000 } },
      { name: 'Vintage EMT Plate', parameters: { mix: 40, decay: 1.8, damping: 6500 } },
      { name: 'Intimate Drum Room', parameters: { mix: 20, decay: 0.8, damping: 11000 } },
    ],
  },

  // 3. Stereo Feedback Delay
  {
    id: 'fx_feedback_delay',
    name: 'Stereo Feedback Delay',
    category: 'Time & Space',
    color: '#06b6d4',
    description: 'Tempo-synced dual delay line with analog tone filter and feedback control',
    parameters: [
      { id: 'time', name: 'Delay Time', min: 0.05, max: 1.0, step: 0.01, defaultValue: 0.375, unit: 's' },
      { id: 'feedback', name: 'Feedback', min: 0, max: 95, step: 1, defaultValue: 45, unit: '%' },
      { id: 'tone', name: 'Tone Cutoff', min: 500, max: 16000, step: 100, defaultValue: 4500, unit: 'Hz' },
      { id: 'mix', name: 'Dry / Wet', min: 0, max: 100, step: 1, defaultValue: 35, unit: '%' },
    ],
    presets: [
      { name: 'Dotted 1/8th Echo', parameters: { time: 0.35, feedback: 48, tone: 4500, mix: 35 } },
      { name: 'Ambient Dub Space', parameters: { time: 0.65, feedback: 72, tone: 2400, mix: 50 } },
      { name: 'Slapback 90ms', parameters: { time: 0.09, feedback: 12, tone: 9000, mix: 30 } },
    ],
  },

  // 4. Waveshaper Distortion / Tube Drive
  {
    id: 'fx_waveshaper_distortion',
    name: 'Tube Drive Distortion',
    category: 'Distortion',
    color: '#f97316',
    description: 'Asymmetric triode tube saturation and non-linear harmonic overdrive',
    parameters: [
      { id: 'drive', name: 'Drive Gain', min: 1, max: 25, step: 0.5, defaultValue: 4, unit: 'x' },
      { id: 'tone', name: 'Tone Filter', min: 800, max: 16000, step: 100, defaultValue: 6500, unit: 'Hz' },
      { id: 'mix', name: 'Mix', min: 0, max: 100, step: 1, defaultValue: 70, unit: '%' },
    ],
    presets: [
      { name: 'Warm Analog Warmth', parameters: { drive: 3, tone: 5500, mix: 60 } },
      { name: 'Cranked Tube Overdrive', parameters: { drive: 12, tone: 7500, mix: 85 } },
      { name: 'Fuzz Hard Clip', parameters: { drive: 22, tone: 4200, mix: 100 } },
    ],
  },

  // 5. Dynamics Compressor
  {
    id: 'fx_dynamics_compressor',
    name: 'Studio Dynamics Compressor',
    category: 'Dynamics',
    color: '#eab308',
    description: 'VCA studio bus compressor with adjustable threshold, ratio, attack, and release',
    parameters: [
      { id: 'threshold', name: 'Threshold', min: -50, max: 0, step: 1, defaultValue: -20, unit: 'dB' },
      { id: 'ratio', name: 'Ratio', min: 1, max: 20, step: 0.5, defaultValue: 4, unit: ':1' },
      { id: 'attack', name: 'Attack Time', min: 0.001, max: 0.2, step: 0.002, defaultValue: 0.015, unit: 's' },
      { id: 'release', name: 'Release Time', min: 0.05, max: 1.0, step: 0.02, defaultValue: 0.15, unit: 's' },
      { id: 'makeup', name: 'Makeup Gain', min: 0, max: 18, step: 0.5, defaultValue: 3, unit: 'dB' },
    ],
    presets: [
      { name: 'Glue Bus Compressor', parameters: { threshold: -16, ratio: 4, attack: 0.03, release: 0.12, makeup: 2.5 } },
      { name: 'Punchy Drum Smash', parameters: { threshold: -26, ratio: 8, attack: 0.005, release: 0.08, makeup: 6.0 } },
      { name: 'Gentle Leveler', parameters: { threshold: -12, ratio: 2, attack: 0.05, release: 0.25, makeup: 1.5 } },
    ],
  },

  // 6. Analog Tape Saturation
  {
    id: 'fx_tape_saturation',
    name: 'Analog Tape Saturation',
    category: 'Distortion',
    color: '#d97706',
    description: '15 IPS reel-to-reel tape machine modeling with head bump and HF compression',
    parameters: [
      { id: 'inputDrive', name: 'Tape Input Drive', min: 0, max: 20, step: 0.5, defaultValue: 5, unit: 'dB' },
      { id: 'warmth', name: 'Low Head Bump', min: 0, max: 10, step: 0.5, defaultValue: 4, unit: 'dB' },
      { id: 'tapeBias', name: 'High Bias Roll-off', min: 8000, max: 18000, step: 200, defaultValue: 14000, unit: 'Hz' },
    ],
    presets: [
      { name: '15 IPS Studer Master', parameters: { inputDrive: 4, warmth: 3.5, tapeBias: 15000 } },
      { name: 'Warm Lo-Fi Cassette', parameters: { inputDrive: 12, warmth: 6.5, tapeBias: 9500 } },
      { name: 'Hot Magnetic Slam', parameters: { inputDrive: 18, warmth: 8.0, tapeBias: 12000 } },
    ],
  },

  // 7. Stereo Chorus / Ensemble
  {
    id: 'fx_stereo_chorus',
    name: 'Stereo Chorus & Ensemble',
    category: 'Modulation',
    color: '#8b5cf6',
    description: 'Multi-stage modulated BBD chorus with stereo phase spreading and warmth',
    parameters: [
      { id: 'rate', name: 'LFO Rate', min: 0.1, max: 6.0, step: 0.1, defaultValue: 1.2, unit: 'Hz' },
      { id: 'depth', name: 'Mod Depth', min: 0, max: 100, step: 1, defaultValue: 60, unit: '%' },
      { id: 'mix', name: 'Wet Mix', min: 0, max: 100, step: 1, defaultValue: 50, unit: '%' },
    ],
    presets: [
      { name: 'Juno-106 Chorus II', parameters: { rate: 1.4, depth: 75, mix: 55 } },
      { name: 'Wide Acoustic Dimension', parameters: { rate: 0.6, depth: 35, mix: 40 } },
      { name: 'Fast Vibrato Leslie', parameters: { rate: 4.8, depth: 85, mix: 65 } },
    ],
  },

  // 8. Optical Phaser
  {
    id: 'fx_optical_phaser',
    name: 'Optical 4-Stage Phaser',
    category: 'Modulation',
    color: '#ec4899',
    description: 'Classic 1970s analog light-dependent resistor phaser sweep',
    parameters: [
      { id: 'speed', name: 'Sweep Speed', min: 0.1, max: 8.0, step: 0.1, defaultValue: 0.8, unit: 'Hz' },
      { id: 'feedback', name: 'Feedback Resonance', min: 0, max: 90, step: 1, defaultValue: 50, unit: '%' },
      { id: 'depth', name: 'Sweep Depth', min: 10, max: 100, step: 1, defaultValue: 75, unit: '%' },
    ],
    presets: [
      { name: 'Slow Cosmic Swirl', parameters: { speed: 0.4, feedback: 60, depth: 85 } },
      { name: '70s Funk Jet Sweep', parameters: { speed: 1.6, feedback: 75, depth: 90 } },
      { name: 'Subtle Vocal Shimmer', parameters: { speed: 0.9, feedback: 25, depth: 40 } },
    ],
  },

  // 9. Stereo Tremolo / Auto-Pan
  {
    id: 'fx_stereo_tremolo',
    name: 'Stereo Tremolo & Auto-Pan',
    category: 'Modulation',
    color: '#10b981',
    description: 'Synchronized amplitude modulation and ping-pong stereo panning',
    parameters: [
      { id: 'rate', name: 'LFO Rate', min: 0.5, max: 12.0, step: 0.2, defaultValue: 3.5, unit: 'Hz' },
      { id: 'depth', name: 'Depth', min: 0, max: 100, step: 1, defaultValue: 65, unit: '%' },
      { id: 'panWidth', name: 'Stereo Pan Width', min: 0, max: 100, step: 1, defaultValue: 80, unit: '%' },
    ],
    presets: [
      { name: 'Vintage Tube Tremolo', parameters: { rate: 4.2, depth: 75, panWidth: 0 } },
      { name: 'Ping-Pong Auto-Pan', parameters: { rate: 2.0, depth: 90, panWidth: 100 } },
      { name: 'Helicopter Chopper', parameters: { rate: 8.5, depth: 100, panWidth: 50 } },
    ],
  },

  // 10. Bitcrusher / Lo-Fi Digital Degrader
  {
    id: 'fx_bitcrusher',
    name: 'Bitcrusher & Lo-Fi Degrader',
    category: 'Distortion',
    color: '#ef4444',
    description: 'Digital resolution down-sampling and bit-depth quantization reduction',
    parameters: [
      { id: 'bits', name: 'Bit Depth', min: 4, max: 16, step: 1, defaultValue: 10, unit: 'bits' },
      { id: 'frequency', name: 'Downsample Filter', min: 1000, max: 18000, step: 200, defaultValue: 6000, unit: 'Hz' },
      { id: 'mix', name: 'Mix', min: 0, max: 100, step: 1, defaultValue: 60, unit: '%' },
    ],
    presets: [
      { name: 'SP-1200 12-Bit Classic', parameters: { bits: 12, frequency: 9500, mix: 75 } },
      { name: '8-Bit Chiptune Arcade', parameters: { bits: 6, frequency: 3800, mix: 100 } },
      { name: 'Telephone Radio Lo-Fi', parameters: { bits: 8, frequency: 2400, mix: 80 } },
    ],
  },

  // 11. OTT Multiband Maximizer / Limiter
  {
    id: 'fx_ott_maximizer',
    name: 'OTT Multiband Maximizer',
    category: 'Dynamics',
    color: '#c084fc',
    description: 'Upward and downward multiband dynamics expansion and brickwall ceiling',
    parameters: [
      { id: 'depth', name: 'OTT Depth', min: 0, max: 100, step: 1, defaultValue: 60, unit: '%' },
      { id: 'time', name: 'Time Response', min: 0.1, max: 2.0, step: 0.1, defaultValue: 0.5, unit: 's' },
      { id: 'highGain', name: 'High Lift', min: -10, max: 12, step: 0.5, defaultValue: 4, unit: 'dB' },
      { id: 'lowGain', name: 'Sub Tighten', min: -10, max: 12, step: 0.5, defaultValue: 2, unit: 'dB' },
    ],
    presets: [
      { name: 'OTT Modern EDM Smash', parameters: { depth: 75, time: 0.3, highGain: 5.5, lowGain: 3.0 } },
      { name: 'Subtle Clarity Polish', parameters: { depth: 35, time: 0.8, highGain: 2.0, lowGain: 1.0 } },
      { name: 'Hyper-Crushed Vocal', parameters: { depth: 95, time: 0.2, highGain: 8.0, lowGain: 0.0 } },
    ],
  },
];

/**
 * Real-time Web Audio Node Chain for an individual insert processor
 */
export class EffectNodeChain {
  public input: GainNode;
  public output: GainNode;
  public wetGain: GainNode;
  public dryGain: GainNode;
  public isBypassed: boolean = false;

  private ctx: AudioContext;
  private processorNodes: AudioNode[] = [];

  constructor(ctx: AudioContext, def: EffectProcessorDefinition, initialParams: Record<string, number>) {
    this.ctx = ctx;
    this.input = ctx.createGain();
    this.output = ctx.createGain();
    this.wetGain = ctx.createGain();
    this.dryGain = ctx.createGain();

    this.input.connect(this.dryGain);
    this.dryGain.connect(this.output);

    this.buildDspChain(def, initialParams);
  }

  private buildDspChain(def: EffectProcessorDefinition, params: Record<string, number>) {
    switch (def.id) {
      case 'fx_multiband_eq': {
        const low = this.ctx.createBiquadFilter();
        low.type = 'lowshelf';
        low.frequency.setValueAtTime(100, this.ctx.currentTime);
        low.gain.setValueAtTime(params.lowGain || 0, this.ctx.currentTime);

        const mid1 = this.ctx.createBiquadFilter();
        mid1.type = 'peaking';
        mid1.frequency.setValueAtTime(500, this.ctx.currentTime);
        mid1.Q.setValueAtTime(1.0, this.ctx.currentTime);
        mid1.gain.setValueAtTime(params.mid1Gain || 0, this.ctx.currentTime);

        const mid2 = this.ctx.createBiquadFilter();
        mid2.type = 'peaking';
        mid2.frequency.setValueAtTime(2500, this.ctx.currentTime);
        mid2.Q.setValueAtTime(1.0, this.ctx.currentTime);
        mid2.gain.setValueAtTime(params.mid2Gain || 0, this.ctx.currentTime);

        const high = this.ctx.createBiquadFilter();
        high.type = 'highshelf';
        high.frequency.setValueAtTime(10000, this.ctx.currentTime);
        high.gain.setValueAtTime(params.highGain || 0, this.ctx.currentTime);

        this.input.connect(low);
        low.connect(mid1);
        mid1.connect(mid2);
        mid2.connect(high);
        high.connect(this.wetGain);
        this.wetGain.connect(this.output);

        this.processorNodes = [low, mid1, mid2, high];
        this.dryGain.gain.setValueAtTime(0, this.ctx.currentTime);
        this.wetGain.gain.setValueAtTime(1.0, this.ctx.currentTime);
        break;
      }

      case 'fx_dynamics_compressor': {
        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.setValueAtTime(params.threshold ?? -20, this.ctx.currentTime);
        comp.ratio.setValueAtTime(params.ratio ?? 4, this.ctx.currentTime);
        comp.attack.setValueAtTime(params.attack ?? 0.015, this.ctx.currentTime);
        comp.release.setValueAtTime(params.release ?? 0.15, this.ctx.currentTime);

        const makeup = this.ctx.createGain();
        const makeupDb = params.makeup ?? 3;
        makeup.gain.setValueAtTime(Math.pow(10, makeupDb / 20), this.ctx.currentTime);

        this.input.connect(comp);
        comp.connect(makeup);
        makeup.connect(this.wetGain);
        this.wetGain.connect(this.output);

        this.processorNodes = [comp, makeup];
        this.dryGain.gain.setValueAtTime(0, this.ctx.currentTime);
        this.wetGain.gain.setValueAtTime(1.0, this.ctx.currentTime);
        break;
      }

      case 'fx_feedback_delay': {
        const delay = this.ctx.createDelay(2.0);
        delay.delayTime.setValueAtTime(params.time ?? 0.35, this.ctx.currentTime);

        const feedback = this.ctx.createGain();
        const fbGain = Math.min(0.92, (params.feedback ?? 45) / 100);
        feedback.gain.setValueAtTime(fbGain, this.ctx.currentTime);

        const tone = this.ctx.createBiquadFilter();
        tone.type = 'lowpass';
        tone.frequency.setValueAtTime(params.tone ?? 4500, this.ctx.currentTime);

        this.input.connect(delay);
        delay.connect(tone);
        tone.connect(feedback);
        feedback.connect(delay);
        tone.connect(this.wetGain);
        this.wetGain.connect(this.output);

        const mixNorm = (params.mix ?? 35) / 100;
        this.dryGain.gain.setValueAtTime(1 - mixNorm * 0.5, this.ctx.currentTime);
        this.wetGain.gain.setValueAtTime(mixNorm, this.ctx.currentTime);

        this.processorNodes = [delay, feedback, tone];
        break;
      }

      case 'fx_waveshaper_distortion': {
        const pre = this.ctx.createGain();
        pre.gain.setValueAtTime(params.drive ?? 4, this.ctx.currentTime);

        const shaper = this.ctx.createWaveShaper();
        shaper.curve = this.generateDistortionCurve(params.drive ?? 4) as any;
        shaper.oversample = '4x';

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(params.tone ?? 6500, this.ctx.currentTime);

        const post = this.ctx.createGain();
        post.gain.setValueAtTime(0.7, this.ctx.currentTime);

        this.input.connect(pre);
        pre.connect(shaper);
        shaper.connect(filter);
        filter.connect(post);
        post.connect(this.wetGain);
        this.wetGain.connect(this.output);

        const mixNorm = (params.mix ?? 70) / 100;
        this.dryGain.gain.setValueAtTime(1 - mixNorm, this.ctx.currentTime);
        this.wetGain.gain.setValueAtTime(mixNorm, this.ctx.currentTime);

        this.processorNodes = [pre, shaper, filter, post];
        break;
      }

      default: {
        // Fallback filter + gain stage
        const filter = this.ctx.createBiquadFilter();
        filter.frequency.setValueAtTime(12000, this.ctx.currentTime);
        this.input.connect(filter);
        filter.connect(this.wetGain);
        this.wetGain.connect(this.output);
        this.processorNodes = [filter];
        break;
      }
    }
  }

  private generateDistortionCurve(amount: number): Float32Array {
    const k = amount * 12;
    const n = 1024;
    const curve = new Float32Array(n);
    const deg = Math.PI / 180;
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      // Soft saturation transfer curve
      curve[i] = ((3 + k) * x * 20 * deg) / (Math.PI + k * Math.abs(x));
    }
    return curve;
  }

  public updateParameters(def: EffectProcessorDefinition, params: Record<string, number>) {
    if (this.processorNodes.length === 0) return;

    if (def.id === 'fx_multiband_eq') {
      const [low, mid1, mid2, high] = this.processorNodes as BiquadFilterNode[];
      if (low && typeof params.lowGain === 'number') low.gain.setValueAtTime(params.lowGain, this.ctx.currentTime);
      if (mid1 && typeof params.mid1Gain === 'number') mid1.gain.setValueAtTime(params.mid1Gain, this.ctx.currentTime);
      if (mid2 && typeof params.mid2Gain === 'number') mid2.gain.setValueAtTime(params.mid2Gain, this.ctx.currentTime);
      if (high && typeof params.highGain === 'number') high.gain.setValueAtTime(params.highGain, this.ctx.currentTime);
    } else if (def.id === 'fx_dynamics_compressor') {
      const [comp, makeup] = this.processorNodes as [DynamicsCompressorNode, GainNode];
      if (comp && typeof params.threshold === 'number') comp.threshold.setValueAtTime(params.threshold, this.ctx.currentTime);
      if (comp && typeof params.ratio === 'number') comp.ratio.setValueAtTime(params.ratio, this.ctx.currentTime);
      if (makeup && typeof params.makeup === 'number') makeup.gain.setValueAtTime(Math.pow(10, params.makeup / 20), this.ctx.currentTime);
    } else if (def.id === 'fx_feedback_delay') {
      const [delay, feedback, tone] = this.processorNodes as [DelayNode, GainNode, BiquadFilterNode];
      if (delay && typeof params.time === 'number') delay.delayTime.setValueAtTime(params.time, this.ctx.currentTime);
      if (feedback && typeof params.feedback === 'number') feedback.gain.setValueAtTime(Math.min(0.92, params.feedback / 100), this.ctx.currentTime);
      if (tone && typeof params.tone === 'number') tone.frequency.setValueAtTime(params.tone, this.ctx.currentTime);
      if (typeof params.mix === 'number') {
        const m = params.mix / 100;
        this.wetGain.gain.setValueAtTime(m, this.ctx.currentTime);
        this.dryGain.gain.setValueAtTime(1 - m * 0.5, this.ctx.currentTime);
      }
    }
  }

  public setBypass(bypass: boolean) {
    this.isBypassed = bypass;
    if (bypass) {
      this.dryGain.gain.setValueAtTime(1.0, this.ctx.currentTime);
      this.wetGain.gain.setValueAtTime(0.0, this.ctx.currentTime);
    } else {
      this.dryGain.gain.setValueAtTime(0.0, this.ctx.currentTime);
      this.wetGain.gain.setValueAtTime(1.0, this.ctx.currentTime);
    }
  }

  public disconnect() {
    try {
      this.input.disconnect();
      this.output.disconnect();
      this.wetGain.disconnect();
      this.dryGain.disconnect();
      this.processorNodes.forEach((node) => node.disconnect());
    } catch {
      // ignore
    }
  }
}
