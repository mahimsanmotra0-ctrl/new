import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ANALOG_LFO_TARGETS,
  GROUP_C_SYNTH_INSTRUMENTS,
  computeArpNoteSequence,
  computeCloudMorphLayers,
  computeFmSpectrumBars,
  computeSuperSawVoiceLines,
  computeSvfFilterResponse,
  createDefaultSynthInstrumentSettings,
  formatEnvelopeTime,
  normalizeChipSteps,
  quantizeBitcrushSample,
  sampleChiptunePulseWave,
  svfNormalizedCoordsToParams,
  svfParamsToNormalizedCoords,
} from './synthInstruments';

test('Group C catalog defines all 5 Synths & Leads with valid factory defaults', () => {
  assert.equal(GROUP_C_SYNTH_INSTRUMENTS.length, 5);
  const ids = GROUP_C_SYNTH_INSTRUMENTS.map((i) => i.id);
  assert.deepEqual(ids, [
    'supersaw_lead',
    'analog_poly',
    'fm_crystal_bell',
    'warm_ambient_pad',
    'chiptune_retro',
  ]);

  const sawDefaults = createDefaultSynthInstrumentSettings('supersaw_lead');
  assert.equal(sawDefaults.unisonVoices, 7);

  const chipDefaults = createDefaultSynthInstrumentSettings('chiptune_retro');
  assert.equal(chipDefaults.chipSteps?.length, 16);
  assert.equal(chipDefaults.bitcrushBits, 4);
  assert.equal(ANALOG_LFO_TARGETS.includes('Filter Cutoff'), true);
});

test('SuperSaw voice lines fan out when stereo/detune width increases and collapse at zero width', () => {
  const collapsed = computeSuperSawVoiceLines({
    unisonVoices: 7,
    detuneSpreadPct: 0,
    stereoSpreadPct: 0,
    hpfCutoffHz: 110,
    phaseSec: 0,
  });
  const fanned = computeSuperSawVoiceLines({
    unisonVoices: 7,
    detuneSpreadPct: 80,
    stereoSpreadPct: 100,
    hpfCutoffHz: 110,
    phaseSec: 0,
  });

  assert.equal(collapsed.lines.length, 7);
  assert.equal(fanned.lines.length, 7);
  assert.equal(collapsed.fanSpanPx, 0);
  assert.ok(fanned.fanSpanPx > 50, 'Full stereo + detune spread should fan out lines visibly');

  const voices3 = computeSuperSawVoiceLines({
    unisonVoices: 3,
    detuneSpreadPct: 50,
    stereoSpreadPct: 60,
    hpfCutoffHz: 80,
    phaseSec: 0,
  });
  assert.equal(voices3.lines.filter((l) => l.active).length, 3);

  const voices9 = computeSuperSawVoiceLines({
    unisonVoices: 9,
    detuneSpreadPct: 50,
    stereoSpreadPct: 60,
    hpfCutoffHz: 80,
    phaseSec: 0,
  });
  assert.equal(voices9.lines.length, 9);
  assert.equal(voices9.lines.filter((l) => l.active).length, 9);
});

test('Analog Poly SVF filter response calculates resonance peak and round-trips draggable handle coords', () => {
  const curveLow = computeSvfFilterResponse(800, 1.0, 32);
  const curveRes = computeSvfFilterResponse(800, 9.5, 32);

  const maxDbLow = Math.max(...curveLow.map((p) => p.db));
  const maxDbRes = Math.max(...curveRes.map((p) => p.db));
  assert.ok(maxDbRes > maxDbLow + 10, 'Higher resonance Q should raise resonant peak dB');
  // High frequencies above cutoff should roll off sharply
  assert.ok(curveLow[curveLow.length - 1].db < -20);

  const coords = svfParamsToNormalizedCoords(3600, 4.2);
  const back = svfNormalizedCoordsToParams(coords.xNorm, coords.yNorm);
  assert.ok(Math.abs(back.cutoffHz - 3600) < 120);
  assert.ok(Math.abs(back.resonanceQ - 4.2) < 0.2);

  assert.equal(formatEnvelopeTime(0.045), '45 ms');
  assert.equal(formatEnvelopeTime(2.4), '2.40 s');
});

test('FM Crystal Bell spectrum bars decay rapidly over time and shimmer boosts upper partials', () => {
  const early = computeFmSpectrumBars({
    fmRatio: 3.5,
    modDecayMs: 320,
    shimmerAirBoost: 70,
    pitchEnvDepth: 7,
    ageSec: 0.02,
    numBars: 16,
  });
  const decayed = computeFmSpectrumBars({
    fmRatio: 3.5,
    modDecayMs: 320,
    shimmerAirBoost: 70,
    pitchEnvDepth: 7,
    ageSec: 0.9,
    numBars: 16,
  });

  assert.equal(early.length, 16);
  assert.ok(early[6] > decayed[6], 'Upper harmonic bar should decay quickly over time');

  const dull = computeFmSpectrumBars({
    fmRatio: 3.5,
    modDecayMs: 320,
    shimmerAirBoost: 0,
    pitchEnvDepth: 0,
    ageSec: 0.05,
    numBars: 16,
  });
  const bright = computeFmSpectrumBars({
    fmRatio: 3.5,
    modDecayMs: 320,
    shimmerAirBoost: 100,
    pitchEnvDepth: 0,
    ageSec: 0.05,
    numBars: 16,
  });
  assert.ok(bright[14] > dull[14], 'Shimmer/Air boost should elevate upper harmonics');
});

test('Warm Ambient Pad cloud layers morph over time based on LFO drift rate', () => {
  const t0 = computeCloudMorphLayers({
    driftHz: 0.4,
    attackSec: 6.5,
    chorusMixPct: 70,
    airBoostDb: 6,
    timeSec: 0,
  });
  const t1 = computeCloudMorphLayers({
    driftHz: 0.4,
    attackSec: 6.5,
    chorusMixPct: 70,
    airBoostDb: 6,
    timeSec: 0.8,
  });
  assert.equal(t0.length, 4);
  assert.notEqual(t0[0].cx, t1[0].cx);
  assert.notEqual(t0[1].ry, t1[1].ry);
});

test('Chiptune PWM & Bitcrush quantize waveforms cleanly into 2..8-bit steps', () => {
  // 2-bit bitcrush has only 4 discrete output levels (-1, -0.333, 0.333, 1)
  const samples = [-0.9, -0.2, 0.1, 0.85].map((s) => quantizeBitcrushSample(s, 2));
  const uniqueLevels = new Set(samples.map((v) => v.toFixed(3)));
  assert.ok(uniqueLevels.size <= 4);

  const narrowPwm = sampleChiptunePulseWave(15, 4, 48);
  const widePwm = sampleChiptunePulseWave(75, 4, 48);
  assert.equal(narrowPwm.length, 49);
  const narrowHighs = narrowPwm.filter((p) => p.yNorm > 0).length;
  const wideHighs = widePwm.filter((p) => p.yNorm > 0).length;
  assert.ok(wideHighs > narrowHighs, 'Higher PWM duty cycle should produce wider positive pulse');

  assert.equal(normalizeChipSteps([true, false]).length, 16);
  assert.deepEqual(computeArpNoteSequence('Up').slice(0, 2), [0, 3]);
  assert.deepEqual(computeArpNoteSequence('Down').slice(0, 2), [12, 10]);
});
