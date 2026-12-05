import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyGainToChannelsInPlace,
  buildRenderedAudioClipData,
  computeAdaptivePeakBinCount,
  computeRenderNormalizationGain,
  extractStereoPeaksFromChannels,
} from './renderedAudioClip.ts';

test('computeAdaptivePeakBinCount scales dynamically like loaded audio files', () => {
  assert.equal(computeAdaptivePeakBinCount(1), 512);
  assert.equal(computeAdaptivePeakBinCount(40), Math.ceil(40 * 24));
  assert.equal(computeAdaptivePeakBinCount(500), 8192);
});

test('extractStereoPeaksFromChannels captures peaks across both L and R channels', () => {
  const left = new Float32Array([0.1, 0.1, 0.05, 0.05]);
  const right = new Float32Array([0.05, 0.92, 0.05, 0.74]);
  const peaks = extractStereoPeaksFromChannels([left, right], 4);
  assert.deepEqual(peaks, [0.1, 0.92, 0.05, 0.74]);
});

test('computeRenderNormalizationGain brings quiet synth renders to audio headroom without clipping', () => {
  const quiet = [new Float32Array([0, 0.25, -0.3])];
  const boost = computeRenderNormalizationGain(quiet, { isSynthesized: true });
  assert.ok(boost > 2.5 && boost <= 3.2);
  applyGainToChannelsInPlace(quiet, boost);
  const maxAfter = Math.max(...Array.from(quiet[0]).map(Math.abs));
  assert.ok(maxAfter >= 0.8 && maxAfter <= 0.995);

  const hot = [new Float32Array([0, 1.35, -0.4])];
  const atten = computeRenderNormalizationGain(hot, { isSynthesized: true });
  assert.ok(atten < 1);
  applyGainToChannelsInPlace(hot, atten);
  assert.ok(Math.abs(hot[0][1]) <= 0.97);
});

test('buildRenderedAudioClipData emits sourceDurationBeats and BPM metadata parity with loaded audio files', () => {
  const clip = buildRenderedAudioClipData({
    id: 'clip_test_1',
    name: 'Lead (Audio)',
    bufferId: 'rendered_123',
    startBeat: 4,
    durationBeats: 8,
    peaks: [0.2, 0.85, 0.6],
    projectBpm: 128,
  });
  assert.equal(clip.sourceDurationBeats, 8);
  assert.equal(clip.detectedBpm, 128);
  assert.equal(clip.sourceBpm, 128);
  assert.equal(clip.warpToProjectBpm, false);
  assert.equal(clip.reverse, false);
  assert.equal(clip.trimStart, 0);
  assert.equal(clip.trimEnd, 1);
});
