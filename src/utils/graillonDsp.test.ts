import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bitmaskToNoteMatrix,
  buildNoteMatrixFromScale,
  createDefaultGraillonConfig,
  fxParamsToGraillonConfig,
  GRAILLON_ENGINE_CHARACTERS,
  GRAILLON_FACTORY_PRESETS,
  graillonConfigToFxParams,
  noteMatrixToBitmask,
  processGraillonPcmChannels,
  snapMidiWithNoteMatrix,
} from './graillonDsp';
import { renderEditedBlobsToPcmChannels, createSyntheticVocalBlobs } from './pitchDetection';
import { createDefaultPitchScaleConfig, DEFAULT_PITCH_MACROS } from './pitchEditorMath';
import { createMasterFxCard } from './masterFxRack';
import { summarizeClipFxForDsp } from './fxDropRouting';

test('buildNoteMatrixFromScale & bitmask helpers round-trip cleanly', () => {
  const cMaj = createDefaultPitchScaleConfig(0, 'major');
  const mat = buildNoteMatrixFromScale(cMaj);
  assert.equal(mat.length, 12);
  // C major: C, D, E, F, G, A, B enabled; sharps disabled
  assert.equal(mat[0], true);
  assert.equal(mat[1], false);
  assert.equal(mat[4], true);
  assert.equal(mat[6], false);

  const mask = noteMatrixToBitmask(mat);
  const decoded = bitmaskToNoteMatrix(mask);
  assert.deepEqual(decoded, mat);
});

test('snapMidiWithNoteMatrix snaps pitch classes and smooths with Inertia', () => {
  const cMaj = buildNoteMatrixFromScale(createDefaultPitchScaleConfig(0, 'major'));
  // C#4 (61.2) -> snaps toward C4 (60) or D4 (62); at 100% instant snap without inertia
  const snapped = snapMidiWithNoteMatrix(61.2, cMaj, 100, undefined, 0, 0.02);
  assert.equal(snapped, 62); // closest C major degree to 61.2 is D4 (62)

  // With inertia = 60ms from prev=60.0, trajectory moves partially instead of jumping abruptly
  const slewed = snapMidiWithNoteMatrix(62.0, cMaj, 100, 60.0, 60, 0.02);
  assert.ok(slewed > 60.05 && slewed < 61.5, `Expected smoothed slew, got ${slewed}`);
});

test('graillonConfigToFxParams & fxParamsToGraillonConfig preserve all parameters', () => {
  const preset = GRAILLON_FACTORY_PRESETS.find((p) => p.name === 'PTM Cyber Robot');
  assert.ok(preset);
  const cfg = {
    ...createDefaultGraillonConfig(),
    ...preset.config,
    enabled: true,
  };
  const params = graillonConfigToFxParams(cfg);
  const roundTrip = fxParamsToGraillonConfig(params, cfg.dryWetMix, true, preset.name);
  assert.equal(roundTrip.engineMode, cfg.engineMode);
  assert.equal(roundTrip.ptmAmount, cfg.ptmAmount);
  assert.equal(roundTrip.bitcrusherAmount, cfg.bitcrusherAmount);
  assert.equal(roundTrip.preserveFormants, cfg.preserveFormants);
  assert.deepEqual(roundTrip.noteMatrix, cfg.noteMatrix);
});

test('processGraillonPcmChannels supports G2/G3/I2 engines, Gate, PTM, Sub-Octave, and Doubler safely', () => {
  const sr = 44100;
  const len = Math.round(sr * 0.4);
  const toneL = new Float32Array(len);
  const toneR = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const s = Math.sin((2 * Math.PI * 220 * i) / sr) * 0.45;
    toneL[i] = s;
    toneR[i] = s;
  }

  // Disabled returns untouched channels
  const bypassed = processGraillonPcmChannels({
    channels: [toneL, toneR],
    sampleRate: sr,
    config: createDefaultGraillonConfig(),
  });
  assert.equal(bypassed[0], toneL);

  // Active I2 + Doubler + Sub-Octave + PTM + Preamp renders bounded stereo differences
  assert.ok(GRAILLON_ENGINE_CHARACTERS.i2.bassPreserveFactor > GRAILLON_ENGINE_CHARACTERS.g2.bassPreserveFactor);
  const activeCfg = {
    ...createDefaultGraillonConfig(),
    enabled: true,
    engineMode: 'i2' as const,
    pitchShiftSt: -3,
    subOctaveMix: 55,
    ptmAmount: 45,
    doublerMix: 65,
    chorusMix: 30,
    preampDrive: 35,
    fetOptoComp: 45,
    bitcrusherAmount: 20,
    lowCutHz: 80,
    dryWetMix: 100,
  };
  const wet = processGraillonPcmChannels({
    channels: [toneL, toneR],
    sampleRate: sr,
    config: activeCfg,
  });
  assert.equal(wet.length, 2);
  assert.equal(wet[0].length, len);
  let maxAbs = 0;
  let stereoDiff = 0;
  for (let i = 0; i < len; i++) {
    assert.ok(!Number.isNaN(wet[0][i]) && !Number.isNaN(wet[1][i]));
    maxAbs = Math.max(maxAbs, Math.abs(wet[0][i]), Math.abs(wet[1][i]));
    stereoDiff += Math.abs(wet[0][i] - wet[1][i]);
  }
  assert.ok(maxAbs > 0.05 && maxAbs <= 0.99);
  assert.ok(stereoDiff > 0.5, 'Doubler + Chorus should create genuine L/R stereo width');

  // Gate squelches ultra-quiet hiss when threshold is high
  const quiet = new Float32Array(len).fill(0.01);
  const gated = processGraillonPcmChannels({
    channels: [quiet, quiet],
    sampleRate: sr,
    config: { ...createDefaultGraillonConfig(), enabled: true, gateThresholdDb: -12 },
  });
  assert.ok(Math.abs(gated[0][len - 1]) < 0.002, 'Vocal gate should attenuate quiet noise tail');
});

test('renderEditedBlobsToPcmChannels applies Graillon 3 FX cleanly when enabled', () => {
  const scale = createDefaultPitchScaleConfig(0, 'minor');
  const blobs = createSyntheticVocalBlobs({
    clipId: 'c1',
    durationSec: 1.5,
    scaleConfig: scale,
    algorithmMode: 'melodic_vocal',
  });
  const baseOut = renderEditedBlobsToPcmChannels({
    sampleRate: 22050,
    durationSec: 1.5,
    blobs,
    macros: DEFAULT_PITCH_MACROS,
    scaleConfig: scale,
  });
  const grailOut = renderEditedBlobsToPcmChannels({
    sampleRate: 22050,
    durationSec: 1.5,
    blobs,
    macros: DEFAULT_PITCH_MACROS,
    scaleConfig: scale,
    graillonFx: {
      ...createDefaultGraillonConfig(scale),
      enabled: true,
      engineMode: 'g3',
      ptmAmount: 65,
      preampDrive: 40,
      doublerMix: 50,
    },
  });
  assert.equal(baseOut.channels[0].length, grailOut.channels[0].length);
  let diff = 0;
  for (let i = 0; i < baseOut.channels[0].length; i++) {
    diff += Math.abs(baseOut.channels[0][i] - grailOut.channels[0][i]);
  }
  assert.ok(diff > 1.0, 'Graillon FX should audibly shape bounced commit audio');
});

test('summarizeClipFxForDsp propagates Graillon Vocal Shifter card config onto audio clip DSP', () => {
  const card = createMasterFxCard('graillon_vocal', 'PTM Cyber Robot');
  const summary = summarizeClipFxForDsp([card]);
  assert.ok(summary);
  assert.ok(summary.graillonConfig);
  assert.equal(summary.graillonConfig.enabled, true);
  assert.equal(summary.graillonConfig.ptmAmount, 76);
  assert.ok(summary.highpassHz >= 100);
});
