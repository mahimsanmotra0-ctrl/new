import { MidiNote, Track, TrackSendConfig } from '../types/daw';
import {
  MusicalScaleId,
  snapPitchToMusicalScale,
} from './pianoRollFreehandSketch';
import { getTrackMidiClips } from './timelineClips';
import { getRandomDarkTrackColor } from './trackAppearance';

/**
 * Alt+K: Snap every note (or only selected notes) cleanly into the chosen musical scale.
 */
export function snapMidiNotesToScale(params: {
  notes: MidiNote[];
  rootSemitone: number;
  scaleId: MusicalScaleId;
  selectedNoteIds?: Set<string>;
}): MidiNote[] {
  const { notes, rootSemitone, scaleId, selectedNoteIds } = params;
  const restrictToSelection = Boolean(selectedNoteIds && selectedNoteIds.size > 0);
  return notes.map((n) => {
    if (restrictToSelection && !selectedNoteIds!.has(n.id)) return n;
    const snapped = snapPitchToMusicalScale({
      rawPitch: n.pitch,
      pitchMode: 'scale',
      rootSemitone,
      scaleId,
      minPitch: 21,
      maxPitch: 108,
    });
    if (snapped === n.pitch) return n;
    return { ...n, pitch: snapped };
  });
}

const CHANNEL_VOICE_BANDS: Array<{
  id: string;
  label: string;
  match: (pitch: number, isDrum: boolean) => boolean;
}> = [
  { id: 'kick_sub', label: 'Kick / Sub', match: (p, d) => (d ? p === 35 || p === 36 : p < 48) },
  { id: 'snare_bass', label: 'Snare / Bass', match: (p, d) => (d ? p >= 37 && p <= 41 : p >= 48 && p < 60) },
  { id: 'hats_chords', label: 'Hats / Chords', match: (p, d) => (d ? p >= 42 && p <= 48 : p >= 60 && p < 72) },
  { id: 'lead_perc', label: 'Perc / Lead', match: (p, d) => (d ? p > 48 : p >= 72) },
];

/**
 * FL Studio "Split by Channel":
 * Splits a multi-voice / multi-pad / multi-note-lane track into separate per-channel tracks.
 */
export function splitTrackIntoChannelTracks(
  source: Track,
  existingTracksCount: number
): Track[] {
  const notes = source.notes || [];
  if (notes.length === 0) return [];

  const isDrum =
    source.instrumentType === 'drums' || Boolean(source.drumPads && source.drumPads.length > 0);
  const buckets = new Map<string, { label: string; notes: MidiNote[]; colorOffset: number }>();

  if (isDrum && source.drumPads && source.drumPads.length > 0) {
    notes.forEach((n) => {
      const padIdx = Math.max(0, Math.round(n.pitch) - 36);
      const pad = source.drumPads?.find((p) => p.id === padIdx) || source.drumPads?.[padIdx];
      const key = `pad_${Math.round(n.pitch)}`;
      const label = pad?.name || `Pad ${padIdx + 1}`;
      const bucket = buckets.get(key) || { label, notes: [], colorOffset: buckets.size };
      bucket.notes.push({ ...n });
      buckets.set(key, bucket);
    });
  } else {
    notes.forEach((n) => {
      const band =
        CHANNEL_VOICE_BANDS.find((b) => b.match(n.pitch, false)) ||
        CHANNEL_VOICE_BANDS[CHANNEL_VOICE_BANDS.length - 1];
      const bucket = buckets.get(band.id) || {
        label: band.label,
        notes: [],
        colorOffset: buckets.size,
      };
      bucket.notes.push({ ...n });
      buckets.set(band.id, bucket);
    });
  }

  if (buckets.size <= 1) {
    buckets.clear();
    const uniquePitches = Array.from(new Set(notes.map((n) => Math.round(n.pitch)))).sort(
      (a, b) => a - b
    );
    if (uniquePitches.length <= 1) return [];
    const cap = uniquePitches.slice(0, 6);
    notes.forEach((n) => {
      const rp = Math.round(n.pitch);
      const targetPitch = cap.includes(rp) ? rp : cap[cap.length - 1];
      const key = `pitch_${targetPitch}`;
      const bucket = buckets.get(key) || {
        label: `Voice ${buckets.size + 1}`,
        notes: [],
        colorOffset: buckets.size,
      };
      bucket.notes.push({ ...n });
      buckets.set(key, bucket);
    });
  }

  if (buckets.size <= 1) return [];

  const srcClips = getTrackMidiClips(source);
  const stamp = Date.now().toString(36);
  let prevColor = source.color;

  return Array.from(buckets.entries()).map(([key, bucket], idx) => {
    const nextColor = idx === 0 ? source.color : getRandomDarkTrackColor(prevColor);
    prevColor = nextColor;
    const minStart = Math.max(0, Math.min(...bucket.notes.map((n) => n.startBeat)));
    const maxEnd = Math.max(minStart + 4, ...bucket.notes.map((n) => n.startBeat + n.durationBeats));
    const clipStart = srcClips[0]?.startBeat ?? Math.floor(minStart);
    const clipDur = srcClips[0]?.durationBeats ?? Math.max(4, Math.ceil(maxEnd - clipStart));

    return {
      ...source,
      id: `trk_split_${stamp}_${idx}_${key.slice(0, 6)}`,
      name: `${existingTracksCount + idx + 1} ${source.name.replace(/^\d+\s+/, '')} • ${bucket.label}`,
      color: nextColor,
      notes: bucket.notes.map((n, nIdx) => ({ ...n, id: `${n.id}_sp${idx}_${nIdx}` })),
      midiClips: [
        {
          id: `mclip_sp_${stamp}_${idx}`,
          name: bucket.label,
          startBeat: clipStart,
          durationBeats: clipDur,
          color: nextColor,
        },
      ],
      clipStartBeat: clipStart,
      clipDurationBeats: clipDur,
      audioClip: undefined,
      audioClips: undefined,
    };
  });
}

export interface AutoMixerRouteResult {
  mixerChannel: number;
  assignedColor: string;
  assignedName: string;
  sends: Record<string, TrackSendConfig>;
}

const MIXER_INSERT_PALETTE = [
  '#2d5a47',
  '#2b4c6f',
  '#5d3b69',
  '#70492b',
  '#265c5c',
  '#5b3144',
  '#4c5928',
  '#38446b',
];

/**
 * FL Ctrl+L Instant Mixer Routing: finds next unused mixer channel index, assigns clean name,
 * distinct mixer color, and ensures balanced initial Return Bus send level when return tracks exist.
 */
export function computeAutoMixerRoute(
  targetTrack: Track,
  allTracks: Track[]
): AutoMixerRouteResult {
  const usedChannels = new Set(
    allTracks
      .filter((t) => t.id !== targetTrack.id && typeof t.mixerChannel === 'number')
      .map((t) => t.mixerChannel!)
  );
  let nextCh = 1;
  while (usedChannels.has(nextCh) && nextCh < 64) {
    nextCh++;
  }

  const returnTracks = allTracks.filter((t) => t.type === 'return');
  const nextSends: Record<string, TrackSendConfig> = { ...(targetTrack.sends || {}) };
  if (returnTracks.length > 0 && nextSends[returnTracks[0].id] === undefined) {
    nextSends[returnTracks[0].id] = { level: 0.22, preFader: false };
  }

  const cleanBase = targetTrack.name.replace(/\s*\[Mix\s+\d+\]$/i, '').trim();
  const paletteIdx = (nextCh - 1) % MIXER_INSERT_PALETTE.length;

  return {
    mixerChannel: nextCh,
    assignedColor: MIXER_INSERT_PALETTE[paletteIdx],
    assignedName: `${cleanBase} [Mix ${nextCh}]`,
    sends: nextSends,
  };
}
