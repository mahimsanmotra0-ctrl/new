import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GROUP_E_DRUM_VOCAL_INSTRUMENTS,
  buildVocalSlicesFromMarkers,
  clampSliceMarkers,
  computeSliceDisplayPeaks,
  createDefaultDrumVocalInstrumentSettings,
  snapSliceMarkerNormalized,
} from './drumVocalInstruments';

test('GROUP_E_DRUM_VOCAL_INSTRUMENTS exposes Vocal Chop & Loop Slicer cleanly', () => {
  assert.deepEqual(
    GROUP_E_DRUM_VOCAL_INSTRUMENTS.map((i) => i.id),
    ['vocal_chop_slicer']
  );
});

test('snapSliceMarkerNormalized aligns markers to 1/8 and 1/16 beat grid divisions', () => {
  assert.equal(snapSliceMarkerNormalized(0.24, '1/8', 4), 0.25);
  assert.equal(snapSliceMarkerNormalized(0.19, '1/16', 4), 0.1875);
  assert.equal(snapSliceMarkerNormalized(0.999, '1/8', 4), 0.875);
});

test('clampSliceMarkers enforces sorted ordering and minimum separation gap', () => {
  const clamped = clampSliceMarkers([0.5, 0.51, 0.1, 0.99], 0.05);
  assert.equal(clamped[0], 0.1);
  assert.ok(clamped[2] - clamped[1] >= 0.049);
  assert.ok(clamped.every((m, idx) => idx === 0 || m > clamped[idx - 1]));
});

test('computeSliceDisplayPeaks reverses slice peaks and applies edge crossfade taper', () => {
  const settings = createDefaultDrumVocalInstrumentSettings('vocal_chop_slicer');
  const peaks = [0.2, 0.9, 0.8, 0.3, 0.6, 0.7, 0.5, 0.4];
  const markers = [0.5];
  const slices = buildVocalSlicesFromMarkers(markers).map((s, idx) =>
    idx === 1 ? { ...s, reverse: true } : s
  );

  const outNoFade = computeSliceDisplayPeaks(peaks, markers, slices, 0);
  assert.deepEqual(outNoFade.slice(4), [0.4, 0.5, 0.7, 0.6]);

  const outFade = computeSliceDisplayPeaks(peaks, markers, slices, 40);
  assert.ok(outFade[4] < outNoFade[4]);
  assert.equal(settings.vocalGridSnap, '1/16');
});
