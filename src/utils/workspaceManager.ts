import { ProjectState } from '../types/daw';
import { CATEGORIZED_SAMPLE_LIBRARY, SampleItem } from './sampleLibrary';
import { MASTER_FX_CATALOG, MasterFxCatalogItem } from './masterFxRack';
import { PIANO_KEYS_SET_1, PianoKeysSet1Preset } from './pianoKeysStage';
import { MY_VST_PLUGINS } from './vstPlugins';
import { UserCustomSample } from './customSampleStorage';
import { AETHER_WAVE_CATALOG_ITEM } from './aetherWave';
import { ABLE_REEL_PRO_CATALOG_ITEM } from './ableReelPro';
import { VstPluginDefinition } from '../types/daw';

export type WorkspacePresetId = 'compose' | 'beat' | 'vocal' | 'mix';

export type BottomDeckTabId =
  | 'piano'
  | 'sequencer'
  | 'letsplay'
  | 'instrument'
  | 'simpler'
  | 'pitcheditor'
  | 'drumrack'
  | 'drumlanes'
  | 'fx'
  | 'equalizer'
  | 'modulators'
  | 'spectrum';

export interface WorkspaceLayoutState {
  isBrowserMinimized: boolean;
  isTrackControlsMinimized: boolean;
  isDeckMinimized: boolean;
  isSpectrumOpen: boolean;
  isUniversalKnobsOpen: boolean;
  preferredDeckTab?: BottomDeckTabId;
}

export interface WorkspacePresetDefinition {
  id: WorkspacePresetId;
  label: string;
  shortLabel: string;
  description: string;
  layout: WorkspaceLayoutState;
}

export const WORKSPACE_PRESETS: WorkspacePresetDefinition[] = [
  {
    id: 'compose',
    label: 'Compose',
    shortLabel: 'Compose',
    description: 'Studio Browser + Timeline + Piano Roll & Macros',
    layout: {
      isBrowserMinimized: false,
      isTrackControlsMinimized: false,
      isDeckMinimized: false,
      isSpectrumOpen: false,
      isUniversalKnobsOpen: false,
      preferredDeckTab: 'piano',
    },
  },
  {
    id: 'beat',
    label: 'Beat / Sequencer',
    shortLabel: 'Beat/Seq',
    description: 'Compact browser + Drum/Step Sequencer bay',
    layout: {
      isBrowserMinimized: false,
      isTrackControlsMinimized: false,
      isDeckMinimized: false,
      isSpectrumOpen: false,
      isUniversalKnobsOpen: false,
      preferredDeckTab: 'sequencer',
    },
  },
  {
    id: 'vocal',
    label: 'Vocal / Pitch',
    shortLabel: 'Vocal/Clip',
    description: 'Wide timeline + Simpler / Clip Waveform & Pitch tools',
    layout: {
      isBrowserMinimized: true,
      isTrackControlsMinimized: false,
      isDeckMinimized: false,
      isSpectrumOpen: false,
      isUniversalKnobsOpen: false,
      preferredDeckTab: 'simpler',
    },
  },
  {
    id: 'mix',
    label: 'Mix / Master',
    shortLabel: 'Mix/Master',
    description: 'Wide track controls + FX Rack + Universal Macros + Spectrum',
    layout: {
      isBrowserMinimized: true,
      isTrackControlsMinimized: false,
      isDeckMinimized: false,
      isSpectrumOpen: true,
      isUniversalKnobsOpen: true,
      preferredDeckTab: 'fx',
    },
  },
];

export interface FocusModeSnapshot {
  active: boolean;
  restoreLayout: WorkspaceLayoutState | null;
}

export function enterFocusModeState(current: WorkspaceLayoutState): {
  nextLayout: WorkspaceLayoutState;
  snapshot: FocusModeSnapshot;
} {
  return {
    nextLayout: {
      ...current,
      isBrowserMinimized: true,
      isTrackControlsMinimized: true,
      isDeckMinimized: true,
      isUniversalKnobsOpen: false,
    },
    snapshot: {
      active: true,
      restoreLayout: { ...current },
    },
  };
}

export function exitFocusModeState(
  current: WorkspaceLayoutState,
  snapshot: FocusModeSnapshot
): {
  nextLayout: WorkspaceLayoutState;
  snapshot: FocusModeSnapshot;
} {
  const restored = snapshot.restoreLayout
    ? { ...snapshot.restoreLayout }
    : {
        ...current,
        isBrowserMinimized: false,
        isTrackControlsMinimized: false,
        isDeckMinimized: false,
      };
  return {
    nextLayout: restored,
    snapshot: {
      active: false,
      restoreLayout: null,
    },
  };
}

export function getWorkspacePresetById(id: WorkspacePresetId): WorkspacePresetDefinition {
  return WORKSPACE_PRESETS.find((p) => p.id === id) || WORKSPACE_PRESETS[0];
}

// ============================================================================
// UNIFIED STUDIO BROWSER CROSS-TAB SEARCH
// ============================================================================

export type BrowserSearchResultGroup =
  | {
      kind: 'core_instrument';
      id: string;
      name: string;
      subtitle: string;
      instrumentPresetId: 'blank_midi' | 'simpler' | 'drumrack' | 'sequencer' | 'aether_wave' | 'able_reel_pro';
    }
  | {
      kind: 'key_instrument';
      id: string;
      name: string;
      subtitle: string;
      item: PianoKeysSet1Preset;
    }
  | {
      kind: 'sample';
      id: string;
      name: string;
      subtitle: string;
      sample: SampleItem;
    }
  | {
      kind: 'fx';
      id: string;
      name: string;
      subtitle: string;
      fx: MasterFxCatalogItem;
    }
  | {
      kind: 'modulator';
      id: string;
      name: string;
      subtitle: string;
      modKind: 'lfo' | 'env_follower';
    }
  | {
      kind: 'vst';
      id: string;
      name: string;
      subtitle: string;
      vst: VstPluginDefinition;
    }
  | {
      kind: 'user_sample';
      id: string;
      name: string;
      subtitle: string;
      userSample: UserCustomSample;
    };

export interface StudioBrowserSearchMatches {
  instruments: BrowserSearchResultGroup[];
  samples: BrowserSearchResultGroup[];
  fx: BrowserSearchResultGroup[];
  userSamples: BrowserSearchResultGroup[];
  totalCount: number;
}

const CORE_INSTRUMENTS_SEARCH_CATALOG: Array<{
  id: string;
  name: string;
  subtitle: string;
  keywords: string;
  instrumentPresetId: 'blank_midi' | 'simpler' | 'drumrack' | 'sequencer' | 'aether_wave' | 'able_reel_pro';
}> = [
  {
    id: 'core_blank_midi',
    name: 'Blank Instrument / Poly Synth',
    subtitle: 'Instrument Track Bay • Sawtooth Poly Synth',
    keywords: 'midi synth poly blank track',
    instrumentPresetId: 'blank_midi',
  },
  {
    id: 'core_simpler',
    name: 'Simpler Sampler',
    subtitle: 'Instrument Track Bay • Slice, Warp & Envelope Sampler',
    keywords: 'sampler simpler chop audio slice warp',
    instrumentPresetId: 'simpler',
  },
  {
    id: 'core_drumrack',
    name: 'Drum Rack',
    subtitle: 'Instrument Track Bay • 16/36 Pad Drum Slicer',
    keywords: 'drum rack pads kit 808 909 percussion',
    instrumentPresetId: 'drumrack',
  },
  {
    id: 'core_sequencer',
    name: 'Ultimate Sequencer',
    subtitle: 'Instrument Track Bay • Polymetric Step Sequencer',
    keywords: 'step sequencer euclidean pattern beat',
    instrumentPresetId: 'sequencer',
  },
  {
    id: 'core_aether_wave',
    name: AETHER_WAVE_CATALOG_ITEM.name,
    subtitle: 'Flagship Master Wavetable Synth • 3 Osc + Dual Filter',
    keywords: 'wavetable synth lead bass pad aether wave',
    instrumentPresetId: 'aether_wave',
  },
  {
    id: 'core_able_reel_pro',
    name: ABLE_REEL_PRO_CATALOG_ITEM.name,
    subtitle: 'Rust ReelSynth Flagship • 256-Frame 3D WT · SVF · Bezier Matrix',
    keywords: 'wavetable synth reelsynth ablereel pro vital serum svf lfo mod matrix',
    instrumentPresetId: 'able_reel_pro',
  },
];

export type StudioBrowserFilterCategory = 'all' | 'midi' | 'audio' | 'vocal';

export function matchesBrowserCategoryFilter(
  filter: StudioBrowserFilterCategory,
  group: 'instrument' | 'sample' | 'fx' | 'user_sample',
  haystack: string
): boolean {
  if (filter === 'all') return true;
  const h = haystack.toLowerCase();
  if (filter === 'vocal') {
    return /vocal|vox|choir|voice|acapella|sing|chant|harmony/.test(h);
  }
  if (filter === 'midi') {
    return group === 'instrument' || /midi|synth|keys|piano|arp|bassline|chord/.test(h);
  }
  if (filter === 'audio') {
    return group === 'sample' || group === 'user_sample' || /loop|drum|perc|break|audio|wav|808|fx/.test(h);
  }
  return true;
}

export function searchStudioBrowserItems(
  query: string,
  userSamples: UserCustomSample[] = [],
  categoryFilter: StudioBrowserFilterCategory = 'all'
): StudioBrowserSearchMatches {
  const tokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  if (tokens.length === 0 && categoryFilter === 'all') {
    return { instruments: [], samples: [], fx: [], userSamples: [], totalCount: 0 };
  }

  const matchesTokens = (...fields: Array<string | number | undefined>) => {
    if (tokens.length === 0) return true;
    const haystack = fields
      .filter((f) => f !== undefined && f !== null)
      .join(' ')
      .toLowerCase();
    return tokens.every((tok) => haystack.includes(tok));
  };

  const instruments: BrowserSearchResultGroup[] = [];
  for (const core of CORE_INSTRUMENTS_SEARCH_CATALOG) {
    const hay = `${core.name} ${core.subtitle} ${core.keywords}`;
    if (
      matchesTokens(core.name, core.subtitle, core.keywords) &&
      matchesBrowserCategoryFilter(categoryFilter, 'instrument', hay)
    ) {
      instruments.push({
        kind: 'core_instrument',
        id: core.id,
        name: core.name,
        subtitle: core.subtitle,
        instrumentPresetId: core.instrumentPresetId,
      });
    }
  }
  for (const keyInst of PIANO_KEYS_SET_1) {
    const hay = `${keyInst.name} ${keyInst.subtitle} ${keyInst.gmLabel} keys piano`;
    if (
      matchesTokens(keyInst.name, keyInst.subtitle, keyInst.gmLabel, 'keys piano') &&
      matchesBrowserCategoryFilter(categoryFilter, 'instrument', hay)
    ) {
      instruments.push({
        kind: 'key_instrument',
        id: `key_${keyInst.skinId}`,
        name: keyInst.name,
        subtitle: `${keyInst.subtitle} • ${keyInst.gmLabel}`,
        item: keyInst,
      });
    }
  }

  const samples: BrowserSearchResultGroup[] = [];
  for (const [category, list] of Object.entries(CATEGORIZED_SAMPLE_LIBRARY)) {
    for (const smp of list) {
      const hay = `${smp.name} ${category} ${smp.bpm ? `${smp.bpm} bpm` : ''}`;
      if (
        matchesTokens(smp.name, category, smp.bpm ? `${smp.bpm} bpm` : '') &&
        matchesBrowserCategoryFilter(categoryFilter, 'sample', hay)
      ) {
        samples.push({
          kind: 'sample',
          id: smp.id,
          name: smp.name,
          subtitle: `${category} • ${smp.durationSeconds}s${smp.bpm ? ` • ${smp.bpm} BPM` : ''}`,
          sample: smp,
        });
      }
    }
  }

  const fx: BrowserSearchResultGroup[] = [];
  for (const item of MASTER_FX_CATALOG) {
    const extraKeywords =
      item.id === 'parametric_eq'
        ? 'equalizer eq ableeq able eq pro dynamic spectral linear phase'
        : '';
    const hay = `${item.name} ${item.subtitle} ${item.category} ${extraKeywords} effect fx`;
    if (
      matchesTokens(item.name, item.subtitle, item.category, extraKeywords, 'effect fx') &&
      matchesBrowserCategoryFilter(categoryFilter, 'fx', hay)
    ) {
      fx.push({
        kind: 'fx',
        id: item.id,
        name: item.id === 'parametric_eq' ? 'Equalizer · AbleEQ Pro / Parametric EQ' : item.name,
        subtitle:
          item.id === 'parametric_eq'
            ? `${item.category} • 24-Band Dynamic, Spectral & 4-Band EQ`
            : `${item.category} • ${item.subtitle}`,
        fx: item,
      });
    }
  }
  const modItems: Array<{ kind: 'lfo' | 'env_follower'; name: string; sub: string }> = [
    { kind: 'lfo', name: 'LFO Modulator', sub: 'BPM-Synced Multi-Shape LFO' },
    { kind: 'env_follower', name: 'Envelope Follower', sub: 'Audio-Driven Dynamic Mapper' },
  ];
  for (const mod of modItems) {
    const hay = `${mod.name} ${mod.sub} modulator`;
    if (
      matchesTokens(mod.name, mod.sub, 'modulator') &&
      matchesBrowserCategoryFilter(categoryFilter, 'fx', hay)
    ) {
      fx.push({
        kind: 'modulator',
        id: `mod_${mod.kind}`,
        name: mod.name,
        subtitle: mod.sub,
        modKind: mod.kind,
      });
    }
  }
  for (const vst of MY_VST_PLUGINS.filter((p) => p.type === 'effect')) {
    const hay = `${vst.name} ${vst.category} ${vst.format} ${vst.vendor} vst effect`;
    if (
      matchesTokens(vst.name, vst.category, vst.format, vst.vendor, 'vst effect') &&
      matchesBrowserCategoryFilter(categoryFilter, 'fx', hay)
    ) {
      fx.push({
        kind: 'vst',
        id: vst.id,
        name: vst.name,
        subtitle: `${vst.format} • ${vst.category}`,
        vst,
      });
    }
  }

  const matchedUserSamples: BrowserSearchResultGroup[] = [];
  for (const u of userSamples) {
    const hay = `${u.name} ${u.category} my library user sample`;
    if (
      matchesTokens(u.name, u.category, 'my library user sample') &&
      matchesBrowserCategoryFilter(categoryFilter, 'user_sample', hay)
    ) {
      matchedUserSamples.push({
        kind: 'user_sample',
        id: u.id,
        name: u.name,
        subtitle: `My Library • ${u.fileSizeFormatted}`,
        userSample: u,
      });
    }
  }

  const totalCount =
    instruments.length + samples.length + fx.length + matchedUserSamples.length;
  return {
    instruments,
    samples,
    fx,
    userSamples: matchedUserSamples,
    totalCount,
  };
}

// ============================================================================
// COMMAND PALETTE FILTER & RANKING
// ============================================================================

export interface CommandPaletteAction {
  id: string;
  label: string;
  category: string;
  shortcut?: string;
  keywords?: string[];
  disabled?: boolean;
  onExecute: () => void;
}

export function filterCommandPaletteItems<T extends Pick<CommandPaletteAction, 'id' | 'label' | 'category' | 'keywords'>>(
  items: T[],
  query: string
): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return items;
  const tokens = q.split(/\s+/).filter(Boolean);

  const scored: Array<{ item: T; score: number }> = [];
  for (const item of items) {
    const labelL = item.label.toLowerCase();
    const catL = item.category.toLowerCase();
    const kwL = (item.keywords || []).join(' ').toLowerCase();
    const hay = `${labelL} ${catL} ${kwL}`;

    if (!tokens.every((t) => hay.includes(t))) continue;

    let score = 0;
    if (labelL === q) score += 100;
    else if (labelL.startsWith(q)) score += 65;
    else if (labelL.includes(q)) score += 40;
    else if (tokens.every((t) => labelL.includes(t))) score += 25;
    else score += 10;

    scored.push({ item, score });
  }

  scored.sort((a, b) => b.score - a.score || a.item.label.localeCompare(b.item.label));
  return scored.map((s) => s.item);
}

// ============================================================================
// TIMELINE SNAPSHOTS & LABELED UNDO HISTORY
// ============================================================================

export interface LabeledHistoryEntry {
  id: string;
  label: string;
  timestamp: number;
  project: ProjectState;
}

export interface ProjectTimelineSnapshot {
  id: string;
  name: string;
  createdAt: number;
  bpm: number;
  trackCount: number;
  project: ProjectState;
}

export function createNamedSnapshot(
  name: string,
  project: ProjectState,
  now: number = Date.now()
): ProjectTimelineSnapshot {
  const cleanName = name.trim() || `Snapshot ${new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
  return {
    id: `snap_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName.slice(0, 48),
    createdAt: now,
    bpm: project.bpm,
    trackCount: project.tracks.length,
    project: JSON.parse(JSON.stringify(project)) as ProjectState,
  };
}

export function trimNamedSnapshots(
  snapshots: ProjectTimelineSnapshot[],
  maxCount: number = 16
): ProjectTimelineSnapshot[] {
  if (snapshots.length <= maxCount) return snapshots;
  return snapshots.slice(snapshots.length - maxCount);
}

// ============================================================================
// COMPACT HOVER HUD PILL PUB/SUB + VALUE FORMATTERS
// ============================================================================

export interface CompactHudPayload {
  label: string;
  value: string;
  accent?: string;
  x?: number;
  y?: number;
}

type HudListener = (payload: CompactHudPayload | null) => void;
const hudListeners = new Set<HudListener>();
let activeHudPayload: CompactHudPayload | null = null;
let hudAutoClearTimer: ReturnType<typeof setTimeout> | null = null;

export function publishCompactHud(payload: CompactHudPayload | null, autoHideMs: number = 1100): void {
  activeHudPayload = payload;
  if (hudAutoClearTimer !== null) {
    clearTimeout(hudAutoClearTimer);
    hudAutoClearTimer = null;
  }
  hudListeners.forEach((fn) => fn(activeHudPayload));
  if (payload && autoHideMs > 0 && typeof setTimeout === 'function') {
    hudAutoClearTimer = setTimeout(() => {
      activeHudPayload = null;
      hudAutoClearTimer = null;
      hudListeners.forEach((fn) => fn(null));
    }, autoHideMs);
  }
}

export function clearCompactHud(): void {
  publishCompactHud(null, 0);
}

export function subscribeCompactHud(listener: HudListener): () => void {
  hudListeners.add(listener);
  listener(activeHudPayload);
  return () => {
    hudListeners.delete(listener);
  };
}

export function formatHudBarBeat(beat: number): string {
  const safe = Math.max(0, Number.isFinite(beat) ? beat : 0);
  const bar = Math.floor(safe / 4) + 1;
  const beatInBar = Math.floor(safe % 4) + 1;
  const sixteenth = Math.floor(((safe % 1) * 4) + 1e-6) + 1;
  return `Bar ${bar}.${beatInBar}.${Math.min(4, sixteenth)}`;
}

export function formatHudDbFromLinear(linearGain: number): string {
  if (!Number.isFinite(linearGain) || linearGain <= 0.0001) return '-∞ dB';
  const db = 20 * Math.log10(linearGain);
  return `${db > 0 ? '+' : ''}${db.toFixed(1)} dB`;
}

export function formatHudHz(hz: number): string {
  if (!Number.isFinite(hz)) return '0 Hz';
  if (hz >= 1000) return `${(hz / 1000).toFixed(2)} kHz`;
  return `${Math.round(hz)} Hz`;
}

export function formatHudCents(cents: number): string {
  const rounded = Math.round(Number.isFinite(cents) ? cents : 0);
  return `${rounded > 0 ? '+' : ''}${rounded}¢`;
}

// ============================================================================
// ADAPTIVE BOTTOM BAY CONTEXT RESOLUTION
// ============================================================================

export function resolveAdaptiveBottomTabForClip(params: {
  clipKind: 'audio' | 'midi';
  isSequencerTrack?: boolean;
  isDrumTrack?: boolean;
}): BottomDeckTabId {
  if (params.clipKind === 'audio') return 'simpler';
  if (params.isSequencerTrack) return 'sequencer';
  if (params.isDrumTrack) return 'drumlanes';
  return 'piano';
}
