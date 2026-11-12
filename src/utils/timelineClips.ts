import { AudioClipData, GridDivision, MidiClipData, MidiNote, Track } from '../types/daw';

const EPS = 1e-4;

export function getGridStepBeats(division: GridDivision, pixelsPerBar: number = 84): number {
  switch (division) {
    case '1bar':
      return 4;
    case '1/2':
      return 2;
    case '1/4':
      return 1;
    case '1/8':
      return 0.5;
    case '1/16':
      return 0.25;
    case '1/32':
      return 0.125;
    case 'adaptive':
    default:
      if (pixelsPerBar < 52) return 4;
      if (pixelsPerBar < 84) return 1;
      if (pixelsPerBar < 150) return 0.5;
      return 0.25;
  }
}

export function getGridSubdivisionsPerBar(division: GridDivision, pixelsPerBar: number = 84): number {
  const stepBeats = getGridStepBeats(division, pixelsPerBar);
  return Math.max(1, Math.round(4 / stepBeats));
}

export function snapBeatToGrid(beat: number, stepBeats: number): number {
  if (stepBeats <= 0) return Math.max(0, beat);
  return Math.max(0, Math.round(beat / stepBeats) * stepBeats);
}

export function getTrackAudioClips(track: Track): AudioClipData[] {
  if (Array.isArray(track.audioClips)) {
    return track.audioClips;
  }
  if (track.audioClip) {
    return [track.audioClip];
  }
  return [];
}

export function getTrackMidiClips(track: Track): MidiClipData[] {
  if (Array.isArray(track.midiClips)) {
    return track.midiClips;
  }
  if (track.type === 'midi' || (track.notes && track.notes.length > 0)) {
    const start = track.clipStartBeat ?? 0;
    const maxNoteEnd =
      track.notes && track.notes.length > 0
        ? Math.max(...track.notes.map((n) => n.startBeat + n.durationBeats))
        : 0;
    const dur = Math.max(track.clipDurationBeats ?? 16, maxNoteEnd - start);
    return [
      {
        id: `mclip_${track.id}`,
        name: track.name,
        startBeat: start,
        durationBeats: Math.max(1, dur),
        color: track.color,
      },
    ];
  }
  return [];
}

export function buildAudioClipUpdates(clips: AudioClipData[]): Partial<Track> {
  return {
    audioClips: clips,
    audioClip: clips[0],
  };
}

export function slicePeaksRange(peaks: number[] | undefined, normStart: number, normEnd: number): number[] {
  if (!peaks || peaks.length === 0) return [];
  const startIdx = Math.max(0, Math.floor(normStart * peaks.length));
  const endIdx = Math.min(peaks.length, Math.ceil(normEnd * peaks.length));
  if (endIdx <= startIdx) {
    const idx = Math.min(peaks.length - 1, Math.max(0, startIdx));
    return [peaks[idx], peaks[idx], peaks[idx], peaks[idx]];
  }
  const sliced = peaks.slice(startIdx, endIdx);
  if (sliced.length >= 4) return sliced;
  // Upsample short slice slightly for clean visual rendering
  const out: number[] = [];
  for (let i = 0; i < 8; i++) {
    const pos = (i / 7) * (sliced.length - 1);
    const lo = Math.floor(pos);
    const hi = Math.min(sliced.length - 1, Math.ceil(pos));
    const frac = pos - lo;
    out.push(sliced[lo] * (1 - frac) + sliced[hi] * frac);
  }
  return out;
}

export interface AudioSliceResult {
  leftRemainder?: AudioClipData;
  extracted: AudioClipData;
  rightRemainder?: AudioClipData;
}

export function sliceAudioClipRange(
  clip: AudioClipData,
  rawSelStart: number,
  rawSelEnd: number,
  newClipId: string = `clip_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
): AudioSliceResult | null {
  const clipStart = clip.startBeat;
  const clipDur = Math.max(0.125, clip.durationBeats);
  const clipEnd = clipStart + clipDur;

  const selStart = Math.max(clipStart, Math.min(rawSelStart, rawSelEnd));
  const selEnd = Math.min(clipEnd, Math.max(rawSelStart, rawSelEnd));
  if (selEnd - selStart < 0.05) return null;

  const baseTrimStart = clip.trimStart ?? 0;
  const baseTrimEnd = clip.trimEnd ?? 1;
  const trimSpan = Math.max(0.001, baseTrimEnd - baseTrimStart);

  const fracStart = (selStart - clipStart) / clipDur;
  const fracEnd = (selEnd - clipStart) / clipDur;

  const extTrimStart = baseTrimStart + fracStart * trimSpan;
  const extTrimEnd = baseTrimStart + fracEnd * trimSpan;

  const extracted: AudioClipData = {
    ...clip,
    id: newClipId,
    startBeat: selStart,
    durationBeats: selEnd - selStart,
    trimStart: extTrimStart,
    trimEnd: extTrimEnd,
    peaks: slicePeaksRange(clip.peaks, fracStart, fracEnd),
  };

  let leftRemainder: AudioClipData | undefined;
  if (selStart - clipStart > EPS) {
    leftRemainder = {
      ...clip,
      id: `${clip.id}_L_${Math.random().toString(36).slice(2, 5)}`,
      startBeat: clipStart,
      durationBeats: selStart - clipStart,
      trimStart: baseTrimStart,
      trimEnd: extTrimStart,
      peaks: slicePeaksRange(clip.peaks, 0, fracStart),
    };
  }

  let rightRemainder: AudioClipData | undefined;
  if (clipEnd - selEnd > EPS) {
    rightRemainder = {
      ...clip,
      id: `${clip.id}_R_${Math.random().toString(36).slice(2, 5)}`,
      startBeat: selEnd,
      durationBeats: clipEnd - selEnd,
      trimStart: extTrimEnd,
      trimEnd: baseTrimEnd,
      peaks: slicePeaksRange(clip.peaks, fracEnd, 1),
    };
  }

  return { leftRemainder, extracted, rightRemainder };
}

export interface MidiSliceResult {
  leftClip?: MidiClipData;
  extractedClip: MidiClipData;
  rightClip?: MidiClipData;
  extractedNotes: MidiNote[];
  remainingNotes: MidiNote[];
}

export function sliceMidiClipAndNotes(
  clip: MidiClipData,
  allNotes: MidiNote[],
  rawSelStart: number,
  rawSelEnd: number,
  newClipId: string = `mclip_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
): MidiSliceResult | null {
  const clipStart = clip.startBeat;
  const clipDur = Math.max(0.125, clip.durationBeats);
  const clipEnd = clipStart + clipDur;

  const selStart = Math.max(clipStart, Math.min(rawSelStart, rawSelEnd));
  const selEnd = Math.min(clipEnd, Math.max(rawSelStart, rawSelEnd));
  if (selEnd - selStart < 0.05) return null;

  const leftClip: MidiClipData | undefined =
    selStart - clipStart > EPS
      ? {
          ...clip,
          id: `${clip.id}_L_${Math.random().toString(36).slice(2, 5)}`,
          startBeat: clipStart,
          durationBeats: selStart - clipStart,
        }
      : undefined;

  const extractedClip: MidiClipData = {
    ...clip,
    id: newClipId,
    startBeat: selStart,
    durationBeats: selEnd - selStart,
  };

  const rightClip: MidiClipData | undefined =
    clipEnd - selEnd > EPS
      ? {
          ...clip,
          id: `${clip.id}_R_${Math.random().toString(36).slice(2, 5)}`,
          startBeat: selEnd,
          durationBeats: clipEnd - selEnd,
        }
      : undefined;

  const extractedNotes: MidiNote[] = [];
  const remainingNotes: MidiNote[] = [];

  for (const n of allNotes) {
    const nStart = n.startBeat;
    const nEnd = n.startBeat + n.durationBeats;

    // Completely outside this clip or outside [selStart, selEnd]
    if (nEnd <= selStart + EPS || nStart >= selEnd - EPS) {
      remainingNotes.push(n);
      continue;
    }

    // Before selStart part (if note started before selStart)
    if (nStart < selStart - EPS) {
      remainingNotes.push({
        ...n,
        id: `${n.id}_L`,
        durationBeats: Math.max(0.0625, selStart - nStart),
      });
    }

    // Inside [selStart, selEnd] part
    const innerStart = Math.max(nStart, selStart);
    const innerEnd = Math.min(nEnd, selEnd);
    if (innerEnd - innerStart > EPS) {
      extractedNotes.push({
        ...n,
        id: `${n.id}_ext_${Math.random().toString(36).slice(2, 5)}`,
        startBeat: innerStart,
        durationBeats: Math.max(0.0625, innerEnd - innerStart),
      });
    }

    // After selEnd part (if note extended past selEnd)
    if (nEnd > selEnd + EPS) {
      remainingNotes.push({
        ...n,
        id: `${n.id}_R`,
        startBeat: selEnd,
        durationBeats: Math.max(0.0625, nEnd - selEnd),
      });
    }
  }

  return {
    leftClip,
    extractedClip,
    rightClip,
    extractedNotes,
    remainingNotes,
  };
}

export function getNotesInClip(notes: MidiNote[], clip: MidiClipData): MidiNote[] {
  const clipStart = clip.startBeat;
  const clipEnd = clip.startBeat + clip.durationBeats;
  return notes.filter((n) => n.startBeat >= clipStart - EPS && n.startBeat < clipEnd - EPS);
}

export function moveMidiClipWithNotes(
  clip: MidiClipData,
  sourceNotes: MidiNote[],
  targetStartBeat: number
): {
  updatedClip: MidiClipData;
  movedNotes: MidiNote[];
  remainingNotes: MidiNote[];
} {
  const safeTargetStart = Math.max(0, targetStartBeat);
  const delta = safeTargetStart - clip.startBeat;
  const clipStart = clip.startBeat;
  const clipEnd = clip.startBeat + clip.durationBeats;

  const movedNotes: MidiNote[] = [];
  const remainingNotes: MidiNote[] = [];

  for (const n of sourceNotes) {
    if (n.startBeat >= clipStart - EPS && n.startBeat < clipEnd - EPS) {
      movedNotes.push({
        ...n,
        startBeat: Math.max(0, n.startBeat + delta),
      });
    } else {
      remainingNotes.push(n);
    }
  }

  return {
    updatedClip: {
      ...clip,
      startBeat: safeTargetStart,
    },
    movedNotes,
    remainingNotes,
  };
}

export function ensureTrackMidiClipCoversNote(track: Track, note: MidiNote): MidiClipData[] {
  const existing = getTrackMidiClips(track);
  const noteEnd = note.startBeat + note.durationBeats;
  if (existing.length === 0) {
    const start = Math.floor(note.startBeat / 4) * 4;
    const end = Math.max(start + 16, Math.ceil(noteEnd / 4) * 4);
    return [
      {
        id: `mclip_${track.id}_${Date.now()}`,
        name: track.name,
        startBeat: start,
        durationBeats: end - start,
        color: track.color,
      },
    ];
  }

  const covering = existing.find(
    (c) => note.startBeat >= c.startBeat - EPS && note.startBeat < c.startBeat + c.durationBeats - EPS
  );
  if (covering) {
    if (noteEnd > covering.startBeat + covering.durationBeats) {
      return existing.map((c) =>
        c.id === covering.id
          ? { ...c, durationBeats: Math.ceil((noteEnd - c.startBeat) / 4) * 4 }
          : c
      );
    }
    return existing;
  }

  // Extend closest clip before the note or create a new clip
  const prevClip = [...existing]
    .filter((c) => c.startBeat <= note.startBeat)
    .sort((a, b) => b.startBeat - a.startBeat)[0];
  if (prevClip) {
    const newDur = Math.max(prevClip.durationBeats, Math.ceil((noteEnd - prevClip.startBeat) / 4) * 4);
    return existing.map((c) => (c.id === prevClip.id ? { ...c, durationBeats: newDur } : c));
  }

  const start = Math.floor(note.startBeat / 4) * 4;
  return [
    ...existing,
    {
      id: `mclip_${Date.now()}`,
      name: track.name,
      startBeat: start,
      durationBeats: Math.max(4, Math.ceil((noteEnd - start) / 4) * 4),
      color: track.color,
    },
  ];
}
