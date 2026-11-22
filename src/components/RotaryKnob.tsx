/**
 * AbleMini Pi Audio OS - Ableton Style Precision Rotary Knob
 * Features:
 * - 270° rotary sweep with circular SVG track and mint indicator needle
 * - Click and drag up/down for precise value control (Shift key for ultra-fine precision)
 * - Live formatted value tooltip on rotating/hover (no sliding bars)
 * - Double-click to reset to default
 */

import React, { useRef, useState, useEffect, useCallback } from 'react';
import { Pencil } from 'lucide-react';

interface RotaryKnobProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  defaultValue?: number;
  size?: number;
  color?: string;
  labelClassName?: string;
  valueClassName?: string;
  formatValue?: (val: number) => string;
  testId?: string;
  compact?: boolean;
  hideUnderText?: boolean;
  labelEditable?: boolean;
  onRenameLabel?: (nextLabel: string) => void;
  onChange: (val: number) => void;
}

export const RotaryKnob: React.FC<RotaryKnobProps> = ({
  label,
  value,
  min,
  max,
  step = 0.01,
  defaultValue = 0,
  size = 28,
  color = '#57d99f',
  labelClassName,
  valueClassName,
  formatValue,
  testId,
  compact = false,
  hideUnderText = false,
  labelEditable = false,
  onRenameLabel,
  onChange,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const knobRef = useRef<HTMLDivElement | null>(null);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [dragStartY, setDragStartY] = useState<number>(0);
  const [startVal, setStartVal] = useState<number>(value);
  const [isHovered, setIsHovered] = useState<boolean>(false);
  const [isEditingLabel, setIsEditingLabel] = useState<boolean>(false);
  const [labelDraft, setLabelDraft] = useState<string>(label);
  const lastClientYRef = useRef<number>(0);
  const liveValueRef = useRef<number>(value);
  const latestOnChangeRef = useRef(onChange);

  latestOnChangeRef.current = onChange;

  useEffect(() => {
    if (!isDragging) {
      liveValueRef.current = value;
    }
  }, [value, isDragging]);

  useEffect(() => {
    if (!isEditingLabel) {
      setLabelDraft(label);
    }
  }, [label, isEditingLabel]);

  const quantizeAndClamp = useCallback(
    (rawVal: number) => {
      let nextVal = Math.max(min, Math.min(max, rawVal));
      if (step && step > 0) {
        nextVal = Math.round(nextVal / step) * step;
      }
      nextVal = Math.max(min, Math.min(max, nextVal));
      return Number(nextVal.toFixed(4));
    },
    [min, max, step]
  );

  // Normalize 0 to 1
  const norm = Math.max(0, Math.min(1, (value - min) / Math.max(1e-6, max - min)));

  // 270 degree rotation: -135deg (min) to +135deg (max)
  const angle = -135 + norm * 270;

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
    setDragStartY(e.clientY);
    lastClientYRef.current = e.clientY;
    liveValueRef.current = value;
    setStartVal(value);
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const resetVal = quantizeAndClamp(defaultValue);
    liveValueRef.current = resetVal;
    onChange(resetVal);
  };

  // Hover-only non-passive mouse wheel control (never bubbles to timeline zoom / page scroll)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const handleNativeWheel = (e: WheelEvent) => {
      if (isEditingLabel) return;
      if (Math.abs(e.deltaY) < 0.01 && Math.abs(e.deltaX) < 0.01) return;
      e.preventDefault();
      e.stopPropagation();

      const dominantDelta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : -e.deltaX;
      if (dominantDelta === 0) return;
      const direction = dominantDelta < 0 ? 1 : -1;
      const range = Math.max(1e-6, max - min);
      const unitScale = e.deltaMode === 1 ? 3 : 1;
      const magnitudeRatio = Math.min(3, Math.max(0.25, Math.abs(dominantDelta) / 100)) * unitScale;

      let deltaVal: number;
      if (e.shiftKey) {
        deltaVal = Math.max(step || range * 0.002, range * 0.004 * magnitudeRatio);
      } else if (step && step >= range * 0.02) {
        // Discrete stepped knobs (e.g. semitone pitch -24..+24 step 1) step cleanly by whole increments
        deltaVal = step * Math.max(1, Math.round(magnitudeRatio));
      } else {
        deltaVal = Math.max(step || 0.001, range * 0.025 * magnitudeRatio);
      }

      const rawNext = liveValueRef.current + direction * deltaVal;
      const nextVal = quantizeAndClamp(rawNext);
      liveValueRef.current = nextVal;
      latestOnChangeRef.current(nextVal);
    };

    el.addEventListener('wheel', handleNativeWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', handleNativeWheel);
    };
  }, [min, max, step, isEditingLabel, quantizeAndClamp]);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDragging) return;
      const stepDeltaY = lastClientYRef.current - e.clientY;
      lastClientYRef.current = e.clientY;
      // Normal speed: 0.005 per px; Shift fine-tune: exact 0.1x speed (0.0005 per px)
      const sensitivity = e.shiftKey ? 0.0005 : 0.005;
      const range = max - min;
      const unquantized = Math.max(min, Math.min(max, liveValueRef.current + stepDeltaY * sensitivity * range));
      liveValueRef.current = unquantized;
      const nextVal = quantizeAndClamp(unquantized);
      latestOnChangeRef.current(nextVal);
    };

    const handleMouseUp = () => {
      if (isDragging) setIsDragging(false);
    };

    if (isDragging) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging, dragStartY, startVal, min, max, step, quantizeAndClamp]);

  const commitLabelRename = () => {
    const trimmed = labelDraft.trim();
    if (trimmed && trimmed !== label && onRenameLabel) {
      onRenameLabel(trimmed.slice(0, 18));
    }
    setIsEditingLabel(false);
  };

  const displayString = formatValue
    ? formatValue(value)
    : Number.isInteger(step)
    ? value.toString()
    : value.toFixed(2);

  const resolvedColor =
    color === '#57d99f'
      ? 'var(--daw-accent)'
      : color === '#9be28f'
      ? 'var(--daw-accent-2)'
      : color;

  // SVG Arc calculation for 270 deg
  const radius = (size - 6) / 2;
  const center = size / 2;
  const circumference = 2 * Math.PI * radius;
  const arcLength = circumference * 0.75;
  const strokeDashoffset = arcLength - norm * arcLength;

  return (
    <div
      ref={containerRef}
      data-knob-container="true"
      className="flex flex-col items-center select-none group relative cursor-ns-resize"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      title={`${label}: ${displayString} (Drag up/down or Scroll wheel to adjust • Shift for 0.1x fine-tune • Double-click to reset${labelEditable ? ' • Double-click label to rename' : ''})`}
    >
      {/* Knob Dial */}
      <div
        ref={knobRef}
        data-testid={testId}
        onMouseDown={handleMouseDown}
        onDoubleClick={handleDoubleClick}
        className="relative flex items-center justify-center"
        style={{ width: `${size}px`, height: `${size}px` }}
      >
        {/* Background Dial Body */}
        <div
          className={`absolute rounded-full border transition-all duration-75 ${
            isDragging
              ? 'border-[var(--daw-accent)] shadow-[0_0_8px_var(--daw-accent-ring)]'
              : 'border-[var(--daw-border-strong)] bg-[var(--daw-surface)] group-hover:border-white/25'
          }`}
          style={{
            width: `${size - 2}px`,
            height: `${size - 2}px`,
            background: 'radial-gradient(circle, var(--daw-surface-elevated) 0%, var(--daw-surface-alt) 100%)',
          }}
        />

        {/* Circular Gauge Arc */}
        <svg
          width={size}
          height={size}
          className="absolute inset-0 -rotate-90 pointer-events-none"
        >
          {/* Track */}
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="transparent"
            stroke="var(--daw-border-strong)"
            strokeWidth="2"
            strokeDasharray={`${arcLength} ${circumference}`}
            strokeDashoffset={-circumference * 0.125}
            strokeLinecap="round"
          />
          {/* Active Arc */}
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="transparent"
            stroke={resolvedColor}
            strokeWidth="2.5"
            strokeDasharray={`${arcLength} ${circumference}`}
            strokeDashoffset={strokeDashoffset - circumference * 0.125}
            strokeLinecap="round"
          />
        </svg>

        {/* Rotary Pointer Needle */}
        <div
          className="absolute w-full h-full flex items-center justify-center pointer-events-none"
          style={{ transform: `rotate(${angle}deg)` }}
        >
          <div
            className="w-0.5 rounded-full"
            style={{
              height: `${size * 0.32}px`,
              backgroundColor: isDragging ? '#ffffff' : resolvedColor,
              marginTop: `-${size * 0.28}px`,
              boxShadow: '0 0 2px rgba(0,0,0,0.8)',
            }}
          />
        </div>

        {/* Center Pivot Dot */}
        <div
          className="w-1.5 h-1.5 rounded-full bg-[var(--daw-border-strong)] pointer-events-none z-10"
        />

        {/* Rotating Live Tooltip */}
        {(isDragging || isHovered) && !isEditingLabel && (
          <div className="absolute -top-6 left-1/2 -translate-x-1/2 bg-[var(--daw-bg)] text-[var(--daw-accent)] border border-[var(--daw-border-strong)] font-mono text-[9px] px-1 py-0.2 rounded shadow-lg pointer-events-none z-50 whitespace-nowrap">
            {displayString}
          </div>
        )}
      </div>

      {/* Under Label & Value */}
      {!hideUnderText && (
        <>
          {isEditingLabel && labelEditable ? (
            <input
              type="text"
              data-testid={testId ? `${testId}-label-input` : undefined}
              autoFocus
              value={labelDraft}
              onChange={(e) => setLabelDraft(e.target.value)}
              onFocus={(e) => e.currentTarget.select()}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => {
                e.stopPropagation();
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitLabelRename();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  setIsEditingLabel(false);
                }
              }}
              onBlur={commitLabelRename}
              className="mt-0.5 w-[56px] px-0.5 py-0 rounded bg-black/70 border border-[var(--daw-accent)] text-[8px] font-mono font-bold uppercase text-white text-center focus:outline-none cursor-text"
            />
          ) : (
            <div className="flex items-center justify-center gap-0.5 max-w-[60px]">
              <span
                data-testid={testId ? `${testId}-label` : undefined}
                onMouseDown={(e) => {
                  if (labelEditable) e.stopPropagation();
                }}
                onDoubleClick={(e) => {
                  if (!labelEditable) return;
                  e.preventDefault();
                  e.stopPropagation();
                  setLabelDraft(label);
                  setIsEditingLabel(true);
                }}
                className={`${compact ? 'text-[7px] mt-0 leading-[8px]' : 'text-[8px] mt-0.5 leading-none'} font-mono font-bold uppercase whitespace-nowrap ${
                  size >= 36 ? 'tracking-tight' : 'tracking-tighter truncate max-w-[48px]'
                } ${labelEditable ? 'cursor-text hover:text-white' : ''} ${labelClassName || 'text-[var(--daw-text-muted)]'}`}
                title={labelEditable ? 'Double-click to rename knob' : undefined}
              >
                {label}
              </span>
              {labelEditable && isHovered && (
                <button
                  type="button"
                  data-testid={testId ? `${testId}-rename-btn` : undefined}
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    setLabelDraft(label);
                    setIsEditingLabel(true);
                  }}
                  className="text-[#7c9286] hover:text-[var(--daw-accent)] p-0 leading-none cursor-pointer shrink-0"
                  title="Rename knob"
                >
                  <Pencil className="w-2 h-2" />
                </button>
              )}
            </div>
          )}
          <span
            data-testid={testId ? `${testId}-value` : undefined}
            onMouseDown={(e) => e.stopPropagation()}
            onDoubleClick={handleDoubleClick}
            className={`${compact ? 'text-[7.5px] mt-0 leading-[8.5px]' : 'text-[8.5px] mt-0.5 leading-none'} font-mono tabular-nums cursor-pointer ${
              valueClassName || 'text-[var(--daw-accent)]'
            }`}
            title="Double-click to reset to default"
          >
            {displayString}
          </span>
        </>
      )}
    </div>
  );
};
