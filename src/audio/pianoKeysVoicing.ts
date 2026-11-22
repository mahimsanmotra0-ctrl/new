/**
 * AbleMini Pi Audio OS — Set 1 Pianos & Keys Precision Voicing, Polyphony & Voice-Stealing Engine
 * Pure, runtime-agnostic DSP model shared across Browser Worklet, WebAudio Fallback, Offline Render,
 * and Desktop Rust Engine.
 */

import { KeyInstrumentId } from '../types/daw';

export type PianoKeysVoicingId =
  | 'concert_grand'
  | 'bright_pop'
  | 'soft_felt'
  | 'classic_rhodes'
  | 'wurlitzer'
  | 'fm_dx7'
  | 'clavinet';

export type PianoKeysSynthesisArchetype =
  | 'acoustic_grand'
  | 'acoustic_bright'
  | 'acoustic_felt'
  | 'rhodes_tine'
  | 'wurlitzer_reed'
  | 'dx7_fm'
  | 'clavinet_pluck';

export interface PartialSpec {
  multiplier: number;
  wave: 'sine' | 'triangle' | 'sawtooth' | 'square';
  gain: number;
  decaySec: number;
  detuneCents?: number;
}

export interface PianoKeysVoicingProfile {
  skinId: PianoKeysVoicingId;
  keyInstrumentId: KeyInstrumentId;
  soundfontId: string;
  name: string;
  gmBank: number;
  gmProgram: number;
  archetype: PianoKeysSynthesisArchetype;
  oscillatorType: 'sine' | 'triangle' | 'sawtooth' | 'square';
  attackSec: number;
  decaySec: number;
  sustainLevel: number;
  releaseSec: number;
  baseCutoffHz: number;
  velocityCutoffBoostHz: number;
  cutoffDecayTargetRatio: number;
  cutoffDecaySec: number;
  filterQ: number;
  highpassHz: number;
  warmthFreqHz: number;
  warmthShelfDb: number;
  presenceFreqHz: number;
  presenceShelfDb: number;
  harmonics: ReadonlyArray<PartialSpec>;
  tremoloRateHz: number;
  tremoloGainDepth: number;
  stereoAutoPanDepth: number;
  reedBarkAmount: number;
  fmRatio: number;
  fmIndexBase: number;
  fmIndexVelScale: number;
  fmDecaySec: number;
  chorusShimmerCents: number;
  reverbSendDefault: number;
  stereoWidth: number;
  velocityCurveExponent: number;
}

export const SET1_PIANO_VOICING_PROFILES: ReadonlyArray<PianoKeysVoicingProfile> = [
  {
    skinId: 'concert_grand',
    keyInstrumentId: 'grand_piano',
    soundfontId: 'gm_0_grand_piano',
    name: 'Concert Grand Piano',
    gmBank: 0,
    gmProgram: 0,
    archetype: 'acoustic_grand',
    oscillatorType: 'triangle',
    attackSec: 0.0045,
    decaySec: 1.65,
    sustainLevel: 0.34,
    releaseSec: 0.48,
    baseCutoffHz: 1450,
    velocityCutoffBoostHz: 11800,
    cutoffDecayTargetRatio: 0.36,
    cutoffDecaySec: 1.35,
    filterQ: 0.85,
    highpassHz: 32,
    warmthFreqHz: 210,
    warmthShelfDb: 1.8,
    presenceFreqHz: 2800,
    presenceShelfDb: 1.2,
    harmonics: [
      { multiplier: 2.0008, wave: 'sine', gain: 0.34, decaySec: 1.25, detuneCents: 1.4 },
      { multiplier: 3.0018, wave: 'sine', gain: 0.16, decaySec: 0.85, detuneCents: -1.6 },
      { multiplier: 4.003, wave: 'sine', gain: 0.08, decaySec: 0.45 },
    ],
    tremoloRateHz: 0,
    tremoloGainDepth: 0,
    stereoAutoPanDepth: 0.16,
    reedBarkAmount: 0,
    fmRatio: 0,
    fmIndexBase: 0,
    fmIndexVelScale: 0,
    fmDecaySec: 0,
    chorusShimmerCents: 0,
    reverbSendDefault: 0.28,
    stereoWidth: 0.72,
    velocityCurveExponent: 1.28,
  },
  {
    skinId: 'bright_pop',
    keyInstrumentId: 'bright_pop_piano',
    soundfontId: 'gm_1_bright_piano',
    name: 'Bright Pop Piano',
    gmBank: 0,
    gmProgram: 1,
    archetype: 'acoustic_bright',
    oscillatorType: 'triangle',
    attackSec: 0.003,
    decaySec: 1.25,
    sustainLevel: 0.38,
    releaseSec: 0.38,
    baseCutoffHz: 3200,
    velocityCutoffBoostHz: 13800,
    cutoffDecayTargetRatio: 0.45,
    cutoffDecaySec: 1.05,
    filterQ: 1.15,
    highpassHz: 55,
    warmthFreqHz: 240,
    warmthShelfDb: -0.6,
    presenceFreqHz: 3400,
    presenceShelfDb: 3.8,
    harmonics: [
      { multiplier: 2.001, wave: 'triangle', gain: 0.46, decaySec: 1.1, detuneCents: 2.2 },
      { multiplier: 3.002, wave: 'sine', gain: 0.26, decaySec: 0.78, detuneCents: -2.0 },
      { multiplier: 4.004, wave: 'sine', gain: 0.14, decaySec: 0.42 },
    ],
    tremoloRateHz: 0,
    tremoloGainDepth: 0,
    stereoAutoPanDepth: 0.18,
    reedBarkAmount: 0,
    fmRatio: 0,
    fmIndexBase: 0,
    fmIndexVelScale: 0,
    fmDecaySec: 0,
    chorusShimmerCents: 0,
    reverbSendDefault: 0.24,
    stereoWidth: 0.68,
    velocityCurveExponent: 1.12,
  },
  {
    skinId: 'soft_felt',
    keyInstrumentId: 'upright_felt',
    soundfontId: 'gm_3_felt_piano',
    name: 'Soft Felt / Upright Piano',
    gmBank: 0,
    gmProgram: 3,
    archetype: 'acoustic_felt',
    oscillatorType: 'sine',
    attackSec: 0.016,
    decaySec: 1.45,
    sustainLevel: 0.3,
    releaseSec: 0.46,
    baseCutoffHz: 780,
    velocityCutoffBoostHz: 1650,
    cutoffDecayTargetRatio: 0.55,
    cutoffDecaySec: 1.15,
    filterQ: 0.65,
    highpassHz: 42,
    warmthFreqHz: 260,
    warmthShelfDb: 3.2,
    presenceFreqHz: 3500,
    presenceShelfDb: -5.5,
    harmonics: [
      { multiplier: 2.0005, wave: 'sine', gain: 0.16, decaySec: 0.72 },
      { multiplier: 3.001, wave: 'sine', gain: 0.04, decaySec: 0.35 },
    ],
    tremoloRateHz: 0,
    tremoloGainDepth: 0,
    stereoAutoPanDepth: 0.08,
    reedBarkAmount: 0,
    fmRatio: 0,
    fmIndexBase: 0,
    fmIndexVelScale: 0,
    fmDecaySec: 0,
    chorusShimmerCents: 0,
    reverbSendDefault: 0.34,
    stereoWidth: 0.36,
    velocityCurveExponent: 1.38,
  },
  {
    skinId: 'classic_rhodes',
    keyInstrumentId: 'electric_piano',
    soundfontId: 'gm_4_rhodes_ep',
    name: 'Classic Rhodes EP',
    gmBank: 0,
    gmProgram: 4,
    archetype: 'rhodes_tine',
    oscillatorType: 'sine',
    attackSec: 0.006,
    decaySec: 1.75,
    sustainLevel: 0.36,
    releaseSec: 0.56,
    baseCutoffHz: 1800,
    velocityCutoffBoostHz: 4600,
    cutoffDecayTargetRatio: 0.48,
    cutoffDecaySec: 0.9,
    filterQ: 1.0,
    highpassHz: 45,
    warmthFreqHz: 280,
    warmthShelfDb: 3.4,
    presenceFreqHz: 2400,
    presenceShelfDb: 1.6,
    harmonics: [
      { multiplier: 2.0, wave: 'sine', gain: 0.24, decaySec: 0.95 },
      { multiplier: 7.0, wave: 'sine', gain: 0.14, decaySec: 0.14 },
    ],
    tremoloRateHz: 4.1,
    tremoloGainDepth: 0.18,
    stereoAutoPanDepth: 0.36,
    reedBarkAmount: 0.1,
    fmRatio: 3.0,
    fmIndexBase: 0.25,
    fmIndexVelScale: 0.85,
    fmDecaySec: 0.16,
    chorusShimmerCents: 3.5,
    reverbSendDefault: 0.32,
    stereoWidth: 0.78,
    velocityCurveExponent: 1.24,
  },
  {
    skinId: 'wurlitzer',
    keyInstrumentId: 'wurlitzer_ep',
    soundfontId: 'gm_5_wurlitzer_ep',
    name: 'Wurlitzer EP',
    gmBank: 0,
    gmProgram: 5,
    archetype: 'wurlitzer_reed',
    oscillatorType: 'triangle',
    attackSec: 0.0045,
    decaySec: 1.3,
    sustainLevel: 0.32,
    releaseSec: 0.44,
    baseCutoffHz: 2200,
    velocityCutoffBoostHz: 5200,
    cutoffDecayTargetRatio: 0.44,
    cutoffDecaySec: 0.7,
    filterQ: 1.75,
    highpassHz: 75,
    warmthFreqHz: 310,
    warmthShelfDb: 1.4,
    presenceFreqHz: 1950,
    presenceShelfDb: 3.2,
    harmonics: [
      { multiplier: 2.002, wave: 'sawtooth', gain: 0.32, decaySec: 0.55 },
      { multiplier: 3.001, wave: 'sine', gain: 0.18, decaySec: 0.28 },
    ],
    tremoloRateHz: 5.4,
    tremoloGainDepth: 0.22,
    stereoAutoPanDepth: 0.2,
    reedBarkAmount: 0.68,
    fmRatio: 0,
    fmIndexBase: 0,
    fmIndexVelScale: 0,
    fmDecaySec: 0,
    chorusShimmerCents: 0,
    reverbSendDefault: 0.26,
    stereoWidth: 0.54,
    velocityCurveExponent: 1.18,
  },
  {
    skinId: 'fm_dx7',
    keyInstrumentId: 'fm_digital_ep',
    soundfontId: 'gm_5_fm_piano',
    name: 'FM Digital EP (DX7 Style)',
    gmBank: 8,
    gmProgram: 5,
    archetype: 'dx7_fm',
    oscillatorType: 'sine',
    attackSec: 0.003,
    decaySec: 1.9,
    sustainLevel: 0.38,
    releaseSec: 0.62,
    baseCutoffHz: 5600,
    velocityCutoffBoostHz: 8600,
    cutoffDecayTargetRatio: 0.62,
    cutoffDecaySec: 1.1,
    filterQ: 0.85,
    highpassHz: 48,
    warmthFreqHz: 250,
    warmthShelfDb: 0.8,
    presenceFreqHz: 4800,
    presenceShelfDb: 2.4,
    harmonics: [
      { multiplier: 2.0, wave: 'sine', gain: 0.22, decaySec: 0.85, detuneCents: 4.5 },
      { multiplier: 1.0, wave: 'sine', gain: 0.26, decaySec: 1.5, detuneCents: -5.5 },
    ],
    tremoloRateHz: 0,
    tremoloGainDepth: 0,
    stereoAutoPanDepth: 0.12,
    reedBarkAmount: 0,
    fmRatio: 14.0,
    fmIndexBase: 1.35,
    fmIndexVelScale: 3.15,
    fmDecaySec: 0.24,
    chorusShimmerCents: 6.2,
    reverbSendDefault: 0.3,
    stereoWidth: 0.86,
    velocityCurveExponent: 1.16,
  },
  {
    skinId: 'clavinet',
    keyInstrumentId: 'harpsichord_clav',
    soundfontId: 'gm_7_clavinet',
    name: 'Clavinet',
    gmBank: 0,
    gmProgram: 7,
    archetype: 'clavinet_pluck',
    oscillatorType: 'sawtooth',
    attackSec: 0.002,
    decaySec: 0.38,
    sustainLevel: 0.12,
    releaseSec: 0.16,
    baseCutoffHz: 4200,
    velocityCutoffBoostHz: 8400,
    cutoffDecayTargetRatio: 0.16,
    cutoffDecaySec: 0.18,
    filterQ: 2.6,
    highpassHz: 185,
    warmthFreqHz: 220,
    warmthShelfDb: -1.5,
    presenceFreqHz: 2600,
    presenceShelfDb: 4.2,
    harmonics: [
      { multiplier: 2.0, wave: 'square', gain: 0.34, decaySec: 0.22 },
      { multiplier: 3.0, wave: 'sine', gain: 0.14, decaySec: 0.14 },
    ],
    tremoloRateHz: 0,
    tremoloGainDepth: 0,
    stereoAutoPanDepth: 0.05,
    reedBarkAmount: 0.16,
    fmRatio: 0,
    fmIndexBase: 0,
    fmIndexVelScale: 0,
    fmDecaySec: 0,
    chorusShimmerCents: 0,
    reverbSendDefault: 0.16,
    stereoWidth: 0.4,
    velocityCurveExponent: 1.08,
  },
];

const BY_SKIN = new Map<string, PianoKeysVoicingProfile>(
  SET1_PIANO_VOICING_PROFILES.map((p) => [p.skinId, p])
);
const BY_KEY_ID = new Map<string, PianoKeysVoicingProfile>(
  SET1_PIANO_VOICING_PROFILES.map((p) => [p.keyInstrumentId, p])
);
const BY_SOUNDFONT_ID = new Map<string, PianoKeysVoicingProfile>(
  SET1_PIANO_VOICING_PROFILES.map((p) => [p.soundfontId, p])
);

export function resolveSet1VoicingProfile(opts: {
  skinId?: string | null;
  keyInstrumentId?: string | null;
  soundfontInstrumentId?: string | null;
  gmBank?: number | null;
  gmProgram?: number | null;
}): PianoKeysVoicingProfile | null {
  if (opts.skinId && BY_SKIN.has(opts.skinId)) {
    return BY_SKIN.get(opts.skinId)!;
  }
  if (opts.keyInstrumentId && BY_KEY_ID.has(opts.keyInstrumentId)) {
    return BY_KEY_ID.get(opts.keyInstrumentId)!;
  }
  if (opts.soundfontInstrumentId && BY_SOUNDFONT_ID.has(opts.soundfontInstrumentId)) {
    return BY_SOUNDFONT_ID.get(opts.soundfontInstrumentId)!;
  }
  if (typeof opts.gmProgram === 'number') {
    const bank = opts.gmBank ?? 0;
    const exact = SET1_PIANO_VOICING_PROFILES.find(
      (p) => p.gmProgram === opts.gmProgram && p.gmBank === bank
    );
    if (exact) return exact;
    const byProg = SET1_PIANO_VOICING_PROFILES.find((p) => p.gmProgram === opts.gmProgram);
    if (byProg) return byProg;
  }
  return null;
}

export function computeDynamicNoteCutoffHz(
  profile: PianoKeysVoicingProfile,
  pitchMidi: number,
  velocity01: number,
  cutoffOverrideHz?: number
): number {
  const vel = Math.max(0.05, Math.min(1, velocity01));
  const freq = 440 * Math.pow(2, (pitchMidi - 69) / 12);
  // Key-tracking gently opens higher octaves so upper notes retain sparkle
  const keyTrackBoost = Math.max(0, freq - 180) * (profile.archetype === 'acoustic_felt' ? 0.45 : 1.75);
  const raw = profile.baseCutoffHz + profile.velocityCutoffBoostHz * Math.pow(vel, 1.15) + keyTrackBoost;
  const maxCeiling =
    typeof cutoffOverrideHz === 'number' && cutoffOverrideHz > 80
      ? Math.max(220, Math.min(18500, cutoffOverrideHz))
      : 18000;
  // Soft felt honors lowpass intimacy even if default track cutoff is 16k
  if (typeof cutoffOverrideHz === 'number' && cutoffOverrideHz > 80 && cutoffOverrideHz < 15500) {
    return Math.max(260, Math.min(maxCeiling, raw));
  }
  return Math.max(260, Math.min(18000, raw));
}

export function computeDynamicGain(profile: PianoKeysVoicingProfile, velocity01: number): number {
  const v = Math.max(0.02, Math.min(1, velocity01));
  return Math.pow(v, profile.velocityCurveExponent) * 0.62;
}

export function computeWurlitzerBarkDrive(
  profile: PianoKeysVoicingProfile,
  velocity01: number
): number {
  if (profile.reedBarkAmount <= 0.01) return 0;
  const v = Math.max(0, Math.min(1, velocity01));
  // Gentle nonlinear threshold: sweet at soft touches, punchy bark above velocity ~0.42
  const barkNormalized = Math.max(0, (v - 0.32) / 0.68);
  return profile.reedBarkAmount * Math.pow(barkNormalized, 1.45);
}

export function buildAsymmetricBarkCurve(
  drive01: number,
  length: number = 512
): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(new ArrayBuffer(length * 4));
  const k = Math.max(0, drive01) * 5.2;
  for (let i = 0; i < length; i++) {
    const x = (i * 2) / (length - 1) - 1;
    if (k <= 0.02) {
      curve[i] = x;
    } else {
      // Slightly asymmetrical reed saturation adds even-order harmonic warmth + bite
      const bias = 0.08 * drive01;
      const shaped = Math.tanh((x + bias) * (1 + k)) - Math.tanh(bias * (1 + k));
      const norm = 1 / Math.max(0.5, Math.tanh(1 + k));
      curve[i] = Math.max(-1, Math.min(1, shaped * norm));
    }
  }
  return curve;
}

export function computeKeyClickVelocity(normalizedY: number, sensitivityPct: number): number {
  const y = Math.max(0, Math.min(1, normalizedY));
  const sens = Math.max(0, Math.min(100, sensitivityPct)) / 100;
  // Upper area near fallboard = softer touch (48), bottom edge = stronger accent (124)
  const raw = 48 + y * 76;
  const fixedCenter = 100;
  return Math.max(18, Math.min(127, Math.round(fixedCenter + (raw - fixedCenter) * sens)));
}

export function stepSmoothedParameter(current: number, target: number, coeff: number): number {
  const c = Math.max(0, Math.min(1, coeff));
  const next = current + (target - current) * c;
  if (Math.abs(target - next) < 1e-6) return target;
  return next;
}

export type AudioRuntimeMode = 'desktop_native' | 'sf3_worklet' | 'webaudio_fallback';

export function selectAudioRuntimeMode(opts: {
  isElectronNative: boolean;
  sf3Ready: boolean;
}): AudioRuntimeMode {
  if (opts.isElectronNative) return 'desktop_native';
  if (opts.sf3Ready) return 'sf3_worklet';
  return 'webaudio_fallback';
}

export interface TrackedVoiceEntry {
  key: string;
  trackId: string;
  pitch: number;
  velocity: number;
  startedAtSeq: number;
  isReleased: boolean;
  isSustained: boolean;
  source: 'live' | 'timeline';
}

export interface ActiveNoteSnapshot {
  velocity: number;
  sustained: boolean;
  isReleased: boolean;
  source: 'live' | 'timeline';
}

/**
 * Deterministic polyphony manager enforcing:
 * - Capped polyphony (low-end PC safe, default 24 simultaneous voices)
 * - Graceful voice stealing (retrigger same key -> oldest released -> oldest sustained -> oldest active)
 * - CC 64 Sustain Pedal hold + runaway voice cap while pedal held
 * - Fast O(1)-ish active note snapshot per track for 60 FPS UI key animations
 */
export class VoicePoolTracker {
  private readonly maxVoices: number;
  private readonly maxSustainedPerTrack: number;
  private seqCounter: number = 0;
  private voices: Map<string, TrackedVoiceEntry> = new Map();
  private sustainedTracks: Set<string> = new Set();

  constructor(maxVoices: number = 24, maxSustainedPerTrack: number = 16) {
    this.maxVoices = Math.max(4, maxVoices);
    this.maxSustainedPerTrack = Math.max(4, maxSustainedPerTrack);
  }

  public isSustainHeld(trackId: string): boolean {
    return this.sustainedTracks.has(trackId);
  }

  public allocateVoice(
    key: string,
    trackId: string,
    pitch: number,
    velocity: number,
    source: 'live' | 'timeline' = 'live'
  ): { stolenKeys: string[] } {
    const stolenKeys: string[] = [];

    if (this.voices.has(key)) {
      this.voices.delete(key);
      stolenKeys.push(key);
    }

    while (this.voices.size >= this.maxVoices) {
      const victim = this.pickStealCandidate();
      if (!victim) break;
      this.voices.delete(victim.key);
      stolenKeys.push(victim.key);
    }

    this.voices.set(key, {
      key,
      trackId,
      pitch: Math.round(pitch),
      velocity: Math.max(1, Math.min(127, Math.round(velocity))),
      startedAtSeq: ++this.seqCounter,
      isReleased: false,
      isSustained: false,
      source,
    });

    return { stolenKeys };
  }

  private pickStealCandidate(): TrackedVoiceEntry | null {
    let best: TrackedVoiceEntry | null = null;
    let bestRank = -1;
    // Higher rank = better candidate to steal:
    // Rank 2: already releasing
    // Rank 1: sustained by pedal
    // Rank 0: actively held key
    for (const v of this.voices.values()) {
      const rank = v.isReleased ? 2 : v.isSustained ? 1 : 0;
      if (rank > bestRank || (rank === bestRank && best && v.startedAtSeq < best.startedAtSeq)) {
        bestRank = rank;
        best = v;
      } else if (!best) {
        bestRank = rank;
        best = v;
      }
    }
    return best;
  }

  /**
   * Handles NoteOff with optional CC 64 deferral for live (time === 0) notes.
   * Returns keys that should actually enter release envelope now (if pedal isn't holding them,
   * or if too many sustained notes have stacked up).
   */
  public requestRelease(
    key: string,
    trackId: string,
    isImmediateLiveRelease: boolean
  ): { releaseKeys: string[]; heldByPedal: boolean } {
    const entry = this.voices.get(key);
    if (!entry) {
      return { releaseKeys: [key], heldByPedal: false };
    }

    if (isImmediateLiveRelease && this.sustainedTracks.has(trackId)) {
      entry.isSustained = true;
      entry.isReleased = false;
      const trimmed: string[] = [];
      const sustainedForTrack = Array.from(this.voices.values())
        .filter((v) => v.trackId === trackId && v.isSustained && !v.isReleased)
        .sort((a, b) => a.startedAtSeq - b.startedAtSeq);

      while (sustainedForTrack.length > this.maxSustainedPerTrack) {
        const oldest = sustainedForTrack.shift();
        if (oldest) {
          oldest.isSustained = false;
          oldest.isReleased = true;
          trimmed.push(oldest.key);
        }
      }
      return { releaseKeys: trimmed, heldByPedal: true };
    }

    entry.isSustained = false;
    entry.isReleased = true;
    return { releaseKeys: [key], heldByPedal: false };
  }

  public setSustain(trackId: string, held: boolean): string[] {
    if (held) {
      this.sustainedTracks.add(trackId);
      return [];
    }
    this.sustainedTracks.delete(trackId);
    const toRelease: string[] = [];
    for (const v of this.voices.values()) {
      if (v.trackId === trackId && v.isSustained && !v.isReleased) {
        v.isSustained = false;
        v.isReleased = true;
        toRelease.push(v.key);
      }
    }
    return toRelease;
  }

  public removeVoice(key: string): void {
    this.voices.delete(key);
  }

  public clearTrack(trackId: string): void {
    this.sustainedTracks.delete(trackId);
    for (const [k, v] of this.voices.entries()) {
      if (v.trackId === trackId) {
        this.voices.delete(k);
      }
    }
  }

  public clearAll(): void {
    this.sustainedTracks.clear();
    this.voices.clear();
  }

  public getVoiceCount(): number {
    return this.voices.size;
  }

  public getActiveNotesForTrack(trackId: string): Map<number, ActiveNoteSnapshot> {
    const out = new Map<number, ActiveNoteSnapshot>();
    for (const v of this.voices.values()) {
      if (v.trackId !== trackId || v.isReleased) continue;
      const existing = out.get(v.pitch);
      if (!existing || (!v.isSustained && existing.sustained) || v.velocity > existing.velocity) {
        out.set(v.pitch, {
          velocity: v.velocity,
          sustained: v.isSustained,
          isReleased: v.isReleased,
          source: v.source,
        });
      }
    }
    return out;
  }
}
