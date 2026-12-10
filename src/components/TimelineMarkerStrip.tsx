import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ChevronRight,
  Flag,
  MapPin,
  Pencil,
  Play,
  Plus,
  Repeat,
  Split,
  Trash2,
} from 'lucide-react';
import type {
  MarkerJumpQuantize,
  TimelineMarker,
  TimelineMarkerType,
} from '../types/daw';
import {
  JUMP_QUANTIZE_OPTIONS,
  MARKER_COLOR_SWATCHES,
  filterMarkersInViewport,
  formatBarBeatPosition,
} from '../utils/timelineMarkers';

interface MarkerTypeCueProps {
  type: TimelineMarkerType;
  color: string;
}

const MarkerTypeCue: React.FC<MarkerTypeCueProps> = ({ type, color }) => {
  if (type === 'checkpoint') {
    // Subtle 4-point geometric star cue
    return (
      <svg
        width="10"
        height="10"
        viewBox="0 0 12 12"
        className="shrink-0"
        aria-hidden="true"
      >
        <path
          d="M6 0.6 L7.45 4.55 L11.4 6 L7.45 7.45 L6 11.4 L4.55 7.45 L0.6 6 L4.55 4.55 Z"
          fill={color}
          fillOpacity={0.92}
        />
      </svg>
    );
  }
  if (type === 'tempo') {
    // Geometric double-chevron / pulse cue
    return (
      <svg
        width="10"
        height="10"
        viewBox="0 0 12 12"
        className="shrink-0"
        aria-hidden="true"
      >
        <path
          d="M2.2 2.2 L6.2 6 L2.2 9.8 M6.4 2.2 L10.4 6 L6.4 9.8"
          fill="none"
          stroke={color}
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  // Section diamond / flag cue
  return (
    <svg
      width="9"
      height="9"
      viewBox="0 0 10 10"
      className="shrink-0"
      aria-hidden="true"
    >
      <polygon
        points="5,0.8 9.2,5 5,9.2 0.8,5"
        fill={color}
        fillOpacity={0.9}
      />
    </svg>
  );
};

export interface TimelineMarkerControlsBarProps {
  markers: TimelineMarker[];
  activeMarker: TimelineMarker | null;
  prevMarker: TimelineMarker | null;
  nextMarker: TimelineMarker | null;
  selectedMarkerId: string | null;
  queuedMarkerId: string | null;
  jumpQuantize: MarkerJumpQuantize;
  guidesVisible: boolean;
  isLoopingSection: boolean;
  onAddMarkerAtPlayhead: () => void;
  onJumpToMarker: (marker: TimelineMarker) => void;
  onChangeJumpQuantize: (mode: MarkerJumpQuantize) => void;
  onLoopSelectedSection: () => void;
  onToggleGuides: () => void;
}

export const TimelineMarkerControlsBar: React.FC<TimelineMarkerControlsBarProps> = ({
  markers,
  activeMarker,
  prevMarker,
  nextMarker,
  selectedMarkerId,
  queuedMarkerId,
  jumpQuantize,
  guidesVisible,
  isLoopingSection,
  onAddMarkerAtPlayhead,
  onJumpToMarker,
  onChangeJumpQuantize,
  onLoopSelectedSection,
  onToggleGuides,
}) => {
  const targetForLoop = useMemo(() => {
    if (selectedMarkerId) {
      return markers.find((m) => m.id === selectedMarkerId) || activeMarker || markers[0] || null;
    }
    return activeMarker || markers[0] || null;
  }, [markers, selectedMarkerId, activeMarker]);

  const queuedMarker = useMemo(
    () => (queuedMarkerId ? markers.find((m) => m.id === queuedMarkerId) || null : null),
    [markers, queuedMarkerId]
  );

  return (
    <div
      data-testid="timeline-marker-controls"
      className="h-7 px-3 liquid-glass-surface border-b border-[var(--daw-border)] flex items-center justify-between gap-2 text-[9.5px] font-mono text-[var(--daw-text-muted)] shrink-0 overflow-x-auto select-none"
    >
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          data-testid="add-marker-btn"
          onClick={onAddMarkerAtPlayhead}
          className="px-2 py-0.5 rounded-[4px] bg-[var(--daw-accent-soft)] hover:bg-[var(--daw-accent)] hover:text-[var(--daw-accent-ink)] border border-[var(--daw-accent-ring)] text-[var(--daw-accent)] font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          title="Drop a Section / Checkpoint marker at the current playhead position"
        >
          <Plus className="w-3 h-3" />
          <span>Set / + Marker</span>
        </button>

        <div className="flex items-center bg-[var(--daw-control-bg)] rounded-[4px] border border-[var(--daw-control-border)] overflow-hidden shrink-0">
          <button
            type="button"
            data-testid="prev-marker-btn"
            disabled={!prevMarker}
            onClick={() => prevMarker && onJumpToMarker(prevMarker)}
            aria-label="Jump to previous marker"
            className="px-1.5 py-0.5 text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] hover:bg-white/[0.07] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors"
            title={prevMarker ? `Previous: ${prevMarker.name}` : 'No previous marker'}
          >
            <ChevronLeft className="w-3 h-3" />
          </button>
          <span
            data-testid="active-marker-readout"
            className="px-2 py-0.5 text-[9px] text-[var(--daw-text)] max-w-[140px] truncate tabular-nums border-x border-white/[0.06]"
          >
            {queuedMarker ? (
              <span className="text-[var(--daw-accent)]">Next → {queuedMarker.name}</span>
            ) : activeMarker ? (
              <span>{activeMarker.name}</span>
            ) : (
              <span className="text-[var(--daw-text-subtle)]">
                {markers.length === 0 ? 'No Markers' : `${markers.length} Markers`}
              </span>
            )}
          </span>
          <button
            type="button"
            data-testid="next-marker-btn"
            disabled={!nextMarker}
            onClick={() => nextMarker && onJumpToMarker(nextMarker)}
            aria-label="Jump to next marker"
            className="px-1.5 py-0.5 text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] hover:bg-white/[0.07] disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition-colors"
            title={nextMarker ? `Next: ${nextMarker.name}` : 'No next marker'}
          >
            <ChevronRight className="w-3 h-3" />
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <label className="flex items-center gap-1 text-[8.5px] text-[var(--daw-text-subtle)] whitespace-nowrap">
          <span>Jump</span>
          <select
            aria-label="Marker Jump Quantize"
            data-testid="marker-jump-quantize-select"
            value={jumpQuantize}
            onChange={(e) => onChangeJumpQuantize(e.target.value as MarkerJumpQuantize)}
            className="bg-[var(--daw-control-bg)] border border-[var(--daw-control-border)] rounded-[4px] px-1.5 py-0.5 text-[9px] text-[var(--daw-text)] font-mono focus:outline-none focus:border-[var(--daw-accent)] cursor-pointer"
          >
            {JUMP_QUANTIZE_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id} className="bg-[var(--daw-surface)] text-[var(--daw-text)]">
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          data-testid="loop-marker-section-btn"
          disabled={!targetForLoop}
          aria-pressed={isLoopingSection}
          onClick={onLoopSelectedSection}
          className={`px-2 py-0.5 rounded-[4px] border text-[9px] font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-45 disabled:cursor-not-allowed ${
            isLoopingSection
              ? 'bg-[var(--daw-accent)] border-[var(--daw-accent)] text-[var(--daw-accent-ink)]'
              : 'bg-[var(--daw-control-bg)] border-[var(--daw-control-border)] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
          }`}
          title={
            targetForLoop
              ? `Set Loop Brace cleanly across section "${targetForLoop.name}"`
              : 'Add a marker first to loop its section'
          }
        >
          <Repeat className="w-2.5 h-2.5" />
          <span>Loop Section</span>
        </button>

        <button
          type="button"
          data-testid="toggle-marker-guides-btn"
          aria-pressed={guidesVisible}
          onClick={onToggleGuides}
          className={`px-2 py-0.5 rounded-[4px] border text-[9px] font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
            guidesVisible
              ? 'bg-[var(--daw-accent-soft)] border-[var(--daw-accent-ring)] text-[var(--daw-accent)]'
              : 'bg-[var(--daw-control-bg)] border-[var(--daw-control-border)] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
          }`}
          title="Toggle subtle vertical section guide lines across tracks"
        >
          <Split className="w-2.5 h-2.5 rotate-90" />
          <span>Guides</span>
        </button>
      </div>
    </div>
  );
};

export interface TimelineMarkerLaneProps {
  markers: TimelineMarker[];
  visBeatStart: number;
  visBeatEnd: number;
  pixelsPerBeat: number;
  windowOriginPx: number;
  timelinePixelWidth: number;
  bpm: number;
  beatsPerBar?: number;
  isGridSnapEnabled: boolean;
  snapStepBeats: number;
  selectedMarkerId: string | null;
  queuedMarkerId: string | null;
  onSelectMarker: (markerId: string | null) => void;
  onJumpToMarker: (marker: TimelineMarker) => void;
  onUpdateMarker: (markerId: string, patch: Partial<TimelineMarker>) => void;
  onDeleteMarker: (markerId: string) => void;
  onLoopMarkerSection: (markerId: string) => void;
  onAddMarkerAtBeat: (beat: number) => void;
  externalEditingMarkerId?: string | null;
  isNewPendingMarker?: boolean;
  onFinishExternalEditing?: (markerId: string, committedName?: string) => void;
}

export const TimelineMarkerLane: React.FC<TimelineMarkerLaneProps> = ({
  markers,
  visBeatStart,
  visBeatEnd,
  pixelsPerBeat,
  windowOriginPx,
  timelinePixelWidth,
  bpm,
  beatsPerBar = 4,
  isGridSnapEnabled,
  snapStepBeats,
  selectedMarkerId,
  queuedMarkerId,
  onSelectMarker,
  onJumpToMarker,
  onUpdateMarker,
  onDeleteMarker,
  onLoopMarkerSection,
  onAddMarkerAtBeat,
  externalEditingMarkerId,
  isNewPendingMarker = false,
  onFinishExternalEditing,
}) => {
  const laneRef = useRef<HTMLDivElement | null>(null);
  const prevExternalEditRef = useRef<string | null>(null);

  const visibleMarkers = useMemo(
    () => filterMarkersInViewport(markers, visBeatStart, visBeatEnd, 6),
    [markers, visBeatStart, visBeatEnd]
  );

  const [editingMarkerId, setEditingMarkerId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState<string>('');
  const [hoveredMarkerId, setHoveredMarkerId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    markerId: string;
    x: number;
    y: number;
  } | null>(null);
  const [noteDraft, setNoteDraft] = useState<string>('');
  const [bpmDraft, setBpmDraft] = useState<string>('');
  const [draggingMarker, setDraggingMarker] = useState<{
    markerId: string;
    startX: number;
    initialBeat: number;
    hasMoved: boolean;
  } | null>(null);

  const liveDragRef = useRef({
    pixelsPerBeat,
    isGridSnapEnabled,
    snapStepBeats,
    onUpdateMarker,
    onJumpToMarker,
  });
  liveDragRef.current = {
    pixelsPerBeat,
    isGridSnapEnabled,
    snapStepBeats,
    onUpdateMarker,
    onJumpToMarker,
  };

  useEffect(() => {
    if (!draggingMarker) return;
    let moved = draggingMarker.hasMoved;

    const handleMove = (e: MouseEvent) => {
      const dx = e.clientX - draggingMarker.startX;
      if (!moved && Math.abs(dx) >= 4) {
        moved = true;
        setDraggingMarker((prev) => (prev ? { ...prev, hasMoved: true } : prev));
      }
      if (!moved) return;
      const { pixelsPerBeat: pxPerBeat, isGridSnapEnabled: snapOn, snapStepBeats: step, onUpdateMarker: emit } =
        liveDragRef.current;
      const rawBeat = Math.max(0, draggingMarker.initialBeat + dx / Math.max(2, pxPerBeat));
      const free = !snapOn || e.altKey;
      const nextBeat = free
        ? Number(rawBeat.toFixed(3))
        : Math.max(0, Math.round(rawBeat / Math.max(0.25, step)) * Math.max(0.25, step));
      emit(draggingMarker.markerId, { beat: nextBeat });
    };

    const handleUp = () => {
      if (!moved) {
        const target = markers.find((m) => m.id === draggingMarker.markerId);
        if (target) liveDragRef.current.onJumpToMarker(target);
      }
      setDraggingMarker(null);
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [draggingMarker, markers]);

  // Dismiss context menu on outside click or Escape
  useEffect(() => {
    if (!contextMenu) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-testid="marker-context-menu"]')) return;
      setContextMenu(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [contextMenu]);

  const contextMarker = useMemo(
    () => (contextMenu ? markers.find((m) => m.id === contextMenu.markerId) || null : null),
    [contextMenu, markers]
  );

  const hoveredMarker = useMemo(
    () =>
      hoveredMarkerId && !contextMenu && !draggingMarker
        ? visibleMarkers.find((m) => m.id === hoveredMarkerId) || null
        : null,
    [hoveredMarkerId, contextMenu, draggingMarker, visibleMarkers]
  );

  useEffect(() => {
    if (externalEditingMarkerId && externalEditingMarkerId !== prevExternalEditRef.current) {
      const target = markers.find((m) => m.id === externalEditingMarkerId);
      if (target) {
        prevExternalEditRef.current = externalEditingMarkerId;
        setHoveredMarkerId(null);
        setEditingMarkerId(externalEditingMarkerId);
        setDraftName(isNewPendingMarker ? '' : target.name);
      }
    } else if (!externalEditingMarkerId) {
      prevExternalEditRef.current = null;
    }
  }, [externalEditingMarkerId, isNewPendingMarker, markers]);

  const commitInlineRename = (markerId: string) => {
    const trimmed = draftName.trim();
    if (trimmed) {
      onUpdateMarker(markerId, { name: trimmed });
      setEditingMarkerId(null);
      onFinishExternalEditing?.(markerId, trimmed);
    } else {
      setEditingMarkerId(null);
      onFinishExternalEditing?.(markerId, undefined);
    }
  };

  return (
    <>
      <div
        ref={laneRef}
        data-testid="timeline-marker-lane"
        data-timeline-surface="true"
        data-timeline-cursor-quiet="true"
        onDoubleClick={(e) => {
          if ((e.target as HTMLElement)?.closest('[data-marker-flag="true"]')) return;
          const rect = e.currentTarget.getBoundingClientRect();
          const localX = e.clientX - rect.left + windowOriginPx;
          const rawBeat = Math.max(0, localX / Math.max(2, pixelsPerBeat));
          const snapped =
            isGridSnapEnabled && !e.altKey
              ? Math.round(rawBeat / Math.max(0.25, snapStepBeats)) * Math.max(0.25, snapStepBeats)
              : Number(rawBeat.toFixed(3));
          onAddMarkerAtBeat(snapped);
        }}
        className="h-6 relative bg-[var(--daw-surface-alt)]/85 backdrop-blur-md border-b border-[var(--daw-border)] overflow-visible select-none shrink-0"
        style={{ width: `${timelinePixelWidth}px` }}
        title="Double-click lane to drop a Marker • Click flag to jump • Double-click flag to rename • Right-click for Checkpoint options"
      >
        {/* Subtle geometric/star lane guide dots along major 4-bar anchors */}
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          {visibleMarkers.length === 0 && (
            <div className="sticky left-3 h-full flex items-center gap-1.5 text-[8.5px] font-mono text-[var(--daw-text-subtle)]">
              <span>Markers & Checkpoints · Double-click here or click Set / + Marker</span>
            </div>
          )}
        </div>

        {/* Viewport-Culled Marker Flags */}
        {visibleMarkers.map((marker) => {
          const leftPx = marker.beat * pixelsPerBeat - windowOriginPx;
          const isSelected = marker.id === selectedMarkerId;
          const isQueued = marker.id === queuedMarkerId;
          const isEditing = marker.id === editingMarkerId;
          const pos = formatBarBeatPosition(marker.beat, beatsPerBar, bpm);

          return (
            <div
              key={marker.id}
              data-marker-flag="true"
              data-testid={`timeline-marker-${marker.id}`}
              onMouseEnter={() => setHoveredMarkerId(marker.id)}
              onMouseLeave={() => setHoveredMarkerId((prev) => (prev === marker.id ? null : prev))}
              onMouseDown={(e) => {
                if (e.button !== 0 || isEditing) return;
                e.stopPropagation();
                onSelectMarker(marker.id);
                setDraggingMarker({
                  markerId: marker.id,
                  startX: e.clientX,
                  initialBeat: marker.beat,
                  hasMoved: false,
                });
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                setHoveredMarkerId(null);
                setDraftName(marker.name);
                setEditingMarkerId(marker.id);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onSelectMarker(marker.id);
                setHoveredMarkerId(null);
                setNoteDraft(marker.note || '');
                setBpmDraft(marker.bpm ? String(marker.bpm) : String(Math.round(bpm)));
                setContextMenu({
                  markerId: marker.id,
                  x: Math.min(window.innerWidth - 235, Math.max(8, e.clientX)),
                  y: Math.min(window.innerHeight - 310, Math.max(8, e.clientY + 6)),
                });
              }}
              style={{
                left: `${leftPx}px`,
                borderColor: isQueued
                  ? marker.color
                  : isSelected
                  ? `color-mix(in srgb, ${marker.color} 68%, transparent)`
                  : `color-mix(in srgb, ${marker.color} 26%, transparent)`,
                backgroundColor: isQueued
                  ? `color-mix(in srgb, ${marker.color} 24%, rgba(15,19,17,0.9))`
                  : isSelected
                  ? `color-mix(in srgb, ${marker.color} 15%, rgba(15,19,17,0.88))`
                  : 'rgba(18, 23, 21, 0.86)',
              }}
              className={`absolute top-0.5 bottom-0.5 px-1.5 rounded-[4px] border flex items-center gap-1 cursor-pointer transition-colors z-20 max-w-[160px] ${
                isQueued ? 'ring-1 ring-[var(--daw-accent)]' : ''
              }`}
            >
              {/* Downward pin stem anchoring cleanly to the ruler tick below */}
              <span
                className="absolute -bottom-1 left-0 w-px h-1 pointer-events-none"
                style={{ backgroundColor: marker.color }}
              />

              <MarkerTypeCue type={marker.type} color={marker.color} />

              {isEditing ? (
                <input
                  type="text"
                  autoFocus
                  data-testid="marker-inline-rename-input"
                  aria-label="Rename marker"
                  placeholder="Name marker..."
                  value={draftName}
                  onFocus={(e) => {
                    if (!isNewPendingMarker) {
                      e.currentTarget.select();
                    }
                  }}
                  onChange={(e) => setDraftName(e.target.value)}
                  onMouseDown={(e) => e.stopPropagation()}
                  onBlur={() => commitInlineRename(marker.id)}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      commitInlineRename(marker.id);
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      setEditingMarkerId(null);
                      onFinishExternalEditing?.(marker.id, undefined);
                    }
                  }}
                  className="w-28 bg-black/75 border border-[var(--daw-accent)]/70 rounded px-1.5 py-0 text-[9px] font-semibold text-white placeholder:text-white/40 focus:outline-none"
                />
              ) : (
                <span className="text-[9px] font-semibold text-[#e2ebe6] truncate whitespace-nowrap">
                  {marker.name}
                </span>
              )}

              {marker.type === 'tempo' && marker.bpm && !isEditing && (
                <span className="text-[8px] font-mono tabular-nums opacity-80" style={{ color: marker.color }}>
                  {marker.bpm}
                </span>
              )}

              {marker.note && !isEditing && (
                <span
                  className="text-[8px] opacity-75 shrink-0"
                  style={{ color: marker.color }}
                  title={marker.note}
                >
                  ✦
                </span>
              )}

              {/* Hover Popover Preview (Portaled above sticky stacking contexts) */}
              {hoveredMarker?.id === marker.id && !isEditing && typeof document !== 'undefined' &&
                createPortal(
                  <div
                    data-testid="marker-hover-popover"
                    className="pointer-events-none fixed z-[110] px-2.5 py-1.5 rounded-md bg-[rgba(14,18,16,0.94)] backdrop-blur-xl border border-white/[0.1] shadow-xl text-left min-w-[168px] max-w-[240px]"
                    style={{
                      left: `${Math.max(8, Math.min(window.innerWidth - 250, (laneRef.current?.getBoundingClientRect().left || 0) + leftPx))}px`,
                      top: `${(laneRef.current?.getBoundingClientRect().bottom || 120) + 6}px`,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2 text-[9.5px]">
                      <span className="font-semibold text-[#e6efe9] flex items-center gap-1 truncate">
                        <MarkerTypeCue type={marker.type} color={marker.color} />
                        <span className="truncate">{marker.name}</span>
                      </span>
                      <span className="text-[8.5px] font-mono tabular-nums text-[var(--daw-text-muted)] shrink-0">
                        {pos.barBeatLabel} · {pos.timeLabel}
                      </span>
                    </div>
                    <div className="text-[8.5px] font-mono text-[var(--daw-text-subtle)] mt-0.5 flex items-center gap-1.5">
                      <span>
                        {marker.type === 'checkpoint'
                          ? 'Checkpoint'
                          : marker.type === 'tempo'
                          ? `Tempo / Meter${marker.bpm ? ` · ${marker.bpm} BPM` : ''}`
                          : 'Section'}
                      </span>
                    </div>
                    {marker.note && (
                      <p className="mt-1 pt-1 border-t border-white/[0.08] text-[9px] text-[#cfe0d7] leading-snug">
                        {marker.note}
                      </p>
                    )}
                  </div>,
                  document.body
                )}
            </div>
          );
        })}
      </div>

      {/* Frosted Right-Click Marker Context Menu (Portaled above all timeline z-layers) */}
      {contextMenu && contextMarker && typeof document !== 'undefined' &&
        createPortal(
          <div
            data-testid="marker-context-menu"
            onMouseDown={(e) => e.stopPropagation()}
            className="fixed z-[140] w-56 rounded-lg bg-[rgba(15,19,17,0.95)] backdrop-blur-xl border border-white/[0.1] shadow-2xl p-2 flex flex-col gap-2 text-[10px] text-[#e2ebe6]"
            style={{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }}
          >
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-1.5">
            <span className="font-semibold flex items-center gap-1.5 truncate">
              <MarkerTypeCue type={contextMarker.type} color={contextMarker.color} />
              <span className="truncate">{contextMarker.name}</span>
            </span>
            <span className="text-[8.5px] font-mono tabular-nums text-[var(--daw-text-subtle)]">
              {formatBarBeatPosition(contextMarker.beat, beatsPerBar, bpm).barBeatLabel}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              data-testid="marker-menu-play-btn"
              onClick={() => {
                onJumpToMarker(contextMarker);
                setContextMenu(null);
              }}
              className="px-2 py-1 rounded bg-[var(--daw-accent-soft)] hover:bg-[var(--daw-accent)] hover:text-[var(--daw-accent-ink)] text-[var(--daw-accent)] font-semibold flex items-center justify-center gap-1 cursor-pointer transition-colors"
            >
              <Play className="w-2.5 h-2.5 fill-current" />
              <span>Play Here</span>
            </button>
            <button
              type="button"
              data-testid="marker-menu-loop-btn"
              onClick={() => {
                onLoopMarkerSection(contextMarker.id);
                setContextMenu(null);
              }}
              className="px-2 py-1 rounded bg-white/[0.06] hover:bg-white/[0.14] text-[#dce8e1] font-semibold flex items-center justify-center gap-1 cursor-pointer transition-colors"
            >
              <Repeat className="w-2.5 h-2.5" />
              <span>Loop Section</span>
            </button>
          </div>

          <button
            type="button"
            data-testid="marker-menu-rename-btn"
            onClick={() => {
              setDraftName(contextMarker.name);
              setEditingMarkerId(contextMarker.id);
              setContextMenu(null);
            }}
            className="w-full px-2 py-1 rounded bg-black/30 hover:bg-white/[0.08] border border-white/[0.07] text-left flex items-center gap-1.5 cursor-pointer"
          >
            <Pencil className="w-2.5 h-2.5 text-[var(--daw-text-muted)]" />
            <span>Rename Marker</span>
          </button>

          {/* Marker Type Selector */}
          <div className="space-y-1">
            <span className="text-[8.5px] font-mono text-[var(--daw-text-subtle)] block">
              Marker Type
            </span>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  { id: 'section', label: 'Section', Icon: Flag },
                  { id: 'checkpoint', label: 'Note', Icon: MapPin },
                  { id: 'tempo', label: 'Tempo', Icon: Play },
                ] as const
              ).map(({ id, label }) => {
                const active = contextMarker.type === id;
                return (
                  <button
                    key={id}
                    type="button"
                    data-testid={`marker-type-${id}`}
                    onClick={() =>
                      onUpdateMarker(contextMarker.id, {
                        type: id,
                        bpm: id === 'tempo' ? Number(bpmDraft) || Math.round(bpm) : contextMarker.bpm,
                      })
                    }
                    className={`py-1 rounded border text-[9px] font-semibold cursor-pointer transition-colors ${
                      active
                        ? 'bg-[var(--daw-accent-soft)] border-[var(--daw-accent-ring)] text-[var(--daw-accent)]'
                        : 'bg-black/30 border-white/[0.07] text-[var(--daw-text-muted)] hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {contextMarker.type === 'tempo' && (
            <label className="flex items-center justify-between gap-2 text-[9px] text-[var(--daw-text-muted)]">
              <span>Target BPM</span>
              <input
                type="number"
                min={30}
                max={300}
                value={bpmDraft}
                onChange={(e) => setBpmDraft(e.target.value)}
                onBlur={() => {
                  const val = Math.max(30, Math.min(300, Number(bpmDraft) || bpm));
                  onUpdateMarker(contextMarker.id, { bpm: Math.round(val) });
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    const val = Math.max(30, Math.min(300, Number(bpmDraft) || bpm));
                    onUpdateMarker(contextMarker.id, { bpm: Math.round(val) });
                  }
                }}
                className="w-16 px-1.5 py-0.5 rounded bg-black/50 border border-white/[0.1] text-right font-mono tabular-nums text-white"
              />
            </label>
          )}

          {/* Color Swatches */}
          <div className="space-y-1">
            <span className="text-[8.5px] font-mono text-[var(--daw-text-subtle)] block">
              Color Swatch
            </span>
            <div className="flex items-center gap-1.5">
              {MARKER_COLOR_SWATCHES.map((sw) => (
                <button
                  key={sw.id}
                  type="button"
                  aria-label={`Set marker color ${sw.label}`}
                  data-testid={`marker-swatch-${sw.id}`}
                  onClick={() => onUpdateMarker(contextMarker.id, { color: sw.hex })}
                  className={`w-4 h-4 rounded-full cursor-pointer transition-transform hover:scale-110 ${
                    contextMarker.color === sw.hex ? 'ring-2 ring-white/80 scale-110' : ''
                  }`}
                  style={{ backgroundColor: sw.hex }}
                  title={sw.label}
                />
              ))}
            </div>
          </div>

          {/* Short Checkpoint Note */}
          <div className="space-y-1">
            <label
              htmlFor="marker-checkpoint-note-input"
              className="text-[8.5px] font-mono text-[var(--daw-text-subtle)] block"
            >
              Checkpoint Note
            </label>
            <div className="flex items-center gap-1">
              <input
                id="marker-checkpoint-note-input"
                data-testid="marker-note-input"
                type="text"
                placeholder="e.g. Check 808 sub clash"
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    onUpdateMarker(contextMarker.id, { note: noteDraft.trim() || undefined });
                    setContextMenu(null);
                  }
                }}
                className="flex-1 min-w-0 px-2 py-1 rounded bg-black/50 border border-white/[0.1] text-[9.5px] text-white placeholder:text-white/30 focus:outline-none focus:border-[var(--daw-accent)]"
              />
              <button
                type="button"
                data-testid="marker-save-note-btn"
                onClick={() => {
                  onUpdateMarker(contextMarker.id, { note: noteDraft.trim() || undefined });
                  setContextMenu(null);
                }}
                className="px-2 py-1 rounded bg-white/[0.09] hover:bg-[var(--daw-accent)] hover:text-[var(--daw-accent-ink)] text-[9px] font-semibold cursor-pointer transition-colors"
              >
                Save
              </button>
            </div>
          </div>

          <button
            type="button"
            data-testid="marker-menu-delete-btn"
            onClick={() => {
              onDeleteMarker(contextMarker.id);
              setContextMenu(null);
            }}
            className="w-full px-2 py-1 rounded bg-red-500/12 hover:bg-red-500 text-red-300 hover:text-white border border-red-500/25 font-semibold flex items-center justify-center gap-1 cursor-pointer transition-colors"
          >
            <Trash2 className="w-2.5 h-2.5" />
            <span>Delete Marker</span>
          </button>
        </div>,
        document.body
      )}
    </>
  );
};

export interface TimelineMarkerGuideLinesProps {
  markers: TimelineMarker[];
  visBeatStart: number;
  visBeatEnd: number;
  pixelsPerBeat: number;
  windowOriginPx: number;
  timelinePixelWidth: number;
  topOffsetPx?: number;
}

export const TimelineMarkerGuideLines: React.FC<TimelineMarkerGuideLinesProps> = ({
  markers,
  visBeatStart,
  visBeatEnd,
  pixelsPerBeat,
  windowOriginPx,
  timelinePixelWidth,
  topOffsetPx = 60,
}) => {
  const visibleMarkers = useMemo(
    () => filterMarkersInViewport(markers, visBeatStart, visBeatEnd, 4),
    [markers, visBeatStart, visBeatEnd]
  );

  if (visibleMarkers.length === 0) return null;

  return (
    <div
      data-testid="timeline-marker-guides-overlay"
      className="absolute bottom-0 left-0 pointer-events-none z-[11] overflow-hidden"
      style={{ top: `${topOffsetPx}px`, width: `${timelinePixelWidth}px` }}
    >
      {visibleMarkers.map((m) => {
        const leftPx = m.beat * pixelsPerBeat - windowOriginPx;
        return (
          <div
            key={`guide-${m.id}`}
            data-testid={`timeline-marker-guide-${m.id}`}
            className="absolute top-0 bottom-0 w-px"
            style={{
              left: `${leftPx}px`,
              backgroundImage: `repeating-linear-gradient(to bottom, color-mix(in srgb, ${m.color} 34%, transparent) 0 4px, transparent 4px 8px)`,
            }}
          />
        );
      })}
    </div>
  );
};
