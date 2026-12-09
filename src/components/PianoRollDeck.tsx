import React, { useRef, useState, useEffect, useLayoutEffect, useCallback, useMemo } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Trash2,
  Layers,
  Music,
  Sparkles,
  Disc,
  Download,
  Maximize2,
  Minimize2,
  Ghost,
  SlidersHorizontal,
  Magnet,
  Pencil,
  Eraser,
  X,
  Activity,
  PanelRight,
  Play,
  Pause,
  Square,
  Keyboard,
  Wand2,
  RotateCcw,
  Cpu,
  Pin,
  ExternalLink,
  MoreHorizontal,
  Sliders,
  Check,
  LayoutGrid,
  Scissors,
  TrendingUp,
  Music2,
  Copy,
  ClipboardPaste,
  CopyPlus,
} from 'lucide-react';
import {
  ChannelStripPreset,
  DrumPad,
  MasterControlRoomState,
  MasterFxCardNode,
  MasterFxChainNode,
  MidiNote,
  MixerSnapshot,
  MixerViewMatrixState,
  ProjectState,
  Track,
  UniversalMacroKnob,
  VcaGroup,
} from '../types/daw';
import type { AbleEqProState } from '../types/ableEqPro';
import { createDefaultAbleEqProState } from '../utils/ableEqProDsp';
import {
  copyAbleEqSlotAToB,
  createMasterFxCard,
  getCardActiveAbleEqPro,
  toggleMasterFxAbSlot,
  updateCardAbleEqPro,
} from '../utils/masterFxRack';
import { AbleEqProModal } from './AbleEqProModal';
import {
  FloatingDeckWindow,
  FloatingDeckWindowRect,
  getDefaultFloatingRectForTab,
} from './FloatingDeckWindow';
import { StereoLevels } from '../utils/trackMetering';
import { AudioEngine } from '../audio/AudioEngine';
import { DrumRackDeck } from './DrumRackDeck';
import { DrumPadSymbolIcon } from './DrumPadSymbolIcon';
import { AnimatedSelectionTrace } from './AnimatedSelectionTrace';
import { SimplerDeck } from './SimplerDeck';
import { PitchVocalEditorDeck } from './PitchVocalEditorDeck';
import { MiniClipPreviewChip } from './MiniClipPreviewChip';
import { BottomTrackControlsBar } from './BottomTrackControlsBar';
import { getAvailableTabsForTrack } from '../utils/workspaceLayoutMath';
import { resolvePrimaryTabForTrackDoubleClick } from '../utils/mixerRoutingMath';
import type { BottomDeckTabId } from '../utils/workspaceManager';
import type { PitchEditorSessionState } from '../types/pitchEditor';
import type { HarmonyTrackSpec } from '../utils/pitchEditorMath';
import { ClipEnvelopesDrawer, useClipEnvelopeDrawerState } from './ClipEnvelopesDrawer';
import { DawContextMenu, DawContextMenuItem } from './DawContextMenu';
import { PianoRollFullExpressionView } from './PianoRollFullExpressionView';
import { SpectrumAnalyzerPanel, SpectrumPlacementMode } from './SpectrumAnalyzerPanel';
import { KeyInstrumentFaceplate, NoteActivityPing } from './KeyInstrumentFaceplate';
import { SynthInstrumentFaceplate } from './SynthInstrumentFaceplate';
import { OrchestraInstrumentFaceplate } from './OrchestraInstrumentFaceplate';
import { DrumVocalInstrumentFaceplate } from './DrumVocalInstrumentFaceplate';
import { AetherWaveFaceplate } from './AetherWaveFaceplate';
import { MasterFxDeviceStrip } from './MasterFxDeviceStrip';
import { ModulatorsStrip } from './ModulatorsStrip';
import { RotaryKnob } from './RotaryKnob';
import { LetsPlayPianoStage } from './LetsPlayPianoStage';
import { UltimateSequencerDeck } from './UltimateSequencerDeck';
import { MidiTransformPanel } from './MidiTransformPanel';
import { retrogradeNotes } from '../utils/midiTransforms';
import { useLiveTrackSignalLevel } from './LiveEngineMeters';
import { getKeyInstrumentCatalogItem } from '../utils/keyInstruments';
import { isPianoKeysSet1Track } from '../utils/pianoKeysStage';
import { isSynthInstrumentId } from '../utils/synthInstruments';
import { isOrchestraInstrumentId } from '../utils/orchestraInstruments';
import { isDrumVocalInstrumentId } from '../utils/drumVocalInstruments';
import { isAetherWaveInstrumentId } from '../utils/aetherWave';
import { exportTrackToMidiFile } from '../utils/midiExport';
import { resolveDrumPadSymbolId } from '../utils/drumPadSymbols';
import { CustomDrumKitPreset, getCustomDrumPresets } from '../utils/presets';
import { clampVelocity, quantizeMidiNotes, shouldAutoExtendHorizontalBars } from '../utils/timelineClips';
import {
  buildPianoRollGridBackground,
  computeAnchoredAxisZoom,
  computeDragZoomLevel,
  computeMinStepPxForGridDivision,
  computePianoRollBeatFromOffset,
  computePianoRollMovedStartBeat,
  computeResizedMidiNoteMemory,
  computeSmoothWheelZoomFactor,
  getPianoRollVisibleSnapStep,
  resolvePianoRollEffectiveGrid,
  stepPianoRollGridDivision,
} from '../utils/waveformGeometry';
import {
  FreehandStepSample,
  MUSICAL_SCALES,
  MusicalScaleId,
  NOTE_ROOT_NAMES,
  SketchArticulation,
  SketchPitchMode,
  buildFreehandTrailSvgPath,
  buildShiftRampSamples,
  compileFreehandSketchNotes,
  computeFoldedChromaticPitches,
  constrainPitchForPianoRoll,
  findNotesHitByEraseSegment,
  formatMidiPitchName,
  isPitchInMusicalScale,
  mergeSketchStrokeNotes,
  resolveSketchStepBeats,
  sampleFreehandPathSegment,
  snapPitchToMusicalScale,
  stepPitchInScale,
} from '../utils/pianoRollFreehandSketch';
import {
  computeVisibleBeatRange,
  computeVisibleRowRange,
  isBeatSpanVisible,
} from '../utils/viewportCulling';
import {
  BatchNoteSnapshot,
  PianoRollNoteClipboard,
  computeMarqueeSelectedNoteIds,
  computePianoRollSelectionPillPosition,
  copyNotesToPianoRollClipboard,
  duplicateSelectedNotes,
  filterOutNoteIds,
  mergeOverlappingSamePitchNotes,
  moveSelectedNotesBatch,
  pastePianoRollClipboard,
} from '../utils/pianoRollSelection';
import {
  DEFAULT_RIFF_MACHINE_OPTIONS,
  RiffMachineOptions,
  RiffPatternDirection,
  generateRiffMachineNotes,
} from '../utils/riffMachine';
import { dumpScoreLogToMidiNotes, globalScoreLog } from '../utils/scoreLog';
import { snapMidiNotesToScale } from '../utils/midiWorkflows';
import {
  CHORD_PROGRESSION_PRESETS,
  CHORD_STAMP_VOICINGS,
  ChordStampQuality,
  ChordVoicingInversion,
  ProgressionRhythmStyle,
  buildChordProgressionNotes,
  buildChordStampNotes,
  chopNoteAtBeat,
  detectChordsInNotes,
  subdivideNotesIntoGrid,
  toggleSlideOnNotes,
} from '../utils/pianoRollChordsAndTools';

const MIN_PIANO_STEP_PX = 6;
const DEFAULT_PIANO_STEP_PX = 24;
const MAX_PIANO_STEP_PX = 120;
const MIN_PIANO_ROW_H = 12;
const DEFAULT_PIANO_ROW_H = 18;
const MAX_PIANO_ROW_H = 38;
const MIN_DRUM_ROW_H = 18;
const DEFAULT_DRUM_ROW_H = 24;
const MAX_DRUM_ROW_H = 44;

interface PianoRollDeckProps {
  selectedTrack?: Track;
  allTracks?: Track[];
  onSelectTrack?: (trackId: string) => void;
  drumPads: DrumPad[];
  onUpdateDrumPads: (pads: DrumPad[]) => void;
  onAddNote: (note: MidiNote) => void;
  onDeleteNote: (noteId: string) => void;
  onClearNotes: () => void;
  onQuantizeNotes?: (trackId: string, gridStepBeats: number) => void;
  onUpdateTrack?: (trackId: string, updates: Partial<Track>) => void;
  onRecordNotesUndoSnapshot?: (trackId: string, preStrokeNotes: MidiNote[]) => void;
  isRecording?: boolean;
  onLiveRecordNote?: (pitch: number, durationBeats?: number) => void;
  onSwitchKit?: (kitName: '808' | '909' | 'acoustic' | 'lofi' | string, customPads?: DrumPad[]) => void;
  currentBeat?: number;
  isPlaying?: boolean;
  onTogglePlay?: () => void;
  onPause?: () => void;
  onStop?: () => void;
  trackLevels?: Record<string, StereoLevels>;
  bpm?: number;
  projectKeyRoot?: number;
  projectScaleMode?: string;
  openSignal?: { trackId: string; openTab?: BottomDeckTabId; clipId?: string; fxInstanceId?: string; seq: number };
  onOverlayHeightChange?: (heightPx: number) => void;
  isSpectrumOpen?: boolean;
  spectrumTargetSource?: 'master' | 'all' | string;
  spectrumSourceSetting?: 'auto' | 'master' | 'all' | string;
  spectrumPlacement?: SpectrumPlacementMode;
  sideSpectrumWidthPx?: number;
  onChangeSpectrumTarget?: (target: 'auto' | 'master' | 'all' | string) => void;
  onChangeSpectrumPlacement?: (mode: SpectrumPlacementMode) => void;
  onToggleSideSpectrum?: () => void;
  onCloseSpectrum?: () => void;
  isSequencerFloating?: boolean;
  onToggleSequencerFloating?: () => void;
  floatingTabs?: BottomDeckTabId[];
  floatingTabRects?: Partial<Record<BottomDeckTabId, FloatingDeckWindowRect>>;
  onToggleTabFloating?: (tabId: BottomDeckTabId) => void;
  onFocusFloatingTab?: (tabId: BottomDeckTabId) => void;
  onChangeFloatingTabRect?: (tabId: BottomDeckTabId, rect: FloatingDeckWindowRect) => void;
  onDockAllFloatingTabs?: () => void;
  masterFxChain?: MasterFxChainNode[];
  onUpdateMasterFxChain?: (nextChain: MasterFxChainNode[]) => void;
  ableEqTargetId?: 'master' | string | null;
  onChangeAbleEqTargetId?: (targetId: 'master' | string) => void;
  universalKnobs?: UniversalMacroKnob[];
  onSyncProjectBpmFromClip?: (bpm: number) => void;
  isMinimized?: boolean;
  onSetMinimized?: (minimized: boolean) => void;
  autoHideEnabled?: boolean;
  isPinned?: boolean;
  onTogglePin?: () => void;
  preferredTab?: BottomDeckTabId;
  onUserSelectTab?: (tab: BottomDeckTabId) => void;
  trackControlsPlacement?: 'timeline' | 'bottom';
  onToggleTrackControlsPlacement?: () => void;
  onSplitTrackByChannel?: (trackId: string) => void;
  onAutoRouteTrackMixer?: (trackId: string) => void;
  isMasterSelected?: boolean;
  onSelectMaster?: () => void;
  masterVolume?: number;
  onMasterVolumeChange?: (vol: number) => void;
  selectedTimelineClip?: { trackId: string; clipId: string; clipKind: 'audio' | 'midi' } | null;
  onCreateHarmonyTracks?: (
    sourceTrack: Track,
    specs: Array<HarmonyTrackSpec & { bufferId: string; peaks: number[]; durationBeats: number }>
  ) => void;
  onExtractBlobsToMidiTrack?: (sourceTrack: Track, notes: MidiNote[], clipName: string) => void;
  onCommitPitchEditorClip?: (params: {
    trackId: string;
    clipId: string;
    clipKind: 'audio' | 'midi';
    bufferId: string;
    peaks: number[];
    durationBeats: number;
    sessionState: PitchEditorSessionState;
  }) => void;
  onOpenAbleEqPro?: (targetId: 'master' | string) => void;
  onAddMidiTrack?: () => void;
  onAddAudioTrack?: () => void;
  onAddReturnTrack?: () => void;
  onInspectTrackFx?: (trackId: string, fxInstanceId: string) => void;
  onAddMasterFxToTarget?: (targetId: 'master' | string, effectId: string) => void;
  onToggleMasterFxCard?: (targetId: 'master' | string, instanceId: string) => void;
  onUpdateMasterFxCardMix?: (targetId: 'master' | string, instanceId: string, mix: number) => void;
  onOpenMasterLimiter?: () => void;
  vcaGroups?: VcaGroup[];
  vcaGroupsSuspended?: boolean;
  spilledBusId?: string | null;
  faderFlipBusId?: string | null;
  crossfaderPosition?: number;
  mixerViewMatrix?: MixerViewMatrixState;
  mixerSnapshots?: MixerSnapshot[];
  activeMixerSnapshotId?: string | null;
  channelStripPresets?: ChannelStripPreset[];
  masterControlRoom?: MasterControlRoomState;
  selectedTrackIds?: string[];
  onUpdateProjectConsole?: (updates: Partial<ProjectState>, undoLabel?: string) => void;
  onAutoRouteTracksSequential?: () => void;
  onReorderTrackFx?: (targetId: 'master' | string, fromIdx: number, toIdx: number) => void;
  onCopyFxToTrack?: (sourceTargetId: 'master' | string, instanceId: string, destTargetId: 'master' | string) => void;
  isMixerFloating?: boolean;
  onToggleMixerFloating?: () => void;
  isMixerMinimized?: boolean;
  onToggleMixerMinimized?: () => void;
}

export const PianoRollDeck: React.FC<PianoRollDeckProps> = ({
  selectedTrack,
  allTracks = [],
  onSelectTrack,
  drumPads,
  onUpdateDrumPads,
  onAddNote,
  onDeleteNote,
  onClearNotes,
  onQuantizeNotes,
  onUpdateTrack,
  onRecordNotesUndoSnapshot,
  isRecording = false,
  onLiveRecordNote,
  onSwitchKit,
  universalKnobs,
  currentBeat: _currentBeatProp = 0,
  isPlaying = false,
  onTogglePlay,
  onPause,
  onStop,
  trackLevels: _trackLevels,
  bpm = 120,
  projectKeyRoot = 0,
  projectScaleMode = 'Minor',
  openSignal,
  onOverlayHeightChange,
  isSpectrumOpen = false,
  spectrumTargetSource = 'master',
  spectrumSourceSetting = 'master',
  spectrumPlacement = 'dock',
  sideSpectrumWidthPx = 0,
  onChangeSpectrumTarget,
  onChangeSpectrumPlacement,
  onToggleSideSpectrum,
  onCloseSpectrum,
  isSequencerFloating = false,
  onToggleSequencerFloating,
  floatingTabs,
  floatingTabRects,
  onToggleTabFloating,
  onFocusFloatingTab,
  onChangeFloatingTabRect,
  onDockAllFloatingTabs,
  masterFxChain,
  onUpdateMasterFxChain,
  ableEqTargetId,
  onChangeAbleEqTargetId,
  onSyncProjectBpmFromClip,
  isMinimized: controlledMinimized,
  onSetMinimized,
  autoHideEnabled = false,
  isPinned = false,
  onTogglePin,
  preferredTab,
  onUserSelectTab,
  trackControlsPlacement = 'timeline',
  onToggleTrackControlsPlacement,
  onSplitTrackByChannel,
  onAutoRouteTrackMixer,
  isMasterSelected = false,
  onSelectMaster,
  masterVolume = 0.85,
  onMasterVolumeChange,
  selectedTimelineClip = null,
  onCreateHarmonyTracks,
  onExtractBlobsToMidiTrack,
  onCommitPitchEditorClip,
  onOpenAbleEqPro,
  onAddMidiTrack,
  onAddAudioTrack,
  onAddReturnTrack,
  onInspectTrackFx,
  onAddMasterFxToTarget,
  onToggleMasterFxCard,
  onUpdateMasterFxCardMix,
  onOpenMasterLimiter,
  vcaGroups,
  vcaGroupsSuspended,
  spilledBusId,
  faderFlipBusId,
  crossfaderPosition,
  mixerViewMatrix,
  mixerSnapshots,
  activeMixerSnapshotId,
  channelStripPresets,
  masterControlRoom,
  selectedTrackIds,
  onUpdateProjectConsole,
  onAutoRouteTracksSequential,
  onReorderTrackFx,
  onCopyFxToTrack,
  isMixerFloating = false,
  onToggleMixerFloating,
  isMixerMinimized = false,
  onToggleMixerMinimized,
}) => {
  const [localMinimized, setLocalMinimized] = useState<boolean>(false);
  const isMinimized = controlledMinimized !== undefined ? controlledMinimized : localMinimized;
  const setIsMinimized = useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => {
      const resolved = typeof next === 'function' ? next(isMinimized) : next;
      onSetMinimized?.(resolved);
      if (controlledMinimized === undefined) {
        setLocalMinimized(resolved);
      }
    },
    [controlledMinimized, isMinimized, onSetMinimized]
  );
  const [isFullScreen, setIsFullScreen] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<BottomDeckTabId>('piano');
  const [pitchEditorClipId, setPitchEditorClipId] = useState<string | null>(null);
  const [selectedDrumPadId, setSelectedDrumPadId] = useState<number>(0);
  const [activeSideTool, setActiveSideTool] = useState<
    'chords' | 'scale' | 'ghost' | 'tools' | 'transform' | 'riff' | null
  >(null);
  const isTransformPanelOpen = activeSideTool === 'transform';
  const isRiffMachineOpen = activeSideTool === 'riff';
  const showScaleFoldMenu = activeSideTool === 'scale';
  const showMidiToolsMenu = activeSideTool === 'tools';
  const showChordsPopover = activeSideTool === 'chords';
  const showGhostMenu = activeSideTool === 'ghost';

  const toggleSideTool = useCallback(
    (tool: 'chords' | 'scale' | 'ghost' | 'tools' | 'transform' | 'riff') => {
      setActiveSideTool((prev) => {
        const next = prev === tool ? null : tool;
        if (next !== 'transform' && next !== 'riff') {
          setGhostTransformNotes(null);
        }
        return next;
      });
    },
    []
  );

  // Isolated Bottom-Deck Local Preview Playback (auditions only active track/pattern, never main timeline)
  const [localPreviewState, setLocalPreviewState] = useState<'stopped' | 'playing' | 'paused'>('stopped');
  const [localPreviewBeat, setLocalPreviewBeat] = useState<number>(0);
  const localPreviewRef = useRef<{
    beat: number;
    state: 'stopped' | 'playing' | 'paused';
    activeNotes: Map<number, { trackId: string; release: number; offAtWallMs: number }>;
    audioSrc: AudioBufferSourceNode | null;
  }>({
    beat: 0,
    state: 'stopped',
    activeNotes: new Map(),
    audioSrc: null,
  });
  localPreviewRef.current.state = localPreviewState;

  const [riffOptions, setRiffOptions] = useState<RiffMachineOptions>(() => ({
    ...DEFAULT_RIFF_MACHINE_OPTIONS,
  }));
  const [riffFeedback, setRiffFeedback] = useState<string | null>(null);
  const [ghostTransformNotes, setGhostTransformNotes] = useState<MidiNote[] | null>(null);
  const lastTransformHoverAuditionRef = useRef<number>(0);
  const deckRootRef = useRef<HTMLDivElement | null>(null);
  const deckAutoHideTimerRef = useRef<number | null>(null);
  const lastExplicitOpenAtRef = useRef<number>(0);
  const lastManualMinimizeAtRef = useRef<number>(0);
  const effectiveFloatingTabs = useMemo<BottomDeckTabId[]>(() => {
    if (floatingTabs) return floatingTabs;
    return isSequencerFloating ? ['sequencer'] : [];
  }, [floatingTabs, isSequencerFloating]);

  const fxLiveSignalLevel = useLiveTrackSignalLevel(
    selectedTrack,
    Boolean(
      (isPlaying || localPreviewState === 'playing') &&
        selectedTrack &&
        (activeTab === 'fx' || effectiveFloatingTabs.includes('fx'))
    )
  );
  const [focusedFxInstanceId, setFocusedFxInstanceId] = useState<string | null>(null);
  const [lastNoteActivity, setLastNoteActivity] = useState<NoteActivityPing | null>(null);
  const [customDeckHeight, setCustomDeckHeight] = useState<number>(360);
  const [isDraggingDeckHeight, setIsDraggingDeckHeight] = useState<boolean>(false);
  const [dragStartY, setDragStartY] = useState<number>(0);
  const [startDeckHeight, setStartDeckHeight] = useState<number>(360);
  const [customKits, setCustomKits] = useState<CustomDrumKitPreset[]>(() => getCustomDrumPresets());
  const [showCustomKitMenu, setShowCustomKitMenu] = useState<boolean>(false);
  const [showViewSwitcherMenu, setShowViewSwitcherMenu] = useState<boolean>(false);
  const [showDeckOptionsMenu, setShowDeckOptionsMenu] = useState<boolean>(false);
  const [armedChordVoicing, setArmedChordVoicing] = useState<ChordStampQuality | null>(null);
  const [chordInversion, setChordInversion] = useState<ChordVoicingInversion>('root');
  const [chordScaleLock, setChordScaleLock] = useState<boolean>(true);
  const [chordBassOctave, setChordBassOctave] = useState<boolean>(false);
  const [progRhythm, setProgRhythm] = useState<ProgressionRhythmStyle>('sustained');
  const [progBars, setProgBars] = useState<4 | 8>(4);
  const preserveViewportOnTrackSwitchRef = useRef<boolean>(false);
  const noteClickOriginRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!showViewSwitcherMenu && !showDeckOptionsMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target?.closest('[data-testid="deck-view-switcher-popover"]') ||
        target?.closest('[data-testid="deck-active-view-badge"]') ||
        target?.closest('[data-testid="deck-options-popover"]') ||
        target?.closest('[data-testid="deck-options-btn"]')
      ) {
        return;
      }
      setShowViewSwitcherMenu(false);
      setShowDeckOptionsMenu(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowViewSwitcherMenu(false);
        setShowDeckOptionsMenu(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [showViewSwitcherMenu, showDeckOptionsMenu]);

  const isTabFloating = useCallback(
    (tabId: BottomDeckTabId): boolean => {
      if (tabId === 'spectrum') {
        return Boolean(isSpectrumOpen && spectrumPlacement === 'floating');
      }
      return effectiveFloatingTabs.includes(tabId);
    },
    [effectiveFloatingTabs, isSpectrumOpen, spectrumPlacement]
  );

  const toggleTabFloating = useCallback(
    (tabId: BottomDeckTabId) => {
      if (tabId === 'spectrum') {
        if (isSpectrumOpen && spectrumPlacement === 'floating') {
          onChangeSpectrumPlacement?.('dock');
          setActiveTab('spectrum');
          setIsMinimized(false);
        } else {
          onChangeSpectrumPlacement?.('floating');
        }
        return;
      }
      if (onToggleTabFloating) {
        onToggleTabFloating(tabId);
      } else if (tabId === 'sequencer') {
        onToggleSequencerFloating?.();
      }
    },
    [
      isSpectrumOpen,
      spectrumPlacement,
      onChangeSpectrumPlacement,
      setIsMinimized,
      onToggleTabFloating,
      onToggleSequencerFloating,
    ]
  );

  useEffect(() => {
    const syncCustomKits = () => setCustomKits(getCustomDrumPresets());
    window.addEventListener('ablemini-drum-presets-changed', syncCustomKits);
    window.addEventListener('storage', syncCustomKits);
    return () => {
      window.removeEventListener('ablemini-drum-presets-changed', syncCustomKits);
      window.removeEventListener('storage', syncCustomKits);
    };
  }, []);

  // Ghost Notes State (FL Studio Alt+V & Ableton Multi-Clip reference overlay)
  const [showGhostNotes, setShowGhostNotes] = useState<boolean>(true);
  const [ghostTrackFilter, setGhostTrackFilter] = useState<'all' | string[]>('all');

  // Clip Envelopes & Velocity/Chance Drawer State
  const [showVelocityLane, setShowVelocityLane] = useState<boolean>(true);
  const [velocityLaneHeight, setVelocityLaneHeight] = useState<number>(128);

  const [bottomMixerHeightPx, setBottomMixerHeightPx] = useState<number>(276);
  const effectiveMixerHeightPx =
    trackControlsPlacement === 'bottom' && !isMixerFloating ? bottomMixerHeightPx : 0;

  const baseEditorHeight =
    !isFullScreen && !isMinimized
      ? activeTab === 'pitcheditor' || activeTab === 'equalizer'
        ? Math.max(customDeckHeight, 420)
        : (activeTab === 'piano' || activeTab === 'drumlanes') && showVelocityLane
        ? Math.max(customDeckHeight, 380)
        : customDeckHeight
      : customDeckHeight;
  const maxAllowedDeckHeight =
    typeof window !== 'undefined' ? Math.max(460, Math.round(window.innerHeight * 0.74)) : 680;
  const effectiveDeckHeight = !isFullScreen && !isMinimized
    ? Math.min(maxAllowedDeckHeight, baseEditorHeight + (effectiveMixerHeightPx > 0 ? Math.min(effectiveMixerHeightPx, 240) : 0))
    : customDeckHeight;

  const effectiveCompactEmptyDock =
    !selectedTrack &&
    !(isSpectrumOpen && spectrumPlacement === 'dock') &&
    activeTab !== 'spectrum' &&
    activeTab !== 'equalizer';
  const showDeckMinimized = isMinimized || effectiveCompactEmptyDock;

  useLayoutEffect(() => {
    const isDockSpectrum = isSpectrumOpen && spectrumPlacement === 'dock';
    const canShowDock = Boolean(
      selectedTrack || isDockSpectrum || activeTab === 'spectrum' || trackControlsPlacement === 'bottom'
    );
    if (!canShowDock) {
      onOverlayHeightChange?.(0);
      return;
    }
    const minimizedHeight =
      trackControlsPlacement === 'bottom' && !isMixerFloating ? effectiveMixerHeightPx + 36 : 42;
    onOverlayHeightChange?.(isFullScreen ? 0 : (showDeckMinimized ? minimizedHeight : effectiveDeckHeight));
  }, [
    selectedTrack,
    isSpectrumOpen,
    spectrumPlacement,
    activeTab,
    isFullScreen,
    showDeckMinimized,
    effectiveDeckHeight,
    effectiveMixerHeightPx,
    trackControlsPlacement,
    isMixerFloating,
    onOverlayHeightChange,
  ]);
  const [isResizingVelocityLane, setIsResizingVelocityLane] = useState<boolean>(false);
  const [velResizeStartY, setVelResizeStartY] = useState<number>(0);
  const [velStartHeight, setVelStartHeight] = useState<number>(128);
  const [defaultDrawVelocity, setDefaultDrawVelocity] = useState<number>(110);

  // Single unified cursor interaction: Click to draw, double-click to delete, drag edge to resize, hold to move!
  const [pianoRollSubView, setPianoRollSubView] = useState<'notes' | 'envelopes' | 'mpe'>('notes');
  const [isGridSnapEnabled, setIsGridSnapEnabled] = useState<boolean>(true);
  const [isTripletGrid, setIsTripletGrid] = useState<boolean>(false);
  const [isAdaptiveGrid, setIsAdaptiveGrid] = useState<boolean>(false);
  const [isFoldEnabled, setIsFoldEnabled] = useState<boolean>(false);
  const [isScaleLockEnabled, setIsScaleLockEnabled] = useState<boolean>(false);
  const [noteDuration, setNoteDuration] = useState<number>(0.25); // 1/16 default
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [selectedNoteIds, setSelectedNoteIds] = useState<Set<string>>(() => new Set());
  const [pianoRollClipboard, setPianoRollClipboard] = useState<PianoRollNoteClipboard | null>(null);
  const [noteContextMenu, setNoteContextMenu] = useState<{
    x: number;
    y: number;
    noteId: string;
    isDrum: boolean;
  } | null>(null);
  const [extraBars, setExtraBars] = useState<number>(0);

  const selectSingleNote = useCallback((id: string | null) => {
    setSelectedNoteId(id);
    setSelectedNoteIds(id ? new Set([id]) : new Set());
  }, []);

  const selectNoteSet = useCallback((ids: Set<string>, primaryId?: string | null) => {
    setSelectedNoteIds(new Set(ids));
    if (primaryId !== undefined) {
      setSelectedNoteId(primaryId);
    } else {
      const first = ids.values().next();
      setSelectedNoteId(first.done ? null : first.value);
    }
  }, []);

  // Clear note selection when switching tracks (keep pianoRollClipboard so notes paste across Piano Rolls)
  useEffect(() => {
    setSelectedNoteId(null);
    setSelectedNoteIds(new Set());
  }, [selectedTrack?.id]);

  const [marqueeBox, setMarqueeBox] = useState<{
    mode: 'chromatic' | 'drum';
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);

  // Live Freehand Sketch, Chop & Slide Tool State
  const [isSketchMode, setIsSketchMode] = useState<boolean>(false);
  const [pianoToolMode, setPianoToolMode] = useState<'draw' | 'sketch' | 'chop' | 'slide'>('draw');
  const setToolModeSynced = useCallback((mode: 'draw' | 'sketch' | 'chop' | 'slide') => {
    setPianoToolMode(mode);
    setIsSketchMode(mode === 'sketch');
    if (mode !== 'draw') setArmedChordVoicing(null);
  }, []);
  const [sketchPitchMode, setSketchPitchMode] = useState<SketchPitchMode>('scale');
  const [sketchRootSemitone, setSketchRootSemitone] = useState<number>(0);
  const [sketchScaleId, setSketchScaleId] = useState<MusicalScaleId>('minor');
  const [sketchArticulation, setSketchArticulation] = useState<SketchArticulation>('legato');

  const [activeSketchPreview, setActiveSketchPreview] = useState<{
    action: 'paint' | 'erase';
    mode: 'chromatic' | 'drum';
    trailPoints: Array<{ x: number; y: number }>;
    anchorX: number;
    anchorY: number;
    curX: number;
    curY: number;
    isShiftRamp: boolean;
    currentPitch: number;
    generatedCount: number;
    erasedCount: number;
  } | null>(null);

  const [resizingNote, setResizingNote] = useState<{
    noteId: string;
    startBeat: number;
    initialDur: number;
    initialOriginalDurationBeats?: number;
    startX: number;
    edge: 'left' | 'right';
  } | null>(null);

  // Note Dragging State (Hold and drag single or multi-selected notes across time & pitch)
  const [draggingNote, setDraggingNote] = useState<{
    noteId: string;
    initialStartBeat: number;
    initialPitch: number;
    startX: number;
    startY: number;
    batchSnapshots?: BatchNoteSnapshot[];
  } | null>(null);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const rowsContainerRef = useRef<HTMLDivElement | null>(null);
  const pianoPlayheadRef = useRef<HTMLDivElement | null>(null);
  const audioEngine = AudioEngine.getInstance();

  // Smooth horizontal zoom (stepPixelWidth: 6..120px per 1/16th step) & vertical lane/key height zoom
  const [stepPixelWidth, setStepPixelWidth] = useState<number>(DEFAULT_PIANO_STEP_PX);
  const [pianoRowHeight, setPianoRowHeight] = useState<number>(DEFAULT_PIANO_ROW_H);
  const [drumRowHeight, setDrumRowHeight] = useState<number>(DEFAULT_DRUM_ROW_H);

  // Ruler 2D drag (vertical = zoom in/out anchored, horizontal = slide) & hand-pan state
  const [rulerDrag, setRulerDrag] = useState<{
    startX: number;
    startY: number;
    startStepPx: number;
    anchorBeat: number;
    pointerGridX: number;
    hasDragged: boolean;
  } | null>(null);
  const [isHandPanning, setIsHandPanning] = useState<boolean>(false);

  const pendingScrollRef = useRef<{ left?: number; top?: number } | null>(null);
  const wheelRafRef = useRef<number | null>(null);
  const wheelPendingRef = useRef<{
    xFactor: number;
    yFactor: number;
    clientX: number;
    clientY: number;
  } | null>(null);
  const rulerRafRef = useRef<number | null>(null);
  const suppressNextClickRef = useRef<boolean>(false);
  const suppressNextContextMenuRef = useRef<boolean>(false);
  const cursorGuideVRef = useRef<HTMLDivElement | null>(null);
  const cursorGuideBandRef = useRef<HTMLDivElement | null>(null);
  const cursorGuideStepRef = useRef<HTMLDivElement | null>(null);
  const cursorGuideRafRef = useRef<number | null>(null);
  const cursorGuidePendingRef = useRef<{
    gridX: number;
    snappedStepX: number;
    stepW: number;
    rowTop: number;
    rowH: number;
    visible: boolean;
  }>({
    gridX: 0,
    snappedStepX: 0,
    stepW: 24,
    rowTop: 0,
    rowH: 18,
    visible: false,
  });

  const isSimplerTrack =
    selectedTrack?.type !== 'audio' &&
    selectedTrack?.instrumentType === 'sampler' &&
    !selectedTrack?.keyInstrumentId;
  const isAudioClipTrack = selectedTrack?.type === 'audio';
  const hasWaveformEditorTab = isSimplerTrack || isAudioClipTrack;
  const isDrumTrack =
    selectedTrack?.type !== 'audio' &&
    !selectedTrack?.keyInstrumentId &&
    (selectedTrack?.instrumentType === 'drums' ||
      Boolean(selectedTrack?.drumPads && selectedTrack.drumPads.length > 0));
  const isKeyInstrumentTrack =
    selectedTrack?.type !== 'audio' &&
    !isSimplerTrack &&
    !isDrumTrack &&
    Boolean(selectedTrack?.keyInstrumentId);
  const keyInstrumentInfo = getKeyInstrumentCatalogItem(selectedTrack?.keyInstrumentId);
  const isDrumLanesActive = Boolean(isDrumTrack && activeTab === 'drumlanes');

  const resolvedClipDurationBeats = Math.max(
    4,
    selectedTrack?.midiClips?.[0]?.durationBeats ||
      selectedTrack?.audioClips?.[0]?.durationBeats ||
      selectedTrack?.audioClip?.durationBeats ||
      selectedTrack?.clipDurationBeats ||
      16
  );

  const {
    clipEnvelopes,
    editorState: clipEnvelopeEditorState,
    setClipEnvelopes,
    setEditorState: setClipEnvelopeEditorState,
  } = useClipEnvelopeDrawerState({
    track: selectedTrack,
    onUpdateTrack,
    clipDurationBeats: resolvedClipDurationBeats,
  });

  // Viewport scroll state coalesced via rAF for row & horizontal culling
  const [scrollLeftPx, setScrollLeftPx] = useState<number>(0);
  const [scrollTopPx, setScrollTopPx] = useState<number>(0);
  const [viewportWidthPx, setViewportWidthPx] = useState<number>(900);
  const [viewportHeightPx, setViewportHeightPx] = useState<number>(320);
  const scrollSyncRafRef = useRef<number | null>(null);
  const lastViewportRef = useRef<{ l: number; t: number; w: number; h: number }>({
    l: -1,
    t: -1,
    w: -1,
    h: -1,
  });
  const autoExtendBeatsRef = useRef<number>(0);

  const pianoNavRef = useRef({
    stepPixelWidth: DEFAULT_PIANO_STEP_PX,
    pianoRowHeight: DEFAULT_PIANO_ROW_H,
    drumRowHeight: DEFAULT_DRUM_ROW_H,
    isDrumLanesActive: false,
    totalGridPx: 64 + 64 * 4 * DEFAULT_PIANO_STEP_PX,
  });

  const syncScrollViewportNow = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const l = el.scrollLeft;
    const t = el.scrollTop;
    const w = el.clientWidth || 900;
    const h = el.clientHeight || 320;
    const prev = lastViewportRef.current;
    if (Math.abs(l - prev.l) >= 1) {
      prev.l = l;
      setScrollLeftPx(l);
    }
    if (Math.abs(t - prev.t) >= 1) {
      prev.t = t;
      setScrollTopPx(t);
    }
    if (Math.abs(w - prev.w) >= 2) {
      prev.w = w;
      setViewportWidthPx(w);
    }
    if (Math.abs(h - prev.h) >= 2) {
      prev.h = h;
      setViewportHeightPx(h);
    }
    const { totalGridPx, stepPixelWidth: curStepPx } = pianoNavRef.current;
    if (
      shouldAutoExtendHorizontalBars({
        worldScrollLeftPx: l,
        viewportWidthPx: Math.max(200, w - 64),
        worldTotalWidthPx: Math.max(1, totalGridPx - 64),
        thresholdPx: Math.max(96, curStepPx * 16),
      }) &&
      autoExtendBeatsRef.current !== totalGridPx
    ) {
      autoExtendBeatsRef.current = totalGridPx;
      setExtraBars((b) => b + 8);
    }
  }, []);

  const handleScrollViewportEvent = useCallback(() => {
    if (scrollSyncRafRef.current !== null) return;
    scrollSyncRafRef.current = requestAnimationFrame(() => {
      scrollSyncRafRef.current = null;
      syncScrollViewportNow();
    });
  }, [syncScrollViewportNow]);

  useEffect(() => {
    return () => {
      if (scrollSyncRafRef.current !== null) {
        cancelAnimationFrame(scrollSyncRafRef.current);
        scrollSyncRafRef.current = null;
      }
    };
  }, []);

  pianoNavRef.current = {
    stepPixelWidth,
    pianoRowHeight,
    drumRowHeight,
    isDrumLanesActive,
    totalGridPx: pianoNavRef.current.totalGridPx,
  };

  const applyHorizontalZoom = useCallback((nextStepRaw: number, anchorGridOffsetX: number) => {
    const scroller = scrollRef.current;
    const { stepPixelWidth: curStep } = pianoNavRef.current;
    const currentScrollLeft = pendingScrollRef.current?.left ?? (scroller ? scroller.scrollLeft : 0);
    const res = computeAnchoredAxisZoom({
      currentScale: curStep,
      nextScale: nextStepRaw,
      minScale: MIN_PIANO_STEP_PX,
      maxScale: MAX_PIANO_STEP_PX,
      currentScrollPx: currentScrollLeft,
      anchorViewportOffsetPx: anchorGridOffsetX,
    });
    pianoNavRef.current.stepPixelWidth = res.scale;
    if (scroller) {
      pendingScrollRef.current = {
        ...(pendingScrollRef.current || {}),
        left: res.nextScrollPx,
      };
    }
    setStepPixelWidth(res.scale);
  }, []);

  const applyVerticalZoom = useCallback((nextHeightRaw: number, anchorRowsOffsetY: number) => {
    const scroller = scrollRef.current;
    const {
      isDrumLanesActive: drumMode,
      drumRowHeight: curDrumH,
      pianoRowHeight: curPianoH,
    } = pianoNavRef.current;
    const curScale = drumMode ? curDrumH : curPianoH;
    const minScale = drumMode ? MIN_DRUM_ROW_H : MIN_PIANO_ROW_H;
    const maxScale = drumMode ? MAX_DRUM_ROW_H : MAX_PIANO_ROW_H;
    const currentScrollTop = pendingScrollRef.current?.top ?? (scroller ? scroller.scrollTop : 0);
    const res = computeAnchoredAxisZoom({
      currentScale: curScale,
      nextScale: nextHeightRaw,
      minScale,
      maxScale,
      currentScrollPx: currentScrollTop,
      anchorViewportOffsetPx: anchorRowsOffsetY,
    });
    if (drumMode) {
      pianoNavRef.current.drumRowHeight = res.scale;
      setDrumRowHeight(res.scale);
    } else {
      pianoNavRef.current.pianoRowHeight = res.scale;
      setPianoRowHeight(res.scale);
    }
    if (scroller) {
      pendingScrollRef.current = {
        ...(pendingScrollRef.current || {}),
        top: res.nextScrollPx,
      };
    }
  }, []);

  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    const pending = pendingScrollRef.current;
    if (!scroller || !pending) return;
    pendingScrollRef.current = null;
    if (pending.left !== undefined) {
      scroller.scrollLeft = Math.max(0, pending.left);
    }
    if (pending.top !== undefined) {
      scroller.scrollTop = Math.max(0, pending.top);
    }
    syncScrollViewportNow();
  }, [stepPixelWidth, pianoRowHeight, drumRowHeight, syncScrollViewportNow]);

  const floatingTabsKey = effectiveFloatingTabs.join('|');
  useEffect(() => {
    const el = scrollRef.current;
    const rollVisible =
      activeTab === 'piano' ||
      activeTab === 'drumlanes' ||
      isTabFloating('piano') ||
      isTabFloating('drumlanes');
    if (!el || (isMinimized && !isTabFloating('piano') && !isTabFloating('drumlanes')) || !rollVisible) {
      return;
    }
    syncScrollViewportNow();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      syncScrollViewportNow();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [
    selectedTrack?.id,
    activeTab,
    isMinimized,
    customDeckHeight,
    isFullScreen,
    floatingTabsKey,
    isTabFloating,
    syncScrollViewportNow,
  ]);

  // Isolated Bottom-Deck Local Preview Playback (auditions only active track/pattern, never main timeline)
  const activePads: DrumPad[] =
    selectedTrack?.drumPads && selectedTrack.drumPads.length > 0
      ? selectedTrack.drumPads
      : drumPads;
  const activeScaleShort = MUSICAL_SCALES.find((s) => s.id === sketchScaleId)?.name || 'Minor';
  const selectedTrackRef = useRef(selectedTrack);
  selectedTrackRef.current = selectedTrack;
  const activePadsRef = useRef(activePads);
  activePadsRef.current = activePads;
  const isDrumTrackRef = useRef(isDrumTrack);
  isDrumTrackRef.current = isDrumTrack;
  const bpmRef = useRef(bpm);
  bpmRef.current = bpm;
  const clipDurRef = useRef(resolvedClipDurationBeats);
  clipDurRef.current = resolvedClipDurationBeats;

  const silenceLocalPreviewVoices = useCallback(() => {
    const lp = localPreviewRef.current;
    lp.activeNotes.forEach((entry, pitch) => {
      try {
        audioEngine.noteOff(pitch, entry.trackId, 0, Math.min(0.08, entry.release || 0.08));
      } catch {
        // ignore
      }
    });
    lp.activeNotes.clear();
    if (lp.audioSrc) {
      try {
        lp.audioSrc.stop();
        lp.audioSrc.disconnect();
      } catch {
        // ignore
      }
      lp.audioSrc = null;
    }
  }, [audioEngine]);

  const handleDeckPreviewTogglePlay = useCallback(() => {
    if (!selectedTrackRef.current) return;
    if (localPreviewRef.current.state === 'playing') {
      setLocalPreviewState('paused');
      silenceLocalPreviewVoices();
    } else {
      void audioEngine.initContext();
      setLocalPreviewState('playing');
    }
  }, [audioEngine, silenceLocalPreviewVoices]);

  const handleDeckPreviewPause = useCallback(() => {
    if (localPreviewRef.current.state === 'playing') {
      setLocalPreviewState('paused');
      silenceLocalPreviewVoices();
    }
  }, [silenceLocalPreviewVoices]);

  const handleDeckPreviewStop = useCallback(() => {
    setLocalPreviewState('stopped');
    localPreviewRef.current.beat = 0;
    setLocalPreviewBeat(0);
    silenceLocalPreviewVoices();
  }, [silenceLocalPreviewVoices]);

  useEffect(() => {
    setLocalPreviewState('stopped');
    localPreviewRef.current.beat = 0;
    setLocalPreviewBeat(0);
    silenceLocalPreviewVoices();
  }, [selectedTrack?.id, silenceLocalPreviewVoices]);

  useEffect(() => {
    return () => {
      silenceLocalPreviewVoices();
    };
  }, [silenceLocalPreviewVoices]);

  useEffect(() => {
    if (localPreviewState !== 'playing' || !selectedTrack) return;
    let cancelled = false;
    let timerId: number | null = null;

    const startScheduler = async () => {
      const ctx = await audioEngine.initContext();
      if (cancelled) return;
      if (ctx.state === 'suspended') {
        await ctx.resume().catch(() => {});
      }
      if (!audioEngine.getTrackInput(selectedTrack.id)) {
        audioEngine.registerTrack(selectedTrack);
      }

      const startAudioSrcForBeat = (trk: Track, fromBeat: number) => {
        if (localPreviewRef.current.audioSrc) {
          try {
            localPreviewRef.current.audioSrc.stop();
            localPreviewRef.current.audioSrc.disconnect();
          } catch {
            // ignore
          }
          localPreviewRef.current.audioSrc = null;
        }
        const clip = trk.audioClips?.[0] ?? trk.audioClip;
        const bufId = clip?.bufferId || trk.sampleBufferId;
        if (!bufId) return;
        const buf = audioEngine.getAudioBuffer(bufId);
        if (!buf) return;
        const secPerBeat = 60 / Math.max(20, bpmRef.current);
        const clipOffsetBeats = Math.max(0, fromBeat);
        const trimStartFrac = Math.max(0, Math.min(0.99, clip?.trimStart ?? 0));
        const trimStartSec = trimStartFrac * buf.duration;
        const offsetSec = Math.max(0, trimStartSec + clipOffsetBeats * secPerBeat);
        if (offsetSec >= buf.duration) return;
        const clipDurBeats = Math.max(4, clip?.durationBeats || trk.clipDurationBeats || 16);
        const remDurSec = Math.max(0.05, (clipDurBeats - clipOffsetBeats) * secPerBeat);
        const srcBpm = clip?.sourceBpm || clip?.detectedBpm;
        const warpRate =
          clip?.warpToProjectBpm && srcBpm && srcBpm > 0
            ? Math.max(0.25, Math.min(4, bpmRef.current / srcBpm))
            : 1;
        const src = audioEngine.playAudioBuffer(
          bufId,
          trk.id,
          ctx.currentTime + 0.01,
          offsetSec,
          remDurSec,
          clip?.pitchSemitones ?? 0,
          clip?.volume ?? 1,
          trk.fx.pitchSemitones ?? 0,
          warpRate,
          Boolean(clip?.reverse),
          clip?.fineTuneCents ?? 0
        );
        if (src) {
          localPreviewRef.current.audioSrc = src;
        }
      };

      const computeLoopBeats = (trk: Track): number => {
        if (trk.type === 'audio') {
          const clip = trk.audioClips?.[0] ?? trk.audioClip;
          return Math.max(4, clip?.durationBeats || trk.clipDurationBeats || clipDurRef.current || 16);
        }
        const maxEnd = (trk.notes || []).reduce(
          (m, n) => Math.max(m, n.startBeat + n.durationBeats),
          0
        );
        return Math.max(4, Math.ceil(Math.max(maxEnd, clipDurRef.current || 16) / 4) * 4);
      };

      let lastWallMs = performance.now();
      let lastUiSyncMs = lastWallMs;
      let scheduledUpToBeat = localPreviewRef.current.beat;

      if (selectedTrack.type === 'audio') {
        startAudioSrcForBeat(selectedTrack, localPreviewRef.current.beat);
      }

      const tick = () => {
        if (cancelled || localPreviewRef.current.state !== 'playing') return;
        const trk = selectedTrackRef.current;
        if (!trk) return;

        const nowWall = performance.now();
        const dtSec = Math.min(0.1, Math.max(0, (nowWall - lastWallMs) / 1000));
        lastWallMs = nowWall;

        const safeBpm = Math.max(20, bpmRef.current);
        const secPerBeat = 60 / safeBpm;
        const loopBeats = computeLoopBeats(trk);

        // Expire any active note records that already received noteOff
        localPreviewRef.current.activeNotes.forEach((entry, p) => {
          if (nowWall >= entry.offAtWallMs) {
            localPreviewRef.current.activeNotes.delete(p);
          }
        });

        const prevBeat = localPreviewRef.current.beat;
        let nextBeat = prevBeat + dtSec / secPerBeat;
        let wrapped = false;
        if (nextBeat >= loopBeats) {
          nextBeat = nextBeat % loopBeats;
          wrapped = true;
        }
        localPreviewRef.current.beat = nextBeat;

        if (nowWall - lastUiSyncMs >= 48) {
          lastUiSyncMs = nowWall;
          setLocalPreviewBeat(nextBeat);
        }

        if (trk.type === 'audio') {
          if (wrapped) {
            startAudioSrcForBeat(trk, nextBeat);
          }
          return;
        }

        // Schedule MIDI / Drum notes within lookahead window
        const lookaheadBeats = 0.09 / secPerBeat;
        const targetBeat = nextBeat + lookaheadBeats;
        const scheduleSpan = (spanStart: number, spanEnd: number, baseOffsetSec: number) => {
          const notes = trk.notes || [];
          const pads = activePadsRef.current;
          const isDrums = isDrumTrackRef.current;
          for (const note of notes) {
            if (note.startBeat >= spanStart && note.startBeat < spanEnd) {
              if (note.chance !== undefined && note.chance < 100 && Math.random() * 100 > note.chance) {
                continue;
              }
              const deltaBeats = note.startBeat - spanStart;
              const eventTime = ctx.currentTime + Math.max(0.004, baseOffsetSec + deltaBeats * secPerBeat);
              const dev = note.velocityDeviation ?? 0;
              const velJitter = dev !== 0 ? (Math.random() * 2 - 1) * Math.abs(dev) : 0;
              const vel = Math.max(1, Math.min(127, Math.round((note.velocity || 100) + velJitter)));
              const matchedPad = isDrums
                ? pads.find((p) => 36 + p.id === Math.round(note.pitch))
                : undefined;

              if (matchedPad) {
                audioEngine.triggerDrumPad(matchedPad, trk.id, eventTime, vel);
              } else {
                const durSec = Math.max(0.04, note.durationBeats * secPerBeat);
                audioEngine.noteOn(note.pitch, vel, trk, eventTime);
                audioEngine.noteOff(note.pitch, trk.id, eventTime + durSec, trk.release);
                localPreviewRef.current.activeNotes.set(note.pitch, {
                  trackId: trk.id,
                  release: trk.release || 0.12,
                  offAtWallMs: nowWall + (eventTime - ctx.currentTime + durSec) * 1000 + 60,
                });
              }
            }
          }
        };

        if (wrapped) {
          if (scheduledUpToBeat < loopBeats) {
            scheduleSpan(scheduledUpToBeat, loopBeats, 0);
          }
          const wrapDelaySec = Math.max(0, (loopBeats - nextBeat) * secPerBeat);
          scheduleSpan(0, targetBeat, wrapDelaySec);
          scheduledUpToBeat = targetBeat;
        } else {
          if (targetBeat > scheduledUpToBeat) {
            const winStart = Math.max(scheduledUpToBeat, prevBeat);
            if (targetBeat > winStart) {
              scheduleSpan(winStart, targetBeat, Math.max(0, (winStart - nextBeat) * secPerBeat));
            }
            scheduledUpToBeat = targetBeat;
          }
        }
      };

      timerId = window.setInterval(tick, 22);
    };

    void startScheduler();
    return () => {
      cancelled = true;
      if (timerId !== null) window.clearInterval(timerId);
    };
  }, [localPreviewState, selectedTrack?.id, audioEngine]);

  // Locked 60 FPS Direct DOM Playhead Update Loop for Piano Roll (follows Local Deck Preview when active)
  useEffect(() => {
    let animId: number;
    const updatePlayhead = () => {
      const lp = localPreviewRef.current;
      const exactBeat = lp.state !== 'stopped' ? lp.beat : audioEngine.getExactContinuousBeat();
      const x = 64 + exactBeat * 4 * pianoNavRef.current.stepPixelWidth;
      if (pianoPlayheadRef.current) {
        pianoPlayheadRef.current.style.transform = `translate3d(${x}px, 0, 0)`;
      }
      animId = requestAnimationFrame(updatePlayhead);
    };
    animId = requestAnimationFrame(updatePlayhead);
    return () => cancelAnimationFrame(animId);
  }, [audioEngine]);

  const flushCursorGuide = useCallback(() => {
    cursorGuideRafRef.current = null;
    const state = cursorGuidePendingRef.current;
    const vEl = cursorGuideVRef.current;
    const bandEl = cursorGuideBandRef.current;
    const stepEl = cursorGuideStepRef.current;
    if (!vEl || !bandEl || !stepEl) return;

    if (!state.visible) {
      vEl.style.opacity = '0';
      bandEl.style.opacity = '0';
      stepEl.style.opacity = '0';
      return;
    }

    vEl.style.opacity = '1';
    vEl.style.transform = `translate3d(${64 + state.snappedStepX}px, 0, 0)`;

    bandEl.style.opacity = '1';
    bandEl.style.height = `${state.rowH}px`;
    bandEl.style.transform = `translate3d(0, ${state.rowTop}px, 0)`;

    stepEl.style.opacity = '1';
    stepEl.style.width = `${Math.max(2, state.stepW)}px`;
    stepEl.style.height = `${Math.max(4, state.rowH)}px`;
    stepEl.style.transform = `translate3d(${64 + state.snappedStepX}px, ${state.rowTop}px, 0)`;
  }, []);

  const handleRowsMouseMove = useCallback(
    (e: React.MouseEvent<HTMLDivElement>, mode: 'drum' | 'chromatic', rowCount: number) => {
      const container = rowsContainerRef.current;
      const scroller = scrollRef.current;
      if (!container) return;
      if (scroller) {
        const scrollerRect = scroller.getBoundingClientRect();
        if (e.clientX - scrollerRect.left < 64) {
          if (cursorGuidePendingRef.current.visible) {
            cursorGuidePendingRef.current.visible = false;
            if (cursorGuideRafRef.current === null) {
              cursorGuideRafRef.current = requestAnimationFrame(flushCursorGuide);
            }
          }
          return;
        }
      }
      const rect = container.getBoundingClientRect();
      const relX = e.clientX - rect.left;
      const relY = e.clientY - rect.top;
      const gridX = relX - 64;
      const rowH = mode === 'drum' ? pianoNavRef.current.drumRowHeight : pianoNavRef.current.pianoRowHeight;
      if (gridX < 0 || relY < 0 || relY >= rowCount * rowH) {
        if (cursorGuidePendingRef.current.visible) {
          cursorGuidePendingRef.current.visible = false;
          if (cursorGuideRafRef.current === null) {
            cursorGuideRafRef.current = requestAnimationFrame(flushCursorGuide);
          }
        }
        return;
      }

      const rowIdx = Math.max(0, Math.min(rowCount - 1, Math.floor(relY / Math.max(1, rowH))));
      const curStepPx = pianoNavRef.current.stepPixelWidth;
      const effGrid = resolvePianoRollEffectiveGrid({
        stepPixelWidth: curStepPx,
        noteDuration,
        adaptive: isAdaptiveGrid,
        triplet: isTripletGrid,
      });
      const beatPos = computePianoRollBeatFromOffset({
        offsetPx: gridX,
        stepPixelWidth: curStepPx,
        noteDuration: effGrid.snapStepBeats,
        snapEnabled: isGridSnapEnabled,
      });
      const snappedStepX = (beatPos / 0.25) * curStepPx;
      const stepW = (effGrid.visualDuration / 0.25) * curStepPx;

      cursorGuidePendingRef.current = {
        gridX,
        snappedStepX,
        stepW,
        rowTop: rowIdx * rowH,
        rowH,
        visible: true,
      };
      if (cursorGuideRafRef.current === null) {
        cursorGuideRafRef.current = requestAnimationFrame(flushCursorGuide);
      }
    },
    [flushCursorGuide, isGridSnapEnabled, noteDuration, isAdaptiveGrid, isTripletGrid]
  );

  const handleRowsMouseLeave = useCallback(() => {
    cursorGuidePendingRef.current.visible = false;
    if (cursorGuideRafRef.current === null) {
      cursorGuideRafRef.current = requestAnimationFrame(flushCursorGuide);
    }
  }, [flushCursorGuide]);

  useEffect(() => {
    return () => {
      if (cursorGuideRafRef.current !== null) {
        cancelAnimationFrame(cursorGuideRafRef.current);
      }
    };
  }, []);

  const allowedTabsForTrack = useMemo(
    () =>
      getAvailableTabsForTrack(selectedTrack, {
        isSpectrumTopCeiling: isSpectrumOpen && spectrumPlacement === 'top-ceiling',
        isPianoKeysSet1: selectedTrack ? isPianoKeysSet1Track(selectedTrack) : false,
      }),
    [selectedTrack, isSpectrumOpen, spectrumPlacement]
  );
  const allowedTabsKey = allowedTabsForTrack.join('|');
  const lastAppliedPreferredTabRef = useRef<{ tab?: BottomDeckTabId; trackId?: string }>({});

  // Initial tab assignment when switching track type (unless pinned or overridden by preferredTab/openSignal)
  useEffect(() => {
    if (!selectedTrack) {
      if (isSpectrumOpen && spectrumPlacement === 'dock' && !isPinned) setActiveTab('spectrum');
      return;
    }
    if (isPinned) return;
    if (preferredTab && allowedTabsForTrack.includes(preferredTab)) return;
    if (selectedTrack.isSequencerTrack) {
      setActiveTab('sequencer');
    } else if (hasWaveformEditorTab) {
      setActiveTab('simpler');
    } else if (isDrumTrack) {
      setActiveTab('drumlanes');
    } else {
      setActiveTab('piano');
    }
  }, [selectedTrack?.id, selectedTrack?.isSequencerTrack, selectedTrack?.instrumentType, selectedTrack?.keyInstrumentId, selectedTrack?.soundfontInstrumentId, hasWaveformEditorTab, isDrumTrack, isKeyInstrumentTrack, isSpectrumOpen, spectrumPlacement, isPinned, preferredTab, allowedTabsKey]);

  useEffect(() => {
    if (!preferredTab) {
      lastAppliedPreferredTabRef.current = { tab: undefined, trackId: selectedTrack?.id };
      return;
    }
    const prev = lastAppliedPreferredTabRef.current;
    if (prev.tab === preferredTab && prev.trackId === selectedTrack?.id) return;
    lastAppliedPreferredTabRef.current = { tab: preferredTab, trackId: selectedTrack?.id };
    if (selectedTrack && !allowedTabsForTrack.includes(preferredTab)) {
      setActiveTab(allowedTabsForTrack[0] || 'simpler');
      return;
    }
    setActiveTab(preferredTab);
  }, [preferredTab, selectedTrack?.id, allowedTabsKey]);

  useEffect(() => {
    if (!selectedTrack) return;
    if (!allowedTabsForTrack.includes(activeTab)) {
      setActiveTab(allowedTabsForTrack[0] || 'simpler');
    }
  }, [selectedTrack?.id, allowedTabsKey, activeTab]);

  const clearDeckAutoHide = useCallback(() => {
    if (deckAutoHideTimerRef.current !== null) {
      window.clearTimeout(deckAutoHideTimerRef.current);
      deckAutoHideTimerRef.current = null;
    }
  }, []);

  const scheduleDeckAutoHide = useCallback(
    (e?: React.MouseEvent) => {
      clearDeckAutoHide();
      if (!autoHideEnabled || isMinimized || isFullScreen || isPinned) return;
      if (Date.now() - lastExplicitOpenAtRef.current < 4500) return;
      if (e && e.buttons !== 0) return;
      if (draggingNote || resizingNote || isDraggingDeckHeight || marqueeBox || activeSketchPreview) return;
      if (
        document.querySelector(
          '[data-testid="drum-pad-symbol-popover"], [data-testid="drum-save-preset-modal"], [data-testid="drum-my-kits-menu"]'
        )
      ) {
        return;
      }
      const relTarget = e?.relatedTarget as HTMLElement | null;
      if (
        relTarget &&
        typeof relTarget.closest === 'function' &&
        relTarget.closest(
          '[data-testid="drum-pad-symbol-popover"], [data-testid="drum-save-preset-modal"], [data-testid="drum-my-kits-menu"], [data-testid="drum-rack-deck"]'
        )
      ) {
        return;
      }
      deckAutoHideTimerRef.current = window.setTimeout(() => {
        deckAutoHideTimerRef.current = null;
        if (Date.now() - lastExplicitOpenAtRef.current < 4500) return;
        if (
          document.querySelector(
            '[data-testid="drum-pad-symbol-popover"], [data-testid="drum-save-preset-modal"], [data-testid="drum-my-kits-menu"]'
          )
        ) {
          return;
        }
        const activeEl = document.activeElement;
        if (
          activeEl &&
          deckRootRef.current?.contains(activeEl) &&
          (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'SELECT')
        ) {
          return;
        }
        setIsMinimized(true);
      }, 1150);
    },
    [
      autoHideEnabled,
      isMinimized,
      isFullScreen,
      isPinned,
      draggingNote,
      resizingNote,
      isDraggingDeckHeight,
      marqueeBox,
      activeSketchPreview,
      clearDeckAutoHide,
      setIsMinimized,
    ]
  );

  const openTabExplicitly = useCallback(
    (tab: BottomDeckTabId) => {
      clearDeckAutoHide();
      lastExplicitOpenAtRef.current = Date.now();
      onUserSelectTab?.(tab);
      setIsMinimized(false);
      setActiveTab(tab);
      if (tab !== 'spectrum' && spectrumPlacement === 'dock') {
        onCloseSpectrum?.();
      }
    },
    [clearDeckAutoHide, onUserSelectTab, setIsMinimized, spectrumPlacement, onCloseSpectrum]
  );

  useEffect(() => {
    if (!autoHideEnabled || isPinned) {
      clearDeckAutoHide();
    }
    return () => clearDeckAutoHide();
  }, [autoHideEnabled, isPinned, clearDeckAutoHide]);

  // Exclusivity guard: when Spectrum is open outside dock (e.g., top-ceiling), never keep dock stuck on 'spectrum'
  useEffect(() => {
    if (isSpectrumOpen && spectrumPlacement !== 'dock' && activeTab === 'spectrum') {
      if (selectedTrack) {
        if (selectedTrack.isSequencerTrack) setActiveTab('sequencer');
        else if (hasWaveformEditorTab) setActiveTab('simpler');
        else if (isDrumTrack) setActiveTab('drumlanes');
        else setActiveTab('piano');
      } else {
        setActiveTab('piano');
      }
    }
  }, [isSpectrumOpen, spectrumPlacement, activeTab, selectedTrack, hasWaveformEditorTab, isDrumTrack, isKeyInstrumentTrack]);

  // Explicit double-click on any track/clip or click on Applied FX / Spectrum opens target tab & focuses card
  useEffect(() => {
    if (!openSignal || openSignal.seq <= 0) return;
    clearDeckAutoHide();
    lastExplicitOpenAtRef.current = Date.now();
    setIsMinimized(false);
    setActiveTab(openSignal.openTab || 'piano');
    if (openSignal.clipId !== undefined) {
      setPitchEditorClipId(openSignal.clipId || null);
    }
    if (openSignal.fxInstanceId) {
      setFocusedFxInstanceId(openSignal.fxInstanceId);
      if (selectedTrack && selectedTrack.id === openSignal.trackId && selectedTrack.masterFxChain && onUpdateTrack) {
        let changed = false;
        const uncollapseNode = (nodes: MasterFxChainNode[]): MasterFxChainNode[] =>
          nodes.map((node) => {
            if (node.kind === 'effect') {
              if (node.instanceId === openSignal.fxInstanceId && node.collapsed) {
                changed = true;
                return { ...node, collapsed: false };
              }
              return node;
            }
            const nextChildren = node.children.map((c) => {
              if (c.instanceId === openSignal.fxInstanceId && c.collapsed) {
                changed = true;
                return { ...c, collapsed: false };
              }
              return c;
            });
            return { ...node, children: nextChildren };
          });
        const nextChain = uncollapseNode(selectedTrack.masterFxChain);
        if (changed) {
          onUpdateTrack(selectedTrack.id, { masterFxChain: nextChain });
        }
      }
    }
  }, [openSignal?.seq]);

  // Full 6-octave chromatic range (C1 to C7 / 73 semitones: 24 to 96) so tall & fullscreen views fill cleanly
  const allPitches = useMemo(() => {
    const list: Array<{ pitch: number; name: string; isBlack: boolean }> = [];
    const noteNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
    for (let p = 96; p >= 24; p--) {
      const octave = Math.floor(p / 12) - 1;
      const nIdx = p % 12;
      list.push({
        pitch: p,
        name: `${noteNames[nIdx]}${octave}`,
        isBlack: noteNames[nIdx].includes('#'),
      });
    }
    return list;
  }, []);

  // Drum kit lanes ordered top-to-bottom (Pad 15 down to Pad 0 so Kick & Snare are near bottom)
  const drumLanes = useMemo(
    () =>
      [...activePads].reverse().map((pad) => ({
        pad,
        pitch: 36 + pad.id,
        name: pad.name,
        color: pad.color || '#57d99f',
        key: pad.keyTrigger,
      })),
    [activePads]
  );

  // Ghost Notes derived from other tracks in project
  const otherTracksWithNotes = useMemo(
    () =>
      allTracks.filter(
        (t) => t.id !== selectedTrack?.id && Array.isArray(t.notes) && t.notes.length > 0
      ),
    [allTracks, selectedTrack?.id]
  );
  const ghostNotes = useMemo(() => {
    if (!showGhostNotes) return [];
    const filtered = otherTracksWithNotes.filter(
      (t) => ghostTrackFilter === 'all' || ghostTrackFilter.includes(t.id)
    );
    return filtered.flatMap((t) =>
      t.notes.map((n) => ({
        trackId: t.id,
        trackName: t.name,
        color: t.color || '#a5b5ad',
        note: n,
      }))
    );
  }, [showGhostNotes, otherTracksWithNotes, ghostTrackFilter]);
  const ghostPitchSet = useMemo(
    () => new Set<number>(ghostNotes.map((g) => g.note.pitch)),
    [ghostNotes]
  );

  const displayedPitches = useMemo(
    () =>
      computeFoldedChromaticPitches({
        allPitches,
        notes: selectedTrack?.notes || [],
        foldEnabled: isFoldEnabled,
        rootSemitone: sketchRootSemitone,
      }),
    [allPitches, selectedTrack?.notes, isFoldEnabled, sketchRootSemitone]
  );

  // Clamp scrollTop cleanly if Fold shrinks scrollable rows
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || isDrumLanesActive) return;
    const maxTop = Math.max(0, displayedPitches.length * pianoRowHeight + 24 - (el.clientHeight || 200));
    if (el.scrollTop > maxTop) {
      el.scrollTop = maxTop;
      syncScrollViewportNow();
    }
  }, [displayedPitches.length, pianoRowHeight, isFoldEnabled, isDrumLanesActive, syncScrollViewportNow]);

  // Dynamic Infinite Piano Roll length: automatically extends as notes or ghost notes reach right
  const maxNoteBeat = useMemo(() => {
    let maxB = 0;
    for (const n of selectedTrack?.notes || []) {
      const e = n.startBeat + n.durationBeats;
      if (e > maxB) maxB = e;
    }
    for (const g of ghostNotes) {
      const e = g.note.startBeat + g.note.durationBeats;
      if (e > maxB) maxB = e;
    }
    return maxB;
  }, [selectedTrack?.notes, ghostNotes]);
  const totalBeats = Math.max(64, Math.ceil((maxNoteBeat + 16) / 16) * 16) + extraBars * 4;
  pianoNavRef.current.totalGridPx = 64 + totalBeats * 4 * stepPixelWidth;

  const beatPx = stepPixelWidth * 4;
  const effectiveGrid = useMemo(
    () =>
      resolvePianoRollEffectiveGrid({
        stepPixelWidth,
        noteDuration,
        adaptive: isAdaptiveGrid,
        triplet: isTripletGrid,
      }),
    [stepPixelWidth, noteDuration, isAdaptiveGrid, isTripletGrid]
  );
  const visibleBeatRange = useMemo(
    () =>
      computeVisibleBeatRange({
        scrollLeftPx,
        viewportWidthPx: Math.max(200, viewportWidthPx - 64),
        pxPerBeat: beatPx,
        totalBeats,
        overscanPx: 320,
      }),
    [scrollLeftPx, viewportWidthPx, beatPx, totalBeats]
  );
  const visBeatIntStart = Math.max(0, Math.floor(visibleBeatRange.startBeat));
  const visBeatIntEnd = Math.min(totalBeats - 1, Math.ceil(visibleBeatRange.endBeat));

  const visibleChromaticRange = useMemo(
    () =>
      computeVisibleRowRange({
        totalRows: displayedPitches.length,
        rowHeightPx: pianoRowHeight,
        scrollTopPx,
        viewportHeightPx,
        overscanRows: 6,
      }),
    [displayedPitches.length, pianoRowHeight, scrollTopPx, viewportHeightPx]
  );

  // Pre-culled horizontal notes & ghost notes indexed by pitch so every row lookup is O(1)
  const visibleTrackNotes = useMemo(() => {
    const notes = selectedTrack?.notes || [];
    const activeId = draggingNote?.noteId || resizingNote?.noteId || null;
    return notes.filter(
      (n) =>
        n.id === activeId ||
        isBeatSpanVisible(
          n.startBeat,
          n.durationBeats,
          visibleBeatRange.startBeat,
          visibleBeatRange.endBeat
        )
    );
  }, [selectedTrack?.notes, draggingNote?.noteId, resizingNote?.noteId, visibleBeatRange]);

  const notesByExactPitch = useMemo(() => {
    const map = new Map<number, MidiNote[]>();
    for (const n of visibleTrackNotes) {
      let arr = map.get(n.pitch);
      if (!arr) {
        arr = [];
        map.set(n.pitch, arr);
      }
      arr.push(n);
    }
    return map;
  }, [visibleTrackNotes]);

  const notesByChromaticPitch = useMemo(() => {
    const map = new Map<number, MidiNote[]>();
    for (const n of visibleTrackNotes) {
      const p = Math.max(24, Math.min(96, Math.round(n.pitch)));
      let arr = map.get(p);
      if (!arr) {
        arr = [];
        map.set(p, arr);
      }
      arr.push(n);
    }
    return map;
  }, [visibleTrackNotes]);

  const ghostsByExactPitch = useMemo(() => {
    const map = new Map<number, typeof ghostNotes>();
    if (!showGhostNotes) return map;
    for (const gn of ghostNotes) {
      if (
        !isBeatSpanVisible(
          gn.note.startBeat,
          gn.note.durationBeats,
          visibleBeatRange.startBeat,
          visibleBeatRange.endBeat
        )
      ) {
        continue;
      }
      let arr = map.get(gn.note.pitch);
      if (!arr) {
        arr = [];
        map.set(gn.note.pitch, arr);
      }
      arr.push(gn);
    }
    return map;
  }, [showGhostNotes, ghostNotes, visibleBeatRange]);

  const ghostsByChromaticPitch = useMemo(() => {
    const map = new Map<number, typeof ghostNotes>();
    if (!showGhostNotes) return map;
    for (const gn of ghostNotes) {
      if (
        !isBeatSpanVisible(
          gn.note.startBeat,
          gn.note.durationBeats,
          visibleBeatRange.startBeat,
          visibleBeatRange.endBeat
        )
      ) {
        continue;
      }
      const p = Math.round(gn.note.pitch);
      let arr = map.get(p);
      if (!arr) {
        arr = [];
        map.set(p, arr);
      }
      arr.push(gn);
    }
    return map;
  }, [showGhostNotes, ghostNotes, visibleBeatRange]);

  const detectedChords = useMemo(() => {
    if (!selectedTrack || isDrumTrack) return [];
    return detectChordsInNotes(selectedTrack.notes || [], 0.5);
  }, [selectedTrack, isDrumTrack]);

  useEffect(() => {
    if (scrollRef.current) {
      if (preserveViewportOnTrackSwitchRef.current) {
        preserveViewportOnTrackSwitchRef.current = false;
        syncScrollViewportNow();
        return;
      }
      if (isDrumTrack && activeTab === 'drumlanes') {
        scrollRef.current.scrollTop = 0;
      } else {
        scrollRef.current.scrollTop = Math.round(28 * pianoNavRef.current.pianoRowHeight); // Center around C4
      }
      syncScrollViewportNow();
    }
  }, [selectedTrack?.id, isDrumTrack, activeTab, syncScrollViewportNow]);

  // Smooth rAF-coalesced Wheel Zoom (Ctrl/Cmd+Wheel horizontal cursor-anchored, Alt/Ctrl+Shift+Wheel vertical row zoom, Shift+Wheel pan)
  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller || isMinimized || (activeTab !== 'piano' && activeTab !== 'drumlanes')) return;

    const flushWheel = () => {
      wheelRafRef.current = null;
      const pending = wheelPendingRef.current;
      wheelPendingRef.current = null;
      const el = scrollRef.current;
      if (!pending || !el) return;
      const rect = el.getBoundingClientRect();

      if (Math.abs(pending.xFactor - 1) > 1e-6) {
        const anchorGridX = Math.max(0, pending.clientX - rect.left - 64);
        applyHorizontalZoom(pianoNavRef.current.stepPixelWidth * pending.xFactor, anchorGridX);
      }
      if (Math.abs(pending.yFactor - 1) > 1e-6) {
        const anchorRowsY = Math.max(0, pending.clientY - rect.top - 20);
        const curRowH = pianoNavRef.current.isDrumLanesActive
          ? pianoNavRef.current.drumRowHeight
          : pianoNavRef.current.pianoRowHeight;
        applyVerticalZoom(curRowH * pending.yFactor, anchorRowsY);
      }
    };

    const handleWheel = (e: WheelEvent) => {
      const targetEl = e.target as HTMLElement | null;
      const isHoveringRuler = Boolean(targetEl?.closest('[data-testid="piano-roll-ruler"]'));
      const isCtrlZoom = e.ctrlKey || e.metaKey;
      const isAltVerticalZoom = e.altKey && !isCtrlZoom;

      if (isCtrlZoom || isAltVerticalZoom || isHoveringRuler) {
        e.preventDefault();
        const factor = computeSmoothWheelZoomFactor(e.deltaY, e.deltaMode, 0.0048);
        const cur = wheelPendingRef.current || {
          xFactor: 1,
          yFactor: 1,
          clientX: e.clientX,
          clientY: e.clientY,
        };
        if (isAltVerticalZoom || (isCtrlZoom && e.shiftKey)) {
          cur.yFactor *= factor;
        } else {
          cur.xFactor *= factor;
        }
        cur.clientX = e.clientX;
        cur.clientY = e.clientY;
        wheelPendingRef.current = cur;
        if (wheelRafRef.current === null) {
          wheelRafRef.current = requestAnimationFrame(flushWheel);
        }
      } else if (e.shiftKey && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        const unitScale = e.deltaMode === 1 ? 24 : 1;
        scroller.scrollLeft += e.deltaY * unitScale;
      }
    };

    scroller.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      scroller.removeEventListener('wheel', handleWheel);
      if (wheelRafRef.current !== null) {
        cancelAnimationFrame(wheelRafRef.current);
        wheelRafRef.current = null;
      }
      wheelPendingRef.current = null;
    };
  }, [selectedTrack?.id, activeTab, isMinimized, applyHorizontalZoom, applyVerticalZoom]);

  // Smooth rAF-coalesced 2D Top Bar Ruler Hold-Drag (Up/Down = anchored zoom, Left/Right = slide)
  useEffect(() => {
    if (!rulerDrag) return;
    let latestX = rulerDrag.startX;
    let latestY = rulerDrag.startY;
    let hasDraggedLive = rulerDrag.hasDragged;

    const flushRuler = () => {
      rulerRafRef.current = null;
      const scroller = scrollRef.current;
      if (!scroller) return;
      const dx = latestX - rulerDrag.startX;
      const dy = latestY - rulerDrag.startY;
      const nextStep = computeDragZoomLevel({
        startZoom: rulerDrag.startStepPx,
        deltaY: dy,
        minZoom: MIN_PIANO_STEP_PX,
        maxZoom: MAX_PIANO_STEP_PX,
        sensitivity: 0.015,
      });
      const anchorOffsetInGrid = rulerDrag.pointerGridX + dx;
      const desiredScrollLeft = Math.max(0, rulerDrag.anchorBeat * 4 * nextStep - anchorOffsetInGrid);
      pianoNavRef.current.stepPixelWidth = nextStep;
      pendingScrollRef.current = {
        ...(pendingScrollRef.current || {}),
        left: desiredScrollLeft,
      };
      setStepPixelWidth(nextStep);
    };

    const handleMove = (e: MouseEvent) => {
      latestX = e.clientX;
      latestY = e.clientY;
      const dx = latestX - rulerDrag.startX;
      const dy = latestY - rulerDrag.startY;
      if (!hasDraggedLive && (Math.abs(dx) >= 4 || Math.abs(dy) >= 4)) {
        hasDraggedLive = true;
        setRulerDrag((prev) => (prev ? { ...prev, hasDragged: true } : prev));
      }
      if (hasDraggedLive && rulerRafRef.current === null) {
        rulerRafRef.current = requestAnimationFrame(flushRuler);
      }
    };

    const handleUp = () => {
      if (rulerRafRef.current !== null) {
        cancelAnimationFrame(rulerRafRef.current);
        rulerRafRef.current = null;
      }
      setRulerDrag(null);
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      if (rulerRafRef.current !== null) {
        cancelAnimationFrame(rulerRafRef.current);
        rulerRafRef.current = null;
      }
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [rulerDrag]);

  // Keyboard shortcuts: L toggles Line-Draw, Esc cancels/exits Line-Draw, Alt+V ghost notes toggle, Q quantize, Ctrl+D/C/V/X/A, Delete/Backspace, Arrows
  const keyboardShortcutHandlerRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keyboardShortcutHandlerRef.current = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }

      const activeSelectionSet =
        selectedNoteIds.size > 0
          ? selectedNoteIds
          : selectedNoteId
          ? new Set([selectedNoteId])
          : new Set<string>();

      const isPianoRollSurfaceOpen =
        !showDeckMinimized &&
        Boolean(selectedTrack) &&
        (activeTab === 'piano' ||
          activeTab === 'drumlanes' ||
          effectiveFloatingTabs.includes('piano') ||
          effectiveFloatingTabs.includes('drumlanes'));

      const isPianoRollEditorFocused =
        isPianoRollSurfaceOpen &&
        (isFullScreen ||
          document.body.dataset.dawActiveArea === 'piano-roll' ||
          Boolean(
            e.target instanceof HTMLElement &&
              (e.target.closest('[data-testid="piano-roll-deck"]') ||
                e.target.closest('[data-floating-deck-tab="piano"]') ||
                e.target.closest('[data-floating-deck-tab="drumlanes"]'))
          ));

      if (e.key === 'Escape') {
        if (activeSketchStrokeRef.current) {
          e.preventDefault();
          cancelActiveSketchStroke();
          return;
        }
        if (isSketchMode || pianoToolMode !== 'draw' || armedChordVoicing) {
          e.preventDefault();
          setToolModeSynced('draw');
          setArmedChordVoicing(null);
          return;
        }
        if (selectedNoteIds.size > 0 || selectedNoteId) {
          selectSingleNote(null);
          return;
        }
      }

      // Ctrl/Cmd + A selects all notes on the active MIDI/Drum track when Piano Roll is active
      if ((e.ctrlKey || e.metaKey) && (e.key === 'a' || e.key === 'A')) {
        if (isPianoRollEditorFocused && selectedTrack && selectedTrack.notes.length > 0) {
          e.preventDefault();
          e.stopPropagation();
          const allIds = new Set(selectedTrack.notes.map((n) => n.id));
          selectNoteSet(allIds, selectedTrack.notes[0]?.id ?? null);
          return;
        }
      }

      // Ctrl/Cmd + C copies selected notes into isolated Piano Roll clipboard (pastes ONLY into Piano Rolls)
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'c' || e.key === 'C')) {
        if (isPianoRollEditorFocused && selectedTrack && onUpdateTrack) {
          e.preventDefault();
          e.stopPropagation();
          if (activeSelectionSet.size > 0) {
            const copied = copyNotesToPianoRollClipboard(
              selectedTrack.notes,
              activeSelectionSet,
              selectedTrack.id
            );
            if (copied) {
              setPianoRollClipboard(copied);
              setRiffFeedback(
                `Copied ${copied.notes.length} note${copied.notes.length > 1 ? 's' : ''} (Ctrl+V in Piano Roll)`
              );
              window.setTimeout(
                () => setRiffFeedback((prev) => (prev?.startsWith('Copied ') ? null : prev)),
                1800
              );
            }
          }
          return;
        }
      }

      // Ctrl/Cmd + X cuts selected notes into isolated Piano Roll clipboard
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'x' || e.key === 'X')) {
        if (isPianoRollEditorFocused && selectedTrack && onUpdateTrack && activeSelectionSet.size > 0) {
          e.preventDefault();
          e.stopPropagation();
          const copied = copyNotesToPianoRollClipboard(
            selectedTrack.notes,
            activeSelectionSet,
            selectedTrack.id
          );
          if (copied) {
            setPianoRollClipboard(copied);
            onRecordNotesUndoSnapshot?.(selectedTrack.id, selectedTrack.notes);
            onUpdateTrack(selectedTrack.id, {
              notes: filterOutNoteIds(selectedTrack.notes, activeSelectionSet),
            });
            selectSingleNote(null);
          }
          return;
        }
      }

      // Ctrl/Cmd + V pastes ONLY Piano Roll clipboard notes into the active Piano Roll
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'v' || e.key === 'V')) {
        if (isPianoRollEditorFocused && selectedTrack && onUpdateTrack) {
          e.preventDefault();
          e.stopPropagation();
          if (pianoRollClipboard && pianoRollClipboard.notes.length > 0) {
            const anchorBeat =
              localPreviewState !== 'stopped' ? localPreviewBeat : audioEngine.getPlayheadBeat();
            const pasted = pastePianoRollClipboard({
              existingNotes: selectedTrack.notes,
              clipboard: pianoRollClipboard,
              targetTrackId: selectedTrack.id,
              playheadBeat: anchorBeat,
              fallbackStepBeats: noteDuration,
            });
            if (pasted.pastedIds.length > 0) {
              onRecordNotesUndoSnapshot?.(selectedTrack.id, selectedTrack.notes);
              if (pasted.pastedEndBeat >= totalBeats - 4) {
                setExtraBars((prev) => prev + Math.max(8, Math.ceil((pasted.pastedEndBeat - totalBeats) / 4) + 4));
              }
              onUpdateTrack(selectedTrack.id, { notes: pasted.nextNotes });
              selectNoteSet(new Set(pasted.pastedIds), pasted.pastedIds[0] ?? null);
            }
          }
          return;
        }
      }

      // Ctrl/Cmd + D duplicates selected notes immediately after their span
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'd' || e.key === 'D')) {
        if (isPianoRollEditorFocused && selectedTrack && onUpdateTrack) {
          e.preventDefault();
          e.stopPropagation();
          if (activeSelectionSet.size > 0) {
            const dup = duplicateSelectedNotes(
              selectedTrack.notes,
              activeSelectionSet,
              noteDuration
            );
            if (dup.duplicatedIds.length > 0) {
              onRecordNotesUndoSnapshot?.(selectedTrack.id, selectedTrack.notes);
              if (dup.maxEndBeat >= totalBeats - 4) {
                setExtraBars((prev) => prev + Math.max(8, Math.ceil((dup.maxEndBeat - totalBeats) / 4) + 4));
              }
              onUpdateTrack(selectedTrack.id, { notes: dup.nextNotes });
              selectNoteSet(new Set(dup.duplicatedIds), dup.duplicatedIds[0] ?? null);
            }
          }
          return;
        }
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'l' || e.key === 'L')) {
        if ((activeTab === 'piano' || activeTab === 'drumlanes') && selectedTrack) {
          e.preventDefault();
          const nextMode = pianoToolMode === 'sketch' ? 'draw' : 'sketch';
          setToolModeSynced(nextMode);
          if (nextMode === 'sketch' && !isFullScreen) {
            setCustomDeckHeight((h) => (h < 375 ? Math.min(window.innerHeight - 165, 390) : h));
          }
          return;
        }
      }

      // C toggles Chop/Slice tool
      if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'c' || e.key === 'C')) {
        if ((activeTab === 'piano' || activeTab === 'drumlanes') && selectedTrack) {
          e.preventDefault();
          setToolModeSynced(pianoToolMode === 'chop' ? 'draw' : 'chop');
          return;
        }
      }

      // S toggles FL Slide on selected notes, or switches to Slide tool when none selected
      if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 's' || e.key === 'S')) {
        if ((activeTab === 'piano' || activeTab === 'drumlanes') && selectedTrack && onUpdateTrack) {
          e.preventDefault();
          const sel =
            selectedNoteIds.size > 0
              ? selectedNoteIds
              : selectedNoteId
              ? new Set([selectedNoteId])
              : null;
          if (sel && sel.size > 0) {
            onRecordNotesUndoSnapshot?.(selectedTrack.id, selectedTrack.notes);
            onUpdateTrack(selectedTrack.id, {
              notes: toggleSlideOnNotes(selectedTrack.notes, sel),
            });
          } else {
            setToolModeSynced(pianoToolMode === 'slide' ? 'draw' : 'slide');
          }
          return;
        }
      }

      if (e.altKey && (e.key === 'v' || e.key === 'V')) {
        e.preventDefault();
        setShowGhostNotes((prev) => !prev);
        return;
      }

      // Alt + K: Snap selected (or all) notes cleanly to active musical scale
      if (e.altKey && (e.key === 'k' || e.key === 'K')) {
        if ((activeTab === 'piano' || activeTab === 'drumlanes') && selectedTrack && onUpdateTrack) {
          e.preventDefault();
          const selSet =
            selectedNoteIds.size > 0
              ? selectedNoteIds
              : selectedNoteId
              ? new Set([selectedNoteId])
              : undefined;
          const snapped = snapMidiNotesToScale({
            notes: selectedTrack.notes || [],
            rootSemitone: sketchRootSemitone,
            scaleId: sketchScaleId,
            selectedNoteIds: selSet,
          });
          onRecordNotesUndoSnapshot?.(selectedTrack.id, selectedTrack.notes);
          onUpdateTrack(selectedTrack.id, { notes: snapped });
          setIsScaleLockEnabled(true);
          setRiffFeedback('Snapped notes to active scale (Alt+K)');
          window.setTimeout(() => setRiffFeedback((prev) => (prev?.includes('Alt+K') ? null : prev)), 1800);
          return;
        }
      }

      // Alt + E: Toggle FL-style Riff Machine generator
      if (e.altKey && (e.key === 'e' || e.key === 'E')) {
        if ((activeTab === 'piano' || activeTab === 'drumlanes') && selectedTrack) {
          e.preventDefault();
          toggleSideTool('riff');
          return;
        }
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'q' || e.key === 'Q')) {
        if ((activeTab === 'piano' || activeTab === 'drumlanes') && selectedTrack && selectedTrack.notes.length > 0) {
          e.preventDefault();
          if (onQuantizeNotes) {
            onQuantizeNotes(selectedTrack.id, noteDuration);
          } else if (onUpdateTrack) {
            onUpdateTrack(selectedTrack.id, {
              notes: quantizeMidiNotes(selectedTrack.notes, noteDuration),
            });
          }
          return;
        }
      }

      // Delete selected note(s) via Backspace or Delete
      if ((e.key === 'Backspace' || e.key === 'Delete') && activeSelectionSet.size > 0 && isPianoRollEditorFocused) {
        e.preventDefault();
        e.stopPropagation();
        if (activeSelectionSet.size > 1 && selectedTrack && onUpdateTrack) {
          onRecordNotesUndoSnapshot?.(selectedTrack.id, selectedTrack.notes);
          onUpdateTrack(selectedTrack.id, {
            notes: filterOutNoteIds(selectedTrack.notes, activeSelectionSet),
          });
        } else {
          const singleId = Array.from(activeSelectionSet)[0];
          if (singleId) onDeleteNote(singleId);
        }
        selectSingleNote(null);
        return;
      }

      // Note length nudge with [ and ]
      const nudgeStep = isGridSnapEnabled ? effectiveGrid.snapStepBeats : 0.05;
      const minNoteDur = isGridSnapEnabled ? Math.min(0.125, effectiveGrid.snapStepBeats) : 0.04;
      if ((e.key === '[' || e.key === ']') && activeSelectionSet.size > 0 && selectedTrack && onUpdateTrack) {
        const delta = e.key === ']' ? nudgeStep : -nudgeStep;
        onUpdateTrack(selectedTrack.id, {
          notes: selectedTrack.notes.map((n) =>
            activeSelectionSet.has(n.id)
              ? { ...n, durationBeats: Math.max(minNoteDur, Math.min(32, Number((n.durationBeats + delta).toFixed(4)))) }
              : n
          ),
        });
      }

      // Arrow keys to shift selected note(s) across timeline and pitches
      if (activeSelectionSet.size > 0 && selectedTrack && onUpdateTrack) {
        const primaryNote =
          selectedTrack.notes.find((n) => n.id === selectedNoteId) ||
          selectedTrack.notes.find((n) => activeSelectionSet.has(n.id));
        if (primaryNote) {
          if (e.key === 'ArrowLeft') {
            e.preventDefault();
            if (e.shiftKey) {
              onUpdateTrack(selectedTrack.id, {
                notes: selectedTrack.notes.map((n) =>
                  activeSelectionSet.has(n.id)
                    ? { ...n, durationBeats: Math.max(minNoteDur, Number((n.durationBeats - nudgeStep).toFixed(4))) }
                    : n
                ),
              });
            } else {
              onUpdateTrack(selectedTrack.id, {
                notes: selectedTrack.notes.map((n) =>
                  activeSelectionSet.has(n.id)
                    ? { ...n, startBeat: Math.max(0, Number((n.startBeat - nudgeStep).toFixed(4))) }
                    : n
                ),
              });
            }
          } else if (e.key === 'ArrowRight') {
            e.preventDefault();
            if (e.shiftKey) {
              onUpdateTrack(selectedTrack.id, {
                notes: selectedTrack.notes.map((n) =>
                  activeSelectionSet.has(n.id)
                    ? { ...n, durationBeats: Math.min(32, Number((n.durationBeats + nudgeStep).toFixed(4))) }
                    : n
                ),
              });
            } else {
              onUpdateTrack(selectedTrack.id, {
                notes: selectedTrack.notes.map((n) =>
                  activeSelectionSet.has(n.id)
                    ? { ...n, startBeat: Number((n.startBeat + nudgeStep).toFixed(4)) }
                    : n
                ),
              });
            }
          } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            const dir = e.key === 'ArrowUp' ? 1 : -1;
            const selectedSnapshots: BatchNoteSnapshot[] = selectedTrack.notes
              .filter((n) => activeSelectionSet.has(n.id))
              .map((n) => ({ id: n.id, startBeat: n.startBeat, pitch: n.pitch }));

            if (isDrumTrack && activeTab === 'drumlanes') {
              const moved = moveSelectedNotesBatch({
                notes: selectedTrack.notes,
                initialNotes: selectedSnapshots,
                deltaBeats: 0,
                pitchDeltaRows: dir,
                isDrumLanes: true,
                drumLanePitches: drumLanes.map((dl) => dl.pitch),
                isFoldEnabled,
                displayedPitches: displayedPitches.map((p) => p.pitch),
                isScaleLockEnabled,
                rootSemitone: sketchRootSemitone,
                scaleId: sketchScaleId,
              });
              onUpdateTrack(selectedTrack.id, { notes: moved });
              const curIdx = drumLanes.findIndex((dl) => dl.pitch === primaryNote.pitch);
              const nextIdx = curIdx - dir;
              if (curIdx >= 0 && nextIdx >= 0 && nextIdx < drumLanes.length) {
                handleAuditionPad(drumLanes[nextIdx].pad);
              }
            } else {
              const octaveOffset = e.shiftKey ? dir * 12 : dir;
              const nextNotes = selectedTrack.notes.map((n) => {
                if (!activeSelectionSet.has(n.id)) return n;
                const nextPitch = stepPitchInScale({
                  currentPitch: n.pitch,
                  direction: dir,
                  octaveJump: e.shiftKey,
                  scaleLockEnabled: isScaleLockEnabled,
                  rootSemitone: sketchRootSemitone,
                  scaleId: sketchScaleId,
                });
                return { ...n, pitch: nextPitch };
              });
              onUpdateTrack(selectedTrack.id, { notes: nextNotes });
              const audPitch = stepPitchInScale({
                currentPitch: primaryNote.pitch,
                direction: dir,
                octaveJump: Boolean(e.shiftKey && octaveOffset),
                scaleLockEnabled: isScaleLockEnabled,
                rootSemitone: sketchRootSemitone,
                scaleId: sketchScaleId,
              });
              handleAuditionKey(audPitch);
            }
          }
        }
      }
    };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => keyboardShortcutHandlerRef.current(e);
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  // Clamp custom deck height if viewport shrinks
  useEffect(() => {
    const onResize = () => {
      const maxAllowed = Math.max(220, window.innerHeight - 150);
      setCustomDeckHeight((h) => Math.max(160, Math.min(maxAllowed, h)));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Handle Custom Deck Height Resizing
  const handleStartDeckResize = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsDraggingDeckHeight(true);
    setDragStartY(e.clientY);
    setStartDeckHeight(customDeckHeight);
  };

  useEffect(() => {
    const handleMove = (e: MouseEvent) => {
      if (!isDraggingDeckHeight) return;
      const deltaY = dragStartY - e.clientY;
      const maxAllowed = Math.max(240, window.innerHeight - 150);
      const newHeight = Math.max(160, Math.min(maxAllowed, Math.round(startDeckHeight + deltaY)));
      setCustomDeckHeight(newHeight);
    };

    const handleUp = () => {
      if (isDraggingDeckHeight) setIsDraggingDeckHeight(false);
    };

    if (isDraggingDeckHeight) {
      window.addEventListener('mousemove', handleMove);
      window.addEventListener('mouseup', handleUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [isDraggingDeckHeight, dragStartY, startDeckHeight]);

  // Interactive Note Resizing Drag Handler (snapped when Magnet is ON, completely free when OFF)
  useEffect(() => {
    const handleResizeMove = (e: MouseEvent) => {
      if (!resizingNote || !selectedTrack || !onUpdateTrack) return;
      const deltaX = e.clientX - resizingNote.startX;
      const deltaBeats = deltaX / (stepPixelWidth * 4); // 4 steps = 1 beat
      const snapStep = effectiveGrid.snapStepBeats;
      const resized = computeResizedMidiNoteMemory({
        initialStartBeat: resizingNote.startBeat,
        initialDurationBeats: resizingNote.initialDur,
        initialOriginalDurationBeats: resizingNote.initialOriginalDurationBeats,
        deltaBeats,
        edge: resizingNote.edge,
        snapEnabled: isGridSnapEnabled,
        snapStepBeats: snapStep,
      });

      if (scrollRef.current && e.clientX > window.innerWidth - 80) {
        scrollRef.current.scrollLeft += 16;
      }

      if (resized.startBeat + resized.durationBeats >= totalBeats - 4) {
        setExtraBars((prev) => prev + 8);
      }

      onUpdateTrack(selectedTrack.id, {
        notes: selectedTrack.notes.map((n) =>
          n.id === resizingNote.noteId
            ? {
                ...n,
                startBeat: resized.startBeat,
                durationBeats: resized.durationBeats,
                originalDurationBeats: resized.originalDurationBeats,
              }
            : n
        ),
      });
    };

    const handleResizeUp = () => {
      if (resizingNote && selectedTrack && onUpdateTrack) {
        const merged = mergeOverlappingSamePitchNotes(selectedTrack.notes, resizingNote.noteId);
        if (merged.length !== selectedTrack.notes.length) {
          onUpdateTrack(selectedTrack.id, { notes: merged });
        }
      }
      if (resizingNote) setResizingNote(null);
    };

    if (resizingNote) {
      window.addEventListener('mousemove', handleResizeMove);
      window.addEventListener('mouseup', handleResizeUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleResizeMove);
      window.removeEventListener('mouseup', handleResizeUp);
    };
  }, [resizingNote, selectedTrack, onUpdateTrack, stepPixelWidth, isGridSnapEnabled, effectiveGrid.snapStepBeats, totalBeats]);

  // Interactive Note Move / Drag Handler (Moving notes in time & pitch + rate-limited pitch preview without stuck notes)
  const dragPreviewRef = useRef<{
    lastPitch: number | null;
    lastPreviewAt: number;
    offTimer: number | null;
    trackId: string | null;
    trackRelease: number;
  }>({ lastPitch: null, lastPreviewAt: 0, offTimer: null, trackId: null, trackRelease: 0.2 });

  const stopDragPreviewNote = useCallback(() => {
    const dp = dragPreviewRef.current;
    if (dp.offTimer !== null) {
      window.clearTimeout(dp.offTimer);
      dp.offTimer = null;
    }
    if (dp.lastPitch !== null && dp.trackId) {
      audioEngine.noteOff(dp.lastPitch, dp.trackId, 0, dp.trackRelease);
      dp.lastPitch = null;
    }
  }, [audioEngine]);

  useEffect(() => {
    const handleDragMove = (e: MouseEvent) => {
      if (!draggingNote || !selectedTrack || !onUpdateTrack) return;
      const deltaX = e.clientX - draggingNote.startX;
      const deltaY = e.clientY - draggingNote.startY;

      if (scrollRef.current && e.clientX > window.innerWidth - 80) {
        scrollRef.current.scrollLeft += 16;
      }

      const deltaBeats = deltaX / (stepPixelWidth * 4);
      const snapStep = effectiveGrid.snapStepBeats;
      const newStartBeat = computePianoRollMovedStartBeat({
        initialStartBeat: draggingNote.initialStartBeat,
        deltaBeats,
        snapEnabled: isGridSnapEnabled,
        snapStepBeats: snapStep,
      });

      // Auto-extend infinite timeline if note is moved near right edge
      if (newStartBeat + 4 >= totalBeats - 4) {
        setExtraBars((prev) => prev + 8);
      }

      // Vertical pitch or drum lane shift
      let newPitch = draggingNote.initialPitch;
      const rowHeight = isDrumTrack && activeTab === 'drumlanes' ? drumRowHeight : pianoRowHeight;
      const pitchDelta = -Math.round(deltaY / rowHeight);

      if (isDrumTrack && activeTab === 'drumlanes') {
        const currentIdx = drumLanes.findIndex((dl) => dl.pitch === draggingNote.initialPitch);
        if (currentIdx !== -1) {
          const targetIdx = Math.max(0, Math.min(drumLanes.length - 1, currentIdx - pitchDelta));
          newPitch = drumLanes[targetIdx].pitch;
        }
      } else if (isFoldEnabled && displayedPitches.length > 0) {
        const curIdx = displayedPitches.findIndex((p) => p.pitch === Math.round(draggingNote.initialPitch));
        if (curIdx !== -1) {
          const targetIdx = Math.max(0, Math.min(displayedPitches.length - 1, curIdx - pitchDelta));
          newPitch = displayedPitches[targetIdx].pitch;
        }
      } else {
        const rawTarget = Math.max(24, Math.min(96, draggingNote.initialPitch + pitchDelta));
        newPitch = constrainPitchForPianoRoll({
          rawPitch: rawTarget,
          scaleLockEnabled: isScaleLockEnabled,
          rootSemitone: sketchRootSemitone,
          scaleId: sketchScaleId,
        });
      }

      // Rate-limited preview noteOn/noteOff whenever pitch row changes during vertical drag
      const curNoteObj = selectedTrack.notes.find((n) => n.id === draggingNote.noteId);
      const prevTrackedPitch = dragPreviewRef.current.lastPitch ?? (curNoteObj?.pitch ?? draggingNote.initialPitch);
      if (newPitch !== prevTrackedPitch) {
        const nowMs = performance.now();
        if (nowMs - dragPreviewRef.current.lastPreviewAt >= 75) {
          stopDragPreviewNote();
          dragPreviewRef.current.lastPreviewAt = nowMs;
          dragPreviewRef.current.lastPitch = newPitch;
          dragPreviewRef.current.trackId = selectedTrack.id;
          dragPreviewRef.current.trackRelease = selectedTrack.release;
          const vel = clampVelocity(curNoteObj?.velocity ?? defaultDrawVelocity);
          void audioEngine.initContext().then(() => {
            if (isDrumTrack && activeTab === 'drumlanes') {
              const dl = drumLanes.find((d) => d.pitch === newPitch);
              if (dl) audioEngine.triggerDrumPad(dl.pad, selectedTrack.id, 0, vel);
            } else {
              audioEngine.noteOn(newPitch, vel, selectedTrack);
              setLastNoteActivity({ pitch: newPitch, velocity: vel, timestamp: Date.now() });
              dragPreviewRef.current.offTimer = window.setTimeout(() => {
                stopDragPreviewNote();
              }, 180);
            }
          });
        }
      }

      if (draggingNote.batchSnapshots && draggingNote.batchSnapshots.length > 1) {
        const appliedDeltaBeats = newStartBeat - draggingNote.initialStartBeat;
        const moved = moveSelectedNotesBatch({
          notes: selectedTrack.notes,
          initialNotes: draggingNote.batchSnapshots,
          deltaBeats: appliedDeltaBeats,
          pitchDeltaRows: pitchDelta,
          isDrumLanes: Boolean(isDrumTrack && activeTab === 'drumlanes'),
          drumLanePitches: drumLanes.map((dl) => dl.pitch),
          isFoldEnabled,
          displayedPitches: displayedPitches.map((p) => p.pitch),
          isScaleLockEnabled,
          rootSemitone: sketchRootSemitone,
          scaleId: sketchScaleId,
        });
        onUpdateTrack(selectedTrack.id, { notes: moved });
      } else {
        onUpdateTrack(selectedTrack.id, {
          notes: selectedTrack.notes.map((n) =>
            n.id === draggingNote.noteId
              ? { ...n, startBeat: newStartBeat, pitch: newPitch }
              : n
          ),
        });
      }
    };

    const handleDragUp = () => {
      stopDragPreviewNote();
      if (draggingNote && selectedTrack && onUpdateTrack) {
        const merged = mergeOverlappingSamePitchNotes(selectedTrack.notes, draggingNote.noteId);
        if (merged.length !== selectedTrack.notes.length) {
          onUpdateTrack(selectedTrack.id, { notes: merged });
        }
      }
      if (draggingNote) setDraggingNote(null);
    };

    if (draggingNote) {
      dragPreviewRef.current.lastPitch = draggingNote.initialPitch;
      dragPreviewRef.current.trackId = selectedTrack?.id ?? null;
      dragPreviewRef.current.trackRelease = selectedTrack?.release ?? 0.2;
      window.addEventListener('mousemove', handleDragMove);
      window.addEventListener('mouseup', handleDragUp);
    }
    return () => {
      stopDragPreviewNote();
      window.removeEventListener('mousemove', handleDragMove);
      window.removeEventListener('mouseup', handleDragUp);
    };
  }, [
    draggingNote,
    selectedTrack,
    onUpdateTrack,
    isDrumTrack,
    activeTab,
    drumLanes,
    displayedPitches,
    isFoldEnabled,
    isScaleLockEnabled,
    sketchRootSemitone,
    sketchScaleId,
    stepPixelWidth,
    drumRowHeight,
    pianoRowHeight,
    isGridSnapEnabled,
    effectiveGrid.snapStepBeats,
    totalBeats,
    defaultDrawVelocity,
    audioEngine,
    stopDragPreviewNote,
  ]);

  // Clip Envelopes Drawer Vertical Resize Handler
  useEffect(() => {
    if (!isResizingVelocityLane) return;
    const onMove = (e: MouseEvent) => {
      const deltaY = velResizeStartY - e.clientY;
      setVelocityLaneHeight(Math.max(76, Math.min(240, Math.round(velStartHeight + deltaY))));
    };
    const onUp = () => setIsResizingVelocityLane(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [isResizingVelocityLane, velResizeStartY, velStartHeight]);

  // Live Freehand Sketch Stroke Ref & Real-Time Application Helper (paint + Shift straight ramps + right-click swipe erase)
  const activeSketchStrokeRef = useRef<{
    action: 'paint' | 'erase';
    strokeId: string;
    mode: 'chromatic' | 'drum';
    trackId: string;
    preStrokeNotes: MidiNote[];
    anchorBeat: number;
    anchorRowVal: number;
    anchorX: number;
    anchorY: number;
    lastBeat: number;
    lastRowVal: number;
    lastX: number;
    lastY: number;
    freehandMap: Map<number, FreehandStepSample>;
    seqOrder: number;
    trailPoints: Array<{ x: number; y: number }>;
    erasedIds: Set<string>;
    lastShiftHeld: boolean;
    lastAuditionedPitch: number | null;
    lastAuditionAt: number;
  } | null>(null);

  const sketchConfigRef = useRef({
    pitchMode: sketchPitchMode,
    rootSemitone: sketchRootSemitone,
    scaleId: sketchScaleId,
    articulation: sketchArticulation,
    stepBeats: noteDuration,
    gridSnapEnabled: isGridSnapEnabled,
    baseVelocity: defaultDrawVelocity,
    stepPixelWidth,
    pianoRowHeight,
    drumRowHeight,
    totalBeats,
    drumLanePitches: drumLanes.map((dl) => dl.pitch),
    foldEnabled: isFoldEnabled,
    displayedPitches: displayedPitches.map((p) => p.pitch),
  });
  sketchConfigRef.current = {
    pitchMode: sketchPitchMode,
    rootSemitone: sketchRootSemitone,
    scaleId: sketchScaleId,
    articulation: sketchArticulation,
    stepBeats: noteDuration,
    gridSnapEnabled: isGridSnapEnabled,
    baseVelocity: defaultDrawVelocity,
    stepPixelWidth,
    pianoRowHeight,
    drumRowHeight,
    totalBeats,
    drumLanePitches: drumLanes.map((dl) => dl.pitch),
    foldEnabled: isFoldEnabled,
    displayedPitches: displayedPitches.map((p) => p.pitch),
  };

  const latestStrokeTrackRef = useRef<Track | undefined>(selectedTrack);
  latestStrokeTrackRef.current = selectedTrack;

  const cancelActiveSketchStroke = useCallback(() => {
    const stroke = activeSketchStrokeRef.current;
    if (!stroke) return;
    activeSketchStrokeRef.current = null;
    setActiveSketchPreview(null);
    if (onUpdateTrack) {
      onUpdateTrack(stroke.trackId, { notes: stroke.preStrokeNotes });
    }
  }, [onUpdateTrack]);

  const applyActivePaintStrokeUpdate = useCallback(
    (isShiftRamp: boolean, auditionDelta: boolean) => {
      const stroke = activeSketchStrokeRef.current;
      const trk = latestStrokeTrackRef.current;
      if (!stroke || stroke.action !== 'paint' || !trk || trk.id !== stroke.trackId || !onUpdateTrack) return;

      const cfg = sketchConfigRef.current;
      const isDrum = stroke.mode === 'drum';
      const drumCount = cfg.drumLanePitches.length;
      const effectiveSketchDur = cfg.gridSnapEnabled
        ? resolvePianoRollEffectiveGrid({
            stepPixelWidth: cfg.stepPixelWidth,
            noteDuration: cfg.stepBeats,
            adaptive: isAdaptiveGrid,
            triplet: isTripletGrid,
          }).snapStepBeats
        : cfg.stepBeats;
      const stepSizeBeats = resolveSketchStepBeats(effectiveSketchDur, cfg.gridSnapEnabled);

      const sampleMap = isShiftRamp
        ? buildShiftRampSamples({
            anchorBeat: stroke.anchorBeat,
            anchorPitch: stroke.anchorRowVal,
            curBeat: stroke.lastBeat,
            curPitch: stroke.lastRowVal,
            stepSizeBeats,
            baseVelocity: cfg.baseVelocity,
          })
        : stroke.freehandMap;

      const generated = compileFreehandSketchNotes({
        samples: sampleMap,
        stepSizeBeats,
        pitchMode: isDrum ? 'chromatic' : cfg.pitchMode,
        rootSemitone: cfg.rootSemitone,
        scaleId: cfg.scaleId,
        articulation: cfg.articulation,
        strokeId: stroke.strokeId,
        minPitch: isDrum ? 0 : 24,
        maxPitch: isDrum ? Math.max(0, drumCount - 1) : 96,
      });

      const resolvedNotes: MidiNote[] =
        isDrum && drumCount > 0
          ? generated.map((gn) => {
              const idx = Math.max(0, Math.min(drumCount - 1, Math.round(gn.pitch)));
              const realPitch = cfg.drumLanePitches[idx] ?? 36;
              return { ...gn, pitch: realPitch };
            })
          : generated;

      const strokePrefix = `${stroke.strokeId}_`;
      const merged = mergeOverlappingSamePitchNotes(
        mergeSketchStrokeNotes(stroke.preStrokeNotes, resolvedNotes, strokePrefix)
      );

      if (Math.max(stroke.anchorBeat, stroke.lastBeat) + 4 >= cfg.totalBeats - 4) {
        setExtraBars((prev) => prev + 8);
      }

      onUpdateTrack(stroke.trackId, { notes: merged });

      const latestSample = isDrum
        ? cfg.drumLanePitches[Math.max(0, Math.min(drumCount - 1, Math.round(stroke.lastRowVal)))] ?? 36
        : snapPitchToMusicalScale({
            rawPitch: stroke.lastRowVal,
            pitchMode: cfg.pitchMode,
            rootSemitone: cfg.rootSemitone,
            scaleId: cfg.scaleId,
          });

      if (resolvedNotes.length > 0) {
        setSelectedNoteId(resolvedNotes[resolvedNotes.length - 1].id);
      }

      if (auditionDelta && !isPlaying) {
        const nowMs = performance.now();
        const prevAud = stroke.lastAuditionedPitch;
        if (
          (prevAud === null || Math.abs(latestSample - prevAud) >= 0.35) &&
          nowMs - stroke.lastAuditionAt > 48
        ) {
          stroke.lastAuditionedPitch = latestSample;
          stroke.lastAuditionAt = nowMs;
          void audioEngine.initContext().then(() => {
            if (isDrum) {
              const dl = drumLanes.find((d) => d.pitch === latestSample);
              if (dl) {
                audioEngine.triggerDrumPad(dl.pad, stroke.trackId, 0, cfg.baseVelocity);
              }
            } else {
              audioEngine.noteOn(latestSample, cfg.baseVelocity, trk);
              setLastNoteActivity({
                pitch: latestSample,
                velocity: cfg.baseVelocity,
                timestamp: Date.now(),
              });
              window.setTimeout(() => {
                audioEngine.noteOff(latestSample, trk.id, 0, trk.release);
              }, 140);
            }
          });
        }
      }

      setActiveSketchPreview({
        action: 'paint',
        mode: stroke.mode,
        trailPoints: [...stroke.trailPoints],
        anchorX: stroke.anchorX,
        anchorY: stroke.anchorY,
        curX: stroke.lastX,
        curY: stroke.lastY,
        isShiftRamp,
        currentPitch: latestSample,
        generatedCount: resolvedNotes.length,
        erasedCount: 0,
      });
    },
    [audioEngine, drumLanes, isPlaying, onUpdateTrack]
  );

  // Window MouseMove / MouseUp / Shift handlers while painting or swipe-erasing in Freehand Sketch Mode
  useEffect(() => {
    const computePointFromPointer = (clientX: number, clientY: number, mode: 'chromatic' | 'drum') => {
      const container = rowsContainerRef.current;
      if (!container) return null;
      const rect = container.getBoundingClientRect();
      const cfg = sketchConfigRef.current;
      const xInGrid = Math.max(0, clientX - rect.left - 64);
      const beat = Math.max(0, xInGrid / Math.max(1, cfg.stepPixelWidth * 4));
      const yInRows = Math.max(0, Math.min(rect.height, clientY - rect.top));

      if (mode === 'drum') {
        const count = Math.max(1, cfg.drumLanePitches.length);
        const rowVal = Math.max(0, Math.min(count - 1, yInRows / cfg.drumRowHeight - 0.5));
        return { beat, rowVal, x: xInGrid, y: yInRows };
      }

      if (cfg.foldEnabled && cfg.displayedPitches.length > 0) {
        const idx = Math.max(
          0,
          Math.min(cfg.displayedPitches.length - 1, Math.floor(yInRows / cfg.pianoRowHeight))
        );
        const rowVal = cfg.displayedPitches[idx];
        return { beat, rowVal, x: xInGrid, y: yInRows };
      }

      const rowVal = Math.max(24, Math.min(96, 96.5 - yInRows / cfg.pianoRowHeight));
      return { beat, rowVal, x: xInGrid, y: yInRows };
    };

    const onWindowMouseMove = (e: MouseEvent) => {
      const stroke = activeSketchStrokeRef.current;
      if (!stroke) return;

      const scroller = scrollRef.current;
      if (scroller && e.clientX > window.innerWidth - 72) {
        scroller.scrollLeft += 18;
      } else if (scroller && e.clientX < scroller.getBoundingClientRect().left + 84) {
        scroller.scrollLeft = Math.max(0, scroller.scrollLeft - 14);
      }

      const pt = computePointFromPointer(e.clientX, e.clientY, stroke.mode);
      if (!pt) return;

      const cfg = sketchConfigRef.current;
      const stepSizeBeats = resolveSketchStepBeats(cfg.stepBeats, cfg.gridSnapEnabled);

      if (stroke.action === 'erase') {
        const prevBeat = stroke.lastBeat;
        const prevRowVal = stroke.lastRowVal;
        stroke.lastBeat = pt.beat;
        stroke.lastRowVal = pt.rowVal;
        stroke.lastX = pt.x;
        stroke.lastY = pt.y;
        const lastTrail = stroke.trailPoints[stroke.trailPoints.length - 1];
        if (!lastTrail || Math.hypot(pt.x - lastTrail.x, pt.y - lastTrail.y) >= 3) {
          stroke.trailPoints.push({ x: pt.x, y: pt.y });
        }

        const drumLaneIndexByPitch = new Map<number, number>();
        if (stroke.mode === 'drum') {
          cfg.drumLanePitches.forEach((p, idx) => drumLaneIndexByPitch.set(p, idx));
        }

        const hits = findNotesHitByEraseSegment({
          notes: stroke.preStrokeNotes.filter((n) => !stroke.erasedIds.has(n.id)),
          prevBeat,
          prevRowValue: prevRowVal,
          curBeat: pt.beat,
          curRowValue: pt.rowVal,
          getNoteRowValue:
            stroke.mode === 'drum'
              ? (n) => drumLaneIndexByPitch.get(n.pitch) ?? -99
              : (n) => n.pitch,
          rowTolerance: stroke.mode === 'drum' ? 0.55 : 0.65,
        });

        if (hits.length > 0 && onUpdateTrack) {
          hits.forEach((id) => stroke.erasedIds.add(id));
          onUpdateTrack(stroke.trackId, {
            notes: stroke.preStrokeNotes.filter((n) => !stroke.erasedIds.has(n.id)),
          });
        }

        setActiveSketchPreview({
          action: 'erase',
          mode: stroke.mode,
          trailPoints: [...stroke.trailPoints],
          anchorX: stroke.anchorX,
          anchorY: stroke.anchorY,
          curX: pt.x,
          curY: pt.y,
          isShiftRamp: false,
          currentPitch: pt.rowVal,
          generatedCount: 0,
          erasedCount: stroke.erasedIds.size,
        });
        return;
      }

      // Paint mode
      const res = sampleFreehandPathSegment({
        prevBeat: stroke.lastBeat,
        prevPitch: stroke.lastRowVal,
        curBeat: pt.beat,
        curPitch: pt.rowVal,
        stepSizeBeats,
        baseVelocity: cfg.baseVelocity,
        startingSeqOrder: stroke.seqOrder,
        targetMap: stroke.freehandMap,
      });
      stroke.freehandMap = res.samples;
      stroke.seqOrder = res.nextSeqOrder;
      stroke.lastBeat = pt.beat;
      stroke.lastRowVal = pt.rowVal;
      stroke.lastX = pt.x;
      stroke.lastY = pt.y;
      stroke.lastShiftHeld = e.shiftKey;

      const lastTrail = stroke.trailPoints[stroke.trailPoints.length - 1];
      if (!lastTrail || Math.hypot(pt.x - lastTrail.x, pt.y - lastTrail.y) >= 3) {
        stroke.trailPoints.push({ x: pt.x, y: pt.y });
      }

      applyActivePaintStrokeUpdate(e.shiftKey, true);
    };

    const onWindowMouseUp = () => {
      const stroke = activeSketchStrokeRef.current;
      if (!stroke) return;
      activeSketchStrokeRef.current = null;
      setActiveSketchPreview(null);
      const shouldRecordUndo =
        stroke.action === 'paint' || (stroke.action === 'erase' && stroke.erasedIds.size > 0);
      if (shouldRecordUndo && onRecordNotesUndoSnapshot) {
        onRecordNotesUndoSnapshot(stroke.trackId, stroke.preStrokeNotes);
      }
      window.setTimeout(() => {
        suppressNextClickRef.current = false;
        suppressNextContextMenuRef.current = false;
      }, 40);
    };

    const onShiftToggleDuringPaint = (e: KeyboardEvent) => {
      if (e.key !== 'Shift') return;
      const stroke = activeSketchStrokeRef.current;
      if (!stroke || stroke.action !== 'paint') return;
      if (stroke.lastShiftHeld !== e.shiftKey) {
        stroke.lastShiftHeld = e.shiftKey;
        applyActivePaintStrokeUpdate(e.shiftKey, false);
      }
    };

    window.addEventListener('mousemove', onWindowMouseMove);
    window.addEventListener('mouseup', onWindowMouseUp);
    window.addEventListener('keydown', onShiftToggleDuringPaint);
    window.addEventListener('keyup', onShiftToggleDuringPaint);
    return () => {
      window.removeEventListener('mousemove', onWindowMouseMove);
      window.removeEventListener('mouseup', onWindowMouseUp);
      window.removeEventListener('keydown', onShiftToggleDuringPaint);
      window.removeEventListener('keyup', onShiftToggleDuringPaint);
    };
  }, [applyActivePaintStrokeUpdate, onRecordNotesUndoSnapshot, onUpdateTrack]);

  const startFreehandSketchStroke = (e: React.MouseEvent, mode: 'chromatic' | 'drum') => {
    if (!isSketchMode || e.altKey || !selectedTrack || !onUpdateTrack) return;
    if (e.button !== 0 && e.button !== 2) return;
    const container = rowsContainerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const xInGrid = e.clientX - rect.left - 64;
    if (xInGrid < 0) return;

    e.preventDefault();
    e.stopPropagation();

    const isErase = e.button === 2;
    suppressNextClickRef.current = true;
    if (isErase) suppressNextContextMenuRef.current = true;

    const cfg = sketchConfigRef.current;
    const beat = Math.max(0, xInGrid / Math.max(1, cfg.stepPixelWidth * 4));
    const yInRows = Math.max(0, Math.min(rect.height, e.clientY - rect.top));

    let rowVal = 60;
    if (mode === 'drum') {
      const count = Math.max(1, cfg.drumLanePitches.length);
      rowVal = Math.max(0, Math.min(count - 1, yInRows / cfg.drumRowHeight - 0.5));
    } else if (cfg.foldEnabled && cfg.displayedPitches.length > 0) {
      const idx = Math.max(
        0,
        Math.min(cfg.displayedPitches.length - 1, Math.floor(yInRows / cfg.pianoRowHeight))
      );
      rowVal = cfg.displayedPitches[idx];
    } else {
      rowVal = Math.max(24, Math.min(96, 96.5 - yInRows / cfg.pianoRowHeight));
    }

    if (isErase) {
      const drumLaneIndexByPitch = new Map<number, number>();
      if (mode === 'drum') {
        cfg.drumLanePitches.forEach((p, idx) => drumLaneIndexByPitch.set(p, idx));
      }
      const initialHits = findNotesHitByEraseSegment({
        notes: selectedTrack.notes,
        prevBeat: beat,
        prevRowValue: rowVal,
        curBeat: beat,
        curRowValue: rowVal,
        getNoteRowValue:
          mode === 'drum' ? (n) => drumLaneIndexByPitch.get(n.pitch) ?? -99 : (n) => n.pitch,
        rowTolerance: mode === 'drum' ? 0.55 : 0.65,
      });
      const erasedIds = new Set<string>(initialHits);
      if (erasedIds.size > 0) {
        onUpdateTrack(selectedTrack.id, {
          notes: selectedTrack.notes.filter((n) => !erasedIds.has(n.id)),
        });
      }

      activeSketchStrokeRef.current = {
        action: 'erase',
        strokeId: `er_${Date.now()}`,
        mode,
        trackId: selectedTrack.id,
        preStrokeNotes: [...selectedTrack.notes],
        anchorBeat: beat,
        anchorRowVal: rowVal,
        anchorX: xInGrid,
        anchorY: yInRows,
        lastBeat: beat,
        lastRowVal: rowVal,
        lastX: xInGrid,
        lastY: yInRows,
        freehandMap: new Map(),
        seqOrder: 0,
        trailPoints: [{ x: xInGrid, y: yInRows }],
        erasedIds,
        lastShiftHeld: false,
        lastAuditionedPitch: null,
        lastAuditionAt: 0,
      };
      setActiveSketchPreview({
        action: 'erase',
        mode,
        trailPoints: [{ x: xInGrid, y: yInRows }],
        anchorX: xInGrid,
        anchorY: yInRows,
        curX: xInGrid,
        curY: yInRows,
        isShiftRamp: false,
        currentPitch: rowVal,
        generatedCount: 0,
        erasedCount: erasedIds.size,
      });
      return;
    }

    const effectiveSketchDur = cfg.gridSnapEnabled
      ? resolvePianoRollEffectiveGrid({
          stepPixelWidth: cfg.stepPixelWidth,
          noteDuration: cfg.stepBeats,
          adaptive: isAdaptiveGrid,
          triplet: isTripletGrid,
        }).snapStepBeats
      : cfg.stepBeats;
    const stepSizeBeats = resolveSketchStepBeats(effectiveSketchDur, cfg.gridSnapEnabled);
    const initialSample = sampleFreehandPathSegment({
      prevBeat: beat,
      prevPitch: rowVal,
      curBeat: beat,
      curPitch: rowVal,
      stepSizeBeats,
      baseVelocity: cfg.baseVelocity,
      startingSeqOrder: 0,
    });

    activeSketchStrokeRef.current = {
      action: 'paint',
      strokeId: `sk_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      mode,
      trackId: selectedTrack.id,
      preStrokeNotes: [...selectedTrack.notes],
      anchorBeat: beat,
      anchorRowVal: rowVal,
      anchorX: xInGrid,
      anchorY: yInRows,
      lastBeat: beat,
      lastRowVal: rowVal,
      lastX: xInGrid,
      lastY: yInRows,
      freehandMap: initialSample.samples,
      seqOrder: initialSample.nextSeqOrder,
      trailPoints: [{ x: xInGrid, y: yInRows }],
      erasedIds: new Set(),
      lastShiftHeld: e.shiftKey,
      lastAuditionedPitch: null,
      lastAuditionAt: 0,
    };
    applyActivePaintStrokeUpdate(e.shiftKey, true);
  };

  // Smooth Free Marquee Highlight (Left-Drag on empty grid) & Smooth Right-Drag Swipe Erase in Normal Mode
  const handleNormalModeRowsMouseDown = (e: React.MouseEvent, mode: 'chromatic' | 'drum') => {
    if (isSketchMode || e.altKey || !selectedTrack || !onUpdateTrack) return;
    if (e.button !== 0 && e.button !== 2) return;
    const container = rowsContainerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const x1 = e.clientX - rect.left - 64;
    if (x1 < 0) return;
    const y1 = Math.max(0, Math.min(rect.height, e.clientY - rect.top));

    // RIGHT-BUTTON DRAG: Swipe-erase once moved >= 5px; if clicked (< 5px) let note's onContextMenu delete cleanly
    if (e.button === 2) {
      const startClientX = e.clientX;
      const startClientY = e.clientY;
      let eraseEngaged = false;
      const cfg = sketchConfigRef.current;
      const startBeat = Math.max(0, x1 / Math.max(1, cfg.stepPixelWidth * 4));
      let startRowVal = 60;
      if (mode === 'drum') {
        const count = Math.max(1, cfg.drumLanePitches.length);
        startRowVal = Math.max(0, Math.min(count - 1, y1 / cfg.drumRowHeight - 0.5));
      } else if (cfg.foldEnabled && cfg.displayedPitches.length > 0) {
        const idx = Math.max(0, Math.min(cfg.displayedPitches.length - 1, Math.floor(y1 / cfg.pianoRowHeight)));
        startRowVal = cfg.displayedPitches[idx];
      } else {
        startRowVal = Math.max(24, Math.min(96, 96.5 - y1 / cfg.pianoRowHeight));
      }

      const onRightMove = (ev: MouseEvent) => {
        if (!eraseEngaged && Math.hypot(ev.clientX - startClientX, ev.clientY - startClientY) >= 5) {
          eraseEngaged = true;
          suppressNextContextMenuRef.current = true;
          const trk = latestStrokeTrackRef.current;
          if (!trk) return;
          activeSketchStrokeRef.current = {
            action: 'erase',
            strokeId: `ner_${Date.now()}`,
            mode,
            trackId: trk.id,
            preStrokeNotes: [...trk.notes],
            anchorBeat: startBeat,
            anchorRowVal: startRowVal,
            anchorX: x1,
            anchorY: y1,
            lastBeat: startBeat,
            lastRowVal: startRowVal,
            lastX: x1,
            lastY: y1,
            freehandMap: new Map(),
            seqOrder: 0,
            trailPoints: [{ x: x1, y: y1 }],
            erasedIds: new Set<string>(),
            lastShiftHeld: false,
            lastAuditionedPitch: null,
            lastAuditionAt: 0,
          };
          setActiveSketchPreview({
            action: 'erase',
            mode,
            trailPoints: [{ x: x1, y: y1 }],
            anchorX: x1,
            anchorY: y1,
            curX: x1,
            curY: y1,
            isShiftRamp: false,
            currentPitch: startRowVal,
            generatedCount: 0,
            erasedCount: 0,
          });
        }
      };

      const onRightUp = () => {
        window.removeEventListener('mousemove', onRightMove);
        window.removeEventListener('mouseup', onRightUp);
        if (eraseEngaged) {
          window.setTimeout(() => {
            suppressNextContextMenuRef.current = false;
          }, 50);
        }
      };

      window.addEventListener('mousemove', onRightMove);
      window.addEventListener('mouseup', onRightUp);
      return;
    }

    // LEFT-BUTTON DRAG: Smooth Free Marquee Highlight once moved >= 5px
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const initialIds = Array.from(selectedNoteIds);
    const shiftHeld = e.shiftKey;
    let engaged = false;
    let marqueeRaf: number | null = null;
    let latestClientX = startClientX;
    let latestClientY = startClientY;

    const flushMarquee = () => {
      marqueeRaf = null;
      const curContainer = rowsContainerRef.current;
      const curTrack = latestStrokeTrackRef.current;
      const cfg = sketchConfigRef.current;
      if (!curContainer || !curTrack) return;

      const scroller = scrollRef.current;
      if (scroller) {
        const sRect = scroller.getBoundingClientRect();
        if (latestClientX > sRect.right - 28) scroller.scrollLeft += 14;
        else if (latestClientX < sRect.left + 76) scroller.scrollLeft = Math.max(0, scroller.scrollLeft - 14);
        if (latestClientY > sRect.bottom - 20) scroller.scrollTop += 10;
        else if (latestClientY < sRect.top + 28) scroller.scrollTop = Math.max(0, scroller.scrollTop - 10);
      }

      const cRect = curContainer.getBoundingClientRect();
      const x2 = Math.max(0, latestClientX - cRect.left - 64);
      const y2 = Math.max(0, Math.min(cRect.height, latestClientY - cRect.top));

      setMarqueeBox({ mode, x1, y1, x2, y2 });
      const rowH = mode === 'drum' ? cfg.drumRowHeight : cfg.pianoRowHeight;
      const rowPitches = mode === 'drum' ? cfg.drumLanePitches : cfg.displayedPitches;
      const nextSelected = computeMarqueeSelectedNoteIds({
        notes: curTrack.notes,
        bounds: { x1, y1, x2, y2 },
        stepPixelWidth: cfg.stepPixelWidth,
        rowHeight: rowH,
        rowPitches,
        shiftKey: shiftHeld,
        initialSelectedIds: initialIds,
      });
      selectNoteSet(nextSelected);
    };

    const onLeftMove = (ev: MouseEvent) => {
      latestClientX = ev.clientX;
      latestClientY = ev.clientY;
      if (!engaged && Math.hypot(latestClientX - startClientX, latestClientY - startClientY) >= 5) {
        engaged = true;
        suppressNextClickRef.current = true;
      }
      if (engaged && marqueeRaf === null) {
        marqueeRaf = requestAnimationFrame(flushMarquee);
      }
    };

    const onLeftUp = () => {
      if (marqueeRaf !== null) {
        cancelAnimationFrame(marqueeRaf);
        marqueeRaf = null;
      }
      if (engaged) {
        flushMarquee();
        setMarqueeBox(null);
        window.setTimeout(() => {
          suppressNextClickRef.current = false;
        }, 40);
      }
      window.removeEventListener('mousemove', onLeftMove);
      window.removeEventListener('mouseup', onLeftUp);
    };

    window.addEventListener('mousemove', onLeftMove);
    window.addEventListener('mouseup', onLeftUp);
  };

  // Left Piano Key Press/Release Preview with ~190ms minimum gate on brief taps & clean noteOff
  const keyPreviewRef = useRef<{
    pitch: number | null;
    trackId: string | null;
    trackRelease: number;
    startedAt: number;
    releaseTimer: number | null;
  }>({ pitch: null, trackId: null, trackRelease: 0.2, startedAt: 0, releaseTimer: null });

  const stopActiveKeyPreview = useCallback(() => {
    const kp = keyPreviewRef.current;
    if (kp.releaseTimer !== null) {
      window.clearTimeout(kp.releaseTimer);
      kp.releaseTimer = null;
    }
    if (kp.pitch !== null && kp.trackId) {
      audioEngine.noteOff(kp.pitch, kp.trackId, 0, kp.trackRelease);
      kp.pitch = null;
    }
  }, [audioEngine]);

  const hasFloatingWindows = effectiveFloatingTabs.some((t) => t !== 'spectrum');
  if (
    !selectedTrack &&
    !((isSpectrumOpen && spectrumPlacement === 'dock') || activeTab === 'spectrum' || activeTab === 'equalizer') &&
    trackControlsPlacement !== 'bottom' &&
    !hasFloatingWindows
  ) {
    return null;
  }

  const updateNoteVelocity = (noteId: string, nextVel: number) => {
    if (!selectedTrack) return;
    const clamped = clampVelocity(nextVel);
    setDefaultDrawVelocity(clamped);
    if (onUpdateTrack) {
      onUpdateTrack(selectedTrack.id, {
        notes: selectedTrack.notes.map((n) => (n.id === noteId ? { ...n, velocity: clamped } : n)),
      });
    }
  };

  // Single click on empty cell creates note and plays it (Alt+Click on a ghost note switches to that track)
  const handleCellClick = async (
    pitch: number,
    beat: number,
    specificPad?: DrumPad,
    altKey: boolean = false
  ) => {
    if (!selectedTrack) return;
    if (altKey && onSelectTrack && showGhostNotes) {
      const ghostHit = ghostNotes.find(
        (g) =>
          g.note.pitch === pitch &&
          beat >= g.note.startBeat - 0.12 &&
          beat < g.note.startBeat + g.note.durationBeats + 0.12
      );
      if (ghostHit) {
        onSelectTrack(ghostHit.trackId);
        return;
      }
    }

    await audioEngine.initContext();

    const targetPitch =
      specificPad
        ? pitch
        : constrainPitchForPianoRoll({
            rawPitch: pitch,
            scaleLockEnabled: isScaleLockEnabled,
            rootSemitone: sketchRootSemitone,
            scaleId: sketchScaleId,
          });

    // Check if clicking inside an existing note range
    const existing = selectedTrack.notes.find(
      (n) =>
        n.pitch === targetPitch &&
        ((beat >= n.startBeat && beat < n.startBeat + n.durationBeats) ||
          (isGridSnapEnabled && Math.abs(n.startBeat - beat) < 0.08))
    );

    const auditionVel = existing ? clampVelocity(existing.velocity) : defaultDrawVelocity;

    if (specificPad) {
      audioEngine.triggerDrumPad(specificPad, selectedTrack.id, 0, auditionVel);
    } else {
      audioEngine.noteOn(targetPitch, auditionVel, selectedTrack);
      setTimeout(() => {
        audioEngine.noteOff(targetPitch, selectedTrack.id, 0, selectedTrack.release);
      }, 180);
    }

    setLastNoteActivity({ pitch: targetPitch, velocity: auditionVel, timestamp: Date.now() });

    if (existing) {
      selectSingleNote(existing.id);
    } else if (!specificPad && armedChordVoicing && onUpdateTrack) {
      const dur = noteDuration;
      const stamped = buildChordStampNotes({
        rootPitch: targetPitch,
        startBeat: beat,
        durationBeats: dur,
        quality: armedChordVoicing,
        inversion: chordInversion,
        scaleLockEnabled: chordScaleLock,
        rootSemitone: sketchRootSemitone,
        scaleId: sketchScaleId,
        velocity: defaultDrawVelocity,
        addBassOctave: chordBassOctave,
      });
      onRecordNotesUndoSnapshot?.(selectedTrack.id, selectedTrack.notes);
      const nextNotes = mergeOverlappingSamePitchNotes([...selectedTrack.notes, ...stamped]);
      onUpdateTrack(selectedTrack.id, { notes: nextNotes });
      selectNoteSet(new Set(stamped.map((n) => n.id)), stamped[0]?.id ?? null);
      stamped.forEach((cn) => {
        if (cn.pitch !== targetPitch) {
          audioEngine.noteOn(cn.pitch, Math.max(40, defaultDrawVelocity - 10), selectedTrack);
          setTimeout(() => {
            audioEngine.noteOff(cn.pitch, selectedTrack.id, 0, selectedTrack.release);
          }, 220);
        }
      });
    } else {
      const dur = isDrumTrack && activeTab === 'drumlanes' ? 0.25 : noteDuration;
      const newNote: MidiNote = {
        id: `note_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
        pitch: targetPitch,
        startBeat: beat,
        durationBeats: dur,
        velocity: defaultDrawVelocity,
        ...(pianoToolMode === 'slide' && !specificPad ? { isSlide: true } : {}),
      };
      onAddNote(newNote);
      selectSingleNote(newNote.id);
    }
  };

  const handleKeyPressDown = async (pitch: number) => {
    if (!selectedTrack) return;
    stopActiveKeyPreview();
    await audioEngine.initContext();
    setLastNoteActivity({ pitch, velocity: 105, timestamp: Date.now() });
    audioEngine.noteOn(pitch, 105, selectedTrack);
    keyPreviewRef.current = {
      pitch,
      trackId: selectedTrack.id,
      trackRelease: selectedTrack.release,
      startedAt: performance.now(),
      releaseTimer: null,
    };

    if (isRecording && onLiveRecordNote) {
      onLiveRecordNote(pitch, noteDuration);
    }
  };

  const handleKeyPressUp = (pitch: number) => {
    const kp = keyPreviewRef.current;
    if (kp.pitch !== pitch || !kp.trackId) return;
    const elapsed = performance.now() - kp.startedAt;
    const remainingGate = Math.max(0, 190 - elapsed);
    const tid = kp.trackId;
    const rel = kp.trackRelease;
    if (kp.releaseTimer !== null) window.clearTimeout(kp.releaseTimer);
    if (remainingGate <= 12) {
      audioEngine.noteOff(pitch, tid, 0, rel);
      kp.pitch = null;
      kp.releaseTimer = null;
    } else {
      kp.releaseTimer = window.setTimeout(() => {
        audioEngine.noteOff(pitch, tid, 0, rel);
        if (keyPreviewRef.current.pitch === pitch) {
          keyPreviewRef.current.pitch = null;
          keyPreviewRef.current.releaseTimer = null;
        }
      }, remainingGate);
    }
  };

  const handleAuditionKey = async (pitch: number) => {
    await handleKeyPressDown(pitch);
    handleKeyPressUp(pitch);
  };

  const handleAuditionPad = async (pad: DrumPad) => {
    if (!selectedTrack) return;
    await audioEngine.initContext();
    audioEngine.triggerDrumPad(pad, selectedTrack.id);

    if (isRecording && onLiveRecordNote) {
      onLiveRecordNote(36 + pad.id, 0.25);
    }
  };

  const handleSetNoteDuration = (dur: number, opts?: { keepAdaptive?: boolean }) => {
    if (!opts?.keepAdaptive) {
      setIsAdaptiveGrid(false);
    }
    setNoteDuration(dur);
    const minPx = computeMinStepPxForGridDivision(dur);
    if (minPx > 0 && pianoNavRef.current.stepPixelWidth < minPx) {
      const visW = Math.max(100, (scrollRef.current?.clientWidth ?? 600) - 64);
      applyHorizontalZoom(minPx, visW * 0.5);
    }
    const activeIds =
      selectedNoteIds.size > 0
        ? selectedNoteIds
        : selectedNoteId
        ? new Set([selectedNoteId])
        : new Set<string>();
    if (selectedTrack && activeIds.size > 0 && onUpdateTrack) {
      onUpdateTrack(selectedTrack.id, {
        notes: selectedTrack.notes.map((n) =>
          activeIds.has(n.id) ? { ...n, durationBeats: dur } : n
        ),
      });
    }
  };

  const findParametricEqCardInChain = (chain?: MasterFxChainNode[]): MasterFxCardNode | null => {
    if (!chain) return null;
    for (const node of chain) {
      if (node.kind === 'effect' && node.effectId === 'parametric_eq') return node;
      if (node.kind === 'rack') {
        const child = node.children.find((c) => c.effectId === 'parametric_eq');
        if (child) return child;
      }
    }
    return null;
  };

  const mapParametricEqCardInChain = (
    chain: MasterFxChainNode[] | undefined,
    mapper: (card: MasterFxCardNode) => MasterFxCardNode
  ): MasterFxChainNode[] => {
    const base = chain ? [...chain] : [];
    let updated = false;
    const next = base.map((node) => {
      if (!updated && node.kind === 'effect' && node.effectId === 'parametric_eq') {
        updated = true;
        return mapper(node);
      }
      if (!updated && node.kind === 'rack') {
        const childIdx = node.children.findIndex((c) => c.effectId === 'parametric_eq');
        if (childIdx >= 0) {
          updated = true;
          const nextChildren = [...node.children];
          nextChildren[childIdx] = mapper(nextChildren[childIdx]);
          return { ...node, children: nextChildren };
        }
      }
      return node;
    });
    if (!updated) {
      next.push(mapper(createMasterFxCard('parametric_eq', '< Default >')));
    }
    return next;
  };

  const getDeckTabMeta = (
    tabId: BottomDeckTabId
  ): {
    label: string;
    shortTitle: string;
    testId: string;
    icon: React.ReactNode;
    title: string;
    activeClass?: string;
  } => {
    switch (tabId) {
      case 'simpler':
        return {
          label: isAudioClipTrack ? 'Audio Waveform' : 'Simpler',
          shortTitle: isAudioClipTrack ? 'Waveform' : 'Simpler',
          testId: 'tab-simpler-waveform',
          icon: <Sparkles className="w-3 h-3 shrink-0" />,
          title: 'Waveform, Pitch, BPM, Warp, Trim & Clip Envelopes Editor',
        };
      case 'drumlanes':
        return {
          label: 'Drum Lanes',
          shortTitle: 'Drum Lanes',
          testId: 'tab-drum-lanes',
          icon: <Music className="w-3 h-3 shrink-0" />,
          title: 'Drum Lanes Step Sequencer with named pads',
        };
      case 'piano':
        return {
          label: isDrumTrack ? 'Piano Keys' : 'Piano Roll',
          shortTitle: isDrumTrack ? 'Piano Keys' : 'Piano Roll',
          testId: 'tab-piano-roll-keys',
          icon: <Music className="w-3 h-3 shrink-0" />,
          title: 'Chromatic Piano Roll & Note Editor',
        };
      case 'sequencer':
        return {
          label: 'Sequencer',
          shortTitle: 'Step Sequencer',
          testId: 'tab-sequencer',
          icon: <Cpu className="w-3 h-3 shrink-0" />,
          title: 'Polymetric Channel Rack & Step Sequencer',
        };
      case 'pitcheditor':
        return {
          label: 'Pitch / Vocal',
          shortTitle: 'Pitch & Vocal Editor',
          testId: 'tab-pitch-vocal-editor',
          icon: <Wand2 className="w-3 h-3 shrink-0" />,
          title: 'Built-In Pitch, Vocal & Audio-Note Blob Editor',
        };
      case 'letsplay':
        return {
          label: "Let's Play",
          shortTitle: "Let's Play Stage",
          testId: 'tab-lets-play',
          icon: <Keyboard className="w-3 h-3 shrink-0" />,
          title: "Interactive Top-Down Let's Play Stage",
        };
      case 'drumrack':
        return {
          label: 'Pad',
          shortTitle: 'Drum Rack Pads',
          testId: 'tab-drumrack',
          icon: <Layers className="w-3 h-3 shrink-0" />,
          title: 'Drum Rack Pad Grid & Sample Slicer',
        };
      case 'instrument':
        return {
          label: keyInstrumentInfo?.name || 'Instrument',
          shortTitle: keyInstrumentInfo?.name || 'Instrument',
          testId: 'tab-key-instrument',
          icon: <SlidersHorizontal className="w-3 h-3 shrink-0" />,
          title: 'Hardware Instrument Controls',
        };
      case 'fx':
        return {
          label: `FX Rack${selectedTrack?.masterFxChain?.length ? ` (${selectedTrack.masterFxChain.length})` : ''}`,
          shortTitle: 'FX Rack',
          testId: 'tab-fx-rack',
          icon: <SlidersHorizontal className="w-3 h-3 shrink-0" />,
          title: 'Track FX Device Strip',
        };
      case 'equalizer':
        return {
          label: 'Equalizer',
          shortTitle: 'AbleEQ Pro Equalizer',
          testId: 'tab-equalizer',
          icon: <Sliders className="w-3 h-3 shrink-0" />,
          title: '24-Band Parametric, Dynamic, Spectral & M/S Equalizer',
        };
      case 'modulators':
        return {
          label: `Mods${selectedTrack?.modulators?.length ? ` (${selectedTrack.modulators.length})` : ''}`,
          shortTitle: 'Modulators',
          testId: 'tab-modulators',
          icon: <Activity className="w-3 h-3 shrink-0" />,
          title: 'Track LFO & Envelope Follower Modulators',
          activeClass: 'bg-[#38bdf8] text-stone-950 font-bold',
        };
      case 'spectrum':
        return {
          label: 'Spectrum',
          shortTitle: 'Spectrum Analyzer',
          testId: 'tab-spectrum-analyzer',
          icon: <Activity className="w-3 h-3 shrink-0" />,
          title: 'High-Precision Real-Time Spectrum Analyzer',
        };
    }
  };

  const renderSketchBarStrip = () => (
    <div
      data-testid="piano-roll-sketch-bar"
      title="Drag freely to paint notes live • Hold Shift for straight riser ramps • Right-click swipe to erase quickly • Esc cancels or exits"
      className="w-full bg-[var(--daw-control-bg)] border-b border-[var(--daw-accent)]/30 px-3 py-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[10px] font-mono shrink-0"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[var(--daw-accent)] font-bold flex items-center gap-1 pr-1">
          <Pencil className="w-3 h-3" />
          <span>Live Sketch</span>
        </span>

        {!isDrumLanesActive && (
          <div className="flex items-center gap-0.5 bg-[var(--daw-well-bg)] p-0.5 rounded-[7px] border border-[var(--daw-control-border)]">
            <span className="text-[var(--daw-text-muted)] px-1 font-semibold">Lock</span>
            {[
              { id: 'scale' as const, label: 'Scale Lock', title: 'Auto-snap painted pitches to chosen musical scale' },
              { id: 'chromatic' as const, label: 'Chromatic', title: 'Snap painted pitches to 12-TET semitones' },
              { id: 'microtonal' as const, label: 'Free µTone', title: 'Continuous unquantized micro-tonal pitch sweep' },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                data-testid={`sketch-pitch-mode-${m.id}`}
                onClick={() => setSketchPitchMode(m.id)}
                className={`px-1.5 py-0.5 rounded transition-colors cursor-pointer ${
                  sketchPitchMode === m.id
                    ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] font-bold'
                    : 'text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
                }`}
                title={m.title}
              >
                {m.label}
              </button>
            ))}
            {sketchPitchMode === 'scale' && (
              <>
                <select
                  aria-label="Scale Root Note"
                  data-testid="sketch-root-select"
                  value={sketchRootSemitone}
                  onChange={(e) => setSketchRootSemitone(Number(e.target.value))}
                  className="bg-[var(--daw-control-bg)] text-[var(--daw-text)] border border-[var(--daw-control-border)] rounded px-1 py-0.5 text-[10px] outline-none cursor-pointer"
                >
                  {NOTE_ROOT_NAMES.map((name, idx) => (
                    <option key={name} value={idx}>
                      {name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Musical Scale"
                  data-testid="sketch-scale-select"
                  value={sketchScaleId}
                  onChange={(e) => setSketchScaleId(e.target.value as MusicalScaleId)}
                  className="bg-[var(--daw-control-bg)] text-[var(--daw-text)] border border-[var(--daw-control-border)] rounded px-1 py-0.5 text-[10px] outline-none cursor-pointer"
                >
                  {MUSICAL_SCALES.map((sc) => (
                    <option key={sc.id} value={sc.id}>
                      {sc.name}
                    </option>
                  ))}
                </select>
              </>
            )}
          </div>
        )}

        <div className="flex items-center gap-0.5 bg-[var(--daw-well-bg)] p-0.5 rounded-[7px] border border-[var(--daw-control-border)]">
          <span className="text-[var(--daw-text-muted)] px-1 font-semibold">Mode</span>
          <button
            type="button"
            data-testid="sketch-articulation-legato"
            onClick={() => setSketchArticulation('legato')}
            className={`px-1.5 py-0.5 rounded transition-colors cursor-pointer ${
              sketchArticulation === 'legato'
                ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] font-bold'
                : 'text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
            }`}
            title="Legato — Connects held pitches smoothly into sustained notes with zero gaps"
          >
            Legato
          </button>
          <button
            type="button"
            data-testid="sketch-articulation-staccato"
            onClick={() => setSketchArticulation('staccato')}
            className={`px-1.5 py-0.5 rounded transition-colors cursor-pointer ${
              sketchArticulation === 'staccato'
                ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] font-bold'
                : 'text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
            }`}
            title="Chopped (Staccato) — Triggers crisp rapid rhythmic hits along every painted step"
          >
            Chopped (Staccato)
          </button>
        </div>

        <div className="hidden lg:flex items-center gap-2 text-[9.5px] text-[var(--daw-text-muted)] pl-1">
          <span className="px-1.5 py-0.5 rounded bg-[var(--daw-well-bg)] border border-[var(--daw-control-border)]">
            <strong className="text-[var(--daw-text)]">Shift + Drag</strong> Straight Ramp
          </span>
          <span className="px-1.5 py-0.5 rounded bg-[var(--daw-well-bg)] border border-[var(--daw-control-border)] flex items-center gap-1">
            <Eraser className="w-2.5 h-2.5 text-rose-400" />
            <strong className="text-[var(--daw-text)]">Right-Drag</strong> Swipe Erase
          </span>
        </div>
      </div>

      <button
        type="button"
        data-testid="sketch-exit-btn"
        onClick={() => {
          if (activeSketchStrokeRef.current) cancelActiveSketchStroke();
          setIsSketchMode(false);
        }}
        className="flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--daw-well-bg)] hover:bg-[var(--daw-control-hover-bg)] text-[var(--daw-text)] border border-[var(--daw-control-border)] cursor-pointer transition-colors shrink-0"
        title="Exit Freehand Sketch Mode (Esc or L)"
      >
        <X className="w-3 h-3" />
        <span>Esc</span>
      </button>
    </div>
  );

  const renderPianoRollContextBar = (rollTab: 'piano' | 'drumlanes') => {
    const gridChoices = isTripletGrid
      ? [
          { label: '1/32T', val: 1 / 12 },
          { label: '1/16T', val: 1 / 6 },
          { label: '1/8T', val: 1 / 3 },
          { label: '1/4T', val: 2 / 3 },
          { label: '1/2T', val: 4 / 3 },
          { label: '1B', val: 4.0 },
        ]
      : [
          { label: '1/32', val: 0.125 },
          { label: '1/16', val: 0.25 },
          { label: '1/8', val: 0.5 },
          { label: '1/4', val: 1.0 },
          { label: '1/2', val: 2.0 },
          { label: '1B', val: 4.0 },
        ];
    const chordSummary =
      rollTab === 'piano' && detectedChords.length > 0
        ? detectedChords
            .slice(0, 4)
            .map((c) => c.label)
            .join(' · ')
        : '';

    return (
      <div className="w-full bg-white/[0.015] border-b border-white/[0.07] px-3 py-1 flex items-center justify-between gap-2 text-[10px] font-mono text-[#a5b5ad] shrink-0 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Ableton Live 12–Style Canvas View Switcher: Notes | Envelopes | MPE */}
          <div
            data-testid="piano-roll-subview-switcher"
            className="flex items-center gap-0.5 bg-white/[0.04] p-0.5 rounded-[6px] border border-white/[0.09] shrink-0"
          >
            {[
              { id: 'notes' as const, label: 'Notes', title: 'Edit MIDI Notes & Velocity Lollipops' },
              { id: 'envelopes' as const, label: 'Envelopes', title: 'Full-Canvas Clip Modulation Envelopes over Ghost Notes' },
              { id: 'mpe' as const, label: 'MPE', title: 'Full-Canvas Per-Note MPE Pitch, Slide & Pressure Expression' },
            ].map((mode) => (
              <button
                key={mode.id}
                type="button"
                data-testid={`piano-roll-mode-${mode.id}`}
                aria-pressed={pianoRollSubView === mode.id}
                onClick={() => setPianoRollSubView(mode.id)}
                className={`px-2 py-0.5 rounded transition-colors cursor-pointer whitespace-nowrap ${
                  pianoRollSubView === mode.id
                    ? 'bg-[#57d99f] text-stone-950 font-bold'
                    : 'text-[#8e9e95] hover:text-white'
                }`}
                title={mode.title}
              >
                {mode.label}
              </button>
            ))}
          </div>

          {/* Drum Kit Selector when on Drum Track */}
          {isDrumTrack && onSwitchKit && (
            <div className="relative flex items-center gap-0.5 bg-white/[0.04] p-0.5 rounded-[6px] border border-white/[0.09] shrink-0">
              <span className="text-[#6c7d74] px-1">Kit</span>
              {[
                { id: '808' as const, label: '808' },
                { id: '909' as const, label: '909' },
                { id: 'acoustic' as const, label: 'Acoustic' },
                { id: 'lofi' as const, label: 'Lo-Fi' },
                { id: 'empty' as const, label: 'Empty' },
              ].map((k) => (
                <button
                  key={k.id}
                  type="button"
                  onClick={() => {
                    setShowCustomKitMenu(false);
                    onSwitchKit(k.id);
                  }}
                  className={`px-1.5 py-0.5 rounded transition-colors cursor-pointer ${
                    (selectedTrack?.drumKitName || '808') === k.id
                      ? 'bg-[#57d99f] text-stone-950 font-bold'
                      : 'text-[#8e9e95] hover:text-white'
                  }`}
                  title={`Switch to ${k.label} drum kit sound preset`}
                >
                  {k.label}
                </button>
              ))}
              {customKits.length > 0 && (
                <button
                  type="button"
                  data-testid="pianoroll-custom-kits-btn"
                  onClick={() => setShowCustomKitMenu((v) => !v)}
                  className={`px-1.5 py-0.5 rounded transition-colors flex items-center gap-1 cursor-pointer ${
                    !['808', '909', 'acoustic', 'lofi', 'empty'].includes(selectedTrack?.drumKitName || '808')
                      ? 'bg-[#57d99f] text-stone-950 font-bold'
                      : 'text-[#57d99f] hover:bg-white/[0.06]'
                  }`}
                  title="Load saved custom drum kit presets"
                >
                  <span className="max-w-[78px] truncate">
                    {!['808', '909', 'acoustic', 'lofi', 'empty'].includes(selectedTrack?.drumKitName || '808')
                      ? selectedTrack?.drumKitName
                      : `My Kits (${customKits.length})`}
                  </span>
                  <span>▾</span>
                </button>
              )}
              {showCustomKitMenu && customKits.length > 0 && (
                <div
                  data-testid="pianoroll-custom-kits-menu"
                  className="absolute left-0 top-full mt-1 w-56 liquid-glass-popover rounded-[10px] p-1.5 z-50 border border-white/[0.12] shadow-2xl"
                >
                  <div className="px-2 py-1 text-[9px] font-bold text-[#7c8c84] uppercase tracking-wider border-b border-white/[0.08] mb-1">
                    Custom Drum Kits
                  </div>
                  <div className="max-h-40 overflow-y-auto space-y-0.5">
                    {customKits.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          onSwitchKit(preset.name, preset.pads);
                          setShowCustomKitMenu(false);
                        }}
                        className={`w-full text-left px-2 py-1 rounded text-[10px] flex items-center justify-between transition-colors cursor-pointer ${
                          selectedTrack?.drumKitName === preset.name
                            ? 'bg-[#57d99f]/20 text-[#57d99f] font-bold'
                            : 'text-[#d4dfd9] hover:bg-white/[0.08]'
                        }`}
                      >
                        <span className="truncate">{preset.name}</span>
                        <span className="text-[8.5px] opacity-60 shrink-0">{preset.pads.length}p</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Magnet + Grid Density (Fixed / Triplet / Adaptive) + Quantize */}
          <div className="flex items-center gap-0.5 bg-white/[0.04] p-0.5 rounded-[6px] border border-white/[0.09] shrink-0">
            <button
              type="button"
              data-testid="piano-roll-snap-toggle"
              aria-pressed={isGridSnapEnabled}
              onClick={() => setIsGridSnapEnabled((v) => !v)}
              className={`p-1 rounded transition-colors cursor-pointer flex items-center justify-center ${
                isGridSnapEnabled
                  ? 'bg-[#57d99f] text-stone-950 font-bold'
                  : 'text-[#8e9e95] hover:text-white hover:bg-white/[0.08]'
              }`}
              title={
                isGridSnapEnabled
                  ? 'Grid Snap ON (Magnet) — Click for free custom timing'
                  : 'Grid Snap OFF — Click to re-enable snapping'
              }
            >
              <Magnet className="w-3 h-3" />
            </button>
            {gridChoices.map((d) => {
              const isSelectedDiv =
                !isAdaptiveGrid && Math.abs(noteDuration - d.val) < 0.015;
              const isAdaptiveActive =
                isAdaptiveGrid && Math.abs(effectiveGrid.visualDuration - d.val) < 0.015;
              return (
                <button
                  key={d.label}
                  type="button"
                  data-testid={`piano-roll-grid-${d.label.replace('/', '_')}`}
                  onClick={() => handleSetNoteDuration(d.val)}
                  className={`px-1.5 py-0.5 rounded transition-colors cursor-pointer ${
                    isSelectedDiv
                      ? 'bg-[#57d99f] text-stone-950 font-bold'
                      : isAdaptiveActive
                      ? 'bg-[#57d99f]/25 text-[#57d99f] font-bold'
                      : 'text-[#8e9e95] hover:text-white'
                  }`}
                  title={`Set grid & note duration to ${d.label}`}
                >
                  {d.label}
                </button>
              );
            })}
            <button
              type="button"
              data-testid="piano-roll-triplet-toggle"
              aria-pressed={isTripletGrid}
              onClick={() => {
                const nextTriplet = !isTripletGrid;
                setIsTripletGrid(nextTriplet);
                const scaled = nextTriplet ? noteDuration * (2 / 3) : noteDuration * 1.5;
                const aligned = stepPianoRollGridDivision(scaled, 'widen', nextTriplet);
                const nearest = nextTriplet
                  ? [1 / 12, 1 / 6, 1 / 3, 2 / 3, 4 / 3, 4.0].reduce((a, b) =>
                      Math.abs(b - scaled) < Math.abs(a - scaled) ? b : a
                    )
                  : [0.125, 0.25, 0.5, 1.0, 2.0, 4.0].reduce((a, b) =>
                      Math.abs(b - scaled) < Math.abs(a - scaled) ? b : a
                    );
                handleSetNoteDuration(Number.isFinite(nearest) ? nearest : aligned, {
                  keepAdaptive: isAdaptiveGrid,
                });
              }}
              className={`px-1.5 py-0.5 rounded transition-colors cursor-pointer font-bold ${
                isTripletGrid
                  ? 'bg-sky-400 text-stone-950'
                  : 'text-[#8e9e95] hover:text-white hover:bg-white/[0.06]'
              }`}
              title="Toggle Triplet Grid Subdivisions (1/8T, 1/16T, 1/32T)"
            >
              T
            </button>
            <button
              type="button"
              data-testid="piano-roll-adaptive-toggle"
              aria-pressed={isAdaptiveGrid}
              onClick={() => setIsAdaptiveGrid((v) => !v)}
              className={`px-1.5 py-0.5 rounded transition-colors cursor-pointer font-semibold ${
                isAdaptiveGrid
                  ? 'bg-amber-400 text-stone-950 font-bold'
                  : 'text-[#8e9e95] hover:text-white hover:bg-white/[0.06]'
              }`}
              title="Adaptive Grid Density — Automatically refines grid lines when zooming"
            >
              Auto
            </button>
            <div className="flex items-center border-l border-white/[0.08] pl-0.5 ml-0.5 gap-0.5">
              <button
                type="button"
                data-testid="piano-roll-grid-narrow"
                onClick={() =>
                  handleSetNoteDuration(
                    stepPianoRollGridDivision(
                      effectiveGrid.visualDuration,
                      'narrow',
                      isTripletGrid
                    )
                  )
                }
                className="px-1 py-0.5 rounded text-[#8e9e95] hover:text-white hover:bg-white/[0.06] cursor-pointer"
                title="Halve grid step size (÷2 Finer)"
              >
                -
              </button>
              <button
                type="button"
                data-testid="piano-roll-grid-widen"
                onClick={() =>
                  handleSetNoteDuration(
                    stepPianoRollGridDivision(
                      effectiveGrid.visualDuration,
                      'widen',
                      isTripletGrid
                    )
                  )
                }
                className="px-1 py-0.5 rounded text-[#8e9e95] hover:text-white hover:bg-white/[0.06] cursor-pointer"
                title="Double grid step size (×2 Coarser)"
              >
                +
              </button>
            </div>
            {(selectedNoteIds.size > 1 || selectedNoteId) && (
              <div
                data-testid="piano-roll-selection-badge"
                className="bg-[var(--daw-accent-soft)] text-[var(--daw-accent)] px-1.5 py-0.5 rounded font-bold border border-[var(--daw-accent-ring)] ml-0.5 flex items-center gap-1 tabular-nums"
              >
                <span>{selectedNoteIds.size > 1 ? `${selectedNoteIds.size} Sel` : 'Sel:'}</span>
                {selectedNoteIds.size <= 1 && (
                  <span>
                    {selectedTrack?.notes.find((n) => n.id === selectedNoteId)?.durationBeats.toFixed(2) ??
                      noteDuration.toFixed(2)}
                    b
                  </span>
                )}
              </div>
            )}

            <button
              type="button"
              data-testid="piano-roll-quantize-btn"
              disabled={!selectedTrack || selectedTrack.notes.length === 0}
              onClick={() => {
                if (!selectedTrack) return;
                if (onQuantizeNotes) {
                  onQuantizeNotes(selectedTrack.id, effectiveGrid.snapStepBeats);
                } else if (onUpdateTrack) {
                  onUpdateTrack(selectedTrack.id, {
                    notes: quantizeMidiNotes(selectedTrack.notes, effectiveGrid.snapStepBeats),
                  });
                }
              }}
              className="ml-0.5 px-2 py-0.5 rounded bg-[var(--daw-accent-soft)] hover:bg-[var(--daw-accent)] hover:text-[var(--daw-accent-ink)] text-[var(--daw-accent)] font-bold border border-[var(--daw-accent-ring)] transition-colors disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
              title="Quantize all notes on this track to active grid (Q)"
            >
              Quantize
            </button>
          </div>

          {/* Minimalist Segmented Tool Modes: Draw · Sketch · Chop · Slide */}
          <div className="flex items-center gap-0.5 bg-white/[0.04] p-0.5 rounded-[6px] border border-white/[0.09] shrink-0">
            <button
              type="button"
              data-testid="piano-roll-tool-draw"
              onClick={() => setToolModeSynced('draw')}
              className={`px-1.5 py-0.5 rounded transition-colors cursor-pointer ${
                pianoToolMode === 'draw' && !armedChordVoicing
                  ? 'bg-[#57d99f] text-stone-950 font-bold'
                  : 'text-[#8e9e95] hover:text-white'
              }`}
              title="Draw & Select Notes"
            >
              Draw
            </button>
            <button
              type="button"
              data-testid="piano-roll-sketch-toggle"
              aria-pressed={isSketchMode}
              onClick={() => {
                if (activeSketchStrokeRef.current) cancelActiveSketchStroke();
                const next = pianoToolMode === 'sketch' ? 'draw' : 'sketch';
                setToolModeSynced(next);
                if (next === 'sketch' && !isFullScreen) {
                  setCustomDeckHeight((h) => (h < 375 ? Math.min(window.innerHeight - 165, 390) : h));
                }
              }}
              className={`flex items-center gap-1 px-1.5 py-0.5 rounded transition-colors cursor-pointer whitespace-nowrap ${
                pianoToolMode === 'sketch'
                  ? 'bg-[#57d99f] text-stone-950 font-bold'
                  : 'text-[#8e9e95] hover:text-white'
              }`}
              title="Freehand Sketch Mode (L)"
            >
              <Pencil className="w-2.5 h-2.5 shrink-0" />
              <span>Sketch</span>
            </button>
            <button
              type="button"
              data-testid="piano-roll-tool-chop"
              aria-pressed={pianoToolMode === 'chop'}
              onClick={() => setToolModeSynced(pianoToolMode === 'chop' ? 'draw' : 'chop')}
              className={`flex items-center gap-1 px-1.5 py-0.5 rounded transition-colors cursor-pointer whitespace-nowrap ${
                pianoToolMode === 'chop'
                  ? 'bg-amber-400 text-stone-950 font-bold'
                  : 'text-[#8e9e95] hover:text-white'
              }`}
              title="Chop / Slice Tool (C) — Click any note to split, or subdivide selected"
            >
              <Scissors className="w-2.5 h-2.5 shrink-0" />
              <span>Chop</span>
            </button>
            {rollTab === 'piano' && (
              <button
                type="button"
                data-testid="piano-roll-tool-slide"
                aria-pressed={pianoToolMode === 'slide'}
                onClick={() => setToolModeSynced(pianoToolMode === 'slide' ? 'draw' : 'slide')}
                className={`flex items-center gap-1 px-1.5 py-0.5 rounded transition-colors cursor-pointer whitespace-nowrap ${
                  pianoToolMode === 'slide'
                    ? 'bg-sky-400 text-stone-950 font-bold'
                    : 'text-[#8e9e95] hover:text-white'
                }`}
                title="FL Slide Note Tool (S) — Glides overlapping base notes smoothly to slide pitch"
              >
                <TrendingUp className="w-2.5 h-2.5 shrink-0" />
                <span>Slide</span>
              </button>
            )}
            {pianoToolMode === 'chop' && selectedTrack && (
              <div className="flex items-center gap-0.5 border-l border-white/[0.1] pl-1 ml-0.5">
                {[
                  { label: '1/8', step: 0.5 },
                  { label: '1/16', step: 0.25 },
                  { label: '1/32', step: 0.125 },
                ].map((sub) => (
                  <button
                    key={sub.label}
                    type="button"
                    onClick={() => {
                      if (!selectedTrack || !onUpdateTrack) return;
                      const selSet =
                        selectedNoteIds.size > 0
                          ? selectedNoteIds
                          : selectedNoteId
                          ? new Set([selectedNoteId])
                          : new Set(selectedTrack.notes.map((n) => n.id));
                      if (selSet.size === 0) return;
                      onRecordNotesUndoSnapshot?.(selectedTrack.id, selectedTrack.notes);
                      onUpdateTrack(selectedTrack.id, {
                        notes: subdivideNotesIntoGrid(selectedTrack.notes, selSet, sub.step),
                      });
                    }}
                    className="px-1 py-0.5 rounded text-[9px] text-amber-300 hover:bg-amber-400/20 cursor-pointer"
                    title={`Slice selected (or all) notes into ${sub.label} rolls`}
                  >
                    ÷{sub.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Chords & Progressions Builder Side Panel Trigger */}
          {rollTab === 'piano' && (
            <div className="relative shrink-0">
              <button
                type="button"
                data-testid="piano-roll-chords-btn"
                aria-expanded={showChordsPopover}
                onClick={() => toggleSideTool('chords')}
                className={`flex items-center gap-1 px-2 py-0.5 rounded-[6px] border whitespace-nowrap transition-colors cursor-pointer ${
                  armedChordVoicing || showChordsPopover
                    ? 'bg-[#57d99f] text-stone-950 font-bold border-[#57d99f]'
                    : 'bg-white/[0.04] text-[#cfdad4] hover:text-white border-white/[0.09]'
                }`}
                title="Open Chord Stamp & Progression Builder Side Panel"
              >
                <Music2 className="w-3 h-3 shrink-0" />
                <span>{armedChordVoicing ? `Stamp: ${armedChordVoicing}` : 'Chords'}</span>
              </button>
            </div>
          )}

          <button
            type="button"
            data-testid="velocity-lane-toggle"
            aria-pressed={showVelocityLane && pianoRollSubView === 'notes'}
            onClick={() => {
              if (pianoRollSubView !== 'notes') {
                setPianoRollSubView('notes');
                setShowVelocityLane(true);
              } else {
                setShowVelocityLane((v) => !v);
              }
            }}
            className={`flex items-center gap-1 px-2 py-0.5 rounded-[6px] border whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              showVelocityLane && pianoRollSubView === 'notes'
                ? 'bg-[#57d99f] text-stone-950 font-bold border-[#57d99f]'
                : 'bg-white/[0.04] text-[#8e9e95] hover:text-white border-white/[0.09]'
            }`}
            title="Toggle Velocity Lollipop Lane below Notes"
          >
            <SlidersHorizontal className="w-3 h-3 shrink-0" />
            <span>Vel Lane</span>
          </button>

          {chordSummary && (
            <div
              data-testid="piano-roll-chord-readout"
              className="px-2 py-0.5 rounded-[6px] bg-white/[0.04] border border-white/[0.09] text-[#a8e6c7] font-bold tracking-tight whitespace-nowrap shrink-0"
              title="Detected chords in clip"
            >
              Chords: {chordSummary}
            </div>
          )}

          <div className="relative flex items-center gap-0.5 bg-white/[0.04] p-0.5 rounded-[6px] border border-white/[0.09] shrink-0">
            <button
              type="button"
              data-testid="ghost-notes-toggle"
              onClick={() => setShowGhostNotes((v) => !v)}
              className={`flex items-center gap-1 px-1.5 py-0.5 rounded transition-colors cursor-pointer ${
                showGhostNotes
                  ? 'bg-[#57d99f] text-stone-950 font-bold'
                  : 'text-[#8e9e95] hover:text-white'
              }`}
              title="Toggle Ghost Notes from other tracks (Alt+V)"
            >
              <Ghost className="w-3 h-3" />
              <span>Ghost</span>
              {ghostNotes.length > 0 && (
                <span className="text-[9px] opacity-80">({ghostNotes.length})</span>
              )}
            </button>
            {otherTracksWithNotes.length > 0 && (
              <button
                type="button"
                data-testid="ghost-source-filter-btn"
                aria-expanded={showGhostMenu}
                onClick={() => toggleSideTool('ghost')}
                className={`px-1 py-0.5 rounded cursor-pointer ${
                  showGhostMenu ? 'bg-white/[0.14] text-white' : 'text-[#8e9e95] hover:text-white'
                }`}
                title="Choose which tracks appear as Ghost Notes (Side Panel)"
              >
                ▾
              </button>
            )}
          </div>
        </div>

        {/* Secondary Grouped Side Panel Triggers + Compact Zoom */}
        <div className="flex items-center gap-1.5 shrink-0">
          {rollTab === 'piano' && (
            <div className="relative">
              <button
                type="button"
                data-testid="deck-scale-fold-btn"
                aria-expanded={showScaleFoldMenu}
                onClick={() => toggleSideTool('scale')}
                className={`flex items-center gap-1 px-2 py-0.5 rounded-[6px] border cursor-pointer transition-colors whitespace-nowrap ${
                  showScaleFoldMenu || isFoldEnabled || isScaleLockEnabled
                    ? 'bg-[var(--daw-accent-soft)] border-[var(--daw-accent-ring)] text-[var(--daw-accent)] font-bold'
                    : 'bg-white/[0.04] border-white/[0.09] text-[#cfdad4] hover:text-white'
                }`}
                title="Fold, Scale Root, Scale Lock & Snap to Scale (Side Panel)"
              >
                <span>
                  Scale: {NOTE_ROOT_NAMES[sketchRootSemitone]} {activeScaleShort.split(' ')[0]}
                </span>
                {isFoldEnabled && <span className="text-[9px]">· Fold</span>}
              </button>
            </div>
          )}

          {/* MIDI Tools Side Panel Trigger: Reverse, Transform, Riff Machine, Dump Log, Export MIDI, Clear */}
          <div className="relative">
            <button
              type="button"
              data-testid="deck-midi-tools-btn"
              aria-expanded={showMidiToolsMenu}
              onClick={() => toggleSideTool('tools')}
              className={`flex items-center gap-1 px-2 py-0.5 rounded-[6px] border cursor-pointer transition-colors whitespace-nowrap ${
                showMidiToolsMenu || isTransformPanelOpen || isRiffMachineOpen
                  ? 'bg-[#57d99f] text-stone-950 font-bold border-[#57d99f]'
                  : 'bg-white/[0.04] border-white/[0.09] text-[#cfdad4] hover:text-white'
              }`}
              title="Open MIDI Tools Side Panel (Transform, Riff Machine, Reverse, Score Log, Export)"
            >
              <Wand2 className="w-3 h-3 shrink-0" />
              <span>Tools</span>
            </button>
          </div>

          {/* Horizontal Zoom Slider */}
          <div className="flex items-center gap-1 bg-[var(--daw-well-bg)] px-1.5 py-0.5 rounded-[6px] border border-[var(--daw-border)] shrink-0">
            <button
              type="button"
              onClick={() => {
                const scroller = scrollRef.current;
                const visW = Math.max(100, (scroller?.clientWidth ?? 600) - 64);
                applyHorizontalZoom(stepPixelWidth * 0.78, visW * 0.5);
              }}
              className="px-1 text-[#8e9e95] hover:text-[#57d99f] font-bold cursor-pointer"
              title="Zoom Out Piano Roll"
            >
              -
            </button>
            <input
              type="range"
              aria-label="Piano Roll Zoom"
              data-testid="piano-roll-zoom-slider"
              min={0}
              max={1000}
              step={2}
              value={Math.round(
                (Math.log(
                  Math.max(MIN_PIANO_STEP_PX, Math.min(MAX_PIANO_STEP_PX, stepPixelWidth)) /
                    MIN_PIANO_STEP_PX
                ) /
                  Math.log(MAX_PIANO_STEP_PX / MIN_PIANO_STEP_PX)) *
                  1000
              )}
              onChange={(e) => {
                const t = Number(e.target.value) / 1000;
                const nextStep =
                  MIN_PIANO_STEP_PX * Math.pow(MAX_PIANO_STEP_PX / MIN_PIANO_STEP_PX, t);
                const scroller = scrollRef.current;
                const visW = Math.max(100, (scroller?.clientWidth ?? 600) - 64);
                applyHorizontalZoom(nextStep, visW * 0.5);
              }}
              className="w-14 h-1 bg-[#252c28] rounded appearance-none cursor-pointer accent-[#57d99f]"
              title="Slide to zoom smoothly"
            />
            <button
              type="button"
              onClick={() => {
                const scroller = scrollRef.current;
                const visW = Math.max(100, (scroller?.clientWidth ?? 600) - 64);
                applyHorizontalZoom(stepPixelWidth * 1.28, visW * 0.5);
              }}
              className="px-1 text-[#8e9e95] hover:text-[#57d99f] font-bold cursor-pointer"
              title="Zoom In Piano Roll"
            >
              +
            </button>
            <button
              type="button"
              onClick={() => {
                const scroller = scrollRef.current;
                const visW = Math.max(100, (scroller?.clientWidth ?? 600) - 64);
                applyHorizontalZoom(DEFAULT_PIANO_STEP_PX, visW * 0.5);
              }}
              className="text-[9px] text-[#57d99f] hover:underline font-bold w-8 text-right tabular-nums cursor-pointer"
              title="Reset zoom to 100%"
            >
              {Math.round((stepPixelWidth / DEFAULT_PIANO_STEP_PX) * 100)}%
            </button>
          </div>
        </div>
      </div>
    );
  };

  const renderEqualizerSurface = (isFloatingSurface: boolean) => {
    const fallbackTarget = selectedTrack?.id || 'master';
    const resolvedEqTargetId: 'master' | string =
      ableEqTargetId === 'master'
        ? 'master'
        : ableEqTargetId && allTracks.some((t) => t.id === ableEqTargetId)
        ? ableEqTargetId
        : fallbackTarget;
    const isMasterEq = resolvedEqTargetId === 'master' || allTracks.length === 0;
    const eqTrack = isMasterEq
      ? undefined
      : allTracks.find((t) => t.id === resolvedEqTargetId) || selectedTrack;
    const targetChain = isMasterEq ? masterFxChain : eqTrack?.masterFxChain;
    const eqCard = findParametricEqCardInChain(targetChain);
    const eqState: AbleEqProState = eqCard
      ? getCardActiveAbleEqPro(eqCard)
      : createDefaultAbleEqProState();
    const activeSlot: 'A' | 'B' = eqCard?.activeSlot ?? 'A';

    const mutateEqCard = (mapper: (card: MasterFxCardNode) => MasterFxCardNode) => {
      if (isMasterEq) {
        onUpdateMasterFxChain?.(mapParametricEqCardInChain(masterFxChain, mapper));
      } else if (eqTrack) {
        onUpdateTrack?.(eqTrack.id, {
          masterFxChain: mapParametricEqCardInChain(eqTrack.masterFxChain, mapper),
        });
      }
    };

    const handleToggleTargetEqBypass = (tId: 'master' | string) => {
      if (tId === 'master') {
        onUpdateMasterFxChain?.(
          mapParametricEqCardInChain(masterFxChain, (card) => ({ ...card, enabled: !card.enabled }))
        );
      } else {
        const targetTrk = allTracks.find((t) => t.id === tId);
        if (!targetTrk) return;
        onUpdateTrack?.(targetTrk.id, {
          masterFxChain: mapParametricEqCardInChain(targetTrk.masterFxChain, (card) => ({
            ...card,
            enabled: !card.enabled,
          })),
        });
      }
    };

    const handleAddEqToTarget = (tId: 'master' | string) => {
      if (tId === 'master') {
        if (!findParametricEqCardInChain(masterFxChain)) {
          onUpdateMasterFxChain?.(
            mapParametricEqCardInChain(masterFxChain, (card) => ({ ...card, enabled: true }))
          );
        }
      } else {
        const targetTrk = allTracks.find((t) => t.id === tId);
        if (!targetTrk || findParametricEqCardInChain(targetTrk.masterFxChain)) return;
        onUpdateTrack?.(targetTrk.id, {
          masterFxChain: mapParametricEqCardInChain(targetTrk.masterFxChain, (card) => ({
            ...card,
            enabled: true,
          })),
        });
      }
    };

    return (
      <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
        <div className="flex items-center justify-between gap-2 px-3 py-1 bg-white/[0.02] border-b border-white/[0.07] text-[10px] font-mono shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[#889b91] whitespace-nowrap">EQ Target:</span>
            <select
              data-testid="deck-eq-target-select"
              value={isMasterEq ? 'master' : eqTrack?.id || 'master'}
              onChange={(e) => {
                const next = e.target.value;
                onChangeAbleEqTargetId?.(next);
              }}
              className="bg-[#121614] border border-white/[0.12] rounded px-2 py-0.5 text-[10px] text-[#e6ece9] focus:outline-none cursor-pointer max-w-[200px]"
            >
              <option value="master">Master Bus (Out 1/2)</option>
              {allTracks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            {!eqCard && (
              <span className="text-[9px] text-[#7e9287] hidden sm:inline">
                (Adjust any band to auto-insert Equalizer on this {isMasterEq ? 'bus' : 'track'})
              </span>
            )}
          </div>
          {!isFloatingSurface && (
            <button
              type="button"
              onClick={() => toggleTabFloating('equalizer')}
              className="flex items-center gap-1 px-2 py-0.5 rounded bg-white/[0.05] hover:bg-[#57d99f] hover:text-stone-950 border border-white/[0.09] text-[#cfdad4] transition-colors cursor-pointer shrink-0"
              title="Pop Equalizer out into a resizable floating window"
            >
              <ExternalLink className="w-3 h-3" />
              <span>Float EQ</span>
            </button>
          )}
        </div>
        <div className="flex-1 min-h-0 overflow-hidden">
          <AbleEqProModal
            isOpen
            embedded
            targetId={isMasterEq ? 'master' : eqTrack?.id || 'master'}
            targetName={isMasterEq ? 'Master Bus (Out 1/2)' : eqTrack?.name || 'Track'}
            tracks={allTracks}
            state={eqState}
            activeSlot={activeSlot}
            masterFxChain={masterFxChain}
            onSelectTargetId={(nextId) => onChangeAbleEqTargetId?.(nextId)}
            onToggleTargetEqBypass={handleToggleTargetEqBypass}
            onAddEqToTarget={handleAddEqToTarget}
            onChangeState={(nextState) =>
              mutateEqCard((card) => updateCardAbleEqPro(card, nextState))
            }
            onToggleAbSlot={() => mutateEqCard((card) => toggleMasterFxAbSlot(card))}
            onCopyAToB={() => mutateEqCard((card) => copyAbleEqSlotAToB(card))}
            onClose={() => {
              if (isFloatingSurface) toggleTabFloating('equalizer');
            }}
          />
        </div>
      </div>
    );
  };

  return (
    <div
      ref={deckRootRef}
      data-dock-zone="true"
      data-testid={isMinimized && autoHideEnabled ? 'piano-roll-autohide-wake' : 'piano-roll-deck'}
      data-active-tab={activeTab}
      onMouseEnter={() => {
        clearDeckAutoHide();
      }}
      onMouseLeave={scheduleDeckAutoHide}
      className={`flex flex-col justify-between select-none shrink-0 min-h-0 ${
        isFullScreen
          ? 'fixed inset-0 z-50 h-screen w-screen liquid-glass-surface border-t border-white/[0.12]'
          : showDeckMinimized
          ? `absolute bottom-0 left-0 z-30 ${
              trackControlsPlacement === 'bottom' && !isMixerFloating
                ? 'liquid-glass-surface border-t border-white/[0.12]'
                : 'h-[42px] pointer-events-none bg-transparent border-t-0'
            } overflow-visible`
          : 'absolute bottom-0 left-0 z-30 liquid-glass-surface border-t border-white/[0.12]'
      }`}
      style={
        !isFullScreen
          ? {
              height: showDeckMinimized
                ? trackControlsPlacement === 'bottom' && !isMixerFloating
                  ? `${effectiveMixerHeightPx + 36}px`
                  : '42px'
                : `${effectiveDeckHeight}px`,
              right: sideSpectrumWidthPx > 0 ? `${sideSpectrumWidthPx}px` : '0px',
            }
          : {}
      }
    >
      {showDeckMinimized ? (
        <div
          data-testid="minimized-clip-preview-dock"
          className="flex items-center justify-center w-full py-1 px-3 pointer-events-none shrink-0"
        >
          <div
            className="pointer-events-auto"
            onMouseEnter={() => {
              clearDeckAutoHide();
            }}
          >
            {selectedTrack ? (
              <MiniClipPreviewChip
                track={selectedTrack}
                selectedClip={selectedTimelineClip}
                bpm={bpm}
                isDeckMinimized={true}
                onClickOpen={(targetTab) => openTabExplicitly(targetTab)}
              />
            ) : (
              <button
                type="button"
                data-testid="tab-spectrum-analyzer"
                onClick={() => openTabExplicitly('spectrum')}
                className="flex items-center gap-1.5 px-3 py-1 rounded-[7px] bg-[#0f1613]/95 hover:bg-[#57d99f]/15 border border-white/[0.14] hover:border-[#57d99f]/65 text-[10px] font-mono text-[#e6ece9] shadow-lg transition-all cursor-pointer"
              >
                <Activity className="w-3 h-3 text-[#57d99f] shrink-0" />
                <span>Spectrum</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Draggable Top Splitter Bar for Custom Deck Height */}
          {!isFullScreen && (
            <div
              onMouseDown={handleStartDeckResize}
              className="h-2 w-full bg-white/[0.04] hover:bg-[var(--daw-accent)] border-t border-white/[0.08] cursor-row-resize flex items-center justify-center transition-colors group z-40 select-none shrink-0"
              title="Drag up or down to set custom Piano Roll height"
            >
              <div className="w-16 h-1 bg-white/25 group-hover:bg-stone-950 rounded-full transition-colors" />
            </div>
          )}

          {/* MIXER ABOVE PIANO ROLL: When Piano Roll is open, docked Mixer sits cleanly above it */}
          {trackControlsPlacement === 'bottom' && !isMixerFloating && (
            <BottomTrackControlsBar
              allTracks={allTracks}
              selectedTrack={selectedTrack}
              isMasterSelected={isMasterSelected}
              masterVolume={masterVolume}
              masterFxChain={masterFxChain}
              onSelectTrack={onSelectTrack}
              onSelectMaster={onSelectMaster}
              onUpdateTrack={onUpdateTrack}
              onMasterVolumeChange={onMasterVolumeChange}
              onToggleTrackControlsPlacement={onToggleTrackControlsPlacement}
              onSplitTrackByChannel={onSplitTrackByChannel}
              onAutoRouteTrackMixer={onAutoRouteTrackMixer}
              onAddMidiTrack={onAddMidiTrack}
              onAddAudioTrack={onAddAudioTrack}
              onAddReturnTrack={onAddReturnTrack}
              onOpenAbleEqPro={onOpenAbleEqPro}
              onInspectTrackFx={onInspectTrackFx}
              onAddMasterFxToTarget={onAddMasterFxToTarget}
              onToggleMasterFxCard={onToggleMasterFxCard}
              onUpdateMasterFxCardMix={onUpdateMasterFxCardMix}
              onOpenMasterLimiter={onOpenMasterLimiter}
              onOpenTrackEditor={(trackId) => {
                const targetTrack = allTracks.find((t) => t.id === trackId);
                openTabExplicitly(resolvePrimaryTabForTrackDoubleClick(targetTrack));
              }}
              onMixerHeightChange={setBottomMixerHeightPx}
              isFloating={false}
              onToggleFloating={onToggleMixerFloating}
              isMixerMinimized={isMixerMinimized}
              onToggleMixerMinimized={onToggleMixerMinimized}
              onCloseMixer={onToggleTrackControlsPlacement}
              vcaGroups={vcaGroups}
              vcaGroupsSuspended={vcaGroupsSuspended}
              spilledBusId={spilledBusId}
              faderFlipBusId={faderFlipBusId}
              crossfaderPosition={crossfaderPosition}
              mixerViewMatrix={mixerViewMatrix}
              mixerSnapshots={mixerSnapshots}
              activeMixerSnapshotId={activeMixerSnapshotId}
              channelStripPresets={channelStripPresets}
              masterControlRoom={masterControlRoom}
              selectedTrackIds={selectedTrackIds}
              onUpdateProjectConsole={onUpdateProjectConsole}
              onAutoRouteTracksSequential={onAutoRouteTracksSequential}
              onReorderTrackFx={onReorderTrackFx}
              onCopyFxToTrack={onCopyFxToTrack}
            />
          )}

          {/* Clean Single-Row Reorganized Header Bar */}
          <div className="min-h-[44px] w-full bg-white/[0.02] border-b border-white/[0.08] px-3 py-1.5 flex items-center justify-between gap-2.5 text-xs text-[#a5b5ad] shrink-0">
            {/* LEFT ZONE: Active Track / Master + Transport + Clip Preview */}
            <div className="flex items-center gap-2 shrink-0">
              <span className="font-bold text-xs text-[#e6ece9] flex items-center gap-1.5 whitespace-nowrap shrink-0 max-w-[148px]">
                {activeTab === 'spectrum' && spectrumTargetSource === 'master' ? (
                  <>
                    <span className="w-2.5 h-2.5 rounded-full inline-block shrink-0 bg-[var(--daw-accent)]" />
                    <span className="truncate">Master Bus</span>
                  </>
                ) : selectedTrack ? (
                  <>
                    <span
                      className="w-2.5 h-2.5 rounded-full inline-block shrink-0"
                      style={{ backgroundColor: selectedTrack.color }}
                    />
                    <span className="truncate">{selectedTrack.name}</span>
                  </>
                ) : (
                  <>
                    <span className="w-2.5 h-2.5 rounded-full inline-block shrink-0 bg-[#57d99f]" />
                    <span className="truncate">Master Bus</span>
                  </>
                )}
              </span>

              <div
                data-testid="deck-transport-controls"
                className="flex items-center gap-0.5 bg-white/[0.04] p-0.5 rounded-[7px] border border-white/[0.09] shrink-0"
              >
                <button
                  type="button"
                  data-testid="deck-play-btn"
                  onClick={handleDeckPreviewTogglePlay}
                  className={`w-6 h-6 rounded-[5px] flex items-center justify-center transition-colors cursor-pointer ${
                    localPreviewState === 'playing'
                      ? 'bg-[#57d99f] text-stone-950'
                      : 'text-[#57d99f] hover:bg-white/[0.09]'
                  }`}
                  title={
                    localPreviewState === 'playing'
                      ? 'Pause Track Preview'
                      : 'Play Track Preview (Active Track Only)'
                  }
                >
                  {localPreviewState === 'playing' ? (
                    <Pause className="w-3 h-3 fill-current" />
                  ) : (
                    <Play className="w-3 h-3 fill-current" />
                  )}
                </button>
                <button
                  type="button"
                  data-testid="deck-pause-btn"
                  onClick={handleDeckPreviewPause}
                  className={`w-6 h-6 rounded-[5px] flex items-center justify-center transition-colors cursor-pointer ${
                    localPreviewState === 'playing' || localPreviewState === 'paused'
                      ? 'text-amber-300 hover:bg-white/[0.1]'
                      : 'text-[#8e9e95] hover:text-white hover:bg-white/[0.08]'
                  }`}
                  title="Pause Track Preview at Current Position"
                >
                  <Pause className="w-3 h-3 fill-current" />
                </button>
                <button
                  type="button"
                  data-testid="deck-stop-btn"
                  onClick={handleDeckPreviewStop}
                  className="w-6 h-6 rounded-[5px] flex items-center justify-center text-[#8e9e95] hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
                  title="Stop Track Preview & Rewind to Start"
                >
                  <Square className="w-2.5 h-2.5 fill-current" />
                </button>
              </div>

              {selectedTrack && (
                <MiniClipPreviewChip
                  track={selectedTrack}
                  selectedClip={selectedTimelineClip}
                  bpm={bpm}
                  isDeckMinimized={isMinimized}
                  onClickOpen={(targetTab) => openTabExplicitly(targetTab)}
                />
              )}

              {/* Active View Selector with Arrow-Down List & Maximize/Float Controls (CSS selector 1) */}
              <span className="relative hidden sm:inline-flex items-center shrink-0">
                <button
                  type="button"
                  data-testid="deck-active-view-badge"
                  aria-expanded={showViewSwitcherMenu}
                  onClick={() => {
                    setShowViewSwitcherMenu((v) => !v);
                    setShowDeckOptionsMenu(false);
                    setActiveSideTool(null);
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    setShowViewSwitcherMenu(true);
                    setShowDeckOptionsMenu(false);
                  }}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-[7px] border text-[10.5px] font-mono font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    showViewSwitcherMenu
                      ? 'bg-[#57d99f] border-[#57d99f] text-stone-950 font-bold'
                      : 'bg-white/[0.06] border-white/[0.14] text-[#e6ece9] hover:border-[#57d99f]/70 hover:bg-[#57d99f]/12'
                  }`}
                  title="Switch or Float track editor views (Piano Roll, Sequencer, Keys, Pitch / Vocal, FX Rack, Equalizer, Spectrum)"
                >
                  {getDeckTabMeta(activeTab).icon}
                  <span>{getDeckTabMeta(activeTab).label}</span>
                  <ChevronDown
                    className={`w-3 h-3 shrink-0 transition-transform ${
                      showViewSwitcherMenu ? 'rotate-180' : 'opacity-80'
                    }`}
                  />
                </button>

                {showViewSwitcherMenu && (
                  <div
                    data-testid="deck-view-switcher-popover"
                    onClick={(e) => e.stopPropagation()}
                    className="absolute left-0 top-full mt-1.5 w-64 liquid-glass-popover rounded-[10px] p-2 z-50 border border-white/[0.16] shadow-2xl space-y-1.5 text-[10px]"
                  >
                    <div className="flex items-center justify-between px-1 pb-1 border-b border-white/[0.08]">
                      <span className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider text-[#57d99f]">
                        <LayoutGrid className="w-3 h-3" />
                        <span>Track Views</span>
                      </span>
                      {(effectiveFloatingTabs.length > 0 ||
                        (isSpectrumOpen && spectrumPlacement === 'floating')) && (
                        <button
                          type="button"
                          data-testid="deck-dock-all-floating-btn"
                          onClick={() => {
                            onDockAllFloatingTabs?.();
                            if (isSpectrumOpen && spectrumPlacement === 'floating') {
                              onChangeSpectrumPlacement?.('dock');
                            }
                            setShowViewSwitcherMenu(false);
                          }}
                          className="text-[9px] text-[#57d99f] hover:underline font-bold cursor-pointer"
                        >
                          Dock All
                        </button>
                      )}
                    </div>
                    <div className="max-h-60 overflow-y-auto space-y-0.5 pr-0.5">
                      {allowedTabsForTrack.map((tabId) => {
                        const meta = getDeckTabMeta(tabId);
                        const isActive = activeTab === tabId;
                        const floated = isTabFloating(tabId);
                        return (
                          <div
                            key={`view-switch-${tabId}`}
                            className={`w-full rounded-[6px] flex items-center gap-1 p-0.5 transition-colors ${
                              isActive
                                ? 'bg-[#57d99f]/20 border border-[#57d99f]/45'
                                : floated
                                ? 'bg-white/[0.06] border border-white/[0.12]'
                                : 'hover:bg-white/[0.07] border border-transparent'
                            }`}
                          >
                            <button
                              type="button"
                              data-testid={meta.testId}
                              onClick={() => {
                                if (tabId === 'spectrum') {
                                  setActiveTab('spectrum');
                                  onChangeSpectrumPlacement?.('dock');
                                } else {
                                  openTabExplicitly(tabId);
                                }
                                setShowViewSwitcherMenu(false);
                              }}
                              className={`flex-1 px-2 py-1 rounded-[5px] flex items-center gap-2 text-left min-w-0 cursor-pointer ${
                                isActive ? 'text-[#57d99f] font-bold' : 'text-[#e2ece7] hover:text-white'
                              }`}
                              title={meta.title}
                            >
                              {meta.icon}
                              <span className="truncate">{meta.label}</span>
                              {isActive && <Check className="w-3 h-3 ml-auto shrink-0" />}
                            </button>
                            <button
                              type="button"
                              data-testid={`deck-options-float-${tabId}`}
                              onClick={() => toggleTabFloating(tabId)}
                              className={`px-1.5 py-1 rounded-[5px] text-[9px] font-semibold flex items-center gap-1 shrink-0 cursor-pointer transition-colors ${
                                floated
                                  ? 'bg-[#57d99f] text-stone-950 font-bold'
                                  : 'bg-white/[0.06] text-[#9eb0a6] hover:text-white hover:bg-white/[0.14]'
                              }`}
                              title={floated ? `Dock ${meta.shortTitle}` : `Float ${meta.shortTitle} Window`}
                            >
                              {floated ? <Minimize2 className="w-2.5 h-2.5" /> : <ExternalLink className="w-2.5 h-2.5" />}
                              <span>{floated ? 'Dock' : 'Float'}</span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </span>
            </div>

            {/* RIGHT ZONE: Float Active, Pin, Full, Deck & Mixer Options ▾, Minimize */}
            <div className="flex items-center gap-1.5 text-[10.5px] font-mono shrink-0">
              {isRecording && (
                <div className="flex items-center gap-1 bg-red-950/80 border border-red-500/60 text-red-300 px-2 py-0.5 rounded text-[10px] animate-pulse shrink-0">
                  <Disc className="w-3 h-3 text-red-400 fill-red-400" />
                  <span>REC</span>
                </div>
              )}

              {/* Float Active View Toggle */}
              <button
                type="button"
                data-testid="deck-float-active-btn"
                aria-pressed={isTabFloating(activeTab)}
                onClick={() => toggleTabFloating(activeTab)}
                className={`px-2 py-1 rounded-[7px] border flex items-center gap-1 text-[10px] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  isTabFloating(activeTab)
                    ? 'bg-[#57d99f] border-[#57d99f] text-stone-950 font-bold'
                    : 'bg-white/[0.04] border-white/[0.09] text-[#cfdad4] hover:text-white hover:bg-white/[0.08]'
                }`}
                title={
                  isTabFloating(activeTab)
                    ? `Dock ${getDeckTabMeta(activeTab).shortTitle} back into bottom deck`
                    : `Pop ${getDeckTabMeta(activeTab).shortTitle} out as a resizable floating window`
                }
              >
                {isTabFloating(activeTab) ? (
                  <Minimize2 className="w-3 h-3 shrink-0" />
                ) : (
                  <ExternalLink className="w-3 h-3 shrink-0" />
                )}
                <span>{isTabFloating(activeTab) ? 'Dock' : 'Float'}</span>
                {effectiveFloatingTabs.length > 0 && !isTabFloating(activeTab) && (
                  <span className="px-1 rounded bg-[#57d99f]/25 text-[#57d99f] text-[9px] font-bold">
                    {effectiveFloatingTabs.length}
                  </span>
                )}
              </button>

              {/* Pin Lock Button */}
              {onTogglePin && (
                <button
                  type="button"
                  data-testid="deck-pin-lock-btn"
                  aria-pressed={isPinned}
                  onClick={onTogglePin}
                  className={`px-2 py-1 rounded-[7px] border flex items-center gap-1 text-[10px] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    isPinned
                      ? 'bg-[#57d99f] border-[#57d99f] text-stone-950 font-bold'
                      : 'bg-white/[0.04] border-white/[0.09] text-[#8e9e95] hover:text-white'
                  }`}
                  title={
                    isPinned
                      ? 'Panel Pinned (Click to allow adaptive switching & auto-hide)'
                      : 'Pin Bottom Panel Open & Lock Current Tab'
                  }
                >
                  <Pin className="w-3 h-3 shrink-0" />
                  <span className="hidden sm:inline">{isPinned ? 'Pinned' : 'Pin'}</span>
                </button>
              )}

              {/* Full Screen Toggle */}
              <button
                type="button"
                onClick={() => {
                  setIsFullScreen(!isFullScreen);
                  setIsMinimized(false);
                }}
                className={`px-2 py-1 rounded-[7px] border flex items-center gap-1 text-[10px] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  isFullScreen
                    ? 'bg-[#57d99f] border-[#57d99f] text-stone-950 font-bold'
                    : 'bg-white/[0.04] border-white/[0.09] text-[#8e9e95] hover:text-white'
                }`}
                title={isFullScreen ? 'Exit Full Screen' : 'Toggle Full Screen Deck View'}
              >
                {isFullScreen ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
                <span className="hidden sm:inline">{isFullScreen ? 'Exit Full' : 'Full'}</span>
              </button>

              {/* Deck & Hybrid Mixer Settings Popover */}
              <div className="relative shrink-0">
                <button
                  type="button"
                  data-testid="deck-options-btn"
                  aria-expanded={showDeckOptionsMenu}
                  onClick={() => {
                    setShowDeckOptionsMenu((v) => !v);
                    setShowViewSwitcherMenu(false);
                    setActiveSideTool(null);
                  }}
                  className={`px-2 py-1 rounded-[7px] border flex items-center gap-1 text-[10px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    showDeckOptionsMenu
                      ? 'bg-[#57d99f] border-[#57d99f] text-stone-950 font-bold'
                      : 'bg-white/[0.04] border-white/[0.09] text-[#cfdad4] hover:text-white hover:bg-white/[0.08]'
                  }`}
                  title="Deck & Hybrid Mixer layout options"
                >
                  <SlidersHorizontal className="w-3 h-3 shrink-0" />
                  <span className="hidden sm:inline">Options</span>
                  <ChevronDown className="w-3 h-3 shrink-0 opacity-80" />
                </button>

                {showDeckOptionsMenu && (
                  <div
                    data-testid="deck-options-popover"
                    className="absolute right-0 top-full mt-1.5 w-60 liquid-glass-popover rounded-[10px] p-2 z-50 border border-white/[0.16] shadow-2xl space-y-1 text-[10px]"
                  >
                    <div className="px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[#7c8f85]">
                      Deck & Hybrid Mixer
                    </div>
                    {onToggleTrackControlsPlacement && (
                      <button
                        type="button"
                        data-testid="deck-track-controls-toggle"
                        aria-pressed={trackControlsPlacement === 'bottom'}
                        onClick={() => onToggleTrackControlsPlacement()}
                        className={`w-full px-2 py-1.5 rounded-[6px] flex items-center justify-between transition-colors cursor-pointer ${
                          trackControlsPlacement === 'bottom'
                            ? 'bg-[#57d99f]/20 text-[#57d99f] font-bold'
                            : 'text-[#d4dfd9] hover:bg-white/[0.07]'
                        }`}
                      >
                        <span className="flex items-center gap-1.5">
                          <SlidersHorizontal className="w-3 h-3 shrink-0" />
                          <span>
                            {trackControlsPlacement === 'bottom'
                              ? 'Hybrid Mixer: Bottom Dock'
                              : 'Hybrid Mixer: Timeline Bay'}
                          </span>
                        </span>
                        {trackControlsPlacement === 'bottom' && <Check className="w-3 h-3" />}
                      </button>
                    )}
                    {onToggleSideSpectrum && (
                      <button
                        type="button"
                        data-testid="deck-side-spectrum-btn"
                        aria-pressed={isSpectrumOpen && spectrumPlacement === 'bottom-right'}
                        onClick={() => onToggleSideSpectrum()}
                        className={`w-full px-2 py-1.5 rounded-[6px] flex items-center justify-between transition-colors cursor-pointer ${
                          isSpectrumOpen && spectrumPlacement === 'bottom-right'
                            ? 'bg-[#57d99f]/20 text-[#57d99f] font-bold'
                            : 'text-[#d4dfd9] hover:bg-white/[0.07]'
                        }`}
                      >
                        <span className="flex items-center gap-1.5">
                          <PanelRight className="w-3 h-3 shrink-0" />
                          <span>Side-by-Side Spectrum</span>
                        </span>
                        {isSpectrumOpen && spectrumPlacement === 'bottom-right' && (
                          <Check className="w-3 h-3" />
                        )}
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Collapse / Expand Chevron */}
              <button
                type="button"
                onClick={() => {
                  if (isFullScreen) setIsFullScreen(false);
                  const nextMin = !isMinimized;
                  if (nextMin) {
                    lastManualMinimizeAtRef.current = Date.now();
                  } else {
                    lastExplicitOpenAtRef.current = Date.now();
                  }
                  setIsMinimized(nextMin);
                }}
                className="p-1.5 rounded-[7px] text-[#7e8f86] hover:text-[#57d99f] hover:bg-white/[0.06] transition-colors cursor-pointer shrink-0"
                title={isMinimized ? 'Expand Deck' : 'Minimize Deck'}
                aria-label={isMinimized ? 'Expand Deck' : 'Minimize Deck'}
              >
                {isMinimized ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>

              {activeTab === 'spectrum' && onCloseSpectrum && (
                <button
                  type="button"
                  data-testid="spectrum-close-btn"
                  onClick={() => {
                    onCloseSpectrum();
                    if (selectedTrack) {
                      setActiveTab(
                        isSimplerTrack
                          ? 'simpler'
                          : isDrumTrack
                          ? 'drumlanes'
                          : 'piano'
                      );
                    }
                  }}
                  className="p-1.5 rounded-[7px] text-[#7e8f86] hover:text-rose-400 hover:bg-white/[0.06] transition-colors cursor-pointer shrink-0"
                  title="Close Spectrum Analyzer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Row 2 Contextual Action Bar for Piano Roll / Drum Lanes when docked */}
          {(activeTab === 'piano' || activeTab === 'drumlanes') &&
            !isTabFloating(activeTab) &&
            renderPianoRollContextBar(activeTab)}
        </>
      )}

      {/* Contextual Freehand Sketch Mode Controls Strip (when docked & not floating) */}
      {!showDeckMinimized &&
        isSketchMode &&
        (activeTab === 'piano' || activeTab === 'drumlanes') &&
        !isTabFloating(activeTab) &&
        renderSketchBarStrip()}

      {/* Main Content Area + Universal Floating Windows (single renderTabSurface powers both docked & floating views) */}
      {(() => {
        const renderTabSurface = (
          surfaceTab: BottomDeckTabId,
          isFloatingSurface: boolean
        ): React.ReactNode => {
              if (surfaceTab === 'spectrum' && (!isSpectrumOpen || spectrumPlacement === 'dock' || isFloatingSurface)) {
                return (
                  <SpectrumAnalyzerPanel
                    tracks={allTracks}
                    targetSourceId={spectrumTargetSource}
                    sourceSetting={spectrumSourceSetting}
                    activeTrackId={selectedTrack?.id}
                    onChangeTargetSource={(src) => {
                      onChangeSpectrumTarget?.(src);
                    }}
                    isPlaying={isPlaying}
                    placementMode={spectrumPlacement}
                    onChangePlacementMode={onChangeSpectrumPlacement}
                    showPlacementInRibbon={true}
                  />
                );
              }
              if (surfaceTab === 'equalizer') {
                return renderEqualizerSurface(isFloatingSurface);
              }
              if (!selectedTrack) return null;
              const effectiveIsPlaying = localPreviewState === 'playing' || isPlaying;
              const effectiveBeat = localPreviewState !== 'stopped' ? localPreviewBeat : _currentBeatProp;
              if (surfaceTab === 'letsplay') {
                return (
                  <LetsPlayPianoStage
                    track={selectedTrack}
                    isPlaying={effectiveIsPlaying}
                    isRecording={isRecording}
                    onUpdateTrack={(trackId, updates) => onUpdateTrack?.(trackId, updates)}
                    onLiveRecordNote={onLiveRecordNote}
                    onOpenPianoRoll={() => setActiveTab('piano')}
                  />
                );
              }
              if (surfaceTab === 'instrument' && isKeyInstrumentTrack) {
                return isAetherWaveInstrumentId(selectedTrack.keyInstrumentId) ? (
                  <AetherWaveFaceplate
                    track={selectedTrack}
                    bpm={bpm}
                    isPlaying={effectiveIsPlaying}
                    onUpdateTrack={(trackId, updates) => onUpdateTrack?.(trackId, updates)}
                    onOpenPianoRoll={() => setActiveTab('piano')}
                    lastNoteEvent={lastNoteActivity}
                  />
                ) : isSynthInstrumentId(selectedTrack.keyInstrumentId) ? (
                  <SynthInstrumentFaceplate
                    track={selectedTrack}
                    bpm={bpm}
                    onUpdateTrack={(trackId, updates) => onUpdateTrack?.(trackId, updates)}
                    onOpenPianoRoll={() => setActiveTab('piano')}
                    lastNoteEvent={lastNoteActivity}
                  />
                ) : isOrchestraInstrumentId(selectedTrack.keyInstrumentId) ? (
                  <OrchestraInstrumentFaceplate
                    track={selectedTrack}
                    onUpdateTrack={(trackId, updates) => onUpdateTrack?.(trackId, updates)}
                    onOpenPianoRoll={() => setActiveTab('piano')}
                    lastNoteEvent={lastNoteActivity}
                  />
                ) : isDrumVocalInstrumentId(selectedTrack.keyInstrumentId) ? (
                  <DrumVocalInstrumentFaceplate
                    track={selectedTrack}
                    bpm={bpm}
                    onUpdateTrack={(trackId, updates) => onUpdateTrack?.(trackId, updates)}
                    onOpenPianoRoll={() => setActiveTab('piano')}
                    lastNoteEvent={lastNoteActivity}
                  />
                ) : (
                  <KeyInstrumentFaceplate
                    track={selectedTrack}
                    bpm={bpm}
                    onUpdateTrack={(trackId, updates) => onUpdateTrack?.(trackId, updates)}
                    onOpenPianoRoll={() => setActiveTab('piano')}
                    lastNoteEvent={lastNoteActivity}
                  />
                );
              }
              if (surfaceTab === 'pitcheditor') {
                return (
                  <PitchVocalEditorDeck
                    selectedTrack={selectedTrack}
                    allTracks={allTracks}
                    selectedClipId={
                      pitchEditorClipId ||
                      (selectedTimelineClip?.trackId === selectedTrack.id
                        ? selectedTimelineClip.clipId
                        : null)
                    }
                    bpm={bpm}
                    projectKeyRoot={projectKeyRoot}
                    projectScaleMode={projectScaleMode}
                    isPlaying={effectiveIsPlaying}
                    onUpdateTrack={(trackId, updates) => onUpdateTrack?.(trackId, updates)}
                    onCreateHarmonyTracks={onCreateHarmonyTracks}
                    onExtractBlobsToMidiTrack={onExtractBlobsToMidiTrack}
                    onCommitClipAudio={onCommitPitchEditorClip}
                  />
                );
              }
              if (surfaceTab === 'simpler' && hasWaveformEditorTab) {
                return (
                  <SimplerDeck
                    selectedTrack={selectedTrack}
                    selectedClipId={
                      selectedTimelineClip?.trackId === selectedTrack.id &&
                      selectedTimelineClip.clipKind === 'audio'
                        ? selectedTimelineClip.clipId
                        : null
                    }
                    universalKnobs={universalKnobs}
                    clipDurationBeats={resolvedClipDurationBeats}
                    bpm={bpm}
                    projectKeyRoot={projectKeyRoot}
                    onSyncProjectBpm={onSyncProjectBpmFromClip}
                    onUpdateTrack={(trackId, updates) => onUpdateTrack?.(trackId, updates)}
                    onOpenPianoRoll={() => setActiveTab('piano')}
                  />
                );
              }
              if (surfaceTab === 'drumrack' && isDrumTrack) {
                return (
                  <DrumRackDeck
                    selectedTrack={selectedTrack}
                    drumPads={activePads}
                    onUpdateDrumPads={onUpdateDrumPads}
                    onUpdateTrack={onUpdateTrack}
                    onOpenDrumRoll={() => openTabExplicitly('drumlanes')}
                    isRecording={isRecording}
                    onLiveRecordHit={(pad) => onLiveRecordNote?.(36 + pad.id, 0.25)}
                    onSwitchKit={onSwitchKit}
                    currentKitName={selectedTrack.drumKitName || '808'}
                    projectBpm={bpm}
                    projectKeyRoot={projectKeyRoot}
                    selectedPadId={selectedDrumPadId}
                    onSelectPad={setSelectedDrumPadId}
                  />
                );
              }
              if (surfaceTab === 'sequencer') {
                return (
                  <UltimateSequencerDeck
                    track={selectedTrack}
                    currentBeat={effectiveBeat}
                    isPlaying={effectiveIsPlaying}
                    onUpdateTrack={(updated) => onUpdateTrack?.(selectedTrack.id, updated)}
                    isFloating={isFloatingSurface}
                    onToggleFloating={() => toggleTabFloating('sequencer')}
                    onOpenPianoRollTab={() => openTabExplicitly('piano')}
                    onPushToTimelineMidi={(compiledNotes) => {
                      if (!onUpdateTrack) return;
                      onRecordNotesUndoSnapshot?.(selectedTrack.id, selectedTrack.notes);
                      const maxEnd = compiledNotes.reduce(
                        (m, n) => Math.max(m, n.startBeat + n.durationBeats),
                        4
                      );
                      const nextClip = {
                        id: `mclip_seq_${Date.now()}`,
                        name: `${selectedTrack.name} Pattern`,
                        startBeat: 0,
                        durationBeats: Math.max(4, Math.ceil(maxEnd)),
                        sourceDurationBeats: Math.max(4, Math.ceil(maxEnd)),
                        color: selectedTrack.color,
                      };
                      onUpdateTrack(selectedTrack.id, {
                        notes: compiledNotes,
                        midiClips:
                          selectedTrack.midiClips && selectedTrack.midiClips.length > 0
                            ? selectedTrack.midiClips.map((c, idx) =>
                                idx === 0
                                  ? {
                                      ...c,
                                      durationBeats: Math.max(c.durationBeats, nextClip.durationBeats),
                                      sourceDurationBeats:
                                        c.sourceDurationBeats ??
                                        Math.max(c.durationBeats, nextClip.durationBeats),
                                    }
                                  : c
                              )
                            : [nextClip],
                      });
                      setActiveTab('piano');
                    }}
                  />
                );
              }
              if (surfaceTab === 'fx') {
                return (
                  <MasterFxDeviceStrip
                    chain={selectedTrack.masterFxChain || []}
                    onChangeChain={(nextChain) =>
                      onUpdateTrack?.(selectedTrack.id, { masterFxChain: nextChain })
                    }
                    contextLabel={`${selectedTrack.name} · Track FX Device Strip`}
                    accentColor={selectedTrack.color || '#57d99f'}
                    isPlaying={effectiveIsPlaying}
                    signalLevel={fxLiveSignalLevel}
                    focusedInstanceId={focusedFxInstanceId}
                    onOpenAbleEqPro={
                      onOpenAbleEqPro ? () => onOpenAbleEqPro(selectedTrack.id) : undefined
                    }
                  />
                );
              }
              if (surfaceTab === 'modulators') {
                return (
                  <div className="flex-1 flex flex-col overflow-hidden min-h-0">
                    <div className="flex items-center gap-3 px-3 py-1.5 bg-white/[0.02] border-b border-white/[0.08] overflow-x-auto shrink-0">
                      <span className="text-[8.5px] font-mono font-bold uppercase tracking-wider text-[#92a89c] shrink-0">
                        Mappable Track Targets
                      </span>
                      <RotaryKnob
                        compact
                        label="Vol"
                        value={selectedTrack.volume}
                        min={0}
                        max={1.2}
                        step={0.01}
                        defaultValue={0.85}
                        size={24}
                        color="#57d99f"
                        formatValue={(v) => `${Math.round(v * 100)}%`}
                        testId={`mod-target-vol-${selectedTrack.id}`}
                        modTrackId={selectedTrack.id}
                        modTargetKey="track:volume"
                        onChange={(v) => onUpdateTrack?.(selectedTrack.id, { volume: v })}
                      />
                      <RotaryKnob
                        compact
                        label="Pan"
                        value={selectedTrack.pan}
                        min={-1}
                        max={1}
                        step={0.02}
                        defaultValue={0}
                        size={24}
                        color="#38bdf8"
                        formatValue={(v) =>
                          Math.abs(v) < 0.03 ? 'C' : v < 0 ? `L${Math.round(-v * 50)}` : `R${Math.round(v * 50)}`
                        }
                        testId={`mod-target-pan-${selectedTrack.id}`}
                        modTrackId={selectedTrack.id}
                        modTargetKey="track:pan"
                        onChange={(v) => onUpdateTrack?.(selectedTrack.id, { pan: v })}
                      />
                      <RotaryKnob
                        compact
                        label="Cutoff"
                        value={selectedTrack.fx.filterCutoff}
                        min={80}
                        max={18000}
                        step={20}
                        defaultValue={16000}
                        size={24}
                        color="#57d99f"
                        formatValue={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}`)}
                        testId={`mod-target-cutoff-${selectedTrack.id}`}
                        modTrackId={selectedTrack.id}
                        modTargetKey="fx:filterCutoff"
                        onChange={(v) =>
                          onUpdateTrack?.(selectedTrack.id, { fx: { ...selectedTrack.fx, filterCutoff: v } })
                        }
                      />
                      <RotaryKnob
                        compact
                        label="Res"
                        value={selectedTrack.fx.resonance ?? 1}
                        min={0.1}
                        max={15}
                        step={0.1}
                        defaultValue={1}
                        size={24}
                        color="#9be28f"
                        formatValue={(v) => v.toFixed(1)}
                        testId={`mod-target-res-${selectedTrack.id}`}
                        modTrackId={selectedTrack.id}
                        modTargetKey="fx:resonance"
                        onChange={(v) =>
                          onUpdateTrack?.(selectedTrack.id, { fx: { ...selectedTrack.fx, resonance: v } })
                        }
                      />
                      <RotaryKnob
                        compact
                        label="Drive"
                        value={selectedTrack.fx.drive ?? 0}
                        min={0}
                        max={1}
                        step={0.01}
                        defaultValue={0}
                        size={24}
                        color="#f59e0b"
                        formatValue={(v) => `${Math.round(v * 100)}%`}
                        testId={`mod-target-drive-${selectedTrack.id}`}
                        modTrackId={selectedTrack.id}
                        modTargetKey="fx:drive"
                        onChange={(v) =>
                          onUpdateTrack?.(selectedTrack.id, { fx: { ...selectedTrack.fx, drive: v } })
                        }
                      />
                      <RotaryKnob
                        compact
                        label="Reverb"
                        value={selectedTrack.fx.reverbMix ?? 0}
                        min={0}
                        max={1}
                        step={0.01}
                        defaultValue={0}
                        size={24}
                        color="#57d99f"
                        formatValue={(v) => `${Math.round(v * 100)}%`}
                        testId={`mod-target-reverb-${selectedTrack.id}`}
                        modTrackId={selectedTrack.id}
                        modTargetKey="fx:reverbMix"
                        onChange={(v) =>
                          onUpdateTrack?.(selectedTrack.id, { fx: { ...selectedTrack.fx, reverbMix: v } })
                        }
                      />
                      <RotaryKnob
                        compact
                        label="Delay"
                        value={selectedTrack.fx.delayMix ?? 0}
                        min={0}
                        max={1}
                        step={0.01}
                        defaultValue={0}
                        size={24}
                        color="#c0a9cc"
                        formatValue={(v) => `${Math.round(v * 100)}%`}
                        testId={`mod-target-delay-${selectedTrack.id}`}
                        modTrackId={selectedTrack.id}
                        modTargetKey="fx:delayMix"
                        onChange={(v) =>
                          onUpdateTrack?.(selectedTrack.id, { fx: { ...selectedTrack.fx, delayMix: v } })
                        }
                      />
                      <RotaryKnob
                        compact
                        label="Pitch"
                        value={selectedTrack.fx.pitchSemitones ?? 0}
                        min={-24}
                        max={24}
                        step={1}
                        defaultValue={0}
                        size={24}
                        color="#9be28f"
                        formatValue={(v) => `${v > 0 ? `+${v}` : v}st`}
                        testId={`mod-target-pitch-${selectedTrack.id}`}
                        modTrackId={selectedTrack.id}
                        modTargetKey="fx:pitchSemitones"
                        onChange={(v) =>
                          onUpdateTrack?.(selectedTrack.id, { fx: { ...selectedTrack.fx, pitchSemitones: v } })
                        }
                      />
                    </div>
                    <div className="flex-1 overflow-y-auto">
                      <ModulatorsStrip
                        track={selectedTrack}
                        allTracks={allTracks}
                        onUpdateTrack={(updates) => onUpdateTrack?.(selectedTrack.id, updates)}
                      />
                    </div>
                  </div>
                );
              }
              return (
                <div className="flex-1 flex flex-col overflow-hidden min-h-0">
                  {isFloatingSurface &&
                    (surfaceTab === 'piano' || surfaceTab === 'drumlanes') &&
                    renderPianoRollContextBar(surfaceTab)}
                  {isFloatingSurface &&
                    isSketchMode &&
                    (surfaceTab === 'piano' || surfaceTab === 'drumlanes') &&
                    renderSketchBarStrip()}
                  <div className="flex-1 flex overflow-hidden min-h-0">
                    <div className="relative flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
                      {pianoRollSubView !== 'notes' &&
                      (surfaceTab === 'piano' || surfaceTab === 'drumlanes') &&
                      selectedTrack ? (
                        <PianoRollFullExpressionView
                          mode={pianoRollSubView}
                          track={selectedTrack}
                          universalKnobs={universalKnobs}
                          notes={selectedTrack.notes}
                          selectedNoteId={selectedNoteId}
                          onSelectNote={selectSingleNote}
                          onUpdateNotes={(nextNotes) => {
                            onRecordNotesUndoSnapshot?.(selectedTrack.id, selectedTrack.notes);
                            onUpdateTrack?.(selectedTrack.id, { notes: nextNotes });
                          }}
                          clipEnvelopes={clipEnvelopes}
                          onChangeClipEnvelopes={setClipEnvelopes}
                          editorState={clipEnvelopeEditorState}
                          onChangeEditorState={setClipEnvelopeEditorState}
                          totalBeats={totalBeats}
                          clipDurationBeats={resolvedClipDurationBeats}
                          beatPx={beatPx}
                          scrollLeftPx={scrollLeftPx}
                          onScrollLeftSync={(left) => {
                            setScrollLeftPx(left);
                            if (scrollRef.current) {
                              scrollRef.current.scrollLeft = left;
                            }
                          }}
                        />
                      ) : (
                      <>
                      {(surfaceTab === 'piano' || surfaceTab === 'drumlanes') &&
                        selectedTrack &&
                        (selectedNoteIds.size > 0 || selectedNoteId !== null) &&
                        (() => {
                          const activeSelIds =
                            selectedNoteIds.size > 0
                              ? selectedNoteIds
                              : selectedNoteId
                              ? new Set([selectedNoteId])
                              : new Set<string>();
                          const activeSelectedNotes = selectedTrack.notes.filter((n) =>
                            activeSelIds.has(n.id)
                          );
                          const pillPos = computePianoRollSelectionPillPosition({
                            selectedNotes: activeSelectedNotes,
                            rowPitches:
                              isDrumTrack && surfaceTab === 'drumlanes'
                                ? drumLanes.map((d) => d.pitch)
                                : displayedPitches.map((p) => p.pitch),
                            stepPixelWidth,
                            rowHeight:
                              isDrumTrack && surfaceTab === 'drumlanes'
                                ? drumRowHeight
                                : pianoRowHeight,
                            scrollLeftPx,
                            scrollTopPx,
                            viewportWidthPx,
                            viewportHeightPx,
                            keysGutterPx: 64,
                            rulerHeightPx: 20,
                            pillWidthPx: 290,
                            pillHeightPx: 30,
                          });
                          if (!pillPos) return null;

                          const activeSelCount = activeSelectedNotes.length;
                          const singleSelected =
                            activeSelCount === 1 ? activeSelectedNotes[0] : undefined;
                          const selectionLabel =
                            activeSelCount > 1
                              ? `${activeSelCount} Notes`
                              : singleSelected
                              ? `${formatMidiPitchName(singleSelected.pitch)} · ${singleSelected.durationBeats.toFixed(2)}b`
                              : 'Note';

                          return (
                            <div
                              data-testid="piano-roll-selection-pill"
                              data-placement={pillPos.placement}
                              onMouseDown={(e) => e.stopPropagation()}
                              onClick={(e) => e.stopPropagation()}
                              style={{ left: `${pillPos.leftPx}px`, top: `${pillPos.topPx}px` }}
                              className="absolute z-40 rounded-[10px] liquid-glass-popover border border-[var(--daw-border-strong)] px-2.5 py-1 flex items-center gap-1.5 text-[9.5px] font-mono text-[var(--daw-text-muted)] shadow-[0_12px_28px_rgba(0,0,0,0.48)] whitespace-nowrap"
                            >
                              <span className="px-1.5 py-0.5 rounded-[5px] bg-[var(--daw-selection)] text-[#04121b] font-bold shrink-0 tabular-nums">
                                {selectionLabel}
                              </span>

                              <button
                                type="button"
                                data-testid="piano-roll-copy-btn"
                                onClick={() => {
                                  const activeSel =
                                    selectedNoteIds.size > 0
                                      ? selectedNoteIds
                                      : selectedNoteId
                                      ? new Set([selectedNoteId])
                                      : new Set<string>();
                                  const copied = copyNotesToPianoRollClipboard(
                                    selectedTrack.notes,
                                    activeSel,
                                    selectedTrack.id
                                  );
                                  if (copied) {
                                    setPianoRollClipboard(copied);
                                    setRiffFeedback(
                                      `Copied ${copied.notes.length} note${copied.notes.length > 1 ? 's' : ''} (Ctrl+V in Piano Roll)`
                                    );
                                    window.setTimeout(
                                      () =>
                                        setRiffFeedback((prev) =>
                                          prev?.startsWith('Copied ') ? null : prev
                                        ),
                                      1800
                                    );
                                  }
                                }}
                                className="flex items-center gap-1 px-1.5 py-0.5 rounded-[5px] bg-[var(--daw-control-bg)] hover:bg-[var(--daw-selection)] hover:text-[#04121b] text-[var(--daw-selection)] border border-[var(--daw-control-border)] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                                title="Copy selected notes (Ctrl+C — pastes only into Piano Rolls)"
                              >
                                <Copy className="w-2.5 h-2.5 shrink-0" />
                                <span>Copy</span>
                              </button>

                              <button
                                type="button"
                                data-testid="piano-roll-paste-btn"
                                disabled={!onUpdateTrack || !pianoRollClipboard || pianoRollClipboard.notes.length === 0}
                                onClick={() => {
                                  if (!onUpdateTrack || !pianoRollClipboard) return;
                                  const anchorBeat =
                                    localPreviewState !== 'stopped'
                                      ? localPreviewBeat
                                      : audioEngine.getPlayheadBeat();
                                  const pasted = pastePianoRollClipboard({
                                    existingNotes: selectedTrack.notes,
                                    clipboard: pianoRollClipboard,
                                    targetTrackId: selectedTrack.id,
                                    playheadBeat: anchorBeat,
                                    fallbackStepBeats: noteDuration,
                                  });
                                  if (pasted.pastedIds.length > 0) {
                                    onRecordNotesUndoSnapshot?.(selectedTrack.id, selectedTrack.notes);
                                    if (pasted.pastedEndBeat >= totalBeats - 4) {
                                      setExtraBars(
                                        (prev) =>
                                          prev +
                                          Math.max(
                                            8,
                                            Math.ceil((pasted.pastedEndBeat - totalBeats) / 4) + 4
                                          )
                                      );
                                    }
                                    onUpdateTrack(selectedTrack.id, { notes: pasted.nextNotes });
                                    selectNoteSet(new Set(pasted.pastedIds), pasted.pastedIds[0] ?? null);
                                  }
                                }}
                                className="flex items-center gap-1 px-1.5 py-0.5 rounded-[5px] bg-[var(--daw-control-bg)] hover:bg-white/12 text-[#cfdad4] hover:text-white border border-[var(--daw-control-border)] font-semibold disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer whitespace-nowrap shrink-0"
                                title={
                                  pianoRollClipboard?.notes.length
                                    ? `Paste ${pianoRollClipboard.notes.length} copied note${pianoRollClipboard.notes.length > 1 ? 's' : ''} into Piano Roll (Ctrl+V)`
                                    : 'Copy notes first to paste (Ctrl+V)'
                                }
                              >
                                <ClipboardPaste className="w-2.5 h-2.5 shrink-0" />
                                <span>Paste</span>
                              </button>

                              <button
                                type="button"
                                data-testid="piano-roll-duplicate-btn"
                                disabled={!onUpdateTrack}
                                onClick={() => {
                                  if (!onUpdateTrack) return;
                                  const activeSel =
                                    selectedNoteIds.size > 0
                                      ? selectedNoteIds
                                      : selectedNoteId
                                      ? new Set([selectedNoteId])
                                      : new Set<string>();
                                  if (activeSel.size === 0) return;
                                  const dup = duplicateSelectedNotes(
                                    selectedTrack.notes,
                                    activeSel,
                                    noteDuration
                                  );
                                  if (dup.duplicatedIds.length > 0) {
                                    onRecordNotesUndoSnapshot?.(selectedTrack.id, selectedTrack.notes);
                                    if (dup.maxEndBeat >= totalBeats - 4) {
                                      setExtraBars(
                                        (prev) =>
                                          prev +
                                          Math.max(8, Math.ceil((dup.maxEndBeat - totalBeats) / 4) + 4)
                                      );
                                    }
                                    onUpdateTrack(selectedTrack.id, { notes: dup.nextNotes });
                                    selectNoteSet(new Set(dup.duplicatedIds), dup.duplicatedIds[0] ?? null);
                                  }
                                }}
                                className="flex items-center gap-1 px-1.5 py-0.5 rounded-[5px] bg-[var(--daw-accent-soft)] hover:bg-[var(--daw-accent)] hover:text-[var(--daw-accent-ink)] text-[var(--daw-accent)] border border-[var(--daw-accent-ring)] font-semibold disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer whitespace-nowrap shrink-0"
                                title="Duplicate selected notes (Ctrl+D)"
                              >
                                <CopyPlus className="w-2.5 h-2.5 shrink-0" />
                                <span>Dup</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  const activeSel =
                                    selectedNoteIds.size > 0
                                      ? selectedNoteIds
                                      : selectedNoteId
                                      ? new Set([selectedNoteId])
                                      : new Set<string>();
                                  if (activeSel.size === 0 || !onUpdateTrack) return;
                                  onRecordNotesUndoSnapshot?.(selectedTrack.id, selectedTrack.notes);
                                  onUpdateTrack(selectedTrack.id, {
                                    notes: filterOutNoteIds(selectedTrack.notes, activeSel),
                                  });
                                  selectSingleNote(null);
                                }}
                                className="flex items-center gap-1 px-1.5 py-0.5 rounded-[5px] bg-red-500/15 hover:bg-red-500 text-red-300 hover:text-white border border-red-500/30 font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                                title="Delete selected note(s)"
                              >
                                <Trash2 className="w-2.5 h-2.5 shrink-0" />
                                <span>Del</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => selectSingleNote(null)}
                                className="px-1 py-0.5 rounded text-[var(--daw-text-subtle)] hover:text-white cursor-pointer shrink-0"
                                title="Clear note selection"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          );
                        })()}
                      <div
                        ref={scrollRef}
                        onScroll={handleScrollViewportEvent}
                        data-testid="piano-roll-scroll"
                        data-step-width={stepPixelWidth.toFixed(2)}
                        data-row-height={
                          surfaceTab === 'drumlanes' && isDrumTrack
                            ? drumRowHeight.toFixed(2)
                            : pianoRowHeight.toFixed(2)
                        }
                        onMouseDownCapture={(e) => {
                          const isMiddle = e.button === 1;
                          const isAltLeft = e.button === 0 && e.altKey;
                          if (!isMiddle && !isAltLeft) return;
                          const scroller = scrollRef.current;
                          if (!scroller) return;
                          if (isMiddle) {
                            e.preventDefault();
                            e.stopPropagation();
                          }

                          const startX = e.clientX;
                          const startY = e.clientY;
                          const startLeft = scroller.scrollLeft;
                          const startTop = scroller.scrollTop;
                          let engaged = isMiddle;
                          if (engaged) setIsHandPanning(true);

                          let panRaf: number | null = null;
                          let latestX = startX;
                          let latestY = startY;

                          const flushHandPan = () => {
                            panRaf = null;
                            const el = scrollRef.current;
                            if (!el) return;
                            el.scrollLeft = Math.max(0, startLeft - (latestX - startX));
                            el.scrollTop = Math.max(0, startTop - (latestY - startY));
                          };

                          const onMove = (ev: MouseEvent) => {
                            latestX = ev.clientX;
                            latestY = ev.clientY;
                            if (!engaged && (Math.abs(latestX - startX) >= 4 || Math.abs(latestY - startY) >= 4)) {
                              engaged = true;
                              setIsHandPanning(true);
                            }
                            if (engaged && panRaf === null) {
                              panRaf = requestAnimationFrame(flushHandPan);
                            }
                          };

                          const onUp = () => {
                            if (panRaf !== null) cancelAnimationFrame(panRaf);
                            if (engaged) {
                              suppressNextClickRef.current = true;
                              setTimeout(() => {
                                suppressNextClickRef.current = false;
                              }, 0);
                            }
                            setIsHandPanning(false);
                            window.removeEventListener('mousemove', onMove);
                            window.removeEventListener('mouseup', onUp);
                          };

                          window.addEventListener('mousemove', onMove);
                          window.addEventListener('mouseup', onUp);
                        }}
                        className={`flex-1 overflow-auto bg-transparent relative min-h-0 overscroll-contain scroll-pt-5 ${
                          isHandPanning ? 'cursor-grabbing' : ''
                        }`}
                      >
                        <div
                          className="flex flex-col relative min-h-full"
                          style={{ width: `${64 + totalBeats * 4 * stepPixelWidth}px` }}
                        >
                          <div
                            ref={pianoPlayheadRef}
                            className="absolute top-0 bottom-0 w-[1.5px] bg-[var(--daw-accent)] z-40 pointer-events-none will-change-transform"
                            style={{
                              left: 0,
                              transform: 'translate3d(64px, 0, 0)',
                            }}
                          >
                            <div className="sticky top-0 w-0 h-0 border-l-[4px] border-l-transparent border-r-[4px] border-r-transparent border-t-[6px] border-t-[var(--daw-accent)] -translate-x-[3.25px]" />
                          </div>

                          {isDrumTrack && surfaceTab === 'drumlanes' ? (
                  <>
                    {/* Top Bar Ruler (2D Hold-Drag: Up/Down = Zoom, Left/Right = Slide) */}
                    <div
                      data-testid="piano-roll-ruler"
                      data-step-width={stepPixelWidth.toFixed(2)}
                      onMouseDown={(e) => {
                        if (e.button !== 0 || e.altKey) return;
                        const scroller = scrollRef.current;
                        if (!scroller) return;
                        const rect = scroller.getBoundingClientRect();
                        const pointerGridX = e.clientX - rect.left - 64;
                        if (pointerGridX < 0) return;
                        const anchorBeat = Math.max(
                          0,
                          (scroller.scrollLeft + pointerGridX) / Math.max(1, stepPixelWidth * 4)
                        );
                        setRulerDrag({
                          startX: e.clientX,
                          startY: e.clientY,
                          startStepPx: stepPixelWidth,
                          anchorBeat,
                          pointerGridX,
                          hasDragged: false,
                        });
                      }}
                      className={`h-5 flex items-center sticky top-0 z-30 bg-[var(--daw-surface)]/80 border-b border-white/[0.1] text-[9px] font-mono text-[#6c7d74] shrink-0 select-none ${
                        rulerDrag?.hasDragged ? 'cursor-grabbing' : 'cursor-move'
                      }`}
                      style={{ width: `${64 + totalBeats * 4 * stepPixelWidth}px` }}
                      title="Hold & drag up/down to zoom • Hold & drag left/right to slide smoothly"
                    >
                      <div className="w-16 h-full flex items-center shrink-0 sticky left-0 z-40 bg-[var(--daw-surface-alt)]/85 px-2 font-bold text-[#8e9e95] border-r border-white/[0.1] cursor-default">
                        Pad
                      </div>
                      <div className="relative h-full shrink-0" style={{ width: `${totalBeats * beatPx}px` }}>
                        {Array.from({ length: Math.max(0, visBeatIntEnd - visBeatIntStart + 1) }).map((_, idx) => {
                          const beatIdx = visBeatIntStart + idx;
                          const barNum = Math.floor(beatIdx / 4) + 1;
                          const quarter = (beatIdx % 4) + 1;
                          const isBarStart = quarter === 1;
                          const showSubLabel = beatPx >= 44;

                          return (
                            <div
                              key={beatIdx}
                              className={`absolute top-0 bottom-0 flex items-center pl-1 border-r overflow-hidden ${
                                isBarStart
                                  ? 'border-white/[0.14] text-[#57d99f] font-bold bg-white/[0.04]'
                                  : 'border-white/[0.05] text-[#6c7d74]'
                              }`}
                              style={{ left: `${beatIdx * beatPx}px`, width: `${beatPx}px` }}
                            >
                              {isBarStart ? `${barNum}.1` : showSubLabel ? `.${quarter}` : ''}
                              {beatPx >= 64 &&
                                [1, 2, 3].map((q) => (
                                  <span
                                    key={q}
                                    aria-hidden="true"
                                    className={`absolute bottom-0 w-px bg-white/20 pointer-events-none ${
                                      q === 2 ? 'h-[4px]' : 'h-[2.5px]'
                                    }`}
                                    style={{ left: `${q * 25}%` }}
                                  />
                                ))}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Drum Pad Lanes (Pad 15 down to Pad 0) wrapped for Freehand Sketch, Marquee Highlight & Right-Click Swipe Erase */}
                    <div
                      ref={rowsContainerRef}
                      data-testid="piano-roll-drum-rows"
                      onMouseDown={(e) => {
                        if (isSketchMode) startFreehandSketchStroke(e, 'drum');
                        else handleNormalModeRowsMouseDown(e, 'drum');
                      }}
                      onMouseMove={(e) => handleRowsMouseMove(e, 'drum', drumLanes.length)}
                      onMouseLeave={handleRowsMouseLeave}
                      onContextMenu={(e) => {
                        if (isSketchMode || suppressNextContextMenuRef.current) {
                          e.preventDefault();
                        }
                      }}
                      className={`relative flex flex-col shrink-0 ${
                        isSketchMode ? 'cursor-crosshair' : ''
                      }`}
                    >
                      {marqueeBox && marqueeBox.mode === 'drum' && (
                        <div
                          data-testid="piano-roll-marquee-box"
                          className="absolute pointer-events-none z-35 rounded-[2px] bg-[var(--daw-selection-soft)] daw-selection-glow"
                          style={{
                            left: `${64 + Math.min(marqueeBox.x1, marqueeBox.x2)}px`,
                            top: `${Math.min(marqueeBox.y1, marqueeBox.y2)}px`,
                            width: `${Math.max(2, Math.abs(marqueeBox.x2 - marqueeBox.x1))}px`,
                            height: `${Math.max(2, Math.abs(marqueeBox.y2 - marqueeBox.y1))}px`,
                          }}
                        >
                          <AnimatedSelectionTrace
                            variant="marquee"
                            radiusPx={2}
                            color="var(--daw-selection)"
                          />
                        </div>
                      )}
                      {/* GPU-Composited Precision Crosshair & Step Preview Guide (Zero Glow, Instant Zoom-Locked Snap) */}
                      <div
                        ref={cursorGuideBandRef}
                        data-testid="piano-roll-cursor-band"
                        className="absolute top-0 left-16 right-0 pointer-events-none z-10 bg-[var(--daw-accent)]/[0.03] border-y border-[var(--daw-accent)]/18 will-change-transform"
                        style={{ opacity: 0, transition: 'opacity 100ms ease' }}
                      />
                      <div
                        ref={cursorGuideStepRef}
                        data-testid="piano-roll-step-preview"
                        className="absolute top-0 left-0 pointer-events-none z-15 rounded-[2px] border border-[var(--daw-accent)]/45 bg-[var(--daw-accent)]/[0.07] will-change-transform"
                        style={{ opacity: 0, transition: 'opacity 100ms ease' }}
                      />
                      <div
                        ref={cursorGuideVRef}
                        data-testid="piano-roll-cursor-guide"
                        className="absolute top-0 bottom-0 left-0 w-px bg-[var(--daw-accent)]/45 pointer-events-none z-15 will-change-transform"
                        style={{ opacity: 0, transition: 'opacity 100ms ease' }}
                      />
                      {/* Live Freehand Sketch / Swipe-Erase SVG Trail Overlay (Drum Lanes) */}
                      {activeSketchPreview && activeSketchPreview.mode === 'drum' && (() => {
                        const isErase = activeSketchPreview.action === 'erase';
                        const trailD = activeSketchPreview.isShiftRamp
                          ? `M ${activeSketchPreview.anchorX.toFixed(1)} ${activeSketchPreview.anchorY.toFixed(1)} L ${activeSketchPreview.curX.toFixed(1)} ${activeSketchPreview.curY.toFixed(1)}`
                          : buildFreehandTrailSvgPath(activeSketchPreview.trailPoints);
                        const hudLeft = Math.max(
                          8,
                          Math.min(totalBeats * 4 * stepPixelWidth - 190, activeSketchPreview.curX + 14)
                        );
                        const hudTop = Math.max(
                          4,
                          Math.min(drumLanes.length * drumRowHeight - 26, activeSketchPreview.curY - 12)
                        );
                        return (
                          <div
                            data-testid={isErase ? 'sketch-erase-overlay' : 'sketch-trail-overlay'}
                            className="absolute top-0 bottom-0 right-0 left-[64px] pointer-events-none z-25 overflow-visible"
                          >
                            <svg className="w-full h-full overflow-visible">
                              <path
                                d={trailD}
                                fill="none"
                                stroke={isErase ? '#fb7185' : 'var(--daw-accent)'}
                                strokeWidth={isErase ? '2.5' : '2'}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeDasharray={activeSketchPreview.isShiftRamp ? '5 4' : undefined}
                              />
                              <circle
                                cx={activeSketchPreview.curX}
                                cy={activeSketchPreview.curY}
                                r="4"
                                fill={isErase ? '#fb7185' : 'var(--daw-accent)'}
                                stroke="#0d1310"
                                strokeWidth="1.5"
                              />
                            </svg>
                            <div
                              className={`absolute px-2 py-0.5 rounded bg-[#0e1311]/92 text-[9.5px] font-mono text-[#e6ece9] shadow-lg whitespace-nowrap border ${
                                isErase ? 'border-rose-400/70' : 'border-[var(--daw-accent)]/60'
                              }`}
                              style={{ left: `${hudLeft}px`, top: `${hudTop}px` }}
                            >
                              {isErase
                                ? `Erase Swipe · ${activeSketchPreview.erasedCount} removed`
                                : `${activeSketchPreview.isShiftRamp ? 'Shift Ramp' : 'Freehand'} · ${activeSketchPreview.generatedCount} hits · ${sketchArticulation === 'legato' ? 'Legato' : 'Chopped'}`}
                            </div>
                          </div>
                        );
                      })()}

                    {drumLanes.map(({ pad, pitch, name, color, key }) => {
                      const rowNotes = notesByExactPitch.get(pitch) || [];
                      const rowGhosts = ghostsByExactPitch.get(pitch) || [];
                      const laneGridBg = buildPianoRollGridBackground({
                        stepPixelWidth,
                        noteDuration: effectiveGrid.visualDuration,
                        variant: 'drum',
                        omitVerticalLines: true,
                        baseColor: 'transparent',
                      });

                      return (
                        <div
                          key={pad.id}
                          className="flex border-b border-white/[0.04] hover:brightness-110 group shrink-0"
                          style={{ height: `${drumRowHeight}px` }}
                        >
                          {/* Sticky Left Pad Trigger + Pad/Slicer/Choke Inspect Button */}
                          <div
                            className="w-16 h-full sticky left-0 z-25 flex items-center justify-between gap-0.5 px-1 text-[9px] font-mono border-r border-white/[0.1] bg-[var(--daw-surface)]/78 hover:brightness-125 text-[#cfdad4] transition-colors shrink-0"
                            style={{ borderLeft: `3px solid ${color}` }}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedDrumPadId(pad.id);
                                void handleAuditionPad(pad);
                              }}
                              onDoubleClick={() => {
                                setSelectedDrumPadId(pad.id);
                                if (!isPinned) openTabExplicitly('drumrack');
                              }}
                              className="flex items-center gap-1 min-w-0 flex-1 text-left cursor-pointer"
                              title={`Click to audition ${name} (${key}) • Double-click for Pad/Slicer/Choke controls`}
                            >
                              <span style={{ color }} className="shrink-0">
                                <DrumPadSymbolIcon
                                  symbolId={resolveDrumPadSymbolId(pad)}
                                  className="w-2.5 h-2.5 shrink-0"
                                />
                              </span>
                              <span className="truncate">{name}</span>
                            </button>
                            <button
                              type="button"
                              data-testid={`drum-lane-inspect-pad-${pad.id}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedDrumPadId(pad.id);
                                openTabExplicitly('drumrack');
                              }}
                              aria-label={`Inspect ${name} pad, slicer, and choke controls`}
                              title={`Open Pad / Slicer / Choke controls for ${name}`}
                              className="hidden group-hover:flex w-3.5 h-3.5 items-center justify-center rounded bg-white/[0.08] hover:bg-[var(--daw-accent)] hover:text-[var(--daw-accent-ink)] text-[#8ea096] shrink-0 cursor-pointer"
                            >
                              <SlidersHorizontal className="w-2.5 h-2.5" />
                            </button>
                          </div>

                          {/* GPU-Composited Step Grid + Interactive Notes for this Drum Lane */}
                          <div
                            className={`flex-1 relative ${isSketchMode ? 'cursor-crosshair' : 'cursor-pointer'}`}
                            style={laneGridBg}
                            onClick={(e) => {
                              if (isSketchMode || suppressNextClickRef.current) return;
                              const rect = e.currentTarget.getBoundingClientRect();
                              const beatPos = computePianoRollBeatFromOffset({
                                offsetPx: e.clientX - rect.left,
                                stepPixelWidth,
                                noteDuration: effectiveGrid.snapStepBeats,
                                snapEnabled: isGridSnapEnabled,
                              });
                              void handleCellClick(pitch, beatPos, pad, e.altKey);
                            }}
                            title={
                              isSketchMode
                                ? `${name} • Drag to paint live freehand hits · Right-drag to swipe erase`
                                : `${name} • Click to place drum hit (Ctrl+Wheel zoom, Middle/Alt+drag pan)`
                            }
                          >
                            {/* Ghost Drum Hits from other tracks — Click to focus track cleanly */}
                            {showGhostNotes &&
                              rowGhosts.map((gn) => {
                                const leftPx = (gn.note.startBeat / 0.25) * stepPixelWidth;
                                const widthPx = Math.max(
                                  Math.max(4, stepPixelWidth - 2),
                                  (gn.note.durationBeats / 0.25) * stepPixelWidth - 2
                                );
                                return (
                                  <div
                                    key={`ghost_${gn.trackId}_${gn.note.id}`}
                                    data-testid={`ghost-note-${gn.trackId}-${gn.note.id}`}
                                    onMouseDown={(e) => {
                                      if (e.button === 0 && !isSketchMode) e.stopPropagation();
                                    }}
                                    onClick={(e) => {
                                      if (isSketchMode || !onSelectTrack) return;
                                      e.stopPropagation();
                                      preserveViewportOnTrackSwitchRef.current = true;
                                      onSelectTrack(gn.trackId);
                                    }}
                                    title={`Ghost: ${gn.trackName} — Click to switch & edit this clip`}
                                    className="absolute top-1 bottom-1 rounded-xs pointer-events-auto cursor-pointer hover:brightness-125 z-10 flex items-center px-1"
                                    style={{
                                      left: `${leftPx}px`,
                                      width: `${widthPx}px`,
                                      backgroundColor: `${gn.color}28`,
                                      border: `1px dashed ${gn.color}90`,
                                    }}
                                  >
                                    <span className="text-[7px] font-mono text-white/50 truncate pointer-events-none">
                                      {gn.trackName}
                                    </span>
                                  </div>
                                );
                              })}

                            {/* Sequenced Drum Note Hits for this lane */}
                            {rowNotes.map((note) => {
                              const leftPx = (note.startBeat / 0.25) * stepPixelWidth;
                              const widthPx = Math.max(
                                5,
                                (note.durationBeats / 0.25) * stepPixelWidth
                              );
                              const isSelected = selectedNoteId === note.id || selectedNoteIds.has(note.id);
                              const vel = clampVelocity(note.velocity);
                              const velOpacity = 0.62 + 0.38 * (vel / 127);

                              return (
                                <div
                                  key={note.id}
                                  data-testid={`drum-note-${note.id}`}
                                  data-selected={isSelected ? 'true' : 'false'}
                                  data-velocity={vel}
                                  onMouseDown={(e) => {
                                    if (isSketchMode || e.button !== 0 || e.altKey) return;
                                    e.stopPropagation();
                                    noteClickOriginRef.current = { x: e.clientX, y: e.clientY };
                                    if (pianoToolMode === 'chop' && selectedTrack && onUpdateTrack) {
                                      const parentRect = e.currentTarget.parentElement?.getBoundingClientRect();
                                      if (parentRect) {
                                        const rawBeat = computePianoRollBeatFromOffset({
                                          offsetPx: e.clientX - parentRect.left,
                                          stepPixelWidth,
                                          noteDuration: effectiveGrid.snapStepBeats,
                                          snapEnabled: isGridSnapEnabled,
                                        });
                                        const cutBeat =
                                          rawBeat > note.startBeat + 0.02 &&
                                          rawBeat < note.startBeat + note.durationBeats - 0.02
                                            ? rawBeat
                                            : note.startBeat + note.durationBeats * 0.5;
                                        onRecordNotesUndoSnapshot?.(selectedTrack.id, selectedTrack.notes);
                                        onUpdateTrack(selectedTrack.id, {
                                          notes: chopNoteAtBeat(selectedTrack.notes, note.id, cutBeat),
                                        });
                                      }
                                      return;
                                    }
                                    const inMulti = selectedNoteIds.has(note.id) && selectedNoteIds.size > 1;
                                    if (e.shiftKey) {
                                      const next = new Set(selectedNoteIds);
                                      if (selectedNoteId) next.add(selectedNoteId);
                                      if (next.has(note.id)) next.delete(note.id);
                                      else next.add(note.id);
                                      selectNoteSet(next, next.has(note.id) ? note.id : undefined);
                                    } else if (!inMulti) {
                                      selectSingleNote(note.id);
                                    } else {
                                      setSelectedNoteId(note.id);
                                    }
                                    const batchSnapshots =
                                      inMulti && selectedTrack
                                        ? selectedTrack.notes
                                            .filter((sn) => selectedNoteIds.has(sn.id))
                                            .map((sn) => ({ id: sn.id, startBeat: sn.startBeat, pitch: sn.pitch }))
                                        : undefined;
                                    setDraggingNote({
                                      noteId: note.id,
                                      initialStartBeat: note.startBeat,
                                      initialPitch: note.pitch,
                                      startX: e.clientX,
                                      startY: e.clientY,
                                      batchSnapshots,
                                    });
                                  }}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (!e.shiftKey && !(selectedNoteIds.has(note.id) && selectedNoteIds.size > 1)) {
                                      selectSingleNote(note.id);
                                    }
                                  }}
                                  onDoubleClick={(e) => {
                                    e.stopPropagation();
                                    if (pianoToolMode === 'chop') return;
                                    onDeleteNote(note.id);
                                    if (selectedNoteId === note.id || selectedNoteIds.has(note.id)) {
                                      const next = new Set(selectedNoteIds);
                                      next.delete(note.id);
                                      selectNoteSet(next);
                                    }
                                  }}
                                  onContextMenu={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    if (isSketchMode || suppressNextContextMenuRef.current) return;
                                    if (!selectedNoteIds.has(note.id)) {
                                      selectSingleNote(note.id);
                                    }
                                    setNoteContextMenu({
                                      x: e.clientX,
                                      y: e.clientY,
                                      noteId: note.id,
                                      isDrum: true,
                                    });
                                  }}
                                  className={`group/note piano-note-chip absolute top-[1px] bottom-[1px] rounded-[4px] flex items-center justify-between z-20 border ${
                                    isSelected
                                      ? 'border-white/90 z-30'
                                      : 'border-white/25 border-t-white/45 border-b-black/35'
                                  } cursor-grab active:cursor-grabbing`}
                                  style={{
                                    left: `${leftPx}px`,
                                    width: `${widthPx}px`,
                                    backgroundColor: color,
                                    opacity: isSelected ? 1 : velOpacity,
                                  }}
                                  title={`${name} • Vel ${vel} • Double-click or Right-click to delete. Drag edges to resize.`}
                                >
                                  {isSelected && (
                                    <AnimatedSelectionTrace
                                      variant="note"
                                      radiusPx={4}
                                      color="var(--daw-selection)"
                                    />
                                  )}
                                  {resizingNote?.noteId === note.id &&
                                    note.originalDurationBeats &&
                                    note.originalDurationBeats > note.durationBeats + 0.02 && (
                                      <div
                                        aria-hidden="true"
                                        className="absolute top-0 bottom-0 left-0 rounded-[4px] border border-dashed border-white/50 pointer-events-none"
                                        style={{
                                          width: `${Math.max(
                                            widthPx,
                                            note.originalDurationBeats * stepPixelWidth * 4
                                          )}px`,
                                        }}
                                      />
                                    )}
                                  {/* Left Edge Drag Handle to resize note start */}
                                  <div
                                    onMouseDown={(e) => {
                                      if (e.button !== 0 || e.altKey) return;
                                      e.stopPropagation();
                                      setSelectedNoteId(note.id);
                                      setResizingNote({
                                        noteId: note.id,
                                        startBeat: note.startBeat,
                                        initialDur: note.durationBeats,
                                        initialOriginalDurationBeats: note.originalDurationBeats,
                                        startX: e.clientX,
                                        edge: 'left',
                                      });
                                    }}
                                    className="w-1.5 h-full cursor-ew-resize hover:bg-white/25 active:bg-white/40 rounded-l-[3px] flex items-center justify-center shrink-0"
                                    title="Drag left edge to resize note start"
                                  >
                                    <div className="w-[1.5px] h-2 bg-stone-950/45 rounded-full opacity-0 group-hover/note:opacity-100 transition-opacity" />
                                  </div>

                                  <span className="text-[7.5px] font-bold text-stone-950/90 truncate select-none px-0.5 pointer-events-none">
                                    {key}
                                  </span>

                                  {/* Right Edge Drag Handle to resize note end */}
                                  <div
                                    onMouseDown={(e) => {
                                      if (e.button !== 0 || e.altKey) return;
                                      e.stopPropagation();
                                      setSelectedNoteId(note.id);
                                      setResizingNote({
                                        noteId: note.id,
                                        startBeat: note.startBeat,
                                        initialDur: note.durationBeats,
                                        initialOriginalDurationBeats: note.originalDurationBeats,
                                        startX: e.clientX,
                                        edge: 'right',
                                      });
                                    }}
                                    className="w-2 h-full cursor-ew-resize hover:bg-white/25 active:bg-white/40 rounded-r-[3px] flex items-center justify-center shrink-0"
                                    title="Drag right edge to resize note length"
                                  >
                                    <div className="w-[1.5px] h-2 bg-stone-950/45 rounded-full opacity-0 group-hover/note:opacity-100 transition-opacity" />
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                    {/* Crisp Front Vertical Gridlines — always rendered in front of drum hits & selection glows */}
                    <div
                      data-testid="piano-roll-front-grid"
                      className="absolute top-0 bottom-0 left-16 right-0 pointer-events-none z-[38]"
                      style={buildPianoRollGridBackground({
                        stepPixelWidth,
                        noteDuration: effectiveGrid.visualDuration,
                        variant: 'drum',
                        barColor: 'rgba(255, 255, 255, 0.14)',
                        beatColor: 'rgba(255, 255, 255, 0.06)',
                        subColor: 'rgba(255, 255, 255, 0.025)',
                        baseColor: 'transparent',
                      })}
                    />
                    </div>
                    {/* Seamless bottom grid filler when deck height exceeds 16 drum lanes */}
                    <div className="flex flex-1 min-h-0">
                      <div className="w-16 sticky left-0 z-25 bg-[var(--daw-surface)]/78 border-r border-white/[0.1] shrink-0" />
                      <div
                        className="flex-1"
                        style={buildPianoRollGridBackground({
                          stepPixelWidth,
                          noteDuration: effectiveGrid.visualDuration,
                          variant: 'drum',
                          barColor: 'rgba(255, 255, 255, 0.14)',
                          beatColor: 'rgba(255, 255, 255, 0.06)',
                          subColor: 'rgba(255, 255, 255, 0.025)',
                          baseColor: 'transparent',
                        })}
                      />
                    </div>
                  </>
                ) : (
                  /* Chromatic Piano Roll (Traditional Black & White Piano Keys) */
                  <>
                    {/* Endless Time Bar Ruler across the top (2D Hold-Drag: Up/Down = Zoom, Left/Right = Slide) */}
                    <div
                      data-testid="piano-roll-ruler"
                      data-step-width={stepPixelWidth.toFixed(2)}
                      onMouseDown={(e) => {
                        if (e.button !== 0 || e.altKey) return;
                        const scroller = scrollRef.current;
                        if (!scroller) return;
                        const rect = scroller.getBoundingClientRect();
                        const pointerGridX = e.clientX - rect.left - 64;
                        if (pointerGridX < 0) return;
                        const anchorBeat = Math.max(
                          0,
                          (scroller.scrollLeft + pointerGridX) / Math.max(1, stepPixelWidth * 4)
                        );
                        setRulerDrag({
                          startX: e.clientX,
                          startY: e.clientY,
                          startStepPx: stepPixelWidth,
                          anchorBeat,
                          pointerGridX,
                          hasDragged: false,
                        });
                      }}
                      className={`h-5 flex items-center sticky top-0 z-30 bg-[var(--daw-surface)]/80 border-b border-white/[0.1] text-[9px] font-mono text-[#6c7d74] shrink-0 select-none ${
                        rulerDrag?.hasDragged ? 'cursor-grabbing' : 'cursor-move'
                      }`}
                      style={{ width: `${64 + totalBeats * 4 * stepPixelWidth}px` }}
                      title="Hold & drag up/down to zoom • Hold & drag left/right to slide smoothly"
                    >
                      <div className="w-16 h-full flex items-center shrink-0 sticky left-0 z-40 bg-[var(--daw-surface-alt)]/85 px-2 font-bold text-[#8e9e95] border-r border-white/[0.1] cursor-default">
                        Keys
                      </div>
                      <div className="relative h-full shrink-0" style={{ width: `${totalBeats * beatPx}px` }}>
                        {Array.from({ length: Math.max(0, visBeatIntEnd - visBeatIntStart + 1) }).map((_, idx) => {
                          const beatIdx = visBeatIntStart + idx;
                          const barNum = Math.floor(beatIdx / 4) + 1;
                          const quarter = (beatIdx % 4) + 1;
                          const isBarStart = quarter === 1;
                          const showSubLabel = beatPx >= 44;

                          return (
                            <div
                              key={beatIdx}
                              className={`absolute top-0 bottom-0 flex items-center pl-1 border-r overflow-hidden ${
                                isBarStart
                                  ? 'border-white/[0.14] text-[#57d99f] font-bold bg-white/[0.04]'
                                  : 'border-white/[0.05] text-[#6c7d74]'
                              }`}
                              style={{ left: `${beatIdx * beatPx}px`, width: `${beatPx}px` }}
                            >
                              {isBarStart ? `${barNum}.1` : showSubLabel ? `.${quarter}` : ''}
                              {beatPx >= 64 &&
                                [1, 2, 3].map((q) => (
                                  <span
                                    key={q}
                                    aria-hidden="true"
                                    className={`absolute bottom-0 w-px bg-white/20 pointer-events-none ${
                                      q === 2 ? 'h-[4px]' : 'h-[2.5px]'
                                    }`}
                                    style={{ left: `${q * 25}%` }}
                                  />
                                ))}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Chromatic Piano Key Rows (96 down to 24 or Folded) wrapped for Freehand Sketch, Marquee Highlight & Right-Click Swipe Erase */}
                    <div
                      ref={rowsContainerRef}
                      data-testid="piano-roll-chromatic-rows"
                      onMouseDown={(e) => {
                        if (isSketchMode) startFreehandSketchStroke(e, 'chromatic');
                        else handleNormalModeRowsMouseDown(e, 'chromatic');
                      }}
                      onMouseMove={(e) => handleRowsMouseMove(e, 'chromatic', displayedPitches.length)}
                      onMouseLeave={handleRowsMouseLeave}
                      onContextMenu={(e) => {
                        if (isSketchMode || suppressNextContextMenuRef.current) {
                          e.preventDefault();
                        }
                      }}
                      className={`relative flex flex-col shrink-0 ${
                        isSketchMode ? 'cursor-crosshair' : ''
                      }`}
                    >
                      {marqueeBox && marqueeBox.mode === 'chromatic' && (
                        <div
                          data-testid="piano-roll-marquee-box"
                          className="absolute pointer-events-none z-35 rounded-[2px] bg-[var(--daw-selection-soft)] daw-selection-glow"
                          style={{
                            left: `${64 + Math.min(marqueeBox.x1, marqueeBox.x2)}px`,
                            top: `${Math.min(marqueeBox.y1, marqueeBox.y2)}px`,
                            width: `${Math.max(2, Math.abs(marqueeBox.x2 - marqueeBox.x1))}px`,
                            height: `${Math.max(2, Math.abs(marqueeBox.y2 - marqueeBox.y1))}px`,
                          }}
                        >
                          <AnimatedSelectionTrace
                            variant="marquee"
                            radiusPx={2}
                            color="var(--daw-selection)"
                          />
                        </div>
                      )}
                      {/* GPU-Composited Precision Crosshair & Step Preview Guide (Zero Glow, Instant Zoom-Locked Snap) */}
                      <div
                        ref={cursorGuideBandRef}
                        data-testid="piano-roll-cursor-band"
                        className="absolute top-0 left-16 right-0 pointer-events-none z-10 bg-[var(--daw-accent)]/[0.03] border-y border-[var(--daw-accent)]/18 will-change-transform"
                        style={{ opacity: 0, transition: 'opacity 100ms ease' }}
                      />
                      <div
                        ref={cursorGuideStepRef}
                        data-testid="piano-roll-step-preview"
                        className="absolute top-0 left-0 pointer-events-none z-15 rounded-[2px] border border-[var(--daw-accent)]/45 bg-[var(--daw-accent)]/[0.07] will-change-transform"
                        style={{ opacity: 0, transition: 'opacity 100ms ease' }}
                      />
                      <div
                        ref={cursorGuideVRef}
                        data-testid="piano-roll-cursor-guide"
                        className="absolute top-0 bottom-0 left-0 w-px bg-[var(--daw-accent)]/45 pointer-events-none z-15 will-change-transform"
                        style={{ opacity: 0, transition: 'opacity 100ms ease' }}
                      />
                      {/* Live Freehand Sketch / Swipe-Erase SVG Trail Overlay (Chromatic Piano Roll) */}
                      {activeSketchPreview && activeSketchPreview.mode === 'chromatic' && (() => {
                        const isErase = activeSketchPreview.action === 'erase';
                        const trailD = activeSketchPreview.isShiftRamp
                          ? `M ${activeSketchPreview.anchorX.toFixed(1)} ${activeSketchPreview.anchorY.toFixed(1)} L ${activeSketchPreview.curX.toFixed(1)} ${activeSketchPreview.curY.toFixed(1)}`
                          : buildFreehandTrailSvgPath(activeSketchPreview.trailPoints);
                        const hudLeft = Math.max(
                          8,
                          Math.min(totalBeats * 4 * stepPixelWidth - 230, activeSketchPreview.curX + 14)
                        );
                        const hudTop = Math.max(
                          4,
                          Math.min(displayedPitches.length * pianoRowHeight - 28, activeSketchPreview.curY - 14)
                        );
                        const scaleLabel =
                          sketchPitchMode === 'scale'
                            ? `${NOTE_ROOT_NAMES[sketchRootSemitone]} ${MUSICAL_SCALES.find((s) => s.id === sketchScaleId)?.name ?? ''}`
                            : sketchPitchMode === 'microtonal'
                            ? 'Micro-tonal'
                            : 'Chromatic';
                        return (
                          <div
                            data-testid={isErase ? 'sketch-erase-overlay' : 'sketch-trail-overlay'}
                            className="absolute top-0 bottom-0 right-0 left-[64px] pointer-events-none z-25 overflow-visible"
                          >
                            <svg className="w-full h-full overflow-visible">
                              <path
                                d={trailD}
                                fill="none"
                                stroke={isErase ? '#fb7185' : 'var(--daw-accent)'}
                                strokeWidth={isErase ? '2.5' : '2'}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeDasharray={activeSketchPreview.isShiftRamp ? '5 4' : undefined}
                              />
                              <circle
                                cx={activeSketchPreview.curX}
                                cy={activeSketchPreview.curY}
                                r="4"
                                fill={isErase ? '#fb7185' : 'var(--daw-accent)'}
                                stroke="#0d1310"
                                strokeWidth="1.5"
                              />
                            </svg>
                            <div
                              className={`absolute px-2 py-0.5 rounded bg-[#0e1311]/92 text-[9.5px] font-mono text-[#e6ece9] whitespace-nowrap border ${
                                isErase ? 'border-rose-400/70' : 'border-[var(--daw-accent)]/60'
                              }`}
                              style={{ left: `${hudLeft}px`, top: `${hudTop}px` }}
                            >
                              {isErase
                                ? `Erase Swipe · ${activeSketchPreview.erasedCount} removed`
                                : `${activeSketchPreview.isShiftRamp ? 'Shift Ramp' : 'Sketch'} · ${formatMidiPitchName(activeSketchPreview.currentPitch)} · ${activeSketchPreview.generatedCount} notes · ${scaleLabel} · ${sketchArticulation === 'legato' ? 'Legato' : 'Chopped'}`}
                            </div>
                          </div>
                        );
                      })()}

                    {visibleChromaticRange.topSpacerPx > 0 && (
                      <div
                        aria-hidden="true"
                        className="shrink-0 pointer-events-none"
                        style={{ height: `${visibleChromaticRange.topSpacerPx}px` }}
                      />
                    )}
                    {displayedPitches
                      .slice(visibleChromaticRange.startIndex, visibleChromaticRange.endIndex + 1)
                      .map((k) => {
                      const isC = k.name.startsWith('C') && !k.isBlack;
                      const showScaleTint =
                        (isScaleLockEnabled || (isSketchMode && sketchPitchMode === 'scale')) &&
                        isPitchInMusicalScale(k.pitch, sketchRootSemitone, sketchScaleId);
                      const keyGridBg = buildPianoRollGridBackground({
                        stepPixelWidth,
                        noteDuration: effectiveGrid.visualDuration,
                        variant: 'chromatic',
                        omitVerticalLines: true,
                        isBlackKey: k.isBlack,
                        isCKey: isC,
                        baseColor: showScaleTint
                          ? 'rgba(87, 217, 159, 0.065)'
                          : k.isBlack
                          ? 'var(--daw-piano-row-black)'
                          : isC
                          ? 'var(--daw-piano-row-c)'
                          : 'var(--daw-piano-row-white)',
                      });
                      const rowGhosts = ghostsByChromaticPitch.get(k.pitch) || [];
                      const rowNotes = notesByChromaticPitch.get(k.pitch) || [];

                      return (
                        <div
                          key={k.pitch}
                          data-piano-pitch={k.pitch}
                          className={`flex border-b border-white/[0.04] group shrink-0 ${
                            isC ? 'border-b-white/[0.09]' : ''
                          }`}
                          style={{ height: `${pianoRowHeight}px` }}
                        >
                          {/* Realistic Acoustic Ivory & 3D Ebony Piano Key */}
                          <div className="w-16 h-full sticky left-0 z-25 flex items-center shrink-0 border-r border-white/[0.1] bg-[var(--daw-surface)]/78">
                            <button
                              type="button"
                              data-testid={`piano-key-${k.pitch}`}
                              onPointerDown={(e) => {
                                if (e.button !== 0) return;
                                e.preventDefault();
                                void handleKeyPressDown(k.pitch);
                              }}
                              onPointerUp={() => handleKeyPressUp(k.pitch)}
                              onPointerLeave={() => handleKeyPressUp(k.pitch)}
                              onPointerCancel={() => handleKeyPressUp(k.pitch)}
                              onKeyDown={(e) => {
                                if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) {
                                  e.preventDefault();
                                  void handleAuditionKey(k.pitch);
                                }
                              }}
                              className={`w-full h-full flex items-center justify-between px-2 text-[8.5px] font-mono transition-colors select-none ${
                                k.isBlack
                                  ? 'bg-[#171c19] text-[#dbe6e0] hover:bg-[#222925] border-y border-[#2c3630] border-r border-r-[#0c0f0d] w-13 rounded-r-[2px] z-20'
                                  : 'bg-[#dde4e0] text-[#141816] hover:bg-[#edf2ef] border-b border-[#b7c3bc] z-10'
                              }`}
                              style={{ color: k.isBlack ? '#dbe6e0' : '#141816' }}
                              title={`Audition ${k.name} (Key ${k.pitch})`}
                            >
                              <span className={isC ? 'text-[#047857] font-black' : k.isBlack ? 'font-medium' : 'font-bold'}>
                                {k.name}
                              </span>
                              <div className="flex items-center gap-0.5">
                                {showScaleTint && (
                                  <span
                                    className="w-1.5 h-1.5 rounded-full bg-[#57d99f]/85"
                                    title="In selected scale"
                                  />
                                )}
                                {showGhostNotes && ghostPitchSet.has(k.pitch) && (
                                  <span
                                    data-ghost-key="true"
                                    className="w-1.5 h-1.5 rounded-full bg-amber-400/80 shadow-xs"
                                    title="Pitch used in ghost track"
                                  />
                                )}
                                {isC && (
                                  <span className="w-1.5 h-1.5 rounded-full bg-[#10b981] shadow-xs" />
                                )}
                              </div>
                            </button>
                          </div>

                          {/* GPU-Composited Step Grid + Interactive Notes for this pitch */}
                          <div
                            className={`flex-1 relative ${isSketchMode ? 'cursor-crosshair' : 'cursor-pointer'}`}
                            style={keyGridBg}
                            onClick={(e) => {
                              if (isSketchMode || suppressNextClickRef.current) return;
                              const rect = e.currentTarget.getBoundingClientRect();
                              const beatPos = computePianoRollBeatFromOffset({
                                offsetPx: e.clientX - rect.left,
                                stepPixelWidth,
                                noteDuration: effectiveGrid.snapStepBeats,
                                snapEnabled: isGridSnapEnabled,
                              });
                              void handleCellClick(k.pitch, beatPos, undefined, e.altKey);
                            }}
                            title={
                              isSketchMode
                                ? `${k.name} • Drag freely to sketch live • Shift+Drag for straight ramp • Right-drag to erase`
                                : `${k.name} • Click to place note (Ctrl+Wheel zoom, Alt+Wheel key height, Middle/Alt+drag pan)`
                            }
                          >
                            {/* Render Ghost Notes on this pitch — Clickable to focus track while keeping viewport */}
                            {showGhostNotes &&
                              rowGhosts.map((gn) => {
                                const leftPx = (gn.note.startBeat / 0.25) * stepPixelWidth;
                                const widthPx = Math.max(
                                  Math.max(4, stepPixelWidth - 2),
                                  (gn.note.durationBeats / 0.25) * stepPixelWidth - 2
                                );
                                  return (
                                    <div
                                      key={`ghost_${gn.trackId}_${gn.note.id}`}
                                      data-testid={`ghost-note-${gn.trackId}-${gn.note.id}`}
                                      onMouseDown={(e) => {
                                        if (e.button === 0 && !isSketchMode) e.stopPropagation();
                                      }}
                                      onClick={(e) => {
                                        if (isSketchMode || !onSelectTrack) return;
                                        e.stopPropagation();
                                        preserveViewportOnTrackSwitchRef.current = true;
                                        onSelectTrack(gn.trackId);
                                      }}
                                      title={`Ghost: ${gn.trackName} — Click to switch & edit this clip`}
                                      className="absolute top-0 bottom-0 rounded-[2px] pointer-events-auto cursor-pointer hover:brightness-125 z-10 flex items-center px-1"
                                      style={{
                                        left: `${leftPx}px`,
                                        width: `${widthPx}px`,
                                        backgroundColor: `${gn.color}28`,
                                        border: `1px dashed ${gn.color}88`,
                                      }}
                                    >
                                      <span className="text-[7px] font-mono text-[var(--daw-text)] opacity-60 truncate pointer-events-none">
                                        {gn.trackName}
                                      </span>
                                    </div>
                                  );
                                })}

                            {/* Ghost Transform Preview Notes when hovering MidiTransformPanel buttons */}
                            {ghostTransformNotes &&
                              ghostTransformNotes
                                .filter((gn) => Math.round(gn.pitch) === k.pitch)
                                .map((gn, gIdx) => {
                                  const gLeft = (gn.startBeat / 0.25) * stepPixelWidth;
                                  const gWidth = Math.max(4, (gn.durationBeats / 0.25) * stepPixelWidth);
                                  return (
                                    <div
                                      key={`tghost_${gn.id}_${gIdx}`}
                                      data-testid="piano-ghost-transform-note"
                                      className="absolute top-0 bottom-0 rounded-[2px] pointer-events-none z-15 border border-dashed border-[#6ee7b7] bg-[#57d99f]/25"
                                      style={{ left: `${gLeft}px`, width: `${gWidth}px` }}
                                    />
                                  );
                                })}

                            {/* Render active notes on this chromatic pitch row (Culled + micro-tonal offsets) */}
                            {rowNotes.map((note) => {
                                const leftPx = (note.startBeat / 0.25) * stepPixelWidth;
                                const widthPx = Math.max(
                                  5,
                                  (note.durationBeats / 0.25) * stepPixelWidth
                                );
                                const isSelected = selectedNoteId === note.id || selectedNoteIds.has(note.id);
                                const vel = clampVelocity(note.velocity);
                                const velOpacity = 0.62 + 0.38 * (vel / 127);
                                const isMicro = Math.abs(note.pitch - Math.round(note.pitch)) > 1e-4;
                                const microOffsetPx = (Math.round(note.pitch) - note.pitch) * pianoRowHeight;
                                const pitchLabel = formatMidiPitchName(note.pitch);

                                return (
                                  <div
                                    key={note.id}
                                    data-testid={`piano-note-${note.id}`}
                                    data-selected={isSelected ? 'true' : 'false'}
                                    data-pitch={note.pitch}
                                    data-start-beat={note.startBeat}
                                    data-duration-beats={note.durationBeats}
                                    data-velocity={vel}
                                     data-slide={note.isSlide ? 'true' : 'false'}
                                     data-chance={note.chance ?? 100}
                                     onMouseDown={(e) => {
                                       if (isSketchMode || e.button !== 0 || e.altKey) return;
                                       e.stopPropagation();
                                       noteClickOriginRef.current = { x: e.clientX, y: e.clientY };
                                       if (pianoToolMode === 'chop' && selectedTrack && onUpdateTrack) {
                                         const parentRect = e.currentTarget.parentElement?.getBoundingClientRect();
                                         if (parentRect) {
                                           const rawBeat = computePianoRollBeatFromOffset({
                                             offsetPx: e.clientX - parentRect.left,
                                             stepPixelWidth,
                                             noteDuration: effectiveGrid.snapStepBeats,
                                             snapEnabled: isGridSnapEnabled,
                                           });
                                           const cutBeat =
                                             rawBeat > note.startBeat + 0.02 &&
                                             rawBeat < note.startBeat + note.durationBeats - 0.02
                                               ? rawBeat
                                               : note.startBeat + note.durationBeats * 0.5;
                                           onRecordNotesUndoSnapshot?.(selectedTrack.id, selectedTrack.notes);
                                           onUpdateTrack(selectedTrack.id, {
                                             notes: chopNoteAtBeat(selectedTrack.notes, note.id, cutBeat),
                                           });
                                         }
                                         return;
                                       }
                                       const inMulti = selectedNoteIds.has(note.id) && selectedNoteIds.size > 1;
                                       if (e.shiftKey) {
                                         const next = new Set(selectedNoteIds);
                                         if (selectedNoteId) next.add(selectedNoteId);
                                         if (next.has(note.id)) next.delete(note.id);
                                         else next.add(note.id);
                                         selectNoteSet(next, next.has(note.id) ? note.id : undefined);
                                       } else if (!inMulti) {
                                         selectSingleNote(note.id);
                                       } else {
                                         setSelectedNoteId(note.id);
                                       }
                                       const batchSnapshots =
                                         inMulti && selectedTrack
                                           ? selectedTrack.notes
                                               .filter((sn) => selectedNoteIds.has(sn.id))
                                               .map((sn) => ({ id: sn.id, startBeat: sn.startBeat, pitch: sn.pitch }))
                                           : undefined;
                                       setDraggingNote({
                                         noteId: note.id,
                                         initialStartBeat: note.startBeat,
                                         initialPitch: note.pitch,
                                         startX: e.clientX,
                                         startY: e.clientY,
                                         batchSnapshots,
                                       });
                                     }}
                                     onClick={(e) => {
                                       e.stopPropagation();
                                       const orig = noteClickOriginRef.current;
                                       const movedPx = orig ? Math.hypot(e.clientX - orig.x, e.clientY - orig.y) : 99;
                                       noteClickOriginRef.current = null;
                                       if (pianoToolMode === 'slide' && movedPx < 4 && selectedTrack && onUpdateTrack) {
                                         onRecordNotesUndoSnapshot?.(selectedTrack.id, selectedTrack.notes);
                                         onUpdateTrack(selectedTrack.id, {
                                           notes: toggleSlideOnNotes(selectedTrack.notes, new Set([note.id])),
                                         });
                                         return;
                                       }
                                       if (!e.shiftKey && !(selectedNoteIds.has(note.id) && selectedNoteIds.size > 1)) {
                                         selectSingleNote(note.id);
                                       }
                                     }}
                                     onDoubleClick={(e) => {
                                       e.stopPropagation();
                                       if (pianoToolMode === 'chop') return;
                                       onDeleteNote(note.id);
                                       const next = new Set(selectedNoteIds);
                                       next.delete(note.id);
                                       selectNoteSet(next);
                                     }}
                                     onContextMenu={(e) => {
                                       e.preventDefault();
                                       e.stopPropagation();
                                       if (isSketchMode || suppressNextContextMenuRef.current) return;
                                       if (!selectedNoteIds.has(note.id)) {
                                         selectSingleNote(note.id);
                                       }
                                       setNoteContextMenu({
                                         x: e.clientX,
                                         y: e.clientY,
                                         noteId: note.id,
                                         isDrum: false,
                                       });
                                     }}
                                     className={`group/note piano-note-chip absolute top-[1px] bottom-[1px] rounded-[4px] flex items-center justify-between z-20 border ${
                                       pianoToolMode === 'chop'
                                         ? 'cursor-col-resize'
                                         : 'cursor-grab active:cursor-grabbing'
                                     } ${
                                       isSelected
                                         ? 'bg-[var(--daw-selection-2)] border-white/90 z-30'
                                         : note.isSlide
                                         ? 'bg-[#60d3f7] border-white/30 border-t-white/50 border-b-black/35 hover:bg-[#75dcfa]'
                                         : isMicro
                                         ? 'bg-[#4cd2c0] border-white/30 border-t-white/50 border-b-black/35 hover:bg-[#5cdcc9]'
                                         : 'bg-[#57d99f] border-white/25 border-t-white/45 border-b-black/35 hover:bg-[#64e0a8]'
                                     }`}
                                     style={{
                                       left: `${leftPx}px`,
                                       width: `${widthPx}px`,
                                       opacity: isSelected ? 1 : velOpacity,
                                       transform:
                                         Math.abs(microOffsetPx) > 0.1
                                           ? `translateY(${microOffsetPx.toFixed(2)}px)`
                                           : undefined,
                                     }}
                                     title={`${pitchLabel} (${note.durationBeats.toFixed(2)}b · Vel ${vel}${(note.chance ?? 100) < 100 ? ` · ${note.chance}%` : ''}${note.velocityDeviation ? ` · ±${Math.abs(note.velocityDeviation)}` : ''}${note.isSlide ? ' · Slide' : ''})`}
                                   >
                                     {isSelected && (
                                       <AnimatedSelectionTrace
                                         variant="note"
                                         radiusPx={4}
                                         color="#ffffff"
                                       />
                                     )}
                                     {note.mpe?.pitchGlidePoints && note.mpe.pitchGlidePoints.length > 0 && (() => {
                                       const pts = [...note.mpe!.pitchGlidePoints!].sort((a, b) => a.relBeat - b.relBeat);
                                       const dur = Math.max(0.05, note.durationBeats);
                                       const poly = pts
                                         .map((pt) => {
                                           const x = Math.max(0, Math.min(100, (pt.relBeat / dur) * 100));
                                           const y = Math.max(8, Math.min(92, 50 - (pt.value / 12) * 38));
                                           return `${x.toFixed(1)},${y.toFixed(1)}`;
                                         })
                                         .join(' ');
                                       return (
                                         <svg
                                           aria-hidden="true"
                                           viewBox="0 0 100 100"
                                           preserveAspectRatio="none"
                                           className="absolute inset-0 w-full h-full pointer-events-none overflow-visible"
                                         >
                                           <polyline
                                             fill="none"
                                             stroke="rgba(12, 18, 15, 0.72)"
                                             strokeWidth="1.6"
                                             vectorEffect="non-scaling-stroke"
                                             points={poly}
                                           />
                                         </svg>
                                       );
                                     })()}
                                     {resizingNote?.noteId === note.id &&
                                       note.originalDurationBeats &&
                                       note.originalDurationBeats > note.durationBeats + 0.02 && (
                                         <div
                                           aria-hidden="true"
                                           className="absolute top-0 bottom-0 left-0 rounded-[4px] border border-dashed border-white/50 pointer-events-none"
                                           style={{
                                             width: `${Math.max(
                                               widthPx,
                                               note.originalDurationBeats * stepPixelWidth * 4
                                             )}px`,
                                           }}
                                         />
                                       )}
                                     {/* Left Edge Drag Handle to resize note start */}
                                     <div
                                       onMouseDown={(e) => {
                                         if (isSketchMode || e.button !== 0 || e.altKey) return;
                                         e.stopPropagation();
                                         setSelectedNoteId(note.id);
                                         setResizingNote({
                                           noteId: note.id,
                                           startBeat: note.startBeat,
                                           initialDur: note.durationBeats,
                                           initialOriginalDurationBeats: note.originalDurationBeats,
                                           startX: e.clientX,
                                           edge: 'left',
                                         });
                                       }}
                                       className="w-1.5 h-full cursor-ew-resize hover:bg-white/25 active:bg-white/40 rounded-l-[3px] flex items-center justify-center shrink-0"
                                       title="Drag left edge to resize note start"
                                     >
                                       <div className="w-[1.5px] h-2 bg-stone-950/45 rounded-full opacity-0 group-hover/note:opacity-100 transition-opacity" />
                                     </div>

                                     <span className="text-[8px] font-bold text-stone-950/90 truncate select-none px-0.5 pointer-events-none flex items-center gap-0.5">
                                       <span>{pitchLabel}</span>
                                       {note.isSlide && (
                                         <span
                                           data-testid={`piano-note-slide-badge-${note.id}`}
                                           className="text-[7px] font-black text-stone-950/90"
                                         >
                                           ◢
                                         </span>
                                       )}
                                       {(note.chance ?? 100) < 100 && widthPx > 32 && (
                                         <span className="text-[6.5px] opacity-80 tabular-nums">
                                           {note.chance}%
                                         </span>
                                       )}
                                       {(note.velocityDeviation ?? 0) !== 0 && widthPx > 38 && (
                                         <span className="text-[6.5px] opacity-80 tabular-nums">
                                           ±{Math.abs(note.velocityDeviation ?? 0)}
                                         </span>
                                       )}
                                     </span>

                                    {/* Right Edge Drag Handle to resize note length */}
                                    <div
                                      onMouseDown={(e) => {
                                        if (isSketchMode || e.button !== 0 || e.altKey) return;
                                        e.stopPropagation();
                                        setSelectedNoteId(note.id);
                                        setResizingNote({
                                          noteId: note.id,
                                          startBeat: note.startBeat,
                                          initialDur: note.durationBeats,
                                          initialOriginalDurationBeats: note.originalDurationBeats,
                                          startX: e.clientX,
                                          edge: 'right',
                                        });
                                      }}
                                      className="w-2 h-full cursor-ew-resize hover:bg-white/25 active:bg-white/40 rounded-r-[3px] flex items-center justify-center shrink-0"
                                      title="Drag right edge to resize note duration"
                                    >
                                      <div className="w-[1.5px] h-2 bg-stone-950/45 rounded-full opacity-0 group-hover/note:opacity-100 transition-opacity" />
                                    </div>
                                  </div>
                                );
                              })}
                          </div>
                        </div>
                      );
                    })}
                    {visibleChromaticRange.bottomSpacerPx > 0 && (
                      <div
                        aria-hidden="true"
                        className="shrink-0 pointer-events-none"
                        style={{ height: `${visibleChromaticRange.bottomSpacerPx}px` }}
                      />
                    )}
                    {/* Crisp Front Vertical Gridlines — always rendered in front of notes & selection glows */}
                    <div
                      data-testid="piano-roll-front-grid"
                      className="absolute top-0 bottom-0 left-16 right-0 pointer-events-none z-[38]"
                      style={buildPianoRollGridBackground({
                        stepPixelWidth,
                        noteDuration: effectiveGrid.visualDuration,
                        variant: 'chromatic',
                        barColor: 'rgba(255, 255, 255, 0.14)',
                        beatColor: 'rgba(255, 255, 255, 0.06)',
                        subColor: 'rgba(255, 255, 255, 0.025)',
                        baseColor: 'transparent',
                      })}
                    />
                    </div>
                  </>
                )}

                </div>
              </div>
              </>
              )}
              {/* DOCKED BOTTOM CLIP ENVELOPES, RELATIVE MODULATION & MPE EXPRESSION DRAWER */}
              {pianoRollSubView === 'notes' && (
                <ClipEnvelopesDrawer
                  contextKind="midi"
                  track={selectedTrack}
                  universalKnobs={universalKnobs}
                  notes={selectedTrack.notes}
                  visibleNotes={visibleTrackNotes}
                  selectedNoteId={selectedNoteId}
                  onSelectNote={setSelectedNoteId}
                  onUpdateNotes={(nextNotes) => {
                    onRecordNotesUndoSnapshot?.(selectedTrack.id, selectedTrack.notes);
                    onUpdateTrack?.(selectedTrack.id, { notes: nextNotes });
                  }}
                  onUpdateNoteVelocity={updateNoteVelocity}
                  defaultDrawVelocity={defaultDrawVelocity}
                  onChangeDefaultDrawVelocity={setDefaultDrawVelocity}
                  clipEnvelopes={clipEnvelopes}
                  onChangeClipEnvelopes={setClipEnvelopes}
                  editorState={clipEnvelopeEditorState}
                  onChangeEditorState={setClipEnvelopeEditorState}
                  totalBeats={totalBeats}
                  clipDurationBeats={resolvedClipDurationBeats}
                  scrollLeftPx={scrollLeftPx}
                  viewportWidthPx={viewportWidthPx}
                  pxPerBeat={beatPx}
                  isExpanded={showVelocityLane}
                  onToggleExpanded={() => setShowVelocityLane((v) => !v)}
                  drawerHeightPx={velocityLaneHeight}
                  onStartResizeHeight={(e) => {
                    setIsResizingVelocityLane(true);
                    setVelResizeStartY(e.clientY);
                    setVelStartHeight(velocityLaneHeight);
                  }}
                />
              )}
            </div>
            {isTransformPanelOpen && (
              <MidiTransformPanel
                notes={selectedTrack.notes}
                selectedNoteIds={
                  selectedNoteIds.size > 0
                    ? selectedNoteIds
                    : selectedNoteId
                    ? new Set([selectedNoteId])
                    : new Set()
                }
                bpm={bpm}
                scaleRoot={projectKeyRoot}
                scaleMode={projectScaleMode}
                onHoverPreviewNotes={setGhostTransformNotes}
                onHoverAuditionNotes={(previewNotes) => {
                  if (!selectedTrack) return;
                  const now = performance.now();
                  if (now - lastTransformHoverAuditionRef.current < 160) return;
                  lastTransformHoverAuditionRef.current = now;
                  const ctx = audioEngine.getContext();
                  if (!ctx || ctx.state !== 'running') return;
                  const uniquePitches = Array.from(new Set(previewNotes.map((n) => Math.round(n.pitch)))).slice(0, 6);
                  uniquePitches.forEach((p) => {
                    audioEngine.noteOn(p, 44, selectedTrack);
                    window.setTimeout(() => {
                      audioEngine.noteOff(p, selectedTrack.id, 0, Math.min(0.18, selectedTrack.release || 0.16));
                    }, 170);
                  });
                }}
                onApplyNotes={(nextNotes) => {
                  setGhostTransformNotes(null);
                  onRecordNotesUndoSnapshot?.(selectedTrack.id, selectedTrack.notes);
                  onUpdateTrack?.(selectedTrack.id, { notes: nextNotes });
                }}
                onClose={() => {
                  setGhostTransformNotes(null);
                  setActiveSideTool(null);
                }}
              />
            )}

            {/* Non-Clipping Side Panel Container for Piano Roll Tools (Chords, Scale/Fold, Ghost Tracks, MIDI Tools, Riff Machine) */}
            {(activeSideTool === 'chords' ||
              activeSideTool === 'scale' ||
              activeSideTool === 'ghost' ||
              activeSideTool === 'tools' ||
              activeSideTool === 'riff') && (
              <div
                data-testid="piano-roll-side-tool-panel"
                className="w-[295px] sm:w-[315px] shrink-0 h-full overflow-y-auto border-l border-[var(--daw-border)] bg-[var(--daw-surface)]/95 p-2.5 text-[10px] font-mono text-[var(--daw-text)] flex flex-col gap-2.5 z-30"
              >
                <div className="flex items-center justify-between pb-1.5 border-b border-[var(--daw-border)] shrink-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--daw-accent)] flex items-center gap-1.5">
                    {activeSideTool === 'chords' && (
                      <>
                        <Music2 className="w-3.5 h-3.5" />
                        <span>Chords & Progressions</span>
                      </>
                    )}
                    {activeSideTool === 'scale' && (
                      <>
                        <Sliders className="w-3.5 h-3.5" />
                        <span>Scale & Row Fold</span>
                      </>
                    )}
                    {activeSideTool === 'ghost' && (
                      <>
                        <Ghost className="w-3.5 h-3.5" />
                        <span>Ghost Note Tracks</span>
                      </>
                    )}
                    {activeSideTool === 'tools' && (
                      <>
                        <Wand2 className="w-3.5 h-3.5" />
                        <span>MIDI Tools</span>
                      </>
                    )}
                    {activeSideTool === 'riff' && (
                      <>
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Riff Machine (Alt+E)</span>
                      </>
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setGhostTransformNotes(null);
                      setActiveSideTool(null);
                    }}
                    className="p-0.5 rounded hover:bg-[var(--daw-control-hover-bg)] text-[var(--daw-text-muted)] cursor-pointer"
                    aria-label="Close side tool panel"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {activeSideTool === 'chords' && (
                  <div data-testid="piano-roll-chords-popover" className="space-y-2.5">
                    {/* Chord Stamp Section */}
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-[9px] font-bold uppercase tracking-wider text-[#8e9e95]">
                          Chord Stamp (Click Grid)
                        </span>
                        {armedChordVoicing && (
                          <button
                            type="button"
                            onClick={() => setArmedChordVoicing(null)}
                            className="text-[9px] text-amber-300 hover:underline cursor-pointer"
                          >
                            Disarm
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-5 gap-1">
                        {CHORD_STAMP_VOICINGS.map((v) => (
                          <button
                            key={v.id}
                            type="button"
                            data-testid={`chord-stamp-${v.id}`}
                            onClick={() => {
                              setToolModeSynced('draw');
                              setArmedChordVoicing((cur) => (cur === v.id ? null : v.id));
                            }}
                            className={`px-1 py-1 rounded text-[9px] cursor-pointer transition-colors ${
                              armedChordVoicing === v.id
                                ? 'bg-[#57d99f] text-stone-950 font-bold'
                                : 'bg-white/[0.05] text-[#d6ded9] hover:bg-white/[0.12]'
                            }`}
                          >
                            {v.short}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center justify-between gap-1 mt-1.5 text-[9px]">
                        <div className="flex items-center gap-0.5 bg-black/30 p-0.5 rounded">
                          {(
                            [
                              { id: 'root', label: 'Root' },
                              { id: 'inv1', label: 'Inv1' },
                              { id: 'inv2', label: 'Inv2' },
                              { id: 'drop2', label: 'Drop2' },
                            ] as const
                          ).map((inv) => (
                            <button
                              key={inv.id}
                              type="button"
                              onClick={() => setChordInversion(inv.id)}
                              className={`px-1.5 py-0.5 rounded cursor-pointer ${
                                chordInversion === inv.id
                                  ? 'bg-white/[0.15] text-white font-bold'
                                  : 'text-[#8e9e95] hover:text-white'
                              }`}
                            >
                              {inv.label}
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={() => setChordBassOctave((b) => !b)}
                          className={`px-1.5 py-0.5 rounded border cursor-pointer ${
                            chordBassOctave
                              ? 'bg-[#57d99f]/20 border-[#57d99f]/50 text-[#57d99f]'
                              : 'border-white/[0.08] text-[#8e9e95]'
                          }`}
                        >
                          +Bass
                        </button>
                        <button
                          type="button"
                          onClick={() => setChordScaleLock((s) => !s)}
                          className={`px-1.5 py-0.5 rounded border cursor-pointer ${
                            chordScaleLock
                              ? 'bg-[#57d99f]/20 border-[#57d99f]/50 text-[#57d99f]'
                              : 'border-white/[0.08] text-[#8e9e95]'
                          }`}
                        >
                          Scale
                        </button>
                      </div>
                    </div>

                    {/* Chord Progression Builder Section */}
                    <div className="pt-2 border-t border-white/[0.08]">
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-[9px] font-bold uppercase tracking-wider text-[#8e9e95]">
                          Progression ({NOTE_ROOT_NAMES[sketchRootSemitone]} {activeScaleShort.split(' ')[0]})
                        </span>
                        <div className="flex items-center gap-1">
                          {([4, 8] as const).map((b) => (
                            <button
                              key={b}
                              type="button"
                              onClick={() => setProgBars(b)}
                              className={`px-1 rounded text-[8.5px] cursor-pointer ${
                                progBars === b
                                  ? 'bg-[#57d99f] text-stone-950 font-bold'
                                  : 'text-[#8e9e95]'
                              }`}
                            >
                              {b}B
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 mb-1.5">
                        {(
                          [
                            { id: 'sustained', label: 'Held' },
                            { id: 'stabs', label: 'Stabs' },
                            { id: 'syncopated', label: 'Bounce' },
                            { id: 'broken', label: 'Arp' },
                          ] as const
                        ).map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => setProgRhythm(r.id)}
                            className={`flex-1 py-0.5 rounded text-[9px] cursor-pointer ${
                              progRhythm === r.id
                                ? 'bg-white/[0.15] text-white font-bold'
                                : 'bg-white/[0.04] text-[#8e9e95] hover:text-white'
                            }`}
                          >
                            {r.label}
                          </button>
                        ))}
                      </div>
                      <div className="space-y-1">
                        {CHORD_PROGRESSION_PRESETS.map((preset) => (
                          <div
                            key={preset.id}
                            className="flex items-center justify-between gap-1.5 px-2 py-1 rounded bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.05]"
                          >
                            <div className="min-w-0">
                              <div className="text-[#e6ece9] font-semibold truncate">{preset.name}</div>
                              <div className="text-[8.5px] text-[#7e8f86] truncate">{preset.mood}</div>
                            </div>
                            <button
                              type="button"
                              data-testid={`insert-progression-${preset.id}`}
                              onClick={() => {
                                if (!selectedTrack || !onUpdateTrack) return;
                                const barOne = buildChordProgressionNotes({
                                  preset,
                                  rootSemitone: sketchRootSemitone,
                                  scaleId: sketchScaleId,
                                  startBeat: 0,
                                  rhythm: progRhythm,
                                  inversion: chordInversion,
                                  velocity: defaultDrawVelocity,
                                  includeBassNote: chordBassOctave,
                                });
                                const barTwo =
                                  progBars === 8
                                    ? buildChordProgressionNotes({
                                        preset,
                                        rootSemitone: sketchRootSemitone,
                                        scaleId: sketchScaleId,
                                        startBeat: 16,
                                        rhythm: progRhythm,
                                        inversion: chordInversion,
                                        velocity: defaultDrawVelocity,
                                        includeBassNote: chordBassOctave,
                                      }).map((n, idx) => ({ ...n, id: `${n.id}_b2_${idx}` }))
                                    : [];
                                const gen = [...barOne, ...barTwo];
                                onRecordNotesUndoSnapshot?.(selectedTrack.id, selectedTrack.notes);
                                const endCutoff = progBars * 4;
                                const preserved = selectedTrack.notes.filter((n) => n.startBeat >= endCutoff - 1e-4);
                                onUpdateTrack(selectedTrack.id, {
                                  notes: mergeOverlappingSamePitchNotes([...preserved, ...gen]),
                                });
                                selectNoteSet(new Set(gen.map((n) => n.id)), gen[0]?.id ?? null);
                                setActiveSideTool(null);
                                setRiffFeedback(`Inserted ${preset.name} (${progBars} bars · ${progRhythm})`);
                                window.setTimeout(
                                  () => setRiffFeedback((p) => (p?.includes(preset.name) ? null : p)),
                                  2000
                                );
                              }}
                              className="px-2 py-0.5 rounded bg-[#57d99f]/20 hover:bg-[#57d99f] text-[#57d99f] hover:text-stone-950 font-bold text-[9px] shrink-0 cursor-pointer"
                            >
                              Insert
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {activeSideTool === 'scale' && (
                  <div data-testid="deck-scale-fold-popover" className="space-y-2.5">
                    <div className="flex items-center justify-between gap-1.5">
                      <button
                        type="button"
                        data-testid="piano-roll-fold-toggle"
                        aria-pressed={isFoldEnabled}
                        onClick={() => setIsFoldEnabled((v) => !v)}
                        className={`flex-1 px-2 py-1.5 rounded text-[10px] cursor-pointer transition-colors ${
                          isFoldEnabled
                            ? 'bg-[#57d99f] text-stone-950 font-bold'
                            : 'bg-white/[0.05] text-[#cfdad4] hover:bg-white/[0.1]'
                        }`}
                      >
                        Fold Rows
                      </button>
                      <button
                        type="button"
                        data-testid="piano-roll-scale-lock-toggle"
                        aria-pressed={isScaleLockEnabled}
                        onClick={() => setIsScaleLockEnabled((v) => !v)}
                        className={`flex-1 px-2 py-1.5 rounded text-[10px] cursor-pointer transition-colors ${
                          isScaleLockEnabled
                            ? 'bg-[#57d99f] text-stone-950 font-bold'
                            : 'bg-white/[0.05] text-[#cfdad4] hover:bg-white/[0.1]'
                        }`}
                      >
                        Scale Lock
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <label className="flex flex-col gap-1">
                        <span className="text-[9px] uppercase text-[#8e9e95]">Root</span>
                        <select
                          data-testid="piano-roll-root-select"
                          value={sketchRootSemitone}
                          onChange={(e) => setSketchRootSemitone(Number(e.target.value))}
                          className="bg-[#121614] border border-white/[0.1] rounded px-1.5 py-1 text-[10px] text-[#e4ece8] focus:outline-none cursor-pointer"
                          title="Musical Scale Root Note"
                        >
                          {NOTE_ROOT_NAMES.map((rn, idx) => (
                            <option key={rn} value={idx}>
                              {rn}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="text-[9px] uppercase text-[#8e9e95]">Scale</span>
                        <select
                          data-testid="piano-roll-scale-select"
                          value={sketchScaleId}
                          onChange={(e) => setSketchScaleId(e.target.value as MusicalScaleId)}
                          className="bg-[#121614] border border-white/[0.1] rounded px-1.5 py-1 text-[10px] text-[#e4ece8] focus:outline-none cursor-pointer"
                          title="Musical Scale"
                        >
                          {MUSICAL_SCALES.map((sc) => (
                            <option key={sc.id} value={sc.id}>
                              {sc.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <button
                      type="button"
                      data-testid="piano-roll-snap-scale-btn"
                      disabled={!selectedTrack || selectedTrack.notes.length === 0}
                      onClick={() => {
                        if (!selectedTrack || !onUpdateTrack) return;
                        const selSet =
                          selectedNoteIds.size > 0
                            ? selectedNoteIds
                            : selectedNoteId
                            ? new Set([selectedNoteId])
                            : undefined;
                        const snapped = snapMidiNotesToScale({
                          notes: selectedTrack.notes,
                          rootSemitone: sketchRootSemitone,
                          scaleId: sketchScaleId,
                          selectedNoteIds: selSet,
                        });
                        onRecordNotesUndoSnapshot?.(selectedTrack.id, selectedTrack.notes);
                        onUpdateTrack(selectedTrack.id, { notes: snapped });
                        setIsScaleLockEnabled(true);
                        setActiveSideTool(null);
                        setRiffFeedback('Snapped notes to active scale (Alt+K)');
                        window.setTimeout(
                          () => setRiffFeedback((prev) => (prev?.includes('Alt+K') ? null : prev)),
                          1800
                        );
                      }}
                      className="w-full px-2 py-1.5 rounded bg-white/[0.06] hover:bg-[#57d99f] hover:text-stone-950 text-[#cfdad4] font-semibold transition-colors cursor-pointer disabled:opacity-35 disabled:pointer-events-none"
                    >
                      Snap Notes to Scale (Alt+K)
                    </button>
                  </div>
                )}

                {activeSideTool === 'ghost' && (
                  <div data-testid="ghost-source-picker" className="space-y-2">
                    <div className="flex items-center justify-between pb-1 border-b border-[#25302a]">
                      <span className="font-bold text-[#cfdad4]">Visible Ghost Tracks</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          data-testid="ghost-source-all-btn"
                          onClick={() => setGhostTrackFilter('all')}
                          className="text-[9px] text-[#57d99f] hover:underline cursor-pointer"
                        >
                          All
                        </button>
                        <button
                          type="button"
                          data-testid="ghost-source-none-btn"
                          onClick={() => setGhostTrackFilter([])}
                          className="text-[9px] text-[#8e9e95] hover:text-white hover:underline cursor-pointer"
                        >
                          None
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-col gap-1">
                      {otherTracksWithNotes.map((t) => {
                        const isIncluded =
                          ghostTrackFilter === 'all' || ghostTrackFilter.includes(t.id);
                        return (
                          <div
                            key={t.id}
                            className="flex items-center justify-between gap-1 px-1.5 py-1 rounded bg-white/[0.03] hover:bg-[#1f2622]"
                          >
                            <label className="flex items-center gap-1.5 cursor-pointer truncate">
                              <input
                                type="checkbox"
                                checked={isIncluded}
                                onChange={() => {
                                  if (ghostTrackFilter === 'all') {
                                    setGhostTrackFilter(
                                      otherTracksWithNotes
                                        .filter((ot) => ot.id !== t.id)
                                        .map((ot) => ot.id)
                                    );
                                  } else if (ghostTrackFilter.includes(t.id)) {
                                    setGhostTrackFilter(ghostTrackFilter.filter((id) => id !== t.id));
                                  } else {
                                    setGhostTrackFilter([...ghostTrackFilter, t.id]);
                                  }
                                }}
                                className="accent-[#57d99f]"
                              />
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: t.color }}
                              />
                              <span className="truncate text-[#d6ded9]">{t.name}</span>
                            </label>
                            {onSelectTrack && (
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectTrack(t.id);
                                  setActiveSideTool(null);
                                }}
                                className="text-[8.5px] text-[#57d99f] hover:underline shrink-0 cursor-pointer"
                                title={`Switch focus to ${t.name}`}
                              >
                                Edit
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {activeSideTool === 'tools' && (
                  <div data-testid="deck-midi-tools-popover" className="space-y-1.5">
                    <button
                      type="button"
                      data-testid="piano-roll-transform-toggle"
                      aria-pressed={isTransformPanelOpen}
                      onClick={() => toggleSideTool('transform')}
                      className="w-full text-left px-2.5 py-1.5 rounded bg-white/[0.04] hover:bg-white/[0.09] text-[#d6ded9] flex items-center justify-between cursor-pointer"
                    >
                      <span className="flex items-center gap-1.5">
                        <Wand2 className="w-3 h-3 text-[#57d99f]" />
                        Transform Sidebar
                      </span>
                      <span className="text-[9px] text-[#8e9e95]">Open →</span>
                    </button>
                    <button
                      type="button"
                      data-testid="piano-roll-riff-machine-btn"
                      aria-pressed={isRiffMachineOpen}
                      onClick={() => toggleSideTool('riff')}
                      className="w-full text-left px-2.5 py-1.5 rounded bg-white/[0.04] hover:bg-white/[0.09] text-[#d6ded9] flex items-center justify-between cursor-pointer"
                    >
                      <span className="flex items-center gap-1.5">
                        <Sparkles className="w-3 h-3 text-[#57d99f]" />
                        Riff Machine (Alt+E)
                      </span>
                      <span className="text-[9px] text-[#8e9e95]">Open →</span>
                    </button>
                    <button
                      type="button"
                      data-testid="piano-roll-reverse-btn"
                      disabled={!selectedTrack || selectedTrack.notes.length === 0}
                      onClick={() => {
                        if (!selectedTrack || !onUpdateTrack) return;
                        onRecordNotesUndoSnapshot?.(selectedTrack.id, selectedTrack.notes);
                        onUpdateTrack(selectedTrack.id, { notes: retrogradeNotes(selectedTrack.notes) });
                        setActiveSideTool(null);
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded bg-white/[0.04] hover:bg-white/[0.09] text-[#d6ded9] flex items-center gap-1.5 disabled:opacity-35 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3 text-[#57d99f]" />
                      <span>Reverse Notes (R)</span>
                    </button>
                    <button
                      type="button"
                      data-testid="piano-roll-dump-score-log-btn"
                      onClick={() => {
                        if (!selectedTrack || !onUpdateTrack) return;
                        const entries = globalScoreLog.getEntries();
                        const dumped = dumpScoreLogToMidiNotes({
                          entries,
                          bpm,
                          windowMinutes: 30,
                          quantizeBeats: noteDuration || 0.25,
                        });
                        setActiveSideTool(null);
                        if (dumped.length === 0) {
                          setRiffFeedback('Score Log empty — play notes on your keyboard or MIDI controller first');
                          window.setTimeout(
                            () => setRiffFeedback((prev) => (prev?.includes('Score Log') ? null : prev)),
                            2400
                          );
                          return;
                        }
                        onRecordNotesUndoSnapshot?.(selectedTrack.id, selectedTrack.notes);
                        const existing = selectedTrack.notes || [];
                        const maxBeat = existing.reduce(
                          (m, n) => Math.max(m, n.startBeat + n.durationBeats),
                          0
                        );
                        const offsetBeat = existing.length > 0 ? Math.ceil(maxBeat / 4) * 4 : 0;
                        const shifted = dumped.map((n, idx) => ({
                          ...n,
                          id: `slog_${Date.now().toString(36)}_${idx}`,
                          startBeat: Number((n.startBeat + offsetBeat).toFixed(4)),
                        }));
                        onUpdateTrack(selectedTrack.id, { notes: [...existing, ...shifted] });
                        setRiffFeedback(
                          `Dumped ${shifted.length} live note${shifted.length > 1 ? 's' : ''} from Score Log`
                        );
                        window.setTimeout(
                          () => setRiffFeedback((prev) => (prev?.includes('Dumped') ? null : prev)),
                          2200
                        );
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded bg-white/[0.04] hover:bg-white/[0.09] text-[#d6ded9] flex items-center gap-1.5 cursor-pointer"
                    >
                      <Disc className="w-3 h-3 text-[#57d99f]" />
                      <span>Dump Score Log (30m)</span>
                    </button>
                    {selectedTrack && (
                      <button
                        type="button"
                        onClick={() => {
                          exportTrackToMidiFile(selectedTrack.notes, bpm, selectedTrack.name);
                          setActiveSideTool(null);
                        }}
                        className="w-full text-left px-2.5 py-1.5 rounded bg-white/[0.04] hover:bg-white/[0.09] text-[#d6ded9] flex items-center gap-1.5 cursor-pointer"
                      >
                        <Download className="w-3 h-3 text-[#57d99f]" />
                        <span>Export Track MIDI (.mid)</span>
                      </button>
                    )}
                    {selectedTrack && selectedTrack.notes.length > 0 && (
                      <div className="pt-1.5 border-t border-white/[0.08]">
                        <button
                          type="button"
                          onClick={() => {
                            onClearNotes();
                            setActiveSideTool(null);
                          }}
                          className="w-full text-left px-2.5 py-1.5 rounded text-rose-400 hover:bg-rose-950/40 flex items-center gap-1.5 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Clear All Notes</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {activeSideTool === 'riff' && selectedTrack && (
                  <div data-testid="riff-machine-panel" className="space-y-2.5">
                    <div className="grid grid-cols-2 gap-2">
                      <label className="flex flex-col gap-1">
                        <span className="text-[9px] uppercase text-[var(--daw-text-subtle)]">Pattern</span>
                        <select
                          data-testid="riff-direction-select"
                          value={riffOptions.direction}
                          onChange={(e) =>
                            setRiffOptions((prev) => ({
                              ...prev,
                              direction: e.target.value as RiffPatternDirection,
                            }))
                          }
                          className="bg-[var(--daw-control-bg)] border border-[var(--daw-border)] rounded px-1.5 py-1 text-[10px] text-[var(--daw-text)]"
                        >
                          <option value="updown">Arp Up/Down</option>
                          <option value="up">Arp Up</option>
                          <option value="down">Arp Down</option>
                          <option value="chord_chop">Chord Chop</option>
                          <option value="random">Random Motif</option>
                        </select>
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="text-[9px] uppercase text-[var(--daw-text-subtle)]">Step Rate</span>
                        <select
                          data-testid="riff-step-select"
                          value={riffOptions.stepBeats}
                          onChange={(e) =>
                            setRiffOptions((prev) => ({ ...prev, stepBeats: Number(e.target.value) }))
                          }
                          className="bg-[var(--daw-control-bg)] border border-[var(--daw-border)] rounded px-1.5 py-1 text-[10px] text-[var(--daw-text)]"
                        >
                          <option value={0.125}>1/32</option>
                          <option value={0.25}>1/16</option>
                          <option value={0.5}>1/8</option>
                          <option value={1}>1/4</option>
                        </select>
                      </label>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <label className="flex flex-col gap-1">
                        <span className="text-[9px] uppercase text-[var(--daw-text-subtle)]">
                          Oct: {riffOptions.octaveRange}
                        </span>
                        <input
                          type="range"
                          min={1}
                          max={3}
                          step={1}
                          value={riffOptions.octaveRange}
                          onChange={(e) =>
                            setRiffOptions((prev) => ({ ...prev, octaveRange: Number(e.target.value) }))
                          }
                          className="accent-[var(--daw-accent)]"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="text-[9px] uppercase text-[var(--daw-text-subtle)] tabular-nums">
                          Gate: {riffOptions.gatePct}%
                        </span>
                        <input
                          type="range"
                          min={20}
                          max={100}
                          step={5}
                          value={riffOptions.gatePct}
                          onChange={(e) =>
                            setRiffOptions((prev) => ({ ...prev, gatePct: Number(e.target.value) }))
                          }
                          className="accent-[var(--daw-accent)]"
                        />
                      </label>
                      <label className="flex flex-col gap-1">
                        <span className="text-[9px] uppercase text-[var(--daw-text-subtle)] tabular-nums">
                          Swing: {riffOptions.swingPct}%
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={60}
                          step={2}
                          value={riffOptions.swingPct}
                          onChange={(e) =>
                            setRiffOptions((prev) => ({ ...prev, swingPct: Number(e.target.value) }))
                          }
                          className="accent-[var(--daw-accent)]"
                        />
                      </label>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <label className="flex items-center gap-1.5 cursor-pointer text-[9.5px]">
                        <input
                          type="checkbox"
                          checked={riffOptions.fitToScale}
                          onChange={(e) =>
                            setRiffOptions((prev) => ({ ...prev, fitToScale: e.target.checked }))
                          }
                          className="accent-[var(--daw-accent)]"
                        />
                        <span>
                          Scale ({NOTE_ROOT_NAMES[sketchRootSemitone]}{' '}
                          {MUSICAL_SCALES.find((s) => s.id === sketchScaleId)?.name ?? ''})
                        </span>
                      </label>
                      <button
                        type="button"
                        data-testid="riff-shuffle-btn"
                        onClick={() => {
                          const nextSeed = (riffOptions.seed ?? 1) + 1;
                          const nextOpts = {
                            ...riffOptions,
                            rootSemitone: sketchRootSemitone,
                            scaleId: sketchScaleId,
                            seed: nextSeed,
                          };
                          setRiffOptions(nextOpts);
                          setGhostTransformNotes(generateRiffMachineNotes(selectedTrack.notes, nextOpts));
                        }}
                        className="px-2 py-0.5 rounded bg-[var(--daw-control-bg)] border border-[var(--daw-border)] hover:border-[var(--daw-accent)] text-[9.5px] cursor-pointer"
                      >
                        Shuffle #{riffOptions.seed ?? 1}
                      </button>
                    </div>

                    <div className="flex items-center justify-end gap-1.5 border-t border-[var(--daw-border)] pt-2">
                      <button
                        type="button"
                        data-testid="riff-preview-btn"
                        onClick={() => {
                          const nextOpts = {
                            ...riffOptions,
                            rootSemitone: sketchRootSemitone,
                            scaleId: sketchScaleId,
                          };
                          setGhostTransformNotes(generateRiffMachineNotes(selectedTrack.notes, nextOpts));
                        }}
                        className="px-2.5 py-1 rounded-[6px] bg-[var(--daw-control-bg)] border border-[var(--daw-border)] hover:border-[var(--daw-accent)] text-[10px] font-semibold cursor-pointer"
                      >
                        Preview
                      </button>
                      <button
                        type="button"
                        data-testid="riff-apply-btn"
                        onClick={() => {
                          if (!onUpdateTrack) return;
                          const nextOpts = {
                            ...riffOptions,
                            rootSemitone: sketchRootSemitone,
                            scaleId: sketchScaleId,
                          };
                          const nextNotes = generateRiffMachineNotes(selectedTrack.notes, nextOpts);
                          onRecordNotesUndoSnapshot?.(selectedTrack.id, selectedTrack.notes);
                          onUpdateTrack(selectedTrack.id, { notes: nextNotes });
                          setGhostTransformNotes(null);
                          setActiveSideTool(null);
                          setRiffFeedback(`Applied Riff Machine (${nextNotes.length} notes)`);
                          window.setTimeout(
                            () => setRiffFeedback((prev) => (prev?.includes('Riff') ? null : prev)),
                            2000
                          );
                        }}
                        className="px-3 py-1 rounded-[6px] bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] font-bold text-[10px] hover:brightness-110 cursor-pointer"
                      >
                        Apply Riff
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
            </div>
            </div>
          );
        };

        return (
          <>
            {!showDeckMinimized && (
              <div className="flex-1 flex overflow-hidden min-h-0">
                {isTabFloating(activeTab) ? (
                  <div
                    data-testid={
                      activeTab === 'sequencer'
                        ? 'sequencer-floated-placeholder'
                        : `floated-tab-placeholder-${activeTab}`
                    }
                    className="flex-1 flex flex-col items-center justify-center gap-2.5 p-6 text-center bg-white/[0.015]"
                  >
                    <div className="text-[11px] font-mono text-[#a6bbb0]">
                      <span className="font-bold text-[#e6ece9]">
                        {getDeckTabMeta(activeTab).shortTitle}
                      </span>{' '}
                      is open in a movable floating window.
                    </div>
                    <button
                      type="button"
                      data-testid={
                        activeTab === 'sequencer'
                          ? 'sequencer-placeholder-dock-btn'
                          : `dock-tab-placeholder-btn-${activeTab}`
                      }
                      onClick={() => {
                        toggleTabFloating(activeTab);
                        openTabExplicitly(activeTab);
                      }}
                      className="px-3 py-1 rounded-[7px] bg-[#57d99f] text-stone-950 font-mono text-[10px] font-bold hover:brightness-110 transition-all cursor-pointer"
                    >
                      Dock {getDeckTabMeta(activeTab).shortTitle} Back Here
                    </button>
                  </div>
                ) : (
                  renderTabSurface(activeTab, false)
                )}
              </div>
            )}

            {/* UNIVERSAL MOVABLE & 8-WAY RESIZABLE FLOATING WINDOWS FOR ANY BOTTOM DECK VIEW */}
            {effectiveFloatingTabs
              .filter((tabId) => tabId !== 'spectrum')
              .map((tabId, idx) => {
                if (!selectedTrack && tabId !== 'equalizer') return null;
                if (!allowedTabsForTrack.includes(tabId) && tabId !== 'equalizer') return null;
                const meta = getDeckTabMeta(tabId);
                const rect = floatingTabRects?.[tabId] || getDefaultFloatingRectForTab(tabId, idx);
                return (
                  <FloatingDeckWindow
                    key={`floating-${tabId}`}
                    tabId={tabId}
                    title={meta.shortTitle}
                    subtitle={
                      tabId === 'equalizer'
                        ? ableEqTargetId === 'master'
                          ? 'Master Bus'
                          : (ableEqTargetId &&
                              allTracks.find((t) => t.id === ableEqTargetId)?.name) ||
                            selectedTrack?.name ||
                            'Master Bus'
                        : selectedTrack?.name
                    }
                    icon={meta.icon}
                    accentColor={selectedTrack?.color || '#57d99f'}
                    rect={rect}
                    zIndex={88 + idx}
                    onFocus={() => onFocusFloatingTab?.(tabId)}
                    onChangeRect={(nextRect) => onChangeFloatingTabRect?.(tabId, nextRect)}
                    onDock={() => {
                      toggleTabFloating(tabId);
                      openTabExplicitly(tabId);
                    }}
                    onClose={() => toggleTabFloating(tabId)}
                  >
                    {renderTabSurface(tabId, true)}
                  </FloatingDeckWindow>
                );
              })}
          </>
        );
      })()}

      {/* Subtle Transient Action Notification */}
      {riffFeedback && (
        <div
          data-testid="piano-roll-feedback-toast"
          className="absolute right-4 top-14 z-50 px-3 py-1 rounded-[7px] liquid-glass-popover text-[10px] font-mono font-semibold text-[var(--daw-accent)] shadow-lg pointer-events-none"
        >
          {riffFeedback}
        </div>
      )}

      {/* Docked Mixer when Piano Roll is minimized or Floating Mixer portal */}
      {trackControlsPlacement === 'bottom' && (showDeckMinimized || isMixerFloating) && (
        <BottomTrackControlsBar
          allTracks={allTracks}
          selectedTrack={selectedTrack}
          isMasterSelected={isMasterSelected}
          masterVolume={masterVolume}
          masterFxChain={masterFxChain}
          onSelectTrack={onSelectTrack}
          onSelectMaster={onSelectMaster}
          onUpdateTrack={onUpdateTrack}
          onMasterVolumeChange={onMasterVolumeChange}
          onToggleTrackControlsPlacement={onToggleTrackControlsPlacement}
          onSplitTrackByChannel={onSplitTrackByChannel}
          onAutoRouteTrackMixer={onAutoRouteTrackMixer}
          onAddMidiTrack={onAddMidiTrack}
          onAddAudioTrack={onAddAudioTrack}
          onAddReturnTrack={onAddReturnTrack}
          onOpenAbleEqPro={onOpenAbleEqPro}
          onInspectTrackFx={onInspectTrackFx}
          onAddMasterFxToTarget={onAddMasterFxToTarget}
          onToggleMasterFxCard={onToggleMasterFxCard}
          onUpdateMasterFxCardMix={onUpdateMasterFxCardMix}
          onOpenMasterLimiter={onOpenMasterLimiter}
          onOpenTrackEditor={(trackId) => {
            const targetTrack = allTracks.find((t) => t.id === trackId);
            openTabExplicitly(resolvePrimaryTabForTrackDoubleClick(targetTrack));
          }}
          onMixerHeightChange={setBottomMixerHeightPx}
          isFloating={isMixerFloating}
          onToggleFloating={onToggleMixerFloating}
          isMixerMinimized={isMixerMinimized}
          onToggleMixerMinimized={onToggleMixerMinimized}
          onCloseMixer={onToggleTrackControlsPlacement}
          vcaGroups={vcaGroups}
          vcaGroupsSuspended={vcaGroupsSuspended}
          spilledBusId={spilledBusId}
          faderFlipBusId={faderFlipBusId}
          crossfaderPosition={crossfaderPosition}
          mixerViewMatrix={mixerViewMatrix}
          mixerSnapshots={mixerSnapshots}
          activeMixerSnapshotId={activeMixerSnapshotId}
          channelStripPresets={channelStripPresets}
          masterControlRoom={masterControlRoom}
          selectedTrackIds={selectedTrackIds}
          onUpdateProjectConsole={onUpdateProjectConsole}
          onAutoRouteTracksSequential={onAutoRouteTracksSequential}
          onReorderTrackFx={onReorderTrackFx}
          onCopyFxToTrack={onCopyFxToTrack}
        />
      )}

      {/* Oscilloscope-Style Note Right-Click Context Menu */}
      {noteContextMenu && selectedTrack && (() => {
        const targetIds =
          selectedNoteIds.has(noteContextMenu.noteId) && selectedNoteIds.size > 0
            ? selectedNoteIds
            : new Set([noteContextMenu.noteId]);
        const targetNotes = selectedTrack.notes.filter((n) => targetIds.has(n.id));
        const leadNote = targetNotes[0];
        if (!leadNote) return null;

        const transposeNotes = (deltaSt: number) => {
          if (!onUpdateTrack) return;
          onRecordNotesUndoSnapshot?.(selectedTrack.id, selectedTrack.notes);
          onUpdateTrack(selectedTrack.id, {
            notes: selectedTrack.notes.map((n) =>
              targetIds.has(n.id)
                ? { ...n, pitch: Math.max(0, Math.min(127, n.pitch + deltaSt)) }
                : n
            ),
          });
        };

        const items: DawContextMenuItem[] = [
          {
            id: 'copy-notes',
            label: targetNotes.length > 1 ? `Copy ${targetNotes.length} Notes` : 'Copy Note',
            shortcut: '⌘C',
            icon: <Copy className="w-3 h-3" />,
            onSelect: () => {
              const copied = copyNotesToPianoRollClipboard(
                selectedTrack.notes,
                targetIds,
                selectedTrack.id
              );
              if (copied) {
                setPianoRollClipboard(copied);
                setRiffFeedback(`Copied ${copied.notes.length} note${copied.notes.length > 1 ? 's' : ''}`);
              }
            },
          },
          {
            id: 'dup-notes',
            label: targetNotes.length > 1 ? 'Duplicate Selection' : 'Duplicate Note',
            shortcut: '⌘D',
            icon: <CopyPlus className="w-3 h-3" />,
            onSelect: () => {
              if (!onUpdateTrack) return;
              const dup = duplicateSelectedNotes(selectedTrack.notes, targetIds, noteDuration);
              if (dup.duplicatedIds.length > 0) {
                onRecordNotesUndoSnapshot?.(selectedTrack.id, selectedTrack.notes);
                onUpdateTrack(selectedTrack.id, { notes: dup.nextNotes });
                selectNoteSet(new Set(dup.duplicatedIds), dup.duplicatedIds[0] ?? null);
              }
            },
          },
          {
            id: 'paste-notes',
            label: 'Paste Notes Here',
            shortcut: '⌘V',
            icon: <ClipboardPaste className="w-3 h-3" />,
            disabled: !pianoRollClipboard || pianoRollClipboard.notes.length === 0,
            onSelect: () => {
              if (!onUpdateTrack || !pianoRollClipboard) return;
              const anchorBeat =
                localPreviewState !== 'stopped' ? localPreviewBeat : audioEngine.getPlayheadBeat();
              const pasted = pastePianoRollClipboard({
                existingNotes: selectedTrack.notes,
                clipboard: pianoRollClipboard,
                targetTrackId: selectedTrack.id,
                playheadBeat: anchorBeat,
                fallbackStepBeats: noteDuration,
              });
              if (pasted.pastedIds.length > 0) {
                onRecordNotesUndoSnapshot?.(selectedTrack.id, selectedTrack.notes);
                onUpdateTrack(selectedTrack.id, { notes: pasted.nextNotes });
                selectNoteSet(new Set(pasted.pastedIds), pasted.pastedIds[0] ?? null);
              }
            },
          },
          { id: 'sep-1', type: 'separator' },
          {
            id: 'quantize-notes',
            label: 'Quantize to Grid',
            shortcut: 'Q',
            icon: <Magnet className="w-3 h-3" />,
            onSelect: () => {
              if (!onUpdateTrack) return;
              onRecordNotesUndoSnapshot?.(selectedTrack.id, selectedTrack.notes);
              const qStep = effectiveGrid.snapStepBeats;
              const updated = selectedTrack.notes.map((n) => {
                if (!targetIds.has(n.id)) return n;
                const snapped = Math.max(0, Math.round(n.startBeat / qStep) * qStep);
                return { ...n, startBeat: snapped };
              });
              onUpdateTrack(selectedTrack.id, { notes: updated });
            },
          },
          {
            id: 'chop-half',
            label: 'Chop Note in Half',
            icon: <Scissors className="w-3 h-3" />,
            onSelect: () => {
              if (!onUpdateTrack) return;
              onRecordNotesUndoSnapshot?.(selectedTrack.id, selectedTrack.notes);
              onUpdateTrack(selectedTrack.id, {
                notes: chopNoteAtBeat(
                  selectedTrack.notes,
                  leadNote.id,
                  leadNote.startBeat + leadNote.durationBeats * 0.5
                ),
              });
            },
          },
          ...(!noteContextMenu.isDrum
            ? ([
                {
                  id: 'toggle-slide',
                  label: leadNote.isSlide ? 'Disable Slide' : 'Enable Slide',
                  shortcut: 'S',
                  checked: Boolean(leadNote.isSlide),
                  icon: <TrendingUp className="w-3 h-3" />,
                  onSelect: () => {
                    if (!onUpdateTrack) return;
                    onRecordNotesUndoSnapshot?.(selectedTrack.id, selectedTrack.notes);
                    onUpdateTrack(selectedTrack.id, {
                      notes: toggleSlideOnNotes(selectedTrack.notes, targetIds),
                    });
                  },
                },
                {
                  id: 'snap-scale',
                  label: 'Snap to Active Scale',
                  shortcut: '⌥K',
                  icon: <Sparkles className="w-3 h-3" />,
                  onSelect: () => {
                    if (!onUpdateTrack) return;
                    onRecordNotesUndoSnapshot?.(selectedTrack.id, selectedTrack.notes);
                    onUpdateTrack(selectedTrack.id, {
                      notes: snapMidiNotesToScale({
                        notes: selectedTrack.notes,
                        rootSemitone: sketchRootSemitone,
                        scaleId: sketchScaleId,
                        selectedNoteIds: targetIds,
                      }),
                    });
                  },
                },
                { id: 'sep-2', type: 'separator' },
                {
                  id: 'oct-up',
                  label: 'Transpose +1 Octave (+12 st)',
                  onSelect: () => transposeNotes(12),
                },
                {
                  id: 'oct-down',
                  label: 'Transpose -1 Octave (-12 st)',
                  onSelect: () => transposeNotes(-12),
                },
              ] as DawContextMenuItem[])
            : []),
          { id: 'sep-3', type: 'separator' },
          {
            id: 'delete-notes',
            label: targetNotes.length > 1 ? `Delete ${targetNotes.length} Notes` : 'Delete Note',
            shortcut: 'Del',
            danger: true,
            icon: <Trash2 className="w-3 h-3" />,
            onSelect: () => {
              if (targetIds.size > 1 && onUpdateTrack) {
                onRecordNotesUndoSnapshot?.(selectedTrack.id, selectedTrack.notes);
                onUpdateTrack(selectedTrack.id, {
                  notes: filterOutNoteIds(selectedTrack.notes, targetIds),
                });
                selectSingleNote(null);
              } else {
                onDeleteNote(leadNote.id);
                const next = new Set(selectedNoteIds);
                next.delete(leadNote.id);
                selectNoteSet(next);
              }
            },
          },
        ];

        return (
          <DawContextMenu
            x={noteContextMenu.x}
            y={noteContextMenu.y}
            title={
              targetNotes.length > 1
                ? `${targetNotes.length} Notes Selected`
                : noteContextMenu.isDrum
                ? 'Drum Hit Actions'
                : `Note ${formatMidiPitchName(leadNote.pitch)}`
            }
            items={items}
            onClose={() => setNoteContextMenu(null)}
          />
        );
      })()}
    </div>
  );
};
