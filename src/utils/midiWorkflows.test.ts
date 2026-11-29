import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAutoMixerRoute,
  snapMidiNotesToScale,
  splitTrackIntoChannelTracks,
} from './midiWorkflows';
import { isPitchInMusicalScale } from './pianoRollFreehandSketch';
import { Track } from '../types/daw';

function makeDummyTrack(overrides: Partial<Track> = {}): Track {
  return {
    id: 't1',
    name: 'Lead Keys',
    type: 'midi',
    color: '#284a40',
    volume: 0.85,
    pan: 0,
    mute: false,
    solo: false,
    instrumentType: 'synth',
    waveform: 'sawtooth',
    attack: 0.01,
    release: 0.2,
    fx: { reverbMix: 0.1, filterCutoff: 12000, pitchSemitones: 0 },
    notes: [
      { id: 'a', pitch: 36, startBeat: 0, durationBeats: 1, velocity: 100 },
      { id: 'b', pitch: 61, startBeat: 1, durationBeats: 1, velocity: 95 },
      { id: 'c', pitch: 76, startBeat: 2, durationBeats: 1, velocity: 90 },
    ],
    ...overrides,
  };
}

test('snapMidiNotesToScale snaps off-key notes into selected scale', () => {
  const messy = [
    { id: 'n1', pitch: 61, startBeat: 0, durationBeats: 1, velocity: 100 }, // C# outside C major
    { id: 'n2', pitch: 66, startBeat: 1, durationBeats: 1, velocity: 100 }, // F# outside C major
  ];
  const snapped = snapMidiNotesToScale({
    notes: messy,
    rootSemitone: 0,
    scaleId: 'major',
  });
  assert.ok(snapped.every((n) => isPitchInMusicalScale(n.pitch, 0, 'major')));
});

test('splitTrackIntoChannelTracks creates distinct tracks per voice or drum pad', () => {
  const trk = makeDummyTrack();
  const split = splitTrackIntoChannelTracks(trk, 1);
  assert.equal(split.length, 3);
  assert.equal(split[0].notes.length, 1);
  assert.equal(split[1].notes.length, 1);
  assert.equal(split[2].notes.length, 1);
});

test('computeAutoMixerRoute picks next open insert channel and return send', () => {
  const t1 = makeDummyTrack({ id: 't1', mixerChannel: 1 });
  const t2 = makeDummyTrack({ id: 't2', name: 'Bassline' });
  const ret = makeDummyTrack({ id: 'ret_a', name: 'Reverb A', type: 'return', returnSlot: 'A' });
  const routed = computeAutoMixerRoute(t2, [t1, t2, ret]);
  assert.equal(routed.mixerChannel, 2);
  assert.ok(routed.assignedName.includes('[Mix 2]'));
  assert.ok((routed.sends['ret_a']?.level ?? 0) > 0);
});
