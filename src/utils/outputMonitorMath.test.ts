import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampMonitorWidthPx,
  downsampleOscilloscopeWave,
  linearPeakToDb,
  linearPeakToMeterNorm,
  mapFrequencyBinsToLogBars,
  resolvePeakMeterZone,
} from './outputMonitorMath';

test('clampMonitorWidthPx clamps within toolbar bounds', () => {
  assert.equal(clampMonitorWidthPx(60), 112);
  assert.equal(clampMonitorWidthPx(240), 240);
  assert.equal(clampMonitorWidthPx(999), 360);
});

test('linearPeakToDb and resolvePeakMeterZone detect 0dBFS clipping and hot zone', () => {
  assert.equal(linearPeakToDb(0), -60);
  assert.ok(Math.abs(linearPeakToDb(1) - 0) < 0.05);
  assert.deepEqual(resolvePeakMeterZone(0.4), { zone: 'normal', isClipping: false });
  assert.deepEqual(resolvePeakMeterZone(0.85), { zone: 'hot', isClipping: false });
  assert.deepEqual(resolvePeakMeterZone(1.02), { zone: 'clip', isClipping: true });
  assert.ok(linearPeakToMeterNorm(1) > 0.9 && linearPeakToMeterNorm(1) <= 1);
});

test('downsampleOscilloscopeWave stabilizes on zero crossing and preserves bounds', () => {
  const wave = [-0.5, -0.2, 0.3, 0.8, 0.4, -0.1, -0.7, 0.0, 0.6, 0.2];
  const points = downsampleOscilloscopeWave(wave, 8);
  assert.equal(points.length, 8);
  assert.ok(points[0] >= 0);
  assert.ok(points.every((p) => p >= -1 && p <= 1));
});

test('mapFrequencyBinsToLogBars produces normalized log-spaced bands', () => {
  const fft = new Uint8Array(128);
  fft[2] = 200;
  fft[40] = 128;
  const bars = mapFrequencyBinsToLogBars(fft, 16, 48000);
  assert.equal(bars.length, 16);
  assert.ok(bars.some((b) => b > 0.4));
  assert.ok(bars.every((b) => b >= 0 && b <= 1));
});
