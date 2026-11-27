import test from 'node:test';
import assert from 'node:assert/strict';
import type { Track } from '../types/daw';
import {
  cascadeGroupColorToChildren,
  evaluateGroupAndTrackMute,
  getVisibleArrangementTracks,
  ungroupTracks,
  wrapTracksInGroup,
} from './trackGrouping';

function makeTrack(id: string, overrides: Partial<Track> = {}): Track {
  return {
    id,
    name: id,
    type: 'midi',
    color: '#6ee7b7',
    volume: 0.85,
    pan: 0,
    mute: false,
    solo: false,
    instrumentType: 'piano',
    waveform: 'triangle',
    attack: 0.01,
    release: 0.2,
    fx: { filterCutoff: 16000, reverbMix: 0 },
    notes: [],
    ...overrides,
  };
}

test('wrapTracksInGroup creates group bus directly above grouped children and supports ungroup', () => {
  const t1 = makeTrack('t1', { color: '#38bdf8' });
  const t2 = makeTrack('t2', { color: '#f472b6' });
  const t3 = makeTrack('t3', { color: '#a78bfa' });

  const wrapped = wrapTracksInGroup({
    tracks: [t1, t2, t3],
    selectedTrackIds: ['t1', 't3'],
    groupName: 'Synths',
  });
  assert.ok(wrapped);
  assert.equal(wrapped.tracks.length, 4);
  assert.equal(wrapped.tracks[0].id, wrapped.groupTrackId);
  assert.equal(wrapped.tracks[0].type, 'group');
  assert.equal(wrapped.tracks[1].id, 't1');
  assert.equal(wrapped.tracks[1].groupId, wrapped.groupTrackId);
  assert.equal(wrapped.tracks[2].id, 't3');
  assert.equal(wrapped.tracks[2].groupId, wrapped.groupTrackId);
  assert.equal(wrapped.tracks[3].id, 't2');
  assert.equal(wrapped.tracks[3].groupId, undefined);

  const ungrouped = ungroupTracks(wrapped.tracks, wrapped.groupTrackId);
  assert.equal(ungrouped.length, 3);
  assert.equal(ungrouped.find((t) => t.id === 't1')?.groupId, null);
});

test('getVisibleArrangementTracks hides children when group is collapsed', () => {
  const grp = makeTrack('g1', { type: 'group', isGroup: true, isGroupCollapsed: true });
  const c1 = makeTrack('c1', { groupId: 'g1' });
  const c2 = makeTrack('c2', { groupId: 'g1' });
  const other = makeTrack('other');

  const visible = getVisibleArrangementTracks([grp, c1, c2, other]);
  assert.deepEqual(
    visible.map((t) => t.id),
    ['g1', 'other']
  );
});

test('evaluateGroupAndTrackMute handles group mute, group solo, and soloed child routing cleanly', () => {
  const grp = makeTrack('g1', { type: 'group', isGroup: true });
  const c1 = makeTrack('c1', { groupId: 'g1', solo: true });
  const c2 = makeTrack('c2', { groupId: 'g1', solo: false });
  const other = makeTrack('other');
  const all = [grp, c1, c2, other];

  // Soloed child keeps parent group unmuted while silencing sibling & outside tracks
  assert.equal(evaluateGroupAndTrackMute(grp, all), false);
  assert.equal(evaluateGroupAndTrackMute(c1, all), false);
  assert.equal(evaluateGroupAndTrackMute(c2, all), true);
  assert.equal(evaluateGroupAndTrackMute(other, all), true);

  // Muting the parent group mutes everything inside it even if a child is soloed
  const mutedGroup = { ...grp, mute: true };
  const allMutedGrp = [mutedGroup, c1, c2, other];
  assert.equal(evaluateGroupAndTrackMute(mutedGroup, allMutedGrp), true);
  assert.equal(evaluateGroupAndTrackMute(c1, allMutedGrp), true);
});

test('cascadeGroupColorToChildren updates group and child track colors cleanly', () => {
  const grp = makeTrack('g1', { type: 'group', isGroup: true, color: '#111111' });
  const c1 = makeTrack('c1', { groupId: 'g1', color: '#222222' });
  const other = makeTrack('other', { color: '#333333' });

  const updated = cascadeGroupColorToChildren([grp, c1, other], 'g1', '#10b981', true);
  assert.equal(updated[0].color, '#10b981');
  assert.equal(updated[1].color, '#10b981');
  assert.equal(updated[2].color, '#333333');
});
