import test from 'node:test';
import assert from 'node:assert/strict';
import { dumpScoreLogToMidiNotes, ScoreLogEntry } from './scoreLog';

test('dumpScoreLogToMidiNotes isolates latest phrase and quantizes to beats', () => {
  const now = 1_000_000;
  const entries: ScoreLogEntry[] = [
    { id: 'old', pitch: 48, velocity: 90, timestampMs: now - 20_000, durationMs: 250 },
    // 10s gap before latest melody @ 120 BPM (500ms = 1 beat)
    { id: 'n1', pitch: 60, velocity: 100, timestampMs: now - 2000, durationMs: 480 },
    { id: 'n2', pitch: 64, velocity: 105, timestampMs: now - 1500, durationMs: 480 },
    { id: 'n3', pitch: 67, velocity: 110, timestampMs: now - 1000, durationMs: 500 },
  ];

  const notes = dumpScoreLogToMidiNotes({
    entries,
    bpm: 120,
    windowMinutes: 5,
    anchorBeat: 0,
    quantizeBeats: 0.25,
    nowMs: now,
  });

  assert.equal(notes.length, 3);
  assert.equal(notes[0].pitch, 60);
  assert.equal(notes[0].startBeat, 0);
  assert.equal(notes[1].startBeat, 1);
  assert.equal(notes[2].startBeat, 2);
});
