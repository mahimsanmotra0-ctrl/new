import {
  AetherEnvelopeState,
  AetherFilterModel,
  AetherFilterState,
  AetherLfoSyncRate,
  AetherModRoute,
  AetherModSourceId,
  AetherModTargetId,
  AetherWarpMode,
  AetherWaveSettings,
  KeyInstrumentId,
  KeyInstrumentSettings,
} from '../types/daw';
import { KeyInstrumentCatalogItem } from './keyInstruments';
import { createDefaultAetherFxChain } from './masterFxRack';

export function isAetherWaveInstrumentId(id?: KeyInstrumentId): id is 'aether_wave' {
  return id === 'aether_wave';
}

export const AETHER_WAVE_CATALOG_ITEM: KeyInstrumentCatalogItem = {
  id: 'aether_wave',
  group: 'Group C: Synths & Leads',
  name: 'Aether Wave',
  subtitle: 'Flagship Wavetable · Dual Filters · Drag-Drop Matrix',
  instrumentType: 'synth',
  waveform: 'sawtooth',
  attack: 0.01,
  release: 0.42,
  filterCutoff: 12000,
  color: '#57d99f',
  badgeColor: '#4ea881',
};

export const AETHER_WARP_MODES: AetherWarpMode[] = [
  'Off',
  'Sync',
  'FM',
  'Bend +',
  'Bend -',
  'PWM',
  'Harmonic Stretch',
];

export const AETHER_FILTER_MODELS: AetherFilterModel[] = [
  'Analog LP 12dB',
  'Analog LP 24dB',
  'High-Pass',
  'Band-Pass',
  'Notch',
  'Comb Filter',
  'Formant (A-E-I-O-U)',
];

export const AETHER_LFO_SYNC_RATES: AetherLfoSyncRate[] = [
  '1/1',
  '1/2',
  '1/4',
  '1/8',
  '1/16',
  '1/16T',
];

export const AETHER_MOD_SOURCE_META: Record<
  AetherModSourceId,
  { label: string; shortLabel: string; color: string }
> = {
  env_1: { label: 'ENV 1 (Amp)', shortLabel: 'ENV 1', color: '#57d99f' },
  env_2: { label: 'ENV 2 (Mod)', shortLabel: 'ENV 2', color: '#9be28f' },
  env_3: { label: 'ENV 3 (Aux)', shortLabel: 'ENV 3', color: '#4ea881' },
  lfo_1: { label: 'LFO 1', shortLabel: 'LFO 1', color: '#57d99f' },
  lfo_2: { label: 'LFO 2', shortLabel: 'LFO 2', color: '#9be28f' },
  lfo_3: { label: 'LFO 3', shortLabel: 'LFO 3', color: '#c0a9cc' },
  lfo_4: { label: 'LFO 4', shortLabel: 'LFO 4', color: '#e5989b' },
  macro_1: { label: 'MACRO 1', shortLabel: 'M1', color: '#f59e0b' },
  macro_2: { label: 'MACRO 2', shortLabel: 'M2', color: '#d4a359' },
  macro_3: { label: 'MACRO 3', shortLabel: 'M3', color: '#c0a9cc' },
  macro_4: { label: 'MACRO 4', shortLabel: 'M4', color: '#e5989b' },
};

export const AETHER_MOD_TARGET_LABELS: Record<AetherModTargetId, string> = {
  osc1_pos: 'OSC 1 Wavetable Pos',
  osc1_warp: 'OSC 1 Warp',
  osc1_detune: 'OSC 1 Unison Detune',
  osc1_level: 'OSC 1 Level',
  osc2_pos: 'OSC 2 Wavetable Pos',
  osc2_warp: 'OSC 2 Warp',
  osc2_detune: 'OSC 2 Unison Detune',
  osc2_level: 'OSC 2 Level',
  osc3_pos: 'OSC 3 Wavetable Pos',
  osc3_warp: 'OSC 3 Warp',
  osc3_detune: 'OSC 3 Unison Detune',
  osc3_level: 'OSC 3 Level',
  noise_level: 'Noise / Sub Level',
  f1_cutoff: 'Filter 1 Cutoff',
  f1_res: 'Filter 1 Resonance',
  f1_drive: 'Filter 1 Drive',
  f1_mix: 'Filter 1 Mix',
  f2_cutoff: 'Filter 2 Cutoff',
  f2_res: 'Filter 2 Resonance',
  f2_drive: 'Filter 2 Drive',
  f2_mix: 'Filter 2 Mix',
};

export const LFO_SHAPE_PRESETS: Record<string, Array<{ x: number; y: number }>> = {
  Sine: [
    { x: 0, y: 0.5 },
    { x: 0.25, y: 0.98 },
    { x: 0.5, y: 0.5 },
    { x: 0.75, y: 0.02 },
    { x: 1, y: 0.5 },
  ],
  Wobble: [
    { x: 0, y: 0.08 },
    { x: 0.22, y: 0.94 },
    { x: 0.5, y: 0.85 },
    { x: 0.78, y: 0.14 },
    { x: 1, y: 0.08 },
  ],
  Staircase: [
    { x: 0, y: 0.95 },
    { x: 0.24, y: 0.95 },
    { x: 0.25, y: 0.65 },
    { x: 0.49, y: 0.65 },
    { x: 0.5, y: 0.35 },
    { x: 0.74, y: 0.35 },
    { x: 0.75, y: 0.1 },
    { x: 1, y: 0.1 },
  ],
  Ramp: [
    { x: 0, y: 0.02 },
    { x: 0.92, y: 0.98 },
    { x: 1, y: 0.02 },
  ],
};

export function createDefaultAetherWaveSettings(): AetherWaveSettings {
  return {
    activeTab: 'OSC',
    patchName: 'Aether Hyper Init',
    oscs: [
      {
        enabled: true,
        wavetableName: 'Aether Basic Morph',
        position: 38,
        warpMode: 'Bend +',
        warpAmount: 24,
        unisonVoices: 7,
        unisonDetune: 28,
        level: 82,
        pan: 0,
        semitone: 0,
      },
      {
        enabled: true,
        wavetableName: 'Glass Harmonic Grit',
        position: 64,
        warpMode: 'Sync',
        warpAmount: 32,
        unisonVoices: 5,
        unisonDetune: 36,
        level: 68,
        pan: 0.14,
        semitone: 12,
      },
      {
        enabled: false,
        wavetableName: 'Analog Swarm Saw',
        position: 82,
        warpMode: 'PWM',
        warpAmount: 45,
        unisonVoices: 3,
        unisonDetune: 18,
        level: 54,
        pan: -0.14,
        semitone: -12,
      },
    ],
    noise: {
      enabled: true,
      type: 'Pure Sub Sine',
      level: 52,
      tone: 64,
      toFilter1: false,
    },
    filters: [
      {
        enabled: true,
        model: 'Analog LP 24dB',
        cutoffHz: 2400,
        resonance: 34,
        drive: 18,
        keytrackPct: 50,
        mix: 100,
        routes: { osc1: true, osc2: true, osc3: true, smp: false },
      },
      {
        enabled: true,
        model: 'Formant (A-E-I-O-U)',
        cutoffHz: 4600,
        resonance: 46,
        drive: 12,
        keytrackPct: 25,
        mix: 48,
        routes: { osc1: false, osc2: true, osc3: false, smp: false, serial1To2: true },
      },
    ],
    envelopes: [
      {
        id: 'env_1',
        label: 'ENV 1',
        delaySec: 0,
        attackSec: 0.015,
        holdSec: 0.04,
        decaySec: 0.52,
        sustainPct: 72,
        releaseSec: 0.45,
        attackCurve: -0.25,
        decayCurve: 0.35,
      },
      {
        id: 'env_2',
        label: 'ENV 2',
        delaySec: 0,
        attackSec: 0.04,
        holdSec: 0.08,
        decaySec: 0.85,
        sustainPct: 34,
        releaseSec: 0.35,
        attackCurve: 0,
        decayCurve: 0.45,
      },
      {
        id: 'env_3',
        label: 'ENV 3',
        delaySec: 0.05,
        attackSec: 0.25,
        holdSec: 0.12,
        decaySec: 1.2,
        sustainPct: 50,
        releaseSec: 0.8,
        attackCurve: 0.2,
        decayCurve: 0.2,
      },
    ],
    selectedEnvIndex: 0,
    lfos: [
      { id: 'lfo_1', label: 'LFO 1', rateSync: '1/4', mode: 'Sync', points: [...LFO_SHAPE_PRESETS.Wobble] },
      { id: 'lfo_2', label: 'LFO 2', rateSync: '1/8', mode: 'Trigger', points: [...LFO_SHAPE_PRESETS.Sine] },
      { id: 'lfo_3', label: 'LFO 3', rateSync: '1/16', mode: 'Sync', points: [...LFO_SHAPE_PRESETS.Staircase] },
      { id: 'lfo_4', label: 'LFO 4', rateSync: '1/2', mode: 'Envelope', points: [...LFO_SHAPE_PRESETS.Ramp] },
    ],
    selectedLfoIndex: 0,
    macros: [
      { id: 'macro_1', label: 'BRIGHT', value: 42 },
      { id: 'macro_2', label: 'SPACE', value: 35 },
      { id: 'macro_3', label: 'WARP', value: 28 },
      { id: 'macro_4', label: 'GRIT', value: 18 },
    ],
    modRoutes: [
      { id: 'mod_init_1', source: 'lfo_1', target: 'f1_cutoff', amount: 0.32, bipolar: false, enabled: true },
      { id: 'mod_init_2', source: 'env_2', target: 'osc1_pos', amount: 0.28, bipolar: false, enabled: true },
      { id: 'mod_init_3', source: 'macro_1', target: 'osc2_warp', amount: 0.4, bipolar: false, enabled: true },
    ],
    fx: {
      chorusEnabled: true,
      chorusMix: 34,
      ottEnabled: true,
      ottDepth: 42,
      distEnabled: false,
      distDrive: 28,
      delayEnabled: true,
      delayMix: 26,
      reverbEnabled: true,
      reverbMix: 32,
      eqEnabled: true,
      eqHighGainDb: 2.4,
    },
    fxChain: createDefaultAetherFxChain(),
    adv: {
      oversampling: '2x',
      polyphony: 12,
      voiceMode: 'Poly',
      interpolation: 'Spectral',
      stereoWidthPct: 84,
      pitchBendRangeSt: 2,
    },
  };
}

export function createDefaultAetherKeySettings(): KeyInstrumentSettings {
  return {
    aetherWave: createDefaultAetherWaveSettings(),
  };
}

/**
 * Computes wavetable slice points in [-1..+1] morphing smoothly from pure Sine (pos=0)
 * through Triangle/Fold (pos=33) and Saw (pos=66) to jagged Harmonic Grit (pos=100),
 * with real-time Spectral Warp shaping.
 */
export function sampleWavetableSlice(
  position: number,
  warpMode: AetherWarpMode = 'Off',
  warpAmount: number = 0,
  sampleCount: number = 96
): number[] {
  const n = Math.max(24, sampleCount);
  const pos = Math.max(0, Math.min(100, position)) / 100;
  const warp = Math.max(0, Math.min(100, warpAmount)) / 100;
  const out: number[] = [];

  for (let i = 0; i < n; i++) {
    const rawPhase = i / (n - 1);
    let p = rawPhase;

    if (warpMode === 'Sync') {
      p = (rawPhase * (1 + warp * 2.5)) % 1;
    } else if (warpMode === 'Bend +') {
      p = Math.pow(rawPhase, 1 / (1 + warp * 2.4));
    } else if (warpMode === 'Bend -') {
      p = Math.pow(rawPhase, 1 + warp * 2.4);
    } else if (warpMode === 'PWM') {
      const duty = 0.5 - warp * 0.36;
      p = rawPhase < duty ? (rawPhase / Math.max(0.05, duty)) * 0.5 : 0.5 + ((rawPhase - duty) / Math.max(0.05, 1 - duty)) * 0.5;
    } else if (warpMode === 'FM') {
      p = (rawPhase + (warp * 0.24 * Math.sin(rawPhase * Math.PI * 6)) + 1) % 1;
    } else if (warpMode === 'Harmonic Stretch') {
      const shifted = Math.pow(rawPhase, 0.72 + (1 - warp) * 0.28);
      p = shifted;
    }

    const theta = p * Math.PI * 2;
    const wSine = Math.sin(theta);
    const wTri = (2 / Math.PI) * Math.asin(Math.sin(theta));
    const wSaw = 1 - 2 * p;
    const wJagged =
      Math.max(
        -1,
        Math.min(
          1,
          0.55 * wSaw +
            0.35 * Math.sin(theta * 5) +
            0.28 * Math.cos(theta * 11) +
            0.2 * Math.sin(theta * 17)
        )
      );

    let val: number;
    if (pos < 0.34) {
      const t = pos / 0.34;
      val = wSine * (1 - t) + wTri * t;
    } else if (pos < 0.68) {
      const t = (pos - 0.34) / 0.34;
      val = wTri * (1 - t) + wSaw * t;
    } else {
      const t = (pos - 0.68) / 0.32;
      val = wSaw * (1 - t) + wJagged * t;
    }

    if (warpMode === 'Harmonic Stretch' && warp > 0) {
      val = Math.max(-1, Math.min(1, val * (1 - warp * 0.25) + Math.sin(theta * (3 + warp * 5)) * warp * 0.35));
    }

    out.push(Math.max(-1, Math.min(1, Number(val.toFixed(4)))));
  }
  return out;
}

/**
 * Returns unison voice detune offsets across stereo field [-1..+1].
 */
export function computeUnisonSpreadLines(
  voices: number,
  detunePct: number
): Array<{ panOffset: number; weight: number }> {
  const count = Math.max(1, Math.min(16, Math.round(voices)));
  const spread = Math.max(0, Math.min(100, detunePct)) / 100;
  if (count === 1) return [{ panOffset: 0, weight: 1 }];

  const out: Array<{ panOffset: number; weight: number }> = [];
  for (let i = 0; i < count; i++) {
    const norm = (i / (count - 1)) * 2 - 1; // -1..+1
    const panOffset = Number((norm * (0.15 + spread * 0.85)).toFixed(3));
    const weight = Number((1 - Math.abs(norm) * 0.35).toFixed(3));
    out.push({ panOffset, weight });
  }
  return out;
}

/**
 * Generates normalized [0..1] magnitude curve across log-frequency axis [20Hz..20kHz]
 * for all 7 filter models (including Comb & Formant vowel peaks).
 */
export function computeFilterResponseCurve(
  filter: Pick<AetherFilterState, 'model' | 'cutoffHz' | 'resonance' | 'drive' | 'mix'>,
  steps: number = 64
): number[] {
  const n = Math.max(16, steps);
  const minLog = Math.log10(20);
  const maxLog = Math.log10(20000);
  const cutoffLog = Math.log10(Math.max(20, Math.min(18000, filter.cutoffHz)));
  const resNorm = Math.max(0, Math.min(100, filter.resonance)) / 100;
  const driveBoost = (Math.max(0, Math.min(100, filter.drive)) / 100) * 0.14;
  const out: number[] = [];

  for (let i = 0; i < n; i++) {
    const freqLog = minLog + (i / (n - 1)) * (maxLog - minLog);
    const delta = freqLog - cutoffLog;
    let mag = 0.5;

    switch (filter.model) {
      case 'Analog LP 12dB': {
        mag = 1 / (1 + Math.exp(delta * 4.5));
        mag += resNorm * 0.42 * Math.exp(-Math.pow(delta / 0.14, 2));
        break;
      }
      case 'Analog LP 24dB': {
        mag = 1 / (1 + Math.exp(delta * 8.2));
        mag += resNorm * 0.56 * Math.exp(-Math.pow(delta / 0.11, 2));
        break;
      }
      case 'High-Pass': {
        mag = 1 / (1 + Math.exp(-delta * 6.5));
        mag += resNorm * 0.46 * Math.exp(-Math.pow(delta / 0.12, 2));
        break;
      }
      case 'Band-Pass': {
        const bw = 0.36 - resNorm * 0.22;
        mag = Math.exp(-Math.pow(delta / Math.max(0.08, bw), 2)) * (0.72 + resNorm * 0.38);
        break;
      }
      case 'Notch': {
        const width = 0.22 - resNorm * 0.12;
        mag = 0.72 * (1 - Math.exp(-Math.pow(delta / Math.max(0.06, width), 2))) + resNorm * 0.12;
        break;
      }
      case 'Comb Filter': {
        const combFreq = 8 + resNorm * 10;
        const ripple = 0.5 + 0.5 * Math.cos((freqLog - cutoffLog) * Math.PI * combFreq);
        mag = 0.22 + ripple * (0.48 + resNorm * 0.32);
        break;
      }
      case 'Formant (A-E-I-O-U)': {
        // 3 formant peaks shifted smoothly by cutoff vowel position
        const shift = (cutoffLog - minLog) / (maxLog - minLog) - 0.5;
        const f1 = minLog + (0.34 + shift * 0.3) * (maxLog - minLog);
        const f2 = minLog + (0.58 - shift * 0.22) * (maxLog - minLog);
        const f3 = minLog + (0.78 + shift * 0.16) * (maxLog - minLog);
        const peak =
          0.65 * Math.exp(-Math.pow((freqLog - f1) / 0.13, 2)) +
          0.55 * Math.exp(-Math.pow((freqLog - f2) / 0.12, 2)) +
          0.42 * Math.exp(-Math.pow((freqLog - f3) / 0.1, 2));
        mag = 0.18 + peak * (0.65 + resNorm * 0.35);
        break;
      }
    }

    const dry = 0.5;
    const mixNorm = Math.max(0, Math.min(100, filter.mix)) / 100;
    const mixed = dry * (1 - mixNorm) + (mag + driveBoost * 0.4) * mixNorm;
    out.push(Math.max(0.03, Math.min(1, Number(mixed.toFixed(4)))));
  }
  return out;
}

export function evaluateLfoAtPhase(
  points: Array<{ x: number; y: number }>,
  phaseNorm: number
): number {
  const p = ((phaseNorm % 1) + 1) % 1;
  if (!points || points.length === 0) return 0.5;
  const sorted = [...points].sort((a, b) => a.x - b.x);
  if (p <= sorted[0].x) return sorted[0].y;
  if (p >= sorted[sorted.length - 1].x) return sorted[sorted.length - 1].y;
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (p >= a.x && p <= b.x) {
      const span = Math.max(0.0001, b.x - a.x);
      const t = (p - a.x) / span;
      return Math.max(0, Math.min(1, a.y + (b.y - a.y) * t));
    }
  }
  return 0.5;
}

export function computeEnvelopeNormalizedPoints(
  env: AetherEnvelopeState
): {
  xDelay: number;
  xAttack: number;
  xHold: number;
  xDecay: number;
  xSustain: number;
  xRelease: number;
  ySustain: number;
} {
  const d = Math.max(0, env.delaySec);
  const a = Math.max(0.01, env.attackSec);
  const h = Math.max(0, env.holdSec);
  const dec = Math.max(0.02, env.decaySec);
  const rel = Math.max(0.02, env.releaseSec);
  const susHold = 0.25;
  const total = Math.max(0.2, d + a + h + dec + susHold + rel);
  return {
    xDelay: d / total,
    xAttack: (d + a) / total,
    xHold: (d + a + h) / total,
    xDecay: (d + a + h + dec) / total,
    xSustain: (d + a + h + dec + susHold) / total,
    xRelease: 1,
    ySustain: Math.max(0, Math.min(1, env.sustainPct / 100)),
  };
}

export function upsertModulationRoute(
  routes: AetherModRoute[],
  source: AetherModSourceId,
  target: AetherModTargetId,
  amount: number = 0.35
): AetherModRoute[] {
  const existingIdx = routes.findIndex((r) => r.source === source && r.target === target);
  if (existingIdx >= 0) {
    return routes.map((r, i) => (i === existingIdx ? { ...r, enabled: true, amount } : r));
  }
  return [
    ...routes,
    {
      id: `mod_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      source,
      target,
      amount: Math.max(-1, Math.min(1, amount)),
      bipolar: false,
      enabled: true,
    },
  ];
}

export function computeModulatedTargetPreview(
  baseNormalized: number,
  target: AetherModTargetId,
  routes: AetherModRoute[],
  sourceLevels: Record<AetherModSourceId, number>
): {
  activeRoutes: AetherModRoute[];
  liveNormalized: number;
  minRangeNorm: number;
  maxRangeNorm: number;
} {
  const activeRoutes = routes.filter((r) => r.enabled && r.target === target);
  if (activeRoutes.length === 0) {
    return {
      activeRoutes,
      liveNormalized: baseNormalized,
      minRangeNorm: baseNormalized,
      maxRangeNorm: baseNormalized,
    };
  }

  let offset = 0;
  let minDelta = 0;
  let maxDelta = 0;
  for (const r of activeRoutes) {
    const srcVal = sourceLevels[r.source] ?? 0;
    const modInput = r.bipolar ? srcVal * 2 - 1 : srcVal;
    offset += modInput * r.amount;
    if (r.bipolar) {
      minDelta -= Math.abs(r.amount);
      maxDelta += Math.abs(r.amount);
    } else if (r.amount >= 0) {
      maxDelta += r.amount;
    } else {
      minDelta += r.amount;
    }
  }

  return {
    activeRoutes,
    liveNormalized: Math.max(0, Math.min(1, baseNormalized + offset)),
    minRangeNorm: Math.max(0, Math.min(1, baseNormalized + minDelta)),
    maxRangeNorm: Math.max(0, Math.min(1, baseNormalized + maxDelta)),
  };
}
