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

        {/* RIGHT GROUP: 4 Logical Capsules — [Workspace & Theme] · [MIDI & Audio] · [Auto-Save] · [Render] */}
        <div className="flex items-center gap-1.5 relative min-w-0 shrink">
          {/* Capsule 1: Workspace Tools & Appearance */}
          <div className="flex items-center gap-0.5 p-[2px] rounded-[6px] bg-white/[0.035] border border-white/[0.07] shrink-0">
            {onToggleAutoHidePanels && (
              <button
                type="button"
                data-testid="topbar-autohide-btn"
                aria-pressed={autoHidePanels}
                onClick={onToggleAutoHidePanels}
                className={`flex items-center gap-1 px-1.5 h-[20px] rounded-[4px] text-[10px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  autoHidePanels
                    ? 'bg-[var(--daw-accent-soft)] text-[var(--daw-accent)]'
                    : 'text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] hover:bg-white/[0.08]'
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
                className="flex items-center gap-1 px-1.5 h-[20px] rounded-[4px] text-[10px] font-medium text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] hover:bg-white/[0.08] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                title="Undo History & Timeline Snapshots"
              >
                <History className="w-3 h-3 text-[var(--daw-accent)]" />
                <span className="hidden lg:inline">History</span>
                {(snapshotCount > 0 || undoHistoryCount > 0) && (
                  <span className="text-[9px] font-mono text-[var(--daw-accent)] opacity-85 tabular-nums">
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
                className="flex items-center gap-1 px-1.5 h-[20px] rounded-[4px] text-[10px] font-medium text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] hover:bg-white/[0.08] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                title="Open Quick Command Palette (Ctrl/Cmd + K)"
              >
                <Command className="w-3 h-3 text-[var(--daw-accent)]" />
                <span className="hidden 2xl:inline">Palette</span>
                <span className="text-[9px] font-mono opacity-65">⌘K</span>
              </button>
            )}
            {onOpenTutorial && (
              <button
                type="button"
                data-testid="topbar-tutorial-btn"
                onClick={onOpenTutorial}
                className="flex items-center gap-1 px-1.5 h-[20px] rounded-[4px] text-[10px] font-medium text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] hover:bg-white/[0.08] transition-colors cursor-pointer whitespace-nowrap shrink-0"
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
              className={`relative w-[22px] h-[20px] rounded-[4px] flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                isThemeMenuOpen
                  ? 'bg-white/[0.14] text-[var(--daw-text)]'
                  : 'hover:bg-white/[0.08] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
              }`}
              title={`Whole-DAW Color Theme & Sunlit Light Mode: ${activeTheme.name}`}
              aria-label="Theme & Display Settings"
            >
              <Palette className="w-3 h-3" style={{ color: activeTheme.accent }} />
              <span
                className="absolute bottom-[2px] right-[2px] w-1 h-1 rounded-full"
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
            <div className="flex items-center gap-1 px-1.5 h-[24px] rounded-[6px] bg-purple-600/80 border border-purple-400/70 text-purple-50 text-[10px] animate-pulse shrink-0">
              <Zap className="w-2.5 h-2.5 fill-current text-purple-200" />
              <span className="font-bold tracking-wide">LEARN</span>
            </div>
          )}

          {/* Capsule 2: Hardware MIDI & Audio Settings */}
          <div className="flex items-center gap-0.5 p-[2px] rounded-[6px] bg-white/[0.035] border border-white/[0.07] shrink-0">
            <button
              type="button"
              onClick={onOpenMidiSettings}
              className={`flex items-center gap-1 px-1.5 h-[20px] rounded-[4px] text-[10px] font-mono transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                isMidiActive
                  ? 'bg-[var(--daw-accent-soft)] text-[var(--daw-accent)] font-bold'
                  : 'text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] hover:bg-white/[0.08]'
              }`}
              title="External Hardware MIDI Controllers & Zero-Delay Engine (Click to Configure)"
            >
              <span
                className={`w-1.5 h-1.5 rounded-full transition-all shrink-0 ${
                  isMidiActive
                    ? 'bg-[var(--daw-accent)] scale-125'
                    : midiDevices && midiDevices.length > 0
                    ? 'bg-[var(--daw-accent)]/70'
                    : 'bg-white/25'
                }`}
              />
              <span className="font-semibold tracking-tight">
                {midiDevices && midiDevices.length > 0
                  ? midiDevices[0].name.replace(/launchkey/i, 'Launchkey').substring(0, 12)
                  : 'MIDI In'}
              </span>
              {lastMidiActivity && isMidiActive && (
                <span className="text-[9px] text-[var(--daw-accent)] font-mono hidden 2xl:inline tabular-nums">
                  {lastMidiActivity.latencyMs}ms
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onToggleMidiLearn}
              className={`flex items-center gap-1 px-1.5 h-[20px] rounded-[4px] text-[10px] font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                isMidiLearning
                  ? 'bg-purple-600 text-white animate-pulse'
                  : 'text-[var(--daw-text-muted)] hover:text-purple-300 hover:bg-white/[0.08]'
              }`}
              title="Toggle MIDI Learn Mode (Assign hardware knobs/faders to any control)"
            >
              <Zap className={`w-2.5 h-2.5 ${isMidiLearning ? 'fill-current text-white' : 'text-purple-400'}`} />
              <span>MIDI</span>
            </button>

            <button
              type="button"
              onClick={onOpenAudioSettings}
              className="w-[22px] h-[20px] rounded-[4px] hover:bg-white/[0.08] text-[var(--daw-text-muted)] hover:text-[var(--daw-accent)] transition-colors cursor-pointer flex items-center justify-center shrink-0"
              title="Audio Engine & Driver Settings (ASIO, Buffer Size, Sample Rate, Latency)"
              aria-label="Audio Engine Settings"
              data-testid="audio-settings-gear-button"
            >
              <Settings className="w-3 h-3" />
            </button>
          </div>

          {/* Capsule 3: Auto-Save Status & Menu */}
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setIsAutoSaveOpen(!isAutoSaveOpen)}
              className="flex items-center gap-1.5 px-2 h-[24px] rounded-[6px] bg-white/[0.035] hover:bg-white/[0.08] border border-white/[0.07] text-[10px] text-[var(--daw-text-muted)] transition-colors whitespace-nowrap cursor-pointer"
              title="Click to configure Auto-Save & Standalone project backup"
            >
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  autoSaveStatus.enabled ? 'bg-[var(--daw-accent)]' : 'bg-stone-500'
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

          {/* Primary Action: Render Audio */}
          <button
            type="button"
            onClick={onRenderWav}
            className="flex items-center gap-1.5 px-2.5 h-[24px] rounded-[6px] bg-[var(--daw-accent-soft)] hover:bg-[var(--daw-accent)] border border-[var(--daw-accent)]/40 hover:border-[var(--daw-accent)] text-[10.5px] font-semibold text-[var(--daw-accent)] hover:text-[var(--daw-accent-ink)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
        {/* Left Section: Tap, BPM, Time Sig, Metronome */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-testid="topbar-tap-tempo-btn"
            onClick={(e) => handleTapTempo(e)}
            onContextMenu={(e) => {
              e.preventDefault();
              resetTapSession();
            }}
            className={`px-2 py-1 text-[11px] font-semibold rounded-[5px] border liquid-glass-interactive cursor-pointer transition-all flex items-center gap-1.5 tabular-nums ${
              isTapFlashing
                ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] border-[var(--daw-accent)] shadow-[0_0_10px_var(--daw-accent-ring)] scale-[0.97]'
                : tapCount > 0
                ? 'bg-[var(--daw-accent-soft)] text-[var(--daw-accent)] border-[var(--daw-accent-ring)]'
                : 'bg-white/[0.05] hover:bg-white/[0.1] text-[var(--daw-text-muted)] hover:text-white border-white/[0.08]'
            }`}
            title="Tap rhythmically or press Alt+T to set BPM · Shift+Click / Right-Click to reset"
          >
            <span
              className={`w-1.5 h-1.5 rounded-full transition-all duration-75 ${
                isTapFlashing || beatPulseOn
                  ? tapConfidence === 'locked'
                    ? 'bg-emerald-300 shadow-[0_0_6px_#6ee7b7] scale-125'
                    : 'bg-[var(--daw-accent)] shadow-[0_0_6px_var(--daw-accent)] scale-125'
                  : tapCount > 0
                  ? 'bg-[var(--daw-accent)]/60'
                  : 'bg-white/25'
              }`}
            />
            <span>Tap</span>
            {tapCount > 0 && (
              <span data-testid="topbar-tap-count" className="text-[9.5px] font-mono opacity-90">
                {tapConfidence === 'locked' ? `✓${tapCount}` : `·${tapCount}`}
              </span>
            )}
          </button>

          <div
            className="flex items-center bg-black/25 px-2 py-1 rounded-[5px] border border-white/[0.08]"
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
              className="w-[3.4rem] bg-transparent font-mono text-xs font-bold tabular-nums text-[var(--daw-text)] focus:outline-none text-right"
            />
            <span className="ml-1 text-[9px] font-mono text-[var(--daw-text-subtle)] select-none">BPM</span>
          </div>

          <div className="hidden xl:flex items-center text-[var(--daw-text-subtle)] px-0.5 font-mono text-xs">
            |||
          </div>

          <div className="flex items-center bg-white/[0.05] px-2 py-1 rounded-[5px] border border-white/[0.08] text-xs font-mono font-semibold text-[var(--daw-text-muted)]">
            4 / 4
          </div>

          {/* Metronome */}
          <button
            onClick={onToggleMetronome}
            className={`p-1.5 rounded-[5px] border liquid-glass-interactive cursor-pointer ${
              isMetronomeOn
                ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] border-[var(--daw-accent)]'
                : 'bg-white/[0.05] text-[var(--daw-text-subtle)] hover:text-white border-white/[0.08]'
            }`}
            title="Metronome"
          >
            <div className="w-2.5 h-2.5 rounded-full border border-current" />
          </button>

          <span className="hidden lg:inline text-[11px] font-mono text-[var(--daw-text-subtle)]">1 Bar ▾</span>
        </div>

        {/* Center Section: Play/Pause, Pause (||), Stop (■), Record, Counter, Loop Markers */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Play / Resume Toggle Button */}
          <button
            type="button"
            data-testid="topbar-play-btn"
            onClick={() => {
              void onTogglePlay();
            }}
            className={`w-8 h-7 rounded-[5px] flex items-center justify-center liquid-glass-interactive cursor-pointer ${
              isPlaying
                ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] shadow-sm'
                : 'bg-white/[0.08] hover:bg-white/[0.14] text-[var(--daw-accent)] border border-white/[0.08]'
            }`}
            title={isPlaying ? 'Pause at Current Position (Space)' : 'Play / Resume (Space)'}
          >
            <Play className="w-3.5 h-3.5 fill-current" />
          </button>

          {/* Two Parallel Lines Pause Button (Stops right here without rewinding playhead) */}
          <button
            type="button"
            data-testid="topbar-pause-btn"
            onClick={() => {
              if (onPause) onPause();
              else if (isPlaying) onTogglePlay();
            }}
            className={`w-7 h-7 rounded-[5px] border flex items-center justify-center liquid-glass-interactive cursor-pointer ${
              isPlaying
                ? 'bg-white/[0.1] hover:bg-white/[0.18] text-amber-300 border-amber-400/40'
                : 'bg-white/[0.05] hover:bg-white/[0.11] text-[var(--daw-text-muted)] hover:text-white border-white/[0.08]'
            }`}
            title="Pause (||) — Stop playback at current position without rewinding"
          >
            <Pause className="w-3.5 h-3.5 fill-current" />
          </button>

          {/* Square Stop Button */}
          <button
            type="button"
            data-testid="topbar-stop-btn"
            onClick={onStop}
            className="w-7 h-7 rounded-[5px] bg-white/[0.05] hover:bg-white/[0.11] border border-white/[0.08] flex items-center justify-center text-[var(--daw-text-muted)] hover:text-white liquid-glass-interactive cursor-pointer"
            title="Stop & Rewind to Start"
          >
            <Square className="w-3 h-3 fill-current" />
          </button>

          {/* Kill Lingering Reverb / Delay Tails (Ctrl + H) */}
          {onKillLingeringTails && (
            <button
              type="button"
              data-testid="topbar-kill-tails-btn"
              onClick={onKillLingeringTails}
              className="w-7 h-7 rounded-[5px] bg-white/[0.05] hover:bg-white/[0.11] border border-white/[0.08] flex items-center justify-center text-[var(--daw-text-muted)] hover:text-amber-400 liquid-glass-interactive cursor-pointer"
              title="Kill Lingering Reverb & Delay Tails Immediately (Ctrl+H)"
            >
              <VolumeX className="w-3.5 h-3.5" />
            </button>
          )}

          {/* Record Button */}
          <button
            onClick={onToggleRecord}
            className={`w-7 h-7 rounded-[5px] border flex items-center justify-center liquid-glass-interactive cursor-pointer ${
              isRecording
                ? 'bg-red-600 text-white border-red-500 animate-pulse'
                : 'bg-white/[0.05] hover:bg-white/[0.11] border-white/[0.08] text-[var(--daw-text-muted)] hover:text-red-400'
            }`}
            title="Record"
          >
            <Circle className="w-3 h-3 fill-current" />
          </button>

          {/* Time Position Counter: 1. 1. 1. */}
          <LiveTransportCounter />

          <div className="h-4 w-px bg-white/[0.1] mx-0.5" />

          {/* Loop Marker controls */}
          <div className="flex items-center gap-1 font-mono text-xs text-[var(--daw-text-muted)]">
            <span className="hidden lg:inline">1. 1. 1</span>
            <button
              type="button"
              data-testid="top-bar-loop-btn"
              aria-pressed={Boolean(isLooping)}
              onClick={onToggleLoop}
              className={`p-1 rounded-[5px] border liquid-glass-interactive cursor-pointer ${
                isLooping
                  ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] border-[var(--daw-accent)]'
                  : 'bg-white/[0.05] text-[var(--daw-text-subtle)] border-white/[0.08]'
              }`}
              title="Toggle Arrangement Loop"
            >
              <Repeat className="w-3 h-3" />
            </button>
            <span className="hidden lg:inline">9. 1. 1</span>
          </div>
        </div>

        {/* Right Section: Symbol-only Automation & FL Studio Toolbar Output Monitor */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Automation Lane Toggle (Symbol-Only, Shortcut: A) + Record Mode */}
          {onToggleAutomation && (
            <div className="flex items-center rounded-[5px] border border-white/[0.08] overflow-hidden bg-white/[0.04] shrink-0">
              <button
                type="button"
                data-testid="top-bar-automation-btn"
                aria-label="Toggle Automation Lanes (A)"
                aria-pressed={Boolean(automationVisible)}
                onClick={onToggleAutomation}
                className={`flex items-center justify-center w-7 h-7 shrink-0 transition-colors cursor-pointer ${
                  automationVisible
                    ? 'bg-[var(--daw-accent)] text-[#0a130f]'
                    : 'text-[var(--daw-text-muted)] hover:text-white hover:bg-white/[0.08]'
                }`}
                title="Toggle Ableton-Style Automation Lanes (Shortcut: A)"
              >
                <svg
                  viewBox="0 0 16 16"
                  fill="none"
                  className="w-3.5 h-3.5 shrink-0"
                  aria-hidden="true"
                >
                  <path
                    d="M2 11.5C5 11.5 5.2 4.5 8 4.5C10.8 4.5 11 9.5 14 9.5"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                  />
                  <circle cx="2" cy="11.5" r="1.4" fill="currentColor" />
                  <circle cx="8" cy="4.5" r="1.4" fill="currentColor" />
                  <circle cx="14" cy="9.5" r="1.4" fill="currentColor" />
                </svg>
              </button>
              {onChangeAutomationRecordMode && (
                <select
                  aria-label="Automation record mode"
                  data-testid="automation-record-mode-select"
                  value={automationRecordMode}
                  onChange={(e) =>
                    onChangeAutomationRecordMode(e.target.value as AutomationRecordMode)
                  }
                  className="h-7 bg-black/40 border-l border-white/[0.08] px-1.5 text-[10px] font-mono text-[var(--daw-text-muted)] focus:outline-none cursor-pointer"
                >
                  <option value="off">Off</option>
                  <option value="touch">Touch</option>
                  <option value="latch">Latch</option>
                  <option value="write">Write</option>
                </select>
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
