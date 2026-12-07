import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_KNOB_AUTOMATION_AUTO_CLOSE_MS,
  clampKnobAutomationAutoCloseMs,
  resolveNextAutomationOpenSource,
  shouldAutoCloseKnobAutomation,
} from './knobAutomationAutoClose';

test('resolveNextAutomationOpenSource distinguishes manual vs knob activation', () => {
  assert.equal(
    resolveNextAutomationOpenSource({
      currentSource: null,
      currentVisible: false,
      trigger: 'knob-tinker',
    }),
    'knob'
  );

  assert.equal(
    resolveNextAutomationOpenSource({
      currentSource: 'manual',
      currentVisible: true,
      trigger: 'knob-tinker',
    }),
    'manual'
  );

  assert.equal(
    resolveNextAutomationOpenSource({
      currentSource: 'knob',
      currentVisible: true,
      trigger: 'manual-lane-edit',
    }),
    'manual'
  );

  assert.equal(
    resolveNextAutomationOpenSource({
      currentSource: 'knob',
      currentVisible: true,
      trigger: 'auto-close',
    }),
    null
  );
});

test('shouldAutoCloseKnobAutomation closes after 2.5s idle when opened via knobs', () => {
  assert.equal(DEFAULT_KNOB_AUTOMATION_AUTO_CLOSE_MS, 2500);
  assert.equal(clampKnobAutomationAutoCloseMs(2500), 2500);
  assert.equal(clampKnobAutomationAutoCloseMs(500), 1800);

  assert.equal(
    shouldAutoCloseKnobAutomation({
      autoCloseEnabled: true,
      automationVisible: true,
      openSource: 'knob',
      activeKnobTouchCount: 0,
      isEditingTimelineAutomation: false,
      isHoveringKnobArea: false,
      idleElapsedMs: 2500,
      delayMs: 2500,
    }),
    true
  );

  // Never auto-closes before 2.5s threshold
  assert.equal(
    shouldAutoCloseKnobAutomation({
      autoCloseEnabled: true,
      automationVisible: true,
      openSource: 'knob',
      activeKnobTouchCount: 0,
      isEditingTimelineAutomation: false,
      isHoveringKnobArea: false,
      idleElapsedMs: 1900,
      delayMs: 2500,
    }),
    false
  );

  // Never auto-closes while dragging knob
  assert.equal(
    shouldAutoCloseKnobAutomation({
      autoCloseEnabled: true,
      automationVisible: true,
      openSource: 'knob',
      activeKnobTouchCount: 1,
      isEditingTimelineAutomation: false,
      isHoveringKnobArea: true,
      idleElapsedMs: 3000,
      delayMs: 2500,
    }),
    false
  );

  // Never auto-closes manual automation view
  assert.equal(
    shouldAutoCloseKnobAutomation({
      autoCloseEnabled: true,
      automationVisible: true,
      openSource: 'manual',
      activeKnobTouchCount: 0,
      isEditingTimelineAutomation: false,
      isHoveringKnobArea: false,
      idleElapsedMs: 5000,
      delayMs: 2500,
    }),
    false
  );
});
