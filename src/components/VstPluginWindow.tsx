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
import { ModulationEngine } from '../audio/ModulationEngine';
import { getVstDefinition } from '../utils/vstPlugins';
import { RotaryKnob } from './RotaryKnob';

interface VstPluginWindowProps {
  instance: VstPluginInstance | null;
  trackId?: string;
  trackName: string;
  isOpen: boolean;
  onClose: () => void;
  onUpdateParameters: (instanceId: string, parameters: Record<string, number>) => void;
  onAuditionNote?: (pitch: number) => void;
  onOpenAbleEqProForTrack?: (trackId: string) => void;
}

export const VstPluginWindow: React.FC<VstPluginWindowProps> = ({
  instance,
  trackId,
  trackName,
  isOpen,
  onClose,
  onUpdateParameters,
  onAuditionNote,
  onOpenAbleEqProForTrack,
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
      <div className="fixed bottom-4 right-4 z-50 flex items-center gap-2 liquid-glass-popover rounded-lg px-3 py-2 shadow-2xl text-xs select-none">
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4 select-none">
      <div className="relative w-full max-w-2xl liquid-glass-popover rounded-lg shadow-2xl flex flex-col text-[#d6ded9] overflow-hidden max-h-[90vh]">
        {/* VST Top Window Bar */}
        <div className="flex items-center justify-between px-3.5 py-2.5 bg-white/[0.04] border-b border-white/[0.08]">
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
        <div className="flex items-center justify-between px-4 py-2 bg-white/[0.025] border-b border-white/[0.07] text-xs">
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
          <div className="p-2.5 rounded liquid-glass-card flex items-center justify-between gap-2">
            <span className="text-[11px] text-[#8e9e95]">
              {definition.description}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              {instance.pluginId === 'vst_pro_eq' && trackId && onOpenAbleEqProForTrack && (
                <button
                  type="button"
                  data-testid="vst-open-able-eq-pro-btn"
                  onClick={() => {
                    onClose();
                    onOpenAbleEqProForTrack(trackId);
                  }}
                  className="px-2.5 py-1 rounded bg-[#57d99f]/20 hover:bg-[#57d99f] border border-[#57d99f]/60 text-[#57d99f] hover:text-stone-950 font-mono text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Maximize2 className="w-3 h-3" />
                  <span>Open AbleEQ Pro (24-Band Studio)</span>
                </button>
              )}
              <span className="text-[10px] font-mono text-[#57d99f] uppercase px-2 py-0.5 rounded bg-black/30 border border-white/[0.08]">
                Audio Engine Active
              </span>
            </div>
          </div>

          {/* Dials / Parameters List */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {definition.parameters.map((param) => {
              const currentVal = instance.parameters[param.id] ?? param.defaultValue;
              const step = param.step || (param.max - param.min > 10 ? 1 : 0.01);
              const formatParam = (v: number) =>
                param.unit === 'Hz'
                  ? `${Math.round(v)} Hz`
                  : param.unit === 'dB'
                  ? `${v > 0 ? '+' : ''}${v.toFixed(1)} dB`
                  : param.unit === 's'
                  ? `${v.toFixed(3)}s`
                  : v.toFixed(param.step ? 0 : 2);

              return (
                <div
                  key={param.id}
                  className="p-2.5 rounded liquid-glass-card flex flex-col items-center justify-between gap-2 transition-colors"
                >
                  <RotaryKnob
                    label={param.name}
                    value={currentVal}
                    min={param.min}
                    max={param.max}
                    step={step}
                    defaultValue={param.defaultValue}
                    size={36}
                    color={definition.color}
                    formatValue={formatParam}
                    testId={`vst-param-${param.id}`}
                    modTrackId={trackId}
                    modTargetKey={`vst:${instance.instanceId}:${param.id}`}
                    onChange={(v) => handleParamChange(param.id, v)}
                  />
                  {trackId && ModulationEngine.getInstance().getLearnSource() && (
                    <span className="text-[8px] font-mono text-[#34d399]">Click dial to map</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Audition Strip for Instruments */}
        {definition.type === 'instrument' && (
          <div className="px-4 py-3 bg-white/[0.025] border-t border-white/[0.07] flex items-center justify-between">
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
                  className="px-2.5 py-1 rounded bg-white/[0.05] hover:bg-[#57d99f] text-[#c2d0c8] hover:text-stone-950 font-mono text-[10px] font-bold border border-white/[0.1] transition-colors"
                >
                  {key.name}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="px-4 py-2 bg-black/25 border-t border-white/[0.07] flex items-center justify-between text-[11px] text-[#7e8f86]">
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
