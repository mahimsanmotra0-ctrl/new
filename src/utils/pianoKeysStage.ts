import { KeyInstrumentId, KeyInstrumentSettings, MidiNote, Track } from '../types/daw';
import { createDefaultKeyInstrumentSettings } from './keyInstruments';

export type PianoKeySkinId =
  | 'concert_grand'
  | 'bright_pop'
  | 'soft_felt'
  | 'classic_rhodes'
  | 'wurlitzer'
  | 'fm_dx7'
  | 'clavinet';

export interface PianoKeysSet1Preset {
  skinId: PianoKeySkinId;
  keyInstrumentId: KeyInstrumentId;
  name: string;
  shortName: string;
  lcdPatchName: string;
  subtitle: string;
  description: string;
  instrumentType: 'piano' | 'rhodes' | 'harpsichord';
  soundfontInstrumentId: string;
  gmBank: number;
  gmProgram: number;
  gmLabel: string;
  waveform: Track['waveform'];
  attack: number;
  release: number;
  filterCutoff: number;
  defaultReverb: number;
  swatchColor: string;
  accentColor: string;
}

export const PIANO_KEYS_SET_1: ReadonlyArray<PianoKeysSet1Preset> = [
  {
    skinId: 'concert_grand',
    keyInstrumentId: 'grand_piano',
    name: 'Concert Grand Piano',
    shortName: 'Concert Grand',
    lcdPatchName: 'CONCERT GRAND D',
    subtitle: 'GM 0 · Steinway Harp & Warm Body',
    description: 'Glossy obsidian concert grand with cast-iron gold harp, copper bass strings, and felt dampers.',
    instrumentType: 'piano',
    soundfontInstrumentId: 'gm_0_grand_piano',
    gmBank: 0,
    gmProgram: 0,
    gmLabel: 'GM 0',
    waveform: 'triangle',
    attack: 0.005,
    release: 0.48,
    filterCutoff: 14500,
    defaultReverb: 0.28,
    swatchColor: '#17191c',
    accentColor: '#d4a359',
  },
  {
    skinId: 'bright_pop',
    keyInstrumentId: 'bright_pop_piano',
    name: 'Bright Pop Piano',
    shortName: 'Bright Pop',
    lcdPatchName: 'BRIGHT POP C7',
    subtitle: 'GM 1 · Crisp Studio White Grand',
    description: 'Satin-white silver-trimmed studio grand tuned for punchy pop hooks and dance chords.',
    instrumentType: 'piano',
    soundfontInstrumentId: 'gm_1_bright_piano',
    gmBank: 0,
    gmProgram: 1,
    gmLabel: 'GM 1',
    waveform: 'triangle',
    attack: 0.004,
    release: 0.38,
    filterCutoff: 17200,
    defaultReverb: 0.24,
    swatchColor: '#e4e8ec',
    accentColor: '#7dd3fc',
  },
  {
    skinId: 'soft_felt',
    keyInstrumentId: 'upright_felt',
    name: 'Soft Felt / Upright Piano',
    shortName: 'Soft Felt',
    lcdPatchName: 'FELT UPRIGHT',
    subtitle: 'GM 3 · Mellow Felt Rail & Walnut',
    description: 'Matte walnut upright with a grey felt mute rail across the strings and warm amber tone.',
    instrumentType: 'piano',
    soundfontInstrumentId: 'gm_3_felt_piano',
    gmBank: 0,
    gmProgram: 3,
    gmLabel: 'GM 3',
    waveform: 'triangle',
    attack: 0.015,
    release: 0.44,
    filterCutoff: 2450,
    defaultReverb: 0.34,
    swatchColor: '#5c3c28',
    accentColor: '#e5b87b',
  },
  {
    skinId: 'classic_rhodes',
    keyInstrumentId: 'electric_piano',
    name: 'Classic Rhodes EP',
    shortName: 'Rhodes EP',
    lcdPatchName: 'MK1 STAGE 73',
    subtitle: 'GM 4 · Electric Piano 1 Tine',
    description: '1970s black Tolex stage EP with brushed aluminum rail, chrome vibrato knobs, and jewel lamp.',
    instrumentType: 'rhodes',
    soundfontInstrumentId: 'gm_4_rhodes_ep',
    gmBank: 0,
    gmProgram: 4,
    gmLabel: 'GM 4',
    waveform: 'sine',
    attack: 0.007,
    release: 0.56,
    filterCutoff: 6400,
    defaultReverb: 0.32,
    swatchColor: '#252930',
    accentColor: '#94a3b8',
  },
  {
    skinId: 'wurlitzer',
    keyInstrumentId: 'wurlitzer_ep',
    name: 'Wurlitzer EP',
    shortName: 'Wurlitzer EP',
    lcdPatchName: 'WURLI 200A',
    subtitle: 'GM 5 · Electric Piano 2 Reed',
    description: 'Retro dark-charcoal & warm-beige molded top casing with stereo speaker grilles and reed bark.',
    instrumentType: 'rhodes',
    soundfontInstrumentId: 'gm_5_wurlitzer_ep',
    gmBank: 0,
    gmProgram: 5,
    gmLabel: 'GM 5',
    waveform: 'triangle',
    attack: 0.005,
    release: 0.48,
    filterCutoff: 7400,
    defaultReverb: 0.26,
    swatchColor: '#c9bfa8',
    accentColor: '#d97706',
  },
  {
    skinId: 'fm_dx7',
    keyInstrumentId: 'fm_digital_ep',
    name: 'FM Digital EP (DX7 Style)',
    shortName: 'FM Digital EP',
    lcdPatchName: 'E.PIANO 1 DX7',
    subtitle: 'Bank 8 · Prog 5 · 6-Op Bell',
    description: '1980s dark charcoal-brown synth chassis with mint membrane buttons and backlit green LCD.',
    instrumentType: 'rhodes',
    soundfontInstrumentId: 'gm_5_fm_piano',
    gmBank: 8,
    gmProgram: 5,
    gmLabel: 'B8:P5',
    waveform: 'sine',
    attack: 0.004,
    release: 0.62,
    filterCutoff: 13200,
    defaultReverb: 0.3,
    swatchColor: '#2b2420',
    accentColor: '#57d99f',
  },
  {
    skinId: 'clavinet',
    keyInstrumentId: 'harpsichord_clav',
    name: 'Clavinet',
    shortName: 'Clavinet D6',
    lcdPatchName: 'FUNK CLAV D6',
    subtitle: 'GM 7 · Plucked Funk Pickups',
    description: 'Compact vintage walnut-and-black funk keyboard with tactile rocker switches and snappy strings.',
    instrumentType: 'harpsichord',
    soundfontInstrumentId: 'gm_7_clavinet',
    gmBank: 0,
    gmProgram: 7,
    gmLabel: 'GM 7',
    waveform: 'square',
    attack: 0.002,
    release: 0.18,
    filterCutoff: 9600,
    defaultReverb: 0.16,
    swatchColor: '#4a3123',
    accentColor: '#eab308',
  },
];

const SET1_KEY_IDS = new Set<KeyInstrumentId>(PIANO_KEYS_SET_1.map((p) => p.keyInstrumentId));
const SET1_SOUNDFONT_IDS = new Set<string>(PIANO_KEYS_SET_1.map((p) => p.soundfontInstrumentId));

export function getPianoKeysPresetBySkin(skinId: PianoKeySkinId): PianoKeysSet1Preset {
  return PIANO_KEYS_SET_1.find((p) => p.skinId === skinId) || PIANO_KEYS_SET_1[0];
}

export function isPianoKeysSet1Track(track?: Partial<Track> | null): boolean {
  if (!track) return false;
  if (track.keyInstrumentId && SET1_KEY_IDS.has(track.keyInstrumentId)) return true;
  if (track.soundfontInstrumentId && SET1_SOUNDFONT_IDS.has(track.soundfontInstrumentId)) return true;
  return false;
}

export function resolvePianoKeySkinForTrack(track?: Partial<Track> | null): PianoKeySkinId {
  if (!track) return 'concert_grand';

  if (track.keyInstrumentId) {
    const byKeyId = PIANO_KEYS_SET_1.find((p) => p.keyInstrumentId === track.keyInstrumentId);
    if (byKeyId) return byKeyId.skinId;
  }

  if (track.soundfontInstrumentId) {
    const bySf = PIANO_KEYS_SET_1.find((p) => p.soundfontInstrumentId === track.soundfontInstrumentId);
    if (bySf) return bySf.skinId;
  }

  if (typeof track.gmProgram === 'number') {
    const bank = track.gmBank ?? 0;
    const byGm = PIANO_KEYS_SET_1.find((p) => p.gmProgram === track.gmProgram && p.gmBank === bank);
    if (byGm) return byGm.skinId;
    const byProgOnly = PIANO_KEYS_SET_1.find((p) => p.gmProgram === track.gmProgram);
    if (byProgOnly) return byProgOnly.skinId;
  }

  if (track.instrumentType === 'rhodes') return 'classic_rhodes';
  if (track.instrumentType === 'harpsichord') return 'clavinet';
  return 'concert_grand';
}

export function buildTrackPresetForPianoSkin(skinId: PianoKeySkinId): {
  name: string;
  type: 'midi';
  instrumentType: 'piano' | 'rhodes' | 'harpsichord';
  keyInstrumentId: KeyInstrumentId;
  instrumentSettings: KeyInstrumentSettings;
  soundfontInstrumentId: string;
  gmBank: number;
  gmProgram: number;
  waveform: Track['waveform'];
  attack: number;
  release: number;
  filterCutoff: number;
  color: string;
} {
  const preset = getPianoKeysPresetBySkin(skinId);
  return {
    name: preset.name,
    type: 'midi',
    instrumentType: preset.instrumentType,
    keyInstrumentId: preset.keyInstrumentId,
    instrumentSettings: createDefaultKeyInstrumentSettings(preset.keyInstrumentId),
    soundfontInstrumentId: preset.soundfontInstrumentId,
    gmBank: preset.gmBank,
    gmProgram: preset.gmProgram,
    waveform: preset.waveform,
    attack: preset.attack,
    release: preset.release,
    filterCutoff: preset.filterCutoff,
    color: preset.swatchColor,
  };
}

export interface QwertyKeySpec {
  code: string;
  keyLabel: string;
  semitoneOffset: number;
}

export const QWERTY_PIANO_MAP: ReadonlyArray<QwertyKeySpec> = [
  { code: 'KeyA', keyLabel: 'A', semitoneOffset: 0 }, // C
  { code: 'KeyW', keyLabel: 'W', semitoneOffset: 1 }, // C#
  { code: 'KeyS', keyLabel: 'S', semitoneOffset: 2 }, // D
  { code: 'KeyE', keyLabel: 'E', semitoneOffset: 3 }, // D#
  { code: 'KeyD', keyLabel: 'D', semitoneOffset: 4 }, // E
  { code: 'KeyF', keyLabel: 'F', semitoneOffset: 5 }, // F
  { code: 'KeyT', keyLabel: 'T', semitoneOffset: 6 }, // F#
  { code: 'KeyG', keyLabel: 'G', semitoneOffset: 7 }, // G
  { code: 'KeyY', keyLabel: 'Y', semitoneOffset: 8 }, // G#
  { code: 'KeyH', keyLabel: 'H', semitoneOffset: 9 }, // A
  { code: 'KeyU', keyLabel: 'U', semitoneOffset: 10 }, // A#
  { code: 'KeyJ', keyLabel: 'J', semitoneOffset: 11 }, // B
  { code: 'KeyK', keyLabel: 'K', semitoneOffset: 12 }, // C +1
  { code: 'KeyO', keyLabel: 'O', semitoneOffset: 13 }, // C# +1
  { code: 'KeyL', keyLabel: 'L', semitoneOffset: 14 }, // D +1
  { code: 'KeyP', keyLabel: 'P', semitoneOffset: 15 }, // D# +1
  { code: 'Semicolon', keyLabel: ';', semitoneOffset: 16 }, // E +1
  { code: 'Quote', keyLabel: "'", semitoneOffset: 17 }, // F +1
];

const QWERTY_BY_CODE = new Map<string, QwertyKeySpec>(QWERTY_PIANO_MAP.map((spec) => [spec.code, spec]));
const QWERTY_BY_CHAR = new Map<string, QwertyKeySpec>(
  QWERTY_PIANO_MAP.map((spec) => [spec.keyLabel.toLowerCase(), spec])
);

export function mapQwertyEventToMidiPitch(
  code: string,
  key: string,
  octaveShift: number
): { midi: number; keyLabel: string } | null {
  const spec = QWERTY_BY_CODE.get(code) || QWERTY_BY_CHAR.get((key || '').toLowerCase());
  if (!spec) return null;
  const clampedOct = Math.max(-2, Math.min(2, Math.round(octaveShift)));
  const midi = Math.max(21, Math.min(108, 60 + clampedOct * 12 + spec.semitoneOffset));
  return { midi, keyLabel: spec.keyLabel };
}

export function computeKeyboardMidiRange(octaveShift: number): {
  startMidi: number;
  endMidi: number;
  qwertyBaseMidi: number;
} {
  const clampedOct = Math.max(-2, Math.min(2, Math.round(octaveShift)));
  const qwertyBaseMidi = 60 + clampedOct * 12;
  // 4-octave visual stage (49 keys C..C) centered neatly around QWERTY root
  const startMidi = Math.max(21, Math.min(60, 36 + clampedOct * 12));
  const endMidi = Math.min(108, startMidi + 48);
  return { startMidi, endMidi, qwertyBaseMidi };
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const BLACK_SEMITONES = new Set([1, 3, 6, 8, 10]);

export function isBlackMidiKey(midi: number): boolean {
  return BLACK_SEMITONES.has(((midi % 12) + 12) % 12);
}

export function formatMidiNoteName(midi: number): string {
  const safe = Math.max(0, Math.min(127, Math.round(midi)));
  const note = NOTE_NAMES[safe % 12];
  const oct = Math.floor(safe / 12) - 1;
  return `${note}${oct}`;
}

export interface PianoKeyGeometry {
  midi: number;
  noteName: string;
  isBlack: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  qwertyLabel?: string;
}

export interface PianoKeyboardLayout {
  x: number;
  y: number;
  width: number;
  height: number;
  startMidi: number;
  endMidi: number;
  whiteKeys: PianoKeyGeometry[];
  blackKeys: PianoKeyGeometry[];
  allKeysByMidi: Map<number, PianoKeyGeometry>;
}

const BLACK_KEY_OFFSETS: Record<number, number> = {
  1: -0.05, // C# slightly left
  3: 0.06,  // D# slightly right
  6: -0.06, // F# slightly left
  8: 0.0,   // G# centered
  10: 0.06, // A# slightly right
};

export function buildPianoKeyboardLayout(
  startMidi: number,
  endMidi: number,
  x: number,
  y: number,
  width: number,
  height: number,
  qwertyBaseMidi?: number
): PianoKeyboardLayout {
  const safeStart = Math.max(0, Math.min(127, Math.floor(startMidi)));
  const safeEnd = Math.max(safeStart, Math.min(127, Math.floor(endMidi)));

  const qwertyLookup = new Map<number, string>();
  if (typeof qwertyBaseMidi === 'number') {
    for (const spec of QWERTY_PIANO_MAP) {
      qwertyLookup.set(qwertyBaseMidi + spec.semitoneOffset, spec.keyLabel);
    }
  }

  let whiteCount = 0;
  for (let m = safeStart; m <= safeEnd; m++) {
    if (!isBlackMidiKey(m)) whiteCount++;
  }
  const safeWhiteCount = Math.max(1, whiteCount);
  const whiteW = width / safeWhiteCount;
  const blackW = whiteW * 0.62;
  const blackH = height * 0.61;

  const whiteKeys: PianoKeyGeometry[] = [];
  const blackKeys: PianoKeyGeometry[] = [];
  const allKeysByMidi = new Map<number, PianoKeyGeometry>();

  let whiteIndex = 0;
  for (let m = safeStart; m <= safeEnd; m++) {
    const black = isBlackMidiKey(m);
    const qwertyLabel = qwertyLookup.get(m);
    if (!black) {
      const geom: PianoKeyGeometry = {
        midi: m,
        noteName: formatMidiNoteName(m),
        isBlack: false,
        x: x + whiteIndex * whiteW,
        y,
        width: whiteW,
        height,
        qwertyLabel,
      };
      whiteKeys.push(geom);
      allKeysByMidi.set(m, geom);
      whiteIndex++;
    } else {
      const semitone = ((m % 12) + 12) % 12;
      const offsetShift = BLACK_KEY_OFFSETS[semitone] || 0;
      const boundaryX = x + whiteIndex * whiteW;
      const geom: PianoKeyGeometry = {
        midi: m,
        noteName: formatMidiNoteName(m),
        isBlack: true,
        x: boundaryX - blackW * 0.5 + offsetShift * whiteW,
        y,
        width: blackW,
        height: blackH,
        qwertyLabel,
      };
      blackKeys.push(geom);
      allKeysByMidi.set(m, geom);
    }
  }

  return {
    x,
    y,
    width,
    height,
    startMidi: safeStart,
    endMidi: safeEnd,
    whiteKeys,
    blackKeys,
    allKeysByMidi,
  };
}

export function hitTestPianoKey(
  layout: PianoKeyboardLayout,
  px: number,
  py: number
): PianoKeyGeometry | null {
  if (
    px < layout.x ||
    px > layout.x + layout.width ||
    py < layout.y ||
    py > layout.y + layout.height
  ) {
    return null;
  }

  // Black keys sit visually above white keys and own the upper region
  for (let i = 0; i < layout.blackKeys.length; i++) {
    const k = layout.blackKeys[i];
    if (px >= k.x && px <= k.x + k.width && py >= k.y && py <= k.y + k.height) {
      return k;
    }
  }

  for (let i = 0; i < layout.whiteKeys.length; i++) {
    const k = layout.whiteKeys[i];
    if (px >= k.x && px <= k.x + k.width && py >= k.y && py <= k.y + k.height) {
      return k;
    }
  }

  return null;
}

export function scaleVelocityBySensitivity(
  rawVelocity: number,
  sensitivityPct: number
): number {
  const raw = Math.max(1, Math.min(127, rawVelocity));
  const sens = Math.max(0, Math.min(100, sensitivityPct)) / 100;
  // 0% sensitivity -> fixed consistent punchy 104 velocity
  // 100% sensitivity -> expressive dynamic swing around rawVelocity
  const fixedVel = 104;
  const shaped = fixedVel + (raw - fixedVel) * sens;
  return Math.max(18, Math.min(127, Math.round(shaped)));
}

export function collectTimelineActiveNotes(
  notes: ReadonlyArray<MidiNote> | undefined,
  currentBeat: number,
  trackPitchOffset: number = 0
): Map<number, { velocity: number; startedAtBeat: number }> {
  const active = new Map<number, { velocity: number; startedAtBeat: number }>();
  if (!notes || notes.length === 0 || !Number.isFinite(currentBeat)) {
    return active;
  }
  const offset = Math.round(trackPitchOffset || 0);
  for (let i = 0; i < notes.length; i++) {
    const n = notes[i];
    const start = n.startBeat;
    const end = n.startBeat + Math.max(0.02, n.durationBeats);
    if (currentBeat >= start && currentBeat < end) {
      const pitch = Math.max(0, Math.min(127, Math.round(n.pitch + offset)));
      const prev = active.get(pitch);
      const vel = Math.max(1, Math.min(127, n.velocity ?? 100));
      if (!prev || vel > prev.velocity) {
        active.set(pitch, { velocity: vel, startedAtBeat: start });
      }
    }
  }
  return active;
}
