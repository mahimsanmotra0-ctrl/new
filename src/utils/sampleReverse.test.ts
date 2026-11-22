import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getEffectiveSampleBufferKey,
  mirrorTrimRange,
  reverseFloat32Channels,
  reversePeaksArray,
} from './sampleReverse';

test('reverseFloat32Channels reverses multi-channel PCM losslessly without mutating source', () => {
  const chL = new Float32Array([0.1, 0.25, -0.5, 0.9]);
  const chR = new Float32Array([-0.2, 0.4, 0.6, -0.8]);

  const rev = reverseFloat32Channels([chL, chR]);
  assert.deepEqual(Array.from(rev[0]).map((v) => Number(v.toFixed(2))), [0.9, -0.5, 0.25, 0.1]);
  assert.deepEqual(Array.from(rev[1]).map((v) => Number(v.toFixed(2))), [-0.8, 0.6, 0.4, -0.2]);

  // Original untouched
  assert.equal(Number(chL[0].toFixed(2)), 0.1);

  // Double reverse restores exact original
  const roundTrip = reverseFloat32Channels(rev);
  assert.deepEqual(Array.from(roundTrip[0]), Array.from(chL));
  assert.deepEqual(Array.from(roundTrip[1]), Array.from(chR));
});

test('reversePeaksArray reverses peaks and handles empty arrays', () => {
  assert.deepEqual(reversePeaksArray([]), []);
  assert.deepEqual(reversePeaksArray([0.1, 0.4, 0.9]), [0.9, 0.4, 0.1]);
});

test('mirrorTrimRange keeps selected slice width and flips bounds cleanly', () => {
  const flipped = mirrorTrimRange(0.1, 0.35);
  assert.equal(flipped.trimStart, 0.65);
  assert.equal(flipped.trimEnd, 0.9);

  const restored = mirrorTrimRange(flipped.trimStart, flipped.trimEnd);
  assert.equal(restored.trimStart, 0.1);
  assert.equal(restored.trimEnd, 0.35);

  const full = mirrorTrimRange(0, 1);
  assert.equal(full.trimStart, 0);
  assert.equal(full.trimEnd, 1);
});

test('getEffectiveSampleBufferKey tags reversed buffers distinctly', () => {
  assert.equal(getEffectiveSampleBufferKey('default_sampler', false), 'default_sampler');
  assert.equal(getEffectiveSampleBufferKey('default_sampler', true), 'default_sampler::rev');
});
