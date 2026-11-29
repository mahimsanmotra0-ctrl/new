import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_RIFF_MACHINE_OPTIONS,
  generateRiffMachineNotes,
} from './riffMachine';
import { isPitchInMusicalScale } from './pianoRollFreehandSketch';

test('generateRiffMachineNotes creates rhythmic arpeggio locked to scale', () => {
  const chord = [
    { id: 'c1', pitch: 60, startBeat: 0, durationBeats: 4, velocity: 100 },
    { id: 'c2', pitch: 64, startBeat: 0, durationBeats: 4, velocity: 100 }, // E (outside C Minor -> snapped)
    { id: 'c3', pitch: 67, startBeat: 0, durationBeats: 4, velocity: 100 },
  ];
  const out = generateRiffMachineNotes(chord, {
    ...DEFAULT_RIFF_MACHINE_OPTIONS,
    stepBeats: 0.5,
    direction: 'updown',
    fitToScale: true,
    rootSemitone: 0,
    scaleId: 'minor',
  });
  assert.equal(out.length, 8);
  assert.ok(out.every((n) => isPitchInMusicalScale(n.pitch, 0, 'minor')));
});

test('generateRiffMachineNotes chord_chop generates polyphonic rhythmic slices', () => {
  const out = generateRiffMachineNotes([], {
    ...DEFAULT_RIFF_MACHINE_OPTIONS,
    direction: 'chord_chop',
    stepBeats: 1,
  });
  assert.ok(out.length >= 12);
});
