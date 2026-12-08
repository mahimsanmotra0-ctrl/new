/**
 * Built-In Pitch, Vocal & Audio-Note Blob Editor — Typed State Schema
 * Designed for seamless React Canvas editing + native Rust DSP (Antigravity pYIN/PSOLA) binding.
 */

export type PitchAlgorithmMode =
  | 'melodic_vocal'
  | 'polyphonic_dna'
  | 'bass_808'
  | 'percussive_drop'
  | 'universal_complex';

export type PitchScaleModeId =
  | 'chromatic'
  | 'major'
  | 'minor'
  | 'harmonicMinor'
  | 'melodicMinor'
  | 'dorian'
  | 'phrygian'
  | 'mixolydian'
  | 'pentatonicMinor'
  | 'pentatonicMajor'
  | 'ragaBhairav'
  | 'ragaYaman'
  | 'justIntonation';

export type PitchEditorTool =
  | 'smart'
  | 'pitch_drift_formant'
  | 'blade'
  | 'time_warp'
  | 'pencil'
  | 'scale_brush';

export type PitchSubMode = 'pitch' | 'drift' | 'formant';

export type HarmonyVoicePresetId =
  | 'third_up'
  | 'fifth_up'
  | 'third_down'
  | 'octave_down'
  | 'double_lr';

export type GraillonEngineMode = 'g2' | 'g3' | 'i2';

export interface GraillonVocalConfig {
  enabled: boolean;
  engineMode: GraillonEngineMode;
  presetName: string;
  /** 0..150 ms smoothing/slew time between pitch transitions */
  inertiaMs: number;
  /** 0..100 % correction intensity toward enabled 12-note matrix pitch classes */
  snapAmount: number;
  /** 12-element C..B note snap matrix */
  noteMatrix: boolean[];
  /** Static pitch shift (-12..+12 semitones) */
  pitchShiftSt: number;
  /** Independent global formant shift (-12..+12 semitones) */
  formantShiftSt: number;
  /** Preserve vocal throat resonance while shifting pitch */
  preserveFormants: boolean;
  /** Sub-octave blend level 0..100% */
  subOctaveMix: number;
  /** Sub-octave interval (-12 or -24 st) */
  subOctaveDepth: -12 | -24;
  /** Pitch-Tracking Modulation (ring/FM locked to vocal F0) 0..100% */
  ptmAmount: number;
  /** PTM harmonic tone cutoff Hz (400..12000) */
  ptmToneHz: number;
  /** Vocal Doubler L/R thickness 0..100% */
  doublerMix: number;
  /** Stereo Chorus shimmer 0..100% */
  chorusMix: number;
  /** Warm hip-hop/vintage tube preamp drive 0..100% */
  preampDrive: number;
  /** Fast FET + Opto hybrid compressor leveler 0..100% */
  fetOptoComp: number;
  /** Feedback vocal gate threshold (-60..0 dB) */
  gateThresholdDb: number;
  /** Low-cut high-pass filter Hz (20..300) */
  lowCutHz: number;
  /** Lo-Fi bitcrusher crunch 0..100% */
  bitcrusherAmount: number;
  /** Master dry/wet mix 0..100% */
  dryWetMix: number;
}

export interface PitchTracePoint {
  /** Time offset relative to blob startTime (seconds) */
  tRelSec: number;
  /** Continuous fractional MIDI note (e.g. 60.24 = C4 + 24 cents) */
  midiPitch: number;
  /** Normalized amplitude 0..1 */
  amplitude: number;
}

export interface TimeAnchorPin {
  id: string;
  /** Normalized position 0.05..0.95 inside blob */
  relNorm: number;
  /** Warped absolute target time inside clip (seconds) */
  targetTimeSec: number;
  /** Original unwarped absolute time inside clip (seconds) */
  originalTimeSec: number;
}

export interface NoteBlob {
  id: string;
  /** Start time within clip (seconds) */
  startTime: number;
  /** Duration of blob (seconds) */
  duration: number;
  /** Detected fundamental frequency in Hz */
  detectedPitchHz: number;
  /** Target quantized MIDI note (e.g. 60 = C4) */
  targetMidiNote: number;
  /** Per-blob fine offset in cents (-100..+100 or extended) */
  centsOffset: number;
  /** Independent formant shift in semitones (-12..+12) */
  formantShiftSt: number;
  /** Per-blob vibrato depth multiplier (-1..+2 where 1 = 100%, 0 = flat, -1 = inverted) */
  vibratoScale: number;
  /** Per-blob pitch drift correction scale (0..1 where 1 = full drift removal) */
  driftScale: number;
  /** Entry transition/glide curve ms (0..250) */
  transitionInMs: number;
  /** Exit transition/glide curve ms (0..250) */
  transitionOutMs: number;
  /** Per-blob level adjustment in dB (-24..+18) */
  gainDb: number;
  /** True for breath/consonant/sibilant bursts ("s", "t", "ch", breath) */
  isSibilant: boolean;
  /** Confidence of pitch/sibilance classification (0..1) */
  classificationConfidence?: number;
  /** Voice layer index for Polyphonic DNA stacked chords (0 = root/top, 1..n = harmony voices) */
  voiceIndex?: number;
  /** Internal slip/phase offset in seconds */
  internalSlipSec?: number;
  /** Normalized amplitude contour samples along blob duration (0..1) */
  volumeEnvelope: number[];
  /** Dense pitch curve samples along blob duration */
  pitchTracePoints: PitchTracePoint[];
  /** Timing warp anchor pins inside the blob */
  timeAnchors: TimeAnchorPin[];
}

export interface PitchScaleConfig {
  /** Root note 0..11 (0 = C, 1 = C#, ...) */
  root: number;
  scaleId: PitchScaleModeId;
  scaleSnap: boolean;
  highlightInScale: boolean;
  /** Master reference tuning A4 in Hz (415..466, default 440) */
  referenceTuneHz: number;
  /** Custom Just Intonation / microtonal cent offsets per 12-tone degree */
  customJustIntonationCents?: number[];
}

export interface PitchEditorMacros {
  /** 0..100% pull average blob pitch center to target note */
  pitchCenter: number;
  /** 0..100% reduce slow pitch sagging/drift while preserving rapid vibrato */
  pitchDrift: number;
  /** -100..+200% scale natural vocal vibrato depth */
  vibratoScale: number;
  /** 0..100% speed/crispness of inter-note glide/portamento */
  transitionSpeed: number;
  /** 0..100% high-frequency de-esser attenuation on sibilant/breath blobs */
  deEssAmount?: number;
  /** -36..+6 dB global level trim for breath/sibilant segments */
  breathGainDb?: number;
  /** Preserve natural throat formants automatically when shifting pitch */
  formantPreserve?: boolean;
}

export interface PitchChordSlot {
  id: string;
  startTimeSec: number;
  durationSec: number;
  label: string;
  root: number;
  chordToneSemitones: number[];
}

export interface PitchEditorSessionState {
  clipId: string;
  trackId: string;
  clipKind: 'audio' | 'midi';
  clipName: string;
  bufferId?: string;
  originalBufferId?: string;
  committedBufferId?: string;
  committedAt?: number;
  durationSec: number;
  startBeat: number;
  durationBeats: number;
  algorithmMode: PitchAlgorithmMode;
  scaleConfig: PitchScaleConfig;
  globalMacros: PitchEditorMacros;
  activeTool: PitchEditorTool;
  tool2SubMode: PitchSubMode;
  pencilSmoothing: number; // 0..100
  slavedSync: boolean;
  loopSelection: boolean;
  auditionEnabled: boolean;
  noteAssignmentMode: boolean;
  ghostReferenceTrackId: string | null;
  chordProgression: PitchChordSlot[];
  blobs: NoteBlob[];
  undoStack: NoteBlob[][];
  redoStack: NoteBlob[][];
  graillonFx?: GraillonVocalConfig;
}

export interface PitchBlobHandleHit {
  blobId: string;
  handleType:
    | 'body'
    | 'left'
    | 'right'
    | 'topGain'
    | 'bottomSlip'
    | 'vibratoLeft'
    | 'vibratoRight'
    | 'formantRight'
    | 'rampIn'
    | 'rampOut'
    | 'timeAnchor'
    | 'splitBoundary';
  anchorId?: string;
  neighborBlobId?: string;
}

export interface PitchEditorInspectorSnapshot {
  blobId: string | null;
  noteName: string;
  centsOffset: number;
  detectedHz: number;
  formantShiftSt: number;
  gainDb: number;
  vibratoPct: number;
  driftPct: number;
  startTimeSec: number;
  durationSec: number;
  isSibilant: boolean;
  voiceCount: number;
}

export interface PitchEditorBridgeApi {
  getSessionState: () => PitchEditorSessionState | null;
  setAlgorithmMode: (mode: PitchAlgorithmMode) => void;
  replaceBlobsFromNativeHost: (blobs: NoteBlob[], algorithmMode?: PitchAlgorithmMode) => void;
  updateMacros: (patch: Partial<PitchEditorMacros>) => void;
}
