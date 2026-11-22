import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeMidClipPlaybackWindow,
  computeNext16thStepIndex,
  computeScheduledClipDurationSec,
} from './loopSchedulerMath';

test('computeNext16thStepIndex avoids re-triggering already-started 16th steps on mid-step click seeks', () => {
  // Exact beat/16th boundary starts cleanly at that step
  assert.equal(computeNext16thStepIndex(0), 0);
  assert.equal(computeNext16thStepIndex(4.0), 16);
  assert.equal(computeNext16thStepIndex(4.25), 17);

  // Clicking slightly past beat 4.0 (e.g. 4.05) MUST advance next scheduled step to 17 (4.25),
  // preventing step 16 (4.0) from double-triggering alongside mid-clip resume!
  assert.equal(computeNext16thStepIndex(4.05), 17);
  assert.equal(computeNext16thStepIndex(7.99), 32);
});

test('computeMidClipPlaybackWindow caps duration at loopEndBeat so looped audio never overlaps next wrap', () => {
  // BPM 120 -> 0.5 sec/beat; clip spans beats 0..16 (8s), loop is 0..8 (4s), seek to beat 6
  const res = computeMidClipPlaybackWindow({
    clipStartBeat: 0,
    clipDurationBeats: 16,
    playFromBeat: 6,
    loopStartBeat: 0,
    loopEndBeat: 8,
    isLooping: true,
    bpm: 120,
    bufferDurationSec: 8,
    trimStart: 0,
    trimEnd: 1,
  });

  assert.equal(res.shouldPlay, true);
  assert.equal(res.offsetSec, 3.0); // 6 beats elapsed * 0.5s
  assert.equal(res.playDurationSec, 1.0); // capped at beat 8 (2 beats = 1.0s), NOT 5s!

  // Clicking right at beat 0 does NOT trigger mid-clip resume (grid scheduler handles beat 0)
  const atStart = computeMidClipPlaybackWindow({
    clipStartBeat: 0,
    clipDurationBeats: 8,
    playFromBeat: 0,
    loopStartBeat: 0,
    loopEndBeat: 8,
    isLooping: true,
    bpm: 120,
    bufferDurationSec: 4,
  });
  assert.equal(atStart.shouldPlay, false);
});

test('computeScheduledClipDurationSec prevents scheduled clips from bleeding across loopEndBeat', () => {
  const sec = computeScheduledClipDurationSec({
    clipStartBeat: 4,
    clipDurationBeats: 16,
    loopStartBeat: 0,
    loopEndBeat: 8,
    isLooping: true,
    bpm: 120,
    bufferDurationSec: 8,
    trimStart: 0,
    trimEnd: 1,
  });
  assert.equal(sec, 2.0); // Beats 4..8 = 4 beats = 2.0s at 120 BPM
});
