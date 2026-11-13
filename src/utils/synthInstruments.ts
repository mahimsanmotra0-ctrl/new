import {
  AnalogLfoTarget,
  ChiptuneArpMode,
  KeyInstrumentId,
  KeyInstrumentSettings,
  Track,
  UnisonVoiceCount,
} from '../types/daw';

export type SynthInstrumentId =
  | 'supersaw_lead'
  | 'analog_poly'
  | 'fm_crystal_bell'
  | 'warm_ambient_pad'
  | 'chiptune_retro';

export interface SynthInstrumentCatalogItem {
  id: SynthInstrumentId;
  group: 'Group C: Synths & Leads';
  name: string;
  subtitle: string;
  instrumentType: Track['instrumentType'];
  soundfontInstrumentId?: string;
  waveform: Track['waveform'];
  attack: number;
  release: number;
  filterCutoff: number;
  color: string;
  badgeColor: string;
}

export const SYNTH_INSTRUMENT_IDS: ReadonlySet<KeyInstrumentId> = new Set<KeyInstrumentId>([
  'supersaw_lead',
  'analog_poly',
  'fm_crystal_bell',
  'warm_ambient_pad',
  'chiptune_retro',
]);

export function isSynthInstrumentId(id?: KeyInstrumentId): id is SynthInstrumentId {
  return Boolean(id && SYNTH_INSTRUMENT_IDS.has(id));
}

export const DEFAULT_CHIP_STEPS: boolean[] = [
  true, false, true, false,
  true, false, false, true,
  true, false, true, false,
  true, true, false, true,
];

export const GROUP_C_SYNTH_INSTRUMENTS: SynthInstrumentCatalogItem[] = [
  {
    id: 'supersaw_lead',
    group: 'Group C: Synths & Leads',
    name: 'SuperSaw Lead',
    subtitle: '7-Line Unison · Detune & Spread',
    instrumentType: 'lead',
    soundfontInstrumentId: 'synth_wavetable_poly',
    waveform: 'sawtooth',
    attack: 0.008,
    release: 0.28,
    filterCutoff: 14500,
    color: '#38bdf8',
    badgeColor: '#0ea5e9',
  },
  {
    id: 'analog_poly',
    group: 'Group C: Synths & Leads',
    name: 'Analog Poly Synth',
    subtitle: 'Dual Osc · SVF Filter & ADSR',
    instrumentType: 'synth',
    soundfontInstrumentId: 'synth_analog_sub',
    waveform: 'sawtooth',
    attack: 0.015,
    release: 0.42,
    filterCutoff: 3600,
    color: '#f97316',
    badgeColor: '#ea580c',
  },
  {
    id: 'fm_crystal_bell',
    group: 'Group C: Synths & Leads',
    name: 'FM Crystal Bell / Pluck',
    subtitle: 'Harmonic Spectrum · FM Ratio',
    instrumentType: 'pluck',
    soundfontInstrumentId: 'synth_dx7_fm',
    waveform: 'sine',
    attack: 0.003,
    release: 0.95,
    filterCutoff: 16000,
    color: '#a5f3fc',
    badgeColor: '#22d3ee',
  },
  {
    id: 'warm_ambient_pad',
    group: 'Group C: Synths & Leads',
    name: 'Warm Ambient Pad',
    subtitle: 'Cloud Morph · 10s Slow Attack',
    instrumentType: 'pad',
    soundfontInstrumentId: 'synth_modular_hybrid',
    waveform: 'triangle',
    attack: 2.4,
    release: 2.2,
    filterCutoff: 4200,
    color: '#c084fc',
    badgeColor: '#a855f7',
  },
  {
    id: 'chiptune_retro',
    group: 'Group C: Synths & Leads',
    name: 'Chiptune / 8-Bit Retro Synth',
    subtitle: 'CRT 16-Step · PWM & Bitcrush',
    instrumentType: 'lead',
    soundfontInstrumentId: 'synth_modular_hybrid',
    waveform: 'square',
    attack: 0.002,
    release: 0.14,
    filterCutoff: 11000,
    color: '#4ade80',
    badgeColor: '#22c55e',
  },
];

export const ANALOG_LFO_TARGETS: AnalogLfoTarget[] = [
  'Filter Cutoff',
  'Osc Pitch',
  'Pulse Width',
  'Amp Tremolo',
  'Osc 2 Detune',
];

export function createDefaultSynthInstrumentSettings(id: SynthInstrumentId): KeyInstrumentSettings {
  switch (id) {
    case 'supersaw_lead':
      return {
        unisonVoices: 7,
        detuneSpread: 54,
        stereoSpread: 68,
        hpfCutoffHz: 110,
      };
    case 'analog_poly':
      return {
        oscMix: 38,
        svfCutoffHz: 3600,
        svfResonanceQ: 4.2,
        envAttackSec: 0.018,
        envDecaySec: 0.42,
        envSustainPct: 68,
        envReleaseSec: 0.55,
        lfoRoute: 'Filter Cutoff',
      };
    case 'fm_crystal_bell':
      return {
        fmRatio: 3.5,
        modDecayMs: 420,
        shimmerAirBoost: 64,
        pitchEnvDepth: 7,
      };
    case 'warm_ambient_pad':
      return {
        padAttackSec: 2.8,
        padLfoSweepHz: 0.28,
        chorusEnsembleMix: 66,
        airBoostDb: 5.5,
      };
    case 'chiptune_retro':
      return {
        pwmDutyPct: 25,
        bitcrushBits: 4,
        arpMode: 'Up',
        chipSteps: [...DEFAULT_CHIP_STEPS],
      };
  }
}

// ============================================================================
// 1. SUPERSAW LEAD MATH
// ============================================================================

export interface SuperSawVoiceLine {
  index: number;
  active: boolean;
  detuneNorm: number; // -1..+1
  panNorm: number; // -1..+1
  yOffsetPx: number;
  opacity: number;
  points: string;
}

/**
 * Generates parallel glowing sawtooth waveform lines that fan out smoothly
 * when width / stereo spread / detune spread increases and collapse tightly at 0%.
 * Always yields maxSlots (default 7 for visual display, or 9 when 9 voices active)
 * with active voices illuminated and spread scaled by width parameters.
 */
export function computeSuperSawVoiceLines(params: {
  unisonVoices: UnisonVoiceCount;
  detuneSpreadPct: number;
  stereoSpreadPct: number;
  hpfCutoffHz: number;
  phaseSec: number;
  widthPx?: number;
  heightPx?: number;
}): { lines: SuperSawVoiceLine[]; fanSpanPx: number } {
  const {
    unisonVoices,
    detuneSpreadPct,
    stereoSpreadPct,
    hpfCutoffHz,
    phaseSec,
    widthPx = 300,
    heightPx = 118,
  } = params;

  const lineCount = unisonVoices === 9 ? 9 : 7;
  const centerIdx = (lineCount - 1) / 2;
  const stereoNorm = Math.max(0, Math.min(1, stereoSpreadPct / 100));
  const detuneNorm = Math.max(0, Math.min(1, detuneSpreadPct / 100));
  // Combined visual fan width driven strongly by Stereo Spread (width knob) + Detune Spread
  const fanWidthNorm = Math.max(0, Math.min(1, stereoNorm * 0.78 + detuneNorm * 0.22));
  const maxFanHalfPx = (heightPx * 0.34) * fanWidthNorm;
  const hpfAtten = 1 - Math.min(0.45, Math.max(0, (hpfCutoffHz - 20) / 1400));
  const waveAmp = heightPx * 0.14 * hpfAtten;

  const lines: SuperSawVoiceLine[] = [];
  const sampleSteps = 44;

  for (let i = 0; i < lineCount; i++) {
    const rel = centerIdx === 0 ? 0 : (i - centerIdx) / centerIdx; // -1 .. +1
    const halfVisible = Math.floor(unisonVoices / 2);
    const distFromCenter = Math.abs(i - centerIdx);
    const isActive = distFromCenter <= halfVisible + 0.001;

    const yOffsetPx = rel * maxFanHalfPx;
    const detuneRate = rel * (0.25 + detuneNorm * 2.4);
    const phaseShift = rel * (0.18 + detuneNorm * 1.45) + phaseSec * (1.2 + detuneRate);
    const baseY = heightPx / 2 + yOffsetPx;

    const pts: string[] = [];
    for (let s = 0; s <= sampleSteps; s++) {
      const t = s / sampleSteps;
      const x = t * widthPx;
      // Smooth saw-like cycle with subtle harmonic roundness
      const cyc = ((t * 3 + phaseShift) % 1 + 1) % 1;
      const saw = 1 - 2 * cyc;
      const y = baseY - saw * waveAmp;
      pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }

    const centerWeight = 1 - Math.abs(rel) * 0.45;
    lines.push({
      index: i,
      active: isActive,
      detuneNorm: rel,
      panNorm: rel * stereoNorm,
      yOffsetPx,
      opacity: isActive ? Math.max(0.32, centerWeight) : 0.14,
      points: pts.join(' '),
    });
  }

  return { lines, fanSpanPx: maxFanHalfPx * 2 };
}

// ============================================================================
// 2. ANALOG POLY SYNTH (SVF FILTER + ADSR)
// ============================================================================

export interface SvfCurvePoint {
  freqHz: number;
  xNorm: number;
  db: number;
  yNorm: number;
}

const SVF_MIN_HZ = 30;
const SVF_MAX_HZ = 18000;
const SVF_MIN_Q = 0.5;
const SVF_MAX_Q = 14.0;
const SVF_MIN_DB = -30;
const SVF_MAX_DB = 18;

/**
 * 2-pole low-pass State Variable Filter (SVF) magnitude response in dB.
 */
export function evaluateSvfLowpassDb(freqHz: number, cutoffHz: number, resonanceQ: number): number {
  const f = Math.max(10, freqHz);
  const fc = Math.max(SVF_MIN_HZ, Math.min(SVF_MAX_HZ, cutoffHz));
  const q = Math.max(SVF_MIN_Q, Math.min(SVF_MAX_Q, resonanceQ));
  const w = f / fc;
  const real = 1 - w * w;
  const imag = w / q;
  const mag = 1 / Math.sqrt(real * real + imag * imag);
  const db = 20 * Math.log10(Math.max(1e-4, mag));
  return Math.max(SVF_MIN_DB, Math.min(SVF_MAX_DB, db));
}

export function svfParamsToNormalizedCoords(
  cutoffHz: number,
  resonanceQ: number
): { xNorm: number; yNorm: number } {
  const clampedHz = Math.max(SVF_MIN_HZ, Math.min(SVF_MAX_HZ, cutoffHz));
  const clampedQ = Math.max(SVF_MIN_Q, Math.min(SVF_MAX_Q, resonanceQ));
  const logMin = Math.log10(SVF_MIN_HZ);
  const logMax = Math.log10(SVF_MAX_HZ);
  const xNorm = (Math.log10(clampedHz) - logMin) / (logMax - logMin);
  // Peak resonance at cutoff is ~20*log10(Q)
  const peakDb = Math.max(SVF_MIN_DB, Math.min(SVF_MAX_DB, 20 * Math.log10(clampedQ)));
  const yNorm = 1 - (peakDb - SVF_MIN_DB) / (SVF_MAX_DB - SVF_MIN_DB);
  return {
    xNorm: Math.max(0, Math.min(1, xNorm)),
    yNorm: Math.max(0, Math.min(1, yNorm)),
  };
}

export function svfNormalizedCoordsToParams(
  xNorm: number,
  yNorm: number
): { cutoffHz: number; resonanceQ: number } {
  const cx = Math.max(0, Math.min(1, xNorm));
  const cy = Math.max(0, Math.min(1, yNorm));
  const logMin = Math.log10(SVF_MIN_HZ);
  const logMax = Math.log10(SVF_MAX_HZ);
  const cutoffHz = Math.round(Math.pow(10, logMin + cx * (logMax - logMin)));
  const targetPeakDb = SVF_MIN_DB + (1 - cy) * (SVF_MAX_DB - SVF_MIN_DB);
  const clampedPeakDb = Math.max(-6, Math.min(22.9, targetPeakDb));
  const resonanceQ = Number(
    Math.max(SVF_MIN_Q, Math.min(SVF_MAX_Q, Math.pow(10, clampedPeakDb / 20))).toFixed(2)
  );
  return { cutoffHz, resonanceQ };
}

export function computeSvfFilterResponse(
  cutoffHz: number,
  resonanceQ: number,
  steps: number = 48
): SvfCurvePoint[] {
  const n = Math.max(12, steps);
  const logMin = Math.log10(SVF_MIN_HZ);
  const logMax = Math.log10(SVF_MAX_HZ);
  const pts: SvfCurvePoint[] = [];

  for (let i = 0; i <= n; i++) {
    const xNorm = i / n;
    const freqHz = Math.pow(10, logMin + xNorm * (logMax - logMin));
    const db = evaluateSvfLowpassDb(freqHz, cutoffHz, resonanceQ);
    const yNorm = 1 - (db - SVF_MIN_DB) / (SVF_MAX_DB - SVF_MIN_DB);
    pts.push({ freqHz, xNorm, db, yNorm: Math.max(0, Math.min(1, yNorm)) });
  }
  return pts;
}

export function formatEnvelopeTime(seconds: number): string {
  if (seconds < 1) {
    return `${Math.round(seconds * 1000)} ms`;
  }
  return `${seconds.toFixed(2)} s`;
}

// ============================================================================
// 3. FM CRYSTAL BELL / PLUCK SPECTRUM MATH
// ============================================================================

/**
 * Computes fast-decaying harmonic spectrum bars (0..1) shaped by FM Ratio,
 * Modulator Decay time (ms), Shimmer high-shelf boost, and Pitch Envelope depth.
 */
export function computeFmSpectrumBars(params: {
  fmRatio: number;
  modDecayMs: number;
  shimmerAirBoost: number;
  pitchEnvDepth: number;
  ageSec: number;
  numBars?: number;
}): number[] {
  const {
    fmRatio,
    modDecayMs,
    shimmerAirBoost,
    pitchEnvDepth,
    ageSec,
    numBars = 16,
  } = params;

  const bars: number[] = [];
  const modTau = Math.max(0.04, modDecayMs / 1000) * 0.9;
  const t = Math.max(0, ageSec);
  const shimmerNorm = Math.max(0, Math.min(1, shimmerAirBoost / 100));
  const pitchFactor = 1 + Math.abs(pitchEnvDepth) / 48;
  const nonIntPenalty = Math.abs(fmRatio - Math.round(fmRatio)) > 0.08 ? 1.28 : 1.0;

  for (let i = 0; i < numBars; i++) {
    const partial = i + 1;
    // Carrier fundamental stays longest; sidebands decay faster as partial index rises
    const sidebandDist = Math.abs((partial % Math.max(0.5, fmRatio)) - 0.5);
    const sidebandRes = Math.exp(-sidebandDist * 1.15) * nonIntPenalty;
    const baseAmp = i === 0 ? 0.96 : (0.76 / Math.pow(partial, 0.52)) * (0.55 + 0.55 * sidebandRes);
    const highShelf = i >= numBars * 0.45 ? 1 + shimmerNorm * (0.4 + (i / numBars) * 0.95) : 1;
    const decayRate = (1 + i * 0.34) / modTau;
    const env = i === 0 ? Math.exp(-t / (modTau * 1.8)) : Math.exp(-t * decayRate);
    // Keep subtle idle crystalline shimmer floor when resting so graph stays informative
    const floor = 0.08 + shimmerNorm * 0.08 * (i / numBars);
    const val = Math.max(0.03, Math.min(1, baseAmp * highShelf * pitchFactor * (env * 0.92 + floor)));
    bars.push(Number(val.toFixed(3)));
  }

  return bars;
}

// ============================================================================
// 4. WARM AMBIENT PAD CLOUD MORPH MATH
// ============================================================================

export interface CloudBlobState {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  opacity: number;
  blurPx: number;
}

export function computeCloudMorphLayers(params: {
  driftHz: number;
  attackSec: number;
  chorusMixPct: number;
  airBoostDb: number;
  timeSec: number;
  widthPx?: number;
  heightPx?: number;
}): CloudBlobState[] {
  const {
    driftHz,
    attackSec,
    chorusMixPct,
    airBoostDb,
    timeSec,
    widthPx = 280,
    heightPx = 114,
  } = params;

  const rate = Math.max(0.05, Math.min(2.5, driftHz));
  const chorusNorm = Math.max(0, Math.min(1, chorusMixPct / 100));
  const airNorm = Math.max(0, Math.min(1, airBoostDb / 12));
  const attackScale = 0.85 + Math.min(10, Math.max(0.1, attackSec)) / 25;

  const layers: CloudBlobState[] = [];
  for (let i = 0; i < 4; i++) {
    const phase = timeSec * rate * Math.PI * 2 * (0.45 + i * 0.14) + i * 1.6;
    const dx = Math.sin(phase) * (14 + chorusNorm * 26);
    const dy = Math.cos(phase * 0.85 + i) * (7 + chorusNorm * 10);
    const baseCx = widthPx * (0.28 + i * 0.15);
    const baseCy = heightPx * (0.46 + (i % 2 === 0 ? -0.06 : 0.08));

    layers.push({
      cx: Number((baseCx + dx).toFixed(1)),
      cy: Number((baseCy + dy).toFixed(1)),
      rx: Number(((52 + i * 8 + Math.sin(phase * 0.7) * 9) * attackScale).toFixed(1)),
      ry: Number((26 + i * 4 + Math.cos(phase * 0.9) * 5).toFixed(1)),
      opacity: Number((0.26 + airNorm * 0.18 + (i === 1 ? 0.12 : 0)).toFixed(2)),
      blurPx: 10 + i * 3,
    });
  }
  return layers;
}

// ============================================================================
// 5. CHIPTUNE / 8-BIT RETRO SYNTH MATH
// ============================================================================

export function quantizeBitcrushSample(sample: number, bits: number): number {
  const clampedBits = Math.max(2, Math.min(8, Math.round(bits)));
  const levels = Math.pow(2, clampedBits) - 1;
  const norm = (Math.max(-1, Math.min(1, sample)) + 1) * 0.5;
  const quant = Math.round(norm * levels) / levels;
  return quant * 2 - 1;
}

export function sampleChiptunePulseWave(
  pwmDutyPct: number,
  bitcrushBits: number,
  steps: number = 64
): Array<{ xNorm: number; yNorm: number }> {
  const duty = Math.max(0.1, Math.min(0.9, pwmDutyPct / 100));
  const n = Math.max(16, steps);
  const pts: Array<{ xNorm: number; yNorm: number }> = [];

  for (let i = 0; i <= n; i++) {
    const xNorm = i / n;
    const cyc = (xNorm * 2) % 1;
    // Slight analog slope edge so bitcrush quantization shows audible stairsteps
    const raw = cyc < duty ? 0.88 - cyc * 0.25 : -0.88 + (cyc - duty) * 0.25;
    const crushed = quantizeBitcrushSample(raw, bitcrushBits);
    pts.push({ xNorm, yNorm: crushed });
  }
  return pts;
}

export function normalizeChipSteps(steps?: boolean[]): boolean[] {
  const out = [...DEFAULT_CHIP_STEPS];
  if (Array.isArray(steps)) {
    for (let i = 0; i < 16; i++) {
      if (steps[i] !== undefined) out[i] = Boolean(steps[i]);
    }
  }
  return out;
}

export function computeArpNoteSequence(mode: ChiptuneArpMode): number[] {
  // Minor-7th chiptune arp intervals in semitones
  const base = [0, 3, 7, 10, 12];
  if (mode === 'Down') return [...base].reverse();
  if (mode === 'Random') return [7, 0, 12, 3, 10];
  return base;
}
