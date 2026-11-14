/**
 * AbleMini Pi Audio OS - Top Bar
 * Matches the Mint-Mocha Ableton Live 12 arrangement header exactly
 */

import React, { useRef, useState } from 'react';
import {
  Play,
  Square,
  Circle,
  Repeat,
  Download,
  Plus,
  Zap,
  SlidersHorizontal,
  Radio,
  Undo2,
  Redo2,
  Save,
  FolderOpen,
  Clock,
  Check,
  Settings,
} from 'lucide-react';
import { WebMidiDevice, MidiActivityEvent } from '../utils/midiManager';

interface TopBarProps {
  bpm: number;
  onBpmChange: (bpm: number) => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onStop: () => void;
  isRecording: boolean;
  onToggleRecord: () => void;
  isLooping: boolean;
  onToggleLoop: () => void;
  isMetronomeOn: boolean;
  onToggleMetronome: () => void;
  barNumber: number;
  quarterBeat: number;
  sixteenth: number;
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
}

export const TopBar: React.FC<TopBarProps> = ({
  bpm,
  onBpmChange,
  isPlaying,
  onTogglePlay,
  onStop,
  isRecording,
  onToggleRecord,
  isLooping,
  onToggleLoop,
  isMetronomeOn,
  onToggleMetronome,
  barNumber,
  quarterBeat,
  sixteenth,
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
}) => {
  const [isAutoSaveOpen, setIsAutoSaveOpen] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && onImportProjectFile) {
      onImportProjectFile(file);
    }
    if (e.target) e.target.value = '';
  };

  return (
    <header className="flex flex-col bg-[#191c1b] border-b border-[#252c28] select-none text-[#d6ded9] shrink-0">
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileSelected}
        accept=".ablemini,.json"
        className="hidden"
      />

      {/* Row 1: App Menu Bar */}
      <div className="flex items-center justify-between px-3 h-7 bg-[#161918] border-b border-[#232926] text-xs">
        <div className="flex items-center gap-4">
          {/* Mint Brand Logo Icon */}
          <div className="flex items-center gap-1.5 cursor-pointer">
            <span className="text-[#57d99f] font-black text-sm tracking-tighter">///</span>
            <span className="font-bold text-xs text-[#57d99f] tracking-tight">AbleMini</span>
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
              </div>
            </div>

            {/* Quick Undo / Redo Buttons */}
            <div className="flex items-center gap-0.5 border-l border-[#2c3731] pl-2">
              <button
                onClick={onUndo}
                disabled={!canUndo}
                className="p-1 rounded hover:bg-[#252c28] text-[#a5b5ad] hover:text-white disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
                title="Undo (Ctrl+Z)"
              >
                <Undo2 className="w-3 h-3" />
              </button>
              <button
                onClick={onRedo}
                disabled={!canRedo}
                className="p-1 rounded hover:bg-[#252c28] text-[#a5b5ad] hover:text-white disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
                title="Redo (Ctrl+Y / Ctrl+Shift+Z)"
              >
                <Redo2 className="w-3 h-3" />
              </button>
            </div>
          </div>
        </div>

        {/* Right side: Auto-Save Status & Render Audio */}
        <div className="flex items-center gap-2 relative">
          {/* Best-in-class Auto Save Status Pill & Settings */}
          <div className="relative">
            <button
              onClick={() => setIsAutoSaveOpen(!isAutoSaveOpen)}
              className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#1c221f] hover:bg-[#26302a] border border-[#29352e] text-[10px] text-[#a5b5ad] transition-colors"
              title="Click to configure Auto-Save & Standalone project backup"
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  autoSaveStatus.enabled ? 'bg-[#57d99f] animate-pulse' : 'bg-stone-500'
                }`}
              />
              <span className="font-semibold text-white">Auto-Save:</span>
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
            className="flex items-center gap-1 px-2.5 py-0.5 rounded bg-[#202623] hover:bg-[#2b332f] border border-[#303a35] text-[11px] text-[#57d99f] transition-colors"
            title="Render and Export Audio to WAV"
          >
            <Download className="w-3 h-3" />
            <span>Render Audio (WAV)</span>
          </button>
        </div>
      </div>

      {/* Row 2: Transport & Global Controls (Identical to reference image) */}
      <div className="flex items-center justify-between px-3 h-11 bg-[#1a1d1c] gap-3">
        {/* Left Section: Tap, BPM, Time Sig, Metronome */}
        <div className="flex items-center gap-2 shrink-0">
          <button className="px-2 py-1 text-[11px] font-semibold rounded bg-[#252b28] hover:bg-[#303834] text-[#a5b5ad] hover:text-white border border-[#2f3833]">
            Tap
          </button>

          <div className="flex items-center bg-[#252b28] px-2 py-1 rounded border border-[#2f3833]">
            <input
              type="number"
              min="40"
              max="240"
              step="0.1"
              value={bpm.toFixed(2)}
              onChange={(e) => onBpmChange(Number(e.target.value))}
              className="w-[4.5rem] bg-transparent font-mono text-xs font-bold tabular-nums text-[#e6ece9] focus:outline-none"
            />
          </div>

          <div className="flex items-center text-[#7e8f86] px-1 font-mono text-xs">
            |||
          </div>

          <div className="flex items-center bg-[#252b28] px-2 py-1 rounded border border-[#2f3833] text-xs font-mono font-semibold text-[#a5b5ad]">
            4 / 4
          </div>

          {/* Metronome */}
          <button
            onClick={onToggleMetronome}
            className={`p-1.5 rounded border transition-colors ${
              isMetronomeOn
                ? 'bg-[#57d99f] text-stone-950 border-[#57d99f]'
                : 'bg-[#252b28] text-[#7e8f86] hover:text-[#e6ece9] border-[#2f3833]'
            }`}
            title="Metronome"
          >
            <div className="w-2.5 h-2.5 rounded-full border border-current" />
          </button>

          <span className="text-[11px] font-mono text-[#7e8f86]">1 Bar ▾</span>
        </div>

        {/* Center Section: Play, Stop, Record, Counter, Loop Markers */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Big Mint Triangle Play Button */}
          <button
            onClick={() => {
              if (!isPlaying) onTogglePlay();
            }}
            className={`w-9 h-7 rounded flex items-center justify-center transition-all ${
              isPlaying
                ? 'bg-[#57d99f] text-stone-950 shadow-sm shadow-[#57d99f]/50'
                : 'bg-[#28312d] hover:bg-[#323d38] text-[#57d99f]'
            }`}
            title="Play"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
          </button>

          {/* Square Stop Button (Stops and rewinds playhead back to start) */}
          <button
            onClick={onStop}
            className="w-7 h-7 rounded bg-[#252b28] hover:bg-[#303834] border border-[#2f3833] flex items-center justify-center text-[#a5b5ad] hover:text-white transition-colors"
            title="Stop & Rewind to Start"
          >
            <Square className="w-3 h-3 fill-current" />
          </button>

          {/* Record Button */}
          <button
            onClick={onToggleRecord}
            className={`w-7 h-7 rounded border flex items-center justify-center transition-all ${
              isRecording
                ? 'bg-red-600 text-white border-red-500 animate-pulse'
                : 'bg-[#252b28] hover:bg-[#303834] border-[#2f3833] text-[#a5b5ad] hover:text-red-400'
            }`}
            title="Record"
          >
            <Circle className="w-3 h-3 fill-current" />
          </button>

          {/* Time Position Counter: 1. 1. 1. */}
          <div className="flex items-center px-2 py-1 bg-[#141615] rounded border border-[#252c28] font-mono text-xs font-bold text-[#e6ece9] min-w-[70px] justify-center">
            <span className="text-[#57d99f]">{barNumber}</span>
            <span className="text-[#49544e]">.</span>
            <span>{quarterBeat}</span>
            <span className="text-[#49544e]">.</span>
            <span className="text-[#8e9e95]">{sixteenth}</span>
          </div>

          <div className="h-4 w-px bg-[#2f3833] mx-1" />

          {/* Loop Marker controls */}
          <div className="flex items-center gap-1 font-mono text-xs text-[#a5b5ad]">
            <span>1. 1. 1</span>
            <button
              onClick={onToggleLoop}
              className={`p-1 rounded border transition-colors ${
                isLooping
                  ? 'bg-[#57d99f] text-stone-950 border-[#57d99f]'
                  : 'bg-[#252b28] text-[#7e8f86] border-[#2f3833]'
              }`}
              title="Toggle Arrangement Loop"
            >
              <Repeat className="w-3 h-3" />
            </button>
            <span>9. 1. 1</span>
          </div>
        </div>

        {/* Right Section: Hardware MIDI Activity, MIDI Learn, & Controller Mapping */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Active MIDI Learn Alert Pill */}
          {isMidiLearning && (
            <div className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-purple-900/70 border border-purple-500 text-purple-200 text-[11px] animate-pulse">
              <Zap className="w-3 h-3 fill-current text-purple-300" />
              <span className="font-semibold">LEARN:</span>
              <span className="hidden xl:inline text-white">Move any Knob / Fader / Pad</span>
            </div>
          )}

          {/* MIDI Activity & Connected Device Status Badge */}
          <button
            onClick={onOpenMidiSettings}
            className={`flex items-center gap-1.5 px-2 py-1 rounded border text-xs font-mono transition-all ${
              isMidiActive
                ? 'bg-[#1b2b23] border-[#57d99f] text-[#57d99f] shadow-sm shadow-[#57d99f]/30'
                : 'bg-[#252b28] hover:bg-[#2e3732] border-[#2f3833] text-[#a5b5ad] hover:text-white'
            }`}
            title="External Hardware MIDI Controllers & Zero-Delay Engine (Click to Configure)"
          >
            {/* Blinking Activity LED */}
            <span
              className={`w-2 h-2 rounded-full transition-all ${
                isMidiActive
                  ? 'bg-[#57d99f] shadow-[0_0_8px_#57d99f] scale-125'
                  : midiDevices && midiDevices.length > 0
                  ? 'bg-[#57d99f]/70'
                  : 'bg-[#404c45]'
              }`}
            />
            <span className="font-bold text-[11px] tracking-wide">
              {midiDevices && midiDevices.length > 0
                ? midiDevices[0].name.replace(/launchkey/i, 'Launchkey').substring(0, 15)
                : 'MIDI In'}
            </span>
            {lastMidiActivity && isMidiActive && (
              <span className="text-[10px] text-[#57d99f] font-mono hidden sm:inline">
                {lastMidiActivity.latencyMs}ms
              </span>
            )}
          </button>

          {/* MIDI Learn Toggle Button */}
          <button
            onClick={onToggleMidiLearn}
            className={`flex items-center gap-1 px-2.5 py-1 rounded border text-xs font-bold transition-all ${
              isMidiLearning
                ? 'bg-purple-600 text-white border-purple-400 shadow-md shadow-purple-500/50 animate-pulse'
                : 'bg-[#252b28] hover:bg-[#303834] border-[#2f3833] text-[#a5b5ad] hover:text-purple-300'
            }`}
            title="Toggle MIDI Learn Mode (Assign hardware knobs/faders to any control)"
          >
            <Zap className={`w-3 h-3 ${isMidiLearning ? 'fill-current text-white' : 'text-purple-400'}`} />
            <span>MIDI</span>
          </button>

          {/* MIDI Mapping Studio & Settings Button */}
          <button
            onClick={onOpenMidiSettings}
            className="p-1.5 rounded bg-[#252b28] hover:bg-[#303834] border border-[#2f3833] text-[#a5b5ad] hover:text-[#57d99f] transition-colors cursor-pointer"
            title="Open MIDI Mapping Matrix & Controller Setup"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>

          {/* Audio Engine & Driver Hardware Settings (Gear Icon) */}
          <button
            onClick={onOpenAudioSettings}
            className="p-1.5 rounded bg-[#252b28] hover:bg-[#303834] border border-[#2f3833] text-[#a5b5ad] hover:text-[#57d99f] transition-colors cursor-pointer flex items-center justify-center"
            title="Audio Engine & Driver Settings (ASIO, Buffer Size, Sample Rate, Latency)"
            data-testid="audio-settings-gear-button"
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
};
