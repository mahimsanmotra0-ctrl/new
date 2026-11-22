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
import { AudioClipData, GridDivision, InstrumentSymbolId, MasterFxId, MidiClipData, Track } from '../types/daw';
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
  Copy,
  ClipboardPaste,
} from 'lucide-react';
import { RotaryKnob } from './RotaryKnob';
import { AudioEngine } from '../audio/AudioEngine';
import { CanvasWaveform } from './CanvasWaveform';
import { InstrumentSymbolIcon } from './InstrumentSymbolIcon';
import { TrackAppearancePopover } from './TrackAppearancePopover';
import { AnimatedSelectionTrace } from './AnimatedSelectionTrace';
import { deriveTrackVisualTokens, resolveTrackSymbolId } from '../utils/trackAppearance';
import {
  LoopDragMode,
  SelectedClipRef,
  UnifiedGridSelection,
  buildTimelineGridBackground,
  buildTimelineRulerTicksBackground,
  clampClipResizeBounds,
  computeUpdatedLoopRange,
  findContactedResizeNeighbors,
  getAdaptiveGridLabel,
  getGridStepBeats,
  getGridSubdivisionsPerBar,
  getNotesInClip,
  getSelectionBeatStep,
  getTrackAudioClips,
  getTrackMidiClips,
  getVisibleColumnSnapStep,
  resolveUnifiedDragSelection,
  snapBeatToGrid,
} from '../utils/timelineClips';
import {
  computeAnchoredTimelineWindow,
  computeDragZoomLevel,
  computeSmoothWheelZoomFactor,
  computeTimelineRulerTicks,
  getClipCanvasBucketWindow,
} from '../utils/waveformGeometry';
import { StereoLevels, describePanAudioRouting } from '../utils/trackMetering';

export const MIN_PX_PER_BAR = 40;
export const MAX_PX_PER_BAR = 4_194_304;
const MAX_DOM_TIMELINE_PX = 10_000_000;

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
  kind: 'file' | 'sample' | 'userSample' | 'instrument' | 'vst' | 'masterFx';
  file?: File;
  sampleItem?: any;
  userSample?: any;
  instrumentPreset?: any;
  vstPluginId?: string;
  masterFxId?: MasterFxId;
}

interface ArrangementTimelineProps {
  tracks: Track[];
  selectedTrackId: string;
  currentBeat: number;
  isPlaying?: boolean;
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
  trackLevels?: Record<string, StereoLevels>;
  onDropVstEffect?: (trackId: string, vstPluginId: string) => void;
  onDropAssetOnTrack?: (
    targetTrackId: string | '__new__',
    dropBeat: number,
    payload: DroppedAssetPayload,
    targetClip?: { clipId: string; clipKind: 'audio' | 'midi' }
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
  onDeleteClips?: (targets: SelectedClipRef[]) => void;
  onDuplicateClips?: (targets: SelectedClipRef[]) => SelectedClipRef[];
  onMoveSelectedClips?: (
    targets: SelectedClipRef[],
    deltaBeats: number,
    deltaTrackIdx: number
  ) => SelectedClipRef[];
  onCreateEmptyMidiClip?: (
    trackId: string,
    startBeat: number,
    durationBeats: number
  ) => {
    trackId: string;
    clipId: string;
    startBeat: number;
    durationBeats: number;
    name: string;
  } | null;
  onRenderClipInPlace?: (target: RenderClipInPlaceTarget) => Promise<void> | void;
  hasClipboardItem?: boolean;
  clipboardLabel?: string;
  onCopyTimelineSelection?: (selection: TimelineSelection) => void;
  onCopyWholeClip?: (clip: { trackId: string; clipId: string; clipKind: 'audio' | 'midi' }) => void;
  onPasteAtPlayhead?: (preferredTrackId?: string) => void;
  onRenameClip?: (
    trackId: string,
    clipId: string,
    clipKind: 'audio' | 'midi',
    nextName: string
  ) => void;
  bottomClearancePx?: number;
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
  isPlaying = false,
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
  trackLevels = {},
  onDropVstEffect,
  onDropAssetOnTrack,
  onMoveClip,
  onResizeClip,
  onCommitClipResize,
  onExtractSelection,
  onSplitSelectionInPlace,
  onDeleteClipSelection,
  onDeleteClips,
  onDuplicateClips,
  onMoveSelectedClips,
  onCreateEmptyMidiClip,
  onRenderClipInPlace,
  hasClipboardItem = false,
  clipboardLabel,
  onCopyTimelineSelection,
  onCopyWholeClip,
  onPasteAtPlayhead,
  onRenameClip,
  bottomClearancePx = 0,
  bpm = 120,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const timelineCanvasRef = useRef<HTMLDivElement | null>(null);
  const overviewRef = useRef<HTMLDivElement | null>(null);
  const rulerPlayheadRef = useRef<HTMLDivElement | null>(null);
  const timelinePlayheadRef = useRef<HTMLDivElement | null>(null);
  const pendingScrollLeftRef = useRef<number | null>(null);
  const scrollRafRef = useRef<number | null>(null);
  const rulerRafRef = useRef<number | null>(null);
  const wheelRafRef = useRef<number | null>(null);
  const panRafRef = useRef<number | null>(null);
  const lensRafRef = useRef<number | null>(null);
  const wheelPendingRef = useRef<{ factor: number; clientX: number } | null>(null);
  const wheelGlideRef = useRef<{
    targetZoom: number;
    anchorBeat: number;
    anchorViewportX: number;
  } | null>(null);
  const lastSyncRef = useRef<{
    scrollLeft: number;
    visibleWidth: number;
    leftNorm: number;
    widthNorm: number;
  }>({
    scrollLeft: -1,
    visibleWidth: -1,
    leftNorm: -1,
    widthNorm: -1,
  });
  const audioEngine = AudioEngine.getInstance();

  const [extraTimelineBars, setExtraTimelineBars] = useState<number>(0);
  const [pixelsPerBar, setPixelsPerBar] = useState<number>(84);
  const [windowOriginPx, setWindowOriginPx] = useState<number>(0);
  const [gridDivision, setGridDivision] = useState<GridDivision>('adaptive');
  const [rulerMode, setRulerMode] = useState<'both' | 'seconds' | 'bars'>('both');
  const [isTrackControlsMinimized, setIsTrackControlsMinimized] = useState<boolean>(false);
  const [scrollLeftPx, setScrollLeftPx] = useState<number>(0);
  const [viewportWidthPx, setViewportWidthPx] = useState<number>(1100);
  const [appearancePopover, setAppearancePopover] = useState<{
    trackId: string;
    rect: DOMRect;
  } | null>(null);
  const [editingTrackId, setEditingTrackId] = useState<string | null>(null);
  const [editingTrackDraft, setEditingTrackDraft] = useState<string>('');
  const [editingClip, setEditingClip] = useState<{
    trackId: string;
    clipId: string;
    clipKind: 'audio' | 'midi';
    originalName: string;
  } | null>(null);
  const [editingClipDraft, setEditingClipDraft] = useState<string>('');

  const commitTrackRename = useCallback(
    (trackId: string, originalName: string) => {
      const trimmed = editingTrackDraft.trim();
      if (trimmed && trimmed !== originalName) {
        onUpdateTrack(trackId, { name: trimmed });
      }
      setEditingTrackId(null);
    },
    [editingTrackDraft, onUpdateTrack]
  );

  const commitClipRename = useCallback(() => {
    if (!editingClip) return;
    const trimmed = editingClipDraft.trim();
    if (trimmed && trimmed !== editingClip.originalName) {
      onRenameClip?.(editingClip.trackId, editingClip.clipId, editingClip.clipKind, trimmed);
    }
    setEditingClip(null);
  }, [editingClip, editingClipDraft, onRenameClip]);

  const openAppearancePopover = useCallback((trackId: string, anchorEl: HTMLElement) => {
    const rect = anchorEl.getBoundingClientRect();
    setAppearancePopover((prev) =>
      prev && prev.trackId === trackId ? null : { trackId, rect }
    );
  }, []);

  const furthestBeat = Math.max(
    64 * 4,
    ...tracks.flatMap((t) => [
      ...(t.notes || []).map((n) => n.startBeat + n.durationBeats),
      ...getTrackAudioClips(t).map((c) => c.startBeat + c.durationBeats),
      ...getTrackMidiClips(t).map((c) => c.startBeat + c.durationBeats),
    ])
  );
  const totalBars = Math.max(64, Math.ceil((furthestBeat + 32) / 4)) + extraTimelineBars;
  const pixelsPerBeat = pixelsPerBar / 4;
  const worldTimelineWidth = totalBars * pixelsPerBar;
  const timelinePixelWidth = Math.min(worldTimelineWidth, MAX_DOM_TIMELINE_PX);
  const gridStepBeats = getGridStepBeats(gridDivision, pixelsPerBar);
  const subdivsPerBar = getGridSubdivisionsPerBar(gridDivision, pixelsPerBar);

  // Visible bar window in world coordinates (supports 4.19M px/bar without Chromium layout overflow)
  const worldScrollLeftPx = windowOriginPx + scrollLeftPx;
  const visBarStart = Math.max(0, Math.floor(worldScrollLeftPx / Math.max(1, pixelsPerBar)) - 1);
  const visBarEnd = Math.min(
    totalBars - 1,
    Math.ceil((worldScrollLeftPx + viewportWidthPx) / Math.max(1, pixelsPerBar)) + 1
  );

  const playheadX = currentBeat * pixelsPerBeat - windowOriginPx;
  const loopStartX = loopStartBeat * pixelsPerBeat - windowOriginPx;
  const loopEndX = loopEndBeat * pixelsPerBeat - windowOriginPx;
  const loopWidth = Math.max(12, loopEndX - loopStartX);

  const [globalTrackHeight, setGlobalTrackHeight] = useState<number>(96);
  const [resizingTrack, setResizingTrack] = useState<{
    trackId: string;
    startY: number;
    startHeight: number;
  } | null>(null);

  // External file / browser drag-over highlight
  const [dragOverTarget, setDragOverTarget] = useState<string | null>(null);

  // Active clip portion selection (Ableton-style range highlight)
  const [selection, setSelection] = useState<TimelineSelection | null>(null);

  // Selected whole clip (single lead clip) & cross-track multi-selection
  const [selectedClip, setSelectedClip] = useState<{
    trackId: string;
    clipId: string;
    clipKind: 'audio' | 'midi';
    startBeat: number;
    durationBeats: number;
    name: string;
  } | null>(null);
  const [selectedClips, setSelectedClips] = useState<SelectedClipRef[]>([]);
  const [gridHighlight, setGridHighlight] = useState<UnifiedGridSelection | null>(null);
  const [marqueeDrag, setMarqueeDrag] = useState<{
    startX: number;
    startY: number;
    currentX: number;
    currentY: number;
    startBeat: number;
    currentBeat: number;
    startRowIdx: number;
    currentRowIdx: number;
    hasMoved: boolean;
    additive: boolean;
  } | null>(null);
  const [isRenderingClip, setIsRenderingClip] = useState<boolean>(false);

  const resolveActiveClipTargets = useCallback((): SelectedClipRef[] => {
    if (selectedClips.length > 0) return selectedClips;
    if (selectedClip) {
      return [
        {
          trackId: selectedClip.trackId,
          clipId: selectedClip.clipId,
          clipKind: selectedClip.clipKind,
        },
      ];
    }
    return [];
  }, [selectedClips, selectedClip]);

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
    startY: number;
    startRowIdx: number;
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

  // Ruler loop drag & existing loop bar move/edge resize
  const [isSelectingLoop, setIsSelectingLoop] = useState<boolean>(false);
  const [dragStartBeat, setDragStartBeat] = useState<number>(0);
  const [loopBarDrag, setLoopBarDrag] = useState<{
    mode: LoopDragMode;
    startX: number;
    initialStartBeat: number;
    initialEndBeat: number;
  } | null>(null);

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

  // Pan / Hand-drag timeline navigation state (middle-click drag or Alt+drag)
  const [panDrag, setPanDrag] = useState<{
    startX: number;
    startY: number;
    startWorldScrollLeft: number;
    startScrollTop: number;
  } | null>(null);

  const liveNavRef = useRef({
    pixelsPerBar: 84,
    windowOriginPx: 0,
    totalBars: 64,
    viewportWidthPx: 1100,
    worldTimelineWidth: 64 * 84,
    isTrackControlsMinimized: false,
  });

  liveNavRef.current = {
    pixelsPerBar,
    windowOriginPx,
    totalBars,
    viewportWidthPx,
    worldTimelineWidth,
    isTrackControlsMinimized,
  };

  const applyAnchoredZoom = useCallback(
    (nextZoomRaw: number, anchorBeat: number, anchorViewportX: number) => {
      const { totalBars: curBars, viewportWidthPx: curViewportW } = liveNavRef.current;
      const nextZoom = Math.max(MIN_PX_PER_BAR, Math.min(MAX_PX_PER_BAR, nextZoomRaw));
      const nextBeatPx = nextZoom / 4;
      const nextWorldWidth = curBars * nextZoom;
      const desiredWorldScroll = Math.max(0, anchorBeat * nextBeatPx - anchorViewportX);
      const win = computeAnchoredTimelineWindow({
        worldScrollLeft: desiredWorldScroll,
        worldWidth: nextWorldWidth,
        maxDomWidth: MAX_DOM_TIMELINE_PX,
        viewportWidth: curViewportW,
      });
      liveNavRef.current.pixelsPerBar = nextZoom;
      liveNavRef.current.windowOriginPx = win.windowOriginPx;
      pendingScrollLeftRef.current = win.localScrollLeft;
      setWindowOriginPx(win.windowOriginPx);
      setPixelsPerBar(nextZoom);
    },
    []
  );

  const getSmartZoomAnchorBeat = useCallback(() => {
    const safePxBeat = Math.max(1, pixelsPerBeat);
    const visStartBeat = worldScrollLeftPx / safePxBeat;
    const visEndBeat = (worldScrollLeftPx + viewportWidthPx) / safePxBeat;
    const centerBeat = (visStartBeat + visEndBeat) * 0.5;

    if (selection) {
      return (selection.startBeat + selection.endBeat) * 0.5;
    }

    const allClips = tracks.flatMap((t) => [
      ...getTrackAudioClips(t).map((c) => ({
        start: c.startBeat || 0,
        end: (c.startBeat || 0) + Math.max(0.05, c.durationBeats || 4),
      })),
      ...getTrackMidiClips(t).map((c) => ({
        start: c.startBeat || 0,
        end: (c.startBeat || 0) + Math.max(0.05, c.durationBeats || 16),
      })),
    ]);

    if (allClips.some((c) => centerBeat >= c.start && centerBeat <= c.end)) {
      return centerBeat;
    }

    if (selectedClip) {
      const sEnd = selectedClip.startBeat + selectedClip.durationBeats;
      if (sEnd >= visStartBeat && selectedClip.startBeat <= visEndBeat) {
        return selectedClip.startBeat + Math.min(selectedClip.durationBeats * 0.35, 1.5);
      }
    }

    const visibleClip = allClips.find((c) => c.end >= visStartBeat && c.start <= visEndBeat);
    if (visibleClip) {
      const clampedStart = Math.max(visStartBeat, visibleClip.start);
      const clampedEnd = Math.min(visEndBeat, visibleClip.end);
      return clampedStart + Math.min((clampedEnd - clampedStart) * 0.35, 1.5);
    }

    if (currentBeat >= visStartBeat && currentBeat <= visEndBeat) {
      return currentBeat;
    }
    return centerBeat;
  }, [pixelsPerBeat, worldScrollLeftPx, viewportWidthPx, selection, selectedClip, tracks, currentBeat]);

  useLayoutEffect(() => {
    if (pendingScrollLeftRef.current !== null && scrollContainerRef.current) {
      const target = Math.max(0, pendingScrollLeftRef.current);
      pendingScrollLeftRef.current = null;
      scrollContainerRef.current.scrollLeft = target;
      const actual = scrollContainerRef.current.scrollLeft;
      if (Math.abs(lastSyncRef.current.scrollLeft - actual) >= 0.5) {
        lastSyncRef.current.scrollLeft = actual;
        setScrollLeftPx(actual);
      }
    }
  }, [pixelsPerBar, windowOriginPx]);

  // Helper: Resolve world beat position at clientX inside the timeline canvas
  const getBeatAtClientX = useCallback(
    (clientX: number) => {
      const rect = timelineCanvasRef.current?.getBoundingClientRect();
      if (!rect) return 0;
      const rawDomX = clientX - rect.left;
      return Math.max(0, (rawDomX + windowOriginPx) / pixelsPerBeat);
    },
    [pixelsPerBeat, windowOriginPx]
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
      const x = exactBeat * pixelsPerBeat - windowOriginPx;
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
  }, [pixelsPerBeat, windowOriginPx, audioEngine]);

  // Keyboard shortcuts for clip/portion selection (Copy Ctrl+C, Paste Ctrl+V, Duplicate Ctrl+D, Split Ctrl+E, Arrow move, Delete, Escape)
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === 'Escape') {
        setSelection(null);
        setSelectedClip(null);
        setSelectedClips([]);
        setGridHighlight(null);
        return;
      }

      const activeTargets = resolveActiveClipTargets();

      if ((e.ctrlKey || e.metaKey) && (e.key === 'c' || e.key === 'C')) {
        if (selection) {
          e.preventDefault();
          onCopyTimelineSelection?.(selection);
          return;
        }
        if (activeTargets.length > 0) {
          e.preventDefault();
          const primary = activeTargets[0];
          onCopyWholeClip?.(primary);
          return;
        }
      }

      if ((e.ctrlKey || e.metaKey) && (e.key === 'v' || e.key === 'V')) {
        if (hasClipboardItem) {
          e.preventDefault();
          onPasteAtPlayhead?.(selectedTrackId);
          return;
        }
      }

      if ((e.ctrlKey || e.metaKey) && (e.key === 'd' || e.key === 'D')) {
        if (activeTargets.length > 0 && onDuplicateClips) {
          e.preventDefault();
          const dup = onDuplicateClips(activeTargets);
          if (dup.length > 0) {
            setSelection(null);
            setSelectedClips(dup);
            if (dup.length === 1) {
              const lead = dup[0];
              const trk = tracks.find((t) => t.id === lead.trackId);
              const found = trk
                ? lead.clipKind === 'audio'
                  ? getTrackAudioClips(trk).find((c) => c.id === lead.clipId)
                  : getTrackMidiClips(trk).find((c) => c.id === lead.clipId)
                : undefined;
              setSelectedClip(
                found
                  ? {
                      trackId: lead.trackId,
                      clipId: lead.clipId,
                      clipKind: lead.clipKind,
                      startBeat: found.startBeat,
                      durationBeats: found.durationBeats,
                      name: found.name || trk?.name || 'Clip',
                    }
                  : null
              );
            } else {
              setSelectedClip(null);
            }
          }
          return;
        }
      }

      if (
        (e.key === 'ArrowLeft' ||
          e.key === 'ArrowRight' ||
          e.key === 'ArrowUp' ||
          e.key === 'ArrowDown') &&
        activeTargets.length > 0 &&
        onMoveSelectedClips
      ) {
        e.preventDefault();
        const moveStep = e.shiftKey ? 4 : Math.max(0.25, Math.min(1, gridStepBeats));
        const deltaBeats =
          e.key === 'ArrowLeft' ? -moveStep : e.key === 'ArrowRight' ? moveStep : 0;
        const deltaTrackIdx =
          e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
        const moved = onMoveSelectedClips(activeTargets, deltaBeats, deltaTrackIdx);
        setSelectedClips(moved);
        if (moved.length === 1) {
          const lead = moved[0];
          setSelectedClip((prev) =>
            prev
              ? {
                  ...prev,
                  trackId: lead.trackId,
                  clipId: lead.clipId,
                  startBeat: Math.max(0, prev.startBeat + deltaBeats),
                }
              : null
          );
        }
        return;
      }

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selection) {
          e.preventDefault();
          onDeleteClipSelection?.(selection);
          setSelection(null);
          return;
        }
        if (activeTargets.length > 0 && onDeleteClips) {
          e.preventDefault();
          onDeleteClips(activeTargets);
          setSelectedClips([]);
          setSelectedClip(null);
          return;
        }
      }

      if (!selection) return;

      if ((e.ctrlKey || e.metaKey) && (e.key === 'e' || e.key === 'E')) {
        e.preventDefault();
        onSplitSelectionInPlace?.(selection);
        setSelection(null);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [
    selection,
    selectedClip,
    selectedClips,
    selectedTrackId,
    tracks,
    gridStepBeats,
    hasClipboardItem,
    resolveActiveClipTargets,
    onCopyTimelineSelection,
    onCopyWholeClip,
    onPasteAtPlayhead,
    onDuplicateClips,
    onMoveSelectedClips,
    onDeleteClips,
    onSplitSelectionInPlace,
    onDeleteClipSelection,
  ]);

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
        const dragStep = getVisibleColumnSnapStep(gridDivision, pixelsPerBar, e.altKey);
        const nextBeat = snapBeatToGrid(
          Math.max(0, draggingClip.initialStartBeat + deltaX / pixelsPerBeat),
          dragStep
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
        const dragStep = getVisibleColumnSnapStep(gridDivision, pixelsPerBar, e.altKey);
        const targetStartBeat = snapBeatToGrid(rawTargetBeat, dragStep);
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
        if (Math.abs(e.clientY - selectingRange.startY) >= 14) {
          const colStep = getVisibleColumnSnapStep(gridDivision, pixelsPerBar, e.altKey);
          const curBeat = snapBeatToGrid(getBeatAtClientX(e.clientX), colStep);
          const rowEls = Array.from(document.querySelectorAll<HTMLElement>('[data-track-row-id]'));
          let curRowIdx = selectingRange.startRowIdx;
          if (rowEls.length > 0) {
            for (let i = 0; i < rowEls.length; i++) {
              const r = rowEls[i].getBoundingClientRect();
              if (e.clientY >= r.top && e.clientY <= r.bottom) {
                curRowIdx = i;
                break;
              }
            }
            if (e.clientY < rowEls[0].getBoundingClientRect().top) curRowIdx = 0;
            if (e.clientY > rowEls[rowEls.length - 1].getBoundingClientRect().bottom) {
              curRowIdx = rowEls.length - 1;
            }
          }
          setSelection(null);
          setSelectedClip(null);
          setGridHighlight(null);
          setSelectingRange(null);
          setMarqueeDrag({
            startX: selectingRange.startX,
            startY: selectingRange.startY,
            currentX: e.clientX,
            currentY: e.clientY,
            startBeat: selectingRange.anchorBeat,
            currentBeat: curBeat,
            startRowIdx: selectingRange.startRowIdx,
            currentRowIdx: curRowIdx,
            hasMoved: true,
            additive: false,
          });
          return;
        }

        const selStep = getVisibleColumnSnapStep(gridDivision, pixelsPerBar, e.altKey);
        const currentBeatVal = snapBeatToGrid(getBeatAtClientX(e.clientX), selStep);
        const clampedCurrent = Math.max(
          selectingRange.clipStart,
          Math.min(selectingRange.clipEnd, currentBeatVal)
        );
        const rawStart = Math.min(selectingRange.anchorBeat, clampedCurrent);
        const rawEnd = Math.max(selectingRange.anchorBeat, clampedCurrent);
        const movedEnough =
          selectingRange.hasMoved || Math.abs(e.clientX - selectingRange.startX) >= 3;

        setSelectingRange((prev) => (prev ? { ...prev, hasMoved: movedEnough } : null));

        if (movedEnough && rawEnd - rawStart >= Math.min(0.05, selStep * 0.5)) {
          setGridHighlight(null);
          setSelection({
            trackId: selectingRange.trackId,
            clipId: selectingRange.clipId,
            clipKind: selectingRange.clipKind,
            startBeat: rawStart,
            endBeat: rawEnd,
          });
        }
      } else if (marqueeDrag) {
        const colStep = getVisibleColumnSnapStep(gridDivision, pixelsPerBar, e.altKey);
        const curBeat = snapBeatToGrid(getBeatAtClientX(e.clientX), colStep);
        const rowEls = Array.from(document.querySelectorAll<HTMLElement>('[data-track-row-id]'));
        let curRowIdx = marqueeDrag.currentRowIdx;
        if (rowEls.length > 0) {
          for (let i = 0; i < rowEls.length; i++) {
            const r = rowEls[i].getBoundingClientRect();
            if (e.clientY >= r.top && e.clientY <= r.bottom) {
              curRowIdx = i;
              break;
            }
          }
          if (e.clientY < rowEls[0].getBoundingClientRect().top) curRowIdx = 0;
          if (e.clientY > rowEls[rowEls.length - 1].getBoundingClientRect().bottom) curRowIdx = rowEls.length - 1;
        }
        const movedEnough =
          marqueeDrag.hasMoved ||
          Math.abs(e.clientX - marqueeDrag.startX) >= 4 ||
          Math.abs(e.clientY - marqueeDrag.startY) >= 4;

        setMarqueeDrag((prev) =>
          prev
            ? {
                ...prev,
                currentX: e.clientX,
                currentY: e.clientY,
                currentBeat: curBeat,
                currentRowIdx: curRowIdx,
                hasMoved: movedEnough,
              }
            : null
        );

        if (movedEnough) {
          const resolved = resolveUnifiedDragSelection({
            tracks,
            startRowIdx: marqueeDrag.startRowIdx,
            currentRowIdx: curRowIdx,
            startBeat: marqueeDrag.startBeat,
            currentBeat: curBeat,
            snapStepBeats: colStep,
            hasMoved: true,
            additive: marqueeDrag.additive,
            existingSelectedClips: selectedClips,
          });
          setGridHighlight(null);
          setSelection(null);
          setSelectedClip(null);
          setSelectedClips(resolved.selectedClips);
        }
      } else if (resizingClip) {
        const deltaX = e.clientX - resizingClip.startX;
        const resStep = getVisibleColumnSnapStep(gridDivision, pixelsPerBar, e.altKey);
        const resizeTrack = tracks.find((t) => t.id === resizingClip.trackId);
        const laneClips: Array<{ id: string; startBeat: number; durationBeats: number }> = resizeTrack
          ? resizingClip.clipKind === 'audio'
            ? getTrackAudioClips(resizeTrack)
            : getTrackMidiClips(resizeTrack)
          : [];

        if (resizingClip.edge === 'right') {
          const rawEndBeat = resizingClip.initialStartBeat + resizingClip.initialDurationBeats + deltaX / pixelsPerBeat;
          const snappedEndBeat = snapBeatToGrid(rawEndBeat, resStep);
          const desiredDur = Math.max(0.25, snappedEndBeat - resizingClip.initialStartBeat);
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
          const snappedStartBeat = snapBeatToGrid(
            Math.max(0, resizingClip.initialStartBeat + deltaX / pixelsPerBeat),
            resStep
          );
          const rawStart = Math.max(0, Math.min(maxStart, snappedStartBeat));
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
          const activeTargets = resolveActiveClipTargets();
          const isPartOfMulti =
            activeTargets.length > 1 &&
            activeTargets.some(
              (c) =>
                c.trackId === draggingClip.sourceTrackId &&
                c.clipId === draggingClip.clipId &&
                c.clipKind === draggingClip.clipKind
            );
          if (
            isPartOfMulti &&
            draggingClip.targetTrackId !== '__new__' &&
            onMoveSelectedClips
          ) {
            const deltaBeats = draggingClip.targetStartBeat - draggingClip.initialStartBeat;
            const srcIdx = tracks.findIndex((t) => t.id === draggingClip.sourceTrackId);
            const destIdx = tracks.findIndex((t) => t.id === draggingClip.targetTrackId);
            const deltaTrackIdx = srcIdx >= 0 && destIdx >= 0 ? destIdx - srcIdx : 0;
            const moved = onMoveSelectedClips(activeTargets, deltaBeats, deltaTrackIdx);
            setSelectedClips(moved);
          } else {
            onMoveClip?.(
              draggingClip.sourceTrackId,
              draggingClip.clipId,
              draggingClip.clipKind,
              draggingClip.targetTrackId,
              draggingClip.targetStartBeat
            );
          }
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
        const ref: SelectedClipRef = {
          trackId: selectingRange.trackId,
          clipId: selectingRange.clipId,
          clipKind: selectingRange.clipKind,
        };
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
          setSelectedClips([ref]);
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

      if (marqueeDrag) {
        const colStep = getVisibleColumnSnapStep(gridDivision, pixelsPerBar, false);
        const resolved = resolveUnifiedDragSelection({
          tracks,
          startRowIdx: marqueeDrag.startRowIdx,
          currentRowIdx: marqueeDrag.hasMoved ? marqueeDrag.currentRowIdx : marqueeDrag.startRowIdx,
          startBeat: marqueeDrag.startBeat,
          currentBeat: marqueeDrag.hasMoved ? marqueeDrag.currentBeat : marqueeDrag.startBeat,
          snapStepBeats: colStep,
          hasMoved: marqueeDrag.hasMoved,
          additive: marqueeDrag.additive,
          existingSelectedClips: selectedClips,
        });
        setSelectedClips(resolved.selectedClips);
        setGridHighlight(resolved.gridSelection);
        if (!marqueeDrag.additive) {
          setSelectedClip(null);
          setSelection(null);
        }
        setMarqueeDrag(null);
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

    if (draggingClip || draggingSelection || selectingRange || marqueeDrag || resizingClip) {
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
    marqueeDrag,
    resizingClip,
    pixelsPerBar,
    pixelsPerBeat,
    gridDivision,
    gridStepBeats,
    totalBars,
    resolveActiveClipTargets,
    getBeatAtClientX,
    getDropTargetAtPoint,
    onMoveClip,
    onMoveSelectedClips,
    onExtractSelection,
    onResizeClip,
    onCommitClipResize,
    onScrubTimeline,
    isPlaying,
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

  // Sync Overview Lens & Visible Window with Timeline Scroll (rAF-throttled for 60fps silky smoothness)
  const syncViewportNow = useCallback(() => {
    const container = scrollContainerRef.current;
    if (!container) return;
    let scrollLeft = container.scrollLeft;
    const visibleWidth = Math.max(100, container.clientWidth - (isTrackControlsMinimized ? 36 : 256));

    // Seamlessly recenter virtual window when scrolling near edges during ultra-deep sample zoom
    if (worldTimelineWidth > MAX_DOM_TIMELINE_PX) {
      const nearLeft = scrollLeft < 400_000 && windowOriginPx > 0;
      const nearRight =
        scrollLeft > MAX_DOM_TIMELINE_PX - visibleWidth - 400_000 &&
        windowOriginPx + MAX_DOM_TIMELINE_PX < worldTimelineWidth - 100;
      if (nearLeft || nearRight) {
        const worldScroll = windowOriginPx + scrollLeft;
        const win = computeAnchoredTimelineWindow({
          worldScrollLeft: worldScroll,
          worldWidth: worldTimelineWidth,
          maxDomWidth: MAX_DOM_TIMELINE_PX,
          viewportWidth: visibleWidth,
        });
        pendingScrollLeftRef.current = win.localScrollLeft;
        setWindowOriginPx(win.windowOriginPx);
        scrollLeft = win.localScrollLeft;
      }
    } else if (windowOriginPx !== 0) {
      setWindowOriginPx(0);
    }

    const worldScroll = windowOriginPx + scrollLeft;
    if (Math.abs(lastSyncRef.current.scrollLeft - scrollLeft) >= 0.5) {
      lastSyncRef.current.scrollLeft = scrollLeft;
      setScrollLeftPx(scrollLeft);
    }
    if (Math.abs(lastSyncRef.current.visibleWidth - visibleWidth) >= 1) {
      lastSyncRef.current.visibleWidth = visibleWidth;
      setViewportWidthPx(visibleWidth);
    }

    const leftNorm = Math.max(0, Math.min(1, worldScroll / Math.max(1, worldTimelineWidth)));
    const widthNorm = Math.max(0.015, Math.min(1, visibleWidth / Math.max(1, worldTimelineWidth)));
    if (
      Math.abs(lastSyncRef.current.leftNorm - leftNorm) >= 0.0005 ||
      Math.abs(lastSyncRef.current.widthNorm - widthNorm) >= 0.0005
    ) {
      lastSyncRef.current.leftNorm = leftNorm;
      lastSyncRef.current.widthNorm = widthNorm;
      setViewportLens({ leftNorm, widthNorm });
    }
  }, [worldTimelineWidth, windowOriginPx, isTrackControlsMinimized]);

  const updateViewportLens = useCallback(() => {
    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null;
      syncViewportNow();
    });
  }, [syncViewportNow]);

  useEffect(() => {
    syncViewportNow();
    window.addEventListener('resize', updateViewportLens);
    return () => {
      window.removeEventListener('resize', updateViewportLens);
      if (scrollRafRef.current !== null) {
        cancelAnimationFrame(scrollRafRef.current);
        scrollRafRef.current = null;
      }
    };
  }, [syncViewportNow, updateViewportLens]);

  // Smooth rAF-glided Wheel Zoom (anchored under cursor) & Shift+Wheel Horizontal Pan
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    const flushWheelZoom = () => {
      wheelRafRef.current = null;
      const pending = wheelPendingRef.current;
      wheelPendingRef.current = null;
      const scroller = scrollContainerRef.current;
      if (!scroller) return;

      const {
        pixelsPerBar: curZoom,
        windowOriginPx: curOrigin,
        isTrackControlsMinimized: minimized,
      } = liveNavRef.current;

      if (pending) {
        const rect = scroller.getBoundingClientRect();
        const controlsW = minimized ? 36 : 256;
        const timelineVisW = Math.max(100, rect.width - controlsW);
        const anchorViewportX = Math.max(0, Math.min(timelineVisW, pending.clientX - rect.left));
        const curBeatPx = Math.max(0.25, curZoom / 4);
        const anchorBeat = Math.max(
          0,
          (curOrigin + scroller.scrollLeft + anchorViewportX) / curBeatPx
        );
        const prevTarget = wheelGlideRef.current?.targetZoom ?? curZoom;
        const nextTarget = Math.max(
          MIN_PX_PER_BAR,
          Math.min(MAX_PX_PER_BAR, prevTarget * pending.factor)
        );
        wheelGlideRef.current = {
          targetZoom: nextTarget,
          anchorBeat,
          anchorViewportX,
        };
      }

      const glide = wheelGlideRef.current;
      if (!glide) return;

      const ratio = glide.targetZoom / Math.max(MIN_PX_PER_BAR, curZoom);
      if (Math.abs(ratio - 1) <= 0.0025) {
        wheelGlideRef.current = null;
        applyAnchoredZoom(glide.targetZoom, glide.anchorBeat, glide.anchorViewportX);
        return;
      }

      const stepZoom = curZoom * Math.pow(ratio, 0.48);
      applyAnchoredZoom(stepZoom, glide.anchorBeat, glide.anchorViewportX);
      wheelRafRef.current = requestAnimationFrame(flushWheelZoom);
    };

    const handleWheel = (e: WheelEvent) => {
      if (e.altKey) {
        return; // Alt+Wheel preserves normal vertical scrolling
      }
      const targetEl = e.target as HTMLElement | null;
      if (
        !targetEl ||
        targetEl.closest?.(
          '[data-track-controls], [data-knob-container], input, select, textarea, button, [data-track-appearance-trigger]'
        )
      ) {
        return; // Never zoom when scrolling over Track Controls, knobs, inputs, or popovers
      }
      const isHoveringTimesBar = Boolean(targetEl.closest?.('[data-testid="timeline-ruler"]'));
      if (e.shiftKey && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        const unitScale = e.deltaMode === 1 ? 24 : 1;
        container.scrollLeft += e.deltaY * unitScale;
        return;
      }
      if (
        !e.ctrlKey &&
        !e.metaKey &&
        Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.15 &&
        Math.abs(e.deltaX) > 2
      ) {
        e.preventDefault();
        const unitScale = e.deltaMode === 1 ? 24 : 1;
        container.scrollLeft += e.deltaX * unitScale;
        return;
      }
      // Context-aware zoom: ONLY zoom when mouse is hovering on the Timeline Times Bar (ruler)
      // When hovering over clips or track lanes, leave wheel free for normal vertical scrolling up/down
      if (!isHoveringTimesBar) {
        return;
      }
      if (e.deltaY !== 0) {
        e.preventDefault();
        const factor = computeSmoothWheelZoomFactor(e.deltaY, e.deltaMode, 0.005);
        if (wheelPendingRef.current) {
          wheelPendingRef.current.factor *= factor;
          wheelPendingRef.current.clientX = e.clientX;
        } else {
          wheelPendingRef.current = { factor, clientX: e.clientX };
        }
        if (wheelRafRef.current === null) {
          wheelRafRef.current = requestAnimationFrame(flushWheelZoom);
        }
      }
    };

    container.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      container.removeEventListener('wheel', handleWheel);
      if (wheelRafRef.current !== null) {
        cancelAnimationFrame(wheelRafRef.current);
        wheelRafRef.current = null;
      }
      wheelPendingRef.current = null;
      wheelGlideRef.current = null;
    };
  }, [applyAnchoredZoom]);

  // Smooth rAF-coalesced Hand-Panning (Middle mouse drag or Alt+Left drag)
  useEffect(() => {
    if (!panDrag) return;
    let latestX = panDrag.startX;
    let latestY = panDrag.startY;

    const flushPan = () => {
      panRafRef.current = null;
      const container = scrollContainerRef.current;
      if (!container) return;
      const {
        worldTimelineWidth: curWorldW,
        viewportWidthPx: curViewW,
        windowOriginPx: curOrigin,
      } = liveNavRef.current;
      const dx = latestX - panDrag.startX;
      const dy = latestY - panDrag.startY;
      const desiredWorldScroll = Math.max(0, panDrag.startWorldScrollLeft - dx);
      if (curWorldW > MAX_DOM_TIMELINE_PX) {
        const win = computeAnchoredTimelineWindow({
          worldScrollLeft: desiredWorldScroll,
          worldWidth: curWorldW,
          maxDomWidth: MAX_DOM_TIMELINE_PX,
          viewportWidth: curViewW,
        });
        if (Math.abs(win.windowOriginPx - curOrigin) > 100) {
          pendingScrollLeftRef.current = win.localScrollLeft;
          setWindowOriginPx(win.windowOriginPx);
        } else {
          container.scrollLeft = Math.max(0, desiredWorldScroll - curOrigin);
        }
      } else {
        container.scrollLeft = desiredWorldScroll;
      }
      container.scrollTop = Math.max(0, panDrag.startScrollTop - dy);
    };

    const handleMouseMove = (e: MouseEvent) => {
      latestX = e.clientX;
      latestY = e.clientY;
      if (panRafRef.current === null) {
        panRafRef.current = requestAnimationFrame(flushPan);
      }
    };
    const handleMouseUp = () => setPanDrag(null);
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      if (panRafRef.current !== null) {
        cancelAnimationFrame(panRafRef.current);
        panRafRef.current = null;
      }
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [panDrag]);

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
      const targetWorldScroll = targetLeftNorm * worldTimelineWidth;
      const win = computeAnchoredTimelineWindow({
        worldScrollLeft: targetWorldScroll,
        worldWidth: worldTimelineWidth,
        maxDomWidth: MAX_DOM_TIMELINE_PX,
        viewportWidth: viewportWidthPx,
      });
      pendingScrollLeftRef.current = win.localScrollLeft;
      setWindowOriginPx(win.windowOriginPx);
      scrollContainerRef.current.scrollLeft = win.localScrollLeft;
      const targetBeat = clickNorm * totalBars * 4;
      onScrubTimeline(targetBeat);
      setIsDraggingLens(true);
      setLensDragStartX(e.clientX);
      setLensInitialLeftNorm(targetLeftNorm);
    }
  };

  useEffect(() => {
    if (!isDraggingLens) return;
    let latestClientX = lensDragStartX;

    const flushLens = () => {
      lensRafRef.current = null;
      if (!overviewRef.current || !scrollContainerRef.current) return;
      const rect = overviewRef.current.getBoundingClientRect();
      const deltaX = latestClientX - lensDragStartX;
      const deltaNorm = deltaX / Math.max(1, rect.width);

      const newLeftNorm = Math.max(
        0,
        Math.min(1 - viewportLens.widthNorm, lensInitialLeftNorm + deltaNorm)
      );

      const { worldTimelineWidth: curWorldW, viewportWidthPx: curViewW } = liveNavRef.current;
      const targetWorldScroll = newLeftNorm * curWorldW;
      if (curWorldW > MAX_DOM_TIMELINE_PX) {
        const win = computeAnchoredTimelineWindow({
          worldScrollLeft: targetWorldScroll,
          worldWidth: curWorldW,
          maxDomWidth: MAX_DOM_TIMELINE_PX,
          viewportWidth: curViewW,
        });
        pendingScrollLeftRef.current = win.localScrollLeft;
        setWindowOriginPx(win.windowOriginPx);
        scrollContainerRef.current.scrollLeft = win.localScrollLeft;
      } else {
        scrollContainerRef.current.scrollLeft = targetWorldScroll;
      }
    };

    const handleMouseMove = (e: MouseEvent) => {
      latestClientX = e.clientX;
      if (lensRafRef.current === null) {
        lensRafRef.current = requestAnimationFrame(flushLens);
      }
    };

    const handleMouseUp = () => {
      if (lensRafRef.current !== null) {
        cancelAnimationFrame(lensRafRef.current);
        lensRafRef.current = null;
      }
      setIsDraggingLens(false);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);

    return () => {
      if (lensRafRef.current !== null) {
        cancelAnimationFrame(lensRafRef.current);
        lensRafRef.current = null;
      }
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [
    isDraggingLens,
    lensDragStartX,
    lensInitialLeftNorm,
    viewportLens.widthNorm,
  ]);

  // Ruler click-to-play, 2D hold-drag (vertical zoom + horizontal slide), & top-strip drag-to-loop
  const handleRulerMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickedBeat = Math.max(0, (e.clientX - rect.left + windowOriginPx) / pixelsPerBeat);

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
    let hasDraggedLive = Boolean(rulerInteract?.hasDragged);
    let latestX = rulerInteract?.startX ?? 0;
    let latestY = rulerInteract?.startY ?? 0;

    const flushRulerDrag = () => {
      rulerRafRef.current = null;
      if (!rulerInteract) return;
      const dx = latestX - rulerInteract.startX;
      const dy = latestY - rulerInteract.startY;
      const nextZoom = computeDragZoomLevel({
        startZoom: rulerInteract.startZoom,
        deltaY: dy,
        minZoom: MIN_PX_PER_BAR,
        maxZoom: MAX_PX_PER_BAR,
        sensitivity: 0.017,
      });
      applyAnchoredZoom(nextZoom, rulerInteract.clickedBeat, rulerInteract.pointerOffsetX + dx);
    };

    const handleMouseMove = (e: MouseEvent) => {
      if (loopBarDrag) {
        const deltaBeats = (e.clientX - loopBarDrag.startX) / Math.max(1, pixelsPerBeat);
        const snapStep = getVisibleColumnSnapStep(gridDivision, pixelsPerBar, e.altKey);
        const next = computeUpdatedLoopRange({
          mode: loopBarDrag.mode,
          initialStartBeat: loopBarDrag.initialStartBeat,
          initialEndBeat: loopBarDrag.initialEndBeat,
          deltaBeats,
          snapStepBeats: snapStep,
          minLengthBeats: 0.5,
        });
        onSetLoopRange?.(next.startBeat, next.endBeat);
        return;
      }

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
        latestX = e.clientX;
        latestY = e.clientY;
        const dx = latestX - rulerInteract.startX;
        const dy = latestY - rulerInteract.startY;
        if (!hasDraggedLive && (Math.abs(dx) >= 4 || Math.abs(dy) >= 4)) {
          hasDraggedLive = true;
          setRulerInteract((prev) => (prev ? { ...prev, hasDragged: true } : prev));
        }
        if (hasDraggedLive && rulerRafRef.current === null) {
          rulerRafRef.current = requestAnimationFrame(flushRulerDrag);
        }
      }
    };

    const handleMouseUp = () => {
      if (rulerRafRef.current !== null) {
        cancelAnimationFrame(rulerRafRef.current);
        rulerRafRef.current = null;
      }
      if (loopBarDrag) setLoopBarDrag(null);
      if (isSelectingLoop) setIsSelectingLoop(false);
      if (rulerInteract) {
        if (!hasDraggedLive) {
          if (isPlaying && onPlayFromBeat) {
            onPlayFromBeat(rulerInteract.clickedBeat);
          } else {
            onScrubTimeline(rulerInteract.clickedBeat);
          }
        }
        setRulerInteract(null);
      }
    };

    if (loopBarDrag || isSelectingLoop || rulerInteract) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }

    return () => {
      if (rulerRafRef.current !== null) {
        cancelAnimationFrame(rulerRafRef.current);
        rulerRafRef.current = null;
      }
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [
    loopBarDrag,
    isSelectingLoop,
    dragStartBeat,
    rulerInteract,
    isPlaying,
    pixelsPerBar,
    pixelsPerBeat,
    gridDivision,
    getBeatAtClientX,
    applyAnchoredZoom,
    onSetLoopRange,
    onPlayFromBeat,
    onScrubTimeline,
  ]);

  // Unified Drop Handler for ANY track lane, clip, OR empty bottom space
  const handleDropOnTarget = async (
    e: React.DragEvent<HTMLDivElement>,
    targetTrackId: string | '__new__',
    targetClip?: { clipId: string; clipKind: 'audio' | 'midi' }
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverTarget(null);

    const rawBeat = getBeatAtClientX(e.clientX);
    const colSnap = getVisibleColumnSnapStep(gridDivision, pixelsPerBar, false);
    const dropBeat = snapBeatToGrid(rawBeat, colSnap);

    // 1. OS / Desktop audio file dropped (MP3, WAV, OGG, FLAC, M4A, AAC)
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const file = e.dataTransfer.files[0];
      if (
        file &&
        (file.type.startsWith('audio/') || /\.(mp3|wav|ogg|flac|m4a|aac)$/i.test(file.name))
      ) {
        await onDropAssetOnTrack?.(targetTrackId, dropBeat, { kind: 'file', file }, targetClip);
        return;
      }
    }

    // 2. Studio Browser JSON payload (Instrument, Sample, or My Library User Sample)
    const jsonStr = e.dataTransfer.getData('application/json');
    if (jsonStr) {
      try {
        const parsed = JSON.parse(jsonStr);
        if (parsed?.dragKind === 'instrument') {
          await onDropAssetOnTrack?.(
            targetTrackId,
            dropBeat,
            {
              kind: 'instrument',
              instrumentPreset: parsed,
            },
            targetClip
          );
          return;
        }
        if (parsed?.dragKind === 'userSample' || parsed?.category === 'User Custom') {
          await onDropAssetOnTrack?.(
            targetTrackId,
            dropBeat,
            {
              kind: 'userSample',
              userSample: parsed,
            },
            targetClip
          );
          return;
        }
        if (parsed?.dragKind === 'masterFx' && parsed.effectId) {
          await onDropAssetOnTrack?.(
            targetTrackId,
            dropBeat,
            {
              kind: 'masterFx',
              masterFxId: parsed.effectId as MasterFxId,
            },
            targetClip
          );
          return;
        }
        if (parsed && parsed.name) {
          await onDropAssetOnTrack?.(
            targetTrackId,
            dropBeat,
            {
              kind: 'sample',
              sampleItem: parsed,
            },
            targetClip
          );
          return;
        }
      } catch {
        // ignore JSON parse issues
      }
    }

    // 3. VST Effect or Simpler fallback drop
    const vstId = e.dataTransfer.getData('vst-id') || e.dataTransfer.getData('text/plain');
    if (vstId === 'sampler' || vstId === 'Simpler' || vstId === 'Custom Simpler') {
      await onDropAssetOnTrack?.(
        targetTrackId,
        dropBeat,
        {
          kind: 'instrument',
          instrumentPreset: {
            name: 'Simpler',
            type: 'midi',
            instrumentType: 'sampler',
          },
        },
        targetClip
      );
      return;
    }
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
          : gridStepBeats >= 0.25
          ? '1/16'
          : '1/32'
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

    const tokens = deriveTrackVisualTokens(track.color);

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
          let color = tokens.noteColor;
          if (isDrum) {
            const padIdx = Math.max(0, Math.min(15, n.pitch - 36));
            color = track.drumPads?.[padIdx]?.color || tokens.noteColor;
          }

          const opacity = 0.65 + 0.35 * ((n.velocity ?? 100) / 127);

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
    <div
      data-testid="arrangement-timeline-root"
      className="relative z-0 flex-1 flex flex-col overflow-hidden select-none bg-[var(--daw-bg)] text-[var(--daw-text)] min-w-0"
    >
      {/* 1. ABLETON ARRANGEMENT OVERVIEW BAR + GRID DENSITY + ZOOM */}
      <div className="h-7 bg-[var(--daw-surface-alt)] border-b border-[var(--daw-border)] flex items-center px-2 shrink-0 relative select-none gap-2 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-1.5 text-[9px] font-mono text-[var(--daw-text-subtle)] shrink-0">
          <MoveHorizontal className="w-3 h-3 text-[var(--daw-accent)]" />
          <span className="hidden lg:inline uppercase font-bold tracking-wider">Overview</span>
        </div>

        {/* Overview Scrubber Canvas */}
        <div
          ref={overviewRef}
          onMouseDown={handleOverviewMouseDown}
          className="flex-1 min-w-[100px] h-3.5 bg-[var(--daw-well-bg)] border border-[var(--daw-border)] rounded-xs relative cursor-pointer overflow-hidden"
          title="Drag lens or click to navigate arrangement"
        >
          <div className="absolute inset-0 flex flex-col justify-around py-0.5 opacity-45 pointer-events-none">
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
              className="absolute top-0 bottom-0 bg-[var(--daw-accent-soft)] border-x border-[var(--daw-accent)] pointer-events-none"
              style={{
                left: `${(loopStartBeat / (totalBars * 4)) * 100}%`,
                width: `${((loopEndBeat - loopStartBeat) / (totalBars * 4)) * 100}%`,
              }}
            />
          )}
          <div
            className="absolute top-0 bottom-0 w-0.5 bg-[var(--daw-accent)] pointer-events-none z-10"
            style={{ left: `${(currentBeat / (totalBars * 4)) * 100}%` }}
          />
          <div
            className={`absolute top-0 bottom-0 rounded-xs transition-colors cursor-grab active:cursor-grabbing border-y border-x border-[var(--daw-accent)] ${
              isDraggingLens
                ? 'bg-[var(--daw-accent)]/35 shadow-sm'
                : 'bg-[var(--daw-accent)]/20 hover:bg-[var(--daw-accent)]/28'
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
          className="flex items-center gap-0.5 bg-[var(--daw-well-bg)] px-1 py-0.5 rounded border border-[var(--daw-border)] text-[8.5px] font-mono shrink-0"
        >
          <span className="text-[var(--daw-text-subtle)] px-0.5">Grid:</span>
          <button
            onClick={() => stepGridDivision(-1)}
            className="px-1 text-[var(--daw-text-muted)] hover:text-[var(--daw-accent)] font-bold cursor-pointer"
            title="Wider Grid (Fewer Lines)"
          >
            -
          </button>
          {GRID_DIVISIONS.map((g) => (
            <button
              key={g.id}
              onClick={() => setGridDivision(g.id)}
              data-testid={`grid-btn-${g.id}`}
              className={`px-1 py-0.2 rounded transition-colors cursor-pointer ${
                gridDivision === g.id
                  ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] font-bold'
                  : 'text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
              }`}
              title={`Snap & Draw Timeline Grid Lines: ${
                g.id === 'adaptive' ? `Auto (${getAdaptiveGridLabel(gridStepBeats)})` : g.label
              }`}
            >
              {g.id === 'adaptive' ? `Auto (${getAdaptiveGridLabel(gridStepBeats)})` : g.label}
            </button>
          ))}
          <button
            onClick={() => stepGridDivision(1)}
            className="px-1 text-[var(--daw-text-muted)] hover:text-[var(--daw-accent)] font-bold cursor-pointer"
            title="Narrower Grid (More Lines)"
          >
            +
          </button>
        </div>

        {/* Zoom Slider (Exponential 40px .. 4,194,304px per bar for flat individual-sample waveform detail) */}
        <div className="flex items-center gap-1 bg-[var(--daw-well-bg)] px-1.5 py-0.5 rounded border border-[var(--daw-border)] text-[8.5px] font-mono shrink-0">
          <span className="text-[var(--daw-text-subtle)]">Zoom:</span>
          <button
            onClick={() => {
              applyAnchoredZoom(pixelsPerBar * 0.65, getSmartZoomAnchorBeat(), viewportWidthPx * 0.5);
            }}
            className="px-1 text-[var(--daw-text-muted)] hover:text-[var(--daw-accent)] font-bold cursor-pointer"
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
            step={2}
            value={Math.round(
              (Math.log(Math.max(MIN_PX_PER_BAR, Math.min(MAX_PX_PER_BAR, pixelsPerBar)) / MIN_PX_PER_BAR) /
                Math.log(MAX_PX_PER_BAR / MIN_PX_PER_BAR)) *
                1000
            )}
            onChange={(e) => {
              const t = Number(e.target.value) / 1000;
              const nextZoom = MIN_PX_PER_BAR * Math.pow(MAX_PX_PER_BAR / MIN_PX_PER_BAR, t);
              applyAnchoredZoom(nextZoom, getSmartZoomAnchorBeat(), viewportWidthPx * 0.5);
            }}
            className="w-20 h-1 bg-[var(--daw-control-border)] rounded appearance-none cursor-pointer accent-[var(--daw-accent)]"
            title="Slide to zoom up to flat individual PCM sample curves (Scroll mouse wheel on timeline times bar to zoom at cursor, or drag top ruler)"
          />
          <button
            onClick={() => {
              applyAnchoredZoom(pixelsPerBar * 1.55, getSmartZoomAnchorBeat(), viewportWidthPx * 0.5);
            }}
            className="px-1 text-[var(--daw-text-muted)] hover:text-[var(--daw-accent)] font-bold cursor-pointer"
            title="Zoom In"
          >
            +
          </button>
          <span className="text-[7.5px] text-[var(--daw-accent)] w-11 text-right font-bold tabular-nums">
            {pixelsPerBar >= 1_000_000
              ? `${(pixelsPerBar / 1_000_000).toFixed(2)}M`
              : pixelsPerBar >= 1000
              ? `${(pixelsPerBar / 1000).toFixed(1)}k`
              : `${Math.round(pixelsPerBar)}`}
          </span>
        </div>

        {/* Ruler Mode */}
        <div className="hidden md:flex items-center bg-[var(--daw-well-bg)] p-0.5 rounded border border-[var(--daw-border)] text-[8px] font-mono shrink-0">
          {(['both', 'seconds', 'bars'] as const).map((m) => (
            <button
              key={m}
              onClick={() => setRulerMode(m)}
              className={`px-1.5 py-0.2 rounded transition-colors cursor-pointer ${
                rulerMode === m
                  ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] font-bold'
                  : 'text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
              }`}
            >
              {m === 'both' ? 'Bar+Sec' : m === 'seconds' ? 'Secs' : 'Bars'}
            </button>
          ))}
        </div>

        <button
          onClick={() => setExtraTimelineBars((b) => b + 32)}
          className="px-1.5 py-0.5 rounded bg-[var(--daw-control-bg)] hover:bg-[var(--daw-control-hover-bg)] border border-[var(--daw-control-border)] text-[var(--daw-accent)] text-[8px] font-mono font-bold shrink-0 cursor-pointer"
        >
          +32 Bars
        </button>

        {hasClipboardItem && (
          <button
            type="button"
            data-testid="overview-paste-btn"
            onClick={() => onPasteAtPlayhead?.(selectedTrackId)}
            className="px-2 py-0.5 rounded bg-[var(--daw-accent-soft)] hover:bg-[var(--daw-accent)] hover:text-[var(--daw-accent-ink)] border border-[var(--daw-accent-ring)] text-[var(--daw-accent)] text-[8.5px] font-mono font-bold flex items-center gap-1 shrink-0 transition-colors cursor-pointer"
            title={`Paste "${clipboardLabel || 'Copied Clip'}" at Playhead Beat ${currentBeat.toFixed(2)} (Ctrl+V)`}
          >
            <ClipboardPaste className="w-2.5 h-2.5" />
            <span>Paste (Ctrl+V)</span>
          </button>
        )}
      </div>

      {/* Active Selection / Multi-Clip / Highlighted Range Strip (point-clicks render only the sleek column line) */}
      {(selection || selectedClip || selectedClips.length > 0 || (gridHighlight && !gridHighlight.isPointClick)) && (
        <div
          data-testid="clip-selection-bar"
          className="absolute top-0 left-0 right-0 z-40 h-7 bg-[var(--daw-surface-elevated)] border-b border-[var(--daw-border-strong)] px-3 flex items-center justify-between text-[10px] font-mono text-[var(--daw-text-muted)] shrink-0 shadow-sm"
        >
          <div className="flex items-center gap-2 truncate">
            <span className="px-1.5 py-0.2 rounded bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] font-bold shrink-0">
              {selection
                ? 'Selected Portion'
                : selectedClips.length > 1
                ? `${selectedClips.length} Clips Selected`
                : selectedClip
                ? `Clip: ${selectedClip.name}`
                : gridHighlight?.isPointClick
                ? 'Selected Column'
                : 'Selected Range'}
            </span>
            {selection ? (
              <span className="shrink-0 text-[var(--daw-text)] font-medium">
                Beats {selection.startBeat.toFixed(2)} – {selection.endBeat.toFixed(2)} (
                {(selection.endBeat - selection.startBeat).toFixed(2)}b)
              </span>
            ) : selectedClips.length > 1 ? (
              <span className="shrink-0 text-[var(--daw-text)] font-medium">
                Arrow keys to move • Ctrl+D to duplicate • Del to remove
              </span>
            ) : selectedClip ? (
              <span className="shrink-0 text-[var(--daw-text)] font-medium">
                Beats {selectedClip.startBeat.toFixed(2)} –{' '}
                {(selectedClip.startBeat + selectedClip.durationBeats).toFixed(2)} (
                {selectedClip.durationBeats.toFixed(2)}b)
              </span>
            ) : (
              gridHighlight && (
                <span className="shrink-0 text-[var(--daw-text)] font-medium">
                  Beats {gridHighlight.startBeat.toFixed(2)} – {gridHighlight.endBeat.toFixed(2)} (
                  {(gridHighlight.endBeat - gridHighlight.startBeat).toFixed(2)}b
                  {gridHighlight.trackIds.length > 1 ? ` · ${gridHighlight.trackIds.length} tracks` : ''})
                </span>
              )
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {gridHighlight && !gridHighlight.isPointClick && onCreateEmptyMidiClip && (
              <button
                type="button"
                data-testid="add-empty-midi-clip-btn"
                onClick={() => {
                  const dur = Math.max(0.25, gridHighlight.endBeat - gridHighlight.startBeat);
                  const createdRefs: SelectedClipRef[] = [];
                  let lastCreated: {
                    trackId: string;
                    clipId: string;
                    startBeat: number;
                    durationBeats: number;
                    name: string;
                  } | null = null;
                  for (const tid of gridHighlight.trackIds) {
                    const created = onCreateEmptyMidiClip(tid, gridHighlight.startBeat, dur);
                    if (created) {
                      createdRefs.push({
                        trackId: created.trackId,
                        clipId: created.clipId,
                        clipKind: 'midi',
                      });
                      lastCreated = created;
                    }
                  }
                  setGridHighlight(null);
                  if (createdRefs.length > 0) {
                    setSelectedClips(createdRefs);
                    if (createdRefs.length === 1 && lastCreated) {
                      setSelectedClip({
                        trackId: lastCreated.trackId,
                        clipId: lastCreated.clipId,
                        clipKind: 'midi',
                        startBeat: lastCreated.startBeat,
                        durationBeats: lastCreated.durationBeats,
                        name: lastCreated.name,
                      });
                    } else {
                      setSelectedClip(null);
                    }
                  }
                }}
                className="px-2.5 py-0.5 rounded bg-[var(--daw-accent)] hover:brightness-110 text-[var(--daw-accent-ink)] font-bold flex items-center gap-1 transition-all cursor-pointer"
                title="Create an empty MIDI clip inside the highlighted grid area"
              >
                <Plus className="w-3 h-3" />
                <span>Add MIDI Clip</span>
              </button>
            )}

            {(selection || selectedClip || selectedClips.length > 0) && (
              <button
                type="button"
                data-testid="copy-selection-btn"
                onClick={() => {
                  if (selection) {
                    onCopyTimelineSelection?.(selection);
                  } else {
                    const targets = resolveActiveClipTargets();
                    if (targets[0]) onCopyWholeClip?.(targets[0]);
                  }
                }}
                className="px-2 py-0.5 rounded bg-[var(--daw-control-bg)] hover:bg-[var(--daw-accent)] hover:text-[var(--daw-accent-ink)] text-[var(--daw-accent)] border border-[var(--daw-control-border)] font-bold flex items-center gap-1 transition-colors cursor-pointer"
                title="Copy selected portion or clip to timeline clipboard (Ctrl+C)"
              >
                <Copy className="w-3 h-3" />
                <span>Copy</span>
              </button>
            )}

            {hasClipboardItem && (
              <button
                type="button"
                data-testid="paste-selection-btn"
                onClick={() => onPasteAtPlayhead?.(selectedTrackId)}
                className="px-2 py-0.5 rounded bg-[var(--daw-control-bg)] hover:bg-[var(--daw-accent)] hover:text-[var(--daw-accent-ink)] text-[var(--daw-text)] border border-[var(--daw-control-border)] font-bold flex items-center gap-1 transition-colors cursor-pointer"
                title={`Paste "${clipboardLabel || 'Copied Clip'}" at Playhead Beat ${currentBeat.toFixed(2)} (Ctrl+V)`}
              >
                <ClipboardPaste className="w-3 h-3" />
                <span>Paste</span>
              </button>
            )}

            {(selectedClip || selectedClips.length > 0) && onDuplicateClips && (
              <button
                type="button"
                data-testid="duplicate-clips-btn"
                onClick={() => {
                  const targets = resolveActiveClipTargets();
                  const dup = onDuplicateClips(targets);
                  if (dup.length > 0) {
                    setSelection(null);
                    setSelectedClips(dup);
                  }
                }}
                className="px-2 py-0.5 rounded bg-[var(--daw-control-bg)] hover:bg-[var(--daw-accent)] hover:text-[var(--daw-accent-ink)] text-[var(--daw-accent)] border border-[var(--daw-control-border)] font-bold flex items-center gap-1 transition-colors cursor-pointer"
                title="Duplicate selected clip(s) (Ctrl+D)"
              >
                <Copy className="w-3 h-3" />
                <span>Duplicate (Ctrl+D)</span>
              </button>
            )}

            {onRenderClipInPlace && (selection || selectedClip) && selectedClips.length <= 1 && (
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
                className="px-2.5 py-0.5 rounded bg-[var(--daw-accent)] hover:brightness-110 text-[var(--daw-accent-ink)] font-bold flex items-center gap-1 transition-all disabled:opacity-50 cursor-pointer"
                title="Bounce selected clip directly in place as a real stereo PCM audio clip (Ctrl+Z to undo)"
              >
                <FileAudio className="w-3 h-3" />
                <span>{isRenderingClip ? 'Rendering...' : 'Render in Place'}</span>
              </button>
            )}

            {selection && (
              <button
                onClick={() => {
                  onSplitSelectionInPlace?.(selection);
                  setSelection(null);
                }}
                className="px-2 py-0.5 rounded bg-[var(--daw-control-bg)] hover:bg-[var(--daw-accent)] hover:text-[var(--daw-accent-ink)] text-[var(--daw-accent)] border border-[var(--daw-control-border)] font-bold flex items-center gap-1 transition-colors cursor-pointer"
                title="Isolate / Split selected portion into separate clips (Ctrl+E)"
              >
                <Scissors className="w-3 h-3" />
                <span>Separate</span>
              </button>
            )}

            {(selection || selectedClip || selectedClips.length > 0) && (
              <button
                type="button"
                data-testid="delete-clips-btn"
                onClick={() => {
                  if (selection) {
                    onDeleteClipSelection?.(selection);
                    setSelection(null);
                  } else {
                    const targets = resolveActiveClipTargets();
                    if (targets.length > 0) {
                      onDeleteClips?.(targets);
                      setSelectedClips([]);
                      setSelectedClip(null);
                    }
                  }
                }}
                className="px-2 py-0.5 rounded bg-red-500/15 hover:bg-red-500 text-red-500 dark:text-red-300 hover:text-white border border-red-500/30 font-bold transition-colors cursor-pointer"
                title="Delete selected item(s) (Delete / Backspace)"
              >
                {selection ? 'Delete Slice' : selectedClips.length > 1 ? `Delete (${selectedClips.length})` : 'Delete'}
              </button>
            )}

            <button
              onClick={() => {
                setSelection(null);
                setSelectedClip(null);
                setSelectedClips([]);
                setGridHighlight(null);
              }}
              className="px-1.5 py-0.5 rounded text-[var(--daw-text-subtle)] hover:text-[var(--daw-text)] cursor-pointer"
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
        onMouseDownCapture={(e) => {
          if (e.button === 1 || (e.button === 0 && e.altKey)) {
            if (!scrollContainerRef.current) return;
            e.preventDefault();
            e.stopPropagation();
            setPanDrag({
              startX: e.clientX,
              startY: e.clientY,
              startWorldScrollLeft: windowOriginPx + scrollContainerRef.current.scrollLeft,
              startScrollTop: scrollContainerRef.current.scrollTop,
            });
          }
        }}
        className={`flex-1 overflow-x-auto overflow-y-auto relative min-h-0 overscroll-contain ${
          panDrag ? 'cursor-grabbing' : ''
        }`}
      >
        <div
          className="flex flex-col relative min-h-full"
          style={{
            width: `${timelinePixelWidth + (isTrackControlsMinimized ? 36 : 256)}px`,
            minWidth: '100%',
          }}
        >
          {/* HEADER ROW: Ruler + Sticky Right Controls Header (Crisp opaque timeline surface) */}
          <div
            data-testid="timeline-ruler-header"
            className="flex h-9 bg-[var(--daw-surface)] border-b border-[var(--daw-border)] sticky top-0 z-30 shrink-0"
          >
            <div
              data-testid="timeline-ruler"
              data-timeline-surface="true"
              data-timeline-cursor-quiet="true"
              data-pixels-per-bar={pixelsPerBar}
              onMouseDown={handleRulerMouseDown}
              className={`h-full relative select-none shrink-0 bg-[var(--daw-surface)] ${
                rulerInteract?.hasDragged ? 'cursor-grabbing' : 'cursor-pointer'
              }`}
              style={{ width: `${timelinePixelWidth}px` }}
              title="Click to point playhead (or jump while playing) • Wheel zooms at cursor • Drag left/right to slide or up/down to zoom • Shift+Wheel pans"
            >
              <div className="absolute top-0 left-0 right-0 h-3 bg-[var(--daw-surface-alt)] border-b border-[var(--daw-border)] z-10">
                {isLooping && (
                  <div
                    data-testid="timeline-loop-bar"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setLoopBarDrag({
                        mode: 'move',
                        startX: e.clientX,
                        initialStartBeat: loopStartBeat,
                        initialEndBeat: loopEndBeat,
                      });
                    }}
                    className="absolute top-0 bottom-0 bg-[var(--daw-accent)] rounded-xs z-20 flex items-center justify-between cursor-grab active:cursor-grabbing select-none overflow-hidden"
                    style={{ left: `${loopStartX}px`, width: `${loopWidth}px` }}
                    title="Drag center to move loop • Drag [ or ] edges to resize"
                  >
                    <div
                      data-testid="timeline-loop-resize-left"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setLoopBarDrag({
                          mode: 'resize-left',
                          startX: e.clientX,
                          initialStartBeat: loopStartBeat,
                          initialEndBeat: loopEndBeat,
                        });
                      }}
                      className="h-full w-2.5 px-0.5 flex items-center justify-start cursor-ew-resize hover:bg-black/15 shrink-0"
                      title="Drag to resize loop start"
                    >
                      <span className="text-[8px] font-bold text-[var(--daw-accent-ink)] font-mono pointer-events-none">[</span>
                    </div>
                    <span className="text-[8px] font-bold text-[var(--daw-accent-ink)] font-mono uppercase pointer-events-none truncate px-0.5">
                      LOOP
                    </span>
                    <div
                      data-testid="timeline-loop-resize-right"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setLoopBarDrag({
                          mode: 'resize-right',
                          startX: e.clientX,
                          initialStartBeat: loopStartBeat,
                          initialEndBeat: loopEndBeat,
                        });
                      }}
                      className="h-full w-2.5 px-0.5 flex items-center justify-end cursor-ew-resize hover:bg-black/15 shrink-0"
                      title="Drag to resize loop end"
                    >
                      <span className="text-[8px] font-bold text-[var(--daw-accent-ink)] font-mono pointer-events-none">]</span>
                    </div>
                  </div>
                )}
              </div>

              <div
                ref={rulerPlayheadRef}
                className="absolute top-2 w-0 h-0 border-l-[4px] border-l-transparent border-r-[4px] border-r-transparent z-30 pointer-events-none -translate-x-1/2 will-change-transform"
                style={{
                  left: 0,
                  transform: `translate3d(${playheadX}px, 0, 0)`,
                  borderTop: '6px solid var(--daw-accent)',
                }}
              />

              <div
                className="relative h-full pt-3 overflow-hidden"
                style={buildTimelineRulerTicksBackground({
                  pixelsPerBar,
                  gridStepBeats,
                  majorBarColor: 'var(--daw-grid-major-bar)',
                  barColor: 'var(--daw-grid-bar-line)',
                  beatColor: 'var(--daw-grid-beat-line)',
                  subColor: 'var(--daw-grid-sub-line)',
                  phaseOffsetPx: windowOriginPx,
                })}
              >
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
                      className="absolute top-3 bottom-0 flex flex-col justify-end pb-0.5 pl-1.5 font-mono text-[var(--daw-text-subtle)] pointer-events-none"
                      style={{ left: `${barIdx * pixelsPerBar - windowOriginPx}px`, width: `${pixelsPerBar}px` }}
                    >
                      {(rulerMode === 'both' || rulerMode === 'bars') && (
                        <span className={isMajor ? 'font-bold text-[var(--daw-text)] text-[10px]' : 'text-[8.5px] opacity-65'}>
                          {barNum}
                        </span>
                      )}
                      {(rulerMode === 'both' || rulerMode === 'seconds') && (
                        <span className="text-[7.5px] text-[var(--daw-accent)] leading-none font-bold">
                          {pixelsPerBar >= 110 ? `${barSecExact.toFixed(1)}s` : timeString}
                        </span>
                      )}
                    </div>
                  );
                })}

                {pixelsPerBar >= 480 && (() => {
                  const secPerBeat = 60 / (bpm || 120);
                  const visStartSec = (worldScrollLeftPx / Math.max(1, pixelsPerBeat)) * secPerBeat;
                  const visEndSec = ((worldScrollLeftPx + viewportWidthPx) / Math.max(1, pixelsPerBeat)) * secPerBeat;
                  const subTicks = computeTimelineRulerTicks(visStartSec, visEndSec, 10);
                  return subTicks.map((tick, tIdx) => {
                    const tickBeat = tick.timeSec / secPerBeat;
                    const leftPx = tickBeat * pixelsPerBeat - windowOriginPx;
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
              <div
                data-testid="track-controls-header"
                data-track-controls="true"
                data-timeline-cursor-allow="true"
                className="sticky right-0 w-9 border-l border-[var(--daw-lane-divider)] liquid-glass-track-controls shrink-0 z-40 shadow-[-1px_0_0_var(--daw-lane-divider)] flex items-center justify-center"
              >
                <button
                  onClick={() => setIsTrackControlsMinimized(false)}
                  className="w-full h-full flex items-center justify-center text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] cursor-pointer liquid-glass-interactive"
                  title="Expand Track Controls"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div
                data-testid="track-controls-header"
                data-track-controls="true"
                data-timeline-cursor-allow="true"
                className="sticky right-0 w-64 border-l border-[var(--daw-lane-divider)] px-2 flex items-center justify-between text-[10px] font-bold uppercase text-[var(--daw-text-muted)] liquid-glass-track-controls shrink-0 z-40 shadow-[-1px_0_0_var(--daw-lane-divider)]"
              >
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setIsTrackControlsMinimized(true)}
                    className="p-1 rounded-[4px] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] hover:bg-[var(--daw-control-hover-bg)] liquid-glass-interactive cursor-pointer"
                    title="Minimize Track Controls"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                  <span className="tracking-wider">Track Controls</span>
                </div>
                <div className="flex items-center gap-1 font-mono text-[9px] lowercase">
                  <span className="text-[#697a70] uppercase text-[8px] mr-0.5 hidden sm:inline">H:</span>
                  {[
                    { label: 'S', h: 58 },
                    { label: 'M', h: 96 },
                    { label: 'L', h: 140 },
                  ].map((z) => (
                    <button
                      key={z.label}
                      onClick={() => {
                        setGlobalTrackHeight(z.h);
                        tracks.forEach((t) => onUpdateTrack(t.id, { trackHeight: z.h }));
                      }}
                      className={`px-1.5 py-0.2 rounded-[4px] liquid-glass-interactive uppercase font-bold cursor-pointer ${
                        globalTrackHeight === z.h
                          ? 'bg-[#2c4e41] border border-white/[0.16] text-[#e6f2ec]'
                          : 'bg-white/[0.04] border border-white/[0.06] text-[#8e9e95] hover:text-white hover:bg-white/[0.09]'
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
            data-testid="timeline-playhead"
            data-beat={currentBeat}
            className="absolute top-9 bottom-0 w-[1.5px] bg-[var(--daw-accent)] z-30 pointer-events-none will-change-transform"
            style={{
              left: 0,
              transform: `translate3d(${playheadX}px, 0, 0)`,
              boxShadow: '0 0 4px rgba(87, 217, 159, 0.35)',
            }}
          />

          {/* DYNAMIC ABLETON VERTICAL GRID LINES (GPU CSS repeating-gradient — zero DOM churn during zoom) */}
          <div
            ref={timelineCanvasRef}
            data-testid="timeline-grid-overlay"
            data-subdivs-per-bar={subdivsPerBar}
            data-grid-step-beats={gridStepBeats}
            className="absolute top-9 bottom-0 pointer-events-none z-10 overflow-hidden"
            style={{
              width: `${timelinePixelWidth}px`,
              ...buildTimelineGridBackground({
                pixelsPerBar,
                gridStepBeats,
                majorBarColor: 'var(--daw-grid-major-bar)',
                barColor: 'var(--daw-grid-bar-line)',
                beatColor: 'var(--daw-grid-beat-line)',
                subColor: 'var(--daw-grid-sub-line)',
                phaseOffsetPx: windowOriginPx,
              }),
            }}
          />

          {/* CONTINUOUS LOOP BRACKET SIDE LINES (Minimally prominent, slightly highlighted across all tracks & blank zone) */}
          {isLooping && (
            <div
              className="absolute top-9 bottom-0 pointer-events-none z-[15] overflow-hidden"
              style={{ left: 0, width: `${timelinePixelWidth}px` }}
            >
              <div
                data-testid="timeline-loop-guides"
                className="absolute top-0 bottom-0"
                style={{
                  left: `${loopStartX}px`,
                  width: `${loopWidth}px`,
                  backgroundColor: 'color-mix(in srgb, var(--daw-accent) 4.5%, transparent)',
                  borderLeft: '1.5px solid color-mix(in srgb, var(--daw-accent) 58%, transparent)',
                  borderRight: '1.5px solid color-mix(in srgb, var(--daw-accent) 58%, transparent)',
                  boxShadow:
                    'inset 8px 0 12px -9px color-mix(in srgb, var(--daw-accent) 55%, transparent), inset -8px 0 12px -9px color-mix(in srgb, var(--daw-accent) 55%, transparent)',
                }}
              />
            </div>
          )}

          {/* EMPTY PROJECT DROP ZONE */}
          {tracks.length === 0 && (
            <div
              data-new-track-drop="true"
              data-timeline-surface="true"
              data-timeline-cursor-quiet="true"
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
                setDragOverTarget('__new__');
              }}
              onDragLeave={() => setDragOverTarget((c) => (c === '__new__' ? null : c))}
              onDrop={(e) => handleDropOnTarget(e, '__new__')}
              className={`h-40 flex items-center text-center text-[var(--daw-text-subtle)] border-b transition-colors ${
                dragOverTarget === '__new__'
                  ? 'bg-[var(--daw-accent-soft)] border-[var(--daw-accent)]'
                  : 'border-[var(--daw-border)]'
              }`}
            >
              <div className="sticky left-0 w-[min(100%,calc(100vw-300px))] p-6 flex flex-col items-center justify-center">
                <div className="w-12 h-12 rounded-full bg-[var(--daw-surface)] border border-[var(--daw-border-strong)] flex items-center justify-center text-[var(--daw-accent)] mb-3">
                  <Sparkles className="w-6 h-6" />
                </div>
                <h3 className="text-sm font-bold text-[var(--daw-text)] mb-1">Clean Blank Project Boot</h3>
                <p className="text-xs text-[var(--daw-text-muted)] max-w-md leading-relaxed">
                  Drop any sample, MP3 audio file, or instrument anywhere here to create a track.
                </p>
              </div>
            </div>
          )}

          {/* TRACK ROWS */}
          {tracks.map((track, trackIdx) => {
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
                onDragLeave={(e) => {
                  if (
                    dragOverTarget === track.id &&
                    !e.currentTarget.contains(e.relatedTarget as Node)
                  ) {
                    setDragOverTarget(null);
                  }
                }}
                onDrop={(e) => handleDropOnTarget(e, track.id)}
                className={`border-b flex items-stretch transition-colors cursor-pointer relative select-none ${
                  isExternalDropHover || isInternalDragTarget
                    ? 'bg-[var(--daw-accent-soft)] border-[var(--daw-accent)] ring-1 ring-inset ring-[var(--daw-accent)]'
                    : isSelected
                    ? 'bg-[var(--daw-surface-alt)]/45'
                    : 'bg-transparent hover:bg-[var(--daw-surface-alt)]/30'
                }`}
                style={{
                  height: `${trackH}px`,
                  borderBottomColor:
                    isExternalDropHover || isInternalDragTarget
                      ? 'var(--daw-accent)'
                      : 'var(--daw-lane-divider)',
                }}
              >
                {/* Track Timeline Lane */}
                <div
                  data-timeline-surface="true"
                  data-timeline-lane={track.id}
                  data-timeline-cursor-quiet="true"
                  onMouseDown={(e) => {
                    if (e.button !== 0 || e.altKey) return;
                    onSelectTrack(track.id);
                    const colStep = getVisibleColumnSnapStep(gridDivision, pixelsPerBar, false);
                    const startBeat = Math.max(
                      0,
                      Math.floor(getBeatAtClientX(e.clientX) / colStep) * colStep
                    );
                    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
                    setSelection(null);
                    if (!additive) {
                      setGridHighlight(null);
                      setSelectedClip(null);
                      setSelectedClips([]);
                    }
                    setMarqueeDrag({
                      startX: e.clientX,
                      startY: e.clientY,
                      currentX: e.clientX,
                      currentY: e.clientY,
                      startBeat,
                      currentBeat: startBeat,
                      startRowIdx: trackIdx,
                      currentRowIdx: trackIdx,
                      hasMoved: false,
                      additive,
                    });
                  }}
                  className="relative h-full shrink-0 overflow-hidden"
                  style={{ width: `${timelinePixelWidth}px` }}
                >
                  {/* Sleek Bright Column Line (point click) OR Unified Grid Range Highlight */}
                  {gridHighlight &&
                    !marqueeDrag?.hasMoved &&
                    gridHighlight.trackIds.includes(track.id) &&
                    (gridHighlight.isPointClick ? (
                      <div
                        data-testid={`grid-highlight-${track.id}`}
                        data-point-line="true"
                        className="absolute top-0 bottom-0 z-25 pointer-events-none"
                        style={{
                          left: `${Math.max(0, gridHighlight.startBeat * pixelsPerBeat - windowOriginPx - 1)}px`,
                          width: '2px',
                          backgroundColor: 'var(--daw-accent)',
                          boxShadow: '0 0 8px var(--daw-accent)',
                        }}
                      />
                    ) : (
                      (() => {
                        const firstIdx = tracks.findIndex((t) => gridHighlight.trackIds.includes(t.id));
                        const lastIdx = tracks.reduce(
                          (acc, t, idx) => (gridHighlight.trackIds.includes(t.id) ? idx : acc),
                          -1
                        );
                        const isFirst = trackIdx === firstIdx;
                        const isLast = trackIdx === lastIdx;
                        return (
                          <div
                            data-testid={`grid-highlight-${track.id}`}
                            data-point-line="false"
                            className="absolute top-0 bottom-0 z-20 rounded-none pointer-events-none"
                            style={{
                              left: `${gridHighlight.startBeat * pixelsPerBeat - windowOriginPx}px`,
                              width: `${Math.max(
                                2,
                                (gridHighlight.endBeat - gridHighlight.startBeat) * pixelsPerBeat
                              )}px`,
                              backgroundColor: 'color-mix(in srgb, var(--daw-accent) 18%, transparent)',
                              borderLeft: '1.5px solid var(--daw-accent)',
                              borderRight: '1.5px solid var(--daw-accent)',
                              borderTop: isFirst ? '1.5px solid var(--daw-accent)' : 'none',
                              borderBottom: isLast ? '1.5px solid var(--daw-accent)' : 'none',
                            }}
                          />
                        );
                      })()
                    ))}

                  {/* Unified Single-Color Cross-Track Drag Marquee Selection */}
                  {marqueeDrag?.hasMoved &&
                    trackIdx >= Math.min(marqueeDrag.startRowIdx, marqueeDrag.currentRowIdx) &&
                    trackIdx <= Math.max(marqueeDrag.startRowIdx, marqueeDrag.currentRowIdx) && (() => {
                      const minRow = Math.min(marqueeDrag.startRowIdx, marqueeDrag.currentRowIdx);
                      const maxRow = Math.max(marqueeDrag.startRowIdx, marqueeDrag.currentRowIdx);
                      const isFirst = trackIdx === minRow;
                      const isLast = trackIdx === maxRow;
                      return (
                        <div
                          data-testid={trackIdx === marqueeDrag.startRowIdx ? 'timeline-marquee-box' : undefined}
                          className="absolute top-0 bottom-0 z-30 pointer-events-none"
                          style={{
                            left: `${
                              Math.min(marqueeDrag.startBeat, marqueeDrag.currentBeat) * pixelsPerBeat -
                              windowOriginPx
                            }px`,
                            width: `${Math.max(
                              4,
                              Math.abs(marqueeDrag.currentBeat - marqueeDrag.startBeat) * pixelsPerBeat
                            )}px`,
                            backgroundColor: 'color-mix(in srgb, var(--daw-accent) 18%, transparent)',
                            borderLeft: '1.5px solid var(--daw-accent)',
                            borderRight: '1.5px solid var(--daw-accent)',
                            borderTop: isFirst ? '1.5px solid var(--daw-accent)' : 'none',
                            borderBottom: isLast ? '1.5px solid var(--daw-accent)' : 'none',
                          }}
                        />
                      );
                    })()}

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
                        left: `${draggingClip.targetStartBeat * pixelsPerBeat - windowOriginPx}px`,
                        width: `${Math.max(12, Math.min(timelinePixelWidth, draggingClip.durationBeats * pixelsPerBeat))}px`,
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
                        left: `${draggingSelection.targetStartBeat * pixelsPerBeat - windowOriginPx}px`,
                        width: `${Math.max(
                          8,
                          Math.min(
                            timelinePixelWidth,
                            (draggingSelection.selection.endBeat - draggingSelection.selection.startBeat) *
                              pixelsPerBeat
                          )
                        )}px`,
                      }}
                    >
                      Separate Clip → Beat {draggingSelection.targetStartBeat.toFixed(2)}
                    </div>
                  )}

                  {/* AUDIO CLIPS (Supports multiple sliced/independent clips, bucketed 60fps canvas overscan & 4.19M px/bar flat sample zoom) */}
                  {audioClips.map((clip) => {
                    const clipDur = Math.max(0.05, clip.durationBeats || 4);
                    const clipLeftPx = (clip.startBeat || 0) * pixelsPerBeat;
                    const clipWidth = Math.max(4, clipDur * pixelsPerBeat);
                    // Clamp huge zoomed clip container inside Blink limits while preserving exact sample coordinates
                    const renderStartInClip =
                      clipWidth > 200_000 ? Math.max(0, worldScrollLeftPx - 2000 - clipLeftPx) : 0;
                    const renderEndInClip =
                      clipWidth > 200_000
                        ? Math.min(clipWidth, worldScrollLeftPx + viewportWidthPx + 2000 - clipLeftPx)
                        : clipWidth;
                    if (renderEndInClip <= renderStartInClip) return null;

                    const clipDomLeft = clipLeftPx + renderStartInClip - windowOriginPx;
                    const clipDomWidth = Math.max(4, renderEndInClip - renderStartInClip);

                    const isClipSelected =
                      selection?.trackId === track.id &&
                      selection?.clipId === clip.id &&
                      selection?.clipKind === 'audio';
                    const isMultiClipSelected = selectedClips.some(
                      (sc) => sc.trackId === track.id && sc.clipId === clip.id && sc.clipKind === 'audio'
                    );
                    const isWholeClipSelected =
                      isMultiClipSelected ||
                      (selectedClip?.trackId === track.id &&
                        selectedClip?.clipId === clip.id &&
                        selectedClip?.clipKind === 'audio');

                    const selLeftPx = isClipSelected
                      ? Math.max(0, selection!.startBeat - clip.startBeat) * pixelsPerBeat - renderStartInClip
                      : 0;
                    const selWidthPx = isClipSelected
                      ? Math.max(4, (selection!.endBeat - selection!.startBeat) * pixelsPerBeat)
                      : 0;

                    const isMergeTarget =
                      resizingClip?.trackId === track.id &&
                      resizingClip.clipKind === 'audio' &&
                      (resizingClip.contactedClipIds.includes(clip.id) ||
                        (resizingClip.clipId === clip.id && resizingClip.contactedClipIds.length > 0));

                    // Bucketed waveform overscan: slides smoothly without per-pixel canvas redraws
                    const bucket = getClipCanvasBucketWindow(
                      clipWidth,
                      clipLeftPx,
                      worldScrollLeftPx,
                      viewportWidthPx
                    );
                    const trimA = clip.trimStart ?? 0;
                    const trimB = clip.trimEnd ?? 1;
                    const trimSpan = Math.max(0.0001, trimB - trimA);
                    const subViewStart = trimA + (bucket.startPx / clipWidth) * trimSpan;
                    const subViewEnd = trimA + (bucket.endPx / clipWidth) * trimSpan;

                    const audioTokens = deriveTrackVisualTokens(
                      track.color,
                      isMergeTarget || isWholeClipSelected || isExternalDropHover
                    );

                    return (
                      <div
                        key={clip.id}
                        data-testid={`audio-clip-${clip.id}`}
                        data-selected={isWholeClipSelected || isClipSelected ? 'true' : 'false'}
                        onClick={(e) => e.stopPropagation()}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'copy';
                          if (dragOverTarget !== track.id) setDragOverTarget(track.id);
                        }}
                        onDrop={(e) =>
                          handleDropOnTarget(e, track.id, { clipId: clip.id, clipKind: 'audio' })
                        }
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          onSelectTrack(track.id);
                          onOpenPianoRoll(track.id, true);
                        }}
                        className={`absolute rounded-[2px] border overflow-hidden flex flex-col justify-between group select-none liquid-clip-shell z-20 ${
                          hasBothKinds ? 'top-[1px] h-[calc(50%-2px)]' : 'top-[1px] bottom-[1px]'
                        } ${isMergeTarget || isWholeClipSelected || isExternalDropHover ? 'ring-1 ring-[var(--daw-accent)]' : ''}`}
                        style={{
                          left: `${clipDomLeft}px`,
                          width: `${clipDomWidth}px`,
                          backgroundColor: `color-mix(in srgb, ${audioTokens.baseColor} 20%, var(--daw-bg) 84%)`,
                          borderColor:
                            isMergeTarget || isWholeClipSelected || isExternalDropHover
                              ? 'var(--daw-accent)'
                              : audioTokens.outlineColor,
                          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.05)',
                        }}
                      >
                        {/* Integrated timeline-aligned grid lines continuous across full Audio clip (header + body) */}
                        <div
                          data-testid={`clip-grid-${clip.id}`}
                          className="absolute inset-0 pointer-events-none z-[8] overflow-hidden"
                          style={buildTimelineGridBackground({
                            pixelsPerBar,
                            gridStepBeats,
                            majorBarColor: 'var(--daw-clip-grid-major)',
                            barColor: 'var(--daw-clip-grid-bar)',
                            beatColor: 'var(--daw-clip-grid-beat)',
                            subColor: 'var(--daw-clip-grid-sub)',
                            phaseOffsetPx: (clip.startBeat || 0) * pixelsPerBeat + renderStartInClip + 1,
                          })}
                        />

                        {/* Clip Header: Drag to move whole clip horizontally or to any lane; click to select */}
                        <div
                          data-testid={`clip-header-${clip.id}`}
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            onSelectTrack(track.id);
                            setSelection(null);
                            setGridHighlight(null);
                            const ref: SelectedClipRef = {
                              trackId: track.id,
                              clipId: clip.id,
                              clipKind: 'audio',
                            };
                            if (e.shiftKey || e.ctrlKey || e.metaKey) {
                              setSelectedClips((prev) => {
                                const exists = prev.some(
                                  (x) =>
                                    x.trackId === ref.trackId &&
                                    x.clipId === ref.clipId &&
                                    x.clipKind === ref.clipKind
                                );
                                if (exists) {
                                  return prev.filter(
                                    (x) =>
                                      !(
                                        x.trackId === ref.trackId &&
                                        x.clipId === ref.clipId &&
                                        x.clipKind === ref.clipKind
                                      )
                                  );
                                }
                                return [...prev, ref];
                              });
                            } else if (!isMultiClipSelected) {
                              setSelectedClips([ref]);
                            }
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
                          className="relative z-[14] flex items-center justify-between px-1.5 py-0.5 border-b border-white/[0.08] text-[9px] font-semibold truncate shrink-0 cursor-move"
                          style={{
                            color: audioTokens.headerInkColor,
                            backgroundColor: `color-mix(in srgb, ${audioTokens.baseColor} 38%, transparent)`,
                          }}
                          title="Click to select clip (Shift/Ctrl+Click for multi-select) • Drag header to move anywhere • Double-click to open Piano Roll"
                        >
                          <div className="flex items-center gap-1 truncate min-w-0">
                            <GripHorizontal className="w-2.5 h-2.5 opacity-60 shrink-0" />
                            {editingClip?.clipId === clip.id && editingClip.clipKind === 'audio' ? (
                              <input
                                type="text"
                                data-testid={`clip-rename-input-${clip.id}`}
                                autoFocus
                                value={editingClipDraft}
                                onChange={(e) => setEditingClipDraft(e.target.value)}
                                onFocus={(e) => e.currentTarget.select()}
                                onMouseDown={(e) => e.stopPropagation()}
                                onClick={(e) => e.stopPropagation()}
                                onDoubleClick={(e) => e.stopPropagation()}
                                onKeyDown={(e) => {
                                  e.stopPropagation();
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    commitClipRename();
                                  } else if (e.key === 'Escape') {
                                    e.preventDefault();
                                    setEditingClip(null);
                                  }
                                }}
                                onBlur={commitClipRename}
                                className="min-w-[60px] max-w-[160px] px-1 py-0 rounded bg-black/55 border border-[var(--daw-accent)] text-[9px] font-semibold text-white focus:outline-none"
                              />
                            ) : (
                              <span
                                data-testid={`clip-name-${clip.id}`}
                                onDoubleClick={(e) => {
                                  e.stopPropagation();
                                  e.preventDefault();
                                  setDraggingClip(null);
                                  const orig = clip.name || track.name;
                                  setEditingClip({
                                    trackId: track.id,
                                    clipId: clip.id,
                                    clipKind: 'audio',
                                    originalName: orig,
                                  });
                                  setEditingClipDraft(orig);
                                }}
                                className="truncate cursor-text hover:underline decoration-white/35 underline-offset-2"
                                title="Double-click clip name to rename"
                              >
                                {clip.name || track.name}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {isWholeClipSelected && clipWidth >= 195 && (
                              <button
                                onMouseDown={(e) => e.stopPropagation()}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onCopyWholeClip?.({
                                    trackId: track.id,
                                    clipId: clip.id,
                                    clipKind: 'audio',
                                  });
                                }}
                                className="px-1 py-0.2 rounded bg-white/10 text-white font-mono text-[7.5px] font-bold hover:bg-white/20 cursor-pointer"
                                title="Copy clip (Ctrl+C)"
                              >
                                Copy
                              </button>
                            )}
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
                            setGridHighlight(null);
                            const rawBeat = getBeatAtClientX(e.clientX);
                            const selStep = getVisibleColumnSnapStep(gridDivision, pixelsPerBar, e.altKey);
                            const clickBeat = snapBeatToGrid(rawBeat, selStep);

                            const ref: SelectedClipRef = {
                              trackId: track.id,
                              clipId: clip.id,
                              clipKind: 'audio',
                            };

                            if (e.shiftKey || e.ctrlKey || e.metaKey) {
                              setSelection(null);
                              setSelectedClips((prev) => {
                                const exists = prev.some(
                                  (x) =>
                                    x.trackId === ref.trackId &&
                                    x.clipId === ref.clipId &&
                                    x.clipKind === ref.clipKind
                                );
                                if (exists) {
                                  return prev.filter(
                                    (x) =>
                                      !(
                                        x.trackId === ref.trackId &&
                                        x.clipId === ref.clipId &&
                                        x.clipKind === ref.clipKind
                                      )
                                  );
                                }
                                return [...prev, ref];
                              });
                              setSelectedClip({
                                trackId: track.id,
                                clipId: clip.id,
                                clipKind: 'audio',
                                startBeat: clip.startBeat || 0,
                                durationBeats: clipDur,
                                name: clip.name || track.name,
                              });
                              return;
                            }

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
                            setSelectedClips([ref]);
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
                              startY: e.clientY,
                              startRowIdx: trackIdx,
                              hasMoved: false,
                            });
                          }}
                          className="flex-1 relative overflow-hidden cursor-text bg-transparent"
                          title="Click to select clip • Drag across waveform to select a portion"
                        >
                          {bucket.hasWindow && (
                            <div
                              className="absolute top-0 bottom-0 overflow-hidden z-[5]"
                              style={{
                                left: `${bucket.startPx - renderStartInClip}px`,
                                width: `${Math.max(8, bucket.endPx - bucket.startPx)}px`,
                              }}
                            >
                              <CanvasWaveform
                                peaks={clip.peaks || []}
                                bufferId={clip.bufferId}
                                color={audioTokens.waveformColor}
                                trimStart={trimA}
                                trimEnd={trimB}
                                viewStart={subViewStart}
                                viewEnd={subViewEnd}
                                sliceView={false}
                                beats={0}
                                gridLines={0}
                                showChannelLabels={trackH >= 68}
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
                              className={`absolute top-0 bottom-0 border-x border-[var(--daw-accent)] z-20 cursor-grab active:cursor-grabbing transition-opacity ${
                                draggingSelection?.hasMoved ? 'opacity-35' : 'opacity-100'
                              }`}
                              style={{
                                left: `${selLeftPx}px`,
                                width: `${selWidthPx}px`,
                                backgroundColor: 'color-mix(in srgb, var(--daw-accent) 18%, transparent)',
                              }}
                            >
                              <AnimatedSelectionTrace variant="portion" radiusPx={0} color="var(--daw-accent)" />
                            </div>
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

                    const midiClipLeftPx = clip.startBeat * pixelsPerBeat;
                    const midiRenderStart =
                      clipWidth > 200_000 ? Math.max(0, worldScrollLeftPx - 2000 - midiClipLeftPx) : 0;
                    const midiRenderEnd =
                      clipWidth > 200_000
                        ? Math.min(clipWidth, worldScrollLeftPx + viewportWidthPx + 2000 - midiClipLeftPx)
                        : clipWidth;
                    if (midiRenderEnd <= midiRenderStart) return null;

                    const selLeftPx = isClipSelected
                      ? Math.max(0, selection!.startBeat - clip.startBeat) * pixelsPerBeat - midiRenderStart
                      : 0;
                    const selWidthPx = isClipSelected
                      ? Math.max(4, (selection!.endBeat - selection!.startBeat) * pixelsPerBeat)
                      : 0;

                    const isMidiMergeTarget =
                      resizingClip?.trackId === track.id &&
                      resizingClip.clipKind === 'midi' &&
                      (resizingClip.contactedClipIds.includes(clip.id) ||
                        (resizingClip.clipId === clip.id && resizingClip.contactedClipIds.length > 0));
                    const isMultiMidiClipSelected = selectedClips.some(
                      (sc) => sc.trackId === track.id && sc.clipId === clip.id && sc.clipKind === 'midi'
                    );
                    const isWholeMidiClipSelected =
                      isMultiMidiClipSelected ||
                      (selectedClip?.trackId === track.id &&
                        selectedClip?.clipId === clip.id &&
                        selectedClip?.clipKind === 'midi');
                    const midiClipDisplayName = clip.name || track.name;

                    const midiTokens = deriveTrackVisualTokens(
                      clip.color || track.color,
                      isMidiMergeTarget || isWholeMidiClipSelected || isExternalDropHover
                    );

                    return (
                      <div
                        key={clip.id}
                        data-testid={`midi-clip-${clip.id}`}
                        data-selected={isWholeMidiClipSelected || isClipSelected ? 'true' : 'false'}
                        onClick={(e) => e.stopPropagation()}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.dataTransfer.dropEffect = 'copy';
                          if (dragOverTarget !== track.id) setDragOverTarget(track.id);
                        }}
                        onDrop={(e) =>
                          handleDropOnTarget(e, track.id, { clipId: clip.id, clipKind: 'midi' })
                        }
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          onSelectTrack(track.id);
                          onOpenPianoRoll(track.id, true);
                        }}
                        className={`absolute rounded-[2px] border overflow-hidden flex flex-col justify-between group select-none liquid-clip-shell z-20 ${
                          hasBothKinds ? 'bottom-[1px] h-[calc(50%-2px)]' : 'top-[1px] bottom-[1px]'
                        } ${isMidiMergeTarget || isWholeMidiClipSelected || isExternalDropHover ? 'ring-1 ring-[var(--daw-accent)]' : ''}`}
                        style={{
                          left: `${midiClipLeftPx + midiRenderStart - windowOriginPx}px`,
                          width: `${Math.max(4, midiRenderEnd - midiRenderStart)}px`,
                          backgroundColor: `color-mix(in srgb, ${midiTokens.baseColor} 20%, var(--daw-bg) 84%)`,
                          borderColor:
                            isMidiMergeTarget || isWholeMidiClipSelected || isExternalDropHover
                              ? 'var(--daw-accent)'
                              : midiTokens.outlineColor,
                          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.05)',
                        }}
                      >
                        {/* Integrated timeline-aligned grid lines continuous across full MIDI clip (header + body) */}
                        <div
                          data-testid={`clip-grid-${clip.id}`}
                          className="absolute inset-0 pointer-events-none z-[8] overflow-hidden"
                          style={buildTimelineGridBackground({
                            pixelsPerBar,
                            gridStepBeats,
                            majorBarColor: 'var(--daw-clip-grid-major)',
                            barColor: 'var(--daw-clip-grid-bar)',
                            beatColor: 'var(--daw-clip-grid-beat)',
                            subColor: 'var(--daw-clip-grid-sub)',
                            phaseOffsetPx: clip.startBeat * pixelsPerBeat + midiRenderStart + 1,
                          })}
                        />

                        {/* Clip Header */}
                        <div
                          data-testid={`clip-header-${clip.id}`}
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            onSelectTrack(track.id);
                            setSelection(null);
                            setGridHighlight(null);
                            const ref: SelectedClipRef = {
                              trackId: track.id,
                              clipId: clip.id,
                              clipKind: 'midi',
                            };
                            if (e.shiftKey || e.ctrlKey || e.metaKey) {
                              setSelectedClips((prev) => {
                                const exists = prev.some(
                                  (x) =>
                                    x.trackId === ref.trackId &&
                                    x.clipId === ref.clipId &&
                                    x.clipKind === ref.clipKind
                                );
                                if (exists) {
                                  return prev.filter(
                                    (x) =>
                                      !(
                                        x.trackId === ref.trackId &&
                                        x.clipId === ref.clipId &&
                                        x.clipKind === ref.clipKind
                                      )
                                  );
                                }
                                return [...prev, ref];
                              });
                            } else if (!isMultiMidiClipSelected) {
                              setSelectedClips([ref]);
                            }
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
                          className="relative z-[14] flex items-center justify-between px-1.5 py-0.5 border-b border-white/[0.08] text-[9px] font-semibold truncate shrink-0 cursor-move"
                          style={{
                            color: midiTokens.headerInkColor,
                            backgroundColor: `color-mix(in srgb, ${midiTokens.baseColor} 38%, transparent)`,
                          }}
                          title="Click to select clip (Shift/Ctrl+Click for multi-select) • Drag header to move MIDI clip anywhere • Double-click to open Piano Roll"
                        >
                          <div className="flex items-center gap-1 truncate min-w-0">
                            <GripHorizontal className="w-2.5 h-2.5 opacity-60 shrink-0" />
                            {editingClip?.clipId === clip.id && editingClip.clipKind === 'midi' ? (
                              <input
                                type="text"
                                data-testid={`clip-rename-input-${clip.id}`}
                                autoFocus
                                value={editingClipDraft}
                                onChange={(e) => setEditingClipDraft(e.target.value)}
                                onFocus={(e) => e.currentTarget.select()}
                                onMouseDown={(e) => e.stopPropagation()}
                                onClick={(e) => e.stopPropagation()}
                                onDoubleClick={(e) => e.stopPropagation()}
                                onKeyDown={(e) => {
                                  e.stopPropagation();
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    commitClipRename();
                                  } else if (e.key === 'Escape') {
                                    e.preventDefault();
                                    setEditingClip(null);
                                  }
                                }}
                                onBlur={commitClipRename}
                                className="min-w-[60px] max-w-[160px] px-1 py-0 rounded bg-black/55 border border-[var(--daw-accent)] text-[9px] font-semibold text-white focus:outline-none"
                              />
                            ) : (
                              <>
                                <span
                                  data-testid={`clip-name-${clip.id}`}
                                  onDoubleClick={(e) => {
                                    e.stopPropagation();
                                    e.preventDefault();
                                    setDraggingClip(null);
                                    setEditingClip({
                                      trackId: track.id,
                                      clipId: clip.id,
                                      clipKind: 'midi',
                                      originalName: midiClipDisplayName,
                                    });
                                    setEditingClipDraft(midiClipDisplayName);
                                  }}
                                  className="truncate cursor-text hover:underline decoration-white/35 underline-offset-2"
                                  title="Double-click clip name to rename"
                                >
                                  {midiClipDisplayName}
                                </span>
                                <span className="opacity-70 shrink-0">
                                  {isEmptyTrack
                                    ? `(${clipNotes.length} notes)`
                                    : clipNotes.length > 0
                                    ? `(${clipNotes.length} ${
                                        track.instrumentType === 'drums' ? 'Hits' : 'Notes'
                                      })`
                                    : '(MIDI)'}
                                </span>
                              </>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {isWholeMidiClipSelected && clipWidth >= 195 && (
                              <button
                                onMouseDown={(e) => e.stopPropagation()}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onCopyWholeClip?.({
                                    trackId: track.id,
                                    clipId: clip.id,
                                    clipKind: 'midi',
                                  });
                                }}
                                className="px-1 py-0.2 rounded bg-white/10 text-white font-mono text-[7.5px] font-bold hover:bg-white/20 cursor-pointer"
                                title="Copy clip (Ctrl+C)"
                              >
                                Copy
                              </button>
                            )}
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
                            setGridHighlight(null);
                            const rawBeat = getBeatAtClientX(e.clientX);
                            const selStep = getVisibleColumnSnapStep(gridDivision, pixelsPerBar, e.altKey);
                            const clickBeat = snapBeatToGrid(rawBeat, selStep);

                            const ref: SelectedClipRef = {
                              trackId: track.id,
                              clipId: clip.id,
                              clipKind: 'midi',
                            };

                            if (e.shiftKey || e.ctrlKey || e.metaKey) {
                              setSelection(null);
                              setSelectedClips((prev) => {
                                const exists = prev.some(
                                  (x) =>
                                    x.trackId === ref.trackId &&
                                    x.clipId === ref.clipId &&
                                    x.clipKind === ref.clipKind
                                );
                                if (exists) {
                                  return prev.filter(
                                    (x) =>
                                      !(
                                        x.trackId === ref.trackId &&
                                        x.clipId === ref.clipId &&
                                        x.clipKind === ref.clipKind
                                      )
                                  );
                                }
                                return [...prev, ref];
                              });
                              setSelectedClip({
                                trackId: track.id,
                                clipId: clip.id,
                                clipKind: 'midi',
                                startBeat: clip.startBeat,
                                durationBeats: clipDur,
                                name: midiClipDisplayName,
                              });
                              return;
                            }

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
                            setSelectedClips([ref]);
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
                              startY: e.clientY,
                              startRowIdx: trackIdx,
                              hasMoved: false,
                            });
                          }}
                          className="flex-1 relative overflow-hidden cursor-text bg-transparent"
                          title="Click to select clip • Drag to select a note portion • Double-click for Piano Roll"
                        >
                          <div
                            className="relative h-full w-full z-[15] pointer-events-none"
                            style={
                              midiRenderStart > 0
                                ? { transform: `translate3d(${-midiRenderStart}px, 0, 0)` }
                                : undefined
                            }
                          >
                            {renderMidiClipNotes(
                              track,
                              clip,
                              hasBothKinds ? (trackH - 42) / 2 : trackH - 28
                            )}
                          </div>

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
                              className={`absolute top-0 bottom-0 border-x border-[var(--daw-accent)] z-20 cursor-grab active:cursor-grabbing transition-opacity ${
                                draggingSelection?.hasMoved ? 'opacity-35' : 'opacity-100'
                              }`}
                              style={{
                                left: `${selLeftPx}px`,
                                width: `${selWidthPx}px`,
                                backgroundColor: 'color-mix(in srgb, var(--daw-accent) 18%, transparent)',
                              }}
                            >
                              <AnimatedSelectionTrace variant="portion" radiusPx={0} color="var(--daw-accent)" />
                            </div>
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
                {(() => {
                  const hasSoloTrack = tracks.some((t) => t.solo);
                  const isEffectivelyMuted = track.mute || (hasSoloTrack && !track.solo);
                  const rawLevel = trackLevels[track.id] || { left: 0, right: 0 };
                  const meterLevel = isEffectivelyMuted ? { left: 0, right: 0 } : rawLevel;
                  const panRoutingText = describePanAudioRouting(track.pan, meterLevel, isEffectivelyMuted);
                  const volumeFaderPct = Math.max(0, Math.min(100, (track.volume / 1.2) * 100));
                  const hasActiveSignal = meterLevel.left > 1 || meterLevel.right > 1;
                  const ctrlTokens = deriveTrackVisualTokens(track.color, isSelected);
                  const symbolId = resolveTrackSymbolId(track);

                  if (isTrackControlsMinimized) {
                    return (
                      <div
                        data-testid={`track-controls-${track.id}`}
                        data-track-controls="true"
                        data-timeline-cursor-allow="true"
                        className="sticky right-0 w-9 border-l border-[var(--daw-lane-divider)] py-1 flex flex-col items-center justify-between shrink-0 liquid-glass-track-controls z-30 shadow-[-1px_0_0_var(--daw-lane-divider)] overflow-hidden"
                        style={{ borderRight: `3px solid ${ctrlTokens.outlineColor}` }}
                      >
                        <span
                          role="button"
                          tabIndex={0}
                          data-track-appearance-trigger="true"
                          onClick={(e) => {
                            e.stopPropagation();
                            openAppearancePopover(track.id, e.currentTarget);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              e.stopPropagation();
                              openAppearancePopover(track.id, e.currentTarget);
                            }
                          }}
                          className="w-5 h-5 rounded-[4px] border shrink-0 mt-0.5 flex items-center justify-center cursor-pointer liquid-glass-interactive"
                          style={{
                            backgroundColor: ctrlTokens.badgeFill,
                            borderColor: ctrlTokens.badgeBorder,
                            color: ctrlTokens.badgeIconColor,
                          }}
                          title={`${track.name} — Customize color & instrument symbol`}
                        >
                          <InstrumentSymbolIcon symbolId={symbolId} className="w-3 h-3" />
                        </span>
                        <div
                          data-testid={`track-meter-mini-${track.id}`}
                          className="flex items-end gap-0.5 h-5 w-4 px-0.5 bg-[#0f1311] rounded-xs border border-[#232b26] py-0.5"
                          title={`L: ${meterLevel.left}% R: ${meterLevel.right}% (${panRoutingText})`}
                        >
                          <div className="flex-1 h-full flex items-end bg-[#161b18] rounded-[1px] overflow-hidden">
                            <div
                              className="w-full bg-gradient-to-t from-[#57d99f] via-[#9be28f] to-red-500 transition-all duration-75"
                              style={{ height: `${meterLevel.left}%` }}
                            />
                          </div>
                          <div className="flex-1 h-full flex items-end bg-[#161b18] rounded-[1px] overflow-hidden">
                            <div
                              className="w-full bg-gradient-to-t from-[#57d99f] via-[#9be28f] to-red-500 transition-all duration-75"
                              style={{ height: `${meterLevel.right}%` }}
                            />
                          </div>
                        </div>
                        <div className="flex flex-col items-center gap-0.5">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onUpdateTrack(track.id, { solo: !track.solo });
                            }}
                            className={`w-5 h-3.5 text-[8px] font-bold rounded-[4px] flex items-center justify-center liquid-glass-interactive cursor-pointer ${
                              track.solo
                                ? 'bg-blue-400 text-stone-950'
                                : 'bg-white/[0.06] text-[#8e9e95] hover:text-white hover:bg-white/[0.12]'
                            }`}
                          >
                            S
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onUpdateTrack(track.id, { mute: !track.mute });
                            }}
                            className={`w-5 h-3.5 text-[8px] font-bold rounded-[4px] flex items-center justify-center liquid-glass-interactive cursor-pointer ${
                              track.mute
                                ? 'bg-red-500 text-white'
                                : 'bg-white/[0.06] text-[#8e9e95] hover:text-white hover:bg-white/[0.12]'
                            }`}
                          >
                            M
                          </button>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div
                      data-testid={`track-controls-${track.id}`}
                      data-track-controls="true"
                      data-timeline-cursor-allow="true"
                      className="sticky right-0 w-64 border-l border-[var(--daw-lane-divider)] px-2 py-1 flex flex-col justify-between shrink-0 liquid-glass-track-controls z-30 shadow-[-1px_0_0_var(--daw-lane-divider)] overflow-hidden"
                      style={{ borderRight: `3px solid ${ctrlTokens.outlineColor}` }}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1.5 overflow-hidden">
                          <span
                            role="button"
                            tabIndex={0}
                            data-track-appearance-trigger="true"
                            data-testid={`track-appearance-trigger-${track.id}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              openAppearancePopover(track.id, e.currentTarget);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                e.stopPropagation();
                                openAppearancePopover(track.id, e.currentTarget);
                              }
                            }}
                            className="w-5 h-5 rounded-[4px] border shrink-0 flex items-center justify-center cursor-pointer liquid-glass-interactive shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]"
                            style={{
                              backgroundColor: ctrlTokens.badgeFill,
                              borderColor: ctrlTokens.badgeBorder,
                              color: ctrlTokens.badgeIconColor,
                            }}
                            title="Tap to customize infinite track color & major instrument symbol"
                          >
                            <InstrumentSymbolIcon symbolId={symbolId} className="w-3 h-3" />
                          </span>
                          {editingTrackId === track.id ? (
                            <input
                              type="text"
                              data-testid={`track-rename-input-${track.id}`}
                              autoFocus
                              value={editingTrackDraft}
                              onChange={(e) => setEditingTrackDraft(e.target.value)}
                              onFocus={(e) => e.currentTarget.select()}
                              onMouseDown={(e) => e.stopPropagation()}
                              onClick={(e) => e.stopPropagation()}
                              onDoubleClick={(e) => e.stopPropagation()}
                              onKeyDown={(e) => {
                                e.stopPropagation();
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  commitTrackRename(track.id, track.name);
                                } else if (e.key === 'Escape') {
                                  e.preventDefault();
                                  setEditingTrackId(null);
                                }
                              }}
                              onBlur={() => commitTrackRename(track.id, track.name)}
                              className="min-w-[70px] max-w-[140px] px-1 py-0 rounded bg-black/45 border border-[var(--daw-accent)] text-xs font-bold text-[var(--daw-text)] focus:outline-none"
                            />
                          ) : (
                            <span
                              data-testid={`track-name-${track.id}`}
                              onDoubleClick={(e) => {
                                e.stopPropagation();
                                e.preventDefault();
                                setEditingTrackId(track.id);
                                setEditingTrackDraft(track.name);
                              }}
                              className="text-xs font-bold text-[#e6ece9] truncate cursor-text hover:underline decoration-white/30 underline-offset-2"
                              title="Double-click track name to rename"
                            >
                              {track.name}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <span
                            data-testid={`track-pan-routing-${track.id}`}
                            className={`text-[8px] font-mono px-1 py-0.5 rounded-[4px] border whitespace-nowrap transition-colors ${
                              isEffectivelyMuted
                                ? 'bg-red-950/50 border-red-500/40 text-red-300'
                                : hasActiveSignal
                                ? 'bg-[#14231b] border-[#57d99f]/50 text-[#57d99f]'
                                : 'bg-white/[0.03] border-white/[0.08] text-[#7e8f86]'
                            }`}
                            title="Real-time stereo audio routing according to applied panning"
                          >
                            {panRoutingText}
                          </span>
                          {Boolean(track.masterFxChain && track.masterFxChain.length > 0) && (
                            <span
                              data-testid={`track-fx-badge-${track.id}`}
                              className="text-[8px] font-mono font-bold px-1 py-0.5 rounded-[4px] bg-[#14231b] border border-[#2d4a3a] text-[#57d99f]"
                              title={`${track.masterFxChain!.length} FX node(s) applied`}
                            >
                              FX {track.masterFxChain!.length}
                            </span>
                          )}
                          <span className="text-[9px] font-mono uppercase bg-white/[0.04] border border-white/[0.06] px-1 py-0.5 rounded-[4px] text-[#7d8e85]">
                            {track.instrumentType || track.type}
                          </span>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteTrack(track.id);
                            }}
                            className="p-1 rounded-[4px] text-[#74857c] hover:text-red-400 hover:bg-red-950/30 liquid-glass-interactive cursor-pointer"
                            title="Delete Track"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onUpdateTrack(track.id, { solo: !track.solo });
                          }}
                          className={`px-2 py-0.5 text-[10px] font-bold rounded-[4px] border liquid-glass-interactive cursor-pointer ${
                            track.solo
                              ? 'bg-blue-400 border-blue-300 text-stone-950'
                              : 'bg-white/[0.05] border-white/[0.08] text-[#a5b5ad] hover:text-white hover:bg-white/[0.1]'
                          }`}
                        >
                          S
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onUpdateTrack(track.id, { mute: !track.mute });
                          }}
                          className={`px-2 py-0.5 text-[10px] font-bold rounded-[4px] border liquid-glass-interactive cursor-pointer ${
                            track.mute
                              ? 'bg-red-500 border-red-400 text-white'
                              : 'bg-white/[0.05] border-white/[0.08] text-[#a5b5ad] hover:text-white hover:bg-white/[0.1]'
                          }`}
                        >
                          M
                        </button>

                        {/* Real-Time Stereo L/R Level Meter + Volume Fader Bar */}
                        <div className="flex-1 flex items-center gap-1 ml-1" onClick={(e) => e.stopPropagation()}>
                          <Volume2 className={`w-3 h-3 shrink-0 transition-colors ${hasActiveSignal ? 'text-[#57d99f]' : 'text-[#6c7d74]'}`} />
                          <div
                            data-testid={`track-meter-${track.id}`}
                            data-left-level={meterLevel.left}
                            data-right-level={meterLevel.right}
                            className="relative flex-1 h-4 bg-[#101412] rounded-xs border border-[#252e29] overflow-hidden flex flex-col justify-center gap-[1px] px-0.5 py-[2px]"
                            title={`${track.name} Volume (${Math.round(track.volume * 100)}%) • L: ${meterLevel.left}% R: ${meterLevel.right}% (${panRoutingText})`}
                          >
                            {/* Left Channel Meter */}
                            <div className="relative w-full h-[5px] bg-[var(--daw-well-bg)] rounded-[1px] overflow-hidden flex items-center">
                              <div
                                data-testid={`track-meter-left-${track.id}`}
                                className="h-full bg-gradient-to-r from-[#57d99f] via-[#9be28f] to-red-500 transition-all duration-75"
                                style={{ width: `${meterLevel.left}%` }}
                              />
                              <span className="absolute left-0.5 text-[6.5px] leading-none font-mono text-[var(--daw-text-subtle)] pointer-events-none">
                                L
                              </span>
                            </div>
                            {/* Right Channel Meter */}
                            <div className="relative w-full h-[5px] bg-[var(--daw-well-bg)] rounded-[1px] overflow-hidden flex items-center">
                              <div
                                data-testid={`track-meter-right-${track.id}`}
                                className="h-full bg-gradient-to-r from-[#57d99f] via-[#9be28f] to-red-500 transition-all duration-75"
                                style={{ width: `${meterLevel.right}%` }}
                              />
                              <span className="absolute left-0.5 text-[6.5px] leading-none font-mono text-[var(--daw-text-subtle)] pointer-events-none">
                                R
                              </span>
                            </div>

                            {/* Volume Fader Handle Marker */}
                            <div
                              className="absolute top-0 bottom-0 w-1.5 bg-[var(--daw-text)] border border-[var(--daw-bg)] shadow-[0_0_4px_rgba(0,0,0,0.45)] pointer-events-none -translate-x-1/2 rounded-[1px]"
                              style={{ left: `${volumeFaderPct}%` }}
                            />

                            {/* Accessible Transparent Range Input */}
                            <input
                              type="range"
                              aria-label={`${track.name} Volume`}
                              min={0}
                              max={1.2}
                              step={0.01}
                              value={track.volume}
                              onChange={(e) =>
                                onUpdateTrack(track.id, { volume: parseFloat(e.target.value) })
                              }
                              onDoubleClick={(e) => {
                                e.stopPropagation();
                                onUpdateTrack(track.id, { volume: 0.85 });
                              }}
                              title="Drag to adjust track volume • Double-click to reset to 85%"
                              className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize z-10"
                            />
                          </div>
                          <span className="text-[9px] font-mono text-[#8e9e95] w-7 text-right tabular-nums">
                            {Math.round(track.volume * 100)}%
                          </span>
                        </div>
                      </div>

                    {!isCompact && (
                      <div
                        className="flex items-center justify-around pt-0.5 border-t border-white/[0.06]"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <RotaryKnob
                          label="PAN"
                          value={track.pan}
                          min={-1}
                          max={1}
                          step={0.02}
                          defaultValue={0}
                          size={trackH > 108 ? 26 : 18}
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
                          size={trackH > 108 ? 26 : 18}
                          color="#9be28f"
                          formatValue={(v) => `${Math.round(v * 100)}%`}
                          onChange={(newRev) =>
                            onUpdateTrack(track.id, { fx: { ...track.fx, reverbMix: newRev } })
                          }
                        />
                      </div>
                    )}
                  </div>
                  );
                })()}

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

          {/* PERSISTENT MASTER TRACK ROW (Always present directly below all tracks, matching standard track layout) */}
          <div
            data-testid="master-track-row"
            title="Master Track • Main Stereo Bus • Out 1/2"
            className="border-b bg-transparent flex items-stretch relative select-none shrink-0"
            style={{
              height: '62px',
              borderBottomColor: 'var(--daw-lane-divider)',
            }}
          >
            {/* Master Timeline Lane */}
            <div
              data-testid="master-track-lane"
              data-timeline-surface="true"
              data-timeline-cursor-quiet="true"
              className="relative h-full shrink-0 overflow-hidden"
              style={{ width: `${timelinePixelWidth}px` }}
            />

            {/* Sticky Right Master Track Controls (Matches track cards on the right side with Master Volume) */}
            {isTrackControlsMinimized ? (
              <div
                data-testid="master-track-controls"
                data-track-controls="true"
                data-timeline-cursor-allow="true"
                className="sticky right-0 w-9 border-l border-[var(--daw-lane-divider)] py-1 flex flex-col items-center justify-between shrink-0 liquid-glass-track-controls z-30 shadow-[-1px_0_0_var(--daw-lane-divider)] overflow-hidden"
                style={{ borderRight: '3px solid var(--daw-accent)' }}
              >
                <span className="text-[8px] font-bold text-[var(--daw-accent)] font-mono">M</span>
                <div
                  className="flex items-end gap-0.5 h-6 w-4 px-0.5 bg-[#0f1311] rounded-xs border border-[#232b26] py-0.5"
                  title={`Master L: ${masterLevels.left}% R: ${masterLevels.right}%`}
                >
                  <div className="flex-1 h-full flex items-end bg-[#161b18] rounded-[1px] overflow-hidden">
                    <div
                      className="w-full bg-gradient-to-t from-[#57d99f] via-[#9be28f] to-red-500 transition-all duration-75"
                      style={{ height: `${masterLevels.left}%` }}
                    />
                  </div>
                  <div className="flex-1 h-full flex items-end bg-[#161b18] rounded-[1px] overflow-hidden">
                    <div
                      className="w-full bg-gradient-to-t from-[#57d99f] via-[#9be28f] to-red-500 transition-all duration-75"
                      style={{ height: `${masterLevels.right}%` }}
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div
                data-testid="master-track-controls"
                data-track-controls="true"
                data-timeline-cursor-allow="true"
                className="sticky right-0 w-64 border-l border-[var(--daw-lane-divider)] px-2 py-1.5 flex flex-col justify-between shrink-0 liquid-glass-track-controls z-30 shadow-[-1px_0_0_var(--daw-lane-divider)] overflow-hidden"
                style={{ borderRight: '3px solid var(--daw-accent)' }}
              >
                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className="w-5 h-5 rounded-[4px] border shrink-0 flex items-center justify-center"
                      style={{
                        backgroundColor: 'var(--daw-accent-soft)',
                        borderColor: 'var(--daw-accent-ring)',
                        color: 'var(--daw-accent)',
                      }}
                    >
                      <Volume2 className="w-3 h-3" />
                    </span>
                    <span className="text-xs font-bold text-[var(--daw-text)] truncate">
                      Master
                    </span>
                  </div>
                  <span className="text-[9px] font-mono uppercase bg-[var(--daw-control-bg)] border border-[var(--daw-control-border)] px-1.5 py-0.5 rounded-[4px] text-[var(--daw-accent)]">
                    Out 1/2
                  </span>
                </div>

                <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                  <Volume2 className="w-3 h-3 shrink-0 text-[var(--daw-accent)]" />
                  <div
                    data-testid="master-meter"
                    className="relative flex-1 h-4 bg-[#101412] rounded-xs border border-[#252e29] overflow-hidden flex flex-col justify-center gap-[1px] px-0.5 py-[2px]"
                    title={`Master Output (${Math.round(masterVolume * 100)}%) • L: ${masterLevels.left}% R: ${masterLevels.right}%`}
                  >
                    <div className="relative w-full h-[5px] bg-[var(--daw-well-bg)] rounded-[1px] overflow-hidden flex items-center">
                      <div
                        className="h-full bg-gradient-to-r from-[#57d99f] via-[#9be28f] to-red-500 transition-all duration-75"
                        style={{ width: `${masterLevels.left}%` }}
                      />
                      <span className="absolute left-0.5 text-[6.5px] leading-none font-mono text-[var(--daw-text-subtle)] pointer-events-none">
                        L
                      </span>
                    </div>
                    <div className="relative w-full h-[5px] bg-[var(--daw-well-bg)] rounded-[1px] overflow-hidden flex items-center">
                      <div
                        className="h-full bg-gradient-to-r from-[#57d99f] via-[#9be28f] to-red-500 transition-all duration-75"
                        style={{ width: `${masterLevels.right}%` }}
                      />
                      <span className="absolute left-0.5 text-[6.5px] leading-none font-mono text-[var(--daw-text-subtle)] pointer-events-none">
                        R
                      </span>
                    </div>

                    <div
                      className="absolute top-0 bottom-0 w-1.5 bg-[var(--daw-text)] border border-[var(--daw-bg)] shadow-[0_0_4px_rgba(0,0,0,0.45)] pointer-events-none -translate-x-1/2 rounded-[1px]"
                      style={{ left: `${Math.max(0, Math.min(100, (masterVolume / 1.5) * 100))}%` }}
                    />

                    <input
                      type="range"
                      aria-label="Master Volume"
                      min={0}
                      max={1.5}
                      step={0.01}
                      value={masterVolume}
                      onChange={(e) => onMasterVolumeChange(parseFloat(e.target.value))}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        onMasterVolumeChange(0.85);
                      }}
                      title="Drag to adjust Master Volume • Double-click to reset to 85%"
                      className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize z-10"
                    />
                  </div>
                  <span className="text-[9px] font-mono text-[var(--daw-text-muted)] w-8 text-right tabular-nums">
                    {Math.round(masterVolume * 100)}%
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* BOTTOM ABLETON "DROP ANYWHERE TO CREATE TRACK" AREA */}
          {tracks.length > 0 && (
            <div
              data-new-track-drop="true"
              data-timeline-surface="true"
              data-timeline-cursor-quiet="true"
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
                setDragOverTarget('__new__');
              }}
              onDragLeave={() => {
                if (dragOverTarget === '__new__') setDragOverTarget(null);
              }}
              onDrop={(e) => handleDropOnTarget(e, '__new__')}
              className={`flex-1 min-h-[56px] flex items-center justify-start px-6 text-[10px] font-mono transition-colors ${
                dragOverTarget === '__new__' ||
                (draggingClip?.hasMoved && draggingClip.targetTrackId === '__new__') ||
                (draggingSelection?.hasMoved && draggingSelection.targetTrackId === '__new__')
                  ? 'bg-[#1a2c22]/80 border-t-2 border-dashed border-[#57d99f] text-[#57d99f]'
                  : 'text-[#55665d] hover:text-[#7e8f86]'
              }`}
              style={{
                paddingBottom: bottomClearancePx > 0 ? `${bottomClearancePx + 16}px` : undefined,
              }}
            >
              <div className="sticky left-6 flex items-center gap-1.5 pointer-events-none">
                <Plus className="w-3.5 h-3.5" />
                <span>Drop samples, MP3s, instruments, or sliced clips here to create a new track</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Liquid Glass Track Color & Major Instrument Symbol Popover */}
      {(() => {
        const activePopTrack = appearancePopover
          ? tracks.find((t) => t.id === appearancePopover.trackId)
          : undefined;
        return (
          <TrackAppearancePopover
            isOpen={Boolean(appearancePopover && activePopTrack)}
            anchorRect={appearancePopover?.rect || null}
            trackName={activePopTrack?.name || ''}
            color={activePopTrack?.color || '#284a40'}
            symbolId={
              activePopTrack
                ? resolveTrackSymbolId(activePopTrack)
                : ('synth' as InstrumentSymbolId)
            }
            onChangeColor={(hex) => {
              if (activePopTrack) {
                onUpdateTrack(activePopTrack.id, { color: hex });
              }
            }}
            onChangeSymbol={(symId) => {
              if (activePopTrack) {
                onUpdateTrack(activePopTrack.id, { instrumentSymbol: symId });
              }
            }}
            onClose={() => setAppearancePopover(null)}
          />
        );
      })()}
    </div>
  );
};
