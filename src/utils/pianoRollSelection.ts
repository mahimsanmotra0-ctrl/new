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
    const noteTop = (rowIdx + microShiftRows) * safeRowH;
    const noteBottom = noteTop + safeRowH;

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

/**
 * Merges overlapping non-slide MIDI notes on the same pitch into a single unified span.
 * Preserves touching consecutive notes (startBeat === prevEnd) without merging unless they overlap.
 */
export function mergeOverlappingSamePitchNotes(
  notes: MidiNote[],
  preferredNoteId?: string
): MidiNote[] {
  if (notes.length <= 1) return notes;

  const OVERLAP_EPS = 1e-4;
  const slideNotes: MidiNote[] = [];
  const byPitch = new Map<string, MidiNote[]>();

  for (const n of notes) {
    if (n.isSlide) {
      slideNotes.push(n);
      continue;
    }
    const key =
      Math.abs(n.pitch - Math.round(n.pitch)) < 1e-4
        ? String(Math.round(n.pitch))
        : n.pitch.toFixed(3);
    const list = byPitch.get(key);
    if (list) list.push(n);
    else byPitch.set(key, [n]);
  }

  const mergedAll: MidiNote[] = [...slideNotes];

  for (const group of byPitch.values()) {
    if (group.length === 1) {
      mergedAll.push(group[0]);
      continue;
    }
    const sorted = [...group].sort((a, b) => a.startBeat - b.startBeat);
    let acc = sorted[0];

    for (let i = 1; i < sorted.length; i++) {
      const cur = sorted[i];
      const accEnd = acc.startBeat + Math.max(0.01, acc.durationBeats);
      const curEnd = cur.startBeat + Math.max(0.01, cur.durationBeats);

      if (cur.startBeat < accEnd - OVERLAP_EPS) {
        const keepCurMeta =
          preferredNoteId === cur.id ||
          (preferredNoteId !== acc.id && cur.durationBeats > acc.durationBeats);
        const base = keepCurMeta ? cur : acc;
        const startBeat = Number(Math.min(acc.startBeat, cur.startBeat).toFixed(4));
        const endBeat = Math.max(accEnd, curEnd);
        acc = {
          ...base,
          startBeat,
          durationBeats: Number(Math.max(0.01, endBeat - startBeat).toFixed(4)),
          velocity: Math.max(acc.velocity, cur.velocity),
        };
      } else {
        mergedAll.push(acc);
        acc = cur;
      }
    }
    mergedAll.push(acc);
  }

  return mergedAll.sort((a, b) => a.startBeat - b.startBeat || a.pitch - b.pitch);
}

export interface PianoRollNoteClipboard {
  notes: MidiNote[];
  minStartBeat: number;
  maxEndBeat: number;
  sourceTrackId: string;
}

function createUniqueMidiNoteId(prefix: string, idx: number): string {
  return `${prefix}_${Date.now().toString(36)}_${idx}_${Math.random().toString(36).slice(2, 6)}`;
}

function cloneMidiNoteMpe(mpe: MidiNote['mpe']): MidiNote['mpe'] {
  if (!mpe) return undefined;
  return {
    ...(mpe.snapSemitones !== undefined ? { snapSemitones: mpe.snapSemitones } : {}),
    ...(mpe.pitchGlidePoints ? { pitchGlidePoints: mpe.pitchGlidePoints.map((pt) => ({ ...pt })) } : {}),
    ...(mpe.slidePoints ? { slidePoints: mpe.slidePoints.map((pt) => ({ ...pt })) } : {}),
    ...(mpe.pressurePoints ? { pressurePoints: mpe.pressurePoints.map((pt) => ({ ...pt })) } : {}),
  };
}

/**
 * Duplicates the selected MIDI notes immediately after their bounding span (`maxEndBeat - minStartBeat`).
 * Returns the updated notes list and the IDs of the newly created duplicate notes.
 */
export function duplicateSelectedNotes(
  notes: MidiNote[],
  selectedIds: ReadonlySet<string>,
  fallbackStepBeats = 0.25
): {
  nextNotes: MidiNote[];
  duplicatedIds: string[];
  minStartBeat: number;
  maxEndBeat: number;
} {
  if (selectedIds.size === 0 || notes.length === 0) {
    return { nextNotes: notes, duplicatedIds: [], minStartBeat: 0, maxEndBeat: 0 };
  }

  const selected = notes.filter((n) => selectedIds.has(n.id));
  if (selected.length === 0) {
    return { nextNotes: notes, duplicatedIds: [], minStartBeat: 0, maxEndBeat: 0 };
  }

  const minStartBeat = selected.reduce((min, n) => Math.min(min, n.startBeat), Infinity);
  const maxEndBeat = selected.reduce(
    (max, n) => Math.max(max, n.startBeat + Math.max(0.05, n.durationBeats)),
    -Infinity
  );
  const spanBeats = Math.max(
    fallbackStepBeats,
    Number((maxEndBeat - minStartBeat).toFixed(4))
  );

  const duplicatedIds: string[] = [];
  const clones: MidiNote[] = selected.map((note, idx) => {
    const newId = createUniqueMidiNoteId('n_dup', idx);
    duplicatedIds.push(newId);
    const clonedMpe = cloneMidiNoteMpe(note.mpe);
    return {
      ...note,
      id: newId,
      startBeat: Number((note.startBeat + spanBeats).toFixed(4)),
      ...(clonedMpe ? { mpe: clonedMpe } : {}),
    };
  });

  const nextNotes = [...notes, ...clones].sort(
    (a, b) => a.startBeat - b.startBeat || a.pitch - b.pitch
  );

  return {
    nextNotes,
    duplicatedIds,
    minStartBeat: Number((minStartBeat + spanBeats).toFixed(4)),
    maxEndBeat: Number((maxEndBeat + spanBeats).toFixed(4)),
  };
}

/**
 * Copies selected Piano Roll notes into an isolated Piano Roll clipboard payload
 * (never shared with Timeline clip clipboard).
 */
export function copyNotesToPianoRollClipboard(
  notes: MidiNote[],
  selectedIds: ReadonlySet<string>,
  sourceTrackId: string
): PianoRollNoteClipboard | null {
  if (selectedIds.size === 0 || notes.length === 0) return null;
  const selected = notes
    .filter((n) => selectedIds.has(n.id))
    .sort((a, b) => a.startBeat - b.startBeat || a.pitch - b.pitch);
  if (selected.length === 0) return null;

  const minStartBeat = selected.reduce((min, n) => Math.min(min, n.startBeat), Infinity);
  const maxEndBeat = selected.reduce(
    (max, n) => Math.max(max, n.startBeat + Math.max(0.05, n.durationBeats)),
    -Infinity
  );

  return {
    notes: selected.map((n) => {
      const clonedMpe = cloneMidiNoteMpe(n.mpe);
      return {
        ...n,
        ...(clonedMpe ? { mpe: clonedMpe } : {}),
      };
    }),
    minStartBeat,
    maxEndBeat,
    sourceTrackId,
  };
}

/**
 * Pastes copied Piano Roll notes ONLY into a Piano Roll track.
 * If pasting back onto the same track with the playhead still parked at the original selection start,
 * automatically steps past identical overlapping copies so repeated Ctrl+V works cleanly.
 */
export function pastePianoRollClipboard(params: {
  existingNotes: MidiNote[];
  clipboard: PianoRollNoteClipboard;
  targetTrackId: string;
  playheadBeat: number;
  fallbackStepBeats?: number;
}): {
  nextNotes: MidiNote[];
  pastedIds: string[];
  pastedStartBeat: number;
  pastedEndBeat: number;
} {
  const {
    existingNotes,
    clipboard,
    targetTrackId,
    playheadBeat,
    fallbackStepBeats = 0.25,
  } = params;

  if (!clipboard || clipboard.notes.length === 0) {
    return {
      nextNotes: existingNotes,
      pastedIds: [],
      pastedStartBeat: Math.max(0, playheadBeat),
      pastedEndBeat: Math.max(0, playheadBeat),
    };
  }

  const spanBeats = Math.max(
    fallbackStepBeats,
    Number((clipboard.maxEndBeat - clipboard.minStartBeat).toFixed(4))
  );

  let anchorBeat = Math.max(0, Number(playheadBeat.toFixed(4)));

  // Avoid silent invisible stacking when copying & immediately pasting on the same track at the same beat
  const hasIdenticalNotesAtBeat = (candidateAnchor: number): boolean =>
    clipboard.notes.every((src) => {
      const targetStart = Number((candidateAnchor + (src.startBeat - clipboard.minStartBeat)).toFixed(4));
      return existingNotes.some(
        (ex) =>
          Math.abs(ex.pitch - src.pitch) < 1e-4 &&
          Math.abs(ex.startBeat - targetStart) < 0.015
      );
    });

  if (
    targetTrackId === clipboard.sourceTrackId &&
    Math.abs(anchorBeat - clipboard.minStartBeat) < 0.02
  ) {
    let guard = 0;
    while (hasIdenticalNotesAtBeat(anchorBeat) && guard < 128) {
      anchorBeat = Number((anchorBeat + spanBeats).toFixed(4));
      guard += 1;
    }
  }

  const pastedIds: string[] = [];
  const clones: MidiNote[] = clipboard.notes.map((src, idx) => {
    const newId = createUniqueMidiNoteId('n_pst', idx);
    pastedIds.push(newId);
    const offset = src.startBeat - clipboard.minStartBeat;
    const clonedMpe = cloneMidiNoteMpe(src.mpe);
    return {
      ...src,
      id: newId,
      startBeat: Number(Math.max(0, anchorBeat + offset).toFixed(4)),
      ...(clonedMpe ? { mpe: clonedMpe } : {}),
    };
  });

  const nextNotes = [...existingNotes, ...clones].sort(
    (a, b) => a.startBeat - b.startBeat || a.pitch - b.pitch
  );

  return {
    nextNotes,
    pastedIds,
    pastedStartBeat: anchorBeat,
    pastedEndBeat: Number((anchorBeat + spanBeats).toFixed(4)),
  };
}

/**
 * Computes viewport-relative coordinates so the Piano Roll Selection Pill floats
 * directly above (or below if near the top ruler) the active selected note(s) bounding box,
 * staying clamped inside the visible note canvas area.
 */
export function computePianoRollSelectionPillPosition(params: {
  selectedNotes: ReadonlyArray<Pick<MidiNote, 'pitch' | 'startBeat' | 'durationBeats'>>;
  rowPitches: ReadonlyArray<number>;
  stepPixelWidth: number;
  rowHeight: number;
  scrollLeftPx: number;
  scrollTopPx: number;
  viewportWidthPx: number;
  viewportHeightPx: number;
  keysGutterPx?: number;
  rulerHeightPx?: number;
  pillWidthPx?: number;
  pillHeightPx?: number;
}): { leftPx: number; topPx: number; placement: 'above' | 'below' } | null {
  const {
    selectedNotes,
    rowPitches,
    stepPixelWidth,
    rowHeight,
    scrollLeftPx,
    scrollTopPx,
    viewportWidthPx,
    viewportHeightPx,
    keysGutterPx = 64,
    rulerHeightPx = 20,
    pillWidthPx = 290,
    pillHeightPx = 30,
  } = params;

  if (!selectedNotes || selectedNotes.length === 0 || rowPitches.length === 0) {
    return null;
  }

  const pxPerBeat = Math.max(4, stepPixelWidth * 4);
  const safeRowH = Math.max(8, rowHeight);

  const rowIndexByPitch = new Map<number, number>();
  rowPitches.forEach((p, idx) => rowIndexByPitch.set(p, idx));

  let minStartBeat = Infinity;
  let maxEndBeat = -Infinity;
  let minRowIdx = Infinity;
  let maxRowIdx = -Infinity;

  for (const n of selectedNotes) {
    minStartBeat = Math.min(minStartBeat, n.startBeat);
    maxEndBeat = Math.max(maxEndBeat, n.startBeat + Math.max(0.05, n.durationBeats));
    const rounded = Math.round(n.pitch);
    const idx = rowIndexByPitch.get(rounded);
    if (idx !== undefined) {
      minRowIdx = Math.min(minRowIdx, idx);
      maxRowIdx = Math.max(maxRowIdx, idx);
    }
  }

  if (!Number.isFinite(minStartBeat)) return null;
  if (!Number.isFinite(minRowIdx)) {
    minRowIdx = Math.floor(rowPitches.length / 2);
    maxRowIdx = minRowIdx;
  }

  // Note bounding box inside the scroll container viewport coordinates
  const selLeftView = keysGutterPx + minStartBeat * pxPerBeat - scrollLeftPx;
  const selRightView = keysGutterPx + maxEndBeat * pxPerBeat - scrollLeftPx;
  const selCenterX = (selLeftView + selRightView) * 0.5;

  const selTopView = rulerHeightPx + minRowIdx * safeRowH - scrollTopPx;
  const selBottomView = rulerHeightPx + (maxRowIdx + 1) * safeRowH - scrollTopPx;

  const halfPill = pillWidthPx * 0.5;
  const minCenterX = keysGutterPx + 8 + halfPill;
  const maxCenterX = Math.max(minCenterX, viewportWidthPx - 8 - halfPill);
  const clampedCenterX = Math.max(minCenterX, Math.min(maxCenterX, selCenterX));

  const margin = 8;
  const preferredAboveTop = selTopView - pillHeightPx - margin;
  const minTop = rulerHeightPx + 4;
  const maxTop = Math.max(minTop, viewportHeightPx - pillHeightPx - 8);

  if (preferredAboveTop >= minTop) {
    return {
      leftPx: Math.round(clampedCenterX - halfPill),
      topPx: Math.round(Math.min(maxTop, preferredAboveTop)),
      placement: 'above',
    };
  }

  const belowTop = Math.max(minTop, Math.min(maxTop, selBottomView + margin));
  return {
    leftPx: Math.round(clampedCenterX - halfPill),
    topPx: Math.round(belowTop),
    placement: 'below',
  };
}



