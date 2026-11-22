/**
 * Pure utilities for lossless, reversible sample playback & waveform mirroring
 * across Drum Rack pads and Simpler tracks.
 */

export function reverseFloat32Channels(channels: ReadonlyArray<Float32Array>): Float32Array[] {
  return channels.map((ch) => {
    const out = new Float32Array(ch.length);
    const last = ch.length - 1;
    for (let i = 0; i < ch.length; i++) {
      out[i] = ch[last - i];
    }
    return out;
  });
}

export function reversePeaksArray(peaks: ReadonlyArray<number>): number[] {
  if (!peaks || peaks.length === 0) return [];
  const out = new Array<number>(peaks.length);
  const last = peaks.length - 1;
  for (let i = 0; i < peaks.length; i++) {
    out[i] = peaks[last - i];
  }
  return out;
}

/**
 * Mirrors normalized [trimStart, trimEnd] around 0.5 when flipping direction
 * so the exact same audio slice remains selected in reverse.
 */
export function mirrorTrimRange(
  trimStart: number,
  trimEnd: number
): { trimStart: number; trimEnd: number } {
  const safeStart = Number.isFinite(trimStart) ? Math.max(0, Math.min(0.9999, trimStart)) : 0;
  const safeEnd = Number.isFinite(trimEnd)
    ? Math.max(safeStart + 0.0001, Math.min(1, trimEnd))
    : 1;
  const nextStart = Math.max(0, Math.min(0.9999, 1 - safeEnd));
  const nextEnd = Math.max(nextStart + 0.0001, Math.min(1, 1 - safeStart));
  return {
    trimStart: Number(nextStart.toFixed(6)),
    trimEnd: Number(nextEnd.toFixed(6)),
  };
}

export function getEffectiveSampleBufferKey(bufferId: string, reverse?: boolean): string {
  return reverse ? `${bufferId}::rev` : bufferId;
}
