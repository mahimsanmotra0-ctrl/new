/**
 * Pure AbleConsole Pro Mixer Engine Logic
 * - FL Studio Routing Actions & Cycle / Feedback Loop Guard
 * - VCA Group Multiplicative Scaling & Relative Trim Math
 * - Split Stereo L/R Panning & A/B DJ Crossfader Curves
 * - Pre/Post-Fader FX Stack Reordering, Track Copy & Channel Strip Presets
 * - Mixer Snapshots (with Isolate/Safe pins), Bus/VCA Spill & Sequential Ctrl+Shift+L Routing
 */

import type {
  ChannelConsoleEqState,
  ChannelStripPreset,
  CrossfaderAssign,
  MasterFxCardNode,
  MasterFxChainNode,
  MixerSnapshot,
  MixerSnapshotTrackState,
  ProjectState,
  Track,
  TrackSendConfig,
  VcaGroup,
} from '../types/daw';
import { createMasterFxCard } from './masterFxRack';
import { isDescendantOfGroup, isGroupTrack, isReturnTrack } from './trackGrouping';

export type FlRoutingAction =
  | 'toggle'
  | 'route_parallel'
  | 'route_only'
  | 'sidechain'
  | 'sidechain_only'
  | 'disconnect';

export function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

export function dbToLinearSafe(db: number): number {
  if (!Number.isFinite(db)) return 1;
  return Math.pow(10, clamp(db, -60, 24) / 20);
}

/**
 * Checks whether creating a send or primary output link from `sourceId -> targetId`
 * would introduce an audio feedback loop (`A -> B -> ... -> A`).
 */
export function wouldCreateRoutingCycle(
  tracks: ReadonlyArray<Track>,
  sourceId: string,
  targetId: string
): boolean {
  if (!sourceId || !targetId || targetId === 'master' || targetId === 'none') return false;
  if (sourceId === targetId) return true;

  const adj = new Map<string, string[]>();
  for (const t of tracks) {
    const outs: string[] = [];
    if (t.outputTargetId && t.outputTargetId !== 'master' && t.outputTargetId !== 'none') {
      outs.push(t.outputTargetId);
    } else if (t.groupId && (!t.outputTargetId || t.outputTargetId === 'master')) {
      outs.push(t.groupId);
    }
    if (t.sends) {
      for (const [destId, cfg] of Object.entries(t.sends)) {
        if (cfg && !cfg.isSidechain && cfg.level > 0.001) {
          outs.push(destId);
        }
      }
    }
    adj.set(t.id, outs);
  }

  // BFS from targetId to see if it can reach sourceId
  const queue: string[] = [targetId];
  const visited = new Set<string>([targetId]);
  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur === sourceId) return true;
    const neighbors = adj.get(cur) || [];
    for (const nextId of neighbors) {
      if (nextId === sourceId) return true;
      if (!visited.has(nextId)) {
        visited.add(nextId);
        queue.push(nextId);
      }
    }
  }
  return false;
}

/**
 * Applies FL Studio bottom-jack routing actions cleanly with cycle guard.
 */
export function applyFlRoutingAction(
  tracks: ReadonlyArray<Track>,
  sourceId: string,
  targetId: string,
  action: FlRoutingAction
): { tracks: Track[]; blockedCycle: boolean; warning?: string } {
  const source = tracks.find((t) => t.id === sourceId);
  if (!source) {
    return { tracks: [...tracks], blockedCycle: false };
  }

  if (sourceId === targetId && action !== 'disconnect') {
    return {
      tracks: [...tracks],
      blockedCycle: true,
      warning: 'Cannot route a channel directly into itself.',
    };
  }

  if (
    action !== 'disconnect' &&
    action !== 'sidechain' &&
    action !== 'sidechain_only' &&
    targetId !== 'master' &&
    wouldCreateRoutingCycle(tracks, sourceId, targetId)
  ) {
    const targetName = tracks.find((t) => t.id === targetId)?.name || 'Target';
    return {
      tracks: [...tracks],
      blockedCycle: true,
      warning: `Feedback loop prevented: ${targetName} already routes back into ${source.name}.`,
    };
  }

  const nextTracks = tracks.map((t) => {
    if (t.id !== sourceId) return t;
    const prevSends: Record<string, TrackSendConfig> = { ...(t.sends || {}) };

    if (action === 'disconnect') {
      delete prevSends[targetId];
      const nextOut = t.outputTargetId === targetId || t.outputTargetId === 'none' ? 'master' : t.outputTargetId;
      return { ...t, sends: prevSends, outputTargetId: nextOut };
    }

    if (action === 'toggle') {
      const existingSend = prevSends[targetId];
      const isDirectPrimary =
        targetId !== 'master' && (t.outputTargetId === targetId || (!t.outputTargetId && t.groupId === targetId));
      if (isDirectPrimary) {
        return { ...t, outputTargetId: 'master' };
      }
      if (existingSend && !existingSend.isSidechain && existingSend.level > 0.001) {
        delete prevSends[targetId];
      } else {
        prevSends[targetId] = {
          level: 1.0,
          preFader: existingSend?.preFader ?? false,
          isSidechain: false,
        };
      }
      const nextOut = t.outputTargetId === 'none' ? 'master' : t.outputTargetId;
      return { ...t, sends: prevSends, outputTargetId: nextOut };
    }

    if (action === 'route_parallel') {
      if (targetId === 'master') {
        return { ...t, outputTargetId: 'master' };
      }
      prevSends[targetId] = {
        level: 1.0,
        preFader: prevSends[targetId]?.preFader ?? false,
        isSidechain: false,
      };
      const nextOut = t.outputTargetId === 'none' ? 'master' : t.outputTargetId;
      return { ...t, sends: prevSends, outputTargetId: nextOut };
    }

    if (action === 'route_only') {
      // Remove all non-sidechain sends cleanly and route primary output exclusively to target
      const cleanedSends: Record<string, TrackSendConfig> = {};
      for (const [k, v] of Object.entries(prevSends)) {
        if (v.isSidechain && k !== targetId) {
          cleanedSends[k] = v;
        }
      }
      return {
        ...t,
        outputTargetId: targetId,
        sends: cleanedSends,
      };
    }

    if (action === 'sidechain') {
      if (targetId === 'master') {
        return t;
      }
      prevSends[targetId] = {
        level: 0,
        preFader: false,
        isSidechain: true,
      };
      return { ...t, sends: prevSends };
    }

    // 'sidechain_only'
    const sidechainOnlySends: Record<string, TrackSendConfig> = {
      [targetId]: {
        level: 0,
        preFader: false,
        isSidechain: true,
      },
    };
    return {
      ...t,
      outputTargetId: 'none',
      sends: sidechainOnlySends,
    };
  });

  return { tracks: nextTracks, blockedCycle: false };
}

/**
 * Checks whether `sourceTrack` currently has an active link (direct output, parallel send, or sidechain) to `targetId`.
 */
export function getFlLinkStatus(
  sourceTrack: Track | undefined,
  targetId: string
): {
  connected: boolean;
  isPrimaryOut: boolean;
  isSidechain: boolean;
  level: number;
} {
  if (!sourceTrack || sourceTrack.id === targetId) {
    return { connected: false, isPrimaryOut: false, isSidechain: false, level: 0 };
  }
  const effectiveOut = sourceTrack.outputTargetId || sourceTrack.groupId || 'master';
  const isPrimaryOut = effectiveOut === targetId;
  const sendCfg = sourceTrack.sends?.[targetId];
  if (sendCfg?.isSidechain) {
    return { connected: true, isPrimaryOut: false, isSidechain: true, level: 0 };
  }
  if (sendCfg && sendCfg.level > 0.001) {
    return { connected: true, isPrimaryOut, isSidechain: false, level: clamp(sendCfg.level, 0, 1.25) };
  }
  if (isPrimaryOut) {
    return { connected: true, isPrimaryOut: true, isSidechain: false, level: 1.0 };
  }
  return { connected: false, isPrimaryOut: false, isSidechain: false, level: 0 };
}

/**
 * Equal-power DJ Crossfader gain multiplier for A / B / None assignments.
 */
export function computeCrossfaderTrackGain(
  assign: CrossfaderAssign | undefined,
  crossfaderPosition: number = 0
): number {
  if (!assign || assign === 'none') return 1;
  const pos = clamp(crossfaderPosition, -1, 1);
  // Map [-1..+1] -> [0..1]
  const norm = (pos + 1) * 0.5;
  if (assign === 'A') {
    // Full at -1 (norm=0), smoothly fades to 0 at +1 (norm=1)
    return Math.cos(norm * Math.PI * 0.5);
  }
  // 'B': 0 at -1 (norm=0), full at +1 (norm=1)
  return Math.sin(norm * Math.PI * 0.5);
}

/**
 * Resolves effective channel output gain combining channel fader, Relative Trim dB,
 * VCA Group multiplicative scaling (unless suspended), and Crossfader attenuation.
 */
export function resolveEffectiveTrackOutputGain(params: {
  track: Track;
  vcaGroups?: ReadonlyArray<VcaGroup>;
  vcaGroupsSuspended?: boolean;
  crossfaderPosition?: number;
  baseVolumeOverride?: number;
}): { gain: number; vcaMuted: boolean } {
  const { track, vcaGroups, vcaGroupsSuspended, crossfaderPosition = 0, baseVolumeOverride } = params;
  const baseVol = clamp(baseVolumeOverride ?? track.volume ?? 0.85, 0, 1.2);
  const trimMul = track.relativeTrimDb ? dbToLinearSafe(clamp(track.relativeTrimDb, -12, 12)) : 1;
  const xfMul = computeCrossfaderTrackGain(track.crossfaderAssign, crossfaderPosition);

  let vcaMul = 1;
  let vcaMuted = false;
  if (!vcaGroupsSuspended && track.vcaGroupId && vcaGroups && vcaGroups.length > 0) {
    const vca = vcaGroups.find((g) => g.id === track.vcaGroupId);
    if (vca) {
      if (vca.mute) vcaMuted = true;
      vcaMul = clamp(vca.volume, 0, 1.2);
    }
  }

  return {
    gain: vcaMuted ? 0 : clamp(baseVol * trimMul * vcaMul * xfMul, 0, 1.6),
    vcaMuted,
  };
}

/**
 * Computes 2x2 stereo routing matrix combining Phase Invert, Swap L/R, Stereo Separation,
 * and Balance vs Split L/R Panning.
 */
export function computeConsoleStereoMatrix(opts: {
  phaseInvert?: boolean;
  swapStereo?: boolean;
  stereoSeparation?: number;
  panMode?: 'balance' | 'split';
  panLeft?: number;
  panRight?: number;
}): { ll: number; lr: number; rl: number; rr: number } {
  const polarity = opts.phaseInvert ? -1 : 1;
  const sep = clamp(opts.stereoSeparation ?? 0, -1, 1);
  const w = sep < 0 ? 1 + sep : 1 + sep * 0.65;
  const same = ((1 + w) * 0.5) * polarity;
  const cross = ((1 - w) * 0.5) * polarity;

  let ll = opts.swapStereo ? cross : same;
  let lr = opts.swapStereo ? same : cross;
  let rl = opts.swapStereo ? same : cross;
  let rr = opts.swapStereo ? cross : same;

  if (opts.panMode === 'split') {
    const pL = clamp(opts.panLeft ?? -1, -1, 1);
    const pR = clamp(opts.panRight ?? 1, -1, 1);
    // Split pan distributes left source (0..1) across L/R buses & right source across L/R buses
    const lAngle = ((pL + 1) * 0.5) * (Math.PI * 0.5);
    const rAngle = ((pR + 1) * 0.5) * (Math.PI * 0.5);
    const lToL = Math.cos(lAngle);
    const lToR = Math.sin(lAngle);
    const rToL = Math.cos(rAngle);
    const rToR = Math.sin(rAngle);

    const nextLL = ll * lToL + rl * lToR;
    const nextLR = lr * lToL + rr * lToR;
    const nextRL = ll * rToL + rl * rToR;
    const nextRR = lr * rToL + rr * rToR;
    ll = nextLL;
    lr = nextLR;
    rl = nextRL;
    rr = nextRR;
  }

  return { ll, lr, rl, rr };
}

/**
 * Reorders an FX card slot within a track/master chain (supports Shift+Wheel or drag reorder).
 */
export function reorderFxChainSlot(
  chain: ReadonlyArray<MasterFxChainNode>,
  fromIdx: number,
  toIdx: number,
  postFaderStartIndex?: number
): { chain: MasterFxChainNode[]; postFaderStartIndex?: number } {
  if (
    fromIdx < 0 ||
    toIdx < 0 ||
    fromIdx >= chain.length ||
    toIdx >= chain.length ||
    fromIdx === toIdx
  ) {
    return { chain: [...chain], postFaderStartIndex };
  }

  const next = [...chain];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);

  let nextDiv = postFaderStartIndex;
  if (typeof postFaderStartIndex === 'number') {
    if (fromIdx < postFaderStartIndex && toIdx >= postFaderStartIndex) {
      nextDiv = Math.max(0, postFaderStartIndex - 1);
    } else if (fromIdx >= postFaderStartIndex && toIdx < postFaderStartIndex) {
      nextDiv = Math.min(next.length, postFaderStartIndex + 1);
    }
  }

  return { chain: next, postFaderStartIndex: nextDiv };
}

/**
 * Deep clones an FX card with a fresh instanceId when dragging an effect onto another channel strip.
 */
export function cloneFxCardForTrackCopy(card: MasterFxCardNode): MasterFxCardNode {
  const newId = `fx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  return {
    ...card,
    instanceId: newId,
    paramsA: { ...(card.paramsA || {}) },
    paramsB: { ...(card.paramsB || {}) },
    eqBandsA: card.eqBandsA ? card.eqBandsA.map((b) => ({ ...b })) : undefined,
    eqBandsB: card.eqBandsB ? card.eqBandsB.map((b) => ({ ...b })) : undefined,
    ableEqProA: card.ableEqProA
      ? {
          ...card.ableEqProA,
          bands: card.ableEqProA.bands.map((b) => ({ ...b })),
        }
      : undefined,
    ableEqProB: card.ableEqProB
      ? {
          ...card.ableEqProB,
          bands: card.ableEqProB.bands.map((b) => ({ ...b })),
        }
      : undefined,
  };
}

export function createDefaultConsoleEq(): ChannelConsoleEqState {
  return {
    enabled: false,
    hpfHz: 20,
    lowGainDb: 0,
    midFreqHz: 1100,
    midGainDb: 0,
    highGainDb: 0,
  };
}

export const FACTORY_CHANNEL_STRIP_PRESETS: ChannelStripPreset[] = [
  {
    id: 'preset_vocal_presence',
    name: 'Vocal Presence & Air',
    category: 'Vocals',
    inputGainDb: 1.5,
    stereoSeparation: 0.15,
    consoleEq: {
      enabled: true,
      hpfHz: 95,
      lowGainDb: -1.5,
      midFreqHz: 2800,
      midGainDb: 2.5,
      highGainDb: 3.0,
    },
    consoleCompDrive: 0.35,
    fx: {
      highpassHz: 95,
      lowShelfGainDb: -1.5,
      highShelfGainDb: 3.0,
      compression: 0.4,
    },
    masterFxChain: [
      createMasterFxCard('parametric_eq'),
      createMasterFxCard('dynamic_compressor'),
    ],
    postFaderFxStartIndex: 2,
  },
  {
    id: 'preset_drum_glue',
    name: 'Drum Bus Analog Glue',
    category: 'Drums',
    inputGainDb: 0.5,
    stereoSeparation: 0.1,
    consoleEq: {
      enabled: true,
      hpfHz: 32,
      lowGainDb: 2.0,
      midFreqHz: 420,
      midGainDb: -1.5,
      highGainDb: 1.8,
    },
    consoleCompDrive: 0.52,
    fx: {
      highpassHz: 32,
      lowShelfGainDb: 2.0,
      highShelfGainDb: 1.8,
      drive: 0.22,
      compression: 0.55,
    },
    masterFxChain: [
      createMasterFxCard('tape_saturator'),
      createMasterFxCard('dynamic_compressor'),
    ],
    postFaderFxStartIndex: 2,
  },
  {
    id: 'preset_tight_sub',
    name: 'Tight Mono Sub Control',
    category: 'Bass',
    inputGainDb: 0,
    stereoSeparation: -0.75,
    consoleEq: {
      enabled: true,
      hpfHz: 28,
      lowGainDb: 2.2,
      midFreqHz: 850,
      midGainDb: 1.2,
      highGainDb: -3.0,
    },
    consoleCompDrive: 0.4,
    fx: {
      highpassHz: 28,
      lowShelfGainDb: 2.2,
      highShelfGainDb: -3.0,
      drive: 0.25,
      compression: 0.45,
    },
    masterFxChain: [createMasterFxCard('multimode_distortion')],
    postFaderFxStartIndex: 1,
  },
  {
    id: 'preset_warm_mix',
    name: 'Warm Console Strip',
    category: 'Mix',
    inputGainDb: 0,
    stereoSeparation: 0.08,
    consoleEq: {
      enabled: true,
      hpfHz: 36,
      lowGainDb: 1.0,
      midFreqHz: 1400,
      midGainDb: 0.8,
      highGainDb: 1.2,
    },
    consoleCompDrive: 0.25,
    fx: {
      highpassHz: 36,
      lowShelfGainDb: 1.0,
      highShelfGainDb: 1.2,
      drive: 0.14,
      compression: 0.25,
    },
    masterFxChain: [createMasterFxCard('parametric_eq')],
    postFaderFxStartIndex: 1,
  },
];

export function serializeChannelStripPreset(track: Track, name: string): ChannelStripPreset {
  const clonedChain: MasterFxChainNode[] = (track.masterFxChain || []).map((n) =>
    n.kind === 'effect'
      ? cloneFxCardForTrackCopy(n)
      : {
          ...n,
          children: n.children.map((c) => cloneFxCardForTrackCopy(c)),
        }
  );
  return {
    id: `csp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    name: name.trim() || `${track.name} Strip`,
    category: 'User',
    createdAt: Date.now(),
    inputGainDb: track.inputGainDb ?? 0,
    phaseInvert: Boolean(track.phaseInvert),
    stereoSeparation: track.stereoSeparation ?? 0,
    consoleEq: track.consoleEq ? { ...track.consoleEq } : createDefaultConsoleEq(),
    consoleCompDrive: track.consoleCompDrive ?? 0,
    fx: { ...(track.fx || {}) },
    masterFxChain: clonedChain,
    postFaderFxStartIndex: track.postFaderFxStartIndex,
  };
}

export function applyChannelStripPreset(track: Track, preset: ChannelStripPreset): Partial<Track> {
  const clonedChain: MasterFxChainNode[] = (preset.masterFxChain || []).map((n) =>
    n.kind === 'effect'
      ? cloneFxCardForTrackCopy(n)
      : {
          ...n,
          children: n.children.map((c) => cloneFxCardForTrackCopy(c)),
        }
  );
  return {
    inputGainDb: preset.inputGainDb ?? 0,
    phaseInvert: preset.phaseInvert ?? track.phaseInvert,
    stereoSeparation: preset.stereoSeparation ?? 0,
    consoleEq: preset.consoleEq ? { ...preset.consoleEq } : createDefaultConsoleEq(),
    consoleCompDrive: preset.consoleCompDrive ?? 0,
    fx: {
      ...track.fx,
      ...(preset.fx || {}),
    },
    masterFxChain: clonedChain,
    postFaderFxStartIndex: preset.postFaderFxStartIndex,
  };
}

/**
 * Captures current console mix state into Snapshots 1..4 while honoring Isolate/Safe track pins.
 */
export function captureMixerSnapshot(
  project: ProjectState,
  slotId: string,
  name: string,
  existingSnapshots: ReadonlyArray<MixerSnapshot> = []
): MixerSnapshot[] {
  const existing = existingSnapshots.find((s) => s.id === slotId);
  const trackMap: Record<string, MixerSnapshotTrackState> = {};

  for (const t of project.tracks) {
    trackMap[t.id] = {
      volume: t.volume,
      pan: t.pan,
      panLeft: t.panLeft,
      panRight: t.panRight,
      panMode: t.panMode,
      relativeTrimDb: t.relativeTrimDb,
      mute: t.mute,
      solo: t.solo,
      soloSafe: t.soloSafe,
      inputGainDb: t.inputGainDb,
      stereoSeparation: t.stereoSeparation,
      phaseInvert: t.phaseInvert,
      delayMs: t.delayMs,
      fxBypassed: t.fxBypassed,
      crossfaderAssign: t.crossfaderAssign,
      outputTargetId: t.outputTargetId,
      sends: t.sends ? JSON.parse(JSON.stringify(t.sends)) : undefined,
    };
  }

  const nextSnap: MixerSnapshot = {
    id: slotId,
    name: name || existing?.name || `Snap ${slotId.replace(/\D/g, '') || '1'}`,
    timestamp: Date.now(),
    isolatedTrackIds: existing?.isolatedTrackIds ? [...existing.isolatedTrackIds] : [],
    tracks: trackMap,
    masterVolume: project.masterVolume,
  };

  const filtered = existingSnapshots.filter((s) => s.id !== slotId);
  return [...filtered, nextSnap].sort((a, b) => a.id.localeCompare(b.id));
}

export function applyMixerSnapshot(
  project: ProjectState,
  snapshot: MixerSnapshot
): ProjectState {
  const isolatedSet = new Set(snapshot.isolatedTrackIds || []);
  const nextTracks = project.tracks.map((t) => {
    if (isolatedSet.has(t.id)) return t;
    const saved = snapshot.tracks[t.id];
    if (!saved) return t;
    return {
      ...t,
      volume: saved.volume,
      pan: saved.pan,
      panLeft: saved.panLeft ?? t.panLeft,
      panRight: saved.panRight ?? t.panRight,
      panMode: saved.panMode ?? t.panMode,
      relativeTrimDb: saved.relativeTrimDb ?? t.relativeTrimDb,
      mute: saved.mute,
      solo: saved.solo,
      soloSafe: saved.soloSafe ?? t.soloSafe,
      inputGainDb: saved.inputGainDb ?? t.inputGainDb,
      stereoSeparation: saved.stereoSeparation ?? t.stereoSeparation,
      phaseInvert: saved.phaseInvert ?? t.phaseInvert,
      delayMs: saved.delayMs ?? t.delayMs,
      fxBypassed: saved.fxBypassed ?? t.fxBypassed,
      crossfaderAssign: saved.crossfaderAssign ?? t.crossfaderAssign,
      outputTargetId: saved.outputTargetId ?? t.outputTargetId,
      sends: saved.sends ? JSON.parse(JSON.stringify(saved.sends)) : t.sends,
    };
  });

  return {
    ...project,
    tracks: nextTracks,
    masterVolume: isolatedSet.has('master') ? project.masterVolume : snapshot.masterVolume,
    activeMixerSnapshotId: snapshot.id,
  };
}

/**
 * Shift + Ctrl/Cmd + L: Routes multiple selected (or all unrouted non-return) tracks sequentially
 * to consecutive free mixer channels inheriting each track's clean name and color.
 */
export function computeSequentialAutoMixerRoutes(
  tracks: ReadonlyArray<Track>,
  selectedTrackIds: ReadonlyArray<string>
): Track[] {
  const targets =
    selectedTrackIds.length > 0
      ? new Set(selectedTrackIds)
      : new Set(tracks.filter((t) => !isReturnTrack(t) && typeof t.mixerChannel !== 'number').map((t) => t.id));

  if (targets.size === 0) {
    // Fallback to all non-return tracks when none are explicitly unrouted or multi-selected
    for (const t of tracks) {
      if (!isReturnTrack(t)) targets.add(t.id);
    }
  }

  const returnTracks = tracks.filter((t) => isReturnTrack(t));
  const used = new Set<number>();
  for (const t of tracks) {
    if (!targets.has(t.id) && typeof t.mixerChannel === 'number') {
      used.add(t.mixerChannel);
    }
  }

  let nextChannel = 1;
  return tracks.map((t) => {
    if (!targets.has(t.id) || isReturnTrack(t)) return t;
    while (used.has(nextChannel) && nextChannel < 128) {
      nextChannel++;
    }
    used.add(nextChannel);
    const cleanName = t.name.replace(/\s*\[Mix\s+\d+\]$/i, '').trim() || `Ch ${nextChannel}`;
    const nextSends = { ...(t.sends || {}) };
    if (returnTracks.length > 0 && nextSends[returnTracks[0].id] === undefined) {
      nextSends[returnTracks[0].id] = { level: 0.22, preFader: false, isSidechain: false };
    }
    const ch = nextChannel;
    nextChannel++;
    return {
      ...t,
      mixerChannel: ch,
      name: cleanName,
      sends: nextSends,
    };
  });
}

/**
 * Filters tracks when Spill mode is focused on a Group Bus or VCA group.
 */
export function filterTracksForSpill(
  tracks: ReadonlyArray<Track>,
  spilledBusId: string | null | undefined,
  vcaGroups?: ReadonlyArray<VcaGroup>
): Track[] {
  if (!spilledBusId) return [...tracks];
  const isVca = Boolean(vcaGroups?.some((v) => v.id === spilledBusId));
  return tracks.filter((t) => {
    if (isReturnTrack(t)) return true;
    if (isVca) {
      return t.vcaGroupId === spilledBusId;
    }
    return (
      t.id === spilledBusId ||
      t.outputTargetId === spilledBusId ||
      isDescendantOfGroup(t, spilledBusId, tracks) ||
      (isGroupTrack(t) && t.id === spilledBusId)
    );
  });
}
