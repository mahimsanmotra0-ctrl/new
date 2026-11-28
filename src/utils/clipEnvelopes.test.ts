import test from 'node:test';
import assert from 'node:assert/strict';
import type { ClipEnvelopeLane, MidiNote, Track } from '../types/daw';
import {
  applyMpeGlidePresetToNote,
  applyStampToClipEnvelopeLane,
  compilePencilStrokeToEnvelopePoints,
  computeEnvelopeSegmentMidpoint,
  computePolyrhythmicRepeatCycles,
  computeVisibleEnvelopeBeatWindow,
  evaluateClipEnvelopeAtBeat,
  evaluateNoteMpeAtRelBeat,
  formatEnvelopeReadout,
  generateClipEnvelopeStamp,
  normToRelativeOffsetPct,
  quantizeEnvelopeBeat,
  relativeOffsetPctToNorm,
  resolveClipEnvelopeDevices,
  snapSemitoneValue,
  updateEnvelopeSegmentTension,
  upsertNoteMpePoint,
  wrapBeatIntoEnvelopeLoop,
} from './clipEnvelopes';

const mockTrack: Track = {
  id: 'trk_1',
  name: 'Lead Synth',
  type: 'midi',
  color: '#57d99f',
  volume: 0.9,
  pan: 0,
  mute: false,
  solo: false,
  instrumentType: 'lead',
  waveform: 'sawtooth',
  attack: 0.01,
  release: 0.2,
  fx: { filterCutoff: 12000, reverbMix: 0 },
  masterFxChain: [
    {
      kind: 'effect',
      instanceId: 'fx_eq_1',
      effectId: 'parametric_eq',
      enabled: true,
      collapsed: false,
      presetName: 'Default',
      inputGainDb: 0,
      outputGainDb: 0,
      mix: 100,
      activeSlot: 'A',
      paramsA: { tilt: 0 },
      paramsB: { tilt: 0 },
    },
  ],
  notes: [],
};

test('Ableton dual Device & Parameter chooser marks real active envelopes only', () => {
  const emptyDevices = resolveClipEnvelopeDevices({
    track: mockTrack,
    mode: 'clip_modulation',
    existingEnvelopes: [],
  });
  assert.ok(emptyDevices.some((d) => d.id === 'clip'));
  assert.ok(emptyDevices.some((d) => d.id === 'universal'));
  assert.ok(emptyDevices.some((d) => d.id === 'fx:fx_eq_1'));
  assert.equal(
    emptyDevices.some((d) => d.hasActiveEnvelope),
    false
  );

  const activeLane: ClipEnvelopeLane = {
    id: 'cenv_universal_filter',
    mode: 'clip_modulation',
    deviceId: 'universal',
    deviceCategory: 'universal',
    deviceLabel: 'Universal Knobs',
    paramId: 'uknob:uknob_char_filter',
    paramLabel: 'Filter Cutoff',
    bipolar: true,
    min: -100,
    max: 100,
    unit: '%',
    loopEnabled: false,
    loopStartBeat: 0,
    loopEndBeat: 16,
    enabled: true,
    points: [{ id: 'p1', beat: 0, value: 0.8, curve: 'linear', tension: 0 }],
  };

  const withActive = resolveClipEnvelopeDevices({
    track: mockTrack,
    mode: 'clip_modulation',
    existingEnvelopes: [activeLane],
  });
  const uniDev = withActive.find((d) => d.id === 'universal');
  const clipDev = withActive.find((d) => d.id === 'clip');
  assert.equal(uniDev?.hasActiveEnvelope, true);
  assert.equal(clipDev?.hasActiveEnvelope, false);
  assert.equal(
    uniDev?.params.find((p) => p.id === 'uknob:uknob_char_filter')?.hasActiveEnvelope,
    true
  );
  assert.equal(
    uniDev?.params.find((p) => p.id === 'uknob:uknob_char_drive')?.hasActiveEnvelope,
    false
  );
});

test('Relative modulation bipolar offset conversion centers at 0% = 0.5', () => {
  assert.equal(normToRelativeOffsetPct(0.5), 0);
  assert.equal(normToRelativeOffsetPct(1), 100);
  assert.equal(normToRelativeOffsetPct(0), -100);
  assert.equal(relativeOffsetPctToNorm(0), 0.5);
  assert.equal(relativeOffsetPctToNorm(-50), 0.25);
  assert.equal(
    formatEnvelopeReadout({ bipolar: true, min: -100, max: 100, unit: '%' }, 0.75),
    '+50%'
  );
});

test('Polyrhythmic loop wrapping repeats 3/4 envelope inside 4/4 clip seamlessly', () => {
  assert.equal(wrapBeatIntoEnvelopeLoop(0, 0, 3, true), 0);
  assert.equal(wrapBeatIntoEnvelopeLoop(1.5, 0, 3, true), 1.5);
  assert.equal(wrapBeatIntoEnvelopeLoop(3, 0, 3, true), 0);
  assert.equal(wrapBeatIntoEnvelopeLoop(4.5, 0, 3, true), 1.5);
  assert.equal(wrapBeatIntoEnvelopeLoop(10.25, 0, 3, true), 1.25);
  assert.equal(wrapBeatIntoEnvelopeLoop(10.25, 0, 3, false), 10.25);

  const lane: ClipEnvelopeLane = {
    id: 'cenv_poly',
    mode: 'clip_modulation',
    deviceId: 'mixer',
    deviceCategory: 'mixer',
    deviceLabel: 'Track Mixer',
    paramId: 'fx:filterCutoff',
    paramLabel: 'Filter Cutoff',
    bipolar: true,
    min: -100,
    max: 100,
    unit: '%',
    loopEnabled: true,
    loopStartBeat: 0,
    loopEndBeat: 3,
    enabled: true,
    points: [
      { id: 'a', beat: 0, value: 0.2, curve: 'linear', tension: 0 },
      { id: 'b', beat: 3, value: 0.8, curve: 'linear', tension: 0 },
    ],
  };

  const at15 = evaluateClipEnvelopeAtBeat(lane, 1.5);
  const at45 = evaluateClipEnvelopeAtBeat(lane, 4.5);
  assert.ok(Math.abs(at15.norm - 0.5) < 1e-4);
  assert.ok(Math.abs(at45.norm - at15.norm) < 1e-4);

  const cycles = computePolyrhythmicRepeatCycles({
    loopStartBeat: 0,
    loopEndBeat: 3,
    visStartBeat: 0,
    visEndBeat: 10,
    maxBeat: 16,
  });
  assert.equal(cycles[0].cycleStartBeat, 3);
  assert.equal(cycles[0].cycleEndBeat, 6);
  assert.equal(cycles[1].cycleStartBeat, 6);
});

test('Quantization and 1-Click Shape Stamps across Sine, Tri, Saw, Square, Random', () => {
  assert.equal(quantizeEnvelopeBeat(1.13, '1/16'), 1.25);
  assert.equal(quantizeEnvelopeBeat(0.32, '1/8T'), 0.3333);

  const sinePts = generateClipEnvelopeStamp({
    startBeat: 0,
    endBeat: 4,
    shape: 'sine',
    gridDivision: '1/16',
    bipolar: true,
  });
  assert.ok(sinePts.length >= 8);
  assert.ok(sinePts.every((p) => p.value >= 0 && p.value <= 1));

  const sqPts = generateClipEnvelopeStamp({
    startBeat: 0,
    endBeat: 2,
    shape: 'square',
    gridDivision: '1/4',
    bipolar: true,
  });
  assert.equal(sqPts[0].curve, 'step');

  const rndA = generateClipEnvelopeStamp({
    startBeat: 0,
    endBeat: 4,
    shape: 'random',
    gridDivision: '1/8',
    bipolar: true,
    seed: 42,
  });
  const rndB = generateClipEnvelopeStamp({
    startBeat: 0,
    endBeat: 4,
    shape: 'random',
    gridDivision: '1/8',
    bipolar: true,
    seed: 42,
  });
  assert.deepEqual(
    rndA.map((p) => p.value),
    rndB.map((p) => p.value)
  );

  const baseLane: ClipEnvelopeLane = {
    id: 'l1',
    mode: 'clip_modulation',
    deviceId: 'clip',
    deviceCategory: 'clip',
    deviceLabel: 'Clip',
    paramId: 'clip:gain',
    paramLabel: 'Clip Gain',
    bipolar: true,
    min: -24,
    max: 12,
    loopEnabled: false,
    loopStartBeat: 0,
    loopEndBeat: 8,
    enabled: true,
    points: [{ id: 'old', beat: 6, value: 0.9, curve: 'linear', tension: 0 }],
  };
  const merged = applyStampToClipEnvelopeLane(baseLane, sinePts, 0, 4);
  assert.ok(merged.points.some((p) => p.id === 'old'));
  assert.ok(merged.points.length > 8);
});

test('Pencil compilation & segment tension handles mutate segments accurately', () => {
  const compiled = compilePencilStrokeToEnvelopePoints({
    existingPoints: [{ id: 'keep', beat: 5, value: 0.7, curve: 'linear', tension: 0 }],
    strokeSamples: [
      { beat: 0.02, value: 0.5 },
      { beat: 0.51, value: 0.8 },
      { beat: 1.0, value: 0.25 },
    ],
    gridDivision: '1/8',
  });
  assert.ok(compiled.some((p) => p.id === 'keep'));
  assert.equal(compiled[0].beat, 0);

  const midLinear = computeEnvelopeSegmentMidpoint(compiled[0], compiled[1]);
  assert.ok(midLinear.beat > compiled[0].beat && midLinear.beat < compiled[1].beat);

  const bent = updateEnvelopeSegmentTension(compiled, 0, 0.8);
  const midBent = computeEnvelopeSegmentMidpoint(bent[0], bent[1]);
  assert.notEqual(midBent.value, midLinear.value);
});

test('MPE per-note Pitch Glide (-24..+24 st), semitone snap, and Slide/Pressure curves work cleanly', () => {
  assert.equal(snapSemitoneValue(7.42, true), 7);
  assert.equal(snapSemitoneValue(7.42, false), 7.42);
  assert.equal(snapSemitoneValue(35, true), 24);
  assert.equal(snapSemitoneValue(-35, true), -24);

  const note: MidiNote = {
    id: 'n1',
    pitch: 48,
    startBeat: 0,
    durationBeats: 2,
    velocity: 100,
  };

  const with808 = applyMpeGlidePresetToNote(note, '808_glide_up', true);
  assert.equal(evaluateNoteMpeAtRelBeat(with808, 'pitch', 0), 0);
  const lateVal = evaluateNoteMpeAtRelBeat(with808, 'pitch', 1.9);
  assert.equal(lateVal, 12);

  const withSlide = upsertNoteMpePoint(
    with808,
    'slide',
    { id: 'sl1', relBeat: 1, value: 0.9, curve: 'linear', tension: 0 },
    true
  );
  assert.equal(evaluateNoteMpeAtRelBeat(withSlide, 'slide', 1), 0.9);
});

test('Viewport culling window accurately constrains beat drawing range', () => {
  const win = computeVisibleEnvelopeBeatWindow({
    scrollLeftPx: 480,
    viewportWidthPx: 600,
    pxPerBeat: 96,
    totalBeats: 64,
    marginBeats: 0.5,
  });
  assert.equal(win.startBeat, 4.5);
  assert.ok(Math.abs(win.endBeat - 11.75) < 1e-4);
});
