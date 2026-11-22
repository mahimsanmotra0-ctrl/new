/**
 * Pure viewport culling & spatial lookup utilities for 60 FPS timelines and piano rolls.
 * Allows mounting only on-screen tracks, clips, pitch rows, notes, and velocity stems
 * while keeping marquee drag, clip drop targeting, and cursor-anchored zoom exact.
 */

export interface VisibleTrackRangeResult {
  startIndex: number;
  endIndex: number;
  topSpacerPx: number;
  bottomSpacerPx: number;
  totalHeightPx: number;
  offsets: number[];
}

export function computeVisibleTrackRange(params: {
  trackHeights: ReadonlyArray<number>;
  defaultTrackHeight: number;
  scrollTopPx: number;
  viewportHeightPx: number;
  overscanPx?: number;
}): VisibleTrackRangeResult {
  const {
    trackHeights,
    defaultTrackHeight,
    scrollTopPx,
    viewportHeightPx,
    overscanPx = 220,
  } = params;

  const count = trackHeights.length;
  if (count === 0) {
    return {
      startIndex: 0,
      endIndex: -1,
      topSpacerPx: 0,
      bottomSpacerPx: 0,
      totalHeightPx: 0,
      offsets: [],
    };
  }

  const offsets = new Array<number>(count);
  let y = 0;
  for (let i = 0; i < count; i++) {
    offsets[i] = y;
    const h = trackHeights[i] > 0 ? trackHeights[i] : defaultTrackHeight;
    y += h;
  }
  const totalHeightPx = y;

  const safeViewportH = Math.max(200, viewportHeightPx);
  const visTop = Math.max(0, scrollTopPx - overscanPx);
  const visBot = Math.max(visTop + 1, scrollTopPx + safeViewportH + overscanPx);

  let startIndex = 0;
  while (startIndex < count - 1) {
    const h = trackHeights[startIndex] > 0 ? trackHeights[startIndex] : defaultTrackHeight;
    if (offsets[startIndex] + h > visTop) break;
    startIndex++;
  }

  let endIndex = startIndex;
  while (endIndex < count - 1) {
    if (offsets[endIndex + 1] >= visBot) break;
    endIndex++;
  }

  const topSpacerPx = offsets[startIndex];
  const lastH = trackHeights[endIndex] > 0 ? trackHeights[endIndex] : defaultTrackHeight;
  const renderedBottom = offsets[endIndex] + lastH;
  const bottomSpacerPx = Math.max(0, totalHeightPx - renderedBottom);

  return {
    startIndex,
    endIndex,
    topSpacerPx,
    bottomSpacerPx,
    totalHeightPx,
    offsets,
  };
}

export function resolveTrackIndexAtOffsetY(params: {
  offsets: ReadonlyArray<number>;
  trackHeights: ReadonlyArray<number>;
  defaultTrackHeight: number;
  yInTracksPx: number;
}): { trackIndex: number; isAbove: boolean; isBelow: boolean } {
  const { offsets, trackHeights, defaultTrackHeight, yInTracksPx } = params;
  const count = offsets.length;
  if (count === 0) {
    return { trackIndex: -1, isAbove: yInTracksPx < 0, isBelow: true };
  }
  if (yInTracksPx < 0) {
    return { trackIndex: 0, isAbove: true, isBelow: false };
  }
  const lastIdx = count - 1;
  const lastH = trackHeights[lastIdx] > 0 ? trackHeights[lastIdx] : defaultTrackHeight;
  const totalH = offsets[lastIdx] + lastH;
  if (yInTracksPx >= totalH) {
    return { trackIndex: lastIdx, isAbove: false, isBelow: yInTracksPx > totalH + 4 };
  }

  // Binary search on sorted track offsets
  let lo = 0;
  let hi = lastIdx;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const top = offsets[mid];
    const h = trackHeights[mid] > 0 ? trackHeights[mid] : defaultTrackHeight;
    if (yInTracksPx < top) {
      hi = mid - 1;
    } else if (yInTracksPx >= top + h) {
      lo = mid + 1;
    } else {
      return { trackIndex: mid, isAbove: false, isBelow: false };
    }
  }
  return { trackIndex: Math.max(0, Math.min(lastIdx, lo)), isAbove: false, isBelow: false };
}

export interface VisibleBeatRangeResult {
  startBeat: number;
  endBeat: number;
  firstIntBeat: number;
  lastIntBeat: number;
}

export function computeVisibleBeatRange(params: {
  scrollLeftPx: number;
  viewportWidthPx: number;
  pxPerBeat: number;
  totalBeats: number;
  overscanPx?: number;
}): VisibleBeatRangeResult {
  const {
    scrollLeftPx,
    viewportWidthPx,
    pxPerBeat,
    totalBeats,
    overscanPx = 320,
  } = params;
  const safePxPerBeat = Math.max(0.25, pxPerBeat);
  const safeViewportW = Math.max(120, viewportWidthPx);
  const safeTotalBeats = Math.max(1, totalBeats);

  const startBeat = Math.max(0, (scrollLeftPx - overscanPx) / safePxPerBeat);
  const endBeat = Math.min(
    safeTotalBeats,
    (scrollLeftPx + safeViewportW + overscanPx) / safePxPerBeat
  );

  const firstIntBeat = Math.max(0, Math.floor(startBeat));
  const lastIntBeat = Math.min(Math.max(0, Math.ceil(safeTotalBeats) - 1), Math.ceil(endBeat));

  return {
    startBeat,
    endBeat: Math.max(startBeat, endBeat),
    firstIntBeat,
    lastIntBeat: Math.max(firstIntBeat, lastIntBeat),
  };
}

export function isBeatSpanVisible(
  startBeat: number,
  durationBeats: number,
  visStartBeat: number,
  visEndBeat: number
): boolean {
  const endBeat = startBeat + Math.max(0.05, durationBeats);
  return endBeat >= visStartBeat && startBeat <= visEndBeat;
}

export interface VisibleRowRangeResult {
  startIndex: number;
  endIndex: number;
  topSpacerPx: number;
  bottomSpacerPx: number;
  totalHeightPx: number;
}

export function computeVisibleRowRange(params: {
  scrollTopPx: number;
  viewportHeightPx: number;
  rowHeightPx: number;
  totalRows: number;
  overscanRows?: number;
}): VisibleRowRangeResult {
  const {
    scrollTopPx,
    viewportHeightPx,
    rowHeightPx,
    totalRows,
    overscanRows = 4,
  } = params;

  if (totalRows <= 0) {
    return {
      startIndex: 0,
      endIndex: -1,
      topSpacerPx: 0,
      bottomSpacerPx: 0,
      totalHeightPx: 0,
    };
  }

  const safeRowH = Math.max(6, rowHeightPx);
  const safeViewportH = Math.max(80, viewportHeightPx);
  const totalHeightPx = totalRows * safeRowH;

  const rawStart = Math.floor(Math.max(0, scrollTopPx) / safeRowH) - overscanRows;
  const rawEnd = Math.ceil((Math.max(0, scrollTopPx) + safeViewportH) / safeRowH) + overscanRows;

  const startIndex = Math.max(0, Math.min(totalRows - 1, rawStart));
  const endIndex = Math.max(startIndex, Math.min(totalRows - 1, rawEnd));

  const topSpacerPx = startIndex * safeRowH;
  const bottomSpacerPx = Math.max(0, totalHeightPx - (endIndex + 1) * safeRowH);

  return {
    startIndex,
    endIndex,
    topSpacerPx,
    bottomSpacerPx,
    totalHeightPx,
  };
}
