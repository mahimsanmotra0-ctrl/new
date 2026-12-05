import React, { useEffect, useRef, useState } from 'react';
import {
  WAVEFORM_FADE_CURVES,
  WaveformFadeCurve,
  buildFadeOverlayGeometry,
  clampNormalizedFades,
  computeInsetFadeHandleXs,
  curveFromNormalizedSlopeY,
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

type FadeDragMode = 'in' | 'out' | 'inSlope' | 'outSlope' | 'gain' | null;

const getCurveLabel = (curve: WaveformFadeCurve): string =>
  WAVEFORM_FADE_CURVES.find((c) => c.id === curve)?.label || curve;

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
  const [dragging, setDragging] = useState<FadeDragMode>(null);
  const dragOriginRef = useRef<{
    startX: number;
    startInFrac: number;
    startOutFrac: number;
  } | null>(null);

  const liveCallbacksRef = useRef({
    fadeInFrac,
    fadeOutFrac,
    fadeInCurve,
    fadeOutCurve,
    gainLinear,
    maxGain,
    onChangeFades,
    onChangeFadeCurve,
    onChangeGain,
  });
  liveCallbacksRef.current = {
    fadeInFrac,
    fadeOutFrac,
    fadeInCurve,
    fadeOutCurve,
    gainLinear,
    maxGain,
    onChangeFades,
    onChangeFadeCurve,
    onChangeGain,
  };

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      if (r.width >= 10 && r.height >= 10) {
        setDims((prev) =>
          Math.abs(prev.w - r.width) < 0.75 && Math.abs(prev.h - r.height) < 0.75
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
        fadeInCurve: curInCurve,
        fadeOutCurve: curOutCurve,
        maxGain: mg,
        onChangeFades: emitFades,
        onChangeFadeCurve: emitCurve,
        onChangeGain: emitGain,
      } = liveCallbacksRef.current;

      if (dragging === 'in') {
        const origin = dragOriginRef.current;
        const widthPx = Math.max(12, rect.width);
        const raw = origin
          ? origin.startInFrac + (e.clientX - origin.startX) / widthPx
          : (e.clientX - rect.left) / widthPx;
        const clamped = clampNormalizedFades({
          fadeInNorm: raw < 0.01 ? 0 : raw,
          fadeOutNorm: curOut,
          changedEdge: 'in',
        });
        emitFades({
          fadeInFrac: clamped.fadeInNorm,
          fadeOutFrac: clamped.fadeOutNorm,
          changedEdge: 'in',
        });
      } else if (dragging === 'out') {
        const origin = dragOriginRef.current;
        const widthPx = Math.max(12, rect.width);
        const raw = origin
          ? origin.startOutFrac + (origin.startX - e.clientX) / widthPx
          : (rect.right - e.clientX) / widthPx;
        const clamped = clampNormalizedFades({
          fadeInNorm: curIn,
          fadeOutNorm: raw < 0.01 ? 0 : raw,
          changedEdge: 'out',
        });
        emitFades({
          fadeInFrac: clamped.fadeInNorm,
          fadeOutFrac: clamped.fadeOutNorm,
          changedEdge: 'out',
        });
      } else if (dragging === 'inSlope' && emitCurve) {
        const ratio = 1 - (e.clientY - rect.top) / Math.max(16, rect.height);
        const nextCurve = curveFromNormalizedSlopeY(ratio);
        if (nextCurve !== curInCurve) emitCurve('in', nextCurve);
      } else if (dragging === 'outSlope' && emitCurve) {
        const ratio = 1 - (e.clientY - rect.top) / Math.max(16, rect.height);
        const nextCurve = curveFromNormalizedSlopeY(ratio);
        if (nextCurve !== curOutCurve) emitCurve('out', nextCurve);
      } else if (dragging === 'gain' && emitGain) {
        const normY = 1 - (e.clientY - rect.top) / Math.max(16, rect.height);
        const normGain = Math.max(0, Math.min(1, (normY - 0.1) / 0.78));
        let nextG = Number((normGain * mg).toFixed(3));
        if (Math.abs(nextG - 1.0) < 0.03) nextG = 1.0;
        emitGain(nextG);
      }
    };

    const onUp = () => {
      dragOriginRef.current = null;
      setDragging(null);
    };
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

  const cornerHandleCls = compact ? 'w-2.5 h-2.5' : 'w-[11px] h-[11px]';
  const hasVisibleFadeIn = fadeInFrac > 0.004;
  const hasVisibleFadeOut = fadeOutFrac > 0.004;
  const gainChanged = Math.abs(gainLinear - 1) > 0.02;

  return (
    <div
      ref={rootRef}
      data-testid={`${testIdPrefix}-overlay`}
      className="absolute inset-0 pointer-events-none z-30 select-none group/fade"
    >
      {/* Ableton-Accurate Fade Corner Wedges + Crisp Curve Line + Gain Reference */}
      <svg
        width={dims.w}
        height={dims.h}
        viewBox={`0 0 ${dims.w} ${dims.h}`}
        className="absolute inset-0 w-full h-full overflow-visible pointer-events-none"
      >
        {geom.inShadePath && (
          <path d={geom.inShadePath} fill="rgba(5, 8, 7, 0.58)" />
        )}
        {geom.outShadePath && (
          <path d={geom.outShadePath} fill="rgba(5, 8, 7, 0.58)" />
        )}

        {/* Horizontal Clip / Sample Gain Line */}
        {onChangeGain && (
          <line
            x1={0}
            y1={geom.gainBarY}
            x2={dims.w}
            y2={geom.gainBarY}
            stroke={accentColor}
            strokeOpacity={dragging === 'gain' || gainChanged ? 0.85 : 0.24}
            strokeWidth={dragging === 'gain' ? 1.5 : 1}
            strokeDasharray={gainChanged ? undefined : '3 3'}
          />
        )}

        {/* Crisp Fade Envelope Outline */}
        {(hasVisibleFadeIn || hasVisibleFadeOut) && (
          <>
            <path
              d={geom.topCurvePath}
              fill="none"
              stroke="rgba(4, 7, 6, 0.72)"
              strokeWidth={2.6}
              strokeLinejoin="round"
            />
            <path
              d={geom.topCurvePath}
              fill="none"
              stroke={accentColor}
              strokeWidth={1.55}
              strokeOpacity={0.98}
              strokeLinejoin="round"
            />
          </>
        )}
      </svg>

      {/* Top-Left Fade-In Corner Square Fader Handle */}
      <button
        type="button"
        data-testid={`${testIdPrefix}-in-handle`}
        aria-label="Fade In Fader"
        onMouseDown={(e) => {
          if (e.button !== 0) return;
          e.stopPropagation();
          e.preventDefault();
          dragOriginRef.current = {
            startX: e.clientX,
            startInFrac: fadeInFrac,
            startOutFrac: fadeOutFrac,
          };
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
        className={`pointer-events-auto absolute top-[2px] -translate-x-1/2 ${cornerHandleCls} rounded-[2px] border border-black/90 shadow flex items-center justify-center cursor-ew-resize transition-transform hover:scale-125 ${
          dragging === 'in' || hasVisibleFadeIn
            ? 'opacity-100 scale-105'
            : 'opacity-45 group-hover/fade:opacity-100'
        }`}
        style={{
          left: `${computeInsetFadeHandleXs({
            width: dims.w,
            inEndX: geom.inEndX,
            outStartX: geom.outStartX,
            edgeClearancePx: 16,
            minGapPx: 10,
          }).inHandleX}px`,
          backgroundColor: accentColor,
        }}
        title={`Fade In${fadeInLabel ? `: ${fadeInLabel}` : ''} (${getCurveLabel(fadeInCurve)}) • Drag horizontally · Double-click reset · Right-click curve`}
      >
        <span className="w-1 h-1 rounded-full bg-[#07100c]" />
      </button>

      {/* Fade-In Mid-Slope Curve Bend Handle */}
      {onChangeFadeCurve && geom.inSlopeHandle && (
        <button
          type="button"
          data-testid={`${testIdPrefix}-in-slope-handle`}
          aria-label="Fade In Curve Slope Handle"
          onMouseDown={(e) => {
            if (e.button !== 0) return;
            e.stopPropagation();
            e.preventDefault();
            setDragging('inSlope');
          }}
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => {
            e.stopPropagation();
            onChangeFadeCurve('in', 'scurve');
          }}
          className={`pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full border border-[#07100c] shadow cursor-ns-resize transition-transform hover:scale-125 ${
            dragging === 'inSlope'
              ? 'opacity-100 scale-125 bg-white'
              : 'opacity-70 group-hover/fade:opacity-100 bg-[#e9f5ee]'
          }`}
          style={{
            left: `${geom.inSlopeHandle.x}px`,
            top: `${Math.max(6, Math.min(dims.h - 6, geom.inSlopeHandle.y))}px`,
          }}
          title={`Fade In Slope (${getCurveLabel(fadeInCurve)}) • Drag up/down to bend curve · Double-click reset`}
        />
      )}

      {/* Top-Right Fade-Out Corner Square Fader Handle */}
      <button
        type="button"
        data-testid={`${testIdPrefix}-out-handle`}
        aria-label="Fade Out Fader"
        onMouseDown={(e) => {
          if (e.button !== 0) return;
          e.stopPropagation();
          e.preventDefault();
          dragOriginRef.current = {
            startX: e.clientX,
            startInFrac: fadeInFrac,
            startOutFrac: fadeOutFrac,
          };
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
        className={`pointer-events-auto absolute top-[2px] -translate-x-1/2 ${cornerHandleCls} rounded-[2px] border border-black/90 shadow flex items-center justify-center cursor-ew-resize transition-transform hover:scale-125 ${
          dragging === 'out' || hasVisibleFadeOut
            ? 'opacity-100 scale-105'
            : 'opacity-45 group-hover/fade:opacity-100'
        }`}
        style={{
          left: `${computeInsetFadeHandleXs({
            width: dims.w,
            inEndX: geom.inEndX,
            outStartX: geom.outStartX,
            edgeClearancePx: 16,
            minGapPx: 10,
          }).outHandleX}px`,
          backgroundColor: accentColor,
        }}
        title={`Fade Out${fadeOutLabel ? `: ${fadeOutLabel}` : ''} (${getCurveLabel(fadeOutCurve)}) • Drag horizontally · Double-click reset · Right-click curve`}
      >
        <span className="w-1 h-1 rounded-full bg-[#07100c]" />
      </button>

      {/* Fade-Out Mid-Slope Curve Bend Handle */}
      {onChangeFadeCurve && geom.outSlopeHandle && (
        <button
          type="button"
          data-testid={`${testIdPrefix}-out-slope-handle`}
          aria-label="Fade Out Curve Slope Handle"
          onMouseDown={(e) => {
            if (e.button !== 0) return;
            e.stopPropagation();
            e.preventDefault();
            setDragging('outSlope');
          }}
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => {
            e.stopPropagation();
            onChangeFadeCurve('out', 'scurve');
          }}
          className={`pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full border border-[#07100c] shadow cursor-ns-resize transition-transform hover:scale-125 ${
            dragging === 'outSlope'
              ? 'opacity-100 scale-125 bg-white'
              : 'opacity-70 group-hover/fade:opacity-100 bg-[#e9f5ee]'
          }`}
          style={{
            left: `${geom.outSlopeHandle.x}px`,
            top: `${Math.max(6, Math.min(dims.h - 6, geom.outSlopeHandle.y))}px`,
          }}
          title={`Fade Out Slope (${getCurveLabel(fadeOutCurve)}) • Drag up/down to bend curve · Double-click reset`}
        />
      )}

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
            top: `${Math.max(10, Math.min(dims.h - 9, geom.gainBarY))}px`,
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

      {/* Live Drag Readout Pill */}
      {(dragging === 'in' || dragging === 'out' || dragging === 'inSlope' || dragging === 'outSlope') && (
        <div
          className="absolute bottom-1 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded bg-[#0a100d]/95 border border-white/20 text-[8.5px] font-mono font-bold text-white tabular-nums shadow pointer-events-none whitespace-nowrap"
        >
          {dragging === 'in'
            ? `Fade In ${fadeInLabel || `${Math.round(fadeInFrac * 100)}%`} · ${getCurveLabel(fadeInCurve)}`
            : dragging === 'out'
            ? `Fade Out ${fadeOutLabel || `${Math.round(fadeOutFrac * 100)}%`} · ${getCurveLabel(fadeOutCurve)}`
            : dragging === 'inSlope'
            ? `In Slope: ${getCurveLabel(fadeInCurve)}`
            : `Out Slope: ${getCurveLabel(fadeOutCurve)}`}
        </div>
      )}
    </div>
  );
};
