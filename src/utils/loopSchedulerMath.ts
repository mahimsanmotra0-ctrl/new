/**
 * Pure scheduling & loop boundary math used by AudioEngine to eliminate
 * loop/seek double-triggering, stutter, and cross-iteration buffer bleed.
 */

export function computeNext16thStepIndex(playBeat: number): number {
  const safeBeat = Math.max(0, Number.isFinite(playBeat) ? playBeat : 0);
  const exact16th = safeBeat * 4;
  const rounded = Math.round(exact16th);
  if (Math.abs(exact16th - rounded) < 1e-4) {
    return rounded;
  }
  return Math.ceil(exact16th);
}

export interface ClipPlaybackWindowParams {
  clipStartBeat: number;
  clipDurationBeats: number;
  playFromBeat: number;
  loopStartBeat: number;
  loopEndBeat: number;
  isLooping: boolean;
  bpm: number;
  bufferDurationSec: number;
  trimStart?: number;
  trimEnd?: number;
}

export interface ClipPlaybackWindowResult {
  shouldPlay: boolean;
  offsetSec: number;
  playDurationSec: number;
}

/**
 * Computes exact source offset & capped playback duration for an audio clip
 * resuming mid-clip at `playFromBeat`, clamped cleanly at `loopEndBeat` when looping
 * so long samples stop on loop wrap instead of overlapping the next iteration.
 */
export function computeMidClipPlaybackWindow(
  params: ClipPlaybackWindowParams
): ClipPlaybackWindowResult {
  const {
    clipStartBeat,
    clipDurationBeats,
    playFromBeat,
    loopStartBeat,
    loopEndBeat,
    isLooping,
    bpm,
    bufferDurationSec,
    trimStart = 0,
    trimEnd = 1,
  } = params;

  const safeDurBeats = Math.max(0.05, clipDurationBeats);
  const clipEndBeat = clipStartBeat + safeDurBeats;

  // Must strictly span across `playFromBeat` (start <= playFromBeat < end)
  // Exception: if exact on clipStartBeat, step scheduler plays it unless already strictly > clipStart
  if (playFromBeat <= clipStartBeat + 1e-4 || playFromBeat >= clipEndBeat - 1e-4) {
    return { shouldPlay: false, offsetSec: 0, playDurationSec: 0 };
  }

  const effectiveLoopActive = isLooping && loopEndBeat > loopStartBeat + 0.05;
  const effectiveEndBeat =
    effectiveLoopActive && playFromBeat < loopEndBeat
      ? Math.min(clipEndBeat, loopEndBeat)
      : clipEndBeat;

  const remainingBeats = effectiveEndBeat - playFromBeat;
  if (remainingBeats <= 1e-4) {
    return { shouldPlay: false, offsetSec: 0, playDurationSec: 0 };
  }

  const secPerBeat = 60 / Math.max(20, bpm || 120);
  const trimS = Math.max(0, Math.min(1, trimStart));
  const trimE = Math.max(trimS + 0.0001, Math.min(1, trimEnd));
  const trimStartSec = trimS * Math.max(0, bufferDurationSec);
  const trimEndSec = trimE * Math.max(0, bufferDurationSec);
  const availableTrimmedSec = Math.max(0, trimEndSec - trimStartSec);

  const beatsElapsedInClip = playFromBeat - clipStartBeat;
  const elapsedSec = beatsElapsedInClip * secPerBeat;
  const offsetSec = trimStartSec + elapsedSec;
  if (offsetSec >= trimEndSec - 0.001) {
    return { shouldPlay: false, offsetSec: 0, playDurationSec: 0 };
  }

  const cappedByTimeline = remainingBeats * secPerBeat;
  const remainingTrimmedSec = Math.max(0, availableTrimmedSec - elapsedSec);
  const playDurationSec = Math.min(cappedByTimeline, remainingTrimmedSec);

  if (playDurationSec <= 0.005) {
    return { shouldPlay: false, offsetSec: 0, playDurationSec: 0 };
  }

  return {
    shouldPlay: true,
    offsetSec,
    playDurationSec,
  };
}

/**
 * Computes capped duration for a clip triggered cleanly at `clipStartBeat` inside the
 * lookahead scheduler when loop mode is enabled so it stops cleanly at `loopEndBeat`.
 */
export function computeScheduledClipDurationSec(params: {
  clipStartBeat: number;
  clipDurationBeats: number;
  loopStartBeat: number;
  loopEndBeat: number;
  isLooping: boolean;
  bpm: number;
  bufferDurationSec: number;
  trimStart?: number;
  trimEnd?: number;
}): number {
  const {
    clipStartBeat,
    clipDurationBeats,
    loopStartBeat,
    loopEndBeat,
    isLooping,
    bpm,
    bufferDurationSec,
    trimStart = 0,
    trimEnd = 1,
  } = params;

  const secPerBeat = 60 / Math.max(20, bpm || 120);
  const clipDurBeats = Math.max(0.05, clipDurationBeats);
  const clipEndBeat = clipStartBeat + clipDurBeats;

  const effectiveLoopActive = isLooping && loopEndBeat > loopStartBeat + 0.05;
  const maxEndBeat =
    effectiveLoopActive && clipStartBeat < loopEndBeat
      ? Math.min(clipEndBeat, loopEndBeat)
      : clipEndBeat;

  const activeBeats = Math.max(0, maxEndBeat - clipStartBeat);
  const timelineSec = activeBeats * secPerBeat;

  const trimS = Math.max(0, Math.min(1, trimStart));
  const trimE = Math.max(trimS + 0.0001, Math.min(1, trimEnd));
  const trimmedSec = (trimE - trimS) * Math.max(0, bufferDurationSec);

  return Math.max(0, Math.min(timelineSec, trimmedSec));
}
