/**
 * AbleMini Pi Audio OS - LFO & Envelope Follower Modulators Rack Strip
 * Supports:
 * - Adding/removing LFO & Envelope Follower devices per track
 * - LFO: Hz or Tempo-Synced divisions (1/1..1/32), Sine/Triangle/Saw/Square, Depth, Phase, Jitter
 * - Envelope Follower: Source bus picker (Self / Master / Track), Attack, Release, Sensitivity
 * - Interactive "Map" learn workflow: click Map -> click any RotaryKnob -> adjust signed depth (-100..+100%)
 */

import React, { useEffect, useRef, useState } from 'react';
import { Activity, Crosshair, Plus, Power, Waves, X } from 'lucide-react';
import type { LfoWaveform, ModSyncDivision, ModulatorDevice, Track } from '../types/daw';
import { MOD_SYNC_DIVISIONS, createDefaultModulator } from '../utils/modulators';
import { ModulationEngine, ModulationLearnSource } from '../audio/ModulationEngine';
import { RotaryKnob } from './RotaryKnob';

interface ModulatorsStripProps {
  track: Track;
  allTracks: Track[];
  onUpdateTrack: (updates: Partial<Track>) => void;
}

const WAVEFORMS: Array<{ id: LfoWaveform; label: string }> = [
  { id: 'sine', label: 'Sin' },
  { id: 'triangle', label: 'Tri' },
  { id: 'saw', label: 'Saw' },
  { id: 'square', label: 'Sqr' },
];

const ModLiveScopeDot: React.FC<{ modId: string; isBipolar: boolean }> = ({ modId, isBipolar }) => {
  const barRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const engine = ModulationEngine.getInstance();
    return engine.subscribeModSignal(modId, (sig) => {
      const el = barRef.current;
      if (!el) return;
      if (isBipolar) {
        const pct = Math.max(0, Math.min(100, (sig * 0.5 + 0.5) * 100));
        el.style.width = `${pct.toFixed(1)}%`;
      } else {
        const pct = Math.max(0, Math.min(100, sig * 100));
        el.style.width = `${pct.toFixed(1)}%`;
      }
    });
  }, [modId, isBipolar]);

  return (
    <div className="w-12 h-1.5 rounded-full bg-black/50 border border-white/[0.08] overflow-hidden shrink-0">
      <div
        ref={barRef}
        className="h-full bg-[#38bdf8] transition-none"
        style={{ width: isBipolar ? '50%' : '0%' }}
      />
    </div>
  );
};

export const ModulatorsStrip: React.FC<ModulatorsStripProps> = ({
  track,
  allTracks,
  onUpdateTrack,
}) => {
  const modulators = track.modulators ?? [];
  const [learnSource, setLearnSource] = useState<ModulationLearnSource | null>(() =>
    ModulationEngine.getInstance().getLearnSource()
  );

  useEffect(() => {
    return ModulationEngine.getInstance().subscribeLearnMode(setLearnSource);
  }, []);

  const updateModulator = (modId: string, patch: Partial<ModulatorDevice>) => {
    const next = modulators.map((m) => (m.id === modId ? { ...m, ...patch } : m));
    onUpdateTrack({ modulators: next });
  };

  const addModulator = (kind: 'lfo' | 'env_follower') => {
    const existingOfKind = modulators.filter((m) => m.kind === kind).length;
    const nextMod = createDefaultModulator(kind, existingOfKind);
    onUpdateTrack({ modulators: [...modulators, nextMod] });
  };

  const removeModulator = (modId: string) => {
    if (learnSource?.modulatorId === modId) {
      ModulationEngine.getInstance().setLearnSource(null);
    }
    onUpdateTrack({ modulators: modulators.filter((m) => m.id !== modId) });
  };

  return (
    <div
      data-testid="modulators-strip"
      className="flex items-stretch gap-2 overflow-x-auto px-2 py-1.5 bg-white/[0.02] border-t border-white/[0.08] shrink-0"
    >
      {/* Add Modulator Header Column */}
      <div className="flex flex-col justify-center gap-1 shrink-0 pr-2 border-r border-white/[0.08]">
        <span className="text-[8.5px] font-mono font-bold uppercase tracking-wider text-[#92a89c]">
          Modulators
        </span>
        <button
          type="button"
          data-testid="add-lfo-mod-btn"
          onClick={() => addModulator('lfo')}
          className="px-2 py-1 rounded bg-[#16201b] hover:bg-[#1e2d25] border border-[#2c4035] text-[9px] font-mono font-bold text-[#57d99f] flex items-center gap-1 cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-2.5 h-2.5" />
          <Waves className="w-2.5 h-2.5" />
          <span>LFO</span>
        </button>
        <button
          type="button"
          data-testid="add-env-mod-btn"
          onClick={() => addModulator('env_follower')}
          className="px-2 py-1 rounded bg-[#161c22] hover:bg-[#1c2630] border border-[#2b3c4b] text-[9px] font-mono font-bold text-[#38bdf8] flex items-center gap-1 cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-2.5 h-2.5" />
          <Activity className="w-2.5 h-2.5" />
          <span>Env Fol</span>
        </button>
      </div>

      {modulators.length === 0 ? (
        <div className="flex items-center text-[10px] font-mono text-[#6c8076] px-2">
          Add an LFO or Envelope Follower, then click Map and select any knob to animate parameters in real time.
        </div>
      ) : (
        modulators.map((mod) => {
          const isLearningThis =
            learnSource?.trackId === track.id && learnSource?.modulatorId === mod.id;

          return (
            <div
              key={mod.id}
              data-testid={`modulator-card-${mod.id}`}
              data-mod-kind={mod.kind}
              className={`shrink-0 rounded-md border px-2 py-1.5 flex flex-col gap-1.5 min-w-[265px] max-w-[330px] liquid-glass-card ${
                isLearningThis
                  ? 'border-[#34d399] ring-1 ring-[#34d399]/50'
                  : 'border-white/[0.12]'
              }`}
            >
              {/* Top Bar */}
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => updateModulator(mod.id, { enabled: !mod.enabled })}
                    className={`w-4 h-4 rounded-full border flex items-center justify-center cursor-pointer shrink-0 ${
                      mod.enabled
                        ? 'bg-[#57d99f]/20 border-[#57d99f] text-[#57d99f]'
                        : 'bg-[#101412] border-[#2d3832] text-[#64756d]'
                    }`}
                    title={mod.enabled ? 'Bypass Modulator' : 'Enable Modulator'}
                  >
                    <Power className="w-2.5 h-2.5" />
                  </button>
                  <span className="text-[9.5px] font-mono font-bold text-[#e6ede9] truncate">
                    {mod.name}
                  </span>
                  <ModLiveScopeDot modId={mod.id} isBipolar={mod.kind === 'lfo'} />
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    data-testid={`mod-map-btn-${mod.id}`}
                    onClick={() =>
                      ModulationEngine.getInstance().toggleLearnSource({
                        trackId: track.id,
                        modulatorId: mod.id,
                        modulatorName: mod.name,
                      })
                    }
                    className={`px-1.5 py-0.5 rounded border text-[8.5px] font-mono font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                      isLearningThis
                        ? 'bg-[#34d399] text-stone-950 border-[#34d399] animate-pulse'
                        : 'bg-[#141b18] hover:bg-[#1e2924] text-[#9be28f] border-[#2e4036]'
                    }`}
                    title="Click Map, then click any parameter knob in Track Controls or VST Plugin"
                  >
                    <Crosshair className="w-2.5 h-2.5" />
                    <span>{isLearningThis ? 'Click Knob...' : 'Map'}</span>
                  </button>
                  <button
                    type="button"
                    data-testid={`mod-remove-btn-${mod.id}`}
                    onClick={() => removeModulator(mod.id)}
                    className="p-0.5 rounded text-[#74887d] hover:text-red-400 cursor-pointer"
                    title="Delete Modulator"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              </div>

              {/* Device Parameters */}
              {mod.kind === 'lfo' ? (
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-col gap-1 shrink-0">
                    {/* Waveform */}
                    <div className="flex items-center gap-0.5">
                      {WAVEFORMS.map((w) => (
                        <button
                          key={w.id}
                          type="button"
                          data-testid={`lfo-wave-${mod.id}-${w.id}`}
                          onClick={() => updateModulator(mod.id, { waveform: w.id })}
                          className={`px-1 py-[1px] rounded text-[7.5px] font-mono border cursor-pointer ${
                            mod.waveform === w.id
                              ? 'bg-[#57d99f] text-stone-950 border-[#57d99f] font-bold'
                              : 'bg-[#101412] border-[#25302a] text-[#8ea197]'
                          }`}
                        >
                          {w.label}
                        </button>
                      ))}
                    </div>
                    {/* Sync Toggle & Rate Selector */}
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        data-testid={`lfo-sync-btn-${mod.id}`}
                        onClick={() => updateModulator(mod.id, { syncEnabled: !mod.syncEnabled })}
                        className={`px-1.5 py-[1px] rounded text-[7.5px] font-mono font-bold border cursor-pointer ${
                          mod.syncEnabled
                            ? 'bg-[#38bdf8]/20 border-[#38bdf8] text-[#7dd3fc]'
                            : 'bg-[#101412] border-[#25302a] text-[#8ea197]'
                        }`}
                      >
                        {mod.syncEnabled ? 'SYNC' : 'HZ'}
                      </button>
                      {mod.syncEnabled && (
                        <select
                          data-testid={`lfo-div-select-${mod.id}`}
                          value={mod.syncDivision}
                          onChange={(e) =>
                            updateModulator(mod.id, {
                              syncDivision: e.target.value as ModSyncDivision,
                            })
                          }
                          className="bg-[#101412] border border-[#2a362f] rounded px-1 py-0 text-[8px] font-mono text-[#e3ece7] focus:outline-none"
                        >
                          {MOD_SYNC_DIVISIONS.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.label}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {!mod.syncEnabled && (
                      <RotaryKnob
                        compact
                        label="RATE"
                        value={mod.rateHz}
                        min={0.05}
                        max={20}
                        step={0.05}
                        defaultValue={1.25}
                        size={22}
                        color="#38bdf8"
                        formatValue={(v) => `${v.toFixed(1)}Hz`}
                        testId={`lfo-rate-${mod.id}`}
                        onChange={(v) => updateModulator(mod.id, { rateHz: v })}
                      />
                    )}
                    <RotaryKnob
                      compact
                      label="DEPTH"
                      value={mod.depth * 100}
                      min={0}
                      max={100}
                      step={1}
                      defaultValue={75}
                      size={22}
                      color="#57d99f"
                      formatValue={(v) => `${Math.round(v)}%`}
                      testId={`lfo-depth-${mod.id}`}
                      onChange={(v) => updateModulator(mod.id, { depth: v / 100 })}
                    />
                    <RotaryKnob
                      compact
                      label="PHASE"
                      value={mod.phaseDeg}
                      min={0}
                      max={360}
                      step={1}
                      defaultValue={0}
                      size={22}
                      color="#9be28f"
                      formatValue={(v) => `${Math.round(v)}°`}
                      onChange={(v) => updateModulator(mod.id, { phaseDeg: v })}
                    />
                    <RotaryKnob
                      compact
                      label="JITTER"
                      value={mod.jitter * 100}
                      min={0}
                      max={100}
                      step={1}
                      defaultValue={0}
                      size={22}
                      color="#f59e0b"
                      formatValue={(v) => `${Math.round(v)}%`}
                      onChange={(v) => updateModulator(mod.id, { jitter: v / 100 })}
                    />
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-col gap-0.5 shrink-0 max-w-[92px]">
                    <span className="text-[7px] font-mono uppercase text-[#7d9288]">Input Source</span>
                    <select
                      data-testid={`env-source-select-${mod.id}`}
                      value={mod.envSourceTrackId}
                      onChange={(e) =>
                        updateModulator(mod.id, { envSourceTrackId: e.target.value })
                      }
                      className="bg-[#101412] border border-[#2a362f] rounded px-1 py-0.5 text-[8px] font-mono text-[#e3ece7] focus:outline-none truncate"
                    >
                      <option value="self">Self ({track.name})</option>
                      <option value="master">Master Bus</option>
                      {allTracks
                        .filter((t) => t.id !== track.id)
                        .map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                    </select>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <RotaryKnob
                      compact
                      label="ATK"
                      value={mod.attackMs}
                      min={1}
                      max={200}
                      step={1}
                      defaultValue={12}
                      size={22}
                      color="#38bdf8"
                      formatValue={(v) => `${Math.round(v)}ms`}
                      onChange={(v) => updateModulator(mod.id, { attackMs: v })}
                    />
                    <RotaryKnob
                      compact
                      label="REL"
                      value={mod.releaseMs}
                      min={10}
                      max={1000}
                      step={5}
                      defaultValue={140}
                      size={22}
                      color="#57d99f"
                      formatValue={(v) => `${Math.round(v)}ms`}
                      onChange={(v) => updateModulator(mod.id, { releaseMs: v })}
                    />
                    <RotaryKnob
                      compact
                      label="GAIN"
                      value={mod.sensitivity}
                      min={0.1}
                      max={4.0}
                      step={0.05}
                      defaultValue={1.4}
                      size={22}
                      color="#f59e0b"
                      formatValue={(v) => `${v.toFixed(1)}x`}
                      onChange={(v) => updateModulator(mod.id, { sensitivity: v })}
                    />
                  </div>
                </div>
              )}

              {/* Active Mappings */}
              {mod.mappings.length > 0 && (
                <div className="pt-1 border-t border-white/[0.07] space-y-1 max-h-[64px] overflow-y-auto">
                  {mod.mappings.map((mp) => (
                    <div
                      key={mp.id}
                      data-testid={`mod-mapping-row-${mp.id}`}
                      className="flex items-center gap-1.5 text-[8px] font-mono"
                    >
                      <span className="text-[#c6d6cd] truncate max-w-[82px]" title={mp.targetLabel}>
                        {mp.targetLabel}
                      </span>
                      <input
                        type="range"
                        data-testid={`mod-mapping-depth-${mp.id}`}
                        min={-100}
                        max={100}
                        step={1}
                        value={mp.depthPct}
                        onDoubleClick={() =>
                          updateModulator(mod.id, {
                            mappings: mod.mappings.map((x) =>
                              x.id === mp.id ? { ...x, depthPct: 35 } : x
                            ),
                          })
                        }
                        onChange={(e) =>
                          updateModulator(mod.id, {
                            mappings: mod.mappings.map((x) =>
                              x.id === mp.id ? { ...x, depthPct: Number(e.target.value) } : x
                            ),
                          })
                        }
                        className="flex-1 h-1 accent-[#38bdf8] cursor-pointer"
                        title="Signed Modulation Depth (-100% to +100%)"
                      />
                      <span className="tabular-nums w-8 text-right text-[#38bdf8]">
                        {mp.depthPct > 0 ? `+${mp.depthPct}` : mp.depthPct}%
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateModulator(mod.id, {
                            mappings: mod.mappings.filter((x) => x.id !== mp.id),
                          })
                        }
                        className="text-[#6f8278] hover:text-red-400 cursor-pointer"
                        title="Unmap target"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
};
