import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addOrnamentFlamNotes,
  arpeggiateNotes,
  buildChordStackFromNotes,
  humanizeNotes,
  invertChordNotes,
  legatoNotes,
  pitchMirrorNotes,
  retrogradeNotes,
  smartQuantizeNotes,
  strumNotes,
  timeWarpNotes,
} from './midiTransforms';
import type { MidiNote } from '../types/daw';

const sampleChord: MidiNote[] = [
  { id: 'c1', pitch: 60, startBeat: 0, durationBeats: 2, velocity: 100 },
  { id: 'c2', pitch: 64, startBeat: 0, durationBeats: 2, velocity: 100 },
  { id: 'c3', pitch: 67, startBeat: 0, durationBeats: 2, velocity: 100 },
];

test('strumNotes offsets chord notes cleanly in up/down order', () => {
  const up = strumNotes(sampleChord, { startOffsetBeats: 0.2, direction: 'up', velocityRampPct: 20 });
  assert.equal(up[0].startBeat, 0);
  assert.ok(up[1].startBeat > 0);
  assert.ok(up[2].startBeat > up[1].startBeat);
  assert.ok(up[2].velocity > up[0].velocity);

  const down = strumNotes(sampleChord, { startOffsetBeats: 0.2, direction: 'down' });
  const topNote = down.find((n) => n.pitch === 67)!;
  const bottomNote = down.find((n) => n.pitch === 60)!;
  assert.ok(topNote.startBeat < bottomNote.startBeat);
});

test('humanizeNotes produces deterministic jitter with same seed', () => {
  const a = humanizeNotes(sampleChord, { timingJitterMs: 15, velocityVarPct: 12, bpm: 120, seed: 55 });
  const b = humanizeNotes(sampleChord, { timingJitterMs: 15, velocityVarPct: 12, bpm: 120, seed: 55 });
  assert.deepEqual(a, b);
  assert.ok(a.some((n, i) => n.velocity !== sampleChord[i].velocity));
});

test('arpeggiateNotes expands chords into steps across octaves', () => {
  const arp = arpeggiateNotes(sampleChord, { mode: 'up-down', rateBeats: 0.25, octaves: 2, gatePct: 80 });
  assert.equal(arp.length, 8);
  assert.equal(arp[0].pitch, 60);
  assert.ok(arp.some((n) => n.pitch >= 72));
});

test('invertChordNotes and buildChordStackFromNotes transform voicings', () => {
  const invUp = invertChordNotes(sampleChord, 'invert_up');
  assert.ok(invUp.some((n) => n.pitch === 72));

  const drop2 = invertChordNotes(sampleChord, 'drop2');
  assert.ok(drop2.some((n) => n.pitch === 52)); // 64 - 12 = 52

  const neosoul = buildChordStackFromNotes([sampleChord[0]], 'neosoul', 0, 'Natural Minor', true);
  assert.equal(neosoul.length, 6);
});

test('smartQuantizeNotes, legatoNotes, flam, retrograde, mirror, and timeWarp work accurately', () => {
  const loose: MidiNote[] = [
    { id: 'n1', pitch: 60, startBeat: 0.11, durationBeats: 0.3, velocity: 100 },
    { id: 'n2', pitch: 67, startBeat: 1.08, durationBeats: 0.5, velocity: 90 },
  ];

  const q = smartQuantizeNotes(loose, { gridBeats: 0.25, strengthPct: 100 });
  assert.equal(q[0].startBeat, 0);
  assert.equal(q[1].startBeat, 1);

  const leg = legatoNotes(q);
  assert.equal(leg[0].durationBeats, 1);

  const flammed = addOrnamentFlamNotes([q[1]], { graceOffsetBeats: 0.05 });
  assert.equal(flammed.length, 2);

  const retro = retrogradeNotes(q);
  assert.equal(retro[0].pitch, 67);
  assert.equal(retro[1].pitch, 60);

  const mirrored = pitchMirrorNotes(q, 64);
  assert.equal(mirrored[0].pitch, 68);
  assert.equal(mirrored[1].pitch, 61);

  const doubled = timeWarpNotes(q, 'double');
  assert.equal(doubled[1].startBeat, 0.5);
  assert.equal(doubled[0].durationBeats, 0.15);

  const accel = timeWarpNotes(q, 'accelerando');
  assert.equal(accel.length, 2);
});
