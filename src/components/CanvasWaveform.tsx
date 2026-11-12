/**
 * AbleMini Pi Audio OS - Ableton Live Style Canvas Waveform Renderer
 * Features:
 * - Dynamic direct AudioBuffer decoding: computes real audio waveform on-the-fly
 * - Authentic dual-sided continuous envelope polygon (positive & negative amplitude)
 * - Fine transient spike needles for punchy percussive attack detail
 * - Center zero-crossing baseline
 * - Subtle translucent internal beat / transient tick division lines
 * - High-DPI Retina dynamic scaling with ResizeObserver for crisp rendering during vertical track resizing
 * - Trim boundary darkening and hairline marker
 */

import React, { useEffect, useRef } from 'react';
import { AudioEngine } from '../audio/AudioEngine';

interface CanvasWaveformProps {
  peaks?: number[];
  bufferId?: string;
  color?: string;
  className?: string;
  trimStart?: number; // 0 to 1
  trimEnd?: number; // 0 to 1
  sliceView?: boolean; // When true, render only the [trimStart..trimEnd] slice across the full width
  height?: number;
  beats?: number; // Optional number of beats in clip for internal grid ticks
}

export const CanvasWaveform: React.FC<CanvasWaveformProps> = ({
  peaks = [],
  bufferId,
  color = '#57d99f',
  className = '',
  trimStart = 0,
  trimEnd = 1,
  sliceView = false,
  height,
  beats = 4,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const render = () => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const w = Math.max(16, Math.floor(rect.width));
      const h = Math.max(16, Math.floor(height || rect.height || 48));

      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.resetTransform?.();
      ctx.scale(dpr, dpr);

      // Clear background
      ctx.clearRect(0, 0, w, h);

      const midY = h / 2;

      // Draw subtle internal beat subdivision lines inside clip
      if (beats > 1 && w > 60) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
        ctx.lineWidth = 1;
        const beatStep = w / beats;
        for (let b = 1; b < beats; b++) {
          const bx = Math.round(b * beatStep);
          ctx.beginPath();
          ctx.moveTo(bx, 0);
          ctx.lineTo(bx, h);
          ctx.stroke();
        }
      }

      const safeTrimStart = Math.max(0, Math.min(0.99, trimStart));
      const safeTrimEnd = Math.max(safeTrimStart + 0.005, Math.min(1, trimEnd));

      // Compute or retrieve genuine real peaks from AudioBuffer
      let activePeaks = peaks;
      if (bufferId) {
        const buf = AudioEngine.getInstance().getAudioBuffer(bufferId);
        if (buf && buf.length > 0) {
          const channel = buf.getChannelData(0);
          const sampleFrom = sliceView ? Math.floor(safeTrimStart * channel.length) : 0;
          const sampleTo = sliceView ? Math.ceil(safeTrimEnd * channel.length) : channel.length;
          const span = Math.max(1, sampleTo - sampleFrom);
          const numPoints = Math.min(256, Math.max(48, Math.floor(w)));
          const step = Math.max(1, span / numPoints);
          const extracted: number[] = [];
          for (let i = 0; i < numPoints; i++) {
            const start = Math.floor(sampleFrom + i * step);
            const end = Math.min(sampleTo, Math.max(start + 1, Math.floor(sampleFrom + (i + 1) * step)));
            let max = 0;
            for (let j = start; j < end; j++) {
              const abs = Math.abs(channel[j]);
              if (abs > max) max = abs;
            }
            extracted.push(max);
          }
          activePeaks = extracted;
        }
      }

      if (!activePeaks || activePeaks.length === 0) {
        // Zero audio guide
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

      const count = activePeaks.length;
      const step = w / Math.max(1, count - 1);

      // --- 1. CONTINUOUS DUAL-SIDED ABLETON WAVEFORM ENVELOPE ---
      ctx.beginPath();
      ctx.moveTo(0, midY);

      for (let i = 0; i < count; i++) {
        const peakVal = Math.max(0.04, Math.min(1.0, activePeaks[i]));
        const barH = peakVal * (h * 0.44);
        const x = i * step;
        ctx.lineTo(x, midY - barH);
      }

      for (let i = count - 1; i >= 0; i--) {
        const peakVal = Math.max(0.04, Math.min(1.0, activePeaks[i]));
        const barH = peakVal * (h * 0.44);
        const x = i * step;
        ctx.lineTo(x, midY + barH);
      }

      ctx.closePath();

      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, `${color}dd`);
      grad.addColorStop(0.5, `${color}88`);
      grad.addColorStop(1, `${color}dd`);

      ctx.fillStyle = grad;
      ctx.fill();

      ctx.strokeStyle = `${color}ee`;
      ctx.lineWidth = 1;
      ctx.stroke();

      // --- 2. TRANSIENT VERTICAL SPIKE NEEDLES ---
      ctx.strokeStyle = `${color}ff`;
      ctx.lineWidth = Math.max(1, Math.min(2, w / count / 2));
      ctx.beginPath();
      for (let i = 0; i < count; i += Math.max(1, Math.floor(count / 96))) {
        const peakVal = Math.max(0.04, Math.min(1.0, activePeaks[i]));
        if (peakVal > 0.25) {
          const barH = peakVal * (h * 0.46);
          const x = i * step;
          ctx.moveTo(x, midY - barH);
          ctx.lineTo(x, midY + barH);
        }
      }
      ctx.stroke();

      // --- 3. CRISP CENTER ZERO-CROSSING BASELINE ---
      ctx.strokeStyle = 'rgba(10, 15, 12, 0.75)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, midY);
      ctx.lineTo(w, midY);
      ctx.stroke();

      // --- 4. TRIM OVERLAYS AND TRIM BOUNDARY MARKERS (only in Simpler full-buffer view) ---
      if (!sliceView && (trimStart > 0 || trimEnd < 1)) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
        if (trimStart > 0) {
          const cutX = trimStart * w;
          ctx.fillRect(0, 0, cutX, h);

          ctx.strokeStyle = '#57d99f';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(cutX, 0);
          ctx.lineTo(cutX, h);
          ctx.stroke();
        }
        if (trimEnd < 1) {
          const cutX = trimEnd * w;
          ctx.fillRect(cutX, 0, (1 - trimEnd) * w, h);

          ctx.strokeStyle = '#57d99f';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(cutX, 0);
          ctx.lineTo(cutX, h);
          ctx.stroke();
        }
      }
    };

    render();

    // ResizeObserver ensures waveform re-renders crisp immediately on any width/height change
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && canvas) {
      observer = new ResizeObserver(() => {
        render();
      });
      observer.observe(canvas);
    }

    return () => {
      if (observer) observer.disconnect();
    };
  }, [peaks, bufferId, color, trimStart, trimEnd, sliceView, height, beats]);

  return (
    <canvas
      ref={canvasRef}
      className={`w-full h-full block ${className}`}
      style={{ display: 'block' }}
    />
  );
};
