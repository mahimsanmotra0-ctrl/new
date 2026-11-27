import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyMicroFadesInPlace,
  buildCosineFadeCurve,
  clampMicroFadeMs,
  computeCosineFadeGain,
  computeMicroFadeSamples,
  computeMicroFadeSec,
  findNearestZeroCrossingSample,
  snapSplitBeatToZeroCrossing,
} from './audioDeclick';

test('micro-fade duration is clamped within 2..5ms and builds smooth raised-cosine ramps', () => {
  assert.equal(clampMicroFadeMs(0.5), 2);
  assert.equal(clampMicroFadeMs(3.5), 3.5);
  assert.equal(clampMicroFadeMs(12), 5);

  const samples48k = computeMicroFadeSamples(48000, 4);
  assert.equal(samples48k, 192);

  assert.equal(computeMicroFadeSec(1.0, 3.5), 0.0035);
  assert.ok(computeMicroFadeSec(0.008, 4) <= 0.002);

  const fadeIn = buildCosineFadeCurve(64, 'in');
  assert.ok(Math.abs(fadeIn[0] - 0) < 1e-6);
  assert.ok(Math.abs(fadeIn[63] - 1) < 1e-6);
  assert.ok(Math.abs(computeCosineFadeGain(0.5, 'in') - 0.5) < 1e-6);
  assert.ok(Math.abs(computeCosineFadeGain(0, 'out') - 1) < 1e-6);
  assert.ok(Math.abs(computeCosineFadeGain(1, 'out') - 0) < 1e-6);
});

test('applyMicroFadesInPlace eliminates non-zero DC edges at clip start and end', () => {
  const ch = new Float32Array(2048).fill(0.9);
  const fadeFrames = applyMicroFadesInPlace([ch], 48000, 3.5);
  assert.ok(fadeFrames >= 100);
  assert.ok(Math.abs(ch[0]) < 1e-5);
  assert.ok(Math.abs(ch[ch.length - 1]) < 1e-3);
  assert.ok(Math.abs(ch[1024] - 0.9) < 1e-5);
});

test('findNearestZeroCrossingSample locates closest zero crossing within search window', () => {
  const samples = new Float32Array(64);
  for (let i = 0; i < 64; i++) {
    samples[i] = Math.sin((2 * Math.PI * (i - 20)) / 32);
  }
  // Exact zero crossing at i = 20 and i = 36
  const near = findNearestZeroCrossingSample(samples, 23, 8);
  assert.ok(Math.abs(near - 20) <= 1, `expected zero crossing near 20, got ${near}`);
});

test('snapSplitBeatToZeroCrossing moves a mid-clip split point onto the nearest zero crossing', () => {
  const sr = 48000;
  const len = 48000; // 1.0 sec at 120 BPM = 2 beats
  const pcm = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    pcm[i] = Math.sin((2 * Math.PI * 100 * i) / sr);
  }

  // Raw split slightly off a zero crossing (e.g. beat 1.004)
  const snapped = snapSplitBeatToZeroCrossing({
    rawSplitBeat: 1.004,
    clipStartBeat: 0,
    clipDurationBeats: 2,
    clipTrimStart: 0,
    clipTrimEnd: 1,
    bpm: 120,
    sampleRate: sr,
    channelData: pcm,
    maxSearchMs: 12,
  });

  const snappedIdx = Math.round((snapped / 2) * (len - 1));
  assert.ok(Math.abs(pcm[snappedIdx]) < 0.02, `expected near-zero sample at snapped split, got ${pcm[snappedIdx]}`);
});
