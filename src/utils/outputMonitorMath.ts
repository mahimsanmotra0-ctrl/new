export type OutputMonitorMode = 'oscilloscope' | 'spectrogram';

export interface OutputMonitorConfig {
  mode: OutputMonitorMode;
  stereo: boolean;
  long: boolean;
  widthPx: number;
}

export const DEFAULT_OUTPUT_MONITOR_WIDTH_PX = 164;
export const LONG_OUTPUT_MONITOR_WIDTH_PX = 280;
export const MIN_OUTPUT_MONITOR_WIDTH_PX = 112;
export const MAX_OUTPUT_MONITOR_WIDTH_PX = 360;

export function clampMonitorWidthPx(widthPx: number): number {
  if (!Number.isFinite(widthPx)) return DEFAULT_OUTPUT_MONITOR_WIDTH_PX;
  return Math.max(
    MIN_OUTPUT_MONITOR_WIDTH_PX,
    Math.min(MAX_OUTPUT_MONITOR_WIDTH_PX, Math.round(widthPx))
  );
}

/**
 * Convert linear peak amplitude (0..2+) to dBFS (-60..+6).
 */
export function linearPeakToDb(linear: number): number {
  const safe = Math.max(0, Number.isFinite(linear) ? linear : 0);
  if (safe <= 0.0001) return -60;
  return Math.max(-60, Math.min(6, 20 * Math.log10(safe)));
}

/**
 * Normalize linear peak amplitude into 0..1 bar fill for a meter spanning -54 dB .. +3 dB.
 */
export function linearPeakToMeterNorm(linear: number): number {
  const db = linearPeakToDb(linear);
  const minDb = -54;
  const maxDb = 3;
  return Math.max(0, Math.min(1, (db - minDb) / (maxDb - minDb)));
}

export interface PeakColorZone {
  zone: 'normal' | 'hot' | 'clip';
  isClipping: boolean;
}

/**
 * Determine meter warning/clipping color zone (clips at >= 0 dBFS / 0.995 linear).
 */
export function resolvePeakMeterZone(linear: number): PeakColorZone {
  if (!Number.isFinite(linear) || linear < 0.707) {
    return { zone: 'normal', isClipping: false };
  }
  if (linear >= 0.995) {
    return { zone: 'clip', isClipping: true };
  }
  return { zone: 'hot', isClipping: false };
}

/**
 * Downsample raw WebAudio time-domain samples into N display samples (-1..1) with trigger stabilization.
 */
export function downsampleOscilloscopeWave(
  samples: ArrayLike<number>,
  pointCount: number
): number[] {
  const count = Math.max(8, Math.floor(pointCount));
  const len = samples.length;
  if (len === 0) return new Array(count).fill(0);

  // Zero-crossing upward edge trigger inside first third for stable FL-like oscilloscope
  let triggerIdx = 0;
  const searchLimit = Math.floor(len * 0.4);
  for (let i = 1; i < searchLimit; i++) {
    if (samples[i - 1] < 0 && samples[i] >= 0) {
      triggerIdx = i;
      break;
    }
  }

  const usableLen = Math.max(count, len - triggerIdx);
  const out: number[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const t = i / Math.max(1, count - 1);
    const idx = Math.min(len - 1, triggerIdx + Math.floor(t * (usableLen - 1)));
    const val = samples[idx];
    out[i] = Number.isFinite(val) ? Math.max(-1, Math.min(1, val)) : 0;
  }
  return out;
}

/**
 * Map FFT byte frequency bins (0..255) into log-spaced spectrum columns (0..1 amplitude).
 */
export function mapFrequencyBinsToLogBars(
  freqBytes: ArrayLike<number>,
  barCount: number,
  sampleRate: number = 48000
): number[] {
  const count = Math.max(8, Math.floor(barCount));
  const binCount = freqBytes.length;
  if (binCount === 0) return new Array(count).fill(0);

  const nyquist = Math.max(8000, sampleRate / 2);
  const minHz = 28;
  const maxHz = Math.min(18000, nyquist);
  const logMin = Math.log10(minHz);
  const logMax = Math.log10(maxHz);

  const bars: number[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const f0 = Math.pow(10, logMin + ((i / count) * (logMax - logMin)));
    const f1 = Math.pow(10, logMin + (((i + 1) / count) * (logMax - logMin)));
    const b0 = Math.max(0, Math.min(binCount - 1, Math.floor((f0 / nyquist) * binCount)));
    const b1 = Math.max(b0, Math.min(binCount - 1, Math.ceil((f1 / nyquist) * binCount)));

    let peak = 0;
    for (let b = b0; b <= b1; b++) {
      const v = (freqBytes[b] ?? 0) / 255;
      if (v > peak) peak = v;
    }
    bars[i] = Math.max(0, Math.min(1, peak));
  }
  return bars;
}
