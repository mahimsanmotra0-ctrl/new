/**
 * Pure PCM Tempo / BPM Detection & Clip Warping Calculations
 * - Onset energy-flux envelope extraction
 * - Autocorrelation beat-periodicity estimator + octave folding into [70..175] BPM
 * - Warp playback rate and beat-duration scaling helpers
 */

import type { AudioClipData, Track } from '../types/daw';
import { buildAudioClipUpdates, getTrackAudioClips } from './timelineClips';

export interface BpmDetectionResult {
  bpm: number;
  rawLagBpm: number;
  confidence: number; // 0 to 1
  reliable: boolean;
}

export function foldTempoIntoMusicalRange(
  rawBpm: number,
  minBpm: number = 70,
  maxBpm: number = 175
): number {
  if (!Number.isFinite(rawBpm) || rawBpm <= 0) return 120;
  let bpm = rawBpm;
  let guard = 0;
  while (bpm < minBpm && guard < 6) {
    bpm *= 2;
    guard++;
  }
  while (bpm > maxBpm && guard < 12) {
    bpm *= 0.5;
    guard++;
  }
  return Number(Math.max(40, Math.min(240, bpm)).toFixed(1));
}

export function computeOnsetEnvelope(
  monoSamples: Float32Array,
  sampleRate: number,
  hopSize: number = 256,
  frameSize: number = 512
): { envelope: Float32Array; envSampleRate: number } {
  const safeSr = Math.max(8000, sampleRate || 44100);
  const safeHop = Math.max(64, hopSize);
  const safeFrame = Math.max(safeHop, frameSize);

  if (monoSamples.length < safeFrame) {
    return { envelope: new Float32Array(0), envSampleRate: safeSr / safeHop };
  }

  const numFrames = Math.floor((monoSamples.length - safeFrame) / safeHop) + 1;
  const energies = new Float32Array(numFrames);
  let maxEnergy = 0;

  for (let f = 0; f < numFrames; f++) {
    const start = f * safeHop;
    let sumSq = 0;
    for (let i = 0; i < safeFrame; i++) {
      const s = monoSamples[start + i];
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / safeFrame);
    energies[f] = rms;
    if (rms > maxEnergy) maxEnergy = rms;
  }

  const envelope = new Float32Array(numFrames);
  if (maxEnergy < 1e-5) {
    return { envelope, envSampleRate: safeSr / safeHop };
  }

  // Half-wave rectified onset flux (positive energy increases)
  let maxFlux = 0;
  for (let f = 1; f < numFrames; f++) {
    const diff = energies[f] - energies[f - 1] * 0.85;
    const flux = diff > 0 ? diff : 0;
    envelope[f] = flux;
    if (flux > maxFlux) maxFlux = flux;
  }

  if (maxFlux > 1e-6) {
    // Normalize & sharpen peaks slightly while preserving periodic structure
    const inv = 1 / maxFlux;
    for (let f = 0; f < numFrames; f++) {
      envelope[f] = Math.pow(envelope[f] * inv, 1.15);
    }
  }

  return { envelope, envSampleRate: safeSr / safeHop };
}

/**
 * Estimates tempo (BPM) from PCM channels using onset flux + autocorrelation lag scoring.
 */
export function detectBpmFromPcmChannels(
  channels: ReadonlyArray<Float32Array>,
  sampleRate: number,
  options?: { maxAnalysisSeconds?: number; minBpm?: number; maxBpm?: number }
): BpmDetectionResult {
  const safeSr = Math.max(8000, sampleRate || 44100);
  if (!channels || channels.length === 0 || channels[0].length < safeSr * 0.4) {
    return { bpm: 120, rawLagBpm: 120, confidence: 0, reliable: false };
  }

  const maxSec = options?.maxAnalysisSeconds ?? 30;
  const maxSamples = Math.min(channels[0].length, Math.floor(safeSr * maxSec));
  const mono = new Float32Array(maxSamples);

  if (channels.length >= 2) {
    const chL = channels[0];
    const chR = channels[1];
    for (let i = 0; i < maxSamples; i++) {
      mono[i] = 0.5 * (chL[i] + chR[i]);
    }
  } else {
    mono.set(channels[0].subarray(0, maxSamples));
  }

  // Dynamic hop size around ~5.8ms at 44.1kHz -> consistent ~172 Hz envelope rate
  const hopSize = Math.max(128, Math.round(safeSr / 172));
  const frameSize = hopSize * 2;
  const { envelope, envSampleRate } = computeOnsetEnvelope(mono, safeSr, hopSize, frameSize);

  if (envelope.length < 32) {
    return { bpm: 120, rawLagBpm: 120, confidence: 0, reliable: false };
  }

  let envEnergy = 0;
  for (let i = 0; i < envelope.length; i++) {
    envEnergy += envelope[i];
  }
  if (envEnergy < 0.05) {
    return { bpm: 120, rawLagBpm: 120, confidence: 0, reliable: false };
  }

  // Evaluate autocorrelation over candidate BPM range 50..210 BPM (step 0.5 BPM)
  const candidates: Array<{ bpm: number; score: number }> = [];
  const N = envelope.length;

  const evalLag = (lagFloat: number): number => {
    const lag = Math.round(lagFloat);
    if (lag <= 1 || lag >= N - 2) return 0;
    let sum = 0;
    const count = N - lag;
    for (let i = 0; i < count; i++) {
      sum += envelope[i] * envelope[i + lag];
    }
    return sum / count;
  };

  for (let candBpm = 50; candBpm <= 210; candBpm += 0.5) {
    const lag = (envSampleRate * 60) / candBpm;
    // Fundamental + 2x period (bar/half-beat reinforcement) + 0.5x sub-harmonic
    const s1 = evalLag(lag);
    const s2 = evalLag(lag * 2);
    const sHalf = evalLag(lag * 0.5);
    // Slight preference prior toward musical pocket 90..150 BPM prevents 200 BPM harmonic traps
    const pocketWeight = candBpm >= 75 && candBpm <= 165 ? 1.08 : 0.96;
    const combined = (s1 * 0.65 + s2 * 0.25 + sHalf * 0.1) * pocketWeight;
    candidates.push({ bpm: candBpm, score: combined });
  }

  if (candidates.length === 0) {
    return { bpm: 120, rawLagBpm: 120, confidence: 0, reliable: false };
  }

  let best = candidates[0];
  const sortedScores = candidates.map((c) => c.score).sort((a, b) => a - b);
  for (const c of candidates) {
    if (c.score > best.score) best = c;
  }

  const medianScore = sortedScores[Math.floor(sortedScores.length * 0.5)] || 0;
  const maxScore = best.score;

  // Parabolic refinement around best +/- 0.5 BPM for sub-BPM precision
  const bestIdx = candidates.findIndex((c) => c.bpm === best.bpm);
  let refinedBpm = best.bpm;
  if (bestIdx > 0 && bestIdx < candidates.length - 1) {
    const yL = candidates[bestIdx - 1].score;
    const yC = candidates[bestIdx].score;
    const yR = candidates[bestIdx + 1].score;
    const denom = 2 * (yL - 2 * yC + yR);
    if (Math.abs(denom) > 1e-9) {
      const delta = Math.max(-0.5, Math.min(0.5, ((yL - yR) / denom) * 0.5));
      refinedBpm = best.bpm + delta;
    }
  }

  const rawLagBpm = Number(refinedBpm.toFixed(1));
  const foldedBpm = foldTempoIntoMusicalRange(
    rawLagBpm,
    options?.minBpm ?? 70,
    options?.maxBpm ?? 175
  );

  // Peak prominence confidence metric in [0, 1]
  const prominence = maxScore > 1e-7 ? Math.max(0, (maxScore - medianScore) / maxScore) : 0;
  const confidence = Number(Math.max(0, Math.min(1, prominence * 1.35)).toFixed(2));

  return {
    bpm: foldedBpm,
    rawLagBpm,
    confidence,
    reliable: confidence >= 0.22,
  };
}

export function computeClipWarpPlaybackRate(
  sourceBpm: number | undefined,
  projectBpm: number,
  warpToProjectBpm: boolean | undefined
): number {
  if (!warpToProjectBpm || !sourceBpm || !Number.isFinite(sourceBpm) || sourceBpm <= 0) {
    return 1;
  }
  const safeProject = Math.max(40, Math.min(240, projectBpm || 120));
  return Math.max(0.25, Math.min(4.0, safeProject / sourceBpm));
}

export function computeWarpedClipDurationBeats(params: {
  rawDurationSeconds: number;
  sourceBpm?: number;
  projectBpm: number;
  trimStart?: number;
  trimEnd?: number;
  warpToProjectBpm?: boolean;
}): number {
  const trimStart = Math.max(0, Math.min(0.999, params.trimStart ?? 0));
  const trimEnd = Math.max(trimStart + 0.001, Math.min(1, params.trimEnd ?? 1));
  const activeSeconds = Math.max(0.02, params.rawDurationSeconds * (trimEnd - trimStart));
  const effectiveBpm =
    params.warpToProjectBpm && params.sourceBpm && params.sourceBpm > 0
      ? params.sourceBpm
      : Math.max(40, params.projectBpm || 120);
  return Number(Math.max(0.25, activeSeconds * (effectiveBpm / 60)).toFixed(4));
}

/**
 * Rescales timeline tracks professionally when Project BPM changes from `oldBpm` to `newBpm`:
 * - MIDI clips & notes stay locked to musical beats/bars (playback speed follows BPM).
 * - Warped audio clips (`warpToProjectBpm === true`) stay locked to musical beats/bars and
 *   preserve their anchor `sourceBpm` so real-time time-stretching tracks the new tempo.
 * - Unwarped audio clips (`!warpToProjectBpm`) keep their exact real-time duration in seconds,
 *   so their visual & scheduled beat lengths (`durationBeats`, `sourceDurationBeats`, and fades)
 *   grow or shrink proportionally against the musical grid with zero rounding drift when a
 *   decoded buffer duration is known.
 */
export function rescaleTracksForBpmChange(params: {
  tracks: Track[];
  oldBpm: number;
  newBpm: number;
  getAudioBufferDurationSec?: (bufferId: string) => number | undefined;
}): Track[] {
  const prevBpm = Math.max(40, Math.min(240, Number(params.oldBpm) || 120));
  const nextBpm = Math.max(40, Math.min(240, Number(params.newBpm) || 120));
  if (!Array.isArray(params.tracks) || Math.abs(prevBpm - nextBpm) < 1e-4) {
    return params.tracks;
  }

  const ratio = nextBpm / prevBpm;
  let anyTrackChanged = false;

  const nextTracks = params.tracks.map((track) => {
    const existingClips = getTrackAudioClips(track);
    if (existingClips.length === 0) return track;

    let clipChanged = false;
    const nextClips: AudioClipData[] = existingClips.map((clip) => {
      if (clip.warpToProjectBpm) {
        if (clip.sourceBpm && clip.sourceBpm > 0) {
          return clip;
        }
        clipChanged = true;
        return {
          ...clip,
          sourceBpm: clip.detectedBpm || prevBpm,
        };
      }

      const oldDur = Math.max(0.05, clip.durationBeats || 4);
      const rawSecFromEngine = clip.bufferId
        ? params.getAudioBufferDurationSec?.(clip.bufferId)
        : undefined;
      const rawSecFromTrack =
        track.sampleBufferId === clip.bufferId ? track.sampleDurationSeconds : undefined;
      const rawSec =
        rawSecFromEngine && rawSecFromEngine > 0
          ? rawSecFromEngine
          : rawSecFromTrack && rawSecFromTrack > 0
          ? rawSecFromTrack
          : undefined;

      const trimStart = Math.max(0, Math.min(0.999, clip.trimStart ?? 0));
      const trimEnd = Math.max(trimStart + 0.001, Math.min(1, clip.trimEnd ?? 1));
      const trimSpan = Math.max(0.02, trimEnd - trimStart);

      const isLooped =
        Boolean(clip.sourceDurationBeats) &&
        (clip.sourceDurationBeats as number) > 0.05 &&
        oldDur > (clip.sourceDurationBeats as number) + 0.02;

      let nextDur: number;
      let nextSourceDur: number | undefined = clip.sourceDurationBeats;

      if (isLooped && clip.sourceDurationBeats) {
        const loopCycles = oldDur / clip.sourceDurationBeats;
        const cycleBeats =
          rawSec !== undefined
            ? Math.max(0.05, rawSec * trimSpan * (nextBpm / 60))
            : Math.max(0.05, clip.sourceDurationBeats * ratio);
        nextSourceDur = Number(cycleBeats.toFixed(4));
        nextDur = Math.max(0.05, Number((cycleBeats * loopCycles).toFixed(4)));
      } else {
        const computedDur =
          rawSec !== undefined
            ? Math.max(0.05, rawSec * trimSpan * (nextBpm / 60))
            : Math.max(0.05, oldDur * ratio);
        nextDur = Number(computedDur.toFixed(4));
        if (clip.sourceDurationBeats && clip.sourceDurationBeats > 0.05) {
          nextSourceDur = nextDur;
        }
      }

      const fadeScale = nextDur / oldDur;
      const nextFadeIn =
        clip.fadeInBeats && clip.fadeInBeats > 0
          ? Number(Math.min(nextDur * 0.98, clip.fadeInBeats * fadeScale).toFixed(4))
          : clip.fadeInBeats;
      const nextFadeOut =
        clip.fadeOutBeats && clip.fadeOutBeats > 0
          ? Number(Math.min(nextDur * 0.98, clip.fadeOutBeats * fadeScale).toFixed(4))
          : clip.fadeOutBeats;

      if (
        Math.abs(nextDur - oldDur) < 1e-5 &&
        nextSourceDur === clip.sourceDurationBeats &&
        nextFadeIn === clip.fadeInBeats &&
        nextFadeOut === clip.fadeOutBeats
      ) {
        return clip;
      }

      clipChanged = true;
      return {
        ...clip,
        durationBeats: nextDur,
        ...(nextSourceDur !== undefined ? { sourceDurationBeats: nextSourceDur } : {}),
        ...(nextFadeIn !== undefined ? { fadeInBeats: nextFadeIn } : {}),
        ...(nextFadeOut !== undefined ? { fadeOutBeats: nextFadeOut } : {}),
      };
    });

    if (!clipChanged) return track;
    anyTrackChanged = true;
    return {
      ...track,
      ...buildAudioClipUpdates(nextClips),
    };
  });

  return anyTrackChanged ? nextTracks : params.tracks;
}

