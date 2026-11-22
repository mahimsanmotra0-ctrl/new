import React, { useEffect, useRef } from 'react';

const GLOW_RADIUS_PX = 170;

function isCursorGlowExcludedTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;

  // Never show cursor glow inside the Piano Roll deck
  if (target.closest('[data-testid="piano-roll-deck"]')) {
    return true;
  }

  // Always allow cursor glow on sticky Track Controls even though they sit inside the timeline scroll container
  if (target.closest('[data-timeline-cursor-allow="true"]')) {
    return false;
  }

  // Exclude the Arrangement Timeline main workspace (grid, lanes, ruler, empty timeline drop zone)
  if (target.closest('[data-timeline-surface="true"], [data-timeline-cursor-quiet="true"]')) {
    return true;
  }

  return false;
}

export const SpecularCursorGlow: React.FC = () => {
  const glowRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    if (window.matchMedia?.('(pointer: coarse)').matches) return;

    let rafId: number | null = null;
    let targetX = -999;
    let targetY = -999;
    let currentX = -999;
    let currentY = -999;
    let isVisible = false;

    const applyVisibility = (visible: boolean) => {
      if (isVisible === visible) return;
      isVisible = visible;
      if (glowRef.current) {
        glowRef.current.style.opacity = visible ? '1' : '0';
      }
    };

    const tick = () => {
      rafId = null;
      const el = glowRef.current;
      if (!el) return;

      const dx = targetX - currentX;
      const dy = targetY - currentY;
      currentX += dx * 0.24;
      currentY += dy * 0.24;

      el.style.transform = `translate3d(${currentX - GLOW_RADIUS_PX}px, ${currentY - GLOW_RADIUS_PX}px, 0)`;

      if (Math.abs(dx) > 0.35 || Math.abs(dy) > 0.35) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const scheduleTick = () => {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') {
        applyVisibility(false);
        return;
      }

      const excluded = isCursorGlowExcludedTarget(e.target);
      if (excluded) {
        applyVisibility(false);
        return;
      }

      const firstReveal = currentX < -500;
      targetX = e.clientX;
      targetY = e.clientY;
      if (firstReveal) {
        currentX = targetX;
        currentY = targetY;
      }

      applyVisibility(true);
      scheduleTick();
    };

    const handlePointerLeave = () => applyVisibility(false);

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.addEventListener('mouseleave', handlePointerLeave);
    window.addEventListener('blur', handlePointerLeave);

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('mouseleave', handlePointerLeave);
      window.removeEventListener('blur', handlePointerLeave);
    };
  }, []);

  return (
    <div
      data-testid="specular-cursor-glow-layer"
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-[120] overflow-hidden"
    >
      <div
        ref={glowRef}
        data-testid="specular-cursor-glow"
        className="absolute top-0 left-0 rounded-full opacity-0 transition-opacity duration-200 ease-out will-change-transform"
        style={{
          width: `${GLOW_RADIUS_PX * 2}px`,
          height: `${GLOW_RADIUS_PX * 2}px`,
          background:
            'radial-gradient(circle at center, color-mix(in srgb, color-mix(in srgb, var(--daw-accent) 28%, white 72%) 10%, transparent) 0%, color-mix(in srgb, color-mix(in srgb, var(--daw-accent) 24%, white 76%) 4%, transparent) 38%, transparent 72%)',
        }}
      />
    </div>
  );
};
