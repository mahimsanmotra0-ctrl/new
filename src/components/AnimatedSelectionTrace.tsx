import React from 'react';

export type SelectionTraceVariant = 'portion' | 'clip' | 'marquee' | 'note';

interface AnimatedSelectionTraceProps {
  color?: string;
  variant?: SelectionTraceVariant;
  radiusPx?: number;
  zIndexClass?: string;
}

/**
 * Unified, smooth circularly-moving perimeter tracing outline rendered around
 * all DAW selections (marquee boxes, grid spans, whole clips, clip portions, and Piano Roll notes).
 */
export const AnimatedSelectionTrace: React.FC<AnimatedSelectionTraceProps> = ({
  color = 'var(--daw-selection)',
  variant = 'portion',
  radiusPx = 2,
  zIndexClass = 'z-30',
}) => {
  const isNote = variant === 'note';
  const strokeWidth = isNote ? 1.25 : 1.5;
  const opacity = variant === 'portion' ? 0.9 : 0.94;
  const dashArray = isNote ? '4 3' : '6 4';
  const inset = isNote ? 0.65 : 0.75;

  return (
    <svg
      data-testid={`animated-selection-trace-${variant}`}
      data-selection-trace="true"
      className={`pointer-events-none absolute inset-0 w-full h-full overflow-visible ${zIndexClass}`}
      style={{
        filter: 'drop-shadow(0 0 4px var(--daw-selection-glow))',
      }}
      aria-hidden="true"
    >
      <rect
        x={inset}
        y={inset}
        width={`calc(100% - ${inset * 2}px)`}
        height={`calc(100% - ${inset * 2}px)`}
        rx={radiusPx}
        ry={radiusPx}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeOpacity={opacity}
        strokeDasharray={dashArray}
        strokeLinecap="round"
        className="daw-dotted-trace"
      />
    </svg>
  );
};
