import React, { useCallback, useEffect, useId, useRef, useState } from 'react';

export type AbleCompKnobVariant = 'fluted' | 'machined' | 'mix';

interface AbleCompRotaryKnobProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  defaultValue: number;
  size?: number;
  accentColor?: string;
  glowColor?: string;
  variant?: AbleCompKnobVariant;
  bipolar?: boolean;
  logarithmic?: boolean;
  disabled?: boolean;
  compact?: boolean;
  badgeLabel?: string;
  badgeActive?: boolean;
  onToggleBadge?: () => void;
  formatValue?: (val: number) => string;
  onChange: (nextVal: number) => void;
  testId?: string;
}

/**
 * Boutique Hardware-Inspired Tactile Rotary Knob:
 * - 13 radial perimeter scale ticks + luminous theme-matched halo arc
 * - Fluted dark skirt / machined titanium / warm walnut core Mix cap
 * - Responds ONLY to click-drag (Shift+Drag for 0.01 micro-precision) or hover+wheel
 * - Double-click knob smoothly animates back to defaultValue
 * - Double-click numeric pill edits exact value directly
 */
export const AbleCompRotaryKnob: React.FC<AbleCompRotaryKnobProps> = ({
  label,
  value,
  min,
  max,
  step = 0.1,
  defaultValue,
  size = 44,
  accentColor = 'var(--daw-accent, #57d99f)',
  glowColor = 'var(--daw-accent-ring, rgba(87, 217, 159, 0.35))',
  variant = 'fluted',
  bipolar = false,
  logarithmic = false,
  disabled = false,
  compact = false,
  badgeLabel,
  badgeActive = false,
  onToggleBadge,
  formatValue,
  onChange,
  testId,
}) => {
  const uid = useId().replace(/:/g, '');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const lastYRef = useRef(0);
  const liveValRef = useRef(value);
  const animRafRef = useRef<number | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!dragging && animRafRef.current === null) {
      liveValRef.current = value;
    }
  }, [value, dragging]);

  useEffect(() => {
    return () => {
      if (animRafRef.current !== null) {
        cancelAnimationFrame(animRafRef.current);
      }
    };
  }, []);

  const toNorm = useCallback(
    (v: number): number => {
      const clamped = Math.max(min, Math.min(max, v));
      if (logarithmic && min > 0 && max > min) {
        return Math.log(clamped / min) / Math.log(max / min);
      }
      return (clamped - min) / Math.max(1e-6, max - min);
    },
    [min, max, logarithmic]
  );

  const fromNorm = useCallback(
    (n: number, fine: boolean): number => {
      const nc = Math.max(0, Math.min(1, n));
      let raw: number;
      if (logarithmic && min > 0 && max > min) {
        raw = min * Math.pow(max / min, nc);
      } else {
        raw = min + nc * (max - min);
      }
      const inc = fine ? 0.01 : step;
      if (inc > 0) {
        raw = Math.round(raw / inc) * inc;
      }
      return Math.max(min, Math.min(max, Number(raw.toFixed(2))));
    },
    [min, max, step, logarithmic]
  );

  const clampValue = useCallback(
    (raw: number, fine: boolean): number => {
      const inc = fine ? 0.01 : step;
      const q = inc > 0 ? Math.round(raw / inc) * inc : raw;
      return Math.max(min, Math.min(max, Number(q.toFixed(2))));
    },
    [min, max, step]
  );

  const cancelResetAnim = () => {
    if (animRafRef.current !== null) {
      cancelAnimationFrame(animRafRef.current);
      animRafRef.current = null;
    }
  };

  const animateToDefault = useCallback(() => {
    cancelResetAnim();
    const startVal = liveValRef.current;
    const targetVal = clampValue(defaultValue, false);
    if (Math.abs(startVal - targetVal) < 1e-4) {
      onChangeRef.current(targetVal);
      return;
    }
    const startTime = performance.now();
    const durationMs = 175;
    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      const next =
        t >= 1
          ? targetVal
          : clampValue(startVal + (targetVal - startVal) * eased, true);
      liveValRef.current = next;
      onChangeRef.current(next);
      if (t < 1) {
        animRafRef.current = requestAnimationFrame(tick);
      } else {
        animRafRef.current = null;
      }
    };
    animRafRef.current = requestAnimationFrame(tick);
  }, [defaultValue, clampValue]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    cancelResetAnim();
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
      if (e.shiftKey && !logarithmic) {
        const microDelta = dy * 0.05 * Math.max(0.01, (max - min) * 0.005);
        const next = clampValue(liveValRef.current + microDelta, true);
        liveValRef.current = next;
        onChangeRef.current(next);
        return;
      }
      const sensitivity = e.shiftKey ? 0.0008 : 0.0046;
      const curNorm = toNorm(liveValRef.current);
      const next = fromNorm(curNorm + dy * sensitivity, e.shiftKey);
      liveValRef.current = next;
      onChangeRef.current(next);
    };
    const handleUp = () => setDragging(false);
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [dragging, min, max, logarithmic, toNorm, fromNorm, clampValue]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || disabled) return;
    const onWheel = (e: WheelEvent) => {
      if (editing) return;
      if (Math.abs(e.deltaY) < 0.01) return;
      e.preventDefault();
      e.stopPropagation();
      cancelResetAnim();
      const dir = e.deltaY < 0 ? 1 : -1;
      const curNorm = toNorm(liveValRef.current);
      const deltaNorm = dir * (e.shiftKey ? 0.003 : 0.022);
      const next = fromNorm(curNorm + deltaNorm, e.shiftKey);
      liveValRef.current = next;
      onChangeRef.current(next);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [disabled, editing, toNorm, fromNorm]);

  const norm = toNorm(value);
  const startDeg = -135;
  const endDeg = 135;
  const curDeg = startDeg + norm * (endDeg - startDeg);
  const centerDeg = bipolar ? 0 : startDeg;

  const cx = size / 2;
  const cy = size / 2;
  const arcR = size * 0.455;
  const tickInnerR = size * 0.415;
  const tickOuterR = size * 0.485;
  const outerBezelR = size * 0.37;
  const innerCapR = size * 0.285;

  const degToRad = (d: number) => ((d - 90) * Math.PI) / 180;
  const arcPath = (d0: number, d1: number, radius: number) => {
    const a0 = degToRad(d0);
    const a1 = degToRad(d1);
    const x0 = cx + radius * Math.cos(a0);
    const y0 = cy + radius * Math.sin(a0);
    const x1 = cx + radius * Math.cos(a1);
    const y1 = cy + radius * Math.sin(a1);
    const large = Math.abs(d1 - d0) > 180 ? 1 : 0;
    const sweep = d1 >= d0 ? 1 : 0;
    return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${radius.toFixed(2)} ${radius.toFixed(2)} 0 ${large} ${sweep} ${x1.toFixed(2)} ${y1.toFixed(2)}`;
  };

  // 17 crisp perimeter scale ticks matching Pulsar & Forest Steel hardware
  const tickCount = 17;
  const ticks = Array.from({ length: tickCount }, (_, i) => {
    const frac = i / (tickCount - 1);
    const deg = startDeg + frac * (endDeg - startDeg);
    const rad = degToRad(deg);
    const isLit = bipolar
      ? (deg >= 0 && deg <= curDeg) || (deg <= 0 && deg >= curDeg)
      : deg <= curDeg + 1;
    const isMajor = i === 0 || i === 4 || i === 8 || i === 12 || i === 16;
    return {
      x1: cx + (tickInnerR + (isMajor ? -1.1 : 0.4)) * Math.cos(rad),
      y1: cy + (tickInnerR + (isMajor ? -1.1 : 0.4)) * Math.sin(rad),
      x2: cx + (tickOuterR + (isMajor ? 1.1 : 0)) * Math.cos(rad),
      y2: cy + (tickOuterR + (isMajor ? 1.1 : 0)) * Math.sin(rad),
      isLit,
      isMajor,
    };
  });

  // 12 subtle machined skirt flutes rotating smoothly with curDeg
  const fluteCount = 12;
  const flutes = Array.from({ length: fluteCount }, (_, i) => {
    const deg = curDeg + (i * 360) / fluteCount;
    const rad = degToRad(deg);
    return {
      x1: cx + outerBezelR * 0.79 * Math.cos(rad),
      y1: cy + outerBezelR * 0.79 * Math.sin(rad),
      x2: cx + outerBezelR * 0.96 * Math.cos(rad),
      y2: cy + outerBezelR * 0.96 * Math.sin(rad),
    };
  });

  const needleRad = degToRad(curDeg);
  const nx1 = cx + innerCapR * 0.14 * Math.cos(needleRad);
  const ny1 = cy + innerCapR * 0.14 * Math.sin(needleRad);
  const nx2 = cx + outerBezelR * 0.92 * Math.cos(needleRad);
  const ny2 = cy + outerBezelR * 0.92 * Math.sin(needleRad);
  const nTipX = cx + innerCapR * 0.74 * Math.cos(needleRad);
  const nTipY = cy + innerCapR * 0.74 * Math.sin(needleRad);

  const formatted = formatValue ? formatValue(value) : value.toFixed(1);

  return (
    <div
      ref={containerRef}
      data-testid={testId}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={`flex flex-col items-center select-none ${compact ? 'gap-0.5' : 'gap-1'} ${
        disabled ? 'opacity-40 pointer-events-none' : ''
      }`}
    >
      <div className="flex items-center gap-1 max-w-full">
        <span
          className={`${
            compact ? 'text-[7.5px]' : 'text-[8.5px]'
          } font-semibold tracking-[0.08em] uppercase text-[var(--daw-text-muted)] leading-none whitespace-nowrap`}
        >
          {label}
        </span>
        {badgeLabel && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleBadge?.();
            }}
            className={`px-1 py-[0.5px] rounded-[2px] text-[7px] font-mono font-bold transition-colors cursor-pointer leading-tight ${
              badgeActive
                ? 'text-[var(--daw-accent)] bg-[var(--daw-accent-soft)]'
                : 'text-[var(--daw-text-subtle)] hover:text-[var(--daw-text)] bg-white/[0.04]'
            }`}
            title={`Toggle ${badgeLabel}`}
          >
            {badgeLabel}
          </button>
        )}
      </div>

      <div
        onPointerDown={handlePointerDown}
        onDoubleClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          animateToDefault();
        }}
        title={`${label}: Click-drag (Shift+Drag 0.01 precision) · Hover+Scroll · Double-click to reset`}
        className="relative cursor-ns-resize flex items-center justify-center rounded-full"
        style={{
          width: size,
          height: size,
          filter: dragging || hovered ? `drop-shadow(0 0 7px ${glowColor})` : undefined,
          transition: 'filter 150ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      >
        <svg width={size} height={size} className="overflow-visible">
          <defs>
            {/* Outer brushed / anodized chamfer bezel */}
            <linearGradient id={`bezel-${uid}`} x1="15%" y1="0%" x2="85%" y2="100%">
              <stop
                offset="0%"
                stopColor={
                  variant === 'machined'
                    ? '#8d99a6'
                    : variant === 'mix'
                    ? '#7a838c'
                    : '#3d454d'
                }
              />
              <stop
                offset="48%"
                stopColor={
                  variant === 'machined'
                    ? '#434c56'
                    : variant === 'mix'
                    ? '#343a40'
                    : '#1a1e23'
                }
              />
              <stop offset="100%" stopColor="#090b0d" />
            </linearGradient>

            {/* Inner tactile cap (Walnut wood, brushed satin steel, or matte obsidian) */}
            <radialGradient id={`cap-${uid}`} cx="35%" cy="28%" r="74%">
              {variant === 'mix' ? (
                <>
                  <stop offset="0%" stopColor="#a06d44" />
                  <stop offset="52%" stopColor="#653f24" />
                  <stop offset="100%" stopColor="#2e1b0d" />
                </>
              ) : variant === 'machined' ? (
                <>
                  <stop offset="0%" stopColor="#e2e8ec" />
                  <stop offset="54%" stopColor="#94a0ab" />
                  <stop offset="100%" stopColor="#464f59" />
                </>
              ) : (
                <>
                  <stop offset="0%" stopColor="#3c434b" />
                  <stop offset="55%" stopColor="#1d2227" />
                  <stop offset="100%" stopColor="#0c0f12" />
                </>
              )}
            </radialGradient>

            {/* Specular rim reflection */}
            <linearGradient id={`rim-${uid}`} x1="18%" y1="6%" x2="82%" y2="94%">
              <stop offset="0%" stopColor="rgba(255,255,255,0.48)" />
              <stop offset="42%" stopColor="rgba(255,255,255,0.08)" />
              <stop offset="100%" stopColor="rgba(0,0,0,0.58)" />
            </linearGradient>
          </defs>

          {/* Scale Ticks */}
          {ticks.map((tk, i) => (
            <line
              key={i}
              x1={tk.x1}
              y1={tk.y1}
              x2={tk.x2}
              y2={tk.y2}
              stroke={tk.isLit ? accentColor : 'rgba(175, 190, 182, 0.24)'}
              strokeWidth={tk.isMajor ? 1.25 : 0.85}
              strokeLinecap="round"
              opacity={tk.isLit ? 0.95 : 0.65}
            />
          ))}

          {/* Recessed Track Arc */}
          <path
            d={arcPath(startDeg, endDeg, arcR)}
            fill="none"
            stroke="rgba(255, 255, 255, 0.08)"
            strokeWidth={compact ? 1.6 : 2}
            strokeLinecap="round"
          />

          {/* Smooth Luminous Halo Arc */}
          {Math.abs(curDeg - centerDeg) > 0.6 && (
            <path
              d={arcPath(centerDeg, curDeg, arcR)}
              fill="none"
              stroke={accentColor}
              strokeWidth={compact ? 1.9 : 2.3}
              strokeLinecap="round"
              style={{
                filter: `drop-shadow(0 0 3px ${glowColor})`,
              }}
            />
          )}

          {/* Grounded Contact Shadow */}
          <circle cx={cx} cy={cy + 1.8} r={outerBezelR * 1.02} fill="rgba(0,0,0,0.58)" />

          {/* Machined / Fluted Skirt */}
          <circle
            cx={cx}
            cy={cy}
            r={outerBezelR}
            fill={`url(#bezel-${uid})`}
            stroke={`url(#rim-${uid})`}
            strokeWidth="0.95"
          />

          {/* Subtle Rotating Knurled Flutes */}
          {flutes.map((fl, idx) => (
            <line
              key={idx}
              x1={fl.x1}
              y1={fl.y1}
              x2={fl.x2}
              y2={fl.y2}
              stroke="rgba(0, 0, 0, 0.42)"
              strokeWidth={size >= 44 ? 1.4 : 1.05}
              strokeLinecap="round"
            />
          ))}

          {/* Brushed Center Cap */}
          <circle
            cx={cx}
            cy={cy}
            r={innerCapR}
            fill={`url(#cap-${uid})`}
            stroke="rgba(255, 255, 255, 0.16)"
            strokeWidth="0.7"
          />

          {/* Pointer Line & Luminous Tip */}
          <line
            x1={nx1}
            y1={ny1}
            x2={nx2}
            y2={ny2}
            stroke={variant === 'machined' ? '#10151a' : '#f1f5f9'}
            strokeWidth={size >= 44 ? 2.0 : 1.65}
            strokeLinecap="round"
          />
          <circle cx={nTipX} cy={nTipY} r={size >= 44 ? 1.25 : 0.95} fill={accentColor} />
        </svg>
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
              const clamped = clampValue(parsed, true);
              liveValRef.current = clamped;
              onChange(clamped);
            }
            setEditing(false);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            if (e.key === 'Escape') setEditing(false);
          }}
          className="w-12 text-center text-[9px] font-mono tabular-nums bg-black/80 border border-[var(--daw-accent)] rounded px-1 py-0 text-[var(--daw-text)] focus:outline-none"
        />
      ) : (
        <button
          type="button"
          onDoubleClick={() => {
            setDraft(String(Number(value.toFixed(2))));
            setEditing(true);
          }}
          className={`${
            compact ? 'text-[8.5px]' : 'text-[9.5px]'
          } font-mono tabular-nums leading-none cursor-text transition-colors ${
            dragging || hovered ? 'text-[var(--daw-text)]' : 'text-[var(--daw-text-muted)]'
          }`}
          title="Double-click to type exact value"
        >
          {formatted}
        </button>
      )}
    </div>
  );
};
