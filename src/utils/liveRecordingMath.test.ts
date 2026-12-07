import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeLatencyCompensationSamples,
  finalizeCapturedPcmTake,
  formatTrackInputLabel,
} from './liveRecordingMath';

test('computeLatencyCompensationSamples trims exact ms without exceeding take bounds', () => {
  assert.equal(computeLatencyCompensationSamples(10, 48000, 48000), 480);
  assert.equal(computeLatencyCompensationSamples(0, 48000, 48000), 0);
  // Clamps to 35% max on very short buffers
  assert.equal(computeLatencyCompensationSamples(500, 48000, 1000), 350);
});

test('finalizeCapturedPcmTake merges chunks, applies latency trim, soft-limits, and de-clicks', () => {
  const sr = 48000;
  const chunkA = new Float32Array(4800).fill(0.5);
  const chunkB = new Float32Array(4800).fill(0.8);
  const res = finalizeCapturedPcmTake({
    leftChunks: [chunkA, chunkB],
    rightChunks: [new Float32Array(4800).fill(-0.2), new Float32Array(4800).fill(-0.3)],
    sampleRate: sr,
    bpm: 120,
    channelMode: 'mono-left',
    latencyCompensationMs: 10,
    inputGainLinear: 1.0,
    declickMs: 4,
  });

  assert.ok(res);
  assert.equal(res.trimmedLatencySamples, 480);
  assert.equal(res.channels.length, 2);
  assert.equal(res.channels[0].length, 9600 - 480);
  // Edge fade-in/out de-click prevents discontinuous jump at sample 0 & last sample
  assert.ok(Math.abs(res.channels[0][0]) < 0.01);
  assert.ok(Math.abs(res.channels[0][res.channels[0].length - 1]) < 0.01);
  // Beats match duration at 120 BPM (2 beats/sec)
  assert.ok(Math.abs(res.durationBeats - res.durationSec * 2) < 1e-6);
});

test('finalizeCapturedPcmTake respects mono-right routing cleanly', () => {
  const res = finalizeCapturedPcmTake({
    leftChunks: [new Float32Array(2400).fill(0.1)],
    rightChunks: [new Float32Array(2400).fill(0.6)],
    sampleRate: 48000,
    bpm: 120,
    channelMode: 'mono-right',
    latencyCompensationMs: 0,
  });
  assert.ok(res);
  assert.ok(Math.abs(res.channels[0][1200] - 0.6) < 0.01);
  assert.ok(Math.abs(res.channels[1][1200] - 0.6) < 0.01);
});

test('formatTrackInputLabel produces concise single-line selector text', () => {
  assert.equal(formatTrackInputLabel('mono-left'), 'In 1');
  assert.equal(formatTrackInputLabel('stereo', 'Default - Scarlet Solo USB'), '1/2 · Scarlet');
  assert.equal(formatTrackInputLabel('mono-right', 'Shure SM7B (USB)'), 'In 2 · Shure');
});
