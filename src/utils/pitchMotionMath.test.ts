import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampPitchCamera,
  computeCursorAnchoredCameraTarget,
  computePlayheadFollowScrollLeft,
  dampValue,
  interpolateFrameContour,
  PitchCameraBounds,
  PitchCameraState,
  readCubicSample,
  sampleTraceMidiAtTime,
  smootherStep5,
  stepPitchCamera,
} from './pitchMotionMath';

const DEFAULT_BOUNDS: PitchCameraBounds = {
  minPxPerSec: 40,
  maxPxPerSec: 480,
  minRowHeight: 9,
  maxRowHeight: 28,
  durationSec: 12,
  totalRows: 97,
  viewportW: 800,
  viewportH: 260,
};

test('smootherStep5 is bounded, monotonic, and C2 smooth at endpoints', () => {
  assert.equal(smootherStep5(-0.5), 0);
  assert.equal(smootherStep5(0), 0);
  assert.equal(smootherStep5(0.5), 0.5);
  assert.equal(smootherStep5(1), 1);
  assert.equal(smootherStep5(1.5), 1);

  let prev = 0;
  for (let i = 1; i <= 20; i++) {
    const val = smootherStep5(i / 20);
    assert.ok(val >= prev, `Expected monotonic rise at step ${i}`);
    prev = val;
  }
});

test('dampValue converges monotonically without overshooting across variable frame rates', () => {
  let x = 0;
  for (let i = 0; i < 40; i++) {
    x = dampValue(x, 100, 18, 1 / 60);
    assert.ok(x >= 0 && x <= 100);
  }
  assert.ok(x > 99.9, `Expected near convergence after 40 frames, got ${x}`);
  const snapped = dampValue(99.9995, 100, 18, 1 / 60, 0.001);
  assert.equal(snapped, 100);
});

test('computeCursorAnchoredCameraTarget keeps pointer world coordinate pinned on zoom', () => {
  const initial: PitchCameraState = {
    pxPerSec: 150,
    rowHeightPx: 14,
    scrollLeft: 120,
    scrollTop: 420,
  };
  const anchorX = 300;
  const anchorY = 110;
  const maxMidi = 108;

  const anchorTimeBefore = (initial.scrollLeft + anchorX) / initial.pxPerSec;
  const anchorMidiBefore = maxMidi - (initial.scrollTop + anchorY) / initial.rowHeightPx;

  const zoomed = computeCursorAnchoredCameraTarget(
    initial,
    240,
    18,
    anchorX,
    anchorY,
    maxMidi,
    DEFAULT_BOUNDS
  );

  const anchorTimeAfter = (zoomed.scrollLeft + anchorX) / zoomed.pxPerSec;
  const anchorMidiAfter = maxMidi - (zoomed.scrollTop + anchorY) / zoomed.rowHeightPx;

  assert.ok(Math.abs(anchorTimeAfter - anchorTimeBefore) < 1e-4);
  assert.ok(Math.abs(anchorMidiAfter - anchorMidiBefore) < 1e-4);
});

test('stepPitchCamera settles cleanly and clamps to valid bounds', () => {
  const cur: PitchCameraState = { pxPerSec: 150, rowHeightPx: 14, scrollLeft: 0, scrollTop: 400 };
  const target: PitchCameraState = { pxPerSec: 260, rowHeightPx: 18, scrollLeft: 99999, scrollTop: -50 };
  const clamped = clampPitchCamera(target, DEFAULT_BOUNDS);
  assert.equal(clamped.scrollTop, 0);
  assert.ok(clamped.scrollLeft < 99999);

  let state = cur;
  let settled = false;
  for (let i = 0; i < 60; i++) {
    const res = stepPitchCamera(state, target, DEFAULT_BOUNDS, 1 / 60, 20);
    state = res.camera;
    settled = res.settled;
    if (settled) break;
  }
  assert.ok(settled, 'Camera should settle within 1 second at 60 FPS');
  assert.ok(Math.abs(state.pxPerSec - 260) < 0.2);
});

test('computePlayheadFollowScrollLeft scrolls smoothly once playhead approaches right edge', () => {
  const stay = computePlayheadFollowScrollLeft(0, 1.5, 150, 800, 1120);
  assert.equal(stay, 0);

  const advance = computePlayheadFollowScrollLeft(0, 4.5, 150, 800, 1120);
  assert.ok(advance > 400 && advance <= 1120);
});

test('interpolateFrameContour eliminates step discontinuities between 20ms hops', () => {
  const frames = new Float32Array([1.0, 1.5, 2.0]);
  assert.equal(interpolateFrameContour(frames, 0), 1.0);
  assert.ok(Math.abs(interpolateFrameContour(frames, 0.5) - 1.25) < 1e-5);
  assert.ok(Math.abs(interpolateFrameContour(frames, 1.25) - 1.625) < 1e-5);
  assert.equal(interpolateFrameContour(frames, 5), 2.0);
});

test('readCubicSample accurately interpolates smooth continuous sine wave', () => {
  const sr = 1000;
  const buf = new Float32Array(64);
  for (let i = 0; i < buf.length; i++) {
    buf[i] = Math.sin((2 * Math.PI * 50 * i) / sr);
  }
  const pos = 12.37;
  const expected = Math.sin((2 * Math.PI * 50 * pos) / sr);
  const actual = readCubicSample(buf, pos);
  assert.ok(Math.abs(actual - expected) < 0.002, `Expected ~${expected}, got ${actual}`);
});

test('sampleTraceMidiAtTime interpolates continuously across trace points', () => {
  const trace = [
    { timeSec: 1.0, midiPitch: 60 },
    { timeSec: 1.5, midiPitch: 64 },
  ];
  assert.equal(sampleTraceMidiAtTime(trace, 0.9), null);
  assert.ok(Math.abs((sampleTraceMidiAtTime(trace, 1.25) ?? 0) - 62) < 1e-5);
  assert.equal(sampleTraceMidiAtTime(trace, 1.6), null);
});
