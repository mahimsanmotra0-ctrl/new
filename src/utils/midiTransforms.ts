/**
 * Pure Piano Roll MIDI Transform Engine
 * - Strum (Start/End Offset, Tension Curve, Velocity Ramp, Upstroke/Downstroke/Alternate)
 * - Humanize (Timing Jitter ms, Velocity Variation %, Deterministic Seed)
 * - Arpeggiate (Up, Down, Up-Down, Down-Up, Random, Order, Chord Pulse; Rate, Gate, Octaves, Swing)
 * - Invert & Voice Leading / Chord Stacks (Invert Up/Down, Open/Drop-2, 7th/9th/11th/Sus/Neo-Soul)
 * - Smart Quantize (Strength 0-100%, Swing, Start vs End)
 * - Legato / Connect Notes
 * - Ornament / Flam & Grace Notes
 * - Retrograde (Flip Horizontal) & Pitch Mirror (Flip Vertical)
 * - Double / Half Tempo (x2 / /2) & Time Warp (Accelerando / Ritardando)
 */

import type { MidiNote } from '../types/daw';
import { lockNoteToScale } from './ultimateSequencer';

export type StrumDirection = 'up' | 'down' | 'alternate';
export type ArpPatternMode = 'up' | 'down' | 'up-down' | 'down-up' | 'random' | 'order' | 'chord-pulse';
export type ChordStackType = 'triad' | '7th' | '9th' | '11th' | 'sus4' | 'neosoul';
export type InvertMode = 'invert_up' | 'invert_down' | 'drop2';

function makeSeededRng(seed: number): () => number {
  let state = (Math.floor(seed) || 1) >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
}

function clampPitch(p: number): number {
  return Math.max(24, Math.min(108, Math.round(p)));
}

function clampVel(v: number): number {
  return Math.max(1, Math.min(127, Math.round(v)));
}

/**
 * Helper: partitions notes vs target subset cleanly so transforms only mutate selected notes (or all if none selected).
 */
export function applyTransformToSelection(
  allNotes: ReadonlyArray<MidiNote>,
  selectedIds: ReadonlySet<string> | undefined,
  transformFn: (subset: MidiNote[]) => MidiNote[]
): MidiNote[] {
  const hasSelection = Boolean(selectedIds && selectedIds.size > 0);
  if (!hasSelection) {
    return transformFn(allNotes.map((n) => ({ ...n })));
  }
  const untouched: MidiNote[] = [];
  const target: MidiNote[] = [];
  for (const n of allNotes) {
    if (selectedIds!.has(n.id)) target.push({ ...n });
    else untouched.push({ ...n });
  }
  if (target.length === 0) return allNotes.map((n) => ({ ...n }));
  return [...untouched, ...transformFn(target)].sort((a, b) => a.startBeat - b.startBeat || a.pitch - b.pitch);
}

/**
 * Strums simultaneous chord clusters cleanly with tension curve & velocity ramp.
 */
export function strumNotes(
  notes: ReadonlyArray<MidiNote>,
  options: {
    startOffsetBeats?: number;
    endOffsetBeats?: number;
    tension?: number; // -1..+1
    velocityRampPct?: number; // -60..+60
    direction?: StrumDirection;
    clusterThresholdBeats?: number;
  }
): MidiNote[] {
  const {
    startOffsetBeats = 0.08,
    endOffsetBeats = 0.02,
    tension = 0,
    velocityRampPct = 0,
    direction = 'up',
    clusterThresholdBeats = 0.06,
  } = options;

  const sorted = [...notes].map((n) => ({ ...n })).sort((a, b) => a.startBeat - b.startBeat || a.pitch - b.pitch);
  if (sorted.length <= 1) return sorted;

  // Group into chord clusters
  const clusters: MidiNote[][] = [];
  for (const note of sorted) {
    const lastCluster = clusters[clusters.length - 1];
    if (lastCluster && Math.abs(note.startBeat - lastCluster[0].startBeat) <= clusterThresholdBeats) {
      lastCluster.push(note);
    } else {
      clusters.push([note]);
    }
  }

  const out: MidiNote[] = [];
  clusters.forEach((cluster, cIdx) => {
    if (cluster.length === 1) {
      out.push(cluster[0]);
      return;
    }
    const dir =
      direction === 'alternate'
        ? cIdx % 2 === 0
          ? 'up'
          : 'down'
        : direction;
    const ordered = [...cluster].sort((a, b) => (dir === 'up' ? a.pitch - b.pitch : b.pitch - a.pitch));
    const n = ordered.length;
    const chordEnd = Math.max(...ordered.map((m) => m.startBeat + m.durationBeats));

    ordered.forEach((note, idx) => {
      const t = n > 1 ? idx / (n - 1) : 0;
      const exp = tension >= 0 ? 1 + tension * 2 : 1 / (1 + Math.abs(tension) * 2);
      const shapedT = Math.pow(t, exp);
      const startShift = startOffsetBeats * shapedT;
      const endShift = endOffsetBeats * shapedT;
      const nextStart = note.startBeat + startShift;
      const nextEnd = Math.max(nextStart + 0.04, chordEnd - endShift);
      const velScale = 1 + (velocityRampPct / 100) * (t - 0.5) * 2;
      out.push({
        ...note,
        startBeat: Number(nextStart.toFixed(4)),
        durationBeats: Number(Math.max(0.04, nextEnd - nextStart).toFixed(4)),
        velocity: clampVel(note.velocity * velScale),
      });
    });
  });

  return out;
}

/**
 * Adds natural timing jitter (ms) and velocity variance (%) using a deterministic seed.
 */
export function humanizeNotes(
  notes: ReadonlyArray<MidiNote>,
  options: {
    timingJitterMs?: number;
    velocityVarPct?: number;
    bpm?: number;
    seed?: number;
  }
): MidiNote[] {
  const { timingJitterMs = 14, velocityVarPct = 15, bpm = 128, seed = 101 } = options;
  const rng = makeSeededRng(seed);
  const beatsPerSec = Math.max(30, bpm) / 60;
  const maxJitterBeats = (Math.max(0, timingJitterMs) / 1000) * beatsPerSec;
  const maxVelFrac = Math.max(0, Math.min(100, velocityVarPct)) / 100;

  return notes.map((n) => {
    const dt = (rng() * 2 - 1) * maxJitterBeats;
    const dv = (rng() * 2 - 1) * maxVelFrac;
    return {
      ...n,
      startBeat: Math.max(0, Number((n.startBeat + dt).toFixed(4))),
      velocity: clampVel(n.velocity * (1 + dv)),
    };
  });
}

/**
 * Converts chord/notes into rhythmic arpeggios across Octaves 1-4 with Gate, Swing & Pattern Mode.
 */
export function arpeggiateNotes(
  notes: ReadonlyArray<MidiNote>,
  options: {
    mode?: ArpPatternMode;
    rateBeats?: number; // e.g. 0.25 (1/16) or 0.5 (1/8)
    gatePct?: number; // 10..150
    octaves?: number; // 1..4
    swingPct?: number; // 0..100
    seed?: number;
  }
): MidiNote[] {
  const {
    mode = 'up',
    rateBeats = 0.25,
    gatePct = 85,
    octaves = 1,
    swingPct = 0,
    seed = 77,
  } = options;

  if (notes.length === 0) return [];
  const safeRate = Math.max(0.0625, rateBeats);
  const safeOctaves = Math.max(1, Math.min(4, Math.round(octaves)));
  const rng = makeSeededRng(seed);

  const minBeat = Math.min(...notes.map((n) => n.startBeat));
  const maxBeat = Math.max(...notes.map((n) => n.startBeat + n.durationBeats));
  const totalSpan = Math.max(safeRate, maxBeat - minBeat);
  const totalSteps = Math.max(1, Math.round(totalSpan / safeRate));

  // Build pitch pool preserving order or sorted
  const uniqueByOrder: MidiNote[] = [];
  const seen = new Set<number>();
  for (const n of notes) {
    if (!seen.has(n.pitch)) {
      seen.add(n.pitch);
      uniqueByOrder.push(n);
    }
  }
  const ascending = [...uniqueByOrder].sort((a, b) => a.pitch - b.pitch);
  const descending = [...ascending].reverse();

  const expandOctaves = (base: MidiNote[]): Array<{ pitch: number; velocity: number }> => {
    const pool: Array<{ pitch: number; velocity: number }> = [];
    for (let o = 0; o < safeOctaves; o++) {
      for (const n of base) {
        pool.push({ pitch: clampPitch(n.pitch + o * 12), velocity: n.velocity });
      }
    }
    return pool;
  };

  let sequence: Array<{ pitch: number; velocity: number }> = [];
  if (mode === 'up') sequence = expandOctaves(ascending);
  else if (mode === 'down') sequence = expandOctaves(descending);
  else if (mode === 'order') sequence = expandOctaves(uniqueByOrder);
  else if (mode === 'up-down') {
    const up = expandOctaves(ascending);
    sequence = up.length > 2 ? [...up, ...up.slice(1, -1).reverse()] : up;
  } else if (mode === 'down-up') {
    const down = expandOctaves(descending);
    sequence = down.length > 2 ? [...down, ...down.slice(1, -1).reverse()] : down;
  } else {
    sequence = expandOctaves(ascending);
  }

  const out: MidiNote[] = [];
  const swingShift = ((Math.max(0, Math.min(100, swingPct)) / 100) * safeRate) / 3;
  const noteDur = Math.max(0.03, safeRate * (Math.max(10, Math.min(150, gatePct)) / 100));

  for (let s = 0; s < totalSteps; s++) {
    const beat = minBeat + s * safeRate + (s % 2 === 1 ? swingShift : 0);
    if (mode === 'chord-pulse') {
      ascending.forEach((n, idx) => {
        out.push({
          id: `arp_${Date.now().toString(36)}_${s}_${idx}`,
          pitch: n.pitch,
          startBeat: Number(beat.toFixed(4)),
          durationBeats: Number(noteDur.toFixed(4)),
          velocity: n.velocity,
        });
      });
    } else {
      const picked =
        mode === 'random'
          ? sequence[Math.floor(rng() * sequence.length)]
          : sequence[s % sequence.length];
      out.push({
        id: `arp_${Date.now().toString(36)}_${s}`,
        pitch: picked.pitch,
        startBeat: Number(beat.toFixed(4)),
        durationBeats: Number(noteDur.toFixed(4)),
        velocity: picked.velocity,
      });
    }
  }

  return out;
}

/**
 * Inverts chords (Invert Up / Invert Down / Open Drop-2 voicing).
 */
export function invertChordNotes(notes: ReadonlyArray<MidiNote>, mode: InvertMode): MidiNote[] {
  if (notes.length <= 1) return notes.map((n) => ({ ...n }));
  const sorted = [...notes].map((n) => ({ ...n })).sort((a, b) => a.pitch - b.pitch);
  if (mode === 'invert_up') {
    sorted[0].pitch = clampPitch(sorted[0].pitch + 12);
  } else if (mode === 'invert_down') {
    const last = sorted.length - 1;
    sorted[last].pitch = clampPitch(sorted[last].pitch - 12);
  } else if (mode === 'drop2' && sorted.length >= 3) {
    // Drop second highest note down an octave
    const targetIdx = sorted.length - 2;
    sorted[targetIdx].pitch = clampPitch(sorted[targetIdx].pitch - 12);
  }
  return sorted.sort((a, b) => a.startBeat - b.startBeat || a.pitch - b.pitch);
}

/**
 * Expands root notes / chords into Triad, 7th, 9th, 11th, Sus4, or Neo-Soul stacks snapped to project key.
 */
export function buildChordStackFromNotes(
  notes: ReadonlyArray<MidiNote>,
  stackType: ChordStackType,
  scaleRoot: number = 0,
  scaleMode: string = 'Natural Minor',
  lockToScale: boolean = true
): MidiNote[] {
  const intervalMap: Record<ChordStackType, number[]> = {
    triad: [0, 4, 7],
    '7th': [0, 4, 7, 10],
    '9th': [0, 4, 7, 10, 14],
    '11th': [0, 4, 7, 10, 14, 17],
    sus4: [0, 5, 7, 12],
    neosoul: [0, 3, 7, 10, 14, 17],
  };
  const intervals = intervalMap[stackType] || intervalMap.triad;
  const out: MidiNote[] = [];

  notes.forEach((rootNote, nIdx) => {
    intervals.forEach((semi, ivIdx) => {
      const targetPitch = lockNoteToScale(rootNote.pitch + semi, scaleRoot, scaleMode, lockToScale);
      out.push({
        id: ivIdx === 0 ? rootNote.id : `stack_${rootNote.id}_${nIdx}_${ivIdx}`,
        pitch: targetPitch,
        startBeat: rootNote.startBeat,
        durationBeats: rootNote.durationBeats,
        velocity: ivIdx === 0 ? rootNote.velocity : clampVel(rootNote.velocity * (0.92 - ivIdx * 0.04)),
      });
    });
  });

  return out;
}

/**
 * Smart Quantize with Strength (0-100%), Swing, and Start-only vs Start+End options.
 */
export function smartQuantizeNotes(
  notes: ReadonlyArray<MidiNote>,
  options: {
    gridBeats?: number;
    strengthPct?: number; // 0..100
    swingPct?: number; // 0..100
    quantizeEnds?: boolean;
  }
): MidiNote[] {
  const {
    gridBeats = 0.25,
    strengthPct = 100,
    swingPct = 0,
    quantizeEnds = false,
  } = options;
  const grid = Math.max(0.03125, gridBeats);
  const strength = Math.max(0, Math.min(100, strengthPct)) / 100;
  const swingBeats = ((Math.max(0, Math.min(100, swingPct)) / 100) * grid) / 3;

  return notes.map((n) => {
    const slot = Math.round(n.startBeat / grid);
    const targetStart = slot * grid + (slot % 2 === 1 ? swingBeats : 0);
    const nextStart = Math.max(0, n.startBeat + (targetStart - n.startBeat) * strength);

    let nextDur = n.durationBeats;
    if (quantizeEnds) {
      const endBeat = n.startBeat + n.durationBeats;
      const targetEnd = Math.max(targetStart + grid, Math.round(endBeat / grid) * grid);
      const nextEnd = endBeat + (targetEnd - endBeat) * strength;
      nextDur = Math.max(0.04, nextEnd - nextStart);
    }

    return {
      ...n,
      startBeat: Number(nextStart.toFixed(4)),
      durationBeats: Number(nextDur.toFixed(4)),
    };
  });
}

/**
 * Legato / Connect Notes: extends each note's duration smoothly to the start of the next note (or target end).
 */
export function legatoNotes(notes: ReadonlyArray<MidiNote>): MidiNote[] {
  if (notes.length <= 1) return notes.map((n) => ({ ...n }));
  const sorted = [...notes].map((n) => ({ ...n })).sort((a, b) => a.startBeat - b.startBeat || a.pitch - b.pitch);
  for (let i = 0; i < sorted.length - 1; i++) {
    // Find next note that starts strictly after current note's start
    const next = sorted.slice(i + 1).find((cand) => cand.startBeat > sorted[i].startBeat + 0.01);
    if (next) {
      sorted[i].durationBeats = Number(Math.max(0.04, next.startBeat - sorted[i].startBeat).toFixed(4));
    }
  }
  return sorted;
}

/**
 * Ornament / Flam & Grace Notes: adds subtle pre-hit ghost/grace notes cleanly ahead of notes.
 */
export function addOrnamentFlamNotes(
  notes: ReadonlyArray<MidiNote>,
  options?: { graceOffsetBeats?: number; semitoneOffset?: number; velocityRatio?: number }
): MidiNote[] {
  const offset = Math.max(0.02, options?.graceOffsetBeats ?? 0.0625);
  const semi = options?.semitoneOffset ?? 0;
  const velRatio = Math.max(0.2, Math.min(0.95, options?.velocityRatio ?? 0.62));
  const out: MidiNote[] = [];

  notes.forEach((n, idx) => {
    const graceStart = Math.max(0, n.startBeat - offset);
    if (graceStart < n.startBeat - 0.005) {
      out.push({
        id: `flam_${n.id}_${idx}`,
        pitch: clampPitch(n.pitch + semi),
        startBeat: Number(graceStart.toFixed(4)),
        durationBeats: Number(Math.max(0.03, offset * 0.9).toFixed(4)),
        velocity: clampVel(n.velocity * velRatio),
      });
    }
    out.push({ ...n });
  });

  return out.sort((a, b) => a.startBeat - b.startBeat || a.pitch - b.pitch);
}

/**
 * Retrograde (Flip Horizontal in Time): reverses rhythmic order preserving span bounds.
 */
export function retrogradeNotes(notes: ReadonlyArray<MidiNote>): MidiNote[] {
  if (notes.length === 0) return [];
  const minStart = Math.min(...notes.map((n) => n.startBeat));
  const maxEnd = Math.max(...notes.map((n) => n.startBeat + n.durationBeats));
  return notes
    .map((n) => {
      const noteEnd = n.startBeat + n.durationBeats;
      const flippedStart = minStart + (maxEnd - noteEnd);
      return {
        ...n,
        startBeat: Math.max(0, Number(flippedStart.toFixed(4))),
      };
    })
    .sort((a, b) => a.startBeat - b.startBeat || a.pitch - b.pitch);
}

/**
 * Pitch Mirror (Flip Vertical around melodic center pitch or explicit pivot).
 */
export function pitchMirrorNotes(notes: ReadonlyArray<MidiNote>, pivotPitch?: number): MidiNote[] {
  if (notes.length === 0) return [];
  const minP = Math.min(...notes.map((n) => n.pitch));
  const maxP = Math.max(...notes.map((n) => n.pitch));
  const pivot = pivotPitch ?? (minP + maxP) / 2;
  return notes.map((n) => ({
    ...n,
    pitch: clampPitch(Math.round(2 * pivot - n.pitch)),
  }));
}

/**
 * Double / Half Tempo (x2 / /2) or Time Warp (Accelerando / Ritardando) curve.
 */
export function timeWarpNotes(
  notes: ReadonlyArray<MidiNote>,
  mode: 'double' | 'half' | 'accelerando' | 'ritardando'
): MidiNote[] {
  if (notes.length === 0) return [];
  const minStart = Math.min(...notes.map((n) => n.startBeat));

  if (mode === 'double' || mode === 'half') {
    const scale = mode === 'double' ? 0.5 : 2.0; // double tempo compresses timeline by 0.5x; half tempo stretches by 2x
    return notes.map((n) => ({
      ...n,
      startBeat: Number((minStart + (n.startBeat - minStart) * scale).toFixed(4)),
      durationBeats: Number(Math.max(0.04, n.durationBeats * scale).toFixed(4)),
    }));
  }

  const maxEnd = Math.max(...notes.map((n) => n.startBeat + n.durationBeats));
  const span = Math.max(0.25, maxEnd - minStart);
  const power = mode === 'accelerando' ? 0.72 : 1.38;

  return notes.map((n) => {
    const t0 = Math.max(0, Math.min(1, (n.startBeat - minStart) / span));
    const t1 = Math.max(t0 + 0.01, Math.min(1, (n.startBeat + n.durationBeats - minStart) / span));
    const warpedStart = minStart + Math.pow(t0, power) * span;
    const warpedEnd = minStart + Math.pow(t1, power) * span;
    return {
      ...n,
      startBeat: Number(warpedStart.toFixed(4)),
      durationBeats: Number(Math.max(0.04, warpedEnd - warpedStart).toFixed(4)),
    };
  });
}
