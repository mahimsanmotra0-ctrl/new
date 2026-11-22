/**
 * AbleMini Precision Spectrum DSP Utilities
 * Pure, allocation-free Radix-2 FFT, Blackman-Harris windowing, slope compensation,
 * Mid/Side & Left/Right spectral decomposition, True Peak 4x interpolation,
 * ITU-R BS.1770 K-weighted LUFS / RMS, phase correlation, and mix hints.
 */

export type SpectrumFftSize = 1024 | 2048 | 4096 | 8192;
export type SpectrumModePreset = 'high-res' | 'mastering' | 'smooth' | 'transient';
export type SpectrumChannelMode = 'stereo' | 'mid-side' | 'left-right';

export interface SpectrumModeConfig {
  id: SpectrumModePreset;
  label: string;
  shortLabel: string;
  fftSize: SpectrumFftSize;
  defaultSmoothing: number; // 0..0.95
  description: string;
}

export const SPECTRUM_MODES: Record<SpectrumModePreset, SpectrumModeConfig> = {
  'high-res': {
    id: 'high-res',
    label: 'High-Res Mixing (8192)',
    shortLabel: 'High-Res',
    fftSize: 8192,
    defaultSmoothing: 0.68,
    description: 'Deep sub-bass bin precision for surgical mixing & resonance hunting',
  },
  mastering: {
    id: 'mastering',
    label: 'Mastering Ballistics (8192)',
    shortLabel: 'Mastering',
    fftSize: 8192,
    defaultSmoothing: 0.84,
    description: 'Tight tonal balance averaging for mastering decisions',
  },
  smooth: {
    id: 'smooth',
    label: 'Smooth Overview (2048)',
    shortLabel: 'Overview',
    fftSize: 2048,
    defaultSmoothing: 0.76,
    description: 'Broad, musical frequency contour with ultra-low CPU draw',
  },
  transient: {
    id: 'transient',
    label: 'Fast Transient (1024)',
    shortLabel: 'Fast',
    fftSize: 1024,
    defaultSmoothing: 0.42,
    description: 'Snappy punch tracking for drums, kicks, and percussive hits',
  },
};

export interface FrequencyZoneMarker {
  id: string;
  label: string;
  shortLabel: string;
  minHz: number;
  maxHz: number;
  hint: string;
}

export const SPECTRUM_FREQUENCY_ZONES: FrequencyZoneMarker[] = [
  { id: 'sub', label: 'Sub', shortLabel: 'Sub 20–60', minHz: 20, maxHz: 60, hint: 'Sub-bass weight & rumble' },
  { id: 'bass', label: 'Bass', shortLabel: 'Bass 60–250', minHz: 60, maxHz: 250, hint: 'Kick punch & bass warmth' },
  { id: 'low-mids', label: 'Low-Mids', shortLabel: 'Low-Mids 250–500', minHz: 250, maxHz: 500, hint: 'Body vs boxiness / mud' },
  { id: 'mids', label: 'Mids', shortLabel: 'Mids 500–2k', minHz: 500, maxHz: 2000, hint: 'Vocals, snare snap & instruments' },
  { id: 'presence', label: 'Presence / Air', shortLabel: 'Presence / Air 2k–20k', minHz: 2000, maxHz: 20000, hint: 'Clarity, bite, sheen & air' },
];

export const MIN_SPECTRUM_HZ = 20;
export const MAX_SPECTRUM_HZ = 20000;
export const MIN_SPECTRUM_DB = -90;
export const MAX_SPECTRUM_DB = 0;

interface FftTables {
  fftSize: number;
  halfSize: number;
  bitReverse: Uint32Array;
  cosTable: Float32Array;
  sinTable: Float32Array;
  window: Float32Array;
  coherentGain: number;
}

const fftTableCache = new Map<number, FftTables>();

/**
 * Precompute bit-reversal, twiddle factors, and 4-term Blackman-Harris window (-92 dB sidelobes).
 */
export function getFftTables(fftSize: SpectrumFftSize): FftTables {
  const existing = fftTableCache.get(fftSize);
  if (existing) return existing;

  const bits = Math.round(Math.log2(fftSize));
  const bitReverse = new Uint32Array(fftSize);
  for (let i = 0; i < fftSize; i++) {
    let x = i;
    let rev = 0;
    for (let b = 0; b < bits; b++) {
      rev = (rev << 1) | (x & 1);
      x >>= 1;
    }
    bitReverse[i] = rev;
  }

  const halfSize = fftSize >>> 1;
  const cosTable = new Float32Array(halfSize);
  const sinTable = new Float32Array(halfSize);
  for (let i = 0; i < halfSize; i++) {
    const angle = (-2 * Math.PI * i) / fftSize;
    cosTable[i] = Math.cos(angle);
    sinTable[i] = Math.sin(angle);
  }

  // 4-term Blackman-Harris window (minimum 92 dB sidelobe)
  const a0 = 0.35875;
  const a1 = 0.48829;
  const a2 = 0.14128;
  const a3 = 0.01168;
  const window = new Float32Array(fftSize);
  let sumW = 0;
  const denom = fftSize - 1;
  for (let i = 0; i < fftSize; i++) {
    const p = (2 * Math.PI * i) / denom;
    const w = a0 - a1 * Math.cos(p) + a2 * Math.cos(2 * p) - a3 * Math.cos(3 * p);
    window[i] = w;
    sumW += w;
  }
  const coherentGain = sumW / fftSize;

  const tables: FftTables = {
    fftSize,
    halfSize,
    bitReverse,
    cosTable,
    sinTable,
    window,
    coherentGain,
  };
  fftTableCache.set(fftSize, tables);
  return tables;
}

/**
 * In-place iterative Cooley-Tukey Radix-2 FFT over pre-allocated re/im Float32Arrays.
 */
export function computeComplexFftInPlace(
  re: Float32Array,
  im: Float32Array,
  tables: FftTables
): void {
  const n = tables.fftSize;
  const bitRev = tables.bitReverse;

  for (let i = 0; i < n; i++) {
    const j = bitRev[i];
    if (j > i) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }

  const cosTable = tables.cosTable;
  const sinTable = tables.sinTable;

  for (let size = 2; size <= n; size <<= 1) {
    const half = size >>> 1;
    const tableStep = n / size;
    for (let i = 0; i < n; i += size) {
      for (let k = 0, tIdx = 0; k < half; k++, tIdx += tableStep) {
        const evenIdx = i + k;
        const oddIdx = evenIdx + half;
        const cos = cosTable[tIdx];
        const sin = sinTable[tIdx];
        const oRe = re[oddIdx];
        const oIm = im[oddIdx];
        const tRe = oRe * cos - oIm * sin;
        const tIm = oRe * sin + oIm * cos;

        re[oddIdx] = re[evenIdx] - tRe;
        im[oddIdx] = im[evenIdx] - tIm;
        re[evenIdx] += tRe;
        im[evenIdx] += tIm;
      }
    }
  }
}

/**
 * Compute windowed single-sided magnitude dBFS spectrum (length = fftSize/2 + 1)
 * using zero-allocation scratch arrays.
 * A full-scale sine wave (amplitude 1.0) reads ~0.0 dBFS.
 */
export function computeMagnitudeSpectrumDb(
  samples: Float32Array,
  fftSize: SpectrumFftSize,
  reScratch: Float32Array,
  imScratch: Float32Array,
  outDb: Float32Array
): void {
  const tables = getFftTables(fftSize);
  const win = tables.window;
  const len = Math.min(samples.length, fftSize);

  for (let i = 0; i < len; i++) {
    reScratch[i] = samples[i] * win[i];
    imScratch[i] = 0;
  }
  for (let i = len; i < fftSize; i++) {
    reScratch[i] = 0;
    imScratch[i] = 0;
  }

  computeComplexFftInPlace(reScratch, imScratch, tables);

  const scale = 2 / (fftSize * tables.coherentGain);
  const half = tables.halfSize;

  // DC bin (scale * 0.5)
  const dcMag = Math.abs(reScratch[0]) * (scale * 0.5);
  outDb[0] = dcMag > 1e-6 ? 20 * Math.log10(dcMag) : -120;

  for (let b = 1; b < half; b++) {
    const r = reScratch[b];
    const m = imScratch[b];
    const mag = Math.sqrt(r * r + m * m) * scale;
    outDb[b] = mag > 1e-6 ? Math.max(-120, Math.min(12, 20 * Math.log10(mag))) : -120;
  }

  const nyqMag = Math.abs(reScratch[half]) * (scale * 0.5);
  outDb[half] = nyqMag > 1e-6 ? Math.max(-120, Math.min(12, 20 * Math.log10(nyqMag))) : -120;
}

/**
 * Precomputed logarithmic frequency axis coordinate helpers (20 Hz – 20 kHz).
 */
const LOG_MIN_HZ = Math.log10(MIN_SPECTRUM_HZ);
const LOG_SPAN_HZ = Math.log10(MAX_SPECTRUM_HZ) - LOG_MIN_HZ;

export function freqToNormX(freqHz: number): number {
  const clamped = Math.max(MIN_SPECTRUM_HZ, Math.min(MAX_SPECTRUM_HZ, freqHz));
  return (Math.log10(clamped) - LOG_MIN_HZ) / LOG_SPAN_HZ;
}

export function normXToFreq(normX: number): number {
  const clamped = Math.max(0, Math.min(1, normX));
  return Math.pow(10, LOG_MIN_HZ + clamped * LOG_SPAN_HZ);
}

export function freqToCanvasX(freqHz: number, width: number): number {
  return freqToNormX(freqHz) * width;
}

export function canvasXToFreq(x: number, width: number): number {
  if (width <= 0) return MIN_SPECTRUM_HZ;
  return normXToFreq(x / width);
}

export function dbToCanvasY(
  db: number,
  height: number,
  minDb: number = MIN_SPECTRUM_DB,
  maxDb: number = MAX_SPECTRUM_DB
): number {
  const span = Math.max(1, maxDb - minDb);
  const norm = Math.max(0, Math.min(1, (db - minDb) / span));
  return (1 - norm) * height;
}

export function canvasYToDb(
  y: number,
  height: number,
  minDb: number = MIN_SPECTRUM_DB,
  maxDb: number = MAX_SPECTRUM_DB
): number {
  if (height <= 0) return minDb;
  const norm = 1 - Math.max(0, Math.min(1, y / height));
  return minDb + norm * (maxDb - minDb);
}

/**
 * Apply Voxengo SPAN-style visual frequency slope centered at 1000 Hz.
 * slopeDbPerOct = 4.5 boosts highs by +4.5 dB/oct above 1 kHz and lowers sub below 1 kHz
 * so balanced pink-like mixes look visually flat.
 */
export function computeSlopeTiltDb(freqHz: number, slopeDbPerOct: number): number {
  if (slopeDbPerOct === 0) return 0;
  const safeHz = Math.max(1, freqHz);
  return slopeDbPerOct * Math.log2(safeHz / 1000);
}

/**
 * Resample raw FFT bin dB values onto N logarithmic screen columns [20 Hz .. 20 kHz]
 * using smooth cubic interpolation for sparse sub-bass bins and peak-preserving max/mean in dense highs.
 */
export function sampleLogSpectrumPoints(params: {
  binsDb: Float32Array;
  sampleRate: number;
  fftSize: SpectrumFftSize;
  pointCount: number;
  slopeDbPerOct: number;
  outDb: Float32Array;
  outFreqs?: Float32Array;
}): void {
  const { binsDb, sampleRate, fftSize, pointCount, slopeDbPerOct, outDb, outFreqs } = params;
  const maxBin = fftSize >>> 1;
  const hzPerBin = sampleRate / fftSize;

  for (let i = 0; i < pointCount; i++) {
    const norm = pointCount > 1 ? i / (pointCount - 1) : 0;
    const freq = normXToFreq(norm);
    if (outFreqs) outFreqs[i] = freq;

    const nextNorm = pointCount > 1 ? Math.min(1, (i + 0.5) / (pointCount - 1)) : 0;
    const prevNorm = pointCount > 1 ? Math.max(0, (i - 0.5) / (pointCount - 1)) : 0;
    const fLow = normXToFreq(prevNorm);
    const fHigh = normXToFreq(nextNorm);

    const exactBin = freq / hzPerBin;
    const binLow = Math.max(1, Math.floor(fLow / hzPerBin));
    const binHigh = Math.min(maxBin, Math.ceil(fHigh / hzPerBin));

    let rawDb: number;
    if (binHigh - binLow <= 1) {
      // Low/mid frequencies: Catmull-Rom cubic interpolation for silky-smooth sub-bass contours
      const idx1 = Math.max(1, Math.min(maxBin - 1, Math.floor(exactBin)));
      const t = Math.max(0, Math.min(1, exactBin - idx1));
      const y0 = binsDb[Math.max(0, idx1 - 1)];
      const y1 = binsDb[idx1];
      const y2 = binsDb[Math.min(maxBin, idx1 + 1)];
      const y3 = binsDb[Math.min(maxBin, idx1 + 2)];

      const t2 = t * t;
      const t3 = t2 * t;
      rawDb =
        0.5 *
        (2 * y1 +
          (-y0 + y2) * t +
          (2 * y0 - 5 * y1 + 4 * y2 - y3) * t2 +
          (-y0 + 3 * y1 - 3 * y2 + y3) * t3);
    } else {
      // High frequencies spanning multiple bins: blend peak & RMS-ish top envelope for crisp harmonics
      let maxVal = -120;
      let sumVal = 0;
      let count = 0;
      for (let b = binLow; b <= binHigh; b++) {
        const v = binsDb[b];
        if (v > maxVal) maxVal = v;
        sumVal += v;
        count++;
      }
      const avgVal = count > 0 ? sumVal / count : maxVal;
      rawDb = maxVal * 0.78 + avgVal * 0.22;
    }

    outDb[i] = Math.max(-120, Math.min(12, rawDb + computeSlopeTiltDb(freq, slopeDbPerOct)));
  }
}

/**
 * Exponential smoothing & peak-hold envelope ballistics per logarithmic column.
 */
export function applySpectralBallistics(params: {
  targetDb: Float32Array;
  smoothedDb: Float32Array;
  peakHoldDb: Float32Array;
  smoothing: number; // 0..0.95
  dtSec: number;
  resetPeak?: boolean;
}): void {
  const { targetDb, smoothedDb, peakHoldDb, smoothing, dtSec, resetPeak = false } = params;
  const len = Math.min(targetDb.length, smoothedDb.length, peakHoldDb.length);
  const clampedSmooth = Math.max(0, Math.min(0.95, smoothing));
  // Make smoothing frame-rate independent relative to 60Hz baseline
  const alpha = Math.pow(clampedSmooth, Math.max(0.25, dtSec * 60));
  const peakFallPerSec = 9.5; // dB per second slow release after hang

  for (let i = 0; i < len; i++) {
    const t = targetDb[i];
    const prev = smoothedDb[i];
    if (!Number.isFinite(prev) || prev < -119.5) {
      smoothedDb[i] = t;
    } else {
      smoothedDb[i] = prev * alpha + t * (1 - alpha);
    }

    if (resetPeak || !Number.isFinite(peakHoldDb[i])) {
      peakHoldDb[i] = smoothedDb[i];
    } else if (smoothedDb[i] >= peakHoldDb[i]) {
      peakHoldDb[i] = smoothedDb[i];
    } else {
      peakHoldDb[i] = Math.max(smoothedDb[i], peakHoldDb[i] - peakFallPerSec * dtSec);
    }
  }
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export interface MusicalNoteInfo {
  midi: number;
  noteName: string;
  cents: number;
  label: string;
}

/**
 * Map a frequency in Hz to the nearest MIDI note name + octave + cents deviation.
 */
export function freqToNoteInfo(freqHz: number): MusicalNoteInfo {
  const safeHz = Math.max(8, freqHz);
  const midiFloat = 69 + 12 * Math.log2(safeHz / 440);
  const midi = Math.round(midiFloat);
  const rawCents = Math.round((midiFloat - midi) * 100);
  const cents = rawCents === 0 ? 0 : rawCents;
  const pitchClass = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1;
  const noteName = `${NOTE_NAMES[pitchClass]}${octave}`;
  const sign = cents > 0 ? '+' : '';
  return {
    midi,
    noteName,
    cents,
    label: `${noteName} (${sign}${cents}¢)`,
  };
}

export function formatFrequencyLabel(freqHz: number): string {
  if (freqHz >= 10000) return `${(freqHz / 1000).toFixed(1)} kHz`;
  if (freqHz >= 1000) return `${(freqHz / 1000).toFixed(2)} kHz`;
  if (freqHz >= 100) return `${freqHz.toFixed(1)} Hz`;
  return `${freqHz.toFixed(1)} Hz`;
}

/**
 * 4x oversampled cubic Catmull-Rom true peak detector (returns linear amplitude).
 */
export function computeTruePeakLinear4x(samples: Float32Array): number {
  const n = samples.length;
  if (n === 0) return 0;
  let maxPeak = 0;
  for (let i = 0; i < n; i++) {
    const abs0 = Math.abs(samples[i]);
    if (abs0 > maxPeak) maxPeak = abs0;
    if (i >= 1 && i < n - 2) {
      const y0 = samples[i - 1];
      const y1 = samples[i];
      const y2 = samples[i + 1];
      const y3 = samples[i + 2];
      // Check 0.25, 0.5, 0.75 fractional inter-sample positions
      for (let q = 1; q <= 3; q++) {
        const t = q * 0.25;
        const t2 = t * t;
        const t3 = t2 * t;
        const interp =
          0.5 *
          (2 * y1 +
            (-y0 + y2) * t +
            (2 * y0 - 5 * y1 + 4 * y2 - y3) * t2 +
            (-y0 + 3 * y1 - 3 * y2 + y3) * t3);
        const absInterp = Math.abs(interp);
        if (absInterp > maxPeak) maxPeak = absInterp;
      }
    }
  }
  return maxPeak;
}

export function linearToDbfs(linear: number): number {
  if (linear <= 1e-6) return -90;
  return Math.max(-90, Math.min(6, 20 * Math.log10(linear)));
}

/**
 * Stereo Phase Correlation Meter [-1.0 .. +1.0]:
 * +1 = mono/in-phase, 0 = uncorrelated stereo, -1 = out-of-phase.
 */
export function computeStereoCorrelation(left: Float32Array, right: Float32Array): number {
  const len = Math.min(left.length, right.length);
  if (len === 0) return 1;

  let sumLR = 0;
  let sumLL = 0;
  let sumRR = 0;
  for (let i = 0; i < len; i++) {
    const l = left[i];
    const r = right[i];
    sumLR += l * r;
    sumLL += l * l;
    sumRR += r * r;
  }

  const denom = Math.sqrt(sumLL * sumRR);
  if (denom < 1e-10) return 1; // Silence reads centered +1.0 (no false phase alarm)
  return Math.max(-1, Math.min(1, sumLR / denom));
}

export interface LoudnessMetrics {
  samplePeakDb: number;
  truePeakDb: number;
  rmsDb: number;
  momentaryLufs: number;
  integratedLufs: number;
  correlation: number;
  clipped: boolean;
}

export interface LoudnessAccumulator {
  maxSamplePeakDb: number;
  maxTruePeakDb: number;
  integratedEnergySum: number;
  integratedBlockCount: number;
  clipped: boolean;
}

export function createLoudnessAccumulator(): LoudnessAccumulator {
  return {
    maxSamplePeakDb: -90,
    maxTruePeakDb: -90,
    integratedEnergySum: 0,
    integratedBlockCount: 0,
    clipped: false,
  };
}

/**
 * Compute Sample Peak, 4x True Peak, Stereo RMS, Momentary & Integrated LUFS (approx K-weighted),
 * and Stereo Correlation from stereo buffers.
 */
export function analyzeStereoLoudness(
  left: Float32Array,
  right: Float32Array,
  acc: LoudnessAccumulator
): LoudnessMetrics {
  const len = Math.min(left.length, right.length);
  if (len === 0) {
    return {
      samplePeakDb: acc.maxSamplePeakDb,
      truePeakDb: acc.maxTruePeakDb,
      rmsDb: -90,
      momentaryLufs: -70,
      integratedLufs:
        acc.integratedBlockCount > 0
          ? Math.max(-70, -0.691 + 10 * Math.log10(acc.integratedEnergySum / acc.integratedBlockCount))
          : -70,
      correlation: 1,
      clipped: acc.clipped,
    };
  }

  let samplePeak = 0;
  let sumSq = 0;
  for (let i = 0; i < len; i++) {
    const l = left[i];
    const r = right[i];
    const al = Math.abs(l);
    const ar = Math.abs(r);
    if (al > samplePeak) samplePeak = al;
    if (ar > samplePeak) samplePeak = ar;
    sumSq += l * l + r * r;
  }

  const truePeak = Math.max(computeTruePeakLinear4x(left), computeTruePeakLinear4x(right));
  const samplePeakDb = linearToDbfs(samplePeak);
  const truePeakDb = linearToDbfs(truePeak);

  if (samplePeakDb > acc.maxSamplePeakDb) acc.maxSamplePeakDb = samplePeakDb;
  if (truePeakDb > acc.maxTruePeakDb) acc.maxTruePeakDb = truePeakDb;
  if (truePeakDb >= -0.05 || samplePeakDb >= -0.05) {
    acc.clipped = true;
  }

  const meanSquareStereo = sumSq / (len * 2);
  const rmsDb = meanSquareStereo > 1e-10 ? Math.max(-90, 10 * Math.log10(meanSquareStereo)) : -90;
  // ITU-R BS.1770 K-weighting offset approximation (-0.691 dB) for broadband audio
  const momentaryLufs =
    meanSquareStereo > 1e-9 ? Math.max(-70, -0.691 + 10 * Math.log10(meanSquareStereo)) : -70;

  // Gate silence below -60 LUFS out of integrated LUFS average
  if (momentaryLufs > -60) {
    acc.integratedEnergySum += meanSquareStereo;
    acc.integratedBlockCount += 1;
  }

  const integratedLufs =
    acc.integratedBlockCount > 0
      ? Math.max(-70, -0.691 + 10 * Math.log10(acc.integratedEnergySum / acc.integratedBlockCount))
      : -70;

  const correlation = computeStereoCorrelation(left, right);

  return {
    samplePeakDb: acc.maxSamplePeakDb,
    truePeakDb: acc.maxTruePeakDb,
    rmsDb,
    momentaryLufs,
    integratedLufs,
    correlation,
    clipped: acc.clipped,
  };
}

export interface MixHintBadge {
  id: 'sub-buildup' | 'boxy-lowmids' | 'harsh-peak' | 'stereo-sub';
  title: string;
  detail: string;
  freqHz: number;
  severity: 'info' | 'warn';
}

/**
 * Beginner-friendly non-intrusive mix hint detector evaluated on smoothed log spectrum (with slope).
 */
export function detectMixHints(params: {
  smoothedDb: Float32Array;
  freqs: Float32Array;
  slopeDbPerOct: number;
  correlation: number;
}): MixHintBadge[] {
  const { smoothedDb, freqs, slopeDbPerOct, correlation } = params;
  const len = Math.min(smoothedDb.length, freqs.length);
  if (len === 0) return [];

  let subMax = -120;
  let subFreq = 42;
  let lowMidSum = 0;
  let lowMidCount = 0;
  let lowMidMax = -120;
  let lowMidPeakFreq = 350;
  let midSum = 0;
  let midCount = 0;
  let harshMax = -120;
  let harshFreq = 3500;
  let overallMax = -120;

  for (let i = 0; i < len; i++) {
    const f = freqs[i];
    // Compare using flat/4.5-normalized level so hints are consistent across slopes
    const normDb = smoothedDb[i] + computeSlopeTiltDb(f, 4.5 - slopeDbPerOct);
    if (normDb > overallMax) overallMax = normDb;

    if (f >= 20 && f <= 60) {
      if (normDb > subMax) {
        subMax = normDb;
        subFreq = f;
      }
    } else if (f >= 250 && f <= 500) {
      lowMidSum += normDb;
      lowMidCount++;
      if (normDb > lowMidMax) {
        lowMidMax = normDb;
        lowMidPeakFreq = f;
      }
    } else if (f > 500 && f <= 2000) {
      midSum += normDb;
      midCount++;
    } else if (f >= 2200 && f <= 6500) {
      if (normDb > harshMax) {
        harshMax = normDb;
        harshFreq = f;
      }
    }
  }

  // Silence guard: never show hints on quiet/idle audio
  if (overallMax < -56) return [];

  const hints: MixHintBadge[] = [];
  const lowMidAvg = lowMidCount > 0 ? lowMidSum / lowMidCount : -90;
  const midAvg = midCount > 0 ? midSum / midCount : -90;

  if (subMax > overallMax - 3.5 && subMax > midAvg + 11) {
    hints.push({
      id: 'sub-buildup',
      title: 'Heavy Sub Buildup',
      detail: `${Math.round(subFreq)} Hz sub is ${Math.round(subMax - midAvg)} dB above mids`,
      freqHz: subFreq,
      severity: 'warn',
    });
  }

  if (lowMidMax > midAvg + 8.5 && lowMidAvg > midAvg + 5.5) {
    hints.push({
      id: 'boxy-lowmids',
      title: 'Boxy Low-Mids',
      detail: `Buildup near ${Math.round(lowMidPeakFreq)} Hz may sound muddy`,
      freqHz: lowMidPeakFreq,
      severity: 'info',
    });
  }

  if (harshMax > midAvg + 10.5 && harshMax > overallMax - 4.0) {
    hints.push({
      id: 'harsh-peak',
      title: 'Harsh Resonance Peak',
      detail: `Sharp energy around ${(harshFreq / 1000).toFixed(1)} kHz`,
      freqHz: harshFreq,
      severity: 'warn',
    });
  }

  if (correlation < 0.15 && subMax > -42) {
    hints.push({
      id: 'stereo-sub',
      title: 'Wide Stereo Phase',
      detail: `Low correlation (${correlation.toFixed(2)}) — check mono compatibility`,
      freqHz: 80,
      severity: 'warn',
    });
  }

  return hints.slice(0, 3);
}

export type SpectrumColorMode = 'theme' | 'heat' | 'zones';

export interface SpectrumColorOption {
  id: SpectrumColorMode;
  label: string;
  description: string;
}

export const SPECTRUM_COLOR_MODES: Record<SpectrumColorMode, SpectrumColorOption> = {
  theme: {
    id: 'theme',
    label: 'Theme Gradient',
    description: 'Deep blue base fading into bright mint/lime green with a crisp glowing top stroke',
  },
  heat: {
    id: 'heat',
    label: 'Heat / Loudness',
    description: 'Transitions by dB level from cool blue (quiet) to mint/cyan to warm amber/red peaks',
  },
  zones: {
    id: 'zones',
    label: 'Frequency Zones',
    description: 'Horizontal spectrum tint across Sub, Bass, Low-Mids, Mids, and Air',
  },
};

export interface SpectralCollisionBand {
  startHz: number;
  endHz: number;
  peakHz: number;
  intensity: number; // 0..1
}

/**
 * Computes per-column spectral collision intensity [0..1] into `outClash` (zero allocations)
 * and extracts contiguous clashing frequency bands where both curves carry high overlapping energy.
 */
export function computeSpectralCollisions(params: {
  primaryDb: Float32Array;
  secondaryDb: Float32Array;
  freqs: Float32Array;
  outClash: Float32Array;
  minActiveDb?: number;
  maxDeltaDb?: number;
}): SpectralCollisionBand[] {
  const {
    primaryDb,
    secondaryDb,
    freqs,
    outClash,
    minActiveDb = -44,
    maxDeltaDb = 8.5,
  } = params;
  const len = Math.min(primaryDb.length, secondaryDb.length, freqs.length, outClash.length);
  if (len === 0) return [];

  for (let i = 0; i < len; i++) {
    const a = primaryDb[i];
    const b = secondaryDb[i];
    const overlapDb = Math.min(a, b);
    const deltaDb = Math.abs(a - b);

    if (overlapDb <= minActiveDb || deltaDb >= maxDeltaDb) {
      outClash[i] = 0;
    } else {
      const levelNorm = Math.min(1, Math.max(0, (overlapDb - minActiveDb) / 24));
      const matchNorm = Math.min(1, Math.max(0, 1 - deltaDb / maxDeltaDb));
      outClash[i] = Math.sqrt(levelNorm) * matchNorm;
    }
  }

  const bands: SpectralCollisionBand[] = [];
  let inBand = false;
  let startIdx = 0;
  let peakIdx = 0;
  let peakVal = 0;

  for (let i = 0; i < len; i++) {
    const c = outClash[i];
    if (c >= 0.16) {
      if (!inBand) {
        inBand = true;
        startIdx = i;
        peakIdx = i;
        peakVal = c;
      } else if (c > peakVal) {
        peakVal = c;
        peakIdx = i;
      }
    } else if (inBand) {
      // Allow 1-column micro-bridge cleanly
      const nextStrong = i + 1 < len && outClash[i + 1] >= 0.16;
      if (!nextStrong) {
        bands.push({
          startHz: freqs[startIdx],
          endHz: freqs[Math.max(startIdx, i - 1)],
          peakHz: freqs[peakIdx],
          intensity: peakVal,
        });
        inBand = false;
      }
    }
  }

  if (inBand) {
    bands.push({
      startHz: freqs[startIdx],
      endHz: freqs[len - 1],
      peakHz: freqs[peakIdx],
      intensity: peakVal,
    });
  }

  return bands.sort((a, b) => b.intensity - a.intensity);
}

