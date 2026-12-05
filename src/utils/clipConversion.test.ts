import test from 'node:test';
import assert from 'node:assert/strict';
import type { Track } from '../types/daw';
import {
  buildMelodicInstrumentAdaptationPatch,
  buildSequencerAdaptationPatch,
  buildSlicedDrumTrackPatch,
} from './clipConversion';

function makeAudioTrack(): Track {
  return {
    id: 'trk_audio_1',
    name: '1 Breakbeat',
    type: 'audio',
    color: '#284a40',
    volume: 0.9,
    pan: 0,
    mute: false,
    solo: false,
    instrumentType: 'sampler',
    waveform: 'sine',
    attack: 0.01,
    release: 0.15,
    sampleBufferId: 'buf_break_1',
    sampleFileName: 'break.wav',
    samplePeaks: [0.9, 0.2, 0.1, 0.85, 0.3, 0.15, 0.95, 0.2, 0.1, 0.75, 0.2, 0.1],
    sampleDurationSeconds: 2.0,
    fx: { filterCutoff: 16000, reverbMix: 0.1 },
    notes: [],
    audioClips: [
      {
        id: 'clip_1',
        name: 'break.wav',
        bufferId: 'buf_break_1',
        startBeat: 0,
        durationBeats: 4,
        peaks: [0.9, 0.2, 0.1, 0.85, 0.3, 0.15, 0.95, 0.2, 0.1, 0.75, 0.2, 0.1],
        trimStart: 0,
        trimEnd: 1,
      },
    ],
  };
}

function makeMidiTrack(): Track {
  return {
    id: 'trk_midi_1',
    name: '1 Synth Lead',
    type: 'midi',
    color: '#254756',
    volume: 0.85,
    pan: 0,
    mute: false,
    solo: false,
    instrumentType: 'synth',
    waveform: 'sawtooth',
    attack: 0.01,
    release: 0.2,
    fx: { filterCutoff: 8000, reverbMix: 0.1 },
    notes: [
      { id: 'n1', pitch: 60, startBeat: 0, durationBeats: 1, velocity: 100 },
      { id: 'n2', pitch: 64, startBeat: 1, durationBeats: 1, velocity: 100 },
    ],
    midiClips: [{ id: 'mclip_1', name: 'Synth Lead', startBeat: 0, durationBeats: 4 }],
  };
}

test('buildSlicedDrumTrackPatch converts audio/rendered-MIDI buffer into sliced Drum Rack + trigger pattern', () => {
  const track = makeAudioTrack();
  const { patch, sliceCount } = buildSlicedDrumTrackPatch({
    track,
    source: {
      bufferId: 'buf_break_1',
      fileName: 'break.wav',
      peaks: track.samplePeaks || [],
      durationSeconds: 2.0,
      detectedBpm: 120,
    },
    projectBpm: 120,
    dropStartBeat: 0,
  });

  assert.equal(patch.type, 'midi');
  assert.equal(patch.instrumentType, 'drums');
  assert.equal(patch.slicer?.active, true);
  assert.ok(sliceCount >= 3);
  assert.ok((patch.drumPads?.length || 0) >= 16);
  assert.equal(patch.drumPads?.[0]?.bufferId, 'buf_break_1');
  assert.ok((patch.notes?.length || 0) === sliceCount);
  assert.equal(patch.audioClips?.length, 0);
});

test('buildSequencerAdaptationPatch adapts audio track into Sequencer loaded with audio slices', () => {
  const track = makeAudioTrack();
  const patch = buildSequencerAdaptationPatch({
    track,
    audioSource: {
      bufferId: 'buf_break_1',
      fileName: 'break.wav',
      peaks: track.samplePeaks || [],
      durationSeconds: 2.0,
    },
    projectBpm: 120,
  });

  assert.equal(patch.type, 'midi');
  assert.equal(patch.isSequencerTrack, true);
  assert.equal(patch.instrumentType, 'drums');
  assert.equal(patch.drumPads?.[0]?.bufferId, 'buf_break_1');
});

test('buildMelodicInstrumentAdaptationPatch converts audio track to midi instrument with starter clip', () => {
  const track = makeAudioTrack();
  const patch = buildMelodicInstrumentAdaptationPatch({
    track,
    preset: {
      name: 'Concert Grand Piano',
      instrumentType: 'piano',
      keyInstrumentId: 'grand_piano',
    },
    dropBeat: 4,
  });

  assert.equal(patch.type, 'midi');
  assert.equal(patch.instrumentType, 'piano');
  assert.equal(patch.keyInstrumentId, 'grand_piano');
  assert.equal(patch.midiClips?.[0]?.startBeat, 4);
});

test('buildMelodicInstrumentAdaptationPatch preserves existing midi clips on MIDI track', () => {
  const track = makeMidiTrack();
  const patch = buildMelodicInstrumentAdaptationPatch({
    track,
    preset: {
      name: 'Aether Wave',
      instrumentType: 'synth',
      keyInstrumentId: 'aether_wave',
    },
  });

  assert.equal(patch.type, 'midi');
  assert.equal(patch.keyInstrumentId, 'aether_wave');
  assert.equal(patch.midiClips, undefined);
});
