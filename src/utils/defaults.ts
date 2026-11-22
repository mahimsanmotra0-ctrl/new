/**
 * AbleMini Pi Audio OS - Default Song Configuration
 * Mint Mocha Theme Colors from Reference Image
 */

import { DrumPad, ProjectState, Track } from '../types/daw';

export const MINT_MOCHA_COLORS = {
  mint: '#57d99f',
  sage: '#9be28f',
  jade: '#4ea881',
  purple: '#c0a9cc',
  amber: '#f59e0b',
};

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

export function createDefaultProject(): ProjectState {
  return {
    id: `proj_${Date.now()}`,
    name: 'Untitled Project',
    bpm: 128.0,
    timeSignature: [4, 4],
    tracks: [], // Blank Project Boot: zero preloaded dummy tracks!
    selectedTrackId: '',
    masterVolume: 0.88,
    isLooping: true,
    loopStartBeat: 0,
    loopEndBeat: 32, // 8 bars
  };
}

