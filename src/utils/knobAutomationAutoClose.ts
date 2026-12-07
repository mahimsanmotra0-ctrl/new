export type AutomationOpenSource = 'manual' | 'knob' | null;

export type AutomationVisibilityTrigger =
  | 'manual-toggle-on'
  | 'manual-toggle-off'
  | 'manual-lane-edit'
  | 'knob-tinker'
  | 'auto-close';

export const DEFAULT_KNOB_AUTOMATION_AUTO_CLOSE_MS = 2500;
export const MIN_KNOB_AUTOMATION_AUTO_CLOSE_MS = 1800;
export const MAX_KNOB_AUTOMATION_AUTO_CLOSE_MS = 5000;

export function clampKnobAutomationAutoCloseMs(ms: number): number {
  if (!Number.isFinite(ms)) return DEFAULT_KNOB_AUTOMATION_AUTO_CLOSE_MS;
  return Math.round(
    Math.max(MIN_KNOB_AUTOMATION_AUTO_CLOSE_MS, Math.min(MAX_KNOB_AUTOMATION_AUTO_CLOSE_MS, ms))
  );
}

/**
 * Tracks whether automation visibility was explicitly pinned open by the user
 * ('manual') vs temporarily opened/activated while tinkering with knobs ('knob').
 */
export function resolveNextAutomationOpenSource(params: {
  currentSource: AutomationOpenSource;
  currentVisible: boolean;
  trigger: AutomationVisibilityTrigger;
}): AutomationOpenSource {
  const { currentSource, currentVisible, trigger } = params;
  switch (trigger) {
    case 'manual-toggle-on':
      return 'manual';
    case 'manual-toggle-off':
    case 'auto-close':
      return null;
    case 'manual-lane-edit':
      return currentVisible ? 'manual' : currentSource;
    case 'knob-tinker':
      if (!currentVisible) return 'knob';
      return currentSource === 'manual' ? 'manual' : 'knob';
    default:
      return currentSource;
  }
}

export interface ShouldAutoCloseKnobAutomationInput {
  autoCloseEnabled: boolean;
  automationVisible: boolean;
  openSource: AutomationOpenSource;
  activeKnobTouchCount: number;
  isEditingTimelineAutomation: boolean;
  isHoveringKnobArea: boolean;
  idleElapsedMs: number;
  delayMs: number;
}

/**
 * Decides whether knob-activated automation may automatically close now.
 * Never closes if the user explicitly toggled/pinned automation manually,
 * is actively holding/wheeling a knob, or is editing timeline automation points.
 */
export function shouldAutoCloseKnobAutomation(
  input: ShouldAutoCloseKnobAutomationInput
): boolean {
  if (!input.autoCloseEnabled) return false;
  if (!input.automationVisible) return false;
  if (input.openSource !== 'knob') return false;
  if (input.activeKnobTouchCount > 0) return false;
  if (input.isEditingTimelineAutomation) return false;
  if (input.idleElapsedMs < clampKnobAutomationAutoCloseMs(input.delayMs)) return false;
  return true;
}
