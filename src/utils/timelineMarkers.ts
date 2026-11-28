/**
 * Pure Timeline Marker, Checkpoint & Playable Section Strip Engine
 * - Viewport-culled marker filtering for 60 FPS arrangement rendering
 * - CRUD helpers (create, update/rename/move, delete, sort)
 * - Prev/Next section & checkpoint navigation
 * - Section loop brace range computation (marker -> next marker)
 * - Quantized Jump scheduling math (Off, 1/4, 1/2, 1 Bar, 4 Bars)
 */

import type {
  MarkerJumpQuantize,
  TimelineMarker,
  TimelineMarkerType,
} from '../types/daw';

export interface MarkerColorSwatch {
  id: string;
  label: string;
  hex: string;
}

export const MARKER_COLOR_SWATCHES: MarkerColorSwatch[] = [
  { id: 'mint', label: 'Mint', hex: '#57d99f' },
  { id: 'sky', label: 'Sky', hex: '#38bdf8' },
  { id: 'amber', label: 'Amber', hex: '#f59e0b' },
  { id: 'violet', label: 'Violet', hex: '#a78bfa' },
  { id: 'rose', label: 'Rose', hex: '#fb7185' },
  { id: 'lime', label: 'Sage', hex: '#9be28f' },
  { id: 'slate', label: 'Slate', hex: '#94a3b8' },
];

export const DEFAULT_SECTION_NAMES = [
  'Intro',
  'Verse 1',
  'Pre',
  'Drop',
  'Verse 2',
  'Bridge',
  'Breakdown',
  'Outro',
];

export const JUMP_QUANTIZE_OPTIONS: Array<{
  id: MarkerJumpQuantize;
  label: string;
  shortLabel: string;
}> = [
  { id: 'off', label: 'Instant (Off)', shortLabel: 'Off' },
  { id: '1/4', label: '1/4 Beat', shortLabel: '1/4' },
  { id: '1/2', label: '1/2 Bar', shortLabel: '1/2' },
  { id: '1bar', label: '1 Bar', shortLabel: '1 Bar' },
  { id: '4bars', label: '4 Bars', shortLabel: '4 Bars' },
];

export function sortTimelineMarkers(
  markers: ReadonlyArray<TimelineMarker>
): TimelineMarker[] {
  return [...markers].sort((a, b) => a.beat - b.beat || a.id.localeCompare(b.id));
}

export function filterMarkersInViewport(
  markers: ReadonlyArray<TimelineMarker>,
  visBeatStart: number,
  visBeatEnd: number,
  marginBeats: number = 6
): TimelineMarker[] {
  const minB = Math.max(0, visBeatStart - marginBeats);
  const maxB = visBeatEnd + marginBeats;
  return sortTimelineMarkers(markers).filter((m) => m.beat >= minB && m.beat <= maxB);
}

export function suggestMarkerName(
  existingMarkers: ReadonlyArray<TimelineMarker>,
  type: TimelineMarkerType = 'section'
): string {
  if (type === 'checkpoint') {
    const count = existingMarkers.filter((m) => m.type === 'checkpoint').length + 1;
    return `Checkpoint ${count}`;
  }
  if (type === 'tempo') {
    const count = existingMarkers.filter((m) => m.type === 'tempo').length + 1;
    return `Tempo ${count}`;
  }
  const used = new Set(existingMarkers.map((m) => m.name.trim().toLowerCase()));
  for (const candidate of DEFAULT_SECTION_NAMES) {
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
  return `Section ${existingMarkers.length + 1}`;
}

export function createTimelineMarker(params: {
  beat: number;
  name?: string;
  color?: string;
  type?: TimelineMarkerType;
  note?: string;
  bpm?: number;
  timeSignature?: [number, number];
  existingMarkers?: ReadonlyArray<TimelineMarker>;
}): TimelineMarker {
  const existing = params.existingMarkers || [];
  const type: TimelineMarkerType = params.type || 'section';
  const swatch =
    params.color ||
    (type === 'checkpoint'
      ? '#f59e0b'
      : type === 'tempo'
      ? '#a78bfa'
      : MARKER_COLOR_SWATCHES[existing.length % MARKER_COLOR_SWATCHES.length].hex);

  return {
    id: `mkr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    beat: Math.max(0, Number(params.beat.toFixed(4))),
    name: (params.name || '').trim() || suggestMarkerName(existing, type),
    color: swatch,
    type,
    note: params.note?.trim() || undefined,
    bpm: type === 'tempo' ? params.bpm : params.bpm,
    timeSignature: params.timeSignature,
  };
}

export function upsertTimelineMarker(
  markers: ReadonlyArray<TimelineMarker>,
  marker: TimelineMarker
): TimelineMarker[] {
  const exists = markers.some((m) => m.id === marker.id);
  const next = exists
    ? markers.map((m) => (m.id === marker.id ? marker : m))
    : [...markers, marker];
  return sortTimelineMarkers(next);
}

export function updateTimelineMarker(
  markers: ReadonlyArray<TimelineMarker>,
  markerId: string,
  patch: Partial<TimelineMarker>
): TimelineMarker[] {
  return sortTimelineMarkers(
    markers.map((m) => {
      if (m.id !== markerId) return m;
      const nextBeat =
        typeof patch.beat === 'number' && Number.isFinite(patch.beat)
          ? Math.max(0, Number(patch.beat.toFixed(4)))
          : m.beat;
      const nextName =
        typeof patch.name === 'string'
          ? patch.name.trim() || m.name
          : m.name;
      return {
        ...m,
        ...patch,
        beat: nextBeat,
        name: nextName,
      };
    })
  );
}

export function deleteTimelineMarker(
  markers: ReadonlyArray<TimelineMarker>,
  markerId: string
): TimelineMarker[] {
  return sortTimelineMarkers(markers.filter((m) => m.id !== markerId));
}

export function findPrevNextMarker(
  markers: ReadonlyArray<TimelineMarker>,
  currentBeat: number,
  selectedMarkerId?: string | null
): {
  prev: TimelineMarker | null;
  active: TimelineMarker | null;
  next: TimelineMarker | null;
} {
  const sorted = sortTimelineMarkers(markers);
  if (sorted.length === 0) return { prev: null, active: null, next: null };

  const eps = 0.04;
  let active: TimelineMarker | null = null;
  for (const m of sorted) {
    if (m.beat <= currentBeat + eps) active = m;
  }
  if (selectedMarkerId) {
    const sel = sorted.find((m) => m.id === selectedMarkerId);
    if (sel) active = sel;
  }

  let prev: TimelineMarker | null = null;
  for (let i = sorted.length - 1; i >= 0; i--) {
    if (sorted[i].beat < currentBeat - eps) {
      prev = sorted[i];
      break;
    }
  }
  if (!prev && selectedMarkerId) {
    const idx = sorted.findIndex((m) => m.id === selectedMarkerId);
    if (idx > 0) prev = sorted[idx - 1];
  }

  let next: TimelineMarker | null = null;
  for (let i = 0; i < sorted.length; i++) {
    if (sorted[i].beat > currentBeat + eps) {
      next = sorted[i];
      break;
    }
  }
  if (!next && selectedMarkerId) {
    const idx = sorted.findIndex((m) => m.id === selectedMarkerId);
    if (idx >= 0 && idx < sorted.length - 1) next = sorted[idx + 1];
  }

  return { prev, active, next };
}

export function computeMarkerSectionLoopRange(
  markers: ReadonlyArray<TimelineMarker>,
  markerId: string,
  defaultSectionBeats: number = 8
): { startBeat: number; endBeat: number } | null {
  const sorted = sortTimelineMarkers(markers);
  const idx = sorted.findIndex((m) => m.id === markerId);
  if (idx < 0) return null;
  const current = sorted[idx];
  const next = sorted[idx + 1];
  const startBeat = Math.max(0, current.beat);
  const endBeat =
    next && next.beat > startBeat + 0.25
      ? next.beat
      : startBeat + Math.max(1, defaultSectionBeats);
  return {
    startBeat: Number(startBeat.toFixed(4)),
    endBeat: Number(endBeat.toFixed(4)),
  };
}

export function getQuantizeBeatsForMode(
  mode: MarkerJumpQuantize,
  beatsPerBar: number = 4
): number {
  const barBeats = Math.max(1, beatsPerBar);
  switch (mode) {
    case 'off':
      return 0;
    case '1/4':
      return 1;
    case '1/2':
      return Math.max(0.5, barBeats * 0.5);
    case '1bar':
      return barBeats;
    case '4bars':
      return barBeats * 4;
    default:
      return barBeats;
  }
}

export function computeQuantizedJumpTiming(params: {
  isPlaying: boolean;
  currentBeat: number;
  bpm: number;
  targetBeat: number;
  quantizeMode: MarkerJumpQuantize;
  beatsPerBar?: number;
}): {
  immediate: boolean;
  triggerAtBeat: number;
  delayMs: number;
  targetBeat: number;
} {
  const targetBeat = Math.max(0, Number(params.targetBeat.toFixed(4)));
  const qBeats = getQuantizeBeatsForMode(params.quantizeMode, params.beatsPerBar ?? 4);
  if (!params.isPlaying || qBeats <= 0) {
    return { immediate: true, triggerAtBeat: params.currentBeat, delayMs: 0, targetBeat };
  }

  const safeBeat = Math.max(0, params.currentBeat);
  const nextGridIndex = Math.ceil((safeBeat + 1e-4) / qBeats);
  const triggerAtBeat = nextGridIndex * qBeats;
  const deltaBeats = Math.max(0, triggerAtBeat - safeBeat);
  const safeBpm = Math.max(30, Math.min(300, params.bpm || 120));
  const delayMs = Math.round((deltaBeats / (safeBpm / 60)) * 1000);

  if (delayMs <= 16) {
    return { immediate: true, triggerAtBeat: safeBeat, delayMs: 0, targetBeat };
  }

  return {
    immediate: false,
    triggerAtBeat: Number(triggerAtBeat.toFixed(4)),
    delayMs,
    targetBeat,
  };
}

export function formatBarBeatPosition(
  beat: number,
  beatsPerBar: number = 4,
  bpm: number = 120
): { barBeatLabel: string; timeLabel: string } {
  const safeBeat = Math.max(0, beat);
  const barSize = Math.max(1, beatsPerBar);
  const bar = Math.floor(safeBeat / barSize) + 1;
  const rem = safeBeat % barSize;
  const beatNum = Math.floor(rem) + 1;
  const sub = Math.round((rem - Math.floor(rem)) * 4);
  const barBeatLabel = sub > 0 ? `${bar}.${beatNum}.${sub}` : `${bar}.${beatNum}`;

  const totalSec = (safeBeat / Math.max(30, bpm || 120)) * 60;
  const mins = Math.floor(totalSec / 60);
  const secs = (totalSec % 60).toFixed(1).padStart(4, '0');
  return {
    barBeatLabel,
    timeLabel: `${mins}:${secs}`,
  };
}
