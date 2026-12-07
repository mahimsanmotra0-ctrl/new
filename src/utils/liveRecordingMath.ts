import type { AudioInputChannelMode } from '../types/daw';

export interface LiveRecordedTakeResult {
  channels: Float32Array[];
  sampleRate: number;
  durationSec: number;
  durationBeats: number;
  trimmedLatencySamples: number;
  peakLinear: number;
}

/**
 * Computes exact sample offset to trim from the start of a raw captured buffer
 * to align recorded audio sample-tight against the playback beat.
 */
export function computeLatencyCompensationSamples(
  latencyMs: number,
  sampleRate: number,
  totalCapturedSamples: number
): number {
  if (!Number.isFinite(latencyMs) || latencyMs <= 0) return 0;
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) return 0;
  const rawSamples = Math.round((latencyMs / 1000) * sampleRate);
  // Never trim away the entire take
  const maxSafeTrim = Math.max(0, Math.floor(totalCapturedSamples * 0.35));
  return Math.max(0, Math.min(rawSamples, maxSafeTrim));
}

/**
 * Merges captured Float32 PCM chunks cleanly, applies latency compensation,
 * enforces mono-left / mono-right / stereo routing, applies subtle 4ms cosine de-click
 * edge ramps, and optional auto-gain trim without harsh clipping.
 */
export function finalizeCapturedPcmTake(params: {
  leftChunks: Float32Array[];
  rightChunks: Float32Array[];
  sampleRate: number;
  bpm: number;
  channelMode: AudioInputChannelMode;
  latencyCompensationMs: number;
  inputGainLinear?: number;
  declickMs?: number;
  applySoftSafetyLimiter?: boolean;
}): LiveRecordedTakeResult | null {
  const {
    leftChunks,
    rightChunks,
    sampleRate,
    bpm,
    channelMode,
    latencyCompensationMs,
    inputGainLinear = 1.0,
    declickMs = 4,
    applySoftSafetyLimiter = true,
  } = params;

  const totalFrames = leftChunks.reduce((acc, chunk) => acc + chunk.length, 0);
  if (totalFrames < Math.max(64, Math.floor(sampleRate * 0.03))) {
    return null;
  }

  const rawL = new Float32Array(totalFrames);
  const rawR = new Float32Array(totalFrames);
  let writeOffset = 0;
  for (let i = 0; i < leftChunks.length; i++) {
    const lChunk = leftChunks[i];
    const rChunk = rightChunks[i] && rightChunks[i].length === lChunk.length ? rightChunks[i] : lChunk;
    rawL.set(lChunk, writeOffset);
    rawR.set(rChunk, writeOffset);
    writeOffset += lChunk.length;
  }

  const trimSamples = computeLatencyCompensationSamples(latencyCompensationMs, sampleRate, totalFrames);
  const outLen = Math.max(64, totalFrames - trimSamples);
  const safeGain = Number.isFinite(inputGainLinear) ? Math.max(0.1, Math.min(4.0, inputGainLinear)) : 1.0;

  const applySampleTransform = (src: Float32Array): Float32Array => {
    const out = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) {
      let s = src[i + trimSamples] * safeGain;
      if (applySoftSafetyLimiter && Math.abs(s) > 0.92) {
        // Gentle transparent tanh soft knee near 0 dBFS to preserve transients without harsh digital clips
        const sign = s < 0 ? -1 : 1;
        const over = Math.abs(s) - 0.92;
        s = sign * (0.92 + Math.tanh(over * 4.5) * 0.075);
      }
      out[i] = Math.max(-0.995, Math.min(0.995, s));
    }

    const rampSamples = Math.min(
      Math.floor(outLen * 0.25),
      Math.max(0, Math.round((Math.max(0, declickMs) / 1000) * sampleRate))
    );
    if (rampSamples > 1) {
      for (let i = 0; i < rampSamples; i++) {
        const fadeIn = 0.5 * (1 - Math.cos((Math.PI * i) / (rampSamples - 1)));
        const fadeOut = 0.5 * (1 - Math.cos((Math.PI * i) / (rampSamples - 1)));
        out[i] *= fadeIn;
        out[outLen - 1 - i] *= fadeOut;
      }
    }
    return out;
  };

  let channels: Float32Array[];
  if (channelMode === 'mono-left') {
    const mono = applySampleTransform(rawL);
    channels = [mono, new Float32Array(mono)];
  } else if (channelMode === 'mono-right') {
    const mono = applySampleTransform(rawR);
    channels = [mono, new Float32Array(mono)];
  } else {
    channels = [applySampleTransform(rawL), applySampleTransform(rawR)];
  }

  let peakLinear = 0;
  for (const ch of channels) {
    for (let i = 0; i < ch.length; i += 2) {
      const a = Math.abs(ch[i]);
      if (a > peakLinear) peakLinear = a;
    }
  }

  const durationSec = outLen / sampleRate;
  const safeBpm = Math.max(30, Math.min(300, bpm || 120));
  const durationBeats = Math.max(0.25, durationSec * (safeBpm / 60));

  return {
    channels,
    sampleRate,
    durationSec,
    durationBeats,
    trimmedLatencySamples: trimSamples,
    peakLinear,
  };
}

/**
 * Computes compact, human-readable input button label for Track Controls.
 */
export function formatTrackInputLabel(
  channelMode: AudioInputChannelMode = 'mono-left',
  deviceLabel?: string
): string {
  const chShort =
    channelMode === 'stereo' ? '1/2' : channelMode === 'mono-right' ? 'In 2' : 'In 1';
  if (!deviceLabel) return chShort;
  const clean = deviceLabel
    .replace(/^(Default|Communications)\s*-\s*/i, '')
    .replace(/\(.*?\)/g, '')
    .trim();
  if (!clean) return chShort;
  const firstWord = clean.split(/\s+/)[0] || clean;
  return `${chShort} · ${firstWord.slice(0, 7)}`;
}
