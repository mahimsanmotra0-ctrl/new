import React, { useMemo, useState } from 'react';
import { Link2, Plus, Sliders, Trash2, X } from 'lucide-react';
import {
  Track,
  UniversalKnobPolarity,
  UniversalKnobTarget,
  UniversalMacroKnob,
} from '../types/daw';
import { RotaryKnob } from './RotaryKnob';

interface UniversalKnobsPanelProps {
  knobs: UniversalMacroKnob[];
  tracks: Track[];
  onChangeKnobs: (nextKnobs: UniversalMacroKnob[]) => void;
  onKnobTouchStart?: (knobId: string, value?: number) => void;
  onKnobTouchEnd?: (knobId: string) => void;
  onKnobAreaHoverChange?: (hovering: boolean) => void;
  focusedAutomationParam?: { trackId: string; paramId: string } | null;
  onClose: () => void;
}

const PARAM_OPTIONS: Array<{ path: string; label: string; defaultMin: number; defaultMax: number }> = [
  { path: 'track:volume', label: 'Track Volume', defaultMin: 0, defaultMax: 1.0 },
  { path: 'track:pan', label: 'Track Pan', defaultMin: -1, defaultMax: 1 },
  { path: 'fx:filterCutoff', label: 'Filter Cutoff (Hz)', defaultMin: 180, defaultMax: 18000 },
  { path: 'fx:resonance', label: 'Filter Reso (Q)', defaultMin: 0.7, defaultMax: 10 },
  { path: 'fx:highpassHz', label: 'High-Pass Cutoff', defaultMin: 20, defaultMax: 1800 },
  { path: 'fx:reverbMix', label: 'Reverb Send/Mix', defaultMin: 0, defaultMax: 0.85 },
  { path: 'fx:delayMix', label: 'Delay Mix', defaultMin: 0, defaultMax: 0.75 },
  { path: 'fx:drive', label: 'Tape / Tube Drive', defaultMin: 0, defaultMax: 0.9 },
  { path: 'fx:chorus', label: 'Stereo Width / Chorus', defaultMin: 0, defaultMax: 1 },
  { path: 'fx:compression', label: 'Punch / Compression', defaultMin: 0, defaultMax: 1 },
  { path: 'master:volume', label: 'Master Volume', defaultMin: 0, defaultMax: 1.0 },
  { path: 'master:filterCutoff', label: 'Master Filter Cutoff', defaultMin: 220, defaultMax: 18000 },
];

export const UniversalKnobsPanel: React.FC<UniversalKnobsPanelProps> = ({
  knobs,
  tracks,
  onChangeKnobs,
  onKnobTouchStart,
  onKnobTouchEnd,
  onKnobAreaHoverChange,
  focusedAutomationParam,
  onClose,
}) => {
  const [mappingKnobId, setMappingKnobId] = useState<string | null>(knobs[0]?.id || null);

  const macroKnobs = useMemo(() => knobs.filter((k) => k.kind === 'macro'), [knobs]);
  const characterKnobs = useMemo(() => knobs.filter((k) => k.kind === 'character'), [knobs]);
  const editingKnob = knobs.find((k) => k.id === mappingKnobId) || null;
  const userTracks = useMemo(() => tracks.filter((t) => t.type !== 'return'), [tracks]);

  const updateKnob = (id: string, patch: Partial<UniversalMacroKnob>) => {
    onChangeKnobs(knobs.map((k) => (k.id === id ? { ...k, ...patch } : k)));
  };

  const addTargetToKnob = (knobId: string) => {
    const firstTrackId = userTracks[0]?.id || 'master';
    const def = PARAM_OPTIONS[2]; // Filter Cutoff default
    const nextTarget: UniversalKnobTarget = {
      id: `utgt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      targetTrackId: firstTrackId,
      paramPath: def.path,
      label: def.label,
      min: def.defaultMin,
      max: def.defaultMax,
      polarity: 'unipolar',
    };
    const knob = knobs.find((k) => k.id === knobId);
    if (!knob) return;
    updateKnob(knobId, { targets: [...knob.targets, nextTarget] });
  };

  return (
    <section
      data-testid="universal-knobs-panel"
      aria-label="Universal Macro & Character Knobs"
      onMouseEnter={() => onKnobAreaHoverChange?.(true)}
      onMouseLeave={() => onKnobAreaHoverChange?.(false)}
      className="bg-[var(--daw-surface)] border-b border-[var(--daw-border)] px-3 py-2 shrink-0 shadow-md z-20"
    >
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2">
          <Sliders className="w-3.5 h-3.5 text-[var(--daw-accent)]" />
          <span className="text-[11px] font-bold uppercase tracking-wider text-white">
            Universal Knobs & Multi-Target Macros
          </span>
          <span className="text-[9.5px] text-[var(--daw-text-muted)]">
            Drag / Scroll • Shift 0.15x Fine • Dbl-Click Dial to Reset • Dbl-Click Label to Rename
          </span>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded hover:bg-white/10 text-[var(--daw-text-muted)] hover:text-white cursor-pointer"
          aria-label="Close Universal Knobs Panel"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-3">
        {/* 8 Assignable Macro Knobs */}
        <div className="flex flex-wrap items-center gap-2.5 bg-black/25 border border-[var(--daw-border)] rounded-md px-2.5 py-2">
          {macroKnobs.map((knob) => {
            const isSelected = editingKnob?.id === knob.id;
            return (
              <div
                key={knob.id}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setMappingKnobId(knob.id);
                }}
                className={`flex flex-col items-center gap-1 px-1.5 py-1 rounded transition-colors ${
                  isSelected ? 'bg-white/5 ring-1 ring-[var(--daw-accent)]/50' : ''
                }`}
              >
                <RotaryKnob
                  label={knob.label}
                  value={knob.value}
                  min={0}
                  max={1}
                  step={0.005}
                  defaultValue={knob.defaultValue}
                  size={34}
                  color={knob.color}
                  labelEditable
                  isAutomationActive={focusedAutomationParam?.paramId === `uknob:${knob.id}`}
                  testId={`uknob-${knob.id}`}
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  onInteractStart={() => onKnobTouchStart?.(knob.id, knob.value)}
                  onInteractEnd={() => onKnobTouchEnd?.(knob.id)}
                  onRenameLabel={(nextLabel) => updateKnob(knob.id, { label: nextLabel })}
                  onChange={(val) => updateKnob(knob.id, { value: val })}
                />
                <button
                  type="button"
                  onClick={() => setMappingKnobId(isSelected ? null : knob.id)}
                  className={`flex items-center gap-0.5 text-[8px] font-mono px-1 rounded border cursor-pointer ${
                    knob.targets.length > 0
                      ? 'border-[var(--daw-accent)]/40 bg-[var(--daw-accent)]/10 text-[var(--daw-accent)]'
                      : 'border-white/10 text-[var(--daw-text-muted)] hover:text-white'
                  }`}
                  title="Configure multi-target parameter bindings for this macro"
                >
                  <Link2 className="w-2 h-2" />
                  {knob.targets.length > 0 ? `${knob.targets.length} Map` : 'Map'}
                </button>
              </div>
            );
          })}
        </div>

        {/* 6 Instant Character & Mix Macros */}
        <div className="flex flex-wrap items-center gap-2.5 bg-black/25 border border-[var(--daw-border)] rounded-md px-2.5 py-2">
          <span className="text-[9px] font-bold uppercase tracking-wider text-[var(--daw-accent-2)] writing-mode-vertical mr-1">
            Mix Macros
          </span>
          {characterKnobs.map((knob) => (
            <div
              key={knob.id}
              className="flex flex-col items-center gap-1 px-1 py-1"
            >
              <RotaryKnob
                label={knob.label}
                value={knob.value}
                min={0}
                max={1}
                step={0.005}
                defaultValue={knob.defaultValue}
                size={32}
                color={knob.color}
                labelEditable
                isAutomationActive={focusedAutomationParam?.paramId === `uknob:${knob.id}`}
                testId={`uknob-${knob.id}`}
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onInteractStart={() => onKnobTouchStart?.(knob.id, knob.value)}
                onInteractEnd={() => onKnobTouchEnd?.(knob.id)}
                onRenameLabel={(nextLabel) => updateKnob(knob.id, { label: nextLabel })}
                onChange={(val) => updateKnob(knob.id, { value: val })}
              />
              <button
                type="button"
                onClick={() => setMappingKnobId(editingKnob?.id === knob.id ? null : knob.id)}
                className="text-[8px] font-mono text-[var(--daw-text-muted)] hover:text-[var(--daw-accent)] cursor-pointer"
              >
                {knob.targets.length} Tgt
              </button>
            </div>
          ))}
        </div>

        {/* Multi-Target Binding Editor for Selected Knob */}
        {editingKnob && (
          <div className="flex-1 min-w-[270px] bg-black/35 border border-[var(--daw-border)] rounded-md p-2 flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span
                  style={{ backgroundColor: editingKnob.color }}
                  className="w-2 h-2 rounded-full"
                />
                <span className="text-[10px] font-bold text-white uppercase">
                  {editingKnob.label} Targets
                </span>
              </div>
              <button
                type="button"
                data-testid="uknob-add-target-btn"
                onClick={() => addTargetToKnob(editingKnob.id)}
                className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--daw-accent)]/20 hover:bg-[var(--daw-accent)]/35 border border-[var(--daw-accent)]/50 text-[var(--daw-accent)] text-[9px] font-bold cursor-pointer"
              >
                <Plus className="w-2.5 h-2.5" />
                Add Target
              </button>
            </div>

            {editingKnob.targets.length === 0 ? (
              <p className="text-[9px] text-[var(--daw-text-muted)] py-1">
                No targets bound yet. Click "Add Target" to control track volume, filter, reverb, or master FX simultaneously.
              </p>
            ) : (
              <div className="flex flex-col gap-1 max-h-24 overflow-y-auto pr-0.5">
                {editingKnob.targets.map((tgt) => (
                  <div
                    key={tgt.id}
                    className="flex flex-wrap items-center gap-1 bg-[var(--daw-surface)] border border-white/10 rounded px-1.5 py-1 text-[9px]"
                  >
                    <select
                      aria-label="Target track"
                      value={tgt.targetTrackId}
                      onChange={(e) => {
                        const nextTargets = editingKnob.targets.map((x) =>
                          x.id === tgt.id ? { ...x, targetTrackId: e.target.value } : x
                        );
                        updateKnob(editingKnob.id, { targets: nextTargets });
                      }}
                      className="bg-black/50 border border-white/15 rounded px-1 py-0.5 text-white max-w-[95px] truncate"
                    >
                      <option value="master">Master Bus</option>
                      {tracks.map((tr) => (
                        <option key={tr.id} value={tr.id}>
                          {tr.name}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label="Target parameter"
                      value={tgt.paramPath}
                      onChange={(e) => {
                        const opt = PARAM_OPTIONS.find((p) => p.path === e.target.value);
                        const nextTargets = editingKnob.targets.map((x) =>
                          x.id === tgt.id
                            ? {
                                ...x,
                                paramPath: e.target.value,
                                label: opt?.label || e.target.value,
                                min: opt?.defaultMin ?? x.min,
                                max: opt?.defaultMax ?? x.max,
                              }
                            : x
                        );
                        updateKnob(editingKnob.id, { targets: nextTargets });
                      }}
                      className="bg-black/50 border border-white/15 rounded px-1 py-0.5 text-white max-w-[115px]"
                    >
                      {PARAM_OPTIONS.map((p) => (
                        <option key={p.path} value={p.path}>
                          {p.label}
                        </option>
                      ))}
                    </select>

                    <label className="flex items-center gap-0.5 text-[8.5px] text-[var(--daw-text-muted)]">
                      Min
                      <input
                        type="number"
                        step="0.05"
                        value={tgt.min}
                        onChange={(e) => {
                          const nextTargets = editingKnob.targets.map((x) =>
                            x.id === tgt.id ? { ...x, min: Number(e.target.value) } : x
                          );
                          updateKnob(editingKnob.id, { targets: nextTargets });
                        }}
                        className="w-12 bg-black/50 border border-white/15 rounded px-1 py-0.2 text-white font-mono"
                      />
                    </label>
                    <label className="flex items-center gap-0.5 text-[8.5px] text-[var(--daw-text-muted)]">
                      Max
                      <input
                        type="number"
                        step="0.05"
                        value={tgt.max}
                        onChange={(e) => {
                          const nextTargets = editingKnob.targets.map((x) =>
                            x.id === tgt.id ? { ...x, max: Number(e.target.value) } : x
                          );
                          updateKnob(editingKnob.id, { targets: nextTargets });
                        }}
                        className="w-12 bg-black/50 border border-white/15 rounded px-1 py-0.2 text-white font-mono"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() => {
                        const nextPol: UniversalKnobPolarity = tgt.polarity === 'bipolar' ? 'unipolar' : 'bipolar';
                        const nextTargets = editingKnob.targets.map((x) =>
                          x.id === tgt.id ? { ...x, polarity: nextPol } : x
                        );
                        updateKnob(editingKnob.id, { targets: nextTargets });
                      }}
                      className="px-1 py-0.2 rounded bg-black/40 border border-white/15 text-[var(--daw-accent)] uppercase font-mono cursor-pointer"
                      title="Toggle Unipolar vs Bipolar polarity"
                    >
                      {tgt.polarity === 'bipolar' ? 'Bip' : 'Uni'}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        updateKnob(editingKnob.id, {
                          targets: editingKnob.targets.filter((x) => x.id !== tgt.id),
                        });
                      }}
                      className="p-0.5 text-red-400 hover:text-red-300 cursor-pointer ml-auto"
                      aria-label="Remove target binding"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
