import test from 'node:test';
import assert from 'node:assert/strict';
import type { StudioBrowserSnapshot } from './studioBrowserHistory.ts';
import {
  canStepBrowserHistoryBack,
  canStepBrowserHistoryForward,
  clearBrowserHistoryState,
  createInitialBrowserHistoryState,
  jumpToBrowserHistoryEntry,
  recordBrowserHistoryState,
  stepBrowserHistoryBack,
  stepBrowserHistoryForward,
} from './studioBrowserHistory.ts';

function makeSnapshot(overrides: Partial<StudioBrowserSnapshot> = {}): StudioBrowserSnapshot {
  return {
    libraryTab: 'instruments',
    searchQuery: '',
    browserCategoryFilter: 'all',
    sampleCategoryFilter: 'Loops',
    pluginFormatFilter: 'ALL',
    pluginDeveloperFilter: 'ALL',
    pluginCategoryFilter: 'all',
    pluginSearchQuery: '',
    selectedItem: null,
    ...overrides,
  };
}

test('steps backward and forward infinitely through browser search and selection history', () => {
  let state = createInitialBrowserHistoryState(makeSnapshot(), 1000);
  assert.equal(canStepBrowserHistoryBack(state), false);
  assert.equal(canStepBrowserHistoryForward(state), false);

  state = recordBrowserHistoryState(
    state,
    'search',
    makeSnapshot({ searchQuery: 'piano' }),
    2000
  );
  state = recordBrowserHistoryState(
    state,
    'select',
    makeSnapshot({
      searchQuery: 'piano',
      selectedItem: { id: 'key_concert_grand', name: 'Concert Grand', kind: 'key_instrument' },
    }),
    3000
  );
  state = recordBrowserHistoryState(
    state,
    'tab',
    makeSnapshot({ libraryTab: 'samples', sampleCategoryFilter: 'Drums' }),
    4000
  );

  assert.equal(state.navEntries.length, 4);
  assert.equal(state.navCursor, 3);
  assert.equal(canStepBrowserHistoryBack(state), true);
  assert.equal(canStepBrowserHistoryForward(state), false);

  // Step back to selection
  state = stepBrowserHistoryBack(state);
  assert.equal(state.navCursor, 2);
  assert.equal(state.navEntries[state.navCursor].snapshot.searchQuery, 'piano');
  assert.equal(state.navEntries[state.navCursor].snapshot.selectedItem?.name, 'Concert Grand');
  assert.equal(canStepBrowserHistoryForward(state), true);

  // Step back to search
  state = stepBrowserHistoryBack(state);
  assert.equal(state.navCursor, 1);
  assert.equal(state.navEntries[state.navCursor].snapshot.selectedItem, null);

  // Step forward back to selection
  state = stepBrowserHistoryForward(state);
  assert.equal(state.navCursor, 2);
  assert.equal(state.navEntries[state.navCursor].snapshot.selectedItem?.name, 'Concert Grand');
});

test('deduplicates identical consecutive snapshots and preserves branched items in infinite archive', () => {
  let state = createInitialBrowserHistoryState(makeSnapshot(), 1000);
  const s1 = makeSnapshot({ searchQuery: '808' });
  state = recordBrowserHistoryState(state, 'search', s1, 2000);
  state = recordBrowserHistoryState(state, 'search', s1, 2500);
  assert.equal(state.navEntries.length, 2);

  const s2 = makeSnapshot({
    searchQuery: '808',
    selectedItem: { id: 'smp_808', name: 'Trap 808 Sub', kind: 'sample' },
  });
  state = recordBrowserHistoryState(state, 'audition', s2, 3000);

  // Step back to init, then perform a new search
  state = stepBrowserHistoryBack(stepBrowserHistoryBack(state));
  assert.equal(state.navCursor, 0);

  const s3 = makeSnapshot({ searchQuery: 'reverb', browserCategoryFilter: 'audio' });
  state = recordBrowserHistoryState(state, 'search', s3, 4000);

  // Back from s3 returns to init (0)
  assert.equal(state.navEntries.length, 2);
  assert.equal(state.navCursor, 1);
  assert.equal(stepBrowserHistoryBack(state).navCursor, 0);

  // Archive still holds all 4 entries infinitely (init, 808, Trap 808 Sub, reverb)
  assert.equal(state.archiveEntries.length, 4);

  // Jumping to an archived pre-branch entry restores its state
  const archivedId = state.archiveEntries[2].id;
  state = jumpToBrowserHistoryEntry(state, archivedId, 5000);
  assert.equal(state.navEntries[state.navCursor].snapshot.selectedItem?.name, 'Trap 808 Sub');
});

test('does not cap long infinite history trails and supports clearing', () => {
  let state = createInitialBrowserHistoryState(makeSnapshot(), 1000);
  for (let i = 1; i <= 250; i++) {
    state = recordBrowserHistoryState(
      state,
      'search',
      makeSnapshot({ searchQuery: `query_${i}` }),
      1000 + i
    );
  }
  assert.equal(state.navEntries.length, 251);
  assert.equal(state.archiveEntries.length, 251);

  state = clearBrowserHistoryState(makeSnapshot(), 9999);
  assert.equal(state.navEntries.length, 1);
  assert.equal(state.archiveEntries.length, 1);
  assert.equal(state.navCursor, 0);
});

test('records and restores VST format and developer filters cleanly', () => {
  let state = createInitialBrowserHistoryState(makeSnapshot({ libraryTab: 'plugins' }), 1000);
  state = recordBrowserHistoryState(
    state,
    'filter',
    makeSnapshot({
      libraryTab: 'plugins',
      pluginFormatFilter: 'VST2',
      pluginDeveloperFilter: 'AbleMini Audio',
    }),
    2000
  );
  state = recordBrowserHistoryState(
    state,
    'filter',
    makeSnapshot({
      libraryTab: 'plugins',
      pluginFormatFilter: 'CLAP',
      pluginDeveloperFilter: 'Surge Synth Team',
    }),
    3000
  );

  assert.equal(state.navEntries[state.navCursor].snapshot.pluginFormatFilter, 'CLAP');
  assert.equal(state.navEntries[state.navCursor].snapshot.pluginDeveloperFilter, 'Surge Synth Team');

  state = stepBrowserHistoryBack(state);
  assert.equal(state.navEntries[state.navCursor].snapshot.pluginFormatFilter, 'VST2');
  assert.equal(state.navEntries[state.navCursor].snapshot.pluginDeveloperFilter, 'AbleMini Audio');
});

