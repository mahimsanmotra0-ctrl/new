import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultProject } from './defaults';
import {
  clearCompactHud,
  createNamedSnapshot,
  enterFocusModeState,
  exitFocusModeState,
  filterCommandPaletteItems,
  formatHudBarBeat,
  formatHudCents,
  formatHudDbFromLinear,
  formatHudHz,
  getWorkspacePresetById,
  publishCompactHud,
  resolveAdaptiveBottomTabForClip,
  searchStudioBrowserItems,
  subscribeCompactHud,
  trimNamedSnapshots,
} from './workspaceManager';

test('focus mode collapses panels and cleanly restores prior layout snapshot', () => {
  const initial = {
    isBrowserMinimized: false,
    isTrackControlsMinimized: false,
    isDeckMinimized: false,
    isSpectrumOpen: true,
    isUniversalKnobsOpen: true,
  };
  const entered = enterFocusModeState(initial);
  assert.equal(entered.nextLayout.isBrowserMinimized, true);
  assert.equal(entered.nextLayout.isTrackControlsMinimized, true);
  assert.equal(entered.nextLayout.isDeckMinimized, true);
  assert.equal(entered.nextLayout.isUniversalKnobsOpen, false);
  assert.equal(entered.snapshot.active, true);

  const exited = exitFocusModeState(entered.nextLayout, entered.snapshot);
  assert.deepEqual(exited.nextLayout, initial);
  assert.equal(exited.snapshot.active, false);
});

test('workspace presets resolve expected layouts for compose, beat, vocal, and mix', () => {
  assert.equal(getWorkspacePresetById('compose').layout.preferredDeckTab, 'piano');
  assert.equal(getWorkspacePresetById('beat').layout.preferredDeckTab, 'sequencer');
  assert.equal(getWorkspacePresetById('vocal').layout.preferredDeckTab, 'simpler');
  assert.equal(getWorkspacePresetById('vocal').layout.isBrowserMinimized, true);
  assert.equal(getWorkspacePresetById('mix').layout.isSpectrumOpen, true);
  assert.equal(getWorkspacePresetById('mix').layout.isUniversalKnobsOpen, true);
});

test('unified studio browser search finds instruments, loops, fx, and user samples simultaneously', () => {
  const userSamples = [
    {
      id: 'usr_1',
      name: 'Piano Chop Loop 92',
      bufferId: 'buf_usr_1',
      dataUrl: '',
      durationSeconds: 4.2,
      fileSizeFormatted: '1.1 MB',
      category: 'User Custom',
      peaks: [0.2, 0.5],
      createdAt: 1000,
    },
  ];
  const pianoRes = searchStudioBrowserItems('piano', userSamples);
  assert.ok(pianoRes.instruments.length > 0, 'expected key instruments matching piano');
  assert.ok(pianoRes.userSamples.length === 1, 'expected user sample matching piano');

  const reverbRes = searchStudioBrowserItems('reverb', userSamples);
  assert.ok(reverbRes.fx.length > 0, 'expected fx matching reverb');

  const emptyRes = searchStudioBrowserItems('   ', userSamples);
  assert.equal(emptyRes.totalCount, 0);
});

test('command palette fuzzy filtering prioritizes exact and prefix matches', () => {
  const cmds = [
    { id: '1', label: 'Toggle Focus Mode', category: 'Workspace', keywords: ['tab', 'zen'] },
    { id: '2', label: 'Focus Selected Track FX', category: 'Track', keywords: ['fx'] },
    { id: '3', label: 'Add MIDI Track', category: 'Create', keywords: ['instrument'] },
  ];
  const res = filterCommandPaletteItems(cmds, 'focus');
  assert.equal(res.length, 2);
  assert.equal(res[0].id, '2'); // starts with "Focus"
});

test('named timeline snapshots deep-clone project and trim to capacity', () => {
  const project = createDefaultProject();
  project.bpm = 128;
  const snap = createNamedSnapshot('Before Mix Tweaks', project, 1700000000000);
  assert.equal(snap.name, 'Before Mix Tweaks');
  assert.equal(snap.bpm, 128);

  project.bpm = 90;
  assert.equal(snap.project.bpm, 128, 'snapshot project should be isolated from mutations');

  const many = Array.from({ length: 20 }, (_, i) =>
    createNamedSnapshot(`Snap ${i}`, project, 1000 + i)
  );
  const trimmed = trimNamedSnapshots(many, 16);
  assert.equal(trimmed.length, 16);
  assert.equal(trimmed[0].name, 'Snap 4');
});

test('HUD pub/sub delivers updates and formats bar/beat, dB, Hz, and cents accurately', () => {
  const seen: Array<string | null> = [];
  const unsub = subscribeCompactHud((payload) => {
    seen.push(payload ? `${payload.label}: ${payload.value}` : null);
  });
  publishCompactHud({ label: 'Cutoff', value: formatHudHz(148) }, 0);
  clearCompactHud();
  unsub();
  assert.ok(seen.includes('Cutoff: 148 Hz'));
  assert.equal(seen[seen.length - 1], null);

  assert.equal(formatHudBarBeat(64.25), 'Bar 17.1.2');
  assert.equal(formatHudDbFromLinear(1), '0.0 dB');
  assert.equal(formatHudCents(14), '+14¢');
  assert.equal(resolveAdaptiveBottomTabForClip({ clipKind: 'audio' }), 'simpler');
  assert.equal(resolveAdaptiveBottomTabForClip({ clipKind: 'midi', isDrumTrack: true }), 'drumlanes');
});
