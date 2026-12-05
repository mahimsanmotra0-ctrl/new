import React, { useCallback, useEffect, useRef, useState } from 'react';

interface AbleEqRotaryKnobProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  defaultValue: number;
  size?: number;
  accentColor?: string;
  bipolar?: boolean;
  fineStep?: number;
  disabled?: boolean;
  formatValue?: (val: number) => string;
  onChange: (nextVal: number) => void;
  onAltWheel?: (deltaSteps: number, shiftKey: boolean) => void;
  testId?: string;
}

/**
 * Strict AbleEQ Pro Rotary Knob Physics:
 * - Drag only (Shift+Drag = ultra-fine precision, e.g. 0.01 dB / 0.1 Hz)
 * - Hover + mouse-wheel scroll (Alt+Wheel triggers optional Q bandwidth callback)
 * - Double-click dial resets to defaultValue
 * - Double-click readout opens direct numeric entry
 */
export const AbleEqRotaryKnob: React.FC<AbleEqRotaryKnobProps> = ({
  label,
  value,
  min,
  max,
  step = 0.1,
  defaultValue,
  size = 34,
  accentColor = '#57d99f',
  bipolar = false,
  fineStep,
  disabled = false,
  formatValue,
  onChange,
  onAltWheel,
  testId,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const lastYRef = useRef(0);
  const liveValRef = useRef(value);
  const onChangeRef = useRef(onChange);
  const onAltWheelRef = useRef(onAltWheel);

  onChangeRef.current = onChange;
  onAltWheelRef.current = onAltWheel;

  useEffect(() => {
    if (!dragging) {
      liveValRef.current = value;
    }
  }, [value, dragging]);

  const clampAndRound = useCallback(
    (raw: number, isFine: boolean) => {
      const clamped = Math.max(min, Math.min(max, raw));
      const inc = isFine ? fineStep ?? Math.min(step, (max - min) * 0.001) : step;
      if (inc <= 0) return clamped;
      const quantized = Math.round(clamped / inc) * inc;
      return Math.max(min, Math.min(max, Number(quantized.toFixed(4))));
    },
    [min, max, step, fineStep]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    lastYRef.current = e.clientY;
    liveValRef.current = value;
    setDragging(true);
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // ignore synthetic pointers
    }
  };

  useEffect(() => {
    if (!dragging) return;
    const handleMove = (e: PointerEvent) => {
      const dy = lastYRef.current - e.clientY;
      lastYRef.current = e.clientY;
      if (Math.abs(dy) < 0.01) return;
      const span = Math.max(1e-6, max - min);
      const sensitivity = e.shiftKey ? 0.0007 : 0.0045;
      const next = clampAndRound(liveValRef.current + dy * span * sensitivity, e.shiftKey);
      liveValRef.current = next;
      onChangeRef.current(next);
    };
    const handleUp = () => {
      setDragging(false);
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [dragging, min, max, clampAndRound]);

  // Hover-only wheel listener (supports Alt+Wheel for Q bandwidth)
  useEffect(() => {
    const el = containerRef.current;
    if (!el || disabled) return;
    const onWheel = (e: WheelEvent) => {
      if (editing) return;
      if (Math.abs(e.deltaY) < 0.01) return;
      e.preventDefault();
      e.stopPropagation();
      const dir = e.deltaY < 0 ? 1 : -1;
      if (e.altKey && onAltWheelRef.current) {
        onAltWheelRef.current(dir, e.shiftKey);
        return;
      }
      const span = Math.max(1e-6, max - min);
      const scale = e.shiftKey ? 0.0025 : 0.022;
      const next = clampAndRound(liveValRef.current + dir * span * scale, e.shiftKey);
      liveValRef.current = next;
      onChangeRef.current(next);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [disabled, editing, min, max, clampAndRound]);

  const span = Math.max(1e-6, max - min);
  const norm = Math.max(0, Math.min(1, (value - min) / span));
  const startDeg = -135;
  const endDeg = 135;
  const curDeg = startDeg + norm * (endDeg - startDeg);
  const centerDeg = bipolar ? 0 : startDeg;

  const r = size * 0.39;
  const cx = size / 2;
  const cy = size / 2;

  const degToRad = (d: number) => ((d - 90) * Math.PI) / 180;
  const arcPath = (d0: number, d1: number) => {
    const a0 = degToRad(d0);
    const a1 = degToRad(d1);
    const x0 = cx + r * Math.cos(a0);
    const y0 = cy + r * Math.sin(a0);
    const x1 = cx + r * Math.cos(a1);
    const y1 = cy + r * Math.sin(a1);
    const large = Math.abs(d1 - d0) > 180 ? 1 : 0;
    const sweep = d1 >= d0 ? 1 : 0;
    return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r.toFixed(2)} ${r.toFixed(2)} 0 ${large} ${sweep} ${x1.toFixed(2)} ${y1.toFixed(2)}`;
  };

  const needleRad = degToRad(curDeg);
  const nx1 = cx + r * 0.25 * Math.cos(needleRad);
  const ny1 = cy + r * 0.25 * Math.sin(needleRad);
  const nx2 = cx + r * 0.85 * Math.cos(needleRad);
  const ny2 = cy + r * 0.85 * Math.sin(needleRad);

  const formatted = formatValue ? formatValue(value) : value.toFixed(2);

  return (
    <div
      ref={containerRef}
      data-testid={testId}
      className={`flex flex-col items-center select-none gap-0.5 ${
        disabled ? 'opacity-40 pointer-events-none' : ''
      }`}
    >
      <div
        onPointerDown={handlePointerDown}
        onDoubleClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          const reset = clampAndRound(defaultValue, false);
          liveValRef.current = reset;
          onChange(reset);
        }}
        title={`${label}: Drag (Shift+Drag fine) • Scroll (Alt+Scroll Q) • Double-click reset`}
        className="relative cursor-ns-resize flex items-center justify-center rounded-full"
        style={{ width: size, height: size }}
      >
        <svg width={size} height={size} className="overflow-visible">
          <circle
            cx={cx}
            cy={cy}
            r={r * 0.72}
            fill="rgba(16, 20, 18, 0.88)"
            stroke="rgba(255, 255, 255, 0.08)"
            strokeWidth="1"
          />
          <path
            d={arcPath(startDeg, endDeg)}
            fill="none"
            stroke="rgba(255, 255, 255, 0.1)"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          {Math.abs(curDeg - centerDeg) > 0.5 && (
            <path
              d={arcPath(centerDeg, curDeg)}
              fill="none"
              stroke={accentColor}
              strokeWidth="2.6"
              strokeLinecap="round"
            />
          )}
          <line
            x1={nx1}
            y1={ny1}
            x2={nx2}
            y2={ny2}
            stroke={accentColor}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      </div>

      <div className="text-[8.5px] font-mono uppercase tracking-wider text-[#8e9e95] leading-none">
        {label}
      </div>

      {editing ? (
        <input
          type="text"
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => {
            const parsed = parseFloat(draft);
            if (Number.isFinite(parsed)) {
              const clamped = clampAndRound(parsed, true);
              liveValRef.current = clamped;
              onChange(clamped);
            }
            setEditing(false);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            if (e.key === 'Escape') setEditing(false);
          }}
          className="w-14 text-center text-[9px] font-mono bg-black/70 border border-white/15 rounded px-1 py-0.2 text-[#e6ece9] focus:outline-none"
        />
      ) : (
        <button
          type="button"
          onDoubleClick={() => {
            setDraft(String(Number(value.toFixed(2))));
            setEditing(true);
          }}
          className="text-[9px] font-mono tabular-nums text-[#dce5df] hover:text-white leading-none cursor-text"
          title="Double-click to type exact value"
        >
          {formatted}
        </button>
      )}
    </div>
  );
};
