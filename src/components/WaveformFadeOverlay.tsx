import React, { useEffect, useRef, useState } from 'react';
import {
  WaveformFadeCurve,
  buildFadeOverlayGeometry,
  clampNormalizedFades,
  formatGainDbLabel,
  nextFadeCurve,
} from '../utils/waveformFades';

export interface WaveformFadeOverlayProps {
  fadeInFrac: number;
  fadeOutFrac: number;
  fadeInCurve?: WaveformFadeCurve;
  fadeOutCurve?: WaveformFadeCurve;
  gainLinear?: number;
  maxGain?: number;
  accentColor?: string;
  fadeInLabel?: string;
  fadeOutLabel?: string;
  testIdPrefix?: string;
  compact?: boolean;
  onChangeFades: (next: {
    fadeInFrac: number;
    fadeOutFrac: number;
    changedEdge: 'in' | 'out';
  }) => void;
  onChangeFadeCurve?: (edge: 'in' | 'out', nextCurve: WaveformFadeCurve) => void;
  onChangeGain?: (nextGain: number) => void;
}

export const WaveformFadeOverlay: React.FC<WaveformFadeOverlayProps> = ({
  fadeInFrac,
  fadeOutFrac,
  fadeInCurve = 'scurve',
  fadeOutCurve = 'scurve',
  gainLinear = 1,
  maxGain = 1.5,
  accentColor = '#57d99f',
  fadeInLabel,
  fadeOutLabel,
  testIdPrefix = 'waveform-fade',
  compact = false,
  onChangeFades,
  onChangeFadeCurve,
  onChangeGain,
}) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [dims, setDims] = useState<{ w: number; h: number }>({ w: 200, h: 64 });
  const [dragging, setDragging] = useState<'in' | 'out' | 'gain' | null>(null);

  const liveCallbacksRef = useRef({
    fadeInFrac,
    fadeOutFrac,
    gainLinear,
    maxGain,
    onChangeFades,
    onChangeGain,
  });
  liveCallbacksRef.current = {
    fadeInFrac,
    fadeOutFrac,
    gainLinear,
    maxGain,
    onChangeFades,
    onChangeGain,
  };

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      if (r.width >= 10 && r.height >= 10) {
        setDims((prev) =>
          Math.abs(prev.w - r.width) < 1 && Math.abs(prev.h - r.height) < 1
            ? prev
            : { w: r.width, h: r.height }
        );
      }
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!dragging) return;
    const el = rootRef.current;
    if (!el) return;

    const onMove = (e: MouseEvent) => {
      const rect = el.getBoundingClientRect();
      const {
        fadeInFrac: curIn,
        fadeOutFrac: curOut,
        maxGain: mg,
        onChangeFades: emitFades,
        onChangeGain: emitGain,
      } = liveCallbacksRef.current;

      if (dragging === 'in') {
        const raw = (e.clientX - rect.left) / Math.max(12, rect.width);
        const clamped = clampNormalizedFades({
          fadeInNorm: raw,
          fadeOutNorm: curOut,
          changedEdge: 'in',
        });
        emitFades({
          fadeInFrac: clamped.fadeInNorm,
          fadeOutFrac: clamped.fadeOutNorm,
          changedEdge: 'in',
        });
      } else if (dragging === 'out') {
        const raw = (rect.right - e.clientX) / Math.max(12, rect.width);
        const clamped = clampNormalizedFades({
          fadeInNorm: curIn,
          fadeOutNorm: raw,
          changedEdge: 'out',
        });
        emitFades({
          fadeInFrac: clamped.fadeInNorm,
          fadeOutFrac: clamped.fadeOutNorm,
          changedEdge: 'out',
        });
      } else if (dragging === 'gain' && emitGain) {
        const normY = 1 - (e.clientY - rect.top) / Math.max(16, rect.height);
        // Map [0.10 .. 0.90] vertical span to [0 .. maxGain]
        const normGain = Math.max(0, Math.min(1, (normY - 0.1) / 0.78));
        let nextG = Number((normGain * mg).toFixed(3));
        // Gentle magnetic snap near 0.0 dB (1.0)
        if (Math.abs(nextG - 1.0) < 0.03) nextG = 1.0;
        emitGain(nextG);
      }
    };

    const onUp = () => setDragging(null);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [dragging]);

  const geom = buildFadeOverlayGeometry({
    width: dims.w,
    height: dims.h,
    fadeInFrac,
    fadeOutFrac,
    fadeInCurve,
    fadeOutCurve,
    gainLinear,
    maxGain,
  });

  const handleSizeClass = compact ? 'w-2.5 h-2.5' : 'w-3 h-3';
  const hasVisibleFadeIn = fadeInFrac > 0.005;
  const hasVisibleFadeOut = fadeOutFrac > 0.005;
  const gainChanged = Math.abs(gainLinear - 1) > 0.02;

  return (
    <div
      ref={rootRef}
      data-testid={`${testIdPrefix}-overlay`}
      className="absolute inset-0 pointer-events-none z-15 select-none group/fade"
    >
      {/* Ableton / FL Style Fade Corner Shadows + Curve Stroke */}
      <svg
        width={dims.w}
        height={dims.h}
        viewBox={`0 0 ${dims.w} ${dims.h}`}
        className="absolute inset-0 w-full h-full overflow-visible pointer-events-none"
      >
        {geom.inShadePath && (
          <path d={geom.inShadePath} fill="rgba(7, 10, 9, 0.56)" />
        )}
        {geom.outShadePath && (
          <path d={geom.outShadePath} fill="rgba(7, 10, 9, 0.56)" />
        )}

        {/* Horizontal Clip/Sample Gain Reference Line */}
        {onChangeGain && (
          <line
            x1={geom.inEndX}
            y1={geom.gainBarY}
            x2={geom.outStartX}
            y2={geom.gainBarY}
            stroke={accentColor}
            strokeOpacity={dragging === 'gain' || gainChanged ? 0.85 : 0.32}
            strokeWidth={dragging === 'gain' ? 1.6 : 1}
            strokeDasharray={gainChanged ? undefined : '3 3'}
          />
        )}

        {/* Glowing Fade In / Out Envelope Curve */}
        {(hasVisibleFadeIn || hasVisibleFadeOut) && (
          <path
            d={geom.topCurvePath}
            fill="none"
            stroke={accentColor}
            strokeWidth={1.6}
            strokeOpacity={0.95}
          />
        )}
      </svg>

      {/* Top-Left Fade-In Handle (Drag horizontally, Double-Click to reset, Right-Click to cycle curve) */}
      <button
        type="button"
        data-testid={`${testIdPrefix}-in-handle`}
        aria-label="Fade In Fader"
        onMouseDown={(e) => {
          if (e.button !== 0) return;
          e.stopPropagation();
          e.preventDefault();
          setDragging('in');
        }}
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => {
          e.stopPropagation();
          onChangeFades({ fadeInFrac: 0, fadeOutFrac, changedEdge: 'in' });
        }}
        onContextMenu={(e) => {
          if (!onChangeFadeCurve) return;
          e.preventDefault();
          e.stopPropagation();
          onChangeFadeCurve('in', nextFadeCurve(fadeInCurve));
        }}
        className={`pointer-events-auto absolute top-1 -translate-x-1/2 ${handleSizeClass} rounded-[3px] border border-black/80 shadow-md flex items-center justify-center cursor-ew-resize transition-transform hover:scale-125 ${
          dragging === 'in' || hasVisibleFadeIn
            ? 'opacity-100 scale-105'
            : 'opacity-70 group-hover/fade:opacity-100'
        }`}
        style={{
          left: `${Math.max(7, Math.min(dims.w - 14, geom.inEndX))}px`,
          backgroundColor: accentColor,
        }}
        title={`Fade In${fadeInLabel ? `: ${fadeInLabel}` : ''} (${fadeInCurve}) • Drag to shape · Double-click reset · Right-click curve`}
      >
        <span className="w-1 h-1 rounded-full bg-[#08120e]" />
      </button>

      {/* Top-Right Fade-Out Handle (Drag horizontally, Double-Click to reset, Right-Click to cycle curve) */}
      <button
        type="button"
        data-testid={`${testIdPrefix}-out-handle`}
        aria-label="Fade Out Fader"
        onMouseDown={(e) => {
          if (e.button !== 0) return;
          e.stopPropagation();
          e.preventDefault();
          setDragging('out');
        }}
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => {
          e.stopPropagation();
          onChangeFades({ fadeInFrac, fadeOutFrac: 0, changedEdge: 'out' });
        }}
        onContextMenu={(e) => {
          if (!onChangeFadeCurve) return;
          e.preventDefault();
          e.stopPropagation();
          onChangeFadeCurve('out', nextFadeCurve(fadeOutCurve));
        }}
        className={`pointer-events-auto absolute top-1 -translate-x-1/2 ${handleSizeClass} rounded-[3px] border border-black/80 shadow-md flex items-center justify-center cursor-ew-resize transition-transform hover:scale-125 ${
          dragging === 'out' || hasVisibleFadeOut
            ? 'opacity-100 scale-105'
            : 'opacity-70 group-hover/fade:opacity-100'
        }`}
        style={{
          left: `${Math.max(14, Math.min(dims.w - 7, geom.outStartX))}px`,
          backgroundColor: accentColor,
        }}
        title={`Fade Out${fadeOutLabel ? `: ${fadeOutLabel}` : ''} (${fadeOutCurve}) • Drag to shape · Double-click reset · Right-click curve`}
      >
        <span className="w-1 h-1 rounded-full bg-[#08120e]" />
      </button>

      {/* Center Clip / Sample Gain Fader Handle (Drag vertically, Double-Click resets to 0.0 dB) */}
      {onChangeGain && dims.w >= 44 && (
        <button
          type="button"
          data-testid={`${testIdPrefix}-gain-handle`}
          aria-label="Clip Gain Fader"
          onMouseDown={(e) => {
            if (e.button !== 0) return;
            e.stopPropagation();
            e.preventDefault();
            setDragging('gain');
          }}
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => {
            if (Math.abs(gainLinear - 1.0) > 0.02) {
              e.stopPropagation();
              onChangeGain(1.0);
            }
          }}
          className={`pointer-events-auto absolute left-1/2 -translate-x-1/2 -translate-y-1/2 px-1.5 h-3.5 rounded-full border text-[8px] font-mono font-bold tabular-nums flex items-center gap-1 cursor-ns-resize transition-opacity shadow ${
            dragging === 'gain' || gainChanged
              ? 'opacity-100 bg-[#0d1411]/95 border-white/25 text-white'
              : 'opacity-0 group-hover/fade:opacity-95 bg-[#0d1411]/85 border-white/15 text-[#c8dbd1]'
          }`}
          style={{
            top: `${Math.max(9, Math.min(dims.h - 9, geom.gainBarY))}px`,
          }}
          title="Drag vertically for Clip Gain (-∞ to +3.5 dB) • Double-click to reset to 0.0 dB"
        >
          <span
            className="w-1.5 h-1.5 rounded-full shrink-0"
            style={{ backgroundColor: accentColor }}
          />
          <span>{formatGainDbLabel(gainLinear)}</span>
        </button>
      )}

      {/* Live Drag Readout Pill for Fade In / Out */}
      {(dragging === 'in' || dragging === 'out') && (
        <div
          className="absolute bottom-1 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-[#0a100d]/95 border border-white/15 text-[8.5px] font-mono font-bold text-white tabular-nums shadow pointer-events-none whitespace-nowrap"
        >
          {dragging === 'in'
            ? `Fade In ${fadeInLabel || `${Math.round(fadeInFrac * 100)}%`} (${fadeInCurve})`
            : `Fade Out ${fadeOutLabel || `${Math.round(fadeOutFrac * 100)}%`} (${fadeOutCurve})`}
        </div>
      )}
    </div>
  );
};
