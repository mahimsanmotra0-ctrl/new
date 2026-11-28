/**
 * Pure Clip Warping, Auto-Warp Decision, Warp Marker Timing,
 * Master Dual-Stage Soft Clipper Waveshaper, and True-Peak / LUFS Metering Math
 */

import type {
  AudioClipData,
  MasterLimiterClipperState,
  SoftClipperKnee,
  WarpAlgorithm,
  WarpMarker,
} from '../types/daw';
import type { AutoWarpMode } from './audioDriverSettings';

export const WARP_ALGORITHMS: ReadonlyArray<{ id: WarpAlgorithm; label: string }> = [
  { id: 'transient', label: 'Transient (Drums)' },
  { id: 'tonal', label: 'Tonal (Vocals)' },
  { id: 'complex', label: 'Complex Pro' },
  { id: 'repitch', label: 'Repitch (Vinyl)' },
];

export function evaluateAutoWarpDecision(params: {
  autoWarpMode: AutoWarpMode;
  durationSeconds: number;
  detectedBpm: number;
  confidence: number;
}): { shouldWarpImmediately: boolean; shouldPromptToast: boolean } {
  const { autoWarpMode, durationSeconds, detectedBpm, confidence } = params;
  const estBeats = durationSeconds * ((detectedBpm || 120) / 60);
  const isLongLoop = estBeats >= 8 || durationSeconds >= 3.2; // >2 bars loop threshold

  if (autoWarpMode === 'off') {
    return { shouldWarpImmediately: false, shouldPromptToast: false };
  }
  if (autoWarpMode === 'on') {
    return { shouldWarpImmediately: isLongLoop && confidence >= 0.15, shouldPromptToast: false };
  }
  // 'smart': prompt user subtly when confident long loop is dropped
  return {
    shouldWarpImmediately: false,
    shouldPromptToast: isLongLoop && confidence >= 0.2,
  };
}

/**
 * Computes effective playback rate and detune cents for an audio clip factoring
 * warp algorithm, project BPM, pitch semitones, and fine-tune cents.
 */
export function computeClipPlaybackParams(params: {
  clip: Pick<
    AudioClipData,
    'sourceBpm' | 'detectedBpm' | 'warpToProjectBpm' | 'warpAlgorithm' | 'pitchSemitones' | 'fineTuneCents'
  >;
  projectBpm: number;
}): { playbackRate: number; detuneCents: number; algorithm: WarpAlgorithm } {
  const { clip, projectBpm } = params;
  const algorithm: WarpAlgorithm = clip.warpAlgorithm || 'transient';
  const sourceBpm = clip.sourceBpm || clip.detectedBpm || projectBpm;
  const warpRatio =
    clip.warpToProjectBpm && sourceBpm > 0
      ? Math.max(0.25, Math.min(4.0, (projectBpm || 120) / sourceBpm))
      : 1;

  const userCents = ((clip.pitchSemitones || 0) * 100) + (clip.fineTuneCents || 0);

  if (algorithm === 'repitch') {
    // Repitch changes speed & pitch together naturally like vinyl
    return {
      playbackRate: warpRatio * Math.pow(2, userCents / 1200),
      detuneCents: 0,
      algorithm,
    };
  }

  // In Transient / Tonal / Complex mode, compensate pitch shift from tempo stretch via detune
  // so tempo changes don't unintentionally transpose pitch (real-time WebAudio pitch compensation approximation)
  const stretchCents = warpRatio !== 1 ? -1200 * Math.log2(warpRatio) : 0;
  return {
    playbackRate: warpRatio,
    detuneCents: Math.max(-2400, Math.min(2400, userCents + stretchCents)),
    algorithm,
  };
}

/**
 * Half-time (/2) & Double-time (x2) clip transform helper.
 */
export function scaleClipTempoMultiplier(
  clip: AudioClipData,
  factor: 0.5 | 2
): AudioClipData {
  const baseBpm = clip.sourceBpm || clip.detectedBpm || 120;
  // Doubling clip tempo (x2) plays twice as fast => half the beat duration; Half-time (/2) doubles beat duration
  const nextDuration = Math.max(0.25, Number((clip.durationBeats / factor).toFixed(4)));
  const nextSourceBpm = Number(Math.max(30, Math.min(360, baseBpm / factor)).toFixed(1));
  return {
    ...clip,
    warpToProjectBpm: true,
    sourceBpm: nextSourceBpm,
    durationBeats: nextDuration,
  };
}

/**
 * Inserts or updates a Warp Marker sorted by targetBeat.
 */
export function upsertWarpMarker(
  markers: ReadonlyArray<WarpMarker> | undefined,
  marker: WarpMarker
): WarpMarker[] {
  const existing = (markers || []).filter(
    (m) => m.id !== marker.id && Math.abs(m.targetBeat - marker.targetBeat) > 0.05
  );
  return [...existing, marker].sort((a, b) => a.targetBeat - b.targetBeat);
}

/**
 * Maps a timeline offset beat within a clip to source buffer seconds using Warp Markers if present.
 */
export function mapClipBeatToSourceSec(params: {
  beatOffset: number;
  clipDurationBeats: number;
  sourceDurationSec: number;
  markers?: ReadonlyArray<WarpMarker>;
}): number {
  const { beatOffset, clipDurationBeats, sourceDurationSec, markers } = params;
  const safeDur = Math.max(0.01, sourceDurationSec);
  const safeBeats = Math.max(0.05, clipDurationBeats);
  const clampedBeat = Math.max(0, Math.min(safeBeats, beatOffset));

  if (!markers || markers.length === 0) {
    return (clampedBeat / safeBeats) * safeDur;
  }

  const anchors: WarpMarker[] = [
    { id: '__start', sourceSec: 0, targetBeat: 0 },
    ...[...markers].sort((a, b) => a.targetBeat - b.targetBeat),
    { id: '__end', sourceSec: safeDur, targetBeat: safeBeats },
  ];

  for (let i = 0; i < anchors.length - 1; i++) {
    const a = anchors[i];
    const b = anchors[i + 1];
    if (clampedBeat >= a.targetBeat && clampedBeat <= b.targetBeat) {
      const span = Math.max(1e-5, b.targetBeat - a.targetBeat);
      const t = (clampedBeat - a.targetBeat) / span;
      return Math.max(0, Math.min(safeDur, a.sourceSec + t * (b.sourceSec - a.sourceSec)));
    }
  }
  return safeDur;
}

/**
 * Converts decibels to linear amplitude safely.
 */
export function dbToLinear(db: number): number {
  return Math.pow(10, db / 20);
}

export function linearToDb(amp: number): number {
  if (!Number.isFinite(amp) || amp <= 1e-6) return -96;
  return 20 * Math.log10(amp);
}

/**
 * Builds Stage 1 Analog Soft Clipper WaveShaper transfer curve.
 */
export function buildSoftClipperCurve(params: {
  knee: SoftClipperKnee;
  thresholdDb: number;
  driveDb: number;
  harmonicsPct: number;
  samples?: number;
}): Float32Array {
  const {
    knee,
    thresholdDb,
    driveDb,
    harmonicsPct,
    samples = 1024,
  } = params;
  const curve = new Float32Array(samples);
  const driveGain = dbToLinear(Math.max(0, Math.min(24, driveDb)));
  const threshLin = Math.max(0.08, Math.min(1.0, dbToLinear(thresholdDb)));
  const evenHarm = (Math.max(0, Math.min(100, harmonicsPct)) / 100) * 0.14;

  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    const driven = x * driveGain + evenHarm * (x * x) * (driveGain * 0.5);
    let y = driven;

    if (knee === 'hard_clip') {
      y = Math.max(-threshLin, Math.min(threshLin, driven));
    } else if (knee === 'medium_punch') {
      const norm = driven / threshLin;
      y = threshLin * (norm / Math.pow(1 + Math.pow(Math.abs(norm), 3), 1 / 3));
    } else {
      // soft_analog smooth tanh knee
      y = threshLin * Math.tanh(driven / threshLin);
    }

    curve[i] = Math.max(-1, Math.min(1, y));
  }
  return curve;
}

/**
 * Applies Stage 2 Auto-Safety Clamp + Ceiling check cleanly for PCM / metering evaluation.
 */
export function evaluateMasterDynamicsSnapshot(params: {
  inputPeakLinear: number;
  inputRmsLinear: number;
  dynamics: MasterLimiterClipperState;
}): {
  gainReductionDb: number;
  outputPeakDbTP: number;
  shortTermLufs: number;
  safetyClamped: boolean;
} {
  const { inputPeakLinear, inputRmsLinear, dynamics } = params;
  const driveDb =
    (dynamics.softClipEnabled ? Math.max(0, dynamics.softClipDriveDb) * 0.5 : 0) +
    (dynamics.limiterEnabled ? Math.max(0, dynamics.limiterDriveDb) : 0);

  const drivenPeakDb = linearToDb(Math.max(1e-5, inputPeakLinear)) + driveDb;
  const ceilingDb = dynamics.limiterEnabled ? Math.min(0, dynamics.limiterCeilingDb) : 0;
  const rawGrDb = dynamics.limiterEnabled ? Math.max(0, drivenPeakDb - ceilingDb) : 0;
  const gainReductionDb = Number(Math.min(36, rawGrDb).toFixed(2));

  let outputPeakDbTP = dynamics.limiterEnabled
    ? Math.min(ceilingDb, drivenPeakDb)
    : drivenPeakDb;

  let safetyClamped = false;
  if (dynamics.autoSafetyClamp && outputPeakDbTP > -0.1) {
    outputPeakDbTP = -0.1;
    safetyClamped = true;
  }

  // Approximate K-weighted loudness offset (-0.691 dB AES reference offset)
  const effectiveRmsDb = linearToDb(Math.max(1e-5, inputRmsLinear)) + driveDb - gainReductionDb * 0.45 - 0.691;
  const shortTermLufs = Number(Math.max(-70, Math.min(0, effectiveRmsDb)).toFixed(1));

  return {
    gainReductionDb,
    outputPeakDbTP: Number(outputPeakDbTP.toFixed(2)),
    shortTermLufs,
    safetyClamped,
  };
}
