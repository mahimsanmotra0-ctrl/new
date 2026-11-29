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
      const isLight = colorMode === 'light' || document.documentElement.getAttribute('data-color-mode') === 'light';
      return {
        isLight,
        accent: s.getPropertyValue('--daw-accent').trim() || '#57d99f',
        accent2: s.getPropertyValue('--daw-accent-2').trim() || '#9be28f',
        border: isLight ? 'rgba(19, 32, 26, 0.16)' : 'rgba(255, 255, 255, 0.10)',
        well: isLight ? 'rgba(220, 232, 225, 0.72)' : 'rgba(7, 10, 9, 0.65)',
        centerLine: isLight ? 'rgba(19, 32, 26, 0.12)' : 'rgba(255, 255, 255, 0.08)',
        meterTrack: isLight ? 'rgba(19, 32, 26, 0.10)' : 'rgba(255, 255, 255, 0.07)',
        mutedText: isLight ? 'rgba(19, 32, 26, 0.48)' : 'rgba(226, 235, 230, 0.45)',
      };
    };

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

      // Well backdrop
      ctx.fillStyle = palette.well;
      ctx.fillRect(0, 0, w, h);

      // Split geometry: left visual ~56%, divider, right stereo L/R meters
      const meterSectionW = Math.max(46, Math.min(92, Math.round(w * 0.42)));
      const visualW = Math.max(52, w - meterSectionW - 6);
      const meterX = visualW + 5;
      const meterW = Math.max(28, w - meterX - 6);

      // Center divider
      ctx.fillStyle = palette.border;
      ctx.fillRect(visualW + 2, 3, 1, h - 6);

      // LEFT SIDE: Oscilloscope or Spectrogram
      if (cfg.mode === 'spectrogram') {
        const barCount = Math.max(12, Math.min(36, Math.floor(visualW / 4)));
        const bars = mapFrequencyBinsToLogBars(freqBytes, barCount, sampleRate);
        const colW = (visualW - 4) / barCount;
        const gap = colW > 4 ? 1 : 0.5;
        for (let i = 0; i < barCount; i++) {
          const amp = hasSignal || isPlaying ? bars[i] : 0;
          const bh = Math.max(1.5, amp * (h - 6));
          const bx = 3 + i * colW;
          const by = h - 3 - bh;
          ctx.fillStyle = amp > 0.78 ? '#f59e0b' : palette.accent;
          ctx.globalAlpha = amp > 0.03 ? 0.92 : 0.22;
          ctx.fillRect(bx, by, Math.max(1, colW - gap), bh);
        }
        ctx.globalAlpha = 1;
      } else {
        // Oscilloscope baseline(s)
        const midY = h / 2;
        ctx.strokeStyle = palette.centerLine;
        ctx.lineWidth = 1;
        if (cfg.stereo) {
          ctx.beginPath();
          ctx.moveTo(2, Math.round(h * 0.28) + 0.5);
          ctx.lineTo(visualW, Math.round(h * 0.28) + 0.5);
          ctx.moveTo(2, Math.round(h * 0.72) + 0.5);
          ctx.lineTo(visualW, Math.round(h * 0.72) + 0.5);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.moveTo(2, Math.round(midY) + 0.5);
          ctx.lineTo(visualW, Math.round(midY) + 0.5);
          ctx.stroke();
        }

        const ptsCount = Math.max(24, Math.min(128, Math.floor(visualW)));
        if (cfg.stereo) {
          const waveL = downsampleOscilloscopeWave(timeL, ptsCount);
          const waveR = downsampleOscilloscopeWave(timeR, ptsCount);
          const drawTrace = (wave: number[], cy: number, ampH: number, color: string) => {
            ctx.save();
            ctx.strokeStyle = color;
            ctx.lineWidth = 1.25;
            ctx.shadowColor = color;
            ctx.shadowBlur = hasSignal ? 4 : 0;
            ctx.beginPath();
            for (let i = 0; i < wave.length; i++) {
              const px = 3 + (i / Math.max(1, wave.length - 1)) * (visualW - 6);
              const py = cy - wave[i] * ampH;
              if (i === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.stroke();
            ctx.restore();
          };
          drawTrace(waveL, h * 0.29, h * 0.21, palette.accent);
          drawTrace(waveR, h * 0.71, h * 0.21, palette.accent2);
        } else {
          const mono = new Float32Array(timeL.length);
          for (let i = 0; i < timeL.length; i++) mono[i] = (timeL[i] + timeR[i]) * 0.5;
          const wave = downsampleOscilloscopeWave(mono, ptsCount);
          ctx.save();
          ctx.strokeStyle = palette.accent;
          ctx.lineWidth = 1.4;
          ctx.shadowColor = palette.accent;
          ctx.shadowBlur = hasSignal ? 5 : 0;
          ctx.beginPath();
          for (let i = 0; i < wave.length; i++) {
            const px = 3 + (i / Math.max(1, wave.length - 1)) * (visualW - 6);
            const py = midY - wave[i] * (h * 0.4);
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
          ctx.restore();
        }
      }

      // RIGHT SIDE: Two horizontal Stereo L (top) & R (bottom) Peak Meters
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

        // Micro L/R label
        ctx.fillStyle = palette.mutedText;
        ctx.font = 'bold 7.5px "JetBrains Mono", monospace';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, meterX, yTop + barH / 2 + 0.5);

        const barX = meterX + 8;
        const barUsableW = Math.max(16, meterW - 10);

        // Background track
        ctx.fillStyle = palette.meterTrack;
        ctx.fillRect(barX, yTop, barUsableW, barH);

        // Filled bar gradient (accent -> hot amber -> clip red at far right)
        const fillW = Math.max(0, Math.min(barUsableW, norm * barUsableW));
        if (fillW > 0.5) {
          const grad = ctx.createLinearGradient(barX, 0, barX + barUsableW, 0);
          grad.addColorStop(0, palette.accent);
          grad.addColorStop(0.76, palette.accent2);
          grad.addColorStop(0.89, '#f59e0b');
          grad.addColorStop(1, '#ef4444');
          ctx.fillStyle = zone.isClipping ? '#ef4444' : grad;
          ctx.fillRect(barX, yTop, fillW, barH);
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
          ctx.fillRect(hx, yTop, 1.5, barH);
        }

        // Right-edge clip indicator dot
        if (sm.clipFrames > 0 || zone.isClipping) {
          ctx.fillStyle = '#ef4444';
          ctx.fillRect(barX + barUsableW + 1.5, yTop, 2.5, barH);
        }
      };

      drawHorizontalMeter('L', sm.l, sm.holdL, 5, 7);
      drawHorizontalMeter('R', sm.r, sm.holdR, 15, 7);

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
      className="relative h-7 rounded-[5px] border border-[var(--daw-control-border)] overflow-hidden flex items-center shrink-0 select-none cursor-context-menu liquid-glass-interactive"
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
