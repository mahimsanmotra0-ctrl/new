/**
 * ITU-R BS.1770-style 4x Oversampled True Peak Detector (dBTP)
 * - Pre-allocated polyphase 12-tap-per-phase windowed-sinc FIR filter bank
 * - Zero heap allocations inside processBlock()
 */

const TAPS_PER_PHASE = 12;
const HISTORY_LEN = 16; // power-of-2 ring mask (& 15)

function besselI0(x: number): number {
  let sum = 1;
  let term = 1;
  const halfX = x * 0.5;
  for (let k = 1; k <= 16; k++) {
    term *= (halfX / k) * (halfX / k);
    sum += term;
  }
  return sum;
}

function buildPolyphaseSincTaps(fracOffset: number, beta: number = 5.0): Float32Array {
  const taps = new Float32Array(TAPS_PER_PHASE);
  const center = 5;
  const halfSpan = TAPS_PER_PHASE * 0.5;
  const denom = besselI0(beta);
  let sum = 0;

  for (let k = 0; k < TAPS_PER_PHASE; k++) {
    const x = k - center - fracOffset;
    const sinc = Math.abs(x) < 1e-8 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
    const r = x / halfSpan;
    const win = Math.abs(r) <= 1 ? besselI0(beta * Math.sqrt(Math.max(0, 1 - r * r))) / denom : 0;
    const val = sinc * win;
    taps[k] = val;
    sum += val;
  }

  if (Math.abs(sum) > 1e-8) {
    for (let k = 0; k < TAPS_PER_PHASE; k++) {
      taps[k] /= sum;
    }
  }
  return taps;
}

// Pre-computed 4-phase FIR coefficients (Phase 0 is exact delayed sample hist[(w - 5) & 15])
export const TRUE_PEAK_COEFFS_P1 = buildPolyphaseSincTaps(0.25);
export const TRUE_PEAK_COEFFS_P2 = buildPolyphaseSincTaps(0.5);
export const TRUE_PEAK_COEFFS_P3 = buildPolyphaseSincTaps(0.75);

/**
 * Convert linear amplitude to decibels True Peak (dBTP).
 */
export function linearToDbTP(linearPeak: number): number {
  if (!Number.isFinite(linearPeak) || linearPeak <= 1e-6) {
    return -96.0;
  }
  return 20 * Math.log10(linearPeak);
}

/**
 * Format dBTP value for compact UI meter badge display.
 */
export function formatDbTP(dbtp: number): string {
  if (!Number.isFinite(dbtp) || dbtp <= -60) return '-∞';
  const rounded = Math.round(dbtp * 10) / 10;
  if (rounded > 0) return `+${rounded.toFixed(1)}`;
  return rounded.toFixed(1);
}

export interface TruePeakLatchState {
  clipped: boolean;
  maxDbtp: number;
  exceededNow: boolean;
}

/**
 * Evaluates True Peak ceiling exceedance and maintains latched clip state until user reset.
 */
export function evaluateTruePeakLatch(params: {
  currentDbtp: number;
  ceilingDbtp?: number;
  prevClipped: boolean;
  prevMaxDbtp: number;
}): TruePeakLatchState {
  const ceiling = params.ceilingDbtp ?? 0.0;
  const cur = Number.isFinite(params.currentDbtp) ? params.currentDbtp : -96.0;
  const prevMax = Number.isFinite(params.prevMaxDbtp) ? params.prevMaxDbtp : -96.0;
  const exceededNow = cur > ceiling + 1e-4;
  return {
    clipped: params.prevClipped || exceededNow,
    maxDbtp: Math.max(prevMax, cur),
    exceededNow,
  };
}

/**
 * Zero-allocation stateful 4x oversampling True Peak processor.
 * Allocate once before playback; processBlock() performs zero heap allocations.
 */
export class TruePeakDetectorState {
  private readonly histL = new Float32Array(HISTORY_LEN);
  private readonly histR = new Float32Array(HISTORY_LEN);
  private writeIdx = 0;

  public reset(): void {
    this.histL.fill(0);
    this.histR.fill(0);
    this.writeIdx = 0;
  }

  public processBlock(left: ArrayLike<number>, right?: ArrayLike<number>): number {
    const len = left.length;
    const hasRight = Boolean(right && right.length >= len);
    const histL = this.histL;
    const histR = this.histR;
    const c1 = TRUE_PEAK_COEFFS_P1;
    const c2 = TRUE_PEAK_COEFFS_P2;
    const c3 = TRUE_PEAK_COEFFS_P3;
    let w = this.writeIdx;
    let maxPeak = 0;

    for (let n = 0; n < len; n++) {
      const sL = left[n] || 0;
      const sR = hasRight ? right![n] || 0 : sL;

      histL[w] = sL;
      histR[w] = sR;

      // Phase 0: exact sample aligned to tap center (w - 5)
      const p0L = Math.abs(histL[(w - 5) & 15]);
      const p0R = Math.abs(histR[(w - 5) & 15]);
      if (p0L > maxPeak) maxPeak = p0L;
      if (p0R > maxPeak) maxPeak = p0R;

      // Also track immediate un-delayed sample edge so single-block impulse tails are caught immediately
      const rawL = Math.abs(sL);
      const rawR = Math.abs(sR);
      if (rawL > maxPeak) maxPeak = rawL;
      if (rawR > maxPeak) maxPeak = rawR;

      // Phases 1, 2, 3 (+0.25, +0.50, +0.75 inter-sample positions)
      let acc1L = 0;
      let acc2L = 0;
      let acc3L = 0;
      let acc1R = 0;
      let acc2R = 0;
      let acc3R = 0;

      for (let k = 0; k < TAPS_PER_PHASE; k++) {
        const idx = (w - k) & 15;
        const xL = histL[idx];
        const xR = histR[idx];
        const k1 = c1[k];
        const k2 = c2[k];
        const k3 = c3[k];
        acc1L += xL * k1;
        acc2L += xL * k2;
        acc3L += xL * k3;
        acc1R += xR * k1;
        acc2R += xR * k2;
        acc3R += xR * k3;
      }

      const a1L = Math.abs(acc1L);
      const a2L = Math.abs(acc2L);
      const a3L = Math.abs(acc3L);
      const a1R = Math.abs(acc1R);
      const a2R = Math.abs(acc2R);
      const a3R = Math.abs(acc3R);

      if (a1L > maxPeak) maxPeak = a1L;
      if (a2L > maxPeak) maxPeak = a2L;
      if (a3L > maxPeak) maxPeak = a3L;
      if (a1R > maxPeak) maxPeak = a1R;
      if (a2R > maxPeak) maxPeak = a2R;
      if (a3R > maxPeak) maxPeak = a3R;

      w = (w + 1) & 15;
    }

    this.writeIdx = w;
    return maxPeak;
  }
}
