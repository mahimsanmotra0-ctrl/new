import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Copy,
  Dice5,
  Download,
  Eraser,
  FolderOpen,
  Lock,
  Maximize2,
  Minimize2,
  Minus,
  Music,
  Play,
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
  MAX_SEQ_STEPS,
  SEQ_CLOCK_STEP_BEATS,
  SEQ_PATTERN_SLOTS,
  clearLaneSteps,
  compileSequencerToMidiNotes,
  createDefaultSeqStep,
  createDefaultUltimateSequencer,
  duplicatePatternToSlot,
  expandPatternToSteps,
  fillLaneEveryNSteps,
  generateEuclideanPattern,
  nudgeLaneSteps,
  paintLaneStep,
  resizeLaneSteps,
  toggleLaneSoloInList,
} from '../utils/ultimateSequencer';
import { AudioEngine } from '../audio/AudioEngine';
import { generateSampleAudioBuffer, SampleItem } from '../utils/sampleLibrary';
import { ensureUserCustomSampleBuffer, UserCustomSample } from '../utils/customSampleStorage';
import { RotaryKnob } from './RotaryKnob';
import { DawContextMenu, DawContextMenuItem } from './DawContextMenu';

interface UltimateSequencerDeckProps {
  track: Track;
  currentBeat: number;
  isPlaying: boolean;
  onUpdateTrack: (updated: Track) => void;
  onPushToTimelineMidi: (notes: ReturnType<typeof compileSequencerToMidiNotes>) => void;
  isFloating?: boolean;
  onToggleFloating?: () => void;
  onOpenPianoRollTab?: () => void;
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

const BAR_PRESETS = [16, 32, 64, 128, 256, 512];

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
function formatMidiNoteLabel(midi: number): string {
  const clamped = Math.max(0, Math.min(127, Math.round(midi)));
  const octave = Math.floor(clamped / 12) - 1;
  return `${NOTE_NAMES[clamped % 12]}${octave}`;
}

function getSubLaneNorm(
  step: SeqStep,
  subLane: SeqSubLaneType,
  fallbackCutoff: number
): {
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
      className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/35 border border-white/[0.08] select-none shrink-0"
      title="Global Groove Swing (Drag horizontally or double-click to reset)"
    >
      <span className="text-[8.5px] font-mono font-semibold text-[#8ea197] uppercase">Swg</span>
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
  onOpenPianoRollTab,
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
  const [showPatternToolsMenu, setShowPatternToolsMenu] = useState<boolean>(false);
  const [expandedLaneToolsId, setExpandedLaneToolsId] = useState<string | null>(null);
  const [showInlinePianoAll, setShowInlinePianoAll] = useState<boolean>(true);
  const [autoFollowPlayhead, setAutoFollowPlayhead] = useState<boolean>(true);
  const [dragOverLaneId, setDragOverLaneId] = useState<string | null>(null);
  const [liveBeat, setLiveBeat] = useState<number>(currentBeat);
  const [laneContextMenu, setLaneContextMenu] = useState<{
    x: number;
    y: number;
    laneId: string;
    stepIdx?: number;
  } | null>(null);

  const scrollCanvasRef = useRef<HTMLDivElement | null>(null);
  const audioInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const copiedStepRef = useRef<SeqStep | null>(null);

  const stepCellW = isFloating ? 26 : 24;
  const stepGapPx = 2;
  const cellPitchPx = stepCellW + stepGapPx;
  const stickyChannelW = isFloating ? 276 : 258;

  const maxLaneSteps = useMemo(
    () => Math.max(16, ...lanes.map((l) => l.stepCount || 16)),
    [lanes]
  );
  const matrixWidthPx = maxLaneSteps * cellPitchPx;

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

  // Smooth Auto-Follow Playhead across horizontal scroll when expanded > 16 steps
  const stepPlayhead = isPlaying ? Math.floor(liveBeat * 4) : -1;
  useEffect(() => {
    if (!isPlaying || !autoFollowPlayhead || stepPlayhead < 0) return;
    const scroller = scrollCanvasRef.current;
    if (!scroller || matrixWidthPx <= scroller.clientWidth - stickyChannelW) return;
    const wrappedStep = stepPlayhead % Math.max(1, maxLaneSteps);
    const stepX = wrappedStep * cellPitchPx;
    const visibleStepsW = Math.max(120, scroller.clientWidth - stickyChannelW);
    if (stepX < scroller.scrollLeft + 24 || stepX > scroller.scrollLeft + visibleStepsW - 48) {
      scroller.scrollLeft = Math.max(0, stepX - visibleStepsW * 0.25);
    }
  }, [isPlaying, autoFollowPlayhead, stepPlayhead, maxLaneSteps, cellPitchPx, matrixWidthPx, stickyChannelW]);

  // Drag step painting state (FL Studio swipe paint + Shift+right-drag erase)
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

  // Vertical pitch drag on inline piano roll notes
  const pianoDragRef = useRef<{
    laneId: string;
    stepIdx: number;
    startY: number;
    startPitchSt: number;
  } | null>(null);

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

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const pd = pianoDragRef.current;
      if (pd) {
        const deltaSt = Math.round((pd.startY - e.clientY) / 5);
        const nextPitchSt = Math.max(-24, Math.min(24, pd.startPitchSt + deltaSt));
        updateStep(pd.laneId, pd.stepIdx, { pitchSt: nextPitchSt });
      }
    };
    const clearDrag = () => {
      paintDragRef.current = null;
      graphDragRef.current = null;
      pianoDragRef.current = null;
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('pointerup', clearDrag);
    window.addEventListener('mouseup', clearDrag);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('pointerup', clearDrag);
      window.removeEventListener('mouseup', clearDrag);
    };
  }, [updateStep]);

  const handleResizeSteps = (laneId: string, nextCount: number) => {
    updateLane(laneId, (lane) => resizeLaneSteps(lane, nextCount));
  };

  const handleSetAllPatternSteps = useCallback(
    (targetSteps: number) => {
      const clamped = Math.max(4, Math.min(MAX_SEQ_STEPS, Math.round(targetSteps)));
      const currPat = seq.patterns[seq.activePattern];
      if (!currPat) return;
      commitSeq({
        ...seq,
        patterns: {
          ...seq.patterns,
          [seq.activePattern]: expandPatternToSteps(currPat, clamped),
        },
      });
    },
    [commitSeq, seq]
  );

  const handleAuditionLane = useCallback(
    async (lane: SeqLane, overrideMidi?: number) => {
      const engine = AudioEngine.getInstance();
      await engine.initContext();
      const pitch = overrideMidi ?? lane.midiNote + lane.pitchOffset;
      if (lane.sourceMode === 'audio_file' && lane.customAudioBufferId) {
        const buf = engine.getAudioBuffer(lane.customAudioBufferId);
        if (buf) {
          engine.playAudioBuffer(
            lane.customAudioBufferId,
            track.id,
            undefined,
            0,
            Math.min(4, Math.max(0.18, buf.duration)),
            pitch - lane.midiNote,
            Math.max(0.05, Math.min(1.4, lane.volume ?? 0.9)),
            0
          );
          return;
        }
      }
      if ((lane.sourceMode === 'drum_pad' || lane.sourceMode === 'slice') && track.drumPads && lane.padIndex !== undefined) {
        const pad = track.drumPads[lane.padIndex];
        if (pad) {
          engine.triggerDrumPad({ ...pad, pan: lane.pan }, track.id, undefined, 112);
          return;
        }
      }
      engine.noteOn(pitch, 108, track);
      window.setTimeout(() => engine.noteOff(pitch, track.id), 240);
    },
    [track]
  );

  const handleLoadAudioFileToLane = useCallback(
    async (laneId: string, file: File) => {
      const engine = AudioEngine.getInstance();
      await engine.initContext();
      try {
        const decoded = await engine.decodeAudioFile(file);
        const peaks =
          decoded.peaks.length > 0
            ? decoded.peaks
            : engine.extractPeaks(decoded.buffer, 48);
        const cleanName = file.name.replace(/\.[^/.]+$/, '').slice(0, 26);
        updateLane(laneId, (l) => ({
          ...l,
          name: cleanName || l.name,
          sourceMode: 'audio_file',
          customAudioBufferId: decoded.bufferId,
          customAudioName: file.name,
          customAudioPeaks: peaks.slice(0, 64),
          customAudioDurationSec: Math.round(decoded.buffer.duration * 100) / 100,
        }));
        const loadedLane = lanes.find((l) => l.id === laneId);
        if (loadedLane) {
          engine.playAudioBuffer(
            decoded.bufferId,
            track.id,
            undefined,
            0,
            Math.min(2.2, Math.max(0.18, decoded.buffer.duration)),
            0,
            Math.max(0.05, Math.min(1.4, loadedLane.volume ?? 0.9)),
            0
          );
        }
      } catch {
        // ignore invalid audio files silently
      }
    },
    [lanes, track.id, updateLane]
  );

  const handleDropOnLane = useCallback(
    async (e: React.DragEvent, laneId: string) => {
      e.preventDefault();
      e.stopPropagation();
      setDragOverLaneId(null);

      // 1. Native audio file drop
      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        const audioFile = Array.from(e.dataTransfer.files).find(
          (f) => f.type.startsWith('audio/') || /\.(wav|mp3|ogg|flac|m4a|aiff)$/i.test(f.name)
        );
        if (audioFile) {
          await handleLoadAudioFileToLane(laneId, audioFile);
          return;
        }
      }

      // 2. Studio Browser sample / userSample drop
      const jsonStr = e.dataTransfer.getData('application/json');
      if (!jsonStr) return;
      try {
        const parsed = JSON.parse(jsonStr);
        const engine = AudioEngine.getInstance();
        await engine.initContext();
        const ctx = engine.getContext();
        if (!ctx) return;

        if (parsed?.dragKind === 'userSample') {
          const smp = parsed as UserCustomSample;
          const buf = await ensureUserCustomSampleBuffer(smp);
          const bufId = smp.bufferId || `buf_seq_user_${smp.id || Date.now()}`;
          if (buf) engine.storeAudioBuffer(bufId, buf);
          const peaks =
            smp.peaks && smp.peaks.length > 0
              ? smp.peaks.slice(0, 64)
              : buf
              ? engine.extractPeaks(buf, 48)
              : [];
          updateLane(laneId, (l) => ({
            ...l,
            name: (smp.name || l.name).slice(0, 26),
            sourceMode: 'audio_file',
            customAudioBufferId: bufId,
            customAudioName: smp.name,
            customAudioPeaks: peaks,
            customAudioDurationSec: Math.round((buf?.duration ?? smp.durationSeconds ?? 1) * 100) / 100,
          }));
          return;
        }

        if (parsed?.dragKind === 'sample' || (parsed?.name && parsed?.category)) {
          const smp = parsed as SampleItem;
          const buf = generateSampleAudioBuffer(ctx, smp);
          const bufId = `buf_seq_${Date.now()}_${smp.id || 'smp'}`;
          engine.storeAudioBuffer(bufId, buf);
          const peaks = engine.extractPeaks(buf, 48);
          updateLane(laneId, (l) => ({
            ...l,
            name: (smp.name || l.name).slice(0, 26),
            sourceMode: 'audio_file',
            customAudioBufferId: bufId,
            customAudioName: smp.name,
            customAudioPeaks: peaks,
            customAudioDurationSec: Math.round(buf.duration * 100) / 100,
          }));
          engine.playAudioBuffer(bufId, track.id, undefined, 0, Math.min(2, buf.duration), 0, 0.9, 0);
        }
      } catch {
        // ignore non-sample payloads
      }
    },
    [handleLoadAudioFileToLane, track.id, updateLane]
  );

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
    const stepLen = Math.max(16, maxLaneSteps);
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
      stepCount: stepLen,
      clockDivider: '1/16',
      direction: 'forward',
      euclideanPulses: 4,
      euclideanRotation: 0,
      steps: Array.from({ length: stepLen }, (_, i) => createDefaultSeqStep(i % 4 === 0, 104)),
    };
    updatePatternLanes((prev) => [...prev, newLane]);
    setSelectedLaneId(newLane.id);
  };

  const handleDuplicateLane = (laneId: string) => {
    const src = lanes.find((l) => l.id === laneId);
    if (!src) return;
    const clone: SeqLane = {
      ...src,
      id: `seq_lane_${Date.now().toString(36)}`,
      name: `${src.name} 2`,
      solo: false,
      steps: src.steps.map((s) => ({ ...s, pLocks: { ...s.pLocks } })),
    };
    updatePatternLanes((prev) => {
      const idx = prev.findIndex((l) => l.id === laneId);
      const next = [...prev];
      next.splice(idx + 1, 0, clone);
      return next;
    });
    setSelectedLaneId(clone.id);
  };

  const handleDeleteLane = (laneId: string) => {
    if (lanes.length <= 1) return;
    const remaining = lanes.filter((l) => l.id !== laneId);
    updatePatternLanes(() => remaining);
    if (selectedLaneId === laneId && remaining[0]) {
      setSelectedLaneId(remaining[0].id);
    }
    if (expandedLaneToolsId === laneId) {
      setExpandedLaneToolsId(null);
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

  const handleDoubleCloneLaneSteps = (laneId: string) => {
    updateLane(laneId, (lane) => {
      const curCount = Math.max(1, lane.stepCount);
      const nextCount = Math.min(MAX_SEQ_STEPS, curCount * 2);
      const nextSteps: SeqStep[] = [];
      for (let i = 0; i < nextCount; i++) {
        const src = lane.steps[i % curCount] || createDefaultSeqStep(false, 100);
        nextSteps.push({ ...src, pLocks: { ...src.pLocks } });
      }
      return {
        ...lane,
        stepCount: nextCount,
        steps: nextSteps,
      };
    });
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

  const activeSubMeta = SUB_LANES.find((s) => s.id === seq.activeSubLane) || SUB_LANES[0];

  const laneMenuItems = useMemo<DawContextMenuItem[]>(() => {
    if (!laneContextMenu) return [];
    const targetLane = lanes.find((l) => l.id === laneContextMenu.laneId);
    if (!targetLane) return [];
    const stepIdx = laneContextMenu.stepIdx;
    const stepObj = stepIdx !== undefined ? targetLane.steps[stepIdx] : undefined;

    const items: DawContextMenuItem[] = [
      {
        id: 'audition',
        label: 'Audition Channel Sound',
        icon: <Play className="w-3.5 h-3.5" />,
        onSelect: () => {
          void handleAuditionLane(
            targetLane,
            stepObj ? targetLane.midiNote + targetLane.pitchOffset + stepObj.pitchSt : undefined
          );
        },
      },
      {
        id: 'load-audio',
        label: targetLane.customAudioName ? `Replace Audio (${targetLane.customAudioName})` : 'Load Audio File...',
        icon: <FolderOpen className="w-3.5 h-3.5" />,
        onSelect: () => audioInputRefs.current[targetLane.id]?.click(),
      },
    ];

    if (stepIdx !== undefined && stepObj) {
      items.push(
        { id: 'sep-step', label: '', separator: true, onSelect: () => {} },
        {
          id: 'toggle-step',
          label: stepObj.active ? `Clear Step ${stepIdx + 1}` : `Activate Step ${stepIdx + 1}`,
          onSelect: () => updateLane(targetLane.id, (l) => paintLaneStep(l, stepIdx, !stepObj.active)),
        },
        {
          id: 'copy-step',
          label: `Copy Step ${stepIdx + 1}`,
          icon: <Copy className="w-3.5 h-3.5" />,
          onSelect: () => {
            copiedStepRef.current = { ...stepObj, pLocks: { ...stepObj.pLocks } };
          },
        },
        ...(copiedStepRef.current
          ? [
              {
                id: 'paste-step',
                label: `Paste to Step ${stepIdx + 1}`,
                onSelect: () => {
                  if (!copiedStepRef.current) return;
                  updateStep(targetLane.id, stepIdx, {
                    ...copiedStepRef.current,
                    pLocks: { ...copiedStepRef.current.pLocks },
                  });
                },
              },
            ]
          : []),
        {
          id: 'reset-step-pitch',
          label: 'Reset Step Pitch & Velocity',
          onSelect: () => updateStep(targetLane.id, stepIdx, { pitchSt: 0, velocity: 108 }),
        }
      );
    }

    items.push(
      { id: 'sep-fill', label: '', separator: true, onSelect: () => {} },
      {
        id: 'fill-2',
        label: 'Fill Every 2 Steps',
        onSelect: () => updateLane(targetLane.id, (l) => fillLaneEveryNSteps(l, 2)),
      },
      {
        id: 'fill-4',
        label: 'Fill Every 4 Steps',
        onSelect: () => updateLane(targetLane.id, (l) => fillLaneEveryNSteps(l, 4)),
      },
      {
        id: 'fill-8',
        label: 'Fill Every 8 Steps',
        onSelect: () => updateLane(targetLane.id, (l) => fillLaneEveryNSteps(l, 8)),
      },
      {
        id: 'double-steps',
        label: `Double Steps (${targetLane.stepCount} → ${Math.min(MAX_SEQ_STEPS, targetLane.stepCount * 2)})`,
        icon: <Plus className="w-3.5 h-3.5" />,
        disabled: targetLane.stepCount >= MAX_SEQ_STEPS,
        onSelect: () => handleDoubleCloneLaneSteps(targetLane.id),
      },
      {
        id: 'clear-lane',
        label: 'Clear Channel Steps',
        icon: <Eraser className="w-3.5 h-3.5" />,
        onSelect: () => updateLane(targetLane.id, (l) => clearLaneSteps(l)),
      },
      {
        id: 'rand-lane',
        label: 'Randomize Groove',
        icon: <Dice5 className="w-3.5 h-3.5" />,
        onSelect: () => handleRandomizeLane(targetLane.id),
      },
      { id: 'sep-chan', label: '', separator: true, onSelect: () => {} },
      {
        id: 'dup-lane',
        label: 'Duplicate Channel',
        icon: <Copy className="w-3.5 h-3.5" />,
        onSelect: () => handleDuplicateLane(targetLane.id),
      },
      {
        id: 'del-lane',
        label: 'Delete Channel',
        icon: <Trash2 className="w-3.5 h-3.5" />,
        danger: true,
        disabled: lanes.length <= 1,
        onSelect: () => handleDeleteLane(targetLane.id),
      }
    );

    return items;
  }, [laneContextMenu, lanes, handleAuditionLane, updateLane, updateStep]);

  const totalBars = Math.max(1, Math.ceil(maxLaneSteps / 16));

  return (
    <div
      data-testid="ultimate-sequencer-deck"
      className="flex-1 flex flex-col gap-1.5 h-full overflow-hidden bg-transparent p-2 text-[10px] select-none"
      onClick={() => {
        if (showPatternToolsMenu) setShowPatternToolsMenu(false);
      }}
    >
      {/* Primary FL+ Control Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[var(--daw-control-bg)] border border-[var(--daw-control-border)] rounded-lg px-2.5 py-1.5 shrink-0">
        {/* Left Zone: Power + Pattern Bank A-H + Infinite Step Length Bar Controls + Swing */}
        <div className="flex items-center gap-1.5 flex-wrap min-w-0">
          <button
            type="button"
            data-testid="seq-power-btn"
            onClick={() => commitSeq({ ...seq, enabled: !seq.enabled })}
            className={`px-2 py-0.5 rounded-md font-mono font-bold uppercase text-[9.5px] border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              seq.enabled
                ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] border-[var(--daw-accent)]'
                : 'bg-[var(--daw-well-bg)] text-[var(--daw-text-muted)] border-[var(--daw-control-border)] hover:text-[var(--daw-text)]'
            }`}
          >
            {seq.enabled ? 'ON' : 'OFF'}
          </button>

          <div
            className="flex items-center gap-0.5 bg-[var(--daw-well-bg)] p-0.5 rounded-md border border-[var(--daw-control-border)] shrink-0"
            title="Pattern Bank A–H (Click to switch · Shift+Click to chain)"
          >
            <span className="px-1 text-[9px] font-mono text-[var(--daw-text-subtle)] hidden sm:inline">
              Pat
            </span>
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
                  className={`w-5 h-5 rounded-[4px] font-mono font-bold text-[9px] cursor-pointer relative transition-colors flex items-center justify-center ${
                    isAct
                      ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)]'
                      : inChain
                      ? 'bg-[var(--daw-accent-soft)] text-[var(--daw-accent)] border border-[var(--daw-accent-ring)]'
                      : 'text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] hover:bg-[var(--daw-control-hover-bg)]'
                  }`}
                >
                  {slot}
                  {hasActiveNotes && !isAct && (
                    <span className="absolute bottom-0.5 right-0.5 w-1 h-1 rounded-full bg-[#38bdf8]" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Expandable Length Selector & +Bar Infinite Expander */}
          <div
            className="flex items-center gap-0.5 bg-[var(--daw-well-bg)] p-0.5 rounded-md border border-[var(--daw-control-border)] shrink-0 font-mono text-[8.5px]"
            title={`Pattern Span: ${totalBars} Bar${totalBars > 1 ? 's' : ''} (${maxLaneSteps} Steps, expandable up to ${MAX_SEQ_STEPS})`}
          >
            <button
              type="button"
              onClick={() => handleSetAllPatternSteps(Math.max(16, maxLaneSteps - 16))}
              disabled={maxLaneSteps <= 16}
              className="px-1 py-0.5 rounded text-[var(--daw-text-muted)] hover:text-white disabled:opacity-35 cursor-pointer"
              title="Shrink pattern by 1 bar (-16 steps)"
            >
              -16
            </button>
            {BAR_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => handleSetAllPatternSteps(preset)}
                className={`px-1.5 py-0.5 rounded-[3px] tabular-nums cursor-pointer transition-colors ${
                  maxLaneSteps === preset
                    ? 'bg-[var(--daw-accent-soft)] text-[var(--daw-accent)] font-bold'
                    : 'text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
                }`}
              >
                {preset}
              </button>
            ))}
            <button
              type="button"
              data-testid="seq-expand-bars-btn"
              onClick={() => handleSetAllPatternSteps(Math.min(MAX_SEQ_STEPS, maxLaneSteps + 16))}
              disabled={maxLaneSteps >= MAX_SEQ_STEPS}
              className="px-1.5 py-0.5 rounded-[3px] bg-[var(--daw-accent-soft)] hover:bg-[var(--daw-accent)] text-[var(--daw-accent)] hover:text-[var(--daw-accent-ink)] font-bold cursor-pointer disabled:opacity-40"
              title="Expand sequence infinitely (+16 steps / +1 Bar)"
            >
              +Bar
            </button>
          </div>

          <CustomSwingSlider
            value={seq.globalSwingPct}
            onChange={(val) => commitSeq({ ...seq, globalSwingPct: val })}
          />
        </div>

        {/* Right Zone: Primary Actions + Notes Preview + Graph + Secondary Tools */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-testid="seq-add-lane-btn"
            onClick={handleAddLane}
            className="flex items-center gap-1 px-2 py-1 rounded-md bg-[var(--daw-well-bg)] hover:bg-[var(--daw-control-hover-bg)] border border-[var(--daw-control-border)] text-[var(--daw-text)] font-mono text-[9.5px] font-medium cursor-pointer whitespace-nowrap transition-colors"
            title="Add New Sequencer Channel"
          >
            <Plus className="w-3 h-3 text-[var(--daw-accent)]" />
            <span>Add Channel</span>
          </button>

          <button
            type="button"
            onClick={() => setShowInlinePianoAll((v) => !v)}
            className={`flex items-center gap-1 px-2 py-1 rounded-md border font-mono text-[9.5px] font-medium cursor-pointer whitespace-nowrap transition-colors ${
              showInlinePianoAll
                ? 'bg-[#38bdf8]/15 border-[#38bdf8]/40 text-[#7dd3fc] font-semibold'
                : 'bg-[var(--daw-well-bg)] border-[var(--daw-control-border)] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
            }`}
            title="Toggle Inline Piano-Roll Note Preview across channels"
          >
            <Music className="w-3 h-3" />
            <span>Notes</span>
          </button>

          <button
            type="button"
            data-testid="seq-graph-toggle-btn"
            onClick={() => setShowGraphEditor((v) => !v)}
            className={`flex items-center gap-1 px-2 py-1 rounded-md border font-mono text-[9.5px] font-medium cursor-pointer whitespace-nowrap transition-colors ${
              showGraphEditor
                ? 'bg-[var(--daw-accent-soft)] border-[var(--daw-accent-ring)] text-[var(--daw-accent)] font-semibold'
                : 'bg-[var(--daw-well-bg)] border-[var(--daw-control-border)] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
            }`}
            title="Toggle Step Graph & Expression Knobs"
          >
            <SlidersHorizontal className="w-3 h-3" />
            <span>Step Graph</span>
          </button>

          <div className="relative" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              data-testid="seq-pattern-tools-btn"
              onClick={() => setShowPatternToolsMenu((v) => !v)}
              className={`flex items-center gap-1 px-2 py-1 rounded-md border font-mono text-[9.5px] font-medium cursor-pointer whitespace-nowrap transition-colors ${
                showPatternToolsMenu || seq.fillActive || seq.lockToScale
                  ? 'bg-[var(--daw-control-hover-bg)] border-[var(--daw-accent-ring)] text-[var(--daw-text)]'
                  : 'bg-[var(--daw-well-bg)] border-[var(--daw-control-border)] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
              }`}
              title="Pattern Tools: Clone, Fill Mode, Scale Lock, Follow Playhead, Sync All"
            >
              <Sparkles className="w-3 h-3 text-[var(--daw-accent)]" />
              <span>Tools</span>
              {(seq.fillActive || seq.lockToScale) && (
                <span className="text-[8.5px] text-[var(--daw-accent)] font-bold">
                  {[seq.fillActive ? 'Fill' : '', seq.lockToScale ? seq.scaleMode : '']
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              )}
              <span className="text-[8px] opacity-70">▾</span>
            </button>

            {showPatternToolsMenu && (
              <div
                data-testid="seq-pattern-tools-menu"
                className="absolute right-0 top-8 w-56 liquid-glass-popover rounded-lg p-2 z-50 flex flex-col gap-1.5 text-[10px] font-mono text-[var(--daw-text)]"
              >
                <div className="px-1 pb-1 border-b border-[var(--glass-border)] text-[9.5px] font-semibold text-[var(--daw-text-muted)]">
                  Pattern {seq.activePattern} Options ({totalBars} Bars)
                </div>

                <button
                  type="button"
                  data-testid="seq-dup-pattern-btn"
                  onClick={() => {
                    handleDuplicateToNextSlot();
                    setShowPatternToolsMenu(false);
                  }}
                  className="w-full flex items-center justify-between px-2 py-1.5 rounded-md bg-[var(--daw-well-bg)] hover:bg-[var(--daw-control-hover-bg)] border border-[var(--daw-control-border)] cursor-pointer transition-colors"
                >
                  <span className="flex items-center gap-1.5">
                    <Copy className="w-3 h-3 text-[var(--daw-accent)]" />
                    <span>Clone to Next Slot</span>
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="seq-fill-btn"
                  onClick={() => commitSeq({ ...seq, fillActive: !seq.fillActive })}
                  className={`w-full flex items-center justify-between px-2 py-1.5 rounded-md border cursor-pointer transition-colors ${
                    seq.fillActive
                      ? 'bg-[#38bdf8]/20 border-[#38bdf8]/50 text-[#7dd3fc] font-bold'
                      : 'bg-[var(--daw-well-bg)] border-[var(--daw-control-border)] hover:bg-[var(--daw-control-hover-bg)]'
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <Zap className="w-3 h-3" />
                    <span>Live Fill Mode</span>
                  </span>
                  <span>{seq.fillActive ? 'Active' : 'Off'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => commitSeq({ ...seq, lockToScale: !seq.lockToScale })}
                  className={`w-full flex items-center justify-between px-2 py-1.5 rounded-md border cursor-pointer transition-colors ${
                    seq.lockToScale
                      ? 'bg-[var(--daw-accent-soft)] border-[var(--daw-accent-ring)] text-[var(--daw-accent)] font-bold'
                      : 'bg-[var(--daw-well-bg)] border-[var(--daw-control-border)] hover:bg-[var(--daw-control-hover-bg)]'
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    {seq.lockToScale ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                    <span>Scale Lock ({seq.scaleMode})</span>
                  </span>
                  <span>{seq.lockToScale ? 'On' : 'Off'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setAutoFollowPlayhead((v) => !v)}
                  className={`w-full flex items-center justify-between px-2 py-1.5 rounded-md border cursor-pointer transition-colors ${
                    autoFollowPlayhead
                      ? 'bg-[var(--daw-accent-soft)] border-[var(--daw-accent-ring)] text-[var(--daw-accent)] font-bold'
                      : 'bg-[var(--daw-well-bg)] border-[var(--daw-control-border)]'
                  }`}
                >
                  <span>Auto-Follow Playhead</span>
                  <span>{autoFollowPlayhead ? 'On' : 'Off'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    updatePatternLanes((prev) =>
                      prev.map((l) => ({ ...l, direction: 'forward', clockDivider: '1/16' }))
                    );
                    setShowPatternToolsMenu(false);
                  }}
                  className="w-full flex items-center justify-between px-2 py-1.5 rounded-md bg-[var(--daw-well-bg)] hover:bg-[var(--daw-control-hover-bg)] border border-[var(--daw-control-border)] cursor-pointer transition-colors"
                >
                  <span className="flex items-center gap-1.5">
                    <RefreshCw className="w-3 h-3 text-[var(--daw-accent)]" />
                    <span>Sync All Lanes (1/16 FWD)</span>
                  </span>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            data-testid="seq-push-midi-btn"
            onClick={() => {
              const maxSpanBeats = lanes.reduce((acc, l) => {
                const sb = SEQ_CLOCK_STEP_BEATS[l.clockDivider] || 0.25;
                return Math.max(acc, Math.max(1, l.stepCount) * sb);
              }, 16);
              const totalCompileBeats = Math.max(16, Math.ceil(maxSpanBeats / 4) * 4);
              const compiled = compileSequencerToMidiNotes(seq, totalCompileBeats, 0);
              onPushToTimelineMidi(compiled);
            }}
            className="flex items-center gap-1 px-2.5 py-1 rounded-md bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] font-mono font-bold text-[9.5px] hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
            title="Push steps to MIDI clip on timeline"
          >
            <Download className="w-3 h-3" />
            <span>To MIDI</span>
          </button>

          {onToggleFloating && (
            <button
              type="button"
              data-testid="seq-float-toggle-btn"
              onClick={onToggleFloating}
              className={`flex items-center gap-1 px-2 py-1 rounded-md border font-mono font-semibold text-[9.5px] transition-colors cursor-pointer whitespace-nowrap ${
                isFloating
                  ? 'bg-[#38bdf8]/20 border-[#38bdf8]/50 text-[#7dd3fc]'
                  : 'bg-[var(--daw-well-bg)] hover:bg-[var(--daw-accent)] hover:text-[var(--daw-accent-ink)] border-[var(--daw-control-border)] text-[var(--daw-text)]'
              }`}
              title={
                isFloating
                  ? 'Dock Channel Rack back into bottom workspace'
                  : 'Pop out Channel Rack into a resizable floating window'
              }
            >
              {isFloating ? (
                <>
                  <Minimize2 className="w-3 h-3" />
                  <span>Dock</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3 h-3" />
                  <span>Float</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Unified Horizontally & Vertically Scrollable FL+ Channel Rack Canvas */}
      <div
        ref={scrollCanvasRef}
        className="flex-1 min-h-[110px] overflow-auto rounded-lg border border-white/[0.07] bg-black/20 relative"
      >
        <div
          className="relative min-w-full flex flex-col"
          style={{ width: `${stickyChannelW + matrixWidthPx + 66}px` }}
        >
          {/* Sticky Bar / Beat Header Ruler */}
          <div
            data-testid="seq-bar-ruler"
            className="sticky top-0 z-40 flex items-center bg-[#0d1311]/95 backdrop-blur-md border-b border-white/[0.08] h-6 shrink-0"
          >
            <div
              className="sticky left-0 z-40 flex items-center justify-between px-2.5 h-full bg-[#0d1311]/98 border-r border-white/[0.08] font-mono text-[8.5px] text-[#9eb2a7] shrink-0"
              style={{ width: `${stickyChannelW}px` }}
            >
              <span className="font-bold uppercase tracking-wider text-[var(--daw-accent)]">
                Channel Rack ({lanes.length})
              </span>
              <span className="text-[#788c82] tabular-nums">
                {totalBars}b · {maxLaneSteps}s
              </span>
            </div>

            <div className="relative h-full shrink-0" style={{ width: `${matrixWidthPx}px` }}>
              {Array.from({ length: maxLaneSteps }, (_, idx) => {
                const isBarStart = idx % 16 === 0;
                const isBeatStart = idx % 4 === 0;
                if (!isBeatStart) return null;
                const barNum = Math.floor(idx / 16) + 1;
                const beatInBar = Math.floor((idx % 16) / 4) + 1;
                return (
                  <div
                    key={idx}
                    className={`absolute top-0 bottom-0 flex items-center pl-1 font-mono text-[8px] pointer-events-none ${
                      isBarStart
                        ? 'text-[var(--daw-accent)] font-bold'
                        : 'text-[#6c7f75]'
                    }`}
                    style={{ left: `${idx * cellPitchPx}px` }}
                  >
                    {isBarStart ? `Bar ${barNum}` : `${barNum}.${beatInBar}`}
                  </div>
                );
              })}

              {isPlaying && stepPlayhead >= 0 && (
                <div
                  className="absolute top-0 bottom-0 w-[2px] bg-[#57d99f] shadow-[0_0_8px_#57d99f] pointer-events-none z-50"
                  style={{
                    left: `${(stepPlayhead % Math.max(1, maxLaneSteps)) * cellPitchPx + stepCellW / 2}px`,
                  }}
                />
              )}
            </div>

            <button
              type="button"
              onClick={() => handleSetAllPatternSteps(Math.min(MAX_SEQ_STEPS, maxLaneSteps + 16))}
              disabled={maxLaneSteps >= MAX_SEQ_STEPS}
              className="ml-1.5 px-1.5 py-0.5 rounded bg-[var(--daw-accent-soft)] hover:bg-[var(--daw-accent)] text-[var(--daw-accent)] hover:text-[var(--daw-accent-ink)] font-mono font-bold text-[8px] cursor-pointer disabled:opacity-40 shrink-0"
              title="Append 16 steps (+1 Bar)"
            >
              +16
            </button>
          </div>

          {/* Step Matrix Stack + Front Bar/Beat Gridlines Overlay */}
          <div className="relative flex flex-col divide-y divide-white/[0.04]">
            {/* FRONT GRIDLINES OVERLAY: Drawn strictly ABOVE step glows, active cells & inline notes */}
            <div
              data-testid="seq-front-grid"
              className="absolute top-0 bottom-0 pointer-events-none z-20"
              style={{
                left: `${stickyChannelW + 8}px`,
                width: `${matrixWidthPx}px`,
              }}
            >
              {Array.from({ length: maxLaneSteps + 1 }, (_, idx) => {
                if (idx % 4 !== 0) return null;
                const isBarLine = idx % 16 === 0;
                const x = idx * cellPitchPx - 1;
                return (
                  <div
                    key={idx}
                    className="absolute top-0 bottom-0"
                    style={{
                      left: `${x}px`,
                      width: '1px',
                      backgroundColor: isBarLine
                        ? 'rgba(155, 226, 143, 0.36)'
                        : 'rgba(255, 255, 255, 0.14)',
                    }}
                  />
                );
              })}

              {isPlaying && stepPlayhead >= 0 && (
                <div
                  className="absolute top-0 bottom-0 w-[2px] bg-[#57d99f]/85 shadow-[0_0_10px_rgba(87,217,159,0.75)]"
                  style={{
                    left: `${(stepPlayhead % Math.max(1, maxLaneSteps)) * cellPitchPx + stepCellW / 2}px`,
                  }}
                />
              )}
            </div>

            {lanes.map((lane) => {
              const isLaneSelected = selectedLane?.id === lane.id;
              const isLaneToolsOpen = expandedLaneToolsId === lane.id;
              const activePlayIdx = isPlaying ? stepPlayhead % Math.max(1, lane.stepCount) : -1;
              const hasMelodicPitchVariation =
                lane.sourceMode === 'synth' ||
                lane.sourceMode === 'soundfont' ||
                lane.steps.slice(0, lane.stepCount).some((s) => s.active && s.pitchSt !== 0);
              const showLanePianoStrip = showInlinePianoAll && (hasMelodicPitchVariation || isLaneSelected);
              const isDragTarget = dragOverLaneId === lane.id;

              return (
                <div
                  key={lane.id}
                  data-testid={`seq-lane-${lane.id}`}
                  onClick={() => setSelectedLaneId(lane.id)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dragOverLaneId !== lane.id) setDragOverLaneId(lane.id);
                  }}
                  onDragLeave={() => {
                    if (dragOverLaneId === lane.id) setDragOverLaneId(null);
                  }}
                  onDrop={(e) => void handleDropOnLane(e, lane.id)}
                  className={`flex flex-col transition-colors ${
                    isDragTarget
                      ? 'bg-[#57d99f]/14 ring-1 ring-inset ring-[#57d99f]'
                      : isLaneSelected
                      ? 'bg-[var(--daw-control-bg)]/85'
                      : 'bg-transparent hover:bg-white/[0.02]'
                  }`}
                >
                  <div className="flex items-stretch">
                    {/* Sticky Left Channel Strip */}
                    <div
                      className="sticky left-0 z-30 flex items-center gap-1 px-2 py-1.5 bg-[#0e1412]/95 backdrop-blur-md border-r border-white/[0.07] shrink-0"
                      style={{ width: `${stickyChannelW}px` }}
                      onClick={(e) => e.stopPropagation()}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setSelectedLaneId(lane.id);
                        setLaneContextMenu({ x: e.clientX, y: e.clientY, laneId: lane.id });
                      }}
                    >
                      <input
                        ref={(el) => {
                          audioInputRefs.current[lane.id] = el;
                        }}
                        type="file"
                        accept="audio/*,.wav,.mp3,.ogg,.flac,.m4a,.aiff"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) void handleLoadAudioFileToLane(lane.id, file);
                          e.currentTarget.value = '';
                        }}
                      />

                      <div
                        className="w-1 h-7 rounded-full shrink-0"
                        style={{ backgroundColor: lane.color }}
                      />

                      <button
                        type="button"
                        onClick={() => void handleAuditionLane(lane)}
                        className="w-5 h-5 rounded border border-white/[0.08] bg-white/[0.04] hover:bg-[var(--daw-accent-soft)] hover:text-[var(--daw-accent)] text-[#8ea197] flex items-center justify-center shrink-0 cursor-pointer"
                        title={`Audition ${lane.name} (${formatMidiNoteLabel(lane.midiNote + lane.pitchOffset)})`}
                      >
                        <Play className="w-2.5 h-2.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => updateLane(lane.id, (l) => ({ ...l, mute: !l.mute }))}
                        className={`w-5 h-5 rounded border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                          lane.mute
                            ? 'bg-rose-500/80 border-rose-400 text-white'
                            : 'bg-[var(--daw-well-bg)] border-[var(--daw-control-border)] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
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
                        className={`w-5 h-5 rounded border text-[8.5px] font-mono font-bold transition-colors cursor-pointer shrink-0 ${
                          lane.solo
                            ? 'bg-[#38bdf8] text-[#04141d] border-[#7dd3fc]'
                            : 'bg-[var(--daw-well-bg)] border-[var(--daw-control-border)] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
                        }`}
                        title="Solo channel (Ctrl+Click for exclusive solo)"
                      >
                        S
                      </button>

                      <div className="flex items-center gap-0.5 px-1 py-0.5 rounded bg-[var(--daw-well-bg)] border border-[var(--daw-control-border)] shrink-0">
                        <RotaryKnob
                          label="V"
                          compact
                          hideUnderText
                          value={lane.volume}
                          min={0}
                          max={1.2}
                          step={0.02}
                          defaultValue={0.9}
                          size={15}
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
                          size={15}
                          color="#38bdf8"
                          onChange={(v) => updateLane(lane.id, (l) => ({ ...l, pan: v }))}
                        />
                      </div>

                      <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                        <input
                          type="text"
                          aria-label={`${lane.name} channel name`}
                          value={lane.name}
                          onFocus={() => setSelectedLaneId(lane.id)}
                          onChange={(e) => updateLane(lane.id, (l) => ({ ...l, name: e.target.value }))}
                          className="w-full bg-[var(--daw-well-bg)] border border-[var(--daw-control-border)] focus:border-[var(--daw-accent)] rounded px-1.5 py-0.5 text-[var(--daw-text)] font-semibold text-[9.5px] focus:outline-none truncate"
                        />
                        {lane.sourceMode === 'audio_file' && lane.customAudioPeaks && (
                          <button
                            type="button"
                            onClick={() => void handleAuditionLane(lane)}
                            className="h-2.5 w-full rounded-[2px] bg-[#0a1411] border border-[#57d99f]/30 flex items-center gap-[1px] px-0.5 overflow-hidden cursor-pointer"
                            title={`${lane.customAudioName || 'Audio File'} (${lane.customAudioDurationSec ?? 0}s) — Click to preview or drop new audio`}
                          >
                            {lane.customAudioPeaks.slice(0, 24).map((pk, pi) => (
                              <span
                                key={pi}
                                className="flex-1 rounded-full bg-[#57d99f]/80"
                                style={{ height: `${Math.max(18, Math.round(pk * 100))}%` }}
                              />
                            ))}
                          </button>
                        )}
                      </div>

                      <button
                        type="button"
                        data-testid={`seq-load-audio-${lane.id}`}
                        onClick={() => audioInputRefs.current[lane.id]?.click()}
                        className={`p-1 rounded border text-[var(--daw-text-muted)] hover:text-white cursor-pointer shrink-0 ${
                          lane.sourceMode === 'audio_file'
                            ? 'bg-[#57d99f]/15 border-[#57d99f]/40 text-[#57d99f]'
                            : 'bg-[var(--daw-well-bg)] border-[var(--daw-control-border)]'
                        }`}
                        title="Load audio file onto this channel (or drag & drop any sample / WAV / MP3)"
                      >
                        <FolderOpen className="w-2.5 h-2.5" />
                      </button>

                      <button
                        type="button"
                        data-testid={`seq-lane-tools-toggle-${lane.id}`}
                        onClick={() =>
                          setExpandedLaneToolsId((prev) => (prev === lane.id ? null : lane.id))
                        }
                        className={`p-1 rounded border font-mono text-[8.5px] transition-colors cursor-pointer shrink-0 ${
                          isLaneToolsOpen
                            ? 'bg-[var(--daw-accent-soft)] border-[var(--daw-accent-ring)] text-[var(--daw-accent)] font-semibold'
                            : 'bg-[var(--daw-well-bg)] border-[var(--daw-control-border)] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
                        }`}
                        title={`Channel settings (${lane.stepCount}s · ${lane.clockDivider})`}
                      >
                        <SlidersHorizontal className="w-2.5 h-2.5" />
                      </button>
                    </div>

                    {/* Right Horizontally Scrollable Step Pads + Inline Piano Roll Note Strip */}
                    <div
                      className="flex flex-col py-1.5 px-2 shrink-0"
                      style={{ width: `${matrixWidthPx + 16}px` }}
                    >
                      {/* Step Pad Row */}
                      <div
                        onContextMenu={(e) => e.preventDefault()}
                        className="flex items-center shrink-0"
                        style={{ gap: `${stepGapPx}px` }}
                      >
                        {Array.from({ length: maxLaneSteps }, (_, sIdx) => {
                          const withinLane = sIdx < lane.stepCount;
                          if (!withinLane) {
                            return (
                              <button
                                key={sIdx}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleResizeSteps(lane.id, sIdx + 1);
                                }}
                                style={{ width: `${stepCellW}px`, height: `${isFloating ? 28 : 25}px` }}
                                className="rounded-[4px] border border-dashed border-white/[0.06] bg-white/[0.015] hover:border-[var(--daw-accent-ring)] hover:bg-white/[0.05] cursor-pointer shrink-0 opacity-45"
                                title={`Expand "${lane.name}" to ${sIdx + 1} steps`}
                              />
                            );
                          }

                          const step = lane.steps[sIdx] || createDefaultSeqStep(false, 100);
                          const isStepSel = isLaneSelected && safeSelectedStepIdx === sIdx;
                          const isPlayingHere = activePlayIdx === sIdx;
                          const beatGroupOdd = Math.floor(sIdx / 4) % 2 === 1;
                          const velPct = Math.round((step.velocity / 127) * 100);

                          return (
                            <button
                              key={sIdx}
                              type="button"
                              data-testid={`seq-step-${lane.id}-${sIdx}`}
                              onContextMenu={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                if (e.shiftKey) return;
                                setSelectedLaneId(lane.id);
                                setSelectedStepIdx(sIdx);
                                setLaneContextMenu({
                                  x: e.clientX,
                                  y: e.clientY,
                                  laneId: lane.id,
                                  stepIdx: sIdx,
                                });
                              }}
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                setSelectedLaneId(lane.id);
                                setSelectedStepIdx(sIdx);
                                if (e.button === 2 && !e.shiftKey) return;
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
                              style={{
                                width: `${stepCellW}px`,
                                height: `${isFloating ? 28 : 25}px`,
                                backgroundColor: step.active
                                  ? `color-mix(in srgb, ${lane.color} ${38 + Math.round((velPct / 100) * 34)}%, #111815)`
                                  : undefined,
                                boxShadow: isPlayingHere
                                  ? 'inset 0 0 0 1.5px #57d99f, 0 0 8px rgba(87, 217, 159, 0.45)'
                                  : step.active
                                  ? 'inset 0 1px 0 rgba(255,255,255,0.25), inset 0 -1.5px 0 rgba(0,0,0,0.35)'
                                  : 'inset 0 1px 0 rgba(255,255,255,0.03)',
                              }}
                              className={`rounded-[4px] border relative flex flex-col items-center justify-between pt-1 pb-0.5 transition-all cursor-pointer overflow-hidden shrink-0 ${
                                step.active
                                  ? 'border-white/30'
                                  : beatGroupOdd
                                  ? 'bg-white/[0.06] border-white/[0.1] hover:border-white/[0.26]'
                                  : 'bg-black/25 border-white/[0.07] hover:border-white/[0.24]'
                              } ${isStepSel ? 'ring-1 ring-white/85' : ''}`}
                              title={`Step ${sIdx + 1} · ${formatMidiNoteLabel(lane.midiNote + lane.pitchOffset + step.pitchSt)} · Vel ${step.velocity} · Right-click options`}
                            >
                              <span
                                className="w-3 h-[3px] rounded-full"
                                style={{
                                  backgroundColor: isPlayingHere
                                    ? '#ffffff'
                                    : step.active
                                    ? '#ffffff'
                                    : beatGroupOdd
                                    ? 'rgba(255,255,255,0.16)'
                                    : 'rgba(255,255,255,0.08)',
                                }}
                              />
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

                      {/* FL Studio Inline Piano Roll Mini Note Preview Row */}
                      {showLanePianoStrip && (
                        <div
                          data-testid={`seq-piano-preview-${lane.id}`}
                          className="mt-1 h-[22px] rounded-[4px] bg-[#070b09]/70 border border-white/[0.06] relative flex items-center shrink-0 overflow-hidden"
                          style={{ width: `${matrixWidthPx}px` }}
                          title="Inline Note Preview (Drag note bar up/down to pitch step · Double-click to open Piano Roll)"
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            onOpenPianoRollTab?.();
                          }}
                        >
                          {Array.from({ length: lane.stepCount }, (_, sIdx) => {
                            const step = lane.steps[sIdx];
                            if (!step || !step.active) return null;
                            const pitchNorm = Math.max(0.08, Math.min(0.92, (step.pitchSt + 24) / 48));
                            const noteMidi = lane.midiNote + lane.pitchOffset + step.pitchSt;
                            return (
                              <div
                                key={sIdx}
                                onMouseDown={(e) => {
                                  e.stopPropagation();
                                  setSelectedLaneId(lane.id);
                                  setSelectedStepIdx(sIdx);
                                  pianoDragRef.current = {
                                    laneId: lane.id,
                                    stepIdx: sIdx,
                                    startY: e.clientY,
                                    startPitchSt: step.pitchSt,
                                  };
                                }}
                                style={{
                                  left: `${sIdx * cellPitchPx + 1}px`,
                                  width: `${Math.max(10, stepCellW - 2)}px`,
                                  bottom: `${Math.round(pitchNorm * 13 + 2)}px`,
                                  backgroundColor: lane.color,
                                }}
                                className="absolute h-[6px] rounded-[2px] cursor-ns-resize shadow-sm flex items-center justify-center border border-white/30"
                                title={`Step ${sIdx + 1}: ${formatMidiNoteLabel(noteMidi)} (${step.pitchSt >= 0 ? '+' : ''}${step.pitchSt}st)`}
                              >
                                <span className="text-[5.5px] font-mono font-bold text-black/90 leading-none pointer-events-none">
                                  {formatMidiNoteLabel(noteMidi)}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Expandable Secondary Lane Tools Bar */}
                  {isLaneToolsOpen && (
                    <div
                      data-testid={`seq-lane-tools-drawer-${lane.id}`}
                      onClick={(e) => e.stopPropagation()}
                      className="sticky left-0 flex flex-wrap items-center gap-2 px-2.5 py-1.5 border-t border-[var(--daw-border)] bg-black/30 text-[9px] font-mono z-30"
                    >
                      <label className="flex items-center gap-1 text-[var(--daw-text-muted)]">
                        <span>Source</span>
                        <select
                          aria-label={`${lane.name} source`}
                          value={lane.sourceMode}
                          onChange={(e) =>
                            updateLane(lane.id, (l) => ({
                              ...l,
                              sourceMode: e.target.value as SeqSourceMode,
                            }))
                          }
                          className="bg-[var(--daw-well-bg)] border border-[var(--daw-control-border)] rounded px-1.5 py-0.5 text-[var(--daw-text)] cursor-pointer"
                        >
                          <option value="drum_pad">Drum Pad</option>
                          <option value="slice">Slice</option>
                          <option value="synth">Synth</option>
                          <option value="soundfont">Instrument</option>
                          <option value="audio_file">Audio File</option>
                        </select>
                      </label>

                      <div className="flex items-center gap-0.5 bg-[var(--daw-well-bg)] p-0.5 rounded border border-[var(--daw-control-border)]">
                        <span className="px-1 text-[var(--daw-text-subtle)]">Fill</span>
                        {[2, 4, 8].map((everyN) => (
                          <button
                            key={everyN}
                            type="button"
                            data-testid={`seq-fill-${lane.id}-${everyN}`}
                            onClick={() => updateLane(lane.id, (l) => fillLaneEveryNSteps(l, everyN))}
                            className="px-1.5 py-0.5 rounded-[3px] text-[var(--daw-text-muted)] hover:bg-[var(--daw-accent)] hover:text-[var(--daw-accent-ink)] transition-colors cursor-pointer"
                            title={`Fill every ${everyN} steps`}
                          >
                            /{everyN}
                          </button>
                        ))}
                        <button
                          type="button"
                          data-testid={`seq-clear-${lane.id}`}
                          onClick={() => updateLane(lane.id, (l) => clearLaneSteps(l))}
                          className="px-1.5 py-0.5 rounded-[3px] text-[var(--daw-text-muted)] hover:bg-rose-500/25 hover:text-rose-200 transition-colors cursor-pointer flex items-center gap-1"
                          title="Clear lane steps"
                        >
                          <Eraser className="w-2.5 h-2.5" />
                          <span>Clear</span>
                        </button>
                      </div>

                      <div className="flex items-center bg-[var(--daw-well-bg)] rounded border border-[var(--daw-control-border)] px-1.5 py-0.5 gap-1">
                        <span className="text-[var(--daw-text-subtle)]">Steps</span>
                        <button
                          type="button"
                          onClick={() => handleResizeSteps(lane.id, lane.stepCount - 1)}
                          className="text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] cursor-pointer"
                          aria-label={`Decrease steps for ${lane.name}`}
                        >
                          <Minus className="w-2.5 h-2.5" />
                        </button>
                        <span className="text-[var(--daw-text)] font-bold min-w-[20px] text-center tabular-nums">
                          {lane.stepCount}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleResizeSteps(lane.id, lane.stepCount + 1)}
                          className="text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] cursor-pointer"
                          aria-label={`Increase steps for ${lane.name}`}
                        >
                          <Plus className="w-2.5 h-2.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDoubleCloneLaneSteps(lane.id)}
                          disabled={lane.stepCount >= MAX_SEQ_STEPS}
                          className="ml-0.5 px-1 rounded bg-[var(--daw-accent-soft)] text-[var(--daw-accent)] hover:brightness-110 disabled:opacity-40 cursor-pointer font-bold"
                          title="Double lane length & clone pattern"
                        >
                          ×2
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
                        className="bg-[var(--daw-well-bg)] border border-[var(--daw-control-border)] rounded px-1.5 py-0.5 text-[var(--daw-accent)] cursor-pointer"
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
                        className="bg-[var(--daw-well-bg)] border border-[var(--daw-control-border)] rounded px-1.5 py-0.5 text-[var(--daw-text)] cursor-pointer"
                      >
                        {DIRECTIONS.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.label}
                          </option>
                        ))}
                      </select>

                      <div className="flex items-center gap-1 bg-[var(--daw-well-bg)] px-1.5 py-0.5 rounded border border-[var(--daw-control-border)]">
                        <Sparkles className="w-2.5 h-2.5 text-[#9be28f]" />
                        <span className="text-[var(--daw-text-subtle)]">Euclid</span>
                        <button
                          type="button"
                          onClick={() =>
                            handleApplyEuclidean(lane.id, lane.euclideanPulses - 1, lane.euclideanRotation)
                          }
                          className="text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] cursor-pointer px-0.5"
                        >
                          -
                        </button>
                        <span className="text-[var(--daw-text)] font-bold tabular-nums w-4 text-center">
                          {lane.euclideanPulses}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            handleApplyEuclidean(lane.id, lane.euclideanPulses + 1, lane.euclideanRotation)
                          }
                          className="text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] cursor-pointer px-0.5"
                        >
                          +
                        </button>
                        <span className="opacity-30">/</span>
                        <button
                          type="button"
                          onClick={() =>
                            handleApplyEuclidean(lane.id, lane.euclideanPulses, lane.euclideanRotation + 1)
                          }
                          className="text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] cursor-pointer"
                          title="Rotate Euclidean pattern"
                        >
                          R{lane.euclideanRotation}
                        </button>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => updateLane(lane.id, (l) => nudgeLaneSteps(l, -1))}
                          className="p-1 rounded bg-[var(--daw-well-bg)] border border-[var(--daw-control-border)] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] cursor-pointer"
                          title="Shift steps left"
                        >
                          <ChevronLeft className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => updateLane(lane.id, (l) => nudgeLaneSteps(l, 1))}
                          className="p-1 rounded bg-[var(--daw-well-bg)] border border-[var(--daw-control-border)] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] cursor-pointer"
                          title="Shift steps right"
                        >
                          <ChevronRight className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRandomizeLane(lane.id)}
                          className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--daw-well-bg)] border border-[var(--daw-control-border)] text-[#9be28f] hover:bg-[#9be28f]/15 cursor-pointer"
                          title="Randomize lane steps"
                        >
                          <Dice5 className="w-3 h-3" />
                          <span>Rand</span>
                        </button>
                        {lanes.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleDeleteLane(lane.id)}
                            className="p-1 rounded bg-[var(--daw-well-bg)] border border-[var(--daw-control-border)] text-[var(--daw-text-muted)] hover:text-rose-300 cursor-pointer"
                            title="Remove channel lane"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Synced Scrollable Sub-Lane Graph Editor inside Scroll Canvas */}
          {showGraphEditor && selectedLane && selectedStep && (
            <div className="border-t border-white/[0.08] bg-[#0b100e]/95 flex items-stretch shrink-0">
              <div
                className="sticky left-0 z-30 flex flex-col justify-center gap-1 px-2 py-1.5 bg-[#0d1311]/98 border-r border-white/[0.08] shrink-0"
                style={{ width: `${stickyChannelW}px` }}
              >
                <div className="flex items-center justify-between text-[8.5px] font-mono">
                  <span className="font-bold text-[var(--daw-accent)] truncate">
                    {activeSubMeta.label} · {selectedLane.name}
                  </span>
                  <select
                    aria-label="Step condition"
                    value={selectedStep.condition}
                    onChange={(e) =>
                      updateStep(selectedLane.id, safeSelectedStepIdx, {
                        condition: e.target.value as SeqCondition,
                      })
                    }
                    className="bg-[var(--daw-well-bg)] border border-[var(--daw-control-border)] rounded px-1 py-0.2 text-[var(--daw-text)] font-mono text-[8px] cursor-pointer"
                  >
                    {CONDITIONS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-wrap gap-0.5">
                  {SUB_LANES.map((sl) => (
                    <button
                      key={sl.id}
                      type="button"
                      onClick={() => commitSeq({ ...seq, activeSubLane: sl.id })}
                      className={`px-1.5 py-0.5 rounded font-mono font-semibold text-[7.5px] cursor-pointer transition-colors ${
                        seq.activeSubLane === sl.id
                          ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] font-bold'
                          : 'bg-[var(--daw-well-bg)] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
                      }`}
                    >
                      {sl.label}
                    </button>
                  ))}
                </div>
              </div>

              <div
                data-testid="seq-graph-editor"
                className="flex items-end px-2 py-1.5 shrink-0"
                style={{ gap: `${stepGapPx}px`, width: `${matrixWidthPx + 16}px` }}
              >
                {selectedLane.steps.slice(0, selectedLane.stepCount).map((st, sIdx) => {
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
                      style={{ width: `${stepCellW}px` }}
                      className={`relative ${isFloating ? 'h-10' : 'h-8'} rounded-[3px] bg-white/[0.03] border cursor-ns-resize overflow-hidden flex items-end justify-center shrink-0 ${
                        isSel ? 'border-white/55' : 'border-white/[0.07] hover:border-white/[0.22]'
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
                      <span className="absolute bottom-0 text-[6px] font-mono font-bold text-white/85 pointer-events-none tabular-nums">
                        {info.display}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Selected Step Expression Summary & Precision Knobs Footer */}
      {selectedLane && selectedStep && (
        <div className="bg-[var(--daw-control-bg)] border border-[var(--daw-control-border)] rounded-lg px-2.5 py-1.5 shrink-0 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[9.5px] font-mono">
            <span className="font-bold text-[var(--daw-accent)]">
              {selectedLane.name} · Step {safeSelectedStepIdx + 1}
            </span>
            <span className="text-[var(--daw-text-muted)] tabular-nums">
              {formatMidiNoteLabel(selectedLane.midiNote + selectedLane.pitchOffset + selectedStep.pitchSt)} · Vel{' '}
              {Math.round(selectedStep.velocity)} · Prob {Math.round(selectedStep.probability)}% · Ratchet{' '}
              {Math.round(selectedStep.ratchet)}x
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {showGraphEditor && (
              <>
                <RotaryKnob
                  label="Vel"
                  value={selectedStep.velocity}
                  min={1}
                  max={127}
                  step={1}
                  defaultValue={100}
                  size={18}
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
                  size={18}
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
                  size={18}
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
                  size={18}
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
                  size={18}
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
                  size={18}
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
                  size={18}
                  color="#f472b6"
                  formatValue={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}`)}
                  onChange={(v) =>
                    updateStep(selectedLane.id, safeSelectedStepIdx, {
                      pLocks: { ...selectedStep.pLocks, cutoffHz: Math.round(v) },
                    })
                  }
                />
              </>
            )}

            <span className="hidden lg:flex items-center gap-1 text-[8.5px] font-mono text-[var(--daw-text-subtle)]">
              <ArrowLeftRight className="w-2.5 h-2.5 text-[var(--daw-accent)]" />
              Swipe paint · Right-click menu · Drop audio on any lane
            </span>
            <button
              type="button"
              onClick={() => setShowGraphEditor((v) => !v)}
              className={`px-2 py-0.5 rounded border font-mono text-[9px] font-semibold cursor-pointer transition-colors ${
                showGraphEditor
                  ? 'bg-[var(--daw-accent-soft)] border-[var(--daw-accent-ring)] text-[var(--daw-accent)]'
                  : 'bg-[var(--daw-well-bg)] border-[var(--daw-control-border)] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
              }`}
            >
              {showGraphEditor ? 'Hide Step Graph & Knobs ▴' : 'Edit Step & Graph ▾'}
            </button>
          </div>
        </div>
      )}

      {/* Oscilloscope-Style Sequencer Context Menu */}
      {laneContextMenu && (
        <DawContextMenu
          isOpen={true}
          x={laneContextMenu.x}
          y={laneContextMenu.y}
          title={
            laneContextMenu.stepIdx !== undefined
              ? `${lanes.find((l) => l.id === laneContextMenu.laneId)?.name || 'Channel'} · Step ${laneContextMenu.stepIdx + 1}`
              : lanes.find((l) => l.id === laneContextMenu.laneId)?.name || 'Channel Options'
          }
          items={laneMenuItems}
          onClose={() => setLaneContextMenu(null)}
        />
      )}
    </div>
  );
};
