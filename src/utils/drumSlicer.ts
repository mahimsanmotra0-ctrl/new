/**
 * Pure Drum Rack Slicer / Chopper Engine
 * - Transient peak + spectral flux detection (sensitivity, minSliceMs, preAttackMs)
 * - Tempo-locked Beat Division slicing (including Triplets T & Dotted D)
 * - Equal Regions (2, 4, 8, 16, 32, 64)
 * - Manual chop, Zero-Crossing Snap, Live Tap-to-Slice pad assignment
 * - Sibling Sync (Edit All vs Single Slice), MIDI Pattern Generator, Key/BPM helpers
 */

import type {
  DrumPad,
  DrumSliceItem,
  DrumSlicerConfig,
  MidiNote,
  SlicerBeatDivision,
} from '../types/daw';

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export const BEAT_DIVISION_BEATS: Record<SlicerBeatDivision, number> = {
  '1/1': 4,
  '1/2': 2,
  '1/4': 1,
  '1/8': 0.5,
  '1/16': 0.25,
  '1/32': 0.125,
  '1/4T': 2 / 3,
  '1/8T': 1 / 3,
  '1/16T': 1 / 6,
  '1/4D': 1.5,
  '1/8D': 0.75,
  '1/16D': 0.375,
};

export function createDefaultSliceItem(padIndex: number, startNorm: number, endNorm: number): DrumSliceItem {
  return {
    id: `slice_${padIndex}_${Math.round(startNorm * 10000)}`,
    padIndex,
    startNorm: Math.max(0, Math.min(0.999, startNorm)),
    endNorm: Math.max(Math.min(0.999, startNorm) + 0.001, Math.min(1, endNorm)),
    pitchSemitones: 0,
    fineTuneCents: 0,
    timeStretchPct: 100,
    filterType: 'lowpass',
    filterCutoff: 18000,
    filterResonance: 0.8,
    attack: 0.003,
    decay: 0.35,
    sustain: 1,
    release: 0.04,
    drive: 0,
    pan: 0,
    reverse: false,
    normalizeGain: 1,
    triggerBehavior: 'trigger',
    chokeGroup: 'A',
    polyMode: 'mono',
  };
}

export function createDefaultSlicerConfig(partial?: Partial<DrumSlicerConfig>): DrumSlicerConfig {
  return {
    active: partial?.active ?? false,
    sourceBufferId: partial?.sourceBufferId,
    sourceName: partial?.sourceName || 'Chopped Sample',
    sourcePeaks: partial?.sourcePeaks || [],
    sourceDurationSec: partial?.sourceDurationSec || 2.0,
    engineMode: partial?.engineMode || 'transient',
    sensitivity: partial?.sensitivity ?? 62,
    minSliceMs: partial?.minSliceMs ?? 70,
    preAttackMs: partial?.preAttackMs ?? 4,
    beatDivision: partial?.beatDivision || '1/8',
    equalCount: partial?.equalCount || 16,
    editAllSlices: partial?.editAllSlices ?? false,
    zeroCrossingSnap: partial?.zeroCrossingSnap ?? true,
    microFadeMs: partial?.microFadeMs ?? 3,
    detectedBpm: partial?.detectedBpm ?? 120,
    detectedKey: partial?.detectedKey ?? 'C Minor',
    liveTapNextPad: partial?.liveTapNextPad ?? 0,
    slices: partial?.slices || [],
  };
}

/**
 * Finds the nearest zero-crossing in a mono PCM array around targetSampleIndex within searchRadiusSamples.
 */
export function snapSampleIndexToZeroCrossing(
  samples: Float32Array | ReadonlyArray<number>,
  targetSampleIndex: number,
  searchRadiusSamples: number = 128
): number {
  const n = samples.length;
  if (n < 2) return 0;
  const clamped = Math.max(0, Math.min(n - 1, Math.round(targetSampleIndex)));
  const lo = Math.max(1, clamped - searchRadiusSamples);
  const hi = Math.min(n - 1, clamped + searchRadiusSamples);

  let bestIdx = clamped;
  let bestScore = Number.POSITIVE_INFINITY;

  for (let i = lo; i <= hi; i++) {
    const prev = samples[i - 1];
    const curr = samples[i];
    const crossed = (prev <= 0 && curr >= 0) || (prev >= 0 && curr <= 0);
    const dist = Math.abs(i - clamped);
    const amp = Math.abs(curr);
    const score = (crossed ? 0 : 1000) + dist * 0.25 + amp * 50;
    if (score < bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/**
 * Detects normalized transient boundary markers [0..1] combining amplitude spikes + spectral-like high-frequency flux.
 */
export function detectTransientMarkers(params: {
  peaks: ReadonlyArray<number>;
  pcm?: Float32Array;
  sampleRate?: number;
  durationSec: number;
  sensitivity: number; // 0..100
  minSliceMs: number;
  preAttackMs: number; // 0..20
  zeroCrossingSnap?: boolean;
  maxSlices?: number;
}): number[] {
  const {
    peaks,
    pcm,
    sampleRate = 44100,
    durationSec,
    sensitivity,
    minSliceMs,
    preAttackMs,
    zeroCrossingSnap = true,
    maxSlices = 64,
  } = params;

  const safeDur = Math.max(0.05, durationSec);
  const minNormGap = Math.max(0.005, (minSliceMs / 1000) / safeDur);
  const preAttackNorm = Math.max(0, Math.min(0.05, (preAttackMs / 1000) / safeDur));

  // Build unified energy + high-frequency flux curve
  let curve: number[] = [];
  if (pcm && pcm.length >= 256) {
    const numBins = Math.min(512, Math.max(64, Math.floor(pcm.length / 128)));
    const binSize = Math.max(1, Math.floor(pcm.length / numBins));
    let prevEnergy = 0;
    let prevHf = 0;
    for (let b = 0; b < numBins; b++) {
      const start = b * binSize;
      const end = Math.min(pcm.length, start + binSize);
      let sumSq = 0;
      let hfDiff = 0;
      for (let i = start; i < end; i++) {
        const s = pcm[i];
        sumSq += s * s;
        if (i > start) hfDiff += Math.abs(s - pcm[i - 1]);
      }
      const rms = Math.sqrt(sumSq / Math.max(1, end - start));
      const hf = hfDiff / Math.max(1, end - start);
      const flux = Math.max(0, rms - prevEnergy * 0.6) + Math.max(0, hf - prevHf * 0.55) * 1.4;
      prevEnergy = rms;
      prevHf = hf;
      curve.push(flux);
    }
  } else if (peaks.length >= 4) {
    let prev = 0;
    curve = peaks.map((p, idx) => {
      const val = Math.abs(p);
      const flux = Math.max(0, val - prev * 0.55) + (idx > 0 ? Math.abs(val - Math.abs(peaks[idx - 1])) * 0.5 : val);
      prev = val;
      return flux;
    });
  } else {
    return [0];
  }

  const maxVal = Math.max(1e-6, ...curve);
  const normCurve = curve.map((v) => v / maxVal);
  const meanVal = normCurve.reduce((a, b) => a + b, 0) / normCurve.length;

  // Sensitivity 100 => low threshold (picks up soft ghost notes), 0 => only loudest spikes
  const sensClamped = Math.max(0, Math.min(100, sensitivity));
  const threshold = Math.max(0.06, (1 - sensClamped / 100) * 0.72 + meanVal * 0.25);

  const markers: number[] = [0];
  let lastNorm = 0;

  for (let i = 1; i < normCurve.length - 1; i++) {
    const curr = normCurve[i];
    if (curr >= threshold && curr >= normCurve[i - 1] && curr > normCurve[i + 1]) {
      let posNorm = i / normCurve.length;
      posNorm = Math.max(0, posNorm - preAttackNorm);

      if (zeroCrossingSnap && pcm && pcm.length > 8) {
        const rawSample = Math.round(posNorm * pcm.length);
        const snappedSample = snapSampleIndexToZeroCrossing(
          pcm,
          rawSample,
          Math.round(sampleRate * 0.005)
        );
        posNorm = snappedSample / pcm.length;
      }

      if (posNorm - lastNorm >= minNormGap && posNorm < 0.985) {
        markers.push(Number(posNorm.toFixed(5)));
        lastNorm = posNorm;
        if (markers.length >= maxSlices) break;
      }
    }
  }

  return markers;
}

/**
 * Generates normalized slice start markers [0..1) using Beat Division synced to BPM.
 */
export function generateBeatDivisionMarkers(params: {
  durationSec: number;
  bpm: number;
  division: SlicerBeatDivision;
  maxSlices?: number;
}): number[] {
  const { durationSec, bpm, division, maxSlices = 64 } = params;
  const safeDur = Math.max(0.05, durationSec);
  const safeBpm = Math.max(30, Math.min(300, bpm || 120));
  const beatsPerSlice = BEAT_DIVISION_BEATS[division] || 0.5;
  const sliceSec = (60 / safeBpm) * beatsPerSlice;
  const stepNorm = sliceSec / safeDur;

  if (stepNorm <= 0 || stepNorm >= 1) return [0];

  const markers: number[] = [0];
  let cursor = stepNorm;
  while (cursor < 0.995 && markers.length < maxSlices) {
    markers.push(Number(cursor.toFixed(5)));
    cursor += stepNorm;
  }
  return markers;
}

/**
 * Generates N mathematically equal region markers [0..1).
 */
export function generateEqualRegionMarkers(count: number): number[] {
  const safeCount = Math.max(1, Math.min(64, Math.round(count)));
  const markers: number[] = [];
  for (let i = 0; i < safeCount; i++) {
    markers.push(Number((i / safeCount).toFixed(5)));
  }
  return markers;
}

/**
 * Converts a sorted array of start markers [0..1) into complete DrumSliceItem[] regions.
 */
export function buildSlicesFromMarkers(
  markers: ReadonlyArray<number>,
  existingSlices?: ReadonlyArray<DrumSliceItem>
): DrumSliceItem[] {
  const cleaned = Array.from(
    new Set(
      [0, ...markers.map((m) => Math.max(0, Math.min(0.995, Number(m.toFixed(5)))))]
    )
  ).sort((a, b) => a - b);

  return cleaned.slice(0, 64).map((startNorm, idx) => {
    const endNorm = idx < cleaned.length - 1 ? cleaned[idx + 1] : 1;
    const prev = existingSlices?.[idx];
    const base = createDefaultSliceItem(idx, startNorm, endNorm);
    if (!prev) return base;
    return {
      ...prev,
      id: `slice_${idx}_${Math.round(startNorm * 10000)}`,
      padIndex: idx,
      startNorm,
      endNorm,
    };
  });
}

/**
 * Adds a manual slice marker (snapping near-duplicates and sorting cleanly).
 */
export function addSliceMarker(
  slices: ReadonlyArray<DrumSliceItem>,
  newMarkerNorm: number
): DrumSliceItem[] {
  const clamped = Math.max(0.002, Math.min(0.995, newMarkerNorm));
  const currentStarts = slices.map((s) => s.startNorm);
  if (currentStarts.some((m) => Math.abs(m - clamped) < 0.005)) {
    return buildSlicesFromMarkers(currentStarts, slices);
  }
  return buildSlicesFromMarkers([...currentStarts, clamped], slices);
}

/**
 * Removes a slice marker at index (keeps slice 0 anchored at 0).
 */
export function removeSliceMarkerAtIndex(
  slices: ReadonlyArray<DrumSliceItem>,
  sliceIndex: number
): DrumSliceItem[] {
  if (sliceIndex <= 0 || sliceIndex >= slices.length) {
    return [...slices];
  }
  const nextStarts = slices.filter((_, idx) => idx !== sliceIndex).map((s) => s.startNorm);
  return buildSlicesFromMarkers(nextStarts, slices);
}

/**
 * Updates either a single slice or all sibling slices when editAllSlices is active.
 */
export function updateSliceParameters(
  slices: ReadonlyArray<DrumSliceItem>,
  targetIndex: number,
  patch: Partial<DrumSliceItem>,
  editAllSlices: boolean
): DrumSliceItem[] {
  return slices.map((slice, idx) => {
    if (editAllSlices || idx === targetIndex) {
      return {
        ...slice,
        ...patch,
        // Never overwrite boundaries on bulk sibling edit
        id: slice.id,
        padIndex: slice.padIndex,
        startNorm: idx === targetIndex && patch.startNorm !== undefined ? patch.startNorm : slice.startNorm,
        endNorm: idx === targetIndex && patch.endNorm !== undefined ? patch.endNorm : slice.endNorm,
      };
    }
    return slice;
  });
}

/**
 * Duplicates a slice to the next consecutive pad index, updating its boundaries/settings cleanly.
 */
export function duplicateSliceToNextPad(
  slices: ReadonlyArray<DrumSliceItem>,
  sourceIndex: number
): DrumSliceItem[] {
  const src = slices[sourceIndex];
  if (!src) return [...slices];
  const midpoint = (src.startNorm + src.endNorm) / 2;
  const clone: DrumSliceItem = {
    ...src,
    id: `slice_dup_${Date.now().toString(36)}`,
    padIndex: slices.length,
    startNorm: src.startNorm,
    endNorm: src.endNorm,
  };
  if (slices.length < 64) {
    const out = [...slices];
    out.splice(sourceIndex + 1, 0, clone);
    return out.map((s, idx) => ({
      ...s,
      padIndex: idx,
      startNorm: idx === sourceIndex ? src.startNorm : idx === sourceIndex + 1 ? midpoint : s.startNorm,
      endNorm: idx === sourceIndex ? midpoint : idx === sourceIndex + 1 ? src.endNorm : s.endNorm,
    }));
  }
  return [...slices];
}

/**
 * Maps generated slices onto the DrumRack's 16/64 pads while preserving pad triggers and colors.
 */
export function applySlicesToDrumPads(
  existingPads: ReadonlyArray<DrumPad>,
  slices: ReadonlyArray<DrumSliceItem>,
  slicerConfig: DrumSlicerConfig
): DrumPad[] {
  const totalPads = Math.max(16, existingPads.length, Math.min(64, slices.length));
  const keys = ['1', '2', '3', '4', 'Q', 'W', 'E', 'R', 'A', 'S', 'D', 'F', 'Z', 'X', 'C', 'V'];
  const palette = ['#57d99f', '#38bdf8', '#9be28f', '#a78bfa', '#2dd4bf', '#f472b6'];

  const out: DrumPad[] = [];
  for (let i = 0; i < totalPads; i++) {
    const basePad = existingPads[i];
    const slice = slices[i];
    if (slice) {
      out.push({
        id: i,
        name: `Slice ${i + 1}`,
        keyTrigger: basePad?.keyTrigger || keys[i % keys.length],
        soundType: basePad?.soundType || 'perc',
        symbolId: 'fx',
        isEmpty: false,
        bufferId: slicerConfig.sourceBufferId,
        sampleFileName: slicerConfig.sourceName,
        peaks: slicerConfig.sourcePeaks.length
          ? slicerConfig.sourcePeaks.slice(
              Math.floor(slice.startNorm * slicerConfig.sourcePeaks.length),
              Math.max(
                Math.floor(slice.startNorm * slicerConfig.sourcePeaks.length) + 1,
                Math.ceil(slice.endNorm * slicerConfig.sourcePeaks.length)
              )
            )
          : basePad?.peaks || [],
        durationSeconds: slicerConfig.sourceDurationSec,
        trimStart: slice.startNorm,
        trimEnd: slice.endNorm,
        volume: Math.min(1.5, Math.max(0.1, slice.normalizeGain)),
        pitchSemitones: slice.pitchSemitones,
        fineTuneCents: slice.fineTuneCents,
        pan: slice.pan,
        isLoop: false,
        reverse: slice.reverse,
        color: basePad?.color || palette[i % palette.length],
        triggerBehavior: slice.triggerBehavior,
        chokeGroup: slice.chokeGroup,
        polyMode: slice.polyMode,
        filterType: slice.filterType,
        filterCutoff: slice.filterCutoff,
        filterResonance: slice.filterResonance,
        attack: slice.attack,
        decay: slice.decay,
        sustain: slice.sustain,
        release: slice.release,
        drive: slice.drive,
        sends: basePad?.sends,
      });
    } else if (basePad) {
      out.push(basePad);
    }
  }
  return out;
}

/**
 * Generates a stair-stepped or groove-quantized MIDI clip pattern from slices (C1 = MIDI 36 upwards).
 */
export function createMidiPatternFromSlices(params: {
  slices: ReadonlyArray<DrumSliceItem>;
  startBeat?: number;
  stepBeats?: number;
  grooveSwingPct?: number;
  patternStyle?: 'stair' | 'groove';
}): MidiNote[] {
  const {
    slices,
    startBeat = 0,
    stepBeats = 0.5,
    grooveSwingPct = 18,
    patternStyle = 'stair',
  } = params;
  if (slices.length === 0) return [];

  const swingOffset = ((Math.max(0, Math.min(100, grooveSwingPct)) / 100) * stepBeats) / 3;
  const count = Math.min(32, slices.length);

  return Array.from({ length: count }, (_, idx) => {
    const isOffbeat = idx % 2 === 1;
    const swingDelta = patternStyle === 'groove' && isOffbeat ? swingOffset : 0;
    const velocity =
      patternStyle === 'groove'
        ? idx % 4 === 0
          ? 116
          : isOffbeat
            ? 84
            : 100
        : 104;
    return {
      id: `slice_note_${Date.now().toString(36)}_${idx}`,
      pitch: 36 + idx,
      startBeat: Number((startBeat + idx * stepBeats + swingDelta).toFixed(4)),
      durationBeats: Number((stepBeats * 0.92).toFixed(4)),
      velocity,
    };
  });
}

/**
 * Estimates musical key label from PCM or deterministic audio hash when spectral key analysis is run.
 */
export function estimateMusicalKeyLabel(peaks: ReadonlyArray<number>, sampleName?: string): string {
  const lower = (sampleName || '').toLowerCase();
  const explicitMatch = lower.match(/\b([a-g][#b]?)\s*(maj|major|min|minor|m)\b/i);
  if (explicitMatch) {
    const root = explicitMatch[1].toUpperCase();
    const isMin = explicitMatch[2].toLowerCase().startsWith('m') && !explicitMatch[2].toLowerCase().includes('maj');
    return `${root} ${isMin ? 'Minor' : 'Major'}`;
  }
  const sum = peaks.reduce((acc, v, i) => acc + Math.abs(v) * (i + 1), 0);
  const rootIdx = Math.floor(sum * 7) % 12;
  const isMinor = Math.floor(sum) % 3 !== 0;
  return `${NOTE_NAMES[rootIdx]} ${isMinor ? 'Minor' : 'Major'}`;
}

/**
 * Computes semitone transposition needed to shift a detected sample key to the project key root.
 */
export function computeSemitonesToProjectKey(detectedKey: string | undefined, projectRoot: number): number {
  if (!detectedKey) return 0;
  const token = detectedKey.trim().split(/\s+/)[0].toUpperCase().replace('DB', 'C#').replace('EB', 'D#').replace('GB', 'F#').replace('AB', 'G#').replace('BB', 'A#');
  const idx = NOTE_NAMES.indexOf(token);
  if (idx < 0) return 0;
  let diff = (projectRoot - idx) % 12;
  if (diff > 6) diff -= 12;
  if (diff < -6) diff += 12;
  return diff;
}

export type SlicerBrowserFilterCategory = 'all' | 'loops' | 'drums' | 'custom';

export interface SlicerBrowserEntry {
  id: string;
  name: string;
  categoryLabel: string;
  group: 'loops' | 'drums' | 'custom';
  durationSeconds: number;
  bpm?: number;
  color: string;
  bufferId?: string;
}

/**
 * Maps a normalized audio position [0..1] into zoomed viewport percentage [0..100].
 */
export function sliceNormToViewPct(norm: number, viewStart: number, viewEnd: number): number {
  const span = Math.max(1e-5, viewEnd - viewStart);
  return ((norm - viewStart) / span) * 100;
}

/**
 * Maps a viewport fraction [0..1] inside zoomed waveform back to normalized audio position [0..1].
 */
export function viewFractionToSliceNorm(frac: number, viewStart: number, viewEnd: number): number {
  const clampedFrac = Math.max(0, Math.min(1, frac));
  const span = Math.max(1e-5, viewEnd - viewStart);
  return Math.max(0, Math.min(1, viewStart + clampedFrac * span));
}

/**
 * Splits a specific slice cleanly at its midpoint without changing other slices' outer bounds.
 */
export function subdivideSliceAtIndex(
  slices: ReadonlyArray<DrumSliceItem>,
  sliceIndex: number
): DrumSliceItem[] {
  const target = slices[sliceIndex];
  if (!target || slices.length >= 64) return [...slices];
  const mid = Number(((target.startNorm + target.endNorm) * 0.5).toFixed(5));
  if (mid - target.startNorm < 0.004 || target.endNorm - mid < 0.004) return [...slices];
  return buildSlicesFromMarkers([...slices.map((s) => s.startNorm), mid], slices);
}

/**
 * Filters searchable Slicer sample browser entries by search query and category tab.
 */
export function filterSlicerBrowserEntries<T extends SlicerBrowserEntry>(
  entries: ReadonlyArray<T>,
  query: string,
  category: SlicerBrowserFilterCategory
): T[] {
  const tokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  return entries.filter((entry) => {
    if (category !== 'all' && entry.group !== category) return false;
    if (tokens.length === 0) return true;
    const haystack = `${entry.name} ${entry.categoryLabel} ${entry.bpm ? `${entry.bpm} bpm` : ''}`.toLowerCase();
    return tokens.every((tok) => haystack.includes(tok));
  });
}

/**
 * Finds which slice contains a given normalized playhead position [0..1].
 */
export function findSliceIndexAtNorm(
  slices: ReadonlyArray<DrumSliceItem>,
  norm: number
): number {
  if (slices.length === 0) return -1;
  const clamped = Math.max(0, Math.min(1, norm));
  for (let i = 0; i < slices.length; i++) {
    if (clamped >= slices[i].startNorm && clamped <= slices[i].endNorm) {
      return i;
    }
  }
  return slices.length - 1;
}

