/**
 * Studio-Grade Tap Tempo Engine
 * Features:
 * - Rolling timestamp history (up to 8 taps)
 * - Automatic session reset on pauses > 2200ms
 * - Median-interval outlier rejection to prevent accidental double-tap / hesitation spikes
 * - Recency-weighted interval smoothing + clean 0.1 BPM precision clamped to [40, 240]
 */

export const TAP_TEMPO_TIMEOUT_MS = 2200;
export const TAP_TEMPO_MAX_HISTORY = 8;
export const TAP_TEMPO_MIN_BPM = 40;
export const TAP_TEMPO_MAX_BPM = 240;

export interface TapTempoState {
  taps: number[];
  lastTapMs: number | null;
}

export interface TapTempoResult {
  nextState: TapTempoState;
  bpm: number | null;
  tapCount: number;
  isReset: boolean;
  confidence: 'waiting' | 'locking' | 'locked';
}

export function getTapBeatIntervalMs(bpm: number): number {
  const safeBpm = clampTapBpm(bpm);
  return Math.round(60000 / safeBpm);
}

export function createInitialTapTempoState(): TapTempoState {
  return { taps: [], lastTapMs: null };
}

export function clampTapBpm(bpm: number): number {
  if (!Number.isFinite(bpm)) return 120;
  const clamped = Math.max(TAP_TEMPO_MIN_BPM, Math.min(TAP_TEMPO_MAX_BPM, bpm));
  return Math.round(clamped * 10) / 10;
}

export function isTapSessionActive(state: TapTempoState, nowMs: number): boolean {
  if (state.lastTapMs === null || state.taps.length === 0) return false;
  return nowMs - state.lastTapMs <= TAP_TEMPO_TIMEOUT_MS && nowMs >= state.lastTapMs;
}

function computeMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) * 0.5;
}

export function recordTapTempo(
  state: TapTempoState,
  timestampMs: number
): TapTempoResult {
  const safeNow = Number.isFinite(timestampMs) ? timestampMs : 0;
  const prevTaps = state.taps;
  const lastTap = prevTaps.length > 0 ? prevTaps[prevTaps.length - 1] : null;
  const shouldReset =
    lastTap === null ||
    safeNow <= lastTap ||
    safeNow - lastTap > TAP_TEMPO_TIMEOUT_MS;

  const nextTaps = shouldReset
    ? [safeNow]
    : [...prevTaps, safeNow].slice(-TAP_TEMPO_MAX_HISTORY);

  const nextState: TapTempoState = {
    taps: nextTaps,
    lastTapMs: safeNow,
  };

  if (nextTaps.length < 2) {
    return {
      nextState,
      bpm: null,
      tapCount: nextTaps.length,
      isReset: shouldReset,
      confidence: 'waiting',
    };
  }

  const rawIntervals: number[] = [];
  for (let i = 1; i < nextTaps.length; i++) {
    const dt = nextTaps[i] - nextTaps[i - 1];
    if (dt >= 80 && dt <= TAP_TEMPO_TIMEOUT_MS) {
      rawIntervals.push(dt);
    }
  }

  if (rawIntervals.length === 0) {
    return {
      nextState,
      bpm: null,
      tapCount: nextTaps.length,
      isReset: false,
      confidence: 'waiting',
    };
  }

  // Outlier rejection when 3+ intervals exist: discard intervals diverging >35% from median
  let filteredIntervals = rawIntervals;
  if (rawIntervals.length >= 3) {
    const median = computeMedian(rawIntervals);
    if (median > 0) {
      const inliers = rawIntervals.filter((dt) => Math.abs(dt - median) / median <= 0.35);
      if (inliers.length > 0) {
        filteredIntervals = inliers;
      }
    }
  }

  // Recency-weighted mean favors stable latest tempo adjustments while preserving steady groove
  let weightedSum = 0;
  let totalWeight = 0;
  for (let i = 0; i < filteredIntervals.length; i++) {
    const weight = i + 1;
    weightedSum += filteredIntervals[i] * weight;
    totalWeight += weight;
  }

  const avgIntervalMs = weightedSum / Math.max(1, totalWeight);
  const rawBpm = 60000 / Math.max(1, avgIntervalMs);
  const bpm = clampTapBpm(rawBpm);

  return {
    nextState,
    bpm,
    tapCount: nextTaps.length,
    isReset: false,
    confidence: filteredIntervals.length >= 3 ? 'locked' : 'locking',
  };
}
