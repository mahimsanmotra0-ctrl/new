/**
 * AbleMini Pi Audio OS - Simplified Mint Mocha DAW Types
 */

import type { WaveformFadeCurve } from '../utils/waveformFades';
import type { PitchEditorSessionState } from './pitchEditor';
import type { AbleEqProState } from './ableEqPro';
import type { AbleCompProState } from './ableCompPro';
import type { AbleReelPreset } from './ableReelPro';

export type TrackType = 'midi' | 'audio' | 'group' | 'return';

export type WarpAlgorithm = 'transient' | 'tonal' | 'complex' | 'repitch';

export interface WarpMarker {
  id: string;
  sourceSec: number;
  targetBeat: number;
}

export type ClipEnvelopeModeTab =
  | 'velocity_chance'
  | 'clip_modulation'
  | 'midi_cc_pitch'
  | 'mpe_expression';

export type ClipEnvelopeDeviceCategory =
  | 'clip'
  | 'universal'
  | 'instrument'
  | 'mixer'
  | 'fx'
  | 'midi_cc';

export type ClipEnvelopeGridDivision = '1/4' | '1/8' | '1/16' | '1/32' | '1/8T' | '1/16T';

export type ClipEnvelopeStampShape =
  | 'sine'
  | 'triangle'
  | 'saw_up'
  | 'saw_down'
  | 'square'
  | 'random';

export type ClipEnvelopeMpeSubLane = 'pitch' | 'slide' | 'pressure';

export interface MidiNoteMpePoint {
  id: string;
  /** Beat offset relative to note startBeat (0 .. note.durationBeats) */
  relBeat: number;
  /** Semitones (-24..+24) for pitchGlide, or normalized 0..1 for slide (CC74) / pressure */
  value: number;
  curve: AutomationCurveType;
  tension: number; // -1..+1
}

export interface MidiNoteMpeCurveSet {
  pitchGlidePoints?: MidiNoteMpePoint[];
  slidePoints?: MidiNoteMpePoint[];
  pressurePoints?: MidiNoteMpePoint[];
  snapSemitones?: boolean;
}

export interface ClipEnvelopeLane {
  id: string;
  mode: 'clip_modulation' | 'midi_cc_pitch';
  deviceId: string;
  deviceCategory: ClipEnvelopeDeviceCategory;
  deviceLabel: string;
  paramId: string;
  paramLabel: string;
  bipolar: boolean; // true for relative +/-100% clip modulation & pitch bend
  unit?: string;
  min: number;
  max: number;
  loopEnabled: boolean;
  loopStartBeat: number;
  loopEndBeat: number;
  enabled: boolean;
  points: AutomationPoint[];
}

export interface ClipEnvelopeEditorState {
  activeTab?: ClipEnvelopeModeTab;
  selectedDeviceId?: string;
  selectedParamId?: string;
  mpeSubLane?: ClipEnvelopeMpeSubLane;
  gridDivision?: ClipEnvelopeGridDivision;
  drawMode?: 'breakpoint' | 'pencil';
  segmentCurve?: AutomationCurveType;
  snapSemitones?: boolean;
  isExpanded?: boolean;
}

export interface MidiNote {
  id: string;
  pitch: number; // 36 to 84 (C2 to C6)
  startBeat: number; // 0 to N
  durationBeats: number;
  velocity: number;
  velocityDeviation?: number; // -64 to +64 Ableton-style randomization range
  chance?: number; // 0 to 100 probability percentage (default 100)
  isSlide?: boolean; // FL Studio-style portamento/slide note
  muted?: boolean; // Note mute toggle
  originalDurationBeats?: number; // Non-destructive memory of full note duration before shrinking
  mpe?: MidiNoteMpeCurveSet;
}

export interface AudioClipData {
  id: string;
  name: string;
  bufferId: string;
  startBeat: number;
  durationBeats: number;
  sourceDurationBeats?: number;
  peaks: number[]; // for waveform (may represent trimmed slice)
  sourcePeaks?: number[]; // full [0..1] source buffer peak contour for lossless slice & re-extend rendering
  trimStart?: number; // 0 to 1
  trimEnd?: number; // 0 to 1
  pitchSemitones?: number; // -24 to +24
  fineTuneCents?: number; // -100 to +100
  volume?: number;
  detectedBpm?: number;
  bpmConfidence?: number; // 0 to 1
  detectedKey?: string;
  sourceBpm?: number; // user-editable clip BPM (defaults to detectedBpm)
  warpToProjectBpm?: boolean;
  warpAlgorithm?: WarpAlgorithm;
  transientPreserveMode?: 'off' | 'forward' | 'loop';
  transientGrainDecay?: number; // 0 to 100
  warpMarkers?: WarpMarker[];
  fadeInBeats?: number;
  fadeOutBeats?: number;
  fadeInCurve?: WaveformFadeCurve;
  fadeOutCurve?: WaveformFadeCurve;
  reverse?: boolean;
  color?: string;
  solidMatte?: boolean;
  fxChain?: MasterFxChainNode[];
  clipEnvelopes?: ClipEnvelopeLane[];
  clipEnvelopeState?: ClipEnvelopeEditorState;
  pitchEditorState?: PitchEditorSessionState;
  pitchEditorCommitted?: boolean;
}

export type DrumPadSymbolId =
  | 'kick'
  | 'snare'
  | 'clap'
  | 'hihat'
  | 'openhat'
  | 'tom'
  | 'crash'
  | 'ride'
  | 'rimshot'
  | 'shaker'
  | 'bass808'
  | 'perc'
  | 'cowbell'
  | 'fx'
  | 'empty';

export type SlicerEngineMode = 'transient' | 'beat' | 'equal' | 'manual';
export type SlicerBeatDivision =
  | '1/1'
  | '1/2'
  | '1/4'
  | '1/8'
  | '1/16'
  | '1/32'
  | '1/4T'
  | '1/8T'
  | '1/16T'
  | '1/4D'
  | '1/8D'
  | '1/16D';
export type SlicerTriggerBehavior = 'trigger' | 'gate' | 'thru';
export type SlicerChokeGroup = '' | 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H';
export type SlicerFilterType = 'lowpass' | 'highpass' | 'bandpass';

export interface TrackSendConfig {
  level: number; // 0 to 1.25 (FL-style up to 125%)
  preFader: boolean;
  isSidechain?: boolean; // silent sidechain feed (level effectively 0 audio sum)
}

export interface DrumSliceItem {
  id: string;
  padIndex: number;
  startNorm: number; // 0..1
  endNorm: number; // 0..1
  pitchSemitones: number; // -24..+24
  fineTuneCents: number; // -100..+100
  timeStretchPct: number; // 25..200
  filterType: SlicerFilterType;
  filterCutoff: number; // 40..18000
  filterResonance: number; // 0.5..12
  attack: number; // 0.001..2
  decay: number; // 0.01..3
  sustain: number; // 0..1
  release: number; // 0.005..3
  drive: number; // 0..1
  pan: number; // -1..1
  reverse: boolean;
  normalizeGain: number; // 0.2..3
  triggerBehavior: SlicerTriggerBehavior;
  chokeGroup: SlicerChokeGroup;
  polyMode: 'mono' | 'poly';
}

export interface DrumSlicerConfig {
  active: boolean;
  sourceBufferId?: string;
  sourceName?: string;
  sourcePeaks: number[];
  sourceDurationSec: number;
  engineMode: SlicerEngineMode;
  sensitivity: number; // 0..100
  minSliceMs: number; // 20..500
  preAttackMs: number; // 0..20
  beatDivision: SlicerBeatDivision;
  equalCount: 2 | 4 | 8 | 16 | 32 | 64;
  editAllSlices: boolean;
  zeroCrossingSnap: boolean;
  microFadeMs: number; // 2..5
  detectedBpm?: number;
  detectedKey?: string;
  liveTapNextPad: number;
  slices: DrumSliceItem[];
}

export interface DrumPad {
  id: number;
  name: string;
  keyTrigger: string;
  soundType: 'kick' | 'snare' | 'clap' | 'hihat' | 'openhat' | 'tom' | 'crash' | 'ride' | 'rimshot' | 'shaker' | 'bass808' | 'perc';
  symbolId?: DrumPadSymbolId;
  isEmpty?: boolean;
  bufferId?: string;
  sampleFileName?: string;
  peaks: number[];
  durationSeconds: number;
  trimStart: number; // 0 to 1
  trimEnd: number; // 0 to 1
  volume: number; // 0 to 1.5
  pitchSemitones: number; // -24 to +24
  fineTuneCents?: number; // -100 to +100
  pan: number; // -1 to 1
  isLoop: boolean;
  reverse?: boolean;
  color?: string;
  triggerBehavior?: SlicerTriggerBehavior;
  chokeGroup?: SlicerChokeGroup;
  polyMode?: 'mono' | 'poly';
  filterType?: SlicerFilterType;
  filterCutoff?: number;
  filterResonance?: number;
  attack?: number;
  decay?: number;
  sustain?: number;
  release?: number;
  fadeInNorm?: number; // 0 to 0.95 fraction of trimmed pad length
  fadeOutNorm?: number; // 0 to 0.95 fraction of trimmed pad length
  fadeInCurve?: WaveformFadeCurve;
  fadeOutCurve?: WaveformFadeCurve;
  drive?: number;
  sends?: Record<string, TrackSendConfig>;
}

export interface TrackEffects {
  filterCutoff: number; // Hz (20 to 18000)
  reverbMix: number; // 0 to 1
  pitchSemitones?: number; // -24 to +24
  fineTuneCents?: number; // -100 to +100 cents
  resonance?: number; // 0.1 to 15 (Q)
  highpassHz?: number; // 20 to 2500 Hz
  lowShelfGainDb?: number; // -12 to +12 dB
  highShelfGainDb?: number; // -12 to +12 dB
  delayMix?: number; // 0 to 1
  delayTime?: number; // 0.05 to 1.0 sec
  delayFeedback?: number; // 0 to 0.85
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
  pluginId?: string;
  name: string;
  vendor: string;
  version: string;
  format: VstFormat;
  type: VstPluginType;
  category: string;
  description: string;
  color: string;
  path?: string;
  hasSidechain?: boolean;
  numInputs?: number;
  numOutputs?: number;
  latencySamples?: number;
  isNative?: boolean;
  parameters: VstParameter[];
  presets?: VstPluginPreset[];
}

export interface VstPluginInstance {
  instanceId: string;
  nativeInstanceId?: string;
  nativePath?: string;
  pluginId: string;
  name: string;
  type: VstPluginType;
  format?: VstFormat;
  enabled: boolean;
  bypassed?: boolean;
  mix: number; // 0 to 1 (dry/wet)
  wetDry?: number; // 0 to 100 (%)
  sidechainSourceId?: string; // 'none' or track id
  latencySamples?: number;
  cpuLoadPct?: number;
  activeSlot?: 'A' | 'B';
  paramsA?: Record<string, number>;
  paramsB?: Record<string, number>;
  stateBlobBase64?: string;
  stateBlobA?: string;
  stateBlobB?: string;
  crashed?: boolean;
  crashMessage?: string;
  isMissing?: boolean;
  pinnedAlwaysOnTop?: boolean;
  lastTouchedParamId?: string;
  lastTouchedParamName?: string;
  lastTouchedParamValue?: string;
  parameters: Record<string, number>;
}

export type GridDivision = 'adaptive' | '1bar' | '1/2' | '1/4' | '1/8' | '1/16' | '1/32';

export interface MidiClipData {
  id: string;
  name: string;
  startBeat: number;
  durationBeats: number;
  sourceDurationBeats?: number;
  memoryOriginBeat?: number;
  memoryDurationBeats?: number;
  archivedNotes?: MidiNote[];
  color?: string;
  solidMatte?: boolean;
  fxChain?: MasterFxChainNode[];
  clipEnvelopes?: ClipEnvelopeLane[];
  clipEnvelopeState?: ClipEnvelopeEditorState;
  pitchEditorState?: PitchEditorSessionState;
  pitchEditorCommitted?: boolean;
}

export type KeyInstrumentId =
  | 'grand_piano'
  | 'bright_pop_piano'
  | 'upright_felt'
  | 'electric_piano'
  | 'wurlitzer_ep'
  | 'fm_digital_ep'
  | 'harpsichord_clav'
  | 'pipe_organ'
  | 'supersaw_lead'
  | 'analog_poly'
  | 'fm_crystal_bell'
  | 'warm_ambient_pad'
  | 'chiptune_retro'
  | 'acoustic_steel_guitar'
  | 'clean_electric_guitar'
  | 'orchestral_string_ensemble'
  | 'solo_violin_cello'
  | 'symphonic_brass_section'
  | 'world_plucks'
  | 'vocal_chop_slicer'
  | 'aether_wave'
  | 'able_reel_pro';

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

export type GuitarPickupMode = 'Neck' | 'Both' | 'Bridge';
export type SoloStringVoice = 'Violin' | 'Cello';
export type WorldPluckVoice = 'Sitar' | 'Koto' | 'Kalimba';

export type VocalSliceGrid = '1/8' | '1/16';

export interface VocalSliceRegion {
  id: string;
  label: string;
  color: string;
  reverse: boolean;
  pitchShiftSt?: number;
}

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
  // Group D: Acoustic Steel Guitar
  bodyResonancePct?: number; // 0..100
  pickAttackBrightness?: number; // 0..100
  stringSqueakVol?: number; // 0..100
  releaseDampingPct?: number; // 0..100
  // Group D: Clean Electric Guitar
  ampPickup?: GuitarPickupMode;
  springReverbMix?: number; // 0..100
  ampBass?: number; // 0..10
  ampMid?: number; // 0..10
  ampTreble?: number; // 0..10
  // Group D: Orchestral String Ensemble
  swellAttackSec?: number; // 0.05..4.0 sec
  ensembleStereoWidth?: number; // 0..100
  warmthTiltDb?: number; // -6..+6 dB
  bowFrictionNoise?: number; // 0..100
  ccExpression?: number; // 0..127
  // Group D: Solo Violin / Cello
  soloVoice?: SoloStringVoice;
  vibratoRateHz?: number; // 1.0..9.0 Hz
  vibratoDepthCents?: number; // 0..60 cents
  bowPressurePct?: number; // 0..100
  portamentoMs?: number; // 0..450 ms
  // Group D: Symphonic Brass Section
  brassAttackSnap?: number; // 0..100
  brillianceEdgePct?: number; // 0..100
  roomMicDistance?: number; // 0..100
  brassReleaseSec?: number; // 0.05..2.5 sec
  // Group D: World Plucks (Sitar / Koto / Kalimba)
  worldVoice?: WorldPluckVoice;
  bridgeBuzzPct?: number; // 0..100
  pitchBendRangeSt?: number; // 1..12 semitones
  worldDecaySec?: number; // 0.2..6.0 sec
  sympatheticResonanceMix?: number; // 0..100
  // Group E: Vocal Chop & Loop Slicer
  vocalSampleName?: string;
  vocalPeaks?: number[];
  vocalTotalBeats?: number; // e.g. 4 beats (1 bar)
  vocalGridSnap?: VocalSliceGrid;
  vocalSliceMarkers?: number[]; // normalized 0..1 interior transient positions (sorted)
  vocalSlices?: VocalSliceRegion[]; // markers.length + 1 regions
  selectedVocalSliceIndex?: number;
  vocalBpmSync?: boolean;
  vocalPitchSemitones?: number; // -12..+12
  vocalFormantSemitones?: number; // -12..+12
  vocalCrossfadeMs?: number; // 0..50 ms
  // Flagship Master Synth: Aether Wave
  aetherWave?: AetherWaveSettings;
  // Flagship Rust ReelSynth-Compatible Synth: AbleReel Pro
  ableReelPro?: AbleReelPreset;
}

export type AetherTab = 'OSC' | 'MATRIX' | 'FX' | 'ADV';

export type AetherWarpMode =
  | 'Off'
  | 'Sync'
  | 'FM'
  | 'Bend +'
  | 'Bend -'
  | 'PWM'
  | 'Harmonic Stretch';

export type AetherFilterModel =
  | 'Analog LP 12dB'
  | 'Analog LP 24dB'
  | 'High-Pass'
  | 'Band-Pass'
  | 'Notch'
  | 'Comb Filter'
  | 'Formant (A-E-I-O-U)';

export type AetherNoiseType =
  | 'Tape Hiss'
  | 'Vinyl Crackle'
  | 'Attack Transient'
  | 'Pure Sub Sine';

export type AetherLfoSyncRate = '1/1' | '1/2' | '1/4' | '1/8' | '1/16' | '1/16T';
export type AetherLfoMode = 'Trigger' | 'Envelope' | 'Sync';

export type AetherModSourceId =
  | 'env_1'
  | 'env_2'
  | 'env_3'
  | 'lfo_1'
  | 'lfo_2'
  | 'lfo_3'
  | 'lfo_4'
  | 'macro_1'
  | 'macro_2'
  | 'macro_3'
  | 'macro_4';

export type AetherModTargetId =
  | 'osc1_pos'
  | 'osc1_warp'
  | 'osc1_detune'
  | 'osc1_level'
  | 'osc2_pos'
  | 'osc2_warp'
  | 'osc2_detune'
  | 'osc2_level'
  | 'osc3_pos'
  | 'osc3_warp'
  | 'osc3_detune'
  | 'osc3_level'
  | 'noise_level'
  | 'f1_cutoff'
  | 'f1_res'
  | 'f1_drive'
  | 'f1_mix'
  | 'f2_cutoff'
  | 'f2_res'
  | 'f2_drive'
  | 'f2_mix';

export interface AetherOscState {
  enabled: boolean;
  wavetableName: string;
  position: number; // 0..100 (Sine -> Jagged harmonics)
  warpMode: AetherWarpMode;
  warpAmount: number; // 0..100
  unisonVoices: number; // 1..16
  unisonDetune: number; // 0..100
  level: number; // 0..100
  pan: number; // -1..+1
  semitone: number; // -24..+24
}

export interface AetherFilterState {
  enabled: boolean;
  model: AetherFilterModel;
  cutoffHz: number; // 20..18000
  resonance: number; // 0..100
  drive: number; // 0..100
  keytrackPct: number; // 0..100
  mix: number; // 0..100
  routes: {
    osc1: boolean;
    osc2: boolean;
    osc3: boolean;
    smp: boolean;
    serial1To2?: boolean;
  };
}

export interface AetherEnvelopeState {
  id: 'env_1' | 'env_2' | 'env_3';
  label: string;
  delaySec: number; // 0..1.5
  attackSec: number; // 0.002..4.0
  holdSec: number; // 0..2.0
  decaySec: number; // 0.01..4.0
  sustainPct: number; // 0..100
  releaseSec: number; // 0.01..5.0
  attackCurve: number; // -1..+1
  decayCurve: number; // -1..+1
}

export interface AetherLfoState {
  id: 'lfo_1' | 'lfo_2' | 'lfo_3' | 'lfo_4';
  label: string;
  rateSync: AetherLfoSyncRate;
  mode: AetherLfoMode;
  points: Array<{ x: number; y: number }>; // normalized 0..1 points
}

export interface AetherModRoute {
  id: string;
  source: AetherModSourceId;
  target: AetherModTargetId;
  amount: number; // -1..+1
  bipolar: boolean;
  enabled: boolean;
}

export interface AetherFxModuleState {
  chorusEnabled: boolean;
  chorusMix: number;
  ottEnabled: boolean;
  ottDepth: number;
  distEnabled: boolean;
  distDrive: number;
  delayEnabled: boolean;
  delayMix: number;
  reverbEnabled: boolean;
  reverbMix: number;
  eqEnabled: boolean;
  eqHighGainDb: number;
}

export type MasterFxId =
  | 'parametric_eq'
  | 'dynamic_compressor'
  | 'multiband_dynamics'
  | 'brickwall_limiter'
  | 'multimode_distortion'
  | 'tape_saturator'
  | 'bitcrusher'
  | 'algorithmic_reverb'
  | 'pingpong_delay'
  | 'hyper_dimension'
  | 'chorus_phaser'
  | 'stereo_imager'
  | 'graillon_vocal';

export type MasterFxCategory =
  | 'Dynamics & EQ'
  | 'Distortion & Saturation'
  | 'Time, Space & Modulation';

export interface EqBandState {
  id: 1 | 2 | 3 | 4;
  enabled: boolean;
  freqHz: number; // 20..20000
  gainDb: number; // -18..+18
  q: number; // 0.3..12
  type: 'lowshelf' | 'peaking' | 'highshelf';
}

export interface MasterFxCardState {
  instanceId: string;
  effectId: MasterFxId;
  enabled: boolean;
  collapsed: boolean;
  presetName: string;
  inputGainDb: number; // -24..+24
  outputGainDb: number; // -24..+24
  mix: number; // 0..100
  activeSlot: 'A' | 'B';
  paramsA: Record<string, number | boolean | string>;
  paramsB: Record<string, number | boolean | string>;
  eqBandsA?: EqBandState[];
  eqBandsB?: EqBandState[];
  ableEqProA?: AbleEqProState;
  ableEqProB?: AbleEqProState;
  ableCompProA?: AbleCompProState;
  ableCompProB?: AbleCompProState;
}

export interface MasterFxCardNode extends MasterFxCardState {
  kind: 'effect';
}

export interface MasterFxMacroAssignment {
  cardInstanceId: string;
  paramKey: string;
  amount: number; // -1..+1 scaled across range
}

export interface MasterFxMacroKnob {
  id: 'macro_1' | 'macro_2' | 'macro_3' | 'macro_4';
  label: string;
  value: number; // 0..100
  mappings: MasterFxMacroAssignment[];
}

export interface MasterFxRackGroup {
  kind: 'rack';
  instanceId: string;
  name: string;
  enabled: boolean;
  collapsed: boolean;
  parallelMix: number; // 0..100 Dry/Parallel Wet chain mixer
  macros: [MasterFxMacroKnob, MasterFxMacroKnob, MasterFxMacroKnob, MasterFxMacroKnob];
  children: MasterFxCardNode[];
}

export type MasterFxChainNode = MasterFxCardNode | MasterFxRackGroup;

export interface AetherWaveSettings {
  activeTab: AetherTab;
  patchName: string;
  oscs: [AetherOscState, AetherOscState, AetherOscState];
  noise: {
    enabled: boolean;
    type: AetherNoiseType;
    level: number; // 0..100
    tone: number; // 0..100
    toFilter1: boolean;
  };
  filters: [AetherFilterState, AetherFilterState];
  envelopes: [AetherEnvelopeState, AetherEnvelopeState, AetherEnvelopeState];
  selectedEnvIndex: number;
  lfos: [AetherLfoState, AetherLfoState, AetherLfoState, AetherLfoState];
  selectedLfoIndex: number;
  macros: [
    { id: 'macro_1'; label: string; value: number },
    { id: 'macro_2'; label: string; value: number },
    { id: 'macro_3'; label: string; value: number },
    { id: 'macro_4'; label: string; value: number },
  ];
  modRoutes: AetherModRoute[];
  fx: AetherFxModuleState;
  fxChain?: MasterFxChainNode[];
  adv: {
    oversampling: '1x' | '2x' | '4x';
    polyphony: number;
    voiceMode: 'Poly' | 'Mono' | 'Legato';
    interpolation: 'Linear' | 'Cubic' | 'Spectral';
    stereoWidthPct: number;
    pitchBendRangeSt: number;
  };
}

export type InstrumentSymbolId =
  | 'piano'
  | 'synth'
  | 'bass'
  | 'guitar'
  | 'electric_guitar'
  | 'strings'
  | 'brass'
  | 'woodwind'
  | 'sax'
  | 'drums'
  | 'percussion'
  | 'sub808'
  | 'pad'
  | 'arp'
  | 'bell'
  | 'vocal'
  | 'choir'
  | 'organ'
  | 'pluck'
  | 'harp'
  | 'sampler'
  | 'loop'
  | 'fx'
  | 'bus';

export type ModulatorKind = 'lfo' | 'env_follower';
export type LfoWaveform = 'sine' | 'triangle' | 'saw' | 'square';
export type ModSyncDivision = '1/1' | '1/2' | '1/4' | '1/8' | '1/16' | '1/32';

export interface ModulatorMapping {
  id: string;
  targetTrackId: string;
  targetKey: string; // e.g. 'track:volume', 'track:pan', 'fx:filterCutoff', 'fx:reverbMix', 'vst:<instanceId>:<paramId>'
  targetLabel: string;
  min: number;
  max: number;
  depthPct: number; // -100 to +100
}

export interface ModulatorDevice {
  id: string;
  kind: ModulatorKind;
  name: string;
  enabled: boolean;
  // LFO controls
  rateHz: number; // 0.05 to 20 Hz
  syncEnabled: boolean;
  syncDivision: ModSyncDivision;
  waveform: LfoWaveform;
  depth: number; // 0 to 1 (0..100%)
  phaseDeg: number; // 0 to 360
  jitter: number; // 0 to 1 (0..100%)
  // Envelope Follower controls
  envSourceTrackId: string; // 'self' | 'master' | <trackId>
  attackMs: number; // 1 to 200
  releaseMs: number; // 10 to 1000
  sensitivity: number; // 0.1 to 4.0
  // Target mappings
  mappings: ModulatorMapping[];
}

// Universal Knobs & Full-Detail Automation Types
export type UniversalKnobPolarity = 'unipolar' | 'bipolar';

export interface UniversalKnobTarget {
  id: string;
  targetTrackId: string; // track id or 'master'
  paramPath: string; // e.g. 'track:volume', 'track:pan', 'fx:filterCutoff', 'fx:reverbMix', 'fx:drive', 'send:A', 'vst:<inst>:<param>'
  label: string;
  min: number; // 0..1 normalized or domain min
  max: number;
  polarity: UniversalKnobPolarity;
}

export interface UniversalMacroKnob {
  id: string;
  label: string;
  color: string;
  value: number; // 0..1
  defaultValue: number; // 0..1
  kind: 'macro' | 'character';
  characterKey?: 'filter' | 'tone' | 'drive' | 'space' | 'width' | 'punch';
  targets: UniversalKnobTarget[];
}

export type AutomationCurveType = 'linear' | 'scurve' | 'exp' | 'step';
export type AutomationRecordMode = 'off' | 'touch' | 'latch' | 'write';

export interface AutomationPoint {
  id: string;
  beat: number;
  value: number; // normalized 0..1
  curve: AutomationCurveType;
  tension: number; // -1..+1
}

export interface AutomationLane {
  id: string;
  trackId: string; // track id or 'master' or 'universal'
  paramId: string; // e.g. 'track:volume', 'track:pan', 'track:mute', 'fx:filterCutoff', 'send:A', 'uknob:<id>', 'vst:<inst>:<param>'
  paramLabel: string;
  min: number;
  max: number;
  unit?: string;
  expanded: boolean;
  bypassed: boolean;
  color?: string;
  points: AutomationPoint[];
}

// Ultimate Sequencer Types
export type SeqClockDivider =
  | '1/4'
  | '1/8'
  | '1/16'
  | '1/32'
  | '1/64'
  | '1/8T'
  | '1/16T'
  | '1/8D'
  | '1/16D'
  | '5:4'
  | '7:8'
  | '3:4';

export type SeqDirection = 'forward' | 'reverse' | 'pingpong' | 'random';
export type SeqSourceMode = 'drum_pad' | 'slice' | 'synth' | 'soundfont' | 'audio_file';
export type SeqCondition = 'always' | '1:2' | '2:2' | '1:4' | '2:4' | '3:4' | '4:4' | 'fill' | '!fill' | 'first';
export type SeqPatternSlotId = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H';
export type SeqSubLaneType = 'velocity' | 'probability' | 'ratchet' | 'micro' | 'gate' | 'pitch' | 'plock';

export interface SeqStepPLocks {
  cutoffHz?: number;
  decaySec?: number;
  pan?: number;
  drive?: number;
  reverbSend?: number;
}

export interface SeqStep {
  active: boolean;
  velocity: number; // 1..127
  probability: number; // 0..100
  ratchet: number; // 1..8
  ratchetPitchRamp: number; // -12..+12 st across sub-hits
  ratchetVelRamp: number; // -100..+100 %
  microTiming: number; // -50..+50 % of step
  gatePct: number; // 1..400 %
  pitchSt: number; // -24..+24 st
  condition: SeqCondition;
  pLocks: SeqStepPLocks;
}

export interface SeqLane {
  id: string;
  name: string;
  color: string;
  sourceMode: SeqSourceMode;
  padIndex?: number;
  sliceIndex?: number;
  midiNote: number; // 36..84
  mute: boolean;
  solo: boolean;
  volume: number; // 0..1.2
  pan: number; // -1..1
  pitchOffset: number; // -24..+24
  filterCutoff: number; // 60..18000
  swingPct: number; // 0..100
  stepCount: number; // 1..512+ (expandable)
  clockDivider: SeqClockDivider;
  direction: SeqDirection;
  euclideanPulses: number;
  euclideanRotation: number;
  customAudioBufferId?: string;
  customAudioName?: string;
  customAudioPeaks?: number[];
  customAudioDurationSec?: number;
  steps: SeqStep[];
}

export interface SeqPatternSlot {
  name: string;
  lanes: SeqLane[];
}

export interface UltimateSequencerState {
  enabled: boolean;
  activePattern: SeqPatternSlotId;
  patternChain: SeqPatternSlotId[];
  globalSwingPct: number; // 0..100
  fillActive: boolean;
  lockToScale: boolean;
  scaleRoot: number; // 0..11
  scaleMode: string;
  activeSubLane: SeqSubLaneType;
  patterns: Record<SeqPatternSlotId, SeqPatternSlot>;
}

// Master Dual-Stage Soft Clipper & True-Peak Brickwall Limiter
export type SoftClipperKnee = 'soft_analog' | 'medium_punch' | 'hard_clip';

export interface MasterLimiterClipperState {
  softClipEnabled: boolean;
  softClipKnee: SoftClipperKnee;
  softClipThresholdDb: number; // -18..0
  softClipDriveDb: number; // 0..+18
  softClipHarmonics: number; // 0..100
  limiterEnabled: boolean;
  limiterDriveDb: number; // 0..+24
  limiterCeilingDb: number; // -6..0 (e.g. -0.3 or -1.0)
  limiterLookaheadMs: number; // 0..5
  limiterReleaseMs: number; // 5..400
  limiterAutoRelease: boolean;
  limiterStereoLinkPct: number; // 0..100
  autoSafetyClamp: boolean;
}

export type ReturnSlotLetter = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H' | 'I' | 'J' | 'K' | 'L';

export type AudioInputChannelMode = 'mono-left' | 'mono-right' | 'stereo';
export type AudioInputMonitoringMode = 'off' | 'auto' | 'in';

export type MixerPanMode = 'balance' | 'split';
export type CrossfaderAssign = 'none' | 'A' | 'B';
export type MixerWidthMode = 'compact' | 'standard' | 'wide';
export type MixerMeterMode = 'led' | 'waveform';

export interface ChannelConsoleEqState {
  enabled: boolean;
  hpfHz: number; // 20..500
  lowGainDb: number; // -15..+15
  midFreqHz: number; // 180..7500
  midGainDb: number; // -15..+15
  highGainDb: number; // -15..+15
}

export interface VcaGroup {
  id: string;
  name: string;
  color: string;
  volume: number; // 0..1.2 (1.0 = unity 0dB scaling)
  mute: boolean;
  solo: boolean;
}

export interface MixerSnapshotTrackState {
  volume: number;
  pan: number;
  panLeft?: number;
  panRight?: number;
  panMode?: MixerPanMode;
  relativeTrimDb?: number;
  mute: boolean;
  solo: boolean;
  soloSafe?: boolean;
  inputGainDb?: number;
  stereoSeparation?: number;
  phaseInvert?: boolean;
  delayMs?: number;
  fxBypassed?: boolean;
  crossfaderAssign?: CrossfaderAssign;
  outputTargetId?: string;
  sends?: Record<string, TrackSendConfig>;
}

export interface MixerSnapshot {
  id: string;
  name: string;
  timestamp?: number;
  isolatedTrackIds: string[];
  tracks: Record<string, MixerSnapshotTrackState>;
  masterVolume: number;
}

export interface ChannelStripPreset {
  id: string;
  name: string;
  category?: string;
  createdAt?: number;
  inputGainDb?: number;
  phaseInvert?: boolean;
  stereoSeparation?: number;
  consoleEq?: ChannelConsoleEqState;
  consoleCompDrive?: number;
  fx: Partial<TrackEffects>;
  masterFxChain: MasterFxChainNode[];
  postFaderFxStartIndex?: number;
  vstPlugins?: VstPluginInstance[];
}

export interface MixerViewMatrixState {
  showIo: boolean;
  showRoutingStrings: boolean;
  showFxSlots: boolean;
  showConsoleStrip: boolean;
  showTrackDelay: boolean;
  showCrossfader: boolean;
  showAllStrings: boolean;
  stringsOpacity: number; // 0.15..1.0
  meterMode: MixerMeterMode;
  widthMode: MixerWidthMode;
  dockSide: 'left' | 'right';
  showCurrentTrack: boolean;
  relativeTrimMode: boolean;
}

export interface MasterControlRoomState {
  monoCheck: boolean;
  dimEnabled: boolean;
  dimDb: number; // e.g. -20
  referenceActive: boolean;
  referenceTrackId?: string | null;
  referenceLabel?: string | null;
  referenceVolume?: number; // 0..1.2
}

export interface Track {
  id: string;
  name: string;
  type: TrackType;
  color: string;
  solidMatte?: boolean;
  instrumentSymbol?: InstrumentSymbolId;
  // Live Audio / Vocal Recording Input Routing
  recordArmed?: boolean;
  inputDeviceId?: string;
  inputChannelMode?: AudioInputChannelMode;
  inputMonitoring?: AudioInputMonitoringMode;
  inputGain?: number; // 0.25 .. 4.0 linear preamp trim (default 1.0)
  inputEchoCancellation?: boolean;
  // Grouping hierarchy (supports nested groups)
  isGroup?: boolean;
  groupId?: string | null;
  isGroupCollapsed?: boolean;
  // Return bus slot (when type === 'return')
  returnSlot?: ReturnSlotLetter;
  // Send levels to Return A..L or sidechain/send target tracks (keyed by target track id)
  sends?: Record<string, TrackSendConfig>;
  mixerChannel?: number;
  mixerDock?: 'left' | 'middle' | 'right';
  outputTargetId?: string; // 'master' or track/group id
  phaseInvert?: boolean;
  swapStereo?: boolean;
  stereoSeparation?: number; // -1 (merged mono) .. 0 (neutral) .. +1 (wide separation)
  fxBypassed?: boolean;
  inputLatencyMs?: number; // PDC latency compensation (-50 .. +50 ms)
  prePostRecording?: 'pre' | 'post';
  volume: number; // 0 to 1.2
  pan: number; // -1 to 1
  panMode?: MixerPanMode;
  panLeft?: number; // -1 to 1 (split stereo left channel pan)
  panRight?: number; // -1 to 1 (split stereo right channel pan)
  relativeTrimDb?: number; // -12 to +12 dB trim over volume automation
  inputGainDb?: number; // -24 to +24 dB pre-fader console input trim
  mute: boolean;
  solo: boolean;
  soloSafe?: boolean;
  pflCue?: boolean;
  crossfaderAssign?: CrossfaderAssign;
  delayMs?: number; // -100 to +100 ms per-track delay
  notepad?: string;
  vcaGroupId?: string | null;
  consoleEq?: ChannelConsoleEqState;
  consoleCompDrive?: number; // 0 to 1 single-knob channel comp / console drive
  postFaderFxStartIndex?: number; // Cubase-style Pre/Post divider index in masterFxChain
  // Instrument preset
  instrumentType: 'lead' | 'bass' | 'pad' | 'keys' | 'piano' | 'rhodes' | 'pluck' | 'harpsichord' | 'organ' | 'guitar' | 'strings' | 'brass' | 'drums' | 'vocal' | 'sampler' | 'synth' | 'custom' | 'empty' | 'none';
  keyInstrumentId?: KeyInstrumentId;
  instrumentSettings?: KeyInstrumentSettings;
  waveform: 'sawtooth' | 'square' | 'triangle' | 'sine';
  attack: number;
  decay?: number;
  sustain?: number;
  release: number;
  customPresetName?: string;
  soundfontInstrumentId?: string;
  gmBank?: number;
  gmProgram?: number;
  sampleBufferId?: string; // for chromatic playable sample instruments
  sampleFileName?: string;
  samplePeaks?: number[];
  sampleTrimStart?: number; // 0 to 1
  sampleTrimEnd?: number; // 0 to 1
  sampleDurationSeconds?: number;
  samplePitchSemitones?: number; // -24 to +24
  samplePlaybackMode?: 'classic' | 'oneshot';
  sampleReverse?: boolean;
  sampleGain?: number; // 0 to 1.5 linear clip/sample gain (default 1.0 = 0 dB)
  sampleFadeInNorm?: number; // 0 to 0.95 fraction of active trimmed slice
  sampleFadeOutNorm?: number; // 0 to 0.95 fraction of active trimmed slice
  sampleFadeInCurve?: WaveformFadeCurve;
  sampleFadeOutCurve?: WaveformFadeCurve;
  sampleDetectedBpm?: number;
  sampleDetectedKey?: string;
  // Drum Rack pads, Kit & Slicer
  drumPads?: DrumPad[];
  drumKitName?: '808' | '909' | 'acoustic' | 'lofi' | 'empty' | string;
  slicer?: DrumSlicerConfig;
  // Ultimate Sequencer flagship state
  isSequencerTrack?: boolean;
  sequencer?: UltimateSequencerState;
  // UI Display Height
  trackHeight?: number;
  // Simple FX
  fx: TrackEffects;
  customKnobLabels?: Record<string, string>;
  // Modulators (LFO & Envelope Follower)
  modulators?: ModulatorDevice[];
  // Per-track inline automation lanes (synced to audio engine)
  automationLanes?: AutomationLane[];
  // Unified Master FX Rack Device Strip Chain
  masterFxChain?: MasterFxChainNode[];
  // VST Plugins (Inserts & Instrument)
  vstPlugins?: VstPluginInstance[];
  activeVstInstrument?: VstPluginInstance;
  // Built-in Clip Envelopes & Expression state (per-track/clip)
  clipEnvelopes?: ClipEnvelopeLane[];
  clipEnvelopeState?: ClipEnvelopeEditorState;
  // Built-In Pitch / Vocal Editor state
  pitchEditorState?: PitchEditorSessionState;
  pitchEditorCommitted?: boolean;
  // Data
  notes: MidiNote[]; // for MIDI tracks
  audioClip?: AudioClipData; // legacy single audio clip
  audioClips?: AudioClipData[]; // multiple movable/sliceable audio clips per lane
  midiClips?: MidiClipData[]; // multiple movable/sliceable MIDI clips per lane
  clipStartBeat?: number; // legacy single MIDI clip start
  clipDurationBeats?: number; // legacy single MIDI clip duration
}

export type TimelineMarkerType = 'section' | 'checkpoint' | 'tempo';

export type MarkerJumpQuantize = 'off' | '1/4' | '1/2' | '1bar' | '4bars';

export interface TimelineMarker {
  id: string;
  beat: number;
  name: string;
  color: string;
  type: TimelineMarkerType;
  note?: string;
  bpm?: number;
  timeSignature?: [number, number];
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
  automationVisible?: boolean;
  automationRecordMode?: AutomationRecordMode;
  automationLanes?: AutomationLane[];
  universalKnobs?: UniversalMacroKnob[];
  masterFxChain?: MasterFxChainNode[];
  masterDynamics?: MasterLimiterClipperState;
  musicalKey?: { root: number; scale: string };
  timelineMarkers?: TimelineMarker[];
  markerJumpQuantize?: MarkerJumpQuantize;
  markerGuidesVisible?: boolean;
  vcaGroups?: VcaGroup[];
  vcaGroupsSuspended?: boolean;
  spilledBusId?: string | null;
  faderFlipBusId?: string | null;
  crossfaderPosition?: number; // -1 (A) to +1 (B)
  mixerViewMatrix?: MixerViewMatrixState;
  mixerSnapshots?: MixerSnapshot[];
  activeMixerSnapshotId?: string | null;
  channelStripPresets?: ChannelStripPreset[];
  masterControlRoom?: MasterControlRoomState;
}
