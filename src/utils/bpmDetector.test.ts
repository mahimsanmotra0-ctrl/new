import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeClipWarpPlaybackRate,
  computeWarpedClipDurationBeats,
  detectBpmFromPcmChannels,
  foldTempoIntoMusicalRange,
} from './bpmDetector';

function synthesizeClickTrack(bpm: number, durationSec: number, sampleRate: number = 44100): Float32Array {
  const totalSamples = Math.floor(durationSec * sampleRate);
  const buf = new Float32Array(totalSamples);
  const beatIntervalSec = 60 / bpm;
  const clickLen = Math.floor(sampleRate * 0.035);

  for (let beat = 0; beat * beatIntervalSec < durationSec; beat++) {
    const startIdx = Math.floor(beat * beatIntervalSec * sampleRate);
    const amp = beat % 4 === 0 ? 0.95 : 0.65;
    for (let i = 0; i < clickLen && startIdx + i < totalSamples; i++) {
      const env = Math.exp(-i / (sampleRate * 0.007));
      buf[startIdx + i] += amp * env * Math.sin((2 * Math.PI * 140 * i) / sampleRate);
    }
  }
  return buf;
}

test('detectBpmFromPcmChannels identifies 120 BPM, 128 BPM, 92 BPM, and 140 BPM pulse trains accurately', () => {
  for (const targetBpm of [92, 120, 128, 140]) {
    const pcm = synthesizeClickTrack(targetBpm, 8.0, 44100);
    const res = detectBpmFromPcmChannels([pcm], 44100);
    assert.ok(
      Math.abs(res.bpm - targetBpm) <= 1.5,
      `Expected ~${targetBpm} BPM, got ${res.bpm} BPM (confidence=${res.confidence})`
    );
    assert.ok(res.confidence > 0.25, `Expected solid confidence for ${targetBpm} BPM, got ${res.confidence}`);
    assert.equal(res.reliable, true);
  }
});

test('detectBpmFromPcmChannels handles silence gracefully without NaN', () => {
  const silence = new Float32Array(44100 * 2);
  const res = detectBpmFromPcmChannels([silence], 44100);
  assert.equal(res.bpm, 120);
  assert.equal(res.confidence, 0);
  assert.equal(res.reliable, false);
});

test('foldTempoIntoMusicalRange folds half-time and double-time values into [70..175]', () => {
  assert.equal(foldTempoIntoMusicalRange(64), 128);
  assert.equal(foldTempoIntoMusicalRange(260), 130);
  assert.equal(foldTempoIntoMusicalRange(95), 95);
});

test('computeClipWarpPlaybackRate and computeWarpedClipDurationBeats preserve grid alignment', () => {
  assert.equal(computeClipWarpPlaybackRate(100, 125, true), 1.25);
  assert.equal(computeClipWarpPlaybackRate(100, 125, false), 1);

  // 2.4s loop at 100 BPM = exact 4.0 beats; when warped, its timeline beat span stays 4.0 beats even at 125 project BPM
  const beatsWarped = computeWarpedClipDurationBeats({
    rawDurationSeconds: 2.4,
    sourceBpm: 100,
    projectBpm: 125,
    warpToProjectBpm: true,
  });
  assert.equal(beatsWarped, 4);

  const beatsUnwarped = computeWarpedClipDurationBeats({
    rawDurationSeconds: 2.4,
    sourceBpm: 100,
    projectBpm: 125,
    warpToProjectBpm: false,
  });
  assert.equal(beatsUnwarped, 5);
});
