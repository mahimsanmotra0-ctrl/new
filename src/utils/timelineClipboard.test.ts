import test from 'node:test';
import assert from 'node:assert/strict';
import { Track } from '../types/daw';
import {
  copyFromTimelineSelection,
  copyFromWholeClip,
  pasteClipboardOntoTracks,
} from './timelineClipboard';

function makeAudioTrack(): Track {
  return {
    id: 'trk_aud',
    name: '1 Drums Loop',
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
    fx: { filterCutoff: 16000, reverbMix: 0.1 },
    notes: [],
    audioClips: [
      {
        id: 'clip_a1',
        name: 'Loop.wav',
        bufferId: 'buf_loop',
        startBeat: 0,
        durationBeats: 8,
        peaks: [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8],
        trimStart: 0,
        trimEnd: 1,
      },
    ],
  };
}

function makeMidiTrack(): Track {
  return {
    id: 'trk_mid',
    name: '2 Keys',
    type: 'midi',
    color: '#2c3d59',
    volume: 0.85,
    pan: 0,
    mute: false,
    solo: false,
    instrumentType: 'synth',
    waveform: 'sawtooth',
    attack: 0.01,
    release: 0.25,
    fx: { filterCutoff: 12000, reverbMix: 0.15 },
    midiClips: [
      {
        id: 'mclip_1',
        name: 'Chord Seq',
        startBeat: 0,
        durationBeats: 8,
        color: '#2c3d59',
      },
    ],
    notes: [
      { id: 'n1', pitch: 60, startBeat: 0.5, durationBeats: 1, velocity: 100 },
      { id: 'n2', pitch: 64, startBeat: 2.5, durationBeats: 1, velocity: 110 },
      { id: 'n3', pitch: 67, startBeat: 4.5, durationBeats: 1, velocity: 105 },
    ],
  };
}

test('timelineClipboard copy & paste workflows', async (t) => {
  await t.test('copies partial audio selection and pastes at playhead without mutating source', () => {
    const tracks = [makeAudioTrack()];
    const copied = copyFromTimelineSelection(tracks, {
      trackId: 'trk_aud',
      clipId: 'clip_a1',
      clipKind: 'audio',
      startBeat: 2,
      endBeat: 6,
    });
    assert.ok(copied && copied.kind === 'audio');
    assert.equal(copied.durationBeats, 4);
    assert.equal(copied.trimStart, 0.25);
    assert.equal(copied.trimEnd, 0.75);

    const pasted = pasteClipboardOntoTracks(tracks, copied, 'trk_aud', 8, 'u1');
    assert.ok(pasted);
    assert.equal(pasted.pastedStartBeat, 8);
    assert.equal(pasted.nextPlayheadBeat, 12);

    const clips = pasted.tracks[0].audioClips || [];
    assert.equal(clips.length, 2);
    assert.equal(clips[0].startBeat, 0);
    assert.equal(clips[0].durationBeats, 8);
    assert.equal(clips[1].startBeat, 8);
    assert.equal(clips[1].durationBeats, 4);
    assert.equal(clips[1].trimStart, 0.25);
    assert.equal(clips[1].trimEnd, 0.75);
  });

  await t.test('copies partial MIDI slice preserving relative note offsets on paste', () => {
    const tracks = [makeMidiTrack()];
    const copied = copyFromTimelineSelection(tracks, {
      trackId: 'trk_mid',
      clipId: 'mclip_1',
      clipKind: 'midi',
      startBeat: 2,
      endBeat: 6,
    });
    assert.ok(copied && copied.kind === 'midi');
    assert.equal(copied.durationBeats, 4);
    assert.equal(copied.relativeNotes.length, 2);
    assert.equal(copied.relativeNotes[0].pitch, 64);
    assert.equal(copied.relativeNotes[0].startBeat, 0.5);
    assert.equal(copied.relativeNotes[1].pitch, 67);
    assert.equal(copied.relativeNotes[1].startBeat, 2.5);

    const pasted = pasteClipboardOntoTracks(tracks, copied, 'trk_mid', 12, 'm1');
    assert.ok(pasted);
    const updatedTrack = pasted.tracks[0];
    assert.equal(updatedTrack.midiClips?.length, 2);
    assert.equal(updatedTrack.notes.length, 5);
    const pastedNotes = updatedTrack.notes.filter((n) => n.id.includes('note_paste_m1'));
    assert.equal(pastedNotes.length, 2);
    assert.equal(pastedNotes[0].startBeat, 12.5);
    assert.equal(pastedNotes[1].startBeat, 14.5);
  });

  await t.test('copies whole clip and supports pasting sequentially with unique IDs', () => {
    const tracks = [makeMidiTrack(), makeAudioTrack()];
    const copied = copyFromWholeClip(tracks, {
      trackId: 'trk_mid',
      clipId: 'mclip_1',
      clipKind: 'midi',
    });
    assert.ok(copied && copied.kind === 'midi');
    assert.equal(copied.durationBeats, 8);
    assert.equal(copied.relativeNotes.length, 3);

    const p1 = pasteClipboardOntoTracks(tracks, copied, 'trk_mid', 8, 'seq1');
    assert.ok(p1);
    const p2 = pasteClipboardOntoTracks(p1.tracks, copied, 'trk_mid', p1.nextPlayheadBeat, 'seq2');
    assert.ok(p2);

    const finalClips = p2.tracks[0].midiClips || [];
    assert.equal(finalClips.length, 3);
    assert.deepEqual(
      finalClips.map((c) => c.startBeat),
      [0, 8, 16]
    );
    const uniqueIds = new Set(finalClips.map((c) => c.id));
    assert.equal(uniqueIds.size, 3);
  });
});
