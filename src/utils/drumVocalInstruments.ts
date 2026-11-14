import {
  KeyInstrumentId,
  KeyInstrumentSettings,
  Track,
  VocalSliceGrid,
  VocalSliceRegion,
} from '../types/daw';

export type DrumVocalInstrumentId = 'vocal_chop_slicer';

export interface DrumVocalInstrumentCatalogItem {
  id: DrumVocalInstrumentId;
  group: 'Group E: Drums, Vocals & Loops';
  name: string;
  subtitle: string;
  instrumentType: Track['instrumentType'];
  waveform: Track['waveform'];
  attack: number;
  release: number;
  filterCutoff: number;
  color: string;
  badgeColor: string;
}

export const DRUM_VOCAL_INSTRUMENT_IDS: ReadonlySet<KeyInstrumentId> = new Set<KeyInstrumentId>([
  'vocal_chop_slicer',
]);

export function isDrumVocalInstrumentId(id?: KeyInstrumentId): id is DrumVocalInstrumentId {
  return Boolean(id && DRUM_VOCAL_INSTRUMENT_IDS.has(id));
}

export const GROUP_E_DRUM_VOCAL_INSTRUMENTS: DrumVocalInstrumentCatalogItem[] = [
  {
    id: 'vocal_chop_slicer',
    group: 'Group E: Drums, Vocals & Loops',
    name: 'Vocal Chop & Loop Slicer',
    subtitle: 'Transient Markers · Formant & Crossfade',
    instrumentType: 'vocal',
    waveform: 'sine',
    attack: 0.008,
    release: 0.18,
    filterCutoff: 15200,
    color: '#e5989b',
    badgeColor: '#c0a9cc',
  },
];

// ============================================================================
// VOCAL CHOP & LOOP SLICER UTILITIES
// ============================================================================

export const VOCAL_SLICE_COLORS = [
  '#57d99f',
  '#9be28f',
  '#f59e0b',
  '#c0a9cc',
  '#e5989b',
  '#4ea881',
  '#d4a359',
  '#86efac',
];

export function createDefaultVocalLoopPeaks(sampleCount: number = 96): number[] {
  const n = Math.max(32, sampleCount);
  const phraseAnchors = [0.04, 0.18, 0.31, 0.48, 0.62, 0.77, 0.89];
  const peaks: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    let env = 0.08;
    for (let a = 0; a < phraseAnchors.length; a++) {
      const d = t - phraseAnchors[a];
      if (d >= -0.01 && d <= 0.14) {
        const local = d < 0 ? 1 + d / 0.01 : Math.exp(-d * 18);
        env = Math.max(env, local * (0.72 + (a % 3) * 0.1));
      }
    }
    const vowelMod = 0.72 + 0.28 * Math.abs(Math.sin(t * 42) * Math.cos(t * 17));
    peaks.push(Math.max(0.05, Math.min(0.98, Number((env * vowelMod).toFixed(3)))));
  }
  return peaks;
}

export function snapSliceMarkerNormalized(
  rawNormalized: number,
  grid: VocalSliceGrid = '1/16',
  totalBeats: number = 4
): number {
  const clamped = Math.max(0.02, Math.min(0.98, rawNormalized));
  const stepsPerBeat = grid === '1/8' ? 2 : 4;
  const totalSteps = Math.max(2, Math.round(totalBeats * stepsPerBeat));
  const snappedStep = Math.max(1, Math.min(totalSteps - 1, Math.round(clamped * totalSteps)));
  return Number((snappedStep / totalSteps).toFixed(4));
}

export function clampSliceMarkers(
  markers: number[],
  minGapNorm: number = 0.04
): number[] {
  const sorted = [...markers]
    .filter((m) => Number.isFinite(m))
    .map((m) => Math.max(minGapNorm, Math.min(1 - minGapNorm, m)))
    .sort((a, b) => a - b);

  const out: number[] = [];
  for (const m of sorted) {
    const prev = out.length > 0 ? out[out.length - 1] : 0;
    const candidate = Math.max(prev + minGapNorm, m);
    if (candidate <= 1 - minGapNorm) {
      out.push(Number(candidate.toFixed(4)));
    }
  }
  return out;
}

export function buildVocalSlicesFromMarkers(
  markers: number[],
  existingSlices?: VocalSliceRegion[]
): VocalSliceRegion[] {
  const count = markers.length + 1;
  const slices: VocalSliceRegion[] = [];
  for (let i = 0; i < count; i++) {
    const prev = existingSlices?.[i];
    slices.push({
      id: prev?.id || `vslice_${i}`,
      label: `S${i + 1}`,
      color: prev?.color || VOCAL_SLICE_COLORS[i % VOCAL_SLICE_COLORS.length],
      reverse: Boolean(prev?.reverse),
      pitchShiftSt: prev?.pitchShiftSt,
    });
  }
  return slices;
}

export function getVocalSliceBounds(
  markers: number[],
  sliceIndex: number
): { startNorm: number; endNorm: number } {
  const boundaries = [0, ...markers, 1];
  const safeIdx = Math.max(0, Math.min(boundaries.length - 2, sliceIndex));
  return {
    startNorm: boundaries[safeIdx],
    endNorm: boundaries[safeIdx + 1],
  };
}

/**
 * Computes visual waveform samples taking per-slice reverse & crossfade duration (0..50 ms) into account.
 */
export function computeSliceDisplayPeaks(
  basePeaks: number[],
  markers: number[],
  slices: VocalSliceRegion[],
  crossfadeMs: number = 8
): number[] {
  const n = basePeaks.length;
  if (n === 0) return [];
  const boundaries = [0, ...markers, 1];
  const out = [...basePeaks];
  const fadeSamples = Math.max(0, Math.round((crossfadeMs / 50) * Math.max(2, Math.floor(n / 16))));

  for (let s = 0; s < boundaries.length - 1; s++) {
    const startIdx = Math.max(0, Math.floor(boundaries[s] * n));
    const endIdx = Math.min(n, Math.ceil(boundaries[s + 1] * n));
    const regionLen = endIdx - startIdx;
    if (regionLen <= 0) continue;

    const isRev = Boolean(slices[s]?.reverse);
    for (let k = 0; k < regionLen; k++) {
      const srcIdx = isRev ? endIdx - 1 - k : startIdx + k;
      let val = basePeaks[Math.max(0, Math.min(n - 1, srcIdx))] ?? 0.1;

      if (fadeSamples > 0) {
        const effectiveFade = Math.min(fadeSamples, Math.floor(regionLen / 3));
        if (effectiveFade > 0) {
          if (k < effectiveFade) {
            val *= (k + 0.5) / effectiveFade;
          } else if (k >= regionLen - effectiveFade) {
            val *= (regionLen - k - 0.5) / effectiveFade;
          }
        }
      }
      out[startIdx + k] = Math.max(0.02, Math.min(1, Number(val.toFixed(3))));
    }
  }
  return out;
}

export function createDefaultDrumVocalInstrumentSettings(
  _id: DrumVocalInstrumentId = 'vocal_chop_slicer'
): KeyInstrumentSettings {
  const markers = [0.1875, 0.375, 0.5625, 0.75];
  return {
    vocalSampleName: 'Midnight Vox Phrase 128bpm.wav',
    vocalPeaks: createDefaultVocalLoopPeaks(96),
    vocalTotalBeats: 4,
    vocalGridSnap: '1/16',
    vocalSliceMarkers: markers,
    vocalSlices: buildVocalSlicesFromMarkers(markers),
    selectedVocalSliceIndex: 1,
    vocalBpmSync: true,
    vocalPitchSemitones: 0,
    vocalFormantSemitones: 2,
    vocalCrossfadeMs: 12,
  };
}
