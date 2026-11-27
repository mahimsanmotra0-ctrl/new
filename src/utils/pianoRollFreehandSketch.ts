import { MidiNote } from '../types/daw';

export type SketchPitchMode = 'scale' | 'chromatic' | 'microtonal';
export type SketchArticulation = 'legato' | 'staccato';

export interface MusicalScaleDefinition {
  id:
    | 'minor'
    | 'major'
    | 'pentatonicMinor'
    | 'pentatonicMajor'
    | 'harmonicMinor'
    | 'melodicMinor'
    | 'dorian'
    | 'phrygian'
    | 'lydian'
    | 'mixolydian'
    | 'blues'
    | 'wholeTone';
  name: string;
  intervals: number[];
}

export const NOTE_ROOT_NAMES = [
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
] as const;

export const MUSICAL_SCALES: MusicalScaleDefinition[] = [
  { id: 'minor', name: 'Natural Minor', intervals: [0, 2, 3, 5, 7, 8, 10] },
  { id: 'major', name: 'Major (Ionian)', intervals: [0, 2, 4, 5, 7, 9, 11] },
  { id: 'pentatonicMinor', name: 'Minor Pentatonic', intervals: [0, 3, 5, 7, 10] },
  { id: 'pentatonicMajor', name: 'Major Pentatonic', intervals: [0, 2, 4, 7, 9] },
  { id: 'harmonicMinor', name: 'Harmonic Minor', intervals: [0, 2, 3, 5, 7, 8, 11] },
  { id: 'melodicMinor', name: 'Melodic Minor', intervals: [0, 2, 3, 5, 7, 9, 11] },
  { id: 'dorian', name: 'Dorian', intervals: [0, 2, 3, 5, 7, 9, 10] },
  { id: 'phrygian', name: 'Phrygian', intervals: [0, 1, 3, 5, 7, 8, 10] },
  { id: 'lydian', name: 'Lydian', intervals: [0, 2, 4, 6, 7, 9, 11] },
  { id: 'mixolydian', name: 'Mixolydian', intervals: [0, 2, 4, 5, 7, 9, 10] },
  { id: 'blues', name: 'Blues', intervals: [0, 3, 5, 6, 7, 10] },
  { id: 'wholeTone', name: 'Whole Tone', intervals: [0, 2, 4, 6, 8, 10] },
];

export type MusicalScaleId = MusicalScaleDefinition['id'];

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Checks whether an integer MIDI pitch belongs to the given root & musical scale.
 */
export function isPitchInMusicalScale(
  pitch: number,
  rootSemitone: number,
  scaleId: MusicalScaleId
): boolean {
  const scale = MUSICAL_SCALES.find((s) => s.id === scaleId) ?? MUSICAL_SCALES[0];
  const rounded = Math.round(pitch);
  const root = ((Math.round(rootSemitone) % 12) + 12) % 12;
  const rel = (((rounded - root) % 12) + 12) % 12;
  return scale.intervals.includes(rel);
}

/**
 * Snaps a raw fractional MIDI pitch to scale, chromatic semitone, or continuous microtonal pitch.
 */
export function snapPitchToMusicalScale(params: {
  rawPitch: number;
  pitchMode: SketchPitchMode;
  rootSemitone: number;
  scaleId: MusicalScaleId;
  minPitch?: number;
  maxPitch?: number;
}): number {
  const minPitch = params.minPitch ?? 24;
  const maxPitch = params.maxPitch ?? 96;
  const bounded = clamp(params.rawPitch, minPitch, maxPitch);

  if (params.pitchMode === 'microtonal') {
    return Number(bounded.toFixed(3));
  }
  if (params.pitchMode === 'chromatic') {
    return clamp(Math.round(bounded), minPitch, maxPitch);
  }

  const scale = MUSICAL_SCALES.find((s) => s.id === params.scaleId) ?? MUSICAL_SCALES[0];
  const root = ((Math.round(params.rootSemitone) % 12) + 12) % 12;

  let bestPitch = clamp(Math.round(bounded), minPitch, maxPitch);
  let bestDist = Infinity;

  const searchLow = Math.max(minPitch, Math.floor(bounded) - 12);
  const searchHigh = Math.min(maxPitch, Math.ceil(bounded) + 12);
  for (let p = searchLow; p <= searchHigh; p++) {
    const rel = (((p - root) % 12) + 12) % 12;
    if (scale.intervals.includes(rel)) {
      const dist = Math.abs(p - bounded);
      if (dist < bestDist - 1e-6) {
        bestDist = dist;
        bestPitch = p;
      }
    }
  }
  return bestPitch;
}

/**
 * Formats integer or fractional microtonal MIDI pitch (e.g. "C4" or "C4+35c").
 */
export function formatMidiPitchName(pitch: number): string {
  const nearest = Math.round(pitch);
  const cents = Math.round((pitch - nearest) * 100);
  const octave = Math.floor(nearest / 12) - 1;
  const noteName = NOTE_ROOT_NAMES[((nearest % 12) + 12) % 12];
  if (Math.abs(cents) < 2) return `${noteName}${octave}`;
  return `${noteName}${octave}${cents > 0 ? `+${cents}c` : `${cents}c`}`;
}

export interface FreehandStepSample {
  stepIndex: number;
  beat: number;
  pitch: number;
  velocity: number;
  seqOrder: number;
}

/**
 * Resolves effective grid resolution for Freehand Sketch step sampling.
 * When Magnet Grid Snap is OFF, uses smooth 1/32nd micro-steps (0.125b) for fluid unquantized trails.
 */
export function resolveSketchStepBeats(stepBeats: number, gridSnapEnabled: boolean): number {
  if (gridSnapEnabled) {
    return Math.max(0.0625, stepBeats);
  }
  return Math.max(0.0625, Math.min(0.125, stepBeats * 0.5));
}

/**
 * Interpolates a continuous fluid pointer movement segment (prev -> cur) across every grid slot
 * so rapid mouse sweeps paint continuous trails without skipping notes.
 */
export function sampleFreehandPathSegment(params: {
  prevBeat: number;
  prevPitch: number;
  curBeat: number;
  curPitch: number;
  stepSizeBeats: number;
  baseVelocity: number;
  startingSeqOrder: number;
  targetMap?: Map<number, FreehandStepSample>;
}): { samples: Map<number, FreehandStepSample>; nextSeqOrder: number } {
  const stepSize = Math.max(0.0625, params.stepSizeBeats);
  const map = params.targetMap ? new Map(params.targetMap) : new Map<number, FreehandStepSample>();
  let seq = params.startingSeqOrder;

  const startSlot = Math.max(0, Math.floor(Math.max(0, params.prevBeat) / stepSize));
  const endSlot = Math.max(0, Math.floor(Math.max(0, params.curBeat) / stepSize));
  const dir = endSlot >= startSlot ? 1 : -1;
  const slotSpan = Math.abs(endSlot - startSlot);
  const velocity = Math.max(1, Math.min(127, Math.round(params.baseVelocity)));

  if (slotSpan === 0) {
    const beat = Number((endSlot * stepSize).toFixed(4));
    map.set(endSlot, {
      stepIndex: endSlot,
      beat,
      pitch: params.curPitch,
      velocity,
      seqOrder: seq++,
    });
    return { samples: map, nextSeqOrder: seq };
  }

  for (let i = 0; i <= slotSpan; i++) {
    const slot = startSlot + i * dir;
    const t = i / slotSpan;
    const interpPitch = params.prevPitch + (params.curPitch - params.prevPitch) * t;
    const beat = Number((slot * stepSize).toFixed(4));
    map.set(slot, {
      stepIndex: slot,
      beat,
      pitch: interpPitch,
      velocity,
      seqOrder: seq++,
    });
  }

  return { samples: map, nextSeqOrder: seq };
}

/**
 * Generates a straight Shift-drag riser/fall ramp from stroke anchor to cursor.
 */
export function buildShiftRampSamples(params: {
  anchorBeat: number;
  anchorPitch: number;
  curBeat: number;
  curPitch: number;
  stepSizeBeats: number;
  baseVelocity: number;
}): Map<number, FreehandStepSample> {
  const result = sampleFreehandPathSegment({
    prevBeat: params.anchorBeat,
    prevPitch: params.anchorPitch,
    curBeat: params.curBeat,
    curPitch: params.curPitch,
    stepSizeBeats: params.stepSizeBeats,
    baseVelocity: params.baseVelocity,
    startingSeqOrder: 0,
  });
  return result.samples;
}

export interface CompileFreehandSketchParams {
  samples: Map<number, FreehandStepSample>;
  stepSizeBeats: number;
  pitchMode: SketchPitchMode;
  rootSemitone: number;
  scaleId: MusicalScaleId;
  articulation: SketchArticulation;
  strokeId: string;
  minPitch?: number;
  maxPitch?: number;
}

/**
 * Compiles painted Freehand Sketch step samples into clean, glitch-free MIDI notes:
 * - Resolves Scale Lock / Chromatic / Free microtonal pitch per step
 * - In Legato mode: merges consecutive steps at the same pitch into smooth sustained notes
 *   and bridges pitch transitions seamlessly with zero gap
 * - In Chopped (Staccato) mode: emits punchy separated rhythmic hits at every step
 */
export function compileFreehandSketchNotes(params: CompileFreehandSketchParams): MidiNote[] {
  const ordered = Array.from(params.samples.values()).sort((a, b) => a.stepIndex - b.stepIndex);
  if (ordered.length === 0) return [];

  const stepSize = Math.max(0.0625, params.stepSizeBeats);
  const minPitch = params.minPitch ?? 24;
  const maxPitch = params.maxPitch ?? 96;

  const resolvedSteps = ordered.map((s) => ({
    ...s,
    resolvedPitch: snapPitchToMusicalScale({
      rawPitch: s.pitch,
      pitchMode: params.pitchMode,
      rootSemitone: params.rootSemitone,
      scaleId: params.scaleId,
      minPitch,
      maxPitch,
    }),
  }));

  if (params.articulation === 'staccato') {
    const dur = Number(Math.max(0.06, Math.min(stepSize * 0.42, stepSize - 0.025)).toFixed(4));
    return resolvedSteps.map((s, idx) => ({
      id: `${params.strokeId}_${idx}`,
      pitch: s.resolvedPitch,
      startBeat: Number(s.beat.toFixed(4)),
      durationBeats: dur,
      velocity: s.velocity,
    }));
  }

  // Legato mode: merge adjacent step slots holding the exact same pitch, then connect cleanly into next note
  const mergedRuns: Array<{
    startBeat: number;
    endStepIndex: number;
    pitch: number;
    velocity: number;
  }> = [];

  for (const s of resolvedSteps) {
    const prev = mergedRuns[mergedRuns.length - 1];
    if (
      prev &&
      s.stepIndex === prev.endStepIndex + 1 &&
      Math.abs(prev.pitch - s.resolvedPitch) < 1e-4
    ) {
      prev.endStepIndex = s.stepIndex;
      prev.velocity = Math.max(prev.velocity, s.velocity);
    } else {
      mergedRuns.push({
        startBeat: s.beat,
        endStepIndex: s.stepIndex,
        pitch: s.resolvedPitch,
        velocity: s.velocity,
      });
    }
  }

  return mergedRuns.map((run, idx) => {
    const naturalEndBeat = (run.endStepIndex + 1) * stepSize;
    const nextRun = mergedRuns[idx + 1];
    const targetEnd = nextRun
      ? Math.min(nextRun.startBeat, Math.max(naturalEndBeat, nextRun.startBeat))
      : naturalEndBeat;
    const dur = Math.max(0.0625, targetEnd - run.startBeat);
    return {
      id: `${params.strokeId}_${idx}`,
      pitch: run.pitch,
      startBeat: Number(run.startBeat.toFixed(4)),
      durationBeats: Number(dur.toFixed(4)),
      velocity: run.velocity,
    };
  });
}

/**
 * Merges active stroke notes into pre-stroke notes cleanly:
 * - Replaces any earlier generated notes from this same stroke (`strokePrefix`)
 * - Removes overlapping pre-existing notes at the exact same beat + pitch slot
 */
export function mergeSketchStrokeNotes(
  preStrokeNotes: MidiNote[],
  generatedNotes: MidiNote[],
  strokePrefix: string
): MidiNote[] {
  const base = preStrokeNotes.filter((n) => {
    if (n.id.startsWith(strokePrefix)) return false;
    const collided = generatedNotes.some(
      (g) =>
        Math.abs(g.startBeat - n.startBeat) < 0.045 &&
        Math.abs(g.pitch - n.pitch) < 0.25
    );
    return !collided;
  });

  return [...base, ...generatedNotes].sort((a, b) => a.startBeat - b.startBeat);
}

/**
 * Segment-to-rectangle intersection test for Right-Click Swipe Erase.
 * Finds all notes whose [startBeat, startBeat + durationBeats] x [rowValue - tol, rowValue + tol]
 * box is crossed by the pointer segment (prev -> cur) so fast swipes never skip notes.
 */
export function findNotesHitByEraseSegment(params: {
  notes: MidiNote[];
  prevBeat: number;
  prevRowValue: number;
  curBeat: number;
  curRowValue: number;
  getNoteRowValue?: (note: MidiNote) => number;
  rowTolerance?: number;
}): string[] {
  const tol = params.rowTolerance ?? 0.55;
  const getRow = params.getNoteRowValue ?? ((n: MidiNote) => n.pitch);

  const hitIds: string[] = [];
  const steps = Math.max(
    1,
    Math.ceil(
      Math.max(
        Math.abs(params.curBeat - params.prevBeat) / 0.06,
        Math.abs(params.curRowValue - params.prevRowValue) / 0.25
      )
    )
  );

  for (const note of params.notes) {
    const rowVal = getRow(note);
    const nStart = note.startBeat;
    const nEnd = note.startBeat + Math.max(0.05, note.durationBeats);

    let hit = false;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const b = params.prevBeat + (params.curBeat - params.prevBeat) * t;
      const r = params.prevRowValue + (params.curRowValue - params.prevRowValue) * t;
      if (b >= nStart - 0.04 && b <= nEnd + 0.04 && Math.abs(r - rowVal) <= tol) {
        hit = true;
        break;
      }
    }
    if (hit) hitIds.push(note.id);
  }
  return hitIds;
}

/**
 * Builds a clean SVG path from recorded freehand pixel trail points.
 */
export function buildFreehandTrailSvgPath(
  points: ReadonlyArray<{ x: number; y: number }>
): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    const p = points[0];
    return `M ${p.x.toFixed(1)} ${p.y.toFixed(1)} L ${(p.x + 0.5).toFixed(1)} ${p.y.toFixed(1)}`;
  }
  return points
    .map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');
}

export interface ChromaticPitchRow {
  pitch: number;
  name: string;
  isBlack: boolean;
}

/**
 * Filters Piano Roll chromatic rows when Fold mode is active:
 * - Shows only pitch rows that contain at least one note in the current track/clip
 * - Keeps sensible octave-4 fallback rows (root & C4) when the track has 0 notes so the grid stays usable
 */
export function computeFoldedChromaticPitches<T extends ChromaticPitchRow>(params: {
  allPitches: ReadonlyArray<T>;
  notes: ReadonlyArray<{ pitch: number }>;
  foldEnabled: boolean;
  rootSemitone?: number;
}): T[] {
  if (!params.foldEnabled) {
    return [...params.allPitches];
  }
  const usedPitches = new Set<number>();
  for (const note of params.notes) {
    const rounded = Math.max(24, Math.min(96, Math.round(note.pitch)));
    usedPitches.add(rounded);
  }
  if (usedPitches.size === 0) {
    const root = ((Math.round(params.rootSemitone ?? 0) % 12) + 12) % 12;
    usedPitches.add(60); // C4
    usedPitches.add(60 + root); // Root in octave 4
  }
  const filtered = params.allPitches.filter((row) => usedPitches.has(row.pitch));
  return filtered.length > 0 ? filtered : params.allPitches.slice(0, 1);
}

/**
 * Constrains a pitch to the selected musical scale when Scale Lock is enabled,
 * or clamps to chromatic semitones when disabled.
 */
export function constrainPitchForPianoRoll(params: {
  rawPitch: number;
  scaleLockEnabled: boolean;
  rootSemitone: number;
  scaleId: MusicalScaleId;
  minPitch?: number;
  maxPitch?: number;
}): number {
  return snapPitchToMusicalScale({
    rawPitch: params.rawPitch,
    pitchMode: params.scaleLockEnabled ? 'scale' : 'chromatic',
    rootSemitone: params.rootSemitone,
    scaleId: params.scaleId,
    minPitch: params.minPitch,
    maxPitch: params.maxPitch,
  });
}

/**
 * Steps a pitch up or down by 1 scale degree (when Scale Lock is ON) or 1 semitone (when OFF),
 * or jumps an octave (12 semitones) when octaveJump is true.
 */
export function stepPitchInScale(params: {
  currentPitch: number;
  direction: 1 | -1;
  octaveJump?: boolean;
  scaleLockEnabled: boolean;
  rootSemitone: number;
  scaleId: MusicalScaleId;
  minPitch?: number;
  maxPitch?: number;
}): number {
  const minPitch = params.minPitch ?? 24;
  const maxPitch = params.maxPitch ?? 96;
  const base = Math.round(params.currentPitch);

  if (params.octaveJump) {
    const jumped = Math.max(minPitch, Math.min(maxPitch, base + params.direction * 12));
    return constrainPitchForPianoRoll({
      rawPitch: jumped,
      scaleLockEnabled: params.scaleLockEnabled,
      rootSemitone: params.rootSemitone,
      scaleId: params.scaleId,
      minPitch,
      maxPitch,
    });
  }

  if (!params.scaleLockEnabled) {
    return Math.max(minPitch, Math.min(maxPitch, base + params.direction));
  }

  for (let p = base + params.direction; p >= minPitch && p <= maxPitch; p += params.direction) {
    if (isPitchInMusicalScale(p, params.rootSemitone, params.scaleId)) {
      return p;
    }
  }
  return constrainPitchForPianoRoll({
    rawPitch: base,
    scaleLockEnabled: true,
    rootSemitone: params.rootSemitone,
    scaleId: params.scaleId,
    minPitch,
    maxPitch,
  });
}

