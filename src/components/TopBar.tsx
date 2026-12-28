/**
 * AbleMini Pi Audio OS - Top Bar
 * Matches the Mint-Mocha Ableton Live 12 arrangement header exactly
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  Play,
  Pause,
  Square,
  Circle,
  Repeat,
  Download,
  Plus,
  Zap,
  Undo2,
  Redo2,
  Save,
  FolderOpen,
  Clock,
  Settings,
  Palette,
  BookOpen,
  ShieldCheck,
  EyeOff,
  Command,
  History,
  VolumeX,
} from 'lucide-react';
import type { WorkspacePresetId } from '../utils/workspaceManager';
import type { AutomationRecordMode } from '../types/daw';
import { WebMidiDevice, MidiActivityEvent } from '../utils/midiManager';
import {
  clampTapBpm,
  createInitialTapTempoState,
  getTapBeatIntervalMs,
  recordTapTempo,
  TAP_TEMPO_TIMEOUT_MS,
} from '../utils/tapTempo';
import {
  DawColorMode,
  DawDisplaySettings,
  DawThemeId,
  DEFAULT_COLOR_MODE,
  DEFAULT_DAW_THEME_ID,
  DEFAULT_DISPLAY_SETTINGS,
  DEFAULT_GLASS_BLEND,
  DEFAULT_GLOBAL_GLOW,
  DEFAULT_GLOBAL_GLOW_LEVEL,
  DEFAULT_HIGH_CONTRAST,
  DEFAULT_HIGH_CONTRAST_LEVEL,
  getDawThemeById,
} from '../utils/dawTheme';
import { DawThemePopover } from './DawThemePopover';
import { LiveTransportCounter } from './LiveEngineMeters';
import { MasterOutputMonitor } from './MasterOutputMonitor';

interface TopBarProps {
  bpm: number;
  onBpmChange: (bpm: number) => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onPause?: () => void;
  onStop: () => void;
  isRecording: boolean;
  onToggleRecord: () => void;
  isLooping: boolean;
  onToggleLoop: () => void;
  isMetronomeOn: boolean;
  onToggleMetronome: () => void;
  barNumber?: number;
  quarterBeat?: number;
  sixteenth?: number;
  onRenderWav: () => void;
  onAddTrack: (type: 'midi' | 'audio') => void;
  // External Hardware MIDI & MIDI Learn
  midiDevices?: WebMidiDevice[];
  isMidiActive?: boolean;
  isMidiLearning?: boolean;
  onToggleMidiLearn?: () => void;
  onOpenMidiSettings?: () => void;
  onOpenAudioSettings?: () => void;
  lastMidiActivity?: MidiActivityEvent | null;
  // Undo / Redo & Best-in-class Auto-Save
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  autoSaveStatus?: { enabled: boolean; lastSavedText: string; intervalSec: number };
  onChangeAutoSaveInterval?: (sec: number) => void;
  onSaveProjectNow?: () => void;
  onExportProjectFile?: () => void;
  onImportProjectFile?: (file: File) => void;
  onNewBlankProject?: () => void;
  // Whole-DAW Theme, Color Mode, Apple Translucent Liquid Glass, Contrast & Display Density
  dawThemeId?: DawThemeId;
  onChangeDawTheme?: (id: DawThemeId) => void;
  colorMode?: DawColorMode;
  onChangeColorMode?: (mode: DawColorMode) => void;
  glassBlend?: number;
  onChangeGlassBlend?: (blend: number) => void;
  allTracksSolidMatte?: boolean;
  onSetAllTracksSolidMatte?: (solidMatte: boolean) => void;
  highContrast?: boolean;
  highContrastLevel?: number;
  onToggleHighContrast?: () => void;
  onSetHighContrast?: (enabled: boolean) => void;
  onChangeHighContrastLevel?: (level: number) => void;
  globalGlowEnabled?: boolean;
  globalGlowLevel?: number;
  onToggleGlobalGlow?: () => void;
  onSetGlobalGlow?: (enabled: boolean) => void;
  onChangeGlobalGlowLevel?: (level: number) => void;
  displaySettings?: DawDisplaySettings;
  onChangeDisplaySettings?: (next: DawDisplaySettings) => void;
  // Built-in Spectrum Analyzer & Automation / Universal Macros / Master Limiter
  isSpectrumOpen?: boolean;
  onOpenSpectrumAnalyzer?: (target?: 'master' | string) => void;
  automationVisible?: boolean;
  onToggleAutomation?: () => void;
  automationRecordMode?: AutomationRecordMode;
  onChangeAutomationRecordMode?: (mode: AutomationRecordMode) => void;
  isUniversalKnobsOpen?: boolean;
  onToggleUniversalKnobs?: () => void;
  onOpenMasterLimiter?: () => void;
  onAddSequencerTrack?: () => void;
  // Studio Welcome & 36-Card Flashcard Guide
  onOpenTutorial?: () => void;
  onOpenWelcome?: () => void;
  // Workspace Ergonomics: Auto-Hide, Focus Mode, Presets, Command Palette & History
  autoHidePanels?: boolean;
  onToggleAutoHidePanels?: () => void;
  isFocusMode?: boolean;
  onToggleFocusMode?: () => void;
  activeWorkspacePreset?: WorkspacePresetId;
  onSelectWorkspacePreset?: (presetId: WorkspacePresetId) => void;
  onOpenCommandPalette?: () => void;
  onOpenHistoryDrawer?: () => void;
  undoHistoryCount?: number;
  snapshotCount?: number;
  onKillLingeringTails?: () => void;
  isMixerOpen?: boolean;
  isMixerFloating?: boolean;
  onToggleMixer?: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  bpm,
  onBpmChange,
  isPlaying,
  onTogglePlay,
  onPause,
  onStop,
  isRecording,
  onToggleRecord,
  isLooping,
  onToggleLoop,
  isMetronomeOn,
  onToggleMetronome,
  barNumber: _barNumber = 1,
  quarterBeat: _quarterBeat = 1,
  sixteenth: _sixteenth = 1,
  onRenderWav,
  onAddTrack,
  midiDevices,
  isMidiActive,
  isMidiLearning,
  onToggleMidiLearn,
  onOpenMidiSettings,
  onOpenAudioSettings,
  lastMidiActivity,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  autoSaveStatus = { enabled: true, lastSavedText: 'Just now', intervalSec: 30 },
  onChangeAutoSaveInterval,
  onSaveProjectNow,
  onExportProjectFile,
  onImportProjectFile,
  onNewBlankProject,
  dawThemeId = DEFAULT_DAW_THEME_ID,
  onChangeDawTheme,
  colorMode = DEFAULT_COLOR_MODE,
  onChangeColorMode,
  glassBlend = DEFAULT_GLASS_BLEND,
  onChangeGlassBlend,
  allTracksSolidMatte = false,
  onSetAllTracksSolidMatte,
  highContrast = DEFAULT_HIGH_CONTRAST,
  highContrastLevel = DEFAULT_HIGH_CONTRAST_LEVEL,
  onToggleHighContrast,
  onSetHighContrast,
  onChangeHighContrastLevel,
  globalGlowEnabled = DEFAULT_GLOBAL_GLOW,
  globalGlowLevel = DEFAULT_GLOBAL_GLOW_LEVEL,
  onToggleGlobalGlow,
  onSetGlobalGlow,
  onChangeGlobalGlowLevel,
  displaySettings = DEFAULT_DISPLAY_SETTINGS,
  onChangeDisplaySettings,
  isSpectrumOpen: _isSpectrumOpen = false,
  onOpenSpectrumAnalyzer: _onOpenSpectrumAnalyzer,
  automationVisible = false,
  onToggleAutomation,
  automationRecordMode = 'off',
  onChangeAutomationRecordMode,
  isUniversalKnobsOpen: _isUniversalKnobsOpen = false,
  onToggleUniversalKnobs: _onToggleUniversalKnobs,
  onOpenMasterLimiter,
  onAddSequencerTrack,
  onOpenTutorial,
  onOpenWelcome,
  autoHidePanels = false,
  onToggleAutoHidePanels,
  isFocusMode: _isFocusMode = false,
  onToggleFocusMode: _onToggleFocusMode,
  activeWorkspacePreset: _activeWorkspacePreset = 'compose',
  onSelectWorkspacePreset: _onSelectWorkspacePreset,
  onOpenCommandPalette,
  onOpenHistoryDrawer,
  undoHistoryCount = 0,
  snapshotCount = 0,
  onKillLingeringTails,
  isMixerOpen: _isMixerOpen = false,
  isMixerFloating: _isMixerFloating = false,
  onToggleMixer: _onToggleMixer,
}) => {
  const [isAutoSaveOpen, setIsAutoSaveOpen] = useState<boolean>(false);
  const [isThemeMenuOpen, setIsThemeMenuOpen] = useState<boolean>(false);
  const [themeAnchorRect, setThemeAnchorRect] = useState<DOMRect | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const themeButtonRef = useRef<HTMLButtonElement | null>(null);
  const tapStateRef = useRef(createInitialTapTempoState());
  const tapResetTimerRef = useRef<number | null>(null);
  const tapFlashTimerRef = useRef<number | null>(null);
  const [tapCount, setTapCount] = useState<number>(0);
  const [tapConfidence, setTapConfidence] = useState<'waiting' | 'locking' | 'locked'>('waiting');
  const [isTapFlashing, setIsTapFlashing] = useState<boolean>(false);
  const [beatPulseOn, setBeatPulseOn] = useState<boolean>(false);
  const [isEditingBpm, setIsEditingBpm] = useState<boolean>(false);
  const [bpmDraft, setBpmDraft] = useState<string>(() => bpm.toFixed(1));

  useEffect(() => {
    if (!isEditingBpm) {
      setBpmDraft(bpm.toFixed(1));
    }
  }, [bpm, isEditingBpm]);

  useEffect(() => {
    return () => {
      if (tapResetTimerRef.current !== null) window.clearTimeout(tapResetTimerRef.current);
      if (tapFlashTimerRef.current !== null) window.clearTimeout(tapFlashTimerRef.current);
    };
  }, []);

  // Visual beat-pulse LED synced to tapped/project BPM
  useEffect(() => {
    if (!isPlaying && tapCount === 0) {
      setBeatPulseOn(false);
      return;
    }
    const intervalMs = Math.max(200, getTapBeatIntervalMs(bpm));
    let offTimer: number | null = null;
    const pulse = () => {
      setBeatPulseOn(true);
      if (offTimer !== null) window.clearTimeout(offTimer);
      offTimer = window.setTimeout(() => setBeatPulseOn(false), Math.min(130, intervalMs * 0.35));
    };
    pulse();
    const id = window.setInterval(pulse, intervalMs);
    return () => {
      window.clearInterval(id);
      if (offTimer !== null) window.clearTimeout(offTimer);
    };
  }, [bpm, isPlaying, tapCount]);

  const resetTapSession = () => {
    tapStateRef.current = createInitialTapTempoState();
    setTapCount(0);
    setTapConfidence('waiting');
    if (tapResetTimerRef.current !== null) window.clearTimeout(tapResetTimerRef.current);
  };

  const handleTapTempo = (e?: React.MouseEvent) => {
    if (e?.shiftKey) {
      resetTapSession();
      return;
    }
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const res = recordTapTempo(tapStateRef.current, now);
    tapStateRef.current = res.nextState;
    setTapCount(res.tapCount);
    setTapConfidence(res.confidence);

    setIsTapFlashing(true);
    if (tapFlashTimerRef.current !== null) window.clearTimeout(tapFlashTimerRef.current);
    tapFlashTimerRef.current = window.setTimeout(() => setIsTapFlashing(false), 140);

    if (tapResetTimerRef.current !== null) window.clearTimeout(tapResetTimerRef.current);
    tapResetTimerRef.current = window.setTimeout(() => {
      tapStateRef.current = createInitialTapTempoState();
      setTapCount(0);
      setTapConfidence('waiting');
    }, TAP_TEMPO_TIMEOUT_MS);

    if (res.bpm !== null) {
      onBpmChange(res.bpm);
    }
  };

  // Global Alt+T shortcut for hands-free pro tap tempo without interfering with piano keyboard
  const handleTapRef = useRef(handleTapTempo);
  handleTapRef.current = handleTapTempo;
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 't' || e.key === 'T' || e.code === 'KeyT')) {
        const el = e.target as HTMLElement | null;
        if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT')) return;
        e.preventDefault();
        handleTapRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const activeTheme = getDawThemeById(dawThemeId);

  const handleToggleThemePopover = () => {
    if (isThemeMenuOpen) {
      setIsThemeMenuOpen(false);
      return;
    }
    if (themeButtonRef.current) {
      setThemeAnchorRect(themeButtonRef.current.getBoundingClientRect());
    }
    setIsThemeMenuOpen(true);
  };

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && onImportProjectFile) {
      onImportProjectFile(file);
    }
    if (e.target) e.target.value = '';
  };

  return (
    <header className="flex flex-col liquid-glass-topbar border-b border-[var(--daw-border)] select-none text-[var(--daw-text)] shrink-0 z-40">
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileSelected}
        accept=".ablemini,.json"
        className="hidden"
      />

      {/* Row 1: App Menu Bar — Logically Grouped Frosted Header Strip */}
      <div className="flex items-center justify-between gap-2 px-3 h-8 bg-black/[0.16] border-b border-white/[0.06] text-xs overflow-visible">
        {/* LEFT GROUP: Brand · Menus · History Quick Actions */}
        <div className="flex items-center gap-2.5 min-w-0 shrink-0">
          {/* Studio Brand Mark */}
          <div className="flex items-center gap-1.5 pr-1 cursor-pointer shrink-0">
            <span className="text-[var(--daw-accent)] font-black text-[13px] tracking-tighter leading-none">///</span>
            <span className="font-bold text-[11.5px] text-[var(--daw-accent)] tracking-tight leading-none">AbleMini</span>
          </div>

          <span className="h-3.5 w-px bg-white/[0.1] shrink-0" aria-hidden="true" />

          {/* App Menus */}
          <nav className="flex items-center gap-0.5 text-[11px] font-medium text-[var(--daw-text-muted)]" aria-label="Application menu">
            {/* File Menu */}
            <div className="relative group cursor-pointer">
              <span className="px-2 py-0.5 rounded-[5px] hover:bg-white/[0.08] hover:text-[var(--daw-text)] transition-colors flex items-center gap-0.5">
                File
              </span>
              <div className="hidden group-hover:flex flex-col absolute top-full left-0 pt-1 z-50">
                <div className="flex flex-col bg-[var(--daw-surface-elevated)]/95 backdrop-blur-xl border border-[var(--daw-border-strong)] rounded-[8px] shadow-2xl py-1 w-52 text-[11px] text-[var(--daw-text)]">
                  <button
                    type="button"
                    onClick={onNewBlankProject}
                    className="px-2.5 py-1.5 text-left hover:bg-[var(--daw-accent)] hover:text-[var(--daw-accent-ink)] flex items-center justify-between text-[var(--daw-accent)] transition-colors cursor-pointer"
                    title="Reset to clean blank project (tracks: [])"
                  >
                    <span className="flex items-center gap-1.5"><Plus className="w-3 h-3" /> New Blank Project</span>
                    <span className="text-[9px] opacity-70">Clean</span>
                  </button>
                  {onOpenWelcome && (
                    <button
                      type="button"
                      onClick={onOpenWelcome}
                      className="px-2.5 py-1.5 text-left hover:bg-[var(--daw-accent)] hover:text-[var(--daw-accent-ink)] flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <BookOpen className="w-3 h-3" />
                      <span>Welcome & Studio Guide</span>
                    </button>
                  )}
                  <div className="h-px bg-white/[0.08] my-1 mx-2" />
                  <button
                    type="button"
                    onClick={onSaveProjectNow}
                    className="px-2.5 py-1.5 text-left hover:bg-[var(--daw-accent)] hover:text-[var(--daw-accent-ink)] flex items-center justify-between transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5"><Save className="w-3 h-3" /> Save Project</span>
                    <span className="text-[9px] font-mono opacity-65">Ctrl+S</span>
                  </button>
                  <button
                    type="button"
                    onClick={onExportProjectFile}
                    className="px-2.5 py-1.5 text-left hover:bg-[var(--daw-accent)] hover:text-[var(--daw-accent-ink)] flex items-center justify-between transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5"><Save className="w-3 h-3" /> Export (.ablemini)</span>
                    <span className="text-[9px] font-mono opacity-65">Native</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-2.5 py-1.5 text-left hover:bg-[var(--daw-accent)] hover:text-[var(--daw-accent-ink)] flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <FolderOpen className="w-3 h-3" />
                    <span>Open Project File...</span>
                  </button>
                  <div className="h-px bg-white/[0.08] my-1 mx-2" />
                  <button
                    type="button"
                    onClick={onRenderWav}
                    className="px-2.5 py-1.5 text-left hover:bg-[var(--daw-accent)] hover:text-[var(--daw-accent-ink)] flex items-center gap-1.5 text-[var(--daw-accent)] transition-colors cursor-pointer"
                  >
                    <Download className="w-3 h-3" />
                    <span>Render Audio (WAV)...</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Edit Menu */}
            <div className="relative group cursor-pointer">
              <span className="px-2 py-0.5 rounded-[5px] hover:bg-white/[0.08] hover:text-[var(--daw-text)] transition-colors flex items-center gap-0.5">
                Edit
              </span>
              <div className="hidden group-hover:flex flex-col absolute top-full left-0 pt-1 z-50">
                <div className="flex flex-col bg-[var(--daw-surface-elevated)]/95 backdrop-blur-xl border border-[var(--daw-border-strong)] rounded-[8px] shadow-2xl py-1 w-44 text-[11px] text-[var(--daw-text)]">
                  <button
                    type="button"
                    onClick={onUndo}
                    disabled={!canUndo}
                    className="px-2.5 py-1.5 text-left hover:bg-[var(--daw-accent)] hover:text-[var(--daw-accent-ink)] disabled:opacity-35 flex items-center justify-between transition-colors cursor-pointer disabled:cursor-default"
                  >
                    <span className="flex items-center gap-1.5"><Undo2 className="w-3 h-3" /> Undo</span>
                    <span className="text-[9px] font-mono opacity-65">Ctrl+Z</span>
                  </button>
                  <button
                    type="button"
                    onClick={onRedo}
                    disabled={!canRedo}
                    className="px-2.5 py-1.5 text-left hover:bg-[var(--daw-accent)] hover:text-[var(--daw-accent-ink)] disabled:opacity-35 flex items-center justify-between transition-colors cursor-pointer disabled:cursor-default"
                  >
                    <span className="flex items-center gap-1.5"><Redo2 className="w-3 h-3" /> Redo</span>
                    <span className="text-[9px] font-mono opacity-65">Ctrl+Y</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Create Menu */}
            <div className="relative group cursor-pointer">
              <span className="px-2 py-0.5 rounded-[5px] hover:bg-white/[0.08] hover:text-[var(--daw-text)] transition-colors flex items-center gap-0.5">
                Create
              </span>
              <div className="hidden group-hover:flex flex-col absolute top-full left-0 pt-1 z-50">
                <div className="flex flex-col bg-[var(--daw-surface-elevated)]/95 backdrop-blur-xl border border-[var(--daw-border-strong)] rounded-[8px] shadow-2xl py-1 w-48 text-[11px] text-[var(--daw-text)]">
                  <button
                    type="button"
                    onClick={() => onAddTrack('midi')}
                    className="px-2.5 py-1.5 text-left hover:bg-[var(--daw-accent)] hover:text-[var(--daw-accent-ink)] flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Insert MIDI Track</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onAddTrack('audio')}
                    className="px-2.5 py-1.5 text-left hover:bg-[var(--daw-accent)] hover:text-[var(--daw-accent-ink)] flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Insert Audio Track</span>
                  </button>
                  {onAddSequencerTrack && (
                    <button
                      type="button"
                      onClick={onAddSequencerTrack}
                      className="px-2.5 py-1.5 text-left hover:bg-[var(--daw-accent)] hover:text-[var(--daw-accent-ink)] flex items-center gap-1.5 text-[var(--daw-accent)] transition-colors cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Insert Sequencer Track</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </nav>

          {/* Compact Undo / Redo Capsule */}
          <div className="flex items-center gap-0.5 p-[2px] rounded-[6px] bg-white/[0.035] border border-white/[0.07] shrink-0">
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              className="w-[20px] h-[18px] rounded-[4px] flex items-center justify-center hover:bg-white/[0.1] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] disabled:opacity-28 disabled:hover:bg-transparent transition-colors cursor-pointer disabled:cursor-default"
              title="Undo (Ctrl+Z)"
              aria-label="Undo"
            >
              <Undo2 className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              className="w-[20px] h-[18px] rounded-[4px] flex items-center justify-center hover:bg-white/[0.1] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] disabled:opacity-28 disabled:hover:bg-transparent transition-colors cursor-pointer disabled:cursor-default"
              title="Redo (Ctrl+Y / Ctrl+Shift+Z)"
              aria-label="Redo"
            >
              <Redo2 className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* RIGHT GROUP: 4 Logical Sculpted Capsules — [Workspace & Theme] · [MIDI & Audio] · [Auto-Save] · [Render] */}
        <div className="flex items-center gap-1.5 relative min-w-0 shrink">
          {/* Capsule 1: Workspace Tools & Appearance */}
          <div
            className={`flex items-center gap-0.5 px-[3px] h-[24px] rounded-full border shrink-0 transition-colors ${
              colorMode === 'light'
                ? 'bg-black/[0.045] border-black/14 shadow-[inset_0_1px_2px_rgba(19,32,26,0.06)]'
                : 'bg-black/30 border-black/45 shadow-[inset_0_1px_2px_rgba(0,0,0,0.38)]'
            }`}
          >
            {onToggleAutoHidePanels && (
              <button
                type="button"
                data-testid="topbar-autohide-btn"
                aria-pressed={autoHidePanels}
                onClick={onToggleAutoHidePanels}
                className={`flex items-center gap-1 px-2 h-[18px] rounded-full text-[10px] font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                  autoHidePanels
                    ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] shadow-[0_0_8px_color-mix(in_srgb,var(--daw-accent)_38%,transparent)]'
                    : 'text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] hover:bg-[var(--daw-control-hover-bg)]'
                }`}
                title="Auto-Hide Side Browser, Track Controls & Bottom Deck (Hover near edges to wake, stays open during dwell)"
              >
                <EyeOff className="w-3 h-3" />
                <span className="hidden xl:inline">Auto-Hide</span>
              </button>
            )}
            {onOpenHistoryDrawer && (
              <button
                type="button"
                data-testid="topbar-history-btn"
                onClick={onOpenHistoryDrawer}
                className="flex items-center gap-1 px-2 h-[18px] rounded-full text-[10px] font-medium text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] hover:bg-[var(--daw-control-hover-bg)] transition-all cursor-pointer whitespace-nowrap shrink-0"
                title="Undo History & Timeline Snapshots"
              >
                <History className="w-3 h-3 text-[var(--daw-accent)]" />
                <span className="hidden lg:inline">History</span>
                {(snapshotCount > 0 || undoHistoryCount > 0) && (
                  <span className="min-w-[14px] h-[13px] px-1 rounded-full bg-[var(--daw-accent-soft)] text-[8.5px] font-mono font-bold text-[var(--daw-accent)] flex items-center justify-center tabular-nums">
                    {snapshotCount > 0 ? snapshotCount : undoHistoryCount}
                  </span>
                )}
              </button>
            )}
            {onOpenCommandPalette && (
              <button
                type="button"
                data-testid="topbar-command-palette-btn"
                onClick={onOpenCommandPalette}
                className="flex items-center gap-1 px-2 h-[18px] rounded-full text-[10px] font-medium text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] hover:bg-[var(--daw-control-hover-bg)] transition-all cursor-pointer whitespace-nowrap shrink-0"
                title="Open Quick Command Palette (Ctrl/Cmd + K)"
              >
                <Command className="w-3 h-3 text-[var(--daw-accent)]" />
                <span className="hidden 2xl:inline">Palette</span>
                <span className="text-[8.5px] font-mono opacity-65 tracking-tight">⌘K</span>
              </button>
            )}
            {onOpenTutorial && (
              <button
                type="button"
                data-testid="topbar-tutorial-btn"
                onClick={onOpenTutorial}
                className="flex items-center gap-1 px-1.5 h-[18px] rounded-full text-[10px] font-medium text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] hover:bg-[var(--daw-control-hover-bg)] transition-all cursor-pointer whitespace-nowrap shrink-0"
                title="Open 36-Card Interactive Studio Guide"
                aria-label="Studio Guide"
              >
                <BookOpen className="w-3 h-3 text-[var(--daw-accent)]" />
                <span className="hidden 2xl:inline">Guide</span>
              </button>
            )}

            {/* Theme Trigger */}
            <button
              ref={themeButtonRef}
              type="button"
              data-testid="daw-theme-trigger"
              data-daw-theme-trigger="true"
              onClick={handleToggleThemePopover}
              aria-expanded={isThemeMenuOpen}
              className={`relative w-[20px] h-[18px] rounded-full flex items-center justify-center transition-all cursor-pointer shrink-0 ${
                isThemeMenuOpen
                  ? 'bg-[var(--daw-accent-soft)] text-[var(--daw-text)]'
                  : 'hover:bg-[var(--daw-control-hover-bg)] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
              }`}
              title={`Whole-DAW Color Theme & Sunlit Light Mode: ${activeTheme.name}`}
              aria-label="Theme & Display Settings"
            >
              <Palette className="w-3 h-3" style={{ color: activeTheme.accent }} />
              <span
                className="absolute bottom-[1.5px] right-[1.5px] w-1 h-1 rounded-full ring-1 ring-black/50"
                style={{ backgroundColor: activeTheme.accent }}
              />
            </button>
          </div>

          <DawThemePopover
            isOpen={isThemeMenuOpen}
            anchorRect={themeAnchorRect}
            activeThemeId={dawThemeId}
            colorMode={colorMode}
            onChangeColorMode={onChangeColorMode}
            glassBlend={glassBlend}
            onChangeGlassBlend={onChangeGlassBlend}
            allTracksSolidMatte={allTracksSolidMatte}
            onSetAllTracksSolidMatte={onSetAllTracksSolidMatte}
            highContrast={highContrast}
            highContrastLevel={highContrastLevel}
            onToggleHighContrast={onToggleHighContrast}
            onChangeHighContrastLevel={(lvl) => {
              onSetHighContrast?.(true);
              onChangeHighContrastLevel?.(lvl);
            }}
            globalGlowEnabled={globalGlowEnabled}
            globalGlowLevel={globalGlowLevel}
            onToggleGlobalGlow={onToggleGlobalGlow}
            onChangeGlobalGlowLevel={(lvl) => {
              onSetGlobalGlow?.(lvl > 0);
              onChangeGlobalGlowLevel?.(lvl);
            }}
            display={displaySettings}
            onChangeDisplay={onChangeDisplaySettings}
            onSelectTheme={(id) => {
              onChangeDawTheme?.(id);
            }}
            onClose={() => setIsThemeMenuOpen(false)}
          />

          {/* Active MIDI Learn Alert Indicator */}
          {isMidiLearning && (
            <div className="flex items-center gap-1 px-2 h-[24px] rounded-full bg-purple-600/85 border border-purple-400/60 text-purple-50 text-[9.5px] animate-pulse shrink-0 shadow-[0_0_12px_rgba(168,85,247,0.45)]">
              <Zap className="w-2.5 h-2.5 fill-current text-purple-200" />
              <span className="font-bold tracking-wider">LEARN</span>
            </div>
          )}

          {/* Capsule 2: Hardware MIDI & Audio Settings */}
          <div
            className={`flex items-center gap-0.5 px-[3px] h-[24px] rounded-full border shrink-0 transition-colors ${
              colorMode === 'light'
                ? 'bg-black/[0.045] border-black/14 shadow-[inset_0_1px_2px_rgba(19,32,26,0.06)]'
                : 'bg-black/30 border-black/45 shadow-[inset_0_1px_2px_rgba(0,0,0,0.38)]'
            }`}
          >
            <button
              type="button"
              onClick={onOpenMidiSettings}
              className={`flex items-center gap-1.5 px-2 h-[18px] rounded-full text-[10px] font-mono transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                isMidiActive
                  ? 'bg-[var(--daw-accent-soft)] text-[var(--daw-accent)] font-bold'
                  : 'text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] hover:bg-[var(--daw-control-hover-bg)]'
              }`}
              title="External Hardware MIDI Controllers & Zero-Delay Engine (Click to Configure)"
            >
              <span
                className={`w-1.5 h-1.5 rounded-full transition-all shrink-0 ${
                  isMidiActive
                    ? 'bg-[var(--daw-accent)] shadow-[0_0_6px_var(--daw-accent)] scale-110'
                    : midiDevices && midiDevices.length > 0
                    ? 'bg-[var(--daw-accent)]/75'
                    : colorMode === 'light'
                    ? 'bg-black/25'
                    : 'bg-white/25'
                }`}
              />
              <span className="font-semibold tracking-tight">
                {midiDevices && midiDevices.length > 0
                  ? midiDevices[0].name.replace(/launchkey/i, 'Launchkey').substring(0, 12)
                  : 'MIDI In'}
              </span>
              {lastMidiActivity && isMidiActive && (
                <span className="text-[8.5px] text-[var(--daw-accent)] font-mono hidden 2xl:inline tabular-nums opacity-90">
                  {lastMidiActivity.latencyMs}ms
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onToggleMidiLearn}
              className={`flex items-center gap-1 px-2 h-[18px] rounded-full text-[10px] font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                isMidiLearning
                  ? 'bg-purple-600 text-white shadow-[0_0_10px_rgba(168,85,247,0.5)] animate-pulse'
                  : 'text-[var(--daw-text-muted)] hover:text-purple-300 hover:bg-purple-500/15'
              }`}
              title="Toggle MIDI Learn Mode (Assign hardware knobs/faders to any control)"
            >
              <Zap className={`w-2.5 h-2.5 ${isMidiLearning ? 'fill-current text-white' : 'text-purple-400'}`} />
              <span>MIDI</span>
            </button>

            <button
              type="button"
              onClick={onOpenAudioSettings}
              className="w-[20px] h-[18px] rounded-full hover:bg-[var(--daw-control-hover-bg)] text-[var(--daw-text-muted)] hover:text-[var(--daw-accent)] transition-all cursor-pointer flex items-center justify-center shrink-0 group"
              title="Audio Engine & Driver Settings (ASIO, Buffer Size, Sample Rate, Latency)"
              aria-label="Audio Engine Settings"
              data-testid="audio-settings-gear-button"
            >
              <Settings className="w-3 h-3 transition-transform duration-300 group-hover:rotate-45" />
            </button>
          </div>

          {/* Capsule 3: Auto-Save Status & Menu */}
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setIsAutoSaveOpen(!isAutoSaveOpen)}
              className={`flex items-center gap-1.5 px-2.5 h-[24px] rounded-full border text-[10px] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] transition-all whitespace-nowrap cursor-pointer ${
                colorMode === 'light'
                  ? 'bg-black/[0.045] hover:bg-black/[0.08] border-black/14 shadow-[inset_0_1px_2px_rgba(19,32,26,0.06)]'
                  : 'bg-black/30 hover:bg-black/40 border-black/45 shadow-[inset_0_1px_2px_rgba(0,0,0,0.38)]'
              }`}
              title="Click to configure Auto-Save & Standalone project backup"
            >
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  autoSaveStatus.enabled
                    ? 'bg-[var(--daw-accent)] shadow-[0_0_5px_var(--daw-accent)]'
                    : 'bg-stone-500'
                }`}
              />
              <span className="font-medium text-[var(--daw-text-muted)] hidden xl:inline">Saved</span>
              <span className="text-[var(--daw-accent)] font-mono font-semibold tabular-nums">
                {autoSaveStatus.lastSavedText}
              </span>
            </button>

            {isAutoSaveOpen && (
              <div className="absolute right-0 top-full mt-1.5 w-64 bg-[var(--daw-surface-elevated)]/95 backdrop-blur-xl border border-[var(--daw-border-strong)] rounded-[10px] shadow-2xl p-3 z-50 text-xs space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[var(--daw-text)] flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[var(--daw-accent)]" />
                    Auto-Save Engine
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsAutoSaveOpen(false)}
                    className="text-[var(--daw-text-subtle)] hover:text-[var(--daw-text)] cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
                <p className="text-[10px] text-[var(--daw-text-muted)] leading-relaxed">
                  Automatically saves browser state & prepares desktop file backup for standalone Electron exe.
                </p>

                <div className="space-y-1">
                  <label className="text-[10px] font-semibold text-[var(--daw-text-muted)]">Save Interval</label>
                  <div className="grid grid-cols-3 gap-1 text-[10px] font-mono">
                    {[
                      { label: '15s', sec: 15 },
                      { label: '30s', sec: 30 },
                      { label: '1m', sec: 60 },
                      { label: '5m', sec: 300 },
                      { label: 'Off', sec: 0 },
                    ].map((opt) => (
                      <button
                        type="button"
                        key={opt.label}
                        onClick={() => {
                          onChangeAutoSaveInterval?.(opt.sec);
                          setIsAutoSaveOpen(false);
                        }}
                        className={`px-1.5 py-1 rounded-[5px] border text-center cursor-pointer transition-colors ${
                          autoSaveStatus.intervalSec === opt.sec
                            ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] font-bold border-[var(--daw-accent)]'
                            : 'bg-white/[0.04] text-[var(--daw-text-muted)] border-white/[0.08] hover:text-[var(--daw-text)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-2 border-t border-white/[0.08] flex flex-col gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onSaveProjectNow?.();
                      setIsAutoSaveOpen(false);
                    }}
                    className="w-full py-1.5 rounded-[6px] bg-[var(--daw-accent-soft)] hover:bg-[var(--daw-accent)] text-[var(--daw-accent)] hover:text-[var(--daw-accent-ink)] font-semibold text-[11px] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Save className="w-3 h-3" />
                    <span>Save Project Now</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onExportProjectFile?.();
                      setIsAutoSaveOpen(false);
                    }}
                    className="w-full py-1.5 rounded-[6px] bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-[var(--daw-text)] text-[11px] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <FolderOpen className="w-3 h-3 text-[var(--daw-accent)]" />
                    <span>Export Desktop File (.ablemini)</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Primary Action: Sculpted Render Audio Pill */}
          <button
            type="button"
            onClick={onRenderWav}
            className="flex items-center gap-1.5 px-3 h-[24px] rounded-full bg-gradient-to-b from-[color-mix(in_srgb,var(--daw-accent)_22%,transparent)] to-[color-mix(in_srgb,var(--daw-accent)_10%,transparent)] hover:from-[var(--daw-accent)] hover:to-[var(--daw-accent-2)] border border-[color-mix(in_srgb,var(--daw-accent)_38%,transparent)] hover:border-transparent text-[10px] font-bold tracking-wide text-[var(--daw-accent)] hover:text-[var(--daw-accent-ink)] shadow-[0_1px_8px_color-mix(in_srgb,var(--daw-accent)_16%,transparent)] hover:shadow-[0_0_14px_color-mix(in_srgb,var(--daw-accent)_40%,transparent)] transition-all whitespace-nowrap shrink-0 cursor-pointer"
            title="Render and Export Audio to WAV"
          >
            <Download className="w-3 h-3" />
            <span className="hidden lg:inline">Render</span>
            <span className="lg:hidden">WAV</span>
          </button>
        </div>
      </div>

      {/* Row 2: Transport, Apple Glass & Theme Controls, and MIDI/Audio */}
      <div className="flex items-center justify-between px-3 h-11 gap-2">
        {/* Left Section: Sculpted Tempo Capsule (Tap + BPM) & Meter/Metronome Capsule */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Unified Tap + BPM Pill Dock */}
          <div
            className={`flex items-center gap-0.5 px-[3px] h-[30px] rounded-full border shrink-0 ${
              colorMode === 'light'
                ? 'bg-black/[0.045] border-black/14 shadow-[inset_0_1px_2px_rgba(19,32,26,0.08)]'
                : 'bg-black/32 border-black/50 shadow-[inset_0_1px_3px_rgba(0,0,0,0.48)]'
            }`}
          >
            <button
              type="button"
              data-testid="topbar-tap-tempo-btn"
              onClick={(e) => handleTapTempo(e)}
              onContextMenu={(e) => {
                e.preventDefault();
                resetTapSession();
              }}
              className={`h-[22px] px-2.5 text-[10.5px] font-semibold rounded-full cursor-pointer transition-all flex items-center gap-1.5 tabular-nums ${
                isTapFlashing
                  ? 'bg-gradient-to-b from-[var(--daw-accent)] to-[var(--daw-accent-2)] text-[var(--daw-accent-ink)] shadow-[0_0_12px_var(--daw-accent-ring)] scale-[0.96]'
                  : tapCount > 0
                  ? 'bg-[var(--daw-accent-soft)] text-[var(--daw-accent)]'
                  : 'text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] hover:bg-[var(--daw-control-hover-bg)]'
              }`}
              title="Tap rhythmically or press Alt+T to set BPM · Shift+Click / Right-Click to reset"
            >
              <span
                className={`w-1.5 h-1.5 rounded-full transition-all duration-75 ${
                  isTapFlashing || beatPulseOn
                    ? tapConfidence === 'locked'
                      ? 'bg-emerald-300 shadow-[0_0_7px_#6ee7b7] scale-125'
                      : 'bg-[var(--daw-accent)] shadow-[0_0_7px_var(--daw-accent)] scale-125'
                    : tapCount > 0
                    ? 'bg-[var(--daw-accent)]/65'
                    : colorMode === 'light'
                    ? 'bg-black/25'
                    : 'bg-white/25'
                }`}
              />
              <span>Tap</span>
              {tapCount > 0 && (
                <span data-testid="topbar-tap-count" className="text-[9px] font-mono opacity-90">
                  {tapConfidence === 'locked' ? `✓${tapCount}` : `·${tapCount}`}
                </span>
              )}
            </button>

            {/* Recessed BPM Display Well */}
            <div
              className={`flex items-center h-[22px] px-2 rounded-full border ${
                colorMode === 'light'
                  ? 'bg-white/55 border-black/10 shadow-[inset_0_1px_2px_rgba(19,32,26,0.06)]'
                  : 'bg-gradient-to-b from-[#07090b]/85 to-[#0d1113]/70 border-black/45 shadow-[inset_0_1px_2px_rgba(0,0,0,0.45)]'
              }`}
              title="Project Tempo (BPM) · Type or scroll wheel to adjust (Shift+Wheel for 0.1)"
            >
              <input
                type="text"
                inputMode="decimal"
                aria-label="Tempo BPM"
                value={isEditingBpm ? bpmDraft : bpm.toFixed(1)}
                onFocus={(e) => {
                  setIsEditingBpm(true);
                  setBpmDraft(bpm.toFixed(1));
                  e.currentTarget.select();
                }}
                onChange={(e) => {
                  setBpmDraft(e.target.value);
                  const parsed = Number(e.target.value);
                  if (Number.isFinite(parsed) && parsed >= 40 && parsed <= 240) {
                    onBpmChange(clampTapBpm(parsed));
                  }
                }}
                onBlur={() => {
                  const parsed = Number(bpmDraft);
                  if (Number.isFinite(parsed) && parsed > 0) {
                    onBpmChange(clampTapBpm(parsed));
                  }
                  setIsEditingBpm(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    const parsed = Number(bpmDraft);
                    if (Number.isFinite(parsed) && parsed > 0) {
                      onBpmChange(clampTapBpm(parsed));
                    }
                    setIsEditingBpm(false);
                    e.currentTarget.blur();
                  } else if (e.key === 'Escape') {
                    setIsEditingBpm(false);
                    e.currentTarget.blur();
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    onBpmChange(clampTapBpm(bpm + (e.shiftKey ? 0.1 : 1)));
                  } else if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    onBpmChange(clampTapBpm(bpm - (e.shiftKey ? 0.1 : 1)));
                  }
                }}
                onWheel={(e) => {
                  e.preventDefault();
                  const delta = e.deltaY < 0 ? (e.shiftKey ? 0.1 : 1) : (e.shiftKey ? -0.1 : -1);
                  onBpmChange(clampTapBpm(bpm + delta));
                }}
                className="w-[3.2rem] bg-transparent font-mono text-[11px] font-bold tabular-nums text-[var(--daw-accent)] focus:outline-none text-right tracking-tight"
              />
              <span className="ml-1 text-[8.5px] font-mono font-semibold text-[var(--daw-text-subtle)] select-none tracking-wider">
                BPM
              </span>
            </div>
          </div>

          {/* Unified Meter, Metronome & Grid Quantize Capsule */}
          <div
            className={`flex items-center gap-1.5 h-[26px] px-2 rounded-full border shrink-0 ${
              colorMode === 'light'
                ? 'bg-black/[0.045] border-black/14 shadow-[inset_0_1px_2px_rgba(19,32,26,0.06)]'
                : 'bg-black/30 border-black/45 shadow-[inset_0_1px_2px_rgba(0,0,0,0.4)]'
            }`}
          >
            <span className="text-[10.5px] font-mono font-semibold text-[var(--daw-text-muted)] tracking-tight tabular-nums select-none">
              4/4
            </span>

            <span
              className={`w-px h-3 shrink-0 ${
                colorMode === 'light' ? 'bg-black/12' : 'bg-white/[0.08]'
              }`}
              aria-hidden="true"
            />

            {/* Metronome */}
            <button
              type="button"
              onClick={onToggleMetronome}
              className={`w-[22px] h-[18px] rounded-full flex items-center justify-center cursor-pointer transition-all overflow-hidden ${
                isMetronomeOn
                  ? 'bg-gradient-to-b from-[var(--daw-accent)] to-[var(--daw-accent-2)] text-[var(--daw-accent-ink)] shadow-[0_0_10px_color-mix(in_srgb,var(--daw-accent)_45%,transparent)]'
                  : 'text-[var(--daw-text-subtle)] hover:text-[var(--daw-text)] hover:bg-[var(--daw-control-hover-bg)]'
              }`}
              title="Metronome"
              aria-label="Toggle Metronome"
              aria-pressed={isMetronomeOn}
            >
              <svg
                viewBox="0 0 16 16"
                className="w-3 h-3 shrink-0"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M4.2 13.5L6.6 2.8H9.4L11.8 13.5H4.2Z"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinejoin="round"
                  opacity={isMetronomeOn ? 0.95 : 0.72}
                />
                <g
                  className={isMetronomeOn ? 'metronome-arm-swing' : ''}
                  style={
                    isMetronomeOn
                      ? ({
                          '--metro-period': `${Math.max(0.24, Math.min(1.2, 60 / (bpm || 120)))}s`,
                        } as React.CSSProperties)
                      : undefined
                  }
                >
                  <line
                    x1="8"
                    y1="12.2"
                    x2="8"
                    y2="3.9"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                  />
                  <circle cx="8" cy="6.4" r="1.25" fill="currentColor" />
                </g>
              </svg>
            </button>

            <span
              className={`hidden lg:inline w-px h-3 shrink-0 ${
                colorMode === 'light' ? 'bg-black/12' : 'bg-white/[0.08]'
              }`}
              aria-hidden="true"
            />

            <span className="hidden lg:inline text-[10px] font-mono font-medium text-[var(--daw-text-subtle)] select-none tracking-tight">
              1 Bar ▾
            </span>
          </div>
        </div>

        {/* Center Section: Sculpted Hardware Transport Deck + Position Counter + Loop Capsule */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Unified Recessed Transport Pill Dock */}
          <div
            className={`flex items-center gap-0.5 px-[3px] h-[30px] rounded-full border shrink-0 ${
              colorMode === 'light'
                ? 'bg-black/[0.045] border-black/14 shadow-[inset_0_1px_2px_rgba(19,32,26,0.08)]'
                : 'bg-black/32 border-black/50 shadow-[inset_0_1px_3px_rgba(0,0,0,0.48)]'
            }`}
          >
            {/* Play / Resume Toggle Button */}
            <button
              type="button"
              data-testid="topbar-play-btn"
              onClick={() => {
                void onTogglePlay();
              }}
              className={`w-[32px] h-[22px] rounded-full flex items-center justify-center cursor-pointer transition-all ${
                isPlaying
                  ? 'bg-gradient-to-b from-[var(--daw-accent)] to-[var(--daw-accent-2)] text-[var(--daw-accent-ink)] shadow-[0_0_12px_color-mix(in_srgb,var(--daw-accent)_50%,transparent)] scale-[1.02]'
                  : 'bg-[var(--daw-accent-soft)] hover:bg-[color-mix(in_srgb,var(--daw-accent)_26%,transparent)] text-[var(--daw-accent)]'
              }`}
              title={isPlaying ? 'Pause at Current Position (Space)' : 'Play / Resume (Space)'}
            >
              <Play className="w-3 h-3 fill-current translate-x-[0.5px]" />
            </button>

            {/* Two Parallel Lines Pause Button (Stops right here without rewinding playhead) */}
            <button
              type="button"
              data-testid="topbar-pause-btn"
              onClick={() => {
                if (onPause) onPause();
                else if (isPlaying) onTogglePlay();
              }}
              className={`w-[25px] h-[22px] rounded-full flex items-center justify-center cursor-pointer transition-all ${
                isPlaying
                  ? 'bg-amber-400/18 hover:bg-amber-400/28 text-amber-300 shadow-[inset_0_0_0_1px_rgba(251,191,36,0.35)]'
                  : 'text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] hover:bg-[var(--daw-control-hover-bg)]'
              }`}
              title="Pause (||) — Stop playback at current position without rewinding"
            >
              <Pause className="w-3 h-3 fill-current" />
            </button>

            {/* Square Stop Button */}
            <button
              type="button"
              data-testid="topbar-stop-btn"
              onClick={onStop}
              className="w-[25px] h-[22px] rounded-full flex items-center justify-center text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] hover:bg-[var(--daw-control-hover-bg)] cursor-pointer transition-all"
              title="Stop & Rewind to Start"
            >
              <Square className="w-2.5 h-2.5 fill-current" />
            </button>

            {/* Kill Lingering Reverb / Delay Tails (Ctrl + H) */}
            {onKillLingeringTails && (
              <button
                type="button"
                data-testid="topbar-kill-tails-btn"
                onClick={onKillLingeringTails}
                className="w-[25px] h-[22px] rounded-full flex items-center justify-center text-[var(--daw-text-muted)] hover:text-amber-300 hover:bg-amber-400/12 cursor-pointer transition-all"
                title="Kill Lingering Reverb & Delay Tails Immediately (Ctrl+H)"
              >
                <VolumeX className="w-3 h-3" />
              </button>
            )}

            {/* Record Button */}
            <button
              type="button"
              onClick={onToggleRecord}
              className={`w-[25px] h-[22px] rounded-full flex items-center justify-center cursor-pointer transition-all ${
                isRecording
                  ? 'bg-gradient-to-b from-red-500 to-red-600 text-white shadow-[0_0_12px_rgba(239,68,68,0.6)] animate-pulse'
                  : 'text-red-400/80 hover:text-red-400 hover:bg-red-500/15'
              }`}
              title="Record"
            >
              <Circle className="w-2.5 h-2.5 fill-current" />
            </button>
          </div>

          {/* Time Position Counter: 1. 1. 1. */}
          <LiveTransportCounter />

          {/* Loop Marker Pill Capsule */}
          <div
            className={`flex items-center gap-1.5 h-[26px] px-2 rounded-full border font-mono text-[10px] text-[var(--daw-text-muted)] tabular-nums shrink-0 ${
              colorMode === 'light'
                ? 'bg-black/[0.045] border-black/14 shadow-[inset_0_1px_2px_rgba(19,32,26,0.06)]'
                : 'bg-black/30 border-black/45 shadow-[inset_0_1px_2px_rgba(0,0,0,0.4)]'
            }`}
          >
            <span className="hidden lg:inline opacity-75">1.1.1</span>
            <button
              type="button"
              data-testid="top-bar-loop-btn"
              aria-pressed={Boolean(isLooping)}
              onClick={onToggleLoop}
              className={`w-[20px] h-[18px] rounded-full flex items-center justify-center cursor-pointer transition-all ${
                isLooping
                  ? 'bg-gradient-to-b from-[var(--daw-accent)] to-[var(--daw-accent-2)] text-[var(--daw-accent-ink)] shadow-[0_0_10px_color-mix(in_srgb,var(--daw-accent)_45%,transparent)]'
                  : 'text-[var(--daw-text-subtle)] hover:text-[var(--daw-text)] hover:bg-[var(--daw-control-hover-bg)]'
              }`}
              title="Toggle Arrangement Loop"
            >
              <Repeat className="w-2.5 h-2.5" />
            </button>
            <span className="hidden lg:inline opacity-75">9.1.1</span>
          </div>
        </div>

        {/* Right Section: Symbol-only Automation & FL Studio Toolbar Output Monitor */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Automation Lane Toggle (Symbol-Only, Shortcut: A) + Record Mode */}
          {onToggleAutomation && (
            <div
              className={`flex items-center h-6 rounded-full border overflow-hidden shrink-0 transition-colors ${
                colorMode === 'light'
                  ? 'border-black/15 bg-black/[0.05]'
                  : 'border-black/45 bg-black/30 shadow-[inset_0_1px_2px_rgba(0,0,0,0.35)]'
              }`}
            >
              <button
                type="button"
                data-testid="top-bar-automation-btn"
                aria-label="Toggle Automation Lanes (A)"
                aria-pressed={Boolean(automationVisible)}
                onClick={onToggleAutomation}
                className={`flex items-center justify-center w-[26px] h-full shrink-0 transition-all cursor-pointer ${
                  automationVisible
                    ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)]'
                    : 'text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] hover:bg-[var(--daw-control-hover-bg)]'
                }`}
                title="Toggle Ableton-Style Automation Lanes (Shortcut: A)"
              >
                <svg
                  viewBox="0 0 16 16"
                  fill="none"
                  className="w-3 h-3 shrink-0"
                  aria-hidden="true"
                >
                  <path
                    d="M2.2 11.2C4.9 11.2 5.2 4.8 8 4.8C10.8 4.8 11.1 9.6 13.8 9.6"
                    stroke="currentColor"
                    strokeWidth="1.65"
                    strokeLinecap="round"
                  />
                  <circle cx="2.2" cy="11.2" r="1.45" fill="currentColor" />
                  <circle cx="8" cy="4.8" r="1.45" fill="currentColor" />
                  <circle cx="13.8" cy="9.6" r="1.45" fill="currentColor" />
                </svg>
              </button>
              {onChangeAutomationRecordMode && (
                <div
                  className={`relative flex items-center h-full border-l ${
                    colorMode === 'light' ? 'border-black/12' : 'border-black/40'
                  }`}
                >
                  <select
                    aria-label="Automation record mode"
                    data-testid="automation-record-mode-select"
                    value={automationRecordMode}
                    onChange={(e) =>
                      onChangeAutomationRecordMode(e.target.value as AutomationRecordMode)
                    }
                    className="h-full appearance-none bg-transparent pl-1.5 pr-4 text-[9.5px] font-medium tracking-wide text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] focus:outline-none cursor-pointer"
                  >
                    <option value="off" className="bg-[#15181c] text-[#e6ece9]">Off</option>
                    <option value="touch" className="bg-[#15181c] text-[#e6ece9]">Touch</option>
                    <option value="latch" className="bg-[#15181c] text-[#e6ece9]">Latch</option>
                    <option value="write" className="bg-[#15181c] text-[#e6ece9]">Write</option>
                  </select>
                  <svg
                    viewBox="0 0 12 12"
                    fill="none"
                    className="w-2.5 h-2.5 absolute right-1.5 pointer-events-none text-[var(--daw-text-subtle)]"
                    aria-hidden="true"
                  >
                    <path
                      d="M3 4.75L6 7.5L9 4.75"
                      stroke="currentColor"
                      strokeWidth="1.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>
              )}
            </div>
          )}

          {/* Main Output Monitor (Oscilloscope / Spectrogram + Stereo L/R Peak Meters) */}
          <MasterOutputMonitor isPlaying={isPlaying} colorMode={colorMode} />
        </div>
      </div>
    </header>
  );
};
