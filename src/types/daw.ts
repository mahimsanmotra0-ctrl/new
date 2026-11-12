/**
 * AbleMini Pi Audio OS - Simplified Mint Mocha DAW Types
 */

export type TrackType = 'midi' | 'audio';

export interface MidiNote {
  id: string;
  pitch: number; // 36 to 84 (C2 to C6)
  startBeat: number; // 0 to N
  durationBeats: number;
  velocity: number;
}

export interface AudioClipData {
  id: string;
  name: string;
  bufferId: string;
  startBeat: number;
  durationBeats: number;
  peaks: number[]; // for waveform
  trimStart?: number; // 0 to 1
  trimEnd?: number; // 0 to 1
  pitchSemitones?: number; // -24 to +24
  volume?: number;
}

export interface DrumPad {
  id: number;
  name: string;
  keyTrigger: string;
  soundType: 'kick' | 'snare' | 'clap' | 'hihat' | 'openhat' | 'tom' | 'crash' | 'ride' | 'rimshot' | 'shaker' | 'bass808' | 'perc';
  bufferId?: string;
  sampleFileName?: string;
  peaks: number[];
  durationSeconds: number;
  trimStart: number; // 0 to 1
  trimEnd: number; // 0 to 1
  volume: number; // 0 to 1.5
  pitchSemitones: number; // -24 to +24
  pan: number; // -1 to 1
  isLoop: boolean;
  color?: string;
}

export interface TrackEffects {
  filterCutoff: number; // Hz (20 to 18000)
  reverbMix: number; // 0 to 1
  pitchSemitones?: number; // -24 to +24
  resonance?: number; // 0.1 to 15 (Q)
  delayMix?: number; // 0 to 1
  delayTime?: number; // 0.05 to 1.0 sec
  drive?: number; // 0 to 1 (saturation / tube drive)
  compression?: number; // 0 to 1 (punch / limiter)
  attack?: number; // 0.001 to 2.0 sec
  release?: number; // 0.01 to 3.0 sec
  chorus?: number; // 0 to 1 (stereo width)
}

export type VstPluginType = 'instrument' | 'effect';
export type VstFormat = 'VST3' | 'VST2' | 'AU' | 'CLAP' | 'WebAudio';

export interface VstParameter {
  id: string;
  name: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  defaultValue: number;
}

export interface VstPluginPreset {
  name: string;
  parameters: Record<string, number>;
}

export interface VstPluginDefinition {
  id: string;
  name: string;
  vendor: string;
  version: string;
  format: VstFormat;
  type: VstPluginType;
  category: string;
  description: string;
  color: string;
  parameters: VstParameter[];
  presets?: VstPluginPreset[];
}

export interface VstPluginInstance {
  instanceId: string;
  pluginId: string;
  name: string;
  type: VstPluginType;
  format?: VstFormat;
  enabled: boolean;
  mix: number; // 0 to 1 (dry/wet)
  parameters: Record<string, number>;
}

export type GridDivision = 'adaptive' | '1bar' | '1/2' | '1/4' | '1/8' | '1/16' | '1/32';

export interface MidiClipData {
  id: string;
  name: string;
  startBeat: number;
  durationBeats: number;
  color?: string;
}

export interface Track {
  id: string;
  name: string;
  type: TrackType;
  color: string;
  volume: number; // 0 to 1.2
  pan: number; // -1 to 1
  mute: boolean;
  solo: boolean;
  // Instrument preset
  instrumentType: 'lead' | 'bass' | 'pad' | 'keys' | 'piano' | 'rhodes' | 'pluck' | 'drums' | 'sampler' | 'synth' | 'custom' | 'empty' | 'none';
  waveform: 'sawtooth' | 'square' | 'triangle' | 'sine';
  attack: number;
  decay?: number;
  sustain?: number;
  release: number;
  customPresetName?: string;
  soundfontInstrumentId?: string;
  sampleBufferId?: string; // for chromatic playable sample instruments
  sampleFileName?: string;
  samplePeaks?: number[];
  sampleTrimStart?: number; // 0 to 1
  sampleTrimEnd?: number; // 0 to 1
  sampleDurationSeconds?: number;
  samplePitchSemitones?: number; // -24 to +24
  samplePlaybackMode?: 'classic' | 'oneshot';
  // Drum Rack pads & Kit
  drumPads?: DrumPad[];
  drumKitName?: '808' | '909' | 'acoustic' | 'lofi' | string;
  // UI Display Height
  trackHeight?: number;
  // Simple FX
  fx: TrackEffects;
  // VST Plugins (Inserts & Instrument)
  vstPlugins?: VstPluginInstance[];
  activeVstInstrument?: VstPluginInstance;
  // Data
  notes: MidiNote[]; // for MIDI tracks
  audioClip?: AudioClipData; // legacy single audio clip
  audioClips?: AudioClipData[]; // multiple movable/sliceable audio clips per lane
  midiClips?: MidiClipData[]; // multiple movable/sliceable MIDI clips per lane
  clipStartBeat?: number; // legacy single MIDI clip start
  clipDurationBeats?: number; // legacy single MIDI clip duration
}

export interface ProjectState {
  id: string;
  name: string;
  bpm: number;
  timeSignature: [number, number];
  tracks: Track[];
  selectedTrackId: string;
  masterVolume: number;
  isLooping: boolean;
  loopStartBeat: number;
  loopEndBeat: number;
}
