import test from 'node:test';
import assert from 'node:assert/strict';
import type { ProjectState, Track, VcaGroup } from '../types/daw';
import {
  applyFlRoutingAction,
  applyMixerSnapshot,
  captureMixerSnapshot,
  cloneFxCardForTrackCopy,
  computeConsoleStereoMatrix,
  computeCrossfaderTrackGain,
  computeSequentialAutoMixerRoutes,
  filterTracksForSpill,
  getFlLinkStatus,
  reorderFxChainSlot,
  resolveEffectiveTrackOutputGain,
  wouldCreateRoutingCycle,
} from './ableConsolePro.ts';
import { createDefaultProject } from './defaults.ts';
import { createMasterFxCard } from './masterFxRack.ts';
import { evaluateGroupAndTrackMute } from './trackGrouping.ts';

function makeTrack(overrides: Partial<Track> = {}): Track {
  return {
    id: 'trk_1',
    name: 'Track 1',
    type: 'midi',
    color: '#57d99f',
    volume: 1.0,
    pan: 0,
    mute: false,
    solo: false,
    instrumentType: 'piano',
    waveform: 'triangle',
    attack: 0.01,
    release: 0.25,
    fx: { filterCutoff: 16000, reverbMix: 0 },
    notes: [],
    ...overrides,
  };
}

test('wouldCreateRoutingCycle detects direct, multi-hop, and self loops while ignoring sidechains', () => {
  const tracks = [
    makeTrack({ id: 'a', name: 'Kick', outputTargetId: 'b' }),
    makeTrack({ id: 'b', name: 'Drum Bus', isGroup: true, type: 'group', outputTargetId: 'master' }),
    makeTrack({ id: 'c', name: 'Bass', sends: { a: { level: 0, preFader: false, isSidechain: true } } }),
  ];

  // b -> a would close a -> b -> a
  assert.equal(wouldCreateRoutingCycle(tracks, 'b', 'a'), true);
  // self loop
  assert.equal(wouldCreateRoutingCycle(tracks, 'a', 'a'), true);
  // c -> a is valid since a -> c doesn't exist and c -> a was only sidechain
  assert.equal(wouldCreateRoutingCycle(tracks, 'c', 'a'), false);
});

test('applyFlRoutingAction implements toggle, route_only, sidechain, and sidechain_only cleanly', () => {
  const tracks = [
    makeTrack({ id: 'kick', name: 'Kick', outputTargetId: 'master' }),
    makeTrack({ id: 'bass', name: 'Bass', outputTargetId: 'master' }),
    makeTrack({ id: 'bus', name: 'Drum Bus', type: 'group', isGroup: true, outputTargetId: 'master' }),
  ];

  // Left-click toggle adds 100% send
  let res = applyFlRoutingAction(tracks, 'kick', 'bus', 'toggle');
  assert.equal(res.blockedCycle, false);
  assert.equal(res.tracks[0].sends?.bus?.level, 1.0);
  assert.equal(res.tracks[0].outputTargetId, 'master');

  // Left-click toggle again removes it
  res = applyFlRoutingAction(res.tracks, 'kick', 'bus', 'toggle');
  assert.equal(res.tracks[0].sends?.bus, undefined);

  // Route to this track only detaches master & sets outputTargetId
  res = applyFlRoutingAction(tracks, 'kick', 'bus', 'route_only');
  assert.equal(res.tracks[0].outputTargetId, 'bus');
  assert.deepEqual(res.tracks[0].sends, {});
  assert.equal(getFlLinkStatus(res.tracks[0], 'bus').isPrimaryOut, true);

  // Cycle guard blocks routing bus back to kick when kick routes into bus
  const blocked = applyFlRoutingAction(res.tracks, 'bus', 'kick', 'route_parallel');
  assert.equal(blocked.blockedCycle, true);
  assert.ok(blocked.warning);

  // Sidechain to this track adds 0% silent sidechain
  const sc = applyFlRoutingAction(tracks, 'kick', 'bass', 'sidechain');
  assert.equal(sc.tracks[0].sends?.bass?.isSidechain, true);
  assert.equal(sc.tracks[0].sends?.bass?.level, 0);
  assert.equal(sc.tracks[0].outputTargetId, 'master');

  // Sidechain only disconnects master ('none')
  const scOnly = applyFlRoutingAction(tracks, 'kick', 'bass', 'sidechain_only');
  assert.equal(scOnly.tracks[0].outputTargetId, 'none');
  assert.equal(scOnly.tracks[0].sends?.bass?.isSidechain, true);
});

test('VCA scaling, Relative Trim dB, and Crossfader curves combine predictably', () => {
  const vcas: VcaGroup[] = [
    { id: 'vca_drums', name: 'Drums', color: '#57d99f', volume: 0.5, mute: false, solo: false },
  ];
  const kick = makeTrack({
    id: 'kick',
    volume: 1.0,
    relativeTrimDb: 6.0206, // ~2x
    vcaGroupId: 'vca_drums',
    crossfaderAssign: 'A',
  });

  // Crossfader at -1 (full A): 1.0 * ~2 * 0.5 = ~1.0
  const atA = resolveEffectiveTrackOutputGain({
    track: kick,
    vcaGroups: vcas,
    vcaGroupsSuspended: false,
    crossfaderPosition: -1,
  });
  assert.ok(Math.abs(atA.gain - 1.0) < 0.02);

  // Suspend VCA groups removes VCA 0.5x scaling
  const suspended = resolveEffectiveTrackOutputGain({
    track: kick,
    vcaGroups: vcas,
    vcaGroupsSuspended: true,
    crossfaderPosition: -1,
  });
  assert.ok(suspended.gain > 1.5);

  // Crossfader at +1 (full B) silences track assigned to A
  assert.ok(computeCrossfaderTrackGain('A', 1) < 0.001);
  assert.ok(Math.abs(computeCrossfaderTrackGain('B', 1) - 1) < 0.001);
  assert.equal(computeCrossfaderTrackGain('none', 1), 1);
});

test('Split stereo pan matrix and Solo-Safe / PFL Mute evaluation work accurately', () => {
  const splitCenter = computeConsoleStereoMatrix({
    panMode: 'split',
    panLeft: -1,
    panRight: 1,
  });
  assert.ok(Math.abs(splitCenter.ll - 1) < 1e-4);
  assert.ok(Math.abs(splitCenter.rr - 1) < 1e-4);
  assert.ok(Math.abs(splitCenter.lr) < 1e-4);

  const clickTrack = makeTrack({ id: 'click', soloSafe: true, solo: false, mute: false });
  const lead = makeTrack({ id: 'lead', solo: true, mute: false });
  const pad = makeTrack({ id: 'pad', solo: false, mute: false });
  const list = [clickTrack, lead, pad];

  assert.equal(evaluateGroupAndTrackMute(clickTrack, list), false);
  assert.equal(evaluateGroupAndTrackMute(lead, list), false);
  assert.equal(evaluateGroupAndTrackMute(pad, list), true);

  // PFL isolates PFL track
  const pflLead = { ...lead, solo: false, pflCue: true };
  assert.equal(evaluateGroupAndTrackMute(pflLead, [clickTrack, pflLead, pad]), false);
  assert.equal(evaluateGroupAndTrackMute(pad, [clickTrack, pflLead, pad]), true);
});

test('FX slot reorder updates Pre/Post divider index and snapshots honor Isolate pins', () => {
  const c1 = createMasterFxCard('parametric_eq');
  const c2 = createMasterFxCard('dynamic_compressor');
  const c3 = createMasterFxCard('algorithmic_reverb');

  const reordered = reorderFxChainSlot([c1, c2, c3], 0, 2, 2);
  assert.equal(reordered.chain[2].instanceId, c1.instanceId);
  assert.equal(reordered.postFaderStartIndex, 1);

  const cloned = cloneFxCardForTrackCopy(c1);
  assert.notEqual(cloned.instanceId, c1.instanceId);
  assert.equal(cloned.effectId, c1.effectId);

  const proj: ProjectState = {
    ...createDefaultProject(),
    tracks: [
      makeTrack({ id: 't1', name: 'Drums', volume: 0.9 }),
      makeTrack({ id: 't2', name: 'Vocal', volume: 0.7 }),
    ],
    masterVolume: 0.85,
  };

  let snaps = captureMixerSnapshot(proj, 'snap_1', 'Drop', []);
  snaps[0].isolatedTrackIds = ['t2']; // Pin Vocal safe

  const modified: ProjectState = {
    ...proj,
    tracks: [
      makeTrack({ id: 't1', name: 'Drums', volume: 0.3 }),
      makeTrack({ id: 't2', name: 'Vocal', volume: 1.1 }),
    ],
    masterVolume: 0.5,
  };

  const recalled = applyMixerSnapshot(modified, snaps[0]);
  assert.equal(recalled.tracks[0].volume, 0.9);
  assert.equal(recalled.tracks[1].volume, 1.1); // Isolated!
  assert.equal(recalled.masterVolume, 0.85);
});

test('Sequential Shift+Ctrl+L routing & Spill filter assign consecutive channels cleanly', () => {
  const tracks = [
    makeTrack({ id: 't1', name: 'Kick', color: '#57d99f', vcaGroupId: 'vca_drums' }),
    makeTrack({ id: 't2', name: 'Snare', color: '#38bdf8', vcaGroupId: 'vca_drums' }),
    makeTrack({ id: 't3', name: 'Pad', color: '#a78bfa', vcaGroupId: 'vca_fx' }),
  ];

  const routed = computeSequentialAutoMixerRoutes(tracks, ['t1', 't2', 't3']);
  assert.equal(routed[0].mixerChannel, 1);
  assert.equal(routed[1].mixerChannel, 2);
  assert.equal(routed[2].mixerChannel, 3);
  assert.equal(routed[0].name, 'Kick');

  const spilled = filterTracksForSpill(routed, 'vca_drums', [
    { id: 'vca_drums', name: 'Drums', color: '#57d99f', volume: 1, mute: false, solo: false },
  ]);
  assert.deepEqual(
    spilled.map((t) => t.id),
    ['t1', 't2']
  );
});
