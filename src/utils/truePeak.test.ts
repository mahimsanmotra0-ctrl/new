import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TRUE_PEAK_COEFFS_P1,
  TRUE_PEAK_COEFFS_P2,
  TRUE_PEAK_COEFFS_P3,
  TruePeakDetectorState,
  evaluateTruePeakLatch,
  formatDbTP,
  linearToDbTP,
} from './truePeak';

test('polyphase FIR 4x oversampling filter phases sum to unity DC gain', () => {
  for (const phase of [TRUE_PEAK_COEFFS_P1, TRUE_PEAK_COEFFS_P2, TRUE_PEAK_COEFFS_P3]) {
    let sum = 0;
    for (let i = 0; i < phase.length; i++) sum += phase[i];
    assert.ok(Math.abs(sum - 1.0) < 1e-5, `expected unity gain, got ${sum}`);
  }
});

test('TruePeakDetectorState catches inter-sample peaks above 0.0 dBTP when every integer sample is under 0.90', () => {
  const detector = new TruePeakDetectorState();
  const len = 256;
  const buf = new Float32Array(len);

  // fs/4 sinusoid sampled at 45-degree phases has sample amplitudes +/- 1.24 * 0.7071 = +/- 0.8768
  // Every sample is strictly below 0.90 (-1.1 dBFS), yet true continuous peak exceeds 1.20 (+1.58 dBTP)!
  let maxSamplePeak = 0;
  for (let n = 0; n < len; n++) {
    const val = 1.24 * Math.sin(n * (Math.PI / 2) + Math.PI / 4);
    buf[n] = val;
    maxSamplePeak = Math.max(maxSamplePeak, Math.abs(val));
  }
  assert.ok(maxSamplePeak < 0.9, `sample peak should be < 0.9, got ${maxSamplePeak}`);

  const truePeakLinear = detector.processBlock(buf, buf);
  const truePeakDbtp = linearToDbTP(truePeakLinear);

  assert.ok(truePeakLinear > 1.15, `expected 4x oversampled linear peak > 1.15, got ${truePeakLinear}`);
  assert.ok(truePeakDbtp > 1.0, `expected true peak > +1.0 dBTP, got ${truePeakDbtp}`);
});

test('evaluateTruePeakLatch latches red on ceiling breach and holds until reset', () => {
  const quiet = evaluateTruePeakLatch({
    currentDbtp: -3.2,
    ceilingDbtp: 0.0,
    prevClipped: false,
    prevMaxDbtp: -12.0,
  });
  assert.equal(quiet.clipped, false);
  assert.equal(quiet.exceededNow, false);
  assert.equal(quiet.maxDbtp, -3.2);

  // Exceed -1.0 dBTP ceiling
  const breach = evaluateTruePeakLatch({
    currentDbtp: -0.4,
    ceilingDbtp: -1.0,
    prevClipped: false,
    prevMaxDbtp: -3.2,
  });
  assert.equal(breach.clipped, true);
  assert.equal(breach.exceededNow, true);
  assert.equal(breach.maxDbtp, -0.4);

  // Signal returns to silence, latch MUST stay true
  const latchedHold = evaluateTruePeakLatch({
    currentDbtp: -48.0,
    ceilingDbtp: -1.0,
    prevClipped: breach.clipped,
    prevMaxDbtp: breach.maxDbtp,
  });
  assert.equal(latchedHold.clipped, true);
  assert.equal(latchedHold.exceededNow, false);
  assert.equal(latchedHold.maxDbtp, -0.4);
});

test('linearToDbTP and formatDbTP handle silence and hot positive peaks accurately', () => {
  assert.equal(linearToDbTP(0), -96);
  assert.equal(formatDbTP(-96), '-∞');
  assert.ok(Math.abs(linearToDbTP(1.0)) < 1e-6);
  assert.equal(formatDbTP(0.84), '+0.8');
  assert.equal(formatDbTP(-1.24), '-1.2');
});
