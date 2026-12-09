/**
 * Pure Ableton-style on-track Automation Overlay resolution & editing helpers.
 */

import type { AutomationLane, Track } from '../types/daw';
import { createDefaultAutomationLane, normalizeAutomationValue } from './automationEngine';

export interface OverlayParamCandidate {
  paramId: string;
  paramLabel: string;
  min: number;
  max: number;
  defaultValue: number;
  unit?: string;
}

export function getOverlayParamCandidates(track?: { volume?: number; pan?: number; fx?: Track['fx']; relativeTrimDb?: number; stereoSeparation?: number; inputGainDb?: number }): OverlayParamCandidate[] {
  return [
    {
      paramId: 'track:volume',
      paramLabel: 'Volume',
      min: 0,
      max: 1.2,
      defaultValue: track?.volume ?? 0.85,
      unit: '%',
    },
    {
      paramId: 'track:relativeTrimDb',
      paramLabel: 'Relative Trim',
      min: -12,
      max: 12,
      defaultValue: track?.relativeTrimDb ?? 0,
      unit: 'dB',
    },
    {
      paramId: 'track:pan',
      paramLabel: 'Pan',
      min: -1,
      max: 1,
      defaultValue: track?.pan ?? 0,
      unit: '',
    },
    {
      paramId: 'track:stereoSeparation',
      paramLabel: 'Stereo Sep',
      min: -1,
      max: 1,
      defaultValue: track?.stereoSeparation ?? 0,
      unit: '%',
    },
    {
      paramId: 'track:inputGainDb',
      paramLabel: 'Input Trim',
      min: -24,
      max: 24,
      defaultValue: track?.inputGainDb ?? 0,
      unit: 'dB',
    },
    {
      paramId: 'fx:filterCutoff',
      paramLabel: 'Filter Cutoff',
      min: 80,
      max: 18000,
      defaultValue: track?.fx?.filterCutoff ?? 16000,
      unit: 'Hz',
    },
    {
      paramId: 'fx:reverbMix',
      paramLabel: 'Reverb Mix',
      min: 0,
      max: 1,
      defaultValue: track?.fx?.reverbMix ?? 0,
      unit: '%',
    },
    {
      paramId: 'fx:drive',
      paramLabel: 'Drive',
      min: 0,
      max: 1,
      defaultValue: track?.fx?.drive ?? 0,
      unit: '%',
    },
  ];
}

export function resolveTrackOverlayAutomationLane(params: {
  trackId: string;
  trackColor?: string;
  lanes?: AutomationLane[];
  selectedParamId?: string | null;
  focusedParamId?: string | null;
  volume?: number;
  pan?: number;
  fx?: Track['fx'];
  isMaster?: boolean;
}): {
  lane: AutomationLane;
  isVirtual: boolean;
} {
  const {
    trackId,
    trackColor = '#57d99f',
    lanes = [],
    selectedParamId,
    focusedParamId,
    volume = 0.85,
    pan = 0,
    fx,
    isMaster = trackId === 'master',
  } = params;

  const fallbackParam = isMaster ? 'master:volume' : 'track:volume';
  const targetParamId = focusedParamId || selectedParamId || lanes[0]?.paramId || fallbackParam;
  const existing = lanes.find((l) => l.paramId === targetParamId);
  if (existing) {
    return { lane: existing, isVirtual: false };
  }

  const candidate = isMaster && targetParamId === 'master:volume'
    ? {
        paramId: 'master:volume',
        paramLabel: 'Master Vol',
        min: 0,
        max: 1.2,
        defaultValue: volume,
        unit: '%',
      }
    : isMaster && targetParamId.startsWith('uknob:')
    ? {
        paramId: targetParamId,
        paramLabel: targetParamId.replace(/^uknob:/, 'Knob '),
        min: 0,
        max: 1,
        defaultValue: 0.5,
        unit: '%',
      }
    : getOverlayParamCandidates({
        volume,
        pan,
        fx: fx || { filterCutoff: 16000, reverbMix: 0 },
      }).find((c) => c.paramId === targetParamId) ||
      (isMaster
        ? {
            paramId: 'master:volume',
            paramLabel: 'Master Vol',
            min: 0,
            max: 1.2,
            defaultValue: volume,
            unit: '%',
          }
        : {
            paramId: 'track:volume',
            paramLabel: 'Volume',
            min: 0,
            max: 1.2,
            defaultValue: volume,
            unit: '%',
          });

  const virtualLane = createDefaultAutomationLane(
    trackId,
    candidate.paramId,
    candidate.paramLabel,
    trackColor,
    candidate.min,
    candidate.max,
    candidate.defaultValue,
    candidate.unit
  );

  // Anchor virtual line smoothly across the timeline at current parameter value
  const normVal = normalizeAutomationValue(virtualLane, candidate.defaultValue);
  if (virtualLane.points.length > 0) {
    virtualLane.points = [
      { ...virtualLane.points[0], beat: 0, value: normVal },
    ];
  }

  return { lane: virtualLane, isVirtual: true };
}

/**
 * Inserts or updates an automation lane in a track's automationLanes list (materializing virtual lanes cleanly).
 */
export function commitOverlayAutomationLane(
  existingLanes: ReadonlyArray<AutomationLane> | undefined,
  updatedLane: AutomationLane
): AutomationLane[] {
  const list = [...(existingLanes || [])];
  const idx = list.findIndex(
    (l) => l.id === updatedLane.id || l.paramId === updatedLane.paramId
  );
  if (idx >= 0) {
    list[idx] = updatedLane;
    return list;
  }
  return [...list, updatedLane];
}
