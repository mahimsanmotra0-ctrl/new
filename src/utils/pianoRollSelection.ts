import { MidiNote } from '../types/daw';
import { constrainPitchForPianoRoll, MusicalScaleId } from './pianoRollFreehandSketch';

export interface MarqueeBoundsPx {
  x1: number; // grid-local x (excluding left 64px piano key column)
  y1: number; // rows-container-local y
  x2: number;
  y2: number;
}

export function computeMarqueeSelectedNoteIds(params: {
  notes: MidiNote[];
  bounds: MarqueeBoundsPx;
  stepPixelWidth: number;
  rowHeight: number;
  rowPitches: number[];
  shiftKey?: boolean;
  initialSelectedIds?: Iterable<string>;
}): Set<string> {
  const {
    notes,
    bounds,
    stepPixelWidth,
    rowHeight,
    rowPitches,
    shiftKey = false,
    initialSelectedIds = [],
  } = params;

  const pxPerBeat = Math.max(1, stepPixelWidth * 4);
  const safeRowH = Math.max(1, rowHeight);

  const minX = Math.max(0, Math.min(bounds.x1, bounds.x2));
  const maxX = Math.max(0, Math.max(bounds.x1, bounds.x2));
  const minY = Math.max(0, Math.min(bounds.y1, bounds.y2));
  const maxY = Math.max(0, Math.max(bounds.y1, bounds.y2));

  const beatMin = minX / pxPerBeat;
  const beatMax = maxX / pxPerBeat;

  const rowIndexByPitch = new Map<number, number>();
  rowPitches.forEach((p, idx) => rowIndexByPitch.set(p, idx));

  const hitIds = new Set<string>();
  for (const note of notes) {
    const noteEnd = note.startBeat + Math.max(0.01, note.durationBeats);
    if (noteEnd <= beatMin || note.startBeat >= beatMax) continue;

    const roundedPitch = Math.round(note.pitch);
    const rowIdx = rowIndexByPitch.get(roundedPitch);
    if (rowIdx === undefined) continue;

    const microShiftRows = roundedPitch - note.pitch;
    const noteTop = (rowIdx + microShiftRows) * safeRowH + 1;
    const noteBottom = noteTop + Math.max(2, safeRowH - 2);

    if (noteBottom > minY && noteTop < maxY) {
      hitIds.add(note.id);
    }
  }

  if (!shiftKey) {
    return hitIds;
  }

  const combined = new Set<string>(initialSelectedIds);
  hitIds.forEach((id) => combined.add(id));
  return combined;
}

export function resolveNotesToDeleteOnRightClick(
  clickedNoteId: string,
  selectedNoteIds: ReadonlySet<string>
): string[] {
  if (selectedNoteIds.has(clickedNoteId) && selectedNoteIds.size > 0) {
    return Array.from(selectedNoteIds);
  }
  return [clickedNoteId];
}

export function filterOutNoteIds(notes: MidiNote[], idsToDelete: Iterable<string>): MidiNote[] {
  const removeSet = idsToDelete instanceof Set ? idsToDelete : new Set(idsToDelete);
  if (removeSet.size === 0) return notes;
  return notes.filter((n) => !removeSet.has(n.id));
}

export interface BatchNoteSnapshot {
  id: string;
  startBeat: number;
  pitch: number;
}

export function moveSelectedNotesBatch(params: {
  notes: MidiNote[];
  initialNotes: BatchNoteSnapshot[];
  deltaBeats: number;
  pitchDeltaRows: number;
  isDrumLanes: boolean;
  drumLanePitches: number[];
  isFoldEnabled: boolean;
  displayedPitches: number[];
  isScaleLockEnabled: boolean;
  rootSemitone: number;
  scaleId: MusicalScaleId;
}): MidiNote[] {
  const {
    notes,
    initialNotes,
    deltaBeats,
    pitchDeltaRows,
    isDrumLanes,
    drumLanePitches,
    isFoldEnabled,
    displayedPitches,
    isScaleLockEnabled,
    rootSemitone,
    scaleId,
  } = params;

  if (initialNotes.length === 0) return notes;

  // Clamp backward beat movement so no selected note goes before beat 0
  const minInitialBeat = initialNotes.reduce((m, n) => Math.min(m, n.startBeat), Infinity);
  const clampedDeltaBeats = Math.max(-minInitialBeat, deltaBeats);

  const initById = new Map<string, BatchNoteSnapshot>();
  initialNotes.forEach((n) => initById.set(n.id, n));

  return notes.map((note) => {
    const snap = initById.get(note.id);
    if (!snap) return note;

    const nextStartBeat = Number(Math.max(0, snap.startBeat + clampedDeltaBeats).toFixed(4));
    let nextPitch = snap.pitch;

    if (pitchDeltaRows !== 0) {
      if (isDrumLanes && drumLanePitches.length > 0) {
        const curIdx = drumLanePitches.indexOf(snap.pitch);
        if (curIdx !== -1) {
          const targetIdx = Math.max(0, Math.min(drumLanePitches.length - 1, curIdx - pitchDeltaRows));
          nextPitch = drumLanePitches[targetIdx];
        }
      } else if (isFoldEnabled && displayedPitches.length > 0) {
        const curIdx = displayedPitches.indexOf(Math.round(snap.pitch));
        if (curIdx !== -1) {
          const targetIdx = Math.max(0, Math.min(displayedPitches.length - 1, curIdx - pitchDeltaRows));
          nextPitch = displayedPitches[targetIdx];
        }
      } else {
        const rawTarget = Math.max(24, Math.min(96, snap.pitch + pitchDeltaRows));
        nextPitch = constrainPitchForPianoRoll({
          rawPitch: rawTarget,
          scaleLockEnabled: isScaleLockEnabled,
          rootSemitone,
          scaleId,
        });
      }
    }

    return {
      ...note,
      startBeat: nextStartBeat,
      pitch: nextPitch,
    };
  });
}
