/**
 * Pure Waveform Fade-In / Fade-Out & Gain Curve Math
 * Shared across Timeline Audio Clips, Simpler, Drum Rack, Drum Slicer, and AudioEngine DSP.
 */

export type WaveformFadeCurve = 'linear' | 'scurve' | 'exp' | 'log';

export const WAVEFORM_FADE_CURVES: ReadonlyArray<{ id: WaveformFadeCurve; label: string; short: string }> = [
  { id: 'scurve', label: 'S-Curve (Equal Power)', short: 'S' },
  { id: 'linear', label: 'Linear', short: 'Lin' },
  { id: 'exp', label: 'Exponential', short: 'Exp' },
  { id: 'log', label: 'Logarithmic', short: 'Log' },
];

export function nextFadeCurve(current: WaveformFadeCurve = 'scurve'): WaveformFadeCurve {
  const idx = WAVEFORM_FADE_CURVES.findIndex((c) => c.id === current);
  return WAVEFORM_FADE_CURVES[(idx + 1) % WAVEFORM_FADE_CURVES.length].id;
}

export function evaluateFadeCurveGain(
  progress01: number,
  curve: WaveformFadeCurve = 'scurve',
  direction: 'in' | 'out' = 'in'
): number {
  const rawT = Math.max(0, Math.min(1, Number.isFinite(progress01) ? progress01 : 0));
  const t = direction === 'in' ? rawT : 1 - rawT;

  switch (curve) {
    case 'linear':
      return t;
    case 'exp':
      return t * t;
    case 'log':
      return Math.sqrt(t);
    case 'scurve':
    default:
      return 0.5 * (1 - Math.cos(Math.PI * t));
  }
}

export function clampClipFadeDurations(params: {
  fadeInBeats: number;
  fadeOutBeats: number;
  durationBeats: number;
  changedEdge?: 'in' | 'out' | 'both';
}): { fadeInBeats: number; fadeOutBeats: number } {
  const dur = Math.max(0.02, Number.isFinite(params.durationBeats) ? params.durationBeats : 4);
  let fadeIn = Math.max(0, Number.isFinite(params.fadeInBeats) ? params.fadeInBeats : 0);
  let fadeOut = Math.max(0, Number.isFinite(params.fadeOutBeats) ? params.fadeOutBeats : 0);
  const edge = params.changedEdge || 'both';

  if (edge === 'in') {
    fadeIn = Math.min(fadeIn, Math.max(0, dur - Math.min(fadeOut, dur)));
    fadeOut = Math.min(fadeOut, Math.max(0, dur - fadeIn));
  } else if (edge === 'out') {
    fadeOut = Math.min(fadeOut, Math.max(0, dur - Math.min(fadeIn, dur)));
    fadeIn = Math.min(fadeIn, Math.max(0, dur - fadeOut));
  } else if (fadeIn + fadeOut > dur) {
    const scale = dur / (fadeIn + fadeOut);
    fadeIn *= scale;
    fadeOut *= scale;
  }

  return {
    fadeInBeats: Number(fadeIn.toFixed(4)),
    fadeOutBeats: Number(fadeOut.toFixed(4)),
  };
}

export function clampNormalizedFades(params: {
  fadeInNorm: number;
  fadeOutNorm: number;
  changedEdge?: 'in' | 'out' | 'both';
}): { fadeInNorm: number; fadeOutNorm: number } {
  let fIn = Math.max(0, Math.min(0.95, Number.isFinite(params.fadeInNorm) ? params.fadeInNorm : 0));
  let fOut = Math.max(0, Math.min(0.95, Number.isFinite(params.fadeOutNorm) ? params.fadeOutNorm : 0));
  const edge = params.changedEdge || 'both';
  const maxSum = 0.98;

  if (edge === 'in') {
    fIn = Math.min(fIn, Math.max(0, maxSum - fOut));
  } else if (edge === 'out') {
    fOut = Math.min(fOut, Math.max(0, maxSum - fIn));
  } else if (fIn + fOut > maxSum) {
    const scale = maxSum / (fIn + fOut);
    fIn *= scale;
    fOut *= scale;
  }

  return {
    fadeInNorm: Number(fIn.toFixed(5)),
    fadeOutNorm: Number(fOut.toFixed(5)),
  };
}

export function gainLinearToDb(gain: number): number {
  if (!Number.isFinite(gain) || gain <= 1e-4) return -60;
  return Number((20 * Math.log10(gain)).toFixed(1));
}

export function dbToGainLinear(db: number, maxLinear: number = 1.5): number {
  if (!Number.isFinite(db) || db <= -59.5) return 0;
  return Math.max(0, Math.min(maxLinear, Math.pow(10, db / 20)));
}

export function formatGainDbLabel(gain: number): string {
  if (!Number.isFinite(gain) || gain <= 0.002) return '-∞ dB';
  const db = gainLinearToDb(gain);
  if (Math.abs(db) < 0.05) return '0.0 dB';
  return `${db > 0 ? '+' : ''}${db.toFixed(1)} dB`;
}

export function buildWebAudioFadeCurve(
  steps: number,
  direction: 'in' | 'out',
  curve: WaveformFadeCurve = 'scurve',
  peakGain: number = 1
): Float32Array<ArrayBuffer> {
  const count = Math.max(2, Math.round(steps));
  const buf = new Float32Array(count);
  const safePeak = Math.max(0, peakGain);
  for (let i = 0; i < count; i++) {
    buf[i] = evaluateFadeCurveGain(i / (count - 1), curve, direction) * safePeak;
  }
  return buf;
}

export interface FadeOverlayGeometry {
  inEndX: number;
  outStartX: number;
  gainBarY: number;
  topCurvePath: string;
  inShadePath: string;
  outShadePath: string;
}

/**
 * Computes SVG geometry for Ableton / FL-style translucent corner fade wedges + curve line + gain bar.
 */
export function buildFadeOverlayGeometry(params: {
  width: number;
  height: number;
  fadeInFrac: number;
  fadeOutFrac: number;
  fadeInCurve?: WaveformFadeCurve;
  fadeOutCurve?: WaveformFadeCurve;
  gainLinear?: number;
  maxGain?: number;
}): FadeOverlayGeometry {
  const w = Math.max(16, params.width);
  const h = Math.max(16, params.height);
  const maxGain = Math.max(1, params.maxGain ?? 1.5);
  const safeGain = Math.max(0, Math.min(maxGain, params.gainLinear ?? 1));
  const fInFrac = Math.max(0, Math.min(0.98, params.fadeInFrac));
  const fOutFrac = Math.max(0, Math.min(0.98 - fInFrac, params.fadeOutFrac));

  const inEndX = fInFrac * w;
  const outStartX = (1 - fOutFrac) * w;

  // Map gain [0 .. maxGain] onto comfortable vertical range [h*0.92 .. h*0.08]
  // Unity gain (1.0) sits cleanly near upper quarter so headroom up to 1.5x (+3.5 dB) is visible
  const normGain = safeGain / maxGain;
  const gainBarY = Math.max(4, Math.min(h - 4, h * (0.9 - normGain * 0.78)));
  const bottomY = h;

  const stepsIn = fInFrac > 0.002 ? Math.max(8, Math.min(36, Math.round(inEndX / 3))) : 0;
  const stepsOut = fOutFrac > 0.002 ? Math.max(8, Math.min(36, Math.round((w - outStartX) / 3))) : 0;

  const topPts: Array<[number, number]> = [];
  let inShadePath = '';
  if (stepsIn > 0) {
    const shadePts: Array<[number, number]> = [[0, 0]];
    for (let i = 0; i <= stepsIn; i++) {
      const t = i / stepsIn;
      const x = t * inEndX;
      const g = evaluateFadeCurveGain(t, params.fadeInCurve || 'scurve', 'in');
      const y = bottomY - g * (bottomY - gainBarY);
      topPts.push([x, y]);
      shadePts.push([x, y]);
    }
    shadePts.push([inEndX, 0]);
    inShadePath =
      shadePts.map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ') + ' Z';
  } else {
    topPts.push([0, gainBarY]);
  }

  let outShadePath = '';
  if (stepsOut > 0) {
    const shadePts: Array<[number, number]> = [[outStartX, 0]];
    for (let i = 0; i <= stepsOut; i++) {
      const t = i / stepsOut;
      const x = outStartX + t * (w - outStartX);
      const g = evaluateFadeCurveGain(t, params.fadeOutCurve || 'scurve', 'out');
      const y = bottomY - g * (bottomY - gainBarY);
      topPts.push([x, y]);
      shadePts.push([x, y]);
    }
    shadePts.push([w, 0]);
    outShadePath =
      shadePts.map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ') + ' Z';
  } else {
    topPts.push([w, gainBarY]);
  }

  const topCurvePath = topPts
    .map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`)
    .join(' ');

  return {
    inEndX,
    outStartX,
    gainBarY,
    topCurvePath,
    inShadePath,
    outShadePath,
  };
}
