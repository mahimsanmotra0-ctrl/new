import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeModulatedParameterValue,
  createDefaultModulator,
  evaluateLfoSample,
  resolveLfoFrequencyHz,
  stepEnvelopeFollower,
} from './modulators';

test('resolveLfoFrequencyHz syncs accurately to project BPM divisions', () => {
  // At 120 BPM (2 beats/sec), 1/4 note cycle = 2.0 Hz; 1/1 bar = 0.5 Hz
  assert.equal(
    resolveLfoFrequencyHz({ rateHz: 1, syncEnabled: true, syncDivision: '1/4', bpm: 120 }),
    2.0
  );
  assert.equal(
    resolveLfoFrequencyHz({ rateHz: 1, syncEnabled: true, syncDivision: '1/1', bpm: 120 }),
    0.5
  );
  assert.equal(
    resolveLfoFrequencyHz({ rateHz: 4.5, syncEnabled: false, syncDivision: '1/4', bpm: 120 }),
    4.5
  );
});

test('evaluateLfoSample computes sine, triangle, saw, square waveforms and phase offsets', () => {
  // Sine at t=0.25s with 1Hz rate => phase=0.25 => +1.0 * depth(0.5) = 0.5
  const s = evaluateLfoSample({
    timeSec: 0.25,
    bpm: 120,
    rateHz: 1.0,
    syncEnabled: false,
    syncDivision: '1/4',
    waveform: 'sine',
    phaseDeg: 0,
    depth: 0.5,
  });
  assert.ok(Math.abs(s - 0.5) < 1e-4);

  const sq = evaluateLfoSample({
    timeSec: 0.75,
    bpm: 120,
    rateHz: 1.0,
    syncEnabled: false,
    syncDivision: '1/4',
    waveform: 'square',
    phaseDeg: 0,
    depth: 1.0,
  });
  assert.equal(sq, -1.0);
});

test('stepEnvelopeFollower responds quickly on attack and decays smoothly on release', () => {
  const risen = stepEnvelopeFollower({
    prevEnv: 0,
    inputPeakLinear: 0.8,
    attackMs: 10,
    releaseMs: 250,
    sensitivity: 1.0,
    dtMs: 30,
  });
  assert.ok(risen > 0.7, `Expected fast rise, got ${risen}`);

  const fallen = stepEnvelopeFollower({
    prevEnv: risen,
    inputPeakLinear: 0,
    attackMs: 10,
    releaseMs: 250,
    sensitivity: 1.0,
    dtMs: 30,
  });
  assert.ok(fallen < risen && fallen > 0.5, `Expected smooth release decay, got ${fallen}`);
});

test('computeModulatedParameterValue clamps additive signed offsets cleanly within [min, max]', () => {
  assert.equal(
    computeModulatedParameterValue(0.8, 0, 1.2, [{ signal: 1.0, depthPct: 50 }]),
    1.2
  );
  assert.equal(
    computeModulatedParameterValue(0.1, 0, 1.2, [{ signal: 1.0, depthPct: -50 }]),
    0
  );
  assert.equal(
    computeModulatedParameterValue(0.5, 0, 1.0, [{ signal: -0.5, depthPct: 40 }]),
    0.3
  );
});

test('createDefaultModulator produces clean LFO and Env Follower initial states', () => {
  const lfo = createDefaultModulator('lfo', 0);
  const env = createDefaultModulator('env_follower', 1);
  assert.equal(lfo.kind, 'lfo');
  assert.equal(env.kind, 'env_follower');
  assert.equal(lfo.mappings.length, 0);
  assert.equal(env.envSourceTrackId, 'self');
});
