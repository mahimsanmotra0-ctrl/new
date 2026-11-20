import React from 'react';

interface AnimatedSelectionTraceProps {
  color?: string;
  variant?: 'portion';
  radiusPx?: number;
  zIndexClass?: string;
}

/**
 * Negligible, non-distracting circularly-moving dotted glowing outline
 * rendered ONLY around selected partial clip portions (never whole tracks or whole clips).
 */
export const AnimatedSelectionTrace: React.FC<AnimatedSelectionTraceProps> = ({
  color = 'var(--daw-accent)',
  variant = 'portion',
  radiusPx = 2,
  zIndexClass = 'z-30',
}) => {
  const opacity = 0.62;
  const strokeWidth = 1.45;
  const dashArray = '2 5';

  return (
    <svg
      data-testid={`animated-selection-trace-${variant}`}
      data-selection-trace="true"
      className={`pointer-events-none absolute inset-0 w-full h-full overflow-visible ${zIndexClass}`}
      aria-hidden="true"
    >
      <rect
        x={0.75}
        y={0.75}
        width="calc(100% - 1.5px)"
        height="calc(100% - 1.5px)"
        rx={radiusPx}
        ry={radiusPx}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeOpacity={opacity}
        strokeDasharray={dashArray}
        className="daw-dotted-trace"
        style={{
          filter: `drop-shadow(0 0 2px ${color})`,
        }}
      />
    </svg>
  );
};
