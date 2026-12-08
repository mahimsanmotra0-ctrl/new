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
  | 'sus2'
  | 'sus4'
  | 'power5'
  | 'neosoul';

export type ChordVoicingInversion = 'root' | 'inv1' | 'inv2' | 'drop2';
export type ProgressionRhythmStyle = 'sustained' | 'stabs' | 'broken' | 'syncopated';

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
  { id: 'sus2', label: 'Sus2', short: 'Sus2' },
  { id: 'sus4', label: 'Sus4', short: 'Sus4' },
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

export function applyVoicingInversion(
  pitches: number[],
  inversion: ChordVoicingInversion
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
  return sorted;
}

export function buildChordStampPitches(params: {
  rootPitch: number;
  quality: ChordStampQuality;
  rootSemitone: number;
  scaleId: MusicalScaleId;
  scaleLockEnabled: boolean;
  inversion?: ChordVoicingInversion;
}): number[] {
  const {
    rootPitch,
    quality,
    rootSemitone,
    scaleId,
    scaleLockEnabled,
    inversion = 'root',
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

  const voiced = applyVoicingInversion(rawPitches, inversion);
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
