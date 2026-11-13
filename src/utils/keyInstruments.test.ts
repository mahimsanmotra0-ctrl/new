import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GROUP_A_KEY_INSTRUMENTS,
  computeClavinetFilterProfile,
  computeFeltDampingCutoff,
  computeGrandPianoCutoff,
  computeLeslieTargetRpm,
  computeTremoloPanAtTime,
  computeTremoloRateHz,
  createDefaultKeyInstrumentSettings,
  evaluateVelocityCurve,
  normalizeOrganDrawbars,
  samplePluckTransientPoints,
  sampleVelocityCurvePoints,
  snapDrawbarStep,
  stepLeslieRpm,
} from './keyInstruments';

test('Group A catalog defines all 5 requested key & piano instruments with complete defaults', () => {
  const ids = GROUP_A_KEY_INSTRUMENTS.map((i) => i.id);
  assert.deepEqual(ids, [
    'grand_piano',
    'upright_felt',
    'electric_piano',
    'harpsichord_clav',
    'pipe_organ',
  ]);
  for (const id of ids) {
    const settings = createDefaultKeyInstrumentSettings(id);
    assert.ok(settings && typeof settings === 'object');
  }
});

test('Velocity curve evaluation shapes Linear, Soft, Hard, and Compressed responses monotonically', () => {
  const midVel = 64;
  const lin = evaluateVelocityCurve('Linear', midVel, 50);
  const soft = evaluateVelocityCurve('Soft', midVel, 50);
  const hard = evaluateVelocityCurve('Hard', midVel, 50);
  const comp = evaluateVelocityCurve('Compressed', 16, 50);

  assert.ok(soft > lin, 'Soft curve outputs higher volume at mid velocity');
  assert.ok(hard < lin, 'Hard curve outputs lower volume at mid velocity');
  assert.ok(comp > 0.3, 'Compressed curve lifts quiet velocities above raised floor');
  assert.equal(evaluateVelocityCurve('Linear', 0, 50), 0);
  assert.equal(evaluateVelocityCurve('Linear', 127, 50), 1);

  const pts = sampleVelocityCurvePoints('Soft', 60, 16);
  assert.equal(pts.length, 17);
  assert.equal(pts[0].midiVelocity, 0);
  assert.equal(pts[pts.length - 1].midiVelocity, 127);
});

test('Grand Piano lid position and Upright Felt softness adjust high-frequency cutoffs accurately', () => {
  const closed = computeGrandPianoCutoff('Closed', 50);
  const half = computeGrandPianoCutoff('Half', 50);
  const full = computeGrandPianoCutoff('Full', 50);
  assert.ok(closed < half && half < full);

  const soft0 = computeFeltDampingCutoff(0);
  const soft100 = computeFeltDampingCutoff(100);
  assert.ok(soft0 > 9000 && soft100 < 1000);
});

test('BPM-synced Stereo Tremolo rate and pan LFO oscillate symmetrically within depth bounds', () => {
  const rate120Quarter = computeTremoloRateHz(120, '1/4');
  assert.equal(rate120Quarter, 2);
  const rate120Eighth = computeTremoloRateHz(120, '1/8');
  assert.equal(rate120Eighth, 4);

  const peakPan = computeTremoloPanAtTime(0.0625, 4, 80, true);
  assert.ok(Math.abs(peakPan - 0.8) < 0.01);
  assert.equal(computeTremoloPanAtTime(0.0625, 4, 80, false), 0);
});

test('Hammond drawbars snap magnetically into discrete integer steps 0..8 and Leslie rotor accelerates smoothly', () => {
  assert.equal(snapDrawbarStep(-3.2), 0);
  assert.equal(snapDrawbarStep(4.6), 5);
  assert.equal(snapDrawbarStep(4.4), 4);
  assert.equal(snapDrawbarStep(11.9), 8);

  const bars = normalizeOrganDrawbars([8.7, 1.2, -1]);
  assert.equal(bars.length, 9);
  assert.equal(bars[0], 8);
  assert.equal(bars[1], 1);
  assert.equal(bars[2], 0);

  const slowRpm = computeLeslieTargetRpm('Slow');
  const fastRpm = computeLeslieTargetRpm('Fast');
  assert.ok(fastRpm > slowRpm * 5);

  const stepped = stepLeslieRpm(slowRpm, fastRpm, 0.25);
  assert.ok(stepped > slowRpm && stepped < fastRpm, 'Rotor ramps smoothly rather than snapping');
});

test('Harpsichord / Clavinet pickup selector A/B/C and release decay shape pluck transient profile', () => {
  const neckA = computeClavinetFilterProfile('A', 120);
  const midB = computeClavinetFilterProfile('B', 120);
  const bridgeC = computeClavinetFilterProfile('C', 120);

  assert.ok(neckA.cutoffHz < midB.cutoffHz && midB.cutoffHz < bridgeC.cutoffHz);
  const points = samplePluckTransientPoints('C', 220, 1, 32);
  assert.equal(points.length, 33);
  assert.ok(points[1] > 0.5 && points[points.length - 1] < points[1]);
});
