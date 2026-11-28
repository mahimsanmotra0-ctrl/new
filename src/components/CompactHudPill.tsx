import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CompactHudPayload, subscribeCompactHud } from '../utils/workspaceManager';

export const CompactHudPill: React.FC = () => {
  const [payload, setPayload] = useState<CompactHudPayload | null>(null);

  useEffect(() => {
    return subscribeCompactHud(setPayload);
  }, []);

  if (!payload || typeof document === 'undefined') return null;

  const hasCoords = typeof payload.x === 'number' && typeof payload.y === 'number';
  const clampedLeft = hasCoords
    ? Math.max(88, Math.min(window.innerWidth - 110, payload.x!))
    : undefined;
  const clampedTop = hasCoords
    ? Math.max(54, Math.min(window.innerHeight - 60, payload.y! - 34))
    : undefined;

  return createPortal(
    <div
      data-testid="compact-hover-hud-pill"
      role="status"
      aria-live="polite"
      className="fixed z-[160] pointer-events-none select-none flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-white/[0.14] shadow-xl backdrop-blur-md text-[10.5px] font-mono tabular-nums transition-opacity duration-75"
      style={{
        backgroundColor: 'color-mix(in srgb, var(--daw-surface-elevated) 86%, rgba(8,12,10,0.92))',
        left: hasCoords ? `${clampedLeft}px` : '50%',
        top: hasCoords ? `${clampedTop}px` : '52px',
        transform: 'translateX(-50%)',
        boxShadow: '0 8px 24px rgba(0, 0, 0, 0.45)',
      }}
    >
      <span
        className="w-1.5 h-1.5 rounded-full shrink-0"
        style={{ backgroundColor: payload.accent || 'var(--daw-accent)' }}
      />
      <span className="text-[var(--daw-text-muted)] uppercase tracking-wider text-[9px] font-semibold">
        {payload.label}
      </span>
      <span className="text-[var(--daw-accent)] font-bold">{payload.value}</span>
    </div>,
    document.body
  );
};
