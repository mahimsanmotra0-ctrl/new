import type { StudioBrowserFilterCategory } from './workspaceManager';

export type StudioBrowserTab = 'instruments' | 'samples' | 'fx' | 'plugins' | 'mylibrary';

export interface BrowserSelectedItemRef {
  id: string;
  name: string;
  kind: string;
  subtitle?: string;
}

export type BrowserHistoryActionKind =
  | 'init'
  | 'search'
  | 'filter'
  | 'tab'
  | 'category'
  | 'select'
  | 'audition'
  | 'add';

export type StudioBrowserPluginFormatFilter = 'ALL' | 'CLAP' | 'VST3' | 'VST2' | 'AU' | 'WebAudio';

export interface StudioBrowserSnapshot {
  libraryTab: StudioBrowserTab;
  searchQuery: string;
  browserCategoryFilter: StudioBrowserFilterCategory;
  sampleCategoryFilter: string;
  pluginFormatFilter: StudioBrowserPluginFormatFilter;
  pluginDeveloperFilter: string;
  pluginCategoryFilter: 'all' | 'instrument' | 'effect';
  pluginSearchQuery: string;
  selectedItem: BrowserSelectedItemRef | null;
}

export interface StudioBrowserHistoryEntry {
  id: string;
  timestamp: number;
  action: BrowserHistoryActionKind;
  label: string;
  detail: string;
  snapshot: StudioBrowserSnapshot;
}

export interface StudioBrowserHistoryState {
  /** Linear Back/Forward navigation trail (unbounded / infinite). */
  navEntries: StudioBrowserHistoryEntry[];
  /** Current position in navEntries (0 .. navEntries.length - 1). */
  navCursor: number;
  /** Complete chronological infinite log of all searches, navigations, and selections (never loses branched items). */
  archiveEntries: StudioBrowserHistoryEntry[];
}

export const STUDIO_BROWSER_HISTORY_STORAGE_KEY = 'ablemini_studio_browser_history_v1';

const TAB_DISPLAY_NAMES: Record<StudioBrowserTab, string> = {
  instruments: 'Instruments',
  samples: 'Loops & Sounds',
  fx: 'FX Effects',
  plugins: 'Plugins',
  mylibrary: 'My Library',
};

const FILTER_DISPLAY_NAMES: Record<StudioBrowserFilterCategory, string> = {
  all: 'All',
  midi: 'MIDI',
  audio: 'Audio',
  vocal: 'Vocal',
};

export function cloneBrowserSnapshot(snapshot: StudioBrowserSnapshot): StudioBrowserSnapshot {
  return {
    ...snapshot,
    selectedItem: snapshot.selectedItem ? { ...snapshot.selectedItem } : null,
  };
}

export function areBrowserSnapshotsEqual(
  a: StudioBrowserSnapshot,
  b: StudioBrowserSnapshot
): boolean {
  if (a.libraryTab !== b.libraryTab) return false;
  if (a.searchQuery !== b.searchQuery) return false;
  if (a.browserCategoryFilter !== b.browserCategoryFilter) return false;
  if (a.sampleCategoryFilter !== b.sampleCategoryFilter) return false;
  if (a.pluginFormatFilter !== b.pluginFormatFilter) return false;
  if ((a.pluginDeveloperFilter || 'ALL') !== (b.pluginDeveloperFilter || 'ALL')) return false;
  if (a.pluginCategoryFilter !== b.pluginCategoryFilter) return false;
  if (a.pluginSearchQuery !== b.pluginSearchQuery) return false;
  const aSel = a.selectedItem;
  const bSel = b.selectedItem;
  if (aSel === null && bSel === null) return true;
  if (aSel === null || bSel === null) return false;
  return aSel.id === bSel.id && aSel.kind === bSel.kind && aSel.name === bSel.name;
}

export function buildBrowserHistoryDescription(
  action: BrowserHistoryActionKind,
  snapshot: StudioBrowserSnapshot
): { label: string; detail: string } {
  const tabName = TAB_DISPLAY_NAMES[snapshot.libraryTab];
  const cleanSearch = snapshot.searchQuery.trim();
  const cleanPluginSearch = snapshot.pluginSearchQuery.trim();

  const detailParts: string[] = [tabName];
  if (snapshot.libraryTab === 'samples' && !cleanSearch) {
    detailParts.push(snapshot.sampleCategoryFilter);
  }
  if (snapshot.browserCategoryFilter !== 'all') {
    detailParts.push(`Filter: ${FILTER_DISPLAY_NAMES[snapshot.browserCategoryFilter]}`);
  }
  if (cleanSearch && action !== 'search') {
    detailParts.push(`"${cleanSearch}"`);
  }
  if (snapshot.libraryTab === 'plugins') {
    if (snapshot.pluginFormatFilter !== 'ALL') {
      detailParts.push(snapshot.pluginFormatFilter);
    }
    if (snapshot.pluginDeveloperFilter && snapshot.pluginDeveloperFilter !== 'ALL') {
      detailParts.push(snapshot.pluginDeveloperFilter);
    }
    if (snapshot.pluginCategoryFilter !== 'all') {
      detailParts.push(
        snapshot.pluginCategoryFilter === 'instrument' ? 'Instruments' : 'Effects'
      );
    }
    if (cleanPluginSearch && action !== 'search') {
      detailParts.push(`"${cleanPluginSearch}"`);
    }
  }
  const detail = detailParts.join(' • ');

  if (action === 'init') {
    return { label: 'Studio Browser', detail };
  }
  if (action === 'search') {
    if (snapshot.libraryTab === 'plugins' && cleanPluginSearch && !cleanSearch) {
      return { label: `Plugin Search: "${cleanPluginSearch}"`, detail };
    }
    return {
      label: cleanSearch ? `Search: "${cleanSearch}"` : 'Cleared Search',
      detail,
    };
  }
  if (action === 'filter') {
    if (snapshot.libraryTab === 'plugins' && !cleanSearch) {
      const devSuffix =
        snapshot.pluginDeveloperFilter && snapshot.pluginDeveloperFilter !== 'ALL'
          ? ` / ${snapshot.pluginDeveloperFilter}`
          : '';
      return {
        label: `Plugins: ${snapshot.pluginFormatFilter}${devSuffix} / ${
          snapshot.pluginCategoryFilter === 'all'
            ? 'All'
            : snapshot.pluginCategoryFilter === 'instrument'
            ? 'Instruments'
            : 'Effects'
        }`,
        detail,
      };
    }
    return {
      label: `Filter: ${FILTER_DISPLAY_NAMES[snapshot.browserCategoryFilter]}`,
      detail,
    };
  }
  if (action === 'category') {
    return {
      label: `${tabName} › ${snapshot.sampleCategoryFilter}`,
      detail,
    };
  }
  if (action === 'tab') {
    return {
      label: `Browse: ${tabName}`,
      detail,
    };
  }
  if (action === 'select') {
    return {
      label: `Selected: ${snapshot.selectedItem?.name || 'Item'}`,
      detail,
    };
  }
  if (action === 'audition') {
    return {
      label: `Auditioned: ${snapshot.selectedItem?.name || 'Sample'}`,
      detail,
    };
  }
  return {
    label: `Loaded: ${snapshot.selectedItem?.name || 'Item'}`,
    detail,
  };
}

function createHistoryEntry(
  action: BrowserHistoryActionKind,
  snapshot: StudioBrowserSnapshot,
  timestamp: number
): StudioBrowserHistoryEntry {
  const cloned = cloneBrowserSnapshot(snapshot);
  const { label, detail } = buildBrowserHistoryDescription(action, cloned);
  return {
    id: `bh_${timestamp.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp,
    action,
    label,
    detail,
    snapshot: cloned,
  };
}

export function createInitialBrowserHistoryState(
  initialSnapshot: StudioBrowserSnapshot,
  now: number = Date.now()
): StudioBrowserHistoryState {
  const firstEntry = createHistoryEntry('init', initialSnapshot, now);
  return {
    navEntries: [firstEntry],
    navCursor: 0,
    archiveEntries: [firstEntry],
  };
}

export function recordBrowserHistoryState(
  state: StudioBrowserHistoryState,
  action: BrowserHistoryActionKind,
  nextSnapshot: StudioBrowserSnapshot,
  now: number = Date.now()
): StudioBrowserHistoryState {
  const currentEntry = state.navEntries[state.navCursor];
  if (currentEntry && areBrowserSnapshotsEqual(currentEntry.snapshot, nextSnapshot)) {
    return state;
  }

  const entry = createHistoryEntry(action, nextSnapshot, now);
  const nextNavEntries = state.navEntries.slice(0, state.navCursor + 1);
  nextNavEntries.push(entry);

  return {
    navEntries: nextNavEntries,
    navCursor: nextNavEntries.length - 1,
    archiveEntries: [...state.archiveEntries, entry],
  };
}

export function canStepBrowserHistoryBack(state: StudioBrowserHistoryState): boolean {
  return state.navCursor > 0;
}

export function canStepBrowserHistoryForward(state: StudioBrowserHistoryState): boolean {
  return state.navCursor < state.navEntries.length - 1;
}

export function stepBrowserHistoryBack(
  state: StudioBrowserHistoryState
): StudioBrowserHistoryState {
  if (!canStepBrowserHistoryBack(state)) return state;
  return {
    ...state,
    navCursor: state.navCursor - 1,
  };
}

export function stepBrowserHistoryForward(
  state: StudioBrowserHistoryState
): StudioBrowserHistoryState {
  if (!canStepBrowserHistoryForward(state)) return state;
  return {
    ...state,
    navCursor: state.navCursor + 1,
  };
}

export function jumpToBrowserHistoryEntry(
  state: StudioBrowserHistoryState,
  entryId: string,
  now: number = Date.now()
): StudioBrowserHistoryState {
  const navIndex = state.navEntries.findIndex((e) => e.id === entryId);
  if (navIndex !== -1) {
    return {
      ...state,
      navCursor: navIndex,
    };
  }

  const archived = state.archiveEntries.find((e) => e.id === entryId);
  if (!archived) return state;

  const currentEntry = state.navEntries[state.navCursor];
  if (currentEntry && areBrowserSnapshotsEqual(currentEntry.snapshot, archived.snapshot)) {
    return state;
  }

  const replayedEntry: StudioBrowserHistoryEntry = {
    ...archived,
    id: `bh_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: now,
    snapshot: cloneBrowserSnapshot(archived.snapshot),
  };
  const nextNavEntries = state.navEntries.slice(0, state.navCursor + 1);
  nextNavEntries.push(replayedEntry);

  return {
    navEntries: nextNavEntries,
    navCursor: nextNavEntries.length - 1,
    archiveEntries: [...state.archiveEntries, replayedEntry],
  };
}

export function clearBrowserHistoryState(
  currentSnapshot: StudioBrowserSnapshot,
  now: number = Date.now()
): StudioBrowserHistoryState {
  return createInitialBrowserHistoryState(currentSnapshot, now);
}

function isValidTab(tab: unknown): tab is StudioBrowserTab {
  return (
    tab === 'instruments' ||
    tab === 'samples' ||
    tab === 'fx' ||
    tab === 'plugins' ||
    tab === 'mylibrary'
  );
}

function isValidFilter(filter: unknown): filter is StudioBrowserFilterCategory {
  return filter === 'all' || filter === 'midi' || filter === 'audio' || filter === 'vocal';
}

function sanitizeEntry(raw: any): StudioBrowserHistoryEntry | null {
  if (!raw || typeof raw !== 'object' || !raw.snapshot || typeof raw.snapshot !== 'object') {
    return null;
  }
  const snap = raw.snapshot;
  const sanitizedSnapshot: StudioBrowserSnapshot = {
    libraryTab: isValidTab(snap.libraryTab) ? snap.libraryTab : 'instruments',
    searchQuery: typeof snap.searchQuery === 'string' ? snap.searchQuery : '',
    browserCategoryFilter: isValidFilter(snap.browserCategoryFilter)
      ? snap.browserCategoryFilter
      : 'all',
    sampleCategoryFilter:
      typeof snap.sampleCategoryFilter === 'string' ? snap.sampleCategoryFilter : 'Loops',
    pluginFormatFilter:
      snap.pluginFormatFilter === 'CLAP' ||
      snap.pluginFormatFilter === 'VST3' ||
      snap.pluginFormatFilter === 'VST2' ||
      snap.pluginFormatFilter === 'AU' ||
      snap.pluginFormatFilter === 'WebAudio'
        ? snap.pluginFormatFilter
        : 'ALL',
    pluginDeveloperFilter:
      typeof snap.pluginDeveloperFilter === 'string' && snap.pluginDeveloperFilter.trim()
        ? snap.pluginDeveloperFilter
        : 'ALL',
    pluginCategoryFilter:
      snap.pluginCategoryFilter === 'instrument' || snap.pluginCategoryFilter === 'effect'
        ? snap.pluginCategoryFilter
        : 'all',
    pluginSearchQuery: typeof snap.pluginSearchQuery === 'string' ? snap.pluginSearchQuery : '',
    selectedItem:
      snap.selectedItem &&
      typeof snap.selectedItem === 'object' &&
      typeof snap.selectedItem.id === 'string' &&
      typeof snap.selectedItem.name === 'string' &&
      typeof snap.selectedItem.kind === 'string'
        ? {
            id: snap.selectedItem.id,
            name: snap.selectedItem.name,
            kind: snap.selectedItem.kind,
            subtitle:
              typeof snap.selectedItem.subtitle === 'string'
                ? snap.selectedItem.subtitle
                : undefined,
          }
        : null,
  };

  return {
    id: typeof raw.id === 'string' ? raw.id : `bh_${Math.random().toString(36).slice(2, 8)}`,
    timestamp: typeof raw.timestamp === 'number' ? raw.timestamp : Date.now(),
    action: typeof raw.action === 'string' ? (raw.action as BrowserHistoryActionKind) : 'init',
    label: typeof raw.label === 'string' ? raw.label : 'Studio Browser',
    detail: typeof raw.detail === 'string' ? raw.detail : 'Instruments',
    snapshot: sanitizedSnapshot,
  };
}

export function loadStudioBrowserHistory(
  fallbackSnapshot: StudioBrowserSnapshot
): StudioBrowserHistoryState {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return createInitialBrowserHistoryState(fallbackSnapshot);
    }
    const raw = window.localStorage.getItem(STUDIO_BROWSER_HISTORY_STORAGE_KEY);
    if (!raw) {
      return createInitialBrowserHistoryState(fallbackSnapshot);
    }
    const parsed = JSON.parse(raw);
    const navEntries = Array.isArray(parsed?.navEntries)
      ? parsed.navEntries.map(sanitizeEntry).filter((e: StudioBrowserHistoryEntry | null): e is StudioBrowserHistoryEntry => e !== null)
      : [];
    const archiveEntries = Array.isArray(parsed?.archiveEntries)
      ? parsed.archiveEntries.map(sanitizeEntry).filter((e: StudioBrowserHistoryEntry | null): e is StudioBrowserHistoryEntry => e !== null)
      : [];

    if (navEntries.length === 0) {
      return createInitialBrowserHistoryState(fallbackSnapshot);
    }

    const rawCursor = Number(parsed?.navCursor);
    const navCursor = Number.isFinite(rawCursor)
      ? Math.max(0, Math.min(navEntries.length - 1, Math.floor(rawCursor)))
      : navEntries.length - 1;

    return {
      navEntries,
      navCursor,
      archiveEntries: archiveEntries.length > 0 ? archiveEntries : [...navEntries],
    };
  } catch {
    return createInitialBrowserHistoryState(fallbackSnapshot);
  }
}

export function saveStudioBrowserHistory(state: StudioBrowserHistoryState): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(STUDIO_BROWSER_HISTORY_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors — full infinite history remains live in memory
  }
}

export function formatHistoryRelativeTime(timestamp: number, now: number = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((now - timestamp) / 1000));
  if (diffSec < 10) return 'now';
  if (diffSec < 60) return `${diffSec}s`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const date = new Date(timestamp);
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}
