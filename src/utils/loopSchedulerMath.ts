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
  sourceDurationBeats?: number;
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
 * resuming mid-clip at `playFromBeat` (including looped/expanded audio clips),
 * clamped cleanly at `loopEndBeat` when looping so long samples stop on loop wrap.
 */
export function computeMidClipPlaybackWindow(
  params: ClipPlaybackWindowParams
): ClipPlaybackWindowResult {
  const {
    clipStartBeat,
    clipDurationBeats,
    sourceDurationBeats,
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

  if (playFromBeat <= clipStartBeat + 1e-4 || playFromBeat >= clipEndBeat - 1e-4) {
    return { shouldPlay: false, offsetSec: 0, playDurationSec: 0 };
  }

  const effectiveLoopActive = isLooping && loopEndBeat > loopStartBeat + 0.05;
  const effectiveEndBeat =
    effectiveLoopActive && playFromBeat < loopEndBeat
      ? Math.min(clipEndBeat, loopEndBeat)
      : clipEndBeat;

  const secPerBeat = 60 / Math.max(20, bpm || 120);
  const trimS = Math.max(0, Math.min(1, trimStart));
  const trimE = Math.max(trimS + 0.0001, Math.min(1, trimEnd));
  const trimStartSec = trimS * Math.max(0, bufferDurationSec);
  const trimEndSec = trimE * Math.max(0, bufferDurationSec);
  const availableTrimmedSec = Math.max(0, trimEndSec - trimStartSec);

  const cycleBeats =
    sourceDurationBeats && sourceDurationBeats > 0.05 && safeDurBeats > sourceDurationBeats + 0.02
      ? sourceDurationBeats
      : safeDurBeats;
  const rawElapsed = playFromBeat - clipStartBeat;
  const cycleIndex = Math.floor((rawElapsed + 1e-6) / cycleBeats);
  const cycleStartBeat = clipStartBeat + cycleIndex * cycleBeats;
  const cycleEndBeat = Math.min(effectiveEndBeat, cycleStartBeat + cycleBeats);

  const remainingBeats = cycleEndBeat - playFromBeat;
  if (remainingBeats <= 1e-4) {
    return { shouldPlay: false, offsetSec: 0, playDurationSec: 0 };
  }

  const beatsElapsedInCycle = Math.max(0, playFromBeat - cycleStartBeat);
  const elapsedSec = beatsElapsedInCycle * secPerBeat;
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

export interface LoopedAudioScheduleSegment {
  cycleIndex: number;
  startBeat: number;
  durationBeats: number;
  offsetSec: number;
  playDurationSec: number;
  isFirstCycle: boolean;
  isLastCycle: boolean;
}

/**
 * Expands a clip into individual loop-cycle trigger segments when `durationBeats > sourceDurationBeats`.
 * Single-cycle clips return exactly 1 segment.
 */
export function computeLoopedAudioScheduleSegments(params: {
  clipStartBeat: number;
  clipDurationBeats: number;
  sourceDurationBeats?: number;
  loopStartBeat: number;
  loopEndBeat: number;
  isLooping: boolean;
  bpm: number;
  bufferDurationSec: number;
  trimStart?: number;
  trimEnd?: number;
}): LoopedAudioScheduleSegment[] {
  const {
    clipStartBeat,
    clipDurationBeats,
    sourceDurationBeats,
    loopStartBeat,
    loopEndBeat,
    isLooping,
    bpm,
    bufferDurationSec,
    trimStart = 0,
    trimEnd = 1,
  } = params;

  const safeDur = Math.max(0.05, clipDurationBeats);
  const cycleBeats =
    sourceDurationBeats && sourceDurationBeats > 0.05 && safeDur > sourceDurationBeats + 0.02
      ? sourceDurationBeats
      : safeDur;

  const trimS = Math.max(0, Math.min(1, trimStart));
  const trimStartSec = trimS * Math.max(0, bufferDurationSec);
  const segCount = Math.max(1, Math.ceil((safeDur - 1e-5) / cycleBeats));
  const segments: LoopedAudioScheduleSegment[] = [];

  for (let i = 0; i < segCount; i++) {
    const startOffset = i * cycleBeats;
    const segDurBeats = Math.min(cycleBeats, safeDur - startOffset);
    if (segDurBeats <= 0.02) break;
    const segStartBeat = Number((clipStartBeat + startOffset).toFixed(6));
    const playDurationSec = computeScheduledClipDurationSec({
      clipStartBeat: segStartBeat,
      clipDurationBeats: segDurBeats,
      loopStartBeat,
      loopEndBeat,
      isLooping,
      bpm,
      bufferDurationSec,
      trimStart,
      trimEnd,
    });
    if (playDurationSec > 0.005) {
      segments.push({
        cycleIndex: i,
        startBeat: segStartBeat,
        durationBeats: Number(segDurBeats.toFixed(6)),
        offsetSec: trimStartSec,
        playDurationSec,
        isFirstCycle: i === 0,
        isLastCycle: i === segCount - 1,
      });
    }
  }

  return segments;
}

