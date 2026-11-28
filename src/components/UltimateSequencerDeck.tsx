import React, { useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Dice5,
  Download,
  Lock,
  Plus,
  RefreshCw,
  Sparkles,
  Unlock,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import {
  SeqClockDivider,
  SeqCondition,
  SeqDirection,
  SeqLane,
  SeqPatternSlotId,
  SeqSourceMode,
  SeqStep,
  SeqSubLaneType,
  Track,
  UltimateSequencerState,
} from '../types/daw';
import {
  SEQ_PATTERN_SLOTS,
  compileSequencerToMidiNotes,
  createDefaultSeqStep,
  createDefaultUltimateSequencer,
  generateEuclideanPattern,
  nudgeLaneSteps,
} from '../utils/ultimateSequencer';
import { RotaryKnob } from './RotaryKnob';

interface UltimateSequencerDeckProps {
  track: Track;
  currentBeat: number;
  isPlaying: boolean;
  onUpdateTrack: (updated: Track) => void;
  onPushToTimelineMidi: (notes: ReturnType<typeof compileSequencerToMidiNotes>) => void;
}

const CLOCK_DIVIDERS: SeqClockDivider[] = [
  '1/4', '1/8', '1/16', '1/32', '1/64',
  '1/8T', '1/16T', '1/8D', '1/16D',
  '5:4', '7:8', '3:4',
];

const DIRECTIONS: Array<{ id: SeqDirection; label: string }> = [
  { id: 'forward', label: 'FWD →' },
  { id: 'reverse', label: '← REV' },
  { id: 'pingpong', label: '↔ P-P' },
  { id: 'random', label: '? RND' },
];

const CONDITIONS: SeqCondition[] = ['always', '1:2', '2:2', '1:4', '2:4', '3:4', '4:4', 'fill', '!fill', 'first'];

const SUB_LANES: Array<{ id: SeqSubLaneType; label: string }> = [
  { id: 'velocity', label: 'Velocity' },
  { id: 'probability', label: 'Prob %' },
  { id: 'ratchet', label: 'Ratchet' },
  { id: 'micro', label: 'Micro-Time' },
  { id: 'gate', label: 'Gate %' },
  { id: 'pitch', label: 'Pitch st' },
  { id: 'plock', label: 'P-Lock' },
];

export const UltimateSequencerDeck: React.FC<UltimateSequencerDeckProps> = ({
  track,
  currentBeat,
  isPlaying,
  onUpdateTrack,
  onPushToTimelineMidi,
}) => {
  const seq: UltimateSequencerState = useMemo(
    () => track.sequencer || createDefaultUltimateSequencer(),
    [track.sequencer]
  );

  const activePattern = seq.patterns[seq.activePattern] || seq.patterns.A;
  const lanes = activePattern?.lanes || [];
  const [selectedLaneId, setSelectedLaneId] = useState<string>(lanes[0]?.id || 'seq_lane_kick');
  const [selectedStepIdx, setSelectedStepIdx] = useState<number>(0);

  const selectedLane = lanes.find((l) => l.id === selectedLaneId) || lanes[0];
  const selectedStep = selectedLane?.steps[selectedStepIdx] || selectedLane?.steps[0];

  const commitSeq = (nextSeq: UltimateSequencerState) => {
    onUpdateTrack({
      ...track,
      isSequencerTrack: true,
      sequencer: nextSeq,
    });
  };

  const updatePatternLanes = (updater: (prevLanes: SeqLane[]) => SeqLane[]) => {
    const currPat = seq.patterns[seq.activePattern];
    if (!currPat) return;
    commitSeq({
      ...seq,
      patterns: {
        ...seq.patterns,
        [seq.activePattern]: {
          ...currPat,
          lanes: updater(currPat.lanes),
        },
      },
    });
  };

  const updateLane = (laneId: string, updater: (lane: SeqLane) => SeqLane) => {
    updatePatternLanes((prev) => prev.map((l) => (l.id === laneId ? updater(l) : l)));
  };

  const updateStep = (laneId: string, stepIdx: number, patch: Partial<SeqStep>) => {
    updateLane(laneId, (lane) => ({
      ...lane,
      steps: lane.steps.map((s, idx) => (idx === stepIdx ? { ...s, ...patch } : s)),
    }));
  };

  const handleResizeSteps = (laneId: string, nextCount: number) => {
    const count = Math.max(1, Math.min(64, Math.round(nextCount)));
    updateLane(laneId, (lane) => {
      const nextSteps = [...lane.steps];
      while (nextSteps.length < count) {
        nextSteps.push(createDefaultSeqStep(false, 100));
      }
      return { ...lane, stepCount: count, steps: nextSteps };
    });
  };

  const handleApplyEuclidean = (laneId: string, pulses: number, rotation: number) => {
    updateLane(laneId, (lane) => {
      const pattern = generateEuclideanPattern(lane.stepCount, pulses, rotation);
      return {
        ...lane,
        euclideanPulses: pulses,
        euclideanRotation: rotation,
        steps: lane.steps.map((s, idx) =>
          idx < lane.stepCount ? { ...s, active: Boolean(pattern[idx]) } : s
        ),
      };
    });
  };

  const handleAddLane = () => {
    const idx = lanes.length;
    const colors = ['#57d99f', '#9be28f', '#c0a9cc', '#f59e0b', '#38bdf8', '#f472b6'];
    const newLane: SeqLane = {
      id: `seq_lane_${Date.now().toString(36)}`,
      name: `Lane ${idx + 1}`,
      color: colors[idx % colors.length],
      sourceMode: track.instrumentType === 'drums' ? 'drum_pad' : 'synth',
      padIndex: idx % 16,
      midiNote: 48 + (idx % 12),
      mute: false,
      solo: false,
      volume: 0.9,
      pan: 0,
      pitchOffset: 0,
      filterCutoff: 16000,
      swingPct: 0,
      stepCount: 16,
      clockDivider: '1/16',
      direction: 'forward',
      euclideanPulses: 4,
      euclideanRotation: 0,
      steps: Array.from({ length: 16 }, (_, i) => createDefaultSeqStep(i % 4 === 0, 104)),
    };
    updatePatternLanes((prev) => [...prev, newLane]);
    setSelectedLaneId(newLane.id);
  };

  const handleRandomizeLane = (laneId: string) => {
    updateLane(laneId, (lane) => ({
      ...lane,
      steps: lane.steps.map((s, idx) =>
        idx < lane.stepCount
          ? {
              ...s,
              active: Math.random() > 0.52,
              velocity: 68 + Math.floor(Math.random() * 54),
              probability: Math.random() > 0.2 ? 100 : 65,
              pitchSt: seq.lockToScale ? Math.floor(Math.random() * 9) - 4 : Math.floor(Math.random() * 13) - 6,
            }
          : s
      ),
    }));
  };

  const toggleChainSlot = (slot: SeqPatternSlotId) => {
    const exists = seq.patternChain.includes(slot);
    const nextChain = exists
      ? seq.patternChain.length > 1
        ? seq.patternChain.filter((s) => s !== slot)
        : seq.patternChain
      : [...seq.patternChain, slot];
    commitSeq({ ...seq, patternChain: nextChain });
  };

  const stepPlayhead = isPlaying ? Math.floor(currentBeat * 4) : -1;

  return (
    <div
      data-testid="ultimate-sequencer-deck"
      className="flex-1 flex flex-col gap-2 h-full overflow-hidden bg-[var(--daw-bg)] p-2 text-[10px]"
    >
      {/* Top Transport, Pattern Chain A-H & Global Performance Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[var(--daw-surface)] border border-[var(--daw-border)] rounded-md px-2.5 py-1.5 shrink-0">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => commitSeq({ ...seq, enabled: !seq.enabled })}
            className={`px-2 py-0.5 rounded font-bold uppercase tracking-wider border cursor-pointer ${
              seq.enabled
                ? 'bg-[var(--daw-accent)] text-[#0a130f] border-[var(--daw-accent)]'
                : 'bg-black/30 text-[var(--daw-text-muted)] border-[var(--daw-border)]'
            }`}
          >
            {seq.enabled ? 'Seq ON' : 'Bypassed'}
          </button>

          {/* Pattern Slots A-H */}
          <div className="flex items-center gap-0.5 bg-black/35 p-0.5 rounded border border-[var(--daw-border)]">
            {SEQ_PATTERN_SLOTS.map((slot) => {
              const isAct = seq.activePattern === slot;
              const inChain = seq.patternChain.includes(slot);
              return (
                <button
                  key={slot}
                  type="button"
                  onClick={(e) => {
                    if (e.shiftKey) {
                      toggleChainSlot(slot);
                    } else {
                      commitSeq({ ...seq, activePattern: slot });
                    }
                  }}
                  title={`Pattern ${slot} (Click to select • Shift+Click to toggle in Chain)`}
                  className={`w-5 h-5 rounded font-mono font-bold text-[9.5px] cursor-pointer relative ${
                    isAct
                      ? 'bg-[var(--daw-accent)] text-[#0a130f]'
                      : inChain
                        ? 'bg-[var(--daw-accent)]/20 text-[var(--daw-accent)] border border-[var(--daw-accent)]/40'
                        : 'text-[var(--daw-text-muted)] hover:text-white'
                  }`}
                >
                  {slot}
                </button>
              );
            })}
            <span className="text-[8.5px] font-mono text-[var(--daw-text-muted)] px-1.5">
              Chain: {seq.patternChain.join('→')}
            </span>
          </div>

          <button
            type="button"
            data-testid="seq-fill-btn"
            onMouseDown={() => commitSeq({ ...seq, fillActive: true })}
            onMouseUp={() => commitSeq({ ...seq, fillActive: false })}
            onMouseLeave={() => seq.fillActive && commitSeq({ ...seq, fillActive: false })}
            onClick={() => commitSeq({ ...seq, fillActive: !seq.fillActive })}
            className={`flex items-center gap-1 px-2 py-0.5 rounded border font-bold uppercase cursor-pointer ${
              seq.fillActive
                ? 'bg-amber-400 text-black border-amber-300 shadow-[0_0_10px_rgba(251,191,36,0.45)]'
                : 'bg-amber-500/15 text-amber-300 border-amber-400/40 hover:bg-amber-500/25'
            }`}
            title="Live Performance Fill Mode (Triggers Fill-only steps)"
          >
            <Zap className="w-3 h-3" />
            Live Fill
          </button>

          <button
            type="button"
            onClick={() => commitSeq({ ...seq, lockToScale: !seq.lockToScale })}
            className={`flex items-center gap-1 px-1.5 py-0.5 rounded border text-[9px] font-semibold cursor-pointer ${
              seq.lockToScale
                ? 'bg-[var(--daw-accent-2)]/15 border-[var(--daw-accent-2)]/50 text-[var(--daw-accent-2)]'
                : 'border-[var(--daw-border)] text-[var(--daw-text-muted)]'
            }`}
          >
            {seq.lockToScale ? <Lock className="w-2.5 h-2.5" /> : <Unlock className="w-2.5 h-2.5" />}
            Scale Lock ({seq.scaleMode})
          </button>

          <label className="flex items-center gap-1 text-[9px] font-mono text-[var(--daw-text-muted)]">
            Swing {seq.globalSwingPct}%
            <input
              type="range"
              min={0}
              max={100}
              value={seq.globalSwingPct}
              onChange={(e) => commitSeq({ ...seq, globalSwingPct: Number(e.target.value) })}
              className="w-14 accent-[var(--daw-accent)]"
            />
          </label>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              updatePatternLanes((prev) =>
                prev.map((l) => ({ ...l, direction: 'forward', clockDivider: '1/16' }))
              );
            }}
            className="flex items-center gap-1 px-2 py-0.5 rounded bg-black/30 hover:bg-white/10 border border-[var(--daw-border)] text-white cursor-pointer"
            title="Sync / Reset polymetric lanes back to step 1"
          >
            <RefreshCw className="w-3 h-3 text-[var(--daw-accent)]" />
            Sync All
          </button>
          <button
            type="button"
            onClick={handleAddLane}
            className="flex items-center gap-1 px-2 py-0.5 rounded bg-black/30 hover:bg-white/10 border border-[var(--daw-border)] text-white cursor-pointer"
          >
            <Plus className="w-3 h-3 text-[var(--daw-accent)]" />
            Add Lane
          </button>
          <button
            type="button"
            data-testid="seq-push-midi-btn"
            onClick={() => {
              const compiled = compileSequencerToMidiNotes(seq, 16, 0);
              onPushToTimelineMidi(compiled);
            }}
            className="flex items-center gap-1 px-2.5 py-0.5 rounded bg-[var(--daw-accent)] text-[#0a130f] font-bold uppercase tracking-wider hover:brightness-110 cursor-pointer"
          >
            <Download className="w-3 h-3" />
            Push to Timeline MIDI
          </button>
        </div>
      </div>

      {/* Multi-Lane Step Matrix */}
      <div className="flex-1 overflow-y-auto flex flex-col gap-1.5 pr-1">
        {lanes.map((lane) => {
          const isLaneSelected = selectedLane?.id === lane.id;
          const visibleSteps = lane.steps.slice(0, lane.stepCount);
          const activePlayIdx = isPlaying ? stepPlayhead % Math.max(1, lane.stepCount) : -1;

          return (
            <div
              key={lane.id}
              onClick={() => setSelectedLaneId(lane.id)}
              className={`rounded-md border p-1.5 transition-colors flex flex-col gap-1 ${
                isLaneSelected
                  ? 'bg-[var(--daw-surface)] border-[var(--daw-accent)]/60'
                  : 'bg-[#121614] border-[var(--daw-border)]'
              }`}
            >
              {/* Lane Header Strip */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span style={{ backgroundColor: lane.color }} className="w-2 h-4 rounded-sm" />
                  <input
                    type="text"
                    value={lane.name}
                    onChange={(e) => updateLane(lane.id, (l) => ({ ...l, name: e.target.value }))}
                    className="bg-transparent border-b border-transparent hover:border-white/20 focus:border-[var(--daw-accent)] text-white font-bold w-24 text-[10px] focus:outline-none"
                  />

                  <select
                    aria-label={`${lane.name} source`}
                    value={lane.sourceMode}
                    onChange={(e) =>
                      updateLane(lane.id, (l) => ({ ...l, sourceMode: e.target.value as SeqSourceMode }))
                    }
                    className="bg-black/40 border border-white/10 rounded px-1 py-0.2 text-[9px] text-[var(--daw-text-muted)]"
                  >
                    <option value="drum_pad">Drum Pad</option>
                    <option value="slice">Slice</option>
                    <option value="synth">Synth</option>
                    <option value="soundfont">Instrument</option>
                  </select>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      updateLane(lane.id, (l) => ({ ...l, mute: !l.mute }));
                    }}
                    className={`p-0.5 rounded border cursor-pointer ${
                      lane.mute ? 'bg-red-500/30 border-red-400 text-red-200' : 'border-white/10 text-[var(--daw-text-muted)]'
                    }`}
                    title="Mute lane"
                  >
                    {lane.mute ? <VolumeX className="w-2.5 h-2.5" /> : <Volume2 className="w-2.5 h-2.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      updateLane(lane.id, (l) => ({ ...l, solo: !l.solo }));
                    }}
                    className={`px-1 rounded border text-[8.5px] font-bold cursor-pointer ${
                      lane.solo ? 'bg-amber-400 text-black border-amber-300' : 'border-white/10 text-[var(--daw-text-muted)]'
                    }`}
                  >
                    S
                  </button>

                  {/* Polymetric Step Count 1-64 */}
                  <label className="flex items-center gap-0.5 text-[9px] font-mono text-[var(--daw-text-muted)]">
                    Steps
                    <input
                      type="number"
                      min={1}
                      max={64}
                      value={lane.stepCount}
                      onChange={(e) => handleResizeSteps(lane.id, Number(e.target.value))}
                      className="w-10 bg-black/40 border border-white/15 rounded px-1 text-white text-center"
                    />
                  </label>

                  {/* Clock Divider */}
                  <select
                    aria-label={`${lane.name} clock divider`}
                    value={lane.clockDivider}
                    onChange={(e) =>
                      updateLane(lane.id, (l) => ({ ...l, clockDivider: e.target.value as SeqClockDivider }))
                    }
                    className="bg-black/40 border border-white/15 rounded px-1 py-0.2 font-mono text-[9px] text-[var(--daw-accent)]"
                  >
                    {CLOCK_DIVIDERS.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>

                  {/* Playback Direction */}
                  <select
                    aria-label={`${lane.name} direction`}
                    value={lane.direction}
                    onChange={(e) =>
                      updateLane(lane.id, (l) => ({ ...l, direction: e.target.value as SeqDirection }))
                    }
                    className="bg-black/40 border border-white/15 rounded px-1 py-0.2 font-mono text-[9px] text-white"
                  >
                    {DIRECTIONS.map((d) => (
                      <option key={d.id} value={d.id}>{d.label}</option>
                    ))}
                  </select>
                </div>

                {/* Euclidean, Nudge & Randomize */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  <div className="flex items-center gap-1 bg-black/30 px-1.5 py-0.2 rounded border border-white/10 text-[9px] font-mono">
                    <Sparkles className="w-2.5 h-2.5 text-[var(--daw-accent-2)]" />
                    <span>Euc</span>
                    <input
                      type="number"
                      min={0}
                      max={lane.stepCount}
                      value={lane.euclideanPulses}
                      onChange={(e) =>
                        handleApplyEuclidean(lane.id, Number(e.target.value), lane.euclideanRotation)
                      }
                      className="w-8 bg-black/50 border border-white/15 rounded text-center text-white"
                      title="Euclidean pulses"
                    />
                    <span>Rot</span>
                    <input
                      type="number"
                      min={0}
                      max={Math.max(0, lane.stepCount - 1)}
                      value={lane.euclideanRotation}
                      onChange={(e) =>
                        handleApplyEuclidean(lane.id, lane.euclideanPulses, Number(e.target.value))
                      }
                      className="w-8 bg-black/50 border border-white/15 rounded text-center text-white"
                      title="Euclidean rotation"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={() => updateLane(lane.id, (l) => nudgeLaneSteps(l, -1))}
                    className="p-0.5 rounded bg-black/35 border border-white/10 text-white hover:bg-white/10 cursor-pointer"
                    title="Nudge steps left"
                  >
                    <ChevronLeft className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => updateLane(lane.id, (l) => nudgeLaneSteps(l, 1))}
                    className="p-0.5 rounded bg-black/35 border border-white/10 text-white hover:bg-white/10 cursor-pointer"
                    title="Nudge steps right"
                  >
                    <ChevronRight className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRandomizeLane(lane.id)}
                    className="flex items-center gap-0.5 px-1.5 py-0.2 rounded bg-black/35 border border-white/10 text-[var(--daw-accent-2)] hover:bg-white/10 cursor-pointer"
                    title="Musical Randomize lane"
                  >
                    <Dice5 className="w-2.5 h-2.5" />
                    Rnd
                  </button>
                </div>
              </div>

              {/* Steps Row */}
              <div className="grid grid-cols-16 gap-1">
                {visibleSteps.map((step, sIdx) => {
                  const isStepSel = isLaneSelected && selectedStepIdx === sIdx;
                  const isPlayingHere = activePlayIdx === sIdx;
                  const barBeatGroup = Math.floor(sIdx / 4) % 2 === 1;
                  return (
                    <button
                      key={sIdx}
                      type="button"
                      data-testid={`seq-step-${lane.id}-${sIdx}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedLaneId(lane.id);
                        setSelectedStepIdx(sIdx);
                        updateStep(lane.id, sIdx, { active: !step.active });
                      }}
                      className={`h-7 rounded border relative flex flex-col items-center justify-end pb-0.5 transition-all cursor-pointer ${
                        step.active
                          ? 'text-black font-bold border-white/40'
                          : barBeatGroup
                            ? 'bg-black/45 border-white/10 hover:border-white/30'
                            : 'bg-black/25 border-white/10 hover:border-white/30'
                      } ${isStepSel ? 'ring-1 ring-white' : ''} ${
                        isPlayingHere ? 'ring-2 ring-amber-400' : ''
                      }`}
                      style={
                        step.active
                          ? {
                              backgroundColor: lane.color,
                              opacity: 0.45 + (step.velocity / 127) * 0.55,
                            }
                          : undefined
                      }
                      title={`Step ${sIdx + 1} • Vel ${step.velocity} • Prob ${step.probability}% • Ratchet ${step.ratchet}x • Cond ${step.condition}`}
                    >
                      <span className={`text-[7.5px] font-mono leading-none ${step.active ? 'text-black/80' : 'text-white/35'}`}>
                        {sIdx + 1}
                      </span>
                      {step.ratchet > 1 && (
                        <span className="absolute top-0.5 right-0.5 text-[7px] font-mono font-bold text-amber-200 bg-black/70 px-0.5 rounded">
                          {step.ratchet}x
                        </span>
                      )}
                      {step.condition !== 'always' && (
                        <span className="absolute top-0.5 left-0.5 text-[6.5px] font-mono text-sky-200 bg-black/70 px-0.5 rounded">
                          {step.condition}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Expression & P-Lock Sub-Lane Inspector */}
      {selectedLane && selectedStep && (
        <div className="bg-[var(--daw-surface)] border border-[var(--daw-border)] rounded-md p-2 shrink-0 flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-1">
            <div className="flex items-center gap-1 flex-wrap">
              <span className="font-mono font-bold text-[var(--daw-accent)] mr-1">
                {selectedLane.name} • Step {selectedStepIdx + 1}
              </span>
              {SUB_LANES.map((sl) => (
                <button
                  key={sl.id}
                  type="button"
                  onClick={() => commitSeq({ ...seq, activeSubLane: sl.id })}
                  className={`px-2 py-0.5 rounded font-semibold uppercase text-[9px] cursor-pointer ${
                    seq.activeSubLane === sl.id
                      ? 'bg-[var(--daw-accent)] text-[#0a130f]'
                      : 'bg-black/30 text-[var(--daw-text-muted)] hover:text-white'
                  }`}
                >
                  {sl.label}
                </button>
              ))}
            </div>

            <label className="flex items-center gap-1 text-[9px] text-[var(--daw-text-muted)]">
              Cond:
              <select
                aria-label="Step condition"
                value={selectedStep.condition}
                onChange={(e) =>
                  updateStep(selectedLane.id, selectedStepIdx, {
                    condition: e.target.value as SeqCondition,
                  })
                }
                className="bg-black/45 border border-white/15 rounded px-1 py-0.5 text-white font-mono"
              >
                {CONDITIONS.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-4 px-1">
            <RotaryKnob
              label="Velocity"
              value={selectedStep.velocity}
              min={1}
              max={127}
              step={1}
              defaultValue={100}
              size={28}
              formatValue={(v) => `${Math.round(v)}`}
              onChange={(v) => updateStep(selectedLane.id, selectedStepIdx, { velocity: Math.round(v) })}
            />
            <RotaryKnob
              label="Prob %"
              value={selectedStep.probability}
              min={0}
              max={100}
              step={1}
              defaultValue={100}
              size={28}
              color="#38bdf8"
              formatValue={(v) => `${Math.round(v)}%`}
              onChange={(v) => updateStep(selectedLane.id, selectedStepIdx, { probability: Math.round(v) })}
            />
            <RotaryKnob
              label="Ratchet"
              value={selectedStep.ratchet}
              min={1}
              max={8}
              step={1}
              defaultValue={1}
              size={28}
              color="#f59e0b"
              formatValue={(v) => `${Math.round(v)}x`}
              onChange={(v) => updateStep(selectedLane.id, selectedStepIdx, { ratchet: Math.round(v) })}
            />
            <RotaryKnob
              label="Pitch st"
              value={selectedStep.pitchSt}
              min={-24}
              max={24}
              step={1}
              defaultValue={0}
              size={28}
              color="#c0a9cc"
              formatValue={(v) => `${v > 0 ? '+' : ''}${Math.round(v)}`}
              onChange={(v) => updateStep(selectedLane.id, selectedStepIdx, { pitchSt: Math.round(v) })}
            />
            <RotaryKnob
              label="Gate %"
              value={selectedStep.gatePct}
              min={5}
              max={400}
              step={5}
              defaultValue={85}
              size={28}
              color="#9be28f"
              formatValue={(v) => `${Math.round(v)}%`}
              onChange={(v) => updateStep(selectedLane.id, selectedStepIdx, { gatePct: Math.round(v) })}
            />
            <RotaryKnob
              label="Micro %"
              value={selectedStep.microTiming}
              min={-50}
              max={50}
              step={1}
              defaultValue={0}
              size={28}
              formatValue={(v) => `${v > 0 ? '+' : ''}${Math.round(v)}%`}
              onChange={(v) => updateStep(selectedLane.id, selectedStepIdx, { microTiming: Math.round(v) })}
            />
            <RotaryKnob
              label="Cutoff P-Lock"
              value={selectedStep.pLocks.cutoffHz ?? selectedLane.filterCutoff}
              min={120}
              max={18000}
              step={40}
              defaultValue={18000}
              size={28}
              color="#f472b6"
              formatValue={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}`)}
              onChange={(v) =>
                updateStep(selectedLane.id, selectedStepIdx, {
                  pLocks: { ...selectedStep.pLocks, cutoffHz: Math.round(v) },
                })
              }
            />
          </div>
        </div>
      )}
    </div>
  );
};
