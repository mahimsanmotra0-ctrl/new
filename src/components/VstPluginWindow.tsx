/**
 * AbleMini Pi Audio OS - VST 2 & 3 Plugin Window
 * Floating, minimizable GUI with parameter dials, presets, waveform visualizer, and keyboard audition strip.
 */

import React, { useState } from 'react';
import {
  SlidersHorizontal,
  X,
  Minus,
  Maximize2,
  Sparkles,
  Volume2,
  Play,
  RotateCcw,
  Check,
} from 'lucide-react';
import { VstPluginDefinition, VstPluginInstance } from '../types/daw';
import { getVstDefinition } from '../utils/vstPlugins';

interface VstPluginWindowProps {
  instance: VstPluginInstance | null;
  trackName: string;
  isOpen: boolean;
  onClose: () => void;
  onUpdateParameters: (instanceId: string, parameters: Record<string, number>) => void;
  onAuditionNote?: (pitch: number) => void;
}

export const VstPluginWindow: React.FC<VstPluginWindowProps> = ({
  instance,
  trackName,
  isOpen,
  onClose,
  onUpdateParameters,
  onAuditionNote,
}) => {
  const [isMinimized, setIsMinimized] = useState<boolean>(false);
  const [activePreset, setActivePreset] = useState<string>('Default');

  if (!isOpen || !instance) return null;

  const definition: VstPluginDefinition | undefined = getVstDefinition(instance.pluginId);
  if (!definition) return null;

  const handleParamChange = (paramId: string, val: number) => {
    const updated = {
      ...instance.parameters,
      [paramId]: val,
    };
    onUpdateParameters(instance.instanceId, updated);
  };

  const handleSelectPreset = (presetName: string) => {
    setActivePreset(presetName);
    const found = definition.presets?.find((p) => p.name === presetName);
    if (found) {
      const merged = { ...instance.parameters, ...found.parameters };
      onUpdateParameters(instance.instanceId, merged);
    }
  };

  // Minimized Bar in bottom corner
  if (isMinimized) {
    return (
      <div className="fixed bottom-4 right-4 z-50 flex items-center gap-2 bg-[#1b201d] border border-[#39483f] rounded-lg px-3 py-2 shadow-2xl text-xs select-none">
        <div
          className="w-2.5 h-2.5 rounded-full"
          style={{ backgroundColor: definition.color }}
        />
        <span className="font-bold text-white">{definition.name}</span>
        <span className="text-[10px] text-[#8e9e95]">({trackName})</span>
        <button
          onClick={() => setIsMinimized(false)}
          className="p-1 hover:bg-[#252c28] rounded text-[#a5b5ad] hover:text-white ml-2"
          title="Restore VST GUI"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={onClose}
          className="p-1 hover:bg-[#252c28] rounded text-[#a5b5ad] hover:text-red-400"
          title="Close VST GUI"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 select-none">
      <div className="relative w-full max-w-2xl bg-[#161918] border border-[#2f3933] rounded-lg shadow-2xl flex flex-col text-[#d6ded9] overflow-hidden max-h-[90vh]">
        {/* VST Top Window Bar */}
        <div className="flex items-center justify-between px-3.5 py-2.5 bg-[#121413] border-b border-[#242b27]">
          <div className="flex items-center gap-2.5">
            <div
              className="w-3 h-3 rounded-full shadow-sm"
              style={{ backgroundColor: definition.color }}
            />
            <div className="flex items-center gap-2">
              <span className="font-bold text-xs text-white tracking-wide">
                {definition.name}
              </span>
              <span className="px-1.5 py-0.2 rounded text-[9px] font-mono font-bold bg-[#232b26] text-[#57d99f] border border-[#34423a]">
                {definition.format}
              </span>
              <span className="text-[11px] text-[#7e8f86]">
                • Assigned to: <strong className="text-white">{trackName}</strong>
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setIsMinimized(true)}
              className="p-1 rounded text-[#7e8f86] hover:text-white hover:bg-[#222825] transition-colors"
              title="Minimize to floating dock"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={onClose}
              className="p-1 rounded text-[#7e8f86] hover:text-white hover:bg-[#222825] transition-colors"
              title="Close window (plugin continues running)"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Preset Selector & Format Bar */}
        <div className="flex items-center justify-between px-4 py-2 bg-[#1a1e1c] border-b border-[#28322c] text-xs">
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-[#8e9e95] flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-[#57d99f]" />
              Preset:
            </span>
            <select
              value={activePreset}
              onChange={(e) => handleSelectPreset(e.target.value)}
              className="bg-[#121413] border border-[#2e3731] rounded px-2.5 py-1 text-xs text-white focus:outline-none focus:border-[#57d99f]"
            >
              <option value="Default">Default Init Patch</option>
              {definition.presets?.map((p) => (
                <option key={p.name} value={p.name}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div className="text-[10px] font-mono text-[#7e8f86]">
            {definition.vendor} v{definition.version} • {definition.category}
          </div>
        </div>

        {/* Plugin Body: Parameters Grid */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <div className="p-2.5 rounded bg-[#1c221f] border border-[#29352e] flex items-center justify-between">
            <span className="text-[11px] text-[#8e9e95]">
              {definition.description}
            </span>
            <span className="text-[10px] font-mono text-[#57d99f] uppercase px-2 py-0.5 rounded bg-[#141816] border border-[#27322b]">
              Audio Engine Active
            </span>
          </div>

          {/* Dials / Parameters List */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {definition.parameters.map((param) => {
              const currentVal = instance.parameters[param.id] ?? param.defaultValue;
              const step = param.step || (param.max - param.min > 10 ? 1 : 0.01);

              return (
                <div
                  key={param.id}
                  className="p-2.5 rounded bg-[#181c1a] border border-[#252e29] hover:border-[#38483f] flex flex-col justify-between transition-colors"
                >
                  <div className="flex items-center justify-between text-[11px] mb-1.5">
                    <span className="text-[#c7d3cd] font-medium truncate pr-1">
                      {param.name}
                    </span>
                    <span className="font-mono text-[10px] text-[#57d99f] font-bold">
                      {typeof currentVal === 'number'
                        ? param.unit === 'Hz'
                          ? `${Math.round(currentVal)} Hz`
                          : param.unit === 'dB'
                          ? `${currentVal > 0 ? '+' : ''}${currentVal.toFixed(1)} dB`
                          : param.unit === 's'
                          ? `${currentVal.toFixed(3)}s`
                          : currentVal.toFixed(param.step ? 0 : 2)
                        : currentVal}
                    </span>
                  </div>

                  <input
                    type="range"
                    min={param.min}
                    max={param.max}
                    step={step}
                    value={currentVal}
                    onChange={(e) => handleParamChange(param.id, Number(e.target.value))}
                    className="w-full accent-[#57d99f] bg-[#242c27] h-1.5 rounded cursor-pointer"
                  />

                  <div className="flex items-center justify-between text-[9px] font-mono text-[#63746c] mt-1.5">
                    <span>{param.min}</span>
                    <span>{param.max}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Audition Strip for Instruments */}
        {definition.type === 'instrument' && (
          <div className="px-4 py-3 bg-[#131615] border-t border-[#222825] flex items-center justify-between">
            <span className="text-[11px] text-[#8e9e95] flex items-center gap-1.5">
              <Play className="w-3 h-3 text-[#57d99f]" />
              Audition Notes (C3 - C5):
            </span>
            <div className="flex items-center gap-1">
              {[
                { name: 'C3', pitch: 48 },
                { name: 'E3', pitch: 52 },
                { name: 'G3', pitch: 55 },
                { name: 'C4', pitch: 60 },
                { name: 'E4', pitch: 64 },
                { name: 'G4', pitch: 67 },
                { name: 'C5', pitch: 72 },
              ].map((key) => (
                <button
                  key={key.pitch}
                  onClick={() => onAuditionNote?.(key.pitch)}
                  className="px-2.5 py-1 rounded bg-[#202623] hover:bg-[#57d99f] text-[#c2d0c8] hover:text-stone-950 font-mono text-[10px] font-bold border border-[#2b3530] transition-colors"
                >
                  {key.name}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="px-4 py-2 bg-[#101211] border-t border-[#202523] flex items-center justify-between text-[11px] text-[#7e8f86]">
          <span>
            You can minimize this window at any time. The plugin remains active and responds to Piano Roll notes and MIDI controllers.
          </span>
          <button
            onClick={onClose}
            className="px-3 py-1 rounded bg-[#57d99f] text-stone-950 font-bold hover:bg-[#68e2a9] text-xs transition-colors shrink-0 ml-3"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
