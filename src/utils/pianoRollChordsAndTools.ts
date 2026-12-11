import { MidiNote } from '../types/daw';
import {
  MUSICAL_SCALES,
  MusicalScaleId,
  NOTE_ROOT_NAMES,
  snapPitchToMusicalScale,
} from './pianoRollFreehandSketch';

export interface DetectedChordRegion {
  id: string;
  startBeat: number;
  endBeat: number;
  label: string;
  rootName: string;
  quality: string;
  pitches: number[];
}

export type ChordStampQuality =
  | 'triad'
  | '7th'
  | 'maj7'
  | 'm7'
  | '9th'
  | '11th'
  | 'add9'
  | 'm9'
  | 'sus2'
  | 'sus4'
  | 'dim7'
  | 'power5'
  | 'neosoul';

export type ChordVoicingInversion =
  | 'root'
  | 'inv1'
  | 'inv2'
  | 'drop2'
  | 'open'
  | 'voicelead';

export type ProgressionRhythmStyle =
  | 'sustained'
  | 'stabs'
  | 'broken'
  | 'syncopated'
  | 'strum_down'
  | 'strum_up'
  | 'strum_alt'
  | 'neosoul_roll'
  | 'pianistic';

export type ArpPatternStyle = 'up' | 'down' | 'up_down' | 'converge' | 'thumb_chord' | 'random';
export type BasslinePatternStyle =
  | 'sub_root'
  | 'octave_pump'
  | 'walking_fifth'
  | 'syncopated_808'
  | 'offbeat_house';
export type MelodyMotifStyle = 'lyrical_hook' | 'call_response' | 'scale_run' | 'sparkle_top';
export type OstinatoPatternStyle = 'fifth_pulse' | 'bell_16th' | 'pedal_shimmer';

export interface NoteSetPerformanceConfig {
  layers: {
    chords: boolean;
    arp: boolean;
    bass: boolean;
    melody: boolean;
    ostinato: boolean;
  };
  chordArticulation: ProgressionRhythmStyle;
  inversion: ChordVoicingInversion;
  includeBassInChord: boolean;
  strumMs: number; // 0..90 ms spread across chord voices
  humanizePct: number; // 0..100 organic timing + velocity variation
  swingPct: number; // 0..60 off-beat delay feel
  arpPattern: ArpPatternStyle;
  arpRateBeats: number; // 1 | 0.5 | 0.25 | 1/3
  arpOctaves: 1 | 2 | 3;
  arpGatePct: number; // 35..100
  bassPattern: BasslinePatternStyle;
  melodyPattern: MelodyMotifStyle;
  ostinatoPattern: OstinatoPatternStyle;
  seed?: number;
}

export interface DiatonicChordPad {
  id: string;
  degree: number;
  roman: string;
  label: string;
  quality: ChordStampQuality;
  chromaticOffset: number;
  isBorrowed?: boolean;
  role: 'Tonic' | 'Subdominant' | 'Dominant' | 'Color';
  pitches: number[];
}

export interface ChordProgressionStep {
  degree: number; // 0-based scale degree (0 = I/i, 1 = II/ii, ...)
  quality: ChordStampQuality;
  chromaticOffset?: number; // optional semitone tweak (e.g. borrowed iv)
  beats: number;
}

export interface ChordProgressionPreset {
  id: string;
  name: string;
  numerals: string;
  mood: string;
  defaultScaleId: MusicalScaleId;
  steps: ChordProgressionStep[];
}

export const CHORD_STAMP_VOICINGS: Array<{
  id: ChordStampQuality;
  label: string;
  short: string;
}> = [
  { id: 'triad', label: 'Scale Triad', short: 'Triad' },
  { id: '7th', label: 'Scale 7th', short: '7th' },
  { id: 'maj7', label: 'Major 7th', short: 'Maj7' },
  { id: 'm7', label: 'Minor 7th', short: 'm7' },
  { id: '9th', label: '9th', short: '9th' },
  { id: '11th', label: '11th', short: '11th' },
  { id: 'add9', label: 'Add9', short: 'Add9' },
  { id: 'm9', label: 'Minor 9th', short: 'm9' },
  { id: 'sus2', label: 'Sus2', short: 'Sus2' },
  { id: 'sus4', label: 'Sus4', short: 'Sus4' },
  { id: 'dim7', label: 'Diminished 7th', short: 'Dim7' },
  { id: 'power5', label: 'Power 5th', short: '5th' },
  { id: 'neosoul', label: 'Neo-Soul 9/11', short: 'Neo' },
];

export const CHORD_PROGRESSION_PRESETS: ChordProgressionPreset[] = [
  {
    id: 'classic_pop',
    name: 'Classic Anthem',
    numerals: 'I – V – vi – IV',
    mood: 'Uplifting',
    defaultScaleId: 'major',
    steps: [
      { degree: 0, quality: 'triad', beats: 4 },
      { degree: 4, quality: 'triad', beats: 4 },
      { degree: 5, quality: 'm7', beats: 4 },
      { degree: 3, quality: 'maj7', beats: 4 },
    ],
  },
  {
    id: 'neosoul_251',
    name: 'Neo-Soul Velvet',
    numerals: 'ii9 – V11 – Imaj9 – vi7',
    mood: 'Lush Jazz',
    defaultScaleId: 'major',
    steps: [
      { degree: 1, quality: 'neosoul', beats: 4 },
      { degree: 4, quality: '11th', beats: 4 },
      { degree: 0, quality: '9th', beats: 4 },
      { degree: 5, quality: 'm7', beats: 4 },
    ],
  },
  {
    id: 'cinematic_axis',
    name: 'Cinematic Lift',
    numerals: 'vi – IV – I – V',
    mood: 'Widescreen',
    defaultScaleId: 'major',
    steps: [
      { degree: 5, quality: 'm7', beats: 4 },
      { degree: 3, quality: 'maj7', beats: 4 },
      { degree: 0, quality: '9th', beats: 4 },
      { degree: 4, quality: 'sus4', beats: 4 },
    ],
  },
  {
    id: 'dark_electronic',
    name: 'Midnight Drive',
    numerals: 'i – VI – III – VII',
    mood: 'Moody EDM',
    defaultScaleId: 'minor',
    steps: [
      { degree: 0, quality: 'm7', beats: 4 },
      { degree: 5, quality: 'maj7', beats: 4 },
      { degree: 2, quality: '9th', beats: 4 },
      { degree: 6, quality: '7th', beats: 4 },
    ],
  },
  {
    id: 'lofi_chill',
    name: 'Lo-Fi Tape',
    numerals: 'iv9 – VII7 – iii7 – vi9',
    mood: 'Warm Chill',
    defaultScaleId: 'dorian',
    steps: [
      { degree: 3, quality: '9th', beats: 4 },
      { degree: 6, quality: '7th', beats: 4 },
      { degree: 2, quality: 'm7', beats: 4 },
      { degree: 5, quality: 'neosoul', beats: 4 },
    ],
  },
  {
    id: 'emotional_borrowed',
    name: 'Nostalgic Borrowed',
    numerals: 'I – iii – IV – iv',
    mood: 'Bittersweet',
    defaultScaleId: 'major',
    steps: [
      { degree: 0, quality: 'maj7', beats: 4 },
      { degree: 2, quality: 'm7', beats: 4 },
      { degree: 3, quality: 'maj7', beats: 4 },
      { degree: 3, quality: 'm7', beats: 4 },
    ],
  },
  {
    id: 'gospel_lift',
    name: 'Golden Gospel',
    numerals: 'IVmaj9 – V11 – iii7 – vi9',
    mood: 'Soulful Lift',
    defaultScaleId: 'major',
    steps: [
      { degree: 3, quality: '9th', beats: 4 },
      { degree: 4, quality: '11th', beats: 4 },
      { degree: 2, quality: 'm9', beats: 4 },
      { degree: 5, quality: 'neosoul', beats: 4 },
    ],
  },
  {
    id: 'house_euforia',
    name: 'Deep House',
    numerals: 'i9 – iv7 – VIadd9 – v7',
    mood: 'Club Groove',
    defaultScaleId: 'minor',
    steps: [
      { degree: 0, quality: 'm9', beats: 4 },
      { degree: 3, quality: 'm7', beats: 4 },
      { degree: 5, quality: 'add9', beats: 4 },
      { degree: 4, quality: 'm7', beats: 4 },
    ],
  },
];

// Chord interval signatures relative to root pitch class (sorted ascending)
const CHORD_PATTERNS: Array<{ intervals: number[]; suffix: string; priority: number }> = [
  { intervals: [0, 4, 7], suffix: '', priority: 10 },
  { intervals: [0, 3, 7], suffix: 'm', priority: 10 },
  { intervals: [0, 3, 6], suffix: 'dim', priority: 8 },
  { intervals: [0, 4, 8], suffix: 'aug', priority: 8 },
  { intervals: [0, 2, 7], suffix: 'sus2', priority: 7 },
  { intervals: [0, 5, 7], suffix: 'sus4', priority: 7 },
  { intervals: [0, 7], suffix: '5', priority: 4 },
  { intervals: [0, 4, 7, 11], suffix: 'maj7', priority: 12 },
  { intervals: [0, 3, 7, 10], suffix: 'm7', priority: 12 },
  { intervals: [0, 4, 7, 10], suffix: '7', priority: 12 },
  { intervals: [0, 3, 6, 10], suffix: 'm7b5', priority: 11 },
  { intervals: [0, 3, 6, 9], suffix: 'dim7', priority: 11 },
  { intervals: [0, 4, 7, 9], suffix: '6', priority: 9 },
  { intervals: [0, 3, 7, 9], suffix: 'm6', priority: 9 },
  { intervals: [0, 2, 4, 7], suffix: 'add9', priority: 10 },
  { intervals: [0, 2, 3, 7], suffix: 'm(add9)', priority: 10 },
  { intervals: [0, 2, 4, 7, 11], suffix: 'maj9', priority: 13 },
  { intervals: [0, 2, 3, 7, 10], suffix: 'm9', priority: 13 },
  { intervals: [0, 2, 4, 7, 10], suffix: '9', priority: 13 },
  { intervals: [0, 2, 4, 5, 7, 10], suffix: '11', priority: 13 },
  { intervals: [0, 2, 3, 5, 7, 10], suffix: 'm11', priority: 13 },
];

export function identifyChordFromPitches(pitches: number[]): {
  label: string;
  rootName: string;
  quality: string;
} | null {
  const valid = pitches.filter((p) => Number.isFinite(p)).map((p) => Math.round(p));
  if (valid.length < 2) return null;

  const sortedPitches = [...valid].sort((a, b) => a - b);
  const bassPc = ((sortedPitches[0] % 12) + 12) % 12;
  const uniquePcs = Array.from(new Set(sortedPitches.map((p) => ((p % 12) + 12) % 12)));
  if (uniquePcs.length < 2) return null;

  let bestScore = -1;
  let bestMatch: { rootPc: number; suffix: string } | null = null;

  for (const candidateRoot of uniquePcs) {
    const rel = uniquePcs
      .map((pc) => (pc - candidateRoot + 12) % 12)
      .sort((a, b) => a - b);

    for (const pat of CHORD_PATTERNS) {
      const patSet = new Set(pat.intervals);
      const exactHits = rel.filter((iv) => patSet.has(iv)).length;
      const missing = pat.intervals.filter((iv) => !rel.includes(iv)).length;
      const extra = rel.length - exactHits;

      // Exact match or missing only the 5th (interval 7) on 7th/9th chords
      const onlyMissingFifth =
        missing === 1 && pat.intervals.includes(7) && !rel.includes(7) && exactHits >= 3;

      if ((missing === 0 || onlyMissingFifth) && extra === 0) {
        const bassBonus = candidateRoot === bassPc ? 3 : 0;
        const score = pat.priority + exactHits * 2 + bassBonus - missing;
        if (score > bestScore) {
          bestScore = score;
          bestMatch = { rootPc: candidateRoot, suffix: pat.suffix };
        }
      }
    }
  }

  if (!bestMatch) return null;
  const rootName = NOTE_ROOT_NAMES[bestMatch.rootPc];
  const bassName = NOTE_ROOT_NAMES[bassPc];
  const slash = bestMatch.rootPc !== bassPc ? `/${bassName}` : '';
  return {
    label: `${rootName}${bestMatch.suffix}${slash}`,
    rootName,
    quality: bestMatch.suffix || 'maj',
  };
}

/**
 * Scans notes across beat slices and emits non-overlapping detected chord regions
 * for the minimalist Piano Roll chord ruler.
 */
export function detectChordsInNotes(
  notes: MidiNote[],
  scanStepBeats: number = 0.5
): DetectedChordRegion[] {
  const activeNotes = notes.filter((n) => !n.muted && !n.isSlide);
  if (activeNotes.length < 2) return [];

  const maxBeat = activeNotes.reduce(
    (m, n) => Math.max(m, n.startBeat + n.durationBeats),
    0
  );
  const step = Math.max(0.25, scanStepBeats);
  const regions: DetectedChordRegion[] = [];

  for (let b = 0; b < maxBeat - 1e-4; b += step) {
    const center = b + Math.min(0.125, step * 0.25);
    const sounding = activeNotes.filter(
      (n) => n.startBeat <= center + 1e-4 && n.startBeat + n.durationBeats > center + 1e-4
    );
    if (sounding.length < 2) continue;

    const detected = identifyChordFromPitches(sounding.map((n) => n.pitch));
    if (!detected) continue;

    const prev = regions[regions.length - 1];
    if (
      prev &&
      prev.label === detected.label &&
      Math.abs(prev.endBeat - b) < 1e-3
    ) {
      prev.endBeat = b + step;
    } else {
      regions.push({
        id: `chord_${b.toFixed(2)}_${detected.label}`,
        startBeat: b,
        endBeat: b + step,
        label: detected.label,
        rootName: detected.rootName,
        quality: detected.quality,
        pitches: Array.from(new Set(sounding.map((n) => Math.round(n.pitch)))).sort((x, y) => x - y),
      });
    }
  }
  return regions;
}

function getScaleIntervals(scaleId: MusicalScaleId): number[] {
  const found = MUSICAL_SCALES.find((s) => s.id === scaleId);
  return found ? [...found.intervals] : [0, 2, 3, 5, 7, 8, 10];
}

function getScaleDegreeRootPitch(
  baseOctaveMidi: number,
  rootSemitone: number,
  scaleId: MusicalScaleId,
  degree: number
): number {
  const intervals = getScaleIntervals(scaleId);
  const len = intervals.length;
  const octShift = Math.floor(degree / len);
  const degIdx = ((degree % len) + len) % len;
  return baseOctaveMidi + rootSemitone + intervals[degIdx] + octShift * 12;
}

function buildDiatonicStackIntervals(
  rootPitch: number,
  rootSemitone: number,
  scaleId: MusicalScaleId,
  count: number
): number[] {
  const intervals = getScaleIntervals(scaleId);
  const len = intervals.length;
  // Find nearest scale degree index for rootPitch
  const rootPc = ((rootPitch % 12) + 12) % 12;
  const relPc = (rootPc - rootSemitone + 12) % 12;
  let startIdx = intervals.indexOf(relPc);
  if (startIdx < 0) {
    // Fallback to nearest scale interval
    let bestD = 99;
    startIdx = 0;
    intervals.forEach((iv, i) => {
      const d = Math.abs(iv - relPc);
      if (d < bestD) {
        bestD = d;
        startIdx = i;
      }
    });
  }

  const out: number[] = [rootPitch];
  for (let step = 1; step < count; step++) {
    const rawIdx = startIdx + step * 2;
    const oct = Math.floor(rawIdx / len);
    const modIdx = rawIdx % len;
    const basePc = intervals[startIdx];
    const nextInterval = intervals[modIdx] + oct * 12 - basePc;
    out.push(rootPitch + nextInterval);
  }
  return out;
}

const ROMAN_DEGREES_UPPER = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
const ROMAN_DEGREES_LOWER = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii'];

export function createDefaultNoteSetPerformanceConfig(): NoteSetPerformanceConfig {
  return {
    layers: {
      chords: true,
      arp: false,
      bass: false,
      melody: false,
      ostinato: false,
    },
    chordArticulation: 'strum_down',
    inversion: 'voicelead',
    includeBassInChord: true,
    strumMs: 28,
    humanizePct: 24,
    swingPct: 12,
    arpPattern: 'up_down',
    arpRateBeats: 0.5,
    arpOctaves: 2,
    arpGatePct: 78,
    bassPattern: 'octave_pump',
    melodyPattern: 'lyrical_hook',
    ostinatoPattern: 'fifth_pulse',
    seed: 1,
  };
}

function deterministicRand(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Generates an interactive Scaler-style palette of diatonic + borrowed chords for live auditioning & stamping.
 */
export function buildDiatonicChordPalette(params: {
  rootSemitone: number;
  scaleId: MusicalScaleId;
  quality: ChordStampQuality;
  inversion?: ChordVoicingInversion;
  octaveMidi?: number;
}): DiatonicChordPad[] {
  const {
    rootSemitone,
    scaleId,
    quality,
    inversion = 'root',
    octaveMidi = 54,
  } = params;

  const intervals = getScaleIntervals(scaleId);
  const degreeRoles: Array<'Tonic' | 'Subdominant' | 'Dominant' | 'Color'> = [
    'Tonic',
    'Subdominant',
    'Color',
    'Subdominant',
    'Dominant',
    'Tonic',
    'Dominant',
  ];

  const pads: DiatonicChordPad[] = intervals.map((_, deg) => {
    const rootPitch = getScaleDegreeRootPitch(octaveMidi, rootSemitone, scaleId, deg);
    const pitches = buildChordStampPitches({
      rootPitch,
      quality,
      rootSemitone,
      scaleId,
      scaleLockEnabled: false,
      inversion,
    });
    const identified = identifyChordFromPitches(pitches);
    const isMinorLike =
      identified?.quality === 'm' ||
      identified?.quality === 'm7' ||
      identified?.quality === 'm9' ||
      identified?.quality.startsWith('dim');
    const romanBase = (isMinorLike ? ROMAN_DEGREES_LOWER : ROMAN_DEGREES_UPPER)[deg % 7];
    const degRootPc = ((rootPitch % 12) + 12) % 12;
    const fallbackLabel = `${NOTE_ROOT_NAMES[degRootPc]}${quality === 'triad' ? '' : quality}`;
    return {
      id: `deg_${deg}_${quality}`,
      degree: deg,
      roman: romanBase,
      label: identified?.label || fallbackLabel,
      quality,
      chromaticOffset: 0,
      role: degreeRoles[deg % degreeRoles.length],
      pitches,
    };
  });

  // Add 2 soulful borrowed chords (bVI & iv) like Scaler / Captain Chords
  const borrowedSpecs: Array<{
    id: string;
    degree: number;
    chromaticOffset: number;
    quality: ChordStampQuality;
    roman: string;
  }> = [
    { id: 'borrowed_b6', degree: 5, chromaticOffset: -1, quality: 'maj7', roman: '♭VI' },
    { id: 'borrowed_iv', degree: 3, chromaticOffset: 0, quality: 'm7', roman: 'iv7' },
  ];

  for (const spec of borrowedSpecs) {
    const rootPitch =
      getScaleDegreeRootPitch(octaveMidi, rootSemitone, scaleId, spec.degree) +
      spec.chromaticOffset;
    const pitches = buildChordStampPitches({
      rootPitch,
      quality: spec.quality,
      rootSemitone,
      scaleId,
      scaleLockEnabled: false,
      inversion,
    });
    const identified = identifyChordFromPitches(pitches);
    const degRootPc = ((rootPitch % 12) + 12) % 12;
    pads.push({
      id: spec.id,
      degree: spec.degree,
      roman: spec.roman,
      label: identified?.label || `${NOTE_ROOT_NAMES[degRootPc]}${spec.quality}`,
      quality: spec.quality,
      chromaticOffset: spec.chromaticOffset,
      isBorrowed: true,
      role: 'Color',
      pitches,
    });
  }

  return pads;
}

function buildArpOrderPitches(
  chordPitches: number[],
  pattern: ArpPatternStyle,
  octaves: 1 | 2 | 3,
  seed: number
): number[] {
  const baseSorted = [...chordPitches].sort((a, b) => a - b);
  if (baseSorted.length === 0) return [60];
  const pool: number[] = [];
  for (let oct = 0; oct < octaves; oct++) {
    for (const p of baseSorted) {
      const shifted = Math.min(96, p + oct * 12);
      if (!pool.includes(shifted)) pool.push(shifted);
    }
  }
  pool.sort((a, b) => a - b);
  if (pattern === 'down') return [...pool].reverse();
  if (pattern === 'up_down') {
    if (pool.length <= 2) return pool;
    return [...pool, ...pool.slice(1, -1).reverse()];
  }
  if (pattern === 'converge') {
    const out: number[] = [];
    let l = 0;
    let r = pool.length - 1;
    while (l <= r) {
      out.push(pool[l]);
      if (l !== r) out.push(pool[r]);
      l++;
      r--;
    }
    return out;
  }
  if (pattern === 'random') {
    const shuffled = [...pool];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(deterministicRand(seed + i * 7) * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
  }
  return pool;
}

function applySwingAndHumanize(params: {
  rawStart: number;
  rawDur: number;
  rawVel: number;
  bpm: number;
  swingPct: number;
  humanizePct: number;
  seed: number;
}): { startBeat: number; durationBeats: number; velocity: number } {
  const { rawStart, rawDur, rawVel, bpm, swingPct, humanizePct, seed } = params;
  // Subtle 8th/16th swing delay on off-beats
  const frac = ((rawStart % 0.5) + 0.5) % 0.5;
  const isOffBeat = Math.abs(frac - 0.25) < 0.04;
  const swingOffset = isOffBeat ? (swingPct / 100) * 0.14 : 0;

  // Humanize timing jitter (+-14ms max scaled to beats) and velocity (+-14 max)
  const maxHumBeats = ((14 * (bpm / 60)) / 1000) * (humanizePct / 100);
  const tRand = (deterministicRand(seed) - 0.5) * 2 * maxHumBeats;
  const vRand = (deterministicRand(seed + 91.3) - 0.5) * 2 * (14 * (humanizePct / 100));

  const startBeat = Math.max(0, Number((rawStart + swingOffset + tRand).toFixed(4)));
  const durationBeats = Math.max(0.0625, Number(rawDur.toFixed(4)));
  const velocity = Math.max(12, Math.min(127, Math.round(rawVel + vRand)));
  return { startBeat, durationBeats, velocity };
}

/**
 * Generates multi-layer VST note sets (Chords/Strum, Arp, Bassline, Melody Motif, Ostinato)
 * for any sequence of chord steps or a single chord pad.
 */
export function buildNoteSetPerformanceNotes(params: {
  steps: ChordProgressionStep[];
  startBeat: number;
  rootSemitone: number;
  scaleId: MusicalScaleId;
  octaveMidi?: number;
  velocity?: number;
  bpm?: number;
  config: NoteSetPerformanceConfig;
}): MidiNote[] {
  const {
    steps,
    startBeat,
    rootSemitone,
    scaleId,
    octaveMidi = 54,
    velocity = 96,
    bpm = 120,
    config,
  } = params;

  const out: MidiNote[] = [];
  let cursor = Math.max(0, startBeat);
  let prevCentroid: number | undefined = octaveMidi + 7;
  const batchTag = `vst_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const strumStepBeats = (config.strumMs / 1000) * (bpm / 60);
  const baseSeed = config.seed ?? 1;

  steps.forEach((step, stepIdx) => {
    const chordRootPitch =
      getScaleDegreeRootPitch(octaveMidi, rootSemitone, scaleId, step.degree) +
      (step.chromaticOffset || 0);

    const chordPitches = buildChordStampPitches({
      rootPitch: chordRootPitch,
      quality: step.quality,
      rootSemitone,
      scaleId,
      scaleLockEnabled: false,
      inversion: config.inversion,
      targetCentroidMidi: prevCentroid,
    });

    if (chordPitches.length > 0) {
      prevCentroid =
        chordPitches.reduce((acc, p) => acc + p, 0) / chordPitches.length;
    }

    const chordWithBass = [...chordPitches];
    if (config.includeBassInChord && chordWithBass.length > 0) {
      const bassOct = Math.max(28, chordRootPitch - 12);
      if (!chordWithBass.includes(bassOct)) chordWithBass.unshift(bassOct);
    }

    // -------------------------------------------------------------------------
    // LAYER 1: CHORDS (Block / Strum / Roll / Pianistic Comping / Stabs)
    // -------------------------------------------------------------------------
    if (config.layers.chords && chordWithBass.length > 0) {
      const art = config.chordArticulation;
      if (
        art === 'sustained' ||
        art === 'strum_down' ||
        art === 'strum_up' ||
        art === 'strum_alt' ||
        art === 'neosoul_roll'
      ) {
        const ordered =
          art === 'strum_up' || (art === 'strum_alt' && stepIdx % 2 === 1)
            ? [...chordWithBass].reverse()
            : chordWithBass;
        const spread =
          art === 'sustained'
            ? 0
            : art === 'neosoul_roll'
            ? Math.max(0.03, strumStepBeats * 1.35)
            : strumStepBeats;

        ordered.forEach((p, idx) => {
          const offset = idx * spread;
          if (offset >= step.beats - 0.1) return;
          const hum = applySwingAndHumanize({
            rawStart: cursor + offset,
            rawDur: Math.max(0.2, step.beats - offset - 0.04),
            rawVel: velocity - (idx === 0 ? 0 : Math.min(18, idx * 3)),
            bpm,
            swingPct: config.swingPct,
            humanizePct: config.humanizePct,
            seed: baseSeed + stepIdx * 31 + idx * 7,
          });
          out.push({
            id: `${batchTag}_ch_${stepIdx}_${idx}`,
            pitch: p,
            ...hum,
          });
        });
      } else if (art === 'pianistic') {
        // Left-hand anchor + rhythmic right-hand comping hits
        const bassNote = Math.max(30, chordRootPitch - 12);
        out.push({
          id: `${batchTag}_ch_lh_${stepIdx}`,
          pitch: bassNote,
          startBeat: cursor,
          durationBeats: Math.max(0.25, step.beats - 0.06),
          velocity: Math.min(127, velocity + 4),
        });
        const hits = [
          { off: 0, dur: 0.75, vel: velocity - 2 },
          { off: 0.75, dur: 0.45, vel: velocity - 14 },
          { off: 1.5, dur: 0.9, vel: velocity - 4 },
          { off: 2.75, dur: 0.45, vel: velocity - 12 },
          { off: 3.25, dur: 0.65, vel: velocity - 16 },
        ].filter((h) => h.off < step.beats);
        hits.forEach((h, hIdx) => {
          chordPitches.forEach((p, idx) => {
            const hum = applySwingAndHumanize({
              rawStart: cursor + h.off + idx * (strumStepBeats * 0.35),
              rawDur: Math.min(h.dur, step.beats - h.off),
              rawVel: h.vel,
              bpm,
              swingPct: config.swingPct,
              humanizePct: config.humanizePct,
              seed: baseSeed + stepIdx * 43 + hIdx * 11 + idx,
            });
            out.push({
              id: `${batchTag}_ch_pn_${stepIdx}_${hIdx}_${idx}`,
              pitch: p,
              ...hum,
            });
          });
        });
      } else if (art === 'stabs') {
        const hitOffsets = [0, 0.75, 1.5, 2.5, 3.25].filter((o) => o < step.beats);
        hitOffsets.forEach((off, hIdx) => {
          chordWithBass.forEach((p, idx) => {
            const hum = applySwingAndHumanize({
              rawStart: cursor + off,
              rawDur: 0.36,
              rawVel: hIdx % 2 === 0 ? velocity : velocity - 16,
              bpm,
              swingPct: config.swingPct,
              humanizePct: config.humanizePct,
              seed: baseSeed + stepIdx * 23 + hIdx * 5 + idx,
            });
            out.push({
              id: `${batchTag}_ch_st_${stepIdx}_${hIdx}_${idx}`,
              pitch: p,
              ...hum,
            });
          });
        });
      } else if (art === 'syncopated') {
        const hits = [
          { off: 0, dur: 1.35, vel: velocity },
          { off: 1.5, dur: 1.35, vel: velocity - 10 },
          { off: 3.0, dur: 0.85, vel: velocity - 14 },
        ].filter((h) => h.off < step.beats);
        hits.forEach((h, hIdx) => {
          chordWithBass.forEach((p, idx) => {
            const hum = applySwingAndHumanize({
              rawStart: cursor + h.off + idx * (strumStepBeats * 0.4),
              rawDur: Math.min(h.dur, step.beats - h.off),
              rawVel: h.vel,
              bpm,
              swingPct: config.swingPct,
              humanizePct: config.humanizePct,
              seed: baseSeed + stepIdx * 19 + hIdx * 9 + idx,
            });
            out.push({
              id: `${batchTag}_ch_sy_${stepIdx}_${hIdx}_${idx}`,
              pitch: p,
              ...hum,
            });
          });
        });
      } else {
        // 'broken'
        const stepDur = 0.5;
        const count = Math.max(1, Math.floor(step.beats / stepDur));
        for (let i = 0; i < count; i++) {
          const p = chordWithBass[i % chordWithBass.length];
          const hum = applySwingAndHumanize({
            rawStart: cursor + i * stepDur,
            rawDur: stepDur * 0.9,
            rawVel: velocity - (i % 2 === 0 ? 0 : 12),
            bpm,
            swingPct: config.swingPct,
            humanizePct: config.humanizePct,
            seed: baseSeed + stepIdx * 17 + i,
          });
          out.push({
            id: `${batchTag}_ch_br_${stepIdx}_${i}`,
            pitch: p,
            ...hum,
          });
        }
      }
    }

    // -------------------------------------------------------------------------
    // LAYER 2: ARPEGGIATOR SET (Cthulhu-Style Pattern Stepper)
    // -------------------------------------------------------------------------
    if (config.layers.arp && chordPitches.length > 0) {
      const rate = Math.max(0.125, config.arpRateBeats);
      const count = Math.max(1, Math.floor(step.beats / rate));
      const seq = buildArpOrderPitches(
        chordPitches,
        config.arpPattern,
        config.arpOctaves,
        baseSeed + stepIdx
      );
      const gate = Math.max(0.25, Math.min(1.0, config.arpGatePct / 100));

      for (let i = 0; i < count; i++) {
        if (config.arpPattern === 'thumb_chord' && i % 4 === 0) {
          // Thumb bass root + top chord sparkle on downbeats
          const humRoot = applySwingAndHumanize({
            rawStart: cursor + i * rate,
            rawDur: rate * gate,
            rawVel: Math.min(127, velocity + 4),
            bpm,
            swingPct: config.swingPct,
            humanizePct: config.humanizePct,
            seed: baseSeed + stepIdx * 53 + i,
          });
          out.push({
            id: `${batchTag}_arp_th_${stepIdx}_${i}`,
            pitch: seq[0],
            ...humRoot,
          });
        } else {
          const pitch = seq[i % seq.length];
          const hum = applySwingAndHumanize({
            rawStart: cursor + i * rate,
            rawDur: rate * gate,
            rawVel: velocity - (i % 4 === 0 ? 0 : 12 + (i % 2) * 6),
            bpm,
            swingPct: config.swingPct,
            humanizePct: config.humanizePct,
            seed: baseSeed + stepIdx * 59 + i,
          });
          out.push({
            id: `${batchTag}_arp_${stepIdx}_${i}`,
            pitch,
            ...hum,
          });
        }
      }
    }

    // -------------------------------------------------------------------------
    // LAYER 3: BASSLINE SET (Captain Bass-Style)
    // -------------------------------------------------------------------------
    if (config.layers.bass) {
      const bassRoot = Math.max(28, Math.min(48, ((chordRootPitch - 24) % 12) + 36));
      const bassFifth = bassRoot + 7;
      const bassOct = bassRoot + 12;
      const pat = config.bassPattern;

      if (pat === 'sub_root') {
        out.push({
          id: `${batchTag}_bass_sub_${stepIdx}`,
          pitch: bassRoot,
          startBeat: cursor,
          durationBeats: Math.max(0.25, step.beats - 0.06),
          velocity: Math.min(127, velocity + 10),
        });
      } else if (pat === 'octave_pump') {
        const count = Math.max(1, Math.floor(step.beats / 0.5));
        for (let i = 0; i < count; i++) {
          const p = i % 2 === 0 ? bassRoot : bassOct;
          const hum = applySwingAndHumanize({
            rawStart: cursor + i * 0.5,
            rawDur: 0.4,
            rawVel: i % 2 === 0 ? velocity + 6 : velocity - 10,
            bpm,
            swingPct: config.swingPct,
            humanizePct: config.humanizePct,
            seed: baseSeed + stepIdx * 71 + i,
          });
          out.push({
            id: `${batchTag}_bass_oct_${stepIdx}_${i}`,
            pitch: p,
            ...hum,
          });
        }
      } else if (pat === 'walking_fifth') {
        const walk = [
          { off: 0, dur: 0.9, p: bassRoot, vel: velocity + 8 },
          { off: 1, dur: 0.9, p: bassFifth, vel: velocity - 6 },
          { off: 2, dur: 0.9, p: bassOct, vel: velocity },
          { off: 3, dur: 0.9, p: bassFifth, vel: velocity - 8 },
        ].filter((w) => w.off < step.beats);
        walk.forEach((w, idx) => {
          out.push({
            id: `${batchTag}_bass_wk_${stepIdx}_${idx}`,
            pitch: w.p,
            startBeat: cursor + w.off,
            durationBeats: w.dur,
            velocity: Math.min(127, w.vel),
          });
        });
      } else if (pat === 'syncopated_808') {
        const hits = [
          { off: 0, dur: 1.35, p: bassRoot, vel: velocity + 12 },
          { off: 1.5, dur: 0.7, p: bassRoot, vel: velocity },
          { off: 2.25, dur: 0.65, p: bassFifth, vel: velocity - 6 },
          { off: 3.0, dur: 0.9, p: bassRoot, vel: velocity + 4 },
        ].filter((h) => h.off < step.beats);
        hits.forEach((h, idx) => {
          out.push({
            id: `${batchTag}_bass_808_${stepIdx}_${idx}`,
            pitch: h.p,
            startBeat: cursor + h.off,
            durationBeats: Math.min(h.dur, step.beats - h.off),
            velocity: Math.min(127, h.vel),
          });
        });
      } else {
        // offbeat_house
        for (let b = 0; b < step.beats; b += 1) {
          out.push({
            id: `${batchTag}_bass_hs_${stepIdx}_${b}`,
            pitch: b % 2 === 1 ? bassOct : bassRoot,
            startBeat: cursor + b + 0.5,
            durationBeats: 0.42,
            velocity: Math.min(127, velocity + 6),
          });
        }
      }
    }

    // -------------------------------------------------------------------------
    // LAYER 4: MELODY MOTIF / TOPLINE SET (Captain Melody-Style)
    // -------------------------------------------------------------------------
    if (config.layers.melody && chordPitches.length > 0) {
      const topChoices = chordPitches.map((p) =>
        p < 72 ? Math.min(88, p + 12) : Math.min(88, p)
      );
      const scaleStepUp = (midi: number, stepsUp: number) =>
        snapPitchToMusicalScale({
          rawPitch: midi + stepsUp * 2,
          pitchMode: 'scale',
          rootSemitone,
          scaleId,
        });

      const anchorHigh = topChoices[topChoices.length - 1] ?? 76;
      const anchorMid = topChoices[Math.max(0, topChoices.length - 2)] ?? 72;
      const anchorLow = topChoices[0] ?? 69;

      const melPattern = config.melodyPattern;
      const motifNotes: Array<{ off: number; dur: number; pitch: number; velOffset: number }> =
        melPattern === 'lyrical_hook'
          ? [
              { off: 0, dur: 0.9, pitch: anchorMid, velOffset: 4 },
              { off: 1.0, dur: 0.45, pitch: scaleStepUp(anchorMid, 1), velOffset: -4 },
              { off: 1.5, dur: 1.3, pitch: anchorHigh, velOffset: 8 },
              { off: 3.0, dur: 0.85, pitch: stepIdx % 2 === 0 ? anchorMid : anchorLow, velOffset: -6 },
            ]
          : melPattern === 'call_response'
          ? stepIdx % 2 === 0
            ? [
                { off: 0.5, dur: 0.65, pitch: anchorMid, velOffset: 2 },
                { off: 1.25, dur: 0.65, pitch: anchorHigh, velOffset: 6 },
                { off: 2.0, dur: 1.4, pitch: scaleStepUp(anchorHigh, 1), velOffset: 4 },
              ]
            : [
                { off: 0, dur: 0.45, pitch: anchorHigh, velOffset: 2 },
                { off: 0.5, dur: 0.45, pitch: anchorMid, velOffset: -4 },
                { off: 1.5, dur: 1.8, pitch: anchorLow + 12 > 86 ? anchorLow : anchorLow + 12, velOffset: -2 },
              ]
          : melPattern === 'scale_run'
          ? Array.from({ length: Math.min(8, Math.floor(step.beats / 0.5)) }, (_, idx) => ({
              off: idx * 0.5,
              dur: 0.44,
              pitch: scaleStepUp(anchorLow, (stepIdx % 2 === 0 ? idx : 7 - idx) % 5),
              velOffset: idx % 2 === 0 ? 4 : -8,
            }))
          : [
              // sparkle_top
              { off: 0.25, dur: 0.4, pitch: anchorHigh, velOffset: -2 },
              { off: 1.25, dur: 0.4, pitch: scaleStepUp(anchorHigh, 1), velOffset: 2 },
              { off: 2.25, dur: 0.4, pitch: anchorHigh, velOffset: -4 },
              { off: 3.25, dur: 0.55, pitch: anchorMid, velOffset: -8 },
            ];

      motifNotes
        .filter((m) => m.off < step.beats)
        .forEach((m, idx) => {
          const hum = applySwingAndHumanize({
            rawStart: cursor + m.off,
            rawDur: Math.min(m.dur, step.beats - m.off),
            rawVel: velocity + m.velOffset,
            bpm,
            swingPct: config.swingPct,
            humanizePct: config.humanizePct,
            seed: baseSeed + stepIdx * 89 + idx,
          });
          out.push({
            id: `${batchTag}_mel_${stepIdx}_${idx}`,
            pitch: Math.max(48, Math.min(94, m.pitch)),
            ...hum,
          });
        });
    }

    // -------------------------------------------------------------------------
    // LAYER 5: OSTINATO / PULSE SET
    // -------------------------------------------------------------------------
    if (config.layers.ostinato && chordPitches.length > 0) {
      const pat = config.ostinatoPattern;
      const rootHi = Math.min(84, chordRootPitch + 12);
      const fifthHi = Math.min(88, rootHi + 7);
      if (pat === 'pedal_shimmer') {
        const count = Math.max(1, Math.floor(step.beats / 0.5));
        for (let i = 0; i < count; i++) {
          const p = i % 2 === 0 ? rootHi : fifthHi;
          out.push({
            id: `${batchTag}_ost_${stepIdx}_${i}`,
            pitch: p,
            startBeat: cursor + i * 0.5,
            durationBeats: 0.42,
            velocity: Math.max(24, velocity - 18),
          });
        }
      } else if (pat === 'bell_16th') {
        const count = Math.max(1, Math.floor(step.beats / 0.25));
        for (let i = 0; i < count; i++) {
          if (i % 3 === 2) continue;
          out.push({
            id: `${batchTag}_ost16_${stepIdx}_${i}`,
            pitch: i % 4 === 0 ? fifthHi : rootHi,
            startBeat: cursor + i * 0.25,
            durationBeats: 0.2,
            velocity: Math.max(24, velocity - (i % 4 === 0 ? 10 : 24)),
          });
        }
      } else {
        // fifth_pulse
        const count = Math.max(1, Math.floor(step.beats / 0.5));
        for (let i = 0; i < count; i++) {
          out.push({
            id: `${batchTag}_ost5_${stepIdx}_${i}`,
            pitch: fifthHi,
            startBeat: cursor + i * 0.5,
            durationBeats: 0.35,
            velocity: Math.max(24, velocity - (i % 2 === 0 ? 12 : 22)),
          });
        }
      }
    }

    cursor += step.beats;
  });

  return out;
}

export function buildSingleChordPerformanceNotes(params: {
  degree: number;
  quality: ChordStampQuality;
  chromaticOffset?: number;
  durationBeats?: number;
  startBeat?: number;
  rootSemitone: number;
  scaleId: MusicalScaleId;
  octaveMidi?: number;
  velocity?: number;
  bpm?: number;
  config: NoteSetPerformanceConfig;
}): MidiNote[] {
  return buildNoteSetPerformanceNotes({
    steps: [
      {
        degree: params.degree,
        quality: params.quality,
        chromaticOffset: params.chromaticOffset,
        beats: params.durationBeats ?? 4,
      },
    ],
    startBeat: params.startBeat ?? 0,
    rootSemitone: params.rootSemitone,
    scaleId: params.scaleId,
    octaveMidi: params.octaveMidi,
    velocity: params.velocity,
    bpm: params.bpm,
    config: params.config,
  });
}

export function applyVoicingInversion(
  pitches: number[],
  inversion: ChordVoicingInversion,
  targetCentroidMidi?: number
): number[] {
  if (pitches.length < 2) return pitches;
  const sorted = [...pitches].sort((a, b) => a - b);
  if (inversion === 'inv1') {
    const next = [...sorted];
    next[0] += 12;
    return next.sort((a, b) => a - b);
  }
  if (inversion === 'inv2' && sorted.length >= 3) {
    const next = [...sorted];
    next[0] += 12;
    next[1] += 12;
    return next.sort((a, b) => a - b);
  }
  if (inversion === 'drop2' && sorted.length >= 3) {
    const next = [...sorted];
    const targetIdx = next.length - 2;
    next[targetIdx] -= 12;
    return next.sort((a, b) => a - b);
  }
  if (inversion === 'open' && sorted.length >= 3) {
    const next = [...sorted];
    next[1] += 12;
    if (next.length >= 4) next[3] += 12;
    return next.sort((a, b) => a - b);
  }
  if (inversion === 'voicelead') {
    const center = targetCentroidMidi ?? 62;
    return sorted
      .map((p) => {
        let best = p;
        let bestDist = Math.abs(p - center);
        for (const shift of [-24, -12, 12, 24]) {
          const cand = p + shift;
          if (cand >= 42 && cand <= 84) {
            const d = Math.abs(cand - center);
            if (d < bestDist) {
              bestDist = d;
              best = cand;
            }
          }
        }
        return best;
      })
      .sort((a, b) => a - b);
  }
  return sorted;
}

export function buildChordStampPitches(params: {
  rootPitch: number;
  quality: ChordStampQuality;
  rootSemitone: number;
  scaleId: MusicalScaleId;
  scaleLockEnabled: boolean;
  inversion?: ChordVoicingInversion;
  targetCentroidMidi?: number;
}): number[] {
  const {
    rootPitch,
    quality,
    rootSemitone,
    scaleId,
    scaleLockEnabled,
    inversion = 'root',
    targetCentroidMidi,
  } = params;

  const snappedRoot = scaleLockEnabled
    ? snapPitchToMusicalScale({
        rawPitch: rootPitch,
        pitchMode: 'scale',
        rootSemitone,
        scaleId,
      })
    : Math.round(rootPitch);

  let rawPitches: number[];
  if (quality === 'triad') {
    rawPitches = buildDiatonicStackIntervals(snappedRoot, rootSemitone, scaleId, 3);
  } else if (quality === '7th') {
    rawPitches = buildDiatonicStackIntervals(snappedRoot, rootSemitone, scaleId, 4);
  } else if (quality === '9th') {
    rawPitches = buildDiatonicStackIntervals(snappedRoot, rootSemitone, scaleId, 5);
  } else if (quality === '11th') {
    rawPitches = buildDiatonicStackIntervals(snappedRoot, rootSemitone, scaleId, 6);
  } else if (quality === 'maj7') {
    rawPitches = [snappedRoot, snappedRoot + 4, snappedRoot + 7, snappedRoot + 11];
  } else if (quality === 'm7') {
    rawPitches = [snappedRoot, snappedRoot + 3, snappedRoot + 7, snappedRoot + 10];
  } else if (quality === 'add9') {
    rawPitches = [snappedRoot, snappedRoot + 4, snappedRoot + 7, snappedRoot + 14];
  } else if (quality === 'm9') {
    rawPitches = [snappedRoot, snappedRoot + 3, snappedRoot + 7, snappedRoot + 10, snappedRoot + 14];
  } else if (quality === 'dim7') {
    rawPitches = [snappedRoot, snappedRoot + 3, snappedRoot + 6, snappedRoot + 9];
  } else if (quality === 'sus2') {
    rawPitches = [snappedRoot, snappedRoot + 2, snappedRoot + 7];
  } else if (quality === 'sus4') {
    rawPitches = [snappedRoot, snappedRoot + 5, snappedRoot + 7];
  } else if (quality === 'power5') {
    rawPitches = [snappedRoot, snappedRoot + 7, snappedRoot + 12];
  } else {
    // neosoul lush 9/11 cluster
    rawPitches = buildDiatonicStackIntervals(snappedRoot, rootSemitone, scaleId, 5);
    if (rawPitches.length >= 4) {
      rawPitches[1] += 12; // open spacing
    }
  }

  const voiced = applyVoicingInversion(rawPitches, inversion, targetCentroidMidi);
  return voiced
    .map((p) => Math.max(24, Math.min(96, p)))
    .filter((v, idx, arr) => arr.indexOf(v) === idx)
    .sort((a, b) => a - b);
}

export function buildChordStampNotes(params: {
  rootPitch: number;
  startBeat: number;
  durationBeats: number;
  velocity: number;
  quality: ChordStampQuality;
  rootSemitone: number;
  scaleId: MusicalScaleId;
  scaleLockEnabled: boolean;
  inversion?: ChordVoicingInversion;
  addBassOctave?: boolean;
}): MidiNote[] {
  const pitches = buildChordStampPitches(params);
  if (params.addBassOctave && pitches.length > 0) {
    const bass = Math.max(24, pitches[0] - 12);
    if (!pitches.includes(bass)) pitches.unshift(bass);
  }
  const stampId = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  return pitches.map((pitch, idx) => ({
    id: `chord_${stampId}_${idx}_${pitch}`,
    pitch,
    startBeat: Math.max(0, params.startBeat),
    durationBeats: Math.max(0.125, params.durationBeats),
    velocity: Math.max(1, Math.min(127, Math.round(params.velocity))),
  }));
}

export function buildChordProgressionNotes(params: {
  preset: ChordProgressionPreset;
  startBeat: number;
  rootSemitone: number;
  scaleId: MusicalScaleId;
  octaveMidi?: number; // e.g. 48 (C3) or 60 (C4)
  velocity?: number;
  inversion?: ChordVoicingInversion;
  rhythm?: ProgressionRhythmStyle;
  includeBassNote?: boolean;
}): MidiNote[] {
  const {
    preset,
    startBeat,
    rootSemitone,
    scaleId,
    octaveMidi = 48,
    velocity = 96,
    inversion = 'root',
    rhythm = 'sustained',
    includeBassNote = true,
  } = params;

  const out: MidiNote[] = [];
  let cursor = Math.max(0, startBeat);
  const batchTag = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

  preset.steps.forEach((step, stepIdx) => {
    const rootPitch =
      getScaleDegreeRootPitch(octaveMidi, rootSemitone, scaleId, step.degree) +
      (step.chromaticOffset || 0);
    const chordPitches = buildChordStampPitches({
      rootPitch,
      quality: step.quality,
      rootSemitone,
      scaleId,
      scaleLockEnabled: false,
      inversion,
    });
    if (includeBassNote && chordPitches.length > 0) {
      const bass = Math.max(24, rootPitch - 12);
      if (!chordPitches.includes(bass)) chordPitches.unshift(bass);
    }

    if (rhythm === 'sustained') {
      chordPitches.forEach((p, idx) => {
        out.push({
          id: `prog_${batchTag}_${stepIdx}_${idx}`,
          pitch: p,
          startBeat: cursor,
          durationBeats: Math.max(0.25, step.beats - 0.04),
          velocity: Math.max(1, Math.min(127, velocity - (idx === 0 ? 0 : 6))),
        });
      });
    } else if (rhythm === 'stabs') {
      const hitOffsets = [0, 0.75, 1.5, 2.5, 3.25].filter((o) => o < step.beats);
      hitOffsets.forEach((off, hIdx) => {
        chordPitches.forEach((p, idx) => {
          out.push({
            id: `prog_${batchTag}_${stepIdx}_${hIdx}_${idx}`,
            pitch: p,
            startBeat: cursor + off,
            durationBeats: 0.38,
            velocity: Math.max(1, Math.min(127, hIdx % 2 === 0 ? velocity : velocity - 18)),
          });
        });
      });
    } else if (rhythm === 'syncopated') {
      const hitOffsets = [
        { off: 0, dur: 1.35, vel: velocity },
        { off: 1.5, dur: 1.35, vel: velocity - 10 },
        { off: 3.0, dur: 0.85, vel: velocity - 14 },
      ].filter((h) => h.off < step.beats);
      hitOffsets.forEach((h, hIdx) => {
        chordPitches.forEach((p, idx) => {
          out.push({
            id: `prog_${batchTag}_${stepIdx}_${hIdx}_${idx}`,
            pitch: p,
            startBeat: cursor + h.off,
            durationBeats: Math.min(h.dur, step.beats - h.off),
            velocity: Math.max(1, Math.min(127, h.vel)),
          });
        });
      });
    } else {
      // broken arp pattern
      const arpStep = 0.5;
      const count = Math.max(1, Math.floor(step.beats / arpStep));
      for (let i = 0; i < count; i++) {
        const p = chordPitches[i % chordPitches.length];
        out.push({
          id: `prog_${batchTag}_${stepIdx}_arp_${i}`,
          pitch: p,
          startBeat: cursor + i * arpStep,
          durationBeats: arpStep * 0.9,
          velocity: Math.max(1, Math.min(127, velocity - (i % 2 === 0 ? 0 : 12))),
        });
      }
    }

    cursor += step.beats;
  });

  return out;
}

/**
 * Splits a single note cleanly at splitBeat (Chop / Slice knife tool).
 */
export function chopNoteAtBeat(
  notes: MidiNote[],
  noteId: string,
  splitBeat: number
): MidiNote[] {
  const target = notes.find((n) => n.id === noteId);
  if (!target) return notes;

  const minSlice = 0.0625;
  const noteEnd = target.startBeat + target.durationBeats;
  if (splitBeat <= target.startBeat + minSlice || splitBeat >= noteEnd - minSlice) {
    return notes;
  }

  const leftNote: MidiNote = {
    ...target,
    durationBeats: Number((splitBeat - target.startBeat).toFixed(4)),
  };
  const rightNote: MidiNote = {
    ...target,
    id: `${target.id}_cut_${Math.round(splitBeat * 1000)}_${Math.random().toString(36).slice(2, 5)}`,
    startBeat: Number(splitBeat.toFixed(4)),
    durationBeats: Number((noteEnd - splitBeat).toFixed(4)),
  };

  return notes.flatMap((n) => (n.id === noteId ? [leftNote, rightNote] : [n]));
}

/**
 * Subdivides target notes (or selection) into equal rhythmic grid chops (1/8, 1/16, 1/32, etc.).
 */
export function subdivideNotesIntoGrid(
  notes: MidiNote[],
  targetIds: ReadonlySet<string>,
  sliceStepBeats: number
): MidiNote[] {
  const step = Math.max(0.0625, sliceStepBeats);
  const operateOnAll = targetIds.size === 0;
  const out: MidiNote[] = [];

  for (const n of notes) {
    if (!operateOnAll && !targetIds.has(n.id)) {
      out.push(n);
      continue;
    }
    if (n.durationBeats <= step + 0.02) {
      out.push(n);
      continue;
    }
    const numSlices = Math.max(2, Math.floor(n.durationBeats / step));
    const exactDur = n.durationBeats / numSlices;
    for (let i = 0; i < numSlices; i++) {
      out.push({
        ...n,
        id: i === 0 ? n.id : `${n.id}_sub_${i}_${Math.random().toString(36).slice(2, 5)}`,
        startBeat: Number((n.startBeat + i * exactDur).toFixed(4)),
        durationBeats: Number(Math.max(0.05, exactDur - 0.005).toFixed(4)),
      });
    }
  }
  return out;
}

/**
 * Toggles FL Studio-style Slide flag on selected/targeted notes.
 */
export function toggleSlideOnNotes(
  notes: MidiNote[],
  targetIds: ReadonlySet<string>
): MidiNote[] {
  if (targetIds.size === 0) return notes;
  const targets = notes.filter((n) => targetIds.has(n.id));
  const shouldEnable = targets.some((n) => !n.isSlide);
  return notes.map((n) =>
    targetIds.has(n.id) ? { ...n, isSlide: shouldEnable } : n
  );
}

/**
 * Evaluates Ableton-style Note Probability (chance) and Velocity Deviation range.
 */
export function resolveNoteEffectiveTrigger(
  note: Pick<MidiNote, 'velocity' | 'velocityDeviation' | 'chance' | 'muted'>,
  randChance: number = Math.random(),
  randVel: number = Math.random()
): { shouldPlay: boolean; velocity: number } {
  if (note.muted) return { shouldPlay: false, velocity: 0 };

  const chance = Math.max(0, Math.min(100, note.chance ?? 100));
  if (chance < 100 && randChance * 100 > chance) {
    return { shouldPlay: false, velocity: 0 };
  }

  const baseVel = Math.max(1, Math.min(127, Math.round(note.velocity ?? 100)));
  const dev = Math.max(-64, Math.min(64, Math.round(note.velocityDeviation ?? 0)));
  if (dev === 0) {
    return { shouldPlay: true, velocity: baseVel };
  }
  const offset = Math.round(randVel * dev);
  return {
    shouldPlay: true,
    velocity: Math.max(1, Math.min(127, baseVel + offset)),
  };
}

/**
 * Finds any overlapping FL-style Slide note targeting a sustained base note.
 */
export function findOverlappingSlideTargets(
  baseNote: MidiNote,
  trackNotes: MidiNote[]
): Array<{ targetPitch: number; startBeat: number; durationBeats: number }> {
  if (baseNote.isSlide || baseNote.muted) return [];
  const baseEnd = baseNote.startBeat + baseNote.durationBeats;
  return trackNotes
    .filter(
      (n) =>
        n.id !== baseNote.id &&
        Boolean(n.isSlide) &&
        !n.muted &&
        n.startBeat >= baseNote.startBeat - 1e-4 &&
        n.startBeat < baseEnd - 1e-4
    )
    .sort((a, b) => a.startBeat - b.startBeat)
    .map((n) => ({
      targetPitch: n.pitch,
      startBeat: n.startBeat,
      durationBeats: n.durationBeats,
    }));
}
