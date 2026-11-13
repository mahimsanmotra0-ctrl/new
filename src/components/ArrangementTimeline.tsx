/**
 * AbleMini Pi Audio OS - Ableton Style Arrangement Timeline
 * Features:
 * - Ableton Arrangement Overview Scrubber Bar on top with draggable viewport lens
 * - Ableton-style Grid Line Density selector (Auto, 1B, 1/2, 1/4, 1/8, 1/16, 1/32 + +/-)
 * - Drop samples, MP3s, or instruments onto ANY track lane or empty bottom zone
 * - Whole-clip horizontal + cross-lane dragging & edge trimming
 * - Ableton-style portion range selection on any track/clip & drag anywhere as separate clip
 * - Precise real MIDI note arrangement rendering & sliced audio waveform views
 * - Double-click any track lane, header, or clip to open Piano Roll directly
 */

import React, { useRef, useState, useEffect, useLayoutEffect, useCallback } from 'react';
import { AudioClipData, GridDivision, MidiClipData, Track } from '../types/daw';
import {
  Trash2,
  Volume2,
  MoveHorizontal,
  GripHorizontal,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  Scissors,
  Plus,
  FileAudio,
} from 'lucide-react';
import { RotaryKnob } from './RotaryKnob';
import { AudioEngine } from '../audio/AudioEngine';
import { CanvasWaveform } from './CanvasWaveform';
import {
  clampClipResizeBounds,
  findContactedResizeNeighbors,
  getGridStepBeats,
  getGridSubdivisionsPerBar,
  getNotesInClip,
  getTrackAudioClips,
  getTrackMidiClips,
  snapBeatToGrid,
} from '../utils/timelineClips';
import { computeDragZoomLevel, computeTimelineRulerTicks } from '../utils/waveformGeometry';

export const MIN_PX_PER_BAR = 40;
export const MAX_PX_PER_BAR = 262144;

export interface TimelineSelection {
  trackId: string;
  clipId: string;
  clipKind: 'audio' | 'midi';
  startBeat: number;
  endBeat: number;
}

export interface RenderClipInPlaceTarget {
  trackId: string;
  clipId: string;
  clipKind: 'audio' | 'midi';
  startBeat: number;
  endBeat: number;
}

export interface DroppedAssetPayload {
  kind: 'file' | 'sample' | 'userSample' | 'instrument' | 'vst';
  file?: File;
  sampleItem?: any;
  userSample?: any;
  instrumentPreset?: any;
  vstPluginId?: string;
}

interface ArrangementTimelineProps {
  tracks: Track[];
  selectedTrackId: string;
  currentBeat: number;
  isLooping: boolean;
  loopStartBeat: number;
  loopEndBeat: number;
  onSelectTrack: (trackId: string) => void;
  onUpdateTrack: (trackId: string, updates: Partial<Track>) => void;
  onDeleteTrack: (trackId: string) => void;
  onScrubTimeline: (beat: number) => void;
  onPlayFromBeat?: (beat: number) => void;
  onSetLoopRange?: (startBeat: number, endBeat: number) => void;
  onOpenPianoRoll: (trackId: string, forcePianoRoll?: boolean) => void;
  masterVolume: number;
  onMasterVolumeChange: (vol: number) => void;
  masterLevels: { left: number; right: number };
  onDropVstEffect?: (trackId: string, vstPluginId: string) => void;
  onDropAssetOnTrack?: (
    targetTrackId: string | '__new__',
    dropBeat: number,
    payload: DroppedAssetPayload
  ) => Promise<void> | void;
  onMoveClip?: (
    sourceTrackId: string,
    clipId: string,
    clipKind: 'audio' | 'midi',
    targetTrackId: string | '__new__',
    targetStartBeat: number
  ) => void;
  onResizeClip?: (
    trackId: string,
    clipId: string,
    clipKind: 'audio' | 'midi',
    nextStartBeat: number,
    nextDurationBeats: number,
    nextTrimStart?: number,
    nextTrimEnd?: number
  ) => void;
  onCommitClipResize?: (
    trackId: string,
    clipId: string,
    clipKind: 'audio' | 'midi',
    edge: 'left' | 'right',
    desiredStartBeat: number,
    desiredDurationBeats: number,
    initialStartBeat: number,
    initialDurationBeats: number,
    nextTrimStart?: number,
    nextTrimEnd?: number
  ) => void;
  onExtractSelection?: (
    selection: TimelineSelection,
    targetTrackId: string | '__new__',
    targetStartBeat: number,
    copyOnly?: boolean
  ) => void;
  onSplitSelectionInPlace?: (selection: TimelineSelection) => void;
  onDeleteClipSelection?: (selection: TimelineSelection) => void;
  onRenderClipInPlace?: (target: RenderClipInPlaceTarget) => Promise<void> | void;
  bpm?: number;
}

const GRID_DIVISIONS: Array<{ id: GridDivision; label: string }> = [
  { id: 'adaptive', label: 'Auto' },
  { id: '1bar', label: '1B' },
  { id: '1/2', label: '1/2' },
  { id: '1/4', label: '1/4' },
  { id: '1/8', label: '1/8' },
  { id: '1/16', label: '1/16' },
  { id: '1/32', label: '1/32' },
];

export const ArrangementTimeline: React.FC<ArrangementTimelineProps> = ({
  tracks,
  selectedTrackId,
  currentBeat,
  isLooping,
  loopStartBeat,
  loopEndBeat,
  onSelectTrack,
  onUpdateTrack,
  onDeleteTrack,
  onScrubTimeline,
  onPlayFromBeat,
  onSetLoopRange,
  onOpenPianoRoll,
  masterVolume,
  onMasterVolumeChange,
  masterLevels,
  onDropVstEffect,
  onDropAssetOnTrack,
  onMoveClip,
  onResizeClip,
  onCommitClipResize,
  onExtractSelection,
  onSplitSelectionInPlace,
  onDeleteClipSelection,
  onRenderClipInPlace,
  bpm = 120,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const timelineCanvasRef = useRef<HTMLDivElement | null>(null);
  const overviewRef = useRef<HTMLDivElement | null>(null);
  const rulerPlayheadRef = useRef<HTMLDivElement | null>(null);
  const timelinePlayheadRef = useRef<HTMLDivElement | null>(null);
  const pendingScrollLeftRef = useRef<number | null>(null);
  const audioEngine = AudioEngine.getInstance();

  const [extraTimelineBars, setExtraTimelineBars] = useState<number>(0);
  const [pixelsPerBar, setPixelsPerBar] = useState<number>(84);
  const [gridDivision, setGridDivision] = useState<GridDivision>('adaptive');
  const [rulerMode, setRulerMode] = useState<'both' | 'seconds' | 'bars'>('both');
  const [isTrackControlsMinimized, setIsTrackControlsMinimized] = useState<boolean>(false);
  const [scrollLeftPx, setScrollLeftPx] = useState<number>(0);
  const [viewportWidthPx, setViewportWidthPx] = useState<number>(1100);

  const furthestBeat = Math.max(
    64 * 4,
    ...tracks.flatMap((t) => [
      ...(t.notes || []).map((n) => n.startBeat + n.durationBeats),
      ...getTrackAudioClips(t).map((c) => c.startBeat + c.durationBeats),
      ...getTrackMidiClips(t).map((c) => c.startBeat + c.durationBeats),
    ])
  );
  const totalBars = Math.max(64, Math.ceil((furthestBeat + 32) / 4)) + extraTimelineBars;
  // Cap total layout width well below Chromium's 33.5M px limit while preserving endless sample-level zoom
  const safeTotalBars = Math.min(
    totalBars,
    Math.max(4, Math.floor(20_000_000 / Math.max(MIN_PX_PER_BAR, pixelsPerBar)))
  );

  const pixelsPerBeat = pixelsPerBar / 4;
  const timelinePixelWidth = safeTotalBars * pixelsPerBar;
  const gridStepBeats = getGridStepBeats(gridDivision, pixelsPerBar);
  const subdivsPerBar = getGridSubdivisionsPerBar(gridDivision, pixelsPerBar);

  // Visible bar window for zero-bloat ruler & grid rendering at up to 262,144 px/bar
  const visBarStart = Math.max(0, Math.floor(scrollLeftPx / Math.max(1, pixelsPerBar)) - 1);
  const visBarEnd = Math.min(
    safeTotalBars - 1,
    Math.ceil((scrollLeftPx + viewportWidthPx) / Math.max(1, pixelsPerBar)) + 1
  );

  const playheadX = currentBeat * pixelsPerBeat;
  const loopStartX = loopStartBeat * pixelsPerBeat;
  const loopEndX = loopEndBeat * pixelsPerBeat;
  const loopWidth = Math.max(12, loopEndX - loopStartX);

  const [globalTrackHeight, setGlobalTrackHeight] = useState<number>(80);
  const [resizingTrack, setResizingTrack] = useState<{
    trackId: string;
    startY: number;
    startHeight: number;
  } | null>(null);

  // External file / browser drag-over highlight
  const [dragOverTarget, setDragOverTarget] = useState<string | null>(null);

  // Active clip portion selection (Ableton-style range highlight)
  const [selection, setSelection] = useState<TimelineSelection | null>(null);

  // Selected whole clip (click clip to select & expose "Render in Place")
  const [selectedClip, setSelectedClip] = useState<{
    trackId: string;
    clipId: string;
    clipKind: 'audio' | 'midi';
    startBeat: number;
    durationBeats: number;
    name: string;
  } | null>(null);
  const [isRenderingClip, setIsRenderingClip] = useState<boolean>(false);

  // Dragging to create a portion selection inside a clip body
  const [selectingRange, setSelectingRange] = useState<{
    trackId: string;
    clipId: string;
    clipKind: 'audio' | 'midi';
    clipStart: number;
    clipEnd: number;
    clipName: string;
    anchorBeat: number;
    startX: number;
    hasMoved: boolean;
  } | null>(null);

  // Dragging an existing selected portion anywhere (same lane, other lane, or new track)
  const [draggingSelection, setDraggingSelection] = useState<{
    selection: TimelineSelection;
    anchorOffsetBeat: number;
    targetTrackId: string;
    targetStartBeat: number;
    startX: number;
    startY: number;
    hasMoved: boolean;
    altCopy: boolean;
  } | null>(null);

  // Whole clip drag (by clip header) horizontally & vertically across lanes
  const [draggingClip, setDraggingClip] = useState<{
    sourceTrackId: string;
    clipId: string;
    clipKind: 'audio' | 'midi';
    clipName: string;
    clipColor: string;
    initialStartBeat: number;
    durationBeats: number;
    targetTrackId: string;
    targetStartBeat: number;
    startX: number;
    startY: number;
    hasMoved: boolean;
  } | null>(null);

  // Clip edge trimming / stretching (with neighbor contact-merge tracking)
  const [resizingClip, setResizingClip] = useState<{
    trackId: string;
    clipId: string;
    clipKind: 'audio' | 'midi';
    edge: 'left' | 'right';
    initialStartBeat: number;
    initialDurationBeats: number;
    initialTrimStart: number;
    initialTrimEnd: number;
    pendingStartBeat: number;
    pendingDurationBeats: number;
    pendingTrimStart?: number;
    pendingTrimEnd?: number;
    contactedClipIds: string[];
    startX: number;
  } | null>(null);

  // Overview lens
  const [viewportLens, setViewportLens] = useState<{ leftNorm: number; widthNorm: number }>({
    leftNorm: 0,
    widthNorm: 0.25,
  });
  const [isDraggingLens, setIsDraggingLens] = useState<boolean>(false);
  const [lensDragStartX, setLensDragStartX] = useState<number>(0);
  const [lensInitialLeftNorm, setLensInitialLeftNorm] = useState<number>(0);

  // Ruler loop drag
  const [isSelectingLoop, setIsSelectingLoop] = useState<boolean>(false);
  const [dragStartBeat, setDragStartBeat] = useState<number>(0);

  // Ruler click-to-play + 2D hold-drag (vertical = zoom in/out, horizontal = slide smoothly)
  const [rulerInteract, setRulerInteract] = useState<{
    startX: number;
    startY: number;
    startZoom: number;
    clickedBeat: number;
    pointerOffsetX: number;
    hasDragged: boolean;
  } | null>(null);

  const handleTriggerRenderInPlace = useCallback(
    async (target: RenderClipInPlaceTarget) => {
      if (!onRenderClipInPlace || isRenderingClip) return;
      setIsRenderingClip(true);
      try {
        await onRenderClipInPlace(target);
        setSelection(null);
        setSelectedClip(null);
      } finally {
        setIsRenderingClip(false);
      }
    },
    [onRenderClipInPlace, isRenderingClip]
  );

  useLayoutEffect(() => {
    if (pendingScrollLeftRef.current !== null && scrollContainerRef.current) {
      const target = Math.max(0, pendingScrollLeftRef.current);
      pendingScrollLeftRef.current = null;
      scrollContainerRef.current.scrollLeft = target;
      setScrollLeftPx(scrollContainerRef.current.scrollLeft);
    }
  }, [pixelsPerBar]);

  // Helper: Resolve beat position at clientX inside the timeline canvas
  const getBeatAtClientX = useCallback(
    (clientX: number) => {
      const rect = timelineCanvasRef.current?.getBoundingClientRect();
      if (!rect) return 0;
      const rawX = clientX - rect.left;
      return Math.max(0, rawX / pixelsPerBeat);
    },
    [pixelsPerBeat]
  );

  // Helper: Detect which track row (or bottom '__new__' zone) is under cursor
  const getDropTargetAtPoint = useCallback(
    (clientX: number, clientY: number, fallbackTrackId: string): string => {
      const els = document.elementsFromPoint(clientX, clientY);
      for (const el of els) {
        const trackAttr = (el as HTMLElement).dataset?.trackRowId;
        if (trackAttr) return trackAttr;
        const newAttr = (el as HTMLElement).dataset?.newTrackDrop;
        if (newAttr === 'true') return '__new__';
      }
      // If below the last track row inside the timeline canvas, target new track
      const trackEls = Array.from(document.querySelectorAll<HTMLElement>('[data-track-row-id]'));
      if (trackEls.length > 0) {
        const lastRect = trackEls[trackEls.length - 1].getBoundingClientRect();
        if (clientY > lastRect.bottom + 4) {
          return '__new__';
        }
      }
      return fallbackTrackId;
    },
    []
  );

  // 60 FPS Playhead rAF Loop
  useEffect(() => {
    let animId: number;
    const renderPlayhead = () => {
      const exactBeat = audioEngine.getExactContinuousBeat();
      const x = exactBeat * pixelsPerBeat;
      if (rulerPlayheadRef.current) {
        rulerPlayheadRef.current.style.transform = `translate3d(${x}px, 0, 0)`;
      }
      if (timelinePlayheadRef.current) {
        timelinePlayheadRef.current.style.transform = `translate3d(${x}px, 0, 0)`;
      }
      animId = requestAnimationFrame(renderPlayhead);
    };
    animId = requestAnimationFrame(renderPlayhead);
    return () => cancelAnimationFrame(animId);
  }, [pixelsPerBeat, audioEngine]);

  // Keyboard shortcuts for clip selection (Split Ctrl+E, Delete, Escape)
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'Escape') {
        setSelection(null);
        setSelectedClip(null);
        return;
      }
      if (!selection) return;

      if ((e.ctrlKey || e.metaKey) && (e.key === 'e' || e.key === 'E')) {
        e.preventDefault();
        onSplitSelectionInPlace?.(selection);
        setSelection(null);
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        onDeleteClipSelection?.(selection);
        setSelection(null);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [selection, onSplitSelectionInPlace, onDeleteClipSelection]);

  // Handle Mouse Move / Up for Whole Clip Drag, Portion Selection, Selection Drag, and Edge Resizing
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (scrollContainerRef.current && e.clientX > window.innerWidth - 80) {
        scrollContainerRef.current.scrollLeft += 16;
      }

      if (draggingClip) {
        const deltaX = e.clientX - draggingClip.startX;
        const deltaY = e.clientY - draggingClip.startY;
        const movedEnough = draggingClip.hasMoved || Math.abs(deltaX) > 4 || Math.abs(deltaY) > 4;
        const nextBeat = snapBeatToGrid(
          Math.max(0, draggingClip.initialStartBeat + deltaX / pixelsPerBeat),
          gridStepBeats
        );
        const targetTrackId = getDropTargetAtPoint(e.clientX, e.clientY, draggingClip.sourceTrackId);

        if (nextBeat + draggingClip.durationBeats >= (totalBars - 8) * 4) {
          setExtraTimelineBars((prev) => prev + 16);
        }

        setDraggingClip((prev) =>
          prev
            ? {
                ...prev,
                hasMoved: movedEnough,
                targetStartBeat: nextBeat,
                targetTrackId,
              }
            : null
        );
      } else if (draggingSelection) {
        const deltaX = e.clientX - draggingSelection.startX;
        const deltaY = e.clientY - draggingSelection.startY;
        const movedEnough = draggingSelection.hasMoved || Math.abs(deltaX) > 4 || Math.abs(deltaY) > 4;
        const cursorBeat = getBeatAtClientX(e.clientX);
        const rawTargetBeat = Math.max(0, cursorBeat - draggingSelection.anchorOffsetBeat);
        const targetStartBeat = snapBeatToGrid(rawTargetBeat, gridStepBeats);
        const targetTrackId = getDropTargetAtPoint(
          e.clientX,
          e.clientY,
          draggingSelection.selection.trackId
        );

        const dur = draggingSelection.selection.endBeat - draggingSelection.selection.startBeat;
        if (targetStartBeat + dur >= (totalBars - 8) * 4) {
          setExtraTimelineBars((prev) => prev + 16);
        }

        setDraggingSelection((prev) =>
          prev
            ? {
                ...prev,
                hasMoved: movedEnough,
                targetStartBeat,
                targetTrackId,
              }
            : null
        );
      } else if (selectingRange) {
        const clipLen = Math.max(0.05, selectingRange.clipEnd - selectingRange.clipStart);
        const selStep = clipLen < gridStepBeats ? 0.25 : gridStepBeats;
        const currentBeatVal = snapBeatToGrid(getBeatAtClientX(e.clientX), selStep);
        const clampedCurrent = Math.max(
          selectingRange.clipStart,
          Math.min(selectingRange.clipEnd, currentBeatVal)
        );
        const rawStart = Math.min(selectingRange.anchorBeat, clampedCurrent);
        const rawEnd = Math.max(selectingRange.anchorBeat, clampedCurrent);
        const movedEnough =
          selectingRange.hasMoved || Math.abs(e.clientX - selectingRange.startX) > 4;

        setSelectingRange((prev) => (prev ? { ...prev, hasMoved: movedEnough } : null));

        if (movedEnough && rawEnd - rawStart >= Math.min(0.125, selStep * 0.5)) {
          setSelection({
            trackId: selectingRange.trackId,
            clipId: selectingRange.clipId,
            clipKind: selectingRange.clipKind,
            startBeat: rawStart,
            endBeat: rawEnd,
          });
        }
      } else if (resizingClip) {
        const deltaX = e.clientX - resizingClip.startX;
        const signedDelta = Math.round(deltaX / (pixelsPerBeat * gridStepBeats)) * gridStepBeats;
        const resizeTrack = tracks.find((t) => t.id === resizingClip.trackId);
        const laneClips: Array<{ id: string; startBeat: number; durationBeats: number }> = resizeTrack
          ? resizingClip.clipKind === 'audio'
            ? getTrackAudioClips(resizeTrack)
            : getTrackMidiClips(resizeTrack)
          : [];

        if (resizingClip.edge === 'right') {
          const desiredDur = Math.max(0.25, resizingClip.initialDurationBeats + signedDelta);
          const contacted = findContactedResizeNeighbors(
            laneClips,
            resizingClip.clipId,
            'right',
            resizingClip.initialStartBeat,
            desiredDur,
            resizingClip.initialStartBeat,
            resizingClip.initialDurationBeats
          );
          const clamped = clampClipResizeBounds(
            laneClips,
            resizingClip.clipId,
            'right',
            resizingClip.initialStartBeat,
            desiredDur
          );
          const nextDur = clamped.durationBeats;
          if (resizingClip.initialStartBeat + nextDur >= (totalBars - 8) * 4) {
            setExtraTimelineBars((prev) => prev + 16);
          }
          let computedTrimEnd: number | undefined;
          if (resizingClip.clipKind === 'audio' && resizingClip.initialDurationBeats > 0) {
            const trimSpan = resizingClip.initialTrimEnd - resizingClip.initialTrimStart;
            const ratio = nextDur / resizingClip.initialDurationBeats;
            computedTrimEnd = Math.max(
              resizingClip.initialTrimStart + 0.02,
              Math.min(1, resizingClip.initialTrimStart + trimSpan * ratio)
            );
            onResizeClip?.(
              resizingClip.trackId,
              resizingClip.clipId,
              'audio',
              resizingClip.initialStartBeat,
              nextDur,
              resizingClip.initialTrimStart,
              computedTrimEnd
            );
          } else {
            onResizeClip?.(
              resizingClip.trackId,
              resizingClip.clipId,
              resizingClip.clipKind,
              resizingClip.initialStartBeat,
              nextDur
            );
          }
          setResizingClip((prev) =>
            prev
              ? {
                  ...prev,
                  pendingStartBeat: resizingClip.initialStartBeat,
                  pendingDurationBeats: desiredDur,
                  pendingTrimStart: resizingClip.initialTrimStart,
                  pendingTrimEnd: computedTrimEnd,
                  contactedClipIds: contacted.map((c) => c.id),
                }
              : null
          );
        } else {
          const maxStart = resizingClip.initialStartBeat + resizingClip.initialDurationBeats - 0.25;
          const rawStart = Math.max(0, Math.min(maxStart, resizingClip.initialStartBeat + signedDelta));
          const rawDur = Math.max(
            0.25,
            resizingClip.initialDurationBeats - (rawStart - resizingClip.initialStartBeat)
          );
          const contacted = findContactedResizeNeighbors(
            laneClips,
            resizingClip.clipId,
            'left',
            rawStart,
            rawDur,
            resizingClip.initialStartBeat,
            resizingClip.initialDurationBeats
          );
          const clamped = clampClipResizeBounds(
            laneClips,
            resizingClip.clipId,
            'left',
            rawStart,
            rawDur
          );
          const nextStart = clamped.startBeat;
          const nextDur = clamped.durationBeats;

          let computedTrimStart: number | undefined;
          if (resizingClip.clipKind === 'audio' && resizingClip.initialDurationBeats > 0) {
            const trimSpan = resizingClip.initialTrimEnd - resizingClip.initialTrimStart;
            const startShiftFrac = (nextStart - resizingClip.initialStartBeat) / resizingClip.initialDurationBeats;
            computedTrimStart = Math.max(
              0,
              Math.min(resizingClip.initialTrimEnd - 0.02, resizingClip.initialTrimStart + startShiftFrac * trimSpan)
            );
            onResizeClip?.(
              resizingClip.trackId,
              resizingClip.clipId,
              'audio',
              nextStart,
              nextDur,
              computedTrimStart,
              resizingClip.initialTrimEnd
            );
          } else {
            onResizeClip?.(
              resizingClip.trackId,
              resizingClip.clipId,
              resizingClip.clipKind,
              nextStart,
              nextDur
            );
          }
          setResizingClip((prev) =>
            prev
              ? {
                  ...prev,
                  pendingStartBeat: rawStart,
                  pendingDurationBeats: rawDur,
                  pendingTrimStart: computedTrimStart,
                  pendingTrimEnd: resizingClip.initialTrimEnd,
                  contactedClipIds: contacted.map((c) => c.id),
                }
              : null
          );
        }
      }
    };

    const handleMouseUp = () => {
      if (draggingClip) {
        if (draggingClip.hasMoved) {
          onMoveClip?.(
            draggingClip.sourceTrackId,
            draggingClip.clipId,
            draggingClip.clipKind,
            draggingClip.targetTrackId,
            draggingClip.targetStartBeat
          );
        } else {
          setSelectedClip({
            trackId: draggingClip.sourceTrackId,
            clipId: draggingClip.clipId,
            clipKind: draggingClip.clipKind,
            startBeat: draggingClip.initialStartBeat,
            durationBeats: draggingClip.durationBeats,
            name: draggingClip.clipName,
          });
        }
        setDraggingClip(null);
      }

      if (draggingSelection) {
        if (draggingSelection.hasMoved) {
          onExtractSelection?.(
            draggingSelection.selection,
            draggingSelection.targetTrackId,
            draggingSelection.targetStartBeat,
            draggingSelection.altCopy
          );
          setSelection(null);
        }
        setDraggingSelection(null);
      }

      if (selectingRange) {
        if (!selectingRange.hasMoved) {
          setSelection(null);
          setSelectedClip({
            trackId: selectingRange.trackId,
            clipId: selectingRange.clipId,
            clipKind: selectingRange.clipKind,
            startBeat: selectingRange.clipStart,
            durationBeats: selectingRange.clipEnd - selectingRange.clipStart,
            name: selectingRange.clipName,
          });
        } else {
          setSelectedClip({
            trackId: selectingRange.trackId,
            clipId: selectingRange.clipId,
            clipKind: selectingRange.clipKind,
            startBeat: selectingRange.clipStart,
            durationBeats: selectingRange.clipEnd - selectingRange.clipStart,
            name: selectingRange.clipName,
          });
        }
        setSelectingRange(null);
      }

      if (resizingClip) {
        onCommitClipResize?.(
          resizingClip.trackId,
          resizingClip.clipId,
          resizingClip.clipKind,
          resizingClip.edge,
          resizingClip.pendingStartBeat,
          resizingClip.pendingDurationBeats,
          resizingClip.initialStartBeat,
          resizingClip.initialDurationBeats,
          resizingClip.pendingTrimStart,
          resizingClip.pendingTrimEnd
        );
        setResizingClip(null);
      }
    };

    if (draggingClip || draggingSelection || selectingRange || resizingClip) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [
    draggingClip,
    draggingSelection,
    selectingRange,
    resizingClip,
    pixelsPerBeat,
    gridStepBeats,
    totalBars,
    getBeatAtClientX,
    getDropTargetAtPoint,
    onMoveClip,
    onExtractSelection,
    onResizeClip,
    onCommitClipResize,
    tracks,
  ]);

  // Track Vertical Height Resizing
  const handleStartResizeTrack = (e: React.MouseEvent, trackId: string, currentH: number) => {
    e.preventDefault();
    e.stopPropagation();
    setResizingTrack({
      trackId,
      startY: e.clientY,
      startHeight: currentH,
    });
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!resizingTrack) return;
      const deltaY = e.clientY - resizingTrack.startY;
      const nextH = Math.max(52, Math.min(260, Math.round(resizingTrack.startHeight + deltaY)));
      onUpdateTrack(resizingTrack.trackId, { trackHeight: nextH });
    };

    const handleMouseUp = () => {
      if (resizingTrack) setResizingTrack(null);
    };

    if (resizingTrack) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [resizingTrack, onUpdateTrack]);

  // Sync Overview Lens & Visible Window with Timeline Scroll
  const updateViewportLens = useCallback(() => {
    if (!scrollContainerRef.current) return;
    const container = scrollContainerRef.current;
    const scrollLeft = container.scrollLeft;
    const visibleWidth = Math.max(100, container.clientWidth - (isTrackControlsMinimized ? 36 : 256));

    setScrollLeftPx(scrollLeft);
    setViewportWidthPx(visibleWidth);

    const leftNorm = Math.max(0, Math.min(1, scrollLeft / Math.max(1, timelinePixelWidth)));
    const widthNorm = Math.max(0.02, Math.min(1, visibleWidth / Math.max(1, timelinePixelWidth)));

    setViewportLens({ leftNorm, widthNorm });
  }, [timelinePixelWidth, isTrackControlsMinimized]);

  useEffect(() => {
    updateViewportLens();
    window.addEventListener('resize', updateViewportLens);
    return () => window.removeEventListener('resize', updateViewportLens);
  }, [updateViewportLens]);

  const handleOverviewMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!overviewRef.current || !scrollContainerRef.current) return;
    const rect = overviewRef.current.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickNorm = Math.max(0, Math.min(1, clickX / rect.width));

    const lensLeft = viewportLens.leftNorm * rect.width;
    const lensRight = (viewportLens.leftNorm + viewportLens.widthNorm) * rect.width;

    if (clickX >= lensLeft && clickX <= lensRight) {
      setIsDraggingLens(true);
      setLensDragStartX(e.clientX);
      setLensInitialLeftNorm(viewportLens.leftNorm);
    } else {
      const targetLeftNorm = Math.max(
        0,
        Math.min(1 - viewportLens.widthNorm, clickNorm - viewportLens.widthNorm / 2)
      );
      scrollContainerRef.current.scrollLeft = targetLeftNorm * timelinePixelWidth;
      const targetBeat = clickNorm * safeTotalBars * 4;
      onScrubTimeline(targetBeat);
      setIsDraggingLens(true);
      setLensDragStartX(e.clientX);
      setLensInitialLeftNorm(targetLeftNorm);
    }
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDraggingLens || !overviewRef.current || !scrollContainerRef.current) return;
      const rect = overviewRef.current.getBoundingClientRect();
      const deltaX = e.clientX - lensDragStartX;
      const deltaNorm = deltaX / rect.width;

      const newLeftNorm = Math.max(
        0,
        Math.min(1 - viewportLens.widthNorm, lensInitialLeftNorm + deltaNorm)
      );

      scrollContainerRef.current.scrollLeft = newLeftNorm * timelinePixelWidth;
    };

    const handleMouseUp = () => {
      if (isDraggingLens) setIsDraggingLens(false);
    };

    if (isDraggingLens) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDraggingLens, lensDragStartX, lensInitialLeftNorm, viewportLens.widthNorm, timelinePixelWidth]);

  // Ruler click-to-play, 2D hold-drag (vertical zoom + horizontal slide), & top-strip drag-to-loop
  const handleRulerMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickedBeat = Math.max(0, (e.clientX - rect.left) / pixelsPerBeat);

    if (e.shiftKey || e.clientY - rect.top < 12) {
      setIsSelectingLoop(true);
      setDragStartBeat(clickedBeat);
      onSetLoopRange?.(clickedBeat, clickedBeat + 4);
    } else {
      const scrollRect = scrollContainerRef.current?.getBoundingClientRect();
      const pointerOffsetX = scrollRect ? e.clientX - scrollRect.left : 0;
      setRulerInteract({
        startX: e.clientX,
        startY: e.clientY,
        startZoom: pixelsPerBar,
        clickedBeat,
        pointerOffsetX,
        hasDragged: false,
      });
    }
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (isSelectingLoop) {
        const currentBeatVal = getBeatAtClientX(e.clientX);
        const start = Math.min(dragStartBeat, currentBeatVal);
        const end = Math.max(dragStartBeat, currentBeatVal);

        if (onSetLoopRange && Math.abs(end - start) >= 0.5) {
          onSetLoopRange(Math.floor(start * 2) / 2, Math.ceil(end * 2) / 2);
        }
        return;
      }

      if (rulerInteract) {
        const dx = e.clientX - rulerInteract.startX;
        const dy = e.clientY - rulerInteract.startY;
        if (Math.abs(dx) >= 4 || Math.abs(dy) >= 4 || rulerInteract.hasDragged) {
          if (!rulerInteract.hasDragged) {
            setRulerInteract((prev) => (prev ? { ...prev, hasDragged: true } : prev));
          }
          const nextZoom = Math.round(
            computeDragZoomLevel({
              startZoom: rulerInteract.startZoom,
              deltaY: dy,
              minZoom: MIN_PX_PER_BAR,
              maxZoom: MAX_PX_PER_BAR,
              sensitivity: 0.015,
            })
          );
          const nextPixelsPerBeat = nextZoom / 4;
          const targetScrollLeft = Math.max(
            0,
            rulerInteract.clickedBeat * nextPixelsPerBeat - rulerInteract.pointerOffsetX - dx
          );
          pendingScrollLeftRef.current = targetScrollLeft;
          setPixelsPerBar(nextZoom);
          if (scrollContainerRef.current) {
            scrollContainerRef.current.scrollLeft = targetScrollLeft;
            setScrollLeftPx(scrollContainerRef.current.scrollLeft);
          }
        }
      }
    };

    const handleMouseUp = () => {
      if (isSelectingLoop) setIsSelectingLoop(false);
      if (rulerInteract) {
        if (!rulerInteract.hasDragged) {
          if (onPlayFromBeat) {
            onPlayFromBeat(rulerInteract.clickedBeat);
          } else {
            onScrubTimeline(rulerInteract.clickedBeat);
          }
        }
        setRulerInteract(null);
      }
    };

    if (isSelectingLoop || rulerInteract) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [
    isSelectingLoop,
    dragStartBeat,
    rulerInteract,
    getBeatAtClientX,
    onSetLoopRange,
    onPlayFromBeat,
    onScrubTimeline,
  ]);

  // Unified Drop Handler for ANY track lane OR empty bottom space
  const handleDropOnTarget = async (
    e: React.DragEvent<HTMLDivElement>,
    targetTrackId: string | '__new__'
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverTarget(null);

    const rawBeat = getBeatAtClientX(e.clientX);
    const dropBeat = snapBeatToGrid(rawBeat, gridStepBeats);

    // 1. OS / Desktop audio file dropped (MP3, WAV, OGG, FLAC, M4A, AAC)
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const file = e.dataTransfer.files[0];
      if (
        file &&
        (file.type.startsWith('audio/') || /\.(mp3|wav|ogg|flac|m4a|aac)$/i.test(file.name))
      ) {
        await onDropAssetOnTrack?.(targetTrackId, dropBeat, { kind: 'file', file });
        return;
      }
    }

    // 2. Studio Browser JSON payload (Instrument, Sample, or My Library User Sample)
    const jsonStr = e.dataTransfer.getData('application/json');
    if (jsonStr) {
      try {
        const parsed = JSON.parse(jsonStr);
        if (parsed?.dragKind === 'instrument') {
          await onDropAssetOnTrack?.(targetTrackId, dropBeat, {
            kind: 'instrument',
            instrumentPreset: parsed,
          });
          return;
        }
        if (parsed?.dragKind === 'userSample' || parsed?.category === 'User Custom') {
          await onDropAssetOnTrack?.(targetTrackId, dropBeat, {
            kind: 'userSample',
            userSample: parsed,
          });
          return;
        }
        if (parsed && parsed.name) {
          await onDropAssetOnTrack?.(targetTrackId, dropBeat, {
            kind: 'sample',
            sampleItem: parsed,
          });
          return;
        }
      } catch {
        // ignore JSON parse issues
      }
    }

    // 3. VST Effect drop
    const vstId = e.dataTransfer.getData('vst-id') || e.dataTransfer.getData('text/plain');
    if (vstId && onDropVstEffect && targetTrackId !== '__new__') {
      onDropVstEffect(targetTrackId, vstId);
    }
  };

  // Cycle Grid Division narrower/wider (Ableton Ctrl+1 / Ctrl+2 feel)
  const stepGridDivision = (dir: -1 | 1) => {
    const order: GridDivision[] = ['1bar', '1/2', '1/4', '1/8', '1/16', '1/32'];
    const currentEffective: GridDivision =
      gridDivision === 'adaptive'
        ? gridStepBeats >= 4
          ? '1bar'
          : gridStepBeats >= 2
          ? '1/2'
          : gridStepBeats >= 1
          ? '1/4'
          : gridStepBeats >= 0.5
          ? '1/8'
          : '1/16'
        : gridDivision;
    const idx = order.indexOf(currentEffective);
    const nextIdx = Math.max(0, Math.min(order.length - 1, idx + dir));
    setGridDivision(order[nextIdx]);
  };

  // Render precise MIDI notes preview for a single MidiClipData
  const renderMidiClipNotes = (track: Track, clip: MidiClipData, laneHeightPx: number) => {
    const clipNotes = getNotesInClip(track.notes || [], clip);
    if (clipNotes.length === 0) {
      return (
        <div className="h-full flex items-center justify-center text-[8px] font-mono text-[#6c7d74] italic pointer-events-none">
          Double-click to write notes
        </div>
      );
    }

    const isDrum = track.type !== 'audio' && track.instrumentType === 'drums';
    const pitches = clipNotes.map((n) => n.pitch);
    const lo = Math.min(...pitches);
    const hi = Math.max(...pitches);
    const span = isDrum ? Math.max(4, hi - lo + 2) : Math.max(12, hi - lo + 4);
    const center = (lo + hi) / 2;
    const minP = Math.floor(center - span / 2);
    const maxP = Math.ceil(center + span / 2);

    const noteH = isDrum
      ? Math.max(4, Math.min(8, Math.floor((laneHeightPx - 16) / Math.max(4, span))))
      : Math.max(3, Math.min(7, Math.floor((laneHeightPx - 14) / Math.max(8, maxP - minP))));

    return (
      <>
        {clipNotes.map((n) => {
          const clampedStart = Math.max(clip.startBeat, n.startBeat);
          const clampedEnd = Math.min(clip.startBeat + clip.durationBeats, n.startBeat + n.durationBeats);
          if (clampedEnd <= clampedStart) return null;

          const relBeat = clampedStart - clip.startBeat;
          const relDur = clampedEnd - clampedStart;
          const noteLeft = relBeat * pixelsPerBeat;
          const noteWidth = Math.max(2, relDur * pixelsPerBeat - 0.5);

          const norm = (n.pitch - minP) / Math.max(1, maxP - minP);
          const topPct = Math.max(4, Math.min(86, (1 - norm) * 80 + 5));
          let color = track.color;
          if (isDrum) {
            const padIdx = Math.max(0, Math.min(15, n.pitch - 36));
            color = track.drumPads?.[padIdx]?.color || track.color;
          }

          const opacity = 0.6 + 0.4 * ((n.velocity ?? 100) / 127);

          return (
            <div
              key={n.id}
              className="absolute rounded-[1px] pointer-events-none"
              style={{
                left: `${noteLeft}px`,
                width: `${noteWidth}px`,
                top: `${topPct}%`,
                height: `${noteH}px`,
                backgroundColor: color,
                opacity,
                boxShadow: '0 0 1px rgba(0,0,0,0.65)',
              }}
            />
          );
        })}
      </>
    );
  };

  return (
    <div className="flex-1 flex flex-col bg-[#141716] overflow-hidden select-none text-[#d6ded9] min-w-0">
      {/* 1. ABLETON ARRANGEMENT OVERVIEW BAR + GRID DENSITY + ZOOM */}
      <div className="h-7 bg-[#111413] border-b border-[#252c28] flex items-center px-2 shrink-0 relative select-none gap-2 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-1.5 text-[9px] font-mono text-[#6c7d74] shrink-0">
          <MoveHorizontal className="w-3 h-3 text-[#57d99f]" />
          <span className="hidden lg:inline uppercase font-bold tracking-wider">Overview</span>
        </div>

        {/* Overview Scrubber Canvas */}
        <div
          ref={overviewRef}
          onMouseDown={handleOverviewMouseDown}
          className="flex-1 min-w-[100px] h-3.5 bg-[#171b19] border border-[#232b27] rounded-xs relative cursor-pointer overflow-hidden"
          title="Drag lens or click to navigate arrangement"
        >
          <div className="absolute inset-0 flex flex-col justify-around py-0.5 opacity-40 pointer-events-none">
            {tracks.slice(0, 4).map((t) => (
              <div
                key={t.id}
                className="h-0.5 mx-0.5 rounded-full"
                style={{ backgroundColor: t.color, width: t.notes.length > 0 ? '70%' : '50%' }}
              />
            ))}
          </div>
          {isLooping && (
            <div
              className="absolute top-0 bottom-0 bg-[#57d99f]/30 border-x border-[#57d99f] pointer-events-none"
              style={{
                left: `${(loopStartBeat / (safeTotalBars * 4)) * 100}%`,
                width: `${((loopEndBeat - loopStartBeat) / (safeTotalBars * 4)) * 100}%`,
              }}
            />
          )}
          <div
            className="absolute top-0 bottom-0 w-0.5 bg-[#57d99f] pointer-events-none z-10"
            style={{ left: `${(currentBeat / (safeTotalBars * 4)) * 100}%` }}
          />
          <div
            className={`absolute top-0 bottom-0 rounded-xs transition-colors cursor-grab active:cursor-grabbing border-y border-x border-[#57d99f] ${
              isDraggingLens
                ? 'bg-[#57d99f]/35 shadow-sm shadow-[#57d99f]/40'
                : 'bg-[#57d99f]/20 hover:bg-[#57d99f]/28'
            }`}
            style={{
              left: `${viewportLens.leftNorm * 100}%`,
              width: `${viewportLens.widthNorm * 100}%`,
            }}
          />
        </div>

        {/* Ableton-style Grid Line Density Selector */}
        <div
          data-testid="timeline-grid-controls"
          className="flex items-center gap-0.5 bg-[#131715] px-1 py-0.5 rounded border border-[#232b26] text-[8.5px] font-mono shrink-0"
        >
          <span className="text-[#6c7d74] px-0.5">Grid:</span>
          <button
            onClick={() => stepGridDivision(-1)}
            className="px-1 text-[#8e9e95] hover:text-[#57d99f] font-bold"
            title="Wider Grid (Fewer Lines)"
          >
            -
          </button>
          {GRID_DIVISIONS.map((g) => (
            <button
              key={g.id}
              onClick={() => setGridDivision(g.id)}
              data-testid={`grid-btn-${g.id}`}
              className={`px-1 py-0.2 rounded transition-colors ${
                gridDivision === g.id
                  ? 'bg-[#57d99f] text-stone-950 font-bold'
                  : 'text-[#8e9e95] hover:text-white'
              }`}
              title={`Snap & Draw Timeline Grid Lines: ${g.label}`}
            >
              {g.label}
            </button>
          ))}
          <button
            onClick={() => stepGridDivision(1)}
            className="px-1 text-[#8e9e95] hover:text-[#57d99f] font-bold"
            title="Narrower Grid (More Lines)"
          >
            +
          </button>
        </div>

        {/* Zoom Slider (Exponential 40px .. 262,144px per bar for sample-accurate flat waveform detail) */}
        <div className="flex items-center gap-1 bg-[#131715] px-1.5 py-0.5 rounded border border-[#232b26] text-[8.5px] font-mono shrink-0">
          <span className="text-[#6c7d74]">Zoom:</span>
          <button
            onClick={() => setPixelsPerBar((p) => Math.max(MIN_PX_PER_BAR, Math.round(p * 0.7)))}
            className="px-1 text-[#8e9e95] hover:text-[#57d99f] font-bold"
            title="Zoom Out"
          >
            -
          </button>
          <input
            type="range"
            aria-label="Timeline Zoom"
            data-testid="timeline-zoom-slider"
            min={0}
            max={1000}
            step={5}
            value={Math.round(
              (Math.log(Math.max(MIN_PX_PER_BAR, Math.min(MAX_PX_PER_BAR, pixelsPerBar)) / MIN_PX_PER_BAR) /
                Math.log(MAX_PX_PER_BAR / MIN_PX_PER_BAR)) *
                1000
            )}
            onChange={(e) => {
              const t = Number(e.target.value) / 1000;
              setPixelsPerBar(
                Math.round(MIN_PX_PER_BAR * Math.pow(MAX_PX_PER_BAR / MIN_PX_PER_BAR, t))
              );
            }}
            className="w-20 h-1 bg-[#232b26] rounded appearance-none cursor-pointer accent-[#57d99f]"
            title="Slide to zoom up to individual sample curves (or hold & drag down/left-right on the top ruler)"
          />
          <button
            onClick={() => setPixelsPerBar((p) => Math.min(MAX_PX_PER_BAR, Math.round(p * 1.45)))}
            className="px-1 text-[#8e9e95] hover:text-[#57d99f] font-bold"
            title="Zoom In"
          >
            +
          </button>
          <span className="text-[7.5px] text-[#57d99f] w-10 text-right font-bold">
            {pixelsPerBar >= 1000 ? `${(pixelsPerBar / 1000).toFixed(1)}k` : `${pixelsPerBar}`}
          </span>
        </div>

        {/* Ruler Mode */}
        <div className="hidden md:flex items-center bg-[#131715] p-0.5 rounded border border-[#232b26] text-[8px] font-mono shrink-0">
          {(['both', 'seconds', 'bars'] as const).map((m) => (
            <button
              key={m}
              onClick={() => setRulerMode(m)}
              className={`px-1.5 py-0.2 rounded transition-colors ${
                rulerMode === m ? 'bg-[#57d99f] text-stone-950 font-bold' : 'text-[#7e8f86]'
              }`}
            >
              {m === 'both' ? 'Bar+Sec' : m === 'seconds' ? 'Secs' : 'Bars'}
            </button>
          ))}
        </div>

        <button
          onClick={() => setExtraTimelineBars((b) => b + 32)}
          className="px-1.5 py-0.5 rounded bg-[#1c2420] hover:bg-[#25332c] border border-[#2c3d33] text-[#57d99f] text-[8px] font-mono font-bold shrink-0"
        >
          +32 Bars
        </button>
      </div>

      {/* Active Selection / Selected Clip Floating Action Strip */}
      {(selection || selectedClip) && (
        <div
          data-testid="clip-selection-bar"
          className="h-7 bg-[#17231d] border-b border-[#2e483b] px-3 flex items-center justify-between text-[10px] font-mono text-[#a5b5ad] shrink-0"
        >
          <div className="flex items-center gap-2 truncate">
            <span className="px-1.5 py-0.2 rounded bg-[#57d99f] text-stone-950 font-bold shrink-0">
              {selection ? 'Selected Portion' : `Clip: ${selectedClip?.name}`}
            </span>
            {selection ? (
              <span className="shrink-0">
                Beats {selection.startBeat.toFixed(2)} – {selection.endBeat.toFixed(2)} (
                {(selection.endBeat - selection.startBeat).toFixed(2)}b)
              </span>
            ) : (
              selectedClip && (
                <span className="shrink-0">
                  Beats {selectedClip.startBeat.toFixed(2)} –{' '}
                  {(selectedClip.startBeat + selectedClip.durationBeats).toFixed(2)} (
                  {selectedClip.durationBeats.toFixed(2)}b)
                </span>
              )
            )}
            <span className="text-[#57d99f] hidden lg:inline truncate">
              {selection
                ? '• Drag highlighted region anywhere to separate, or Render in Place directly as audio'
                : '• Click Render in Place to bounce this clip directly into an audio waveform track'}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {onRenderClipInPlace && (
              <button
                data-testid="render-clip-in-place-btn"
                disabled={isRenderingClip}
                onClick={() => {
                  const activeTarget: RenderClipInPlaceTarget | null = selection
                    ? {
                        trackId: selection.trackId,
                        clipId: selection.clipId,
                        clipKind: selection.clipKind,
                        startBeat: selection.startBeat,
                        endBeat: selection.endBeat,
                      }
                    : selectedClip
                    ? {
                        trackId: selectedClip.trackId,
                        clipId: selectedClip.clipId,
                        clipKind: selectedClip.clipKind,
                        startBeat: selectedClip.startBeat,
                        endBeat: selectedClip.startBeat + selectedClip.durationBeats,
                      }
                    : null;
                  if (activeTarget) handleTriggerRenderInPlace(activeTarget);
                }}
                className="px-2.5 py-0.5 rounded bg-[#57d99f] hover:bg-[#72e4b0] text-stone-950 font-bold flex items-center gap-1 transition-colors disabled:opacity-50"
                title="Bounce selected clip directly in place as a real stereo PCM audio clip (Ctrl+Z to undo)"
              >
                <FileAudio className="w-3 h-3" />
                <span>{isRenderingClip ? 'Rendering...' : 'Render in Place'}</span>
              </button>
            )}
            {selection && (
              <>
                <button
                  onClick={() => {
                    onSplitSelectionInPlace?.(selection);
                    setSelection(null);
                  }}
                  className="px-2 py-0.5 rounded bg-[#23352c] hover:bg-[#57d99f] hover:text-stone-950 text-[#57d99f] font-bold flex items-center gap-1 transition-colors"
                  title="Isolate / Split selected portion into separate clips (Ctrl+E)"
                >
                  <Scissors className="w-3 h-3" />
                  <span>Separate (Ctrl+E)</span>
                </button>
                <button
                  onClick={() => {
                    onDeleteClipSelection?.(selection);
                    setSelection(null);
                  }}
                  className="px-2 py-0.5 rounded bg-[#2b1a1c] hover:bg-red-500 hover:text-white text-red-300 font-bold transition-colors"
                >
                  Delete Slice
                </button>
              </>
            )}
            <button
              onClick={() => {
                setSelection(null);
                setSelectedClip(null);
              }}
              className="px-1.5 py-0.5 rounded text-[#7e8f86] hover:text-white"
              title="Clear Selection"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* 2. MAIN TIMELINE SCROLL CONTAINER */}
      <div
        ref={scrollContainerRef}
        onScroll={updateViewportLens}
        className="flex-1 overflow-x-auto overflow-y-auto relative min-h-0"
      >
        <div
          className="flex flex-col relative min-h-full"
          style={{
            width: `${timelinePixelWidth + (isTrackControlsMinimized ? 36 : 256)}px`,
            minWidth: '100%',
          }}
        >
          {/* HEADER ROW: Ruler + Sticky Right Controls Header */}
          <div className="flex h-9 bg-[#181c1a] border-b border-[#252c28] sticky top-0 z-30 shrink-0">
            <div
              data-testid="timeline-ruler"
              data-pixels-per-bar={pixelsPerBar}
              onMouseDown={handleRulerMouseDown}
              className={`h-full relative select-none shrink-0 ${
                rulerInteract?.hasDragged ? 'cursor-grabbing' : 'cursor-pointer'
              }`}
              style={{ width: `${timelinePixelWidth}px` }}
              title="Click anywhere to play from that beat • Hold & drag left/right to slide or up/down to zoom • Drag top strip for loop"
            >
              <div className="absolute top-0 left-0 right-0 h-3 bg-[#131615] border-b border-[#232926] z-10">
                {isLooping && (
                  <div
                    className="absolute top-0 bottom-0 bg-[#57d99f] rounded-xs z-20 flex items-center justify-between px-1 cursor-grab"
                    style={{ left: `${loopStartX}px`, width: `${loopWidth}px` }}
                  >
                    <span className="text-[8px] font-bold text-stone-950 font-mono">[</span>
                    <span className="text-[8px] font-bold text-stone-950 font-mono uppercase">LOOP</span>
                    <span className="text-[8px] font-bold text-stone-950 font-mono">]</span>
                  </div>
                )}
              </div>

              <div
                ref={rulerPlayheadRef}
                className="absolute top-2 w-0 h-0 border-l-[4px] border-l-transparent border-r-[4px] border-r-transparent border-t-[6px] border-t-[#57d99f] z-30 pointer-events-none -translate-x-1/2 will-change-transform"
                style={{ left: 0, transform: `translate3d(${playheadX}px, 0, 0)` }}
              />

              <div className="relative h-full pt-3 overflow-hidden">
                {Array.from({ length: Math.max(0, visBarEnd - visBarStart + 1) }).map((_, idx) => {
                  const barIdx = visBarStart + idx;
                  const barNum = barIdx + 1;
                  const isMajor = barNum % 4 === 1;
                  const barSecExact = ((barIdx * 4) / (bpm || 120)) * 60;
                  const barSeconds = Math.round(barSecExact);
                  const minutes = Math.floor(barSeconds / 60);
                  const secs = barSeconds % 60;
                  const timeString = `${minutes}:${secs < 10 ? '0' : ''}${secs}`;

                  return (
                    <div
                      key={barIdx}
                      className="absolute top-3 bottom-0 border-r border-[#222825] flex flex-col justify-end pb-0.5 pl-1.5 font-mono text-[#6c7d74]"
                      style={{ left: `${barIdx * pixelsPerBar}px`, width: `${pixelsPerBar}px` }}
                    >
                      {(rulerMode === 'both' || rulerMode === 'bars') && (
                        <span className={isMajor ? 'font-bold text-[#8e9e95] text-[10px]' : 'text-[8.5px] opacity-60'}>
                          {barNum}
                        </span>
                      )}
                      {(rulerMode === 'both' || rulerMode === 'seconds') && (
                        <span className="text-[7.5px] text-[#57d99f]/90 leading-none font-bold">
                          {pixelsPerBar >= 110 ? `${barSecExact.toFixed(1)}s` : timeString}
                        </span>
                      )}
                    </div>
                  );
                })}

                {pixelsPerBar >= 480 && (() => {
                  const secPerBeat = 60 / (bpm || 120);
                  const visStartSec = (scrollLeftPx / Math.max(1, pixelsPerBeat)) * secPerBeat;
                  const visEndSec = ((scrollLeftPx + viewportWidthPx) / Math.max(1, pixelsPerBeat)) * secPerBeat;
                  const subTicks = computeTimelineRulerTicks(visStartSec, visEndSec, 10);
                  return subTicks.map((tick, tIdx) => {
                    const tickBeat = tick.timeSec / secPerBeat;
                    const leftPx = tickBeat * pixelsPerBeat;
                    const barIdx = Math.floor(tickBeat / 4) + 1;
                    const beatInBar = (tickBeat % 4) + 1;
                    return (
                      <div
                        key={`sub-${tIdx}-${tick.timeSec.toFixed(6)}`}
                        className="absolute top-3 bottom-0 border-l border-[#2c3a32] pl-1 flex flex-col justify-end pb-0.5 font-mono pointer-events-none"
                        style={{ left: `${leftPx}px` }}
                      >
                        {(rulerMode === 'both' || rulerMode === 'bars') && (
                          <span className="text-[7.5px] text-[#8e9e95]">
                            {barIdx}.{beatInBar.toFixed(2)}
                          </span>
                        )}
                        {(rulerMode === 'both' || rulerMode === 'seconds') && (
                          <span className="text-[7px] text-[#57d99f] font-bold leading-none">
                            {tick.label}
                          </span>
                        )}
                      </div>
                    );
                  });
                })()}
              </div>
            </div>

            {isTrackControlsMinimized ? (
              <div className="sticky right-0 w-9 border-l border-[#252c28] bg-[#161a18] shrink-0 z-40 shadow-[-4px_0_12px_rgba(0,0,0,0.5)] flex items-center justify-center">
                <button
                  onClick={() => setIsTrackControlsMinimized(false)}
                  className="w-full h-full flex items-center justify-center text-[#7a8c82] hover:text-[#57d99f] transition-colors"
                  title="Expand Track Controls"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="sticky right-0 w-64 border-l border-[#252c28] px-2 flex items-center justify-between text-[10px] font-bold uppercase text-[#7a8c82] bg-[#161a18] shrink-0 z-40 shadow-[-4px_0_12px_rgba(0,0,0,0.5)]">
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setIsTrackControlsMinimized(true)}
                    className="p-1 rounded text-[#7a8c82] hover:text-[#57d99f] hover:bg-[#202522] transition-colors"
                    title="Minimize Track Controls"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                  <span>Track Controls</span>
                </div>
                <div className="flex items-center gap-1 font-mono text-[9px] lowercase">
                  <span className="text-[#5e7066] uppercase text-[8px] mr-0.5 hidden sm:inline">H:</span>
                  {[
                    { label: 'S', h: 54 },
                    { label: 'M', h: 80 },
                    { label: 'L', h: 128 },
                  ].map((z) => (
                    <button
                      key={z.label}
                      onClick={() => {
                        setGlobalTrackHeight(z.h);
                        tracks.forEach((t) => onUpdateTrack(t.id, { trackHeight: z.h }));
                      }}
                      className={`px-1.5 py-0.2 rounded transition-colors uppercase font-bold ${
                        globalTrackHeight === z.h
                          ? 'bg-[#57d99f] text-stone-950'
                          : 'bg-[#222926] text-[#8e9e95] hover:text-white'
                      }`}
                    >
                      {z.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* PLAYHEAD LINE */}
          <div
            ref={timelinePlayheadRef}
            className="absolute top-9 bottom-0 w-0.5 bg-[#57d99f] z-30 pointer-events-none shadow-[0_0_8px_#57d99f] will-change-transform"
            style={{ left: 0, transform: `translate3d(${playheadX}px, 0, 0)` }}
          />

          {/* DYNAMIC ABLETON VERTICAL GRID LINES (Windowed over visible bars for zero DOM lag at extreme zoom) */}
          <div
            ref={timelineCanvasRef}
            data-testid="timeline-grid-overlay"
            data-subdivs-per-bar={subdivsPerBar}
            className="absolute top-9 bottom-0 pointer-events-none z-10 overflow-hidden"
            style={{ width: `${timelinePixelWidth}px` }}
          >
            {Array.from({ length: Math.max(0, visBarEnd - visBarStart + 1) }).map((_, idx) => {
              const barIdx = visBarStart + idx;
              const isMajor = (barIdx + 1) % 4 === 0;
              return (
                <div
                  key={barIdx}
                  className={`absolute top-0 bottom-0 flex ${
                    isMajor ? 'border-r-2 border-[#57d99f]/35' : 'border-r border-[#3b4e43]/75'
                  }`}
                  style={{ left: `${barIdx * pixelsPerBar}px`, width: `${pixelsPerBar}px` }}
                >
                  {subdivsPerBar > 1 &&
                    Array.from({ length: subdivsPerBar }).map((__, subIdx) => {
                      const isLastInBar = subIdx === subdivsPerBar - 1;
                      if (isLastInBar) {
                        return <div key={subIdx} className="h-full flex-1" />;
                      }
                      const beatBoundary =
                        subdivsPerBar >= 4 && (subIdx + 1) % Math.max(1, subdivsPerBar / 4) === 0;
                      return (
                        <div
                          key={subIdx}
                          className={`h-full flex-1 border-r ${
                            beatBoundary ? 'border-[#2f4237]/65' : 'border-[#222f28]/55'
                          }`}
                        />
                      );
                    })}
                </div>
              );
            })}
          </div>

          {/* EMPTY PROJECT DROP ZONE */}
          {tracks.length === 0 && (
            <div
              data-new-track-drop="true"
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
                setDragOverTarget('__new__');
              }}
              onDragLeave={() => setDragOverTarget((c) => (c === '__new__' ? null : c))}
              onDrop={(e) => handleDropOnTarget(e, '__new__')}
              className={`h-64 flex items-center text-center text-[#7e8f86] border-b transition-colors ${
                dragOverTarget === '__new__'
                  ? 'bg-[#192820] border-[#57d99f]'
                  : 'border-[#202723]'
              }`}
            >
              <div className="sticky left-0 w-[min(100%,calc(100vw-300px))] p-6 flex flex-col items-center justify-center">
                <div className="w-12 h-12 rounded-full bg-[#18201b] border border-[#26352b] flex items-center justify-center text-[#57d99f] mb-3">
                  <Sparkles className="w-6 h-6" />
                </div>
                <h3 className="text-sm font-bold text-white mb-1">Clean Blank Project Boot</h3>
                <p className="text-xs text-[#a5b5ad] max-w-md leading-relaxed">
                  Drop any sample, MP3 audio file, or instrument anywhere here to create a track.
                </p>
              </div>
            </div>
          )}

          {/* TRACK ROWS */}
          {tracks.map((track) => {
            const isSelected = track.id === selectedTrackId;
            const trackH = track.trackHeight || globalTrackHeight;
            const isCompact = trackH < 66;
            const audioClips: AudioClipData[] = getTrackAudioClips(track);
            const midiClips: MidiClipData[] = getTrackMidiClips(track);
            const hasBothKinds = audioClips.length > 0 && midiClips.length > 0;
            const isExternalDropHover = dragOverTarget === track.id;
            const isInternalDragTarget =
              (draggingClip?.hasMoved && draggingClip.targetTrackId === track.id) ||
              (draggingSelection?.hasMoved && draggingSelection.targetTrackId === track.id);

            return (
              <div
                key={track.id}
                data-track-row-id={track.id}
                onClick={() => {
                  onSelectTrack(track.id);
                  setSelectedClip(null);
                  setSelection(null);
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  onSelectTrack(track.id);
                  onOpenPianoRoll(track.id, true);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'copy';
                  if (dragOverTarget !== track.id) setDragOverTarget(track.id);
                }}
                onDragLeave={() => {
                  if (dragOverTarget === track.id) setDragOverTarget(null);
                }}
                onDrop={(e) => handleDropOnTarget(e, track.id)}
                className={`border-b flex items-stretch transition-colors cursor-pointer relative select-none ${
                  isExternalDropHover || isInternalDragTarget
                    ? 'bg-[#1c2b23] border-[#57d99f] ring-1 ring-inset ring-[#57d99f]/50'
                    : isSelected
                    ? 'bg-[#1a211d]/90 border-[#2c3731]'
                    : 'bg-[#141716]/80 border-[#1c221f] hover:bg-[#171c19]/90'
                }`}
                style={{ height: `${trackH}px` }}
              >
                {/* Track Timeline Lane */}
                <div
                  className="relative h-full shrink-0 overflow-hidden"
                  style={{ width: `${timelinePixelWidth}px` }}
                >
                  {isLooping && (
                    <div
                      className="absolute top-0 bottom-0 bg-[#57d99f]/5 border-x border-[#57d99f]/20 pointer-events-none z-10"
                      style={{ left: `${loopStartX}px`, width: `${loopWidth}px` }}
                    />
                  )}

                  {/* Ghost preview when dragging a clip or selection onto this lane */}
                  {draggingClip?.hasMoved && draggingClip.targetTrackId === track.id && (
                    <div
                      className={`absolute rounded border-2 border-dashed border-[#57d99f] bg-[#57d99f]/20 pointer-events-none z-30 flex items-center px-2 text-[9px] font-bold text-[#57d99f] ${
                        hasBothKinds
                          ? draggingClip.clipKind === 'audio'
                            ? 'top-1 h-[calc(50%-3px)]'
                            : 'bottom-1 h-[calc(50%-3px)]'
                          : 'top-1 bottom-1'
                      }`}
                      style={{
                        left: `${draggingClip.targetStartBeat * pixelsPerBeat}px`,
                        width: `${Math.max(12, draggingClip.durationBeats * pixelsPerBeat)}px`,
                      }}
                    >
                      Move: {draggingClip.clipName} → Beat {draggingClip.targetStartBeat.toFixed(2)}
                    </div>
                  )}

                  {draggingSelection?.hasMoved && draggingSelection.targetTrackId === track.id && (
                    <div
                      className={`absolute rounded border-2 border-dashed border-[#57d99f] bg-[#57d99f]/25 pointer-events-none z-30 flex items-center px-2 text-[9px] font-bold text-white ${
                        hasBothKinds
                          ? draggingSelection.selection.clipKind === 'audio'
                            ? 'top-1 h-[calc(50%-3px)]'
                            : 'bottom-1 h-[calc(50%-3px)]'
                          : 'top-1 bottom-1'
                      }`}
                      style={{
                        left: `${draggingSelection.targetStartBeat * pixelsPerBeat}px`,
                        width: `${Math.max(
                          8,
                          (draggingSelection.selection.endBeat - draggingSelection.selection.startBeat) *
                            pixelsPerBeat
                        )}px`,
                      }}
                    >
                      Separate Clip → Beat {draggingSelection.targetStartBeat.toFixed(2)}
                    </div>
                  )}

                  {/* AUDIO CLIPS (Supports multiple sliced/independent clips & windowed ultra-zoom waveforms) */}
                  {audioClips.map((clip) => {
                    const clipDur = Math.max(0.05, clip.durationBeats || 4);
                    const clipLeftPx = (clip.startBeat || 0) * pixelsPerBeat;
                    const clipWidth = Math.max(4, clipDur * pixelsPerBeat);
                    const isClipSelected =
                      selection?.trackId === track.id &&
                      selection?.clipId === clip.id &&
                      selection?.clipKind === 'audio';
                    const isWholeClipSelected =
                      selectedClip?.trackId === track.id &&
                      selectedClip?.clipId === clip.id &&
                      selectedClip?.clipKind === 'audio';

                    const selLeftPx = isClipSelected
                      ? Math.max(0, selection!.startBeat - clip.startBeat) * pixelsPerBeat
                      : 0;
                    const selWidthPx = isClipSelected
                      ? Math.max(4, (selection!.endBeat - selection!.startBeat) * pixelsPerBeat)
                      : 0;

                    const isMergeTarget =
                      resizingClip?.trackId === track.id &&
                      resizingClip.clipKind === 'audio' &&
                      (resizingClip.contactedClipIds.includes(clip.id) ||
                        (resizingClip.clipId === clip.id && resizingClip.contactedClipIds.length > 0));

                    // Windowed waveform bounds so 262,144 px/bar stays razor-sharp without browser canvas limits
                    const visStartPx = Math.max(0, scrollLeftPx - 220 - clipLeftPx);
                    const visEndPx = Math.min(clipWidth, scrollLeftPx + viewportWidthPx + 220 - clipLeftPx);
                    const hasVisibleWindow = visEndPx > visStartPx;
                    const trimA = clip.trimStart ?? 0;
                    const trimB = clip.trimEnd ?? 1;
                    const trimSpan = Math.max(0.0001, trimB - trimA);
                    const subViewStart = trimA + (visStartPx / clipWidth) * trimSpan;
                    const subViewEnd = trimA + (visEndPx / clipWidth) * trimSpan;
                    const windowBeats = clipDur * ((visEndPx - visStartPx) / clipWidth);

                    return (
                      <div
                        key={clip.id}
                        data-testid={`audio-clip-${clip.id}`}
                        data-selected={isWholeClipSelected || isClipSelected ? 'true' : 'false'}
                        onClick={(e) => e.stopPropagation()}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          onSelectTrack(track.id);
                          onOpenPianoRoll(track.id, true);
                        }}
                        className={`absolute rounded border overflow-hidden flex flex-col justify-between shadow-sm group select-none transition-shadow hover:shadow-md z-20 ${
                          hasBothKinds ? 'top-1 h-[calc(50%-3px)]' : 'top-1 bottom-1'
                        } ${isMergeTarget || isWholeClipSelected ? 'ring-2 ring-[#57d99f]' : ''}`}
                        style={{
                          left: `${clipLeftPx}px`,
                          width: `${clipWidth}px`,
                          backgroundColor: `${track.color}18`,
                          borderColor: isMergeTarget || isWholeClipSelected ? '#57d99f' : track.color,
                        }}
                      >
                        {/* Clip Header: Drag to move whole clip horizontally or to any lane; click to select */}
                        <div
                          data-testid={`clip-header-${clip.id}`}
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            onSelectTrack(track.id);
                            setSelection(null);
                            setSelectedClip({
                              trackId: track.id,
                              clipId: clip.id,
                              clipKind: 'audio',
                              startBeat: clip.startBeat || 0,
                              durationBeats: clipDur,
                              name: clip.name || track.name,
                            });
                            setDraggingClip({
                              sourceTrackId: track.id,
                              clipId: clip.id,
                              clipKind: 'audio',
                              clipName: clip.name || track.name,
                              clipColor: track.color,
                              initialStartBeat: clip.startBeat || 0,
                              durationBeats: clipDur,
                              targetTrackId: track.id,
                              targetStartBeat: clip.startBeat || 0,
                              startX: e.clientX,
                              startY: e.clientY,
                              hasMoved: false,
                            });
                          }}
                          className="flex items-center justify-between px-1.5 py-0.5 bg-[#121614]/90 border-b border-[#222a25] text-[9px] font-semibold truncate shrink-0 cursor-move"
                          style={{ color: track.color }}
                          title="Click to select clip • Drag header to move anywhere • Double-click to open Piano Roll"
                        >
                          <div className="flex items-center gap-1 truncate">
                            <GripHorizontal className="w-2.5 h-2.5 opacity-60 shrink-0" />
                            <span className="truncate">{clip.name || track.name}</span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {isWholeClipSelected && clipWidth >= 115 && onRenderClipInPlace && (
                              <button
                                onMouseDown={(e) => e.stopPropagation()}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleTriggerRenderInPlace({
                                    trackId: track.id,
                                    clipId: clip.id,
                                    clipKind: 'audio',
                                    startBeat: clip.startBeat || 0,
                                    endBeat: (clip.startBeat || 0) + clipDur,
                                  });
                                }}
                                className="px-1 py-0.2 rounded bg-[#57d99f] text-stone-950 font-mono text-[7.5px] font-bold hover:bg-[#72e4b0]"
                                title="Render clip in place as fresh audio"
                              >
                                Render
                              </button>
                            )}
                            <span className="text-[7.5px] font-mono text-[#7e8f86]">
                              {clipDur.toFixed(1)}b
                            </span>
                          </div>
                        </div>

                        {/* Clip Body: Click to select, or drag across waveform to select portion */}
                        <div
                          data-testid={`clip-body-${clip.id}`}
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            onSelectTrack(track.id);
                            const rawBeat = getBeatAtClientX(e.clientX);
                            const selStep = clipDur < gridStepBeats ? 0.25 : gridStepBeats;
                            const clickBeat = snapBeatToGrid(rawBeat, selStep);

                            if (
                              isClipSelected &&
                              selection &&
                              rawBeat >= selection.startBeat &&
                              rawBeat <= selection.endBeat
                            ) {
                              setDraggingSelection({
                                selection,
                                anchorOffsetBeat: Math.max(0, rawBeat - selection.startBeat),
                                targetTrackId: track.id,
                                targetStartBeat: selection.startBeat,
                                startX: e.clientX,
                                startY: e.clientY,
                                hasMoved: false,
                                altCopy: e.altKey,
                              });
                              return;
                            }

                            const clamped = Math.max(
                              clip.startBeat,
                              Math.min(clip.startBeat + clipDur, clickBeat)
                            );
                            setSelection(null);
                            setSelectedClip({
                              trackId: track.id,
                              clipId: clip.id,
                              clipKind: 'audio',
                              startBeat: clip.startBeat || 0,
                              durationBeats: clipDur,
                              name: clip.name || track.name,
                            });
                            setSelectingRange({
                              trackId: track.id,
                              clipId: clip.id,
                              clipKind: 'audio',
                              clipStart: clip.startBeat,
                              clipEnd: clip.startBeat + clipDur,
                              clipName: clip.name || track.name,
                              anchorBeat: clamped,
                              startX: e.clientX,
                              hasMoved: false,
                            });
                          }}
                          className="flex-1 relative overflow-hidden cursor-text"
                          title="Click to select clip • Drag across waveform to select a portion"
                        >
                          {hasVisibleWindow && (
                            <div
                              className="absolute top-0 bottom-0 overflow-hidden"
                              style={{
                                left: `${visStartPx}px`,
                                width: `${Math.max(8, visEndPx - visStartPx)}px`,
                              }}
                            >
                              <CanvasWaveform
                                peaks={clip.peaks || []}
                                bufferId={clip.bufferId}
                                color={track.color}
                                trimStart={trimA}
                                trimEnd={trimB}
                                viewStart={subViewStart}
                                viewEnd={subViewEnd}
                                sliceView={false}
                                height={Math.max(14, hasBothKinds ? (trackH - 42) / 2 : trackH - 28)}
                                beats={windowBeats}
                                showChannelLabels={trackH >= 74}
                              />
                            </div>
                          )}

                          {/* Selected Portion Overlay */}
                          {isClipSelected && selection && (
                            <div
                              data-testid="active-portion-highlight"
                              onMouseDown={(e) => {
                                e.stopPropagation();
                                onSelectTrack(track.id);
                                const rawBeat = getBeatAtClientX(e.clientX);
                                setDraggingSelection({
                                  selection,
                                  anchorOffsetBeat: Math.max(0, rawBeat - selection.startBeat),
                                  targetTrackId: track.id,
                                  targetStartBeat: selection.startBeat,
                                  startX: e.clientX,
                                  startY: e.clientY,
                                  hasMoved: false,
                                  altCopy: e.altKey,
                                });
                              }}
                              className={`absolute top-0 bottom-0 bg-[#57d99f]/30 border-x-2 border-[#57d99f] z-20 cursor-grab active:cursor-grabbing transition-opacity ${
                                draggingSelection?.hasMoved ? 'opacity-35' : 'opacity-100'
                              }`}
                              style={{ left: `${selLeftPx}px`, width: `${selWidthPx}px` }}
                            />
                          )}
                        </div>

                        {/* Left Trim Handle */}
                        <div
                          data-testid={`clip-resize-left-${clip.id}`}
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            setResizingClip({
                              trackId: track.id,
                              clipId: clip.id,
                              clipKind: 'audio',
                              edge: 'left',
                              initialStartBeat: clip.startBeat || 0,
                              initialDurationBeats: clipDur,
                              initialTrimStart: clip.trimStart ?? 0,
                              initialTrimEnd: clip.trimEnd ?? 1,
                              pendingStartBeat: clip.startBeat || 0,
                              pendingDurationBeats: clipDur,
                              pendingTrimStart: clip.trimStart ?? 0,
                              pendingTrimEnd: clip.trimEnd ?? 1,
                              contactedClipIds: [],
                              startX: e.clientX,
                            });
                          }}
                          className="absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-white/40 z-30"
                          title="Trim Start (extends & merges if brought into contact with nearby clip)"
                        />

                        {/* Right Trim Handle */}
                        <div
                          data-testid={`clip-resize-right-${clip.id}`}
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            setResizingClip({
                              trackId: track.id,
                              clipId: clip.id,
                              clipKind: 'audio',
                              edge: 'right',
                              initialStartBeat: clip.startBeat || 0,
                              initialDurationBeats: clipDur,
                              initialTrimStart: clip.trimStart ?? 0,
                              initialTrimEnd: clip.trimEnd ?? 1,
                              pendingStartBeat: clip.startBeat || 0,
                              pendingDurationBeats: clipDur,
                              pendingTrimStart: clip.trimStart ?? 0,
                              pendingTrimEnd: clip.trimEnd ?? 1,
                              contactedClipIds: [],
                              startX: e.clientX,
                            });
                          }}
                          className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-white/40 z-30"
                          title="Resize End (extends & merges if brought into contact with nearby clip)"
                        />
                      </div>
                    );
                  })}

                  {/* MIDI / INSTRUMENT / DRUM CLIPS */}
                  {midiClips.map((clip) => {
                    const clipDur = Math.max(0.05, clip.durationBeats ?? 16);
                    const clipWidth = Math.max(4, clipDur * pixelsPerBeat);
                    const clipNotes = getNotesInClip(track.notes || [], clip);
                    const isEmptyTrack = track.instrumentType === 'empty' || track.instrumentType === 'none';
                    const isClipSelected =
                      selection?.trackId === track.id &&
                      selection?.clipId === clip.id &&
                      selection?.clipKind === 'midi';

                    const selLeftPx = isClipSelected
                      ? Math.max(0, selection!.startBeat - clip.startBeat) * pixelsPerBeat
                      : 0;
                    const selWidthPx = isClipSelected
                      ? Math.max(4, (selection!.endBeat - selection!.startBeat) * pixelsPerBeat)
                      : 0;

                    const isMidiMergeTarget =
                      resizingClip?.trackId === track.id &&
                      resizingClip.clipKind === 'midi' &&
                      (resizingClip.contactedClipIds.includes(clip.id) ||
                        (resizingClip.clipId === clip.id && resizingClip.contactedClipIds.length > 0));
                    const isWholeMidiClipSelected =
                      selectedClip?.trackId === track.id &&
                      selectedClip?.clipId === clip.id &&
                      selectedClip?.clipKind === 'midi';
                    const midiClipDisplayName = clip.name || track.name;

                    return (
                      <div
                        key={clip.id}
                        data-testid={`midi-clip-${clip.id}`}
                        data-selected={isWholeMidiClipSelected || isClipSelected ? 'true' : 'false'}
                        onClick={(e) => e.stopPropagation()}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          onSelectTrack(track.id);
                          onOpenPianoRoll(track.id, true);
                        }}
                        className={`absolute rounded border overflow-hidden flex flex-col justify-between shadow-sm group select-none transition-shadow hover:shadow-md z-20 ${
                          hasBothKinds ? 'bottom-1 h-[calc(50%-3px)]' : 'top-1 bottom-1'
                        } ${isMidiMergeTarget || isWholeMidiClipSelected ? 'ring-2 ring-[#57d99f]' : ''}`}
                        style={{
                          left: `${clip.startBeat * pixelsPerBeat}px`,
                          width: `${clipWidth}px`,
                          backgroundColor: `${clip.color || track.color}18`,
                          borderColor:
                            isMidiMergeTarget || isWholeMidiClipSelected
                              ? '#57d99f'
                              : clip.color || track.color,
                        }}
                      >
                        {/* Clip Header */}
                        <div
                          data-testid={`clip-header-${clip.id}`}
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            onSelectTrack(track.id);
                            setSelection(null);
                            setSelectedClip({
                              trackId: track.id,
                              clipId: clip.id,
                              clipKind: 'midi',
                              startBeat: clip.startBeat,
                              durationBeats: clipDur,
                              name: midiClipDisplayName,
                            });
                            setDraggingClip({
                              sourceTrackId: track.id,
                              clipId: clip.id,
                              clipKind: 'midi',
                              clipName: midiClipDisplayName,
                              clipColor: clip.color || track.color,
                              initialStartBeat: clip.startBeat,
                              durationBeats: clipDur,
                              targetTrackId: track.id,
                              targetStartBeat: clip.startBeat,
                              startX: e.clientX,
                              startY: e.clientY,
                              hasMoved: false,
                            });
                          }}
                          className="flex items-center justify-between px-1.5 py-0.5 bg-[#121614]/90 border-b border-[#222a25] text-[9px] font-semibold truncate shrink-0 cursor-move"
                          style={{ color: clip.color || track.color }}
                          title="Click to select clip • Drag header to move MIDI clip anywhere • Double-click to open Piano Roll"
                        >
                          <div className="flex items-center gap-1 truncate">
                            <GripHorizontal className="w-2.5 h-2.5 opacity-60 shrink-0" />
                            <span className="truncate">
                              {isEmptyTrack
                                ? `${midiClipDisplayName} (${clipNotes.length} notes)`
                                : clipNotes.length > 0
                                ? `${midiClipDisplayName} (${clipNotes.length} ${
                                    track.instrumentType === 'drums' ? 'Hits' : 'Notes'
                                  })`
                                : `${midiClipDisplayName} (MIDI)`}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {isWholeMidiClipSelected && clipWidth >= 115 && onRenderClipInPlace && (
                              <button
                                onMouseDown={(e) => e.stopPropagation()}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleTriggerRenderInPlace({
                                    trackId: track.id,
                                    clipId: clip.id,
                                    clipKind: 'midi',
                                    startBeat: clip.startBeat,
                                    endBeat: clip.startBeat + clipDur,
                                  });
                                }}
                                className="px-1 py-0.2 rounded bg-[#57d99f] text-stone-950 font-mono text-[7.5px] font-bold hover:bg-[#72e4b0]"
                                title="Render clip in place as stereo audio"
                              >
                                Render
                              </button>
                            )}
                            <span className="text-[7.5px] font-mono text-[#7e8f86]">
                              {clipDur.toFixed(1)}b
                            </span>
                          </div>
                        </div>

                        {/* Precise Real Notes Preview & Portion Selector Body */}
                        <div
                          data-testid={`clip-body-${clip.id}`}
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            onSelectTrack(track.id);
                            const rawBeat = getBeatAtClientX(e.clientX);
                            const selStep = clipDur < gridStepBeats ? 0.25 : gridStepBeats;
                            const clickBeat = snapBeatToGrid(rawBeat, selStep);

                            if (
                              isClipSelected &&
                              selection &&
                              rawBeat >= selection.startBeat &&
                              rawBeat <= selection.endBeat
                            ) {
                              setDraggingSelection({
                                selection,
                                anchorOffsetBeat: Math.max(0, rawBeat - selection.startBeat),
                                targetTrackId: track.id,
                                targetStartBeat: selection.startBeat,
                                startX: e.clientX,
                                startY: e.clientY,
                                hasMoved: false,
                                altCopy: e.altKey,
                              });
                              return;
                            }

                            const clamped = Math.max(
                              clip.startBeat,
                              Math.min(clip.startBeat + clipDur, clickBeat)
                            );
                            setSelection(null);
                            setSelectedClip({
                              trackId: track.id,
                              clipId: clip.id,
                              clipKind: 'midi',
                              startBeat: clip.startBeat,
                              durationBeats: clipDur,
                              name: midiClipDisplayName,
                            });
                            setSelectingRange({
                              trackId: track.id,
                              clipId: clip.id,
                              clipKind: 'midi',
                              clipStart: clip.startBeat,
                              clipEnd: clip.startBeat + clipDur,
                              clipName: midiClipDisplayName,
                              anchorBeat: clamped,
                              startX: e.clientX,
                              hasMoved: false,
                            });
                          }}
                          className="flex-1 relative overflow-hidden cursor-text"
                          title="Click to select clip • Drag to select a note portion • Double-click for Piano Roll"
                        >
                          {/* Internal beat ruler guides inside clip for visual note precision */}
                          {clipDur >= 1 && clipWidth > 48 && (
                            <div className="absolute inset-0 pointer-events-none flex opacity-20">
                              {Array.from({ length: Math.min(64, Math.floor(clipDur)) }).map((_, i) => (
                                <div
                                  key={i}
                                  className="h-full border-r border-white/25 shrink-0"
                                  style={{ width: `${pixelsPerBeat}px` }}
                                />
                              ))}
                            </div>
                          )}

                          {renderMidiClipNotes(
                            track,
                            clip,
                            hasBothKinds ? (trackH - 42) / 2 : trackH - 28
                          )}

                          {isClipSelected && selection && (
                            <div
                              data-testid="active-portion-highlight"
                              onMouseDown={(e) => {
                                e.stopPropagation();
                                onSelectTrack(track.id);
                                const rawBeat = getBeatAtClientX(e.clientX);
                                setDraggingSelection({
                                  selection,
                                  anchorOffsetBeat: Math.max(0, rawBeat - selection.startBeat),
                                  targetTrackId: track.id,
                                  targetStartBeat: selection.startBeat,
                                  startX: e.clientX,
                                  startY: e.clientY,
                                  hasMoved: false,
                                  altCopy: e.altKey,
                                });
                              }}
                              className={`absolute top-0 bottom-0 bg-[#57d99f]/30 border-x-2 border-[#57d99f] z-20 cursor-grab active:cursor-grabbing transition-opacity ${
                                draggingSelection?.hasMoved ? 'opacity-35' : 'opacity-100'
                              }`}
                              style={{ left: `${selLeftPx}px`, width: `${selWidthPx}px` }}
                            />
                          )}
                        </div>

                        {/* Left Trim Handle */}
                        <div
                          data-testid={`clip-resize-left-${clip.id}`}
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            setResizingClip({
                              trackId: track.id,
                              clipId: clip.id,
                              clipKind: 'midi',
                              edge: 'left',
                              initialStartBeat: clip.startBeat,
                              initialDurationBeats: clipDur,
                              initialTrimStart: 0,
                              initialTrimEnd: 1,
                              pendingStartBeat: clip.startBeat,
                              pendingDurationBeats: clipDur,
                              contactedClipIds: [],
                              startX: e.clientX,
                            });
                          }}
                          className="absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-white/40 z-30"
                          title="Trim Start (extends & merges if brought into contact with nearby clip)"
                        />

                        {/* Right Stretch Handle */}
                        <div
                          data-testid={`clip-resize-right-${clip.id}`}
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            setResizingClip({
                              trackId: track.id,
                              clipId: clip.id,
                              clipKind: 'midi',
                              edge: 'right',
                              initialStartBeat: clip.startBeat,
                              initialDurationBeats: clipDur,
                              initialTrimStart: 0,
                              initialTrimEnd: 1,
                              pendingStartBeat: clip.startBeat,
                              pendingDurationBeats: clipDur,
                              contactedClipIds: [],
                              startX: e.clientX,
                            });
                          }}
                          className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-white/40 z-30"
                          title="Stretch End (extends & merges if brought into contact with nearby clip)"
                        />
                      </div>
                    );
                  })}
                </div>

                {/* STICKY RIGHTMOST TRACK CONTROLS */}
                {isTrackControlsMinimized ? (
                  <div
                    className="sticky right-0 w-9 border-l border-[#252c28] py-1 flex flex-col items-center justify-between shrink-0 bg-[#181c1a] z-30 shadow-[-4px_0_12px_rgba(0,0,0,0.5)] overflow-hidden"
                    style={{ borderRight: `3px solid ${track.color}` }}
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0 mt-0.5"
                      style={{ backgroundColor: track.color }}
                      title={track.name}
                    />
                    <div className="flex flex-col items-center gap-1 my-auto">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onUpdateTrack(track.id, { solo: !track.solo });
                        }}
                        className={`w-5 h-4 text-[8px] font-bold rounded flex items-center justify-center transition-colors ${
                          track.solo
                            ? 'bg-blue-400 text-stone-950'
                            : 'bg-[#222825] text-[#8e9e95] hover:text-white'
                        }`}
                      >
                        S
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onUpdateTrack(track.id, { mute: !track.mute });
                        }}
                        className={`w-5 h-4 text-[8px] font-bold rounded flex items-center justify-center transition-colors ${
                          track.mute
                            ? 'bg-red-500 text-white'
                            : 'bg-[#222825] text-[#8e9e95] hover:text-white'
                        }`}
                      >
                        M
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    className="sticky right-0 w-64 border-l border-[#252c28] p-2 flex flex-col justify-between shrink-0 bg-[#181c1a] z-30 shadow-[-4px_0_12px_rgba(0,0,0,0.5)] overflow-hidden"
                    style={{ borderRight: `4px solid ${track.color}` }}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1.5 overflow-hidden">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: track.color }}
                        />
                        <span className="text-xs font-bold text-[#e6ece9] truncate">
                          {track.name}
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="text-[9px] font-mono uppercase bg-[#141615] px-1 py-0.5 rounded text-[#6c7d74]">
                          {track.instrumentType || track.type}
                        </span>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteTrack(track.id);
                          }}
                          className="p-1 rounded text-[#6c7d74] hover:text-red-400 hover:bg-red-950/30 transition-colors"
                          title="Delete Track"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 mt-0.5">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onUpdateTrack(track.id, { solo: !track.solo });
                        }}
                        className={`px-2 py-0.5 text-[10px] font-bold rounded transition-colors ${
                          track.solo
                            ? 'bg-blue-400 text-stone-950'
                            : 'bg-[#252c28] text-[#a5b5ad] hover:text-white'
                        }`}
                      >
                        S
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onUpdateTrack(track.id, { mute: !track.mute });
                        }}
                        className={`px-2 py-0.5 text-[10px] font-bold rounded transition-colors ${
                          track.mute
                            ? 'bg-red-500 text-white'
                            : 'bg-[#252c28] text-[#a5b5ad] hover:text-white'
                        }`}
                      >
                        M
                      </button>

                      <div className="flex-1 flex items-center gap-1 ml-1" onClick={(e) => e.stopPropagation()}>
                        <Volume2 className="w-3 h-3 text-[#6c7d74] shrink-0" />
                        <input
                          type="range"
                          min={0}
                          max={1.2}
                          step={0.01}
                          value={track.volume}
                          onChange={(e) =>
                            onUpdateTrack(track.id, { volume: parseFloat(e.target.value) })
                          }
                          className="w-full h-1 bg-[#252c28] rounded appearance-none cursor-pointer accent-[#57d99f]"
                        />
                        <span className="text-[9px] font-mono text-[#8e9e95] w-6 text-right">
                          {Math.round(track.volume * 100)}%
                        </span>
                      </div>
                    </div>

                    {!isCompact && (
                      <div
                        className="flex items-center justify-around pt-1 border-t border-[#202723]"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <RotaryKnob
                          label="PAN"
                          value={track.pan}
                          min={-1}
                          max={1}
                          step={0.02}
                          defaultValue={0}
                          size={trackH > 100 ? 28 : 22}
                          color="#57d99f"
                          formatValue={(v) => {
                            if (Math.abs(v) < 0.04) return 'C';
                            return v < 0 ? `${Math.round(-v * 50)}L` : `${Math.round(v * 50)}R`;
                          }}
                          onChange={(newPan) => onUpdateTrack(track.id, { pan: newPan })}
                        />

                        <RotaryKnob
                          label="REV"
                          value={track.fx.reverbMix}
                          min={0}
                          max={1}
                          step={0.01}
                          defaultValue={0}
                          size={trackH > 100 ? 28 : 22}
                          color="#9be28f"
                          formatValue={(v) => `${Math.round(v * 100)}%`}
                          onChange={(newRev) =>
                            onUpdateTrack(track.id, { fx: { ...track.fx, reverbMix: newRev } })
                          }
                        />

                        <RotaryKnob
                          label="PITCH"
                          value={track.fx.pitchSemitones ?? 0}
                          min={-24}
                          max={24}
                          step={1}
                          defaultValue={0}
                          size={trackH > 100 ? 28 : 22}
                          color="#c0a9cc"
                          formatValue={(v) => (v > 0 ? `+${v}st` : `${v}st`)}
                          onChange={(newPitch) =>
                            onUpdateTrack(track.id, { fx: { ...track.fx, pitchSemitones: newPitch } })
                          }
                        />
                      </div>
                    )}
                  </div>
                )}

                {/* Bottom Track Height Resizing Edge */}
                <div
                  onMouseDown={(e) => handleStartResizeTrack(e, track.id, trackH)}
                  className="absolute bottom-0 left-0 right-0 h-2 cursor-row-resize hover:bg-[#57d99f]/60 transition-colors z-40 group flex items-center justify-center select-none"
                  title="Drag up or down to resize track lane height"
                >
                  <div className="w-16 h-0.5 bg-transparent group-hover:bg-stone-950 rounded-full transition-colors" />
                </div>
              </div>
            );
          })}

          {/* BOTTOM ABLETON "DROP ANYWHERE TO CREATE TRACK" AREA */}
          {tracks.length > 0 && (
            <div
              data-new-track-drop="true"
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
                setDragOverTarget('__new__');
              }}
              onDragLeave={() => {
                if (dragOverTarget === '__new__') setDragOverTarget(null);
              }}
              onDrop={(e) => handleDropOnTarget(e, '__new__')}
              className={`flex-1 min-h-[72px] flex items-center justify-start px-6 text-[10px] font-mono transition-colors ${
                dragOverTarget === '__new__' ||
                (draggingClip?.hasMoved && draggingClip.targetTrackId === '__new__') ||
                (draggingSelection?.hasMoved && draggingSelection.targetTrackId === '__new__')
                  ? 'bg-[#1a2c22]/80 border-t-2 border-dashed border-[#57d99f] text-[#57d99f]'
                  : 'text-[#55665d] hover:text-[#7e8f86]'
              }`}
            >
              <div className="sticky left-6 flex items-center gap-1.5 pointer-events-none">
                <Plus className="w-3.5 h-3.5" />
                <span>Drop samples, MP3s, instruments, or sliced clips here to create a new track</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Master Output Bar */}
      <div className="h-6 bg-[#161a18] border-t border-[#252c28] px-3 flex items-center justify-between text-xs text-[#a5b5ad] shrink-0">
        <div className="flex items-center gap-3">
          <span className="font-bold text-[10px] text-[#57d99f] uppercase tracking-wide">
            Master Bus
          </span>
          <div className="flex items-center gap-1.5 w-36">
            <Volume2 className="w-3.5 h-3.5 text-[#57d99f]" />
            <input
              type="range"
              min={0}
              max={1.5}
              step={0.01}
              value={masterVolume}
              onChange={(e) => onMasterVolumeChange(parseFloat(e.target.value))}
              className="w-full h-1 bg-[#232b27] rounded appearance-none cursor-pointer accent-[#57d99f]"
            />
          </div>
          <span className="text-[10px] font-mono text-[#8e9e95]">
            {Math.round(masterVolume * 100)}%
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="text-[9px] font-mono text-[#6c7d74]">L</span>
          <div className="w-20 h-2 bg-[#121514] rounded-xs overflow-hidden flex border border-[#242c27]">
            <div
              className="h-full bg-gradient-to-r from-[#57d99f] via-[#9be28f] to-red-500 transition-all duration-75"
              style={{ width: `${masterLevels.left}%` }}
            />
          </div>
          <span className="text-[9px] font-mono text-[#6c7d74]">R</span>
          <div className="w-20 h-2 bg-[#121514] rounded-xs overflow-hidden flex border border-[#242c27]">
            <div
              className="h-full bg-gradient-to-r from-[#57d99f] via-[#9be28f] to-red-500 transition-all duration-75"
              style={{ width: `${masterLevels.right}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
