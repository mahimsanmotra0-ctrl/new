/**
 * AbleReel Pro — Flagship Rust ReelSynth-Compatible TypeScript Schema
 * Mirrors ReelSynth (MIT, github.com/reeldemo/reelsynth) 256-frame wavetable banks,
 * multi-oscillator engine, SVF filter, Bezier ADSR/LFO/RND modulators,
 * modulation matrix with Bezier remap curves, internal FX rack, and .reelpreset/.reelwt/reelpack interop.
 */

export type AbleReelTabId = 'voice' | 'wt_editor' | 'mod_matrix' | 'fx_rack';

export type AbleReelVisualMode = '3d' | '2d' | 'spectrum';

export type AbleReelWarpMode =
  | 'None'
  | 'Sync'
  | 'Bend +'
  | 'Bend -'
  | 'PWM'
  | 'FM Osc B'
  | 'RM'
  | 'Formant'
  | 'Quantize';

export type AbleReelFilterMode =
  | 'SVF Morph'
  | 'LP 12dB'
  | 'LP 24dB'
  | 'BP 12dB'
  | 'BP 24dB'
  | 'HP 12dB'
  | 'HP 24dB'
  | 'Notch'
  | 'Comb'
  | 'Formant';

export type AbleReelSubWaveform = 'Sine' | 'Triangle' | 'Saw' | 'Square';
export type AbleReelNoiseType = 'White' | 'Pink' | 'Tape Hiss' | 'Vinyl Crackle' | 'Metallic';

export type AbleReelLfoMode = 'Trigger' | 'Sync' | 'Envelope' | 'Sustain Loop';
export type AbleReelLfoPresetShape =
  | 'Sine'
  | 'Triangle'
  | 'Saw Up'
  | 'Saw Down'
  | 'Square'
  | 'Ramp'
  | 'Step Arp'
  | 'Sample & Hold';

export type AbleReelPresetCategory = 'Bass' | 'Lead' | 'Pad' | 'Pluck' | 'Keys' | 'FX';

export type AbleReelOversampling = '1x' | '2x' | '4x';

export type AbleReelMasterScopeMode = 'oscilloscope' | 'fft' | 'vectorscope';

export type AbleReelModSourceId =
  | 'env_1'
  | 'env_2'
  | 'env_3'
  | 'lfo_1'
  | 'lfo_2'
  | 'lfo_3'
  | 'lfo_4'
  | 'rnd_1'
  | 'rnd_2'
  | 'macro_1'
  | 'macro_2'
  | 'macro_3'
  | 'macro_4'
  | 'vel'
  | 'mod'
  | 'note'
  | 'aftertouch';

export type AbleReelModTargetId =
  | 'oscA_wtPos'
  | 'oscA_warp'
  | 'oscA_detune'
  | 'oscA_spread'
  | 'oscA_phase'
  | 'oscA_pan'
  | 'oscA_level'
  | 'oscA_fine'
  | 'oscB_wtPos'
  | 'oscB_warp'
  | 'oscB_detune'
  | 'oscB_spread'
  | 'oscB_phase'
  | 'oscB_pan'
  | 'oscB_level'
  | 'oscB_fine'
  | 'sub_level'
  | 'sub_tone'
  | 'sub_pan'
  | 'filter_cutoff'
  | 'filter_res'
  | 'filter_drive'
  | 'filter_morph'
  | 'filter_pan'
  | 'lfo1_rate'
  | 'lfo2_rate'
  | 'master_gain'
  | 'glide_ms'
  | 'fx_chorus_mix'
  | 'fx_ott_mix'
  | 'fx_dist_mix'
  | 'fx_delay_mix'
  | 'fx_reverb_mix'
  | 'fx_eq_mix';

export interface AbleReelWavetableKeyframe {
  frameIndex: number; // 0..255
  /** 128 normalized waveform samples [-1..1] for high-precision UI & export */
  samples: number[];
  /** 64 harmonic magnitudes [0..1] synchronized with samples */
  harmonics: number[];
}

export interface AbleReelWavetableBank {
  id: string;
  name: string;
  author: string;
  sourceFormat: 'reelwt' | 'vitaltable' | 'fxp' | 'wav' | 'builtin';
  frameCount: 256;
  keyframes: AbleReelWavetableKeyframe[];
}

export interface AbleReelOscState {
  id: 'oscA' | 'oscB';
  enabled: boolean;
  solo: boolean;
  mute: boolean;
  wavetableId: string;
  wavetableName: string;
  visualMode: AbleReelVisualMode;
  wtPos: number; // 0..255
  warpMode: AbleReelWarpMode;
  warpAmount: number; // 0..100
  octave: number; // -4..+4
  semitones: number; // -12..+12
  fineCents: number; // -100..+100
  unisonVoices: number; // 1..16
  detuneSpread: number; // 0..100
  stereoWidth: number; // 0..100
  phase: number; // 0..360 deg
  phaseRandom: number; // 0..100 %
  pan: number; // -1..+1
  level: number; // 0..100
}

export interface AbleReelSubNoiseState {
  enabled: boolean;
  solo: boolean;
  mute: boolean;
  subOctave: -2 | -1 | 0;
  subWaveform: AbleReelSubWaveform;
  noiseType: AbleReelNoiseType;
  subBlend: number; // 0 (pure sub) .. 100 (textured noise)
  tone: number; // 0..100
  pan: number; // -1..+1
  level: number; // 0..100
  directOut: boolean;
}

export interface AbleReelFilterState {
  enabled: boolean;
  mode: AbleReelFilterMode;
  cutoffHz: number; // 20..20000
  resonance: number; // 0..100
  drive: number; // 0..100
  morph: number; // 0..100 (LP <-> BP <-> HP for SVF Morph)
  keyTrackPct: number; // 0..100
  pan: number; // -1..+1
  routeOscA: boolean;
  routeOscB: boolean;
  routeSubNoise: boolean;
}

export interface AbleReelEnvelopeState {
  id: 'env_1' | 'env_2' | 'env_3';
  label: string;
  delaySec: number; // 0..4
  attackSec: number; // 0.001..16
  holdSec: number; // 0..4
  decaySec: number; // 0.001..16
  sustainPct: number; // 0..100
  releaseSec: number; // 0.001..32
  attackCurve: number; // -1 (log) .. 0 (linear) .. +1 (exp)
  decayCurve: number; // -1..+1
  releaseCurve: number; // -1..+1
  zoomSpanSec: number; // 0.5..32
}

export interface AbleReelLfoNode {
  x: number; // 0..1
  y: number; // 0..1
  curve?: number; // segment tension to next node (-1..+1)
}

export interface AbleReelLfoState {
  id: 'lfo_1' | 'lfo_2' | 'lfo_3' | 'lfo_4';
  label: string;
  mode: AbleReelLfoMode;
  syncTempo: boolean;
  tempoRate: string; // '1/32' .. '8 Bars'
  rateHz: number; // 0.05..100
  smooth: number; // 0..100
  delaySec: number; // 0..4
  riseSec: number; // 0..4
  phaseOffset: number; // 0..1
  stereoOffset: number; // -0.5..+0.5
  gridX: number; // 2..32
  gridY: number; // 2..16
  snapToGrid: boolean;
  points: AbleReelLfoNode[];
}

export interface AbleReelRandomState {
  id: 'rnd_1' | 'rnd_2';
  label: string;
  mode: 'Perlin' | 'Sample & Hold';
  rateHz: number; // 0.1..40
  slew: number; // 0..100
  bipolar: boolean;
  seed: number;
}

export interface AbleReelMacroState {
  id: 'macro_1' | 'macro_2' | 'macro_3' | 'macro_4';
  label: string;
  value: number; // 0..100
}

export interface AbleReelModCurvePoint {
  x: number; // 0..1
  y: number; // 0..1
  curve?: number; // -1..+1
}

export interface AbleReelModLink {
  id: string;
  source: AbleReelModSourceId;
  target: AbleReelModTargetId;
  amount: number; // -1..+1
  bipolar: boolean;
  bypassed: boolean;
  remapCurve: AbleReelModCurvePoint[];
}

export type AbleReelFxModuleType =
  | 'chorus'
  | 'multiband_ott'
  | 'distortion'
  | 'delay'
  | 'reverb'
  | 'eq';

export interface AbleReelFxModule {
  id: string;
  type: AbleReelFxModuleType;
  name: string;
  enabled: boolean;
  mix: number; // 0..100
  paramA: number; // 0..100 (e.g. Rate / Depth / Drive / Time / Decay / Low)
  paramB: number; // 0..100 (e.g. Spread / Thresh / Tone / Feedback / Damping / High)
  paramC: number; // 0..100 (optional 3rd macro inside module)
  modeLabel?: string;
}

export type AbleReelVoiceMode = 'Poly' | 'Mono' | 'Legato';

export interface AbleReelPreset {
  format: 'reelsynth-preset';
  version: 1;
  id: string;
  name: string;
  author: string;
  category: AbleReelPresetCategory;
  activeTab: AbleReelTabId;
  oversampling: AbleReelOversampling;
  voiceMode?: AbleReelVoiceMode;
  polyphony?: number; // 1..16
  pitchBendRange?: number; // 1..24 semitones
  masterLevel: number; // 0..100
  glideMs: number; // 0..2000
  pitchBend: number; // -1..+1
  modWheel: number; // 0..1
  scopeMode: AbleReelMasterScopeMode;
  oscA: AbleReelOscState;
  oscB: AbleReelOscState;
  subNoise: AbleReelSubNoiseState;
  filter: AbleReelFilterState;
  envelopes: [AbleReelEnvelopeState, AbleReelEnvelopeState, AbleReelEnvelopeState];
  selectedEnvIndex: 0 | 1 | 2;
  lfos: [AbleReelLfoState, AbleReelLfoState, AbleReelLfoState, AbleReelLfoState];
  selectedLfoIndex: 0 | 1 | 2 | 3;
  randoms: [AbleReelRandomState, AbleReelRandomState];
  macros: [AbleReelMacroState, AbleReelMacroState, AbleReelMacroState, AbleReelMacroState];
  modLinks: AbleReelModLink[];
  selectedModLinkId: string | null;
  fxRack: AbleReelFxModule[];
  customWavetables?: AbleReelWavetableBank[];
  activeEditorBankId?: string;
  activeEditorFrameIndex?: number;
  followDawTheme?: boolean;
}
