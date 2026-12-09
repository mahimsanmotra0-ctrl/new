/**
 * Pure helpers for rendered track/clip waveforms so offline-rendered clips match
 * freshly loaded audio files in peak resolution, headroom, and metadata.
 */

import type { AudioClipData } from '../types/daw';

export function computeAdaptivePeakBinCount(durationSeconds: number): number {
  const safeDur = Number.isFinite(durationSeconds) && durationSeconds > 0 ? durationSeconds : 0;
  return Math.min(8192, Math.max(512, Math.ceil(safeDur * 24)));
}

export function extractStereoPeaksFromChannels(
  channels: ReadonlyArray<Float32Array>,
  numPoints: number = 512
): number[] {
  if (!channels || channels.length === 0 || !channels[0] || channels[0].length === 0) {
    return new Array(Math.max(1, numPoints)).fill(0);
  }
  const safePoints = Math.max(1, Math.floor(numPoints));
  const len = channels[0].length;
  const step = Math.max(1, Math.ceil(len / safePoints));
  const peaks: number[] = new Array(safePoints);

  for (let i = 0; i < safePoints; i++) {
    const start = Math.floor((i * len) / safePoints);
    const end = Math.min(len, Math.max(start + 1, Math.floor(((i + 1) * len) / safePoints)));
    let max = 0;
    for (let c = 0; c < channels.length; c++) {
      const ch = channels[c];
      if (!ch) continue;
      for (let j = start; j < end; j += step > 2048 ? Math.floor(step / 2048) : 1) {
        const val = Math.abs(ch[j]);
        if (val > max) max = val;
      }
      // Guarantee end-of-window sample check if strided
      if (step > 2048 && end > start) {
        const tailVal = Math.abs(ch[end - 1]);
        if (tailVal > max) max = tailVal;
      }
    }
    peaks[i] = Math.round(max * 10000) / 10000;
  }

  return peaks;
}

export function computeRenderNormalizationGain(
  channels: ReadonlyArray<Float32Array>,
  options?: { isSynthesized?: boolean }
): number {
  if (!channels || channels.length === 0) return 1;
  let peak = 0;
  for (let c = 0; c < channels.length; c++) {
    const ch = channels[c];
    if (!ch) continue;
    for (let i = 0; i < ch.length; i++) {
      const v = Math.abs(ch[i]);
      if (v > peak) peak = v;
    }
  }
  if (peak <= 1e-4) return 1;
  if (peak > 0.98) {
    return 0.96 / peak;
  }
  if (options?.isSynthesized && peak < 0.78) {
    return Math.min(3.2, 0.84 / peak);
  }
  return 1;
}

export function applyGainToChannelsInPlace(
  channels: ReadonlyArray<Float32Array>,
  gain: number
): void {
  if (!Number.isFinite(gain) || Math.abs(gain - 1) < 1e-4) return;
  for (let c = 0; c < channels.length; c++) {
    const ch = channels[c];
    if (!ch) continue;
    for (let i = 0; i < ch.length; i++) {
      const scaled = ch[i] * gain;
      ch[i] = scaled > 0.995 ? 0.995 : scaled < -0.995 ? -0.995 : scaled;
    }
  }
}

export interface BuildRenderedClipParams {
  id?: string;
  name: string;
  bufferId: string;
  startBeat: number;
  durationBeats: number;
  peaks: number[];
  projectBpm: number;
  detectedBpm?: number;
  bpmConfidence?: number;
}

export function buildRenderedAudioClipData(params: BuildRenderedClipParams): AudioClipData {
  const safeDur = Math.max(0.05, params.durationBeats || 4);
  const safeStart = Math.max(0, params.startBeat || 0);
  const resolvedBpm =
    params.detectedBpm && params.detectedBpm > 0
      ? params.detectedBpm
      : Math.max(40, Math.min(240, Math.round(params.projectBpm || 120)));

  return {
    id:
      params.id ||
      `clip_rendered_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: params.name,
    bufferId: params.bufferId,
    startBeat: safeStart,
    durationBeats: safeDur,
    sourceDurationBeats: safeDur,
    peaks: params.peaks,
    sourcePeaks: params.peaks,
    trimStart: 0,
    trimEnd: 1,
    volume: 1,
    pitchSemitones: 0,
    reverse: false,
    detectedBpm: resolvedBpm,
    sourceBpm: resolvedBpm,
    bpmConfidence: params.bpmConfidence ?? 0.92,
    warpToProjectBpm: false,
  };
}
