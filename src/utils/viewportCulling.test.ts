import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeVisibleTrackRange,
  resolveTrackIndexAtOffsetY,
  computeVisibleBeatRange,
  isBeatSpanVisible,
  computeVisibleRowRange,
} from './viewportCulling';
import { computeAnchoredAxisZoom, computeAnchoredTimelineWindow } from './waveformGeometry';

test('computeVisibleTrackRange culls offscreen tracks with accurate spacers on 50 tracks', () => {
  const heights = Array.from({ length: 50 }, (_, i) => (i % 3 === 0 ? 120 : 96));
  const res = computeVisibleTrackRange({
    trackHeights: heights,
    defaultTrackHeight: 96,
    scrollTopPx: 1400,
    viewportHeightPx: 500,
    overscanPx: 150,
  });

  assert.ok(res.startIndex > 5, 'Should skip top offscreen tracks');
  assert.ok(res.endIndex < 45, 'Should skip bottom offscreen tracks');
  const visibleSliceHeight = heights
    .slice(res.startIndex, res.endIndex + 1)
    .reduce((a, b) => a + b, 0);
  assert.equal(res.topSpacerPx + visibleSliceHeight + res.bottomSpacerPx, res.totalHeightPx);
});

test('resolveTrackIndexAtOffsetY maps Y coordinates accurately even for virtualized offscreen tracks', () => {
  const heights = [96, 60, 140, 96, 96];
  const { offsets } = computeVisibleTrackRange({
    trackHeights: heights,
    defaultTrackHeight: 96,
    scrollTopPx: 0,
    viewportHeightPx: 400,
  });

  assert.deepEqual(resolveTrackIndexAtOffsetY({ offsets, trackHeights: heights, defaultTrackHeight: 96, yInTracksPx: -12 }), {
    trackIndex: 0,
    isAbove: true,
    isBelow: false,
  });
  assert.deepEqual(resolveTrackIndexAtOffsetY({ offsets, trackHeights: heights, defaultTrackHeight: 96, yInTracksPx: 95 }), {
    trackIndex: 0,
    isAbove: false,
    isBelow: false,
  });
  assert.deepEqual(resolveTrackIndexAtOffsetY({ offsets, trackHeights: heights, defaultTrackHeight: 96, yInTracksPx: 96 }), {
    trackIndex: 1,
    isAbove: false,
    isBelow: false,
  });
  assert.deepEqual(resolveTrackIndexAtOffsetY({ offsets, trackHeights: heights, defaultTrackHeight: 96, yInTracksPx: 200 }), {
    trackIndex: 2,
    isAbove: false,
    isBelow: false,
  });
  assert.deepEqual(resolveTrackIndexAtOffsetY({ offsets, trackHeights: heights, defaultTrackHeight: 96, yInTracksPx: 500 }), {
    trackIndex: 4,
    isAbove: false,
    isBelow: true,
  });
});

test('computeVisibleBeatRange & isBeatSpanVisible accurately filter clips and notes horizontally', () => {
  const vis = computeVisibleBeatRange({
    scrollLeftPx: 1600,
    viewportWidthPx: 800,
    pxPerBeat: 40,
    totalBeats: 512,
    overscanPx: 200,
  });

  // Visible window ~ [35 .. 65] beats
  assert.equal(vis.startBeat, 35);
  assert.equal(vis.endBeat, 65);
  assert.equal(isBeatSpanVisible(0, 16, vis.startBeat, vis.endBeat), false);
  assert.equal(isBeatSpanVisible(32, 4, vis.startBeat, vis.endBeat), true);
  assert.equal(isBeatSpanVisible(40, 8, vis.startBeat, vis.endBeat), true);
  assert.equal(isBeatSpanVisible(100, 16, vis.startBeat, vis.endBeat), false);
});

test('computeVisibleRowRange virtualizes 73 chromatic piano roll rows', () => {
  const res = computeVisibleRowRange({
    scrollTopPx: 504,
    viewportHeightPx: 240,
    rowHeightPx: 18,
    totalRows: 73,
    overscanRows: 3,
  });

  assert.equal(res.startIndex, 25);
  assert.equal(res.endIndex, 45);
  assert.equal(
    res.topSpacerPx + (res.endIndex - res.startIndex + 1) * 18 + res.bottomSpacerPx,
    73 * 18
  );
});

test('consecutive cursor-anchored zoom steps preserve exact beat under cursor with zero drift', () => {
  let stepPx = 24;
  let scrollLeft = 400;
  const cursorOffsetX = 320;
  const anchorBeatBefore = (scrollLeft + cursorOffsetX) / (stepPx * 4);

  for (let i = 0; i < 8; i++) {
    const next = computeAnchoredAxisZoom({
      currentScale: stepPx,
      nextScale: stepPx * 1.15,
      minScale: 8,
      maxScale: 240,
      currentScrollPx: scrollLeft,
      anchorViewportOffsetPx: cursorOffsetX,
    });
    stepPx = next.scale;
    scrollLeft = next.nextScrollPx;
  }

  const anchorBeatAfter = (scrollLeft + cursorOffsetX) / (stepPx * 4);
  assert.ok(Math.abs(anchorBeatAfter - anchorBeatBefore) < 1e-6);

  // Check world-windowed timeline cursor anchoring at huge zoom
  const pxPerBar = 180_000;
  const pxPerBeat = pxPerBar / 4;
  const targetBeat = 12.5;
  const win = computeAnchoredTimelineWindow({
    worldScrollLeft: targetBeat * pxPerBeat - 400,
    worldWidth: 64 * pxPerBar,
    maxDomWidth: 8_000_000,
    viewportWidth: 1000,
  });
  const reconstructedBeat = (win.windowOriginPx + win.localScrollLeft + 400) / pxPerBeat;
  assert.ok(Math.abs(reconstructedBeat - targetBeat) < 1e-6);
});
