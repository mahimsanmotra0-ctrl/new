import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeStereoMatrixGains,
  faderNormalizedToGain,
  formatMixerDbReadout,
  gainToFaderNormalized,
  meterPercentToDbReadout,
  resolvePrimaryTabForTrackDoubleClick,
  toggleTrackSendLink,
} from './mixerRoutingMath';

test('gainToFaderNormalized and faderNormalizedToGain invert cleanly and snap unity 0 dB', () => {
  const unityNorm = gainToFaderNormalized(1.0);
  assert.ok(unityNorm > 0.8 && unityNorm < 0.95);
  assert.equal(faderNormalizedToGain(unityNorm), 1.0);
  assert.equal(faderNormalizedToGain(0), 0);
  assert.equal(faderNormalizedToGain(1), 1.2);
  assert.equal(formatMixerDbReadout(1.0), '0.0');
  assert.equal(formatMixerDbReadout(0), '-inf');
  assert.equal(meterPercentToDbReadout(0), '-inf');
});

test('computeStereoMatrixGains implements neutral, mono collapse, wide separation, swap, and phase invert', () => {
  const neutral = computeStereoMatrixGains({});
  assert.deepEqual(neutral, { ll: 1, lr: 0, rl: 0, rr: 1 });

  const inverted = computeStereoMatrixGains({ phaseInvert: true });
  assert.deepEqual(inverted, { ll: -1, lr: -0, rl: -0, rr: -1 });

  const swapped = computeStereoMatrixGains({ swapStereo: true });
  assert.deepEqual(swapped, { ll: 0, lr: 1, rl: 1, rr: 0 });

  const mono = computeStereoMatrixGains({ stereoSeparation: -1 });
  assert.deepEqual(mono, { ll: 0.5, lr: 0.5, rl: 0.5, rr: 0.5 });

  const wide = computeStereoMatrixGains({ stereoSeparation: 1 });
  assert.ok(wide.ll > 1.2 && wide.lr < -0.2);
});

test('toggleTrackSendLink creates and removes send routes cleanly', () => {
  const added = toggleTrackSendLink(undefined, 'ret_a', 0.5);
  assert.deepEqual(added, { ret_a: { level: 0.5, preFader: false } });
  const removed = toggleTrackSendLink(added, 'ret_a', 0.5);
  assert.deepEqual(removed, {});
});

test('resolvePrimaryTabForTrackDoubleClick opens main view per track type', () => {
  assert.equal(
    resolvePrimaryTabForTrackDoubleClick({
      type: 'midi',
      instrumentType: 'piano',
      keyInstrumentId: 'grand_piano',
    }),
    'piano'
  );
  assert.equal(
    resolvePrimaryTabForTrackDoubleClick({
      type: 'midi',
      instrumentType: 'drums',
    }),
    'drumlanes'
  );
  assert.equal(
    resolvePrimaryTabForTrackDoubleClick({
      type: 'midi',
      instrumentType: 'synth',
      isSequencerTrack: true,
    }),
    'sequencer'
  );
  assert.equal(
    resolvePrimaryTabForTrackDoubleClick({
      type: 'audio',
      instrumentType: 'sampler',
    }),
    'simpler'
  );
  assert.equal(
    resolvePrimaryTabForTrackDoubleClick(
      { type: 'audio', instrumentType: 'sampler' },
      { clipKind: 'audio', openPitchEditor: true }
    ),
    'pitcheditor'
  );
});

test('computeAdaptiveMixerDensity dynamically adapts console module density to mixer height', async () => {
  const { computeAdaptiveMixerDensity } = await import('./mixerRoutingMath');
  const fullMatrix = {
    showIo: true,
    showConsoleStrip: true,
    showFxSlots: true,
    showTrackDelay: true,
    showCrossfader: true,
    showCurrentTrack: true,
  };

  const micro = computeAdaptiveMixerDensity(142, fullMatrix);
  assert.equal(micro.tier, 'micro');
  assert.equal(micro.showIo, false);
  assert.equal(micro.showFxSlots, false);
  assert.equal(micro.showPanKnob, true);
  assert.equal(micro.showRoutingJack, false);
  assert.ok(micro.faderHeightPx >= 38 && micro.faderHeightPx <= 70);

  const compact = computeAdaptiveMixerDensity(205, fullMatrix);
  assert.equal(compact.tier, 'compact');
  assert.equal(compact.showDbReadoutBadge, true);
  assert.equal(compact.showRoutingJack, true);
  assert.equal(compact.showFxSlots, false);

  const standard = computeAdaptiveMixerDensity(284, fullMatrix);
  assert.equal(standard.tier, 'standard');
  assert.equal(standard.showIo, true);
  assert.equal(standard.showFxSlots, true);
  assert.equal(standard.showConsoleStrip, true);

  const expanded = computeAdaptiveMixerDensity(420, fullMatrix);
  assert.equal(expanded.tier, 'expanded');
  assert.equal(expanded.showCrossfaderAssign, true);
  assert.equal(expanded.showTrackDelay, true);
  assert.equal(expanded.showCurrentTrack, true);
  assert.ok(expanded.faderHeightPx >= 110);
});

