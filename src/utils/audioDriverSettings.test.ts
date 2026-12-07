import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_AUDIO_SETTINGS,
  calculateLatencyStats,
  filterPreferenceCategories,
  mergeAudioSettingsState,
} from './audioDriverSettings';

test('mergeAudioSettingsState preserves nested defaults cleanly', () => {
  const merged = mergeAudioSettingsState(DEFAULT_AUDIO_SETTINGS, {
    bufferSize: 256,
    recording: {
      ...DEFAULT_AUDIO_SETTINGS.recording!,
      defaultChannelMode: 'stereo',
      countInBars: 1,
    },
    workflow: {
      ...DEFAULT_AUDIO_SETTINGS.workflow!,
      knobAutomationAutoCloseDelayMs: 3000,
    },
  });

  assert.equal(merged.bufferSize, 256);
  assert.equal(merged.sampleRate, 48000);
  assert.equal(merged.recording?.defaultChannelMode, 'stereo');
  assert.equal(merged.recording?.countInBars, 1);
  assert.equal(merged.workflow?.knobAutomationAutoCloseEnabled, true);
  assert.equal(merged.workflow?.knobAutomationAutoCloseDelayMs, 3000);
});

test('filterPreferenceCategories matches Ableton-style categories by keywords', () => {
  const all = filterPreferenceCategories('');
  assert.equal(all.length, 7);

  const micMatches = filterPreferenceCategories('mic');
  assert.ok(micMatches.some((c) => c.id === 'recording'));

  const warpMatches = filterPreferenceCategories('auto-close');
  assert.ok(warpMatches.some((c) => c.id === 'warp'));

  const themeMatches = filterPreferenceCategories('glow');
  assert.ok(themeMatches.some((c) => c.id === 'look'));
});

test('calculateLatencyStats computes valid input, output, and roundtrip ms', () => {
  const stats = calculateLatencyStats(48000, 128);
  assert.ok(stats.bufferDurationMs > 2.6 && stats.bufferDurationMs < 2.7);
  assert.ok(stats.roundTripLatencyMs > stats.outputLatencyMs);
});
