/**
 * Pure workspace layout math & track-type deck tab filtering helpers.
 */

import type { Track } from '../types/daw';
import type { BottomDeckTabId } from './workspaceManager';

export const MIN_TRACK_CONTROLS_WIDTH_PX = 210;
export const MAX_TRACK_CONTROLS_WIDTH_PX = 440;
export const DEFAULT_TRACK_CONTROLS_WIDTH_PX = 316;

export const MIN_BOTTOM_INSPECTOR_WIDTH_PX = 280;
export const MAX_BOTTOM_INSPECTOR_WIDTH_PX = 760;
export const DEFAULT_BOTTOM_INSPECTOR_WIDTH_PX = 460;

export function clampTrackControlsWidth(width: number): number {
  if (!Number.isFinite(width)) return DEFAULT_TRACK_CONTROLS_WIDTH_PX;
  return Math.max(MIN_TRACK_CONTROLS_WIDTH_PX, Math.min(MAX_TRACK_CONTROLS_WIDTH_PX, Math.round(width)));
}

export function clampBottomInspectorWidth(width: number, viewportWidth?: number): number {
  if (!Number.isFinite(width)) return DEFAULT_BOTTOM_INSPECTOR_WIDTH_PX;
  const dynamicMax = viewportWidth
    ? Math.max(MIN_BOTTOM_INSPECTOR_WIDTH_PX + 40, Math.min(MAX_BOTTOM_INSPECTOR_WIDTH_PX, Math.round(viewportWidth * 0.68)))
    : MAX_BOTTOM_INSPECTOR_WIDTH_PX;
  return Math.max(MIN_BOTTOM_INSPECTOR_WIDTH_PX, Math.min(dynamicMax, Math.round(width)));
}

/**
 * Returns the tabs allowed in the bottom deck for the selected track.
 * Crucially, pure loaded audio tracks (`type === 'audio'`) stay focused on
 * Audio Waveform, FX Rack, and Spectrum (no Piano Roll / Sequencer / Drum Rack / Let's Play clutter).
 */
export function getAvailableTabsForTrack(
  track: Pick<Track, 'type' | 'instrumentType' | 'isSequencerTrack' | 'keyInstrumentId' | 'drumPads' | 'sampleBufferId'> | undefined,
  opts?: { isSpectrumTopCeiling?: boolean; isPianoKeysSet1?: boolean }
): BottomDeckTabId[] {
  const isSpectrumTopCeiling = Boolean(opts?.isSpectrumTopCeiling);

  if (!track) {
    return ['equalizer', 'spectrum'];
  }

  if (track.type === 'audio') {
    const audioTabs: BottomDeckTabId[] = ['simpler', 'pitcheditor', 'fx', 'equalizer'];
    if (!isSpectrumTopCeiling) audioTabs.push('spectrum');
    return audioTabs;
  }

  if (track.instrumentType === 'sampler' || Boolean(track.sampleBufferId)) {
    const samplerTabs: BottomDeckTabId[] = ['simpler', 'pitcheditor', 'piano', 'letsplay', 'fx', 'equalizer', 'modulators'];
    if (!isSpectrumTopCeiling) samplerTabs.push('spectrum');
    return samplerTabs;
  }

  if (track.instrumentType === 'drums' || Boolean(track.drumPads && track.drumPads.length > 0)) {
    const drumTabs: BottomDeckTabId[] = ['drumlanes', 'piano', 'letsplay', 'drumrack', 'sequencer', 'pitcheditor', 'fx', 'equalizer', 'modulators'];
    if (!isSpectrumTopCeiling) drumTabs.push('spectrum');
    return drumTabs;
  }

  if (track.keyInstrumentId || opts?.isPianoKeysSet1) {
    const keyTabs: BottomDeckTabId[] = ['letsplay', 'piano', 'pitcheditor', 'instrument', 'fx', 'equalizer', 'modulators'];
    if (!isSpectrumTopCeiling) keyTabs.push('spectrum');
    return keyTabs;
  }

  const synthTabs: BottomDeckTabId[] = ['sequencer', 'piano', 'pitcheditor', 'letsplay', 'fx', 'equalizer', 'modulators'];
  if (!isSpectrumTopCeiling) synthTabs.push('spectrum');
  return synthTabs;
}
