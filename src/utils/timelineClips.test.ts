import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getGridStepBeats,
  getGridSubdivisionsPerBar,
  snapBeatToGrid,
  getTrackAudioClips,
  getTrackMidiClips,
  sliceAudioClipRange,
  sliceMidiClipAndNotes,
  moveMidiClipWithNotes,
  ensureTrackMidiClipCoversNote,
} from './timelineClips';
import { AudioClipData, MidiClipData, MidiNote, Track } from '../types/daw';

function makeBaseTrack(overrides: Partial<Track> = {}): Track {
  return {
    id: 'trk_1',
    name: 'Test Track',
    type: 'midi',
    color: '#57d99f',
    volume: 0.85,
    pan: 0,
    mute: false,
    solo: false,
    instrumentType: 'piano',
    waveform: 'triangle',
    attack: 0.01,
    release: 0.25,
    fx: { filterCutoff: 14000, reverbMix: 0.1 },
    notes: [],
    ...overrides,
  };
}

test('grid step and subdivision calculations match Ableton divisions', () => {
  assert.equal(getGridStepBeats('1bar', 84), 4);
  assert.equal(getGridStepBeats('1/2', 84), 2);
  assert.equal(getGridStepBeats('1/4', 84), 1);
  assert.equal(getGridStepBeats('1/8', 84), 0.5);
  assert.equal(getGridStepBeats('1/16', 84), 0.25);
  assert.equal(getGridStepBeats('1/32', 84), 0.125);

  assert.equal(getGridSubdivisionsPerBar('1/4', 84), 4);
  assert.equal(getGridSubdivisionsPerBar('1/16', 84), 16);
  assert.equal(getGridSubdivisionsPerBar('1/32', 84), 32);

  assert.equal(snapBeatToGrid(2.38, 0.25), 2.5);
  assert.equal(snapBeatToGrid(2.38, 1), 2);
});

test('sliceAudioClipRange splits audio clip into left, extracted, and right portions with exact trim bounds', () => {
  const clip: AudioClipData = {
    id: 'audio_1',
    name: 'Beat.mp3',
    bufferId: 'buf_1',
    startBeat: 0,
    durationBeats: 16,
    peaks: [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8],
    trimStart: 0,
    trimEnd: 1,
  };

  const res = sliceAudioClipRange(clip, 4, 8, 'extracted_1');
  assert.ok(res);
  assert.ok(res.leftRemainder);
  assert.ok(res.rightRemainder);

  assert.equal(res.leftRemainder.startBeat, 0);
  assert.equal(res.leftRemainder.durationBeats, 4);
  assert.equal(res.leftRemainder.trimStart, 0);
  assert.equal(res.leftRemainder.trimEnd, 0.25);

  assert.equal(res.extracted.id, 'extracted_1');
  assert.equal(res.extracted.startBeat, 4);
  assert.equal(res.extracted.durationBeats, 4);
  assert.equal(res.extracted.trimStart, 0.25);
  assert.equal(res.extracted.trimEnd, 0.5);

  assert.equal(res.rightRemainder.startBeat, 8);
  assert.equal(res.rightRemainder.durationBeats, 8);
  assert.equal(res.rightRemainder.trimStart, 0.5);
  assert.equal(res.rightRemainder.trimEnd, 1);
});

test('sliceMidiClipAndNotes extracts selected notes and splits boundary-crossing notes cleanly', () => {
  const clip: MidiClipData = {
    id: 'mclip_1',
    name: 'Lead',
    startBeat: 0,
    durationBeats: 16,
  };

  const notes: MidiNote[] = [
    { id: 'n1', pitch: 60, startBeat: 1, durationBeats: 1, velocity: 100 }, // left only
    { id: 'n2', pitch: 64, startBeat: 3, durationBeats: 3, velocity: 100 }, // crosses start (4) -> 3..4 & 4..6
    { id: 'n3', pitch: 67, startBeat: 5, durationBeats: 2, velocity: 100 }, // inside 4..8
    { id: 'n4', pitch: 72, startBeat: 10, durationBeats: 2, velocity: 100 }, // right only
  ];

  const res = sliceMidiClipAndNotes(clip, notes, 4, 8, 'mclip_ext');
  assert.ok(res);
  assert.equal(res.leftClip?.durationBeats, 4);
  assert.equal(res.extractedClip.startBeat, 4);
  assert.equal(res.extractedClip.durationBeats, 4);
  assert.equal(res.rightClip?.startBeat, 8);
  assert.equal(res.rightClip?.durationBeats, 8);

  assert.equal(res.extractedNotes.length, 2);
  assert.equal(res.extractedNotes[0].pitch, 64);
  assert.equal(res.extractedNotes[0].startBeat, 4);
  assert.equal(res.extractedNotes[0].durationBeats, 2);
  assert.equal(res.extractedNotes[1].pitch, 67);
  assert.equal(res.extractedNotes[1].startBeat, 5);

  // Remaining should have n1, left piece of n2 (3..4), and n4
  assert.equal(res.remainingNotes.length, 3);
  const splitLeftN2 = res.remainingNotes.find((n) => n.pitch === 64);
  assert.ok(splitLeftN2);
  assert.equal(splitLeftN2.startBeat, 3);
  assert.equal(splitLeftN2.durationBeats, 1);
});

test('moveMidiClipWithNotes shifts clip and its notes to target beat without affecting outside notes', () => {
  const clip: MidiClipData = { id: 'mclip_ext', name: 'Ext', startBeat: 4, durationBeats: 4 };
  const notes: MidiNote[] = [
    { id: 'a', pitch: 60, startBeat: 1, durationBeats: 1, velocity: 100 },
    { id: 'b', pitch: 64, startBeat: 5, durationBeats: 1, velocity: 100 },
  ];

  const moved = moveMidiClipWithNotes(clip, notes, 12);
  assert.equal(moved.updatedClip.startBeat, 12);
  assert.equal(moved.movedNotes.length, 1);
  assert.equal(moved.movedNotes[0].startBeat, 13);
  assert.equal(moved.remainingNotes.length, 1);
  assert.equal(moved.remainingNotes[0].startBeat, 1);
});

test('getTrackAudioClips and getTrackMidiClips handle legacy and multi-clip tracks', () => {
  const legacyAudio = makeBaseTrack({
    type: 'audio',
    audioClip: {
      id: 'c1',
      name: 'Sample',
      bufferId: 'b1',
      startBeat: 2,
      durationBeats: 8,
      peaks: [0.5],
    },
  });
  assert.equal(getTrackAudioClips(legacyAudio).length, 1);

  const midiTrack = makeBaseTrack({
    notes: [{ id: 'n1', pitch: 60, startBeat: 20, durationBeats: 2, velocity: 100 }],
  });
  const mClips = getTrackMidiClips(midiTrack);
  assert.equal(mClips.length, 1);
  assert.ok(mClips[0].durationBeats >= 22);

  const updatedClips = ensureTrackMidiClipCoversNote(midiTrack, {
    id: 'n2',
    pitch: 62,
    startBeat: 30,
    durationBeats: 2,
    velocity: 100,
  });
  assert.ok(updatedClips[0].durationBeats >= 32);
});
