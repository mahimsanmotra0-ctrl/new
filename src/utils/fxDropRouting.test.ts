import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyFxCardToClipInTrack,
  removeClipFxCard,
  reverseAudioClip,
  reverseDrumPad,
  reverseMidiClipNotesOnTrack,
  summarizeClipFxForDsp,
  toggleClipFxCardEnabled,
  normalizeLoadedProjectState,
} from './fxDropRouting';
import { createMasterFxCard } from './masterFxRack';
import { AudioClipData, DrumPad, Track } from '../types/daw';

function makeAudioTrack(): Track {
  return {
    id: 'trk_1',
    name: 'Audio Loop',
    type: 'audio',
    color: '#57d99f',
    volume: 0.9,
    pan: 0,
    mute: false,
    solo: false,
    instrumentType: 'sampler',
    waveform: 'sine',
    attack: 0.01,
    release: 0.2,
    fx: { filterCutoff: 18000, reverbMix: 0 },
    notes: [
      { id: 'n1', pitch: 60, startBeat: 0, durationBeats: 1, velocity: 100 },
      { id: 'n2', pitch: 64, startBeat: 2, durationBeats: 1, velocity: 100 },
      { id: 'n3', pitch: 67, startBeat: 8, durationBeats: 1, velocity: 100 },
    ],
    midiClips: [{ id: 'm1', name: 'MIDI 1', startBeat: 0, durationBeats: 4 }],
    audioClips: [
      {
        id: 'ac1',
        name: 'Break.wav',
        bufferId: 'buf_1',
        startBeat: 0,
        durationBeats: 4,
        peaks: [0.1, 0.5, 0.9],
        trimStart: 0.2,
        trimEnd: 0.6,
      },
    ],
  };
}

test('dropping an FX card onto a specific clip attaches, toggles, summarizes DSP, and removes cleanly', () => {
  const track = makeAudioTrack();
  const eqCard = createMasterFxCard('parametric_eq');
  const distCard = createMasterFxCard('tape_saturator');

  const withEq = applyFxCardToClipInTrack(track, 'ac1', 'audio', eqCard);
  const withBoth = applyFxCardToClipInTrack(withEq, 'ac1', 'audio', distCard);

  assert.equal(withBoth.audioClips?.[0].fxChain?.length, 2);
  const dsp = summarizeClipFxForDsp(withBoth.audioClips?.[0].fxChain);
  assert.ok(dsp);
  assert.ok(dsp.driveAmount > 0);

  const toggled = toggleClipFxCardEnabled(withBoth, 'ac1', 'audio', distCard.instanceId);
  assert.equal((toggled.audioClips?.[0].fxChain?.[1] as any).enabled, false);

  const removed = removeClipFxCard(toggled, 'ac1', 'audio', eqCard.instanceId);
  assert.equal(removed.audioClips?.[0].fxChain?.length, 1);
});

test('universal reverse mirrors audio clip, drum pad, and retrogrades only notes inside target MIDI clip', () => {
  const track = makeAudioTrack();
  const clip: AudioClipData = track.audioClips![0];
  const revClip = reverseAudioClip(clip);
  assert.equal(revClip.reverse, true);
  assert.deepEqual(revClip.peaks, [0.9, 0.5, 0.1]);
  assert.ok(Math.abs((revClip.trimStart ?? 0) - 0.4) < 0.001);
  assert.ok(Math.abs((revClip.trimEnd ?? 1) - 0.8) < 0.001);

  const pad: DrumPad = {
    id: 0,
    name: 'Snare',
    keyTrigger: '1',
    soundType: 'snare',
    peaks: [0.8, 0.4, 0.1],
    durationSeconds: 0.5,
    trimStart: 0,
    trimEnd: 0.5,
    volume: 1,
    pitchSemitones: 0,
    pan: 0,
    isLoop: false,
  };
  const revPad = reverseDrumPad(pad);
  assert.equal(revPad.reverse, true);
  assert.deepEqual(revPad.peaks, [0.1, 0.4, 0.8]);
  assert.equal(revPad.trimStart, 0.5);
  assert.equal(revPad.trimEnd, 1);

  const revMidiTrack = reverseMidiClipNotesOnTrack(track, track.midiClips![0]);
  // n1 (0..1) & n2 (2..3) within span 0..3 swap positions (n2 -> startBeat 0, n1 -> startBeat 2); n3 at beat 8 stays untouched
  const n1 = revMidiTrack.notes.find((n) => n.id === 'n1')!;
  const n2 = revMidiTrack.notes.find((n) => n.id === 'n2')!;
  const n3 = revMidiTrack.notes.find((n) => n.id === 'n3')!;
  assert.equal(n2.startBeat, 0);
  assert.equal(n1.startBeat, 2);
  assert.equal(n3.startBeat, 8);
});

test('normalizeLoadedProjectState upgrades legacy projects with universal knobs, master dynamics & return buses', () => {
  const hydrated = normalizeLoadedProjectState({
    id: 'old',
    name: 'Legacy Song',
    bpm: 140,
    tracks: [makeAudioTrack()],
  });
  assert.ok((hydrated.universalKnobs?.length ?? 0) >= 14);
  assert.equal(hydrated.masterDynamics?.limiterEnabled, true);
  assert.ok(hydrated.tracks.some((t) => t.type === 'return'));
});
