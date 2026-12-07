/**
 * Pure Hybrid Ableton + FL Studio Mixer math, routing, and track-opening tab resolution helpers.
 */

import type { Track, TrackSendConfig } from '../types/daw';
import type { BottomDeckTabId } from './workspaceManager';

export type MixerLayoutMode = 'compact' | 'studio' | 'wide' | 'mini';

/**
 * Convert linear track/master gain (0..1.2) to musical dBFS (-Inf .. +1.6 dB).
 * Reference unity 0.0 dB sits at linear gain 1.0 (and default 0.85 ~= -1.4 dB).
 */
export function linearGainToDb(gain: number): number {
  if (!Number.isFinite(gain) || gain <= 0.0005) return -Infinity;
  return 20 * Math.log10(Math.max(0.0005, gain));
}

export function formatMixerDbReadout(gain: number): string {
  const db = linearGainToDb(gain);
  if (!Number.isFinite(db) || db <= -60) return '-inf';
  if (Math.abs(db) < 0.05) return '0.0';
  return `${db > 0 ? '+' : ''}${db.toFixed(1)}`;
}

/**
 * Format 0..100 meter percentage into an Ableton-style numerical dB peak readout (-60..+1.5).
 */
export function meterPercentToDbReadout(pct: number): string {
  if (!Number.isFinite(pct) || pct <= 0.5) return '-inf';
  const linear = Math.pow(Math.max(0, Math.min(100, pct)) / 100, 1 / 0.68);
  const db = 20 * Math.log10(Math.max(0.001, linear));
  if (db <= -59.5) return '-60';
  return db >= 0 ? `+${db.toFixed(1)}` : db.toFixed(1);
}

/**
 * Studio fader law: maps linear gain [0..1.2] <-> normalized fader height [0..1].
 * Places unity (1.0 / 0 dB) around ~84% and default 0.85 around ~74% for comfortable fine mix headroom.
 */
export function gainToFaderNormalized(gain: number): number {
  const clamped = Math.max(0, Math.min(1.2, Number.isFinite(gain) ? gain : 0));
  return Math.max(0, Math.min(1, Math.pow(clamped / 1.2, 0.58)));
}

export function faderNormalizedToGain(norm: number): number {
  const clamped = Math.max(0, Math.min(1, Number.isFinite(norm) ? norm : 0));
  const raw = 1.2 * Math.pow(clamped, 1 / 0.58);
  // Subtle magnetic detent at 1.0 (0 dB) and 0.85 (-1.4 dB default)
  if (Math.abs(raw - 1.0) < 0.015) return 1.0;
  return Math.max(0, Math.min(1.2, Number(raw.toFixed(3))));
}

/**
 * Computes 2x2 stereo routing matrix coefficients for WebAudio GainNodes,
 * combining FL-style Invert Phase, Swap L/R Stereo, and Stereo Separation (-1 mono .. +1 wide).
 */
export function computeStereoMatrixGains(opts: {
  phaseInvert?: boolean;
  swapStereo?: boolean;
  stereoSeparation?: number;
}): { ll: number; lr: number; rl: number; rr: number } {
  const polarity = opts.phaseInvert ? -1 : 1;
  const sep = Math.max(-1, Math.min(1, Number.isFinite(opts.stereoSeparation) ? opts.stereoSeparation! : 0));
  // Side gain multiplier: -1 -> 0 (pure mono), 0 -> 1 (bypass), +1 -> 1.65 (expanded stereo)
  const w = sep < 0 ? 1 + sep : 1 + sep * 0.65;
  const same = ((1 + w) * 0.5) * polarity;
  const cross = ((1 - w) * 0.5) * polarity;

  if (opts.swapStereo) {
    // Left output receives Right-dominated mix, Right output receives Left-dominated mix
    return {
      ll: cross,
      lr: same,
      rl: same,
      rr: cross,
    };
  }

  return {
    ll: same,
    lr: cross,
    rl: cross,
    rr: same,
  };
}

/**
 * Toggles an FL-Studio style send link from a track to any destination bus/track ID.
 */
export function toggleTrackSendLink(
  sends: Record<string, TrackSendConfig> | undefined,
  targetId: string,
  defaultLevel: number = 1.0
): Record<string, TrackSendConfig> {
  const next: Record<string, TrackSendConfig> = { ...(sends || {}) };
  const current = next[targetId];
  if (current && (current.level > 0.001 || current.isSidechain)) {
    delete next[targetId];
  } else {
    next[targetId] = {
      level: Math.max(0.05, Math.min(1.25, defaultLevel)),
      preFader: current?.preFader ?? false,
    };
  }
  return next;
}

/**
 * Resolves the single primary editor view to open when a track is DOUBLE-CLICKED.
 * Single-clicking a track only selects it; double-clicking opens its core view:
 * - Audio / Sample tracks -> Waveform / Simpler ('simpler') or Pitch/Vocal ('pitcheditor')
 * - Sequencer tracks -> Ultimate Sequencer ('sequencer')
 * - Drum tracks -> Drum Lanes ('drumlanes')
 * - Melodic MIDI / Key / Synth tracks -> Piano Roll ('piano')
 */
export function resolvePrimaryTabForTrackDoubleClick(
  track?: Pick<
    Track,
    'type' | 'instrumentType' | 'isSequencerTrack' | 'keyInstrumentId' | 'sampleBufferId' | 'drumPads'
  >,
  opts?: { clipKind?: 'audio' | 'midi'; openPitchEditor?: boolean }
): BottomDeckTabId {
  if (opts?.openPitchEditor) return 'pitcheditor';
  if (!track) return 'piano';
  if (opts?.clipKind === 'audio' || track.type === 'audio') return 'simpler';
  if (track.isSequencerTrack) return 'sequencer';
  if (track.instrumentType === 'sampler' || Boolean(track.sampleBufferId)) return 'simpler';
  if (track.instrumentType === 'drums' || Boolean(track.drumPads && track.drumPads.length > 0)) {
    return 'drumlanes';
  }
  return 'piano';
}
