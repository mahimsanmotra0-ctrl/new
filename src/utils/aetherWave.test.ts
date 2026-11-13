import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeEnvelopeNormalizedPoints,
  computeFilterResponseCurve,
  computeModulatedTargetPreview,
  computeUnisonSpreadLines,
  createDefaultAetherWaveSettings,
  evaluateLfoAtPhase,
  sampleWavetableSlice,
  upsertModulationRoute,
} from './aetherWave';

test('sampleWavetableSlice morphs waveform from Sine to Jagged Harmonics and applies Warp modes', () => {
  const sine = sampleWavetableSlice(0, 'Off', 0, 64);
  const jagged = sampleWavetableSlice(100, 'Off', 0, 64);
  const synced = sampleWavetableSlice(50, 'Sync', 80, 64);
  const cleanSaw = sampleWavetableSlice(50, 'Off', 0, 64);

  assert.equal(sine.length, 64);
  assert.ok(Math.abs(sine[0]) < 0.05);
  assert.notDeepEqual(sine, jagged);
  assert.notDeepEqual(cleanSaw, synced);
});

test('computeUnisonSpreadLines fans voices symmetrically across stereo field [-1..+1]', () => {
  const single = computeUnisonSpreadLines(1, 50);
  assert.equal(single.length, 1);
  assert.equal(single[0].panOffset, 0);

  const wide = computeUnisonSpreadLines(7, 80);
  assert.equal(wide.length, 7);
  assert.ok(wide[0].panOffset < -0.5);
  assert.ok(wide[6].panOffset > 0.5);
  assert.equal(wide[3].panOffset, 0);
});

test('computeFilterResponseCurve produces distinct LP, HP, Comb, and Formant responses', () => {
  const lp = computeFilterResponseCurve({
    model: 'Analog LP 24dB',
    cutoffHz: 500,
    resonance: 40,
    drive: 0,
    mix: 100,
  });
  const hp = computeFilterResponseCurve({
    model: 'High-Pass',
    cutoffHz: 4000,
    resonance: 40,
    drive: 0,
    mix: 100,
  });
  const formant = computeFilterResponseCurve({
    model: 'Formant (A-E-I-O-U)',
    cutoffHz: 2000,
    resonance: 60,
    drive: 0,
    mix: 100,
  });

  assert.ok(lp[2] > lp[lp.length - 2]);
  assert.ok(hp[hp.length - 2] > hp[2]);
  assert.notDeepEqual(formant, lp);
});

test('upsertModulationRoute & computeModulatedTargetPreview drive live ring range and position', () => {
  const settings = createDefaultAetherWaveSettings();
  const routes = upsertModulationRoute(settings.modRoutes, 'lfo_2', 'f1_res', 0.45);
  assert.ok(routes.some((r) => r.source === 'lfo_2' && r.target === 'f1_res'));

  const preview = computeModulatedTargetPreview(0.3, 'f1_res', routes, {
    env_1: 0,
    env_2: 0,
    env_3: 0,
    lfo_1: 0,
    lfo_2: 0.8,
    lfo_3: 0,
    lfo_4: 0,
    macro_1: 0,
    macro_2: 0,
    macro_3: 0,
    macro_4: 0,
  });

  assert.ok(preview.liveNormalized > 0.6);
  assert.equal(preview.minRangeNorm, 0.3);
  assert.ok(preview.maxRangeNorm >= 0.74);

  const lfoVal = evaluateLfoAtPhase(settings.lfos[0].points, 0.25);
  assert.ok(lfoVal >= 0 && lfoVal <= 1);

  const envPts = computeEnvelopeNormalizedPoints(settings.envelopes[0]);
  assert.ok(envPts.xAttack < envPts.xDecay && envPts.xDecay < envPts.xSustain);
});
