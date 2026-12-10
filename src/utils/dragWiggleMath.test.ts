import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  clampDragTilt,
  createInitialDragWiggleState,
  decayDragWiggleState,
  formatDragWiggleTransform,
  stepDragWiggleState,
} from './dragWiggleMath';

describe('dragWiggleMath subtle FL-style spring tilt physics', () => {
  it('initializes with zero tilt and subtle lift scale', () => {
    const init = createInitialDragWiggleState(100, 200, 1000);
    assert.equal(init.angleDeg, 0);
    assert.ok(init.scale > 1 && init.scale <= 1.03);
    assert.ok(init.liftY < 0);
  });

  it('reacts smoothly to rightward and leftward motion while clamping angle subtly', () => {
    let state = createInitialDragWiggleState(100, 200, 1000);
    state = stepDragWiggleState(state, 160, 200, 1016, { maxTiltDeg: 2.0 });
    assert.ok(state.angleDeg > 0 && state.angleDeg <= 2.0);

    // Extreme velocity stays strictly clamped within maxTiltDeg
    for (let i = 0; i < 6; i++) {
      state = stepDragWiggleState(state, 160 + (i + 1) * 320, 200, 1032 + i * 16, { maxTiltDeg: 2.0 });
    }
    assert.ok(state.angleDeg <= 2.0);

    // Reversing direction shifts tilt toward negative
    let rev = createInitialDragWiggleState(500, 200, 2000);
    for (let i = 0; i < 6; i++) {
      rev = stepDragWiggleState(rev, 500 - (i + 1) * 120, 200, 2016 + i * 16, { maxTiltDeg: 2.0 });
    }
    assert.ok(rev.angleDeg < 0 && rev.angleDeg >= -2.0);
  });

  it('handles zero or tiny dt safely without NaN', () => {
    const init = createInitialDragWiggleState(100, 100, 5000);
    const next = stepDragWiggleState(init, 140, 100, 5000);
    assert.ok(Number.isFinite(next.angleDeg));
    assert.ok(Number.isFinite(next.vx));
  });

  it('decays velocity and tilt smoothly back to zero when pointer pauses', () => {
    let state = createInitialDragWiggleState(0, 0, 0);
    state = stepDragWiggleState(state, 120, 0, 16);
    assert.ok(Math.abs(state.angleDeg) > 0.1);
    for (let i = 0; i < 15; i++) {
      state = decayDragWiggleState(state);
    }
    assert.equal(state.angleDeg, 0);
    assert.equal(state.vx, 0);
  });

  it('clamps and formats compositor-only CSS transforms cleanly', () => {
    assert.equal(clampDragTilt(99, 2.2), 2.2);
    assert.equal(clampDragTilt(-99, 2.2), -2.2);
    assert.equal(clampDragTilt(Number.NaN, 2.2), 0);
    assert.equal(
      formatDragWiggleTransform(1.456, 1.012, -1.5, 4),
      'translate3d(4.0px, -1.5px, 0) rotate(1.46deg) scale(1.0120)'
    );
  });
});
