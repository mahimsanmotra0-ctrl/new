import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addSliceMarker,
  applySlicesToDrumPads,
  buildSlicesFromMarkers,
  computeSemitonesToProjectKey,
  createDefaultSlicerConfig,
  createMidiPatternFromSlices,
  detectTransientMarkers,
  duplicateSliceToNextPad,
  filterSlicerBrowserEntries,
  findSliceIndexAtNorm,
  generateBeatDivisionMarkers,
  generateEqualRegionMarkers,
  removeSliceMarkerAtIndex,
  sliceNormToViewPct,
  snapSampleIndexToZeroCrossing,
  subdivideSliceAtIndex,
  updateSliceParameters,
  viewFractionToSliceNorm,
} from './drumSlicer';
import { createDefaultDrumPads } from './defaults';

test('detectTransientMarkers detects drum spikes and respects pre-attack & minSliceMs', () => {
  const sampleRate = 1000; // 1ms per sample for crisp test
  const pcm = new Float32Array(2000); // 2 seconds
  // Place 4 transients at 100ms, 500ms, 950ms, 1500ms
  for (const pos of [100, 500, 950, 1500]) {
    for (let i = 0; i < 40; i++) {
      pcm[pos + i] = Math.sin(i * 0.4) * Math.exp(-i / 15);
    }
  }
  const markers = detectTransientMarkers({
    peaks: [],
    pcm,
    sampleRate,
    durationSec: 2.0,
    sensitivity: 70,
    minSliceMs: 120,
    preAttackMs: 5,
    zeroCrossingSnap: true,
  });

  assert.ok(markers.length >= 3, `Expected >=3 markers, got ${markers.length}`);
  assert.equal(markers[0], 0);
  // Check spacing strictly honors minSliceMs (0.12s / 2s = 0.06 normalized)
  for (let i = 1; i < markers.length; i++) {
    assert.ok(markers[i] - markers[i - 1] >= 0.055);
  }
});

test('snapSampleIndexToZeroCrossing lands near sign flip', () => {
  const samples = new Float32Array([-0.8, -0.4, -0.05, 0.02, 0.5, 0.9]);
  const snapped = snapSampleIndexToZeroCrossing(samples, 1, 4);
  assert.ok(snapped === 2 || snapped === 3);
});

test('generateBeatDivisionMarkers aligns with 120 BPM 1/8 notes over 4 seconds', () => {
  // At 120 BPM, 1 beat = 0.5s, 1/8 note = 0.25s => 16 slices in 4s
  const markers = generateBeatDivisionMarkers({
    durationSec: 4,
    bpm: 120,
    division: '1/8',
  });
  assert.equal(markers.length, 16);
  assert.equal(markers[0], 0);
  assert.ok(Math.abs(markers[4] - 0.25) < 0.001);
});

test('generateEqualRegionMarkers divides into exact equal regions and builds slices', () => {
  const markers = generateEqualRegionMarkers(8);
  assert.equal(markers.length, 8);
  const slices = buildSlicesFromMarkers(markers);
  assert.equal(slices.length, 8);
  assert.equal(slices[0].startNorm, 0);
  assert.equal(slices[7].endNorm, 1);
});

test('addSliceMarker, removeSliceMarkerAtIndex, and duplicateSliceToNextPad mutate safely', () => {
  let slices = buildSlicesFromMarkers(generateEqualRegionMarkers(4));
  slices = addSliceMarker(slices, 0.375);
  assert.equal(slices.length, 5);
  slices = removeSliceMarkerAtIndex(slices, 2);
  assert.equal(slices.length, 4);
  slices = duplicateSliceToNextPad(slices, 1);
  assert.equal(slices.length, 5);
});

test('updateSliceParameters honors Edit All Slices sibling sync vs Single Slice', () => {
  const slices = buildSlicesFromMarkers(generateEqualRegionMarkers(4));
  const singleUpdated = updateSliceParameters(slices, 1, { pitchSemitones: 5, filterCutoff: 2400 }, false);
  assert.equal(singleUpdated[1].pitchSemitones, 5);
  assert.equal(singleUpdated[0].pitchSemitones, 0);

  const allUpdated = updateSliceParameters(slices, 1, { pitchSemitones: -3, reverse: true }, true);
  assert.ok(allUpdated.every((s) => s.pitchSemitones === -3 && s.reverse === true));
});

test('applySlicesToDrumPads and createMidiPatternFromSlices map slices to pads and chromatic notes', () => {
  const basePads = createDefaultDrumPads('808');
  const slices = buildSlicesFromMarkers(generateEqualRegionMarkers(8));
  const pads = applySlicesToDrumPads(basePads, slices, {
    active: true,
    sourceBufferId: 'buf_loop',
    sourceName: 'Soul_Break_120.wav',
    sourcePeaks: new Array(100).fill(0.5),
    sourceDurationSec: 4,
    engineMode: 'equal',
    sensitivity: 60,
    minSliceMs: 60,
    preAttackMs: 4,
    beatDivision: '1/8',
    equalCount: 8,
    editAllSlices: false,
    zeroCrossingSnap: true,
    microFadeMs: 3,
    liveTapNextPad: 0,
    slices,
  });

  assert.equal(pads[0].name, 'Slice 1');
  assert.equal(pads[7].trimEnd, 1);

  const midiNotes = createMidiPatternFromSlices({ slices, startBeat: 4, stepBeats: 0.5, patternStyle: 'stair' });
  assert.equal(midiNotes.length, 8);
  assert.equal(midiNotes[0].pitch, 36);
  assert.equal(midiNotes[0].startBeat, 4);
  assert.equal(midiNotes[7].pitch, 43);
});

test('computeSemitonesToProjectKey shifts detected key shortest distance to project root', () => {
  assert.equal(computeSemitonesToProjectKey('A Minor', 0), 3); // A -> C = +3 st
  assert.equal(computeSemitonesToProjectKey('D Major', 0), -2); // D -> C = -2 st
});

test('slicer zoom projection, subdivideSliceAtIndex, findSliceIndexAtNorm, and search filter work cleanly', () => {
  // Zoomed viewport [0.25 .. 0.75]
  assert.equal(sliceNormToViewPct(0.5, 0.25, 0.75), 50);
  assert.equal(viewFractionToSliceNorm(0.5, 0.25, 0.75), 0.5);
  assert.equal(sliceNormToViewPct(0.25, 0.25, 0.75), 0);

  const eq4 = buildSlicesFromMarkers(generateEqualRegionMarkers(4));
  const sub = subdivideSliceAtIndex(eq4, 1); // Splits [0.25..0.5] at 0.375
  assert.equal(sub.length, 5);
  assert.ok(Math.abs(sub[1].endNorm - 0.375) < 0.001);
  assert.equal(findSliceIndexAtNorm(sub, 0.4), 2);

  const entries = [
    { id: '1', name: '128 BPM Club House Beat.wav', categoryLabel: 'Loops', group: 'loops' as const, durationSeconds: 7.5, bpm: 128, color: '#57d99f' },
    { id: '2', name: '808 Sub Heavy Kick', categoryLabel: 'Kicks', group: 'drums' as const, durationSeconds: 0.85, color: '#57d99f' },
    { id: '3', name: 'My Custom Rhodes Chop', categoryLabel: 'My Samples', group: 'custom' as const, durationSeconds: 4.2, color: '#38bdf8' },
  ];

  assert.equal(filterSlicerBrowserEntries(entries, '128 club', 'all').length, 1);
  assert.equal(filterSlicerBrowserEntries(entries, '', 'drums').length, 1);
  assert.equal(filterSlicerBrowserEntries(entries, 'rhodes', 'custom').length, 1);
  assert.equal(filterSlicerBrowserEntries(entries, 'rhodes', 'loops').length, 0);

  assert.equal(createDefaultSlicerConfig().active, false);
  assert.equal(createDefaultSlicerConfig({ active: true }).active, true);
});
