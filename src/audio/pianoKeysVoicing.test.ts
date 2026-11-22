import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SET1_PIANO_VOICING_PROFILES,
  VoicePoolTracker,
  buildAsymmetricBarkCurve,
  computeDynamicGain,
  computeDynamicNoteCutoffHz,
  computeKeyClickVelocity,
  computeWurlitzerBarkDrive,
  resolveSet1VoicingProfile,
  selectAudioRuntimeMode,
  stepSmoothedParameter,
} from './pianoKeysVoicing';

test('All 7 Set 1 Pianos & Keys presets map cleanly with distinct GM Bank/Prog & distinct acoustic/EP characters', () => {
  assert.equal(SET1_PIANO_VOICING_PROFILES.length, 7);

  const expected = [
    { skinId: 'concert_grand', bank: 0, prog: 0, archetype: 'acoustic_grand' },
    { skinId: 'bright_pop', bank: 0, prog: 1, archetype: 'acoustic_bright' },
    { skinId: 'soft_felt', bank: 0, prog: 3, archetype: 'acoustic_felt' },
    { skinId: 'classic_rhodes', bank: 0, prog: 4, archetype: 'rhodes_tine' },
    { skinId: 'wurlitzer', bank: 0, prog: 5, archetype: 'wurlitzer_reed' },
    { skinId: 'fm_dx7', bank: 8, prog: 5, archetype: 'dx7_fm' },
    { skinId: 'clavinet', bank: 0, prog: 7, archetype: 'clavinet_pluck' },
  ];

  for (const e of expected) {
    const resolvedByGm = resolveSet1VoicingProfile({ gmBank: e.bank, gmProgram: e.prog });
    assert.ok(resolvedByGm, `Expected profile for Bank ${e.bank} Prog ${e.prog}`);
    assert.equal(resolvedByGm.skinId, e.skinId);
    assert.equal(resolvedByGm.archetype, e.archetype);

    const bySf = resolveSet1VoicingProfile({ soundfontInstrumentId: resolvedByGm.soundfontId });
    assert.equal(bySf?.skinId, e.skinId);
  }
});

test('Dynamic voicing rules differentiate Felt, Bright Pop, Concert Grand, Rhodes, Wurlitzer, DX7 & Clavinet', () => {
  const grand = resolveSet1VoicingProfile({ skinId: 'concert_grand' })!;
  const bright = resolveSet1VoicingProfile({ skinId: 'bright_pop' })!;
  const felt = resolveSet1VoicingProfile({ skinId: 'soft_felt' })!;
  const rhodes = resolveSet1VoicingProfile({ skinId: 'classic_rhodes' })!;
  const wurli = resolveSet1VoicingProfile({ skinId: 'wurlitzer' })!;
  const dx7 = resolveSet1VoicingProfile({ skinId: 'fm_dx7' })!;
  const clav = resolveSet1VoicingProfile({ skinId: 'clavinet' })!;

  // Soft velocity Concert Grand stays warm/round, hard hit opens up cleanly
  const grandSoftCut = computeDynamicNoteCutoffHz(grand, 60, 0.2);
  const grandHardCut = computeDynamicNoteCutoffHz(grand, 60, 1.0);
  assert.ok(grandHardCut > grandSoftCut * 2.5);

  // Soft Felt rolls off highs substantially vs Bright Pop
  const feltCut = computeDynamicNoteCutoffHz(felt, 60, 0.9);
  const brightCut = computeDynamicNoteCutoffHz(bright, 60, 0.9);
  assert.ok(feltCut < 3000 && brightCut > 10000);

  // Rhodes has stereo auto-pan tremolo; Clavinet has snappy tight decay & highpass
  assert.ok(rhodes.stereoAutoPanDepth > 0.25 && rhodes.tremoloRateHz > 3);
  assert.ok(clav.releaseSec < 0.22 && clav.highpassHz > 150);

  // Wurlitzer stays clean at soft velocity and gains reed bark drive at high velocity
  assert.equal(computeWurlitzerBarkDrive(wurli, 0.25), 0);
  assert.ok(computeWurlitzerBarkDrive(wurli, 1.0) > 0.45);
  const barkCurve = buildAsymmetricBarkCurve(0.65, 129);
  assert.ok(barkCurve[64] <= 0.01 && barkCurve[64] >= -0.01);

  // DX7 has high-ratio FM bell tines & chorus shimmer
  assert.ok(dx7.fmRatio >= 14 && dx7.chorusShimmerCents > 4);

  // Velocity scaling respects gentler vs harder touches
  assert.ok(computeDynamicGain(grand, 0.9) > computeDynamicGain(grand, 0.3) * 2.5);
});

test('VoicePoolTracker caps polyphony cleanly, prioritizes released/sustained voices, and handles CC 64 without stuck notes', () => {
  const pool = new VoicePoolTracker(4, 3);

  // Fill 4 voices
  assert.deepEqual(pool.allocateVoice('t1_60', 't1', 60, 100).stolenKeys, []);
  assert.deepEqual(pool.allocateVoice('t1_64', 't1', 64, 100).stolenKeys, []);
  assert.deepEqual(pool.allocateVoice('t1_67', 't1', 67, 100).stolenKeys, []);
  assert.deepEqual(pool.allocateVoice('t1_71', 't1', 71, 100).stolenKeys, []);
  assert.equal(pool.getVoiceCount(), 4);

  // Sustain pedal engages on track t1; releasing 64 and 67 holds them silently under pedal
  pool.setSustain('t1', true);
  assert.equal(pool.isSustainHeld('t1'), true);
  const rel64 = pool.requestRelease('t1_64', 't1', true);
  assert.equal(rel64.heldByPedal, true);
  assert.deepEqual(rel64.releaseKeys, []);

  // Mark 71 released directly (e.g. non-pedal)
  const rel71 = pool.requestRelease('t1_71', 't1', false);
  assert.equal(rel71.heldByPedal, false);
  assert.deepEqual(rel71.releaseKeys, ['t1_71']);

  // Adding a 5th voice steals the already-released voice ('t1_71') before active or sustained voices!
  const steal1 = pool.allocateVoice('t1_72', 't1', 72, 110);
  assert.deepEqual(steal1.stolenKeys, ['t1_71']);
  assert.equal(pool.getVoiceCount(), 4);

  // Adding a 6th voice steals the sustained voice ('t1_64') before held active notes
  const steal2 = pool.allocateVoice('t1_74', 't1', 74, 110);
  assert.deepEqual(steal2.stolenKeys, ['t1_64']);

  // Holding sustain across more releases enforces maxSustainedPerTrack cleanly
  pool.requestRelease('t1_60', 't1', true);
  const activeSnap = pool.getActiveNotesForTrack('t1');
  assert.equal(activeSnap.get(60)?.sustained, true);
  assert.equal(activeSnap.get(72)?.sustained, false);

  // Releasing sustain returns remaining sustained notes to release
  const releasedFromPedal = pool.setSustain('t1', false);
  assert.deepEqual(releasedFromPedal, ['t1_60']);
  assert.equal(pool.getActiveNotesForTrack('t1').has(60), false);
});

test('Click Y velocity, parameter smoothing, and dual-runtime selector behave deterministically', () => {
  const softTouch = computeKeyClickVelocity(0.05, 100);
  const hardTouch = computeKeyClickVelocity(0.98, 100);
  assert.ok(hardTouch > softTouch + 50);

  const flatSens = computeKeyClickVelocity(0.1, 0);
  assert.equal(flatSens, 100);

  let smoothed = 1000;
  for (let i = 0; i < 16; i++) {
    smoothed = stepSmoothedParameter(smoothed, 5000, 0.25);
  }
  assert.ok(smoothed > 4950 && smoothed <= 5000);

  assert.equal(selectAudioRuntimeMode({ isElectronNative: true, sf3Ready: true }), 'desktop_native');
  assert.equal(selectAudioRuntimeMode({ isElectronNative: false, sf3Ready: true }), 'sf3_worklet');
  assert.equal(selectAudioRuntimeMode({ isElectronNative: false, sf3Ready: false }), 'webaudio_fallback');
});
