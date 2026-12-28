/**
 * AbleMini Pi Audio OS - Mint Mocha DAW
 * Ultra-fast, minimal, direct track controls, simple effects, endless piano roll, and audio sample loading.
 * Features:
 * - Undo (Ctrl+Z) & Redo (Ctrl+Y / Ctrl+Shift+Z)
 * - Best-in-class Auto-Save (15s/30s/1m/5m/Off) & Desktop Project Backup (.ablemini / .json)
 * - VST 2 & 3 Plugin Architecture (Instruments & Audio Effects with floating GUIs)
 * - Drag-and-drop VST effects onto timeline tracks and effect racks
 * - Real hardware MIDI controller support (Novation MK4, MPK, KeyLab) with MIDI Learn
 */

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AudioEngine } from './audio/AudioEngine';
import { LiveAudioRecorder, type LiveRecordingPreviewSnapshot } from './audio/LiveAudioRecorder';
import { ModulationEngine } from './audio/ModulationEngine';
import {
  AudioClipData,
  AutomationLane,
  AutomationRecordMode,
  DrumPad,
  KeyInstrumentId,
  KeyInstrumentSettings,
  MasterFxCardNode,
  MasterFxChainNode,
  MasterFxId,
  MasterLimiterClipperState,
  MidiClipData,
  MidiNote,
  ModulatorMapping,
  ProjectState,
  Track,
  UltimateSequencerState,
  UniversalMacroKnob,
  VcaGroup,
  MixerViewMatrixState,
  MixerSnapshot,
  ChannelStripPreset,
  MasterControlRoomState,
  VstPluginDefinition,
  VstPluginInstance,
} from './types/daw';
import {
  RETURN_SLOT_LETTERS,
  createDefaultDrumPads,
  createDefaultMasterDynamics,
  createDefaultProject,
  createDefaultUniversalKnobs,
  createReturnTrack,
} from './utils/defaults';
import { getRandomDarkTrackColor } from './utils/trackAppearance';
import {
  MASTER_FX_CATALOG,
  createMasterFxCard,
} from './utils/masterFxRack';
import { AETHER_WAVE_CATALOG_ITEM } from './utils/aetherWave';
import { ABLE_REEL_PRO_CATALOG_ITEM } from './utils/ableReelPro';
import { createDefaultKeyInstrumentSettings } from './utils/keyInstruments';
import { TopBar } from './components/TopBar';
import { SideDashboard } from './components/SideDashboard';
import {
  ArrangementTimeline,
  DroppedAssetPayload,
  RenderClipInPlaceTarget,
  TimelineSelection,
} from './components/ArrangementTimeline';
import { PianoRollDeck } from './components/PianoRollDeck';
import { UniversalKnobsPanel } from './components/UniversalKnobsPanel';
import { MasterDynamicsModal } from './components/MasterDynamicsModal';
import { SpectrumPlacementMode } from './components/SpectrumAnalyzerPanel';
import {
  BottomRightSpectrumDims,
  FloatingSpectrumRect,
  SpectrumHostOverlay,
} from './components/SpectrumHostOverlay';
import { AudioExporter } from './components/AudioExporter';
import { MidiSettingsModal } from './components/MidiSettingsModal';
import { AudioSettingsModal } from './components/AudioSettingsModal';
import {
  type AudioDeviceOption,
  type AudioSettingsState,
  DEFAULT_AUDIO_SETTINGS,
  DEFAULT_WARPING_SETTINGS,
  mergeAudioSettingsState,
} from './utils/audioDriverSettings';
import {
  type AutomationOpenSource,
  DEFAULT_KNOB_AUTOMATION_AUTO_CLOSE_MS,
  clampKnobAutomationAutoCloseMs,
  resolveNextAutomationOpenSource,
  shouldAutoCloseKnobAutomation,
} from './utils/knobAutomationAutoClose';
import {
  PIANO_KEYS_SET_1,
  buildTrackPresetForPianoSkin,
  isPianoKeysSet1Track,
} from './utils/pianoKeysStage';
import { mergeOverlappingSamePitchNotes } from './utils/pianoRollSelection';
import { VstPluginWindow } from './components/VstPluginWindow';
import { SpecularCursorGlow } from './components/SpecularCursorGlow';
import { BUILTIN_VST_PLUGINS, createVstInstance, getVstDefinition } from './utils/vstPlugins';
import { NativeVstBridge } from './utils/nativeVstBridge';
import {
  MidiManager,
  WebMidiDevice,
  MidiMapping,
  MidiActivityEvent,
  MidiTargetAction,
} from './utils/midiManager';
import { SampleItem, generateSampleAudioBuffer } from './utils/sampleLibrary';
import {
  UserCustomSample,
  ensureUserCustomSampleBuffer,
  restoreUserCustomSamplesToAudioEngine,
} from './utils/customSampleStorage';
import { computeSampleDurationBeats } from './utils/customSampleMath';
import { FloatingDeckWindowRect } from './components/FloatingDeckWindow';
import { snapSplitBeatToZeroCrossing } from './utils/audioDeclick';
import {
  GridClipSliceRef,
  SelectedClipRef,
  UnifiedGridSelection,
  buildAudioClipUpdates,
  clampClipResizeBounds,
  createEmptyMidiClipOnTrack,
  deleteClipsInTracks,
  duplicateClipsInTracks,
  ensureTrackMidiClipsCoverNotes,
  expandMidiClipWithNotes,
  getTrackAudioClips,
  getTrackMidiClips,
  mergeExtendedAudioClips,
  mergeExtendedMidiClips,
  moveGridSlicesByDelta,
  moveMidiClipWithNotes,
  moveSelectedClipsByDelta,
  quantizeMidiNotes,
  reorderTracksInList,
  resolveNonOverlappingAudioClips,
  resolveNonOverlappingMidiClipsAndNotes,
  sliceAudioClipRange,
  sliceMidiClipAndNotes,
  slicePeaksRange,
} from './utils/timelineClips';
import { STUDIO_INSPIRATION_QUOTES } from './data/dawTutorialSlides';
import {
  DawTutorialFlashcardsModal,
  DawWelcomeOverlay,
} from './components/DawTutorialModal';
import {
  TimelineClipboardItem,
  copyFromTimelineSelection,
  copyFromWholeClip,
  pasteClipboardOntoTracks,
} from './utils/timelineClipboard';
import {
  DEFAULT_GLOBAL_GLOW,
  DEFAULT_GLOBAL_GLOW_LEVEL,
  DawColorMode,
  DawDisplaySettings,
  DawThemeId,
  applyDawAppearanceToRoot,
  loadDawAppearanceState,
  saveDawAppearanceState,
} from './utils/dawTheme';
import { computeWarpedClipDurationBeats } from './utils/bpmDetector';
import { evaluateAutoWarpDecision } from './utils/clipWarping';
import { createDefaultUltimateSequencer } from './utils/ultimateSequencer';
import {
  applyLiveKnobAutomationEdit,
  focusAutomationLaneForParam,
  upsertAutomationPoint,
} from './utils/automationEngine';
import {
  applyFxCardToClipInTrack,
  createModulatorDevice,
  normalizeLoadedProjectState,
  resolveVstOrStockToMasterFxId,
  reverseAudioClip,
  reverseDrumPad,
  reverseMidiClipNotesOnTrack,
} from './utils/fxDropRouting';
import {
  cascadeGroupColorToChildren,
  isGroupTrack,
  isReturnTrack,
  ungroupTracks,
  wrapTracksInGroup,
} from './utils/trackGrouping';
import { CompactHudPill } from './components/CompactHudPill';
import { CommandPaletteModal } from './components/CommandPaletteModal';
import { HistorySnapshotsDrawer } from './components/HistorySnapshotsDrawer';
import { computeAutoMixerRoute, splitTrackIntoChannelTracks } from './utils/midiWorkflows';
import {
  cloneFxCardForTrackCopy,
  computeSequentialAutoMixerRoutes,
  reorderFxChainSlot,
} from './utils/ableConsolePro';
import { resolvePrimaryTabForTrackDoubleClick } from './utils/mixerRoutingMath';
import type { PitchEditorSessionState } from './types/pitchEditor';
import type { HarmonyTrackSpec } from './utils/pitchEditorMath';
import {
  BottomDeckTabId,
  CommandPaletteAction,
  FocusModeSnapshot,
  LabeledHistoryEntry,
  ProjectTimelineSnapshot,
  WorkspaceLayoutState,
  WorkspacePresetId,
  createNamedSnapshot,
  enterFocusModeState,
  exitFocusModeState,
  getWorkspacePresetById,
  resolveAdaptiveBottomTabForClip,
  trimNamedSnapshots,
} from './utils/workspaceManager';
import {
  AudioBufferSliceSource,
  buildMelodicInstrumentAdaptationPatch,
  buildSequencerAdaptationPatch,
  buildSlicedDrumTrackPatch,
  findTargetAudioClipOnTrack,
} from './utils/clipConversion';

const TIMELINE_SNAPSHOTS_STORAGE_KEY = 'ablemini_timeline_snapshots_v1';

export default function App() {
  const [project, setProject] = useState<ProjectState>(() => {
    const saved = localStorage.getItem('ablemini_mint_mocha_state');
    if (saved) {
      try {
        return normalizeLoadedProjectState(JSON.parse(saved));
      } catch {
        // fallback
      }
    }
    return createDefaultProject();
  });

  // Whole-DAW Theme, Color Mode, Apple Translucent Liquid Glass, Contrast & Display Density state
  const [initialAppearance] = useState(() => loadDawAppearanceState());
  const [dawThemeId, setDawThemeId] = useState<DawThemeId>(initialAppearance.themeId);
  const [colorMode, setColorMode] = useState<DawColorMode>(initialAppearance.colorMode);
  const [glassBlend, setGlassBlend] = useState<number>(initialAppearance.glassBlend);
  const [highContrast, setHighContrast] = useState<boolean>(initialAppearance.highContrast);
  const [highContrastLevel, setHighContrastLevel] = useState<number>(
    initialAppearance.highContrastLevel
  );
  const [globalGlowEnabled, setGlobalGlowEnabled] = useState<boolean>(
    initialAppearance.globalGlowEnabled ?? DEFAULT_GLOBAL_GLOW
  );
  const [globalGlowLevel, setGlobalGlowLevel] = useState<number>(
    initialAppearance.globalGlowLevel ?? DEFAULT_GLOBAL_GLOW_LEVEL
  );
  const [allTracksSolidMatte, setAllTracksSolidMatte] = useState<boolean>(
    Boolean(initialAppearance.allTracksSolidMatte)
  );
  const [displaySettings, setDisplaySettings] = useState<DawDisplaySettings>(
    initialAppearance.display
  );
  const [timelineClipboard, setTimelineClipboard] = useState<TimelineClipboardItem | null>(null);
  const [dockOverlayPx, setDockOverlayPx] = useState<number>(330);

  useLayoutEffect(() => {
    applyDawAppearanceToRoot(
      dawThemeId,
      glassBlend,
      highContrast,
      highContrastLevel,
      colorMode,
      displaySettings,
      globalGlowEnabled,
      globalGlowLevel
    );
    saveDawAppearanceState({
      themeId: dawThemeId,
      colorMode,
      glassBlend,
      highContrast,
      highContrastLevel,
      globalGlowEnabled,
      globalGlowLevel,
      allTracksSolidMatte,
      display: displaySettings,
    });
  }, [
    dawThemeId,
    colorMode,
    glassBlend,
    highContrast,
    highContrastLevel,
    globalGlowEnabled,
    globalGlowLevel,
    allTracksSolidMatte,
    displaySettings,
  ]);

  // Undo / Redo History Stacks & Timeline Snapshots
  const [historyStack, setHistoryStack] = useState<ProjectState[]>([]);
  const [redoStack, setRedoStack] = useState<ProjectState[]>([]);
  const [labeledHistoryEntries, setLabeledHistoryEntries] = useState<LabeledHistoryEntry[]>([]);
  const [namedSnapshots, setNamedSnapshots] = useState<ProjectTimelineSnapshot[]>(() => {
    try {
      const raw = localStorage.getItem(TIMELINE_SNAPSHOTS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore storage failure
    }
    return [];
  });

  // Workspace Ergonomics: Auto-Hide Proximity Wake, Focus Mode, Presets, Pin Lock, Palette & History Drawer
  const [autoHidePanels, setAutoHidePanels] = useState<boolean>(true);
  const [isBrowserMinimized, setIsBrowserMinimized] = useState<boolean>(false);
  const [isTrackControlsMinimized, setIsTrackControlsMinimized] = useState<boolean>(false);
  const [trackControlsPlacement, setTrackControlsPlacement] = useState<'timeline' | 'bottom'>(() => {
    try {
      const saved = localStorage.getItem('ablemini_track_controls_placement');
      if (saved === 'bottom' || saved === 'timeline') return saved;
    } catch {
      // ignore
    }
    return 'bottom';
  });
  useEffect(() => {
    try {
      localStorage.setItem('ablemini_track_controls_placement', trackControlsPlacement);
    } catch {
      // ignore
    }
  }, [trackControlsPlacement]);
  const [isMixerFloating, setIsMixerFloating] = useState<boolean>(() => {
    try {
      return localStorage.getItem('ablemini_mixer_floating') === 'true';
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem('ablemini_mixer_floating', String(isMixerFloating));
    } catch {
      // ignore
    }
  }, [isMixerFloating]);
  const [isMixerMinimized, setIsMixerMinimized] = useState<boolean>(() => {
    try {
      return localStorage.getItem('ablemini_mixer_minimized') === 'true';
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem('ablemini_mixer_minimized', String(isMixerMinimized));
    } catch {
      // ignore
    }
  }, [isMixerMinimized]);
  const [isDeckMinimized, setIsDeckMinimized] = useState<boolean>(true);
  const deckAutoHideGraceUntilRef = useRef<number>(0);
  const manualDeckMinimizeUntilRef = useRef<number>(0);
  const [isDeckPinned, setIsDeckPinned] = useState<boolean>(false);
  const [preferredDeckTab, setPreferredDeckTab] = useState<BottomDeckTabId | undefined>(undefined);
  const [activeWorkspacePreset, setActiveWorkspacePreset] = useState<WorkspacePresetId>('compose');
  const [focusModeSnapshot, setFocusModeSnapshot] = useState<FocusModeSnapshot>({
    active: false,
    restoreLayout: null,
  });
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState<boolean>(false);
  const [isHistoryDrawerOpen, setIsHistoryDrawerOpen] = useState<boolean>(false);

  useEffect(() => {
    try {
      localStorage.setItem(TIMELINE_SNAPSHOTS_STORAGE_KEY, JSON.stringify(namedSnapshots));
    } catch {
      // quota
    }
  }, [namedSnapshots]);

  // Auto-Save State & Timers
  const [autoSaveIntervalSec, setAutoSaveIntervalSec] = useState<number>(30);
  const [lastSavedText, setLastSavedText] = useState<string>('Just now');
  const [lastSavedTimestamp, setLastSavedTimestamp] = useState<number>(Date.now());

  // VST Plugin Floating Window
  const [activeVstModal, setActiveVstModal] = useState<{
    instance: VstPluginInstance;
    trackName: string;
    trackId: string;
  } | null>(null);

  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [isMetronomeOn, setIsMetronomeOn] = useState<boolean>(false);
  const [isExportOpen, setIsExportOpen] = useState<boolean>(false);
  const [isUniversalKnobsOpen, setIsUniversalKnobsOpen] = useState<boolean>(false);
  const [isMasterLimiterOpen, setIsMasterLimiterOpen] = useState<boolean>(false);
  const [ableEqTarget, setAbleEqTarget] = useState<'master' | string | null>(null);
  const [smartWarpPrompt, setSmartWarpPrompt] = useState<{
    trackId: string;
    clipId: string;
    clipName: string;
    detectedBpm: number;
  } | null>(null);
  const [selectedTimelineClip, setSelectedTimelineClip] = useState<{
    trackId: string;
    clipId: string;
    clipKind: 'audio' | 'midi';
  } | null>(null);
  const selectedTimelineClipRef = useRef(selectedTimelineClip);
  selectedTimelineClipRef.current = selectedTimelineClip;

  const [isWelcomeOpen, setIsWelcomeOpen] = useState<boolean>(() => {
    const isAutostart =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('autostart') === '1';
    return !isAutostart && project.tracks.length === 0;
  });
  const [isTutorialOpen, setIsTutorialOpen] = useState<boolean>(false);
  const [tutorialInitialMode, setTutorialInitialMode] = useState<'flashcards' | 'first-song'>('flashcards');
  const [welcomeQuoteIndex, setWelcomeQuoteIndex] = useState<number>(() =>
    Math.floor(Math.random() * STUDIO_INSPIRATION_QUOTES.length)
  );
  const [selectedTrackIds, setSelectedTrackIds] = useState<string[]>(() =>
    project.selectedTrackId ? [project.selectedTrackId] : []
  );
  const [openPianoRollSignal, setOpenPianoRollSignal] = useState<{
    trackId: string;
    openTab?: BottomDeckTabId;
    clipId?: string;
    fxInstanceId?: string;
    seq: number;
  }>({ trackId: '', openTab: 'piano', seq: 0 });
  const [spectrumTargetSource, setSpectrumTargetSource] = useState<'auto' | 'master' | 'all' | string>('master');
  const [spectrumPlacement, setSpectrumPlacement] = useState<SpectrumPlacementMode>('dock');
  const [isSpectrumDeckOpen, setIsSpectrumDeckOpen] = useState<boolean>(false);
  const [bottomRightSpectrumDims, setBottomRightSpectrumDims] = useState<BottomRightSpectrumDims>(() => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
    return { width: Math.max(360, Math.min(520, Math.round(vw * 0.36))), height: 330 };
  });
  const [ceilingSpectrumHeight, setCeilingSpectrumHeight] = useState<number>(104);
  const [floatingSpectrumRect, setFloatingSpectrumRect] = useState<FloatingSpectrumRect>(() => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
    const width = Math.min(560, Math.max(360, vw - 120));
    const height = 276;
    return {
      x: Math.max(24, vw - width - 32),
      y: Math.max(64, vh - height - 64),
      width,
      height,
    };
  });
  const [floatingDeckTabs, setFloatingDeckTabs] = useState<BottomDeckTabId[]>([]);
  const [floatingTabRects, setFloatingTabRects] = useState<
    Partial<Record<BottomDeckTabId, FloatingDeckWindowRect>>
  >({});

  const handleToggleTabFloating = useCallback((tabId: BottomDeckTabId) => {
    if (tabId === 'spectrum') {
      setIsSpectrumDeckOpen(true);
      setSpectrumPlacement((prev) => (prev === 'floating' ? 'dock' : 'floating'));
      return;
    }
    setFloatingDeckTabs((prev) => {
      if (prev.includes(tabId)) {
        return prev.filter((id) => id !== tabId);
      }
      // Piano roll & drum lanes share scrollRef, so keep at most one roll grid floating
      const conflictTab = tabId === 'piano' ? 'drumlanes' : tabId === 'drumlanes' ? 'piano' : null;
      const filtered = conflictTab ? prev.filter((id) => id !== conflictTab) : prev;
      return [...filtered, tabId];
    });
  }, []);

  const handleFocusFloatingTab = useCallback((tabId: BottomDeckTabId) => {
    setFloatingDeckTabs((prev) => {
      if (!prev.includes(tabId) || prev[prev.length - 1] === tabId) return prev;
      return [...prev.filter((id) => id !== tabId), tabId];
    });
  }, []);

  const handleChangeFloatingTabRect = useCallback(
    (tabId: BottomDeckTabId, nextRect: FloatingDeckWindowRect) => {
      setFloatingTabRects((prev) => ({ ...prev, [tabId]: nextRect }));
    },
    []
  );

  const handleDockAllFloatingTabs = useCallback(() => {
    setFloatingDeckTabs([]);
    setSpectrumPlacement((prev) => (prev === 'floating' ? 'dock' : prev));
  }, []);
  const [focusedAutomationParam, setFocusedAutomationParam] = useState<{
    trackId: string;
    paramId: string;
  } | null>(null);
  const [appErrorNotice, setAppErrorNotice] = useState<string | null>(null);
  const touchingAutomationRef = useRef<{
    trackId: string;
    paramId: string;
    latched: boolean;
  } | null>(null);
  const isMasterSelected = isSpectrumDeckOpen && spectrumTargetSource === 'master';

  const getDefaultTabForTrack = (trk?: Track): BottomDeckTabId => {
    return resolvePrimaryTabForTrackDoubleClick(trk);
  };

  const handleOpenSpectrumAnalyzer = (target: 'auto' | 'master' | 'all' | string = 'master') => {
    const resolvedTarget =
      target === 'auto'
        ? 'auto'
        : target === 'all'
        ? 'all'
        : target !== 'master' && projectRef.current.tracks.some((t) => t.id === target)
        ? target
        : 'master';
    setSpectrumTargetSource(resolvedTarget);
    setIsSpectrumDeckOpen(true);
    if (resolvedTarget !== 'master' && resolvedTarget !== 'auto' && resolvedTarget !== 'all') {
      setProject((p) => ({ ...p, selectedTrackId: resolvedTarget }));
    }
    if (spectrumPlacement === 'dock') {
      setOpenPianoRollSignal((prev) => ({
        trackId:
          resolvedTarget === 'master' || resolvedTarget === 'auto' || resolvedTarget === 'all'
            ? projectRef.current.selectedTrackId || '__master__'
            : resolvedTarget,
        openTab: 'spectrum',
        seq: prev.seq + 1,
      }));
    }
  };

  const handleChangeSpectrumPlacement = (nextPlacement: SpectrumPlacementMode) => {
    setSpectrumPlacement(nextPlacement);
    setIsSpectrumDeckOpen(true);
    if (nextPlacement === 'dock') {
      setOpenPianoRollSignal((prev) => ({
        trackId: projectRef.current.selectedTrackId || '__master__',
        openTab: 'spectrum',
        seq: prev.seq + 1,
      }));
    } else {
      const trk = activeTrackRef.current;
      if (trk) {
        setOpenPianoRollSignal((prev) => ({
          trackId: trk.id,
          openTab: getDefaultTabForTrack(trk),
          seq: prev.seq + 1,
        }));
      }
    }
  };

  const handleToggleSideSpectrum = () => {
    if (isSpectrumDeckOpen && spectrumPlacement === 'bottom-right') {
      setIsSpectrumDeckOpen(false);
      return;
    }
    if (!isSpectrumDeckOpen && activeTrackRef.current) {
      setSpectrumTargetSource('auto');
    }
    handleChangeSpectrumPlacement('bottom-right');
  };

  // MIDI Controller States (Novation Launchkey MK4, MPK, KeyLab, etc.)
  const [midiDevices, setMidiDevices] = useState<WebMidiDevice[]>([]);
  const [isMidiModalOpen, setIsMidiModalOpen] = useState<boolean>(false);
  const [isAudioSettingsModalOpen, setIsAudioSettingsModalOpen] = useState<boolean>(false);
  const [audioSettings, setAudioSettings] = useState<AudioSettingsState>(() => {
    try {
      const saved = localStorage.getItem('ablemini_audio_settings');
      if (saved) {
        return mergeAudioSettingsState(DEFAULT_AUDIO_SETTINGS, JSON.parse(saved));
      }
    } catch {
      // ignore
    }
    return mergeAudioSettingsState(DEFAULT_AUDIO_SETTINGS, {});
  });

  useEffect(() => {
    try {
      localStorage.setItem('ablemini_audio_settings', JSON.stringify(audioSettings));
    } catch {
      // ignore
    }
  }, [audioSettings]);

  const liveRecorder = LiveAudioRecorder.getInstance();
  const [liveRecordingPreview, setLiveRecordingPreview] = useState<LiveRecordingPreviewSnapshot | null>(null);
  const [trackInputDevices, setTrackInputDevices] = useState<AudioDeviceOption[]>([]);

  useEffect(() => {
    let cancelled = false;
    const refreshInputs = async () => {
      const list = await liveRecorder.enumerateInputDevices(false);
      if (!cancelled) setTrackInputDevices(list);
    };
    void refreshInputs();
    const md = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
    const onChange = () => void refreshInputs();
    md?.addEventListener?.('devicechange', onChange);
    return () => {
      cancelled = true;
      md?.removeEventListener?.('devicechange', onChange);
    };
  }, [liveRecorder]);

  useEffect(() => {
    if (!isRecording) {
      setLiveRecordingPreview(null);
      return;
    }
    let rafId = 0;
    const poll = () => {
      const snap = liveRecorder.getLiveRecordingSnapshot(audioEngine.getPlayheadBeat());
      setLiveRecordingPreview(snap);
      if (liveRecorder.isRecording()) {
        rafId = requestAnimationFrame(poll);
      }
    };
    rafId = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(rafId);
  }, [isRecording, liveRecorder]);

  const [isMidiLearning, setIsMidiLearning] = useState<boolean>(false);
  const [learningTarget, setLearningTarget] = useState<MidiTargetAction | null>(null);
  const [lastMidiActivity, setLastMidiActivity] = useState<MidiActivityEvent | null>(null);
  const [isMidiActive, setIsMidiActive] = useState<boolean>(false);
  const [midiMappings, setMidiMappings] = useState<MidiMapping[]>(() => MidiManager.getInstance().getMappings());

  const audioEngine = AudioEngine.getInstance();
  const midiManager = MidiManager.getInstance();
  const midiLedTimerRef = useRef<number | null>(null);
  const projectRef = useRef(project);

  // Helper to push state onto undo stack before modifying
  const pushUndoSnapshot = (label: string = 'Edit Project') => {
    const snap = projectRef.current;
    setHistoryStack((prev) => [...prev.slice(-25), snap]);
    setRedoStack([]);
    setLabeledHistoryEntries((prev) => [
      ...prev.slice(-25),
      {
        id: `hist_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        label,
        timestamp: Date.now(),
        project: snap,
      },
    ]);
  };

  const handleRestoreProjectSnapshot = (nextProject: ProjectState) => {
    const normalized = normalizeLoadedProjectState(JSON.parse(JSON.stringify(nextProject)));
    setHistoryStack((prev) => [...prev.slice(-25), projectRef.current]);
    setRedoStack([]);
    projectRef.current = normalized;
    setProject(normalized);
  };

  const handleCreateNamedSnapshot = (name: string) => {
    const created = createNamedSnapshot(name, projectRef.current);
    setNamedSnapshots((prev) => trimNamedSnapshots([...prev, created], 16));
  };

  const handleUndo = () => {
    if (historyStack.length === 0) return;
    const previous = historyStack[historyStack.length - 1];
    const currentSnapshot = projectRef.current;
    setRedoStack((prev) => [...prev, currentSnapshot]);
    setHistoryStack((prev) => prev.slice(0, -1));
    setLabeledHistoryEntries((prev) => prev.slice(0, -1));
    projectRef.current = previous;
    setProject(previous);
  };
  const handleUndoRef = useRef(handleUndo);
  handleUndoRef.current = handleUndo;

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    const currentSnapshot = projectRef.current;
    setHistoryStack((prev) => [...prev, currentSnapshot]);
    setRedoStack((prev) => prev.slice(0, -1));
    setLabeledHistoryEntries((prev) => [
      ...prev.slice(-25),
      {
        id: `hist_${Date.now().toString(36)}_redo`,
        label: 'Redo State',
        timestamp: Date.now(),
        project: currentSnapshot,
      },
    ]);
    projectRef.current = next;
    setProject(next);
  };
  const handleRedoRef = useRef(handleRedo);
  handleRedoRef.current = handleRedo;

  useEffect(() => {
    projectRef.current = project;
  }, [project]);

  const userSamplesRestoredRef = useRef<boolean>(false);

  // Restore permanent user samples & IndexedDB PCM waveform caches on boot
  useEffect(() => {
    const hydrateProjectPcm = () => {
      const ids = new Set<string>();
      for (const t of projectRef.current.tracks) {
        if (t.sampleBufferId) ids.add(t.sampleBufferId);
        for (const ac of getTrackAudioClips(t)) {
          if (ac.bufferId) ids.add(ac.bufferId);
        }
        for (const pad of t.drumPads || []) {
          if (pad.bufferId) ids.add(pad.bufferId);
        }
      }
      ids.forEach((id) => {
        void audioEngine.hydrateBufferFromCache(id);
      });
    };
    hydrateProjectPcm();

    const restoreOnce = async () => {
      if (userSamplesRestoredRef.current) return;
      await restoreUserCustomSamplesToAudioEngine();
      hydrateProjectPcm();
      if (audioEngine.getContext()) {
        userSamplesRestoredRef.current = true;
      }
    };
    audioEngine.onContextInitialized = () => {
      void restoreOnce();
    };
    audioEngine.onBeforePlayback = () => restoreOnce();
    void restoreOnce();
  }, [audioEngine]);

  // Periodic Auto-Save
  useEffect(() => {
    if (autoSaveIntervalSec <= 0) return;
    const interval = setInterval(() => {
      try {
        localStorage.setItem('ablemini_mint_mocha_state', JSON.stringify(projectRef.current));
        setLastSavedTimestamp(Date.now());
        setLastSavedText('Just now');
      } catch {
        // quota
      }
    }, autoSaveIntervalSec * 1000);
    return () => clearInterval(interval);
  }, [autoSaveIntervalSec]);

  // Human-readable "Saved X ago" text ticker
  useEffect(() => {
    const timer = setInterval(() => {
      const diffSec = Math.floor((Date.now() - lastSavedTimestamp) / 1000);
      if (diffSec < 6) {
        setLastSavedText('Just now');
      } else if (diffSec < 60) {
        setLastSavedText(`Saved ${diffSec}s ago`);
      } else {
        const min = Math.floor(diffSec / 60);
        setLastSavedText(`Saved ${min}m ago`);
      }
    }, 4000);
    return () => clearInterval(timer);
  }, [lastSavedTimestamp]);

  const handleSaveProjectNow = () => {
    try {
      localStorage.setItem('ablemini_mint_mocha_state', JSON.stringify(projectRef.current));
      setLastSavedTimestamp(Date.now());
      setLastSavedText('Just now');
    } catch {
      // quota
    }
  };

  // Export Desktop Project File (.ablemini JSON)
  const handleExportProjectFile = () => {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(project, null, 2));
    const dlAnchorElem = document.createElement('a');
    dlAnchorElem.setAttribute('href', dataStr);
    const cleanName = (project.name || 'mint_mocha_project').toLowerCase().replace(/[^a-z0-9_-]/g, '_');
    dlAnchorElem.setAttribute('download', `${cleanName}.ablemini`);
    dlAnchorElem.click();
  };

  // Import Desktop Project File (.ablemini or .json)
  const handleImportProjectFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (parsed && Array.isArray(parsed.tracks)) {
        pushUndoSnapshot();
        setProject(normalizeLoadedProjectState(parsed));
      } else {
        alert('Invalid project file format.');
      }
    } catch {
      alert(`Could not load project file "${file.name}".`);
    }
  };

  // Sync Audio DSP with tracks (register groups first or update child bus routing)
  useEffect(() => {
    const groups = project.tracks.filter((t) => isGroupTrack(t));
    const nonGroups = project.tracks.filter((t) => !isGroupTrack(t));
    groups.forEach((t) => audioEngine.registerTrack(t));
    nonGroups.forEach((t) => audioEngine.registerTrack(t));
  }, [project.tracks, audioEngine]);

  // Sync Real-Time LFO & Envelope Follower Modulation Engine with Project
  useEffect(() => {
    const modEngine = ModulationEngine.getInstance();
    modEngine.syncProject(project.tracks, project.bpm);
  }, [project.tracks, project.bpm]);

  useEffect(() => {
    const modEngine = ModulationEngine.getInstance();
    modEngine.setAssignHandler((source, target) => {
      pushUndoSnapshot();
      setProject((p) => {
        const nextProject: ProjectState = {
          ...p,
          tracks: p.tracks.map((t) => {
            if (t.id !== source.trackId) return t;
            const mods = t.modulators || [];
            const nextMods = mods.map((m) => {
              if (m.id !== source.modulatorId) return m;
              const filtered = m.mappings.filter(
                (mp) =>
                  !(
                    mp.targetTrackId === target.targetTrackId &&
                    mp.targetKey === target.targetKey
                  )
              );
              const newMap: ModulatorMapping = {
                id: `map_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                targetTrackId: target.targetTrackId,
                targetKey: target.targetKey,
                targetLabel: target.targetLabel,
                depthPct: 45,
                min: target.min,
                max: target.max,
              };
              return { ...m, enabled: true, mappings: [...filtered, newMap] };
            });
            return { ...t, modulators: nextMods };
          }),
        };
        projectRef.current = nextProject;
        return nextProject;
      });
    });
    return () => {
      modEngine.setAssignHandler(null);
    };
  }, []);

  useEffect(() => {
    audioEngine.setMasterVolume(project.masterVolume);
  }, [project.masterVolume, audioEngine]);

  useEffect(() => {
    audioEngine.applyLiveMasterBusState(project.masterFxChain, project.masterDynamics);
  }, [project.masterFxChain, project.masterDynamics, audioEngine]);

  useEffect(() => {
    audioEngine.setConsoleMixState({
      vcaGroups: project.vcaGroups,
      vcaGroupsSuspended: project.vcaGroupsSuspended,
      crossfaderPosition: project.crossfaderPosition,
      controlRoom: project.masterControlRoom,
    });
  }, [
    project.vcaGroups,
    project.vcaGroupsSuspended,
    project.crossfaderPosition,
    project.masterControlRoom,
    audioEngine,
  ]);

  useEffect(() => {
    if (
      isPlaying &&
      project.masterControlRoom?.referenceActive &&
      audioEngine.hasLoadedReferenceBuffer()
    ) {
      const secPerBeat = 60 / Math.max(40, project.bpm || 120);
      audioEngine.startReferencePlayback(audioEngine.getPlayheadBeat() * secPerBeat);
    } else {
      audioEngine.stopReferencePlayback();
    }
  }, [isPlaying, project.masterControlRoom?.referenceActive, project.bpm, audioEngine]);

  useEffect(() => {
    audioEngine.applyLiveAutomationAndUniversalKnobs(
      project,
      audioEngine.getExactContinuousBeat()
    );
  }, [project, audioEngine]);

  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    const chase = () => {
      audioEngine.applyLiveAutomationAndUniversalKnobs(
        projectRef.current,
        audioEngine.getExactContinuousBeat()
      );
      rafId = requestAnimationFrame(chase);
    };
    rafId = requestAnimationFrame(chase);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, audioEngine]);

  useEffect(() => {
    audioEngine.setBpm(project.bpm);
    audioEngine.setLoop(project.loopStartBeat, project.loopEndBeat, project.isLooping);
  }, [project.bpm, project.loopStartBeat, project.loopEndBeat, project.isLooping, audioEngine]);

  // Audio Playback Lifecycle & Global Keyboard Shortcuts
  useEffect(() => {
    audioEngine.onPlaybackStateChange = (playing) => {
      setIsPlaying(playing);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      // Always allow Ctrl/Cmd+K to open or close the Command Palette
      if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault();
        setIsCommandPaletteOpen((open) => !open);
        return;
      }

      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement ||
        (e.target instanceof HTMLElement && e.target.isContentEditable)
      ) {
        return;
      }

      if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        handleToggleFocusModeRef.current();
        return;
      }

      audioEngine.initContext();

      // Undo / Redo Global Hotkeys
      if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedoRef.current();
        } else {
          handleUndoRef.current();
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || e.key === 'Y')) {
        e.preventDefault();
        handleRedoRef.current();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        handleSaveProjectNow();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'g' || e.key === 'G')) {
        e.preventDefault();
        handleGroupSelectedTracksRef.current();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'l' || e.key === 'L')) {
        e.preventDefault();
        if (e.shiftKey) {
          handleAutoRouteTracksSequentialRef.current();
        } else {
          const tid = projectRef.current.selectedTrackId;
          if (tid) handleAutoRouteTrackMixerRef.current(tid);
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'h' || e.key === 'H')) {
        e.preventDefault();
        handleKillLingeringTailsRef.current();
        return;
      }

      if (e.code === 'Space') {
        if (document.querySelector('[data-lets-play-active="true"]')) {
          return;
        }
        e.preventDefault();
        if (e.repeat) return;
        void handleTogglePlayRef.current();
      } else if ((e.key === 'a' || e.key === 'A') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        toggleManualAutomationRef.current();
      } else if (e.key === 'r' || e.key === 'R') {
        if (e.shiftKey && !e.ctrlKey && !e.metaKey) {
          void handleToggleRecordRef.current();
        } else if (!e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          handleReverseSelectedClipOrTargetRef.current();
        }
      } else if (e.key === 'm' || e.key === 'M') {
        handleToggleMetronome();
      }
    };

    const handlePointerDownFocus = (ev: PointerEvent) => {
      const target = ev.target as HTMLElement | null;
      if (!target) return;
      if (
        target.closest('[data-testid="piano-roll-deck"]') ||
        target.closest('[data-floating-deck-tab="piano"]') ||
        target.closest('[data-floating-deck-tab="drumlanes"]')
      ) {
        document.body.dataset.dawActiveArea = 'piano-roll';
      } else if (target.closest('[data-testid="arrangement-timeline"]')) {
        document.body.dataset.dawActiveArea = 'timeline';
      }
    };

    window.addEventListener('pointerdown', handlePointerDownFocus, true);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDownFocus, true);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const stopLiveRecordingAndCommit = () => {
    const result = liveRecorder.stopRecording();
    setLiveRecordingPreview(null);
    if (!result) return;

    const bufferId = `rec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const audioBuf = audioEngine.storePcmBuffer(bufferId, result.take.channels, result.take.sampleRate);
    let peaks: number[];
    if (audioBuf) {
      const bins = Math.min(2400, Math.max(240, Math.round(result.take.durationSec * 90)));
      peaks = audioEngine.extractPeaks(audioBuf, bins);
    } else {
      const ch0 = result.take.channels[0];
      const bins = 240;
      const step = Math.max(1, Math.floor(ch0.length / bins));
      peaks = new Array(bins).fill(0).map((_, i) => {
        let pk = 0;
        const start = i * step;
        const end = Math.min(ch0.length, start + step);
        for (let j = start; j < end; j++) {
          const a = Math.abs(ch0[j]);
          if (a > pk) pk = a;
        }
        return pk;
      });
    }

    const targetTrack = projectRef.current.tracks.find((t) => t.id === result.trackId);
    const existingClips = targetTrack ? getTrackAudioClips(targetTrack) : [];
    const takeNum = existingClips.length + 1;
    const baseName = targetTrack?.name ? targetTrack.name.replace(/^\d+\s+/, '') : 'Vocal';

    const newClip: AudioClipData = {
      id: `aclip_rec_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name: `${baseName} Take ${takeNum}`,
      bufferId,
      startBeat: result.startBeat,
      durationBeats: result.take.durationBeats,
      peaks,
      sourcePeaks: peaks,
      trimStart: 0,
      trimEnd: 1,
      volume: 1,
      fadeInBeats: 0.02,
      fadeOutBeats: 0.02,
    };

    pushUndoSnapshot('Record Live Audio');
    setProject((p) => {
      const nextProject: ProjectState = {
        ...p,
        tracks: p.tracks.map((t) => {
          if (t.id !== result.trackId) return t;
          const merged = resolveNonOverlappingAudioClips(getTrackAudioClips(t), newClip);
          const nextTrack: Track = {
            ...t,
            sampleBufferId: t.sampleBufferId || bufferId,
            samplePeaks: t.samplePeaks || peaks,
            sampleDurationSeconds: t.sampleDurationSeconds || result.take.durationSec,
            ...buildAudioClipUpdates(merged),
          };
          audioEngine.registerTrack(nextTrack);
          return nextTrack;
        }),
      };
      projectRef.current = nextProject;
      return nextProject;
    });
  };

  const handleToggleRecord = async () => {
    if (isRecordingRef.current) {
      setIsRecording(false);
      if (liveRecorder.isRecording()) {
        stopLiveRecordingAndCommit();
        if (audioEngine.isRunning()) {
          audioEngine.pausePlayback();
          setIsPlaying(false);
        }
      }
      return;
    }

    const tracks = projectRef.current.tracks;
    let armedAudioTrack = tracks.find(
      (t) => t.recordArmed && t.type === 'audio' && !isReturnTrack(t) && !isGroupTrack(t)
    );
    if (!armedAudioTrack) {
      const active = activeTrackRef.current;
      if (active && active.type === 'audio' && !isReturnTrack(active) && !isGroupTrack(active)) {
        armedAudioTrack = active;
        handleUpdateTrack(active.id, { recordArmed: true });
      }
    }

    if (!armedAudioTrack) {
      setIsRecording(true);
      return;
    }

    try {
      const ctx = await audioEngine.initContext();
      const recPrefs = audioSettings.recording;
      const startBeat = Math.max(0, audioEngine.getPlayheadBeat());
      const monitorMode =
        armedAudioTrack.inputMonitoring || recPrefs?.defaultMonitoring || 'auto';

      await liveRecorder.startRecording({
        ctx,
        trackId: armedAudioTrack.id,
        deviceId: armedAudioTrack.inputDeviceId || audioSettings.inputDeviceId || 'default',
        channelMode:
          armedAudioTrack.inputChannelMode || recPrefs?.defaultChannelMode || 'mono-left',
        inputGainLinear: armedAudioTrack.inputGain ?? 1.0,
        echoCancellation:
          armedAudioTrack.inputEchoCancellation ?? recPrefs?.echoCancellation ?? false,
        bpm: projectRef.current.bpm || 120,
        startBeat,
        latencyCompensationMs: recPrefs?.latencyCompensationMs ?? 0,
        declickFadeMs: recPrefs?.declickFadeMs ?? 4,
        monitorEnabled: monitorMode !== 'off',
        monitorDest: audioEngine.getTrackInput(armedAudioTrack.id),
      });

      setIsRecording(true);
      if (!audioEngine.isRunning()) {
        await audioEngine.startPlayback(() => projectRef.current.tracks);
        setIsPlaying(true);
      }
    } catch (err) {
      setIsRecording(false);
      setLiveRecordingPreview(null);
      setAppErrorNotice(
        err instanceof Error
          ? `Mic recording error: ${err.message}`
          : 'Could not access microphone input for live recording.'
      );
    }
  };
  const handleToggleRecordRef = useRef(handleToggleRecord);
  handleToggleRecordRef.current = handleToggleRecord;

  const handleTogglePlay = async () => {
    await audioEngine.initContext();
    if (audioEngine.isRunning()) {
      audioEngine.pausePlayback();
      setIsPlaying(false);
      if (isRecordingRef.current && liveRecorder.isRecording()) {
        setIsRecording(false);
        stopLiveRecordingAndCommit();
      }
    } else {
      await audioEngine.startPlayback(() => projectRef.current.tracks);
      setIsPlaying(true);
    }
  };
  const handleTogglePlayRef = useRef(handleTogglePlay);
  handleTogglePlayRef.current = handleTogglePlay;

  const handlePause = () => {
    audioEngine.initContext();
    audioEngine.pausePlayback();
    setIsPlaying(false);
    if (isRecordingRef.current && liveRecorder.isRecording()) {
      setIsRecording(false);
      stopLiveRecordingAndCommit();
    }
  };

  const handleStop = () => {
    audioEngine.initContext();
    audioEngine.stopPlayback();
    setIsPlaying(false);
    if (isRecordingRef.current) {
      setIsRecording(false);
      if (liveRecorder.isRecording()) {
        stopLiveRecordingAndCommit();
      }
    }
    const start = project.isLooping ? project.loopStartBeat : 0;
    audioEngine.setPlayheadBeat(start);
  };

  const handleToggleMetronome = () => {
    const next = !isMetronomeOn;
    setIsMetronomeOn(next);
    audioEngine.setMetronome(next);
  };

  const handleBpmChange = (newBpm: number) => {
    setProject((p) => ({ ...p, bpm: newBpm }));
  };

  // Automation source & knob-tinker 2.5s auto-close tracking
  const automationOpenSourceRef = useRef<AutomationOpenSource>(null);
  const activeKnobTouchKeysRef = useRef<Set<string>>(new Set());
  const isHoveringKnobAreaRef = useRef<boolean>(false);
  const lastKnobActivityAtRef = useRef<number>(0);
  const knobAutoCloseTimerRef = useRef<number | null>(null);
  const isEditingTimelineAutoRef = useRef<boolean>(false);
  const audioSettingsRef = useRef(audioSettings);
  audioSettingsRef.current = audioSettings;

  const clearKnobAutoCloseTimer = () => {
    if (knobAutoCloseTimerRef.current !== null) {
      window.clearTimeout(knobAutoCloseTimerRef.current);
      knobAutoCloseTimerRef.current = null;
    }
  };

  useEffect(() => () => clearKnobAutoCloseTimer(), []);

  const scheduleKnobAutomationAutoClose = () => {
    clearKnobAutoCloseTimer();
    const wf = audioSettingsRef.current.workflow;
    const enabled = wf?.knobAutomationAutoCloseEnabled ?? true;
    const delayMs = clampKnobAutomationAutoCloseMs(
      wf?.knobAutomationAutoCloseDelayMs ?? DEFAULT_KNOB_AUTOMATION_AUTO_CLOSE_MS
    );
    if (!enabled || automationOpenSourceRef.current !== 'knob') return;

    const elapsed = Math.max(0, Date.now() - lastKnobActivityAtRef.current);
    const waitMs = Math.max(60, delayMs - elapsed + 40);

    knobAutoCloseTimerRef.current = window.setTimeout(() => {
      knobAutoCloseTimerRef.current = null;
      const liveWf = audioSettingsRef.current.workflow;
      const liveDelay = clampKnobAutomationAutoCloseMs(
        liveWf?.knobAutomationAutoCloseDelayMs ?? DEFAULT_KNOB_AUTOMATION_AUTO_CLOSE_MS
      );
      const idleElapsedMs = Date.now() - lastKnobActivityAtRef.current;
      if (
        shouldAutoCloseKnobAutomation({
          autoCloseEnabled: liveWf?.knobAutomationAutoCloseEnabled ?? true,
          automationVisible: Boolean(projectRef.current.automationVisible),
          openSource: automationOpenSourceRef.current,
          activeKnobTouchCount: activeKnobTouchKeysRef.current.size,
          isEditingTimelineAutomation: isEditingTimelineAutoRef.current,
          isHoveringKnobArea: isHoveringKnobAreaRef.current,
          idleElapsedMs,
          delayMs: liveDelay,
        })
      ) {
        automationOpenSourceRef.current = resolveNextAutomationOpenSource({
          currentSource: automationOpenSourceRef.current,
          currentVisible: Boolean(projectRef.current.automationVisible),
          trigger: 'auto-close',
        });
        setFocusedAutomationParam(null);
        setProject((p) => {
          if (!p.automationVisible) return p;
          const nextProject = { ...p, automationVisible: false };
          projectRef.current = nextProject;
          return nextProject;
        });
      } else if (
        (liveWf?.knobAutomationAutoCloseEnabled ?? true) &&
        Boolean(projectRef.current.automationVisible) &&
        automationOpenSourceRef.current === 'knob' &&
        activeKnobTouchKeysRef.current.size === 0 &&
        !isEditingTimelineAutoRef.current &&
        idleElapsedMs < liveDelay
      ) {
        scheduleKnobAutomationAutoClose();
      }
    }, waitMs);
  };

  const handleToggleManualAutomation = () => {
    clearKnobAutoCloseTimer();
    setProject((p) => {
      const nextVisible = !p.automationVisible;
      automationOpenSourceRef.current = resolveNextAutomationOpenSource({
        currentSource: automationOpenSourceRef.current,
        currentVisible: Boolean(p.automationVisible),
        trigger: nextVisible ? 'manual-toggle-on' : 'manual-toggle-off',
      });
      const nextProject = { ...p, automationVisible: nextVisible };
      projectRef.current = nextProject;
      return nextProject;
    });
  };
  const toggleManualAutomationRef = useRef(handleToggleManualAutomation);
  toggleManualAutomationRef.current = handleToggleManualAutomation;

  const markKnobActivityAndOpenAutomation = () => {
    clearKnobAutoCloseTimer();
    lastKnobActivityAtRef.current = Date.now();
    automationOpenSourceRef.current = resolveNextAutomationOpenSource({
      currentSource: automationOpenSourceRef.current,
      currentVisible: Boolean(projectRef.current.automationVisible),
      trigger: 'knob-tinker',
    });
  };

  const handleKnobAreaHoverChange = (hovering: boolean) => {
    isHoveringKnobAreaRef.current = hovering;
    if (!hovering && activeKnobTouchKeysRef.current.size === 0 && automationOpenSourceRef.current === 'knob') {
      scheduleKnobAutomationAutoClose();
    }
  };

  const handleFocusTrackKnobAutomation = (
    trackId: string,
    paramId: string,
    currentDomainVal?: number
  ) => {
    activeKnobTouchKeysRef.current.add(`${trackId}:${paramId}`);
    markKnobActivityAndOpenAutomation();
    touchingAutomationRef.current = { trackId, paramId, latched: true };
    setFocusedAutomationParam({ trackId, paramId });
    setProject((p) => {
      const nextProject: ProjectState = {
        ...p,
        automationVisible: true,
        tracks: p.tracks.map((t) => {
          if (t.id !== trackId) return t;
          const { lanes } = focusAutomationLaneForParam(
            t.automationLanes,
            t.id,
            paramId,
            currentDomainVal,
            t.color
          );
          return { ...t, automationLanes: lanes };
        }),
      };
      projectRef.current = nextProject;
      return nextProject;
    });
  };

  const handleEndTrackKnobAutomation = (trackId: string, paramId: string) => {
    activeKnobTouchKeysRef.current.delete(`${trackId}:${paramId}`);
    lastKnobActivityAtRef.current = Date.now();
    if (
      touchingAutomationRef.current?.trackId === trackId &&
      touchingAutomationRef.current?.paramId === paramId
    ) {
      touchingAutomationRef.current = null;
    }
    if (activeKnobTouchKeysRef.current.size === 0) {
      scheduleKnobAutomationAutoClose();
    }
  };

  const handleFocusUniversalKnobAutomation = (knobId: string, currentVal?: number) => {
    activeKnobTouchKeysRef.current.add(`uknob:${knobId}`);
    markKnobActivityAndOpenAutomation();
    const paramId = `uknob:${knobId}`;
    touchingAutomationRef.current = { trackId: 'master', paramId, latched: true };
    setFocusedAutomationParam({ trackId: 'master', paramId });
    const knobObj = (projectRef.current.universalKnobs || []).find((k) => k.id === knobId);
    setProject((p) => {
      const { lanes } = focusAutomationLaneForParam(
        p.automationLanes,
        'master',
        paramId,
        currentVal ?? knobObj?.value ?? 0.5,
        knobObj?.color || '#57d99f'
      );
      const labeledLanes = knobObj?.label
        ? lanes.map((l) =>
            l.paramId === paramId
              ? { ...l, paramLabel: knobObj.label, color: knobObj.color || l.color }
              : l
          )
        : lanes;
      const nextProject: ProjectState = {
        ...p,
        automationVisible: true,
        automationLanes: labeledLanes,
      };
      projectRef.current = nextProject;
      return nextProject;
    });
  };

  const handleEndUniversalKnobAutomation = (knobId: string) => {
    activeKnobTouchKeysRef.current.delete(`uknob:${knobId}`);
    lastKnobActivityAtRef.current = Date.now();
    if (
      touchingAutomationRef.current?.trackId === 'master' &&
      touchingAutomationRef.current?.paramId === `uknob:${knobId}`
    ) {
      touchingAutomationRef.current = null;
    }
    if (activeKnobTouchKeysRef.current.size === 0) {
      scheduleKnobAutomationAutoClose();
    }
  };

  const handleFocusMasterVolumeAutomation = () => {
    activeKnobTouchKeysRef.current.add('master:volume');
    markKnobActivityAndOpenAutomation();
    touchingAutomationRef.current = {
      trackId: 'master',
      paramId: 'master:volume',
      latched: true,
    };
    setFocusedAutomationParam({ trackId: 'master', paramId: 'master:volume' });
    setProject((p) => {
      const { lanes } = focusAutomationLaneForParam(
        p.automationLanes,
        'master',
        'master:volume',
        p.masterVolume,
        '#57d99f'
      );
      const nextProject: ProjectState = {
        ...p,
        automationVisible: true,
        automationLanes: lanes,
      };
      projectRef.current = nextProject;
      return nextProject;
    });
  };

  const handleEndMasterVolumeAutomation = () => {
    activeKnobTouchKeysRef.current.delete('master:volume');
    lastKnobActivityAtRef.current = Date.now();
    if (touchingAutomationRef.current?.trackId === 'master') {
      touchingAutomationRef.current = null;
    }
    if (activeKnobTouchKeysRef.current.size === 0) {
      scheduleKnobAutomationAutoClose();
    }
  };

  const handleMasterVolumeLiveChange = (vol: number) => {
    audioEngine.setMasterVolume(vol);
    setFocusedAutomationParam({ trackId: 'master', paramId: 'master:volume' });
    const beat = audioEngine.getExactContinuousBeat();
    const touch = touchingAutomationRef.current;
    const isTouchingMaster =
      touch?.trackId === 'master' && touch?.paramId === 'master:volume';

    setProject((p) => {
      const { lanes } = applyLiveKnobAutomationEdit({
        lanes: p.automationLanes,
        targetId: 'master',
        paramId: 'master:volume',
        domainValue: vol,
        beat,
        isPlaying: audioEngine.isRunning(),
        recordMode: p.automationRecordMode || 'off',
        isTouching: isTouchingMaster,
        latchedActive: Boolean(touch?.latched),
        preferredColor: '#57d99f',
      });
      const nextProject: ProjectState = {
        ...p,
        masterVolume: vol,
        automationLanes: lanes,
      };
      projectRef.current = nextProject;
      audioEngine.applyLiveAutomationAndUniversalKnobs(nextProject, beat);
      return nextProject;
    });
  };

  const handleUpdateTrack = (trackId: string, updates: Partial<Track>) => {
    const touch = touchingAutomationRef.current;
    const currentBeat = audioEngine.getExactContinuousBeat();
    const livePlaying = audioEngine.isRunning();
    const exclusiveArm = Boolean(audioSettingsRef.current.recording?.exclusiveArm);

    if (updates.automationLanes !== undefined) {
      automationOpenSourceRef.current = resolveNextAutomationOpenSource({
        currentSource: automationOpenSourceRef.current,
        currentVisible: Boolean(projectRef.current.automationVisible),
        trigger: 'manual-lane-edit',
      });
      clearKnobAutoCloseTimer();
    }

    setProject((p) => {
      const nextProject: ProjectState = {
        ...p,
        tracks: p.tracks.map((t) => {
          if (t.id !== trackId) {
            if (exclusiveArm && updates.recordArmed === true && t.recordArmed) {
              return { ...t, recordArmed: false };
            }
            return t;
          }

          let resolvedAutomationLanes = updates.automationLanes ?? t.automationLanes;

          // Live couple Sound Knob / Volume / Pan edits directly into the matching automation curve
          if (updates.automationLanes === undefined) {
            let changedParamId: string | null = null;
            let changedDomainVal = 0;

            if (updates.volume !== undefined && updates.volume !== t.volume) {
              changedParamId = 'track:volume';
              changedDomainVal = updates.volume;
            } else if (updates.pan !== undefined && updates.pan !== t.pan) {
              changedParamId = 'track:pan';
              changedDomainVal = updates.pan;
            } else if (
              updates.relativeTrimDb !== undefined &&
              updates.relativeTrimDb !== t.relativeTrimDb
            ) {
              changedParamId = 'track:relativeTrimDb';
              changedDomainVal = updates.relativeTrimDb;
            } else if (updates.inputGainDb !== undefined && updates.inputGainDb !== t.inputGainDb) {
              changedParamId = 'track:inputGainDb';
              changedDomainVal = updates.inputGainDb;
            } else if (updates.panLeft !== undefined && updates.panLeft !== t.panLeft) {
              changedParamId = 'track:panLeft';
              changedDomainVal = updates.panLeft;
            } else if (updates.panRight !== undefined && updates.panRight !== t.panRight) {
              changedParamId = 'track:panRight';
              changedDomainVal = updates.panRight;
            } else if (
              updates.stereoSeparation !== undefined &&
              updates.stereoSeparation !== t.stereoSeparation
            ) {
              changedParamId = 'track:stereoSeparation';
              changedDomainVal = updates.stereoSeparation;
            } else if (updates.mute !== undefined && updates.mute !== t.mute) {
              changedParamId = 'track:mute';
              changedDomainVal = updates.mute ? 1 : 0;
            } else if (updates.attack !== undefined && updates.attack !== t.attack) {
              changedParamId = 'fx:attack';
              changedDomainVal = updates.attack;
            } else if (updates.release !== undefined && updates.release !== t.release) {
              changedParamId = 'fx:release';
              changedDomainVal = updates.release;
            } else if (updates.fx) {
              const fxKeys = Object.keys(updates.fx) as Array<keyof Track['fx']>;
              for (const k of fxKeys) {
                const nextV = updates.fx[k];
                const prevV = t.fx[k];
                if (typeof nextV === 'number' && nextV !== prevV) {
                  changedParamId = `fx:${String(k)}`;
                  changedDomainVal = nextV;
                  break;
                }
              }
            }

            if (changedParamId) {
              const isTouchingThis =
                touch?.trackId === trackId && touch?.paramId === changedParamId;
              if (isTouchingThis) {
                lastKnobActivityAtRef.current = Date.now();
              }
              const hasExistingLane = Boolean(
                t.automationLanes?.some((l) => l.paramId === changedParamId)
              );
              if (isTouchingThis || hasExistingLane) {
                const edited = applyLiveKnobAutomationEdit({
                  lanes: t.automationLanes,
                  targetId: t.id,
                  paramId: changedParamId,
                  domainValue: changedDomainVal,
                  beat: currentBeat,
                  isPlaying: livePlaying,
                  recordMode: p.automationRecordMode || 'off',
                  isTouching: isTouchingThis,
                  latchedActive: Boolean(touch?.latched),
                  preferredColor: t.color,
                });
                resolvedAutomationLanes = edited.lanes;
              }
            }
          }

          if (updates.notes !== undefined && updates.midiClips === undefined) {
            const syncedClips = ensureTrackMidiClipsCoverNotes(t, updates.notes);
            const nextTrack: Track = {
              ...t,
              ...updates,
              automationLanes: resolvedAutomationLanes,
              midiClips: syncedClips,
              clipStartBeat: syncedClips[0]?.startBeat ?? t.clipStartBeat ?? 0,
              clipDurationBeats: syncedClips[0]?.durationBeats ?? t.clipDurationBeats ?? 16,
            };
            audioEngine.registerTrack(nextTrack);
            return nextTrack;
          }
          const nextTrack: Track = {
            ...t,
            ...updates,
            automationLanes: resolvedAutomationLanes,
          };
          audioEngine.registerTrack(nextTrack);
          return nextTrack;
        }),
      };
      projectRef.current = nextProject;
      audioEngine.applyLiveAutomationAndUniversalKnobs(nextProject, currentBeat);
      return nextProject;
    });
  };

  const handleSetAllTracksSolidMatte = useCallback((nextSolid: boolean) => {
    setAllTracksSolidMatte(nextSolid);
    setProject((p) => {
      const nextTracks = p.tracks.map((t) => {
        const audioClips = getTrackAudioClips(t).map((c) => ({ ...c, solidMatte: nextSolid }));
        const midiClips = getTrackMidiClips(t).map((c) => ({ ...c, solidMatte: nextSolid }));
        const nextTrack: Track = {
          ...t,
          solidMatte: nextSolid,
          ...(audioClips.length > 0 ? buildAudioClipUpdates(audioClips) : {}),
          ...(midiClips.length > 0 ? { midiClips } : {}),
        };
        audioEngine.registerTrack(nextTrack);
        return nextTrack;
      });
      const nextProject: ProjectState = {
        ...p,
        tracks: nextTracks,
      };
      projectRef.current = nextProject;
      return nextProject;
    });
  }, []);

  const handleRecordNotesUndoSnapshot = (trackId: string, preStrokeNotes: MidiNote[]) => {
    const snap: ProjectState = {
      ...projectRef.current,
      tracks: projectRef.current.tracks.map((t) =>
        t.id === trackId ? { ...t, notes: preStrokeNotes } : t
      ),
    };
    setHistoryStack((prev) => [...prev.slice(-25), snap]);
    setRedoStack([]);
  };

  const handleRenameClip = (
    trackId: string,
    clipId: string,
    clipKind: 'audio' | 'midi',
    nextName: string
  ) => {
    const trimmed = nextName.trim();
    if (!trimmed) return;
    pushUndoSnapshot();
    setProject((p) => ({
      ...p,
      tracks: p.tracks.map((t) => {
        if (t.id !== trackId) return t;
        if (clipKind === 'audio') {
          const clips = getTrackAudioClips(t).map((c) =>
            c.id === clipId ? { ...c, name: trimmed } : c
          );
          const nextTrack = { ...t, ...buildAudioClipUpdates(clips) };
          audioEngine.registerTrack(nextTrack);
          return nextTrack;
        }
        const midiClips = getTrackMidiClips(t).map((c) =>
          c.id === clipId ? { ...c, name: trimmed } : c
        );
        const nextTrack = { ...t, midiClips };
        audioEngine.registerTrack(nextTrack);
        return nextTrack;
      }),
    }));
  };

  // Delete Track option (allows deleting down to 0 tracks for a completely empty canvas; detaches grouped children cleanly)
  const handleDeleteTrack = (trackId: string) => {
    pushUndoSnapshot();
    audioEngine.unregisterTrack(trackId);
    setSelectedTrackIds((prev) => prev.filter((id) => id !== trackId));
    setProject((p) => {
      const removedIdx = p.tracks.findIndex((t) => t.id === trackId);
      const remaining = p.tracks
        .filter((t) => t.id !== trackId)
        .map((t) => (t.groupId === trackId ? { ...t, groupId: null } : t));
      const nextSelectedId =
        p.selectedTrackId === trackId
          ? remaining.length > 0
            ? remaining[Math.min(Math.max(0, removedIdx), remaining.length - 1)].id
            : ''
          : p.selectedTrackId;
      return {
        ...p,
        tracks: remaining,
        selectedTrackId: nextSelectedId,
      };
    });
  };

  // Multi-Track Selection & Grouping (Ctrl+G / Cmd+G)
  const handleSelectTracks = (
    ids: string[],
    toggleTrackId?: string,
    rangeToTrackId?: string
  ) => {
    const allTracks = projectRef.current.tracks;
    if (toggleTrackId) {
      setSelectedTrackIds((prev) => {
        const base =
          prev.length > 0
            ? prev
            : projectRef.current.selectedTrackId
            ? [projectRef.current.selectedTrackId]
            : [];
        const exists = base.includes(toggleTrackId);
        const next = exists
          ? base.filter((id) => id !== toggleTrackId)
          : [...base, toggleTrackId];
        const nextPrimary = !exists
          ? toggleTrackId
          : next[0] || projectRef.current.selectedTrackId;
        if (nextPrimary) {
          setProject((p) => ({ ...p, selectedTrackId: nextPrimary }));
        }
        return next;
      });
      return;
    }

    if (rangeToTrackId) {
      const anchorId = projectRef.current.selectedTrackId;
      const aIdx = allTracks.findIndex((t) => t.id === anchorId);
      const bIdx = allTracks.findIndex((t) => t.id === rangeToTrackId);
      if (aIdx >= 0 && bIdx >= 0) {
        const lo = Math.min(aIdx, bIdx);
        const hi = Math.max(aIdx, bIdx);
        const rangeIds = allTracks.slice(lo, hi + 1).map((t) => t.id);
        setSelectedTrackIds(rangeIds);
        setProject((p) => ({ ...p, selectedTrackId: rangeToTrackId }));
      }
      return;
    }

    setSelectedTrackIds(ids);
    if (ids.length > 0) {
      setProject((p) => ({ ...p, selectedTrackId: ids[0] }));
    }
  };

  const handleGroupSelectedTracks = () => {
    const cur = projectRef.current;
    const candidateIds =
      selectedTrackIds.length > 0
        ? selectedTrackIds
        : cur.selectedTrackId
        ? [cur.selectedTrackId]
        : [];
    const grouped = wrapTracksInGroup({
      tracks: cur.tracks,
      selectedTrackIds: candidateIds,
    });
    if (!grouped) return;
    pushUndoSnapshot();
    setSelectedTrackIds([grouped.groupTrackId]);
    setProject((p) => {
      const nextProj: ProjectState = {
        ...p,
        tracks: grouped.tracks,
        selectedTrackId: grouped.groupTrackId,
      };
      projectRef.current = nextProj;
      return nextProj;
    });
  };
  const handleGroupSelectedTracksRef = useRef(handleGroupSelectedTracks);
  handleGroupSelectedTracksRef.current = handleGroupSelectedTracks;

  const handleUngroupTrack = (groupId: string) => {
    pushUndoSnapshot();
    audioEngine.unregisterTrack(groupId);
    setProject((p) => {
      const firstChild = p.tracks.find((t) => t.groupId === groupId);
      const nextTracks = ungroupTracks(p.tracks, groupId);
      const nextSelected =
        p.selectedTrackId === groupId
          ? firstChild?.id || nextTracks[0]?.id || ''
          : p.selectedTrackId;
      setSelectedTrackIds(nextSelected ? [nextSelected] : []);
      return {
        ...p,
        tracks: nextTracks,
        selectedTrackId: nextSelected,
      };
    });
  };

  const handleToggleGroupCollapse = (groupId: string) => {
    setProject((p) => ({
      ...p,
      tracks: p.tracks.map((t) =>
        t.id === groupId ? { ...t, isGroupCollapsed: !t.isGroupCollapsed } : t
      ),
    }));
  };

  const handleCascadeGroupColor = (groupId: string, hex: string) => {
    pushUndoSnapshot();
    setProject((p) => ({
      ...p,
      tracks: cascadeGroupColorToChildren(p.tracks, groupId, hex, true),
    }));
  };

  // Automatic BPM Detection & Audio Clip Time-Stretch Warping
  const annotateClipWithDetectedBpm = (clip: AudioClipData): AudioClipData => {
    const det = audioEngine.analyzeBufferBpm(clip.bufferId);
    if (!det) return clip;
    return {
      ...clip,
      detectedBpm: det.bpm,
      bpmConfidence: det.confidence,
      sourceBpm: clip.sourceBpm ?? det.bpm,
      warpToProjectBpm: clip.warpToProjectBpm ?? false,
    };
  };

  const resolveRawClipSeconds = (clip: AudioClipData, fallbackTrack?: Track, projectBpm = 120): number => {
    const buf = audioEngine.getAudioBuffer(clip.bufferId);
    if (buf && buf.duration > 0) return buf.duration;
    if (fallbackTrack?.sampleBufferId === clip.bufferId && fallbackTrack.sampleDurationSeconds) {
      return fallbackTrack.sampleDurationSeconds;
    }
    const trimSpan = Math.max(0.05, (clip.trimEnd ?? 1) - (clip.trimStart ?? 0));
    const effBpm = clip.warpToProjectBpm && clip.sourceBpm ? clip.sourceBpm : projectBpm;
    return (Math.max(0.25, clip.durationBeats) * (60 / Math.max(40, effBpm))) / trimSpan;
  };

  const handleDetectClipBpm = (trackId: string, clipId: string) => {
    const trk = projectRef.current.tracks.find((t) => t.id === trackId);
    const clip = trk ? getTrackAudioClips(trk).find((c) => c.id === clipId) : undefined;
    if (!trk || !clip) return;
    const det = audioEngine.analyzeBufferBpm(clip.bufferId);
    if (!det) return;
    pushUndoSnapshot();
    const projectBpm = projectRef.current.bpm || 120;
    const rawDurationSeconds = resolveRawClipSeconds(clip, trk, projectBpm);
    setProject((p) => ({
      ...p,
      tracks: p.tracks.map((t) => {
        if (t.id !== trackId) return t;
        const nextClips = getTrackAudioClips(t).map((c) => {
          if (c.id !== clipId) return c;
          const nextDur = c.warpToProjectBpm
            ? computeWarpedClipDurationBeats({
                rawDurationSeconds,
                sourceBpm: det.bpm,
                projectBpm: p.bpm || 120,
                trimStart: c.trimStart,
                trimEnd: c.trimEnd,
                warpToProjectBpm: true,
              })
            : c.durationBeats;
          return {
            ...c,
            detectedBpm: det.bpm,
            bpmConfidence: det.confidence,
            sourceBpm: det.bpm,
            durationBeats: nextDur,
          };
        });
        return { ...t, ...buildAudioClipUpdates(nextClips) };
      }),
    }));
  };

  const handleUpdateClipBpm = (trackId: string, clipId: string, nextBpm: number) => {
    const clampedBpm = Math.max(40, Math.min(240, Number(nextBpm.toFixed(1))));
    pushUndoSnapshot();
    setProject((p) => ({
      ...p,
      tracks: p.tracks.map((t) => {
        if (t.id !== trackId) return t;
        const nextClips = getTrackAudioClips(t).map((c) => {
          if (c.id !== clipId) return c;
          const rawDurationSeconds = resolveRawClipSeconds(c, t, p.bpm || 120);
          const nextDur = c.warpToProjectBpm
            ? computeWarpedClipDurationBeats({
                rawDurationSeconds,
                sourceBpm: clampedBpm,
                projectBpm: p.bpm || 120,
                trimStart: c.trimStart,
                trimEnd: c.trimEnd,
                warpToProjectBpm: true,
              })
            : c.durationBeats;
          return {
            ...c,
            sourceBpm: clampedBpm,
            durationBeats: nextDur,
          };
        });
        return { ...t, ...buildAudioClipUpdates(nextClips) };
      }),
    }));
  };

  const handleSyncProjectBpmFromClip = (targetBpm: number) => {
    const clamped = Math.max(40, Math.min(240, Number(targetBpm.toFixed(1))));
    pushUndoSnapshot();
    setProject((p) => ({
      ...p,
      bpm: clamped,
    }));
  };

  const handleToggleClipWarpBpm = (trackId: string, clipId: string) => {
    pushUndoSnapshot();
    setProject((p) => ({
      ...p,
      tracks: p.tracks.map((t) => {
        if (t.id !== trackId) return t;
        const nextClips = getTrackAudioClips(t).map((c) => {
          if (c.id !== clipId) return c;
          const nextWarp = !c.warpToProjectBpm;
          const det = !c.detectedBpm ? audioEngine.analyzeBufferBpm(c.bufferId) : null;
          const resolvedSourceBpm = c.sourceBpm ?? c.detectedBpm ?? det?.bpm ?? p.bpm ?? 120;
          const rawDurationSeconds = resolveRawClipSeconds(c, t, p.bpm || 120);
          const nextDur = computeWarpedClipDurationBeats({
            rawDurationSeconds,
            sourceBpm: resolvedSourceBpm,
            projectBpm: p.bpm || 120,
            trimStart: c.trimStart,
            trimEnd: c.trimEnd,
            warpToProjectBpm: nextWarp,
          });
          return {
            ...c,
            detectedBpm: c.detectedBpm ?? det?.bpm,
            bpmConfidence: c.bpmConfidence ?? det?.confidence,
            sourceBpm: resolvedSourceBpm,
            warpToProjectBpm: nextWarp,
            durationBeats: nextDur,
          };
        });
        return { ...t, ...buildAudioClipUpdates(nextClips) };
      }),
    }));
  };

  // Move Track up, down, or to an exact target index inside Track Controls
  const handleMoveTrack = (trackId: string, directionOrIndex: 'up' | 'down' | number) => {
    const current = projectRef.current.tracks;
    const reordered = reorderTracksInList(current, trackId, directionOrIndex);
    if (reordered === current) return;
    pushUndoSnapshot();
    setProject((p) => ({
      ...p,
      tracks: reorderTracksInList(p.tracks, trackId, directionOrIndex),
    }));
  };

  // Duplicate Track directly below the source track (deep clone clips, notes, drum pads, and FX chain)
  const handleDuplicateTrack = (trackId: string) => {
    const source = projectRef.current.tracks.find((t) => t.id === trackId);
    if (!source) return;

    pushUndoSnapshot();
    const uid = () => `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const newTrackId = `trk_${uid()}`;
    const baseName = source.name.replace(/\s*\(Copy(?:\s+\d+)?\)$/i, '').trim();
    const clonedNotes = (source.notes || []).map((n, idx) => ({
      ...n,
      id: `note_${uid()}_${idx}`,
    }));
    const clonedMidiClips = source.midiClips
      ? source.midiClips.map((c, idx) => ({
          ...c,
          id: `mclip_${uid()}_${idx}`,
        }))
      : undefined;
    const clonedAudioClip = source.audioClip
      ? {
          ...source.audioClip,
          id: `aclip_${uid()}`,
        }
      : undefined;
    const clonedAudioClips = source.audioClips
      ? source.audioClips.map((c, idx) => ({
          ...c,
          id: `aclip_${uid()}_${idx}`,
        }))
      : undefined;
    const clonedDrumPads = source.drumPads
      ? source.drumPads.map((pad) => ({ ...pad }))
      : undefined;

    const cloneFxCard = (node: MasterFxCardNode, idx: number, suffix: string): MasterFxCardNode => ({
      ...node,
      instanceId: `fx_${uid()}_${idx}${suffix}`,
      paramsA: { ...node.paramsA },
      paramsB: { ...node.paramsB },
      eqBandsA: node.eqBandsA ? node.eqBandsA.map((b) => ({ ...b })) : undefined,
      eqBandsB: node.eqBandsB ? node.eqBandsB.map((b) => ({ ...b })) : undefined,
    });

    const cloneFxNodes = (nodes?: MasterFxChainNode[]): MasterFxChainNode[] | undefined =>
      nodes?.map((node, idx) =>
        node.kind === 'effect'
          ? cloneFxCard(node, idx, '')
          : {
              ...node,
              instanceId: `rack_${uid()}_${idx}`,
              macros: node.macros.map((m) => ({
                ...m,
                mappings: m.mappings.map((mp) => ({ ...mp })),
              })) as typeof node.macros,
              children: node.children.map((child, cIdx) => cloneFxCard(child, idx, `_${cIdx}`)),
            }
      );

    const duplicatedTrack: Track = {
      ...source,
      id: newTrackId,
      name: `${baseName} (Copy)`,
      fx: { ...source.fx },
      customKnobLabels: source.customKnobLabels ? { ...source.customKnobLabels } : undefined,
      instrumentSettings: source.instrumentSettings ? structuredClone(source.instrumentSettings) : undefined,
      samplePeaks: source.samplePeaks ? [...source.samplePeaks] : undefined,
      notes: clonedNotes,
      midiClips: clonedMidiClips,
      audioClip: clonedAudioClip,
      audioClips: clonedAudioClips,
      drumPads: clonedDrumPads,
      masterFxChain: cloneFxNodes(source.masterFxChain),
      vstPlugins: source.vstPlugins
        ? source.vstPlugins.map((v, idx) => ({
            ...v,
            instanceId: `vst_${uid()}_${idx}`,
            parameters: { ...v.parameters },
          }))
        : undefined,
      activeVstInstrument: source.activeVstInstrument
        ? {
            ...source.activeVstInstrument,
            instanceId: `vst_${uid()}_inst`,
            parameters: { ...source.activeVstInstrument.parameters },
          }
        : undefined,
    };

    if (isMasterSelected) {
      setIsSpectrumDeckOpen(false);
    }

    setProject((p) => {
      const idx = p.tracks.findIndex((t) => t.id === trackId);
      const insertAt = idx >= 0 ? idx + 1 : p.tracks.length;
      const nextTracks = [...p.tracks];
      nextTracks.splice(insertAt, 0, duplicatedTrack);
      return {
        ...p,
        tracks: nextTracks,
        selectedTrackId: duplicatedTrack.id,
      };
    });
  };

  // Add new empty MIDI Track (Notes only, silent until device or sampler is loaded)
  const handleAddMidiTrack = () => {
    pushUndoSnapshot();
    const nextNum = project.tracks.length + 1;
    const newTrack: Track = {
      id: `trk_${Date.now()}`,
      name: `${nextNum} MIDI Track`,
      type: 'midi',
      color: getRandomDarkTrackColor(project.tracks[project.tracks.length - 1]?.color),
      volume: 0.85,
      pan: 0,
      mute: false,
      solo: false,
      instrumentType: 'empty',
      waveform: 'sine',
      attack: 0.01,
      release: 0.25,
      fx: {
        reverbMix: 0.1,
        filterCutoff: 14000,
        pitchSemitones: 0,
      },
      notes: [],
      clipStartBeat: 0,
      clipDurationBeats: 16,
    };

    setProject((p) => ({
      ...p,
      tracks: [...p.tracks, newTrack],
      selectedTrackId: newTrack.id,
    }));
  };

  // Add new blank Audio Track ready for audio clips or notes
  const handleAddAudioTrack = () => {
    pushUndoSnapshot();
    const nextNum = project.tracks.length + 1;
    const newTrack: Track = {
      id: `trk_audio_${Date.now()}`,
      name: `${nextNum} Audio Track`,
      type: 'audio',
      color: getRandomDarkTrackColor(project.tracks[project.tracks.length - 1]?.color),
      volume: 0.9,
      pan: 0,
      mute: false,
      solo: false,
      instrumentType: 'sampler',
      waveform: 'sine',
      attack: 0.01,
      release: 0.2,
      fx: {
        reverbMix: 0.1,
        filterCutoff: 16000,
        pitchSemitones: 0,
      },
      notes: [],
      audioClips: [],
    };

    setProject((p) => ({
      ...p,
      tracks: [...p.tracks, newTrack],
      selectedTrackId: newTrack.id,
    }));
  };

  // Add new pre-armed Live Vocal Track ready for live microphone capture
  const handleAddVocalTrack = () => {
    pushUndoSnapshot('Add Live Vocal Track');
    audioEngine.initContext();
    const recPrefs = audioSettingsRef.current.recording;
    const exclusiveArm = Boolean(recPrefs?.exclusiveArm);
    const nextNum = projectRef.current.tracks.filter((t) => !isReturnTrack(t)).length + 1;
    const newTrack: Track = {
      id: `trk_vocal_${Date.now()}`,
      name: `${nextNum} Live Vocal`,
      type: 'audio',
      color: '#f43f5e',
      instrumentSymbol: 'vocal',
      volume: 0.92,
      pan: 0,
      mute: false,
      solo: false,
      recordArmed: true,
      inputDeviceId: audioSettingsRef.current.inputDeviceId || 'default',
      inputChannelMode: recPrefs?.defaultChannelMode || 'mono-left',
      inputMonitoring: recPrefs?.defaultMonitoring || 'auto',
      inputGain: 1.0,
      inputEchoCancellation: Boolean(recPrefs?.echoCancellation),
      instrumentType: 'vocal',
      waveform: 'sine',
      attack: 0.01,
      release: 0.22,
      fx: {
        reverbMix: 0.08,
        filterCutoff: 18000,
        highpassHz: 80,
        pitchSemitones: 0,
      },
      notes: [],
      audioClips: [],
    };
    audioEngine.registerTrack(newTrack);
    setProject((p) => ({
      ...p,
      tracks: [
        ...p.tracks.map((t) => (exclusiveArm && t.recordArmed ? { ...t, recordArmed: false } : t)),
        newTrack,
      ],
      selectedTrackId: newTrack.id,
    }));
    setSelectedTrackIds([newTrack.id]);
    void liveRecorder.enumerateInputDevices(false).then((devs) => setTrackInputDevices(devs));
  };

  // Add Ultimate Step Sequencer primary instrument track
  const handleAddSequencerTrack = () => {
    pushUndoSnapshot();
    audioEngine.initContext();
    const seqNum = projectRef.current.tracks.filter((t) => !isReturnTrack(t)).length + 1;
    const newTrackId = `trk_seq_${Date.now()}`;
    const newTrack: Track = {
      id: newTrackId,
      name: `${seqNum} Ultimate Sequencer`,
      type: 'midi',
      color: getRandomDarkTrackColor(projectRef.current.tracks[projectRef.current.tracks.length - 1]?.color),
      instrumentSymbol: 'drums',
      volume: 0.9,
      pan: 0,
      mute: false,
      solo: false,
      instrumentType: 'drums',
      drumKitName: '808',
      drumPads: createDefaultDrumPads('808'),
      isSequencerTrack: true,
      sequencer: createDefaultUltimateSequencer(),
      waveform: 'sine',
      attack: 0.005,
      release: 0.25,
      fx: {
        reverbMix: 0.12,
        filterCutoff: 16000,
        pitchSemitones: 0,
      },
      notes: [],
      clipStartBeat: 0,
      clipDurationBeats: 16,
    };
    setProject((p) => ({
      ...p,
      tracks: [...p.tracks, newTrack],
      selectedTrackId: newTrackId,
    }));
    setOpenPianoRollSignal((prev) => ({
      trackId: newTrackId,
      openTab: 'sequencer',
      seq: prev.seq + 1,
    }));
  };

  // Add Return / Aux Bus Track (Slots A through L)
  const handleAddReturnTrack = () => {
    const usedSlots = new Set(
      projectRef.current.tracks
        .filter((t) => isReturnTrack(t))
        .map((t) => t.returnSlot)
    );
    const nextSlot = RETURN_SLOT_LETTERS.find((slot) => !usedSlots.has(slot));
    if (!nextSlot) return;
    pushUndoSnapshot();
    const retTrack = createReturnTrack(nextSlot);
    setProject((p) => ({
      ...p,
      tracks: [...p.tracks, retTrack],
      selectedTrackId: retTrack.id,
    }));
  };

  // FL-Style Split by Channel (separates multi-pad or multi-voice MIDI pattern into separate tracks)
  const handleSplitTrackByChannel = (trackId: string) => {
    const cur = projectRef.current;
    const targetIdx = cur.tracks.findIndex((t) => t.id === trackId);
    if (targetIdx < 0) return;
    const src = cur.tracks[targetIdx];
    const splitTracks = splitTrackIntoChannelTracks(src, cur.tracks.length);
    if (splitTracks.length <= 1) return;
    pushUndoSnapshot(`Split by Channel: ${src.name}`);
    setSelectedTrackIds([splitTracks[0].id]);
    setProject((p) => {
      const nextTracks = [...p.tracks];
      nextTracks.splice(targetIdx, 1, ...splitTracks);
      return {
        ...p,
        tracks: nextTracks,
        selectedTrackId: splitTracks[0].id,
      };
    });
  };
  const handleSplitTrackByChannelRef = useRef(handleSplitTrackByChannel);
  handleSplitTrackByChannelRef.current = handleSplitTrackByChannel;

  // FL-Style Instant Mixer Routing (Ctrl+L)
  const handleAutoRouteTrackMixer = (trackId: string) => {
    const cur = projectRef.current;
    const trk = cur.tracks.find((t) => t.id === trackId);
    if (!trk || isReturnTrack(trk)) return;
    const routed = computeAutoMixerRoute(trk, cur.tracks);
    pushUndoSnapshot(`Route to Mixer ${routed.mixerChannel}`);
    setProject((p) => ({
      ...p,
      tracks: p.tracks.map((t) =>
        t.id === trackId
          ? {
              ...t,
              mixerChannel: routed.mixerChannel,
              color: routed.assignedColor,
              name: routed.assignedName,
              sends: routed.sends,
            }
          : t
      ),
    }));
  };
  const handleAutoRouteTrackMixerRef = useRef(handleAutoRouteTrackMixer);
  handleAutoRouteTrackMixerRef.current = handleAutoRouteTrackMixer;

  // FL-Style Sequential Multi-Track Routing (Shift+Ctrl+L)
  const handleAutoRouteTracksSequential = () => {
    const cur = projectRef.current;
    pushUndoSnapshot('Route Selected Tracks Sequentially');
    const nextTracks = computeSequentialAutoMixerRoutes(cur.tracks, selectedTrackIds);
    setProject((p) => {
      const nextProj = { ...p, tracks: nextTracks };
      projectRef.current = nextProj;
      return nextProj;
    });
  };
  const handleAutoRouteTracksSequentialRef = useRef(handleAutoRouteTracksSequential);
  handleAutoRouteTracksSequentialRef.current = handleAutoRouteTracksSequential;

  const handleUpdateProjectConsole = (
    updates: Partial<ProjectState>,
    undoLabel?: string
  ) => {
    if (undoLabel) {
      pushUndoSnapshot(undoLabel);
    }
    const beat = audioEngine.getExactContinuousBeat();
    setProject((p) => {
      let nextLanes = updates.automationLanes ?? p.automationLanes;
      if (
        updates.crossfaderPosition !== undefined &&
        updates.crossfaderPosition !== p.crossfaderPosition &&
        nextLanes?.some((l) => l.trackId === 'master' && l.paramId === 'master:crossfader')
      ) {
        const edited = applyLiveKnobAutomationEdit({
          lanes: nextLanes,
          targetId: 'master',
          paramId: 'master:crossfader',
          domainValue: updates.crossfaderPosition,
          beat,
          isPlaying: audioEngine.isRunning(),
          recordMode: p.automationRecordMode || 'off',
          isTouching: false,
          latchedActive: false,
          preferredColor: '#57d99f',
        });
        nextLanes = edited.lanes;
      }
      const nextProj: ProjectState = {
        ...p,
        ...updates,
        automationLanes: nextLanes,
      };
      projectRef.current = nextProj;
      audioEngine.applyLiveAutomationAndUniversalKnobs(nextProj, beat);
      return nextProj;
    });
  };

  // FL-Style Kill Lingering Reverb / Delay / Voices (Ctrl+H)
  const handleKillLingeringTails = () => {
    audioEngine.killLingeringTails();
  };
  const handleKillLingeringTailsRef = useRef(handleKillLingeringTails);
  handleKillLingeringTailsRef.current = handleKillLingeringTails;

  // Universal Reverse across Selected Clip, Notes, or Drum Pads (R hotkey & button)
  const handleReverseSelectedClipOrTarget = (explicitTarget?: {
    trackId: string;
    clipId: string;
    clipKind: 'audio' | 'midi';
  }) => {
    const target = explicitTarget || selectedTimelineClipRef.current;
    if (target) {
      const trk = projectRef.current.tracks.find((t) => t.id === target.trackId);
      if (trk) {
        pushUndoSnapshot();
        if (target.clipKind === 'audio') {
          const updatedClips = getTrackAudioClips(trk).map((c) =>
            c.id === target.clipId ? reverseAudioClip(c) : c
          );
          handleUpdateTrack(trk.id, buildAudioClipUpdates(updatedClips));
        } else {
          const mc = getTrackMidiClips(trk).find((c) => c.id === target.clipId);
          if (mc) {
            handleUpdateTrack(trk.id, reverseMidiClipNotesOnTrack(trk, mc));
          }
        }
        return;
      }
    }

    const active = projectRef.current.tracks.find((t) => t.id === projectRef.current.selectedTrackId);
    if (!active) return;
    const audioClips = getTrackAudioClips(active);
    if (audioClips.length > 0) {
      pushUndoSnapshot();
      const firstId = audioClips[0].id;
      handleUpdateTrack(
        active.id,
        buildAudioClipUpdates(audioClips.map((c) => (c.id === firstId ? reverseAudioClip(c) : c)))
      );
      return;
    }
    const midiClips = getTrackMidiClips(active);
    if (midiClips.length > 0 && active.notes.length > 0) {
      pushUndoSnapshot();
      handleUpdateTrack(active.id, reverseMidiClipNotesOnTrack(active, midiClips[0]));
      return;
    }
    if (active.drumPads && active.drumPads.length > 0) {
      pushUndoSnapshot();
      handleUpdateTrack(active.id, {
        drumPads: active.drumPads.map((pad, idx) => (idx === 0 ? reverseDrumPad(pad) : pad)),
      });
    }
  };
  const handleReverseSelectedClipOrTargetRef = useRef(handleReverseSelectedClipOrTarget);
  handleReverseSelectedClipOrTargetRef.current = handleReverseSelectedClipOrTarget;

  // Add Modulator (LFO / Env Follower) onto target or active track
  const handleAddModulatorToTrack = (kind: 'lfo' | 'env_follower', targetTrackId?: string) => {
    pushUndoSnapshot();
    const current = projectRef.current;
    const target =
      (targetTrackId && current.tracks.find((t) => t.id === targetTrackId)) ||
      current.tracks.find((t) => t.id === current.selectedTrackId) ||
      current.tracks.find((t) => !isReturnTrack(t));

    if (!target) {
      const newTrackId = `trk_mod_${Date.now()}`;
      const mod = createModulatorDevice(kind, 0);
      const newTrack: Track = {
        id: newTrackId,
        name: `${current.tracks.length + 1} Synth`,
        type: 'midi',
        color: getRandomDarkTrackColor(current.tracks[current.tracks.length - 1]?.color),
        volume: 0.85,
        pan: 0,
        mute: false,
        solo: false,
        instrumentType: 'synth',
        waveform: 'sawtooth',
        attack: 0.01,
        release: 0.3,
        fx: { reverbMix: 0.15, filterCutoff: 12000 },
        modulators: [mod],
        notes: [],
        clipStartBeat: 0,
        clipDurationBeats: 16,
      };
      setProject((p) => ({ ...p, tracks: [...p.tracks, newTrack], selectedTrackId: newTrackId }));
      setOpenPianoRollSignal((prev) => ({ trackId: newTrackId, openTab: 'modulators', seq: prev.seq + 1 }));
      return;
    }

    const mod = createModulatorDevice(kind, (target.modulators || []).length);
    handleUpdateTrack(target.id, { modulators: [...(target.modulators || []), mod] });
    setProject((p) => ({ ...p, selectedTrackId: target.id }));
    setOpenPianoRollSignal((prev) => ({ trackId: target.id, openTab: 'modulators', seq: prev.seq + 1 }));
  };

  // Add Audio Sample File as a track (All formats, unlimited length: MP3, WAV, OGG, FLAC, M4A, AAC)
  const handleAddAudioSampleFile = async (file: File) => {
    try {
      await audioEngine.initContext();
      const res = await audioEngine.decodeAudioFile(file);
      pushUndoSnapshot();
      const nextNum = project.tracks.length + 1;
      const durBeats = computeSampleDurationBeats(
        res.buffer.duration,
        projectRef.current.bpm || 120
      );
      const clip: AudioClipData = annotateClipWithDetectedBpm({
        id: `clip_${Date.now()}`,
        name: file.name,
        bufferId: res.bufferId,
        startBeat: 0,
        durationBeats: durBeats,
        peaks: res.peaks,
        sourcePeaks: res.peaks,
        trimStart: 0,
        trimEnd: 1,
      });

      const newTrack: Track = {
        id: `trk_audio_${Date.now()}`,
        name: `${nextNum} ${file.name.replace(/\.[^/.]+$/, '')}`,
        type: 'audio',
        color: getRandomDarkTrackColor(project.tracks[project.tracks.length - 1]?.color),
        volume: 0.9,
        pan: 0,
        mute: false,
        solo: false,
        instrumentType: 'sampler',
        waveform: 'sine',
        attack: 0.01,
        release: 0.15,
        sampleBufferId: res.bufferId,
        sampleFileName: file.name,
        samplePeaks: res.peaks,
        sampleDurationSeconds: res.buffer.duration,
        fx: {
          reverbMix: 0.1,
          filterCutoff: 16000,
          pitchSemitones: 0,
        },
        notes: [],
        ...buildAudioClipUpdates([clip]),
      };

      setAppErrorNotice(null);
      setProject((p) => ({
        ...p,
        tracks: [...p.tracks, newTrack],
        selectedTrackId: newTrack.id,
      }));
      setPreferredDeckTab('simpler');
      setIsDeckMinimized(false);
      setOpenPianoRollSignal((prev) => ({
        trackId: newTrack.id,
        openTab: 'simpler',
        seq: prev.seq + 1,
      }));
    } catch {
      setAppErrorNotice(`Could not decode audio file "${file.name}". Please ensure it is a valid audio format.`);
    }
  };

  // Add Built-in Real Instrument Track (Soundfonts 30+, Group A Keys & Pianos, Piano, Rhodes, Pluck, Lead, Bass, Pad, 808 Drums, Simpler)
  const handleAddInstrumentTrack = (preset: {
    name: string;
    type: 'midi' | 'audio';
    instrumentType: 'piano' | 'rhodes' | 'pluck' | 'harpsichord' | 'organ' | 'guitar' | 'strings' | 'brass' | 'lead' | 'bass' | 'pad' | 'drums' | 'vocal' | 'sampler' | 'synth' | 'custom';
    color: string;
    keyInstrumentId?: KeyInstrumentId;
    instrumentSettings?: KeyInstrumentSettings;
    soundfontInstrumentId?: string;
    gmBank?: number;
    gmProgram?: number;
    waveform?: 'sawtooth' | 'square' | 'triangle' | 'sine';
    attack?: number;
    release?: number;
    filterCutoff?: number;
    samplerPreset?: import('./utils/presets').CustomSamplerPreset;
    activeVstInstrument?: VstPluginInstance;
    isSequencerTrack?: boolean;
    sequencer?: UltimateSequencerState;
  }) => {
    pushUndoSnapshot();
    audioEngine.initContext();
    const nextNum = project.tracks.length + 1;

    if (preset.isSequencerTrack) {
      handleAddSequencerTrack();
      return;
    }

    if (preset.instrumentType === 'sampler' && !preset.keyInstrumentId) {
      const samplerPreset = preset.samplerPreset;

      const newTrack: Track = {
        id: `trk_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
        name: samplerPreset ? `${nextNum} ${samplerPreset.name}` : `${nextNum} Simpler`,
        type: 'midi',
        color: getRandomDarkTrackColor(project.tracks[project.tracks.length - 1]?.color),
        volume: 0.9,
        pan: 0,
        mute: false,
        solo: false,
        instrumentType: 'sampler',
        waveform: samplerPreset?.waveform || 'sine',
        attack: samplerPreset?.attack ?? 0.01,
        release: samplerPreset?.release ?? 0.35,
        sampleBufferId: samplerPreset?.sampleBufferId || 'default_sampler',
        sampleFileName: samplerPreset?.sampleFileName || 'Drop Audio or Load Sample',
        samplePeaks: samplerPreset?.samplePeaks || [
          0.85, 0.72, 0.65, 0.58, 0.52, 0.46, 0.41, 0.36, 0.32, 0.28, 0.24, 0.21, 0.18, 0.15,
          0.13, 0.11, 0.09, 0.08, 0.07, 0.06, 0.05, 0.04, 0.04, 0.03, 0.03, 0.02, 0.02, 0.01,
        ],
        sampleDurationSeconds: samplerPreset?.sampleDurationSeconds || 1.6,
        sampleTrimStart: samplerPreset?.sampleTrimStart ?? 0,
        sampleTrimEnd: samplerPreset?.sampleTrimEnd ?? 1,
        samplePitchSemitones: samplerPreset?.samplePitchSemitones ?? 0,
        samplePlaybackMode: samplerPreset?.samplePlaybackMode ?? 'classic',
        fx: samplerPreset?.fx || {
          reverbMix: 0.2,
          filterCutoff: 12000,
          pitchSemitones: 0,
        },
        notes: [], // Clean, blank empty MIDI track ready for sampling!
      };

      setProject((p) => ({
        ...p,
        tracks: [...p.tracks, newTrack],
        selectedTrackId: newTrack.id,
      }));
      return;
    }

    let waveform: 'sawtooth' | 'square' | 'triangle' | 'sine' = 'sawtooth';
    let attack = 0.02;
    let release = 0.25;
    let filterCutoff = 4500;
    let reverbMix = 0.2;

    if (preset.instrumentType === 'piano') {
      waveform = 'triangle';
      attack = 0.005;
      release = 0.35;
      filterCutoff = 8000;
      reverbMix = 0.25;
    } else if (preset.instrumentType === 'rhodes') {
      waveform = 'sine';
      attack = 0.008;
      release = 0.45;
      filterCutoff = 5500;
      reverbMix = 0.3;
    } else if (preset.instrumentType === 'pluck') {
      waveform = 'triangle';
      attack = 0.004;
      release = 0.2;
      filterCutoff = 6000;
      reverbMix = 0.2;
    } else if (preset.instrumentType === 'bass') {
      waveform = 'triangle';
      attack = 0.01;
      release = 0.15;
      filterCutoff = 900;
      reverbMix = 0.05;
    } else if (preset.instrumentType === 'pad') {
      waveform = 'sine';
      attack = 0.35;
      release = 0.8;
      filterCutoff = 4000;
      reverbMix = 0.45;
    } else if (preset.instrumentType === 'lead') {
      waveform = 'sawtooth';
      attack = 0.01;
      release = 0.2;
      filterCutoff = 5000;
      reverbMix = 0.2;
    } else if (preset.instrumentType === 'drums') {
      waveform = 'sine';
      attack = 0.002;
      release = 0.2;
      filterCutoff = 14000;
      reverbMix = 0.15;
    }

    if (preset.waveform) waveform = preset.waveform;
    if (preset.attack !== undefined) attack = preset.attack;
    if (preset.release !== undefined) release = preset.release;
    if (preset.filterCutoff !== undefined) filterCutoff = preset.filterCutoff;

    const newTrack: Track = {
      id: `trk_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
      name: `${nextNum} ${preset.name}`,
      type: preset.type,
      color: getRandomDarkTrackColor(project.tracks[project.tracks.length - 1]?.color),
      volume: 0.85,
      pan: 0,
      mute: false,
      solo: false,
      instrumentType: preset.instrumentType,
      keyInstrumentId: preset.keyInstrumentId,
      instrumentSettings: preset.instrumentSettings,
      soundfontInstrumentId: preset.soundfontInstrumentId,
      gmBank: preset.gmBank,
      gmProgram: preset.gmProgram,
      waveform,
      attack,
      release,
      fx: {
        reverbMix,
        filterCutoff,
        pitchSemitones: 0,
        drive:
          preset.keyInstrumentId === 'pipe_organ'
            ? 0.28
            : preset.keyInstrumentId === 'electric_piano'
            ? 0.24
            : 0,
      },
      notes: preset.instrumentType === 'drums'
        ? [
            { id: `dn1_${Date.now()}`, pitch: 36, startBeat: 0, durationBeats: 0.25, velocity: 115 }, // Kick
            { id: `dn2_${Date.now()}`, pitch: 36, startBeat: 2, durationBeats: 0.25, velocity: 110 }, // Kick
            { id: `dn3_${Date.now()}`, pitch: 37, startBeat: 1, durationBeats: 0.25, velocity: 105 }, // Snare
            { id: `dn4_${Date.now()}`, pitch: 37, startBeat: 3, durationBeats: 0.25, velocity: 105 }, // Snare
            { id: `dn5_${Date.now()}`, pitch: 39, startBeat: 0, durationBeats: 0.25, velocity: 90 },  // Hat
            { id: `dn6_${Date.now()}`, pitch: 39, startBeat: 0.5, durationBeats: 0.25, velocity: 85 },
            { id: `dn7_${Date.now()}`, pitch: 39, startBeat: 1, durationBeats: 0.25, velocity: 90 },
            { id: `dn8_${Date.now()}`, pitch: 39, startBeat: 1.5, durationBeats: 0.25, velocity: 85 },
            { id: `dn9_${Date.now()}`, pitch: 39, startBeat: 2, durationBeats: 0.25, velocity: 90 },
            { id: `dn10_${Date.now()}`, pitch: 39, startBeat: 2.5, durationBeats: 0.25, velocity: 85 },
            { id: `dn11_${Date.now()}`, pitch: 39, startBeat: 3, durationBeats: 0.25, velocity: 90 },
            { id: `dn12_${Date.now()}`, pitch: 39, startBeat: 3.5, durationBeats: 0.25, velocity: 85 },
          ]
        : [],
      drumPads: preset.instrumentType === 'drums' ? createDefaultDrumPads('808') : undefined,
      clipStartBeat: 0,
      clipDurationBeats: preset.instrumentType === 'drums' ? 4 : 16,
      activeVstInstrument: preset.activeVstInstrument,
    };

    setProject((p) => ({
      ...p,
      tracks: [...p.tracks, newTrack],
      selectedTrackId: newTrack.id,
    }));

    if (preset.instrumentType === 'drums') {
      deckAutoHideGraceUntilRef.current = Date.now() + 5000;
      if (spectrumPlacement === 'dock') setIsSpectrumDeckOpen(false);
      setPreferredDeckTab('drumrack');
      setIsDeckMinimized(false);
      setOpenPianoRollSignal((prev) => ({
        trackId: newTrack.id,
        openTab: 'drumrack',
        seq: prev.seq + 1,
      }));
    }
  };

  // Add Sample Item as new Audio Track from Categorized Sample Library
  const handleAddSampleItemTrack = async (sampleItem: SampleItem) => {
    pushUndoSnapshot();
    await audioEngine.initContext();
    const ctx = audioEngine.getContext();
    if (!ctx) return;

    const buf = generateSampleAudioBuffer(ctx, sampleItem);
    const bufId = `buf_${Date.now()}_${sampleItem.id}`;
    audioEngine.storeAudioBuffer(bufId, buf);
    const realPeaks = audioEngine.extractPeaks(buf, 512);
    const durBeats = Math.max(
      1,
      Math.round((sampleItem.durationSeconds / (60 / (projectRef.current.bpm || 120))) * 4) / 4
    );
    const clip: AudioClipData = annotateClipWithDetectedBpm({
      id: `clip_${Date.now()}`,
      name: sampleItem.name,
      bufferId: bufId,
      startBeat: 0,
      durationBeats: durBeats,
      peaks: realPeaks,
      sourcePeaks: realPeaks,
      trimStart: 0,
      trimEnd: 1,
    });

    const nextNum = project.tracks.length + 1;
    const newTrack: Track = {
      id: `trk_audio_${Date.now()}`,
      name: `${nextNum} ${sampleItem.name.replace(/\.[^/.]+$/, '')}`,
      type: 'audio',
      color: getRandomDarkTrackColor(project.tracks[project.tracks.length - 1]?.color),
      volume: 0.9,
      pan: 0,
      mute: false,
      solo: false,
      instrumentType: 'sampler',
      waveform: 'sine',
      attack: 0.01,
      release: 0.15,
      sampleBufferId: bufId,
      sampleFileName: sampleItem.name,
      samplePeaks: realPeaks,
      sampleDurationSeconds: sampleItem.durationSeconds,
      fx: {
        reverbMix: 0.1,
        filterCutoff: 16000,
        pitchSemitones: 0,
      },
      notes: [],
      ...buildAudioClipUpdates([clip]),
    };

    setProject((p) => ({
      ...p,
      tracks: [...p.tracks, newTrack],
      selectedTrackId: newTrack.id,
    }));
    deckAutoHideGraceUntilRef.current = Date.now() + 3500;
    setPreferredDeckTab('simpler');
    setIsDeckMinimized(false);
    setOpenPianoRollSignal((prev) => ({
      trackId: newTrack.id,
      openTab: 'simpler',
      seq: prev.seq + 1,
    }));
  };

  // Pitch Editor: Generate real Harmony / Double-Tracked audio tracks
  const handleCreateHarmonyTracks = (
    sourceTrack: Track,
    specs: Array<HarmonyTrackSpec & { bufferId: string; peaks: number[]; durationBeats: number }>
  ) => {
    if (specs.length === 0) return;
    pushUndoSnapshot();
    const now = Date.now();
    const createdTracks: Track[] = specs.map((spec, idx) => {
      const clipId = `clip_harm_${now}_${idx}`;
      const newClip: AudioClipData = {
        id: clipId,
        name: `${sourceTrack.name} (${spec.label})`,
        bufferId: spec.bufferId,
        startBeat: sourceTrack.audioClips?.[0]?.startBeat ?? sourceTrack.audioClip?.startBeat ?? 0,
        durationBeats: spec.durationBeats,
        peaks: spec.peaks,
        sourcePeaks: spec.peaks,
        trimStart: 0,
        trimEnd: 1,
        pitchEditorCommitted: true,
      };
      return {
        id: `trk_harm_${now}_${idx}`,
        name: `${sourceTrack.name} · ${spec.label}`,
        type: 'audio',
        color: sourceTrack.color || getRandomDarkTrackColor(sourceTrack.color),
        volume: Math.max(0.45, (sourceTrack.volume ?? 0.85) * 0.78),
        pan: spec.pan,
        mute: false,
        solo: false,
        instrumentType: 'sampler',
        waveform: 'sine',
        attack: 0.01,
        release: 0.15,
        sampleBufferId: spec.bufferId,
        sampleFileName: newClip.name,
        samplePeaks: spec.peaks,
        sampleDurationSeconds: spec.durationBeats * (60 / Math.max(40, projectRef.current.bpm || 120)),
        fx: { reverbMix: sourceTrack.fx?.reverbMix ?? 0.12, filterCutoff: 16000, pitchSemitones: 0 },
        notes: [],
        ...buildAudioClipUpdates([newClip]),
      };
    });

    setProject((p) => {
      const srcIdx = p.tracks.findIndex((t) => t.id === sourceTrack.id);
      const nextTracks = [...p.tracks];
      if (srcIdx >= 0) {
        nextTracks.splice(srcIdx + 1, 0, ...createdTracks);
      } else {
        nextTracks.push(...createdTracks);
      }
      return {
        ...p,
        tracks: nextTracks,
      };
    });
  };

  // Pitch Editor: Extract detected/edited blobs + MPE bends to editable MIDI track
  const handleExtractBlobsToMidiTrack = (
    sourceTrack: Track,
    extractedNotes: MidiNote[],
    clipName: string
  ) => {
    if (extractedNotes.length === 0) return;
    pushUndoSnapshot();
    const now = Date.now();
    const maxEndBeat = extractedNotes.reduce(
      (m, n) => Math.max(m, n.startBeat + n.durationBeats),
      4
    );
    const newClip: MidiClipData = {
      id: `mclip_ext_${now}`,
      name: clipName,
      startBeat: 0,
      durationBeats: Math.max(4, Math.ceil(maxEndBeat)),
      color: sourceTrack.color,
    };
    const newTrack: Track = {
      id: `trk_midi_ext_${now}`,
      name: `${sourceTrack.name} · MIDI`,
      type: 'midi',
      color: getRandomDarkTrackColor(sourceTrack.color),
      volume: 0.85,
      pan: 0,
      mute: false,
      solo: false,
      instrumentType: 'keys',
      keyInstrumentId: 'electric_piano',
      instrumentSettings: createDefaultKeyInstrumentSettings('electric_piano'),
      waveform: 'triangle',
      attack: 0.01,
      release: 0.25,
      fx: { reverbMix: 0.14, filterCutoff: 14000, pitchSemitones: 0 },
      notes: extractedNotes,
      midiClips: [newClip],
      clipStartBeat: 0,
      clipDurationBeats: newClip.durationBeats,
    };
    setProject((p) => {
      const srcIdx = p.tracks.findIndex((t) => t.id === sourceTrack.id);
      const nextTracks = [...p.tracks];
      if (srcIdx >= 0) {
        nextTracks.splice(srcIdx + 1, 0, newTrack);
      } else {
        nextTracks.push(newTrack);
      }
      return {
        ...p,
        tracks: nextTracks,
      };
    });
  };

  // Pitch Editor: Non-Destructive Commit / Bounce to clip + Re-Open Pitch badge
  const handleCommitPitchEditorClip = (params: {
    trackId: string;
    clipId: string;
    clipKind: 'audio' | 'midi';
    bufferId: string;
    peaks: number[];
    durationBeats: number;
    sessionState: PitchEditorSessionState;
  }) => {
    pushUndoSnapshot();
    setProject((p) => ({
      ...p,
      tracks: p.tracks.map((t) => {
        if (t.id !== params.trackId) return t;
        if (params.clipKind === 'audio') {
          const curAudio = getTrackAudioClips(t);
          const nextAudio = curAudio.map((c) =>
            c.id === params.clipId
              ? {
                  ...c,
                  bufferId: params.bufferId,
                  peaks: params.peaks,
                  sourcePeaks: params.peaks,
                  durationBeats: Math.max(c.durationBeats, params.durationBeats),
                  pitchEditorState: params.sessionState,
                  pitchEditorCommitted: true,
                }
              : c
          );
          return {
            ...t,
            sampleBufferId: params.bufferId,
            samplePeaks: params.peaks,
            pitchEditorState: params.sessionState,
            pitchEditorCommitted: true,
            ...buildAudioClipUpdates(nextAudio),
          };
        }
        const curMidi = getTrackMidiClips(t);
        const nextMidi =
          curMidi.length > 0
            ? curMidi.map((c) =>
                c.id === params.clipId
                  ? {
                      ...c,
                      pitchEditorState: params.sessionState,
                      pitchEditorCommitted: true,
                    }
                  : c
              )
            : curMidi;
        return {
          ...t,
          midiClips: nextMidi,
          pitchEditorState: params.sessionState,
          pitchEditorCommitted: true,
        };
      }),
    }));
  };

  // Add User Custom Sample (unlimited length from IndexedDB) as new Audio Track from My Library
  const handleAddUserSampleTrack = async (smp: UserCustomSample) => {
    pushUndoSnapshot();
    await audioEngine.initContext();

    const buffer = await ensureUserCustomSampleBuffer(smp);
    const durSec = buffer?.duration || smp.durationSeconds || 2;
    const durBeats = computeSampleDurationBeats(durSec, projectRef.current.bpm || 120);
    const peaks =
      smp.peaks && smp.peaks.length > 0
        ? smp.peaks
        : buffer
        ? audioEngine.extractPeaks(buffer, Math.min(8192, Math.max(512, Math.ceil(durSec * 24))))
        : [];
    const clip: AudioClipData = annotateClipWithDetectedBpm({
      id: `clip_${Date.now()}`,
      name: smp.name,
      bufferId: smp.bufferId,
      startBeat: 0,
      durationBeats: durBeats,
      peaks,
      trimStart: 0,
      trimEnd: 1,
    });

    const nextNum = project.tracks.length + 1;
    const newTrack: Track = {
      id: `trk_audio_${Date.now()}`,
      name: `${nextNum} ${smp.name}`,
      type: 'audio',
      color: getRandomDarkTrackColor(project.tracks[project.tracks.length - 1]?.color),
      volume: 0.9,
      pan: 0,
      mute: false,
      solo: false,
      instrumentType: 'sampler',
      waveform: 'sine',
      attack: 0.01,
      release: 0.15,
      sampleBufferId: smp.bufferId,
      sampleFileName: smp.name,
      samplePeaks: peaks,
      sampleDurationSeconds: durSec,
      fx: {
        reverbMix: 0.1,
        filterCutoff: 16000,
        pitchSemitones: 0,
      },
      notes: [],
      ...buildAudioClipUpdates([clip]),
    };

    setProject((p) => ({
      ...p,
      tracks: [...p.tracks, newTrack],
      selectedTrackId: newTrack.id,
    }));
    setPreferredDeckTab('simpler');
    setIsDeckMinimized(false);
    setOpenPianoRollSignal((prev) => ({
      trackId: newTrack.id,
      openTab: 'simpler',
      seq: prev.seq + 1,
    }));
  };

  // Add VST Instrument Track & open its GUI window
  const handleAddVstInstrumentTrack = (definition: VstPluginDefinition) => {
    pushUndoSnapshot();
    const inst = createVstInstance(definition);
    const nextNum = project.tracks.length + 1;
    const newTrack: Track = {
      id: `trk_vst_${Date.now()}`,
      name: `${nextNum} ${definition.name}`,
      type: 'midi',
      color: getRandomDarkTrackColor(project.tracks[project.tracks.length - 1]?.color),
      volume: 0.85,
      pan: 0,
      mute: false,
      solo: false,
      instrumentType: 'synth',
      waveform: 'sawtooth',
      attack: 0.01,
      release: 0.35,
      fx: {
        reverbMix: 0.15,
        filterCutoff: 14000,
        pitchSemitones: 0,
      },
      notes: [],
      activeVstInstrument: inst,
    };

    setProject((p) => ({
      ...p,
      tracks: [...p.tracks, newTrack],
      selectedTrackId: newTrack.id,
    }));

    if (definition.isNative && definition.path) {
      void NativeVstBridge.getInstance()
        .instantiatePlugin(
          definition.path,
          definition.format,
          audioSettings.pluginSandboxEnabled ?? true,
          definition.pluginId,
          definition.name,
          true
        )
        .then((res) => {
          if (!res) return;
          if (res.error) {
            setActiveVstModal({
              instance: { ...inst, crashed: true, crashMessage: res.error },
              trackName: newTrack.name,
              trackId: newTrack.id,
            });
            handleUpdateVstInstanceForTrack(newTrack.id, inst.instanceId, {
              crashed: true,
              crashMessage: res.error,
            });
          } else if (res.instanceId) {
            handleUpdateVstInstanceForTrack(newTrack.id, inst.instanceId, {
              nativeInstanceId: res.instanceId,
              nativePath: definition.path,
              latencySamples: res.latencySamples ?? 0,
            });
          }
        });
    } else {
      setActiveVstModal({
        instance: inst,
        trackName: newTrack.name,
        trackId: newTrack.id,
      });
    }
  };

  // Add VST Effect to specified track & open GUI
  const handleAddVstEffectToTrack = (trackId: string, definition: VstPluginDefinition) => {
    pushUndoSnapshot();
    const inst = createVstInstance(definition);
    setProject((p) => {
      const trk = p.tracks.find((t) => t.id === trackId);
      if (!trk || trackId === 'new_track') {
        // Auto-create a track to host this effect
        const nextNum = p.tracks.length + 1;
        const newTrack: Track = {
          id: `trk_fx_${Date.now()}`,
          name: `${nextNum} ${definition.name}`,
          type: 'midi',
          color: getRandomDarkTrackColor(p.tracks[p.tracks.length - 1]?.color),
          volume: 0.85,
          pan: 0,
          mute: false,
          solo: false,
          instrumentType: 'synth',
          waveform: 'sawtooth',
          attack: 0.01,
          release: 0.35,
          fx: { reverbMix: 0.15, filterCutoff: 14000, pitchSemitones: 0 },
          notes: [],
          vstPlugins: [inst],
        };

        setActiveVstModal({
          instance: inst,
          trackName: newTrack.name,
          trackId: newTrack.id,
        });

        return {
          ...p,
          tracks: [...p.tracks, newTrack],
          selectedTrackId: newTrack.id,
        };
      }

      const trackName = trk.name;
      const updated = p.tracks.map((t) => {
        if (t.id === trackId) {
          return {
            ...t,
            vstPlugins: [...(t.vstPlugins || []), inst],
          };
        }
        return t;
      });

      setActiveVstModal({
        instance: inst,
        trackName,
        trackId,
      });

      return { ...p, tracks: updated };
    });

    if (definition.isNative && definition.path) {
      const targetId = trackId === 'new_track' ? projectRef.current.selectedTrackId : trackId;
      void NativeVstBridge.getInstance()
        .instantiatePlugin(
          definition.path,
          definition.format,
          audioSettings.pluginSandboxEnabled ?? true,
          definition.pluginId,
          definition.name
        )
        .then((res) => {
          if (!res) return;
          const resolvedId = targetId || projectRef.current.selectedTrackId;
          if (res.error) {
            handleUpdateVstInstanceForTrack(resolvedId, inst.instanceId, {
              crashed: true,
              crashMessage: res.error,
            });
          } else if (res.instanceId) {
            handleUpdateVstInstanceForTrack(resolvedId, inst.instanceId, {
              nativeInstanceId: res.instanceId,
              nativePath: definition.path,
              latencySamples: res.latencySamples ?? 0,
            });
          }
        });
    }
  };

  const handleDropVstEffect = (trackId: string, vstPluginId: string) => {
    const def = getVstDefinition(vstPluginId);
    if (!def) return;
    if (def.type === 'instrument') {
      const trk = projectRef.current.tracks.find((t) => t.id === trackId);
      if (trk) {
        const inst = createVstInstance(def);
        pushUndoSnapshot();
        setProject((p) => ({
          ...p,
          selectedTrackId: trackId,
          tracks: p.tracks.map((t) => {
            if (t.id !== trackId) return t;
            const hasMidiClips = Boolean(t.midiClips && t.midiClips.length > 0);
            const fallbackMidiClips =
              t.type === 'audio' && !hasMidiClips
                ? [
                    {
                      id: `mclip_vst_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
                      name: `${def.name} Pattern`,
                      startBeat: 0,
                      durationBeats: 8,
                      color: t.color,
                    },
                  ]
                : t.midiClips;
            return {
              ...t,
              type: 'midi',
              instrumentType: 'synth',
              isSequencerTrack: false,
              keyInstrumentId: undefined,
              instrumentSettings: undefined,
              activeVstInstrument: inst,
              midiClips: fallbackMidiClips,
            };
          }),
        }));
        setActiveVstModal({ instance: inst, trackName: trk.name, trackId });
        if (def.isNative && def.path) {
          void NativeVstBridge.getInstance()
            .instantiatePlugin(
              def.path,
              def.format,
              audioSettings.pluginSandboxEnabled ?? true,
              def.pluginId,
              def.name
            )
            .then((res) => {
              if (!res) return;
              if (res.error) {
                handleUpdateVstInstanceForTrack(trackId, inst.instanceId, {
                  crashed: true,
                  crashMessage: res.error,
                });
              } else if (res.instanceId) {
                handleUpdateVstInstanceForTrack(trackId, inst.instanceId, {
                  nativeInstanceId: res.instanceId,
                  nativePath: def.path,
                  latencySamples: res.latencySamples ?? 0,
                });
              }
            });
        }
      } else {
        handleAddVstInstrumentTrack(def);
      }
      return;
    }
    handleAddVstEffectToTrack(trackId, def);
  };

  const handleAddMasterFxEffect = (
    effectId: MasterFxId,
    targetTrackId?: string,
    options?: { openDeck?: boolean }
  ) => {
    const newCard = createMasterFxCard(effectId);
    const shouldOpenDeck = options?.openDeck ?? true;
    pushUndoSnapshot();

    const current = projectRef.current;
    const explicitTarget =
      targetTrackId && targetTrackId !== '__new__'
        ? current.tracks.find((t) => t.id === targetTrackId)
        : undefined;
    const fallbackTarget =
      explicitTarget ||
      current.tracks.find((t) => t.id === current.selectedTrackId) ||
      current.tracks[0];

    if (!fallbackTarget || targetTrackId === '__new__') {
      const newTrackId = `trk_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
      const color = getRandomDarkTrackColor(current.tracks[current.tracks.length - 1]?.color);
      const newTrack: Track = {
        id: newTrackId,
        name: `${current.tracks.length + 1} Synth`,
        type: 'midi',
        color,
        volume: 0.85,
        pan: 0,
        mute: false,
        solo: false,
        instrumentType: 'synth',
        waveform: 'sawtooth',
        attack: 0.01,
        release: 0.35,
        fx: { filterCutoff: 12000, reverbMix: 0.15 },
        masterFxChain: [newCard],
        notes: [],
        midiClips: [{ id: `mclip_${Date.now()}`, name: 'Synth MIDI', startBeat: 0, durationBeats: 16 }],
        clipStartBeat: 0,
        clipDurationBeats: 16,
      };
      setProject((p) => ({
        ...p,
        selectedTrackId: newTrackId,
        tracks: [...p.tracks, newTrack],
      }));
      if (shouldOpenDeck) {
        setOpenPianoRollSignal((prev) => ({
          trackId: newTrackId,
          openTab: 'fx',
          fxInstanceId: newCard.instanceId,
          seq: prev.seq + 1,
        }));
      }
      return;
    }

    const resolvedId = fallbackTarget.id;
    setProject((p) => ({
      ...p,
      selectedTrackId: resolvedId,
      tracks: p.tracks.map((t) =>
        t.id === resolvedId
          ? { ...t, masterFxChain: [...(t.masterFxChain || []), newCard] }
          : t
      ),
    }));
    if (shouldOpenDeck) {
      setOpenPianoRollSignal((prev) => ({
        trackId: resolvedId,
        openTab: 'fx',
        fxInstanceId: newCard.instanceId,
        seq: prev.seq + 1,
      }));
    }
  };

  const handleInspectTrackFx = (trackId: string, fxInstanceId: string) => {
    setProject((p) => ({ ...p, selectedTrackId: trackId }));
    setOpenPianoRollSignal((prev) => ({
      trackId,
      openTab: 'fx',
      fxInstanceId,
      seq: prev.seq + 1,
    }));
  };

  const handleReorderTrackFx = (
    targetId: 'master' | string,
    fromIdx: number,
    toIdx: number
  ) => {
    pushUndoSnapshot('Reorder FX Slot');
    setProject((p) => {
      if (targetId === 'master') {
        const res = reorderFxChainSlot(p.masterFxChain || [], fromIdx, toIdx);
        return { ...p, masterFxChain: res.chain };
      }
      return {
        ...p,
        tracks: p.tracks.map((t) => {
          if (t.id !== targetId) return t;
          const res = reorderFxChainSlot(
            t.masterFxChain || [],
            fromIdx,
            toIdx,
            t.postFaderFxStartIndex
          );
          return {
            ...t,
            masterFxChain: res.chain,
            postFaderFxStartIndex: res.postFaderStartIndex,
          };
        }),
      };
    });
  };

  const handleCopyFxToTrack = (
    sourceTargetId: 'master' | string,
    instanceId: string,
    destTargetId: 'master' | string
  ) => {
    const cur = projectRef.current;
    const srcChain =
      sourceTargetId === 'master'
        ? cur.masterFxChain || []
        : cur.tracks.find((t) => t.id === sourceTargetId)?.masterFxChain || [];
    let found: MasterFxCardNode | undefined;
    for (const node of srcChain) {
      if (node.kind === 'effect' && node.instanceId === instanceId) {
        found = node;
        break;
      }
      if (node.kind === 'rack') {
        const hit = node.children.find((c) => c.instanceId === instanceId);
        if (hit) {
          found = hit;
          break;
        }
      }
    }
    if (!found) return;
    const cloned = cloneFxCardForTrackCopy(found);
    pushUndoSnapshot('Copy FX Across Channel');
    setProject((p) => {
      if (destTargetId === 'master') {
        return { ...p, masterFxChain: [...(p.masterFxChain || []), cloned] };
      }
      return {
        ...p,
        tracks: p.tracks.map((t) =>
          t.id === destTargetId
            ? { ...t, masterFxChain: [...(t.masterFxChain || []), cloned] }
            : t
        ),
      };
    });
  };

  const findParametricEqCard = (chain?: MasterFxChainNode[]): MasterFxCardNode | null => {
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

  const handleOpenAbleEqPro = (targetId: 'master' | string) => {
    const cur = projectRef.current;
    if (targetId === 'master') {
      if (!findParametricEqCard(cur.masterFxChain)) {
        pushUndoSnapshot();
        const card = createMasterFxCard('parametric_eq', '< Default >');
        setProject((p) => ({
          ...p,
          masterFxChain: [...(p.masterFxChain || []), card],
        }));
      }
      setAbleEqTarget('master');
      setFloatingDeckTabs((prev) => [...prev.filter((id) => id !== 'equalizer'), 'equalizer']);
      return;
    }

    const trk = cur.tracks.find((t) => t.id === targetId);
    if (!trk) return;
    if (!findParametricEqCard(trk.masterFxChain)) {
      pushUndoSnapshot();
      const card = createMasterFxCard('parametric_eq', '< Default >');
      setProject((p) => ({
        ...p,
        selectedTrackId: targetId,
        tracks: p.tracks.map((t) =>
          t.id === targetId
            ? { ...t, masterFxChain: [...(t.masterFxChain || []), card] }
            : t
        ),
      }));
    } else {
      setProject((p) => ({ ...p, selectedTrackId: targetId }));
    }
    setAbleEqTarget(targetId);
    setFloatingDeckTabs((prev) => [...prev.filter((id) => id !== 'equalizer'), 'equalizer']);
  };

  const handleOpenAbleCompPro = (targetId: 'master' | string) => {
    const cur = projectRef.current;
    const resolvedTrack =
      targetId !== 'master'
        ? cur.tracks.find((t) => t.id === targetId)
        : cur.tracks.find((t) => t.id === cur.selectedTrackId) || cur.tracks[0];

    if (!resolvedTrack) {
      pushUndoSnapshot();
      const card = createMasterFxCard('dynamic_compressor', '< Default >');
      setProject((p) => ({
        ...p,
        masterFxChain: [...(p.masterFxChain || []), card],
      }));
      return;
    }

    let existingInstanceId: string | null = null;
    for (const node of resolvedTrack.masterFxChain || []) {
      if (node.kind === 'effect' && node.effectId === 'dynamic_compressor') {
        existingInstanceId = node.instanceId;
        break;
      }
      if (node.kind === 'rack') {
        const child = node.children.find((c) => c.effectId === 'dynamic_compressor');
        if (child) {
          existingInstanceId = child.instanceId;
          break;
        }
      }
    }

    if (!existingInstanceId) {
      pushUndoSnapshot();
      const newCard = createMasterFxCard('dynamic_compressor', '< Default >');
      existingInstanceId = newCard.instanceId;
      setProject((p) => ({
        ...p,
        selectedTrackId: resolvedTrack.id,
        tracks: p.tracks.map((t) =>
          t.id === resolvedTrack.id
            ? { ...t, masterFxChain: [...(t.masterFxChain || []), newCard] }
            : t
        ),
      }));
    } else {
      setProject((p) => ({ ...p, selectedTrackId: resolvedTrack.id }));
    }

    setOpenPianoRollSignal((prev) => ({
      trackId: resolvedTrack.id,
      openTab: 'fx',
      fxInstanceId: existingInstanceId!,
      seq: prev.seq + 1,
    }));
  };

  const handleOpenVstWindow = (instance: VstPluginInstance, trackName: string, trackId: string) => {
    const bridge = NativeVstBridge.getInstance();
    if (bridge.isNativeHostAvailable() && (instance.nativeInstanceId || instance.nativePath)) {
      void (async () => {
        if (instance.nativeInstanceId) {
          const ok = await bridge.reopenNativePluginGui(instance.nativeInstanceId);
          if (ok) return;
        }
        const path = instance.nativePath || getVstDefinition(instance.pluginId)?.path;
        if (path) {
          const res = await bridge.instantiatePlugin(
            path,
            instance.format || 'VST3',
            true,
            instance.pluginId,
            instance.name,
            true
          );
          if (res?.instanceId) {
            handleUpdateVstInstanceForTrack(trackId, instance.instanceId, {
              nativeInstanceId: res.instanceId,
              nativePath: path,
              latencySamples: res.latencySamples ?? 0,
            });
          }
        }
      })();
      return;
    }
    setActiveVstModal({ instance, trackName, trackId });
  };

  // Restore saved native plugins silently in background on startup so Piano Roll plays immediately
  useEffect(() => {
    const bridge = NativeVstBridge.getInstance();
    if (!bridge.isNativeHostAvailable()) return;
    for (const trk of projectRef.current.tracks) {
      const inst = trk.activeVstInstrument;
      const path = inst?.nativePath || (inst ? getVstDefinition(inst.pluginId)?.path : undefined);
      if (inst && path) {
        void bridge
          .instantiatePlugin(path, inst.format || 'VST3', true, inst.pluginId, inst.name, false)
          .then((res) => {
            if (res?.instanceId) {
              handleUpdateVstInstanceForTrack(trk.id, inst.instanceId, {
                nativeInstanceId: res.instanceId,
                nativePath: path,
                latencySamples: res.latencySamples ?? 0,
              });
            }
          });
      }
    }
  }, []);

  const handleCloseVstWindow = () => {
    setActiveVstModal(null);
  };

  const handleUpdateVstParameters = (instanceId: string, parameters: Record<string, number>) => {
    if (!activeVstModal) return;
    const { trackId } = activeVstModal;

    setProject((prev) => ({
      ...prev,
      tracks: prev.tracks.map((t) => {
        if (t.id !== trackId) return t;

        if (t.activeVstInstrument && t.activeVstInstrument.instanceId === instanceId) {
          const updatedInst = { ...t.activeVstInstrument, parameters };
          setActiveVstModal((curr) => (curr ? { ...curr, instance: updatedInst } : null));
          return { ...t, activeVstInstrument: updatedInst };
        }

        if (t.vstPlugins) {
          const updatedPlugins = t.vstPlugins.map((p) =>
            p.instanceId === instanceId ? { ...p, parameters } : p
          );
          const found = updatedPlugins.find((p) => p.instanceId === instanceId);
          if (found) {
            setActiveVstModal((curr) => (curr ? { ...curr, instance: found } : null));
          }
          return { ...t, vstPlugins: updatedPlugins };
        }

        return t;
      }),
    }));
  };

  const handleUpdateVstInstanceForTrack = (
    targetTrackId: string,
    instanceId: string,
    patch: Partial<VstPluginInstance>
  ) => {
    setProject((prev) => ({
      ...prev,
      tracks: prev.tracks.map((t) => {
        if (t.id !== targetTrackId) return t;
        if (t.activeVstInstrument && t.activeVstInstrument.instanceId === instanceId) {
          const updatedInst = { ...t.activeVstInstrument, ...patch };
          setActiveVstModal((curr) =>
            curr && curr.instance.instanceId === instanceId ? { ...curr, instance: updatedInst } : curr
          );
          return { ...t, activeVstInstrument: updatedInst };
        }
        if (t.vstPlugins) {
          const updatedPlugins = t.vstPlugins.map((p) =>
            p.instanceId === instanceId ? { ...p, ...patch } : p
          );
          const found = updatedPlugins.find((p) => p.instanceId === instanceId);
          if (found) {
            setActiveVstModal((curr) =>
              curr && curr.instance.instanceId === instanceId ? { ...curr, instance: found } : curr
            );
          }
          return { ...t, vstPlugins: updatedPlugins };
        }
        return t;
      }),
    }));
  };

  const handleUpdateVstInstance = (instanceId: string, patch: Partial<VstPluginInstance>) => {
    if (!activeVstModal) return;
    handleUpdateVstInstanceForTrack(activeVstModal.trackId, instanceId, patch);
  };

  const handleReloadCrashedVst = (instanceId: string) => {
    handleUpdateVstInstance(instanceId, {
      crashed: false,
      crashMessage: undefined,
      enabled: true,
      bypassed: false,
    });
  };

  const handleAutomateVstParameter = (
    trackId: string,
    instanceId: string,
    paramId: string,
    paramName: string,
    min: number,
    max: number,
    unit?: string
  ) => {
    const laneParamId = `vst:${instanceId}:${paramId}`;
    pushUndoSnapshot();
    setProject((prev) => ({
      ...prev,
      automationVisible: true,
      tracks: prev.tracks.map((t) => {
        if (t.id !== trackId) return t;
        const existing = t.automationLanes ?? [];
        const already = existing.find((l) => l.paramId === laneParamId);
        if (already) {
          return {
            ...t,
            automationLanes: existing.map((l) =>
              l.id === already.id ? { ...l, expanded: true, bypassed: false } : l
            ),
          };
        }
        const newLane = {
          id: `auto_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          trackId,
          paramId: laneParamId,
          paramLabel: paramName,
          min,
          max,
          unit,
          expanded: true,
          bypassed: false,
          color: '#38bdf8',
          points: [
            { id: `pt_${Date.now()}_0`, beat: 0, value: 0.5, curve: 'linear' as const, tension: 0 },
          ],
        };
        return {
          ...t,
          automationLanes: [...existing, newLane],
        };
      }),
    }));
  };

  const handleUpdateDrumPads = (pads: DrumPad[]) => {
    setProject((p) => ({
      ...p,
      tracks: p.tracks.map((t) =>
        t.id === p.selectedTrackId ? { ...t, drumPads: pads } : t
      ),
    }));
  };

  // Add note in active track and keep enclosing MIDI clips covered without overlapping neighbors
  const handleAddNote = (note: MidiNote) => {
    pushUndoSnapshot();
    setProject((p) => ({
      ...p,
      tracks: p.tracks.map((t) => {
        if (t.id !== p.selectedTrackId) return t;
        const nextNotes = mergeOverlappingSamePitchNotes([...t.notes, note], note.id);
        const nextClips = ensureTrackMidiClipsCoverNotes(t, nextNotes);
        return {
          ...t,
          notes: nextNotes,
          midiClips: nextClips,
          clipStartBeat: nextClips[0]?.startBeat ?? t.clipStartBeat ?? 0,
          clipDurationBeats: nextClips[0]?.durationBeats ?? t.clipDurationBeats ?? 16,
        };
      }),
    }));
  };

  // Delete note in active MIDI track
  const handleDeleteNote = (noteId: string) => {
    pushUndoSnapshot();
    setProject((p) => ({
      ...p,
      tracks: p.tracks.map((t) =>
        t.id === p.selectedTrackId ? { ...t, notes: t.notes.filter((n) => n.id !== noteId) } : t
      ),
    }));
  };

  const handleClearNotes = () => {
    pushUndoSnapshot();
    setProject((p) => ({
      ...p,
      tracks: p.tracks.map((t) =>
        t.id === p.selectedTrackId ? { ...t, notes: [] } : t
      ),
    }));
  };

  const handleQuantizeTrackNotes = (trackId: string, gridStepBeats: number) => {
    if (gridStepBeats <= 0) return;
    pushUndoSnapshot();
    setProject((p) => ({
      ...p,
      tracks: p.tracks.map((t) => {
        if (t.id !== trackId) return t;
        const quantizedNotes = quantizeMidiNotes(t.notes || [], gridStepBeats);
        const nextClips = ensureTrackMidiClipsCoverNotes(t, quantizedNotes);
        return {
          ...t,
          notes: quantizedNotes,
          midiClips: nextClips,
          clipStartBeat: nextClips[0]?.startBeat ?? t.clipStartBeat ?? 0,
          clipDurationBeats: nextClips[0]?.durationBeats ?? t.clipDurationBeats ?? 16,
        };
      }),
    }));
  };

  // Live recording of drum pad hits or piano keys while timeline is playing or recording
  const handleLiveRecordNote = (pitch: number, durationBeats: number = 0.25) => {
    if (!isRecording) return;
    const rawBeat = isPlaying ? audioEngine.getExactContinuousBeat() : 0;
    const startBeat = Math.max(0, Math.round(rawBeat * 4) / 4);

    const newNote: MidiNote = {
      id: `rec_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
      pitch,
      startBeat,
      durationBeats,
      velocity: 115,
    };

    setProject((p) => ({
      ...p,
      tracks: p.tracks.map((t) => {
        if (t.id !== p.selectedTrackId) return t;
        const filtered = t.notes.filter(
          (n) => !(n.pitch === pitch && Math.abs(n.startBeat - startBeat) < 0.15)
        );
        const nextNotes = [...filtered, newNote];
        const nextClips = ensureTrackMidiClipsCoverNotes(t, nextNotes);
        return {
          ...t,
          notes: nextNotes,
          midiClips: nextClips,
          clipStartBeat: nextClips[0]?.startBeat ?? t.clipStartBeat ?? 0,
          clipDurationBeats: nextClips[0]?.durationBeats ?? t.clipDurationBeats ?? 16,
        };
      }),
    }));
  };

  // --- ABLETON-STYLE CROSS-LANE CLIP DRAG, PORTION SLICING & UNIVERSAL ASSET DROP ---

  const handleMoveClip = (
    sourceTrackId: string,
    clipId: string,
    clipKind: 'audio' | 'midi',
    targetTrackId: string | '__new__',
    targetStartBeat: number
  ) => {
    const safeBeat = Math.max(0, targetStartBeat);
    pushUndoSnapshot();

    setProject((p) => {
      const src = p.tracks.find((t) => t.id === sourceTrackId);
      if (!src) return p;

      if (clipKind === 'audio') {
        const srcClips = getTrackAudioClips(src);
        const clip = srcClips.find((c) => c.id === clipId);
        if (!clip) return p;

        const movedClip: AudioClipData = { ...clip, startBeat: safeBeat };

        if (targetTrackId === sourceTrackId) {
          const updatedClips = resolveNonOverlappingAudioClips(srcClips, movedClip);
          return {
            ...p,
            tracks: p.tracks.map((t) =>
              t.id === sourceTrackId ? { ...t, ...buildAudioClipUpdates(updatedClips) } : t
            ),
          };
        }

        const remainingSrcClips = srcClips.filter((c) => c.id !== clipId);

        if (targetTrackId === '__new__') {
          const newTrk: Track = {
            ...src,
            id: `trk_audio_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
            name: `${p.tracks.length + 1} ${clip.name.replace(/\.[^/.]+$/, '')}`,
            type: 'audio',
            notes: [],
            midiClips: undefined,
            ...buildAudioClipUpdates([movedClip]),
          };
          return {
            ...p,
            tracks: [
              ...p.tracks.map((t) =>
                t.id === sourceTrackId ? { ...t, ...buildAudioClipUpdates(remainingSrcClips) } : t
              ),
              newTrk,
            ],
            selectedTrackId: newTrk.id,
          };
        }

        return {
          ...p,
          tracks: p.tracks.map((t) => {
            if (t.id === sourceTrackId) {
              return { ...t, ...buildAudioClipUpdates(remainingSrcClips) };
            }
            if (t.id === targetTrackId) {
              const targetClips = resolveNonOverlappingAudioClips(getTrackAudioClips(t), movedClip);
              const isBlankEmptyMidi =
                t.type === 'midi' &&
                (!t.notes || t.notes.length === 0) &&
                (!t.instrumentType || t.instrumentType === 'empty' || t.instrumentType === 'none');
              return {
                ...t,
                ...(isBlankEmptyMidi ? { midiClips: [] } : {}),
                sampleBufferId: t.sampleBufferId || movedClip.bufferId,
                ...buildAudioClipUpdates(targetClips),
              };
            }
            return t;
          }),
          selectedTrackId: targetTrackId,
        };
      }

      // MIDI Clip move (along with all notes inside that clip)
      const srcMidiClips = getTrackMidiClips(src);
      const clip = srcMidiClips.find((c) => c.id === clipId);
      if (!clip) return p;

      const { updatedClip, movedNotes, remainingNotes } = moveMidiClipWithNotes(
        clip,
        src.notes || [],
        safeBeat
      );

      if (targetTrackId === sourceTrackId) {
        const resolved = resolveNonOverlappingMidiClipsAndNotes(
          srcMidiClips.filter((c) => c.id !== clipId),
          remainingNotes,
          updatedClip,
          movedNotes
        );
        return {
          ...p,
          tracks: p.tracks.map((t) =>
            t.id === sourceTrackId
              ? {
                  ...t,
                  clipStartBeat: resolved.clips[0]?.startBeat ?? safeBeat,
                  clipDurationBeats: resolved.clips[0]?.durationBeats ?? updatedClip.durationBeats,
                  midiClips: resolved.clips,
                  notes: resolved.notes,
                }
              : t
          ),
        };
      }

      const remainingSrcMidiClips = srcMidiClips.filter((c) => c.id !== clipId);

      if (targetTrackId === '__new__') {
        const newTrk: Track = {
          ...src,
          id: `trk_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          name: `${p.tracks.length + 1} ${clip.name || src.name}`,
          audioClip: undefined,
          audioClips: undefined,
          notes: movedNotes,
          midiClips: [updatedClip],
          clipStartBeat: updatedClip.startBeat,
          clipDurationBeats: updatedClip.durationBeats,
        };
        return {
          ...p,
          tracks: [
            ...p.tracks.map((t) =>
              t.id === sourceTrackId
                ? { ...t, midiClips: remainingSrcMidiClips, notes: remainingNotes }
                : t
            ),
            newTrk,
          ],
          selectedTrackId: newTrk.id,
        };
      }

      return {
        ...p,
        tracks: p.tracks.map((t) => {
          if (t.id === sourceTrackId) {
            return { ...t, midiClips: remainingSrcMidiClips, notes: remainingNotes };
          }
          if (t.id === targetTrackId) {
            const resolved = resolveNonOverlappingMidiClipsAndNotes(
              getTrackMidiClips(t),
              t.notes || [],
              updatedClip,
              movedNotes
            );
            return {
              ...t,
              midiClips: resolved.clips,
              notes: resolved.notes,
              clipStartBeat: resolved.clips[0]?.startBeat ?? t.clipStartBeat,
              clipDurationBeats: resolved.clips[0]?.durationBeats ?? t.clipDurationBeats,
            };
          }
          return t;
        }),
        selectedTrackId: targetTrackId,
      };
    });
  };

  const handleResizeClip = (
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
  ) => {
    setProject((p) => ({
      ...p,
      tracks: p.tracks.map((t) => {
        if (t.id !== trackId) return t;
        if (clipKind === 'audio') {
          const clips = getTrackAudioClips(t);
          const orig = clips.find((c) => c.id === clipId);
          const edge: 'left' | 'right' =
            resizeContext?.edge ??
            (orig && Math.abs(nextStartBeat - orig.startBeat) > 1e-4 ? 'left' : 'right');
          const clamped = clampClipResizeBounds(
            clips,
            clipId,
            edge,
            nextStartBeat,
            nextDurationBeats
          );
          const updated = clips
            .map((c) => {
              if (c.id !== clipId) return c;
              const resolvedTrimStart = nextTrimStart ?? c.trimStart ?? 0;
              const resolvedTrimEnd = nextTrimEnd ?? c.trimEnd ?? 1;
              const fullSourcePeaks =
                c.sourcePeaks && c.sourcePeaks.length > 0
                  ? c.sourcePeaks
                  : (c.trimStart ?? 0) <= 1e-4 && (c.trimEnd ?? 1) >= 1 - 1e-4 && c.peaks?.length
                  ? c.peaks
                  : undefined;
              const refreshedPeaks = fullSourcePeaks
                ? slicePeaksRange(fullSourcePeaks, resolvedTrimStart, resolvedTrimEnd)
                : c.peaks;
              return {
                ...c,
                startBeat: clamped.startBeat,
                durationBeats: clamped.durationBeats,
                trimStart: resolvedTrimStart,
                trimEnd: resolvedTrimEnd,
                sourceDurationBeats: nextSourceDurationBeats,
                sourcePeaks: fullSourcePeaks,
                peaks: refreshedPeaks,
              };
            })
            .sort((a, b) => a.startBeat - b.startBeat);
          return { ...t, ...buildAudioClipUpdates(updated) };
        }
        const midiClips = getTrackMidiClips(t);
        const origMidi = midiClips.find((c) => c.id === clipId);
        if (!origMidi) return t;
        const edge: 'left' | 'right' =
          resizeContext?.edge ??
          (Math.abs(nextStartBeat - origMidi.startBeat) > 1e-4 ? 'left' : 'right');
        const clamped = clampClipResizeBounds(
          midiClips,
          clipId,
          edge,
          nextStartBeat,
          nextDurationBeats
        );
        const expanded = expandMidiClipWithNotes({
          clip: origMidi,
          allNotes: t.notes || [],
          edge,
          initialStartBeat: resizeContext?.initialStartBeat ?? origMidi.startBeat,
          initialDurationBeats: resizeContext?.initialDurationBeats ?? origMidi.durationBeats,
          nextStartBeat: clamped.startBeat,
          nextDurationBeats: clamped.durationBeats,
        });
        const updatedMidi = midiClips
          .map((c) => (c.id === clipId ? expanded.updatedClip : c))
          .sort((a, b) => a.startBeat - b.startBeat);
        return {
          ...t,
          midiClips: updatedMidi,
          notes: expanded.updatedNotes,
          clipStartBeat: updatedMidi[0]?.startBeat ?? clamped.startBeat,
          clipDurationBeats: updatedMidi[0]?.durationBeats ?? clamped.durationBeats,
        };
      }),
    }));
  };

  const handleCommitClipResize = (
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
  ) => {
    const srcTrack = project.tracks.find((t) => t.id === trackId);
    if (!srcTrack) return;

    if (clipKind === 'audio') {
      const clips = getTrackAudioClips(srcTrack);
      const merged = mergeExtendedAudioClips(
        clips,
        clipId,
        edge,
        desiredStartBeat,
        desiredDurationBeats,
        initialStartBeat,
        initialDurationBeats,
        nextTrimStart,
        nextTrimEnd
      );
      if (merged.mergedIds.length === 0) {
        const committedClips = merged.clips.map((c) => {
          if (c.id !== clipId) return c;
          const resolvedTrimStart = nextTrimStart ?? c.trimStart ?? 0;
          const resolvedTrimEnd = nextTrimEnd ?? c.trimEnd ?? 1;
          const fullSourcePeaks =
            c.sourcePeaks && c.sourcePeaks.length > 0
              ? c.sourcePeaks
              : (c.trimStart ?? 0) <= 1e-4 && (c.trimEnd ?? 1) >= 1 - 1e-4 && c.peaks?.length
              ? c.peaks
              : undefined;
          return {
            ...c,
            sourceDurationBeats: nextSourceDurationBeats,
            sourcePeaks: fullSourcePeaks,
            peaks: fullSourcePeaks
              ? slicePeaksRange(fullSourcePeaks, resolvedTrimStart, resolvedTrimEnd)
              : c.peaks,
          };
        });
        pushUndoSnapshot();
        setProject((p) => ({
          ...p,
          tracks: p.tracks.map((t) =>
            t.id === trackId ? { ...t, ...buildAudioClipUpdates(committedClips) } : t
          ),
        }));
        return;
      }

      let finalClips = merged.clips;
      if (!merged.sameBufferContiguous && merged.resultClip && merged.orderedInvolved.length > 0) {
        const bounced = audioEngine.mergeAudioClipBuffers(
          merged.orderedInvolved,
          merged.resultClip.startBeat,
          merged.resultClip.startBeat + merged.resultClip.durationBeats,
          project.bpm
        );
        if (bounced) {
          finalClips = finalClips.map((c) =>
            c.id === merged.resultClip!.id
              ? {
                  ...c,
                  bufferId: bounced.bufferId,
                  peaks: bounced.peaks,
                  sourcePeaks: bounced.peaks,
                  trimStart: 0,
                  trimEnd: 1,
                }
              : c
          );
        }
      }

      pushUndoSnapshot();
      setProject((p) => ({
        ...p,
        tracks: p.tracks.map((t) =>
          t.id === trackId ? { ...t, ...buildAudioClipUpdates(finalClips) } : t
        ),
      }));
      return;
    }

    const midiClips = getTrackMidiClips(srcTrack);
    const mergedMidi = mergeExtendedMidiClips(
      midiClips,
      clipId,
      edge,
      desiredStartBeat,
      desiredDurationBeats,
      initialStartBeat,
      initialDurationBeats
    );
    if (mergedMidi.mergedIds.length === 0) {
      const origMidi = midiClips.find((c) => c.id === clipId);
      if (!origMidi) return;
      const clamped = clampClipResizeBounds(
        midiClips,
        clipId,
        edge,
        desiredStartBeat,
        desiredDurationBeats
      );
      const expanded = expandMidiClipWithNotes({
        clip: origMidi,
        allNotes: srcTrack.notes || [],
        edge,
        initialStartBeat,
        initialDurationBeats,
        nextStartBeat: clamped.startBeat,
        nextDurationBeats: clamped.durationBeats,
      });
      const updatedMidi = midiClips
        .map((c) => (c.id === clipId ? expanded.updatedClip : c))
        .sort((a, b) => a.startBeat - b.startBeat);
      pushUndoSnapshot();
      setProject((p) => ({
        ...p,
        tracks: p.tracks.map((t) =>
          t.id === trackId
            ? {
                ...t,
                midiClips: updatedMidi,
                notes: expanded.updatedNotes,
                clipStartBeat: updatedMidi[0]?.startBeat ?? clamped.startBeat,
                clipDurationBeats: updatedMidi[0]?.durationBeats ?? clamped.durationBeats,
              }
            : t
        ),
      }));
      return;
    }

    pushUndoSnapshot();
    setProject((p) => ({
      ...p,
      tracks: p.tracks.map((t) =>
        t.id === trackId
          ? {
              ...t,
              midiClips: mergedMidi.clips,
              clipStartBeat: mergedMidi.clips[0]?.startBeat ?? t.clipStartBeat,
              clipDurationBeats: mergedMidi.clips[0]?.durationBeats ?? t.clipDurationBeats,
            }
          : t
      ),
    }));
  };

  const handleExtractSelection = (
    sel: TimelineSelection,
    targetTrackId: string | '__new__',
    targetStartBeat: number,
    copyOnly: boolean = false
  ): TimelineSelection | null => {
    const safeTargetBeat = Math.max(0, targetStartBeat);
    const dur = Math.max(0.0005, sel.endBeat - sel.startBeat);
    const extractedClipId = `${sel.clipKind === 'audio' ? 'aclip' : 'mclip'}_ext_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
    const newTrackId =
      targetTrackId === '__new__'
        ? `trk_${sel.clipKind}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`
        : targetTrackId;
    pushUndoSnapshot();

    setProject((p) => {
      const src = p.tracks.find((t) => t.id === sel.trackId);
      if (!src) return p;

      if (sel.clipKind === 'audio') {
        const srcClips = getTrackAudioClips(src);
        const clip = srcClips.find((c) => c.id === sel.clipId);
        if (!clip) return p;

        const sliced = sliceAudioClipRange(clip, sel.startBeat, sel.endBeat, undefined, {
          minSelectionBeats: 0.0005,
          minSliverBeats: 0.0005,
        });
        if (!sliced) return p;

        const movedExtracted: AudioClipData = {
          ...sliced.extracted,
          id: extractedClipId,
          startBeat: safeTargetBeat,
        };

        const replacementSrcClips = copyOnly
          ? srcClips
          : srcClips.flatMap((c) =>
              c.id === sel.clipId
                ? ([sliced.leftRemainder, sliced.rightRemainder].filter(Boolean) as AudioClipData[])
                : [c]
            );

        if (targetTrackId === sel.trackId) {
          if (!copyOnly && Math.abs(safeTargetBeat - sliced.extracted.startBeat) < 0.01) {
            const inPlace = srcClips
              .flatMap((c) =>
                c.id === sel.clipId
                  ? ([sliced.leftRemainder, movedExtracted, sliced.rightRemainder].filter(
                      Boolean
                    ) as AudioClipData[])
                  : [c]
              )
              .sort((a, b) => a.startBeat - b.startBeat);
            return {
              ...p,
              tracks: p.tracks.map((t) =>
                t.id === sel.trackId ? { ...t, ...buildAudioClipUpdates(inPlace) } : t
              ),
            };
          }
          const finalClips = resolveNonOverlappingAudioClips(replacementSrcClips, movedExtracted);
          return {
            ...p,
            tracks: p.tracks.map((t) =>
              t.id === sel.trackId ? { ...t, ...buildAudioClipUpdates(finalClips) } : t
            ),
          };
        }

        if (targetTrackId === '__new__') {
          const newTrk: Track = {
            ...src,
            id: newTrackId,
            name: `${p.tracks.length + 1} ${clip.name.replace(/\.[^/.]+$/, '')} (Slice)`,
            type: 'audio',
            notes: [],
            midiClips: undefined,
            ...buildAudioClipUpdates([movedExtracted]),
          };
          return {
            ...p,
            tracks: [
              ...p.tracks.map((t) =>
                t.id === sel.trackId ? { ...t, ...buildAudioClipUpdates(replacementSrcClips) } : t
              ),
              newTrk,
            ],
            selectedTrackId: newTrk.id,
          };
        }

        return {
          ...p,
          tracks: p.tracks.map((t) => {
            if (t.id === sel.trackId) {
              return { ...t, ...buildAudioClipUpdates(replacementSrcClips) };
            }
            if (t.id === targetTrackId) {
              const targetClips = resolveNonOverlappingAudioClips(
                getTrackAudioClips(t),
                movedExtracted
              );
              const isBlankEmptyMidi =
                t.type === 'midi' &&
                (!t.notes || t.notes.length === 0) &&
                (!t.instrumentType || t.instrumentType === 'empty' || t.instrumentType === 'none');
              return {
                ...t,
                ...(isBlankEmptyMidi ? { midiClips: [] } : {}),
                sampleBufferId: t.sampleBufferId || movedExtracted.bufferId,
                ...buildAudioClipUpdates(targetClips),
              };
            }
            return t;
          }),
          selectedTrackId: targetTrackId,
        };
      }

      // MIDI clip portion extraction
      const srcMidiClips = getTrackMidiClips(src);
      const clip = srcMidiClips.find((c) => c.id === sel.clipId);
      if (!clip) return p;

      const sliced = sliceMidiClipAndNotes(clip, src.notes || [], sel.startBeat, sel.endBeat, undefined, {
        minSelectionBeats: 0.0005,
        minSliverBeats: 0.0005,
      });
      if (!sliced) return p;

      const delta = safeTargetBeat - sliced.extractedClip.startBeat;
      const movedExtractedClip: MidiClipData = {
        ...sliced.extractedClip,
        id: extractedClipId,
        startBeat: safeTargetBeat,
        ...(sliced.extractedClip.memoryOriginBeat !== undefined
          ? {
              memoryOriginBeat: Number(
                (sliced.extractedClip.memoryOriginBeat + delta).toFixed(6)
              ),
            }
          : {}),
      };
      const movedExtractedNotes: MidiNote[] = sliced.extractedNotes.map((n) => ({
        ...n,
        id: `${n.id}_m`,
        startBeat: Math.max(0, n.startBeat + delta),
      }));

      const replacementSrcMidiClips = copyOnly
        ? srcMidiClips
        : srcMidiClips.flatMap((c) =>
            c.id === sel.clipId
              ? ([sliced.leftClip, sliced.rightClip].filter(Boolean) as MidiClipData[])
              : [c]
          );
      const nextSrcNotes = copyOnly ? src.notes || [] : sliced.remainingNotes;

      if (targetTrackId === sel.trackId) {
        if (!copyOnly && Math.abs(safeTargetBeat - sliced.extractedClip.startBeat) < 0.01) {
          const inPlaceClips = srcMidiClips
            .flatMap((c) =>
              c.id === sel.clipId
                ? ([sliced.leftClip, movedExtractedClip, sliced.rightClip].filter(
                    Boolean
                  ) as MidiClipData[])
                : [c]
            )
            .sort((a, b) => a.startBeat - b.startBeat);
          return {
            ...p,
            tracks: p.tracks.map((t) =>
              t.id === sel.trackId
                ? {
                    ...t,
                    midiClips: inPlaceClips,
                    notes: [...sliced.remainingNotes, ...sliced.extractedNotes],
                    clipStartBeat: inPlaceClips[0]?.startBeat ?? t.clipStartBeat,
                    clipDurationBeats: inPlaceClips[0]?.durationBeats ?? t.clipDurationBeats,
                  }
                : t
            ),
          };
        }
        const resolved = resolveNonOverlappingMidiClipsAndNotes(
          replacementSrcMidiClips,
          nextSrcNotes,
          movedExtractedClip,
          movedExtractedNotes
        );
        return {
          ...p,
          tracks: p.tracks.map((t) =>
            t.id === sel.trackId
              ? {
                  ...t,
                  midiClips: resolved.clips,
                  notes: resolved.notes,
                  clipStartBeat: resolved.clips[0]?.startBeat ?? t.clipStartBeat,
                  clipDurationBeats: resolved.clips[0]?.durationBeats ?? t.clipDurationBeats,
                }
              : t
          ),
        };
      }

      if (targetTrackId === '__new__') {
        const newTrk: Track = {
          ...src,
          id: newTrackId,
          name: `${p.tracks.length + 1} ${clip.name || src.name} (Slice)`,
          audioClip: undefined,
          audioClips: undefined,
          midiClips: [movedExtractedClip],
          notes: movedExtractedNotes,
          clipStartBeat: movedExtractedClip.startBeat,
          clipDurationBeats: movedExtractedClip.durationBeats,
        };
        return {
          ...p,
          tracks: [
            ...p.tracks.map((t) =>
              t.id === sel.trackId
                ? { ...t, midiClips: replacementSrcMidiClips, notes: nextSrcNotes }
                : t
            ),
            newTrk,
          ],
          selectedTrackId: newTrk.id,
        };
      }

      return {
        ...p,
        tracks: p.tracks.map((t) => {
          if (t.id === sel.trackId) {
            return { ...t, midiClips: replacementSrcMidiClips, notes: nextSrcNotes };
          }
          if (t.id === targetTrackId) {
            const resolved = resolveNonOverlappingMidiClipsAndNotes(
              getTrackMidiClips(t),
              t.notes || [],
              movedExtractedClip,
              movedExtractedNotes
            );
            return {
              ...t,
              midiClips: resolved.clips,
              notes: resolved.notes,
              clipStartBeat: resolved.clips[0]?.startBeat ?? t.clipStartBeat,
              clipDurationBeats: resolved.clips[0]?.durationBeats ?? t.clipDurationBeats,
            };
          }
          return t;
        }),
        selectedTrackId: targetTrackId,
      };
    });

    return {
      trackId: newTrackId,
      clipId: extractedClipId,
      clipKind: sel.clipKind,
      startBeat: safeTargetBeat,
      endBeat: Number((safeTargetBeat + dur).toFixed(4)),
    };
  };

  const resolveZeroCrossingSelectionRange = (
    clip: AudioClipData,
    startBeat: number,
    endBeat: number,
    zeroCrossingSnap?: boolean
  ): { startBeat: number; endBeat: number } => {
    if (!zeroCrossingSnap) return { startBeat, endBeat };
    const pcm = audioEngine.getWaveformChannels(clip.bufferId);
    if (!pcm || pcm.channels.length === 0 || pcm.channels[0].length < 4) {
      return { startBeat, endBeat };
    }
    const ch = pcm.channels[0];
    const sr = pcm.sampleRate || 44100;
    const bpm = projectRef.current.bpm || 128;
    const trimStart = clip.trimStart ?? 0;
    const trimEnd = clip.trimEnd ?? 1;
    const snappedStart = snapSplitBeatToZeroCrossing({
      rawSplitBeat: startBeat,
      clipStartBeat: clip.startBeat,
      clipDurationBeats: clip.durationBeats,
      clipTrimStart: trimStart,
      clipTrimEnd: trimEnd,
      bpm,
      sampleRate: sr,
      channelData: ch,
    });
    const snappedEnd = snapSplitBeatToZeroCrossing({
      rawSplitBeat: endBeat,
      clipStartBeat: clip.startBeat,
      clipDurationBeats: clip.durationBeats,
      clipTrimStart: trimStart,
      clipTrimEnd: trimEnd,
      bpm,
      sampleRate: sr,
      channelData: ch,
    });
    if (snappedEnd - snappedStart < 0.04) {
      return { startBeat, endBeat };
    }
    return { startBeat: snappedStart, endBeat: snappedEnd };
  };

  const handleSplitSelectionInPlace = (
    sel: TimelineSelection,
    options?: { zeroCrossingSnap?: boolean }
  ) => {
    pushUndoSnapshot();
    setProject((p) => {
      const src = p.tracks.find((t) => t.id === sel.trackId);
      if (!src) return p;

      if (sel.clipKind === 'audio') {
        const srcClips = getTrackAudioClips(src);
        const clip = srcClips.find((c) => c.id === sel.clipId);
        if (!clip) return p;
        const resolvedRange = resolveZeroCrossingSelectionRange(
          clip,
          sel.startBeat,
          sel.endBeat,
          options?.zeroCrossingSnap
        );
        const sliced = sliceAudioClipRange(clip, resolvedRange.startBeat, resolvedRange.endBeat, undefined, {
          minSelectionBeats: 0.0005,
          minSliverBeats: 0.0005,
        });
        if (!sliced) return p;
        const nextClips = srcClips
          .flatMap((c) =>
            c.id === sel.clipId
              ? ([sliced.leftRemainder, sliced.extracted, sliced.rightRemainder].filter(
                  Boolean
                ) as AudioClipData[])
              : [c]
          )
          .sort((a, b) => a.startBeat - b.startBeat);
        return {
          ...p,
          tracks: p.tracks.map((t) =>
            t.id === sel.trackId ? { ...t, ...buildAudioClipUpdates(nextClips) } : t
          ),
        };
      }

      const srcMidiClips = getTrackMidiClips(src);
      const clip = srcMidiClips.find((c) => c.id === sel.clipId);
      if (!clip) return p;
      const sliced = sliceMidiClipAndNotes(clip, src.notes || [], sel.startBeat, sel.endBeat, undefined, {
        minSelectionBeats: 0.0005,
        minSliverBeats: 0.0005,
      });
      if (!sliced) return p;
      const nextMidiClips = srcMidiClips
        .flatMap((c) =>
          c.id === sel.clipId
            ? ([sliced.leftClip, sliced.extractedClip, sliced.rightClip].filter(
                Boolean
              ) as MidiClipData[])
            : [c]
        )
        .sort((a, b) => a.startBeat - b.startBeat);
      return {
        ...p,
        tracks: p.tracks.map((t) =>
        t.id === sel.trackId
          ? {
              ...t,
              midiClips: nextMidiClips,
              notes: [...sliced.remainingNotes, ...sliced.extractedNotes],
              clipStartBeat: nextMidiClips[0]?.startBeat ?? t.clipStartBeat,
              clipDurationBeats: nextMidiClips[0]?.durationBeats ?? t.clipDurationBeats,
            }
          : t
        ),
      };
    });
  };

  const handleDeleteClipSelection = (
    sel: TimelineSelection,
    options?: { zeroCrossingSnap?: boolean }
  ) => {
    pushUndoSnapshot();
    setProject((p) => {
      const src = p.tracks.find((t) => t.id === sel.trackId);
      if (!src) return p;

      if (sel.clipKind === 'audio') {
        const srcClips = getTrackAudioClips(src);
        const clip = srcClips.find((c) => c.id === sel.clipId);
        if (!clip) return p;
        const resolvedRange = resolveZeroCrossingSelectionRange(
          clip,
          sel.startBeat,
          sel.endBeat,
          options?.zeroCrossingSnap
        );
        const sliced = sliceAudioClipRange(clip, resolvedRange.startBeat, resolvedRange.endBeat, undefined, {
          minSelectionBeats: 0.0005,
          minSliverBeats: 0.0005,
        });
        if (!sliced) return p;
        const nextClips = srcClips.flatMap((c) =>
          c.id === sel.clipId
            ? ([sliced.leftRemainder, sliced.rightRemainder].filter(Boolean) as AudioClipData[])
            : [c]
        );
        return {
          ...p,
          tracks: p.tracks.map((t) =>
            t.id === sel.trackId ? { ...t, ...buildAudioClipUpdates(nextClips) } : t
          ),
        };
      }

      const srcMidiClips = getTrackMidiClips(src);
      const clip = srcMidiClips.find((c) => c.id === sel.clipId);
      if (!clip) return p;
      const sliced = sliceMidiClipAndNotes(clip, src.notes || [], sel.startBeat, sel.endBeat, undefined, {
        minSelectionBeats: 0.0005,
        minSliverBeats: 0.0005,
      });
      if (!sliced) return p;
      const nextMidiClips = srcMidiClips.flatMap((c) =>
        c.id === sel.clipId
          ? ([sliced.leftClip, sliced.rightClip].filter(Boolean) as MidiClipData[])
          : [c]
      );
      return {
        ...p,
        tracks: p.tracks.map((t) =>
          t.id === sel.trackId
            ? {
                ...t,
                midiClips: nextMidiClips,
                notes: sliced.remainingNotes,
                clipStartBeat: nextMidiClips[0]?.startBeat ?? 0,
                clipDurationBeats: nextMidiClips[0]?.durationBeats ?? 0,
              }
            : t
        ),
      };
    });
  };

  const handleCopyTimelineSelection = (sel: TimelineSelection) => {
    const copied = copyFromTimelineSelection(projectRef.current.tracks, sel);
    if (copied) {
      setTimelineClipboard(copied);
    }
  };

  const handleCopyWholeClip = (target: {
    trackId: string;
    clipId: string;
    clipKind: 'audio' | 'midi';
  }) => {
    const copied = copyFromWholeClip(projectRef.current.tracks, target);
    if (copied) {
      setTimelineClipboard(copied);
    }
  };

  const handlePasteAtPlayhead = (preferredTrackId?: string, beatOverride?: number) => {
    if (!timelineClipboard) return;
    const pasteBeat = Math.max(
      0,
      beatOverride !== undefined && Number.isFinite(beatOverride)
        ? beatOverride
        : audioEngine.getPlayheadBeat()
    );
    const result = pasteClipboardOntoTracks(
      projectRef.current.tracks,
      timelineClipboard,
      preferredTrackId || projectRef.current.selectedTrackId,
      pasteBeat
    );
    if (!result) return;

    pushUndoSnapshot();
    setProject((p) => ({
      ...p,
      tracks: result.tracks,
      selectedTrackId: result.pastedTrackId,
    }));
    audioEngine.setPlayheadBeat(result.nextPlayheadBeat);
  };

  const handleSplitClipAtBeat = (
    trackId: string,
    clipId: string,
    clipKind: 'audio' | 'midi',
    splitBeat: number
  ) => {
    const src = projectRef.current.tracks.find((t) => t.id === trackId);
    if (!src) return;
    if (clipKind === 'audio') {
      const srcClips = getTrackAudioClips(src);
      const clip = srcClips.find((c) => c.id === clipId);
      if (!clip) return;
      const clipEnd = clip.startBeat + Math.max(0.001, clip.durationBeats);
      if (splitBeat <= clip.startBeat + 0.0005 || splitBeat >= clipEnd - 0.0005) return;
      const sliced = sliceAudioClipRange(clip, splitBeat, clipEnd, undefined, {
        minSelectionBeats: 0.0005,
        minSliverBeats: 0.0005,
      });
      if (!sliced) return;
      const nextClips = srcClips
        .flatMap((c) =>
          c.id === clipId
            ? ([sliced.leftRemainder, sliced.extracted, sliced.rightRemainder].filter(
                Boolean
              ) as AudioClipData[])
            : [c]
        )
        .sort((a, b) => a.startBeat - b.startBeat);
      pushUndoSnapshot('Split Audio Clip');
      setProject((p) => ({
        ...p,
        tracks: p.tracks.map((t) =>
          t.id === trackId ? { ...t, ...buildAudioClipUpdates(nextClips) } : t
        ),
      }));
      return;
    }

    const srcMidiClips = getTrackMidiClips(src);
    const clip = srcMidiClips.find((c) => c.id === clipId);
    if (!clip) return;
    const clipEnd = clip.startBeat + Math.max(0.001, clip.durationBeats);
    if (splitBeat <= clip.startBeat + 0.0005 || splitBeat >= clipEnd - 0.0005) return;
    const sliced = sliceMidiClipAndNotes(clip, src.notes || [], splitBeat, clipEnd, undefined, {
      minSelectionBeats: 0.0005,
      minSliverBeats: 0.0005,
    });
    if (!sliced) return;
    const nextMidiClips = srcMidiClips
      .flatMap((c) =>
        c.id === clipId
          ? ([sliced.leftClip, sliced.extractedClip, sliced.rightClip].filter(
              Boolean
            ) as MidiClipData[])
          : [c]
      )
      .sort((a, b) => a.startBeat - b.startBeat);
    pushUndoSnapshot('Split MIDI Clip');
    setProject((p) => ({
      ...p,
      tracks: p.tracks.map((t) =>
        t.id === trackId
          ? {
              ...t,
              midiClips: nextMidiClips,
              notes: [...sliced.remainingNotes, ...sliced.extractedNotes],
              clipStartBeat: nextMidiClips[0]?.startBeat ?? t.clipStartBeat,
              clipDurationBeats: nextMidiClips[0]?.durationBeats ?? t.clipDurationBeats,
            }
          : t
      ),
    }));
  };

  const handleDeleteClips = (targets: SelectedClipRef[]) => {
    if (!targets || targets.length === 0) return;
    pushUndoSnapshot();
    setProject((p) => ({
      ...p,
      tracks: deleteClipsInTracks(p.tracks, targets),
    }));
  };

  const handleDuplicateClips = (targets: SelectedClipRef[]): SelectedClipRef[] => {
    const res = duplicateClipsInTracks(projectRef.current.tracks, targets);
    if (res.duplicated.length === 0) return [];
    pushUndoSnapshot();
    setProject((p) => ({
      ...p,
      tracks: res.tracks,
    }));
    return res.duplicated;
  };

  const handleMoveSelectedClips = (
    targets: SelectedClipRef[],
    deltaBeats: number,
    deltaTrackIdx: number,
    visibleTrackIds?: string[]
  ): SelectedClipRef[] => {
    const res = moveSelectedClipsByDelta(
      projectRef.current.tracks,
      targets,
      deltaBeats,
      deltaTrackIdx,
      visibleTrackIds ? { visibleTrackIds } : undefined
    );
    const trackChanged = res.moved.some((m, idx) => m.trackId !== targets[idx]?.trackId);
    if (Math.abs(res.appliedDeltaBeats) < 1e-6 && !trackChanged) {
      return targets;
    }
    pushUndoSnapshot();
    setProject((p) => ({
      ...p,
      tracks: res.tracks,
      selectedTrackId: res.moved[0]?.trackId || p.selectedTrackId,
    }));
    return res.moved;
  };

  const handleMoveGridSlices = (params: {
    gridSelection: UnifiedGridSelection;
    slices: GridClipSliceRef[];
    deltaBeats: number;
    deltaTrackIdx: number;
    visibleTrackIds?: string[];
    targetTrackIdOverride?: string | '__new__';
    copyOnly?: boolean;
  }): { nextGridSelection: UnifiedGridSelection; movedClipRefs: SelectedClipRef[] } | null => {
    const res = moveGridSlicesByDelta({
      tracks: projectRef.current.tracks,
      gridSelection: params.gridSelection,
      slices: params.slices,
      deltaBeats: params.deltaBeats,
      deltaTrackIdx: params.deltaTrackIdx,
      visibleTrackIds: params.visibleTrackIds,
      targetTrackIdOverride: params.targetTrackIdOverride,
      copyOnly: params.copyOnly,
    });
    if (res.movedSlices.length > 0) {
      pushUndoSnapshot();
      setProject((p) => ({
        ...p,
        tracks: res.tracks,
        selectedTrackId: res.nextGridSelection.primaryTrackId || p.selectedTrackId,
      }));
    }
    return {
      nextGridSelection: res.nextGridSelection,
      movedClipRefs: res.movedClipRefs,
    };
  };

  const handleCreateEmptyMidiClip = (
    trackId: string,
    startBeat: number,
    durationBeats: number
  ) => {
    const target = projectRef.current.tracks.find((t) => t.id === trackId);
    if (!target) return null;
    const { track: nextTrack, clip } = createEmptyMidiClipOnTrack(
      target,
      startBeat,
      durationBeats
    );
    pushUndoSnapshot();
    setProject((p) => ({
      ...p,
      selectedTrackId: trackId,
      tracks: p.tracks.map((t) => (t.id === trackId ? nextTrack : t)),
    }));
    return {
      trackId,
      clipId: clip.id,
      startBeat: clip.startBeat,
      durationBeats: clip.durationBeats,
      name: clip.name || `${target.name} Clip`,
    };
  };

  const handleRenderClipInPlace = async (target: RenderClipInPlaceTarget) => {
    const curProject = projectRef.current;
    const srcTrack = curProject.tracks.find((t) => t.id === target.trackId);
    if (!srcTrack) return;

    const currentBpm = curProject.bpm || 120;

    if (target.clipKind === 'audio') {
      const srcClips = getTrackAudioClips(srcTrack);
      const origClip = srcClips.find((c) => c.id === target.clipId);
      if (!origClip) return;

      const origStart = origClip.startBeat || 0;
      const origDur = Math.max(0.0005, origClip.durationBeats || 4);
      const origEnd = origStart + origDur;
      const startBeat = Math.max(origStart, Math.min(target.startBeat, target.endBeat));
      const endBeat = Math.min(origEnd, Math.max(target.startBeat, target.endBeat));
      const dur = Math.max(0.0005, endBeat - startBeat);

      const baseTrimStart = origClip.trimStart ?? 0;
      const baseTrimEnd = origClip.trimEnd ?? 1;
      const trimSpan = Math.max(0.0001, baseTrimEnd - baseTrimStart);
      const fracA = (startBeat - origStart) / origDur;
      const fracB = (endBeat - origStart) / origDur;
      const bounceClip: AudioClipData = {
        ...origClip,
        startBeat,
        durationBeats: dur,
        trimStart: baseTrimStart + fracA * trimSpan,
        trimEnd: baseTrimStart + fracB * trimSpan,
      };

      const rendered = await audioEngine.renderClipInPlaceToBuffer(
        srcTrack,
        {
          clipKind: 'audio',
          startBeat,
          durationBeats: dur,
          audioClip: bounceClip,
        },
        currentBpm
      );
      if (!rendered) return;

      const cleanBase = (origClip.name || srcTrack.name).replace(/\s*\(Audio\)$/i, '');
      const renderedAudioClip: AudioClipData = {
        id: `clip_rendered_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: `${cleanBase} (Audio)`,
        bufferId: rendered.bufferId,
        startBeat,
        durationBeats: dur,
        peaks: rendered.peaks,
        sourcePeaks: rendered.peaks,
        trimStart: 0,
        trimEnd: 1,
        volume: 1,
        pitchSemitones: 0,
      };

      pushUndoSnapshot();
      setProject((p) => ({
        ...p,
        tracks: p.tracks.map((t) => {
          if (t.id !== target.trackId) return t;
          const existing = getTrackAudioClips(t);
          const targetOrig = existing.find((c) => c.id === target.clipId);
          if (!targetOrig) return t;
          const sliced = sliceAudioClipRange(targetOrig, startBeat, endBeat, undefined, {
            minSelectionBeats: 0.0005,
            minSliverBeats: 0.0005,
          });
          const nextClips = (
            sliced
              ? existing.flatMap((c) =>
                  c.id === target.clipId
                    ? ([sliced.leftRemainder, renderedAudioClip, sliced.rightRemainder].filter(
                        Boolean
                      ) as AudioClipData[])
                    : [c]
                )
              : existing.map((c) => (c.id === target.clipId ? renderedAudioClip : c))
          ).sort((a, b) => a.startBeat - b.startBeat);

          return {
            ...t,
            sampleBufferId: t.sampleBufferId || rendered.bufferId,
            samplePeaks: t.samplePeaks || rendered.peaks,
            sampleDurationSeconds: t.sampleDurationSeconds || rendered.durationSeconds,
            ...buildAudioClipUpdates(nextClips),
          };
        }),
      }));
      return;
    }

    // MIDI / Synth / Simpler / Drum Rack clip -> Render offline in place as stereo AudioClipData
    const srcMidiClips = getTrackMidiClips(srcTrack);
    const origMidiClip = srcMidiClips.find((c) => c.id === target.clipId);
    if (!origMidiClip) return;

    const origStart = origMidiClip.startBeat;
    const origDur = Math.max(0.0005, origMidiClip.durationBeats ?? 16);
    const origEnd = origStart + origDur;
    const startBeat = Math.max(origStart, Math.min(target.startBeat, target.endBeat));
    const endBeat = Math.min(origEnd, Math.max(target.startBeat, target.endBeat));
    const dur = Math.max(0.0005, endBeat - startBeat);

    const hasNotesInRange = (srcTrack.notes || []).some(
      (n) => n.startBeat + n.durationBeats > startBeat + 1e-4 && n.startBeat < endBeat - 1e-4
    );
    if (!hasNotesInRange) return;

    const rendered = await audioEngine.renderClipInPlaceToBuffer(
      srcTrack,
      {
        clipKind: 'midi',
        startBeat,
        durationBeats: dur,
      },
      currentBpm
    );
    if (!rendered) return;

    const cleanBase = (origMidiClip.name || srcTrack.name).replace(/\s*\(Audio\)$/i, '');
    const renderedAudioClip: AudioClipData = {
      id: `clip_rendered_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: `${cleanBase} (Audio)`,
      bufferId: rendered.bufferId,
      startBeat,
      durationBeats: dur,
      peaks: rendered.peaks,
      sourcePeaks: rendered.peaks,
      trimStart: 0,
      trimEnd: 1,
      volume: 1,
      pitchSemitones: 0,
    };

    pushUndoSnapshot();
    setProject((p) => ({
      ...p,
      tracks: p.tracks.map((t) => {
        if (t.id !== target.trackId) return t;
        const curMidiClips = getTrackMidiClips(t);
        const curClip = curMidiClips.find((c) => c.id === target.clipId);
        let nextMidiClips = curMidiClips.filter((c) => c.id !== target.clipId);
        let nextNotes = t.notes || [];

        if (curClip) {
          const sliced = sliceMidiClipAndNotes(curClip, t.notes || [], startBeat, endBeat, undefined, {
            minSelectionBeats: 0.0005,
            minSliverBeats: 0.0005,
          });
          if (sliced) {
            nextMidiClips = curMidiClips
              .flatMap((c) =>
                c.id === target.clipId
                  ? ([sliced.leftClip, sliced.rightClip].filter(Boolean) as MidiClipData[])
                  : [c]
              )
              .sort((a, b) => a.startBeat - b.startBeat);
            nextNotes = sliced.remainingNotes;
          }
        }

        const nextAudioClips = resolveNonOverlappingAudioClips(
          getTrackAudioClips(t),
          renderedAudioClip
        );
        const noRemainingMidi = nextMidiClips.length === 0 && nextNotes.length === 0;

        return {
          ...t,
          midiClips: nextMidiClips,
          notes: nextNotes,
          clipStartBeat: nextMidiClips[0]?.startBeat ?? 0,
          clipDurationBeats: nextMidiClips[0]?.durationBeats ?? 0,
          sampleBufferId: t.sampleBufferId || (noRemainingMidi ? rendered.bufferId : undefined),
          samplePeaks: t.samplePeaks || (noRemainingMidi ? rendered.peaks : undefined),
          sampleDurationSeconds: t.sampleDurationSeconds || (noRemainingMidi ? rendered.durationSeconds : undefined),
          ...buildAudioClipUpdates(nextAudioClips),
        };
      }),
    }));
  };

  const handleDropAssetOnTrack = async (
    targetTrackId: string | '__new__',
    dropBeat: number,
    payload: DroppedAssetPayload,
    targetClip?: { clipId: string; clipKind: 'audio' | 'midi' }
  ) => {
    await audioEngine.initContext();
    const ctx = audioEngine.getContext();
    const currentBpm = projectRef.current.bpm || 120;

    const extractTrackAudioSource = (srcTrack?: Track): AudioBufferSliceSource | null => {
      if (!srcTrack) return null;
      const srcAudioClips = getTrackAudioClips(srcTrack);
      const directAudioClip = findTargetAudioClipOnTrack(srcAudioClips, dropBeat, targetClip);
      const bufId =
        directAudioClip?.bufferId ||
        (srcTrack.sampleBufferId && srcTrack.sampleBufferId !== 'default_sampler'
          ? srcTrack.sampleBufferId
          : '');
      if (!bufId) return null;
      const buf = audioEngine.getAudioBuffer(bufId);
      const peaks = directAudioClip?.peaks || srcTrack.samplePeaks || (buf ? audioEngine.extractPeaks(buf, 128) : []);
      const durSec =
        buf?.duration ??
        (directAudioClip
          ? (directAudioClip.durationBeats * 60) / Math.max(20, currentBpm)
          : srcTrack.sampleDurationSeconds || 2);
      return {
        bufferId: bufId,
        fileName: directAudioClip?.name || srcTrack.sampleFileName || srcTrack.name,
        peaks,
        pcm: buf ? buf.getChannelData(0) : undefined,
        sampleRate: buf?.sampleRate || 44100,
        durationSeconds: durSec,
        detectedBpm: directAudioClip?.detectedBpm ?? srcTrack.sampleDetectedBpm,
      };
    };

    // 1. Dropped Instrument Preset onto ANY lane or clip (or new track)
    if (payload.kind === 'instrument' && payload.instrumentPreset) {
      const inst = payload.instrumentPreset;
      if (inst.isSequencerTrack) {
        if (targetTrackId === '__new__' || targetTrackId === 'master') {
          handleAddSequencerTrack();
        } else {
          const srcTrack = projectRef.current.tracks.find((t) => t.id === targetTrackId);
          pushUndoSnapshot();
          if (srcTrack) {
            const audioSource = extractTrackAudioSource(srcTrack);
            const patch = buildSequencerAdaptationPatch({
              track: srcTrack,
              audioSource,
              projectBpm: currentBpm,
            });
            handleUpdateTrack(targetTrackId, patch);
          } else {
            handleUpdateTrack(targetTrackId, {
              isSequencerTrack: true,
              sequencer: createDefaultUltimateSequencer(),
            });
          }
          setProject((p) => ({ ...p, selectedTrackId: targetTrackId }));
          setPreferredDeckTab('sequencer');
          setIsDeckMinimized(false);
          setOpenPianoRollSignal((prev) => ({ trackId: targetTrackId, openTab: 'sequencer', seq: prev.seq + 1 }));
        }
        return;
      }
      if (targetTrackId === '__new__') {
        handleAddInstrumentTrack(inst);
        return;
      }

      const nextInstType = inst.instrumentType || 'synth';
      const droppedAny = inst as typeof inst & {
        keyInstrumentId?: KeyInstrumentId;
        instrumentSettings?: KeyInstrumentSettings;
      };

      // Dropping Drum Rack onto Audio or MIDI clip/track:
      // - Audio clip/track -> chop/slice audio directly into Drum Rack pads & open Slicer
      // - MIDI clip/track -> render MIDI to PCM buffer first, then slice into Drum Rack pads & open Slicer
      if (nextInstType === 'drums') {
        const srcTrack = projectRef.current.tracks.find((t) => t.id === targetTrackId);
        let audioSource = extractTrackAudioSource(srcTrack);

        if (!audioSource && srcTrack && ((srcTrack.notes && srcTrack.notes.length > 0) || (srcTrack.midiClips && srcTrack.midiClips.length > 0))) {
          const rendered = await audioEngine.renderTrackToSimplerBuffer(srcTrack, currentBpm, targetClip);
          if (rendered) {
            const buf = audioEngine.getAudioBuffer(rendered.bufferId);
            const clipName =
              targetClip?.clipKind === 'midi'
                ? getTrackMidiClips(srcTrack).find((c) => c.id === targetClip.clipId)?.name
                : undefined;
            audioSource = {
              bufferId: rendered.bufferId,
              fileName: `${clipName || srcTrack.name}.wav`,
              peaks: rendered.peaks,
              pcm: buf ? buf.getChannelData(0) : undefined,
              sampleRate: buf?.sampleRate || 44100,
              durationSeconds: rendered.durationSeconds,
              detectedBpm: currentBpm,
            };
          }
        }

        pushUndoSnapshot();
        if (srcTrack && audioSource) {
          const { patch } = buildSlicedDrumTrackPatch({
            track: srcTrack,
            source: audioSource,
            projectBpm: currentBpm,
            dropStartBeat: Math.max(0, Math.floor(dropBeat)),
          });
          setProject((p) => ({
            ...p,
            selectedTrackId: targetTrackId,
            tracks: p.tracks.map((t) => (t.id === targetTrackId ? { ...t, ...patch } : t)),
          }));
        } else {
          setProject((p) => ({
            ...p,
            selectedTrackId: targetTrackId,
            tracks: p.tracks.map((t) =>
              t.id === targetTrackId
                ? {
                    ...t,
                    type: 'midi',
                    instrumentType: 'drums',
                    isSequencerTrack: false,
                    keyInstrumentId: undefined,
                    instrumentSettings: undefined,
                    drumPads:
                      t.drumPads && t.drumPads.length > 0
                        ? t.drumPads
                        : createDefaultDrumPads('808'),
                  }
                : t
            ),
          }));
        }
        deckAutoHideGraceUntilRef.current = Date.now() + 5000;
        if (spectrumPlacement === 'dock') setIsSpectrumDeckOpen(false);
        setPreferredDeckTab('drumrack');
        setIsDeckMinimized(false);
        setOpenPianoRollSignal((prev) => ({
          trackId: targetTrackId,
          openTab: 'drumrack',
          seq: prev.seq + 1,
        }));
        return;
      }

      // Dropping Simpler onto an already-loaded audio file/clip converts it directly to Simpler ready to sample;
      // dropping onto a synthesized MIDI track/clip bounces its audio directly into Simpler.
      if (nextInstType === 'sampler' && !droppedAny.keyInstrumentId) {
        const srcTrack = projectRef.current.tracks.find((t) => t.id === targetTrackId);
        const srcAudioClips = srcTrack ? getTrackAudioClips(srcTrack) : [];
        const directAudioClip = findTargetAudioClipOnTrack(srcAudioClips, dropBeat, targetClip);

        const hasDirectLoadedAudio =
          Boolean(directAudioClip?.bufferId) ||
          (srcTrack?.type === 'audio' &&
            Boolean(srcTrack.sampleBufferId && srcTrack.sampleBufferId !== 'default_sampler')) ||
          (srcTrack?.instrumentType === 'sampler' &&
            Boolean(srcTrack.sampleBufferId && srcTrack.sampleBufferId !== 'default_sampler') &&
            (srcTrack.notes?.length || 0) === 0);

        let directSample: {
          bufferId: string;
          fileName: string;
          peaks: number[];
          durationSeconds: number;
          trimStart: number;
          trimEnd: number;
        } | null = null;

        if (hasDirectLoadedAudio && srcTrack) {
          const bufId = directAudioClip?.bufferId || srcTrack.sampleBufferId || '';
          const decodedBuf = bufId ? audioEngine.getAudioBuffer(bufId) : undefined;
          const trimStartVal = directAudioClip?.trimStart ?? srcTrack.sampleTrimStart ?? 0;
          const trimEndVal = directAudioClip?.trimEnd ?? srcTrack.sampleTrimEnd ?? 1;
          const approxSec = directAudioClip
            ? (directAudioClip.durationBeats * 60) / Math.max(20, currentBpm) /
              Math.max(0.05, trimEndVal - trimStartVal)
            : srcTrack.sampleDurationSeconds || 1.6;
          directSample = {
            bufferId: bufId || 'default_sampler',
            fileName: directAudioClip?.name || srcTrack.sampleFileName || srcTrack.name,
            peaks: directAudioClip?.peaks || srcTrack.samplePeaks || [],
            durationSeconds: decodedBuf?.duration ?? srcTrack.sampleDurationSeconds ?? approxSec,
            trimStart: trimStartVal,
            trimEnd: trimEndVal,
          };
        }

        let renderedSimpler: {
          bufferId: string;
          peaks: number[];
          durationSeconds: number;
        } | null = null;
        let renderedSampleName: string | undefined;

        if (!directSample && srcTrack) {
          renderedSimpler = await audioEngine.renderTrackToSimplerBuffer(
            srcTrack,
            currentBpm,
            targetClip
          );
          if (renderedSimpler) {
            if (targetClip?.clipKind === 'midi') {
              const mc = getTrackMidiClips(srcTrack).find((c) => c.id === targetClip.clipId);
              renderedSampleName = `${mc?.name || srcTrack.name}.wav`;
            } else {
              renderedSampleName = `${srcTrack.name} (Rendered).wav`;
            }
          }
        }

        pushUndoSnapshot();
        setProject((p) => ({
          ...p,
          selectedTrackId: targetTrackId,
          tracks: p.tracks.map((t) => {
            if (t.id !== targetTrackId) return t;
            const fallbackBuffer =
              t.sampleBufferId || t.audioClip?.bufferId || t.audioClips?.[0]?.bufferId || 'default_sampler';
            const fallbackPeaks =
              t.samplePeaks || t.audioClip?.peaks || t.audioClips?.[0]?.peaks;

            return {
              ...t,
              type: 'midi',
              instrumentType: 'sampler',
              isSequencerTrack: false,
              keyInstrumentId: undefined,
              instrumentSettings: undefined,
              soundfontInstrumentId: inst.soundfontInstrumentId ?? t.soundfontInstrumentId,
              waveform: inst.waveform || t.waveform,
              attack: inst.attack ?? t.attack,
              release: inst.release ?? t.release,
              fx: {
                ...t.fx,
                filterCutoff: inst.filterCutoff ?? t.fx.filterCutoff,
              },
              ...(directSample ? buildAudioClipUpdates([]) : {}),
              sampleBufferId: directSample
                ? directSample.bufferId
                : renderedSimpler
                ? renderedSimpler.bufferId
                : fallbackBuffer,
              sampleFileName: directSample
                ? directSample.fileName
                : renderedSimpler
                ? renderedSampleName || `${t.name} (Rendered).wav`
                : t.sampleFileName || 'Drop Audio or Load Sample',
              samplePeaks: directSample
                ? directSample.peaks
                : renderedSimpler
                ? renderedSimpler.peaks
                : fallbackPeaks,
              sampleDurationSeconds: directSample
                ? Math.round(directSample.durationSeconds * 1000) / 1000
                : renderedSimpler
                ? Math.round(renderedSimpler.durationSeconds * 1000) / 1000
                : t.sampleDurationSeconds || 1.6,
              sampleTrimStart: directSample
                ? directSample.trimStart
                : renderedSimpler
                ? 0
                : t.sampleTrimStart ?? 0,
              sampleTrimEnd: directSample
                ? directSample.trimEnd
                : renderedSimpler
                ? 1
                : t.sampleTrimEnd ?? 1,
              sampleReverse: directSample || renderedSimpler ? false : t.sampleReverse,
              samplePitchSemitones: directSample || renderedSimpler ? 0 : t.samplePitchSemitones ?? 0,
            };
          }),
        }));
        setPreferredDeckTab('simpler');
        setIsDeckMinimized(false);
        setOpenPianoRollSignal((prev) => ({
          trackId: targetTrackId,
          openTab: 'simpler',
          seq: prev.seq + 1,
        }));
        return;
      }

      pushUndoSnapshot();
      const targetTab: BottomDeckTabId = droppedAny.keyInstrumentId
        ? 'instrument'
        : nextInstType === 'piano' || nextInstType === 'rhodes'
        ? 'letsplay'
        : 'piano';
      setProject((p) => ({
        ...p,
        selectedTrackId: targetTrackId,
        tracks: p.tracks.map((t) => {
          if (t.id !== targetTrackId) return t;
          const droppedPreset = inst as typeof inst & {
            keyInstrumentId?: KeyInstrumentId;
            instrumentSettings?: KeyInstrumentSettings;
            gmBank?: number;
            gmProgram?: number;
          };
          const patch = buildMelodicInstrumentAdaptationPatch({
            track: t,
            preset: {
              name: droppedPreset.name,
              instrumentType: nextInstType,
              keyInstrumentId: droppedPreset.keyInstrumentId,
              instrumentSettings: droppedPreset.instrumentSettings,
              soundfontInstrumentId: inst.soundfontInstrumentId,
              gmBank: droppedPreset.gmBank,
              gmProgram: droppedPreset.gmProgram,
              waveform: inst.waveform,
              attack: inst.attack,
              release: inst.release,
              filterCutoff: inst.filterCutoff,
            },
            dropBeat,
          });
          return {
            ...t,
            ...patch,
            activeVstInstrument: undefined,
          };
        }),
      }));
      setPreferredDeckTab(targetTab);
      setIsDeckMinimized(false);
      setOpenPianoRollSignal((prev) => ({
        trackId: targetTrackId,
        openTab: targetTab,
        seq: prev.seq + 1,
      }));
      return;
    }

    // 2. Dropped Master Dynamics / Modulator / Master FX card / VST effect (Clip, Track, or Master)
    if (payload.kind === 'masterDynamics') {
      setIsMasterLimiterOpen(true);
      return;
    }

    if (payload.kind === 'modulator' && payload.modulatorType) {
      const normKind: 'lfo' | 'env_follower' =
        payload.modulatorType === 'lfo' ? 'lfo' : 'env_follower';
      handleAddModulatorToTrack(
        normKind,
        targetTrackId === '__new__' || targetTrackId === 'master' ? undefined : targetTrackId
      );
      return;
    }

    if (payload.kind === 'masterFx' && payload.masterFxId) {
      const isEqualizerDrop = payload.masterFxId === 'parametric_eq';
      const isCompDrop = payload.masterFxId === 'dynamic_compressor';
      if (targetClip && targetTrackId !== '__new__' && targetTrackId !== 'master') {
        pushUndoSnapshot();
        const card = createMasterFxCard(payload.masterFxId);
        setProject((p) => ({
          ...p,
          selectedTrackId: targetTrackId,
          tracks: p.tracks.map((t) =>
            t.id === targetTrackId
              ? applyFxCardToClipInTrack(t, targetClip.clipId, targetClip.clipKind, card)
              : t
          ),
        }));
        if (isEqualizerDrop && payload.openEqEditor) {
          setAbleEqTarget(targetTrackId);
          setFloatingDeckTabs((prev) => [...prev.filter((id) => id !== 'equalizer'), 'equalizer']);
        } else if (isCompDrop && payload.openCompEditor) {
          setOpenPianoRollSignal((prev) => ({
            trackId: targetTrackId,
            openTab: 'fx',
            fxInstanceId: card.instanceId,
            seq: prev.seq + 1,
          }));
        }
        return;
      }
      if (targetTrackId === 'master') {
        if (isEqualizerDrop && payload.openEqEditor) {
          handleOpenAbleEqPro('master');
          return;
        }
        if (isCompDrop && payload.openCompEditor) {
          handleOpenAbleCompPro('master');
          return;
        }
        pushUndoSnapshot();
        const card = createMasterFxCard(payload.masterFxId);
        setProject((p) => ({
          ...p,
          masterFxChain: [...(p.masterFxChain || []), card],
        }));
        return;
      }
      const resolvedTrackId =
        targetTrackId === '__new__'
          ? activeTrack?.id || projectRef.current.tracks[0]?.id
          : targetTrackId;
      if (resolvedTrackId) {
        if (isEqualizerDrop && payload.openEqEditor) {
          handleOpenAbleEqPro(resolvedTrackId);
          return;
        }
        if (isCompDrop && payload.openCompEditor) {
          handleOpenAbleCompPro(resolvedTrackId);
          return;
        }
        handleAddMasterFxEffect(payload.masterFxId, resolvedTrackId, { openDeck: false });
      }
      return;
    }

    if (payload.kind === 'vst' && payload.vstPluginId) {
      if (targetClip && targetTrackId !== '__new__' && targetTrackId !== 'master') {
        pushUndoSnapshot();
        const card = createMasterFxCard(resolveVstOrStockToMasterFxId(payload.vstPluginId));
        setProject((p) => ({
          ...p,
          selectedTrackId: targetTrackId,
          tracks: p.tracks.map((t) =>
            t.id === targetTrackId
              ? applyFxCardToClipInTrack(t, targetClip.clipId, targetClip.clipKind, card)
              : t
          ),
        }));
        return;
      }
      if (targetTrackId === 'master') {
        pushUndoSnapshot();
        const card = createMasterFxCard(resolveVstOrStockToMasterFxId(payload.vstPluginId));
        setProject((p) => ({
          ...p,
          masterFxChain: [...(p.masterFxChain || []), card],
        }));
        return;
      }
      if (targetTrackId === '__new__') {
        const def = getVstDefinition(payload.vstPluginId);
        if (def) {
          if (def.type === 'instrument') {
            handleAddVstInstrumentTrack(def);
          } else {
            handleAddVstEffectToTrack('new_track', def);
          }
        }
        return;
      }
      handleDropVstEffect(targetTrackId, payload.vstPluginId);
      return;
    }

    // 3. Dropped Audio File / Factory Sample / Permanent User Sample -> build AudioClipData
    let newClip: AudioClipData | null = null;
    let durationSec = 2;

    if (payload.kind === 'file' && payload.file) {
      try {
        const res = await audioEngine.decodeAudioFile(payload.file);
        durationSec = res.buffer.duration;
        const durBeats = computeSampleDurationBeats(durationSec, currentBpm);
        newClip = {
          id: `clip_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          name: payload.file.name,
          bufferId: res.bufferId,
          startBeat: Math.max(0, dropBeat),
          durationBeats: durBeats,
          peaks: res.peaks,
          sourcePeaks: res.peaks,
          trimStart: 0,
          trimEnd: 1,
        };
      } catch {
        setAppErrorNotice(`Could not decode dropped audio file "${payload.file.name}".`);
        return;
      }
    } else if (payload.kind === 'sample' && payload.sampleItem && ctx) {
      const smp = payload.sampleItem;
      const buf = generateSampleAudioBuffer(ctx, smp);
      const bufId = `buf_${Date.now()}_${smp.id || 'smp'}`;
      audioEngine.storeAudioBuffer(bufId, buf);
      const realPeaks = audioEngine.extractPeaks(buf, 512);
      durationSec = smp.durationSeconds || buf.duration;
      const durBeats = computeSampleDurationBeats(durationSec, currentBpm);
      newClip = {
        id: `clip_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        name: smp.name,
        bufferId: bufId,
        startBeat: Math.max(0, dropBeat),
        durationBeats: durBeats,
        peaks: realPeaks,
        sourcePeaks: realPeaks,
        trimStart: 0,
        trimEnd: 1,
      };
    } else if (payload.kind === 'userSample' && payload.userSample) {
      const smp = payload.userSample;
      const bufId = smp.bufferId || `buf_user_${smp.id || Date.now()}`;
      const buf = await ensureUserCustomSampleBuffer(smp);
      durationSec = buf?.duration || smp.durationSeconds || 2;
      const durBeats = computeSampleDurationBeats(durationSec, currentBpm);
      const peaks =
        smp.peaks && smp.peaks.length > 0
          ? smp.peaks
          : buf
          ? audioEngine.extractPeaks(buf, Math.min(8192, Math.max(512, Math.ceil(durationSec * 24))))
          : [];
      newClip = {
        id: `clip_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        name: smp.name,
        bufferId: bufId,
        startBeat: Math.max(0, dropBeat),
        durationBeats: durBeats,
        peaks,
        sourcePeaks: peaks,
        trimStart: 0,
        trimEnd: 1,
      };
    }

    if (!newClip) return;
    newClip = annotateClipWithDetectedBpm(newClip);

    const warpMode = audioSettings.warping?.autoWarpMode ?? 'smart';
    const defaultAlgo = audioSettings.warping?.defaultWarpAlgorithm ?? 'transient';
    const warpDecision = evaluateAutoWarpDecision({
      autoWarpMode: warpMode,
      durationSeconds: durationSec,
      detectedBpm: newClip.detectedBpm || currentBpm,
      confidence: newClip.bpmConfidence ?? 0.85,
    });

    if (warpDecision.shouldWarpImmediately) {
      const sourceBpm = newClip.sourceBpm ?? newClip.detectedBpm ?? currentBpm;
      newClip = {
        ...newClip,
        sourceBpm,
        warpToProjectBpm: true,
        warpAlgorithm: defaultAlgo,
        durationBeats: computeWarpedClipDurationBeats({
          rawDurationSeconds: durationSec,
          trimStart: newClip.trimStart,
          trimEnd: newClip.trimEnd,
          sourceBpm,
          projectBpm: currentBpm,
          warpToProjectBpm: true,
        }),
      };
    }

    pushUndoSnapshot();

    if (targetTrackId === '__new__') {
      const createdTrackId = `trk_audio_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
      setProject((p) => {
        const newTrack: Track = {
          id: createdTrackId,
          name: `${p.tracks.length + 1} ${newClip!.name.replace(/\.[^/.]+$/, '')}`,
          type: 'audio',
          color: getRandomDarkTrackColor(p.tracks[p.tracks.length - 1]?.color),
          volume: 0.9,
          pan: 0,
          mute: false,
          solo: false,
          instrumentType: 'sampler',
          waveform: 'sine',
          attack: 0.01,
          release: 0.15,
          sampleBufferId: newClip!.bufferId,
          sampleFileName: newClip!.name,
          samplePeaks: newClip!.peaks,
          sampleDurationSeconds: durationSec,
          fx: { reverbMix: 0.1, filterCutoff: 16000, pitchSemitones: 0 },
          notes: [],
          ...buildAudioClipUpdates([newClip!]),
        };
        return {
          ...p,
          tracks: [...p.tracks, newTrack],
          selectedTrackId: newTrack.id,
        };
      });
      if (warpDecision.shouldPromptToast) {
        setSmartWarpPrompt({
          trackId: createdTrackId,
          clipId: newClip.id,
          clipName: newClip.name,
          detectedBpm: newClip.detectedBpm || currentBpm,
        });
      }
      return;
    }

    // Drop onto ANY existing track lane (resolves overlaps cleanly while preserving other slices & notes!)
    setProject((p) => ({
      ...p,
      selectedTrackId: targetTrackId,
      tracks: p.tracks.map((t) => {
        if (t.id !== targetTrackId) return t;
        const isSimpler = t.type === 'midi' && t.instrumentType === 'sampler';
        const nextClips = resolveNonOverlappingAudioClips(getTrackAudioClips(t), newClip!);
        return {
          ...t,
          sampleBufferId: isSimpler ? newClip!.bufferId : t.sampleBufferId || newClip!.bufferId,
          sampleFileName: isSimpler ? newClip!.name : t.sampleFileName || newClip!.name,
          samplePeaks: isSimpler ? newClip!.peaks : t.samplePeaks || newClip!.peaks,
          sampleDurationSeconds: isSimpler ? durationSec : t.sampleDurationSeconds || durationSec,
          ...(isSimpler ? { sampleTrimStart: 0, sampleTrimEnd: 1 } : {}),
          ...buildAudioClipUpdates(nextClips),
        };
      }),
    }));
    if (warpDecision.shouldPromptToast) {
      setSmartWarpPrompt({
        trackId: targetTrackId,
        clipId: newClip.id,
        clipName: newClip.name,
        detectedBpm: newClip.detectedBpm || currentBpm,
      });
    }
  };

  // Switch drum kit (808, 909, acoustic, lofi)
  const handleSwitchDrumKit = (
    kitName: '808' | '909' | 'acoustic' | 'lofi' | string,
    customPads?: DrumPad[]
  ) => {
    pushUndoSnapshot();
    const newPads = customPads || createDefaultDrumPads(kitName);
    setProject((p) => ({
      ...p,
      tracks: p.tracks.map((t) =>
        t.id === p.selectedTrackId
          ? {
              ...t,
              drumKitName: kitName,
              drumPads: newPads,
            }
          : t
      ),
    }));
  };

  const activeTrack =
    project.tracks.find((t) => t.id === project.selectedTrackId) ||
    project.tracks.find((t) => !isReturnTrack(t));
  const activeTrackRef = useRef(activeTrack);
  const isRecordingRef = useRef(isRecording);
  const resolvedSpectrumSourceId: 'master' | 'all' | string =
    spectrumTargetSource === 'auto' ? activeTrack?.id || 'master' : spectrumTargetSource;

  useEffect(() => {
    activeTrackRef.current = activeTrack;
  }, [activeTrack]);

  useEffect(() => {
    isRecordingRef.current = isRecording;
  }, [isRecording]);

  const applyWorkspaceLayout = (layout: WorkspaceLayoutState) => {
    setIsBrowserMinimized(layout.isBrowserMinimized);
    setIsTrackControlsMinimized(layout.isTrackControlsMinimized);
    setIsDeckMinimized(layout.isDeckMinimized);
    setIsSpectrumDeckOpen(layout.isSpectrumOpen);
    setIsUniversalKnobsOpen(layout.isUniversalKnobsOpen);
    if (layout.preferredDeckTab) {
      setPreferredDeckTab(layout.preferredDeckTab);
      const targetId = activeTrackRef.current?.id || projectRef.current.selectedTrackId || '__master__';
      setOpenPianoRollSignal((prev) => ({
        trackId: targetId,
        openTab: layout.preferredDeckTab,
        seq: prev.seq + 1,
      }));
    }
  };

  const handleToggleFocusMode = () => {
    const current: WorkspaceLayoutState = {
      isBrowserMinimized,
      isTrackControlsMinimized,
      isDeckMinimized,
      isSpectrumOpen: isSpectrumDeckOpen,
      isUniversalKnobsOpen,
      preferredDeckTab,
    };
    if (focusModeSnapshot.active) {
      const { nextLayout, snapshot } = exitFocusModeState(current, focusModeSnapshot);
      setFocusModeSnapshot(snapshot);
      applyWorkspaceLayout(nextLayout);
    } else {
      const { nextLayout, snapshot } = enterFocusModeState(current);
      setFocusModeSnapshot(snapshot);
      applyWorkspaceLayout(nextLayout);
    }
  };
  const handleToggleFocusModeRef = useRef(handleToggleFocusMode);
  handleToggleFocusModeRef.current = handleToggleFocusMode;

  const handleSelectWorkspacePreset = (presetId: WorkspacePresetId) => {
    const preset = getWorkspacePresetById(presetId);
    setFocusModeSnapshot({ active: false, restoreLayout: null });
    setActiveWorkspacePreset(preset.id);
    applyWorkspaceLayout(preset.layout);
  };

  const handleToggleAutoHidePanels = () => {
    setAutoHidePanels((prev) => {
      const next = !prev;
      if (!next) {
        setIsBrowserMinimized(false);
        setIsTrackControlsMinimized(false);
        setIsDeckMinimized(false);
      }
      return next;
    });
  };

  const handleSelectedTimelineClipChange = (
    target: { trackId: string; clipId: string; clipKind: 'audio' | 'midi' } | null
  ) => {
    const prev = selectedTimelineClipRef.current;
    const same =
      (prev === null && target === null) ||
      (prev !== null &&
        target !== null &&
        prev.trackId === target.trackId &&
        prev.clipId === target.clipId &&
        prev.clipKind === target.clipKind);
    if (same) return;
    setSelectedTimelineClip(target);
    if (!target || isDeckPinned || isDeckMinimized) return;
    const trk = projectRef.current.tracks.find((t) => t.id === target.trackId);
    if (!trk) return;
    const nextTab = resolveAdaptiveBottomTabForClip({
      clipKind: target.clipKind,
      isSequencerTrack: Boolean(trk.isSequencerTrack),
      isDrumTrack:
        trk.instrumentType === 'drums' || Boolean(trk.drumPads && trk.drumPads.length > 0),
    });
    setPreferredDeckTab(nextTab);
  };

  // Centralized Edge Proximity Wake + Forgiving Dwell Auto-Hide Manager
  const anyModalBlockingAutoHide =
    isCommandPaletteOpen ||
    isHistoryDrawerOpen ||
    isExportOpen ||
    isMidiModalOpen ||
    isAudioSettingsModalOpen ||
    isTutorialOpen ||
    isWelcomeOpen ||
    isMasterLimiterOpen ||
    floatingDeckTabs.length > 0 ||
    Boolean(activeVstModal);

  useEffect(() => {
    if (!autoHidePanels || focusModeSnapshot.active || anyModalBlockingAutoHide) return;

    const DWELL_MS = 1150;
    let browserTimer: number | null = null;
    let trackControlsTimer: number | null = null;
    let deckTimer: number | null = null;

    const clearTimer = (kind: 'browser' | 'tracks' | 'deck') => {
      if (kind === 'browser' && browserTimer !== null) {
        window.clearTimeout(browserTimer);
        browserTimer = null;
      } else if (kind === 'tracks' && trackControlsTimer !== null) {
        window.clearTimeout(trackControlsTimer);
        trackControlsTimer = null;
      } else if (kind === 'deck' && deckTimer !== null) {
        window.clearTimeout(deckTimer);
        deckTimer = null;
      }
    };

    const isFocusedInputInside = (selector: string): boolean => {
      const el = document.activeElement;
      if (!el) return false;
      if (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA' && el.tagName !== 'SELECT') {
        return false;
      }
      return Boolean(el.closest(selector));
    };

    const isTargetInsideOrInRect = (
      target: EventTarget | null,
      selector: string,
      clientX: number,
      clientY: number,
      padPx: number = 10
    ): boolean => {
      const nodes = document.querySelectorAll(selector);
      for (let i = 0; i < nodes.length; i++) {
        const el = nodes[i];
        if (target instanceof Node && el.contains(target)) return true;
        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue;
        if (
          clientX >= r.left - padPx &&
          clientX <= r.right + padPx &&
          clientY >= r.top - padPx &&
          clientY <= r.bottom + padPx
        ) {
          return true;
        }
      }
      return false;
    };

    const onMouseMove = (e: MouseEvent) => {
      if (e.buttons !== 0) {
        clearTimer('browser');
        clearTimer('tracks');
        clearTimer('deck');
        return;
      }

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const x = e.clientX;
      const y = e.clientY;
      const inWorkspaceVerticalBand = y >= 68;

      // 1. Left Studio Browser proximity wake (x <= 42) or inside open browser
      const nearLeftEdge = inWorkspaceVerticalBand && x <= 42;
      const insideBrowser =
        isTargetInsideOrInRect(e.target, '[data-testid="studio-browser"]', x, y, 8) ||
        isTargetInsideOrInRect(e.target, '[data-testid="studio-browser-autohide-wake"]', x, y, 8);

      if (nearLeftEdge || insideBrowser) {
        clearTimer('browser');
        setIsBrowserMinimized(false);
      } else if (browserTimer === null) {
        browserTimer = window.setTimeout(() => {
          browserTimer = null;
          if (!isFocusedInputInside('[data-testid="studio-browser"]')) {
            setIsBrowserMinimized(true);
          }
        }, DWELL_MS);
      }

      // 2. Right Track Controls proximity wake (x >= vw - 46) or inside open track controls
      const nearRightEdge = inWorkspaceVerticalBand && x >= vw - 46;
      const insideTrackControls =
        isTargetInsideOrInRect(e.target, '[data-track-controls="true"]', x, y, 10) ||
        isTargetInsideOrInRect(e.target, '[data-testid="track-controls-autohide-wake"]', x, y, 10);

      if (nearRightEdge || insideTrackControls) {
        clearTimer('tracks');
        setIsTrackControlsMinimized(false);
      } else if (trackControlsTimer === null) {
        trackControlsTimer = window.setTimeout(() => {
          trackControlsTimer = null;
          if (!isFocusedInputInside('[data-track-controls="true"]')) {
            setIsTrackControlsMinimized(true);
          }
        }, DWELL_MS);
      }

      // 3. Bottom Piano Roll / Clip Deck proximity wake (y >= vh - 58) or inside open deck / Drum Rack portals
      const nearBottomEdge = y >= vh - 58;
      const hasOpenDeckPortal = Boolean(
        document.querySelector(
          '[data-testid="drum-pad-symbol-popover"], [data-testid="drum-save-preset-modal"], [data-testid="drum-my-kits-menu"]'
        )
      );
      const insideDeck =
        isTargetInsideOrInRect(e.target, '[data-testid="piano-roll-deck"]', x, y, 10) ||
        isTargetInsideOrInRect(e.target, '[data-testid="piano-roll-autohide-wake"]', x, y, 10) ||
        isTargetInsideOrInRect(e.target, '[data-testid="drum-rack-deck"]', x, y, 10) ||
        isTargetInsideOrInRect(e.target, '[data-testid="drum-pad-symbol-popover"]', x, y, 12) ||
        isTargetInsideOrInRect(e.target, '[data-testid="drum-save-preset-modal"]', x, y, 12) ||
        isTargetInsideOrInRect(e.target, '[data-testid="drum-my-kits-menu"]', x, y, 12);

      if (isDeckPinned || hasOpenDeckPortal || Date.now() < deckAutoHideGraceUntilRef.current) {
        clearTimer('deck');
      } else if (nearBottomEdge || insideDeck) {
        clearTimer('deck');
      } else if (deckTimer === null) {
        deckTimer = window.setTimeout(() => {
          deckTimer = null;
          if (
            Date.now() >= deckAutoHideGraceUntilRef.current &&
            !document.querySelector(
              '[data-testid="drum-pad-symbol-popover"], [data-testid="drum-save-preset-modal"], [data-testid="drum-my-kits-menu"]'
            ) &&
            !isFocusedInputInside('[data-testid="piano-roll-deck"]')
          ) {
            setIsDeckMinimized(true);
          }
        }, DWELL_MS);
      }
    };

    window.addEventListener('mousemove', onMouseMove, { passive: true });
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      clearTimer('browser');
      clearTimer('tracks');
      clearTimer('deck');
    };
  }, [autoHidePanels, focusModeSnapshot.active, anyModalBlockingAutoHide, isDeckPinned]);

  const commandPaletteActions: CommandPaletteAction[] = [
    {
      id: 'transport_toggle',
      label: isPlaying ? 'Pause Playback' : 'Play Arrangement',
      category: 'Transport',
      shortcut: 'Space',
      keywords: ['play', 'pause', 'start', 'audio'],
      onExecute: () => {
        void handleTogglePlay();
      },
    },
    {
      id: 'transport_stop',
      label: 'Stop & Rewind Playhead',
      category: 'Transport',
      keywords: ['stop', 'rewind', 'beginning'],
      onExecute: handleStop,
    },
    {
      id: 'focus_mode',
      label: focusModeSnapshot.active ? 'Exit Distraction-Free Focus Mode' : 'Enter Distraction-Free Focus Mode',
      category: 'Workspace',
      shortcut: 'Tab',
      keywords: ['focus', 'zen', 'collapse', 'hide'],
      onExecute: handleToggleFocusMode,
    },
    {
      id: 'toggle_autohide',
      label: autoHidePanels ? 'Disable Panel Auto-Hide' : 'Enable Panel Auto-Hide (Hover Edges)',
      category: 'Workspace',
      keywords: ['auto hide', 'hover', 'minimize', 'panels'],
      onExecute: handleToggleAutoHidePanels,
    },
    {
      id: 'toggle_pin_deck',
      label: isDeckPinned ? 'Unpin Bottom Editor Dock' : 'Pin Bottom Editor Dock Open',
      category: 'Workspace',
      keywords: ['pin', 'lock', 'dock', 'piano roll'],
      onExecute: () => {
        setIsDeckPinned((p) => !p);
        setIsDeckMinimized(false);
      },
    },
    {
      id: 'preset_compose',
      label: 'Workspace Preset: Compose',
      category: 'Workspace',
      keywords: ['preset', 'layout', 'compose', 'piano'],
      onExecute: () => handleSelectWorkspacePreset('compose'),
    },
    {
      id: 'preset_beat',
      label: 'Workspace Preset: Beat / Sequencer',
      category: 'Workspace',
      keywords: ['preset', 'layout', 'beat', 'sequencer', 'drums'],
      onExecute: () => handleSelectWorkspacePreset('beat'),
    },
    {
      id: 'preset_vocal',
      label: 'Workspace Preset: Vocal / Pitch',
      category: 'Workspace',
      keywords: ['preset', 'layout', 'vocal', 'simpler', 'pitch'],
      onExecute: () => handleSelectWorkspacePreset('vocal'),
    },
    {
      id: 'preset_mix',
      label: 'Workspace Preset: Mix / Master',
      category: 'Workspace',
      keywords: ['preset', 'layout', 'mix', 'master', 'fx', 'spectrum'],
      onExecute: () => handleSelectWorkspacePreset('mix'),
    },
    {
      id: 'open_history',
      label: 'Open Undo History & Timeline Snapshots',
      category: 'Project',
      keywords: ['history', 'undo', 'snapshot', 'restore'],
      onExecute: () => setIsHistoryDrawerOpen(true),
    },
    {
      id: 'quick_snapshot',
      label: 'Save Quick Timeline Snapshot',
      category: 'Project',
      keywords: ['snapshot', 'checkpoint', 'save'],
      onExecute: () => handleCreateNamedSnapshot(`Quick Snapshot ${namedSnapshots.length + 1}`),
    },
    {
      id: 'undo',
      label: 'Undo Last Action',
      category: 'Edit',
      shortcut: 'Ctrl+Z',
      disabled: historyStack.length === 0,
      keywords: ['undo', 'revert'],
      onExecute: handleUndo,
    },
    {
      id: 'redo',
      label: 'Redo Action',
      category: 'Edit',
      shortcut: 'Ctrl+Y',
      disabled: redoStack.length === 0,
      keywords: ['redo'],
      onExecute: handleRedo,
    },
    {
      id: 'toggle_automation',
      label: project.automationVisible ? 'Hide Automation Lanes' : 'Show Automation Lanes',
      category: 'Arrangement',
      shortcut: 'A',
      keywords: ['automation', 'lanes', 'envelope'],
      onExecute: handleToggleManualAutomation,
    },
    {
      id: 'toggle_macros',
      label: isUniversalKnobsOpen ? 'Hide Universal Macro Knobs' : 'Show Universal Macro Knobs',
      category: 'Mix',
      keywords: ['macro', 'universal', 'knobs'],
      onExecute: () => setIsUniversalKnobsOpen((v) => !v),
    },
    {
      id: 'open_spectrum',
      label: 'Open Master Spectrum Analyzer (SPAN)',
      category: 'Mix',
      keywords: ['spectrum', 'span', 'analyzer', 'eq'],
      onExecute: () => handleOpenSpectrumAnalyzer('master'),
    },
    {
      id: 'add_midi_track',
      label: 'Add MIDI / Synth Track',
      category: 'Create',
      keywords: ['add', 'new', 'midi', 'track'],
      onExecute: handleAddMidiTrack,
    },
    {
      id: 'add_audio_track',
      label: 'Add Audio Track',
      category: 'Create',
      keywords: ['add', 'new', 'audio', 'track'],
      onExecute: handleAddAudioTrack,
    },
    {
      id: 'add_vocal_track',
      label: 'Add Live Vocal Recording Track',
      category: 'Create',
      keywords: ['vocal', 'mic', 'microphone', 'record', 'live'],
      onExecute: handleAddVocalTrack,
    },
    {
      id: 'add_sequencer_track',
      label: 'Add Step Sequencer Track',
      category: 'Create',
      keywords: ['sequencer', 'step', 'beat', 'pattern'],
      onExecute: handleAddSequencerTrack,
    },
    {
      id: 'add_simpler_track',
      label: 'Add Simpler Sampler Track',
      category: 'Preset',
      keywords: ['simpler', 'sampler', 'chop', 'slice', 'pitch', 'warp'],
      onExecute: () =>
        handleAddInstrumentTrack({
          name: 'Simpler',
          type: 'midi',
          instrumentType: 'sampler',
          color: '#284a40',
        }),
    },
    {
      id: 'add_drumrack_track',
      label: 'Add Drum Rack (16/36 Pad Kit & Slicer)',
      category: 'Preset',
      keywords: ['drum', 'rack', 'pads', '808', '909', 'slicer', 'choke'],
      onExecute: () =>
        handleAddInstrumentTrack({
          name: 'Drum Rack',
          type: 'midi',
          instrumentType: 'drums',
          color: '#592e37',
        }),
    },
    {
      id: 'add_aether_wave_track',
      label: `Add Synth: ${AETHER_WAVE_CATALOG_ITEM.name}`,
      category: 'Preset',
      keywords: ['aether', 'wave', 'wavetable', 'synth', 'lead', 'pad', 'bass'],
      onExecute: () =>
        handleAddInstrumentTrack({
          name: AETHER_WAVE_CATALOG_ITEM.name,
          type: 'midi',
          instrumentType: 'synth',
          keyInstrumentId: AETHER_WAVE_CATALOG_ITEM.id,
          instrumentSettings: createDefaultKeyInstrumentSettings(AETHER_WAVE_CATALOG_ITEM.id),
          waveform: AETHER_WAVE_CATALOG_ITEM.waveform,
          attack: AETHER_WAVE_CATALOG_ITEM.attack,
          release: AETHER_WAVE_CATALOG_ITEM.release,
          filterCutoff: AETHER_WAVE_CATALOG_ITEM.filterCutoff,
          color: AETHER_WAVE_CATALOG_ITEM.color,
        }),
    },
    {
      id: 'add_able_reel_pro_track',
      label: `Add Synth: ${ABLE_REEL_PRO_CATALOG_ITEM.name}`,
      category: 'Preset',
      keywords: ['ablereel', 'reel', 'reelsynth', 'wavetable', 'synth', 'lead', 'pad', 'bass'],
      onExecute: () =>
        handleAddInstrumentTrack({
          name: ABLE_REEL_PRO_CATALOG_ITEM.name,
          type: 'midi',
          instrumentType: 'synth',
          keyInstrumentId: ABLE_REEL_PRO_CATALOG_ITEM.id,
          instrumentSettings: createDefaultKeyInstrumentSettings(ABLE_REEL_PRO_CATALOG_ITEM.id),
          waveform: ABLE_REEL_PRO_CATALOG_ITEM.waveform,
          attack: ABLE_REEL_PRO_CATALOG_ITEM.attack,
          release: ABLE_REEL_PRO_CATALOG_ITEM.release,
          filterCutoff: ABLE_REEL_PRO_CATALOG_ITEM.filterCutoff,
          color: ABLE_REEL_PRO_CATALOG_ITEM.color,
        }),
    },
    ...PIANO_KEYS_SET_1.map((keyPreset) => ({
      id: `preset_key_${keyPreset.skinId}`,
      label: `Add Instrument Preset: ${keyPreset.name}`,
      category: 'Preset',
      keywords: ['instrument', 'preset', 'keys', 'piano', keyPreset.subtitle, keyPreset.gmLabel],
      onExecute: () => handleAddInstrumentTrack(buildTrackPresetForPianoSkin(keyPreset.skinId)),
    })),
    ...MASTER_FX_CATALOG.map((fxItem) => ({
      id: `add_fx_${fxItem.id}`,
      label: `Add Effect: ${fxItem.name}`,
      category: 'Effect',
      keywords: ['fx', 'effect', 'insert', fxItem.category, fxItem.subtitle],
      onExecute: () => handleAddMasterFxEffect(fxItem.id),
    })),
    ...BUILTIN_VST_PLUGINS.filter((v) => v.type === 'effect').map((vst) => ({
      id: `add_vst_fx_${vst.id}`,
      label: `Add Effect Plugin: ${vst.name}`,
      category: 'Effect',
      keywords: ['vst', 'effect', 'fx', vst.category, vst.vendor],
      onExecute: () => {
        const targetId = project.selectedTrackId || project.tracks[0]?.id;
        if (targetId) handleAddVstEffectToTrack(targetId, vst);
      },
    })),
    {
      id: 'toggle_metronome',
      label: isMetronomeOn ? 'Turn Metronome Off' : 'Turn Metronome On',
      category: 'Setting',
      keywords: ['metronome', 'click', 'tempo', 'count'],
      onExecute: handleToggleMetronome,
    },
    {
      id: 'toggle_loop',
      label: project.isLooping ? 'Disable Arrangement Loop' : 'Enable Arrangement Loop',
      category: 'Transport',
      shortcut: 'L',
      keywords: ['loop', 'cycle', 'brace'],
      onExecute: () => setProject((p) => ({ ...p, isLooping: !p.isLooping })),
    },
    {
      id: 'toggle_browser_panel',
      label: isBrowserMinimized ? 'Show Left Studio Browser' : 'Minimize Left Studio Browser',
      category: 'Workspace',
      keywords: ['browser', 'library', 'samples', 'left', 'panel'],
      onExecute: () => setIsBrowserMinimized((v) => !v),
    },
    {
      id: 'toggle_track_controls_panel',
      label: isTrackControlsMinimized ? 'Expand Right Track Controls' : 'Minimize Right Track Controls',
      category: 'Workspace',
      keywords: ['track', 'controls', 'mixer', 'right', 'panel'],
      onExecute: () => setIsTrackControlsMinimized((v) => !v),
    },
    {
      id: 'open_audio_settings',
      label: 'Open Audio Engine & Driver Settings (ASIO / Buffer / Sample Rate)',
      category: 'Setting',
      keywords: ['audio', 'settings', 'asio', 'driver', 'buffer', 'latency', 'sample rate', 'device'],
      onExecute: () => setIsAudioSettingsModalOpen(true),
    },
    {
      id: 'open_midi_settings',
      label: 'Open MIDI Mapping Matrix & Controller Setup',
      category: 'Setting',
      keywords: ['midi', 'controller', 'learn', 'mapping', 'keyboard', 'settings'],
      onExecute: () => setIsMidiModalOpen(true),
    },
    {
      id: 'toggle_color_mode',
      label: colorMode === 'dark' ? 'Switch DAW Theme Mode to Light' : 'Switch DAW Theme Mode to Dark',
      category: 'Setting',
      keywords: ['theme', 'color', 'dark', 'light', 'appearance', 'glass'],
      onExecute: () => setColorMode((m) => (m === 'dark' ? 'light' : 'dark')),
    },
    {
      id: 'open_export_audio',
      label: 'Render & Export Audio (WAV)',
      category: 'Project',
      keywords: ['export', 'render', 'bounce', 'wav', 'mixdown'],
      onExecute: () => setIsExportOpen(true),
    },
    {
      id: 'open_studio_guide',
      label: 'Open Studio Guide & Keyboard Shortcuts',
      category: 'Shortcut',
      keywords: ['help', 'guide', 'tutorial', 'shortcuts', 'keys'],
      onExecute: () => setIsTutorialOpen(true),
    },
    {
      id: 'reverse_selected',
      label: 'Reverse Selected Clip / Pad',
      category: 'Edit',
      shortcut: 'R',
      keywords: ['reverse', 'flip', 'audio'],
      onExecute: () => handleReverseSelectedClipOrTargetRef.current(),
    },
    {
      id: 'kill_lingering_tails',
      label: 'Kill Lingering Reverb & Audio Tails',
      category: 'Audio',
      shortcut: 'Ctrl+H',
      keywords: ['kill', 'panic', 'stop', 'reverb', 'delay', 'tails', 'silence'],
      onExecute: () => handleKillLingeringTailsRef.current(),
    },
    {
      id: 'auto_route_mixer',
      label: 'Instant Auto-Route Active Track to Mixer Channel',
      category: 'Track',
      shortcut: 'Ctrl+L',
      keywords: ['mixer', 'route', 'channel', 'assign', 'send'],
      onExecute: () => {
        if (projectRef.current.selectedTrackId) {
          handleAutoRouteTrackMixerRef.current(projectRef.current.selectedTrackId);
        }
      },
    },
    {
      id: 'split_by_channel',
      label: 'Split Active Pattern Track by Channel',
      category: 'Track',
      keywords: ['split', 'channel', 'drums', 'voices', 'separate'],
      onExecute: () => {
        if (projectRef.current.selectedTrackId) {
          handleSplitTrackByChannelRef.current(projectRef.current.selectedTrackId);
        }
      },
    },
    {
      id: 'toggle_bottom_track_controls',
      label:
        trackControlsPlacement === 'bottom'
          ? 'Dock Track Controls to Timeline Right Bay'
          : 'Shift Track Controls to Bottom Deck',
      category: 'Workspace',
      keywords: ['track', 'controls', 'bottom', 'deck', 'ableton'],
      onExecute: () =>
        setTrackControlsPlacement((prev) => (prev === 'timeline' ? 'bottom' : 'timeline')),
    },
    ...project.tracks.map((trk) => ({
      id: `select_track_${trk.id}`,
      label: `Select Track: ${trk.name}`,
      category: 'Track',
      keywords: ['track', trk.instrumentType, trk.type],
      onExecute: () => {
        setSelectedTrackIds([trk.id]);
        setProject((p) => ({ ...p, selectedTrackId: trk.id }));
      },
    })),
    ...(project.timelineMarkers || []).map((mk) => ({
      id: `jump_marker_${mk.id}`,
      label: `Jump to Marker: ${mk.name}`,
      category: 'Marker',
      keywords: ['marker', 'checkpoint', 'jump', mk.type],
      onExecute: () => {
        if (audioEngine.isRunning()) {
          void audioEngine.playFromBeat(mk.beat, () => projectRef.current.tracks);
        } else {
          audioEngine.setPlayheadBeat(mk.beat);
        }
      },
    })),
  ];

  // Hardware MIDI Subsystem Initialization
  useEffect(() => {
    midiManager.init().then(() => {
      setMidiDevices(midiManager.getDevices());
    });

    midiManager.onDevicesChange = (devs) => {
      setMidiDevices([...devs]);
    };

    midiManager.onMappingsChange = (maps) => {
      setMidiMappings([...maps]);
    };

    midiManager.onLearningStateChange = (learning, target) => {
      setIsMidiLearning(learning);
      setLearningTarget(target);
    };

    midiManager.onActivity = (ev) => {
      setLastMidiActivity(ev);
      setIsMidiActive(true);
      if (midiLedTimerRef.current) {
        window.clearTimeout(midiLedTimerRef.current);
      }
      midiLedTimerRef.current = window.setTimeout(() => {
        setIsMidiActive(false);
      }, 140);
    };

    // Low-Latency Note-On directly triggering synth/sampler/drums
    midiManager.handleNoteOn = (pitch, velocity) => {
      audioEngine.initContext();
      const trk = activeTrackRef.current;
      if (trk) {
        audioEngine.noteOn(pitch, velocity, trk);
        if (isRecordingRef.current) {
          handleLiveRecordNote(pitch);
        }
      }
    };

    // Low-Latency Note-Off
    midiManager.handleNoteOff = (pitch) => {
      const trk = activeTrackRef.current;
      if (trk) {
        audioEngine.noteOff(pitch, trk.id, 0, Math.max(0.18, trk.release || 0.32));
      }
    };

    // Hardware Sustain Pedal (CC 64) routed directly into AudioEngine voice pool & UI 60fps sync
    midiManager.handleSustainPedal = (held) => {
      audioEngine.initContext();
      const trk = activeTrackRef.current;
      if (trk) {
        audioEngine.setSustainPedal(trk.id, held, Math.max(0.22, trk.release || 0.38));
      }
    };

    // Smooth Pitch Bend routed directly to AudioEngine / SF3 / Rust ASIO host
    midiManager.handlePitchBend = (normalized) => {
      const trk = activeTrackRef.current;
      if (trk) {
        audioEngine.setPitchBend(trk.id, normalized);
      }
    };

    // Real-Time CC & Action Dispatcher
    midiManager.handleAction = (action, val, trackIndex, padIndex) => {
      audioEngine.initContext();
      switch (action) {
        case 'masterVolume': {
          const vol = Math.min(1.2, Math.max(0, (val / 127) * 1.2));
          setProject((p) => ({ ...p, masterVolume: vol }));
          break;
        }
        case 'trackVolume': {
          const idx = trackIndex ?? 0;
          const vol = Math.min(1.0, Math.max(0, val / 127));
          setProject((p) => {
            if (!p.tracks[idx]) return p;
            return {
              ...p,
              tracks: p.tracks.map((t, i) => (i === idx ? { ...t, volume: vol } : t)),
            };
          });
          break;
        }
        case 'trackPan': {
          const idx = trackIndex ?? 0;
          const pan = Number(((val - 64) / 64).toFixed(2));
          setProject((p) => {
            if (!p.tracks[idx]) return p;
            return {
              ...p,
              tracks: p.tracks.map((t, i) => (i === idx ? { ...t, pan } : t)),
            };
          });
          break;
        }
        case 'trackCutoff': {
          const idx = trackIndex ?? 0;
          const cutoff = Math.round(40 * Math.pow(18000 / 40, val / 127));
          setProject((p) => {
            if (!p.tracks[idx]) return p;
            return {
              ...p,
              tracks: p.tracks.map((t, i) =>
                i === idx ? { ...t, fx: { ...t.fx, filterCutoff: cutoff } } : t
              ),
            };
          });
          break;
        }
        case 'trackReverb': {
          const idx = trackIndex ?? 0;
          const reverb = Number(((val / 127) * 0.85).toFixed(2));
          setProject((p) => {
            if (!p.tracks[idx]) return p;
            return {
              ...p,
              tracks: p.tracks.map((t, i) =>
                i === idx ? { ...t, fx: { ...t.fx, reverbMix: reverb } } : t
              ),
            };
          });
          break;
        }
        case 'activeTrackVolume': {
          const vol = Math.min(1.0, Math.max(0, val / 127));
          const trk = activeTrackRef.current;
          if (trk) handleUpdateTrack(trk.id, { volume: vol });
          break;
        }
        case 'activeTrackPan': {
          const pan = Number(((val - 64) / 64).toFixed(2));
          const trk = activeTrackRef.current;
          if (trk) handleUpdateTrack(trk.id, { pan });
          break;
        }
        case 'activeTrackCutoff': {
          const cutoff = Math.round(40 * Math.pow(18000 / 40, val / 127));
          const trk = activeTrackRef.current;
          if (trk) handleUpdateTrack(trk.id, { fx: { ...trk.fx, filterCutoff: cutoff } });
          break;
        }
        case 'activeTrackReverb': {
          const reverb = Number(((val / 127) * 0.85).toFixed(2));
          const trk = activeTrackRef.current;
          if (trk) handleUpdateTrack(trk.id, { fx: { ...trk.fx, reverbMix: reverb } });
          break;
        }
        case 'activeTrackPitch': {
          let semitones = 0;
          if (val >= -1 && val <= 1) {
            semitones = Math.round(val * 2);
          } else {
            semitones = Math.round(((val - 64) / 64) * 12);
          }
          const trk = activeTrackRef.current;
          if (trk) handleUpdateTrack(trk.id, { fx: { ...trk.fx, pitchSemitones: semitones } });
          break;
        }
        case 'playToggle': {
          if (val > 0) handleTogglePlay();
          break;
        }
        case 'stop': {
          if (val > 0) handleStop();
          break;
        }
        case 'recordToggle': {
          if (val > 0) void handleToggleRecordRef.current();
          break;
        }
        case 'loopToggle': {
          if (val > 0) setProject((p) => ({ ...p, isLooping: !p.isLooping }));
          break;
        }
        case 'metronomeToggle': {
          if (val > 0) handleToggleMetronome();
          break;
        }
        case 'selectTrackPrev': {
          if (val > 0) {
            setProject((p) => {
              if (p.tracks.length === 0) return p;
              const curIdx = p.tracks.findIndex((t) => t.id === p.selectedTrackId);
              const nextIdx = (curIdx - 1 + p.tracks.length) % p.tracks.length;
              return { ...p, selectedTrackId: p.tracks[nextIdx].id };
            });
          }
          break;
        }
        case 'selectTrackNext': {
          if (val > 0) {
            setProject((p) => {
              if (p.tracks.length === 0) return p;
              const curIdx = p.tracks.findIndex((t) => t.id === p.selectedTrackId);
              const nextIdx = (curIdx + 1) % p.tracks.length;
              return { ...p, selectedTrackId: p.tracks[nextIdx].id };
            });
          }
          break;
        }
        case 'drumPad': {
          const pIdx = padIndex ?? 0;
          const trk = activeTrackRef.current;
          if (trk && trk.drumPads && trk.drumPads[pIdx]) {
            const pad = trk.drumPads[pIdx];
            audioEngine.triggerDrumPad(pad, trk.id);
            if (isRecordingRef.current) {
              handleLiveRecordNote(36 + pad.id);
            }
          }
          break;
        }
      }
    };
  }, []);

  return (
    <div className="fixed inset-0 flex flex-col h-screen max-h-screen w-screen daw-ambient-canvas text-[var(--daw-text)] overflow-hidden select-none font-sans">
      <SpecularCursorGlow />
      {/* Studio Top Bar */}
      <TopBar
        bpm={project.bpm}
        onBpmChange={handleBpmChange}
        isPlaying={isPlaying}
        onTogglePlay={handleTogglePlay}
        onPause={handlePause}
        onStop={handleStop}
        isRecording={isRecording}
        onToggleRecord={() => void handleToggleRecord()}
        isLooping={project.isLooping}
        onToggleLoop={() => setProject((p) => ({ ...p, isLooping: !p.isLooping }))}
        isMetronomeOn={isMetronomeOn}
        onToggleMetronome={handleToggleMetronome}
        onRenderWav={() => setIsExportOpen(true)}
        onAddTrack={(type) => (type === 'midi' ? handleAddMidiTrack() : handleAddAudioTrack())}
        midiDevices={midiDevices}
        isMidiActive={isMidiActive}
        isMidiLearning={isMidiLearning}
        onToggleMidiLearn={() => {
          if (isMidiLearning) {
            midiManager.cancelLearning();
          } else {
            midiManager.startLearning('activeTrackCutoff');
          }
        }}
        onOpenMidiSettings={() => setIsMidiModalOpen(true)}
        onOpenAudioSettings={() => setIsAudioSettingsModalOpen(true)}
        lastMidiActivity={lastMidiActivity}
        canUndo={historyStack.length > 0}
        canRedo={redoStack.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        autoSaveStatus={{
          enabled: autoSaveIntervalSec > 0,
          lastSavedText,
          intervalSec: autoSaveIntervalSec,
        }}
        onChangeAutoSaveInterval={setAutoSaveIntervalSec}
        onSaveProjectNow={handleSaveProjectNow}
        onExportProjectFile={handleExportProjectFile}
        onImportProjectFile={handleImportProjectFile}
        onNewBlankProject={() => {
          pushUndoSnapshot();
          setProject({
            ...createDefaultProject(),
            tracks: [],
            selectedTrackId: '',
          });
          setWelcomeQuoteIndex((idx) => (idx + 1) % STUDIO_INSPIRATION_QUOTES.length);
          setIsTutorialOpen(false);
          setIsWelcomeOpen(true);
        }}
        dawThemeId={dawThemeId}
        onChangeDawTheme={setDawThemeId}
        colorMode={colorMode}
        onChangeColorMode={setColorMode}
        glassBlend={glassBlend}
        onChangeGlassBlend={setGlassBlend}
        allTracksSolidMatte={allTracksSolidMatte}
        onSetAllTracksSolidMatte={handleSetAllTracksSolidMatte}
        highContrast={highContrast}
        highContrastLevel={highContrastLevel}
        onToggleHighContrast={() => setHighContrast((hc) => !hc)}
        onSetHighContrast={setHighContrast}
        onChangeHighContrastLevel={setHighContrastLevel}
        globalGlowEnabled={globalGlowEnabled}
        globalGlowLevel={globalGlowLevel}
        onToggleGlobalGlow={() => setGlobalGlowEnabled((g) => !g)}
        onSetGlobalGlow={setGlobalGlowEnabled}
        onChangeGlobalGlowLevel={setGlobalGlowLevel}
        displaySettings={displaySettings}
        onChangeDisplaySettings={setDisplaySettings}
        isSpectrumOpen={isSpectrumDeckOpen}
        onOpenSpectrumAnalyzer={handleOpenSpectrumAnalyzer}
        automationVisible={Boolean(project.automationVisible)}
        onToggleAutomation={handleToggleManualAutomation}
        automationRecordMode={project.automationRecordMode || 'off'}
        onChangeAutomationRecordMode={(mode: AutomationRecordMode) =>
          setProject((p) => ({ ...p, automationRecordMode: mode }))
        }
        isUniversalKnobsOpen={isUniversalKnobsOpen}
        onToggleUniversalKnobs={() => setIsUniversalKnobsOpen((v) => !v)}
        onAddSequencerTrack={handleAddSequencerTrack}
        onOpenTutorial={() => {
          setIsWelcomeOpen(false);
          setTutorialInitialMode('flashcards');
          setIsTutorialOpen(true);
        }}
        onOpenWelcome={() => {
          setIsTutorialOpen(false);
          setIsWelcomeOpen(true);
        }}
        autoHidePanels={autoHidePanels}
        onToggleAutoHidePanels={handleToggleAutoHidePanels}
        isFocusMode={focusModeSnapshot.active}
        onToggleFocusMode={handleToggleFocusMode}
        activeWorkspacePreset={activeWorkspacePreset}
        onSelectWorkspacePreset={handleSelectWorkspacePreset}
        onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
        onOpenHistoryDrawer={() => setIsHistoryDrawerOpen(true)}
        undoHistoryCount={labeledHistoryEntries.length}
        snapshotCount={namedSnapshots.length}
        onKillLingeringTails={handleKillLingeringTails}
        isMixerOpen={trackControlsPlacement === 'bottom'}
        isMixerFloating={isMixerFloating}
        onToggleMixer={() =>
          setTrackControlsPlacement((prev) => (prev === 'bottom' ? 'timeline' : 'bottom'))
        }
      />

      {/* Collapsible Universal Knobs Macro & Character Bay */}
      {isUniversalKnobsOpen && (
        <UniversalKnobsPanel
          knobs={project.universalKnobs || createDefaultUniversalKnobs()}
          tracks={project.tracks}
          focusedAutomationParam={focusedAutomationParam}
          onKnobTouchStart={handleFocusUniversalKnobAutomation}
          onKnobTouchEnd={handleEndUniversalKnobAutomation}
          onKnobAreaHoverChange={handleKnobAreaHoverChange}
          onChangeKnobs={(nextKnobs: UniversalMacroKnob[]) => {
            const touch = touchingAutomationRef.current;
            const beat = audioEngine.getExactContinuousBeat();
            const livePlaying = audioEngine.isRunning();
            let touchedKnob: UniversalMacroKnob | null = null;
            const prevKnobs = projectRef.current.universalKnobs || [];
            for (const nk of nextKnobs) {
              const pk = prevKnobs.find((item) => item.id === nk.id);
              if (!pk || Math.abs(pk.value - nk.value) > 1e-4) {
                touchedKnob = nk;
                break;
              }
            }
            if (touchedKnob) {
              activeKnobTouchKeysRef.current.add(`uknob:${touchedKnob.id}`);
              markKnobActivityAndOpenAutomation();
              setFocusedAutomationParam({ trackId: 'master', paramId: `uknob:${touchedKnob.id}` });
            }
            setProject((p) => {
              let nextLanes = p.automationLanes || [];
              const prevList = p.universalKnobs || [];
              nextKnobs.forEach((knob) => {
                const prevK = prevList.find((pk) => pk.id === knob.id);
                const changed = prevK && Math.abs(prevK.value - knob.value) > 1e-4;
                if (!changed) return;
                const paramId = `uknob:${knob.id}`;
                const isTouchingThis =
                  touch?.trackId === 'master' && touch?.paramId === paramId;
                const hasExistingLane = nextLanes.some((l) => l.paramId === paramId);
                if (isTouchingThis || hasExistingLane || touchedKnob?.id === knob.id) {
                  const edited = applyLiveKnobAutomationEdit({
                    lanes: nextLanes,
                    targetId: 'master',
                    paramId,
                    domainValue: knob.value,
                    beat,
                    isPlaying: livePlaying,
                    recordMode: p.automationRecordMode || 'off',
                    isTouching: isTouchingThis || touchedKnob?.id === knob.id,
                    latchedActive: Boolean(touch?.latched ?? true),
                    preferredColor: knob.color || '#57d99f',
                  });
                  nextLanes = edited.lanes.map((lane) =>
                    lane.paramId === paramId
                      ? { ...lane, paramLabel: knob.label, color: knob.color || lane.color }
                      : lane
                  );
                }
              });
              const nextProject: ProjectState = {
                ...p,
                universalKnobs: nextKnobs,
                automationVisible: touchedKnob ? true : p.automationVisible,
                automationLanes: nextLanes,
              };
              projectRef.current = nextProject;
              audioEngine.applyLiveAutomationAndUniversalKnobs(nextProject, beat);
              return nextProject;
            });
          }}
          onClose={() => setIsUniversalKnobsOpen(false)}
        />
      )}

      {/* Optional Topmost Ceiling Spectrum Analyzer Dock */}
      {isSpectrumDeckOpen && spectrumPlacement === 'top-ceiling' && (
        <SpectrumHostOverlay
          mode="top-ceiling"
          tracks={project.tracks}
          targetSourceId={resolvedSpectrumSourceId}
          sourceSetting={spectrumTargetSource}
          activeTrackId={activeTrack?.id}
          onChangeTargetSource={setSpectrumTargetSource}
          isPlaying={isPlaying}
          onChangePlacementMode={handleChangeSpectrumPlacement}
          onClose={() => setIsSpectrumDeckOpen(false)}
          bottomRightDims={bottomRightSpectrumDims}
          onChangeBottomRightDims={setBottomRightSpectrumDims}
          ceilingHeight={ceilingSpectrumHeight}
          onChangeCeilingHeight={setCeilingSpectrumHeight}
          floatingRect={floatingSpectrumRect}
          onChangeFloatingRect={setFloatingSpectrumRect}
        />
      )}

      {/* Main Workspace (Side Dashboard + Arrangement Timeline with Floating Frosted Bottom Dock) */}
      <div className="relative flex-1 flex overflow-hidden min-h-0">
        {/* Left Side Dashboard: Track adding, active sound & simple effects, minimizable */}
        <SideDashboard
          selectedTrack={activeTrack}
          onAddMidiTrack={handleAddMidiTrack}
          onAddVocalTrack={handleAddVocalTrack}
          onAddAudioSampleFile={handleAddAudioSampleFile}
          onAddSampleItemTrack={handleAddSampleItemTrack}
          onAddUserSampleTrack={handleAddUserSampleTrack}
          onAddInstrumentTrack={handleAddInstrumentTrack}
          onAddMasterFxEffect={(fxId) => handleAddMasterFxEffect(fxId)}
          onAddModulator={(kind) => handleAddModulatorToTrack(kind)}
          onAddVstPlugin={(pluginId) => {
            const def = getVstDefinition(pluginId);
            if (!def) return;
            if (def.type === 'instrument') {
              handleAddVstInstrumentTrack(def);
            } else {
              handleAddVstEffectToTrack(activeTrack?.id || 'new_track', def);
            }
          }}
          onOpenMasterLimiter={() => setIsMasterLimiterOpen(true)}
          onOpenAbleEqPro={handleOpenAbleEqPro}
          onOpenAbleCompPro={handleOpenAbleCompPro}
          onInspectTrackFx={handleInspectTrackFx}
          onDeleteSelectedTrack={handleDeleteTrack}
          onUpdateTrack={handleUpdateTrack}
          focusedAutomationParam={focusedAutomationParam}
          onFocusTrackKnobAutomation={handleFocusTrackKnobAutomation}
          onEndTrackKnobAutomation={handleEndTrackKnobAutomation}
          onKnobAreaHoverChange={handleKnobAreaHoverChange}
          bottomClearancePx={
            trackControlsPlacement === 'bottom' || activeTrack || (isSpectrumDeckOpen && spectrumPlacement === 'dock')
              ? dockOverlayPx
              : 0
          }
          isMinimized={isBrowserMinimized}
          onSetMinimized={setIsBrowserMinimized}
          autoHideEnabled={autoHidePanels && !focusModeSnapshot.active}
        />

        {/* Center Arrangement Timeline: Track controls next to each lane, real waveforms, no clutter */}
        <ArrangementTimeline
          tracks={project.tracks}
          selectedTrackId={project.selectedTrackId}
          selectedTrackIds={selectedTrackIds}
          isMasterSelected={isMasterSelected}
          isPlaying={isPlaying}
          isLooping={project.isLooping}
          loopStartBeat={project.loopStartBeat}
          loopEndBeat={project.loopEndBeat}
          onSelectTrack={(trkId) => {
            setSelectedTrackIds([trkId]);
            setProject((p) => ({ ...p, selectedTrackId: trkId }));
            if (isMasterSelected && spectrumPlacement === 'dock') {
              setIsSpectrumDeckOpen(false);
            }
          }}
          onSelectTracks={handleSelectTracks}
          onSelectMaster={() => handleOpenSpectrumAnalyzer('master')}
          onUpdateTrack={handleUpdateTrack}
          onDeleteTrack={handleDeleteTrack}
          onDuplicateTrack={handleDuplicateTrack}
          onMoveTrack={handleMoveTrack}
          onGroupSelectedTracks={handleGroupSelectedTracks}
          onUngroupTrack={handleUngroupTrack}
          onToggleGroupCollapse={handleToggleGroupCollapse}
          onCascadeGroupColor={handleCascadeGroupColor}
          onAddMidiTrack={handleAddMidiTrack}
          onAddAudioTrack={handleAddAudioTrack}
          onOpenTutorial={() => {
            setIsWelcomeOpen(false);
            setTutorialInitialMode('flashcards');
            setIsTutorialOpen(true);
          }}
          onScrubTimeline={(beat) => {
            const clamped = Math.max(0, beat);
            if (audioEngine.isRunning()) {
              void audioEngine.playFromBeat(clamped, () => projectRef.current.tracks);
            } else {
              audioEngine.setPlayheadBeat(clamped);
            }
          }}
          onPlayFromBeat={async (beat) => {
            await audioEngine.playFromBeat(beat, () => projectRef.current.tracks);
            setIsPlaying(true);
          }}
          onSetLoopRange={(start, end, enableLoop) => {
            const startBeat = Math.max(0, Math.min(start, end));
            const endBeat = Math.max(startBeat + 0.5, Math.max(start, end));
            const nextLooping = enableLoop ?? projectRef.current.isLooping;
            audioEngine.setLoop(startBeat, endBeat, nextLooping);
            setProject((p) => ({
              ...p,
              loopStartBeat: startBeat,
              loopEndBeat: endBeat,
              isLooping: enableLoop ?? p.isLooping,
            }));
          }}
          onOpenPianoRoll={(trkId, forcePianoRoll, openTab, clipId) => {
            setSelectedTrackIds([trkId]);
            setProject((p) => ({ ...p, selectedTrackId: trkId }));
            if (isMasterSelected && spectrumPlacement === 'dock') setIsSpectrumDeckOpen(false);
            if (forcePianoRoll) {
              document.body.dataset.dawActiveArea = 'piano-roll';
              const targetTrack = projectRef.current.tracks.find((t) => t.id === trkId);
              const resolvedTab = openTab || getDefaultTabForTrack(targetTrack);
              deckAutoHideGraceUntilRef.current = Date.now() + 4500;
              setPreferredDeckTab(resolvedTab);
              setIsDeckMinimized(false);
              setOpenPianoRollSignal((prev) => ({
                trackId: trkId,
                openTab: resolvedTab,
                clipId,
                seq: prev.seq + 1,
              }));
            }
          }}
          masterVolume={project.masterVolume}
          onMasterVolumeChange={handleMasterVolumeLiveChange}
          onDropVstEffect={handleDropVstEffect}
          onDropAssetOnTrack={handleDropAssetOnTrack}
          onMoveClip={handleMoveClip}
          onResizeClip={handleResizeClip}
          onCommitClipResize={handleCommitClipResize}
          onExtractSelection={handleExtractSelection}
          onSplitSelectionInPlace={handleSplitSelectionInPlace}
          onDeleteClipSelection={handleDeleteClipSelection}
          onDeleteClips={handleDeleteClips}
          onDuplicateClips={handleDuplicateClips}
          onMoveSelectedClips={handleMoveSelectedClips}
          onMoveGridSlices={handleMoveGridSlices}
          onCreateEmptyMidiClip={handleCreateEmptyMidiClip}
          onRenderClipInPlace={handleRenderClipInPlace}
          onDetectClipBpm={handleDetectClipBpm}
          onUpdateClipBpm={handleUpdateClipBpm}
          onSyncProjectBpmFromClip={handleSyncProjectBpmFromClip}
          onToggleClipWarpBpm={handleToggleClipWarpBpm}
          hasClipboardItem={Boolean(timelineClipboard)}
          clipboardLabel={timelineClipboard?.name}
          onCopyTimelineSelection={handleCopyTimelineSelection}
          onCopyWholeClip={handleCopyWholeClip}
          onPasteAtPlayhead={handlePasteAtPlayhead}
          onSplitClipAtBeat={handleSplitClipAtBeat}
          onRenameClip={handleRenameClip}
          bottomClearancePx={Math.max(
            trackControlsPlacement === 'bottom' || activeTrack || (isSpectrumDeckOpen && spectrumPlacement === 'dock')
              ? dockOverlayPx
              : 0,
            isSpectrumDeckOpen && spectrumPlacement === 'bottom-right'
              ? bottomRightSpectrumDims.height
              : 0
          )}
          bpm={project.bpm}
          onOpenSpectrumAnalyzer={handleOpenSpectrumAnalyzer}
          automationVisible={Boolean(project.automationVisible)}
          masterAutomationLanes={project.automationLanes || []}
          onUpdateMasterAutomationLane={(lane: AutomationLane) => {
            automationOpenSourceRef.current = resolveNextAutomationOpenSource({
              currentSource: automationOpenSourceRef.current,
              currentVisible: Boolean(projectRef.current.automationVisible),
              trigger: 'manual-lane-edit',
            });
            clearKnobAutoCloseTimer();
            setProject((p) => {
              const existing = p.automationLanes || [];
              const found = existing.some((l) => l.id === lane.id);
              return {
                ...p,
                automationLanes: found
                  ? existing.map((l) => (l.id === lane.id ? lane : l))
                  : [...existing, lane],
              };
            });
          }}
          onRemoveMasterAutomationLane={(laneId: string) => {
            setProject((p) => ({
              ...p,
              automationLanes: (p.automationLanes || []).filter((l) => l.id !== laneId),
            }));
          }}
          focusedAutomationParam={focusedAutomationParam}
          onFocusMasterVolumeAutomation={handleFocusMasterVolumeAutomation}
          onEndMasterVolumeAutomation={handleEndMasterVolumeAutomation}
          onFocusTrackVolumeAutomation={(trackId, vol) =>
            handleFocusTrackKnobAutomation(trackId, 'track:volume', vol)
          }
          onEndTrackVolumeAutomation={(trackId) =>
            handleEndTrackKnobAutomation(trackId, 'track:volume')
          }
          onAddReturnTrack={handleAddReturnTrack}
          onOpenMasterLimiter={() => setIsMasterLimiterOpen(true)}
          onOpenMasterAbleEq={() => handleOpenAbleEqPro('master')}
          onReverseSelectedClip={handleReverseSelectedClipOrTarget}
          onSelectedClipChange={handleSelectedTimelineClipChange}
          projectKeyRoot={project.musicalKey?.root ?? 0}
          colorMode={colorMode}
          timelineMarkers={project.timelineMarkers || []}
          markerJumpQuantize={project.markerJumpQuantize || '1bar'}
          markerGuidesVisible={Boolean(project.markerGuidesVisible)}
          onUpdateTimelineMarkers={(nextMarkers) =>
            setProject((p) => ({ ...p, timelineMarkers: nextMarkers }))
          }
          onChangeMarkerJumpQuantize={(mode) =>
            setProject((p) => ({ ...p, markerJumpQuantize: mode }))
          }
          onToggleMarkerGuides={() =>
            setProject((p) => ({ ...p, markerGuidesVisible: !p.markerGuidesVisible }))
          }
          onToggleLooping={(enabled) => {
            audioEngine.setLoop(project.loopStartBeat, project.loopEndBeat, enabled);
            setProject((p) => ({ ...p, isLooping: enabled }));
          }}
          isTrackControlsMinimized={isTrackControlsMinimized}
          onSetTrackControlsMinimized={setIsTrackControlsMinimized}
          autoHideTrackControls={autoHidePanels && !focusModeSnapshot.active}
          trackControlsPlacement={trackControlsPlacement}
          onToggleTrackControlsPlacement={() =>
            setTrackControlsPlacement((prev) => (prev === 'timeline' ? 'bottom' : 'timeline'))
          }
          onSplitTrackByChannel={handleSplitTrackByChannel}
          onAutoRouteTrackMixer={handleAutoRouteTrackMixer}
          liveRecordingPreview={liveRecordingPreview}
          trackInputDevices={trackInputDevices}
          allTracksSolidMatte={allTracksSolidMatte}
          onSetAllTracksSolidMatte={handleSetAllTracksSolidMatte}
        />

        {/* Floating Frosted Bottom Dock: Piano Roll, Sequencer, Instruments, Drum Rack, FX Strip, Docked Spectrum */}
        <PianoRollDeck
          selectedTrack={activeTrack}
          allTracks={project.tracks}
          onSelectTrack={(trkId) => {
            setProject((p) => ({ ...p, selectedTrackId: trkId }));
            if (isMasterSelected && spectrumPlacement === 'dock') setIsSpectrumDeckOpen(false);
          }}
          drumPads={activeTrack?.drumPads || createDefaultDrumPads(activeTrack?.drumKitName || '808')}
          onUpdateDrumPads={handleUpdateDrumPads}
          onAddNote={handleAddNote}
          onDeleteNote={handleDeleteNote}
          onClearNotes={handleClearNotes}
          onQuantizeNotes={handleQuantizeTrackNotes}
          onUpdateTrack={handleUpdateTrack}
          onRecordNotesUndoSnapshot={handleRecordNotesUndoSnapshot}
          isRecording={isRecording}
          onLiveRecordNote={handleLiveRecordNote}
          onSwitchKit={handleSwitchDrumKit}
          isPlaying={isPlaying}
          onTogglePlay={handleTogglePlay}
          onPause={handlePause}
          onStop={handleStop}
          bpm={project.bpm}
          projectKeyRoot={project.musicalKey?.root ?? 0}
          projectScaleMode={project.musicalKey?.scale || 'Natural Minor'}
          openSignal={openPianoRollSignal}
          onOverlayHeightChange={setDockOverlayPx}
          isSpectrumOpen={isSpectrumDeckOpen}
          spectrumTargetSource={resolvedSpectrumSourceId}
          spectrumSourceSetting={spectrumTargetSource}
          spectrumPlacement={spectrumPlacement}
          sideSpectrumWidthPx={
            isSpectrumDeckOpen && spectrumPlacement === 'bottom-right'
              ? bottomRightSpectrumDims.width
              : 0
          }
          onChangeSpectrumTarget={setSpectrumTargetSource}
          onChangeSpectrumPlacement={handleChangeSpectrumPlacement}
          onToggleSideSpectrum={handleToggleSideSpectrum}
          onCloseSpectrum={() => setIsSpectrumDeckOpen(false)}
          floatingTabs={floatingDeckTabs}
          floatingTabRects={floatingTabRects}
          onToggleTabFloating={handleToggleTabFloating}
          onFocusFloatingTab={handleFocusFloatingTab}
          onChangeFloatingTabRect={handleChangeFloatingTabRect}
          onDockAllFloatingTabs={handleDockAllFloatingTabs}
          isSequencerFloating={floatingDeckTabs.includes('sequencer')}
          onToggleSequencerFloating={() => handleToggleTabFloating('sequencer')}
          masterFxChain={project.masterFxChain}
          onUpdateMasterFxChain={(nextChain) =>
            setProject((p) => ({ ...p, masterFxChain: nextChain }))
          }
          ableEqTargetId={ableEqTarget}
          onChangeAbleEqTargetId={(nextTarget) => setAbleEqTarget(nextTarget)}
          universalKnobs={project.universalKnobs}
          onSyncProjectBpmFromClip={handleSyncProjectBpmFromClip}
          isMinimized={isDeckMinimized}
          onSetMinimized={(next) => {
            if (next) {
              manualDeckMinimizeUntilRef.current = Date.now() + 2400;
            } else {
              manualDeckMinimizeUntilRef.current = 0;
            }
            setIsDeckMinimized(next);
          }}
          autoHideEnabled={autoHidePanels && !focusModeSnapshot.active}
          isPinned={isDeckPinned}
          onTogglePin={() => setIsDeckPinned((p) => !p)}
          preferredTab={preferredDeckTab}
          onUserSelectTab={(tab) => {
            manualDeckMinimizeUntilRef.current = 0;
            deckAutoHideGraceUntilRef.current = Date.now() + 5000;
            setPreferredDeckTab(tab);
            setIsDeckMinimized(false);
            if (tab !== 'spectrum' && spectrumPlacement === 'dock') {
              setIsSpectrumDeckOpen(false);
            }
          }}
          selectedTimelineClip={selectedTimelineClip}
          trackControlsPlacement={trackControlsPlacement}
          onToggleTrackControlsPlacement={() =>
            setTrackControlsPlacement((prev) => (prev === 'timeline' ? 'bottom' : 'timeline'))
          }
          isMixerFloating={isMixerFloating}
          onToggleMixerFloating={() => setIsMixerFloating((prev) => !prev)}
          isMixerMinimized={isMixerMinimized}
          onToggleMixerMinimized={() => setIsMixerMinimized((prev) => !prev)}
          onSplitTrackByChannel={handleSplitTrackByChannel}
          onAutoRouteTrackMixer={handleAutoRouteTrackMixer}
          isMasterSelected={isMasterSelected}
          onSelectMaster={() => handleOpenSpectrumAnalyzer('master')}
          masterVolume={project.masterVolume}
          onMasterVolumeChange={handleMasterVolumeLiveChange}
          onCreateHarmonyTracks={handleCreateHarmonyTracks}
          onExtractBlobsToMidiTrack={handleExtractBlobsToMidiTrack}
          onCommitPitchEditorClip={handleCommitPitchEditorClip}
          onOpenAbleEqPro={handleOpenAbleEqPro}
          onOpenAbleCompPro={handleOpenAbleCompPro}
          onAddMidiTrack={handleAddMidiTrack}
          onAddAudioTrack={handleAddAudioTrack}
          onAddReturnTrack={handleAddReturnTrack}
          onInspectTrackFx={handleInspectTrackFx}
          onAddMasterFxToTarget={(targetId, effectId) => {
            if (targetId === 'master') {
              pushUndoSnapshot();
              const newCard = createMasterFxCard(effectId as any);
              setProject((p) => ({
                ...p,
                masterFxChain: [...(p.masterFxChain || []), newCard],
              }));
            } else {
              handleAddMasterFxEffect(effectId as any, targetId, { openDeck: false });
            }
          }}
          onToggleMasterFxCard={(targetId, instanceId) => {
            if (targetId === 'master') {
              setProject((p) => ({
                ...p,
                masterFxChain: (p.masterFxChain || []).map((n) =>
                  n.kind === 'effect' && n.instanceId === instanceId
                    ? { ...n, enabled: !n.enabled }
                    : n
                ),
              }));
            } else {
              setProject((p) => ({
                ...p,
                tracks: p.tracks.map((t) =>
                  t.id === targetId
                    ? {
                        ...t,
                        masterFxChain: (t.masterFxChain || []).map((n) =>
                          n.kind === 'effect' && n.instanceId === instanceId
                            ? { ...n, enabled: !n.enabled }
                            : n
                        ),
                      }
                    : t
                ),
              }));
            }
          }}
          onUpdateMasterFxCardMix={(targetId, instanceId, mix) => {
            if (targetId === 'master') {
              setProject((p) => ({
                ...p,
                masterFxChain: (p.masterFxChain || []).map((n) =>
                  n.kind === 'effect' && n.instanceId === instanceId
                    ? { ...n, mix: Math.max(0, Math.min(100, mix)) }
                    : n
                ),
              }));
            } else {
              setProject((p) => ({
                ...p,
                tracks: p.tracks.map((t) =>
                  t.id === targetId
                    ? {
                        ...t,
                        masterFxChain: (t.masterFxChain || []).map((n) =>
                          n.kind === 'effect' && n.instanceId === instanceId
                            ? { ...n, mix: Math.max(0, Math.min(100, mix)) }
                            : n
                        ),
                      }
                    : t
                ),
              }));
            }
          }}
          onOpenMasterLimiter={() => setIsMasterLimiterOpen(true)}
          vcaGroups={project.vcaGroups}
          vcaGroupsSuspended={project.vcaGroupsSuspended}
          spilledBusId={project.spilledBusId}
          faderFlipBusId={project.faderFlipBusId}
          crossfaderPosition={project.crossfaderPosition}
          mixerViewMatrix={project.mixerViewMatrix}
          mixerSnapshots={project.mixerSnapshots}
          activeMixerSnapshotId={project.activeMixerSnapshotId}
          channelStripPresets={project.channelStripPresets}
          masterControlRoom={project.masterControlRoom}
          selectedTrackIds={selectedTrackIds}
          onUpdateProjectConsole={handleUpdateProjectConsole}
          onAutoRouteTracksSequential={handleAutoRouteTracksSequential}
          onReorderTrackFx={handleReorderTrackFx}
          onCopyFxToTrack={handleCopyFxToTrack}
        />

        {/* Bottom-Right Side-by-Side Spectrum Analyzer (Live alongside Instrument / Piano Roll / Clips) */}
        {isSpectrumDeckOpen && spectrumPlacement === 'bottom-right' && (
          <SpectrumHostOverlay
            mode="bottom-right"
            tracks={project.tracks}
            targetSourceId={resolvedSpectrumSourceId}
            sourceSetting={spectrumTargetSource}
            activeTrackId={activeTrack?.id}
            onChangeTargetSource={setSpectrumTargetSource}
            isPlaying={isPlaying}
            onChangePlacementMode={handleChangeSpectrumPlacement}
            onClose={() => setIsSpectrumDeckOpen(false)}
            bottomRightDims={bottomRightSpectrumDims}
            onChangeBottomRightDims={setBottomRightSpectrumDims}
            ceilingHeight={ceilingSpectrumHeight}
            onChangeCeilingHeight={setCeilingSpectrumHeight}
            floatingRect={floatingSpectrumRect}
            onChangeFloatingRect={setFloatingSpectrumRect}
          />
        )}
      </div>

      {/* Freely Movable & 8-Way Resizable Floating Spectrum Analyzer Window */}
      {isSpectrumDeckOpen && spectrumPlacement === 'floating' && (
        <SpectrumHostOverlay
          mode="floating"
          tracks={project.tracks}
          targetSourceId={resolvedSpectrumSourceId}
          sourceSetting={spectrumTargetSource}
          activeTrackId={activeTrack?.id}
          onChangeTargetSource={setSpectrumTargetSource}
          isPlaying={isPlaying}
          onChangePlacementMode={handleChangeSpectrumPlacement}
          onClose={() => setIsSpectrumDeckOpen(false)}
          bottomRightDims={bottomRightSpectrumDims}
          onChangeBottomRightDims={setBottomRightSpectrumDims}
          ceilingHeight={ceilingSpectrumHeight}
          onChangeCeilingHeight={setCeilingSpectrumHeight}
          floatingRect={floatingSpectrumRect}
          onChangeFloatingRect={setFloatingSpectrumRect}
        />
      )}

      {/* Non-Blocking Decode Error Toast */}
      {appErrorNotice && (
        <div
          role="alert"
          data-testid="app-error-toast"
          className="fixed bottom-4 left-4 z-[95] flex items-center gap-3 px-3 py-2 rounded-lg bg-[#231214]/95 border border-rose-500/45 text-rose-100 text-[11px] font-mono shadow-2xl backdrop-blur-md"
        >
          <span>{appErrorNotice}</span>
          <button
            type="button"
            onClick={() => setAppErrorNotice(null)}
            className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[10px] cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Audio Rendering & WAV Export Modal */}
      <AudioExporter
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        project={project}
      />

      {/* External MIDI & Custom Controller Mapping Studio */}
      <MidiSettingsModal
        isOpen={isMidiModalOpen}
        onClose={() => setIsMidiModalOpen(false)}
        devices={midiDevices}
        mappings={midiMappings}
        isLearning={isMidiLearning}
        learningTarget={learningTarget}
        onStartLearning={(target, trkIdx, pIdx) => midiManager.startLearning(target, trkIdx, pIdx)}
        onCancelLearning={() => midiManager.cancelLearning()}
        onDeleteMapping={(id) => midiManager.deleteMapping(id)}
        onClearAll={() => midiManager.clearAllMappings()}
        onLoadPreset={(preset) => midiManager.loadPreset(preset)}
        lastActivity={lastMidiActivity}
        trackCount={project.tracks.length}
        onTriggerTestNote={() => {
          audioEngine.initContext();
          const trk = activeTrackRef.current;
          if (trk) {
            audioEngine.noteOn(60, 110, trk);
            setTimeout(() => audioEngine.noteOff(60, trk.id), 250);
          }
        }}
      />

      {/* Hardware Audio Driver & Studio Preferences Console */}
      <AudioSettingsModal
        isOpen={isAudioSettingsModalOpen}
        onClose={() => setIsAudioSettingsModalOpen(false)}
        settings={audioSettings}
        onUpdateSettings={(newPartial) =>
          setAudioSettings((prev) => mergeAudioSettingsState(prev, newPartial))
        }
        onApplyConfig={() => {
          if (audioSettings.driver === 'asio4all') {
            if (typeof window !== 'undefined' && (window as unknown as { require?: (mod: string) => { ipcRenderer?: any } }).require) {
              try {
                const electron = (window as unknown as { require: (mod: string) => { ipcRenderer: any } }).require('electron');
                void electron.ipcRenderer.invoke('asio:start', {
                  bufferSize: audioSettings.bufferSize,
                  sampleRate: audioSettings.sampleRate,
                });
              } catch {
                // ignore
              }
            }
          }
          audioEngine.recreateContextWithConfig(audioSettings.sampleRate);
        }}
        dawThemeId={dawThemeId}
        onChangeDawTheme={setDawThemeId}
        colorMode={colorMode}
        onChangeColorMode={setColorMode}
        glassBlend={glassBlend}
        onChangeGlassBlend={setGlassBlend}
        globalGlowEnabled={globalGlowEnabled}
        onSetGlobalGlow={setGlobalGlowEnabled}
        globalGlowLevel={globalGlowLevel}
        onChangeGlobalGlowLevel={setGlobalGlowLevel}
        displaySettings={displaySettings}
        onChangeDisplaySettings={setDisplaySettings}
        autoSaveIntervalSec={autoSaveIntervalSec}
        onChangeAutoSaveInterval={setAutoSaveIntervalSec}
        onSaveProjectNow={handleSaveProjectNow}
        onExportProjectFile={handleExportProjectFile}
        autoHidePanels={autoHidePanels}
        onToggleAutoHidePanels={handleToggleAutoHidePanels}
        trackControlsPlacement={trackControlsPlacement}
        onToggleTrackControlsPlacement={() =>
          setTrackControlsPlacement((prev) => (prev === 'timeline' ? 'bottom' : 'timeline'))
        }
        onOpenMidiSettings={() => setIsMidiModalOpen(true)}
        midiDevicesCount={midiDevices.length}
        onPlayTestTone={() => void audioEngine.playTestTone()}
      />

      {/* Floating CLAP / VST3 Plugin Wrapper Window */}
      <VstPluginWindow
        instance={activeVstModal?.instance || null}
        trackId={activeVstModal?.trackId}
        trackName={activeVstModal?.trackName || ''}
        tracks={project.tracks}
        sampleRate={audioSettings.sampleRate}
        isOpen={Boolean(activeVstModal)}
        onClose={handleCloseVstWindow}
        onUpdateParameters={handleUpdateVstParameters}
        onUpdateInstance={handleUpdateVstInstance}
        onReloadCrashed={handleReloadCrashedVst}
        onAutomateParameter={handleAutomateVstParameter}
        onAuditionNote={(pitch) => {
          audioEngine.initContext();
          const trk = activeTrackRef.current;
          if (trk) {
            audioEngine.noteOn(pitch, 100, trk);
            setTimeout(() => audioEngine.noteOff(pitch, trk.id), 250);
          }
          if (activeVstModal?.instance) {
            const targetId =
              activeVstModal.instance.nativeInstanceId || activeVstModal.instance.instanceId;
            const bridge = NativeVstBridge.getInstance();
            void bridge.auditionNativeNote(targetId, pitch, 100, true);
            setTimeout(() => {
              void bridge.auditionNativeNote(targetId, pitch, 0, false);
            }, 250);
          }
        }}
        onOpenAbleEqProForTrack={(trkId) => handleOpenAbleEqPro(trkId)}
      />

      {/* Welcome & Inspiring Quote Overlay on New Project Open */}
      <DawWelcomeOverlay
        isOpen={isWelcomeOpen}
        quoteIndex={welcomeQuoteIndex}
        onShuffleQuote={() =>
          setWelcomeQuoteIndex((idx) => (idx + 1) % STUDIO_INSPIRATION_QUOTES.length)
        }
        onStartCreating={() => setIsWelcomeOpen(false)}
        onOpenTutorial={() => {
          setIsWelcomeOpen(false);
          setTutorialInitialMode('flashcards');
          setIsTutorialOpen(true);
        }}
        onOpenFirstSongGuide={() => {
          setIsWelcomeOpen(false);
          setTutorialInitialMode('first-song');
          setIsTutorialOpen(true);
        }}
        onAddMidiTrack={handleAddMidiTrack}
      />

      {/* Interactive Studio Flashcards & 1st Song Guide */}
      <DawTutorialFlashcardsModal
        isOpen={isTutorialOpen}
        initialGuideMode={tutorialInitialMode}
        onClose={() => setIsTutorialOpen(false)}
        onStartCreating={() => setIsWelcomeOpen(false)}
      />

      {/* Built-in Dual-Stage Master Limiter & Soft Clipper Modal */}
      {isMasterLimiterOpen && (
        <MasterDynamicsModal
          dynamics={project.masterDynamics || createDefaultMasterDynamics()}
          onChange={(nextDynamics: MasterLimiterClipperState) =>
            setProject((p) => ({ ...p, masterDynamics: nextDynamics }))
          }
          onClose={() => setIsMasterLimiterOpen(false)}
        />
      )}

      {/* Non-Blocking Smart-Warp Prompt Toast when a loop is dropped */}
      {smartWarpPrompt && (
        <div
          data-testid="smart-warp-toast"
          className="fixed bottom-4 right-4 z-[90] flex items-center gap-2.5 px-3 py-2 rounded-lg bg-[#111915]/95 border border-[#57d99f]/50 shadow-2xl text-[11px] text-[#e6ece9] backdrop-blur-md"
        >
          <div>
            <div className="font-bold text-[#57d99f]">
              Loop Detected ({Math.round(smartWarpPrompt.detectedBpm)} BPM)
            </div>
            <div className="text-[10px] text-[#9eb0a6] max-w-[240px] truncate">
              {smartWarpPrompt.clipName}
            </div>
          </div>
          <button
            type="button"
            data-testid="smart-warp-confirm-btn"
            onClick={() => {
              const target = smartWarpPrompt;
              const defaultAlgo = audioSettings.warping?.defaultWarpAlgorithm ?? 'transient';
              const trk = projectRef.current.tracks.find((t) => t.id === target.trackId);
              if (trk) {
                const updated = getTrackAudioClips(trk).map((c) => {
                  if (c.id !== target.clipId) return c;
                  const srcBpm = c.sourceBpm ?? c.detectedBpm ?? target.detectedBpm;
                  const sec = trk.sampleDurationSeconds || 4;
                  return {
                    ...c,
                    sourceBpm: srcBpm,
                    warpToProjectBpm: true,
                    warpAlgorithm: defaultAlgo,
                    durationBeats: computeWarpedClipDurationBeats({
                      rawDurationSeconds: sec,
                      trimStart: c.trimStart,
                      trimEnd: c.trimEnd,
                      sourceBpm: srcBpm,
                      projectBpm: projectRef.current.bpm,
                      warpToProjectBpm: true,
                    }),
                  };
                });
                handleUpdateTrack(trk.id, buildAudioClipUpdates(updated));
              }
              setSmartWarpPrompt(null);
            }}
            className="px-2.5 py-1 rounded bg-[#57d99f] hover:bg-[#6ae4ae] text-[#09120e] font-bold text-[10px] cursor-pointer"
          >
            Warp & Sync ({Math.round(project.bpm)} BPM)
          </button>
          <button
            type="button"
            data-testid="smart-warp-dismiss-btn"
            onClick={() => setSmartWarpPrompt(null)}
            className="px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-[#9eb0a6] text-[10px] cursor-pointer"
          >
            Keep Raw
          </button>
        </div>
      )}

      {/* Translucent Compact Hover HUD Pill */}
      <CompactHudPill />

      {/* Quick Command Palette (Ctrl/Cmd + K) */}
      <CommandPaletteModal
        isOpen={isCommandPaletteOpen}
        actions={commandPaletteActions}
        onClose={() => setIsCommandPaletteOpen(false)}
      />

      {/* Undo History & Timeline Snapshots Drawer */}
      <HistorySnapshotsDrawer
        isOpen={isHistoryDrawerOpen}
        historyEntries={labeledHistoryEntries}
        snapshots={namedSnapshots}
        onClose={() => setIsHistoryDrawerOpen(false)}
        onRestoreHistoryIndex={(idx) => {
          const entry = labeledHistoryEntries[idx];
          if (entry) {
            handleRestoreProjectSnapshot(entry.project);
            setIsHistoryDrawerOpen(false);
          }
        }}
        onCreateSnapshot={handleCreateNamedSnapshot}
        onRestoreSnapshot={(snapId) => {
          const snap = namedSnapshots.find((s) => s.id === snapId);
          if (snap) {
            handleRestoreProjectSnapshot(snap.project);
            setIsHistoryDrawerOpen(false);
          }
        }}
        onDeleteSnapshot={(snapId) =>
          setNamedSnapshots((prev) => prev.filter((s) => s.id !== snapId))
        }
      />
    </div>
  );
}
