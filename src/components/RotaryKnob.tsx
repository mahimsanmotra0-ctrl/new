/**
 * AbleMini Pi Audio OS - Ableton Style Precision Rotary Knob
 * Features:
 * - 270° rotary sweep with circular SVG track and mint indicator needle
 * - Click and drag up/down for precise value control (Shift key for ultra-fine precision)
 * - Live formatted value tooltip on rotating/hover (no sliding bars)
 * - Double-click to reset to default
 */

import React, { useRef, useState, useEffect } from 'react';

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
  onChange,
}) => {
  const knobRef = useRef<HTMLDivElement | null>(null);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [dragStartY, setDragStartY] = useState<number>(0);
  const [startVal, setStartVal] = useState<number>(value);
  const [isHovered, setIsHovered] = useState<boolean>(false);
  const lastClientYRef = useRef<number>(0);
  const liveValueRef = useRef<number>(value);

  useEffect(() => {
    if (!isDragging) {
      liveValueRef.current = value;
    }
  }, [value, isDragging]);

  // Normalize 0 to 1
  const norm = Math.max(0, Math.min(1, (value - min) / (max - min)));

  // 270 degree rotation: -135deg (min) to +135deg (max)
  const angle = -135 + norm * 270;

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
    setDragStartY(e.clientY);
    lastClientYRef.current = e.clientY;
    liveValueRef.current = value;
    setStartVal(value);
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    onChange(defaultValue);
  };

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

      let nextVal = unquantized;
      // Quantize to step
      if (step) {
        nextVal = Math.round(nextVal / step) * step;
      }
      nextVal = Math.max(min, Math.min(max, nextVal));
      onChange(Number(nextVal.toFixed(3)));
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
  }, [isDragging, dragStartY, startVal, min, max, step, onChange]);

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
      className="flex flex-col items-center select-none group relative cursor-ns-resize"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      title={`${label}: ${displayString} (Drag up/down, Shift for 0.1x fine-tune, Double-click to reset)`}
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
        {(isDragging || isHovered) && (
          <div className="absolute -top-6 left-1/2 -translate-x-1/2 bg-[var(--daw-bg)] text-[var(--daw-accent)] border border-[var(--daw-border-strong)] font-mono text-[9px] px-1 py-0.2 rounded shadow-lg pointer-events-none z-50 whitespace-nowrap">
            {displayString}
          </div>
        )}
      </div>

      {/* Under Label & Value */}
      {!hideUnderText && (
        <>
          <span
            className={`${compact ? 'text-[7px] mt-0 leading-[8px]' : 'text-[8px] mt-0.5 leading-none'} font-mono font-bold uppercase whitespace-nowrap ${
              size >= 36 ? 'tracking-tight' : 'tracking-tighter truncate max-w-[42px]'
            } ${labelClassName || 'text-[var(--daw-text-muted)]'}`}
          >
            {label}
          </span>
          <span
            className={`${compact ? 'text-[7.5px] mt-0 leading-[8.5px]' : 'text-[8.5px] mt-0.5 leading-none'} font-mono tabular-nums ${
              valueClassName || 'text-[var(--daw-accent)]'
            }`}
          >
            {displayString}
          </span>
        </>
      )}
    </div>
  );
};
