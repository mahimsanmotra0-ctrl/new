import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFadeOverlayGeometry,
  buildWebAudioFadeCurve,
  clampClipFadeDurations,
  clampNormalizedFades,
  computeInsetFadeHandleXs,
  curveFromNormalizedSlopeY,
  dbToGainLinear,
  evaluateFadeCurveGain,
  formatGainDbLabel,
  gainLinearToDb,
} from './waveformFades';

test('evaluateFadeCurveGain spans [0..1] cleanly across all curve shapes', () => {
  for (const curve of ['linear', 'scurve', 'exp', 'log'] as const) {
    assert.ok(Math.abs(evaluateFadeCurveGain(0, curve, 'in') - 0) < 1e-6);
    assert.ok(Math.abs(evaluateFadeCurveGain(1, curve, 'in') - 1) < 1e-6);
    assert.ok(Math.abs(evaluateFadeCurveGain(0, curve, 'out') - 1) < 1e-6);
    assert.ok(Math.abs(evaluateFadeCurveGain(1, curve, 'out') - 0) < 1e-6);
  }
  // Log rises faster at midpoint than exp
  assert.ok(evaluateFadeCurveGain(0.5, 'log', 'in') > evaluateFadeCurveGain(0.5, 'exp', 'in'));
});

test('clampClipFadeDurations prevents fade-in and fade-out overlap', () => {
  const resIn = clampClipFadeDurations({
    fadeInBeats: 3.5,
    fadeOutBeats: 1.5,
    durationBeats: 4,
    changedEdge: 'in',
  });
  assert.equal(resIn.fadeInBeats, 2.5);
  assert.equal(resIn.fadeOutBeats, 1.5);

  const resOut = clampClipFadeDurations({
    fadeInBeats: 2,
    fadeOutBeats: 3,
    durationBeats: 4,
    changedEdge: 'out',
  });
  assert.equal(resOut.fadeInBeats, 2);
  assert.equal(resOut.fadeOutBeats, 2);
});

test('clampNormalizedFades keeps normalized fades strictly inside [0..0.98]', () => {
  const clamped = clampNormalizedFades({
    fadeInNorm: 0.7,
    fadeOutNorm: 0.6,
    changedEdge: 'out',
  });
  assert.equal(clamped.fadeInNorm, 0.7);
  assert.ok(Math.abs(clamped.fadeOutNorm - 0.28) < 1e-5);
});

test('gain dB conversion round-trips cleanly and formats 0 dB / -inf', () => {
  assert.equal(formatGainDbLabel(1), '0.0 dB');
  assert.equal(formatGainDbLabel(0), '-∞ dB');
  assert.ok(Math.abs(gainLinearToDb(dbToGainLinear(-6)) - -6) < 0.15);
});

test('buildWebAudioFadeCurve & buildFadeOverlayGeometry produce valid DSP and Ableton slope geometry', () => {
  const curve = buildWebAudioFadeCurve(32, 'in', 'scurve', 0.8);
  assert.equal(curve.length, 32);
  assert.equal(curve[0], 0);
  assert.ok(Math.abs(curve[31] - 0.8) < 1e-5);

  const geom = buildFadeOverlayGeometry({
    width: 240,
    height: 80,
    fadeInFrac: 0.25,
    fadeOutFrac: 0.25,
    fadeInCurve: 'scurve',
    fadeOutCurve: 'linear',
    gainLinear: 1,
  });
  assert.equal(geom.inEndX, 60);
  assert.equal(geom.outStartX, 180);
  assert.ok(geom.topCurvePath.startsWith('M0.0,'));
  assert.ok(geom.inShadePath.endsWith('Z'));
  assert.ok(geom.outShadePath.endsWith('Z'));
  assert.ok(geom.inSlopeHandle && Math.abs(geom.inSlopeHandle.x - 30) < 0.5);
  assert.ok(geom.outSlopeHandle && Math.abs(geom.outSlopeHandle.x - 210) < 0.5);

  assert.equal(curveFromNormalizedSlopeY(0.15), 'exp');
  assert.equal(curveFromNormalizedSlopeY(0.42), 'linear');
  assert.equal(curveFromNormalizedSlopeY(0.58), 'scurve');
  assert.equal(curveFromNormalizedSlopeY(0.85), 'log');
});

test('computeInsetFadeHandleXs keeps resting fade handles clear of outer 7px edge resize hitzones', () => {
  const resting = computeInsetFadeHandleXs({
    width: 180,
    inEndX: 0,
    outStartX: 180,
    edgeClearancePx: 16,
  });
  // Handle is 11px wide (radius 5.5px); center >= 16 keeps left edge >= 10.5px (> 7px resize edge)
  assert.ok(resting.inHandleX >= 16);
  assert.ok(resting.outHandleX <= 180 - 16);
  assert.ok(resting.inHandleX - 5.5 > 7);
  assert.ok(resting.outHandleX + 5.5 < 180 - 7);

  // When dragged inward past clearance, exact curve positions are respected
  const active = computeInsetFadeHandleXs({
    width: 180,
    inEndX: 48,
    outStartX: 120,
    edgeClearancePx: 16,
  });
  assert.equal(active.inHandleX, 48);
  assert.equal(active.outHandleX, 120);
});

