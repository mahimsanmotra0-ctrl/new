/**
 * Zero-Crossing & Micro-Fade De-Clicking Utilities
 * - 2-5 ms raised-cosine clip edge micro-fades
 * - Sample-accurate fade curves & zero-crossing cut point snapping
 */

export const MIN_MICRO_FADE_MS = 2;
export const MAX_MICRO_FADE_MS = 5;
export const DEFAULT_MICRO_FADE_MS = 3.5;

export function clampMicroFadeMs(fadeMs: number = DEFAULT_MICRO_FADE_MS): number {
  if (!Number.isFinite(fadeMs)) return DEFAULT_MICRO_FADE_MS;
  return Math.max(MIN_MICRO_FADE_MS, Math.min(MAX_MICRO_FADE_MS, fadeMs));
}

export function computeMicroFadeSec(
  playDurationSec: number,
  fadeMs: number = DEFAULT_MICRO_FADE_MS
): number {
  const safeMs = clampMicroFadeMs(fadeMs);
  const maxAllowed = Math.max(0.0005, playDurationSec * 0.25);
  return Math.min(safeMs / 1000, maxAllowed);
}

export function computeMicroFadeSamples(
  sampleRate: number,
  fadeMs: number = DEFAULT_MICRO_FADE_MS
): number {
  const sr = Math.max(8000, Number.isFinite(sampleRate) ? sampleRate : 44100);
  const ms = clampMicroFadeMs(fadeMs);
  return Math.max(16, Math.round((sr * ms) / 1000));
}

/**
 * Raised-cosine fade curve (zero derivative at endpoints 0 & 1 for clickless joins).
 */
export function computeCosineFadeGain(progress01: number, direction: 'in' | 'out'): number {
  const t = Math.max(0, Math.min(1, Number.isFinite(progress01) ? progress01 : 0));
  return direction === 'in'
    ? 0.5 * (1 - Math.cos(Math.PI * t))
    : 0.5 * (1 + Math.cos(Math.PI * t));
}

/**
 * Populate or create a unit [0..1] cosine fade curve suitable for GainNode.setValueCurveAtTime().
 */
export function buildCosineFadeCurve(
  steps: number,
  direction: 'in' | 'out',
  out?: Float32Array<ArrayBuffer>
): Float32Array<ArrayBuffer> {
  const count = Math.max(2, Math.round(steps));
  const buf = out && out.length >= count ? out : new Float32Array(count);
  for (let i = 0; i < count; i++) {
    buf[i] = computeCosineFadeGain(i / (count - 1), direction);
  }
  return buf;
}

/**
 * Apply 2-5 ms raised-cosine fade-in & fade-out directly to PCM buffers.
 */
export function applyMicroFadesInPlace(
  channels: ArrayLike<Float32Array>,
  sampleRate: number,
  fadeMs: number = DEFAULT_MICRO_FADE_MS
): number {
  if (!channels || channels.length === 0) return 0;
  const totalFrames = channels[0].length;
  if (totalFrames < 4) return 0;
  const fadeFrames = Math.min(Math.floor(totalFrames / 2), computeMicroFadeSamples(sampleRate, fadeMs));
  for (let c = 0; c < channels.length; c++) {
    const ch = channels[c];
    for (let i = 0; i < fadeFrames; i++) {
      const gIn = computeCosineFadeGain(i / fadeFrames, 'in');
      const gOut = computeCosineFadeGain(i / fadeFrames, 'out');
      ch[i] *= gIn;
      ch[totalFrames - fadeFrames + i] *= gOut;
    }
  }
  return fadeFrames;
}

/**
 * Search within +-searchWindowSamples around targetSampleIndex for the nearest zero crossing.
 * Prefers sign reversals closest to targetSampleIndex, breaking ties by lowest amplitude.
 */
export function findNearestZeroCrossingSample(
  samples: ArrayLike<number>,
  targetSampleIndex: number,
  searchWindowSamples: number
): number {
  const len = samples.length;
  if (len <= 2) return Math.max(0, Math.min(len - 1, Math.round(targetSampleIndex)));

  const target = Math.max(1, Math.min(len - 2, Math.round(targetSampleIndex)));
  const win = Math.max(0, Math.round(searchWindowSamples));
  if (win === 0) return target;

  const lo = Math.max(1, target - win);
  const hi = Math.min(len - 1, target + win);

  let bestCrossIdx = -1;
  let bestCrossDist = Infinity;
  let bestCrossAmp = Infinity;

  let quietestIdx = target;
  let quietestAmp = Math.abs(samples[target] || 0);

  for (let i = lo; i <= hi; i++) {
    const prev = samples[i - 1] || 0;
    const cur = samples[i] || 0;
    const absCur = Math.abs(cur);
    if (absCur < quietestAmp) {
      quietestAmp = absCur;
      quietestIdx = i;
    }

    const crossed = (prev <= 0 && cur > 0) || (prev >= 0 && cur < 0) || cur === 0;
    if (!crossed) continue;

    const candidate = Math.abs(prev) < absCur ? i - 1 : i;
    const dist = Math.abs(candidate - target);
    const amp = Math.min(Math.abs(prev), absCur);
    if (dist < bestCrossDist || (dist === bestCrossDist && amp < bestCrossAmp)) {
      bestCrossDist = dist;
      bestCrossIdx = candidate;
      bestCrossAmp = amp;
    }
  }

  return bestCrossIdx !== -1 ? bestCrossIdx : quietestIdx;
}

/**
 * Map a proposed timeline beat split point to the nearest audio zero crossing within +-maxSearchMs,
 * clamped safely inside the audio clip boundaries.
 */
export function snapSplitBeatToZeroCrossing(params: {
  rawSplitBeat: number;
  clipStartBeat: number;
  clipDurationBeats: number;
  clipTrimStart: number;
  clipTrimEnd: number;
  bpm: number;
  sampleRate: number;
  channelData: ArrayLike<number>;
  maxSearchMs?: number;
}): number {
  const {
    rawSplitBeat,
    clipStartBeat,
    clipDurationBeats,
    clipTrimStart,
    clipTrimEnd,
    bpm,
    sampleRate,
    channelData,
    maxSearchMs = 12,
  } = params;

  const totalSamples = channelData.length;
  if (totalSamples < 4 || clipDurationBeats <= 0.05) return rawSplitBeat;

  const clipEndBeat = clipStartBeat + clipDurationBeats;
  if (rawSplitBeat <= clipStartBeat + 0.02 || rawSplitBeat >= clipEndBeat - 0.02) {
    return rawSplitBeat;
  }

  const trimA = Math.max(0, Math.min(1, clipTrimStart));
  const trimB = Math.max(trimA + 0.001, Math.min(1, clipTrimEnd));
  const trimSpan = trimB - trimA;

  const frac = (rawSplitBeat - clipStartBeat) / clipDurationBeats;
  const normPos = trimA + frac * trimSpan;
  const targetSample = Math.round(normPos * (totalSamples - 1));

  const sr = Math.max(8000, sampleRate || 44100);
  const maxSamplesByWindow = Math.round((sr * Math.max(1, maxSearchMs)) / 1000);
  const clipTrimStartSample = Math.ceil(trimA * (totalSamples - 1)) + 8;
  const clipTrimEndSample = Math.floor(trimB * (totalSamples - 1)) - 8;
  if (clipTrimEndSample <= clipTrimStartSample) return rawSplitBeat;

  const zeroIdx = findNearestZeroCrossingSample(channelData, targetSample, maxSamplesByWindow);
  const boundedIdx = Math.max(clipTrimStartSample, Math.min(clipTrimEndSample, zeroIdx));
  const newNorm = boundedIdx / (totalSamples - 1);
  const newFrac = (newNorm - trimA) / trimSpan;
  const snappedBeat = clipStartBeat + newFrac * clipDurationBeats;
  const secPerBeat = 60 / Math.max(20, bpm || 128);
  const maxBeatShift = (maxSearchMs / 1000) / secPerBeat + 0.01;
  if (Math.abs(snappedBeat - rawSplitBeat) > maxBeatShift) {
    return rawSplitBeat;
  }
  return Number(snappedBeat.toFixed(5));
}
