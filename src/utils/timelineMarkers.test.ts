import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeMarkerSectionLoopRange,
  computeQuantizedJumpTiming,
  createTimelineMarker,
  deleteTimelineMarker,
  filterMarkersInViewport,
  findPrevNextMarker,
  formatBarBeatPosition,
  updateTimelineMarker,
  upsertTimelineMarker,
} from './timelineMarkers';

test('create, update, sort, and delete timeline markers cleanly', () => {
  const m1 = createTimelineMarker({ beat: 16, name: 'Drop', type: 'section' });
  const m2 = createTimelineMarker({ beat: 0, name: 'Intro', type: 'section' });
  const m3 = createTimelineMarker({
    beat: 8,
    name: 'Check 808',
    type: 'checkpoint',
    note: 'Check 808 sub clash',
  });

  let list = upsertTimelineMarker([], m1);
  list = upsertTimelineMarker(list, m2);
  list = upsertTimelineMarker(list, m3);
  assert.deepEqual(
    list.map((m) => m.name),
    ['Intro', 'Check 808', 'Drop']
  );

  list = updateTimelineMarker(list, m3.id, { beat: 24, name: 'Vocal Punch' });
  assert.deepEqual(
    list.map((m) => m.name),
    ['Intro', 'Drop', 'Vocal Punch']
  );

  list = deleteTimelineMarker(list, m1.id);
  assert.deepEqual(
    list.map((m) => m.name),
    ['Intro', 'Vocal Punch']
  );
});

test('filterMarkersInViewport culls off-screen markers outside scroll window', () => {
  const markers = [
    createTimelineMarker({ beat: 0, name: 'Intro' }),
    createTimelineMarker({ beat: 32, name: 'Verse' }),
    createTimelineMarker({ beat: 64, name: 'Drop' }),
    createTimelineMarker({ beat: 128, name: 'Outro' }),
  ];

  const visible = filterMarkersInViewport(markers, 28, 70, 4);
  assert.deepEqual(
    visible.map((m) => m.name),
    ['Verse', 'Drop']
  );
});

test('findPrevNextMarker and computeMarkerSectionLoopRange navigate and bracket sections accurately', () => {
  const m1 = createTimelineMarker({ beat: 0, name: 'Intro' });
  const m2 = createTimelineMarker({ beat: 16, name: 'Verse' });
  const m3 = createTimelineMarker({ beat: 48, name: 'Drop' });
  const markers = [m1, m2, m3];

  const navAt20 = findPrevNextMarker(markers, 20);
  assert.equal(navAt20.prev?.name, 'Verse');
  assert.equal(navAt20.active?.name, 'Verse');
  assert.equal(navAt20.next?.name, 'Drop');

  const navExact = findPrevNextMarker(markers, 16);
  assert.equal(navExact.prev?.name, 'Intro');
  assert.equal(navExact.active?.name, 'Verse');
  assert.equal(navExact.next?.name, 'Drop');

  assert.deepEqual(computeMarkerSectionLoopRange(markers, m2.id), {
    startBeat: 16,
    endBeat: 48,
  });
  assert.deepEqual(computeMarkerSectionLoopRange(markers, m3.id, 16), {
    startBeat: 48,
    endBeat: 64,
  });
});

test('computeQuantizedJumpTiming schedules exact quantized beat boundaries when playing', () => {
  // Stopped -> always immediate
  const stopped = computeQuantizedJumpTiming({
    isPlaying: false,
    currentBeat: 5.5,
    bpm: 120,
    targetBeat: 32,
    quantizeMode: '1bar',
  });
  assert.equal(stopped.immediate, true);
  assert.equal(stopped.delayMs, 0);

  // Playing at 120 BPM (500ms per beat), beat 5.5 with 1Bar (4 beats) -> next bar at beat 8 (2.5 beats = 1250ms)
  const playing1Bar = computeQuantizedJumpTiming({
    isPlaying: true,
    currentBeat: 5.5,
    bpm: 120,
    targetBeat: 32,
    quantizeMode: '1bar',
  });
  assert.equal(playing1Bar.immediate, false);
  assert.equal(playing1Bar.triggerAtBeat, 8);
  assert.equal(playing1Bar.delayMs, 1250);
  assert.equal(playing1Bar.targetBeat, 32);

  // Playing with Off -> immediate
  const instant = computeQuantizedJumpTiming({
    isPlaying: true,
    currentBeat: 5.5,
    bpm: 120,
    targetBeat: 32,
    quantizeMode: 'off',
  });
  assert.equal(instant.immediate, true);
  assert.equal(instant.delayMs, 0);
});

test('formatBarBeatPosition formats Bar.Beat and mm:ss.d cleanly', () => {
  const pos = formatBarBeatPosition(16, 4, 120);
  assert.equal(pos.barBeatLabel, '5.1');
  assert.equal(pos.timeLabel, '0:08.0');
});
