/**
 * AbleMini Pi Audio OS - Ableton Style Drum Rack & Simpler Sampler
 * Features:
 * - 4x4 or 6x6 drum pad grid with keyboard triggering
 * - Drag-and-drop local audio files (WAV, MP3, FLAC, OGG, M4A) directly onto any pad
 * - Detailed expanded waveform display with timeline ruler above
 * - Editable sample length and trim controls (start point, end point, volume, pitch transpose, loop)
 * - Built-in procedural sound generator for out-of-the-box readiness
 */

import React, { useRef, useState, useEffect } from 'react';
import {
  Volume2,
  Upload,
  Play,
  RotateCcw,
  Sliders,
  Maximize2,
  Minimize2,
  Layers,
  Sparkles,
  Scissors,
  RefreshCw,
  Music,
  Bookmark,
  Trash2,
  Check,
  X,
} from 'lucide-react';
import { DrumPad, Track } from '../types/daw';
import { AudioEngine } from '../audio/AudioEngine';
import {
  CustomDrumKitPreset,
  getCustomDrumPresets,
  saveCustomDrumPreset,
  deleteCustomDrumPreset,
} from '../utils/presets';

interface DrumRackDeckProps {
  selectedTrack?: Track;
  drumPads: DrumPad[];
  onUpdateDrumPads: (pads: DrumPad[]) => void;
  onUpdateTrack?: (trackId: string, updates: Partial<Track>) => void;
  onOpenDrumRoll?: () => void;
  isRecording?: boolean;
  onLiveRecordHit?: (pad: DrumPad) => void;
  onSwitchKit?: (kitName: '808' | '909' | 'acoustic' | 'lofi' | string, customPads?: DrumPad[]) => void;
  currentKitName?: '808' | '909' | 'acoustic' | 'lofi' | string;
}

export const DrumRackDeck: React.FC<DrumRackDeckProps> = ({
  selectedTrack,
  drumPads,
  onUpdateDrumPads,
  onUpdateTrack,
  onOpenDrumRoll,
  isRecording = false,
  onLiveRecordHit,
  onSwitchKit,
  currentKitName = '808',
}) => {
  const [selectedPadId, setSelectedPadId] = useState<number>(0);
  const [gridSize, setGridSize] = useState<'4x4' | '6x6'>('4x4');
  const [activePadAnimation, setActivePadAnimation] = useState<number | null>(null);
  const [isExpandedWaveform, setIsExpandedWaveform] = useState<boolean>(false);
  const [isDraggingStart, setIsDraggingStart] = useState<boolean>(false);
  const [isDraggingEnd, setIsDraggingEnd] = useState<boolean>(false);

  // Custom Drum Kits Presets State
  const [isSaveKitModalOpen, setIsSaveKitModalOpen] = useState<boolean>(false);
  const [kitNameInput, setKitNameInput] = useState<string>('');
  const [customKits, setCustomKits] = useState<CustomDrumKitPreset[]>(() => getCustomDrumPresets());
  const [saveKitNotice, setSaveKitNotice] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const waveformContainerRef = useRef<HTMLDivElement | null>(null);

  const refreshCustomKits = () => {
    setCustomKits(getCustomDrumPresets());
  };

  const handleSaveCurrentKit = () => {
    const name = kitNameInput.trim() || `Custom Drum Kit ${customKits.length + 1}`;
    const saved = saveCustomDrumPreset(name, drumPads);
    setCustomKits(getCustomDrumPresets());
    setIsSaveKitModalOpen(false);
    setSaveKitNotice(`Saved "${saved.name}" to Drum Presets!`);
    setTimeout(() => setSaveKitNotice(null), 3000);
  };

  const handleLoadCustomKit = (preset: CustomDrumKitPreset) => {
    onUpdateDrumPads(preset.pads);
    if (onSwitchKit) {
      onSwitchKit(preset.name, preset.pads);
    }
  };

  const handleDeleteCustomKit = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    const updated = deleteCustomDrumPreset(id);
    setCustomKits(updated);
  };

  const audioEngine = AudioEngine.getInstance();
  const currentPad = drumPads[selectedPadId] || drumPads[0];

  // Number of pads to display (16 for 4x4, 36 for 6x6)
  const displayPads = gridSize === '4x4' ? drumPads.slice(0, 16) : drumPads;

  // Keyboard shortcut listener for drum pad triggers
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't trigger if user is typing in an input field
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) return;

      const key = e.key.toUpperCase();
      const pad = drumPads.find((p) => p.keyTrigger.toUpperCase() === key);
      if (pad && selectedTrack) {
        triggerPad(pad);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [drumPads, selectedTrack]);

  // Trigger drum pad playback with visual pop
  const triggerPad = (pad: DrumPad) => {
    if (!selectedTrack) return;
    audioEngine.initContext();
    audioEngine.triggerDrumPad(pad, selectedTrack.id);
    setActivePadAnimation(pad.id);
    setTimeout(() => setActivePadAnimation(null), 120);

    // Live recording support
    if (isRecording && onLiveRecordHit) {
      onLiveRecordHit(pad);
    }
  };

  // Handle local audio file drop onto a specific pad
  const handleDropOnPad = async (padId: number, file: File) => {
    try {
      const res = await audioEngine.decodeAudioFile(file);
      const updated = drumPads.map((p) => {
        if (p.id === padId) {
          return {
            ...p,
            name: file.name.replace(/\.[^/.]+$/, '').substring(0, 16),
            sampleFileName: file.name,
            bufferId: res.bufferId,
            peaks: res.peaks,
            durationSeconds: Math.round(res.buffer.duration * 100) / 100,
            trimStart: 0,
            trimEnd: 1,
          };
        }
        return p;
      });
      onUpdateDrumPads(updated);
      setSelectedPadId(padId);
    } catch (err) {
      console.error('Failed to decode dropped drum sample', err);
    }
  };

  // Swap sounds and settings between two drum pads
  const handleSwapPads = (padAId: number, padBId: number) => {
    if (padAId === padBId) return;
    const padA = drumPads.find((p) => p.id === padAId);
    const padB = drumPads.find((p) => p.id === padBId);
    if (!padA || !padB) return;

    const updated = drumPads.map((p) => {
      if (p.id === padAId) {
        return {
          ...p,
          name: padB.name,
          soundType: padB.soundType,
          bufferId: padB.bufferId,
          sampleFileName: padB.sampleFileName,
          peaks: padB.peaks,
          durationSeconds: padB.durationSeconds,
          trimStart: padB.trimStart,
          trimEnd: padB.trimEnd,
          volume: padB.volume,
          pitchSemitones: padB.pitchSemitones,
          pan: padB.pan,
          isLoop: padB.isLoop,
        };
      }
      if (p.id === padBId) {
        return {
          ...p,
          name: padA.name,
          soundType: padA.soundType,
          bufferId: padA.bufferId,
          sampleFileName: padA.sampleFileName,
          peaks: padA.peaks,
          durationSeconds: padA.durationSeconds,
          trimStart: padA.trimStart,
          trimEnd: padA.trimEnd,
          volume: padA.volume,
          pitchSemitones: padA.pitchSemitones,
          pan: padA.pan,
          isLoop: padA.isLoop,
        };
      }
      return p;
    });

    onUpdateDrumPads(updated);
    setSelectedPadId(padBId);
  };

  // Crop / Cut pad sample
  const handleCropCurrentPad = () => {
    if (!currentPad.bufferId) return;
    audioEngine.initContext();
    const res = audioEngine.cropAudioBuffer(currentPad.bufferId, currentPad.trimStart, currentPad.trimEnd);
    if (res) {
      updateCurrentPad({
        bufferId: res.bufferId,
        peaks: res.peaks,
        durationSeconds: Math.round(res.buffer.duration * 100) / 100,
        trimStart: 0,
        trimEnd: 1,
      });
    }
  };

  // Reverse pad sample
  const handleReverseCurrentPad = () => {
    if (!currentPad.bufferId) return;
    audioEngine.initContext();
    const res = audioEngine.reverseAudioBuffer(currentPad.bufferId);
    if (res) {
      updateCurrentPad({
        bufferId: res.bufferId,
        peaks: res.peaks,
      });
    }
  };

  // Update selected pad parameter
  const updateCurrentPad = (updates: Partial<DrumPad>) => {
    const updated = drumPads.map((p) =>
      p.id === currentPad.id ? { ...p, ...updates } : p
    );
    onUpdateDrumPads(updated);
  };

  // Interactive mouse dragging for waveform trim start / end markers
  const handleWaveformMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!waveformContainerRef.current) return;
    const rect = waveformContainerRef.current.getBoundingClientRect();
    const clickNorm = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));

    const distToStart = Math.abs(clickNorm - currentPad.trimStart);
    const distToEnd = Math.abs(clickNorm - currentPad.trimEnd);

    if (distToStart < distToEnd || clickNorm < currentPad.trimStart) {
      setIsDraggingStart(true);
      updateCurrentPad({ trimStart: Math.min(clickNorm, currentPad.trimEnd - 0.02) });
    } else {
      setIsDraggingEnd(true);
      updateCurrentPad({ trimEnd: Math.max(clickNorm, currentPad.trimStart + 0.02) });
    }
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDraggingStart && !isDraggingEnd) return;
      if (!waveformContainerRef.current) return;
      const rect = waveformContainerRef.current.getBoundingClientRect();
      const norm = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));

      if (isDraggingStart) {
        updateCurrentPad({ trimStart: Math.min(norm, currentPad.trimEnd - 0.02) });
      } else if (isDraggingEnd) {
        updateCurrentPad({ trimEnd: Math.max(norm, currentPad.trimStart + 0.02) });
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
  }, [isDraggingStart, isDraggingEnd, currentPad]);

  return (
    <div className="flex-1 flex flex-col bg-[#141615] select-none text-[#d6ded9] overflow-hidden">
      {/* Top Deck Toolbar */}
      <div className="h-7 bg-[#171a18] border-b border-[#242b27] px-3 flex items-center justify-between text-xs shrink-0">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 font-bold text-[#e6ece9]">
            <Layers className="w-3.5 h-3.5 text-[#57d99f]" />
            <span>Drum Rack & Simpler</span>
          </div>

          {/* Kit Switcher Pill & Custom Presets */}
          <div className="flex items-center gap-1.5">
            {onSwitchKit && (
              <div className="flex items-center gap-0.5 bg-[#1c221f] rounded p-0.5 border border-[#27322b] text-[10px] font-mono">
                <span className="text-[9px] text-[#7e8f86] px-1 hidden md:inline">Kit:</span>
                {[
                  { id: '808' as const, label: '808 Trap' },
                  { id: '909' as const, label: '909 Techno' },
                  { id: 'acoustic' as const, label: 'Acoustic' },
                  { id: 'lofi' as const, label: 'Lo-Fi' },
                ].map((k) => (
                  <button
                    key={k.id}
                    onClick={() => onSwitchKit(k.id)}
                    className={`px-1.5 py-0.2 rounded transition-colors ${
                      currentKitName === k.id
                        ? 'bg-[#57d99f] text-stone-950 font-bold'
                        : 'text-[#8e9e95] hover:text-white'
                    }`}
                    title={`Switch Drum Rack to ${k.label} preset`}
                  >
                    {k.label}
                  </button>
                ))}

                {/* My Custom Kits Dropdown */}
                <div className="relative group border-l border-[#27352d] pl-0.5 ml-0.5">
                  <button
                    onClick={refreshCustomKits}
                    className={`px-1.5 py-0.2 rounded transition-colors flex items-center gap-1 ${
                      customKits.some((k) => k.name === currentKitName)
                        ? 'bg-[#57d99f] text-stone-950 font-bold'
                        : 'text-[#8e9e95] hover:text-white'
                    }`}
                    title="Browse and load your custom drum kit presets"
                  >
                    <span>My Kits ({customKits.length}) ▾</span>
                  </button>

                  <div className="hidden group-hover:flex flex-col absolute left-0 top-full bg-[#1b211e] border border-[#2c3731] rounded shadow-2xl py-1.5 z-50 w-52 text-[10px]">
                    <div className="px-2.5 py-1 text-[8.5px] uppercase font-mono font-bold text-[#57d99f] border-b border-[#252f29] flex items-center justify-between">
                      <span>Saved Drum Kits</span>
                      <span className="text-[#7e8f86]">{customKits.length} kits</span>
                    </div>

                    {customKits.length > 0 ? (
                      <div className="max-h-40 overflow-y-auto py-0.5">
                        {customKits.map((ck) => (
                          <div
                            key={ck.id}
                            onClick={() => handleLoadCustomKit(ck)}
                            className="px-2.5 py-1 hover:bg-[#27352d] text-[#e6ece9] hover:text-white flex items-center justify-between cursor-pointer group/item"
                          >
                            <div className="truncate pr-1">
                              <div className="font-semibold truncate">{ck.name}</div>
                              <div className="text-[8px] font-mono text-[#7e8f86]">
                                {ck.pads.length} pads • {new Date(ck.createdAt).toLocaleDateString()}
                              </div>
                            </div>
                            <button
                              onClick={(e) => handleDeleteCustomKit(e, ck.id)}
                              className="text-[#6c7d74] hover:text-red-400 p-1 opacity-0 group-hover/item:opacity-100 transition-opacity"
                              title="Delete this custom drum kit"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="px-2.5 py-2 text-[8.5px] text-[#6c7d74] italic">
                        No custom drum kits saved yet. Click &quot;Save Kit&quot; to store your customized pads!
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Save Current Drum Kit Button */}
            <button
              onClick={() => {
                setKitNameInput(`Custom ${currentKitName} Kit`);
                setIsSaveKitModalOpen(true);
              }}
              className="flex items-center gap-1 text-[10px] text-[#57d99f] hover:text-white px-2 py-0.5 rounded bg-[#1f2823] hover:bg-[#2a3830] border border-[#2c3d33] transition-colors font-semibold"
              title="Save all current drum pads and samples as a custom drum kit preset"
            >
              <Bookmark className="w-3 h-3 text-[#57d99f]" />
              <span className="hidden sm:inline">Save Kit</span>
            </button>
          </div>

          {/* Grid Toggle: 4x4 vs 6x6 */}
          <div className="flex items-center gap-1 bg-[#1c221f] rounded p-0.5 border border-[#27322b] text-[10px] font-mono hidden lg:flex">
            <button
              onClick={() => setGridSize('4x4')}
              className={`px-1.5 py-0.2 rounded transition-colors ${
                gridSize === '4x4'
                  ? 'bg-[#57d99f] text-stone-950 font-bold'
                  : 'text-[#8e9e95] hover:text-white'
              }`}
            >
              4x4
            </button>
            <button
              onClick={() => setGridSize('6x6')}
              className={`px-1.5 py-0.2 rounded transition-colors ${
                gridSize === '6x6'
                  ? 'bg-[#57d99f] text-stone-950 font-bold'
                  : 'text-[#8e9e95] hover:text-white'
              }`}
            >
              6x6
            </button>
          </div>

          <span className="text-[10px] text-[#6c7d74] font-mono hidden xl:inline">
            Active: <strong className="text-[#57d99f]">{currentPad.name}</strong>
          </span>
        </div>

        <div className="flex items-center gap-2">
          {onOpenDrumRoll && (
            <button
              onClick={onOpenDrumRoll}
              className="flex items-center gap-1 text-[10px] text-stone-950 bg-[#57d99f] hover:bg-[#6ef0b4] font-bold px-2 py-0.5 rounded shadow transition-all"
              title="Open Piano Roll / Drum Sequencer to place hits and patterns across time"
            >
              <Music className="w-3 h-3" />
              <span>Sequence in Drum Roll ➔</span>
            </button>
          )}

          {/* Waveform Fullscreen Expand Toggle */}
          <button
            onClick={() => setIsExpandedWaveform(!isExpandedWaveform)}
            className="flex items-center gap-1 text-[10px] text-[#8e9e95] hover:text-[#57d99f] px-1.5 py-0.5 rounded bg-[#1f2522] border border-[#2b352f]"
            title={isExpandedWaveform ? 'Show Drum Pads' : 'Expand Waveform Detail'}
          >
            {isExpandedWaveform ? (
              <>
                <Minimize2 className="w-3 h-3" />
                <span>Show Pads</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-3 h-3" />
                <span>Expand Waveform</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Save Kit Success Notice */}
      {saveKitNotice && (
        <div className="h-5 bg-[#1f382a] border-b border-[#2d523e] text-[#57d99f] px-3 flex items-center justify-between text-[9px] font-mono shrink-0">
          <div className="flex items-center gap-1.5">
            <Check className="w-3 h-3 text-[#57d99f]" />
            <span>{saveKitNotice}</span>
          </div>
          <button onClick={() => setSaveKitNotice(null)} className="text-[#8e9e95] hover:text-white">
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Save Custom Drum Kit Modal Dialog */}
      {isSaveKitModalOpen && (
        <div className="absolute inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-[#171b19] border border-[#2d3a32] rounded-md p-4 w-96 max-w-full shadow-2xl space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-[#242e27] pb-2">
              <div className="flex items-center gap-2 font-bold text-white">
                <Bookmark className="w-4 h-4 text-[#57d99f]" />
                <span>Save Custom Drum Kit Preset</span>
              </div>
              <button
                onClick={() => setIsSaveKitModalOpen(false)}
                className="text-[#6c7d74] hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] uppercase font-mono font-bold text-[#8e9e95] block">
                Drum Kit Name
              </label>
              <input
                type="text"
                autoFocus
                value={kitNameInput}
                onChange={(e) => setKitNameInput(e.target.value)}
                placeholder="e.g. My Drill 808s, Vinyl BoomBap, Acoustic Studio..."
                className="w-full bg-[#111413] border border-[#2a362f] rounded px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#57d99f]"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSaveCurrentKit();
                  if (e.key === 'Escape') setIsSaveKitModalOpen(false);
                }}
              />
            </div>

            {/* Kit Summary */}
            <div className="bg-[#111413] border border-[#222a25] rounded p-2 text-[9.5px] font-mono space-y-1 text-[#8e9e95]">
              <div className="flex justify-between">
                <span>Pads Stored:</span>
                <span className="text-[#57d99f] font-bold">{drumPads.length} Drum Pads</span>
              </div>
              <div className="flex justify-between">
                <span>Custom Samples / Sound Types:</span>
                <span className="text-white">
                  {drumPads.filter((p) => p.sampleFileName).length} Custom Audio Files
                </span>
              </div>
              <div className="text-[8.5px] text-[#6c7d74] pt-1">
                Saves all pad sound types, trims, volumes, and pitches so you can reuse this kit anytime.
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1 border-t border-[#242e27]">
              <button
                onClick={() => setIsSaveKitModalOpen(false)}
                className="px-3 py-1 rounded bg-[#202723] hover:bg-[#2b3530] text-[#a5b5ad]"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveCurrentKit}
                className="px-3.5 py-1 rounded bg-[#57d99f] hover:bg-[#6ef3b2] text-stone-950 font-bold flex items-center gap-1 shadow"
              >
                <Bookmark className="w-3.5 h-3.5 fill-stone-950" />
                <span>Save Kit Preset</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Body: Drum Pads + Ableton Simpler Waveform Editor */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left: 4x4 or 6x6 Drum Pad Grid (hidden if expanded waveform) */}
        {!isExpandedWaveform && (
          <div className="w-80 border-r border-[#242b27] p-2 flex flex-col bg-[#161917] shrink-0">
            <div className="flex items-center justify-between pb-1.5 text-[9px] uppercase font-mono text-[#6c7d74]">
              <span>Drag & Drop Any Sample Onto Pad</span>
              <span>Keys 1-4, Q-R</span>
            </div>

            {/* Grid of Pads */}
            <div
              className={`flex-1 grid gap-1.5 ${
                gridSize === '4x4' ? 'grid-cols-4 grid-rows-4' : 'grid-cols-6 grid-rows-6'
              }`}
            >
              {displayPads.map((pad) => {
                const isSelected = pad.id === selectedPadId;
                const isTriggered = activePadAnimation === pad.id;

                return (
                  <div
                    key={pad.id}
                    draggable={true}
                    onDragStart={(e) => {
                      e.dataTransfer.setData('text/pad-id', pad.id.toString());
                      e.dataTransfer.setData('text/plain', pad.id.toString());
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    onClick={() => {
                      setSelectedPadId(pad.id);
                      triggerPad(pad);
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      const file = e.dataTransfer.files?.[0];
                      if (file) {
                        handleDropOnPad(pad.id, file);
                        return;
                      }
                      const fromIdStr = e.dataTransfer.getData('text/pad-id') || e.dataTransfer.getData('text/plain');
                      if (fromIdStr) {
                        const fromId = parseInt(fromIdStr, 10);
                        if (!isNaN(fromId) && fromId !== pad.id) {
                          handleSwapPads(fromId, pad.id);
                        }
                      }
                    }}
                    className={`rounded-sm border p-1 flex flex-col justify-between cursor-pointer transition-all duration-75 relative overflow-hidden select-none ${
                      isTriggered
                        ? 'scale-95 bg-[#57d99f] border-[#7fffd4] text-stone-950 shadow-md shadow-[#57d99f]/60'
                        : isSelected
                        ? 'bg-[#222c26] border-[#57d99f] text-[#e6ece9]'
                        : 'bg-[#1a1e1c] border-[#26312a] text-[#8e9e95] hover:bg-[#202723] hover:border-[#35433a]'
                    }`}
                    title={`Click or press [${pad.keyTrigger}] to play. Drag & drop onto another pad to swap, or drop an audio file.`}
                  >
                    {/* Top Row: Key shortcut & Pad number */}
                    <div className="flex items-center justify-between text-[8px] font-mono leading-none">
                      <span
                        className={`px-1 py-0.2 rounded font-bold ${
                          isSelected ? 'bg-[#57d99f] text-stone-950' : 'bg-[#141615] text-[#7a8a81]'
                        }`}
                      >
                        {pad.keyTrigger}
                      </span>
                      <span className="opacity-40">#{pad.id + 1}</span>
                    </div>

                    {/* Mini Waveform preview inside pad */}
                    <div className="h-3 my-0.5 flex items-center justify-center opacity-70">
                      <svg className="w-full h-full" preserveAspectRatio="none" viewBox="0 0 20 10">
                        <path
                          d={pad.peaks
                            .slice(0, 20)
                            .map((p, idx) => `M ${idx} ${5 - p * 4} L ${idx} ${5 + p * 4}`)
                            .join(' ')}
                          stroke={isTriggered ? '#101312' : isSelected ? '#57d99f' : '#6b7d73'}
                          strokeWidth="1.2"
                        />
                      </svg>
                    </div>

                    {/* Pad Name */}
                    <div className="text-[8.5px] font-bold truncate leading-tight">
                      {pad.name}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Right: Ableton Simpler Detailed Waveform Editor */}
        <div className="flex-1 flex flex-col bg-[#121513] overflow-hidden">
          {/* Header Strip with Pad Info & File Drop Prompt */}
          <div className="h-7 bg-[#151916] border-b border-[#222925] px-3 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <span
                className="w-2.5 h-2.5 rounded-full"
                style={{ backgroundColor: currentPad.color || '#57d99f' }}
              />
              <span className="font-bold text-[#e6ece9]">
                {currentPad.name}
              </span>
              <span className="text-[9px] font-mono text-[#6c7d74]">
                {currentPad.sampleFileName ? `File: ${currentPad.sampleFileName}` : 'Built-in Audio Sample'}
              </span>
            </div>

            {/* Pad Action Buttons: Crop, Reverse, Swap Pad, Load File */}
            <div className="flex items-center gap-1.5">
              {currentPad.bufferId && (
                <>
                  <button
                    onClick={handleCropCurrentPad}
                    className="flex items-center gap-1 text-[10px] text-[#e6ece9] hover:text-white px-2 py-0.5 rounded bg-[#1e2722] hover:bg-[#28352e] border border-[#2e3e34] transition-colors"
                    title="Crop / Cut Pad Sample"
                  >
                    <Scissors className="w-3 h-3 text-[#57d99f]" />
                    <span>Crop / Cut</span>
                  </button>

                  <button
                    onClick={handleReverseCurrentPad}
                    className="flex items-center gap-1 text-[10px] text-[#e6ece9] hover:text-white px-2 py-0.5 rounded bg-[#1e2722] hover:bg-[#28352e] border border-[#2e3e34] transition-colors"
                    title="Reverse Pad Sample"
                  >
                    <RotateCcw className="w-3 h-3 text-[#9be28f]" />
                    <span>Reverse</span>
                  </button>
                </>
              )}

              {/* Swap with another pad dropdown */}
              <div className="relative group">
                <button
                  className="flex items-center gap-1 text-[10px] text-[#57d99f] hover:text-white px-2 py-0.5 rounded bg-[#1e2722] hover:bg-[#28352e] border border-[#2e3e34] transition-colors"
                  title="Swap this pad sound with another pad"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Swap Pad ▾</span>
                </button>
                <div className="hidden group-hover:flex flex-col absolute right-0 top-full bg-[#1b211e] border border-[#2c3731] rounded shadow-xl py-1 z-50 w-44 max-h-48 overflow-y-auto text-[10px]">
                  <span className="px-2 py-0.5 text-[8.5px] uppercase font-mono text-[#6c7d74] block border-b border-[#242d27]">
                    Swap With Pad:
                  </span>
                  {drumPads.map((otherPad) => {
                    if (otherPad.id === currentPad.id) return null;
                    return (
                      <button
                        key={otherPad.id}
                        onClick={() => handleSwapPads(currentPad.id, otherPad.id)}
                        className="px-2.5 py-1 text-left hover:bg-[#57d99f] hover:text-stone-950 flex items-center justify-between"
                      >
                        <span className="truncate">#{otherPad.id + 1} {otherPad.name}</span>
                        <span className="font-mono text-[8.5px] opacity-60">[{otherPad.keyTrigger}]</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-1 text-[10px] text-[#d6ded9] hover:text-white px-2 py-0.5 rounded bg-[#1e2722] hover:bg-[#28352e] border border-[#2e3e34] transition-colors"
                title="Load any WAV, MP3, FLAC, OGG, or M4A file"
              >
                <Upload className="w-3 h-3 text-[#57d99f]" />
                <span>Load File</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*,.mp3,.wav,.ogg,.flac,.m4a,.aac"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    handleDropOnPad(currentPad.id, file);
                    e.target.value = '';
                  }
                }}
              />
            </div>
          </div>

          {/* Interactive Waveform Display with Timeline Ruler Above (Ableton Simpler) */}
          <div
            className="flex-1 flex flex-col p-3 relative overflow-hidden"
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              const file = e.dataTransfer.files?.[0];
              if (file) handleDropOnPad(currentPad.id, file);
            }}
          >
            {/* Timeline Ruler Above Waveform */}
            <div className="h-5 bg-[#171b18] border-t border-x border-[#28332c] rounded-t flex items-center justify-between px-2 text-[8.5px] font-mono text-[#6c7d74]">
              <span>0ms</span>
              <span>{Math.round((currentPad.durationSeconds * 1000) * 0.25)}ms</span>
              <span>{Math.round((currentPad.durationSeconds * 1000) * 0.5)}ms</span>
              <span>{Math.round((currentPad.durationSeconds * 1000) * 0.75)}ms</span>
              <span>{Math.round(currentPad.durationSeconds * 1000)}ms</span>
            </div>

            {/* Interactive Waveform Canvas Container */}
            <div
              ref={waveformContainerRef}
              onMouseDown={handleWaveformMouseDown}
              className="flex-1 bg-[#0e1110] border border-[#28332c] rounded-b relative cursor-crosshair overflow-hidden flex items-center justify-center group"
              title="Click and drag to set start & end trim points"
            >
              {/* Dimmed Out regions outside trim */}
              <div
                className="absolute top-0 bottom-0 left-0 bg-black/70 z-10 pointer-events-none"
                style={{ width: `${currentPad.trimStart * 100}%` }}
              />
              <div
                className="absolute top-0 bottom-0 right-0 bg-black/70 z-10 pointer-events-none"
                style={{ width: `${(1 - currentPad.trimEnd) * 100}%` }}
              />

              {/* Start Trim Marker Flag */}
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-[#57d99f] z-20 pointer-events-none"
                style={{ left: `${currentPad.trimStart * 100}%` }}
              >
                <div className="absolute top-0 -left-1 px-1 py-0.2 bg-[#57d99f] text-stone-950 font-bold font-mono text-[8px] rounded-xs shadow">
                  S
                </div>
              </div>

              {/* End Trim Marker Flag */}
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-[#57d99f] z-20 pointer-events-none"
                style={{ left: `${currentPad.trimEnd * 100}%` }}
              >
                <div className="absolute bottom-0 -left-1 px-1 py-0.2 bg-[#57d99f] text-stone-950 font-bold font-mono text-[8px] rounded-xs shadow">
                  E
                </div>
              </div>

              {/* Center Baseline */}
              <div className="absolute left-0 right-0 h-px bg-[#1d2621] z-0" />

              {/* SVG Waveform Visualization */}
              <svg className="w-full h-full z-5 px-1" preserveAspectRatio="none" viewBox="0 0 100 100">
                <path
                  d={
                    currentPad.peaks && currentPad.peaks.length > 0
                      ? currentPad.peaks
                          .map((p, idx) => {
                            const x = (idx / (currentPad.peaks.length - 1)) * 100;
                            const y1 = 50 - p * 44;
                            const y2 = 50 + p * 44;
                            return `M ${x} ${y1} L ${x} ${y2}`;
                          })
                          .join(' ')
                      : 'M 0 50 Q 25 15 50 50 T 100 50'
                  }
                  stroke="#57d99f"
                  strokeWidth="1.6"
                />
              </svg>

              {/* Floating Trigger Audition Button */}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  triggerPad(currentPad);
                }}
                className="absolute right-3 bottom-3 p-2 rounded-full bg-[#57d99f] hover:bg-[#6ef3b2] text-stone-950 shadow-lg shadow-[#57d99f]/30 z-30 transition-transform active:scale-90"
                title="Play Sample"
              >
                <Play className="w-4 h-4 fill-current" />
              </button>
            </div>

            {/* Simpler Controls Bar: Trim sliders, Volume, Pitch Transpose, Loop */}
            <div className="h-14 mt-2 bg-[#161a18] border border-[#242b27] rounded p-2 flex items-center justify-between text-xs font-mono gap-4">
              {/* Start Trim Slider */}
              <div className="flex-1 space-y-1">
                <div className="flex justify-between text-[10px] text-[#8e9e95]">
                  <span>Start Trim</span>
                  <span className="text-[#57d99f]">
                    {(currentPad.trimStart * (currentPad.durationSeconds * 1000)).toFixed(0)}ms
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="0.95"
                  step="0.01"
                  value={currentPad.trimStart}
                  onChange={(e) =>
                    updateCurrentPad({
                      trimStart: Math.min(Number(e.target.value), currentPad.trimEnd - 0.02),
                    })
                  }
                  className="w-full accent-[#57d99f] h-1 bg-[#252c28] rounded cursor-pointer"
                />
              </div>

              {/* End Trim Slider */}
              <div className="flex-1 space-y-1">
                <div className="flex justify-between text-[10px] text-[#8e9e95]">
                  <span>End Trim</span>
                  <span className="text-[#57d99f]">
                    {(currentPad.trimEnd * (currentPad.durationSeconds * 1000)).toFixed(0)}ms
                  </span>
                </div>
                <input
                  type="range"
                  min="0.05"
                  max="1"
                  step="0.01"
                  value={currentPad.trimEnd}
                  onChange={(e) =>
                    updateCurrentPad({
                      trimEnd: Math.max(Number(e.target.value), currentPad.trimStart + 0.02),
                    })
                  }
                  className="w-full accent-[#57d99f] h-1 bg-[#252c28] rounded cursor-pointer"
                />
              </div>

              {/* Pitch Transpose (-24 to +24 semitones) */}
              <div className="w-28 space-y-1">
                <div className="flex justify-between text-[10px] text-[#8e9e95]">
                  <span>Pitch</span>
                  <span className="text-[#57d99f]">
                    {currentPad.pitchSemitones > 0 ? `+${currentPad.pitchSemitones}` : currentPad.pitchSemitones} st
                  </span>
                </div>
                <input
                  type="range"
                  min="-24"
                  max="24"
                  step="1"
                  value={currentPad.pitchSemitones || 0}
                  onChange={(e) => updateCurrentPad({ pitchSemitones: Number(e.target.value) })}
                  className="w-full accent-[#57d99f] h-1 bg-[#252c28] rounded cursor-pointer"
                />
              </div>

              {/* Volume Slider */}
              <div className="w-28 space-y-1">
                <div className="flex justify-between text-[10px] text-[#8e9e95]">
                  <span>Volume</span>
                  <span className="text-[#57d99f]">
                    {Math.round((currentPad.volume || 1.0) * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="1.5"
                  step="0.02"
                  value={currentPad.volume || 1.0}
                  onChange={(e) => updateCurrentPad({ volume: Number(e.target.value) })}
                  className="w-full accent-[#57d99f] h-1 bg-[#252c28] rounded cursor-pointer"
                />
              </div>

              {/* Reset Trim Button */}
              <button
                onClick={() => updateCurrentPad({ trimStart: 0, trimEnd: 1, pitchSemitones: 0, volume: 1.0 })}
                className="p-1 rounded text-[#6c7d74] hover:text-[#57d99f] hover:bg-[#202723] transition-colors"
                title="Reset Trim and Pitch"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
