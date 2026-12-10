export interface DragWigglePhysicsState {
  lastX: number;
  lastY: number;
  lastTimestampMs: number;
  vx: number;
  vy: number;
  angleDeg: number;
  liftY: number;
  scale: number;
}

export interface DragWiggleStepOptions {
  maxTiltDeg?: number;
  tiltSensitivity?: number;
  liftScale?: number;
  activeLiftY?: number;
  velocitySmoothing?: number;
}

const DEFAULT_MAX_TILT = 2.1;
const DEFAULT_SENSITIVITY = 0.09;
const DEFAULT_LIFT_SCALE = 1.012;
const DEFAULT_LIFT_Y = -1.5;

export function createInitialDragWiggleState(
  clientX: number,
  clientY: number,
  timestampMs: number = 0
): DragWigglePhysicsState {
  return {
    lastX: clientX,
    lastY: clientY,
    lastTimestampMs: timestampMs,
    vx: 0,
    vy: 0,
    angleDeg: 0,
    liftY: DEFAULT_LIFT_Y,
    scale: DEFAULT_LIFT_SCALE,
  };
}

export function clampDragTilt(value: number, maxDeg: number): number {
  const safeMax = Math.max(0.2, Math.abs(maxDeg));
  if (!Number.isFinite(value)) return 0;
  return Math.max(-safeMax, Math.min(safeMax, value));
}

/**
 * Computes restrained, FL-Studio-inspired damped tilt & lift from pointer motion.
 * Keeps rotation subtle (<= ~2.1 deg) so floating windows, clips, tracks, and browser
 * items feel tactile and alive without jittering or obscuring drop targets.
 */
export function stepDragWiggleState(
  prev: DragWigglePhysicsState,
  clientX: number,
  clientY: number,
  timestampMs: number,
  options?: DragWiggleStepOptions
): DragWigglePhysicsState {
  const maxTiltDeg = options?.maxTiltDeg ?? DEFAULT_MAX_TILT;
  const sensitivity = options?.tiltSensitivity ?? DEFAULT_SENSITIVITY;
  const liftScale = options?.liftScale ?? DEFAULT_LIFT_SCALE;
  const activeLiftY = options?.activeLiftY ?? DEFAULT_LIFT_Y;
  const smoothing = Math.max(0.08, Math.min(0.85, options?.velocitySmoothing ?? 0.34));

  const rawDt = timestampMs - prev.lastTimestampMs;
  const dtMs = Number.isFinite(rawDt) && rawDt > 1 ? Math.min(120, rawDt) : 16;

  const dx = clientX - prev.lastX;
  const dy = clientY - prev.lastY;

  const instVx = (dx / dtMs) * 16;
  const instVy = (dy / dtMs) * 16;

  const vx = prev.vx * (1 - smoothing) + instVx * smoothing;
  const vy = prev.vy * (1 - smoothing) + instVy * smoothing;

  const targetAngle = clampDragTilt(vx * sensitivity, maxTiltDeg);
  const angleDeg = prev.angleDeg * 0.48 + targetAngle * 0.52;

  return {
    lastX: clientX,
    lastY: clientY,
    lastTimestampMs: timestampMs,
    vx: Math.abs(vx) < 0.01 ? 0 : vx,
    vy: Math.abs(vy) < 0.01 ? 0 : vy,
    angleDeg: Math.abs(angleDeg) < 0.01 ? 0 : Number(angleDeg.toFixed(3)),
    liftY: activeLiftY,
    scale: liftScale,
  };
}

export function decayDragWiggleState(prev: DragWigglePhysicsState): DragWigglePhysicsState {
  const nextVx = prev.vx * 0.52;
  const nextVy = prev.vy * 0.52;
  const nextAngle = prev.angleDeg * 0.52;
  return {
    ...prev,
    vx: Math.abs(nextVx) < 0.02 ? 0 : nextVx,
    vy: Math.abs(nextVy) < 0.02 ? 0 : nextVy,
    angleDeg: Math.abs(nextAngle) < 0.02 ? 0 : Number(nextAngle.toFixed(3)),
  };
}

export function formatDragWiggleTransform(
  angleDeg: number,
  scale: number = 1,
  offsetY: number = 0,
  offsetX: number = 0
): string {
  const safeAngle = Number.isFinite(angleDeg) ? angleDeg : 0;
  const safeScale = Number.isFinite(scale) ? scale : 1;
  const safeX = Number.isFinite(offsetX) ? offsetX : 0;
  const safeY = Number.isFinite(offsetY) ? offsetY : 0;
  return `translate3d(${safeX.toFixed(1)}px, ${safeY.toFixed(1)}px, 0) rotate(${safeAngle.toFixed(2)}deg) scale(${safeScale.toFixed(4)})`;
}
