/**
 * AbleMini Pi Audio OS - Ultra-Detailed PCM Canvas Waveform Renderer
 * Features:
 * - True multi-channel stereo (L / R stacked lanes) & mono rendering directly from Float32Array PCM
 * - Seamless transition from signed [min, max] per-pixel envelope (zoomed out) to
 *   continuous sub-sample oscillation curve (zoomed in <= 3.5 samples/px) revealing crisp strands
 * - Zero-crossing centerline per channel + subtle vertical grid division lines
 * - Windowed viewport [viewStart..viewEnd] rendering so 1x..64x zoom never blurs
 */

import React, { useLayoutEffect, useRef } from 'react';
import { AudioEngine } from '../audio/AudioEngine';
import { DrumPad } from '../types/daw';
import {
  computeChannelWaveformGeometry,
  getCachedMergedMono,
} from '../utils/waveformGeometry';
import { WaveformFadeCurve, evaluateFadeCurveGain } from '../utils/waveformFades';

interface CanvasWaveformProps {
  peaks?: number[];
  sourcePeaks?: number[];
  bufferId?: string;
  drumPad?: DrumPad;
  color?: string;
  className?: string;
  trimStart?: number; // 0 to 1
  trimEnd?: number; // 0 to 1
  viewStart?: number; // 0 to 1 viewport window start
  viewEnd?: number; // 0 to 1 viewport window end
  sliceView?: boolean; // When true, render only [trimStart..trimEnd] across full width
  height?: number;
  beats?: number; // Beat grid lines inside clip
  gridLines?: number; // Explicit vertical grid line count (e.g. inside Simpler / Drum Rack)
  showChannelLabels?: boolean;
  reverse?: boolean;
  gainScale?: number;
  fadeInFrac?: number;
  fadeOutFrac?: number;
  fadeInCurve?: WaveformFadeCurve;
  fadeOutCurve?: WaveformFadeCurve;
}

const EMPTY_PEAKS: number[] = [];

const CanvasWaveformInner: React.FC<CanvasWaveformProps> = ({
  peaks = EMPTY_PEAKS,
  sourcePeaks,
  bufferId,
  drumPad,
  color = '#57d99f',
  className = '',
  trimStart = 0,
  trimEnd = 1,
  viewStart = 0,
  viewEnd = 1,
  sliceView = false,
  height,
  beats = 4,
  gridLines = 0,
  showChannelLabels = false,
  reverse = false,
  gainScale = 1,
  fadeInFrac = 0,
  fadeOutFrac = 0,
  fadeInCurve = 'scurve',
  fadeOutCurve = 'scurve',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastDrawSigRef = useRef<string>('');

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const render = (forceRedraw: boolean = false) => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const rect = canvas.getBoundingClientRect();
      // Skip hidden/collapsed transition frames so we never bake a tiny blocky 16px buffer
      if (rect.width < 8 || (height === undefined && rect.height < 8)) {
        return;
      }

      const rawDpr = Math.min(2.5, window.devicePixelRatio || 1);
      const w = Math.max(16, Math.floor(rect.width));
      const h = Math.max(16, Math.floor(height || rect.height || 48));
      const maxBackingWidth = 8192;
      const effDprX = w * rawDpr > maxBackingWidth ? maxBackingWidth / w : rawDpr;
      const effDprY = rawDpr;

      const rawNextW = Math.max(16, Math.round(w * effDprX));
      const nextH = Math.max(16, Math.round(h * effDprY));

      const safeTrimStart = Math.max(0, Math.min(0.9999, trimStart));
      const safeTrimEnd = Math.max(safeTrimStart + 0.0001, Math.min(1, trimEnd));
      const safeViewStart = Math.max(0, Math.min(0.99999, sliceView ? safeTrimStart : viewStart));
      const safeViewEnd = Math.max(safeViewStart + 0.000001, Math.min(1, sliceView ? safeTrimEnd : viewEnd));

      const engine = AudioEngine.getInstance();
      const isReversed = Boolean(reverse ?? drumPad?.reverse);
      const pcm = engine.getWaveformChannels(bufferId, drumPad, isReversed);
      const pcmLen = pcm?.channels[0]?.length ?? 0;

      const safeGainScale = Math.max(0, Math.min(1.5, Number.isFinite(gainScale) ? gainScale : 1));
      const safeFadeIn = Math.max(0, Math.min(0.98, Number.isFinite(fadeInFrac) ? fadeInFrac : 0));
      const safeFadeOut = Math.max(0, Math.min(0.98 - safeFadeIn, Number.isFinite(fadeOutFrac) ? fadeOutFrac : 0));
      const srcPeaksLen = sourcePeaks?.length ?? 0;
      const drawSig = `${rawNextW}|${nextH}|${bufferId ?? ''}|${drumPad?.id ?? ''}|${drumPad?.bufferId ?? ''}|${isReversed ? 1 : 0}|${safeGainScale.toFixed(3)}|${safeFadeIn.toFixed(4)}|${safeFadeOut.toFixed(4)}|${fadeInCurve}|${fadeOutCurve}|${pcmLen}|${peaks.length}|${srcPeaksLen}|${color}|${safeTrimStart.toFixed(6)}|${safeTrimEnd.toFixed(6)}|${safeViewStart.toFixed(7)}|${safeViewEnd.toFixed(7)}|${sliceView ? 1 : 0}|${beats}|${gridLines}`;
      if (!forceRedraw && lastDrawSigRef.current === drawSig && canvas.width === rawNextW && canvas.height === nextH) {
        return;
      }
      lastDrawSigRef.current = drawSig;

      const evalViewFadeAt = (normInView01: number): number => {
        if (safeFadeIn <= 0.002 && safeFadeOut <= 0.002) return 1;
        const bufNorm = safeViewStart + normInView01 * (safeViewEnd - safeViewStart);
        const clipPos = (bufNorm - safeTrimStart) / Math.max(1e-5, safeTrimEnd - safeTrimStart);
        if (clipPos < 0 || clipPos > 1) return 1;
        let mul = 1;
        if (safeFadeIn > 0.002 && clipPos < safeFadeIn) {
          mul *= evaluateFadeCurveGain(clipPos / safeFadeIn, fadeInCurve, 'in');
        }
        if (safeFadeOut > 0.002 && clipPos > 1 - safeFadeOut) {
          mul *= evaluateFadeCurveGain((clipPos - (1 - safeFadeOut)) / safeFadeOut, fadeOutCurve, 'out');
        }
        return mul;
      };

      if (canvas.width !== rawNextW) {
        canvas.width = rawNextW;
      }
      if (canvas.height !== nextH) {
        canvas.height = nextH;
      }

      ctx.resetTransform?.();
      ctx.scale(canvas.width / w, canvas.height / h);
      ctx.clearRect(0, 0, w, h);

      // Subtle vertical grid lines (inside Simpler / Drum Rack views)
      const verticalLines = gridLines > 0 ? gridLines : beats > 1 && w > 56 ? Math.min(32, Math.floor(beats)) : 0;
      if (verticalLines > 0) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
        ctx.lineWidth = 1;
        const stepX = w / verticalLines;
        ctx.beginPath();
        for (let g = 1; g < verticalLines; g++) {
          const gx = Math.round(g * stepX) + 0.5;
          ctx.moveTo(gx, 0);
          ctx.lineTo(gx, h);
        }
        ctx.stroke();
      }

      if (!pcm && bufferId) {
        void engine.hydrateBufferFromCache(bufferId);
      }

      const mergedMono =
        pcm && pcm.channels.length > 0 ? getCachedMergedMono(pcm.channels) : null;

      if (mergedMono && mergedMono.length > 0) {
        const chCount = 1;
        const laneH = h;
        canvas.dataset.channels = String(chCount);

        {
          const channelData = mergedMono;
          const laneTop = 0;
          const midY = laneH / 2;
          const ampScale = laneH * 0.45 * safeGainScale;

          const sampleFrom = safeViewStart * channelData.length;
          const sampleTo = safeViewEnd * channelData.length;
          const geom = computeChannelWaveformGeometry(
            channelData,
            sampleFrom,
            sampleTo,
            Math.max(w, rawNextW)
          );
          canvas.dataset.renderMode = geom.mode;
          canvas.dataset.samplesPerPx = geom.samplesPerPixel.toFixed(4);

          // Crisp zero-crossing horizontal centerline
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.20)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(0, Math.round(midY) + 0.5);
          ctx.lineTo(w, Math.round(midY) + 0.5);
          ctx.stroke();

          if (geom.mode === 'samples' && geom.points && geom.points.length > 0) {
            const pts = geom.points.map((pt) => ({
              x: pt.xNorm * w,
              y: midY - pt.value * evalViewFadeAt(pt.xNorm) * ampScale,
            }));

            ctx.save();
            ctx.beginPath();
            ctx.rect(0, laneTop, w, laneH);
            ctx.clip();

            ctx.strokeStyle = color;
            ctx.lineWidth =
              geom.samplesPerPixel <= 0.15
                ? 2.2
                : geom.samplesPerPixel <= 0.45
                ? 1.9
                : Math.max(1.35, Math.min(1.9, w / Math.max(1, pts.length * 1.4)));
            ctx.lineJoin = 'round';
            ctx.lineCap = 'round';

            ctx.beginPath();
            ctx.moveTo(pts[0].x, pts[0].y);

            if (geom.samplesPerPixel <= 0.75 && pts.length >= 3) {
              // Smooth Catmull-Rom spline through PCM sample nodes down to flattest sample zoom
              for (let i = 0; i < pts.length - 1; i++) {
                const p0 = pts[Math.max(0, i - 1)];
                const p1 = pts[i];
                const p2 = pts[i + 1];
                const p3 = pts[Math.min(pts.length - 1, i + 2)];
                const cp1x = p1.x + (p2.x - p0.x) / 6;
                const cp1y = p1.y + (p2.y - p0.y) / 6;
                const cp2x = p2.x - (p3.x - p1.x) / 6;
                const cp2y = p2.y - (p3.y - p1.y) / 6;
                ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, p2.x, p2.y);
              }
            } else {
              for (let i = 1; i < pts.length; i++) {
                ctx.lineTo(pts[i].x, pts[i].y);
              }
            }
            ctx.stroke();

            // Rich translucent fill down to zero-crossing baseline
            ctx.lineTo(pts[pts.length - 1].x, midY);
            ctx.lineTo(pts[0].x, midY);
            ctx.closePath();
            ctx.fillStyle = `${color}3a`;
            ctx.fill();

            // Crisp sample node markers when zoomed down to <= 0.14 samples/px (7+ px/sample)
            if (geom.samplesPerPixel <= 0.14 && h >= 36) {
              ctx.fillStyle = '#e9f2ed';
              for (let i = 0; i < pts.length; i++) {
                if (pts[i].x < -4 || pts[i].x > w + 4) continue;
                ctx.beginPath();
                ctx.arc(pts[i].x, pts[i].y, 2.2, 0, Math.PI * 2);
                ctx.fill();
              }
            }

            ctx.restore();
          } else if (geom.mins && geom.maxs && geom.mins.length > 0) {
            // Bold solid high-contrast PCM silhouette matching Ableton/Simpler/Drum Rack detail
            const cols = geom.mins.length;
            ctx.save();
            ctx.beginPath();
            ctx.rect(0, laneTop, w, laneH);
            ctx.clip();

            ctx.beginPath();
            for (let x = 0; x < cols; x++) {
              const normX = cols === 1 ? 0.5 : x / (cols - 1);
              const px = normX * w;
              const fadeMul = evalViewFadeAt(normX);
              const topY = midY - geom.maxs[x] * fadeMul * ampScale;
              if (x === 0) ctx.moveTo(px, topY);
              else ctx.lineTo(px, topY);
            }
            for (let x = cols - 1; x >= 0; x--) {
              const normX = cols === 1 ? 0.5 : x / (cols - 1);
              const px = normX * w;
              const fadeMul = evalViewFadeAt(normX);
              const botY = midY - geom.mins[x] * fadeMul * ampScale;
              ctx.lineTo(px, botY);
            }
            ctx.closePath();

            ctx.fillStyle = `${color}eb`;
            ctx.fill();
            ctx.strokeStyle = color;
            ctx.lineWidth = 1;
            ctx.lineJoin = 'round';
            ctx.stroke();
            ctx.restore();
          }
        }
      } else if ((sourcePeaks && sourcePeaks.length > 0) || (peaks && peaks.length > 0)) {
        // Fallback peak array rendering when AudioBuffer isn't decoded yet
        const hasFullSourcePeaks = Boolean(sourcePeaks && sourcePeaks.length > 0);
        const activePeaks = hasFullSourcePeaks ? sourcePeaks! : peaks;
        canvas.dataset.channels = '1';
        canvas.dataset.renderMode = 'peaks';
        const midY = h / 2;

        // When sourcePeaks covers [0..1] of the buffer, slice directly with [safeViewStart..safeViewEnd].
        // Otherwise `peaks` is already cropped to [safeTrimStart..safeTrimEnd], so remap [safeViewStart..safeViewEnd]
        // into local [0..1] of `peaks` to avoid double-slicing short cut clips into a flat bar.
        const trimSpan = Math.max(0.0001, safeTrimEnd - safeTrimStart);
        const localStart = hasFullSourcePeaks
          ? safeViewStart
          : Math.max(0, Math.min(1, (safeViewStart - safeTrimStart) / trimSpan));
        const localEnd = hasFullSourcePeaks
          ? safeViewEnd
          : Math.max(localStart + 0.0001, Math.min(1, (safeViewEnd - safeTrimStart) / trimSpan));

        const maxIdx = Math.max(0, activePeaks.length - 1);
        const rawSpanSamples = (localEnd - localStart) * activePeaks.length;
        const sampleCount = Math.max(16, Math.min(Math.max(24, Math.floor(w)), Math.max(16, Math.ceil(rawSpanSamples * 2))));
        const step = w / Math.max(1, sampleCount - 1);
        const slice: number[] = new Array(sampleCount);
        const startPos = localStart * maxIdx;
        const endPos = localEnd * maxIdx;
        for (let i = 0; i < sampleCount; i++) {
          const t = sampleCount === 1 ? 0.5 : i / (sampleCount - 1);
          const pos = startPos + t * (endPos - startPos);
          const lo = Math.max(0, Math.min(maxIdx, Math.floor(pos)));
          const hi = Math.max(0, Math.min(maxIdx, Math.ceil(pos)));
          const frac = pos - lo;
          slice[i] = activePeaks[lo] * (1 - frac) + activePeaks[hi] * frac;
        }
        const count = slice.length;

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.20)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, Math.round(midY) + 0.5);
        ctx.lineTo(w, Math.round(midY) + 0.5);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(0, midY);
        for (let i = 0; i < count; i++) {
          const normX = count === 1 ? 0.5 : i / (count - 1);
          const val = Math.max(0.01, Math.min(1, slice[i])) * safeGainScale * evalViewFadeAt(normX);
          ctx.lineTo(i * step, midY - Math.min(0.49 * h, val * (h * 0.44)));
        }
        for (let i = count - 1; i >= 0; i--) {
          const normX = count === 1 ? 0.5 : i / (count - 1);
          const val = Math.max(0.01, Math.min(1, slice[i])) * safeGainScale * evalViewFadeAt(normX);
          ctx.lineTo(i * step, midY + Math.min(0.49 * h, val * (h * 0.44)));
        }
        ctx.closePath();
        ctx.fillStyle = `${color}e0`;
        ctx.fill();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1;
        ctx.stroke();
      } else {
        const midY = h / 2;
        ctx.strokeStyle = '#2d3831';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(0, midY);
        ctx.lineTo(w, midY);
        ctx.stroke();
        ctx.setLineDash([]);
        return;
      }

      // Trim overlays mapped into the visible [safeViewStart .. safeViewEnd] window
      if (!sliceView && (safeTrimStart > 0 || safeTrimEnd < 1)) {
        const viewSpan = safeViewEnd - safeViewStart;
        const startInView = (safeTrimStart - safeViewStart) / viewSpan;
        const endInView = (safeTrimEnd - safeViewStart) / viewSpan;

        ctx.fillStyle = 'rgba(0, 0, 0, 0.54)';
        if (startInView > 0) {
          const cutX = Math.min(w, startInView * w);
          ctx.fillRect(0, 0, cutX, h);
        }
        if (endInView < 1) {
          const cutX = Math.max(0, endInView * w);
          ctx.fillRect(cutX, 0, w - cutX, h);
        }
      }
    };

    render();

    const unsubscribeBuffer = AudioEngine.getInstance().subscribeBufferLoaded((loadedId) => {
      if (!bufferId || loadedId === bufferId) {
        render(true);
      }
    });

    let observer: ResizeObserver | null = null;
    let resizeRaf: number | null = null;
    if (typeof ResizeObserver !== 'undefined' && canvas) {
      observer = new ResizeObserver(() => {
        if (resizeRaf !== null) cancelAnimationFrame(resizeRaf);
        resizeRaf = requestAnimationFrame(() => {
          resizeRaf = null;
          render();
        });
      });
      observer.observe(canvas);
    }

    return () => {
      unsubscribeBuffer();
      if (resizeRaf !== null) cancelAnimationFrame(resizeRaf);
      if (observer) observer.disconnect();
    };
  }, [
    peaks,
    sourcePeaks,
    bufferId,
    drumPad,
    color,
    trimStart,
    trimEnd,
    viewStart,
    viewEnd,
    sliceView,
    height,
    beats,
    gridLines,
    showChannelLabels,
    reverse,
    gainScale,
    fadeInFrac,
    fadeOutFrac,
    fadeInCurve,
    fadeOutCurve,
  ]);

  return (
    <canvas
      ref={canvasRef}
      data-testid="canvas-waveform"
      className={`w-full h-full block ${className}`}
      style={{ display: 'block' }}
    />
  );
};

export const CanvasWaveform = React.memo(CanvasWaveformInner);

