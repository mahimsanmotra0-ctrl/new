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
  sourcePeaks?: number[];
  trimStart: number;
  trimEnd: number;
  pitchSemitones?: number;
  fineTuneCents?: number;
  volume?: number;
  reverse?: boolean;
  sourceBpm?: number;
  detectedBpm?: number;
  warpToProjectBpm?: boolean;
  warpAlgorithm?: AudioClipData['warpAlgorithm'];
  fadeInCurve?: AudioClipData['fadeInCurve'];
  fadeOutCurve?: AudioClipData['fadeOutCurve'];
  sourceTrackId: string;
}

export interface MidiClipboardItem {
  kind: 'midi';
  name: string;
  durationBeats: number;
  color?: string;
  relativeNotes: Array<Omit<MidiNote, 'id'>>;
  memoryOffsetBeats?: number;
  memoryDurationBeats?: number;
  archivedNotes?: Array<Omit<MidiNote, 'id'>>;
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

function cloneOptionalMpe(mpe: MidiNote['mpe']): MidiNote['mpe'] {
  if (!mpe) return undefined;
  return {
    ...(mpe.snapSemitones !== undefined ? { snapSemitones: mpe.snapSemitones } : {}),
    ...(mpe.pitchGlidePoints ? { pitchGlidePoints: mpe.pitchGlidePoints.map((pt) => ({ ...pt })) } : {}),
    ...(mpe.slidePoints ? { slidePoints: mpe.slidePoints.map((pt) => ({ ...pt })) } : {}),
    ...(mpe.pressurePoints ? { pressurePoints: mpe.pressurePoints.map((pt) => ({ ...pt })) } : {}),
  };
}

function serializeRelativeMidiNote(n: MidiNote, baseBeat: number): Omit<MidiNote, 'id'> {
  const mpe = cloneOptionalMpe(n.mpe);
  return {
    pitch: n.pitch,
    startBeat: Math.max(0, Number((n.startBeat - baseBeat).toFixed(6))),
    durationBeats: n.durationBeats,
    velocity: n.velocity,
    ...(n.velocityDeviation !== undefined ? { velocityDeviation: n.velocityDeviation } : {}),
    ...(n.chance !== undefined ? { chance: n.chance } : {}),
    ...(n.isSlide !== undefined ? { isSlide: n.isSlide } : {}),
    ...(n.muted !== undefined ? { muted: n.muted } : {}),
    ...(n.originalDurationBeats !== undefined ? { originalDurationBeats: n.originalDurationBeats } : {}),
    ...(mpe ? { mpe } : {}),
  };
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
      ...(sliced.extracted.sourcePeaks?.length
        ? { sourcePeaks: [...sliced.extracted.sourcePeaks] }
        : {}),
      trimStart: sliced.extracted.trimStart ?? 0,
      trimEnd: sliced.extracted.trimEnd ?? 1,
      pitchSemitones: sliced.extracted.pitchSemitones,
      fineTuneCents: sliced.extracted.fineTuneCents,
      volume: sliced.extracted.volume,
      reverse: sliced.extracted.reverse,
      sourceBpm: sliced.extracted.sourceBpm,
      detectedBpm: sliced.extracted.detectedBpm,
      warpToProjectBpm: sliced.extracted.warpToProjectBpm,
      warpAlgorithm: sliced.extracted.warpAlgorithm,
      fadeInCurve: sliced.extracted.fadeInCurve,
      fadeOutCurve: sliced.extracted.fadeOutCurve,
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
  const memOrigin = sliced.extractedClip.memoryOriginBeat ?? baseBeat;
  const memDur = sliced.extractedClip.memoryDurationBeats ?? sliced.extractedClip.durationBeats;
  const archivedRelative = sliced.extractedClip.archivedNotes
    ? sliced.extractedClip.archivedNotes.map((n) => serializeRelativeMidiNote(n, 0))
    : undefined;

  return {
    kind: 'midi',
    name: sliced.extractedClip.name,
    durationBeats: sliced.extractedClip.durationBeats,
    color: sliced.extractedClip.color ?? srcTrack.color,
    relativeNotes: sliced.extractedNotes.map((n) => serializeRelativeMidiNote(n, baseBeat)),
    memoryOffsetBeats: Number((baseBeat - memOrigin).toFixed(6)),
    memoryDurationBeats: memDur,
    ...(archivedRelative ? { archivedNotes: archivedRelative } : {}),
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
    const trimA = clip.trimStart ?? 0;
    const trimB = clip.trimEnd ?? 1;
    const fullSourcePeaks =
      clip.sourcePeaks && clip.sourcePeaks.length > 0
        ? clip.sourcePeaks
        : Math.abs(trimA) < 1e-4 && Math.abs(trimB - 1) < 1e-4 && clip.peaks?.length
        ? clip.peaks
        : undefined;
    return {
      kind: 'audio',
      name: clip.name,
      bufferId: clip.bufferId,
      durationBeats: Math.max(0.05, clip.durationBeats || 4),
      peaks: [...(clip.peaks || [])],
      ...(fullSourcePeaks ? { sourcePeaks: [...fullSourcePeaks] } : {}),
      trimStart: trimA,
      trimEnd: trimB,
      pitchSemitones: clip.pitchSemitones,
      fineTuneCents: clip.fineTuneCents,
      volume: clip.volume,
      reverse: clip.reverse,
      sourceBpm: clip.sourceBpm,
      detectedBpm: clip.detectedBpm,
      warpToProjectBpm: clip.warpToProjectBpm,
      warpAlgorithm: clip.warpAlgorithm,
      fadeInCurve: clip.fadeInCurve,
      fadeOutCurve: clip.fadeOutCurve,
      sourceTrackId: srcTrack.id,
    };
  }

  const clip = getTrackMidiClips(srcTrack).find((c) => c.id === target.clipId);
  if (!clip) return null;
  const clipNotes = getNotesInClip(srcTrack.notes || [], clip);
  const memOrigin = clip.memoryOriginBeat ?? clip.startBeat;
  const memDur = clip.memoryDurationBeats ?? Math.max(0.05, clip.durationBeats || 4);
  const archivedRelative =
    clip.archivedNotes && clip.archivedNotes.length > 0
      ? clip.archivedNotes.map((n) => serializeRelativeMidiNote(n, 0))
      : undefined;

  return {
    kind: 'midi',
    name: clip.name || srcTrack.name,
    durationBeats: Math.max(0.05, clip.durationBeats || 4),
    color: clip.color ?? srcTrack.color,
    relativeNotes: clipNotes.map((n) => serializeRelativeMidiNote(n, clip.startBeat)),
    memoryOffsetBeats: Number((clip.startBeat - memOrigin).toFixed(6)),
    memoryDurationBeats: memDur,
    ...(archivedRelative ? { archivedNotes: archivedRelative } : {}),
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
      ...(clipboard.sourcePeaks?.length ? { sourcePeaks: [...clipboard.sourcePeaks] } : {}),
      trimStart: clipboard.trimStart,
      trimEnd: clipboard.trimEnd,
      pitchSemitones: clipboard.pitchSemitones,
      fineTuneCents: clipboard.fineTuneCents,
      volume: clipboard.volume,
      reverse: clipboard.reverse,
      sourceBpm: clipboard.sourceBpm,
      detectedBpm: clipboard.detectedBpm,
      warpToProjectBpm: clipboard.warpToProjectBpm,
      warpAlgorithm: clipboard.warpAlgorithm,
      fadeInCurve: clipboard.fadeInCurve,
      fadeOutCurve: clipboard.fadeOutCurve,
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
  const hasMemory =
    clipboard.archivedNotes &&
    clipboard.archivedNotes.length > 0 &&
    clipboard.memoryDurationBeats !== undefined;
  const restoredMemoryOrigin = hasMemory
    ? Number((pasteBeat - (clipboard.memoryOffsetBeats ?? 0)).toFixed(6))
    : undefined;

  const pastedClip: MidiClipData = {
    id: pastedClipId,
    name: clipboard.name,
    startBeat: pasteBeat,
    durationBeats,
    color: clipboard.color ?? targetTrack.color,
    ...(hasMemory
      ? {
          memoryOriginBeat: restoredMemoryOrigin,
          memoryDurationBeats: clipboard.memoryDurationBeats,
          archivedNotes: clipboard.archivedNotes!.map((an, idx) => ({
            ...an,
            id: `note_arch_${uidSuffix}_${idx}`,
            ...(an.mpe ? { mpe: cloneOptionalMpe(an.mpe) } : {}),
          })),
        }
      : {}),
  };
  const pastedNotes: MidiNote[] = clipboard.relativeNotes.map((rn, idx) => ({
    ...rn,
    id: `note_paste_${uidSuffix}_${idx}`,
    startBeat: Number((pasteBeat + rn.startBeat).toFixed(6)),
    durationBeats: Math.max(0.0625, rn.durationBeats),
    ...(rn.mpe ? { mpe: cloneOptionalMpe(rn.mpe) } : {}),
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
