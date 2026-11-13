import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeChannelWaveformGeometry,
  computeDragZoomLevel,
  computePanViewport,
  computeTimelineRulerTicks,
  computeZoomViewport,
} from './waveformGeometry';

test('computeDragZoomLevel zooms in smoothly on downward drag and out on upward drag', () => {
  const zIn = computeDragZoomLevel({
    startZoom: 200,
    deltaY: 120,
    minZoom: 40,
    maxZoom: 262144,
  });
  assert.ok(zIn > 200);

  const zOut = computeDragZoomLevel({
    startZoom: 200,
    deltaY: -120,
    minZoom: 40,
    maxZoom: 262144,
  });
  assert.ok(zOut < 200);
  assert.ok(zOut >= 40);
});

test('computeZoomViewport preserves focal position under cursor even at 8192x sample-level zoom', () => {
  const res = computeZoomViewport({
    currentViewStart: 0.1,
    currentViewSpan: 0.5,
    nextZoom: 8192,
    anchorFractionInView: 0.4,
    maxZoom: 16384,
  });
  const focalBefore = 0.1 + 0.5 * 0.4; // 0.3
  const focalAfter = res.viewStart + res.viewSpan * 0.4;
  assert.ok(Math.abs(focalAfter - focalBefore) < 1e-6);
  assert.ok(Math.abs(res.viewSpan - 1 / 8192) < 1e-9);
});

test('computePanViewport slides smoothly left/right and clamps within [0 .. 1 - viewSpan]', () => {
  const panRight = computePanViewport({
    startViewStart: 0.4,
    viewSpan: 0.2,
    deltaX: -200,
    viewportWidthPx: 1000,
  });
  assert.ok(Math.abs(panRight - 0.44) < 1e-6);

  const panClampedMax = computePanViewport({
    startViewStart: 0.78,
    viewSpan: 0.2,
    deltaX: -500,
    viewportWidthPx: 1000,
  });
  assert.ok(Math.abs(panClampedMax - 0.8) < 1e-6);

  const panClampedZero = computePanViewport({
    startViewStart: 0.02,
    viewSpan: 0.2,
    deltaX: 500,
    viewportWidthPx: 1000,
  });
  assert.equal(panClampedZero, 0);
});

test('computeChannelWaveformGeometry switches to continuous sub-sample curve at high & flattest zoom', () => {
  const samples = new Float32Array(256);
  for (let i = 0; i < samples.length; i++) {
    samples[i] = Math.sin((i / 32) * Math.PI * 2);
  }
  const geom = computeChannelWaveformGeometry(samples, 10.25, 18.75, 800);
  assert.equal(geom.mode, 'samples');
  assert.ok(geom.samplesPerPixel < 0.05);
  assert.ok(geom.points && geom.points.length >= 10);
  // Boundary padding extends slightly past [0..1] for seamless edge continuity
  assert.ok(geom.points[0].xNorm <= 0);
  assert.ok(geom.points[geom.points.length - 1].xNorm >= 1);
});

test('computeChannelWaveformGeometry preserves signed min/max asymmetry when zoomed out', () => {
  const samples = new Float32Array(1000);
  samples.fill(0.2);
  samples[500] = 0.9;
  samples[501] = -0.8;
  const geom = computeChannelWaveformGeometry(samples, 0, 1000, 100);
  assert.equal(geom.mode, 'envelope');
  assert.ok(geom.mins && geom.maxs);
  assert.equal(geom.mins.length, 100);
  assert.ok(geom.maxs[50] >= 0.89);
  assert.ok(geom.mins[50] <= -0.79);
});

test('computeTimelineRulerTicks formats sub-millisecond, ms, and seconds across zoom levels', () => {
  const subMsTicks = computeTimelineRulerTicks(0.012, 0.0125, 8);
  assert.ok(subMsTicks.length >= 3);
  assert.ok(subMsTicks.some((t) => t.label.endsWith('ms') && t.label.includes('.')));

  const msTicks = computeTimelineRulerTicks(0, 0.2, 8);
  assert.ok(msTicks.length >= 3);
  assert.ok(msTicks.every((t) => t.label.endsWith('ms')));

  const secTicks = computeTimelineRulerTicks(0, 16, 8);
  assert.ok(secTicks.some((t) => t.label.endsWith('s')));
});
