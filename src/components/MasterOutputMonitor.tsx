import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check } from 'lucide-react';
import { AudioEngine } from '../audio/AudioEngine';
import type { DawColorMode } from '../utils/dawTheme';
import {
  DEFAULT_OUTPUT_MONITOR_WIDTH_PX,
  LONG_OUTPUT_MONITOR_WIDTH_PX,
  OutputMonitorConfig,
  OutputMonitorMode,
  clampMonitorWidthPx,
  downsampleOscilloscopeWave,
  linearPeakToMeterNorm,
  mapFrequencyBinsToLogBars,
  resolvePeakMeterZone,
} from '../utils/outputMonitorMath';

const OUTPUT_MONITOR_STORAGE_KEY = 'ablemini_output_monitor_v1';

const DEFAULT_CONFIG: OutputMonitorConfig = {
  mode: 'oscilloscope',
  stereo: true,
  long: false,
  widthPx: DEFAULT_OUTPUT_MONITOR_WIDTH_PX,
};

function loadMonitorConfig(): OutputMonitorConfig {
  try {
    if (typeof localStorage === 'undefined') return DEFAULT_CONFIG;
    const raw = localStorage.getItem(OUTPUT_MONITOR_STORAGE_KEY);
    if (!raw) return DEFAULT_CONFIG;
    const parsed = JSON.parse(raw);
    const mode: OutputMonitorMode =
      parsed?.mode === 'spectrogram' ? 'spectrogram' : 'oscilloscope';
    const stereo = typeof parsed?.stereo === 'boolean' ? parsed.stereo : true;
    const long = typeof parsed?.long === 'boolean' ? parsed.long : false;
    const widthPx = clampMonitorWidthPx(
      typeof parsed?.widthPx === 'number'
        ? parsed.widthPx
        : long
        ? LONG_OUTPUT_MONITOR_WIDTH_PX
        : DEFAULT_OUTPUT_MONITOR_WIDTH_PX
    );
    return { mode, stereo, long, widthPx };
  } catch {
    return DEFAULT_CONFIG;
  }
}

interface MasterOutputMonitorProps {
  isPlaying: boolean;
  colorMode?: DawColorMode;
}

export const MasterOutputMonitor: React.FC<MasterOutputMonitorProps> = ({
  isPlaying,
  colorMode = 'dark',
}) => {
  const [config, setConfig] = useState<OutputMonitorConfig>(() => loadMonitorConfig());
  const [menuPos, setMenuPos] = useState<{ x: number; y: number } | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const configRef = useRef(config);
  configRef.current = config;

  // Reusable typed audio buffers (allocated once cleanly)
  const timeLRef = useRef<Float32Array<ArrayBuffer>>(new Float32Array(new ArrayBuffer(512 * 4)));
  const timeRRef = useRef<Float32Array<ArrayBuffer>>(new Float32Array(new ArrayBuffer(512 * 4)));
  const freqRef = useRef<Uint8Array<ArrayBuffer>>(new Uint8Array(new ArrayBuffer(256)));
  const smoothedPeakRef = useRef<{ l: number; r: number; holdL: number; holdR: number; clipFrames: number }>({
    l: 0,
    r: 0,
    holdL: 0,
    holdR: 0,
    clipFrames: 0,
  });

  useEffect(() => {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(OUTPUT_MONITOR_STORAGE_KEY, JSON.stringify(config));
      }
    } catch {
      // ignore storage quota errors
    }
  }, [config]);

  useEffect(() => {
    if (!menuPos) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuPos(null);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuPos(null);
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [menuPos]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;

    const readColors = () => {
      const s = getComputedStyle(document.documentElement);
      const isLight =
        colorMode === 'light' ||
        document.documentElement.getAttribute('data-color-mode') === 'light';
      return {
        isLight,
        accent: s.getPropertyValue('--daw-accent').trim() || '#57d99f',
        accent2: s.getPropertyValue('--daw-accent-2').trim() || '#9be28f',
        wellTop: isLight ? 'rgba(218, 228, 222, 0.85)' : 'rgba(7, 9, 11, 0.82)',
        wellBot: isLight ? 'rgba(232, 240, 235, 0.78)' : 'rgba(13, 17, 19, 0.68)',
        graticule: isLight ? 'rgba(19, 32, 26, 0.08)' : 'rgba(255, 255, 255, 0.055)',
        centerLine: isLight ? 'rgba(19, 32, 26, 0.14)' : 'rgba(255, 255, 255, 0.10)',
        meterTrack: isLight ? 'rgba(19, 32, 26, 0.11)' : 'rgba(255, 255, 255, 0.065)',
        meterTick: isLight ? 'rgba(19, 32, 26, 0.18)' : 'rgba(0, 0, 0, 0.45)',
        mutedText: isLight ? 'rgba(19, 32, 26, 0.52)' : 'rgba(215, 226, 221, 0.48)',
        clipIdle: isLight ? 'rgba(19, 32, 26, 0.12)' : 'rgba(255, 255, 255, 0.09)',
      };
    };

    const drawSmoothPath = (
      ctx2d: CanvasRenderingContext2D,
      points: Array<{ x: number; y: number }>
    ) => {
      if (points.length === 0) return;
      ctx2d.beginPath();
      ctx2d.moveTo(points[0].x, points[0].y);
      if (points.length === 2) {
        ctx2d.lineTo(points[1].x, points[1].y);
        return;
      }
      for (let i = 1; i < points.length - 1; i++) {
        const mx = (points[i].x + points[i + 1].x) * 0.5;
        const my = (points[i].y + points[i + 1].y) * 0.5;
        ctx2d.quadraticCurveTo(points[i].x, points[i].y, mx, my);
      }
      const last = points[points.length - 1];
      ctx2d.lineTo(last.x, last.y);
    };

    const drawOscilloscopeTrace = (
      wave: number[],
      startX: number,
      spanW: number,
      cy: number,
      ampH: number,
      color: string,
      coreWidth: number
    ) => {
      const points: Array<{ x: number; y: number }> = [];
      const denom = Math.max(1, wave.length - 1);
      for (let i = 0; i < wave.length; i++) {
        points.push({
          x: startX + (i / denom) * spanW,
          y: cy - Math.max(-1, Math.min(1, wave[i])) * ampH,
        });
      }
      if (points.length < 2) return;

      // Soft vertical area fill fading toward baseline
      ctx.save();
      drawSmoothPath(ctx, points);
      ctx.lineTo(points[points.length - 1].x, cy);
      ctx.lineTo(points[0].x, cy);
      ctx.closePath();
      const fillGrad = ctx.createLinearGradient(0, cy - ampH, 0, cy + ampH);
      fillGrad.addColorStop(0, color);
      fillGrad.addColorStop(0.5, 'rgba(0, 0, 0, 0)');
      fillGrad.addColorStop(1, color);
      ctx.globalAlpha = hasSignalStateRef.current ? 0.22 : 0.06;
      ctx.fillStyle = fillGrad;
      ctx.fill();
      ctx.restore();

      // Subtle wide ambient halo stroke (replaces muddy shadowBlur)
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = coreWidth + 2.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.globalAlpha = hasSignalStateRef.current ? 0.20 : 0.08;
      drawSmoothPath(ctx, points);
      ctx.stroke();
      ctx.restore();

      // Razor-sharp core waveform trace
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = coreWidth;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.globalAlpha = hasSignalStateRef.current ? 0.96 : 0.55;
      drawSmoothPath(ctx, points);
      ctx.stroke();
      ctx.restore();
    };

    const hasSignalStateRef = { current: false };

    const draw = () => {
      const cfg = configRef.current;
      const w = cfg.widthPx;
      const h = 28;
      const dpr = Math.min(2, window.devicePixelRatio || 1);

      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      const palette = readColors();
      const timeL = timeLRef.current;
      const timeR = timeRRef.current;
      const freqBytes = freqRef.current;
      const { sampleRate, peakL, peakR, hasSignal } = AudioEngine.getInstance().getMasterOutputMonitorData(
        timeL,
        timeR,
        freqBytes
      );
      hasSignalStateRef.current = hasSignal;

      // Smooth level + peak hold
      const sm = smoothedPeakRef.current;
      sm.l = peakL >= sm.l ? peakL : sm.l * 0.86;
      sm.r = peakR >= sm.r ? peakR : sm.r * 0.86;
      sm.holdL = peakL >= sm.holdL ? peakL : Math.max(0, sm.holdL * 0.985 - 0.002);
      sm.holdR = peakR >= sm.holdR ? peakR : Math.max(0, sm.holdR * 0.985 - 0.002);
      const zoneL = resolvePeakMeterZone(sm.holdL);
      const zoneR = resolvePeakMeterZone(sm.holdR);
      if (zoneL.isClipping || zoneR.isClipping) {
        sm.clipFrames = 24;
      } else if (sm.clipFrames > 0) {
        sm.clipFrames -= 1;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      // Recessed vertical gradient well
      const wellGrad = ctx.createLinearGradient(0, 0, 0, h);
      wellGrad.addColorStop(0, palette.wellTop);
      wellGrad.addColorStop(1, palette.wellBot);
      ctx.fillStyle = wellGrad;
      ctx.fillRect(0, 0, w, h);

      // Split geometry: left visual ~57%, tapered divider, right stereo L/R meters
      const meterSectionW = Math.max(50, Math.min(96, Math.round(w * 0.42)));
      const visualW = Math.max(54, w - meterSectionW - 6);
      const meterX = visualW + 6;
      const meterW = Math.max(30, w - meterX - 7);

      // Subtle tapered vertical divider
      const divGrad = ctx.createLinearGradient(0, 3, 0, h - 3);
      divGrad.addColorStop(0, 'rgba(0,0,0,0)');
      divGrad.addColorStop(0.5, palette.isLight ? 'rgba(19,32,26,0.16)' : 'rgba(255,255,255,0.09)');
      divGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = divGrad;
      ctx.fillRect(visualW + 2, 3, 1, h - 6);

      // Subtle scope graticule vertical ticks
      const padX = 5;
      const scopeW = Math.max(20, visualW - padX * 2);
      ctx.save();
      ctx.strokeStyle = palette.graticule;
      ctx.lineWidth = 1;
      for (const frac of [0.25, 0.5, 0.75]) {
        const gx = Math.round(padX + scopeW * frac) + 0.5;
        ctx.beginPath();
        ctx.moveTo(gx, 4);
        ctx.lineTo(gx, h - 4);
        ctx.stroke();
      }
      ctx.restore();

      // LEFT SIDE: Oscilloscope or Spectrogram
      if (cfg.mode === 'spectrogram') {
        const barCount = Math.max(14, Math.min(36, Math.floor(scopeW / 3.8)));
        const bars = mapFrequencyBinsToLogBars(freqBytes, barCount, sampleRate);
        const colW = scopeW / barCount;
        const gap = colW > 4 ? 1.4 : 0.8;
        const specGrad = ctx.createLinearGradient(0, h - 4, 0, 4);
        specGrad.addColorStop(0, palette.accent);
        specGrad.addColorStop(0.72, palette.accent2);
        specGrad.addColorStop(0.92, '#f59e0b');
        specGrad.addColorStop(1, '#ef4444');
        for (let i = 0; i < barCount; i++) {
          const amp = hasSignal || isPlaying ? bars[i] : 0;
          const bh = Math.max(2, amp * (h - 8));
          const bx = padX + i * colW;
          const by = h - 4 - bh;
          const bw = Math.max(1.2, colW - gap);
          ctx.fillStyle = specGrad;
          ctx.globalAlpha = amp > 0.03 ? 0.92 : 0.22;
          ctx.beginPath();
          ctx.roundRect(bx, by, bw, bh, Math.min(1.5, bw / 2));
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      } else {
        // Dotted baseline(s)
        const midY = h / 2;
        ctx.save();
        ctx.strokeStyle = palette.centerLine;
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 3]);
        if (cfg.stereo) {
          ctx.beginPath();
          ctx.moveTo(padX, Math.round(h * 0.30) + 0.5);
          ctx.lineTo(padX + scopeW, Math.round(h * 0.30) + 0.5);
          ctx.moveTo(padX, Math.round(h * 0.70) + 0.5);
          ctx.lineTo(padX + scopeW, Math.round(h * 0.70) + 0.5);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.moveTo(padX, Math.round(midY) + 0.5);
          ctx.lineTo(padX + scopeW, Math.round(midY) + 0.5);
          ctx.stroke();
        }
        ctx.restore();

        const ptsCount = Math.max(28, Math.min(112, Math.floor(scopeW * 0.9)));
        if (cfg.stereo) {
          const waveL = downsampleOscilloscopeWave(timeL, ptsCount);
          const waveR = downsampleOscilloscopeWave(timeR, ptsCount);
          drawOscilloscopeTrace(waveL, padX, scopeW, h * 0.30, h * 0.21, palette.accent, 1.25);
          drawOscilloscopeTrace(waveR, padX, scopeW, h * 0.70, h * 0.21, palette.accent2, 1.2);
        } else {
          const mono = new Float32Array(timeL.length);
          for (let i = 0; i < timeL.length; i++) mono[i] = (timeL[i] + timeR[i]) * 0.5;
          const wave = downsampleOscilloscopeWave(mono, ptsCount);
          drawOscilloscopeTrace(wave, padX, scopeW, midY, h * 0.38, palette.accent, 1.4);
        }
      }

      // RIGHT SIDE: Rounded Stereo L (top) & R (bottom) Peak Meters
      const drawHorizontalMeter = (
        label: string,
        linear: number,
        holdLinear: number,
        yTop: number,
        barH: number
      ) => {
        const norm = linearPeakToMeterNorm(linear);
        const holdNorm = linearPeakToMeterNorm(holdLinear);
        const zone = resolvePeakMeterZone(linear);
        const holdZone = resolvePeakMeterZone(holdLinear);

        // Crisp L/R label
        ctx.fillStyle = palette.mutedText;
        ctx.font = '600 7.5px "JetBrains Mono", monospace';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, meterX, yTop + barH / 2 + 0.5);

        const barX = meterX + 8.5;
        const barUsableW = Math.max(16, meterW - 14);
        const radius = barH / 2;

        // Rounded track
        ctx.fillStyle = palette.meterTrack;
        ctx.beginPath();
        ctx.roundRect(barX, yTop, barUsableW, barH, radius);
        ctx.fill();

        // Filled bar gradient clipped smoothly inside rounded track
        const fillW = Math.max(0, Math.min(barUsableW, norm * barUsableW));
        if (fillW > 0.6) {
          ctx.save();
          ctx.beginPath();
          ctx.roundRect(barX, yTop, barUsableW, barH, radius);
          ctx.clip();

          const grad = ctx.createLinearGradient(barX, 0, barX + barUsableW, 0);
          grad.addColorStop(0, palette.accent);
          grad.addColorStop(0.76, palette.accent2);
          grad.addColorStop(0.89, '#f59e0b');
          grad.addColorStop(1, '#ef4444');
          ctx.fillStyle = zone.isClipping ? '#ef4444' : grad;
          ctx.beginPath();
          ctx.roundRect(barX, yTop, fillW, barH, radius);
          ctx.fill();

          // Subtle top specular sheen for hardware feel
          ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
          ctx.fillRect(barX, yTop, fillW, Math.max(1, barH * 0.32));
          ctx.restore();
        }

        // Subtle meter scale notches
        ctx.fillStyle = palette.meterTick;
        for (const tick of [0.35, 0.6, 0.8]) {
          ctx.fillRect(barX + barUsableW * tick, yTop, 1, barH);
        }

        // Peak hold marker
        if (holdNorm > 0.02) {
          const hx = barX + Math.min(barUsableW - 1.5, holdNorm * barUsableW);
          ctx.fillStyle =
            holdZone.zone === 'clip'
              ? '#ef4444'
              : holdZone.zone === 'hot'
              ? '#f59e0b'
              : palette.accent;
          ctx.beginPath();
          ctx.roundRect(hx, yTop - 0.5, 1.5, barH + 1, 0.75);
          ctx.fill();
        }

        // Right-edge clip LED dot (subtle idle dot or glowing red alert)
        const ledX = barX + barUsableW + 3.5;
        const ledY = yTop + barH / 2;
        const clipping = sm.clipFrames > 0 || zone.isClipping;
        ctx.fillStyle = clipping ? '#ef4444' : palette.clipIdle;
        ctx.beginPath();
        ctx.arc(ledX, ledY, clipping ? 2.1 : 1.5, 0, Math.PI * 2);
        ctx.fill();
        if (clipping) {
          ctx.save();
          ctx.globalAlpha = 0.35;
          ctx.beginPath();
          ctx.arc(ledX, ledY, 3.6, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      };

      drawHorizontalMeter('L', sm.l, sm.holdL, 6.5, 6);
      drawHorizontalMeter('R', sm.r, sm.holdR, 15.5, 6);

      ctx.restore();
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [colorMode, isPlaying]);

  const handleStartResize = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startW = config.widthPx;

    const onMove = (ev: MouseEvent) => {
      const nextW = clampMonitorWidthPx(startW + (ev.clientX - startX));
      setConfig((prev) => ({
        ...prev,
        widthPx: nextW,
        long: nextW >= LONG_OUTPUT_MONITOR_WIDTH_PX - 16,
      }));
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <div
      data-testid="master-output-monitor"
      data-mode={config.mode}
      data-stereo={String(config.stereo)}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setMenuPos({
          x: Math.min(window.innerWidth - 180, e.clientX),
          y: Math.min(window.innerHeight - 170, e.clientY + 6),
        });
      }}
      className={`relative h-7 rounded-[7px] border overflow-hidden flex items-center shrink-0 select-none cursor-context-menu ${
        colorMode === 'light'
          ? 'border-black/15 shadow-[inset_0_1px_2px_rgba(19,32,26,0.08)]'
          : 'border-black/50 shadow-[inset_0_1px_3px_rgba(0,0,0,0.48)]'
      }`}
      style={{ width: `${config.widthPx}px` }}
      title={`Main Output Monitor (${config.mode === 'oscilloscope' ? 'Oscilloscope' : 'Spectrogram'}${config.stereo ? ' · Stereo' : ''}) — Right-click for modes, drag right edge to resize`}
    >
      <canvas
        ref={canvasRef}
        data-testid="master-output-monitor-canvas"
        className="w-full h-full block pointer-events-none"
      />

      {/* Right-edge resize grip */}
      <div
        data-testid="master-output-monitor-resize"
        onMouseDown={handleStartResize}
        className="absolute right-0 top-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-[var(--daw-accent)]/60 transition-colors"
        title="Drag to resize Output Monitor width"
      />

      {/* FL-style Right-click Quick Controls Context Menu */}
      {menuPos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            data-testid="output-monitor-menu"
            className="fixed w-44 rounded-lg liquid-glass-popover p-1 z-[9999] text-[11px] font-medium text-[var(--daw-text)]"
            style={{ left: `${menuPos.x}px`, top: `${menuPos.y}px` }}
          >
            <div className="px-2 py-1 text-[9.5px] font-mono uppercase tracking-wider text-[var(--daw-text-subtle)] border-b border-[var(--daw-border)] mb-1">
              Output Monitor
            </div>
            <button
              type="button"
              data-testid="output-monitor-mode-oscilloscope"
              onClick={() => {
                setConfig((p) => ({ ...p, mode: 'oscilloscope' }));
                setMenuPos(null);
              }}
              className="w-full text-left px-2 py-1 rounded flex items-center justify-between hover:bg-[var(--daw-control-hover-bg)] cursor-pointer"
            >
              <span>Oscilloscope</span>
              {config.mode === 'oscilloscope' && (
                <Check className="w-3 h-3 text-[var(--daw-accent)]" />
              )}
            </button>
            <button
              type="button"
              data-testid="output-monitor-mode-spectrogram"
              onClick={() => {
                setConfig((p) => ({ ...p, mode: 'spectrogram' }));
                setMenuPos(null);
              }}
              className="w-full text-left px-2 py-1 rounded flex items-center justify-between hover:bg-[var(--daw-control-hover-bg)] cursor-pointer"
            >
              <span>Spectrogram</span>
              {config.mode === 'spectrogram' && (
                <Check className="w-3 h-3 text-[var(--daw-accent)]" />
              )}
            </button>
            <div className="h-px bg-[var(--daw-border)] my-1" />
            <button
              type="button"
              data-testid="output-monitor-toggle-stereo"
              onClick={() => {
                setConfig((p) => ({ ...p, stereo: !p.stereo }));
                setMenuPos(null);
              }}
              className="w-full text-left px-2 py-1 rounded flex items-center justify-between hover:bg-[var(--daw-control-hover-bg)] cursor-pointer"
            >
              <span>Stereo (L / R Split)</span>
              {config.stereo && <Check className="w-3 h-3 text-[var(--daw-accent)]" />}
            </button>
            <button
              type="button"
              data-testid="output-monitor-toggle-long"
              onClick={() => {
                setConfig((p) => {
                  const nextLong = !p.long;
                  return {
                    ...p,
                    long: nextLong,
                    widthPx: nextLong
                      ? LONG_OUTPUT_MONITOR_WIDTH_PX
                      : DEFAULT_OUTPUT_MONITOR_WIDTH_PX,
                  };
                });
                setMenuPos(null);
              }}
              className="w-full text-left px-2 py-1 rounded flex items-center justify-between hover:bg-[var(--daw-control-hover-bg)] cursor-pointer"
            >
              <span>Long Monitor Width</span>
              {config.long && <Check className="w-3 h-3 text-[var(--daw-accent)]" />}
            </button>
          </div>,
          document.body
        )}
    </div>
  );
};
