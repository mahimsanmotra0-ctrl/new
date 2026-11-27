import test from 'node:test';
import assert from 'node:assert/strict';
import {
  KNOB_SHIFT_MULTIPLIER,
  computeKnobPointerDeltaValue,
  isResetModifierClick,
  parseAndClampParameterInput,
  quantizeAndClampValue,
} from './parameterControl';

test('computeKnobPointerDeltaValue increases on upward movementY and applies exact 0.15x Shift sensitivity', () => {
  const normal = computeKnobPointerDeltaValue({
    currentValue: 0.5,
    movementY: -20, // drag up 20px
    min: 0,
    max: 1,
    step: 0.001,
    shiftKey: false,
  });
  const fine = computeKnobPointerDeltaValue({
    currentValue: 0.5,
    movementY: -20, // drag up 20px with Shift
    min: 0,
    max: 1,
    step: 0.0001,
    shiftKey: true,
  });

  const normalDelta = normal.nextUnquantized - 0.5;
  const fineDelta = fine.nextUnquantized - 0.5;
  assert.ok(normalDelta > 0);
  assert.ok(Math.abs(fineDelta / normalDelta - KNOB_SHIFT_MULTIPLIER) < 1e-6);

  // Dragging down decreases value and clamps at min
  const down = computeKnobPointerDeltaValue({
    currentValue: 0.05,
    movementY: 500,
    min: 0,
    max: 1,
    step: 0.01,
    shiftKey: false,
  });
  assert.equal(down.nextQuantized, 0);
});

test('isResetModifierClick detects Ctrl+Click and Cmd+Click', () => {
  assert.equal(isResetModifierClick({ ctrlKey: true, metaKey: false }), true);
  assert.equal(isResetModifierClick({ ctrlKey: false, metaKey: true }), true);
  assert.equal(isResetModifierClick({ ctrlKey: false, metaKey: false }), false);
});

test('parseAndClampParameterInput parses units, clamps [min, max], and rejects invalid text', () => {
  assert.equal(parseAndClampParameterInput('0.75', 0, 1, 0.01), 0.75);
  assert.equal(parseAndClampParameterInput('-6.5 dB', -24, 12, 0.1), -6.5);
  assert.equal(parseAndClampParameterInput('999', -1, 1, 0.02), 1);
  assert.equal(parseAndClampParameterInput('-500', -24, 24, 1), -24);
  assert.equal(
    parseAndClampParameterInput('85%', 0, 1.2, 0.01, { isPercentDisplay: true }),
    0.85
  );
  assert.equal(parseAndClampParameterInput('not-a-number', 0, 1, 0.01), null);
  assert.equal(parseAndClampParameterInput('', 0, 1, 0.01), null);
  assert.equal(quantizeAndClampValue(0.333, 0, 1, 0.05), 0.35);
});
