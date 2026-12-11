import type {
  AbleCompPreset,
  AbleCompPresetCategory,
  AbleCompProState,
  AbleCompSignalSource,
  AbleCompStyle,
} from '../types/ableCompPro';

export interface AbleCompStyleMeta {
  id: AbleCompStyle;
  label: string;
  shortLabel: string;
  tagline: string;
  accentColor: string;
  secondaryColor: string;
  glowRgba: string;
  defaultThresholdDb: number;
  defaultRatio: number;
  defaultKneeDb: number;
  defaultAttackMs: number;
  defaultReleaseMs: number;
  defaultAutoRelease: boolean;
}

export const ABLE_COMP_STYLES: AbleCompStyleMeta[] = [
  {
    id: 'clean_vca',
    label: 'Clean VCA',
    shortLabel: 'VCA',
    tagline: 'Transparent surgical dynamics',
    accentColor: '#38bdf8',
    secondaryColor: '#57d99f',
    glowRgba: 'rgba(56, 189, 248, 0.32)',
    defaultThresholdDb: -18,
    defaultRatio: 4.0,
    defaultKneeDb: 4.5,
    defaultAttackMs: 10,
    defaultReleaseMs: 120,
    defaultAutoRelease: false,
  },
  {
    id: 'punchy_fet',
    label: 'Punchy FET',
    shortLabel: 'FET',
    tagline: '1176-inspired fast snap & grit',
    accentColor: '#f59e0b',
    secondaryColor: '#fb7185',
    glowRgba: 'rgba(245, 158, 11, 0.34)',
    defaultThresholdDb: -22,
    defaultRatio: 8.0,
    defaultKneeDb: 1.5,
    defaultAttackMs: 0.8,
    defaultReleaseMs: 65,
    defaultAutoRelease: false,
  },
  {
    id: 'smooth_optical',
    label: 'Smooth Optical',
    shortLabel: 'OPTO',
    tagline: 'LA-2A-inspired program-dependent leveling',
    accentColor: '#a78bfa',
    secondaryColor: '#38bdf8',
    glowRgba: 'rgba(167, 139, 250, 0.32)',
    defaultThresholdDb: -20,
    defaultRatio: 3.2,
    defaultKneeDb: 14,
    defaultAttackMs: 24,
    defaultReleaseMs: 360,
    defaultAutoRelease: true,
  },
  {
    id: 'bus_glue',
    label: 'Bus Glue',
    shortLabel: 'GLUE',
    tagline: 'SSL-style cohesive mix-bus punch',
    accentColor: '#57d99f',
    secondaryColor: '#38bdf8',
    glowRgba: 'rgba(87, 217, 159, 0.32)',
    defaultThresholdDb: -14,
    defaultRatio: 4.0,
    defaultKneeDb: 6,
    defaultAttackMs: 30,
    defaultReleaseMs: 110,
    defaultAutoRelease: true,
  },
  {
    id: 'ott_3band',
    label: '3-Band OTT',
    shortLabel: 'OTT',
    tagline: 'Upward + downward multiband power',
    accentColor: '#c084fc',
    secondaryColor: '#38bdf8',
    glowRgba: 'rgba(192, 132, 252, 0.34)',
    defaultThresholdDb: -24,
    defaultRatio: 6.5,
    defaultKneeDb: 3,
    defaultAttackMs: 4.5,
    defaultReleaseMs: 95,
    defaultAutoRelease: false,
  },
  {
    id: 'vocal_leveler',
    label: 'Vocal Leveler',
    shortLabel: 'VOCAL',
    tagline: 'Ultra-smooth automatic vocal riding',
    accentColor: '#67e8f9',
    secondaryColor: '#a78bfa',
    glowRgba: 'rgba(103, 232, 249, 0.32)',
    defaultThresholdDb: -21,
    defaultRatio: 3.0,
    defaultKneeDb: 12,
    defaultAttackMs: 14,
    defaultReleaseMs: 220,
    defaultAutoRelease: true,
  },
  {
    id: 'pumping',
    label: 'Pumping',
    shortLabel: 'PUMP',
    tagline: 'Aggressive rhythmic envelope shaping',
    accentColor: '#fb923c',
    secondaryColor: '#f59e0b',
    glowRgba: 'rgba(251, 146, 60, 0.34)',
    defaultThresholdDb: -28,
    defaultRatio: 10.0,
    defaultKneeDb: 2,
    defaultAttackMs: 1.5,
    defaultReleaseMs: 165,
    defaultAutoRelease: false,
  },
];

export function getAbleCompStyleMeta(style: AbleCompStyle): AbleCompStyleMeta {
  return ABLE_COMP_STYLES.find((s) => s.id === style) ?? ABLE_COMP_STYLES[0];
}

export const ABLE_COMP_SIGNAL_SOURCES: {
  id: AbleCompSignalSource;
  label: string;
  shortLabel: string;
  description: string;
}[] = [
  {
    id: 'drum_loop',
    label: 'Punchy Drum Loop',
    shortLabel: 'Drum Loop',
    description: 'Tight kick & snare transients with crisp hi-hat tails',
  },
  {
    id: 'sub_vocal',
    label: 'Sustained Sub & Vocal',
    shortLabel: 'Sub & Vocal',
    description: 'Dense sub sustain paired with expressive vocal phrasing',
  },
  {
    id: 'master_mix',
    label: 'Full Master Mix',
    shortLabel: 'Master Mix',
    description: 'Broadband full-range mix energy across sub, mid, and air',
  },
  {
    id: 'dynamic_pluck',
    label: 'Dynamic Pluck',
    shortLabel: 'Dyn Pluck',
    description: 'Sharp percussive pluck spikes with rhythmic echo decay',
  },
];

export const ABLE_COMP_PRESET_CATEGORIES: AbleCompPresetCategory[] = [
  'Drums & Punch',
  'Vocal Glue',
  '3-Band OTT Smash',
  'Bus & Master',
  'Sidechain Pump',
];

export const ABLE_COMP_PRESETS: AbleCompPreset[] = [
  {
    id: 'default_vca',
    name: '< Default >',
    category: 'Bus & Master',
    description: 'Balanced Clean VCA starting point',
    patch: {
      style: 'clean_vca',
      thresholdDb: -18,
      ratio: 4.0,
      kneeDb: 4.5,
      attackMs: 10,
      releaseMs: 120,
      autoRelease: false,
      makeupGainDb: 2.0,
      rangeDb: -32,
      mixPct: 100,
      allButtonsIn: false,
      autoGain: true,
    },
  },
  {
    id: 'drums_parallel_punch',
    name: 'Drums Parallel NY Smash',
    category: 'Drums & Punch',
    description: 'Fast FET snap blended at 55% parallel mix',
    patch: {
      style: 'punchy_fet',
      thresholdDb: -26,
      ratio: 10.0,
      kneeDb: 1.0,
      attackMs: 1.2,
      releaseMs: 55,
      autoRelease: false,
      makeupGainDb: 5.5,
      rangeDb: -24,
      mixPct: 55,
      allButtonsIn: false,
      scHpfHz: 95,
      autoGain: false,
    },
  },
  {
    id: 'drums_all_buttons',
    name: '1176 All-Buttons Room Crush',
    category: 'Drums & Punch',
    description: 'Classic British-mode aggressive transient grab',
    patch: {
      style: 'punchy_fet',
      thresholdDb: -30,
      ratio: 20.5,
      kneeDb: 0.5,
      attackMs: 0.35,
      releaseMs: 42,
      autoRelease: false,
      makeupGainDb: 8.5,
      rangeDb: -30,
      mixPct: 48,
      allButtonsIn: true,
      scHpfHz: 60,
      autoGain: false,
    },
  },
  {
    id: 'drums_snare_snap',
    name: 'Snare Crack & Body',
    category: 'Drums & Punch',
    description: '22 ms attack lets the transient pop before clamping body',
    patch: {
      style: 'clean_vca',
      thresholdDb: -16.5,
      ratio: 5.2,
      kneeDb: 3.0,
      attackMs: 22,
      releaseMs: 88,
      autoRelease: false,
      makeupGainDb: 3.0,
      rangeDb: -24,
      mixPct: 100,
      allButtonsIn: false,
      scHpfHz: 140,
    },
  },
  {
    id: 'vocal_opto_glue',
    name: 'Silky Optical Vocal Ride',
    category: 'Vocal Glue',
    description: 'LA-2A-inspired soft knee leveling for lead vocals',
    patch: {
      style: 'smooth_optical',
      thresholdDb: -21,
      ratio: 3.2,
      kneeDb: 16,
      attackMs: 20,
      releaseMs: 340,
      autoRelease: true,
      makeupGainDb: 3.4,
      rangeDb: -18,
      mixPct: 100,
      allButtonsIn: false,
      scHpfHz: 110,
      autoGain: true,
    },
  },
  {
    id: 'vocal_pop_front',
    name: 'Pop Vocal Upfront Lock',
    category: 'Vocal Glue',
    description: 'Consistent forward vocal presence with gentle top polish',
    patch: {
      style: 'vocal_leveler',
      thresholdDb: -22.5,
      ratio: 4.4,
      kneeDb: 10,
      attackMs: 8.5,
      releaseMs: 160,
      autoRelease: true,
      makeupGainDb: 4.2,
      rangeDb: -20,
      mixPct: 92,
      allButtonsIn: false,
      scHpfHz: 135,
      autoGain: true,
    },
  },
  {
    id: 'ott_classic_smash',
    name: 'OTT Multiband Hyper-Energy',
    category: '3-Band OTT Smash',
    description: 'Signature upward + downward 3-band OTT punch',
    patch: {
      style: 'ott_3band',
      thresholdDb: -24,
      ratio: 7.5,
      kneeDb: 3.0,
      attackMs: 3.8,
      releaseMs: 90,
      autoRelease: false,
      makeupGainDb: 3.5,
      rangeDb: -28,
      mixPct: 78,
      ottUpwardPct: 68,
      ottDownwardPct: 74,
      ottTimePct: 95,
      ottLowMidHz: 120,
      ottMidHighHz: 2500,
      ottBands: {
        low: { solo: false, mute: false, gainDb: 1.5 },
        mid: { solo: false, mute: false, gainDb: 0.5 },
        high: { solo: false, mute: false, gainDb: 2.8 },
      },
    },
  },
  {
    id: 'ott_gentle_air',
    name: '3-Band OTT Gentle Sheen',
    category: '3-Band OTT Smash',
    description: 'Subtle upward detail boost without over-squashing',
    patch: {
      style: 'ott_3band',
      thresholdDb: -19,
      ratio: 3.6,
      kneeDb: 8.0,
      attackMs: 12,
      releaseMs: 160,
      autoRelease: true,
      makeupGainDb: 1.8,
      rangeDb: -16,
      mixPct: 45,
      ottUpwardPct: 38,
      ottDownwardPct: 42,
      ottTimePct: 145,
      ottLowMidHz: 140,
      ottMidHighHz: 2800,
      ottBands: {
        low: { solo: false, mute: false, gainDb: 0.6 },
        mid: { solo: false, mute: false, gainDb: 0.0 },
        high: { solo: false, mute: false, gainDb: 1.6 },
      },
    },
  },
  {
    id: 'bus_ssl_glue',
    name: 'Mix Bus SSL 4:1 Glue',
    category: 'Bus & Master',
    description: '30 ms attack punch + Auto release + 90 Hz SC filter',
    patch: {
      style: 'bus_glue',
      thresholdDb: -14,
      ratio: 4.0,
      kneeDb: 6.0,
      attackMs: 30,
      releaseMs: 110,
      autoRelease: true,
      makeupGainDb: 1.6,
      rangeDb: -12,
      mixPct: 100,
      scHpfHz: 90,
      stereoLinkPct: 92,
      autoGain: true,
    },
  },
  {
    id: 'master_transparent',
    name: 'Mastering Velvet 1.8:1',
    category: 'Bus & Master',
    description: 'Ultra-clean wide-knee bus density with M/S balance',
    patch: {
      style: 'clean_vca',
      thresholdDb: -12.5,
      ratio: 1.8,
      kneeDb: 14,
      attackMs: 35,
      releaseMs: 240,
      autoRelease: true,
      makeupGainDb: 1.1,
      rangeDb: -8,
      mixPct: 100,
      scHpfHz: 70,
      stereoMode: 'ms_balance',
      stereoLinkPct: 80,
      msBalancePct: -12,
      lookaheadMs: 1.5,
    },
  },
  {
    id: 'sidechain_4floor_pump',
    name: '4-on-the-Floor Sidechain Pump',
    category: 'Sidechain Pump',
    description: 'Deep rhythmic ducking synced for bass & synths',
    patch: {
      style: 'pumping',
      thresholdDb: -32,
      ratio: 12.0,
      kneeDb: 1.5,
      attackMs: 0.5,
      releaseMs: 185,
      autoRelease: false,
      makeupGainDb: 2.4,
      rangeDb: -36,
      mixPct: 100,
      scExternal: true,
      scHpfHz: 45,
      scLpfHz: 4200,
      lookaheadMs: 2.5,
      holdMs: 18,
    },
  },
  {
    id: 'sidechain_vocal_pocket',
    name: 'Instrument Vocal Pocket SC',
    category: 'Sidechain Pump',
    description: 'Mid-focused gentle ducking to carve room for lead vocals',
    patch: {
      style: 'pumping',
      thresholdDb: -24,
      ratio: 4.5,
      kneeDb: 8.0,
      attackMs: 6.0,
      releaseMs: 210,
      autoRelease: true,
      makeupGainDb: 0.0,
      rangeDb: -14,
      mixPct: 85,
      scExternal: true,
      scHpfHz: 220,
      scLpfHz: 6500,
      stereoMode: 'mid_only',
    },
  },
];

export function createDefaultAbleCompProState(
  overrides?: Partial<AbleCompProState>
): AbleCompProState {
  return {
    bypassed: false,
    style: 'clean_vca',
    presetName: '< Default >',
    signalSource: 'drum_loop',
    viewDensity: 'standard',
    rackViewMode: 'compact',
    rackWidthPx: 392,
    analyzerHeightPx: 112,
    bayPane: 'split',
    oversampling: '2x',
    autoGain: true,
    allButtonsIn: false,

    thresholdDb: -18,
    ratio: 4.0,
    kneeDb: 4.5,
    attackMs: 10,
    releaseMs: 120,
    autoRelease: false,
    makeupGainDb: 2.0,
    rangeDb: -32,
    mixPct: 100,

    ottUpwardPct: 58,
    ottDownwardPct: 68,
    ottTimePct: 100,
    ottLowMidHz: 120,
    ottMidHighHz: 2500,
    ottBands: {
      low: { solo: false, mute: false, gainDb: 1.0 },
      mid: { solo: false, mute: false, gainDb: 0.5 },
      high: { solo: false, mute: false, gainDb: 2.0 },
    },

    scDrawerOpen: false,
    scHpfHz: 85,
    scLpfHz: 16000,
    scExternal: false,
    scAudition: false,
    stereoLinkPct: 100,
    stereoMode: 'stereo',
    msBalancePct: 0,
    lookaheadMs: 1.0,
    holdMs: 8,

    ...overrides,
  };
}

/**
 * Computes pure visual transfer curve output dB for an input level in [-60, 0] dB.
 * Supports smooth knee, downward compression, Range/Max GR cap, All-Buttons In FET boost,
 * and 3-Band OTT upward expansion + downward squash.
 */
export function evaluateAbleCompTransfer(
  inputDb: number,
  state: AbleCompProState
): { outputDb: number; gainReductionDb: number; upwardBoostDb: number } {
  const x = Math.max(-60, Math.min(0, inputDb));
  if (state.bypassed) {
    return { outputDb: x, gainReductionDb: 0, upwardBoostDb: 0 };
  }

  const effectiveRatio =
    state.style === 'punchy_fet' && state.allButtonsIn
      ? 24
      : state.ratio >= 20.2
      ? 60
      : Math.max(1, state.ratio);

  // Style character modifiers for animated morphing curves
  const styleKneeMod =
    state.style === 'smooth_optical'
      ? Math.max(state.kneeDb, 10)
      : state.style === 'punchy_fet'
      ? Math.min(state.kneeDb, 3.5)
      : state.style === 'vocal_leveler'
      ? Math.max(state.kneeDb, 8)
      : state.kneeDb;

  const T = state.thresholdDb;
  const W = Math.max(0, styleKneeMod);
  const slope = 1 / effectiveRatio;

  let yDown = x;
  if (W <= 0.05) {
    if (x > T) {
      yDown = T + (x - T) * slope;
    }
  } else {
    const delta = x - T;
    if (2 * delta < -W) {
      yDown = x;
    } else if (2 * Math.abs(delta) <= W) {
      const k = delta + W / 2;
      yDown = x + ((slope - 1) * k * k) / (2 * W);
    } else {
      yDown = T + delta * slope;
    }
  }

  // Upward boost in 3-Band OTT mode below threshold
  let upwardBoostDb = 0;
  if (state.style === 'ott_3band') {
    const upFactor = (state.ottUpwardPct / 100) * 0.42;
    const downFactor = 0.45 + (state.ottDownwardPct / 100) * 0.55;
    // Scale downward squash by ottDownwardPct
    const rawDownGr = Math.max(0, x - yDown);
    yDown = x - rawDownGr * downFactor;

    const upThreshold = Math.min(-14, T - 6);
    if (x < upThreshold && x > -58) {
      const below = upThreshold - x;
      const taper = Math.max(0, Math.min(1, (x + 58) / 14));
      upwardBoostDb = Math.min(14, below * upFactor * taper);
    }
  }

  // Apply Range / Max GR cap
  const maxGrCap = Math.abs(state.rangeDb);
  let gr = Math.max(0, x - yDown);
  if (maxGrCap > 0.1 && gr > maxGrCap) {
    gr = maxGrCap;
    yDown = x - gr;
  }

  // Apply dry/wet mix visually on the transfer curve
  const mix = Math.max(0, Math.min(1, state.mixPct / 100));
  const processedY = yDown + upwardBoostDb;
  const blendedY = x * (1 - mix) + processedY * mix;

  return {
    outputDb: Math.max(-60, Math.min(0, blendedY)),
    gainReductionDb: gr * mix,
    upwardBoostDb: upwardBoostDb * mix,
  };
}

/**
 * Estimates Auto-Gain Compensation in dB from current compression parameters.
 */
export function computeAutoGainCompensationDb(state: AbleCompProState): number {
  if (state.bypassed) return 0;
  const ratioFactor =
    state.style === 'punchy_fet' && state.allButtonsIn
      ? 1 - 1 / 20
      : 1 - 1 / Math.max(1, state.ratio >= 20.2 ? 32 : state.ratio);
  const depth = Math.max(0, -10 - state.thresholdDb) * 0.28 * ratioFactor;
  const ottOffset = state.style === 'ott_3band' ? (state.ottDownwardPct - state.ottUpwardPct) * 0.04 : 0;
  const mix = state.mixPct / 100;
  return Number(Math.max(-6, Math.min(18, (depth + ottOffset) * mix)).toFixed(1));
}

export interface SimulatedAudioFrame {
  inputDb: number;
  inputLeftDb: number;
  inputRightDb: number;
  lowDb: number;
  midDb: number;
  highDb: number;
  crestDb: number;
  waveformAmp: number;
}

/**
 * Generates deterministic, musical 60 FPS animated signal telemetry for the 4 preview sources.
 */
export function sampleSimulatedSignalFrame(
  source: AbleCompSignalSource,
  timeSec: number
): SimulatedAudioFrame {
  const bpm = source === 'drum_loop' ? 124 : source === 'dynamic_pluck' ? 128 : source === 'master_mix' ? 122 : 94;
  const beatPhase = ((timeSec * bpm) / 60) % 4;
  const stepPhase = beatPhase % 1;
  const subStep = (beatPhase * 2) % 1;

  let rawNorm = 0.25;
  let lowNorm = 0.3;
  let midNorm = 0.25;
  let highNorm = 0.2;
  let stereoSkew = Math.sin(timeSec * 2.1) * 0.05;
  let crestDb = 8.5;

  if (source === 'drum_loop') {
    const kick = Math.exp(-stepPhase * 7.5) * 0.92;
    const snare = Math.exp(-Math.max(0, ((beatPhase + 3) % 2) - 0) * 9.5) * 0.85;
    const hat = Math.exp(-subStep * 14) * 0.38;
    const groove = 0.08 * (0.5 + 0.5 * Math.sin(timeSec * 5.2));
    rawNorm = Math.min(0.99, Math.max(kick, snare * 0.95) + hat * 0.28 + groove);
    lowNorm = Math.min(0.98, kick * 1.02 + 0.14);
    midNorm = Math.min(0.95, snare * 0.96 + kick * 0.32 + 0.12);
    highNorm = Math.min(0.94, hat * 1.25 + snare * 0.55 + 0.1);
    stereoSkew = Math.sin(timeSec * 6.4) * 0.07;
    crestDb = 11.4 + (kick + snare) * 3.8;
  } else if (source === 'sub_vocal') {
    const subPulse = 0.58 + 0.24 * Math.sin(timeSec * Math.PI * 1.5) * Math.exp(-((beatPhase % 2) * 0.6));
    const vocalPhrase =
      Math.max(0, Math.sin(timeSec * 1.7 + 0.4)) * 0.45 +
      0.26 * Math.sin(timeSec * 4.3) * Math.cos(timeSec * 1.1);
    rawNorm = Math.min(0.94, Math.max(0.24, subPulse * 0.62 + Math.abs(vocalPhrase) * 0.52));
    lowNorm = Math.min(0.96, subPulse * 0.98);
    midNorm = Math.min(0.92, 0.34 + Math.abs(vocalPhrase) * 0.72);
    highNorm = Math.min(0.84, 0.18 + Math.abs(vocalPhrase) * 0.55 + 0.08 * Math.sin(timeSec * 11));
    stereoSkew = Math.sin(timeSec * 1.9) * 0.04;
    crestDb = 6.2 + Math.abs(vocalPhrase) * 3.5;
  } else if (source === 'master_mix') {
    const kick = Math.exp(-stepPhase * 6.2) * 0.55;
    const density = 0.48 + 0.14 * Math.sin(timeSec * 3.1) + 0.09 * Math.cos(timeSec * 7.7);
    rawNorm = Math.min(0.98, density + kick * 0.45);
    lowNorm = Math.min(0.96, 0.44 + kick * 0.54);
    midNorm = Math.min(0.94, 0.46 + 0.22 * Math.sin(timeSec * 4.2 + 1.0) + kick * 0.25);
    highNorm = Math.min(0.92, 0.36 + 0.26 * Math.abs(Math.sin(timeSec * 8.4)) + 0.12);
    stereoSkew = Math.sin(timeSec * 3.6) * 0.08;
    crestDb = 7.4 + kick * 3.2;
  } else {
    // dynamic_pluck
    const arpPhase = (beatPhase * 2) % 1;
    const pluck = Math.exp(-arpPhase * 8.5) * (0.65 + 0.3 * Math.sin(beatPhase * Math.PI * 0.5));
    const tail = 0.14 + 0.08 * Math.sin(timeSec * 2.7);
    rawNorm = Math.min(0.97, pluck + tail);
    lowNorm = Math.min(0.82, pluck * 0.48 + tail * 0.6);
    midNorm = Math.min(0.96, pluck * 0.96 + tail);
    highNorm = Math.min(0.95, pluck * 0.88 + tail * 0.8);
    stereoSkew = Math.sin(timeSec * 7.2) * 0.11;
    crestDb = 12.6 + pluck * 4.6;
  }

  const normToDb = (n: number) => Math.max(-58, Math.min(-0.4, -54 + Math.pow(Math.max(0.01, n), 0.72) * 53.6));
  const inputDb = normToDb(rawNorm);
  const inputLeftDb = normToDb(Math.max(0.01, Math.min(0.99, rawNorm + stereoSkew)));
  const inputRightDb = normToDb(Math.max(0.01, Math.min(0.99, rawNorm - stereoSkew)));

  return {
    inputDb,
    inputLeftDb,
    inputRightDb,
    lowDb: normToDb(lowNorm),
    midDb: normToDb(midNorm),
    highDb: normToDb(highNorm),
    crestDb,
    waveformAmp: rawNorm,
  };
}
