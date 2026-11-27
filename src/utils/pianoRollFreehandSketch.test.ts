import test from 'node:test';
import assert from 'node:assert/strict';
import { MidiNote } from '../types/daw';
import {
  buildFreehandTrailSvgPath,
  buildShiftRampSamples,
  compileFreehandSketchNotes,
  computeFoldedChromaticPitches,
  constrainPitchForPianoRoll,
  findNotesHitByEraseSegment,
  formatMidiPitchName,
  isPitchInMusicalScale,
  mergeSketchStrokeNotes,
  sampleFreehandPathSegment,
  snapPitchToMusicalScale,
  stepPitchInScale,
} from './pianoRollFreehandSketch';

test('sampleFreehandPathSegment interpolates fast sweeps across every intermediate step slot', () => {
  const { samples } = sampleFreehandPathSegment({
    prevBeat: 0,
    prevPitch: 60,
    curBeat: 1.0,
    curPitch: 68,
    stepSizeBeats: 0.25,
    baseVelocity: 100,
    startingSeqOrder: 0,
  });

  // Slots 0, 1, 2, 3, 4 (0.00, 0.25, 0.50, 0.75, 1.00)
  assert.equal(samples.size, 5);
  assert.equal(samples.get(0)?.pitch, 60);
  assert.equal(samples.get(2)?.pitch, 64);
  assert.equal(samples.get(4)?.pitch, 68);
});

test('sampleFreehandPathSegment captures fluid backward/wave movements cleanly by updating revisited step slots', () => {
  const s1 = sampleFreehandPathSegment({
    prevBeat: 0,
    prevPitch: 60,
    curBeat: 0.75,
    curPitch: 67,
    stepSizeBeats: 0.25,
    baseVelocity: 96,
    startingSeqOrder: 0,
  });
  // Sweep back across beat 0.5 to pitch 62
  const s2 = sampleFreehandPathSegment({
    prevBeat: 0.75,
    prevPitch: 67,
    curBeat: 0.5,
    curPitch: 62,
    stepSizeBeats: 0.25,
    baseVelocity: 96,
    startingSeqOrder: s1.nextSeqOrder,
    targetMap: s1.samples,
  });

  assert.equal(s2.samples.size, 4);
  assert.equal(s2.samples.get(2)?.pitch, 62);
});

test('compileFreehandSketchNotes enforces Scale Lock across C Natural Minor', () => {
  const { samples } = sampleFreehandPathSegment({
    prevBeat: 0,
    prevPitch: 60,
    curBeat: 1.5,
    curPitch: 67,
    stepSizeBeats: 0.25,
    baseVelocity: 100,
    startingSeqOrder: 0,
  });

  const notes = compileFreehandSketchNotes({
    samples,
    stepSizeBeats: 0.25,
    pitchMode: 'scale',
    rootSemitone: 0,
    scaleId: 'minor',
    articulation: 'staccato',
    strokeId: 'sk_scale',
  });

  assert.ok(notes.length >= 6);
  for (const n of notes) {
    assert.equal(isPitchInMusicalScale(n.pitch, 0, 'minor'), true);
  }
});

test('compileFreehandSketchNotes merges held pitches into sustained connected notes in Legato mode and splits crisp hits in Chopped mode', () => {
  const samples = buildShiftRampSamples({
    anchorBeat: 0,
    anchorPitch: 60,
    curBeat: 1.5,
    curPitch: 64,
    stepSizeBeats: 0.25,
    baseVelocity: 105,
  });

  // Override slots 0, 1, 2 to all snap to C4 so Legato merges them into a single 0.75b sustained note
  samples.set(0, { stepIndex: 0, beat: 0, pitch: 60, velocity: 100, seqOrder: 0 });
  samples.set(1, { stepIndex: 1, beat: 0.25, pitch: 60.1, velocity: 105, seqOrder: 1 });
  samples.set(2, { stepIndex: 2, beat: 0.5, pitch: 60.2, velocity: 110, seqOrder: 2 });
  samples.set(3, { stepIndex: 3, beat: 0.75, pitch: 62, velocity: 110, seqOrder: 3 });

  const legato = compileFreehandSketchNotes({
    samples,
    stepSizeBeats: 0.25,
    pitchMode: 'chromatic',
    rootSemitone: 0,
    scaleId: 'minor',
    articulation: 'legato',
    strokeId: 'sk_leg',
  });

  assert.equal(legato[0].pitch, 60);
  assert.equal(legato[0].startBeat, 0);
  assert.equal(legato[0].durationBeats, 0.75); // Merged 3 consecutive steps into 1 sustained C4!
  assert.equal(legato[1].pitch, 62);
  assert.equal(legato[1].startBeat, 0.75);

  const chopped = compileFreehandSketchNotes({
    samples,
    stepSizeBeats: 0.25,
    pitchMode: 'chromatic',
    rootSemitone: 0,
    scaleId: 'minor',
    articulation: 'staccato',
    strokeId: 'sk_chop',
  });

  assert.equal(chopped.length, samples.size);
  for (const n of chopped) {
    assert.ok(n.durationBeats < 0.15, `expected chopped duration < 0.15, got ${n.durationBeats}`);
  }
});

test('buildShiftRampSamples draws straight linear riser ramps and supports microtonal mode', () => {
  const ramp = buildShiftRampSamples({
    anchorBeat: 0,
    anchorPitch: 48,
    curBeat: 2,
    curPitch: 60,
    stepSizeBeats: 0.5,
    baseVelocity: 112,
  });

  const micro = compileFreehandSketchNotes({
    samples: ramp,
    stepSizeBeats: 0.5,
    pitchMode: 'microtonal',
    rootSemitone: 0,
    scaleId: 'major',
    articulation: 'legato',
    strokeId: 'sk_ramp',
  });

  assert.equal(micro.length, 5);
  assert.equal(micro[0].pitch, 48);
  assert.equal(micro[2].pitch, 54);
  assert.equal(micro[4].pitch, 60);

  const halfSharp = snapPitchToMusicalScale({
    rawPitch: 60.45,
    pitchMode: 'microtonal',
    rootSemitone: 0,
    scaleId: 'major',
  });
  assert.ok(Math.abs(halfSharp - 60.45) < 1e-3);
  assert.equal(formatMidiPitchName(60.45), 'C4+45c');
});

test('findNotesHitByEraseSegment detects every thin staccato note crossed by fast right-click swipe', () => {
  const notes: MidiNote[] = [
    { id: 'n1', pitch: 60, startBeat: 0.5, durationBeats: 0.1, velocity: 100 },
    { id: 'n2', pitch: 64, startBeat: 1.0, durationBeats: 0.1, velocity: 100 },
    { id: 'n3', pitch: 67, startBeat: 1.5, durationBeats: 0.1, velocity: 100 },
    { id: 'n_miss', pitch: 72, startBeat: 1.0, durationBeats: 0.25, velocity: 100 },
  ];

  const hits = findNotesHitByEraseSegment({
    notes,
    prevBeat: 0.25,
    prevRowValue: 58,
    curBeat: 1.75,
    curRowValue: 69,
  });

  assert.deepEqual(hits.sort(), ['n1', 'n2', 'n3']);
});

test('mergeSketchStrokeNotes replaces current stroke notes and preserves unrelated notes + buildFreehandTrailSvgPath formats points', () => {
  const pre: MidiNote[] = [
    { id: 'keep_1', pitch: 48, startBeat: 0, durationBeats: 0.5, velocity: 90 },
    { id: 'old_collision', pitch: 60, startBeat: 1.0, durationBeats: 0.25, velocity: 80 },
  ];
  const gen: MidiNote[] = [
    { id: 'sk_1_0', pitch: 60, startBeat: 1.0, durationBeats: 0.25, velocity: 110 },
    { id: 'sk_1_1', pitch: 63, startBeat: 1.25, durationBeats: 0.25, velocity: 110 },
  ];

  const merged = mergeSketchStrokeNotes(pre, gen, 'sk_1_');
  assert.equal(merged.length, 3);
  assert.equal(merged[0].id, 'keep_1');
  assert.equal(merged[1].id, 'sk_1_0');
  assert.equal(merged[2].id, 'sk_1_1');

  const svgPath = buildFreehandTrailSvgPath([
    { x: 10, y: 80 },
    { x: 40, y: 50 },
    { x: 75, y: 20 },
  ]);
  assert.equal(svgPath, 'M 10.0 80.0 L 40.0 50.0 L 75.0 20.0');
});

test('computeFoldedChromaticPitches hides zero-note rows when Fold is enabled and restores full grid when disabled', () => {
  const allPitches = [];
  for (let p = 96; p >= 24; p--) {
    allPitches.push({ pitch: p, name: formatMidiPitchName(p), isBlack: formatMidiPitchName(p).includes('#') });
  }
  const notes: MidiNote[] = [
    { id: 'a', pitch: 60, startBeat: 0, durationBeats: 0.5, velocity: 100 },
    { id: 'b', pitch: 64, startBeat: 0.5, durationBeats: 0.5, velocity: 100 },
    { id: 'c', pitch: 67, startBeat: 1.0, durationBeats: 0.5, velocity: 100 },
  ];

  const unfolded = computeFoldedChromaticPitches({ allPitches, notes, foldEnabled: false });
  assert.equal(unfolded.length, 73);

  const folded = computeFoldedChromaticPitches({ allPitches, notes, foldEnabled: true });
  assert.deepEqual(
    folded.map((r) => r.pitch),
    [67, 64, 60]
  );

  // Empty clip fallback keeps root / C4 visible so grid isn't empty
  const emptyFolded = computeFoldedChromaticPitches({
    allPitches,
    notes: [],
    foldEnabled: true,
    rootSemitone: 2, // D
  });
  assert.deepEqual(
    emptyFolded.map((r) => r.pitch),
    [62, 60]
  );
});

test('constrainPitchForPianoRoll & stepPitchInScale lock pitches cleanly onto Dorian and Pentatonic scales', () => {
  // D Dorian: D(62), E(64), F(65), G(67), A(69), B(71), C(72)
  const locked = constrainPitchForPianoRoll({
    rawPitch: 63, // D# -> snaps to D(62) or E(64) in D Dorian
    scaleLockEnabled: true,
    rootSemitone: 2,
    scaleId: 'dorian',
  });
  assert.equal(isPitchInMusicalScale(locked, 2, 'dorian'), true);

  // Stepping up from D4(62) in C Major skips C#/D#? No, in D Dorian D(62) -> E(64) -> F(65)
  const step1 = stepPitchInScale({
    currentPitch: 62,
    direction: 1,
    scaleLockEnabled: true,
    rootSemitone: 2,
    scaleId: 'dorian',
  });
  assert.equal(step1, 64);
  const step2 = stepPitchInScale({
    currentPitch: 64,
    direction: 1,
    scaleLockEnabled: true,
    rootSemitone: 2,
    scaleId: 'dorian',
  });
  assert.equal(step2, 65);
});

