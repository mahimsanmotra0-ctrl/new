import React, { useCallback, useEffect, useRef } from 'react';
import {
  Activity,
  GripHorizontal,
  Move,
  PanelBottom,
  PanelRight,
  PanelTop,
  X,
} from 'lucide-react';
import { Track } from '../types/daw';
import {
  SpectrumAnalyzerPanel,
  SpectrumPlacementMode,
} from './SpectrumAnalyzerPanel';

export interface FloatingSpectrumRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface BottomRightSpectrumDims {
  width: number;
  height: number;
}

interface SpectrumHostOverlayProps {
  mode: Exclude<SpectrumPlacementMode, 'dock'>;
  tracks: Track[];
  targetSourceId: 'master' | 'all' | string;
  sourceSetting: 'auto' | 'master' | 'all' | string;
  activeTrackId?: string;
  onChangeTargetSource: (sourceId: 'auto' | 'master' | 'all' | string) => void;
  isPlaying: boolean;
  onChangePlacementMode: (mode: SpectrumPlacementMode) => void;
  onClose: () => void;
  // Bottom-Right Side-by-Side dimensions
  bottomRightDims: BottomRightSpectrumDims;
  onChangeBottomRightDims: (dims: BottomRightSpectrumDims) => void;
  // Top-Ceiling height
  ceilingHeight: number;
  onChangeCeilingHeight: (height: number) => void;
  // Freely Movable & Resizable Floating rect
  floatingRect: FloatingSpectrumRect;
  onChangeFloatingRect: (rect: FloatingSpectrumRect) => void;
}

type ResizeDirection = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';

const PLACEMENT_OPTIONS: Array<{
  id: SpectrumPlacementMode;
  label: string;
  title: string;
  Icon: React.FC<{ className?: string }>;
}> = [
  { id: 'dock', label: 'Dock', title: 'Dock inside bottom deck tab', Icon: PanelBottom },
  {
    id: 'bottom-right',
    label: 'Side R',
    title: 'Pin to Bottom Right side-by-side while playing instruments or editing clips',
    Icon: PanelRight,
  },
  { id: 'top-ceiling', label: 'Ceiling', title: 'Pin full-width along Topmost Ceiling', Icon: PanelTop },
  { id: 'floating', label: 'Float', title: 'Freely move & resize anywhere', Icon: Move },
];

export const SpectrumHostOverlay: React.FC<SpectrumHostOverlayProps> = ({
  mode,
  tracks,
  targetSourceId,
  sourceSetting,
  activeTrackId,
  onChangeTargetSource,
  isPlaying,
  onChangePlacementMode,
  onClose,
  bottomRightDims,
  onChangeBottomRightDims,
  ceilingHeight,
  onChangeCeilingHeight,
  floatingRect,
  onChangeFloatingRect,
}) => {
  const dragSessionRef = useRef<{
    kind:
      | 'br-left'
      | 'br-top'
      | 'br-corner'
      | 'ceiling-bottom'
      | 'float-move'
      | `float-resize-${ResizeDirection}`;
    startX: number;
    startY: number;
    startWidth: number;
    startHeight: number;
    startLeft: number;
    startTop: number;
  } | null>(null);

  const handleMouseMove = useCallback(
    (e: MouseEvent) => {
      const s = dragSessionRef.current;
      if (!s) return;

      const dx = e.clientX - s.startX;
      const dy = e.clientY - s.startY;
      const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
      const vh = typeof window !== 'undefined' ? window.innerHeight : 900;

      if (s.kind === 'br-left') {
        const nextW = Math.max(290, Math.min(Math.max(420, vw - 280), s.startWidth - dx));
        onChangeBottomRightDims({ width: Math.round(nextW), height: s.startHeight });
        return;
      }
      if (s.kind === 'br-top') {
        const nextH = Math.max(170, Math.min(Math.max(320, vh - 140), s.startHeight - dy));
        onChangeBottomRightDims({ width: s.startWidth, height: Math.round(nextH) });
        return;
      }
      if (s.kind === 'br-corner') {
        const nextW = Math.max(290, Math.min(Math.max(420, vw - 280), s.startWidth - dx));
        const nextH = Math.max(170, Math.min(Math.max(320, vh - 140), s.startHeight - dy));
        onChangeBottomRightDims({ width: Math.round(nextW), height: Math.round(nextH) });
        return;
      }
      if (s.kind === 'ceiling-bottom') {
        const nextH = Math.max(72, Math.min(Math.max(260, vh - 180), s.startHeight + dy));
        onChangeCeilingHeight(Math.round(nextH));
        return;
      }
      if (s.kind === 'float-move') {
        const maxX = Math.max(8, vw - Math.min(s.startWidth, 160));
        const minX = -Math.max(0, s.startWidth - 160);
        const nextX = Math.max(minX, Math.min(maxX, s.startLeft + dx));
        const nextY = Math.max(4, Math.min(Math.max(32, vh - 40), s.startTop + dy));
        onChangeFloatingRect({
          x: Math.round(nextX),
          y: Math.round(nextY),
          width: s.startWidth,
          height: s.startHeight,
        });
        return;
      }

      if (s.kind.startsWith('float-resize-')) {
        const dir = s.kind.replace('float-resize-', '') as ResizeDirection;
        const minW = 300;
        const minH = 155;
        let nextX = s.startLeft;
        let nextY = s.startTop;
        let nextW = s.startWidth;
        let nextH = s.startHeight;

        if (dir.includes('e')) {
          nextW = Math.max(minW, Math.min(vw - s.startLeft - 4, s.startWidth + dx));
        }
        if (dir.includes('s')) {
          nextH = Math.max(minH, Math.min(vh - s.startTop - 4, s.startHeight + dy));
        }
        if (dir.includes('w')) {
          const maxLeft = s.startLeft + s.startWidth - minW;
          nextX = Math.max(4, Math.min(maxLeft, s.startLeft + dx));
          nextW = s.startLeft + s.startWidth - nextX;
        }
        if (dir.includes('n')) {
          const maxTop = s.startTop + s.startHeight - minH;
          nextY = Math.max(4, Math.min(maxTop, s.startTop + dy));
          nextH = s.startTop + s.startHeight - nextY;
        }

        onChangeFloatingRect({
          x: Math.round(nextX),
          y: Math.round(nextY),
          width: Math.round(nextW),
          height: Math.round(nextH),
        });
      }
    },
    [onChangeBottomRightDims, onChangeCeilingHeight, onChangeFloatingRect]
  );

  const stopDragging = useCallback(() => {
    dragSessionRef.current = null;
    document.body.style.cursor = '';
  }, []);

  useEffect(() => {
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', stopDragging);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', stopDragging);
      document.body.style.cursor = '';
    };
  }, [handleMouseMove, stopDragging]);

  const startDrag = (
    kind: NonNullable<typeof dragSessionRef.current>['kind'],
    cursor: string,
    e: React.MouseEvent
  ) => {
    e.preventDefault();
    e.stopPropagation();
    dragSessionRef.current = {
      kind,
      startX: e.clientX,
      startY: e.clientY,
      startWidth: mode === 'floating' ? floatingRect.width : bottomRightDims.width,
      startHeight:
        mode === 'floating'
          ? floatingRect.height
          : mode === 'top-ceiling'
          ? ceilingHeight
          : bottomRightDims.height,
      startLeft: floatingRect.x,
      startTop: floatingRect.y,
    };
    document.body.style.cursor = cursor;
  };

  const targetTrack =
    targetSourceId === 'master' || targetSourceId === 'all'
      ? null
      : tracks.find((t) => t.id === targetSourceId) || null;
  const sourceLabel =
    targetSourceId === 'all'
      ? `All Spectrums (${tracks.filter((t) => !t.mute).length})`
      : targetTrack
      ? targetTrack.name
      : 'Master Bus 1/2';

  const hostClassName =
    mode === 'bottom-right'
      ? 'absolute bottom-0 right-0 z-[35] liquid-glass-spectrum-host border-l border-t border-white/[0.15] shadow-[-12px_-8px_32px_rgba(0,0,0,0.38)] flex flex-col overflow-hidden select-none'
      : mode === 'top-ceiling'
      ? 'relative w-full shrink-0 z-30 liquid-glass-spectrum-host border-b border-white/[0.15] shadow-[0_8px_28px_rgba(0,0,0,0.32)] flex flex-col overflow-hidden select-none'
      : 'fixed z-[65] liquid-glass-spectrum-host rounded-lg border border-white/[0.18] shadow-[0_20px_54px_rgba(0,0,0,0.58)] flex flex-col overflow-hidden select-none';

  const hostStyle: React.CSSProperties =
    mode === 'bottom-right'
      ? { width: `${bottomRightDims.width}px`, height: `${bottomRightDims.height}px` }
      : mode === 'top-ceiling'
      ? { height: `${ceilingHeight}px` }
      : {
          left: `${floatingRect.x}px`,
          top: `${floatingRect.y}px`,
          width: `${floatingRect.width}px`,
          height: `${floatingRect.height}px`,
        };

  return (
    <div
      data-testid={`spectrum-host-${mode}`}
      className={hostClassName}
      style={hostStyle}
    >
      {/* Top-Left / Left / Top Resizers for Bottom-Right Side-by-Side Panel */}
      {mode === 'bottom-right' && (
        <>
          <div
            data-testid="spectrum-br-resize-top"
            onMouseDown={(e) => startDrag('br-top', 'row-resize', e)}
            className="h-1.5 w-full bg-white/[0.03] hover:bg-[var(--daw-accent)] cursor-row-resize transition-colors shrink-0 z-20"
            title="Drag to resize Spectrum height"
          />
          <div
            data-testid="spectrum-br-resize-left"
            onMouseDown={(e) => startDrag('br-left', 'col-resize', e)}
            className="absolute top-0 bottom-0 left-0 w-1.5 hover:bg-[var(--daw-accent)]/75 cursor-col-resize transition-colors z-30"
            title="Drag to resize Side-by-Side Spectrum width"
          />
          <div
            data-testid="spectrum-br-resize-corner"
            onMouseDown={(e) => startDrag('br-corner', 'nwse-resize', e)}
            className="absolute top-0 left-0 w-3 h-3 cursor-nwse-resize z-40"
            title="Drag corner to resize width & height"
          />
        </>
      )}

      {/* 8-Way Resize Handles for Free Floating Window */}
      {mode === 'floating' && (
        <>
          <div
            onMouseDown={(e) => startDrag('float-resize-n', 'ns-resize', e)}
            className="absolute top-0 left-2 right-2 h-1.5 cursor-ns-resize z-30"
          />
          <div
            onMouseDown={(e) => startDrag('float-resize-s', 'ns-resize', e)}
            className="absolute bottom-0 left-2 right-2 h-1.5 cursor-ns-resize z-30"
          />
          <div
            onMouseDown={(e) => startDrag('float-resize-w', 'ew-resize', e)}
            className="absolute left-0 top-2 bottom-2 w-1.5 cursor-ew-resize z-30"
          />
          <div
            onMouseDown={(e) => startDrag('float-resize-e', 'ew-resize', e)}
            className="absolute right-0 top-2 bottom-2 w-1.5 cursor-ew-resize z-30"
          />
          <div
            onMouseDown={(e) => startDrag('float-resize-nw', 'nwse-resize', e)}
            className="absolute top-0 left-0 w-3 h-3 cursor-nwse-resize z-40"
          />
          <div
            onMouseDown={(e) => startDrag('float-resize-ne', 'nesw-resize', e)}
            className="absolute top-0 right-0 w-3 h-3 cursor-nesw-resize z-40"
          />
          <div
            onMouseDown={(e) => startDrag('float-resize-sw', 'nesw-resize', e)}
            className="absolute bottom-0 left-0 w-3 h-3 cursor-nesw-resize z-40"
          />
          <div
            data-testid="spectrum-float-resize-se"
            onMouseDown={(e) => startDrag('float-resize-se', 'nwse-resize', e)}
            className="absolute bottom-0 right-0 w-3.5 h-3.5 cursor-nwse-resize z-40 flex items-end justify-end p-0.5 text-white/40 hover:text-[var(--daw-accent)]"
            title="Drag corner to resize freely"
          >
            <svg viewBox="0 0 10 10" className="w-2.5 h-2.5">
              <path d="M9 1L1 9M9 5L5 9" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            </svg>
          </div>
        </>
      )}

      {/* Slim Frosted Host Header Bar (Acts as Drag-Move Grip in Floating Mode) */}
      <div
        data-testid="spectrum-host-header"
        onMouseDown={
          mode === 'floating'
            ? (e) => {
                if ((e.target as HTMLElement).closest('button, select, input')) return;
                startDrag('float-move', 'grabbing', e);
              }
            : undefined
        }
        className={`${
          mode === 'top-ceiling' ? 'h-6 px-2 text-[10px]' : 'h-7 px-2.5 text-[10.5px]'
        } bg-white/[0.04] border-b border-white/[0.08] flex items-center justify-between gap-2 shrink-0 ${
          mode === 'floating' ? 'cursor-grab active:cursor-grabbing' : ''
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          {mode === 'floating' && (
            <GripHorizontal className="w-3.5 h-3.5 text-[#7e8f86] shrink-0" />
          )}
          <Activity className="w-3 h-3 text-[var(--daw-accent)] shrink-0" />
          <span className="font-bold text-[#e6ece9] whitespace-nowrap">Spectrum</span>
          <span className="text-[#6c7d74]">·</span>
          <span className="font-mono text-[9.5px] text-[#9eb0a7] truncate">
            {sourceLabel}
            {sourceSetting === 'auto' ? ' (Auto)' : ''}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* 4-Way Placement Switcher */}
          <div
            data-testid="spectrum-placement-switcher"
            className="flex items-center bg-black/25 p-0.5 rounded border border-white/[0.08] text-[10px] font-mono"
          >
            {PLACEMENT_OPTIONS.map(({ id, label, title, Icon }) => (
              <button
                key={id}
                type="button"
                data-testid={`spectrum-place-${id}`}
                aria-pressed={mode === id}
                onClick={() => onChangePlacementMode(id)}
                title={title}
                className={`flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] transition-colors cursor-pointer whitespace-nowrap ${
                  mode === id
                    ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] font-bold'
                    : 'text-[#8e9e95] hover:text-white'
                }`}
              >
                <Icon className="w-2.5 h-2.5 shrink-0" />
                <span className="hidden sm:inline">{label}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            data-testid="spectrum-close-btn"
            onClick={onClose}
            className="p-1 rounded text-[#7e8f86] hover:text-rose-400 hover:bg-white/[0.08] transition-colors cursor-pointer"
            title="Close Spectrum Analyzer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Spectrum Analyzer Content */}
      <SpectrumAnalyzerPanel
        tracks={tracks}
        targetSourceId={targetSourceId}
        sourceSetting={sourceSetting}
        activeTrackId={activeTrackId}
        onChangeTargetSource={onChangeTargetSource}
        isPlaying={isPlaying}
        placementMode={mode}
        onChangePlacementMode={onChangePlacementMode}
        showPlacementInRibbon={false}
      />

      {/* Bottom Resize Handle for Top-Ceiling Mode */}
      {mode === 'top-ceiling' && (
        <div
          data-testid="spectrum-ceiling-resize-bottom"
          onMouseDown={(e) => startDrag('ceiling-bottom', 'row-resize', e)}
          className="h-1.5 w-full bg-white/[0.03] hover:bg-[var(--daw-accent)] border-t border-white/[0.08] cursor-row-resize flex items-center justify-center transition-colors group shrink-0"
          title="Drag up or down to resize Top Ceiling Spectrum height"
        >
          <div className="w-14 h-0.5 bg-white/25 group-hover:bg-stone-950 rounded-full transition-colors" />
        </div>
      )}
    </div>
  );
};
