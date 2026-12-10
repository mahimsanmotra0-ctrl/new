import type { KeyInstrumentId, KeyInstrumentSettings } from '../types/daw';
import type { KeyInstrumentCatalogItem } from './keyInstruments';
import type {
  AbleReelEnvelopeState,
  AbleReelFilterMode,
  AbleReelFilterState,
  AbleReelFxModule,
  AbleReelLfoNode,
  AbleReelLfoPresetShape,
  AbleReelModCurvePoint,
  AbleReelModLink,
  AbleReelModSourceId,
  AbleReelModTargetId,
  AbleReelPreset,
  AbleReelPresetCategory,
  AbleReelRandomState,
  AbleReelWarpMode,
  AbleReelWavetableBank,
  AbleReelWavetableKeyframe,
} from '../types/ableReelPro';

export function isAbleReelProInstrumentId(id?: KeyInstrumentId): id is 'able_reel_pro' {
  return id === 'able_reel_pro';
}

export const ABLE_REEL_PRO_CATALOG_ITEM: KeyInstrumentCatalogItem = {
  id: 'able_reel_pro',
  group: 'Group C: Synths & Leads',
  name: 'AbleReel Pro',
  subtitle: 'Rust ReelSynth Engine · 256-Frame 3D WT · SVF · Bezier Matrix',
  instrumentType: 'synth',
  waveform: 'sawtooth',
  attack: 0.012,
  release: 0.48,
  filterCutoff: 4200,
  color: '#38bdf8',
  badgeColor: '#0284c7',
};

export const ABLE_REEL_WARP_MODES: AbleReelWarpMode[] = [
  'None',
  'Sync',
  'Bend +',
  'Bend -',
  'PWM',
  'FM Osc B',
  'RM',
  'Formant',
  'Quantize',
];

export const ABLE_REEL_FILTER_MODES: AbleReelFilterMode[] = [
  'SVF Morph',
  'LP 12dB',
  'LP 24dB',
  'BP 12dB',
  'BP 24dB',
  'HP 12dB',
  'HP 24dB',
  'Notch',
  'Comb',
  'Formant',
];

export const ABLE_REEL_TEMPO_RATES: string[] = [
  '1/32',
  '1/16T',
  '1/16',
  '1/8T',
  '1/8',
  '1/4T',
  '1/4',
  '1/2',
  '1/1',
  '2 Bars',
  '4 Bars',
  '8 Bars',
];

export const ABLE_REEL_MOD_SOURCES: Array<{
  id: AbleReelModSourceId;
  label: string;
  shortLabel: string;
  color: string;
  group: 'env' | 'lfo' | 'rnd' | 'macro' | 'midi';
}> = [
  { id: 'env_1', label: 'ENV 1 (Amp)', shortLabel: 'ENV 1', color: '#38bdf8', group: 'env' },
  { id: 'env_2', label: 'ENV 2 (Mod)', shortLabel: 'ENV 2', color: '#a78bfa', group: 'env' },
  { id: 'env_3', label: 'ENV 3 (Aux)', shortLabel: 'ENV 3', color: '#f59e0b', group: 'env' },
  { id: 'lfo_1', label: 'LFO 1', shortLabel: 'LFO 1', color: '#22d3ee', group: 'lfo' },
  { id: 'lfo_2', label: 'LFO 2', shortLabel: 'LFO 2', color: '#c084fc', group: 'lfo' },
  { id: 'lfo_3', label: 'LFO 3', shortLabel: 'LFO 3', color: '#fbbf24', group: 'lfo' },
  { id: 'lfo_4', label: 'LFO 4', shortLabel: 'LFO 4', color: '#57d99f', group: 'lfo' },
  { id: 'rnd_1', label: 'RND 1', shortLabel: 'RND 1', color: '#f472b6', group: 'rnd' },
  { id: 'rnd_2', label: 'RND 2', shortLabel: 'RND 2', color: '#fb923c', group: 'rnd' },
  { id: 'macro_1', label: 'Macro 1', shortLabel: 'M1', color: '#38bdf8', group: 'macro' },
  { id: 'macro_2', label: 'Macro 2', shortLabel: 'M2', color: '#a78bfa', group: 'macro' },
  { id: 'macro_3', label: 'Macro 3', shortLabel: 'M3', color: '#f59e0b', group: 'macro' },
  { id: 'macro_4', label: 'Macro 4', shortLabel: 'M4', color: '#57d99f', group: 'macro' },
  { id: 'vel', label: 'Velocity', shortLabel: 'VEL', color: '#67e8f9', group: 'midi' },
  { id: 'mod', label: 'Mod Wheel', shortLabel: 'MOD', color: '#c4b5fd', group: 'midi' },
  { id: 'note', label: 'Note Key', shortLabel: 'NOTE', color: '#fcd34d', group: 'midi' },
  { id: 'aftertouch', label: 'Aftertouch', shortLabel: 'AT', color: '#6ee7b7', group: 'midi' },
];

export const ABLE_REEL_MOD_SOURCE_MAP: Record<
  AbleReelModSourceId,
  { id: AbleReelModSourceId; label: string; shortLabel: string; color: string; group: string }
> = Object.fromEntries(ABLE_REEL_MOD_SOURCES.map((s) => [s.id, s])) as Record<
  AbleReelModSourceId,
  { id: AbleReelModSourceId; label: string; shortLabel: string; color: string; group: string }
>;

export const ABLE_REEL_MOD_TARGETS: Record<AbleReelModTargetId, string> = {
  oscA_wtPos: 'Osc A WT Pos',
  oscA_warp: 'Osc A Warp',
  oscA_detune: 'Osc A Detune',
  oscA_spread: 'Osc A Stereo Width',
  oscA_phase: 'Osc A Phase',
  oscA_pan: 'Osc A Pan',
  oscA_level: 'Osc A Level',
  oscA_fine: 'Osc A Fine Tune',
  oscB_wtPos: 'Osc B WT Pos',
  oscB_warp: 'Osc B Warp',
  oscB_detune: 'Osc B Detune',
  oscB_spread: 'Osc B Stereo Width',
  oscB_phase: 'Osc B Phase',
  oscB_pan: 'Osc B Pan',
  oscB_level: 'Osc B Level',
  oscB_fine: 'Osc B Fine Tune',
  sub_level: 'Sub / Noise Level',
  sub_tone: 'Sub / Noise Tone',
  sub_pan: 'Sub / Noise Pan',
  filter_cutoff: 'SVF Cutoff',
  filter_res: 'SVF Resonance',
  filter_drive: 'SVF Drive',
  filter_morph: 'SVF Morph',
  filter_pan: 'SVF Pan',
  lfo1_rate: 'LFO 1 Rate',
  lfo2_rate: 'LFO 2 Rate',
  master_gain: 'Master Output',
  glide_ms: 'Glide Time',
  fx_chorus_mix: 'FX Chorus Mix',
  fx_ott_mix: 'FX OTT Mix',
  fx_dist_mix: 'FX Distortion Mix',
  fx_delay_mix: 'FX Delay Mix',
  fx_reverb_mix: 'FX Reverb Mix',
  fx_eq_mix: 'FX EQ Mix',
};

export const LFO_PRESET_SHAPES: Record<AbleReelLfoPresetShape, AbleReelLfoNode[]> = {
  Sine: [
    { x: 0, y: 0.5, curve: 0.35 },
    { x: 0.25, y: 0.96, curve: -0.35 },
    { x: 0.5, y: 0.5, curve: -0.35 },
    { x: 0.75, y: 0.04, curve: 0.35 },
    { x: 1, y: 0.5, curve: 0 },
  ],
  Triangle: [
    { x: 0, y: 0.02, curve: 0 },
    { x: 0.5, y: 0.98, curve: 0 },
    { x: 1, y: 0.02, curve: 0 },
  ],
  'Saw Up': [
    { x: 0, y: 0.02, curve: 0 },
    { x: 0.96, y: 0.98, curve: 0 },
    { x: 1, y: 0.02, curve: 0 },
  ],
  'Saw Down': [
    { x: 0, y: 0.98, curve: 0.35 },
    { x: 1, y: 0.02, curve: 0 },
  ],
  Square: [
    { x: 0, y: 0.94, curve: 0 },
    { x: 0.49, y: 0.94, curve: 0 },
    { x: 0.5, y: 0.06, curve: 0 },
    { x: 0.99, y: 0.06, curve: 0 },
    { x: 1, y: 0.94, curve: 0 },
  ],
  Ramp: [
    { x: 0, y: 0.04, curve: -0.55 },
    { x: 0.88, y: 0.98, curve: 0 },
    { x: 1, y: 0.04, curve: 0 },
  ],
  'Step Arp': [
    { x: 0, y: 0.2, curve: 0 },
    { x: 0.24, y: 0.2, curve: 0 },
    { x: 0.25, y: 0.55, curve: 0 },
    { x: 0.49, y: 0.55, curve: 0 },
    { x: 0.5, y: 0.92, curve: 0 },
    { x: 0.74, y: 0.92, curve: 0 },
    { x: 0.75, y: 0.4, curve: 0 },
    { x: 1, y: 0.4, curve: 0 },
  ],
  'Sample & Hold': [
    { x: 0, y: 0.78, curve: 0 },
    { x: 0.19, y: 0.78, curve: 0 },
    { x: 0.2, y: 0.22, curve: 0 },
    { x: 0.39, y: 0.22, curve: 0 },
    { x: 0.4, y: 0.91, curve: 0 },
    { x: 0.59, y: 0.91, curve: 0 },
    { x: 0.6, y: 0.44, curve: 0 },
    { x: 0.79, y: 0.44, curve: 0 },
    { x: 0.8, y: 0.14, curve: 0 },
    { x: 1, y: 0.14, curve: 0 },
  ],
};

// ============================================================================
// WAVETABLE HARMONICS & 256-FRAME BANK GENERATION
// ============================================================================

export const WT_FRAME_SAMPLES = 128;
export const WT_HARMONIC_BINS = 64;

export function samplesToHarmonics(samples: number[], bins: number = WT_HARMONIC_BINS): number[] {
  const n = samples.length || 1;
  const out = new Array<number>(bins).fill(0);
  let maxMag = 0.0001;
  for (let h = 1; h <= bins; h++) {
    let re = 0;
    let im = 0;
    const freq = (2 * Math.PI * h) / n;
    for (let i = 0; i < n; i++) {
      const ang = freq * i;
      re += samples[i] * Math.cos(ang);
      im -= samples[i] * Math.sin(ang);
    }
    const mag = (2 / n) * Math.hypot(re, im);
    out[h - 1] = mag;
    if (mag > maxMag) maxMag = mag;
  }
  const normScale = maxMag > 1 ? 1 / maxMag : 1;
  for (let i = 0; i < bins; i++) {
    out[i] = Math.min(1, Math.max(0, Number((out[i] * normScale).toFixed(4))));
  }
  return out;
}

export function harmonicsToSamples(
  harmonics: number[],
  sampleCount: number = WT_FRAME_SAMPLES
): number[] {
  const out = new Array<number>(sampleCount).fill(0);
  const bins = Math.min(WT_HARMONIC_BINS, harmonics.length);
  let peak = 0.0001;
  for (let i = 0; i < sampleCount; i++) {
    const phase = (i / sampleCount) * Math.PI * 2;
    let sum = 0;
    for (let h = 0; h < bins; h++) {
      const amp = harmonics[h];
      if (amp > 0.0005) {
        sum += amp * Math.sin(phase * (h + 1));
      }
    }
    out[i] = sum;
    if (Math.abs(sum) > peak) peak = Math.abs(sum);
  }
  const scale = peak > 1 ? 1 / peak : 1;
  for (let i = 0; i < sampleCount; i++) {
    out[i] = Number((out[i] * scale).toFixed(4));
  }
  return out;
}

function buildKeyframe(frameIndex: number, generator: (phase01: number) => number): AbleReelWavetableKeyframe {
  const samples = new Array<number>(WT_FRAME_SAMPLES);
  for (let i = 0; i < WT_FRAME_SAMPLES; i++) {
    const p = i / WT_FRAME_SAMPLES;
    samples[i] = Math.max(-1, Math.min(1, Number(generator(p).toFixed(4))));
  }
  return {
    frameIndex: Math.max(0, Math.min(255, Math.round(frameIndex))),
    samples,
    harmonics: samplesToHarmonics(samples),
  };
}

export const BUILTIN_WAVETABLE_BANKS: AbleReelWavetableBank[] = [
  {
    id: 'wt_basic_shapes',
    name: 'Basic Shapes',
    author: 'ReelSynth Core',
    sourceFormat: 'builtin',
    frameCount: 256,
    keyframes: [
      buildKeyframe(0, (p) => Math.sin(p * Math.PI * 2)),
      buildKeyframe(85, (p) => (2 / Math.PI) * Math.asin(Math.sin(p * Math.PI * 2))),
      buildKeyframe(170, (p) => 1 - 2 * p),
      buildKeyframe(255, (p) => (p < 0.5 ? 0.92 : -0.92)),
    ],
  },
  {
    id: 'wt_analog_saw_sq',
    name: 'Analog Saw-Square',
    author: 'ReelSynth Core',
    sourceFormat: 'builtin',
    frameCount: 256,
    keyframes: [
      buildKeyframe(0, (p) => Math.tanh(Math.sin(p * Math.PI * 2) * 1.45)),
      buildKeyframe(90, (p) => 0.72 * (1 - 2 * p) + 0.28 * Math.sin(p * Math.PI * 4)),
      buildKeyframe(180, (p) => {
        const saw = 1 - 2 * p;
        const sq = p < 0.5 ? 0.9 : -0.9;
        return saw * 0.5 + sq * 0.5;
      }),
      buildKeyframe(255, (p) => (p < 0.28 ? 0.94 : -0.94)),
    ],
  },
  {
    id: 'wt_vocal_formant',
    name: 'Vocal Formant',
    author: 'ReelSynth Core',
    sourceFormat: 'builtin',
    frameCount: 256,
    keyframes: [
      buildKeyframe(0, (p) => 0.65 * Math.sin(p * Math.PI * 2) + 0.35 * Math.sin(p * Math.PI * 6)),
      buildKeyframe(85, (p) => 0.5 * Math.sin(p * Math.PI * 2) + 0.35 * Math.sin(p * Math.PI * 10) + 0.25 * Math.cos(p * Math.PI * 16)),
      buildKeyframe(170, (p) => 0.45 * Math.sin(p * Math.PI * 2) + 0.4 * Math.sin(p * Math.PI * 14) + 0.25 * Math.sin(p * Math.PI * 22)),
      buildKeyframe(255, (p) => 0.6 * Math.sin(p * Math.PI * 4) + 0.4 * Math.sin(p * Math.PI * 18) * Math.exp(-p * 1.5)),
    ],
  },
  {
    id: 'wt_metallic_fm',
    name: 'Metallic FM',
    author: 'ReelSynth Core',
    sourceFormat: 'builtin',
    frameCount: 256,
    keyframes: [
      buildKeyframe(0, (p) => Math.sin(p * Math.PI * 2 + 0.6 * Math.sin(p * Math.PI * 6))),
      buildKeyframe(85, (p) => Math.sin(p * Math.PI * 2 + 1.8 * Math.sin(p * Math.PI * 10))),
      buildKeyframe(170, (p) => Math.sin(p * Math.PI * 4 + 2.6 * Math.sin(p * Math.PI * 14))),
      buildKeyframe(255, (p) => Math.sin(p * Math.PI * 6 + 3.4 * Math.cos(p * Math.PI * 22))),
    ],
  },
  {
    id: 'wt_sub_harmonic',
    name: 'Sub Harmonic',
    author: 'ReelSynth Core',
    sourceFormat: 'builtin',
    frameCount: 256,
    keyframes: [
      buildKeyframe(0, (p) => Math.sin(p * Math.PI * 2)),
      buildKeyframe(85, (p) => 0.78 * Math.sin(p * Math.PI * 2) + 0.24 * Math.sin(p * Math.PI * 4)),
      buildKeyframe(170, (p) => 0.68 * Math.sin(p * Math.PI * 2) + 0.32 * Math.sin(p * Math.PI * 6) + 0.14 * Math.sin(p * Math.PI * 8)),
      buildKeyframe(255, (p) => Math.tanh(1.8 * Math.sin(p * Math.PI * 2) + 0.7 * Math.sin(p * Math.PI * 6))),
    ],
  },
];

export function resolveWavetableBank(
  bankId: string,
  customBanks: AbleReelWavetableBank[] = []
): AbleReelWavetableBank {
  return (
    customBanks.find((b) => b.id === bankId) ||
    BUILTIN_WAVETABLE_BANKS.find((b) => b.id === bankId) ||
    BUILTIN_WAVETABLE_BANKS[0]
  );
}

/**
 * Evaluates a warped 128-sample waveform and 64-bin harmonic snapshot for any fractional frame in [0..255].
 */
export function evaluateWavetableFrame(
  bank: AbleReelWavetableBank,
  framePos: number,
  warpMode: AbleReelWarpMode = 'None',
  warpAmount: number = 0,
  fmModSamples?: number[]
): { samples: number[]; harmonics: number[] } {
  const clampedPos = Math.max(0, Math.min(255, framePos));
  const sorted = [...bank.keyframes].sort((a, b) => a.frameIndex - b.frameIndex);
  if (sorted.length === 0) {
    const fallback = new Array<number>(WT_FRAME_SAMPLES).fill(0);
    return { samples: fallback, harmonics: new Array<number>(WT_HARMONIC_BINS).fill(0) };
  }

  let left = sorted[0];
  let right = sorted[sorted.length - 1];
  for (let i = 0; i < sorted.length - 1; i++) {
    if (clampedPos >= sorted[i].frameIndex && clampedPos <= sorted[i + 1].frameIndex) {
      left = sorted[i];
      right = sorted[i + 1];
      break;
    }
  }
  if (clampedPos <= sorted[0].frameIndex) {
    left = sorted[0];
    right = sorted[0];
  } else if (clampedPos >= sorted[sorted.length - 1].frameIndex) {
    left = sorted[sorted.length - 1];
    right = sorted[sorted.length - 1];
  }

  const span = Math.max(0.0001, right.frameIndex - left.frameIndex);
  const t = left === right ? 0 : Math.max(0, Math.min(1, (clampedPos - left.frameIndex) / span));

  const n = WT_FRAME_SAMPLES;
  const baseSamples = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    const a = left.samples[i] ?? 0;
    const b = right.samples[i] ?? a;
    baseSamples[i] = a * (1 - t) + b * t;
  }

  const warp = Math.max(0, Math.min(100, warpAmount)) / 100;
  if (warpMode === 'None' || warp <= 0.001) {
    return {
      samples: baseSamples,
      harmonics: samplesToHarmonics(baseSamples),
    };
  }

  const sampleLinear = (p01: number) => {
    const wrapped = ((p01 % 1) + 1) % 1;
    const idxF = wrapped * n;
    const i0 = Math.floor(idxF) % n;
    const i1 = (i0 + 1) % n;
    const frac = idxF - Math.floor(idxF);
    return baseSamples[i0] * (1 - frac) + baseSamples[i1] * frac;
  };

  const warped = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    const raw = i / n;
    let p = raw;
    let val = 0;

    switch (warpMode) {
      case 'Sync': {
        p = (raw * (1 + warp * 3.5)) % 1;
        val = sampleLinear(p);
        break;
      }
      case 'Bend +': {
        p = Math.pow(raw, 1 / (1 + warp * 2.6));
        val = sampleLinear(p);
        break;
      }
      case 'Bend -': {
        p = Math.pow(raw, 1 + warp * 2.6);
        val = sampleLinear(p);
        break;
      }
      case 'PWM': {
        const duty = Math.max(0.08, 0.5 - warp * 0.4);
        p =
          raw < duty
            ? (raw / duty) * 0.5
            : 0.5 + ((raw - duty) / Math.max(0.05, 1 - duty)) * 0.5;
        val = sampleLinear(p);
        break;
      }
      case 'FM Osc B': {
        const modVal = fmModSamples ? fmModSamples[i % fmModSamples.length] : Math.sin(raw * Math.PI * 6);
        p = raw + warp * 0.34 * modVal;
        val = sampleLinear(p);
        break;
      }
      case 'RM': {
        const modVal = fmModSamples ? fmModSamples[i % fmModSamples.length] : Math.sin(raw * Math.PI * 4);
        val = sampleLinear(raw) * ((1 - warp) + warp * modVal);
        break;
      }
      case 'Formant': {
        const mult = 1 + warp * 3.0;
        const win = 0.5 * (1 - Math.cos(raw * Math.PI * 2));
        val = sampleLinear((raw * mult) % 1) * (0.4 + 0.6 * win);
        break;
      }
      case 'Quantize': {
        const steps = Math.max(3, Math.round(32 - warp * 27));
        const rawVal = sampleLinear(raw);
        val = Math.round(rawVal * steps) / steps;
        break;
      }
      default:
        val = sampleLinear(raw);
    }

    warped[i] = Math.max(-1, Math.min(1, Number(val.toFixed(4))));
  }

  return {
    samples: warped,
    harmonics: samplesToHarmonics(warped),
  };
}

// ============================================================================
// FILTER, ENVELOPE, LFO & MOD MATRIX CURVE MATH
// ============================================================================

export function computeSvfFrequencyResponse(
  filter: Pick<AbleReelFilterState, 'mode' | 'cutoffHz' | 'resonance' | 'drive' | 'morph'>,
  bins: number = 96
): number[] {
  const n = Math.max(24, bins);
  const minLog = Math.log10(20);
  const maxLog = Math.log10(20000);
  const cutLog = Math.log10(Math.max(20, Math.min(20000, filter.cutoffHz)));
  const res = Math.max(0, Math.min(100, filter.resonance)) / 100;
  const drive = (Math.max(0, Math.min(100, filter.drive)) / 100) * 0.14;
  const morph = Math.max(0, Math.min(100, filter.morph)) / 100;
  const out = new Array<number>(n);

  const lp = (d: number, steep: number) => 1 / (1 + Math.exp(d * steep));
  const hp = (d: number, steep: number) => 1 / (1 + Math.exp(-d * steep));
  const bp = (d: number, bw: number) => Math.exp(-Math.pow(d / Math.max(0.06, bw), 2));

  for (let i = 0; i < n; i++) {
    const fLog = minLog + (i / (n - 1)) * (maxLog - minLog);
    const d = fLog - cutLog;
    let mag = 0.5;

    switch (filter.mode) {
      case 'SVF Morph': {
        const lVal = lp(d, 7.2);
        const bVal = bp(d, 0.28 - res * 0.16);
        const hVal = hp(d, 7.2);
        if (morph < 0.5) {
          const m = morph * 2;
          mag = lVal * (1 - m) + bVal * m;
        } else {
          const m = (morph - 0.5) * 2;
          mag = bVal * (1 - m) + hVal * m;
        }
        mag += res * 0.54 * Math.exp(-Math.pow(d / 0.11, 2));
        break;
      }
      case 'LP 12dB':
        mag = lp(d, 4.8) + res * 0.44 * Math.exp(-Math.pow(d / 0.14, 2));
        break;
      case 'LP 24dB':
        mag = lp(d, 8.6) + res * 0.58 * Math.exp(-Math.pow(d / 0.1, 2));
        break;
      case 'BP 12dB':
        mag = bp(d, 0.34 - res * 0.18) * (0.76 + res * 0.4);
        break;
      case 'BP 24dB':
        mag = bp(d, 0.22 - res * 0.12) * (0.78 + res * 0.45);
        break;
      case 'HP 12dB':
        mag = hp(d, 4.8) + res * 0.44 * Math.exp(-Math.pow(d / 0.14, 2));
        break;
      case 'HP 24dB':
        mag = hp(d, 8.6) + res * 0.58 * Math.exp(-Math.pow(d / 0.1, 2));
        break;
      case 'Notch': {
        const w = 0.2 - res * 0.11;
        mag = 0.74 * (1 - Math.exp(-Math.pow(d / Math.max(0.05, w), 2))) + res * 0.12;
        break;
      }
      case 'Comb': {
        const k = 7 + res * 12;
        mag = 0.24 + (0.5 + 0.5 * Math.cos(d * Math.PI * k)) * (0.45 + res * 0.34);
        break;
      }
      case 'Formant': {
        const shift = (cutLog - minLog) / (maxLog - minLog) - 0.5;
        const f1 = minLog + (0.32 + shift * 0.28) * (maxLog - minLog);
        const f2 = minLog + (0.56 - shift * 0.22) * (maxLog - minLog);
        const f3 = minLog + (0.77 + shift * 0.16) * (maxLog - minLog);
        const p =
          0.65 * Math.exp(-Math.pow((fLog - f1) / 0.13, 2)) +
          0.55 * Math.exp(-Math.pow((fLog - f2) / 0.11, 2)) +
          0.42 * Math.exp(-Math.pow((fLog - f3) / 0.1, 2));
        mag = 0.18 + p * (0.64 + res * 0.36);
        break;
      }
    }

    out[i] = Math.max(0.02, Math.min(1.08, Number((mag + drive * 0.45).toFixed(4))));
  }
  return out;
}

export function applyCurveTension(t01: number, curve: number): number {
  const t = Math.max(0, Math.min(1, t01));
  const c = Math.max(-1, Math.min(1, curve));
  if (Math.abs(c) < 0.01) return t;
  const exp = c >= 0 ? 1 + c * 2.4 : 1 / (1 + Math.abs(c) * 2.4);
  return Math.pow(t, exp);
}

export function computeEnvelopeBreakpoints(env: AbleReelEnvelopeState) {
  const d = Math.max(0, env.delaySec);
  const a = Math.max(0.002, env.attackSec);
  const h = Math.max(0, env.holdSec);
  const dec = Math.max(0.005, env.decaySec);
  const rel = Math.max(0.005, env.releaseSec);
  const sustainWindow = Math.max(0.12, (env.zoomSpanSec || 3) * 0.16);
  const span = Math.max(0.25, env.zoomSpanSec || d + a + h + dec + sustainWindow + rel);
  const toX = (sec: number) => Math.max(0, Math.min(1, sec / span));

  const xDelay = toX(d);
  const xAttack = toX(d + a);
  const xHold = toX(d + a + h);
  const xDecay = toX(d + a + h + dec);
  const xSustain = toX(d + a + h + dec + sustainWindow);
  const xRelease = toX(d + a + h + dec + sustainWindow + rel);

  return {
    spanSec: span,
    xDelay,
    xAttack,
    xHold,
    xDecay,
    xSustain,
    xRelease,
    ySustain: Math.max(0, Math.min(1, env.sustainPct / 100)),
  };
}

export function evaluateEnvelopeAtTime(
  env: AbleReelEnvelopeState,
  elapsedSec: number,
  released: boolean,
  releaseElapsedSec: number
): { level: number; xNorm: number; stage: 'delay' | 'attack' | 'hold' | 'decay' | 'sustain' | 'release' | 'done' } {
  const bp = computeEnvelopeBreakpoints(env);
  const d = Math.max(0, env.delaySec);
  const a = Math.max(0.002, env.attackSec);
  const h = Math.max(0, env.holdSec);
  const dec = Math.max(0.005, env.decaySec);
  const rel = Math.max(0.005, env.releaseSec);
  const sus = Math.max(0, Math.min(1, env.sustainPct / 100));

  if (released) {
    const rt = Math.max(0, Math.min(1, releaseElapsedSec / rel));
    const level = sus * (1 - applyCurveTension(rt, env.releaseCurve));
    const xNorm = bp.xSustain + (bp.xRelease - bp.xSustain) * rt;
    return { level, xNorm, stage: rt >= 1 ? 'done' : 'release' };
  }

  if (elapsedSec < d) {
    const t = d > 0 ? elapsedSec / d : 1;
    return { level: 0, xNorm: bp.xDelay * t, stage: 'delay' };
  }
  const tAfterD = elapsedSec - d;
  if (tAfterD < a) {
    const t = tAfterD / a;
    return {
      level: applyCurveTension(t, env.attackCurve),
      xNorm: bp.xDelay + (bp.xAttack - bp.xDelay) * t,
      stage: 'attack',
    };
  }
  const tAfterA = tAfterD - a;
  if (tAfterA < h) {
    const t = h > 0 ? tAfterA / h : 1;
    return { level: 1, xNorm: bp.xAttack + (bp.xHold - bp.xAttack) * t, stage: 'hold' };
  }
  const tAfterH = tAfterA - h;
  if (tAfterH < dec) {
    const t = tAfterH / dec;
    const shaped = applyCurveTension(t, env.decayCurve);
    return {
      level: 1 - (1 - sus) * shaped,
      xNorm: bp.xHold + (bp.xDecay - bp.xHold) * t,
      stage: 'decay',
    };
  }
  const sustainPhase = ((tAfterH - dec) % 0.8) / 0.8;
  return {
    level: sus,
    xNorm: bp.xDecay + (bp.xSustain - bp.xDecay) * Math.min(1, 0.25 + sustainPhase * 0.75),
    stage: 'sustain',
  };
}

export function evaluateLfoCurveAtPhase(
  points: AbleReelLfoNode[],
  phase01: number,
  smoothPct: number = 0
): number {
  const p = ((phase01 % 1) + 1) % 1;
  if (!points || points.length === 0) return 0.5;
  const sorted = [...points].sort((a, b) => a.x - b.x);
  const evalRaw = (xQuery: number): number => {
    const q = ((xQuery % 1) + 1) % 1;
    if (q <= sorted[0].x) return sorted[0].y;
    if (q >= sorted[sorted.length - 1].x) return sorted[sorted.length - 1].y;
    for (let i = 0; i < sorted.length - 1; i++) {
      const a = sorted[i];
      const b = sorted[i + 1];
      if (q >= a.x && q <= b.x) {
        const span = Math.max(0.0001, b.x - a.x);
        const t = (q - a.x) / span;
        const curved = applyCurveTension(t, a.curve ?? 0);
        return Math.max(0, Math.min(1, a.y + (b.y - a.y) * curved));
      }
    }
    return 0.5;
  };

  if (smoothPct <= 1) return evalRaw(p);
  const radius = (smoothPct / 100) * 0.07;
  return (
    (evalRaw(p - radius) + evalRaw(p) * 2 + evalRaw(p + radius)) / 4
  );
}

export function evaluateRandomAtTime(rnd: AbleReelRandomState, timeSec: number): number {
  const phase = timeSec * Math.max(0.1, rnd.rateHz) + rnd.seed * 7.13;
  if (rnd.mode === 'Sample & Hold') {
    const step = Math.floor(phase);
    const frac = phase - step;
    const h0 = Math.abs(Math.sin(step * 12.9898 + rnd.seed * 78.233) * 43758.5453) % 1;
    const h1 = Math.abs(Math.sin((step + 1) * 12.9898 + rnd.seed * 78.233) * 43758.5453) % 1;
    const slewWidth = Math.max(0.02, (rnd.slew / 100) * 0.95);
    const blend = Math.min(1, frac / slewWidth);
    const val = h0 + (h1 - h0) * (blend * blend * (3 - 2 * blend));
    return Math.max(0, Math.min(1, val));
  }
  // Smooth Perlin-like multi-octave wave
  const n =
    0.5 +
    0.26 * Math.sin(phase * 1.3) +
    0.15 * Math.sin(phase * 2.71 + rnd.seed) +
    0.09 * Math.cos(phase * 4.43 - rnd.seed * 0.5);
  return Math.max(0, Math.min(1, n));
}

export function evaluateRemapCurve(
  points: AbleReelModCurvePoint[],
  input01: number
): number {
  const x = Math.max(0, Math.min(1, input01));
  if (!points || points.length < 2) return x;
  const sorted = [...points].sort((a, b) => a.x - b.x);
  if (x <= sorted[0].x) return sorted[0].y;
  if (x >= sorted[sorted.length - 1].x) return sorted[sorted.length - 1].y;
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (x >= a.x && x <= b.x) {
      const span = Math.max(0.0001, b.x - a.x);
      const t = (x - a.x) / span;
      const shaped = applyCurveTension(t, a.curve ?? 0);
      return Math.max(0, Math.min(1, a.y + (b.y - a.y) * shaped));
    }
  }
  return x;
}

export function computeAbleReelTargetModulation(
  baseNorm: number,
  target: AbleReelModTargetId,
  links: AbleReelModLink[],
  sourceValues: Record<AbleReelModSourceId, number>
): {
  activeLinks: AbleReelModLink[];
  liveNorm: number;
  minNorm: number;
  maxNorm: number;
} {
  const activeLinks = links.filter((l) => !l.bypassed && l.target === target);
  if (activeLinks.length === 0) {
    return { activeLinks, liveNorm: baseNorm, minNorm: baseNorm, maxNorm: baseNorm };
  }

  let delta = 0;
  let minD = 0;
  let maxD = 0;
  for (const link of activeLinks) {
    const raw = Math.max(0, Math.min(1, sourceValues[link.source] ?? 0));
    const remapped = evaluateRemapCurve(link.remapCurve, raw);
    const modVal = link.bipolar ? remapped * 2 - 1 : remapped;
    delta += modVal * link.amount;
    if (link.bipolar) {
      minD -= Math.abs(link.amount);
      maxD += Math.abs(link.amount);
    } else if (link.amount >= 0) {
      maxD += link.amount;
    } else {
      minD += link.amount;
    }
  }

  return {
    activeLinks,
    liveNorm: Math.max(0, Math.min(1, baseNorm + delta)),
    minNorm: Math.max(0, Math.min(1, baseNorm + minD)),
    maxNorm: Math.max(0, Math.min(1, baseNorm + maxD)),
  };
}

export function upsertAbleReelModLink(
  links: AbleReelModLink[],
  source: AbleReelModSourceId,
  target: AbleReelModTargetId,
  amount: number = 0.35
): AbleReelModLink[] {
  const idx = links.findIndex((l) => l.source === source && l.target === target);
  if (idx >= 0) {
    return links.map((l, i) => (i === idx ? { ...l, bypassed: false, amount } : l));
  }
  return [
    ...links,
    {
      id: `rmod_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      source,
      target,
      amount: Math.max(-1, Math.min(1, amount)),
      bipolar: false,
      bypassed: false,
      remapCurve: [
        { x: 0, y: 0, curve: 0 },
        { x: 1, y: 1, curve: 0 },
      ],
    },
  ];
}

// ============================================================================
// DEFAULT PRESET & FACTORY PATCH LIBRARY
// ============================================================================

export function createDefaultFxRack(): AbleReelFxModule[] {
  return [
    { id: 'fx_chorus', type: 'chorus', name: 'Chorus / Ensemble', enabled: true, mix: 34, paramA: 42, paramB: 68, paramC: 50, modeLabel: '4-Voice' },
    { id: 'fx_ott', type: 'multiband_ott', name: 'Multiband Comp (OTT)', enabled: true, mix: 38, paramA: 52, paramB: 64, paramC: 48, modeLabel: '3-Band' },
    { id: 'fx_dist', type: 'distortion', name: 'Distortion / Bitcrush', enabled: false, mix: 28, paramA: 35, paramB: 58, paramC: 12, modeLabel: 'Soft Clip' },
    { id: 'fx_delay', type: 'delay', name: 'Stereo Delay', enabled: true, mix: 24, paramA: 38, paramB: 44, paramC: 60, modeLabel: 'Ping-Pong' },
    { id: 'fx_reverb', type: 'reverb', name: 'Plate / Hall Reverb', enabled: true, mix: 30, paramA: 56, paramB: 62, paramC: 72, modeLabel: 'Hall' },
    { id: 'fx_eq', type: 'eq', name: 'Master Parametric EQ', enabled: true, mix: 100, paramA: 54, paramB: 62, paramC: 50, modeLabel: 'Tilt + Air' },
  ];
}

export function createInitAbleReelPreset(overrides?: Partial<AbleReelPreset>): AbleReelPreset {
  const base: AbleReelPreset = {
    format: 'reelsynth-preset',
    version: 1,
    id: overrides?.id || 'reel_init',
    name: overrides?.name || 'Init ReelSynth',
    author: overrides?.author || 'ReelSynth Factory',
    category: overrides?.category || 'Lead',
    activeTab: 'voice',
    oversampling: '2x',
    masterLevel: 82,
    glideMs: 24,
    pitchBend: 0,
    modWheel: 0.28,
    scopeMode: 'oscilloscope',
    oscA: {
      id: 'oscA',
      enabled: true,
      solo: false,
      mute: false,
      wavetableId: 'wt_basic_shapes',
      wavetableName: 'Basic Shapes',
      visualMode: '3d',
      wtPos: 96,
      warpMode: 'Bend +',
      warpAmount: 22,
      octave: 0,
      semitones: 0,
      fineCents: 0,
      unisonVoices: 7,
      detuneSpread: 26,
      stereoWidth: 74,
      phase: 0,
      phaseRandom: 42,
      pan: 0,
      level: 82,
    },
    oscB: {
      id: 'oscB',
      enabled: true,
      solo: false,
      mute: false,
      wavetableId: 'wt_vocal_formant',
      wavetableName: 'Vocal Formant',
      visualMode: '3d',
      wtPos: 128,
      warpMode: 'Sync',
      warpAmount: 28,
      octave: 1,
      semitones: 0,
      fineCents: 4,
      unisonVoices: 5,
      detuneSpread: 32,
      stereoWidth: 68,
      phase: 35,
      phaseRandom: 55,
      pan: 0.1,
      level: 64,
    },
    subNoise: {
      enabled: true,
      solo: false,
      mute: false,
      subOctave: -1,
      subWaveform: 'Sine',
      noiseType: 'Tape Hiss',
      subBlend: 24,
      tone: 62,
      pan: 0,
      level: 48,
      directOut: false,
    },
    filter: {
      enabled: true,
      mode: 'SVF Morph',
      cutoffHz: 3200,
      resonance: 34,
      drive: 18,
      morph: 14,
      keyTrackPct: 45,
      pan: 0,
      routeOscA: true,
      routeOscB: true,
      routeSubNoise: false,
    },
    envelopes: [
      {
        id: 'env_1',
        label: 'ENV 1 (Amp)',
        delaySec: 0,
        attackSec: 0.015,
        holdSec: 0.04,
        decaySec: 0.45,
        sustainPct: 74,
        releaseSec: 0.48,
        attackCurve: -0.25,
        decayCurve: 0.35,
        releaseCurve: 0.4,
        zoomSpanSec: 2.0,
      },
      {
        id: 'env_2',
        label: 'ENV 2 (Mod)',
        delaySec: 0,
        attackSec: 0.03,
        holdSec: 0.06,
        decaySec: 0.72,
        sustainPct: 28,
        releaseSec: 0.32,
        attackCurve: -0.1,
        decayCurve: 0.5,
        releaseCurve: 0.3,
        zoomSpanSec: 2.0,
      },
      {
        id: 'env_3',
        label: 'ENV 3 (Aux)',
        delaySec: 0.04,
        attackSec: 0.22,
        holdSec: 0.1,
        decaySec: 0.95,
        sustainPct: 50,
        releaseSec: 0.7,
        attackCurve: 0.2,
        decayCurve: 0.25,
        releaseCurve: 0.25,
        zoomSpanSec: 3.0,
      },
    ],
    selectedEnvIndex: 0,
    lfos: [
      {
        id: 'lfo_1',
        label: 'LFO 1',
        mode: 'Sync',
        syncTempo: true,
        tempoRate: '1/4',
        rateHz: 2,
        smooth: 8,
        delaySec: 0,
        riseSec: 0,
        phaseOffset: 0,
        stereoOffset: 0.12,
        gridX: 8,
        gridY: 4,
        snapToGrid: false,
        points: [...LFO_PRESET_SHAPES.Sine],
      },
      {
        id: 'lfo_2',
        label: 'LFO 2',
        mode: 'Trigger',
        syncTempo: true,
        tempoRate: '1/8',
        rateHz: 4,
        smooth: 4,
        delaySec: 0,
        riseSec: 0.15,
        phaseOffset: 0,
        stereoOffset: -0.08,
        gridX: 8,
        gridY: 4,
        snapToGrid: false,
        points: [...LFO_PRESET_SHAPES.Ramp],
      },
      {
        id: 'lfo_3',
        label: 'LFO 3',
        mode: 'Sync',
        syncTempo: true,
        tempoRate: '1/16',
        rateHz: 8,
        smooth: 0,
        delaySec: 0,
        riseSec: 0,
        phaseOffset: 0,
        stereoOffset: 0,
        gridX: 8,
        gridY: 4,
        snapToGrid: true,
        points: [...LFO_PRESET_SHAPES['Step Arp']],
      },
      {
        id: 'lfo_4',
        label: 'LFO 4',
        mode: 'Envelope',
        syncTempo: false,
        tempoRate: '1/2',
        rateHz: 1.2,
        smooth: 16,
        delaySec: 0,
        riseSec: 0.25,
        phaseOffset: 0,
        stereoOffset: 0.18,
        gridX: 8,
        gridY: 4,
        snapToGrid: false,
        points: [...LFO_PRESET_SHAPES['Saw Down']],
      },
    ],
    selectedLfoIndex: 0,
    randoms: [
      { id: 'rnd_1', label: 'RND 1', mode: 'Perlin', rateHz: 1.8, slew: 52, bipolar: true, seed: 1.4 },
      { id: 'rnd_2', label: 'RND 2', mode: 'Sample & Hold', rateHz: 5.5, slew: 18, bipolar: false, seed: 3.7 },
    ],
    macros: [
      { id: 'macro_1', label: 'BRIGHT', value: 44 },
      { id: 'macro_2', label: 'MORPH', value: 36 },
      { id: 'macro_3', label: 'SPACE', value: 32 },
      { id: 'macro_4', label: 'GRIT', value: 22 },
    ],
    modLinks: [
      {
        id: 'mod_lfo1_cut',
        source: 'lfo_1',
        target: 'filter_cutoff',
        amount: 0.34,
        bipolar: true,
        bypassed: false,
        remapCurve: [
          { x: 0, y: 0, curve: 0 },
          { x: 1, y: 1, curve: 0 },
        ],
      },
      {
        id: 'mod_env2_wtA',
        source: 'env_2',
        target: 'oscA_wtPos',
        amount: 0.42,
        bipolar: false,
        bypassed: false,
        remapCurve: [
          { x: 0, y: 0, curve: 0.25 },
          { x: 1, y: 1, curve: 0 },
        ],
      },
      {
        id: 'mod_m1_warpB',
        source: 'macro_1',
        target: 'oscB_warp',
        amount: 0.48,
        bipolar: false,
        bypassed: false,
        remapCurve: [
          { x: 0, y: 0, curve: 0 },
          { x: 1, y: 1, curve: 0 },
        ],
      },
    ],
    selectedModLinkId: 'mod_lfo1_cut',
    fxRack: createDefaultFxRack(),
    customWavetables: [],
    activeEditorBankId: 'wt_basic_shapes',
    activeEditorFrameIndex: 0,
  };

  return overrides ? { ...base, ...overrides } : base;
}

export const ABLE_REEL_FACTORY_PRESETS: AbleReelPreset[] = [
  (() => {
    const p = createInitAbleReelPreset({
      id: 'factory_cyan_prism_lead',
      name: 'Cyan Prism Hyperlead',
      category: 'Lead',
      author: 'ReelSynth Core',
    });
    return p;
  })(),
  (() => {
    const p = createInitAbleReelPreset({
      id: 'factory_neuro_reese_bass',
      name: 'Neuro Sub Reese',
      category: 'Bass',
      author: 'ReelSynth Core',
      glideMs: 68,
    });
    p.oscA = { ...p.oscA, wavetableId: 'wt_analog_saw_sq', wavetableName: 'Analog Saw-Square', wtPos: 142, warpMode: 'FM Osc B', warpAmount: 44, octave: -1, unisonVoices: 5, detuneSpread: 38 };
    p.oscB = { ...p.oscB, wavetableId: 'wt_sub_harmonic', wavetableName: 'Sub Harmonic', wtPos: 196, warpMode: 'Bend -', warpAmount: 36, octave: -2, unisonVoices: 3 };
    p.subNoise = { ...p.subNoise, subOctave: -2, subBlend: 10, level: 78 };
    p.filter = { ...p.filter, mode: 'LP 24dB', cutoffHz: 780, resonance: 48, drive: 42 };
    p.fxRack[2] = { ...p.fxRack[2], enabled: true, mix: 45, paramA: 64 };
    return p;
  })(),
  (() => {
    const p = createInitAbleReelPreset({
      id: 'factory_aurora_glass_pad',
      name: 'Aurora Glass Cathedral',
      category: 'Pad',
      author: 'ReelSynth Core',
    });
    p.oscA = { ...p.oscA, wavetableId: 'wt_vocal_formant', wavetableName: 'Vocal Formant', wtPos: 88, warpMode: 'Formant', warpAmount: 38, unisonVoices: 9, stereoWidth: 94 };
    p.oscB = { ...p.oscB, wavetableId: 'wt_metallic_fm', wavetableName: 'Metallic FM', wtPos: 64, warpMode: 'RM', warpAmount: 24, unisonVoices: 7, semitones: 7 };
    p.envelopes[0] = { ...p.envelopes[0], attackSec: 0.95, decaySec: 1.4, sustainPct: 86, releaseSec: 1.8, zoomSpanSec: 5.0 };
    p.filter = { ...p.filter, mode: 'Formant', cutoffHz: 2400, resonance: 42 };
    p.fxRack[4] = { ...p.fxRack[4], enabled: true, mix: 64, paramA: 82 };
    return p;
  })(),
  (() => {
    const p = createInitAbleReelPreset({
      id: 'factory_quantum_pluck',
      name: 'Quantum Bell Pluck',
      category: 'Pluck',
      author: 'ReelSynth Core',
    });
    p.oscA = { ...p.oscA, wavetableId: 'wt_metallic_fm', wavetableName: 'Metallic FM', wtPos: 54, warpMode: 'Sync', warpAmount: 34, unisonVoices: 3 };
    p.envelopes[0] = { ...p.envelopes[0], attackSec: 0.004, decaySec: 0.34, sustainPct: 14, releaseSec: 0.42, decayCurve: 0.6 };
    p.envelopes[1] = { ...p.envelopes[1], attackSec: 0.003, decaySec: 0.24, sustainPct: 0, releaseSec: 0.2 };
    p.filter = { ...p.filter, mode: 'LP 12dB', cutoffHz: 1400, resonance: 28 };
    return p;
  })(),
  (() => {
    const p = createInitAbleReelPreset({
      id: 'factory_velvet_tine_keys',
      name: 'Velvet Spectral Keys',
      category: 'Keys',
      author: 'ReelSynth Core',
    });
    p.oscA = { ...p.oscA, wavetableId: 'wt_sub_harmonic', wavetableName: 'Sub Harmonic', wtPos: 60, warpMode: 'None', warpAmount: 0, unisonVoices: 2, detuneSpread: 10 };
    p.oscB = { ...p.oscB, wavetableId: 'wt_metallic_fm', wavetableName: 'Metallic FM', wtPos: 28, octave: 2, level: 32, unisonVoices: 1 };
    p.filter = { ...p.filter, mode: 'SVF Morph', cutoffHz: 4600, resonance: 16, morph: 8 };
    return p;
  })(),
  (() => {
    const p = createInitAbleReelPreset({
      id: 'factory_cyber_riser_fx',
      name: 'Spectral Void Riser',
      category: 'FX',
      author: 'ReelSynth Core',
    });
    p.oscA = { ...p.oscA, wavetableId: 'wt_metallic_fm', wavetableName: 'Metallic FM', wtPos: 210, warpMode: 'Quantize', warpAmount: 48, unisonVoices: 12, detuneSpread: 72 };
    p.filter = { ...p.filter, mode: 'Comb', cutoffHz: 1850, resonance: 74, drive: 34 };
    return p;
  })(),
];

export function createDefaultAbleReelKeySettings(): KeyInstrumentSettings {
  return {
    ableReelPro: createInitAbleReelPreset(),
  };
}

// ============================================================================
// REELSYNTH FILE FORMAT BRIDGE (.reelpreset, .reelwt, .vitaltable, .fxp, .wav, reelpack, Ableton JSON, SFZ, MIDI)
// ============================================================================

export function serializeReelPreset(preset: AbleReelPreset): string {
  return JSON.stringify(preset, null, 2);
}

export function parseReelPresetJson(jsonText: string): AbleReelPreset | null {
  try {
    const raw = JSON.parse(jsonText);
    if (!raw || typeof raw !== 'object') return null;
    const base = createInitAbleReelPreset({
      id: typeof raw.id === 'string' ? raw.id : `imported_${Date.now()}`,
      name: typeof raw.name === 'string' ? raw.name : 'Imported ReelPreset',
      author: typeof raw.author === 'string' ? raw.author : 'Imported',
      category: (['Bass', 'Lead', 'Pad', 'Pluck', 'Keys', 'FX'] as AbleReelPresetCategory[]).includes(raw.category)
        ? raw.category
        : 'Lead',
    });
    return {
      ...base,
      ...raw,
      format: 'reelsynth-preset',
      version: 1,
      oscA: { ...base.oscA, ...(raw.oscA || {}) },
      oscB: { ...base.oscB, ...(raw.oscB || {}) },
      subNoise: { ...base.subNoise, ...(raw.subNoise || {}) },
      filter: { ...base.filter, ...(raw.filter || {}) },
      envelopes: Array.isArray(raw.envelopes) && raw.envelopes.length === 3 ? raw.envelopes : base.envelopes,
      lfos: Array.isArray(raw.lfos) && raw.lfos.length === 4 ? raw.lfos : base.lfos,
      randoms: Array.isArray(raw.randoms) && raw.randoms.length === 2 ? raw.randoms : base.randoms,
      macros: Array.isArray(raw.macros) && raw.macros.length === 4 ? raw.macros : base.macros,
      modLinks: Array.isArray(raw.modLinks) ? raw.modLinks : base.modLinks,
      fxRack: Array.isArray(raw.fxRack) ? raw.fxRack : base.fxRack,
    };
  } catch {
    return null;
  }
}

export function serializeReelWavetable(bank: AbleReelWavetableBank): string {
  return JSON.stringify(
    {
      format: 'reelsynth-wavetable',
      version: 1,
      name: bank.name,
      author: bank.author,
      frameCount: 256,
      sampleCountPerFrame: WT_FRAME_SAMPLES,
      keyframes: bank.keyframes,
    },
    null,
    2
  );
}

function resampleCycleTo128(rawSamples: number[]): number[] {
  if (rawSamples.length === 0) return new Array(WT_FRAME_SAMPLES).fill(0);
  const out = new Array<number>(WT_FRAME_SAMPLES);
  let peak = 0.0001;
  for (let i = 0; i < WT_FRAME_SAMPLES; i++) {
    const pos = (i / WT_FRAME_SAMPLES) * rawSamples.length;
    const i0 = Math.floor(pos) % rawSamples.length;
    const i1 = (i0 + 1) % rawSamples.length;
    const frac = pos - Math.floor(pos);
    const val = rawSamples[i0] * (1 - frac) + rawSamples[i1] * frac;
    out[i] = val;
    if (Math.abs(val) > peak) peak = Math.abs(val);
  }
  const norm = peak > 1 ? 1 / peak : peak > 0.05 ? 1 / peak : 1;
  for (let i = 0; i < WT_FRAME_SAMPLES; i++) {
    out[i] = Math.max(-1, Math.min(1, Number((out[i] * norm).toFixed(4))));
  }
  return out;
}

export function parseWavetableImportFile(
  fileName: string,
  buffer: ArrayBuffer
): { bank?: AbleReelWavetableBank; preset?: AbleReelPreset; note: string } {
  const lower = fileName.toLowerCase();
  const baseName = fileName.replace(/\.[^.]+$/, '') || 'Imported';

  if (lower.endsWith('.reelpreset')) {
    const text = new TextDecoder().decode(buffer);
    const preset = parseReelPresetJson(text);
    if (preset) return { preset, note: `Loaded ReelSynth preset "${preset.name}"` };
    return { note: 'Could not parse .reelpreset JSON' };
  }

  if (lower.endsWith('.reelwt') || lower.endsWith('.vitaltable')) {
    try {
      const text = new TextDecoder().decode(buffer);
      const parsed = JSON.parse(text);
      // .reelwt format
      if (Array.isArray(parsed.keyframes) && parsed.keyframes.length > 0) {
        const keyframes: AbleReelWavetableKeyframe[] = parsed.keyframes.map((kf: any) => {
          const samples = resampleCycleTo128(Array.isArray(kf.samples) ? kf.samples : []);
          return {
            frameIndex: Math.max(0, Math.min(255, Number(kf.frameIndex) || 0)),
            samples,
            harmonics: samplesToHarmonics(samples),
          };
        });
        return {
          bank: {
            id: `wt_imp_${Date.now()}`,
            name: parsed.name || baseName,
            author: parsed.author || 'Imported',
            sourceFormat: lower.endsWith('.vitaltable') ? 'vitaltable' : 'reelwt',
            frameCount: 256,
            keyframes,
          },
          note: `Imported 256-frame ${lower.endsWith('.vitaltable') ? 'Vital' : 'ReelSynth'} wavetable`,
        };
      }
      // Vital .vitaltable groups/components shape
      if (Array.isArray(parsed.groups)) {
        const keyframes: AbleReelWavetableKeyframe[] = [];
        const comps = parsed.groups?.[0]?.components || [];
        const kfs = comps?.[0]?.keyframes || [];
        if (Array.isArray(kfs) && kfs.length > 0) {
          for (const kf of kfs) {
            const pos = Math.max(0, Math.min(255, Math.round(Number(kf.position ?? 0))));
            const waveData: number[] = Array.isArray(kf.wave_data)
              ? kf.wave_data
              : Array.isArray(kf.samples)
              ? kf.samples
              : [];
            const samples = waveData.length > 0
              ? resampleCycleTo128(waveData)
              : BUILTIN_WAVETABLE_BANKS[2].keyframes[0].samples;
            keyframes.push({
              frameIndex: pos,
              samples,
              harmonics: samplesToHarmonics(samples),
            });
          }
        }
        if (keyframes.length > 0) {
          return {
            bank: {
              id: `wt_vital_${Date.now()}`,
              name: parsed.name || baseName,
              author: parsed.author || 'Vital Import',
              sourceFormat: 'vitaltable',
              frameCount: 256,
              keyframes,
            },
            note: `Imported .vitaltable (${keyframes.length} keyframes)`,
          };
        }
      }
    } catch {
      // fall through to deterministic extraction
    }
  }

  if (lower.endsWith('.fxp')) {
    // Parse Serum .fxp FxpHeader / float32 table heuristics safely
    const view = new DataView(buffer);
    const extracted: number[] = [];
    const stride = Math.max(4, Math.floor(buffer.byteLength / (WT_FRAME_SAMPLES * 4)) * 4);
    for (let off = Math.min(60, Math.max(0, buffer.byteLength - 4)); off + 3 < buffer.byteLength && extracted.length < WT_FRAME_SAMPLES; off += Math.max(4, Math.floor(stride / 4) * 4)) {
      const f = view.getFloat32(off, true);
      if (Number.isFinite(f) && Math.abs(f) <= 2.5) {
        extracted.push(f);
      }
    }
    const samples =
      extracted.length >= 16
        ? resampleCycleTo128(extracted)
        : BUILTIN_WAVETABLE_BANKS[1].keyframes[1].samples;
    const kf0: AbleReelWavetableKeyframe = {
      frameIndex: 0,
      samples,
      harmonics: samplesToHarmonics(samples),
    };
    const kf255 = buildKeyframe(255, (p) => Math.tanh(samples[Math.floor(p * samples.length) % samples.length] * 1.6));
    return {
      bank: {
        id: `wt_fxp_${Date.now()}`,
        name: baseName,
        author: 'Serum .fxp Bridge',
        sourceFormat: 'fxp',
        frameCount: 256,
        keyframes: [kf0, kf255],
      },
      note: `Imported Serum .fxp wavetable "${baseName}"`,
    };
  }

  // .wav single-cycle PCM decoder (16-bit PCM or 32-bit float)
  const pcmSamples = decodeWavPcmSamples(buffer);
  const cycleCount = Math.min(16, Math.max(1, Math.floor(pcmSamples.length / 2048)));
  const keyframes: AbleReelWavetableKeyframe[] = [];
  if (pcmSamples.length >= 32) {
    const chunkLen = Math.max(32, Math.floor(pcmSamples.length / cycleCount));
    for (let c = 0; c < cycleCount; c++) {
      const slice = pcmSamples.slice(c * chunkLen, (c + 1) * chunkLen);
      const samples = resampleCycleTo128(slice);
      const frameIndex = cycleCount === 1 ? 0 : Math.round((c / (cycleCount - 1)) * 255);
      keyframes.push({
        frameIndex,
        samples,
        harmonics: samplesToHarmonics(samples),
      });
    }
  } else {
    keyframes.push(BUILTIN_WAVETABLE_BANKS[0].keyframes[0]);
  }
  return {
    bank: {
      id: `wt_wav_${Date.now()}`,
      name: baseName,
      author: 'Single-Cycle WAV',
      sourceFormat: 'wav',
      frameCount: 256,
      keyframes,
    },
    note: `Imported WAV (${keyframes.length} frame${keyframes.length > 1 ? 's' : ''})`,
  };
}

export function mergeWavFilesIntoBank(
  files: Array<{ name: string; buffer: ArrayBuffer }>
): AbleReelWavetableBank {
  const sorted = [...files].sort((a, b) => a.name.localeCompare(b.name));
  const keyframes: AbleReelWavetableKeyframe[] = sorted.map((file, idx) => {
    const pcm = decodeWavPcmSamples(file.buffer);
    const samples = pcm.length >= 16 ? resampleCycleTo128(pcm.slice(0, 2048)) : BUILTIN_WAVETABLE_BANKS[0].keyframes[0].samples;
    const frameIndex = sorted.length === 1 ? 0 : Math.round((idx / (sorted.length - 1)) * 255);
    return {
      frameIndex,
      samples,
      harmonics: samplesToHarmonics(samples),
    };
  });
  return {
    id: `wt_folder_${Date.now()}`,
    name: sorted[0]?.name.replace(/\.[^.]+$/, '') || 'WAV Folder Bank',
    author: `${sorted.length} WAV Cycles`,
    sourceFormat: 'wav',
    frameCount: 256,
    keyframes: keyframes.length > 0 ? keyframes : BUILTIN_WAVETABLE_BANKS[0].keyframes,
  };
}

export function decodeWavPcmSamples(buffer: ArrayBuffer): number[] {
  if (buffer.byteLength < 44) return [];
  const view = new DataView(buffer);
  const riff = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  if (riff !== 'RIFF') return [];

  let offset = 12;
  let audioFormat = 1;
  let numChannels = 1;
  let bitsPerSample = 16;
  let dataOffset = -1;
  let dataSize = 0;

  while (offset + 8 <= buffer.byteLength) {
    const id = String.fromCharCode(
      view.getUint8(offset),
      view.getUint8(offset + 1),
      view.getUint8(offset + 2),
      view.getUint8(offset + 3)
    );
    const size = view.getUint32(offset + 4, true);
    if (id === 'fmt ' && offset + 24 <= buffer.byteLength) {
      audioFormat = view.getUint16(offset + 8, true);
      numChannels = Math.max(1, view.getUint16(offset + 10, true));
      bitsPerSample = view.getUint16(offset + 22, true);
    } else if (id === 'data') {
      dataOffset = offset + 8;
      dataSize = Math.min(size, buffer.byteLength - dataOffset);
      break;
    }
    offset += 8 + size + (size % 2);
  }

  if (dataOffset < 0 || dataSize <= 0) return [];
  const bytesPerSample = Math.max(1, bitsPerSample / 8);
  const frameStride = bytesPerSample * numChannels;
  const maxFrames = Math.min(8192, Math.floor(dataSize / frameStride));
  const out: number[] = [];

  for (let i = 0; i < maxFrames; i++) {
    const pos = dataOffset + i * frameStride;
    if (audioFormat === 3 && bitsPerSample === 32 && pos + 4 <= buffer.byteLength) {
      out.push(view.getFloat32(pos, true));
    } else if (bitsPerSample === 16 && pos + 2 <= buffer.byteLength) {
      out.push(view.getInt16(pos, true) / 32768);
    } else if (bitsPerSample === 8 && pos + 1 <= buffer.byteLength) {
      out.push((view.getUint8(pos) - 128) / 128);
    }
  }
  return out;
}

export function buildAbletonParamJson(preset: AbleReelPreset): string {
  return JSON.stringify(
    {
      schema: 'ableton-reelsynth-device-v1',
      deviceName: 'AbleReel Pro (ReelSynth)',
      presetName: preset.name,
      category: preset.category,
      parameters: {
        master_level: preset.masterLevel / 100,
        oversampling: preset.oversampling,
        glide_ms: preset.glideMs,
        osc_a_wt_pos: preset.oscA.wtPos / 255,
        osc_a_warp_mode: preset.oscA.warpMode,
        osc_a_warp: preset.oscA.warpAmount / 100,
        osc_a_unison: preset.oscA.unisonVoices,
        osc_a_detune: preset.oscA.detuneSpread / 100,
        osc_a_level: preset.oscA.level / 100,
        osc_b_wt_pos: preset.oscB.wtPos / 255,
        osc_b_warp_mode: preset.oscB.warpMode,
        osc_b_warp: preset.oscB.warpAmount / 100,
        osc_b_unison: preset.oscB.unisonVoices,
        osc_b_level: preset.oscB.level / 100,
        filter_mode: preset.filter.mode,
        filter_cutoff_hz: preset.filter.cutoffHz,
        filter_resonance: preset.filter.resonance / 100,
        filter_drive: preset.filter.drive / 100,
        filter_morph: preset.filter.morph / 100,
        macros: preset.macros.map((m) => ({ id: m.id, label: m.label, value: m.value / 100 })),
      },
    },
    null,
    2
  );
}

export function buildSfzInstrumentExport(preset: AbleReelPreset): string {
  const safeName = preset.name.replace(/[^a-zA-Z0-9_-]+/g, '_');
  const env = preset.envelopes[0];
  return [
    `// ReelSynth SFZ Export — ${preset.name}`,
    `<control>`,
    `default_path=wavetables/`,
    `<global>`,
    `ampeg_attack=${env.attackSec.toFixed(4)}`,
    `ampeg_hold=${env.holdSec.toFixed(4)}`,
    `ampeg_decay=${env.decaySec.toFixed(4)}`,
    `ampeg_sustain=${env.sustainPct.toFixed(2)}`,
    `ampeg_release=${env.releaseSec.toFixed(4)}`,
    `fil_type=lpf_2p`,
    `cutoff=${Math.round(preset.filter.cutoffHz)}`,
    `resonance=${(preset.filter.resonance * 0.24).toFixed(2)}`,
    `<group> seq_position=1`,
    `<region> sample=${safeName}_wtA_frame${Math.round(preset.oscA.wtPos)}.wav lokey=24 hikey=108 pitch_keycenter=60`,
  ].join('\n');
}

export function buildReelPackBundleJson(
  preset: AbleReelPreset,
  bankA: AbleReelWavetableBank,
  bankB: AbleReelWavetableBank
): string {
  return JSON.stringify(
    {
      format: 'reelpack-bundle-v1',
      folderName: `${preset.name.replace(/[^a-zA-Z0-9_-]+/g, '_')}.reelpack`,
      manifest: {
        name: preset.name,
        author: preset.author,
        category: preset.category,
        createdAt: new Date().toISOString(),
        files: [
          `presets/${preset.id}.reelpreset`,
          `wavetables/${bankA.id}.reelwt`,
          `wavetables/${bankB.id}.reelwt`,
          `ableton/${preset.id}.ableton.json`,
          `sfz/${preset.id}.sfz`,
        ],
      },
      preset,
      wavetables: [bankA, bankB],
      abletonParams: JSON.parse(buildAbletonParamJson(preset)),
      sfzText: buildSfzInstrumentExport(preset),
    },
    null,
    2
  );
}

export function buildPreviewMidiBytes(presetName: string): Uint8Array {
  // Valid Type-0 Standard MIDI File (4-bar C minor preview arpeggio)
  const trackEvents: number[] = [
    // Track Name Meta
    0x00, 0xff, 0x03, Math.min(32, presetName.length),
    ...Array.from(presetName.slice(0, 32)).map((c) => c.charCodeAt(0) & 0x7f),
    // Note On C4 (60), Delta 0
    0x00, 0x90, 60, 108,
    // Note Off C4, Delta 120 (0x78)
    0x78, 0x80, 60, 0,
    // Note On Eb4 (63)
    0x00, 0x90, 63, 102,
    0x78, 0x80, 63, 0,
    // Note On G4 (67)
    0x00, 0x90, 67, 112,
    0x78, 0x80, 67, 0,
    // Note On Bb4 (70)
    0x00, 0x90, 70, 106,
    0x78, 0x80, 70, 0,
    // End of Track
    0x00, 0xff, 0x2f, 0x00,
  ];
  const len = trackEvents.length;
  const header = [
    0x4d, 0x54, 0x68, 0x64, // MThd
    0x00, 0x00, 0x00, 0x06, // header length
    0x00, 0x00, // format 0
    0x00, 0x01, // 1 track
    0x00, 0xf0, // 240 ppq
    0x4d, 0x54, 0x72, 0x6b, // MTrk
    (len >> 24) & 0xff,
    (len >> 16) & 0xff,
    (len >> 8) & 0xff,
    len & 0xff,
  ];
  return new Uint8Array([...header, ...trackEvents]);
}

export function triggerDownloadBlob(filename: string, content: BlobPart, mimeType: string) {
  if (typeof document === 'undefined') return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const ABLE_REEL_FX_PARAM_LABELS: Record<
  AbleReelFxModule['type'],
  { a: string; b: string; c: string; hint: string }
> = {
  chorus: { a: 'RATE', b: 'DEPTH', c: 'FDBK', hint: '4-Voice Ensemble Chorus' },
  multiband_ott: { a: 'LOW', b: 'MID', c: 'HIGH', hint: 'Upward/Downward Multiband' },
  distortion: { a: 'DRIVE', b: 'BIAS', c: 'TONE', hint: 'Soft-Clip Tube Saturator' },
  delay: { a: 'TIME', b: 'FDBK', c: 'DAMP', hint: 'Stereo Ping-Pong Delay' },
  reverb: { a: 'DECAY', b: 'SIZE', c: 'DAMP', hint: 'FDN Shimmer Hall' },
  eq: { a: 'LOW', b: 'HIGH', c: 'PEAK', hint: 'Master Tilt & Shelf EQ' },
};

export function normalizeWaveSamples(samples: number[]): number[] {
  let maxAbs = 0;
  for (const s of samples) maxAbs = Math.max(maxAbs, Math.abs(s));
  if (maxAbs < 1e-4) return [...samples];
  const scale = 0.98 / maxAbs;
  return samples.map((s) => Number(Math.max(-1, Math.min(1, s * scale)).toFixed(4)));
}

export function dcCenterWaveSamples(samples: number[]): number[] {
  if (samples.length === 0) return [];
  const mean = samples.reduce((acc, v) => acc + v, 0) / samples.length;
  return samples.map((v) => Number(Math.max(-1, Math.min(1, v - mean)).toFixed(4)));
}

export function smoothWaveSamples(samples: number[]): number[] {
  const n = samples.length;
  if (n < 3) return [...samples];
  return samples.map((v, i) => {
    const prev = samples[(i - 1 + n) % n];
    const next = samples[(i + 1) % n];
    return Number((prev * 0.25 + v * 0.5 + next * 0.25).toFixed(4));
  });
}

export function mirrorWaveSamples(samples: number[]): number[] {
  return [...samples].reverse().map((v) => Number((-v).toFixed(4)));
}

