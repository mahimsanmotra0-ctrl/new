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

/**
 * Extract signed PCM waveform representation for a fractional channel window [sampleFrom .. sampleTo).
 * Transitions seamlessly between:
 * - 'samples' mode (<= 3.5 samples/px): exact sample coordinates with 1-sample boundary padding
 *   so zooming down to the flattest possible sample-by-sample view stays continuous right to edges
 * - 'envelope' mode (> 3.5 samples/px): crisp per-pixel signed [min, max] bounds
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

  if (samplesPerPixel <= 3.5) {
    const iStart = Math.max(0, Math.floor(clampedFrom) - 1);
    const iEnd = Math.min(len - 1, Math.ceil(clampedTo) + 1);
    const points: Array<{ xNorm: number; value: number }> = [];
    for (let i = iStart; i <= iEnd; i++) {
      const xNorm = (i - clampedFrom) / Math.max(1e-6, span);
      const val = Math.max(-1, Math.min(1, Number(samples[i]) || 0));
      points.push({ xNorm, value: val });
    }
    return { mode: 'samples', samplesPerPixel, points };
  }

  const fromInt = Math.max(0, Math.min(len - 1, Math.floor(clampedFrom)));
  const toInt = Math.max(fromInt + 1, Math.min(len, Math.ceil(clampedTo)));
  const intSpan = toInt - fromInt;

  const pixelCols = Math.max(1, Math.floor(widthPx));
  const mins = new Array<number>(pixelCols);
  const maxs = new Array<number>(pixelCols);

  for (let x = 0; x < pixelCols; x++) {
    const s0 = Math.floor(fromInt + (x / pixelCols) * intSpan);
    const s1 = Math.min(toInt, Math.max(s0 + 1, Math.floor(fromInt + ((x + 1) / pixelCols) * intSpan)));
    let minVal = 1;
    let maxVal = -1;
    for (let s = s0; s < s1; s++) {
      const v = Number(samples[s]) || 0;
      if (v < minVal) minVal = v;
      if (v > maxVal) maxVal = v;
    }
    mins[x] = Math.max(-1, Math.min(1, minVal));
    maxs[x] = Math.max(-1, Math.min(1, maxVal));
  }

  return { mode: 'envelope', samplesPerPixel, mins, maxs };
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
