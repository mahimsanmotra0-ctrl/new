import {
  GuitarPickupMode,
  KeyInstrumentId,
  KeyInstrumentSettings,
  SoloStringVoice,
  Track,
  WorldPluckVoice,
} from '../types/daw';

export type OrchestraInstrumentId =
  | 'acoustic_steel_guitar'
  | 'clean_electric_guitar'
  | 'orchestral_string_ensemble'
  | 'solo_violin_cello'
  | 'symphonic_brass_section'
  | 'world_plucks';

export interface OrchestraInstrumentCatalogItem {
  id: OrchestraInstrumentId;
  group: 'Group D: Guitars, Strings & Orchestra';
  name: string;
  subtitle: string;
  instrumentType: Track['instrumentType'];
  waveform: Track['waveform'];
  attack: number;
  release: number;
  filterCutoff: number;
  color: string;
  badgeColor: string;
}

export const ORCHESTRA_INSTRUMENT_IDS: ReadonlySet<KeyInstrumentId> = new Set<KeyInstrumentId>([
  'acoustic_steel_guitar',
  'clean_electric_guitar',
  'orchestral_string_ensemble',
  'solo_violin_cello',
  'symphonic_brass_section',
  'world_plucks',
]);

export function isOrchestraInstrumentId(id?: KeyInstrumentId): id is OrchestraInstrumentId {
  return Boolean(id && ORCHESTRA_INSTRUMENT_IDS.has(id));
}

export const GROUP_D_ORCHESTRA_INSTRUMENTS: OrchestraInstrumentCatalogItem[] = [
  {
    id: 'acoustic_steel_guitar',
    group: 'Group D: Guitars, Strings & Orchestra',
    name: 'Acoustic Steel Guitar',
    subtitle: 'Soundhole Pulse · Body IR & Pick',
    instrumentType: 'guitar',
    waveform: 'triangle',
    attack: 0.004,
    release: 0.45,
    filterCutoff: 11200,
    color: '#d97706',
    badgeColor: '#b45309',
  },
  {
    id: 'clean_electric_guitar',
    group: 'Group D: Guitars, Strings & Orchestra',
    name: 'Clean Electric Guitar',
    subtitle: 'Cream Amp Head · Pickup & Spring',
    instrumentType: 'guitar',
    waveform: 'sine',
    attack: 0.006,
    release: 0.38,
    filterCutoff: 7800,
    color: '#f5deb3',
    badgeColor: '#d4b483',
  },
  {
    id: 'orchestral_string_ensemble',
    group: 'Group D: Guitars, Strings & Orchestra',
    name: 'Orchestral String Ensemble',
    subtitle: 'Bowing Expression · Width & Swell',
    instrumentType: 'strings',
    waveform: 'sawtooth',
    attack: 0.45,
    release: 0.9,
    filterCutoff: 6400,
    color: '#e11d48',
    badgeColor: '#be123c',
  },
  {
    id: 'solo_violin_cello',
    group: 'Group D: Guitars, Strings & Orchestra',
    name: 'Solo Violin / Cello',
    subtitle: 'Vibrato Wave · Bow & Portamento',
    instrumentType: 'strings',
    waveform: 'sawtooth',
    attack: 0.14,
    release: 0.55,
    filterCutoff: 8800,
    color: '#fb7185',
    badgeColor: '#f43f5e',
  },
  {
    id: 'symphonic_brass_section',
    group: 'Group D: Guitars, Strings & Orchestra',
    name: 'Symphonic Brass Section',
    subtitle: 'Golden Bell · Dynamic Pressure',
    instrumentType: 'brass',
    waveform: 'sawtooth',
    attack: 0.04,
    release: 0.42,
    filterCutoff: 9600,
    color: '#eab308',
    badgeColor: '#ca8a04',
  },
  {
    id: 'world_plucks',
    group: 'Group D: Guitars, Strings & Orchestra',
    name: 'World Plucks (Sitar / Koto / Kalimba)',
    subtitle: 'Tension Nodes · Buzz & Sympathetic',
    instrumentType: 'pluck',
    waveform: 'triangle',
    attack: 0.003,
    release: 1.2,
    filterCutoff: 13400,
    color: '#14b8a6',
    badgeColor: '#0d9488',
  },
];

export function createDefaultOrchestraInstrumentSettings(
  id: OrchestraInstrumentId
): KeyInstrumentSettings {
  switch (id) {
    case 'acoustic_steel_guitar':
      return {
        bodyResonancePct: 68,
        pickAttackBrightness: 62,
        stringSqueakVol: 24,
        releaseDampingPct: 45,
      };
    case 'clean_electric_guitar':
      return {
        ampPickup: 'Neck',
        springReverbMix: 38,
        ampBass: 5.5,
        ampMid: 6.2,
        ampTreble: 6.8,
      };
    case 'orchestral_string_ensemble':
      return {
        swellAttackSec: 0.65,
        ensembleStereoWidth: 74,
        warmthTiltDb: 1.8,
        bowFrictionNoise: 28,
        ccExpression: 96,
      };
    case 'solo_violin_cello':
      return {
        soloVoice: 'Violin',
        vibratoRateHz: 5.4,
        vibratoDepthCents: 24,
        bowPressurePct: 64,
        portamentoMs: 65,
      };
    case 'symphonic_brass_section':
      return {
        brassAttackSnap: 72,
        brillianceEdgePct: 58,
        roomMicDistance: 44,
        brassReleaseSec: 0.48,
      };
    case 'world_plucks':
      return {
        worldVoice: 'Sitar',
        bridgeBuzzPct: 54,
        pitchBendRangeSt: 4,
        worldDecaySec: 2.1,
        sympatheticResonanceMix: 62,
      };
  }
}

// ============================================================================
// 1. ACOUSTIC STEEL GUITAR - Soundhole Amplitude & Harmonic Pulse
// ============================================================================

export function computeAcousticSoundholePulse(params: {
  bodyResonancePct: number;
  pickAttackBrightness: number;
  releaseDampingPct: number;
  elapsedSec: number;
}): { ringScale: number; glowOpacity: number; stringVibrations: number[] } {
  const { bodyResonancePct, pickAttackBrightness, releaseDampingPct, elapsedSec } = params;
  const decayRate = 1.4 + (releaseDampingPct / 100) * 3.8;
  const ampEnv = Math.exp(-Math.max(0, elapsedSec) * decayRate);
  const bodyNorm = Math.max(0, Math.min(1, bodyResonancePct / 100));
  const brightNorm = Math.max(0, Math.min(1, pickAttackBrightness / 100));

  const ringScale = 1 + ampEnv * (0.04 + bodyNorm * 0.08);
  const glowOpacity = Math.max(0.12, Math.min(0.95, 0.22 + ampEnv * (0.45 + brightNorm * 0.3)));

  // 6 strings (E A D G B e) displacement amplitude
  const stringVibrations: number[] = [];
  for (let i = 0; i < 6; i++) {
    const freq = 9 + i * 3.5;
    const vib = Math.sin(elapsedSec * freq * Math.PI * 2) * ampEnv * (1.2 + (5 - i) * 0.25) * (0.6 + bodyNorm * 0.6);
    stringVibrations.push(Number(vib.toFixed(3)));
  }

  return {
    ringScale: Number(ringScale.toFixed(4)),
    glowOpacity: Number(glowOpacity.toFixed(3)),
    stringVibrations,
  };
}

// ============================================================================
// 2. CLEAN ELECTRIC GUITAR - Fender-style Amp Tone Stack Curve
// ============================================================================

export function computeAmpToneStackCurve(params: {
  pickup: GuitarPickupMode;
  bass: number; // 0..10
  mid: number; // 0..10
  treble: number; // 0..10
  steps?: number;
}): Array<{ xNorm: number; gainDb: number }> {
  const { pickup, bass, mid, treble, steps = 28 } = params;
  const bNorm = (Math.max(0, Math.min(10, bass)) - 5) / 5;
  const mNorm = (Math.max(0, Math.min(10, mid)) - 5) / 5;
  const tNorm = (Math.max(0, Math.min(10, treble)) - 5) / 5;
  const pickupTilt = pickup === 'Bridge' ? 1.8 : pickup === 'Neck' ? -1.4 : 0.2;

  const pts: Array<{ xNorm: number; gainDb: number }> = [];
  for (let i = 0; i <= steps; i++) {
    const xNorm = i / steps;
    const bassBand = Math.exp(-Math.pow((xNorm - 0.14) / 0.2, 2)) * (bNorm * 6.5);
    const midScoop = Math.exp(-Math.pow((xNorm - 0.48) / 0.22, 2)) * (mNorm * 5.5 - 1.5);
    const trebleBand = Math.exp(-Math.pow((xNorm - 0.84) / 0.22, 2)) * (tNorm * 6.8);
    const pTilt = (xNorm - 0.5) * pickupTilt;
    const gainDb = Math.max(-12, Math.min(12, bassBand + midScoop + trebleBand + pTilt));
    pts.push({ xNorm, gainDb: Number(gainDb.toFixed(2)) });
  }
  return pts;
}

// ============================================================================
// 3. ORCHESTRAL STRING ENSEMBLE - Dynamic Bowing Expression Wave
// ============================================================================

export function computeBowingExpressionWave(params: {
  ccExpression: number; // 0..127
  swellAttackSec: number;
  bowFrictionNoise: number;
  warmthTiltDb: number;
  phaseSec: number;
  steps?: number;
}): number[] {
  const { ccExpression, swellAttackSec, bowFrictionNoise, warmthTiltDb, phaseSec, steps = 44 } = params;
  const exprNorm = Math.max(0.08, Math.min(1, ccExpression / 127));
  const frictionNorm = Math.max(0, Math.min(1, bowFrictionNoise / 100));
  const swellNorm = Math.max(0.15, Math.min(1, 0.35 + swellAttackSec * 0.22));
  const warmthFactor = 1 + (warmthTiltDb / 12) * 0.25;

  const out: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const bowEnvelope = Math.sin(Math.PI * Math.pow(t, swellNorm));
    const coreWave =
      Math.sin(t * Math.PI * 4 + phaseSec * 2.4) * 0.65 +
      Math.sin(t * Math.PI * 8 - phaseSec * 1.3) * 0.25 * warmthFactor;
    const rosinRipple = Math.sin(t * 47 + phaseSec * 9.1) * frictionNorm * 0.16;
    const val = bowEnvelope * exprNorm * (coreWave + rosinRipple);
    out.push(Number(Math.max(-1, Math.min(1, val)).toFixed(3)));
  }
  return out;
}

// ============================================================================
// 4. SOLO VIOLIN / CELLO - Pitch-Bend Vibrato Wave
// ============================================================================

export function computeSoloVibratoWave(params: {
  soloVoice: SoloStringVoice;
  vibratoRateHz: number;
  vibratoDepthCents: number;
  bowPressurePct: number;
  phaseSec: number;
  steps?: number;
}): number[] {
  const { soloVoice, vibratoRateHz, vibratoDepthCents, bowPressurePct, phaseSec, steps = 48 } = params;
  const depthNorm = Math.max(0, Math.min(1, vibratoDepthCents / 60));
  const pressureNorm = Math.max(0.2, Math.min(1, bowPressurePct / 100));
  const voiceBaseFreq = soloVoice === 'Cello' ? 0.72 : 1.0;

  const pts: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    // Delayed onset vibrato bloom across horizontal phrase
    const vibratoBloom = Math.min(1, t * 2.2);
    const mod = Math.sin(2 * Math.PI * (vibratoRateHz * 0.55 * voiceBaseFreq * t + phaseSec * (vibratoRateHz / 4)));
    const pitchDeviation = mod * depthNorm * vibratoBloom * (0.65 + pressureNorm * 0.35);
    pts.push(Number(Math.max(-1, Math.min(1, pitchDeviation)).toFixed(3)));
  }
  return pts;
}

// ============================================================================
// 5. SYMPHONIC BRASS SECTION - Dynamic Horn Pressure Meters
// ============================================================================

export function computeBrassPressureMeters(params: {
  brassAttackSnap: number;
  brillianceEdgePct: number;
  roomMicDistance: number;
  elapsedSec: number;
}): { hornPressurePct: number; brilliancePct: number; roomTailPct: number } {
  const { brassAttackSnap, brillianceEdgePct, roomMicDistance, elapsedSec } = params;
  const snapNorm = Math.max(0, Math.min(1, brassAttackSnap / 100));
  const edgeNorm = Math.max(0, Math.min(1, brillianceEdgePct / 100));
  const roomNorm = Math.max(0, Math.min(1, roomMicDistance / 100));

  const bite = Math.exp(-Math.max(0, elapsedSec) * (2.5 + snapNorm * 3));
  const hornPressurePct = Math.round(Math.min(100, 32 + bite * (38 + snapNorm * 30)));
  const brilliancePct = Math.round(Math.min(100, 20 + edgeNorm * 55 + bite * 25));
  const roomTailPct = Math.round(Math.min(100, roomNorm * 72 + Math.exp(-Math.max(0, elapsedSec) * 1.1) * 24));

  return { hornPressurePct, brilliancePct, roomTailPct };
}

// ============================================================================
// 6. WORLD PLUCKS - String Tension Nodes & Sympathetic Resonance
// ============================================================================

export interface TensionNode {
  index: number;
  xNorm: number;
  displacement: number;
  resonantGlow: number;
}

export function computeWorldStringNodes(params: {
  voice: WorldPluckVoice;
  bridgeBuzzPct: number;
  sympatheticResonanceMix: number;
  elapsedSec: number;
}): TensionNode[] {
  const { voice, bridgeBuzzPct, sympatheticResonanceMix, elapsedSec } = params;
  const nodeCount = voice === 'Sitar' ? 7 : voice === 'Koto' ? 6 : 5;
  const buzzNorm = Math.max(0, Math.min(1, bridgeBuzzPct / 100));
  const sympNorm = Math.max(0, Math.min(1, sympatheticResonanceMix / 100));
  const decay = Math.exp(-Math.max(0, elapsedSec) * 1.9);

  const nodes: TensionNode[] = [];
  for (let i = 0; i < nodeCount; i++) {
    const xNorm = (i + 1) / (nodeCount + 1);
    const harmonic = Math.sin((i + 1) * Math.PI * 0.5 + elapsedSec * (6 + i * 2.1));
    const displacement = harmonic * decay * (0.45 + buzzNorm * 0.55);
    const resonantGlow = Math.min(1, 0.25 + sympNorm * 0.55 + decay * 0.2);
    nodes.push({
      index: i,
      xNorm: Number(xNorm.toFixed(3)),
      displacement: Number(displacement.toFixed(3)),
      resonantGlow: Number(resonantGlow.toFixed(3)),
    });
  }
  return nodes;
}
