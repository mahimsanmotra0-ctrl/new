/**
 * AbleMini Pi Audio OS - MIDI Studio & Mapping Manager
 * Full MIDI Freedom: Hardware controller status, Launchkey MK4 quick presets,
 * real-time zero-delay activity monitor, and custom MIDI Learn matrix.
 */

import React, { useState } from 'react';
import {
  Sliders,
  Zap,
  Check,
  Trash2,
  X,
  RefreshCw,
  Radio,
  SlidersHorizontal,
  Volume2,
  Music,
  Gauge,
  Play,
  RotateCcw,
} from 'lucide-react';
import {
  MidiMapping,
  MidiTargetAction,
  WebMidiDevice,
  MidiActivityEvent,
} from '../utils/midiManager';

interface MidiSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  devices: WebMidiDevice[];
  mappings: MidiMapping[];
  isLearning: boolean;
  learningTarget: MidiTargetAction | null;
  onStartLearning: (target: MidiTargetAction, trackIndex?: number, padIndex?: number) => void;
  onCancelLearning: () => void;
  onDeleteMapping: (id: string) => void;
  onClearAll: () => void;
  onLoadPreset: (preset: 'launchkey' | 'generic') => void;
  lastActivity: MidiActivityEvent | null;
  trackCount: number;
  onTriggerTestNote: () => void;
}

export const MidiSettingsModal: React.FC<MidiSettingsModalProps> = ({
  isOpen,
  onClose,
  devices,
  mappings,
  isLearning,
  learningTarget,
  onStartLearning,
  onCancelLearning,
  onDeleteMapping,
  onClearAll,
  onLoadPreset,
  lastActivity,
  trackCount,
  onTriggerTestNote,
}) => {
  const [selectedLearnAction, setSelectedLearnAction] = useState<MidiTargetAction>('activeTrackCutoff');
  const [selectedTrackIdx, setSelectedTrackIdx] = useState<number>(0);
  const [selectedPadIdx, setSelectedPadIdx] = useState<number>(0);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="relative w-full max-w-2xl bg-[#181b1a] border border-[#2d3731] rounded-lg shadow-2xl flex flex-col max-h-[88vh] text-[#d6ded9] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-[#141615] border-b border-[#252c28]">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded bg-[#57d99f]/10 border border-[#57d99f]/40 flex items-center justify-center text-[#57d99f]">
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </div>
            <div>
              <h3 className="text-xs font-bold tracking-wide text-white uppercase flex items-center gap-2">
                External MIDI & Custom Mapping Studio
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#57d99f]/20 text-[#57d99f] border border-[#57d99f]/30">
                  Zero Delay Engine
                </span>
              </h3>
              <p className="text-[11px] text-[#8e9e95]">
                Novation Launchkey MK4, MPK, KeyLab, pads, keys, faders & custom CC mapping
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded text-[#7e8f86] hover:text-white hover:bg-[#252c28] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
          {/* Section 1: Connected Devices & Latency */}
          <div className="bg-[#1e2220] border border-[#2b332e] rounded-md p-3">
            <div className="flex items-center justify-between mb-2">
              <span className="font-semibold text-white flex items-center gap-1.5">
                <Radio className="w-3.5 h-3.5 text-[#57d99f]" />
                Connected Hardware Controllers
              </span>
              <div className="flex items-center gap-2">
                <button
                  onClick={onTriggerTestNote}
                  className="px-2 py-0.5 rounded bg-[#27302b] hover:bg-[#323d37] border border-[#37443d] text-[10px] text-[#57d99f] flex items-center gap-1"
                  title="Audition zero-latency note trigger"
                >
                  <Play className="w-2.5 h-2.5 fill-current" />
                  <span>Test C4 Trigger</span>
                </button>
                <span className="text-[10px] font-mono text-[#8e9e95]">
                  Hot-Plug: <span className="text-[#57d99f]">Auto Active</span>
                </span>
              </div>
            </div>

            {devices.length === 0 ? (
              <div className="p-2.5 rounded bg-[#161817] border border-[#252c28] text-[#a5b5ad] flex items-center justify-between">
                <div>
                  <p className="font-medium text-amber-300">Ready for MIDI Controller</p>
                  <p className="text-[11px] text-[#7e8f86]">
                    Plug your Novation Launchkey MK4 49 or any USB/Bluetooth MIDI keyboard. Web MIDI detects it automatically without refresh!
                  </p>
                </div>
                <div className="w-2 h-2 rounded-full bg-amber-400 animate-pulse shrink-0 ml-3" />
              </div>
            ) : (
              <div className="space-y-1.5">
                {devices.map((dev) => (
                  <div
                    key={dev.id}
                    className="p-2 rounded bg-[#161817] border border-[#28322c] flex items-center justify-between"
                  >
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 rounded-full bg-[#57d99f] shadow-sm shadow-[#57d99f]/80" />
                      <div>
                        <span className="font-bold text-white text-[12px]">{dev.name}</span>
                        <span className="ml-2 text-[10px] text-[#7e8f86]">
                          {dev.manufacturer || 'MIDI Controller'}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 font-mono text-[10px] text-[#57d99f]">
                      <Gauge className="w-3 h-3 text-[#57d99f]" />
                      <span>Direct Driver &lt; 1ms Latency</span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Live Activity Monitor */}
            {lastActivity && (
              <div className="mt-2.5 pt-2 border-t border-[#28322c] flex items-center justify-between font-mono text-[10px]">
                <div className="flex items-center gap-2">
                  <span className="text-[#7e8f86]">Last Hardware Activity:</span>
                  <span className="text-[#57d99f] font-bold uppercase">
                    {lastActivity.type}
                  </span>
                  <span className="text-white">
                    #{lastActivity.number} (Val: {lastActivity.value})
                  </span>
                  <span className="text-[#7e8f86]">Ch: {lastActivity.channel}</span>
                </div>
                <div className="text-[#57d99f]">
                  ⚡ Latency: {lastActivity.latencyMs} ms
                </div>
              </div>
            )}
          </div>

          {/* Section 2: Quick Presets */}
          <div className="bg-[#1e2220] border border-[#2b332e] rounded-md p-3">
            <span className="font-semibold text-white mb-2 block">
              Quick Hardware Controller Presets
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => onLoadPreset('launchkey')}
                className="p-2 text-left rounded bg-[#171a19] hover:bg-[#252b27] border border-[#2c3730] hover:border-[#57d99f] transition-all group"
              >
                <div className="font-bold text-[#57d99f] group-hover:text-white flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5" />
                  Novation Launchkey MK4 49
                </div>
                <p className="text-[10px] text-[#8e9e95] mt-1 leading-relaxed">
                  Faders 1-8 → Track 1-8 Vol, CC 7 → Master, Knobs 1-4 → Filter/Reverb/Pan, Transport buttons ready.
                </p>
              </button>

              <button
                onClick={() => onLoadPreset('generic')}
                className="p-2 text-left rounded bg-[#171a19] hover:bg-[#252b27] border border-[#2c3730] hover:border-[#57d99f] transition-all group"
              >
                <div className="font-bold text-[#a5b5ad] group-hover:text-white flex items-center gap-1.5">
                  <Sliders className="w-3.5 h-3.5" />
                  Standard CC / MPK Controller
                </div>
                <p className="text-[10px] text-[#8e9e95] mt-1 leading-relaxed">
                  CC 7 → Active Track Vol, CC 10 → Pan, CC 11 & CC 1 → Filter Cutoff, CC 14 → Master.
                </p>
              </button>
            </div>
          </div>

          {/* Section 3: Interactive MIDI Learn */}
          <div className="bg-[#1e2220] border border-[#2b332e] rounded-md p-3">
            <div className="flex items-center justify-between mb-2">
              <span className="font-semibold text-white flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-purple-400" />
                Live MIDI Learn Matrix
              </span>
              {isLearning ? (
                <button
                  onClick={onCancelLearning}
                  className="px-2 py-0.5 rounded bg-purple-600/30 text-purple-300 border border-purple-500 text-[10px] font-bold animate-pulse"
                >
                  Listening... Click to Cancel
                </button>
              ) : (
                <span className="text-[10px] text-[#8e9e95]">
                  Map any physical knob, slider, or pad in 1 second
                </span>
              )}
            </div>

            {isLearning ? (
              <div className="p-3 rounded bg-purple-950/40 border border-purple-500/60 text-center animate-pulse">
                <p className="font-bold text-white text-[13px]">
                  Touch, move or press any Fader, Rotary Knob, or Pad on your controller now!
                </p>
                <p className="text-[11px] text-purple-200 mt-1">
                  Target: <span className="font-mono text-purple-300 uppercase font-bold">{learningTarget}</span>
                </p>
              </div>
            ) : (
              <div className="flex items-center gap-2 flex-wrap">
                <select
                  value={selectedLearnAction}
                  onChange={(e) => setSelectedLearnAction(e.target.value as MidiTargetAction)}
                  className="bg-[#141615] border border-[#2e3832] rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-[#57d99f]"
                >
                  <optgroup label="Active Selected Track">
                    <option value="activeTrackVolume">Active Track Volume</option>
                    <option value="activeTrackPan">Active Track Pan</option>
                    <option value="activeTrackCutoff">Active Track Filter Cutoff</option>
                    <option value="activeTrackReverb">Active Track Reverb Mix</option>
                    <option value="activeTrackPitch">Active Track Pitch (Semitones)</option>
                  </optgroup>
                  <optgroup label="Global Master & Transport">
                    <option value="masterVolume">Master Volume</option>
                    <option value="playToggle">Play / Pause Toggle</option>
                    <option value="stop">Stop Playback</option>
                    <option value="recordToggle">Record Toggle</option>
                    <option value="loopToggle">Arrangement Loop Toggle</option>
                    <option value="metronomeToggle">Metronome Toggle</option>
                    <option value="selectTrackPrev">Previous Track</option>
                    <option value="selectTrackNext">Next Track</option>
                  </optgroup>
                  <optgroup label="Specific Track Faders">
                    <option value="trackVolume">Track Volume (Select # below)</option>
                    <option value="trackPan">Track Pan (Select # below)</option>
                    <option value="trackCutoff">Track Filter Cutoff</option>
                    <option value="trackReverb">Track Reverb Mix</option>
                  </optgroup>
                  <optgroup label="Drum Rack Triggers">
                    <option value="drumPad">Drum Pad Hit (Select Pad # below)</option>
                  </optgroup>
                </select>

                {(selectedLearnAction === 'trackVolume' ||
                  selectedLearnAction === 'trackPan' ||
                  selectedLearnAction === 'trackCutoff' ||
                  selectedLearnAction === 'trackReverb') && (
                  <select
                    value={selectedTrackIdx}
                    onChange={(e) => setSelectedTrackIdx(Number(e.target.value))}
                    className="bg-[#141615] border border-[#2e3832] rounded px-2 py-1 text-xs text-white"
                  >
                    {Array.from({ length: Math.max(1, trackCount) }).map((_, i) => (
                      <option key={i} value={i}>
                        Track {i + 1}
                      </option>
                    ))}
                  </select>
                )}

                {selectedLearnAction === 'drumPad' && (
                  <select
                    value={selectedPadIdx}
                    onChange={(e) => setSelectedPadIdx(Number(e.target.value))}
                    className="bg-[#141615] border border-[#2e3832] rounded px-2 py-1 text-xs text-white"
                  >
                    {Array.from({ length: 16 }).map((_, i) => (
                      <option key={i} value={i}>
                        Pad {i + 1}
                      </option>
                    ))}
                  </select>
                )}

                <button
                  onClick={() =>
                    onStartLearning(
                      selectedLearnAction,
                      selectedLearnAction.startsWith('track') ? selectedTrackIdx : undefined,
                      selectedLearnAction === 'drumPad' ? selectedPadIdx : undefined
                    )
                  }
                  className="px-3 py-1 rounded bg-purple-600 hover:bg-purple-500 font-bold text-white transition-colors flex items-center gap-1.5"
                >
                  <Zap className="w-3.5 h-3.5 fill-current" />
                  <span>Learn Target</span>
                </button>
              </div>
            )}
          </div>

          {/* Section 4: Current Mappings Table */}
          <div className="bg-[#1e2220] border border-[#2b332e] rounded-md p-3">
            <div className="flex items-center justify-between mb-2">
              <span className="font-semibold text-white">
                Active MIDI Bindings ({mappings.length})
              </span>
              {mappings.length > 0 && (
                <button
                  onClick={onClearAll}
                  className="text-[11px] text-red-400 hover:text-red-300 flex items-center gap-1"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Clear All</span>
                </button>
              )}
            </div>

            {mappings.length === 0 ? (
              <p className="text-[11px] text-[#7e8f86] italic py-2 text-center">
                No active custom mappings. Click a preset above or Learn a target to assign controls.
              </p>
            ) : (
              <div className="max-h-48 overflow-y-auto space-y-1 pr-1 font-mono text-[11px]">
                {mappings.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between px-2.5 py-1.5 rounded bg-[#161817] border border-[#28322c] hover:border-[#38463e]"
                  >
                    <div className="flex items-center gap-2">
                      <span className="px-1.5 py-0.5 rounded bg-[#252c28] text-[#57d99f] font-bold text-[10px]">
                        {m.sourceType.toUpperCase()} {m.number}
                      </span>
                      <span className="text-[#8e9e95]">
                        {m.channel === 0 ? 'Any Ch' : `Ch ${m.channel}`}
                      </span>
                      <span className="text-[#57d99f]">→</span>
                      <span className="text-white font-sans font-medium">{m.label}</span>
                    </div>
                    <button
                      onClick={() => onDeleteMapping(m.id)}
                      className="p-1 text-[#7e8f86] hover:text-red-400 transition-colors"
                      title="Delete mapping"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 bg-[#141615] border-t border-[#252c28] flex items-center justify-between text-xs">
          <span className="text-[11px] text-[#8e9e95]">
            Hardware note input directly triggers instruments with zero audio delay.
          </span>
          <button
            onClick={onClose}
            className="px-4 py-1 rounded bg-[#57d99f] hover:bg-[#68e2a9] text-stone-950 font-bold transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
