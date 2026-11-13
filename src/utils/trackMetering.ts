/**
 * Pure stereo audio metering & pan-balance utilities for per-track and master VU bars.
 */

export interface StereoLevels {
  left: number; // 0..100
  right: number; // 0..100
}

/**
 * Constant-power stereo panning law matching WebAudio StereoPannerNode & WASM TrackBus.
 * Returns normalized left and right channel linear gains in [0..1.5].
 */
export function computePanChannelGains(
  pan: number,
  volume: number = 1,
  muted: boolean = false
): { leftGain: number; rightGain: number } {
  if (muted || volume <= 0) {
    return { leftGain: 0, rightGain: 0 };
  }
  const clampedPan = Math.max(-1, Math.min(1, Number.isFinite(pan) ? pan : 0));
  const clampedVol = Math.max(0, Math.min(1.5, Number.isFinite(volume) ? volume : 0));
  const panNorm = (clampedPan + 1) * 0.5; // 0 = hard left, 0.5 = center, 1 = hard right
  return {
    leftGain: clampedVol * Math.sqrt(1 - panNorm),
    rightGain: clampedVol * Math.sqrt(panNorm),
  };
}

/**
 * Compute peak absolute amplitude from a time-domain Float32Array buffer.
 */
export function computePeakFromSamples(samples: ArrayLike<number>): number {
  let maxVal = 0;
  for (let i = 0; i < samples.length; i++) {
    const abs = Math.abs(samples[i]);
    if (abs > maxVal) maxVal = abs;
  }
  return maxVal;
}

/**
 * Convert linear peak amplitude [0..1+] to a perceptual 0..100 meter percentage
 * using a slight log/sqrt curve so quiet signals remain visible and hot signals hit red.
 */
export function peakToMeterPercent(peak: number): number {
  if (!Number.isFinite(peak) || peak <= 0.0005) return 0;
  const clamped = Math.min(1.25, peak);
  // Perceptual curve: sqrt boost for low-mid levels while preserving headroom at top
  const scaled = Math.pow(clamped, 0.68) * 100;
  return Math.max(0, Math.min(100, Math.round(scaled)));
}

/**
 * Apply fast-attack, smooth-release VU meter ballistics.
 */
export function stepMeterBallistics(
  previous: StereoLevels,
  target: StereoLevels,
  releaseFactor: number = 0.65
): StereoLevels {
  const nextL =
    target.left >= previous.left
      ? target.left
      : Math.floor(previous.left * releaseFactor + target.left * (1 - releaseFactor));
  const nextR =
    target.right >= previous.right
      ? target.right
      : Math.floor(previous.right * releaseFactor + target.right * (1 - releaseFactor));

  return {
    left: nextL < 1 ? 0 : Math.min(100, nextL),
    right: nextR < 1 ? 0 : Math.min(100, nextR),
  };
}

/**
 * Format human-readable panning & active stereo output direction badge.
 */
export function formatPanLabel(pan: number): string {
  const clamped = Math.max(-1, Math.min(1, Number.isFinite(pan) ? pan : 0));
  if (Math.abs(clamped) < 0.04) return 'C';
  return clamped < 0
    ? `${Math.round(-clamped * 50)}L`
    : `${Math.round(clamped * 50)}R`;
}

/**
 * Describe active stereo output routing/balance according to applied pan & real-time levels.
 */
export function describePanAudioRouting(
  pan: number,
  levels: StereoLevels,
  muted: boolean = false
): string {
  if (muted) return 'MUTE';
  const panTag = formatPanLabel(pan);
  const hasSignal = levels.left > 1 || levels.right > 1;
  if (!hasSignal) return panTag;
  if (pan <= -0.85 || (levels.left > 2 && levels.right <= 1)) return `${panTag} • L ONLY`;
  if (pan >= 0.85 || (levels.right > 2 && levels.left <= 1)) return `${panTag} • R ONLY`;
  if (pan < -0.04) return `${panTag} • L>${Math.round((levels.right / Math.max(1, levels.left)) * 100)}%R`;
  if (pan > 0.04) return `${panTag} • R>${Math.round((levels.left / Math.max(1, levels.right)) * 100)}%L`;
  return 'C • L=R';
}
