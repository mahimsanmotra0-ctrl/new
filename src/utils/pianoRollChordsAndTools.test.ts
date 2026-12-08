import assert from 'node:assert/strict';
import {
  CHORD_PROGRESSION_PRESETS,
  buildChordProgressionNotes,
  buildChordStampNotes,
  chopNoteAtBeat,
  detectChordsInNotes,
  findOverlappingSlideTargets,
  identifyChordFromPitches,
  resolveNoteEffectiveTrigger,
  subdivideNotesIntoGrid,
  toggleSlideOnNotes,
} from './pianoRollChordsAndTools';
import { MidiNote } from '../types/daw';

// 1. Live Chord Identification & Ruler Detection
{
  const cmaj7 = identifyChordFromPitches([60, 64, 67, 71]);
  assert.equal(cmaj7?.label, 'Cmaj7');

  const am7 = identifyChordFromPitches([57, 60, 64, 67]);
  assert.equal(am7?.label, 'Am7');

  const slash = identifyChordFromPitches([52, 60, 67]); // C/E
  assert.equal(slash?.label, 'C/E');

  const notes: MidiNote[] = [
    { id: '1', pitch: 60, startBeat: 0, durationBeats: 2, velocity: 100 },
    { id: '2', pitch: 64, startBeat: 0, durationBeats: 2, velocity: 100 },
    { id: '3', pitch: 67, startBeat: 0, durationBeats: 2, velocity: 100 },
    { id: '4', pitch: 57, startBeat: 2, durationBeats: 2, velocity: 100 },
    { id: '5', pitch: 60, startBeat: 2, durationBeats: 2, velocity: 100 },
    { id: '6', pitch: 64, startBeat: 2, durationBeats: 2, velocity: 100 },
  ];
  const regions = detectChordsInNotes(notes, 0.5);
  assert.equal(regions.length, 2);
  assert.equal(regions[0].label, 'C');
  assert.equal(regions[1].label, 'Am');
}

// 2. Chord Stamp & Progression Builder
{
  const stamped = buildChordStampNotes({
    rootPitch: 60,
    startBeat: 4,
    durationBeats: 2,
    velocity: 100,
    quality: 'maj7',
    rootSemitone: 0,
    scaleId: 'major',
    scaleLockEnabled: true,
    inversion: 'inv1',
  });
  assert.equal(stamped.length, 4);
  assert.ok(stamped.every((n) => n.startBeat === 4 && n.durationBeats === 2));

  const prog = buildChordProgressionNotes({
    preset: CHORD_PROGRESSION_PRESETS[0],
    startBeat: 0,
    rootSemitone: 0,
    scaleId: 'major',
    rhythm: 'sustained',
  });
  assert.ok(prog.length >= 12);
}

// 3. Chop / Slice & Subdivide
{
  const base: MidiNote[] = [
    { id: 'n1', pitch: 60, startBeat: 0, durationBeats: 2, velocity: 110, chance: 80 },
  ];
  const chopped = chopNoteAtBeat(base, 'n1', 1);
  assert.equal(chopped.length, 2);
  assert.equal(chopped[0].durationBeats, 1);
  assert.equal(chopped[1].startBeat, 1);
  assert.equal(chopped[1].chance, 80);

  const rolls = subdivideNotesIntoGrid(base, new Set(['n1']), 0.5);
  assert.equal(rolls.length, 4);
}

// 4. Slide Notes & Note Probability / Velocity Deviation
{
  const notes: MidiNote[] = [
    { id: 'a', pitch: 60, startBeat: 0, durationBeats: 2, velocity: 100 },
    { id: 'b', pitch: 67, startBeat: 1, durationBeats: 1, velocity: 100, isSlide: true },
  ];
  const targets = findOverlappingSlideTargets(notes[0], notes);
  assert.equal(targets.length, 1);
  assert.equal(targets[0].targetPitch, 67);

  const toggled = toggleSlideOnNotes(notes, new Set(['a']));
  assert.equal(toggled[0].isSlide, true);

  assert.equal(resolveNoteEffectiveTrigger({ velocity: 100, chance: 50 }, 0.8, 0.5).shouldPlay, false);
  const hit = resolveNoteEffectiveTrigger({ velocity: 90, velocityDeviation: 20, chance: 100 }, 0.1, 0.5);
  assert.equal(hit.shouldPlay, true);
  assert.equal(hit.velocity, 100);
}

console.log('pianoRollChordsAndTools tests passed!');
