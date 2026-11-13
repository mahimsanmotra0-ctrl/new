import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computePanChannelGains,
  computePeakFromSamples,
  describePanAudioRouting,
  formatPanLabel,
  peakToMeterPercent,
  stepMeterBallistics,
} from './trackMetering';

test('computePanChannelGains distributes stereo energy accurately across left, center, right, and mute', () => {
  const center = computePanChannelGains(0, 1, false);
  assert.ok(Math.abs(center.leftGain - center.rightGain) < 1e-6);
  assert.ok(Math.abs(center.leftGain - Math.SQRT1_2) < 1e-5);

  const hardLeft = computePanChannelGains(-1, 1, false);
  assert.equal(hardLeft.leftGain, 1);
  assert.equal(hardLeft.rightGain, 0);

  const hardRight = computePanChannelGains(1, 1, false);
  assert.equal(hardRight.leftGain, 0);
  assert.equal(hardRight.rightGain, 1);

  const muted = computePanChannelGains(-0.5, 0.9, true);
  assert.equal(muted.leftGain, 0);
  assert.equal(muted.rightGain, 0);
});

test('peakToMeterPercent and computePeakFromSamples map silence, mid-level, and peaks cleanly', () => {
  assert.equal(computePeakFromSamples([0, -0.25, 0.72, -0.4]), 0.72);
  assert.equal(peakToMeterPercent(0), 0);
  assert.equal(peakToMeterPercent(0.0001), 0);
  const mid = peakToMeterPercent(0.5);
  assert.ok(mid > 50 && mid < 80);
  assert.equal(peakToMeterPercent(1.0), 100);
});

test('stepMeterBallistics has instant attack and smooth decay down to zero', () => {
  const attack = stepMeterBallistics({ left: 10, right: 10 }, { left: 84, right: 42 });
  assert.deepEqual(attack, { left: 84, right: 42 });

  const decay = stepMeterBallistics({ left: 80, right: 40 }, { left: 0, right: 0 }, 0.5);
  assert.deepEqual(decay, { left: 40, right: 20 });

  const floor = stepMeterBallistics({ left: 1, right: 1 }, { left: 0, right: 0 }, 0.5);
  assert.deepEqual(floor, { left: 0, right: 0 });
});

test('formatPanLabel and describePanAudioRouting report stereo direction accurately', () => {
  assert.equal(formatPanLabel(0), 'C');
  assert.equal(formatPanLabel(-1), '50L');
  assert.equal(formatPanLabel(1), '50R');

  assert.equal(describePanAudioRouting(0, { left: 60, right: 60 }, true), 'MUTE');
  assert.equal(describePanAudioRouting(-1, { left: 75, right: 0 }, false), '50L • L ONLY');
  assert.equal(describePanAudioRouting(1, { left: 0, right: 75 }, false), '50R • R ONLY');
  assert.equal(describePanAudioRouting(0, { left: 75, right: 75 }, false), 'C • L=R');
});
