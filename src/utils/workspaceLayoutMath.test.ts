import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampBottomInspectorWidth,
  clampTrackControlsWidth,
  DEFAULT_BOTTOM_INSPECTOR_WIDTH_PX,
  DEFAULT_TRACK_CONTROLS_WIDTH_PX,
  getAvailableTabsForTrack,
  MAX_TRACK_CONTROLS_WIDTH_PX,
  MIN_BOTTOM_INSPECTOR_WIDTH_PX,
  MIN_TRACK_CONTROLS_WIDTH_PX,
} from './workspaceLayoutMath';

test('clampTrackControlsWidth clamps safely within side-resize bounds', () => {
  assert.equal(clampTrackControlsWidth(120), MIN_TRACK_CONTROLS_WIDTH_PX);
  assert.equal(clampTrackControlsWidth(324.4), 324);
  assert.equal(clampTrackControlsWidth(700), MAX_TRACK_CONTROLS_WIDTH_PX);
  assert.equal(clampTrackControlsWidth(Number.NaN), DEFAULT_TRACK_CONTROLS_WIDTH_PX);
});

test('clampBottomInspectorWidth clamps within viewport-aware bounds', () => {
  assert.equal(clampBottomInspectorWidth(100, 1440), MIN_BOTTOM_INSPECTOR_WIDTH_PX);
  assert.equal(clampBottomInspectorWidth(480, 1440), 480);
  assert.equal(clampBottomInspectorWidth(1200, 1000), 680);
  assert.equal(clampBottomInspectorWidth(Number.NaN, 1440), DEFAULT_BOTTOM_INSPECTOR_WIDTH_PX);
});

test('getAvailableTabsForTrack includes pitcheditor and hides piano/sequencer/letsplay/drumrack for pure loaded audio tracks', () => {
  const audioTabs = getAvailableTabsForTrack({
    type: 'audio',
    instrumentType: 'sampler',
    sampleBufferId: 'buf_123',
  });
  assert.deepEqual(audioTabs, ['simpler', 'pitcheditor', 'fx', 'equalizer', 'spectrum']);
  assert.equal(audioTabs.includes('piano'), false);
  assert.equal(audioTabs.includes('sequencer'), false);
  assert.equal(audioTabs.includes('letsplay'), false);
  assert.equal(audioTabs.includes('drumrack'), false);
});

test('getAvailableTabsForTrack keeps instrument/piano/sequencer tabs for MIDI tracks', () => {
  const samplerMidiTabs = getAvailableTabsForTrack({
    type: 'midi',
    instrumentType: 'sampler',
    sampleBufferId: 'buf_123',
  });
  assert.equal(samplerMidiTabs.includes('piano'), true);
  assert.equal(samplerMidiTabs.includes('letsplay'), true);

  const drumTabs = getAvailableTabsForTrack({
    type: 'midi',
    instrumentType: 'drums',
  });
  assert.equal(drumTabs.includes('drumrack'), true);
  assert.equal(drumTabs.includes('sequencer'), true);
});
