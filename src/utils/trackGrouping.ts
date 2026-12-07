/**
 * Pure Track Grouping Hierarchy, Solo/Mute Bus Resolution, and Color Cascade Helpers
 */

import type { Track } from '../types/daw';

export function isGroupTrack(track: Track | undefined | null): boolean {
  return Boolean(track && (track.type === 'group' || track.isGroup));
}

export function isReturnTrack(track: Track | undefined | null): boolean {
  return Boolean(track && track.type === 'return');
}

/**
 * Returns ancestor group IDs from immediate parent up to root, cycle-protected.
 */
export function getAncestorGroupIds(
  track: Track,
  allTracks: ReadonlyArray<Track>
): string[] {
  const byId = new Map<string, Track>();
  for (const t of allTracks) byId.set(t.id, t);

  const ancestors: string[] = [];
  const visited = new Set<string>([track.id]);
  let currentParentId = track.groupId;

  while (currentParentId && !visited.has(currentParentId)) {
    visited.add(currentParentId);
    const parent = byId.get(currentParentId);
    if (!parent || !isGroupTrack(parent)) break;
    ancestors.push(parent.id);
    currentParentId = parent.groupId;
  }

  return ancestors;
}

/**
 * Returns true if candidateTrack is inside groupId (directly or via nested sub-groups).
 */
export function isDescendantOfGroup(
  candidateTrack: Track,
  groupId: string,
  allTracks: ReadonlyArray<Track>
): boolean {
  return getAncestorGroupIds(candidateTrack, allTracks).includes(groupId);
}

/**
 * Evaluates effective mute for regular tracks, Return buses, and nested Group Bus tracks.
 * - Muting any ancestor group mutes all routed child & nested descendant tracks.
 * - Soloing a group unmutes all non-muted descendants inside that group.
 * - Soloing an individual child track keeps all its ancestor group buses open so audio passes to master.
 */
export function evaluateGroupAndTrackMute(track: Track, allTracks: ReadonlyArray<Track>): boolean {
  const hasAnyPfl = allTracks.some((t) => Boolean(t.pflCue));
  const hasAnySolo = allTracks.some((t) => t.solo);
  const byId = new Map<string, Track>();
  for (const t of allTracks) byId.set(t.id, t);

  const ancestors = getAncestorGroupIds(track, allTracks)
    .map((id) => byId.get(id))
    .filter((t): t is Track => Boolean(t));

  // If the track or any ancestor group is muted, it is effectively muted (unless PFL cue overrides mute on cued track).
  if (!track.pflCue && (track.mute || ancestors.some((a) => a.mute))) {
    return true;
  }

  // PFL / Cue listening isolates cued tracks + their ancestor buses + return effects
  if (hasAnyPfl) {
    if (track.pflCue) return false;
    if (isReturnTrack(track)) return track.mute;
    if (isGroupTrack(track)) {
      const hasPflDescendant = allTracks.some(
        (c) => Boolean(c.pflCue) && isDescendantOfGroup(c, track.id, allTracks)
      );
      return !(hasPflDescendant || ancestors.some((a) => Boolean(a.pflCue)));
    }
    return !ancestors.some((a) => Boolean(a.pflCue));
  }

  if (!hasAnySolo) {
    return false;
  }

  // Solo-Safe tracks remain audible when any other track is soloed (unless explicitly muted)
  if (track.soloSafe && !track.mute) {
    return false;
  }

  // Return tracks stay unmuted when any regular track is soloed unless explicitly muted, or if soloed directly
  if (isReturnTrack(track)) {
    const hasSoloedReturn = allTracks.some((t) => isReturnTrack(t) && t.solo);
    return hasSoloedReturn ? !track.solo : false;
  }

  if (isGroupTrack(track)) {
    if (track.solo) return false;
    const hasSoloedActiveDescendant = allTracks.some(
      (c) => !c.mute && c.solo && isDescendantOfGroup(c, track.id, allTracks)
    );
    const hasSoloedAncestor = ancestors.some((a) => a.solo);
    return !(hasSoloedActiveDescendant || hasSoloedAncestor);
  }

  // Regular track: unmuted if it is soloed OR any ancestor group is soloed
  return !(track.solo || ancestors.some((a) => a.solo));
}

/**
 * Wraps the selected tracks (supports regular tracks and existing group buses for nested sub-grouping)
 * into a parent Group/Bus track placed directly above them.
 */
export function wrapTracksInGroup(params: {
  tracks: Track[];
  selectedTrackIds: string[];
  groupName?: string;
  groupColor?: string;
}): { tracks: Track[]; groupTrackId: string } | null {
  const selectedSet = new Set(params.selectedTrackIds);
  // Allow grouping regular tracks and groups (for nested sub-groups), exclude Return buses
  const eligible = params.tracks.filter((t) => selectedSet.has(t.id) && !isReturnTrack(t));
  if (eligible.length === 0) return null;

  // Determine common parent group if all selected items share one (nested sub-group inside parent group!)
  const firstParentGroupId = eligible[0].groupId ?? null;
  const sharedParentGroupId = eligible.every((t) => (t.groupId ?? null) === firstParentGroupId)
    ? firstParentGroupId
    : null;

  // Include descendants of any selected group so they stay contiguous in ordering
  const blockIds = new Set<string>(eligible.map((e) => e.id));
  for (const t of params.tracks) {
    if (eligible.some((e) => isGroupTrack(e) && isDescendantOfGroup(t, e.id, params.tracks))) {
      blockIds.add(t.id);
    }
  }

  const firstIndex = params.tracks.findIndex((t) => blockIds.has(t.id));
  const existingGroupCount = params.tracks.filter((t) => isGroupTrack(t)).length;
  const groupTrackId = `group_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
  const leadColor = params.groupColor || eligible[0].color || '#38bdf8';

  const groupTrack: Track = {
    id: groupTrackId,
    name: params.groupName || `Group ${existingGroupCount + 1}`,
    type: 'group',
    isGroup: true,
    groupId: sharedParentGroupId,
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
    masterFxChain: [],
    sends: {},
    notes: [],
  };

  const directSelectedIds = new Set(eligible.map((e) => e.id));
  const groupedBlock: Track[] = params.tracks
    .filter((t) => blockIds.has(t.id))
    .map((t) => (directSelectedIds.has(t.id) ? { ...t, groupId: groupTrackId } : t));

  const remainingBefore: Track[] = [];
  const remainingAfter: Track[] = [];
  params.tracks.forEach((t, idx) => {
    if (blockIds.has(t.id)) return;
    if (idx < firstIndex) remainingBefore.push(t);
    else remainingAfter.push(t);
  });

  return {
    tracks: [...remainingBefore, groupTrack, ...groupedBlock, ...remainingAfter],
    groupTrackId,
  };
}

/**
 * Removes a group bus track and promotes direct children to its parent group (if nested) or root.
 */
export function ungroupTracks(tracks: Track[], groupTrackId: string): Track[] {
  const targetGroup = tracks.find((t) => t.id === groupTrackId);
  const promotedParentId = targetGroup?.groupId ?? null;
  return tracks
    .filter((t) => t.id !== groupTrackId)
    .map((t) => (t.groupId === groupTrackId ? { ...t, groupId: promotedParentId } : t));
}

/**
 * Filters arrangement/mixer tracks so children of any collapsed ancestor group are hidden cleanly.
 * Also excludes Return tracks (which render in their dedicated Return Bus section).
 */
export function getVisibleArrangementTracks(tracks: Track[], includeReturns: boolean = false): Track[] {
  const byId = new Map<string, Track>();
  for (const t of tracks) byId.set(t.id, t);

  const collapsedGroupIds = new Set<string>();
  for (const t of tracks) {
    if (isGroupTrack(t) && t.isGroupCollapsed) {
      collapsedGroupIds.add(t.id);
    }
  }

  return tracks.filter((t) => {
    if (!includeReturns && isReturnTrack(t)) return false;
    const ancestors = getAncestorGroupIds(t, tracks);
    return !ancestors.some((aid) => collapsedGroupIds.has(aid));
  });
}

/**
 * Returns the nesting depth (0 = root, 1 = inside 1 group, 2 = nested sub-group).
 */
export function getTrackNestingDepth(track: Track, allTracks: ReadonlyArray<Track>): number {
  return getAncestorGroupIds(track, allTracks).length;
}

/**
 * Cascades a group's color onto its child tracks (including nested descendants).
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
    if (includeChildren && isDescendantOfGroup(t, groupId, tracks)) {
      return { ...t, color };
    }
    return t;
  });
}
