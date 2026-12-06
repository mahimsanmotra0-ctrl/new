/**
 * AbleMini Pi Audio OS - Stock Plugins & VST 2 / 3 Plugin Registry
 * Features:
 * - Clear distinction between Stock Plugins and External My VSTs (Vital, Serum, Surge XT, OTT, FabFilter)
 * - Automated VST Directory Scanning via File System Access API
 * - Production-ready sound design across EDM, Hip-Hop, Trap, Synthwave, Rock, Lo-Fi, and Pop
 */

import { VstPluginDefinition, VstPluginInstance, VstPluginType, VstFormat } from '../types/daw';

/**
 * STOCK INSTRUMENTS (Built-in Core DAW Instruments)
 */
export const STOCK_INSTRUMENTS = [
  { id: 'piano', name: 'Grand Piano', type: 'midi' as const, inst: 'piano' as const, color: '#9be28f', desc: 'Acoustic Concert Grand Piano with rich dynamic resonance' },
  { id: 'rhodes', name: 'Rhodes Keys', type: 'midi' as const, inst: 'rhodes' as const, color: '#c0a9cc', desc: 'Classic electric piano with warm tine bells & vibrato chime' },
  { id: 'lead', name: 'Analog Lead', type: 'midi' as const, inst: 'lead' as const, color: '#4ea881', desc: 'Punchy dual-saw lead synth for melodies and hooks' },
  { id: 'bass', name: 'Sub Bass', type: 'midi' as const, inst: 'bass' as const, color: '#7cb39b', desc: 'Deep clean sub-bass optimized for trap, hip-hop & electronic' },
  { id: 'pad', name: 'Atmosphere Pad', type: 'midi' as const, inst: 'pad' as const, color: '#6abf98', desc: 'Lush slowly evolving ambient string pad' },
  { id: 'pluck', name: 'Acoustic Pluck', type: 'midi' as const, inst: 'pluck' as const, color: '#d8c29d', desc: 'Acoustic plucked strings with fast transient snap' },
  { id: 'sampler', name: 'Custom Simpler', type: 'midi' as const, inst: 'sampler' as const, color: '#57d99f', desc: 'Sample audio files, trim slice, reverse & save custom presets' },
  { id: 'drums', name: 'Drum Rack (16 Pads)', type: 'midi' as const, inst: 'drums' as const, color: '#e5989b', desc: '16-pad drum machine with 808, 909, Acoustic & Lo-Fi kits' },
];

/**
 * STOCK AUDIO EFFECTS (Built-in Audio Effects)
 */
export const STOCK_EFFECTS = [
  { id: 'stock_delay', name: 'SpaceEcho Delay', category: 'Delay', color: '#57d99f' },
  { id: 'stock_reverb', name: 'Studio Reverb', category: 'Reverb', color: '#9be28f' },
  { id: 'stock_chorus', name: 'Dimension Chorus', category: 'Modulation', color: '#60a5fa' },
  { id: 'stock_drive', name: 'WarmTube Saturation', category: 'Distortion', color: '#f87171' },
  { id: 'stock_comp', name: 'Studio Compressor', category: 'Dynamics', color: '#fbbf24' },
  { id: 'stock_eq', name: 'Parametric 4-Band EQ', category: 'EQ', color: '#a78bfa' },
  { id: 'stock_phaser', name: 'Optical Phaser', category: 'Modulation', color: '#f472b6' },
];

/**
 * ACTUAL MY VSTs (VST2 & VST3 Plugins Architecture)
 * High-performance virtual instruments and production effects (Serum/Vital, Surge XT, OTT, Pro-EQ)
 */
export const MY_VST_PLUGINS: VstPluginDefinition[] = [
  // --- VST INSTRUMENTS ---
  {
    id: 'vst_vital_serum',
    name: 'Serum / Vital Wavetable Synth',
    vendor: 'Xfer / Matt Tytel Style',
    version: '3.5.2',
    format: 'VST3',
    type: 'instrument',
    category: 'Wavetable Synth',
    description: 'High-end wavetable synthesizer with morphing position, 16-voice unison detune, sub-oscillator & ladder filter.',
    color: '#06b6d4',
    parameters: [
      { id: 'wtPos', name: 'Wavetable Pos', value: 25, min: 0, max: 100, defaultValue: 25, unit: '%' },
      { id: 'unisonDetune', name: 'Unison Detune', value: 16, min: 0, max: 50, defaultValue: 16, unit: 'cents' },
      { id: 'subOsc', name: 'Sub Oscillator', value: 0.35, min: 0, max: 1.0, defaultValue: 0.35 },
      { id: 'cutoff', name: 'Filter Cutoff', value: 4200, min: 80, max: 18000, defaultValue: 4200, unit: 'Hz' },
      { id: 'resonance', name: 'Resonance', value: 4.0, min: 0.5, max: 18, defaultValue: 4.0 },
      { id: 'drive', name: 'Drive / Overdrive', value: 0.25, min: 0, max: 1.0, defaultValue: 0.25 },
      { id: 'attack', name: 'Attack', value: 0.012, min: 0.002, max: 2.0, defaultValue: 0.012, unit: 's' },
      { id: 'decay', name: 'Decay', value: 0.4, min: 0.02, max: 3.0, defaultValue: 0.4, unit: 's' },
      { id: 'sustain', name: 'Sustain', value: 0.7, min: 0, max: 1.0, defaultValue: 0.7 },
      { id: 'release', name: 'Release', value: 0.5, min: 0.02, max: 4.0, defaultValue: 0.5, unit: 's' },
    ],
    presets: [
      { name: 'Serum Modern Hyperpop Lead', parameters: { wtPos: 65, unisonDetune: 24, subOsc: 0.2, cutoff: 8500, resonance: 4.5, drive: 0.4, attack: 0.008, decay: 0.3, sustain: 0.8, release: 0.3 } },
      { name: 'Vital Heavy Dubstep Growl', parameters: { wtPos: 80, unisonDetune: 12, subOsc: 0.5, cutoff: 2200, resonance: 8.0, drive: 0.6, attack: 0.02, decay: 0.25, sustain: 0.5, release: 0.2 } },
      { name: 'Cyberpunk Reese Bass', parameters: { wtPos: 40, unisonDetune: 32, subOsc: 0.7, cutoff: 1400, resonance: 3.0, drive: 0.45, attack: 0.01, decay: 0.5, sustain: 0.9, release: 0.4 } },
      { name: 'Lush 80s Retrowave Pad', parameters: { wtPos: 15, unisonDetune: 18, subOsc: 0.25, cutoff: 3200, resonance: 2.5, drive: 0.1, attack: 0.35, decay: 0.8, sustain: 0.85, release: 1.2 } },
      { name: 'Punchy Pluck Bell', parameters: { wtPos: 10, unisonDetune: 8, subOsc: 0.1, cutoff: 6500, resonance: 5.0, drive: 0.15, attack: 0.003, decay: 0.28, sustain: 0.1, release: 0.25 } },
    ],
  },
  {
    id: 'vst_surge_xt',
    name: 'Surge XT Hybrid Synthesizer',
    vendor: 'Surge Synth Team',
    version: '1.3.4',
    format: 'VST3',
    type: 'instrument',
    category: 'Hybrid Synth',
    description: 'Community powerhouse synth with multi-engine oscillators, morphing wavetables, unison spread and analog warmth.',
    color: '#8b5cf6',
    parameters: [
      { id: 'cutoff', name: 'Ladder Filter', value: 3800, min: 100, max: 18000, defaultValue: 3800, unit: 'Hz' },
      { id: 'resonance', name: 'Resonance', value: 5.0, min: 0.5, max: 16, defaultValue: 5.0 },
      { id: 'unison', name: 'Unison Spread', value: 20, min: 0, max: 50, defaultValue: 20, unit: 'cents' },
      { id: 'attack', name: 'Attack', value: 0.01, min: 0.001, max: 2.0, defaultValue: 0.01, unit: 's' },
      { id: 'decay', name: 'Decay', value: 0.35, min: 0.02, max: 3.0, defaultValue: 0.35, unit: 's' },
      { id: 'sustain', name: 'Sustain', value: 0.6, min: 0, max: 1.0, defaultValue: 0.6 },
      { id: 'release', name: 'Release', value: 0.4, min: 0.02, max: 3.5, defaultValue: 0.4, unit: 's' },
    ],
    presets: [
      { name: 'Surge EDM SuperSaw', parameters: { cutoff: 7500, resonance: 3.5, unison: 35, attack: 0.008, decay: 0.4, sustain: 0.8, release: 0.45 } },
      { name: 'Deep 808 Trap Sub', parameters: { cutoff: 650, resonance: 2.0, unison: 4, attack: 0.005, decay: 0.6, sustain: 0.4, release: 0.3 } },
      { name: 'Lo-Fi Nostalgia Keys', parameters: { cutoff: 2600, resonance: 4.0, unison: 14, attack: 0.02, decay: 0.45, sustain: 0.5, release: 0.5 } },
    ],
  },
  {
    id: 'vst_acid_bassline',
    name: 'Acid TB-303 Silver Bassline',
    vendor: 'Roland-Style OS',
    version: '3.0.1',
    format: 'VST3',
    type: 'instrument',
    category: 'Bass Machine',
    description: 'Iconic squelchy silver bass machine with diode ladder filter, slide accents & gritty overdrive distortion.',
    color: '#f59e0b',
    parameters: [
      { id: 'cutoff', name: 'Cutoff', value: 850, min: 80, max: 8000, unit: 'Hz', defaultValue: 850 },
      { id: 'resonance', name: 'Squelch Res', value: 9.5, min: 1, max: 24, defaultValue: 9.5 },
      { id: 'envMod', name: 'Env Mod', value: 0.75, min: 0, max: 1.0, defaultValue: 0.75 },
      { id: 'overdrive', name: 'Overdrive', value: 0.45, min: 0, max: 1.0, defaultValue: 0.45 },
      { id: 'decay', name: 'Decay', value: 0.2, min: 0.05, max: 1.2, unit: 's', defaultValue: 0.2 },
      { id: 'accent', name: 'Accent Hit', value: 0.5, min: 0, max: 1.0, defaultValue: 0.5 },
    ],
    presets: [
      { name: 'Detroit Acid Peak', parameters: { cutoff: 1400, resonance: 16, envMod: 0.85, overdrive: 0.6, decay: 0.28, accent: 0.75 } },
      { name: 'Deep Sub Tub', parameters: { cutoff: 450, resonance: 4, envMod: 0.35, overdrive: 0.2, decay: 0.18, accent: 0.3 } },
    ],
  },

  // --- VST AUDIO EFFECTS (INSERTS) ---
  {
    id: 'vst_ott_compressor',
    name: 'OTT Multiband Dynamics',
    vendor: 'Xfer Style Audio',
    version: '1.2.0',
    format: 'VST3',
    type: 'effect',
    category: 'Dynamics',
    description: 'Aggressive upward/downward multiband compressor for making leads, basses, and drums punch through any mix.',
    color: '#ec4899',
    parameters: [
      { id: 'depth', name: 'Depth', value: 75, min: 0, max: 100, defaultValue: 75, unit: '%' },
      { id: 'time', name: 'Time', value: 100, min: 10, max: 500, defaultValue: 100, unit: '%' },
      { id: 'upwardComp', name: 'Upward Comp', value: 65, min: 0, max: 100, defaultValue: 65, unit: '%' },
      { id: 'downwardComp', name: 'Downward Comp', value: 50, min: 0, max: 100, defaultValue: 50, unit: '%' },
      { id: 'outGain', name: 'Output Gain', value: 85, min: 0, max: 150, defaultValue: 85, unit: '%' },
    ],
    presets: [
      { name: 'EDM Punch Smash', parameters: { depth: 90, time: 80, upwardComp: 80, downwardComp: 60, outGain: 95 } },
      { name: 'Gentle Vocal Air', parameters: { depth: 40, time: 140, upwardComp: 45, downwardComp: 30, outGain: 75 } },
    ],
  },
  {
    id: 'vst_pro_eq',
    name: 'FabFilter-Style Pro-EQ',
    vendor: 'Precision Audio',
    version: '3.1.0',
    format: 'VST3',
    type: 'effect',
    category: 'EQ',
    description: 'Surgical 4-band dynamic parametric EQ with interactive bell, low-shelf, high-shelf, and notch bands.',
    color: '#38bdf8',
    parameters: [
      { id: 'lowGain', name: 'Low Shelf (100Hz)', value: 0, min: -18, max: 18, defaultValue: 0, unit: 'dB' },
      { id: 'lowMidGain', name: 'Low Mid (500Hz)', value: 0, min: -18, max: 18, defaultValue: 0, unit: 'dB' },
      { id: 'highMidGain', name: 'High Mid (3kHz)', value: 0, min: -18, max: 18, defaultValue: 0, unit: 'dB' },
      { id: 'highGain', name: 'High Air (10kHz)', value: 2.5, min: -18, max: 18, defaultValue: 2.5, unit: 'dB' },
      { id: 'qFactor', name: 'Q Width', value: 1.2, min: 0.3, max: 10, defaultValue: 1.2 },
    ],
    presets: [
      { name: 'Vocal Sparkle Polish', parameters: { lowGain: -2, lowMidGain: -3, highMidGain: 1.5, highGain: 4.0, qFactor: 1.4 } },
      { name: 'Club Sub Bass Boost', parameters: { lowGain: 4.5, lowMidGain: -1.5, highMidGain: -2, highGain: 0, qFactor: 1.0 } },
    ],
  },
  {
    id: 'vst_valhalla_shimmer',
    name: 'Valhalla-Style Shimmer Reverb',
    vendor: 'Aetheric Sound',
    version: '2.0.4',
    format: 'VST3',
    type: 'effect',
    category: 'Reverb',
    description: 'Expansive ethereal reverb with pitch-shifted shimmer octave reflections and infinite decay space.',
    color: '#a855f7',
    parameters: [
      { id: 'decayTime', name: 'Decay Time', value: 4.5, min: 0.5, max: 20, defaultValue: 4.5, unit: 's' },
      { id: 'shimmerMix', name: 'Shimmer Pitch (+12)', value: 45, min: 0, max: 100, defaultValue: 45, unit: '%' },
      { id: 'damping', name: 'High Damping', value: 6500, min: 1000, max: 16000, defaultValue: 6500, unit: 'Hz' },
      { id: 'mix', name: 'Dry / Wet Mix', value: 40, min: 0, max: 100, defaultValue: 40, unit: '%' },
    ],
    presets: [
      { name: 'Heavenly Cathedral', parameters: { decayTime: 8.0, shimmerMix: 60, damping: 8000, mix: 50 } },
      { name: 'Subtle Guitar Bloom', parameters: { decayTime: 2.5, shimmerMix: 25, damping: 5000, mix: 30 } },
    ],
  },
  {
    id: 'vst_pingpong_delay',
    name: 'SpaceEcho Ping-Pong Delay',
    vendor: 'AbleMini Audio',
    version: '2.5.0',
    format: 'VST3',
    type: 'effect',
    category: 'Delay',
    description: 'Stereo tape delay with bouncing stereo ping-pong reflections, feedback damping & analog saturation.',
    color: '#34d399',
    parameters: [
      { id: 'delayTime', name: 'Time', value: 375, min: 20, max: 1200, unit: 'ms', defaultValue: 375 },
      { id: 'feedback', name: 'Feedback', value: 45, min: 0, max: 95, unit: '%', defaultValue: 45 },
      { id: 'stereoSpread', name: 'Ping-Pong Width', value: 100, min: 0, max: 100, unit: '%', defaultValue: 100 },
      { id: 'damping', name: 'Tone Damping', value: 4500, min: 800, max: 16000, unit: 'Hz', defaultValue: 4500 },
      { id: 'mix', name: 'Dry / Wet', value: 35, min: 0, max: 100, unit: '%', defaultValue: 35 },
    ],
    presets: [
      { name: '1/8th Dotted Groove', parameters: { delayTime: 375, feedback: 55, stereoSpread: 100, damping: 5000, mix: 40 } },
      { name: 'Ambient Dub Tail', parameters: { delayTime: 650, feedback: 75, stereoSpread: 90, damping: 2800, mix: 55 } },
    ],
  },
  {
    id: 'vst_dimension_chorus',
    name: 'Dimension Lush Chorus',
    vendor: 'AbleMini Audio',
    version: '1.8.0',
    format: 'VST3',
    type: 'effect',
    category: 'Modulation',
    description: '4-Voice analog bucket-brigade stereo chorus for wide spatial widening on guitars, synths & vocals.',
    color: '#60a5fa',
    parameters: [
      { id: 'rate', name: 'LFO Rate', value: 1.2, min: 0.1, max: 8.0, unit: 'Hz', defaultValue: 1.2 },
      { id: 'depth', name: 'Mod Depth', value: 65, min: 0, max: 100, unit: '%', defaultValue: 65 },
      { id: 'stereoPhase', name: 'Stereo Phase', value: 90, min: 0, max: 180, unit: 'deg', defaultValue: 90 },
      { id: 'mix', name: 'Mix', value: 50, min: 0, max: 100, unit: '%', defaultValue: 50 },
    ],
    presets: [
      { name: 'Juno-106 Mode II', parameters: { rate: 0.85, depth: 80, stereoPhase: 90, mix: 65 } },
      { name: 'Subtle 12-String Air', parameters: { rate: 2.2, depth: 35, stereoPhase: 45, mix: 40 } },
    ],
  },
  {
    id: 'vst_tube_drive',
    name: 'WarmTube Saturation Overdrive',
    vendor: 'AbleMini Audio',
    version: '2.1.0',
    format: 'VST3',
    type: 'effect',
    category: 'Distortion',
    description: 'Analog vacuum tube modeling adding even-order harmonics, punchy warmth & tape glue.',
    color: '#f87171',
    parameters: [
      { id: 'drive', name: 'Drive / Heat', value: 35, min: 0, max: 100, unit: '%', defaultValue: 35 },
      { id: 'bias', name: 'Tube Bias', value: 50, min: 0, max: 100, unit: '%', defaultValue: 50 },
      { id: 'tone', name: 'High Cut Tone', value: 8500, min: 1000, max: 18000, unit: 'Hz', defaultValue: 8500 },
      { id: 'mix', name: 'Dry / Wet', value: 60, min: 0, max: 100, unit: '%', defaultValue: 60 },
    ],
    presets: [
      { name: 'Gentle Tape Warmth', parameters: { drive: 20, bias: 50, tone: 12000, mix: 50 } },
      { name: 'Crunchy Bass Fuzz', parameters: { drive: 75, bias: 70, tone: 4500, mix: 80 } },
    ],
  },
];

export const BUILTIN_VST_PLUGINS: VstPluginDefinition[] = MY_VST_PLUGINS;

/**
 * Automatically detects whether an added plugin or loaded file is an Instrument or Effect
 */
export function detectPluginType(
  pluginOrName: VstPluginDefinition | { type?: string; category?: string; name?: string } | string,
  extraText?: string
): VstPluginType {
  if (typeof pluginOrName === 'string') {
    const combined = `${pluginOrName} ${extraText || ''}`.toLowerCase();
    if (
      combined.includes('synth') ||
      combined.includes('instrument') ||
      combined.includes('vsti') ||
      combined.includes('bass') ||
      combined.includes('drum') ||
      combined.includes('piano') ||
      combined.includes('sampler') ||
      combined.includes('poly') ||
      combined.includes('modular') ||
      combined.includes('keys') ||
      combined.includes('vital') ||
      combined.includes('serum') ||
      combined.includes('surge') ||
      combined.includes('fm')
    ) {
      return 'instrument';
    }
    return 'effect';
  }

  if ('type' in pluginOrName && (pluginOrName.type === 'instrument' || pluginOrName.type === 'effect')) {
    return pluginOrName.type;
  }
  const nameOrCat = `${pluginOrName.category || ''} ${pluginOrName.name || ''}`.toLowerCase();
  if (
    nameOrCat.includes('synth') ||
    nameOrCat.includes('instrument') ||
    nameOrCat.includes('bass') ||
    nameOrCat.includes('drum') ||
    nameOrCat.includes('piano') ||
    nameOrCat.includes('sampler') ||
    nameOrCat.includes('vital') ||
    nameOrCat.includes('serum') ||
    nameOrCat.includes('surge') ||
    nameOrCat.includes('fm')
  ) {
    return 'instrument';
  }
  return 'effect';
}

/**
 * Create a new live VST/CLAP plugin instance from definition
 */
export function createVstInstance(definition: VstPluginDefinition): VstPluginInstance {
  const initialParams: Record<string, number> = {};
  definition.parameters.forEach((param) => {
    initialParams[param.id] = param.defaultValue;
  });

  CUSTOM_REGISTRY.set(definition.id, definition);

  return {
    instanceId: `vst_inst_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    pluginId: definition.id,
    name: definition.name,
    type: definition.type,
    format: definition.format,
    enabled: true,
    bypassed: false,
    mix: 1.0,
    wetDry: 100,
    sidechainSourceId: 'none',
    latencySamples: definition.latencySamples ?? 0,
    cpuLoadPct: 0.4,
    activeSlot: 'A',
    paramsA: { ...initialParams },
    paramsB: { ...initialParams },
    crashed: false,
    isMissing: false,
    parameters: initialParams,
  };
}

const CUSTOM_REGISTRY = new Map<string, VstPluginDefinition>();

export function registerVstDefinition(def: VstPluginDefinition) {
  CUSTOM_REGISTRY.set(def.id, def);
}

export function registerVstDefinitions(defs: VstPluginDefinition[]) {
  for (const def of defs) {
    CUSTOM_REGISTRY.set(def.id, def);
  }
}

export function getAllKnownVstDefinitions(): VstPluginDefinition[] {
  const byId = new Map<string, VstPluginDefinition>();
  for (const p of MY_VST_PLUGINS) byId.set(p.id, p);
  for (const [id, p] of CUSTOM_REGISTRY.entries()) byId.set(id, p);
  return Array.from(byId.values());
}

/**
 * Get definition by plugin ID
 */
export function getVstDefinition(pluginId: string): VstPluginDefinition | undefined {
  return MY_VST_PLUGINS.find((p) => p.id === pluginId) || CUSTOM_REGISTRY.get(pluginId);
}

export function isPluginMissing(instance: VstPluginInstance): boolean {
  return Boolean(instance.isMissing) || !getVstDefinition(instance.pluginId);
}

/**
 * Automated VST Plugin Directory Scanner via File System Access API
 * Scans user's VST plugins directory for .vst3, .dll, .component, .vstpreset files
 */
export async function scanForVstDirectory(): Promise<VstPluginDefinition[]> {
  const foundPlugins: VstPluginDefinition[] = [];

  // Check if browser supports showDirectoryPicker
  if ('showDirectoryPicker' in window) {
    try {
      const dirHandle = await (window as any).showDirectoryPicker({
        mode: 'read',
        startIn: 'desktop',
      });

      for await (const entry of (dirHandle as any).values()) {
        const name = entry.name as string;
        const lower = name.toLowerCase();
        if (
          lower.endsWith('.vst3') ||
          lower.endsWith('.dll') ||
          lower.endsWith('.component') ||
          lower.endsWith('.vstpreset') ||
          lower.endsWith('.vitalbank') ||
          lower.endsWith('.fxp')
        ) {
          const isVst3 = lower.endsWith('.vst3');
          const format: VstFormat = isVst3 ? 'VST3' : 'VST2';
          const type = detectPluginType(name);
          const cleanName = name.replace(/\.[^/.]+$/, '').replace(/[_-]/g, ' ');

          foundPlugins.push({
            id: `scanned_vst_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
            name: cleanName,
            format,
            type,
            category: type === 'instrument' ? 'Synthesizer' : 'Audio Effect',
            vendor: 'External VST',
            version: '1.0.0',
            description: `Scanned ${format} plugin from ${dirHandle.name}`,
            color: type === 'instrument' ? '#06b6d4' : '#ec4899',
            parameters: [
              { id: 'param1', name: 'Macro 1', value: 50, min: 0, max: 100, defaultValue: 50, step: 1, unit: '%' },
              { id: 'param2', name: 'Cutoff / Brightness', value: 8000, min: 100, max: 16000, defaultValue: 8000, step: 50, unit: 'Hz' },
              { id: 'param3', name: 'Mix / DryWet', value: 75, min: 0, max: 100, defaultValue: 75, step: 1, unit: '%' },
              { id: 'param4', name: 'Output Gain', value: 80, min: 0, max: 100, defaultValue: 80, step: 1, unit: '%' },
            ],
            presets: [
              { name: 'Default', parameters: { param1: 50, param2: 8000, param3: 75, param4: 80 } },
              { name: 'Production Ready', parameters: { param1: 75, param2: 12000, param3: 85, param4: 85 } },
            ],
          });
        }
      }
    } catch {
      // User cancelled picker
    }
  }

  return foundPlugins;
}
