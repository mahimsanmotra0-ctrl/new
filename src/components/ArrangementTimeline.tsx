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

import React, { useRef, useState, useEffect, useLayoutEffect, useCallback, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { AudioClipData, AutomationLane, GridDivision, InstrumentSymbolId, MarkerJumpQuantize, MasterFxId, MidiClipData, TimelineMarker, Track, WarpAlgorithm } from '../types/daw';
import {
  Trash2,
  MoveHorizontal,
  GripHorizontal,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  Scissors,
  Plus,
  FileAudio,
  Copy,
  ClipboardPaste,
  Volume2,
  Activity,
  Magnet,
  BookOpen,
  Layers,
  RotateCcw,
  Shield,
  Sliders,
  SlidersHorizontal,
  Mic,
  Play,
  CopyPlus,
  ExternalLink,
  Repeat,
  Flag,
  Palette,
  Pencil,
  GripVertical,
} from 'lucide-react';
import { RotaryKnob } from './RotaryKnob';
import { AudioEngine } from '../audio/AudioEngine';
import type { LiveRecordingPreviewSnapshot } from '../audio/LiveAudioRecorder';
import type { AudioDeviceOption } from '../utils/audioDriverSettings';
import { formatTrackInputLabel } from '../utils/liveRecordingMath';
import { CanvasWaveform } from './CanvasWaveform';
import { InstrumentSymbolIcon } from './InstrumentSymbolIcon';
import { TrackAppearancePopover } from './TrackAppearancePopover';
import { TrackInputPopover } from './TrackInputPopover';
import { DawContextMenu, DawContextMenuItem } from './DawContextMenu';
import { AnimatedSelectionTrace } from './AnimatedSelectionTrace';
import { AutomationLanesOverlay, TrackAutomationSurfaceOverlay } from './AutomationLanesOverlay';
import { LiveMasterStereoMeter, LiveMasterTruePeakBadge, LiveTrackStereoMeter } from './LiveEngineMeters';
import { clampTrackControlsWidth, DEFAULT_TRACK_CONTROLS_WIDTH_PX } from '../utils/workspaceLayoutMath';
import { deriveTrackVisualTokens, getRelativeLuminance, resolveTrackSymbolId } from '../utils/trackAppearance';
import { DawColorMode } from '../utils/dawTheme';
import {
  createInitialDragWiggleState,
  decayDragWiggleState,
  formatDragWiggleTransform,
  stepDragWiggleState,
} from '../utils/dragWiggleMath';
import { createDefaultAutomationLane } from '../utils/automationEngine';
import { WaveformFadeOverlay } from './WaveformFadeOverlay';
import { TimelineMarkerGuideLines, TimelineMarkerLane } from './TimelineMarkerStrip';
import { shouldClipAutoOpenPitchEditor } from '../utils/pitchEditorMath';
import type { BottomDeckTabId } from '../utils/workspaceManager';
import {
  clearCompactHud,
  formatHudBarBeat,
  formatHudDbFromLinear,
  publishCompactHud,
} from '../utils/workspaceManager';
import {
  computeMarkerSectionLoopRange,
  computeQuantizedJumpTiming,
  createTimelineMarker,
  deleteTimelineMarker,
  findPrevNextMarker,
  updateTimelineMarker,
  upsertTimelineMarker,
} from '../utils/timelineMarkers';
import { clampClipFadeDurations } from '../utils/waveformFades';
import { computeSemitonesToProjectKey, estimateMusicalKeyLabel } from '../utils/drumSlicer';
import { getMasterFxCatalogItem } from '../utils/masterFxRack';
import {
  reverseAudioClip,
  reverseMidiClipNotesOnTrack,
  updateAudioClipProperties,
} from '../utils/fxDropRouting';
import {
  evaluateGroupAndTrackMute,
  getVisibleArrangementTracks,
  isGroupTrack,
  isReturnTrack,
} from '../utils/trackGrouping';
import {
  GridClipSliceRef,
  LoopDragMode,
  SelectedClipRef,
  UnifiedGridSelection,
  buildAudioClipUpdates,
  buildTimelineGridBackground,
  buildTimelineRulerTicksBackground,
  clampClipResizeBounds,
  collectClipSlicesInGridRange,
  computeAudioClipLoopLayout,
  computeEffectiveGridStepBeats,
  computeUpdatedLoopRange,
  expandAudioClipForResize,
  findContactedResizeNeighbors,
  getAdaptiveGridLabel,
  getGridStepBeats,
  getGridSubdivisionsPerBar,
  getNotesInClip,
  getTrackAudioClips,
  getTrackMidiClips,
  getVisibleGridLines,
  getSelectionBeatStep,
  getVisibleColumnSnapStep,
  getColumnSelectionSnapStep,
  getEmptyTracksInGridRange,
  computeInclusiveColumnSelectionRange,
  resolveUnifiedDragSelection,
  shouldAutoExtendHorizontalBars,
  snapBeatToGrid,
} from '../utils/timelineClips';
import {
  computeAnchoredTimelineWindow,
  computeDragZoomLevel,
  computeSmoothWheelZoomFactor,
  computeTimelineRulerTicks,
  getClipCanvasBucketWindow,
} from '../utils/waveformGeometry';
import {
  computeVisibleBeatRange,
  computeVisibleTrackRange,
  isBeatSpanVisible,
  resolveTrackIndexAtOffsetY,
} from '../utils/viewportCulling';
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
  kind: 'file' | 'sample' | 'userSample' | 'instrument' | 'vst' | 'masterFx' | 'modulator' | 'masterDynamics';
  file?: File;
  sampleItem?: any;
  userSample?: any;
  instrumentPreset?: any;
  vstPluginId?: string;
  vstPluginName?: string;
  masterFxId?: MasterFxId;
  openEqEditor?: boolean;
  openCompEditor?: boolean;
  modulatorType?: 'lfo' | 'env_follower' | 'envelope_follower';
}

interface ArrangementTimelineProps {
  tracks: Track[];
  selectedTrackId: string;
  selectedTrackIds?: string[];
  isMasterSelected?: boolean;
  currentBeat?: number;
  isPlaying?: boolean;
  isLooping: boolean;
  loopStartBeat: number;
  loopEndBeat: number;
  onSelectTrack: (trackId: string) => void;
  onSelectTracks?: (ids: string[], toggleTrackId?: string, rangeToTrackId?: string) => void;
  onSelectMaster?: () => void;
  onUpdateTrack: (trackId: string, updates: Partial<Track>) => void;
  onDeleteTrack: (trackId: string) => void;
  onDuplicateTrack?: (trackId: string) => void;
  onMoveTrack?: (trackId: string, directionOrIndex: 'up' | 'down' | number) => void;
  onGroupSelectedTracks?: () => void;
  onUngroupTrack?: (groupId: string) => void;
  onToggleGroupCollapse?: (groupId: string) => void;
  onCascadeGroupColor?: (groupId: string, color: string) => void;
  onAddMidiTrack?: () => void;
  onAddAudioTrack?: () => void;
  onOpenTutorial?: () => void;
  onScrubTimeline: (beat: number) => void;
  onPlayFromBeat?: (beat: number) => void;
  onSetLoopRange?: (startBeat: number, endBeat: number, enableLoop?: boolean) => void;
  onToggleLooping?: (enabled: boolean) => void;
  onOpenPianoRoll: (trackId: string, forcePianoRoll?: boolean, openTab?: BottomDeckTabId, clipId?: string) => void;
  masterVolume: number;
  onMasterVolumeChange: (vol: number) => void;
  masterLevels?: { left: number; right: number };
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
    nextTrimEnd?: number,
    nextSourceDurationBeats?: number,
    resizeContext?: {
      edge: 'left' | 'right';
      initialStartBeat: number;
      initialDurationBeats: number;
    }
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
    nextTrimEnd?: number,
    nextSourceDurationBeats?: number
  ) => void;
  onExtractSelection?: (
    selection: TimelineSelection,
    targetTrackId: string | '__new__',
    targetStartBeat: number,
    copyOnly?: boolean
  ) => TimelineSelection | null | void;
  onSplitSelectionInPlace?: (
    selection: TimelineSelection,
    options?: { zeroCrossingSnap?: boolean }
  ) => void;
  onDeleteClipSelection?: (
    selection: TimelineSelection,
    options?: { zeroCrossingSnap?: boolean }
  ) => void;
  onDeleteClips?: (targets: SelectedClipRef[]) => void;
  onDuplicateClips?: (targets: SelectedClipRef[]) => SelectedClipRef[];
  onMoveSelectedClips?: (
    targets: SelectedClipRef[],
    deltaBeats: number,
    deltaTrackIdx: number,
    visibleTrackIds?: string[]
  ) => SelectedClipRef[];
  onMoveGridSlices?: (params: {
    gridSelection: UnifiedGridSelection;
    slices: GridClipSliceRef[];
    deltaBeats: number;
    deltaTrackIdx: number;
    visibleTrackIds?: string[];
    targetTrackIdOverride?: string | '__new__';
    copyOnly?: boolean;
  }) => { nextGridSelection: UnifiedGridSelection; movedClipRefs: SelectedClipRef[] } | null;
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
  onDetectClipBpm?: (trackId: string, clipId: string) => void;
  onUpdateClipBpm?: (trackId: string, clipId: string, bpm: number) => void;
  onSyncProjectBpmFromClip?: (bpm: number) => void;
  onToggleClipWarpBpm?: (trackId: string, clipId: string) => void;
  hasClipboardItem?: boolean;
  clipboardLabel?: string;
  onCopyTimelineSelection?: (selection: TimelineSelection) => void;
  onCopyWholeClip?: (clip: { trackId: string; clipId: string; clipKind: 'audio' | 'midi' }) => void;
  onPasteAtPlayhead?: (preferredTrackId?: string, beatOverride?: number) => void;
  onSplitClipAtBeat?: (
    trackId: string,
    clipId: string,
    clipKind: 'audio' | 'midi',
    splitBeat: number
  ) => void;
  onRenameClip?: (
    trackId: string,
    clipId: string,
    clipKind: 'audio' | 'midi',
    nextName: string
  ) => void;
  bottomClearancePx?: number;
  bpm?: number;
  onOpenSpectrumAnalyzer?: (target: 'master' | string) => void;
  automationVisible?: boolean;
  masterAutomationLanes?: AutomationLane[];
  onUpdateMasterAutomationLane?: (lane: AutomationLane) => void;
  onRemoveMasterAutomationLane?: (laneId: string) => void;
  focusedAutomationParam?: { trackId: string; paramId: string } | null;
  onFocusMasterVolumeAutomation?: () => void;
  onEndMasterVolumeAutomation?: () => void;
  onFocusTrackVolumeAutomation?: (trackId: string, volume: number) => void;
  onEndTrackVolumeAutomation?: (trackId: string) => void;
  onAddReturnTrack?: () => void;
  onOpenMasterLimiter?: () => void;
  onOpenMasterAbleEq?: () => void;
  onReverseSelectedClip?: (target: { trackId: string; clipId: string; clipKind: 'audio' | 'midi' }) => void;
  onSelectedClipChange?: (target: { trackId: string; clipId: string; clipKind: 'audio' | 'midi' } | null) => void;
  projectKeyRoot?: number;
  colorMode?: DawColorMode;
  timelineMarkers?: TimelineMarker[];
  markerJumpQuantize?: MarkerJumpQuantize;
  markerGuidesVisible?: boolean;
  onUpdateTimelineMarkers?: (next: TimelineMarker[]) => void;
  onChangeMarkerJumpQuantize?: (mode: MarkerJumpQuantize) => void;
  onToggleMarkerGuides?: () => void;
  isTrackControlsMinimized?: boolean;
  onSetTrackControlsMinimized?: (minimized: boolean) => void;
  autoHideTrackControls?: boolean;
  trackControlsPlacement?: 'timeline' | 'bottom';
  onToggleTrackControlsPlacement?: () => void;
  onSplitTrackByChannel?: (trackId: string) => void;
  onAutoRouteTrackMixer?: (trackId: string) => void;
  liveRecordingPreview?: LiveRecordingPreviewSnapshot | null;
  trackInputDevices?: AudioDeviceOption[];
  allTracksSolidMatte?: boolean;
  onSetAllTracksSolidMatte?: (solidMatte: boolean) => void;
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

const ArrangementTimelineInner: React.FC<ArrangementTimelineProps> = ({
  tracks,
  selectedTrackId,
  selectedTrackIds,
  isMasterSelected = false,
  currentBeat: _currentBeatProp = 0,
  isPlaying = false,
  isLooping,
  loopStartBeat,
  loopEndBeat,
  onSelectTrack,
  onSelectTracks,
  onSelectMaster,
  onUpdateTrack,
  onDeleteTrack,
  onDuplicateTrack,
  onMoveTrack,
  onGroupSelectedTracks,
  onUngroupTrack,
  onToggleGroupCollapse,
  onCascadeGroupColor,
  onAddMidiTrack,
  onAddAudioTrack,
  onOpenTutorial,
  onScrubTimeline,
  onPlayFromBeat,
  onSetLoopRange,
  onToggleLooping,
  onOpenPianoRoll,
  masterVolume,
  onMasterVolumeChange,
  masterLevels: _masterLevels,
  trackLevels: _trackLevels,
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
  onMoveGridSlices,
  onCreateEmptyMidiClip,
  onRenderClipInPlace,
  onDetectClipBpm,
  onUpdateClipBpm,
  onSyncProjectBpmFromClip,
  onToggleClipWarpBpm,
  hasClipboardItem = false,
  clipboardLabel,
  onCopyTimelineSelection,
  onCopyWholeClip,
  onPasteAtPlayhead,
  onSplitClipAtBeat,
  onRenameClip,
  bottomClearancePx = 0,
  bpm = 120,
  projectKeyRoot = 0,
  colorMode = 'dark',
  timelineMarkers = [],
  markerJumpQuantize = '1bar',
  markerGuidesVisible = false,
  onUpdateTimelineMarkers,
  onChangeMarkerJumpQuantize,
  onToggleMarkerGuides,
  onOpenSpectrumAnalyzer,
  automationVisible = false,
  masterAutomationLanes: _masterAutomationLanes = [],
  onUpdateMasterAutomationLane: _onUpdateMasterAutomationLane,
  onRemoveMasterAutomationLane,
  focusedAutomationParam = null,
  onFocusMasterVolumeAutomation,
  onEndMasterVolumeAutomation,
  onFocusTrackVolumeAutomation,
  onEndTrackVolumeAutomation,
  onAddReturnTrack,
  onOpenMasterLimiter,
  onOpenMasterAbleEq,
  onReverseSelectedClip,
  onSelectedClipChange,
  isTrackControlsMinimized: controlledTrackControlsMinimized,
  onSetTrackControlsMinimized,
  autoHideTrackControls = false,
  trackControlsPlacement = 'timeline',
  onToggleTrackControlsPlacement,
  onSplitTrackByChannel,
  onAutoRouteTrackMixer,
  liveRecordingPreview = null,
  trackInputDevices = [],
  allTracksSolidMatte,
  onSetAllTracksSolidMatte,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const timelineCanvasRef = useRef<HTMLDivElement | null>(null);
  const gridCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rulerTicksCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overviewRef = useRef<HTMLDivElement | null>(null);
  const overviewPlayheadRef = useRef<HTMLDivElement | null>(null);
  const rulerPlayheadRef = useRef<HTMLDivElement | null>(null);
  const timelinePlayheadRef = useRef<HTMLDivElement | null>(null);
  const timelineCrosshairVRef = useRef<HTMLDivElement | null>(null);
  const timelineCrosshairBandRef = useRef<HTMLDivElement | null>(null);
  const timelineCrosshairRafRef = useRef<number | null>(null);
  const timelineCrosshairPendingRef = useRef<{
    xPx: number;
    rowTop: number;
    rowH: number;
    showBand: boolean;
    visible: boolean;
  }>({ xPx: 0, rowTop: 0, rowH: 96, showBand: false, visible: false });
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
    scrollTop: number;
    visibleWidth: number;
    visibleHeight: number;
    leftNorm: number;
    widthNorm: number;
  }>({
    scrollLeft: -1,
    scrollTop: -1,
    visibleWidth: -1,
    visibleHeight: -1,
    leftNorm: -1,
    widthNorm: -1,
  });
  const autoExtendTimelineWidthRef = useRef<number>(0);
  const audioEngine = AudioEngine.getInstance();

  const [extraTimelineBars, setExtraTimelineBars] = useState<number>(0);
  const [pixelsPerBar, setPixelsPerBar] = useState<number>(84);
  const [windowOriginPx, setWindowOriginPx] = useState<number>(0);
  const [gridDivision, setGridDivision] = useState<GridDivision>('adaptive');
  const [isGridOptionsExpanded, setIsGridOptionsExpanded] = useState<boolean>(false);
  const [isGridSnapEnabled, setIsGridSnapEnabled] = useState<boolean>(true);
  const [zeroCrossingSnapEnabled, setZeroCrossingSnapEnabled] = useState<boolean>(true);
  const [rulerMode, setRulerMode] = useState<'both' | 'seconds' | 'bars'>('both');
  const [localTrackControlsMinimized, setLocalTrackControlsMinimized] = useState<boolean>(false);
  const isTrackControlsMinimized =
    controlledTrackControlsMinimized !== undefined
      ? controlledTrackControlsMinimized
      : localTrackControlsMinimized;
  const setIsTrackControlsMinimized = useCallback(
    (next: boolean) => {
      onSetTrackControlsMinimized?.(next);
      if (controlledTrackControlsMinimized === undefined) {
        setLocalTrackControlsMinimized(next);
      }
    },
    [controlledTrackControlsMinimized, onSetTrackControlsMinimized]
  );
  const hideRightTrackControls = false;
  const [trackControlsWidth, setTrackControlsWidth] = useState<number>(() => {
    try {
      const saved = window.localStorage.getItem('ablemini_track_controls_width_px');
      return saved ? clampTrackControlsWidth(Number(saved)) : DEFAULT_TRACK_CONTROLS_WIDTH_PX;
    } catch {
      return DEFAULT_TRACK_CONTROLS_WIDTH_PX;
    }
  });
  const startTrackControlsResize = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const startX = e.clientX;
      const startW = trackControlsWidth;
      const onMove = (ev: MouseEvent) => {
        const nextW = clampTrackControlsWidth(startW + (startX - ev.clientX));
        setTrackControlsWidth(nextW);
        try {
          window.localStorage.setItem('ablemini_track_controls_width_px', String(nextW));
        } catch {
          // ignore storage error
        }
      };
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    },
    [trackControlsWidth]
  );
  const [overviewHeightPx, setOverviewHeightPx] = useState<number>(32);
  const [isResizingOverview, setIsResizingOverview] = useState<boolean>(false);
  const overviewResizeRef = useRef<{ startY: number; startH: number }>({ startY: 0, startH: 32 });
  const trackControlsHideTimerRef = useRef<number | null>(null);
  const [returnsExpanded, setReturnsExpanded] = useState<boolean>(false);
  const lastInteractionFocusRef = useRef<'track' | 'clip' | 'point' | null>(null);
  const [timelineCtxMenu, setTimelineCtxMenu] = useState<{
    x: number;
    y: number;
    kind: 'clip' | 'track' | 'lane' | 'ruler';
    trackId: string;
    clipId?: string;
    clipKind?: 'audio' | 'midi';
    beat?: number;
    triggerOrigin?: 'clip-header' | 'clip-body' | 'lane' | 'track' | 'ruler';
  } | null>(null);
  const [scrollLeftPx, setScrollLeftPx] = useState<number>(0);
  const [scrollTopPx, setScrollTopPx] = useState<number>(0);
  const [viewportWidthPx, setViewportWidthPx] = useState<number>(1100);
  const [viewportHeightPx, setViewportHeightPx] = useState<number>(600);

  const clearTrackControlsAutoHide = useCallback(() => {
    if (trackControlsHideTimerRef.current !== null) {
      window.clearTimeout(trackControlsHideTimerRef.current);
      trackControlsHideTimerRef.current = null;
    }
  }, []);

  const scheduleTrackControlsAutoHide = useCallback(
    (e?: React.MouseEvent) => {
      clearTrackControlsAutoHide();
      if (!autoHideTrackControls || isTrackControlsMinimized) return;
      if (e && e.buttons !== 0) return;
      trackControlsHideTimerRef.current = window.setTimeout(() => {
        trackControlsHideTimerRef.current = null;
        const active = document.activeElement;
        if (
          active &&
          active.closest('[data-track-controls="true"]') &&
          (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT')
        ) {
          return;
        }
        setIsTrackControlsMinimized(true);
      }, 1150);
    },
    [autoHideTrackControls, clearTrackControlsAutoHide, isTrackControlsMinimized, setIsTrackControlsMinimized]
  );

  useEffect(() => {
    if (!autoHideTrackControls) {
      clearTrackControlsAutoHide();
    }
    return () => clearTrackControlsAutoHide();
  }, [autoHideTrackControls, clearTrackControlsAutoHide]);

  useEffect(() => {
    if (!isResizingOverview) return;
    const onMove = (e: MouseEvent) => {
      const nextH = Math.max(28, Math.min(76, Math.round(overviewResizeRef.current.startH + (e.clientY - overviewResizeRef.current.startY))));
      setOverviewHeightPx(nextH);
      publishCompactHud({ label: 'Overview', value: `${nextH} px`, x: e.clientX, y: e.clientY });
    };
    const onUp = () => {
      setIsResizingOverview(false);
      clearCompactHud();
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [isResizingOverview]);
  const [appearancePopover, setAppearancePopover] = useState<{
    targetKind: 'track' | 'clip';
    trackId: string;
    clipId?: string;
    clipKind?: 'audio' | 'midi';
    rect: DOMRect;
  } | null>(null);
  const [localMasterSolidMatte, setLocalMasterSolidMatte] = useState<boolean>(false);
  const masterSolidMatte =
    allTracksSolidMatte !== undefined ? allTracksSolidMatte : localMasterSolidMatte;
  const setMasterSolidMatte = useCallback(
    (nextSolid: boolean) => {
      if (onSetAllTracksSolidMatte) {
        onSetAllTracksSolidMatte(nextSolid);
      } else {
        setLocalMasterSolidMatte(nextSolid);
      }
    },
    [onSetAllTracksSolidMatte]
  );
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

  const openAppearancePopover = useCallback(
    (
      trackId: string,
      anchorEl: HTMLElement,
      options?: {
        targetKind?: 'track' | 'clip';
        clipId?: string;
        clipKind?: 'audio' | 'midi';
      }
    ) => {
      const rect = anchorEl.getBoundingClientRect();
      const targetKind = options?.targetKind || 'track';
      setAppearancePopover((prev) =>
        prev &&
        prev.trackId === trackId &&
        prev.targetKind === targetKind &&
        prev.clipId === options?.clipId
          ? null
          : {
              targetKind,
              trackId,
              clipId: options?.clipId,
              clipKind: options?.clipKind,
              rect,
            }
      );
    },
    []
  );

  const openAppearancePopoverAtPoint = useCallback(
    (
      x: number,
      y: number,
      options: {
        targetKind: 'track' | 'clip';
        trackId: string;
        clipId?: string;
        clipKind?: 'audio' | 'midi';
      }
    ) => {
      const rect = new DOMRect(x - 16, y - 16, 32, 32);
      setAppearancePopover({
        ...options,
        rect,
      });
    },
    []
  );

  const [inputPopover, setInputPopover] = useState<{
    trackId: string;
    rect: DOMRect;
  } | null>(null);

  const openInputPopover = useCallback((trackId: string, anchorEl: HTMLElement) => {
    const rect = anchorEl.getBoundingClientRect();
    setInputPopover((prev) =>
      prev && prev.trackId === trackId ? null : { trackId, rect }
    );
  }, []);

  const [globalTrackHeight, setGlobalTrackHeight] = useState<number>(96);

  const furthestBeat = useMemo(() => {
    let maxBeat = 64 * 4;
    for (const t of tracks) {
      const notes = t.notes || [];
      for (const n of notes) {
        const end = n.startBeat + n.durationBeats;
        if (end > maxBeat) maxBeat = end;
      }
      for (const c of getTrackAudioClips(t)) {
        const end = c.startBeat + c.durationBeats;
        if (end > maxBeat) maxBeat = end;
      }
      for (const c of getTrackMidiClips(t)) {
        const end = c.startBeat + c.durationBeats;
        if (end > maxBeat) maxBeat = end;
      }
    }
    return maxBeat;
  }, [tracks]);

  const totalBars = Math.max(64, Math.ceil((furthestBeat + 32) / 4)) + extraTimelineBars;
  const pixelsPerBeat = pixelsPerBar / 4;
  const worldTimelineWidth = totalBars * pixelsPerBar;
  const timelinePixelWidth = Math.min(worldTimelineWidth, MAX_DOM_TIMELINE_PX);
  const gridStepBeats = getGridStepBeats(gridDivision, pixelsPerBar);
  const subdivsPerBar = getGridSubdivisionsPerBar(gridDivision, pixelsPerBar);

  // Visible bar & beat window in world coordinates (supports 4.19M px/bar without Chromium layout overflow)
  const worldScrollLeftPx = windowOriginPx + scrollLeftPx;
  const visBarStart = Math.max(0, Math.floor(worldScrollLeftPx / Math.max(1, pixelsPerBar)) - 1);
  const visBarEnd = Math.min(
    totalBars - 1,
    Math.ceil((worldScrollLeftPx + viewportWidthPx) / Math.max(1, pixelsPerBar)) + 1
  );

  const visibleBeatRange = useMemo(
    () =>
      computeVisibleBeatRange({
        scrollLeftPx: worldScrollLeftPx,
        viewportWidthPx,
        pxPerBeat: pixelsPerBeat,
        totalBeats: totalBars * 4,
        overscanPx: 420,
      }),
    [worldScrollLeftPx, viewportWidthPx, pixelsPerBeat, totalBars]
  );

  const visibleArrangementTracks = useMemo(
    () => getVisibleArrangementTracks(tracks, false),
    [tracks]
  );

  const selectedTrackIdSet = useMemo(() => {
    const ids =
      selectedTrackIds && selectedTrackIds.length > 0
        ? selectedTrackIds
        : selectedTrackId
        ? [selectedTrackId]
        : [];
    return new Set(ids);
  }, [selectedTrackIds, selectedTrackId]);

  const groupableSelectedCount = useMemo(
    () => tracks.filter((t) => selectedTrackIdSet.has(t.id) && !isGroupTrack(t)).length,
    [tracks, selectedTrackIdSet]
  );

  const returnTracks = useMemo(
    () => tracks.filter((t) => isReturnTrack(t)),
    [tracks]
  );

  const trackHeights = useMemo(
    () =>
      visibleArrangementTracks.map((t) => {
        const base = isReturnTrack(t)
          ? Math.max(58, t.trackHeight || 58)
          : t.trackHeight || globalTrackHeight;
        if (!automationVisible || !t.automationLanes?.length) return base;
        const autoH = t.automationLanes.reduce(
          (acc, l) => acc + (l.expanded ? 112 : 70) + 2,
          0
        );
        return base + autoH;
      }),
    [visibleArrangementTracks, globalTrackHeight, automationVisible]
  );

  const visibleTrackRange = useMemo(
    () =>
      computeVisibleTrackRange({
        trackHeights,
        defaultTrackHeight: globalTrackHeight,
        scrollTopPx,
        viewportHeightPx,
        overscanPx: 220,
      }),
    [trackHeights, globalTrackHeight, scrollTopPx, viewportHeightPx]
  );

  const visibleTrackIndices = useMemo(() => {
    const out: number[] = [];
    for (let i = visibleTrackRange.startIndex; i <= visibleTrackRange.endIndex; i++) {
      out.push(i);
    }
    return out;
  }, [visibleTrackRange.startIndex, visibleTrackRange.endIndex]);

  const timelineGridStyle = useMemo(
    () =>
      buildTimelineGridBackground({
        pixelsPerBar,
        gridStepBeats,
        majorBarColor: 'var(--daw-grid-major-bar)',
        barColor: 'var(--daw-grid-bar-line)',
        beatColor: 'var(--daw-grid-beat-line)',
        subColor: 'var(--daw-grid-sub-line)',
        phaseOffsetPx: windowOriginPx,
      }),
    [pixelsPerBar, gridStepBeats, windowOriginPx]
  );

  const rulerTicksStyle = useMemo(() => {
    const isLight = colorMode === 'light';
    return buildTimelineRulerTicksBackground({
      pixelsPerBar,
      gridStepBeats,
      majorBarColor: isLight ? 'rgba(18, 42, 32, 0.62)' : 'rgba(220, 240, 230, 0.58)',
      barColor: isLight ? 'rgba(18, 42, 32, 0.44)' : 'rgba(210, 232, 222, 0.42)',
      beatColor: isLight ? 'rgba(18, 42, 32, 0.30)' : 'rgba(200, 225, 214, 0.30)',
      subColor: isLight ? 'rgba(18, 42, 32, 0.18)' : 'rgba(190, 218, 206, 0.19)',
      phaseOffsetPx: windowOriginPx,
    });
  }, [colorMode, pixelsPerBar, gridStepBeats, windowOriginPx]);

  const sharedClipGridBaseStyle = useMemo(
    () =>
      buildTimelineGridBackground({
        pixelsPerBar,
        gridStepBeats,
        majorBarColor: 'var(--daw-clip-grid-major)',
        barColor: 'var(--daw-clip-grid-bar)',
        beatColor: 'var(--daw-clip-grid-beat)',
        subColor: 'var(--daw-clip-grid-sub)',
        phaseOffsetPx: 0,
      }),
    [pixelsPerBar, gridStepBeats]
  );

  const initialBeatSnapshot = audioEngine.getExactContinuousBeat();
  const playheadX = initialBeatSnapshot * pixelsPerBeat - windowOriginPx;
  const loopStartX = loopStartBeat * pixelsPerBeat - windowOriginPx;
  const loopEndX = loopEndBeat * pixelsPerBeat - windowOriginPx;
  const loopWidth = Math.max(12, loopEndX - loopStartX);

  // Timeline Markers, Playable Checkpoints & Quantized Jump State
  const [selectedMarkerId, setSelectedMarkerId] = useState<string | null>(null);
  const [queuedMarkerId, setQueuedMarkerId] = useState<string | null>(null);
  const [markerNavBeat, setMarkerNavBeat] = useState<number>(initialBeatSnapshot);
  const [pendingMarkerEdit, setPendingMarkerEdit] = useState<{
    markerId: string;
    isNew: boolean;
  } | null>(null);
  const queuedJumpTimerRef = useRef<number | null>(null);
  const lastMarkerSyncTsRef = useRef<number>(0);

  const showMarkerLane = timelineMarkers.length > 0 || pendingMarkerEdit !== null;
  const stickyHeaderHeightPx = showMarkerLane ? 60 : 36;

  const markerNav = useMemo(
    () => findPrevNextMarker(timelineMarkers, markerNavBeat, selectedMarkerId),
    [timelineMarkers, markerNavBeat, selectedMarkerId]
  );

  const isLoopingActiveMarkerSection = useMemo(() => {
    if (!isLooping || timelineMarkers.length === 0) return false;
    const targetId = selectedMarkerId || markerNav.active?.id || timelineMarkers[0]?.id;
    if (!targetId) return false;
    const range = computeMarkerSectionLoopRange(timelineMarkers, targetId, 8);
    if (!range) return false;
    return (
      Math.abs(loopStartBeat - range.startBeat) < 0.05 &&
      Math.abs(loopEndBeat - range.endBeat) < 0.05
    );
  }, [isLooping, timelineMarkers, selectedMarkerId, markerNav.active, loopStartBeat, loopEndBeat]);

  useEffect(() => {
    if (!isPlaying && queuedJumpTimerRef.current !== null) {
      window.clearTimeout(queuedJumpTimerRef.current);
      queuedJumpTimerRef.current = null;
      setQueuedMarkerId(null);
    }
  }, [isPlaying]);

  useEffect(() => {
    return () => {
      if (queuedJumpTimerRef.current !== null) {
        window.clearTimeout(queuedJumpTimerRef.current);
      }
    };
  }, []);

  const handleAddMarkerAtBeat = useCallback(
    (beat: number, startNaming: boolean = false) => {
      if (!onUpdateTimelineMarkers) return;
      const clampedBeat = Math.max(0, beat);
      const existingAtBeat = timelineMarkers.find(
        (m) => Math.abs(m.beat - clampedBeat) < 0.08
      );
      if (existingAtBeat && startNaming) {
        setSelectedMarkerId(existingAtBeat.id);
        setMarkerNavBeat(existingAtBeat.beat);
        setPendingMarkerEdit({ markerId: existingAtBeat.id, isNew: false });
        return;
      }
      const created = createTimelineMarker({
        beat: clampedBeat,
        existingMarkers: timelineMarkers,
      });
      onUpdateTimelineMarkers(upsertTimelineMarker(timelineMarkers, created));
      setSelectedMarkerId(created.id);
      setMarkerNavBeat(created.beat);
      if (startNaming) {
        setPendingMarkerEdit({ markerId: created.id, isNew: true });
      }
    },
    [onUpdateTimelineMarkers, timelineMarkers]
  );

  const handleUpdateMarker = useCallback(
    (markerId: string, patch: Partial<TimelineMarker>) => {
      if (!onUpdateTimelineMarkers) return;
      onUpdateTimelineMarkers(updateTimelineMarker(timelineMarkers, markerId, patch));
    },
    [onUpdateTimelineMarkers, timelineMarkers]
  );

  const handleDeleteMarker = useCallback(
    (markerId: string) => {
      if (!onUpdateTimelineMarkers) return;
      onUpdateTimelineMarkers(deleteTimelineMarker(timelineMarkers, markerId));
      setSelectedMarkerId((prev) => (prev === markerId ? null : prev));
      setQueuedMarkerId((prev) => (prev === markerId ? null : prev));
    },
    [onUpdateTimelineMarkers, timelineMarkers]
  );

  const handleJumpToMarker = useCallback(
    (marker: TimelineMarker) => {
      if (queuedJumpTimerRef.current !== null) {
        window.clearTimeout(queuedJumpTimerRef.current);
        queuedJumpTimerRef.current = null;
      }
      setSelectedMarkerId(marker.id);
      const exactBeat = audioEngine.getExactContinuousBeat();
      const timing = computeQuantizedJumpTiming({
        isPlaying,
        currentBeat: exactBeat,
        bpm: bpm || 120,
        targetBeat: marker.beat,
        quantizeMode: markerJumpQuantize,
      });

      if (timing.immediate) {
        setQueuedMarkerId(null);
        setMarkerNavBeat(marker.beat);
        if (isPlaying && onPlayFromBeat) {
          onPlayFromBeat(marker.beat);
        } else {
          onScrubTimeline(marker.beat);
        }
        return;
      }

      setQueuedMarkerId(marker.id);
      queuedJumpTimerRef.current = window.setTimeout(() => {
        queuedJumpTimerRef.current = null;
        setQueuedMarkerId(null);
        setMarkerNavBeat(marker.beat);
        if (onPlayFromBeat) {
          onPlayFromBeat(marker.beat);
        } else {
          onScrubTimeline(marker.beat);
        }
      }, timing.delayMs);
    },
    [audioEngine, isPlaying, bpm, markerJumpQuantize, onPlayFromBeat, onScrubTimeline]
  );

  const handleLoopMarkerSection = useCallback(
    (markerId?: string) => {
      const targetId =
        markerId ||
        selectedMarkerId ||
        markerNav.active?.id ||
        timelineMarkers[0]?.id;
      if (!targetId) return;
      const range = computeMarkerSectionLoopRange(timelineMarkers, targetId, 8);
      if (!range) return;
      setSelectedMarkerId(targetId);
      if (isLoopingActiveMarkerSection && !markerId && onToggleLooping) {
        onToggleLooping(false);
        return;
      }
      onSetLoopRange?.(range.startBeat, range.endBeat, true);
    },
    [
      selectedMarkerId,
      markerNav.active,
      timelineMarkers,
      isLoopingActiveMarkerSection,
      onToggleLooping,
      onSetLoopRange,
    ]
  );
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
    rawStartBeat?: number;
    pointClickBeat?: number;
    snapStepBeats?: number;
    startBeat: number;
    currentBeat: number;
    startRowIdx: number;
    currentRowIdx: number;
    hasMoved: boolean;
    additive: boolean;
  } | null>(null);
  const [isRenderingClip, setIsRenderingClip] = useState<boolean>(false);

  const activeGridSlices = useMemo(
    () =>
      gridHighlight && !gridHighlight.isPointClick
        ? collectClipSlicesInGridRange(visibleArrangementTracks, gridHighlight)
        : [],
    [visibleArrangementTracks, gridHighlight]
  );

  const onSelectedClipChangeRef = useRef(onSelectedClipChange);
  onSelectedClipChangeRef.current = onSelectedClipChange;

  useEffect(() => {
    const cb = onSelectedClipChangeRef.current;
    if (!cb) return;
    if (!selectedClip) {
      cb(null);
      return;
    }
    cb({
      trackId: selectedClip.trackId,
      clipId: selectedClip.clipId,
      clipKind: selectedClip.clipKind,
    });
  }, [selectedClip?.trackId, selectedClip?.clipId, selectedClip?.clipKind]);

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
    rawAnchorBeat?: number;
    pointClickBeat?: number;
    snapStepBeats?: number;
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

  // Dragging marquee-selected grid slice(s) anywhere (same lane, other lane, or new track)
  const [draggingGridSlices, setDraggingGridSlices] = useState<{
    gridSelection: UnifiedGridSelection;
    slices: GridClipSliceRef[];
    anchorOffsetBeat: number;
    targetTrackId: string | '__new__';
    targetStartBeat: number;
    initialStartBeat: number;
    deltaBeats: number;
    deltaTrackIdx: number;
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
    holdReady?: boolean;
  } | null>(null);

  // Dragging a track vertically in Track Controls to reorder tracks
  const [draggingTrack, setDraggingTrack] = useState<{
    trackId: string;
    trackName: string;
    trackColor: string;
    sourceIndex: number;
    targetIndex: number;
    startX: number;
    startY: number;
    clientX: number;
    clientY: number;
    hasMoved: boolean;
    holdReady?: boolean;
  } | null>(null);

  // Smooth velocity-reactive FL-style drag wiggle for floating clip/track ghosts
  const [dragWiggleTransform, setDragWiggleTransform] = useState<string>('scale(1.012)');
  const [dragPointerPos, setDragPointerPos] = useState<{ x: number; y: number } | null>(null);
  const dragWiggleRef = useRef(createInitialDragWiggleState(0, 0, 0));
  const dragWiggleDecayTimerRef = useRef<number | null>(null);
  const clipHoldTimerRef = useRef<number | null>(null);
  const trackHoldTimerRef = useRef<number | null>(null);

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
    initialSourceDurationBeats?: number;
    pendingStartBeat: number;
    pendingDurationBeats: number;
    pendingTrimStart?: number;
    pendingTrimEnd?: number;
    pendingSourceDurationBeats?: number;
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
    trackControlsWidth: DEFAULT_TRACK_CONTROLS_WIDTH_PX,
    hideRightTrackControls: false,
  });

  liveNavRef.current = {
    pixelsPerBar,
    windowOriginPx,
    totalBars,
    viewportWidthPx,
    worldTimelineWidth,
    isTrackControlsMinimized,
    trackControlsWidth,
    hideRightTrackControls,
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

  // Pure spatial lookup from clientY across all visible tracks (works even for virtualized offscreen tracks)
  const findTrackAtClientY = useCallback(
    (clientY: number, fallbackIdx: number = 0): { trackIndex: number; isAbove: boolean; isBelow: boolean } => {
      const scroller = scrollContainerRef.current;
      if (!scroller || visibleArrangementTracks.length === 0) {
        return { trackIndex: fallbackIdx, isAbove: false, isBelow: true };
      }
      const rect = scroller.getBoundingClientRect();
      const yInTracksPx = clientY - rect.top + scroller.scrollTop - stickyHeaderHeightPx;
      return resolveTrackIndexAtOffsetY({
        offsets: visibleTrackRange.offsets,
        trackHeights,
        defaultTrackHeight: globalTrackHeight,
        yInTracksPx,
      });
    },
    [visibleArrangementTracks.length, visibleTrackRange.offsets, trackHeights, globalTrackHeight, stickyHeaderHeightPx]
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
      const spatial = findTrackAtClientY(clientY, -1);
      if (spatial.isBelow) return '__new__';
      if (spatial.trackIndex >= 0 && visibleArrangementTracks[spatial.trackIndex]) {
        return visibleArrangementTracks[spatial.trackIndex].id;
      }
      return fallbackTrackId;
    },
    [findTrackAtClientY, visibleArrangementTracks]
  );

  const flushTimelineCrosshair = useCallback(() => {
    timelineCrosshairRafRef.current = null;
    const st = timelineCrosshairPendingRef.current;
    const vEl = timelineCrosshairVRef.current;
    const bandEl = timelineCrosshairBandRef.current;
    if (!vEl) return;
    if (!st.visible) {
      vEl.style.opacity = '0';
      if (bandEl) bandEl.style.opacity = '0';
      return;
    }
    vEl.style.opacity = '1';
    vEl.style.transform = `translate3d(${st.xPx}px, 0, 0)`;
    if (bandEl) {
      if (st.showBand) {
        bandEl.style.opacity = '1';
        bandEl.style.height = `${st.rowH}px`;
        bandEl.style.transform = `translate3d(0, ${st.rowTop}px, 0)`;
      } else {
        bandEl.style.opacity = '0';
      }
    }
  }, []);

  const updateTimelineCrosshairAtPointer = useCallback(
    (clientX: number, clientY: number, altKey: boolean, targetEl: HTMLElement | null) => {
      const scroller = scrollContainerRef.current;
      const canvasEl = timelineCanvasRef.current;
      if (!scroller || !canvasEl) return;
      const controlsW = hideRightTrackControls ? 0 : isTrackControlsMinimized ? 36 : trackControlsWidth;
      const scrollerRect = scroller.getBoundingClientRect();
      if (
        !targetEl ||
        clientX >= scrollerRect.right - controlsW ||
        clientY < scrollerRect.top + 36 ||
        Boolean(targetEl.closest?.('[data-track-controls], [data-testid="timeline-ruler-header"], button, input, select'))
      ) {
        if (timelineCrosshairPendingRef.current.visible) {
          timelineCrosshairPendingRef.current.visible = false;
          if (timelineCrosshairRafRef.current === null) {
            timelineCrosshairRafRef.current = requestAnimationFrame(flushTimelineCrosshair);
          }
        }
        return;
      }

      const canvasRect = canvasEl.getBoundingClientRect();
      const rawDomX = clientX - canvasRect.left;
      const worldX = rawDomX + windowOriginPx;
      const safePxPerBeat = Math.max(0.25, pixelsPerBeat);
      const rawBeat = Math.max(0, worldX / safePxPerBeat);
      const freeMode = !isGridSnapEnabled || altKey;
      const colStep = getVisibleColumnSnapStep(gridDivision, pixelsPerBar, freeMode);
      const targetBeat = freeMode ? rawBeat : snapBeatToGrid(rawBeat, colStep);
      const xPx = Math.max(0, Math.min(timelinePixelWidth - 1, targetBeat * safePxPerBeat - windowOriginPx));

      const spatial = findTrackAtClientY(clientY, -1);
      const validTrack = !spatial.isAbove && !spatial.isBelow && spatial.trackIndex >= 0 && spatial.trackIndex < visibleArrangementTracks.length;
      const rowTop = validTrack ? (visibleTrackRange.offsets[spatial.trackIndex] ?? 0) : 0;
      const rowH = validTrack ? (trackHeights[spatial.trackIndex] ?? globalTrackHeight) : 0;

      timelineCrosshairPendingRef.current = {
        xPx,
        rowTop,
        rowH,
        showBand: validTrack,
        visible: true,
      };
      if (timelineCrosshairRafRef.current === null) {
        timelineCrosshairRafRef.current = requestAnimationFrame(flushTimelineCrosshair);
      }
    },
    [
      flushTimelineCrosshair,
      globalTrackHeight,
      gridDivision,
      isGridSnapEnabled,
      isTrackControlsMinimized,
      pixelsPerBar,
      pixelsPerBeat,
      timelinePixelWidth,
      trackHeights,
      visibleArrangementTracks.length,
      findTrackAtClientY,
      visibleTrackRange.offsets,
      windowOriginPx,
    ]
  );

  const hideTimelineCrosshair = useCallback(() => {
    if (timelineCrosshairPendingRef.current.visible) {
      timelineCrosshairPendingRef.current.visible = false;
      if (timelineCrosshairRafRef.current === null) {
        timelineCrosshairRafRef.current = requestAnimationFrame(flushTimelineCrosshair);
      }
    }
  }, [flushTimelineCrosshair]);

  useEffect(() => {
    return () => {
      if (timelineCrosshairRafRef.current !== null) {
        cancelAnimationFrame(timelineCrosshairRafRef.current);
      }
    };
  }, []);

  // 60 FPS Playhead rAF Loop (direct DOM transform — zero React re-renders during playback)
  useEffect(() => {
    let animId: number;
    const totalTimelineBeats = Math.max(1, totalBars * 4);
    const renderPlayhead = () => {
      const exactBeat = audioEngine.getExactContinuousBeat();
      const x = exactBeat * pixelsPerBeat - windowOriginPx;
      if (rulerPlayheadRef.current) {
        rulerPlayheadRef.current.style.transform = `translate3d(${x}px, 0, 0)`;
      }
      if (timelinePlayheadRef.current) {
        timelinePlayheadRef.current.style.transform = `translate3d(${x}px, 0, 0)`;
        timelinePlayheadRef.current.dataset.beat = exactBeat.toFixed(3);
      }
      if (overviewPlayheadRef.current) {
        overviewPlayheadRef.current.style.left = `${(exactBeat / totalTimelineBeats) * 100}%`;
      }
      if (timelineMarkers.length > 0) {
        const now = performance.now();
        if (now - lastMarkerSyncTsRef.current >= 160) {
          lastMarkerSyncTsRef.current = now;
          setMarkerNavBeat((prev) => (Math.abs(prev - exactBeat) >= 0.25 ? exactBeat : prev));
        }
      }
      animId = requestAnimationFrame(renderPlayhead);
    };
    animId = requestAnimationFrame(renderPlayhead);
    return () => cancelAnimationFrame(animId);
  }, [pixelsPerBeat, windowOriginPx, totalBars, audioEngine, timelineMarkers.length]);

  // Keyboard shortcuts for clip/portion selection (Copy Ctrl+C, Paste Ctrl+V, Duplicate Ctrl+D, Split Ctrl+E, Arrow move, Delete, Escape)
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
      if (document.body.dataset.dawActiveArea === 'piano-roll') return;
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
        if (activeGridSlices.length > 0) {
          e.preventDefault();
          onCopyTimelineSelection?.(activeGridSlices[0]);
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
        if (
          lastInteractionFocusRef.current === 'track' &&
          !gridHighlight &&
          !selection &&
          !isMasterSelected &&
          selectedTrackId &&
          onDuplicateTrack
        ) {
          e.preventDefault();
          onDuplicateTrack(selectedTrackId);
          return;
        }
      }

      if (
        (e.key === 'ArrowLeft' ||
          e.key === 'ArrowRight' ||
          e.key === 'ArrowUp' ||
          e.key === 'ArrowDown') &&
        selection &&
        onExtractSelection
      ) {
        e.preventDefault();
        const moveStep = e.shiftKey ? 4 : Math.max(0.25, Math.min(1, gridStepBeats));
        const deltaBeats =
          e.key === 'ArrowLeft' ? -moveStep : e.key === 'ArrowRight' ? moveStep : 0;
        const deltaTrackIdx =
          e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
        const nextStartBeat = Math.max(0, Number((selection.startBeat + deltaBeats).toFixed(4)));
        let nextTrackId = selection.trackId;
        if (deltaTrackIdx !== 0 && visibleArrangementTracks.length > 0) {
          const curIdx = visibleArrangementTracks.findIndex((t) => t.id === selection.trackId);
          if (curIdx >= 0) {
            const clampedIdx = Math.max(
              0,
              Math.min(visibleArrangementTracks.length - 1, curIdx + deltaTrackIdx)
            );
            nextTrackId = visibleArrangementTracks[clampedIdx].id;
          }
        }
        const movedSel = onExtractSelection(selection, nextTrackId, nextStartBeat, e.altKey);
        setSelectedClips([]);
        setSelectedClip(null);
        setSelection(movedSel ?? null);
        return;
      }

      if (
        (e.key === 'ArrowLeft' ||
          e.key === 'ArrowRight' ||
          e.key === 'ArrowUp' ||
          e.key === 'ArrowDown') &&
        !selection &&
        gridHighlight &&
        !gridHighlight.isPointClick &&
        onMoveGridSlices
      ) {
        e.preventDefault();
        const moveStep = e.shiftKey ? 4 : Math.max(0.25, Math.min(1, gridStepBeats));
        const deltaBeats =
          e.key === 'ArrowLeft' ? -moveStep : e.key === 'ArrowRight' ? moveStep : 0;
        const deltaTrackIdx =
          e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
        const movedRes = onMoveGridSlices({
          gridSelection: gridHighlight,
          slices: activeGridSlices,
          deltaBeats,
          deltaTrackIdx,
          visibleTrackIds: visibleArrangementTracks.map((t) => t.id),
          copyOnly: e.altKey,
        });
        if (movedRes) {
          setGridHighlight(movedRes.nextGridSelection);
          setSelectedClips(movedRes.movedClipRefs);
          setSelectedClip(null);
        }
        return;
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
        const moved = onMoveSelectedClips(
          activeTargets,
          deltaBeats,
          deltaTrackIdx,
          visibleArrangementTracks.map((t) => t.id)
        );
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
          onDeleteClipSelection?.(selection, { zeroCrossingSnap: zeroCrossingSnapEnabled });
          setSelection(null);
          return;
        }
        if (activeGridSlices.length > 0) {
          e.preventDefault();
          for (const slice of activeGridSlices) {
            onDeleteClipSelection?.(slice, { zeroCrossingSnap: zeroCrossingSnapEnabled });
          }
          setGridHighlight(null);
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

      if ((e.ctrlKey || e.metaKey) && (e.key === 'e' || e.key === 'E')) {
        if (selection) {
          e.preventDefault();
          onSplitSelectionInPlace?.(selection, { zeroCrossingSnap: zeroCrossingSnapEnabled });
          setSelection(null);
        } else if (activeGridSlices.length > 0) {
          e.preventDefault();
          for (const slice of activeGridSlices) {
            onSplitSelectionInPlace?.(slice, { zeroCrossingSnap: zeroCrossingSnapEnabled });
          }
          setGridHighlight(null);
        } else if (gridHighlight?.isPointClick && onSplitClipAtBeat) {
          const splitAt = gridHighlight.startBeat;
          let didSplit = false;
          for (const tid of gridHighlight.trackIds) {
            const trk = tracks.find((t) => t.id === tid);
            if (!trk) continue;
            for (const ac of getTrackAudioClips(trk)) {
              const dur = Math.max(0.05, ac.durationBeats ?? 4);
              if (splitAt > ac.startBeat + 0.01 && splitAt < ac.startBeat + dur - 0.01) {
                if (!didSplit) e.preventDefault();
                didSplit = true;
                onSplitClipAtBeat(trk.id, ac.id, 'audio', splitAt);
              }
            }
            for (const mc of getTrackMidiClips(trk)) {
              const dur = Math.max(0.05, mc.durationBeats ?? 4);
              if (splitAt > mc.startBeat + 0.01 && splitAt < mc.startBeat + dur - 0.01) {
                if (!didSplit) e.preventDefault();
                didSplit = true;
                onSplitClipAtBeat(trk.id, mc.id, 'midi', splitAt);
              }
            }
          }
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [
    selection,
    gridHighlight,
    activeGridSlices,
    selectedClip,
    selectedClips,
    selectedTrackId,
    isMasterSelected,
    tracks,
    gridStepBeats,
    zeroCrossingSnapEnabled,
    hasClipboardItem,
    resolveActiveClipTargets,
    onCopyTimelineSelection,
    onCopyWholeClip,
    onPasteAtPlayhead,
    onDuplicateClips,
    onDuplicateTrack,
    onMoveSelectedClips,
    onMoveGridSlices,
    onExtractSelection,
    visibleArrangementTracks,
    onDeleteClips,
    onSplitSelectionInPlace,
    onSplitClipAtBeat,
    onDeleteClipSelection,
  ]);

  // Handle Mouse Move / Up for Whole Clip Drag, Portion Selection, Selection Drag, Track Reorder, and Edge Resizing
  useEffect(() => {
    const stepTimelineDragWiggle = (clientX: number, clientY: number) => {
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const next = stepDragWiggleState(dragWiggleRef.current, clientX, clientY, now, {
        maxTiltDeg: 2.5,
        liftScale: 1.015,
      });
      dragWiggleRef.current = next;
      setDragPointerPos({ x: clientX, y: clientY });
      setDragWiggleTransform(formatDragWiggleTransform(next.angleDeg, next.scale, next.liftY));
      if (dragWiggleDecayTimerRef.current !== null) {
        window.clearTimeout(dragWiggleDecayTimerRef.current);
      }
      dragWiggleDecayTimerRef.current = window.setTimeout(() => {
        const decayed = decayDragWiggleState(dragWiggleRef.current);
        dragWiggleRef.current = decayed;
        setDragWiggleTransform(
          formatDragWiggleTransform(decayed.angleDeg, decayed.scale, decayed.liftY)
        );
      }, 75);
    };

    const handleMouseMove = (e: MouseEvent) => {
      if (scrollContainerRef.current && e.clientX > window.innerWidth - 80) {
        scrollContainerRef.current.scrollLeft += 16;
      }

      if (draggingTrack) {
        const deltaX = e.clientX - draggingTrack.startX;
        const deltaY = e.clientY - draggingTrack.startY;
        const movedNow = Math.abs(deltaY) > 5 || Math.abs(deltaX) > 6;
        if (!draggingTrack.holdReady) {
          if (!movedNow) return;
          if (trackHoldTimerRef.current !== null) {
            window.clearTimeout(trackHoldTimerRef.current);
            trackHoldTimerRef.current = null;
          }
        }
        const movedEnough = draggingTrack.hasMoved || movedNow;
        const spatial = findTrackAtClientY(e.clientY, draggingTrack.sourceIndex);
        const clampedVisIdx = Math.max(
          0,
          Math.min(visibleArrangementTracks.length - 1, spatial.trackIndex)
        );
        const hoveredTrack = visibleArrangementTracks[clampedVisIdx];
        const targetFullIdx = hoveredTrack
          ? Math.max(0, tracks.findIndex((t) => t.id === hoveredTrack.id))
          : draggingTrack.sourceIndex;
        if (movedEnough) {
          stepTimelineDragWiggle(e.clientX, e.clientY);
          publishCompactHud({
            label: 'Move Track',
            value: hoveredTrack ? `Position ${targetFullIdx + 1}` : draggingTrack.trackName,
            x: e.clientX,
            y: e.clientY,
          });
        }
        setDraggingTrack((prev) =>
          prev
            ? {
                ...prev,
                holdReady: true,
                hasMoved: movedEnough,
                targetIndex: targetFullIdx,
                clientX: e.clientX,
                clientY: e.clientY,
              }
            : null
        );
        return;
      }

      if (draggingClip) {
        const deltaX = e.clientX - draggingClip.startX;
        const deltaY = e.clientY - draggingClip.startY;
        const movedNow = Math.abs(deltaX) > 5 || Math.abs(deltaY) > 5;
        if (!draggingClip.holdReady) {
          if (!movedNow) return;
          if (clipHoldTimerRef.current !== null) {
            window.clearTimeout(clipHoldTimerRef.current);
            clipHoldTimerRef.current = null;
          }
        }
        stepTimelineDragWiggle(e.clientX, e.clientY);
        const movedEnough = draggingClip.hasMoved || movedNow;
        const freeMode = !isGridSnapEnabled || e.altKey;
        const dragStep = getVisibleColumnSnapStep(gridDivision, pixelsPerBar, freeMode);
        const rawBeat = Math.max(0, draggingClip.initialStartBeat + deltaX / pixelsPerBeat);
        const nextBeat = freeMode ? Math.max(0, Number(rawBeat.toFixed(4))) : snapBeatToGrid(rawBeat, dragStep);
        const targetTrackId = getDropTargetAtPoint(e.clientX, e.clientY, draggingClip.sourceTrackId);

        if (nextBeat + draggingClip.durationBeats >= (totalBars - 8) * 4) {
          setExtraTimelineBars((prev) => prev + 16);
        }

        setDraggingClip((prev) =>
          prev
            ? {
                ...prev,
                holdReady: true,
                hasMoved: movedEnough,
                targetStartBeat: nextBeat,
                targetTrackId,
              }
            : null
        );
        if (movedEnough) {
          publishCompactHud({
            label: 'Clip Start',
            value: formatHudBarBeat(nextBeat),
            x: e.clientX,
            y: e.clientY,
          });
        }
      } else if (draggingSelection) {
        stepTimelineDragWiggle(e.clientX, e.clientY);
        const deltaX = e.clientX - draggingSelection.startX;
        const deltaY = e.clientY - draggingSelection.startY;
        const movedEnough = draggingSelection.hasMoved || Math.abs(deltaX) > 4 || Math.abs(deltaY) > 4;
        const cursorBeat = getBeatAtClientX(e.clientX);
        const rawTargetBeat = Math.max(0, cursorBeat - draggingSelection.anchorOffsetBeat);
        const freeMode = !isGridSnapEnabled || e.altKey;
        const dragStep = getVisibleColumnSnapStep(gridDivision, pixelsPerBar, freeMode);
        const targetStartBeat = freeMode
          ? Math.max(0, Number(rawTargetBeat.toFixed(4)))
          : snapBeatToGrid(rawTargetBeat, dragStep);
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
      } else if (draggingGridSlices) {
        stepTimelineDragWiggle(e.clientX, e.clientY);
        const deltaX = e.clientX - draggingGridSlices.startX;
        const deltaY = e.clientY - draggingGridSlices.startY;
        const movedEnough =
          draggingGridSlices.hasMoved || Math.abs(deltaX) > 4 || Math.abs(deltaY) > 4;
        const cursorBeat = getBeatAtClientX(e.clientX);
        const rawTargetBeat = Math.max(0, cursorBeat - draggingGridSlices.anchorOffsetBeat);
        const freeMode = !isGridSnapEnabled || e.altKey;
        const dragStep = getVisibleColumnSnapStep(gridDivision, pixelsPerBar, freeMode);
        const targetStartBeat = freeMode
          ? Math.max(0, Number(rawTargetBeat.toFixed(4)))
          : snapBeatToGrid(rawTargetBeat, dragStep);
        const fallbackTrack =
          draggingGridSlices.gridSelection.primaryTrackId ||
          draggingGridSlices.gridSelection.trackIds[0] ||
          visibleArrangementTracks[0]?.id ||
          '';
        const targetTrackId = getDropTargetAtPoint(e.clientX, e.clientY, fallbackTrack);
        const srcVisIdx = visibleArrangementTracks.findIndex((t) => t.id === fallbackTrack);
        const destVisIdx =
          targetTrackId === '__new__'
            ? srcVisIdx
            : visibleArrangementTracks.findIndex((t) => t.id === targetTrackId);
        const deltaTrackIdx =
          srcVisIdx >= 0 && destVisIdx >= 0 ? destVisIdx - srcVisIdx : 0;
        const deltaBeats = targetStartBeat - draggingGridSlices.initialStartBeat;
        const spanDur =
          draggingGridSlices.gridSelection.endBeat - draggingGridSlices.gridSelection.startBeat;
        if (targetStartBeat + spanDur >= (totalBars - 8) * 4) {
          setExtraTimelineBars((prev) => prev + 16);
        }
        setDraggingGridSlices((prev) =>
          prev
            ? {
                ...prev,
                hasMoved: movedEnough,
                targetStartBeat,
                targetTrackId,
                deltaBeats,
                deltaTrackIdx,
              }
            : null
        );
        if (movedEnough) {
          publishCompactHud({
            label: 'Move Selection',
            value: formatHudBarBeat(targetStartBeat),
            x: e.clientX,
            y: e.clientY,
          });
        }
      } else if (selectingRange) {
        const selDeltaX = Math.abs(e.clientX - selectingRange.startX);
        const selDeltaY = Math.abs(e.clientY - selectingRange.startY);
        if (clipHoldTimerRef.current !== null) {
          if (selDeltaX <= 8 && selDeltaY <= 8) {
            return;
          }
          window.clearTimeout(clipHoldTimerRef.current);
          clipHoldTimerRef.current = null;
        }
        const freeMode = !isGridSnapEnabled || e.altKey;
        const colStep = getColumnSelectionSnapStep(gridDivision, pixelsPerBar, freeMode);
        const rawBeat = getBeatAtClientX(e.clientX);
        const spatial = findTrackAtClientY(e.clientY, selectingRange.startRowIdx);
        const exitedVertically =
          spatial.isAbove ||
          spatial.isBelow ||
          spatial.trackIndex !== selectingRange.startRowIdx;
        const horizTolerance = Math.min(0.05, 4 / Math.max(1, pixelsPerBeat));
        const exitedHorizontally =
          rawBeat < selectingRange.clipStart - horizTolerance ||
          rawBeat > selectingRange.clipEnd + horizTolerance;

        if (exitedVertically || exitedHorizontally) {
          const curRowIdx = Math.max(0, Math.min(visibleArrangementTracks.length - 1, spatial.trackIndex));
          const anchorForDrag = selectingRange.rawAnchorBeat ?? selectingRange.anchorBeat;
          const spanRange = computeInclusiveColumnSelectionRange(
            anchorForDrag,
            rawBeat,
            colStep,
            freeMode
          );
          setSelection(null);
          setSelectedClip(null);
          setSelectedClips([]);
          setGridHighlight(null);
          setSelectingRange(null);
          setMarqueeDrag({
            startX: selectingRange.startX,
            startY: selectingRange.startY,
            currentX: e.clientX,
            currentY: e.clientY,
            rawStartBeat: anchorForDrag,
            pointClickBeat: selectingRange.pointClickBeat,
            snapStepBeats: colStep,
            startBeat: spanRange.startBeat,
            currentBeat: spanRange.endBeat,
            startRowIdx: selectingRange.startRowIdx,
            currentRowIdx: curRowIdx,
            hasMoved: true,
            additive: false,
          });
          return;
        }

        const spanRange = computeInclusiveColumnSelectionRange(
          selectingRange.anchorBeat,
          rawBeat,
          colStep,
          freeMode
        );
        const rawStart = Math.max(selectingRange.clipStart, spanRange.startBeat);
        const rawEnd = Math.min(selectingRange.clipEnd, spanRange.endBeat);
        const movedEnough =
          selectingRange.hasMoved || Math.abs(e.clientX - selectingRange.startX) >= 3;

        setSelectingRange((prev) => (prev ? { ...prev, hasMoved: movedEnough } : null));

        if (movedEnough && rawEnd - rawStart >= Math.min(0.05, colStep * 0.25)) {
          setGridHighlight(null);
          setSelectedClips([]);
          setSelectedClip(null);
          setSelection({
            trackId: selectingRange.trackId,
            clipId: selectingRange.clipId,
            clipKind: selectingRange.clipKind,
            startBeat: rawStart,
            endBeat: rawEnd,
          });
        }
      } else if (marqueeDrag) {
        const freeMode = !isGridSnapEnabled || e.altKey;
        const colStep = getColumnSelectionSnapStep(gridDivision, pixelsPerBar, freeMode);
        const rawBeat = getBeatAtClientX(e.clientX);
        const anchorRaw = marqueeDrag.rawStartBeat ?? marqueeDrag.startBeat;
        const spanRange = computeInclusiveColumnSelectionRange(anchorRaw, rawBeat, colStep, freeMode);
        const spatial = findTrackAtClientY(e.clientY, marqueeDrag.currentRowIdx);
        const curRowIdx = Math.max(0, Math.min(visibleArrangementTracks.length - 1, spatial.trackIndex));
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
                startBeat: spanRange.startBeat,
                currentBeat: spanRange.endBeat,
                currentRowIdx: curRowIdx,
                hasMoved: movedEnough,
              }
            : null
        );

        if (movedEnough) {
          setGridHighlight(null);
          setSelection(null);
          if (!marqueeDrag.additive) {
            setSelectedClip(null);
            setSelectedClips([]);
          }
        }
      } else if (resizingClip) {
        const deltaX = e.clientX - resizingClip.startX;
        const freeMode = !isGridSnapEnabled || e.altKey;
        const resStep = getVisibleColumnSnapStep(gridDivision, pixelsPerBar, freeMode);
        const resizeTrack = tracks.find((t) => t.id === resizingClip.trackId);
        const laneClips: Array<{ id: string; startBeat: number; durationBeats: number }> = resizeTrack
          ? resizingClip.clipKind === 'audio'
            ? getTrackAudioClips(resizeTrack)
            : getTrackMidiClips(resizeTrack)
          : [];

        if (resizingClip.edge === 'right') {
          const rawEndBeat = resizingClip.initialStartBeat + resizingClip.initialDurationBeats + deltaX / pixelsPerBeat;
          const snappedEndBeat = freeMode ? Math.max(0, Number(rawEndBeat.toFixed(4))) : snapBeatToGrid(rawEndBeat, resStep);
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
          let computedTrimStart: number | undefined = resizingClip.initialTrimStart;
          let computedTrimEnd: number | undefined = resizingClip.initialTrimEnd;
          let computedSourceDurationBeats: number | undefined = resizingClip.initialSourceDurationBeats;
          if (resizingClip.clipKind === 'audio' && resizingClip.initialDurationBeats > 0) {
            const expandedAudio = expandAudioClipForResize({
              clip: {
                trimStart: resizingClip.initialTrimStart,
                trimEnd: resizingClip.initialTrimEnd,
                sourceDurationBeats: resizingClip.initialSourceDurationBeats,
              },
              edge: 'right',
              initialStartBeat: resizingClip.initialStartBeat,
              initialDurationBeats: resizingClip.initialDurationBeats,
              initialTrimStart: resizingClip.initialTrimStart,
              initialTrimEnd: resizingClip.initialTrimEnd,
              desiredStartBeat: resizingClip.initialStartBeat,
              desiredDurationBeats: nextDur,
            });
            computedTrimStart = expandedAudio.trimStart;
            computedTrimEnd = expandedAudio.trimEnd;
            computedSourceDurationBeats = expandedAudio.sourceDurationBeats;
            onResizeClip?.(
              resizingClip.trackId,
              resizingClip.clipId,
              'audio',
              resizingClip.initialStartBeat,
              nextDur,
              computedTrimStart,
              computedTrimEnd,
              computedSourceDurationBeats,
              {
                edge: 'right',
                initialStartBeat: resizingClip.initialStartBeat,
                initialDurationBeats: resizingClip.initialDurationBeats,
              }
            );
          } else {
            onResizeClip?.(
              resizingClip.trackId,
              resizingClip.clipId,
              resizingClip.clipKind,
              resizingClip.initialStartBeat,
              nextDur,
              undefined,
              undefined,
              undefined,
              {
                edge: 'right',
                initialStartBeat: resizingClip.initialStartBeat,
                initialDurationBeats: resizingClip.initialDurationBeats,
              }
            );
          }
          setResizingClip((prev) =>
            prev
              ? {
                  ...prev,
                  pendingStartBeat: resizingClip.initialStartBeat,
                  pendingDurationBeats: desiredDur,
                  pendingTrimStart: computedTrimStart,
                  pendingTrimEnd: computedTrimEnd,
                  pendingSourceDurationBeats: computedSourceDurationBeats,
                  contactedClipIds: contacted.map((c) => c.id),
                }
              : null
          );
          publishCompactHud({
            label: 'Clip Length',
            value: `${nextDur.toFixed(2)}b`,
            x: e.clientX,
            y: e.clientY,
          });
        } else {
          const maxStart = resizingClip.initialStartBeat + resizingClip.initialDurationBeats - 0.25;
          const rawStartBeat = Math.max(0, resizingClip.initialStartBeat + deltaX / pixelsPerBeat);
          const snappedStartBeat = freeMode
            ? Number(rawStartBeat.toFixed(4))
            : snapBeatToGrid(rawStartBeat, resStep);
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

          let computedTrimStart: number | undefined = resizingClip.initialTrimStart;
          let computedTrimEnd: number | undefined = resizingClip.initialTrimEnd;
          let computedSourceDurationBeats: number | undefined = resizingClip.initialSourceDurationBeats;
          if (resizingClip.clipKind === 'audio' && resizingClip.initialDurationBeats > 0) {
            const expandedAudio = expandAudioClipForResize({
              clip: {
                trimStart: resizingClip.initialTrimStart,
                trimEnd: resizingClip.initialTrimEnd,
                sourceDurationBeats: resizingClip.initialSourceDurationBeats,
              },
              edge: 'left',
              initialStartBeat: resizingClip.initialStartBeat,
              initialDurationBeats: resizingClip.initialDurationBeats,
              initialTrimStart: resizingClip.initialTrimStart,
              initialTrimEnd: resizingClip.initialTrimEnd,
              desiredStartBeat: nextStart,
              desiredDurationBeats: nextDur,
            });
            computedTrimStart = expandedAudio.trimStart;
            computedTrimEnd = expandedAudio.trimEnd;
            computedSourceDurationBeats = expandedAudio.sourceDurationBeats;
            onResizeClip?.(
              resizingClip.trackId,
              resizingClip.clipId,
              'audio',
              nextStart,
              nextDur,
              computedTrimStart,
              computedTrimEnd,
              computedSourceDurationBeats,
              {
                edge: 'left',
                initialStartBeat: resizingClip.initialStartBeat,
                initialDurationBeats: resizingClip.initialDurationBeats,
              }
            );
          } else {
            onResizeClip?.(
              resizingClip.trackId,
              resizingClip.clipId,
              resizingClip.clipKind,
              nextStart,
              nextDur,
              undefined,
              undefined,
              undefined,
              {
                edge: 'left',
                initialStartBeat: resizingClip.initialStartBeat,
                initialDurationBeats: resizingClip.initialDurationBeats,
              }
            );
          }
          setResizingClip((prev) =>
            prev
              ? {
                  ...prev,
                  pendingStartBeat: rawStart,
                  pendingDurationBeats: rawDur,
                  pendingTrimStart: computedTrimStart,
                  pendingTrimEnd: computedTrimEnd,
                  pendingSourceDurationBeats: computedSourceDurationBeats,
                  contactedClipIds: contacted.map((c) => c.id),
                }
              : null
          );
          publishCompactHud({
            label: 'Clip In',
            value: `${formatHudBarBeat(nextStart)} (${nextDur.toFixed(2)}b)`,
            x: e.clientX,
            y: e.clientY,
          });
        }
      }
    };

    const handleMouseUp = () => {
      if (clipHoldTimerRef.current !== null) {
        window.clearTimeout(clipHoldTimerRef.current);
        clipHoldTimerRef.current = null;
      }
      if (trackHoldTimerRef.current !== null) {
        window.clearTimeout(trackHoldTimerRef.current);
        trackHoldTimerRef.current = null;
      }
      if (dragWiggleDecayTimerRef.current !== null) {
        window.clearTimeout(dragWiggleDecayTimerRef.current);
        dragWiggleDecayTimerRef.current = null;
      }
      setDragPointerPos(null);

      if (draggingTrack) {
        if (draggingTrack.hasMoved && draggingTrack.targetIndex !== draggingTrack.sourceIndex) {
          onMoveTrack?.(draggingTrack.trackId, draggingTrack.targetIndex);
        }
        setDraggingTrack(null);
      }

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
            const srcIdx = visibleArrangementTracks.findIndex((t) => t.id === draggingClip.sourceTrackId);
            const destIdx = visibleArrangementTracks.findIndex((t) => t.id === draggingClip.targetTrackId);
            const deltaTrackIdx = srcIdx >= 0 && destIdx >= 0 ? destIdx - srcIdx : 0;
            const moved = onMoveSelectedClips(
              activeTargets,
              deltaBeats,
              deltaTrackIdx,
              visibleArrangementTracks.map((t) => t.id)
            );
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
          const movedSel = onExtractSelection?.(
            draggingSelection.selection,
            draggingSelection.targetTrackId,
            draggingSelection.targetStartBeat,
            draggingSelection.altCopy
          );
          setSelectedClips([]);
          setSelectedClip(null);
          setSelection(movedSel ?? null);
        }
        setDraggingSelection(null);
      }

      if (draggingGridSlices) {
        if (draggingGridSlices.hasMoved && onMoveGridSlices) {
          const uniqueSourceTrackIds = new Set(draggingGridSlices.slices.map((s) => s.trackId));
          const targetOverride =
            draggingGridSlices.targetTrackId === '__new__'
              ? '__new__'
              : uniqueSourceTrackIds.size === 1
              ? draggingGridSlices.targetTrackId
              : undefined;
          const movedRes = onMoveGridSlices({
            gridSelection: draggingGridSlices.gridSelection,
            slices: draggingGridSlices.slices,
            deltaBeats: draggingGridSlices.deltaBeats,
            deltaTrackIdx: draggingGridSlices.deltaTrackIdx,
            visibleTrackIds: visibleArrangementTracks.map((t) => t.id),
            targetTrackIdOverride: targetOverride,
            copyOnly: draggingGridSlices.altCopy,
          });
          if (movedRes) {
            setGridHighlight(movedRes.nextGridSelection);
            setSelectedClips(movedRes.movedClipRefs);
            setSelectedClip(null);
            setSelection(null);
          }
        }
        setDraggingGridSlices(null);
      }

      if (selectingRange) {
        lastInteractionFocusRef.current = 'point';
        if (!selectingRange.hasMoved) {
          setSelection(null);
          setSelectedClips([]);
          setSelectedClip(null);
          if (selectingRange.pointClickBeat !== undefined) {
            const step = selectingRange.snapStepBeats ?? 0.25;
            setGridHighlight({
              trackIds: [selectingRange.trackId],
              primaryTrackId: selectingRange.trackId,
              startBeat: selectingRange.pointClickBeat,
              endBeat: Number((selectingRange.pointClickBeat + step).toFixed(10)),
              isPointClick: true,
            });
          }
        } else {
          setSelectedClips([]);
          setSelectedClip(null);
        }
        setSelectingRange(null);
      }

      if (marqueeDrag) {
        lastInteractionFocusRef.current = 'point';
        const colStep =
          marqueeDrag.snapStepBeats ??
          getColumnSelectionSnapStep(gridDivision, pixelsPerBar, !isGridSnapEnabled);
        const resolved = resolveUnifiedDragSelection({
          tracks: visibleArrangementTracks,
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
        if (
          !marqueeDrag.hasMoved &&
          resolved.gridSelection?.isPointClick &&
          marqueeDrag.pointClickBeat !== undefined
        ) {
          const step = marqueeDrag.snapStepBeats ?? colStep;
          setGridHighlight({
            ...resolved.gridSelection,
            startBeat: marqueeDrag.pointClickBeat,
            endBeat: Number((marqueeDrag.pointClickBeat + step).toFixed(10)),
          });
        } else {
          setGridHighlight(resolved.gridSelection);
        }
        if (resolved.partialSelection && !marqueeDrag.additive) {
          setSelectedClip(null);
          setSelection(resolved.partialSelection);
        } else if (!marqueeDrag.additive) {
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
          resizingClip.pendingTrimEnd,
          resizingClip.pendingSourceDurationBeats
        );
        setResizingClip(null);
      }
      clearCompactHud();
    };

    if (
      draggingTrack ||
      draggingClip ||
      draggingSelection ||
      draggingGridSlices ||
      selectingRange ||
      marqueeDrag ||
      resizingClip
    ) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      if (dragWiggleDecayTimerRef.current !== null) {
        window.clearTimeout(dragWiggleDecayTimerRef.current);
        dragWiggleDecayTimerRef.current = null;
      }
    };
  }, [
    draggingTrack,
    draggingClip,
    draggingSelection,
    draggingGridSlices,
    selectingRange,
    marqueeDrag,
    resizingClip,
    pixelsPerBar,
    pixelsPerBeat,
    gridDivision,
    gridStepBeats,
    isGridSnapEnabled,
    totalBars,
    resolveActiveClipTargets,
    getBeatAtClientX,
    findTrackAtClientY,
    getDropTargetAtPoint,
    onMoveTrack,
    onMoveClip,
    onMoveSelectedClips,
    onMoveGridSlices,
    onExtractSelection,
    onResizeClip,
    onCommitClipResize,
    onScrubTimeline,
    isPlaying,
    tracks,
    visibleArrangementTracks,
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

  // Sync Overview Lens & Visible Viewport (Horizontal + Vertical) with rAF throttling for 60fps smoothness
  const syncViewportNow = useCallback(() => {
    const container = scrollContainerRef.current;
    if (!container) return;
    let scrollLeft = container.scrollLeft;
    const scrollTop = container.scrollTop;
    const controlsW = hideRightTrackControls ? 0 : isTrackControlsMinimized ? 36 : trackControlsWidth;
    const visibleWidth = Math.max(100, container.clientWidth - controlsW);
    const visibleHeight = Math.max(200, container.clientHeight - stickyHeaderHeightPx);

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
    if (
      Math.abs(lastSyncRef.current.scrollTop - scrollTop) >= 32 ||
      (scrollTop === 0 && lastSyncRef.current.scrollTop !== 0)
    ) {
      lastSyncRef.current.scrollTop = scrollTop;
      setScrollTopPx(scrollTop);
    }
    if (Math.abs(lastSyncRef.current.visibleWidth - visibleWidth) >= 2) {
      lastSyncRef.current.visibleWidth = visibleWidth;
      setViewportWidthPx(visibleWidth);
    }
    if (Math.abs(lastSyncRef.current.visibleHeight - visibleHeight) >= 4) {
      lastSyncRef.current.visibleHeight = visibleHeight;
      setViewportHeightPx(visibleHeight);
    }

    if (
      shouldAutoExtendHorizontalBars({
        worldScrollLeftPx: worldScroll,
        viewportWidthPx: visibleWidth,
        worldTotalWidthPx: worldTimelineWidth,
        thresholdPx: Math.max(96, pixelsPerBar * 3),
      }) &&
      autoExtendTimelineWidthRef.current !== worldTimelineWidth
    ) {
      autoExtendTimelineWidthRef.current = worldTimelineWidth;
      setExtraTimelineBars((b) => b + 32);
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
  }, [worldTimelineWidth, windowOriginPx, isTrackControlsMinimized, trackControlsWidth, hideRightTrackControls, pixelsPerBar, stickyHeaderHeightPx]);

  const drawHighZoomGridCanvases = useCallback(() => {
    const scroller = scrollContainerRef.current;
    const gridCanvas = gridCanvasRef.current;
    const rulerCanvas = rulerTicksCanvasRef.current;
    const {
      pixelsPerBar: curPxPerBar,
      windowOriginPx: curOrigin,
      totalBars: curBars,
    } = liveNavRef.current;

    if (!scroller || curPxPerBar <= 256) return;

    const pxPerBeat = Math.max(0.25, curPxPerBar / 4);
    const curStep = computeEffectiveGridStepBeats(gridDivision, curPxPerBar);
    const controlsW = hideRightTrackControls ? 0 : isTrackControlsMinimized ? 36 : trackControlsWidth;
    const visW = Math.max(100, scroller.clientWidth - controlsW);
    const worldScroll = curOrigin + scroller.scrollLeft;
    const visStartBeat = Math.max(0, worldScroll / pxPerBeat - curStep * 2);
    const visEndBeat = Math.min(curBars * 4, (worldScroll + visW) / pxPerBeat + curStep * 2);
    const lines = getVisibleGridLines(visStartBeat, visEndBeat, curStep, pxPerBeat, {
      maxLines: 650,
    });

    const cs = getComputedStyle(scroller);
    const majorColor = cs.getPropertyValue('--daw-grid-major-bar').trim() || 'rgba(132,206,170,0.42)';
    const barColor = cs.getPropertyValue('--daw-grid-bar-line').trim() || 'rgba(164,186,175,0.30)';
    const beatColor = cs.getPropertyValue('--daw-grid-beat-line').trim() || 'rgba(164,186,175,0.16)';
    const subColor = cs.getPropertyValue('--daw-grid-sub-line').trim() || 'rgba(164,186,175,0.08)';
    const isLight = colorMode === 'light';
    const rulerMajorColor = isLight ? 'rgba(18, 42, 32, 0.64)' : 'rgba(220, 240, 230, 0.60)';
    const rulerBarColor = isLight ? 'rgba(18, 42, 32, 0.46)' : 'rgba(210, 232, 222, 0.44)';
    const rulerBeatColor = isLight ? 'rgba(18, 42, 32, 0.34)' : 'rgba(202, 228, 216, 0.34)';
    const rulerSubColor = isLight ? 'rgba(18, 42, 32, 0.22)' : 'rgba(190, 218, 206, 0.22)';
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    const paintCanvas = (canvas: HTMLCanvasElement | null, isRuler: boolean) => {
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const cssW = Math.max(1, Math.round(rect.width || visW));
      const cssH = Math.max(1, Math.round(rect.height || (isRuler ? 24 : 400)));
      const targetW = Math.round(cssW * dpr);
      const targetH = Math.round(cssH * dpr);
      if (canvas.width !== targetW) canvas.width = targetW;
      if (canvas.height !== targetH) canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const x = Math.round(line.beat * pxPerBeat - worldScroll) + 0.0;
        if (x < -2 || x > cssW + 2) continue;
        let topY = 0;
        if (line.kind === 'majorBar') {
          ctx.fillStyle = isRuler ? rulerMajorColor : majorColor;
        } else if (line.kind === 'bar') {
          ctx.fillStyle = isRuler ? rulerBarColor : barColor;
          if (isRuler) topY = 0;
        } else if (line.kind === 'beat') {
          const isMiddleHalfBar = Math.abs((line.beat % 4) - 2) < 0.001;
          ctx.fillStyle = isRuler ? (isMiddleHalfBar ? rulerBarColor : rulerBeatColor) : beatColor;
          if (isRuler) topY = Math.round(cssH * (isMiddleHalfBar ? 0.28 : 0.54));
        } else {
          const isHalfBeatCenter = Math.abs((line.beat % 1) - 0.5) < 0.001;
          ctx.fillStyle = isRuler ? (isHalfBeatCenter ? rulerBeatColor : rulerSubColor) : subColor;
          if (isRuler) topY = Math.round(cssH * (isHalfBeatCenter ? 0.58 : 0.74));
        }
        ctx.fillRect(x, topY, 1, cssH - topY);
      }

      if (isRuler) {
        ctx.fillStyle = rulerBarColor;
        ctx.fillRect(0, cssH - 1, cssW, 1);
      }
    };

    paintCanvas(gridCanvas, false);
    paintCanvas(rulerCanvas, true);
  }, [colorMode, gridDivision, hideRightTrackControls, isTrackControlsMinimized, trackControlsWidth]);

  useLayoutEffect(() => {
    if (pixelsPerBar > 256) {
      drawHighZoomGridCanvases();
    }
  }, [
    pixelsPerBar,
    gridDivision,
    windowOriginPx,
    viewportWidthPx,
    viewportHeightPx,
    colorMode,
    visibleArrangementTracks.length,
    totalBars,
    drawHighZoomGridCanvases,
  ]);

  const updateViewportLens = useCallback(() => {
    if (pixelsPerBar > 256) {
      drawHighZoomGridCanvases();
    }
    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = null;
      syncViewportNow();
    });
  }, [syncViewportNow, pixelsPerBar, drawHighZoomGridCanvases]);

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
        trackControlsWidth: curControlsW,
        hideRightTrackControls: curHideControls,
      } = liveNavRef.current;

      if (pending) {
        const rect = scroller.getBoundingClientRect();
        const controlsW = curHideControls ? 0 : minimized ? 36 : curControlsW;
        const timelineVisW = Math.max(100, rect.width - controlsW);
        const anchorViewportX = Math.max(0, Math.min(timelineVisW, pending.clientX - rect.left));
        const activeScrollLeft =
          pendingScrollLeftRef.current !== null ? pendingScrollLeftRef.current : scroller.scrollLeft;
        const curBeatPx = Math.max(0.25, curZoom / 4);
        const anchorBeat = Math.max(
          0,
          (curOrigin + activeScrollLeft + anchorViewportX) / curBeatPx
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
      const isCtrlZoom = e.ctrlKey || e.metaKey;
      if (e.shiftKey && !isCtrlZoom && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        const unitScale = e.deltaMode === 1 ? 24 : 1;
        container.scrollLeft += e.deltaY * unitScale;
        return;
      }
      if (
        !isCtrlZoom &&
        Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.15 &&
        Math.abs(e.deltaX) > 2
      ) {
        e.preventDefault();
        const unitScale = e.deltaMode === 1 ? 24 : 1;
        container.scrollLeft += e.deltaX * unitScale;
        return;
      }
      // Separate Timeline Zoom from Vertical Scroll: ONLY zoom over ruler/times-bar OR explicit Ctrl/Cmd zoom modifier
      if (!isHoveringTimesBar && !isCtrlZoom) {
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
    if (e.button !== 0) return;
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
        const freeMode = !isGridSnapEnabled || e.altKey;
        const snapStep = getVisibleColumnSnapStep(gridDivision, pixelsPerBar, freeMode);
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
        const rawBeat = getBeatAtClientX(e.clientX);
        const freeMode = !isGridSnapEnabled || e.altKey;
        const colStep = getVisibleColumnSnapStep(gridDivision, pixelsPerBar, freeMode);
        const currentBeatVal = freeMode ? rawBeat : snapBeatToGrid(rawBeat, colStep);
        const anchorBeat = freeMode ? dragStartBeat : snapBeatToGrid(dragStartBeat, colStep);
        const start = Math.min(anchorBeat, currentBeatVal);
        const end = Math.max(anchorBeat, currentBeatVal);

        if (onSetLoopRange && Math.abs(end - start) >= Math.min(0.5, colStep)) {
          onSetLoopRange(start, end);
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
          publishCompactHud({
            label: 'Playhead',
            value: formatHudBarBeat(rulerInteract.clickedBeat),
          });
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
    isGridSnapEnabled,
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

    // 1b. Spectrum Analyzer dragged from Top Bar onto Track / Master
    if (e.dataTransfer.getData('spectrum-analyzer') === '1') {
      onOpenSpectrumAnalyzer?.(targetTrackId === '__new__' ? 'master' : targetTrackId);
      return;
    }

    // 2. Studio Browser JSON payload (Instrument, Sample, or My Library User Sample)
    const jsonStr = e.dataTransfer.getData('application/json');
    if (jsonStr) {
      try {
        const parsed = JSON.parse(jsonStr);
        if (parsed?.dragKind === 'spectrumAnalyzer') {
          onOpenSpectrumAnalyzer?.(targetTrackId === '__new__' ? 'master' : targetTrackId);
          return;
        }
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
              openEqEditor: Boolean(parsed.openEqEditor),
              openCompEditor: Boolean(parsed.openCompEditor),
            },
            targetClip
          );
          return;
        }
        const resolvedModKind = parsed?.modulatorType || parsed?.modulatorKind;
        if (parsed?.dragKind === 'modulator' && resolvedModKind) {
          await onDropAssetOnTrack?.(
            targetTrackId,
            dropBeat,
            {
              kind: 'modulator',
              modulatorType: resolvedModKind,
            },
            targetClip
          );
          return;
        }
        if (parsed?.dragKind === 'masterDynamics') {
          await onDropAssetOnTrack?.(
            'master',
            dropBeat,
            { kind: 'masterDynamics' },
            targetClip
          );
          return;
        }
        const resolvedVstId = parsed?.vstPluginId || parsed?.pluginId || parsed?.vstId;
        if (parsed?.dragKind === 'vst' && resolvedVstId) {
          await onDropAssetOnTrack?.(
            targetTrackId,
            dropBeat,
            {
              kind: 'vst',
              vstPluginId: resolvedVstId,
              vstPluginName: parsed.name,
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
    if (vstId) {
      if (onDropAssetOnTrack) {
        await onDropAssetOnTrack(targetTrackId, dropBeat, { kind: 'vst', vstPluginId: vstId }, targetClip);
      } else if (onDropVstEffect && targetTrackId !== '__new__') {
        onDropVstEffect(targetTrackId, vstId);
      }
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

    const visibleNotes = clipNotes.filter((n) =>
      isBeatSpanVisible(
        n.startBeat,
        n.durationBeats,
        visibleBeatRange.startBeat,
        visibleBeatRange.endBeat
      )
    );
    if (visibleNotes.length === 0) return null;

    const noteH = isDrum
      ? Math.max(4, Math.min(8, Math.floor((laneHeightPx - 16) / Math.max(4, span))))
      : Math.max(3, Math.min(7, Math.floor((laneHeightPx - 14) / Math.max(8, maxP - minP))));

    const tokens = deriveTrackVisualTokens(clip.color || track.color, false, colorMode, {
      solidMatte: Boolean(clip.solidMatte ?? track.solidMatte ?? false),
    });

    return (
      <>
        {visibleNotes.map((n) => {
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
          if (isDrum && !tokens.isSolidMatte) {
            const padIdx = Math.max(0, Math.min(15, n.pitch - 36));
            color = track.drumPads?.[padIdx]?.color || tokens.noteColor;
          }

          const opacity = tokens.isSolidMatte
            ? 0.88 + 0.12 * ((n.velocity ?? 100) / 127)
            : 0.72 + 0.24 * ((n.velocity ?? 100) / 127);

          return (
            <div
              key={n.id}
              className="absolute rounded-[2px] pointer-events-none"
              style={{
                left: `${noteLeft}px`,
                width: `${noteWidth}px`,
                top: `${topPct}%`,
                height: `${noteH}px`,
                backgroundColor: color,
                opacity,
                boxShadow: tokens.isSolidMatte
                  ? `0 0 3px rgba(255, 255, 255, 0.36)`
                  : colorMode === 'light'
                  ? `0 0 3px ${color}44, inset 0 1px 0 rgba(255,255,255,0.22)`
                  : `0 0 5px ${color}88, 0 0 1.5px ${color}cc, inset 0 1px 0 rgba(255,255,255,0.16)`,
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
      {/* 1. ABLETON ARRANGEMENT OVERVIEW BAR + GRID DENSITY */}
      <div
        data-testid="arrangement-overview-bar"
        className="bg-[var(--daw-surface-alt)] flex items-center px-2 shrink-0 relative select-none gap-2 overflow-x-auto no-scrollbar"
        style={{ height: `${overviewHeightPx}px` }}
      >
        <div className="flex items-center gap-1.5 text-[9px] font-mono text-[var(--daw-text-subtle)] shrink-0">
          <MoveHorizontal className="w-3 h-3 text-[var(--daw-accent)]" />
          <span className="hidden lg:inline uppercase font-bold tracking-wider">Overview</span>
        </div>

        {/* Overview Scrubber Canvas with Proportional Track Clip Previews & Ableton Selection Indicator */}
        <div
          ref={overviewRef}
          data-testid="overview-scrubber-canvas"
          onMouseDown={handleOverviewMouseDown}
          className="flex-1 min-w-[100px] bg-[var(--daw-well-bg)] border border-[var(--daw-border)] rounded-xs relative cursor-pointer overflow-hidden"
          style={{ height: `${Math.max(16, overviewHeightPx - 10)}px` }}
          title="Drag lens or click to navigate arrangement • Drag bottom edge of bar to resize"
        >
          {(() => {
            const totalOverviewBeats = Math.max(1, totalBars * 4);
            const previewTracks = tracks.slice(0, overviewHeightPx >= 48 ? 8 : 5);
            const selectedClipKeySet = new Set<string>();
            for (const sc of selectedClips) {
              selectedClipKeySet.add(`${sc.trackId}:${sc.clipKind}:${sc.clipId}`);
            }
            if (selectedClip) {
              selectedClipKeySet.add(
                `${selectedClip.trackId}:${selectedClip.clipKind}:${selectedClip.clipId}`
              );
            }

            let ovSelStart: number | null = null;
            let ovSelEnd: number | null = null;
            let ovIsPoint = false;
            if (marqueeDrag?.hasMoved) {
              ovSelStart = Math.min(marqueeDrag.startBeat, marqueeDrag.currentBeat);
              ovSelEnd = Math.max(marqueeDrag.startBeat, marqueeDrag.currentBeat);
            } else if (selection) {
              ovSelStart = selection.startBeat;
              ovSelEnd = selection.endBeat;
            } else if (gridHighlight && !gridHighlight.isPointClick) {
              ovSelStart = gridHighlight.startBeat;
              ovSelEnd = gridHighlight.endBeat;
              ovIsPoint = false;
            } else if (selectedClips.length > 0 || selectedClip) {
              let minB = Infinity;
              let maxB = -Infinity;
              for (const t of tracks) {
                for (const ac of getTrackAudioClips(t)) {
                  if (selectedClipKeySet.has(`${t.id}:audio:${ac.id}`)) {
                    minB = Math.min(minB, ac.startBeat);
                    maxB = Math.max(maxB, ac.startBeat + Math.max(0.05, ac.durationBeats ?? 4));
                  }
                }
                for (const mc of getTrackMidiClips(t)) {
                  if (selectedClipKeySet.has(`${t.id}:midi:${mc.id}`)) {
                    minB = Math.min(minB, mc.startBeat);
                    maxB = Math.max(maxB, mc.startBeat + Math.max(0.05, mc.durationBeats ?? 4));
                  }
                }
              }
              if (Number.isFinite(minB) && Number.isFinite(maxB) && maxB > minB) {
                ovSelStart = minB;
                ovSelEnd = maxB;
              }
            }

            return (
              <>
                <div className="absolute inset-0 flex flex-col justify-evenly py-0.5 opacity-80 pointer-events-none">
                  {previewTracks.map((t) => {
                    const aClips = getTrackAudioClips(t);
                    const mClips = getTrackMidiClips(t);
                    const clipSpans = [
                      ...aClips.map((c) => ({
                        s: c.startBeat,
                        d: c.durationBeats,
                        selected: selectedClipKeySet.has(`${t.id}:audio:${c.id}`),
                      })),
                      ...mClips.map((c) => ({
                        s: c.startBeat,
                        d: c.durationBeats,
                        selected: selectedClipKeySet.has(`${t.id}:midi:${c.id}`),
                      })),
                    ];
                    const isTrackRowActive = t.id === selectedTrackId || selectedTrackIdSet.has(t.id);
                    return (
                      <div
                        key={t.id}
                        className={`relative h-[2.5px] mx-0.5 rounded-full overflow-hidden ${
                          isTrackRowActive ? 'bg-white/[0.08]' : 'bg-white/[0.03]'
                        }`}
                      >
                        {clipSpans.length > 0 ? (
                          clipSpans.slice(0, 14).map((span, idx) => (
                            <div
                              key={idx}
                              className="absolute top-0 bottom-0 rounded-full"
                              style={{
                                backgroundColor: span.selected ? 'var(--daw-selection)' : t.color,
                                boxShadow: span.selected
                                  ? '0 0 2px var(--daw-selection-glow)'
                                  : undefined,
                                left: `${Math.min(99, (span.s / totalOverviewBeats) * 100)}%`,
                                width: `${Math.max(1.2, Math.min(100, (span.d / totalOverviewBeats) * 100))}%`,
                              }}
                            />
                          ))
                        ) : t.notes.length > 0 ? (
                          <div
                            className="h-full rounded-full"
                            style={{ backgroundColor: t.color, width: '45%' }}
                          />
                        ) : null}
                      </div>
                    );
                  })}
                </div>

                {isLooping && (
                  <div
                    data-testid="overview-looper-rail"
                    className="absolute top-[1.5px] pointer-events-none z-[18]"
                    style={{
                      left: `${(loopStartBeat / totalOverviewBeats) * 100}%`,
                      width: `${Math.max(0.8, ((loopEndBeat - loopStartBeat) / totalOverviewBeats) * 100)}%`,
                    }}
                  >
                    <div
                      className="h-[2px] w-full rounded-full bg-[#f4c86a] opacity-95"
                      style={{ boxShadow: '0 0 8px rgba(244, 200, 106, 0.65), 0 0 2px rgba(244, 200, 106, 0.85)' }}
                    />
                    <div className="h-[4px] w-full bg-gradient-to-b from-[#f4c86a]/24 to-transparent" />
                    <div
                      className="absolute left-0 top-0 w-[1.5px] h-[6px] rounded-b-full bg-[#f4c86a] opacity-95"
                      style={{ boxShadow: '0 0 6px rgba(244, 200, 106, 0.7)' }}
                    />
                    <div
                      className="absolute right-0 top-0 w-[1.5px] h-[6px] rounded-b-full bg-[#f4c86a] opacity-95"
                      style={{ boxShadow: '0 0 6px rgba(244, 200, 106, 0.7)' }}
                    />
                  </div>
                )}

                {ovSelStart !== null && ovSelEnd !== null && (
                  ovIsPoint ? (
                    <div
                      data-testid="overview-selection-indicator"
                      data-point-line="true"
                      className="absolute top-0 bottom-0 w-[2px] bg-[var(--daw-selection)] pointer-events-none z-[12]"
                      style={{
                        left: `${Math.max(0, Math.min(99.5, (ovSelStart / totalOverviewBeats) * 100))}%`,
                        boxShadow: '0 0 2px var(--daw-selection-glow)',
                      }}
                    />
                  ) : (
                    <div
                      data-testid="overview-selection-indicator"
                      data-point-line="false"
                      className="absolute top-0 bottom-0 bg-[color-mix(in_srgb,var(--daw-selection)_30%,transparent)] border-x border-y border-[var(--daw-selection)]/85 rounded-[1px] pointer-events-none z-[12]"
                      style={{
                        left: `${Math.max(0, Math.min(99.2, (ovSelStart / totalOverviewBeats) * 100))}%`,
                        width: `${Math.max(0.8, Math.min(100, ((ovSelEnd - ovSelStart) / totalOverviewBeats) * 100))}%`,
                        boxShadow: 'none',
                      }}
                    />
                  )
                )}

                <div
                  ref={overviewPlayheadRef}
                  className="absolute top-0 bottom-0 w-0.5 bg-[var(--daw-accent)] pointer-events-none z-15"
                  style={{ left: `${(initialBeatSnapshot / totalOverviewBeats) * 100}%` }}
                />
                <div
                  className={`absolute top-0 bottom-0 rounded-xs transition-colors cursor-grab active:cursor-grabbing border-y border-x border-[var(--daw-accent)] z-20 ${
                    isDraggingLens
                      ? 'bg-[var(--daw-accent)]/35 shadow-sm'
                      : 'bg-[var(--daw-accent)]/18 hover:bg-[var(--daw-accent)]/26'
                  }`}
                  style={{
                    left: `${viewportLens.leftNorm * 100}%`,
                    width: `${viewportLens.widthNorm * 100}%`,
                  }}
                />
              </>
            );
          })()}
        </div>

        {/* Compact Auto-Default Grid Control + Collapsible Custom Options */}
        <div
          data-testid="timeline-grid-controls"
          className="flex items-center gap-1 bg-[var(--daw-well-bg)] px-1.5 py-0.5 rounded border border-[var(--daw-border)] text-[8.5px] font-mono shrink-0"
        >
          <span className="text-[var(--daw-text-subtle)] select-none">Grid</span>

          {!isGridOptionsExpanded ? (
            <button
              type="button"
              data-testid="grid-btn-adaptive"
              onClick={() => setIsGridOptionsExpanded(true)}
              className="px-1.5 py-[1px] rounded bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] font-bold transition-colors cursor-pointer whitespace-nowrap"
              title="Auto Grid active by default — click to deselect Auto and open custom grid options"
            >
              {gridDivision === 'adaptive'
                ? `Auto (${getAdaptiveGridLabel(gridStepBeats)})`
                : GRID_DIVISIONS.find((g) => g.id === gridDivision)?.label || gridDivision}
            </button>
          ) : (
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                data-testid="timeline-snap-toggle"
                aria-pressed={isGridSnapEnabled}
                onClick={() => setIsGridSnapEnabled((v) => !v)}
                className={`p-0.5 rounded transition-colors cursor-pointer mr-0.5 flex items-center justify-center ${
                  isGridSnapEnabled
                    ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] font-bold'
                    : 'text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] hover:bg-white/[0.08]'
                }`}
                title={
                  isGridSnapEnabled
                    ? 'Timeline Magnet Snap ON — Click to disable for free placement/selection (or hold Alt temporarily)'
                    : 'Timeline Magnet Snap OFF — Click to enable magnetic snapping to visible gridlines'
                }
              >
                <Magnet className="w-2.5 h-2.5" />
              </button>
              <button
                type="button"
                onClick={() => stepGridDivision(-1)}
                className="px-1 text-[var(--daw-text-muted)] hover:text-[var(--daw-accent)] font-bold cursor-pointer"
                title="Wider Grid (Fewer Lines)"
              >
                -
              </button>
              {GRID_DIVISIONS.map((g) => (
                <button
                  key={g.id}
                  type="button"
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
                type="button"
                onClick={() => stepGridDivision(1)}
                className="px-1 text-[var(--daw-text-muted)] hover:text-[var(--daw-accent)] font-bold cursor-pointer"
                title="Narrower Grid (More Lines)"
              >
                +
              </button>
            </div>
          )}

          <button
            type="button"
            data-testid="timeline-grid-expand-btn"
            aria-expanded={isGridOptionsExpanded}
            onClick={() => setIsGridOptionsExpanded((prev) => !prev)}
            className="p-0.5 rounded text-[var(--daw-text-muted)] hover:text-[var(--daw-accent)] hover:bg-white/[0.06] transition-colors cursor-pointer flex items-center justify-center"
            title={
              isGridOptionsExpanded
                ? 'Minimize custom Grid options'
                : 'Maximize / open custom Grid options'
            }
          >
            {isGridOptionsExpanded ? (
              <ChevronLeft className="w-3 h-3" />
            ) : (
              <ChevronRight className="w-3 h-3" />
            )}
          </button>
        </div>

        {/* Track Grouping Button (only when groupable selection active) */}
        {onGroupSelectedTracks && groupableSelectedCount > 0 && (
          <button
            type="button"
            data-testid="group-tracks-btn"
            onClick={onGroupSelectedTracks}
            className="px-2 py-0.5 rounded border border-[var(--daw-border)] bg-[var(--daw-well-bg)] hover:border-[var(--daw-accent)] hover:text-[var(--daw-accent)] text-[var(--daw-text-muted)] text-[8.5px] font-mono font-bold flex items-center gap-1 shrink-0 transition-colors cursor-pointer whitespace-nowrap"
            title="Group selected track(s) into a shared Bus Track (Ctrl+G / Cmd+G)"
          >
            <Layers className="w-2.5 h-2.5 text-[var(--daw-accent)]" />
            <span>{groupableSelectedCount > 1 ? `Group (${groupableSelectedCount})` : 'Group'}</span>
          </button>
        )}

        {/* Quick Restore Button when Track Controls are docked in the Bottom Hybrid Mixer */}
        {onToggleTrackControlsPlacement && trackControlsPlacement === 'bottom' && (
          <button
            type="button"
            data-testid="toggle-track-controls-placement-btn"
            onClick={onToggleTrackControlsPlacement}
            className="px-2 py-0.5 rounded border bg-[var(--daw-accent)] border-[var(--daw-accent)] text-[var(--daw-accent-ink)] text-[8.5px] font-mono font-bold flex items-center gap-1 shrink-0 transition-colors cursor-pointer whitespace-nowrap"
            title="Hybrid Mixer docked at bottom — Click to move Track Controls back to Timeline Right Bay"
          >
            <Sliders className="w-2.5 h-2.5" />
            <span>Mixer: Bottom ↑</span>
          </button>
        )}

        {/* Bottom Resize Handle for Overview Bar */}
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize Arrangement Overview Bar"
          data-testid="overview-resize-handle"
          onMouseDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            overviewResizeRef.current = { startY: e.clientY, startH: overviewHeightPx };
            setIsResizingOverview(true);
          }}
          className="absolute left-0 right-0 bottom-0 h-1.5 cursor-ns-resize hover:bg-[var(--daw-accent)]/40 transition-colors z-20"
          title="Drag vertically to resize Arrangement Overview Bar"
        />
      </div>

      {/* 2. MAIN TIMELINE SCROLL CONTAINER */}
      <div
        ref={scrollContainerRef}
        data-timeline-cursor-quiet="true"
        onScroll={updateViewportLens}
        onMouseMove={(e) => updateTimelineCrosshairAtPointer(e.clientX, e.clientY, e.altKey, e.target as HTMLElement | null)}
        onMouseLeave={hideTimelineCrosshair}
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
        style={{ scrollPaddingTop: `${stickyHeaderHeightPx}px` }}
      >
        <div
          className="flex flex-col relative min-h-full"
          style={{
            width: `${timelinePixelWidth + (hideRightTrackControls ? 0 : isTrackControlsMinimized ? 36 : trackControlsWidth)}px`,
            minWidth: '100%',
          }}
        >
          {/* HEADER ROW: Marker Lane (only when markers exist or naming is active) + Ruler alongside Sticky Right Controls Header */}
          <div
            data-testid="timeline-ruler-header"
            className="flex bg-transparent sticky top-0 z-40 shrink-0"
            style={{ height: `${stickyHeaderHeightPx}px` }}
          >
            <div
              className="flex flex-col shrink-0 h-full relative z-0 overflow-hidden"
              style={{ width: `${timelinePixelWidth}px` }}
            >
              {showMarkerLane && (
                <TimelineMarkerLane
                  markers={timelineMarkers}
                  visBeatStart={visibleBeatRange.startBeat}
                  visBeatEnd={visibleBeatRange.endBeat}
                  pixelsPerBeat={pixelsPerBeat}
                  windowOriginPx={windowOriginPx}
                  timelinePixelWidth={timelinePixelWidth}
                  bpm={bpm}
                  beatsPerBar={4}
                  isGridSnapEnabled={isGridSnapEnabled}
                  snapStepBeats={Math.max(0.25, getVisibleColumnSnapStep(gridDivision, pixelsPerBar, false))}
                  selectedMarkerId={selectedMarkerId}
                  queuedMarkerId={queuedMarkerId}
                  onSelectMarker={setSelectedMarkerId}
                  onJumpToMarker={handleJumpToMarker}
                  onUpdateMarker={handleUpdateMarker}
                  onDeleteMarker={handleDeleteMarker}
                  onLoopMarkerSection={handleLoopMarkerSection}
                  onAddMarkerAtBeat={(b) => handleAddMarkerAtBeat(b, true)}
                  externalEditingMarkerId={pendingMarkerEdit?.markerId ?? null}
                  isNewPendingMarker={Boolean(pendingMarkerEdit?.isNew)}
                  onFinishExternalEditing={(markerId, committedName) => {
                    if (!committedName && pendingMarkerEdit?.markerId === markerId && pendingMarkerEdit.isNew) {
                      handleDeleteMarker(markerId);
                    }
                    setPendingMarkerEdit(null);
                  }}
                />
              )}
              <div
                data-testid="timeline-ruler"
                data-timeline-surface="true"
                data-timeline-cursor-quiet="true"
                data-pixels-per-bar={pixelsPerBar}
                onMouseDown={handleRulerMouseDown}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  const rect = e.currentTarget.getBoundingClientRect();
                  const rawBeat = Math.max(0, (e.clientX - rect.left + windowOriginPx) / Math.max(1, pixelsPerBeat));
                  const currentPlayhead = audioEngine.getExactContinuousBeat();
                  const nearPlayhead = Math.abs(rawBeat - currentPlayhead) * pixelsPerBeat <= 14;
                  const freeMode = !isGridSnapEnabled || e.altKey;
                  const colStep = getColumnSelectionSnapStep(gridDivision, pixelsPerBar, freeMode);
                  const targetBeat = nearPlayhead
                    ? Number(currentPlayhead.toFixed(3))
                    : freeMode
                    ? Number(rawBeat.toFixed(3))
                    : snapBeatToGrid(rawBeat, colStep);
                  if (!nearPlayhead) {
                    onScrubTimeline(targetBeat);
                  }
                  setTimelineCtxMenu({
                    x: e.clientX,
                    y: e.clientY,
                    kind: 'ruler',
                    trackId: selectedTrackId || '',
                    beat: targetBeat,
                    triggerOrigin: 'ruler',
                  });
                }}
                className={`h-9 relative select-none shrink-0 bg-[var(--daw-surface)] border-b border-[var(--daw-border-strong)] ${
                  rulerInteract?.hasDragged ? 'cursor-grabbing' : 'cursor-pointer'
                }`}
                style={{ width: `${timelinePixelWidth}px` }}
                title="Click to point playhead • Right-click to name marker / play from here • Wheel zooms at cursor"
              >
              <div className="absolute top-0 left-0 right-0 h-3 bg-[var(--daw-surface-alt)] border-b border-[var(--daw-border)]/70 z-10">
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
                    className="absolute top-0 bottom-0 bg-[#f4c86a] border border-[#fae09c] rounded-[2px] z-20 flex items-stretch justify-between cursor-grab active:cursor-grabbing select-none overflow-visible"
                    style={{
                      left: `${loopStartX}px`,
                      width: `${loopWidth}px`,
                      boxShadow: '0 0 10px rgba(244, 200, 106, 0.55), 0 0 3px rgba(244, 200, 106, 0.82)',
                    }}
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
                      className="relative h-full w-2 flex items-center justify-start cursor-ew-resize hover:bg-white/25 shrink-0 z-10 pl-[1px]"
                      title="Drag to resize loop start"
                    >
                      <span className="text-[7px] font-bold text-[#1b1406] font-mono pointer-events-none leading-none">[</span>
                    </div>
                    <div
                      className="flex-1 h-full flex items-center justify-center min-w-0 cursor-grab active:cursor-grabbing"
                    >
                      <span className="text-[7.5px] font-extrabold text-[#1b1406] font-mono uppercase pointer-events-none truncate px-0.5 tracking-wide">
                        LOOP
                      </span>
                    </div>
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
                      className="relative h-full w-2 flex items-center justify-end cursor-ew-resize hover:bg-white/25 shrink-0 z-10 pr-[1px]"
                      title="Drag to resize loop end"
                    >
                      <span className="text-[7px] font-bold text-[#1b1406] font-mono pointer-events-none leading-none">]</span>
                    </div>
                  </div>
                )}
              </div>

              {isLooping && (
                <>
                  {loopStartX >= -2 && loopStartX <= timelinePixelWidth + 2 && (
                    <div
                      data-testid="timeline-loop-ruler-guide-left"
                      className="absolute top-3 bottom-0 w-[1.5px] pointer-events-none z-[18]"
                      style={{
                        left: `${loopStartX}px`,
                        backgroundColor: '#f4c86a',
                        boxShadow: '0 0 8px rgba(244, 200, 106, 0.62), 0 0 2px rgba(244, 200, 106, 0.88)',
                        opacity: 0.92,
                      }}
                    />
                  )}
                  {loopEndX >= -2 && loopEndX <= timelinePixelWidth + 2 && (
                    <div
                      data-testid="timeline-loop-ruler-guide-right"
                      className="absolute top-3 bottom-0 w-[1.5px] pointer-events-none z-[18]"
                      style={{
                        left: `${Math.max(0, loopEndX - 1.5)}px`,
                        backgroundColor: '#f4c86a',
                        boxShadow: '0 0 8px rgba(244, 200, 106, 0.62), 0 0 2px rgba(244, 200, 106, 0.88)',
                        opacity: 0.92,
                      }}
                    />
                  )}
                </>
              )}

              <div
                ref={rulerPlayheadRef}
                className="absolute top-3 bottom-0 w-0 z-30 pointer-events-none will-change-transform"
                style={{
                  left: 0,
                  transform: `translate3d(${playheadX}px, 0, 0)`,
                }}
              >
                <svg
                  viewBox="0 0 11 8"
                  width="11"
                  height="8"
                  className="block overflow-visible"
                  style={{
                    position: 'absolute',
                    top: '-1px',
                    left: '0.75px',
                    transform: 'translateX(-50%)',
                  }}
                >
                  <path d="M1 0 H10 L5.5 7 Z" fill="var(--daw-accent)" />
                </svg>
                <div
                  className="absolute top-[5px] bottom-0 w-[1.5px] bg-[var(--daw-accent)]/65"
                  style={{ left: 0 }}
                />
              </div>

              <div
                className="relative h-full pt-3 overflow-hidden"
                style={{
                  ...(pixelsPerBar > 256 ? undefined : rulerTicksStyle),
                  boxShadow:
                    colorMode === 'light'
                      ? 'inset 0 -1px 0 rgba(18, 42, 32, 0.24)'
                      : 'inset 0 -1px 0 rgba(210, 232, 222, 0.22)',
                }}
              >
                {pixelsPerBar > 256 && (
                  <canvas
                    ref={rulerTicksCanvasRef}
                    className="sticky left-0 top-0 pointer-events-none block"
                    style={{
                      width: `${viewportWidthPx}px`,
                      height: '24px',
                      position: 'sticky',
                      left: 0,
                      marginBottom: '-24px',
                    }}
                  />
                )}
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
                      className="absolute top-3 bottom-0 flex flex-col justify-between py-[1px] pl-1.5 font-mono tabular-nums text-[var(--daw-text-subtle)] pointer-events-none"
                      style={{ left: `${barIdx * pixelsPerBar - windowOriginPx}px`, width: `${pixelsPerBar}px` }}
                    >
                      {(rulerMode === 'both' || rulerMode === 'bars') && (
                        <span
                          className={
                            isMajor
                              ? 'font-bold text-[var(--daw-text)] text-[9.5px] leading-none pt-[1px]'
                              : 'font-medium text-[var(--daw-text)]/72 text-[8.5px] leading-none pt-[1px]'
                          }
                        >
                          {barNum}
                        </span>
                      )}
                      {(rulerMode === 'both' || rulerMode === 'seconds') && (
                        <span
                          className={`text-[7.5px] leading-none font-semibold pb-[2px] ${
                            isMajor ? 'text-[var(--daw-accent)]' : 'text-[var(--daw-accent)]/78'
                          }`}
                        >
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
                        className="absolute top-3 bottom-0 border-l pl-1 flex flex-col justify-between py-[1px] font-mono tabular-nums pointer-events-none"
                        style={{
                          left: `${leftPx}px`,
                          borderColor:
                            colorMode === 'light'
                              ? 'rgba(18, 42, 32, 0.30)'
                              : 'rgba(202, 228, 216, 0.30)',
                        }}
                      >
                        {(rulerMode === 'both' || rulerMode === 'bars') && (
                          <span className="text-[7.5px] leading-none text-[var(--daw-text)]/70 pt-[1px]">
                            {barIdx}.{beatInBar.toFixed(2)}
                          </span>
                        )}
                        {(rulerMode === 'both' || rulerMode === 'seconds') && (
                          <span className="text-[7px] text-[var(--daw-accent)]/85 font-semibold leading-none pb-[2px]">
                            {tick.label}
                          </span>
                        )}
                      </div>
                    );
                  });
                })()}
              </div>
            </div>
            </div>

            {!hideRightTrackControls && (() => {
              const firstVisTrack = visibleArrangementTracks[0];
              const firstVisTokens = firstVisTrack
                ? deriveTrackVisualTokens(firstVisTrack.color, false, colorMode)
                : null;
              const headerBleedColor = firstVisTokens ? firstVisTokens.railColor : 'var(--daw-accent)';
              const headerIsMatte =
                masterSolidMatte ||
                (visibleArrangementTracks.length > 0 && visibleArrangementTracks.every((t) => Boolean(t.solidMatte)));
              const headerMatteBg = headerIsMatte
                ? deriveTrackVisualTokens(
                    firstVisTrack?.color || '#284a40',
                    false,
                    colorMode,
                    { solidMatte: true }
                  ).clipBodySolidBg
                : undefined;
              const isBrightHeaderMatte =
                headerIsMatte && headerMatteBg ? getRelativeLuminance(headerMatteBg) > 0.42 : false;
              const headerAuraStyle = {
                '--tc-prev-color': 'transparent',
                '--tc-self-color': headerIsMatte ? headerMatteBg : headerBleedColor,
                '--tc-next-color': headerBleedColor,
                ...(headerIsMatte
                  ? {
                      '--tc-matte-bg': headerMatteBg,
                      '--tc-matte-ink': isBrightHeaderMatte ? '#0f1713' : '#ffffff',
                      '--tc-matte-muted': isBrightHeaderMatte ? 'rgba(15, 23, 19, 0.72)' : 'rgba(255, 255, 255, 0.80)',
                      '--tc-matte-chip-bg': isBrightHeaderMatte ? 'rgba(10, 18, 14, 0.14)' : 'rgba(0, 0, 0, 0.24)',
                      '--tc-matte-chip-border': isBrightHeaderMatte ? 'rgba(10, 18, 14, 0.24)' : 'rgba(255, 255, 255, 0.20)',
                    }
                  : {}),
              } as React.CSSProperties;

              return isTrackControlsMinimized ? (
                <div
                  data-testid={autoHideTrackControls ? 'track-controls-autohide-wake' : 'track-controls-header'}
                  data-track-controls="true"
                  data-solid-matte={headerIsMatte ? 'true' : 'false'}
                  data-timeline-cursor-allow="true"
                  onMouseEnter={() => {
                    clearTrackControlsAutoHide();
                    if (autoHideTrackControls) setIsTrackControlsMinimized(false);
                  }}
                  className="sticky right-0 self-end h-[30px] w-9 rounded-t-[12px] border-l border-t border-[var(--daw-border)] overflow-hidden tc-header-glass shrink-0 z-[55] flex items-center justify-center"
                  style={headerAuraStyle}
                >
                  <div className="tc-spine-glow rounded-t-full" aria-hidden="true" />
                  <button
                    onClick={() => setIsTrackControlsMinimized(false)}
                    className="relative z-10 w-full h-full flex items-center justify-center text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] cursor-pointer rounded-t-[12px]"
                    title={autoHideTrackControls ? 'Hover edge or click to open Track Controls' : 'Expand Track Controls'}
                    aria-label="Expand Track Controls"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <div
                  data-testid="track-controls-header"
                  data-track-controls="true"
                  data-solid-matte={headerIsMatte ? 'true' : 'false'}
                  data-timeline-cursor-allow="true"
                  onMouseEnter={clearTrackControlsAutoHide}
                  onMouseLeave={scheduleTrackControlsAutoHide}
                  className="sticky right-0 self-end h-[30px] rounded-t-[12px] border-l border-t border-[var(--daw-border)] overflow-hidden px-2.5 flex items-center justify-between gap-1 text-[10px] font-bold uppercase text-[var(--daw-text-muted)] tc-header-glass shrink-0 z-[55]"
                  style={{ width: `${trackControlsWidth}px`, ...headerAuraStyle }}
                >
                  <div className="tc-spine-glow rounded-t-full" aria-hidden="true" />
                  <div
                    role="separator"
                    aria-orientation="vertical"
                    aria-label="Resize Track Controls width"
                    data-testid="track-controls-resize-handle"
                    onMouseDown={startTrackControlsResize}
                    className="absolute left-0 top-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-[#57d99f]/45 z-50 transition-colors"
                    title="Drag side border to resize Track Controls width"
                  />
                  <div className="relative z-10 flex items-center gap-1 min-w-0 shrink-0">
                    <button
                      onClick={() => setIsTrackControlsMinimized(true)}
                      className="w-[18px] h-[18px] rounded-full flex items-center justify-center text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] tc-console-capsule cursor-pointer shrink-0 transition-colors"
                      title="Minimize Track Controls"
                      aria-label="Minimize Track Controls"
                    >
                      <ChevronRight className="w-3 h-3" />
                    </button>
                    <span className="tracking-[0.04em] text-[9px] font-semibold text-[var(--daw-text)] whitespace-nowrap shrink-0 leading-none normal-case">
                      Track Controls
                    </span>
                  </div>
                  <div className="relative z-10 flex items-center gap-1 shrink-0 pr-1">
                    {onToggleTrackControlsPlacement && (
                      <button
                        type="button"
                        data-testid="toggle-track-controls-placement-btn"
                        onClick={onToggleTrackControlsPlacement}
                        className="px-1.5 h-[18px] rounded-full bg-[var(--daw-accent-soft)] hover:bg-[var(--daw-accent)] text-[var(--daw-accent)] hover:text-[var(--daw-accent-ink)] border border-[var(--daw-accent-ring)] text-[8px] font-mono font-bold flex items-center gap-0.5 transition-colors cursor-pointer whitespace-nowrap normal-case shrink-0"
                        title="Push Track Controls down into the Hybrid Ableton + FL Mixer"
                      >
                        <Sliders className="w-2.5 h-2.5 shrink-0" />
                        <span>{trackControlsWidth >= 245 ? 'Mix ↓' : '↓'}</span>
                      </button>
                    )}
                    <div
                      className="flex items-center gap-0.5 p-[2px] h-[18px] rounded-full tc-console-capsule font-mono text-[8px]"
                      title="Track Height Presets (Small / Medium / Large)"
                    >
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
                          className={`px-1 leading-none h-[14px] rounded-full flex items-center justify-center uppercase font-bold cursor-pointer transition-colors ${
                            globalTrackHeight === z.h
                              ? 'bg-[var(--daw-accent-soft)] text-[var(--daw-accent)]'
                              : 'text-[#8e9e95] hover:text-white hover:bg-white/[0.07]'
                          }`}
                        >
                          {z.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>

          {/* PLAYHEAD LINE */}
          <div
            ref={timelinePlayheadRef}
            data-testid="timeline-playhead"
            data-beat={initialBeatSnapshot}
            className="absolute bottom-0 w-[1.5px] bg-[var(--daw-accent)]/90 z-[25] pointer-events-none will-change-transform"
            style={{
              top: `${stickyHeaderHeightPx}px`,
              left: 0,
              transform: `translate3d(${playheadX}px, 0, 0)`,
            }}
          />

          {/* GPU-Composited Timeline Magnet Crosshair (Zoom-Locked to Visible Gridlines) */}
          <div
            ref={timelineCrosshairBandRef}
            data-testid="timeline-crosshair-band"
            className="absolute left-0 pointer-events-none z-12 bg-[var(--daw-accent)]/[0.025] border-y border-[var(--daw-accent)]/15 will-change-transform"
            style={{ top: `${stickyHeaderHeightPx}px`, width: `${timelinePixelWidth}px`, opacity: 0, transition: 'opacity 90ms ease' }}
          />
          <div
            ref={timelineCrosshairVRef}
            data-testid="timeline-crosshair-guide"
            className="absolute bottom-0 left-0 w-px bg-[var(--daw-accent)]/45 pointer-events-none z-[24] will-change-transform"
            style={{ top: `${stickyHeaderHeightPx}px`, opacity: 0, transition: 'opacity 90ms ease' }}
          />

          {/* DYNAMIC ABLETON VERTICAL GRID LINES (GPU CSS repeating-gradient at low/mid zoom; exact subpixel-locked Canvas at high zoom) */}
          <div
            ref={timelineCanvasRef}
            data-testid="timeline-grid-overlay"
            data-subdivs-per-bar={subdivsPerBar}
            data-grid-step-beats={gridStepBeats}
            className="absolute left-0 bottom-0 pointer-events-none z-[15] overflow-hidden"
            style={{
              top: `${stickyHeaderHeightPx}px`,
              width: `${timelinePixelWidth}px`,
              ...(pixelsPerBar > 256 ? {} : timelineGridStyle),
            }}
          >
            {pixelsPerBar > 256 && (
              <canvas
                ref={gridCanvasRef}
                data-testid="timeline-highzoom-grid-canvas"
                className="sticky left-0 top-0 pointer-events-none block h-full"
                style={{ width: `${viewportWidthPx}px`, height: '100%' }}
              />
            )}
          </div>

          {/* OPTIONAL VERTICAL MARKER / CHECKPOINT GUIDE LINES */}
          {markerGuidesVisible && (
            <TimelineMarkerGuideLines
              markers={timelineMarkers}
              visBeatStart={visibleBeatRange.startBeat}
              visBeatEnd={visibleBeatRange.endBeat}
              pixelsPerBeat={pixelsPerBeat}
              windowOriginPx={windowOriginPx}
              timelinePixelWidth={timelinePixelWidth}
              topOffsetPx={stickyHeaderHeightPx}
            />
          )}

          {/* Subtle glowing vertical lines at both ends of the active loop brace */}
          {isLooping && (
            <>
              {loopStartX >= -2 && loopStartX <= timelinePixelWidth + 2 && (
                <div
                  data-testid="timeline-loop-guide-left"
                  className="absolute bottom-0 w-[1.5px] pointer-events-none z-[23]"
                  style={{
                    top: `${stickyHeaderHeightPx}px`,
                    left: `${loopStartX}px`,
                    backgroundColor: '#f4c86a',
                    boxShadow: '0 0 9px rgba(244, 200, 106, 0.58), 0 0 2px rgba(244, 200, 106, 0.78)',
                    opacity: 0.76,
                  }}
                />
              )}
              {loopEndX >= -2 && loopEndX <= timelinePixelWidth + 2 && (
                <div
                  data-testid="timeline-loop-guide-right"
                  className="absolute bottom-0 w-[1.5px] pointer-events-none z-[23]"
                  style={{
                    top: `${stickyHeaderHeightPx}px`,
                    left: `${Math.max(0, loopEndX - 1.5)}px`,
                    backgroundColor: '#f4c86a',
                    boxShadow: '0 0 9px rgba(244, 200, 106, 0.58), 0 0 2px rgba(244, 200, 106, 0.78)',
                    opacity: 0.76,
                  }}
                />
              )}
            </>
          )}

          {/* EMPTY PROJECT DROP ZONE */}
          {tracks.length === 0 && (
            <div
              data-testid="empty-timeline-canvas"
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
              className={`flex-1 min-h-[190px] flex items-center text-center text-[var(--daw-text-subtle)] border-b transition-colors shrink-0 ${
                dragOverTarget === '__new__'
                  ? 'bg-[var(--daw-accent-soft)] border-[var(--daw-accent)]'
                  : 'bg-transparent border-[var(--daw-border)]'
              }`}
              style={{ width: `${timelinePixelWidth}px` }}
            >
              <div className="sticky left-0 w-[min(100%,calc(100vw-300px))] p-6 flex flex-col items-center justify-center gap-3">
                <div className="w-11 h-11 rounded-full bg-[var(--daw-surface)] border border-[var(--daw-border-strong)] flex items-center justify-center text-[var(--daw-accent)]">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-[var(--daw-text)]">Empty Studio Canvas</h3>
                  <p className="text-xs text-[var(--daw-text-muted)] max-w-md leading-relaxed">
                    Drop any sample, MP3 audio file, or instrument anywhere here — or add your first track below.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  {onAddMidiTrack && (
                    <button
                      type="button"
                      data-testid="empty-add-midi-btn"
                      onClick={onAddMidiTrack}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] text-xs font-semibold hover:brightness-110 transition-all cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add MIDI Track</span>
                    </button>
                  )}
                  {onAddAudioTrack && (
                    <button
                      type="button"
                      data-testid="empty-add-audio-btn"
                      onClick={onAddAudioTrack}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[var(--daw-border-strong)] bg-[var(--daw-control-bg)] hover:bg-[var(--daw-control-hover-bg)] text-[var(--daw-text)] text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5 text-[var(--daw-accent)]" />
                      <span>Add Audio Track</span>
                    </button>
                  )}
                  {onOpenTutorial && (
                    <button
                      type="button"
                      data-testid="empty-open-tutorial-btn"
                      onClick={onOpenTutorial}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[var(--daw-border)] bg-[var(--daw-control-bg)] hover:bg-[var(--daw-control-hover-bg)] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <BookOpen className="w-3.5 h-3.5 text-[var(--daw-accent)]" />
                      <span>Studio Guide</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* UNIFIED CONTINUOUS TRACING SELECTION OVERLAY (Live Drag Marquee OR Committed Multi-Track Sweep) */}
          {marqueeDrag?.hasMoved && visibleArrangementTracks.length > 0 && (() => {
            const minRow = Math.max(
              0,
              Math.min(visibleArrangementTracks.length - 1, Math.min(marqueeDrag.startRowIdx, marqueeDrag.currentRowIdx))
            );
            const maxRow = Math.max(
              minRow,
              Math.min(visibleArrangementTracks.length - 1, Math.max(marqueeDrag.startRowIdx, marqueeDrag.currentRowIdx))
            );
            const topPx = stickyHeaderHeightPx + (visibleTrackRange.offsets[minRow] ?? 0);
            const bottomPx =
              stickyHeaderHeightPx +
              (visibleTrackRange.offsets[maxRow] ?? 0) +
              (trackHeights[maxRow] ?? globalTrackHeight);
            const leftPx =
              Math.min(marqueeDrag.startBeat, marqueeDrag.currentBeat) * pixelsPerBeat - windowOriginPx;
            const widthPx = Math.max(
              4,
              Math.abs(marqueeDrag.currentBeat - marqueeDrag.startBeat) * pixelsPerBeat
            );
            return (
              <div
                data-testid="timeline-marquee-box"
                className="absolute z-35 pointer-events-none rounded-[3px] bg-[var(--daw-selection-soft)] daw-selection-glow"
                style={{
                  top: `${topPx}px`,
                  height: `${Math.max(12, bottomPx - topPx)}px`,
                  left: `${leftPx}px`,
                  width: `${widthPx}px`,
                }}
              >
                <AnimatedSelectionTrace
                  variant="marquee"
                  radiusPx={3}
                  color="var(--daw-selection)"
                />
              </div>
            );
          })()}

          {gridHighlight && !gridHighlight.isPointClick && !marqueeDrag?.hasMoved && visibleArrangementTracks.length > 0 && (() => {
            const spannedIndices = gridHighlight.trackIds
              .map((tid) => visibleArrangementTracks.findIndex((t) => t.id === tid))
              .filter((idx) => idx >= 0);
            if (spannedIndices.length === 0) return null;
            const minRow = Math.min(...spannedIndices);
            const maxRow = Math.max(...spannedIndices);
            const topPx = stickyHeaderHeightPx + (visibleTrackRange.offsets[minRow] ?? 0);
            const bottomPx =
              stickyHeaderHeightPx +
              (visibleTrackRange.offsets[maxRow] ?? 0) +
              (trackHeights[maxRow] ?? globalTrackHeight);
            const leftPx = gridHighlight.startBeat * pixelsPerBeat - windowOriginPx;
            const widthPx = Math.max(
              4,
              (gridHighlight.endBeat - gridHighlight.startBeat) * pixelsPerBeat
            );
            const canDragSlices = activeGridSlices.length > 0 && Boolean(onMoveGridSlices);
            return (
              <div
                data-testid="timeline-grid-selection-box"
                onMouseDown={
                  canDragSlices
                    ? (e) => {
                        if (e.button !== 0 || !gridHighlight) return;
                        e.stopPropagation();
                        const rawBeat = getBeatAtClientX(e.clientX);
                        const primaryTid =
                          gridHighlight.primaryTrackId ||
                          gridHighlight.trackIds[0] ||
                          visibleArrangementTracks[minRow]?.id ||
                          '';
                        lastInteractionFocusRef.current = 'point';
                        setDraggingGridSlices({
                          gridSelection: gridHighlight,
                          slices: activeGridSlices,
                          anchorOffsetBeat: Math.max(0, rawBeat - gridHighlight.startBeat),
                          targetTrackId: primaryTid,
                          targetStartBeat: gridHighlight.startBeat,
                          initialStartBeat: gridHighlight.startBeat,
                          deltaBeats: 0,
                          deltaTrackIdx: 0,
                          startX: e.clientX,
                          startY: e.clientY,
                          hasMoved: false,
                          altCopy: e.altKey,
                        });
                      }
                    : undefined
                }
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (!gridHighlight) return;
                  lastInteractionFocusRef.current = 'point';
                  const freeMode = !isGridSnapEnabled || e.altKey;
                  const colStep = getColumnSelectionSnapStep(gridDivision, pixelsPerBar, freeMode);
                  const rawBeat = getBeatAtClientX(e.clientX);
                  const snapped = freeMode
                    ? Math.max(0, Number(rawBeat.toFixed(10)))
                    : snapBeatToGrid(rawBeat, colStep);
                  const spatial = findTrackAtClientY(e.clientY, minRow);
                  const targetTrack =
                    visibleArrangementTracks[spatial.trackIndex] ||
                    visibleArrangementTracks[minRow];
                  if (!targetTrack) return;
                  setTimelineCtxMenu({
                    x: e.clientX,
                    y: e.clientY,
                    kind: 'lane',
                    trackId: targetTrack.id,
                    beat: snapped,
                    triggerOrigin: 'lane',
                  });
                }}
                className={`absolute z-[35] rounded-[3px] bg-[var(--daw-selection-soft)] daw-selection-glow ${
                  canDragSlices
                    ? `pointer-events-auto cursor-grab active:cursor-grabbing ${
                        draggingGridSlices?.hasMoved ? 'opacity-40' : 'opacity-100'
                      }`
                    : 'pointer-events-none'
                }`}
                style={{
                  top: `${topPx}px`,
                  height: `${Math.max(12, bottomPx - topPx)}px`,
                  left: `${leftPx}px`,
                  width: `${widthPx}px`,
                }}
                title={canDragSlices ? 'Drag selection anywhere or press Arrow keys to nudge' : undefined}
              >
                <AnimatedSelectionTrace
                  variant="marquee"
                  radiusPx={3}
                  color="var(--daw-selection)"
                />
              </div>
            );
          })()}

          {/* TRACK ROWS (Viewport-virtualized for multi-track smoothness) */}
          {visibleTrackRange.topSpacerPx > 0 && (
            <div
              aria-hidden="true"
              className="shrink-0 pointer-events-none"
              style={{ height: `${visibleTrackRange.topSpacerPx}px` }}
            />
          )}
          {visibleTrackIndices.map((trackIdx) => {
            const track = visibleArrangementTracks[trackIdx];
            if (!track) return null;
            const fullTrackIdx = tracks.findIndex((t) => t.id === track.id);
            const isSelected = !isMasterSelected && (track.id === selectedTrackId || selectedTrackIdSet.has(track.id));
            const isTrackGroup = isGroupTrack(track);
            const parentGroupTrack = track.groupId
              ? tracks.find((t) => t.id === track.groupId && isGroupTrack(t))
              : undefined;
            const isGroupedChild = Boolean(parentGroupTrack);
            const trackH = isReturnTrack(track)
              ? Math.max(58, track.trackHeight || 58)
              : track.trackHeight || globalTrackHeight;
            const visibleAutoLanes = automationVisible
              ? track.automationLanes || []
              : [];
            const autoLanesHeight = visibleAutoLanes.reduce(
              (acc, l) => acc + (l.expanded ? 112 : 70) + 2,
              0
            );
            const rowTotalH = trackH + autoLanesHeight;
            const isCompact = trackH < 82;
            const audioClips: AudioClipData[] = getTrackAudioClips(track);
            const midiClips: MidiClipData[] = getTrackMidiClips(track);
            const clipsOverlapBeats = (aStart: number, aDur: number, bStart: number, bDur: number) =>
              aStart < bStart + bDur - 0.001 && aStart + aDur > bStart + 0.001;
            const isExternalDropHover = dragOverTarget === track.id;
            const isInternalDragTarget =
              (draggingClip?.hasMoved && draggingClip.targetTrackId === track.id) ||
              (draggingSelection?.hasMoved && draggingSelection.targetTrackId === track.id);

            const trackRowTokens = deriveTrackVisualTokens(
              track.color,
              isSelected,
              colorMode,
              { solidMatte: Boolean(track.solidMatte) }
            );
            const isTrackSolidMatte = Boolean(track.solidMatte);
            const isDraggedTrackSource = draggingTrack?.hasMoved && draggingTrack.trackId === track.id;
            const isDraggedTrackTargetAbove =
              draggingTrack?.hasMoved &&
              draggingTrack.targetIndex === fullTrackIdx &&
              draggingTrack.targetIndex < draggingTrack.sourceIndex;
            const isDraggedTrackTargetBelow =
              draggingTrack?.hasMoved &&
              draggingTrack.targetIndex === fullTrackIdx &&
              draggingTrack.targetIndex > draggingTrack.sourceIndex;

            return (
              <div
                key={track.id}
                data-track-row-id={track.id}
                data-is-group={isTrackGroup ? 'true' : 'false'}
                data-group-id={track.groupId || undefined}
                data-solid-matte={isTrackSolidMatte ? 'true' : 'false'}
                data-selected={isSelected ? 'true' : 'false'}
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
                className={`flex items-stretch transition-colors cursor-pointer relative select-none m-0 ${
                  isDraggedTrackSource ? 'opacity-50' : ''
                } ${
                  isExternalDropHover || isInternalDragTarget
                    ? 'bg-[var(--daw-accent-soft)] ring-1 ring-inset ring-[var(--daw-accent)]'
                    : isSelected
                    ? 'bg-[color-mix(in_srgb,var(--daw-selection)_2.5%,transparent)]'
                    : 'bg-transparent'
                }`}
                style={{
                  height: `${Math.round(rowTotalH)}px`,
                  boxShadow: isDraggedTrackTargetAbove
                    ? 'inset 0 2px 0 var(--daw-accent)'
                    : isDraggedTrackTargetBelow
                    ? 'inset 0 -2px 0 var(--daw-accent)'
                    : isExternalDropHover || isInternalDragTarget
                    ? 'inset 0 -1px 0 var(--daw-accent)'
                    : isSelected
                    ? 'inset 2px 0 0 color-mix(in srgb, var(--daw-selection) 40%, transparent)'
                    : undefined,
                }}
              >
                {/* Track Timeline Lane + Optional Inline Automation Lanes */}
                <div
                  className={`flex flex-col shrink-0 ${
                    !isSelected && trackIdx % 2 === 1
                      ? 'bg-[color-mix(in_srgb,var(--daw-surface-alt)_14%,transparent)]'
                      : ''
                  }`}
                  style={{
                    width: `${timelinePixelWidth}px`,
                    boxShadow: 'inset 0 -1px 0 var(--daw-border)',
                  }}
                >
                <div
                  data-timeline-surface="true"
                  data-timeline-lane={track.id}
                  data-timeline-cursor-quiet="true"
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    lastInteractionFocusRef.current = 'point';
                    const freeMode = !isGridSnapEnabled || e.altKey;
                    const colStep = getColumnSelectionSnapStep(gridDivision, pixelsPerBar, freeMode);
                    const rawBeat = getBeatAtClientX(e.clientX);
                    const snapped = freeMode
                      ? Math.max(0, Number(rawBeat.toFixed(10)))
                      : snapBeatToGrid(rawBeat, colStep);
                    const isInsideGridRange = Boolean(
                      gridHighlight &&
                        !gridHighlight.isPointClick &&
                        gridHighlight.trackIds.includes(track.id) &&
                        rawBeat >= Math.min(gridHighlight.startBeat, gridHighlight.endBeat) - 0.05 &&
                        rawBeat <= Math.max(gridHighlight.startBeat, gridHighlight.endBeat) + 0.05
                    );
                    if (!selection && !isInsideGridRange) {
                      setSelectedClips([]);
                      setSelectedClip(null);
                      setGridHighlight({
                        trackIds: [track.id],
                        primaryTrackId: track.id,
                        startBeat: snapped,
                        endBeat: Number((snapped + colStep).toFixed(10)),
                        isPointClick: true,
                      });
                    }
                    setTimelineCtxMenu({
                      x: e.clientX,
                      y: e.clientY,
                      kind: 'lane',
                      trackId: track.id,
                      beat: snapped,
                      triggerOrigin: 'lane',
                    });
                  }}
                  onMouseDown={(e) => {
                    if (e.button !== 0) return;
                    lastInteractionFocusRef.current = 'point';
                    const freeMode = !isGridSnapEnabled || e.altKey;
                    const colStep = getColumnSelectionSnapStep(gridDivision, pixelsPerBar, freeMode);
                    const rawBeat = getBeatAtClientX(e.clientX);
                    const snappedEdgeBeat = freeMode
                      ? Math.max(0, Number(rawBeat.toFixed(10)))
                      : snapBeatToGrid(rawBeat, colStep);
                    const initialSpan = computeInclusiveColumnSelectionRange(
                      rawBeat,
                      rawBeat,
                      colStep,
                      freeMode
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
                      rawStartBeat: rawBeat,
                      pointClickBeat: snappedEdgeBeat,
                      snapStepBeats: colStep,
                      startBeat: initialSpan.startBeat,
                      currentBeat: initialSpan.endBeat,
                      startRowIdx: trackIdx,
                      currentRowIdx: trackIdx,
                      hasMoved: false,
                      additive,
                    });
                  }}
                  className="relative shrink-0 overflow-hidden"
                  style={{ width: `${timelinePixelWidth}px`, height: `${trackH}px` }}
                >
                  {false && isTrackSolidMatte && (
                    <div
                      data-testid={`track-matte-grid-${track.id}`}
                      className="absolute inset-0 pointer-events-none z-[1]"
                      style={
                        pixelsPerBar > 256
                          ? undefined
                          : buildTimelineGridBackground({
                              pixelsPerBar,
                              gridStepBeats,
                              majorBarColor: trackRowTokens.clipGridColorMajor,
                              barColor: trackRowTokens.clipGridColorBar,
                              beatColor: trackRowTokens.clipGridColorBeat,
                              subColor: trackRowTokens.clipGridColorSub,
                              phaseOffsetPx: windowOriginPx,
                            })
                      }
                    >
                      {pixelsPerBar > 256 &&
                        getVisibleGridLines(
                          visibleBeatRange.startBeat,
                          visibleBeatRange.endBeat,
                          gridStepBeats,
                          pixelsPerBeat,
                          { maxLines: 450 }
                        ).map((line) => (
                          <div
                            key={line.beat}
                            className="absolute top-0 bottom-0 w-px pointer-events-none"
                            style={{
                              left: `${line.beat * pixelsPerBeat - windowOriginPx}px`,
                              backgroundColor:
                                line.kind === 'majorBar'
                                  ? trackRowTokens.clipGridColorMajor
                                  : line.kind === 'bar'
                                  ? trackRowTokens.clipGridColorBar
                                  : line.kind === 'beat'
                                  ? trackRowTokens.clipGridColorBeat
                                  : trackRowTokens.clipGridColorSub,
                            }}
                          />
                        ))}
                    </div>
                  )}
                  {isReturnTrack(track) && (
                    <div className="sticky left-4 top-1/2 -translate-y-1/2 z-[6] inline-flex w-max pointer-events-none items-center gap-2 px-2.5 py-0.5 rounded bg-amber-500/[0.06] border border-amber-400/20 text-[9px] font-mono text-amber-200/75 ml-4 mt-4">
                      <span className="font-bold text-amber-300">AUX RETURN {track.returnSlot || 'A'}</span>
                      <span>·</span>
                      <span>
                        {track.masterFxChain && track.masterFxChain.length > 0
                          ? track.masterFxChain
                              .map((f) =>
                                f.kind === 'effect'
                                  ? getMasterFxCatalogItem(f.effectId)?.name || f.effectId
                                  : f.name
                              )
                              .join(' → ')
                          : 'Drop FX effects here · Route via track Send sliders'}
                      </span>
                    </div>
                  )}
                  {/* Point Click Line OR Per-Track Semantic Marker for Unified Continuous Grid Selection */}
                  {gridHighlight &&
                    !marqueeDrag?.hasMoved &&
                    gridHighlight.trackIds.includes(track.id) &&
                    (gridHighlight.isPointClick ? (() => {
                      const lineX = gridHighlight.startBeat * pixelsPerBeat - windowOriginPx;
                      if (lineX < -2 || lineX > timelinePixelWidth + 2) return null;
                      const clampedLeft =
                        gridHighlight.startBeat === 0 && windowOriginPx === 0 ? 0 : lineX - 0.5;
                      return (
                        <div
                          data-testid={`grid-highlight-${track.id}`}
                          data-point-line="true"
                          className="absolute top-0 bottom-0 z-[29] pointer-events-none rounded-none"
                          style={{
                            left: `${clampedLeft}px`,
                            width: '2px',
                            background:
                              'linear-gradient(180deg, color-mix(in srgb, var(--daw-selection) 65%, white) 0%, var(--daw-selection) 100%)',
                            boxShadow: '0 0 2px var(--daw-selection-glow)',
                          }}
                        />
                      );
                    })() : (
                      <div
                        data-testid={`grid-highlight-${track.id}`}
                        data-point-line="false"
                        className="absolute top-0 bottom-0 z-20 pointer-events-none rounded-none"
                        style={{
                          left: `${gridHighlight.startBeat * pixelsPerBeat - windowOriginPx}px`,
                          width: `${Math.max(
                            4,
                            (gridHighlight.endBeat - gridHighlight.startBeat) * pixelsPerBeat
                          )}px`,
                          backgroundColor: 'transparent',
                        }}
                      />
                    ))}

                  {/* Ghost preview when dragging a clip or selection onto this lane */}
                  {draggingClip?.hasMoved && draggingClip.targetTrackId === track.id && (() => {
                    const dragOverlapsOpposite =
                      draggingClip.clipKind === 'audio'
                        ? midiClips.some((mc) =>
                            clipsOverlapBeats(
                              draggingClip.targetStartBeat,
                              draggingClip.durationBeats,
                              mc.startBeat,
                              Math.max(0.05, mc.durationBeats || 4)
                            )
                          )
                        : audioClips.some((ac) =>
                            clipsOverlapBeats(
                              draggingClip.targetStartBeat,
                              draggingClip.durationBeats,
                              ac.startBeat || 0,
                              Math.max(0.05, ac.durationBeats || 4)
                            )
                          );
                    return (
                      <div
                        className={`absolute rounded-[3px] border-2 border-dashed border-[var(--daw-accent)] bg-[var(--daw-accent)]/20 pointer-events-none z-30 flex items-center px-2 text-[9px] font-bold text-[var(--daw-accent)] fl-drag-wiggle-ghost ${
                          dragOverlapsOpposite
                            ? draggingClip.clipKind === 'audio'
                              ? 'top-0 h-1/2'
                              : 'bottom-0 h-1/2'
                            : 'top-0 bottom-0'
                        }`}
                        style={{
                          left: `${draggingClip.targetStartBeat * pixelsPerBeat - windowOriginPx}px`,
                          width: `${Math.max(12, Math.min(timelinePixelWidth, draggingClip.durationBeats * pixelsPerBeat))}px`,
                        }}
                      >
                        Move: {draggingClip.clipName} → Beat {draggingClip.targetStartBeat.toFixed(2)}
                      </div>
                    );
                  })()}

                  {draggingSelection?.hasMoved && draggingSelection.targetTrackId === track.id && (() => {
                    const selDur = draggingSelection.selection.endBeat - draggingSelection.selection.startBeat;
                    const selOverlapsOpposite =
                      draggingSelection.selection.clipKind === 'audio'
                        ? midiClips.some((mc) =>
                            clipsOverlapBeats(
                              draggingSelection.targetStartBeat,
                              selDur,
                              mc.startBeat,
                              Math.max(0.05, mc.durationBeats || 4)
                            )
                          )
                        : audioClips.some((ac) =>
                            clipsOverlapBeats(
                              draggingSelection.targetStartBeat,
                              selDur,
                              ac.startBeat || 0,
                              Math.max(0.05, ac.durationBeats || 4)
                            )
                          );
                    return (
                      <div
                        className={`absolute rounded-[3px] border-2 border-dashed border-[var(--daw-accent)] bg-[var(--daw-accent)]/25 pointer-events-none z-30 flex items-center px-2 text-[9px] font-bold text-white ${
                          selOverlapsOpposite
                            ? draggingSelection.selection.clipKind === 'audio'
                              ? 'top-0 h-1/2'
                              : 'bottom-0 h-1/2'
                            : 'top-0 bottom-0'
                        }`}
                        style={{
                          left: `${draggingSelection.targetStartBeat * pixelsPerBeat - windowOriginPx}px`,
                          width: `${Math.max(
                            8,
                            Math.min(
                              timelinePixelWidth,
                              selDur * pixelsPerBeat
                            )
                          )}px`,
                        }}
                      >
                        Separate Clip → Beat {draggingSelection.targetStartBeat.toFixed(2)}
                      </div>
                    );
                  })()}

                  {draggingGridSlices?.hasMoved && draggingGridSlices.targetTrackId === track.id && (
                    <div
                      className="absolute top-0 bottom-0 rounded-[3px] border-2 border-dashed border-[var(--daw-selection)] bg-[var(--daw-selection-soft)] pointer-events-none z-30 flex items-center px-2 text-[9px] font-bold text-[var(--daw-text)]"
                      style={{
                        left: `${draggingGridSlices.targetStartBeat * pixelsPerBeat - windowOriginPx}px`,
                        width: `${Math.max(
                          8,
                          Math.min(
                            timelinePixelWidth,
                            (draggingGridSlices.gridSelection.endBeat -
                              draggingGridSlices.gridSelection.startBeat) *
                              pixelsPerBeat
                          )
                        )}px`,
                      }}
                    >
                      {draggingGridSlices.altCopy ? 'Copy' : 'Move'} Slice → Beat {draggingGridSlices.targetStartBeat.toFixed(2)}
                    </div>
                  )}

                  {/* LIVE CLIP MERGE FUSION BRIDGE (Animates immediately while holding mouse & resizing into neighboring clips) */}
                  {resizingClip?.trackId === track.id && resizingClip.contactedClipIds.length > 0 && (() => {
                    const laneClips =
                      resizingClip.clipKind === 'audio' ? audioClips : midiClips;
                    const contacted = laneClips.filter((c) =>
                      resizingClip.contactedClipIds.includes(c.id)
                    );
                    if (contacted.length === 0) return null;
                    const pendingStart = resizingClip.pendingStartBeat;
                    const pendingEnd = pendingStart + Math.max(0.25, resizingClip.pendingDurationBeats);
                    const mergeStartBeat = Math.min(
                      pendingStart,
                      ...contacted.map((c) => c.startBeat || 0)
                    );
                    const mergeEndBeat = Math.max(
                      pendingEnd,
                      ...contacted.map((c) => (c.startBeat || 0) + Math.max(0.05, c.durationBeats || 4))
                    );
                    const bridgeLeft = mergeStartBeat * pixelsPerBeat - windowOriginPx;
                    const bridgeWidth = Math.max(8, (mergeEndBeat - mergeStartBeat) * pixelsPerBeat);
                    const bridgeDurBeat = mergeEndBeat - mergeStartBeat;
                    const bridgeOverlapsOpposite =
                      resizingClip.clipKind === 'audio'
                        ? midiClips.some((mc) =>
                            clipsOverlapBeats(
                              mergeStartBeat,
                              bridgeDurBeat,
                              mc.startBeat,
                              Math.max(0.05, mc.durationBeats || 4)
                            )
                          )
                        : audioClips.some((ac) =>
                            clipsOverlapBeats(
                              mergeStartBeat,
                              bridgeDurBeat,
                              ac.startBeat || 0,
                              Math.max(0.05, ac.durationBeats || 4)
                            )
                          );
                    return (
                      <div
                        data-testid="clip-live-merge-bridge"
                        className={`absolute rounded-[3px] border-2 border-[var(--daw-accent)] bg-[var(--daw-accent)]/14 pointer-events-none z-[28] clip-live-merge-bridge flex items-center justify-center ${
                          bridgeOverlapsOpposite
                            ? resizingClip.clipKind === 'audio'
                              ? 'top-0 h-1/2'
                              : 'bottom-0 h-1/2'
                            : 'top-0 bottom-0'
                        }`}
                        style={{
                          left: `${bridgeLeft}px`,
                          width: `${bridgeWidth}px`,
                        }}
                      >
                        <span className="px-2 py-0.5 rounded bg-[#0c1813]/90 border border-[var(--daw-accent)]/70 text-[8.5px] font-mono font-bold uppercase tracking-wider text-[var(--daw-accent)] shadow-sm">
                          Merging {contacted.length + 1} Clips
                        </span>
                      </div>
                    );
                  })()}

                  {/* AUDIO CLIPS (Horizontally culled + bucketed 60fps canvas overscan & 4.19M px/bar flat sample zoom) */}
                  {audioClips.map((clip) => {
                    const clipDur = Math.max(0.05, clip.durationBeats || 4);
                    const isClipActiveOp =
                      (resizingClip?.clipId === clip.id && resizingClip.trackId === track.id) ||
                      (draggingClip?.clipId === clip.id && draggingClip.sourceTrackId === track.id);
                    if (
                      !isClipActiveOp &&
                      !isBeatSpanVisible(
                        clip.startBeat || 0,
                        clipDur,
                        visibleBeatRange.startBeat,
                        visibleBeatRange.endBeat
                      )
                    ) {
                      return null;
                    }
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
                      !marqueeDrag?.hasMoved &&
                      (isMultiClipSelected ||
                        (selectedClip?.trackId === track.id &&
                          selectedClip?.clipId === clip.id &&
                          selectedClip?.clipKind === 'audio'));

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

                    // Bucketed waveform overscan + tiled loop segments when expanded past sourceDurationBeats
                    const audioLoopLayout = computeAudioClipLoopLayout(
                      clipDur,
                      clip.sourceDurationBeats
                    );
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

                    const isAudioSolidMatte = Boolean(clip.solidMatte ?? track.solidMatte ?? false);
                    const audioTokens = deriveTrackVisualTokens(
                      clip.color || track.color,
                      isMergeTarget || isWholeClipSelected || isExternalDropHover,
                      colorMode,
                      { solidMatte: isAudioSolidMatte }
                    );
                    const isDraggingThisAudioClip =
                      draggingClip?.hasMoved &&
                      draggingClip.sourceTrackId === track.id &&
                      draggingClip.clipId === clip.id &&
                      draggingClip.clipKind === 'audio';
                    const isHoldGrabbedAudioClip =
                      Boolean(draggingClip?.holdReady) &&
                      draggingClip?.sourceTrackId === track.id &&
                      draggingClip?.clipId === clip.id &&
                      draggingClip?.clipKind === 'audio';

                    const overlapsMidi = midiClips.some((mc) =>
                      clipsOverlapBeats(
                        clip.startBeat || 0,
                        clipDur,
                        mc.startBeat,
                        Math.max(0.05, mc.durationBeats || 4)
                      )
                    );

                    return (
                      <div
                        key={clip.id}
                        data-testid={`audio-clip-${clip.id}`}
                        data-selected={isWholeClipSelected || isClipSelected ? 'true' : 'false'}
                        data-solid-matte={audioTokens.isSolidMatte ? 'true' : 'false'}
                        onClick={(e) => e.stopPropagation()}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          const freeMode = !isGridSnapEnabled || e.altKey;
                          const colStep = getColumnSelectionSnapStep(gridDivision, pixelsPerBar, freeMode);
                          const rawBeat = getBeatAtClientX(e.clientX);
                          const snappedBeat = freeMode
                            ? Math.max(0, Number(rawBeat.toFixed(10)))
                            : snapBeatToGrid(rawBeat, colStep);
                          const clampedBeat = Math.max(
                            clip.startBeat || 0,
                            Math.min((clip.startBeat || 0) + clipDur, snappedBeat)
                          );
                          const inClipSel = Boolean(
                            selection &&
                              selection.trackId === track.id &&
                              selection.clipId === clip.id &&
                              selection.clipKind === 'audio' &&
                              rawBeat >= selection.startBeat - 0.01 &&
                              rawBeat <= selection.endBeat + 0.01
                          );
                          const inGridRange = Boolean(
                            gridHighlight &&
                              !gridHighlight.isPointClick &&
                              gridHighlight.trackIds.includes(track.id) &&
                              rawBeat >= gridHighlight.startBeat - 0.01 &&
                              rawBeat <= gridHighlight.endBeat + 0.01
                          );
                          if (inClipSel) {
                            setTimelineCtxMenu({
                              x: e.clientX,
                              y: e.clientY,
                              kind: 'clip',
                              trackId: track.id,
                              clipId: clip.id,
                              clipKind: 'audio',
                              beat: clampedBeat,
                              triggerOrigin: 'clip-body',
                            });
                            return;
                          }
                          if (inGridRange) {
                            setTimelineCtxMenu({
                              x: e.clientX,
                              y: e.clientY,
                              kind: 'lane',
                              trackId: track.id,
                              clipId: clip.id,
                              clipKind: 'audio',
                              beat: clampedBeat,
                              triggerOrigin: 'clip-body',
                            });
                            return;
                          }
                          lastInteractionFocusRef.current = 'point';
                          setSelection(null);
                          setSelectedClips([]);
                          setSelectedClip(null);
                          const hasPointInsideThisClip =
                            gridHighlight?.isPointClick &&
                            gridHighlight.trackIds.includes(track.id) &&
                            gridHighlight.startBeat >= (clip.startBeat || 0) &&
                            gridHighlight.startBeat <= (clip.startBeat || 0) + clipDur;
                          if (!hasPointInsideThisClip) {
                            setGridHighlight({
                              trackIds: [track.id],
                              primaryTrackId: track.id,
                              startBeat: clampedBeat,
                              endBeat: Number((clampedBeat + colStep).toFixed(10)),
                              isPointClick: true,
                            });
                          }
                          setTimelineCtxMenu({
                            x: e.clientX,
                            y: e.clientY,
                            kind: 'lane',
                            trackId: track.id,
                            clipId: clip.id,
                            clipKind: 'audio',
                            beat: hasPointInsideThisClip ? gridHighlight!.startBeat : clampedBeat,
                            triggerOrigin: 'clip-body',
                          });
                        }}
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
                          const openPitch = shouldClipAutoOpenPitchEditor(track, 'audio', clip);
                          onOpenPianoRoll(track.id, true, openPitch ? 'pitcheditor' : 'simpler', clip.id);
                        }}
                        className={`absolute rounded-[6px] border ${
                          audioTokens.isSolidMatte ? 'solid-matte-clip' : 'backdrop-blur-[8px]'
                        } overflow-hidden flex flex-col justify-between group select-none liquid-clip-shell z-20 transition-transform duration-100 ${
                          isDraggingThisAudioClip
                            ? 'opacity-45 cursor-grabbing'
                            : isHoldGrabbedAudioClip
                            ? 'ring-2 ring-[var(--daw-accent)]/85 scale-[1.006] z-[29] cursor-grabbing'
                            : ''
                        } ${
                          overlapsMidi ? 'top-0 h-1/2' : 'top-0 bottom-0'
                        }`}
                        style={{
                          left: `${clipDomLeft}px`,
                          width: `${clipDomWidth}px`,
                          backgroundColor: audioTokens.isSolidMatte ? audioTokens.clipBodySolidBg : 'transparent',
                          backgroundImage: audioTokens.isSolidMatte ? 'none' : audioTokens.clipBodyBg,
                          borderColor: isMergeTarget
                            ? 'transparent'
                            : isWholeClipSelected || isExternalDropHover
                            ? 'var(--daw-selection)'
                            : audioTokens.clipBorderColor,
                          boxShadow: isMergeTarget
                            ? 'none'
                            : isWholeClipSelected || isExternalDropHover
                            ? audioTokens.isSolidMatte
                              ? '0 0 0 1.5px var(--daw-selection)'
                              : `0 0 0 1px var(--daw-selection), 0 0 12px color-mix(in srgb, var(--daw-selection) 34%, transparent)`
                            : audioTokens.clipShadow,
                        }}
                      >
                        {/* Integrated timeline-aligned grid lines continuous across full Audio clip (ALWAYS IN FRONT) */}
                        <div
                          data-testid={`clip-grid-${clip.id}`}
                          className="absolute inset-0 pointer-events-none z-[25] overflow-hidden"
                          style={
                            pixelsPerBar > 256
                              ? undefined
                              : buildTimelineGridBackground({
                                  pixelsPerBar,
                                  gridStepBeats,
                                  majorBarColor: audioTokens.clipGridColorMajor,
                                  barColor: audioTokens.clipGridColorBar,
                                  beatColor: audioTokens.clipGridColorBeat,
                                  subColor: audioTokens.clipGridColorSub,
                                  phaseOffsetPx: (clip.startBeat || 0) * pixelsPerBeat + renderStartInClip + 1,
                                })
                          }
                        >
                          {pixelsPerBar > 256 &&
                            getVisibleGridLines(
                              Math.max(clip.startBeat || 0, visibleBeatRange.startBeat),
                              Math.min((clip.startBeat || 0) + clipDur, visibleBeatRange.endBeat),
                              gridStepBeats,
                              pixelsPerBeat,
                              { excludeStart: true, excludeEnd: true, maxLines: 260 }
                            ).map((line) => (
                              <div
                                key={line.beat}
                                className="absolute top-0 bottom-0 w-px pointer-events-none"
                                style={{
                                  left: `${line.beat * pixelsPerBeat - clipLeftPx - renderStartInClip - 1}px`,
                                  backgroundColor:
                                    line.kind === 'majorBar'
                                      ? audioTokens.clipGridColorMajor
                                      : line.kind === 'bar'
                                      ? audioTokens.clipGridColorBar
                                      : line.kind === 'beat'
                                      ? audioTokens.clipGridColorBeat
                                      : audioTokens.clipGridColorSub,
                                }}
                              />
                            ))}
                        </div>

                        {/* Clip Header: Drag to move whole clip horizontally or to any lane; click to select */}
                        <div
                          data-testid={`clip-header-${clip.id}`}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            lastInteractionFocusRef.current = 'clip';
                            setSelection(null);
                            setGridHighlight(null);
                            const ref: SelectedClipRef = {
                              trackId: track.id,
                              clipId: clip.id,
                              clipKind: 'audio',
                            };
                            if (!isWholeClipSelected) {
                              setSelectedClips([ref]);
                              setSelectedClip({
                                ...ref,
                                startBeat: clip.startBeat || 0,
                                durationBeats: clipDur,
                                name: clip.name || track.name,
                              });
                            }
                            const freeMode = !isGridSnapEnabled || e.altKey;
                            const colStep = getColumnSelectionSnapStep(gridDivision, pixelsPerBar, freeMode);
                            const rawBeat = getBeatAtClientX(e.clientX);
                            const snappedBeat = freeMode
                              ? Math.max(0, Number(rawBeat.toFixed(10)))
                              : snapBeatToGrid(rawBeat, colStep);
                            const clampedBeat = Math.max(
                              clip.startBeat || 0,
                              Math.min((clip.startBeat || 0) + clipDur, snappedBeat)
                            );
                            setTimelineCtxMenu({
                              x: e.clientX,
                              y: e.clientY,
                              kind: 'clip',
                              trackId: track.id,
                              clipId: clip.id,
                              clipKind: 'audio',
                              beat: clampedBeat,
                              triggerOrigin: 'clip-header',
                            });
                          }}
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            lastInteractionFocusRef.current = 'clip';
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
                            const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
                            const initialWiggle = createInitialDragWiggleState(e.clientX, e.clientY, now);
                            dragWiggleRef.current = initialWiggle;
                            setDragPointerPos({ x: e.clientX, y: e.clientY });
                            setDragWiggleTransform(
                              formatDragWiggleTransform(
                                initialWiggle.angleDeg,
                                initialWiggle.scale,
                                initialWiggle.liftY
                              )
                            );
                            if (clipHoldTimerRef.current !== null) {
                              window.clearTimeout(clipHoldTimerRef.current);
                            }
                            const targetClipId = clip.id;
                            setDraggingClip({
                              sourceTrackId: track.id,
                              clipId: clip.id,
                              clipKind: 'audio',
                              clipName: clip.name || track.name,
                              clipColor: clip.color || track.color,
                              initialStartBeat: clip.startBeat || 0,
                              durationBeats: clipDur,
                              targetTrackId: track.id,
                              targetStartBeat: clip.startBeat || 0,
                              startX: e.clientX,
                              startY: e.clientY,
                              hasMoved: false,
                              holdReady: false,
                            });
                            clipHoldTimerRef.current = window.setTimeout(() => {
                              clipHoldTimerRef.current = null;
                              setDraggingClip((prev) =>
                                prev && prev.clipId === targetClipId ? { ...prev, holdReady: true } : prev
                              );
                            }, 180);
                          }}
                          className="relative z-[26] flex items-center justify-between pl-2 pr-1.5 py-0.5 border-b text-[9px] font-semibold truncate shrink-0 cursor-move"
                          style={{
                            color: audioTokens.clipHeaderInkColor,
                            backgroundColor: audioTokens.clipHeaderSolidBg,
                            backgroundImage: audioTokens.clipHeaderBg,
                            borderBottomColor: audioTokens.isSolidMatte
                              ? 'rgba(0, 0, 0, 0.18)'
                              : 'rgba(0, 0, 0, 0.14)',
                            boxShadow: audioTokens.isSolidMatte
                              ? 'none'
                              : `inset 0 1px 0 color-mix(in srgb, ${audioTokens.clipHeaderSolidBg} 45%, rgba(255, 255, 255, 0.42)), inset 0 2px 6px color-mix(in srgb, ${audioTokens.clipHeaderSolidBg} 28%, rgba(255, 255, 255, 0.16))`,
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
                                className="min-w-[60px] max-w-[160px] px-1 py-0 rounded bg-[var(--daw-surface-elevated)] border border-[var(--daw-accent)] text-[9px] font-semibold text-[var(--daw-text)] focus:outline-none"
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
                                className="truncate cursor-text hover:underline decoration-current/35 underline-offset-2"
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
                                className="px-1 py-0.2 rounded font-mono text-[7.5px] font-bold hover:brightness-110 cursor-pointer"
                                style={{
                                  backgroundColor: 'rgba(0, 0, 0, 0.12)',
                                  color: audioTokens.clipHeaderInkColor,
                                }}
                                title="Copy clip (Ctrl+C)"
                              >
                                Copy
                              </button>
                            )}
                            {isWholeClipSelected && clipWidth >= 115 && onRenderClipInPlace && Boolean(clip.bufferId) && (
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
                                className="px-1 py-0.2 rounded bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] font-mono text-[7.5px] font-bold hover:brightness-110"
                                title="Render clip in place as fresh audio"
                              >
                                Render
                              </button>
                            )}
                            {clip.pitchEditorCommitted && (
                              <button
                                type="button"
                                data-testid={`clip-reopen-pitch-${clip.id}`}
                                onMouseDown={(e) => e.stopPropagation()}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSelectTrack(track.id);
                                  onOpenPianoRoll(track.id, true, 'pitcheditor', clip.id);
                                }}
                                className="px-1 py-0.2 rounded bg-black/20 border border-black/15 text-[7px] font-mono font-bold hover:bg-black/30 cursor-pointer"
                                style={{ color: audioTokens.clipHeaderInkColor }}
                                title="Re-Open in Pitch Editor (Non-destructive pitch/vocal session saved)"
                              >
                                Re-Open Pitch
                              </button>
                            )}
                            {clip.reverse && (
                              <span
                                data-testid={`clip-rev-pill-${clip.id}`}
                                className="text-[7px] font-mono font-bold px-1 rounded-[3px] bg-black/15 border border-black/15"
                                style={{ color: audioTokens.clipHeaderInkColor }}
                                title="Clip reversed"
                              >
                                REV
                              </span>
                            )}
                            {clip.fxChain && clip.fxChain.length > 0 && (
                              <span
                                data-testid={`clip-fx-badge-${clip.id}`}
                                className="text-[7px] font-mono font-bold px-1 rounded-[3px] bg-black/15 border border-black/15"
                                style={{ color: audioTokens.clipHeaderInkColor }}
                                title={clip.fxChain
                                  .map((f) =>
                                    f.kind === 'effect'
                                      ? getMasterFxCatalogItem(f.effectId)?.name || f.effectId
                                      : f.name
                                  )
                                  .join(', ')}
                              >
                                FX {clip.fxChain.length}
                              </span>
                            )}
                            {(clip.sourceBpm || clip.detectedBpm) && (
                              <span
                                data-testid={`clip-bpm-pill-${clip.id}`}
                                className={`text-[7.5px] font-mono px-1 rounded-[3px] tabular-nums ${
                                  clip.warpToProjectBpm
                                    ? 'bg-black/75 text-white font-bold'
                                    : 'bg-black/15 font-semibold'
                                }`}
                                style={
                                  clip.warpToProjectBpm
                                    ? undefined
                                    : { color: audioTokens.clipHeaderInkColor }
                                }
                                title={
                                  clip.warpToProjectBpm
                                    ? `Synced ${clip.sourceBpm ?? clip.detectedBpm} BPM → ${bpm} BPM`
                                    : `Detected ${clip.sourceBpm ?? clip.detectedBpm} BPM`
                                }
                              >
                                {Math.round(clip.sourceBpm ?? clip.detectedBpm ?? bpm)} BPM
                              </span>
                            )}
                            <span
                              className="text-[7.5px] font-mono tabular-nums"
                              style={{ color: audioTokens.metaMutedColor }}
                            >
                              {clipDur.toFixed(1)}b
                            </span>
                          </div>
                        </div>

                        {/* Clip Body: Click to select, or drag across waveform to select portion */}
                        <div
                          data-testid={`clip-body-${clip.id}`}
                          onMouseDown={(e) => {
                            if (e.button !== 0) return;
                            e.stopPropagation();
                            lastInteractionFocusRef.current = 'point';
                            const rawBeat = getBeatAtClientX(e.clientX);

                            if (
                              gridHighlight &&
                              !gridHighlight.isPointClick &&
                              onMoveGridSlices &&
                              rawBeat >= gridHighlight.startBeat - 0.01 &&
                              rawBeat <= gridHighlight.endBeat + 0.01 &&
                              activeGridSlices.some((s) => s.clipId === clip.id && s.clipKind === 'audio')
                            ) {
                              setDraggingGridSlices({
                                gridSelection: gridHighlight,
                                slices: activeGridSlices,
                                anchorOffsetBeat: Math.max(0, rawBeat - gridHighlight.startBeat),
                                targetTrackId: track.id,
                                targetStartBeat: gridHighlight.startBeat,
                                initialStartBeat: gridHighlight.startBeat,
                                deltaBeats: 0,
                                deltaTrackIdx: 0,
                                startX: e.clientX,
                                startY: e.clientY,
                                hasMoved: false,
                                altCopy: e.altKey,
                              });
                              return;
                            }

                            setGridHighlight(null);
                            const freeMode = !isGridSnapEnabled || e.altKey;
                            const selStep = getColumnSelectionSnapStep(gridDivision, pixelsPerBar, freeMode);
                            const clickBeat = freeMode
                              ? Math.max(0, Number(rawBeat.toFixed(10)))
                              : Math.floor(Math.max(0, rawBeat) / selStep) * selStep;

                            const ref: SelectedClipRef = {
                              trackId: track.id,
                              clipId: clip.id,
                              clipKind: 'audio',
                            };

                            if (e.shiftKey || e.ctrlKey || e.metaKey) {
                              lastInteractionFocusRef.current = 'clip';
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
                            const snappedPoint = freeMode
                              ? Math.max(0, Number(rawBeat.toFixed(10)))
                              : snapBeatToGrid(rawBeat, selStep);
                            const clampedPointBeat = Math.max(
                              clip.startBeat,
                              Math.min(clip.startBeat + clipDur, snappedPoint)
                            );
                            setSelection(null);
                            setSelectedClips([]);
                            setSelectedClip(null);
                            setSelectingRange({
                              trackId: track.id,
                              clipId: clip.id,
                              clipKind: 'audio',
                              clipStart: clip.startBeat,
                              clipEnd: clip.startBeat + clipDur,
                              clipName: clip.name || track.name,
                              anchorBeat: clamped,
                              rawAnchorBeat: rawBeat,
                              pointClickBeat: clampedPointBeat,
                              snapStepBeats: selStep,
                              startX: e.clientX,
                              startY: e.clientY,
                              startRowIdx: trackIdx,
                              hasMoved: false,
                            });
                            if (clipHoldTimerRef.current !== null) {
                              window.clearTimeout(clipHoldTimerRef.current);
                            }
                            const holdStartX = e.clientX;
                            const holdStartY = e.clientY;
                            const holdClipId = clip.id;
                            const holdTrackId = track.id;
                            const holdClipName = clip.name || track.name;
                            const holdClipColor = clip.color || track.color;
                            const holdStartBeat = clip.startBeat || 0;
                            const holdDurationBeats = clipDur;
                            const holdRef = ref;
                            const wasMultiSelected = isMultiClipSelected;
                            clipHoldTimerRef.current = window.setTimeout(() => {
                              clipHoldTimerRef.current = null;
                              const now =
                                typeof performance !== 'undefined' ? performance.now() : Date.now();
                              const initialWiggle = createInitialDragWiggleState(
                                holdStartX,
                                holdStartY,
                                now
                              );
                              dragWiggleRef.current = initialWiggle;
                              setDragPointerPos({ x: holdStartX, y: holdStartY });
                              setDragWiggleTransform(
                                formatDragWiggleTransform(
                                  initialWiggle.angleDeg,
                                  initialWiggle.scale,
                                  initialWiggle.liftY
                                )
                              );
                              setSelectingRange(null);
                              setMarqueeDrag(null);
                              setSelection(null);
                              setGridHighlight(null);
                              lastInteractionFocusRef.current = 'clip';
                              if (!wasMultiSelected) {
                                setSelectedClips([holdRef]);
                              }
                              setSelectedClip({
                                trackId: holdTrackId,
                                clipId: holdClipId,
                                clipKind: 'audio',
                                startBeat: holdStartBeat,
                                durationBeats: holdDurationBeats,
                                name: holdClipName,
                              });
                              setDraggingClip({
                                sourceTrackId: holdTrackId,
                                clipId: holdClipId,
                                clipKind: 'audio',
                                clipName: holdClipName,
                                clipColor: holdClipColor,
                                initialStartBeat: holdStartBeat,
                                durationBeats: holdDurationBeats,
                                targetTrackId: holdTrackId,
                                targetStartBeat: holdStartBeat,
                                startX: holdStartX,
                                startY: holdStartY,
                                hasMoved: false,
                                holdReady: true,
                              });
                            }, 180);
                          }}
                          className={`flex-1 relative overflow-hidden bg-transparent ${
                            isHoldGrabbedAudioClip || isDraggingThisAudioClip
                              ? 'cursor-grabbing'
                              : 'cursor-grab'
                          }`}
                          title="Hold anywhere to drag clip to another track or new track • Quick-drag across waveform to select a range"
                        >
                          {audioLoopLayout.isLooped ? (
                            <>
                              {audioLoopLayout.segments.map((seg) => {
                                const segLeftInClip = seg.startBeatOffset * pixelsPerBeat;
                                const segWidthPx = seg.durationBeats * pixelsPerBeat;
                                const segRightInClip = segLeftInClip + segWidthPx;
                                if (segRightInClip < renderStartInClip || segLeftInClip > renderEndInClip) {
                                  return null;
                                }
                                const segTrimEnd = trimA + trimSpan * seg.endFrac;
                                return (
                                  <div
                                    key={`loop-seg-${seg.index}`}
                                    className="absolute top-0 bottom-0 overflow-hidden z-[5]"
                                    style={{
                                      left: `${segLeftInClip - renderStartInClip}px`,
                                      width: `${Math.max(4, segWidthPx)}px`,
                                    }}
                                  >
                                    <CanvasWaveform
                                      peaks={clip.peaks || []}
                                      sourcePeaks={clip.sourcePeaks}
                                      bufferId={clip.bufferId}
                                      reverse={Boolean(clip.reverse)}
                                      color={audioTokens.waveformColor}
                                      trimStart={trimA}
                                      trimEnd={segTrimEnd}
                                      viewStart={trimA}
                                      viewEnd={segTrimEnd}
                                      sliceView={false}
                                      beats={0}
                                      gridLines={0}
                                      showChannelLabels={seg.index === 0 && trackH >= 68}
                                      gainScale={clip.volume ?? 1}
                                      fadeInFrac={
                                        seg.index === 0
                                          ? (clip.fadeInBeats || 0) / Math.max(0.1, seg.durationBeats)
                                          : 0
                                      }
                                      fadeOutFrac={
                                        seg.index === audioLoopLayout.segments.length - 1
                                          ? (clip.fadeOutBeats || 0) / Math.max(0.1, seg.durationBeats)
                                          : 0
                                      }
                                      fadeInCurve={clip.fadeInCurve || 'scurve'}
                                      fadeOutCurve={clip.fadeOutCurve || 'scurve'}
                                    />
                                  </div>
                                );
                              })}
                              {audioLoopLayout.seamBeats.map((seamBeat, seamIdx) => {
                                const seamX = seamBeat * pixelsPerBeat - renderStartInClip;
                                if (seamX < 0 || seamX > clipDomWidth) return null;
                                return (
                                  <div
                                    key={`seam-${seamIdx}`}
                                    data-testid={`clip-loop-seam-${clip.id}-${seamIdx}`}
                                    className="absolute top-0 bottom-0 w-px border-l border-dashed pointer-events-none z-[13] opacity-65"
                                    style={{
                                      left: `${seamX}px`,
                                      borderColor: audioTokens.railColor,
                                    }}
                                  />
                                );
                              })}
                            </>
                          ) : (
                            bucket.hasWindow && (
                              <div
                                className="absolute top-0 bottom-0 overflow-hidden z-[5]"
                                style={{
                                  left: `${bucket.startPx - renderStartInClip}px`,
                                  width: `${Math.max(8, bucket.endPx - bucket.startPx)}px`,
                                }}
                              >
                                <CanvasWaveform
                                  peaks={clip.peaks || []}
                                  sourcePeaks={clip.sourcePeaks}
                                  bufferId={clip.bufferId}
                                  reverse={Boolean(clip.reverse)}
                                  color={audioTokens.waveformColor}
                                  trimStart={trimA}
                                  trimEnd={trimB}
                                  viewStart={subViewStart}
                                  viewEnd={subViewEnd}
                                  sliceView={false}
                                  beats={0}
                                  gridLines={0}
                                  showChannelLabels={trackH >= 68}
                                  gainScale={clip.volume ?? 1}
                                  fadeInFrac={(clip.fadeInBeats || 0) / Math.max(0.1, clipDur)}
                                  fadeOutFrac={(clip.fadeOutBeats || 0) / Math.max(0.1, clipDur)}
                                  fadeInCurve={clip.fadeInCurve || 'scurve'}
                                  fadeOutCurve={clip.fadeOutCurve || 'scurve'}
                                />
                              </div>
                            )
                          )}

                          {/* Ableton / FL Style Interactive On-Waveform Fade-In, Fade-Out & Clip Gain Faders */}
                          {clipWidth >= 28 && (
                            <WaveformFadeOverlay
                              testIdPrefix={`clip-fade-${clip.id}`}
                              compact={trackH < 60}
                              fadeInFrac={(clip.fadeInBeats || 0) / Math.max(0.1, clipDur)}
                              fadeOutFrac={(clip.fadeOutBeats || 0) / Math.max(0.1, clipDur)}
                              fadeInCurve={clip.fadeInCurve || 'scurve'}
                              fadeOutCurve={clip.fadeOutCurve || 'scurve'}
                              gainLinear={clip.volume ?? 1}
                              accentColor={audioTokens.waveformColor}
                              fadeInLabel={`${(clip.fadeInBeats || 0).toFixed(2)}b`}
                              fadeOutLabel={`${(clip.fadeOutBeats || 0).toFixed(2)}b`}
                              onChangeFades={({ fadeInFrac, fadeOutFrac, changedEdge }) => {
                                const clamped = clampClipFadeDurations({
                                  fadeInBeats: fadeInFrac * clipDur,
                                  fadeOutBeats: fadeOutFrac * clipDur,
                                  durationBeats: clipDur,
                                  changedEdge,
                                });
                                const nextTrack = updateAudioClipProperties(track, clip.id, {
                                  fadeInBeats: clamped.fadeInBeats,
                                  fadeOutBeats: clamped.fadeOutBeats,
                                });
                                onUpdateTrack(track.id, { audioClips: nextTrack.audioClips });
                                publishCompactHud({
                                  label: changedEdge === 'in' ? 'Fade In' : 'Fade Out',
                                  value: `${(changedEdge === 'in' ? clamped.fadeInBeats : clamped.fadeOutBeats).toFixed(2)}b`,
                                });
                              }}
                              onChangeFadeCurve={(edge, nextCurve) => {
                                const nextTrack = updateAudioClipProperties(
                                  track,
                                  clip.id,
                                  edge === 'in'
                                    ? { fadeInCurve: nextCurve }
                                    : { fadeOutCurve: nextCurve }
                                );
                                onUpdateTrack(track.id, { audioClips: nextTrack.audioClips });
                              }}
                              onChangeGain={(nextGain) => {
                                const nextTrack = updateAudioClipProperties(track, clip.id, {
                                  volume: nextGain,
                                });
                                onUpdateTrack(track.id, { audioClips: nextTrack.audioClips });
                                publishCompactHud({
                                  label: 'Clip Gain',
                                  value: formatHudDbFromLinear(nextGain),
                                });
                              }}
                            />
                          )}

                          {/* Warp Marker Pins on Timeline Clip */}
                          {clip.warpMarkers && clip.warpMarkers.length > 0 && clip.warpMarkers.map((wm) => {
                            const pct = Math.max(0, Math.min(100, (wm.targetBeat / Math.max(0.1, clipDur)) * 100));
                            return (
                              <div
                                key={wm.id}
                                data-testid={`clip-warp-pin-${wm.id}`}
                                className="absolute top-0 bottom-0 w-px bg-amber-400/75 pointer-events-none z-12"
                                style={{ left: `${pct}%` }}
                              >
                                <div className="w-1.5 h-1.5 rounded-full bg-amber-300 -translate-x-1/2 shadow" />
                              </div>
                            );
                          })}

                          {/* Selected Portion Overlay */}
                          {isClipSelected && selection && (
                            <div
                              data-testid="active-portion-highlight"
                              onMouseDown={(e) => {
                                e.stopPropagation();
                                lastInteractionFocusRef.current = 'point';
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
                              className={`absolute top-0 bottom-0 z-20 cursor-grab active:cursor-grabbing transition-opacity daw-selection-glow ${
                                draggingSelection?.hasMoved ? 'opacity-35' : 'opacity-100'
                              }`}
                              style={{
                                left: `${selLeftPx}px`,
                                width: `${selWidthPx}px`,
                                backgroundColor: 'var(--daw-selection-soft)',
                              }}
                            >
                              <AnimatedSelectionTrace variant="portion" radiusPx={2} color="var(--daw-selection)" />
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
                              initialSourceDurationBeats: clip.sourceDurationBeats,
                              pendingStartBeat: clip.startBeat || 0,
                              pendingDurationBeats: clipDur,
                              pendingTrimStart: clip.trimStart ?? 0,
                              pendingTrimEnd: clip.trimEnd ?? 1,
                              pendingSourceDurationBeats: clip.sourceDurationBeats,
                              contactedClipIds: [],
                              startX: e.clientX,
                            });
                          }}
                          className="absolute left-0 top-0 bottom-0 w-[7px] cursor-ew-resize z-[35]"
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
                              initialSourceDurationBeats: clip.sourceDurationBeats,
                              pendingStartBeat: clip.startBeat || 0,
                              pendingDurationBeats: clipDur,
                              pendingTrimStart: clip.trimStart ?? 0,
                              pendingTrimEnd: clip.trimEnd ?? 1,
                              pendingSourceDurationBeats: clip.sourceDurationBeats,
                              contactedClipIds: [],
                              startX: e.clientX,
                            });
                          }}
                          className="absolute right-0 top-0 bottom-0 w-[7px] cursor-ew-resize z-[35]"
                          title="Resize End (extends & merges if brought into contact with nearby clip)"
                        />
                      </div>
                    );
                  })}

                  {/* LIVE GROWING RECORDING WAVEFORM CLIP PREVIEW */}
                  {liveRecordingPreview && liveRecordingPreview.trackId === track.id && (() => {
                    const recLeftPx = liveRecordingPreview.startBeat * pixelsPerBeat;
                    const recWidthPx = Math.max(12, liveRecordingPreview.durationBeats * pixelsPerBeat);
                    const livePeaks = liveRecordingPreview.peaks.length > 0 ? liveRecordingPreview.peaks : [0.06];
                    return (
                      <div
                        data-testid="live-recording-preview-clip"
                        style={{
                          left: `${recLeftPx}px`,
                          width: `${recWidthPx}px`,
                        }}
                        className="absolute top-[1.5px] bottom-[1.5px] z-[24] rounded-[5px] border border-rose-400/80 bg-rose-950/55 backdrop-blur-sm overflow-hidden flex flex-col pointer-events-none shadow-[0_0_16px_rgba(244,63,94,0.28)]"
                      >
                        <div className="h-[16px] shrink-0 px-1.5 flex items-center justify-between bg-rose-600/85 text-white text-[8.5px] font-mono font-bold">
                          <span className="flex items-center gap-1 truncate">
                            <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse shrink-0" />
                            <span>Recording Live...</span>
                          </span>
                          <span className="tabular-nums shrink-0">
                            {liveRecordingPreview.durationBeats.toFixed(1)}b
                          </span>
                        </div>
                        <div className="flex-1 flex items-center gap-[1px] px-1 overflow-hidden">
                          {livePeaks.slice(-96).map((pk, pIdx) => (
                            <div
                              key={pIdx}
                              className="flex-1 min-w-[2px] max-w-[5px] bg-rose-300/90 rounded-full"
                              style={{ height: `${Math.max(8, Math.round(pk * 88))}%` }}
                            />
                          ))}
                        </div>
                      </div>
                    );
                  })()}

                  {/* MIDI / INSTRUMENT / DRUM CLIPS (Horizontally culled) */}
                  {midiClips.map((clip) => {
                    const clipDur = Math.max(0.05, clip.durationBeats ?? 16);
                    const isClipActiveOp =
                      (resizingClip?.clipId === clip.id && resizingClip.trackId === track.id) ||
                      (draggingClip?.clipId === clip.id && draggingClip.sourceTrackId === track.id);
                    if (
                      !isClipActiveOp &&
                      !isBeatSpanVisible(
                        clip.startBeat,
                        clipDur,
                        visibleBeatRange.startBeat,
                        visibleBeatRange.endBeat
                      )
                    ) {
                      return null;
                    }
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
                      !marqueeDrag?.hasMoved &&
                      (isMultiMidiClipSelected ||
                        (selectedClip?.trackId === track.id &&
                          selectedClip?.clipId === clip.id &&
                          selectedClip?.clipKind === 'midi'));
                    const midiClipDisplayName = clip.name || track.name;

                    const isMidiSolidMatte = Boolean(clip.solidMatte ?? track.solidMatte ?? false);
                    const midiTokens = deriveTrackVisualTokens(
                      clip.color || track.color,
                      isMidiMergeTarget || isWholeMidiClipSelected || isExternalDropHover,
                      colorMode,
                      { solidMatte: isMidiSolidMatte }
                    );
                    const isDraggingThisMidiClip =
                      draggingClip?.hasMoved &&
                      draggingClip.sourceTrackId === track.id &&
                      draggingClip.clipId === clip.id &&
                      draggingClip.clipKind === 'midi';
                    const isHoldGrabbedMidiClip =
                      Boolean(draggingClip?.holdReady) &&
                      draggingClip?.sourceTrackId === track.id &&
                      draggingClip?.clipId === clip.id &&
                      draggingClip?.clipKind === 'midi';

                    const overlapsAudio = audioClips.some((ac) =>
                      clipsOverlapBeats(
                        clip.startBeat,
                        clipDur,
                        ac.startBeat || 0,
                        Math.max(0.05, ac.durationBeats || 4)
                      )
                    );

                    return (
                      <div
                        key={clip.id}
                        data-testid={`midi-clip-${clip.id}`}
                        data-selected={isWholeMidiClipSelected || isClipSelected ? 'true' : 'false'}
                        data-solid-matte={midiTokens.isSolidMatte ? 'true' : 'false'}
                        onClick={(e) => e.stopPropagation()}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          const freeMode = !isGridSnapEnabled || e.altKey;
                          const colStep = getColumnSelectionSnapStep(gridDivision, pixelsPerBar, freeMode);
                          const rawBeat = getBeatAtClientX(e.clientX);
                          const snappedBeat = freeMode
                            ? Math.max(0, Number(rawBeat.toFixed(10)))
                            : snapBeatToGrid(rawBeat, colStep);
                          const clampedBeat = Math.max(
                            clip.startBeat,
                            Math.min(clip.startBeat + clipDur, snappedBeat)
                          );
                          const inClipSel = Boolean(
                            selection &&
                              selection.trackId === track.id &&
                              selection.clipId === clip.id &&
                              selection.clipKind === 'midi' &&
                              rawBeat >= selection.startBeat - 0.01 &&
                              rawBeat <= selection.endBeat + 0.01
                          );
                          const inGridRange = Boolean(
                            gridHighlight &&
                              !gridHighlight.isPointClick &&
                              gridHighlight.trackIds.includes(track.id) &&
                              rawBeat >= gridHighlight.startBeat - 0.01 &&
                              rawBeat <= gridHighlight.endBeat + 0.01
                          );
                          if (inClipSel) {
                            setTimelineCtxMenu({
                              x: e.clientX,
                              y: e.clientY,
                              kind: 'clip',
                              trackId: track.id,
                              clipId: clip.id,
                              clipKind: 'midi',
                              beat: clampedBeat,
                              triggerOrigin: 'clip-body',
                            });
                            return;
                          }
                          if (inGridRange) {
                            setTimelineCtxMenu({
                              x: e.clientX,
                              y: e.clientY,
                              kind: 'lane',
                              trackId: track.id,
                              clipId: clip.id,
                              clipKind: 'midi',
                              beat: clampedBeat,
                              triggerOrigin: 'clip-body',
                            });
                            return;
                          }
                          lastInteractionFocusRef.current = 'point';
                          setSelection(null);
                          setSelectedClips([]);
                          setSelectedClip(null);
                          const hasPointInsideThisClip =
                            gridHighlight?.isPointClick &&
                            gridHighlight.trackIds.includes(track.id) &&
                            gridHighlight.startBeat >= clip.startBeat &&
                            gridHighlight.startBeat <= clip.startBeat + clipDur;
                          if (!hasPointInsideThisClip) {
                            setGridHighlight({
                              trackIds: [track.id],
                              primaryTrackId: track.id,
                              startBeat: clampedBeat,
                              endBeat: Number((clampedBeat + colStep).toFixed(10)),
                              isPointClick: true,
                            });
                          }
                          setTimelineCtxMenu({
                            x: e.clientX,
                            y: e.clientY,
                            kind: 'lane',
                            trackId: track.id,
                            clipId: clip.id,
                            clipKind: 'midi',
                            beat: hasPointInsideThisClip ? gridHighlight!.startBeat : clampedBeat,
                            triggerOrigin: 'clip-body',
                          });
                        }}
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
                          const openPitch = shouldClipAutoOpenPitchEditor(track, 'midi', clip);
                          onOpenPianoRoll(track.id, true, openPitch ? 'pitcheditor' : undefined, clip.id);
                        }}
                        className={`absolute rounded-[6px] border ${
                          midiTokens.isSolidMatte ? 'solid-matte-clip' : 'backdrop-blur-[8px]'
                        } overflow-hidden flex flex-col justify-between group select-none liquid-clip-shell z-20 transition-transform duration-100 ${
                          isDraggingThisMidiClip
                            ? 'opacity-45 cursor-grabbing'
                            : isHoldGrabbedMidiClip
                            ? 'ring-2 ring-[var(--daw-accent)]/85 scale-[1.006] z-[29] cursor-grabbing'
                            : ''
                        } ${
                          overlapsAudio ? 'bottom-0 h-1/2' : 'top-0 bottom-0'
                        }`}
                        style={{
                          left: `${midiClipLeftPx + midiRenderStart - windowOriginPx}px`,
                          width: `${Math.max(4, midiRenderEnd - midiRenderStart)}px`,
                          backgroundColor: midiTokens.isSolidMatte ? midiTokens.clipBodySolidBg : 'transparent',
                          backgroundImage: midiTokens.isSolidMatte ? 'none' : midiTokens.clipBodyBg,
                          borderColor: isMidiMergeTarget
                            ? 'transparent'
                            : isWholeMidiClipSelected || isExternalDropHover
                            ? 'var(--daw-selection)'
                            : midiTokens.clipBorderColor,
                          boxShadow: isMidiMergeTarget
                            ? 'none'
                            : isWholeMidiClipSelected || isExternalDropHover
                            ? midiTokens.isSolidMatte
                              ? '0 0 0 1.5px var(--daw-selection)'
                              : `0 0 0 1px var(--daw-selection), 0 0 12px color-mix(in srgb, var(--daw-selection) 34%, transparent)`
                            : midiTokens.clipShadow,
                        }}
                      >
                        {/* Integrated timeline-aligned grid lines continuous across full MIDI clip (ALWAYS IN FRONT) */}
                        <div
                          data-testid={`clip-grid-${clip.id}`}
                          className="absolute inset-0 pointer-events-none z-[25] overflow-hidden"
                          style={
                            pixelsPerBar > 256
                              ? undefined
                              : buildTimelineGridBackground({
                                  pixelsPerBar,
                                  gridStepBeats,
                                  majorBarColor: midiTokens.clipGridColorMajor,
                                  barColor: midiTokens.clipGridColorBar,
                                  beatColor: midiTokens.clipGridColorBeat,
                                  subColor: midiTokens.clipGridColorSub,
                                  phaseOffsetPx: clip.startBeat * pixelsPerBeat + midiRenderStart + 1,
                                })
                          }
                        >
                          {pixelsPerBar > 256 &&
                            getVisibleGridLines(
                              Math.max(clip.startBeat, visibleBeatRange.startBeat),
                              Math.min(clip.startBeat + clipDur, visibleBeatRange.endBeat),
                              gridStepBeats,
                              pixelsPerBeat,
                              { excludeStart: true, excludeEnd: true, maxLines: 260 }
                            ).map((line) => (
                              <div
                                key={line.beat}
                                className="absolute top-0 bottom-0 w-px pointer-events-none"
                                style={{
                                  left: `${line.beat * pixelsPerBeat - midiClipLeftPx - midiRenderStart - 1}px`,
                                  backgroundColor:
                                    line.kind === 'majorBar'
                                      ? midiTokens.clipGridColorMajor
                                      : line.kind === 'bar'
                                      ? midiTokens.clipGridColorBar
                                      : line.kind === 'beat'
                                      ? midiTokens.clipGridColorBeat
                                      : midiTokens.clipGridColorSub,
                                }}
                              />
                            ))}
                        </div>

                        {/* Clip Header */}
                        <div
                          data-testid={`clip-header-${clip.id}`}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            lastInteractionFocusRef.current = 'clip';
                            setSelection(null);
                            setGridHighlight(null);
                            const ref: SelectedClipRef = {
                              trackId: track.id,
                              clipId: clip.id,
                              clipKind: 'midi',
                            };
                            if (!isWholeMidiClipSelected) {
                              setSelectedClips([ref]);
                              setSelectedClip({
                                ...ref,
                                startBeat: clip.startBeat,
                                durationBeats: clipDur,
                                name: midiClipDisplayName,
                              });
                            }
                            const freeMode = !isGridSnapEnabled || e.altKey;
                            const colStep = getColumnSelectionSnapStep(gridDivision, pixelsPerBar, freeMode);
                            const rawBeat = getBeatAtClientX(e.clientX);
                            const snappedBeat = freeMode
                              ? Math.max(0, Number(rawBeat.toFixed(10)))
                              : snapBeatToGrid(rawBeat, colStep);
                            const clampedBeat = Math.max(
                              clip.startBeat,
                              Math.min(clip.startBeat + clipDur, snappedBeat)
                            );
                            setTimelineCtxMenu({
                              x: e.clientX,
                              y: e.clientY,
                              kind: 'clip',
                              trackId: track.id,
                              clipId: clip.id,
                              clipKind: 'midi',
                              beat: clampedBeat,
                              triggerOrigin: 'clip-header',
                            });
                          }}
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            lastInteractionFocusRef.current = 'clip';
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
                            const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
                            const initialWiggle = createInitialDragWiggleState(e.clientX, e.clientY, now);
                            dragWiggleRef.current = initialWiggle;
                            setDragPointerPos({ x: e.clientX, y: e.clientY });
                            setDragWiggleTransform(
                              formatDragWiggleTransform(
                                initialWiggle.angleDeg,
                                initialWiggle.scale,
                                initialWiggle.liftY
                              )
                            );
                            if (clipHoldTimerRef.current !== null) {
                              window.clearTimeout(clipHoldTimerRef.current);
                            }
                            const targetClipId = clip.id;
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
                              holdReady: false,
                            });
                            clipHoldTimerRef.current = window.setTimeout(() => {
                              clipHoldTimerRef.current = null;
                              setDraggingClip((prev) =>
                                prev && prev.clipId === targetClipId ? { ...prev, holdReady: true } : prev
                              );
                            }, 180);
                          }}
                          className="relative z-[26] flex items-center justify-between gap-1.5 pl-2 pr-1.5 py-0.5 border-b text-[9px] font-semibold truncate shrink-0 cursor-move"
                          style={{
                            color: midiTokens.clipHeaderInkColor,
                            backgroundColor: midiTokens.clipHeaderSolidBg,
                            backgroundImage: midiTokens.clipHeaderBg,
                            borderBottomColor: midiTokens.isSolidMatte
                              ? 'rgba(0, 0, 0, 0.18)'
                              : 'rgba(0, 0, 0, 0.14)',
                            boxShadow: midiTokens.isSolidMatte
                              ? 'none'
                              : `inset 0 1px 0 color-mix(in srgb, ${midiTokens.clipHeaderSolidBg} 45%, rgba(255, 255, 255, 0.42)), inset 0 2px 6px color-mix(in srgb, ${midiTokens.clipHeaderSolidBg} 28%, rgba(255, 255, 255, 0.16))`,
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
                                className="min-w-[60px] max-w-[160px] px-1 py-0 rounded bg-[var(--daw-surface-elevated)] border border-[var(--daw-accent)] text-[9px] font-semibold text-[var(--daw-text)] focus:outline-none"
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
                                  className="truncate cursor-text hover:underline decoration-current/35 underline-offset-2"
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
                                className="px-1 py-0.2 rounded font-mono text-[7.5px] font-bold hover:brightness-110 cursor-pointer"
                                style={{
                                  backgroundColor: 'rgba(0, 0, 0, 0.12)',
                                  color: midiTokens.clipHeaderInkColor,
                                }}
                                title="Copy clip (Ctrl+C)"
                              >
                                Copy
                              </button>
                            )}
                            {isWholeMidiClipSelected && clipWidth >= 115 && onRenderClipInPlace && clipNotes.length > 0 && (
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
                                className="px-1 py-0.2 rounded bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] font-mono text-[7.5px] font-bold hover:brightness-110"
                                title="Render clip in place as stereo audio"
                              >
                                Render
                              </button>
                            )}
                            {clip.pitchEditorCommitted && (
                              <button
                                type="button"
                                data-testid={`clip-reopen-pitch-${clip.id}`}
                                onMouseDown={(e) => e.stopPropagation()}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSelectTrack(track.id);
                                  onOpenPianoRoll(track.id, true, 'pitcheditor', clip.id);
                                }}
                                className="px-1 py-0.2 rounded bg-black/20 border border-black/15 text-[7px] font-mono font-bold hover:bg-black/30 cursor-pointer"
                                style={{ color: midiTokens.clipHeaderInkColor }}
                                title="Re-Open in Pitch Editor"
                              >
                                Re-Open Pitch
                              </button>
                            )}
                            {clip.fxChain && clip.fxChain.length > 0 && (
                              <span
                                data-testid={`clip-fx-badge-${clip.id}`}
                                className="text-[7px] font-mono font-bold px-1 rounded-[3px] bg-black/15 border border-black/15"
                                style={{ color: midiTokens.clipHeaderInkColor }}
                                title={clip.fxChain
                                  .map((f) =>
                                    f.kind === 'effect'
                                      ? getMasterFxCatalogItem(f.effectId)?.name || f.effectId
                                      : f.name
                                  )
                                  .join(', ')}
                              >
                                FX {clip.fxChain.length}
                              </span>
                            )}
                            <span
                              className="text-[7.5px] font-mono tabular-nums"
                              style={{ color: midiTokens.metaMutedColor }}
                            >
                              {clipDur.toFixed(1)}b
                            </span>
                          </div>
                        </div>

                        {/* Precise Real Notes Preview & Portion Selector Body */}
                        <div
                          data-testid={`clip-body-${clip.id}`}
                          onMouseDown={(e) => {
                            if (e.button !== 0) return;
                            e.stopPropagation();
                            lastInteractionFocusRef.current = 'point';
                            const rawBeat = getBeatAtClientX(e.clientX);

                            if (
                              gridHighlight &&
                              !gridHighlight.isPointClick &&
                              onMoveGridSlices &&
                              rawBeat >= gridHighlight.startBeat - 0.01 &&
                              rawBeat <= gridHighlight.endBeat + 0.01 &&
                              activeGridSlices.some((s) => s.clipId === clip.id && s.clipKind === 'midi')
                            ) {
                              setDraggingGridSlices({
                                gridSelection: gridHighlight,
                                slices: activeGridSlices,
                                anchorOffsetBeat: Math.max(0, rawBeat - gridHighlight.startBeat),
                                targetTrackId: track.id,
                                targetStartBeat: gridHighlight.startBeat,
                                initialStartBeat: gridHighlight.startBeat,
                                deltaBeats: 0,
                                deltaTrackIdx: 0,
                                startX: e.clientX,
                                startY: e.clientY,
                                hasMoved: false,
                                altCopy: e.altKey,
                              });
                              return;
                            }

                            setGridHighlight(null);
                            const freeMode = !isGridSnapEnabled || e.altKey;
                            const selStep = getColumnSelectionSnapStep(gridDivision, pixelsPerBar, freeMode);
                            const clickBeat = freeMode
                              ? Math.max(0, Number(rawBeat.toFixed(10)))
                              : Math.floor(Math.max(0, rawBeat) / selStep) * selStep;

                            const ref: SelectedClipRef = {
                              trackId: track.id,
                              clipId: clip.id,
                              clipKind: 'midi',
                            };

                            if (e.shiftKey || e.ctrlKey || e.metaKey) {
                              lastInteractionFocusRef.current = 'clip';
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
                            const snappedPoint = freeMode
                              ? Math.max(0, Number(rawBeat.toFixed(10)))
                              : snapBeatToGrid(rawBeat, selStep);
                            const clampedPointBeat = Math.max(
                              clip.startBeat,
                              Math.min(clip.startBeat + clipDur, snappedPoint)
                            );
                            setSelection(null);
                            setSelectedClips([]);
                            setSelectedClip(null);
                            setSelectingRange({
                              trackId: track.id,
                              clipId: clip.id,
                              clipKind: 'midi',
                              clipStart: clip.startBeat,
                              clipEnd: clip.startBeat + clipDur,
                              clipName: midiClipDisplayName,
                              anchorBeat: clamped,
                              rawAnchorBeat: rawBeat,
                              pointClickBeat: clampedPointBeat,
                              snapStepBeats: selStep,
                              startX: e.clientX,
                              startY: e.clientY,
                              startRowIdx: trackIdx,
                              hasMoved: false,
                            });
                            if (clipHoldTimerRef.current !== null) {
                              window.clearTimeout(clipHoldTimerRef.current);
                            }
                            const holdStartX = e.clientX;
                            const holdStartY = e.clientY;
                            const holdClipId = clip.id;
                            const holdTrackId = track.id;
                            const holdClipName = midiClipDisplayName;
                            const holdClipColor = clip.color || track.color;
                            const holdStartBeat = clip.startBeat;
                            const holdDurationBeats = clipDur;
                            const holdRef = ref;
                            const wasMultiSelected = isMultiMidiClipSelected;
                            clipHoldTimerRef.current = window.setTimeout(() => {
                              clipHoldTimerRef.current = null;
                              const now =
                                typeof performance !== 'undefined' ? performance.now() : Date.now();
                              const initialWiggle = createInitialDragWiggleState(
                                holdStartX,
                                holdStartY,
                                now
                              );
                              dragWiggleRef.current = initialWiggle;
                              setDragPointerPos({ x: holdStartX, y: holdStartY });
                              setDragWiggleTransform(
                                formatDragWiggleTransform(
                                  initialWiggle.angleDeg,
                                  initialWiggle.scale,
                                  initialWiggle.liftY
                                )
                              );
                              setSelectingRange(null);
                              setMarqueeDrag(null);
                              setSelection(null);
                              setGridHighlight(null);
                              lastInteractionFocusRef.current = 'clip';
                              if (!wasMultiSelected) {
                                setSelectedClips([holdRef]);
                              }
                              setSelectedClip({
                                trackId: holdTrackId,
                                clipId: holdClipId,
                                clipKind: 'midi',
                                startBeat: holdStartBeat,
                                durationBeats: holdDurationBeats,
                                name: holdClipName,
                              });
                              setDraggingClip({
                                sourceTrackId: holdTrackId,
                                clipId: holdClipId,
                                clipKind: 'midi',
                                clipName: holdClipName,
                                clipColor: holdClipColor,
                                initialStartBeat: holdStartBeat,
                                durationBeats: holdDurationBeats,
                                targetTrackId: holdTrackId,
                                targetStartBeat: holdStartBeat,
                                startX: holdStartX,
                                startY: holdStartY,
                                hasMoved: false,
                                holdReady: true,
                              });
                            }, 180);
                          }}
                          className={`flex-1 relative overflow-hidden bg-transparent ${
                            isHoldGrabbedMidiClip || isDraggingThisMidiClip
                              ? 'cursor-grabbing'
                              : 'cursor-grab'
                          }`}
                          title="Hold anywhere to drag clip to another track or new track • Quick-drag to select a note range • Double-click for Piano Roll"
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
                              overlapsAudio ? (trackH - 42) / 2 : trackH - 28
                            )}
                          </div>

                          {(() => {
                            const midiLoopLayout = computeAudioClipLoopLayout(
                              clipDur,
                              clip.sourceDurationBeats
                            );
                            if (!midiLoopLayout.isLooped) return null;
                            const midiDomWidth = Math.max(4, midiRenderEnd - midiRenderStart);
                            return midiLoopLayout.seamBeats.map((seamBeat, seamIdx) => {
                              const seamX = seamBeat * pixelsPerBeat - midiRenderStart;
                              if (seamX < 0 || seamX > midiDomWidth) return null;
                              return (
                                <div
                                  key={`midi-seam-${seamIdx}`}
                                  data-testid={`clip-loop-seam-${clip.id}-${seamIdx}`}
                                  className="absolute top-0 bottom-0 w-px border-l border-dashed pointer-events-none z-[16] opacity-65"
                                  style={{
                                    left: `${seamX}px`,
                                    borderColor: midiTokens.railColor,
                                  }}
                                />
                              );
                            });
                          })()}

                          {isClipSelected && selection && (
                            <div
                              data-testid="active-portion-highlight"
                              onMouseDown={(e) => {
                                e.stopPropagation();
                                lastInteractionFocusRef.current = 'point';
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
                              className={`absolute top-0 bottom-0 z-20 cursor-grab active:cursor-grabbing transition-opacity daw-selection-glow ${
                                draggingSelection?.hasMoved ? 'opacity-35' : 'opacity-100'
                              }`}
                              style={{
                                left: `${selLeftPx}px`,
                                width: `${selWidthPx}px`,
                                backgroundColor: 'var(--daw-selection-soft)',
                              }}
                            >
                              <AnimatedSelectionTrace variant="portion" radiusPx={2} color="var(--daw-selection)" />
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
                              initialSourceDurationBeats: clip.sourceDurationBeats,
                              pendingStartBeat: clip.startBeat,
                              pendingDurationBeats: clipDur,
                              pendingSourceDurationBeats: clip.sourceDurationBeats,
                              contactedClipIds: [],
                              startX: e.clientX,
                            });
                          }}
                          className="absolute left-0 top-0 bottom-0 w-[7px] cursor-ew-resize z-30"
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
                              initialSourceDurationBeats: clip.sourceDurationBeats,
                              pendingStartBeat: clip.startBeat,
                              pendingDurationBeats: clipDur,
                              pendingSourceDurationBeats: clip.sourceDurationBeats,
                              contactedClipIds: [],
                              startX: e.clientX,
                            });
                          }}
                          className="absolute right-0 top-0 bottom-0 w-[7px] cursor-ew-resize z-30"
                          title="Stretch End (extends & merges if brought into contact with nearby clip)"
                        />
                      </div>
                    );
                  })}
                  {!isTrackGroup && automationVisible && (
                    <TrackAutomationSurfaceOverlay
                      trackId={track.id}
                      trackColor={track.color}
                      lanes={track.automationLanes || []}
                      totalBeats={totalBars * 4}
                      pixelsPerBeat={pixelsPerBeat}
                      windowOriginPx={windowOriginPx}
                      surfaceWidthPx={timelinePixelWidth}
                      laneHeightPx={trackH}
                      volume={track.volume}
                      pan={track.pan}
                      fx={track.fx}
                      readOnly={!automationVisible}
                      focusedParamId={
                        focusedAutomationParam?.trackId === track.id
                          ? focusedAutomationParam.paramId
                          : null
                      }
                      onCommitLane={(nextLanes) => {
                        onUpdateTrack(track.id, { automationLanes: nextLanes });
                      }}
                      onAddSubLane={(materializedLane) => {
                        const existing = track.automationLanes || [];
                        const already = existing.some((l) => l.id === materializedLane.id || l.paramId === materializedLane.paramId);
                        if (already) {
                          onUpdateTrack(track.id, {
                            automationLanes: existing.map((l) =>
                              l.paramId === materializedLane.paramId ? { ...l, expanded: true } : l
                            ),
                          });
                        } else {
                          onUpdateTrack(track.id, {
                            automationLanes: [...existing, { ...materializedLane, expanded: true }],
                          });
                        }
                      }}
                    />
                  )}
                </div>
                {automationVisible && visibleAutoLanes.length > 0 && (
                  <AutomationLanesOverlay
                    lanes={visibleAutoLanes}
                    totalBeats={totalBars * 4}
                    pixelsPerBeat={pixelsPerBeat}
                    focusedParamId={
                      focusedAutomationParam?.trackId === track.id
                        ? focusedAutomationParam.paramId
                        : null
                    }
                    onUpdateLane={(updatedLane) => {
                      const nextLanes = (track.automationLanes || []).map((l) =>
                        l.id === updatedLane.id ? updatedLane : l
                      );
                      onUpdateTrack(track.id, { automationLanes: nextLanes });
                    }}
                    onRemoveLane={(laneId) => {
                      const nextLanes = (track.automationLanes || []).filter((l) => l.id !== laneId);
                      onUpdateTrack(track.id, { automationLanes: nextLanes });
                    }}
                  />
                )}
                </div>

                {/* STICKY RIGHTMOST TRACK CONTROLS */}
                {(() => {
                  const isEffectivelyMuted = evaluateGroupAndTrackMute(track, tracks);
                  const panRoutingText = describePanAudioRouting(
                    track.pan,
                    { left: 0, right: 0 },
                    isEffectivelyMuted
                  );
                  const ctrlTokens = deriveTrackVisualTokens(
                    track.color,
                    isSelected,
                    colorMode,
                    { solidMatte: isTrackSolidMatte }
                  );
                  const symbolId = resolveTrackSymbolId(track);
                  const groupColorBar = parentGroupTrack?.color;

                  if (hideRightTrackControls) {
                    return null;
                  }

                  const isFirstVisibleTrack = trackIdx === 0;
                  const isLastVisibleTrack = trackIdx === visibleArrangementTracks.length - 1;
                  const prevVisTrack = trackIdx > 0 ? visibleArrangementTracks[trackIdx - 1] : undefined;
                  const nextVisTrack = !isLastVisibleTrack ? visibleArrangementTracks[trackIdx + 1] : undefined;
                  const prevCtrlColor = prevVisTrack
                    ? deriveTrackVisualTokens(prevVisTrack.color, false, colorMode).railColor
                    : 'transparent';
                  const nextCtrlColor = nextVisTrack
                    ? deriveTrackVisualTokens(nextVisTrack.color, false, colorMode).railColor
                    : 'var(--daw-accent)';
                  const matteBg = isTrackSolidMatte ? ctrlTokens.clipBodySolidBg : undefined;
                  const isBrightMatte = isTrackSolidMatte && matteBg ? getRelativeLuminance(matteBg) > 0.42 : false;
                  const trackAuraStyle = {
                    '--tc-prev-color': prevCtrlColor,
                    '--tc-self-color': isTrackSolidMatte ? matteBg : ctrlTokens.railColor,
                    '--tc-next-color': nextCtrlColor,
                    ...(isTrackSolidMatte
                      ? {
                          '--tc-matte-bg': matteBg,
                          '--tc-matte-ink': isBrightMatte ? '#0f1713' : '#ffffff',
                          '--tc-matte-muted': isBrightMatte ? 'rgba(15, 23, 19, 0.72)' : 'rgba(255, 255, 255, 0.80)',
                          '--tc-matte-chip-bg': isBrightMatte ? 'rgba(10, 18, 14, 0.14)' : 'rgba(0, 0, 0, 0.24)',
                          '--tc-matte-chip-border': isBrightMatte ? 'rgba(10, 18, 14, 0.24)' : 'rgba(255, 255, 255, 0.20)',
                        }
                      : {}),
                  } as React.CSSProperties;

                  if (isTrackControlsMinimized) {
                    return (
                      <div
                        data-testid={`track-controls-${track.id}`}
                        data-track-controls="true"
                        data-first-track-ctrl={isFirstVisibleTrack ? 'true' : undefined}
                        data-last-track-ctrl={isLastVisibleTrack ? 'true' : undefined}
                        data-selected={isSelected ? 'true' : 'false'}
                        data-solid-matte={isTrackSolidMatte ? 'true' : 'false'}
                        data-timeline-cursor-allow="true"
                        onMouseEnter={() => {
                          clearTrackControlsAutoHide();
                          if (autoHideTrackControls) setIsTrackControlsMinimized(false);
                        }}
                        onDoubleClick={(e) => {
                          if ((e.target as HTMLElement).closest('button, input, select, [data-track-appearance-trigger="true"]')) {
                            return;
                          }
                          e.stopPropagation();
                          onSelectTrack(track.id);
                          onOpenPianoRoll(track.id, true);
                        }}
                        onMouseDown={(e) => {
                          lastInteractionFocusRef.current = 'track';
                          if ((e.ctrlKey || e.metaKey) && onSelectTracks) {
                            onSelectTracks([], track.id);
                          } else if (e.shiftKey && onSelectTracks) {
                            onSelectTracks([], undefined, track.id);
                          } else {
                            onSelectTrack(track.id);
                          }
                          setSelection(null);
                          setSelectedClip(null);
                          setSelectedClips([]);
                          setGridHighlight(null);
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          lastInteractionFocusRef.current = 'track';
                          onSelectTrack(track.id);
                          setTimelineCtxMenu({
                            x: e.clientX,
                            y: e.clientY,
                            kind: 'track',
                            trackId: track.id,
                            triggerOrigin: 'track',
                          });
                        }}
                        className={`sticky right-0 w-9 border-l border-[var(--daw-border)] py-1.5 flex flex-col items-center justify-between shrink-0 liquid-glass-track-controls z-30 overflow-hidden`}
                        style={{
                          ...trackAuraStyle,
                          borderLeft: groupColorBar ? `3px solid ${groupColorBar}` : undefined,
                        }}
                      >
                        <div className="tc-smudge-aura" aria-hidden="true" />
                        <div className="tc-spine-glow" aria-hidden="true" />
                        <div className="tc-track-divider" aria-hidden="true" />
                        <span
                          role="button"
                          tabIndex={0}
                          data-track-appearance-trigger="true"
                          data-testid={`track-logo-badge-${track.id}`}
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
                          className="relative z-10 w-6 h-6 shrink-0 rounded-[8px] tc-emblem-jewel flex items-center justify-center cursor-pointer transition-transform hover:scale-105"
                          style={{
                            color: ctrlTokens.railColor,
                          }}
                          title={`${track.name} — Customize color & instrument symbol`}
                        >
                          <InstrumentSymbolIcon symbolId={symbolId} className="w-[15px] h-[15px]" />
                        </span>
                        <div className="relative z-10 flex items-center justify-center">
                          <LiveTrackStereoMeter
                            track={track}
                            panRoutingText={panRoutingText}
                            onUpdateTrack={onUpdateTrack}
                            onVolumeInteractStart={() => onFocusTrackVolumeAutomation?.(track.id, track.volume)}
                            onVolumeInteractEnd={() => onEndTrackVolumeAutomation?.(track.id)}
                            compact
                          />
                        </div>
                        <div className="relative z-10 flex flex-col items-center gap-[3px]">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onUpdateTrack(track.id, { solo: !track.solo });
                            }}
                            className={`w-[20px] h-[14px] text-[7.5px] font-bold rounded-full flex items-center justify-center cursor-pointer transition-all ${
                              track.solo
                                ? 'bg-sky-400 text-slate-950 shadow-[0_0_8px_rgba(56,189,248,0.55)]'
                                : 'bg-black/28 text-[#8e9e95] hover:text-white hover:bg-white/[0.10]'
                            }`}
                          >
                            S
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              onUpdateTrack(track.id, { mute: !track.mute });
                            }}
                            className={`w-[20px] h-[14px] text-[7.5px] font-bold rounded-full flex items-center justify-center cursor-pointer transition-all ${
                              track.mute
                                ? 'bg-rose-500 text-white shadow-[0_0_8px_rgba(244,63,94,0.55)]'
                                : 'bg-black/28 text-[#8e9e95] hover:text-white hover:bg-white/[0.10]'
                            }`}
                          >
                            M
                          </button>
                          {track.type === 'audio' && !isTrackGroup && !isReturnTrack(track) && (
                            <>
                              <button
                                type="button"
                                data-testid={`track-arm-btn-min-${track.id}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onUpdateTrack(track.id, { recordArmed: !track.recordArmed });
                                }}
                                className={`w-[20px] h-[14px] text-[7.5px] font-bold rounded-full flex items-center justify-center cursor-pointer transition-all ${
                                  track.recordArmed
                                    ? 'bg-[#e11d48] text-white shadow-[0_0_8px_rgba(225,29,72,0.55)]'
                                    : 'bg-black/28 text-[#8e9e95] hover:text-rose-300'
                                }`}
                                title={track.recordArmed ? 'Disarm Track Recording' : 'Arm Track for Live Mic Recording'}
                              >
                                ●
                              </button>
                              <button
                                type="button"
                                data-testid={`track-input-btn-min-${track.id}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openInputPopover(track.id, e.currentTarget);
                                }}
                                className="w-[20px] h-[14px] rounded-full flex items-center justify-center bg-black/28 text-[#f43f5e] hover:text-white hover:bg-white/[0.12] cursor-pointer"
                                title={`Audio Input Routing (${formatTrackInputLabel(
                                  track.inputChannelMode || 'mono-left',
                                  trackInputDevices.find((d) => d.deviceId === (track.inputDeviceId || 'default'))?.label
                                )})`}
                                aria-label={`Audio Input Routing for ${track.name}`}
                              >
                                <Mic className="w-2.5 h-2.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  }

                  return (
                      <div
                        data-testid={`track-controls-${track.id}`}
                        data-track-controls="true"
                        data-first-track-ctrl={isFirstVisibleTrack ? 'true' : undefined}
                        data-last-track-ctrl={isLastVisibleTrack ? 'true' : undefined}
                        data-selected={isSelected ? 'true' : 'false'}
                        data-solid-matte={isTrackSolidMatte ? 'true' : 'false'}
                        data-timeline-cursor-allow="true"
                        onMouseEnter={clearTrackControlsAutoHide}
                        onMouseLeave={scheduleTrackControlsAutoHide}
                        onDoubleClick={(e) => {
                          if ((e.target as HTMLElement).closest('button, input, select, [data-track-appearance-trigger="true"], [data-track-drag-handle="true"]')) {
                            return;
                          }
                          e.stopPropagation();
                          onSelectTrack(track.id);
                          onOpenPianoRoll(track.id, true);
                        }}
                        onMouseDown={(e) => {
                        lastInteractionFocusRef.current = 'track';
                        if ((e.ctrlKey || e.metaKey) && onSelectTracks) {
                          onSelectTracks([], track.id);
                        } else if (e.shiftKey && onSelectTracks) {
                          onSelectTracks([], undefined, track.id);
                        } else {
                          onSelectTrack(track.id);
                        }
                        setSelection(null);
                        setSelectedClip(null);
                        setSelectedClips([]);
                        setGridHighlight(null);
                        if (
                          e.button === 0 &&
                          !e.ctrlKey &&
                          !e.metaKey &&
                          !e.shiftKey &&
                          onMoveTrack &&
                          tracks.length > 1 &&
                          !(e.target as HTMLElement).closest(
                            'button, input, select, [data-track-appearance-trigger="true"], [data-track-drag-handle="true"], [role="separator"], [data-knob-container]'
                          )
                        ) {
                          const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
                          const initialWiggle = createInitialDragWiggleState(e.clientX, e.clientY, now);
                          dragWiggleRef.current = initialWiggle;
                          setDragPointerPos({ x: e.clientX, y: e.clientY });
                          setDragWiggleTransform(
                            formatDragWiggleTransform(
                              initialWiggle.angleDeg,
                              initialWiggle.scale,
                              initialWiggle.liftY
                            )
                          );
                          if (trackHoldTimerRef.current !== null) {
                            window.clearTimeout(trackHoldTimerRef.current);
                          }
                          const targetTrackId = track.id;
                          setDraggingTrack({
                            trackId: track.id,
                            trackName: track.name,
                            trackColor: track.color || '#284a40',
                            sourceIndex: fullTrackIdx,
                            targetIndex: fullTrackIdx,
                            startX: e.clientX,
                            startY: e.clientY,
                            clientX: e.clientX,
                            clientY: e.clientY,
                            hasMoved: false,
                            holdReady: false,
                          });
                          trackHoldTimerRef.current = window.setTimeout(() => {
                            trackHoldTimerRef.current = null;
                            setDraggingTrack((prev) =>
                              prev && prev.trackId === targetTrackId
                                ? { ...prev, holdReady: true }
                                : prev
                            );
                          }, 180);
                        }
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        lastInteractionFocusRef.current = 'track';
                        onSelectTrack(track.id);
                        setTimelineCtxMenu({
                          x: e.clientX,
                          y: e.clientY,
                          kind: 'track',
                          trackId: track.id,
                          triggerOrigin: 'track',
                        });
                      }}
                      className={`group/tc sticky right-0 border-l border-[var(--daw-border)] py-1.5 flex flex-col justify-center gap-1.5 shrink-0 liquid-glass-track-controls z-30 overflow-hidden ${
                        isGroupedChild ? 'pl-2.5 pr-3' : 'pl-2 pr-3'
                      }`}
                      style={{
                        width: `${trackControlsWidth}px`,
                        ...trackAuraStyle,
                        borderLeft: groupColorBar ? `3.5px solid ${groupColorBar}` : undefined,
                      }}
                    >
                      <div className="tc-smudge-aura" aria-hidden="true" />
                      <div className="tc-spine-glow" aria-hidden="true" />
                      <div className="tc-track-divider" aria-hidden="true" />
                      <div
                        onMouseDown={startTrackControlsResize}
                        className="absolute left-0 top-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-[#57d99f]/45 z-50 transition-colors"
                        title="Drag side border to resize Track Controls width"
                      />
                      {/* Row 1: Subtle Grip + Sculpted Jewel Emblem + Track Name + Capsule Meter + Trash */}
                      <div className="relative z-10 flex items-center gap-1.5 min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0 shrink">
                          {onMoveTrack && tracks.length > 1 && (
                            <button
                              type="button"
                              data-track-drag-handle="true"
                              data-testid={`track-drag-handle-${track.id}`}
                              onMouseDown={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
                                const initialWiggle = createInitialDragWiggleState(e.clientX, e.clientY, now);
                                dragWiggleRef.current = initialWiggle;
                                setDragPointerPos({ x: e.clientX, y: e.clientY });
                                setDragWiggleTransform(
                                  formatDragWiggleTransform(
                                    initialWiggle.angleDeg,
                                    initialWiggle.scale,
                                    initialWiggle.liftY
                                  )
                                );
                                if (trackHoldTimerRef.current !== null) {
                                  window.clearTimeout(trackHoldTimerRef.current);
                                }
                                const targetTrackId = track.id;
                                setDraggingTrack({
                                  trackId: track.id,
                                  trackName: track.name,
                                  trackColor: track.color || '#284a40',
                                  sourceIndex: fullTrackIdx,
                                  targetIndex: fullTrackIdx,
                                  startX: e.clientX,
                                  startY: e.clientY,
                                  clientX: e.clientX,
                                  clientY: e.clientY,
                                  hasMoved: false,
                                  holdReady: false,
                                });
                                trackHoldTimerRef.current = window.setTimeout(() => {
                                  trackHoldTimerRef.current = null;
                                  setDraggingTrack((prev) =>
                                    prev && prev.trackId === targetTrackId
                                      ? { ...prev, holdReady: true }
                                      : prev
                                  );
                                }, 180);
                              }}
                              onClick={(e) => e.stopPropagation()}
                              className="w-3 h-5 -ml-0.5 flex items-center justify-center rounded-full text-[var(--daw-text-subtle)] opacity-35 group-hover/tc:opacity-100 hover:text-[var(--daw-accent)] cursor-grab active:cursor-grabbing shrink-0 transition-opacity"
                              title="Drag vertically to reorder track"
                              aria-label={`Reorder track ${track.name}`}
                            >
                              <GripVertical className="w-3 h-3" />
                            </button>
                          )}
                          {isTrackGroup && onToggleGroupCollapse && (
                            <button
                              type="button"
                              data-testid={`group-collapse-btn-${track.id}`}
                              onMouseDown={(e) => e.stopPropagation()}
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleGroupCollapse(track.id);
                              }}
                              className="w-4 h-4 rounded-full flex items-center justify-center tc-console-capsule hover:bg-[var(--daw-control-hover-bg)] text-[var(--daw-accent)] shrink-0 cursor-pointer"
                              title={
                                track.isGroupCollapsed
                                  ? 'Expand Group Tracks'
                                  : 'Collapse Group Tracks'
                              }
                            >
                              {track.isGroupCollapsed ? (
                                <ChevronRight className="w-2.5 h-2.5" />
                              ) : (
                                <ChevronDown className="w-2.5 h-2.5" />
                              )}
                            </button>
                          )}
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
                            className="w-[22px] h-[22px] shrink-0 rounded-[7px] tc-emblem-jewel flex items-center justify-center cursor-pointer transition-transform hover:scale-105"
                            style={{
                              color: ctrlTokens.railColor,
                            }}
                            title="Tap to customize infinite track color & major instrument symbol"
                          >
                            <InstrumentSymbolIcon symbolId={symbolId} className="w-[14px] h-[14px]" />
                          </span>
                          <div className="flex items-baseline gap-1 min-w-0 shrink">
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
                                className="min-w-[54px] flex-1 max-w-[110px] px-1.5 py-0 rounded-full bg-black/45 border border-[var(--daw-accent)] text-[11px] font-semibold text-[var(--daw-text)] focus:outline-none"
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
                                className="text-[11.5px] font-semibold tracking-[-0.01em] text-[var(--daw-text)] truncate cursor-text hover:underline decoration-white/30 underline-offset-2"
                                title="Double-click track name to rename"
                              >
                                {track.name}
                              </span>
                            )}
                            {isTrackGroup && (
                              <span
                                data-testid={`group-bus-badge-${track.id}`}
                                className="text-[7px] font-mono font-bold uppercase text-[var(--daw-accent)] opacity-90 shrink-0"
                                title="Group Bus Track — sums all child tracks before Master"
                              >
                                BUS
                              </span>
                            )}
                            {isReturnTrack(track) && (
                              <span
                                data-testid={`return-bus-badge-${track.id}`}
                                className="text-[7px] font-mono font-bold uppercase text-[#7dd3fc] opacity-90 shrink-0"
                                title={`Return / Aux Bus ${track.returnSlot || 'A'}`}
                              >
                                R{track.returnSlot || 'A'}
                              </span>
                            )}
                            {typeof track.mixerChannel === 'number' && (
                              <span
                                data-testid={`track-mixer-badge-${track.id}`}
                                className="text-[7px] font-mono font-semibold text-[var(--daw-accent)] opacity-80 tabular-nums shrink-0"
                                title={`Routed to Mixer Insert ${track.mixerChannel}`}
                              >
                                ·M{track.mixerChannel}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0 ml-auto">
                          <LiveTrackStereoMeter
                            track={track}
                            slim
                            panRoutingText={panRoutingText}
                            onUpdateTrack={onUpdateTrack}
                            onVolumeInteractStart={() => onFocusTrackVolumeAutomation?.(track.id, track.volume)}
                            onVolumeInteractEnd={() => onEndTrackVolumeAutomation?.(track.id)}
                          />
                          <button
                            type="button"
                            data-testid={`delete-track-btn-${track.id}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteTrack(track.id);
                            }}
                            className="w-4 h-4 rounded-full flex items-center justify-center text-[var(--daw-text-subtle)] opacity-40 group-hover/tc:opacity-100 hover:text-rose-400 hover:bg-rose-500/15 cursor-pointer shrink-0 transition-all"
                            title="Delete Track"
                          >
                            <Trash2 className="w-2.5 h-2.5" />
                          </button>
                        </div>
                      </div>

                      {/* Row 2: Sculpted Hardware Knobs & Unified Capsule S / M / Arm Console */}
                      <div
                        className="relative z-10 flex items-center justify-between gap-2 min-w-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center gap-1.5 min-w-0 shrink-0 pl-0.5">
                          {!isCompact ? (
                            <>
                              <RotaryKnob
                                label="PAN"
                                compact
                                value={track.pan}
                                min={-1}
                                max={1}
                                step={0.02}
                                defaultValue={0}
                                size={trackH > 102 ? 22 : 18}
                                color={ctrlTokens.railColor}
                                modTrackId={track.id}
                                modTargetKey="track:pan"
                                formatValue={(v) => {
                                  if (Math.abs(v) < 0.04) return 'C';
                                  return v < 0 ? `${Math.round(-v * 50)}L` : `${Math.round(v * 50)}R`;
                                }}
                                onChange={(newPan) => onUpdateTrack(track.id, { pan: newPan })}
                              />

                              <RotaryKnob
                                label="REV"
                                compact
                                value={track.fx.reverbMix}
                                min={0}
                                max={1}
                                step={0.01}
                                defaultValue={0}
                                size={trackH > 102 ? 22 : 18}
                                color="#9be28f"
                                modTrackId={track.id}
                                modTargetKey="fx:reverbMix"
                                formatValue={(v) => `${Math.round(v * 100)}%`}
                                onChange={(newRev) =>
                                  onUpdateTrack(track.id, { fx: { ...track.fx, reverbMix: newRev } })
                                }
                              />

                              {returnTracks.length > 0 && !isReturnTrack(track) && (
                                <div className="flex items-center gap-1">
                                  {returnTracks.slice(0, 2).map((ret, sIdx) => {
                                    const slot = ret.returnSlot || 'A';
                                    const sendCfg = track.sends?.[ret.id] || track.sends?.[slot];
                                    const amt = typeof sendCfg === 'number' ? sendCfg : (sendCfg?.level ?? 0);
                                    const sendColor = sIdx === 0 ? '#57d99f' : '#38bdf8';
                                    return (
                                      <RotaryKnob
                                        key={ret.id}
                                        testId={`track-send-${track.id}-${slot}`}
                                        label={`S·${slot}`}
                                        compact
                                        hideUnderText={false}
                                        value={amt}
                                        min={0}
                                        max={1}
                                        step={0.01}
                                        defaultValue={0}
                                        size={trackH > 102 ? 20 : 17}
                                        color={sendColor}
                                        formatValue={(v) => `${Math.round(v * 100)}%`}
                                        onChange={(newSendVal) => {
                                          onUpdateTrack(track.id, {
                                            sends: {
                                              ...(track.sends || {}),
                                              [ret.id]: {
                                                level: newSendVal,
                                                preFader: typeof sendCfg === 'object' ? sendCfg.preFader : false,
                                              },
                                            },
                                          });
                                        }}
                                      />
                                    );
                                  })}
                                </div>
                              )}
                            </>
                          ) : (
                            <div className="flex items-center gap-1.5 shrink-0 text-[8px] font-mono">
                              <span
                                data-testid={`track-pan-routing-${track.id}`}
                                className={`whitespace-nowrap transition-colors ${
                                  isEffectivelyMuted
                                    ? 'text-rose-300 font-semibold'
                                    : 'text-[var(--daw-text-subtle)]'
                                }`}
                                title="Stereo audio routing according to applied panning"
                              >
                                {panRoutingText}
                              </span>
                              {Boolean(track.masterFxChain && track.masterFxChain.length > 0) && (
                                <span
                                  data-testid={`track-fx-badge-${track.id}`}
                                  className="font-bold text-[var(--daw-accent)] opacity-90"
                                  title={`${track.masterFxChain!.length} FX node(s) applied`}
                                >
                                  · FX {track.masterFxChain!.length}
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0 ml-auto">
                          {track.type === 'audio' && !isTrackGroup && !isReturnTrack(track) && (() => {
                            const matchedDev = trackInputDevices.find(
                              (d) => d.deviceId === (track.inputDeviceId || 'default')
                            );
                            const inputLabel = formatTrackInputLabel(
                              track.inputChannelMode || 'mono-left',
                              matchedDev?.label
                            );
                            return (
                              <>
                                <button
                                  type="button"
                                  data-testid={`track-arm-btn-${track.id}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onUpdateTrack(track.id, { recordArmed: !track.recordArmed });
                                  }}
                                  className={`w-[20px] h-[20px] text-[8.5px] font-bold rounded-full flex items-center justify-center cursor-pointer transition-all ${
                                    track.recordArmed
                                      ? 'bg-[#e11d48] text-white shadow-[0_0_10px_rgba(225,29,72,0.58)]'
                                      : 'tc-console-capsule text-[var(--daw-text-muted)] hover:text-rose-300'
                                  }`}
                                  title={track.recordArmed ? 'Track Armed for Live Recording (click to disarm)' : 'Arm Track for Live Recording'}
                                >
                                  ●
                                </button>
                                <button
                                  type="button"
                                  data-testid={`track-input-btn-${track.id}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openInputPopover(track.id, e.currentTarget);
                                  }}
                                  className={`h-[20px] px-1.5 rounded-full flex items-center gap-0.5 text-[7.5px] font-mono font-semibold cursor-pointer transition-colors max-w-[62px] ${
                                    inputPopover?.trackId === track.id
                                      ? 'bg-[var(--daw-accent-soft)] border border-[var(--daw-accent)] text-[var(--daw-accent)]'
                                      : 'tc-console-capsule text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
                                  }`}
                                  title="Select Microphone / Line Input, Channel & Monitoring"
                                >
                                  <Mic className="w-2.5 h-2.5 shrink-0 text-[#f43f5e]" />
                                  <span className="truncate">{inputLabel}</span>
                                </button>
                              </>
                            );
                          })()}
                          <div className="flex items-center gap-[2px] p-[2px] rounded-full tc-console-capsule">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                onUpdateTrack(track.id, { solo: !track.solo });
                              }}
                                className={`w-[20px] h-[16px] text-[8.5px] font-bold rounded-full flex items-center justify-center cursor-pointer transition-all ${
                                  track.solo
                                    ? 'bg-sky-400 text-slate-950 shadow-[0_0_9px_rgba(56,189,248,0.58)]'
                                    : isTrackSolidMatte
                                    ? 'tc-matte-ink opacity-85 hover:opacity-100 hover:bg-black/15'
                                    : 'text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] hover:bg-white/[0.08]'
                                }`}
                                title="Solo Track"
                              >
                                S
                              </button>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onUpdateTrack(track.id, { mute: !track.mute });
                                }}
                                className={`w-[20px] h-[16px] text-[8.5px] font-bold rounded-full flex items-center justify-center cursor-pointer transition-all ${
                                  track.mute
                                    ? 'bg-rose-500 text-white shadow-[0_0_9px_rgba(244,63,94,0.58)]'
                                    : parentGroupTrack?.mute
                                    ? 'bg-rose-500/40 text-rose-100'
                                    : isTrackSolidMatte
                                    ? 'tc-matte-ink opacity-85 hover:opacity-100 hover:bg-black/15'
                                    : 'text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] hover:bg-white/[0.08]'
                                }`}
                              title="Mute Track"
                            >
                              M
                            </button>
                          </div>
                        </div>
                      </div>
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
          {visibleTrackRange.bottomSpacerPx > 0 && (
            <div
              aria-hidden="true"
              className="shrink-0 pointer-events-none"
              style={{ height: `${visibleTrackRange.bottomSpacerPx}px` }}
            />
          )}

          {/* PERSISTENT MASTER TRACK ROW (Includes Master Automation Lanes + Integrated Send/Return Buses Drawer) */}
          {(() => {
            const visibleMasterAutoLanes = automationVisible ? (_masterAutomationLanes || []) : [];
            const masterAutoH = visibleMasterAutoLanes.reduce(
              (acc, l) => acc + (l.expanded ? 112 : 70) + 2,
              0
            );
            const masterLaneBaseH = automationVisible ? 76 : 66;
            const masterRowH = masterLaneBaseH + masterAutoH;

            return (
              <div className="flex flex-col shrink-0">
                <div
                  data-testid="master-track-row"
                  data-selected={isMasterSelected ? 'true' : 'false'}
                  title="Master Track • Main Stereo Bus • Click to select & inspect in Spectrum Analyzer"
                  onClick={() => {
                    if (onSelectMaster) onSelectMaster();
                    else onOpenSpectrumAnalyzer?.('master');
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    if (onSelectMaster) onSelectMaster();
                    else onOpenSpectrumAnalyzer?.('master');
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'copy';
                    if (dragOverTarget !== 'master') setDragOverTarget('master');
                  }}
                  onDragLeave={(e) => {
                    if (
                      dragOverTarget === 'master' &&
                      !e.currentTarget.contains(e.relatedTarget as Node)
                    ) {
                      setDragOverTarget(null);
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setDragOverTarget(null);
                    const isSpec = e.dataTransfer.getData('spectrum-analyzer') === '1';
                    const jsonStr = e.dataTransfer.getData('application/json');
                    let parsed: any = null;
                    if (jsonStr) {
                      try {
                        parsed = JSON.parse(jsonStr);
                      } catch {
                        parsed = null;
                      }
                    }
                    if (isSpec || parsed?.dragKind === 'spectrumAnalyzer') {
                      onOpenSpectrumAnalyzer?.('master');
                      return;
                    }
                    if (parsed?.dragKind === 'masterDynamics') {
                      onDropAssetOnTrack?.('master', 0, { kind: 'masterDynamics' });
                      return;
                    }
                    if (parsed?.dragKind === 'masterFx' && parsed.effectId) {
                      onDropAssetOnTrack?.('master', 0, {
                        kind: 'masterFx',
                        masterFxId: parsed.effectId,
                        openEqEditor: Boolean(parsed.openEqEditor),
                      });
                      return;
                    }
                    const masterVstId = parsed?.vstPluginId || parsed?.pluginId || parsed?.vstId;
                    if (parsed?.dragKind === 'vst' && masterVstId) {
                      onDropAssetOnTrack?.('master', 0, { kind: 'vst', vstPluginId: masterVstId, vstPluginName: parsed.name });
                      return;
                    }
                    const vstId = e.dataTransfer.getData('vst-id') || e.dataTransfer.getData('text/plain');
                    if (vstId) {
                      onDropAssetOnTrack?.('master', 0, { kind: 'vst', vstPluginId: vstId });
                    }
                  }}
                  className={`flex items-stretch relative select-none shrink-0 transition-colors cursor-pointer ${
                    dragOverTarget === 'master'
                      ? 'bg-[var(--daw-accent-soft)] ring-1 ring-inset ring-[var(--daw-accent)]'
                      : isMasterSelected
                      ? 'bg-[color-mix(in_srgb,var(--daw-selection)_2.5%,transparent)]'
                      : 'bg-transparent'
                  }`}
                  style={{
                    height: `${masterRowH}px`,
                    boxShadow:
                      isMasterSelected && dragOverTarget !== 'master'
                        ? 'inset 2px 0 0 color-mix(in srgb, var(--daw-selection) 38%, transparent)'
                        : undefined,
                  }}
                >
                  {/* Master Timeline Lane + Optional Master Automation Curves */}
                  <div
                    className="flex flex-col shrink-0"
                    style={{
                      width: `${timelinePixelWidth}px`,
                      boxShadow:
                        dragOverTarget === 'master'
                          ? 'inset 0 -1px 0 var(--daw-accent)'
                          : undefined,
                    }}
                  >
                    <div
                      data-testid="master-track-lane"
                      data-timeline-surface="true"
                      data-timeline-cursor-quiet="true"
                      className="relative flex-1 shrink-0 overflow-hidden flex items-start pt-1.5 px-4"
                      style={{ width: `${timelinePixelWidth}px`, minHeight: `${masterLaneBaseH}px` }}
                    >
                      <div className="sticky left-4 flex items-center gap-2 text-[9px] font-mono text-[#768a7f] pointer-events-none">
                        <span className="px-1.5 py-0.5 rounded bg-black/25 border border-white/[0.06] text-[#9eb2a7]">
                          MASTER STEREO OUT
                        </span>
                        {returnTracks.length > 0 && (
                          <span className="text-[#7dd3fc]/80">
                            · {returnTracks.length} Return Bus{returnTracks.length > 1 ? 'es' : ''} Routed
                          </span>
                        )}
                      </div>
                      {automationVisible && (
                        <TrackAutomationSurfaceOverlay
                          trackId="master"
                          trackColor="#57d99f"
                          lanes={_masterAutomationLanes || []}
                          totalBeats={totalBars * 4}
                          pixelsPerBeat={pixelsPerBeat}
                          windowOriginPx={windowOriginPx}
                          surfaceWidthPx={timelinePixelWidth}
                          laneHeightPx={masterLaneBaseH}
                          volume={masterVolume}
                          readOnly={!automationVisible}
                          focusedParamId={
                            focusedAutomationParam?.trackId === 'master'
                              ? focusedAutomationParam.paramId
                              : null
                          }
                          isMaster
                          onCommitLane={(_nextLanes, editedLane) => {
                            _onUpdateMasterAutomationLane?.(editedLane);
                          }}
                          onAddSubLane={(materializedLane) => {
                            _onUpdateMasterAutomationLane?.({ ...materializedLane, expanded: true });
                          }}
                        />
                      )}
                    </div>
                    {automationVisible && visibleMasterAutoLanes.length > 0 && (
                      <AutomationLanesOverlay
                        lanes={visibleMasterAutoLanes}
                        totalBeats={totalBars * 4}
                        pixelsPerBeat={pixelsPerBeat}
                        focusedParamId={
                          focusedAutomationParam?.trackId === 'master'
                            ? focusedAutomationParam.paramId
                            : null
                        }
                        onUpdateLane={(updatedLane) => _onUpdateMasterAutomationLane?.(updatedLane)}
                        onRemoveLane={(laneId) => onRemoveMasterAutomationLane?.(laneId)}
                      />
                    )}
                  </div>

                  {/* Sticky Right Master Track Controls */}
                  {!hideRightTrackControls && (() => {
                    const lastVisTrack = visibleArrangementTracks[visibleArrangementTracks.length - 1];
                    const lastVisTokens = lastVisTrack
                      ? deriveTrackVisualTokens(lastVisTrack.color, false, colorMode)
                      : null;
                    const lastVisColor = lastVisTokens ? lastVisTokens.railColor : 'var(--daw-accent)';
                    const firstRetColor = returnsExpanded && returnTracks[0]
                      ? deriveTrackVisualTokens(returnTracks[0].color || '#38bdf8', false, colorMode).railColor
                      : '#38bdf8';
                    const masterIsMatte =
                      masterSolidMatte ||
                      (visibleArrangementTracks.length > 0 && visibleArrangementTracks.every((t) => Boolean(t.solidMatte)));
                    const masterMatteBg = masterIsMatte
                      ? deriveTrackVisualTokens(
                          lastVisTrack?.color || '#284a40',
                          false,
                          colorMode,
                          { solidMatte: true }
                        ).clipBodySolidBg
                      : undefined;
                    const isBrightMasterMatte =
                      masterIsMatte && masterMatteBg ? getRelativeLuminance(masterMatteBg) > 0.42 : false;
                    const masterAuraStyle = {
                      '--tc-prev-color': lastVisColor,
                      '--tc-self-color': masterIsMatte ? masterMatteBg : 'var(--daw-accent)',
                      '--tc-next-color': firstRetColor,
                      ...(masterIsMatte
                        ? {
                            '--tc-matte-bg': masterMatteBg,
                            '--tc-matte-ink': isBrightMasterMatte ? '#0f1713' : '#ffffff',
                            '--tc-matte-muted': isBrightMasterMatte ? 'rgba(15, 23, 19, 0.72)' : 'rgba(255, 255, 255, 0.80)',
                            '--tc-matte-chip-bg': isBrightMasterMatte ? 'rgba(10, 18, 14, 0.14)' : 'rgba(0, 0, 0, 0.24)',
                            '--tc-matte-chip-border': isBrightMasterMatte ? 'rgba(10, 18, 14, 0.24)' : 'rgba(255, 255, 255, 0.20)',
                          }
                        : {}),
                    } as React.CSSProperties;

                    return isTrackControlsMinimized ? (
                    <div
                      data-testid="master-track-controls"
                      data-track-controls="true"
                      data-master-track-ctrl="true"
                      data-selected={isMasterSelected ? 'true' : 'false'}
                      data-solid-matte={masterIsMatte ? 'true' : 'false'}
                      data-timeline-cursor-allow="true"
                      className="sticky right-0 w-9 border-l border-[var(--daw-border)] py-1.5 flex flex-col items-center justify-between shrink-0 liquid-glass-track-controls z-30 overflow-hidden"
                      style={masterAuraStyle}
                    >
                      <div className="tc-smudge-aura" aria-hidden="true" />
                      <div className="tc-spine-glow" aria-hidden="true" />
                      <div className="tc-track-divider" aria-hidden="true" />
                      <button
                        type="button"
                        data-testid="master-spectrum-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (onSelectMaster) onSelectMaster();
                          else onOpenSpectrumAnalyzer?.('master');
                        }}
                        className={`relative z-10 text-[8.5px] font-bold font-mono w-6 h-5 rounded-[7px] tc-emblem-jewel flex items-center justify-center cursor-pointer transition-all ${
                          isMasterSelected
                            ? 'text-[var(--daw-accent)]'
                            : 'text-[var(--daw-text)] hover:text-[var(--daw-accent)]'
                        }`}
                        title="Select Master & Open Spectrum Analyzer"
                      >
                        M
                      </button>
                      <div className="relative z-10">
                        <LiveMasterTruePeakBadge compact />
                      </div>
                      <div className="relative z-10">
                        <LiveMasterStereoMeter
                          masterVolume={masterVolume}
                          onMasterVolumeChange={onMasterVolumeChange}
                          onInteractStart={onFocusMasterVolumeAutomation}
                          onInteractEnd={onEndMasterVolumeAutomation}
                          compact
                        />
                      </div>
                    </div>
                  ) : (
                    <div
                      data-testid="master-track-controls"
                      data-track-controls="true"
                      data-master-track-ctrl="true"
                      data-selected={isMasterSelected ? 'true' : 'false'}
                      data-solid-matte={masterIsMatte ? 'true' : 'false'}
                      data-timeline-cursor-allow="true"
                      className="sticky right-0 border-l border-[var(--daw-border)] pl-2.5 pr-3 py-1.5 flex flex-col justify-center gap-1.5 shrink-0 liquid-glass-track-controls z-30 overflow-hidden"
                      style={{
                        width: `${trackControlsWidth}px`,
                        ...masterAuraStyle,
                      }}
                    >
                      <div className="tc-smudge-aura" aria-hidden="true" />
                      <div className="tc-spine-glow" aria-hidden="true" />
                      <div className="tc-track-divider" aria-hidden="true" />
                      <div
                        onMouseDown={startTrackControlsResize}
                        className="absolute left-0 top-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-[#57d99f]/45 z-50 transition-colors"
                        title="Drag side border to resize Track Controls width"
                      />
                      {/* Master Row 1: Sculpted Prism Emblem + Master Title + Ret Pill + Capsule Meter */}
                      <div className="relative z-10 flex items-center gap-1.5 min-w-0">
                        <div className="flex items-center gap-1.5 shrink-0 min-w-0">
                          <span className="w-[22px] h-[22px] rounded-[7px] tc-emblem-jewel shrink-0 flex items-center justify-center text-[var(--daw-accent)] tc-matte-ink">
                            <Volume2 className="w-3.5 h-3.5" />
                          </span>
                          <span className="text-[11.5px] font-bold tracking-[-0.01em] text-[var(--daw-text)] whitespace-nowrap tc-matte-ink">
                            Master
                          </span>
                          <button
                            type="button"
                            data-testid="master-returns-toggle-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              setReturnsExpanded((prev) => !prev);
                            }}
                            className={`flex items-center gap-0.5 px-1.5 h-[17px] rounded-full text-[7.5px] font-mono font-bold transition-colors cursor-pointer shrink-0 ${
                              returnsExpanded
                                ? 'bg-[#38bdf8]/18 border border-[#38bdf8]/40 text-[#7dd3fc]'
                                : 'tc-console-capsule text-[var(--daw-text-muted)] hover:text-white'
                            }`}
                            title="Show/Hide Master Send & Return Buses (Ableton Style)"
                          >
                            {returnsExpanded ? (
                              <ChevronDown className="w-2.5 h-2.5" />
                            ) : (
                              <ChevronRight className="w-2.5 h-2.5" />
                            )}
                            <span>Ret {returnTracks.length}</span>
                          </button>
                        </div>
                        <div className="ml-auto shrink-0">
                          <LiveMasterStereoMeter
                            slim
                            masterVolume={masterVolume}
                            onMasterVolumeChange={onMasterVolumeChange}
                            onInteractStart={onFocusMasterVolumeAutomation}
                            onInteractEnd={onEndMasterVolumeAutomation}
                          />
                        </div>
                      </div>

                      {/* Master Row 2: Unified Capsule Action Dock + True Peak Capsule */}
                      <div className="relative z-10 flex items-center justify-between gap-2 min-w-0">
                        <div className="flex items-center gap-0.5 p-[2px] rounded-full tc-console-capsule shrink-0">
                          {automationVisible && (
                            <button
                              type="button"
                              data-testid="master-add-auto-btn"
                              onClick={(e) => {
                                e.stopPropagation();
                                onFocusMasterVolumeAutomation?.();
                              }}
                              className="px-1.5 h-[16px] rounded-full text-[7.5px] font-mono font-bold bg-[var(--daw-accent-soft)] text-[var(--daw-accent)] hover:bg-[var(--daw-accent)] hover:text-[var(--daw-accent-ink)] cursor-pointer shrink-0 transition-colors"
                              title="Show Master Volume Automation Curve"
                            >
                              +A
                            </button>
                          )}
                          {onOpenMasterAbleEq && (
                            <button
                              type="button"
                              data-testid="master-row-able-eq-btn"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenMasterAbleEq();
                              }}
                              className="flex items-center gap-0.5 text-[7.5px] font-mono font-semibold uppercase px-1.5 h-[16px] rounded-full text-[var(--daw-text)] hover:bg-white/[0.10] hover:text-[var(--daw-accent)] transition-colors cursor-pointer shrink-0"
                              title="Open AbleEQ Pro on Master Bus (24-Band Parametric, Dynamic, Spectral & M/S EQ)"
                            >
                              <SlidersHorizontal className="w-2.5 h-2.5 text-[var(--daw-accent)]" />
                              <span>EQ</span>
                            </button>
                          )}
                          {onOpenMasterLimiter && (
                            <button
                              type="button"
                              data-testid="master-row-limiter-btn"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenMasterLimiter();
                              }}
                              className="flex items-center gap-0.5 text-[7.5px] font-mono font-semibold uppercase px-1.5 h-[16px] rounded-full text-[var(--daw-text)] hover:bg-white/[0.10] hover:text-[var(--daw-accent)] transition-colors cursor-pointer shrink-0"
                              title="Open Master Soft Clipper & Brickwall Limiter"
                            >
                              <Shield className="w-2.5 h-2.5 text-[var(--daw-accent)]" />
                              <span>Lim</span>
                            </button>
                          )}
                          <button
                            type="button"
                            data-testid="master-spectrum-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (onSelectMaster) onSelectMaster();
                              else onOpenSpectrumAnalyzer?.('master');
                            }}
                            className={`flex items-center gap-0.5 text-[7.5px] font-mono font-semibold uppercase px-1.5 h-[16px] rounded-full transition-colors cursor-pointer shrink-0 ${
                              isMasterSelected
                                ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] font-bold'
                                : 'text-[var(--daw-accent)] hover:bg-white/[0.10]'
                            }`}
                            title="Open Spectrum Analyzer for Master Bus (Out 1/2)"
                          >
                            <Activity className="w-2.5 h-2.5" />
                            <span>Spec</span>
                          </button>
                        </div>
                        <LiveMasterTruePeakBadge />
                      </div>
                    </div>
                  );
                  })()}
                </div>

                {/* ABLETON-STYLE MASTER RETURNS / SEND FX DRAWER (Lives directly inside Master Track Section) */}
                <div
                  data-testid="master-returns-drawer"
                  className="flex flex-col shrink-0 bg-transparent"
                >
                  {/* Sub-header Bar for Send & Return FX Inside Master */}
                  <div className="flex items-stretch h-7">
                    <div
                      className="flex items-center px-4 shrink-0 text-[9px] font-mono text-[var(--daw-text-subtle)] bg-transparent"
                      style={{ width: `${timelinePixelWidth}px` }}
                    >
                      <button
                        type="button"
                        onClick={() => setReturnsExpanded((prev) => !prev)}
                        className="sticky left-4 flex items-center gap-1.5 hover:text-[var(--daw-text)] cursor-pointer"
                      >
                        {returnsExpanded ? (
                          <ChevronDown className="w-3 h-3 text-[#0284c7] dark:text-[#38bdf8]" />
                        ) : (
                          <ChevronRight className="w-3 h-3 text-[#0284c7] dark:text-[#38bdf8]" />
                        )}
                        <Sliders className="w-3 h-3 text-[#0284c7] dark:text-[#38bdf8]" />
                        <span className="font-bold uppercase tracking-wider text-[var(--daw-text-muted)]">
                          Master Send &amp; Return Buses ({returnTracks.length})
                        </span>
                        <span className="text-[8.5px] opacity-75 hidden sm:inline">
                          · Drop Reverb, Delay, Chorus or VST FX onto any Return bus below
                        </span>
                      </button>
                    </div>
                    {!hideRightTrackControls && (() => {
                      const auxNextColor = returnsExpanded && returnTracks[0]
                        ? deriveTrackVisualTokens(returnTracks[0].color || '#38bdf8', false, colorMode).railColor
                        : 'transparent';
                      const lastVisTrack = visibleArrangementTracks[visibleArrangementTracks.length - 1];
                      const auxIsMatte =
                        masterSolidMatte ||
                        (visibleArrangementTracks.length > 0 && visibleArrangementTracks.every((t) => Boolean(t.solidMatte)));
                      const auxMatteBg = auxIsMatte
                        ? deriveTrackVisualTokens(
                            returnTracks[0]?.color || lastVisTrack?.color || '#284a40',
                            false,
                            colorMode,
                            { solidMatte: true }
                          ).clipBodySolidBg
                        : undefined;
                      const isBrightAuxMatte =
                        auxIsMatte && auxMatteBg ? getRelativeLuminance(auxMatteBg) > 0.42 : false;
                      const auxAuraStyle = {
                        '--tc-prev-color': 'var(--daw-accent)',
                        '--tc-self-color': auxIsMatte ? auxMatteBg : (returnsExpanded && returnTracks[0] ? auxNextColor : '#38bdf8'),
                        '--tc-next-color': auxNextColor,
                        ...(auxIsMatte
                          ? {
                              '--tc-matte-bg': auxMatteBg,
                              '--tc-matte-ink': isBrightAuxMatte ? '#0f1713' : '#ffffff',
                              '--tc-matte-muted': isBrightAuxMatte ? 'rgba(15, 23, 19, 0.72)' : 'rgba(255, 255, 255, 0.80)',
                              '--tc-matte-chip-bg': isBrightAuxMatte ? 'rgba(10, 18, 14, 0.14)' : 'rgba(0, 0, 0, 0.24)',
                              '--tc-matte-chip-border': isBrightAuxMatte ? 'rgba(10, 18, 14, 0.24)' : 'rgba(255, 255, 255, 0.20)',
                            }
                          : {}),
                      } as React.CSSProperties;
                      return (
                        <div
                          data-master-track-ctrl="true"
                          data-solid-matte={auxIsMatte ? 'true' : 'false'}
                          className={`sticky right-0 border-l border-[var(--daw-border)] overflow-hidden flex items-center justify-between shrink-0 liquid-glass-track-controls z-30 ${
                            isTrackControlsMinimized ? 'w-9 justify-center px-0' : 'pl-2.5 pr-3'
                          } ${!returnsExpanded || returnTracks.length === 0 ? 'rounded-b-[12px]' : ''}`}
                          style={{
                            ...(isTrackControlsMinimized ? {} : { width: `${trackControlsWidth}px` }),
                            ...auxAuraStyle,
                          }}
                        >
                          <div className="tc-smudge-aura" aria-hidden="true" />
                          <div className={`tc-spine-glow ${!returnsExpanded || returnTracks.length === 0 ? 'rounded-b-full' : ''}`} aria-hidden="true" />
                          {returnsExpanded && returnTracks.length > 0 && (
                            <div className="tc-track-divider" aria-hidden="true" />
                          )}
                          {!isTrackControlsMinimized && (
                            <span className="relative z-10 text-[8px] font-mono font-semibold text-[var(--daw-text-subtle)] uppercase tracking-[0.06em] tc-matte-muted">
                              Aux Returns (A–L)
                            </span>
                          )}
                          {onAddReturnTrack && (
                            <button
                              type="button"
                              data-testid="add-return-track-btn"
                              onClick={(e) => {
                                e.stopPropagation();
                                setReturnsExpanded(true);
                                onAddReturnTrack();
                              }}
                              className="relative z-10 px-2 h-[18px] rounded-full border border-[#38bdf8]/45 bg-[#38bdf8]/15 hover:bg-[#38bdf8] hover:text-[#05141c] text-[#0369a1] dark:text-[#7dd3fc] text-[8px] font-mono font-bold flex items-center gap-0.5 shrink-0 transition-colors cursor-pointer whitespace-nowrap"
                              title="Add Return / Aux Bus inside Master Track (Slots A–L)"
                            >
                              <Plus className="w-2.5 h-2.5" />
                              {!isTrackControlsMinimized && <span>Return</span>}
                            </button>
                          )}
                        </div>
                      );
                    })()}
                  </div>

                  {/* Nested Return Bus Sub-Rows */}
                  {returnsExpanded &&
                    returnTracks.map((ret, retIdx) => {
                      const isLastReturnTrack = retIdx === returnTracks.length - 1;
                      const isRetSelected = !isMasterSelected && (ret.id === selectedTrackId || selectedTrackIdSet.has(ret.id));
                      const retAutoLanes = automationVisible ? ret.automationLanes || [] : [];
                      const retAutoH = retAutoLanes.reduce(
                        (acc, l) => acc + (l.expanded ? 112 : 70) + 2,
                        0
                      );
                      const retBaseH = Math.max(58, ret.trackHeight || 58);
                      const retTotalH = retBaseH + retAutoH;
                      const retTokens = deriveTrackVisualTokens(ret.color || '#284a40', isRetSelected, colorMode);
                      const retMuted = evaluateGroupAndTrackMute(ret, tracks);
                      const retPanRouting = describePanAudioRouting(ret.pan, { left: 0, right: 0 }, retMuted);

                      return (
                        <div
                          key={ret.id}
                          data-track-row-id={ret.id}
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            onSelectTrack(ret.id);
                            onOpenPianoRoll(ret.id, true);
                          }}
                          onDragOver={(e) => {
                            e.preventDefault();
                            e.dataTransfer.dropEffect = 'copy';
                            if (dragOverTarget !== ret.id) setDragOverTarget(ret.id);
                          }}
                          onDragLeave={(e) => {
                            if (
                              dragOverTarget === ret.id &&
                              !e.currentTarget.contains(e.relatedTarget as Node)
                            ) {
                              setDragOverTarget(null);
                            }
                          }}
                          onDrop={(e) => {
                            e.stopPropagation();
                            handleDropOnTarget(e, ret.id);
                          }}
                          className={`flex items-stretch relative select-none transition-colors cursor-pointer ${
                            dragOverTarget === ret.id
                              ? 'bg-[#38bdf8]/15 ring-1 ring-inset ring-[#38bdf8]'
                              : isRetSelected
                              ? 'bg-[color-mix(in_srgb,var(--daw-selection)_2.5%,transparent)]'
                              : 'bg-transparent'
                          }`}
                          style={{
                            height: `${retTotalH}px`,
                            boxShadow: isRetSelected
                              ? 'inset 2px 0 0 color-mix(in srgb, var(--daw-selection) 32%, transparent)'
                              : undefined,
                          }}
                        >
                          {/* Return Timeline Surface & Return Automation */}
                          <div
                            className="flex flex-col shrink-0 bg-black/15 hover:bg-white/[0.025]"
                            style={{
                              width: `${timelinePixelWidth}px`,
                              boxShadow: `inset 0 -1px 0 ${dragOverTarget === ret.id ? '#38bdf8' : 'var(--daw-border)'}`,
                            }}
                          >
                            <div
                              data-timeline-surface="true"
                              data-timeline-lane={ret.id}
                              data-timeline-cursor-quiet="true"
                              className="relative flex-1 flex items-center px-6 overflow-hidden"
                              style={{ minHeight: `${retBaseH}px` }}
                            >
                              <div className="sticky left-6 flex items-center gap-2 text-[9px] font-mono text-[#7c948b] pointer-events-none">
                                <span className="px-1.5 py-0.5 rounded bg-[#38bdf8]/12 border border-[#38bdf8]/35 text-[#7dd3fc] font-bold">
                                  RET {ret.returnSlot || 'A'}
                                </span>
                                <span className="text-[#c7d9d0] font-semibold">{ret.name}</span>
                                <span>
                                  {ret.masterFxChain && ret.masterFxChain.length > 0
                                    ? `· ${ret.masterFxChain.length} Return FX active`
                                    : '· Built-in Aux Reverb + Drop Return FX'}
                                </span>
                              </div>
                            {automationVisible && (
                              <TrackAutomationSurfaceOverlay
                                trackId={ret.id}
                                trackColor={ret.color || '#38bdf8'}
                                lanes={ret.automationLanes || []}
                                totalBeats={totalBars * 4}
                                pixelsPerBeat={pixelsPerBeat}
                                windowOriginPx={windowOriginPx}
                                surfaceWidthPx={timelinePixelWidth}
                                laneHeightPx={retBaseH}
                                volume={ret.volume}
                                pan={ret.pan}
                                fx={ret.fx}
                                readOnly={!automationVisible}
                                focusedParamId={
                                  focusedAutomationParam?.trackId === ret.id
                                    ? focusedAutomationParam.paramId
                                    : null
                                }
                                onCommitLane={(nextLanes) => {
                                  onUpdateTrack(ret.id, { automationLanes: nextLanes });
                                }}
                                onAddSubLane={(materializedLane) => {
                                  const existing = ret.automationLanes || [];
                                  const already = existing.some(
                                    (l) => l.id === materializedLane.id || l.paramId === materializedLane.paramId
                                  );
                                  if (already) {
                                    onUpdateTrack(ret.id, {
                                      automationLanes: existing.map((l) =>
                                        l.paramId === materializedLane.paramId ? { ...l, expanded: true } : l
                                      ),
                                    });
                                  } else {
                                    onUpdateTrack(ret.id, {
                                      automationLanes: [...existing, { ...materializedLane, expanded: true }],
                                    });
                                  }
                                }}
                              />
                            )}
                            </div>
                            {automationVisible && retAutoLanes.length > 0 && (
                              <AutomationLanesOverlay
                                lanes={retAutoLanes}
                                totalBeats={totalBars * 4}
                                pixelsPerBeat={pixelsPerBeat}
                                focusedParamId={
                                  focusedAutomationParam?.trackId === ret.id
                                    ? focusedAutomationParam.paramId
                                    : null
                                }
                                onUpdateLane={(updatedLane) => {
                                  const nextLanes = (ret.automationLanes || []).map((l) =>
                                    l.id === updatedLane.id ? updatedLane : l
                                  );
                                  onUpdateTrack(ret.id, { automationLanes: nextLanes });
                                }}
                                onRemoveLane={(laneId) => {
                                  const nextLanes = (ret.automationLanes || []).filter((l) => l.id !== laneId);
                                  onUpdateTrack(ret.id, { automationLanes: nextLanes });
                                }}
                              />
                            )}
                          </div>

                          {/* Return Sticky Right Controls */}
                          {!hideRightTrackControls && (() => {
                            const prevRetColor = retIdx > 0
                              ? deriveTrackVisualTokens(returnTracks[retIdx - 1].color || '#38bdf8', false, colorMode).railColor
                              : 'var(--daw-accent)';
                            const nextRetColor = !isLastReturnTrack
                              ? deriveTrackVisualTokens(returnTracks[retIdx + 1].color || '#38bdf8', false, colorMode).railColor
                              : 'transparent';
                            const retIsMatte = Boolean(ret.solidMatte || masterSolidMatte);
                            const retMatteBg = retIsMatte
                              ? deriveTrackVisualTokens(ret.color || '#38bdf8', isRetSelected, colorMode, {
                                  solidMatte: true,
                                }).clipBodySolidBg
                              : undefined;
                            const isBrightRetMatte =
                              retIsMatte && retMatteBg ? getRelativeLuminance(retMatteBg) > 0.42 : false;
                            const retSelfColor = retIsMatte ? retMatteBg : retTokens.railColor || '#38bdf8';
                            const retAuraStyle = {
                              '--tc-prev-color': prevRetColor,
                              '--tc-self-color': retSelfColor,
                              '--tc-next-color': nextRetColor,
                              ...(retIsMatte
                                ? {
                                    '--tc-matte-bg': retMatteBg,
                                    '--tc-matte-ink': isBrightRetMatte ? '#0f1713' : '#ffffff',
                                    '--tc-matte-muted': isBrightRetMatte ? 'rgba(15, 23, 19, 0.72)' : 'rgba(255, 255, 255, 0.80)',
                                    '--tc-matte-chip-bg': isBrightRetMatte ? 'rgba(10, 18, 14, 0.14)' : 'rgba(0, 0, 0, 0.24)',
                                    '--tc-matte-chip-border': isBrightRetMatte ? 'rgba(10, 18, 14, 0.24)' : 'rgba(255, 255, 255, 0.20)',
                                  }
                                : {}),
                            } as React.CSSProperties;

                            return isTrackControlsMinimized ? (
                            <div
                              data-testid={`track-controls-${ret.id}`}
                              data-track-controls="true"
                              data-return-track-ctrl="true"
                              data-selected={isRetSelected ? 'true' : 'false'}
                              data-solid-matte={retIsMatte ? 'true' : 'false'}
                              data-timeline-cursor-allow="true"
                              onMouseDown={(e) => {
                                e.stopPropagation();
                                lastInteractionFocusRef.current = 'track';
                                onSelectTrack(ret.id);
                              }}
                              className={`sticky right-0 w-9 border-l border-[var(--daw-border)] py-1.5 flex flex-col items-center justify-between shrink-0 liquid-glass-track-controls z-30 overflow-hidden ${
                                isLastReturnTrack ? 'rounded-b-[12px]' : ''
                              }`}
                              style={retAuraStyle}
                            >
                              <div className="tc-smudge-aura" aria-hidden="true" />
                              <div className={`tc-spine-glow ${isLastReturnTrack ? 'rounded-b-full' : ''}`} aria-hidden="true" />
                              {!isLastReturnTrack && (
                                <div className="tc-track-divider" aria-hidden="true" />
                              )}
                              <span
                                data-testid={`return-bus-badge-${ret.id}`}
                                className="relative z-10 text-[7.5px] font-mono font-bold text-[#7dd3fc] w-5 h-5 rounded-[6px] tc-emblem-jewel flex items-center justify-center tc-matte-ink"
                              >
                                {ret.returnSlot || 'A'}
                              </span>
                              <div className="relative z-10">
                                <LiveTrackStereoMeter
                                  track={ret}
                                  panRoutingText={retPanRouting}
                                  onUpdateTrack={onUpdateTrack}
                                  onVolumeInteractStart={() => onFocusTrackVolumeAutomation?.(ret.id, ret.volume)}
                                  onVolumeInteractEnd={() => onEndTrackVolumeAutomation?.(ret.id)}
                                  compact
                                />
                              </div>
                            </div>
                          ) : (
                            <div
                              data-testid={`track-controls-${ret.id}`}
                              data-track-controls="true"
                              data-return-track-ctrl="true"
                              data-selected={isRetSelected ? 'true' : 'false'}
                              data-solid-matte={retIsMatte ? 'true' : 'false'}
                              data-timeline-cursor-allow="true"
                              onMouseDown={(e) => {
                                e.stopPropagation();
                                lastInteractionFocusRef.current = 'track';
                                onSelectTrack(ret.id);
                              }}
                              className={`group/tc sticky right-0 border-l border-[var(--daw-border)] pl-2.5 pr-3 py-1.5 flex flex-col justify-center gap-1 shrink-0 liquid-glass-track-controls z-30 overflow-hidden ${
                                isLastReturnTrack ? 'rounded-b-[12px]' : ''
                              }`}
                              style={{
                                width: `${trackControlsWidth}px`,
                                ...retAuraStyle,
                              }}
                            >
                              <div className="tc-smudge-aura" aria-hidden="true" />
                              <div className={`tc-spine-glow ${isLastReturnTrack ? 'rounded-b-full' : ''}`} aria-hidden="true" />
                              {!isLastReturnTrack && (
                                <div className="tc-track-divider" aria-hidden="true" />
                              )}
                              <div
                                onMouseDown={startTrackControlsResize}
                                className="absolute left-0 top-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-[#57d99f]/45 z-50 transition-colors"
                                title="Drag side border to resize Track Controls width"
                              />
                              <div className="relative z-10 flex items-center gap-1.5 min-w-0">
                                <div className="flex items-center gap-1.5 min-w-0 shrink">
                                  <span
                                    data-testid={`return-bus-badge-${ret.id}`}
                                    className="text-[7px] font-mono font-bold uppercase px-1.5 h-[18px] rounded-[6px] tc-emblem-jewel text-[#7dd3fc] flex items-center shrink-0 tc-matte-ink"
                                  >
                                    R{ret.returnSlot || 'A'}
                                  </span>
                                  <span className="text-[11px] font-semibold tracking-[-0.01em] text-[var(--daw-text)] truncate tc-matte-ink">
                                    {ret.name}
                                  </span>
                                </div>
                                <div className="flex items-center gap-1 shrink-0 ml-auto">
                                  <LiveTrackStereoMeter
                                    slim
                                    track={ret}
                                    panRoutingText={retPanRouting}
                                    onUpdateTrack={onUpdateTrack}
                                    onVolumeInteractStart={() => onFocusTrackVolumeAutomation?.(ret.id, ret.volume)}
                                    onVolumeInteractEnd={() => onEndTrackVolumeAutomation?.(ret.id)}
                                  />
                                  <button
                                    type="button"
                                    data-testid={`delete-track-btn-${ret.id}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onDeleteTrack(ret.id);
                                    }}
                                    className="w-4 h-4 rounded-full flex items-center justify-center text-[var(--daw-text-subtle)] opacity-40 group-hover/tc:opacity-100 hover:text-rose-400 hover:bg-rose-500/15 cursor-pointer shrink-0 transition-all"
                                    title="Remove Return Bus"
                                  >
                                    <Trash2 className="w-2.5 h-2.5" />
                                  </button>
                                </div>
                              </div>

                              <div
                                className="relative z-10 flex items-center justify-between gap-2"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <div className="flex items-center gap-1.5">
                                  <RotaryKnob
                                    label="REV"
                                    compact
                                    value={ret.fx.reverbMix}
                                    min={0}
                                    max={1}
                                    step={0.01}
                                    defaultValue={0.5}
                                    size={18}
                                    color={retTokens.outlineColor}
                                    onChange={(v) =>
                                      onUpdateTrack(ret.id, { fx: { ...ret.fx, reverbMix: v } })
                                    }
                                  />
                                  {Boolean(ret.masterFxChain && ret.masterFxChain.length > 0) && (
                                    <span className="text-[7.5px] font-mono font-bold text-[var(--daw-accent)] opacity-90">
                                      · FX {ret.masterFxChain!.length}
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onOpenSpectrumAnalyzer?.(ret.id);
                                    }}
                                    className="px-2 h-[18px] rounded-full text-[7.5px] font-mono font-semibold tc-console-capsule hover:bg-[var(--daw-accent-soft)] text-[var(--daw-accent)] cursor-pointer transition-colors"
                                    title="Inspect Return Bus Spectrum"
                                  >
                                    Spec
                                  </button>
                                  <div className="flex items-center gap-[2px] p-[2px] rounded-full tc-console-capsule shrink-0">
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onUpdateTrack(ret.id, { solo: !ret.solo });
                                      }}
                                      className={`w-[20px] h-[16px] text-[8.5px] font-bold rounded-full flex items-center justify-center cursor-pointer transition-all ${
                                        ret.solo
                                          ? 'bg-sky-400 text-slate-950 shadow-[0_0_9px_rgba(56,189,248,0.58)]'
                                          : 'text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] hover:bg-white/[0.08]'
                                      }`}
                                    >
                                      S
                                    </button>
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onUpdateTrack(ret.id, { mute: !ret.mute });
                                      }}
                                      className={`w-[20px] h-[16px] text-[8.5px] font-bold rounded-full flex items-center justify-center cursor-pointer transition-all ${
                                        ret.mute
                                          ? 'bg-rose-500 text-white shadow-[0_0_9px_rgba(244,63,94,0.58)]'
                                          : 'text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] hover:bg-white/[0.08]'
                                      }`}
                                    >
                                      M
                                    </button>
                                  </div>
                                </div>
                              </div>
                            </div>
                          );
                          })()}
                        </div>
                      );
                    })}
                </div>
              </div>
            );
          })()}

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
              className={`flex-1 min-h-[72px] flex items-center justify-start px-6 text-[10px] font-mono border-t transition-colors shrink-0 ${
                dragOverTarget === '__new__' ||
                (draggingClip?.hasMoved && draggingClip.targetTrackId === '__new__') ||
                (draggingSelection?.hasMoved && draggingSelection.targetTrackId === '__new__') ||
                (draggingGridSlices?.hasMoved && draggingGridSlices.targetTrackId === '__new__')
                  ? 'bg-[#1a2c22]/80 border-t-2 border-dashed border-[#57d99f] text-[#57d99f]'
                  : draggingClip?.holdReady
                  ? 'bg-[var(--daw-accent)]/8 border-t border-dashed border-[var(--daw-accent)]/55 text-[var(--daw-text)]'
                  : 'border-[color-mix(in_srgb,var(--daw-lane-divider)_55%,transparent)] bg-transparent text-[#55665d] hover:text-[#7e8f86]'
              }`}
              style={{
                width: `${timelinePixelWidth}px`,
                paddingBottom: bottomClearancePx > 0 ? `${bottomClearancePx + 16}px` : undefined,
              }}
            >
              <div className="sticky left-6 flex items-center gap-1.5 pointer-events-none">
                <Plus className="w-3.5 h-3.5" />
                <span>
                  {draggingClip?.hasMoved && draggingClip.targetTrackId === '__new__'
                    ? `Drop "${draggingClip.clipName}" here to create a new track`
                    : 'Drop samples, MP3s, instruments, or clips here to create a new track'}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Liquid Glass Track / Clip Color, Symbol & Solid Matte Popover */}
      {(() => {
        const activePopTrack = appearancePopover
          ? tracks.find((t) => t.id === appearancePopover.trackId)
          : undefined;
        const isClipTarget = appearancePopover?.targetKind === 'clip' && Boolean(appearancePopover.clipId);
        const activePopAudioClip =
          isClipTarget && activePopTrack && appearancePopover?.clipKind === 'audio'
            ? getTrackAudioClips(activePopTrack).find((c) => c.id === appearancePopover.clipId)
            : undefined;
        const activePopMidiClip =
          isClipTarget && activePopTrack && appearancePopover?.clipKind === 'midi'
            ? getTrackMidiClips(activePopTrack).find((c) => c.id === appearancePopover.clipId)
            : undefined;
        const activeClipObj = activePopAudioClip || activePopMidiClip;
        const resolvedName = isClipTarget
          ? activeClipObj?.name || activePopTrack?.name || 'Clip'
          : activePopTrack?.name || '';
        const resolvedColor = isClipTarget
          ? activeClipObj?.color || activePopTrack?.color || '#284a40'
          : activePopTrack?.color || '#284a40';
        const resolvedSolidMatte = isClipTarget
          ? Boolean(activeClipObj?.solidMatte ?? activePopTrack?.solidMatte ?? false)
          : Boolean(activePopTrack?.solidMatte);

        return (
          <TrackAppearancePopover
            isOpen={Boolean(appearancePopover && activePopTrack && (!isClipTarget || activeClipObj))}
            anchorRect={appearancePopover?.rect || null}
            targetKind={isClipTarget ? 'clip' : 'track'}
            trackName={resolvedName}
            color={resolvedColor}
            solidMatte={resolvedSolidMatte}
            symbolId={
              activePopTrack
                ? resolveTrackSymbolId(activePopTrack)
                : ('synth' as InstrumentSymbolId)
            }
            onChangeColor={(hex) => {
              if (!activePopTrack) return;
              if (isClipTarget && appearancePopover?.clipId) {
                if (appearancePopover.clipKind === 'audio') {
                  const nextTrack = updateAudioClipProperties(activePopTrack, appearancePopover.clipId, {
                    color: hex,
                  });
                  onUpdateTrack(activePopTrack.id, buildAudioClipUpdates(getTrackAudioClips(nextTrack)));
                } else {
                  const nextMidi = getTrackMidiClips(activePopTrack).map((mc) =>
                    mc.id === appearancePopover.clipId ? { ...mc, color: hex } : mc
                  );
                  onUpdateTrack(activePopTrack.id, { midiClips: nextMidi });
                }
                return;
              }
              if (isGroupTrack(activePopTrack) && onCascadeGroupColor) {
                onCascadeGroupColor(activePopTrack.id, hex);
              } else {
                onUpdateTrack(activePopTrack.id, { color: hex });
              }
            }}
            onToggleSolidMatte={(nextSolid) => {
              if (!activePopTrack) return;
              if (isClipTarget && appearancePopover?.clipId) {
                if (appearancePopover.clipKind === 'audio') {
                  const nextTrack = updateAudioClipProperties(activePopTrack, appearancePopover.clipId, {
                    solidMatte: nextSolid,
                  });
                  onUpdateTrack(activePopTrack.id, buildAudioClipUpdates(getTrackAudioClips(nextTrack)));
                } else {
                  const nextMidi = getTrackMidiClips(activePopTrack).map((mc) =>
                    mc.id === appearancePopover.clipId ? { ...mc, solidMatte: nextSolid } : mc
                  );
                  onUpdateTrack(activePopTrack.id, { midiClips: nextMidi });
                }
                return;
              }
              onUpdateTrack(activePopTrack.id, { solidMatte: nextSolid });
            }}
            onApplyFinishToAll={(nextSolid) => {
              if (isClipTarget) {
                tracks.forEach((t) => {
                  const audioClips = getTrackAudioClips(t).map((c) => ({ ...c, solidMatte: nextSolid }));
                  const midiClips = getTrackMidiClips(t).map((c) => ({ ...c, solidMatte: nextSolid }));
                  const updates: Partial<Track> = {};
                  if (audioClips.length > 0) Object.assign(updates, buildAudioClipUpdates(audioClips));
                  if (midiClips.length > 0) updates.midiClips = midiClips;
                  if (Object.keys(updates).length > 0) onUpdateTrack(t.id, updates);
                });
                return;
              }
              if (onSetAllTracksSolidMatte) {
                onSetAllTracksSolidMatte(nextSolid);
                return;
              }
              setMasterSolidMatte(nextSolid);
              tracks.forEach((t) => {
                const audioClips = getTrackAudioClips(t).map((c) => ({ ...c, solidMatte: nextSolid }));
                const midiClips = getTrackMidiClips(t).map((c) => ({ ...c, solidMatte: nextSolid }));
                const updates: Partial<Track> = { solidMatte: nextSolid };
                if (audioClips.length > 0) Object.assign(updates, buildAudioClipUpdates(audioClips));
                if (midiClips.length > 0) updates.midiClips = midiClips;
                onUpdateTrack(t.id, updates);
              });
            }}
            onApplyColorToAll={(hex) => {
              if (isClipTarget) {
                tracks.forEach((t) => {
                  const audioClips = getTrackAudioClips(t).map((c) => ({ ...c, color: hex }));
                  const midiClips = getTrackMidiClips(t).map((c) => ({ ...c, color: hex }));
                  const updates: Partial<Track> = {};
                  if (audioClips.length > 0) Object.assign(updates, buildAudioClipUpdates(audioClips));
                  if (midiClips.length > 0) updates.midiClips = midiClips;
                  if (Object.keys(updates).length > 0) onUpdateTrack(t.id, updates);
                });
                return;
              }
              tracks.forEach((t) => {
                if (!isReturnTrack(t)) {
                  onUpdateTrack(t.id, { color: hex });
                }
              });
            }}
            onApplyToTrackClips={
              isClipTarget && activePopTrack
                ? (hex, nextSolid) => {
                    const audioClips = getTrackAudioClips(activePopTrack).map((c) => ({
                      ...c,
                      color: hex,
                      solidMatte: nextSolid,
                    }));
                    const midiClips = getTrackMidiClips(activePopTrack).map((c) => ({
                      ...c,
                      color: hex,
                      solidMatte: nextSolid,
                    }));
                    const updates: Partial<Track> = {};
                    if (audioClips.length > 0) Object.assign(updates, buildAudioClipUpdates(audioClips));
                    if (midiClips.length > 0) updates.midiClips = midiClips;
                    if (Object.keys(updates).length > 0) onUpdateTrack(activePopTrack.id, updates);
                  }
                : undefined
            }
            onChangeSymbol={(symId) => {
              if (activePopTrack) {
                onUpdateTrack(activePopTrack.id, { instrumentSymbol: symId });
              }
            }}
            onClose={() => setAppearancePopover(null)}
          />
        );
      })()}

      {/* Audio / Vocal Track Input Routing & Monitoring Popover */}
      {(() => {
        const activeInputTrack = inputPopover
          ? tracks.find((t) => t.id === inputPopover.trackId)
          : undefined;
        if (!inputPopover || !activeInputTrack) return null;
        return (
          <TrackInputPopover
            track={activeInputTrack}
            anchorRect={inputPopover.rect}
            onUpdateTrack={onUpdateTrack}
            onClose={() => setInputPopover(null)}
          />
        );
      })()}

      {/* Oscilloscope-Style Context Menu for Clips, Tracks & Timeline Lanes */}
      {timelineCtxMenu && (() => {
        if (timelineCtxMenu.kind === 'ruler') {
          const rulerBeat = Math.max(0, timelineCtxMenu.beat ?? audioEngine.getExactContinuousBeat());
          const existingMarkerAtBeat = timelineMarkers.find(
            (m) => Math.abs(m.beat - rulerBeat) < 0.08
          );
          const rulerItems: DawContextMenuItem[] = [
            ...(onUpdateTimelineMarkers
              ? existingMarkerAtBeat
                ? [
                    {
                      id: 'rename-marker-at-playhead',
                      label: `Rename Marker "${existingMarkerAtBeat.name}"`,
                      icon: <Flag className="w-3 h-3" />,
                      onSelect: () => {
                        setSelectedMarkerId(existingMarkerAtBeat.id);
                        setPendingMarkerEdit({ markerId: existingMarkerAtBeat.id, isNew: false });
                      },
                    },
                    {
                      id: 'delete-marker-at-playhead',
                      label: `Delete Marker "${existingMarkerAtBeat.name}"`,
                      danger: true,
                      icon: <Trash2 className="w-3 h-3" />,
                      onSelect: () => handleDeleteMarker(existingMarkerAtBeat.id),
                    },
                  ]
                : [
                    {
                      id: 'name-marker-at-playhead',
                      label: `Name / Add Marker at ${rulerBeat.toFixed(2)}b`,
                      icon: <Flag className="w-3 h-3" />,
                      onSelect: () => handleAddMarkerAtBeat(rulerBeat, true),
                    },
                  ]
              : []),
            {
              id: 'play-from-ruler',
              label: `Play From ${rulerBeat.toFixed(2)}b`,
              icon: <Play className="w-3 h-3" />,
              onSelect: () => {
                if (onPlayFromBeat) onPlayFromBeat(rulerBeat);
                else onScrubTimeline(rulerBeat);
              },
            },
            ...(onSetLoopRange
              ? [
                  {
                    id: 'set-loop-start-ruler',
                    label: `Set Loop Start Here (${rulerBeat.toFixed(2)}b)`,
                    icon: <Repeat className="w-3 h-3" />,
                    onSelect: () => {
                      const nextEnd = Math.max(rulerBeat + 0.5, loopEndBeat > rulerBeat ? loopEndBeat : rulerBeat + 4);
                      onSetLoopRange(rulerBeat, nextEnd, true);
                    },
                  },
                  {
                    id: 'set-loop-end-ruler',
                    label: `Set Loop End Here (${rulerBeat.toFixed(2)}b)`,
                    icon: <Repeat className="w-3 h-3" />,
                    onSelect: () => {
                      const nextStart = Math.max(0, loopStartBeat < rulerBeat ? loopStartBeat : Math.max(0, rulerBeat - 4));
                      onSetLoopRange(nextStart, Math.max(nextStart + 0.5, rulerBeat), true);
                    },
                  },
                ]
              : []),
          ];

          return (
            <DawContextMenu
              x={timelineCtxMenu.x}
              y={timelineCtxMenu.y}
              title={`Playhead · ${rulerBeat.toFixed(2)}b`}
              items={rulerItems}
              onClose={() => setTimelineCtxMenu(null)}
            />
          );
        }

        const ctxTrack = tracks.find((t) => t.id === timelineCtxMenu.trackId);
        if (!ctxTrack) return null;
        const ctxTrackIdx = tracks.findIndex((t) => t.id === ctxTrack.id);
        const ctxIsGroup = isGroupTrack(ctxTrack);
        const ctxIsReturn = isReturnTrack(ctxTrack);

        if (timelineCtxMenu.kind === 'clip' && timelineCtxMenu.clipId && timelineCtxMenu.clipKind) {
          const targets = resolveActiveClipTargets();
          const activeTargets =
            targets.length > 0
              ? targets
              : [
                  {
                    trackId: timelineCtxMenu.trackId,
                    clipId: timelineCtxMenu.clipId,
                    clipKind: timelineCtxMenu.clipKind,
                  },
                ];
          const targetAudioClip =
            timelineCtxMenu.clipKind === 'audio'
              ? getTrackAudioClips(ctxTrack).find((c) => c.id === timelineCtxMenu.clipId)
              : undefined;
          const targetMidiClip =
            timelineCtxMenu.clipKind === 'midi'
              ? getTrackMidiClips(ctxTrack).find((c) => c.id === timelineCtxMenu.clipId)
              : undefined;
          const clipStart = targetAudioClip?.startBeat ?? targetMidiClip?.startBeat ?? 0;
          const clipDur = targetAudioClip?.durationBeats ?? targetMidiClip?.durationBeats ?? 4;
          const clipName = targetAudioClip?.name ?? targetMidiClip?.name ?? ctxTrack.name;
          const hasPointMarkerInClip =
            Boolean(gridHighlight?.isPointClick) &&
            gridHighlight!.trackIds.includes(ctxTrack.id) &&
            gridHighlight!.startBeat > clipStart + 0.01 &&
            gridHighlight!.startBeat < clipStart + clipDur - 0.01;
          const hasClickBeatInClip =
            timelineCtxMenu.beat !== undefined &&
            timelineCtxMenu.beat > clipStart + 0.01 &&
            timelineCtxMenu.beat < clipStart + clipDur - 0.01;
          const splitBeat = hasPointMarkerInClip
            ? gridHighlight!.startBeat
            : hasClickBeatInClip
            ? timelineCtxMenu.beat!
            : clipStart + clipDur * 0.5;
          const activeClipSelection =
            selection &&
            selection.trackId === ctxTrack.id &&
            selection.clipId === timelineCtxMenu.clipId &&
            selection.clipKind === timelineCtxMenu.clipKind
              ? selection
              : null;

          if (timelineCtxMenu.triggerOrigin === 'clip-body' && activeClipSelection) {
            const rangeItems: DawContextMenuItem[] = [
              ...(onCopyTimelineSelection
                ? [
                    {
                      id: 'copy-clip-selection',
                      label: `Copy Selected Range (${activeClipSelection.startBeat.toFixed(1)}–${activeClipSelection.endBeat.toFixed(1)}b)`,
                      shortcut: '⌘C',
                      icon: <Copy className="w-3 h-3" />,
                      onSelect: () => onCopyTimelineSelection(activeClipSelection),
                    },
                  ]
                : []),
              ...(onSplitSelectionInPlace
                ? [
                    {
                      id: 'split-clip-selection',
                      label: `Split Selection (${activeClipSelection.startBeat.toFixed(1)}–${activeClipSelection.endBeat.toFixed(1)}b)`,
                      shortcut: '⌘E',
                      icon: <Scissors className="w-3 h-3" />,
                      onSelect: () => {
                        onSplitSelectionInPlace(activeClipSelection, {
                          zeroCrossingSnap: zeroCrossingSnapEnabled,
                        });
                        setSelection(null);
                      },
                    },
                  ]
                : []),
              ...(onSetLoopRange
                ? [
                    {
                      id: 'loop-clip-selection',
                      label: `Loop Selection (${activeClipSelection.startBeat.toFixed(1)}–${activeClipSelection.endBeat.toFixed(1)}b)`,
                      icon: <Repeat className="w-3 h-3" />,
                      onSelect: () => {
                        onSetLoopRange(activeClipSelection.startBeat, activeClipSelection.endBeat, true);
                      },
                    },
                  ]
                : []),
              ...(onDeleteClipSelection
                ? [
                    {
                      id: 'delete-clip-selection',
                      label: 'Delete Selected Range',
                      shortcut: 'Del',
                      danger: true,
                      icon: <Trash2 className="w-3 h-3" />,
                      onSelect: () => {
                        onDeleteClipSelection(activeClipSelection, {
                          zeroCrossingSnap: zeroCrossingSnapEnabled,
                        });
                        setSelection(null);
                      },
                    },
                  ]
                : []),
            ];

            return (
              <DawContextMenu
                x={timelineCtxMenu.x}
                y={timelineCtxMenu.y}
                title={`Selection · ${activeClipSelection.startBeat.toFixed(1)}–${activeClipSelection.endBeat.toFixed(1)}b`}
                items={rangeItems}
                onClose={() => setTimelineCtxMenu(null)}
              />
            );
          }

          const targetMidiNotes = targetMidiClip ? getNotesInClip(ctxTrack.notes || [], targetMidiClip) : [];
          const canRenderClip =
            timelineCtxMenu.clipKind === 'audio'
              ? Boolean(targetAudioClip?.bufferId)
              : targetMidiNotes.length > 0;
          const canReverseClip =
            timelineCtxMenu.clipKind === 'audio' ? true : targetMidiNotes.length > 0;

          const activeClipSolidMatte = Boolean(
            (targetAudioClip || targetMidiClip)?.solidMatte ?? ctxTrack.solidMatte ?? false
          );
          const toggleClipSolidMatte = () => {
            if (!timelineCtxMenu.clipId || !timelineCtxMenu.clipKind) return;
            const nextVal = !activeClipSolidMatte;
            if (timelineCtxMenu.clipKind === 'audio') {
              const nextTrack = updateAudioClipProperties(ctxTrack, timelineCtxMenu.clipId, {
                solidMatte: nextVal,
              });
              onUpdateTrack(ctxTrack.id, buildAudioClipUpdates(getTrackAudioClips(nextTrack)));
            } else {
              const nextMidi = getTrackMidiClips(ctxTrack).map((mc) =>
                mc.id === timelineCtxMenu.clipId ? { ...mc, solidMatte: nextVal } : mc
              );
              onUpdateTrack(ctxTrack.id, { midiClips: nextMidi });
            }
          };

          const clipItems: DawContextMenuItem[] = [
            {
              id: 'open-clip-editor',
              label: timelineCtxMenu.clipKind === 'audio' ? 'Open Sample / Vocal Editor' : 'Open Piano Roll Editor',
              icon: <ExternalLink className="w-3 h-3" />,
              onSelect: () => {
                onSelectTrack(ctxTrack.id);
                const openPitch = shouldClipAutoOpenPitchEditor(
                  ctxTrack,
                  timelineCtxMenu.clipKind!,
                  targetAudioClip || targetMidiClip
                );
                onOpenPianoRoll(
                  ctxTrack.id,
                  true,
                  openPitch
                    ? 'pitcheditor'
                    : timelineCtxMenu.clipKind === 'audio'
                    ? 'simpler'
                    : undefined,
                  timelineCtxMenu.clipId
                );
              },
            },
            {
              id: 'rename-clip',
              label: 'Rename Clip',
              icon: <Pencil className="w-3 h-3" />,
              onSelect: () => {
                if (!timelineCtxMenu.clipId || !timelineCtxMenu.clipKind) return;
                setEditingClip({
                  trackId: ctxTrack.id,
                  clipId: timelineCtxMenu.clipId,
                  clipKind: timelineCtxMenu.clipKind,
                  originalName: clipName,
                });
                setEditingClipDraft(clipName);
              },
            },
            {
              id: 'clip-appearance',
              label: 'Color & Matte Finish...',
              icon: <Palette className="w-3 h-3" />,
              onSelect: () => {
                if (!timelineCtxMenu.clipId || !timelineCtxMenu.clipKind) return;
                openAppearancePopoverAtPoint(timelineCtxMenu.x, timelineCtxMenu.y, {
                  targetKind: 'clip',
                  trackId: ctxTrack.id,
                  clipId: timelineCtxMenu.clipId,
                  clipKind: timelineCtxMenu.clipKind,
                });
              },
            },
            {
              id: 'clip-solid-matte',
              label: 'Solid Matte Finish',
              checked: activeClipSolidMatte,
              onSelect: toggleClipSolidMatte,
            },
            { id: 'sep-clip-1', type: 'separator' },
            {
              id: 'copy-clip',
              label: activeClipSelection
                ? `Copy Selected Range (${activeClipSelection.startBeat.toFixed(1)}–${activeClipSelection.endBeat.toFixed(1)}b)`
                : activeTargets.length > 1
                ? `Copy ${activeTargets.length} Clips`
                : 'Copy Clip',
              shortcut: '⌘C',
              icon: <Copy className="w-3 h-3" />,
              onSelect: () => {
                if (activeClipSelection) onCopyTimelineSelection?.(activeClipSelection);
                else if (activeTargets[0]) onCopyWholeClip?.(activeTargets[0]);
              },
            },
            ...(onDuplicateClips
              ? [
                  {
                    id: 'dup-clip',
                    label: activeTargets.length > 1 ? 'Duplicate Clips' : 'Duplicate Clip',
                    shortcut: '⌘D',
                    icon: <CopyPlus className="w-3 h-3" />,
                    onSelect: () => {
                      const dup = onDuplicateClips(activeTargets);
                      if (dup.length > 0) {
                        setSelection(null);
                        setSelectedClips(dup);
                      }
                    },
                  },
                ]
              : []),
            ...(activeClipSelection && onSplitSelectionInPlace
              ? [
                  {
                    id: 'split-clip-selection',
                    label: `Split Selection (${activeClipSelection.startBeat.toFixed(1)}–${activeClipSelection.endBeat.toFixed(1)}b)`,
                    shortcut: '⌘E',
                    icon: <Scissors className="w-3 h-3" />,
                    onSelect: () => {
                      onSplitSelectionInPlace(activeClipSelection, {
                        zeroCrossingSnap: zeroCrossingSnapEnabled,
                      });
                      setSelection(null);
                    },
                  },
                ]
              : onSplitClipAtBeat
              ? [
                  {
                    id: 'split-clip',
                    label: `Split / Cut Clip at ${splitBeat.toFixed(2)}b`,
                    shortcut: '⌘E',
                    icon: <Scissors className="w-3 h-3" />,
                    onSelect: () => {
                      onSplitClipAtBeat(
                        ctxTrack.id,
                        timelineCtxMenu.clipId!,
                        timelineCtxMenu.clipKind!,
                        splitBeat
                      );
                    },
                  },
                ]
              : []),
            ...(onSetLoopRange
              ? [
                  {
                    id: 'loop-clip-or-selection',
                    label: activeClipSelection
                      ? `Loop Selection (${activeClipSelection.startBeat.toFixed(1)}–${activeClipSelection.endBeat.toFixed(1)}b)`
                      : `Loop Clip (${clipStart.toFixed(1)}–${(clipStart + clipDur).toFixed(1)}b)`,
                    icon: <Repeat className="w-3 h-3" />,
                    onSelect: () => {
                      if (activeClipSelection) {
                        onSetLoopRange(activeClipSelection.startBeat, activeClipSelection.endBeat, true);
                      } else {
                        onSetLoopRange(clipStart, clipStart + clipDur, true);
                      }
                    },
                  },
                ]
              : []),
            ...(timelineCtxMenu.beat !== undefined
              ? (() => {
                  const targetBeat = hasPointMarkerInClip ? gridHighlight!.startBeat : timelineCtxMenu.beat!;
                  const currentPlayhead = audioEngine.getExactContinuousBeat();
                  const isNearPlayhead = Math.abs(targetBeat - currentPlayhead) * pixelsPerBeat <= 14;
                  const existingAtPlayhead = isNearPlayhead
                    ? timelineMarkers.find((m) => Math.abs(m.beat - currentPlayhead) < 0.08)
                    : undefined;
                  return [
                    {
                      id: 'set-playhead-clip',
                      label: `Set Playhead at ${targetBeat.toFixed(2)}b`,
                      icon: <Play className="w-3 h-3" />,
                      onSelect: () => {
                        onScrubTimeline(targetBeat);
                      },
                    },
                    ...(onUpdateTimelineMarkers && isNearPlayhead
                      ? existingAtPlayhead
                        ? [
                            {
                              id: 'rename-marker-near-playhead-clip',
                              label: `Rename Marker "${existingAtPlayhead.name}"`,
                              icon: <Flag className="w-3 h-3" />,
                              onSelect: () => {
                                setSelectedMarkerId(existingAtPlayhead.id);
                                setPendingMarkerEdit({ markerId: existingAtPlayhead.id, isNew: false });
                              },
                            },
                          ]
                        : [
                            {
                              id: 'name-marker-near-playhead-clip',
                              label: `Name / Add Marker at Playhead (${currentPlayhead.toFixed(2)}b)`,
                              icon: <Flag className="w-3 h-3" />,
                              onSelect: () =>
                                handleAddMarkerAtBeat(Number(currentPlayhead.toFixed(3)), true),
                            },
                          ]
                      : []),
                  ];
                })()
              : []),
            ...(onRenderClipInPlace && activeTargets.length <= 1 && canRenderClip
              ? [
                  {
                    id: 'render-clip',
                    label: isRenderingClip ? 'Rendering Audio...' : 'Render in Place (PCM)',
                    icon: <FileAudio className="w-3 h-3" />,
                    disabled: isRenderingClip,
                    onSelect: () => {
                      void handleTriggerRenderInPlace({
                        trackId: ctxTrack.id,
                        clipId: timelineCtxMenu.clipId!,
                        clipKind: timelineCtxMenu.clipKind!,
                        startBeat: clipStart,
                        endBeat: clipStart + clipDur,
                      });
                    },
                  },
                ]
              : []),
            ...(canReverseClip
              ? [
                  {
                    id: 'reverse-clip',
                    label: targetAudioClip?.reverse ? 'Un-Reverse Clip' : 'Reverse Clip',
                    shortcut: 'R',
                    checked: Boolean(targetAudioClip?.reverse),
                    icon: <RotateCcw className="w-3 h-3" />,
                    onSelect: () => {
                      if (onReverseSelectedClip) {
                        onReverseSelectedClip({
                          trackId: ctxTrack.id,
                          clipId: timelineCtxMenu.clipId!,
                          clipKind: timelineCtxMenu.clipKind!,
                        });
                      } else if (timelineCtxMenu.clipKind === 'audio') {
                        const updatedClips = getTrackAudioClips(ctxTrack).map((c) =>
                          c.id === timelineCtxMenu.clipId ? reverseAudioClip(c) : c
                        );
                        onUpdateTrack(ctxTrack.id, buildAudioClipUpdates(updatedClips));
                      } else if (targetMidiClip) {
                        onUpdateTrack(ctxTrack.id, reverseMidiClipNotesOnTrack(ctxTrack, targetMidiClip));
                      }
                    },
                  },
                ]
              : []),
            ...(targetAudioClip
              ? ([
                  { id: 'sep-clip-audio', type: 'separator' },
                  {
                    id: 'detect-bpm',
                    label: `Detect BPM${targetAudioClip.sourceBpm ? ` (${targetAudioClip.sourceBpm.toFixed(1)})` : ''}`,
                    icon: <Activity className="w-3 h-3" />,
                    onSelect: () => onDetectClipBpm?.(ctxTrack.id, targetAudioClip.id),
                  },
                  {
                    id: 'warp-bpm',
                    label: 'Warp Match Project BPM',
                    checked: Boolean(targetAudioClip.warpToProjectBpm),
                    onSelect: () => onToggleClipWarpBpm?.(ctxTrack.id, targetAudioClip.id),
                  },
                  {
                    id: 'sync-project-bpm',
                    label: 'Sync Project Tempo to Clip',
                    onSelect: () => {
                      const val = targetAudioClip.sourceBpm ?? targetAudioClip.detectedBpm ?? bpm;
                      onSyncProjectBpmFromClip?.(Math.max(40, Math.min(240, val)));
                    },
                  },
                  {
                    id: 'shift-key',
                    label: 'Auto-Match Pitch to Project Key',
                    onSelect: () => {
                      const clipKey =
                        targetAudioClip.detectedKey ||
                        estimateMusicalKeyLabel(targetAudioClip.peaks || [], targetAudioClip.name);
                      const semi = computeSemitonesToProjectKey(clipKey, projectKeyRoot);
                      const nextTrack = updateAudioClipProperties(ctxTrack, targetAudioClip.id, {
                        pitchSemitones: semi,
                        detectedKey: clipKey,
                      });
                      onUpdateTrack(ctxTrack.id, { audioClips: nextTrack.audioClips });
                    },
                  },
                  ...(targetAudioClip.fxChain && targetAudioClip.fxChain.length > 0
                    ? [
                        {
                          id: 'clear-clip-fx',
                          label: `Clear Clip FX (${targetAudioClip.fxChain.length})`,
                          onSelect: () => {
                            const nextTrack = updateAudioClipProperties(ctxTrack, targetAudioClip.id, {
                              fxChain: [],
                            });
                            onUpdateTrack(ctxTrack.id, { audioClips: nextTrack.audioClips });
                          },
                        },
                      ]
                    : []),
                ] as DawContextMenuItem[])
              : []),
            { id: 'sep-clip-del', type: 'separator' },
            {
              id: 'delete-clip',
              label:
                activeTargets.length > 1
                  ? `Delete ${activeTargets.length} Clips`
                  : 'Delete Clip',
              shortcut: 'Del',
              danger: true,
              icon: <Trash2 className="w-3 h-3" />,
              onSelect: () => {
                onDeleteClips?.(activeTargets);
                setSelectedClips([]);
                setSelectedClip(null);
              },
            },
          ];

          return (
            <DawContextMenu
              x={timelineCtxMenu.x}
              y={timelineCtxMenu.y}
              title={activeTargets.length > 1 ? `${activeTargets.length} Clips Selected` : clipName}
              items={clipItems}
              onClose={() => setTimelineCtxMenu(null)}
            />
          );
        }

        if (timelineCtxMenu.kind === 'lane') {
          const beat = timelineCtxMenu.beat ?? 0;
          const pointBeatOnTrack =
            gridHighlight?.isPointClick && gridHighlight.trackIds.includes(ctxTrack.id)
              ? gridHighlight.startBeat
              : beat;
          const hitAudioClipForPointSplit = getTrackAudioClips(ctxTrack).find((ac) => {
            const dur = Math.max(0.05, ac.durationBeats ?? 4);
            return pointBeatOnTrack > ac.startBeat + 0.01 && pointBeatOnTrack < ac.startBeat + dur - 0.01;
          });
          const hitMidiClipForPointSplit = !hitAudioClipForPointSplit
            ? getTrackMidiClips(ctxTrack).find((mc) => {
                const dur = Math.max(0.05, mc.durationBeats ?? 4);
                return pointBeatOnTrack > mc.startBeat + 0.01 && pointBeatOnTrack < mc.startBeat + dur - 0.01;
              })
            : undefined;
          const hasLaneRangeSelection = Boolean(gridHighlight && !gridHighlight.isPointClick);
          const rangeInfo =
            hasLaneRangeSelection && gridHighlight
              ? getEmptyTracksInGridRange(tracks, gridHighlight, ctxTrack.id)
              : null;

          const laneItems: DawContextMenuItem[] = hasLaneRangeSelection && gridHighlight
            ? [
                ...(timelineCtxMenu.triggerOrigin !== 'clip-body' &&
                onCreateEmptyMidiClip &&
                rangeInfo &&
                rangeInfo.emptyTracks.length > 0
                  ? [
                      {
                        id: 'insert-midi-at-selection',
                        label:
                          rangeInfo.emptyTracks.length > 1
                            ? `Insert MIDI Clips at Selection (${rangeInfo.emptyTracks.length} tracks · ${rangeInfo.startBeat.toFixed(1)}–${rangeInfo.endBeat.toFixed(1)}b)`
                            : `Insert MIDI Clip (${rangeInfo.startBeat.toFixed(1)}–${rangeInfo.endBeat.toFixed(1)}b)`,
                        icon: <Plus className="w-3 h-3" />,
                        onSelect: () => {
                          const createdRefs: SelectedClipRef[] = [];
                          let firstCreated: ReturnType<NonNullable<typeof onCreateEmptyMidiClip>> = null;
                          for (const targetTrk of rangeInfo.emptyTracks) {
                            const created = onCreateEmptyMidiClip(
                              targetTrk.id,
                              rangeInfo.startBeat,
                              rangeInfo.durationBeats
                            );
                            if (created) {
                              if (!firstCreated) firstCreated = created;
                              createdRefs.push({
                                trackId: created.trackId,
                                clipId: created.clipId,
                                clipKind: 'midi',
                              });
                            }
                          }
                          if (createdRefs.length > 0 && firstCreated) {
                            setGridHighlight(null);
                            setSelectedClips(createdRefs);
                            setSelectedClip({
                              trackId: firstCreated.trackId,
                              clipId: firstCreated.clipId,
                              clipKind: 'midi',
                              startBeat: firstCreated.startBeat,
                              durationBeats: firstCreated.durationBeats,
                              name: firstCreated.name,
                            });
                          }
                        },
                      },
                    ]
                  : []),
                ...(timelineCtxMenu.triggerOrigin !== 'clip-body' &&
                hasClipboardItem &&
                onPasteAtPlayhead &&
                rangeInfo &&
                rangeInfo.emptyTracks.length > 0
                  ? [
                      {
                        id: 'paste-at-selection',
                        label: `Paste "${clipboardLabel || 'Clip'}" at ${rangeInfo.startBeat.toFixed(1)}b`,
                        shortcut: '⌘V',
                        icon: <ClipboardPaste className="w-3 h-3" />,
                        onSelect: () => {
                          onPasteAtPlayhead(rangeInfo.emptyTracks[0].id, rangeInfo.startBeat);
                          setGridHighlight(null);
                        },
                      },
                    ]
                  : []),
                ...(onSetLoopRange
                  ? [
                      {
                        id: 'loop-grid-selection',
                        label: `Loop Selection (${gridHighlight.startBeat.toFixed(1)}–${gridHighlight.endBeat.toFixed(1)}b)`,
                        icon: <Repeat className="w-3 h-3" />,
                        onSelect: () => {
                          onSetLoopRange(gridHighlight.startBeat, gridHighlight.endBeat, true);
                        },
                      },
                    ]
                  : []),
                ...(activeGridSlices.length > 0 && onSplitSelectionInPlace
                  ? [
                      {
                        id: 'split-grid-selection',
                        label: `Split Selection (${activeGridSlices.length} slice${activeGridSlices.length > 1 ? 's' : ''})`,
                        shortcut: '⌘E',
                        icon: <Scissors className="w-3 h-3" />,
                        onSelect: () => {
                          for (const slice of activeGridSlices) {
                            onSplitSelectionInPlace(slice, {
                              zeroCrossingSnap: zeroCrossingSnapEnabled,
                            });
                          }
                          setGridHighlight(null);
                        },
                      },
                    ]
                  : []),
                ...(activeGridSlices.length > 0 && onCopyTimelineSelection
                  ? [
                      {
                        id: 'copy-grid-selection',
                        label: 'Copy Selected Range',
                        shortcut: '⌘C',
                        icon: <Copy className="w-3 h-3" />,
                        onSelect: () => {
                          const leadSlice = activeGridSlices[0];
                          if (leadSlice) onCopyTimelineSelection(leadSlice);
                        },
                      },
                    ]
                  : []),
                ...(activeGridSlices.length > 0 && onDeleteClipSelection
                  ? [
                      {
                        id: 'delete-grid-selection',
                        label: 'Delete Selected Range',
                        shortcut: 'Del',
                        danger: true,
                        icon: <Trash2 className="w-3 h-3" />,
                        onSelect: () => {
                          for (const slice of activeGridSlices) {
                            onDeleteClipSelection(slice, {
                              zeroCrossingSnap: zeroCrossingSnapEnabled,
                            });
                          }
                          setGridHighlight(null);
                        },
                      },
                    ]
                  : []),
              ]
            : [
                ...(timelineCtxMenu.clipId && timelineCtxMenu.clipKind
                  ? (() => {
                      const bodyAudio =
                        timelineCtxMenu.clipKind === 'audio'
                          ? getTrackAudioClips(ctxTrack).find((c) => c.id === timelineCtxMenu.clipId)
                          : undefined;
                      const bodyMidi =
                        timelineCtxMenu.clipKind === 'midi'
                          ? getTrackMidiClips(ctxTrack).find((c) => c.id === timelineCtxMenu.clipId)
                          : undefined;
                      const bodyClip = bodyAudio || bodyMidi;
                      if (!bodyClip) return [];
                      const bodyClipName = bodyClip.name || ctxTrack.name;
                      const bodyClipSolidMatte = Boolean(bodyClip.solidMatte ?? ctxTrack.solidMatte ?? false);
                      return [
                        {
                          id: 'rename-clip-body',
                          label: `Rename "${bodyClipName}"`,
                          icon: <Pencil className="w-3 h-3" />,
                          onSelect: () => {
                            setEditingClip({
                              trackId: ctxTrack.id,
                              clipId: timelineCtxMenu.clipId!,
                              clipKind: timelineCtxMenu.clipKind!,
                              originalName: bodyClipName,
                            });
                            setEditingClipDraft(bodyClipName);
                          },
                        },
                        {
                          id: 'clip-body-appearance',
                          label: 'Color & Matte Finish...',
                          icon: <Palette className="w-3 h-3" />,
                          onSelect: () => {
                            openAppearancePopoverAtPoint(timelineCtxMenu.x, timelineCtxMenu.y, {
                              targetKind: 'clip',
                              trackId: ctxTrack.id,
                              clipId: timelineCtxMenu.clipId!,
                              clipKind: timelineCtxMenu.clipKind!,
                            });
                          },
                        },
                        {
                          id: 'clip-body-solid-matte',
                          label: 'Solid Matte Finish',
                          checked: bodyClipSolidMatte,
                          onSelect: () => {
                            const nextVal = !bodyClipSolidMatte;
                            if (timelineCtxMenu.clipKind === 'audio') {
                              const nextTrack = updateAudioClipProperties(ctxTrack, timelineCtxMenu.clipId!, {
                                solidMatte: nextVal,
                              });
                              onUpdateTrack(ctxTrack.id, buildAudioClipUpdates(getTrackAudioClips(nextTrack)));
                            } else {
                              const nextMidi = getTrackMidiClips(ctxTrack).map((mc) =>
                                mc.id === timelineCtxMenu.clipId ? { ...mc, solidMatte: nextVal } : mc
                              );
                              onUpdateTrack(ctxTrack.id, { midiClips: nextMidi });
                            }
                          },
                        },
                        { id: 'sep-clip-body-edit', type: 'separator' as const },
                      ];
                    })()
                  : []),
                ...(onSplitClipAtBeat && (hitAudioClipForPointSplit || hitMidiClipForPointSplit)
                  ? [
                      {
                        id: 'split-clip-at-line',
                        label: `Split / Cut "${
                          (hitAudioClipForPointSplit || hitMidiClipForPointSplit)?.name || ctxTrack.name
                        }" at ${pointBeatOnTrack.toFixed(2)}b`,
                        shortcut: '⌘E',
                        icon: <Scissors className="w-3 h-3" />,
                        onSelect: () => {
                          const target = hitAudioClipForPointSplit || hitMidiClipForPointSplit;
                          if (!target) return;
                          onSplitClipAtBeat(
                            ctxTrack.id,
                            target.id,
                            hitAudioClipForPointSplit ? 'audio' : 'midi',
                            pointBeatOnTrack
                          );
                        },
                      },
                    ]
                  : []),
                ...(timelineCtxMenu.triggerOrigin !== 'clip-body' &&
                !hitAudioClipForPointSplit &&
                !hitMidiClipForPointSplit &&
                onCreateEmptyMidiClip &&
                !ctxIsGroup &&
                !ctxIsReturn
                  ? [
                      {
                        id: 'insert-midi',
                        label: `Insert MIDI Clip at ${pointBeatOnTrack.toFixed(1)}b`,
                        icon: <Plus className="w-3 h-3" />,
                        onSelect: () => {
                          const created = onCreateEmptyMidiClip(ctxTrack.id, pointBeatOnTrack, 4);
                          if (created) {
                            setSelectedClips([{ trackId: created.trackId, clipId: created.clipId, clipKind: 'midi' }]);
                            setSelectedClip({
                              trackId: created.trackId,
                              clipId: created.clipId,
                              clipKind: 'midi',
                              startBeat: created.startBeat,
                              durationBeats: created.durationBeats,
                              name: created.name,
                            });
                          }
                        },
                      },
                    ]
                  : []),
                ...(hasClipboardItem && onPasteAtPlayhead
                  ? [
                      {
                        id: 'paste-here',
                        label: `Paste "${clipboardLabel || 'Clip'}" at ${pointBeatOnTrack.toFixed(1)}b`,
                        shortcut: '⌘V',
                        icon: <ClipboardPaste className="w-3 h-3" />,
                        onSelect: () => onPasteAtPlayhead(ctxTrack.id, pointBeatOnTrack),
                      },
                    ]
                  : []),
                {
                  id: 'play-from-here',
                  label: `Play From ${pointBeatOnTrack.toFixed(1)}b`,
                  icon: <Play className="w-3 h-3" />,
                  onSelect: () => {
                    if (onPlayFromBeat) onPlayFromBeat(pointBeatOnTrack);
                    else onScrubTimeline(pointBeatOnTrack);
                  },
                },
                {
                  id: 'set-playhead-here',
                  label: `Set Playhead Here (${pointBeatOnTrack.toFixed(2)}b)`,
                  icon: <Activity className="w-3 h-3" />,
                  onSelect: () => onScrubTimeline(pointBeatOnTrack),
                },
                ...(onUpdateTimelineMarkers &&
                Math.abs(pointBeatOnTrack - audioEngine.getExactContinuousBeat()) * pixelsPerBeat <= 14
                  ? (() => {
                      const currentPlayhead = audioEngine.getExactContinuousBeat();
                      const existingAtPlayhead = timelineMarkers.find(
                        (m) => Math.abs(m.beat - currentPlayhead) < 0.08
                      );
                      return existingAtPlayhead
                        ? [
                            {
                              id: 'rename-marker-near-playhead',
                              label: `Rename Marker "${existingAtPlayhead.name}"`,
                              icon: <Flag className="w-3 h-3" />,
                              onSelect: () => {
                                setSelectedMarkerId(existingAtPlayhead.id);
                                setPendingMarkerEdit({ markerId: existingAtPlayhead.id, isNew: false });
                              },
                            },
                            {
                              id: 'delete-marker-near-playhead',
                              label: `Delete Marker "${existingAtPlayhead.name}"`,
                              danger: true,
                              icon: <Trash2 className="w-3 h-3" />,
                              onSelect: () => handleDeleteMarker(existingAtPlayhead.id),
                            },
                          ]
                        : [
                            {
                              id: 'name-marker-near-playhead',
                              label: `Name / Add Marker at Playhead (${currentPlayhead.toFixed(2)}b)`,
                              icon: <Flag className="w-3 h-3" />,
                              onSelect: () =>
                                handleAddMarkerAtBeat(Number(currentPlayhead.toFixed(3)), true),
                            },
                          ];
                    })()
                  : []),
              ];

          return (
            <DawContextMenu
              x={timelineCtxMenu.x}
              y={timelineCtxMenu.y}
              title={
                hasLaneRangeSelection && gridHighlight
                  ? `Selection · ${gridHighlight.startBeat.toFixed(1)}–${gridHighlight.endBeat.toFixed(1)}b`
                  : `Column · ${pointBeatOnTrack.toFixed(2)}b`
              }
              items={laneItems}
              onClose={() => setTimelineCtxMenu(null)}
            />
          );
        }

        const trackItems: DawContextMenuItem[] = [
          {
            id: 'open-trk-editor',
            label: 'Open Editor / Instrument',
            icon: <ExternalLink className="w-3 h-3" />,
            onSelect: () => {
              onSelectTrack(ctxTrack.id);
              onOpenPianoRoll(ctxTrack.id, true);
            },
          },
          {
            id: 'rename-trk',
            label: 'Rename Track',
            icon: <Pencil className="w-3 h-3" />,
            onSelect: () => {
              setEditingTrackId(ctxTrack.id);
              setEditingTrackDraft(ctxTrack.name);
            },
          },
          {
            id: 'appearance-trk',
            label: 'Color & Matte Finish...',
            icon: <Palette className="w-3 h-3" />,
            onSelect: () => {
              openAppearancePopoverAtPoint(timelineCtxMenu.x, timelineCtxMenu.y, {
                targetKind: 'track',
                trackId: ctxTrack.id,
              });
            },
          },
          {
            id: 'solid-matte-trk',
            label: 'Solid Matte Finish',
            checked: Boolean(ctxTrack.solidMatte),
            onSelect: () => onUpdateTrack(ctxTrack.id, { solidMatte: !ctxTrack.solidMatte }),
          },
          ...(hasClipboardItem && onPasteAtPlayhead
            ? [
                {
                  id: 'paste-here',
                  label: `Paste "${clipboardLabel || 'Clip'}"`,
                  shortcut: '⌘V',
                  icon: <ClipboardPaste className="w-3 h-3" />,
                  onSelect: () => onPasteAtPlayhead(ctxTrack.id, undefined),
                },
              ]
            : []),
          { id: 'sep-trk-1', type: 'separator' },
          {
            id: 'solo-trk',
            label: ctxTrack.solo ? 'Unsolo Track' : 'Solo Track',
            checked: ctxTrack.solo,
            onSelect: () => onUpdateTrack(ctxTrack.id, { solo: !ctxTrack.solo }),
          },
          {
            id: 'mute-trk',
            label: ctxTrack.mute ? 'Unmute Track' : 'Mute Track',
            checked: ctxTrack.mute,
            onSelect: () => onUpdateTrack(ctxTrack.id, { mute: !ctxTrack.mute }),
          },
          ...(onDuplicateTrack && !ctxIsGroup
            ? [
                {
                  id: 'dup-trk',
                  label: 'Duplicate Track',
                  shortcut: '⌘D',
                  icon: <Copy className="w-3 h-3" />,
                  onSelect: () => onDuplicateTrack(ctxTrack.id),
                },
              ]
            : []),
          ...(onAutoRouteTrackMixer && !ctxIsGroup && !ctxIsReturn
            ? [
                {
                  id: 'route-trk-mixer',
                  label: 'Auto-Route Mixer Channel',
                  shortcut: '^L',
                  icon: <Sliders className="w-3 h-3" />,
                  onSelect: () => onAutoRouteTrackMixer(ctxTrack.id),
                },
              ]
            : []),
          ...(onMoveTrack && tracks.length > 1
            ? [
                {
                  id: 'move-trk-up',
                  label: 'Move Track Up',
                  disabled: ctxTrackIdx <= 0,
                  icon: <ChevronUp className="w-3 h-3" />,
                  onSelect: () => onMoveTrack(ctxTrack.id, 'up'),
                },
                {
                  id: 'move-trk-down',
                  label: 'Move Track Down',
                  disabled: ctxTrackIdx === tracks.length - 1,
                  icon: <ChevronDown className="w-3 h-3" />,
                  onSelect: () => onMoveTrack(ctxTrack.id, 'down'),
                },
              ]
            : []),
          { id: 'sep-trk-del', type: 'separator' },
          {
            id: 'delete-trk',
            label: 'Delete Track',
            danger: true,
            icon: <Trash2 className="w-3 h-3" />,
            onSelect: () => onDeleteTrack(ctxTrack.id),
          },
        ];

        return (
          <DawContextMenu
            x={timelineCtxMenu.x}
            y={timelineCtxMenu.y}
            title={ctxTrack.name}
            items={trackItems}
            onClose={() => setTimelineCtxMenu(null)}
          />
        );
      })()}

      {/* Smooth FL-Style Drag Wiggle Floating Ghost for Clips, Slices & Tracks */}
      {dragPointerPos &&
        (draggingClip?.hasMoved ||
          draggingSelection?.hasMoved ||
          draggingGridSlices?.hasMoved ||
          draggingTrack?.hasMoved) &&
        typeof document !== 'undefined' &&
        document.body &&
        createPortal(
          <div
            data-testid="timeline-drag-wiggle-ghost"
            className="fixed pointer-events-none z-[140] px-2.5 py-1.5 rounded-[8px] liquid-glass-popover border border-[var(--daw-accent)]/75 shadow-[0_16px_38px_rgba(0,0,0,0.65)] flex items-center gap-2 fl-drag-wiggle-ghost"
            style={{
              left: `${dragPointerPos.x + 14}px`,
              top: `${dragPointerPos.y - 18}px`,
              transform: dragWiggleTransform,
            }}
          >
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{
                backgroundColor:
                  draggingTrack?.trackColor ||
                  draggingClip?.clipColor ||
                  'var(--daw-accent)',
              }}
            />
            <div className="min-w-0 max-w-[200px]">
              <div className="text-[10px] font-semibold text-[var(--daw-text)] truncate">
                {draggingTrack?.hasMoved
                  ? `Move Track · ${draggingTrack.trackName}`
                  : draggingClip?.hasMoved
                  ? draggingClip.clipName
                  : draggingSelection?.hasMoved
                  ? `Separate Clip · ${(draggingSelection.selection.endBeat - draggingSelection.selection.startBeat).toFixed(1)}b`
                  : draggingGridSlices?.hasMoved
                  ? `${draggingGridSlices.altCopy ? 'Copy' : 'Move'} Slice`
                  : ''}
              </div>
              <div className="text-[8px] font-mono text-[var(--daw-text-subtle)] truncate">
                {draggingTrack?.hasMoved
                  ? `Drop at Track ${draggingTrack.targetIndex + 1}`
                  : draggingClip?.hasMoved
                  ? draggingClip.targetTrackId === '__new__'
                    ? `New Track · Beat ${draggingClip.targetStartBeat.toFixed(2)}`
                    : `Beat ${draggingClip.targetStartBeat.toFixed(2)}`
                  : draggingSelection?.hasMoved
                  ? `Beat ${draggingSelection.targetStartBeat.toFixed(2)}`
                  : draggingGridSlices?.hasMoved
                  ? `Beat ${draggingGridSlices.targetStartBeat.toFixed(2)}`
                  : ''}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

export const ArrangementTimeline = React.memo(ArrangementTimelineInner);
