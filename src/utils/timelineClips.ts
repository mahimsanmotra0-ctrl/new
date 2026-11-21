import { AudioClipData, GridDivision, MidiClipData, MidiNote, Track } from '../types/daw';

const EPS = 1e-4;
const MIN_CLIP_SLIVER = 0.05;

export function getGridStepBeats(division: GridDivision, pixelsPerBar: number = 84): number {
  switch (division) {
    case '1bar':
      return 4;
    case '1/2':
      return 2;
    case '1/4':
      return 1;
    case '1/8':
      return 0.5;
    case '1/16':
      return 0.25;
    case '1/32':
      return 0.125;
    case 'adaptive':
    default:
      if (pixelsPerBar < 52) return 4;
      if (pixelsPerBar < 84) return 1;
      if (pixelsPerBar < 150) return 0.5;
      if (pixelsPerBar < 340) return 0.25;
      if (pixelsPerBar < 760) return 0.125;
      if (pixelsPerBar < 1800) return 0.0625;
      if (pixelsPerBar < 4000) return 0.03125;
      if (pixelsPerBar < 12000) return 0.015625;
      if (pixelsPerBar < 40000) return 0.0078125;
      if (pixelsPerBar < 140000) return 0.00390625;
      if (pixelsPerBar < 500000) return 0.0009765625;
      return 0.000244140625;
  }
}

export function getAdaptiveGridLabel(stepBeats: number): string {
  if (stepBeats >= 4) return '1B';
  if (stepBeats >= 2) return '1/2';
  if (stepBeats >= 1) return '1/4';
  if (stepBeats >= 0.5) return '1/8';
  if (stepBeats >= 0.25) return '1/16';
  if (stepBeats >= 0.125) return '1/32';
  if (stepBeats >= 0.0625) return '1/64';
  if (stepBeats >= 0.03125) return '1/128';
  if (stepBeats >= 0.015625) return '1/256';
  if (stepBeats >= 0.0078125) return '1/512';
  if (stepBeats >= 0.003) return '1/1k';
  if (stepBeats >= 0.0009) return '1/4k';
  return '1/16k';
}

export interface GridLineMarker {
  beat: number;
  kind: 'majorBar' | 'bar' | 'beat' | 'sub';
}

/**
 * Computes exact timeline-aligned bar, beat, and subdivision grid lines within [startBeat, endBeat]
 * while automatically keeping line count bounded even at extreme sample-level zoom.
 */
export function getVisibleGridLines(
  startBeat: number,
  endBeat: number,
  stepBeats: number,
  pixelsPerBeat: number,
  options?: { excludeStart?: boolean; excludeEnd?: boolean; maxLines?: number }
): GridLineMarker[] {
  const safeStart = Math.max(0, startBeat);
  const safeEnd = Math.max(safeStart, endBeat);
  const span = safeEnd - safeStart;
  if (span <= 1e-6 || pixelsPerBeat <= 0) return [];

  const maxLines = options?.maxLines ?? 450;
  let effectiveStep = Math.max(0.000244140625, stepBeats || 0.25);

  while (
    effectiveStep < 16 &&
    (span / effectiveStep > maxLines || effectiveStep * pixelsPerBeat < 3)
  ) {
    effectiveStep *= 2;
  }

  const lines: GridLineMarker[] = [];
  const startEps = options?.excludeStart ? 1e-5 : -1e-6;
  const endEps = options?.excludeEnd ? -1e-5 : 1e-6;

  const firstIdx = Math.ceil((safeStart + startEps) / effectiveStep);
  const lastIdx = Math.floor((safeEnd + endEps) / effectiveStep);

  for (let idx = firstIdx; idx <= lastIdx; idx++) {
    const beat = Number((idx * effectiveStep).toFixed(6));
    if (beat < 0) continue;
    const isBar = Math.abs(beat / 4 - Math.round(beat / 4)) < 1e-5;
    let kind: GridLineMarker['kind'] = 'sub';
    if (isBar) {
      const barBoundary = Math.round(beat / 4);
      kind = barBoundary % 4 === 0 ? 'majorBar' : 'bar';
    } else if (Math.abs(beat - Math.round(beat)) < 1e-5) {
      kind = 'beat';
    }
    lines.push({ beat, kind });
  }

  return lines;
}

export interface TimelineGridBackgroundParams {
  pixelsPerBar: number;
  gridStepBeats: number;
  majorBarColor: string;
  barColor: string;
  beatColor: string;
  subColor: string;
  phaseOffsetPx?: number;
}

export interface TimelineGridBackgroundStyle {
  backgroundImage: string;
  backgroundSize: string;
  backgroundPositionX: string;
  effectiveStepBeats: number;
}

/**
 * Builds a single-element layered CSS repeating-linear-gradient grid for the Arrangement
 * Timeline and Clips so zooming from 40px/bar to 4.19M px/bar runs with zero DOM churn.
 */
export function buildTimelineGridBackground(
  params: TimelineGridBackgroundParams
): TimelineGridBackgroundStyle {
  const {
    pixelsPerBar,
    gridStepBeats,
    majorBarColor,
    barColor,
    beatColor,
    subColor,
    phaseOffsetPx = 0,
  } = params;

  const safeBarPx = Math.max(8, pixelsPerBar);
  const pxPerBeat = safeBarPx / 4;
  const pxPerMajorBar = safeBarPx * 4;

  let effectiveStep = Math.max(0.000244140625, gridStepBeats || 0.25);
  while (effectiveStep < 16 && effectiveStep * pxPerBeat < 4) {
    effectiveStep *= 2;
  }
  const pxPerSub = effectiveStep * pxPerBeat;

  const layers: string[] = [];
  const sizes: string[] = [];

  // 1. Major 4-bar boundary (2px crisp line)
  layers.push(
    `repeating-linear-gradient(to right, ${majorBarColor} 0, ${majorBarColor} 2px, transparent 2px, transparent ${pxPerMajorBar}px)`
  );
  sizes.push(`${pxPerMajorBar}px 100%`);

  // 2. Bar boundary (1px)
  layers.push(
    `repeating-linear-gradient(to right, ${barColor} 0, ${barColor} 1px, transparent 1px, transparent ${safeBarPx}px)`
  );
  sizes.push(`${safeBarPx}px 100%`);

  // 3. Beat boundary (1px when spaced >= 6px)
  if (pxPerBeat >= 6) {
    layers.push(
      `repeating-linear-gradient(to right, ${beatColor} 0, ${beatColor} 1px, transparent 1px, transparent ${pxPerBeat}px)`
    );
    sizes.push(`${pxPerBeat}px 100%`);
  }

  // 4. Subdivision line (1px when distinct from beat and bar and spaced >= 4px)
  if (pxPerSub >= 4 && Math.abs(pxPerSub - pxPerBeat) > 0.5 && Math.abs(pxPerSub - safeBarPx) > 0.5) {
    layers.push(
      `repeating-linear-gradient(to right, ${subColor} 0, ${subColor} 1px, transparent 1px, transparent ${pxPerSub}px)`
    );
    sizes.push(`${pxPerSub}px 100%`);
  }

  const normalizedOffset = Math.abs(phaseOffsetPx) < 0.001 ? 0 : -phaseOffsetPx;

  return {
    backgroundImage: layers.join(', '),
    backgroundSize: sizes.join(', '),
    backgroundPositionX: `${normalizedOffset}px`,
    effectiveStepBeats: effectiveStep,
  };
}

export function getGridSubdivisionsPerBar(division: GridDivision, pixelsPerBar: number = 84): number {
  const stepBeats = getGridStepBeats(division, pixelsPerBar);
  return Math.max(1, Math.round(4 / stepBeats));
}

export function snapBeatToGrid(beat: number, stepBeats: number): number {
  if (stepBeats <= 0) return Math.max(0, beat);
  return Math.max(0, Math.round(beat / stepBeats) * stepBeats);
}

/**
 * Quantizes MIDI notes cleanly onto the specified beat grid division while preserving
 * duration (minimum 0.0625 beats) and clamping starts >= 0.
 */
export function quantizeMidiNotes(
  notes: MidiNote[],
  gridStepBeats: number,
  targetNoteIds?: string[] | Set<string>
): MidiNote[] {
  if (!Array.isArray(notes) || notes.length === 0 || gridStepBeats <= 0) {
    return notes;
  }
  const filterSet =
    targetNoteIds instanceof Set
      ? targetNoteIds
      : Array.isArray(targetNoteIds)
      ? new Set(targetNoteIds)
      : null;

  return notes.map((note) => {
    if (filterSet && !filterSet.has(note.id)) return note;
    const snappedStart = Math.max(
      0,
      Number((Math.round(note.startBeat / gridStepBeats) * gridStepBeats).toFixed(6))
    );
    return {
      ...note,
      startBeat: snappedStart,
      durationBeats: Math.max(0.0625, note.durationBeats),
    };
  });
}

export function getTrackAudioClips(track: Track): AudioClipData[] {
  if (Array.isArray(track.audioClips)) {
    return track.audioClips;
  }
  if (track.audioClip) {
    return [track.audioClip];
  }
  return [];
}

export function getTrackMidiClips(track: Track): MidiClipData[] {
  if (Array.isArray(track.midiClips)) {
    return track.midiClips;
  }
  if (track.type === 'midi' || (track.notes && track.notes.length > 0)) {
    const start = track.clipStartBeat ?? 0;
    const maxNoteEnd =
      track.notes && track.notes.length > 0
        ? Math.max(...track.notes.map((n) => n.startBeat + n.durationBeats))
        : 0;
    const dur = Math.max(track.clipDurationBeats ?? 16, maxNoteEnd - start);
    return [
      {
        id: `mclip_${track.id}`,
        name: track.name,
        startBeat: start,
        durationBeats: Math.max(1, dur),
        color: track.color,
      },
    ];
  }
  return [];
}

export function buildAudioClipUpdates(clips: AudioClipData[]): Partial<Track> {
  return {
    audioClips: clips,
    audioClip: clips[0],
  };
}

export function slicePeaksRange(peaks: number[] | undefined, normStart: number, normEnd: number): number[] {
  if (!peaks || peaks.length === 0) return [];
  const startIdx = Math.max(0, Math.floor(normStart * peaks.length));
  const endIdx = Math.min(peaks.length, Math.ceil(normEnd * peaks.length));
  if (endIdx <= startIdx) {
    const idx = Math.min(peaks.length - 1, Math.max(0, startIdx));
    return [peaks[idx], peaks[idx], peaks[idx], peaks[idx]];
  }
  const sliced = peaks.slice(startIdx, endIdx);
  if (sliced.length >= 4) return sliced;
  // Upsample short slice slightly for clean visual rendering
  const out: number[] = [];
  for (let i = 0; i < 8; i++) {
    const pos = (i / 7) * (sliced.length - 1);
    const lo = Math.floor(pos);
    const hi = Math.min(sliced.length - 1, Math.ceil(pos));
    const frac = pos - lo;
    out.push(sliced[lo] * (1 - frac) + sliced[hi] * frac);
  }
  return out;
}

export interface AudioSliceResult {
  leftRemainder?: AudioClipData;
  extracted: AudioClipData;
  rightRemainder?: AudioClipData;
}

export function sliceAudioClipRange(
  clip: AudioClipData,
  rawSelStart: number,
  rawSelEnd: number,
  newClipId: string = `clip_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
): AudioSliceResult | null {
  const clipStart = clip.startBeat;
  const clipDur = Math.max(0.125, clip.durationBeats);
  const clipEnd = clipStart + clipDur;

  const selStart = Math.max(clipStart, Math.min(rawSelStart, rawSelEnd));
  const selEnd = Math.min(clipEnd, Math.max(rawSelStart, rawSelEnd));
  if (selEnd - selStart < 0.05) return null;

  const baseTrimStart = clip.trimStart ?? 0;
  const baseTrimEnd = clip.trimEnd ?? 1;
  const trimSpan = Math.max(0.001, baseTrimEnd - baseTrimStart);

  const fracStart = (selStart - clipStart) / clipDur;
  const fracEnd = (selEnd - clipStart) / clipDur;

  const extTrimStart = baseTrimStart + fracStart * trimSpan;
  const extTrimEnd = baseTrimStart + fracEnd * trimSpan;

  const extracted: AudioClipData = {
    ...clip,
    id: newClipId,
    startBeat: selStart,
    durationBeats: selEnd - selStart,
    trimStart: extTrimStart,
    trimEnd: extTrimEnd,
    peaks: slicePeaksRange(clip.peaks, fracStart, fracEnd),
  };

  let leftRemainder: AudioClipData | undefined;
  if (selStart - clipStart > MIN_CLIP_SLIVER) {
    leftRemainder = {
      ...clip,
      id: `${clip.id}_L_${Math.random().toString(36).slice(2, 5)}`,
      startBeat: clipStart,
      durationBeats: selStart - clipStart,
      trimStart: baseTrimStart,
      trimEnd: extTrimStart,
      peaks: slicePeaksRange(clip.peaks, 0, fracStart),
    };
  }

  let rightRemainder: AudioClipData | undefined;
  if (clipEnd - selEnd > MIN_CLIP_SLIVER) {
    rightRemainder = {
      ...clip,
      id: `${clip.id}_R_${Math.random().toString(36).slice(2, 5)}`,
      startBeat: selEnd,
      durationBeats: clipEnd - selEnd,
      trimStart: extTrimEnd,
      trimEnd: baseTrimEnd,
      peaks: slicePeaksRange(clip.peaks, fracEnd, 1),
    };
  }

  return { leftRemainder, extracted, rightRemainder };
}

export interface MidiSliceResult {
  leftClip?: MidiClipData;
  extractedClip: MidiClipData;
  rightClip?: MidiClipData;
  extractedNotes: MidiNote[];
  remainingNotes: MidiNote[];
}

export function sliceMidiClipAndNotes(
  clip: MidiClipData,
  allNotes: MidiNote[],
  rawSelStart: number,
  rawSelEnd: number,
  newClipId: string = `mclip_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
): MidiSliceResult | null {
  const clipStart = clip.startBeat;
  const clipDur = Math.max(0.125, clip.durationBeats);
  const clipEnd = clipStart + clipDur;

  const selStart = Math.max(clipStart, Math.min(rawSelStart, rawSelEnd));
  const selEnd = Math.min(clipEnd, Math.max(rawSelStart, rawSelEnd));
  if (selEnd - selStart < 0.05) return null;

  const leftClip: MidiClipData | undefined =
    selStart - clipStart > MIN_CLIP_SLIVER
      ? {
          ...clip,
          id: `${clip.id}_L_${Math.random().toString(36).slice(2, 5)}`,
          startBeat: clipStart,
          durationBeats: selStart - clipStart,
        }
      : undefined;

  const extractedClip: MidiClipData = {
    ...clip,
    id: newClipId,
    startBeat: selStart,
    durationBeats: selEnd - selStart,
  };

  const rightClip: MidiClipData | undefined =
    clipEnd - selEnd > MIN_CLIP_SLIVER
      ? {
          ...clip,
          id: `${clip.id}_R_${Math.random().toString(36).slice(2, 5)}`,
          startBeat: selEnd,
          durationBeats: clipEnd - selEnd,
        }
      : undefined;

  const extractedNotes: MidiNote[] = [];
  const remainingNotes: MidiNote[] = [];

  for (const n of allNotes) {
    const nStart = n.startBeat;
    const nEnd = n.startBeat + n.durationBeats;

    // Completely outside this clip or outside [selStart, selEnd]
    if (nEnd <= selStart + EPS || nStart >= selEnd - EPS) {
      remainingNotes.push(n);
      continue;
    }

    // Before selStart part (if note started before selStart)
    if (nStart < selStart - EPS) {
      remainingNotes.push({
        ...n,
        id: `${n.id}_L`,
        durationBeats: Math.max(0.0625, selStart - nStart),
      });
    }

    // Inside [selStart, selEnd] part
    const innerStart = Math.max(nStart, selStart);
    const innerEnd = Math.min(nEnd, selEnd);
    if (innerEnd - innerStart > EPS) {
      extractedNotes.push({
        ...n,
        id: `${n.id}_ext_${Math.random().toString(36).slice(2, 5)}`,
        startBeat: innerStart,
        durationBeats: Math.max(0.0625, innerEnd - innerStart),
      });
    }

    // After selEnd part (if note extended past selEnd)
    if (nEnd > selEnd + EPS) {
      remainingNotes.push({
        ...n,
        id: `${n.id}_R`,
        startBeat: selEnd,
        durationBeats: Math.max(0.0625, nEnd - selEnd),
      });
    }
  }

  return {
    leftClip,
    extractedClip,
    rightClip,
    extractedNotes,
    remainingNotes,
  };
}

export function getNotesInClip(notes: MidiNote[], clip: MidiClipData): MidiNote[] {
  const clipStart = clip.startBeat;
  const clipEnd = clip.startBeat + clip.durationBeats;
  return notes.filter((n) => n.startBeat >= clipStart - EPS && n.startBeat < clipEnd - EPS);
}

export function moveMidiClipWithNotes(
  clip: MidiClipData,
  sourceNotes: MidiNote[],
  targetStartBeat: number
): {
  updatedClip: MidiClipData;
  movedNotes: MidiNote[];
  remainingNotes: MidiNote[];
} {
  const safeTargetStart = Math.max(0, targetStartBeat);
  const delta = safeTargetStart - clip.startBeat;
  const clipStart = clip.startBeat;
  const clipEnd = clip.startBeat + clip.durationBeats;

  const movedNotes: MidiNote[] = [];
  const remainingNotes: MidiNote[] = [];

  for (const n of sourceNotes) {
    if (n.startBeat >= clipStart - EPS && n.startBeat < clipEnd - EPS) {
      movedNotes.push({
        ...n,
        startBeat: Math.max(0, n.startBeat + delta),
      });
    } else {
      remainingNotes.push(n);
    }
  }

  return {
    updatedClip: {
      ...clip,
      startBeat: safeTargetStart,
    },
    movedNotes,
    remainingNotes,
  };
}

export function clampVelocity(vel: number): number {
  if (!Number.isFinite(vel)) return 100;
  return Math.max(1, Math.min(127, Math.round(vel)));
}

/**
 * Splits/trims any existing audio clips overlapped by [incoming.startBeat, incoming.startBeat + incoming.durationBeats)
 * so clips on the same lane NEVER overlap after slicing, moving, dropping, or pasting.
 */
export function resolveNonOverlappingAudioClips(
  existingClips: AudioClipData[],
  incoming: AudioClipData
): AudioClipData[] {
  const inStart = Math.max(0, incoming.startBeat);
  const inDur = Math.max(0.05, incoming.durationBeats);
  const inEnd = inStart + inDur;
  const normalizedIncoming: AudioClipData = {
    ...incoming,
    startBeat: inStart,
    durationBeats: inDur,
  };

  const next: AudioClipData[] = [];

  for (const clip of existingClips) {
    if (clip.id === incoming.id) continue;
    const cStart = clip.startBeat;
    const cDur = Math.max(0.05, clip.durationBeats);
    const cEnd = cStart + cDur;

    // No overlap
    if (cEnd <= inStart + EPS || cStart >= inEnd - EPS) {
      next.push(clip);
      continue;
    }

    const baseTrimStart = clip.trimStart ?? 0;
    const baseTrimEnd = clip.trimEnd ?? 1;
    const trimSpan = Math.max(0.001, baseTrimEnd - baseTrimStart);

    // Keep left remnant [cStart .. inStart]
    if (inStart - cStart > 0.05) {
      const fracEnd = (inStart - cStart) / cDur;
      next.push({
        ...clip,
        id: `${clip.id}_pL_${Math.random().toString(36).slice(2, 5)}`,
        startBeat: cStart,
        durationBeats: inStart - cStart,
        trimStart: baseTrimStart,
        trimEnd: baseTrimStart + fracEnd * trimSpan,
        peaks: slicePeaksRange(clip.peaks, 0, fracEnd),
      });
    }

    // Keep right remnant [inEnd .. cEnd]
    if (cEnd - inEnd > 0.05) {
      const fracStart = (inEnd - cStart) / cDur;
      next.push({
        ...clip,
        id: `${clip.id}_pR_${Math.random().toString(36).slice(2, 5)}`,
        startBeat: inEnd,
        durationBeats: cEnd - inEnd,
        trimStart: baseTrimStart + fracStart * trimSpan,
        trimEnd: baseTrimEnd,
        peaks: slicePeaksRange(clip.peaks, fracStart, 1),
      });
    }
  }

  next.push(normalizedIncoming);
  return next.sort((a, b) => a.startBeat - b.startBeat);
}

/**
 * Splits/trims any existing MIDI clips AND notes overlapped by [incomingClip.startBeat, incomingClipEnd)
 * so MIDI clips and notes on a lane stay clean and non-overlapping.
 */
export function resolveNonOverlappingMidiClipsAndNotes(
  existingClips: MidiClipData[],
  existingNotes: MidiNote[],
  incomingClip: MidiClipData,
  incomingNotes: MidiNote[]
): { clips: MidiClipData[]; notes: MidiNote[] } {
  const inStart = Math.max(0, incomingClip.startBeat);
  const inDur = Math.max(0.05, incomingClip.durationBeats);
  const inEnd = inStart + inDur;
  const normalizedIncoming: MidiClipData = {
    ...incomingClip,
    startBeat: inStart,
    durationBeats: inDur,
  };

  const nextClips: MidiClipData[] = [];
  for (const clip of existingClips) {
    if (clip.id === incomingClip.id) continue;
    const cStart = clip.startBeat;
    const cDur = Math.max(0.05, clip.durationBeats);
    const cEnd = cStart + cDur;

    if (cEnd <= inStart + EPS || cStart >= inEnd - EPS) {
      nextClips.push(clip);
      continue;
    }

    if (inStart - cStart > 0.05) {
      nextClips.push({
        ...clip,
        id: `${clip.id}_mL_${Math.random().toString(36).slice(2, 5)}`,
        startBeat: cStart,
        durationBeats: inStart - cStart,
      });
    }

    if (cEnd - inEnd > 0.05) {
      nextClips.push({
        ...clip,
        id: `${clip.id}_mR_${Math.random().toString(36).slice(2, 5)}`,
        startBeat: inEnd,
        durationBeats: cEnd - inEnd,
      });
    }
  }

  nextClips.push(normalizedIncoming);
  nextClips.sort((a, b) => a.startBeat - b.startBeat);

  // Trim/split existing notes against [inStart, inEnd)
  const nextNotes: MidiNote[] = [];
  for (const n of existingNotes) {
    const nStart = n.startBeat;
    const nEnd = n.startBeat + n.durationBeats;

    if (nEnd <= inStart + EPS || nStart >= inEnd - EPS) {
      nextNotes.push(n);
      continue;
    }

    if (nStart < inStart - EPS) {
      nextNotes.push({
        ...n,
        id: `${n.id}_pL`,
        durationBeats: Math.max(0.0625, inStart - nStart),
      });
    }

    if (nEnd > inEnd + EPS) {
      nextNotes.push({
        ...n,
        id: `${n.id}_pR`,
        startBeat: inEnd,
        durationBeats: Math.max(0.0625, nEnd - inEnd),
      });
    }
  }

  for (const n of incomingNotes) {
    nextNotes.push(n);
  }

  nextNotes.sort((a, b) => a.startBeat - b.startBeat || a.pitch - b.pitch);
  return { clips: nextClips, notes: nextNotes };
}

/**
 * Ensures all notes on a track are covered by non-overlapping MIDI clips when writing,
 * dragging, or resizing endlessly in the Piano Roll.
 */
export function ensureTrackMidiClipsCoverNotes(
  track: Track,
  notes: MidiNote[]
): MidiClipData[] {
  let clips = [...getTrackMidiClips(track)]
    .map((c) => ({
      ...c,
      startBeat: Math.max(0, c.startBeat),
      durationBeats: Math.max(0.25, c.durationBeats),
    }))
    .sort((a, b) => a.startBeat - b.startBeat);

  // First normalize any pre-existing overlap among clips
  for (let i = 0; i < clips.length - 1; i++) {
    const cur = clips[i];
    const nxt = clips[i + 1];
    if (cur.startBeat + cur.durationBeats > nxt.startBeat + EPS) {
      cur.durationBeats = Math.max(0.25, nxt.startBeat - cur.startBeat);
    }
  }

  for (const note of notes) {
    const nStart = Math.max(0, note.startBeat);
    const nEnd = Math.max(nStart + 0.125, nStart + note.durationBeats);
    const barRoundedEnd = Math.ceil(nEnd / 4) * 4;

    clips.sort((a, b) => a.startBeat - b.startBeat);

    const coveringIdx = clips.findIndex(
      (c) => nStart >= c.startBeat - EPS && nStart < c.startBeat + c.durationBeats - EPS
    );

    if (coveringIdx !== -1) {
      const covering = clips[coveringIdx];
      const nextClip = clips[coveringIdx + 1];
      const maxAllowedEnd = nextClip ? nextClip.startBeat : Infinity;
      const desiredEnd = Math.min(maxAllowedEnd, Math.max(covering.startBeat + covering.durationBeats, barRoundedEnd));
      if (desiredEnd > covering.startBeat + covering.durationBeats + EPS) {
        clips[coveringIdx] = {
          ...covering,
          durationBeats: desiredEnd - covering.startBeat,
        };
      }
      // If the note extended past maxAllowedEnd into nextClip / beyond, fall through for the tail
      if (nEnd <= maxAllowedEnd + EPS) {
        continue;
      }
    }

    // Note (or its tail) falls outside existing clips: find last clip starting <= nStart
    let cursor = nStart;
    while (cursor < nEnd - EPS) {
      clips.sort((a, b) => a.startBeat - b.startBeat);
      const insideIdx = clips.findIndex(
        (c) => cursor >= c.startBeat - EPS && cursor < c.startBeat + c.durationBeats - EPS
      );
      if (insideIdx !== -1) {
        const c = clips[insideIdx];
        const nxt = clips[insideIdx + 1];
        const cap = nxt ? nxt.startBeat : Infinity;
        const targetEnd = Math.min(cap, Math.max(c.startBeat + c.durationBeats, barRoundedEnd));
        if (targetEnd > c.startBeat + c.durationBeats + EPS) {
          clips[insideIdx] = { ...c, durationBeats: targetEnd - c.startBeat };
        }
        cursor = c.startBeat + Math.max(c.durationBeats, targetEnd - c.startBeat);
        continue;
      }

      const prevIdx = (() => {
        let best = -1;
        for (let i = 0; i < clips.length; i++) {
          if (clips[i].startBeat <= cursor + EPS) best = i;
        }
        return best;
      })();
      const prevClip = prevIdx !== -1 ? clips[prevIdx] : undefined;
      const nextClip = clips.find((c) => c.startBeat > cursor + EPS);
      const cap = nextClip ? nextClip.startBeat : Infinity;

      // Only extend prevClip if it is directly adjacent/before cursor and no other clip sits between prevClip and cursor
      if (prevClip && prevClip.startBeat + prevClip.durationBeats <= cursor + EPS && cap > cursor + EPS) {
        const prevEnd = prevClip.startBeat + prevClip.durationBeats;
        const canTouchPrev = !clips.some(
          (other) => other.id !== prevClip.id && other.startBeat >= prevEnd - EPS && other.startBeat <= cursor + EPS
        );
        if (canTouchPrev) {
          const targetEnd = Math.min(cap, Math.max(nEnd, barRoundedEnd));
          if (targetEnd > prevClip.startBeat + prevClip.durationBeats + EPS) {
            clips[prevIdx] = {
              ...prevClip,
              durationBeats: targetEnd - prevClip.startBeat,
            };
          }
          cursor = targetEnd;
          continue;
        }
      }

      // Create a new non-overlapping clip inside [gapStart .. Math.min(cap, desiredEnd)]
      const rawStart = Math.floor(cursor / 4) * 4;
      const blockingBefore = clips.find((c) => c.startBeat + c.durationBeats > rawStart + EPS && c.startBeat < cursor);
      const clipStart = blockingBefore ? blockingBefore.startBeat + blockingBefore.durationBeats : rawStart;
      const desiredEnd = clips.length === 0 ? Math.max(clipStart + 16, barRoundedEnd) : Math.max(nEnd, barRoundedEnd);
      const clipEnd = Math.min(cap, desiredEnd);
      const dur = Math.max(0.25, clipEnd - clipStart);
      clips.push({
        id: `mclip_${track.id}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        name: track.name,
        startBeat: clipStart,
        durationBeats: dur,
        color: track.color,
      });
      cursor = clipStart + dur;
    }
  }

  return clips.sort((a, b) => a.startBeat - b.startBeat);
}

export function ensureTrackMidiClipCoversNote(track: Track, note: MidiNote): MidiClipData[] {
  return ensureTrackMidiClipsCoverNotes(track, [...(track.notes || []), note]);
}

export function clampClipResizeBounds<T extends { id: string; startBeat: number; durationBeats: number }>(
  clips: T[],
  clipId: string,
  edge: 'left' | 'right',
  desiredStartBeat: number,
  desiredDurationBeats: number
): { startBeat: number; durationBeats: number } {
  const sorted = [...clips].sort((a, b) => a.startBeat - b.startBeat);
  const idx = sorted.findIndex((c) => c.id === clipId);
  if (idx === -1) {
    return {
      startBeat: Math.max(0, desiredStartBeat),
      durationBeats: Math.max(0.25, desiredDurationBeats),
    };
  }
  const prev = idx > 0 ? sorted[idx - 1] : undefined;
  const next = idx < sorted.length - 1 ? sorted[idx + 1] : undefined;
  const cur = sorted[idx];

  if (edge === 'left') {
    const minStart = prev ? prev.startBeat + prev.durationBeats : 0;
    const origEnd = cur.startBeat + cur.durationBeats;
    const clampedStart = Math.max(minStart, Math.min(origEnd - 0.25, desiredStartBeat));
    return {
      startBeat: clampedStart,
      durationBeats: Math.max(0.25, origEnd - clampedStart),
    };
  }

  const maxEnd = next ? next.startBeat : Infinity;
  const clampedEnd = Math.min(maxEnd, cur.startBeat + Math.max(0.25, desiredDurationBeats));
  return {
    startBeat: cur.startBeat,
    durationBeats: Math.max(0.25, clampedEnd - cur.startBeat),
  };
}

/**
 * Finds neighboring clips on the same lane that the active resized clip comes into contact
 * with (or passes through) when extending its left or right edge.
 * Shrinking away from an adjacent clip never triggers a merge.
 */
export function findContactedResizeNeighbors<
  T extends { id: string; startBeat: number; durationBeats: number }
>(
  clips: T[],
  clipId: string,
  edge: 'left' | 'right',
  desiredStartBeat: number,
  desiredDurationBeats: number,
  initialStartBeat?: number,
  initialDurationBeats?: number
): T[] {
  const sorted = [...clips].sort((a, b) => a.startBeat - b.startBeat);
  const idx = sorted.findIndex((c) => c.id === clipId);
  if (idx === -1) return [];

  const cur = sorted[idx];
  const baseStart = initialStartBeat ?? cur.startBeat;
  const baseDur = initialDurationBeats ?? cur.durationBeats;
  const baseEnd = baseStart + baseDur;
  const CONTACT_EPS = 0.02;

  if (edge === 'right') {
    const desiredEnd = cur.startBeat + Math.max(0.25, desiredDurationBeats);
    // Must be extending (or at least not shrinking inward from original end)
    if (desiredEnd < baseEnd - EPS) return [];
    const contacted: T[] = [];
    for (let i = idx + 1; i < sorted.length; i++) {
      const candidate = sorted[i];
      if (candidate.startBeat <= desiredEnd + CONTACT_EPS) {
        contacted.push(candidate);
      } else {
        break;
      }
    }
    // If cur was already adjacent to next clip and user extended further right (desiredEnd > baseEnd)
    return contacted;
  }

  const curEnd = cur.startBeat + cur.durationBeats;
  const desiredStart = Math.max(0, Math.min(curEnd - 0.25, desiredStartBeat));
  if (desiredStart > baseStart + EPS) return [];
  const contacted: T[] = [];
  for (let i = idx - 1; i >= 0; i--) {
    const candidate = sorted[i];
    const candEnd = candidate.startBeat + candidate.durationBeats;
    if (candEnd >= desiredStart - CONTACT_EPS) {
      contacted.unshift(candidate);
    } else {
      break;
    }
  }
  return contacted;
}

/**
 * Extends a MIDI clip and merges it into one single clip with any contacted neighbors.
 */
export function mergeExtendedMidiClips(
  clips: MidiClipData[],
  clipId: string,
  edge: 'left' | 'right',
  desiredStartBeat: number,
  desiredDurationBeats: number,
  initialStartBeat?: number,
  initialDurationBeats?: number
): {
  clips: MidiClipData[];
  mergedIds: string[];
  resultClip: MidiClipData | undefined;
} {
  const sorted = [...clips].sort((a, b) => a.startBeat - b.startBeat);
  const cur = sorted.find((c) => c.id === clipId);
  if (!cur) {
    return { clips: sorted, mergedIds: [], resultClip: undefined };
  }

  const contacted = findContactedResizeNeighbors(
    sorted,
    clipId,
    edge,
    desiredStartBeat,
    desiredDurationBeats,
    initialStartBeat,
    initialDurationBeats
  );

  if (contacted.length === 0) {
    const clamped = clampClipResizeBounds(
      sorted,
      clipId,
      edge,
      desiredStartBeat,
      desiredDurationBeats
    );
    const updated = sorted
      .map((c) =>
        c.id === clipId
          ? { ...c, startBeat: clamped.startBeat, durationBeats: clamped.durationBeats }
          : c
      )
      .sort((a, b) => a.startBeat - b.startBeat);
    return {
      clips: updated,
      mergedIds: [],
      resultClip: updated.find((c) => c.id === clipId),
    };
  }

  const involvedIds = new Set([cur.id, ...contacted.map((c) => c.id)]);
  const involved = [cur, ...contacted];
  const curEnd = cur.startBeat + cur.durationBeats;

  const mergedStart =
    edge === 'left'
      ? Math.max(
          0,
          Math.min(desiredStartBeat, ...involved.map((c) => c.startBeat))
        )
      : cur.startBeat;

  const mergedEnd =
    edge === 'right'
      ? Math.max(
          desiredStartBeat + Math.max(0.25, desiredDurationBeats),
          ...involved.map((c) => c.startBeat + c.durationBeats)
        )
      : curEnd;

  const mergedClip: MidiClipData = {
    ...cur,
    startBeat: mergedStart,
    durationBeats: Math.max(0.25, mergedEnd - mergedStart),
  };

  const nextClips = [
    ...sorted.filter((c) => !involvedIds.has(c.id)),
    mergedClip,
  ].sort((a, b) => a.startBeat - b.startBeat);

  return {
    clips: nextClips,
    mergedIds: contacted.map((c) => c.id),
    resultClip: mergedClip,
  };
}

/**
 * Extends an audio clip and merges it into one single clip with any contacted neighbors.
 */
export function mergeExtendedAudioClips(
  clips: AudioClipData[],
  clipId: string,
  edge: 'left' | 'right',
  desiredStartBeat: number,
  desiredDurationBeats: number,
  initialStartBeat?: number,
  initialDurationBeats?: number,
  nextTrimStart?: number,
  nextTrimEnd?: number
): {
  clips: AudioClipData[];
  mergedIds: string[];
  orderedInvolved: AudioClipData[];
  sameBufferContiguous: boolean;
  resultClip: AudioClipData | undefined;
} {
  const sorted = [...clips].sort((a, b) => a.startBeat - b.startBeat);
  const cur = sorted.find((c) => c.id === clipId);
  if (!cur) {
    return {
      clips: sorted,
      mergedIds: [],
      orderedInvolved: [],
      sameBufferContiguous: false,
      resultClip: undefined,
    };
  }

  const contacted = findContactedResizeNeighbors(
    sorted,
    clipId,
    edge,
    desiredStartBeat,
    desiredDurationBeats,
    initialStartBeat,
    initialDurationBeats
  );

  if (contacted.length === 0) {
    const clamped = clampClipResizeBounds(
      sorted,
      clipId,
      edge,
      desiredStartBeat,
      desiredDurationBeats
    );
    const updated = sorted
      .map((c) =>
        c.id === clipId
          ? {
              ...c,
              startBeat: clamped.startBeat,
              durationBeats: clamped.durationBeats,
              trimStart: nextTrimStart ?? c.trimStart,
              trimEnd: nextTrimEnd ?? c.trimEnd,
            }
          : c
      )
      .sort((a, b) => a.startBeat - b.startBeat);
    return {
      clips: updated,
      mergedIds: [],
      orderedInvolved: [],
      sameBufferContiguous: true,
      resultClip: updated.find((c) => c.id === clipId),
    };
  }

  const involvedIds = new Set([cur.id, ...contacted.map((c) => c.id)]);
  const ordered = [cur, ...contacted].sort((a, b) => a.startBeat - b.startBeat);
  const curEnd = cur.startBeat + cur.durationBeats;

  const mergedStart =
    edge === 'left'
      ? Math.max(0, Math.min(desiredStartBeat, ...ordered.map((c) => c.startBeat)))
      : cur.startBeat;

  const mergedEnd =
    edge === 'right'
      ? Math.max(
          desiredStartBeat + Math.max(0.25, desiredDurationBeats),
          ...ordered.map((c) => c.startBeat + c.durationBeats)
        )
      : curEnd;

  const allSameBuffer = ordered.every((c) => c.bufferId === ordered[0].bufferId);
  let sameBufferContiguous = allSameBuffer;
  if (allSameBuffer) {
    for (let i = 0; i < ordered.length - 1; i++) {
      const aEndTrim = ordered[i].trimEnd ?? 1;
      const bStartTrim = ordered[i + 1].trimStart ?? 0;
      if (aEndTrim > bStartTrim + 0.05) {
        sameBufferContiguous = false;
        break;
      }
    }
  }

  const combinedPeaks = ordered.flatMap((c) => c.peaks || []);
  const mergedTrimStart = allSameBuffer
    ? Math.min(...ordered.map((c) => c.trimStart ?? 0))
    : 0;
  const mergedTrimEnd = allSameBuffer
    ? Math.max(...ordered.map((c) => c.trimEnd ?? 1))
    : 1;

  const mergedClip: AudioClipData = {
    ...cur,
    startBeat: mergedStart,
    durationBeats: Math.max(0.25, mergedEnd - mergedStart),
    peaks: combinedPeaks.length > 0 ? combinedPeaks : cur.peaks,
    trimStart: mergedTrimStart,
    trimEnd: mergedTrimEnd,
  };

  const nextClips = [
    ...sorted.filter((c) => !involvedIds.has(c.id)),
    mergedClip,
  ].sort((a, b) => a.startBeat - b.startBeat);

  return {
    clips: nextClips,
    mergedIds: contacted.map((c) => c.id),
    orderedInvolved: ordered,
    sameBufferContiguous,
    resultClip: mergedClip,
  };
}


