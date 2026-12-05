import {
  EqBandState,
  MasterFxCardNode,
  MasterFxCategory,
  MasterFxChainNode,
  MasterFxId,
  MasterFxMacroKnob,
  MasterFxRackGroup,
} from '../types/daw';
import {
  DEFAULT_GRAILLON_CONFIG,
  GRAILLON_FACTORY_PRESETS,
  graillonConfigToFxParams,
} from './graillonDsp';
import type { AbleEqProState } from '../types/ableEqPro';
import {
  ableEqProToLegacyBands,
  createAbleEqBand,
  createDefaultAbleEqProState,
  getAbleEqPdcLatency,
  renumberAbleEqBands,
} from './ableEqProDsp';

export interface MasterFxPresetDef {
  name: string;
  mix?: number;
  params: Record<string, number | boolean | string>;
  eqBands?: EqBandState[];
}

export interface MasterFxParamMeta {
  key: string;
  label: string;
  min: number;
  max: number;
  defaultValue: number;
  unit?: string;
}

export interface MasterFxCatalogItem {
  id: MasterFxId;
  name: string;
  shortName: string;
  category: MasterFxCategory;
  accentColor: string;
  subtitle: string;
  defaultMix: number;
  defaultParams: Record<string, number | boolean | string>;
  numericParams: MasterFxParamMeta[];
  presets: MasterFxPresetDef[];
}

export function createDefaultEqBands(): EqBandState[] {
  return [
    { id: 1, enabled: true, freqHz: 95, gainDb: 1.5, q: 0.75, type: 'lowshelf' },
    { id: 2, enabled: true, freqHz: 420, gainDb: -2.0, q: 1.4, type: 'peaking' },
    { id: 3, enabled: true, freqHz: 2600, gainDb: 2.5, q: 1.2, type: 'peaking' },
    { id: 4, enabled: true, freqHz: 9500, gainDb: 3.0, q: 0.8, type: 'highshelf' },
  ];
}

export const MASTER_FX_CATALOG: MasterFxCatalogItem[] = [
  // A. Dynamics & EQ
  {
    id: 'parametric_eq',
    name: 'Parametric EQ',
    shortName: 'EQ-4',
    category: 'Dynamics & EQ',
    accentColor: '#57d99f',
    subtitle: '4-Band + Frequency Response Curve',
    defaultMix: 100,
    defaultParams: { tilt: 0, analyzerEnabled: true },
    numericParams: [{ key: 'tilt', label: 'Spectral Tilt', min: -6, max: 6, defaultValue: 0, unit: 'dB' }],
    presets: [
      {
        name: '< Default >',
        mix: 100,
        params: { tilt: 0, analyzerEnabled: true },
        eqBands: createDefaultEqBands(),
      },
      {
        name: 'Vocal Air',
        mix: 100,
        params: { tilt: 1.5, analyzerEnabled: true },
        eqBands: [
          { id: 1, enabled: true, freqHz: 110, gainDb: -5.5, q: 0.85, type: 'lowshelf' },
          { id: 2, enabled: true, freqHz: 340, gainDb: -3.2, q: 1.8, type: 'peaking' },
          { id: 3, enabled: true, freqHz: 3400, gainDb: 3.8, q: 1.3, type: 'peaking' },
          { id: 4, enabled: true, freqHz: 12000, gainDb: 6.2, q: 0.7, type: 'highshelf' },
        ],
      },
      {
        name: 'Sub & Presence',
        mix: 100,
        params: { tilt: 0, analyzerEnabled: true },
        eqBands: [
          { id: 1, enabled: true, freqHz: 65, gainDb: 4.5, q: 0.9, type: 'lowshelf' },
          { id: 2, enabled: true, freqHz: 280, gainDb: -4.0, q: 2.0, type: 'peaking' },
          { id: 3, enabled: true, freqHz: 2200, gainDb: 2.5, q: 1.1, type: 'peaking' },
          { id: 4, enabled: true, freqHz: 10500, gainDb: 3.5, q: 0.75, type: 'highshelf' },
        ],
      },
    ],
  },
  {
    id: 'dynamic_compressor',
    name: 'Dynamic Compressor',
    shortName: 'COMP',
    category: 'Dynamics & EQ',
    accentColor: '#f59e0b',
    subtitle: 'Knee Transfer Curve · GR Meter · SC 100Hz',
    defaultMix: 100,
    defaultParams: {
      threshold: -18,
      ratio: 4,
      attack: 12,
      release: 140,
      knee: 4,
      autoMakeup: true,
      scFilter: true,
    },
    numericParams: [
      { key: 'threshold', label: 'Threshold', min: -48, max: 0, defaultValue: -18, unit: 'dB' },
      { key: 'ratio', label: 'Ratio', min: 1, max: 20, defaultValue: 4, unit: ':1' },
      { key: 'attack', label: 'Attack', min: 0.1, max: 100, defaultValue: 12, unit: 'ms' },
      { key: 'release', label: 'Release', min: 10, max: 1000, defaultValue: 140, unit: 'ms' },
      { key: 'knee', label: 'Knee', min: 0, max: 12, defaultValue: 4, unit: 'dB' },
    ],
    presets: [
      {
        name: '< Default >',
        mix: 100,
        params: { threshold: -18, ratio: 4, attack: 12, release: 140, knee: 4, autoMakeup: true, scFilter: true },
      },
      {
        name: 'Bus Glue 4:1',
        mix: 100,
        params: { threshold: -14, ratio: 4, attack: 30, release: 120, knee: 3, autoMakeup: true, scFilter: true },
      },
      {
        name: 'Drum Bus Smash',
        mix: 75,
        params: { threshold: -28, ratio: 10, attack: 2.5, release: 75, knee: 2, autoMakeup: true, scFilter: false },
      },
    ],
  },
  {
    id: 'multiband_dynamics',
    name: 'Multiband Dynamics',
    shortName: 'OTT',
    category: 'Dynamics & EQ',
    accentColor: '#c0a9cc',
    subtitle: 'OTT 3-Band Up/Down Expansion & Compression',
    defaultMix: 85,
    defaultParams: {
      depth: 65,
      time: 100,
      highUp: 32,
      highDown: 74,
      highIn: 1.5,
      highOut: 3.0,
      midUp: 28,
      midDown: 70,
      midIn: 0,
      midOut: 1.0,
      lowUp: 35,
      lowDown: 72,
      lowIn: 1.0,
      lowOut: 2.0,
    },
    numericParams: [
      { key: 'depth', label: 'Depth', min: 0, max: 100, defaultValue: 65, unit: '%' },
      { key: 'time', label: 'Time', min: 10, max: 250, defaultValue: 100, unit: '%' },
      { key: 'highOut', label: 'High Out', min: -12, max: 12, defaultValue: 3, unit: 'dB' },
      { key: 'midOut', label: 'Mid Out', min: -12, max: 12, defaultValue: 1, unit: 'dB' },
      { key: 'lowOut', label: 'Low Out', min: -12, max: 12, defaultValue: 2, unit: 'dB' },
    ],
    presets: [
      {
        name: '< Default >',
        mix: 85,
        params: {
          depth: 65, time: 100,
          highUp: 32, highDown: 74, highIn: 1.5, highOut: 3.0,
          midUp: 28, midDown: 70, midIn: 0, midOut: 1.0,
          lowUp: 35, lowDown: 72, lowIn: 1.0, lowOut: 2.0,
        },
      },
      {
        name: 'OTT Smash',
        mix: 100,
        params: {
          depth: 92, time: 55,
          highUp: 42, highDown: 62, highIn: 3.0, highOut: 5.5,
          midUp: 38, midDown: 60, midIn: 1.5, midOut: 2.5,
          lowUp: 40, lowDown: 65, lowIn: 2.0, lowOut: 3.5,
        },
      },
      {
        name: 'Gentle Sheen',
        mix: 50,
        params: {
          depth: 35, time: 145,
          highUp: 22, highDown: 80, highIn: 0, highOut: 2.0,
          midUp: 20, midDown: 78, midIn: 0, midOut: 0.5,
          lowUp: 24, lowDown: 78, lowIn: 0, lowOut: 1.0,
        },
      },
    ],
  },
  {
    id: 'brickwall_limiter',
    name: 'Brickwall Limiter',
    shortName: 'LIMIT',
    category: 'Dynamics & EQ',
    accentColor: '#ef4444',
    subtitle: 'Transient Shave Waveform · True Peak & LUFS',
    defaultMix: 100,
    defaultParams: { gainBoost: 4.5, ceiling: -0.1, release: 65 },
    numericParams: [
      { key: 'gainBoost', label: 'Gain Boost', min: 0, max: 18, defaultValue: 4.5, unit: 'dB' },
      { key: 'ceiling', label: 'Ceiling', min: -6, max: 0, defaultValue: -0.1, unit: 'dB' },
      { key: 'release', label: 'Release', min: 5, max: 400, defaultValue: 65, unit: 'ms' },
    ],
    presets: [
      { name: '< Default >', mix: 100, params: { gainBoost: 4.5, ceiling: -0.1, release: 65 } },
      { name: 'Streaming -1dBTP', mix: 100, params: { gainBoost: 6.0, ceiling: -1.0, release: 80 } },
      { name: 'Club Brickwall', mix: 100, params: { gainBoost: 10.5, ceiling: -0.1, release: 25 } },
    ],
  },

  // B. Distortion & Saturation
  {
    id: 'multimode_distortion',
    name: 'Multi-Mode Distortion',
    shortName: 'DIST',
    category: 'Distortion & Saturation',
    accentColor: '#f97316',
    subtitle: 'Tube · Soft · Hard · Sine Fold · Diode Shaper',
    defaultMix: 65,
    defaultParams: { mode: 'Tube', drive: 48, tilt: 2, prePost: 'Post' },
    numericParams: [
      { key: 'drive', label: 'Drive', min: 0, max: 100, defaultValue: 48, unit: '%' },
      { key: 'tilt', label: 'Tilt Tone', min: -12, max: 12, defaultValue: 2, unit: 'dB' },
    ],
    presets: [
      { name: '< Default >', mix: 65, params: { mode: 'Tube', drive: 48, tilt: 2, prePost: 'Post' } },
      { name: '808 Sine Fold', mix: 75, params: { mode: 'Fold', drive: 68, tilt: -3, prePost: 'Pre' } },
      { name: 'Hard Diode Grit', mix: 80, params: { mode: 'Diode', drive: 78, tilt: 4, prePost: 'Post' } },
    ],
  },
  {
    id: 'tape_saturator',
    name: 'Analog Tape & Tube Saturator',
    shortName: 'TAPE',
    category: 'Distortion & Saturation',
    accentColor: '#eab308',
    subtitle: 'Brushed Metal VU Needle · Glowing Filament',
    defaultMix: 80,
    defaultParams: { saturation: 42, warmth: 55, flutter: true, rolloff: 14500 },
    numericParams: [
      { key: 'saturation', label: 'Saturation', min: 0, max: 100, defaultValue: 42, unit: '%' },
      { key: 'warmth', label: 'Warmth / Bias', min: 0, max: 100, defaultValue: 55, unit: '%' },
      { key: 'rolloff', label: 'High-Cut', min: 4000, max: 20000, defaultValue: 14500, unit: 'Hz' },
    ],
    presets: [
      { name: '< Default >', mix: 80, params: { saturation: 42, warmth: 55, flutter: true, rolloff: 14500 } },
      { name: 'Studer 15 IPS Warm', mix: 70, params: { saturation: 32, warmth: 64, flutter: false, rolloff: 16500 } },
      { name: 'Dusty Cassette', mix: 90, params: { saturation: 74, warmth: 82, flutter: true, rolloff: 8200 } },
    ],
  },
  {
    id: 'bitcrusher',
    name: 'Bitcrusher / Lo-Fi Degrader',
    shortName: 'CRUSH',
    category: 'Distortion & Saturation',
    accentColor: '#e5989b',
    subtitle: 'Staircase Quantizer · Bits · Downsample · Noise',
    defaultMix: 70,
    defaultParams: { bits: 8, downsample: 6, jitter: 18, noiseBlend: 15 },
    numericParams: [
      { key: 'bits', label: 'Bits', min: 2, max: 16, defaultValue: 8, unit: 'bit' },
      { key: 'downsample', label: 'Downsample', min: 1, max: 32, defaultValue: 6, unit: 'x' },
      { key: 'jitter', label: 'Jitter', min: 0, max: 100, defaultValue: 18, unit: '%' },
      { key: 'noiseBlend', label: 'Vinyl Noise', min: 0, max: 100, defaultValue: 15, unit: '%' },
    ],
    presets: [
      { name: '< Default >', mix: 70, params: { bits: 8, downsample: 6, jitter: 18, noiseBlend: 15 } },
      { name: 'SP-1200 Crunch', mix: 80, params: { bits: 12, downsample: 3, jitter: 8, noiseBlend: 22 } },
      { name: '2-Bit Gameboy', mix: 100, params: { bits: 3, downsample: 14, jitter: 35, noiseBlend: 5 } },
    ],
  },

  // C. Time, Space & Modulation
  {
    id: 'algorithmic_reverb',
    name: 'Algorithmic Reverb',
    shortName: 'VERB',
    category: 'Time, Space & Modulation',
    accentColor: '#57d99f',
    subtitle: 'Wireframe 3D Acoustic Room · Decay Tail',
    defaultMix: 34,
    defaultParams: {
      algorithm: 'Hall',
      decay: 2.8,
      preDelay: 24,
      roomSize: 68,
      lowCut: 160,
      highCut: 8800,
    },
    numericParams: [
      { key: 'decay', label: 'Decay', min: 0.2, max: 15, defaultValue: 2.8, unit: 's' },
      { key: 'preDelay', label: 'Pre-Delay', min: 0, max: 250, defaultValue: 24, unit: 'ms' },
      { key: 'roomSize', label: 'Room Size', min: 10, max: 100, defaultValue: 68, unit: '%' },
      { key: 'lowCut', label: 'Low-Cut', min: 20, max: 800, defaultValue: 160, unit: 'Hz' },
      { key: 'highCut', label: 'High-Cut', min: 1500, max: 18000, defaultValue: 8800, unit: 'Hz' },
    ],
    presets: [
      {
        name: '< Default >',
        mix: 34,
        params: { algorithm: 'Hall', decay: 2.8, preDelay: 24, roomSize: 68, lowCut: 160, highCut: 8800 },
      },
      {
        name: 'Cathedral Hall',
        mix: 48,
        params: { algorithm: 'Shimmer', decay: 7.4, preDelay: 48, roomSize: 94, lowCut: 120, highCut: 11200 },
      },
      {
        name: 'Bright Vocal Plate',
        mix: 28,
        params: { algorithm: 'Plate', decay: 1.9, preDelay: 32, roomSize: 55, lowCut: 240, highCut: 12400 },
      },
    ],
  },
  {
    id: 'pingpong_delay',
    name: 'Stereo Ping-Pong Delay',
    shortName: 'DELAY',
    category: 'Time, Space & Modulation',
    accentColor: '#9be28f',
    subtitle: 'Staggered L/R Beat Tap Grid · Analog Filter',
    defaultMix: 32,
    defaultParams: {
      syncMode: true,
      leftTime: '1/4',
      rightTime: '3/16',
      leftMs: 375,
      rightMs: 280,
      link: false,
      feedback: 48,
      pingPong: true,
      bpFilter: 3200,
    },
    numericParams: [
      { key: 'feedback', label: 'Feedback', min: 0, max: 95, defaultValue: 48, unit: '%' },
      { key: 'bpFilter', label: 'BP Tone', min: 300, max: 12000, defaultValue: 3200, unit: 'Hz' },
      { key: 'leftMs', label: 'Left ms', min: 20, max: 1200, defaultValue: 375, unit: 'ms' },
      { key: 'rightMs', label: 'Right ms', min: 20, max: 1200, defaultValue: 280, unit: 'ms' },
    ],
    presets: [
      {
        name: '< Default >',
        mix: 32,
        params: {
          syncMode: true, leftTime: '1/4', rightTime: '3/16',
          leftMs: 375, rightMs: 280, link: false, feedback: 48, pingPong: true, bpFilter: 3200,
        },
      },
      {
        name: 'Dotted 1/8 Bounce',
        mix: 36,
        params: {
          syncMode: true, leftTime: '1/8', rightTime: '3/16',
          leftMs: 234, rightMs: 351, link: false, feedback: 56, pingPong: true, bpFilter: 2600,
        },
      },
      {
        name: 'Analog Dub Echo',
        mix: 45,
        params: {
          syncMode: false, leftTime: '1/4', rightTime: '1/4',
          leftMs: 420, rightMs: 438, link: true, feedback: 68, pingPong: false, bpFilter: 1450,
        },
      },
    ],
  },
  {
    id: 'hyper_dimension',
    name: 'Hyper / Dimension Expander',
    shortName: 'HYPER',
    category: 'Time, Space & Modulation',
    accentColor: '#4ea881',
    subtitle: '4 Detuned Voices + 4 Stereo Reflections',
    defaultMix: 60,
    defaultParams: { hyperRate: 1.8, hyperDetune: 42, hyperMix: 58, dimSize: 38, dimMix: 46 },
    numericParams: [
      { key: 'hyperRate', label: 'Hyper Rate', min: 0.1, max: 8, defaultValue: 1.8, unit: 'Hz' },
      { key: 'hyperDetune', label: 'Detune', min: 0, max: 100, defaultValue: 42, unit: '%' },
      { key: 'hyperMix', label: 'Hyper Mix', min: 0, max: 100, defaultValue: 58, unit: '%' },
      { key: 'dimSize', label: 'Dim Size', min: 0, max: 100, defaultValue: 38, unit: '%' },
      { key: 'dimMix', label: 'Dim Mix', min: 0, max: 100, defaultValue: 46, unit: '%' },
    ],
    presets: [
      { name: '< Default >', mix: 60, params: { hyperRate: 1.8, hyperDetune: 42, hyperMix: 58, dimSize: 38, dimMix: 46 } },
      { name: 'Supersaw Wall', mix: 80, params: { hyperRate: 2.6, hyperDetune: 72, hyperMix: 76, dimSize: 64, dimMix: 68 } },
      { name: 'Tight Room Spread', mix: 45, params: { hyperRate: 0.9, hyperDetune: 18, hyperMix: 25, dimSize: 28, dimMix: 62 } },
    ],
  },
  {
    id: 'chorus_phaser',
    name: 'Stereo Chorus / Phaser',
    shortName: 'MOD',
    category: 'Time, Space & Modulation',
    accentColor: '#d4a359',
    subtitle: 'Chorus Strand · Comb Phaser Notches',
    defaultMix: 52,
    defaultParams: { mode: 'Chorus', rate: 1.4, sync: false, depth: 64, feedback: 35, stages: 4 },
    numericParams: [
      { key: 'rate', label: 'Rate', min: 0.1, max: 10, defaultValue: 1.4, unit: 'Hz' },
      { key: 'depth', label: 'Depth', min: 0, max: 100, defaultValue: 64, unit: '%' },
      { key: 'feedback', label: 'Feedback', min: 0, max: 90, defaultValue: 35, unit: '%' },
    ],
    presets: [
      { name: '< Default >', mix: 52, params: { mode: 'Chorus', rate: 1.4, sync: false, depth: 64, feedback: 35, stages: 4 } },
      { name: '8-Stage Jet Phaser', mix: 68, params: { mode: 'Phaser', rate: 0.7, sync: true, depth: 86, feedback: 74, stages: 8 } },
      { name: 'Liquid Flanger', mix: 58, params: { mode: 'Flanger', rate: 0.45, sync: false, depth: 78, feedback: 62, stages: 4 } },
    ],
  },
  {
    id: 'stereo_imager',
    name: 'Stereo Imager & Goniometer',
    shortName: 'IMAGE',
    category: 'Time, Space & Modulation',
    accentColor: '#34d399',
    subtitle: 'Lissajous Phase Scope · Correlation · Bass Mono',
    defaultMix: 100,
    defaultParams: { width: 125, bassMonoHz: 115 },
    numericParams: [
      { key: 'width', label: 'Width', min: 0, max: 200, defaultValue: 125, unit: '%' },
      { key: 'bassMonoHz', label: 'Bass Mono', min: 20, max: 250, defaultValue: 115, unit: 'Hz' },
    ],
    presets: [
      { name: '< Default >', mix: 100, params: { width: 125, bassMonoHz: 115 } },
      { name: 'Mono Sub + Wide Air', mix: 100, params: { width: 155, bassMonoHz: 140 } },
      { name: 'Mono Check (0%)', mix: 100, params: { width: 0, bassMonoHz: 250 } },
    ],
  },
  {
    id: 'graillon_vocal',
    name: 'Graillon Vocal Shifter',
    shortName: 'GRAIL',
    category: 'Time, Space & Modulation',
    accentColor: '#34d399',
    subtitle: 'G2/G3/I2 · 12-Note Matrix · PTM · Doubler · Preamp',
    defaultMix: 100,
    defaultParams: graillonConfigToFxParams({ ...DEFAULT_GRAILLON_CONFIG, enabled: true }),
    numericParams: [
      { key: 'inertiaMs', label: 'Inertia', min: 0, max: 150, defaultValue: 28, unit: 'ms' },
      { key: 'snapAmount', label: 'Snap', min: 0, max: 100, defaultValue: 75, unit: '%' },
      { key: 'pitchShiftSt', label: 'Shift', min: -12, max: 12, defaultValue: 0, unit: 'st' },
      { key: 'formantShiftSt', label: 'Formant', min: -12, max: 12, defaultValue: 0, unit: 'st' },
      { key: 'subOctaveMix', label: 'Sub-Oct', min: 0, max: 100, defaultValue: 0, unit: '%' },
      { key: 'ptmAmount', label: 'PTM Mod', min: 0, max: 100, defaultValue: 0, unit: '%' },
      { key: 'doublerMix', label: 'Doubler', min: 0, max: 100, defaultValue: 0, unit: '%' },
      { key: 'chorusMix', label: 'Chorus', min: 0, max: 100, defaultValue: 0, unit: '%' },
      { key: 'preampDrive', label: 'Preamp', min: 0, max: 100, defaultValue: 0, unit: '%' },
      { key: 'fetOptoComp', label: 'FET/Opto', min: 0, max: 100, defaultValue: 0, unit: '%' },
      { key: 'gateThresholdDb', label: 'Gate', min: -60, max: 0, defaultValue: -60, unit: 'dB' },
      { key: 'lowCutHz', label: 'Low-Cut', min: 20, max: 300, defaultValue: 20, unit: 'Hz' },
      { key: 'bitcrusherAmount', label: 'Crush', min: 0, max: 100, defaultValue: 0, unit: '%' },
    ],
    presets: GRAILLON_FACTORY_PRESETS.map((p) => ({
      name: p.name,
      mix: p.config.dryWetMix,
      params: graillonConfigToFxParams({
        ...DEFAULT_GRAILLON_CONFIG,
        ...p.config,
        enabled: true,
        noteMatrix: p.config.noteMatrix || [...DEFAULT_GRAILLON_CONFIG.noteMatrix],
      }),
    })),
  },
];

export function getMasterFxCatalogItem(effectId: MasterFxId): MasterFxCatalogItem {
  return MASTER_FX_CATALOG.find((item) => item.id === effectId) || MASTER_FX_CATALOG[0];
}

export function createMasterFxCard(effectId: MasterFxId, presetName?: string): MasterFxCardNode {
  const def = getMasterFxCatalogItem(effectId);
  const preset = presetName
    ? def.presets.find((p) => p.name === presetName) || def.presets[0]
    : def.presets[0];
  const initialParams = { ...def.defaultParams, ...(preset?.params || {}) };
  const initialEq =
    effectId === 'parametric_eq'
      ? (preset?.eqBands || createDefaultEqBands()).map((b) => ({ ...b }))
      : undefined;

  const initialPro = initialEq ? createDefaultAbleEqProState(initialEq) : undefined;

  return {
    kind: 'effect',
    instanceId: `mfx_${effectId}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    effectId,
    enabled: true,
    collapsed: false,
    presetName: preset?.name || '< Default >',
    inputGainDb: 0,
    outputGainDb: 0,
    mix: preset?.mix ?? def.defaultMix,
    activeSlot: 'A',
    paramsA: { ...initialParams },
    paramsB: { ...initialParams },
    eqBandsA: initialEq ? initialEq.map((b) => ({ ...b })) : undefined,
    eqBandsB: initialEq ? initialEq.map((b) => ({ ...b })) : undefined,
    ableEqProA: initialPro ? structuredClone(initialPro) : undefined,
    ableEqProB: initialPro ? structuredClone(initialPro) : undefined,
  };
}

export function createDefaultAetherFxChain(): MasterFxChainNode[] {
  return [
    createMasterFxCard('parametric_eq', '< Default >'),
    createMasterFxCard('multiband_dynamics', 'Gentle Sheen'),
    createMasterFxCard('pingpong_delay', '< Default >'),
    createMasterFxCard('algorithmic_reverb', '< Default >'),
  ];
}

export function getCardActiveParams(card: MasterFxCardNode): Record<string, number | boolean | string> {
  return card.activeSlot === 'A' ? card.paramsA : card.paramsB;
}

export function getCardActiveEqBands(card: MasterFxCardNode): EqBandState[] {
  const bands = card.activeSlot === 'A' ? card.eqBandsA : card.eqBandsB;
  return bands && bands.length === 4 ? bands : createDefaultEqBands();
}

export function updateMasterFxParam(
  card: MasterFxCardNode,
  key: string,
  val: number | boolean | string
): MasterFxCardNode {
  if (card.activeSlot === 'A') {
    return {
      ...card,
      paramsA: { ...card.paramsA, [key]: val },
    };
  }
  return {
    ...card,
    paramsB: { ...card.paramsB, [key]: val },
  };
}

export function updateParametricEqBand(
  card: MasterFxCardNode,
  bandId: 1 | 2 | 3 | 4,
  patch: Partial<EqBandState>
): MasterFxCardNode {
  const current = getCardActiveEqBands(card);
  const nextBands = current.map((b) =>
    b.id === bandId
      ? {
          ...b,
          ...patch,
          freqHz: Math.max(20, Math.min(20000, patch.freqHz ?? b.freqHz)),
          gainDb: Math.max(-18, Math.min(18, patch.gainDb ?? b.gainDb)),
          q: Math.max(0.3, Math.min(12, patch.q ?? b.q)),
        }
      : b
  );
  const syncProFromLegacy = (prevPro: AbleEqProState | undefined): AbleEqProState => {
    const base = prevPro ? { ...prevPro, bands: [...prevPro.bands] } : createDefaultAbleEqProState(nextBands);
    const updatedBand = nextBands.find((b) => b.id === bandId);
    if (updatedBand) {
      const idx = bandId - 1;
      if (idx < base.bands.length) {
        base.bands[idx] = {
          ...base.bands[idx],
          enabled: updatedBand.enabled,
          freqHz: updatedBand.freqHz,
          gainDb: updatedBand.gainDb,
          q: updatedBand.q,
          shape:
            updatedBand.type === 'lowshelf'
              ? 'lowshelf'
              : updatedBand.type === 'highshelf'
              ? 'highshelf'
              : 'bell',
        };
      } else {
        while (base.bands.length <= idx) {
          base.bands.push(createAbleEqBand({ number: base.bands.length + 1, enabled: false }));
        }
        base.bands[idx] = {
          ...base.bands[idx],
          enabled: updatedBand.enabled,
          freqHz: updatedBand.freqHz,
          gainDb: updatedBand.gainDb,
          q: updatedBand.q,
        };
      }
      base.bands = renumberAbleEqBands(base.bands);
    }
    return base;
  };

  if (card.activeSlot === 'A') {
    return { ...card, eqBandsA: nextBands, ableEqProA: syncProFromLegacy(card.ableEqProA) };
  }
  return { ...card, eqBandsB: nextBands, ableEqProB: syncProFromLegacy(card.ableEqProB) };
}

export function getCardActiveAbleEqPro(card: MasterFxCardNode): AbleEqProState {
  const pro = card.activeSlot === 'A' ? card.ableEqProA : card.ableEqProB;
  if (pro) return pro;
  return createDefaultAbleEqProState(getCardActiveEqBands(card));
}

export function updateCardAbleEqPro(
  card: MasterFxCardNode,
  nextPro: AbleEqProState
): MasterFxCardNode {
  const syncedLegacy = ableEqProToLegacyBands(nextPro);
  if (card.activeSlot === 'A') {
    return {
      ...card,
      mix: nextPro.dryWetMix,
      outputGainDb: nextPro.outputGainDb,
      ableEqProA: nextPro,
      eqBandsA: syncedLegacy,
    };
  }
  return {
    ...card,
    mix: nextPro.dryWetMix,
    outputGainDb: nextPro.outputGainDb,
    ableEqProB: nextPro,
    eqBandsB: syncedLegacy,
  };
}

export function copyAbleEqSlotAToB(card: MasterFxCardNode): MasterFxCardNode {
  const srcPro = card.ableEqProA ?? createDefaultAbleEqProState(card.eqBandsA);
  const clonedPro = structuredClone(srcPro);
  return {
    ...card,
    paramsB: { ...card.paramsA },
    eqBandsB: card.eqBandsA ? card.eqBandsA.map((b) => ({ ...b })) : undefined,
    ableEqProB: clonedPro,
  };
}

export function getActiveAbleEqProFromChain(
  chain: MasterFxChainNode[] | undefined
): AbleEqProState | null {
  if (!chain || chain.length === 0) return null;
  for (const node of chain) {
    if (node.kind === 'effect') {
      if (node.effectId === 'parametric_eq' && node.enabled) {
        return getCardActiveAbleEqPro(node);
      }
    } else if (node.kind === 'rack' && node.enabled) {
      for (const child of node.children) {
        if (child.effectId === 'parametric_eq' && child.enabled) {
          return getCardActiveAbleEqPro(child);
        }
      }
    }
  }
  return null;
}

export function computeChainPdcLatency(
  chain: MasterFxChainNode[] | undefined,
  sampleRate = 48000
): { samples: number; ms: number } {
  const pro = getActiveAbleEqProFromChain(chain);
  if (!pro) return { samples: 0, ms: 0 };
  return getAbleEqPdcLatency(pro.phaseMode, pro.linearResolution, sampleRate);
}

export function toggleMasterFxAbSlot(card: MasterFxCardNode): MasterFxCardNode {
  return {
    ...card,
    activeSlot: card.activeSlot === 'A' ? 'B' : 'A',
  };
}

export function applyMasterFxPreset(card: MasterFxCardNode, presetName: string): MasterFxCardNode {
  const def = getMasterFxCatalogItem(card.effectId);
  const preset = def.presets.find((p) => p.name === presetName);
  if (!preset) return card;
  const nextParams = { ...def.defaultParams, ...preset.params };
  const nextEq = preset.eqBands ? preset.eqBands.map((b) => ({ ...b })) : undefined;

  if (card.activeSlot === 'A') {
    return {
      ...card,
      presetName: preset.name,
      mix: preset.mix ?? card.mix,
      paramsA: nextParams,
      eqBandsA: nextEq ?? card.eqBandsA,
    };
  }
  return {
    ...card,
    presetName: preset.name,
    mix: preset.mix ?? card.mix,
    paramsB: nextParams,
    eqBandsB: nextEq ?? card.eqBandsB,
  };
}

export function reorderChainNodes<T>(nodes: T[], fromIndex: number, toIndex: number): T[] {
  if (fromIndex < 0 || fromIndex >= nodes.length) return nodes;
  const clampedTo = Math.max(0, Math.min(nodes.length, toIndex));
  const next = [...nodes];
  const [moved] = next.splice(fromIndex, 1);
  const adjustedTo = fromIndex < clampedTo ? clampedTo - 1 : clampedTo;
  next.splice(Math.max(0, Math.min(next.length, adjustedTo)), 0, moved);
  return next;
}

export function createMacroRackFromCards(cards: MasterFxCardNode[], name = 'Parallel Macro Rack'): MasterFxRackGroup {
  const first = cards[0];
  const second = cards[1];
  const firstDef = first ? getMasterFxCatalogItem(first.effectId) : null;
  const secondDef = second ? getMasterFxCatalogItem(second.effectId) : null;
  const firstParam = firstDef?.numericParams[0]?.key || '';
  const secondParam = secondDef?.numericParams[0]?.key || '';

  const macros: [MasterFxMacroKnob, MasterFxMacroKnob, MasterFxMacroKnob, MasterFxMacroKnob] = [
    {
      id: 'macro_1',
      label: firstParam ? firstDef!.numericParams[0].label.slice(0, 8) : 'MACRO 1',
      value: 50,
      mappings: first && firstParam ? [{ cardInstanceId: first.instanceId, paramKey: firstParam, amount: 1 }] : [],
    },
    {
      id: 'macro_2',
      label: secondParam ? secondDef!.numericParams[0].label.slice(0, 8) : 'MACRO 2',
      value: 50,
      mappings: second && secondParam ? [{ cardInstanceId: second.instanceId, paramKey: secondParam, amount: 1 }] : [],
    },
    {
      id: 'macro_3',
      label: 'WET MIX',
      value: 70,
      mappings: cards.map((c) => ({ cardInstanceId: c.instanceId, paramKey: '__mix__', amount: 1 })),
    },
    {
      id: 'macro_4',
      label: 'TONE',
      value: 50,
      mappings: [],
    },
  ];

  return {
    kind: 'rack',
    instanceId: `mrack_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name,
    enabled: true,
    collapsed: false,
    parallelMix: 75,
    macros,
    children: cards,
  };
}

export function groupEffectsIntoMacroRack(
  nodes: MasterFxChainNode[],
  targetIds: string[]
): MasterFxChainNode[] {
  const idSet = new Set(targetIds);
  const picked: MasterFxCardNode[] = [];
  let insertIndex = -1;
  const remaining: MasterFxChainNode[] = [];

  nodes.forEach((node, idx) => {
    if (node.kind === 'effect' && idSet.has(node.instanceId)) {
      if (insertIndex === -1) insertIndex = remaining.length;
      picked.push(node);
    } else {
      remaining.push(node);
    }
    void idx;
  });

  if (picked.length < 2) return nodes;
  const rack = createMacroRackFromCards(picked);
  const out = [...remaining];
  out.splice(Math.max(0, insertIndex), 0, rack);
  return out;
}

export function ungroupMacroRack(nodes: MasterFxChainNode[], rackId: string): MasterFxChainNode[] {
  const out: MasterFxChainNode[] = [];
  for (const node of nodes) {
    if (node.kind === 'rack' && node.instanceId === rackId) {
      out.push(...node.children);
    } else {
      out.push(node);
    }
  }
  return out;
}

export function applyMacroKnobValue(
  rack: MasterFxRackGroup,
  macroId: MasterFxMacroKnob['id'],
  nextValue: number
): MasterFxRackGroup {
  const clamped = Math.max(0, Math.min(100, nextValue));
  const macro = rack.macros.find((m) => m.id === macroId);
  if (!macro) return rack;

  const updatedChildren = rack.children.map((card) => {
    const def = getMasterFxCatalogItem(card.effectId);
    let nextCard = card;
    for (const mapping of macro.mappings) {
      if (mapping.cardInstanceId !== card.instanceId) continue;
      if (mapping.paramKey === '__mix__') {
        nextCard = { ...nextCard, mix: Math.round(clamped) };
        continue;
      }
      const meta = def.numericParams.find((p) => p.key === mapping.paramKey);
      if (!meta) continue;
      const t = mapping.amount >= 0 ? clamped / 100 : 1 - clamped / 100;
      const mappedVal = Number((meta.min + (meta.max - meta.min) * t).toFixed(2));
      nextCard = updateMasterFxParam(nextCard, mapping.paramKey, mappedVal);
    }
    return nextCard;
  });

  const updatedMacros = rack.macros.map((m) =>
    m.id === macroId ? { ...m, value: clamped } : m
  ) as MasterFxRackGroup['macros'];

  return {
    ...rack,
    macros: updatedMacros,
    children: updatedChildren,
  };
}

export function flattenChainEffects(nodes: MasterFxChainNode[]): MasterFxCardNode[] {
  const out: MasterFxCardNode[] = [];
  for (const node of nodes) {
    if (node.kind === 'effect') out.push(node);
    else out.push(...node.children);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Pure DSP Visualizer Math Helpers (Zero-Allocation friendly)
// ---------------------------------------------------------------------------

export function freqToLogNorm(freqHz: number): number {
  const minLog = Math.log10(20);
  const maxLog = Math.log10(20000);
  return Math.max(0, Math.min(1, (Math.log10(Math.max(20, freqHz)) - minLog) / (maxLog - minLog)));
}

export function logNormToFreq(norm: number): number {
  const minLog = Math.log10(20);
  const maxLog = Math.log10(20000);
  return Math.round(Math.pow(10, minLog + Math.max(0, Math.min(1, norm)) * (maxLog - minLog)));
}

export function computeParametricEqResponse(
  bands: EqBandState[],
  tiltDb = 0,
  numPoints = 96
): number[] {
  const response: number[] = [];
  for (let i = 0; i < numPoints; i++) {
    const norm = i / (numPoints - 1);
    const freq = logNormToFreq(norm);
    const logF = Math.log2(freq);
    let totalDb = (norm - 0.5) * tiltDb;

    for (const band of bands) {
      if (!band.enabled) continue;
      const bandLog = Math.log2(Math.max(20, band.freqHz));
      const octDist = logF - bandLog;
      if (band.type === 'lowshelf') {
        const slope = 1 / (1 + Math.exp(octDist * (1.6 + band.q * 0.8)));
        totalDb += band.gainDb * slope;
      } else if (band.type === 'highshelf') {
        const slope = 1 / (1 + Math.exp(-octDist * (1.6 + band.q * 0.8)));
        totalDb += band.gainDb * slope;
      } else {
        const bw = Math.max(0.12, 1.4 / Math.max(0.3, band.q));
        totalDb += band.gainDb * Math.exp(-(octDist * octDist) / (2 * bw * bw));
      }
    }
    response.push(Math.max(-18, Math.min(18, totalDb)));
  }
  return response;
}

export function computeCompressorTransferPoint(
  inputDb: number,
  thresholdDb: number,
  ratio: number,
  kneeDb: number
): { outputDb: number; gainReductionDb: number } {
  const safeRatio = Math.max(1, ratio);
  const halfKnee = Math.max(0, kneeDb) / 2;
  const over = inputDb - thresholdDb;

  let outputDb = inputDb;
  if (kneeDb > 0 && Math.abs(over) <= halfKnee) {
    const x = over + halfKnee;
    outputDb = inputDb + ((1 / safeRatio - 1) * x * x) / (2 * kneeDb);
  } else if (over > halfKnee) {
    outputDb = thresholdDb + over / safeRatio;
  }

  return {
    outputDb,
    gainReductionDb: Math.max(0, inputDb - outputDb),
  };
}

export function computeWaveshaperCurve(
  mode: string,
  drivePct: number,
  x: number
): number {
  const clamped = Math.max(-1, Math.min(1, x));
  const drive = 1 + (Math.max(0, Math.min(100, drivePct)) / 100) * 11;

  switch (mode) {
    case 'Hard':
      return Math.max(-1, Math.min(1, clamped * (1 + drive * 0.6)));
    case 'Fold':
      return Math.sin(clamped * (1.5 + drive * 0.72));
    case 'Diode':
      return clamped >= 0
        ? Math.tanh(clamped * (1 + drive * 0.85))
        : Math.tanh(clamped * (1 + drive * 0.25)) * 0.85;
    case 'Soft':
      return (clamped * drive) / (1 + Math.abs(clamped * drive));
    case 'Tube':
    default:
      return Math.tanh(clamped * (1 + drive * 0.48) + 0.12 * clamped * clamped);
  }
}

export function computeBitcrusherStepSample(
  xNorm: number,
  bits: number,
  downsample: number,
  totalPoints: number,
  jitterPct = 0
): number {
  const safeDs = Math.max(1, Math.round(downsample));
  const idx = Math.floor(Math.max(0, Math.min(1, xNorm)) * totalPoints);
  const heldIdx = Math.floor(idx / safeDs) * safeDs;
  const heldNorm = heldIdx / Math.max(1, totalPoints);
  const jitter = (Math.sin(heldIdx * 17.3) * (jitterPct / 100)) * 0.12;
  const raw = Math.sin(heldNorm * Math.PI * 2 + jitter);
  const levels = Math.pow(2, Math.max(2, Math.min(16, Math.round(bits))) - 1);
  return Math.max(-1, Math.min(1, Math.round(raw * levels) / levels));
}

export function computeReverbDecayCurve(
  algorithm: string,
  decaySec: number,
  preDelayMs: number,
  numPoints = 48
): number[] {
  const preDelayNorm = Math.min(0.28, Math.max(0, preDelayMs) / 900);
  const tau = 0.18 + (Math.max(0.2, decaySec) / 15) * 0.78;
  const shimmerBoost = algorithm === 'Shimmer' ? 0.12 : algorithm === 'Plate' ? 0.06 : 0;
  const out: number[] = [];
  for (let i = 0; i < numPoints; i++) {
    const t = i / (numPoints - 1);
    if (t < preDelayNorm) {
      out.push(0.05);
    } else {
      const env = Math.exp(-(t - preDelayNorm) / tau);
      const ripple = 1 + shimmerBoost * Math.sin(t * 28);
      out.push(Math.max(0, Math.min(1, env * ripple)));
    }
  }
  return out;
}

const SYNC_DIV_BEATS: Record<string, number> = {
  '1/16': 0.25,
  '1/8': 0.5,
  '3/16': 0.75,
  '1/4': 1.0,
  '3/8': 1.5,
  '1/2': 2.0,
};

export function computePingPongTaps(
  leftTime: string,
  rightTime: string,
  feedbackPct: number,
  pingPong: boolean,
  syncMode: boolean,
  leftMs = 375,
  rightMs = 280
): Array<{ channel: 'L' | 'R'; beatPos: number; amp: number }> {
  const lStep = syncMode ? SYNC_DIV_BEATS[leftTime] ?? 1.0 : Math.max(0.15, leftMs / 500);
  const rStep = syncMode ? SYNC_DIV_BEATS[rightTime] ?? 0.75 : Math.max(0.15, rightMs / 500);
  const fb = Math.max(0.05, Math.min(0.95, feedbackPct / 100));
  const taps: Array<{ channel: 'L' | 'R'; beatPos: number; amp: number }> = [];

  for (let k = 1; k <= 6; k++) {
    const amp = Math.pow(fb, k);
    if (pingPong) {
      const ch: 'L' | 'R' = k % 2 === 1 ? 'L' : 'R';
      const step = (lStep + rStep) * 0.5 * k;
      taps.push({ channel: ch, beatPos: step, amp });
    } else {
      taps.push({ channel: 'L', beatPos: lStep * k, amp });
      taps.push({ channel: 'R', beatPos: rStep * k, amp });
    }
  }
  return taps.sort((a, b) => a.beatPos - b.beatPos);
}

export function computeGoniometerPoints(
  widthPct: number,
  phaseTick: number,
  count = 44
): { points: Array<{ x: number; y: number }>; correlation: number } {
  const widthFactor = Math.max(0, Math.min(2, widthPct / 100));
  const points: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < count; i++) {
    const t = i * 0.34 + phaseTick;
    const mid = Math.sin(t) * 0.72 + Math.sin(t * 2.1) * 0.22;
    const side = Math.cos(t * 1.37 + 0.6) * 0.65 * widthFactor;
    // Rotate mid/side into Lissajous X (L-R) and Y (L+R)
    const x = Math.max(-1, Math.min(1, side));
    const y = Math.max(-1, Math.min(1, mid * (1 - Math.max(0, widthFactor - 1) * 0.28)));
    points.push({ x, y });
  }
  const correlation = Number(
    Math.max(-1, Math.min(1, 1 - widthFactor * 0.78)).toFixed(2)
  );
  return { points, correlation };
}

export function createFlatEqBands(): EqBandState[] {
  return [
    { id: 1, enabled: true, freqHz: 90, gainDb: 0, q: 0.75, type: 'lowshelf' },
    { id: 2, enabled: true, freqHz: 420, gainDb: 0, q: 2.2, type: 'peaking' },
    { id: 3, enabled: true, freqHz: 2600, gainDb: 0, q: 2.2, type: 'peaking' },
    { id: 4, enabled: true, freqHz: 9500, gainDb: 0, q: 0.8, type: 'highshelf' },
  ];
}

export function getActiveParametricEqBands(
  chain: MasterFxChainNode[] | undefined
): EqBandState[] | null {
  if (!chain || chain.length === 0) return null;
  for (const node of chain) {
    if (node.kind === 'effect') {
      if (node.effectId === 'parametric_eq' && node.enabled) {
        return getCardActiveEqBands(node);
      }
    } else if (node.kind === 'rack' && node.enabled) {
      for (const child of node.children) {
        if (child.effectId === 'parametric_eq' && child.enabled) {
          return getCardActiveEqBands(child);
        }
      }
    }
  }
  return null;
}

export function applySpectrumGrabCutToChain(
  chain: MasterFxChainNode[] | undefined,
  cut: {
    freqHz: number;
    gainDb: number;
    q?: number;
    bandId?: 1 | 2 | 3 | 4;
  }
): {
  nextChain: MasterFxChainNode[];
  cardInstanceId: string;
  bandId: 1 | 2 | 3 | 4;
  bands: EqBandState[];
} {
  const safeFreq = Math.max(20, Math.min(20000, cut.freqHz));
  const safeGain = Math.max(-18, Math.min(18, cut.gainDb));
  const safeQ = Math.max(0.3, Math.min(12, cut.q ?? 4.2));
  const sourceChain = chain ? [...chain] : [];

  const chooseTargetBandId = (bands: EqBandState[]): 1 | 2 | 3 | 4 => {
    if (cut.bandId) return cut.bandId;
    // 1. Prefer an existing peaking band already close in frequency
    let closestMatch: { id: 1 | 2 | 3 | 4; dist: number } | null = null;
    for (const b of bands) {
      const dist = Math.abs(Math.log2(Math.max(20, b.freqHz) / safeFreq));
      if (dist < 0.35 && (b.type === 'peaking' || Math.abs(b.gainDb) < 0.25)) {
        if (!closestMatch || dist < closestMatch.dist) {
          closestMatch = { id: b.id, dist };
        }
      }
    }
    if (closestMatch) return closestMatch.id;

    // 2. Pick a neutral/unused peaking band (2 or 3)
    const neutralPeaking = bands.find((b) => (b.id === 2 || b.id === 3) && Math.abs(b.gainDb) < 0.25);
    if (neutralPeaking) return neutralPeaking.id;

    // 3. Pick any neutral band
    const anyNeutral = bands.find((b) => Math.abs(b.gainDb) < 0.25);
    if (anyNeutral) return anyNeutral.id;

    // 4. Fallback to closest frequency peaking band (2 or 3)
    const b2 = bands.find((b) => b.id === 2) || bands[1];
    const b3 = bands.find((b) => b.id === 3) || bands[2];
    const d2 = Math.abs(Math.log2(Math.max(20, b2.freqHz) / safeFreq));
    const d3 = Math.abs(Math.log2(Math.max(20, b3.freqHz) / safeFreq));
    return d2 <= d3 ? b2.id : b3.id;
  };

  const patchCard = (card: MasterFxCardNode) => {
    const baseBands = getCardActiveEqBands(card);
    const chosenId = chooseTargetBandId(baseBands);
    const updatedCard = updateParametricEqBand(card, chosenId, {
      enabled: true,
      type: 'peaking',
      freqHz: safeFreq,
      gainDb: safeGain,
      q: safeQ,
    });
    return {
      updatedCard,
      chosenId,
      bands: getCardActiveEqBands(updatedCard),
    };
  };

  // Search existing enabled parametric EQ card at top level or inside a rack
  for (let i = 0; i < sourceChain.length; i++) {
    const node = sourceChain[i];
    if (node.kind === 'effect' && node.effectId === 'parametric_eq' && node.enabled) {
      const { updatedCard, chosenId, bands } = patchCard(node);
      sourceChain[i] = updatedCard;
      return {
        nextChain: sourceChain,
        cardInstanceId: updatedCard.instanceId,
        bandId: chosenId,
        bands,
      };
    }
    if (node.kind === 'rack' && node.enabled) {
      const childIdx = node.children.findIndex(
        (c) => c.effectId === 'parametric_eq' && c.enabled
      );
      if (childIdx !== -1) {
        const { updatedCard, chosenId, bands } = patchCard(node.children[childIdx]);
        const nextChildren = [...node.children];
        nextChildren[childIdx] = updatedCard;
        sourceChain[i] = { ...node, children: nextChildren };
        return {
          nextChain: sourceChain,
          cardInstanceId: updatedCard.instanceId,
          bandId: chosenId,
          bands,
        };
      }
    }
  }

  // No active Parametric EQ found -> create a clean flat Parametric EQ card with the requested cut
  const flatBands = createFlatEqBands();
  const baseCard = createMasterFxCard('parametric_eq', '< Default >');
  const flatCard: MasterFxCardNode = {
    ...baseCard,
    presetName: 'Spectrum Grab',
    eqBandsA: flatBands.map((b) => ({ ...b })),
    eqBandsB: flatBands.map((b) => ({ ...b })),
  };
  const { updatedCard, chosenId, bands } = patchCard(flatCard);
  sourceChain.push(updatedCard);

  return {
    nextChain: sourceChain,
    cardInstanceId: updatedCard.instanceId,
    bandId: chosenId,
    bands,
  };
}

