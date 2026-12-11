export type AbleCompStyle =
  | 'clean_vca'
  | 'punchy_fet'
  | 'smooth_optical'
  | 'bus_glue'
  | 'ott_3band'
  | 'vocal_leveler'
  | 'pumping';

export type AbleCompSignalSource =
  | 'drum_loop'
  | 'sub_vocal'
  | 'master_mix'
  | 'dynamic_pluck';

export type AbleCompStereoMode =
  | 'stereo'
  | 'mid_only'
  | 'side_only'
  | 'ms_balance';

export type AbleCompViewDensity = 'standard' | 'expanded';

export type AbleCompOversampling = '1x' | '2x' | '4x';

export type AbleCompPresetCategory =
  | 'Drums & Punch'
  | 'Vocal Glue'
  | '3-Band OTT Smash'
  | 'Bus & Master'
  | 'Sidechain Pump';

export type AbleCompRackViewMode = 'compact' | 'expanded';

export type AbleCompBayPane = 'curve' | 'sc' | 'split';

export interface AbleCompOttBandState {
  solo: boolean;
  mute: boolean;
  gainDb: number; // -12..+12
}

export interface AbleCompProState {
  bypassed: boolean;
  style: AbleCompStyle;
  presetName: string;
  signalSource: AbleCompSignalSource;
  viewDensity: AbleCompViewDensity;
  rackViewMode?: AbleCompRackViewMode;
  rackWidthPx?: number;
  analyzerHeightPx?: number;
  bayPane?: AbleCompBayPane;
  oversampling: AbleCompOversampling;
  autoGain: boolean;
  allButtonsIn: boolean;

  // Core dynamics
  thresholdDb: number; // -60..0
  ratio: number; // 1..20 (20.5 = Inf:1)
  kneeDb: number; // 0..24
  attackMs: number; // 0.05..250
  releaseMs: number; // 5..2500
  autoRelease: boolean;
  makeupGainDb: number; // -12..+24
  rangeDb: number; // -48..0 (max GR cap, 0 = no limit or -48..0)
  mixPct: number; // 0..100

  // 3-Band OTT controls
  ottUpwardPct: number; // 0..100
  ottDownwardPct: number; // 0..100
  ottTimePct: number; // 10..250
  ottLowMidHz: number; // 40..600
  ottMidHighHz: number; // 800..8000
  ottBands: {
    low: AbleCompOttBandState;
    mid: AbleCompOttBandState;
    high: AbleCompOttBandState;
  };

  // Sidechain, Stereo & Lookahead drawer
  scDrawerOpen: boolean;
  scHpfHz: number; // 20..1000
  scLpfHz: number; // 1000..20000
  scExternal: boolean;
  scAudition: boolean;
  stereoLinkPct: number; // 0..100
  stereoMode: AbleCompStereoMode;
  msBalancePct: number; // -100..100 (Mid <-> Side)
  lookaheadMs: number; // 0..10
  holdMs: number; // 0..100
}

export interface AbleCompPreset {
  id: string;
  name: string;
  category: AbleCompPresetCategory;
  description: string;
  patch: Partial<AbleCompProState>;
}
