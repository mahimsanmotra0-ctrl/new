export type AbleEqFilterShape =
  | 'bell'
  | 'lowshelf'
  | 'highshelf'
  | 'lowcut'
  | 'highcut'
  | 'notch'
  | 'bandpass'
  | 'tiltshelf'
  | 'flattilt'
  | 'allpass';

export type AbleEqSlope = 6 | 12 | 18 | 24 | 36 | 48 | 72 | 96;

export type AbleEqStereoMode = 'stereo' | 'mid' | 'side' | 'left' | 'right';

export type AbleEqPhaseMode = 'zero_latency' | 'natural_phase' | 'linear_phase';

export type AbleEqLinearRes = 'low' | 'medium' | 'high';

export type AbleEqCharacterMode =
  | 'clean_digital'
  | 'warm_tube'
  | 'console_ssl'
  | 'pultec_trick';

export type AbleEqQMode = 'symmetric' | 'proportional';

export type AbleEqAnalyzerResolution = 'low' | 'medium' | 'high' | 'max';

export interface AbleEqBand {
  id: string;
  number: number; // 1..24
  enabled: boolean; // false = band bypassed
  solo: boolean;
  invertGain: boolean;
  freqHz: number; // 10..24000
  gainDb: number; // -30..+30
  q: number; // 0.1..30
  qMode: AbleEqQMode;
  shape: AbleEqFilterShape;
  slope: AbleEqSlope;
  stereoMode: AbleEqStereoMode;
  dynamicEnabled: boolean;
  dynamicRangeDb: number; // -24..+24
  dynamicThresholdDb: number; // -60..0
  autoThreshold: boolean;
  attackMs: number; // 0.1..200
  releaseMs: number; // 5..1000
  sidechainTrackId: string; // 'self' | <trackId>
  spectralEnabled: boolean;
  spectralDensity: number; // 0..100
  midiTrackEnabled?: boolean;
  midiSourceTrackId?: 'self' | string;
  midiHarmonicRatio?: 0.5 | 1 | 2 | 3 | 4;
  midiGlideMs?: number;
  color: string;
}

export interface AbleEqAnalyzerSettings {
  showPreEq: boolean;
  showPostEq: boolean;
  showSidechain: boolean;
  peakHold: boolean;
  tiltDbOct: 0 | 3 | 4.5;
  resolution: AbleEqAnalyzerResolution;
  speed: number; // 0.2..0.95
  frozen: boolean;
  collisionTrackId: string | null;
}

export interface AbleEqMatchState {
  referenceName: string | null;
  referenceSpectrumDb: number[] | null;
  targetSpectrumDb: number[] | null;
  matchAmountPct: number; // 0..100
  generatedBandIds: string[];
}

export interface AbleEqProState {
  bands: AbleEqBand[];
  selectedBandIds: string[];
  phaseMode: AbleEqPhaseMode;
  linearResolution: AbleEqLinearRes;
  characterMode: AbleEqCharacterMode;
  drivePct: number; // 0..100
  outputGainDb: number; // -24..+24
  phaseInvert: boolean;
  pan: number; // -1..+1
  autoGainEnabled: boolean;
  dryWetMix: number; // 0..100
  gainScalePct: number; // 0..200
  dbRange: 12 | 18 | 30;
  analyzer: AbleEqAnalyzerSettings;
  eqMatch: AbleEqMatchState;
}
