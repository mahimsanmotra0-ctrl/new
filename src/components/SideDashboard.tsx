/**
 * AbleMini Pi Audio OS - Studio Browser & Track Controls
 * Features:
 * - Two main action buttons: + Load Audio & + Blank MIDI
 * - 3 Clean Library Tabs: Instruments (All Synths & Soundfonts), Loops & Samples, and My Library (Permanent User Samples)
 * - Zero VST naming: all instruments are named cleanly (Wavetable Poly Synth, Modular Hybrid Synth, Grand Piano, Rhodes, etc.)
 * - Permanent User Sample Library saved in localStorage across all projects
 * - Removed confusing VST Effects Rack Dropper!
 * - 10-12 Quick Sound-Altering Knobs (Pitch, Cutoff, Resonance, Reverb, Delay, Drive, Punch, Attack, Release, Chorus, Pan, Volume)
 * - Smooth, unblocked scrolling with generous bottom padding so rotary knobs are always accessible
 * - Non-intrusive AdSense banner at bottom
 */

import React, { useRef, useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  Plus,
  Upload,
  Trash2,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  ArrowLeft,
  ArrowRight,
  History,
  MousePointerClick,
  GripVertical,
  Music,
  Sparkles,
  Layers,
  SlidersHorizontal,
  Volume2,
  Play,
  Pause,
  SkipBack,
  Square,
  Bookmark,
  FolderOpen,
  Power,
  Activity,
  ShieldCheck,
  Grid,
  Search,
  X,
  Headphones,
  Star,
  RefreshCw,
  Plug,
  Mic,
} from 'lucide-react';
import {
  KeyInstrumentId,
  KeyInstrumentSettings,
  MasterFxCardNode,
  MasterFxCategory,
  MasterFxChainNode,
  MasterFxId,
  Track,
  UltimateSequencerState,
} from '../types/daw';
import { RotaryKnob } from './RotaryKnob';
import { CustomSamplerPreset } from '../utils/presets';
import { createDefaultKeyInstrumentSettings } from '../utils/keyInstruments';
import { AETHER_WAVE_CATALOG_ITEM } from '../utils/aetherWave';
import { ABLE_REEL_PRO_CATALOG_ITEM } from '../utils/ableReelPro';
import {
  MASTER_FX_CATALOG,
  getCardActiveParams,
  getMasterFxCatalogItem,
} from '../utils/masterFxRack';
import {
  CATEGORIZED_SAMPLE_LIBRARY,
  SampleItem,
  generateSampleAudioBuffer,
} from '../utils/sampleLibrary';
import {
  getUserCustomSamples,
  saveUserCustomSample,
  deleteUserCustomSample,
  ensureUserCustomSampleBuffer,
  UserCustomSample,
} from '../utils/customSampleStorage';
import { formatSampleDuration } from '../utils/customSampleMath';
import { AdSenseBanner } from './AdSenseBanner';
import { AudioEngine } from '../audio/AudioEngine';
import { InstrumentSymbolIcon } from './InstrumentSymbolIcon';
import { deriveTrackVisualTokens, resolveTrackSymbolId } from '../utils/trackAppearance';
import {
  PIANO_KEYS_SET_1,
  PianoKeySkinId,
  buildTrackPresetForPianoSkin,
} from '../utils/pianoKeysStage';
import { MY_VST_PLUGINS, registerVstDefinitions } from '../utils/vstPlugins';
import { NativeVstBridge } from '../utils/nativeVstBridge';
import type { VstPluginDefinition } from '../types/daw';
import { createDefaultUltimateSequencer } from '../utils/ultimateSequencer';
import {
  BrowserSearchResultGroup,
  StudioBrowserFilterCategory,
  searchStudioBrowserItems,
} from '../utils/workspaceManager';
import {
  moveItemByDelta,
  reorderItemToTarget,
  resolveOrderedIds,
  resolveOrderedItems,
} from '../utils/browserWidgetOrder';
import {
  type BrowserHistoryActionKind,
  type BrowserSelectedItemRef,
  type StudioBrowserHistoryState,
  type StudioBrowserPluginFormatFilter,
  type StudioBrowserSnapshot,
  canStepBrowserHistoryBack,
  canStepBrowserHistoryForward,
  clearBrowserHistoryState,
  formatHistoryRelativeTime,
  jumpToBrowserHistoryEntry,
  loadStudioBrowserHistory,
  recordBrowserHistoryState,
  saveStudioBrowserHistory,
  stepBrowserHistoryBack,
  stepBrowserHistoryForward,
} from '../utils/studioBrowserHistory';
import {
  createInitialDragWiggleState,
  decayDragWiggleState,
  formatDragWiggleTransform,
  stepDragWiggleState,
} from '../utils/dragWiggleMath';

let transparentDragImg: HTMLCanvasElement | null = null;
function getTransparentDragImage(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (!transparentDragImg) {
    const c = document.createElement('canvas');
    c.width = 1;
    c.height = 1;
    transparentDragImg = c;
  }
  return transparentDragImg;
}

const DEFAULT_INSTRUMENT_BAY_ORDER = [
  'blank_midi',
  'simpler',
  'drumrack',
  'sequencer',
  'aether_wave',
  'able_reel_pro',
] as const;

const DEFAULT_KEYS_ORDER: string[] = PIANO_KEYS_SET_1.map((item) => item.skinId);
const DEFAULT_INSTRUMENT_SECTION_ORDER = ['track_bay', 'keys'] as const;

function readSavedWidgetOrder(storageKey: string, defaults: readonly string[]): string[] {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return [...defaults];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [...defaults];
    return resolveOrderedIds(
      defaults,
      parsed.filter((v): v is string => typeof v === 'string')
    );
  } catch {
    return [...defaults];
  }
}

const PianoKeysLogoBadge: React.FC<{
  skinId: PianoKeySkinId;
  swatchColor: string;
  accentColor: string;
}> = ({ skinId, swatchColor, accentColor }) => {
  const palette =
    skinId === 'concert_grand'
      ? {
          frame: '#131618',
          whiteKey: '#e7ece8',
          blackKey: '#111315',
          divider: '#9ca8a1',
          rim: 'rgba(212,163,89,0.45)',
        }
      : skinId === 'bright_pop'
      ? {
          frame: '#dbe2e8',
          whiteKey: '#f8fafc',
          blackKey: '#0f172a',
          divider: '#cbd5e1',
          rim: 'rgba(125,211,252,0.55)',
        }
      : skinId === 'soft_felt'
      ? {
          frame: '#3d291d',
          whiteKey: '#ede7dc',
          blackKey: '#191412',
          divider: '#bfb5a6',
          rim: 'rgba(229,184,123,0.42)',
        }
      : skinId === 'classic_rhodes'
      ? {
          frame: '#261c18',
          whiteKey: '#c58f6b',
          blackKey: '#1b1411',
          divider: '#8e6248',
          rim: 'rgba(197,143,107,0.45)',
        }
      : skinId === 'wurlitzer'
      ? {
          frame: '#352e27',
          whiteKey: '#e2d3b1',
          blackKey: '#1a1714',
          divider: '#b4a382',
          rim: 'rgba(217,119,6,0.45)',
        }
      : skinId === 'fm_dx7'
      ? {
          frame: '#1d2421',
          whiteKey: '#d8ebe2',
          blackKey: '#101513',
          divider: '#94afa3',
          rim: 'rgba(87,217,159,0.45)',
        }
      : {
          frame: swatchColor,
          whiteKey: '#eadfc9',
          blackKey: '#161311',
          divider: '#b8aa8f',
          rim: accentColor,
        };

  return (
    <span
      data-testid={`piano-keys-logo-${skinId}`}
      className="w-[22px] h-[22px] rounded-[4px] shrink-0 overflow-hidden flex items-center justify-center shadow-xs"
      style={{
        backgroundColor: palette.frame,
        border: `1px solid ${palette.rim}`,
      }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 24 24" className="w-[18px] h-[18px] block">
        <rect x="2" y="2.5" width="20" height="19" rx="2" fill={palette.whiteKey} />
        <line x1="8.6" y1="2.5" x2="8.6" y2="21.5" stroke={palette.divider} strokeWidth="1" />
        <line x1="15.4" y1="2.5" x2="15.4" y2="21.5" stroke={palette.divider} strokeWidth="1" />
        <rect x="6.5" y="2.5" width="4.2" height="11.5" rx="0.8" fill={palette.blackKey} />
        <rect x="13.3" y="2.5" width="4.2" height="11.5" rx="0.8" fill={palette.blackKey} />
      </svg>
    </span>
  );
};

function extractAuditionPeaks(buffer: AudioBuffer, bars: number = 64): number[] {
  const ch = buffer.getChannelData(0);
  const len = ch.length;
  if (len === 0) return new Array(bars).fill(0.15);
  const step = Math.max(1, Math.floor(len / bars));
  const peaks: number[] = new Array(bars);
  let maxPeak = 0.001;
  for (let i = 0; i < bars; i++) {
    const start = i * step;
    const end = Math.min(len, start + step);
    let pk = 0;
    const stride = Math.max(1, Math.floor((end - start) / 24));
    for (let j = start; j < end; j += stride) {
      const a = Math.abs(ch[j]);
      if (a > pk) pk = a;
    }
    peaks[i] = pk;
    if (pk > maxPeak) maxPeak = pk;
  }
  return peaks.map((p) => Math.max(0.06, Math.min(1, p / maxPeak)));
}

interface SideDashboardProps {
  selectedTrack?: Track;
  onAddMidiTrack: () => void;
  onAddVocalTrack?: () => void;
  onAddAudioSampleFile: (file: File) => void;
  onAddSampleItemTrack?: (sample: SampleItem) => void;
  onAddUserSampleTrack?: (userSample: UserCustomSample) => void;
  onAddInstrumentTrack?: (preset: {
    name: string;
    type: 'midi' | 'audio';
    instrumentType: 'piano' | 'rhodes' | 'pluck' | 'harpsichord' | 'organ' | 'guitar' | 'strings' | 'brass' | 'lead' | 'bass' | 'pad' | 'drums' | 'vocal' | 'sampler' | 'synth' | 'custom';
    color: string;
    keyInstrumentId?: KeyInstrumentId;
    instrumentSettings?: KeyInstrumentSettings;
    soundfontInstrumentId?: string;
    gmBank?: number;
    gmProgram?: number;
    waveform?: 'sawtooth' | 'square' | 'triangle' | 'sine';
    attack?: number;
    release?: number;
    filterCutoff?: number;
    samplerPreset?: CustomSamplerPreset;
    isSequencerTrack?: boolean;
    sequencer?: UltimateSequencerState;
  }) => void;
  onAddMasterFxEffect?: (effectId: MasterFxId) => void;
  onAddModulator?: (kind: 'lfo' | 'env_follower') => void;
  onAddVstPlugin?: (pluginId: string) => void;
  onOpenMasterLimiter?: () => void;
  onOpenAbleEqPro?: (targetId: 'master' | string) => void;
  onOpenAbleCompPro?: (targetId: 'master' | string) => void;
  onInspectTrackFx?: (trackId: string, fxInstanceId: string) => void;
  onDeleteSelectedTrack: (trackId: string) => void;
  onUpdateTrack: (trackId: string, updates: Partial<Track>) => void;
  focusedAutomationParam?: { trackId: string; paramId: string } | null;
  onFocusTrackKnobAutomation?: (trackId: string, paramId: string, currentDomainVal?: number) => void;
  onEndTrackKnobAutomation?: (trackId: string, paramId: string) => void;
  onKnobAreaHoverChange?: (hovering: boolean) => void;
  bottomClearancePx?: number;
  isMinimized?: boolean;
  onSetMinimized?: (minimized: boolean) => void;
  autoHideEnabled?: boolean;
}

function flattenTrackFxCards(chain?: MasterFxChainNode[]): Array<{ card: MasterFxCardNode; rackName?: string }> {
  if (!chain || chain.length === 0) return [];
  const list: Array<{ card: MasterFxCardNode; rackName?: string }> = [];
  for (const node of chain) {
    if (node.kind === 'effect') {
      list.push({ card: node });
    } else if (node.kind === 'rack') {
      for (const child of node.children) {
        list.push({ card: child, rackName: node.name });
      }
    }
  }
  return list;
}

function toggleFxCardBypassInChain(chain: MasterFxChainNode[], instanceId: string): MasterFxChainNode[] {
  return chain.map((node) => {
    if (node.kind === 'effect') {
      return node.instanceId === instanceId ? { ...node, enabled: !node.enabled } : node;
    }
    return {
      ...node,
      children: node.children.map((c) =>
        c.instanceId === instanceId ? { ...c, enabled: !c.enabled } : c
      ),
    };
  });
}

function removeFxCardInChain(chain: MasterFxChainNode[], instanceId: string): MasterFxChainNode[] {
  const next: MasterFxChainNode[] = [];
  for (const node of chain) {
    if (node.kind === 'effect') {
      if (node.instanceId !== instanceId) next.push(node);
    } else {
      const remaining = node.children.filter((c) => c.instanceId !== instanceId);
      if (remaining.length > 0) {
        next.push({ ...node, children: remaining });
      }
    }
  }
  return next;
}

export const SideDashboard: React.FC<SideDashboardProps> = ({
  selectedTrack,
  onAddMidiTrack,
  onAddVocalTrack,
  onAddAudioSampleFile,
  onAddSampleItemTrack,
  onAddUserSampleTrack,
  onAddInstrumentTrack,
  onAddMasterFxEffect,
  onAddModulator,
  onAddVstPlugin,
  onOpenMasterLimiter,
  onOpenAbleEqPro,
  onOpenAbleCompPro,
  onInspectTrackFx,
  onDeleteSelectedTrack,
  onUpdateTrack,
  focusedAutomationParam,
  onFocusTrackKnobAutomation,
  onEndTrackKnobAutomation,
  onKnobAreaHoverChange,
  bottomClearancePx = 0,
  isMinimized: controlledMinimized,
  onSetMinimized,
  autoHideEnabled = false,
}) => {
  const [localMinimized, setLocalMinimized] = useState<boolean>(false);
  const isMinimized = controlledMinimized !== undefined ? controlledMinimized : localMinimized;
  const setIsMinimized = (next: boolean) => {
    onSetMinimized?.(next);
    if (controlledMinimized === undefined) {
      setLocalMinimized(next);
    }
  };

  const DEFAULT_BROWSER_WIDTH = 288;
  const MIN_BROWSER_WIDTH = 210;
  const MAX_BROWSER_WIDTH = 520;
  const [browserWidth, setBrowserWidth] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('ablemini_studio_browser_width'));
      if (Number.isFinite(saved) && saved >= MIN_BROWSER_WIDTH && saved <= MAX_BROWSER_WIDTH) {
        return saved;
      }
    } catch {
      // ignore
    }
    return DEFAULT_BROWSER_WIDTH;
  });
  const [isResizingBrowser, setIsResizingBrowser] = useState<boolean>(false);
  const browserResizeStartRef = useRef<{ startX: number; startWidth: number } | null>(null);

  useEffect(() => {
    if (!isResizingBrowser) return;
    const handleMouseMove = (e: MouseEvent) => {
      const start = browserResizeStartRef.current;
      if (!start) return;
      const next = Math.max(
        MIN_BROWSER_WIDTH,
        Math.min(MAX_BROWSER_WIDTH, Math.round(start.startWidth + (e.clientX - start.startX)))
      );
      setBrowserWidth(next);
    };
    const handleMouseUp = () => {
      setIsResizingBrowser(false);
      browserResizeStartRef.current = null;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    document.body.style.cursor = 'ew-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizingBrowser]);

  useEffect(() => {
    try {
      localStorage.setItem('ablemini_studio_browser_width', String(browserWidth));
    } catch {
      // ignore
    }
  }, [browserWidth]);

  const browserAsideRef = useRef<HTMLElement | null>(null);
  const autoHideTimerRef = useRef<number | null>(null);
  const hoverPreviewTimerRef = useRef<number | null>(null);
  const hoverPreviewActiveIdRef = useRef<string | null>(null);

  // 5 Primary Library Sections: Instruments, Loops & Sounds, FX Effects, Plugins (VST3/CLAP), My Library
  const [libraryTab, setLibraryTab] = useState<'instruments' | 'samples' | 'fx' | 'plugins' | 'mylibrary'>('instruments');
  const [pluginFormatFilter, setPluginFormatFilter] = useState<StudioBrowserPluginFormatFilter>('ALL');
  const [pluginDeveloperFilter, setPluginDeveloperFilter] = useState<string>('ALL');
  const [pluginCategoryFilter, setPluginCategoryFilter] = useState<'all' | 'instrument' | 'effect'>('all');
  const [fxVstFormatFilter, setFxVstFormatFilter] = useState<StudioBrowserPluginFormatFilter>('ALL');
  const [fxVstDeveloperFilter, setFxVstDeveloperFilter] = useState<string>('ALL');
  const [pluginSearchQuery, setPluginSearchQuery] = useState<string>('');
  const [pluginFavorites, setPluginFavorites] = useState<string[]>(() =>
    NativeVstBridge.getInstance().getFavoritePluginIds()
  );
  const [nativePlugins, setNativePlugins] = useState<VstPluginDefinition[]>(() => {
    const cached = NativeVstBridge.getInstance().loadCachedIndex().plugins.filter((p) => p.isNative);
    registerVstDefinitions(cached);
    return cached;
  });
  const [isScanningPlugins, setIsScanningPlugins] = useState<boolean>(false);
  const [pluginScanMessage, setPluginScanMessage] = useState<string>('');

  useEffect(() => {
    const bridge = NativeVstBridge.getInstance();
    if (!bridge.isNativeHostAvailable()) return;
    void bridge.getNativeIndex().then((idx) => {
      const onlyNative = idx.plugins.filter((p) => p.isNative);
      registerVstDefinitions(onlyNative);
      setNativePlugins(onlyNative);
    });
  }, []);
  const [sampleCategoryFilter, setSampleCategoryFilter] = useState<string>('Loops');
  const [browserCategoryFilter, setBrowserCategoryFilter] = useState<StudioBrowserFilterCategory>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [hoverPreviewEnabled, setHoverPreviewEnabled] = useState<boolean>(false);

  // Ableton-style Infinite Studio Browser History (searches, filters, tabs & selected items)
  const [selectedBrowserItem, setSelectedBrowserItem] = useState<BrowserSelectedItemRef | null>(null);
  const [browserHistory, setBrowserHistory] = useState<StudioBrowserHistoryState>(() =>
    loadStudioBrowserHistory({
      libraryTab: 'instruments',
      searchQuery: '',
      browserCategoryFilter: 'all',
      sampleCategoryFilter: 'Loops',
      pluginFormatFilter: 'ALL',
      pluginDeveloperFilter: 'ALL',
      pluginCategoryFilter: 'all',
      pluginSearchQuery: '',
      selectedItem: null,
    })
  );
  const [isHistoryPanelOpen, setIsHistoryPanelOpen] = useState<boolean>(false);
  const [historyFilterQuery, setHistoryFilterQuery] = useState<string>('');
  const searchDebounceTimerRef = useRef<number | null>(null);
  const historyPanelRef = useRef<HTMLDivElement | null>(null);

  const getCurrentBrowserSnapshot = (
    overrides?: Partial<StudioBrowserSnapshot>
  ): StudioBrowserSnapshot => ({
    libraryTab,
    searchQuery,
    browserCategoryFilter,
    sampleCategoryFilter,
    pluginFormatFilter,
    pluginDeveloperFilter,
    pluginCategoryFilter,
    pluginSearchQuery,
    selectedItem: selectedBrowserItem,
    ...overrides,
  });

  const cancelPendingSearchHistory = () => {
    if (searchDebounceTimerRef.current !== null) {
      window.clearTimeout(searchDebounceTimerRef.current);
      searchDebounceTimerRef.current = null;
    }
  };

  const commitBrowserHistory = (
    action: BrowserHistoryActionKind,
    overrides?: Partial<StudioBrowserSnapshot>
  ) => {
    cancelPendingSearchHistory();
    const snap = getCurrentBrowserSnapshot(overrides);
    setBrowserHistory((prev) => recordBrowserHistoryState(prev, action, snap));
  };

  const scheduleSearchHistoryCommit = (overrides: Partial<StudioBrowserSnapshot>) => {
    cancelPendingSearchHistory();
    searchDebounceTimerRef.current = window.setTimeout(() => {
      searchDebounceTimerRef.current = null;
      const snap = getCurrentBrowserSnapshot(overrides);
      setBrowserHistory((prev) => recordBrowserHistoryState(prev, 'search', snap));
    }, 400);
  };

  const applyBrowserSnapshot = (snap: StudioBrowserSnapshot) => {
    cancelPendingSearchHistory();
    setLibraryTab(snap.libraryTab);
    setSearchQuery(snap.searchQuery);
    setBrowserCategoryFilter(snap.browserCategoryFilter);
    setSampleCategoryFilter(snap.sampleCategoryFilter);
    setPluginFormatFilter(snap.pluginFormatFilter);
    setPluginDeveloperFilter(snap.pluginDeveloperFilter || 'ALL');
    setPluginCategoryFilter(snap.pluginCategoryFilter);
    setPluginSearchQuery(snap.pluginSearchQuery);
    setSelectedBrowserItem(snap.selectedItem ? { ...snap.selectedItem } : null);
  };

  const handleBrowserHistoryBack = () => {
    setBrowserHistory((prev) => {
      if (!canStepBrowserHistoryBack(prev)) return prev;
      const next = stepBrowserHistoryBack(prev);
      const target = next.navEntries[next.navCursor];
      if (target) applyBrowserSnapshot(target.snapshot);
      return next;
    });
  };

  const handleBrowserHistoryForward = () => {
    setBrowserHistory((prev) => {
      if (!canStepBrowserHistoryForward(prev)) return prev;
      const next = stepBrowserHistoryForward(prev);
      const target = next.navEntries[next.navCursor];
      if (target) applyBrowserSnapshot(target.snapshot);
      return next;
    });
  };

  const handleJumpToHistoryEntry = (entryId: string) => {
    setBrowserHistory((prev) => {
      const next = jumpToBrowserHistoryEntry(prev, entryId);
      const target = next.navEntries[next.navCursor];
      if (target) applyBrowserSnapshot(target.snapshot);
      return next;
    });
    setIsHistoryPanelOpen(false);
  };

  const recordBrowserItemSelection = (
    item: BrowserSelectedItemRef,
    action: 'select' | 'audition' | 'add' = 'select',
    overrides?: Partial<StudioBrowserSnapshot>
  ) => {
    setSelectedBrowserItem(item);
    commitBrowserHistory(action, {
      ...overrides,
      selectedItem: item,
    });
  };

  useEffect(() => {
    saveStudioBrowserHistory(browserHistory);
  }, [browserHistory]);

  useEffect(() => {
    if (!isHistoryPanelOpen) return;
    const handlePointerDown = (ev: MouseEvent) => {
      if (historyPanelRef.current && !historyPanelRef.current.contains(ev.target as Node)) {
        setIsHistoryPanelOpen(false);
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    return () => window.removeEventListener('mousedown', handlePointerDown);
  }, [isHistoryPanelOpen]);

  useEffect(() => {
    return () => {
      cancelPendingSearchHistory();
    };
  }, []);

  // Studio preset widget vertical ordering (movable up/down & persisted)
  const [instrumentBayOrder, setInstrumentBayOrder] = useState<string[]>(() =>
    readSavedWidgetOrder('ablemini_browser_bay_order', DEFAULT_INSTRUMENT_BAY_ORDER)
  );
  const [keysOrder, setKeysOrder] = useState<string[]>(() =>
    readSavedWidgetOrder('ablemini_browser_keys_order', DEFAULT_KEYS_ORDER)
  );
  const [instrumentSectionOrder, setInstrumentSectionOrder] = useState<string[]>(() =>
    readSavedWidgetOrder('ablemini_browser_section_order', DEFAULT_INSTRUMENT_SECTION_ORDER)
  );
  const draggingWidgetRef = useRef<{ group: 'bay' | 'keys' | 'section'; id: string } | null>(null);
  const [dragOverWidgetKey, setDragOverWidgetKey] = useState<string | null>(null);

  const [browserDragGhost, setBrowserDragGhost] = useState<{
    id: string;
    label: string;
    subtitle?: string;
    accentColor: string;
    x: number;
    y: number;
    transform: string;
  } | null>(null);
  const browserDragWiggleRef = useRef(createInitialDragWiggleState(0, 0, 0));
  const browserDragDecayRef = useRef<number | null>(null);

  const startBrowserDragGhost = (
    e: React.DragEvent,
    id: string,
    label: string,
    accentColor: string = '#57d99f',
    subtitle?: string
  ) => {
    const img = getTransparentDragImage();
    if (img && e.dataTransfer?.setDragImage) {
      try {
        e.dataTransfer.setDragImage(img, 0, 0);
      } catch {
        // ignore if unsupported in headless browser
      }
    }
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const initialWiggle = createInitialDragWiggleState(e.clientX, e.clientY, now);
    browserDragWiggleRef.current = initialWiggle;
    setBrowserDragGhost({
      id,
      label,
      subtitle,
      accentColor,
      x: e.clientX,
      y: e.clientY,
      transform: formatDragWiggleTransform(
        initialWiggle.angleDeg,
        initialWiggle.scale,
        initialWiggle.liftY
      ),
    });
  };

  const stopBrowserDragGhost = () => {
    if (browserDragDecayRef.current !== null) {
      window.clearTimeout(browserDragDecayRef.current);
      browserDragDecayRef.current = null;
    }
    setBrowserDragGhost(null);
  };

  useEffect(() => {
    if (!browserDragGhost) return;
    const handleDragOver = (ev: DragEvent) => {
      if (ev.clientX === 0 && ev.clientY === 0) return;
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const next = stepDragWiggleState(browserDragWiggleRef.current, ev.clientX, ev.clientY, now, {
        maxTiltDeg: 2.6,
        liftScale: 1.018,
      });
      browserDragWiggleRef.current = next;
      const transform = formatDragWiggleTransform(next.angleDeg, next.scale, next.liftY);
      setBrowserDragGhost((prev) =>
        prev
          ? {
              ...prev,
              x: ev.clientX,
              y: ev.clientY,
              transform,
            }
          : null
      );
      if (browserDragDecayRef.current !== null) {
        window.clearTimeout(browserDragDecayRef.current);
      }
      browserDragDecayRef.current = window.setTimeout(() => {
        const decayed = decayDragWiggleState(browserDragWiggleRef.current);
        browserDragWiggleRef.current = decayed;
        const settled = formatDragWiggleTransform(decayed.angleDeg, decayed.scale, decayed.liftY);
        setBrowserDragGhost((prev) => (prev ? { ...prev, transform: settled } : null));
      }, 75);
    };
    const handleDragDone = () => {
      stopBrowserDragGhost();
    };
    window.addEventListener('dragover', handleDragOver);
    window.addEventListener('dragend', handleDragDone);
    window.addEventListener('drop', handleDragDone);
    return () => {
      window.removeEventListener('dragover', handleDragOver);
      window.removeEventListener('dragend', handleDragDone);
      window.removeEventListener('drop', handleDragDone);
    };
  }, [Boolean(browserDragGhost)]);

  useEffect(() => {
    try {
      window.localStorage.setItem('ablemini_browser_bay_order', JSON.stringify(instrumentBayOrder));
    } catch {
      // ignore storage errors
    }
  }, [instrumentBayOrder]);

  useEffect(() => {
    try {
      window.localStorage.setItem('ablemini_browser_keys_order', JSON.stringify(keysOrder));
    } catch {
      // ignore storage errors
    }
  }, [keysOrder]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        'ablemini_browser_section_order',
        JSON.stringify(instrumentSectionOrder)
      );
    } catch {
      // ignore storage errors
    }
  }, [instrumentSectionOrder]);

  const moveWidgetOrder = (group: 'bay' | 'keys' | 'section', id: string, delta: -1 | 1) => {
    if (group === 'bay') {
      setInstrumentBayOrder((prev) => moveItemByDelta(prev, id, delta));
    } else if (group === 'keys') {
      setKeysOrder((prev) => moveItemByDelta(prev, id, delta));
    } else {
      setInstrumentSectionOrder((prev) => moveItemByDelta(prev, id, delta));
    }
  };

  const handleWidgetDropReorder = (group: 'bay' | 'keys' | 'section', targetId: string) => {
    const dragging = draggingWidgetRef.current;
    draggingWidgetRef.current = null;
    setDragOverWidgetKey(null);
    if (!dragging || dragging.group !== group || dragging.id === targetId) return;
    if (group === 'bay') {
      setInstrumentBayOrder((prev) => reorderItemToTarget(prev, dragging.id, targetId));
    } else if (group === 'keys') {
      setKeysOrder((prev) => reorderItemToTarget(prev, dragging.id, targetId));
    } else {
      setInstrumentSectionOrder((prev) => reorderItemToTarget(prev, dragging.id, targetId));
    }
  };

  // Permanent User Custom Samples state (unlimited-length via IndexedDB)
  const [userSamples, setUserSamples] = useState<UserCustomSample[]>(() => getUserCustomSamples());
  const [isUploadingUserSample, setIsUploadingUserSample] = useState<boolean>(false);
  const [uploadErrorMessage, setUploadErrorMessage] = useState<string | null>(null);

  // Sample audition & docked bottom waveform player state
  const [auditioningSampleId, setAuditioningSampleId] = useState<string | null>(null);
  const [auditionTrack, setAuditionTrack] = useState<{
    id: string;
    name: string;
    durationSec: number;
    peaks: number[];
    buffer: AudioBuffer;
  } | null>(null);
  const [auditionProgressSec, setAuditionProgressSec] = useState<number>(0);
  const [auditionVolume, setAuditionVolume] = useState<number>(0.85);
  const activeAuditionSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const activeAuditionGainRef = useRef<GainNode | null>(null);
  const auditionStartCtxTimeRef = useRef<number>(0);
  const auditionOffsetSecRef = useRef<number>(0);
  const auditionRafRef = useRef<number | null>(null);
  const auditionCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const userSampleInputRef = useRef<HTMLInputElement | null>(null);

  const audioEngine = AudioEngine.getInstance();

  const clearAutoHideTimer = () => {
    if (autoHideTimerRef.current !== null) {
      window.clearTimeout(autoHideTimerRef.current);
      autoHideTimerRef.current = null;
    }
  };

  const scheduleAutoHide = (e?: React.MouseEvent) => {
    clearAutoHideTimer();
    if (!autoHideEnabled || isMinimized) return;
    if (e && e.buttons !== 0) return;
    autoHideTimerRef.current = window.setTimeout(() => {
      autoHideTimerRef.current = null;
      const activeEl = document.activeElement;
      if (
        activeEl &&
        browserAsideRef.current?.contains(activeEl) &&
        (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'SELECT')
      ) {
        return;
      }
      setIsMinimized(true);
    }, 1150);
  };

  useEffect(() => {
    if (!autoHideEnabled) {
      clearAutoHideTimer();
    }
    return () => {
      clearAutoHideTimer();
      if (hoverPreviewTimerRef.current !== null) {
        window.clearTimeout(hoverPreviewTimerRef.current);
        hoverPreviewTimerRef.current = null;
      }
    };
  }, [autoHideEnabled]);

  useEffect(() => {
    setUserSamples(getUserCustomSamples());
  }, []);

  const refreshUserSamples = () => {
    setUserSamples(getUserCustomSamples());
  };

  // Stop any playing audition
  const stopAudition = (resetProgress: boolean = false) => {
    if (auditionRafRef.current !== null) {
      cancelAnimationFrame(auditionRafRef.current);
      auditionRafRef.current = null;
    }
    if (activeAuditionSourceRef.current) {
      try {
        activeAuditionSourceRef.current.onended = null;
        activeAuditionSourceRef.current.stop();
        activeAuditionSourceRef.current.disconnect();
      } catch {
        // already stopped
      }
      activeAuditionSourceRef.current = null;
    }
    if (activeAuditionGainRef.current) {
      try {
        activeAuditionGainRef.current.disconnect();
      } catch {
        // ignore
      }
      activeAuditionGainRef.current = null;
    }
    if (resetProgress) {
      auditionOffsetSecRef.current = 0;
      setAuditionProgressSec(0);
    }
    setAuditioningSampleId(null);
  };

  const startBufferAudition = async (
    id: string,
    name: string,
    buffer: AudioBuffer,
    offsetSec: number = 0,
    gainMultiplier: number = 1
  ) => {
    stopAudition(false);
    await audioEngine.initContext();
    const ctx = audioEngine.getContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    const clampedOffset = Math.max(0, Math.min(Math.max(0.01, buffer.duration - 0.02), offsetSec));
    const peaks = extractAuditionPeaks(buffer, 64);
    setAuditionTrack({
      id,
      name,
      durationSec: buffer.duration,
      peaks,
      buffer,
    });

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = Math.max(0, Math.min(1, auditionVolume * gainMultiplier));
    source.connect(gain);
    gain.connect(ctx.destination);

    auditionStartCtxTimeRef.current = ctx.currentTime;
    auditionOffsetSecRef.current = clampedOffset;
    setAuditionProgressSec(clampedOffset);

    source.onended = () => {
      if (activeAuditionSourceRef.current === source) {
        activeAuditionSourceRef.current = null;
        activeAuditionGainRef.current = null;
        if (auditionRafRef.current !== null) {
          cancelAnimationFrame(auditionRafRef.current);
          auditionRafRef.current = null;
        }
        auditionOffsetSecRef.current = 0;
        setAuditionProgressSec(0);
        setAuditioningSampleId(null);
      }
    };

    activeAuditionSourceRef.current = source;
    activeAuditionGainRef.current = gain;
    setAuditioningSampleId(id);
    source.start(0, clampedOffset);

    const tick = () => {
      if (activeAuditionSourceRef.current !== source) return;
      const elapsed = Math.max(
        0,
        auditionOffsetSecRef.current + (ctx.currentTime - auditionStartCtxTimeRef.current)
      );
      setAuditionProgressSec(Math.min(buffer.duration, elapsed));
      auditionRafRef.current = requestAnimationFrame(tick);
    };
    auditionRafRef.current = requestAnimationFrame(tick);
  };

  useEffect(() => {
    if (activeAuditionGainRef.current) {
      activeAuditionGainRef.current.gain.value = auditionVolume;
    }
  }, [auditionVolume]);

  useEffect(() => {
    return () => {
      if (auditionRafRef.current !== null) {
        cancelAnimationFrame(auditionRafRef.current);
      }
      if (activeAuditionSourceRef.current) {
        try {
          activeAuditionSourceRef.current.stop();
          activeAuditionSourceRef.current.disconnect();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  // Render docked bottom audition waveform canvas
  useEffect(() => {
    const canvas = auditionCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(96, Math.round(rect.width || 168));
    const h = 28;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }

    const styles = getComputedStyle(document.documentElement);
    const accent = styles.getPropertyValue('--daw-accent').trim() || '#57d99f';
    const isLight = document.documentElement.getAttribute('data-color-mode') === 'light';

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = isLight ? 'rgba(218, 232, 224, 0.6)' : 'rgba(8, 11, 10, 0.58)';
    ctx.fillRect(0, 0, w, h);

    const peaks = auditionTrack?.peaks ?? new Array(48).fill(0.14);
    const progressRatio =
      auditionTrack && auditionTrack.durationSec > 0
        ? Math.max(0, Math.min(1, auditionProgressSec / auditionTrack.durationSec))
        : 0;
    const colW = w / peaks.length;
    const midY = h / 2;

    for (let i = 0; i < peaks.length; i++) {
      const ratio = i / peaks.length;
      const amp = peaks[i];
      const barH = Math.max(2, amp * (h - 6));
      const played = ratio <= progressRatio && auditionTrack !== null;
      ctx.fillStyle = played
        ? accent
        : isLight
        ? 'rgba(30, 48, 39, 0.28)'
        : 'rgba(180, 198, 188, 0.34)';
      ctx.fillRect(i * colW + 0.4, midY - barH / 2, Math.max(1, colW - 0.9), barH);
    }

    if (auditionTrack) {
      const playX = Math.max(1, Math.min(w - 1.5, progressRatio * w));
      ctx.fillStyle = '#f97316';
      ctx.fillRect(playX - 0.75, 1, 1.5, h - 2);
    }
    ctx.restore();
  }, [auditionTrack, auditionProgressSec, auditioningSampleId]);

  // Sample Audition Player (Factory sample)
  const handleToggleAuditionSample = async (sample: SampleItem) => {
    if (auditioningSampleId === sample.id) {
      stopAudition(false);
      return;
    }

    recordBrowserItemSelection(
      {
        id: sample.id,
        name: sample.name,
        kind: 'sample',
        subtitle: sample.bpm ? `${sample.durationSeconds}s • ${sample.bpm} BPM` : `${sample.durationSeconds}s`,
      },
      'audition'
    );

    try {
      await audioEngine.initContext();
      const ctx = audioEngine.getContext();
      if (!ctx) return;
      const buffer = generateSampleAudioBuffer(ctx, sample);
      await startBufferAudition(sample.id, sample.name, buffer, 0, 1);
    } catch {
      stopAudition(false);
    }
  };

  // Audition permanent user sample
  const handleToggleAuditionUserSample = async (smp: UserCustomSample) => {
    if (auditioningSampleId === smp.id) {
      stopAudition(false);
      return;
    }

    recordBrowserItemSelection(
      {
        id: smp.id,
        name: smp.name,
        kind: 'user_sample',
        subtitle: smp.fileSizeFormatted,
      },
      'audition'
    );

    try {
      await audioEngine.initContext();
      const buffer = await ensureUserCustomSampleBuffer(smp);
      if (!buffer) return;
      await startBufferAudition(smp.id, smp.name, buffer, 0, 1);
    } catch {
      stopAudition(false);
    }
  };

  const handleAddAetherWaveTrack = () => {
    onAddInstrumentTrack?.({
      name: AETHER_WAVE_CATALOG_ITEM.name,
      type: 'midi',
      instrumentType: 'synth',
      keyInstrumentId: AETHER_WAVE_CATALOG_ITEM.id,
      instrumentSettings: createDefaultKeyInstrumentSettings(AETHER_WAVE_CATALOG_ITEM.id),
      waveform: AETHER_WAVE_CATALOG_ITEM.waveform,
      attack: AETHER_WAVE_CATALOG_ITEM.attack,
      release: AETHER_WAVE_CATALOG_ITEM.release,
      filterCutoff: AETHER_WAVE_CATALOG_ITEM.filterCutoff,
      color: AETHER_WAVE_CATALOG_ITEM.color,
    });
  };

  const handleAddAbleReelProTrack = () => {
    onAddInstrumentTrack?.({
      name: ABLE_REEL_PRO_CATALOG_ITEM.name,
      type: 'midi',
      instrumentType: 'synth',
      keyInstrumentId: ABLE_REEL_PRO_CATALOG_ITEM.id,
      instrumentSettings: createDefaultKeyInstrumentSettings(ABLE_REEL_PRO_CATALOG_ITEM.id),
      waveform: ABLE_REEL_PRO_CATALOG_ITEM.waveform,
      attack: ABLE_REEL_PRO_CATALOG_ITEM.attack,
      release: ABLE_REEL_PRO_CATALOG_ITEM.release,
      filterCutoff: ABLE_REEL_PRO_CATALOG_ITEM.filterCutoff,
      color: ABLE_REEL_PRO_CATALOG_ITEM.color,
    });
  };

  const cancelHoverPreview = (id?: string) => {
    if (hoverPreviewTimerRef.current !== null) {
      window.clearTimeout(hoverPreviewTimerRef.current);
      hoverPreviewTimerRef.current = null;
    }
    if (hoverPreviewActiveIdRef.current && (!id || hoverPreviewActiveIdRef.current === id)) {
      hoverPreviewActiveIdRef.current = null;
      stopAudition(false);
    }
  };

  const scheduleHoverPreviewSample = (sample: SampleItem) => {
    if (!hoverPreviewEnabled) return;
    cancelHoverPreview();
    hoverPreviewTimerRef.current = window.setTimeout(async () => {
      hoverPreviewTimerRef.current = null;
      hoverPreviewActiveIdRef.current = sample.id;
      try {
        await audioEngine.initContext();
        const ctx = audioEngine.getContext();
        if (!ctx) return;
        const buffer = generateSampleAudioBuffer(ctx, sample);
        await startBufferAudition(sample.id, sample.name, buffer, 0, 0.65);
      } catch {
        hoverPreviewActiveIdRef.current = null;
      }
    }, 140);
  };

  const scheduleHoverPreviewUserSample = (smp: UserCustomSample) => {
    if (!hoverPreviewEnabled) return;
    cancelHoverPreview();
    hoverPreviewTimerRef.current = window.setTimeout(async () => {
      hoverPreviewTimerRef.current = null;
      hoverPreviewActiveIdRef.current = smp.id;
      try {
        const buffer = await ensureUserCustomSampleBuffer(smp);
        if (!buffer) return;
        await startBufferAudition(smp.id, smp.name, buffer, 0, 0.65);
      } catch {
        hoverPreviewActiveIdRef.current = null;
      }
    }, 140);
  };

  const executeSearchItemAdd = (entry: BrowserSearchResultGroup) => {
    recordBrowserItemSelection(
      {
        id: entry.id,
        name: entry.name,
        kind: entry.kind,
        subtitle: entry.subtitle,
      },
      'add'
    );
    if (entry.kind === 'core_instrument') {
      if (entry.instrumentPresetId === 'blank_midi') {
        onAddMidiTrack();
      } else if (entry.instrumentPresetId === 'simpler') {
        onAddInstrumentTrack?.({ name: 'Simpler', type: 'midi', instrumentType: 'sampler', color: '#284a40' });
      } else if (entry.instrumentPresetId === 'drumrack') {
        onAddInstrumentTrack?.({ name: 'Drum Rack', type: 'midi', instrumentType: 'drums', color: '#592e37' });
      } else if (entry.instrumentPresetId === 'sequencer') {
        onAddInstrumentTrack?.({
          name: 'Ultimate Sequencer',
          type: 'midi',
          instrumentType: 'drums',
          color: '#34614d',
          isSequencerTrack: true,
          sequencer: createDefaultUltimateSequencer(),
        });
      } else if (entry.instrumentPresetId === 'aether_wave') {
        handleAddAetherWaveTrack();
      } else if (entry.instrumentPresetId === 'able_reel_pro') {
        handleAddAbleReelProTrack();
      }
    } else if (entry.kind === 'key_instrument') {
      onAddInstrumentTrack?.(buildTrackPresetForPianoSkin(entry.item.skinId));
    } else if (entry.kind === 'sample') {
      onAddSampleItemTrack?.(entry.sample);
    } else if (entry.kind === 'fx') {
      onAddMasterFxEffect?.(entry.fx.id);
    } else if (entry.kind === 'modulator') {
      onAddModulator?.(entry.modKind);
    } else if (entry.kind === 'vst') {
      onAddVstPlugin?.(entry.vst.id);
    } else if (entry.kind === 'user_sample') {
      onAddUserSampleTrack?.(entry.userSample);
    }
  };

  // Upload unlimited-length audio file to Permanent My Library
  const handleUploadUserCustomSample = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploadingUserSample(true);
    setUploadErrorMessage(null);
    try {
      await saveUserCustomSample(file, 'My Samples');
      refreshUserSamples();
      setLibraryTab('mylibrary');
    } catch {
      setUploadErrorMessage(`Could not decode "${file.name}". Please ensure it is a valid audio file.`);
    } finally {
      setIsUploadingUserSample(false);
      e.target.value = '';
    }
  };

  const handleDeleteUserSample = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    deleteUserCustomSample(id);
    refreshUserSamples();
  };

  if (isMinimized) {
    return (
      <div
        data-testid={autoHideEnabled ? 'studio-browser-autohide-wake' : 'studio-browser-minimized'}
        onMouseEnter={() => {
          clearAutoHideTimer();
          if (autoHideEnabled) setIsMinimized(false);
        }}
        className="relative z-0 w-7 h-full rounded-r-[14px] liquid-glass-surface border-r border-y border-white/[0.09] flex flex-col items-center py-2.5 select-none shrink-0 overflow-hidden"
      >
        <button
          onClick={() => setIsMinimized(false)}
          className="text-[#8fa197] hover:text-white p-1 rounded-[4px] liquid-glass-interactive cursor-pointer"
          title={autoHideEnabled ? 'Hover edge or click to open Studio Browser' : 'Open Studio Browser'}
          aria-label="Open Studio Browser"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
        {autoHideEnabled && (
          <span
            className="mt-3 text-[8px] font-mono uppercase tracking-[0.2em] text-[#7f9489] opacity-80"
            style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}
          >
            Browser
          </span>
        )}
      </div>
    );
  }

  const sampleCategories = Object.keys(CATEGORIZED_SAMPLE_LIBRARY);
  const currentSamples = CATEGORIZED_SAMPLE_LIBRARY[sampleCategoryFilter] || [];
  const searchMatches = searchStudioBrowserItems(searchQuery, userSamples, browserCategoryFilter);
  const hasActiveSearch = searchQuery.trim().length > 0 || browserCategoryFilter !== 'all';

  return (
    <aside
      ref={browserAsideRef}
      data-testid="studio-browser"
      onMouseEnter={clearAutoHideTimer}
      onMouseLeave={scheduleAutoHide}
      style={{ width: `${browserWidth}px` }}
      className="relative z-0 h-full rounded-r-[14px] liquid-glass-surface border-r border-y border-white/[0.09] flex flex-col select-none text-xs text-[#a5b5ad] shrink-0 min-h-0 overflow-hidden"
    >
      {/* Right-Edge Resize Handle */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize Studio Browser width"
        data-testid="studio-browser-resize-handle"
        onMouseDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          browserResizeStartRef.current = { startX: e.clientX, startWidth: browserWidth };
          setIsResizingBrowser(true);
        }}
        onDoubleClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setBrowserWidth(DEFAULT_BROWSER_WIDTH);
        }}
        className={`absolute right-0 top-0 bottom-0 w-1.5 cursor-ew-resize z-30 transition-colors ${
          isResizingBrowser ? 'bg-[var(--daw-accent)]/65' : 'hover:bg-[var(--daw-accent)]/45'
        }`}
        title="Drag edge to resize Studio Browser (Double-click to reset width)"
      />
      {/* Side Bar Header with Minimize Button */}
      <div className="p-2 border-b border-white/[0.08] flex items-center justify-between bg-white/[0.025] shrink-0">
        <div className="flex items-center gap-1.5">
          <SlidersHorizontal className="w-3.5 h-3.5 text-[#88bba3]" />
          <span className="font-bold text-xs text-[#e6ece9] tracking-wide">Studio Browser</span>
        </div>
        <button
          onClick={() => setIsMinimized(true)}
          className="p-1 rounded-[4px] text-[#8fa197] hover:text-white hover:bg-white/[0.08] liquid-glass-interactive cursor-pointer"
          title="Minimize Studio Browser"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* DEDICATED FULL-HEIGHT SCROLL CONTAINER WITH FRICTIONLESS VERTICAL SCROLLING */}
      <div
        tabIndex={0}
        className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden touch-pan-y overscroll-contain p-2.5 space-y-3.5 scrollbar-thin scrollbar-thumb-[#33473d] hover:scrollbar-thumb-[#4b6658] focus:outline-none scroll-smooth"
        style={{
          scrollbarGutter: 'stable',
          WebkitOverflowScrolling: 'touch',
          paddingBottom: '16px',
        }}
      >
        {/* PRIMARY MAIN ACTIONS AT THE TOP: + Audio, + MIDI, + Vocal */}
        <div className="grid grid-cols-3 gap-1 shrink-0">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="py-1.5 px-1.5 rounded-[5px] liquid-glass-item text-[#89cbb0] hover:text-white font-semibold text-[9.5px] flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap transition-colors"
            title="Load Audio File (.wav, .mp3, .flac, .ogg)"
          >
            <Upload className="w-3 h-3 text-[#57d99f] shrink-0" />
            <span>+ Audio</span>
          </button>

          <button
            type="button"
            onClick={onAddMidiTrack}
            className="py-1.5 px-1.5 rounded-[5px] liquid-glass-item text-[#8db8e8] hover:text-white font-semibold text-[9.5px] flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap transition-colors"
            title="Add blank empty MIDI track ready for notes"
          >
            <Music className="w-3 h-3 text-[#60a5fa] shrink-0" />
            <span>+ MIDI</span>
          </button>

          <button
            type="button"
            data-testid="browser-add-vocal-btn"
            onClick={onAddVocalTrack}
            className="py-1.5 px-1.5 rounded-[5px] liquid-glass-item border border-rose-500/30 text-[#fda4af] hover:text-white font-semibold text-[9.5px] flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap transition-colors"
            title="Add armed Live Vocal recording track mapped to microphone input"
          >
            <Mic className="w-3 h-3 text-[#fb7185] shrink-0" />
            <span>+ Vocal</span>
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*,.mp3,.wav,.ogg,.flac,.m4a,.aac"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              onAddAudioSampleFile(file);
              e.target.value = '';
            }
          }}
        />

        {/* UNIFIED STUDIO SEARCH + ABLETON-STYLE INFINITE HISTORY ARROWS + HOVER PREVIEW */}
        <div
          ref={historyPanelRef}
          className="relative space-y-1.5 pt-1 border-t border-white/[0.07]"
          onKeyDown={(e) => {
            if (e.altKey && e.key === 'ArrowLeft') {
              e.preventDefault();
              handleBrowserHistoryBack();
            } else if (e.altKey && e.key === 'ArrowRight') {
              e.preventDefault();
              handleBrowserHistoryForward();
            }
          }}
        >
          {(() => {
            const canGoBack = canStepBrowserHistoryBack(browserHistory);
            const canGoForward = canStepBrowserHistoryForward(browserHistory);
            const prevEntry = canGoBack ? browserHistory.navEntries[browserHistory.navCursor - 1] : null;
            const nextEntry = canGoForward ? browserHistory.navEntries[browserHistory.navCursor + 1] : null;
            const activeEntry = browserHistory.navEntries[browserHistory.navCursor] ?? null;
            const totalInfiniteCount = browserHistory.archiveEntries.length;

            const navEntryIndexById = new Map<string, number>();
            browserHistory.navEntries.forEach((entry, index) => {
              navEntryIndexById.set(entry.id, index);
            });

            const cleanHistoryFilter = historyFilterQuery.trim().toLowerCase();
            const visibleInfiniteHistory = [...browserHistory.archiveEntries]
              .reverse()
              .filter((entry) => {
                if (!cleanHistoryFilter) return true;
                return `${entry.label} ${entry.detail} ${entry.snapshot.searchQuery} ${
                  entry.snapshot.selectedItem?.name || ''
                }`
                  .toLowerCase()
                  .includes(cleanHistoryFilter);
              });

            return (
              <>
                <div className="flex items-center gap-1">
                  {/* Two History Navigation Arrows (Back / Forward) */}
                  <div
                    className="flex items-center h-7 bg-black/35 border border-white/[0.1] rounded-[5px] overflow-hidden shrink-0"
                    role="group"
                    aria-label="Studio Browser History Navigation"
                  >
                    <button
                      type="button"
                      data-testid="browser-history-back"
                      disabled={!canGoBack}
                      onClick={handleBrowserHistoryBack}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setIsHistoryPanelOpen((prev) => !prev);
                      }}
                      aria-label="Previous browser search or selection"
                      title={
                        prevEntry
                          ? `Back: ${prevEntry.label} (${prevEntry.detail}) • Alt+Left • Right-click for full history`
                          : 'No previous browser history'
                      }
                      className="w-6 h-full flex items-center justify-center text-[#b7cbc0] hover:text-white hover:bg-white/[0.08] disabled:opacity-30 disabled:hover:bg-transparent disabled:cursor-default cursor-pointer transition-colors"
                    >
                      <ArrowLeft className="w-3 h-3" />
                    </button>
                    <span className="w-px h-4 bg-white/[0.08] shrink-0" aria-hidden="true" />
                    <button
                      type="button"
                      data-testid="browser-history-forward"
                      disabled={!canGoForward}
                      onClick={handleBrowserHistoryForward}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setIsHistoryPanelOpen((prev) => !prev);
                      }}
                      aria-label="Forward browser search or selection"
                      title={
                        nextEntry
                          ? `Forward: ${nextEntry.label} (${nextEntry.detail}) • Alt+Right • Right-click for full history`
                          : 'No forward browser history'
                      }
                      className="w-6 h-full flex items-center justify-center text-[#b7cbc0] hover:text-white hover:bg-white/[0.08] disabled:opacity-30 disabled:hover:bg-transparent disabled:cursor-default cursor-pointer transition-colors"
                    >
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>

                  {/* Unified Search Box */}
                  <div className="relative flex-1 min-w-0">
                    <Search className="w-3 h-3 text-[#7b9085] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      data-testid="studio-browser-search"
                      aria-label="Search Instruments, Loops, FX & Samples"
                      value={searchQuery}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSearchQuery(val);
                        scheduleSearchHistoryCommit({
                          searchQuery: val,
                          selectedItem: null,
                        });
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          commitBrowserHistory('search', {
                            searchQuery,
                            selectedItem: null,
                          });
                        }
                      }}
                      placeholder="Search synths, FX..."
                      className="w-full h-7 pl-6.5 pr-6 rounded-[5px] bg-black/35 border border-white/[0.1] text-[10px] text-[var(--daw-text)] placeholder:text-[#6f8378] focus:outline-none focus:border-[var(--daw-accent-ring)] transition-colors"
                    />
                    {searchQuery.trim().length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          commitBrowserHistory('search', {
                            searchQuery: '',
                            selectedItem: null,
                          });
                        }}
                        aria-label="Clear studio browser search"
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 rounded text-[#82968b] hover:text-white cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>

                  {/* Full Infinite History Toggle */}
                  <button
                    type="button"
                    data-testid="browser-history-toggle"
                    aria-expanded={isHistoryPanelOpen}
                    onClick={() => setIsHistoryPanelOpen((prev) => !prev)}
                    className={`h-7 px-1.5 rounded-[5px] border text-[8.5px] font-mono font-semibold flex items-center gap-1 shrink-0 cursor-pointer transition-colors ${
                      isHistoryPanelOpen
                        ? 'bg-[var(--daw-accent-soft)] border-[var(--daw-accent-ring)] text-[var(--daw-accent)]'
                        : 'bg-black/35 border-white/[0.1] text-[#9eb4a8] hover:text-white hover:bg-white/[0.06]'
                    }`}
                    title="View full infinite search & selection history"
                  >
                    <History className="w-3 h-3 shrink-0" />
                    <span className="tabular-nums">{totalInfiniteCount}</span>
                  </button>

                  {/* Hover Preview Toggle */}
                  <button
                    type="button"
                    data-testid="browser-hover-preview-toggle"
                    onClick={() => {
                      setHoverPreviewEnabled((prev) => {
                        if (prev) cancelHoverPreview();
                        return !prev;
                      });
                    }}
                    className={`h-7 px-1.5 rounded-[5px] border text-[8.5px] font-semibold flex items-center gap-1 shrink-0 cursor-pointer transition-colors ${
                      hoverPreviewEnabled
                        ? 'bg-[var(--daw-accent-soft)] border-[var(--daw-accent-ring)] text-[var(--daw-accent)]'
                        : 'bg-black/35 border-white/[0.1] text-[#8ea197] hover:text-white hover:bg-white/[0.06]'
                    }`}
                    title="Ghost / Hover Preview: lightly audition samples when hovering"
                  >
                    <Headphones className="w-3 h-3 shrink-0" />
                    <span>Hover</span>
                  </button>
                </div>

                {/* Quick Category Filter Chips: All | MIDI | Audio | Vocal */}
                <div className="flex items-center gap-1 pt-0.5" role="group" aria-label="Studio Browser Category Filter">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'midi', label: 'MIDI' },
                      { id: 'audio', label: 'Audio' },
                      { id: 'vocal', label: 'Vocal' },
                    ] as const
                  ).map((chip) => {
                    const active = browserCategoryFilter === chip.id;
                    return (
                      <button
                        key={chip.id}
                        type="button"
                        data-testid={`browser-filter-${chip.id}`}
                        aria-pressed={active}
                        onClick={() => {
                          setBrowserCategoryFilter(chip.id);
                          commitBrowserHistory('filter', {
                            browserCategoryFilter: chip.id,
                          });
                        }}
                        className={`px-2 py-0.5 rounded-full text-[8.5px] font-mono font-semibold border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[var(--daw-accent)] border-[var(--daw-accent)] text-[var(--daw-accent-ink)]'
                            : 'bg-white/[0.03] border-white/[0.08] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] hover:bg-white/[0.07]'
                        }`}
                      >
                        {chip.label}
                      </button>
                    );
                  })}
                </div>

                {/* Compact Active History / Selection Strip */}
                {(totalInfiniteCount > 1 || selectedBrowserItem) && activeEntry && (
                  <button
                    type="button"
                    data-testid="browser-history-status-strip"
                    onClick={() => setIsHistoryPanelOpen((prev) => !prev)}
                    className="w-full px-1.5 py-1 rounded-[4px] bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.07] flex items-center justify-between gap-1.5 text-left cursor-pointer transition-colors"
                    title="Click to open full infinite browser history"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-[var(--daw-accent)] shrink-0"
                        aria-hidden="true"
                      />
                      <span className="text-[8.5px] font-mono text-[var(--daw-text)] truncate">
                        {activeEntry.label}
                      </span>
                    </div>
                    <span className="text-[7.5px] font-mono text-[var(--daw-text-subtle)] shrink-0 tabular-nums">
                      {browserHistory.navCursor + 1}/{browserHistory.navEntries.length}
                    </span>
                  </button>
                )}

                {/* Full Infinite History Popover Panel */}
                {isHistoryPanelOpen && (
                  <div
                    data-testid="browser-history-panel"
                    className="rounded-[7px] bg-[#101614]/98 border border-[var(--daw-accent-ring)] shadow-[0_12px_28px_rgba(0,0,0,0.65)] backdrop-blur-xl p-2 space-y-1.5 z-30"
                  >
                    <div className="flex items-center justify-between gap-1.5 pb-1 border-b border-white/[0.08]">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <History className="w-3 h-3 text-[var(--daw-accent)] shrink-0" />
                        <span className="text-[9.5px] font-semibold text-[var(--daw-text)] truncate">
                          Full History (Infinite)
                        </span>
                        <span className="text-[7.5px] font-mono text-[#7c9085] tabular-nums shrink-0">
                          {totalInfiniteCount}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {totalInfiniteCount > 1 && (
                          <button
                            type="button"
                            data-testid="browser-history-clear"
                            onClick={() => {
                              setBrowserHistory(clearBrowserHistoryState(getCurrentBrowserSnapshot()));
                              setHistoryFilterQuery('');
                            }}
                            className="px-1.5 py-0.5 rounded bg-white/[0.04] hover:bg-red-950/50 border border-white/[0.08] hover:border-red-500/40 text-[7.5px] font-mono text-[#96aba0] hover:text-red-200 cursor-pointer"
                            title="Clear saved browser history"
                          >
                            Clear
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setIsHistoryPanelOpen(false)}
                          aria-label="Close browser history"
                          className="p-0.5 rounded text-[#82968b] hover:text-white cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    {totalInfiniteCount > 4 && (
                      <div className="relative">
                        <Search className="w-2.5 h-2.5 text-[#73887d] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          data-testid="browser-history-filter-input"
                          value={historyFilterQuery}
                          onChange={(e) => setHistoryFilterQuery(e.target.value)}
                          placeholder="Filter past searches & selections..."
                          className="w-full h-6 pl-5 pr-5 rounded-[4px] bg-black/40 border border-white/[0.08] text-[9px] text-[#e6ece9] placeholder:text-[#687b71] focus:outline-none focus:border-[var(--daw-accent-ring)]"
                        />
                        {historyFilterQuery && (
                          <button
                            type="button"
                            onClick={() => setHistoryFilterQuery('')}
                            className="absolute right-1 top-1/2 -translate-y-1/2 text-[#7a8e83] hover:text-white cursor-pointer"
                          >
                            <X className="w-2.5 h-2.5" />
                          </button>
                        )}
                      </div>
                    )}

                    <div className="max-h-60 overflow-y-auto space-y-1 pr-0.5 scrollbar-thin scrollbar-thumb-[#33473d]">
                      {visibleInfiniteHistory.length === 0 ? (
                        <div className="py-3 text-center text-[8.5px] font-mono text-[#768a80]">
                          No history entries match "{historyFilterQuery.trim()}".
                        </div>
                      ) : (
                        visibleInfiniteHistory.map((entry) => {
                          const navIdx = navEntryIndexById.get(entry.id);
                          const isCurrent = navIdx !== undefined && navIdx === browserHistory.navCursor;
                          const isFuture = navIdx !== undefined && navIdx > browserHistory.navCursor;
                          const ActionIcon =
                            entry.action === 'search'
                              ? Search
                              : entry.action === 'audition'
                              ? Play
                              : entry.action === 'add'
                              ? Plus
                              : entry.action === 'select'
                              ? MousePointerClick
                              : entry.action === 'filter'
                              ? SlidersHorizontal
                              : Layers;

                          return (
                            <button
                              key={entry.id}
                              type="button"
                              data-testid={`browser-history-entry-${entry.id}`}
                              onClick={() => handleJumpToHistoryEntry(entry.id)}
                              className={`w-full p-1.5 rounded-[5px] border text-left flex items-start justify-between gap-1.5 cursor-pointer transition-colors ${
                                isCurrent
                                  ? 'bg-[#193329]/95 border-[#57d99f]/55 text-[#f0f7f3]'
                                  : isFuture
                                  ? 'bg-[#13222b]/70 border-[#38bdf8]/30 text-[#cbe3f0] hover:bg-[#172b36]'
                                  : 'bg-white/[0.03] hover:bg-white/[0.07] border-white/[0.06] text-[#c7d6ce]'
                              }`}
                            >
                              <div className="flex items-start gap-1.5 min-w-0">
                                <ActionIcon
                                  className={`w-3 h-3 mt-0.5 shrink-0 ${
                                    isCurrent
                                      ? 'text-[#57d99f]'
                                      : isFuture
                                      ? 'text-[#38bdf8]'
                                      : 'text-[#839a8e]'
                                  }`}
                                />
                                <div className="min-w-0">
                                  <div className="text-[9px] font-semibold truncate">
                                    {entry.label}
                                  </div>
                                  <div className="text-[7.5px] font-mono text-[#7c9085] truncate">
                                    {entry.detail}
                                  </div>
                                </div>
                              </div>
                              <div className="flex flex-col items-end gap-0.5 shrink-0">
                                <span className="text-[7px] font-mono text-[#74887d] tabular-nums">
                                  {formatHistoryRelativeTime(entry.timestamp)}
                                </span>
                                {isCurrent && (
                                  <span className="px-1 rounded bg-[#57d99f]/20 text-[#8ef0c2] text-[6.5px] font-mono font-bold uppercase">
                                    Current
                                  </span>
                                )}
                                {isFuture && (
                                  <span className="px-1 rounded bg-[#38bdf8]/20 text-[#7fd6fb] text-[6.5px] font-mono font-bold uppercase">
                                    Forward
                                  </span>
                                )}
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </>
            );
          })()}
        </div>

        {/* CLEAN LIBRARY BROWSER TABS */}
        <div className="space-y-2.5 pt-1.5 border-t border-white/[0.07]">
          <div className="grid grid-cols-2 gap-1.5 text-[8.5px] font-mono">
            <button
              data-testid="browser-tab-instruments"
              onClick={() => {
                setSearchQuery('');
                setBrowserCategoryFilter('all');
                setLibraryTab('instruments');
                setSelectedBrowserItem(null);
                commitBrowserHistory('tab', {
                  libraryTab: 'instruments',
                  searchQuery: '',
                  browserCategoryFilter: 'all',
                  selectedItem: null,
                });
              }}
              className={`relative overflow-hidden py-1.5 px-2 rounded-[6px] border flex items-center justify-center gap-1.5 font-semibold cursor-pointer transition-colors ${
                !hasActiveSearch && libraryTab === 'instruments'
                  ? 'bg-[var(--daw-accent-soft)] border-[var(--daw-accent-ring)] text-[var(--daw-text)]'
                  : 'bg-black/25 border-white/[0.08] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] hover:bg-white/[0.05]'
              }`}
            >
              {!hasActiveSearch && libraryTab === 'instruments' && (
                <span className="absolute left-0 top-0 bottom-0 w-[3px] bg-[#4de09c]" aria-hidden="true" />
              )}
              <Music className="w-3 h-3 shrink-0 text-[#4de09c]" />
              <span>Instruments</span>
            </button>
            <button
              data-testid="browser-tab-samples"
              onClick={() => {
                setSearchQuery('');
                setBrowserCategoryFilter('all');
                setLibraryTab('samples');
                setSelectedBrowserItem(null);
                commitBrowserHistory('tab', {
                  libraryTab: 'samples',
                  searchQuery: '',
                  browserCategoryFilter: 'all',
                  selectedItem: null,
                });
              }}
              className={`relative overflow-hidden py-1.5 px-2 rounded-[6px] border flex items-center justify-center gap-1.5 font-semibold cursor-pointer transition-colors ${
                !hasActiveSearch && libraryTab === 'samples'
                  ? 'bg-[#38bdf8]/15 border-[#38bdf8]/40 text-[var(--daw-text)]'
                  : 'bg-black/25 border-white/[0.08] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] hover:bg-white/[0.05]'
              }`}
            >
              {!hasActiveSearch && libraryTab === 'samples' && (
                <span className="absolute left-0 top-0 bottom-0 w-[3px] bg-[#38bdf8]" aria-hidden="true" />
              )}
              <Activity className="w-3 h-3 shrink-0 text-[#38bdf8]" />
              <span className="truncate">Loops &amp; Sounds</span>
            </button>
            <button
              data-testid="browser-tab-fx"
              onClick={() => {
                setSearchQuery('');
                setBrowserCategoryFilter('all');
                setLibraryTab('fx');
                setSelectedBrowserItem(null);
                commitBrowserHistory('tab', {
                  libraryTab: 'fx',
                  searchQuery: '',
                  browserCategoryFilter: 'all',
                  selectedItem: null,
                });
              }}
              className={`relative overflow-hidden py-1.5 px-2 rounded-[6px] border flex items-center justify-center gap-1.5 font-semibold cursor-pointer transition-colors ${
                !hasActiveSearch && libraryTab === 'fx'
                  ? 'bg-[#a78bfa]/15 border-[#a78bfa]/40 text-[var(--daw-text)]'
                  : 'bg-black/25 border-white/[0.08] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] hover:bg-white/[0.05]'
              }`}
              title="12 Core Studio FX Effects (Drag onto any clip, track, or FX Device Strip)"
            >
              {!hasActiveSearch && libraryTab === 'fx' && (
                <span className="absolute left-0 top-0 bottom-0 w-[3px] bg-[#a78bfa]" aria-hidden="true" />
              )}
              <Sparkles className="w-3 h-3 shrink-0 text-[#a78bfa]" />
              <span>FX Effects</span>
            </button>
            <button
              data-testid="browser-tab-plugins"
              onClick={() => {
                setSearchQuery('');
                setBrowserCategoryFilter('all');
                setLibraryTab('plugins');
                setSelectedBrowserItem(null);
                commitBrowserHistory('tab', {
                  libraryTab: 'plugins',
                  searchQuery: '',
                  browserCategoryFilter: 'all',
                  selectedItem: null,
                });
              }}
              className={`col-span-2 relative overflow-hidden py-1.5 px-2 rounded-[6px] border flex items-center justify-center gap-1.5 font-semibold cursor-pointer transition-colors ${
                !hasActiveSearch && libraryTab === 'plugins'
                  ? 'bg-[#60a5fa]/15 border-[#60a5fa]/40 text-[var(--daw-text)]'
                  : 'bg-black/25 border-white/[0.08] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] hover:bg-white/[0.05]'
              }`}
              title="Native CLAP & VST3 Plugins (Drag onto Tracks or Double-Click to Load)"
            >
              {!hasActiveSearch && libraryTab === 'plugins' && (
                <span className="absolute left-0 top-0 bottom-0 w-[3px] bg-[#60a5fa]" aria-hidden="true" />
              )}
              <Plug className="w-3 h-3 shrink-0 text-[#60a5fa]" />
              <span>Plugins (VST3 / CLAP)</span>
            </button>
            <button
              data-testid="browser-tab-mylibrary"
              onClick={() => {
                setSearchQuery('');
                setBrowserCategoryFilter('all');
                setLibraryTab('mylibrary');
                setSelectedBrowserItem(null);
                commitBrowserHistory('tab', {
                  libraryTab: 'mylibrary',
                  searchQuery: '',
                  browserCategoryFilter: 'all',
                  selectedItem: null,
                });
              }}
              className={`col-span-2 relative overflow-hidden py-1.5 px-2 rounded-[6px] border flex items-center justify-center gap-1.5 font-semibold cursor-pointer transition-colors ${
                !hasActiveSearch && libraryTab === 'mylibrary'
                  ? 'bg-[#fbbf24]/15 border-[#fbbf24]/40 text-[var(--daw-text)]'
                  : 'bg-black/25 border-white/[0.08] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] hover:bg-white/[0.05]'
              }`}
              title="Permanent Custom Sample Library (Persists across all projects)"
            >
              {!hasActiveSearch && libraryTab === 'mylibrary' && (
                <span className="absolute left-0 top-0 bottom-0 w-[3px] bg-[#fbbf24]" aria-hidden="true" />
              )}
              <Bookmark className="w-3 h-3 shrink-0 text-[#fbbf24]" />
              <span>My Library</span>
            </button>
          </div>

          {hasActiveSearch ? (
            <div data-testid="studio-browser-search-results" className="space-y-2.5 liquid-tab-enter">
              <div className="flex items-center justify-between text-[8.5px] font-mono text-[#84978d] px-0.5">
                <span>Cross-Tab Search Results</span>
                <span className="tabular-nums font-bold text-[#a4d4bc]">{searchMatches.totalCount} found</span>
              </div>
              {searchMatches.totalCount === 0 ? (
                <div className="p-3 rounded-[6px] liquid-glass-card text-center text-[9px] text-[#7f9288]">
                  No instruments, loops, FX, or user samples match "{searchQuery.trim()}".
                </div>
              ) : (
                <div className="space-y-2">
                  {[
                    { title: 'Instruments & Keys', items: searchMatches.instruments },
                    { title: 'Loops & Sounds', items: searchMatches.samples },
                    { title: 'FX & Modulators', items: searchMatches.fx },
                    { title: 'My Library', items: searchMatches.userSamples },
                  ]
                    .filter((g) => g.items.length > 0)
                    .map((group) => (
                      <div key={group.title} className="p-2 rounded-[6px] liquid-glass-card space-y-1">
                        <div className="flex items-center justify-between text-[8.5px] font-bold uppercase tracking-wider text-[#9db6a8]">
                          <span>{group.title}</span>
                          <span className="font-mono text-[#768a80]">{group.items.length}</span>
                        </div>
                        <div className="space-y-1">
                          {group.items.slice(0, 12).map((entry) => {
                            const isSample = entry.kind === 'sample';
                            const isUserSample = entry.kind === 'user_sample';
                            const isAuditioning =
                              (isSample && auditioningSampleId === entry.sample.id) ||
                              (isUserSample && auditioningSampleId === entry.userSample.id);
                            const isSelected =
                              selectedBrowserItem?.id === entry.id &&
                              selectedBrowserItem?.kind === entry.kind;
                            return (
                              <div
                                key={`${entry.kind}_${entry.id}`}
                                data-testid={`browser-search-item-${entry.id}`}
                                draggable
                                onClick={() =>
                                  recordBrowserItemSelection(
                                    {
                                      id: entry.id,
                                      name: entry.name,
                                      kind: entry.kind,
                                      subtitle: entry.subtitle,
                                    },
                                    'select'
                                  )
                                }
                                onMouseEnter={() => {
                                  if (entry.kind === 'sample') scheduleHoverPreviewSample(entry.sample);
                                  else if (entry.kind === 'user_sample') scheduleHoverPreviewUserSample(entry.userSample);
                                }}
                                onMouseLeave={() => {
                                  if (entry.kind === 'sample') cancelHoverPreview(entry.sample.id);
                                  else if (entry.kind === 'user_sample') cancelHoverPreview(entry.userSample.id);
                                }}
                                onDragStart={(e) => {
                                  if (entry.kind === 'sample') {
                                    e.dataTransfer.setData('application/json', JSON.stringify({ ...entry.sample, dragKind: 'sample' }));
                                  } else if (entry.kind === 'user_sample') {
                                    e.dataTransfer.setData('application/json', JSON.stringify({ ...entry.userSample, dragKind: 'userSample', category: 'User Custom' }));
                                  } else if (entry.kind === 'fx') {
                                    e.dataTransfer.setData(
                                      'application/json',
                                      JSON.stringify({
                                        dragKind: 'masterFx',
                                        effectId: entry.fx.id,
                                        name: entry.fx.name,
                                        openEqEditor: entry.fx.id === 'parametric_eq',
                                      })
                                    );
                                  } else if (entry.kind === 'modulator') {
                                    e.dataTransfer.setData('application/json', JSON.stringify({ dragKind: 'modulator', modulatorKind: entry.modKind, name: entry.name }));
                                  } else if (entry.kind === 'vst') {
                                    e.dataTransfer.setData('application/json', JSON.stringify({ dragKind: 'vst', pluginId: entry.vst.id, vstId: entry.vst.id, name: entry.vst.name }));
                                  } else if (entry.kind === 'key_instrument') {
                                    e.dataTransfer.setData('application/json', JSON.stringify({ dragKind: 'instrument', ...buildTrackPresetForPianoSkin(entry.item.skinId) }));
                                  } else if (entry.kind === 'core_instrument') {
                                    e.dataTransfer.setData(
                                      'application/json',
                                      JSON.stringify(
                                        entry.instrumentPresetId === 'sequencer'
                                          ? {
                                              dragKind: 'instrument',
                                              name: entry.name,
                                              type: 'midi',
                                              instrumentType: 'drums',
                                              isSequencerTrack: true,
                                              sequencer: createDefaultUltimateSequencer(),
                                            }
                                          : {
                                              dragKind: 'instrument',
                                              name: entry.name,
                                              type: 'midi',
                                              instrumentType:
                                                entry.instrumentPresetId === 'simpler'
                                                  ? 'sampler'
                                                  : entry.instrumentPresetId === 'drumrack'
                                                  ? 'drums'
                                                  : 'synth',
                                            }
                                      )
                                    );
                                  }
                                  e.dataTransfer.setData('text/plain', entry.name);
                                  startBrowserDragGhost(e, entry.id, entry.name, '#57d99f', entry.subtitle);
                                }}
                                onDragEnd={stopBrowserDragGhost}
                                className={`p-1.5 rounded-[5px] liquid-glass-item flex items-center justify-between gap-1.5 group cursor-grab active:cursor-grabbing transition-transform duration-150 ${
                                  browserDragGhost?.id === entry.id ? 'fl-drag-wiggle-soft opacity-75' : ''
                                } ${
                                  isSelected
                                    ? '!border-[var(--daw-accent)] shadow-[0_0_0_1px_var(--daw-accent-ring)] bg-[#193329]/55'
                                    : ''
                                }`}
                              >
                                <div className="flex items-center gap-1.5 min-w-0">
                                  {(isSample || isUserSample) && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (entry.kind === 'sample') void handleToggleAuditionSample(entry.sample);
                                        else if (entry.kind === 'user_sample') void handleToggleAuditionUserSample(entry.userSample);
                                      }}
                                      aria-label={`Audition ${entry.name}`}
                                      className={`w-5 h-5 rounded-[4px] flex items-center justify-center shrink-0 cursor-pointer ${
                                        isAuditioning ? 'bg-[#284a40] text-white' : 'bg-white/[0.06] text-[#7e8f86] hover:text-[#a4d4bc]'
                                      }`}
                                    >
                                      {isAuditioning ? <Square className="w-2.5 h-2.5" /> : <Play className="w-2.5 h-2.5" />}
                                    </button>
                                  )}
                                  <div className="min-w-0">
                                    <div className="text-[9px] font-semibold text-[#e6ece9] truncate">{entry.name}</div>
                                    <div className="text-[7.5px] font-mono text-[#7a8b82] truncate">{entry.subtitle}</div>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    executeSearchItemAdd(entry);
                                  }}
                                  className="px-1.5 py-0.5 rounded-[4px] bg-white/[0.06] hover:bg-[#284a40] border border-white/[0.08] text-[#9ec9b5] hover:text-white font-bold text-[8px] flex items-center gap-0.5 shrink-0 cursor-pointer"
                                >
                                  <Plus className="w-2.5 h-2.5" />
                                  <span>Add</span>
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </div>
          ) : (
            <>
          {/* TAB 1: ALL REAL INSTRUMENTS & SYNTHS (Widgets styled & movable up/down, names/non-piano logos preserved) */}
          {libraryTab === 'instruments' && (() => {
            const bayItems = [
              {
                id: 'blank_midi',
                testId: 'browser-bay-widget-blank_midi',
                label: '+ Blank Instrument Track',
                title: 'Click to add Blank MIDI Track or drag to apply Poly Synth to any lane',
                textClass: 'text-[#8fd0b3] hover:text-[#c7ebda] font-bold',
                icon: <Music className="w-3.5 h-3.5 shrink-0 text-[#8fd0b3]" />,
                dragPayload: {
                  dragKind: 'instrument',
                  name: 'Poly Synth',
                  type: 'midi',
                  instrumentType: 'synth',
                  waveform: 'sawtooth',
                  attack: 0.01,
                  release: 0.3,
                  filterCutoff: 10000,
                  color: '#254756',
                },
                dragPlainText: 'Poly Synth',
                onClick: onAddMidiTrack,
              },
              {
                id: 'simpler',
                testId: 'browser-bay-widget-simpler',
                label: '+ Simpler',
                title: 'Click or drag Simpler onto any timeline track',
                textClass: 'text-[#a4d4bc] hover:text-white font-semibold',
                icon: <Sparkles className="w-3.5 h-3.5 shrink-0 text-[#8fd0b3]" />,
                dragPayload: {
                  dragKind: 'instrument',
                  name: 'Simpler',
                  type: 'midi',
                  instrumentType: 'sampler',
                  color: '#284a40',
                },
                dragPlainText: 'Simpler',
                onClick: () =>
                  onAddInstrumentTrack?.({
                    name: 'Simpler',
                    type: 'midi',
                    instrumentType: 'sampler',
                    color: '#284a40',
                  }),
              },
              {
                id: 'drumrack',
                testId: 'browser-bay-widget-drumrack',
                label: '+ Drum Rack',
                title: 'Click or drag Drum Rack onto any timeline track',
                textClass: 'text-[#d9a6af] hover:text-white font-semibold',
                icon: <Layers className="w-3.5 h-3.5 shrink-0 text-[#d9a6af]" />,
                dragPayload: {
                  dragKind: 'instrument',
                  name: 'Drum Rack',
                  type: 'midi',
                  instrumentType: 'drums',
                  color: '#592e37',
                },
                dragPlainText: 'Drum Rack',
                onClick: () =>
                  onAddInstrumentTrack?.({
                    name: 'Drum Rack',
                    type: 'midi',
                    instrumentType: 'drums',
                    color: '#592e37',
                  }),
              },
              {
                id: 'sequencer',
                testId: 'add-sequencer-track-btn',
                label: '+ Sequencer',
                title: 'Click or drag Ultimate Sequencer onto any timeline track',
                textClass: 'text-[#8fd0b3] hover:text-white font-semibold',
                icon: <Grid className="w-3.5 h-3.5 shrink-0 text-[#57d99f]" />,
                dragPayload: {
                  dragKind: 'instrument',
                  name: 'Ultimate Sequencer',
                  type: 'midi',
                  instrumentType: 'drums',
                  color: '#34614d',
                  isSequencerTrack: true,
                  sequencer: createDefaultUltimateSequencer(),
                },
                dragPlainText: 'Ultimate Sequencer',
                onClick: () =>
                  onAddInstrumentTrack?.({
                    name: 'Ultimate Sequencer',
                    type: 'midi',
                    instrumentType: 'drums',
                    color: '#34614d',
                    isSequencerTrack: true,
                    sequencer: createDefaultUltimateSequencer(),
                  }),
              },
              {
                id: 'aether_wave',
                testId: 'add-aether-wave-btn',
                label: '+ Aether Wave (Synth)',
                title: 'Flagship Master Wavetable Synth (3 Osc + Dual Filter + Drag-Drop Matrix)',
                textClass: 'text-[#a8d8c2] hover:text-white font-bold',
                icon: <Sparkles className="w-3.5 h-3.5 shrink-0 text-[#88bba3]" />,
                dragPayload: {
                  dragKind: 'instrument',
                  name: AETHER_WAVE_CATALOG_ITEM.name,
                  type: 'midi',
                  instrumentType: 'synth',
                  keyInstrumentId: AETHER_WAVE_CATALOG_ITEM.id,
                  instrumentSettings: createDefaultKeyInstrumentSettings(
                    AETHER_WAVE_CATALOG_ITEM.id
                  ),
                  waveform: AETHER_WAVE_CATALOG_ITEM.waveform,
                  attack: AETHER_WAVE_CATALOG_ITEM.attack,
                  release: AETHER_WAVE_CATALOG_ITEM.release,
                  filterCutoff: AETHER_WAVE_CATALOG_ITEM.filterCutoff,
                  color: AETHER_WAVE_CATALOG_ITEM.color,
                },
                dragPlainText: AETHER_WAVE_CATALOG_ITEM.name,
                onClick: handleAddAetherWaveTrack,
              },
              {
                id: 'able_reel_pro',
                testId: 'add-able-reel-pro-btn',
                label: '+ AbleReel Pro (Wavetable)',
                title: 'AbleReel Pro · 256-Frame Wavetable Synth UI (ReelSynth Format Bridge)',
                textClass: 'text-[#89e8f8] hover:text-white font-bold',
                icon: <Sparkles className="w-3.5 h-3.5 shrink-0 text-[#38d6f5]" />,
                dragPayload: {
                  dragKind: 'instrument',
                  name: ABLE_REEL_PRO_CATALOG_ITEM.name,
                  type: 'midi',
                  instrumentType: 'synth',
                  keyInstrumentId: ABLE_REEL_PRO_CATALOG_ITEM.id,
                  instrumentSettings: createDefaultKeyInstrumentSettings(
                    ABLE_REEL_PRO_CATALOG_ITEM.id
                  ),
                  waveform: ABLE_REEL_PRO_CATALOG_ITEM.waveform,
                  attack: ABLE_REEL_PRO_CATALOG_ITEM.attack,
                  release: ABLE_REEL_PRO_CATALOG_ITEM.release,
                  filterCutoff: ABLE_REEL_PRO_CATALOG_ITEM.filterCutoff,
                  color: ABLE_REEL_PRO_CATALOG_ITEM.color,
                },
                dragPlainText: ABLE_REEL_PRO_CATALOG_ITEM.name,
                onClick: handleAddAbleReelProTrack,
              },
            ];

            const orderedBayItems = resolveOrderedItems(bayItems, instrumentBayOrder, (i) => i.id);
            const orderedKeys = resolveOrderedItems(
              PIANO_KEYS_SET_1,
              keysOrder,
              (i) => i.skinId
            );

            const renderTrackBaySection = (sectionIndex: number) => (
              <div
                key="track_bay"
                data-testid="instruments-section-track_bay"
                onDragOver={(e) => {
                  if (draggingWidgetRef.current?.group === 'section') {
                    e.preventDefault();
                    setDragOverWidgetKey('section:track_bay');
                  }
                }}
                onDrop={(e) => {
                  if (draggingWidgetRef.current?.group === 'section') {
                    e.preventDefault();
                    e.stopPropagation();
                    handleWidgetDropReorder('section', 'track_bay');
                  }
                }}
                className={`p-2.5 rounded-[8px] liquid-glass-frost-panel transition-colors space-y-2 ${
                  dragOverWidgetKey === 'section:track_bay'
                    ? '!border-[var(--daw-accent)]'
                    : ''
                }`}
              >
                <div className="flex items-center justify-between gap-1.5 px-0.5">
                  <div
                    draggable
                    onDragStart={(e) => {
                      draggingWidgetRef.current = { group: 'section', id: 'track_bay' };
                      e.dataTransfer.setData('text/plain', 'Instrument Track Bay');
                      startBrowserDragGhost(e, 'section:track_bay', 'Instrument Track Bay', '#88bba3');
                    }}
                    onDragEnd={() => {
                      draggingWidgetRef.current = null;
                      setDragOverWidgetKey(null);
                      stopBrowserDragGhost();
                    }}
                    className="text-[10px] font-bold uppercase tracking-wide text-[var(--daw-text)] flex items-center gap-1.5 cursor-grab active:cursor-grabbing"
                    title="Drag or use arrows to move Instrument Track Bay up/down"
                  >
                    <GripVertical className="w-3 h-3 text-[#65796e]" />
                    <SlidersHorizontal className="w-3 h-3 text-[var(--daw-accent)]" />
                    <span>Instrument Track Bay</span>
                  </div>
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      data-testid="move-section-track_bay-up"
                      aria-label="Move Instrument Track Bay up"
                      disabled={sectionIndex === 0}
                      onClick={() => moveWidgetOrder('section', 'track_bay', -1)}
                      className="p-0.5 rounded text-[#7f9489] hover:text-white hover:bg-white/[0.08] disabled:opacity-25 cursor-pointer"
                    >
                      <ChevronUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      data-testid="move-section-track_bay-down"
                      aria-label="Move Instrument Track Bay down"
                      disabled={sectionIndex === instrumentSectionOrder.length - 1}
                      onClick={() => moveWidgetOrder('section', 'track_bay', 1)}
                      className="p-0.5 rounded text-[#7f9489] hover:text-white hover:bg-white/[0.08] disabled:opacity-25 cursor-pointer"
                    >
                      <ChevronDown className="w-3 h-3" />
                    </button>
                  </div>
                </div>
                <p className="text-[8px] text-[#83958b] leading-relaxed">
                  Click to add a track or drag any instrument directly onto any timeline track lane to apply it to existing notes.
                </p>

                {/* Primary Instrument Track Creation, Drag & Reorder Widgets */}
                <div className="grid grid-cols-1 gap-1.5 pt-0.5 text-[8.5px]" data-testid="instrument-bay-widget-list">
                  {orderedBayItems.map((widget, idx) => {
                    const dropKey = `bay:${widget.id}`;
                    return (
                      <div
                        key={widget.id}
                        data-testid={widget.testId}
                        draggable
                        onDragStart={(e) => {
                          draggingWidgetRef.current = { group: 'bay', id: widget.id };
                          e.dataTransfer.setData('application/json', JSON.stringify(widget.dragPayload));
                          e.dataTransfer.setData('text/plain', widget.dragPlainText);
                          startBrowserDragGhost(
                            e,
                            `bay:${widget.id}`,
                            widget.dragPlainText,
                            widget.dragPayload.color || '#57d99f',
                            'Instrument'
                          );
                        }}
                        onDragOver={(e) => {
                          if (draggingWidgetRef.current?.group === 'bay') {
                            e.preventDefault();
                            setDragOverWidgetKey(dropKey);
                          }
                        }}
                        onDragLeave={() => {
                          if (dragOverWidgetKey === dropKey) setDragOverWidgetKey(null);
                        }}
                        onDrop={(e) => {
                          if (draggingWidgetRef.current?.group === 'bay') {
                            e.preventDefault();
                            e.stopPropagation();
                            handleWidgetDropReorder('bay', widget.id);
                          }
                        }}
                        onDragEnd={() => {
                          draggingWidgetRef.current = null;
                          setDragOverWidgetKey(null);
                          stopBrowserDragGhost();
                        }}
                        className={`group rounded-[7px] liquid-glass-item transition-all flex items-center justify-between gap-1 px-2 py-1.5 cursor-grab active:cursor-grabbing ${
                          browserDragGhost?.id === `bay:${widget.id}` ? 'fl-drag-wiggle-soft opacity-75' : ''
                        } ${
                          dragOverWidgetKey === dropKey ||
                          (selectedBrowserItem?.id === `core_${widget.id}` &&
                            selectedBrowserItem?.kind === 'core_instrument')
                            ? '!border-[var(--daw-accent)] shadow-[0_0_0_1px_var(--daw-accent-ring)]'
                            : ''
                        }`}
                        title={widget.title}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            recordBrowserItemSelection(
                              {
                                id: `core_${widget.id}`,
                                name: widget.label.replace(/^\+\s*/, ''),
                                kind: 'core_instrument',
                              },
                              'add'
                            );
                            widget.onClick();
                          }}
                          className={`flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer ${widget.textClass}`}
                        >
                          <GripVertical className="w-3 h-3 text-[#5b6f64] group-hover:text-[#86a394] shrink-0" />
                          {widget.icon}
                          <span className="truncate">{widget.label}</span>
                        </button>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <div className="hidden group-hover:flex group-focus-within:flex items-center gap-0.5">
                            <button
                              type="button"
                              data-testid={`move-bay-${widget.id}-up`}
                              aria-label={`Move ${widget.label} up`}
                              disabled={idx === 0}
                              onClick={(e) => {
                                e.stopPropagation();
                                moveWidgetOrder('bay', widget.id, -1);
                              }}
                              className="p-0.5 rounded text-[#7d9488] hover:text-white hover:bg-white/[0.08] disabled:opacity-25 cursor-pointer"
                            >
                              <ChevronUp className="w-2.5 h-2.5" />
                            </button>
                            <button
                              type="button"
                              data-testid={`move-bay-${widget.id}-down`}
                              aria-label={`Move ${widget.label} down`}
                              disabled={idx === orderedBayItems.length - 1}
                              onClick={(e) => {
                                e.stopPropagation();
                                moveWidgetOrder('bay', widget.id, 1);
                              }}
                              className="p-0.5 rounded text-[#7d9488] hover:text-white hover:bg-white/[0.08] disabled:opacity-25 cursor-pointer"
                            >
                              <ChevronDown className="w-2.5 h-2.5" />
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              recordBrowserItemSelection(
                                {
                                  id: `core_${widget.id}`,
                                  name: widget.label.replace(/^\+\s*/, ''),
                                  kind: 'core_instrument',
                                },
                                'add'
                              );
                              widget.onClick();
                            }}
                            aria-label={`Add ${widget.label}`}
                            className="p-0.5 rounded text-[#8fa99b] hover:text-[#57d99f] cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );

            const renderKeysSection = (sectionIndex: number) => (
              <div
                key="keys"
                data-testid="instruments-subsection-keys"
                onDragOver={(e) => {
                  if (draggingWidgetRef.current?.group === 'section') {
                    e.preventDefault();
                    setDragOverWidgetKey('section:keys');
                  }
                }}
                onDrop={(e) => {
                  if (draggingWidgetRef.current?.group === 'section') {
                    e.preventDefault();
                    e.stopPropagation();
                    handleWidgetDropReorder('section', 'keys');
                  }
                }}
                className={`p-2.5 rounded-[8px] liquid-glass-frost-panel transition-colors space-y-2 ${
                  dragOverWidgetKey === 'section:keys'
                    ? '!border-[var(--daw-accent)]'
                    : ''
                }`}
              >
                <div className="flex items-center justify-between gap-1.5 pb-1 border-b border-white/[0.06] px-0.5">
                  <div
                    draggable
                    onDragStart={(e) => {
                      draggingWidgetRef.current = { group: 'section', id: 'keys' };
                      e.dataTransfer.setData('text/plain', 'Keys');
                      startBrowserDragGhost(e, 'section:keys', 'Keys', '#d4a359');
                    }}
                    onDragEnd={() => {
                      draggingWidgetRef.current = null;
                      setDragOverWidgetKey(null);
                      stopBrowserDragGhost();
                    }}
                    className="flex items-center gap-1.5 cursor-grab active:cursor-grabbing"
                    title="Drag or use arrows to move Keys widget up/down"
                  >
                    <GripVertical className="w-3 h-3 text-[#65796e]" />
                    <Music className="w-3 h-3 text-[#d4a359]" />
                    <span className="text-[10px] font-bold uppercase tracking-wide text-[var(--daw-text)]">
                      Keys
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="px-1.5 py-0.5 rounded bg-white/[0.04] border border-white/[0.07] text-[7.5px] font-mono text-[var(--daw-text-subtle)] tabular-nums">
                      {PIANO_KEYS_SET_1.length} Instruments
                    </span>
                    <button
                      type="button"
                      data-testid="move-section-keys-up"
                      aria-label="Move Keys section up"
                      disabled={sectionIndex === 0}
                      onClick={() => moveWidgetOrder('section', 'keys', -1)}
                      className="p-0.5 rounded text-[#7f9489] hover:text-white hover:bg-white/[0.08] disabled:opacity-25 cursor-pointer"
                    >
                      <ChevronUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      data-testid="move-section-keys-down"
                      aria-label="Move Keys section down"
                      disabled={sectionIndex === instrumentSectionOrder.length - 1}
                      onClick={() => moveWidgetOrder('section', 'keys', 1)}
                      className="p-0.5 rounded text-[#7f9489] hover:text-white hover:bg-white/[0.08] disabled:opacity-25 cursor-pointer"
                    >
                      <ChevronDown className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-1.5 text-[8.5px]" data-testid="keys-widget-list">
                  {orderedKeys.map((item, idx) => {
                    const presetPayload = buildTrackPresetForPianoSkin(item.skinId);
                    const dropKey = `keys:${item.skinId}`;
                    return (
                      <div
                        key={item.skinId}
                        data-testid={`browser-key-instrument-${item.skinId}`}
                        draggable
                        onDragStart={(e) => {
                          draggingWidgetRef.current = { group: 'keys', id: item.skinId };
                          e.dataTransfer.setData(
                            'application/json',
                            JSON.stringify({
                              dragKind: 'instrument',
                              ...presetPayload,
                            })
                          );
                          e.dataTransfer.setData('text/plain', item.name);
                          startBrowserDragGhost(e, `keys:${item.skinId}`, item.name, '#d4a359', 'Key Instrument');
                        }}
                        onDragOver={(e) => {
                          if (draggingWidgetRef.current?.group === 'keys') {
                            e.preventDefault();
                            setDragOverWidgetKey(dropKey);
                          }
                        }}
                        onDragLeave={() => {
                          if (dragOverWidgetKey === dropKey) setDragOverWidgetKey(null);
                        }}
                        onDrop={(e) => {
                          if (draggingWidgetRef.current?.group === 'keys') {
                            e.preventDefault();
                            e.stopPropagation();
                            handleWidgetDropReorder('keys', item.skinId);
                          }
                        }}
                        onDragEnd={() => {
                          draggingWidgetRef.current = null;
                          setDragOverWidgetKey(null);
                          stopBrowserDragGhost();
                        }}
                        className={`group px-2 py-1.5 rounded-[7px] liquid-glass-item transition-all flex items-center justify-between gap-1.5 cursor-grab active:cursor-grabbing ${
                          browserDragGhost?.id === `keys:${item.skinId}` ? 'fl-drag-wiggle-soft opacity-75' : ''
                        } ${
                          dragOverWidgetKey === dropKey ||
                          (selectedBrowserItem?.id === `key_${item.skinId}` &&
                            selectedBrowserItem?.kind === 'key_instrument')
                            ? '!border-[var(--daw-accent)] shadow-[0_0_0_1px_var(--daw-accent-ring)]'
                            : ''
                        }`}
                        title={`${item.name} (${item.subtitle}) — Click to add track or drag onto any timeline lane`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            recordBrowserItemSelection(
                              {
                                id: `key_${item.skinId}`,
                                name: item.name,
                                kind: 'key_instrument',
                                subtitle: item.subtitle,
                              },
                              'add'
                            );
                            onAddInstrumentTrack?.(presetPayload);
                          }}
                          className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer"
                        >
                          <GripVertical className="w-3 h-3 text-[#5b6f64] group-hover:text-[#86a394] shrink-0" />
                          <PianoKeysLogoBadge
                            skinId={item.skinId}
                            swatchColor={item.swatchColor}
                            accentColor={item.accentColor}
                          />
                          <div className="min-w-0">
                            <div className="text-[9.5px] font-semibold text-[var(--daw-text)] truncate">
                              {item.name}
                            </div>
                            <div className="text-[7.5px] font-mono text-[var(--daw-text-subtle)] truncate">
                              {item.subtitle}
                            </div>
                          </div>
                        </button>
                        <div className="flex items-center gap-1 shrink-0">
                          <span className="px-1.5 py-0.5 rounded-[4px] bg-white/[0.05] border border-white/[0.09] text-[7.5px] font-mono text-[#a5bdb0]">
                            {item.gmLabel}
                          </span>
                          <div className="hidden group-hover:flex group-focus-within:flex items-center gap-0.5">
                            <button
                              type="button"
                              data-testid={`move-key-${item.skinId}-up`}
                              aria-label={`Move ${item.name} up`}
                              disabled={idx === 0}
                              onClick={(e) => {
                                e.stopPropagation();
                                moveWidgetOrder('keys', item.skinId, -1);
                              }}
                              className="p-0.5 rounded text-[#7d9488] hover:text-white hover:bg-white/[0.08] disabled:opacity-25 cursor-pointer"
                            >
                              <ChevronUp className="w-2.5 h-2.5" />
                            </button>
                            <button
                              type="button"
                              data-testid={`move-key-${item.skinId}-down`}
                              aria-label={`Move ${item.name} down`}
                              disabled={idx === orderedKeys.length - 1}
                              onClick={(e) => {
                                e.stopPropagation();
                                moveWidgetOrder('keys', item.skinId, 1);
                              }}
                              className="p-0.5 rounded text-[#7d9488] hover:text-white hover:bg-white/[0.08] disabled:opacity-25 cursor-pointer"
                            >
                              <ChevronDown className="w-2.5 h-2.5" />
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              recordBrowserItemSelection(
                                {
                                  id: `key_${item.skinId}`,
                                  name: item.name,
                                  kind: 'key_instrument',
                                  subtitle: item.subtitle,
                                },
                                'add'
                              );
                              onAddInstrumentTrack?.(presetPayload);
                            }}
                            aria-label={`Add ${item.name}`}
                            className="p-0.5 rounded text-[#8fa99b] group-hover:text-[#57d99f] cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );

            return (
              <div className="space-y-2.5 liquid-tab-enter">
                {instrumentSectionOrder.map((sectionId, sectionIdx) =>
                  sectionId === 'track_bay'
                    ? renderTrackBaySection(sectionIdx)
                    : renderKeysSection(sectionIdx)
                )}
              </div>
            );
          })()}

          {/* TAB 2: LOOPS & SAMPLES */}
          {libraryTab === 'samples' && (
            <div className="space-y-2 liquid-tab-enter">
              {/* Category Pills */}
              <div className="flex items-center gap-1 overflow-x-auto pb-1 text-[7.5px] font-mono no-scrollbar">
                {sampleCategories.map((cat) => (
                  <button
                    key={cat}
                    onClick={() => {
                      setSampleCategoryFilter(cat);
                      setSelectedBrowserItem(null);
                      commitBrowserHistory('category', {
                        sampleCategoryFilter: cat,
                        selectedItem: null,
                      });
                    }}
                    className={`px-1.5 py-0.5 rounded-[4px] shrink-0 border liquid-glass-interactive cursor-pointer ${
                      sampleCategoryFilter === cat
                        ? 'bg-[#284a40] border-white/[0.16] text-[#e7f3ed] font-bold'
                        : 'bg-white/[0.03] border-white/[0.07] text-[#84958c] hover:text-white hover:bg-white/[0.08]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {/* Sample list with real audition and drag & drop - natural flow for easy whole-sidebar scrolling */}
              <div className="space-y-1 pr-0.5">
                {currentSamples.map((smp) => {
                  const isAuditioning = auditioningSampleId === smp.id;
                  const isSelected =
                    selectedBrowserItem?.id === smp.id && selectedBrowserItem?.kind === 'sample';
                  return (
                    <div
                      key={smp.id}
                      draggable
                      onClick={() =>
                        recordBrowserItemSelection(
                          {
                            id: smp.id,
                            name: smp.name,
                            kind: 'sample',
                            subtitle: smp.bpm
                              ? `${smp.durationSeconds}s • ${smp.bpm} BPM`
                              : `${smp.durationSeconds}s`,
                          },
                          'select'
                        )
                      }
                      onMouseEnter={() => scheduleHoverPreviewSample(smp)}
                      onMouseLeave={() => cancelHoverPreview(smp.id)}
                      onDragStart={(e) => {
                        e.dataTransfer.setData(
                          'application/json',
                          JSON.stringify({ ...smp, dragKind: 'sample' })
                        );
                        e.dataTransfer.setData('text/plain', smp.name);
                        startBrowserDragGhost(e, `sample:${smp.id}`, smp.name, '#57d99f', `${smp.durationSeconds}s Sample`);
                      }}
                      onDragEnd={stopBrowserDragGhost}
                      className={`p-1.5 rounded-[5px] liquid-glass-item flex items-center justify-between group cursor-grab transition-transform duration-150 ${
                        browserDragGhost?.id === `sample:${smp.id}` ? 'fl-drag-wiggle-soft opacity-75' : ''
                      } ${
                        isSelected
                          ? '!border-[var(--daw-accent)] shadow-[0_0_0_1px_var(--daw-accent-ring)] bg-[#193329]/55'
                          : ''
                      }`}
                      title={`Drag ${smp.name} onto any timeline track`}
                    >
                      <div className="flex items-center gap-1.5 truncate">
                        <button
                          type="button"
                          data-testid={`audition-sample-btn-${smp.id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleToggleAuditionSample(smp);
                          }}
                          className={`w-5 h-5 rounded-[4px] flex items-center justify-center liquid-glass-interactive shrink-0 cursor-pointer ${
                            isAuditioning
                              ? 'bg-[#284a40] text-white'
                              : 'bg-white/[0.06] text-[#7e8f86] group-hover:text-[#a4d4bc]'
                          }`}
                          title={isAuditioning ? 'Stop audition' : 'Audition sample'}
                        >
                          {isAuditioning ? <Square className="w-2.5 h-2.5" /> : <Play className="w-2.5 h-2.5" />}
                        </button>
                        <div className="truncate">
                          <div className="text-[9px] font-semibold text-[#cfdad4] group-hover:text-white truncate">
                            {smp.name}
                          </div>
                          <div className="text-[7.5px] font-mono text-[#6c7d74] truncate">
                            {smp.durationSeconds}s {smp.bpm ? `• ${smp.bpm} BPM` : ''}
                          </div>
                        </div>
                      </div>

                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          recordBrowserItemSelection(
                            {
                              id: smp.id,
                              name: smp.name,
                              kind: 'sample',
                              subtitle: smp.bpm
                                ? `${smp.durationSeconds}s • ${smp.bpm} BPM`
                                : `${smp.durationSeconds}s`,
                            },
                            'add'
                          );
                          onAddSampleItemTrack?.(smp);
                        }}
                        className="px-1.5 py-0.5 rounded-[4px] bg-white/[0.06] hover:bg-[#284a40] text-[#9ec9b5] hover:text-white font-semibold text-[8px] flex items-center gap-0.5 liquid-glass-interactive shrink-0 cursor-pointer"
                        title="Add as audio track"
                      >
                        <Plus className="w-2.5 h-2.5" />
                        <span>Track</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 2.5: FX EFFECTS (Limiters Featured at Top + Core FX + Modulators + VST3) */}
          {libraryTab === 'fx' && (
            <div data-testid="browser-fx-effects-list" className="space-y-2.5 liquid-tab-enter">
              <div className="p-2 rounded-[6px] liquid-glass-card text-[8px] font-mono text-[#9db2a7] leading-relaxed">
                Drag onto any <span className="text-[#a4d4bc] font-bold">Audio/MIDI clip</span> or track lane, then click the effect in <span className="text-[#e6ece9] font-bold">Selected Track</span> to open its strip below.
              </div>

              {/* Featured Top Section: Master & Track Limiters */}
              <div
                data-testid="fx-browser-limiter-section"
                className="p-2 rounded-[6px] liquid-glass-card space-y-1.5 border border-[var(--daw-accent-ring)]/45"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[9px] font-bold text-[#e6ece9] tracking-wide flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3 text-[#57d99f]" />
                    <span>Limiters &amp; Mastering Dynamics</span>
                  </span>
                  <span className="text-[8px] font-mono text-[#7a8b82]">{onOpenAbleCompPro ? 3 : 2}</span>
                </div>
                <div
                  draggable
                  data-testid="fx-browser-item-master-dynamics"
                  onDragStart={(e) => {
                    e.dataTransfer.setData(
                      'application/json',
                      JSON.stringify({
                        dragKind: 'masterDynamics',
                        name: 'Master Limiter & Soft Clipper',
                      })
                    );
                    e.dataTransfer.setData('text/plain', 'Master Limiter & Soft Clipper');
                    startBrowserDragGhost(e, 'fx:master_dynamics', 'Master Limiter & Soft Clipper', '#57d99f', 'Master Dynamics');
                  }}
                  onDragEnd={stopBrowserDragGhost}
                  onClick={() => {
                    recordBrowserItemSelection(
                      {
                        id: 'master_dynamics',
                        name: 'Master Bus Limiter & Clipper',
                        kind: 'fx',
                        subtitle: 'Dual-Stage True-Peak Brickwall',
                      },
                      'add'
                    );
                    onOpenMasterLimiter?.();
                  }}
                  className={`p-1.5 rounded-[5px] liquid-glass-item flex items-center justify-between gap-1.5 cursor-grab active:cursor-grabbing ${
                    browserDragGhost?.id === 'fx:master_dynamics' ? 'fl-drag-wiggle-soft opacity-75' : ''
                  } ${
                    selectedBrowserItem?.id === 'master_dynamics' && selectedBrowserItem?.kind === 'fx'
                      ? '!border-[var(--daw-accent)] shadow-[0_0_0_1px_var(--daw-accent-ring)] bg-[#193329]/55'
                      : ''
                  }`}
                  title="Click to open Master Limiter & Soft Clipper or drag onto Master track"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <ShieldCheck className="w-3 h-3 text-[#57d99f] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-[9px] font-semibold text-[#e6ece9] truncate">
                        Master Bus Limiter &amp; Clipper
                      </div>
                      <div className="text-[7.5px] font-mono text-[#7a8b82] truncate">
                        Dual-Stage True-Peak Brickwall
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid="fx-browser-open-limiter-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      recordBrowserItemSelection(
                        {
                          id: 'master_dynamics',
                          name: 'Master Bus Limiter & Clipper',
                          kind: 'fx',
                          subtitle: 'Dual-Stage True-Peak Brickwall',
                        },
                        'add'
                      );
                      onOpenMasterLimiter?.();
                    }}
                    className="px-1.5 py-0.5 rounded-[4px] bg-[var(--daw-accent-soft)] hover:bg-[var(--daw-accent)] border border-[var(--daw-accent-ring)] text-[var(--daw-accent)] hover:text-[var(--daw-accent-ink)] font-bold text-[8px] cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Open Limiter
                  </button>
                </div>
                {onOpenAbleEqPro && (
                  <div
                    draggable
                    data-testid="fx-browser-item-master-able-eq"
                    onDragStart={(e) => {
                      e.dataTransfer.setData(
                        'application/json',
                        JSON.stringify({
                          dragKind: 'masterFx',
                          effectId: 'parametric_eq',
                          name: 'Equalizer (AbleEQ Pro)',
                          openEqEditor: true,
                        })
                      );
                      e.dataTransfer.setData('text/plain', 'Equalizer (AbleEQ Pro)');
                      startBrowserDragGhost(e, 'fx:parametric_eq', 'Equalizer (AbleEQ Pro)', '#57d99f', '24-Band EQ');
                    }}
                    onDragEnd={stopBrowserDragGhost}
                    onClick={() => {
                      recordBrowserItemSelection(
                        {
                          id: 'parametric_eq',
                          name: 'Equalizer · AbleEQ Pro',
                          kind: 'fx',
                          subtitle: '24-Band Dynamic EQ',
                        },
                        'add'
                      );
                      onOpenAbleEqPro('master');
                    }}
                    className={`p-1.5 rounded-[5px] liquid-glass-item flex items-center justify-between gap-1.5 cursor-grab active:cursor-grabbing ${
                      browserDragGhost?.id === 'fx:parametric_eq' ? 'fl-drag-wiggle-soft opacity-75' : ''
                    } ${
                      selectedBrowserItem?.id === 'parametric_eq' && selectedBrowserItem?.kind === 'fx'
                        ? '!border-[var(--daw-accent)] shadow-[0_0_0_1px_var(--daw-accent-ring)] bg-[#193329]/55'
                        : ''
                    }`}
                    title="Drag Equalizer onto any Clip, Track, or Master Bus — or click to open AbleEQ Pro"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <SlidersHorizontal className="w-3 h-3 text-[#57d99f] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-[9px] font-semibold text-[#e6ece9] truncate">
                          Equalizer · AbleEQ Pro
                        </div>
                        <div className="text-[7.5px] font-mono text-[#7a8b82] truncate">
                          24-Band Dynamic · Drag to any Track/Master
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {onAddMasterFxEffect && (
                        <button
                          type="button"
                          data-testid="fx-browser-add-track-able-eq-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            recordBrowserItemSelection(
                              {
                                id: 'parametric_eq',
                                name: 'Equalizer · AbleEQ Pro',
                                kind: 'fx',
                                subtitle: '24-Band Dynamic EQ',
                              },
                              'add'
                            );
                            onAddMasterFxEffect('parametric_eq');
                          }}
                          className="px-1.5 py-0.5 rounded-[4px] bg-white/[0.06] hover:bg-[#284a40] border border-white/[0.08] text-[#9ec9b5] hover:text-white font-bold text-[8px] flex items-center gap-0.5 cursor-pointer whitespace-nowrap"
                          title="Add Equalizer to selected track"
                        >
                          <Plus className="w-2.5 h-2.5" />
                          <span>Track</span>
                        </button>
                      )}
                      <button
                        type="button"
                        data-testid="fx-browser-open-master-able-eq-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          recordBrowserItemSelection(
                            {
                              id: 'parametric_eq',
                              name: 'Equalizer · AbleEQ Pro',
                              kind: 'fx',
                              subtitle: '24-Band Dynamic EQ',
                            },
                            'add'
                          );
                          onOpenAbleEqPro('master');
                        }}
                        className="px-1.5 py-0.5 rounded-[4px] bg-[var(--daw-accent-soft)] hover:bg-[var(--daw-accent)] border border-[var(--daw-accent-ring)] text-[var(--daw-accent)] hover:text-[var(--daw-accent-ink)] font-bold text-[8px] cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Open EQ
                      </button>
                    </div>
                  </div>
                )}
                {onOpenAbleCompPro && (
                  <div
                    draggable
                    data-testid="fx-browser-item-master-able-comp"
                    onDragStart={(e) => {
                      e.dataTransfer.setData(
                        'application/json',
                        JSON.stringify({
                          dragKind: 'masterFx',
                          effectId: 'dynamic_compressor',
                          name: 'Compressor (AbleComp Pro)',
                          openCompEditor: true,
                        })
                      );
                      e.dataTransfer.setData('text/plain', 'Compressor (AbleComp Pro)');
                      startBrowserDragGhost(e, 'fx:able_comp_pro', 'Compressor (AbleComp Pro)', '#57d99f', 'In-Rack 7-Style Comp');
                    }}
                    onDragEnd={stopBrowserDragGhost}
                    onClick={() => {
                      recordBrowserItemSelection(
                        {
                          id: 'able_comp_pro',
                          name: 'Compressor · AbleComp Pro',
                          kind: 'fx',
                          subtitle: 'In-Rack 7-Style Dynamics & 3-Band OTT',
                        },
                        'add'
                      );
                      onOpenAbleCompPro(selectedTrack?.id || 'master');
                    }}
                    className={`p-1.5 rounded-[5px] liquid-glass-item flex items-center justify-between gap-1.5 cursor-grab active:cursor-grabbing ${
                      browserDragGhost?.id === 'fx:able_comp_pro' ? 'fl-drag-wiggle-soft opacity-75' : ''
                    } ${
                      selectedBrowserItem?.id === 'able_comp_pro' && selectedBrowserItem?.kind === 'fx'
                        ? '!border-[var(--daw-accent)] shadow-[0_0_0_1px_var(--daw-accent-ring)] bg-[var(--daw-accent-soft)]'
                        : ''
                    }`}
                    title="Drag AbleComp Pro onto any Clip or Track — or click to open directly inside FX Rack"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Activity className="w-3 h-3 text-[var(--daw-accent)] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-[9px] font-semibold text-[#e6ece9] truncate">
                          Compressor · AbleComp Pro
                        </div>
                        <div className="text-[7.5px] font-mono text-[#7a8b82] truncate">
                          In-Rack Resizable · 7 Styles &amp; 3-Band OTT
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {onAddMasterFxEffect && (
                        <button
                          type="button"
                          data-testid="fx-browser-add-track-able-comp-btn"
                          onClick={(e) => {
                            e.stopPropagation();
                            recordBrowserItemSelection(
                              {
                                id: 'able_comp_pro',
                                name: 'Compressor · AbleComp Pro',
                                kind: 'fx',
                                subtitle: 'In-Rack 7-Style Dynamics & 3-Band OTT',
                              },
                              'add'
                            );
                            onAddMasterFxEffect('dynamic_compressor');
                          }}
                          className="px-1.5 py-0.5 rounded-[4px] bg-white/[0.06] hover:bg-[#284a40] border border-white/[0.08] text-[#9ec9b5] hover:text-white font-bold text-[8px] flex items-center gap-0.5 cursor-pointer whitespace-nowrap"
                          title="Insert AbleComp Pro into Track FX Rack"
                        >
                          <Plus className="w-2.5 h-2.5" />
                          <span>Track</span>
                        </button>
                      )}
                      <button
                        type="button"
                        data-testid="fx-browser-open-able-comp-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          recordBrowserItemSelection(
                            {
                              id: 'able_comp_pro',
                              name: 'Compressor · AbleComp Pro',
                              kind: 'fx',
                              subtitle: 'In-Rack 7-Style Dynamics & 3-Band OTT',
                            },
                            'add'
                          );
                          onOpenAbleCompPro(selectedTrack?.id || 'master');
                        }}
                        className="px-1.5 py-0.5 rounded-[4px] bg-[var(--daw-accent-soft)] hover:bg-[var(--daw-accent)] border border-[var(--daw-accent-ring)] text-[var(--daw-accent)] hover:text-[var(--daw-accent-ink)] font-bold text-[8px] cursor-pointer whitespace-nowrap shrink-0"
                      >
                        In FX Rack
                      </button>
                    </div>
                  </div>
                )}
                <div
                  draggable
                  data-testid="fx-browser-item-brickwall-limiter"
                  onClick={() =>
                    recordBrowserItemSelection(
                      {
                        id: 'brickwall_limiter',
                        name: 'Track Brickwall Limiter',
                        kind: 'fx',
                        subtitle: 'Ceiling · Gain Boost · True Peak',
                      },
                      'select'
                    )
                  }
                  onDragStart={(e) => {
                    e.dataTransfer.setData(
                      'application/json',
                      JSON.stringify({
                        dragKind: 'masterFx',
                        effectId: 'brickwall_limiter',
                        name: 'Brickwall Limiter',
                      })
                    );
                    e.dataTransfer.setData('text/plain', 'Brickwall Limiter');
                    startBrowserDragGhost(e, 'fx:brickwall_limiter', 'Brickwall Limiter', '#ef4444', 'Dynamics');
                  }}
                  onDragEnd={stopBrowserDragGhost}
                  className={`p-1.5 rounded-[5px] liquid-glass-item flex items-center justify-between gap-1.5 cursor-grab active:cursor-grabbing ${
                    browserDragGhost?.id === 'fx:brickwall_limiter' ? 'fl-drag-wiggle-soft opacity-75' : ''
                  } ${
                    selectedBrowserItem?.id === 'brickwall_limiter' && selectedBrowserItem?.kind === 'fx'
                      ? '!border-[var(--daw-accent)] shadow-[0_0_0_1px_var(--daw-accent-ring)] bg-[#193329]/55'
                      : ''
                  }`}
                  title="Drag Brickwall Limiter onto any Clip, Track, Return Bus, or Master"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="w-2 h-2 rounded-[2px] shrink-0 bg-[#ef4444]" />
                    <div className="min-w-0">
                      <div className="text-[9px] font-semibold text-[#e6ece9] truncate">
                        Track Brickwall Limiter
                      </div>
                      <div className="text-[7.5px] font-mono text-[#7a8b82] truncate">
                        Ceiling · Gain Boost · True Peak
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      recordBrowserItemSelection(
                        {
                          id: 'brickwall_limiter',
                          name: 'Track Brickwall Limiter',
                          kind: 'fx',
                          subtitle: 'Ceiling · Gain Boost · True Peak',
                        },
                        'add'
                      );
                      onAddMasterFxEffect?.('brickwall_limiter');
                    }}
                    className="px-1.5 py-0.5 rounded-[4px] bg-white/[0.06] hover:bg-[#284a40] border border-white/[0.08] text-[#9ec9b5] hover:text-white font-bold text-[8px] flex items-center gap-0.5 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-2.5 h-2.5" />
                    <span>Add</span>
                  </button>
                </div>
              </div>

              {(
                [
                  { cat: 'Dynamics & EQ' as MasterFxCategory, title: 'A. Dynamics & EQ' },
                  { cat: 'Distortion & Saturation' as MasterFxCategory, title: 'B. Distortion & Saturation' },
                  { cat: 'Time, Space & Modulation' as MasterFxCategory, title: 'C. Time, Space & Modulation' },
                ] as const
              ).map((group) => {
                const items = MASTER_FX_CATALOG.filter((fx) => fx.category === group.cat);
                return (
                  <div
                    key={group.cat}
                    className="p-2 rounded-[6px] liquid-glass-card space-y-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[9px] font-bold text-[#e6ece9] tracking-wide">
                        {group.title}
                      </span>
                      <span className="text-[8px] font-mono text-[#7a8b82]">{items.length}</span>
                    </div>

                    <div className="space-y-1">
                      {items.map((fx) => {
                        const isSelected =
                          selectedBrowserItem?.id === fx.id && selectedBrowserItem?.kind === 'fx';
                        return (
                        <div
                          key={fx.id}
                          draggable
                          data-testid={`fx-browser-item-${fx.id}`}
                          onClick={() =>
                            recordBrowserItemSelection(
                              { id: fx.id, name: fx.name, kind: 'fx', subtitle: fx.subtitle },
                              'select'
                            )
                          }
                          onDragStart={(e) => {
                            e.dataTransfer.setData(
                              'application/json',
                              JSON.stringify({
                                dragKind: 'masterFx',
                                effectId: fx.id,
                                name: fx.name,
                                openEqEditor: fx.id === 'parametric_eq',
                              })
                            );
                            e.dataTransfer.setData('text/plain', fx.name);
                            startBrowserDragGhost(e, `fx:${fx.id}`, fx.name, fx.accentColor, fx.subtitle);
                          }}
                          onDragEnd={stopBrowserDragGhost}
                          className={`p-1.5 rounded-[5px] liquid-glass-item flex items-center justify-between gap-1.5 cursor-grab active:cursor-grabbing ${
                            browserDragGhost?.id === `fx:${fx.id}` ? 'fl-drag-wiggle-soft opacity-75' : ''
                          } ${
                            isSelected
                              ? '!border-[var(--daw-accent)] shadow-[0_0_0_1px_var(--daw-accent-ring)] bg-[#193329]/55'
                              : ''
                          }`}
                          title={`Drag ${fx.name} onto any clip or track lane`}
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className="w-2 h-2 rounded-[2px] shrink-0"
                              style={{ backgroundColor: fx.accentColor }}
                            />
                            <div className="min-w-0">
                              <div className="text-[9px] font-semibold text-[#e6ece9] truncate">
                                {fx.name}
                              </div>
                              <div className="text-[7.5px] font-mono text-[#7a8b82] truncate">
                                {fx.subtitle}
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            data-testid={`add-fx-${fx.id}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              recordBrowserItemSelection(
                                { id: fx.id, name: fx.name, kind: 'fx', subtitle: fx.subtitle },
                                'add'
                              );
                              onAddMasterFxEffect?.(fx.id);
                            }}
                            className="px-1.5 py-0.5 rounded-[4px] bg-white/[0.06] hover:bg-[#284a40] border border-white/[0.08] text-[#9ec9b5] hover:text-white font-bold text-[8px] flex items-center gap-0.5 shrink-0 cursor-pointer liquid-glass-interactive"
                            title={`Insert ${fx.name} onto track FX Rack`}
                          >
                            <Plus className="w-2.5 h-2.5" />
                            <span>Add</span>
                          </button>
                        </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              {/* Section D: Track Modulators (LFO & Env Follower) */}
              <div className="p-2 rounded-[6px] liquid-glass-card space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[9px] font-bold text-[#e6ece9] tracking-wide">
                    D. Studio Modulators
                  </span>
                  <span className="text-[8px] font-mono text-[#7a8b82]">2</span>
                </div>
                <div className="space-y-1">
                  {([
                    { kind: 'lfo' as const, name: 'LFO Modulator', sub: 'BPM-Synced Multi-Shape LFO', color: '#38bdf8' },
                    { kind: 'env_follower' as const, name: 'Envelope Follower', sub: 'Audio-Driven Dynamic Mapper', color: '#f59e0b' },
                  ]).map((mod) => {
                    const isSelected =
                      selectedBrowserItem?.id === `mod_${mod.kind}` &&
                      selectedBrowserItem?.kind === 'modulator';
                    return (
                    <div
                      key={mod.kind}
                      draggable
                      data-testid={`fx-browser-item-mod-${mod.kind}`}
                      onClick={() =>
                        recordBrowserItemSelection(
                          { id: `mod_${mod.kind}`, name: mod.name, kind: 'modulator', subtitle: mod.sub },
                          'select'
                        )
                      }
                      onDragStart={(e) => {
                        e.dataTransfer.setData(
                          'application/json',
                          JSON.stringify({
                            dragKind: 'modulator',
                            modulatorKind: mod.kind,
                            name: mod.name,
                          })
                        );
                        e.dataTransfer.setData('text/plain', mod.name);
                        startBrowserDragGhost(e, `mod:${mod.kind}`, mod.name, mod.color, mod.sub);
                      }}
                      onDragEnd={stopBrowserDragGhost}
                      className={`p-1.5 rounded-[5px] liquid-glass-item flex items-center justify-between gap-1.5 cursor-grab active:cursor-grabbing ${
                        browserDragGhost?.id === `mod:${mod.kind}` ? 'fl-drag-wiggle-soft opacity-75' : ''
                      } ${
                        isSelected
                          ? '!border-[var(--daw-accent)] shadow-[0_0_0_1px_var(--daw-accent-ring)] bg-[#193329]/55'
                          : ''
                      }`}
                      title={`Drag ${mod.name} onto any track lane`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Activity className="w-3 h-3 shrink-0" style={{ color: mod.color }} />
                        <div className="min-w-0">
                          <div className="text-[9px] font-semibold text-[#e6ece9] truncate">{mod.name}</div>
                          <div className="text-[7.5px] font-mono text-[#7a8b82] truncate">{mod.sub}</div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          recordBrowserItemSelection(
                            { id: `mod_${mod.kind}`, name: mod.name, kind: 'modulator', subtitle: mod.sub },
                            'add'
                          );
                          onAddModulator?.(mod.kind);
                        }}
                        className="px-1.5 py-0.5 rounded-[4px] bg-white/[0.06] hover:bg-[#284a40] border border-white/[0.08] text-[#9ec9b5] hover:text-white font-bold text-[8px] flex items-center gap-0.5 cursor-pointer"
                      >
                        <Plus className="w-2.5 h-2.5" />
                        <span>Add</span>
                      </button>
                    </div>
                    );
                  })}
                </div>
              </div>

              {/* Section F: VST3 / CLAP Audio Effects (Draggable onto Clips, Tracks & Master) */}
              {(() => {
                const effectPlugins = [
                  ...nativePlugins.filter((p) => p.type === 'effect'),
                  ...MY_VST_PLUGINS.filter((p) => p.type === 'effect' && !nativePlugins.some((n) => n.id === p.id)),
                ];
                const fxFormats = ['ALL', ...Array.from(new Set(effectPlugins.map((p) => p.format))).sort()] as StudioBrowserPluginFormatFilter[];
                const fxVendors = Array.from(new Set(effectPlugins.map((p) => p.vendor || 'Unknown'))).sort((a, b) => a.localeCompare(b));
                const filteredFxVsts = effectPlugins.filter((vst) => {
                  if (fxVstFormatFilter !== 'ALL' && vst.format !== fxVstFormatFilter) return false;
                  if (fxVstDeveloperFilter !== 'ALL' && (vst.vendor || 'Unknown') !== fxVstDeveloperFilter) return false;
                  return true;
                });

                return (
              <div className="p-2 rounded-[6px] liquid-glass-card space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[9px] font-bold text-[#e6ece9] tracking-wide">
                    E. VST &amp; Pro Effects
                  </span>
                  <span className="text-[8px] font-mono text-[#7a8b82] tabular-nums">
                    {filteredFxVsts.length} / {effectPlugins.length}
                  </span>
                </div>

                {/* Format + Developer Filter Controls for FX VST Section */}
                <div className="flex flex-wrap items-center gap-1 text-[8px] font-mono">
                  <div className="flex items-center gap-0.5 bg-black/30 p-0.5 rounded-[5px] border border-white/[0.07]">
                    {fxFormats.map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        data-testid={`fx-vst-format-filter-${fmt.toLowerCase()}`}
                        onClick={() => setFxVstFormatFilter(fmt)}
                        className={`px-1.5 py-0.5 rounded-[3px] cursor-pointer whitespace-nowrap transition-colors ${
                          fxVstFormatFilter === fmt
                            ? 'bg-[#38bdf8]/20 text-[#9ee0fc] font-bold'
                            : 'text-[#8fa399] hover:text-white'
                        }`}
                      >
                        {fmt === 'ALL' ? 'All' : fmt}
                      </button>
                    ))}
                  </div>
                  <select
                    aria-label="Filter VST Effects by Developer"
                    data-testid="fx-vst-developer-filter"
                    value={fxVstDeveloperFilter}
                    onChange={(e) => setFxVstDeveloperFilter(e.target.value)}
                    className="flex-1 min-w-[96px] px-1.5 py-0.5 rounded-[5px] bg-[#0e1512] border border-white/[0.1] text-[8px] text-[#c5d6ce] focus:outline-none focus:border-[#38bdf8]/60 cursor-pointer"
                  >
                    <option value="ALL">All Developers</option>
                    {fxVendors.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  {filteredFxVsts.map((vst) => {
                    const isSelected =
                      selectedBrowserItem?.id === vst.id && selectedBrowserItem?.kind === 'vst';
                    return (
                    <div
                      key={vst.id}
                      draggable
                      data-testid={`fx-browser-item-vst-${vst.id}`}
                      onClick={() =>
                        recordBrowserItemSelection(
                          { id: vst.id, name: vst.name, kind: 'vst', subtitle: `${vst.format} • ${vst.vendor}` },
                          'select'
                        )
                      }
                      onDragStart={(e) => {
                        e.dataTransfer.setData(
                          'application/json',
                          JSON.stringify({
                            dragKind: 'vst',
                            pluginId: vst.id,
                            vstId: vst.id,
                            name: vst.name,
                          })
                        );
                        e.dataTransfer.setData('text/plain', vst.name);
                        startBrowserDragGhost(e, `fxvst:${vst.id}`, vst.name, vst.color, `${vst.format} · ${vst.vendor}`);
                      }}
                      onDragEnd={stopBrowserDragGhost}
                      className={`p-1.5 rounded-[5px] liquid-glass-item flex items-center justify-between gap-1.5 cursor-grab active:cursor-grabbing ${
                        browserDragGhost?.id === `fxvst:${vst.id}` ? 'fl-drag-wiggle-soft opacity-75' : ''
                      } ${
                        isSelected
                          ? '!border-[var(--daw-accent)] shadow-[0_0_0_1px_var(--daw-accent-ring)] bg-[#193329]/55'
                          : ''
                      }`}
                      title={`Drag ${vst.name} (${vst.format} • ${vst.vendor}) onto any Clip, Track, or Master`}
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-2 h-2 rounded-[2px] shrink-0"
                          style={{ backgroundColor: vst.color }}
                        />
                        <div className="min-w-0">
                          <div className="text-[9px] font-semibold text-[#e6ece9] truncate">
                            {vst.name}
                          </div>
                          <div className="text-[7.5px] font-mono text-[#7a8b82] truncate">
                            {vst.format} · {vst.vendor} · {vst.category}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          recordBrowserItemSelection(
                            { id: vst.id, name: vst.name, kind: 'vst', subtitle: `${vst.format} • ${vst.vendor}` },
                            'add'
                          );
                          onAddVstPlugin?.(vst.id);
                        }}
                        className="px-1.5 py-0.5 rounded-[4px] bg-white/[0.06] hover:bg-[#284a40] border border-white/[0.08] text-[#9ec9b5] hover:text-white font-bold text-[8px] flex items-center gap-0.5 cursor-pointer"
                      >
                        <Plus className="w-2.5 h-2.5" />
                        <span>Add</span>
                      </button>
                    </div>
                    );
                  })}
                  {filteredFxVsts.length === 0 && (
                    <div className="p-2 text-center text-[8px] font-mono text-[#7a8b82] border border-dashed border-white/[0.08] rounded">
                      No VST effects match this format &amp; developer filter.
                    </div>
                  )}
                </div>
              </div>
                );
              })()}
            </div>
          )}

          {/* TAB 2.75: PLUGINS (VST3 / VST2 / CLAP / AU — Native + Built-In) */}
          {libraryTab === 'plugins' && (() => {
            const bridge = NativeVstBridge.getInstance();
            const mergedMap = new Map<string, VstPluginDefinition>();
            for (const p of nativePlugins) mergedMap.set(p.id, p);
            for (const p of MY_VST_PLUGINS) {
              if (!mergedMap.has(p.id)) mergedMap.set(p.id, p);
            }
            const allPlugins = Array.from(mergedMap.values());
            const availableFormats = (['ALL', ...Array.from(new Set(['VST3', 'CLAP', 'VST2', 'AU', ...allPlugins.map((p) => p.format)]))] as StudioBrowserPluginFormatFilter[]);
            const developerCounts = new Map<string, number>();
            for (const p of allPlugins) {
              const dev = p.vendor?.trim() || 'Unknown Vendor';
              developerCounts.set(dev, (developerCounts.get(dev) || 0) + 1);
            }
            const availableDevelopers = Array.from(developerCounts.keys()).sort((a, b) => a.localeCompare(b));
            const favSet = new Set(pluginFavorites);
            const q = pluginSearchQuery.trim().toLowerCase();
            const filtered = allPlugins
              .filter((p) => {
                if (pluginFormatFilter !== 'ALL' && p.format !== pluginFormatFilter) return false;
                const dev = p.vendor?.trim() || 'Unknown Vendor';
                if (pluginDeveloperFilter !== 'ALL' && dev !== pluginDeveloperFilter) return false;
                if (pluginCategoryFilter !== 'all' && p.type !== pluginCategoryFilter) return false;
                if (q) {
                  const hay = `${p.name} ${p.vendor} ${p.category} ${p.format}`.toLowerCase();
                  if (!hay.includes(q)) return false;
                }
                return true;
              })
              .sort((a, b) => {
                const af = favSet.has(a.id) ? 0 : 1;
                const bf = favSet.has(b.id) ? 0 : 1;
                if (af !== bf) return af - bf;
                return a.name.localeCompare(b.name);
              });

            return (
              <div data-testid="plugins-browser-panel" className="space-y-2 liquid-tab-enter">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[8px] font-mono text-[#7fd2f7] uppercase font-bold">
                    My Plugins ({filtered.length})
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      data-testid="pick-plugin-file-btn"
                      onClick={async () => {
                        setPluginScanMessage('');
                        try {
                          const picked = await bridge.pickAndProbePluginFile();
                          if (picked.length > 0) {
                            registerVstDefinitions(picked);
                            setNativePlugins((prev) => {
                              const merged = [...prev];
                              for (const item of picked) {
                                if (!merged.some((x) => x.path === item.path && x.id === item.id)) {
                                  merged.push(item);
                                }
                              }
                              return merged;
                            });
                            onAddVstPlugin?.(picked[0].id);
                          }
                        } catch (err: any) {
                          setPluginScanMessage(String(err?.message || err || 'Failed to open plugin file'));
                        }
                      }}
                      className="py-1 px-2 rounded-[5px] bg-[#57d99f]/15 hover:bg-[#57d99f]/25 border border-[#57d99f]/35 text-[#8ee9bf] font-bold text-[8px] flex items-center gap-1 cursor-pointer"
                      title="Pick a .vst3 or .clap plugin directly from your drive and open it"
                    >
                      <FolderOpen className="w-2.5 h-2.5" />
                      <span>Open File...</span>
                    </button>
                    <button
                      type="button"
                      data-testid="scan-native-plugins-btn"
                      disabled={isScanningPlugins}
                      onClick={async () => {
                        setIsScanningPlugins(true);
                        setPluginScanMessage('');
                        try {
                          const idx = await bridge.fetchOrScanNativePlugins();
                          const onlyNative = idx.plugins.filter((p) => p.isNative);
                          registerVstDefinitions(onlyNative);
                          setNativePlugins(onlyNative);
                          setPluginScanMessage(
                            onlyNative.length > 0
                              ? `Found ${onlyNative.length} plugins on drive`
                              : 'No plugins found. Use Open File... or add a folder in Settings.'
                          );
                        } catch (err: any) {
                          setPluginScanMessage(String(err?.message || err || 'Scan failed'));
                        } finally {
                          setIsScanningPlugins(false);
                        }
                      }}
                      className="py-1 px-2 rounded-[5px] bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/30 text-[#9bc6f2] font-bold text-[8px] flex items-center gap-1 cursor-pointer"
                      title="Scan OS CLAP & VST3 directories in isolated subprocess"
                    >
                      <RefreshCw className={`w-2.5 h-2.5 ${isScanningPlugins ? 'animate-spin' : ''}`} />
                      <span>{isScanningPlugins ? 'Scanning...' : 'Scan'}</span>
                    </button>
                  </div>
                </div>
                {pluginScanMessage && (
                  <div className="text-[8px] font-mono text-[#9ec9b5] px-1.5 py-1 rounded bg-white/[0.04] border border-white/[0.06]">
                    {pluginScanMessage}
                  </div>
                )}

                {/* Instant Search */}
                <div className="relative">
                  <Search className="w-3 h-3 text-[#7a8b82] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={pluginSearchQuery}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPluginSearchQuery(val);
                      scheduleSearchHistoryCommit({
                        pluginSearchQuery: val,
                        selectedItem: null,
                      });
                    }}
                    placeholder="Filter CLAP / VST3 plugins..."
                    data-testid="plugins-search-input"
                    className="w-full pl-6 pr-6 py-1 rounded-[5px] bg-[#0e1512] border border-white/[0.08] text-[9.5px] text-white placeholder-[#6f8077] focus:outline-none focus:border-[#38bdf8]/60"
                  />
                  {pluginSearchQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setPluginSearchQuery('');
                        commitBrowserHistory('search', {
                          pluginSearchQuery: '',
                          selectedItem: null,
                        });
                      }}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[#7a8b82] hover:text-white cursor-pointer"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  )}
                </div>

                {/* Format Filter Segmented Bar (All, VST3, CLAP, VST2, AU) & Category Filter */}
                <div className="space-y-1.5 text-[8px] font-mono">
                  <div className="flex flex-wrap items-center gap-1">
                    <div className="flex flex-wrap items-center gap-0.5 bg-black/30 p-0.5 rounded-[5px] border border-white/[0.08]">
                      {availableFormats.map((fmt) => (
                        <button
                          key={fmt}
                          type="button"
                          data-testid={`plugin-format-pill-${fmt.toLowerCase()}`}
                          onClick={() => {
                            setPluginFormatFilter(fmt);
                            commitBrowserHistory('filter', { pluginFormatFilter: fmt });
                          }}
                          className={`px-2 py-0.5 rounded-[4px] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                            pluginFormatFilter === fmt
                              ? 'bg-[#38bdf8]/20 text-[#9ee0fc] font-bold'
                              : 'text-[#8fa399] hover:text-white'
                          }`}
                        >
                          {fmt === 'ALL' ? 'All Formats' : fmt}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Developer Filter Dropdown + Category Segmented Switch */}
                  <div className="flex items-center gap-1">
                    <select
                      aria-label="Filter plugins by developer"
                      data-testid="plugin-developer-filter"
                      value={pluginDeveloperFilter}
                      onChange={(e) => {
                        const dev = e.target.value;
                        setPluginDeveloperFilter(dev);
                        commitBrowserHistory('filter', { pluginDeveloperFilter: dev });
                      }}
                      className="flex-1 min-w-0 px-1.5 py-1 rounded-[5px] bg-[#0e1512] border border-white/[0.1] text-[8.5px] text-[#d6e4dd] focus:outline-none focus:border-[#38bdf8]/60 cursor-pointer"
                    >
                      <option value="ALL">All Developers ({allPlugins.length})</option>
                      {availableDevelopers.map((dev) => (
                        <option key={dev} value={dev}>
                          {dev} ({developerCounts.get(dev) || 0})
                        </option>
                      ))}
                    </select>

                    <div className="flex items-center gap-0.5 bg-black/30 p-0.5 rounded-[5px] border border-white/[0.08] shrink-0">
                      {([
                        { id: 'all', label: 'All' },
                        { id: 'instrument', label: 'Inst' },
                        { id: 'effect', label: 'FX' },
                      ] as const).map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          data-testid={`plugin-category-pill-${cat.id}`}
                          onClick={() => {
                            setPluginCategoryFilter(cat.id);
                            commitBrowserHistory('filter', { pluginCategoryFilter: cat.id });
                          }}
                          className={`px-1.5 py-0.5 rounded-[4px] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                            pluginCategoryFilter === cat.id
                              ? 'bg-[#57d99f]/20 text-[#a5f0ce] font-bold'
                              : 'text-[#8fa399] hover:text-white'
                          }`}
                        >
                          {cat.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Discovered & Built-in Plugins List */}
                <div className="space-y-1">
                  {filtered.map((plugin) => {
                    const isFav = favSet.has(plugin.id);
                    const isSelected =
                      selectedBrowserItem?.id === plugin.id && selectedBrowserItem?.kind === 'plugin';
                    return (
                      <div
                        key={plugin.id}
                        draggable
                        data-testid={`plugin-browser-item-${plugin.id}`}
                        onClick={() =>
                          recordBrowserItemSelection(
                            {
                              id: plugin.id,
                              name: plugin.name,
                              kind: 'plugin',
                              subtitle: `${plugin.format} • ${plugin.vendor}`,
                            },
                            'select'
                          )
                        }
                        onDoubleClick={() => {
                          recordBrowserItemSelection(
                            {
                              id: plugin.id,
                              name: plugin.name,
                              kind: 'plugin',
                              subtitle: `${plugin.format} • ${plugin.vendor}`,
                            },
                            'add'
                          );
                          onAddVstPlugin?.(plugin.id);
                        }}
                        onDragStart={(e) => {
                          e.dataTransfer.setData(
                            'application/json',
                            JSON.stringify({
                              dragKind: 'vst',
                              pluginId: plugin.id,
                              vstId: plugin.id,
                              pluginType: plugin.type,
                              format: plugin.format,
                              name: plugin.name,
                            })
                          );
                          e.dataTransfer.setData('text/plain', plugin.name);
                          startBrowserDragGhost(e, `plugin:${plugin.id}`, plugin.name, plugin.color, `${plugin.format} • ${plugin.vendor}`);
                        }}
                        onDragEnd={stopBrowserDragGhost}
                        className={`p-1.5 rounded-[5px] liquid-glass-item flex items-center justify-between gap-1.5 cursor-grab active:cursor-grabbing group ${
                          browserDragGhost?.id === `plugin:${plugin.id}` ? 'fl-drag-wiggle-soft opacity-75' : ''
                        } ${
                          isSelected
                            ? '!border-[var(--daw-accent)] shadow-[0_0_0_1px_var(--daw-accent-ring)] bg-[#193329]/55'
                            : ''
                        }`}
                        title={`Double-click or drag ${plugin.name} (${plugin.format} ${plugin.type}) onto Timeline or Track`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setPluginFavorites(bridge.toggleFavoritePlugin(plugin.id));
                            }}
                            className={`p-0.5 rounded cursor-pointer ${
                              isFav ? 'text-amber-400' : 'text-[#5b6b63] hover:text-amber-300'
                            }`}
                            title={isFav ? 'Unpin favorite' : 'Pin as favorite'}
                          >
                            <Star className={`w-2.5 h-2.5 ${isFav ? 'fill-amber-400' : ''}`} />
                          </button>
                          <span
                            className="w-2 h-2 rounded-[2px] shrink-0"
                            style={{ backgroundColor: plugin.color }}
                          />
                          <div className="min-w-0">
                            <div className="text-[9px] font-semibold text-[#e6ece9] truncate">
                              {plugin.name}
                            </div>
                            <div className="text-[7.5px] font-mono text-[#7a8b82] truncate">
                              <span className={plugin.format === 'CLAP' ? 'text-sky-300' : 'text-violet-300'}>
                                {plugin.format}
                              </span>{' '}
                              • {plugin.type === 'instrument' ? 'Instrument' : 'Effect'} • {plugin.vendor}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            recordBrowserItemSelection(
                              {
                                id: plugin.id,
                                name: plugin.name,
                                kind: 'plugin',
                                subtitle: `${plugin.format} • ${plugin.vendor}`,
                              },
                              'add'
                            );
                            onAddVstPlugin?.(plugin.id);
                          }}
                          className="px-1.5 py-0.5 rounded-[4px] bg-white/[0.06] hover:bg-[#284a40] border border-white/[0.08] text-[#9ec9b5] hover:text-white font-bold text-[8px] flex items-center gap-0.5 cursor-pointer shrink-0"
                        >
                          <Plus className="w-2.5 h-2.5" />
                          <span>Load</span>
                        </button>
                      </div>
                    );
                  })}
                  {filtered.length === 0 && (
                    <div className="p-3 text-center text-[9px] font-mono text-[#7a8b82] border border-dashed border-white/[0.08] rounded">
                      No plugins match current filters. Click Scan Plugins to discover CLAP/VST3 binaries.
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

          {/* TAB 3: PERMANENT USER CUSTOM SAMPLE LIBRARY */}
          {libraryTab === 'mylibrary' && (
            <div className="space-y-2 liquid-tab-enter">
              <div className="flex items-center justify-between">
                <span className="text-[8px] font-mono text-[#90bce8] uppercase font-bold">
                  Permanent Samples ({userSamples.length})
                </span>
                <button
                  onClick={() => userSampleInputRef.current?.click()}
                  disabled={isUploadingUserSample}
                  className="py-1 px-2 rounded-[5px] bg-sky-500/12 hover:bg-sky-500/20 border border-sky-400/25 text-[#9bc6f2] font-bold text-[8.5px] flex items-center gap-1 liquid-glass-interactive cursor-pointer"
                  title="Upload audio file to save permanently for all future projects"
                >
                  <Plus className="w-2.5 h-2.5" />
                  <span>{isUploadingUserSample ? 'Importing...' : 'Add Sample'}</span>
                </button>
              </div>

              <input
                ref={userSampleInputRef}
                type="file"
                accept="audio/*,.wav,.mp3,.ogg,.flac,.m4a"
                className="hidden"
                onChange={handleUploadUserCustomSample}
              />

              {uploadErrorMessage && (
                <div className="p-2 rounded-[5px] bg-red-950/50 border border-red-500/40 text-red-200 text-[8.5px] flex items-center justify-between gap-1">
                  <span className="truncate">{uploadErrorMessage}</span>
                  <button
                    type="button"
                    onClick={() => setUploadErrorMessage(null)}
                    className="text-red-300 hover:text-white text-[9px] font-bold px-1 cursor-pointer"
                  >
                    ×
                  </button>
                </div>
              )}

              {userSamples.length === 0 ? (
                <div className="p-3 liquid-glass-card border-dashed rounded-[6px] text-center text-[#7e8f86] text-[8.5px] space-y-1">
                  <div>No custom samples uploaded yet.</div>
                  <div className="text-[#8fc8af]">Upload unlimited-length tracks, loops, stems, or vocals — persisted permanently!</div>
                </div>
              ) : (
                <div className="space-y-1 pr-0.5">
                  {userSamples.map((smp) => {
                    const isAuditioning = auditioningSampleId === smp.id;
                    const isSelected =
                      selectedBrowserItem?.id === smp.id &&
                      selectedBrowserItem?.kind === 'user_sample';
                    return (
                      <div
                        key={smp.id}
                        draggable
                        onClick={() =>
                          recordBrowserItemSelection(
                            {
                              id: smp.id,
                              name: smp.name,
                              kind: 'user_sample',
                              subtitle: smp.fileSizeFormatted,
                            },
                            'select'
                          )
                        }
                        onMouseEnter={() => scheduleHoverPreviewUserSample(smp)}
                        onMouseLeave={() => cancelHoverPreview(smp.id)}
                        onDragStart={(e) => {
                          e.dataTransfer.setData(
                            'application/json',
                            JSON.stringify({
                              dragKind: 'userSample',
                              id: smp.id,
                              bufferId: smp.bufferId,
                              dataUrl: smp.dataUrl,
                              name: smp.name,
                              durationSeconds: smp.durationSeconds,
                              peaks: smp.peaks,
                              category: 'User Custom',
                            })
                          );
                          e.dataTransfer.setData('text/plain', smp.name);
                          startBrowserDragGhost(e, `user:${smp.id}`, smp.name, '#38bdf8', smp.fileSizeFormatted);
                        }}
                        onDragEnd={stopBrowserDragGhost}
                        className={`p-1.5 rounded-[5px] liquid-glass-item flex items-center justify-between group cursor-grab ${
                          browserDragGhost?.id === `user:${smp.id}` ? 'fl-drag-wiggle-soft opacity-75' : ''
                        } ${
                          isSelected
                            ? '!border-[var(--daw-accent)] shadow-[0_0_0_1px_var(--daw-accent-ring)] bg-[#193329]/55'
                            : ''
                        }`}
                        title={`Drag ${smp.name} onto any timeline track`}
                      >
                        <div className="flex items-center gap-1.5 truncate">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleToggleAuditionUserSample(smp);
                            }}
                            className={`w-5 h-5 rounded-[4px] flex items-center justify-center liquid-glass-interactive shrink-0 ${
                              isAuditioning
                                ? 'bg-sky-500/30 border border-sky-400/50 text-sky-100'
                                : 'bg-white/[0.04] border border-white/[0.06] text-[#83968c] group-hover:text-sky-200'
                            }`}
                            title={isAuditioning ? 'Stop audition' : 'Audition sample'}
                          >
                            {isAuditioning ? <Square className="w-2.5 h-2.5" /> : <Play className="w-2.5 h-2.5" />}
                          </button>
                          <div className="truncate">
                            <div className="text-[9px] font-semibold text-[#e6ece9] group-hover:text-white truncate">
                              {smp.name}
                            </div>
                            <div className="text-[7.5px] font-mono text-[#6c7d74] truncate tabular-nums">
                              {formatSampleDuration(smp.durationSeconds)} • {smp.fileSizeFormatted}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              recordBrowserItemSelection(
                                {
                                  id: smp.id,
                                  name: smp.name,
                                  kind: 'user_sample',
                                  subtitle: smp.fileSizeFormatted,
                                },
                                'add'
                              );
                              onAddUserSampleTrack?.(smp);
                            }}
                            className="px-1.5 py-0.5 rounded-[4px] bg-sky-500/12 hover:bg-sky-500/24 border border-sky-400/25 text-[#9bc6f2] font-semibold text-[8px] flex items-center gap-0.5 liquid-glass-interactive cursor-pointer"
                            title="Add to song as audio track"
                          >
                            <Plus className="w-2.5 h-2.5" />
                            <span>Track</span>
                          </button>
                          <button
                            onClick={(e) => handleDeleteUserSample(smp.id, e)}
                            className="p-1 rounded-[4px] text-[#6c7d74] hover:text-red-300 hover:bg-red-950/35 liquid-glass-interactive cursor-pointer"
                            title="Delete sample from library"
                          >
                            <Trash2 className="w-2.5 h-2.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
            </>
          )}
        </div>

        {/* -------------------- SELECTED TRACK INSPECTOR & 10+ QUICK SOUND KNOBS -------------------- */}
        {selectedTrack ? (
          <div className="space-y-2.5 pt-2 border-t border-white/[0.08]">
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase font-bold text-[#7c8e84] tracking-wider">
                Selected Track
              </span>
              <button
                onClick={() => onDeleteSelectedTrack(selectedTrack.id)}
                className="flex items-center gap-1 text-[9px] text-red-400 hover:text-red-300 liquid-glass-interactive p-1 rounded-[4px] hover:bg-red-950/40 cursor-pointer"
                title="Delete this track"
              >
                <Trash2 className="w-3 h-3" />
                <span>Delete Track</span>
              </button>
            </div>

            {/* Track Name, Symbol & Type */}
            {(() => {
              const selTokens = deriveTrackVisualTokens(selectedTrack.color, true);
              const selSymbol = resolveTrackSymbolId(selectedTrack);
              return (
                <div className="p-2 rounded-[6px] liquid-glass-card space-y-1">
                  <div className="flex items-center gap-2">
                    <span
                      data-testid="selected-track-logo-badge"
                      className="w-7 h-7 rounded-[5px] border shrink-0 flex items-center justify-center shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]"
                      style={{
                        backgroundColor: selTokens.badgeFill,
                        borderColor: selTokens.badgeBorder,
                        color: selTokens.badgeIconColor,
                      }}
                    >
                      <InstrumentSymbolIcon symbolId={selSymbol} className="w-4 h-4" />
                    </span>
                    <input
                      type="text"
                      value={selectedTrack.name}
                      onChange={(e) =>
                        onUpdateTrack(selectedTrack.id, { name: e.target.value })
                      }
                      className="font-bold text-xs text-[#e6ece9] bg-transparent focus:outline-none w-full border-b border-transparent focus:border-[#88bba3]"
                    />
                  </div>
                  <div className="flex items-center justify-between text-[8px] font-mono text-[#7a8b82]">
                    <span className="uppercase">{selectedTrack.type} Track</span>
                    <span className={selectedTrack.instrumentType === 'empty' || selectedTrack.instrumentType === 'none' ? 'text-amber-300/90 font-bold' : 'text-[#9ec9b5]'}>
                      {selectedTrack.instrumentType === 'empty' || selectedTrack.instrumentType === 'none'
                        ? 'Empty (Notes Only • Drop Instrument)'
                        : (selectedTrack.instrumentType || 'synth')}
                    </span>
                  </div>
                </div>
              );
            })()}

            {/* APPLIED FX LIST FOR SELECTED TRACK (Click any item to inspect in bottom FX Strip) */}
            {(() => {
              const appliedCards = flattenTrackFxCards(selectedTrack.masterFxChain);
              return (
                <div
                  data-testid="selected-track-applied-fx"
                  className="p-2 rounded-[6px] liquid-glass-card space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[9.5px] uppercase font-bold text-[#a4d4bc] tracking-wider">
                      Applied FX
                    </span>
                    <span className="text-[8px] font-mono text-[#7a8b82] tabular-nums">
                      {appliedCards.length} active
                    </span>
                  </div>

                  {appliedCards.length === 0 ? (
                    <div className="text-[8.5px] font-mono text-[#6c7d74] py-1">
                      Drop any FX onto a clip or track lane to apply it here.
                    </div>
                  ) : (
                    <div className="space-y-1">
                      {appliedCards.map(({ card, rackName }) => {
                        const catalog = getMasterFxCatalogItem(card.effectId);
                        const params = getCardActiveParams(card);
                        const mixVal = Math.round(Number(params.mixPct ?? 100));
                        return (
                          <div
                            key={card.instanceId}
                            role="button"
                            tabIndex={0}
                            data-testid={`selected-track-fx-item-${card.effectId}`}
                            onClick={() => onInspectTrackFx?.(selectedTrack.id, card.instanceId)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                onInspectTrackFx?.(selectedTrack.id, card.instanceId);
                              }
                            }}
                            className={`px-1.5 py-1 rounded-[5px] liquid-glass-item flex items-center justify-between gap-1.5 cursor-pointer ${
                              card.enabled ? '' : 'opacity-60'
                            }`}
                            title="Click to open and inspect this effect in the bottom FX Strip"
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className="w-2 h-2 rounded-[2px] shrink-0"
                                style={{ backgroundColor: catalog.accentColor }}
                              />
                              <div className="min-w-0">
                                <div className="text-[9.5px] font-semibold text-[#e6ece9] truncate">
                                  {catalog.name}
                                </div>
                                <div className="text-[7.5px] font-mono text-[#7a8b82] truncate">
                                  {rackName ? `${rackName} · ` : ''}Mix {mixVal}%
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onUpdateTrack(selectedTrack.id, {
                                    masterFxChain: toggleFxCardBypassInChain(
                                      selectedTrack.masterFxChain || [],
                                      card.instanceId
                                    ),
                                  });
                                }}
                                className={`w-5 h-5 rounded-[4px] flex items-center justify-center border liquid-glass-interactive cursor-pointer ${
                                  card.enabled
                                    ? 'bg-[#284a40] border-white/[0.16] text-[#cfe8dc]'
                                    : 'bg-white/[0.04] border-white/[0.07] text-[#6a7a72]'
                                }`}
                                title={card.enabled ? 'Bypass effect' : 'Enable effect'}
                              >
                                <Power className="w-2.5 h-2.5" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onUpdateTrack(selectedTrack.id, {
                                    masterFxChain: removeFxCardInChain(
                                      selectedTrack.masterFxChain || [],
                                      card.instanceId
                                    ),
                                  });
                                }}
                                className="w-5 h-5 rounded-[4px] flex items-center justify-center border border-white/[0.07] bg-white/[0.04] text-[#7a8b82] hover:text-red-400 hover:border-red-500/40 liquid-glass-interactive cursor-pointer"
                                title="Remove effect"
                              >
                                <Trash2 className="w-2.5 h-2.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* 18 DIRECT SOUND SHAPING ROTARY KNOBS (REAL-TIME DSP + ABLETON LIVE AUTOMATION FOCUS) */}
            <div
              className="space-y-1.5 pt-1"
              data-testid="sound-knobs-section"
              onMouseEnter={() => onKnobAreaHoverChange?.(true)}
              onMouseLeave={() => onKnobAreaHoverChange?.(false)}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] uppercase font-bold text-[#9ec9b5] tracking-wider block">
                  Sound Knobs (18)
                </span>
                <span className="text-[8px] font-mono text-[#8fb8a4] flex items-center gap-1 font-semibold truncate">
                  {focusedAutomationParam?.trackId === selectedTrack.id
                    ? `Auto: ${focusedAutomationParam.paramId.replace(/^(fx:|track:)/, '')}`
                    : 'Live FX + Auto'}
                </span>
              </div>

              {(() => {
                const getKnobLabel = (key: string, fallback: string) =>
                  selectedTrack.customKnobLabels?.[key] || fallback;
                const handleRenameKnob = (key: string, nextLabel: string) => {
                  onUpdateTrack(selectedTrack.id, {
                    customKnobLabels: {
                      ...(selectedTrack.customKnobLabels || {}),
                      [key]: nextLabel,
                    },
                  });
                };
                const laneSet = new Set((selectedTrack.automationLanes || []).map((l) => l.paramId));
                const isKnobAutoActive = (paramId: string) =>
                  focusedAutomationParam?.trackId === selectedTrack.id &&
                  focusedAutomationParam?.paramId === paramId;
                const bindKnobAuto = (paramId: string, currentVal: number) => ({
                  modTrackId: selectedTrack.id,
                  modTargetKey: paramId,
                  hasAutomationLane: laneSet.has(paramId),
                  isAutomationActive: isKnobAutoActive(paramId),
                  onInteractStart: () => onFocusTrackKnobAutomation?.(selectedTrack.id, paramId, currentVal),
                  onInteractEnd: () => onEndTrackKnobAutomation?.(selectedTrack.id, paramId),
                });

                return (
                  <div className="grid grid-cols-3 gap-x-1.5 gap-y-2.5 p-2 rounded-[6px] liquid-glass-card">
                    {/* 1. CUTOFF */}
                    <RotaryKnob
                      testId="knob-cutoff"
                      label={getKnobLabel('filterCutoff', 'CUTOFF')}
                      labelEditable
                      onRenameLabel={(next) => handleRenameKnob('filterCutoff', next)}
                      value={selectedTrack.fx.filterCutoff}
                      min={100}
                      max={18000}
                      step={100}
                      defaultValue={16000}
                      size={28}
                      color="#57d99f"
                      formatValue={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${v}Hz`)}
                      {...bindKnobAuto('fx:filterCutoff', selectedTrack.fx.filterCutoff)}
                      onChange={(v) =>
                        onUpdateTrack(selectedTrack.id, {
                          fx: { ...selectedTrack.fx, filterCutoff: v },
                        })
                      }
                    />

                    {/* 2. RESONANCE */}
                    <RotaryKnob
                      testId="knob-reso"
                      label={getKnobLabel('resonance', 'RESO')}
                      labelEditable
                      onRenameLabel={(next) => handleRenameKnob('resonance', next)}
                      value={selectedTrack.fx.resonance ?? 1}
                      min={0.1}
                      max={12}
                      step={0.1}
                      defaultValue={1}
                      size={28}
                      color="#4ade80"
                      formatValue={(v) => `Q${v.toFixed(1)}`}
                      {...bindKnobAuto('fx:resonance', selectedTrack.fx.resonance ?? 1)}
                      onChange={(v) =>
                        onUpdateTrack(selectedTrack.id, {
                          fx: { ...selectedTrack.fx, resonance: v },
                        })
                      }
                    />

                    {/* 3. HIGHPASS */}
                    <RotaryKnob
                      testId="knob-hpf"
                      label={getKnobLabel('highpassHz', 'HPF')}
                      labelEditable
                      onRenameLabel={(next) => handleRenameKnob('highpassHz', next)}
                      value={selectedTrack.fx.highpassHz ?? 20}
                      min={20}
                      max={2500}
                      step={10}
                      defaultValue={20}
                      size={28}
                      color="#6ee7b7"
                      formatValue={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}Hz`)}
                      {...bindKnobAuto('fx:highpassHz', selectedTrack.fx.highpassHz ?? 20)}
                      onChange={(v) =>
                        onUpdateTrack(selectedTrack.id, {
                          fx: { ...selectedTrack.fx, highpassHz: v },
                        })
                      }
                    />

                    {/* 4. LOW SHELF EQ */}
                    <RotaryKnob
                      testId="knob-low-eq"
                      label={getKnobLabel('lowShelfGainDb', 'LOW EQ')}
                      labelEditable
                      onRenameLabel={(next) => handleRenameKnob('lowShelfGainDb', next)}
                      value={selectedTrack.fx.lowShelfGainDb ?? 0}
                      min={-12}
                      max={12}
                      step={0.5}
                      defaultValue={0}
                      size={28}
                      color="#9be28f"
                      formatValue={(v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}dB`}
                      {...bindKnobAuto('fx:lowShelfGainDb', selectedTrack.fx.lowShelfGainDb ?? 0)}
                      onChange={(v) =>
                        onUpdateTrack(selectedTrack.id, {
                          fx: { ...selectedTrack.fx, lowShelfGainDb: v },
                        })
                      }
                    />

                    {/* 5. HIGH SHELF EQ */}
                    <RotaryKnob
                      testId="knob-high-eq"
                      label={getKnobLabel('highShelfGainDb', 'HIGH EQ')}
                      labelEditable
                      onRenameLabel={(next) => handleRenameKnob('highShelfGainDb', next)}
                      value={selectedTrack.fx.highShelfGainDb ?? 0}
                      min={-12}
                      max={12}
                      step={0.5}
                      defaultValue={0}
                      size={28}
                      color="#34d399"
                      formatValue={(v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}dB`}
                      {...bindKnobAuto('fx:highShelfGainDb', selectedTrack.fx.highShelfGainDb ?? 0)}
                      onChange={(v) =>
                        onUpdateTrack(selectedTrack.id, {
                          fx: { ...selectedTrack.fx, highShelfGainDb: v },
                        })
                      }
                    />

                    {/* 6. REVERB */}
                    <RotaryKnob
                      testId="knob-reverb"
                      label={getKnobLabel('reverbMix', 'REVERB')}
                      labelEditable
                      onRenameLabel={(next) => handleRenameKnob('reverbMix', next)}
                      value={selectedTrack.fx.reverbMix}
                      min={0}
                      max={1}
                      step={0.01}
                      defaultValue={0.2}
                      size={28}
                      color="#9be28f"
                      formatValue={(v) => `${Math.round(v * 100)}%`}
                      {...bindKnobAuto('fx:reverbMix', selectedTrack.fx.reverbMix)}
                      onChange={(v) =>
                        onUpdateTrack(selectedTrack.id, {
                          fx: { ...selectedTrack.fx, reverbMix: v },
                        })
                      }
                    />

                    {/* 7. DELAY MIX */}
                    <RotaryKnob
                      testId="knob-delay"
                      label={getKnobLabel('delayMix', 'DELAY')}
                      labelEditable
                      onRenameLabel={(next) => handleRenameKnob('delayMix', next)}
                      value={selectedTrack.fx.delayMix ?? 0}
                      min={0}
                      max={1}
                      step={0.01}
                      defaultValue={0}
                      size={28}
                      color="#38bdf8"
                      formatValue={(v) => `${Math.round(v * 100)}%`}
                      {...bindKnobAuto('fx:delayMix', selectedTrack.fx.delayMix ?? 0)}
                      onChange={(v) =>
                        onUpdateTrack(selectedTrack.id, {
                          fx: { ...selectedTrack.fx, delayMix: v },
                        })
                      }
                    />

                    {/* 8. DELAY TIME */}
                    <RotaryKnob
                      testId="knob-delay-time"
                      label={getKnobLabel('delayTime', 'DLY TIME')}
                      labelEditable
                      onRenameLabel={(next) => handleRenameKnob('delayTime', next)}
                      value={selectedTrack.fx.delayTime ?? 0.32}
                      min={0.05}
                      max={1.0}
                      step={0.01}
                      defaultValue={0.32}
                      size={28}
                      color="#60a5fa"
                      formatValue={(v) => `${Math.round(v * 1000)}ms`}
                      {...bindKnobAuto('fx:delayTime', selectedTrack.fx.delayTime ?? 0.32)}
                      onChange={(v) =>
                        onUpdateTrack(selectedTrack.id, {
                          fx: { ...selectedTrack.fx, delayTime: v },
                        })
                      }
                    />

                    {/* 9. DELAY FEEDBACK */}
                    <RotaryKnob
                      testId="knob-delay-feedback"
                      label={getKnobLabel('delayFeedback', 'ECHO FB')}
                      labelEditable
                      onRenameLabel={(next) => handleRenameKnob('delayFeedback', next)}
                      value={selectedTrack.fx.delayFeedback ?? 0.35}
                      min={0}
                      max={0.85}
                      step={0.01}
                      defaultValue={0.35}
                      size={28}
                      color="#818cf8"
                      formatValue={(v) => `${Math.round(v * 100)}%`}
                      {...bindKnobAuto('fx:delayFeedback', selectedTrack.fx.delayFeedback ?? 0.35)}
                      onChange={(v) =>
                        onUpdateTrack(selectedTrack.id, {
                          fx: { ...selectedTrack.fx, delayFeedback: v },
                        })
                      }
                    />

                    {/* 10. DRIVE / SATURATION */}
                    <RotaryKnob
                      testId="knob-drive"
                      label={getKnobLabel('drive', 'DRIVE')}
                      labelEditable
                      onRenameLabel={(next) => handleRenameKnob('drive', next)}
                      value={selectedTrack.fx.drive ?? 0}
                      min={0}
                      max={1}
                      step={0.02}
                      defaultValue={0}
                      size={28}
                      color="#fb923c"
                      formatValue={(v) => `${Math.round(v * 100)}%`}
                      {...bindKnobAuto('fx:drive', selectedTrack.fx.drive ?? 0)}
                      onChange={(v) =>
                        onUpdateTrack(selectedTrack.id, {
                          fx: { ...selectedTrack.fx, drive: v },
                        })
                      }
                    />

                    {/* 11. PUNCH / COMPRESSION */}
                    <RotaryKnob
                      testId="knob-punch"
                      label={getKnobLabel('compression', 'PUNCH')}
                      labelEditable
                      onRenameLabel={(next) => handleRenameKnob('compression', next)}
                      value={selectedTrack.fx.compression ?? 0}
                      min={0}
                      max={1}
                      step={0.02}
                      defaultValue={0}
                      size={28}
                      color="#f43f5e"
                      formatValue={(v) => `${Math.round(v * 100)}%`}
                      {...bindKnobAuto('fx:compression', selectedTrack.fx.compression ?? 0)}
                      onChange={(v) =>
                        onUpdateTrack(selectedTrack.id, {
                          fx: { ...selectedTrack.fx, compression: v },
                        })
                      }
                    />

                    {/* 12. WIDTH */}
                    <RotaryKnob
                      testId="knob-width"
                      label={getKnobLabel('chorus', 'WIDTH')}
                      labelEditable
                      onRenameLabel={(next) => handleRenameKnob('chorus', next)}
                      value={selectedTrack.fx.chorus ?? 0}
                      min={0}
                      max={1}
                      step={0.02}
                      defaultValue={0}
                      size={28}
                      color="#2dd4bf"
                      formatValue={(v) => `${Math.round(v * 100)}%`}
                      {...bindKnobAuto('fx:chorus', selectedTrack.fx.chorus ?? 0)}
                      onChange={(v) =>
                        onUpdateTrack(selectedTrack.id, {
                          fx: { ...selectedTrack.fx, chorus: v },
                        })
                      }
                    />

                    {/* 13. ATTACK */}
                    <RotaryKnob
                      testId="knob-attack"
                      label={getKnobLabel('attack', 'ATTACK')}
                      labelEditable
                      onRenameLabel={(next) => handleRenameKnob('attack', next)}
                      value={selectedTrack.attack || 0.01}
                      min={0.001}
                      max={1.5}
                      step={0.005}
                      defaultValue={0.01}
                      size={28}
                      color="#e879f9"
                      formatValue={(v) => (v < 0.1 ? `${Math.round(v * 1000)}ms` : `${v.toFixed(2)}s`)}
                      {...bindKnobAuto('fx:attack', selectedTrack.attack || 0.01)}
                      onChange={(v) =>
                        onUpdateTrack(selectedTrack.id, {
                          attack: v,
                          fx: { ...selectedTrack.fx, attack: v },
                        })
                      }
                    />

                    {/* 14. RELEASE */}
                    <RotaryKnob
                      testId="knob-release"
                      label={getKnobLabel('release', 'RELEASE')}
                      labelEditable
                      onRenameLabel={(next) => handleRenameKnob('release', next)}
                      value={selectedTrack.release || 0.35}
                      min={0.02}
                      max={3.0}
                      step={0.02}
                      defaultValue={0.35}
                      size={28}
                      color="#c084fc"
                      formatValue={(v) => `${v.toFixed(2)}s`}
                      {...bindKnobAuto('fx:release', selectedTrack.release || 0.35)}
                      onChange={(v) =>
                        onUpdateTrack(selectedTrack.id, {
                          release: v,
                          fx: { ...selectedTrack.fx, release: v },
                        })
                      }
                    />

                    {/* 15. PITCH */}
                    <RotaryKnob
                      testId="knob-pitch"
                      label={getKnobLabel('pitchSemitones', 'PITCH')}
                      labelEditable
                      onRenameLabel={(next) => handleRenameKnob('pitchSemitones', next)}
                      value={selectedTrack.fx.pitchSemitones ?? 0}
                      min={-24}
                      max={24}
                      step={1}
                      defaultValue={0}
                      size={28}
                      color="#c0a9cc"
                      formatValue={(v) => (v > 0 ? `+${v}st` : `${v}st`)}
                      {...bindKnobAuto('fx:pitchSemitones', selectedTrack.fx.pitchSemitones ?? 0)}
                      onChange={(v) =>
                        onUpdateTrack(selectedTrack.id, {
                          fx: { ...selectedTrack.fx, pitchSemitones: v },
                        })
                      }
                    />

                    {/* 16. DETUNE (FINE CENTS) */}
                    <RotaryKnob
                      testId="knob-detune"
                      label={getKnobLabel('fineTuneCents', 'DETUNE')}
                      labelEditable
                      onRenameLabel={(next) => handleRenameKnob('fineTuneCents', next)}
                      value={selectedTrack.fx.fineTuneCents ?? 0}
                      min={-100}
                      max={100}
                      step={1}
                      defaultValue={0}
                      size={28}
                      color="#a78bfa"
                      formatValue={(v) => `${v > 0 ? '+' : ''}${Math.round(v)}ct`}
                      {...bindKnobAuto('fx:fineTuneCents', selectedTrack.fx.fineTuneCents ?? 0)}
                      onChange={(v) =>
                        onUpdateTrack(selectedTrack.id, {
                          fx: { ...selectedTrack.fx, fineTuneCents: v },
                        })
                      }
                    />

                    {/* 17. PAN */}
                    <RotaryKnob
                      testId="knob-pan"
                      label={getKnobLabel('pan', 'PAN')}
                      labelEditable
                      onRenameLabel={(next) => handleRenameKnob('pan', next)}
                      value={selectedTrack.pan}
                      min={-1}
                      max={1}
                      step={0.02}
                      defaultValue={0}
                      size={28}
                      color="#4ea881"
                      formatValue={(v) => {
                        if (Math.abs(v) < 0.04) return 'C';
                        return v < 0 ? `${Math.round(-v * 50)}L` : `${Math.round(v * 50)}R`;
                      }}
                      {...bindKnobAuto('track:pan', selectedTrack.pan)}
                      onChange={(v) => onUpdateTrack(selectedTrack.id, { pan: v })}
                    />

                    {/* 18. GAIN / VOLUME */}
                    <RotaryKnob
                      testId="knob-gain"
                      label={getKnobLabel('volume', 'GAIN')}
                      labelEditable
                      onRenameLabel={(next) => handleRenameKnob('volume', next)}
                      value={selectedTrack.volume}
                      min={0}
                      max={1.2}
                      step={0.01}
                      defaultValue={0.85}
                      size={28}
                      color="#57d99f"
                      formatValue={(v) => `${Math.round(v * 100)}%`}
                      {...bindKnobAuto('track:volume', selectedTrack.volume)}
                      onChange={(v) => onUpdateTrack(selectedTrack.id, { volume: v })}
                    />
                  </div>
                );
              })()}
            </div>
          </div>
        ) : (
          <div className="text-[11px] text-[#6c7d74] py-4 text-center">
            Click any track to shape its sound with the 18 quick knobs.
          </div>
        )}

        {/* GOOGLE ADSENSE MONETIZATION BANNER AT BOTTOM */}
        <AdSenseBanner className="mt-2" slotId="5678901234" />
      </div>

      {/* DOCKED BOTTOM WAVEFORM AUDITION STRIP (Scrubbable Waveform + Play/Pause + Volume) */}
      <div
        data-testid="browser-audition-player"
        className="shrink-0 border-t border-[var(--daw-border)] bg-[var(--daw-surface-alt)]/95 px-2 py-1.5 flex flex-col gap-1 transition-[margin] duration-150"
        style={{
          marginBottom: bottomClearancePx > 0 ? `${bottomClearancePx}px` : undefined,
        }}
      >
        <div className="flex items-center justify-between text-[9px] font-mono text-[var(--daw-text-muted)] px-0.5">
          <span className="truncate font-semibold text-[var(--daw-text)]">
            {auditionTrack ? auditionTrack.name : 'Click any sample ▶ to audition'}
          </span>
          {auditionTrack && (
            <span className="tabular-nums text-[8.5px] text-[var(--daw-accent)] shrink-0 pl-1">
              {auditionProgressSec.toFixed(1)}s / {auditionTrack.durationSec.toFixed(1)}s
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          {/* Play / Pause */}
          <button
            type="button"
            data-testid="browser-audition-play-btn"
            disabled={!auditionTrack}
            onClick={() => {
              if (!auditionTrack) return;
              if (auditioningSampleId === auditionTrack.id) {
                stopAudition(false);
              } else {
                const startPos =
                  auditionProgressSec >= auditionTrack.durationSec - 0.05 ? 0 : auditionProgressSec;
                void startBufferAudition(auditionTrack.id, auditionTrack.name, auditionTrack.buffer, startPos, 1);
              }
            }}
            className="w-6 h-6 rounded-[4px] bg-white/[0.06] hover:bg-[var(--daw-accent-soft)] border border-[var(--daw-control-border)] flex items-center justify-center text-[var(--daw-text)] disabled:opacity-35 cursor-pointer shrink-0"
            title={auditioningSampleId ? 'Pause Audition' : 'Play Audition'}
          >
            {auditioningSampleId ? (
              <Pause className="w-3 h-3 text-[var(--daw-accent)]" />
            ) : (
              <Play className="w-3 h-3" />
            )}
          </button>

          {/* Restart from 0s */}
          <button
            type="button"
            data-testid="browser-audition-restart-btn"
            disabled={!auditionTrack}
            onClick={() => {
              if (!auditionTrack) return;
              void startBufferAudition(auditionTrack.id, auditionTrack.name, auditionTrack.buffer, 0, 1);
            }}
            className="w-5 h-6 rounded-[4px] bg-white/[0.05] hover:bg-white/[0.1] border border-[var(--daw-control-border)] flex items-center justify-center text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] disabled:opacity-35 cursor-pointer shrink-0"
            title="Restart Preview from Start"
          >
            <SkipBack className="w-2.5 h-2.5" />
          </button>

          {/* Clickable / Scrubbable Waveform Canvas */}
          <div
            data-testid="browser-audition-waveform"
            onClick={(e) => {
              if (!auditionTrack) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
              const seekSec = ratio * auditionTrack.durationSec;
              void startBufferAudition(auditionTrack.id, auditionTrack.name, auditionTrack.buffer, seekSec, 1);
            }}
            className={`flex-1 h-7 rounded-[4px] border border-[var(--daw-control-border)] overflow-hidden relative daw-waveform-glow ${
              auditionTrack ? 'cursor-pointer' : 'opacity-60'
            }`}
            title={auditionTrack ? 'Click anywhere on waveform to seek & preview' : 'Preview waveform'}
          >
            <canvas ref={auditionCanvasRef} className="w-full h-full block pointer-events-none" />
          </div>

          {/* Audition Volume Slider */}
          <div className="flex items-center gap-1 shrink-0" title={`Preview Volume: ${Math.round(auditionVolume * 100)}%`}>
            <Volume2 className="w-3 h-3 text-[var(--daw-text-muted)] shrink-0" />
            <input
              type="range"
              aria-label="Browser Audition Volume"
              data-testid="browser-audition-volume"
              min={0}
              max={1}
              step={0.02}
              value={auditionVolume}
              onChange={(e) => setAuditionVolume(Number(e.target.value))}
              className="w-11 accent-[var(--daw-accent)] h-1 cursor-pointer"
            />
          </div>
        </div>
      </div>
      {browserDragGhost &&
        typeof document !== 'undefined' &&
        document.body &&
        createPortal(
          <div
            data-testid="studio-browser-drag-ghost"
            className="fixed pointer-events-none z-[140] px-2.5 py-1.5 rounded-[9px] liquid-glass-popover border border-[var(--daw-accent)]/70 shadow-[0_14px_34px_rgba(0,0,0,0.6)] flex items-center gap-2 fl-drag-wiggle-ghost"
            style={{
              left: `${browserDragGhost.x + 12}px`,
              top: `${browserDragGhost.y - 14}px`,
              transform: browserDragGhost.transform,
            }}
          >
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0 shadow-[0_0_8px_currentColor]"
              style={{
                backgroundColor: browserDragGhost.accentColor,
                color: browserDragGhost.accentColor,
              }}
            />
            <div className="min-w-0 max-w-[190px]">
              <div className="text-[10px] font-semibold text-[var(--daw-text)] truncate">
                {browserDragGhost.label}
              </div>
              {browserDragGhost.subtitle && (
                <div className="text-[8px] font-mono text-[var(--daw-text-subtle)] truncate">
                  {browserDragGhost.subtitle}
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </aside>
  );
};
