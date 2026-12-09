import test from 'node:test';
import assert from 'node:assert/strict';
import {
  commitOverlayAutomationLane,
  resolveTrackOverlayAutomationLane,
} from './automationOverlayMath';
import { createDefaultAutomationLane } from './automationEngine';

test('resolveTrackOverlayAutomationLane synthesizes virtual volume lane when track has no lanes', () => {
  const res = resolveTrackOverlayAutomationLane({
    trackId: 'trk_1',
    trackColor: '#57d99f',
    lanes: [],
    volume: 0.75,
  });

  assert.equal(res.isVirtual, true);
  assert.equal(res.lane.paramId, 'track:volume');
  assert.equal(res.lane.points.length, 1);
  assert.ok(Math.abs(res.lane.points[0].value - 0.75 / 1.2) < 1e-4);
});

test('resolveTrackOverlayAutomationLane prefers existing lane matching selectedParamId', () => {
  const panLane = createDefaultAutomationLane('trk_1', 'track:pan', 'Pan', '#38bdf8', -1, 1, 0);
  const res = resolveTrackOverlayAutomationLane({
    trackId: 'trk_1',
    lanes: [panLane],
    selectedParamId: 'track:pan',
  });

  assert.equal(res.isVirtual, false);
  assert.equal(res.lane.id, panLane.id);
});

test('commitOverlayAutomationLane materializes virtual lane cleanly without duplicating paramId', () => {
  const v = resolveTrackOverlayAutomationLane({
    trackId: 'trk_1',
    lanes: [],
    volume: 0.85,
  }).lane;
  const committed = commitOverlayAutomationLane([], v);
  assert.equal(committed.length, 1);

  const updated = { ...v, points: [{ id: 'p1', beat: 0, value: 0.4, curve: 'linear' as const, tension: 0 }] };
  const committed2 = commitOverlayAutomationLane(committed, updated);
  assert.equal(committed2.length, 1);
  assert.equal(committed2[0].points[0].value, 0.4);
});

test('resolveTrackOverlayAutomationLane prioritizes focused Universal Knob uknob:* on Master row', () => {
  const masterVol = createDefaultAutomationLane('master', 'master:volume', 'Master Vol', '#57d99f', 0, 1.2, 0.85);
  const macro1 = createDefaultAutomationLane('master', 'uknob:macro_1', 'Filter Sweep', '#38bdf8', 0, 1, 0.5);
  const res = resolveTrackOverlayAutomationLane({
    trackId: 'master',
    isMaster: true,
    lanes: [masterVol, macro1],
    selectedParamId: 'master:volume',
    focusedParamId: 'uknob:macro_1',
    volume: 0.85,
  });

  assert.equal(res.isVirtual, false);
  assert.equal(res.lane.paramId, 'uknob:macro_1');
  assert.equal(res.lane.paramLabel, 'Filter Sweep');
});

