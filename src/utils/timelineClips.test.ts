import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getGridStepBeats,
  getGridSubdivisionsPerBar,
  snapBeatToGrid,
  getTrackAudioClips,
  getTrackMidiClips,
  slicePeaksRange,
  sliceAudioClipRange,
  sliceMidiClipAndNotes,
  moveMidiClipWithNotes,
  ensureTrackMidiClipCoversNote,
  ensureTrackMidiClipsCoverNotes,
  resolveNonOverlappingAudioClips,
  resolveNonOverlappingMidiClipsAndNotes,
  clampClipResizeBounds,
  clampVelocity,
  findContactedResizeNeighbors,
  mergeExtendedMidiClips,
  mergeExtendedAudioClips,
  getAdaptiveGridLabel,
  getVisibleGridLines,
  buildTimelineGridBackground,
  buildTimelineRulerTicksBackground,
  computeEffectiveGridStepBeats,
  quantizeMidiNotes,
  getSelectionBeatStep,
  getVisibleColumnSnapStep,
  getColumnSelectionSnapStep,
  computeInclusiveColumnSelectionRange,
  collectClipSlicesInGridRange,
  collectMarqueeSelectedClips,
  deleteClipsInTracks,
  duplicateClipsInTracks,
  moveSelectedClipsByDelta,
  createEmptyMidiClipOnTrack,
  computeUpdatedLoopRange,
  resolveUnifiedDragSelection,
  reorderTracksInList,
  shouldAutoExtendHorizontalBars,
  computeAudioClipLoopLayout,
  expandAudioClipForResize,
  expandMidiClipWithNotes,
  getEmptyTracksInGridRange,
  moveGridSlicesByDelta,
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

test('resolveNonOverlappingAudioClips trims and splits existing clips without overlaps', () => {
  const existing: AudioClipData[] = [
    { id: 'a1', name: 'Left', bufferId: 'b1', startBeat: 0, durationBeats: 8, peaks: [0.2, 0.4, 0.6, 0.8], trimStart: 0, trimEnd: 1 },
    { id: 'a2', name: 'Right', bufferId: 'b1', startBeat: 12, durationBeats: 4, peaks: [0.3, 0.5], trimStart: 0, trimEnd: 1 },
  ];
  const incoming: AudioClipData = {
    id: 'a_in',
    name: 'Slice',
    bufferId: 'b2',
    startBeat: 4,
    durationBeats: 10, // Overlaps [4..8] of a1 and [12..14] of a2
    peaks: [0.9],
    trimStart: 0,
    trimEnd: 1,
  };

  const resolved = resolveNonOverlappingAudioClips(existing, incoming);
  assert.equal(resolved.length, 3);
  assert.equal(resolved[0].startBeat, 0);
  assert.equal(resolved[0].durationBeats, 4);
  assert.equal(resolved[1].id, 'a_in');
  assert.equal(resolved[1].startBeat, 4);
  assert.equal(resolved[1].durationBeats, 10);
  assert.equal(resolved[2].startBeat, 14);
  assert.equal(resolved[2].durationBeats, 2);

  for (let i = 0; i < resolved.length - 1; i++) {
    assert.ok(resolved[i].startBeat + resolved[i].durationBeats <= resolved[i + 1].startBeat + 1e-4);
  }
});

test('resolveNonOverlappingMidiClipsAndNotes resolves clip and note overlaps cleanly', () => {
  const existingClips: MidiClipData[] = [
    { id: 'm1', name: 'A', startBeat: 0, durationBeats: 8 },
    { id: 'm2', name: 'B', startBeat: 10, durationBeats: 6 },
  ];
  const existingNotes: MidiNote[] = [
    { id: 'n1', pitch: 60, startBeat: 1, durationBeats: 1, velocity: 100 },
    { id: 'n2', pitch: 64, startBeat: 5, durationBeats: 2, velocity: 100 }, // covered/overwritten by incoming 4..12
    { id: 'n3', pitch: 67, startBeat: 11, durationBeats: 3, velocity: 100 }, // crosses 12 -> 12..14
  ];
  const incomingClip: MidiClipData = { id: 'm_in', name: 'In', startBeat: 4, durationBeats: 8 };
  const incomingNotes: MidiNote[] = [{ id: 'nin', pitch: 72, startBeat: 6, durationBeats: 1, velocity: 110 }];

  const res = resolveNonOverlappingMidiClipsAndNotes(existingClips, existingNotes, incomingClip, incomingNotes);
  assert.equal(res.clips.length, 3);
  assert.equal(res.clips[0].startBeat, 0);
  assert.equal(res.clips[0].durationBeats, 4);
  assert.equal(res.clips[1].id, 'm_in');
  assert.equal(res.clips[1].startBeat, 4);
  assert.equal(res.clips[1].durationBeats, 8);
  assert.equal(res.clips[2].startBeat, 12);
  assert.equal(res.clips[2].durationBeats, 4);

  for (let i = 0; i < res.clips.length - 1; i++) {
    assert.ok(res.clips[i].startBeat + res.clips[i].durationBeats <= res.clips[i + 1].startBeat + 1e-4);
  }

  assert.ok(res.notes.some((n) => n.id === 'n1'));
  assert.ok(!res.notes.some((n) => n.id === 'n2'));
  assert.ok(res.notes.some((n) => n.id === 'nin'));
  const splitRight = res.notes.find((n) => n.pitch === 67);
  assert.ok(splitRight);
  assert.equal(splitRight.startBeat, 12);
  assert.equal(splitRight.durationBeats, 2);
});

test('ensureTrackMidiClipsCoverNotes never overlaps subsequent clips when writing endlessly', () => {
  const track = makeBaseTrack({
    midiClips: [
      { id: 'c1', name: 'Part 1', startBeat: 0, durationBeats: 4 },
      { id: 'c2', name: 'Part 2', startBeat: 8, durationBeats: 4 },
    ],
  });

  const endlessNotes: MidiNote[] = [
    { id: 'n1', pitch: 60, startBeat: 0, durationBeats: 1, velocity: 100 },
    { id: 'n2', pitch: 62, startBeat: 5, durationBeats: 1, velocity: 100 }, // gap 4..8, must stop at 8
    { id: 'n3', pitch: 64, startBeat: 20, durationBeats: 2, velocity: 100 }, // far right, extends c2 or adds clip
  ];

  const clips = ensureTrackMidiClipsCoverNotes(track, endlessNotes);
  for (let i = 0; i < clips.length - 1; i++) {
    const end = clips[i].startBeat + clips[i].durationBeats;
    assert.ok(
      end <= clips[i + 1].startBeat + 1e-4,
      `Clip ${i} end (${end}) overlapped clip ${i + 1} start (${clips[i + 1].startBeat})`
    );
  }
  assert.ok(clips.some((c) => c.startBeat <= 20 && c.startBeat + c.durationBeats >= 22));
});

test('clampClipResizeBounds prevents left/right edge trim from overlapping adjacent clips', () => {
  const clips = [
    { id: 'c1', startBeat: 0, durationBeats: 4 },
    { id: 'c2', startBeat: 6, durationBeats: 4 },
    { id: 'c3', startBeat: 12, durationBeats: 4 },
  ];

  const leftClamp = clampClipResizeBounds(clips, 'c2', 'left', 2, 8);
  assert.equal(leftClamp.startBeat, 4);
  assert.equal(leftClamp.durationBeats, 6);

  const rightClamp = clampClipResizeBounds(clips, 'c2', 'right', 6, 10);
  assert.equal(rightClamp.startBeat, 6);
  assert.equal(rightClamp.durationBeats, 6);
});

test('clampVelocity constrains MIDI velocities strictly to 1..127', () => {
  assert.equal(clampVelocity(-20), 1);
  assert.equal(clampVelocity(0), 1);
  assert.equal(clampVelocity(64.6), 65);
  assert.equal(clampVelocity(200), 127);
  assert.equal(clampVelocity(NaN), 100);
});

test('sliceAudioClipRange and sliceMidiClipAndNotes omit <= 0.05 beat micro-slivers without overlaps', () => {
  const audioClip: AudioClipData = {
    id: 'a_tight',
    name: 'Tight.wav',
    bufferId: 'b_tight',
    startBeat: 4,
    durationBeats: 8,
    peaks: [0.2, 0.4, 0.6, 0.8],
    trimStart: 0,
    trimEnd: 1,
  };
  const audioSplit = sliceAudioClipRange(audioClip, 4.03, 11.97, 'a_ext');
  assert.ok(audioSplit);
  assert.equal(audioSplit.leftRemainder, undefined);
  assert.equal(audioSplit.rightRemainder, undefined);
  assert.equal(audioSplit.extracted.startBeat, 4.03);
  assert.ok(Math.abs(audioSplit.extracted.durationBeats - 7.94) < 1e-6);

  const midiClip: MidiClipData = {
    id: 'm_tight',
    name: 'Lead',
    startBeat: 4,
    durationBeats: 8,
  };
  const notes: MidiNote[] = [
    { id: 'n1', pitch: 60, startBeat: 5, durationBeats: 1, velocity: 100 },
  ];
  const midiSplit = sliceMidiClipAndNotes(midiClip, notes, 4.03, 11.97, 'm_ext');
  assert.ok(midiSplit);
  assert.equal(midiSplit.leftClip, undefined);
  assert.equal(midiSplit.rightClip, undefined);
  assert.equal(midiSplit.extractedClip.startBeat, 4.03);
  assert.ok(Math.abs(midiSplit.extractedClip.durationBeats - 7.94) < 1e-6);
});

test('mergeExtendedMidiClips merges clips into one when extending into contact (right & left), never on shrink', () => {
  const clips: MidiClipData[] = [
    { id: 'c1', name: 'Part 1', startBeat: 0, durationBeats: 4 },
    { id: 'c2', name: 'Part 2', startBeat: 6, durationBeats: 4 },
    { id: 'c3', name: 'Part 3', startBeat: 12, durationBeats: 4 },
  ];

  // Extend c1 right from 4 -> 6 (comes into contact with c2) => merges c1 + c2 into [0..10]
  const rightTouch = mergeExtendedMidiClips(clips, 'c1', 'right', 0, 6, 0, 4);
  assert.deepEqual(rightTouch.mergedIds, ['c2']);
  assert.equal(rightTouch.clips.length, 2);
  assert.equal(rightTouch.clips[0].id, 'c1');
  assert.equal(rightTouch.clips[0].startBeat, 0);
  assert.equal(rightTouch.clips[0].durationBeats, 10);

  // Extend c3 left from 12 -> 10 (comes into contact with merged c1 [0..10]) => merges all into [0..16]
  const leftTouch = mergeExtendedMidiClips(rightTouch.clips, 'c3', 'left', 10, 6, 12, 4);
  assert.deepEqual(leftTouch.mergedIds, ['c1']);
  assert.equal(leftTouch.clips.length, 1);
  assert.equal(leftTouch.clips[0].startBeat, 0);
  assert.equal(leftTouch.clips[0].durationBeats, 16);

  // Adjacent touching clips [0..4] & [4..8]: shrinking c1 leftwards to [0..3] must NOT merge
  const touching: MidiClipData[] = [
    { id: 't1', name: 'A', startBeat: 0, durationBeats: 4 },
    { id: 't2', name: 'B', startBeat: 4, durationBeats: 4 },
  ];
  const shrink = mergeExtendedMidiClips(touching, 't1', 'right', 0, 3, 0, 4);
  assert.deepEqual(shrink.mergedIds, []);
  assert.equal(shrink.clips.length, 2);
  assert.equal(shrink.clips[0].durationBeats, 3);

  // Extending touching clip t1 rightwards past 4 merges t1 + t2 into [0..8]
  const extendTouch = mergeExtendedMidiClips(touching, 't1', 'right', 0, 5, 0, 4);
  assert.deepEqual(extendTouch.mergedIds, ['t2']);
  assert.equal(extendTouch.clips.length, 1);
  assert.equal(extendTouch.clips[0].startBeat, 0);
  assert.equal(extendTouch.clips[0].durationBeats, 8);
});

test('mergeExtendedAudioClips combines same-buffer and cross-buffer audio clips cleanly on contact', () => {
  const sameBufClips: AudioClipData[] = [
    { id: 'a1', name: 'Loop A', bufferId: 'buf_1', startBeat: 0, durationBeats: 4, peaks: [0.2, 0.4], trimStart: 0, trimEnd: 0.5 },
    { id: 'a2', name: 'Loop B', bufferId: 'buf_1', startBeat: 5, durationBeats: 4, peaks: [0.6, 0.8], trimStart: 0.5, trimEnd: 1 },
  ];
  const resSame = mergeExtendedAudioClips(sameBufClips, 'a1', 'right', 0, 5, 0, 4);
  assert.deepEqual(resSame.mergedIds, ['a2']);
  assert.equal(resSame.sameBufferContiguous, true);
  assert.equal(resSame.clips.length, 1);
  assert.equal(resSame.clips[0].startBeat, 0);
  assert.equal(resSame.clips[0].durationBeats, 9);
  assert.equal(resSame.clips[0].trimStart, 0);
  assert.equal(resSame.clips[0].trimEnd, 1);
  assert.deepEqual(resSame.clips[0].peaks, [0.2, 0.4, 0.6, 0.8]);

  const diffBufClips: AudioClipData[] = [
    { id: 'x1', name: 'Beat 1', bufferId: 'buf_x', startBeat: 0, durationBeats: 4, peaks: [0.5], trimStart: 0, trimEnd: 1 },
    { id: 'x2', name: 'Beat 2', bufferId: 'buf_y', startBeat: 4, durationBeats: 4, peaks: [0.7], trimStart: 0, trimEnd: 1 },
  ];
  const contacted = findContactedResizeNeighbors(diffBufClips, 'x1', 'right', 0, 5, 0, 4);
  assert.equal(contacted.length, 1);
  const resDiff = mergeExtendedAudioClips(diffBufClips, 'x1', 'right', 0, 5, 0, 4);
  assert.equal(resDiff.sameBufferContiguous, false);
  assert.equal(resDiff.clips.length, 1);
  assert.equal(resDiff.clips[0].durationBeats, 8);
});

test('adaptive grid adapts smoothly across zoom levels and keeps visible grid lines bounded', () => {
  assert.equal(getGridStepBeats('adaptive', 40), 4);
  assert.equal(getGridStepBeats('adaptive', 68), 2);
  assert.equal(getGridStepBeats('adaptive', 84), 1);
  assert.equal(getGridStepBeats('adaptive', 200), 0.5);
  assert.equal(getGridStepBeats('adaptive', 500), 0.25);
  assert.equal(getGridStepBeats('adaptive', 1200), 0.0625);
  assert.equal(getGridStepBeats('adaptive', 2400), 0.03125);
  assert.equal(getGridStepBeats('adaptive', 8000), 0.015625);

  assert.equal(getAdaptiveGridLabel(4), '1B');
  assert.equal(getAdaptiveGridLabel(0.5), '1/8');
  assert.equal(getAdaptiveGridLabel(0.0625), '1/64');

  const clipLines = getVisibleGridLines(4, 8, 1, 21, { excludeStart: true, excludeEnd: true });
  assert.deepEqual(
    clipLines.map((l) => l.beat),
    [5, 6, 7]
  );

  // Even at extreme zoom with tiny step, line count stays bounded and aligned
  const denseLines = getVisibleGridLines(0, 64, 0.015625, 25, { maxLines: 200 });
  assert.ok(denseLines.length > 0 && denseLines.length <= 200);
});

test('quantizeMidiNotes snaps off-grid notes across all or targeted notes while clamping >= 0', () => {
  const offGrid: MidiNote[] = [
    { id: 'n1', pitch: 60, startBeat: 0.11, durationBeats: 0.5, velocity: 100 },
    { id: 'n2', pitch: 64, startBeat: 1.38, durationBeats: 0.25, velocity: 90 },
    { id: 'n3', pitch: 67, startBeat: 2.89, durationBeats: 0.5, velocity: 110 },
  ];

  const allQuantized = quantizeMidiNotes(offGrid, 0.25);
  assert.deepEqual(
    allQuantized.map((n) => n.startBeat),
    [0, 1.5, 3]
  );

  const halfBeatQuantized = quantizeMidiNotes(offGrid, 0.5);
  assert.deepEqual(
    halfBeatQuantized.map((n) => n.startBeat),
    [0, 1.5, 3]
  );

  const singleTargeted = quantizeMidiNotes(offGrid, 0.25, ['n2']);
  assert.equal(singleTargeted[0].startBeat, 0.11);
  assert.equal(singleTargeted[1].startBeat, 1.5);
  assert.equal(singleTargeted[2].startBeat, 2.89);
});

test('buildTimelineGridBackground generates bounded multi-layer gradients with exact phase alignment', () => {
  const normal = buildTimelineGridBackground({
    pixelsPerBar: 84,
    gridStepBeats: 0.5,
    majorBarColor: 'rgba(87,217,159,0.4)',
    barColor: 'rgba(255,255,255,0.2)',
    beatColor: 'rgba(255,255,255,0.1)',
    subColor: 'rgba(255,255,255,0.05)',
    phaseOffsetPx: 42,
  });
  assert.ok(normal.backgroundImage.includes('336px')); // 4 bars = 336px
  assert.ok(normal.backgroundImage.includes('84px')); // 1 bar = 84px
  assert.ok(normal.backgroundImage.includes('21px')); // 1 beat = 21px
  assert.ok(normal.backgroundImage.includes('10.5px')); // 1/2 beat = 10.5px
  assert.equal(normal.backgroundPositionX, '-42px');
  assert.equal(normal.effectiveStepBeats, 0.5);

  // Tiny subdivision steps double automatically when zoomed far out (<4px)
  const zoomedOut = buildTimelineGridBackground({
    pixelsPerBar: 40,
    gridStepBeats: 0.125,
    majorBarColor: '#a',
    barColor: '#b',
    beatColor: '#c',
    subColor: '#d',
  });
  assert.ok(zoomedOut.effectiveStepBeats >= 0.5);
  assert.equal(zoomedOut.backgroundPositionX, '0px');
});

test('getSelectionBeatStep never forces 4-beat bar increments even when zoomed far out', () => {
  assert.ok(getSelectionBeatStep('adaptive', 40, true) <= 0.25);
  assert.ok(getSelectionBeatStep('adaptive', 84, true) <= 0.25);
  assert.ok(getSelectionBeatStep('adaptive', 280, true) <= 0.0625);
});

test('collectMarqueeSelectedClips selects clips across multiple tracks simultaneously', () => {
  const t0 = makeBaseTrack({
    id: 't0',
    type: 'audio',
    audioClips: [{ id: 'a0', name: 'A0', bufferId: 'b0', startBeat: 2, durationBeats: 4, peaks: [0.5] }],
  });
  const t1 = makeBaseTrack({
    id: 't1',
    type: 'midi',
    midiClips: [{ id: 'm1', name: 'M1', startBeat: 3, durationBeats: 4 }],
  });
  const t2 = makeBaseTrack({
    id: 't2',
    type: 'midi',
    midiClips: [{ id: 'm2', name: 'M2', startBeat: 12, durationBeats: 4 }],
  });

  const hits = collectMarqueeSelectedClips([t0, t1, t2], 0, 2, 1.5, 5);
  assert.equal(hits.length, 2);
  assert.deepEqual(
    hits.map((h) => h.clipId),
    ['a0', 'm1']
  );
});

test('duplicateClipsInTracks, moveSelectedClipsByDelta, deleteClipsInTracks, and createEmptyMidiClipOnTrack behave cleanly', () => {
  const t0 = makeBaseTrack({
    id: 't0',
    type: 'midi',
    midiClips: [{ id: 'm0', name: 'Clip 0', startBeat: 0, durationBeats: 4 }],
    notes: [{ id: 'n0', pitch: 60, startBeat: 1, durationBeats: 1, velocity: 100 }],
  });
  const t1 = makeBaseTrack({
    id: 't1',
    type: 'midi',
    midiClips: [{ id: 'm1', name: 'Clip 1', startBeat: 8, durationBeats: 4 }],
    notes: [{ id: 'n1', pitch: 64, startBeat: 9, durationBeats: 1, velocity: 100 }],
  });

  // Duplicate m0 via Ctrl+D equivalent
  const dup = duplicateClipsInTracks([t0, t1], [{ trackId: 't0', clipId: 'm0', clipKind: 'midi' }], 'test');
  assert.equal(dup.duplicated.length, 1);
  assert.equal(getTrackMidiClips(dup.tracks[0]).length, 2);
  assert.equal(getTrackMidiClips(dup.tracks[0])[1].startBeat, 4);
  assert.equal(dup.tracks[0].notes.length, 2);
  assert.equal(dup.tracks[0].notes[1].startBeat, 5);

  // Move original m0 down onto t1 and +2 beats right via Arrow keys
  const moved = moveSelectedClipsByDelta(dup.tracks, [{ trackId: 't0', clipId: 'm0', clipKind: 'midi' }], 2, 1);
  assert.equal(moved.moved[0].trackId, 't1');
  const t1Clips = getTrackMidiClips(moved.tracks[1]);
  assert.ok(t1Clips.some((c) => c.id === 'm0' && c.startBeat === 2));
  assert.ok(moved.tracks[1].notes.some((n) => n.id === 'n0' && n.startBeat === 3));

  // Delete m0
  const afterDel = deleteClipsInTracks(moved.tracks, moved.moved);
  assert.ok(!getTrackMidiClips(afterDel[1]).some((c) => c.id === 'm0'));
  assert.ok(!afterDel[1].notes.some((n) => n.id === 'n0'));

  // Create empty MIDI clip on empty grid slot
  const emptyRes = createEmptyMidiClipOnTrack(afterDel[0], 12, 2, 'mclip_new');
  assert.ok(getTrackMidiClips(emptyRes.track).some((c) => c.id === 'mclip_new' && c.startBeat === 12 && c.durationBeats === 2));
});

test('getVisibleColumnSnapStep aligns snapping to visible column grid lines and honors Alt free bypass', () => {
  // Default 84 px/bar adaptive grid cleanly picks 1.0 beat (1/4) columns (21 px spacing)
  assert.equal(getVisibleColumnSnapStep('adaptive', 84, false), 1);
  // Fixed 1/4 grid has 1.0 beat visible columns at 84 px/bar
  assert.equal(getVisibleColumnSnapStep('1/4', 84, false), 1);
  // Fixed 1/32 at 40 px/bar (0.125b = 1.25px < 8px) doubles cleanly up to visible column >= 8px (1.0b = 10px)
  assert.equal(getVisibleColumnSnapStep('1/32', 40, false), 1);
  // Refined adaptive Auto mode maintains comfortable >= 16px columns across zoom range
  for (const pxPerBar of [64, 84, 140, 280, 640, 1400]) {
    const step = getVisibleColumnSnapStep('adaptive', pxPerBar, false);
    const colWidth = step * (pxPerBar / 4);
    assert.ok(colWidth >= 16, `Expected adaptive column >= 16px at ${pxPerBar} px/bar, got ${colWidth}px`);
  }
  // Holding Alt enables micro sub-step bypassing visible column snap
  assert.ok(getVisibleColumnSnapStep('adaptive', 84, true) < 0.5);
  // Fully zoomed out (< 40 px/bar => pxPerBeat < 10): beat lines hidden, snaps strictly to Bar (4)
  assert.equal(getVisibleColumnSnapStep('adaptive', 28, false), 4);
  assert.equal(getVisibleColumnSnapStep('1/16', 28, false), 4);
  assert.equal(getVisibleColumnSnapStep('1/4', 28, false), 4);
  // Extreme zoom-out (< 10 px/bar): snaps cleanly to Major-Bar (16)
  assert.equal(getVisibleColumnSnapStep('adaptive', 8, false), 16);

  // Column selection at full zoom-out (40 px/bar => 10 px/beat) allows 1-beat single column (never jumps to 4)
  assert.equal(getColumnSelectionSnapStep('adaptive', 40, false), 1);
  assert.equal(getColumnSelectionSnapStep('1/32', 40, false), 1);
  assert.equal(getColumnSelectionSnapStep('adaptive', 40, true), 0.25);

  const oneCol = computeInclusiveColumnSelectionRange(1.2, 1.85, 1, false);
  assert.deepEqual(oneCol, { startBeat: 1, endBeat: 2 });
  const twoColsLeft = computeInclusiveColumnSelectionRange(3.7, 2.2, 1, false);
  assert.deepEqual(twoColsLeft, { startBeat: 2, endBeat: 4 });
  const freeTiny = computeInclusiveColumnSelectionRange(1.12, 1.38, 1, true);
  assert.deepEqual(freeTiny, { startBeat: 1.12, endBeat: 1.38 });
});

test('computeUpdatedLoopRange moves entire loop range from center without changing duration and resizes from handles', () => {
  // Drag center right by 3.7 beats snapped to 0.5 => [4.0 .. 12.0], length strictly preserved at 8
  const moved = computeUpdatedLoopRange({
    mode: 'move',
    initialStartBeat: 0,
    initialEndBeat: 8,
    deltaBeats: 3.7,
    snapStepBeats: 0.5,
  });
  assert.equal(moved.startBeat, 3.5);
  assert.equal(moved.endBeat, 11.5);
  assert.equal(moved.endBeat - moved.startBeat, 8);

  // Drag center left past 0 clamps at 0 while still preserving length 8
  const movedZero = computeUpdatedLoopRange({
    mode: 'move',
    initialStartBeat: 2,
    initialEndBeat: 10,
    deltaBeats: -5,
    snapStepBeats: 1,
  });
  assert.equal(movedZero.startBeat, 0);
  assert.equal(movedZero.endBeat, 8);

  // Resize left edge inwards & clamp at minLengthBeats
  const resLeft = computeUpdatedLoopRange({
    mode: 'resize-left',
    initialStartBeat: 4,
    initialEndBeat: 12,
    deltaBeats: 10,
    snapStepBeats: 0.5,
    minLengthBeats: 1,
  });
  assert.equal(resLeft.startBeat, 11);
  assert.equal(resLeft.endBeat, 12);

  // Resize right edge outwards
  const resRight = computeUpdatedLoopRange({
    mode: 'resize-right',
    initialStartBeat: 4,
    initialEndBeat: 12,
    deltaBeats: 4.1,
    snapStepBeats: 0.5,
  });
  assert.equal(resRight.startBeat, 4);
  assert.equal(resRight.endBeat, 16);
});

test('buildTimelineRulerTicksBackground locks horizontally to buildTimelineGridBackground with bottom-aligned ticks', () => {
  const grid = buildTimelineGridBackground({
    pixelsPerBar: 120,
    gridStepBeats: 0.5,
    majorBarColor: 'rgba(87,217,159,0.4)',
    barColor: 'rgba(255,255,255,0.2)',
    beatColor: 'rgba(255,255,255,0.1)',
    subColor: 'rgba(255,255,255,0.05)',
    phaseOffsetPx: 60,
  });
  const ruler = buildTimelineRulerTicksBackground({
    pixelsPerBar: 120,
    gridStepBeats: 0.5,
    majorBarColor: 'rgba(87,217,159,0.4)',
    barColor: 'rgba(255,255,255,0.2)',
    beatColor: 'rgba(255,255,255,0.1)',
    subColor: 'rgba(255,255,255,0.05)',
    phaseOffsetPx: 60,
  });
  assert.equal(ruler.effectiveStepBeats, grid.effectiveStepBeats);
  assert.ok(ruler.backgroundSize.includes('120px 100%'));
  assert.ok(ruler.backgroundSize.includes('60px 68%'));
  assert.ok(ruler.backgroundSize.includes('30px 44%'));
  assert.ok(ruler.backgroundSize.includes('15px 26%'));
  assert.ok(ruler.backgroundRepeat.includes('repeat-x'));
  // Every grid layer phase offset appears verbatim in the ruler offsets
  const gridOffsets = grid.backgroundPositionX.split(',').map((s) => s.trim());
  const rulerOffsets = ruler.backgroundPositionX.split(',').map((s) => s.trim());
  for (const offset of gridOffsets) {
    assert.ok(rulerOffsets.includes(offset), `Expected ruler to include grid phase offset ${offset}`);
  }
});

test('resolveUnifiedDragSelection unifies up/down/left/right marquee selection across tracks without stale dual states', () => {
  const t0 = makeBaseTrack({
    id: 't0',
    type: 'midi',
    midiClips: [{ id: 'm0', name: 'M0', startBeat: 8, durationBeats: 4 }],
  });
  const t1 = makeBaseTrack({
    id: 't1',
    type: 'midi',
    midiClips: [{ id: 'm1', name: 'M1', startBeat: 16, durationBeats: 4 }],
  });

  // Single point click sets a point column selection on t0 without clips
  const point = resolveUnifiedDragSelection({
    tracks: [t0, t1],
    startRowIdx: 0,
    currentRowIdx: 0,
    startBeat: 2.3,
    currentBeat: 2.3,
    snapStepBeats: 0.5,
    hasMoved: false,
  });
  assert.equal(point.selectedClips.length, 0);
  assert.ok(point.gridSelection?.isPointClick);
  assert.equal(point.gridSelection?.startBeat, 2);
  assert.equal(point.gridSelection?.endBeat, 2.5);

  // Drag upwards and leftwards from row 1 beat 5 -> row 0 beat 1 across empty grid spans both tracks cleanly
  const emptyMulti = resolveUnifiedDragSelection({
    tracks: [t0, t1],
    startRowIdx: 1,
    currentRowIdx: 0,
    startBeat: 5,
    currentBeat: 1,
    snapStepBeats: 0.5,
    hasMoved: true,
  });
  assert.equal(emptyMulti.selectedClips.length, 0);
  assert.deepEqual(emptyMulti.gridSelection?.trackIds, ['t0', 't1']);
  assert.equal(emptyMulti.gridSelection?.startBeat, 1);
  assert.equal(emptyMulti.gridSelection?.endBeat, 5);
  assert.equal(emptyMulti.gridSelection?.isPointClick, false);

  // Drag from empty grid onto part of clip m0 [8,12] keeps the full swept rectangle [7,10] continuously
  const partialHit = resolveUnifiedDragSelection({
    tracks: [t0, t1],
    startRowIdx: 0,
    currentRowIdx: 0,
    startBeat: 7,
    currentBeat: 10,
    snapStepBeats: 0.5,
    hasMoved: true,
  });
  assert.equal(partialHit.selectedClips.length, 0);
  assert.equal(partialHit.partialSelection, null);
  assert.deepEqual(partialHit.gridSelection, {
    trackIds: ['t0'],
    primaryTrackId: 't0',
    startBeat: 7,
    endBeat: 10,
    isPointClick: false,
  });
  assert.deepEqual(collectClipSlicesInGridRange([t0, t1], partialHit.gridSelection), [
    {
      trackId: 't0',
      clipId: 'm0',
      clipKind: 'midi',
      startBeat: 8,
      endBeat: 10,
    },
  ]);

  // Drag completely across clip m0 and empty track t1 preserves continuous multi-track gridSelection [7,13]
  const clipHit = resolveUnifiedDragSelection({
    tracks: [t0, t1],
    startRowIdx: 0,
    currentRowIdx: 1,
    startBeat: 7,
    currentBeat: 13,
    snapStepBeats: 0.5,
    hasMoved: true,
  });
  assert.equal(clipHit.selectedClips.length, 0);
  assert.equal(clipHit.partialSelection, null);
  assert.deepEqual(clipHit.gridSelection, {
    trackIds: ['t0', 't1'],
    primaryTrackId: 't0',
    startBeat: 7,
    endBeat: 13,
    isPointClick: false,
  });
  assert.deepEqual(collectClipSlicesInGridRange([t0, t1], clipHit.gridSelection), [
    {
      trackId: 't0',
      clipId: 'm0',
      clipKind: 'midi',
      startBeat: 8,
      endBeat: 12,
    },
  ]);
});

test('reorderTracksInList moves tracks up, down, clamps boundaries, and preserves immutability', () => {
  const t1 = makeBaseTrack({ id: 't1', name: 'Kick' });
  const t2 = makeBaseTrack({ id: 't2', name: 'Bass' });
  const t3 = makeBaseTrack({ id: 't3', name: 'Lead' });
  const list = [t1, t2, t3];

  // Move middle track up
  const movedUp = reorderTracksInList(list, 't2', 'up');
  assert.deepEqual(movedUp.map((t) => t.id), ['t2', 't1', 't3']);
  assert.deepEqual(list.map((t) => t.id), ['t1', 't2', 't3']);

  // Move middle track down
  const movedDown = reorderTracksInList(list, 't2', 'down');
  assert.deepEqual(movedDown.map((t) => t.id), ['t1', 't3', 't2']);

  // Boundary clamp: moving first up or last down returns original reference unchanged
  assert.equal(reorderTracksInList(list, 't1', 'up'), list);
  assert.equal(reorderTracksInList(list, 't3', 'down'), list);
  assert.equal(reorderTracksInList(list, 'unknown', 'up'), list);

  // Explicit target index
  const jump = reorderTracksInList(list, 't3', 0);
  assert.deepEqual(jump.map((t) => t.id), ['t3', 't1', 't2']);
});

test('shouldAutoExtendHorizontalBars detects horizontal scroll near right edge cleanly', () => {
  assert.equal(
    shouldAutoExtendHorizontalBars({
      worldScrollLeftPx: 0,
      viewportWidthPx: 1000,
      worldTotalWidthPx: 5000,
    }),
    false
  );
  assert.equal(
    shouldAutoExtendHorizontalBars({
      worldScrollLeftPx: 2500,
      viewportWidthPx: 1000,
      worldTotalWidthPx: 5000,
    }),
    false
  );
  assert.equal(
    shouldAutoExtendHorizontalBars({
      worldScrollLeftPx: 3820,
      viewportWidthPx: 1000,
      worldTotalWidthPx: 5000,
      thresholdPx: 220,
    }),
    true
  );
  // Does not extend when total content already fits inside viewport
  assert.equal(
    shouldAutoExtendHorizontalBars({
      worldScrollLeftPx: 20,
      viewportWidthPx: 1000,
      worldTotalWidthPx: 1000,
    }),
    false
  );
});

test('expandMidiClipWithNotes duplicates pattern notes on right/left expansion and preserves unrelated clips', () => {
  const clip: MidiClipData = { id: 'mc1', name: 'Lead', startBeat: 0, durationBeats: 4 };
  const otherClipNotes: MidiNote[] = [
    { id: 'other_1', pitch: 72, startBeat: 16, durationBeats: 1, velocity: 100 },
  ];
  const baseNotes: MidiNote[] = [
    { id: 'n1', pitch: 60, startBeat: 0, durationBeats: 0.5, velocity: 110 },
    { id: 'n2', pitch: 64, startBeat: 2, durationBeats: 1, velocity: 95 },
    ...otherClipNotes,
  ];

  // Expand right from 4 -> 10 beats (2.5 cycles of 4 beats)
  const expanded = expandMidiClipWithNotes({
    clip,
    allNotes: baseNotes,
    edge: 'right',
    initialStartBeat: 0,
    initialDurationBeats: 4,
    nextStartBeat: 0,
    nextDurationBeats: 10,
  });

  assert.equal(expanded.updatedClip.durationBeats, 10);
  assert.equal(expanded.updatedClip.sourceDurationBeats, 4);

  const clipNotes = expanded.updatedNotes.filter((n) => n.startBeat < 10);
  assert.deepEqual(
    clipNotes.map((n) => ({ pitch: n.pitch, start: n.startBeat })),
    [
      { pitch: 60, start: 0 },
      { pitch: 64, start: 2 },
      { pitch: 60, start: 4 },
      { pitch: 64, start: 6 },
      { pitch: 60, start: 8 },
    ]
  );
  // Unrelated note at beat 16 remains untouched
  assert.ok(expanded.updatedNotes.some((n) => n.id === 'other_1' && n.startBeat === 16));

  // Shrink back to 4 beats -> cleans tiled copies and keeps original notes
  const shrunk = expandMidiClipWithNotes({
    clip: expanded.updatedClip,
    allNotes: expanded.updatedNotes,
    edge: 'right',
    initialStartBeat: 0,
    initialDurationBeats: 10,
    nextStartBeat: 0,
    nextDurationBeats: 4,
  });
  assert.equal(shrunk.updatedNotes.filter((n) => n.startBeat < 10).length, 2);
});

test('expandAudioClipForResize untrims first then loops audio clip and computes loop layout segments', () => {
  // Start with full 4-beat clip and expand right to 10 beats
  const res = expandAudioClipForResize({
    clip: { trimStart: 0, trimEnd: 1 },
    edge: 'right',
    initialStartBeat: 0,
    initialDurationBeats: 4,
    initialTrimStart: 0,
    initialTrimEnd: 1,
    desiredStartBeat: 0,
    desiredDurationBeats: 10,
  });
  assert.equal(res.durationBeats, 10);
  assert.equal(res.trimStart, 0);
  assert.equal(res.trimEnd, 1);
  assert.equal(res.sourceDurationBeats, 4);

  const layout = computeAudioClipLoopLayout(res.durationBeats, res.sourceDurationBeats);
  assert.equal(layout.isLooped, true);
  assert.equal(layout.cycleCount, 3);
  assert.deepEqual(layout.seamBeats, [4, 8]);
  assert.equal(layout.segments[2].durationBeats, 2);
  assert.equal(layout.segments[2].endFrac, 0.5);

  // Trimmed clip (trimEnd 0.5 covering 4 beats -> full cycle is 8 beats):
  // expanding to 6 untrims cleanly to 0.75 without looping; expanding to 12 untrims to 1 and sets sourceDurationBeats = 8
  const untrim = expandAudioClipForResize({
    clip: { trimStart: 0, trimEnd: 0.5 },
    edge: 'right',
    initialStartBeat: 0,
    initialDurationBeats: 4,
    initialTrimStart: 0,
    initialTrimEnd: 0.5,
    desiredStartBeat: 0,
    desiredDurationBeats: 6,
  });
  assert.equal(untrim.trimEnd, 0.75);
  assert.equal(untrim.sourceDurationBeats, undefined);

  const loopAfterUntrim = expandAudioClipForResize({
    clip: { trimStart: 0, trimEnd: 0.5 },
    edge: 'right',
    initialStartBeat: 0,
    initialDurationBeats: 4,
    initialTrimStart: 0,
    initialTrimEnd: 0.5,
    desiredStartBeat: 0,
    desiredDurationBeats: 12,
  });
  assert.equal(loopAfterUntrim.trimEnd, 1);
  assert.equal(loopAfterUntrim.sourceDurationBeats, 8);
});

test('moveGridSlicesByDelta moves marquee-selected partial clip slices across beats and tracks and keeps selection aligned', () => {
  const t1 = makeBaseTrack({
    id: 't1',
    type: 'midi',
    midiClips: [{ id: 'm1', name: 'Pat', startBeat: 0, durationBeats: 8 }],
    notes: [
      { id: 'n_a', pitch: 60, startBeat: 1, durationBeats: 0.5, velocity: 100 },
      { id: 'n_b', pitch: 64, startBeat: 3, durationBeats: 0.5, velocity: 100 },
      { id: 'n_c', pitch: 67, startBeat: 6, durationBeats: 0.5, velocity: 100 },
    ],
  });
  const t2 = makeBaseTrack({
    id: 't2',
    type: 'midi',
    midiClips: [],
    notes: [],
  });

  const gridSelection = {
    trackIds: ['t1'],
    primaryTrackId: 't1',
    startBeat: 2,
    endBeat: 4,
    isPointClick: false,
  };
  const slices = collectClipSlicesInGridRange([t1, t2], gridSelection);
  assert.equal(slices.length, 1);

  // Move selected [2..4) slice +6 beats right and +1 track down onto t2
  const moved = moveGridSlicesByDelta({
    tracks: [t1, t2],
    gridSelection,
    slices,
    deltaBeats: 6,
    deltaTrackIdx: 1,
    visibleTrackIds: ['t1', 't2'],
    uidPrefix: 'test',
  });

  // t1 retains [0..2) and [4..8) remainders with n_a and n_c
  const nextT1 = moved.tracks.find((t) => t.id === 't1')!;
  assert.equal(getTrackMidiClips(nextT1).length, 2);
  assert.deepEqual(
    (nextT1.notes || []).map((n) => n.startBeat),
    [1, 6]
  );

  // t2 receives moved [8..10) slice with shifted note at beat 9
  const nextT2 = moved.tracks.find((t) => t.id === 't2')!;
  assert.equal(getTrackMidiClips(nextT2).length, 1);
  assert.equal(getTrackMidiClips(nextT2)[0].startBeat, 8);
  assert.equal(getTrackMidiClips(nextT2)[0].durationBeats, 2);
  assert.deepEqual(
    (nextT2.notes || []).map((n) => n.startBeat),
    [9]
  );

  // nextGridSelection tracks the moved slice on t2 at [8..10) for consecutive arrow/drag moves
  assert.deepEqual(moved.nextGridSelection, {
    trackIds: ['t2'],
    primaryTrackId: 't2',
    startBeat: 8,
    endBeat: 10,
    isPointClick: false,
  });
});

test('slicePeaksRange preserves non-flat high-resolution contour even on very narrow cuts', () => {
  const source = [0.05, 0.25, 0.9, 0.35, 0.1, 0.8, 0.4, 0.2];
  // Very narrow cut inside [0.22..0.34] covers < 8 bins directly -> should smoothly interpolate 16 non-flat points
  const narrow = slicePeaksRange(source, 0.22, 0.34);
  assert.equal(narrow.length, 16);
  const minVal = Math.min(...narrow);
  const maxVal = Math.max(...narrow);
  assert.ok(maxVal - minVal > 0.1, `Expected contoured slice, got flat range [${minVal}, ${maxVal}]`);
});

test('expandMidiClipWithNotes preserves archived notes on shrink and restores them cleanly when re-extended', () => {
  const clip: MidiClipData = { id: 'mc_mem', name: 'Arp', startBeat: 0, durationBeats: 8 };
  const notes: MidiNote[] = [
    { id: 'n1', pitch: 60, startBeat: 0.5, durationBeats: 0.5, velocity: 100 },
    { id: 'n2', pitch: 64, startBeat: 2.5, durationBeats: 0.5, velocity: 105 },
    { id: 'n3', pitch: 67, startBeat: 4.5, durationBeats: 0.5, velocity: 110 },
    { id: 'n4', pitch: 72, startBeat: 6.5, durationBeats: 0.5, velocity: 115 },
  ];

  // Shrink clip from 8 beats down to 4 beats -> n3 & n4 are archived in clip memory
  const shrunk = expandMidiClipWithNotes({
    clip,
    allNotes: notes,
    edge: 'right',
    initialStartBeat: 0,
    initialDurationBeats: 8,
    nextStartBeat: 0,
    nextDurationBeats: 4,
  });

  assert.equal(shrunk.updatedClip.durationBeats, 4);
  assert.equal(shrunk.updatedNotes.length, 2);
  assert.equal(shrunk.updatedClip.archivedNotes?.length, 4);
  assert.equal(shrunk.updatedClip.memoryDurationBeats, 8);

  // Re-extend back to 8 beats -> exact original n3 & n4 are restored at 4.5 and 6.5
  const restored = expandMidiClipWithNotes({
    clip: shrunk.updatedClip,
    allNotes: shrunk.updatedNotes,
    edge: 'right',
    initialStartBeat: 0,
    initialDurationBeats: 4,
    nextStartBeat: 0,
    nextDurationBeats: 8,
  });

  assert.equal(restored.updatedClip.durationBeats, 8);
  assert.equal(restored.updatedNotes.length, 4);
  assert.deepEqual(
    restored.updatedNotes.map((n) => ({ pitch: n.pitch, start: n.startBeat })),
    [
      { pitch: 60, start: 0.5 },
      { pitch: 64, start: 2.5 },
      { pitch: 67, start: 4.5 },
      { pitch: 72, start: 6.5 },
    ]
  );
});test('high-zoom column snapping, resolveUnifiedDragSelection, and visible grid lines align 1:1 up to 4,194,304 px/bar', () => {
  const highZoomLevels = [4096, 16384, 65536, 262144, 1048576, 4194304];
  for (const pxPerBar of highZoomLevels) {
    const pxPerBeat = pxPerBar / 4;
    const grid = buildTimelineGridBackground({
      pixelsPerBar: pxPerBar,
      gridStepBeats: getGridStepBeats('adaptive', pxPerBar),
      majorBarColor: '#a',
      barColor: '#b',
      beatColor: '#c',
      subColor: '#d',
      phaseOffsetPx: 50_000_000, // simulates deep bar scroll past Chromium 33.5M LayoutUnit limit
    });
    const effStep = computeEffectiveGridStepBeats('adaptive', pxPerBar);
    const visSnap = getVisibleColumnSnapStep('adaptive', pxPerBar, false);
    const selSnap = getColumnSelectionSnapStep('adaptive', pxPerBar, false);
    assert.equal(grid.effectiveStepBeats, effStep);
    assert.equal(visSnap, effStep);
    assert.equal(selSnap, effStep);

    // Modular backgroundPositionX keeps all layer offsets bounded well below Chromium LayoutUnit limits
    const offsets = grid.backgroundPositionX.split(',').map((s) => parseFloat(s));
    for (const off of offsets) {
      assert.ok(Number.isFinite(off) && Math.abs(off) <= pxPerBar * 4, `Expected bounded offset at ${pxPerBar}, got ${off}`);
    }

    // Snap & visible grid lines agree to < 0.001 px
    const sampleBeat = 12 + 3 * effStep;
    const lines = getVisibleGridLines(sampleBeat - 2 * effStep, sampleBeat + 2 * effStep, effStep, pxPerBeat);
    const matched = lines.find((l) => Math.abs(l.beat - sampleBeat) * pxPerBeat < 0.001);
    assert.ok(matched, `Expected visible grid line matching column edge at beat ${sampleBeat} (${pxPerBar} px/bar)`);

    const trk = makeBaseTrack({ id: 't_hz', type: 'midi', midiClips: [] });
    const pointRes = resolveUnifiedDragSelection({
      tracks: [trk],
      startRowIdx: 0,
      currentRowIdx: 0,
      startBeat: sampleBeat + effStep * 0.25,
      currentBeat: sampleBeat + effStep * 0.25,
      snapStepBeats: selSnap,
      hasMoved: false,
    });
    assert.ok(pointRes.gridSelection);
    assert.ok(
      Math.abs((pointRes.gridSelection?.startBeat ?? 0) - sampleBeat) * pxPerBeat < 0.001,
      `Expected resolveUnifiedDragSelection to preserve sub-beat column start at ${pxPerBar} px/bar`
    );
    assert.ok(
      Math.abs((pointRes.gridSelection?.endBeat ?? 0) - (sampleBeat + selSnap)) * pxPerBeat < 0.001,
      `Expected resolveUnifiedDragSelection to preserve exact step width at ${pxPerBar} px/bar`
    );
  }
});

test('getEmptyTracksInGridRange resolves empty tracks for a 3-4 column range selection so MIDI clips can be inserted there', () => {
  const midiTrack = makeBaseTrack({
    id: 't_midi',
    type: 'midi',
    midiClips: [{ id: 'm1', name: 'Existing', startBeat: 0, durationBeats: 4 }],
  });
  const emptyTrack = makeBaseTrack({
    id: 't_empty',
    type: 'midi',
    midiClips: [],
  });
  const groupTrack = makeBaseTrack({
    id: 't_grp',
    type: 'group',
    isGroup: true,
  });
  const returnTrack = makeBaseTrack({
    id: 't_ret',
    type: 'return',
  });

  // Select 4 empty columns (beats 4..8) on midiTrack -> empty
  const singleEmpty = getEmptyTracksInGridRange(
    [midiTrack, emptyTrack, groupTrack, returnTrack],
    { trackIds: ['t_midi'], primaryTrackId: 't_midi', startBeat: 4, endBeat: 8, isPointClick: false },
    't_midi'
  );
  assert.equal(singleEmpty.startBeat, 4);
  assert.equal(singleEmpty.endBeat, 8);
  assert.equal(singleEmpty.durationBeats, 4);
  assert.deepEqual(
    singleEmpty.emptyTracks.map((t) => t.id),
    ['t_midi']
  );

  // Create the MIDI clip exactly at the selected range
  const created = createEmptyMidiClipOnTrack(
    singleEmpty.emptyTracks[0],
    singleEmpty.startBeat,
    singleEmpty.durationBeats,
    'm_inserted_sel'
  );
  assert.equal(created.clip.startBeat, 4);
  assert.equal(created.clip.durationBeats, 4);
  assert.ok(
    getTrackMidiClips(created.track).some((c) => c.id === 'm_inserted_sel' && c.startBeat === 4 && c.durationBeats === 4)
  );

  // Selection spanning occupied track + empty track + group/return tracks at beats 1..3.5 -> only emptyTrack qualifies
  const mixed = getEmptyTracksInGridRange(
    [midiTrack, emptyTrack, groupTrack, returnTrack],
    {
      trackIds: ['t_midi', 't_empty', 't_grp', 't_ret'],
      primaryTrackId: 't_midi',
      startBeat: 1,
      endBeat: 3.5,
      isPointClick: false,
    },
    't_empty'
  );
  assert.equal(mixed.durationBeats, 2.5);
  assert.deepEqual(
    mixed.emptyTracks.map((t) => t.id),
    ['t_empty']
  );
});
