/**
 * Pure Parameter Control Utilities for Knobs, Faders, and Direct Value Entry
 * - Pointer-lock movementY delta calculation (Shift = 0.15x fine control)
 * - Modifier reset check (Ctrl/Cmd + click)
 * - Inline numeric text input parsing, unit stripping & [min, max] clamping
 */

export const KNOB_NORMAL_SENSITIVITY = 0.005;
export const KNOB_SHIFT_MULTIPLIER = 0.15;

export function quantizeAndClampValue(
  rawVal: number,
  min: number,
  max: number,
  step?: number
): number {
  let nextVal = Math.max(min, Math.min(max, rawVal));
  if (step && step > 0) {
    nextVal = Math.round((nextVal - min) / step) * step + min;
  }
  nextVal = Math.max(min, Math.min(max, nextVal));
  return Number(nextVal.toFixed(4));
}

/**
 * Computes next knob value from vertical pointer movement delta (movementY or delta clientY).
 * Note: negative movementY = mouse moved UP = value increases.
 */
export function computeKnobPointerDeltaValue(params: {
  currentValue: number;
  movementY: number;
  min: number;
  max: number;
  step?: number;
  shiftKey: boolean;
  baseSensitivity?: number;
}): { nextUnquantized: number; nextQuantized: number } {
  const {
    currentValue,
    movementY,
    min,
    max,
    step,
    shiftKey,
    baseSensitivity = KNOB_NORMAL_SENSITIVITY,
  } = params;
  const sensitivity = shiftKey ? baseSensitivity * KNOB_SHIFT_MULTIPLIER : baseSensitivity;
  const range = Math.max(1e-6, max - min);
  const deltaUp = -movementY;
  const nextUnquantized = Math.max(min, Math.min(max, currentValue + deltaUp * sensitivity * range));
  return {
    nextUnquantized,
    nextQuantized: quantizeAndClampValue(nextUnquantized, min, max, step),
  };
}

/**
 * True when Ctrl or Cmd modifier is held during pointer click to reset control to defaultValue.
 */
export function isResetModifierClick(e: { ctrlKey?: boolean; metaKey?: boolean }): boolean {
  return Boolean(e.ctrlKey || e.metaKey);
}

/**
 * Parse direct numeric entry from inline parameter text input, stripping common DAW units.
 * Returns null if input is invalid/NaN so callers can cancel cleanly.
 */
export function parseAndClampParameterInput(
  rawText: string,
  min: number,
  max: number,
  step?: number,
  options?: { isPercentDisplay?: boolean }
): number | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  // Strip common unit suffixes cleanly (dB, %, Hz, ms, st, c, b, x, s)
  const stripped = trimmed
    .replace(/\s*(db|dbtp|hz|khz|ms|st|%|s|c|b|x)$/i, '')
    .trim();

  if (!stripped || !/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(stripped)) {
    return null;
  }

  let parsed = Number(stripped);
  if (!Number.isFinite(parsed)) return null;

  if (options?.isPercentDisplay && max <= 2.0 && min >= 0) {
    // Allow users entering e.g. "85" or "85%" for normalized 0..1.5 volume controls
    parsed = parsed / 100;
  }

  return quantizeAndClampValue(parsed, min, max, step);
}
