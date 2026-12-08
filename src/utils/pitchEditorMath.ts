import { MidiNote, MidiNoteMpePoint, Track } from '../types/daw';
import {
  HarmonyVoicePresetId,
  NoteBlob,
  PitchChordSlot,
  PitchEditorMacros,
  PitchScaleConfig,
  PitchScaleModeId,
  PitchTracePoint,
  TimeAnchorPin,
} from '../types/pitchEditor';
import { NOTE_ROOT_NAMES } from './pianoRollFreehandSketch';
import { smootherStep5 } from './pitchMotionMath';

export interface PitchScaleDefinition {
  id: PitchScaleModeId;
  name: string;
  intervals: number[];
  /** Optional 12-element cent deviation table relative to 12-TET (for Just Intonation / Raga shruti tuning) */
  centsDeviation?: number[];
}

const JUST_INTONATION_CENTS_TABLE = [
  0.0, // Unison 1/1
  11.73, // Minor 2nd 16/15
  3.91, // Major 2nd 9/8
  15.64, // Minor 3rd 6/5
  -13.69, // Major 3rd 5/4
  -1.96, // Perfect 4th 4/3
  -9.78, // Tritone 45/32
  1.96, // Perfect 5th 3/2
  13.69, // Minor 6th 8/5
  -15.64, // Major 6th 5/3
  17.6, // Minor 7th 9/5
  -11.73, // Major 7th 15/8
];

export const PITCH_SCALE_DEFINITIONS: PitchScaleDefinition[] = [
  { id: 'chromatic', name: 'Chromatic', intervals: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
  { id: 'major', name: 'Major (Ionian)', intervals: [0, 2, 4, 5, 7, 9, 11] },
  { id: 'minor', name: 'Natural Minor', intervals: [0, 2, 3, 5, 7, 8, 10] },
  { id: 'harmonicMinor', name: 'Harmonic Minor', intervals: [0, 2, 3, 5, 7, 8, 11] },
  { id: 'melodicMinor', name: 'Melodic Minor', intervals: [0, 2, 3, 5, 7, 9, 11] },
  { id: 'dorian', name: 'Dorian', intervals: [0, 2, 3, 5, 7, 9, 10] },
  { id: 'phrygian', name: 'Phrygian', intervals: [0, 1, 3, 5, 7, 8, 10] },
  { id: 'mixolydian', name: 'Mixolydian', intervals: [0, 2, 4, 5, 7, 9, 10] },
  { id: 'pentatonicMinor', name: 'Minor Pentatonic', intervals: [0, 3, 5, 7, 10] },
  { id: 'pentatonicMajor', name: 'Major Pentatonic', intervals: [0, 2, 4, 7, 9] },
  { id: 'ragaBhairav', name: 'Indian Raga • Bhairav', intervals: [0, 1, 4, 5, 7, 8, 11] },
  { id: 'ragaYaman', name: 'Indian Raga • Yaman', intervals: [0, 2, 4, 6, 7, 9, 11] },
  {
    id: 'justIntonation',
    name: 'Just Intonation (Microtonal)',
    intervals: [0, 2, 4, 5, 7, 9, 11],
    centsDeviation: JUST_INTONATION_CENTS_TABLE,
  },
];

export const DEFAULT_PITCH_MACROS: PitchEditorMacros = {
  pitchCenter: 0,
  pitchDrift: 0,
  vibratoScale: 100,
  transitionSpeed: 35,
  deEssAmount: 0,
  breathGainDb: 0,
  formantPreserve: true,
};

export function createDefaultPitchScaleConfig(
  root = 0,
  scaleId: PitchScaleModeId = 'minor'
): PitchScaleConfig {
  return {
    root: ((Math.round(root) % 12) + 12) % 12,
    scaleId,
    scaleSnap: true,
    highlightInScale: true,
    referenceTuneHz: 440,
  };
}

export function mapProjectScaleToPitchScaleId(scaleLabel?: string): PitchScaleModeId {
  const s = (scaleLabel || '').toLowerCase();
  if (s.includes('chromatic')) return 'chromatic';
  if (s.includes('harmonic')) return 'harmonicMinor';
  if (s.includes('melodic')) return 'melodicMinor';
  if (s.includes('dorian')) return 'dorian';
  if (s.includes('phrygian')) return 'phrygian';
  if (s.includes('mixolydian')) return 'mixolydian';
  if (s.includes('pentatonic') && s.includes('major')) return 'pentatonicMajor';
  if (s.includes('pentatonic')) return 'pentatonicMinor';
  if (s.includes('bhairav')) return 'ragaBhairav';
  if (s.includes('yaman')) return 'ragaYaman';
  if (s.includes('just')) return 'justIntonation';
  if (s.includes('major')) return 'major';
  return 'minor';
}

export function getPitchScaleDefinition(scaleId: PitchScaleModeId): PitchScaleDefinition {
  return PITCH_SCALE_DEFINITIONS.find((s) => s.id === scaleId) ?? PITCH_SCALE_DEFINITIONS[1];
}

export function getJustIntonationCentsOffset(
  midiNote: number,
  scaleConfig?: PitchScaleConfig
): number {
  if (!scaleConfig) return 0;
  const rel = (((Math.round(midiNote) - scaleConfig.root) % 12) + 12) % 12;
  if (scaleConfig.customJustIntonationCents && scaleConfig.customJustIntonationCents.length === 12) {
    return scaleConfig.customJustIntonationCents[rel] ?? 0;
  }
  const def = getPitchScaleDefinition(scaleConfig.scaleId);
  if (def.centsDeviation) {
    return def.centsDeviation[rel] ?? 0;
  }
  return 0;
}

export function midiToHzWithRef(
  midi: number,
  referenceTuneHz = 440,
  scaleConfig?: PitchScaleConfig
): number {
  const ref = Math.max(400, Math.min(480, Number.isFinite(referenceTuneHz) ? referenceTuneHz : 440));
  const jiCents = scaleConfig?.scaleId === 'justIntonation' ? getJustIntonationCentsOffset(midi, scaleConfig) : 0;
  const effectiveMidi = midi + jiCents / 100;
  return ref * Math.pow(2, (effectiveMidi - 69) / 12);
}

export function hzToMidiWithRef(hz: number, referenceTuneHz = 440): number {
  if (!Number.isFinite(hz) || hz <= 8) return 60;
  const ref = Math.max(400, Math.min(480, Number.isFinite(referenceTuneHz) ? referenceTuneHz : 440));
  return 69 + 12 * Math.log2(hz / ref);
}

export function formatMidiNoteLabel(midi: number): string {
  const rounded = Math.round(midi);
  const octave = Math.floor(rounded / 12) - 1;
  const name = NOTE_ROOT_NAMES[((rounded % 12) + 12) % 12];
  return `${name}${octave}`;
}

export function isMidiNoteInPitchScale(midiNote: number, scaleConfig: PitchScaleConfig): boolean {
  const def = getPitchScaleDefinition(scaleConfig.scaleId);
  const rel = (((Math.round(midiNote) - scaleConfig.root) % 12) + 12) % 12;
  return def.intervals.includes(rel);
}

export function snapMidiToPitchScale(
  midiFloat: number,
  scaleConfig: PitchScaleConfig,
  minMidi = 12,
  maxMidi = 108
): number {
  const bounded = Math.max(minMidi, Math.min(maxMidi, midiFloat));
  if (!scaleConfig.scaleSnap || scaleConfig.scaleId === 'chromatic') {
    return Math.max(minMidi, Math.min(maxMidi, Math.round(bounded)));
  }
  const def = getPitchScaleDefinition(scaleConfig.scaleId);
  const root = ((Math.round(scaleConfig.root) % 12) + 12) % 12;
  let best = Math.round(bounded);
  let bestDist = Infinity;
  const low = Math.max(minMidi, Math.floor(bounded) - 12);
  const high = Math.min(maxMidi, Math.ceil(bounded) + 12);
  for (let m = low; m <= high; m++) {
    const rel = (((m - root) % 12) + 12) % 12;
    if (def.intervals.includes(rel)) {
      const dist = Math.abs(m - bounded);
      if (dist < bestDist - 1e-6) {
        bestDist = dist;
        best = m;
      }
    }
  }
  return Math.max(minMidi, Math.min(maxMidi, best));
}

export function stepMidiInPitchScale(
  midiNote: number,
  semitoneSteps: number,
  scaleConfig: PitchScaleConfig
): number {
  const target = Math.round(midiNote);
  if (!scaleConfig.scaleSnap || scaleConfig.scaleId === 'chromatic') {
    return Math.max(12, Math.min(108, target + semitoneSteps));
  }
  const dir = semitoneSteps >= 0 ? 1 : -1;
  let remaining = Math.abs(Math.round(semitoneSteps));
  let cur = target;
  let guard = 0;
  while (remaining > 0 && guard < 128) {
    guard++;
    cur += dir;
    if (cur < 12 || cur > 108) break;
    if (isMidiNoteInPitchScale(cur, scaleConfig)) {
      remaining--;
    }
  }
  return Math.max(12, Math.min(108, cur));
}

export function parseChordSymbol(label: string): { root: number; chordToneSemitones: number[] } {
  const clean = label.trim();
  const match = clean.match(/^([A-Ga-g])([#b]?)(.*)$/);
  if (!match) {
    return { root: 0, chordToneSemitones: [0, 4, 7] };
  }
  const letterMap: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  let root = letterMap[match[1].toUpperCase()] ?? 0;
  if (match[2] === '#') root = (root + 1) % 12;
  else if (match[2] === 'b') root = (root + 11) % 12;

  const qual = match[3].toLowerCase();
  const tones = new Set<number>([0]);
  if (qual.includes('sus2')) {
    tones.add(2);
    tones.add(7);
  } else if (qual.includes('sus4')) {
    tones.add(5);
    tones.add(7);
  } else if (qual.includes('dim')) {
    tones.add(3);
    tones.add(6);
  } else if (qual.includes('aug') || qual.includes('+')) {
    tones.add(4);
    tones.add(8);
  } else if (qual.startsWith('m') && !qual.startsWith('maj')) {
    tones.add(3);
    tones.add(7);
  } else {
    tones.add(4);
    tones.add(7);
  }
  if (qual.includes('maj7')) tones.add(11);
  else if (qual.includes('7')) tones.add(10);
  if (qual.includes('6')) tones.add(9);
  if (qual.includes('9')) tones.add(2);

  return {
    root,
    chordToneSemitones: Array.from(tones).map((interval) => (root + interval) % 12),
  };
}

export function createDefaultChordProgression(
  durationSec: number,
  root = 0,
  scaleId: PitchScaleModeId = 'minor'
): PitchChordSlot[] {
  const safeDur = Math.max(2, durationSec || 8);
  const slotDur = safeDur / 4;
  const rName = (offset: number) => NOTE_ROOT_NAMES[(((root + offset) % 12) + 12) % 12];
  const labels =
    scaleId === 'major' || scaleId === 'ragaYaman' || scaleId === 'justIntonation'
      ? [`${rName(0)}maj7`, `${rName(9)}m7`, `${rName(5)}maj7`, `${rName(7)}6`]
      : [`${rName(0)}m7`, `${rName(8)}maj7`, `${rName(5)}m7`, `${rName(7)}7`];

  return labels.map((label, idx) => {
    const parsed = parseChordSymbol(label);
    return {
      id: `chord_${idx}`,
      startTimeSec: Number((idx * slotDur).toFixed(4)),
      durationSec: Number(slotDur.toFixed(4)),
      label,
      root: parsed.root,
      chordToneSemitones: parsed.chordToneSemitones,
    };
  });
}

export function getChordAtTimeSec(
  progression: PitchChordSlot[],
  timeSec: number
): PitchChordSlot | null {
  for (const slot of progression) {
    if (timeSec >= slot.startTimeSec - 1e-4 && timeSec < slot.startTimeSec + slot.durationSec + 1e-4) {
      return slot;
    }
  }
  return progression[0] ?? null;
}

export interface EvaluatedTraceSample {
  timeSec: number;
  midiPitch: number;
  amplitude: number;
}

/**
 * Computes the real-time non-destructive effective pitch curve of a NoteBlob
 * combining global macros (Pitch Center, Pitch Drift, Vibrato Scale, Transition Speed),
 * per-blob overrides (targetMidiNote, centsOffset, vibratoScale, driftScale, ramps),
 * and Scale Snap.
 */
export function evaluateBlobEffectiveTrace(
  blob: NoteBlob,
  prevBlob: NoteBlob | null,
  nextBlob: NoteBlob | null,
  macros: PitchEditorMacros,
  scaleConfig: PitchScaleConfig
): EvaluatedTraceSample[] {
  const pts = blob.pitchTracePoints;
  const desiredCenter =
    (scaleConfig.scaleSnap
      ? snapMidiToPitchScale(blob.targetMidiNote, scaleConfig)
      : blob.targetMidiNote) +
    blob.centsOffset / 100;

  if (!pts || pts.length === 0) {
    return [
      { timeSec: blob.startTime, midiPitch: desiredCenter, amplitude: 0.7 },
      { timeSec: blob.startTime + blob.duration, midiPitch: desiredCenter, amplitude: 0.7 },
    ];
  }

  if (blob.isSibilant) {
    return pts.map((p) => ({
      timeSec: blob.startTime + p.tRelSec,
      midiPitch: blob.targetMidiNote + blob.centsOffset / 100,
      amplitude: p.amplitude,
    }));
  }

  const detectedCenterMidi = hzToMidiWithRef(blob.detectedPitchHz, scaleConfig.referenceTuneHz);
  const rawMean = pts.reduce((sum, p) => sum + p.midiPitch, 0) / pts.length;
  const userShift = desiredCenter - detectedCenterMidi;

  // Low-pass moving average (~slow drift trend) vs rapid vibrato oscillation
  const winHalf = Math.max(2, Math.floor(pts.length * 0.22));
  const slowTrend: number[] = pts.map((_, idx) => {
    let sum = 0;
    let count = 0;
    for (let k = Math.max(0, idx - winHalf); k <= Math.min(pts.length - 1, idx + winHalf); k++) {
      sum += pts[k].midiPitch;
      count++;
    }
    return count > 0 ? sum / count : rawMean;
  });

  const centerPull = Math.max(0, Math.min(1, macros.pitchCenter / 100));
  const driftPull = Math.max(0, Math.min(1, Math.max(macros.pitchDrift / 100, blob.driftScale)));
  const combinedVibratoScale = (macros.vibratoScale / 100) * blob.vibratoScale;
  const transitionSpeedNorm = Math.max(0, Math.min(1, macros.transitionSpeed / 100));

  const effInSec = (blob.transitionInMs / 1000) * (1.15 - transitionSpeedNorm * 0.85);
  const effOutSec = (blob.transitionOutMs / 1000) * (1.15 - transitionSpeedNorm * 0.85);

  const prevTarget = prevBlob && !prevBlob.isSibilant
    ? prevBlob.targetMidiNote + prevBlob.centsOffset / 100
    : desiredCenter;
  const nextTarget = nextBlob && !nextBlob.isSibilant
    ? nextBlob.targetMidiNote + nextBlob.centsOffset / 100
    : desiredCenter;

  return pts.map((p, idx) => {
    const shiftedRaw = p.midiPitch + userShift;
    const shiftedTrend = slowTrend[idx] + userShift;
    const rapidVibrato = shiftedRaw - shiftedTrend;
    const driftComponent = shiftedTrend - desiredCenter;

    // Pull average offset & drift toward desiredCenter
    const baseTrend = desiredCenter + driftComponent * (1 - centerPull) * (1 - driftPull);
    let pitch = baseTrend + rapidVibrato * combinedVibratoScale;

    // Entry glide from previous note if close enough in time
    if (prevBlob && !prevBlob.isSibilant && effInSec > 0.004 && p.tRelSec < effInSec) {
      const gap = blob.startTime - (prevBlob.startTime + prevBlob.duration);
      if (gap < 0.22) {
        const smooth = smootherStep5(p.tRelSec / effInSec);
        const startMid = (prevTarget + pitch) * 0.5;
        pitch = startMid + (pitch - startMid) * smooth;
      }
    }

    // Exit glide toward next note
    const remSec = blob.duration - p.tRelSec;
    if (nextBlob && !nextBlob.isSibilant && effOutSec > 0.004 && remSec < effOutSec) {
      const gap = nextBlob.startTime - (blob.startTime + blob.duration);
      if (gap < 0.22) {
        const smooth = smootherStep5(remSec / effOutSec);
        const endMid = (nextTarget + pitch) * 0.5;
        pitch = endMid + (pitch - endMid) * smooth;
      }
    }

    return {
      timeSec: blob.startTime + p.tRelSec,
      midiPitch: pitch,
      amplitude: p.amplitude,
    };
  });
}

export function getVisibleNoteBlobs(
  blobs: NoteBlob[],
  minTimeSec: number,
  maxTimeSec: number,
  minMidi: number,
  maxMidi: number
): NoteBlob[] {
  const out: NoteBlob[] = [];
  for (let i = 0; i < blobs.length; i++) {
    const b = blobs[i];
    const bEnd = b.startTime + b.duration;
    if (bEnd < minTimeSec || b.startTime > maxTimeSec) continue;
    const visualMidi = b.targetMidiNote + b.centsOffset / 100;
    if (visualMidi < minMidi - 2 || visualMidi > maxMidi + 2) continue;
    out.push(b);
  }
  return out;
}

export function cloneBlobsForUndo(blobs: NoteBlob[]): NoteBlob[] {
  return blobs.map((b) => ({
    ...b,
    volumeEnvelope: [...b.volumeEnvelope],
    pitchTracePoints: b.pitchTracePoints.map((pt) => ({ ...pt })),
    timeAnchors: b.timeAnchors.map((a) => ({ ...a })),
  }));
}

export function moveBlobsPitch(
  blobs: NoteBlob[],
  targetIds: Set<string>,
  deltaMidiFloat: number,
  scaleConfig: PitchScaleConfig,
  fineCentsMode: boolean,
  noteAssignmentMode: boolean
): NoteBlob[] {
  return blobs.map((b) => {
    if (!targetIds.has(b.id)) return b;
    if (b.isSibilant && !noteAssignmentMode) return b;
    const curTotal = b.targetMidiNote + b.centsOffset / 100;
    const rawNext = Math.max(12, Math.min(108, curTotal + deltaMidiFloat));

    if (fineCentsMode) {
      const snappedTarget = b.targetMidiNote;
      const newCents = Math.max(-100, Math.min(100, Math.round((rawNext - snappedTarget) * 100)));
      return { ...b, centsOffset: newCents };
    }

    const nextTargetMidi = scaleConfig.scaleSnap
      ? snapMidiToPitchScale(rawNext, scaleConfig)
      : Math.round(rawNext);
    const nextCents = scaleConfig.scaleSnap ? 0 : Math.round((rawNext - nextTargetMidi) * 100);

    if (noteAssignmentMode) {
      // Note Assignment Mode: shifts pitch grid assignment/octave without shifting audio detectedPitchHz offset
      return {
        ...b,
        targetMidiNote: nextTargetMidi,
        centsOffset: 0,
        detectedPitchHz: midiToHzWithRef(nextTargetMidi, scaleConfig.referenceTuneHz, scaleConfig),
      };
    }

    return {
      ...b,
      targetMidiNote: nextTargetMidi,
      centsOffset: nextCents,
    };
  });
}

export function stretchBlobTimingWithElasticity(
  blobs: NoteBlob[],
  blobId: string,
  edge: 'left' | 'right',
  desiredEdgeTimeSec: number,
  clipDurationSec: number,
  minDurSec = 0.045
): NoteBlob[] {
  const sorted = [...blobs].sort((a, b) => a.startTime - b.startTime);
  const idx = sorted.findIndex((b) => b.id === blobId);
  if (idx === -1) return blobs;

  const target = { ...sorted[idx] };
  const prev = idx > 0 ? { ...sorted[idx - 1] } : null;
  const next = idx < sorted.length - 1 ? { ...sorted[idx + 1] } : null;

  if (edge === 'left') {
    const prevEnd = prev ? prev.startTime + prev.duration : 0;
    const wasConnected = prev && Math.abs(prevEnd - target.startTime) < 0.05;
    const minLeft = prev ? (wasConnected ? prev.startTime + minDurSec : prevEnd) : 0;
    const maxLeft = target.startTime + target.duration - minDurSec;
    const nextStart = Math.max(minLeft, Math.min(maxLeft, desiredEdgeTimeSec));
    const oldEnd = target.startTime + target.duration;
    const oldDur = Math.max(1e-4, target.duration);
    const newDur = Math.max(minDurSec, oldEnd - nextStart);
    const ratio = newDur / oldDur;

    target.startTime = Number(nextStart.toFixed(4));
    target.duration = Number(newDur.toFixed(4));
    target.pitchTracePoints = target.pitchTracePoints.map((pt) => ({
      ...pt,
      tRelSec: Number((pt.tRelSec * ratio).toFixed(4)),
    }));
    sorted[idx] = target;

    if (prev && wasConnected) {
      const nextPrevDur = Math.max(minDurSec, nextStart - prev.startTime);
      const prevRatio = nextPrevDur / Math.max(1e-4, prev.duration);
      prev.duration = Number(nextPrevDur.toFixed(4));
      prev.pitchTracePoints = prev.pitchTracePoints.map((pt) => ({
        ...pt,
        tRelSec: Number((pt.tRelSec * prevRatio).toFixed(4)),
      }));
      sorted[idx - 1] = prev;
    }
  } else {
    const oldEnd = target.startTime + target.duration;
    const wasConnected = next && Math.abs(next.startTime - oldEnd) < 0.05;
    const minRight = target.startTime + minDurSec;
    const maxRight = next
      ? wasConnected
        ? next.startTime + next.duration - minDurSec
        : next.startTime
      : clipDurationSec;
    const nextEnd = Math.max(minRight, Math.min(Math.max(minRight, maxRight), desiredEdgeTimeSec));
    const oldDur = Math.max(1e-4, target.duration);
    const newDur = Math.max(minDurSec, nextEnd - target.startTime);
    const ratio = newDur / oldDur;

    target.duration = Number(newDur.toFixed(4));
    target.pitchTracePoints = target.pitchTracePoints.map((pt) => ({
      ...pt,
      tRelSec: Number((pt.tRelSec * ratio).toFixed(4)),
    }));
    sorted[idx] = target;

    if (next && wasConnected) {
      const nextOldEnd = next.startTime + next.duration;
      const nextNewDur = Math.max(minDurSec, nextOldEnd - nextEnd);
      const nextRatio = nextNewDur / Math.max(1e-4, next.duration);
      next.startTime = Number(nextEnd.toFixed(4));
      next.duration = Number(nextNewDur.toFixed(4));
      next.pitchTracePoints = next.pitchTracePoints.map((pt) => ({
        ...pt,
        tRelSec: Number((pt.tRelSec * nextRatio).toFixed(4)),
      }));
      sorted[idx + 1] = next;
    }
  }

  return sorted;
}

export function slipBlobInternalPhase(
  blobs: NoteBlob[],
  blobId: string,
  deltaSlipSec: number
): NoteBlob[] {
  return blobs.map((b) => {
    if (b.id !== blobId) return b;
    const nextSlip = Math.max(-b.duration * 0.5, Math.min(b.duration * 0.5, (b.internalSlipSec || 0) + deltaSlipSec));
    return {
      ...b,
      internalSlipSec: Number(nextSlip.toFixed(4)),
    };
  });
}

export function splitBlobAtTime(
  blobs: NoteBlob[],
  blobId: string,
  splitTimeSec: number
): { blobs: NoteBlob[]; rightBlobId: string | null } {
  const idx = blobs.findIndex((b) => b.id === blobId);
  if (idx === -1) return { blobs, rightBlobId: null };
  const target = blobs[idx];
  const minPart = 0.035;
  if (
    splitTimeSec <= target.startTime + minPart ||
    splitTimeSec >= target.startTime + target.duration - minPart
  ) {
    return { blobs, rightBlobId: null };
  }

  const splitRel = splitTimeSec - target.startTime;
  const splitNorm = Math.max(0.05, Math.min(0.95, splitRel / Math.max(1e-4, target.duration)));

  const leftPts: PitchTracePoint[] = [];
  const rightPts: PitchTracePoint[] = [];
  for (const pt of target.pitchTracePoints) {
    if (pt.tRelSec <= splitRel) {
      leftPts.push({ ...pt });
    } else {
      rightPts.push({
        ...pt,
        tRelSec: Number((pt.tRelSec - splitRel).toFixed(4)),
      });
    }
  }

  const envSplitIdx = Math.max(1, Math.min(target.volumeEnvelope.length - 1, Math.round(target.volumeEnvelope.length * splitNorm)));
  const leftEnv = target.volumeEnvelope.slice(0, envSplitIdx);
  const rightEnv = target.volumeEnvelope.slice(envSplitIdx);

  const leftMean =
    leftPts.length > 0
      ? leftPts.reduce((s, p) => s + p.midiPitch, 0) / leftPts.length
      : target.targetMidiNote;
  const rightMean =
    rightPts.length > 0
      ? rightPts.reduce((s, p) => s + p.midiPitch, 0) / rightPts.length
      : target.targetMidiNote;

  const leftBlob: NoteBlob = {
    ...target,
    duration: Number(splitRel.toFixed(4)),
    volumeEnvelope: leftEnv.length > 0 ? leftEnv : [...target.volumeEnvelope],
    pitchTracePoints:
      leftPts.length > 0
        ? leftPts
        : [
            { tRelSec: 0, midiPitch: leftMean, amplitude: 0.7 },
            { tRelSec: Number(splitRel.toFixed(4)), midiPitch: leftMean, amplitude: 0.7 },
          ],
    timeAnchors: target.timeAnchors
      .filter((a) => a.relNorm < splitNorm)
      .map((a) => ({ ...a, relNorm: a.relNorm / splitNorm })),
  };

  const rightId = `${target.id}_sp_${Math.round(splitTimeSec * 1000)}`;
  const rightDur = Number((target.duration - splitRel).toFixed(4));
  const rightBlob: NoteBlob = {
    ...target,
    id: rightId,
    startTime: Number(splitTimeSec.toFixed(4)),
    duration: rightDur,
    targetMidiNote: Math.round(rightMean),
    centsOffset: Math.round((rightMean - Math.round(rightMean)) * 100),
    volumeEnvelope: rightEnv.length > 0 ? rightEnv : [...target.volumeEnvelope],
    pitchTracePoints:
      rightPts.length > 0
        ? rightPts
        : [
            { tRelSec: 0, midiPitch: rightMean, amplitude: 0.7 },
            { tRelSec: rightDur, midiPitch: rightMean, amplitude: 0.7 },
          ],
    timeAnchors: target.timeAnchors
      .filter((a) => a.relNorm >= splitNorm)
      .map((a) => ({ ...a, relNorm: (a.relNorm - splitNorm) / (1 - splitNorm) })),
  };

  const next = [...blobs];
  next.splice(idx, 1, leftBlob, rightBlob);
  return { blobs: next, rightBlobId: rightId };
}

export function glueAdjacentBlobs(
  blobs: NoteBlob[],
  leftBlobId: string,
  rightBlobId: string
): NoteBlob[] {
  const left = blobs.find((b) => b.id === leftBlobId);
  const right = blobs.find((b) => b.id === rightBlobId);
  if (!left || !right || left.id === right.id) return blobs;

  const first = left.startTime <= right.startTime ? left : right;
  const second = first.id === left.id ? right : left;
  const offset = second.startTime - first.startTime;
  const mergedDur = Math.max(first.duration, offset + second.duration);

  const mergedTrace: PitchTracePoint[] = [
    ...first.pitchTracePoints.map((p) => ({ ...p })),
    ...second.pitchTracePoints.map((p) => ({
      ...p,
      tRelSec: Number((p.tRelSec + offset).toFixed(4)),
    })),
  ].sort((a, b) => a.tRelSec - b.tRelSec);

  const merged: NoteBlob = {
    ...first,
    duration: Number(mergedDur.toFixed(4)),
    volumeEnvelope: [...first.volumeEnvelope, ...second.volumeEnvelope],
    pitchTracePoints: mergedTrace,
    timeAnchors: [...first.timeAnchors, ...second.timeAnchors],
  };

  return blobs
    .filter((b) => b.id !== second.id)
    .map((b) => (b.id === first.id ? merged : b));
}

export function upsertTimeAnchorPin(
  blobs: NoteBlob[],
  blobId: string,
  relNorm: number,
  targetTimeSec: number,
  anchorId?: string
): { blobs: NoteBlob[]; anchorId: string } {
  const clampedNorm = Math.max(0.06, Math.min(0.94, relNorm));
  const resolvedId = anchorId || `pin_${Date.now().toString(36)}_${Math.round(clampedNorm * 100)}`;

  const next = blobs.map((b) => {
    if (b.id !== blobId) return b;
    const clampedTime = Math.max(
      b.startTime + 0.015,
      Math.min(b.startTime + b.duration - 0.015, targetTimeSec)
    );
    const existing = b.timeAnchors.find((a) => a.id === resolvedId);
    const nextAnchors: TimeAnchorPin[] = existing
      ? b.timeAnchors.map((a) =>
          a.id === resolvedId ? { ...a, targetTimeSec: Number(clampedTime.toFixed(4)) } : a
        )
      : [
          ...b.timeAnchors,
          {
            id: resolvedId,
            relNorm: Number(clampedNorm.toFixed(3)),
            targetTimeSec: Number(clampedTime.toFixed(4)),
            originalTimeSec: Number((b.startTime + b.duration * clampedNorm).toFixed(4)),
          },
        ];

    // Slightly warp pitchTracePoints spacing around pin for immediate visual feedback
    const warpedPts = b.pitchTracePoints.map((pt, idx, arr) => {
      const u = arr.length > 1 ? idx / (arr.length - 1) : 0;
      const pinShift = (clampedTime - (b.startTime + b.duration * clampedNorm)) * Math.exp(-Math.pow((u - clampedNorm) / 0.25, 2));
      return {
        ...pt,
        tRelSec: Math.max(0, Math.min(b.duration, Number((pt.tRelSec + pinShift * 0.45).toFixed(4)))),
      };
    });

    return {
      ...b,
      timeAnchors: nextAnchors,
      pitchTracePoints: warpedPts,
    };
  });

  return { blobs: next, anchorId: resolvedId };
}

export function removeTimeAnchorPin(
  blobs: NoteBlob[],
  blobId: string,
  anchorId: string
): NoteBlob[] {
  return blobs.map((b) =>
    b.id === blobId
      ? { ...b, timeAnchors: b.timeAnchors.filter((a) => a.id !== anchorId) }
      : b
  );
}

export function toggleBlobSibilanceClassification(
  blobs: NoteBlob[],
  targetIds: Set<string>,
  forceIsSibilant?: boolean
): NoteBlob[] {
  return blobs.map((b) => {
    if (!targetIds.has(b.id)) return b;
    const nextSib = forceIsSibilant !== undefined ? forceIsSibilant : !b.isSibilant;
    return {
      ...b,
      isSibilant: nextSib,
    };
  });
}

export function resetBlobsToNeutral(
  blobs: NoteBlob[],
  targetIds: Set<string>,
  scaleConfig: PitchScaleConfig
): NoteBlob[] {
  return blobs.map((b) => {
    if (!targetIds.has(b.id)) return b;
    const origMidiFloat = hzToMidiWithRef(b.detectedPitchHz, scaleConfig.referenceTuneHz);
    const rounded = Math.max(12, Math.min(108, Math.round(origMidiFloat)));
    const cents = b.isSibilant ? 0 : Math.round((origMidiFloat - rounded) * 100);
    return {
      ...b,
      targetMidiNote: rounded,
      centsOffset: cents,
      formantShiftSt: 0,
      vibratoScale: 1,
      driftScale: 0,
      transitionInMs: 28,
      transitionOutMs: 24,
      gainDb: 0,
      internalSlipSec: 0,
      timeAnchors: [],
    };
  });
}

export function applyFreehandPitchCurveToBlobs(
  blobs: NoteBlob[],
  strokePoints: Array<{ timeSec: number; midiPitch: number }>,
  smoothingPct: number,
  scaleConfig: PitchScaleConfig
): NoteBlob[] {
  if (strokePoints.length === 0) return blobs;
  const sortedStroke = [...strokePoints].sort((a, b) => a.timeSec - b.timeSec);
  const tMin = sortedStroke[0].timeSec;
  const tMax = sortedStroke[sortedStroke.length - 1].timeSec;
  const smoothFactor = Math.max(0, Math.min(1, smoothingPct / 100));

  // Gaussian smooth mouse jitter proportionally to smoothingPct (0% = crisp unsmoothed/hard-tune, 100% = silky curve)
  const kernelRadius = Math.round(smoothFactor * 5);
  const smoothedStroke = sortedStroke.map((pt, idx) => {
    if (kernelRadius <= 0 || sortedStroke.length < 3) return pt;
    const sigma = Math.max(0.8, kernelRadius * 0.65);
    let wSum = 0;
    let mSum = 0;
    for (
      let k = Math.max(0, idx - kernelRadius);
      k <= Math.min(sortedStroke.length - 1, idx + kernelRadius);
      k++
    ) {
      const d = k - idx;
      const w = Math.exp(-(d * d) / (2 * sigma * sigma));
      wSum += w;
      mSum += sortedStroke[k].midiPitch * w;
    }
    return {
      timeSec: pt.timeSec,
      midiPitch: wSum > 0 ? mSum / wSum : pt.midiPitch,
    };
  });

  const sampleStrokeMidi = (tSec: number): number => {
    if (smoothedStroke.length === 1) return smoothedStroke[0].midiPitch;
    if (tSec <= smoothedStroke[0].timeSec) return smoothedStroke[0].midiPitch;
    if (tSec >= smoothedStroke[smoothedStroke.length - 1].timeSec) {
      return smoothedStroke[smoothedStroke.length - 1].midiPitch;
    }
    for (let i = 0; i < smoothedStroke.length - 1; i++) {
      const a = smoothedStroke[i];
      const b = smoothedStroke[i + 1];
      if (tSec >= a.timeSec && tSec <= b.timeSec) {
        const span = Math.max(1e-5, b.timeSec - a.timeSec);
        const u = (tSec - a.timeSec) / span;
        return a.midiPitch + (b.midiPitch - a.midiPitch) * u;
      }
    }
    return smoothedStroke[0].midiPitch;
  };

  return blobs.map((blob) => {
    if (blob.isSibilant) return blob;
    const bStart = blob.startTime;
    const bEnd = blob.startTime + blob.duration;
    if (bEnd < tMin || bStart > tMax) return blob;

    let hitCount = 0;
    let sumDrawnMidi = 0;
    const updatedPts = blob.pitchTracePoints.map((pt) => {
      const absT = blob.startTime + pt.tRelSec;
      if (absT < tMin || absT > tMax) return pt;
      const rawDrawn = sampleStrokeMidi(absT);
      const snappedDrawn = scaleConfig.scaleSnap
        ? snapMidiToPitchScale(rawDrawn, scaleConfig)
        : Math.round(rawDrawn);
      // 0% smoothing = hard stepped snap, higher smoothing = silky continuous curve
      const targetMidi = rawDrawn * smoothFactor + snappedDrawn * (1 - smoothFactor);
      hitCount++;
      sumDrawnMidi += targetMidi;
      return {
        ...pt,
        midiPitch: targetMidi,
      };
    });

    if (hitCount === 0) return blob;
    const avgMidi = sumDrawnMidi / hitCount;
    const newTargetMidi = scaleConfig.scaleSnap
      ? snapMidiToPitchScale(avgMidi, scaleConfig)
      : Math.round(avgMidi);

    return {
      ...blob,
      targetMidiNote: newTargetMidi,
      centsOffset: scaleConfig.scaleSnap ? 0 : Math.round((avgMidi - newTargetMidi) * 100),
      pitchTracePoints: updatedPts,
    };
  });
}

export function applyScaleBrushToBlobs(
  blobs: NoteBlob[],
  centerTimeSec: number,
  centerMidi: number,
  radiusTimeSec: number,
  radiusMidi: number,
  scaleConfig: PitchScaleConfig,
  quantizeGridSec?: number
): NoteBlob[] {
  return blobs.map((blob) => {
    if (blob.isSibilant) return blob;
    const blobMidi = blob.targetMidiNote + blob.centsOffset / 100;
    const hitsTime =
      centerTimeSec + radiusTimeSec >= blob.startTime &&
      centerTimeSec - radiusTimeSec <= blob.startTime + blob.duration;
    const hitsPitch = Math.abs(blobMidi - centerMidi) <= radiusMidi;
    if (!hitsTime || !hitsPitch) return blob;

    const snapped = snapMidiToPitchScale(blobMidi, { ...scaleConfig, scaleSnap: true });
    let nextStart = blob.startTime;
    if (quantizeGridSec && quantizeGridSec > 0.01) {
      const snappedGrid = Math.round(blob.startTime / quantizeGridSec) * quantizeGridSec;
      nextStart = Number((blob.startTime * 0.25 + snappedGrid * 0.75).toFixed(4));
    }

    return {
      ...blob,
      startTime: nextStart,
      targetMidiNote: snapped,
      centsOffset: 0,
      driftScale: Math.max(blob.driftScale, 0.35),
      vibratoScale: Math.min(blob.vibratoScale, 0.85),
    };
  });
}

export interface HarmonyTrackSpec {
  idSuffix: string;
  label: string;
  pan: number;
  formantShiftSt: number;
  blobs: NoteBlob[];
}

export function generateHarmonyVoiceBlobs(
  sourceBlobs: NoteBlob[],
  preset: HarmonyVoicePresetId,
  scaleConfig: PitchScaleConfig
): HarmonyTrackSpec[] {
  const shiftBlob = (
    b: NoteBlob,
    diatonicSteps: number,
    chromaticFallback: number,
    opts: { centsHumanize: number; timeHumanizeSec: number; formantSt: number; suffix: string }
  ): NoteBlob => {
    if (b.isSibilant) {
      return {
        ...b,
        id: `${b.id}_${opts.suffix}`,
        gainDb: Math.min(b.gainDb, -9),
      };
    }
    const nextMidi =
      diatonicSteps !== 0
        ? stepMidiInPitchScale(b.targetMidiNote, diatonicSteps, {
            ...scaleConfig,
            scaleSnap: scaleConfig.scaleId !== 'chromatic',
          })
        : Math.max(12, Math.min(108, b.targetMidiNote + chromaticFallback));

    const deltaMidi = nextMidi - b.targetMidiNote;
    return {
      ...b,
      id: `${b.id}_${opts.suffix}`,
      startTime: Math.max(0, Number((b.startTime + opts.timeHumanizeSec).toFixed(4))),
      targetMidiNote: nextMidi,
      centsOffset: Math.max(-50, Math.min(50, b.centsOffset + opts.centsHumanize)),
      formantShiftSt: Math.max(-12, Math.min(12, Number((b.formantShiftSt + opts.formantSt).toFixed(1)))),
      gainDb: Number((b.gainDb - 2.5).toFixed(1)),
      pitchTracePoints: b.pitchTracePoints.map((p) => ({
        ...p,
        midiPitch: p.midiPitch + deltaMidi,
      })),
    };
  };

  if (preset === 'third_up') {
    return [
      {
        idSuffix: 'harm_3up',
        label: '+3rd Harmony',
        pan: 0.25,
        formantShiftSt: 1.5,
        blobs: sourceBlobs.map((b) =>
          shiftBlob(b, 2, 4, { centsHumanize: 3, timeHumanizeSec: 0.008, formantSt: 1.5, suffix: '3u' })
        ),
      },
    ];
  }
  if (preset === 'fifth_up') {
    return [
      {
        idSuffix: 'harm_5up',
        label: '+5th Harmony',
        pan: -0.25,
        formantShiftSt: 2.0,
        blobs: sourceBlobs.map((b) =>
          shiftBlob(b, 4, 7, { centsHumanize: -2, timeHumanizeSec: 0.011, formantSt: 2.0, suffix: '5u' })
        ),
      },
    ];
  }
  if (preset === 'third_down') {
    return [
      {
        idSuffix: 'harm_3dn',
        label: '-3rd Harmony',
        pan: -0.22,
        formantShiftSt: -1.5,
        blobs: sourceBlobs.map((b) =>
          shiftBlob(b, -2, -3, { centsHumanize: -4, timeHumanizeSec: 0.012, formantSt: -1.5, suffix: '3d' })
        ),
      },
    ];
  }
  if (preset === 'octave_down') {
    return [
      {
        idSuffix: 'harm_octdn',
        label: '-Octave Thickener',
        pan: 0,
        formantShiftSt: -3.5,
        blobs: sourceBlobs.map((b) =>
          shiftBlob(b, 0, -12, { centsHumanize: 0, timeHumanizeSec: 0.006, formantSt: -3.5, suffix: 'octd' })
        ),
      },
    ];
  }

  // double_lr: Dual wide L/R doubles with natural human timing, cent detune, and formant offset
  return [
    {
      idSuffix: 'dbl_L',
      label: 'Double L (-8¢)',
      pan: -0.78,
      formantShiftSt: -0.7,
      blobs: sourceBlobs.map((b, i) =>
        shiftBlob(b, 0, 0, {
          centsHumanize: -8 + ((i % 3) - 1) * 2,
          timeHumanizeSec: 0.014,
          formantSt: -0.7,
          suffix: 'dblL',
        })
      ),
    },
    {
      idSuffix: 'dbl_R',
      label: 'Double R (+9¢)',
      pan: 0.78,
      formantShiftSt: 0.8,
      blobs: sourceBlobs.map((b, i) =>
        shiftBlob(b, 0, 0, {
          centsHumanize: 9 - ((i % 3) - 1) * 2,
          timeHumanizeSec: 0.021,
          formantSt: 0.8,
          suffix: 'dblR',
        })
      ),
    },
  ];
}

export function alignBlobsToReferenceBlobs(
  targetBlobs: NoteBlob[],
  referenceBlobs: NoteBlob[],
  matchPitchContour: boolean
): NoteBlob[] {
  if (targetBlobs.length === 0 || referenceBlobs.length === 0) return targetBlobs;
  const refSorted = [...referenceBlobs].filter((b) => !b.isSibilant).sort((a, b) => a.startTime - b.startTime);
  if (refSorted.length === 0) return targetBlobs;

  return targetBlobs.map((blob) => {
    // Find nearest reference syllable/note onset
    let nearest = refSorted[0];
    let minDiff = Math.abs(blob.startTime - nearest.startTime);
    for (let i = 1; i < refSorted.length; i++) {
      const d = Math.abs(blob.startTime - refSorted[i].startTime);
      if (d < minDiff) {
        minDiff = d;
        nearest = refSorted[i];
      }
    }
    if (minDiff > 1.2) return blob;

    const alignedStart = Number((blob.startTime * 0.1 + nearest.startTime * 0.9).toFixed(4));
    const alignedDur = Number(Math.max(0.045, blob.duration * 0.18 + nearest.duration * 0.82).toFixed(4));
    const durRatio = alignedDur / Math.max(1e-4, blob.duration);

    let nextTargetMidi = blob.targetMidiNote;
    let nextCents = blob.centsOffset;
    let deltaMidi = 0;
    if (matchPitchContour && !blob.isSibilant) {
      nextTargetMidi = nearest.targetMidiNote;
      nextCents = nearest.centsOffset;
      deltaMidi = nextTargetMidi - blob.targetMidiNote;
    }

    return {
      ...blob,
      startTime: alignedStart,
      duration: alignedDur,
      targetMidiNote: nextTargetMidi,
      centsOffset: nextCents,
      pitchTracePoints: blob.pitchTracePoints.map((pt) => ({
        ...pt,
        tRelSec: Number((pt.tRelSec * durRatio).toFixed(4)),
        midiPitch: pt.midiPitch + deltaMidi,
      })),
    };
  });
}

export function extractBlobsToMidiNotes(
  blobs: NoteBlob[],
  bpm: number,
  clipStartBeat = 0,
  macros: PitchEditorMacros = DEFAULT_PITCH_MACROS,
  scaleConfig: PitchScaleConfig = createDefaultPitchScaleConfig()
): MidiNote[] {
  const secPerBeat = 60 / Math.max(40, bpm || 120);
  const melodicBlobs = blobs.filter((b) => !b.isSibilant);

  return melodicBlobs.map((blob, idx) => {
    const startBeat = Number((clipStartBeat + blob.startTime / secPerBeat).toFixed(4));
    const durationBeats = Number(Math.max(0.0625, blob.duration / secPerBeat).toFixed(4));
    const avgAmp =
      blob.volumeEnvelope.length > 0
        ? blob.volumeEnvelope.reduce((s, v) => s + v, 0) / blob.volumeEnvelope.length
        : 0.72;
    const gainScale = Math.pow(10, (blob.gainDb || 0) / 20);
    const velocity = Math.max(24, Math.min(127, Math.round(avgAmp * gainScale * 112)));

    const trace = evaluateBlobEffectiveTrace(
      blob,
      idx > 0 ? melodicBlobs[idx - 1] : null,
      idx < melodicBlobs.length - 1 ? melodicBlobs[idx + 1] : null,
      macros,
      scaleConfig
    );

    // Downsample trace to clean MPE pitch-glide breakpoints (max 12 points per note)
    const step = Math.max(1, Math.floor(trace.length / 10));
    const glidePoints: MidiNoteMpePoint[] = [];
    for (let i = 0; i < trace.length; i += step) {
      const sample = trace[i];
      const relBeat = Math.max(
        0,
        Math.min(durationBeats, (sample.timeSec - blob.startTime) / secPerBeat)
      );
      glidePoints.push({
        id: `mpe_p_${blob.id}_${i}`,
        relBeat: Number(relBeat.toFixed(4)),
        value: Number(Math.max(-24, Math.min(24, sample.midiPitch - blob.targetMidiNote)).toFixed(3)),
        curve: 'linear',
        tension: 0,
      });
    }

    return {
      id: `ext_${blob.id}_${idx}`,
      pitch: Math.max(12, Math.min(108, Math.round(blob.targetMidiNote))),
      startBeat,
      durationBeats,
      velocity,
      chance: 100,
      mpe: glidePoints.length > 0 ? { pitchGlidePoints: glidePoints } : undefined,
    };
  });
}

/**
 * Determines whether double-clicking a timeline clip should directly open
 * the Built-In Pitch / Vocal Editor tab instead of Piano Roll / Step Sequencer.
 */
export function shouldClipAutoOpenPitchEditor(
  track: Pick<Track, 'type' | 'name' | 'instrumentType' | 'keyInstrumentId' | 'pitchEditorCommitted'> | undefined,
  clipKind: 'audio' | 'midi',
  clip?: { name?: string; pitchEditorCommitted?: boolean; pitchEditorState?: unknown }
): boolean {
  if (!track) return false;
  if (clip?.pitchEditorCommitted || clip?.pitchEditorState || track.pitchEditorCommitted) {
    return true;
  }
  if (clipKind === 'audio' || track.type === 'audio') {
    return true;
  }
  const inst = (track.instrumentType || '').toLowerCase();
  const nameL = `${track.name || ''} ${clip?.name || ''}`.toLowerCase();
  const keyId = (track.keyInstrumentId || '').toLowerCase();
  if (
    inst === 'vocal' ||
    inst === 'bass' ||
    inst === 'guitar' ||
    inst === 'piano' ||
    keyId.includes('vocal') ||
    keyId.includes('guitar') ||
    keyId.includes('violin') ||
    keyId.includes('piano') ||
    /vocal|vox|lead|solo|808|bass|guitar|piano|acapella|sing/.test(nameL)
  ) {
    return true;
  }
  return false;
}
