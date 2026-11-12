/**
 * AbleMini Pi Audio OS - Ableton Style Simpler / Sampler
 * Features:
 * - High-precision timeline ruler showing milliseconds, seconds, and beat alignment
 * - Draggable Start and End trim markers with exact millisecond numeric inputs
 * - Waveform zoom controls (1x, 2x, 4x, Fit)
 * - Direct custom preset saving inside Simpler (save sample, trim, envelope & FX to local storage)
 * - Direct custom presets dropdown to switch between saved presets and factory sounds
 * - Crop, Reverse, Audition, and 1-click switch to Piano Roll
 * - Drag-and-drop or load any audio format (WAV, MP3, FLAC, OGG, M4A, AAC)
 */

import React, { useRef, useState, useEffect } from 'react';
import {
  Scissors,
  RotateCcw,
  Play,
  Upload,
  RefreshCw,
  Music,
  ArrowRight,
  Bookmark,
  Trash2,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Check,
  X,
} from 'lucide-react';
import { Track } from '../types/daw';
import { AudioEngine } from '../audio/AudioEngine';
import { CanvasWaveform } from './CanvasWaveform';
import {
  CustomSamplerPreset,
  getCustomSamplerPresets,
  saveCustomSamplerPreset,
  deleteCustomSamplerPreset,
} from '../utils/presets';

interface SimplerDeckProps {
  selectedTrack: Track;
  onUpdateTrack: (trackId: string, updates: Partial<Track>) => void;
  onOpenPianoRoll?: () => void;
}

export const SimplerDeck: React.FC<SimplerDeckProps> = ({
  selectedTrack,
  onUpdateTrack,
  onOpenPianoRoll,
}) => {
  const waveformRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isDraggingStart, setIsDraggingStart] = useState<boolean>(false);
  const [isDraggingEnd, setIsDraggingEnd] = useState<boolean>(false);
  const [isPlayingAudition, setIsPlayingAudition] = useState<boolean>(false);
  const [isDropHover, setIsDropHover] = useState<boolean>(false);

  // Precise Zoom Level: 1x, 2x, 4x
  const [zoomLevel, setZoomLevel] = useState<number>(1);

  // Preset saving & loading modal states
  const [isSaveModalOpen, setIsSaveModalOpen] = useState<boolean>(false);
  const [presetNameInput, setPresetNameInput] = useState<string>('');
  const [customPresets, setCustomPresets] = useState<CustomSamplerPreset[]>(() =>
    getCustomSamplerPresets()
  );
  const [saveSuccessNotice, setSaveSuccessNotice] = useState<string | null>(null);

  const audioEngine = AudioEngine.getInstance();

  const bufferId = selectedTrack.sampleBufferId || 'default_sampler';
  const trimStart = selectedTrack.sampleTrimStart ?? 0;
  const trimEnd = selectedTrack.sampleTrimEnd ?? 1;
  const durationSec = selectedTrack.sampleDurationSeconds ?? 1.6;
  const peaks = selectedTrack.samplePeaks || [
    0.85, 0.72, 0.65, 0.58, 0.52, 0.46, 0.41, 0.36, 0.32, 0.28, 0.24, 0.21, 0.18, 0.15,
    0.13, 0.11, 0.09, 0.08, 0.07, 0.06, 0.05, 0.04, 0.04, 0.03, 0.03, 0.02, 0.02, 0.01,
  ];

  const sampleName = selectedTrack.sampleFileName || 'Built-in Rhodes C4';
  const startMs = Math.round(trimStart * durationSec * 1000);
  const endMs = Math.round(trimEnd * durationSec * 1000);
  const trimmedDurationMs = Math.max(1, endMs - startMs);
  const trimmedDurationSec = (trimmedDurationMs / 1000).toFixed(3);

  // Reload custom presets when modal opens
  const refreshCustomPresets = () => {
    setCustomPresets(getCustomSamplerPresets());
  };

  // Mouse drag handler for Start & End Trim Markers
  const handleWaveformMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!waveformRef.current) return;
    const rect = waveformRef.current.getBoundingClientRect();
    const clickNorm = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));

    const distToStart = Math.abs(clickNorm - trimStart);
    const distToEnd = Math.abs(clickNorm - trimEnd);

    if (distToStart < distToEnd || clickNorm < trimStart) {
      setIsDraggingStart(true);
      onUpdateTrack(selectedTrack.id, {
        sampleTrimStart: Math.min(clickNorm, trimEnd - 0.01),
      });
    } else {
      setIsDraggingEnd(true);
      onUpdateTrack(selectedTrack.id, {
        sampleTrimEnd: Math.max(clickNorm, trimStart + 0.01),
      });
    }
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDraggingStart && !isDraggingEnd) return;
      if (!waveformRef.current) return;
      const rect = waveformRef.current.getBoundingClientRect();
      const norm = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));

      if (isDraggingStart) {
        onUpdateTrack(selectedTrack.id, {
          sampleTrimStart: Math.max(0, Math.min(norm, trimEnd - 0.01)),
        });
      } else if (isDraggingEnd) {
        onUpdateTrack(selectedTrack.id, {
          sampleTrimEnd: Math.min(1, Math.max(norm, trimStart + 0.01)),
        });
      }
    };

    const handleMouseUp = () => {
      setIsDraggingStart(false);
      setIsDraggingEnd(false);
    };

    if (isDraggingStart || isDraggingEnd) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDraggingStart, isDraggingEnd, trimStart, trimEnd, selectedTrack.id, onUpdateTrack]);

  // Audition sample at C4
  const handleAudition = () => {
    audioEngine.initContext();
    setIsPlayingAudition(true);
    audioEngine.noteOn(60, 110, selectedTrack);
    setTimeout(() => {
      audioEngine.noteOff(60, selectedTrack.id, 0, selectedTrack.release);
      setIsPlayingAudition(false);
    }, (trimEnd - trimStart) * durationSec * 1000);
  };

  // Crop / Cut sample between trimStart and trimEnd
  const handleCrop = () => {
    audioEngine.initContext();
    const res = audioEngine.cropAudioBuffer(bufferId, trimStart, trimEnd);
    if (res) {
      const newDur = Math.round(res.buffer.duration * 100) / 100;
      onUpdateTrack(selectedTrack.id, {
        sampleBufferId: res.bufferId,
        samplePeaks: res.peaks,
        sampleDurationSeconds: newDur,
        sampleTrimStart: 0,
        sampleTrimEnd: 1,
      });
    }
  };

  // Reverse sample buffer
  const handleReverse = () => {
    audioEngine.initContext();
    const res = audioEngine.reverseAudioBuffer(bufferId);
    if (res) {
      onUpdateTrack(selectedTrack.id, {
        sampleBufferId: res.bufferId,
        samplePeaks: res.peaks,
      });
    }
  };

  // Decode and load dropped or selected audio file
  const handleLoadAudioFile = async (file: File) => {
    try {
      audioEngine.initContext();
      const res = await audioEngine.decodeAudioFile(file);
      onUpdateTrack(selectedTrack.id, {
        instrumentType: 'sampler',
        sampleBufferId: res.bufferId,
        sampleFileName: file.name,
        samplePeaks: res.peaks,
        sampleDurationSeconds: Math.round(res.buffer.duration * 1000) / 1000,
        sampleTrimStart: 0,
        sampleTrimEnd: 1,
        name: selectedTrack.name.includes('Simpler') || selectedTrack.name.includes('MIDI')
          ? `Simpler (${file.name.replace(/\.[^/.]+$/, '').substring(0, 14)})`
          : selectedTrack.name,
      });
    } catch {
      alert(`Could not decode "${file.name}". Please ensure it is a valid audio format.`);
    }
  };

  // Save current sample settings directly as a custom preset
  const handleSavePreset = () => {
    const defaultName =
      presetNameInput.trim() ||
      selectedTrack.sampleFileName?.replace(/\.[^/.]+$/, '') ||
      'Custom Sample Preset';

    const saved = saveCustomSamplerPreset({
      name: defaultName,
      sampleFileName: selectedTrack.sampleFileName || 'Custom Sample.wav',
      sampleBufferId: bufferId,
      samplePeaks: peaks,
      sampleDurationSeconds: durationSec,
      sampleTrimStart: trimStart,
      sampleTrimEnd: trimEnd,
      samplePitchSemitones: selectedTrack.samplePitchSemitones ?? 0,
      samplePlaybackMode: selectedTrack.samplePlaybackMode ?? 'classic',
      attack: selectedTrack.attack ?? 0.01,
      release: selectedTrack.release ?? 0.35,
      waveform: selectedTrack.waveform,
      fx: selectedTrack.fx,
    });

    setCustomPresets(getCustomSamplerPresets());
    setIsSaveModalOpen(false);
    setSaveSuccessNotice(`Saved "${saved.name}" to Presets!`);
    setTimeout(() => setSaveSuccessNotice(null), 3000);
  };

  // Load a custom saved preset
  const handleLoadCustomPreset = (preset: CustomSamplerPreset) => {
    onUpdateTrack(selectedTrack.id, {
      instrumentType: 'sampler',
      sampleBufferId: preset.sampleBufferId,
      sampleFileName: preset.sampleFileName,
      samplePeaks: preset.samplePeaks,
      sampleDurationSeconds: preset.sampleDurationSeconds,
      sampleTrimStart: preset.sampleTrimStart,
      sampleTrimEnd: preset.sampleTrimEnd,
      samplePitchSemitones: preset.samplePitchSemitones ?? 0,
      samplePlaybackMode: preset.samplePlaybackMode ?? 'classic',
      attack: preset.attack,
      release: preset.release,
      waveform: preset.waveform,
      fx: preset.fx,
      name: `Simpler (${preset.name})`,
    });
  };

  // Delete a custom saved preset
  const handleDeleteCustomPreset = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    const updated = deleteCustomSamplerPreset(id);
    setCustomPresets(updated);
  };

  // Swap with built-in factory presets
  const handleSwapPreset = (preset: 'rhodes' | 'pluck' | 'bass' | 'vocal') => {
    audioEngine.initContext();
    const ctx = audioEngine.getContext();
    if (!ctx) return;

    const rate = ctx.sampleRate;
    let length = Math.floor(rate * 1.5);
    const buffer = ctx.createBuffer(2, length, rate);
    const left = buffer.getChannelData(0);
    const right = buffer.getChannelData(1);

    if (preset === 'rhodes') {
      const baseFreq = 261.63; // C4
      for (let i = 0; i < length; i++) {
        const t = i / rate;
        const env = Math.exp(-t * 2.5);
        const harm1 = Math.sin(2 * Math.PI * baseFreq * t);
        const harm2 = 0.35 * Math.sin(2 * Math.PI * baseFreq * 2 * t) * Math.exp(-t * 3.5);
        const val = (harm1 + harm2) * env * 0.7;
        left[i] = val;
        right[i] = val;
      }
    } else if (preset === 'pluck') {
      const baseFreq = 261.63;
      length = Math.floor(rate * 1.0);
      for (let i = 0; i < length; i++) {
        const t = i / rate;
        const env = Math.exp(-t * 5.0);
        const val = Math.sin(2 * Math.PI * baseFreq * t) * env * 0.8;
        left[i] = val;
        right[i] = val;
      }
    } else if (preset === 'bass') {
      const baseFreq = 130.81; // C3
      length = Math.floor(rate * 1.8);
      for (let i = 0; i < length; i++) {
        const t = i / rate;
        const env = Math.exp(-t * 2.0);
        const val = Math.sin(2 * Math.PI * baseFreq * t) * env * 0.85;
        left[i] = val;
        right[i] = val;
      }
    } else {
      // Vocal Chop
      const baseFreq = 329.63; // E4
      for (let i = 0; i < length; i++) {
        const t = i / rate;
        const env = Math.exp(-t * 3.0);
        const form1 = Math.sin(2 * Math.PI * baseFreq * t);
        const form2 = 0.5 * Math.sin(2 * Math.PI * 1050 * t) * Math.exp(-t * 4);
        const val = (form1 + form2) * env * 0.65;
        left[i] = val;
        right[i] = val;
      }
    }

    const newId = `preset_${preset}_${Date.now()}`;
    audioEngine.storeAudioBuffer(newId, buffer);
    const peaksArr = audioEngine.extractPeaks(buffer, 80);

    onUpdateTrack(selectedTrack.id, {
      instrumentType: 'sampler',
      sampleBufferId: newId,
      sampleFileName: `${preset.toUpperCase()} Sample.wav`,
      samplePeaks: peaksArr,
      sampleDurationSeconds: Math.round(buffer.duration * 100) / 100,
      sampleTrimStart: 0,
      sampleTrimEnd: 1,
    });
  };

  return (
    <div className="flex-1 min-h-0 h-full flex flex-col bg-[#131614] select-none text-[#d6ded9] overflow-hidden relative">
      {/* Top Device Header: Sample Info, Duration, Mode, Presets Dropdown & Save */}
      <div className="h-7 bg-[#171b19] border-b border-[#252c28] px-3 flex items-center justify-between text-xs shrink-0">
        <div className="flex items-center gap-2.5 overflow-hidden">
          <div className="flex items-center gap-1.5 font-bold text-[#e6ece9] shrink-0">
            <span className="w-2.5 h-2.5 rounded-full bg-[#57d99f]" />
            <span className="text-[#57d99f]">Simpler</span>
            <span className="text-[#7e8f86] font-mono text-[10px]">|</span>
            <span className="text-white text-xs truncate max-w-[170px]" title={sampleName}>
              {sampleName}
            </span>
          </div>

          {/* Precise Time Pill */}
          <span className="text-[9.5px] font-mono text-[#7e8f86] bg-[#1a201c] px-2 py-0.5 rounded border border-[#26312a] shrink-0">
            <strong className="text-[#57d99f]">{trimmedDurationSec}s</strong> / {durationSec.toFixed(3)}s
          </span>

          {/* Mode Pill: Classic vs 1-Shot */}
          <div className="flex items-center gap-0.5 bg-[#1a201c] p-0.5 rounded border border-[#26312a] text-[9px] font-mono shrink-0">
            <button
              onClick={() => onUpdateTrack(selectedTrack.id, { samplePlaybackMode: 'classic' })}
              className={`px-1.5 py-0.2 rounded transition-colors ${
                (selectedTrack.samplePlaybackMode ?? 'classic') === 'classic'
                  ? 'bg-[#57d99f] text-stone-950 font-bold'
                  : 'text-[#8e9e95] hover:text-white'
              }`}
            >
              Classic
            </button>
            <button
              onClick={() => onUpdateTrack(selectedTrack.id, { samplePlaybackMode: 'oneshot' })}
              className={`px-1.5 py-0.2 rounded transition-colors ${
                selectedTrack.samplePlaybackMode === 'oneshot'
                  ? 'bg-[#57d99f] text-stone-950 font-bold'
                  : 'text-[#8e9e95] hover:text-white'
              }`}
            >
              1-Shot
            </button>
          </div>
        </div>

        {/* Action Toolbar: Audition, Crop, Reverse, Save Preset, Presets List, Play in Piano Roll */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Audition Play Button */}
          <button
            onClick={handleAudition}
            className={`flex items-center gap-1 text-[10px] px-2 py-0.5 rounded border transition-colors ${
              isPlayingAudition
                ? 'bg-[#57d99f] text-stone-950 border-[#57d99f]'
                : 'bg-[#202723] hover:bg-[#2b3530] text-[#57d99f] border-[#2e3b33]'
            }`}
            title="Audition Sample (Play C4)"
          >
            <Play className="w-3 h-3 fill-current" />
            <span>Audition</span>
          </button>

          {/* Crop / Cut Button */}
          <button
            onClick={handleCrop}
            className="flex items-center gap-1 text-[10px] text-[#e6ece9] hover:text-white px-2 py-0.5 rounded bg-[#202723] hover:bg-[#2b3530] border border-[#2e3b33] transition-colors"
            title="Crop & Cut Sample to Trim Start & End"
          >
            <Scissors className="w-3 h-3 text-[#57d99f]" />
            <span className="hidden md:inline">Crop</span>
          </button>

          {/* Reverse Button */}
          <button
            onClick={handleReverse}
            className="flex items-center gap-1 text-[10px] text-[#e6ece9] hover:text-white px-2 py-0.5 rounded bg-[#202723] hover:bg-[#2b3530] border border-[#2e3b33] transition-colors"
            title="Reverse Audio Sample Buffer"
          >
            <RotateCcw className="w-3 h-3 text-[#9be28f]" />
            <span className="hidden md:inline">Reverse</span>
          </button>

          {/* Save Preset Button (Directly inside Simpler) */}
          <button
            onClick={() => {
              setPresetNameInput(sampleName.replace(/\.[^/.]+$/, ''));
              setIsSaveModalOpen(true);
            }}
            className="flex items-center gap-1 text-[10px] text-[#57d99f] hover:text-white px-2 py-0.5 rounded bg-[#1f2823] hover:bg-[#2a3830] border border-[#2c3d33] transition-colors font-semibold"
            title="Save this trimmed sample, envelope, and settings as a custom preset"
          >
            <Bookmark className="w-3 h-3 text-[#57d99f]" />
            <span>Save Preset</span>
          </button>

          {/* Presets Dropdown: Factory sounds + Custom user presets */}
          <div className="relative group">
            <button
              onClick={refreshCustomPresets}
              className="flex items-center gap-1 text-[10px] text-[#d6ded9] hover:text-white px-2 py-0.5 rounded bg-[#202723] hover:bg-[#2b3530] border border-[#2e3b33] transition-colors"
              title="Browse and load sampler presets"
            >
              <RefreshCw className="w-3 h-3 text-[#57d99f]" />
              <span>Presets ▾</span>
            </button>

            <div className="hidden group-hover:flex flex-col absolute right-0 top-full bg-[#1b211e] border border-[#2c3731] rounded shadow-2xl py-1.5 z-50 w-56 text-[10px]">
              {/* Custom Saved Presets Section */}
              <div className="px-2.5 py-1 text-[8.5px] uppercase font-mono font-bold text-[#57d99f] border-b border-[#252f29] flex items-center justify-between">
                <span>My Saved Presets</span>
                <span className="text-[#7e8f86]">{customPresets.length} saved</span>
              </div>

              {customPresets.length > 0 ? (
                <div className="max-h-36 overflow-y-auto py-0.5">
                  {customPresets.map((p) => (
                    <div
                      key={p.id}
                      onClick={() => handleLoadCustomPreset(p)}
                      className="px-2.5 py-1 hover:bg-[#27352d] text-[#e6ece9] hover:text-white flex items-center justify-between cursor-pointer group/item"
                    >
                      <div className="truncate pr-1">
                        <div className="font-semibold truncate">{p.name}</div>
                        <div className="text-[8px] font-mono text-[#7e8f86]">
                          {p.sampleDurationSeconds.toFixed(2)}s • {p.sampleFileName}
                        </div>
                      </div>
                      <button
                        onClick={(e) => handleDeleteCustomPreset(e, p.id)}
                        className="text-[#6c7d74] hover:text-red-400 p-1 opacity-0 group-hover/item:opacity-100 transition-opacity"
                        title="Delete this custom preset"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="px-2.5 py-1.5 text-[8.5px] text-[#6c7d74] italic">
                  No custom presets saved yet. Click &quot;Save Preset&quot; above to store one!
                </div>
              )}

              {/* Factory Presets Section */}
              <div className="px-2.5 py-1 text-[8.5px] uppercase font-mono font-bold text-[#8e9e95] border-t border-b border-[#252f29] mt-1">
                Factory Samples
              </div>

              <button
                onClick={() => handleSwapPreset('rhodes')}
                className="px-2.5 py-1 text-left hover:bg-[#57d99f] hover:text-stone-950 flex items-center justify-between"
              >
                <span>Rhodes Chime</span>
                <span className="font-mono text-[8.5px] opacity-70">Preset C4</span>
              </button>
              <button
                onClick={() => handleSwapPreset('pluck')}
                className="px-2.5 py-1 text-left hover:bg-[#57d99f] hover:text-stone-950 flex items-center justify-between"
              >
                <span>Acoustic Pluck</span>
                <span className="font-mono text-[8.5px] opacity-70">Preset C4</span>
              </button>
              <button
                onClick={() => handleSwapPreset('bass')}
                className="px-2.5 py-1 text-left hover:bg-[#57d99f] hover:text-stone-950 flex items-center justify-between"
              >
                <span>Deep Sub Bass</span>
                <span className="font-mono text-[8.5px] opacity-70">Preset C3</span>
              </button>
              <button
                onClick={() => handleSwapPreset('vocal')}
                className="px-2.5 py-1 text-left hover:bg-[#57d99f] hover:text-stone-950 flex items-center justify-between"
              >
                <span>Vocal Chop (Air)</span>
                <span className="font-mono text-[8.5px] opacity-70">Preset E4</span>
              </button>

              <div className="h-px bg-[#26312a] my-1" />
              <button
                onClick={() => fileInputRef.current?.click()}
                className="px-2.5 py-1 text-left hover:bg-[#57d99f] hover:text-stone-950 flex items-center gap-1.5 font-bold text-[#57d99f]"
              >
                <Upload className="w-3 h-3" />
                <span>Load File from Storage...</span>
              </button>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*,.mp3,.wav,.ogg,.flac,.m4a,.aac"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                handleLoadAudioFile(f);
                e.target.value = '';
              }
            }}
          />

          {/* Prominent Quick-Action to Play in Piano Roll */}
          {onOpenPianoRoll && (
            <button
              onClick={onOpenPianoRoll}
              className="flex items-center gap-1 text-[10px] text-stone-950 bg-[#57d99f] hover:bg-[#6ef0b4] font-bold px-2.5 py-0.5 rounded shadow transition-all ml-1"
              title="Open Piano Roll to play and sequence this sample across chromatic pitches"
            >
              <Music className="w-3 h-3" />
              <span>Play in Piano Roll</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Save Success Notice Banner */}
      {saveSuccessNotice && (
        <div className="h-5 bg-[#1f382a] border-b border-[#2d523e] text-[#57d99f] px-3 flex items-center justify-between text-[9px] font-mono shrink-0">
          <div className="flex items-center gap-1.5">
            <Check className="w-3 h-3 text-[#57d99f]" />
            <span>{saveSuccessNotice}</span>
          </div>
          <button onClick={() => setSaveSuccessNotice(null)} className="text-[#8e9e95] hover:text-white">
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Save Preset Modal Dialog */}
      {isSaveModalOpen && (
        <div className="absolute inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-[#171b19] border border-[#2d3a32] rounded-md p-4 w-96 max-w-full shadow-2xl space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-[#242e27] pb-2">
              <div className="flex items-center gap-2 font-bold text-white">
                <Bookmark className="w-4 h-4 text-[#57d99f]" />
                <span>Save Sampler Preset</span>
              </div>
              <button
                onClick={() => setIsSaveModalOpen(false)}
                className="text-[#6c7d74] hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] uppercase font-mono font-bold text-[#8e9e95] block">
                Preset Name
              </label>
              <input
                type="text"
                autoFocus
                value={presetNameInput}
                onChange={(e) => setPresetNameInput(e.target.value)}
                placeholder="e.g. My 808 Sub, Airy Vocal Pad, Flute Chime..."
                className="w-full bg-[#111413] border border-[#2a362f] rounded px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#57d99f]"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSavePreset();
                  if (e.key === 'Escape') setIsSaveModalOpen(false);
                }}
              />
            </div>

            {/* Preset Parameters Summary */}
            <div className="bg-[#111413] border border-[#222a25] rounded p-2 text-[9.5px] font-mono space-y-1 text-[#8e9e95]">
              <div className="flex justify-between">
                <span>Sample File:</span>
                <span className="text-white truncate max-w-[170px]">{sampleName}</span>
              </div>
              <div className="flex justify-between">
                <span>Trimmed Time:</span>
                <span className="text-[#57d99f]">
                  {trimmedDurationMs}ms ({trimmedDurationSec}s)
                </span>
              </div>
              <div className="flex justify-between">
                <span>Start / End:</span>
                <span className="text-white">
                  {startMs}ms → {endMs}ms
                </span>
              </div>
              <div className="flex justify-between">
                <span>Mode & Attack/Release:</span>
                <span className="text-white">
                  {selectedTrack.samplePlaybackMode ?? 'classic'} • {selectedTrack.attack}s / {selectedTrack.release}s
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1 border-t border-[#242e27]">
              <button
                onClick={() => setIsSaveModalOpen(false)}
                className="px-3 py-1 rounded bg-[#202723] hover:bg-[#2b3530] text-[#a5b5ad]"
              >
                Cancel
              </button>
              <button
                onClick={handleSavePreset}
                className="px-3.5 py-1 rounded bg-[#57d99f] hover:bg-[#6ef3b2] text-stone-950 font-bold flex items-center gap-1 shadow"
              >
                <Bookmark className="w-3.5 h-3.5 fill-stone-950" />
                <span>Save to My Presets</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Full-Width Expanded Waveform View with PRECISE TIMELINE */}
      <div
        className={`flex-1 flex flex-col p-2.5 bg-[#101211] relative transition-colors overflow-hidden ${
          isDropHover ? 'bg-[#18261e] border-2 border-dashed border-[#57d99f]' : ''
        }`}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDropHover(true);
        }}
        onDragLeave={() => setIsDropHover(false)}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDropHover(false);
          const file = e.dataTransfer.files?.[0];
          if (file) handleLoadAudioFile(file);
        }}
      >
        {/* PRECISE TIMELINE RULER: Milliseconds & Seconds & Beat Grid */}
        <div className="h-6 bg-[#151917] border border-[#232c26] rounded-t px-2 flex items-center justify-between text-[8.5px] font-mono text-[#8a9e93] shrink-0 select-none">
          <div className="flex items-center gap-4">
            <span className="font-bold text-[#57d99f]">0ms (0.00s)</span>
            <span>{Math.round((durationSec * 1000) * 0.2)}ms ({(durationSec * 0.2).toFixed(2)}s)</span>
            <span>{Math.round((durationSec * 1000) * 0.4)}ms ({(durationSec * 0.4).toFixed(2)}s)</span>
            <span>{Math.round((durationSec * 1000) * 0.6)}ms ({(durationSec * 0.6).toFixed(2)}s)</span>
            <span>{Math.round((durationSec * 1000) * 0.8)}ms ({(durationSec * 0.8).toFixed(2)}s)</span>
            <span className="font-bold text-[#57d99f]">
              {Math.round(durationSec * 1000)}ms ({durationSec.toFixed(2)}s)
            </span>
          </div>

          {/* Waveform Zoom Controls */}
          <div className="flex items-center gap-1 bg-[#1a201c] p-0.5 rounded border border-[#27352d] text-[8px] font-mono">
            <span className="text-[#6c7d74] px-1 hidden sm:inline">Zoom:</span>
            {[1, 2, 4].map((z) => (
              <button
                key={z}
                onClick={() => setZoomLevel(z)}
                className={`px-1.5 py-0.2 rounded transition-colors ${
                  zoomLevel === z
                    ? 'bg-[#57d99f] text-stone-950 font-bold'
                    : 'text-[#8e9e95] hover:text-white'
                }`}
              >
                {z}x
              </button>
            ))}
          </div>
        </div>

        {/* Interactive Waveform Container */}
        <div
          ref={waveformRef}
          onMouseDown={handleWaveformMouseDown}
          className="flex-1 relative bg-[#131715] rounded-b border-x border-b border-[#232d27] overflow-x-auto overflow-y-hidden cursor-crosshair flex items-center select-none"
          title="Drag Start (left) and End (right) flags to trim sample. Drop audio files directly here."
        >
          {/* Waveform Canvas Area (Scaled by zoomLevel) */}
          <div
            className="h-full relative flex items-center justify-center transition-all duration-75"
            style={{ width: `${100 * zoomLevel}%`, minWidth: '100%' }}
          >
            {/* Shaded Pre-Trim Region */}
            <div
              className="absolute top-0 bottom-0 left-0 bg-stone-950/80 border-r border-[#57d99f]/60 pointer-events-none z-10"
              style={{ width: `${trimStart * 100}%` }}
            />

            {/* Shaded Post-Trim Region */}
            <div
              className="absolute top-0 bottom-0 right-0 bg-stone-950/80 border-l border-[#57d99f]/60 pointer-events-none z-10"
              style={{ width: `${(1 - trimEnd) * 100}%` }}
            />

            {/* Start Trim Flag Handle with Precise Millisecond Badge */}
            <div
              className="absolute top-0 bottom-0 z-20 pointer-events-none -translate-x-1/2"
              style={{ left: `${trimStart * 100}%` }}
            >
              <div className="w-0.5 h-full bg-[#57d99f] shadow-[0_0_8px_rgba(87,217,159,0.8)]" />
              <div className="absolute top-0 left-1/2 -translate-x-1/2 bg-[#57d99f] text-stone-950 font-bold font-mono text-[8px] px-1.5 py-0.5 rounded-b shadow-md whitespace-nowrap">
                START: {startMs}ms
              </div>
            </div>

            {/* End Trim Flag Handle with Precise Millisecond Badge */}
            <div
              className="absolute top-0 bottom-0 z-20 pointer-events-none -translate-x-1/2"
              style={{ left: `${trimEnd * 100}%` }}
            >
              <div className="w-0.5 h-full bg-[#57d99f] shadow-[0_0_8px_rgba(87,217,159,0.8)]" />
              <div className="absolute bottom-0 left-1/2 -translate-x-1/2 bg-[#57d99f] text-stone-950 font-bold font-mono text-[8px] px-1.5 py-0.5 rounded-t shadow-md whitespace-nowrap">
                END: {endMs}ms
              </div>
            </div>

            {/* Genuine High-Resolution AudioBuffer Canvas Waveform */}
            <div className="absolute inset-0 px-2 py-2 pointer-events-none">
              <CanvasWaveform
                bufferId={bufferId}
                peaks={peaks}
                color="#57d99f"
                trimStart={trimStart}
                trimEnd={trimEnd}
              />
            </div>

            {/* Drag & Drop Prompt Overlay */}
            <div className="absolute bottom-2 right-2 text-[9px] font-mono text-[#7e8f86] bg-[#141816]/90 px-2 py-0.5 rounded border border-[#232c26] pointer-events-none">
              Drag & Drop Any Sample (WAV, MP3, FLAC, OGG, M4A)
            </div>
          </div>
        </div>

        {/* BOTTOM PRECISION EDIT CONTROLS BAR: Numeric Millisecond Steppers, Volume, Pitch, Play in Piano Roll */}
        <div className="mt-1.5 bg-[#161a18] border border-[#242b27] rounded p-2 flex flex-wrap items-center justify-between text-xs font-mono gap-3 shrink-0">
          {/* Start Trim Stepper */}
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-[#8e9e95] uppercase font-bold">Start:</span>
            <input
              type="number"
              min={0}
              max={endMs - 10}
              step={10}
              value={startMs}
              onChange={(e) => {
                const val = Number(e.target.value);
                const norm = Math.max(0, Math.min(trimEnd - 0.01, val / (durationSec * 1000)));
                onUpdateTrack(selectedTrack.id, { sampleTrimStart: norm });
              }}
              className="w-18 bg-[#111413] border border-[#28362e] rounded px-1.5 py-0.5 text-[10px] text-[#57d99f] font-mono focus:outline-none focus:border-[#57d99f]"
            />
            <span className="text-[9px] text-[#6c7d74]">ms</span>
          </div>

          {/* End Trim Stepper */}
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-[#8e9e95] uppercase font-bold">End:</span>
            <input
              type="number"
              min={startMs + 10}
              max={Math.round(durationSec * 1000)}
              step={10}
              value={endMs}
              onChange={(e) => {
                const val = Number(e.target.value);
                const norm = Math.min(1, Math.max(trimStart + 0.01, val / (durationSec * 1000)));
                onUpdateTrack(selectedTrack.id, { sampleTrimEnd: norm });
              }}
              className="w-18 bg-[#111413] border border-[#28362e] rounded px-1.5 py-0.5 text-[10px] text-[#57d99f] font-mono focus:outline-none focus:border-[#57d99f]"
            />
            <span className="text-[9px] text-[#6c7d74]">ms</span>
          </div>

          {/* Trimmed Length Readout */}
          <div className="flex items-center gap-1 bg-[#121614] px-2 py-0.5 rounded border border-[#222c25] text-[10px]">
            <span className="text-[#8e9e95]">Active Len:</span>
            <span className="text-[#57d99f] font-bold">{trimmedDurationMs}ms</span>
            <span className="text-[#6c7d74]">({trimmedDurationSec}s)</span>
          </div>

          {/* Pitch Transpose (-24 to +24 semitones) */}
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-[#8e9e95]">Tune:</span>
            <input
              type="range"
              min="-24"
              max="24"
              step="1"
              value={selectedTrack.samplePitchSemitones ?? 0}
              onChange={(e) =>
                onUpdateTrack(selectedTrack.id, { samplePitchSemitones: Number(e.target.value) })
              }
              className="w-16 accent-[#57d99f] h-1 bg-[#252c28] rounded cursor-pointer"
            />
            <span className="text-[9.5px] text-[#57d99f] w-8">
              {(selectedTrack.samplePitchSemitones ?? 0) > 0
                ? `+${selectedTrack.samplePitchSemitones}`
                : `${selectedTrack.samplePitchSemitones ?? 0}`}
              st
            </span>
          </div>

          {/* Volume Slider */}
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-[#8e9e95]">Gain:</span>
            <input
              type="range"
              min="0"
              max="1.5"
              step="0.02"
              value={selectedTrack.volume}
              onChange={(e) =>
                onUpdateTrack(selectedTrack.id, { volume: Number(e.target.value) })
              }
              className="w-16 accent-[#57d99f] h-1 bg-[#252c28] rounded cursor-pointer"
            />
            <span className="text-[9.5px] text-[#57d99f] w-8">
              {Math.round(selectedTrack.volume * 100)}%
            </span>
          </div>

          {/* Reset Trim Button */}
          <button
            onClick={() =>
              onUpdateTrack(selectedTrack.id, {
                sampleTrimStart: 0,
                sampleTrimEnd: 1,
                samplePitchSemitones: 0,
              })
            }
            className="p-1 rounded text-[#6c7d74] hover:text-[#57d99f] hover:bg-[#202723] transition-colors"
            title="Reset Start and End Trim to 100%"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
