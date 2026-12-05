export interface PitchCameraState {
  pxPerSec: number;
  rowHeightPx: number;
  scrollLeft: number;
  scrollTop: number;
}

export interface PitchCameraBounds {
  minPxPerSec: number;
  maxPxPerSec: number;
  minRowHeight: number;
  maxRowHeight: number;
  durationSec: number;
  totalRows: number;
  viewportW: number;
  viewportH: number;
}

export interface XYPoint {
  x: number;
  y: number;
}

/**
 * C2-continuous quintic smootherstep: zero 1st & 2nd derivatives at endpoints (0 and 1).
 * Eliminates acceleration kinks on vocal portamento/glide ramps.
 */
export function smootherStep5(u: number): number {
  const t = Math.max(0, Math.min(1, u));
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/**
 * Frame-rate-independent exponential damping:
 * current smoothly converges toward target with half-life governed by lambda.
 */
export function dampValue(
  current: number,
  target: number,
  lambda: number,
  dtSec: number,
  snapEpsilon = 1e-3
): number {
  const diff = target - current;
  if (Math.abs(diff) <= snapEpsilon) return target;
  const safeDt = Math.max(0.0005, Math.min(0.05, Number.isFinite(dtSec) ? dtSec : 1 / 60));
  const factor = 1 - Math.exp(-Math.max(0.5, lambda) * safeDt);
  return current + diff * factor;
}

export function clampPitchCamera(
  cam: PitchCameraState,
  bounds: PitchCameraBounds
): PitchCameraState {
  const pxPerSec = Math.max(bounds.minPxPerSec, Math.min(bounds.maxPxPerSec, cam.pxPerSec));
  const rowHeightPx = Math.max(bounds.minRowHeight, Math.min(bounds.maxRowHeight, cam.rowHeightPx));
  const worldW = Math.max(bounds.viewportW, Math.ceil(bounds.durationSec * pxPerSec) + 120);
  const worldH = bounds.totalRows * rowHeightPx;
  const maxScrollLeft = Math.max(0, worldW - bounds.viewportW);
  const maxScrollTop = Math.max(0, worldH - bounds.viewportH);
  return {
    pxPerSec,
    rowHeightPx,
    scrollLeft: Math.max(0, Math.min(maxScrollLeft, cam.scrollLeft)),
    scrollTop: Math.max(0, Math.min(maxScrollTop, cam.scrollTop)),
  };
}

/**
 * Computes a new camera target that scales zoom while keeping the musical coordinate
 * under (anchorLocalX, anchorLocalY) pinned smoothly in place.
 */
export function computeCursorAnchoredCameraTarget(
  currentTarget: PitchCameraState,
  nextPxPerSec: number,
  nextRowHeightPx: number,
  anchorLocalX: number,
  anchorLocalY: number,
  maxMidi: number,
  bounds: PitchCameraBounds
): PitchCameraState {
  const clampedPx = Math.max(bounds.minPxPerSec, Math.min(bounds.maxPxPerSec, nextPxPerSec));
  const clampedRow = Math.max(bounds.minRowHeight, Math.min(bounds.maxRowHeight, nextRowHeightPx));

  const anchorTimeSec = (currentTarget.scrollLeft + anchorLocalX) / Math.max(1e-4, currentTarget.pxPerSec);
  const anchorMidi = maxMidi - (currentTarget.scrollTop + anchorLocalY) / Math.max(1e-4, currentTarget.rowHeightPx);

  const nextScrollLeft = anchorTimeSec * clampedPx - anchorLocalX;
  const nextScrollTop = (maxMidi - anchorMidi) * clampedRow - anchorLocalY;

  return clampPitchCamera(
    {
      pxPerSec: clampedPx,
      rowHeightPx: clampedRow,
      scrollLeft: nextScrollLeft,
      scrollTop: nextScrollTop,
    },
    bounds
  );
}

/**
 * Steps current camera toward target camera with smooth exponential damping.
 * Returns { camera, settled } so RAF can skip idle work when at rest.
 */
export function stepPitchCamera(
  current: PitchCameraState,
  target: PitchCameraState,
  bounds: PitchCameraBounds,
  dtSec: number,
  lambda = 20
): { camera: PitchCameraState; settled: boolean } {
  const clampedTarget = clampPitchCamera(target, bounds);
  const nextPx = dampValue(current.pxPerSec, clampedTarget.pxPerSec, lambda, dtSec, 0.08);
  const nextRow = dampValue(current.rowHeightPx, clampedTarget.rowHeightPx, lambda, dtSec, 0.02);
  const nextLeft = dampValue(current.scrollLeft, clampedTarget.scrollLeft, lambda + 2, dtSec, 0.12);
  const nextTop = dampValue(current.scrollTop, clampedTarget.scrollTop, lambda + 2, dtSec, 0.12);

  const camera = clampPitchCamera(
    {
      pxPerSec: nextPx,
      rowHeightPx: nextRow,
      scrollLeft: nextLeft,
      scrollTop: nextTop,
    },
    bounds
  );

  const settled =
    Math.abs(camera.pxPerSec - clampedTarget.pxPerSec) < 0.09 &&
    Math.abs(camera.rowHeightPx - clampedTarget.rowHeightPx) < 0.025 &&
    Math.abs(camera.scrollLeft - clampedTarget.scrollLeft) < 0.15 &&
    Math.abs(camera.scrollTop - clampedTarget.scrollTop) < 0.15;

  return { camera, settled };
}

/**
 * Smooth continuous look-ahead scroll target while playhead advances through clip.
 */
export function computePlayheadFollowScrollLeft(
  currentScrollLeft: number,
  playheadTimeSec: number,
  pxPerSec: number,
  viewportW: number,
  maxScrollLeft: number
): number {
  if (viewportW <= 0 || maxScrollLeft <= 0) return currentScrollLeft;
  const phWorldX = playheadTimeSec * pxPerSec;
  const screenX = phWorldX - currentScrollLeft;
  // Scroll smoothly once playhead passes 72% across viewport or falls behind left edge
  if (screenX > viewportW * 0.72) {
    return Math.max(0, Math.min(maxScrollLeft, phWorldX - viewportW * 0.25));
  }
  if (screenX < viewportW * 0.08) {
    return Math.max(0, Math.min(maxScrollLeft, phWorldX - viewportW * 0.2));
  }
  return currentScrollLeft;
}

/**
 * Sample-accurate linear contour interpolation across frame boundaries (eliminates 20ms hop steps).
 */
export function interpolateFrameContour(
  frames: Float32Array,
  exactFrameFloat: number
): number {
  const len = frames.length;
  if (len === 0) return 0;
  if (len === 1 || exactFrameFloat <= 0) return frames[0];
  if (exactFrameFloat >= len - 1) return frames[len - 1];
  const idx = Math.floor(exactFrameFloat);
  const frac = exactFrameFloat - idx;
  const a = frames[idx];
  const b = frames[idx + 1];
  return a + (b - a) * frac;
}

/**
 * 4-point Catmull-Rom cubic sample lookup for silky granular vocal pitch shifting.
 */
export function readCubicSample(buf: Float32Array, pos: number): number {
  const len = buf.length;
  if (len === 0) return 0;
  if (len < 4) {
    const p = Math.max(0, Math.min(len - 1, pos));
    const idx = Math.floor(p);
    const next = Math.min(len - 1, idx + 1);
    return buf[idx] + (buf[next] - buf[idx]) * (p - idx);
  }
  const clamped = Math.max(0, Math.min(len - 1.0001, pos));
  const i1 = Math.floor(clamped);
  const t = clamped - i1;
  const i0 = Math.max(0, i1 - 1);
  const i2 = Math.min(len - 1, i1 + 1);
  const i3 = Math.min(len - 1, i1 + 2);

  const y0 = buf[i0];
  const y1 = buf[i1];
  const y2 = buf[i2];
  const y3 = buf[i3];

  const a0 = -0.5 * y0 + 1.5 * y1 - 1.5 * y2 + 0.5 * y3;
  const a1 = y0 - 2.5 * y1 + 2.0 * y2 - 0.5 * y3;
  const a2 = -0.5 * y0 + 0.5 * y2;
  const a3 = y1;

  return ((a0 * t + a1) * t + a2) * t + a3;
}

/**
 * Evaluates a point along a C1-continuous midpoint quadratic spline path
 * for smooth blob pitch traces and pencil curves.
 */
export function strokeSmoothQuadraticPath(
  ctx: CanvasRenderingContext2D,
  pts: XYPoint[]
): void {
  if (pts.length === 0) return;
  if (pts.length === 1) {
    ctx.moveTo(pts[0].x, pts[0].y);
    ctx.lineTo(pts[0].x + 0.5, pts[0].y);
    return;
  }
  ctx.moveTo(pts[0].x, pts[0].y);
  if (pts.length === 2) {
    ctx.lineTo(pts[1].x, pts[1].y);
    return;
  }
  for (let i = 1; i < pts.length - 1; i++) {
    const midX = (pts[i].x + pts[i + 1].x) * 0.5;
    const midY = (pts[i].y + pts[i + 1].y) * 0.5;
    ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(last.x, last.y);
}

/**
 * Traces a smooth closed organic envelope silhouette from upper and lower contour points.
 */
export function traceSmoothOrganicBlobBody(
  ctx: CanvasRenderingContext2D,
  upperPts: XYPoint[],
  lowerPts: XYPoint[]
): void {
  if (upperPts.length === 0 || lowerPts.length === 0) return;
  ctx.moveTo(upperPts[0].x, upperPts[0].y);
  if (upperPts.length >= 3) {
    for (let i = 1; i < upperPts.length - 1; i++) {
      const mx = (upperPts[i].x + upperPts[i + 1].x) * 0.5;
      const my = (upperPts[i].y + upperPts[i + 1].y) * 0.5;
      ctx.quadraticCurveTo(upperPts[i].x, upperPts[i].y, mx, my);
    }
  }
  const upperLast = upperPts[upperPts.length - 1];
  ctx.lineTo(upperLast.x, upperLast.y);

  // Smooth rounded cap on right end to bottom contour
  const lowerLast = lowerPts[lowerPts.length - 1];
  const rightMidY = (upperLast.y + lowerLast.y) * 0.5;
  ctx.quadraticCurveTo(upperLast.x + 4, rightMidY, lowerLast.x, lowerLast.y);

  if (lowerPts.length >= 3) {
    for (let i = lowerPts.length - 2; i >= 1; i--) {
      const mx = (lowerPts[i].x + lowerPts[i - 1].x) * 0.5;
      const my = (lowerPts[i].y + lowerPts[i - 1].y) * 0.5;
      ctx.quadraticCurveTo(lowerPts[i].x, lowerPts[i].y, mx, my);
    }
  }
  const lowerFirst = lowerPts[0];
  ctx.lineTo(lowerFirst.x, lowerFirst.y);
  const leftMidY = (lowerFirst.y + upperPts[0].y) * 0.5;
  ctx.quadraticCurveTo(lowerFirst.x - 4, leftMidY, upperPts[0].x, upperPts[0].y);
  ctx.closePath();
}

/**
 * Linearly interpolates the evaluated pitch trace at an exact timestamp (sec)
 * so the playhead pitch-tracker bead glides seamlessly along the curve.
 */
export function sampleTraceMidiAtTime(
  trace: Array<{ timeSec: number; midiPitch: number }>,
  timeSec: number
): number | null {
  if (trace.length === 0) return null;
  if (timeSec < trace[0].timeSec || timeSec > trace[trace.length - 1].timeSec) return null;
  if (trace.length === 1) return trace[0].midiPitch;
  for (let i = 0; i < trace.length - 1; i++) {
    const a = trace[i];
    const b = trace[i + 1];
    if (timeSec >= a.timeSec && timeSec <= b.timeSec) {
      const span = Math.max(1e-6, b.timeSec - a.timeSec);
      const u = (timeSec - a.timeSec) / span;
      return a.midiPitch + (b.midiPitch - a.midiPitch) * u;
    }
  }
  return trace[trace.length - 1].midiPitch;
}
