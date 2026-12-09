import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildChannelMipmapPyramid,
  buildPianoRollGridBackground,
  clampFreeTrimRange,
  computeAnchoredAxisZoom,
  computeAnchoredTimelineWindow,
  computeChannelWaveformGeometry,
  computeDragZoomLevel,
  computePanViewport,
  computePianoRollBeatFromOffset,
  computePianoRollMovedStartBeat,
  computePianoRollResizedNote,
  computeSmoothWheelZoomFactor,
  computeTimelineRulerTicks,
  computeZoomViewport,
  getClipCanvasBucketWindow,
  getCachedMergedMono,
  getPianoRollVisibleSnapStep,
  mergePcmChannelsToMono,
} from './waveformGeometry';

test('computeDragZoomLevel zooms in smoothly on downward drag and out on upward drag', () => {
  const zIn = computeDragZoomLevel({
    startZoom: 200,
    deltaY: 120,
    minZoom: 40,
    maxZoom: 4_194_304,
  });
  assert.ok(zIn > 200);

  const zOut = computeDragZoomLevel({
    startZoom: 200,
    deltaY: -120,
    minZoom: 40,
    maxZoom: 4_194_304,
  });
  assert.ok(zOut < 200);
  assert.ok(zOut >= 40);
});

test('computeZoomViewport preserves focal position under cursor even at 8192x sample-level zoom', () => {
  const res = computeZoomViewport({
    currentViewStart: 0.1,
    currentViewSpan: 0.5,
    nextZoom: 8192,
    anchorFractionInView: 0.4,
    maxZoom: 16384,
  });
  const focalBefore = 0.1 + 0.5 * 0.4; // 0.3
  const focalAfter = res.viewStart + res.viewSpan * 0.4;
  assert.ok(Math.abs(focalAfter - focalBefore) < 1e-6);
  assert.ok(Math.abs(res.viewSpan - 1 / 8192) < 1e-9);
});

test('computePanViewport slides smoothly left/right and clamps within [0 .. 1 - viewSpan]', () => {
  const panRight = computePanViewport({
    startViewStart: 0.4,
    viewSpan: 0.2,
    deltaX: -200,
    viewportWidthPx: 1000,
  });
  assert.ok(Math.abs(panRight - 0.44) < 1e-6);

  const panClampedMax = computePanViewport({
    startViewStart: 0.78,
    viewSpan: 0.2,
    deltaX: -500,
    viewportWidthPx: 1000,
  });
  assert.ok(Math.abs(panClampedMax - 0.8) < 1e-6);

  const panClampedZero = computePanViewport({
    startViewStart: 0.02,
    viewSpan: 0.2,
    deltaX: 500,
    viewportWidthPx: 1000,
  });
  assert.equal(panClampedZero, 0);
});

test('computeChannelWaveformGeometry switches to continuous sub-sample curve at high & flattest zoom', () => {
  const samples = new Float32Array(256);
  for (let i = 0; i < samples.length; i++) {
    samples[i] = Math.sin((i / 32) * Math.PI * 2);
  }
  const geom = computeChannelWaveformGeometry(samples, 10.25, 18.75, 800);
  assert.equal(geom.mode, 'samples');
  assert.ok(geom.samplesPerPixel < 0.05);
  assert.ok(geom.points && geom.points.length >= 10);
  // Boundary padding extends slightly past [0..1] for seamless edge continuity
  assert.ok(geom.points[0].xNorm <= 0);
  assert.ok(geom.points[geom.points.length - 1].xNorm >= 1);
});

test('computeChannelWaveformGeometry preserves signed min/max asymmetry when zoomed out', () => {
  const samples = new Float32Array(1000);
  samples.fill(0.2);
  samples[500] = 0.9;
  samples[501] = -0.8;
  const geom = computeChannelWaveformGeometry(samples, 0, 1000, 100);
  assert.equal(geom.mode, 'envelope');
  assert.ok(geom.mins && geom.maxs);
  assert.equal(geom.mins.length, 100);
  assert.ok(geom.maxs[50] >= 0.89);
  assert.ok(geom.mins[50] <= -0.79);
});

test('cached mipmap pyramid computes exact min/max bounds across large PCM buffers', () => {
  const len = 100_000;
  const samples = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    samples[i] = Math.sin(i * 0.013) * 0.5;
  }
  // Inject sharp transient spikes at arbitrary unaligned offsets
  samples[34_567] = 0.98;
  samples[78_912] = -0.96;

  const pyramid = buildChannelMipmapPyramid(samples);
  assert.ok(pyramid.b1Max.length > 0 && pyramid.b3Max.length > 0);

  const geom = computeChannelWaveformGeometry(samples, 1234, 99876, 300);
  assert.equal(geom.mode, 'envelope');
  assert.ok(geom.maxs && geom.mins);
  assert.ok(Math.max(...geom.maxs) >= 0.97);
  assert.ok(Math.min(...geom.mins) <= -0.95);
});

test('getClipCanvasBucketWindow stabilizes canvas slice across incremental scroll updates', () => {
  const small = getClipCanvasBucketWindow(1800, 100, 50, 1000);
  assert.equal(small.hasWindow, true);
  assert.equal(small.startPx, 0);
  assert.equal(small.endPx, 1800);

  const b1 = getClipCanvasBucketWindow(50_000, 0, 10_000, 1000);
  const b2 = getClipCanvasBucketWindow(50_000, 0, 10_040, 1000);
  assert.equal(b1.hasWindow, true);
  assert.equal(b1.startPx, b2.startPx);
  assert.equal(b1.endPx, b2.endPx);
});

test('computeAnchoredTimelineWindow keeps DOM bounded while preserving exact world scroll position', () => {
  const normal = computeAnchoredTimelineWindow({
    worldScrollLeft: 1200,
    worldWidth: 100_000,
    maxDomWidth: 10_000_000,
    viewportWidth: 1000,
  });
  assert.equal(normal.windowOriginPx, 0);
  assert.equal(normal.localScrollLeft, 1200);

  const deepWorldWidth = 64 * 4_194_304;
  const targetWorldScroll = 42_000_000;
  const deep = computeAnchoredTimelineWindow({
    worldScrollLeft: targetWorldScroll,
    worldWidth: deepWorldWidth,
    maxDomWidth: 10_000_000,
    viewportWidth: 1000,
  });
  assert.equal(deep.domWidth, 10_000_000);
  assert.ok(Math.abs(deep.windowOriginPx + deep.localScrollLeft - targetWorldScroll) < 1e-6);
  assert.ok(deep.localScrollLeft > 1_000_000 && deep.localScrollLeft < 9_000_000);
});

test('computeTimelineRulerTicks formats sub-millisecond, ms, and seconds across zoom levels', () => {
  const subMsTicks = computeTimelineRulerTicks(0.012, 0.0125, 8);
  assert.ok(subMsTicks.length >= 3);
  assert.ok(subMsTicks.some((t) => t.label.endsWith('ms') && t.label.includes('.')));

  const msTicks = computeTimelineRulerTicks(0, 0.2, 8);
  assert.ok(msTicks.length >= 3);
  assert.ok(msTicks.every((t) => t.label.endsWith('ms')));

  const secTicks = computeTimelineRulerTicks(0, 16, 8);
  assert.ok(secTicks.some((t) => t.label.endsWith('s')));
});

test('computeSmoothWheelZoomFactor scales continuously for trackpads and line-mode mice', () => {
  const trackpadIn = computeSmoothWheelZoomFactor(-12, 0);
  const trackpadOut = computeSmoothWheelZoomFactor(12, 0);
  assert.ok(trackpadIn > 1 && trackpadIn < 1.15);
  assert.ok(trackpadOut < 1 && trackpadOut > 0.85);
  assert.ok(Math.abs(trackpadIn * trackpadOut - 1) < 1e-9);

  const lineModeIn = computeSmoothWheelZoomFactor(-3, 1);
  assert.ok(lineModeIn > trackpadIn);
});

test('computeAnchoredAxisZoom preserves cursor unit coordinate when zooming piano roll steps or rows', () => {
  const res = computeAnchoredAxisZoom({
    currentScale: 24,
    nextScale: 48.5,
    minScale: 6,
    maxScale: 120,
    currentScrollPx: 300,
    anchorViewportOffsetPx: 240,
  });
  const unitBefore = (300 + 240) / 24;
  const unitAfter = (res.nextScrollPx + 240) / res.scale;
  assert.ok(Math.abs(unitAfter - unitBefore) < 1e-6);
  assert.equal(res.scale, 48.5);
});

test('computePianoRollBeatFromOffset maps pointer offsets cleanly to snapped beats across zooms', () => {
  assert.equal(
    computePianoRollBeatFromOffset({ offsetPx: 50, stepPixelWidth: 24, noteDuration: 0.25 }),
    0.5
  );
  assert.equal(
    computePianoRollBeatFromOffset({ offsetPx: 100, stepPixelWidth: 48, noteDuration: 0.25 }),
    0.5
  );
  assert.equal(
    computePianoRollBeatFromOffset({ offsetPx: 30, stepPixelWidth: 48, noteDuration: 0.125 }),
    0.125
  );
});

test('buildPianoRollGridBackground omits tiny overlapping subdivision lines when zoomed far out', () => {
  const zoomedOut = buildPianoRollGridBackground({
    stepPixelWidth: 4,
    noteDuration: 0.125,
    variant: 'chromatic',
    isCKey: true,
  });
  assert.equal(zoomedOut.backgroundColor, 'rgba(255, 255, 255, 0.062)');
  assert.ok(!zoomedOut.backgroundImage.includes('rgba(255,255,255,0.032)'));

  const zoomedIn = buildPianoRollGridBackground({
    stepPixelWidth: 36,
    noteDuration: 0.25,
    variant: 'drum',
  });
  assert.ok(zoomedIn.backgroundImage.includes('rgba(255,255,255,0.032)'));
  assert.ok(zoomedIn.backgroundImage.includes('rgba(255,255,255,0.015)'));
});

test('mergePcmChannelsToMono downmixes stereo L+R channels into a single centered waveform without clipping', () => {
  const left = new Float32Array([0.8, -0.4, 0.2, 1.0]);
  const right = new Float32Array([0.4, -0.8, -0.2, 0.6]);
  const mono = mergePcmChannelsToMono([left, right]);
  assert.equal(mono.length, 4);
  assert.ok(Math.abs(mono[0] - 0.6) < 1e-6);
  assert.ok(Math.abs(mono[1] + 0.6) < 1e-6);
  assert.ok(Math.abs(mono[2] - 0.0) < 1e-6);
  assert.ok(Math.abs(mono[3] - 0.8) < 1e-6);
});

test('clampFreeTrimRange allows arbitrary sub-millisecond sample-accurate trimming without coarse 2% locks', () => {
  const tight = clampFreeTrimRange({
    start: 0.4123,
    end: 0.4126,
    changedEdge: 'range',
    totalSamples: 44100,
  });
  assert.ok(Math.abs(tight.trimStart - 0.4123) < 1e-5);
  assert.ok(Math.abs(tight.trimEnd - 0.4126) < 1e-5);
  assert.ok(tight.trimEnd > tight.trimStart);
});

test('getCachedMergedMono caches downmix across re-renders for mipmap pyramid stability and single mono pass-through', () => {
  const chL = new Float32Array([0.6, -0.4, 0.2, 0.8]);
  const chR = new Float32Array([0.2, -0.8, -0.2, 0.4]);
  const first = getCachedMergedMono([chL, chR]);
  const second = getCachedMergedMono([chL, chR]);
  assert.equal(first, second);
  assert.ok(Math.abs(first[0] - 0.4) < 1e-6);
  assert.ok(Math.abs(first[1] + 0.6) < 1e-6);

  const monoOnly = new Float32Array([0.5, -0.5]);
  const monoFirst = getCachedMergedMono([monoOnly]);
  const monoSecond = getCachedMergedMono([monoOnly]);
  assert.equal(monoFirst, monoSecond);
  assert.equal(monoFirst[0], 0.5);
  assert.equal(monoFirst[1], -0.5);
});

test('Piano Roll snap toggle supports snapped default and completely free custom writing, dragging & resizing when off', () => {
  // Click placement: snapped vs unsnapped
  const snappedBeat = computePianoRollBeatFromOffset({
    offsetPx: 50,
    stepPixelWidth: 24,
    noteDuration: 0.25,
    snapEnabled: true,
  });
  assert.equal(snappedBeat, 0.5);

  const freeBeat = computePianoRollBeatFromOffset({
    offsetPx: 50,
    stepPixelWidth: 24,
    noteDuration: 0.25,
    snapEnabled: false,
  });
  // 50 / 96 = 0.5208...
  assert.ok(Math.abs(freeBeat - 50 / 96) < 0.001);

  // Move note: snapped vs free
  assert.equal(
    computePianoRollMovedStartBeat({
      initialStartBeat: 1,
      deltaBeats: 0.14,
      snapEnabled: true,
      snapStepBeats: 0.25,
    }),
    1.25
  );
  assert.ok(
    Math.abs(
      computePianoRollMovedStartBeat({
        initialStartBeat: 1,
        deltaBeats: 0.14,
        snapEnabled: false,
        snapStepBeats: 0.25,
      }) - 1.14
    ) < 1e-4
  );

  // Resize note right/left: snapped vs free (preserving opposite anchor edge)
  const freeRight = computePianoRollResizedNote({
    initialStartBeat: 1,
    initialDurationBeats: 0.5,
    deltaBeats: -0.41,
    edge: 'right',
    snapEnabled: false,
  });
  assert.equal(freeRight.startBeat, 1);
  assert.ok(Math.abs(freeRight.durationBeats - 0.09) < 1e-4);

  const snappedRight = computePianoRollResizedNote({
    initialStartBeat: 1,
    initialDurationBeats: 0.5,
    deltaBeats: 0.19,
    edge: 'right',
    snapEnabled: true,
    snapStepBeats: 0.25,
  });
  assert.equal(snappedRight.startBeat, 1);
  assert.equal(snappedRight.durationBeats, 0.75);

  const freeLeft = computePianoRollResizedNote({
    initialStartBeat: 1,
    initialDurationBeats: 1,
    deltaBeats: 0.37,
    edge: 'left',
    snapEnabled: false,
  });
  assert.ok(Math.abs(freeLeft.startBeat - 1.37) < 1e-4);
  assert.ok(Math.abs(freeLeft.durationBeats - 0.63) < 1e-4);

  // Bidirectional flip: dragging left edge rightward past original right end (beat 2) anchors beat 2 as new startBeat
  const flipLeftPastRight = computePianoRollResizedNote({
    initialStartBeat: 1,
    initialDurationBeats: 1,
    deltaBeats: 1.75,
    edge: 'left',
    snapEnabled: true,
    snapStepBeats: 0.25,
  });
  assert.equal(flipLeftPastRight.startBeat, 2);
  assert.equal(flipLeftPastRight.durationBeats, 0.75);

  // Bidirectional flip: dragging right edge leftward past original startBeat (beat 2) anchors beat 2 as new right end
  const flipRightPastLeft = computePianoRollResizedNote({
    initialStartBeat: 2,
    initialDurationBeats: 1,
    deltaBeats: -1.5,
    edge: 'right',
    snapEnabled: true,
    snapStepBeats: 0.25,
  });
  assert.equal(flipRightPastLeft.startBeat, 1.5);
  assert.equal(flipRightPastLeft.durationBeats, 0.5);
});

test('getPianoRollVisibleSnapStep and computePianoRollBeatFromOffset lock to exact visible gridlines across all zoom levels', () => {
  // Normal zoom (stepPixelWidth = 24 => pxPerBeat = 96): 1/8 (0.125b = 12px >= 7px) and 1/4 (0.25b = 24px >= 7px) are visible
  assert.equal(getPianoRollVisibleSnapStep(24, 0.125), 0.125);
  assert.equal(getPianoRollVisibleSnapStep(24, 0.25), 0.25);
  assert.equal(getPianoRollVisibleSnapStep(24, 0.5), 0.5);
  assert.equal(getPianoRollVisibleSnapStep(24, 1), 1);

  // Mid zoom-out (stepPixelWidth = 6 => pxPerBeat = 24): 0.25b = 6px (< 7px threshold, sub lines hidden), 1.0 beat lines still visible (>= 10px)
  assert.equal(getPianoRollVisibleSnapStep(6, 0.25), 1);
  assert.equal(getPianoRollVisibleSnapStep(6, 0.125), 1);
  assert.equal(getPianoRollVisibleSnapStep(6, 0.5), 0.5); // 0.5 * 24 = 12px >= 7px

  // Fully zoomed out (stepPixelWidth = 2 => pxPerBeat = 8 < 10): beat lines hidden, snaps strictly to Bar (4 beats)
  assert.equal(getPianoRollVisibleSnapStep(2, 0.25), 4);
  assert.equal(getPianoRollVisibleSnapStep(2, 1), 4);
  assert.equal(getPianoRollVisibleSnapStep(2, 4), 4);

  // computePianoRollBeatFromOffset at zoomed out (stepPixelWidth = 6, noteDuration = 0.25):
  // offsetPx = 42 => pxPerBeat = 24 => rawBeat = 1.75 => snaps to visible beat 1.0 instead of invisible 1.75
  assert.equal(
    computePianoRollBeatFromOffset({
      offsetPx: 42,
      stepPixelWidth: 6,
      noteDuration: 0.25,
      snapEnabled: true,
    }),
    1
  );

  // When zoomed in cleanly (stepPixelWidth = 48, noteDuration = 0.25): snaps precisely to 0.25
  assert.equal(
    computePianoRollBeatFromOffset({
      offsetPx: 180, // 180 / 192 = 0.9375 -> 0.75
      stepPixelWidth: 48,
      noteDuration: 0.25,
      snapEnabled: true,
    }),
    0.75
  );
});

test('computeResizedMidiNoteMemory retains originalDurationBeats on shrink and softly restores on re-extend', async () => {
  const { computeResizedMidiNoteMemory } = await import('./waveformGeometry');

  // Shrink 2-beat note down to 1 beat -> remembers originalDurationBeats = 2
  const shrunk = computeResizedMidiNoteMemory({
    initialStartBeat: 4,
    initialDurationBeats: 2,
    deltaBeats: -1,
    edge: 'right',
    snapEnabled: true,
    snapStepBeats: 0.25,
  });
  assert.equal(shrunk.startBeat, 4);
  assert.equal(shrunk.durationBeats, 1);
  assert.equal(shrunk.originalDurationBeats, 2);

  // Re-extend close to remembered 2 beats -> snaps cleanly back to 2 and clears memory
  const restored = computeResizedMidiNoteMemory({
    initialStartBeat: 4,
    initialDurationBeats: shrunk.durationBeats,
    initialOriginalDurationBeats: shrunk.originalDurationBeats,
    deltaBeats: 0.95,
    edge: 'right',
    snapEnabled: false,
  });
  assert.equal(restored.startBeat, 4);
  assert.equal(restored.durationBeats, 2);
  assert.equal(restored.originalDurationBeats, undefined);

  // Extend clearly past remembered duration -> clears memory and adopts new length
  const extendedPast = computeResizedMidiNoteMemory({
    initialStartBeat: 4,
    initialDurationBeats: shrunk.durationBeats,
    initialOriginalDurationBeats: shrunk.originalDurationBeats,
    deltaBeats: 2,
    edge: 'right',
    snapEnabled: true,
    snapStepBeats: 0.25,
  });
  assert.equal(extendedPast.startBeat, 4);
  assert.equal(extendedPast.durationBeats, 3);
  assert.equal(extendedPast.originalDurationBeats, undefined);
});

test('stepPianoRollGridDivision, 1/32 auto-zoom, and adaptive grid behave cleanly', async () => {
  const {
    stepPianoRollGridDivision,
    computeMinStepPxForGridDivision,
    resolvePianoRollEffectiveGrid,
  } = await import('./waveformGeometry');

  // Musical ÷2 / ×2 steps in Straight & Triplet modes
  assert.equal(stepPianoRollGridDivision(0.25, 'narrow', false), 0.125);
  assert.equal(stepPianoRollGridDivision(0.125, 'widen', false), 0.25);
  assert.equal(stepPianoRollGridDivision(0.25, 'widen', false), 0.5);
  assert.ok(Math.abs(stepPianoRollGridDivision(1 / 6, 'narrow', true) - 1 / 12) < 1e-6);

  // 1/32 ensures readable zoom >= 32px per 1/16 step (= 16px per 1/32 line)
  const minStepFor32 = computeMinStepPxForGridDivision(0.125);
  assert.ok(minStepFor32 >= 32);
  const bg32 = buildPianoRollGridBackground({
    stepPixelWidth: minStepFor32,
    noteDuration: 0.125,
    variant: 'chromatic',
    eighthColor: 'rgba(255,255,255,0.055)',
  });
  assert.ok(bg32.backgroundImage.includes('rgba(255,255,255,0.032)'));
  assert.ok(bg32.backgroundImage.includes('rgba(255,255,255,0.055)'));

  // Adaptive grid zooms down to 1/32 when zoomed far in, and stays 1/4 when moderate
  const adaptiveIn = resolvePianoRollEffectiveGrid({
    stepPixelWidth: 36, // pxPerBeat = 144 -> 0.125 * 144 = 18px >= 14px
    noteDuration: 0.25,
    adaptive: true,
  });
  assert.equal(adaptiveIn.snapStepBeats, 0.125);

  const adaptiveMid = resolvePianoRollEffectiveGrid({
    stepPixelWidth: 16, // pxPerBeat = 64 -> 0.25 * 64 = 16px >= 14px, 0.125 * 64 = 8px
    noteDuration: 0.5,
    adaptive: true,
  });
  assert.equal(adaptiveMid.snapStepBeats, 0.25);
});






