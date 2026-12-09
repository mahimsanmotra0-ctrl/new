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
  Activity,
  BookOpen,
  ShieldCheck,
  EyeOff,
  Command,
  History,
  VolumeX,
  Sliders,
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
  isSpectrumOpen = false,
  onOpenSpectrumAnalyzer,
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
  isMixerOpen = false,
  isMixerFloating = false,
  onToggleMixer,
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

      {/* Row 1: App Menu Bar */}
      <div className="flex items-center justify-between px-3 h-7 bg-black/20 border-b border-white/[0.06] text-xs">
        <div className="flex items-center gap-4">
          {/* Studio Brand Logo Icon */}
          <div className="flex items-center gap-1.5 cursor-pointer">
            <span className="text-[var(--daw-accent)] font-black text-sm tracking-tighter">///</span>
            <span className="font-bold text-xs text-[var(--daw-accent)] tracking-tight">AbleMini</span>
          </div>

          <div className="flex items-center gap-3 text-[11px] text-[#a5b5ad]">
            {/* File Menu */}
            <div className="relative group cursor-pointer">
              <span className="hover:text-white flex items-center gap-0.5">File</span>
              <div className="hidden group-hover:flex flex-col absolute top-full left-0 bg-[#202523] border border-[#2e3732] rounded shadow-xl py-1 z-50 w-48 text-[11px]">
                <button
                  onClick={onNewBlankProject}
                  className="px-2.5 py-1 text-left hover:bg-[#57d99f] hover:text-stone-950 flex items-center justify-between text-[#57d99f]"
                  title="Reset to clean blank project (tracks: [])"
                >
                  <span className="flex items-center gap-1.5"><Plus className="w-3 h-3" /> New Blank Project</span>
                  <span className="text-[9px] opacity-70">Clean</span>
                </button>
                {onOpenWelcome && (
                  <button
                    onClick={onOpenWelcome}
                    className="px-2.5 py-1 text-left hover:bg-[#57d99f] hover:text-stone-950 flex items-center gap-1.5"
                  >
                    <BookOpen className="w-3 h-3" />
                    <span>Welcome & Studio Guide</span>
                  </button>
                )}
                <div className="h-px bg-[#2b3530] my-1" />
                <button
                  onClick={onSaveProjectNow}
                  className="px-2.5 py-1 text-left hover:bg-[#57d99f] hover:text-stone-950 flex items-center justify-between"
                >
                  <span className="flex items-center gap-1.5"><Save className="w-3 h-3" /> Save Project</span>
                  <span className="text-[9px] opacity-70">Ctrl+S</span>
                </button>
                <button
                  onClick={onExportProjectFile}
                  className="px-2.5 py-1 text-left hover:bg-[#57d99f] hover:text-stone-950 flex items-center justify-between"
                >
                  <span className="flex items-center gap-1.5"><Save className="w-3 h-3" /> Export (.ablemini)</span>
                  <span className="text-[9px] opacity-70">Native EXE</span>
                </button>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="px-2.5 py-1 text-left hover:bg-[#57d99f] hover:text-stone-950 flex items-center gap-1.5"
                >
                  <FolderOpen className="w-3 h-3" />
                  <span>Open Project File...</span>
                </button>
                <div className="h-px bg-[#2b3530] my-1" />
                <button
                  onClick={onRenderWav}
                  className="px-2.5 py-1 text-left hover:bg-[#57d99f] hover:text-stone-950 flex items-center gap-1.5 text-[#57d99f]"
                >
                  <Download className="w-3 h-3" />
                  <span>Render Audio (WAV)...</span>
                </button>
              </div>
            </div>

            {/* Edit Menu */}
            <div className="relative group cursor-pointer">
              <span className="hover:text-white flex items-center gap-0.5">Edit</span>
              <div className="hidden group-hover:flex flex-col absolute top-full left-0 bg-[#202523] border border-[#2e3732] rounded shadow-xl py-1 z-50 w-40 text-[11px]">
                <button
                  onClick={onUndo}
                  disabled={!canUndo}
                  className="px-2.5 py-1 text-left hover:bg-[#57d99f] hover:text-stone-950 disabled:opacity-40 flex items-center justify-between"
                >
                  <span className="flex items-center gap-1.5"><Undo2 className="w-3 h-3" /> Undo</span>
                  <span className="text-[9px] opacity-70">Ctrl+Z</span>
                </button>
                <button
                  onClick={onRedo}
                  disabled={!canRedo}
                  className="px-2.5 py-1 text-left hover:bg-[#57d99f] hover:text-stone-950 disabled:opacity-40 flex items-center justify-between"
                >
                  <span className="flex items-center gap-1.5"><Redo2 className="w-3 h-3" /> Redo</span>
                  <span className="text-[9px] opacity-70">Ctrl+Y</span>
                </button>
              </div>
            </div>

            {/* Create Menu */}
            <div className="relative group cursor-pointer">
              <span className="hover:text-white flex items-center gap-1">Create</span>
              <div className="hidden group-hover:flex flex-col absolute top-full left-0 bg-[#202523] border border-[#2e3732] rounded shadow-lg py-1 z-50 w-40">
                <button
                  onClick={() => onAddTrack('midi')}
                  className="px-2 py-1 text-left text-[11px] hover:bg-[#57d99f] hover:text-stone-950 flex items-center gap-1.5"
                >
                  <Plus className="w-3 h-3" />
                  <span>Insert MIDI Track</span>
                </button>
                <button
                  onClick={() => onAddTrack('audio')}
                  className="px-2 py-1 text-left text-[11px] hover:bg-[#57d99f] hover:text-stone-950 flex items-center gap-1.5"
                >
                  <Plus className="w-3 h-3" />
                  <span>Insert Audio Track</span>
                </button>
                {onAddSequencerTrack && (
                  <button
                    onClick={onAddSequencerTrack}
                    className="px-2 py-1 text-left text-[11px] hover:bg-[#57d99f] hover:text-stone-950 flex items-center gap-1.5 text-[#57d99f]"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Insert Sequencer Track</span>
                  </button>
                )}
              </div>
            </div>

            {/* Quick Undo / Redo Buttons & Screen Density / Font Control */}
            <div className="flex items-center gap-0.5 border-l border-[var(--daw-control-border)] pl-2">
              <button
                onClick={onUndo}
                disabled={!canUndo}
                className="p-1 rounded hover:bg-[var(--daw-control-hover-bg)] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] disabled:opacity-30 disabled:hover:bg-transparent transition-colors liquid-glass-interactive"
                title="Undo (Ctrl+Z)"
              >
                <Undo2 className="w-3 h-3" />
              </button>
              <button
                onClick={onRedo}
                disabled={!canRedo}
                className="p-1 rounded hover:bg-[var(--daw-control-hover-bg)] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] disabled:opacity-30 disabled:hover:bg-transparent transition-colors liquid-glass-interactive"
                title="Redo (Ctrl+Y / Ctrl+Shift+Z)"
              >
                <Redo2 className="w-3 h-3" />
              </button>
            </div>
          </div>
        </div>

        {/* Right side: Ergonomics, Theme, MIDI/Audio, Studio Guide, Auto-Save Status & Render Audio */}
        <div className="flex items-center gap-1 relative min-w-0 shrink">
          {onToggleAutoHidePanels && (
            <button
              type="button"
              data-testid="topbar-autohide-btn"
              aria-pressed={autoHidePanels}
              onClick={onToggleAutoHidePanels}
              className={`flex items-center gap-1 px-1.5 h-[22px] rounded border text-[10px] font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                autoHidePanels
                  ? 'bg-[var(--daw-accent-soft)] border-[var(--daw-accent)] text-[var(--daw-accent)]'
                  : 'bg-[#1c221f] hover:bg-[#26302a] border-[#29352e] text-[#a5b5ad] hover:text-white'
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
              className="flex items-center gap-1 px-1.5 h-[22px] rounded bg-[#1c221f] hover:bg-[#26302a] border border-[#29352e] text-[10px] text-[#dbe6e0] hover:text-[#57d99f] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="Undo History & Timeline Snapshots"
            >
              <History className="w-3 h-3 text-[#57d99f]" />
              <span className="hidden lg:inline">History</span>
              {(snapshotCount > 0 || undoHistoryCount > 0) && (
                <span className="text-[9px] font-mono text-[#88bba3] tabular-nums">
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
              className="flex items-center gap-1 px-1.5 h-[22px] rounded bg-[#1c221f] hover:bg-[#26302a] border border-[#29352e] text-[10px] text-[#dbe6e0] hover:text-[#57d99f] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="Open Quick Command Palette (Ctrl/Cmd + K)"
            >
              <Command className="w-3 h-3 text-[#57d99f]" />
              <span className="hidden 2xl:inline">Palette</span>
              <span className="text-[9px] font-mono opacity-65">⌘K</span>
            </button>
          )}
          {onOpenTutorial && (
            <button
              type="button"
              data-testid="topbar-tutorial-btn"
              onClick={onOpenTutorial}
              className="flex items-center gap-1 px-1.5 h-[22px] rounded bg-[#1c221f] hover:bg-[#26302a] border border-[#29352e] text-[10px] text-[#dbe6e0] hover:text-[#57d99f] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="Open 36-Card Interactive Studio Guide"
            >
              <BookOpen className="w-3 h-3 text-[#57d99f]" />
              <span className="hidden 2xl:inline">Studio Guide</span>
            </button>
          )}

          {/* Theme Trigger + Popover (Row 1) */}
          <button
            ref={themeButtonRef}
            type="button"
            data-testid="daw-theme-trigger"
            data-daw-theme-trigger="true"
            onClick={handleToggleThemePopover}
            aria-expanded={isThemeMenuOpen}
            className={`relative w-[22px] h-[22px] rounded border flex items-center justify-center liquid-glass-interactive cursor-pointer shrink-0 ${
              isThemeMenuOpen
                ? 'bg-white/[0.16] border-white/30 text-white'
                : 'bg-white/[0.05] hover:bg-white/[0.12] border-white/[0.08] text-[var(--daw-text-muted)] hover:text-white'
            }`}
            title={`Whole-DAW Color Theme & Sunlit Light Mode: ${activeTheme.name}`}
          >
            <Palette className="w-3 h-3" style={{ color: activeTheme.accent }} />
            <span
              className="absolute bottom-0.5 right-0.5 w-1 h-1 rounded-full"
              style={{ backgroundColor: activeTheme.accent }}
            />
          </button>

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

          {/* Active MIDI Learn Alert Pill */}
          {isMidiLearning && (
            <div className="flex items-center gap-1 px-1.5 h-[22px] rounded bg-purple-900/70 border border-purple-500 text-purple-200 text-[10px] animate-pulse shrink-0">
              <Zap className="w-2.5 h-2.5 fill-current text-purple-300" />
              <span className="font-semibold">LEARN</span>
            </div>
          )}

          {/* MIDI Activity & Connected Device Status Badge (Row 1) */}
          <button
            type="button"
            onClick={onOpenMidiSettings}
            className={`flex items-center gap-1 px-1.5 h-[22px] rounded border text-[10px] font-mono transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              isMidiActive
                ? 'bg-[#1b2b23] border-[#57d99f] text-[#57d99f] shadow-sm shadow-[#57d99f]/30'
                : 'bg-[#252b28] hover:bg-[#2e3732] border-[#2f3833] text-[#a5b5ad] hover:text-white'
            }`}
            title="External Hardware MIDI Controllers & Zero-Delay Engine (Click to Configure)"
          >
            <span
              className={`w-1.5 h-1.5 rounded-full transition-all ${
                isMidiActive
                  ? 'bg-[#57d99f] shadow-[0_0_8px_#57d99f] scale-125'
                  : midiDevices && midiDevices.length > 0
                  ? 'bg-[#57d99f]/70'
                  : 'bg-[#404c45]'
              }`}
            />
            <span className="font-bold tracking-wide">
              {midiDevices && midiDevices.length > 0
                ? midiDevices[0].name.replace(/launchkey/i, 'Launchkey').substring(0, 12)
                : 'MIDI In'}
            </span>
            {lastMidiActivity && isMidiActive && (
              <span className="text-[9px] text-[#57d99f] font-mono hidden 2xl:inline tabular-nums">
                {lastMidiActivity.latencyMs}ms
              </span>
            )}
          </button>

          {/* MIDI Learn Toggle Button (Row 1) */}
          <button
            type="button"
            onClick={onToggleMidiLearn}
            className={`flex items-center gap-1 px-1.5 h-[22px] rounded border text-[10px] font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              isMidiLearning
                ? 'bg-purple-600 text-white border-purple-400 shadow-md shadow-purple-500/50 animate-pulse'
                : 'bg-[#252b28] hover:bg-[#303834] border-[#2f3833] text-[#a5b5ad] hover:text-purple-300'
            }`}
            title="Toggle MIDI Learn Mode (Assign hardware knobs/faders to any control)"
          >
            <Zap className={`w-2.5 h-2.5 ${isMidiLearning ? 'fill-current text-white' : 'text-purple-400'}`} />
            <span>MIDI</span>
          </button>

          {/* Audio Engine & Driver Hardware Settings Gear Icon (Row 1) */}
          <button
            type="button"
            onClick={onOpenAudioSettings}
            className="w-[22px] h-[22px] rounded bg-[#252b28] hover:bg-[#303834] border border-[#2f3833] text-[#a5b5ad] hover:text-[#57d99f] transition-colors cursor-pointer flex items-center justify-center shrink-0"
            title="Audio Engine & Driver Settings (ASIO, Buffer Size, Sample Rate, Latency)"
            data-testid="audio-settings-gear-button"
          >
            <Settings className="w-3 h-3" />
          </button>

          {/* Best-in-class Auto Save Status Pill & Settings */}
          <div className="relative shrink-0">
            <button
              onClick={() => setIsAutoSaveOpen(!isAutoSaveOpen)}
              className="flex items-center gap-1 px-1.5 h-[22px] rounded bg-[#1c221f] hover:bg-[#26302a] border border-[#29352e] text-[10px] text-[#a5b5ad] transition-colors whitespace-nowrap"
              title="Click to configure Auto-Save & Standalone project backup"
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  autoSaveStatus.enabled ? 'bg-[#57d99f] animate-pulse' : 'bg-stone-500'
                }`}
              />
              <span className="font-semibold text-[var(--daw-text)] hidden xl:inline">Auto-Save:</span>
              <span className="text-[#57d99f] font-mono">{autoSaveStatus.lastSavedText}</span>
            </button>

            {isAutoSaveOpen && (
              <div className="absolute right-0 top-full mt-1 w-64 bg-[#1a1e1c] border border-[#2d3831] rounded-lg shadow-2xl p-3 z-50 text-xs space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-white flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#57d99f]" />
                    Auto-Save Engine
                  </span>
                  <button
                    onClick={() => setIsAutoSaveOpen(false)}
                    className="text-[#7e8f86] hover:text-white"
                  >
                    ✕
                  </button>
                </div>
                <p className="text-[10px] text-[#8e9e95] leading-relaxed">
                  Automatically saves browser state & prepares desktop file backup for standalone Electron exe.
                </p>

                <div className="space-y-1">
                  <label className="text-[10px] font-semibold text-[#a5b5ad]">Save Interval</label>
                  <div className="grid grid-cols-3 gap-1 text-[10px] font-mono">
                    {[
                      { label: '15s', sec: 15 },
                      { label: '30s', sec: 30 },
                      { label: '1m', sec: 60 },
                      { label: '5m', sec: 300 },
                      { label: 'Off', sec: 0 },
                    ].map((opt) => (
                      <button
                        key={opt.label}
                        onClick={() => {
                          onChangeAutoSaveInterval?.(opt.sec);
                          setIsAutoSaveOpen(false);
                        }}
                        className={`px-1.5 py-1 rounded border text-center ${
                          autoSaveStatus.intervalSec === opt.sec
                            ? 'bg-[#57d99f] text-stone-950 font-bold border-[#57d99f]'
                            : 'bg-[#141615] text-[#a5b5ad] border-[#29352e] hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-2 border-t border-[#29352e] flex flex-col gap-1.5">
                  <button
                    onClick={() => {
                      onSaveProjectNow?.();
                      setIsAutoSaveOpen(false);
                    }}
                    className="w-full py-1 rounded bg-[#253029] hover:bg-[#314037] text-[#57d99f] font-semibold text-[11px] flex items-center justify-center gap-1.5"
                  >
                    <Save className="w-3 h-3" />
                    <span>Save Project Now</span>
                  </button>

                  <button
                    onClick={() => {
                      onExportProjectFile?.();
                      setIsAutoSaveOpen(false);
                    }}
                    className="w-full py-1 rounded bg-[#1c221f] hover:bg-[#252d28] border border-[#2b372f] text-white text-[11px] flex items-center justify-center gap-1.5"
                  >
                    <FolderOpen className="w-3 h-3 text-[#57d99f]" />
                    <span>Export Desktop File (.ablemini)</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <button
            onClick={onRenderWav}
            className="flex items-center gap-1 px-2 h-[22px] rounded bg-[#202623] hover:bg-[#2b332f] border border-[#303a35] text-[10.5px] text-[#57d99f] transition-colors whitespace-nowrap shrink-0"
            title="Render and Export Audio to WAV"
          >
            <Download className="w-3 h-3" />
            <span className="hidden lg:inline">Render Audio</span>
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

        {/* Right Section: Symbol-only Automation, SPAN, and FL Studio Toolbar Output Monitor */}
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

          {onToggleMixer && (
            <button
              type="button"
              data-testid="topbar-mixer-btn"
              onClick={onToggleMixer}
              className={`flex items-center gap-1 px-2 h-7 rounded-[5px] border text-[11px] font-semibold tracking-tight transition-colors cursor-pointer liquid-glass-interactive ${
                isMixerOpen
                  ? 'bg-[var(--daw-accent-soft)] border-[var(--daw-accent)] text-[var(--daw-accent)]'
                  : 'bg-white/[0.05] hover:bg-white/[0.12] border-white/[0.08] text-[var(--daw-text-muted)] hover:text-white'
              }`}
              title={
                isMixerOpen
                  ? isMixerFloating
                    ? 'Mixer Floating Window Open — Click to toggle'
                    : 'Mixer Docked Open — Click to close'
                  : 'Open Hybrid Console Mixer'
              }
            >
              <Sliders className="w-3.5 h-3.5 text-[var(--daw-accent)]" />
              <span>Mix</span>
            </button>
          )}

          {/* Built-in Spectrum Analyzer (Click for Master, or Drag & Drop onto any Track / Master) */}
          <button
            type="button"
            data-testid="top-bar-spectrum-btn"
            draggable={true}
            onDragStart={(e) => {
              e.dataTransfer.setData('application/json', JSON.stringify({ dragKind: 'spectrumAnalyzer' }));
              e.dataTransfer.setData('spectrum-analyzer', '1');
              e.dataTransfer.effectAllowed = 'copyMove';
            }}
            onClick={() => onOpenSpectrumAnalyzer?.('master')}
            className={`flex items-center gap-1.5 px-2 h-7 rounded-[5px] border text-[11px] font-semibold tracking-tight transition-colors cursor-grab active:cursor-grabbing liquid-glass-interactive ${
              isSpectrumOpen
                ? 'bg-[var(--daw-accent-soft)] border-[var(--daw-accent)] text-[var(--daw-accent)]'
                : 'bg-white/[0.05] hover:bg-white/[0.12] border-white/[0.08] text-[var(--daw-text-muted)] hover:text-white'
            }`}
            title="Spectrum Analyzer — Click to open Master, or drag & drop onto any Track / Master"
          >
            <Activity className="w-3.5 h-3.5 text-[var(--daw-accent)]" />
            <span>SPAN</span>
          </button>

          {/* Main Output Monitor (Oscilloscope / Spectrogram + Stereo L/R Peak Meters) */}
          <MasterOutputMonitor isPlaying={isPlaying} colorMode={colorMode} />
        </div>
      </div>
    </header>
  );
};
