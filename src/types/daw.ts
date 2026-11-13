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

export type KeyInstrumentId =
  | 'grand_piano'
  | 'upright_felt'
  | 'electric_piano'
  | 'harpsichord_clav'
  | 'pipe_organ'
  | 'supersaw_lead'
  | 'analog_poly'
  | 'fm_crystal_bell'
  | 'warm_ambient_pad'
  | 'chiptune_retro';

export type VelocityCurveMode = 'Linear' | 'Soft' | 'Hard' | 'Compressed';
export type LidPosition = 'Closed' | 'Half' | 'Full';
export type TremoloRateDivision = '1/2' | '1/4' | '1/8D' | '1/8' | '1/16' | '1/32';
export type PickupPosition = 'A' | 'B' | 'C';
export type LeslieSpeed = 'Slow' | 'Fast';

export type UnisonVoiceCount = 3 | 5 | 7 | 9;
export type AnalogLfoTarget =
  | 'Filter Cutoff'
  | 'Osc Pitch'
  | 'Pulse Width'
  | 'Amp Tremolo'
  | 'Osc 2 Detune';
export type ChiptuneArpMode = 'Up' | 'Down' | 'Random';

export interface KeyInstrumentSettings {
  // Grand Piano
  velocityCurve?: VelocityCurveMode;
  hammerHardness?: number; // 0..100
  lidPosition?: LidPosition;
  // Upright Felt Piano
  feltSoftness?: number; // 0..100
  releaseNoiseVol?: number; // 0..100
  flutterRate?: number; // 0.1..8.0 Hz
  // Electric Piano (Rhodes/Wurlitzer)
  epVoicing?: 'Tine' | 'Reed';
  tremoloEnabled?: boolean;
  tineBellBoost?: number; // 0..100
  barkDrive?: number; // 0..100
  tremoloRateDivision?: TremoloRateDivision;
  tremoloDepth?: number; // 0..100
  // Harpsichord / Clavinet
  clavMode?: 'Harpsichord' | 'Clavinet';
  pickupSelector?: PickupPosition;
  releaseDampenerDecayMs?: number; // 10..900 ms
  // Pipe & Drawbar Organ
  drawbars?: number[]; // 9 harmonic drawbars, each discrete 0..8
  leslieSpeed?: LeslieSpeed;
  percussion3rd?: boolean;
  overdriveGain?: number; // 0..100
  // Group C: SuperSaw Lead
  unisonVoices?: UnisonVoiceCount;
  detuneSpread?: number; // 0..100
  stereoSpread?: number; // 0..100
  hpfCutoffHz?: number; // 20..600 Hz
  // Group C: Analog Poly Synth
  oscMix?: number; // 0 (Saw) .. 100 (Square)
  svfCutoffHz?: number; // 40..18000 Hz
  svfResonanceQ?: number; // 0.5..14.0 Q
  envAttackSec?: number; // 0.002..2.5 sec
  envDecaySec?: number; // 0.02..3.0 sec
  envSustainPct?: number; // 0..100
  envReleaseSec?: number; // 0.02..4.0 sec
  lfoRoute?: AnalogLfoTarget;
  // Group C: FM Crystal Bell / Pluck
  fmRatio?: number; // 0.5..14.0
  modDecayMs?: number; // 40..2500 ms
  shimmerAirBoost?: number; // 0..100
  pitchEnvDepth?: number; // -24..+24 st
  // Group C: Warm Ambient Pad
  padAttackSec?: number; // 0.1..10.0 sec
  padLfoSweepHz?: number; // 0.05..2.5 Hz
  chorusEnsembleMix?: number; // 0..100
  airBoostDb?: number; // 0..12 dB
  // Group C: Chiptune / 8-Bit Retro Synth
  pwmDutyPct?: number; // 10..90%
  bitcrushBits?: number; // 2..8 bits
  arpMode?: ChiptuneArpMode;
  chipSteps?: boolean[]; // 16-step sequencer LED states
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
  instrumentType: 'lead' | 'bass' | 'pad' | 'keys' | 'piano' | 'rhodes' | 'pluck' | 'harpsichord' | 'organ' | 'drums' | 'sampler' | 'synth' | 'custom' | 'empty' | 'none';
  keyInstrumentId?: KeyInstrumentId;
  instrumentSettings?: KeyInstrumentSettings;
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
