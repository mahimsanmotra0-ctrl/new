/**
 * AbleMini Pi Audio OS - Automatic Plugin Delay Compensation (PDC) Graph
 * Mirrors `crates/plugin-host/src/pdc.rs` for sample-aligned tracks, group buses,
 * return buses, sidechain taps, and master bus.
 */

import type { ProjectState, Track, VstPluginInstance } from '../types/daw';

export interface PdcNodeInput {
  id: string;
  kind: 'track' | 'group' | 'return' | 'master';
  targetBusId: string | null;
  pluginLatencySamples: number;
  sidechainSources: string[];
}

export interface PdcNodeCompensation {
  id: string;
  intrinsicLatencySamples: number;
  pathLatencySamples: number;
  outputDelaySamples: number;
  sidechainDelays: Record<string, number>;
}

export interface PdcGraphResult {
  totalMasterLatencySamples: number;
  nodes: Record<string, PdcNodeCompensation>;
}

export function getPluginLatencySamples(inst: VstPluginInstance): number {
  if (!inst.enabled || inst.bypassed || inst.crashed || inst.isMissing) {
    return 0;
  }
  return Math.max(0, Math.round(inst.latencySamples ?? 0));
}

export function getTrackPluginLatencySamples(track: Track): number {
  let total = 0;
  if (track.activeVstInstrument) {
    total += getPluginLatencySamples(track.activeVstInstrument);
  }
  if (track.vstPlugins && track.vstPlugins.length > 0) {
    for (const fx of track.vstPlugins) {
      total += getPluginLatencySamples(fx);
    }
  }
  return total;
}

export function solvePdcGraph(inputs: PdcNodeInput[]): PdcGraphResult {
  const byId = new Map<string, PdcNodeInput>();
  for (const node of inputs) {
    byId.set(node.id, node);
  }

  const subtreeLatency = new Map<string, number>();
  for (const node of inputs) {
    subtreeLatency.set(node.id, Math.max(0, node.pluginLatencySamples));
  }

  const maxIters = Math.max(1, inputs.length);
  for (let iter = 0; iter < maxIters; iter++) {
    let changed = false;
    for (const node of inputs) {
      if (!node.targetBusId) continue;
      const target = byId.get(node.targetBusId);
      if (!target) continue;
      const childLat = subtreeLatency.get(node.id) ?? 0;
      const candidate = childLat + Math.max(0, target.pluginLatencySamples);
      const prev = subtreeLatency.get(target.id) ?? 0;
      if (candidate > prev) {
        subtreeLatency.set(target.id, candidate);
        changed = true;
      }
    }
    if (!changed) break;
  }

  const maxChildAtBus = new Map<string, number>();
  for (const node of inputs) {
    if (!node.targetBusId) continue;
    const lat = subtreeLatency.get(node.id) ?? 0;
    const prev = maxChildAtBus.get(node.targetBusId) ?? 0;
    if (lat > prev) {
      maxChildAtBus.set(node.targetBusId, lat);
    }
  }

  const masterNode = inputs.find((n) => n.kind === 'master');
  let totalMasterLatencySamples = 0;
  if (masterNode) {
    totalMasterLatencySamples = subtreeLatency.get(masterNode.id) ?? 0;
  } else {
    for (const val of subtreeLatency.values()) {
      if (val > totalMasterLatencySamples) totalMasterLatencySamples = val;
    }
  }

  const nodes: Record<string, PdcNodeCompensation> = {};
  for (const node of inputs) {
    const ownLat = Math.max(0, node.pluginLatencySamples);
    const subLat = subtreeLatency.get(node.id) ?? ownLat;
    const outputDelaySamples = node.targetBusId
      ? Math.max(0, (maxChildAtBus.get(node.targetBusId) ?? subLat) - subLat)
      : 0;

    const sidechainDelays: Record<string, number> = {};
    for (const scId of node.sidechainSources) {
      const scLat = subtreeLatency.get(scId) ?? 0;
      const nodeInputLat = Math.max(0, subLat - ownLat);
      sidechainDelays[scId] = Math.max(0, nodeInputLat - scLat);
    }

    nodes[node.id] = {
      id: node.id,
      intrinsicLatencySamples: ownLat,
      pathLatencySamples: subLat,
      outputDelaySamples,
      sidechainDelays,
    };
  }

  return {
    totalMasterLatencySamples,
    nodes,
  };
}

export function computeProjectPdc(
  project: Pick<ProjectState, 'tracks'>,
  masterPlugins: VstPluginInstance[] = []
): PdcGraphResult {
  const inputs: PdcNodeInput[] = project.tracks.map((track) => {
    const sidechainSources: string[] = [];
    for (const fx of track.vstPlugins ?? []) {
      if (fx.enabled && !fx.bypassed && fx.sidechainSourceId && fx.sidechainSourceId !== 'none') {
        sidechainSources.push(fx.sidechainSourceId);
      }
    }
    return {
      id: track.id,
      kind: track.type === 'group' || track.isGroup ? 'group' : track.type === 'return' ? 'return' : 'track',
      targetBusId: track.groupId ? track.groupId : 'master',
      pluginLatencySamples: getTrackPluginLatencySamples(track),
      sidechainSources,
    };
  });

  const masterLatency = masterPlugins.reduce((sum, p) => sum + getPluginLatencySamples(p), 0);
  inputs.push({
    id: 'master',
    kind: 'master',
    targetBusId: null,
    pluginLatencySamples: masterLatency,
    sidechainSources: [],
  });

  return solvePdcGraph(inputs);
}

export function formatLatencyMs(samples: number, sampleRate = 48000): string {
  if (!samples || samples <= 0) return '0.0 ms';
  const ms = (samples / Math.max(8000, sampleRate)) * 1000;
  return `${ms.toFixed(1)} ms`;
}

/**
 * Serializes a plugin instance into `.vstpreset` / `.clap-preset` JSON+Base64 payload.
 */
export function serializePluginPresetBlob(instance: VstPluginInstance): string {
  const payload = {
    schema: 'ablemini-plugin-preset-v1',
    pluginId: instance.pluginId,
    name: instance.name,
    format: instance.format || 'VST3',
    mix: instance.mix,
    wetDry: instance.wetDry ?? Math.round((instance.mix ?? 1) * 100),
    parameters: instance.parameters,
    stateBlobBase64: instance.stateBlobBase64 || null,
  };
  return JSON.stringify(payload, null, 2);
}

export function parsePluginPresetBlob(
  rawText: string
): Partial<Pick<VstPluginInstance, 'parameters' | 'mix' | 'wetDry' | 'stateBlobBase64'>> | null {
  try {
    const parsed = JSON.parse(rawText);
    if (parsed && typeof parsed === 'object') {
      return {
        parameters: parsed.parameters && typeof parsed.parameters === 'object' ? parsed.parameters : undefined,
        mix: typeof parsed.mix === 'number' ? parsed.mix : undefined,
        wetDry: typeof parsed.wetDry === 'number' ? parsed.wetDry : undefined,
        stateBlobBase64: typeof parsed.stateBlobBase64 === 'string' ? parsed.stateBlobBase64 : undefined,
      };
    }
  } catch {
    // Non-JSON raw binary base64 fallback
    if (rawText.trim().length > 0) {
      return { stateBlobBase64: rawText.trim() };
    }
  }
  return null;
}
