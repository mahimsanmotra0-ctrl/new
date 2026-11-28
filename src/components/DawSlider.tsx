import React, { useCallback, useEffect, useRef, useState } from 'react';

interface DawSliderProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  defaultValue?: number;
  onChange: (next: number) => void;
  label?: string;
  formatValue?: (val: number) => string;
  accentColor?: string;
  trackWidthClass?: string;
  testId?: string;
  ariaLabel?: string;
  title?: string;
  compact?: boolean;
  logarithmic?: boolean;
}

export const DawSlider: React.FC<DawSliderProps> = ({
  value,
  min,
  max,
  step = 1,
  defaultValue,
  onChange,
  label,
  formatValue,
  accentColor = '#57d99f',
  trackWidthClass = 'w-16',
  testId,
  ariaLabel,
  title,
  compact = false,
  logarithmic = false,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const safeMin = min;
  const safeMax = max > min ? max : min + 1;

  const valueToNorm = useCallback(
    (v: number): number => {
      const clamped = Math.max(safeMin, Math.min(safeMax, v));
      if (logarithmic && safeMin > 0) {
        return Math.log(clamped / safeMin) / Math.log(safeMax / safeMin);
      }
      return (clamped - safeMin) / (safeMax - safeMin);
    },
    [safeMin, safeMax, logarithmic]
  );

  const normToValue = useCallback(
    (norm: number): number => {
      const n = Math.max(0, Math.min(1, norm));
      let raw: number;
      if (logarithmic && safeMin > 0) {
        raw = safeMin * Math.pow(safeMax / safeMin, n);
      } else {
        raw = safeMin + n * (safeMax - safeMin);
      }
      if (step > 0 && !logarithmic) {
        raw = Math.round((raw - safeMin) / step) * step + safeMin;
      }
      return Math.max(safeMin, Math.min(safeMax, Number(raw.toFixed(6))));
    },
    [safeMin, safeMax, step, logarithmic]
  );

  const updateFromClientX = useCallback(
    (clientX: number) => {
      if (!trackRef.current) return;
      const rect = trackRef.current.getBoundingClientRect();
      const norm = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      onChange(normToValue(norm));
    },
    [onChange, normToValue]
  );

  useEffect(() => {
    if (!isDragging) return;
    const onMove = (e: MouseEvent) => updateFromClientX(e.clientX);
    const onUp = () => setIsDragging(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [isDragging, updateFromClientX]);

  const normPct = Math.max(0, Math.min(100, valueToNorm(value) * 100));
  const displayStr = formatValue ? formatValue(value) : String(Math.round(value));

  return (
    <div
      className={`flex items-center gap-1.5 select-none ${
        compact ? 'px-1.5 py-0.5 rounded bg-black/30 border border-white/[0.07]' : ''
      }`}
      title={title || `${label || ariaLabel || 'Control'}: ${displayStr} (Drag or double-click to reset)`}
    >
      {label && (
        <span className="text-[8.5px] font-mono font-semibold text-[#8ea197] uppercase tracking-wide whitespace-nowrap">
          {label}
        </span>
      )}
      <div
        ref={trackRef}
        data-testid={testId}
        role="slider"
        aria-label={ariaLabel || label || 'Slider'}
        aria-valuemin={safeMin}
        aria-valuemax={safeMax}
        aria-valuenow={Number(value.toFixed(3))}
        tabIndex={0}
        onMouseDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if ((e.ctrlKey || e.metaKey) && defaultValue !== undefined) {
            onChange(defaultValue);
            return;
          }
          setIsDragging(true);
          updateFromClientX(e.clientX);
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          if (defaultValue !== undefined) onChange(defaultValue);
        }}
        onKeyDown={(e) => {
          const delta = step > 0 ? step : (safeMax - safeMin) / 40;
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
            e.preventDefault();
            onChange(Math.min(safeMax, value + delta));
          } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
            e.preventDefault();
            onChange(Math.max(safeMin, value - delta));
          }
        }}
        className={`relative ${trackWidthClass} h-2 rounded-full bg-[#090d0b] border border-white/[0.1] cursor-ew-resize overflow-hidden flex items-center`}
      >
        <div
          className="h-full rounded-full transition-[width] duration-75"
          style={{
            width: `${Math.max(2, normPct)}%`,
            background: `linear-gradient(90deg, ${accentColor}88 0%, ${accentColor} 100%)`,
          }}
        />
        <div
          className="absolute top-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-white border border-[#08120d] pointer-events-none"
          style={{
            left: `calc(${normPct}% - 4px)`,
            boxShadow: `0 0 6px ${accentColor}`,
          }}
        />
      </div>
      {formatValue && (
        <span
          className="text-[8.5px] font-mono font-bold tabular-nums text-right whitespace-nowrap"
          style={{ color: accentColor }}
        >
          {displayStr}
        </span>
      )}
    </div>
  );
};
