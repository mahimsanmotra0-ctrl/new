/**
 * AbleMini Pi Audio OS - Ultra-Detailed PCM Canvas Waveform Renderer
 * Features:
 * - True multi-channel stereo (L / R stacked lanes) & mono rendering directly from Float32Array PCM
 * - Seamless transition from signed [min, max] per-pixel envelope (zoomed out) to
 *   continuous sub-sample oscillation curve (zoomed in <= 3.5 samples/px) revealing crisp strands
 * - Zero-crossing centerline per channel + subtle vertical grid division lines
 * - Windowed viewport [viewStart..viewEnd] rendering so 1x..64x zoom never blurs
 */

import React, { useEffect, useRef } from 'react';
import { AudioEngine } from '../audio/AudioEngine';
import { DrumPad } from '../types/daw';
import { computeChannelWaveformGeometry } from '../utils/waveformGeometry';

interface CanvasWaveformProps {
  peaks?: number[];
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
}

export const CanvasWaveform: React.FC<CanvasWaveformProps> = ({
  peaks = [],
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
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const render = () => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const rect = canvas.getBoundingClientRect();
      const rawDpr = Math.min(2.5, window.devicePixelRatio || 1);
      const w = Math.max(16, Math.floor(rect.width));
      const h = Math.max(16, Math.floor(height || rect.height || 48));
      const maxBackingWidth = 8192;
      const effDprX = w * rawDpr > maxBackingWidth ? maxBackingWidth / w : rawDpr;
      const effDprY = rawDpr;

      canvas.width = Math.max(16, Math.floor(w * effDprX));
      canvas.height = Math.max(16, Math.floor(h * effDprY));
      ctx.resetTransform?.();
      ctx.scale(canvas.width / w, canvas.height / h);
      ctx.clearRect(0, 0, w, h);

      // Subtle vertical grid lines (matches detailed Ableton waveform grid aesthetic)
      const verticalLines = gridLines > 0 ? gridLines : beats > 1 && w > 56 ? Math.min(32, Math.floor(beats)) : 0;
      if (verticalLines > 0) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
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

      const safeTrimStart = Math.max(0, Math.min(0.9999, trimStart));
      const safeTrimEnd = Math.max(safeTrimStart + 0.0001, Math.min(1, trimEnd));
      const safeViewStart = Math.max(0, Math.min(0.99999, sliceView ? safeTrimStart : viewStart));
      const safeViewEnd = Math.max(safeViewStart + 0.000005, Math.min(1, sliceView ? safeTrimEnd : viewEnd));

      const pcm = AudioEngine.getInstance().getWaveformChannels(bufferId, drumPad);

      if (pcm && pcm.channels.length > 0 && pcm.channels[0].length > 0) {
        const chCount = h >= 44 && pcm.channels.length >= 2 ? 2 : 1;
        const laneH = h / chCount;
        canvas.dataset.channels = String(chCount);

        for (let ch = 0; ch < chCount; ch++) {
          const channelData = pcm.channels[ch];
          const laneTop = ch * laneH;
          const midY = laneTop + laneH / 2;
          const ampScale = laneH * (chCount === 2 ? 0.42 : 0.44);

          const sampleFrom = safeViewStart * channelData.length;
          const sampleTo = safeViewEnd * channelData.length;
          const geom = computeChannelWaveformGeometry(channelData, sampleFrom, sampleTo, w);
          canvas.dataset.renderMode = geom.mode;
          canvas.dataset.samplesPerPx = geom.samplesPerPixel.toFixed(3);

          // Zero-crossing horizontal centerline per channel
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(0, Math.round(midY) + 0.5);
          ctx.lineTo(w, Math.round(midY) + 0.5);
          ctx.stroke();

          if (chCount === 2 && ch === 0) {
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
            ctx.beginPath();
            ctx.moveTo(0, Math.round(laneH) + 0.5);
            ctx.lineTo(w, Math.round(laneH) + 0.5);
            ctx.stroke();
          }

          if (geom.mode === 'samples' && geom.points && geom.points.length > 0) {
            const pts = geom.points.map((pt) => ({
              x: pt.xNorm * w,
              y: midY - pt.value * ampScale,
            }));

            ctx.save();
            ctx.beginPath();
            ctx.rect(0, laneTop, w, laneH);
            ctx.clip();

            ctx.strokeStyle = color;
            ctx.lineWidth =
              geom.samplesPerPixel <= 0.35
                ? 2.0
                : Math.max(1.35, Math.min(2.0, w / Math.max(1, pts.length * 1.4)));
            ctx.lineJoin = 'round';
            ctx.lineCap = 'round';

            ctx.beginPath();
            ctx.moveTo(pts[0].x, pts[0].y);

            if (geom.samplesPerPixel <= 0.45 && pts.length >= 3) {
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

            // Soft translucent fill down to zero-crossing baseline
            ctx.lineTo(pts[pts.length - 1].x, midY);
            ctx.lineTo(pts[0].x, midY);
            ctx.closePath();
            ctx.fillStyle = `${color}20`;
            ctx.fill();

            // Show subtle sample node dots when zoomed down to <= 0.08 samples/px (12+ px/sample)
            if (geom.samplesPerPixel <= 0.08 && h >= 48) {
              ctx.fillStyle = '#e6ece9';
              for (let i = 0; i < pts.length; i++) {
                if (pts[i].x < -4 || pts[i].x > w + 4) continue;
                ctx.beginPath();
                ctx.arc(pts[i].x, pts[i].y, 2.2, 0, Math.PI * 2);
                ctx.fill();
              }
            }

            ctx.restore();
          } else if (geom.mins && geom.maxs && geom.mins.length > 0) {
            // Unified crisp contour + balanced translucent body across Simpler, Drum Rack & Timeline
            const cols = geom.mins.length;
            ctx.beginPath();
            for (let x = 0; x < cols; x++) {
              const px = (x / Math.max(1, cols - 1)) * w;
              const topY = midY - geom.maxs[x] * ampScale;
              if (x === 0) ctx.moveTo(px, topY);
              else ctx.lineTo(px, topY);
            }
            for (let x = cols - 1; x >= 0; x--) {
              const px = (x / Math.max(1, cols - 1)) * w;
              const botY = midY - geom.mins[x] * ampScale;
              ctx.lineTo(px, botY);
            }
            ctx.closePath();

            ctx.fillStyle = `${color}7a`;
            ctx.fill();
            ctx.strokeStyle = color;
            ctx.lineWidth = 1.15;
            ctx.stroke();
          }

          if (showChannelLabels && chCount === 2) {
            ctx.fillStyle = 'rgba(255,255,255,0.48)';
            ctx.font = 'bold 9px monospace';
            ctx.fillText(ch === 0 ? 'L' : 'R', 7, laneTop + laneH - 6);
          }
        }
      } else if (peaks && peaks.length > 0) {
        // Fallback peak array rendering when AudioBuffer isn't decoded yet (e.g. remote placeholder)
        canvas.dataset.channels = '1';
        canvas.dataset.renderMode = 'peaks';
        const midY = h / 2;
        const startIdx = Math.floor(safeViewStart * (peaks.length - 1));
        const endIdx = Math.max(startIdx + 1, Math.ceil(safeViewEnd * peaks.length));
        const slice = peaks.slice(startIdx, endIdx);
        const count = slice.length;
        const step = w / Math.max(1, count - 1);

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, Math.round(midY) + 0.5);
        ctx.lineTo(w, Math.round(midY) + 0.5);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(0, midY);
        for (let i = 0; i < count; i++) {
          const val = Math.max(0.02, Math.min(1, slice[i]));
          ctx.lineTo(i * step, midY - val * (h * 0.44));
        }
        for (let i = count - 1; i >= 0; i--) {
          const val = Math.max(0.02, Math.min(1, slice[i]));
          ctx.lineTo(i * step, midY + val * (h * 0.44));
        }
        ctx.closePath();
        ctx.fillStyle = `${color}bb`;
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

        ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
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

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && canvas) {
      observer = new ResizeObserver(() => render());
      observer.observe(canvas);
    }

    return () => {
      if (observer) observer.disconnect();
    };
  }, [
    peaks,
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
