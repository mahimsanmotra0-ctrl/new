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

export function curveFromNormalizedSlopeY(heightRatio01: number): WaveformFadeCurve {
  const r = Math.max(0, Math.min(1, Number.isFinite(heightRatio01) ? heightRatio01 : 0.5));
  if (r < 0.34) return 'exp';
  if (r < 0.50) return 'linear';
  if (r < 0.68) return 'scurve';
  return 'log';
}

export interface FadeOverlayGeometry {
  inEndX: number;
  outStartX: number;
  gainBarY: number;
  topCurvePath: string;
  inShadePath: string;
  outShadePath: string;
  inSlopeHandle: { x: number; y: number } | null;
  outSlopeHandle: { x: number; y: number } | null;
}

/**
 * Computes SVG geometry for Ableton-style corner fade wedges + smooth curve line + mid-slope handles + gain bar.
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

  // Map gain [0 .. maxGain] onto vertical range [h*0.90 .. h*0.12]
  const normGain = safeGain / maxGain;
  const gainBarY = Math.max(4, Math.min(h - 4, h * (0.9 - normGain * 0.78)));
  const topY = 1.5;
  const bottomY = h - 0.5;

  const stepsIn = fInFrac > 0.002 ? Math.max(10, Math.min(44, Math.round(inEndX / 2.5))) : 0;
  const stepsOut = fOutFrac > 0.002 ? Math.max(10, Math.min(44, Math.round((w - outStartX) / 2.5))) : 0;

  const inCurve = params.fadeInCurve || 'scurve';
  const outCurve = params.fadeOutCurve || 'scurve';

  const topPts: Array<[number, number]> = [];
  let inShadePath = '';
  let inSlopeHandle: { x: number; y: number } | null = null;
  if (stepsIn > 0) {
    const shadePts: Array<[number, number]> = [[0, 0]];
    for (let i = 0; i <= stepsIn; i++) {
      const t = i / stepsIn;
      const x = t * inEndX;
      const g = evaluateFadeCurveGain(t, inCurve, 'in');
      const y = bottomY - g * (bottomY - topY);
      topPts.push([x, y]);
      shadePts.push([x, y]);
    }
    shadePts.push([inEndX, 0]);
    inShadePath =
      shadePts.map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ') + ' Z';
    if (inEndX >= 18) {
      const midG = evaluateFadeCurveGain(0.5, inCurve, 'in');
      inSlopeHandle = {
        x: inEndX * 0.5,
        y: bottomY - midG * (bottomY - topY),
      };
    }
  } else {
    topPts.push([0, topY]);
  }

  let outShadePath = '';
  let outSlopeHandle: { x: number; y: number } | null = null;
  if (stepsOut > 0) {
    const spanOut = w - outStartX;
    const shadePts: Array<[number, number]> = [[outStartX, 0]];
    for (let i = 0; i <= stepsOut; i++) {
      const t = i / stepsOut;
      const x = outStartX + t * spanOut;
      const g = evaluateFadeCurveGain(t, outCurve, 'out');
      const y = bottomY - g * (bottomY - topY);
      topPts.push([x, y]);
      shadePts.push([x, y]);
    }
    shadePts.push([w, 0]);
    outShadePath =
      shadePts.map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ') + ' Z';
    if (spanOut >= 18) {
      const midG = evaluateFadeCurveGain(0.5, outCurve, 'out');
      outSlopeHandle = {
        x: outStartX + spanOut * 0.5,
        y: bottomY - midG * (bottomY - topY),
      };
    }
  } else {
    topPts.push([w, topY]);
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
    inSlopeHandle,
    outSlopeHandle,
  };
}

/**
 * Computes non-colliding horizontal center X coordinates for the corner fade-in
 * and fade-out handles so they remain strictly inset inside the clip body and never
 * overlap outer left/right clip edge resize handles.
 */
export function computeInsetFadeHandleXs(params: {
  width: number;
  inEndX: number;
  outStartX: number;
  edgeClearancePx?: number;
  minGapPx?: number;
}): { inHandleX: number; outHandleX: number } {
  const w = Math.max(24, Number.isFinite(params.width) ? params.width : 24);
  const clearance = Math.max(8, Math.min(w * 0.35, params.edgeClearancePx ?? 16));
  const minGap = Math.max(6, params.minGapPx ?? 10);

  const minIn = clearance;
  const maxOut = w - clearance;

  let inHandleX = Math.max(minIn, Math.min(Math.max(minIn, maxOut - minGap), params.inEndX));
  let outHandleX = Math.max(Math.min(maxOut, minIn + minGap), Math.min(maxOut, params.outStartX));

  if (outHandleX - inHandleX < minGap && maxOut - minIn >= minGap) {
    const mid = (inHandleX + outHandleX) * 0.5;
    inHandleX = Math.max(minIn, Math.min(maxOut - minGap, mid - minGap * 0.5));
    outHandleX = Math.min(maxOut, inHandleX + minGap);
  }

  return {
    inHandleX: Number(inHandleX.toFixed(2)),
    outHandleX: Number(outHandleX.toFixed(2)),
  };
}

