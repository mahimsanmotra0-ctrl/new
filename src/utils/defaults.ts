/**
 * AbleMini Pi Audio OS - Default Song Configuration
 * Mint Mocha Theme Colors from Reference Image
 */

import {
  DrumPad,
  MasterControlRoomState,
  MasterLimiterClipperState,
  MixerViewMatrixState,
  ProjectState,
  ReturnSlotLetter,
  Track,
  UniversalMacroKnob,
  VcaGroup,
} from '../types/daw';
import { createMasterFxCard } from './masterFxRack';

export const MINT_MOCHA_COLORS = {
  mint: '#57d99f',
  sage: '#9be28f',
  jade: '#4ea881',
  purple: '#c0a9cc',
  amber: '#f59e0b',
};

export const RETURN_SLOT_LETTERS: ReturnSlotLetter[] = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'];

export function createReturnTrack(slot: ReturnSlotLetter, opts?: { name?: string; effectId?: 'algorithmic_reverb' | 'pingpong_delay'; color?: string }): Track {
  const isDelay = opts?.effectId === 'pingpong_delay' || (slot === 'B' && !opts?.effectId);
  const effectId = opts?.effectId || (isDelay ? 'pingpong_delay' : 'algorithmic_reverb');
  const card = createMasterFxCard(effectId);
  if (card) {
    card.mix = 100; // 100% wet on Aux return bus
  }
  return {
    id: `return_${slot.toLowerCase()}_${slot === 'A' || slot === 'B' ? 'default' : Date.now().toString(36)}`,
    name: opts?.name || (slot === 'A' ? 'Return A: Hall Reverb' : slot === 'B' ? 'Return B: Stereo Ping-Pong Delay' : `Return ${slot}: Aux Bus`),
    type: 'return',
    returnSlot: slot,
    color: opts?.color || (slot === 'A' ? '#57d99f' : slot === 'B' ? '#9be28f' : '#c0a9cc'),
    instrumentSymbol: 'fx',
    volume: 0.85,
    pan: 0,
    mute: false,
    solo: false,
    instrumentType: 'none',
    waveform: 'sine',
    attack: 0.01,
    release: 0.2,
    trackHeight: 46,
    fx: {
      filterCutoff: 18000,
      reverbMix: effectId === 'algorithmic_reverb' ? 1 : 0,
      delayMix: effectId === 'pingpong_delay' ? 1 : 0,
      delayTime: 0.375,
      delayFeedback: 0.48,
      resonance: 0.8,
      highpassHz: 80,
      lowShelfGainDb: 0,
      highShelfGainDb: 0,
      drive: 0,
      compression: 0,
      chorus: 0,
    },
    masterFxChain: card ? [card] : [],
    notes: [],
  };
}

export function createDefaultReturnTracks(): Track[] {
  return [
    createReturnTrack('A', { name: 'Return A: Hall Reverb', effectId: 'algorithmic_reverb', color: '#57d99f' }),
    createReturnTrack('B', { name: 'Return B: Stereo Ping-Pong Delay', effectId: 'pingpong_delay', color: '#9be28f' }),
  ];
}

export function createDefaultUniversalKnobs(): UniversalMacroKnob[] {
  const macroColors = ['#57d99f', '#9be28f', '#c0a9cc', '#f59e0b', '#38bdf8', '#f472b6', '#a78bfa', '#34d399'];
  const characterDefs: Array<{ id: string; label: string; color: string; characterKey: UniversalMacroKnob['characterKey']; defaultValue: number }> = [
    { id: 'char_filter', label: 'Filter', color: '#57d99f', characterKey: 'filter', defaultValue: 1 },
    { id: 'char_tone', label: 'Tone / Tilt', color: '#9be28f', characterKey: 'tone', defaultValue: 0.5 },
    { id: 'char_drive', label: 'Drive', color: '#f97316', characterKey: 'drive', defaultValue: 0 },
    { id: 'char_space', label: 'Space', color: '#38bdf8', characterKey: 'space', defaultValue: 0.15 },
    { id: 'char_width', label: 'Stereo Width', color: '#c0a9cc', characterKey: 'width', defaultValue: 0.5 },
    { id: 'char_punch', label: 'Punch', color: '#f59e0b', characterKey: 'punch', defaultValue: 0.2 },
  ];

  const macros: UniversalMacroKnob[] = Array.from({ length: 8 }, (_, idx) => ({
    id: `uknob_m${idx + 1}`,
    label: `Macro ${idx + 1}`,
    color: macroColors[idx % macroColors.length],
    value: 0,
    defaultValue: 0,
    kind: 'macro',
    targets: [],
  }));

  const characters: UniversalMacroKnob[] = characterDefs.map((c) => ({
    id: `uknob_${c.id}`,
    label: c.label,
    color: c.color,
    value: c.defaultValue,
    defaultValue: c.defaultValue,
    kind: 'character',
    characterKey: c.characterKey,
    targets: [],
  }));

  return [...macros, ...characters];
}

export function createDefaultMasterDynamics(): MasterLimiterClipperState {
  return {
    softClipEnabled: true,
    softClipKnee: 'soft_analog',
    softClipThresholdDb: -2.0,
    softClipDriveDb: 1.5,
    softClipHarmonics: 28,
    limiterEnabled: true,
    limiterDriveDb: 2.0,
    limiterCeilingDb: -0.3,
    limiterLookaheadMs: 2.0,
    limiterReleaseMs: 85,
    limiterAutoRelease: true,
    limiterStereoLinkPct: 100,
    autoSafetyClamp: true,
  };
}

// Generate realistic default waveform peaks for procedural sounds
function generateSamplePeaks(type: string): number[] {
  const peaks: number[] = [];
  const count = 48;
  for (let i = 0; i < count; i++) {
    const norm = i / count;
    let amp = 0;
    if (type === 'kick') {
      amp = Math.max(0.05, Math.exp(-norm * 3.5));
    } else if (type === 'snare') {
      amp = Math.max(0.04, Math.exp(-norm * 4.2) * (0.8 + Math.random() * 0.4));
    } else if (type === 'hihat') {
      amp = Math.max(0.02, Math.exp(-norm * 7) * (0.7 + Math.random() * 0.5));
    } else if (type === 'clap') {
      const bursts = Math.sin(norm * 25) * Math.exp(-norm * 3.8);
      amp = Math.max(0.05, Math.abs(bursts));
    } else {
      amp = Math.max(0.03, Math.exp(-norm * 4) * (0.6 + Math.random() * 0.4));
    }
    peaks.push(Math.round(amp * 100) / 100);
  }
  return peaks;
}

export function createDefaultDrumPads(kitName: string = '808'): DrumPad[] {
  if (kitName === 'empty') {
    const emptyKeys = ['1', '2', '3', '4', 'Q', 'W', 'E', 'R', 'A', 'S', 'D', 'F', 'Z', 'X', 'C', 'V'];
    return emptyKeys.map((key, idx) => ({
      id: idx,
      name: 'Empty',
      keyTrigger: key,
      soundType: 'perc',
      symbolId: 'empty',
      isEmpty: true,
      peaks: [],
      durationSeconds: 0.25,
      trimStart: 0,
      trimEnd: 1,
      volume: 1.0,
      pitchSemitones: 0,
      pan: 0,
      isLoop: false,
      color: '#6b7d73',
    }));
  }

  let padConfigs: Array<{
    name: string;
    soundType: DrumPad['soundType'];
    key: string;
    color: string;
    dur: number;
    pitchSemitones?: number;
  }> = [];

  if (kitName === 'acoustic') {
    padConfigs = [
      { name: 'Kick Acoustic', soundType: 'kick', key: '1', color: '#d8c29d', dur: 0.4, pitchSemitones: -2 },
      { name: 'Snare Wood', soundType: 'snare', key: '2', color: '#e5989b', dur: 0.3, pitchSemitones: 2 },
      { name: 'Hand Clap', soundType: 'clap', key: '3', color: '#c0a9cc', dur: 0.22 },
      { name: 'Live Hat Closed', soundType: 'hihat', key: '4', color: '#9be28f', dur: 0.1 },
      { name: 'Live Hat Open', soundType: 'openhat', key: 'Q', color: '#9be28f', dur: 0.45 },
      { name: 'Floor Tom', soundType: 'tom', key: 'W', color: '#b5a17e', dur: 0.55, pitchSemitones: -4 },
      { name: 'Rack Tom', soundType: 'tom', key: 'E', color: '#b5a17e', dur: 0.42, pitchSemitones: 0 },
      { name: 'High Tom', soundType: 'tom', key: 'R', color: '#b5a17e', dur: 0.32, pitchSemitones: 4 },
      { name: 'Studio Crash', soundType: 'crash', key: 'A', color: '#f59e0b', dur: 1.4 },
      { name: 'Studio Ride', soundType: 'ride', key: 'S', color: '#f59e0b', dur: 1.0 },
      { name: 'Tambourine', soundType: 'shaker', key: 'D', color: '#4ea881', dur: 0.25, pitchSemitones: 3 },
      { name: 'Wood Rimshot', soundType: 'rimshot', key: 'F', color: '#e5989b', dur: 0.16 },
      { name: 'Stick Click', soundType: 'perc', key: 'Z', color: '#d8c29d', dur: 0.12, pitchSemitones: 5 },
      { name: 'Cowbell Live', soundType: 'perc', key: 'X', color: '#f59e0b', dur: 0.22, pitchSemitones: 2 },
      { name: 'Sub Thump', soundType: 'bass808', key: 'C', color: '#57d99f', dur: 0.6, pitchSemitones: -3 },
      { name: 'Acoustic Shaker', soundType: 'shaker', key: 'V', color: '#4ea881', dur: 0.18 },
    ];
  } else if (kitName === '909') {
    padConfigs = [
      { name: 'Kick 909 Punch', soundType: 'kick', key: '1', color: '#ff7b72', dur: 0.38, pitchSemitones: 2 },
      { name: 'Snare 909 Snap', soundType: 'snare', key: '2', color: '#ffa657', dur: 0.28, pitchSemitones: 3 },
      { name: 'Clap 909 Crisp', soundType: 'clap', key: '3', color: '#d2a8ff', dur: 0.25 },
      { name: 'Hat 909 Tight', soundType: 'hihat', key: '4', color: '#7ee787', dur: 0.1 },
      { name: 'Hat 909 Open', soundType: 'openhat', key: 'Q', color: '#7ee787', dur: 0.4 },
      { name: 'Low Tom 909', soundType: 'tom', key: 'W', color: '#57d99f', dur: 0.45, pitchSemitones: -2 },
      { name: 'Mid Tom 909', soundType: 'tom', key: 'E', color: '#57d99f', dur: 0.38, pitchSemitones: 2 },
      { name: 'High Tom 909', soundType: 'tom', key: 'R', color: '#57d99f', dur: 0.3, pitchSemitones: 5 },
      { name: 'Crash 909 Metal', soundType: 'crash', key: 'A', color: '#f59e0b', dur: 1.1 },
      { name: 'Ride 909 Ping', soundType: 'ride', key: 'S', color: '#f59e0b', dur: 0.85 },
      { name: 'Rimshot 909', soundType: 'rimshot', key: 'D', color: '#ffa657', dur: 0.15 },
      { name: 'Clave 909', soundType: 'perc', key: 'F', color: '#79c0ff', dur: 0.18, pitchSemitones: 6 },
      { name: 'Zap Laser', soundType: 'perc', key: 'Z', color: '#d2a8ff', dur: 0.22 },
      { name: 'Metal Perc', soundType: 'perc', key: 'X', color: '#a5d6ff', dur: 0.2 },
      { name: 'Sub Rave Bass', soundType: 'bass808', key: 'C', color: '#ff7b72', dur: 0.7 },
      { name: 'White Noise Hit', soundType: 'shaker', key: 'V', color: '#7ee787', dur: 0.28 },
    ];
  } else if (kitName === 'lofi') {
    padConfigs = [
      { name: 'Lo-Fi Muted Kick', soundType: 'kick', key: '1', color: '#e0c3fc', dur: 0.35, pitchSemitones: -3 },
      { name: 'Lo-Fi Soft Snare', soundType: 'snare', key: '2', color: '#8ecae6', dur: 0.32, pitchSemitones: -2 },
      { name: 'Vinyl Snap Clap', soundType: 'clap', key: '3', color: '#ffb703', dur: 0.2 },
      { name: 'Vinyl Hat Closed', soundType: 'hihat', key: '4', color: '#90be6d', dur: 0.12 },
      { name: 'Vinyl Hat Open', soundType: 'openhat', key: 'Q', color: '#90be6d', dur: 0.35 },
      { name: 'Warm Low Tom', soundType: 'tom', key: 'W', color: '#b5838d', dur: 0.48, pitchSemitones: -4 },
      { name: 'Warm Mid Tom', soundType: 'tom', key: 'E', color: '#b5838d', dur: 0.38 },
      { name: 'Warm High Tom', soundType: 'tom', key: 'R', color: '#b5838d', dur: 0.28, pitchSemitones: 3 },
      { name: 'Muted Crash', soundType: 'crash', key: 'A', color: '#f4a261', dur: 0.9 },
      { name: 'Lo-Fi Ride Bell', soundType: 'ride', key: 'S', color: '#f4a261', dur: 0.75 },
      { name: 'Dusty Shaker', soundType: 'shaker', key: 'D', color: '#90be6d', dur: 0.2 },
      { name: 'Lo-Fi Rim Click', soundType: 'rimshot', key: 'F', color: '#8ecae6', dur: 0.14 },
      { name: 'Tape Glitch Perc', soundType: 'perc', key: 'Z', color: '#e0c3fc', dur: 0.15 },
      { name: 'Wood Block', soundType: 'perc', key: 'X', color: '#e76f51', dur: 0.18, pitchSemitones: 4 },
      { name: 'Warm Lo-Fi Sub', soundType: 'bass808', key: 'C', color: '#57d99f', dur: 0.75, pitchSemitones: -2 },
      { name: 'Vinyl Noise Chop', soundType: 'perc', key: 'V', color: '#8ecae6', dur: 0.3 },
    ];
  } else {
    // 808 Trap Kit (Default)
    padConfigs = [
      { name: 'Kick 808', soundType: 'kick', key: '1', color: '#57d99f', dur: 0.45 },
      { name: 'Snare Hard', soundType: 'snare', key: '2', color: '#9be28f', dur: 0.35 },
      { name: 'Clap Crisp', soundType: 'clap', key: '3', color: '#c0a9cc', dur: 0.28 },
      { name: 'Hat Closed', soundType: 'hihat', key: '4', color: '#4ea881', dur: 0.12 },
      { name: 'Hat Open', soundType: 'openhat', key: 'Q', color: '#4ea881', dur: 0.42 },
      { name: 'Low Tom', soundType: 'tom', key: 'W', color: '#7cb39b', dur: 0.5 },
      { name: 'Mid Tom', soundType: 'tom', key: 'E', color: '#7cb39b', dur: 0.4 },
      { name: 'High Tom', soundType: 'tom', key: 'R', color: '#7cb39b', dur: 0.3 },
      { name: 'Crash Cymbal', soundType: 'crash', key: 'A', color: '#f59e0b', dur: 1.2 },
      { name: 'Ride Bell', soundType: 'ride', key: 'S', color: '#f59e0b', dur: 0.9 },
      { name: 'Shaker Groove', soundType: 'shaker', key: 'D', color: '#9be28f', dur: 0.22 },
      { name: 'Rimshot Snap', soundType: 'rimshot', key: 'F', color: '#c0a9cc', dur: 0.18 },
      { name: 'Perc Click', soundType: 'perc', key: 'Z', color: '#e5989b', dur: 0.15 },
      { name: 'Perc Metal', soundType: 'perc', key: 'X', color: '#e5989b', dur: 0.2 },
      { name: 'Sub 808 Boom', soundType: 'bass808', key: 'C', color: '#57d99f', dur: 0.8 },
      { name: 'Laser Zap', soundType: 'perc', key: 'V', color: '#c0a9cc', dur: 0.25 },
    ];
  }

  return padConfigs.map((cfg, idx) => ({
    id: idx,
    name: cfg.name,
    keyTrigger: cfg.key,
    soundType: cfg.soundType,
    peaks: generateSamplePeaks(cfg.soundType),
    durationSeconds: cfg.dur,
    trimStart: 0,
    trimEnd: 1,
    volume: 1.0,
    pitchSemitones: cfg.pitchSemitones || 0,
    pan: 0,
    isLoop: false,
    color: cfg.color,
  }));
}

export function createDefaultVcaGroups(): VcaGroup[] {
  return [
    { id: 'vca_drums', name: 'Drums VCA', color: '#57d99f', volume: 1.0, mute: false, solo: false },
    { id: 'vca_bass', name: 'Bass VCA', color: '#38bdf8', volume: 1.0, mute: false, solo: false },
    { id: 'vca_vocals', name: 'Vocals VCA', color: '#f472b6', volume: 1.0, mute: false, solo: false },
    { id: 'vca_fx', name: 'FX VCA', color: '#a78bfa', volume: 1.0, mute: false, solo: false },
  ];
}

export function createDefaultMixerViewMatrix(): MixerViewMatrixState {
  return {
    showIo: true,
    showRoutingStrings: true,
    showFxSlots: true,
    showConsoleStrip: false,
    showTrackDelay: false,
    showCrossfader: false,
    showAllStrings: false,
    stringsOpacity: 0.72,
    meterMode: 'led',
    widthMode: 'standard',
    dockSide: 'left',
    showCurrentTrack: true,
    relativeTrimMode: false,
  };
}

export function createDefaultMasterControlRoom(): MasterControlRoomState {
  return {
    monoCheck: false,
    dimEnabled: false,
    dimDb: -20,
    referenceActive: false,
    referenceTrackId: null,
    referenceLabel: null,
    referenceVolume: 0.85,
  };
}

export function createDefaultProject(): ProjectState {
  return {
    id: `proj_${Date.now()}`,
    name: 'Untitled Project',
    bpm: 128.0,
    timeSignature: [4, 4],
    tracks: createDefaultReturnTracks(),
    selectedTrackId: '',
    masterVolume: 0.88,
    isLooping: true,
    loopStartBeat: 0,
    loopEndBeat: 32, // 8 bars
    automationVisible: false,
    automationRecordMode: 'off',
    automationLanes: [],
    universalKnobs: createDefaultUniversalKnobs(),
    masterFxChain: [],
    masterDynamics: createDefaultMasterDynamics(),
    musicalKey: { root: 0, scale: 'Natural Minor' },
    vcaGroups: createDefaultVcaGroups(),
    vcaGroupsSuspended: false,
    spilledBusId: null,
    faderFlipBusId: null,
    crossfaderPosition: 0,
    mixerViewMatrix: createDefaultMixerViewMatrix(),
    mixerSnapshots: [],
    activeMixerSnapshotId: null,
    channelStripPresets: [],
    masterControlRoom: createDefaultMasterControlRoom(),
  };
}


