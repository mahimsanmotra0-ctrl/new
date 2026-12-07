import React, { useEffect, useRef } from 'react';
import { AudioEngine } from '../audio/AudioEngine';
import type { Track } from '../types/daw';
import type { FlRoutingAction } from '../utils/ableConsolePro';
import { getFlLinkStatus } from '../utils/ableConsolePro';

export interface StripVirtualSlot {
  left: number;
  width: number;
}

export interface RoutingDragState {
  sourceId: string;
  sourceName: string;
  clientX: number;
  clientY: number;
  hoveredTargetId: string | null;
}

export interface RoutingContextMenuState {
  sourceId: string;
  targetId: string;
  x: number;
  y: number;
}

interface AbleConsoleRoutingCanvasProps {
  visible: boolean;
  allTracks: Track[];
  selectedTrack?: Track;
  isMasterSelected?: boolean;
  showAllStrings: boolean;
  stringsOpacity: number;
  wrapperRef: React.RefObject<HTMLDivElement | null>;
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  jackAnchorRefs: React.RefObject<Map<string, HTMLElement>>;
  stripAnchorRefs: React.RefObject<Map<string, HTMLDivElement>>;
  dragState: RoutingDragState | null;
}

/**
 * 60 FPS devicePixelRatio-scaled FL Studio Routing String Canvas.
 * Uses direct AudioEngine peak polling inside requestAnimationFrame (zero React re-renders).
 */
export const AbleConsoleRoutingCanvas: React.FC<AbleConsoleRoutingCanvasProps> = ({
  visible,
  allTracks,
  selectedTrack,
  isMasterSelected = false,
  showAllStrings,
  stringsOpacity,
  wrapperRef,
  scrollContainerRef,
  jackAnchorRefs,
  stripAnchorRefs,
  dragState,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef({
    visible,
    allTracks,
    selectedTrack,
    isMasterSelected,
    showAllStrings,
    stringsOpacity,
    dragState,
  });
  propsRef.current = {
    visible,
    allTracks,
    selectedTrack,
    isMasterSelected,
    showAllStrings,
    stringsOpacity,
    dragState,
  };

  useEffect(() => {
    if (!visible) {
      const c = canvasRef.current;
      if (c) {
        const ctx = c.getContext('2d');
        ctx?.clearRect(0, 0, c.width, c.height);
      }
      return;
    }

    let rafId = 0;
    const engine = AudioEngine.getInstance();

    const getAnchorPoint = (
      id: string,
      wrapRect: DOMRect
    ): { x: number; y: number } | null => {
      const jack = jackAnchorRefs.current?.get(id);
      if (jack) {
        const r = jack.getBoundingClientRect();
        return {
          x: r.left - wrapRect.left + r.width / 2,
          y: r.top - wrapRect.top + r.height / 2,
        };
      }
      const strip = stripAnchorRefs.current?.get(id);
      if (strip) {
        const r = strip.getBoundingClientRect();
        return {
          x: r.left - wrapRect.left + r.width / 2,
          y: r.bottom - wrapRect.top - 10,
        };
      }
      // Fallback for off-screen culled strips: place gently past left/right edge
      const idx = propsRef.current.allTracks.findIndex((t) => t.id === id);
      if (idx < 0 || !scrollContainerRef.current) return null;
      const sc = scrollContainerRef.current;
      const approxLeft = idx * 96 - sc.scrollLeft;
      const clampedX = approxLeft < 0 ? -18 : wrapRect.width + 18;
      return {
        x: clampedX,
        y: wrapRect.height - 14,
      };
    };

    const drawBezierString = (
      ctx: CanvasRenderingContext2D,
      sx: number,
      sy: number,
      tx: number,
      ty: number,
      opts: {
        color: string;
        alpha: number;
        width: number;
        dashed?: boolean;
        glow?: number;
      }
    ) => {
      const dist = Math.abs(tx - sx);
      const sag = Math.min(24, Math.max(10, dist * 0.065));
      const baseBottom = Math.max(sy, ty) + sag;
      const cp1x = sx + (tx - sx) * 0.28;
      const cp2x = sx + (tx - sx) * 0.72;

      ctx.save();
      ctx.globalAlpha = opts.alpha;
      ctx.strokeStyle = opts.color;
      ctx.lineWidth = opts.width;
      ctx.lineCap = 'round';
      if (opts.dashed) {
        ctx.setLineDash([4, 4]);
      }
      if (opts.glow && opts.glow > 0) {
        ctx.shadowColor = opts.color;
        ctx.shadowBlur = opts.glow;
      }
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.bezierCurveTo(cp1x, baseBottom, cp2x, baseBottom, tx, ty);
      ctx.stroke();

      // Subtle terminal plug dot at destination jack
      ctx.setLineDash([]);
      ctx.fillStyle = opts.color;
      ctx.beginPath();
      ctx.arc(tx, ty, Math.max(2.2, opts.width * 1.15), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    const renderFrame = () => {
      const canvas = canvasRef.current;
      const wrap = wrapperRef.current;
      const {
        allTracks: tracks,
        selectedTrack: selTrack,
        isMasterSelected: masterSel,
        showAllStrings: showAll,
        stringsOpacity: baseOpacity,
        dragState: drag,
      } = propsRef.current;

      if (canvas && wrap) {
        const wrapRect = wrap.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;
        const w = Math.max(1, Math.round(wrapRect.width * dpr));
        const h = Math.max(1, Math.round(wrapRect.height * dpr));
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, wrapRect.width, wrapRect.height);

          const hasCtx = Boolean(engine.getContext());
          const levels = hasCtx ? engine.getTrackPeakLevels(tracks) : {};
          const focusId = !masterSel ? selTrack?.id : undefined;

          const sourcesToDraw = showAll
            ? tracks
            : focusId
            ? tracks.filter((t) => {
                if (t.id === focusId) return true;
                const linkToFocus = getFlLinkStatus(t, focusId);
                return linkToFocus.connected;
              })
            : [];

          // Pass 1: Background strings (if Show All Strings)
          // Pass 2: Focus strings on top
          for (let pass = 0; pass < 2; pass++) {
            for (const src of sourcesToDraw) {
              const isFocusSrc = focusId === src.id;
              const srcPt = getAnchorPoint(src.id, wrapRect);
              if (!srcPt) continue;

              const srcPeak = levels[src.id]
                ? Math.min(1, Math.max(levels[src.id].left, levels[src.id].right) / 100)
                : 0;
              const mutedDim = src.mute ? 0.32 : 1;

              // Primary output link
              const outTarget = src.outputTargetId || src.groupId || 'master';
              if (outTarget !== 'none' && outTarget !== src.id) {
                const isFocusLink = isFocusSrc || outTarget === focusId;
                if ((pass === 0 && !isFocusLink) || (pass === 1 && isFocusLink)) {
                  const dstPt = getAnchorPoint(outTarget, wrapRect);
                  if (dstPt) {
                    const alpha =
                      (isFocusLink ? 0.78 + srcPeak * 0.22 : baseOpacity * 0.42) * mutedDim;
                    drawBezierString(ctx, srcPt.x, srcPt.y, dstPt.x, dstPt.y, {
                      color: outTarget === 'master' ? '#86efac' : src.color || '#57d99f',
                      alpha: Math.max(0.12, Math.min(1, alpha)),
                      width: (isFocusLink ? 1.7 : 1.1) + srcPeak * 1.6,
                      glow: isFocusLink ? 4 + srcPeak * 8 : 0,
                    });
                  }
                }
              }

              // Sends & sidechains
              const sends = src.sends || {};
              for (const [dstId, cfg] of Object.entries(sends)) {
                if (!cfg || dstId === src.id) continue;
                if (!cfg.isSidechain && cfg.level <= 0.001) continue;
                const isFocusLink = isFocusSrc || dstId === focusId;
                if ((pass === 0 && !isFocusLink) || (pass === 1 && isFocusLink)) {
                  const dstPt = getAnchorPoint(dstId, wrapRect);
                  if (!dstPt) continue;
                  if (cfg.isSidechain) {
                    drawBezierString(ctx, srcPt.x, srcPt.y, dstPt.x, dstPt.y, {
                      color: '#fbbf24',
                      alpha: (isFocusLink ? 0.72 : baseOpacity * 0.36) * mutedDim,
                      width: 1.4 + srcPeak * 0.9,
                      dashed: true,
                      glow: isFocusLink ? 4 : 0,
                    });
                  } else {
                    const amtNorm = Math.min(1.25, cfg.level) / 1.25;
                    drawBezierString(ctx, srcPt.x, srcPt.y, dstPt.x, dstPt.y, {
                      color: '#57d99f',
                      alpha:
                        (isFocusLink ? 0.45 + amtNorm * 0.5 : baseOpacity * 0.35) * mutedDim,
                      width: (isFocusLink ? 1.2 : 0.95) + amtNorm * 1.1 + srcPeak * 1.4,
                      glow: isFocusLink ? 3 + srcPeak * 7 : 0,
                    });
                  }
                }
              }
            }
          }

          // Active pointer drag-to-connect rubber-band string + magnetic snap ring
          if (drag) {
            const srcPt = getAnchorPoint(drag.sourceId, wrapRect);
            if (srcPt) {
              let tx = drag.clientX - wrapRect.left;
              let ty = drag.clientY - wrapRect.top;
              if (drag.hoveredTargetId) {
                const snapPt = getAnchorPoint(drag.hoveredTargetId, wrapRect);
                if (snapPt) {
                  tx = snapPt.x;
                  ty = snapPt.y;
                  ctx.save();
                  ctx.strokeStyle = '#57d99f';
                  ctx.lineWidth = 1.8;
                  ctx.shadowColor = '#57d99f';
                  ctx.shadowBlur = 10;
                  ctx.beginPath();
                  ctx.arc(tx, ty, 9, 0, Math.PI * 2);
                  ctx.stroke();
                  ctx.restore();
                }
              }
              drawBezierString(ctx, srcPt.x, srcPt.y, tx, ty, {
                color: '#57d99f',
                alpha: 0.95,
                width: 2.2,
                glow: 10,
              });
            }
          }
        }
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, [visible, wrapperRef, scrollContainerRef, jackAnchorRefs, stripAnchorRefs]);

  if (!visible) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 w-full h-full z-20"
    />
  );
};

interface AbleConsoleRoutingContextMenuProps {
  menu: RoutingContextMenuState;
  sourceName: string;
  targetName: string;
  isConnected: boolean;
  onSelectAction: (action: FlRoutingAction) => void;
  onClose: () => void;
}

export const AbleConsoleRoutingContextMenu: React.FC<AbleConsoleRoutingContextMenuProps> = ({
  menu,
  sourceName,
  targetName,
  isConnected,
  onSelectAction,
  onClose,
}) => {
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const clampedLeft = Math.max(8, Math.min(window.innerWidth - 224, menu.x));
  const clampedTop = Math.max(8, Math.min(window.innerHeight - 196, menu.y - 12));

  return (
    <div
      ref={menuRef}
      data-testid="fl-routing-context-menu"
      style={{ left: `${clampedLeft}px`, top: `${clampedTop}px` }}
      className="fixed z-[120] w-[216px] rounded-[8px] bg-[#0e1411]/95 backdrop-blur-md border border-white/[0.11] shadow-[0_12px_32px_rgba(0,0,0,0.68)] p-1.5 text-[10px] font-mono text-[var(--daw-text)] select-none"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="px-2 py-1 mb-1 border-b border-white/[0.07] text-[9px] text-[var(--daw-text-muted)] truncate">
        {sourceName} → <span className="text-[var(--daw-accent)] font-semibold">{targetName}</span>
      </div>

      <button
        type="button"
        onClick={() => onSelectAction('route_parallel')}
        className="w-full text-left px-2 py-1.5 rounded-[5px] hover:bg-white/[0.08] hover:text-[#57d99f] transition-colors cursor-pointer flex items-center justify-between"
      >
        <span>Route to this track</span>
        <span className="text-[8px] opacity-60">100%</span>
      </button>
      <button
        type="button"
        onClick={() => onSelectAction('route_only')}
        className="w-full text-left px-2 py-1.5 rounded-[5px] hover:bg-white/[0.08] hover:text-[#86efac] transition-colors cursor-pointer flex items-center justify-between"
      >
        <span>Route to this track only</span>
        <span className="text-[8px] opacity-60">Bus</span>
      </button>
      <button
        type="button"
        onClick={() => onSelectAction('sidechain')}
        className="w-full text-left px-2 py-1.5 rounded-[5px] hover:bg-white/[0.08] hover:text-amber-300 transition-colors cursor-pointer flex items-center justify-between"
      >
        <span>Sidechain to this track</span>
        <span className="text-[8px] opacity-60">0% SC</span>
      </button>
      <button
        type="button"
        onClick={() => onSelectAction('sidechain_only')}
        className="w-full text-left px-2 py-1.5 rounded-[5px] hover:bg-white/[0.08] hover:text-amber-300 transition-colors cursor-pointer flex items-center justify-between"
      >
        <span>Sidechain to this track only</span>
        <span className="text-[8px] opacity-60">Key</span>
      </button>
      {isConnected && (
        <button
          type="button"
          onClick={() => onSelectAction('disconnect')}
          className="w-full text-left px-2 py-1.5 mt-1 border-t border-white/[0.07] rounded-[5px] text-rose-300 hover:bg-rose-500/15 transition-colors cursor-pointer"
        >
          Disconnect Route
        </button>
      )}
    </div>
  );
};
