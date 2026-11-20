import { AudioClipData, MidiClipData, MidiNote, Track } from '../types/daw';
import {
  buildAudioClipUpdates,
  getNotesInClip,
  getTrackAudioClips,
  getTrackMidiClips,
  resolveNonOverlappingAudioClips,
  resolveNonOverlappingMidiClipsAndNotes,
  sliceAudioClipRange,
  sliceMidiClipAndNotes,
} from './timelineClips';

export interface AudioClipboardItem {
  kind: 'audio';
  name: string;
  bufferId: string;
  durationBeats: number;
  peaks: number[];
  trimStart: number;
  trimEnd: number;
  pitchSemitones?: number;
  volume?: number;
  sourceTrackId: string;
}

export interface MidiClipboardItem {
  kind: 'midi';
  name: string;
  durationBeats: number;
  color?: string;
  relativeNotes: Array<Omit<MidiNote, 'id'>>;
  sourceTrackId: string;
}

export type TimelineClipboardItem = AudioClipboardItem | MidiClipboardItem;

export interface ClipboardSelectionInput {
  trackId: string;
  clipId: string;
  clipKind: 'audio' | 'midi';
  startBeat: number;
  endBeat: number;
}

export interface ClipboardWholeClipInput {
  trackId: string;
  clipId: string;
  clipKind: 'audio' | 'midi';
}

export function copyFromTimelineSelection(
  tracks: Track[],
  selection: ClipboardSelectionInput
): TimelineClipboardItem | null {
  const srcTrack = tracks.find((t) => t.id === selection.trackId);
  if (!srcTrack) return null;

  if (selection.clipKind === 'audio') {
    const clip = getTrackAudioClips(srcTrack).find((c) => c.id === selection.clipId);
    if (!clip) return null;
    const sliced = sliceAudioClipRange(
      clip,
      selection.startBeat,
      selection.endBeat,
      'clipboard_audio'
    );
    if (!sliced) return null;

    return {
      kind: 'audio',
      name: sliced.extracted.name,
      bufferId: sliced.extracted.bufferId,
      durationBeats: sliced.extracted.durationBeats,
      peaks: [...(sliced.extracted.peaks || [])],
      trimStart: sliced.extracted.trimStart ?? 0,
      trimEnd: sliced.extracted.trimEnd ?? 1,
      pitchSemitones: sliced.extracted.pitchSemitones,
      volume: sliced.extracted.volume,
      sourceTrackId: srcTrack.id,
    };
  }

  const clip = getTrackMidiClips(srcTrack).find((c) => c.id === selection.clipId);
  if (!clip) return null;
  const sliced = sliceMidiClipAndNotes(
    clip,
    srcTrack.notes || [],
    selection.startBeat,
    selection.endBeat,
    'clipboard_midi'
  );
  if (!sliced) return null;

  const baseBeat = sliced.extractedClip.startBeat;
  return {
    kind: 'midi',
    name: sliced.extractedClip.name,
    durationBeats: sliced.extractedClip.durationBeats,
    color: sliced.extractedClip.color ?? srcTrack.color,
    relativeNotes: sliced.extractedNotes.map((n) => ({
      pitch: n.pitch,
      startBeat: Math.max(0, Number((n.startBeat - baseBeat).toFixed(6))),
      durationBeats: n.durationBeats,
      velocity: n.velocity,
    })),
    sourceTrackId: srcTrack.id,
  };
}

export function copyFromWholeClip(
  tracks: Track[],
  target: ClipboardWholeClipInput
): TimelineClipboardItem | null {
  const srcTrack = tracks.find((t) => t.id === target.trackId);
  if (!srcTrack) return null;

  if (target.clipKind === 'audio') {
    const clip = getTrackAudioClips(srcTrack).find((c) => c.id === target.clipId);
    if (!clip) return null;
    return {
      kind: 'audio',
      name: clip.name,
      bufferId: clip.bufferId,
      durationBeats: Math.max(0.05, clip.durationBeats || 4),
      peaks: [...(clip.peaks || [])],
      trimStart: clip.trimStart ?? 0,
      trimEnd: clip.trimEnd ?? 1,
      pitchSemitones: clip.pitchSemitones,
      volume: clip.volume,
      sourceTrackId: srcTrack.id,
    };
  }

  const clip = getTrackMidiClips(srcTrack).find((c) => c.id === target.clipId);
  if (!clip) return null;
  const clipNotes = getNotesInClip(srcTrack.notes || [], clip);

  return {
    kind: 'midi',
    name: clip.name || srcTrack.name,
    durationBeats: Math.max(0.05, clip.durationBeats || 4),
    color: clip.color ?? srcTrack.color,
    relativeNotes: clipNotes.map((n) => ({
      pitch: n.pitch,
      startBeat: Math.max(0, Number((n.startBeat - clip.startBeat).toFixed(6))),
      durationBeats: n.durationBeats,
      velocity: n.velocity,
    })),
    sourceTrackId: srcTrack.id,
  };
}

export interface PasteClipboardResult {
  tracks: Track[];
  pastedTrackId: string;
  pastedClipId: string;
  pastedKind: 'audio' | 'midi';
  pastedStartBeat: number;
  nextPlayheadBeat: number;
}

export function pasteClipboardOntoTracks(
  tracks: Track[],
  clipboard: TimelineClipboardItem,
  preferredTrackId: string | undefined,
  rawPasteBeat: number,
  uidSuffix: string = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
): PasteClipboardResult | null {
  if (!Array.isArray(tracks) || tracks.length === 0) return null;

  const targetTrack =
    tracks.find((t) => t.id === preferredTrackId) ||
    tracks.find((t) => t.id === clipboard.sourceTrackId) ||
    tracks[0];
  if (!targetTrack) return null;

  const pasteBeat = Math.max(0, Number(rawPasteBeat.toFixed(4)));
  const durationBeats = Math.max(0.05, clipboard.durationBeats);
  const nextPlayheadBeat = Number((pasteBeat + durationBeats).toFixed(4));

  if (clipboard.kind === 'audio') {
    const pastedClipId = `clip_paste_${uidSuffix}`;
    const pastedClip: AudioClipData = {
      id: pastedClipId,
      name: clipboard.name,
      bufferId: clipboard.bufferId,
      startBeat: pasteBeat,
      durationBeats,
      peaks: [...clipboard.peaks],
      trimStart: clipboard.trimStart,
      trimEnd: clipboard.trimEnd,
      pitchSemitones: clipboard.pitchSemitones,
      volume: clipboard.volume,
    };

    const nextTracks = tracks.map((t) => {
      if (t.id !== targetTrack.id) return t;
      const mergedClips = resolveNonOverlappingAudioClips(
        getTrackAudioClips(t),
        pastedClip
      );
      const isBlankEmptyMidi =
        t.type === 'midi' &&
        (!t.notes || t.notes.length === 0) &&
        (!t.instrumentType || t.instrumentType === 'empty' || t.instrumentType === 'none');
      return {
        ...t,
        ...(isBlankEmptyMidi ? { midiClips: [] } : {}),
        sampleBufferId: t.sampleBufferId || pastedClip.bufferId,
        ...buildAudioClipUpdates(mergedClips),
      };
    });

    return {
      tracks: nextTracks,
      pastedTrackId: targetTrack.id,
      pastedClipId,
      pastedKind: 'audio',
      pastedStartBeat: pasteBeat,
      nextPlayheadBeat,
    };
  }

  const pastedClipId = `mclip_paste_${uidSuffix}`;
  const pastedClip: MidiClipData = {
    id: pastedClipId,
    name: clipboard.name,
    startBeat: pasteBeat,
    durationBeats,
    color: clipboard.color ?? targetTrack.color,
  };
  const pastedNotes: MidiNote[] = clipboard.relativeNotes.map((rn, idx) => ({
    id: `note_paste_${uidSuffix}_${idx}`,
    pitch: rn.pitch,
    startBeat: Number((pasteBeat + rn.startBeat).toFixed(6)),
    durationBeats: Math.max(0.0625, rn.durationBeats),
    velocity: rn.velocity,
  }));

  const nextTracks = tracks.map((t) => {
    if (t.id !== targetTrack.id) return t;
    const resolved = resolveNonOverlappingMidiClipsAndNotes(
      getTrackMidiClips(t),
      t.notes || [],
      pastedClip,
      pastedNotes
    );
    return {
      ...t,
      midiClips: resolved.clips,
      notes: resolved.notes,
      clipStartBeat: resolved.clips[0]?.startBeat ?? t.clipStartBeat ?? 0,
      clipDurationBeats: resolved.clips[0]?.durationBeats ?? t.clipDurationBeats ?? durationBeats,
    };
  });

  return {
    tracks: nextTracks,
    pastedTrackId: targetTrack.id,
    pastedClipId,
    pastedKind: 'midi',
    pastedStartBeat: pasteBeat,
    nextPlayheadBeat,
  };
}
