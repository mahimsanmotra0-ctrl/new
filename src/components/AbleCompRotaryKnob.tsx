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
  isLight?: boolean;
  scaleEndpoints?: [string, string];
  badgeLabel?: string;
  badgeActive?: boolean;
  onToggleBadge?: () => void;
  formatValue?: (val: number) => string;
  onChange: (nextVal: number) => void;
  testId?: string;
}

/**
 * Hybrid Hardware Rotary Knob (Forest Steel × Pulsar VM-Comp fusion):
 * - 'fluted': Pulsar-inspired deep matte-black sculpted barrel with bold white bar pointer & crisp radial ticks
 * - 'machined': Forest Steel brushed satin aluminum cap with concentric lathe sheen & luminous LED collar arc
 * - 'mix': Brushed steel chamfered bezel with warm dark walnut core
 * - Responds to click-drag (Shift+Drag 0.01 micro-precision) or hover+wheel
 * - Double-click knob smoothly animates back to defaultValue
 * - Double-click numeric readout edits exact value directly
 */
export const AbleCompRotaryKnob: React.FC<AbleCompRotaryKnobProps> = ({
  label,
  value,
  min,
  max,
  step = 0.1,
  defaultValue,
  size = 44,
  accentColor = '#38bdf8',
  glowColor = 'rgba(56, 189, 248, 0.35)',
  variant = 'fluted',
  bipolar = false,
  logarithmic = false,
  disabled = false,
  compact = false,
  isLight = false,
  scaleEndpoints,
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
  const arcR = size * 0.445;
  const tickInnerR = size * 0.415;
  const tickOuterR = size * 0.495;
  const outerBezelR = size * 0.365;
  const innerCapR = size * 0.275;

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

  // 17 crisp calibrated ticks (Pulsar white high-contrast tick ring for fluted, subtle steel LED ticks for machined)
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
      x1: cx + (tickInnerR + (isMajor ? -0.9 : 0.6)) * Math.cos(rad),
      y1: cy + (tickInnerR + (isMajor ? -0.9 : 0.6)) * Math.sin(rad),
      x2: cx + (tickOuterR + (isMajor ? 1.2 : 0.2)) * Math.cos(rad),
      y2: cy + (tickOuterR + (isMajor ? 1.2 : 0.2)) * Math.sin(rad),
      isLit,
      isMajor,
    };
  });

  // 14 crisp rotating knurled ridges on the outer collar
  const fluteCount = variant === 'fluted' ? 10 : 16;
  const flutes = Array.from({ length: fluteCount }, (_, i) => {
    const deg = curDeg + (i * 360) / fluteCount;
    const rad = degToRad(deg);
    return {
      x1: cx + outerBezelR * (variant === 'fluted' ? 0.72 : 0.80) * Math.cos(rad),
      y1: cy + outerBezelR * (variant === 'fluted' ? 0.72 : 0.80) * Math.sin(rad),
      x2: cx + outerBezelR * 0.96 * Math.cos(rad),
      y2: cy + outerBezelR * 0.96 * Math.sin(rad),
    };
  });

  // Bar pointer coordinates (Pulsar bold white bar on fluted; clean machined notch + accent dot on machined/mix)
  const needleRad = degToRad(curDeg);
  const backOffset = variant === 'fluted' ? -outerBezelR * 0.56 : innerCapR * 0.14;
  const nx1 = cx + backOffset * Math.cos(needleRad);
  const ny1 = cy + backOffset * Math.sin(needleRad);
  const nx2 = cx + outerBezelR * (variant === 'fluted' ? 0.91 : 0.94) * Math.cos(needleRad);
  const ny2 = cy + outerBezelR * (variant === 'fluted' ? 0.91 : 0.94) * Math.sin(needleRad);
  const nTipX = cx + outerBezelR * 0.71 * Math.cos(needleRad);
  const nTipY = cy + outerBezelR * 0.71 * Math.sin(needleRad);

  const formatted = formatValue ? formatValue(value) : value.toFixed(1);
  const unlitTickColor = isLight
    ? variant === 'fluted'
      ? 'rgba(30, 41, 59, 0.42)'
      : 'rgba(30, 41, 59, 0.28)'
    : variant === 'fluted'
    ? 'rgba(226, 236, 245, 0.42)'
    : 'rgba(186, 200, 212, 0.26)';

  const labelColorClass = isLight ? 'text-[#283440]' : 'text-[#cbd5e1]';
  const valueIdleClass = isLight ? 'text-[#475569]' : 'text-[#94a3b8]';
  const valueActiveClass = isLight ? 'text-[#0f172a]' : 'text-[#f1f5f9]';

  return (
    <div
      ref={containerRef}
      data-testid={testId}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={`flex flex-col items-center select-none ${compact ? 'gap-[2px]' : 'gap-0.5'} ${
        disabled ? 'opacity-40 pointer-events-none' : ''
      }`}
    >
      <div className="flex items-center gap-1 max-w-full">
        <span
          className={`${
            compact ? 'text-[7px]' : 'text-[8px]'
          } font-bold tracking-[0.09em] uppercase ${labelColorClass} leading-none whitespace-nowrap`}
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
            className={`px-1 py-[0.5px] rounded-[3px] text-[6.5px] font-mono font-bold transition-colors cursor-pointer leading-tight border ${
              badgeActive
                ? 'text-[#0b1117] border-transparent shadow-[0_0_6px_rgba(245,158,11,0.5)]'
                : isLight
                ? 'text-[#475569] border-black/15 bg-white/50 hover:text-[#0f172a]'
                : 'text-[#94a3b8] border-white/10 bg-black/30 hover:text-white'
            }`}
            style={
              badgeActive
                ? {
                    background:
                      badgeLabel === 'ALL'
                        ? 'linear-gradient(180deg, #fbbf24 0%, #f59e0b 100%)'
                        : accentColor,
                  }
                : undefined
            }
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
          filter: dragging ? `drop-shadow(0 0 5px ${glowColor})` : undefined,
          transition: 'filter 140ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      >
        <svg width={size} height={size} className="overflow-visible">
          <defs>
            {/* Outer brushed / anodized chamfer bezel */}
            <linearGradient id={`bezel-${uid}`} x1="15%" y1="0%" x2="85%" y2="100%">
              {variant === 'machined' ? (
                <>
                  <stop offset="0%" stopColor="#d4dce3" />
                  <stop offset="44%" stopColor="#75828e" />
                  <stop offset="100%" stopColor="#262d35" />
                </>
              ) : variant === 'mix' ? (
                <>
                  <stop offset="0%" stopColor="#bcc6cf" />
                  <stop offset="46%" stopColor="#5c6670" />
                  <stop offset="100%" stopColor="#1e242b" />
                </>
              ) : (
                <>
                  <stop offset="0%" stopColor="#4c5560" />
                  <stop offset="45%" stopColor="#1d2228" />
                  <stop offset="100%" stopColor="#090c10" />
                </>
              )}
            </linearGradient>

            {/* Inner tactile cap (Walnut wood, brushed satin silver steel, or Pulsar matte obsidian) */}
            <radialGradient id={`cap-${uid}`} cx="34%" cy="26%" r="76%">
              {variant === 'mix' ? (
                <>
                  <stop offset="0%" stopColor="#b0794d" />
                  <stop offset="50%" stopColor="#6b4225" />
                  <stop offset="100%" stopColor="#2e1a0c" />
                </>
              ) : variant === 'machined' ? (
                <>
                  <stop offset="0%" stopColor="#eef2f6" />
                  <stop offset="50%" stopColor="#a7b2bc" />
                  <stop offset="100%" stopColor="#525d68" />
                </>
              ) : (
                <>
                  <stop offset="0%" stopColor="#353b42" />
                  <stop offset="52%" stopColor="#171b20" />
                  <stop offset="100%" stopColor="#0a0c0f" />
                </>
              )}
            </radialGradient>

            {/* Specular chamfer rim reflection */}
            <linearGradient id={`rim-${uid}`} x1="16%" y1="4%" x2="84%" y2="96%">
              <stop offset="0%" stopColor="rgba(255,255,255,0.58)" />
              <stop offset="42%" stopColor="rgba(255,255,255,0.10)" />
              <stop offset="100%" stopColor="rgba(0,0,0,0.65)" />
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
              stroke={tk.isLit ? accentColor : unlitTickColor}
              strokeWidth={tk.isMajor ? 1.25 : 0.78}
              strokeLinecap="round"
              opacity={tk.isLit ? 0.98 : variant === 'fluted' ? 0.85 : 0.7}
            />
          ))}

          {/* Recessed LED Collar Track */}
          <path
            d={arcPath(startDeg, endDeg, arcR)}
            fill="none"
            stroke={isLight ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255, 255, 255, 0.09)'}
            strokeWidth={variant === 'machined' ? (compact ? 2.1 : 2.5) : compact ? 1.5 : 1.9}
            strokeLinecap="round"
          />

          {/* Crisp Active Luminous Collar Arc */}
          {Math.abs(curDeg - centerDeg) > 0.6 && (
            <path
              d={arcPath(centerDeg, curDeg, arcR)}
              fill="none"
              stroke={accentColor}
              strokeWidth={variant === 'machined' ? (compact ? 2.3 : 2.75) : compact ? 1.8 : 2.2}
              strokeLinecap="round"
            />
          )}

          {/* Grounded Contact Shadow */}
          <circle
            cx={cx}
            cy={cy + (compact ? 1.5 : 2)}
            r={outerBezelR * 1.03}
            fill={isLight ? 'rgba(15,23,42,0.28)' : 'rgba(0,0,0,0.65)'}
          />

          {/* Machined / Fluted Outer Skirt */}
          <circle
            cx={cx}
            cy={cy}
            r={outerBezelR}
            fill={`url(#bezel-${uid})`}
            stroke={`url(#rim-${uid})`}
            strokeWidth="0.9"
          />

          {/* Rotating Knurled Flutes */}
          {flutes.map((fl, idx) => (
            <line
              key={idx}
              x1={fl.x1}
              y1={fl.y1}
              x2={fl.x2}
              y2={fl.y2}
              stroke={variant === 'machined' ? 'rgba(15, 23, 30, 0.36)' : 'rgba(0, 0, 0, 0.55)'}
              strokeWidth={variant === 'fluted' ? (size >= 40 ? 1.6 : 1.15) : size >= 40 ? 0.95 : 0.75}
              strokeLinecap="round"
            />
          ))}

          {/* Tactile Inner Cap */}
          <circle
            cx={cx}
            cy={cy}
            r={innerCapR}
            fill={`url(#cap-${uid})`}
            stroke={variant === 'machined' ? 'rgba(255,255,255,0.42)' : 'rgba(255,255,255,0.14)'}
            strokeWidth="0.65"
          />

          {/* Subtle lathe-turned ring on machined steel knobs */}
          {variant === 'machined' && (
            <circle
              cx={cx}
              cy={cy}
              r={innerCapR * 0.62}
              fill="none"
              stroke="rgba(255,255,255,0.22)"
              strokeWidth="0.55"
            />
          )}

          {/* Pointer Bar (Pulsar thick white bar on fluted / crisp dark notch on machined) */}
          {variant === 'fluted' && (
            <line
              x1={nx1}
              y1={ny1}
              x2={nx2}
              y2={ny2}
              stroke="rgba(0,0,0,0.65)"
              strokeWidth={size >= 40 ? 4.4 : 3.4}
              strokeLinecap="round"
            />
          )}
          <line
            x1={nx1}
            y1={ny1}
            x2={nx2}
            y2={ny2}
            stroke={variant === 'machined' ? '#131920' : '#f8fafc'}
            strokeWidth={variant === 'fluted' ? (size >= 40 ? 2.2 : 1.65) : size >= 40 ? 1.9 : 1.5}
            strokeLinecap="round"
          />
          {/* Accent Tip Dot */}
          {variant !== 'fluted' && (
            <circle cx={nTipX} cy={nTipY} r={size >= 40 ? 1.3 : 1.0} fill={accentColor} />
          )}
        </svg>
      </div>

      {/* Optional Pulsar MIN / MAX or SLOW / FAST endpoint marks */}
      {!compact && scaleEndpoints && (
        <div className="w-full flex items-center justify-between px-0.5 -mt-1 text-[5.5px] font-mono uppercase tracking-wider opacity-60 pointer-events-none">
          <span>{scaleEndpoints[0]}</span>
          <span>{scaleEndpoints[1]}</span>
        </div>
      )}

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
          className="w-12 text-center text-[8.5px] font-mono tabular-nums bg-black/85 border rounded px-1 py-0 text-white focus:outline-none"
          style={{ borderColor: accentColor }}
        />
      ) : (
        <button
          type="button"
          onDoubleClick={() => {
            setDraft(String(Number(value.toFixed(2))));
            setEditing(true);
          }}
          className={`${
            compact ? 'text-[8px]' : 'text-[8.5px]'
          } font-mono tabular-nums leading-none cursor-text transition-colors ${
            dragging || hovered ? valueActiveClass : valueIdleClass
          }`}
          title="Double-click to type exact value"
        >
          {formatted}
        </button>
      )}
    </div>
  );
};
