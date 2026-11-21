import React, { useEffect, useRef } from 'react';

/**
 * 120fps GPU-composited Apple-style specular cursor shine.
 * Illuminates DAW glass chrome subtly under the pointer everywhere EXCEPT over
 * main timeline grid/clip editing areas (`[data-timeline-cursor-quiet="true"]`).
 */
export const SpecularCursorGlow: React.FC = () => {
  const orbRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let rafId: number | null = null;
    let targetX = -400;
    let targetY = -400;
    let visible = false;
    let isQuietZone = false;

    const flush = () => {
      rafId = null;
      const orb = orbRef.current;
      if (!orb) return;
      orb.style.transform = `translate3d(${targetX - 130}px, ${targetY - 130}px, 0)`;
      orb.style.opacity = visible && !isQuietZone ? '1' : '0';
      orb.dataset.active = visible && !isQuietZone ? 'true' : 'false';
    };

    const schedule = () => {
      if (rafId === null) {
        rafId = requestAnimationFrame(flush);
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      targetX = e.clientX;
      targetY = e.clientY;
      visible = true;
      const targetEl = e.target as HTMLElement | null;
      isQuietZone = Boolean(
        targetEl?.closest?.('[data-timeline-cursor-quiet="true"]') &&
          !targetEl?.closest?.('[data-timeline-cursor-allow="true"]')
      );
      schedule();
    };

    const handlePointerLeave = () => {
      visible = false;
      schedule();
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.addEventListener('mouseleave', handlePointerLeave, { passive: true });
    window.addEventListener('blur', handlePointerLeave, { passive: true });

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('mouseleave', handlePointerLeave);
      window.removeEventListener('blur', handlePointerLeave);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-[125] overflow-hidden"
    >
      <div
        ref={orbRef}
        data-testid="specular-cursor-glow"
        data-active="false"
        className="specular-cursor-orb"
      />
    </div>
  );
};
