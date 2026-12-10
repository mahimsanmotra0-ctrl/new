import React, { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AbleReelModLink,
  AbleReelModSourceId,
  AbleReelModTargetId,
} from '../types/ableReelPro';
import {
  ABLE_REEL_MOD_SOURCE_MAP,
  computeAbleReelTargetModulation,
} from '../utils/ableReelPro';
import { clearCompactHud, publishCompactHud } from '../utils/workspaceManager';

export interface AbleReelKnobProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  defaultValue: number;
  size?: number;
  accentColor?: string;
  formatValue?: (val: number) => string;
  onChange: (val: number) => void;
  testId?: string;
  labelEditable?: boolean;
  onRenameLabel?: (next: string) => void;
  // Modulation integration
  targetId?: AbleReelModTargetId;
  modLinks?: AbleReelModLink[];
  liveSourceValuesRef?: React.MutableRefObject<Record<AbleReelModSourceId, number>>;
  armedSource?: AbleReelModSourceId | null;
  onAssignMod?: (source: AbleReelModSourceId, target: AbleReelModTargetId) => void;
  onUpdateModLink?: (linkId: string, partial: Partial<AbleReelModLink>) => void;
  onRemoveModLink?: (linkId: string) => void;
  registerModDotCallback?: (cb: () => void) => () => void;
}

function quantize(raw: number, min: number, max: number, step: number): number {
  const clamped = Math.max(min, Math.min(max, raw));
  const q = Math.round((clamped - min) / step) * step + min;
  const decimals = step < 0.05 ? 3 : step < 0.5 ? 2 : step < 1 ? 1 : 0;
  return Math.max(min, Math.min(max, Number(q.toFixed(decimals))));
}

function polarToXY(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function describeArcPath(
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number
): string {
  const s = polarToXY(cx, cy, r, startDeg);
  const e = polarToXY(cx, cy, r, endDeg);
  const diff = Math.abs(endDeg - startDeg);
  const large = diff > 180 ? 1 : 0;
  const sweep = endDeg >= startDeg ? 1 : 0;
  return `M ${s.x.toFixed(2)} ${s.y.toFixed(2)} A ${r} ${r} 0 ${large} ${sweep} ${e.x.toFixed(2)} ${e.y.toFixed(2)}`;
}

export const AbleReelKnob: React.FC<AbleReelKnobProps> = ({
  label,
  value,
  min,
  max,
  step = 1,
  defaultValue,
  size = 34,
  accentColor = '#38bdf8',
  formatValue,
  onChange,
  testId,
  labelEditable = false,
  onRenameLabel,
  targetId,
  modLinks = [],
  liveSourceValuesRef,
  armedSource = null,
  onAssignMod,
  onUpdateModLink,
  onRemoveModLink,
  registerModDotCallback,
}) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const dialRef = useRef<HTMLDivElement | null>(null);
  const modDotRef = useRef<SVGCircleElement | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [isDropHover, setIsDropHover] = useState(false);
  const [isEditingLabel, setIsEditingLabel] = useState(false);
  const [labelDraft, setLabelDraft] = useState(label);
  const [badgeCtxLinkId, setBadgeCtxLinkId] = useState<string | null>(null);

  const liveValRef = useRef(value);
  const lastYRef = useRef(0);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!isDragging) liveValRef.current = value;
  }, [value, isDragging]);

  useEffect(() => {
    if (!isEditingLabel) setLabelDraft(label);
  }, [label, isEditingLabel]);

  const range = Math.max(1e-6, max - min);
  const baseNorm = Math.max(0, Math.min(1, (value - min) / range));
  const dialAngleDeg = -135 + baseNorm * 270;

  const targetLinks = targetId ? modLinks.filter((l) => l.target === targetId) : [];
  const activeTargetLinks = targetLinks.filter((l) => !l.bypassed);
  const primaryLink = activeTargetLinks[0] || targetLinks[0];
  const modColor = primaryLink ? ABLE_REEL_MOD_SOURCE_MAP[primaryLink.source].color : accentColor;

  const ringSize = size + 9;
  const cx = ringSize / 2;
  const cy = ringSize / 2;
  const modR = ringSize / 2 - 1.9;
  const gaugeR = (size - 4.5) / 2;
  const gaugeCx = size / 2;

  // Compute static modulation pie-arc bounds
  const staticPreview =
    targetId && liveSourceValuesRef
      ? computeAbleReelTargetModulation(baseNorm, targetId, modLinks, liveSourceValuesRef.current)
      : null;

  const minArcDeg = staticPreview ? -135 + staticPreview.minNorm * 270 : dialAngleDeg;
  const maxArcDeg = staticPreview ? -135 + staticPreview.maxNorm * 270 : dialAngleDeg;

  // 60 FPS direct DOM SVG dot update without React re-renders
  useEffect(() => {
    if (!targetId || !liveSourceValuesRef || !registerModDotCallback || activeTargetLinks.length === 0) {
      return;
    }
    const updateDot = () => {
      const dot = modDotRef.current;
      if (!dot) return;
      const preview = computeAbleReelTargetModulation(
        baseNorm,
        targetId,
        modLinks,
        liveSourceValuesRef.current
      );
      const deg = -135 + preview.liveNorm * 270;
      const pos = polarToXY(cx, cy, modR, deg);
      dot.setAttribute('cx', pos.x.toFixed(2));
      dot.setAttribute('cy', pos.y.toFixed(2));
    };
    updateDot();
    return registerModDotCallback(updateDot);
  }, [targetId, liveSourceValuesRef, registerModDotCallback, activeTargetLinks.length, baseNorm, modLinks, cx, cy, modR]);

  const emitHud = useCallback(
    (nextVal: number, x?: number, y?: number) => {
      const formatted = formatValue
        ? formatValue(nextVal)
        : Number.isInteger(step)
        ? String(Math.round(nextVal))
        : nextVal.toFixed(2);
      const rect = dialRef.current?.getBoundingClientRect();
      publishCompactHud({
        label,
        value: formatted,
        x: x ?? (rect ? rect.left + rect.width / 2 : undefined),
        y: y ?? rect?.top,
      });
    },
    [formatValue, label, step]
  );

  // Strict mouse-wheel physics on hover
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    let wheelTimer: number | null = null;
    const onWheel = (e: WheelEvent) => {
      if (isEditingLabel) return;
      const dominant = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : -e.deltaX;
      if (Math.abs(dominant) < 0.01) return;
      e.preventDefault();
      e.stopPropagation();

      const dir = dominant < 0 ? 1 : -1;
      const fineStep = e.shiftKey
        ? Math.min(0.01, Math.max(0.001, range * 0.001))
        : Math.max(step, range * 0.025);
      const next = quantize(liveValRef.current + dir * fineStep, min, max, e.shiftKey ? Math.min(step, 0.01) : step);
      liveValRef.current = next;
      onChangeRef.current(next);
      emitHud(next, e.clientX, e.clientY);

      if (wheelTimer !== null) window.clearTimeout(wheelTimer);
      wheelTimer = window.setTimeout(() => {
        clearCompactHud();
      }, 240);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
      if (wheelTimer !== null) window.clearTimeout(wheelTimer);
    };
  }, [min, max, range, step, isEditingLabel, emitHud]);

  // Pointer drag physics (Shift + Drag = 0.01 fine precision)
  useEffect(() => {
    if (!isDragging) return;
    const onMove = (e: PointerEvent) => {
      const dy = e.clientY - lastYRef.current;
      lastYRef.current = e.clientY;
      if (dy === 0) return;

      const effectiveStep = e.shiftKey ? Math.min(step, 0.01) : step;
      const sensitivity = e.shiftKey ? 0.0008 : 0.0065;
      const nextRaw = liveValRef.current - dy * range * sensitivity;
      const clampedRaw = Math.max(min, Math.min(max, nextRaw));
      liveValRef.current = clampedRaw;
      const nextQ = quantize(clampedRaw, min, max, effectiveStep);
      onChangeRef.current(nextQ);
      emitHud(nextQ, e.clientX, e.clientY);
    };
    const onUp = () => {
      setIsDragging(false);
      clearCompactHud();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [isDragging, min, max, range, step, emitHud]);

  const handleDialPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    if (armedSource && targetId && onAssignMod) {
      onAssignMod(armedSource, targetId);
      return;
    }

    if (e.ctrlKey || e.metaKey) {
      const reset = quantize(defaultValue, min, max, step);
      liveValRef.current = reset;
      onChange(reset);
      return;
    }

    lastYRef.current = e.clientY;
    liveValRef.current = value;
    setIsDragging(true);
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // ignore synthetic events
    }
  };

  const handleDoubleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const reset = quantize(defaultValue, min, max, step);
    liveValRef.current = reset;
    onChange(reset);
  };

  const startDepthBadgeDrag = (e: React.PointerEvent, link: AbleReelModLink) => {
    if (e.button !== 0 || !onUpdateModLink) return;
    e.preventDefault();
    e.stopPropagation();
    const startY = e.clientY;
    const startAmt = link.amount;

    const onMove = (ev: PointerEvent) => {
      const dy = startY - ev.clientY;
      const speed = ev.shiftKey ? 0.002 : 0.008;
      const nextAmt = Math.max(-1, Math.min(1, Number((startAmt + dy * speed).toFixed(2))));
      onUpdateModLink(link.id, { amount: nextAmt });
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const displayText = formatValue
    ? formatValue(value)
    : Number.isInteger(step)
    ? String(Math.round(value))
    : value.toFixed(2);

  const initialDotPos = polarToXY(
    cx,
    cy,
    modR,
    staticPreview ? -135 + staticPreview.liveNorm * 270 : dialAngleDeg
  );

  return (
    <div
      ref={rootRef}
      data-testid={testId}
      data-mod-target={targetId}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => {
        setIsHovered(false);
        setBadgeCtxLinkId(null);
      }}
      onDragOver={(e) => {
        if (targetId && e.dataTransfer.types.includes('application/x-reelsynth-mod')) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'link';
          setIsDropHover(true);
        }
      }}
      onDragLeave={() => setIsDropHover(false)}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDropHover(false);
        const src = e.dataTransfer.getData('application/x-reelsynth-mod') as AbleReelModSourceId | '';
        if (src && targetId && onAssignMod && ABLE_REEL_MOD_SOURCE_MAP[src]) {
          onAssignMod(src, targetId);
        }
      }}
      className={`relative flex flex-col items-center select-none rounded-md px-0.5 py-0.5 transition-colors ${
        isDropHover
          ? 'ring-1'
          : armedSource && targetId
          ? 'ring-1 ring-dashed cursor-crosshair'
          : ''
      }`}
      style={{
        backgroundColor: isDropHover ? `color-mix(in srgb, ${accentColor} 16%, transparent)` : undefined,
        ['--tw-ring-color' as string]: isDropHover || (armedSource && targetId) ? accentColor : undefined,
      }}
    >
      <div
        className="relative flex items-center justify-center"
        style={{ width: ringSize, height: ringSize }}
      >
        {/* Modulation Pie-Arc Ring + 60 FPS Live Dot */}
        {targetLinks.length > 0 && (
          <svg
            width={ringSize}
            height={ringSize}
            viewBox={`0 0 ${ringSize} ${ringSize}`}
            className="absolute inset-0 pointer-events-none"
          >
            {activeTargetLinks.length > 0 && Math.abs(maxArcDeg - minArcDeg) > 1.2 && (
              <path
                d={describeArcPath(cx, cy, modR, minArcDeg, maxArcDeg)}
                fill="none"
                stroke={modColor}
                strokeWidth="2.4"
                strokeLinecap="round"
                opacity="0.82"
              />
            )}
            {activeTargetLinks.length > 0 && (
              <circle
                ref={modDotRef}
                cx={initialDotPos.x}
                cy={initialDotPos.y}
                r="2.5"
                fill={modColor}
                stroke="var(--reel-knob-dot-ring, #070a0f)"
                strokeWidth="0.9"
              />
            )}
          </svg>
        )}

        {/* Rotary Dial Core */}
        <div
          ref={dialRef}
          role="slider"
          aria-label={label}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={value}
          tabIndex={0}
          onPointerDown={handleDialPointerDown}
          onDoubleClick={handleDoubleClick}
          className="relative flex items-center justify-center rounded-full cursor-ns-resize focus:outline-none transition-transform duration-100"
          style={{
            width: size,
            height: size,
            transform: isDragging ? 'scale(1.04)' : undefined,
          }}
          title={`${label}: ${displayText} • Drag (Shift = 0.01 fine) • Wheel • Dbl-Click Reset${
            targetId ? ' • Drop Modulator Chip' : ''
          }`}
        >
          <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="absolute inset-0 pointer-events-none">
            {[-135, 0, 135].map((tickDeg) => {
              const p1 = polarToXY(gaugeCx, gaugeCx, gaugeR + 1.5, tickDeg);
              const p2 = polarToXY(gaugeCx, gaugeCx, gaugeR - 0.5, tickDeg);
              return (
                <line
                  key={tickDeg}
                  x1={p1.x}
                  y1={p1.y}
                  x2={p2.x}
                  y2={p2.y}
                  stroke="var(--reel-knob-tick, rgba(255,255,255,0.22))"
                  strokeWidth="1"
                  strokeLinecap="round"
                />
              );
            })}
            <path
              d={describeArcPath(gaugeCx, gaugeCx, gaugeR, -135, 135)}
              fill="none"
              stroke="var(--reel-knob-track, rgba(255,255,255,0.10))"
              strokeWidth="2"
              strokeLinecap="round"
            />
            {Math.abs(dialAngleDeg - -135) > 0.5 && (
              <path
                d={describeArcPath(gaugeCx, gaugeCx, gaugeR, -135, dialAngleDeg)}
                fill="none"
                stroke={activeTargetLinks.length > 0 ? modColor : accentColor}
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            )}
          </svg>

          {/* Matte Machined Glass Cap */}
          <div
            className="rounded-full flex items-center justify-center transition-shadow duration-150"
            style={{
              width: Math.max(11, size - 8),
              height: Math.max(11, size - 8),
              border: `1px solid ${
                isHovered || isDragging
                  ? 'var(--reel-knob-cap-border-hover, rgba(255,255,255,0.28))'
                  : 'var(--reel-knob-cap-border, rgba(255,255,255,0.14))'
              }`,
              background:
                'var(--reel-knob-cap-bg, radial-gradient(circle at 32% 28%, #283340 0%, #131820 62%, #090c11 100%))',
              boxShadow:
                'var(--reel-knob-cap-shadow, inset 0 1px 1px rgba(255,255,255,0.2), 0 1.5px 4px rgba(0,0,0,0.7))',
            }}
          />

          {/* Indicator Pointer */}
          <div
            className="absolute inset-0 flex items-center justify-center pointer-events-none"
            style={{ transform: `rotate(${dialAngleDeg}deg)` }}
          >
            <div
              className="rounded-full"
              style={{
                width: '2px',
                height: `${Math.max(4, size * 0.25)}px`,
                backgroundColor: isDragging
                  ? 'var(--reel-knob-active-ptr, #ffffff)'
                  : activeTargetLinks.length > 0
                  ? modColor
                  : accentColor,
                marginTop: `-${size * 0.23}px`,
                boxShadow: `0 0 4px ${activeTargetLinks.length > 0 ? modColor : accentColor}`,
              }}
            />
          </div>
        </div>
      </div>

      {/* Label & Tabular Value */}
      {isEditingLabel && labelEditable ? (
        <input
          type="text"
          autoFocus
          value={labelDraft}
          onChange={(e) => setLabelDraft(e.target.value)}
          onBlur={() => {
            const next = labelDraft.trim();
            if (next && onRenameLabel) onRenameLabel(next.slice(0, 12));
            setIsEditingLabel(false);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              const next = labelDraft.trim();
              if (next && onRenameLabel) onRenameLabel(next.slice(0, 12));
              setIsEditingLabel(false);
            } else if (e.key === 'Escape') {
              setIsEditingLabel(false);
            }
          }}
          className="w-14 rounded text-[8.5px] font-mono text-center px-0.5 focus:outline-none border"
          style={{
            backgroundColor: 'var(--reel-well, rgba(0,0,0,0.7))',
            borderColor: accentColor,
            color: 'var(--reel-text, #ffffff)',
          }}
        />
      ) : (
        <span
          onDoubleClick={(e) => {
            if (!labelEditable) return;
            e.stopPropagation();
            setLabelDraft(label);
            setIsEditingLabel(true);
          }}
          className={`text-[7.5px] font-mono leading-none mt-0.5 tracking-[0.03em] whitespace-nowrap ${
            labelEditable ? 'cursor-text' : ''
          }`}
          style={{ color: 'var(--reel-text-muted, #8ea4ba)' }}
          title={labelEditable ? 'Double-click to rename macro' : undefined}
        >
          {label}
        </span>
      )}

      <span
        className="text-[8.5px] font-mono font-semibold tabular-nums leading-tight"
        style={{ color: 'var(--reel-text, #e6f0fa)' }}
      >
        {displayText}
      </span>

      {/* Hover Removable / Adjustable Modulator Badges Below Knob */}
      {isHovered && targetLinks.length > 0 && (
        <div
          data-testid={testId ? `${testId}-mod-badges` : undefined}
          className="absolute left-1/2 -translate-x-1/2 top-full mt-0.5 z-50 flex items-center gap-0.5 px-1 py-0.5 rounded border shadow-xl backdrop-blur-md"
          style={{
            backgroundColor: 'var(--reel-popover, rgba(12, 17, 24, 0.96))',
            borderColor: 'var(--reel-border, rgba(255,255,255,0.14))',
          }}
        >
          {targetLinks.map((link) => {
            const meta = ABLE_REEL_MOD_SOURCE_MAP[link.source];
            const pct = Math.round(link.amount * 100);
            return (
              <div key={link.id} className="relative">
                <button
                  type="button"
                  onPointerDown={(e) => startDepthBadgeDrag(e, link)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setBadgeCtxLinkId(badgeCtxLinkId === link.id ? null : link.id);
                  }}
                  className={`px-1 py-0.2 rounded text-[7.5px] font-mono font-bold whitespace-nowrap cursor-ns-resize border transition-opacity ${
                    link.bypassed ? 'opacity-45 line-through' : ''
                  }`}
                  style={{
                    color: meta.color,
                    borderColor: `${meta.color}66`,
                    backgroundColor: `${meta.color}18`,
                  }}
                  title={`${meta.label} (${pct > 0 ? `+${pct}%` : `${pct}%`}) • Drag to adjust depth • Right-click for Bypass / Flip / Remove`}
                >
                  {meta.shortLabel} {pct >= 0 ? `+${pct}` : pct}%
                </button>
                {badgeCtxLinkId === link.id && (
                  <div
                    onMouseDown={(e) => e.stopPropagation()}
                    className="absolute left-0 top-full mt-0.5 z-50 w-28 rounded border shadow-2xl p-0.5 flex flex-col text-[8.5px] font-mono"
                    style={{
                      backgroundColor: 'var(--reel-popover, rgba(11, 16, 23, 0.96))',
                      borderColor: 'var(--reel-border, rgba(255,255,255,0.14))',
                      color: 'var(--reel-text, #d8e5f2)',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateModLink?.(link.id, { bypassed: !link.bypassed });
                        setBadgeCtxLinkId(null);
                      }}
                      className="text-left px-1.5 py-0.5 rounded hover:bg-white/[0.08] cursor-pointer"
                    >
                      {link.bypassed ? 'Enable Link' : 'Bypass Link'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateModLink?.(link.id, { amount: -link.amount });
                        setBadgeCtxLinkId(null);
                      }}
                      className="text-left px-1.5 py-0.5 rounded hover:bg-white/[0.08] cursor-pointer"
                    >
                      Flip Polarity
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onUpdateModLink?.(link.id, { bipolar: !link.bipolar });
                        setBadgeCtxLinkId(null);
                      }}
                      className="text-left px-1.5 py-0.5 rounded hover:bg-white/[0.08] cursor-pointer"
                    >
                      {link.bipolar ? 'Set Unipolar' : 'Set Bipolar'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onRemoveModLink?.(link.id);
                        setBadgeCtxLinkId(null);
                      }}
                      className="text-left px-1.5 py-0.5 rounded text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                    >
                      Remove
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
