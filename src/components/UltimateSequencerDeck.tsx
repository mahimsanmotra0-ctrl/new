import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Copy,
  Dice5,
  Download,
  Eraser,
  Lock,
  Maximize2,
  Minimize2,
  Minus,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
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
  clearLaneSteps,
  compileSequencerToMidiNotes,
  createDefaultSeqStep,
  createDefaultUltimateSequencer,
  duplicatePatternToSlot,
  fillLaneEveryNSteps,
  generateEuclideanPattern,
  nudgeLaneSteps,
  paintLaneStep,
  toggleLaneSoloInList,
} from '../utils/ultimateSequencer';
import { AudioEngine } from '../audio/AudioEngine';
import { RotaryKnob } from './RotaryKnob';

interface UltimateSequencerDeckProps {
  track: Track;
  currentBeat: number;
  isPlaying: boolean;
  onUpdateTrack: (updated: Track) => void;
  onPushToTimelineMidi: (notes: ReturnType<typeof compileSequencerToMidiNotes>) => void;
  isFloating?: boolean;
  onToggleFloating?: () => void;
}

const CLOCK_DIVIDERS: SeqClockDivider[] = [
  '1/4',
  '1/8',
  '1/16',
  '1/32',
  '1/64',
  '1/8T',
  '1/16T',
  '1/8D',
  '1/16D',
  '5:4',
  '7:8',
  '3:4',
];

const DIRECTIONS: Array<{ id: SeqDirection; label: string }> = [
  { id: 'forward', label: 'FWD →' },
  { id: 'reverse', label: '← REV' },
  { id: 'pingpong', label: '↔ P-P' },
  { id: 'random', label: '? RND' },
];

const CONDITIONS: SeqCondition[] = [
  'always',
  '1:2',
  '2:2',
  '1:4',
  '2:4',
  '3:4',
  '4:4',
  'fill',
  '!fill',
  'first',
];

const SUB_LANES: Array<{
  id: SeqSubLaneType;
  label: string;
  color: string;
}> = [
  { id: 'velocity', label: 'Velocity', color: '#57d99f' },
  { id: 'probability', label: 'Prob %', color: '#38bdf8' },
  { id: 'ratchet', label: 'Ratchet', color: '#a78bfa' },
  { id: 'micro', label: 'Micro-Time', color: '#2dd4bf' },
  { id: 'gate', label: 'Gate %', color: '#9be28f' },
  { id: 'pitch', label: 'Pitch st', color: '#c0a9cc' },
  { id: 'plock', label: 'Cutoff Lock', color: '#f472b6' },
];

const REFINED_LANE_PALETTE = [
  '#57d99f',
  '#38bdf8',
  '#9be28f',
  '#a78bfa',
  '#2dd4bf',
  '#f472b6',
];

function getSubLaneNorm(step: SeqStep, subLane: SeqSubLaneType, fallbackCutoff: number): {
  norm: number;
  bipolar: boolean;
  display: string;
} {
  switch (subLane) {
    case 'velocity':
      return {
        norm: Math.max(0.02, Math.min(1, step.velocity / 127)),
        bipolar: false,
        display: `${Math.round(step.velocity)}`,
      };
    case 'probability':
      return {
        norm: Math.max(0.02, Math.min(1, step.probability / 100)),
        bipolar: false,
        display: `${Math.round(step.probability)}%`,
      };
    case 'ratchet':
      return {
        norm: Math.max(0.1, Math.min(1, (step.ratchet - 1) / 7)),
        bipolar: false,
        display: `${Math.round(step.ratchet)}x`,
      };
    case 'micro':
      return {
        norm: Math.max(0, Math.min(1, (step.microTiming + 50) / 100)),
        bipolar: true,
        display: `${step.microTiming > 0 ? '+' : ''}${Math.round(step.microTiming)}%`,
      };
    case 'gate':
      return {
        norm: Math.max(0.02, Math.min(1, (step.gatePct - 5) / 395)),
        bipolar: false,
        display: `${Math.round(step.gatePct)}%`,
      };
    case 'pitch':
      return {
        norm: Math.max(0, Math.min(1, (step.pitchSt + 24) / 48)),
        bipolar: true,
        display: `${step.pitchSt > 0 ? '+' : ''}${Math.round(step.pitchSt)}`,
      };
    case 'plock': {
      const hz = step.pLocks?.cutoffHz ?? fallbackCutoff;
      return {
        norm: Math.max(0.02, Math.min(1, (hz - 120) / (18000 - 120))),
        bipolar: false,
        display: hz >= 1000 ? `${(hz / 1000).toFixed(1)}k` : `${Math.round(hz)}`,
      };
    }
  }
}

function patchFromSubLaneNorm(
  step: SeqStep,
  subLane: SeqSubLaneType,
  norm: number
): Partial<SeqStep> {
  const n = Math.max(0, Math.min(1, norm));
  switch (subLane) {
    case 'velocity':
      return { velocity: Math.max(1, Math.min(127, Math.round(n * 127))) };
    case 'probability':
      return { probability: Math.max(0, Math.min(100, Math.round(n * 100))) };
    case 'ratchet':
      return { ratchet: Math.max(1, Math.min(8, Math.round(1 + n * 7))) };
    case 'micro':
      return { microTiming: Math.max(-50, Math.min(50, Math.round(-50 + n * 100))) };
    case 'gate':
      return { gatePct: Math.max(5, Math.min(400, Math.round((5 + n * 395) / 5) * 5)) };
    case 'pitch':
      return { pitchSt: Math.max(-24, Math.min(24, Math.round(-24 + n * 48))) };
    case 'plock':
      return {
        pLocks: {
          ...step.pLocks,
          cutoffHz: Math.round(120 + n * (18000 - 120)),
        },
      };
  }
}

const CustomSwingSlider: React.FC<{
  value: number;
  onChange: (nextPct: number) => void;
}> = ({ value, onChange }) => {
  const barRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const updateFromClientX = useCallback(
    (clientX: number) => {
      if (!barRef.current) return;
      const rect = barRef.current.getBoundingClientRect();
      const norm = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      onChange(Math.round(norm * 100));
    },
    [onChange]
  );

  useEffect(() => {
    if (!dragging) return;
    const onMove = (e: MouseEvent) => updateFromClientX(e.clientX);
    const onUp = () => setDragging(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [dragging, updateFromClientX]);

  return (
    <div
      data-testid="seq-swing-slider"
      className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/35 border border-white/[0.08] select-none"
      title="Global Groove Swing (Drag horizontally or double-click to reset)"
    >
      <span className="text-[8.5px] font-mono font-semibold text-[#8ea197] uppercase">
        Swg
      </span>
      <div
        ref={barRef}
        role="slider"
        aria-label="Global Swing Percentage"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value}
        tabIndex={0}
        onMouseDown={(e) => {
          e.preventDefault();
          setDragging(true);
          updateFromClientX(e.clientX);
        }}
        onDoubleClick={() => onChange(0)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
            e.preventDefault();
            onChange(Math.min(100, value + 2));
          } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
            e.preventDefault();
            onChange(Math.max(0, value - 2));
          }
        }}
        className="relative w-11 h-2 rounded-full bg-[#090d0b] border border-white/10 cursor-ew-resize overflow-hidden flex items-center"
      >
        <div
          className="h-full rounded-full transition-[width] duration-75"
          style={{
            width: `${Math.max(2, value)}%`,
            background: 'linear-gradient(90deg, #2fb87e 0%, #57d99f 100%)',
          }}
        />
        <div
          className="absolute top-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-white shadow-[0_0_5px_rgba(87,217,159,0.85)] border border-[#0a140f] pointer-events-none"
          style={{ left: `calc(${value}% - 4px)` }}
        />
      </div>
      <span className="text-[8.5px] font-mono font-bold text-[#57d99f] w-6 text-right tabular-nums">
        {value}%
      </span>
    </div>
  );
};

export const UltimateSequencerDeck: React.FC<UltimateSequencerDeckProps> = ({
  track,
  currentBeat,
  isPlaying,
  onUpdateTrack,
  onPushToTimelineMidi,
  isFloating = false,
  onToggleFloating,
}) => {
  const seq: UltimateSequencerState = useMemo(
    () => track.sequencer || createDefaultUltimateSequencer(),
    [track.sequencer]
  );

  const activePattern = seq.patterns[seq.activePattern] || seq.patterns.A;
  const lanes = activePattern?.lanes || [];
  const [selectedLaneId, setSelectedLaneId] = useState<string>(lanes[0]?.id || 'seq_lane_kick');
  const [selectedStepIdx, setSelectedStepIdx] = useState<number>(0);
  const [showGraphEditor, setShowGraphEditor] = useState<boolean>(() => isFloating);
  const [liveBeat, setLiveBeat] = useState<number>(currentBeat);

  useEffect(() => {
    setLiveBeat(currentBeat);
  }, [currentBeat]);

  useEffect(() => {
    if (!isPlaying) return;
    const engine = AudioEngine.getInstance();
    setLiveBeat(engine.getPlayheadBeat());
    return engine.subscribeBeatTick((beat) => {
      setLiveBeat(beat);
    });
  }, [isPlaying]);

  // Drag step painting state (FL Studio swipe paint + right-click erase)
  const paintDragRef = useRef<{
    laneId: string;
    paintActive: boolean;
    paintedIndices: Set<number>;
  } | null>(null);

  // Drag bar editing state for Graph Editor
  const graphDragRef = useRef<{
    laneId: string;
    stepIdx: number;
    subLane: SeqSubLaneType;
  } | null>(null);

  useEffect(() => {
    const clearDrag = () => {
      paintDragRef.current = null;
      graphDragRef.current = null;
    };
    window.addEventListener('pointerup', clearDrag);
    window.addEventListener('mouseup', clearDrag);
    return () => {
      window.removeEventListener('pointerup', clearDrag);
      window.removeEventListener('mouseup', clearDrag);
    };
  }, []);

  const selectedLane = lanes.find((l) => l.id === selectedLaneId) || lanes[0];
  const safeSelectedStepIdx = selectedLane
    ? Math.max(0, Math.min(selectedLane.stepCount - 1, selectedStepIdx))
    : 0;
  const selectedStep = selectedLane?.steps[safeSelectedStepIdx] || selectedLane?.steps[0];

  const commitSeq = useCallback(
    (nextSeq: UltimateSequencerState) => {
      onUpdateTrack({
        ...track,
        isSequencerTrack: true,
        sequencer: nextSeq,
      });
    },
    [onUpdateTrack, track]
  );

  const updatePatternLanes = useCallback(
    (updater: (prevLanes: SeqLane[]) => SeqLane[]) => {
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
    },
    [commitSeq, seq]
  );

  const updateLane = useCallback(
    (laneId: string, updater: (lane: SeqLane) => SeqLane) => {
      updatePatternLanes((prev) => prev.map((l) => (l.id === laneId ? updater(l) : l)));
    },
    [updatePatternLanes]
  );

  const updateStep = useCallback(
    (laneId: string, stepIdx: number, patch: Partial<SeqStep>) => {
      updateLane(laneId, (lane) => ({
        ...lane,
        steps: lane.steps.map((s, idx) => (idx === stepIdx ? { ...s, ...patch } : s)),
      }));
    },
    [updateLane]
  );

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
      const clampedPulses = Math.max(0, Math.min(lane.stepCount, pulses));
      const clampedRot = Math.max(0, Math.min(Math.max(0, lane.stepCount - 1), rotation));
      const pattern = generateEuclideanPattern(lane.stepCount, clampedPulses, clampedRot);
      return {
        ...lane,
        euclideanPulses: clampedPulses,
        euclideanRotation: clampedRot,
        steps: lane.steps.map((s, idx) =>
          idx < lane.stepCount ? { ...s, active: Boolean(pattern[idx]) } : s
        ),
      };
    });
  };

  const handleAddLane = () => {
    const idx = lanes.length;
    const newLane: SeqLane = {
      id: `seq_lane_${Date.now().toString(36)}`,
      name: `Channel ${idx + 1}`,
      color: REFINED_LANE_PALETTE[idx % REFINED_LANE_PALETTE.length],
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

  const handleDeleteLane = (laneId: string) => {
    if (lanes.length <= 1) return;
    const remaining = lanes.filter((l) => l.id !== laneId);
    updatePatternLanes(() => remaining);
    if (selectedLaneId === laneId && remaining[0]) {
      setSelectedLaneId(remaining[0].id);
    }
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
              pitchSt: seq.lockToScale
                ? Math.floor(Math.random() * 9) - 4
                : Math.floor(Math.random() * 13) - 6,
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

  const handleDuplicateToNextSlot = () => {
    const currIdx = SEQ_PATTERN_SLOTS.indexOf(seq.activePattern);
    const nextSlot = SEQ_PATTERN_SLOTS[(currIdx + 1) % SEQ_PATTERN_SLOTS.length];
    commitSeq(duplicatePatternToSlot(seq, seq.activePattern, nextSlot));
  };

  const stepPlayhead = isPlaying ? Math.floor(liveBeat * 4) : -1;
  const activeSubMeta = SUB_LANES.find((s) => s.id === seq.activeSubLane) || SUB_LANES[0];

  return (
    <div
      data-testid="ultimate-sequencer-deck"
      className="flex-1 flex flex-col gap-1 h-full overflow-hidden bg-[#0b100e] p-1.5 text-[10px] select-none"
    >
      {/* Compact FL Channel Rack Control Header */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 bg-[#121916] border border-white/[0.08] rounded-md px-2 py-1 shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
        <div className="flex items-center gap-1 flex-wrap">
          <button
            type="button"
            data-testid="seq-power-btn"
            onClick={() => commitSeq({ ...seq, enabled: !seq.enabled })}
            className={`px-1.5 py-0.5 rounded font-mono font-bold uppercase text-[9px] border transition-all cursor-pointer ${
              seq.enabled
                ? 'bg-[#57d99f] text-[#08130e] border-[#7be7b7]'
                : 'bg-black/35 text-[#809188] border-white/10 hover:text-white'
            }`}
          >
            {seq.enabled ? 'ON' : 'OFF'}
          </button>

          {/* Compact FL Pattern Bank A-H + Duplicate */}
          <div className="flex items-center gap-0.5 bg-[#090d0b] p-0.5 rounded border border-white/[0.08]">
            {SEQ_PATTERN_SLOTS.map((slot) => {
              const isAct = seq.activePattern === slot;
              const inChain = seq.patternChain.includes(slot);
              const hasActiveNotes = seq.patterns[slot]?.lanes.some((l) =>
                l.steps.slice(0, l.stepCount).some((st) => st.active)
              );
              return (
                <button
                  key={slot}
                  type="button"
                  data-testid={`seq-pattern-slot-${slot}`}
                  onClick={(e) => {
                    if (e.shiftKey) {
                      toggleChainSlot(slot);
                    } else {
                      commitSeq({ ...seq, activePattern: slot });
                    }
                  }}
                  title={`Pattern ${slot} (Click to switch · Shift+Click to chain)`}
                  className={`w-4 h-4 rounded-[3px] font-mono font-bold text-[8.5px] cursor-pointer relative transition-all flex items-center justify-center ${
                    isAct
                      ? 'bg-[#57d99f] text-[#08130e]'
                      : inChain
                      ? 'bg-[#57d99f]/18 text-[#57d99f] border border-[#57d99f]/35'
                      : 'text-[#7f9288] hover:text-white hover:bg-white/[0.05]'
                  }`}
                >
                  {slot}
                  {hasActiveNotes && !isAct && (
                    <span className="absolute bottom-0 right-0 w-1 h-1 rounded-full bg-[#38bdf8]" />
                  )}
                </button>
              );
            })}
            <button
              type="button"
              data-testid="seq-dup-pattern-btn"
              onClick={handleDuplicateToNextSlot}
              className="ml-0.5 px-1 h-4 rounded-[3px] bg-white/[0.05] hover:bg-white/[0.12] text-[#a7bab0] hover:text-white flex items-center gap-0.5 font-mono text-[8px] cursor-pointer"
              title="Duplicate current pattern into next bank slot"
            >
              <Copy className="w-2.5 h-2.5 text-[#57d99f]" />
              <span>Clone</span>
            </button>
          </div>

          <button
            type="button"
            data-testid="seq-fill-btn"
            onClick={() => commitSeq({ ...seq, fillActive: !seq.fillActive })}
            className={`flex items-center gap-0.5 px-1.5 py-0.5 rounded border font-mono font-bold uppercase text-[8.5px] transition-all cursor-pointer ${
              seq.fillActive
                ? 'bg-[#38bdf8] text-[#05131a] border-[#7dd3fc]'
                : 'bg-[#38bdf8]/12 text-[#7dd3fc] border-[#38bdf8]/35 hover:bg-[#38bdf8]/22'
            }`}
            title="Live Fill Mode (Triggers Fill-only steps)"
          >
            <Zap className="w-2.5 h-2.5" />
            <span>Fill</span>
          </button>

          <button
            type="button"
            onClick={() => commitSeq({ ...seq, lockToScale: !seq.lockToScale })}
            className={`flex items-center gap-0.5 px-1.5 py-0.5 rounded border text-[8.5px] font-mono font-semibold transition-colors cursor-pointer ${
              seq.lockToScale
                ? 'bg-[#9be28f]/15 border-[#9be28f]/45 text-[#9be28f]'
                : 'bg-black/25 border-white/10 text-[#7d8f86] hover:text-white'
            }`}
            title="Lock Pitch P-Locks to Scale"
          >
            {seq.lockToScale ? <Lock className="w-2.5 h-2.5" /> : <Unlock className="w-2.5 h-2.5" />}
            <span>{seq.scaleMode}</span>
          </button>

          <CustomSwingSlider
            value={seq.globalSwingPct}
            onChange={(val) => commitSeq({ ...seq, globalSwingPct: val })}
          />
        </div>

        <div className="flex items-center gap-1 flex-wrap">
          <button
            type="button"
            onClick={() => {
              updatePatternLanes((prev) =>
                prev.map((l) => ({ ...l, direction: 'forward', clockDivider: '1/16' }))
              );
            }}
            className="flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-black/35 hover:bg-white/[0.1] border border-white/[0.08] text-[#d3e0d9] font-mono text-[8.5px] cursor-pointer"
            title="Reset all channels back to 1/16 Forward"
          >
            <RefreshCw className="w-2.5 h-2.5 text-[#57d99f]" />
            <span>Sync</span>
          </button>
          <button
            type="button"
            data-testid="seq-add-lane-btn"
            onClick={handleAddLane}
            className="flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-black/35 hover:bg-white/[0.1] border border-white/[0.08] text-[#d3e0d9] font-mono text-[8.5px] cursor-pointer"
            title="Add Channel Lane"
          >
            <Plus className="w-2.5 h-2.5 text-[#57d99f]" />
            <span>Chan</span>
          </button>
          <button
            type="button"
            data-testid="seq-graph-toggle-btn"
            onClick={() => setShowGraphEditor((v) => !v)}
            className={`flex items-center gap-0.5 px-1.5 py-0.5 rounded border font-mono text-[8.5px] cursor-pointer transition-colors ${
              showGraphEditor
                ? 'bg-[#57d99f]/15 border-[#57d99f]/40 text-[#57d99f]'
                : 'bg-black/35 border-white/[0.08] text-[#8ea197] hover:text-white'
            }`}
            title="Toggle FL Multi-Step Graph Editor"
          >
            <SlidersHorizontal className="w-2.5 h-2.5" />
            <span>Graph</span>
          </button>
          <button
            type="button"
            data-testid="seq-push-midi-btn"
            onClick={() => {
              const compiled = compileSequencerToMidiNotes(seq, 16, 0);
              onPushToTimelineMidi(compiled);
            }}
            className="flex items-center gap-0.5 px-2 py-0.5 rounded bg-[#57d99f] text-[#08130e] font-mono font-bold uppercase text-[8.5px] hover:brightness-110 transition-all cursor-pointer"
            title="Push steps to MIDI clip on timeline"
          >
            <Download className="w-2.5 h-2.5" />
            <span>MIDI</span>
          </button>
          {onToggleFloating && (
            <button
              type="button"
              data-testid="seq-float-toggle-btn"
              onClick={onToggleFloating}
              className={`flex items-center gap-0.5 px-1.5 py-0.5 rounded border font-mono font-bold text-[8.5px] transition-colors cursor-pointer ${
                isFloating
                  ? 'bg-[#38bdf8]/20 border-[#38bdf8]/50 text-[#7dd3fc]'
                  : 'bg-white/[0.06] hover:bg-[#57d99f] hover:text-[#08130e] border-white/[0.1] text-[#d0dfd7]'
              }`}
              title={
                isFloating
                  ? 'Dock Channel Rack back into bottom workspace'
                  : 'Float Channel Rack like FL Studio'
              }
            >
              {isFloating ? (
                <>
                  <Minimize2 className="w-2.5 h-2.5" />
                  <span>Dock</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-2.5 h-2.5" />
                  <span>Float</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Compact Single-Row FL Studio Channel Rack Lanes */}
      <div className="flex-1 min-h-[110px] overflow-y-auto overflow-x-auto flex flex-col gap-1 pr-0.5">
        {lanes.map((lane) => {
          const isLaneSelected = selectedLane?.id === lane.id;
          const visibleSteps = lane.steps.slice(0, lane.stepCount);
          const activePlayIdx = isPlaying ? stepPlayhead % Math.max(1, lane.stepCount) : -1;

          return (
            <div
              key={lane.id}
              data-testid={`seq-lane-${lane.id}`}
              onClick={() => setSelectedLaneId(lane.id)}
              className={`rounded-md border transition-colors flex flex-wrap xl:flex-nowrap items-center gap-1.5 px-1.5 py-1 ${
                isLaneSelected
                  ? 'bg-[#141c19] border-[#57d99f]/55 shadow-[inset_0_1px_0_rgba(87,217,159,0.1)]'
                  : 'bg-[#101513] border-white/[0.07] hover:border-white/[0.15]'
              }`}
            >
              {/* Left Channel Block: Mute/Solo + Micro Vol/Pan + Compact Channel Button */}
              <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                <div
                  className="w-1 h-6 rounded-full shrink-0"
                  style={{
                    backgroundColor: lane.color,
                    boxShadow: `0 0 6px ${lane.color}55`,
                  }}
                />

                <button
                  type="button"
                  onClick={() => updateLane(lane.id, (l) => ({ ...l, mute: !l.mute }))}
                  className={`w-4 h-5 rounded-[3px] border flex items-center justify-center transition-colors cursor-pointer ${
                    lane.mute
                      ? 'bg-rose-500/80 border-rose-400 text-white'
                      : 'bg-[#090d0b] border-white/[0.08] text-[#8da096] hover:text-white'
                  }`}
                  title="Mute channel"
                >
                  {lane.mute ? <VolumeX className="w-2.5 h-2.5" /> : <Volume2 className="w-2.5 h-2.5" />}
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    updatePatternLanes((prev) =>
                      toggleLaneSoloInList(prev, lane.id, e.ctrlKey || e.metaKey)
                    );
                  }}
                  className={`w-4 h-5 rounded-[3px] border text-[8px] font-mono font-bold transition-colors cursor-pointer ${
                    lane.solo
                      ? 'bg-[#38bdf8] text-[#04141d] border-[#7dd3fc]'
                      : 'bg-[#090d0b] border-white/[0.08] text-[#8da096] hover:text-white'
                  }`}
                  title="Solo channel (Ctrl+Click for exclusive solo)"
                >
                  S
                </button>

                <div className="flex items-center gap-0.5 px-1 py-0.2 rounded bg-black/30 border border-white/[0.06]">
                  <RotaryKnob
                    label="V"
                    compact
                    hideUnderText
                    value={lane.volume}
                    min={0}
                    max={1.2}
                    step={0.02}
                    defaultValue={0.9}
                    size={16}
                    color={lane.color}
                    onChange={(v) => updateLane(lane.id, (l) => ({ ...l, volume: v }))}
                  />
                  <RotaryKnob
                    label="P"
                    compact
                    hideUnderText
                    value={lane.pan}
                    min={-1}
                    max={1}
                    step={0.05}
                    defaultValue={0}
                    size={16}
                    color="#38bdf8"
                    onChange={(v) => updateLane(lane.id, (l) => ({ ...l, pan: v }))}
                  />
                </div>

                <input
                  type="text"
                  aria-label={`${lane.name} channel name`}
                  value={lane.name}
                  onFocus={() => setSelectedLaneId(lane.id)}
                  onChange={(e) => updateLane(lane.id, (l) => ({ ...l, name: e.target.value }))}
                  className="bg-[#090d0b] border border-white/[0.08] focus:border-[#57d99f] rounded px-1.5 py-0.5 text-[#edf4f0] font-bold w-[76px] text-[9.5px] focus:outline-none truncate"
                />

                <select
                  aria-label={`${lane.name} source`}
                  value={lane.sourceMode}
                  onChange={(e) =>
                    updateLane(lane.id, (l) => ({
                      ...l,
                      sourceMode: e.target.value as SeqSourceMode,
                    }))
                  }
                  className="bg-[#090d0b] border border-white/[0.08] rounded px-1 py-0.5 text-[8.5px] font-mono text-[#9db0a6] cursor-pointer w-[48px]"
                >
                  <option value="drum_pad">Drum</option>
                  <option value="slice">Slice</option>
                  <option value="synth">Syn</option>
                  <option value="soundfont">Inst</option>
                </select>
              </div>

              {/* Center FL-Style Compact Fixed-Width Keycap Step Pads (Grouped by 4 Beats) */}
              <div
                onContextMenu={(e) => e.preventDefault()}
                className="flex flex-wrap items-center gap-y-1 shrink-0"
              >
                {visibleSteps.map((step, sIdx) => {
                  const isStepSel = isLaneSelected && safeSelectedStepIdx === sIdx;
                  const isPlayingHere = activePlayIdx === sIdx;
                  const beatGroupOdd = Math.floor(sIdx / 4) % 2 === 1;
                  const isEndOfBeatGroup = (sIdx + 1) % 4 === 0 && sIdx + 1 < visibleSteps.length;
                  const velPct = Math.round((step.velocity / 127) * 100);

                  return (
                    <button
                      key={sIdx}
                      type="button"
                      data-testid={`seq-step-${lane.id}-${sIdx}`}
                      onContextMenu={(e) => e.preventDefault()}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        setSelectedLaneId(lane.id);
                        setSelectedStepIdx(sIdx);
                        const paintActive = e.button === 2 ? false : !step.active;
                        paintDragRef.current = {
                          laneId: lane.id,
                          paintActive,
                          paintedIndices: new Set([sIdx]),
                        };
                        updateLane(lane.id, (l) => paintLaneStep(l, sIdx, paintActive));
                      }}
                      onPointerEnter={() => {
                        const drag = paintDragRef.current;
                        if (!drag || drag.laneId !== lane.id || drag.paintedIndices.has(sIdx)) return;
                        drag.paintedIndices.add(sIdx);
                        setSelectedStepIdx(sIdx);
                        updateLane(lane.id, (l) => paintLaneStep(l, sIdx, drag.paintActive));
                      }}
                      className={`${
                        isFloating ? 'w-[22px] h-[27px]' : 'w-[21px] h-[25px]'
                      } ${isEndOfBeatGroup ? 'mr-1.5' : 'mr-[2px]'} rounded-[4px] border relative flex flex-col items-center justify-between pt-1 pb-0.5 transition-all cursor-pointer overflow-hidden shrink-0 ${
                        step.active
                          ? 'border-white/30'
                          : beatGroupOdd
                          ? 'bg-[#1c2420] border-white/[0.09] hover:border-white/[0.24]'
                          : 'bg-[#101513] border-white/[0.07] hover:border-white/[0.24]'
                      } ${isStepSel ? 'ring-1 ring-white/85' : ''}`}
                      style={{
                        backgroundColor: step.active
                          ? `color-mix(in srgb, ${lane.color} ${34 + Math.round((velPct / 100) * 34)}%, #111815)`
                          : undefined,
                        boxShadow: isPlayingHere
                          ? 'inset 0 0 0 1.5px #57d99f, 0 0 8px rgba(87, 217, 159, 0.45)'
                          : step.active
                          ? 'inset 0 1px 0 rgba(255,255,255,0.25), inset 0 -1.5px 0 rgba(0,0,0,0.35)'
                          : 'inset 0 1px 0 rgba(255,255,255,0.03)',
                      }}
                      title={`Step ${sIdx + 1} · Vel ${step.velocity} · Prob ${step.probability}% · Ratchet ${step.ratchet}x · Right-click to erase`}
                    >
                      {/* Top Compact LED Dot/Pill */}
                      <span
                        className="w-3 h-[3px] rounded-full"
                        style={{
                          backgroundColor: isPlayingHere
                            ? '#ffffff'
                            : step.active
                            ? '#ffffff'
                            : beatGroupOdd
                            ? 'rgba(255,255,255,0.12)'
                            : 'rgba(255,255,255,0.06)',
                        }}
                      />
                      {/* Micro Velocity Fill Indicator */}
                      <span className="w-3.5 h-[2px] rounded-full bg-black/45 overflow-hidden">
                        <span
                          className="block h-full rounded-full"
                          style={{
                            width: `${step.active ? velPct : 0}%`,
                            backgroundColor: lane.color,
                          }}
                        />
                      </span>
                      {step.ratchet > 1 && (
                        <span className="absolute inset-x-0 top-1.5 text-center text-[6px] font-mono font-bold text-[#e9d5ff] leading-none pointer-events-none">
                          {step.ratchet}x
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Right Compact Quick Fill + Polymetric / Euclidean / Nudge Tools */}
              <div
                className="flex items-center gap-1 ml-auto shrink-0"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center gap-0.5 bg-[#090d0b] p-0.5 rounded border border-white/[0.07]">
                  {[2, 4, 8].map((everyN) => (
                    <button
                      key={everyN}
                      type="button"
                      data-testid={`seq-fill-${lane.id}-${everyN}`}
                      onClick={() => updateLane(lane.id, (l) => fillLaneEveryNSteps(l, everyN))}
                      className="px-1 py-0.2 rounded-[2px] text-[8px] font-mono font-semibold text-[#98aba1] hover:bg-[#57d99f] hover:text-[#08130e] transition-colors cursor-pointer"
                      title={`Fill every ${everyN} steps`}
                    >
                      /{everyN}
                    </button>
                  ))}
                  <button
                    type="button"
                    data-testid={`seq-clear-${lane.id}`}
                    onClick={() => updateLane(lane.id, (l) => clearLaneSteps(l))}
                    className="px-0.5 py-0.2 rounded-[2px] text-[#7c8f85] hover:bg-rose-500/25 hover:text-rose-200 transition-colors cursor-pointer"
                    title="Clear lane steps"
                  >
                    <Eraser className="w-2.5 h-2.5" />
                  </button>
                </div>

                {/* Compact Steps Counter */}
                <div className="flex items-center bg-[#090d0b] rounded border border-white/[0.08] px-1 py-0.2 gap-0.5 font-mono text-[8.5px]">
                  <button
                    type="button"
                    onClick={() => handleResizeSteps(lane.id, lane.stepCount - 1)}
                    className="text-[#9bb0a5] hover:text-white cursor-pointer"
                    aria-label={`Decrease steps for ${lane.name}`}
                  >
                    <Minus className="w-2.5 h-2.5" />
                  </button>
                  <span className="text-white font-bold w-3.5 text-center tabular-nums" title="Step count">
                    {lane.stepCount}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleResizeSteps(lane.id, lane.stepCount + 1)}
                    className="text-[#9bb0a5] hover:text-white cursor-pointer"
                    aria-label={`Increase steps for ${lane.name}`}
                  >
                    <Plus className="w-2.5 h-2.5" />
                  </button>
                </div>

                <select
                  aria-label={`${lane.name} clock divider`}
                  value={lane.clockDivider}
                  onChange={(e) =>
                    updateLane(lane.id, (l) => ({
                      ...l,
                      clockDivider: e.target.value as SeqClockDivider,
                    }))
                  }
                  className="bg-[#090d0b] border border-white/[0.08] rounded px-1 py-0.5 font-mono text-[8.5px] text-[#57d99f] cursor-pointer"
                >
                  {CLOCK_DIVIDERS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>

                <select
                  aria-label={`${lane.name} direction`}
                  value={lane.direction}
                  onChange={(e) =>
                    updateLane(lane.id, (l) => ({
                      ...l,
                      direction: e.target.value as SeqDirection,
                    }))
                  }
                  className="bg-[#090d0b] border border-white/[0.08] rounded px-1 py-0.5 font-mono text-[8.5px] text-[#dce8e1] cursor-pointer hidden md:block"
                >
                  {DIRECTIONS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.label}
                    </option>
                  ))}
                </select>

                {/* Micro Euclidean Pulses & Rotation */}
                <div className="hidden lg:flex items-center gap-0.5 bg-[#090d0b] px-1 py-0.2 rounded border border-white/[0.08] text-[8px] font-mono">
                  <Sparkles className="w-2 h-2 text-[#9be28f]" />
                  <button
                    type="button"
                    onClick={() =>
                      handleApplyEuclidean(lane.id, lane.euclideanPulses - 1, lane.euclideanRotation)
                    }
                    className="text-[#9bb0a5] hover:text-white cursor-pointer"
                    title="Decrease Euclidean pulses"
                  >
                    -
                  </button>
                  <span className="text-white font-bold tabular-nums w-3 text-center">
                    {lane.euclideanPulses}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      handleApplyEuclidean(lane.id, lane.euclideanPulses + 1, lane.euclideanRotation)
                    }
                    className="text-[#9bb0a5] hover:text-white cursor-pointer"
                    title="Increase Euclidean pulses"
                  >
                    +
                  </button>
                  <span className="text-white/20">/</span>
                  <button
                    type="button"
                    onClick={() =>
                      handleApplyEuclidean(lane.id, lane.euclideanPulses, lane.euclideanRotation + 1)
                    }
                    className="text-[#9bb0a5] hover:text-white cursor-pointer"
                    title="Rotate Euclidean pattern"
                  >
                    R{lane.euclideanRotation}
                  </button>
                </div>

                {/* Nudge & Randomize */}
                <button
                  type="button"
                  onClick={() => updateLane(lane.id, (l) => nudgeLaneSteps(l, -1))}
                  className="p-0.5 rounded bg-[#090d0b] border border-white/[0.08] text-[#cbd9d1] hover:bg-white/10 cursor-pointer"
                  title="Shift steps left"
                >
                  <ChevronLeft className="w-2.5 h-2.5" />
                </button>
                <button
                  type="button"
                  onClick={() => updateLane(lane.id, (l) => nudgeLaneSteps(l, 1))}
                  className="p-0.5 rounded bg-[#090d0b] border border-white/[0.08] text-[#cbd9d1] hover:bg-white/10 cursor-pointer"
                  title="Shift steps right"
                >
                  <ChevronRight className="w-2.5 h-2.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleRandomizeLane(lane.id)}
                  className="p-0.5 rounded bg-[#090d0b] border border-white/[0.08] text-[#9be28f] hover:bg-[#9be28f]/15 cursor-pointer"
                  title="Randomize steps"
                >
                  <Dice5 className="w-2.5 h-2.5" />
                </button>
                {lanes.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleDeleteLane(lane.id)}
                    className="p-0.5 rounded bg-[#090d0b] border border-white/[0.08] text-[#6e7e75] hover:text-rose-300 cursor-pointer"
                    title="Remove channel lane"
                  >
                    <Trash2 className="w-2.5 h-2.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Compact FL Graph Editor & Step Expression Bay */}
      {selectedLane && selectedStep && (
        <div className="bg-[#121916] border border-white/[0.08] rounded-md p-1.5 shrink-0 flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-white/[0.07] pb-1">
            <div className="flex items-center gap-1 flex-wrap">
              <span className="font-mono font-bold text-[#57d99f] mr-1 text-[9.5px]">
                {selectedLane.name} · Step {safeSelectedStepIdx + 1}
              </span>
              {SUB_LANES.map((sl) => (
                <button
                  key={sl.id}
                  type="button"
                  onClick={() => commitSeq({ ...seq, activeSubLane: sl.id })}
                  className={`px-1.5 py-0.5 rounded-[3px] font-mono font-semibold uppercase text-[8px] cursor-pointer transition-colors ${
                    seq.activeSubLane === sl.id
                      ? 'bg-[#57d99f] text-[#08130e] font-bold'
                      : 'bg-black/35 text-[#85988e] hover:text-white'
                  }`}
                >
                  {sl.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <span className="hidden md:flex items-center gap-1 text-[8px] font-mono text-[#7d8f86]">
                <ArrowLeftRight className="w-2.5 h-2.5 text-[#57d99f]" />
                Swipe paint · Right-click erase
              </span>
              <label className="flex items-center gap-1 text-[8.5px] font-mono text-[#90a399]">
                <span>Cond</span>
                <select
                  aria-label="Step condition"
                  value={selectedStep.condition}
                  onChange={(e) =>
                    updateStep(selectedLane.id, safeSelectedStepIdx, {
                      condition: e.target.value as SeqCondition,
                    })
                  }
                  className="bg-[#090d0b] border border-white/[0.1] rounded px-1 py-0.5 text-white font-mono text-[8.5px] cursor-pointer"
                >
                  {CONDITIONS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          {showGraphEditor && (
            <div
              data-testid="seq-graph-editor"
              className="flex items-end gap-[2px] bg-[#0a0f0d] border border-white/[0.06] rounded px-1.5 py-0.5"
            >
              {selectedLane.steps.slice(0, Math.min(16, selectedLane.stepCount)).map((st, sIdx) => {
                const info = getSubLaneNorm(st, seq.activeSubLane, selectedLane.filterCutoff);
                const isSel = sIdx === safeSelectedStepIdx;

                const applyGraphPointer = (e: React.PointerEvent<HTMLDivElement>) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const norm = Math.max(
                    0,
                    Math.min(1, 1 - (e.clientY - rect.top) / Math.max(1, rect.height))
                  );
                  setSelectedStepIdx(sIdx);
                  updateStep(
                    selectedLane.id,
                    sIdx,
                    patchFromSubLaneNorm(st, seq.activeSubLane, norm)
                  );
                };

                return (
                  <div
                    key={sIdx}
                    data-testid={`seq-graph-bar-${sIdx}`}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      graphDragRef.current = {
                        laneId: selectedLane.id,
                        stepIdx: sIdx,
                        subLane: seq.activeSubLane,
                      };
                      e.currentTarget.setPointerCapture(e.pointerId);
                      applyGraphPointer(e);
                    }}
                    onPointerMove={(e) => {
                      if (
                        graphDragRef.current &&
                        graphDragRef.current.laneId === selectedLane.id &&
                        graphDragRef.current.stepIdx === sIdx
                      ) {
                        applyGraphPointer(e);
                      }
                    }}
                    onPointerUp={(e) => {
                      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                        e.currentTarget.releasePointerCapture(e.pointerId);
                      }
                      graphDragRef.current = null;
                    }}
                    className={`relative flex-1 max-w-[34px] ${isFloating ? 'h-9' : 'h-6'} rounded-[2px] bg-white/[0.03] border cursor-ns-resize overflow-hidden flex items-end justify-center ${
                      isSel ? 'border-white/45' : 'border-white/[0.05] hover:border-white/[0.2]'
                    }`}
                    title={`Step ${sIdx + 1} ${activeSubMeta.label}: ${info.display}`}
                  >
                    <div
                      className="w-full transition-[height] duration-75"
                      style={{
                        height: `${Math.round(info.norm * 100)}%`,
                        backgroundColor: activeSubMeta.color,
                        opacity: st.active ? 0.85 : 0.25,
                      }}
                    />
                    <span className="absolute bottom-0 text-[6.5px] font-mono font-bold text-white/85 pointer-events-none">
                      {info.display}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Compact Selected Step Precision Knobs */}
          <div className="flex flex-wrap items-center gap-3 px-1">
            <RotaryKnob
              label="Vel"
              value={selectedStep.velocity}
              min={1}
              max={127}
              step={1}
              defaultValue={100}
              size={20}
              color="#57d99f"
              formatValue={(v) => `${Math.round(v)}`}
              onChange={(v) =>
                updateStep(selectedLane.id, safeSelectedStepIdx, { velocity: Math.round(v) })
              }
            />
            <RotaryKnob
              label="Prob"
              value={selectedStep.probability}
              min={0}
              max={100}
              step={1}
              defaultValue={100}
              size={20}
              color="#38bdf8"
              formatValue={(v) => `${Math.round(v)}%`}
              onChange={(v) =>
                updateStep(selectedLane.id, safeSelectedStepIdx, { probability: Math.round(v) })
              }
            />
            <RotaryKnob
              label="Ratchet"
              value={selectedStep.ratchet}
              min={1}
              max={8}
              step={1}
              defaultValue={1}
              size={20}
              color="#a78bfa"
              formatValue={(v) => `${Math.round(v)}x`}
              onChange={(v) =>
                updateStep(selectedLane.id, safeSelectedStepIdx, { ratchet: Math.round(v) })
              }
            />
            <RotaryKnob
              label="Pitch"
              value={selectedStep.pitchSt}
              min={-24}
              max={24}
              step={1}
              defaultValue={0}
              size={20}
              color="#c0a9cc"
              formatValue={(v) => `${v > 0 ? '+' : ''}${Math.round(v)}`}
              onChange={(v) =>
                updateStep(selectedLane.id, safeSelectedStepIdx, { pitchSt: Math.round(v) })
              }
            />
            <RotaryKnob
              label="Gate"
              value={selectedStep.gatePct}
              min={5}
              max={400}
              step={5}
              defaultValue={85}
              size={20}
              color="#9be28f"
              formatValue={(v) => `${Math.round(v)}%`}
              onChange={(v) =>
                updateStep(selectedLane.id, safeSelectedStepIdx, { gatePct: Math.round(v) })
              }
            />
            <RotaryKnob
              label="Micro"
              value={selectedStep.microTiming}
              min={-50}
              max={50}
              step={1}
              defaultValue={0}
              size={20}
              color="#2dd4bf"
              formatValue={(v) => `${v > 0 ? '+' : ''}${Math.round(v)}%`}
              onChange={(v) =>
                updateStep(selectedLane.id, safeSelectedStepIdx, { microTiming: Math.round(v) })
              }
            />
            <RotaryKnob
              label="Cutoff"
              value={selectedStep.pLocks.cutoffHz ?? selectedLane.filterCutoff}
              min={120}
              max={18000}
              step={40}
              defaultValue={18000}
              size={20}
              color="#f472b6"
              formatValue={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}`)}
              onChange={(v) =>
                updateStep(selectedLane.id, safeSelectedStepIdx, {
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
