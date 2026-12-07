/**
 * Pure Clip Envelopes, Relative Modulation & MPE Per-Note Expression Engine
 * - Ableton-style Device & Parameter target resolution with real-state active indicators
 * - Bipolar Relative Modulation (-100% .. +100% around 0% dashed center baseline)
 * - Polyrhythmic Envelope Loop Brace modulo wrapping & cycle projection
 * - 1-Click Rhythmic Shape Stamps (Sine, Triangle, Saw Up/Down, Square, Random Stepped)
 * - Breakpoint tension handles & freehand pencil stroke compilation
 * - Per-Note MPE Pitch Glide (-24..+24 st with snap-to-semitone), Slide (CC74), & Pressure
 * - Viewport culling window math for 60 FPS canvas rendering
 */

import type {
  AutomationCurveType,
  AutomationPoint,
  ClipEnvelopeDeviceCategory,
  ClipEnvelopeGridDivision,
  ClipEnvelopeLane,
  ClipEnvelopeMpeSubLane,
  ClipEnvelopeStampShape,
  MasterFxChainNode,
  MidiNote,
  MidiNoteMpePoint,
  Track,
  UniversalMacroKnob,
} from '../types/daw';
import { clamp01, interpolateAutomationSegment, upsertAutomationPoint } from './automationEngine';
import { MASTER_FX_CATALOG } from './masterFxRack';

export interface ClipEnvelopeParamOption {
  id: string;
  label: string;
  bipolar: boolean;
  min: number;
  max: number;
  unit: string;
  hasActiveEnvelope: boolean;
}

export interface ClipEnvelopeDeviceOption {
  id: string;
  category: ClipEnvelopeDeviceCategory;
  label: string;
  hasActiveEnvelope: boolean;
  params: ClipEnvelopeParamOption[];
}

export const CLIP_ENVELOPE_GRID_OPTIONS: ReadonlyArray<{
  id: ClipEnvelopeGridDivision;
  label: string;
  beats: number;
}> = [
  { id: '1/4', label: '1/4', beats: 1 },
  { id: '1/8', label: '1/8', beats: 0.5 },
  { id: '1/16', label: '1/16', beats: 0.25 },
  { id: '1/32', label: '1/32', beats: 0.125 },
  { id: '1/8T', label: '1/8T', beats: 1 / 3 },
  { id: '1/16T', label: '1/16T', beats: 1 / 6 },
];

export const CLIP_ENVELOPE_STAMP_SHAPES: ReadonlyArray<{
  id: ClipEnvelopeStampShape;
  label: string;
  shortLabel: string;
}> = [
  { id: 'sine', label: 'Sine Wave', shortLabel: 'Sine' },
  { id: 'triangle', label: 'Triangle Wave', shortLabel: 'Tri' },
  { id: 'saw_up', label: 'Saw Up Ramp', shortLabel: 'Saw↑' },
  { id: 'saw_down', label: 'Saw Down Ramp', shortLabel: 'Saw↓' },
  { id: 'square', label: 'Square Gate', shortLabel: 'Gate' },
  { id: 'random', label: 'Random Stepped', shortLabel: 'Rnd' },
];

export function gridDivisionToBeats(grid: ClipEnvelopeGridDivision): number {
  const found = CLIP_ENVELOPE_GRID_OPTIONS.find((g) => g.id === grid);
  return found ? found.beats : 0.25;
}

export function quantizeEnvelopeBeat(
  beat: number,
  grid: ClipEnvelopeGridDivision,
  maxBeats?: number
): number {
  const safe = Math.max(0, Number.isFinite(beat) ? beat : 0);
  const step = gridDivisionToBeats(grid);
  const snapped = Math.round(safe / step) * step;
  const rounded = Number(snapped.toFixed(4));
  if (typeof maxBeats === 'number' && Number.isFinite(maxBeats)) {
    return Math.max(0, Math.min(maxBeats, rounded));
  }
  return rounded;
}

/**
 * Converts normalized [0..1] envelope height into bipolar relative percentage [-100 .. +100].
 * 0.5 corresponds to 0% offset (center dashed baseline).
 */
export function normToRelativeOffsetPct(norm: number): number {
  return Math.round((clamp01(norm) - 0.5) * 200);
}

export function relativeOffsetPctToNorm(pct: number): number {
  if (!Number.isFinite(pct)) return 0.5;
  return clamp01(0.5 + pct / 200);
}

export function formatEnvelopeReadout(
  lane: Pick<ClipEnvelopeLane, 'bipolar' | 'min' | 'max' | 'unit'>,
  norm: number
): string {
  const n = clamp01(norm);
  if (lane.bipolar) {
    const pct = normToRelativeOffsetPct(n);
    const sign = pct > 0 ? '+' : '';
    return `${sign}${pct}%`;
  }
  const domain = lane.min + (lane.max - lane.min) * n;
  const unit = lane.unit ? ` ${lane.unit}` : '';
  return `${Math.round(domain)}${unit}`.trim();
}

function flattenMasterFxCards(nodes: ReadonlyArray<MasterFxChainNode> | undefined) {
  const cards: Array<{ instanceId: string; effectId: string; name: string }> = [];
  if (!nodes) return cards;
  const resolveFxName = (effectId: string) =>
    MASTER_FX_CATALOG.find((c) => c.id === effectId)?.name || effectId;
  for (const node of nodes) {
    if (node.kind === 'effect') {
      cards.push({ instanceId: node.instanceId, effectId: node.effectId, name: resolveFxName(node.effectId) });
    } else if (node.kind === 'rack' && Array.isArray(node.children)) {
      for (const child of node.children) {
        cards.push({ instanceId: child.instanceId, effectId: child.effectId, name: resolveFxName(child.effectId) });
      }
    }
  }
  return cards;
}

function isEnvelopeActiveFor(
  envelopes: ReadonlyArray<ClipEnvelopeLane>,
  deviceId: string,
  paramId: string
): boolean {
  return envelopes.some(
    (l) => l.deviceId === deviceId && l.paramId === paramId && l.enabled && l.points.length > 0
  );
}

/**
 * Resolves Ableton-style dual Device & Parameter chooser lists for Clip Modulation or MIDI CC / Pitch Bend.
 * Indicator dots (`hasActiveEnvelope`) reflect real non-empty active lanes only.
 */
export function resolveClipEnvelopeDevices(params: {
  track?: Track;
  universalKnobs?: ReadonlyArray<UniversalMacroKnob>;
  mode: 'clip_modulation' | 'midi_cc_pitch';
  existingEnvelopes?: ReadonlyArray<ClipEnvelopeLane>;
}): ClipEnvelopeDeviceOption[] {
  const { track, universalKnobs = [], mode, existingEnvelopes = [] } = params;

  const markParams = (
    deviceId: string,
    rawParams: Array<Omit<ClipEnvelopeParamOption, 'hasActiveEnvelope'>>
  ): ClipEnvelopeParamOption[] =>
    rawParams.map((p) => ({
      ...p,
      hasActiveEnvelope: isEnvelopeActiveFor(existingEnvelopes, deviceId, p.id),
    }));

  if (mode === 'midi_cc_pitch') {
    const devId = 'midi_cc';
    const ccParams = markParams(devId, [
      { id: 'midi:pitch_bend', label: 'Pitch Bend (±12 st)', bipolar: true, min: -12, max: 12, unit: 'st' },
      { id: 'midi:cc1', label: 'Mod Wheel (CC 1)', bipolar: false, min: 0, max: 127, unit: '' },
      { id: 'midi:cc74', label: 'Slide / Timbre (CC 74)', bipolar: false, min: 0, max: 127, unit: '' },
      { id: 'midi:cc11', label: 'Expression (CC 11)', bipolar: false, min: 0, max: 127, unit: '' },
      { id: 'midi:pressure', label: 'Channel Pressure', bipolar: false, min: 0, max: 127, unit: '' },
      { id: 'midi:cc10', label: 'Pan (CC 10)', bipolar: true, min: -64, max: 63, unit: '' },
      { id: 'midi:cc64', label: 'Sustain Pedal (CC 64)', bipolar: false, min: 0, max: 127, unit: '' },
    ]);
    return [
      {
        id: devId,
        category: 'midi_cc',
        label: 'MIDI Control & Pitch',
        hasActiveEnvelope: ccParams.some((p) => p.hasActiveEnvelope),
        params: ccParams,
      },
    ];
  }

  const devices: ClipEnvelopeDeviceOption[] = [];

  // 1. Clip Pitch / Gain
  {
    const devId = 'clip';
    const clipParams = markParams(devId, [
      { id: 'clip:gain', label: 'Clip Gain', bipolar: true, min: -24, max: 12, unit: 'dB' },
      { id: 'clip:transpose', label: 'Transposition', bipolar: true, min: -24, max: 24, unit: 'st' },
      { id: 'clip:fineTune', label: 'Fine Detune', bipolar: true, min: -50, max: 50, unit: 'ct' },
      { id: 'clip:sampleOffset', label: 'Sample Offset', bipolar: true, min: -100, max: 100, unit: '%' },
    ]);
    devices.push({
      id: devId,
      category: 'clip',
      label: 'Clip Pitch / Gain',
      hasActiveEnvelope: clipParams.some((p) => p.hasActiveEnvelope),
      params: clipParams,
    });
  }

  // 2. Universal Knobs
  {
    const devId = 'universal';
    const rawUniversal: Array<Omit<ClipEnvelopeParamOption, 'hasActiveEnvelope'>> =
      universalKnobs.length > 0
        ? universalKnobs.map((k) => ({
            id: `uknob:${k.id}`,
            label: k.label,
            bipolar: true,
            min: -100,
            max: 100,
            unit: '%',
          }))
        : [
            { id: 'uknob:uknob_char_filter', label: 'Filter Cutoff', bipolar: true, min: -100, max: 100, unit: '%' },
            { id: 'uknob:uknob_char_tone', label: 'Tone / Tilt', bipolar: true, min: -100, max: 100, unit: '%' },
            { id: 'uknob:uknob_char_drive', label: 'Drive', bipolar: true, min: -100, max: 100, unit: '%' },
            { id: 'uknob:uknob_char_space', label: 'Space', bipolar: true, min: -100, max: 100, unit: '%' },
            { id: 'uknob:uknob_char_width', label: 'Stereo Width', bipolar: true, min: -100, max: 100, unit: '%' },
            { id: 'uknob:uknob_char_punch', label: 'Punch', bipolar: true, min: -100, max: 100, unit: '%' },
          ];
    const uParams = markParams(devId, rawUniversal);
    devices.push({
      id: devId,
      category: 'universal',
      label: 'Universal Knobs',
      hasActiveEnvelope: uParams.some((p) => p.hasActiveEnvelope),
      params: uParams,
    });
  }

  // 3. Synth / Instrument (when MIDI or sampler instrument exists)
  {
    const devId = 'instrument';
    const instLabel = track?.keyInstrumentId
      ? `Synth · ${track.keyInstrumentId.replace(/_/g, ' ')}`
      : track?.instrumentType && track.instrumentType !== 'none'
      ? `Instrument · ${track.instrumentType}`
      : 'Synth / Instrument';
    const instParams = markParams(devId, [
      { id: 'inst:cutoff', label: 'Filter Cutoff', bipolar: true, min: -100, max: 100, unit: '%' },
      { id: 'inst:resonance', label: 'Resonance', bipolar: true, min: -100, max: 100, unit: '%' },
      { id: 'inst:attack', label: 'Env Attack', bipolar: true, min: -100, max: 100, unit: '%' },
      { id: 'inst:release', label: 'Env Release', bipolar: true, min: -100, max: 100, unit: '%' },
      { id: 'inst:detune', label: 'Osc Detune', bipolar: true, min: -100, max: 100, unit: '%' },
    ]);
    devices.push({
      id: devId,
      category: 'instrument',
      label: instLabel,
      hasActiveEnvelope: instParams.some((p) => p.hasActiveEnvelope),
      params: instParams,
    });
  }

  // 4. Track Mixer
  {
    const devId = 'mixer';
    const mixerParams = markParams(devId, [
      { id: 'track:volume', label: 'Track Volume', bipolar: true, min: -100, max: 100, unit: '%' },
      { id: 'track:relativeTrimDb', label: 'Relative Trim', bipolar: true, min: -12, max: 12, unit: 'dB' },
      { id: 'track:inputGainDb', label: 'Input Trim', bipolar: true, min: -24, max: 24, unit: 'dB' },
      { id: 'track:pan', label: 'Pan', bipolar: true, min: -100, max: 100, unit: '%' },
      { id: 'track:panLeft', label: 'Split Pan L', bipolar: true, min: -100, max: 100, unit: '%' },
      { id: 'track:panRight', label: 'Split Pan R', bipolar: true, min: -100, max: 100, unit: '%' },
      { id: 'track:stereoSeparation', label: 'Stereo Separation', bipolar: true, min: -100, max: 100, unit: '%' },
      { id: 'fx:filterCutoff', label: 'Filter Cutoff', bipolar: true, min: -100, max: 100, unit: '%' },
      { id: 'fx:resonance', label: 'Resonance', bipolar: true, min: -100, max: 100, unit: '%' },
      { id: 'fx:drive', label: 'Drive', bipolar: true, min: -100, max: 100, unit: '%' },
      { id: 'send:A', label: 'Send A (Reverb)', bipolar: true, min: -100, max: 100, unit: '%' },
      { id: 'send:B', label: 'Send B (Delay)', bipolar: true, min: -100, max: 100, unit: '%' },
    ]);
    devices.push({
      id: devId,
      category: 'mixer',
      label: 'Track Mixer',
      hasActiveEnvelope: mixerParams.some((p) => p.hasActiveEnvelope),
      params: mixerParams,
    });
  }

  // 5. Loaded Insert Effects (Master FX Rack cards & VST Plugins)
  const fxCards = flattenMasterFxCards(track?.masterFxChain);
  for (const card of fxCards) {
    const devId = `fx:${card.instanceId}`;
    const catalogItem = MASTER_FX_CATALOG.find((c) => c.id === card.effectId);
    const rawFxParams: Array<Omit<ClipEnvelopeParamOption, 'hasActiveEnvelope'>> = [
      { id: `${devId}:mix`, label: 'Dry / Wet Mix', bipolar: true, min: -100, max: 100, unit: '%' },
      ...(catalogItem?.numericParams || []).map((np) => ({
        id: `${devId}:${np.key}`,
        label: np.label,
        bipolar: true,
        min: -100,
        max: 100,
        unit: '%',
      })),
    ];
    const marked = markParams(devId, rawFxParams);
    devices.push({
      id: devId,
      category: 'fx',
      label: `FX · ${card.name}`,
      hasActiveEnvelope: marked.some((p) => p.hasActiveEnvelope),
      params: marked,
    });
  }

  if (track?.vstPlugins) {
    for (const vst of track.vstPlugins) {
      const devId = `vst:${vst.instanceId}`;
      const paramKeys = Object.keys(vst.parameters || {});
      const rawVstParams: Array<Omit<ClipEnvelopeParamOption, 'hasActiveEnvelope'>> = [
        { id: `${devId}:mix`, label: 'Mix', bipolar: true, min: -100, max: 100, unit: '%' },
        ...paramKeys.slice(0, 8).map((k) => ({
          id: `${devId}:${k}`,
          label: k,
          bipolar: true,
          min: -100,
          max: 100,
          unit: '%',
        })),
      ];
      const marked = markParams(devId, rawVstParams);
      devices.push({
        id: devId,
        category: 'fx',
        label: `VST · ${vst.name}`,
        hasActiveEnvelope: marked.some((p) => p.hasActiveEnvelope),
        params: marked,
      });
    }
  }

  return devices;
}

/**
 * Polyrhythmic Envelope Loop Brace Modulo Wrapper:
 * Repeats an independent envelope loop (e.g. 3/4 = 3 beats inside a 16-beat clip) seamlessly.
 */
export function wrapBeatIntoEnvelopeLoop(
  beat: number,
  loopStartBeat: number,
  loopEndBeat: number,
  loopEnabled: boolean
): number {
  const safeBeat = Math.max(0, Number.isFinite(beat) ? beat : 0);
  if (!loopEnabled) return safeBeat;
  const start = Math.max(0, loopStartBeat);
  const len = loopEndBeat - start;
  if (len <= 0.01) return safeBeat;
  if (safeBeat < start) return safeBeat;
  const offset = safeBeat - start;
  const wrapped = ((offset % len) + len) % len;
  return start + wrapped;
}

/**
 * Evaluates a ClipEnvelopeLane at a clip-local beat (respecting polyrhythmic loop wrapping).
 */
export function evaluateClipEnvelopeAtBeat(
  lane: ClipEnvelopeLane | undefined,
  beat: number
): { norm: number; relativePct: number; hasPoints: boolean } {
  if (!lane || !lane.enabled || !lane.points || lane.points.length === 0) {
    const neutral = lane?.bipolar === false ? 0 : 0.5;
    return {
      norm: neutral,
      relativePct: lane?.bipolar === false ? 0 : 0,
      hasPoints: false,
    };
  }

  const queryBeat = wrapBeatIntoEnvelopeLoop(
    beat,
    lane.loopStartBeat,
    lane.loopEndBeat,
    lane.loopEnabled
  );
  const sorted = [...lane.points].sort((a, b) => a.beat - b.beat);

  let val: number;
  if (queryBeat <= sorted[0].beat) {
    val = sorted[0].value;
  } else if (queryBeat >= sorted[sorted.length - 1].beat) {
    val = sorted[sorted.length - 1].value;
  } else {
    val = sorted[sorted.length - 1].value;
    for (let i = 0; i < sorted.length - 1; i++) {
      const p0 = sorted[i];
      const p1 = sorted[i + 1];
      if (queryBeat >= p0.beat && queryBeat <= p1.beat) {
        const span = p1.beat - p0.beat;
        if (span <= 1e-6) {
          val = p1.value;
        } else {
          const t = (queryBeat - p0.beat) / span;
          val = interpolateAutomationSegment(p0.value, p1.value, t, p0.curve, p0.tension);
        }
        break;
      }
    }
  }

  const clamped = clamp01(val);
  return {
    norm: clamped,
    relativePct: normToRelativeOffsetPct(clamped),
    hasPoints: true,
  };
}

/**
 * Builds or updates a ClipEnvelopeLane inside an array immutably.
 */
export function upsertClipEnvelopeLane(
  envelopes: ReadonlyArray<ClipEnvelopeLane>,
  nextLane: ClipEnvelopeLane
): ClipEnvelopeLane[] {
  const idx = envelopes.findIndex(
    (l) => l.deviceId === nextLane.deviceId && l.paramId === nextLane.paramId
  );
  if (idx === -1) return [...envelopes, nextLane];
  return envelopes.map((l, i) => (i === idx ? nextLane : l));
}

export function createEmptyClipEnvelopeLane(params: {
  mode: 'clip_modulation' | 'midi_cc_pitch';
  device: ClipEnvelopeDeviceOption;
  param: ClipEnvelopeParamOption;
  clipDurationBeats: number;
}): ClipEnvelopeLane {
  const dur = Math.max(1, params.clipDurationBeats);
  return {
    id: `cenv_${params.device.id}_${params.param.id}`,
    mode: params.mode,
    deviceId: params.device.id,
    deviceCategory: params.device.category,
    deviceLabel: params.device.label,
    paramId: params.param.id,
    paramLabel: params.param.label,
    bipolar: params.param.bipolar,
    unit: params.param.unit,
    min: params.param.min,
    max: params.param.max,
    loopEnabled: false,
    loopStartBeat: 0,
    loopEndBeat: dur,
    enabled: true,
    points: [],
  };
}

/**
 * 1-Click Rhythmic Shape Stamp Generator across [startBeat .. endBeat] synced to gridDivision.
 */
export function generateClipEnvelopeStamp(params: {
  startBeat: number;
  endBeat: number;
  shape: ClipEnvelopeStampShape;
  gridDivision: ClipEnvelopeGridDivision;
  bipolar: boolean;
  depthPct?: number; // 0..100 (default 85)
  seed?: number;
}): AutomationPoint[] {
  const start = Math.max(0, params.startBeat);
  const end = Math.max(start + 0.25, params.endBeat);
  const stepBeats = gridDivisionToBeats(params.gridDivision);
  const cycleBeats = Math.max(stepBeats * 2, stepBeats * 4);
  const depth = Math.max(0.05, Math.min(1, (params.depthPct ?? 85) / 100));
  const center = params.bipolar ? 0.5 : 0.5;
  const amp = params.bipolar ? 0.45 * depth : 0.45 * depth;

  const stampIdBase = `st_${Date.now().toString(36)}`;
  const points: AutomationPoint[] = [];

  if (params.shape === 'sine') {
    const subStep = Math.max(0.125, stepBeats / 2);
    let idx = 0;
    for (let b = start; b <= end + 1e-4; b += subStep) {
      const clampedBeat = Number(Math.min(end, b).toFixed(4));
      const phase = ((clampedBeat - start) / cycleBeats) * Math.PI * 2;
      const val = clamp01(center + Math.sin(phase) * amp);
      points.push({
        id: `${stampIdBase}_${idx++}`,
        beat: clampedBeat,
        value: val,
        curve: 'scurve',
        tension: 0,
      });
    }
    return points;
  }

  if (params.shape === 'triangle') {
    const half = cycleBeats / 2;
    let idx = 0;
    for (let b = start; b <= end + 1e-4; b += half) {
      const clampedBeat = Number(Math.min(end, b).toFixed(4));
      const cyclePos = Math.round((clampedBeat - start) / half) % 2;
      const val = clamp01(cyclePos === 0 ? center - amp : center + amp);
      points.push({
        id: `${stampIdBase}_${idx++}`,
        beat: clampedBeat,
        value: val,
        curve: 'linear',
        tension: 0,
      });
    }
    return points;
  }

  if (params.shape === 'saw_up' || params.shape === 'saw_down') {
    const isUp = params.shape === 'saw_up';
    let idx = 0;
    for (let b = start; b < end - 1e-4; b += cycleBeats) {
      const b0 = Number(b.toFixed(4));
      const b1 = Number(Math.min(end, b + cycleBeats - 0.015).toFixed(4));
      points.push({
        id: `${stampIdBase}_${idx++}`,
        beat: b0,
        value: clamp01(isUp ? center - amp : center + amp),
        curve: 'linear',
        tension: 0,
      });
      if (b1 > b0 + 0.01) {
        points.push({
          id: `${stampIdBase}_${idx++}`,
          beat: b1,
          value: clamp01(isUp ? center + amp : center - amp),
          curve: 'step',
          tension: 0,
        });
      }
    }
    return points;
  }

  if (params.shape === 'square') {
    const half = stepBeats;
    let idx = 0;
    for (let b = start; b <= end + 1e-4; b += half) {
      const clampedBeat = Number(Math.min(end, b).toFixed(4));
      const stepIdx = Math.round((clampedBeat - start) / half);
      const val = clamp01(stepIdx % 2 === 0 ? center + amp : center - amp);
      points.push({
        id: `${stampIdBase}_${idx++}`,
        beat: clampedBeat,
        value: val,
        curve: 'step',
        tension: 0,
      });
    }
    return points;
  }

  // 'random' stepped waveform (deterministic LCG if seed provided)
  let rngState = (params.seed ?? 1337) >>> 0;
  const nextRand = () => {
    rngState = (1664525 * rngState + 1013904223) >>> 0;
    return rngState / 4294967296;
  };
  let idx = 0;
  for (let b = start; b <= end + 1e-4; b += stepBeats) {
    const clampedBeat = Number(Math.min(end, b).toFixed(4));
    const r = (nextRand() * 2 - 1) * amp;
    points.push({
      id: `${stampIdBase}_${idx++}`,
      beat: clampedBeat,
      value: clamp01(center + r),
      curve: 'step',
      tension: 0,
    });
  }
  return points;
}

export function applyStampToClipEnvelopeLane(
  lane: ClipEnvelopeLane,
  stampedPoints: ReadonlyArray<AutomationPoint>,
  rangeStartBeat: number,
  rangeEndBeat: number
): ClipEnvelopeLane {
  const kept = lane.points.filter(
    (p) => p.beat < rangeStartBeat - 1e-4 || p.beat > rangeEndBeat + 1e-4
  );
  let merged = [...kept];
  for (const pt of stampedPoints) {
    merged = upsertAutomationPoint(merged, pt, 0.015);
  }
  return {
    ...lane,
    enabled: true,
    points: merged.sort((a, b) => a.beat - b.beat),
  };
}

/**
 * Compiles freehand pencil drag points into clean quantized/decimated breakpoints.
 */
export function compilePencilStrokeToEnvelopePoints(params: {
  existingPoints: ReadonlyArray<AutomationPoint>;
  strokeSamples: ReadonlyArray<{ beat: number; value: number }>;
  gridDivision: ClipEnvelopeGridDivision;
  curve?: AutomationCurveType;
}): AutomationPoint[] {
  if (params.strokeSamples.length === 0) return [...params.existingPoints];
  const minBeat = Math.min(...params.strokeSamples.map((s) => s.beat));
  const maxBeat = Math.max(...params.strokeSamples.map((s) => s.beat));
  const kept = params.existingPoints.filter(
    (p) => p.beat < minBeat - 0.02 || p.beat > maxBeat + 0.02
  );
  const step = Math.max(0.0625, gridDivisionToBeats(params.gridDivision) * 0.5);
  const bucketMap = new Map<number, number>();
  for (const s of params.strokeSamples) {
    const q = Number((Math.round(Math.max(0, s.beat) / step) * step).toFixed(4));
    bucketMap.set(q, clamp01(s.value));
  }
  const stamp = Date.now().toString(36);
  const additions: AutomationPoint[] = Array.from(bucketMap.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([beat, value], idx) => ({
      id: `pen_${stamp}_${idx}`,
      beat,
      value,
      curve: params.curve || 'linear',
      tension: 0,
    }));
  return [...kept, ...additions].sort((a, b) => a.beat - b.beat);
}

/**
 * Computes exact midpoint (beat, value) along a curve segment for rendering & dragging Tension handles.
 */
export function computeEnvelopeSegmentMidpoint(
  p0: AutomationPoint,
  p1: AutomationPoint
): { beat: number; value: number } {
  const midBeat = (p0.beat + p1.beat) / 2;
  const midVal = interpolateAutomationSegment(p0.value, p1.value, 0.5, p0.curve, p0.tension);
  return { beat: midBeat, value: clamp01(midVal) };
}

/**
 * Updates tension on segment `segmentIndex` (between points[segmentIndex] and points[segmentIndex+1]).
 */
export function updateEnvelopeSegmentTension(
  points: ReadonlyArray<AutomationPoint>,
  segmentIndex: number,
  nextTensionRaw: number
): AutomationPoint[] {
  if (segmentIndex < 0 || segmentIndex >= points.length - 1) return [...points];
  const nextTension = Math.max(-1, Math.min(1, Number(nextTensionRaw.toFixed(3))));
  return points.map((p, idx) => (idx === segmentIndex ? { ...p, tension: nextTension } : p));
}

/**
 * Computes polyrhythmic repeat start beats inside [visStartBeat .. visEndBeat] for ghost rendering.
 */
export function computePolyrhythmicRepeatCycles(params: {
  loopStartBeat: number;
  loopEndBeat: number;
  visStartBeat: number;
  visEndBeat: number;
  maxBeat: number;
}): Array<{ cycleIndex: number; cycleStartBeat: number; cycleEndBeat: number }> {
  const { loopStartBeat, loopEndBeat, visStartBeat, visEndBeat, maxBeat } = params;
  const loopLen = loopEndBeat - loopStartBeat;
  if (loopLen <= 0.05) return [];
  const startIdx = Math.max(1, Math.floor((visStartBeat - loopStartBeat) / loopLen));
  const endIdx = Math.min(256, Math.ceil((Math.min(maxBeat, visEndBeat) - loopStartBeat) / loopLen));
  const out: Array<{ cycleIndex: number; cycleStartBeat: number; cycleEndBeat: number }> = [];
  for (let c = startIdx; c <= endIdx; c++) {
    const s = loopStartBeat + c * loopLen;
    if (s >= maxBeat) break;
    out.push({
      cycleIndex: c,
      cycleStartBeat: s,
      cycleEndBeat: Math.min(maxBeat, s + loopLen),
    });
  }
  return out;
}

/**
 * Viewport culling calculation for 60 FPS canvas drawing.
 */
export function computeVisibleEnvelopeBeatWindow(params: {
  scrollLeftPx: number;
  viewportWidthPx: number;
  pxPerBeat: number;
  totalBeats: number;
  marginBeats?: number;
}): { startBeat: number; endBeat: number } {
  const pxPerBeat = Math.max(1, params.pxPerBeat);
  const margin = params.marginBeats ?? 0.5;
  const startBeat = Math.max(0, params.scrollLeftPx / pxPerBeat - margin);
  const endBeat = Math.min(
    params.totalBeats,
    (params.scrollLeftPx + Math.max(100, params.viewportWidthPx)) / pxPerBeat + margin
  );
  return { startBeat, endBeat };
}

// ============================================================================
// MPE PER-NOTE EXPRESSION ENGINE (Pitch Glide ±24st, Slide CC74, Pressure)
// ============================================================================

export function snapSemitoneValue(rawSt: number, snapEnabled: boolean): number {
  const clamped = Math.max(-24, Math.min(24, Number.isFinite(rawSt) ? rawSt : 0));
  return snapEnabled ? Math.round(clamped) : Number(clamped.toFixed(2));
}

export function getNoteMpePoints(
  note: MidiNote,
  subLane: ClipEnvelopeMpeSubLane
): MidiNoteMpePoint[] {
  if (!note.mpe) return [];
  if (subLane === 'pitch') return note.mpe.pitchGlidePoints || [];
  if (subLane === 'slide') return note.mpe.slidePoints || [];
  return note.mpe.pressurePoints || [];
}

export function evaluateNoteMpeAtRelBeat(
  note: MidiNote,
  subLane: ClipEnvelopeMpeSubLane,
  relBeat: number
): number {
  const defaultVal = subLane === 'pitch' ? 0 : subLane === 'slide' ? 0.5 : 0.65;
  const pts = getNoteMpePoints(note, subLane);
  if (!pts || pts.length === 0) return defaultVal;

  const sorted = [...pts].sort((a, b) => a.relBeat - b.relBeat);
  const safeRel = Math.max(0, Math.min(note.durationBeats, relBeat));
  if (safeRel <= sorted[0].relBeat) return sorted[0].value;
  if (safeRel >= sorted[sorted.length - 1].relBeat) return sorted[sorted.length - 1].value;

  for (let i = 0; i < sorted.length - 1; i++) {
    const p0 = sorted[i];
    const p1 = sorted[i + 1];
    if (safeRel >= p0.relBeat && safeRel <= p1.relBeat) {
      const span = p1.relBeat - p0.relBeat;
      if (span <= 1e-6) return p1.value;
      const t = (safeRel - p0.relBeat) / span;
      return interpolateAutomationSegment(p0.value, p1.value, t, p0.curve, p0.tension);
    }
  }
  return sorted[sorted.length - 1].value;
}

export function upsertNoteMpePoint(
  note: MidiNote,
  subLane: ClipEnvelopeMpeSubLane,
  point: MidiNoteMpePoint,
  snapSemitones: boolean = true
): MidiNote {
  const clampedRel = Math.max(0, Math.min(Math.max(0.05, note.durationBeats), point.relBeat));
  const safeValue =
    subLane === 'pitch' ? snapSemitoneValue(point.value, snapSemitones) : clamp01(point.value);

  const safePoint: MidiNoteMpePoint = {
    ...point,
    relBeat: Number(clampedRel.toFixed(4)),
    value: safeValue,
    tension: Math.max(-1, Math.min(1, point.tension || 0)),
  };

  const existing = getNoteMpePoints(note, subLane);
  const filtered = existing.filter(
    (p) => p.id !== safePoint.id && Math.abs(p.relBeat - safePoint.relBeat) > 0.025
  );
  const nextPoints = [...filtered, safePoint].sort((a, b) => a.relBeat - b.relBeat);

  const nextMpe = {
    ...(note.mpe || {}),
    snapSemitones,
    ...(subLane === 'pitch'
      ? { pitchGlidePoints: nextPoints }
      : subLane === 'slide'
      ? { slidePoints: nextPoints }
      : { pressurePoints: nextPoints }),
  };

  return {
    ...note,
    mpe: nextMpe,
  };
}

export function applyMpeGlidePresetToNote(
  note: MidiNote,
  preset: '808_glide_up' | '808_drop_oct' | 'vocal_scoop' | 'reset',
  snapSemitones: boolean = true
): MidiNote {
  const dur = Math.max(0.125, note.durationBeats);
  if (preset === 'reset') {
    return {
      ...note,
      mpe: {
        ...(note.mpe || {}),
        pitchGlidePoints: [],
      },
    };
  }

  let pts: MidiNoteMpePoint[] = [];
  const baseId = `mpe_${note.id}_${Date.now().toString(36)}`;
  if (preset === '808_glide_up') {
    pts = [
      { id: `${baseId}_0`, relBeat: 0, value: 0, curve: 'scurve', tension: 0.2 },
      { id: `${baseId}_1`, relBeat: Number((dur * 0.35).toFixed(4)), value: 0, curve: 'scurve', tension: 0.35 },
      { id: `${baseId}_2`, relBeat: Number((dur * 0.85).toFixed(4)), value: snapSemitoneValue(12, snapSemitones), curve: 'linear', tension: 0 },
    ];
  } else if (preset === '808_drop_oct') {
    pts = [
      { id: `${baseId}_0`, relBeat: 0, value: snapSemitoneValue(12, snapSemitones), curve: 'exp', tension: 0.25 },
      { id: `${baseId}_1`, relBeat: Number((dur * 0.55).toFixed(4)), value: 0, curve: 'scurve', tension: 0 },
      { id: `${baseId}_2`, relBeat: Number(dur.toFixed(4)), value: snapSemitoneValue(-12, snapSemitones), curve: 'linear', tension: 0 },
    ];
  } else {
    // vocal_scoop
    pts = [
      { id: `${baseId}_0`, relBeat: 0, value: snapSemitoneValue(-5, snapSemitones), curve: 'scurve', tension: 0.4 },
      { id: `${baseId}_1`, relBeat: Number((dur * 0.28).toFixed(4)), value: 0, curve: 'linear', tension: 0 },
      { id: `${baseId}_2`, relBeat: Number(dur.toFixed(4)), value: 0, curve: 'linear', tension: 0 },
    ];
  }

  return {
    ...note,
    mpe: {
      ...(note.mpe || {}),
      snapSemitones,
      pitchGlidePoints: pts,
    },
  };
}
