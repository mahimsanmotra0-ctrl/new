import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeStereoLoudness,
  applySpectralBallistics,
  canvasXToFreq,
  canvasYToDb,
  computeMagnitudeSpectrumDb,
  computeSlopeTiltDb,
  computeStereoCorrelation,
  computeTruePeakLinear4x,
  createLoudnessAccumulator,
  dbToCanvasY,
  detectMixHints,
  freqToCanvasX,
  freqToNoteInfo,
  normXToFreq,
  sampleLogSpectrumPoints,
  SPECTRUM_FREQUENCY_ZONES,
} from './spectrumDsp';

test('computeMagnitudeSpectrumDb identifies pure sine frequency accurately around 0 dBFS', () => {
  const sampleRate = 48000;
  const fftSize = 4096 as const;
  const targetHz = 1000;
  // Snap exact bin or near-bin frequency to verify Blackman-Harris peak localization
  const samples = new Float32Array(fftSize);
  for (let i = 0; i < fftSize; i++) {
    samples[i] = Math.sin((2 * Math.PI * targetHz * i) / sampleRate);
  }

  const re = new Float32Array(fftSize);
  const im = new Float32Array(fftSize);
  const outDb = new Float32Array(fftSize / 2 + 1);
  computeMagnitudeSpectrumDb(samples, fftSize, re, im, outDb);

  let peakBin = 0;
  let peakVal = -Infinity;
  for (let b = 0; b < outDb.length; b++) {
    if (outDb[b] > peakVal) {
      peakVal = outDb[b];
      peakBin = b;
    }
  }
  const peakHz = (peakBin * sampleRate) / fftSize;
  assert.ok(Math.abs(peakHz - targetHz) < 15, `expected ~1000Hz, got ${peakHz}`);
  assert.ok(peakVal > -2.5 && peakVal <= 0.5, `expected ~0 dBFS peak, got ${peakVal}`);

  // Blackman-Harris sidelobe rejection checks well away from peak
  const farLowDb = outDb[10]; // ~117 Hz
  assert.ok(farLowDb < -75, `expected sidelobe < -75 dB, got ${farLowDb}`);
});

test('log frequency and dB coordinate conversions round-trip accurately', () => {
  const width = 1000;
  const height = 240;

  for (const hz of [20, 60, 250, 1000, 5000, 20000]) {
    const x = freqToCanvasX(hz, width);
    const back = canvasXToFreq(x, width);
    assert.ok(Math.abs(back - hz) / hz < 1e-6);
  }

  // Geometric mean (1000 Hz between 20 & 20000?) check monotonic spacing: 200Hz < 1kHz < 5kHz
  assert.ok(freqToCanvasX(200, width) < freqToCanvasX(1000, width));
  assert.ok(freqToCanvasX(1000, width) < freqToCanvasX(5000, width));

  for (const db of [-90, -45, -12, 0]) {
    const y = dbToCanvasY(db, height);
    const backDb = canvasYToDb(y, height);
    assert.ok(Math.abs(backDb - db) < 1e-6);
  }
});

test('SPAN slope tilt centers at 1000 Hz and scales by octaves', () => {
  assert.equal(computeSlopeTiltDb(1000, 4.5), 0);
  assert.ok(Math.abs(computeSlopeTiltDb(2000, 4.5) - 4.5) < 1e-6);
  assert.ok(Math.abs(computeSlopeTiltDb(500, 4.5) - -4.5) < 1e-6);
  assert.equal(computeSlopeTiltDb(125, 0), 0);
});

test('sampleLogSpectrumPoints interpolates smoothly in sub-bass and preserves ballistics', () => {
  const fftSize = 8192 as const;
  const sampleRate = 48000;
  const binsDb = new Float32Array(fftSize / 2 + 1).fill(-90);
  // Put strong 60 Hz tone
  const bin60 = Math.round((60 * fftSize) / sampleRate);
  binsDb[bin60] = -6;
  binsDb[bin60 - 1] = -14;
  binsDb[bin60 + 1] = -14;

  const pointCount = 128;
  const outDb = new Float32Array(pointCount);
  const outFreqs = new Float32Array(pointCount);
  sampleLogSpectrumPoints({
    binsDb,
    sampleRate,
    fftSize,
    pointCount,
    slopeDbPerOct: 0,
    outDb,
    outFreqs,
  });

  let maxIdx = 0;
  for (let i = 1; i < pointCount; i++) {
    if (outDb[i] > outDb[maxIdx]) maxIdx = i;
  }
  assert.ok(Math.abs(outFreqs[maxIdx] - 60) < 15);
  assert.ok(outDb[maxIdx] > -10);

  const smoothed = new Float32Array(pointCount).fill(-90);
  const peakHold = new Float32Array(pointCount).fill(-90);
  applySpectralBallistics({
    targetDb: outDb,
    smoothedDb: smoothed,
    peakHoldDb: peakHold,
    smoothing: 0.5,
    dtSec: 1 / 60,
  });
  assert.ok(smoothed[maxIdx] > -85 && peakHold[maxIdx] >= smoothed[maxIdx]);
});

test('freqToNoteInfo resolves A4 = 440 Hz and musical pitches with cents', () => {
  const a4 = freqToNoteInfo(440);
  assert.equal(a4.midi, 69);
  assert.equal(a4.noteName, 'A4');
  assert.equal(a4.cents, 0);

  const c4 = freqToNoteInfo(261.625565);
  assert.equal(c4.midi, 60);
  assert.equal(c4.noteName, 'C4');
  assert.equal(c4.cents, 0);
});

test('stereo correlation, true peak 4x, LUFS, and clipping detection work accurately', () => {
  const n = 512;
  const monoL = new Float32Array(n);
  const monoR = new Float32Array(n);
  const invR = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const s = 0.5 * Math.sin((2 * Math.PI * 440 * i) / 48000);
    monoL[i] = s;
    monoR[i] = s;
    invR[i] = -s;
  }

  assert.ok(Math.abs(computeStereoCorrelation(monoL, monoR) - 1) < 1e-4);
  assert.ok(Math.abs(computeStereoCorrelation(monoL, invR) - -1) < 1e-4);

  // Inter-sample peak > 1.0 check: sampled at +/- 45 deg of amplitude > 1.0
  const interSample = new Float32Array([0, 0.85, 0.85, 0, -0.85, -0.85]);
  assert.ok(computeTruePeakLinear4x(interSample) > 0.85);

  const acc = createLoudnessAccumulator();
  const res = analyzeStereoLoudness(monoL, monoR, acc);
  assert.equal(res.clipped, false);
  assert.ok(res.truePeakDb >= res.samplePeakDb - 0.05);
  assert.ok(res.rmsDb < -5 && res.rmsDb > -12);
  assert.ok(res.integratedLufs > -15 && res.integratedLufs < -5);

  // Clipping signal >= 1.0 triggers clipped flag
  const hot = new Float32Array(128).fill(1.02);
  const hotRes = analyzeStereoLoudness(hot, hot, acc);
  assert.equal(hotRes.clipped, true);
});

test('detectMixHints catches heavy sub buildup and ignores quiet audio', () => {
  const n = 64;
  const freqs = new Float32Array(n);
  const db = new Float32Array(n).fill(-35);
  for (let i = 0; i < n; i++) {
    freqs[i] = normXToFreq(i / (n - 1));
    if (freqs[i] >= 35 && freqs[i] <= 55) {
      db[i] = -6; // massive sub relative to -35 mids
    }
  }

  const hints = detectMixHints({
    smoothedDb: db,
    freqs,
    slopeDbPerOct: 4.5,
    correlation: 0.9,
  });
  assert.ok(hints.some((h) => h.id === 'sub-buildup'));
  assert.equal(SPECTRUM_FREQUENCY_ZONES.length, 5);

  // Quiet noise should produce zero hints
  const quiet = new Float32Array(n).fill(-75);
  assert.equal(
    detectMixHints({ smoothedDb: quiet, freqs, slopeDbPerOct: 4.5, correlation: 1 }).length,
    0
  );
});
