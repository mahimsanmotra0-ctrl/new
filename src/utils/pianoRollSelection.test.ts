import test from 'node:test';
import assert from 'node:assert/strict';
import { MidiNote } from '../types/daw';
import {
  computeMarqueeSelectedNoteIds,
  filterOutNoteIds,
  mergeOverlappingSamePitchNotes,
  moveSelectedNotesBatch,
  resolveNotesToDeleteOnRightClick,
} from './pianoRollSelection';

const SAMPLE_PITCHES = Array.from({ length: 73 }, (_, i) => 96 - i); // 96 down to 24

function makeNote(id: string, pitch: number, startBeat: number, durationBeats = 0.5): MidiNote {
  return { id, pitch, startBeat, durationBeats, velocity: 100 };
}

test('computeMarqueeSelectedNoteIds selects intersecting notes in chromatic rows', () => {
  const notes = [
    makeNote('n1', 60, 0, 1),   // C4 -> rowIdx 36
    makeNote('n2', 64, 1, 1),   // E4 -> rowIdx 32
    makeNote('n3', 72, 2, 1),   // C5 -> rowIdx 24 (outside Y bounds)
    makeNote('n4', 62, 5, 0.5), // D4 -> rowIdx 34 (outside X bounds)
  ];

  // stepPixelWidth = 24 -> 1 beat = 96px; rowHeight = 20
  // Row 32..36 spans y = 640..740; Beat 0.25..2.5 spans x = 24..240
  const selected = computeMarqueeSelectedNoteIds({
    notes,
    bounds: { x1: 24, y1: 645, x2: 240, y2: 735 },
    stepPixelWidth: 24,
    rowHeight: 20,
    rowPitches: SAMPLE_PITCHES,
  });

  assert.deepEqual(Array.from(selected).sort(), ['n1', 'n2']);
});

test('computeMarqueeSelectedNoteIds supports reverse drag direction and Shift additive union', () => {
  const notes = [
    makeNote('n1', 60, 0, 1), // rowIdx 36
    makeNote('n2', 64, 1, 1), // rowIdx 32
  ];

  const selected = computeMarqueeSelectedNoteIds({
    notes,
    bounds: { x1: 180, y1: 660, x2: 100, y2: 640 },
    stepPixelWidth: 24,
    rowHeight: 20,
    rowPitches: SAMPLE_PITCHES,
    shiftKey: true,
    initialSelectedIds: ['n1'],
  });

  assert.deepEqual(Array.from(selected).sort(), ['n1', 'n2']);
});

test('computeMarqueeSelectedNoteIds works on drum lanes order', () => {
  const drumLanePitches = [51, 49, 42, 38, 36]; // top to bottom
  const notes = [
    makeNote('kick', 36, 0, 0.25),  // row 4
    makeNote('snare', 38, 1, 0.25), // row 3
    makeNote('ride', 51, 0.5, 0.25), // row 0
  ];

  const selected = computeMarqueeSelectedNoteIds({
    notes,
    bounds: { x1: 0, y1: 72, x2: 140, y2: 118 }, // rowHeight 24 -> rows 3 & 4 (72..120)
    stepPixelWidth: 24,
    rowHeight: 24,
    rowPitches: drumLanePitches,
  });

  assert.deepEqual(Array.from(selected).sort(), ['kick', 'snare']);
});

test('resolveNotesToDeleteOnRightClick deletes full highlight group or single unhighlighted note', () => {
  const highlighted = new Set(['n1', 'n2', 'n3']);
  assert.deepEqual(resolveNotesToDeleteOnRightClick('n2', highlighted).sort(), ['n1', 'n2', 'n3']);
  assert.deepEqual(resolveNotesToDeleteOnRightClick('other', highlighted), ['other']);

  const notes = [makeNote('n1', 60, 0), makeNote('n2', 62, 1), makeNote('n3', 64, 2), makeNote('keep', 67, 3)];
  const afterDelete = filterOutNoteIds(notes, resolveNotesToDeleteOnRightClick('n2', highlighted));
  assert.deepEqual(afterDelete.map((n) => n.id), ['keep']);
});

test('moveSelectedNotesBatch shifts multiple notes cleanly without negative beats', () => {
  const notes = [makeNote('n1', 60, 0.5), makeNote('n2', 64, 1.5), makeNote('n3', 67, 2.0)];
  const moved = moveSelectedNotesBatch({
    notes,
    initialNotes: [
      { id: 'n1', startBeat: 0.5, pitch: 60 },
      { id: 'n2', startBeat: 1.5, pitch: 64 },
    ],
    deltaBeats: -1.0, // clamped to -0.5 because min initial beat is 0.5
    pitchDeltaRows: 2,
    isDrumLanes: false,
    drumLanePitches: [],
    isFoldEnabled: false,
    displayedPitches: SAMPLE_PITCHES,
    isScaleLockEnabled: false,
    rootSemitone: 0,
    scaleId: 'minor',
  });

  assert.equal(moved[0].startBeat, 0);
  assert.equal(moved[0].pitch, 62);
  assert.equal(moved[1].startBeat, 1);
  assert.equal(moved[1].pitch, 66);
  assert.equal(moved[2].startBeat, 2.0);
  assert.equal(moved[2].pitch, 67);
});

test('mergeOverlappingSamePitchNotes merges overlaps on same pitch while keeping touching consecutive and slide notes separate', () => {
  const notes: MidiNote[] = [
    { id: 'a', pitch: 60, startBeat: 0, durationBeats: 1, velocity: 90 },
    { id: 'b', pitch: 60, startBeat: 0.5, durationBeats: 1.5, velocity: 115 },
    { id: 'touch', pitch: 60, startBeat: 2, durationBeats: 0.5, velocity: 100 },
    { id: 'slide', pitch: 60, startBeat: 0.5, durationBeats: 0.5, velocity: 80, isSlide: true },
    { id: 'other', pitch: 64, startBeat: 0.5, durationBeats: 1, velocity: 100 },
  ];

  const merged = mergeOverlappingSamePitchNotes(notes, 'b');
  const nonSlideC4 = merged.filter((n) => n.pitch === 60 && !n.isSlide);
  assert.equal(nonSlideC4.length, 2);
  assert.equal(nonSlideC4[0].id, 'b');
  assert.equal(nonSlideC4[0].startBeat, 0);
  assert.equal(nonSlideC4[0].durationBeats, 2);
  assert.equal(nonSlideC4[0].velocity, 115);
  assert.equal(nonSlideC4[1].id, 'touch');
  assert.equal(merged.filter((n) => n.isSlide).length, 1);
  assert.equal(merged.filter((n) => n.pitch === 64).length, 1);
});

test('duplicateSelectedNotes duplicates selected chord immediately after its bounding span', async () => {
  const { duplicateSelectedNotes } = await import('./pianoRollSelection');
  const notes: MidiNote[] = [
    makeNote('c1', 60, 0, 1),
    makeNote('e1', 64, 0, 1),
    makeNote('g1', 67, 0.5, 1), // ends at 1.5 -> total span = 1.5
    makeNote('keep', 72, 4, 0.5),
  ];

  const res = duplicateSelectedNotes(notes, new Set(['c1', 'e1', 'g1']));
  assert.equal(res.duplicatedIds.length, 3);
  assert.equal(res.nextNotes.length, 7);

  const clones = res.nextNotes.filter((n) => res.duplicatedIds.includes(n.id));
  assert.deepEqual(
    clones.map((c) => ({ pitch: c.pitch, startBeat: c.startBeat })),
    [
      { pitch: 60, startBeat: 1.5 },
      { pitch: 64, startBeat: 1.5 },
      { pitch: 67, startBeat: 2 },
    ]
  );
});

test('copyNotesToPianoRollClipboard and pastePianoRollClipboard paste cleanly across tracks and step forward on same track', async () => {
  const { copyNotesToPianoRollClipboard, pastePianoRollClipboard } = await import('./pianoRollSelection');
  const notes: MidiNote[] = [
    makeNote('n1', 60, 1, 0.5),
    makeNote('n2', 64, 1.5, 0.5),
  ];

  const clip = copyNotesToPianoRollClipboard(notes, new Set(['n1', 'n2']), 'trk_1');
  assert.ok(clip);
  assert.equal(clip!.minStartBeat, 1);
  assert.equal(clip!.maxEndBeat, 2);

  // Paste onto same track at beat 1 (where originals live) -> auto-advances to beat 2
  const sameTrackPaste = pastePianoRollClipboard({
    existingNotes: notes,
    clipboard: clip!,
    targetTrackId: 'trk_1',
    playheadBeat: 1,
  });
  assert.equal(sameTrackPaste.pastedStartBeat, 2);
  const pastedSame = sameTrackPaste.nextNotes.filter((n) => sameTrackPaste.pastedIds.includes(n.id));
  assert.deepEqual(
    pastedSame.map((n) => ({ pitch: n.pitch, startBeat: n.startBeat })),
    [
      { pitch: 60, startBeat: 2 },
      { pitch: 64, startBeat: 2.5 },
    ]
  );

  // Paste onto a different track at playhead beat 4 -> pastes starting at beat 4
  const otherTrackPaste = pastePianoRollClipboard({
    existingNotes: [],
    clipboard: clip!,
    targetTrackId: 'trk_2',
    playheadBeat: 4,
  });
  assert.equal(otherTrackPaste.pastedStartBeat, 4);
  assert.deepEqual(
    otherTrackPaste.nextNotes.map((n) => ({ pitch: n.pitch, startBeat: n.startBeat })),
    [
      { pitch: 60, startBeat: 4 },
      { pitch: 64, startBeat: 4.5 },
    ]
  );
});

test('computePianoRollSelectionPillPosition anchors pill directly near selected notes and clamps safely', async () => {
  const { computePianoRollSelectionPillPosition } = await import('./pianoRollSelection');

  // Note at beat 2, C4 (rowIdx 36) with scrollTop = 600 -> row y inside viewport = 20 + 720 - 600 = 140px
  const posAbove = computePianoRollSelectionPillPosition({
    selectedNotes: [makeNote('n1', 60, 2, 1)],
    rowPitches: SAMPLE_PITCHES,
    stepPixelWidth: 24, // pxPerBeat = 96 -> beat 2..3 is x = 256..352
    rowHeight: 20,
    scrollLeftPx: 0,
    scrollTopPx: 600,
    viewportWidthPx: 1000,
    viewportHeightPx: 300,
  });
  assert.ok(posAbove);
  assert.equal(posAbove!.placement, 'above');
  assert.ok(posAbove!.topPx < 140 && posAbove!.topPx >= 24);
  assert.ok(posAbove!.leftPx > 64 && posAbove!.leftPx < 500);

  // Note near very top of viewport (rowIdx 0, scrollTop = 0 -> topView = 20px) -> flips below note
  const posBelow = computePianoRollSelectionPillPosition({
    selectedNotes: [makeNote('n2', 96, 1, 1)],
    rowPitches: SAMPLE_PITCHES,
    stepPixelWidth: 24,
    rowHeight: 20,
    scrollLeftPx: 0,
    scrollTopPx: 0,
    viewportWidthPx: 1000,
    viewportHeightPx: 300,
  });
  assert.ok(posBelow);
  assert.equal(posBelow!.placement, 'below');
  assert.ok(posBelow!.topPx >= 40);
});


