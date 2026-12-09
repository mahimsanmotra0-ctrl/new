import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TAP_TEMPO_MAX_BPM,
  TAP_TEMPO_MIN_BPM,
  TAP_TEMPO_TIMEOUT_MS,
  createInitialTapTempoState,
  isTapSessionActive,
  recordTapTempo,
} from './tapTempo';

test('tapTempo calculates exact steady BPM on 2+ taps', () => {
  let state = createInitialTapTempoState();
  // First tap only starts session, returns bpm: null
  const r1 = recordTapTempo(state, 1000);
  assert.equal(r1.bpm, null);
  assert.equal(r1.tapCount, 1);
  assert.equal(r1.isReset, true);
  state = r1.nextState;

  // 500ms interval -> 120.0 BPM
  const r2 = recordTapTempo(state, 1500);
  assert.equal(r2.bpm, 120);
  assert.equal(r2.tapCount, 2);
  assert.equal(r2.isReset, false);
  state = r2.nextState;

  const r3 = recordTapTempo(state, 2000);
  assert.equal(r3.bpm, 120);
  assert.equal(r3.tapCount, 3);
});

test('tapTempo handles fractional tempos accurately (e.g. 92.3 BPM)', () => {
  let state = createInitialTapTempoState();
  const intervalMs = 60000 / 92.3;
  let lastBpm: number | null = null;
  for (let i = 0; i < 4; i++) {
    const res = recordTapTempo(state, 1000 + i * intervalMs);
    state = res.nextState;
    lastBpm = res.bpm;
  }
  assert.equal(lastBpm, 92.3);
});

test('tapTempo resets cleanly after timeout pause > 2200ms', () => {
  let state = createInitialTapTempoState();
  state = recordTapTempo(state, 1000).nextState;
  const r120 = recordTapTempo(state, 1500);
  assert.equal(r120.bpm, 120);
  state = r120.nextState;

  assert.equal(isTapSessionActive(state, 1500 + 500), true);
  assert.equal(isTapSessionActive(state, 1500 + TAP_TEMPO_TIMEOUT_MS + 10), false);

  // Pause exceeds 2200ms -> starts fresh tap session
  const rAfterPause = recordTapTempo(state, 1500 + TAP_TEMPO_TIMEOUT_MS + 50);
  assert.equal(rAfterPause.isReset, true);
  assert.equal(rAfterPause.tapCount, 1);
  assert.equal(rAfterPause.bpm, null);

  // Now tap at 150 BPM (400ms intervals) without old 120 BPM dragging it down
  const r150 = recordTapTempo(rAfterPause.nextState, 1500 + TAP_TEMPO_TIMEOUT_MS + 450);
  assert.equal(r150.bpm, 150);
});

test('tapTempo rejects isolated median outlier spikes', () => {
  let state = createInitialTapTempoState();
  // Taps around 120 BPM (500ms), with one hesitation spike (850ms)
  const times = [0, 500, 1000, 1850, 2350, 2850];
  let resultBpm: number | null = null;
  for (const t of times) {
    const res = recordTapTempo(state, t);
    state = res.nextState;
    resultBpm = res.bpm;
  }
  assert.equal(resultBpm, 120);
});

test('tapTempo clamps extremes within [40, 240] BPM', () => {
  let state = createInitialTapTempoState();
  state = recordTapTempo(state, 1000).nextState;
  const fast = recordTapTempo(state, 1120); // 120ms -> 500 BPM -> clamped to 240
  assert.equal(fast.bpm, TAP_TEMPO_MAX_BPM);

  let slowState = createInitialTapTempoState();
  slowState = recordTapTempo(slowState, 1000).nextState;
  const slow = recordTapTempo(slowState, 2900); // 1900ms -> 31.6 BPM -> clamped to 40
  assert.equal(slow.bpm, TAP_TEMPO_MIN_BPM);
});

test('tapTempo lock confidence climbs with steady taps', () => {
  let state = createInitialTapTempoState();
  const r1 = recordTapTempo(state, 1000);
  state = r1.nextState;
  const r2 = recordTapTempo(state, 1500);
  state = r2.nextState;
  const r3 = recordTapTempo(state, 2000);
  state = r3.nextState;
  const r4 = recordTapTempo(state, 2500);
  assert.equal(r1.confidence, 'waiting');
  assert.equal(r2.confidence, 'locking');
  assert.equal(r3.confidence, 'locking');
  assert.equal(r4.confidence, 'locked');
});
