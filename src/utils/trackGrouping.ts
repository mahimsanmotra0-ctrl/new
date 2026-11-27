/**
 * Pure Track Grouping Hierarchy, Solo/Mute Bus Resolution, and Color Cascade Helpers
 */

import type { Track } from '../types/daw';

export function isGroupTrack(track: Track | undefined | null): boolean {
  return Boolean(track && (track.type === 'group' || track.isGroup));
}

/**
 * Evaluates effective mute for both regular tracks and Group Bus tracks.
 * - Muting a group mutes all routed child tracks.
 * - Soloing a group unmutes all non-muted child tracks inside that group.
 * - Soloing an individual child track keeps its parent group bus open so audio passes to master.
 */
export function evaluateGroupAndTrackMute(track: Track, allTracks: ReadonlyArray<Track>): boolean {
  const hasAnySolo = allTracks.some((t) => t.solo);

  if (isGroupTrack(track)) {
    if (track.mute) return true;
    if (!hasAnySolo) return false;
    const hasSoloedActiveChild = allTracks.some(
      (c) => c.groupId === track.id && c.solo && !c.mute
    );
    return !(track.solo || hasSoloedActiveChild);
  }

  const parentGroup = track.groupId
    ? allTracks.find((t) => t.id === track.groupId && isGroupTrack(t))
    : undefined;

  if (track.mute || parentGroup?.mute) {
    return true;
  }

  if (!hasAnySolo) {
    return false;
  }

  return !(track.solo || parentGroup?.solo);
}

/**
 * Wraps the selected non-group tracks into a parent Group/Bus track placed directly above them.
 */
export function wrapTracksInGroup(params: {
  tracks: Track[];
  selectedTrackIds: string[];
  groupName?: string;
  groupColor?: string;
}): { tracks: Track[]; groupTrackId: string } | null {
  const selectedSet = new Set(params.selectedTrackIds);
  const eligible = params.tracks.filter((t) => selectedSet.has(t.id) && !isGroupTrack(t));
  if (eligible.length === 0) return null;

  const firstIndex = params.tracks.findIndex((t) => eligible.some((e) => e.id === t.id));
  const existingGroupCount = params.tracks.filter((t) => isGroupTrack(t)).length;
  const groupTrackId = `group_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
  const leadColor = params.groupColor || eligible[0].color || '#38bdf8';

  const groupTrack: Track = {
    id: groupTrackId,
    name: params.groupName || `Group ${existingGroupCount + 1}`,
    type: 'group',
    isGroup: true,
    isGroupCollapsed: false,
    color: leadColor,
    instrumentSymbol: 'bus',
    volume: 0.85,
    pan: 0,
    mute: false,
    solo: false,
    instrumentType: 'none',
    waveform: 'sine',
    attack: 0.01,
    release: 0.2,
    fx: {
      filterCutoff: 16000,
      reverbMix: 0,
      resonance: 1,
      highpassHz: 20,
      lowShelfGainDb: 0,
      highShelfGainDb: 0,
      delayMix: 0,
      delayTime: 0.28,
      delayFeedback: 0.38,
      drive: 0,
      compression: 0,
      chorus: 0,
      pitchSemitones: 0,
      fineTuneCents: 0,
    },
    notes: [],
  };

  const eligibleIds = new Set(eligible.map((e) => e.id));
  const groupedChildren: Track[] = eligible.map((t) => ({
    ...t,
    groupId: groupTrackId,
  }));

  const remainingBefore: Track[] = [];
  const remainingAfter: Track[] = [];
  params.tracks.forEach((t, idx) => {
    if (eligibleIds.has(t.id)) return;
    if (idx < firstIndex) remainingBefore.push(t);
    else remainingAfter.push(t);
  });

  return {
    tracks: [...remainingBefore, groupTrack, ...groupedChildren, ...remainingAfter],
    groupTrackId,
  };
}

/**
 * Removes a group bus track and detaches all child tracks cleanly.
 */
export function ungroupTracks(tracks: Track[], groupTrackId: string): Track[] {
  return tracks
    .filter((t) => t.id !== groupTrackId)
    .map((t) => (t.groupId === groupTrackId ? { ...t, groupId: null } : t));
}

/**
 * Filters arrangement/mixer tracks so children of collapsed groups are hidden cleanly.
 */
export function getVisibleArrangementTracks(tracks: Track[]): Track[] {
  const collapsedGroupIds = new Set<string>();
  for (const t of tracks) {
    if (isGroupTrack(t) && t.isGroupCollapsed) {
      collapsedGroupIds.add(t.id);
    }
  }
  return tracks.filter((t) => !t.groupId || !collapsedGroupIds.has(t.groupId));
}

/**
 * Cascades a group's color onto its child tracks (or tints children cleanly).
 */
export function cascadeGroupColorToChildren(
  tracks: Track[],
  groupId: string,
  color: string,
  includeChildren: boolean = true
): Track[] {
  return tracks.map((t) => {
    if (t.id === groupId) {
      return { ...t, color };
    }
    if (includeChildren && t.groupId === groupId) {
      return { ...t, color };
    }
    return t;
  });
}
