import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyLfoStampToPoints,
  applyLiveKnobAutomationEdit,
  denormalizeAutomationValue,
  evaluateAllUniversalKnobTargets,
  evaluateAutomationAtBeat,
  focusAutomationLaneForParam,
  generateLfoStampPoints,
  interpolateAutomationSegment,
  recordAutomationSample,
  resolveAutomationParamSpec,
  resolveUniversalKnobTargetValue,
  simplifyAutomationPoints,
  transformAutomationRange,
  upsertAutomationPoint,
} from './automationEngine';
import type { AutomationLane, UniversalMacroKnob } from '../types/daw';

test('interpolateAutomationSegment supports Linear, S-Curve, Exp/Log, and Step shapes with tension', () => {
  assert.equal(interpolateAutomationSegment(0, 1, 0.5, 'linear', 0), 0.5);
  assert.equal(interpolateAutomationSegment(0.2, 0.8, 0.5, 'step', 0), 0.2);
  assert.equal(interpolateAutomationSegment(0.2, 0.8, 1.0, 'step', 0), 0.8);

  const sMid = interpolateAutomationSegment(0, 1, 0.5, 'scurve', 0);
  assert.ok(Math.abs(sMid - 0.5) < 0.05);

  const expLow = interpolateAutomationSegment(0, 1, 0.5, 'exp', 0.5);
  const logHigh = interpolateAutomationSegment(0, 1, 0.5, 'exp', -0.5);
  assert.ok(expLow < 0.35, `Expected convex exp curve < 0.35, got ${expLow}`);
  assert.ok(logHigh > 0.65, `Expected concave log curve > 0.65, got ${logHigh}`);
});

test('evaluateAutomationAtBeat performs parameter chase and respects bypassed lanes', () => {
  const lane: AutomationLane = {
    id: 'lane_1',
    trackId: 't1',
    paramId: 'track:volume',
    paramLabel: 'Volume',
    min: 0,
    max: 1.2,
    expanded: true,
    bypassed: false,
    points: [
      { id: 'p1', beat: 2, value: 0.25, curve: 'linear', tension: 0 },
      { id: 'p2', beat: 6, value: 0.75, curve: 'linear', tension: 0 },
    ],
  };

  assert.equal(evaluateAutomationAtBeat(lane, 0), 0.25); // Before first point holds initial
  assert.equal(evaluateAutomationAtBeat(lane, 4), 0.5); // Midpoint
  assert.equal(evaluateAutomationAtBeat(lane, 12), 0.75); // After last point holds final
  assert.equal(denormalizeAutomationValue(lane, 0.5), 0.6);

  assert.equal(evaluateAutomationAtBeat({ ...lane, bypassed: true }, 4), null);
});

test('generateLfoStampPoints, transformAutomationRange, and simplifyAutomationPoints edit cleanly', () => {
  const stamped = generateLfoStampPoints({
    startBeat: 4,
    endBeat: 8,
    shape: 'sine',
    cycles: 2,
    depth: 0.8,
  });
  assert.ok(stamped.length >= 16);
  const merged = applyLfoStampToPoints(
    [{ id: 'a', beat: 0, value: 0.2, curve: 'linear', tension: 0 }],
    4,
    8,
    stamped
  );
  assert.equal(merged[0].beat, 0);

  const inverted = transformAutomationRange(merged, 4, 8, { invert: true, scaleFactor: 0.5 });
  assert.equal(inverted[0].value, 0.2); // Outside range untouched

  // Straight line points simplify down cleanly
  const linearLine = [0, 1, 2, 3, 4].map((b) => ({
    id: `l${b}`,
    beat: b,
    value: b * 0.25,
    curve: 'linear' as const,
    tension: 0,
  }));
  const thinned = simplifyAutomationPoints(linearLine, 0.01);
  assert.equal(thinned.length, 2);
});

test('recordAutomationSample enforces Touch vs Latch vs Write gating', () => {
  const base = upsertAutomationPoint([], { id: 'p0', beat: 0, value: 0.5, curve: 'linear', tension: 0 });
  const touchReleased = recordAutomationSample({
    mode: 'touch',
    points: base,
    beat: 2,
    normValue: 0.9,
    isTouching: false,
    latchedActive: false,
  });
  assert.equal(touchReleased.length, 1);

  const latchAfterTouch = recordAutomationSample({
    mode: 'latch',
    points: base,
    beat: 2,
    normValue: 0.9,
    isTouching: false,
    latchedActive: true,
  });
  assert.equal(latchAfterTouch.length, 2);
});

test('UniversalMacroKnob resolves multi-target Min/Max bounds & inverse polarity', () => {
  const knob: UniversalMacroKnob = {
    id: 'uk_1',
    label: 'Drop Build',
    color: '#57d99f',
    value: 0.75,
    defaultValue: 0,
    kind: 'macro',
    targets: [
      { id: 't1', targetTrackId: 'trk1', paramPath: 'fx:highpassHz', label: 'HPF', min: 20, max: 1220, polarity: 'unipolar' },
      { id: 't2', targetTrackId: 'trk1', paramPath: 'fx:filterCutoff', label: 'Inv LPF', min: 18000, max: 2000, polarity: 'unipolar' },
    ],
  };

  assert.equal(resolveUniversalKnobTargetValue(0.75, knob.targets[0]), 920);
  assert.equal(resolveUniversalKnobTargetValue(0.75, knob.targets[1]), 6000);
  const all = evaluateAllUniversalKnobTargets([knob]);
  assert.equal(all.length, 2);
});

test('focusAutomationLaneForParam and applyLiveKnobAutomationEdit couple Sound Knobs & Master Volume to lanes', () => {
  const cutoffSpec = resolveAutomationParamSpec('fx:filterCutoff');
  assert.equal(cutoffSpec.min, 100);
  assert.equal(cutoffSpec.max, 18000);

  const masterSpec = resolveAutomationParamSpec('master:volume');
  assert.equal(masterSpec.max, 1.5);

  const firstFocus = focusAutomationLaneForParam([], 'trk_1', 'fx:filterCutoff', 16000);
  assert.equal(firstFocus.lanes.length, 1);
  assert.equal(firstFocus.focusedLane.paramId, 'fx:filterCutoff');

  // Focusing second knob promotes it to top (index 0)
  const secondFocus = focusAutomationLaneForParam(firstFocus.lanes, 'trk_1', 'fx:reverbMix', 0.25);
  assert.equal(secondFocus.lanes.length, 2);
  assert.equal(secondFocus.lanes[0].paramId, 'fx:reverbMix');

  // Re-focusing cutoff promotes cutoff back to index 0 cleanly without duplicating
  const refocus = focusAutomationLaneForParam(secondFocus.lanes, 'trk_1', 'fx:filterCutoff', 8000);
  assert.equal(refocus.lanes.length, 2);
  assert.equal(refocus.lanes[0].paramId, 'fx:filterCutoff');

  // Live edit when playing & recordMode === 'off' keeps single-point lane synced instead of snapping back
  const synced = applyLiveKnobAutomationEdit({
    lanes: refocus.lanes,
    targetId: 'trk_1',
    paramId: 'fx:filterCutoff',
    domainValue: 9050,
    beat: 2.5,
    isPlaying: true,
    recordMode: 'off',
    isTouching: true,
    latchedActive: false,
  });
  assert.equal(synced.focusedLane.points.length, 1);
  assert.ok(Math.abs(denormalizeAutomationValue(synced.focusedLane, synced.focusedLane.points[0].value) - 9050) < 2);

  // Live edit when playing & recordMode === 'touch' writes live breakpoints along timeline
  const recorded = applyLiveKnobAutomationEdit({
    lanes: synced.lanes,
    targetId: 'trk_1',
    paramId: 'fx:filterCutoff',
    domainValue: 4000,
    beat: 4.0,
    isPlaying: true,
    recordMode: 'touch',
    isTouching: true,
    latchedActive: false,
  });
  assert.equal(recorded.focusedLane.points.length, 2);
  assert.equal(recorded.focusedLane.points[1].beat, 4);
});
