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
      if (pixelsPerBar < 56) return 4;
      if (pixelsPerBar < 72) return 2;
      if (pixelsPerBar < 128) return 1;
      if (pixelsPerBar < 256) return 0.5;
      if (pixelsPerBar < 512) return 0.25;
      if (pixelsPerBar < 1024) return 0.125;
      if (pixelsPerBar < 2048) return 0.0625;
      if (pixelsPerBar < 4096) return 0.03125;
      if (pixelsPerBar < 8192) return 0.015625;
      if (pixelsPerBar < 16384) return 0.0078125;
      if (pixelsPerBar < 65536) return 0.00390625;
      if (pixelsPerBar < 262144) return 0.0009765625;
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
    const beat = Number((idx * effectiveStep).toFixed(10));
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

export function computeEffectiveGridStepBeats(
  division: GridDivision,
  pixelsPerBar: number = 84
): number {
  const safeBarPx = Math.max(8, pixelsPerBar);
  const pxPerBeat = safeBarPx / 4;
  let effectiveStep = Math.max(0.000244140625, getGridStepBeats(division, pixelsPerBar) || 0.25);
  while (effectiveStep < 16 && effectiveStep * pxPerBeat < 8) {
    effectiveStep *= 2;
  }
  return effectiveStep;
}

function formatModularLayerOffsetsPx(periodsPx: number[], phaseOffsetPx: number): string {
  if (Math.abs(phaseOffsetPx) < 0.001) return '0px';
  // Keep compact single-value output when offset is well below Blink LayoutUnit / Skia limits
  if (Math.abs(phaseOffsetPx) < 100_000) {
    return `${-phaseOffsetPx}px`;
  }
  return periodsPx
    .map((p) => {
      if (!(p > 0) || !Number.isFinite(p)) return '0px';
      const mod = ((phaseOffsetPx % p) + p) % p;
      return Math.abs(mod) < 0.001 ? '0px' : `${-mod}px`;
    })
    .join(', ');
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
  while (effectiveStep < 16 && effectiveStep * pxPerBeat < 8) {
    effectiveStep *= 2;
  }
  const pxPerSub = effectiveStep * pxPerBeat;

  const layers: string[] = [];
  const sizes: string[] = [];
  const periods: number[] = [];

  // 1. Major 4-bar boundary (crisp 1px hairline)
  layers.push(
    `repeating-linear-gradient(to right, ${majorBarColor} 0, ${majorBarColor} 1px, transparent 1px, transparent ${pxPerMajorBar}px)`
  );
  sizes.push(`${pxPerMajorBar}px 100%`);
  periods.push(pxPerMajorBar);

  // 2. Bar boundary (1px)
  layers.push(
    `repeating-linear-gradient(to right, ${barColor} 0, ${barColor} 1px, transparent 1px, transparent ${safeBarPx}px)`
  );
  sizes.push(`${safeBarPx}px 100%`);
  periods.push(safeBarPx);

  // 3. Beat boundary (1px when spaced >= 8px)
  if (pxPerBeat >= 8) {
    layers.push(
      `repeating-linear-gradient(to right, ${beatColor} 0, ${beatColor} 1px, transparent 1px, transparent ${pxPerBeat}px)`
    );
    sizes.push(`${pxPerBeat}px 100%`);
    periods.push(pxPerBeat);
  }

  // 4. Subdivision line (1px when distinct from beat and bar and spaced >= 8px)
  if (pxPerSub >= 8 && Math.abs(pxPerSub - pxPerBeat) > 0.5 && Math.abs(pxPerSub - safeBarPx) > 0.5) {
    layers.push(
      `repeating-linear-gradient(to right, ${subColor} 0, ${subColor} 1px, transparent 1px, transparent ${pxPerSub}px)`
    );
    sizes.push(`${pxPerSub}px 100%`);
    periods.push(pxPerSub);
  }

  return {
    backgroundImage: layers.join(', '),
    backgroundSize: sizes.join(', '),
    backgroundPositionX: formatModularLayerOffsetsPx(periods, phaseOffsetPx),
    effectiveStepBeats: effectiveStep,
  };
}

export interface TimelineRulerTicksBackgroundStyle extends TimelineGridBackgroundStyle {
  backgroundRepeat: string;
  backgroundPositionY: string;
}

/**
 * Builds ruler tick gradients phase-locked 1:1 to buildTimelineGridBackground so bar, beat,
 * and subdivision lines flow continuously from the timeline ruler down into the arrangement grid.
 */
export function buildTimelineRulerTicksBackground(
  params: TimelineGridBackgroundParams
): TimelineRulerTicksBackgroundStyle {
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
  while (effectiveStep < 16 && effectiveStep * pxPerBeat < 8) {
    effectiveStep *= 2;
  }
  const pxPerSub = effectiveStep * pxPerBeat;

  const layers: string[] = [];
  const sizes: string[] = [];
  const repeats: string[] = [];
  const posYs: string[] = [];
  const periods: number[] = [];

  // Major 4-bar line (tallest full tick-area height)
  layers.push(
    `linear-gradient(to right, ${majorBarColor} 0, ${majorBarColor} 1px, transparent 1px)`
  );
  sizes.push(`${pxPerMajorBar}px 100%`);
  repeats.push('repeat-x');
  posYs.push('bottom');
  periods.push(pxPerMajorBar);

  // Bar boundary line (tall 100% tick-area height)
  layers.push(
    `linear-gradient(to right, ${barColor} 0, ${barColor} 1px, transparent 1px)`
  );
  sizes.push(`${safeBarPx}px 100%`);
  repeats.push('repeat-x');
  posYs.push('bottom');
  periods.push(safeBarPx);

  // Middle half-bar ruler mark (Beat 3 — tall-medium line right in the middle between bars)
  const pxPerHalfBar = safeBarPx / 2;
  if (pxPerHalfBar >= 10) {
    layers.push(
      `linear-gradient(to right, ${beatColor} 0, ${beatColor} 1px, transparent 1px)`
    );
    sizes.push(`${pxPerHalfBar}px 68%`);
    repeats.push('repeat-x');
    posYs.push('bottom');
    periods.push(pxPerHalfBar);
  }

  // Quarter-bar beat ticks (Beats 2 & 4 — medium-short ruler ticks)
  if (pxPerBeat >= 8) {
    layers.push(
      `linear-gradient(to right, ${beatColor} 0, ${beatColor} 1px, transparent 1px)`
    );
    sizes.push(`${pxPerBeat}px 44%`);
    repeats.push('repeat-x');
    posYs.push('bottom');
    periods.push(pxPerBeat);
  }

  // Subdivision tick (short crisp small lines between medium/big marks)
  if (pxPerSub >= 8 && Math.abs(pxPerSub - pxPerBeat) > 0.5 && Math.abs(pxPerSub - safeBarPx) > 0.5) {
    layers.push(
      `linear-gradient(to right, ${subColor} 0, ${subColor} 1px, transparent 1px)`
    );
    sizes.push(`${pxPerSub}px 26%`);
    repeats.push('repeat-x');
    posYs.push('bottom');
    periods.push(pxPerSub);
  }

  // Match horizontal phase-offset contract with buildTimelineGridBackground
  const alignPeriods: number[] = [pxPerMajorBar, safeBarPx];
  if (pxPerBeat >= 8) alignPeriods.push(pxPerBeat);
  if (pxPerSub >= 8 && Math.abs(pxPerSub - pxPerBeat) > 0.5 && Math.abs(pxPerSub - safeBarPx) > 0.5) {
    alignPeriods.push(pxPerSub);
  }

  // Keep periods array matching layers array exactly
  void alignPeriods;

  return {
    backgroundImage: layers.join(', '),
    backgroundSize: sizes.join(', '),
    backgroundPositionX: formatModularLayerOffsetsPx(periods, phaseOffsetPx),
    backgroundPositionY: posYs.join(', '),
    backgroundRepeat: repeats.join(', '),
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
  const lo = Math.max(0, Math.min(1, Math.min(normStart, normEnd)));
  const hi = Math.max(lo, Math.min(1, Math.max(normStart, normEnd)));
  const startIdx = Math.max(0, Math.floor(lo * peaks.length));
  const endIdx = Math.min(peaks.length, Math.ceil(hi * peaks.length));
  if (endIdx - startIdx >= 8) {
    return peaks.slice(startIdx, endIdx);
  }
  // High-precision fractional linear interpolation across short slices so waveforms never flatten to a single bar
  const targetCount = 16;
  const maxIndex = Math.max(0, peaks.length - 1);
  if (maxIndex === 0) {
    return new Array(targetCount).fill(peaks[0]);
  }
  let startPos = lo * maxIndex;
  let endPos = hi * maxIndex;
  if (endPos - startPos < 1e-4) {
    startPos = Math.max(0, startPos - 0.5);
    endPos = Math.min(maxIndex, endPos + 0.5);
  }
  const out: number[] = [];
  for (let i = 0; i < targetCount; i++) {
    const pos = startPos + (i / (targetCount - 1)) * (endPos - startPos);
    const idxLo = Math.max(0, Math.min(maxIndex, Math.floor(pos)));
    const idxHi = Math.max(0, Math.min(maxIndex, Math.ceil(pos)));
    const frac = pos - idxLo;
    out.push(peaks[idxLo] * (1 - frac) + peaks[idxHi] * frac);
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
  newClipId: string = `clip_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
  options?: { minSelectionBeats?: number; minSliverBeats?: number }
): AudioSliceResult | null {
  const minSel = Math.max(0.00025, options?.minSelectionBeats ?? MIN_CLIP_SLIVER);
  const minSliver = Math.max(0.00025, options?.minSliverBeats ?? MIN_CLIP_SLIVER);
  const clipStart = clip.startBeat;
  const clipDur = Math.max(0.0005, clip.durationBeats);
  const clipEnd = clipStart + clipDur;

  const selStart = Math.max(clipStart, Math.min(rawSelStart, rawSelEnd));
  const selEnd = Math.min(clipEnd, Math.max(rawSelStart, rawSelEnd));
  if (selEnd - selStart < minSel) return null;

  const baseTrimStart = clip.trimStart ?? 0;
  const baseTrimEnd = clip.trimEnd ?? 1;
  const trimSpan = Math.max(0.0001, baseTrimEnd - baseTrimStart);

  const fracStart = (selStart - clipStart) / clipDur;
  const fracEnd = (selEnd - clipStart) / clipDur;

  const extTrimStart = baseTrimStart + fracStart * trimSpan;
  const extTrimEnd = baseTrimStart + fracEnd * trimSpan;

  const fullSourcePeaks =
    clip.sourcePeaks && clip.sourcePeaks.length > 0
      ? clip.sourcePeaks
      : Math.abs(baseTrimStart) < 1e-4 && Math.abs(baseTrimEnd - 1) < 1e-4 && clip.peaks?.length
      ? clip.peaks
      : undefined;

  const computeSlicePeaks = (tA: number, tB: number, fA: number, fB: number): number[] =>
    fullSourcePeaks
      ? slicePeaksRange(fullSourcePeaks, tA, tB)
      : slicePeaksRange(clip.peaks, fA, fB);

  const extracted: AudioClipData = {
    ...clip,
    id: newClipId,
    startBeat: selStart,
    durationBeats: selEnd - selStart,
    trimStart: extTrimStart,
    trimEnd: extTrimEnd,
    sourceDurationBeats: undefined,
    sourcePeaks: fullSourcePeaks,
    peaks: computeSlicePeaks(extTrimStart, extTrimEnd, fracStart, fracEnd),
  };

  let leftRemainder: AudioClipData | undefined;
  if (selStart - clipStart > minSliver) {
    leftRemainder = {
      ...clip,
      id: `${clip.id}_L_${Math.random().toString(36).slice(2, 5)}`,
      startBeat: clipStart,
      durationBeats: selStart - clipStart,
      trimStart: baseTrimStart,
      trimEnd: extTrimStart,
      sourceDurationBeats: undefined,
      sourcePeaks: fullSourcePeaks,
      peaks: computeSlicePeaks(baseTrimStart, extTrimStart, 0, fracStart),
    };
  }

  let rightRemainder: AudioClipData | undefined;
  if (clipEnd - selEnd > minSliver) {
    rightRemainder = {
      ...clip,
      id: `${clip.id}_R_${Math.random().toString(36).slice(2, 5)}`,
      startBeat: selEnd,
      durationBeats: clipEnd - selEnd,
      trimStart: extTrimEnd,
      trimEnd: baseTrimEnd,
      sourceDurationBeats: undefined,
      sourcePeaks: fullSourcePeaks,
      peaks: computeSlicePeaks(extTrimEnd, baseTrimEnd, fracEnd, 1),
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
  newClipId: string = `mclip_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
  options?: { minSelectionBeats?: number; minSliverBeats?: number }
): MidiSliceResult | null {
  const minSel = Math.max(0.00025, options?.minSelectionBeats ?? MIN_CLIP_SLIVER);
  const minSliver = Math.max(0.00025, options?.minSliverBeats ?? MIN_CLIP_SLIVER);
  const clipStart = clip.startBeat;
  const clipDur = Math.max(0.0005, clip.durationBeats);
  const clipEnd = clipStart + clipDur;

  const selStart = Math.max(clipStart, Math.min(rawSelStart, rawSelEnd));
  const selEnd = Math.min(clipEnd, Math.max(rawSelStart, rawSelEnd));
  if (selEnd - selStart < minSel) return null;

  const memOrigin = clip.memoryOriginBeat ?? clipStart;
  const memDur = Math.max(0.25, clip.memoryDurationBeats ?? clipDur);
  const clipOwnNotes = allNotes.filter(
    (n) => n.startBeat >= clipStart - EPS && n.startBeat < clipEnd - EPS
  );
  const fullArchivedNotes: MidiNote[] =
    clip.archivedNotes && clip.archivedNotes.length > 0
      ? clip.archivedNotes.map((n) => ({ ...n }))
      : clipOwnNotes.map((n) => ({
          ...n,
          startBeat: Math.max(0, Number((n.startBeat - memOrigin).toFixed(6))),
        }));

  const memoryPatch = {
    sourceDurationBeats: undefined,
    memoryOriginBeat: memOrigin,
    memoryDurationBeats: memDur,
    archivedNotes: fullArchivedNotes,
  };

  const leftClip: MidiClipData | undefined =
    selStart - clipStart > minSliver
      ? {
          ...clip,
          ...memoryPatch,
          id: `${clip.id}_L_${Math.random().toString(36).slice(2, 5)}`,
          startBeat: clipStart,
          durationBeats: selStart - clipStart,
        }
      : undefined;

  const extractedClip: MidiClipData = {
    ...clip,
    ...memoryPatch,
    id: newClipId,
    startBeat: selStart,
    durationBeats: selEnd - selStart,
  };

  const rightClip: MidiClipData | undefined =
    clipEnd - selEnd > minSliver
      ? {
          ...clip,
          ...memoryPatch,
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
      ...(clip.memoryOriginBeat !== undefined
        ? { memoryOriginBeat: Number((clip.memoryOriginBeat + delta).toFixed(6)) }
        : {}),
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
    const fullSourcePeaks =
      clip.sourcePeaks && clip.sourcePeaks.length > 0
        ? clip.sourcePeaks
        : Math.abs(baseTrimStart) < 1e-4 && Math.abs(baseTrimEnd - 1) < 1e-4 && clip.peaks?.length
        ? clip.peaks
        : undefined;

    // Keep left remnant [cStart .. inStart]
    if (inStart - cStart > 0.05) {
      const fracEnd = (inStart - cStart) / cDur;
      const nextTrimEnd = baseTrimStart + fracEnd * trimSpan;
      next.push({
        ...clip,
        id: `${clip.id}_pL_${Math.random().toString(36).slice(2, 5)}`,
        startBeat: cStart,
        durationBeats: inStart - cStart,
        trimStart: baseTrimStart,
        trimEnd: nextTrimEnd,
        sourceDurationBeats: undefined,
        sourcePeaks: fullSourcePeaks,
        peaks: fullSourcePeaks
          ? slicePeaksRange(fullSourcePeaks, baseTrimStart, nextTrimEnd)
          : slicePeaksRange(clip.peaks, 0, fracEnd),
      });
    }

    // Keep right remnant [inEnd .. cEnd]
    if (cEnd - inEnd > 0.05) {
      const fracStart = (inEnd - cStart) / cDur;
      const nextTrimStart = baseTrimStart + fracStart * trimSpan;
      next.push({
        ...clip,
        id: `${clip.id}_pR_${Math.random().toString(36).slice(2, 5)}`,
        startBeat: inEnd,
        durationBeats: cEnd - inEnd,
        trimStart: nextTrimStart,
        trimEnd: baseTrimEnd,
        sourceDurationBeats: undefined,
        sourcePeaks: fullSourcePeaks,
        peaks: fullSourcePeaks
          ? slicePeaksRange(fullSourcePeaks, nextTrimStart, baseTrimEnd)
          : slicePeaksRange(clip.peaks, fracStart, 1),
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

  const keepMemory =
    involved.every(
      (c) =>
        c.memoryOriginBeat !== undefined &&
        Math.abs((c.memoryOriginBeat ?? 0) - (cur.memoryOriginBeat ?? 0)) < 1e-3 &&
        Math.abs((c.memoryDurationBeats ?? 0) - (cur.memoryDurationBeats ?? 0)) < 1e-3
    );

  const mergedClip: MidiClipData = {
    ...cur,
    startBeat: mergedStart,
    durationBeats: Math.max(0.25, mergedEnd - mergedStart),
    ...(keepMemory
      ? {}
      : {
          memoryOriginBeat: undefined,
          memoryDurationBeats: undefined,
          archivedNotes: undefined,
          sourceDurationBeats: undefined,
        }),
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

  const mergedSourcePeaks = allSameBuffer
    ? ordered.find((c) => c.sourcePeaks && c.sourcePeaks.length > 0)?.sourcePeaks ?? cur.sourcePeaks
    : undefined;

  const mergedClip: AudioClipData = {
    ...cur,
    startBeat: mergedStart,
    durationBeats: Math.max(0.25, mergedEnd - mergedStart),
    peaks: combinedPeaks.length > 0 ? combinedPeaks : cur.peaks,
    sourcePeaks: mergedSourcePeaks,
    sourceDurationBeats: undefined,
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

export interface SelectedClipRef {
  trackId: string;
  clipId: string;
  clipKind: 'audio' | 'midi';
}

/**
 * Resolves free-form / unrestricted timeline beat precision at any zoom level
 * without snapping selection to coarse 4-column/bar blocks.
 */
export function getSelectionBeatStep(
  division: GridDivision,
  pixelsPerBar: number,
  freeMode: boolean = true
): number {
  if (freeMode) {
    // Allow single-column (~1/4 or 1/16 beat) or pixel-smooth custom selection at any zoom
    const pxPerBeat = Math.max(4, pixelsPerBar / 4);
    if (pxPerBeat < 12) return 0.25; // Even zoomed way out, never coerce to 4-bar blocks
    if (pxPerBeat < 28) return 0.25;
    if (pxPerBeat < 64) return 0.125;
    return 0.0625;
  }
  return getGridStepBeats(division, pixelsPerBar);
}

/**
 * Returns the exact beat spacing of the visible vertical column lines on the timeline
 * (matching buildTimelineGridBackground) so clip selections, marquee drags, and edge resizing
 * snap cleanly to nearby visible column lines (with Alt bypassing to micro steps).
 */
export function getVisibleColumnSnapStep(
  division: GridDivision,
  pixelsPerBar: number,
  altFreeMode: boolean = false
): number {
  const safeBarPx = Math.max(8, pixelsPerBar);
  const pxPerBeat = safeBarPx / 4;
  let visibleColStep = Math.max(0.000244140625, getGridStepBeats(division, pixelsPerBar));
  while (visibleColStep < 16 && visibleColStep * pxPerBeat < 8) {
    visibleColStep *= 2;
  }
  // When zoomed out past beat visibility (pxPerBeat < 10), beat lines are hidden by buildTimelineGridBackground;
  // align snap strictly with visible Bar (4) or Major-Bar (16) lines.
  if (pxPerBeat < 10 && visibleColStep < 4) {
    visibleColStep = 4;
  }
  if (safeBarPx < 10 && visibleColStep < 16) {
    visibleColStep = 16;
  }
  if (altFreeMode) {
    return Math.max(0.015625, Math.min(0.0625, visibleColStep / 4));
  }
  return visibleColStep;
}

/**
 * Column-selection snap step that always allows selecting a single visible column
 * (e.g. 1 beat at full zoom-out 40px/bar where beat columns are 10px wide, never jumping to 4 columns)
 * and supports fine sub-column selection when freeMode is active.
 */
export function getColumnSelectionSnapStep(
  division: GridDivision,
  pixelsPerBar: number,
  freeMode: boolean = false
): number {
  const safeBarPx = Math.max(8, pixelsPerBar);
  const pxPerBeat = safeBarPx / 4;
  if (freeMode) {
    if (pxPerBeat < 12) return 0.25;
    if (pxPerBeat < 28) return 0.125;
    if (pxPerBeat < 96) return 0.0625;
    return Math.max(1 / 16384, Math.min(0.0625, 4 / pxPerBeat));
  }

  let step =
    division === 'adaptive' && pxPerBeat >= 8
      ? Math.min(1, getGridStepBeats(division, pixelsPerBar))
      : Math.max(0.000244140625, getGridStepBeats(division, pixelsPerBar));

  while (step < 4 && step * pxPerBeat < 8) {
    step *= 2;
  }
  if (pxPerBeat < 8 && step < 4) {
    step = 4;
  }
  if (safeBarPx < 8 && step < 16) {
    step = 16;
  }
  return step;
}

/**
 * Computes an inclusive column-aligned or free drag range between rawStartBeat and rawCurrentBeat.
 * In snapped mode, dragging within any single visible column selects exactly that 1 column ([col, col + step])
 * rather than rounding endpoints apart into 4-column jumps, and preserves ultra-fine sub-beat precision when zoomed in.
 */
export function computeInclusiveColumnSelectionRange(
  rawStartBeat: number,
  rawCurrentBeat: number,
  colStep: number,
  freeMode: boolean = false
): { startBeat: number; endBeat: number } {
  const s = Math.max(0, rawStartBeat);
  const c = Math.max(0, rawCurrentBeat);
  if (freeMode) {
    const lo = Math.min(s, c);
    const hi = Math.max(s, c);
    return {
      startBeat: Number(lo.toFixed(10)),
      endBeat: Number(hi.toFixed(10)),
    };
  }
  const safeStep = Math.max(1 / 16384, colStep || 1);
  const startCol = Math.floor(s / safeStep) * safeStep;
  const curCol = Math.floor(c / safeStep) * safeStep;
  const loCol = Math.min(startCol, curCol);
  const hiCol = Math.max(startCol, curCol) + safeStep;
  return {
    startBeat: Number(loCol.toFixed(10)),
    endBeat: Number(hiCol.toFixed(10)),
  };
}

/**
 * Collects all audio and MIDI clips across a track index range [rowStartIdx..rowEndIdx]
 * overlapping the beat range [startBeat, endBeat).
 */
export function collectMarqueeSelectedClips(
  tracks: Track[],
  rowStartIdx: number,
  rowEndIdx: number,
  rawStartBeat: number,
  rawEndBeat: number
): SelectedClipRef[] {
  if (!Array.isArray(tracks) || tracks.length === 0) return [];
  const loRow = Math.max(0, Math.min(rowStartIdx, rowEndIdx));
  const hiRow = Math.min(tracks.length - 1, Math.max(rowStartIdx, rowEndIdx));
  const loBeat = Math.max(0, Math.min(rawStartBeat, rawEndBeat));
  const hiBeat = Math.max(loBeat + 1e-4, Math.max(rawStartBeat, rawEndBeat));

  const refs: SelectedClipRef[] = [];
  for (let r = loRow; r <= hiRow; r++) {
    const trk = tracks[r];
    if (!trk) continue;
    for (const ac of getTrackAudioClips(trk)) {
      const cStart = ac.startBeat;
      const cEnd = ac.startBeat + Math.max(0.05, ac.durationBeats);
      if (cEnd > loBeat + EPS && cStart < hiBeat - EPS) {
        refs.push({ trackId: trk.id, clipId: ac.id, clipKind: 'audio' });
      }
    }
    for (const mc of getTrackMidiClips(trk)) {
      const cStart = mc.startBeat;
      const cEnd = mc.startBeat + Math.max(0.05, mc.durationBeats);
      if (cEnd > loBeat + EPS && cStart < hiBeat - EPS) {
        refs.push({ trackId: trk.id, clipId: mc.id, clipKind: 'midi' });
      }
    }
  }
  return refs;
}

/**
 * Deletes any selected audio or MIDI clips across one or multiple tracks,
 * removing notes that belong to deleted MIDI clips.
 */
export function deleteClipsInTracks(tracks: Track[], targets: SelectedClipRef[]): Track[] {
  if (!targets || targets.length === 0) return tracks;
  const targetMap = new Map<string, { audio: Set<string>; midi: Set<string> }>();
  for (const t of targets) {
    let entry = targetMap.get(t.trackId);
    if (!entry) {
      entry = { audio: new Set(), midi: new Set() };
      targetMap.set(t.trackId, entry);
    }
    if (t.clipKind === 'audio') entry.audio.add(t.clipId);
    else entry.midi.add(t.clipId);
  }

  return tracks.map((track) => {
    const entry = targetMap.get(track.id);
    if (!entry) return track;

    let nextTrack = track;
    if (entry.audio.size > 0) {
      const remainingAudio = getTrackAudioClips(nextTrack).filter((c) => !entry.audio.has(c.id));
      nextTrack = {
        ...nextTrack,
        ...buildAudioClipUpdates(remainingAudio),
      };
    }

    if (entry.midi.size > 0) {
      const existingMidi = getTrackMidiClips(nextTrack);
      const deletedClips = existingMidi.filter((c) => entry.midi.has(c.id));
      const remainingMidi = existingMidi.filter((c) => !entry.midi.has(c.id));
      const nextNotes = (nextTrack.notes || []).filter((n) => {
        return !deletedClips.some((dc) => {
          const dEnd = dc.startBeat + dc.durationBeats;
          return n.startBeat >= dc.startBeat - EPS && n.startBeat < dEnd - EPS;
        });
      });
      nextTrack = {
        ...nextTrack,
        midiClips: remainingMidi,
        notes: nextNotes,
        clipStartBeat: remainingMidi[0]?.startBeat ?? 0,
        clipDurationBeats: remainingMidi[0]?.durationBeats ?? 0,
      };
    }

    return nextTrack;
  });
}

/**
 * Duplicates one or multiple selected clips (single or cross-track) immediately after
 * the combined selection span (Ctrl+D style), preserving relative clip spacing & MIDI notes.
 */
export function duplicateClipsInTracks(
  tracks: Track[],
  targets: SelectedClipRef[],
  uidPrefix: string = `${Date.now()}_${Math.random().toString(36).slice(2, 5)}`
): { tracks: Track[]; duplicated: SelectedClipRef[]; shiftBeats: number } {
  if (!targets || targets.length === 0) {
    return { tracks, duplicated: [], shiftBeats: 0 };
  }

  let minStart = Infinity;
  let maxEnd = -Infinity;
  const resolvedTargets: Array<{
    ref: SelectedClipRef;
    startBeat: number;
    durationBeats: number;
  }> = [];

  for (const ref of targets) {
    const trk = tracks.find((t) => t.id === ref.trackId);
    if (!trk) continue;
    if (ref.clipKind === 'audio') {
      const c = getTrackAudioClips(trk).find((ac) => ac.id === ref.clipId);
      if (!c) continue;
      minStart = Math.min(minStart, c.startBeat);
      maxEnd = Math.max(maxEnd, c.startBeat + Math.max(0.05, c.durationBeats));
      resolvedTargets.push({ ref, startBeat: c.startBeat, durationBeats: c.durationBeats });
    } else {
      const c = getTrackMidiClips(trk).find((mc) => mc.id === ref.clipId);
      if (!c) continue;
      minStart = Math.min(minStart, c.startBeat);
      maxEnd = Math.max(maxEnd, c.startBeat + Math.max(0.05, c.durationBeats));
      resolvedTargets.push({ ref, startBeat: c.startBeat, durationBeats: c.durationBeats });
    }
  }

  if (resolvedTargets.length === 0 || !Number.isFinite(minStart)) {
    return { tracks, duplicated: [], shiftBeats: 0 };
  }

  const shiftBeats = Math.max(0.05, maxEnd - minStart);
  const duplicated: SelectedClipRef[] = [];
  let seq = 0;

  const nextTracks = tracks.map((trk) => {
    const trkTargets = resolvedTargets.filter((rt) => rt.ref.trackId === trk.id);
    if (trkTargets.length === 0) return trk;

    let updatedAudio = getTrackAudioClips(trk);
    let updatedMidi = getTrackMidiClips(trk);
    let updatedNotes = [...(trk.notes || [])];
    let audioChanged = false;
    let midiChanged = false;

    for (const { ref } of trkTargets) {
      seq += 1;
      if (ref.clipKind === 'audio') {
        const src = getTrackAudioClips(trk).find((c) => c.id === ref.clipId);
        if (!src) continue;
        const dupId = `clip_dup_${uidPrefix}_${seq}`;
        const dupClip: AudioClipData = {
          ...src,
          id: dupId,
          startBeat: Number((src.startBeat + shiftBeats).toFixed(6)),
        };
        updatedAudio = resolveNonOverlappingAudioClips(updatedAudio, dupClip);
        duplicated.push({ trackId: trk.id, clipId: dupId, clipKind: 'audio' });
        audioChanged = true;
      } else {
        const src = getTrackMidiClips(trk).find((c) => c.id === ref.clipId);
        if (!src) continue;
        const dupId = `mclip_dup_${uidPrefix}_${seq}`;
        const dupClip: MidiClipData = {
          ...src,
          id: dupId,
          startBeat: Number((src.startBeat + shiftBeats).toFixed(6)),
          ...(src.memoryOriginBeat !== undefined
            ? { memoryOriginBeat: Number((src.memoryOriginBeat + shiftBeats).toFixed(6)) }
            : {}),
        };
        const srcNotes = getNotesInClip(trk.notes || [], src);
        const dupNotes: MidiNote[] = srcNotes.map((n, nIdx) => ({
          ...n,
          id: `note_dup_${uidPrefix}_${seq}_${nIdx}`,
          startBeat: Number((n.startBeat + shiftBeats).toFixed(6)),
        }));
        const res = resolveNonOverlappingMidiClipsAndNotes(updatedMidi, updatedNotes, dupClip, dupNotes);
        updatedMidi = res.clips;
        updatedNotes = res.notes;
        duplicated.push({ trackId: trk.id, clipId: dupId, clipKind: 'midi' });
        midiChanged = true;
      }
    }

    return {
      ...trk,
      ...(audioChanged ? buildAudioClipUpdates(updatedAudio) : {}),
      ...(midiChanged
        ? {
            midiClips: updatedMidi,
            notes: updatedNotes,
            clipStartBeat: updatedMidi[0]?.startBeat ?? trk.clipStartBeat ?? 0,
            clipDurationBeats: updatedMidi[0]?.durationBeats ?? trk.clipDurationBeats ?? 0,
          }
        : {}),
    };
  });

  return { tracks: nextTracks, duplicated, shiftBeats };
}

/**
 * Moves selected clips horizontally (deltaBeats) and/or vertically across tracks (deltaTrackIdx)
 * via Arrow keys, preserving MIDI notes inside moved MIDI clips and preventing beat < 0.
 */
export function moveSelectedClipsByDelta(
  tracks: Track[],
  targets: SelectedClipRef[],
  deltaBeats: number,
  deltaTrackIdx: number,
  options?: { visibleTrackIds?: string[] }
): { tracks: Track[]; moved: SelectedClipRef[]; appliedDeltaBeats: number } {
  if (!targets || targets.length === 0 || (deltaBeats === 0 && deltaTrackIdx === 0)) {
    return { tracks, moved: targets, appliedDeltaBeats: 0 };
  }

  const orderedVisibleIds =
    options?.visibleTrackIds && options.visibleTrackIds.length > 0
      ? options.visibleTrackIds.filter((id) => tracks.some((t) => t.id === id))
      : tracks.map((t) => t.id);

  interface PendingMove {
    ref: SelectedClipRef;
    srcTrackIdx: number;
    destTrackIdx: number;
    audioClip?: AudioClipData;
    midiClip?: MidiClipData;
    midiNotes?: MidiNote[];
  }

  let minStart = Infinity;
  const pending: PendingMove[] = [];

  for (const ref of targets) {
    const srcTrackIdx = tracks.findIndex((t) => t.id === ref.trackId);
    if (srcTrackIdx === -1) continue;
    const srcTrack = tracks[srcTrackIdx];

    // Determine target track index walking visible arrangement order when provided
    let destTrackIdx = srcTrackIdx;
    if (deltaTrackIdx !== 0) {
      const isCompatible = (dest: Track) => {
        if (dest.isGroup || dest.type === 'group' || dest.type === 'return') return false;
        if (ref.clipKind === 'audio') {
          const isBlankEmptyMidi =
            dest.type === 'midi' &&
            (!dest.notes || dest.notes.length === 0) &&
            (!dest.instrumentType || dest.instrumentType === 'empty' || dest.instrumentType === 'none');
          return dest.type === 'audio' || getTrackAudioClips(dest).length > 0 || isBlankEmptyMidi;
        }
        return dest.type === 'midi';
      };

      const visIdx = orderedVisibleIds.indexOf(srcTrack.id);
      if (visIdx !== -1) {
        const dir = Math.sign(deltaTrackIdx);
        const wantedVisIdx = visIdx + deltaTrackIdx;
        if (wantedVisIdx >= 0 && wantedVisIdx < orderedVisibleIds.length) {
          const wantedTrackIdx = tracks.findIndex((t) => t.id === orderedVisibleIds[wantedVisIdx]);
          if (wantedTrackIdx >= 0 && isCompatible(tracks[wantedTrackIdx])) {
            destTrackIdx = wantedTrackIdx;
          } else {
            let scan = visIdx + dir;
            while (scan >= 0 && scan < orderedVisibleIds.length) {
              const candIdx = tracks.findIndex((t) => t.id === orderedVisibleIds[scan]);
              if (candIdx >= 0 && isCompatible(tracks[candIdx])) {
                destTrackIdx = candIdx;
                break;
              }
              scan += dir;
            }
          }
        } else {
          let scan = Math.max(0, Math.min(orderedVisibleIds.length - 1, wantedVisIdx));
          const candIdx = tracks.findIndex((t) => t.id === orderedVisibleIds[scan]);
          if (candIdx >= 0 && isCompatible(tracks[candIdx])) {
            destTrackIdx = candIdx;
          }
        }
      } else {
        const dir = Math.sign(deltaTrackIdx);
        const wantedIdx = srcTrackIdx + deltaTrackIdx;
        if (wantedIdx >= 0 && wantedIdx < tracks.length && isCompatible(tracks[wantedIdx])) {
          destTrackIdx = wantedIdx;
        } else {
          let scan = srcTrackIdx + dir;
          while (scan >= 0 && scan < tracks.length) {
            if (isCompatible(tracks[scan])) {
              destTrackIdx = scan;
              break;
            }
            scan += dir;
          }
        }
      }
    }

    if (ref.clipKind === 'audio') {
      const ac = getTrackAudioClips(srcTrack).find((c) => c.id === ref.clipId);
      if (!ac) continue;
      minStart = Math.min(minStart, ac.startBeat);
      pending.push({ ref, srcTrackIdx, destTrackIdx, audioClip: ac });
    } else {
      const mc = getTrackMidiClips(srcTrack).find((c) => c.id === ref.clipId);
      if (!mc) continue;
      minStart = Math.min(minStart, mc.startBeat);
      const mcNotes = getNotesInClip(srcTrack.notes || [], mc);
      pending.push({ ref, srcTrackIdx, destTrackIdx, midiClip: mc, midiNotes: mcNotes });
    }
  }

  if (pending.length === 0 || !Number.isFinite(minStart)) {
    return { tracks, moved: targets, appliedDeltaBeats: 0 };
  }

  const appliedDeltaBeats = Math.max(-minStart, deltaBeats);
  if (Math.abs(appliedDeltaBeats) < 1e-6 && pending.every((p) => p.destTrackIdx === p.srcTrackIdx)) {
    return { tracks, moved: targets, appliedDeltaBeats: 0 };
  }

  // Clone mutable working arrays per track
  const workingAudio = tracks.map((t) => [...getTrackAudioClips(t)]);
  const workingMidi = tracks.map((t) => [...getTrackMidiClips(t)]);
  const workingNotes = tracks.map((t) => [...(t.notes || [])]);

  // 1. Remove moved clips & notes from their source tracks first
  for (const item of pending) {
    if (item.audioClip) {
      workingAudio[item.srcTrackIdx] = workingAudio[item.srcTrackIdx].filter(
        (c) => c.id !== item.audioClip!.id
      );
    } else if (item.midiClip) {
      workingMidi[item.srcTrackIdx] = workingMidi[item.srcTrackIdx].filter(
        (c) => c.id !== item.midiClip!.id
      );
      const mcStart = item.midiClip.startBeat;
      const mcEnd = mcStart + item.midiClip.durationBeats;
      workingNotes[item.srcTrackIdx] = workingNotes[item.srcTrackIdx].filter(
        (n) => !(n.startBeat >= mcStart - EPS && n.startBeat < mcEnd - EPS)
      );
    }
  }

  // 2. Place moved clips & notes onto their destination tracks cleanly
  const moved: SelectedClipRef[] = [];
  for (const item of pending) {
    const destIdx = item.destTrackIdx;
    const destTrackId = tracks[destIdx].id;
    if (item.audioClip) {
      const updatedClip: AudioClipData = {
        ...item.audioClip,
        startBeat: Math.max(0, Number((item.audioClip.startBeat + appliedDeltaBeats).toFixed(6))),
      };
      workingAudio[destIdx] = resolveNonOverlappingAudioClips(workingAudio[destIdx], updatedClip);
      moved.push({ trackId: destTrackId, clipId: updatedClip.id, clipKind: 'audio' });
    } else if (item.midiClip) {
      const updatedClip: MidiClipData = {
        ...item.midiClip,
        startBeat: Math.max(0, Number((item.midiClip.startBeat + appliedDeltaBeats).toFixed(6))),
        ...(item.midiClip.memoryOriginBeat !== undefined
          ? { memoryOriginBeat: Number((item.midiClip.memoryOriginBeat + appliedDeltaBeats).toFixed(6)) }
          : {}),
      };
      const shiftedNotes: MidiNote[] = (item.midiNotes || []).map((n) => ({
        ...n,
        startBeat: Math.max(0, Number((n.startBeat + appliedDeltaBeats).toFixed(6))),
      }));
      const res = resolveNonOverlappingMidiClipsAndNotes(
        workingMidi[destIdx],
        workingNotes[destIdx],
        updatedClip,
        shiftedNotes
      );
      workingMidi[destIdx] = res.clips;
      workingNotes[destIdx] = res.notes;
      moved.push({ trackId: destTrackId, clipId: updatedClip.id, clipKind: 'midi' });
    }
  }

  const nextTracks = tracks.map((trk, idx) => {
    const hadAudio = getTrackAudioClips(trk).length !== workingAudio[idx].length ||
      workingAudio[idx].some((c, i) => c !== getTrackAudioClips(trk)[i]);
    const hadMidi = getTrackMidiClips(trk).length !== workingMidi[idx].length ||
      workingMidi[idx].some((c, i) => c !== getTrackMidiClips(trk)[i]) ||
      (trk.notes || []).length !== workingNotes[idx].length;

    if (!hadAudio && !hadMidi) return trk;
    return {
      ...trk,
      ...(hadAudio ? buildAudioClipUpdates(workingAudio[idx]) : {}),
      ...(hadMidi
        ? {
            midiClips: workingMidi[idx],
            notes: workingNotes[idx],
            clipStartBeat: workingMidi[idx][0]?.startBeat ?? 0,
            clipDurationBeats: workingMidi[idx][0]?.durationBeats ?? 0,
          }
        : {}),
    };
  });

  return { tracks: nextTracks, moved, appliedDeltaBeats };
}

/**
 * Inserts a new empty MIDI clip onto an empty grid slot on a track cleanly without overlapping existing clips.
 */
export function createEmptyMidiClipOnTrack(
  track: Track,
  rawStartBeat: number,
  rawDurationBeats: number,
  clipId: string = `mclip_empty_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
): { track: Track; clip: MidiClipData } {
  const startBeat = Math.max(0, Number(rawStartBeat.toFixed(6)));
  const durationBeats = Math.max(MIN_CLIP_SLIVER, Number(rawDurationBeats.toFixed(6)));
  const newClip: MidiClipData = {
    id: clipId,
    name: `${track.name || 'MIDI'} Clip`,
    startBeat,
    durationBeats,
    color: track.color,
  };
  const resolved = resolveNonOverlappingMidiClipsAndNotes(
    getTrackMidiClips(track),
    track.notes || [],
    newClip,
    []
  );
  const nextTrack: Track = {
    ...track,
    midiClips: resolved.clips,
    notes: resolved.notes,
    clipStartBeat: resolved.clips[0]?.startBeat ?? startBeat,
    clipDurationBeats: resolved.clips[0]?.durationBeats ?? durationBeats,
  };
  return { track: nextTrack, clip: newClip };
}

export type LoopDragMode = 'move' | 'resize-left' | 'resize-right';

/**
 * Updates the arrangement loop brace cleanly: dragging from the center translates the entire
 * [startBeat, endBeat] window while strictly preserving duration; dragging [ or ] resizes only that edge.
 */
export function computeUpdatedLoopRange(params: {
  mode: LoopDragMode;
  initialStartBeat: number;
  initialEndBeat: number;
  deltaBeats: number;
  snapStepBeats: number;
  minLengthBeats?: number;
}): { startBeat: number; endBeat: number } {
  const {
    mode,
    initialStartBeat,
    initialEndBeat,
    deltaBeats,
    snapStepBeats,
    minLengthBeats = 1,
  } = params;

  const minLen = Math.max(0.25, minLengthBeats);
  const safeInitStart = Math.max(0, initialStartBeat);
  const safeInitEnd = Math.max(safeInitStart + minLen, initialEndBeat);
  const loopLen = safeInitEnd - safeInitStart;
  const step = snapStepBeats > 0 ? snapStepBeats : 0;

  if (mode === 'move') {
    const rawStart = Math.max(0, safeInitStart + deltaBeats);
    const snappedStart =
      step > 0 ? Math.max(0, Math.round(rawStart / step) * step) : rawStart;
    const startBeat = Number(snappedStart.toFixed(6));
    const endBeat = Number((startBeat + loopLen).toFixed(6));
    return { startBeat, endBeat };
  }

  if (mode === 'resize-left') {
    const rawStart = Math.max(0, safeInitStart + deltaBeats);
    const snappedStart = step > 0 ? Math.round(rawStart / step) * step : rawStart;
    const clampedStart = Math.max(0, Math.min(safeInitEnd - minLen, snappedStart));
    return {
      startBeat: Number(clampedStart.toFixed(6)),
      endBeat: Number(safeInitEnd.toFixed(6)),
    };
  }

  const rawEnd = safeInitEnd + deltaBeats;
  const snappedEnd = step > 0 ? Math.round(rawEnd / step) * step : rawEnd;
  const clampedEnd = Math.max(safeInitStart + minLen, snappedEnd);
  return {
    startBeat: Number(safeInitStart.toFixed(6)),
    endBeat: Number(clampedEnd.toFixed(6)),
  };
}

export interface UnifiedGridSelection {
  trackIds: string[];
  primaryTrackId: string;
  startBeat: number;
  endBeat: number;
  isPointClick: boolean;
}

export interface GridClipSliceRef {
  trackId: string;
  clipId: string;
  clipKind: 'audio' | 'midi';
  startBeat: number;
  endBeat: number;
}

/**
 * Finds all audio/MIDI clip slices intersected by a continuous swept gridSelection.
 */
export function collectClipSlicesInGridRange(
  tracks: Track[],
  gridSelection: Pick<UnifiedGridSelection, 'trackIds' | 'startBeat' | 'endBeat'> | null
): GridClipSliceRef[] {
  if (!gridSelection) return [];
  const lo = Math.max(0, Math.min(gridSelection.startBeat, gridSelection.endBeat));
  const hi = Math.max(lo, Math.max(gridSelection.startBeat, gridSelection.endBeat));
  if (hi - lo < MIN_CLIP_SLIVER) return [];
  const trackIdSet = new Set(gridSelection.trackIds);
  const slices: GridClipSliceRef[] = [];

  for (const trk of tracks) {
    if (!trackIdSet.has(trk.id)) continue;
    for (const c of getTrackAudioClips(trk)) {
      const cStart = c.startBeat;
      const cEnd = c.startBeat + Math.max(0.05, c.durationBeats);
      const interStart = Math.max(lo, cStart);
      const interEnd = Math.min(hi, cEnd);
      if (interEnd - interStart >= MIN_CLIP_SLIVER) {
        slices.push({
          trackId: trk.id,
          clipId: c.id,
          clipKind: 'audio',
          startBeat: Number(interStart.toFixed(6)),
          endBeat: Number(interEnd.toFixed(6)),
        });
      }
    }
    for (const c of getTrackMidiClips(trk)) {
      const cStart = c.startBeat;
      const cEnd = c.startBeat + Math.max(0.05, c.durationBeats);
      const interStart = Math.max(lo, cStart);
      const interEnd = Math.min(hi, cEnd);
      if (interEnd - interStart >= MIN_CLIP_SLIVER) {
        slices.push({
          trackId: trk.id,
          clipId: c.id,
          clipKind: 'midi',
          startBeat: Number(interStart.toFixed(6)),
          endBeat: Number(interEnd.toFixed(6)),
        });
      }
    }
  }
  return slices;
}

/**
 * Pure resolver for unified up/down/left/right selection across user tracks.
 * Any moved drag always preserves the exact continuous swept rectangle across blank space,
 * track rows, and partial/whole clips without collapsing onto only an intersected clip slice.
 */
export function resolveUnifiedDragSelection(params: {
  tracks: Track[];
  startRowIdx: number;
  currentRowIdx: number;
  startBeat: number;
  currentBeat: number;
  snapStepBeats: number;
  hasMoved: boolean;
  additive?: boolean;
  existingSelectedClips?: SelectedClipRef[];
}): {
  selectedClips: SelectedClipRef[];
  gridSelection: UnifiedGridSelection | null;
  partialSelection: {
    trackId: string;
    clipId: string;
    clipKind: 'audio' | 'midi';
    startBeat: number;
    endBeat: number;
  } | null;
} {
  const {
    tracks,
    startRowIdx,
    currentRowIdx,
    startBeat,
    currentBeat,
    snapStepBeats,
    hasMoved,
    additive = false,
    existingSelectedClips = [],
  } = params;

  if (!tracks || tracks.length === 0) {
    return {
      selectedClips: additive ? existingSelectedClips : [],
      gridSelection: null,
      partialSelection: null,
    };
  }

  const safeStep = Math.max(1 / 16384, snapStepBeats || 0.25);
  const clampedStartRow = Math.max(0, Math.min(tracks.length - 1, startRowIdx));
  const clampedCurrentRow = Math.max(0, Math.min(tracks.length - 1, currentRowIdx));

  if (!hasMoved) {
    const trk = tracks[clampedStartRow];
    const colStart = Math.max(0, Math.floor(Math.max(0, startBeat) / safeStep) * safeStep);
    return {
      selectedClips: additive ? existingSelectedClips : [],
      gridSelection: {
        trackIds: [trk.id],
        primaryTrackId: trk.id,
        startBeat: Number(colStart.toFixed(10)),
        endBeat: Number((colStart + safeStep).toFixed(10)),
        isPointClick: true,
      },
      partialSelection: null,
    };
  }

  const r0 = Math.min(clampedStartRow, clampedCurrentRow);
  const r1 = Math.max(clampedStartRow, clampedCurrentRow);
  const loBeat = Math.max(0, Math.min(startBeat, currentBeat));
  const hiBeat = Math.max(loBeat, Math.max(startBeat, currentBeat));
  const spannedTrackIds = tracks.slice(r0, r1 + 1).map((t) => t.id);
  const spanBeats = hiBeat - loBeat;
  const effectiveEndBeat = spanBeats >= Math.min(0.05, safeStep * 0.25) ? hiBeat : loBeat + safeStep;

  return {
    selectedClips: additive ? existingSelectedClips : [],
    gridSelection: {
      trackIds: spannedTrackIds,
      primaryTrackId: spannedTrackIds[0],
      startBeat: Number(loBeat.toFixed(10)),
      endBeat: Number(effectiveEndBeat.toFixed(10)),
      isPointClick: false,
    },
    partialSelection: null,
  };
}

/**
 * Immutably reorders a track up, down, or to an explicit target index inside the track list.
 * Returns the original array reference if no move occurred.
 */
export function reorderTracksInList(
  tracks: Track[],
  trackId: string,
  directionOrIndex: 'up' | 'down' | number
): Track[] {
  if (!Array.isArray(tracks) || tracks.length <= 1) return tracks;
  const fromIdx = tracks.findIndex((t) => t.id === trackId);
  if (fromIdx === -1) return tracks;

  const rawTarget =
    directionOrIndex === 'up'
      ? fromIdx - 1
      : directionOrIndex === 'down'
      ? fromIdx + 1
      : Math.trunc(directionOrIndex);
  const toIdx = Math.max(0, Math.min(tracks.length - 1, rawTarget));
  if (toIdx === fromIdx) return tracks;

  const next = [...tracks];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}

/**
 * Determines whether horizontal scrolling has reached near the right end of a timeline
 * or Piano Roll canvas and should automatically extend total bars.
 */
export function shouldAutoExtendHorizontalBars(params: {
  worldScrollLeftPx: number;
  viewportWidthPx: number;
  worldTotalWidthPx: number;
  thresholdPx?: number;
}): boolean {
  const { worldScrollLeftPx, viewportWidthPx, worldTotalWidthPx, thresholdPx = 220 } = params;
  if (worldTotalWidthPx <= viewportWidthPx + 24) return false;
  if (worldScrollLeftPx <= 8) return false;
  return worldScrollLeftPx + viewportWidthPx >= worldTotalWidthPx - Math.max(80, thresholdPx);
}

export interface AudioClipLoopSegment {
  index: number;
  startBeatOffset: number;
  durationBeats: number;
  endFrac: number;
}

export interface AudioClipLoopLayout {
  isLooped: boolean;
  cycleBeats: number;
  cycleCount: number;
  seamBeats: number[];
  segments: AudioClipLoopSegment[];
}

/**
 * Computes visual & playback repetition segments for an audio or MIDI clip expanded
 * past its source cycle length (`sourceDurationBeats`).
 */
export function computeAudioClipLoopLayout(
  durationBeats: number,
  sourceDurationBeats?: number
): AudioClipLoopLayout {
  const safeDur = Math.max(0.05, Number.isFinite(durationBeats) ? durationBeats : 4);
  if (
    !sourceDurationBeats ||
    !Number.isFinite(sourceDurationBeats) ||
    sourceDurationBeats <= 0.05 ||
    safeDur <= sourceDurationBeats + 0.02
  ) {
    return {
      isLooped: false,
      cycleBeats: safeDur,
      cycleCount: 1,
      seamBeats: [],
      segments: [
        {
          index: 0,
          startBeatOffset: 0,
          durationBeats: safeDur,
          endFrac: 1,
        },
      ],
    };
  }

  const cycleBeats = Math.max(0.25, sourceDurationBeats);
  const segments: AudioClipLoopSegment[] = [];
  const seamBeats: number[] = [];
  let offset = 0;
  let index = 0;

  while (offset < safeDur - 1e-4 && index < 256) {
    const segDur = Math.min(cycleBeats, safeDur - offset);
    if (segDur <= 0.01) break;
    if (index > 0) {
      seamBeats.push(Number(offset.toFixed(6)));
    }
    segments.push({
      index,
      startBeatOffset: Number(offset.toFixed(6)),
      durationBeats: Number(segDur.toFixed(6)),
      endFrac: Math.max(0.01, Math.min(1, segDur / cycleBeats)),
    });
    offset += cycleBeats;
    index += 1;
  }

  if (segments.length === 0) {
    return {
      isLooped: false,
      cycleBeats: safeDur,
      cycleCount: 1,
      seamBeats: [],
      segments: [{ index: 0, startBeatOffset: 0, durationBeats: safeDur, endFrac: 1 }],
    };
  }

  return {
    isLooped: segments.length > 1 || safeDur > cycleBeats + 0.02,
    cycleBeats,
    cycleCount: segments.length,
    seamBeats,
    segments,
  };
}

/**
 * Computes updated trim/loop parameters when resizing an audio clip edge.
 * Expanding past full source sample bounds preserves `[trimStart..trimEnd]` and
 * sets `sourceDurationBeats` so the clip loops/duplicates seamlessly instead of
 * stretching empty space or freezing at `trimEnd = 1`.
 */
export function expandAudioClipForResize(params: {
  clip: Pick<AudioClipData, 'trimStart' | 'trimEnd' | 'sourceDurationBeats'>;
  edge: 'left' | 'right';
  initialStartBeat: number;
  initialDurationBeats: number;
  initialTrimStart: number;
  initialTrimEnd: number;
  desiredStartBeat: number;
  desiredDurationBeats: number;
}): {
  startBeat: number;
  durationBeats: number;
  trimStart: number;
  trimEnd: number;
  sourceDurationBeats?: number;
} {
  const {
    clip,
    edge,
    initialStartBeat,
    initialDurationBeats,
    initialTrimStart,
    initialTrimEnd,
    desiredStartBeat,
    desiredDurationBeats,
  } = params;

  const initDur = Math.max(0.25, initialDurationBeats);
  const nextDur = Math.max(0.25, desiredDurationBeats);
  const nextStart = Math.max(0, desiredStartBeat);
  const trimA = Math.max(0, Math.min(0.98, initialTrimStart));
  const trimB = Math.max(trimA + 0.02, Math.min(1, initialTrimEnd));
  const baseTrimSpan = Math.max(0.02, trimB - trimA);
  const existingCycle =
    clip.sourceDurationBeats && clip.sourceDurationBeats > 0.05
      ? clip.sourceDurationBeats
      : undefined;

  if (edge === 'right') {
    const fullCycleDur =
      existingCycle ?? initDur * ((1 - trimA) / baseTrimSpan);

    if (nextDur > fullCycleDur + 0.02) {
      return {
        startBeat: nextStart,
        durationBeats: Number(nextDur.toFixed(6)),
        trimStart: trimA,
        trimEnd: existingCycle ? trimB : 1,
        sourceDurationBeats: Number(fullCycleDur.toFixed(6)),
      };
    }

    const ratioToFull = nextDur / Math.max(0.05, fullCycleDur);
    const nextTrimEnd = existingCycle
      ? Math.max(trimA + 0.02, Math.min(1, trimA + baseTrimSpan * ratioToFull))
      : Math.max(trimA + 0.02, Math.min(1, trimA + (1 - trimA) * ratioToFull));
    return {
      startBeat: nextStart,
      durationBeats: Number(nextDur.toFixed(6)),
      trimStart: trimA,
      trimEnd: Number(nextTrimEnd.toFixed(6)),
      sourceDurationBeats:
        existingCycle && nextDur >= existingCycle - 0.02 ? existingCycle : undefined,
    };
  }

  // Left edge resize / expansion
  const fullCycleDur = existingCycle ?? initDur * (trimB / baseTrimSpan);
  if (nextDur > fullCycleDur + 0.02) {
    return {
      startBeat: Number(nextStart.toFixed(6)),
      durationBeats: Number(nextDur.toFixed(6)),
      trimStart: existingCycle ? trimA : 0,
      trimEnd: trimB,
      sourceDurationBeats: Number(fullCycleDur.toFixed(6)),
    };
  }

  const ratioToFull = nextDur / Math.max(0.05, fullCycleDur);
  const nextTrimStart = existingCycle
    ? Math.max(0, Math.min(trimB - 0.02, trimB - baseTrimSpan * ratioToFull))
    : Math.max(0, Math.min(trimB - 0.02, trimB - trimB * ratioToFull));
  return {
    startBeat: Number(nextStart.toFixed(6)),
    durationBeats: Number(nextDur.toFixed(6)),
    trimStart: Number(nextTrimStart.toFixed(6)),
    trimEnd: trimB,
    sourceDurationBeats:
      existingCycle && nextDur >= existingCycle - 0.02 ? existingCycle : undefined,
  };
}

/**
 * Expands or trims a MIDI clip and duplicates its base pattern notes cyclically across
 * the expanded clip span while leaving other clips' notes on the same track untouched.
 */
export function expandMidiClipWithNotes(params: {
  clip: MidiClipData;
  allNotes: MidiNote[];
  edge: 'left' | 'right';
  initialStartBeat: number;
  initialDurationBeats: number;
  nextStartBeat: number;
  nextDurationBeats: number;
  uidPrefix?: string;
}): {
  updatedClip: MidiClipData;
  updatedNotes: MidiNote[];
} {
  const {
    clip,
    allNotes,
    edge,
    initialStartBeat,
    initialDurationBeats,
    nextStartBeat,
    nextDurationBeats,
    uidPrefix = 'rep',
  } = params;

  const safeNextStart = Math.max(0, Number(nextStartBeat.toFixed(6)));
  const safeNextDur = Math.max(0.25, Number(nextDurationBeats.toFixed(6)));
  const safeNextEnd = Number((safeNextStart + safeNextDur).toFixed(6));

  const initStart = Math.max(0, initialStartBeat);
  const initDur = Math.max(0.25, initialDurationBeats);
  const memDur = Math.max(
    0.25,
    clip.memoryDurationBeats && clip.memoryDurationBeats > 0.05
      ? clip.memoryDurationBeats
      : clip.sourceDurationBeats && clip.sourceDurationBeats > 0.05
      ? clip.sourceDurationBeats
      : initDur
  );

  const curStart = clip.startBeat;
  const curEnd = clip.startBeat + Math.max(0.05, clip.durationBeats);

  const memOrigin =
    clip.memoryOriginBeat !== undefined
      ? clip.memoryOriginBeat
      : edge === 'right'
      ? initStart
      : Math.max(0, initStart + initDur - memDur);

  const curClipNotes = allNotes.filter(
    (n) => n.startBeat >= curStart - EPS && n.startBeat < curEnd - EPS
  );

  // Build / reconcile full relative note memory across [0 .. memDur)
  let mergedArchive: Array<{ note: MidiNote; relBeat: number }> = [];
  if (clip.archivedNotes && clip.archivedNotes.length > 0) {
    const winRelStart = Math.max(0, Number((curStart - memOrigin).toFixed(6)));
    const winRelEnd = Math.min(memDur, Number((curEnd - memOrigin).toFixed(6)));
    const insideCurWindowNotes = curClipNotes
      .filter((n) => n.startBeat >= memOrigin - EPS && n.startBeat < memOrigin + memDur - EPS)
      .map((n) => ({
        note: n,
        relBeat: Math.max(0, Number((n.startBeat - memOrigin).toFixed(6))),
      }));

    // Keep archived notes outside the currently visible portion [winRelStart, winRelEnd)
    // AND keep any boundary-crossing notes whose startBeat preceded winRelStart or exceeded winRelEnd intact
    const keptOutsideArchive: Array<{ note: MidiNote; relBeat: number }> = [];
    const preservedBoundaryMatches = new Set<number>();

    for (const an of clip.archivedNotes) {
      const anStart = an.startBeat;
      const anEnd = an.startBeat + Math.max(0.05, an.durationBeats);
      if (anStart < winRelStart - EPS) {
        // Started before visible left edge (either outside left or clipped at curStart)
        if (anEnd > winRelStart + EPS) {
          const clippedIdx = insideCurWindowNotes.findIndex(
            (cn, idx) =>
              !preservedBoundaryMatches.has(idx) &&
              cn.note.pitch === an.pitch &&
              Math.abs(cn.relBeat - winRelStart) <= 0.02
          );
          if (clippedIdx >= 0) preservedBoundaryMatches.add(clippedIdx);
        }
        keptOutsideArchive.push({
          note: { ...an, startBeat: Number((memOrigin + anStart).toFixed(6)) },
          relBeat: anStart,
        });
      } else if (anStart >= winRelEnd - EPS) {
        // Starts after visible right edge
        keptOutsideArchive.push({
          note: { ...an, startBeat: Number((memOrigin + anStart).toFixed(6)) },
          relBeat: anStart,
        });
      } else if (anEnd > winRelEnd + EPS) {
        // Started inside visible window but extended past visible right edge
        const clippedIdx = insideCurWindowNotes.findIndex(
          (cn, idx) =>
            !preservedBoundaryMatches.has(idx) &&
            cn.note.pitch === an.pitch &&
            Math.abs(cn.relBeat - anStart) <= 0.02 &&
            cn.relBeat + cn.note.durationBeats >= winRelEnd - 0.02
        );
        if (clippedIdx >= 0) {
          preservedBoundaryMatches.add(clippedIdx);
          keptOutsideArchive.push({
            note: {
              ...insideCurWindowNotes[clippedIdx].note,
              durationBeats: an.durationBeats,
              startBeat: Number((memOrigin + anStart).toFixed(6)),
            },
            relBeat: anStart,
          });
        }
      }
    }

    const activeInside = insideCurWindowNotes.filter((_, idx) => !preservedBoundaryMatches.has(idx));
    mergedArchive = [...keptOutsideArchive, ...activeInside].sort((a, b) => a.relBeat - b.relBeat || a.note.pitch - b.note.pitch);
  } else {
    mergedArchive = curClipNotes
      .filter((n) => n.startBeat >= memOrigin - EPS && n.startBeat < memOrigin + memDur - EPS)
      .map((n) => ({
        note: n,
        relBeat: Math.max(0, Number((n.startBeat - memOrigin).toFixed(6))),
      }))
      .sort((a, b) => a.relBeat - b.relBeat || a.note.pitch - b.note.pitch);
  }

  // Strip current clip notes and anything overlapping our target span on the same track
  const preservedNotes = allNotes.filter((n) => {
    const inCur = n.startBeat >= curStart - EPS && n.startBeat < curEnd - EPS;
    const inNext = n.startBeat >= safeNextStart - EPS && n.startBeat < safeNextEnd - EPS;
    return !inCur && !inNext;
  });

  const tiledNotes: MidiNote[] = [];
  if (mergedArchive.length > 0) {
    const firstCycleIdx = Math.floor((safeNextStart - memOrigin - EPS) / memDur);
    const lastCycleIdx = Math.ceil((safeNextEnd - memOrigin - EPS) / memDur) - 1;
    const clampedLastIdx = Math.min(firstCycleIdx + 256, lastCycleIdx);

    for (let k = firstCycleIdx; k <= clampedLastIdx; k++) {
      const cycleStart = memOrigin + k * memDur;
      for (let idx = 0; idx < mergedArchive.length; idx++) {
        const { note: srcNote, relBeat } = mergedArchive[idx];
        const absStart = Number((cycleStart + relBeat).toFixed(6));
        const noteDur = Math.max(0.05, srcNote.durationBeats);
        const absEnd = absStart + noteDur;

        // If a boundary-crossing note started before safeNextStart and extends into [safeNextStart, safeNextEnd), preserve its tail
        if (absStart < safeNextStart - EPS) {
          if (absEnd > safeNextStart + EPS && absStart < safeNextEnd - EPS) {
            const visibleEnd = Math.min(absEnd, safeNextEnd);
            const clippedDur = Math.max(0.05, visibleEnd - safeNextStart);
            tiledNotes.push({
              ...srcNote,
              id: k === 0 ? `${srcNote.id}_clipL` : `${srcNote.id}_${uidPrefix}_c${k}_${idx}`,
              startBeat: safeNextStart,
              durationBeats: Number(clippedDur.toFixed(6)),
            });
          }
          continue;
        }
        if (absStart >= safeNextEnd - EPS) continue;

        const maxDur = Math.max(0.05, safeNextEnd - absStart);
        const clippedDur = Math.min(noteDur, maxDur);
        const isOriginalInstance = k === 0;
        tiledNotes.push({
          ...srcNote,
          id: isOriginalInstance ? srcNote.id : `${srcNote.id}_${uidPrefix}_c${k}_${idx}`,
          startBeat: Math.max(0, absStart),
          durationBeats: Number(clippedDur.toFixed(6)),
        });
      }
    }
  }

  const nextArchivedNotes: MidiNote[] = mergedArchive.map(({ note, relBeat }) => ({
    ...note,
    startBeat: Number(relBeat.toFixed(6)),
  }));

  const spansBeyondOriginEnd = safeNextEnd > memOrigin + memDur + 0.02 || safeNextStart < memOrigin - 0.02;
  const nextSourceDuration =
    spansBeyondOriginEnd || safeNextDur > memDur + 0.02
      ? Number(memDur.toFixed(6))
      : clip.sourceDurationBeats && safeNextDur <= clip.sourceDurationBeats + 0.02
      ? clip.sourceDurationBeats
      : undefined;

  const updatedClip: MidiClipData = {
    ...clip,
    startBeat: safeNextStart,
    durationBeats: safeNextDur,
    memoryOriginBeat: Number(memOrigin.toFixed(6)),
    memoryDurationBeats: Number(memDur.toFixed(6)),
    archivedNotes: nextArchivedNotes,
    ...(nextSourceDuration ? { sourceDurationBeats: nextSourceDuration } : { sourceDurationBeats: undefined }),
  };

  const updatedNotes = [...preservedNotes, ...tiledNotes].sort((a, b) => a.startBeat - b.startBeat);
  return { updatedClip, updatedNotes };
}

/**
 * Extracts and moves all clip slices intersected by a unified grid/marquee selection
 * by `(deltaBeats, deltaTrackIdx)` (or onto `targetTrackIdOverride`), returning the
 * updated tracks AND shifted `nextGridSelection` so consecutive drags or Arrow key nudges
 * stay locked to the moved portion(s).
 */
export function moveGridSlicesByDelta(params: {
  tracks: Track[];
  gridSelection: UnifiedGridSelection;
  slices: GridClipSliceRef[];
  deltaBeats: number;
  deltaTrackIdx: number;
  visibleTrackIds?: string[];
  targetTrackIdOverride?: string | '__new__';
  copyOnly?: boolean;
  uidPrefix?: string;
}): {
  tracks: Track[];
  nextGridSelection: UnifiedGridSelection;
  movedSlices: GridClipSliceRef[];
  movedClipRefs: SelectedClipRef[];
  appliedDeltaBeats: number;
} {
  const {
    tracks,
    gridSelection,
    slices,
    deltaBeats,
    deltaTrackIdx,
    visibleTrackIds,
    targetTrackIdOverride,
    copyOnly = false,
    uidPrefix = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
  } = params;

  const orderedVisibleIds =
    visibleTrackIds && visibleTrackIds.length > 0
      ? visibleTrackIds.filter((id) => tracks.some((t) => t.id === id))
      : tracks.filter((t) => !t.isGroup && t.type !== 'group' && t.type !== 'return').map((t) => t.id);

  const minSelBeat = Math.min(gridSelection.startBeat, gridSelection.endBeat);
  const appliedDeltaBeats = Math.max(-minSelBeat, deltaBeats);

  if (
    slices.length === 0 &&
    !targetTrackIdOverride &&
    (Math.abs(appliedDeltaBeats) > 1e-6 || deltaTrackIdx !== 0)
  ) {
    // Shift empty grid highlight cleanly when navigating empty grid cells
    let nextTrackIds = gridSelection.trackIds;
    if (deltaTrackIdx !== 0 && orderedVisibleIds.length > 0) {
      nextTrackIds = gridSelection.trackIds.map((tid) => {
        const idx = orderedVisibleIds.indexOf(tid);
        if (idx === -1) return tid;
        const clamped = Math.max(0, Math.min(orderedVisibleIds.length - 1, idx + deltaTrackIdx));
        return orderedVisibleIds[clamped];
      });
    }
    return {
      tracks,
      nextGridSelection: {
        ...gridSelection,
        trackIds: Array.from(new Set(nextTrackIds)),
        primaryTrackId: nextTrackIds[0] || gridSelection.primaryTrackId,
        startBeat: Math.max(0, Number((gridSelection.startBeat + appliedDeltaBeats).toFixed(6))),
        endBeat: Math.max(0.05, Number((gridSelection.endBeat + appliedDeltaBeats).toFixed(6))),
      },
      movedSlices: [],
      movedClipRefs: [],
      appliedDeltaBeats,
    };
  }

  if (slices.length === 0) {
    return {
      tracks,
      nextGridSelection: gridSelection,
      movedSlices: [],
      movedClipRefs: [],
      appliedDeltaBeats: 0,
    };
  }

  const workingAudio = tracks.map((t) => [...getTrackAudioClips(t)]);
  const workingMidi = tracks.map((t) => [...getTrackMidiClips(t)]);
  const workingNotes = tracks.map((t) => [...(t.notes || [])]);
  const touchedAudio = new Set<number>();
  const touchedMidi = new Set<number>();

  interface PendingSliceMove {
    srcTrackIdx: number;
    destTrackIdx: number;
    clipKind: 'audio' | 'midi';
    extractedAudio?: AudioClipData;
    extractedMidi?: MidiClipData;
    extractedNotes?: MidiNote[];
  }

  const pending: PendingSliceMove[] = [];
  const newTracksToAppend: Track[] = [];
  let seq = 0;

  const resolveDestTrackIdx = (srcTrackIdx: number, clipKind: 'audio' | 'midi'): number => {
    if (targetTrackIdOverride && targetTrackIdOverride !== '__new__') {
      const explicitIdx = tracks.findIndex((t) => t.id === targetTrackIdOverride);
      if (explicitIdx !== -1) return explicitIdx;
    }
    if (deltaTrackIdx === 0) return srcTrackIdx;
    const srcTrack = tracks[srcTrackIdx];
    const visIdx = orderedVisibleIds.indexOf(srcTrack.id);
    const isCompatible = (dest: Track) => {
      if (dest.isGroup || dest.type === 'group' || dest.type === 'return') return false;
      if (clipKind === 'audio') {
        const isBlankEmptyMidi =
          dest.type === 'midi' &&
          (!dest.notes || dest.notes.length === 0) &&
          (!dest.instrumentType || dest.instrumentType === 'empty' || dest.instrumentType === 'none');
        return dest.type === 'audio' || getTrackAudioClips(dest).length > 0 || isBlankEmptyMidi;
      }
      return dest.type === 'midi';
    };

    if (visIdx !== -1) {
      const dir = Math.sign(deltaTrackIdx);
      const wantedVisIdx = visIdx + deltaTrackIdx;
      if (wantedVisIdx >= 0 && wantedVisIdx < orderedVisibleIds.length) {
        const candIdx = tracks.findIndex((t) => t.id === orderedVisibleIds[wantedVisIdx]);
        if (candIdx !== -1 && isCompatible(tracks[candIdx])) return candIdx;
      }
      let scan = visIdx + dir;
      while (scan >= 0 && scan < orderedVisibleIds.length) {
        const candIdx = tracks.findIndex((t) => t.id === orderedVisibleIds[scan]);
        if (candIdx !== -1 && isCompatible(tracks[candIdx])) return candIdx;
        scan += dir;
      }
    }
    return srcTrackIdx;
  };

  for (const slice of slices) {
    const srcIdx = tracks.findIndex((t) => t.id === slice.trackId);
    if (srcIdx === -1) continue;
    seq += 1;

    if (slice.clipKind === 'audio') {
      const clip = workingAudio[srcIdx].find((c) => c.id === slice.clipId);
      if (!clip) continue;
      const sliced = sliceAudioClipRange(clip, slice.startBeat, slice.endBeat);
      if (!sliced) continue;
      if (!copyOnly) {
        workingAudio[srcIdx] = workingAudio[srcIdx].flatMap((c) =>
          c.id === clip.id
            ? ([sliced.leftRemainder, sliced.rightRemainder].filter(Boolean) as AudioClipData[])
            : [c]
        );
        touchedAudio.add(srcIdx);
      }
      const movedClip: AudioClipData = {
        ...sliced.extracted,
        id: `aclip_g_${uidPrefix}_${seq}`,
        startBeat: Math.max(0, Number((sliced.extracted.startBeat + appliedDeltaBeats).toFixed(6))),
      };
      pending.push({
        srcTrackIdx: srcIdx,
        destTrackIdx:
          targetTrackIdOverride === '__new__' ? -1 : resolveDestTrackIdx(srcIdx, 'audio'),
        clipKind: 'audio',
        extractedAudio: movedClip,
      });
    } else {
      const clip = workingMidi[srcIdx].find((c) => c.id === slice.clipId);
      if (!clip) continue;
      const sliced = sliceMidiClipAndNotes(clip, workingNotes[srcIdx], slice.startBeat, slice.endBeat);
      if (!sliced) continue;
      if (!copyOnly) {
        workingMidi[srcIdx] = workingMidi[srcIdx].flatMap((c) =>
          c.id === clip.id
            ? ([sliced.leftClip, sliced.rightClip].filter(Boolean) as MidiClipData[])
            : [c]
        );
        workingNotes[srcIdx] = sliced.remainingNotes;
        touchedMidi.add(srcIdx);
      }
      const movedClip: MidiClipData = {
        ...sliced.extractedClip,
        id: `mclip_g_${uidPrefix}_${seq}`,
        startBeat: Math.max(0, Number((sliced.extractedClip.startBeat + appliedDeltaBeats).toFixed(6))),
        ...(sliced.extractedClip.memoryOriginBeat !== undefined
          ? {
              memoryOriginBeat: Number(
                (sliced.extractedClip.memoryOriginBeat + appliedDeltaBeats).toFixed(6)
              ),
            }
          : {}),
      };
      const movedNotes: MidiNote[] = sliced.extractedNotes.map((n, nIdx) => ({
        ...n,
        id: `${n.id}_g_${seq}_${nIdx}`,
        startBeat: Math.max(0, Number((n.startBeat + appliedDeltaBeats).toFixed(6))),
      }));
      pending.push({
        srcTrackIdx: srcIdx,
        destTrackIdx:
          targetTrackIdOverride === '__new__' ? -1 : resolveDestTrackIdx(srcIdx, 'midi'),
        clipKind: 'midi',
        extractedMidi: movedClip,
        extractedNotes: movedNotes,
      });
    }
  }

  if (pending.length === 0) {
    return {
      tracks,
      nextGridSelection: gridSelection,
      movedSlices: [],
      movedClipRefs: [],
      appliedDeltaBeats: 0,
    };
  }

  const movedSlices: GridClipSliceRef[] = [];
  const movedClipRefs: SelectedClipRef[] = [];
  const destTrackIds = new Set<string>();

  for (const item of pending) {
    if (item.destTrackIdx === -1) {
      const srcTrk = tracks[item.srcTrackIdx];
      const newTrkId = `trk_${item.clipKind}_sl_${uidPrefix}_${newTracksToAppend.length + 1}`;
      if (item.clipKind === 'audio' && item.extractedAudio) {
        newTracksToAppend.push({
          ...srcTrk,
          id: newTrkId,
          name: `${tracks.length + newTracksToAppend.length + 1} ${item.extractedAudio.name.replace(/\.[^/.]+$/, '')} (Slice)`,
          type: 'audio',
          notes: [],
          midiClips: undefined,
          ...buildAudioClipUpdates([item.extractedAudio]),
        });
        movedSlices.push({
          trackId: newTrkId,
          clipId: item.extractedAudio.id,
          clipKind: 'audio',
          startBeat: item.extractedAudio.startBeat,
          endBeat: item.extractedAudio.startBeat + item.extractedAudio.durationBeats,
        });
        movedClipRefs.push({ trackId: newTrkId, clipId: item.extractedAudio.id, clipKind: 'audio' });
        destTrackIds.add(newTrkId);
      } else if (item.clipKind === 'midi' && item.extractedMidi) {
        newTracksToAppend.push({
          ...srcTrk,
          id: newTrkId,
          name: `${tracks.length + newTracksToAppend.length + 1} ${item.extractedMidi.name || srcTrk.name} (Slice)`,
          audioClip: undefined,
          audioClips: undefined,
          midiClips: [item.extractedMidi],
          notes: item.extractedNotes || [],
          clipStartBeat: item.extractedMidi.startBeat,
          clipDurationBeats: item.extractedMidi.durationBeats,
        });
        movedSlices.push({
          trackId: newTrkId,
          clipId: item.extractedMidi.id,
          clipKind: 'midi',
          startBeat: item.extractedMidi.startBeat,
          endBeat: item.extractedMidi.startBeat + item.extractedMidi.durationBeats,
        });
        movedClipRefs.push({ trackId: newTrkId, clipId: item.extractedMidi.id, clipKind: 'midi' });
        destTrackIds.add(newTrkId);
      }
      continue;
    }

    const destIdx = item.destTrackIdx;
    const destId = tracks[destIdx].id;
    destTrackIds.add(destId);

    if (item.clipKind === 'audio' && item.extractedAudio) {
      workingAudio[destIdx] = resolveNonOverlappingAudioClips(
        workingAudio[destIdx],
        item.extractedAudio
      );
      touchedAudio.add(destIdx);
      movedSlices.push({
        trackId: destId,
        clipId: item.extractedAudio.id,
        clipKind: 'audio',
        startBeat: item.extractedAudio.startBeat,
        endBeat: item.extractedAudio.startBeat + item.extractedAudio.durationBeats,
      });
      movedClipRefs.push({ trackId: destId, clipId: item.extractedAudio.id, clipKind: 'audio' });
    } else if (item.clipKind === 'midi' && item.extractedMidi) {
      const res = resolveNonOverlappingMidiClipsAndNotes(
        workingMidi[destIdx],
        workingNotes[destIdx],
        item.extractedMidi,
        item.extractedNotes || []
      );
      workingMidi[destIdx] = res.clips;
      workingNotes[destIdx] = res.notes;
      touchedMidi.add(destIdx);
      movedSlices.push({
        trackId: destId,
        clipId: item.extractedMidi.id,
        clipKind: 'midi',
        startBeat: item.extractedMidi.startBeat,
        endBeat: item.extractedMidi.startBeat + item.extractedMidi.durationBeats,
      });
      movedClipRefs.push({ trackId: destId, clipId: item.extractedMidi.id, clipKind: 'midi' });
    }
  }

  const updatedTracks = tracks.map((trk, idx) => {
    const aChanged = touchedAudio.has(idx);
    const mChanged = touchedMidi.has(idx);
    if (!aChanged && !mChanged) return trk;
    const isBlankTargetForAudio =
      aChanged &&
      trk.type === 'midi' &&
      (!trk.notes || trk.notes.length === 0) &&
      (!trk.instrumentType || trk.instrumentType === 'empty' || trk.instrumentType === 'none');
    return {
      ...trk,
      ...(isBlankTargetForAudio ? { midiClips: [] } : {}),
      ...(aChanged
        ? {
            sampleBufferId: trk.sampleBufferId || workingAudio[idx][0]?.bufferId,
            ...buildAudioClipUpdates(workingAudio[idx]),
          }
        : {}),
      ...(mChanged
        ? {
            midiClips: workingMidi[idx],
            notes: workingNotes[idx],
            clipStartBeat: workingMidi[idx][0]?.startBeat ?? trk.clipStartBeat ?? 0,
            clipDurationBeats: workingMidi[idx][0]?.durationBeats ?? trk.clipDurationBeats ?? 0,
          }
        : {}),
    };
  });

  const nextTrackIdList = Array.from(destTrackIds);
  const nextGridSelection: UnifiedGridSelection = {
    trackIds: nextTrackIdList.length > 0 ? nextTrackIdList : gridSelection.trackIds,
    primaryTrackId: nextTrackIdList[0] || gridSelection.primaryTrackId,
    startBeat: Math.max(0, Number((gridSelection.startBeat + appliedDeltaBeats).toFixed(6))),
    endBeat: Math.max(0.05, Number((gridSelection.endBeat + appliedDeltaBeats).toFixed(6))),
    isPointClick: false,
  };

  return {
    tracks: [...updatedTracks, ...newTracksToAppend],
    nextGridSelection,
    movedSlices,
    movedClipRefs,
    appliedDeltaBeats,
  };
}

/**
 * Resolves the beat bounds and eligible non-group/non-return tracks that have empty space
 * across a unified grid/marquee selection so right-click can offer "Insert MIDI Clip".
 */
export function getEmptyTracksInGridRange(
  tracks: Track[],
  gridSelection: UnifiedGridSelection,
  contextTrackId?: string
): {
  startBeat: number;
  endBeat: number;
  durationBeats: number;
  emptyTracks: Track[];
} {
  const startBeat = Math.max(0, Number(Math.min(gridSelection.startBeat, gridSelection.endBeat).toFixed(6)));
  const endBeat = Math.max(startBeat, Number(Math.max(gridSelection.startBeat, gridSelection.endBeat).toFixed(6)));
  const durationBeats = Number(Math.max(MIN_CLIP_SLIVER, endBeat - startBeat).toFixed(6));

  const candidateIds =
    contextTrackId && !gridSelection.trackIds.includes(contextTrackId)
      ? [contextTrackId]
      : gridSelection.trackIds;

  const overlapMargin = Math.min(0.05, Math.max(0.005, (endBeat - startBeat) * 0.1));
  const emptyTracks: Track[] = [];
  for (const tid of candidateIds) {
    const trk = tracks.find((t) => t.id === tid);
    if (!trk) continue;
    if (trk.type === 'group' || trk.isGroup || trk.type === 'return') continue;
    const hasAudio = getTrackAudioClips(trk).some((ac) => {
      const dur = Math.max(MIN_CLIP_SLIVER, ac.durationBeats ?? 4);
      return ac.startBeat < endBeat - overlapMargin && ac.startBeat + dur > startBeat + overlapMargin;
    });
    const hasMidi = getTrackMidiClips(trk).some((mc) => {
      const dur = Math.max(MIN_CLIP_SLIVER, mc.durationBeats ?? 4);
      return mc.startBeat < endBeat - overlapMargin && mc.startBeat + dur > startBeat + overlapMargin;
    });
    if (!hasAudio && !hasMidi) {
      emptyTracks.push(trk);
    }
  }

  return {
    startBeat,
    endBeat,
    durationBeats,
    emptyTracks,
  };
}
