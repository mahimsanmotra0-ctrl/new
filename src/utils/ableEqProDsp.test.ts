import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ABLE_EQ_SLOPES,
  ableEqProToLegacyBands,
  buildBandBiquadCascade,
  computeAutoGainCompensationDb,
  createAbleEqBand,
  createDefaultAbleEqProState,
  createMaskingCarveBand,
  evaluateAbleEqCurvePoint,
  evaluateBandComplexResponse,
  generateEqMatchBands,
  getAbleEqPdcLatency,
  getPianoNoteAndHarmonics,
  inferSmartFilterShapeForFreq,
  scaleSelectedBandsGain,
} from './ableEqProDsp';
import { AbleEqFilterShape, AbleEqSlope } from '../types/ableEqPro';
import {
  copyAbleEqSlotAToB,
  createMasterFxCard,
  getCardActiveAbleEqPro,
  toggleMasterFxAbSlot,
  updateCardAbleEqPro,
} from './masterFxRack';

test('AbleEQ Pro supports all 10 filter shapes and up to 96 dB/oct brickwall slopes', () => {
  const allShapes: AbleEqFilterShape[] = [
    'bell',
    'lowshelf',
    'highshelf',
    'lowcut',
    'highcut',
    'notch',
    'bandpass',
    'tiltshelf',
    'flattilt',
    'allpass',
  ];

  for (const shape of allShapes) {
    const band = createAbleEqBand({
      shape,
      freqHz: 1000,
      gainDb: 6,
      q: 2.0,
      slope: 96,
    });
    const stages = buildBandBiquadCascade(band, 48000, 'zero_latency', 'clean_digital');
    assert.ok(stages.length >= 1, `shape ${shape} should produce biquad stage(s)`);
    const res = evaluateBandComplexResponse(band, 1000, 48000);
    assert.ok(Number.isFinite(res.magDb) && Number.isFinite(res.phaseDeg));
  }

  for (const slope of ABLE_EQ_SLOPES as AbleEqSlope[]) {
    const hpf = createAbleEqBand({ shape: 'lowcut', freqHz: 120, slope });
    const stages = buildBandBiquadCascade(hpf, 48000);
    assert.equal(stages.length, Math.ceil(slope / 12));
    // Verify attenuation at 30 Hz (2 octaves below 120 Hz) scales steeply with slope
    const atten30 = evaluateBandComplexResponse(hpf, 30, 48000).magDb;
    assert.ok(atten30 < -10, `slope ${slope} dB/oct should attenuate 30 Hz (got ${atten30})`);
  }

  // All-Pass preserves ~0 dB magnitude while shifting phase
  const ap = createAbleEqBand({ shape: 'allpass', freqHz: 800, q: 1.2 });
  const apRes = evaluateBandComplexResponse(ap, 800, 48000);
  assert.ok(Math.abs(apRes.magDb) < 0.05);
});

test('Smart shape zone inference selects HPF at sub, Bell in mids, High Shelf at air', () => {
  assert.equal(inferSmartFilterShapeForFreq(32), 'lowcut');
  assert.equal(inferSmartFilterShapeForFreq(850), 'bell');
  assert.equal(inferSmartFilterShapeForFreq(12500), 'highshelf');
});

test('Linear Phase modes report exact PDC latency samples & zero phase distortion', () => {
  assert.deepEqual(getAbleEqPdcLatency('zero_latency', 'high', 48000), { samples: 0, ms: 0 });
  assert.deepEqual(getAbleEqPdcLatency('natural_phase', 'high', 48000), { samples: 0, ms: 0 });
  const linLow = getAbleEqPdcLatency('linear_phase', 'low', 48000);
  const linMed = getAbleEqPdcLatency('linear_phase', 'medium', 48000);
  const linHigh = getAbleEqPdcLatency('linear_phase', 'high', 48000);
  assert.equal(linLow.samples, 32);
  assert.equal(linMed.samples, 64);
  assert.equal(linHigh.samples, 128);

  const state = createDefaultAbleEqProState();
  state.phaseMode = 'linear_phase';
  state.bands = [createAbleEqBand({ number: 1, shape: 'bell', freqHz: 1000, gainDb: 6, q: 1.5 })];
  const pt = evaluateAbleEqCurvePoint(state, 1000, 'all', 48000);
  assert.equal(pt.phaseDeg, 0);
  assert.ok(pt.magDb > 5.5);
});

test('Proportional gain scaling, Piano note snapping + 2f..5f harmonics, and Auto-Gain compensation', () => {
  const b1 = createAbleEqBand({ id: 'b1', number: 1, shape: 'bell', freqHz: 400, gainDb: 4 });
  const b2 = createAbleEqBand({ id: 'b2', number: 2, shape: 'highshelf', freqHz: 8000, gainDb: -6 });
  const b3 = createAbleEqBand({ id: 'b3', number: 3, shape: 'lowcut', freqHz: 40, gainDb: 0 });

  const scaled = scaleSelectedBandsGain([b1, b2, b3], ['b1', 'b2', 'b3'], 0.5);
  assert.equal(scaled[0].gainDb, 2);
  assert.equal(scaled[1].gainDb, -3);
  assert.equal(scaled[2].gainDb, 0);

  // A4 = MIDI 69 -> 440 Hz, harmonics 880, 1320, 1760, 2200 Hz
  const a4 = getPianoNoteAndHarmonics(69);
  assert.equal(a4.noteName, 'A4');
  assert.equal(a4.fundamentalHz, 440);
  assert.deepEqual(
    a4.harmonics.map((h) => h.freqHz),
    [440, 880, 1320, 1760, 2200]
  );

  // Auto-Gain offsets positive mid boost cleanly
  const state = createDefaultAbleEqProState();
  state.bands = [createAbleEqBand({ number: 1, shape: 'bell', freqHz: 1200, gainDb: 8, q: 0.7 })];
  const compDb = computeAutoGainCompensationDb(state);
  assert.ok(compDb < -1.0, `Expected negative auto-gain makeup, got ${compDb}`);
});

test('EQ Match and Cross-Track Masking Carve generate accurate corrective nodes', () => {
  const ref = new Array<number>(64).fill(-24);
  const tgt = new Array<number>(64).fill(-24);
  // Simulate muddy buildup at low-mid (~340 Hz, bins 23-29) and lacking air (~9.8 kHz, bins 53-59)
  for (let i = 23; i <= 29; i++) tgt[i] = -14;
  for (let i = 53; i <= 59; i++) tgt[i] = -32;
  const matched = generateEqMatchBands({
    referenceSpectrumDb: ref,
    targetSpectrumDb: tgt,
    matchAmountPct: 100,
  });
  assert.ok(matched.length >= 2);
  assert.ok(matched.some((b) => b.gainDb < -3));
  assert.ok(matched.some((b) => b.gainDb > 3));

  const carve = createMaskingCarveBand({
    collisions: [{ startHz: 180, endHz: 320, peakHz: 245, intensity: 0.85 }],
    collisionTrackId: 'track_kick',
    nextBandNumber: 3,
  });
  assert.ok(carve);
  assert.equal(carve!.freqHz, 245);
  assert.equal(carve!.dynamicEnabled, true);
  assert.equal(carve!.sidechainTrackId, 'track_kick');
  assert.ok(carve!.dynamicRangeDb < -2);
});

test('MasterFxCard A/B state compare and Copy A->B synchronize AbleEQ Pro & legacy bands', () => {
  let card = createMasterFxCard('parametric_eq', '< Default >');
  const proA = getCardActiveAbleEqPro(card);
  const nextProA = {
    ...proA,
    characterMode: 'warm_tube' as const,
    bands: [
      ...proA.bands,
      createAbleEqBand({ number: 5, shape: 'notch', freqHz: 60, q: 10 }),
    ],
  };
  card = updateCardAbleEqPro(card, nextProA);
  assert.equal(getCardActiveAbleEqPro(card).bands.length, 5);
  assert.equal(ableEqProToLegacyBands(nextProA).length, 4);

  card = copyAbleEqSlotAToB(card);
  card = toggleMasterFxAbSlot(card);
  assert.equal(card.activeSlot, 'B');
  assert.equal(getCardActiveAbleEqPro(card).bands.length, 5);
  assert.equal(getCardActiveAbleEqPro(card).characterMode, 'warm_tube');
});
