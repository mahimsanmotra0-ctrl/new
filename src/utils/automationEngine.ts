/**
 * Pure Automation Curve Engine & Universal Knobs Multi-Target Mapper
 * - 4 Curve Shapes (Linear, S-Curve, Exponential/Logarithmic, Step/Hold) + Tension Handle (-1..+1)
 * - Auto-Chase Evaluation across beat timeline
 * - LFO / Shape Stamp Generator (Sine, Triangle, Saw, Square, Random stepped)
 * - Range Transform Handles (Scale, Skew/Tilt, Invert, Simplify/Thin Redundant Points)
 * - Touch/Latch/Write recording helpers
 * - Universal Knob multi-target Min/Max & Unipolar/Bipolar value mapping
 */

import type {
  AutomationCurveType,
  AutomationLane,
  AutomationPoint,
  AutomationRecordMode,
  UniversalKnobTarget,
  UniversalMacroKnob,
} from '../types/daw';

export type LfoStampShape = 'sine' | 'triangle' | 'saw' | 'square' | 'random';

export function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

/**
 * Evaluates a single segment between p0 and p1 at normalized progress t in [0, 1].
 */
export function interpolateAutomationSegment(
  y0: number,
  y1: number,
  tRaw: number,
  curve: AutomationCurveType = 'linear',
  tension: number = 0
): number {
  const t = clamp01(tRaw);
  const clampedTension = Math.max(-1, Math.min(1, tension || 0));

  if (curve === 'step') {
    return t >= 1 ? y1 : y0;
  }

  let shapedT = t;

  if (curve === 'linear') {
    if (Math.abs(clampedTension) > 0.001) {
      const power = clampedTension >= 0 ? 1 + clampedTension * 2.5 : 1 / (1 + Math.abs(clampedTension) * 2.5);
      shapedT = Math.pow(t, power);
    }
  } else if (curve === 'scurve') {
    // Smooth cosine / cubic S-curve with tension sharpness
    const baseS = t * t * (3 - 2 * t);
    const sharpS = 0.5 + 0.5 * Math.sin((t - 0.5) * Math.PI);
    const blend = Math.max(0, Math.min(1, 0.5 + clampedTension * 0.5));
    shapedT = baseS * (1 - blend) + sharpS * blend;
    if (clampedTension > 0.25) {
      // Steepen center inflection
      const steep = t < 0.5 ? 0.5 * Math.pow(t * 2, 1 + clampedTension * 1.6) : 1 - 0.5 * Math.pow((1 - t) * 2, 1 + clampedTension * 1.6);
      shapedT = shapedT * 0.4 + steep * 0.6;
    }
  } else if (curve === 'exp') {
    // Exponential (tension >= 0) vs Logarithmic (tension < 0)
    const expPower = clampedTension >= 0 ? 2.4 + clampedTension * 2.2 : 1 / (2.4 + Math.abs(clampedTension) * 2.2);
    shapedT = Math.pow(t, expPower);
  }

  return y0 + (y1 - y0) * shapedT;
}

/**
 * Parameter Auto-Chase: Evaluates normalized [0..1] automation value at exact project beat.
 * Returns null if lane is bypassed or empty.
 */
export function evaluateAutomationAtBeat(
  lane: AutomationLane,
  beat: number
): number | null {
  if (lane.bypassed || !lane.points || lane.points.length === 0) return null;
  const sorted = [...lane.points].sort((a, b) => a.beat - b.beat);

  if (beat <= sorted[0].beat) return clamp01(sorted[0].value);
  const last = sorted[sorted.length - 1];
  if (beat >= last.beat) return clamp01(last.value);

  for (let i = 0; i < sorted.length - 1; i++) {
    const p0 = sorted[i];
    const p1 = sorted[i + 1];
    if (beat >= p0.beat && beat <= p1.beat) {
      const span = p1.beat - p0.beat;
      if (span <= 1e-6) return clamp01(p1.value);
      const t = (beat - p0.beat) / span;
      return clamp01(interpolateAutomationSegment(p0.value, p1.value, t, p0.curve, p0.tension));
    }
  }
  return clamp01(last.value);
}

/**
 * Converts a normalized [0..1] lane value into the parameter's real domain [min..max].
 */
export function denormalizeAutomationValue(lane: Pick<AutomationLane, 'min' | 'max'>, normValue: number): number {
  const n = clamp01(normValue);
  return lane.min + (lane.max - lane.min) * n;
}

export function normalizeAutomationValue(lane: Pick<AutomationLane, 'min' | 'max'>, domainValue: number): number {
  const span = lane.max - lane.min;
  if (Math.abs(span) < 1e-9) return 0;
  return clamp01((domainValue - lane.min) / span);
}

/**
 * Inserts or updates an automation breakpoint cleanly sorted by beat.
 */
export function upsertAutomationPoint(
  points: ReadonlyArray<AutomationPoint>,
  newPoint: AutomationPoint,
  mergeEpsilonBeats: number = 0.04
): AutomationPoint[] {
  const safePoint: AutomationPoint = {
    ...newPoint,
    beat: Math.max(0, Number(newPoint.beat.toFixed(4))),
    value: clamp01(newPoint.value),
    tension: Math.max(-1, Math.min(1, newPoint.tension || 0)),
  };

  const filtered = points.filter((p) => p.id !== safePoint.id && Math.abs(p.beat - safePoint.beat) > mergeEpsilonBeats);
  return [...filtered, safePoint].sort((a, b) => a.beat - b.beat);
}

/**
 * Generates an LFO / Shape Stamp across [startBeat, endBeat].
 */
export function generateLfoStampPoints(params: {
  startBeat: number;
  endBeat: number;
  shape: LfoStampShape;
  cycles: number;
  depth?: number; // 0..1 amplitude around center
  center?: number; // 0..1
  stepsPerCycle?: number;
  seed?: number;
}): AutomationPoint[] {
  const {
    startBeat,
    endBeat,
    shape,
    cycles,
    depth = 0.85,
    center = 0.5,
    stepsPerCycle = shape === 'square' || shape === 'random' ? 8 : 16,
    seed = 42,
  } = params;

  const span = Math.max(0.25, endBeat - startBeat);
  const safeCycles = Math.max(0.25, cycles);
  const totalSteps = Math.max(2, Math.round(safeCycles * stepsPerCycle));
  const halfAmp = Math.max(0, Math.min(1, depth)) * 0.5;
  const pts: AutomationPoint[] = [];

  let rngState = (seed || 1) >>> 0;
  const nextRand = () => {
    rngState = (rngState * 1664525 + 1013904223) >>> 0;
    return rngState / 0xffffffff;
  };

  for (let i = 0; i <= totalSteps; i++) {
    const progress = i / totalSteps;
    const phase = (progress * safeCycles) % 1;
    const beat = Number((startBeat + progress * span).toFixed(4));
    let bipolar = 0;
    let curve: AutomationCurveType = 'linear';

    if (shape === 'sine') {
      bipolar = Math.sin(progress * safeCycles * Math.PI * 2);
      curve = 'scurve';
    } else if (shape === 'triangle') {
      bipolar = phase < 0.25 ? phase * 4 : phase < 0.75 ? 2 - phase * 4 : phase * 4 - 4;
    } else if (shape === 'saw') {
      bipolar = 1 - phase * 2;
    } else if (shape === 'square') {
      bipolar = phase < 0.5 ? 1 : -1;
      curve = 'step';
    } else if (shape === 'random') {
      bipolar = nextRand() * 2 - 1;
      curve = 'step';
    }

    pts.push({
      id: `stamp_${Date.now().toString(36)}_${i}`,
      beat,
      value: clamp01(center + bipolar * halfAmp),
      curve,
      tension: 0,
    });
  }

  return pts;
}

/**
 * Stamps LFO points into an existing lane, replacing any points within [startBeat, endBeat].
 */
export function applyLfoStampToPoints(
  existing: ReadonlyArray<AutomationPoint>,
  startBeat: number,
  endBeat: number,
  stamped: ReadonlyArray<AutomationPoint>
): AutomationPoint[] {
  const kept = existing.filter((p) => p.beat < startBeat - 0.001 || p.beat > endBeat + 0.001);
  return [...kept, ...stamped].sort((a, b) => a.beat - b.beat);
}

/**
 * Range Transform operations for selected automation range [startBeat, endBeat].
 */
export function transformAutomationRange(
  points: ReadonlyArray<AutomationPoint>,
  startBeat: number,
  endBeat: number,
  transform: {
    scaleFactor?: number; // scales distance around 0.5 or bottom
    skewTiltDelta?: number; // linear tilt from start (-delta) to end (+delta)
    invert?: boolean;
    offsetDelta?: number;
  }
): AutomationPoint[] {
  const span = Math.max(0.0001, endBeat - startBeat);
  return points.map((p) => {
    if (p.beat < startBeat - 1e-4 || p.beat > endBeat + 1e-4) return p;
    let v = p.value;
    if (transform.invert) {
      v = 1 - v;
    }
    if (transform.scaleFactor !== undefined) {
      v = 0.5 + (v - 0.5) * transform.scaleFactor;
    }
    if (transform.skewTiltDelta !== undefined) {
      const normX = (p.beat - startBeat) / span; // 0..1
      v += (normX - 0.5) * 2 * transform.skewTiltDelta;
    }
    if (transform.offsetDelta !== undefined) {
      v += transform.offsetDelta;
    }
    return { ...p, value: clamp01(v) };
  });
}

/**
 * Simplifies / thins redundant collinear points using Ramer-Douglas-Peucker within tolerance epsilon.
 */
export function simplifyAutomationPoints(
  points: ReadonlyArray<AutomationPoint>,
  epsilon: number = 0.015
): AutomationPoint[] {
  const sorted = [...points].sort((a, b) => a.beat - b.beat);
  if (sorted.length <= 2) return sorted;

  const rdp = (pts: AutomationPoint[]): AutomationPoint[] => {
    if (pts.length <= 2) return pts;
    const first = pts[0];
    const last = pts[pts.length - 1];
    const dx = Math.max(1e-6, last.beat - first.beat);
    let maxDist = 0;
    let index = 0;

    for (let i = 1; i < pts.length - 1; i++) {
      const t = (pts[i].beat - first.beat) / dx;
      const expected = first.value + (last.value - first.value) * t;
      const err = Math.abs(pts[i].value - expected);
      if (err > maxDist) {
        maxDist = err;
        index = i;
      }
    }

    if (maxDist > epsilon) {
      const left = rdp(pts.slice(0, index + 1));
      const right = rdp(pts.slice(index));
      return [...left.slice(0, -1), ...right];
    }
    return [first, last];
  };

  return rdp(sorted);
}

/**
 * Handles Touch / Latch / Write automation recording writes cleanly.
 */
export function recordAutomationSample(params: {
  mode: AutomationRecordMode;
  points: ReadonlyArray<AutomationPoint>;
  beat: number;
  normValue: number;
  isTouching: boolean;
  latchedActive: boolean;
}): AutomationPoint[] {
  const { mode, points, beat, normValue, isTouching, latchedActive } = params;
  if (mode === 'off') return [...points];
  if (mode === 'touch' && !isTouching) return [...points];
  if (mode === 'latch' && !isTouching && !latchedActive) return [...points];
  // 'write' records continuously regardless of touch; 'latch' once touched keeps writing
  return upsertAutomationPoint(
    points,
    {
      id: `rec_${Math.round(beat * 1000)}_${Math.random().toString(36).slice(2, 5)}`,
      beat,
      value: normValue,
      curve: 'linear',
      tension: 0,
    },
    0.06
  );
}

/**
 * Maps a Universal Macro Knob [0..1] to each of its multi-target bounds (respecting Unipolar vs Bipolar polarity).
 */
export function resolveUniversalKnobTargetValue(
  knobValue01: number,
  target: UniversalKnobTarget
): number {
  const v = clamp01(knobValue01);
  if (target.polarity === 'bipolar') {
    // knob 0 -> min, knob 0.5 -> midpoint, knob 1 -> max (also supports inverted min > max!)
    return target.min + (target.max - target.min) * v;
  }
  return target.min + (target.max - target.min) * v;
}

/**
 * Collects all effective parameter overrides from active Universal Knobs.
 */
export function evaluateAllUniversalKnobTargets(
  knobs: ReadonlyArray<UniversalMacroKnob>
): Array<{ targetTrackId: string; paramPath: string; value: number; sourceKnobId: string }> {
  const results: Array<{ targetTrackId: string; paramPath: string; value: number; sourceKnobId: string }> = [];
  for (const knob of knobs) {
    for (const t of knob.targets) {
      results.push({
        targetTrackId: t.targetTrackId,
        paramPath: t.paramPath,
        value: resolveUniversalKnobTargetValue(knob.value, t),
        sourceKnobId: knob.id,
      });
    }
  }
  return results;
}

/**
 * Creates a ready-to-edit AutomationLane for inline track/master envelopes.
 */
export function createDefaultAutomationLane(
  trackId: string,
  paramId: string,
  paramLabel: string,
  color: string,
  min: number,
  max: number,
  initialDomainValue?: number,
  unit?: string
): AutomationLane {
  const safeVal =
    initialDomainValue !== undefined
      ? normalizeAutomationValue({ min, max }, initialDomainValue)
      : 0.5;
  return {
    id: `autolane_${trackId}_${paramId}_${Date.now().toString(36)}`,
    trackId,
    paramId,
    paramLabel,
    unit,
    min,
    max,
    expanded: true,
    bypassed: false,
    color,
    points: [
      {
        id: `pt_init_${Date.now().toString(36)}`,
        beat: 0,
        value: clamp01(safeVal),
        curve: 'linear',
        tension: 0,
      },
    ],
  };
}

export interface AutomationParamSpec {
  paramId: string;
  label: string;
  min: number;
  max: number;
  defaultValue: number;
  unit?: string;
  color?: string;
}

export const AUTOMATION_PARAM_SPECS: Record<string, AutomationParamSpec> = {
  'track:volume': { paramId: 'track:volume', label: 'Volume', min: 0, max: 1.2, defaultValue: 0.85, unit: '%', color: '#57d99f' },
  'track:relativeTrimDb': { paramId: 'track:relativeTrimDb', label: 'Rel Trim', min: -12, max: 12, defaultValue: 0, unit: 'dB', color: '#86efac' },
  'track:inputGainDb': { paramId: 'track:inputGainDb', label: 'Input Trim', min: -24, max: 24, defaultValue: 0, unit: 'dB', color: '#fbbf24' },
  'track:pan': { paramId: 'track:pan', label: 'Pan', min: -1, max: 1, defaultValue: 0, unit: '', color: '#4ea881' },
  'track:panLeft': { paramId: 'track:panLeft', label: 'Pan Left', min: -1, max: 1, defaultValue: -1, unit: '', color: '#38bdf8' },
  'track:panRight': { paramId: 'track:panRight', label: 'Pan Right', min: -1, max: 1, defaultValue: 1, unit: '', color: '#818cf8' },
  'track:stereoSeparation': { paramId: 'track:stereoSeparation', label: 'Stereo Sep', min: -1, max: 1, defaultValue: 0, unit: '%', color: '#a78bfa' },
  'track:mute': { paramId: 'track:mute', label: 'Mute', min: 0, max: 1, defaultValue: 0, unit: '', color: '#ef4444' },
  'fx:filterCutoff': { paramId: 'fx:filterCutoff', label: 'Cutoff', min: 100, max: 18000, defaultValue: 16000, unit: 'Hz', color: '#57d99f' },
  'fx:resonance': { paramId: 'fx:resonance', label: 'Resonance', min: 0.1, max: 12, defaultValue: 1, unit: 'Q', color: '#4ade80' },
  'fx:highpassHz': { paramId: 'fx:highpassHz', label: 'HPF', min: 20, max: 2500, defaultValue: 20, unit: 'Hz', color: '#6ee7b7' },
  'fx:lowShelfGainDb': { paramId: 'fx:lowShelfGainDb', label: 'Low EQ', min: -12, max: 12, defaultValue: 0, unit: 'dB', color: '#9be28f' },
  'fx:highShelfGainDb': { paramId: 'fx:highShelfGainDb', label: 'High EQ', min: -12, max: 12, defaultValue: 0, unit: 'dB', color: '#34d399' },
  'fx:reverbMix': { paramId: 'fx:reverbMix', label: 'Reverb', min: 0, max: 1, defaultValue: 0.2, unit: '%', color: '#9be28f' },
  'fx:delayMix': { paramId: 'fx:delayMix', label: 'Delay', min: 0, max: 1, defaultValue: 0, unit: '%', color: '#38bdf8' },
  'fx:delayTime': { paramId: 'fx:delayTime', label: 'Dly Time', min: 0.05, max: 1.0, defaultValue: 0.32, unit: 's', color: '#60a5fa' },
  'fx:delayFeedback': { paramId: 'fx:delayFeedback', label: 'Echo FB', min: 0, max: 0.85, defaultValue: 0.35, unit: '%', color: '#818cf8' },
  'fx:drive': { paramId: 'fx:drive', label: 'Drive', min: 0, max: 1, defaultValue: 0, unit: '%', color: '#fb923c' },
  'fx:compression': { paramId: 'fx:compression', label: 'Punch', min: 0, max: 1, defaultValue: 0, unit: '%', color: '#f43f5e' },
  'fx:chorus': { paramId: 'fx:chorus', label: 'Width', min: 0, max: 1, defaultValue: 0, unit: '%', color: '#2dd4bf' },
  'fx:attack': { paramId: 'fx:attack', label: 'Attack', min: 0.001, max: 1.5, defaultValue: 0.01, unit: 's', color: '#e879f9' },
  'fx:release': { paramId: 'fx:release', label: 'Release', min: 0.02, max: 3.0, defaultValue: 0.35, unit: 's', color: '#c084fc' },
  'fx:pitchSemitones': { paramId: 'fx:pitchSemitones', label: 'Pitch', min: -24, max: 24, defaultValue: 0, unit: 'st', color: '#c0a9cc' },
  'fx:fineTuneCents': { paramId: 'fx:fineTuneCents', label: 'Detune', min: -100, max: 100, defaultValue: 0, unit: 'ct', color: '#a78bfa' },
  'master:volume': { paramId: 'master:volume', label: 'Master Volume', min: 0, max: 1.5, defaultValue: 0.85, unit: '%', color: '#57d99f' },
  'master:filterCutoff': { paramId: 'master:filterCutoff', label: 'Master Filter', min: 40, max: 20000, defaultValue: 18000, unit: 'Hz', color: '#9be28f' },
  'master:crossfader': { paramId: 'master:crossfader', label: 'DJ Crossfader', min: -1, max: 1, defaultValue: 0, unit: '', color: '#38bdf8' },
};

export function resolveAutomationParamSpec(paramId: string): AutomationParamSpec {
  if (AUTOMATION_PARAM_SPECS[paramId]) {
    return AUTOMATION_PARAM_SPECS[paramId];
  }
  if (paramId.startsWith('send:')) {
    return {
      paramId,
      label: `Send (${paramId.slice(5, 11)})`,
      min: 0,
      max: 1.25,
      defaultValue: 0,
      unit: '%',
      color: '#38bdf8',
    };
  }
  if (paramId.startsWith('fxslot:') && paramId.endsWith(':mix')) {
    return {
      paramId,
      label: 'Slot Mix',
      min: 0,
      max: 100,
      defaultValue: 100,
      unit: '%',
      color: '#57d99f',
    };
  }
  if (paramId.startsWith('uknob:')) {
    const rawName = paramId.slice(6).replace(/^uknob_/, '').replace(/_/g, ' ');
    const prettyName = rawName.replace(/\b\w/g, (c) => c.toUpperCase());
    return {
      paramId,
      label: prettyName || 'Universal Knob',
      min: 0,
      max: 1,
      defaultValue: 0.5,
      unit: '%',
      color: '#57d99f',
    };
  }
  return {
    paramId,
    label: paramId.replace(/^(track:|fx:|master:)/, ''),
    min: 0,
    max: 1,
    defaultValue: 0.5,
  };
}

/**
 * Ensures an automation lane exists for `paramId`, brings it to the primary position (index 0)
 * and expands it while optionally keeping sibling lanes intact so clicking any Sound Knob
 * immediately surfaces its dedicated Ableton-style automation curve.
 */
export function focusAutomationLaneForParam(
  lanes: ReadonlyArray<AutomationLane> | undefined,
  targetId: string,
  paramId: string,
  currentDomainValue?: number,
  preferredColor?: string
): { lanes: AutomationLane[]; focusedLane: AutomationLane } {
  const existing = lanes ? [...lanes] : [];
  const spec = resolveAutomationParamSpec(paramId);
  const foundIdx = existing.findIndex((l) => l.paramId === paramId);

  if (foundIdx >= 0) {
    const target = {
      ...existing[foundIdx],
      expanded: true,
      bypassed: false,
      unit: existing[foundIdx].unit || spec.unit,
    };
    const others = existing.filter((_, i) => i !== foundIdx);
    return {
      lanes: [target, ...others],
      focusedLane: target,
    };
  }

  const created = createDefaultAutomationLane(
    targetId,
    spec.paramId,
    spec.label,
    preferredColor || spec.color || '#57d99f',
    spec.min,
    spec.max,
    currentDomainValue ?? spec.defaultValue,
    spec.unit
  );

  return {
    lanes: [created, ...existing],
    focusedLane: created,
  };
}

/**
 * Coordinates manual Sound Knob / Master Volume edits with live automation playback & Touch/Latch/Write recording.
 * - Always focuses/expands the selected knob's automation lane at index 0.
 * - If recording during playback (`recordMode !== 'off'`), writes real-time automation breakpoints.
 * - If lane has only 1 static point, keeps its initial baseline synced with the live knob edit so
 *   live knob tweaks during playback are never snapped back by a stale beat-0 point.
 */
export function applyLiveKnobAutomationEdit(params: {
  lanes: ReadonlyArray<AutomationLane> | undefined;
  targetId: string;
  paramId: string;
  domainValue: number;
  beat: number;
  isPlaying: boolean;
  recordMode: AutomationRecordMode;
  isTouching: boolean;
  latchedActive: boolean;
  preferredColor?: string;
}): { lanes: AutomationLane[]; focusedLane: AutomationLane } {
  const { lanes, targetId, paramId, domainValue, beat, isPlaying, recordMode, isTouching, latchedActive, preferredColor } = params;
  const { lanes: focusedList, focusedLane } = focusAutomationLaneForParam(
    lanes,
    targetId,
    paramId,
    domainValue,
    preferredColor
  );

  const normVal = normalizeAutomationValue(focusedLane, domainValue);
  let updatedPoints = focusedLane.points;

  if (isPlaying && recordMode !== 'off') {
    updatedPoints = recordAutomationSample({
      mode: recordMode,
      points: focusedLane.points,
      beat,
      normValue: normVal,
      isTouching,
      latchedActive,
    });
  } else if (focusedLane.points.length <= 1) {
    const basePt = focusedLane.points[0] || {
      id: `pt_init_${Date.now().toString(36)}`,
      beat: 0,
      value: normVal,
      curve: 'linear' as const,
      tension: 0,
    };
    updatedPoints = [{ ...basePt, value: clamp01(normVal) }];
  }

  const nextFocused: AutomationLane = {
    ...focusedLane,
    points: updatedPoints,
  };

  return {
    lanes: focusedList.map((l) => (l.id === nextFocused.id ? nextFocused : l)),
    focusedLane: nextFocused,
  };
}
