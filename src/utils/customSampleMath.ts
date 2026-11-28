/**
 * Pure utilities for unlimited-length custom sample loading:
 * - Adaptive high-resolution peak decimation (no fixed coarse truncation on long tracks)
 * - Clean human-readable duration & byte size formatting
 * - Beat span calculation across arbitrary multi-minute / multi-hour files
 */

export function computeSamplePeakCount(durationSeconds: number): number {
  const safeDur = Math.max(0.1, Number.isFinite(durationSeconds) ? durationSeconds : 1);
  // 24 bins/sec baseline, clamped between 512 (short hits) and 8192 (hour-long stems)
  return Math.min(8192, Math.max(512, Math.ceil(safeDur * 24)));
}

export function extractSamplePeaksFromChannel(
  channelData: Float32Array,
  durationSeconds: number
): number[] {
  if (!channelData || channelData.length === 0) return [];
  const peakCount = Math.min(channelData.length, computeSamplePeakCount(durationSeconds));
  const step = Math.max(1, Math.floor(channelData.length / peakCount));
  const peaks: number[] = [];
  for (let i = 0; i < peakCount; i++) {
    const start = i * step;
    const end = Math.min(channelData.length, start + step);
    let max = 0;
    for (let j = start; j < end; j++) {
      const abs = Math.abs(channelData[j]);
      if (abs > max) max = abs;
    }
    peaks.push(Math.round(max * 1000) / 1000);
  }
  return peaks;
}

export function formatSampleDuration(durationSeconds: number): string {
  const safe = Math.max(0, Number.isFinite(durationSeconds) ? durationSeconds : 0);
  if (safe < 60) {
    return `${safe.toFixed(safe < 10 ? 1 : 0)}s`;
  }
  const totalSec = Math.round(safe);
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatSampleByteSize(byteLength: number): string {
  const safe = Math.max(0, Number.isFinite(byteLength) ? byteLength : 0);
  const kb = Math.round(safe / 1024);
  if (kb >= 1024 * 1024) {
    return `${(safe / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  if (kb >= 1024) {
    return `${(safe / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, kb)} KB`;
}

export function computeSampleDurationBeats(durationSeconds: number, bpm: number): number {
  const safeBpm = Math.max(20, Math.min(400, Number.isFinite(bpm) ? bpm : 120));
  const safeDur = Math.max(0.05, Number.isFinite(durationSeconds) ? durationSeconds : 1);
  return Math.max(1, Math.round((safeDur / (60 / safeBpm)) * 4) / 4);
}
