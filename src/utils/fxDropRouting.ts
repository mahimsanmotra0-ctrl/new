/**
 * Pure Studio Browser FX Drop Routing, Clip FX Management,
 * Universal Reverse & Safe Project State Hydration
 */

import type {
  AudioClipData,
  DrumPad,
  MasterFxCardNode,
  MasterFxChainNode,
  MasterFxId,
  MidiClipData,
  ModulatorDevice,
  ProjectState,
  Track,
  WarpAlgorithm,
} from '../types/daw';
import type { GraillonVocalConfig } from '../types/pitchEditor';
import { fxParamsToGraillonConfig } from './graillonDsp';
import { createMasterFxCard } from './masterFxRack';
import { retrogradeNotes } from './midiTransforms';
import { mirrorTrimRange, reversePeaksArray } from './sampleReverse';
import { getNotesInClip, getTrackAudioClips, getTrackMidiClips, buildAudioClipUpdates } from './timelineClips';
import {
  createDefaultMasterControlRoom,
  createDefaultMasterDynamics,
  createDefaultMixerViewMatrix,
  createDefaultReturnTracks,
  createDefaultUniversalKnobs,
  createDefaultVcaGroups,
} from './defaults';

/**
 * Maps built-in VST Effect IDs and Stock Effect IDs cleanly to MasterFxId presets
 * when dropped onto clips or Master bus so per-clip / per-track / master DSP works uniformly.
 */
export function resolveVstOrStockToMasterFxId(pluginId: string): MasterFxId {
  switch (pluginId) {
    case 'vst_ott_compressor':
      return 'multiband_dynamics';
    case 'vst_pro_eq':
    case 'stock_eq':
      return 'parametric_eq';
    case 'vst_valhalla_shimmer':
    case 'stock_reverb':
      return 'algorithmic_reverb';
    case 'vst_pingpong_delay':
    case 'stock_delay':
      return 'pingpong_delay';
    case 'vst_dimension_chorus':
    case 'stock_chorus':
    case 'stock_phaser':
      return 'chorus_phaser';
    case 'vst_tube_drive':
    case 'stock_drive':
      return 'tape_saturator';
    case 'stock_comp':
      return 'dynamic_compressor';
    default:
      return 'parametric_eq';
  }
}

export function createModulatorDevice(kind: 'lfo' | 'env_follower', existingCount: number = 0): ModulatorDevice {
  const num = existingCount + 1;
  return {
    id: `mod_${kind}_${Date.now().toString(36)}_${num}`,
    kind,
    name: kind === 'lfo' ? `LFO ${num}` : `Env Follower ${num}`,
    enabled: true,
    rateHz: 1.5,
    syncEnabled: true,
    syncDivision: '1/4',
    waveform: 'sine',
    depth: 0.65,
    phaseDeg: 0,
    jitter: 0,
    envSourceTrackId: 'self',
    attackMs: 12,
    releaseMs: 160,
    sensitivity: 1.2,
    mappings: [],
  };
}

/**
 * Applies a dropped MasterFxCardNode directly to a specific Audio or MIDI clip's fxChain.
 */
export function applyFxCardToClipInTrack(
  track: Track,
  clipId: string,
  clipKind: 'audio' | 'midi',
  card: MasterFxCardNode
): Track {
  if (clipKind === 'audio') {
    const clips = getTrackAudioClips(track);
    const updated = clips.map((c) =>
      c.id === clipId ? { ...c, fxChain: [...(c.fxChain || []), card] } : c
    );
    return {
      ...track,
      ...buildAudioClipUpdates(updated),
    };
  }

  const midiClips = getTrackMidiClips(track);
  const nextMidiClips = midiClips.map((c) =>
    c.id === clipId ? { ...c, fxChain: [...(c.fxChain || []), card] } : c
  );
  return {
    ...track,
    midiClips: nextMidiClips,
  };
}

export function toggleClipFxCardEnabled(
  track: Track,
  clipId: string,
  clipKind: 'audio' | 'midi',
  fxInstanceId: string
): Track {
  const toggleInChain = (chain?: MasterFxChainNode[]): MasterFxChainNode[] =>
    (chain || []).map((node) =>
      node.kind === 'effect' && node.instanceId === fxInstanceId
        ? { ...node, enabled: !node.enabled }
        : node
    );

  if (clipKind === 'audio') {
    const updated = getTrackAudioClips(track).map((c) =>
      c.id === clipId ? { ...c, fxChain: toggleInChain(c.fxChain) } : c
    );
    return { ...track, ...buildAudioClipUpdates(updated) };
  }
  const nextMidi = getTrackMidiClips(track).map((c) =>
    c.id === clipId ? { ...c, fxChain: toggleInChain(c.fxChain) } : c
  );
  return { ...track, midiClips: nextMidi };
}

export function removeClipFxCard(
  track: Track,
  clipId: string,
  clipKind: 'audio' | 'midi',
  fxInstanceId: string
): Track {
  const filterChain = (chain?: MasterFxChainNode[]): MasterFxChainNode[] =>
    (chain || []).filter((node) => !(node.kind === 'effect' && node.instanceId === fxInstanceId));

  if (clipKind === 'audio') {
    const updated = getTrackAudioClips(track).map((c) =>
      c.id === clipId ? { ...c, fxChain: filterChain(c.fxChain) } : c
    );
    return { ...track, ...buildAudioClipUpdates(updated) };
  }
  const nextMidi = getTrackMidiClips(track).map((c) =>
    c.id === clipId ? { ...c, fxChain: filterChain(c.fxChain) } : c
  );
  return { ...track, midiClips: nextMidi };
}

/**
 * Updates AudioClip properties cleanly (algorithm, pitchSemitones, fineTuneCents, warpToProjectBpm, warpMarkers, etc.).
 */
export function updateAudioClipProperties(
  track: Track,
  clipId: string,
  patch: Partial<AudioClipData>
): Track {
  const updated = getTrackAudioClips(track).map((c) =>
    c.id === clipId ? { ...c, ...patch } : c
  );
  return { ...track, ...buildAudioClipUpdates(updated) };
}

/**
 * Universal Reverse: flips AudioClipData direction & mirrors trim/peaks losslessly.
 */
export function reverseAudioClip(clip: AudioClipData): AudioClipData {
  const mirrored = mirrorTrimRange(clip.trimStart ?? 0, clip.trimEnd ?? 1);
  return {
    ...clip,
    reverse: !clip.reverse,
    trimStart: mirrored.trimStart,
    trimEnd: mirrored.trimEnd,
    peaks: reversePeaksArray(clip.peaks || []),
    ...(clip.sourcePeaks?.length ? { sourcePeaks: reversePeaksArray(clip.sourcePeaks) } : {}),
  };
}

/**
 * Universal Reverse: flips a DrumPad's direction & mirrors trim/peaks cleanly.
 */
export function reverseDrumPad(pad: DrumPad): DrumPad {
  const mirrored = mirrorTrimRange(pad.trimStart ?? 0, pad.trimEnd ?? 1);
  return {
    ...pad,
    reverse: !pad.reverse,
    trimStart: mirrored.trimStart,
    trimEnd: mirrored.trimEnd,
    peaks: reversePeaksArray(pad.peaks || []),
  };
}

/**
 * Universal Reverse on a MIDI clip: retrogrades all notes strictly within that clip window.
 */
export function reverseMidiClipNotesOnTrack(track: Track, clip: MidiClipData): Track {
  const inside = getNotesInClip(track.notes || [], clip);
  if (inside.length === 0) return track;
  const insideIds = new Set(inside.map((n) => n.id));
  const outside = (track.notes || []).filter((n) => !insideIds.has(n.id));
  const flipped = retrogradeNotes(inside);
  return {
    ...track,
    notes: [...outside, ...flipped].sort((a, b) => a.startBeat - b.startBeat || a.pitch - b.pitch),
  };
}

/**
 * Aggregates active MasterFxId cards on an AudioClip into DSP-friendly node parameters.
 */
export interface ClipFxDspSummary {
  cutoffHz: number;
  highpassHz: number;
  lowShelfDb: number;
  highShelfDb: number;
  driveAmount: number;
  gainMul: number;
  delayMix: number;
  delayMs: number;
  graillonConfig?: GraillonVocalConfig | null;
}

export function summarizeClipFxForDsp(fxChain?: MasterFxChainNode[]): ClipFxDspSummary | null {
  if (!fxChain || fxChain.length === 0) return null;
  let cutoffHz = 20000;
  let highpassHz = 20;
  let lowShelfDb = 0;
  let highShelfDb = 0;
  let driveAmount = 0;
  let gainMul = 1;
  let delayMix = 0;
  let delayMs = 375;
  let graillonConfig: GraillonVocalConfig | null = null;
  let anyActive = false;

  for (const node of fxChain) {
    const cards = node.kind === 'effect' ? [node] : node.children;
    for (const card of cards) {
      if (!card.enabled) continue;
      anyActive = true;
      const params = card.activeSlot === 'B' ? card.paramsB : card.paramsA;
      const bands = card.activeSlot === 'B' ? card.eqBandsB : card.eqBandsA;
      const wet = Math.max(0, Math.min(1, (card.mix ?? 100) / 100));

      if (card.inputGainDb || card.outputGainDb) {
        const db = (card.inputGainDb || 0) + (card.outputGainDb || 0);
        gainMul *= Math.pow(10, Math.max(-18, Math.min(12, db)) / 20);
      }

      if (card.effectId === 'parametric_eq' && bands) {
        for (const b of bands) {
          if (!b.enabled) continue;
          if (b.type === 'lowshelf') lowShelfDb += b.gainDb * wet;
          if (b.type === 'highshelf') highShelfDb += b.gainDb * wet;
        }
        const tilt = Number(params?.tilt || 0);
        highShelfDb += tilt * wet;
        lowShelfDb -= tilt * 0.5 * wet;
      } else if (card.effectId === 'multimode_distortion' || card.effectId === 'tape_saturator' || card.effectId === 'bitcrusher') {
        const raw = Number(params?.drive ?? params?.saturation ?? params?.downsample ?? 40);
        driveAmount = Math.max(driveAmount, Math.min(1, (raw / 100) * wet));
        const rolloff = Number(params?.rolloff ?? 18000);
        if (rolloff < cutoffHz) cutoffHz = rolloff;
      } else if (card.effectId === 'pingpong_delay') {
        delayMix = Math.max(delayMix, wet * 0.65);
        delayMs = Number(params?.leftMs ?? 375);
      } else if (card.effectId === 'dynamic_compressor' || card.effectId === 'multiband_dynamics') {
        gainMul *= 1 + 0.25 * wet;
      } else if (card.effectId === 'algorithmic_reverb') {
        const lc = Number(params?.lowCut ?? 120);
        const hc = Number(params?.highCut ?? 12000);
        highpassHz = Math.max(highpassHz, lc);
        cutoffHz = Math.min(cutoffHz, hc);
      } else if (card.effectId === 'graillon_vocal') {
        const cfg = fxParamsToGraillonConfig(params, card.mix ?? 100, true, card.presetName);
        graillonConfig = cfg;
        highpassHz = Math.max(highpassHz, cfg.lowCutHz);
        if (cfg.preampDrive > 1) {
          driveAmount = Math.max(driveAmount, (cfg.preampDrive / 100) * wet * 0.75);
        }
      }
    }
  }

  if (!anyActive) return null;
  return { cutoffHz, highpassHz, lowShelfDb, highShelfDb, driveAmount, gainMul, delayMix, delayMs, graillonConfig };
}

/**
 * Safely hydrates legacy localStorage/imported projects with modern default fields.
 */
export function normalizeLoadedProjectState(raw: Partial<ProjectState> | null | undefined): ProjectState {
  const defaultProj: ProjectState = {
    id: raw?.id || `proj_${Date.now()}`,
    name: raw?.name || 'Untitled Project',
    bpm: typeof raw?.bpm === 'number' && raw.bpm >= 30 && raw.bpm <= 300 ? raw.bpm : 128,
    timeSignature: raw?.timeSignature || [4, 4],
    tracks: Array.isArray(raw?.tracks) ? raw.tracks : [],
    selectedTrackId: raw?.selectedTrackId || '',
    masterVolume: typeof raw?.masterVolume === 'number' ? raw.masterVolume : 0.88,
    isLooping: raw?.isLooping ?? true,
    loopStartBeat: typeof raw?.loopStartBeat === 'number' ? raw.loopStartBeat : 0,
    loopEndBeat: typeof raw?.loopEndBeat === 'number' ? raw.loopEndBeat : 32,
    automationVisible: raw?.automationVisible ?? false,
    automationRecordMode: raw?.automationRecordMode || 'off',
    automationLanes: Array.isArray(raw?.automationLanes) ? raw.automationLanes : [],
    universalKnobs:
      Array.isArray(raw?.universalKnobs) && raw.universalKnobs.length > 0
        ? raw.universalKnobs
        : createDefaultUniversalKnobs(),
    masterFxChain: Array.isArray(raw?.masterFxChain) ? raw.masterFxChain : [],
    masterDynamics: raw?.masterDynamics || createDefaultMasterDynamics(),
    musicalKey: raw?.musicalKey || { root: 0, scale: 'Natural Minor' },
    timelineMarkers: Array.isArray(raw?.timelineMarkers) ? raw.timelineMarkers : [],
    markerJumpQuantize: raw?.markerJumpQuantize || '1bar',
    markerGuidesVisible: raw?.markerGuidesVisible ?? false,
    vcaGroups:
      Array.isArray(raw?.vcaGroups) && raw.vcaGroups.length > 0
        ? raw.vcaGroups
        : createDefaultVcaGroups(),
    vcaGroupsSuspended: raw?.vcaGroupsSuspended ?? false,
    spilledBusId: raw?.spilledBusId ?? null,
    faderFlipBusId: raw?.faderFlipBusId ?? null,
    crossfaderPosition:
      typeof raw?.crossfaderPosition === 'number'
        ? Math.max(-1, Math.min(1, raw.crossfaderPosition))
        : 0,
    mixerViewMatrix: {
      ...createDefaultMixerViewMatrix(),
      ...(raw?.mixerViewMatrix || {}),
    },
    mixerSnapshots: Array.isArray(raw?.mixerSnapshots) ? raw.mixerSnapshots : [],
    activeMixerSnapshotId: raw?.activeMixerSnapshotId ?? null,
    channelStripPresets: Array.isArray(raw?.channelStripPresets) ? raw.channelStripPresets : [],
    masterControlRoom: {
      ...createDefaultMasterControlRoom(),
      ...(raw?.masterControlRoom || {}),
    },
  };

  // Ensure default Return A & B tracks exist for Sends A-L workflows if saved project had none
  const hasReturnTrack = defaultProj.tracks.some((t) => t.type === 'return');
  if (!hasReturnTrack && defaultProj.tracks.length > 0) {
    defaultProj.tracks = [...defaultProj.tracks, ...createDefaultReturnTracks()];
  }

  return defaultProj;
}

export function createFxCardForDrop(
  kind: 'masterFx' | 'vst',
  idOrEffectId: string
): MasterFxCardNode {
  const fxId: MasterFxId =
    kind === 'masterFx'
      ? (idOrEffectId as MasterFxId)
      : resolveVstOrStockToMasterFxId(idOrEffectId);
  return createMasterFxCard(fxId);
}

export function applyWarpAlgorithmToClip(
  track: Track,
  clipId: string,
  algorithm: WarpAlgorithm
): Track {
  return updateAudioClipProperties(track, clipId, { warpAlgorithm: algorithm, warpToProjectBpm: true });
}
