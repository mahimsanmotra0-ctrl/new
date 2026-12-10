import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { GripHorizontal, Minimize2, X } from 'lucide-react';
import type { BottomDeckTabId } from '../utils/workspaceManager';
import {
  createInitialDragWiggleState,
  decayDragWiggleState,
  formatDragWiggleTransform,
  stepDragWiggleState,
} from '../utils/dragWiggleMath';

export interface FloatingDeckWindowRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function getDefaultFloatingRectForTab(
  tabId: BottomDeckTabId,
  stackOffsetIndex: number = 0
): FloatingDeckWindowRect {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 900;

  let baseW = 880;
  let baseH = 440;

  switch (tabId) {
    case 'equalizer':
      baseW = 980;
      baseH = 540;
      break;
    case 'pitcheditor':
      baseW = 960;
      baseH = 500;
      break;
    case 'piano':
    case 'drumlanes':
      baseW = 920;
      baseH = 470;
      break;
    case 'sequencer':
      baseW = 860;
      baseH = 430;
      break;
    case 'letsplay':
      baseW = 900;
      baseH = 420;
      break;
    case 'fx':
    case 'modulators':
      baseW = 860;
      baseH = 380;
      break;
    case 'simpler':
    case 'drumrack':
    case 'instrument':
      baseW = 880;
      baseH = 430;
      break;
    case 'spectrum':
      baseW = 680;
      baseH = 320;
      break;
  }

  const width = Math.min(Math.max(420, vw - 48), baseW);
  const height = Math.min(Math.max(280, vh - 88), baseH);
  const offset = (stackOffsetIndex % 5) * 26;
  const x = Math.max(24, Math.min(vw - width - 16, Math.round((vw - width) / 2) + offset));
  const y = Math.max(56, Math.min(vh - height - 20, Math.round((vh - height) / 2) - 18 + offset));

  return { x, y, width, height };
}

interface FloatingDeckWindowProps {
  tabId: BottomDeckTabId;
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  accentColor?: string;
  rect: FloatingDeckWindowRect;
  zIndex?: number;
  minWidth?: number;
  minHeight?: number;
  headerActions?: React.ReactNode;
  onFocus?: () => void;
  onChangeRect: (next: FloatingDeckWindowRect) => void;
  onDock: () => void;
  onClose: () => void;
  children: React.ReactNode;
}

type ResizeDirection = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

export const FloatingDeckWindow: React.FC<FloatingDeckWindowProps> = ({
  tabId,
  title,
  subtitle,
  icon,
  accentColor,
  rect,
  zIndex = 88,
  minWidth = 460,
  minHeight = 280,
  headerActions,
  onFocus,
  onChangeRect,
  onDock,
  onClose,
  children,
}) => {
  const [isOverDock, setIsOverDock] = useState(false);
  const isOverDockRef = useRef(false);
  const onDockRef = useRef(onDock);
  onDockRef.current = onDock;

  const [isMovingWindow, setIsMovingWindow] = useState(false);
  const [moveDragTransform, setMoveDragTransform] = useState<string | null>(null);
  const dragWiggleRef = useRef(createInitialDragWiggleState(0, 0, 0));
  const dragWiggleDecayTimerRef = useRef<number | null>(null);

  const dragSessionRef = useRef<{
    kind: 'move' | `resize-${ResizeDirection}`;
    startX: number;
    startY: number;
    startLeft: number;
    startTop: number;
    startWidth: number;
    startHeight: number;
  } | null>(null);

  const setDockDropIndicator = useCallback((active: boolean) => {
    isOverDockRef.current = active;
    setIsOverDock(active);
    if (typeof document !== 'undefined') {
      if (active) {
        document.documentElement.dataset.dockDropActive = 'true';
      } else {
        delete document.documentElement.dataset.dockDropActive;
      }
    }
  }, []);

  const handleMouseMove = useCallback(
    (e: MouseEvent) => {
      const s = dragSessionRef.current;
      if (!s) return;

      const dx = e.clientX - s.startX;
      const dy = e.clientY - s.startY;
      const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
      const vh = typeof window !== 'undefined' ? window.innerHeight : 900;

      if (s.kind === 'move') {
        const nextWiggle = stepDragWiggleState(
          dragWiggleRef.current,
          e.clientX,
          e.clientY,
          typeof performance !== 'undefined' ? performance.now() : Date.now(),
          { maxTiltDeg: 1.9, liftScale: 1.006, activeLiftY: -1 }
        );
        dragWiggleRef.current = nextWiggle;
        setMoveDragTransform(
          formatDragWiggleTransform(nextWiggle.angleDeg, nextWiggle.scale, nextWiggle.liftY)
        );
        if (dragWiggleDecayTimerRef.current !== null) {
          window.clearTimeout(dragWiggleDecayTimerRef.current);
        }
        dragWiggleDecayTimerRef.current = window.setTimeout(() => {
          const decayed = decayDragWiggleState(dragWiggleRef.current);
          dragWiggleRef.current = decayed;
          if (dragSessionRef.current?.kind === 'move') {
            setMoveDragTransform(
              formatDragWiggleTransform(decayed.angleDeg, decayed.scale, decayed.liftY)
            );
          }
        }, 70);

        const maxX = Math.max(8, vw - Math.min(s.startWidth, 200));
        const minX = -Math.max(0, s.startWidth - 200);
        const nextX = Math.max(minX, Math.min(maxX, s.startLeft + dx));
        const nextY = Math.max(4, Math.min(Math.max(48, vh - 44), s.startTop + dy));
        onChangeRect({
          x: Math.round(nextX),
          y: Math.round(nextY),
          width: s.startWidth,
          height: s.startHeight,
        });

        let over = false;
        const dockEl =
          (typeof document !== 'undefined' &&
            (document.querySelector('[data-dock-zone="true"]') ||
              document.querySelector('[data-testid="piano-roll-deck"]'))) as HTMLElement | null;
        if (dockEl) {
          const dr = dockEl.getBoundingClientRect();
          const effectiveTop = dr.height >= 80 ? dr.top : Math.min(dr.top, vh - 110);
          over =
            e.clientX >= dr.left &&
            e.clientX <= dr.right &&
            e.clientY >= effectiveTop - 10;
        } else {
          over = e.clientY >= vh - 110;
        }
        if (over !== isOverDockRef.current) {
          setDockDropIndicator(over);
        }
        return;
      }

      if (s.kind.startsWith('resize-')) {
        const dir = s.kind.replace('resize-', '') as ResizeDirection;
        const clampedMinW = Math.min(minWidth, Math.max(320, vw - 24));
        const clampedMinH = Math.min(minHeight, Math.max(220, vh - 48));
        let nextX = s.startLeft;
        let nextY = s.startTop;
        let nextW = s.startWidth;
        let nextH = s.startHeight;

        if (dir.includes('e')) {
          nextW = Math.max(clampedMinW, Math.min(vw - s.startLeft - 6, s.startWidth + dx));
        }
        if (dir.includes('s')) {
          nextH = Math.max(clampedMinH, Math.min(vh - s.startTop - 6, s.startHeight + dy));
        }
        if (dir.includes('w')) {
          const maxLeft = s.startLeft + s.startWidth - clampedMinW;
          nextX = Math.max(6, Math.min(maxLeft, s.startLeft + dx));
          nextW = s.startLeft + s.startWidth - nextX;
        }
        if (dir.includes('n')) {
          const maxTop = s.startTop + s.startHeight - clampedMinH;
          nextY = Math.max(6, Math.min(maxTop, s.startTop + dy));
          nextH = s.startTop + s.startHeight - nextY;
        }

        onChangeRect({
          x: Math.round(nextX),
          y: Math.round(nextY),
          width: Math.round(nextW),
          height: Math.round(nextH),
        });
      }
    },
    [minHeight, minWidth, onChangeRect, setDockDropIndicator]
  );

  const handleMouseUp = useCallback(() => {
    const wasMoving = dragSessionRef.current?.kind === 'move';
    const shouldDock = wasMoving && isOverDockRef.current;
    dragSessionRef.current = null;
    if (dragWiggleDecayTimerRef.current !== null) {
      window.clearTimeout(dragWiggleDecayTimerRef.current);
      dragWiggleDecayTimerRef.current = null;
    }
    setIsMovingWindow(false);
    setMoveDragTransform(null);
    document.body.style.cursor = '';
    if (isOverDockRef.current) {
      setDockDropIndicator(false);
    }
    if (shouldDock) {
      onDockRef.current();
    }
  }, [setDockDropIndicator]);

  useEffect(() => {
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      if (dragWiggleDecayTimerRef.current !== null) {
        window.clearTimeout(dragWiggleDecayTimerRef.current);
      }
      document.body.style.cursor = '';
      delete document.documentElement.dataset.dockDropActive;
    };
  }, [handleMouseMove, handleMouseUp]);

  const startResize = (dir: ResizeDirection, cursor: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onFocus?.();
    dragSessionRef.current = {
      kind: `resize-${dir}`,
      startX: e.clientX,
      startY: e.clientY,
      startLeft: rect.x,
      startTop: rect.y,
      startWidth: rect.width,
      startHeight: rect.height,
    };
    document.body.style.cursor = cursor;
  };

  const content = (
    <div
      data-testid={tabId === 'sequencer' ? 'sequencer-floating-window' : `floating-deck-window-${tabId}`}
      onMouseDown={() => onFocus?.()}
      style={{
        left: `${rect.x}px`,
        top: `${rect.y}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
        zIndex,
        transform: isOverDock
          ? 'scale(0.985)'
          : isMovingWindow && moveDragTransform
          ? moveDragTransform
          : undefined,
      }}
      className={`fixed flex flex-col rounded-xl liquid-glass-popover text-[var(--daw-text)] overflow-hidden transition-[box-shadow,transform,opacity] duration-150 ${
        isMovingWindow ? 'fl-drag-wiggle-active' : ''
      } ${
        isOverDock
          ? 'ring-2 ring-[var(--daw-accent)] shadow-[0_0_30px_var(--daw-accent-ring),0_20px_50px_rgba(0,0,0,0.55)] opacity-95'
          : isMovingWindow
          ? 'shadow-[0_28px_80px_rgba(0,0,0,0.72)]'
          : 'shadow-[0_24px_70px_rgba(0,0,0,0.6)]'
      }`}
    >
      {/* 8-Way Resize Handles */}
      <div
        onMouseDown={(e) => startResize('n', 'ns-resize', e)}
        className="absolute top-0 left-3 right-3 h-1.5 cursor-ns-resize z-30"
      />
      <div
        onMouseDown={(e) => startResize('s', 'ns-resize', e)}
        className="absolute bottom-0 left-3 right-3 h-1.5 cursor-ns-resize z-30"
      />
      <div
        onMouseDown={(e) => startResize('w', 'ew-resize', e)}
        className="absolute top-3 bottom-3 left-0 w-1.5 cursor-ew-resize z-30"
      />
      <div
        onMouseDown={(e) => startResize('e', 'ew-resize', e)}
        className="absolute top-3 bottom-3 right-0 w-1.5 cursor-ew-resize z-30"
      />
      <div
        onMouseDown={(e) => startResize('nw', 'nwse-resize', e)}
        className="absolute top-0 left-0 w-3 h-3 cursor-nwse-resize z-40"
      />
      <div
        onMouseDown={(e) => startResize('ne', 'nesw-resize', e)}
        className="absolute top-0 right-0 w-3 h-3 cursor-nesw-resize z-40"
      />
      <div
        onMouseDown={(e) => startResize('sw', 'nesw-resize', e)}
        className="absolute bottom-0 left-0 w-3 h-3 cursor-nesw-resize z-40"
      />
      <div
        data-testid={`floating-window-resize-se-${tabId}`}
        onMouseDown={(e) => startResize('se', 'nwse-resize', e)}
        className="absolute bottom-0 right-0 w-4 h-4 cursor-nwse-resize z-40 flex items-end justify-end p-0.5 text-[var(--daw-text-muted)] hover:text-[var(--daw-accent)] transition-colors"
        title="Drag corner to resize"
      >
        <svg viewBox="0 0 10 10" className="w-2.5 h-2.5">
          <path
            d="M9 1L1 9M9 5L5 9"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      </div>

      {/* Draggable Frosted Glass Title Bar */}
      <div
        data-testid={tabId === 'sequencer' ? 'sequencer-floating-header' : `floating-deck-header-${tabId}`}
        onMouseDown={(e) => {
          if ((e.target as HTMLElement).closest('button, select, input, a')) return;
          e.preventDefault();
          onFocus?.();
          dragSessionRef.current = {
            kind: 'move',
            startX: e.clientX,
            startY: e.clientY,
            startLeft: rect.x,
            startTop: rect.y,
            startWidth: rect.width,
            startHeight: rect.height,
          };
          const initialWiggle = createInitialDragWiggleState(
            e.clientX,
            e.clientY,
            typeof performance !== 'undefined' ? performance.now() : Date.now()
          );
          dragWiggleRef.current = initialWiggle;
          setIsMovingWindow(true);
          setMoveDragTransform(
            formatDragWiggleTransform(initialWiggle.angleDeg, initialWiggle.scale, initialWiggle.liftY)
          );
          document.body.style.cursor = 'grabbing';
        }}
        className="flex items-center justify-between gap-2 px-3 py-1.5 bg-[var(--daw-control-bg)] border-b border-[var(--glass-border)] cursor-grab active:cursor-grabbing select-none shrink-0"
      >
        <div className="flex items-center gap-2 min-w-0">
          <GripHorizontal className="w-3.5 h-3.5 text-[var(--daw-text-subtle)] shrink-0" />
          {icon && <span className="text-[var(--daw-accent)] shrink-0 flex items-center">{icon}</span>}
          <span className="text-[11.5px] font-bold tracking-tight text-[var(--daw-text)] truncate whitespace-nowrap">
            {title}
          </span>
          {isOverDock && (
            <span className="px-1.5 py-0.5 rounded bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] text-[9px] font-mono font-bold uppercase tracking-wider animate-pulse shrink-0">
              Drop to Dock
            </span>
          )}
          {subtitle && (
            <>
              <span className="text-[var(--daw-text-subtle)]" aria-hidden="true">
                ·
              </span>
              <span
                className="text-[10.5px] font-mono font-semibold truncate max-w-[180px]"
                style={{ color: accentColor || 'var(--daw-accent)' }}
              >
                {subtitle}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {headerActions}
          <button
            type="button"
            data-testid={tabId === 'sequencer' ? 'sequencer-dock-btn' : `floating-deck-dock-${tabId}`}
            onClick={onDock}
            className="flex items-center gap-1 px-2 py-0.5 rounded-[6px] bg-[var(--daw-well-bg)] hover:bg-[var(--daw-accent)] hover:text-[var(--daw-accent-ink)] border border-[var(--daw-control-border)] text-[10px] font-mono font-semibold text-[var(--daw-text)] transition-colors cursor-pointer whitespace-nowrap"
            title={`Dock ${title} back into Bottom Deck`}
          >
            <Minimize2 className="w-3 h-3" />
            <span>Dock</span>
          </button>
          <button
            type="button"
            data-testid={tabId === 'sequencer' ? 'sequencer-close-float-btn' : `floating-deck-close-${tabId}`}
            onClick={onClose}
            aria-label={`Close floating ${title}`}
            className="p-1 rounded-[6px] bg-[var(--daw-well-bg)] hover:bg-rose-500/20 border border-[var(--daw-control-border)] text-[var(--daw-text-muted)] hover:text-rose-300 transition-colors cursor-pointer"
            title={`Close floating ${title}`}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Hosted Deck Surface */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">{children}</div>
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(content, document.body);
  }
  return content;
};
