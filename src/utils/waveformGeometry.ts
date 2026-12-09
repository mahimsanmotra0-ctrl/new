/**
 * Pure geometry and PCM sampling utilities for ultra-detailed waveforms,
 * exponential hold-drag zooming, horizontal ruler panning, and dynamic ms/s rulers.
 */

export interface EnvelopeResult {
  mode: 'samples' | 'envelope';
  samplesPerPixel: number;
  /** Normalized [0..1] x positions and signed [-1..1] sample values when zoomed in */
  points?: Array<{ xNorm: number; value: number }>;
  /** Per-pixel signed min and max values [-1..1] when zoomed out */
  mins?: number[];
  maxs?: number[];
}

export interface RulerTick {
  timeSec: number;
  posNorm: number; // 0..1 within visible window
  label: string;
  isMajor: boolean;
}

/**
 * Exponential zoom calculation for Ableton-style hold-pointer-and-drag-vertically zooming.
 * Dragging pointer DOWN (deltaY > 0) zooms IN; dragging UP (deltaY < 0) zooms OUT.
 */
export function computeDragZoomLevel(params: {
  startZoom: number;
  deltaY: number;
  minZoom: number;
  maxZoom: number;
  sensitivity?: number;
}): number {
  const { startZoom, deltaY, minZoom, maxZoom, sensitivity = 0.012 } = params;
  const clampedStart = Math.max(minZoom, Math.min(maxZoom, startZoom));
  const factor = Math.exp(deltaY * sensitivity);
  const raw = clampedStart * factor;
  return Math.max(minZoom, Math.min(maxZoom, raw));
}

/**
 * Compute updated normalized horizontal viewport window [viewStart, viewEnd] (0..1)
 * while keeping the focal point (anchorFractionInView in 0..1) anchored under the cursor.
 */
export function computeZoomViewport(params: {
  currentViewStart: number;
  currentViewSpan: number; // e.g., 1 / zoomLevel
  nextZoom: number;
  anchorFractionInView: number; // 0..1 where pointer sits inside visible viewport
  maxZoom?: number;
}): { viewStart: number; viewEnd: number; viewSpan: number } {
  const {
    currentViewStart,
    currentViewSpan,
    nextZoom,
    anchorFractionInView,
    maxZoom = 1_000_000,
  } = params;
  const safeAnchor = Math.max(0, Math.min(1, anchorFractionInView));
  const minSpan = 1 / Math.max(1, maxZoom);
  const clampedNextSpan = Math.max(minSpan, Math.min(1, 1 / Math.max(1, nextZoom)));
  const anchorBufferPos = currentViewStart + safeAnchor * currentViewSpan;
  let nextStart = anchorBufferPos - safeAnchor * clampedNextSpan;
  nextStart = Math.max(0, Math.min(1 - clampedNextSpan, nextStart));
  return {
    viewStart: nextStart,
    viewEnd: nextStart + clampedNextSpan,
    viewSpan: clampedNextSpan,
  };
}

/**
 * Compute updated normalized viewStart when sliding horizontally via pointer drag on a ruler/timeline.
 * Dragging right (deltaX > 0) pulls earlier audio into view (viewStart decreases).
 */
export function computePanViewport(params: {
  startViewStart: number;
  viewSpan: number;
  deltaX: number;
  viewportWidthPx: number;
}): number {
  const { startViewStart, viewSpan, deltaX, viewportWidthPx } = params;
  const shiftNorm = (deltaX / Math.max(1, viewportWidthPx)) * viewSpan;
  return Math.max(0, Math.min(Math.max(0, 1 - viewSpan), startViewStart - shiftNorm));
}

interface WaveformPyramid {
  length: number;
  b1Min: Float32Array; // 64 samples/block
  b1Max: Float32Array;
  b2Min: Float32Array; // 1024 samples/block
  b2Max: Float32Array;
  b3Min: Float32Array; // 16384 samples/block
  b3Max: Float32Array;
}

const B1 = 64;
const B2 = 1024;
const B3 = 16384;

const pyramidCache = new WeakMap<object, WaveformPyramid>();

export function buildChannelMipmapPyramid(samples: ArrayLike<number>): WaveformPyramid {
  const len = samples.length;
  const n1 = Math.ceil(len / B1);
  const b1Min = new Float32Array(n1);
  const b1Max = new Float32Array(n1);

  for (let b = 0; b < n1; b++) {
    const start = b * B1;
    const end = Math.min(len, start + B1);
    let minV = 1;
    let maxV = -1;
    for (let i = start; i < end; i++) {
      const v = samples[i] || 0;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
    b1Min[b] = minV;
    b1Max[b] = maxV;
  }

  const n2 = Math.ceil(n1 / 16);
  const b2Min = new Float32Array(n2);
  const b2Max = new Float32Array(n2);
  for (let b = 0; b < n2; b++) {
    const start = b * 16;
    const end = Math.min(n1, start + 16);
    let minV = 1;
    let maxV = -1;
    for (let i = start; i < end; i++) {
      if (b1Min[i] < minV) minV = b1Min[i];
      if (b1Max[i] > maxV) maxV = b1Max[i];
    }
    b2Min[b] = minV;
    b2Max[b] = maxV;
  }

  const n3 = Math.ceil(n2 / 16);
  const b3Min = new Float32Array(n3);
  const b3Max = new Float32Array(n3);
  for (let b = 0; b < n3; b++) {
    const start = b * 16;
    const end = Math.min(n2, start + 16);
    let minV = 1;
    let maxV = -1;
    for (let i = start; i < end; i++) {
      if (b2Min[i] < minV) minV = b2Min[i];
      if (b2Max[i] > maxV) maxV = b2Max[i];
    }
    b3Min[b] = minV;
    b3Max[b] = maxV;
  }

  return { length: len, b1Min, b1Max, b2Min, b2Max, b3Min, b3Max };
}

function getOrBuildPyramid(samples: ArrayLike<number>): WaveformPyramid | null {
  if (!samples || typeof samples !== 'object' || samples.length < 4096) return null;
  const cached = pyramidCache.get(samples as object);
  if (cached && cached.length === samples.length) return cached;
  const built = buildChannelMipmapPyramid(samples);
  pyramidCache.set(samples as object, built);
  return built;
}

function queryMinMaxRange(
  samples: ArrayLike<number>,
  pyramid: WaveformPyramid | null,
  s0: number,
  s1: number
): [number, number] {
  if (!pyramid || s1 - s0 <= B1 * 2) {
    let minVal = 1;
    let maxVal = -1;
    for (let s = s0; s < s1; s++) {
      const v = Number(samples[s]) || 0;
      if (v < minVal) minVal = v;
      if (v > maxVal) maxVal = v;
    }
    return [minVal, maxVal];
  }

  let minVal = 1;
  let maxVal = -1;
  let idx = s0;

  // Step forward across aligned blocks: B3 -> B2 -> B1, and exact tail
  while (idx < s1) {
    if (idx % B3 === 0 && idx + B3 <= s1) {
      const b = (idx / B3) | 0;
      if (pyramid.b3Min[b] < minVal) minVal = pyramid.b3Min[b];
      if (pyramid.b3Max[b] > maxVal) maxVal = pyramid.b3Max[b];
      idx += B3;
    } else if (idx % B2 === 0 && idx + B2 <= s1) {
      const b = (idx / B2) | 0;
      if (pyramid.b2Min[b] < minVal) minVal = pyramid.b2Min[b];
      if (pyramid.b2Max[b] > maxVal) maxVal = pyramid.b2Max[b];
      idx += B2;
    } else if (idx % B1 === 0 && idx + B1 <= s1) {
      const b = (idx / B1) | 0;
      if (pyramid.b1Min[b] < minVal) minVal = pyramid.b1Min[b];
      if (pyramid.b1Max[b] > maxVal) maxVal = pyramid.b1Max[b];
      idx += B1;
    } else {
      // Partial unaligned prefix or suffix
      const nextB1 = Math.min(s1, (Math.floor(idx / B1) + 1) * B1);
      for (let s = idx; s < nextB1; s++) {
        const v = Number(samples[s]) || 0;
        if (v < minVal) minVal = v;
        if (v > maxVal) maxVal = v;
      }
      idx = nextB1;
    }
  }

  return [minVal, maxVal];
}

const channelGeometryCache = new WeakMap<object, Map<string, EnvelopeResult>>();

function getCachedGeometryMap(samples: ArrayLike<number>): Map<string, EnvelopeResult> | null {
  if (!samples || typeof samples !== 'object') return null;
  let map = channelGeometryCache.get(samples as object);
  if (!map) {
    map = new Map();
    channelGeometryCache.set(samples as object, map);
  }
  return map;
}

/**
 * Extract signed PCM waveform representation for a fractional channel window [sampleFrom .. sampleTo).
 * Transitions seamlessly between:
 * - 'samples' mode (<= 3.5 samples/px): exact sample coordinates with boundary padding
 *   so zooming down to the flattest possible sample-by-sample view stays continuous right to edges
 * - 'envelope' mode (> 3.5 samples/px): crisp per-pixel signed [min, max] bounds using cached mipmaps
 */
export function computeChannelWaveformGeometry(
  samples: ArrayLike<number>,
  sampleFrom: number,
  sampleTo: number,
  widthPx: number
): EnvelopeResult {
  const len = samples.length;
  if (len === 0 || widthPx <= 0) {
    return { mode: 'envelope', samplesPerPixel: 0, mins: [], maxs: [] };
  }

  const clampedFrom = Math.max(0, Math.min(len - 1e-4, sampleFrom));
  const clampedTo = Math.max(clampedFrom + 1e-4, Math.min(len, sampleTo));
  const span = clampedTo - clampedFrom;
  const samplesPerPixel = span / Math.max(1, widthPx);
  const pixelCols = Math.max(1, Math.floor(widthPx));

  const cacheMap = getCachedGeometryMap(samples);
  const cacheKey = `${Math.round(clampedFrom * 100)}|${Math.round(clampedTo * 100)}|${pixelCols}|${len}`;
  if (cacheMap) {
    const hit = cacheMap.get(cacheKey);
    if (hit) {
      // Refresh LRU insertion order
      cacheMap.delete(cacheKey);
      cacheMap.set(cacheKey, hit);
      return hit;
    }
  }

  let result: EnvelopeResult;

  if (samplesPerPixel <= 3.5) {
    const iStart = Math.max(0, Math.floor(clampedFrom) - 2);
    const iEnd = Math.min(len - 1, Math.ceil(clampedTo) + 2);
    const points: Array<{ xNorm: number; value: number }> = [];
    for (let i = iStart; i <= iEnd; i++) {
      const xNorm = (i - clampedFrom) / Math.max(1e-6, span);
      const val = Math.max(-1, Math.min(1, Number(samples[i]) || 0));
      points.push({ xNorm, value: val });
    }
    result = { mode: 'samples', samplesPerPixel, points };
  } else {
    const fromInt = Math.max(0, Math.min(len - 1, Math.floor(clampedFrom)));
    const toInt = Math.max(fromInt + 1, Math.min(len, Math.ceil(clampedTo)));
    const intSpan = toInt - fromInt;

    const mins = new Array<number>(pixelCols);
    const maxs = new Array<number>(pixelCols);
    const pyramid = getOrBuildPyramid(samples);

    for (let x = 0; x < pixelCols; x++) {
      const s0 = Math.floor(fromInt + (x / pixelCols) * intSpan);
      const s1 = Math.min(toInt, Math.max(s0 + 1, Math.floor(fromInt + ((x + 1) / pixelCols) * intSpan)));
      const [minVal, maxVal] = queryMinMaxRange(samples, pyramid, s0, s1);
      mins[x] = Math.max(-1, Math.min(1, minVal));
      maxs[x] = Math.max(-1, Math.min(1, maxVal));
    }

    result = { mode: 'envelope', samplesPerPixel, mins, maxs };
  }

  if (cacheMap) {
    if (cacheMap.size >= 48) {
      const oldestKey = cacheMap.keys().next().value;
      if (oldestKey !== undefined) cacheMap.delete(oldestKey);
    }
    cacheMap.set(cacheKey, result);
  }

  return result;
}

/**
 * Generate clean, legible timeline ruler ticks for any zoom window [viewStartSec .. viewEndSec],
 * all the way down to sub-millisecond (20 microseconds) precision.
 */
export function computeTimelineRulerTicks(
  viewStartSec: number,
  viewEndSec: number,
  maxTicks: number = 10
): RulerTick[] {
  const span = Math.max(0.00004, viewEndSec - viewStartSec);
  const candidateStepsSec = [
    0.00002, 0.00005, 0.0001, 0.0002, 0.0005, 0.001, 0.002, 0.005,
    0.01, 0.02, 0.05, 0.1, 0.2, 0.25, 0.5,
    1, 2, 5, 10, 15, 30, 60,
  ];

  const targetStep = span / Math.max(2, maxTicks);
  const step =
    candidateStepsSec.find((s) => s >= targetStep) ??
    candidateStepsSec[candidateStepsSec.length - 1];

  const firstTickIndex = Math.ceil(viewStartSec / step - 1e-9);
  const lastTickIndex = Math.floor(viewEndSec / step + 1e-9);

  const ticks: RulerTick[] = [];
  for (let idx = firstTickIndex; idx <= lastTickIndex; idx++) {
    const t = idx * step;
    const posNorm = (t - viewStartSec) / span;
    if (posNorm < -0.001 || posNorm > 1.001) continue;

    let label: string;
    if (step < 0.001) {
      label = `${(t * 1000).toFixed(2)}ms`;
    } else if (step < 0.01) {
      label = `${(t * 1000).toFixed(1)}ms`;
    } else if (step < 1) {
      label = `${Math.round(t * 1000)}ms`;
    } else {
      label = `${t.toFixed(1)}s`;
    }

    ticks.push({
      timeSec: t,
      posNorm: Math.max(0, Math.min(1, posNorm)),
      label,
      isMajor: idx % 2 === 0,
    });
  }

  return ticks;
}

/**
 * Quantizes clip waveform canvas slice windows into generous overscan buckets
 * so horizontal timeline scrolling slides pre-rendered PCM canvases at 60fps
 * without re-allocating or re-drawing waveforms on every scroll pixel.
 */
export function getClipCanvasBucketWindow(
  clipWidth: number,
  clipLeftPx: number,
  visScrollStartPx: number,
  viewportWidthPx: number
): { hasWindow: boolean; startPx: number; endPx: number } {
  const safeClipWidth = Math.max(4, clipWidth);
  const safeViewport = Math.max(200, viewportWidthPx);

  // Small/medium clips render whole-clip once for completely zero-cost horizontal scrolling
  if (safeClipWidth <= 3072) {
    const visible =
      clipLeftPx + safeClipWidth >= visScrollStartPx - 400 &&
      clipLeftPx <= visScrollStartPx + safeViewport + 400;
    return {
      hasWindow: visible,
      startPx: 0,
      endPx: safeClipWidth,
    };
  }

  const rawStart = Math.max(0, visScrollStartPx - clipLeftPx);
  const rawEnd = Math.min(safeClipWidth, visScrollStartPx + safeViewport - clipLeftPx);
  if (rawEnd <= -600 || rawStart >= safeClipWidth + 600) {
    return { hasWindow: false, startPx: 0, endPx: 0 };
  }

  const bucketStep = Math.max(768, Math.round(safeViewport * 0.75));
  const startPx = Math.max(0, Math.floor(Math.max(0, rawStart) / bucketStep) * bucketStep - bucketStep);
  const endPx = Math.min(
    safeClipWidth,
    Math.ceil(Math.min(safeClipWidth, rawEnd) / bucketStep) * bucketStep + bucketStep * 2
  );

  return {
    hasWindow: endPx > startPx,
    startPx,
    endPx,
  };
}

/**
 * Keeps Blink/Chromium DOM container width <= maxDomWidth (e.g. 10M px) while supporting
 * 1:1 native pixel scrolling across arbitrarily deep sample-level zooms (4M+ px/bar).
 */
export function computeAnchoredTimelineWindow(params: {
  worldScrollLeft: number;
  worldWidth: number;
  maxDomWidth: number;
  viewportWidth: number;
}): { windowOriginPx: number; domWidth: number; localScrollLeft: number } {
  const { worldScrollLeft, worldWidth, maxDomWidth, viewportWidth } = params;
  const safeWorldWidth = Math.max(viewportWidth, worldWidth);
  const maxWorldScroll = Math.max(0, safeWorldWidth - viewportWidth);
  const clampedWorldScroll = Math.max(0, Math.min(maxWorldScroll, worldScrollLeft));

  if (safeWorldWidth <= maxDomWidth) {
    return {
      windowOriginPx: 0,
      domWidth: safeWorldWidth,
      localScrollLeft: clampedWorldScroll,
    };
  }

  const domWidth = maxDomWidth;
  let windowOriginPx = clampedWorldScroll - (domWidth - viewportWidth) * 0.5;
  windowOriginPx = Math.max(0, Math.min(safeWorldWidth - domWidth, windowOriginPx));
  const localScrollLeft = Math.max(0, Math.min(domWidth - viewportWidth, clampedWorldScroll - windowOriginPx));

  return {
    windowOriginPx,
    domWidth,
    localScrollLeft,
  };
}

/**
 * Normalize MouseEvent/WheelEvent delta across pixel trackpads (deltaMode 0),
 * line-scroll mice (deltaMode 1), and page scroll (deltaMode 2), returning an
 * exponential zoom multiplier that feels smooth for both pinch gestures and wheel ticks.
 */
export function computeSmoothWheelZoomFactor(
  deltaY: number,
  deltaMode: number = 0,
  sensitivity: number = 0.0045
): number {
  const unitScale = deltaMode === 1 ? 18 : deltaMode === 2 ? 240 : 1;
  const clampedDelta = Math.max(-240, Math.min(240, deltaY * unitScale));
  return Math.exp(-clampedDelta * sensitivity);
}

/**
 * Pure cursor-anchored linear axis zoom helper used for Piano Roll horizontal step zoom,
 * Piano Roll vertical pitch-row zoom, and velocity lane sync.
 */
export function computeAnchoredAxisZoom(params: {
  currentScale: number;
  nextScale: number;
  minScale: number;
  maxScale: number;
  currentScrollPx: number;
  anchorViewportOffsetPx: number;
}): { scale: number; nextScrollPx: number } {
  const {
    currentScale,
    nextScale,
    minScale,
    maxScale,
    currentScrollPx,
    anchorViewportOffsetPx,
  } = params;
  const safeCurrent = Math.max(minScale, currentScale);
  const clampedNext = Math.max(minScale, Math.min(maxScale, nextScale));
  const safeOffset = Math.max(0, anchorViewportOffsetPx);
  const anchorUnits = (Math.max(0, currentScrollPx) + safeOffset) / safeCurrent;
  const nextScrollPx = Math.max(0, anchorUnits * clampedNext - safeOffset);
  return { scale: clampedNext, nextScrollPx };
}

/**
 * Returns the exact visible vertical gridline spacing (in beats) for Piano Roll & Drum Lanes
 * at the given horizontal zoom (`stepPixelWidth`) and active grid division (`noteDuration`).
 * When zoomed out so sub-beat lines (< 7px apart) are hidden, snap steps automatically adapt
 * to the finest visible gridline (Beat 1.0 or Bar 4.0) so crosshair, click, drag & resize stay 1:1.
 */
export function getPianoRollVisibleSnapStep(
  stepPixelWidth: number,
  noteDuration: number
): number {
  const pxPerBeat = Math.max(4, stepPixelWidth * 4);
  const subBeats = Math.max(0.125, Math.min(4, noteDuration || 0.25));
  if (subBeats >= 1) {
    if (pxPerBeat < 10 && subBeats < 4) return 4;
    return subBeats;
  }
  // Sub-beat lines are only rendered in buildPianoRollGridBackground when spaced >= 7px
  if (subBeats * pxPerBeat >= 7) {
    return subBeats;
  }
  return pxPerBeat >= 10 ? 1 : 4;
}

/**
 * Map a pointer offset (in px relative to grid start) to a snapped or free-form beat position in Piano Roll.
 */
export function computePianoRollBeatFromOffset(params: {
  offsetPx: number;
  stepPixelWidth: number;
  noteDuration: number;
  snapEnabled?: boolean;
}): number {
  const { offsetPx, stepPixelWidth, noteDuration, snapEnabled = true } = params;
  const pxPerBeat = Math.max(1, stepPixelWidth * 4);
  const rawBeat = Math.max(0, offsetPx) / pxPerBeat;
  if (!snapEnabled) {
    return Math.max(0, Number(rawBeat.toFixed(4)));
  }
  const clickSnap = getPianoRollVisibleSnapStep(stepPixelWidth, noteDuration);
  return Math.max(0, Number((Math.floor(rawBeat / clickSnap + 1e-9) * clickSnap).toFixed(6)));
}

/**
 * Computes moved note start beat with magnetic grid snapping on or free micro placement off.
 */
export function computePianoRollMovedStartBeat(params: {
  initialStartBeat: number;
  deltaBeats: number;
  snapEnabled: boolean;
  snapStepBeats?: number;
}): number {
  const { initialStartBeat, deltaBeats, snapEnabled, snapStepBeats = 0.25 } = params;
  const raw = Math.max(0, initialStartBeat + deltaBeats);
  if (!snapEnabled) {
    return Math.max(0, Number(raw.toFixed(4)));
  }
  const step = Math.max(1 / 24, snapStepBeats);
  return Math.max(0, Number((Math.round(raw / step) * step).toFixed(6)));
}

/**
 * Computes resized note startBeat & durationBeats from left or right edge drag,
 * snapping onto the grid when snapEnabled is true or allowing custom free-form lengths when false.
 */
export function computePianoRollResizedNote(params: {
  initialStartBeat: number;
  initialDurationBeats: number;
  deltaBeats: number;
  edge: 'left' | 'right';
  snapEnabled: boolean;
  snapStepBeats?: number;
  minDurationBeats?: number;
}): { startBeat: number; durationBeats: number } {
  const {
    initialStartBeat,
    initialDurationBeats,
    deltaBeats,
    edge,
    snapEnabled,
    snapStepBeats = 0.25,
    minDurationBeats,
  } = params;

  const safeInitStart = Math.max(0, initialStartBeat);
  const safeInitDur = Math.max(0.04, initialDurationBeats);
  const initialEnd = safeInitStart + safeInitDur;
  const minDur = minDurationBeats ?? (snapEnabled ? Math.min(0.125, Math.max(1 / 24, snapStepBeats)) : 0.04);
  const step = Math.max(1 / 24, snapStepBeats);

  if (edge === 'right') {
    const rawEnd = initialEnd + deltaBeats;
    const targetPos = snapEnabled ? Math.round(rawEnd / step) * step : rawEnd;
    if (targetPos < safeInitStart) {
      // Flipped past original left edge: original startBeat becomes the anchored right end
      const clampedLeft = Math.max(0, Math.min(safeInitStart - minDur, targetPos));
      return {
        startBeat: Number(clampedLeft.toFixed(4)),
        durationBeats: Number(Math.max(minDur, safeInitStart - clampedLeft).toFixed(4)),
      };
    }
    const clampedEnd = Math.max(safeInitStart + minDur, targetPos);
    return {
      startBeat: Number(safeInitStart.toFixed(4)),
      durationBeats: Number((clampedEnd - safeInitStart).toFixed(4)),
    };
  }

  const rawStart = Math.max(0, safeInitStart + deltaBeats);
  const targetPos = snapEnabled ? Math.round(rawStart / step) * step : rawStart;
  if (targetPos > initialEnd) {
    // Flipped past original right edge: original right end stays pinned as new left startBeat and extends rightward
    return {
      startBeat: Number(initialEnd.toFixed(4)),
      durationBeats: Number(Math.max(minDur, targetPos - initialEnd).toFixed(4)),
    };
  }
  const clampedStart = Math.max(0, Math.min(initialEnd - minDur, targetPos));
  return {
    startBeat: Number(clampedStart.toFixed(4)),
    durationBeats: Number(Math.max(minDur, initialEnd - clampedStart).toFixed(4)),
  };
}

/**
 * Resizes a MIDI note while preserving non-destructive length memory:
 * - Shrinking keeps `originalDurationBeats` of the longest prior length.
 * - Re-extending softly snaps back to `originalDurationBeats` and restores exact memory.
 * - Extending beyond `originalDurationBeats` updates memory to the new length (`undefined`).
 */
export function computeResizedMidiNoteMemory(params: {
  initialStartBeat: number;
  initialDurationBeats: number;
  initialOriginalDurationBeats?: number;
  deltaBeats: number;
  edge: 'left' | 'right';
  snapEnabled: boolean;
  snapStepBeats?: number;
  minDurationBeats?: number;
}): { startBeat: number; durationBeats: number; originalDurationBeats?: number } {
  const {
    initialStartBeat,
    initialDurationBeats,
    initialOriginalDurationBeats,
    deltaBeats,
    edge,
    snapEnabled,
    snapStepBeats = 0.25,
    minDurationBeats,
  } = params;

  const safeInitStart = Math.max(0, initialStartBeat);
  const safeInitDur = Math.max(0.04, initialDurationBeats);
  const initialEnd = safeInitStart + safeInitDur;
  const remembered = Math.max(safeInitDur, initialOriginalDurationBeats ?? safeInitDur);

  const resized = computePianoRollResizedNote({
    initialStartBeat: safeInitStart,
    initialDurationBeats: safeInitDur,
    deltaBeats,
    edge,
    snapEnabled,
    snapStepBeats,
    minDurationBeats,
  });

  // If edge flipped past opposite anchor, treat as a brand new geometry without old tail memory
  const flipped =
    (edge === 'right' && resized.startBeat < safeInitStart - 1e-4) ||
    (edge === 'left' && resized.startBeat >= initialEnd - 1e-4);
  if (flipped) {
    return {
      startBeat: resized.startBeat,
      durationBeats: resized.durationBeats,
      originalDurationBeats: undefined,
    };
  }

  let nextStart = resized.startBeat;
  let nextDur = resized.durationBeats;

  if (remembered > safeInitDur + 1e-4) {
    const snapWindow = Math.min(0.09, Math.max(0.04, snapStepBeats * 0.25));
    if (Math.abs(nextDur - remembered) <= snapWindow) {
      if (edge === 'right') {
        nextDur = Number(remembered.toFixed(4));
      } else {
        const candStart = initialEnd - remembered;
        if (candStart >= 0) {
          nextStart = Number(candStart.toFixed(4));
          nextDur = Number(remembered.toFixed(4));
        }
      }
    }
  }

  if (nextDur < remembered - 1e-4) {
    return {
      startBeat: nextStart,
      durationBeats: nextDur,
      originalDurationBeats: Number(remembered.toFixed(4)),
    };
  }

  return {
    startBeat: nextStart,
    durationBeats: nextDur,
    originalDurationBeats: undefined,
  };
}

export const PIANO_ROLL_STRAIGHT_DIVISIONS = [
  { label: '1/32', beats: 0.125 },
  { label: '1/16', beats: 0.25 },
  { label: '1/8', beats: 0.5 },
  { label: '1/4', beats: 1.0 },
  { label: '1/2', beats: 2.0 },
  { label: '1B', beats: 4.0 },
] as const;

export const PIANO_ROLL_TRIPLET_DIVISIONS = [
  { label: '1/32T', beats: 1 / 12 },
  { label: '1/16T', beats: 1 / 6 },
  { label: '1/8T', beats: 1 / 3 },
  { label: '1/4T', beats: 2 / 3 },
  { label: '1/2T', beats: 4 / 3 },
  { label: '1BT', beats: 4 / 3 },
] as const;

/**
 * Musical grid division stepping (÷2 finer / ×2 coarser) supporting both Straight and Triplet modes.
 */
export function stepPianoRollGridDivision(
  currentDuration: number,
  direction: 'narrow' | 'widen',
  triplet = false
): number {
  const ladder = triplet
    ? [1 / 12, 1 / 6, 1 / 3, 2 / 3, 4 / 3, 8 / 3]
    : [0.125, 0.25, 0.5, 1.0, 2.0, 4.0];
  let bestIdx = 0;
  let bestDist = Infinity;
  ladder.forEach((v, idx) => {
    const d = Math.abs(v - currentDuration);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = idx;
    }
  });
  const nextIdx =
    direction === 'narrow'
      ? Math.max(0, bestIdx - 1)
      : Math.min(ladder.length - 1, bestIdx + 1);
  return ladder[nextIdx];
}

/**
 * Resolves Piano Roll horizontal zoom minimum needed so fine grid lines like 1/32 (0.125b) or 1/32T
 * are cleanly legible (>= 14px per subdivision cell) when explicitly picked by the user.
 */
export function computeMinStepPxForGridDivision(noteDuration: number): number {
  const subBeats = Math.max(1 / 24, Math.min(4, noteDuration || 0.25));
  if (subBeats <= 0.13) {
    // 1/32 = 0.125 beat = half a 1/16 step -> stepPixelWidth >= 32 guarantees 1/32 cell >= 16px
    return 32;
  }
  if (subBeats <= 0.17) {
    // 1/16T = 1/6 beat -> stepPixelWidth >= 24 guarantees >= 16px per triplet step
    return 24;
  }
  return 0;
}

/**
 * Resolves active snap step in beats, optionally using Ableton-style Adaptive Zoom density
 * (1B -> 1/4 -> 1/8 -> 1/16 -> 1/32) or Triplet spacing.
 */
export function resolvePianoRollEffectiveGrid(params: {
  stepPixelWidth: number;
  noteDuration: number;
  adaptive?: boolean;
  triplet?: boolean;
}): { visualDuration: number; snapStepBeats: number } {
  const { stepPixelWidth, noteDuration, adaptive = false, triplet = false } = params;
  const pxPerBeat = Math.max(4, stepPixelWidth * 4);
  if (adaptive) {
    const candidates = triplet
      ? [1 / 12, 1 / 6, 1 / 3, 2 / 3, 4 / 3, 4]
      : [0.125, 0.25, 0.5, 1.0, 2.0, 4.0];
    const picked = candidates.find((b) => b * pxPerBeat >= 14) ?? 4;
    return { visualDuration: picked, snapStepBeats: picked };
  }
  const safeDur = Math.max(1 / 24, Math.min(4, noteDuration || 0.25));
  if (safeDur * pxPerBeat >= 6.5) {
    return { visualDuration: safeDur, snapStepBeats: safeDur };
  }
  // If zoomed out while fixed grid is fine, snap steps down gracefully to nearest visible tier (>= 7px)
  const fallbackLadder = triplet ? [1 / 3, 1, 4] : [0.25, 0.5, 1, 4];
  const visible = fallbackLadder.find((b) => b * pxPerBeat >= 7) ?? 4;
  return { visualDuration: safeDur, snapStepBeats: visible };
}

/**
 * Build layered CSS linear-gradient grid lines synced 1:1 with stepPixelWidth and noteDuration
 * so Piano Roll & Drum Lanes render smoothly at 60 FPS with 1 DOM element per row.
 */
export function buildPianoRollGridBackground(params: {
  stepPixelWidth: number;
  noteDuration: number;
  variant: 'drum' | 'chromatic';
  isBlackKey?: boolean;
  isCKey?: boolean;
  barColor?: string;
  beatColor?: string;
  eighthColor?: string;
  subColor?: string;
  altBeatColor?: string;
  baseColor?: string;
  omitVerticalLines?: boolean;
}): { backgroundImage: string; backgroundSize: string; backgroundColor: string } {
  const {
    stepPixelWidth,
    noteDuration,
    variant,
    isBlackKey = false,
    isCKey = false,
    barColor = 'rgba(255,255,255,0.14)',
    beatColor = 'rgba(255,255,255,0.075)',
    eighthColor,
    subColor = 'rgba(255,255,255,0.032)',
    altBeatColor = 'rgba(255,255,255,0.015)',
    baseColor,
    omitVerticalLines = false,
  } = params;
  const pxPerBeat = Math.max(4, stepPixelWidth * 4);
  const pxPerBar = pxPerBeat * 4;
  const subBeats = Math.max(1 / 24, Math.min(4, noteDuration));
  const pxPerSub = subBeats * pxPerBeat;
  const pxPerEighth = pxPerBeat * 0.5;

  const layers: string[] = [];
  const sizes: string[] = [];

  if (!omitVerticalLines) {
    // 1. Bar boundary line (aligned to exact beat 0, 4, 8... column origin at 0..1px)
    layers.push(
      `repeating-linear-gradient(to right, ${barColor} 0, ${barColor} 1px, transparent 1px, transparent ${pxPerBar}px)`
    );
    sizes.push(`${pxPerBar}px 100%`);

    // 2. Beat boundary line (when >= 10px apart so zoomed-out bars remain legible)
    if (pxPerBeat >= 10) {
      layers.push(
        `repeating-linear-gradient(to right, ${beatColor} 0, ${beatColor} 1px, transparent 1px, transparent ${pxPerBeat}px)`
      );
      sizes.push(`${pxPerBeat}px 100%`);
    }

    // 2b. Optional eighth-note intermediate hierarchy when zoomed into 1/16 or 1/32
    if (eighthColor && pxPerSub < pxPerEighth - 0.5 && pxPerEighth >= 12) {
      layers.push(
        `repeating-linear-gradient(to right, ${eighthColor} 0, ${eighthColor} 1px, transparent 1px, transparent ${pxPerEighth}px)`
      );
      sizes.push(`${pxPerEighth}px 100%`);
    }

    // 3. Active subdivision line (only when spaced >= 8px and distinct from beat/bar)
    if (
      pxPerSub >= 8 &&
      Math.abs(pxPerSub - pxPerBeat) > 0.5 &&
      Math.abs(pxPerSub - pxPerBar) > 0.5
    ) {
      layers.push(
        `repeating-linear-gradient(to right, ${subColor} 0, ${subColor} 1px, transparent 1px, transparent ${pxPerSub}px)`
      );
      sizes.push(`${pxPerSub}px 100%`);
    }

    // 4. Drum alternating beat shading (1 beat light, 1 beat slightly darker)
    if (variant === 'drum') {
      layers.push(
        `repeating-linear-gradient(to right, ${altBeatColor} 0, ${altBeatColor} ${pxPerBeat}px, transparent ${pxPerBeat}px, transparent ${pxPerBeat * 2}px)`
      );
      sizes.push(`${pxPerBeat * 2}px 100%`);
    }
  }

  const backgroundColor =
    baseColor ??
    (variant === 'drum'
      ? 'rgba(255, 255, 255, 0.02)'
      : isBlackKey
      ? 'rgba(0, 0, 0, 0.22)'
      : isCKey
      ? 'rgba(255, 255, 255, 0.062)'
      : 'rgba(255, 255, 255, 0.022)');

  return {
    backgroundImage: layers.length > 0 ? layers.join(', ') : 'none',
    backgroundSize: sizes.length > 0 ? sizes.join(', ') : 'auto',
    backgroundColor,
  };
}

/**
 * Downmixes stereo or multi-channel PCM sample arrays into a single unified mono array
 * ((L + R) * 0.5) for single-waveform display without clipping.
 */
export function mergePcmChannelsToMono(
  channels: ReadonlyArray<ArrayLike<number>> | null | undefined
): Float32Array {
  if (!channels || channels.length === 0) {
    return new Float32Array(0);
  }
  const chCount = channels.length;
  let maxLen = 0;
  for (let c = 0; c < chCount; c++) {
    const len = channels[c]?.length ?? 0;
    if (len > maxLen) maxLen = len;
  }
  if (maxLen === 0) return new Float32Array(0);

  const out = new Float32Array(maxLen);
  if (chCount === 1) {
    const ch0 = channels[0];
    for (let i = 0; i < maxLen; i++) {
      const v = Number(ch0[i]) || 0;
      out[i] = v < -1 ? -1 : v > 1 ? 1 : v;
    }
    return out;
  }

  const invCount = 1 / chCount;
  for (let i = 0; i < maxLen; i++) {
    let sum = 0;
    for (let c = 0; c < chCount; c++) {
      const ch = channels[c];
      sum += i < ch.length ? Number(ch[i]) || 0 : 0;
    }
    const merged = sum * invCount;
    out[i] = merged < -1 ? -1 : merged > 1 ? 1 : merged;
  }
  return out;
}

const monoDownmixCache = new WeakMap<
  Float32Array,
  { channelCount: number; secondChannel: Float32Array | null; mono: Float32Array }
>();

/**
 * Cached mono downmix for Float32Array[] PCM channels so 60fps playhead/meter redraws
 * never reallocate multi-megabyte Float32Arrays or bust buildChannelMipmapPyramid's WeakMap cache.
 */
export function getCachedMergedMono(
  channels: ReadonlyArray<Float32Array> | null | undefined
): Float32Array {
  if (!channels || channels.length === 0) return new Float32Array(0);
  const ch0 = channels[0];
  const ch1 = channels.length > 1 ? channels[1] : null;
  const cached = monoDownmixCache.get(ch0);
  if (cached && cached.channelCount === channels.length && cached.secondChannel === ch1) {
    return cached.mono;
  }
  const mono = mergePcmChannelsToMono(channels);
  monoDownmixCache.set(ch0, {
    channelCount: channels.length,
    secondChannel: ch1,
    mono,
  });
  return mono;
}

/**
 * Clamps free-form sample trim bounds with sub-millisecond / sample-accurate precision
 * instead of coarse fixed increments.
 */
export function clampFreeTrimRange(params: {
  start: number;
  end: number;
  changedEdge: 'start' | 'end' | 'range';
  totalSamples?: number;
}): { trimStart: number; trimEnd: number } {
  const { start, end, changedEdge, totalSamples = 44100 } = params;
  const minGap = Math.max(0.00001, Math.min(0.001, 1 / Math.max(1000, totalSamples)));

  let s = Number.isFinite(start) ? Math.max(0, Math.min(1, start)) : 0;
  let e = Number.isFinite(end) ? Math.max(0, Math.min(1, end)) : 1;

  if (changedEdge === 'range' && s > e) {
    const tmp = s;
    s = e;
    e = tmp;
  }

  if (changedEdge === 'start') {
    s = Math.max(0, Math.min(e - minGap, s));
    if (s + minGap > e) e = Math.min(1, s + minGap);
  } else if (changedEdge === 'end') {
    e = Math.min(1, Math.max(s + minGap, e));
    if (e - minGap < s) s = Math.max(0, e - minGap);
  } else {
    if (e - s < minGap) {
      if (s + minGap <= 1) {
        e = s + minGap;
      } else {
        s = Math.max(0, 1 - minGap);
        e = 1;
      }
    }
  }

  return {
    trimStart: Math.max(0, Math.min(1 - minGap, s)),
    trimEnd: Math.max(minGap, Math.min(1, e)),
  };
}



