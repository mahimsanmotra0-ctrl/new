import {
  KeyInstrumentId,
  KeyInstrumentSettings,
  LeslieSpeed,
  LidPosition,
  PickupPosition,
  Track,
  TremoloRateDivision,
  VelocityCurveMode,
} from '../types/daw';
import {
  GROUP_C_SYNTH_INSTRUMENTS,
  createDefaultSynthInstrumentSettings,
  isSynthInstrumentId,
} from './synthInstruments';
import {
  GROUP_D_ORCHESTRA_INSTRUMENTS,
  createDefaultOrchestraInstrumentSettings,
  isOrchestraInstrumentId,
} from './orchestraInstruments';
import {
  GROUP_E_DRUM_VOCAL_INSTRUMENTS,
  createDefaultDrumVocalInstrumentSettings,
  isDrumVocalInstrumentId,
} from './drumVocalInstruments';
import {
  AETHER_WAVE_CATALOG_ITEM,
  createDefaultAetherKeySettings,
  isAetherWaveInstrumentId,
} from './aetherWave';
import {
  ABLE_REEL_PRO_CATALOG_ITEM,
  createDefaultAbleReelKeySettings,
  isAbleReelProInstrumentId,
} from './ableReelPro';

export interface KeyInstrumentCatalogItem {
  id: KeyInstrumentId;
  group:
    | 'Group A: Keys & Pianos'
    | 'Group C: Synths & Leads'
    | 'Group D: Guitars, Strings & Orchestra'
    | 'Group E: Drums, Vocals & Loops';
  name: string;
  subtitle: string;
  instrumentType: Track['instrumentType'];
  soundfontInstrumentId?: string;
  waveform: Track['waveform'];
  attack: number;
  release: number;
  filterCutoff: number;
  gmBank?: number;
  gmProgram?: number;
  color: string;
  badgeColor: string;
}

export const EXTRA_SET1_KEY_INSTRUMENTS: KeyInstrumentCatalogItem[] = [
  {
    id: 'bright_pop_piano',
    group: 'Group A: Keys & Pianos',
    name: 'Bright Pop Piano',
    subtitle: 'GM 0:1 · Bright Concert Attack',
    instrumentType: 'piano',
    soundfontInstrumentId: 'gm_1_bright_piano',
    gmBank: 0,
    gmProgram: 1,
    waveform: 'triangle',
    attack: 0.004,
    release: 0.4,
    filterCutoff: 17200,
    color: '#9fb8c7',
    badgeColor: '#cbd5e1',
  },
  {
    id: 'wurlitzer_ep',
    group: 'Group A: Keys & Pianos',
    name: 'Wurlitzer EP',
    subtitle: 'GM 0:5 · Reed Bark & Vibrato',
    instrumentType: 'rhodes',
    soundfontInstrumentId: 'gm_5_wurlitzer_ep',
    gmBank: 0,
    gmProgram: 5,
    waveform: 'triangle',
    attack: 0.005,
    release: 0.48,
    filterCutoff: 7400,
    color: '#c9a67d',
    badgeColor: '#d9b991',
  },
  {
    id: 'fm_digital_ep',
    group: 'Group A: Keys & Pianos',
    name: 'FM Digital EP (DX7)',
    subtitle: 'GM 8:5 · 6-Op Bell Tines',
    instrumentType: 'rhodes',
    soundfontInstrumentId: 'gm_5_fm_piano',
    gmBank: 8,
    gmProgram: 5,
    waveform: 'sine',
    attack: 0.004,
    release: 0.6,
    filterCutoff: 13200,
    color: '#57d99f',
    badgeColor: '#34d399',
  },
];

export const GROUP_A_KEY_INSTRUMENTS: KeyInstrumentCatalogItem[] = [
  {
    id: 'grand_piano',
    group: 'Group A: Keys & Pianos',
    name: 'Grand Piano',
    subtitle: 'Velocity Curve · Lid & Hammer',
    instrumentType: 'piano',
    soundfontInstrumentId: 'gm_0_grand_piano',
    waveform: 'triangle',
    attack: 0.005,
    release: 0.48,
    filterCutoff: 15600,
    color: '#d4a359',
    badgeColor: '#c59b5f',
  },
  {
    id: 'upright_felt',
    group: 'Group A: Keys & Pianos',
    name: 'Upright Felt Piano',
    subtitle: 'Felt Rail · Tape Flutter',
    instrumentType: 'piano',
    soundfontInstrumentId: 'gm_1_bright_piano',
    waveform: 'triangle',
    attack: 0.014,
    release: 0.42,
    filterCutoff: 3400,
    color: '#e5c99b',
    badgeColor: '#b5904b',
  },
  {
    id: 'electric_piano',
    group: 'Group A: Keys & Pianos',
    name: 'Electric Piano',
    subtitle: 'Rhodes / Wurli · BPM Tremolo',
    instrumentType: 'rhodes',
    soundfontInstrumentId: 'gm_4_rhodes_ep',
    waveform: 'sine',
    attack: 0.006,
    release: 0.55,
    filterCutoff: 6800,
    color: '#94a3b8',
    badgeColor: '#cbd5e1',
  },
  {
    id: 'harpsichord_clav',
    group: 'Group A: Keys & Pianos',
    name: 'Harpsichord / Clavinet',
    subtitle: 'Pickup A/B/C · Pluck Spike',
    instrumentType: 'harpsichord',
    soundfontInstrumentId: 'gm_7_clavinet',
    waveform: 'sawtooth',
    attack: 0.002,
    release: 0.22,
    filterCutoff: 9600,
    color: '#eab308',
    badgeColor: '#d4af37',
  },
  {
    id: 'pipe_organ',
    group: 'Group A: Keys & Pianos',
    name: 'Pipe & Drawbar Organ',
    subtitle: '9 Drawbars · Leslie Rotor',
    instrumentType: 'organ',
    soundfontInstrumentId: 'synth_analog_sub',
    waveform: 'sine',
    attack: 0.008,
    release: 0.14,
    filterCutoff: 9000,
    color: '#fb923c',
    badgeColor: '#d97706',
  },
];

export const DRAWBAR_FOOTAGES: ReadonlyArray<{
  label: string;
  harmonicName: string;
  colorScheme: 'brown' | 'white' | 'black';
}> = [
  { label: "16'", harmonicName: 'Sub Octave', colorScheme: 'brown' },
  { label: "5 1/3'", harmonicName: 'Sub 5th', colorScheme: 'brown' },
  { label: "8'", harmonicName: 'Fundamental', colorScheme: 'white' },
  { label: "4'", harmonicName: 'Octave', colorScheme: 'white' },
  { label: "2 2/3'", harmonicName: 'Nazard (12th)', colorScheme: 'black' },
  { label: "2'", harmonicName: 'Super Octave', colorScheme: 'white' },
  { label: "1 3/5'", harmonicName: 'Tierce (17th)', colorScheme: 'black' },
  { label: "1 1/3'", harmonicName: 'Larigot (19th)', colorScheme: 'black' },
  { label: "1'", harmonicName: 'Triple Octave', colorScheme: 'white' },
];

export const DEFAULT_ORGAN_DRAWBARS: number[] = [8, 8, 6, 0, 4, 0, 0, 2, 0];

export function createDefaultKeyInstrumentSettings(id: KeyInstrumentId): KeyInstrumentSettings {
  if (isSynthInstrumentId(id)) {
    return createDefaultSynthInstrumentSettings(id);
  }
  if (isOrchestraInstrumentId(id)) {
    return createDefaultOrchestraInstrumentSettings(id);
  }
  if (isDrumVocalInstrumentId(id)) {
    return createDefaultDrumVocalInstrumentSettings(id);
  }
  if (isAetherWaveInstrumentId(id)) {
    return createDefaultAetherKeySettings();
  }
  if (isAbleReelProInstrumentId(id)) {
    return createDefaultAbleReelKeySettings();
  }
  switch (id) {
    case 'grand_piano':
      return {
        velocityCurve: 'Linear',
        hammerHardness: 58,
        lidPosition: 'Full',
      };
    case 'bright_pop_piano':
      return {
        velocityCurve: 'Soft',
        hammerHardness: 76,
        lidPosition: 'Full',
      };
    case 'upright_felt':
      return {
        feltSoftness: 62,
        releaseNoiseVol: 34,
        flutterRate: 1.8,
      };
    case 'electric_piano':
      return {
        epVoicing: 'Tine',
        tremoloEnabled: true,
        tineBellBoost: 48,
        barkDrive: 24,
        tremoloRateDivision: '1/8',
        tremoloDepth: 62,
      };
    case 'wurlitzer_ep':
      return {
        epVoicing: 'Reed',
        tremoloEnabled: true,
        tineBellBoost: 36,
        barkDrive: 52,
        tremoloRateDivision: '1/8',
        tremoloDepth: 54,
      };
    case 'fm_digital_ep':
      return {
        epVoicing: 'Tine',
        tremoloEnabled: false,
        tineBellBoost: 84,
        barkDrive: 12,
        tremoloRateDivision: '1/16',
        tremoloDepth: 32,
      };
    case 'harpsichord_clav':
      return {
        clavMode: 'Clavinet',
        pickupSelector: 'B',
        releaseDampenerDecayMs: 220,
      };
    case 'pipe_organ':
      return {
        drawbars: [...DEFAULT_ORGAN_DRAWBARS],
        leslieSpeed: 'Slow',
        percussion3rd: true,
        overdriveGain: 28,
      };
  }
}

export function getKeyInstrumentCatalogItem(id?: KeyInstrumentId): KeyInstrumentCatalogItem | undefined {
  if (!id) return undefined;
  if (isAetherWaveInstrumentId(id)) return AETHER_WAVE_CATALOG_ITEM;
  if (isAbleReelProInstrumentId(id)) return ABLE_REEL_PRO_CATALOG_ITEM;
  return (
    GROUP_A_KEY_INSTRUMENTS.find((item) => item.id === id) ||
    EXTRA_SET1_KEY_INSTRUMENTS.find((item) => item.id === id) ||
    GROUP_C_SYNTH_INSTRUMENTS.find((item) => item.id === id) ||
    GROUP_D_ORCHESTRA_INSTRUMENTS.find((item) => item.id === id) ||
    GROUP_E_DRUM_VOCAL_INSTRUMENTS.find((item) => item.id === id)
  );
}

/**
 * Evaluates cubic bezier / shaped MIDI velocity mapping (0..127 -> 0..1 output volume).
 * Hammer hardness subtly shifts upper dynamic punch.
 */
export function evaluateVelocityCurve(
  curve: VelocityCurveMode,
  midiVelocity: number,
  hammerHardness: number = 50
): number {
  const x = Math.max(0, Math.min(1, midiVelocity / 127));
  if (x <= 0) return 0;
  const hammerShift = ((Math.max(0, Math.min(100, hammerHardness)) - 50) / 50) * 0.14;

  let base: number;
  switch (curve) {
    case 'Soft':
      // Concave curve: boosts low velocities (soft touch gets loud quickly)
      base = Math.pow(x, 0.56);
      break;
    case 'Hard':
      // Convex curve: requires heavier touch for peak amplitude
      base = Math.pow(x, 1.85);
      break;
    case 'Compressed': {
      // Raised floor + gentle S-curve ceiling
      const floor = 0.28;
      base = floor + (1 - floor) * (1 - Math.pow(1 - x, 2.2));
      break;
    }
    case 'Linear':
    default:
      base = x;
      break;
  }

  // Slight mid-curve response boost/tame from hammer hardness
  const midWeight = 4 * x * (1 - x);
  return Math.max(0, Math.min(1, base + hammerShift * midWeight));
}

export function sampleVelocityCurvePoints(
  curve: VelocityCurveMode,
  hammerHardness: number = 50,
  steps: number = 32
): Array<{ midiVelocity: number; xNorm: number; yNorm: number }> {
  const n = Math.max(4, Math.round(steps));
  const pts: Array<{ midiVelocity: number; xNorm: number; yNorm: number }> = [];
  for (let i = 0; i <= n; i++) {
    const xNorm = i / n;
    const midiVelocity = Math.round(xNorm * 127);
    const yNorm = evaluateVelocityCurve(curve, midiVelocity, hammerHardness);
    pts.push({ midiVelocity, xNorm, yNorm });
  }
  return pts;
}

/**
 * Maps Grand Piano Lid Position & Hammer Hardness to realistic high-frequency low-pass cutoff Hz.
 */
export function computeGrandPianoCutoff(
  lidPosition: LidPosition = 'Full',
  hammerHardness: number = 58
): number {
  const baseHz =
    lidPosition === 'Closed' ? 2100 : lidPosition === 'Half' ? 6800 : 15800;
  const hardnessScale = 0.72 + (Math.max(0, Math.min(100, hammerHardness)) / 100) * 0.56;
  return Math.round(Math.max(400, Math.min(18000, baseHz * hardnessScale)));
}

/**
 * Maps Upright Felt Softness (0..100%) to warm felt low-pass damping cutoff Hz.
 */
export function computeFeltDampingCutoff(feltSoftness: number = 62): number {
  const s = Math.max(0, Math.min(100, feltSoftness)) / 100;
  // 0% felt -> ~11500Hz bright upright; 100% felt -> ~780Hz ultra-intimate felt
  return Math.round(11500 * Math.pow(780 / 11500, s));
}

const TREMOLO_DIVISION_BEATS: Record<TremoloRateDivision, number> = {
  '1/2': 2.0,
  '1/4': 1.0,
  '1/8D': 0.75,
  '1/8': 0.5,
  '1/16': 0.25,
  '1/32': 0.125,
};

export const TREMOLO_DIVISIONS: TremoloRateDivision[] = [
  '1/2',
  '1/4',
  '1/8D',
  '1/8',
  '1/16',
  '1/32',
];

export function computeTremoloRateHz(bpm: number, division: TremoloRateDivision = '1/8'): number {
  const safeBpm = Math.max(20, Math.min(300, bpm || 120));
  const cycleBeats = TREMOLO_DIVISION_BEATS[division] || 0.5;
  const secPerCycle = (60 / safeBpm) * cycleBeats;
  return Number((1 / Math.max(0.01, secPerCycle)).toFixed(2));
}

export function computeTremoloPanAtTime(
  timeSec: number,
  rateHz: number,
  depthPct: number,
  enabled: boolean = true
): number {
  if (!enabled) return 0;
  const depth = Math.max(0, Math.min(100, depthPct)) / 100;
  return Math.sin(2 * Math.PI * rateHz * timeSec) * depth;
}

/**
 * Magnetically snaps Hammond drawbar continuous drag to exact integer steps 0..8.
 */
export function snapDrawbarStep(rawValue: number): number {
  if (!Number.isFinite(rawValue)) return 0;
  return Math.max(0, Math.min(8, Math.round(rawValue)));
}

export function normalizeOrganDrawbars(drawbars?: number[]): number[] {
  const out = [...DEFAULT_ORGAN_DRAWBARS];
  if (Array.isArray(drawbars)) {
    for (let i = 0; i < 9; i++) {
      if (drawbars[i] !== undefined) {
        out[i] = snapDrawbarStep(drawbars[i]);
      }
    }
  }
  return out;
}

export function computeLeslieTargetRpm(speed: LeslieSpeed = 'Slow'): number {
  return speed === 'Fast' ? 380 : 48;
}

/**
 * Smooth physical inertia step for Leslie rotary horn acceleration / deceleration.
 */
export function stepLeslieRpm(currentRpm: number, targetRpm: number, dtSec: number): number {
  const clampedDt = Math.max(0, Math.min(0.25, dtSec));
  // Accelerating takes ~1.1s spin-up, braking down takes ~1.6s mechanical coast
  const tau = targetRpm > currentRpm ? 0.42 : 0.68;
  const alpha = 1 - Math.exp(-clampedDt / tau);
  const next = currentRpm + (targetRpm - currentRpm) * alpha;
  if (Math.abs(targetRpm - next) < 0.25) return targetRpm;
  return next;
}

export function computeClavinetFilterProfile(
  pickup: PickupPosition = 'B',
  releaseDampenerDecayMs: number = 220
): {
  cutoffHz: number;
  brightnessGain: number;
  notchHarmonic: number;
  decaySec: number;
} {
  const decaySec = Math.max(0.01, Math.min(0.9, releaseDampenerDecayMs / 1000));
  switch (pickup) {
    case 'A':
      return { cutoffHz: 4600, brightnessGain: 0.52, notchHarmonic: 2.2, decaySec };
    case 'C':
      return { cutoffHz: 14800, brightnessGain: 1.0, notchHarmonic: 5.5, decaySec };
    case 'B':
    default:
      return { cutoffHz: 9400, brightnessGain: 0.78, notchHarmonic: 3.8, decaySec };
  }
}

export function samplePluckTransientPoints(
  pickup: PickupPosition,
  releaseDampenerDecayMs: number,
  impulseStrength: number = 1,
  steps: number = 48
): number[] {
  const profile = computeClavinetFilterProfile(pickup, releaseDampenerDecayMs);
  const n = Math.max(12, steps);
  const out: number[] = [];
  const decayTau = 0.08 + profile.decaySec * 0.42;

  for (let i = 0; i <= n; i++) {
    const t = i / n;
    // Steep initial attack at t=0.04..0.09 followed by pickup comb ring & dampener decay
    if (t < 0.04) {
      out.push((t / 0.04) * 0.98 * impulseStrength);
    } else {
      const rel = t - 0.04;
      const env = Math.exp(-rel / decayTau);
      const harmonicRipple =
        1 +
        0.32 *
          profile.brightnessGain *
          Math.sin(rel * Math.PI * profile.notchHarmonic * 4) *
          Math.exp(-rel * 3.5);
      out.push(Math.max(-0.95, Math.min(1, env * harmonicRipple * impulseStrength)));
    }
  }
  return out;
}
