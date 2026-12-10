/**
 * AbleMini Pi Audio OS - Minimalist Dark Frosted-Glass DAW Plugin Wrapper
 * Supports CLAP (clack-host) and VST3 (vst3-rs) plugins with:
 * - Wrapper Top Control Strip: Power/Bypass, Title + CLAP/VST3 Pill, Preset < > + Save/Load,
 *   A/B State Compare + Copy A->B, Universal Dry/Wet Mix Knob (0-100%), Sidechain Source Dropdown,
 *   Pin Always-on-Top, CPU Load & Latency (ms / samples) Readout.
 * - Last-Touched Parameter -> Automation & Clip Envelope Bridge + Searchable "Map Parameter..." Drawer.
 * - Strict DAW Knob Physics via RotaryKnob.
 * - Crash Recovery Card ("Plugin Crashed — Click to Reload Last State") & Missing-Plugin Placeholder.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Minus,
  Maximize2,
  Play,
  Power,
  ChevronLeft,
  ChevronRight,
  Save,
  FolderOpen,
  Copy,
  Pin,
  Search,
  Activity,
  AlertTriangle,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import { Track, VstPluginDefinition, VstPluginInstance } from '../types/daw';
import { ModulationEngine } from '../audio/ModulationEngine';
import { getVstDefinition, isPluginMissing } from '../utils/vstPlugins';
import { formatLatencyMs, parsePluginPresetBlob, serializePluginPresetBlob } from '../utils/pdcGraph';
import { NativeVstBridge } from '../utils/nativeVstBridge';
import { RotaryKnob } from './RotaryKnob';
import {
  createInitialDragWiggleState,
  decayDragWiggleState,
  formatDragWiggleTransform,
  stepDragWiggleState,
} from '../utils/dragWiggleMath';

interface VstPluginWindowProps {
  instance: VstPluginInstance | null;
  trackId?: string;
  trackName: string;
  tracks?: Track[];
  sampleRate?: number;
  isOpen: boolean;
  onClose: () => void;
  onUpdateParameters: (instanceId: string, parameters: Record<string, number>) => void;
  onUpdateInstance?: (instanceId: string, patch: Partial<VstPluginInstance>) => void;
  onReloadCrashed?: (instanceId: string) => void;
  onAutomateParameter?: (
    trackId: string,
    instanceId: string,
    paramId: string,
    paramName: string,
    min: number,
    max: number,
    unit?: string
  ) => void;
  onAuditionNote?: (pitch: number) => void;
  onOpenAbleEqProForTrack?: (trackId: string) => void;
}

export const VstPluginWindow: React.FC<VstPluginWindowProps> = ({
  instance,
  trackId,
  trackName,
  tracks = [],
  sampleRate = 48000,
  isOpen,
  onClose,
  onUpdateParameters,
  onUpdateInstance,
  onReloadCrashed,
  onAutomateParameter,
  onAuditionNote,
  onOpenAbleEqProForTrack,
}) => {
  const [isMinimized, setIsMinimized] = useState<boolean>(false);
  const [presetIndex, setPresetIndex] = useState<number>(-1);
  const [isMapDrawerOpen, setIsMapDrawerOpen] = useState<boolean>(false);
  const [paramSearchQuery, setParamSearchQuery] = useState<string>('');
  const [lastTouched, setLastTouched] = useState<{
    id: string;
    name: string;
    valueText: string;
    min: number;
    max: number;
    unit?: string;
  } | null>(null);
  const [windowOffset, setWindowOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDraggingWindow, setIsDraggingWindow] = useState(false);
  const [windowWiggleTransform, setWindowWiggleTransform] = useState<string | null>(null);
  const dragWindowRef = useRef<{
    startX: number;
    startY: number;
    startOffsetX: number;
    startOffsetY: number;
  } | null>(null);
  const dragWiggleRef = useRef(createInitialDragWiggleState(0, 0, 0));
  const dragWiggleDecayTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setWindowOffset({ x: 0, y: 0 });
  }, [instance?.instanceId]);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const drag = dragWindowRef.current;
      if (!drag) return;
      const nextWiggle = stepDragWiggleState(
        dragWiggleRef.current,
        e.clientX,
        e.clientY,
        typeof performance !== 'undefined' ? performance.now() : Date.now(),
        { maxTiltDeg: 1.9, liftScale: 1.006, activeLiftY: -1 }
      );
      dragWiggleRef.current = nextWiggle;
      setWindowWiggleTransform(
        formatDragWiggleTransform(nextWiggle.angleDeg, nextWiggle.scale, nextWiggle.liftY)
      );
      if (dragWiggleDecayTimerRef.current !== null) {
        window.clearTimeout(dragWiggleDecayTimerRef.current);
      }
      dragWiggleDecayTimerRef.current = window.setTimeout(() => {
        const decayed = decayDragWiggleState(dragWiggleRef.current);
        dragWiggleRef.current = decayed;
        if (dragWindowRef.current) {
          setWindowWiggleTransform(
            formatDragWiggleTransform(decayed.angleDeg, decayed.scale, decayed.liftY)
          );
        }
      }, 70);

      setWindowOffset({
        x: Math.round(drag.startOffsetX + (e.clientX - drag.startX)),
        y: Math.round(drag.startOffsetY + (e.clientY - drag.startY)),
      });
    };
    const onUp = () => {
      if (!dragWindowRef.current) return;
      dragWindowRef.current = null;
      if (dragWiggleDecayTimerRef.current !== null) {
        window.clearTimeout(dragWiggleDecayTimerRef.current);
        dragWiggleDecayTimerRef.current = null;
      }
      setIsDraggingWindow(false);
      setWindowWiggleTransform(null);
      document.body.style.cursor = '';
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      if (dragWiggleDecayTimerRef.current !== null) {
        window.clearTimeout(dragWiggleDecayTimerRef.current);
      }
      document.body.style.cursor = '';
    };
  }, []);

  const definition: VstPluginDefinition | undefined = instance
    ? getVstDefinition(instance.pluginId)
    : undefined;

  const filteredParams = useMemo(() => {
    const list = definition?.parameters ?? [];
    const q = paramSearchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter((p) => p.name.toLowerCase().includes(q) || p.id.toLowerCase().includes(q));
  }, [definition, paramSearchQuery]);

  if (!isOpen || !instance) return null;

  const missing = isPluginMissing(instance);
  const format = instance.format || definition?.format || 'VST3';
  const accentColor = definition?.color || (format === 'CLAP' ? '#38bdf8' : '#a855f7');
  const isBypassed = Boolean(instance.bypassed) || !instance.enabled;
  const wetDryPct = instance.wetDry ?? Math.round((instance.mix ?? 1) * 100);
  const activeSlot = instance.activeSlot || 'A';
  const latencySamples = instance.latencySamples ?? definition?.latencySamples ?? 0;
  const cpuLoadPct = instance.cpuLoadPct ?? 0.4;
  const pinnedAlwaysOnTop = Boolean(instance.pinnedAlwaysOnTop);
  const presets = definition?.presets ?? [];

  const formatParamValue = (
    param: { unit?: string; step?: number },
    v: number
  ): string => {
    if (param.unit === 'Hz') return `${Math.round(v)} Hz`;
    if (param.unit === 'dB') return `${v > 0 ? '+' : ''}${v.toFixed(1)} dB`;
    if (param.unit === 's') return `${v.toFixed(3)}s`;
    if (param.unit === '%') return `${Math.round(v)}%`;
    return v.toFixed(param.step ? 0 : 2);
  };

  const handleParamChange = (paramId: string, val: number) => {
    const updated = {
      ...instance.parameters,
      [paramId]: val,
    };
    onUpdateParameters(instance.instanceId, updated);
    if (onUpdateInstance) {
      onUpdateInstance(instance.instanceId, {
        parameters: updated,
        ...(activeSlot === 'A' ? { paramsA: updated } : { paramsB: updated }),
        lastTouchedParamId: paramId,
      });
    }
    const paramMeta = definition?.parameters.find((p) => p.id === paramId);
    if (paramMeta) {
      const formatted = formatParamValue(paramMeta, val);
      setLastTouched({
        id: paramMeta.id,
        name: paramMeta.name,
        valueText: formatted,
        min: paramMeta.min,
        max: paramMeta.max,
        unit: paramMeta.unit,
      });
    }
  };

  const handleSelectPresetIndex = (nextIdx: number) => {
    if (presets.length === 0) return;
    const wrapped = ((nextIdx % presets.length) + presets.length) % presets.length;
    setPresetIndex(wrapped);
    const found = presets[wrapped];
    if (found) {
      const merged = { ...instance.parameters, ...found.parameters };
      onUpdateParameters(instance.instanceId, merged);
    }
  };

  const handleToggleBypass = () => {
    const nextBypassed = !isBypassed;
    onUpdateInstance?.(instance.instanceId, {
      bypassed: nextBypassed,
      enabled: !nextBypassed,
    });
  };

  const handleSwitchAbSlot = (slot: 'A' | 'B') => {
    if (slot === activeSlot) return;
    const savedCurrent = { ...instance.parameters };
    const nextParams =
      slot === 'A'
        ? instance.paramsA ?? savedCurrent
        : instance.paramsB ?? savedCurrent;
    onUpdateInstance?.(instance.instanceId, {
      activeSlot: slot,
      ...(activeSlot === 'A' ? { paramsA: savedCurrent } : { paramsB: savedCurrent }),
      parameters: { ...nextParams },
    });
    onUpdateParameters(instance.instanceId, { ...nextParams });
  };

  const handleCopyAToB = () => {
    const snapshot = { ...(instance.paramsA ?? instance.parameters) };
    onUpdateInstance?.(instance.instanceId, {
      paramsA: snapshot,
      paramsB: { ...snapshot },
      stateBlobB: instance.stateBlobA ?? instance.stateBlobBase64,
    });
  };

  const handleSavePreset = async () => {
    const text = serializePluginPresetBlob(instance);
    const b64 = btoa(unescape(encodeURIComponent(text)));
    const bridge = NativeVstBridge.getInstance();
    const saved = await bridge.savePresetDialog(instance.name, format, b64);
    if (!saved) {
      // Browser fallback download
      const blob = new Blob([text], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${instance.name.replace(/\s+/g, '_')}.${format === 'CLAP' ? 'clap-preset' : 'vstpreset'}`;
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  const handleLoadPreset = async () => {
    const bridge = NativeVstBridge.getInstance();
    const b64 = await bridge.loadPresetDialog(format);
    if (b64) {
      try {
        const text = decodeURIComponent(escape(atob(b64)));
        const parsed = parsePluginPresetBlob(text);
        if (parsed?.parameters) {
          onUpdateParameters(instance.instanceId, parsed.parameters);
          onUpdateInstance?.(instance.instanceId, {
            parameters: parsed.parameters,
            mix: parsed.mix ?? instance.mix,
            wetDry: parsed.wetDry ?? wetDryPct,
            stateBlobBase64: parsed.stateBlobBase64 ?? instance.stateBlobBase64,
          });
        }
      } catch {
        // ignore invalid preset
      }
      return;
    }

    // Browser file picker fallback
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.vstpreset,.clap-preset,.json';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      const text = await file.text();
      const parsed = parsePluginPresetBlob(text);
      if (parsed?.parameters) {
        onUpdateParameters(instance.instanceId, parsed.parameters);
        onUpdateInstance?.(instance.instanceId, {
          parameters: parsed.parameters,
          mix: parsed.mix ?? instance.mix,
          wetDry: parsed.wetDry ?? wetDryPct,
        });
      }
    };
    input.click();
  };

  const activeLastTouched = lastTouched ?? (instance.lastTouchedParamId && definition
    ? (() => {
        const p = definition.parameters.find((x) => x.id === instance.lastTouchedParamId);
        if (!p) return null;
        const val = instance.parameters[p.id] ?? p.defaultValue;
        return {
          id: p.id,
          name: p.name,
          valueText: formatParamValue(p, val),
          min: p.min,
          max: p.max,
          unit: p.unit,
        };
      })()
    : null);

  if (isMinimized) {
    return (
      <div className="fixed bottom-4 right-4 z-50 flex items-center gap-2 bg-[#121614]/90 backdrop-blur-xl border border-white/[0.08] rounded-lg px-3 py-2 shadow-2xl text-xs select-none">
        <div className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: accentColor }} />
        <span className="font-bold text-white">{instance.name}</span>
        <span className="text-[10px] text-[#8e9e95]">({trackName})</span>
        <button
          onClick={() => setIsMinimized(false)}
          className="p-1 hover:bg-white/[0.08] rounded text-[#a5b5ad] hover:text-white ml-2 cursor-pointer"
          title="Restore Plugin Wrapper"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={onClose}
          className="p-1 hover:bg-white/[0.08] rounded text-[#a5b5ad] hover:text-red-400 cursor-pointer"
          title="Close Plugin Window"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div
      data-testid="vst-plugin-wrapper-modal"
      className={`fixed inset-0 ${pinnedAlwaysOnTop ? 'z-[60]' : 'z-50'} flex items-center justify-center bg-black/55 backdrop-blur-sm p-4 select-none`}
    >
      <div
        className={`relative w-full max-w-3xl bg-[#121614]/90 backdrop-blur-2xl border border-white/[0.08] rounded-xl flex flex-col text-[#d6ded9] overflow-hidden max-h-[90vh] transition-[box-shadow,transform] duration-150 ${
          isDraggingWindow
            ? 'fl-drag-wiggle-active shadow-[0_32px_84px_rgba(0,0,0,0.78)]'
            : 'shadow-[0_24px_64px_rgba(0,0,0,0.65)]'
        }`}
        style={{
          transform: `translate3d(${windowOffset.x}px, ${windowOffset.y}px, 0)${
            isDraggingWindow && windowWiggleTransform ? ` ${windowWiggleTransform}` : ''
          }`,
        }}
      >
        {/* WRAPPER TOP CONTROL STRIP (Draggable) */}
        <div
          data-testid="vst-plugin-window-header"
          onMouseDown={(e) => {
            if ((e.target as HTMLElement).closest('button, select, input, a, [role="slider"]')) return;
            e.preventDefault();
            dragWindowRef.current = {
              startX: e.clientX,
              startY: e.clientY,
              startOffsetX: windowOffset.x,
              startOffsetY: windowOffset.y,
            };
            const initialWiggle = createInitialDragWiggleState(
              e.clientX,
              e.clientY,
              typeof performance !== 'undefined' ? performance.now() : Date.now()
            );
            dragWiggleRef.current = initialWiggle;
            setIsDraggingWindow(true);
            setWindowWiggleTransform(
              formatDragWiggleTransform(initialWiggle.angleDeg, initialWiggle.scale, initialWiggle.liftY)
            );
            document.body.style.cursor = 'grabbing';
          }}
          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-white/[0.035] border-b border-white/[0.07] cursor-grab active:cursor-grabbing"
        >
          {/* Left: Power/Bypass + Title + CLAP/VST3 Pill */}
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              data-testid="wrapper-bypass-toggle"
              onClick={handleToggleBypass}
              className={`p-1.5 rounded-md border transition-colors cursor-pointer ${
                !isBypassed
                  ? 'bg-[#57d99f]/20 border-[#57d99f]/60 text-[#57d99f]'
                  : 'bg-white/[0.04] border-white/[0.08] text-[#6d7c74]'
              }`}
              title={isBypassed ? 'Plugin Bypassed (Click to Enable)' : 'Plugin Active (Click to Bypass)'}
            >
              <Power className="w-3.5 h-3.5" />
            </button>
            <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: accentColor }} />
            <span className="font-bold text-xs text-white truncate max-w-[180px]">{instance.name}</span>
            <span
              className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold border ${
                format === 'CLAP'
                  ? 'bg-sky-500/15 text-sky-300 border-sky-400/30'
                  : 'bg-violet-500/15 text-violet-300 border-violet-400/30'
              }`}
            >
              {format}
            </span>
            <span className="text-[10px] text-[#7e8f86] hidden sm:inline truncate">• {trackName}</span>
          </div>

          {/* Center: Preset Stepper + Save/Load + A/B Compare + Dry/Wet + Sidechain */}
          <div className="flex flex-wrap items-center gap-1.5">
            {/* Preset < > Stepper */}
            <div className="flex items-center bg-black/30 border border-white/[0.07] rounded-md overflow-hidden">
              <button
                type="button"
                onClick={() => handleSelectPresetIndex(presetIndex - 1)}
                className="p-1 text-[#8e9e95] hover:text-white hover:bg-white/[0.06] cursor-pointer"
                title="Previous Preset"
              >
                <ChevronLeft className="w-3 h-3" />
              </button>
              <span className="px-2 text-[10px] font-mono text-[#d6ded9] max-w-[110px] truncate">
                {presetIndex >= 0 && presets[presetIndex] ? presets[presetIndex].name : 'Init Patch'}
              </span>
              <button
                type="button"
                onClick={() => handleSelectPresetIndex(presetIndex + 1)}
                className="p-1 text-[#8e9e95] hover:text-white hover:bg-white/[0.06] cursor-pointer"
                title="Next Preset"
              >
                <ChevronRight className="w-3 h-3" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleSavePreset}
              className="p-1 rounded bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.07] text-[#a5b5ad] hover:text-white cursor-pointer"
              title={`Save ${format === 'CLAP' ? '.clap-preset' : '.vstpreset'}`}
            >
              <Save className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={handleLoadPreset}
              className="p-1 rounded bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.07] text-[#a5b5ad] hover:text-white cursor-pointer"
              title={`Load ${format === 'CLAP' ? '.clap-preset' : '.vstpreset'}`}
            >
              <FolderOpen className="w-3 h-3" />
            </button>

            {/* A/B State Compare + Copy A->B */}
            <div className="flex items-center bg-black/30 border border-white/[0.07] rounded-md p-0.5 text-[9.5px] font-mono">
              <button
                type="button"
                data-testid="wrapper-slot-a"
                onClick={() => handleSwitchAbSlot('A')}
                className={`px-1.5 py-0.5 rounded cursor-pointer ${
                  activeSlot === 'A' ? 'bg-[#57d99f] text-stone-950 font-bold' : 'text-[#8e9e95] hover:text-white'
                }`}
              >
                A
              </button>
              <button
                type="button"
                data-testid="wrapper-slot-b"
                onClick={() => handleSwitchAbSlot('B')}
                className={`px-1.5 py-0.5 rounded cursor-pointer ${
                  activeSlot === 'B' ? 'bg-[#57d99f] text-stone-950 font-bold' : 'text-[#8e9e95] hover:text-white'
                }`}
              >
                B
              </button>
              <button
                type="button"
                onClick={handleCopyAToB}
                className="px-1 py-0.5 text-[#8e9e95] hover:text-white cursor-pointer"
                title="Copy A -> B"
              >
                <Copy className="w-2.5 h-2.5" />
              </button>
            </div>

            {/* Universal Dry/Wet Mix Knob (0-100%) */}
            <div className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/30 border border-white/[0.07]">
              <RotaryKnob
                label="Wet"
                value={wetDryPct}
                min={0}
                max={100}
                step={1}
                defaultValue={100}
                size={22}
                color="#57d99f"
                compact
                hideUnderText
                formatValue={(v) => `${Math.round(v)}%`}
                testId="wrapper-wet-dry-knob"
                onChange={(v) => {
                  onUpdateInstance?.(instance.instanceId, {
                    wetDry: Math.round(v),
                    mix: Math.round(v) / 100,
                  });
                }}
              />
              <span className="text-[9px] font-mono text-[#a5b5ad] tabular-nums">{wetDryPct}%</span>
            </div>

            {/* Sidechain Source Dropdown */}
            <select
              data-testid="wrapper-sidechain-select"
              value={instance.sidechainSourceId || 'none'}
              onChange={(e) =>
                onUpdateInstance?.(instance.instanceId, { sidechainSourceId: e.target.value })
              }
              className="bg-black/40 border border-white/[0.08] rounded px-1.5 py-1 text-[9.5px] font-mono text-[#d6ded9] focus:outline-none focus:border-[#57d99f]/60"
              title="Sidechain Audio Source"
            >
              <option value="none">SC: None</option>
              {tracks
                .filter((t) => t.id !== trackId)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    SC: {t.name}
                  </option>
                ))}
            </select>
          </div>

          {/* Right: CPU / Latency Readout + Pin + Minimize + Close */}
          <div className="flex items-center gap-1.5">
            <div
              className="px-2 py-0.5 rounded bg-black/35 border border-white/[0.07] text-[9px] font-mono text-[#8e9e95] flex items-center gap-1.5 tabular-nums"
              title="Plugin CPU Load & PDC Latency"
            >
              <Activity className="w-2.5 h-2.5 text-[#57d99f]" />
              <span>{cpuLoadPct.toFixed(1)}%</span>
              <span className="text-white/20">|</span>
              <span>
                {formatLatencyMs(latencySamples, sampleRate)} ({latencySamples} spls)
              </span>
            </div>
            <button
              type="button"
              onClick={() =>
                onUpdateInstance?.(instance.instanceId, { pinnedAlwaysOnTop: !pinnedAlwaysOnTop })
              }
              className={`p-1 rounded border transition-colors cursor-pointer ${
                pinnedAlwaysOnTop
                  ? 'bg-amber-500/20 border-amber-400/50 text-amber-300'
                  : 'border-transparent text-[#7e8f86] hover:text-white hover:bg-white/[0.06]'
              }`}
              title="Pin Always-on-Top"
            >
              <Pin className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setIsMinimized(true)}
              className="p-1 rounded text-[#7e8f86] hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
              title="Minimize to floating dock"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={onClose}
              className="p-1 rounded text-[#7e8f86] hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
              title="Close window (plugin continues running)"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* LAST-TOUCHED PARAMETER -> AUTOMATION & CLIP ENVELOPE BRIDGE BAR */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-1.5 bg-white/[0.02] border-b border-white/[0.06] text-[10.5px]">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[9.5px] font-mono uppercase tracking-wider text-[#7e8f86]">
              Last Touched:
            </span>
            {activeLastTouched ? (
              <span className="font-mono text-white font-semibold truncate">
                {activeLastTouched.name}:{' '}
                <span className="text-[#57d99f]">{activeLastTouched.valueText}</span>
              </span>
            ) : (
              <span className="font-mono text-[#6a7971] italic">
                Move any knob in the plugin UI to capture automation target
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {activeLastTouched && trackId && onAutomateParameter && (
              <button
                type="button"
                data-testid="automate-last-touched-btn"
                onClick={() =>
                  onAutomateParameter(
                    trackId,
                    instance.instanceId,
                    activeLastTouched.id,
                    `${instance.name}: ${activeLastTouched.name}`,
                    activeLastTouched.min,
                    activeLastTouched.max,
                    activeLastTouched.unit
                  )
                }
                className="px-2 py-0.5 rounded bg-[#57d99f]/20 hover:bg-[#57d99f] border border-[#57d99f]/50 text-[#57d99f] hover:text-stone-950 font-mono text-[9.5px] font-bold transition-colors cursor-pointer"
              >
                Automate in Timeline / Clip Envelope
              </button>
            )}
            <button
              type="button"
              data-testid="map-parameter-drawer-btn"
              onClick={() => setIsMapDrawerOpen((v) => !v)}
              className="px-2 py-0.5 rounded bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-[#c2d0c8] font-mono text-[9.5px] flex items-center gap-1 cursor-pointer"
            >
              <SlidersHorizontal className="w-2.5 h-2.5" />
              <span>Map Parameter...</span>
            </button>
          </div>
        </div>

        {/* SEARCHABLE "MAP PARAMETER..." DRAWER */}
        {isMapDrawerOpen && definition && (
          <div
            data-testid="map-parameter-drawer"
            className="px-3.5 py-2.5 bg-black/40 border-b border-white/[0.07] space-y-2"
          >
            <div className="relative">
              <Search className="w-3 h-3 text-[#7e8f86] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={paramSearchQuery}
                onChange={(e) => setParamSearchQuery(e.target.value)}
                placeholder="Search plugin parameters to automate..."
                className="w-full pl-7 pr-3 py-1 rounded bg-[#0e1210] border border-white/[0.08] text-xs text-white placeholder-[#68776f] focus:outline-none focus:border-[#57d99f]/60"
              />
            </div>
            <div className="max-h-32 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-1">
              {filteredParams.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    if (trackId && onAutomateParameter) {
                      onAutomateParameter(
                        trackId,
                        instance.instanceId,
                        p.id,
                        `${instance.name}: ${p.name}`,
                        p.min,
                        p.max,
                        p.unit
                      );
                    }
                    setIsMapDrawerOpen(false);
                  }}
                  className="px-2 py-1 rounded bg-white/[0.04] hover:bg-[#57d99f]/20 border border-white/[0.06] text-left text-[10px] font-mono text-[#d6ded9] hover:text-white truncate cursor-pointer"
                >
                  {p.name}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* CRASH RECOVERY OR MISSING-PLUGIN PLACEHOLDER OR PLUGIN BODY */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {instance.crashed ? (
            <div
              data-testid="plugin-crashed-recovery-card"
              className="p-5 rounded-xl bg-red-950/35 border border-red-500/40 flex flex-col items-center text-center gap-3"
            >
              <AlertTriangle className="w-8 h-8 text-red-400" />
              <div>
                <h4 className="text-sm font-bold text-white">
                  Plugin Crashed — Click to Reload Last State
                </h4>
                <p className="text-xs text-red-200/75 mt-1">
                  {instance.crashMessage ||
                    'The out-of-process sandbox worker terminated unexpectedly. Playback continued uninterrupted with this slot bypassed.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onReloadCrashed?.(instance.instanceId)}
                className="px-4 py-1.5 rounded-lg bg-red-500 hover:bg-red-400 text-stone-950 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reload Last State</span>
              </button>
            </div>
          ) : missing || !definition ? (
            <div
              data-testid="missing-plugin-placeholder"
              className="p-5 rounded-xl bg-amber-950/30 border border-amber-500/35 flex flex-col items-center text-center gap-2"
            >
              <AlertTriangle className="w-7 h-7 text-amber-400" />
              <div className="text-sm font-bold text-amber-200">
                Missing Plugin: {instance.name} ({format})
              </div>
              <p className="text-xs text-amber-200/70 max-w-md">
                This plugin is not installed on this computer. Its preset state and wrapper settings are preserved safely in the project file.
              </p>
            </div>
          ) : (
            <>
              <div className="p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.06] flex items-center justify-between gap-2">
                <span className="text-[11px] text-[#8e9e95]">{definition.description}</span>
                <div className="flex items-center gap-2 shrink-0">
                  {instance.nativeInstanceId && (
                    <button
                      type="button"
                      data-testid="open-native-plugin-gui-btn"
                      onClick={() => {
                        void NativeVstBridge.getInstance().reopenNativePluginGui(
                          instance.nativeInstanceId!
                        );
                      }}
                      className="px-2.5 py-1 rounded bg-[#57d99f] hover:bg-[#6be3ad] text-stone-950 font-mono text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <Maximize2 className="w-3 h-3" />
                      <span>Open Native Plugin Window</span>
                    </button>
                  )}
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
                    {definition.isNative ? 'Native Host Ready' : 'Audio Engine Active'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {definition.parameters.map((param) => {
                  const currentVal = instance.parameters[param.id] ?? param.defaultValue;
                  const step = param.step || (param.max - param.min > 10 ? 1 : 0.01);

                  return (
                    <div
                      key={param.id}
                      className="p-2.5 rounded-lg bg-white/[0.03] border border-white/[0.06] flex flex-col items-center justify-between gap-2 transition-colors"
                    >
                      <RotaryKnob
                        label={param.name}
                        value={currentVal}
                        min={param.min}
                        max={param.max}
                        step={step}
                        defaultValue={param.defaultValue}
                        size={36}
                        color={accentColor}
                        formatValue={(v) => formatParamValue(param, v)}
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
            </>
          )}
        </div>

        {/* Audition Strip for Instruments */}
        {definition?.type === 'instrument' && !instance.crashed && (
          <div className="px-4 py-2.5 bg-white/[0.025] border-t border-white/[0.07] flex items-center justify-between">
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
                  className="px-2.5 py-1 rounded bg-white/[0.05] hover:bg-[#57d99f] text-[#c2d0c8] hover:text-stone-950 font-mono text-[10px] font-bold border border-white/[0.1] transition-colors cursor-pointer"
                >
                  {key.name}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
