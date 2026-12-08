import { EqBandState } from '../types/daw';
import {
  AbleEqAnalyzerResolution,
  AbleEqBand,
  AbleEqCharacterMode,
  AbleEqFilterShape,
  AbleEqLinearRes,
  AbleEqPhaseMode,
  AbleEqProState,
  AbleEqSlope,
  AbleEqStereoMode,
} from '../types/ableEqPro';
import { SpectrumFftSize, SpectralCollisionBand } from './spectrumDsp';

export const MAX_ABLE_EQ_BANDS = 24;
export const ABLE_EQ_MIN_HZ = 15;
export const ABLE_EQ_MAX_HZ = 22000;
export const ABLE_EQ_SLOPES: AbleEqSlope[] = [6, 12, 18, 24, 36, 48, 72, 96];

export const ABLE_EQ_SHAPE_META: Record<
  AbleEqFilterShape,
  { label: string; short: string; usesGain: boolean; usesSlope: boolean }
> = {
  bell: { label: 'Bell', short: 'Bell', usesGain: true, usesSlope: false },
  lowshelf: { label: 'Low Shelf', short: 'LoShf', usesGain: true, usesSlope: false },
  highshelf: { label: 'High Shelf', short: 'HiShf', usesGain: true, usesSlope: false },
  lowcut: { label: 'Low Cut (HPF)', short: 'HPF', usesGain: false, usesSlope: true },
  highcut: { label: 'High Cut (LPF)', short: 'LPF', usesGain: false, usesSlope: true },
  notch: { label: 'Notch', short: 'Notch', usesGain: false, usesSlope: false },
  bandpass: { label: 'Band Pass', short: 'BP', usesGain: false, usesSlope: false },
  tiltshelf: { label: 'Tilt Shelf', short: 'Tilt', usesGain: true, usesSlope: false },
  flattilt: { label: 'Flat Tilt', short: 'FTilt', usesGain: true, usesSlope: false },
  allpass: { label: 'All-Pass', short: 'AP', usesGain: false, usesSlope: false },
};

export const ABLE_EQ_STEREO_MODES: Array<{
  id: AbleEqStereoMode;
  short: string;
  label: string;
  accent: string;
}> = [
  { id: 'stereo', short: 'L+R', label: 'Stereo (L+R)', accent: '#57d99f' },
  { id: 'mid', short: 'M', label: 'Mid Only (M)', accent: '#38bdf8' },
  { id: 'side', short: 'S', label: 'Side Only (S)', accent: '#c084fc' },
  { id: 'left', short: 'L', label: 'Left Only (L)', accent: '#fbbf24' },
  { id: 'right', short: 'R', label: 'Right Only (R)', accent: '#f472b6' },
];

export const ABLE_EQ_BAND_PALETTE = [
  '#57d99f',
  '#38bdf8',
  '#c084fc',
  '#fbbf24',
  '#f472b6',
  '#34d399',
  '#60a5fa',
  '#fb923c',
  '#a78bfa',
  '#2dd4bf',
];

export const ABLE_EQ_CHARACTER_MODES: Array<{
  id: AbleEqCharacterMode;
  label: string;
  short: string;
  desc: string;
}> = [
  {
    id: 'clean_digital',
    label: 'Clean Digital',
    short: 'Clean',
    desc: 'Surgical transparent linear math with zero harmonic coloration',
  },
  {
    id: 'warm_tube',
    label: 'Warm Tube',
    short: 'Tube',
    desc: 'Asymmetric 2nd/3rd-order triode warmth & gentle low-end bloom',
  },
  {
    id: 'console_ssl',
    label: 'Console SSL-Style',
    short: 'SSL',
    desc: 'Musical proportional-Q tightening & crisp transformer mid punch',
  },
  {
    id: 'pultec_trick',
    label: 'Pultec Low-End Trick',
    short: 'Pultec',
    desc: 'Simultaneous sub boost + upper-bass dip curve for tight weight',
  },
];

export const ABLE_EQ_PRESETS: Array<{
  name: string;
  category: string;
  build: () => Partial<AbleEqProState>;
}> = [
  {
    name: '< Default >',
    category: 'Init',
    build: () => ({
      bands: [],
      characterMode: 'clean_digital',
      drivePct: 0,
      phaseMode: 'zero_latency',
      outputGainDb: 0,
    }),
  },
  {
    name: 'Mastering Silk & Sub Mono',
    category: 'Mastering',
    build: () => ({
      phaseMode: 'linear_phase',
      linearResolution: 'medium',
      characterMode: 'warm_tube',
      drivePct: 18,
      bands: [
        createAbleEqBand({ number: 1, shape: 'lowcut', freqHz: 28, slope: 24, stereoMode: 'stereo', q: 0.71 }),
        createAbleEqBand({ number: 2, shape: 'lowcut', freqHz: 115, slope: 18, stereoMode: 'side', q: 0.71 }),
        createAbleEqBand({ number: 3, shape: 'bell', freqHz: 265, gainDb: -1.6, q: 2.1, stereoMode: 'mid', dynamicEnabled: true, dynamicRangeDb: -2.5 }),
        createAbleEqBand({ number: 4, shape: 'highshelf', freqHz: 10500, gainDb: 2.2, q: 0.7, stereoMode: 'side' }),
        createAbleEqBand({ number: 5, shape: 'bell', freqHz: 3200, gainDb: 1.4, q: 1.1, stereoMode: 'mid' }),
      ],
    }),
  },
  {
    name: 'Lead Vocal Presence + Spectral De-Ess',
    category: 'Vocals',
    build: () => ({
      phaseMode: 'natural_phase',
      characterMode: 'warm_tube',
      drivePct: 24,
      bands: [
        createAbleEqBand({ number: 1, shape: 'lowcut', freqHz: 95, slope: 24, q: 0.71 }),
        createAbleEqBand({ number: 2, shape: 'bell', freqHz: 240, gainDb: -2.4, q: 1.8, dynamicEnabled: true, dynamicRangeDb: -3.5 }),
        createAbleEqBand({ number: 3, shape: 'bell', freqHz: 2900, gainDb: 3.2, q: 1.3 }),
        createAbleEqBand({ number: 4, shape: 'bell', freqHz: 6800, gainDb: -0.5, q: 4.5, dynamicEnabled: true, spectralEnabled: true, dynamicRangeDb: -7.5, attackMs: 0.8, releaseMs: 45 }),
        createAbleEqBand({ number: 5, shape: 'highshelf', freqHz: 12000, gainDb: 4.2, q: 0.75 }),
      ],
    }),
  },
  {
    name: 'Pultec Kick & 808 Punch',
    category: 'Drums & Bass',
    build: () => ({
      phaseMode: 'zero_latency',
      characterMode: 'pultec_trick',
      drivePct: 35,
      bands: [
        createAbleEqBand({ number: 1, shape: 'lowcut', freqHz: 30, slope: 24, q: 0.8 }),
        createAbleEqBand({ number: 2, shape: 'lowshelf', freqHz: 62, gainDb: 4.5, q: 0.85 }),
        createAbleEqBand({ number: 3, shape: 'bell', freqHz: 340, gainDb: -3.8, q: 1.6, qMode: 'proportional' }),
        createAbleEqBand({ number: 4, shape: 'bell', freqHz: 2400, gainDb: 2.6, q: 1.35 }),
      ],
    }),
  },
  {
    name: 'SSL Bus Glue & Air Tilt',
    category: 'Bus',
    build: () => ({
      phaseMode: 'natural_phase',
      characterMode: 'console_ssl',
      drivePct: 28,
      bands: [
        createAbleEqBand({ number: 1, shape: 'tiltshelf', freqHz: 900, gainDb: 1.8, q: 0.7 }),
        createAbleEqBand({ number: 2, shape: 'bell', freqHz: 420, gainDb: -1.8, q: 1.9, qMode: 'proportional' }),
        createAbleEqBand({ number: 3, shape: 'highshelf', freqHz: 9500, gainDb: 2.4, q: 0.8 }),
      ],
    }),
  },
];

export function analyzerResolutionToFftSize(res: AbleEqAnalyzerResolution): SpectrumFftSize {
  switch (res) {
    case 'low':
      return 1024;
    case 'medium':
      return 2048;
    case 'high':
      return 4096;
    case 'max':
    default:
      return 8192;
  }
}

export function getAbleEqPdcLatency(
  phaseMode: AbleEqPhaseMode,
  linearRes: AbleEqLinearRes,
  sampleRate = 48000
): { samples: number; ms: number } {
  if (phaseMode !== 'linear_phase') {
    return { samples: 0, ms: 0 };
  }
  const samples = linearRes === 'low' ? 32 : linearRes === 'medium' ? 64 : 128;
  return {
    samples,
    ms: Number(((samples / Math.max(8000, sampleRate)) * 1000).toFixed(2)),
  };
}

export function ableEqFreqToNormX(
  freqHz: number,
  minHz = ABLE_EQ_MIN_HZ,
  maxHz = ABLE_EQ_MAX_HZ
): number {
  const safeMin = Math.max(10, minHz);
  const safeMax = Math.max(safeMin + 10, maxHz);
  const clamped = Math.max(safeMin, Math.min(safeMax, freqHz));
  const logMin = Math.log10(safeMin);
  const logSpan = Math.log10(safeMax) - logMin;
  return logSpan > 0 ? (Math.log10(clamped) - logMin) / logSpan : 0;
}

export function ableEqNormXToFreq(
  normX: number,
  minHz = ABLE_EQ_MIN_HZ,
  maxHz = ABLE_EQ_MAX_HZ
): number {
  const safeMin = Math.max(10, minHz);
  const safeMax = Math.max(safeMin + 10, maxHz);
  const clamped = Math.max(0, Math.min(1, normX));
  const logMin = Math.log10(safeMin);
  const logSpan = Math.log10(safeMax) - logMin;
  return Math.pow(10, logMin + clamped * logSpan);
}

/**
 * Auto-selects smart filter shape based on clicked frequency zone:
 * - Far sub (< 55 Hz): Low Cut (HPF)
 * - Ultra air (> 9000 Hz): High Shelf
 * - Mids (55..9000 Hz): Bell
 */
export function inferSmartFilterShapeForFreq(freqHz: number): AbleEqFilterShape {
  if (freqHz < 55) return 'lowcut';
  if (freqHz > 9000) return 'highshelf';
  return 'bell';
}

export function createAbleEqBand(
  overrides: Partial<AbleEqBand> & { number?: number } = {}
): AbleEqBand {
  const num = overrides.number ?? 1;
  const freqHz = Math.max(ABLE_EQ_MIN_HZ, Math.min(ABLE_EQ_MAX_HZ, overrides.freqHz ?? 1000));
  const shape = overrides.shape ?? inferSmartFilterShapeForFreq(freqHz);
  return {
    id: overrides.id ?? `eqb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}_${num}`,
    number: num,
    enabled: overrides.enabled ?? true,
    solo: overrides.solo ?? false,
    invertGain: overrides.invertGain ?? false,
    freqHz,
    gainDb: overrides.gainDb ?? 0,
    q: overrides.q ?? (shape === 'lowcut' || shape === 'highcut' ? 0.71 : 1.2),
    qMode: overrides.qMode ?? 'symmetric',
    shape,
    slope: overrides.slope ?? 12,
    stereoMode: overrides.stereoMode ?? 'stereo',
    dynamicEnabled: overrides.dynamicEnabled ?? false,
    dynamicRangeDb: overrides.dynamicRangeDb ?? -4,
    dynamicThresholdDb: overrides.dynamicThresholdDb ?? -24,
    autoThreshold: overrides.autoThreshold ?? true,
    attackMs: overrides.attackMs ?? 8,
    releaseMs: overrides.releaseMs ?? 120,
    sidechainTrackId: overrides.sidechainTrackId ?? 'self',
    spectralEnabled: overrides.spectralEnabled ?? false,
    spectralDensity: overrides.spectralDensity ?? 65,
    midiTrackEnabled: overrides.midiTrackEnabled ?? false,
    midiSourceTrackId: overrides.midiSourceTrackId ?? 'self',
    midiHarmonicRatio: overrides.midiHarmonicRatio ?? 1,
    midiGlideMs: overrides.midiGlideMs ?? 18,
    color:
      overrides.color ??
      ABLE_EQ_BAND_PALETTE[(Math.max(1, num) - 1) % ABLE_EQ_BAND_PALETTE.length],
  };
}

export function createDefaultAbleEqProState(legacyBands?: EqBandState[]): AbleEqProState {
  const bands: AbleEqBand[] = (legacyBands || []).map((b, idx) =>
    createAbleEqBand({
      number: idx + 1,
      enabled: b.enabled,
      freqHz: b.freqHz,
      gainDb: b.gainDb,
      q: b.q,
      shape: b.type === 'lowshelf' ? 'lowshelf' : b.type === 'highshelf' ? 'highshelf' : 'bell',
      color: ABLE_EQ_BAND_PALETTE[idx % ABLE_EQ_BAND_PALETTE.length],
    })
  );

  return {
    bands,
    selectedBandIds: bands[0] ? [bands[0].id] : [],
    phaseMode: 'zero_latency',
    linearResolution: 'medium',
    characterMode: 'clean_digital',
    drivePct: 0,
    outputGainDb: 0,
    phaseInvert: false,
    pan: 0,
    autoGainEnabled: false,
    dryWetMix: 100,
    gainScalePct: 100,
    dbRange: 18,
    analyzer: {
      showPreEq: true,
      showPostEq: true,
      showSidechain: true,
      peakHold: true,
      tiltDbOct: 4.5,
      resolution: 'high',
      speed: 0.72,
      frozen: false,
      collisionTrackId: null,
    },
    eqMatch: {
      referenceName: null,
      referenceSpectrumDb: null,
      targetSpectrumDb: null,
      matchAmountPct: 65,
      generatedBandIds: [],
    },
  };
}

export function renumberAbleEqBands(bands: AbleEqBand[]): AbleEqBand[] {
  return bands.slice(0, MAX_ABLE_EQ_BANDS).map((b, idx) => ({
    ...b,
    number: idx + 1,
    color: b.color || ABLE_EQ_BAND_PALETTE[idx % ABLE_EQ_BAND_PALETTE.length],
  }));
}

/**
 * Converts AbleEQ Pro bands down to 4 representative EqBandState items for backward
 * compatibility with compact mini FX card previews & legacy unit tests.
 */
export function ableEqProToLegacyBands(state: AbleEqProState): EqBandState[] {
  const defaults: EqBandState[] = [
    { id: 1, enabled: true, freqHz: 90, gainDb: 0, q: 0.75, type: 'lowshelf' },
    { id: 2, enabled: true, freqHz: 420, gainDb: 0, q: 1.4, type: 'peaking' },
    { id: 3, enabled: true, freqHz: 2600, gainDb: 0, q: 1.4, type: 'peaking' },
    { id: 4, enabled: true, freqHz: 9500, gainDb: 0, q: 0.8, type: 'highshelf' },
  ];
  const active = state.bands.filter((b) => b.enabled).slice(0, 4);
  for (let i = 0; i < active.length; i++) {
    const b = active[i];
    const sign = b.invertGain ? -1 : 1;
    defaults[i] = {
      id: (i + 1) as 1 | 2 | 3 | 4,
      enabled: b.enabled,
      freqHz: Math.max(20, Math.min(20000, Math.round(b.freqHz))),
      gainDb: Math.max(-18, Math.min(18, b.gainDb * sign)),
      q: Math.max(0.3, Math.min(12, b.q)),
      type:
        b.shape === 'lowshelf'
          ? 'lowshelf'
          : b.shape === 'highshelf'
          ? 'highshelf'
          : 'peaking',
    };
  }
  return defaults;
}

export interface ComplexCoeff {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

function calcOnePoleCutCoeffs(shape: 'lowcut' | 'highcut', f0: number, sr: number): ComplexCoeff {
  const wc = Math.tan(Math.max(0.0005, Math.min(1.48, (Math.PI * f0) / sr)));
  const norm = 1 / (1 + wc);
  if (shape === 'lowcut') {
    return { b0: norm, b1: -norm, b2: 0, a1: (wc - 1) * norm, a2: 0 };
  }
  return { b0: wc * norm, b1: wc * norm, b2: 0, a1: (wc - 1) * norm, a2: 0 };
}

export function calcSingleBiquadCoeffs(
  shape: AbleEqFilterShape,
  f0: number,
  gainDb: number,
  q: number,
  sr: number,
  naturalPhase: boolean
): ComplexCoeff {
  const safeF0 = Math.max(10, Math.min(sr * 0.485, f0));
  const safeQ = Math.max(0.1, Math.min(30, q));
  const w0 = (2 * Math.PI * safeF0) / sr;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const alpha = sinW0 / (2 * safeQ);
  const nyquistComp =
    naturalPhase && safeF0 > sr * 0.12
      ? 1 + 0.12 * Math.pow(safeF0 / (sr * 0.5), 2)
      : 1;
  const A = Math.pow(10, (gainDb * nyquistComp) / 40);

  let b0 = 1,
    b1 = 0,
    b2 = 0,
    a0 = 1,
    a1 = 0,
    a2 = 0;

  switch (shape) {
    case 'bell':
    case 'tiltshelf':
    case 'flattilt': {
      b0 = 1 + alpha * A;
      b1 = -2 * cosW0;
      b2 = 1 - alpha * A;
      a0 = 1 + alpha / A;
      a1 = -2 * cosW0;
      a2 = 1 - alpha / A;
      break;
    }
    case 'lowshelf': {
      const twoSqrtAAlpha = 2 * Math.sqrt(A) * (sinW0 / (2 * Math.max(0.35, safeQ)));
      b0 = A * (A + 1 - (A - 1) * cosW0 + twoSqrtAAlpha);
      b1 = 2 * A * (A - 1 - (A + 1) * cosW0);
      b2 = A * (A + 1 - (A - 1) * cosW0 - twoSqrtAAlpha);
      a0 = A + 1 + (A - 1) * cosW0 + twoSqrtAAlpha;
      a1 = -2 * (A - 1 + (A + 1) * cosW0);
      a2 = A + 1 + (A - 1) * cosW0 - twoSqrtAAlpha;
      break;
    }
    case 'highshelf': {
      const twoSqrtAAlpha = 2 * Math.sqrt(A) * (sinW0 / (2 * Math.max(0.35, safeQ)));
      b0 = A * (A + 1 + (A - 1) * cosW0 + twoSqrtAAlpha);
      b1 = -2 * A * (A - 1 + (A + 1) * cosW0);
      b2 = A * (A + 1 + (A - 1) * cosW0 - twoSqrtAAlpha);
      a0 = A + 1 - (A - 1) * cosW0 + twoSqrtAAlpha;
      a1 = 2 * (A - 1 - (A + 1) * cosW0);
      a2 = A + 1 - (A - 1) * cosW0 - twoSqrtAAlpha;
      break;
    }
    case 'lowcut': {
      b0 = (1 + cosW0) * 0.5;
      b1 = -(1 + cosW0);
      b2 = (1 + cosW0) * 0.5;
      a0 = 1 + alpha;
      a1 = -2 * cosW0;
      a2 = 1 - alpha;
      break;
    }
    case 'highcut': {
      b0 = (1 - cosW0) * 0.5;
      b1 = 1 - cosW0;
      b2 = (1 - cosW0) * 0.5;
      a0 = 1 + alpha;
      a1 = -2 * cosW0;
      a2 = 1 - alpha;
      break;
    }
    case 'notch': {
      b0 = 1;
      b1 = -2 * cosW0;
      b2 = 1;
      a0 = 1 + alpha;
      a1 = -2 * cosW0;
      a2 = 1 - alpha;
      break;
    }
    case 'bandpass': {
      b0 = alpha;
      b1 = 0;
      b2 = -alpha;
      a0 = 1 + alpha;
      a1 = -2 * cosW0;
      a2 = 1 - alpha;
      break;
    }
    case 'allpass': {
      b0 = 1 - alpha;
      b1 = -2 * cosW0;
      b2 = 1 + alpha;
      a0 = 1 + alpha;
      a1 = -2 * cosW0;
      a2 = 1 - alpha;
      break;
    }
  }

  const inv = 1 / Math.max(1e-9, a0);
  return {
    b0: b0 * inv,
    b1: b1 * inv,
    b2: b2 * inv,
    a1: a1 * inv,
    a2: a2 * inv,
  };
}

/**
 * Expands any AbleEQ Pro band (all 10 shapes, slopes 6..96 dB/oct, proportional-Q, Pultec trick)
 * into cascaded biquad stages matching the Rust DSP kernel 1:1.
 */
export function buildBandBiquadCascade(
  band: AbleEqBand,
  sampleRate = 48000,
  phaseMode: AbleEqPhaseMode = 'zero_latency',
  characterMode: AbleEqCharacterMode = 'clean_digital',
  dynamicGainOffsetDb = 0
): ComplexCoeff[] {
  const naturalPhase = phaseMode === 'natural_phase';
  const f0 = Math.max(10, Math.min(sampleRate * 0.485, band.freqHz));
  const sign = band.invertGain ? -1 : 1;
  const effGainDb = Math.max(-36, Math.min(36, (band.gainDb + dynamicGainOffsetDb) * sign));

  let effQ = Math.max(0.1, Math.min(30, band.q));
  if (band.qMode === 'proportional' || characterMode === 'console_ssl') {
    effQ = Math.min(30, effQ * (1 + (Math.abs(effGainDb) / 14) * 0.65));
  }

  if (band.shape === 'lowcut' || band.shape === 'highcut') {
    const order = Math.max(1, Math.min(16, Math.round(band.slope / 6)));
    const pairs = Math.floor(order / 2);
    const hasOdd = order % 2 === 1;
    const out: ComplexCoeff[] = [];
    for (let k = 0; k < pairs; k++) {
      const angle = (Math.PI * (2 * k + 1)) / (2 * order);
      const sinP = Math.sin(angle);
      let butterQ = sinP > 1e-4 ? 1 / (2 * sinP) : Math.SQRT1_2;
      if (k === pairs - 1 && effQ > 0.72) {
        butterQ = Math.max(butterQ, Math.min(12, effQ));
      }
      out.push(calcSingleBiquadCoeffs(band.shape, f0, 0, butterQ, sampleRate, naturalPhase));
    }
    if (hasOdd) {
      out.push(calcOnePoleCutCoeffs(band.shape, f0, sampleRate));
    }
    return out;
  }

  if (band.shape === 'tiltshelf' || band.shape === 'flattilt') {
    const halfG = effGainDb * 0.5;
    const shelfQ = band.shape === 'flattilt' ? 0.38 : Math.max(0.3, Math.min(2, effQ));
    return [
      calcSingleBiquadCoeffs('lowshelf', f0, -halfG, shelfQ, sampleRate, naturalPhase),
      calcSingleBiquadCoeffs('highshelf', f0, halfG, shelfQ, sampleRate, naturalPhase),
    ];
  }

  const stages: ComplexCoeff[] = [
    calcSingleBiquadCoeffs(band.shape, f0, effGainDb, effQ, sampleRate, naturalPhase),
  ];

  if (characterMode === 'pultec_trick' && band.shape === 'lowshelf' && effGainDb > 0.5) {
    stages.push(
      calcSingleBiquadCoeffs(
        'bell',
        Math.min(sampleRate * 0.45, f0 * 1.48),
        -effGainDb * 0.35,
        1.15,
        sampleRate,
        naturalPhase
      )
    );
  }

  return stages;
}

export function evaluateBandComplexResponse(
  band: AbleEqBand,
  freqHz: number,
  sampleRate = 48000,
  phaseMode: AbleEqPhaseMode = 'zero_latency',
  characterMode: AbleEqCharacterMode = 'clean_digital',
  dynamicGainOffsetDb = 0
): { magDb: number; phaseDeg: number } {
  const f = Math.max(10, Math.min(sampleRate * 0.49, freqHz));
  const w = (2 * Math.PI * f) / sampleRate;
  const cosW = Math.cos(w);
  const sinW = Math.sin(w);
  const cos2W = cosW * cosW - sinW * sinW;
  const sin2W = 2 * sinW * cosW;

  const stages = buildBandBiquadCascade(
    band,
    sampleRate,
    phaseMode,
    characterMode,
    dynamicGainOffsetDb
  );

  let magSq = 1;
  let phaseRad = 0;

  for (const c of stages) {
    const numRe = c.b0 + c.b1 * cosW + c.b2 * cos2W;
    const numIm = -c.b1 * sinW - c.b2 * sin2W;
    const denRe = 1 + c.a1 * cosW + c.a2 * cos2W;
    const denIm = -c.a1 * sinW - c.a2 * sin2W;

    const numMagSq = numRe * numRe + numIm * numIm;
    const denMagSq = Math.max(1e-18, denRe * denRe + denIm * denIm);
    magSq *= numMagSq / denMagSq;

    if (phaseMode !== 'linear_phase') {
      phaseRad += Math.atan2(numIm, numRe) - Math.atan2(denIm, denRe);
    }
  }

  // Wrap phase nicely to [-180, 180]
  let phaseDeg = (phaseRad * 180) / Math.PI;
  while (phaseDeg > 180) phaseDeg -= 360;
  while (phaseDeg < -180) phaseDeg += 360;

  return {
    magDb: Math.max(-48, Math.min(36, 10 * Math.log10(Math.max(1e-8, magSq)))),
    phaseDeg,
  };
}

export function evaluateAbleEqCurvePoint(
  state: AbleEqProState,
  freqHz: number,
  channelFilter: 'all' | AbleEqStereoMode = 'all',
  sampleRate = 48000,
  dynamicOffsets?: Record<string, number>
): { magDb: number; phaseDeg: number } {
  let totalDb = 0;
  let totalPhaseRad = 0;
  const wetScale = Math.max(0, Math.min(1, state.dryWetMix / 100));

  for (const band of state.bands) {
    if (!band.enabled) continue;
    if (channelFilter !== 'all' && band.stereoMode !== channelFilter) {
      continue;
    }
    const dynOffset = dynamicOffsets?.[band.id] ?? 0;
    const { magDb, phaseDeg } = evaluateBandComplexResponse(
      band,
      freqHz,
      sampleRate,
      state.phaseMode,
      state.characterMode,
      dynOffset
    );
    totalDb += magDb;
    totalPhaseRad += (phaseDeg * Math.PI) / 180;
  }

  let outPhaseDeg = (totalPhaseRad * 180) / Math.PI;
  if (state.phaseInvert) outPhaseDeg += 180;
  while (outPhaseDeg > 180) outPhaseDeg -= 360;
  while (outPhaseDeg < -180) outPhaseDeg += 360;

  return {
    magDb: Math.max(-48, Math.min(36, totalDb * wetScale)),
    phaseDeg: state.phaseMode === 'linear_phase' ? (state.phaseInvert ? 180 : 0) : outPhaseDeg,
  };
}

/**
 * Estimates transparent Auto-Gain makeup in dB from average perceived loudness shift
 * across the Fletcher-Munson critical vocal/midband weighting (150 Hz .. 6 kHz).
 */
export function computeAutoGainCompensationDb(state: AbleEqProState): number {
  const probeFreqs = [80, 160, 320, 640, 1200, 2400, 4800, 9600];
  const weights = [0.6, 0.9, 1.15, 1.3, 1.4, 1.25, 0.95, 0.65];
  let weightedSum = 0;
  let weightTotal = 0;

  for (let i = 0; i < probeFreqs.length; i++) {
    const { magDb } = evaluateAbleEqCurvePoint(state, probeFreqs[i], 'all');
    weightedSum += magDb * weights[i];
    weightTotal += weights[i];
  }

  const perceivedDeltaDb = weightedSum / Math.max(1e-6, weightTotal);
  return Number(Math.max(-18, Math.min(18, -perceivedDeltaDb)).toFixed(2));
}

/**
 * Proportionally scales gains of all selected bands (box-select Gain Scale).
 */
export function scaleSelectedBandsGain(
  bands: AbleEqBand[],
  selectedIds: string[],
  scaleFactor: number
): AbleEqBand[] {
  if (selectedIds.length === 0) return bands;
  const idSet = new Set(selectedIds);
  return bands.map((b) => {
    if (!idSet.has(b.id)) return b;
    const shapeMeta = ABLE_EQ_SHAPE_META[b.shape];
    if (!shapeMeta.usesGain) return b;
    return {
      ...b,
      gainDb: Math.max(-30, Math.min(30, Number((b.gainDb * scaleFactor).toFixed(2)))),
    };
  });
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export interface HarmonicGuideLine {
  order: 1 | 2 | 3 | 4 | 5;
  label: string;
  freqHz: number;
}

/**
 * Computes MIDI note frequency + exact 2nd, 3rd, 4th, and 5th harmonics (2f..5f) for Piano Ruler snapping.
 */
export function getPianoNoteAndHarmonics(midi: number): {
  midi: number;
  noteName: string;
  fundamentalHz: number;
  harmonics: HarmonicGuideLine[];
} {
  const clamped = Math.max(12, Math.min(108, Math.round(midi))); // C0..C8
  const pc = ((clamped % 12) + 12) % 12;
  const oct = Math.floor(clamped / 12) - 1;
  const f0 = 440 * Math.pow(2, (clamped - 69) / 12);
  const harmonics: HarmonicGuideLine[] = [];
  for (const order of [1, 2, 3, 4, 5] as const) {
    const fh = f0 * order;
    if (fh <= ABLE_EQ_MAX_HZ) {
      harmonics.push({
        order,
        label: order === 1 ? `${NOTE_NAMES[pc]}${oct}` : `${order}f`,
        freqHz: fh,
      });
    }
  }
  return {
    midi: clamped,
    noteName: `${NOTE_NAMES[pc]}${oct}`,
    fundamentalHz: Number(f0.toFixed(2)),
    harmonics,
  };
}

export function freqToNearestNoteLabel(freqHz: number): string {
  const midi = Math.round(69 + 12 * Math.log2(Math.max(15, freqHz) / 440));
  const pc = ((midi % 12) + 12) % 12;
  const oct = Math.floor(midi / 12) - 1;
  return `${NOTE_NAMES[pc]}${oct}`;
}

/**
 * Computes corrective EQ Match nodes from difference between Reference Spectrum and Target Spectrum.
 */
export function generateEqMatchBands(params: {
  referenceSpectrumDb: number[];
  targetSpectrumDb: number[];
  matchAmountPct: number;
  existingBandsCount?: number;
}): AbleEqBand[] {
  const { referenceSpectrumDb, targetSpectrumDb, matchAmountPct, existingBandsCount = 0 } = params;
  const len = Math.min(referenceSpectrumDb.length, targetSpectrumDb.length);
  if (len < 8 || matchAmountPct <= 0) return [];

  const amount = Math.max(0, Math.min(1, matchAmountPct / 100));
  const anchorFreqs = [65, 145, 340, 780, 1850, 4400, 9800];
  const maxAllowed = Math.max(0, MAX_ABLE_EQ_BANDS - existingBandsCount);
  const count = Math.min(anchorFreqs.length, maxAllowed);
  const out: AbleEqBand[] = [];

  for (let i = 0; i < count; i++) {
    const hz = anchorFreqs[i];
    const norm = ableEqFreqToNormX(hz, 20, 20000);
    const centerBin = Math.max(0, Math.min(len - 1, Math.round(norm * (len - 1))));
    const binStart = Math.max(0, centerBin - 2);
    const binEnd = Math.min(len - 1, centerBin + 2);
    let deltaSum = 0;
    let deltaCount = 0;
    for (let b = binStart; b <= binEnd; b++) {
      deltaSum += referenceSpectrumDb[b] - targetSpectrumDb[b];
      deltaCount++;
    }
    const rawDelta = deltaSum / Math.max(1, deltaCount);
    // Clamp surgical match delta cleanly to musical range [-12..+12 dB]
    const scaledGain = Math.max(-12, Math.min(12, Number((rawDelta * 0.72 * amount).toFixed(2))));
    if (Math.abs(scaledGain) < 0.25) continue;

    out.push(
      createAbleEqBand({
        number: existingBandsCount + out.length + 1,
        shape: i === 0 ? 'lowshelf' : i === anchorFreqs.length - 1 ? 'highshelf' : 'bell',
        freqHz: hz,
        gainDb: scaledGain,
        q: i === 0 || i === anchorFreqs.length - 1 ? 0.75 : 1.35,
      })
    );
  }
  return out;
}

/**
 * Generates a Dynamic Sidechain Carve band at the strongest cross-track collision peak.
 */
export function createMaskingCarveBand(params: {
  collisions: SpectralCollisionBand[];
  collisionTrackId: string;
  nextBandNumber: number;
}): AbleEqBand | null {
  const { collisions, collisionTrackId, nextBandNumber } = params;
  const top = collisions[0];
  if (!top) return null;

  const bandwidthOct = Math.max(0.25, Math.abs(Math.log2(Math.max(20, top.endHz) / Math.max(20, top.startHz))));
  const q = Math.max(1.0, Math.min(6.0, Number((1.35 / bandwidthOct).toFixed(2))));
  const rangeDb = Number((-Math.max(2.5, Math.min(9.0, top.intensity * 8.5))).toFixed(1));

  return createAbleEqBand({
    number: nextBandNumber,
    shape: 'bell',
    freqHz: Math.round(top.peakHz),
    gainDb: -1.0,
    q,
    dynamicEnabled: true,
    dynamicRangeDb: rangeDb,
    autoThreshold: true,
    attackMs: 3.5,
    releaseMs: 95,
    sidechainTrackId: collisionTrackId,
    color: '#ff5277',
  });
}

/**
 * Captures a compact 64-bin normalized log spectrum summary [20Hz..20kHz] from smoothed FFT columns.
 */
export function sample64BandProfileFromColumns(smoothedDb: Float32Array): number[] {
  const out = new Array<number>(64).fill(-90);
  const len = smoothedDb.length;
  if (len === 0) return out;
  for (let i = 0; i < 64; i++) {
    const idx = Math.min(len - 1, Math.round((i / 63) * (len - 1)));
    out[i] = Number(smoothedDb[idx].toFixed(2));
  }
  return out;
}

/**
 * Converts a MIDI pitch + harmonic ratio into a clamped AbleEQ band frequency (Hz).
 */
export function midiPitchToTrackedFreqHz(
  midiPitch: number,
  harmonicRatio: number = 1
): number {
  const fundamental = 440 * Math.pow(2, (midiPitch - 69) / 12);
  const scaled = fundamental * Math.max(0.25, Math.min(8, harmonicRatio || 1));
  return Math.max(ABLE_EQ_MIN_HZ, Math.min(ABLE_EQ_MAX_HZ, scaled));
}

/**
 * Computes normalized [0..1] spectral resonance prominence around a target frequency
 * from a linear/log magnitude spectrum (Pro-Q 4 style Spectral Dynamics trigger).
 */
export function computeSpectralResonanceFactor(params: {
  fftMagDb: Float32Array;
  sampleRate: number;
  targetHz: number;
  q: number;
  densityPct: number;
}): number {
  const { fftMagDb, sampleRate, targetHz, q, densityPct } = params;
  const binCount = fftMagDb.length;
  if (binCount < 8 || sampleRate <= 0) return 0;

  const nyquist = sampleRate * 0.5;
  const clampedHz = Math.max(20, Math.min(nyquist * 0.95, targetHz));
  const centerBin = Math.max(1, Math.min(binCount - 2, Math.round((clampedHz / nyquist) * (binCount - 1))));
  const bwOct = 1 / Math.max(0.5, q);
  const spanBins = Math.max(2, Math.min(32, Math.round(centerBin * bwOct * 0.45)));

  let peakDb = -120;
  for (let b = Math.max(1, centerBin - 2); b <= Math.min(binCount - 1, centerBin + 2); b++) {
    const val = fftMagDb[b];
    if (Number.isFinite(val) && val > peakDb) peakDb = val;
  }

  let neighborSum = 0;
  let neighborCount = 0;
  const outerLo = Math.max(1, centerBin - spanBins * 2);
  const outerHi = Math.min(binCount - 1, centerBin + spanBins * 2);
  for (let b = outerLo; b <= outerHi; b++) {
    if (Math.abs(b - centerBin) <= 2) continue;
    const val = fftMagDb[b];
    if (Number.isFinite(val)) {
      neighborSum += val;
      neighborCount++;
    }
  }
  const avgNeighborDb = neighborCount > 0 ? neighborSum / neighborCount : peakDb;
  const prominenceDb = Math.max(0, peakDb - avgNeighborDb);
  const densityNorm = Math.max(0.15, Math.min(1.5, (densityPct ?? 65) / 65));
  return Math.max(0, Math.min(1, ((prominenceDb - 2.5) / 14) * densityNorm));
}

