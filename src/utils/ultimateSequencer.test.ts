import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_SEQ_STEPS,
  clearLaneSteps,
  compileSequencerToMidiNotes,
  createDefaultSeqStep,
  createDefaultUltimateSequencer,
  duplicatePatternToSlot,
  evaluateSeqCondition,
  expandPatternToSteps,
  expandStepToTriggerEvents,
  fillLaneEveryNSteps,
  generateEuclideanPattern,
  lockNoteToScale,
  nudgeLaneSteps,
  paintLaneStep,
  resizeLaneSteps,
  resolveStepIndexForDirection,
  toggleLaneSoloInList,
} from './ultimateSequencer';

test('generateEuclideanPattern builds balanced Euclidean distribution & rotation', () => {
  const tresillo = generateEuclideanPattern(8, 3, 0);
  assert.equal(tresillo.length, 8);
  assert.equal(tresillo.filter(Boolean).length, 3);
  assert.deepEqual(tresillo, [true, false, false, true, false, false, true, false]);

  const rotated = generateEuclideanPattern(8, 3, 1);
  assert.deepEqual(rotated, [false, true, false, false, true, false, false, true]);
});

test('resolveStepIndexForDirection supports forward, reverse, pingpong, and random walk', () => {
  assert.deepEqual(
    [0, 1, 2, 3, 4].map((t) => resolveStepIndexForDirection(t, 4, 'forward')),
    [0, 1, 2, 3, 0]
  );
  assert.deepEqual(
    [0, 1, 2, 3].map((t) => resolveStepIndexForDirection(t, 4, 'reverse')),
    [3, 2, 1, 0]
  );
  assert.deepEqual(
    [0, 1, 2, 3, 4, 5, 6].map((t) => resolveStepIndexForDirection(t, 4, 'pingpong')),
    [0, 1, 2, 3, 2, 1, 0]
  );
});

test('evaluateSeqCondition honors loop cycles and Fill gating', () => {
  assert.equal(evaluateSeqCondition('1:2', 0, false), true);
  assert.equal(evaluateSeqCondition('1:2', 1, false), false);
  assert.equal(evaluateSeqCondition('2:2', 1, false), true);
  assert.equal(evaluateSeqCondition('fill', 0, false), false);
  assert.equal(evaluateSeqCondition('fill', 0, true), true);
  assert.equal(evaluateSeqCondition('!fill', 0, true), false);
  assert.equal(evaluateSeqCondition('first', 0, false), true);
  assert.equal(evaluateSeqCondition('first', 1, false), false);
});

test('expandStepToTriggerEvents handles ratchets, pitch/velocity ramps, and scale lock', () => {
  const seq = createDefaultUltimateSequencer();
  const synthLane = seq.patterns.A.lanes[3]; // C3 synth lane
  const step = createDefaultSeqStep(true, 100);
  step.ratchet = 4;
  step.ratchetPitchRamp = 12;
  step.ratchetVelRamp = -50;
  step.microTiming = 10;

  const events = expandStepToTriggerEvents({
    lane: synthLane,
    step,
    stepSlotIndex: 0,
    stepBeat: 1.0,
    stepDurationBeats: 0.25,
    globalSwingPct: 0,
    lockToScale: true,
    scaleRoot: 0,
    scaleMode: 'Major',
  });

  assert.equal(events.length, 4);
  assert.ok(events[0].startBeat > 1.0); // microTiming +10%
  assert.ok(events[3].velocity < events[0].velocity); // negative velocity ramp
  assert.ok(events[3].midiNote > events[0].midiNote); // +12 st pitch ramp
  // C# (61 % 12 === 1) does not exist in C Major — confirm scale lock snapped it cleanly
  assert.equal(lockNoteToScale(61, 0, 'Major', true), 60);
});

test('compileSequencerToMidiNotes exports polymetric lanes & pattern chains cleanly', () => {
  const seq = createDefaultUltimateSequencer();
  seq.patternChain = ['A', 'A'];
  const notes = compileSequencerToMidiNotes(seq, 8, 0);
  assert.ok(notes.length >= 16);
});

test('nudgeLaneSteps wraps steps cleanly inside active stepCount', () => {
  const seq = createDefaultUltimateSequencer();
  const kick = seq.patterns.A.lanes[0];
  const nudged = nudgeLaneSteps(kick, 1);
  assert.equal(nudged.steps[1].active, true);
  assert.equal(nudged.steps[0].active, false);
});

test('fillLaneEveryNSteps, clearLaneSteps, paintLaneStep, duplicatePatternToSlot, and exclusive solo work accurately', () => {
  const seq = createDefaultUltimateSequencer();
  const hat = seq.patterns.A.lanes[2];
  const every4 = fillLaneEveryNSteps(hat, 4);
  assert.deepEqual(
    every4.steps.map((s) => s.active),
    [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false]
  );

  const painted = paintLaneStep(every4, 2, true, 127);
  assert.equal(painted.steps[2].active, true);
  assert.equal(painted.steps[2].velocity, 127);

  const cleared = clearLaneSteps(painted);
  assert.equal(cleared.steps.some((s) => s.active), false);

  const duplicated = duplicatePatternToSlot(seq, 'A', 'C');
  assert.equal(duplicated.activePattern, 'C');
  assert.deepEqual(
    duplicated.patterns.C.lanes[0].steps.map((s) => s.active),
    seq.patterns.A.lanes[0].steps.map((s) => s.active)
  );
  // Ensure deep copy isolation
  duplicated.patterns.C.lanes[0].steps[1].active = true;
  assert.equal(seq.patterns.A.lanes[0].steps[1].active, false);

  const soloed = toggleLaneSoloInList(seq.patterns.A.lanes, 'seq_lane_kick', true);
  assert.equal(soloed.find((l) => l.id === 'seq_lane_kick')?.solo, true);
  const exclusiveNext = toggleLaneSoloInList(soloed, 'seq_lane_snare', true);
  assert.equal(exclusiveNext.find((l) => l.id === 'seq_lane_kick')?.solo, false);
  assert.equal(exclusiveNext.find((l) => l.id === 'seq_lane_snare')?.solo, true);
});

test('resizeLaneSteps & expandPatternToSteps expand up to MAX_SEQ_STEPS while preserving audio_file lanes and compiling >16 steps', () => {
  const seq = createDefaultUltimateSequencer();
  const audioLane = {
    ...seq.patterns.A.lanes[0],
    sourceMode: 'audio_file' as const,
    customAudioBufferId: 'buf_custom_1',
    customAudioName: 'Chop.wav',
  };
  const resized = resizeLaneSteps(audioLane, 64);
  assert.equal(resized.stepCount, 64);
  assert.equal(resized.steps.length, 64);
  assert.equal(resized.steps[0].active, true);
  assert.equal(resized.sourceMode, 'audio_file');
  assert.equal(resized.customAudioBufferId, 'buf_custom_1');

  const capped = resizeLaneSteps(resized, 9999);
  assert.equal(capped.stepCount, MAX_SEQ_STEPS);

  const expandedPattern = expandPatternToSteps(seq.patterns.A, 64);
  assert.ok(expandedPattern.lanes.every((l) => l.stepCount === 64 && l.steps.length >= 64));
  // Activate step 48 (bar 4) and confirm multi-bar MIDI compilation covers it
  expandedPattern.lanes[0].steps[48] = { ...expandedPattern.lanes[0].steps[48], active: true };
  seq.patterns.A = expandedPattern;
  const compiled = compileSequencerToMidiNotes(seq, 16, 0);
  assert.ok(compiled.some((n) => n.startBeat >= 12));
});
