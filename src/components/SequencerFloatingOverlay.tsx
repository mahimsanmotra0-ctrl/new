import React, { useCallback, useEffect, useRef } from 'react';
import { GripHorizontal, Layers, Minimize2, X } from 'lucide-react';
import { Track } from '../types/daw';
import { UltimateSequencerDeck } from './UltimateSequencerDeck';
import { compileSequencerToMidiNotes } from '../utils/ultimateSequencer';

export interface FloatingSequencerRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface SequencerFloatingOverlayProps {
  track: Track;
  currentBeat: number;
  isPlaying: boolean;
  rect: FloatingSequencerRect;
  onChangeRect: (next: FloatingSequencerRect) => void;
  onUpdateTrack: (updated: Track) => void;
  onPushToTimelineMidi: (notes: ReturnType<typeof compileSequencerToMidiNotes>) => void;
  onDock: () => void;
  onClose: () => void;
}

type ResizeDirection = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

export const SequencerFloatingOverlay: React.FC<SequencerFloatingOverlayProps> = ({
  track,
  currentBeat,
  isPlaying,
  rect,
  onChangeRect,
  onUpdateTrack,
  onPushToTimelineMidi,
  onDock,
  onClose,
}) => {
  const dragSessionRef = useRef<{
    kind: 'move' | `resize-${ResizeDirection}`;
    startX: number;
    startY: number;
    startLeft: number;
    startTop: number;
    startWidth: number;
    startHeight: number;
  } | null>(null);

  const handleMouseMove = useCallback(
    (e: MouseEvent) => {
      const s = dragSessionRef.current;
      if (!s) return;

      const dx = e.clientX - s.startX;
      const dy = e.clientY - s.startY;
      const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
      const vh = typeof window !== 'undefined' ? window.innerHeight : 900;

      if (s.kind === 'move') {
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
        return;
      }

      if (s.kind.startsWith('resize-')) {
        const dir = s.kind.replace('resize-', '') as ResizeDirection;
        const minW = 580;
        const minH = 340;
        let nextX = s.startLeft;
        let nextY = s.startTop;
        let nextW = s.startWidth;
        let nextH = s.startHeight;

        if (dir.includes('e')) {
          nextW = Math.max(minW, Math.min(vw - s.startLeft - 6, s.startWidth + dx));
        }
        if (dir.includes('s')) {
          nextH = Math.max(minH, Math.min(vh - s.startTop - 6, s.startHeight + dy));
        }
        if (dir.includes('w')) {
          const maxLeft = s.startLeft + s.startWidth - minW;
          nextX = Math.max(6, Math.min(maxLeft, s.startLeft + dx));
          nextW = s.startLeft + s.startWidth - nextX;
        }
        if (dir.includes('n')) {
          const maxTop = s.startTop + s.startHeight - minH;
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
    [onChangeRect]
  );

  const handleMouseUp = useCallback(() => {
    dragSessionRef.current = null;
  }, []);

  useEffect(() => {
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [handleMouseMove, handleMouseUp]);

  const startResize = (dir: ResizeDirection, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragSessionRef.current = {
      kind: `resize-${dir}`,
      startX: e.clientX,
      startY: e.clientY,
      startLeft: rect.x,
      startTop: rect.y,
      startWidth: rect.width,
      startHeight: rect.height,
    };
  };

  return (
    <div
      data-testid="sequencer-floating-window"
      style={{
        left: `${rect.x}px`,
        top: `${rect.y}px`,
        width: `${rect.width}px`,
        height: `${rect.height}px`,
      }}
      className="fixed z-[88] flex flex-col rounded-xl border border-[#57d99f]/35 bg-[#0e1311]/95 backdrop-blur-xl shadow-[0_24px_70px_rgba(0,0,0,0.72),0_0_0_1px_rgba(255,255,255,0.06)] overflow-hidden"
    >
      {/* 8-Way Resize Edges & Corners */}
      <div onMouseDown={(e) => startResize('n', e)} className="absolute top-0 left-3 right-3 h-1.5 cursor-ns-resize z-30" />
      <div onMouseDown={(e) => startResize('s', e)} className="absolute bottom-0 left-3 right-3 h-1.5 cursor-ns-resize z-30" />
      <div onMouseDown={(e) => startResize('w', e)} className="absolute top-3 bottom-3 left-0 w-1.5 cursor-ew-resize z-30" />
      <div onMouseDown={(e) => startResize('e', e)} className="absolute top-3 bottom-3 right-0 w-1.5 cursor-ew-resize z-30" />
      <div onMouseDown={(e) => startResize('nw', e)} className="absolute top-0 left-0 w-3 h-3 cursor-nwse-resize z-30" />
      <div onMouseDown={(e) => startResize('ne', e)} className="absolute top-0 right-0 w-3 h-3 cursor-nesw-resize z-30" />
      <div onMouseDown={(e) => startResize('sw', e)} className="absolute bottom-0 left-0 w-3 h-3 cursor-nesw-resize z-30" />
      <div onMouseDown={(e) => startResize('se', e)} className="absolute bottom-0 right-0 w-3.5 h-3.5 cursor-nwse-resize z-30 flex items-end justify-end p-0.5 text-[#57d99f]/50">
        <span className="w-2 h-2 border-r-2 border-b-2 border-current rounded-br-[2px]" />
      </div>

      {/* Draggable Floating Rack Header */}
      <div
        data-testid="sequencer-floating-header"
        onMouseDown={(e) => {
          if ((e.target as HTMLElement).closest('button')) return;
          e.preventDefault();
          dragSessionRef.current = {
            kind: 'move',
            startX: e.clientX,
            startY: e.clientY,
            startLeft: rect.x,
            startTop: rect.y,
            startWidth: rect.width,
            startHeight: rect.height,
          };
        }}
        className="flex items-center justify-between gap-2 px-3 py-1.5 bg-gradient-to-r from-[#141d19] via-[#111815] to-[#141d19] border-b border-white/[0.08] cursor-move select-none shrink-0"
      >
        <div className="flex items-center gap-2 min-w-0">
          <GripHorizontal className="w-3.5 h-3.5 text-[#57d99f] shrink-0" />
          <Layers className="w-3.5 h-3.5 text-[#57d99f] shrink-0" />
          <span className="text-[11px] font-bold tracking-tight text-[#e6ece9] truncate">
            Channel Rack · Step Sequencer
          </span>
          <span
            className="px-1.5 py-0.2 rounded text-[9px] font-mono font-semibold border truncate max-w-[160px]"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--daw-accent) 14%, transparent)',
              borderColor: 'color-mix(in srgb, var(--daw-accent) 35%, transparent)',
              color: 'var(--daw-accent)',
            }}
          >
            {track.name}
          </span>
          <span className="hidden sm:inline text-[9px] font-mono text-[#7c8f85]">
            Drag header to move · Resize any edge
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-testid="sequencer-dock-btn"
            onClick={onDock}
            className="flex items-center gap-1 px-2 py-0.5 rounded-[5px] bg-white/[0.06] hover:bg-[#57d99f] hover:text-[#08120d] border border-white/[0.1] text-[9.5px] font-mono font-bold text-[#c7d7cf] transition-colors cursor-pointer"
            title="Dock Sequencer back into Bottom Deck"
          >
            <Minimize2 className="w-3 h-3" />
            <span>Dock</span>
          </button>
          <button
            type="button"
            data-testid="sequencer-close-float-btn"
            onClick={onClose}
            aria-label="Close floating sequencer"
            className="p-1 rounded-[5px] bg-white/[0.04] hover:bg-red-500/20 border border-white/[0.08] text-[#8fa197] hover:text-red-300 transition-colors cursor-pointer"
            title="Close floating window and return to Dock"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Hosted Sequencer Surface */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        <UltimateSequencerDeck
          track={track}
          currentBeat={currentBeat}
          isPlaying={isPlaying}
          onUpdateTrack={onUpdateTrack}
          onPushToTimelineMidi={onPushToTimelineMidi}
          isFloating
          onToggleFloating={onDock}
        />
      </div>
    </div>
  );
};
