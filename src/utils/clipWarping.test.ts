import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSoftClipperCurve,
  computeClipPlaybackParams,
  evaluateAutoWarpDecision,
  evaluateMasterDynamicsSnapshot,
  mapClipBeatToSourceSec,
  scaleClipTempoMultiplier,
  upsertWarpMarker,
} from './clipWarping';
import { createDefaultMasterDynamics } from './defaults';
import type { AudioClipData } from '../types/daw';

test('evaluateAutoWarpDecision distinguishes On, Smart, and Off modes on >2 bar loops', () => {
  const onLong = evaluateAutoWarpDecision({ autoWarpMode: 'on', durationSeconds: 8, detectedBpm: 120, confidence: 0.7 });
  assert.equal(onLong.shouldWarpImmediately, true);
  assert.equal(onLong.shouldPromptToast, false);

  const smartLong = evaluateAutoWarpDecision({ autoWarpMode: 'smart', durationSeconds: 8, detectedBpm: 120, confidence: 0.7 });
  assert.equal(smartLong.shouldWarpImmediately, false);
  assert.equal(smartLong.shouldPromptToast, true);

  const offLong = evaluateAutoWarpDecision({ autoWarpMode: 'off', durationSeconds: 8, detectedBpm: 120, confidence: 0.7 });
  assert.equal(offLong.shouldWarpImmediately, false);
  assert.equal(offLong.shouldPromptToast, false);
});

test('computeClipPlaybackParams handles Repitch vs Transient pitch compensation & fine tune', () => {
  const transientClip = {
    sourceBpm: 100,
    warpToProjectBpm: true,
    warpAlgorithm: 'transient' as const,
    pitchSemitones: 2,
    fineTuneCents: 25,
  };
  const tRes = computeClipPlaybackParams({ clip: transientClip, projectBpm: 120 });
  assert.ok(Math.abs(tRes.playbackRate - 1.2) < 0.001);
  // 225 cents user pitch minus ~315 cents tempo compensation
  assert.ok(tRes.detuneCents < 0);

  const repitchClip = { ...transientClip, warpAlgorithm: 'repitch' as const, pitchSemitones: 0, fineTuneCents: 0 };
  const rRes = computeClipPlaybackParams({ clip: repitchClip, projectBpm: 120 });
  assert.ok(Math.abs(rRes.playbackRate - 1.2) < 0.001);
  assert.equal(rRes.detuneCents, 0);
});

test('scaleClipTempoMultiplier and Warp Markers compute accurate Half/Double time and piecewise mapping', () => {
  const clip: AudioClipData = {
    id: 'c1',
    name: 'Break.wav',
    bufferId: 'b1',
    startBeat: 0,
    durationBeats: 8,
    peaks: [0.5, 0.8],
    sourceBpm: 120,
  };
  const half = scaleClipTempoMultiplier(clip, 0.5);
  assert.equal(half.durationBeats, 16);
  const dbl = scaleClipTempoMultiplier(clip, 2);
  assert.equal(dbl.durationBeats, 4);

  const markers = upsertWarpMarker([], { id: 'm1', sourceSec: 1.0, targetBeat: 4 });
  const mappedAtMid = mapClipBeatToSourceSec({
    beatOffset: 2,
    clipDurationBeats: 8,
    sourceDurationSec: 4.0,
    markers,
  });
  assert.equal(mappedAtMid, 0.5);
});

test('buildSoftClipperCurve and evaluateMasterDynamicsSnapshot enforce ceiling and safety clamp', () => {
  const softCurve = buildSoftClipperCurve({ knee: 'soft_analog', thresholdDb: -3, driveDb: 6, harmonicsPct: 30 });
  const hardCurve = buildSoftClipperCurve({ knee: 'hard_clip', thresholdDb: -3, driveDb: 6, harmonicsPct: 0 });
  assert.equal(softCurve.length, 1024);
  assert.ok(Math.max(...Array.from(hardCurve)) <= 0.72);

  const dynamics = {
    ...createDefaultMasterDynamics(),
    limiterEnabled: true,
    limiterDriveDb: 12,
    limiterCeilingDb: -1.0,
    autoSafetyClamp: true,
  };
  const snap = evaluateMasterDynamicsSnapshot({
    inputPeakLinear: 0.8,
    inputRmsLinear: 0.25,
    dynamics,
  });
  assert.ok(snap.gainReductionDb > 5);
  assert.ok(snap.outputPeakDbTP <= -1.0);
  assert.ok(snap.shortTermLufs < 0 && snap.shortTermLufs > -40);
});
