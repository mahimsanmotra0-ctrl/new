import test from 'node:test';
import assert from 'node:assert/strict';
import {
  alignBlobsToReferenceBlobs,
  applyFreehandPitchCurveToBlobs,
  applyScaleBrushToBlobs,
  createDefaultPitchScaleConfig,
  DEFAULT_PITCH_MACROS,
  evaluateBlobEffectiveTrace,
  extractBlobsToMidiNotes,
  generateHarmonyVoiceBlobs,
  getJustIntonationCentsOffset,
  getVisibleNoteBlobs,
  glueAdjacentBlobs,
  hzToMidiWithRef,
  isMidiNoteInPitchScale,
  midiToHzWithRef,
  moveBlobsPitch,
  parseChordSymbol,
  removeTimeAnchorPin,
  resetBlobsToNeutral,
  shouldClipAutoOpenPitchEditor,
  snapMidiToPitchScale,
  splitBlobAtTime,
  stretchBlobTimingWithElasticity,
  toggleBlobSibilanceClassification,
  upsertTimeAnchorPin,
} from './pitchEditorMath';
import { NoteBlob } from '../types/pitchEditor';

function makeSampleBlob(id: string, startTime: number, duration: number, midi: number, cents = 25): NoteBlob {
  return {
    id,
    startTime,
    duration,
    detectedPitchHz: 440 * Math.pow(2, (midi + cents / 100 - 69) / 12),
    targetMidiNote: midi,
    centsOffset: cents,
    formantShiftSt: 0,
    vibratoScale: 1,
    driftScale: 0,
    transitionInMs: 25,
    transitionOutMs: 25,
    gainDb: 0,
    isSibilant: false,
    volumeEnvelope: [0.4, 0.85, 0.9, 0.6],
    pitchTracePoints: Array.from({ length: 12 }, (_, idx) => {
      const u = idx / 11;
      return {
        tRelSec: u * duration,
        midiPitch: midi + cents / 100 + u * 0.18 + Math.sin(u * Math.PI * 6) * 0.25,
        amplitude: 0.8,
      };
    }),
    timeAnchors: [],
  };
}

test('reference tuning A4=432Hz and Just Intonation cents offset compute accurately', () => {
  const hz440 = midiToHzWithRef(69, 440);
  const hz432 = midiToHzWithRef(69, 432);
  assert.equal(Math.round(hz440), 440);
  assert.equal(Math.round(hz432), 432);
  assert.ok(Math.abs(hzToMidiWithRef(432, 432) - 69) < 0.001);

  const ji = createDefaultPitchScaleConfig(0, 'justIntonation');
  // Major 3rd (E4 = 64, rel 4) is ~ -13.69 cents from 12-TET
  assert.ok(Math.abs(getJustIntonationCentsOffset(64, ji) + 13.69) < 0.05);
});

test('Indian Raga Bhairav & Yaman scale checks and scale snap work accurately', () => {
  const bhairav = createDefaultPitchScaleConfig(0, 'ragaBhairav');
  assert.equal(isMidiNoteInPitchScale(61, bhairav), true); // Komal Rishabh (C#)
  assert.equal(isMidiNoteInPitchScale(62, bhairav), false); // Shuddha D not in Bhairav
  assert.equal(snapMidiToPitchScale(62.1, bhairav), 61);

  const yaman = createDefaultPitchScaleConfig(0, 'ragaYaman');
  assert.equal(isMidiNoteInPitchScale(66, yaman), true); // Tivra Madhyam (F#)
  assert.equal(isMidiNoteInPitchScale(65, yaman), false);
});

test('evaluateBlobEffectiveTrace applies Pitch Center, Drift, and Vibrato flattening/inversion', () => {
  const blob = makeSampleBlob('b1', 0, 1.0, 60, 0);
  const scaleCfg = createDefaultPitchScaleConfig(0, 'major');

  const flattened = evaluateBlobEffectiveTrace(
    blob,
    null,
    null,
    { pitchCenter: 100, pitchDrift: 100, vibratoScale: 0, transitionSpeed: 80 },
    scaleCfg
  );
  const maxDevFlat = Math.max(...flattened.map((p) => Math.abs(p.midiPitch - 60)));
  assert.ok(maxDevFlat < 0.01, `expected flat curve near 60, got max deviation ${maxDevFlat}`);

  const boosted = evaluateBlobEffectiveTrace(
    blob,
    null,
    null,
    { pitchCenter: 100, pitchDrift: 100, vibratoScale: 180, transitionSpeed: 50 },
    scaleCfg
  );
  const maxDevBoost = Math.max(...boosted.map((p) => Math.abs(p.midiPitch - 60)));
  assert.ok(maxDevBoost > 0.2, 'expected boosted vibrato excursions');
});

test('moveBlobsPitch supports Scale Snap, Alt fine-cent drag, and Note Assignment Mode', () => {
  const blobs = [makeSampleBlob('b1', 0, 0.5, 60, 0)];
  const major = createDefaultPitchScaleConfig(0, 'major');

  // Alt fine cents shift (+18 cents)
  const fineMoved = moveBlobsPitch(blobs, new Set(['b1']), 0.18, major, true, false);
  assert.equal(fineMoved[0].targetMidiNote, 60);
  assert.equal(fineMoved[0].centsOffset, 18);

  // Regular scale-snapped drag up 1.1 semitones (61 is C#, snaps to D = 62 in C major)
  const snapped = moveBlobsPitch(blobs, new Set(['b1']), 1.1, major, false, false);
  assert.equal(snapped[0].targetMidiNote, 62);
  assert.equal(snapped[0].centsOffset, 0);

  // Note Assignment Mode updates detectedPitchHz along with targetMidiNote
  const reassigned = moveBlobsPitch(blobs, new Set(['b1']), 12, major, false, true);
  assert.equal(reassigned[0].targetMidiNote, 72);
  assert.ok(Math.abs(reassigned[0].detectedPitchHz - 523.25) < 1.5);
});

test('stretchBlobTimingWithElasticity stretches adjacent connected blobs elastically', () => {
  const b1 = makeSampleBlob('b1', 0, 1.0, 60, 0);
  const b2 = makeSampleBlob('b2', 1.0, 1.0, 62, 0);
  const next = stretchBlobTimingWithElasticity([b1, b2], 'b1', 'right', 1.35, 4.0);
  assert.equal(next[0].duration, 1.35);
  assert.equal(next[1].startTime, 1.35);
  assert.equal(next[1].duration, 0.65);
});

test('Blade splitBlobAtTime and glueAdjacentBlobs split and re-merge cleanly', () => {
  const b1 = makeSampleBlob('b1', 0, 1.2, 60, 10);
  const split = splitBlobAtTime([b1], 'b1', 0.6);
  assert.equal(split.blobs.length, 2);
  assert.ok(split.rightBlobId !== null);
  assert.equal(split.blobs[0].duration, 0.6);
  assert.equal(split.blobs[1].startTime, 0.6);
  assert.equal(split.blobs[1].duration, 0.6);

  const glued = glueAdjacentBlobs(split.blobs, split.blobs[0].id, split.blobs[1].id);
  assert.equal(glued.length, 1);
  assert.equal(glued[0].duration, 1.2);
});

test('Time-Warp anchor pins, Freehand Pitch Pencil, and Scale Brush edit traces accurately', () => {
  const b1 = makeSampleBlob('b1', 0, 1.0, 61, 35); // C#4 + 35c
  const anchored = upsertTimeAnchorPin([b1], 'b1', 0.5, 0.65);
  assert.equal(anchored.blobs[0].timeAnchors.length, 1);
  assert.equal(anchored.blobs[0].timeAnchors[0].targetTimeSec, 0.65);

  const major = createDefaultPitchScaleConfig(0, 'major');
  const penciled = applyFreehandPitchCurveToBlobs(
    [b1],
    [
      { timeSec: 0, midiPitch: 64 },
      { timeSec: 1.0, midiPitch: 64 },
    ],
    0,
    major
  );
  assert.equal(penciled[0].targetMidiNote, 64);

  const brushed = applyScaleBrushToBlobs([b1], 0.5, 61.3, 0.4, 1.0, major);
  assert.equal(brushed[0].targetMidiNote, 62); // Snapped to D4 in C major
  assert.equal(brushed[0].centsOffset, 0);
});

test('getVisibleNoteBlobs performs fast viewport culling & parseChordSymbol parses chord tones', () => {
  const many = Array.from({ length: 500 }, (_, i) => makeSampleBlob(`v_${i}`, i * 0.5, 0.45, 55 + (i % 12), 0));
  const vis = getVisibleNoteBlobs(many, 20, 25, 58, 66);
  assert.ok(vis.length > 0 && vis.length < 15);
  for (const b of vis) {
    assert.ok(b.startTime + b.duration >= 20 && b.startTime <= 25);
  }
  const chord = parseChordSymbol('Cmaj7');
  assert.equal(chord.root, 0);
  assert.deepEqual(chord.chordToneSemitones.sort((a, b) => a - b), [0, 4, 7, 11]);
});

test('generateHarmonyVoiceBlobs, alignBlobsToReferenceBlobs, and extractBlobsToMidiNotes produce valid studio outputs', () => {
  const lead = [
    makeSampleBlob('v1', 0.1, 0.45, 60, 0),
    makeSampleBlob('v2', 0.6, 0.45, 64, 0),
  ];
  const major = createDefaultPitchScaleConfig(0, 'major');

  const doubleSpecs = generateHarmonyVoiceBlobs(lead, 'double_lr', major);
  assert.equal(doubleSpecs.length, 2);
  assert.ok(doubleSpecs[0].pan < -0.5 && doubleSpecs[1].pan > 0.5);

  const thirdSpecs = generateHarmonyVoiceBlobs(lead, 'third_up', major);
  assert.equal(thirdSpecs[0].blobs[0].targetMidiNote, 64); // C4 -> E4 in C major
  assert.equal(thirdSpecs[0].blobs[1].targetMidiNote, 67); // E4 -> G4 in C major

  const target = [makeSampleBlob('t1', 0.25, 0.6, 60, 0)];
  const aligned = alignBlobsToReferenceBlobs(target, lead, false);
  assert.ok(Math.abs(aligned[0].startTime - 0.1) < 0.05);

  const midiNotes = extractBlobsToMidiNotes(lead, 120, 0, DEFAULT_PITCH_MACROS, major);
  assert.equal(midiNotes.length, 2);
  assert.equal(midiNotes[0].pitch, 60);
  assert.ok((midiNotes[0].mpe?.pitchGlidePoints?.length || 0) > 0);
});

test('shouldClipAutoOpenPitchEditor routes audio/vocal/bass/guitar/piano/committed clips to Pitch Editor', () => {
  assert.equal(
    shouldClipAutoOpenPitchEditor({ type: 'audio', name: 'Audio 1', instrumentType: 'sampler' }, 'audio'),
    true
  );
  assert.equal(
    shouldClipAutoOpenPitchEditor({ type: 'midi', name: 'Lead Vocal', instrumentType: 'vocal' }, 'midi'),
    true
  );
  assert.equal(
    shouldClipAutoOpenPitchEditor({ type: 'midi', name: '808 Sub', instrumentType: 'bass' }, 'midi'),
    true
  );
  assert.equal(
    shouldClipAutoOpenPitchEditor({ type: 'midi', name: 'Synth Arp', instrumentType: 'synth' }, 'midi'),
    false
  );
  assert.equal(
    shouldClipAutoOpenPitchEditor(
      { type: 'midi', name: 'Synth Arp', instrumentType: 'synth' },
      'midi',
      { pitchEditorCommitted: true }
    ),
    true
  );
});

test('removeTimeAnchorPin, toggleBlobSibilanceClassification, resetBlobsToNeutral, and Gaussian pencil smoothing work cleanly', () => {
  const b1 = makeSampleBlob('b1', 0, 1.0, 62, 15);
  const anchored = upsertTimeAnchorPin([b1], 'b1', 0.5, 0.72);
  assert.equal(anchored.blobs[0].timeAnchors.length, 1);

  const removed = removeTimeAnchorPin(anchored.blobs, 'b1', anchored.anchorId);
  assert.equal(removed[0].timeAnchors.length, 0);

  const toggled = toggleBlobSibilanceClassification(removed, new Set(['b1']));
  assert.equal(toggled[0].isSibilant, true);
  const toggledBack = toggleBlobSibilanceClassification(toggled, new Set(['b1']));
  assert.equal(toggledBack[0].isSibilant, false);

  const edited = [
    {
      ...anchored.blobs[0],
      targetMidiNote: 67,
      centsOffset: -30,
      formantShiftSt: 4,
      gainDb: -6,
      driftScale: 0.9,
      vibratoScale: 0.2,
    },
  ];
  const major = createDefaultPitchScaleConfig(0, 'major');
  const reset = resetBlobsToNeutral(edited, new Set(['b1']), major);
  assert.equal(reset[0].targetMidiNote, 62);
  assert.equal(reset[0].centsOffset, 15);
  assert.equal(reset[0].formantShiftSt, 0);
  assert.equal(reset[0].gainDb, 0);
  assert.equal(reset[0].driftScale, 0);
  assert.equal(reset[0].vibratoScale, 1);
  assert.equal(reset[0].timeAnchors.length, 0);

  // Gaussian smooth curve reduces jaggedness vs raw noisy stroke
  const noisyStroke = Array.from({ length: 12 }, (_, i) => ({
    timeSec: i / 11,
    midiPitch: 64 + (i % 2 === 0 ? 1.5 : -1.5),
  }));
  const smoothed = applyFreehandPitchCurveToBlobs([b1], noisyStroke, 100, major);
  const maxSwing = Math.max(...smoothed[0].pitchTracePoints.map((p) => Math.abs(p.midiPitch - 64)));
  assert.ok(maxSwing < 1.1, `expected Gaussian smoothing to damp alternating spikes, got maxSwing=${maxSwing}`);
});

