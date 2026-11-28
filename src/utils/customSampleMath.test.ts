import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeSampleDurationBeats,
  computeSamplePeakCount,
  extractSamplePeaksFromChannel,
  formatSampleByteSize,
  formatSampleDuration,
} from './customSampleMath';

test('computeSamplePeakCount scales up smoothly for long multi-minute audio files', () => {
  assert.equal(computeSamplePeakCount(1.5), 512);
  assert.equal(computeSamplePeakCount(60), 1440);
  assert.equal(computeSamplePeakCount(600), 8192); // 10 min track reaches full 8192 detail
});

test('extractSamplePeaksFromChannel decimates arbitrary length waveforms accurately', () => {
  const samples = new Float32Array(2048);
  for (let i = 0; i < samples.length; i++) {
    samples[i] = Math.sin((i / samples.length) * Math.PI * 16) * 0.8;
  }
  const peaks = extractSamplePeaksFromChannel(samples, 4);
  assert.equal(peaks.length, 512);
  assert.ok(peaks.some((p) => p > 0.7 && p <= 0.805));
});

test('formatSampleDuration and formatSampleByteSize handle seconds, minutes, hours, MB, and GB', () => {
  assert.equal(formatSampleDuration(4.25), '4.3s');
  assert.equal(formatSampleDuration(185), '3:05');
  assert.equal(formatSampleDuration(3665), '1:01:05');
  assert.equal(formatSampleByteSize(12 * 1024 * 1024), '12.0 MB');
  assert.equal(formatSampleByteSize(2 * 1024 * 1024 * 1024), '2.00 GB');
  assert.equal(computeSampleDurationBeats(180, 120), 360);
});
