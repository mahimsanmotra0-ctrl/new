/**
 * Pure LFO & Envelope Follower Modulator Evaluation and Parameter Clamping
 */

import type {
  LfoWaveform,
  ModSyncDivision,
  ModulatorDevice,
  ModulatorKind,
} from '../types/daw';

export const MOD_SYNC_DIVISIONS: Array<{ id: ModSyncDivision; label: string; cyclesPerBeat: number }> = [
  { id: '1/1', label: '1 Bar', cyclesPerBeat: 0.25 },
  { id: '1/2', label: '1/2', cyclesPerBeat: 0.5 },
  { id: '1/4', label: '1/4', cyclesPerBeat: 1.0 },
  { id: '1/8', label: '1/8', cyclesPerBeat: 2.0 },
  { id: '1/16', label: '1/16', cyclesPerBeat: 4.0 },
  { id: '1/32', label: '1/32', cyclesPerBeat: 8.0 },
];

export function syncDivisionToCyclesPerBeat(div: ModSyncDivision): number {
  const found = MOD_SYNC_DIVISIONS.find((d) => d.id === div);
  return found ? found.cyclesPerBeat : 1.0;
}

export function resolveLfoFrequencyHz(params: {
  rateHz: number;
  syncEnabled: boolean;
  syncDivision: ModSyncDivision;
  bpm: number;
}): number {
  if (!params.syncEnabled) {
    return Math.max(0.05, Math.min(20, params.rateHz || 1));
  }
  const safeBpm = Math.max(40, Math.min(240, params.bpm || 120));
  const beatsPerSec = safeBpm / 60;
  return beatsPerSec * syncDivisionToCyclesPerBeat(params.syncDivision);
}

function pseudoHash01(stepIndex: number, seed: number): number {
  let x = (stepIndex * 374761393 + seed * 668265263) | 0;
  x = ((x ^ (x >> 13)) * 1274126177) | 0;
  return (((x ^ (x >> 16)) >>> 0) % 10000) / 10000;
}

/**
 * Evaluates a bipolar LFO waveform sample in [-1, +1] scaled by depth (0..1).
 */
export function evaluateLfoSample(params: {
  timeSec: number;
  bpm: number;
  rateHz: number;
  syncEnabled: boolean;
  syncDivision: ModSyncDivision;
  waveform: LfoWaveform;
  phaseDeg: number;
  depth: number;
  jitter?: number;
  jitterSeed?: number;
}): number {
  const freqHz = resolveLfoFrequencyHz(params);
  const phaseOffset = ((params.phaseDeg || 0) / 360) % 1;
  const totalCycles = Math.max(0, params.timeSec * freqHz) + phaseOffset;
  const cycleIdx = Math.floor(totalCycles * 8);
  const phase = ((totalCycles % 1) + 1) % 1;

  let raw = 0;
  switch (params.waveform) {
    case 'sine':
      raw = Math.sin(phase * 2 * Math.PI);
      break;
    case 'triangle':
      raw = phase < 0.25 ? phase * 4 : phase < 0.75 ? 2 - phase * 4 : phase * 4 - 4;
      break;
    case 'saw':
      raw = phase * 2 - 1;
      break;
    case 'square':
      raw = phase < 0.5 ? 1 : -1;
      break;
  }

  const jitterAmt = Math.max(0, Math.min(1, params.jitter ?? 0));
  if (jitterAmt > 0.001) {
    const noise = pseudoHash01(cycleIdx, params.jitterSeed ?? 17) * 2 - 1;
    raw = raw * (1 - jitterAmt * 0.45) + noise * jitterAmt * 0.65;
  }

  const clampedDepth = Math.max(0, Math.min(1, params.depth ?? 1));
  return Math.max(-1, Math.min(1, raw)) * clampedDepth;
}

/**
 * Steps a 1-pole attack/release envelope follower returning [0, 1].
 */
export function stepEnvelopeFollower(params: {
  prevEnv: number;
  inputPeakLinear: number;
  attackMs: number;
  releaseMs: number;
  sensitivity: number;
  dtMs: number;
}): number {
  const dt = Math.max(1, Math.min(250, params.dtMs));
  const sens = Math.max(0.05, Math.min(6, params.sensitivity || 1));
  const target = Math.max(0, Math.min(1, Math.abs(params.inputPeakLinear) * sens));
  const prev = Math.max(0, Math.min(1, params.prevEnv));

  const atk = Math.max(1, params.attackMs || 10);
  const rel = Math.max(5, params.releaseMs || 120);
  const tau = target > prev ? atk : rel;
  const coeff = 1 - Math.exp(-dt / tau);
  const next = prev + (target - prev) * coeff;
  return Math.max(0, Math.min(1, next));
}

/**
 * Computes final clamped parameter value after summing all active modulator contributions.
 */
export function computeModulatedParameterValue(
  baseValue: number,
  min: number,
  max: number,
  contributions: ReadonlyArray<{ signal: number; depthPct: number }>
): number {
  const span = max - min;
  if (span <= 0) return min;
  let offset = 0;
  for (const c of contributions) {
    const pct = Math.max(-100, Math.min(100, c.depthPct)) / 100;
    offset += c.signal * pct * span;
  }
  return Math.max(min, Math.min(max, baseValue + offset));
}

export function createDefaultModulator(
  kind: ModulatorKind,
  existingCount: number = 0
): ModulatorDevice {
  const num = existingCount + 1;
  const id = `mod_${kind}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  if (kind === 'env_follower') {
    return {
      id,
      kind: 'env_follower',
      name: `Env Follower ${num}`,
      enabled: true,
      rateHz: 1.0,
      syncEnabled: false,
      syncDivision: '1/4',
      waveform: 'sine',
      depth: 1.0,
      phaseDeg: 0,
      jitter: 0,
      envSourceTrackId: 'self',
      attackMs: 12,
      releaseMs: 140,
      sensitivity: 1.4,
      mappings: [],
    };
  }
  return {
    id,
    kind: 'lfo',
    name: `LFO ${num}`,
    enabled: true,
    rateHz: 1.25,
    syncEnabled: true,
    syncDivision: '1/4',
    waveform: 'sine',
    depth: 0.75,
    phaseDeg: 0,
    jitter: 0,
    envSourceTrackId: 'self',
    attackMs: 12,
    releaseMs: 140,
    sensitivity: 1.0,
    mappings: [],
  };
}
