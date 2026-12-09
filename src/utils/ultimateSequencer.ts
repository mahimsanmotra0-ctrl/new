/**
 * Ultimate Sequencer Pure Engine
 * - Multi-source hybrid lanes (drum_pad, slice, synth, soundfont)
 * - Per-lane polymetric Step Counts (1-64) + Independent Clock Dividers (incl. Triplets, Dotted, 5:4, 7:8)
 * - Playback Directions (forward, reverse, pingpong, random)
 * - Euclidean Rhythm Generator (Bjorklund algorithm) + step rotation
 * - Per-step Expression (Velocity, Probability, Ratchets 1-8x + Pitch/Vel Ramp, Micro-Timing, Gate 1-400%, Pitch Shift locked to Key/Scale)
 * - Conditional Triggers (1:2, 2:2, 1:4..4:4, Fill, !Fill, First) & Parameter Locks
 * - One-click Export to Timeline MidiNote[] across Pattern Chain (A-H)
 */

import type {
  MidiNote,
  SeqClockDivider,
  SeqCondition,
  SeqDirection,
  SeqLane,
  SeqPatternSlot,
  SeqPatternSlotId,
  SeqStep,
  UltimateSequencerState,
} from '../types/daw';

export const SEQ_PATTERN_SLOTS: SeqPatternSlotId[] = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

export const SEQ_CLOCK_STEP_BEATS: Record<SeqClockDivider, number> = {
  '1/4': 1.0,
  '1/8': 0.5,
  '1/16': 0.25,
  '1/32': 0.125,
  '1/64': 0.0625,
  '1/8T': 1 / 3,
  '1/16T': 1 / 6,
  '1/8D': 0.75,
  '1/16D': 0.375,
  '5:4': 0.2, // 5 steps per beat (quintolets)
  '7:8': 0.285714, // 7 steps across 2 beats
  '3:4': 1 / 3, // 3 against 4
};

const SCALE_INTERVALS: Record<string, number[]> = {
  Major: [0, 2, 4, 5, 7, 9, 11],
  'Natural Minor': [0, 2, 3, 5, 7, 8, 10],
  Dorian: [0, 2, 3, 5, 7, 9, 10],
  Phrygian: [0, 1, 3, 5, 7, 8, 10],
  'Minor Pentatonic': [0, 3, 5, 7, 10],
  Chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
};

export function createDefaultSeqStep(active: boolean = false, velocity: number = 100): SeqStep {
  return {
    active,
    velocity,
    probability: 100,
    ratchet: 1,
    ratchetPitchRamp: 0,
    ratchetVelRamp: 0,
    microTiming: 0,
    gatePct: 85,
    pitchSt: 0,
    condition: 'always',
    pLocks: {},
  };
}

export function createDefaultSeqLanes(): SeqLane[] {
  const makeSteps = (onIndices: number[], count: number = 16, vel: number = 108) =>
    Array.from({ length: count }, (_, idx) => createDefaultSeqStep(onIndices.includes(idx), vel));

  return [
    {
      id: 'seq_lane_kick',
      name: 'Kick 808',
      color: '#57d99f',
      sourceMode: 'drum_pad',
      padIndex: 0,
      midiNote: 36,
      mute: false,
      solo: false,
      volume: 1.0,
      pan: 0,
      pitchOffset: 0,
      filterCutoff: 18000,
      swingPct: 0,
      stepCount: 16,
      clockDivider: '1/16',
      direction: 'forward',
      euclideanPulses: 4,
      euclideanRotation: 0,
      steps: makeSteps([0, 4, 8, 12], 16, 120),
    },
    {
      id: 'seq_lane_snare',
      name: 'Snare Snap',
      color: '#9be28f',
      sourceMode: 'drum_pad',
      padIndex: 1,
      midiNote: 38,
      mute: false,
      solo: false,
      volume: 0.95,
      pan: 0,
      pitchOffset: 0,
      filterCutoff: 18000,
      swingPct: 0,
      stepCount: 16,
      clockDivider: '1/16',
      direction: 'forward',
      euclideanPulses: 2,
      euclideanRotation: 4,
      steps: makeSteps([4, 12], 16, 112),
    },
    {
      id: 'seq_lane_hat',
      name: 'Hi-Hat Roll',
      color: '#c0a9cc',
      sourceMode: 'drum_pad',
      padIndex: 3,
      midiNote: 42,
      mute: false,
      solo: false,
      volume: 0.8,
      pan: 0.12,
      pitchOffset: 0,
      filterCutoff: 16000,
      swingPct: 16,
      stepCount: 16,
      clockDivider: '1/16',
      direction: 'forward',
      euclideanPulses: 8,
      euclideanRotation: 0,
      steps: makeSteps([0, 2, 4, 6, 8, 10, 12, 14], 16, 92),
    },
    {
      id: 'seq_lane_bass',
      name: 'Poly Bass Synth',
      color: '#f59e0b',
      sourceMode: 'synth',
      midiNote: 48, // C3
      mute: false,
      solo: false,
      volume: 0.9,
      pan: 0,
      pitchOffset: 0,
      filterCutoff: 1800,
      swingPct: 0,
      stepCount: 12, // Polyrhythmic 12-step bass!
      clockDivider: '1/16',
      direction: 'forward',
      euclideanPulses: 5,
      euclideanRotation: 0,
      steps: makeSteps([0, 3, 6, 8, 10], 12, 108),
    },
  ];
}

export function createDefaultUltimateSequencer(): UltimateSequencerState {
  const patterns = {} as UltimateSequencerState['patterns'];
  for (const slot of SEQ_PATTERN_SLOTS) {
    patterns[slot] = {
      name: `Pattern ${slot}`,
      lanes:
        slot === 'A'
          ? createDefaultSeqLanes()
          : createDefaultSeqLanes().map((l) => ({
              ...l,
              steps: l.steps.map((s) => ({ ...s, active: false })),
            })),
    };
  }
  return {
    enabled: true,
    activePattern: 'A',
    patternChain: ['A'],
    globalSwingPct: 0,
    fillActive: false,
    lockToScale: true,
    scaleRoot: 0,
    scaleMode: 'Natural Minor',
    activeSubLane: 'velocity',
    patterns,
  };
}

/**
 * Bjorklund Euclidean Rhythm Generator: returns boolean[] of length `steps` with `pulses` evenly distributed.
 */
export const MAX_SEQ_STEPS = 512;

export function generateEuclideanPattern(
  steps: number,
  pulses: number,
  rotation: number = 0
): boolean[] {
  const n = Math.max(1, Math.min(MAX_SEQ_STEPS, Math.round(steps)));
  const k = Math.max(0, Math.min(n, Math.round(pulses)));
  if (k === 0) return new Array<boolean>(n).fill(false);
  if (k === n) return new Array<boolean>(n).fill(true);

  let counts: number[][] = [];
  let remainders: number[][] = [];
  for (let i = 0; i < k; i++) counts.push([1]);
  for (let i = 0; i < n - k; i++) remainders.push([0]);

  while (remainders.length > 1) {
    const newCounts: number[][] = [];
    const minLen = Math.min(counts.length, remainders.length);
    for (let i = 0; i < minLen; i++) {
      newCounts.push([...counts[i], ...remainders[i]]);
    }
    const leftoverCounts = counts.slice(minLen);
    const leftoverRem = remainders.slice(minLen);
    counts = newCounts;
    remainders = leftoverCounts.length > 0 ? leftoverCounts : leftoverRem;
    if (leftoverCounts.length > 0 && leftoverRem.length > 0) {
      remainders = [...leftoverCounts, ...leftoverRem];
    }
  }

  const base = [...counts.flat(), ...remainders.flat()].map((v) => v === 1);
  const rot = ((Math.round(rotation) % n) + n) % n;
  if (rot === 0) return base;
  return base.map((_, i) => base[(i - rot + n) % n]);
}

/**
 * Resolves which physical step index [0..stepCount-1] plays on tickIndex for Forward, Reverse, PingPong, Random.
 */
export function resolveStepIndexForDirection(
  tickIndex: number,
  stepCount: number,
  direction: SeqDirection,
  randomSeed: number = 1
): number {
  const n = Math.max(1, Math.round(stepCount));
  const safeTick = Math.max(0, Math.floor(tickIndex));
  if (n === 1) return 0;

  if (direction === 'forward') {
    return safeTick % n;
  }
  if (direction === 'reverse') {
    return (n - 1) - (safeTick % n);
  }
  if (direction === 'pingpong') {
    const period = Math.max(2, (n - 1) * 2);
    const pos = safeTick % period;
    return pos < n ? pos : period - pos;
  }
  // Deterministic hashed random walk per tick
  const hash = (((safeTick + 1) * 1103515245 + randomSeed * 12345) >>> 16) & 0x7fff;
  return hash % n;
}

/**
 * Evaluates Conditional Trigger (1:2, 2:2, 1:4..4:4, Fill, !Fill, First) for a loop cycle index (0-based).
 */
export function evaluateSeqCondition(
  condition: SeqCondition,
  cycleIndex: number,
  fillActive: boolean
): boolean {
  const cycle = Math.max(0, Math.floor(cycleIndex));
  switch (condition) {
    case 'always':
      return true;
    case 'first':
      return cycle === 0;
    case 'fill':
      return fillActive;
    case '!fill':
      return !fillActive;
    case '1:2':
      return cycle % 2 === 0;
    case '2:2':
      return cycle % 2 === 1;
    case '1:4':
      return cycle % 4 === 0;
    case '2:4':
      return cycle % 4 === 1;
    case '3:4':
      return cycle % 4 === 2;
    case '4:4':
      return cycle % 4 === 3;
    default:
      return true;
  }
}

/**
 * Snaps a raw MIDI pitch into the active project scale when lockToScale is enabled.
 */
export function lockNoteToScale(
  midiNote: number,
  root: number,
  scaleName: string,
  lockToScale: boolean
): number {
  const clamped = Math.max(24, Math.min(108, Math.round(midiNote)));
  if (!lockToScale) return clamped;
  const intervals = SCALE_INTERVALS[scaleName] || SCALE_INTERVALS['Natural Minor'];
  const normRoot = ((root % 12) + 12) % 12;
  const pitchClass = clamped % 12;
  const rel = ((pitchClass - normRoot) % 12 + 12) % 12;

  let bestInterval = intervals[0];
  let minDiff = 99;
  for (const iv of intervals) {
    const d = Math.min(Math.abs(iv - rel), 12 - Math.abs(iv - rel));
    if (d < minDiff) {
      minDiff = d;
      bestInterval = iv;
    }
  }
  const delta = bestInterval - rel;
  return Math.max(24, Math.min(108, clamped + delta));
}

export interface SequencedTriggerEvent {
  laneId: string;
  sourceMode: SeqLane['sourceMode'];
  padIndex?: number;
  sliceIndex?: number;
  midiNote: number;
  startBeat: number;
  durationBeats: number;
  velocity: number;
  pan: number;
  pLocks: SeqStep['pLocks'];
}

/**
 * Expands a single active step into 1..8 ratchet sub-events with micro-timing, swing, pitch ramp, and velocity ramp.
 */
export function expandStepToTriggerEvents(params: {
  lane: SeqLane;
  step: SeqStep;
  stepSlotIndex: number;
  stepBeat: number;
  stepDurationBeats: number;
  globalSwingPct: number;
  lockToScale: boolean;
  scaleRoot: number;
  scaleMode: string;
}): SequencedTriggerEvent[] {
  const {
    lane,
    step,
    stepSlotIndex,
    stepBeat,
    stepDurationBeats,
    globalSwingPct,
    lockToScale,
    scaleRoot,
    scaleMode,
  } = params;

  const effectiveSwingPct = Math.max(0, Math.min(100, lane.swingPct > 0 ? lane.swingPct : globalSwingPct));
  const isOffbeat = stepSlotIndex % 2 === 1;
  const swingBeats = isOffbeat ? ((effectiveSwingPct / 100) * stepDurationBeats) / 3 : 0;
  const microBeats = (Math.max(-50, Math.min(50, step.microTiming)) / 100) * stepDurationBeats;

  const ratchets = Math.max(1, Math.min(8, Math.round(step.ratchet || 1)));
  const subStepSpan = stepDurationBeats / ratchets;
  const gateMult = Math.max(0.01, Math.min(4, (step.gatePct || 85) / 100));
  const rawPitch = lane.midiNote + lane.pitchOffset + step.pitchSt;

  const events: SequencedTriggerEvent[] = [];
  for (let r = 0; r < ratchets; r++) {
    const progress = ratchets > 1 ? r / (ratchets - 1) : 0;
    const pitchDelta = Math.round(progress * (step.ratchetPitchRamp || 0));
    const finalPitch =
      lane.sourceMode === 'drum_pad' || lane.sourceMode === 'slice'
        ? Math.max(24, Math.min(108, rawPitch + pitchDelta))
        : lockNoteToScale(rawPitch + pitchDelta, scaleRoot, scaleMode, lockToScale);

    const velRampPct = (step.ratchetVelRamp || 0) / 100;
    const velScale = Math.max(0.15, Math.min(1.8, 1 + progress * velRampPct));
    const finalVel = Math.max(1, Math.min(127, Math.round(step.velocity * velScale)));

    events.push({
      laneId: lane.id,
      sourceMode: lane.sourceMode,
      padIndex: lane.padIndex,
      sliceIndex: lane.sliceIndex,
      midiNote: finalPitch,
      startBeat: Math.max(0, Number((stepBeat + swingBeats + microBeats + r * subStepSpan).toFixed(4))),
      durationBeats: Number(Math.max(0.04, subStepSpan * gateMult).toFixed(4)),
      velocity: finalVel,
      pan: step.pLocks.pan ?? lane.pan,
      pLocks: step.pLocks,
    });
  }

  return events;
}

/**
 * Compiles the active sequencer pattern (or Pattern Chain) over `totalBeats` into timeline MidiNote[].
 */
export function compileSequencerToMidiNotes(
  seq: UltimateSequencerState,
  totalBeats: number = 16,
  startBeatOffset: number = 0
): MidiNote[] {
  const chain = seq.patternChain.length > 0 ? seq.patternChain : [seq.activePattern];
  const notes: MidiNote[] = [];
  const maxLaneSpanBeats = seq.patterns[chain[0]]?.lanes.reduce((acc, l) => {
    const sb = SEQ_CLOCK_STEP_BEATS[l.clockDivider] || 0.25;
    return Math.max(acc, Math.max(1, l.stepCount) * sb);
  }, 4) ?? 4;
  const patternBeats = Math.max(4, Math.ceil(maxLaneSpanBeats / 4) * 4);
  const totalSlots = Math.max(1, Math.ceil(totalBeats / patternBeats));

  for (let slotIdx = 0; slotIdx < totalSlots; slotIdx++) {
    const patId = chain[slotIdx % chain.length];
    const pattern = seq.patterns[patId] || seq.patterns[seq.activePattern];
    if (!pattern) continue;

    const hasSolo = pattern.lanes.some((l) => l.solo);
    const windowStart = slotIdx * patternBeats;
    const windowEnd = Math.min(totalBeats, windowStart + patternBeats);

    for (const lane of pattern.lanes) {
      if (lane.mute) continue;
      if (hasSolo && !lane.solo) continue;

      const stepBeats = SEQ_CLOCK_STEP_BEATS[lane.clockDivider] || 0.25;
      const stepCount = Math.max(1, Math.min(MAX_SEQ_STEPS, lane.stepCount));
      let tick = Math.floor(windowStart / stepBeats);

      while (tick * stepBeats < windowEnd - 1e-5) {
        const beatPos = tick * stepBeats;
        if (beatPos >= windowStart - 1e-5) {
          const cycleIdx = Math.floor(tick / stepCount);
          const stepIdx = resolveStepIndexForDirection(tick, stepCount, lane.direction, tick + 7);
          const step = lane.steps[stepIdx];
          if (step && step.active && evaluateSeqCondition(step.condition, cycleIdx, seq.fillActive)) {
            const expanded = expandStepToTriggerEvents({
              lane,
              step,
              stepSlotIndex: tick,
              stepBeat: startBeatOffset + beatPos,
              stepDurationBeats: stepBeats,
              globalSwingPct: seq.globalSwingPct,
              lockToScale: seq.lockToScale,
              scaleRoot: seq.scaleRoot,
              scaleMode: seq.scaleMode,
            });
            expanded.forEach((ev, eIdx) => {
              notes.push({
                id: `seq_exp_${patId}_${lane.id}_${tick}_${eIdx}`,
                pitch: ev.midiNote,
                startBeat: ev.startBeat,
                durationBeats: ev.durationBeats,
                velocity: ev.velocity,
              });
            });
          }
        }
        tick++;
      }
    }
  }

  return notes;
}

/**
 * Nudges a lane's active steps left (-1) or right (+1) cleanly wrapping around `stepCount`.
 */
export function nudgeLaneSteps(lane: SeqLane, delta: -1 | 1): SeqLane {
  const n = Math.max(1, Math.min(lane.steps.length, lane.stepCount));
  const head = lane.steps.slice(0, n);
  const tail = lane.steps.slice(n);
  const rotated = head.map((_, i) => head[(i - delta + n) % n]);
  return { ...lane, steps: [...rotated, ...tail] };
}

/**
 * Fills every Nth step within active `stepCount` (FL-style Fill each 2 / 4 / 8 steps).
 */
export function fillLaneEveryNSteps(
  lane: SeqLane,
  everyN: number,
  offset: number = 0
): SeqLane {
  const interval = Math.max(1, Math.round(everyN));
  const safeOffset = Math.max(0, Math.round(offset));
  return {
    ...lane,
    steps: lane.steps.map((s, idx) =>
      idx < lane.stepCount
        ? { ...s, active: idx >= safeOffset && (idx - safeOffset) % interval === 0 }
        : s
    ),
  };
}

/**
 * Clears all active steps within a lane while preserving velocity/P-lock defaults cleanly.
 */
export function clearLaneSteps(lane: SeqLane): SeqLane {
  return {
    ...lane,
    steps: lane.steps.map((s) => ({ ...s, active: false })),
  };
}

/**
 * Paints or erases a step directly (supports click-drag step painting & right-click erasing).
 */
export function paintLaneStep(
  lane: SeqLane,
  stepIdx: number,
  active: boolean,
  velocity?: number
): SeqLane {
  if (stepIdx < 0 || stepIdx >= lane.steps.length) return lane;
  return {
    ...lane,
    steps: lane.steps.map((s, idx) =>
      idx === stepIdx
        ? {
            ...s,
            active,
            velocity:
              velocity !== undefined
                ? Math.max(1, Math.min(127, Math.round(velocity)))
                : s.velocity,
          }
        : s
    ),
  };
}

/**
 * Deep-clones all lanes & steps from one pattern slot (A-H) into another slot and switches to it.
 */
export function duplicatePatternToSlot(
  seq: UltimateSequencerState,
  fromSlot: SeqPatternSlotId,
  toSlot: SeqPatternSlotId
): UltimateSequencerState {
  const src = seq.patterns[fromSlot];
  if (!src) return seq;
  const clonedLanes: SeqLane[] = src.lanes.map((lane) => ({
    ...lane,
    steps: lane.steps.map((step) => ({
      ...step,
      pLocks: { ...step.pLocks },
    })),
  }));
  return {
    ...seq,
    activePattern: toSlot,
    patterns: {
      ...seq.patterns,
      [toSlot]: {
        name: `Pattern ${toSlot}`,
        lanes: clonedLanes,
      },
    },
  };
}

export function toggleLaneSoloInList(
  lanes: ReadonlyArray<SeqLane>,
  laneId: string,
  exclusive: boolean = false
): SeqLane[] {
  const target = lanes.find((l) => l.id === laneId);
  if (!target) return [...lanes];
  const nextSolo = !target.solo;
  return lanes.map((l) => {
    if (l.id === laneId) return { ...l, solo: nextSolo };
    return exclusive && nextSolo ? { ...l, solo: false } : l;
  });
}

/**
 * Expands or resizes a lane's step array smoothly up to MAX_SEQ_STEPS while preserving existing programming.
 */
export function resizeLaneSteps(lane: SeqLane, targetSteps: number): SeqLane {
  const clamped = Math.max(1, Math.min(MAX_SEQ_STEPS, Math.round(targetSteps)));
  const steps = [...lane.steps];
  while (steps.length < clamped) {
    steps.push(createDefaultSeqStep(false, 100));
  }
  return {
    ...lane,
    stepCount: clamped,
    steps,
  };
}

/**
 * Expands all lanes in a sequencer pattern to at least `targetSteps` (e.g. +16 step bars for infinite scrolling).
 */
export function expandPatternToSteps(
  pattern: SeqPatternSlot,
  targetSteps: number
): SeqPatternSlot {
  const clamped = Math.max(4, Math.min(MAX_SEQ_STEPS, Math.round(targetSteps)));
  return {
    ...pattern,
    lanes: pattern.lanes.map((lane) => resizeLaneSteps(lane, clamped)),
  };
}
