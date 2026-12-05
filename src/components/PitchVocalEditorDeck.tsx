import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Anchor,
  Brush,
  CheckCircle2,
  Disc3,
  GitBranch,
  Layers,
  Link2,
  MousePointer,
  Music,
  PenTool,
  Redo2,
  RefreshCw,
  Scissors,
  Sliders,
  Sparkles,
  Undo2,
  Volume2,
  Wand2,
} from 'lucide-react';
import { AudioEngine } from '../audio/AudioEngine';
import { AudioClipData, MidiNote, Track } from '../types/daw';
import {
  GraillonEngineMode,
  GraillonVocalConfig,
  HarmonyVoicePresetId,
  NoteBlob,
  PitchAlgorithmMode,
  PitchChordSlot,
  PitchEditorBridgeApi,
  PitchEditorInspectorSnapshot,
  PitchEditorMacros,
  PitchEditorSessionState,
  PitchEditorTool,
  PitchScaleConfig,
  PitchScaleModeId,
  PitchSubMode,
} from '../types/pitchEditor';
import {
  buildNoteMatrixFromScale,
  createDefaultGraillonConfig,
  DEFAULT_GRAILLON_CONFIG,
  GRAILLON_ENGINE_CHARACTERS,
  GRAILLON_FACTORY_PRESETS,
} from '../utils/graillonDsp';
import { NOTE_ROOT_NAMES } from '../utils/pianoRollFreehandSketch';
import {
  alignBlobsToReferenceBlobs,
  cloneBlobsForUndo,
  createDefaultChordProgression,
  createDefaultPitchScaleConfig,
  DEFAULT_PITCH_MACROS,
  extractBlobsToMidiNotes,
  formatMidiNoteLabel,
  generateHarmonyVoiceBlobs,
  HarmonyTrackSpec,
  mapProjectScaleToPitchScaleId,
  midiToHzWithRef,
  PITCH_SCALE_DEFINITIONS,
  snapMidiToPitchScale,
} from '../utils/pitchEditorMath';
import {
  analyzeMidiNotesToNoteBlobs,
  analyzePcmToNoteBlobs,
  inferAlgorithmForTrackName,
  renderEditedBlobsToPcmChannels,
} from '../utils/pitchDetection';
import { GraillonWheelConsole } from './GraillonWheelConsole';
import { PitchEditorCanvas } from './PitchEditorCanvas';
import { RotaryKnob } from './RotaryKnob';

declare global {
  interface Window {
    __ABLEMINI_PITCH_EDITOR__?: PitchEditorBridgeApi;
  }
}

const ALGORITHM_MODES: Array<{ id: PitchAlgorithmMode; label: string; short: string }> = [
  { id: 'melodic_vocal', label: 'Melodic Vocal', short: 'Melodic Vocal' },
  { id: 'polyphonic_dna', label: 'Polyphonic DNA (Chords/Guitar)', short: 'Polyphonic DNA' },
  { id: 'bass_808', label: 'Bass / 808 Sub', short: 'Bass / 808' },
  { id: 'percussive_drop', label: 'Percussive / Pitch-Drop', short: 'Percussive' },
  { id: 'universal_complex', label: 'Universal Complex', short: 'Universal' },
];

const TOOLS: Array<{
  id: PitchEditorTool;
  shortcut: string;
  label: string;
  title: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: 'smart', shortcut: '1', label: 'Smart', title: '1: Smart Main Tool (Pitch, Stretch, Gain, Formant, Vibrato, Ramps)', icon: MousePointer },
  { id: 'pitch_drift_formant', shortcut: '2', label: 'Sculpt', title: '2: Surgical Pitch / Drift / Formant Tool', icon: Sliders },
  { id: 'blade', shortcut: '3', label: 'Blade', title: '3: Blade Split (Click inside blob • Alt+Click boundary to Glue)', icon: Scissors },
  { id: 'time_warp', shortcut: '4', label: 'Warp', title: '4: Time-Warp Timing Anchor Tool', icon: Anchor },
  { id: 'pencil', shortcut: '5', label: 'Pencil', title: '5: Freehand Pitch Pencil & Hard Auto-Tune Curve', icon: PenTool },
  { id: 'scale_brush', shortcut: '6', label: 'Brush', title: '6: Scale-Snap / Quantize Brush (Shift+Drag quantizes timing)', icon: Brush },
];

export interface PitchVocalEditorDeckProps {
  selectedTrack: Track;
  allTracks: Track[];
  selectedClipId?: string | null;
  bpm: number;
  projectKeyRoot: number;
  projectScaleMode: string;
  isPlaying: boolean;
  onUpdateTrack: (trackId: string, updates: Partial<Track>) => void;
  onCreateHarmonyTracks?: (sourceTrack: Track, specs: Array<HarmonyTrackSpec & { bufferId: string; peaks: number[]; durationBeats: number }>) => void;
  onExtractBlobsToMidiTrack?: (sourceTrack: Track, notes: MidiNote[], clipName: string) => void;
  onCommitClipAudio?: (params: {
    trackId: string;
    clipId: string;
    clipKind: 'audio' | 'midi';
    bufferId: string;
    peaks: number[];
    durationBeats: number;
    sessionState: PitchEditorSessionState;
  }) => void;
}

export const PitchVocalEditorDeck: React.FC<PitchVocalEditorDeckProps> = ({
  selectedTrack,
  allTracks,
  selectedClipId,
  bpm,
  projectKeyRoot,
  projectScaleMode,
  isPlaying,
  onUpdateTrack,
  onCreateHarmonyTracks,
  onExtractBlobsToMidiTrack,
  onCommitClipAudio,
}) => {
  const audioEngine = AudioEngine.getInstance();
  const secPerBeat = 60 / Math.max(40, bpm || 120);

  // Resolve target clip (selected audio/midi clip, or primary clip on track)
  const clipTarget = useMemo(() => {
    const audioClips =
      selectedTrack.audioClips && selectedTrack.audioClips.length > 0
        ? selectedTrack.audioClips
        : selectedTrack.audioClip
        ? [selectedTrack.audioClip]
        : [];
    const matchedAudio = selectedClipId
      ? audioClips.find((c) => c.id === selectedClipId)
      : audioClips[0];

    if (matchedAudio) {
      const durSec = Math.max(1.5, (matchedAudio.durationBeats || 4) * secPerBeat);
      return {
        clipKind: 'audio' as const,
        clipId: matchedAudio.id,
        clipName: matchedAudio.name || selectedTrack.name,
        bufferId: matchedAudio.bufferId,
        startBeat: matchedAudio.startBeat || 0,
        durationBeats: matchedAudio.durationBeats || 4,
        durationSec: durSec,
        savedSession: matchedAudio.pitchEditorState,
        committed: Boolean(matchedAudio.pitchEditorCommitted),
        audioClip: matchedAudio as AudioClipData,
      };
    }

    const midiClips = selectedTrack.midiClips || [];
    const matchedMidi = selectedClipId
      ? midiClips.find((c) => c.id === selectedClipId)
      : midiClips[0];
    const startBeat = matchedMidi?.startBeat ?? selectedTrack.clipStartBeat ?? 0;
    const durationBeats = matchedMidi?.durationBeats ?? selectedTrack.clipDurationBeats ?? 8;
    return {
      clipKind: 'midi' as const,
      clipId: matchedMidi?.id || `track_${selectedTrack.id}`,
      clipName: matchedMidi?.name || selectedTrack.name,
      bufferId: selectedTrack.sampleBufferId,
      startBeat,
      durationBeats,
      durationSec: Math.max(2, durationBeats * secPerBeat),
      savedSession: matchedMidi?.pitchEditorState || selectedTrack.pitchEditorState,
      committed: Boolean(matchedMidi?.pitchEditorCommitted || selectedTrack.pitchEditorCommitted),
      audioClip: undefined,
    };
  }, [selectedClipId, selectedTrack, secPerBeat]);

  const buildInitialSession = useCallback((): PitchEditorSessionState => {
    if (clipTarget.savedSession && clipTarget.savedSession.clipId === clipTarget.clipId) {
      return clipTarget.savedSession;
    }

    const defaultAlgo = inferAlgorithmForTrackName(selectedTrack.name, selectedTrack.instrumentType);
    const defaultScaleCfg = createDefaultPitchScaleConfig(
      projectKeyRoot,
      mapProjectScaleToPitchScaleId(projectScaleMode)
    );

    let initialBlobs: NoteBlob[] = [];
    if (clipTarget.bufferId) {
      const pcm = audioEngine.getWaveformChannels(clipTarget.bufferId, undefined, clipTarget.audioClip?.reverse);
      if (pcm && pcm.channels.length > 0) {
        initialBlobs = analyzePcmToNoteBlobs({
          channels: pcm.channels,
          sampleRate: pcm.sampleRate,
          algorithmMode: defaultAlgo,
          scaleConfig: defaultScaleCfg,
          clipId: clipTarget.clipId,
        });
      }
    }
    if (initialBlobs.length === 0) {
      initialBlobs = analyzeMidiNotesToNoteBlobs({
        notes: selectedTrack.notes || [],
        bpm,
        scaleConfig: defaultScaleCfg,
        clipStartBeat: clipTarget.startBeat,
        clipDurationBeats: clipTarget.durationBeats,
        algorithmMode: defaultAlgo,
      });
    }

    return {
      clipId: clipTarget.clipId,
      trackId: selectedTrack.id,
      clipKind: clipTarget.clipKind,
      clipName: clipTarget.clipName,
      bufferId: clipTarget.bufferId,
      originalBufferId: clipTarget.bufferId,
      durationSec: clipTarget.durationSec,
      startBeat: clipTarget.startBeat,
      durationBeats: clipTarget.durationBeats,
      algorithmMode: defaultAlgo,
      scaleConfig: defaultScaleCfg,
      globalMacros: { ...DEFAULT_PITCH_MACROS },
      activeTool: 'smart',
      tool2SubMode: 'pitch',
      pencilSmoothing: 45,
      slavedSync: true,
      loopSelection: false,
      auditionEnabled: true,
      noteAssignmentMode: false,
      ghostReferenceTrackId: null,
      chordProgression: createDefaultChordProgression(
        clipTarget.durationSec,
        defaultScaleCfg.root,
        defaultScaleCfg.scaleId
      ),
      blobs: initialBlobs,
      undoStack: [],
      redoStack: [],
    };
  }, [audioEngine, bpm, clipTarget, projectKeyRoot, projectScaleMode, selectedTrack]);

  const [session, setSession] = useState<PitchEditorSessionState>(() => buildInitialSession());
  const [selectedBlobIds, setSelectedBlobIds] = useState<Set<string>>(() => new Set());
  const [hoveredBlobId, setHoveredBlobId] = useState<string | null>(null);
  const [pitchViewMode, setPitchViewMode] = useState<'blobs' | 'graillon'>('blobs');
  const [isHarmonyMenuOpen, setIsHarmonyMenuOpen] = useState<boolean>(false);
  const [isGraillonDrawerOpen, setIsGraillonDrawerOpen] = useState<boolean>(() =>
    Boolean(clipTarget.savedSession?.graillonFx?.enabled)
  );
  const [matchPitchOnAlign, setMatchPitchOnAlign] = useState<boolean>(false);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);
  const undoAnchorRef = useRef<NoteBlob[] | null>(null);
  const shouldPersistRef = useRef<boolean>(false);

  // Sync session when switching tracks/clips
  useEffect(() => {
    shouldPersistRef.current = false;
    setSession(buildInitialSession());
    setSelectedBlobIds(new Set());
    setHoveredBlobId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTrack.id, clipTarget.clipId]);

  // Persist session smoothly back onto the clip / track without clobbering unrelated fields
  const persistSession = useCallback(
    (nextSession: PitchEditorSessionState, extraTrackPatch?: Partial<Track>) => {
      if (clipTarget.clipKind === 'audio') {
        const curClips =
          selectedTrack.audioClips && selectedTrack.audioClips.length > 0
            ? selectedTrack.audioClips
            : selectedTrack.audioClip
            ? [selectedTrack.audioClip]
            : [];
        const updatedClips = curClips.map((c) =>
          c.id === clipTarget.clipId ? { ...c, pitchEditorState: nextSession } : c
        );
        onUpdateTrack(selectedTrack.id, {
          audioClips: updatedClips,
          audioClip: updatedClips[0] || selectedTrack.audioClip,
          pitchEditorState: nextSession,
          ...extraTrackPatch,
        });
      } else {
        const curMidi = selectedTrack.midiClips || [];
        const updatedMidi =
          curMidi.length > 0
            ? curMidi.map((c) =>
                c.id === clipTarget.clipId ? { ...c, pitchEditorState: nextSession } : c
              )
            : curMidi;
        onUpdateTrack(selectedTrack.id, {
          midiClips: updatedMidi,
          pitchEditorState: nextSession,
          ...extraTrackPatch,
        });
      }
    },
    [clipTarget.clipId, clipTarget.clipKind, onUpdateTrack, selectedTrack]
  );

  useEffect(() => {
    if (!shouldPersistRef.current) return;
    shouldPersistRef.current = false;
    persistSession(session);
  }, [session, persistSession]);

  // Subscribe to async PCM buffer loading (if user opened clip immediately after reload)
  useEffect(() => {
    if (!clipTarget.bufferId || clipTarget.savedSession) return;
    return audioEngine.subscribeBufferLoaded((loadedId) => {
      if (loadedId !== clipTarget.bufferId) return;
      const pcm = audioEngine.getWaveformChannels(loadedId, undefined, clipTarget.audioClip?.reverse);
      if (!pcm || pcm.channels.length === 0) return;
      shouldPersistRef.current = true;
      setSession((prev) => {
        const blobs = analyzePcmToNoteBlobs({
          channels: pcm.channels,
          sampleRate: pcm.sampleRate,
          algorithmMode: prev.algorithmMode,
          scaleConfig: prev.scaleConfig,
          clipId: prev.clipId,
        });
        return { ...prev, blobs };
      });
    });
  }, [audioEngine, clipTarget.audioClip?.reverse, clipTarget.bufferId, clipTarget.savedSession]);

  const showToast = useCallback((msg: string) => {
    setStatusFeedback(msg);
    window.setTimeout(() => {
      setStatusFeedback((cur) => (cur === msg ? null : cur));
    }, 2600);
  }, []);

  const reanalyzeClip = useCallback(
    (algo: PitchAlgorithmMode) => {
      shouldPersistRef.current = true;
      setSession((prev) => {
        const bufId = prev.originalBufferId || prev.bufferId;
        const pcm = bufId
          ? audioEngine.getWaveformChannels(bufId, undefined, clipTarget.audioClip?.reverse)
          : null;
        const nextBlobs =
          pcm && pcm.channels.length > 0
            ? analyzePcmToNoteBlobs({
                channels: pcm.channels,
                sampleRate: pcm.sampleRate,
                algorithmMode: algo,
                scaleConfig: prev.scaleConfig,
                clipId: prev.clipId,
              })
            : analyzeMidiNotesToNoteBlobs({
                notes: selectedTrack.notes || [],
                bpm,
                scaleConfig: prev.scaleConfig,
                clipStartBeat: prev.startBeat,
                clipDurationBeats: prev.durationBeats,
                algorithmMode: algo,
              });
        return {
          ...prev,
          algorithmMode: algo,
          undoStack: [...prev.undoStack.slice(-24), cloneBlobsForUndo(prev.blobs)],
          redoStack: [],
          blobs: nextBlobs,
        };
      });
      showToast(`Analyzed with ${ALGORITHM_MODES.find((a) => a.id === algo)?.short || algo}`);
    },
    [audioEngine, bpm, clipTarget.audioClip?.reverse, selectedTrack.notes, showToast]
  );

  // Keyboard shortcuts: 1-6 tools, H Slaved Sync, Ctrl+Z / Ctrl+Shift+Z Undo/Redo
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT' || target.tagName === 'TEXTAREA')) {
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        shouldPersistRef.current = true;
        if (e.shiftKey) {
          setSession((prev) => {
            if (prev.redoStack.length === 0) return prev;
            const nextBlobs = prev.redoStack[prev.redoStack.length - 1];
            return {
              ...prev,
              undoStack: [...prev.undoStack, cloneBlobsForUndo(prev.blobs)],
              redoStack: prev.redoStack.slice(0, -1),
              blobs: nextBlobs,
            };
          });
        } else {
          setSession((prev) => {
            if (prev.undoStack.length === 0) return prev;
            const prevBlobs = prev.undoStack[prev.undoStack.length - 1];
            return {
              ...prev,
              undoStack: prev.undoStack.slice(0, -1),
              redoStack: [...prev.redoStack, cloneBlobsForUndo(prev.blobs)],
              blobs: prevBlobs,
            };
          });
        }
        return;
      }
      if (e.key >= '1' && e.key <= '6') {
        const found = TOOLS.find((t) => t.shortcut === e.key);
        if (found) {
          setSession((prev) => ({ ...prev, activeTool: found.id }));
        }
      } else if (e.key.toLowerCase() === 'h' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        setSession((prev) => ({ ...prev, slavedSync: !prev.slavedSync }));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Expose live Antigravity Rust bridge API
  const sessionRef = useRef(session);
  sessionRef.current = session;
  useEffect(() => {
    window.__ABLEMINI_PITCH_EDITOR__ = {
      getSessionState: () => sessionRef.current,
      setAlgorithmMode: (mode: PitchAlgorithmMode) => reanalyzeClip(mode),
      replaceBlobsFromNativeHost: (nextBlobs: NoteBlob[], algo?: PitchAlgorithmMode) => {
        shouldPersistRef.current = true;
        setSession((prev) => ({
          ...prev,
          algorithmMode: algo || prev.algorithmMode,
          undoStack: [...prev.undoStack.slice(-24), cloneBlobsForUndo(prev.blobs)],
          redoStack: [],
          blobs: nextBlobs,
        }));
      },
      updateMacros: (patch: Partial<PitchEditorMacros>) => {
        shouldPersistRef.current = true;
        setSession((prev) => ({
          ...prev,
          globalMacros: { ...prev.globalMacros, ...patch },
        }));
      },
    };
    return () => {
      delete window.__ABLEMINI_PITCH_EDITOR__;
    };
  }, [reanalyzeClip]);

  // Ghost Reference Track Blobs
  const otherTracks = useMemo(
    () => allTracks.filter((t) => t.id !== selectedTrack.id && t.type !== 'return' && t.type !== 'group'),
    [allTracks, selectedTrack.id]
  );

  const ghostBlobs = useMemo(() => {
    if (!session.ghostReferenceTrackId) return [];
    const ghostTrack = allTracks.find((t) => t.id === session.ghostReferenceTrackId);
    if (!ghostTrack) return [];
    if (ghostTrack.pitchEditorState?.blobs?.length) {
      return ghostTrack.pitchEditorState.blobs;
    }
    const gAudio = ghostTrack.audioClips?.[0] || ghostTrack.audioClip;
    if (gAudio?.pitchEditorState?.blobs?.length) {
      return gAudio.pitchEditorState.blobs;
    }
    if (gAudio?.bufferId) {
      const pcm = audioEngine.getWaveformChannels(gAudio.bufferId);
      if (pcm && pcm.channels.length > 0) {
        return analyzePcmToNoteBlobs({
          channels: pcm.channels,
          sampleRate: pcm.sampleRate,
          algorithmMode: inferAlgorithmForTrackName(ghostTrack.name, ghostTrack.instrumentType),
          scaleConfig: session.scaleConfig,
          clipId: gAudio.id,
        });
      }
    }
    return analyzeMidiNotesToNoteBlobs({
      notes: ghostTrack.notes || [],
      bpm,
      scaleConfig: session.scaleConfig,
    });
  }, [allTracks, audioEngine, bpm, session.ghostReferenceTrackId, session.scaleConfig]);

  // Live Inspector HUD Snapshot for hovered/selected blob
  const inspectorSnapshot: PitchEditorInspectorSnapshot = useMemo(() => {
    const activeId = hoveredBlobId || Array.from(selectedBlobIds)[0] || null;
    const target = activeId ? session.blobs.find((b) => b.id === activeId) : session.blobs[0];
    if (!target) {
      return {
        blobId: null,
        noteName: '—',
        centsOffset: 0,
        detectedHz: 0,
        formantShiftSt: 0,
        gainDb: 0,
        vibratoPct: 100,
        driftPct: 0,
        startTimeSec: 0,
        durationSec: 0,
        isSibilant: false,
        voiceCount: 0,
      };
    }
    return {
      blobId: target.id,
      noteName: target.isSibilant ? 'SIB / Breath' : formatMidiNoteLabel(target.targetMidiNote),
      centsOffset: target.centsOffset,
      detectedHz: midiToHzWithRef(
        target.targetMidiNote + target.centsOffset / 100,
        session.scaleConfig.referenceTuneHz,
        session.scaleConfig
      ),
      formantShiftSt: target.formantShiftSt,
      gainDb: target.gainDb,
      vibratoPct: Math.round(target.vibratoScale * 100),
      driftPct: Math.round(target.driftScale * 100),
      startTimeSec: target.startTime,
      durationSec: target.duration,
      isSibilant: target.isSibilant,
      voiceCount: session.blobs.length,
    };
  }, [hoveredBlobId, selectedBlobIds, session.blobs, session.scaleConfig]);

  const updateMacros = (patch: Partial<PitchEditorMacros>) => {
    shouldPersistRef.current = true;
    setSession((prev) => ({
      ...prev,
      globalMacros: { ...prev.globalMacros, ...patch },
    }));
  };

  const updateScaleConfig = (patch: Partial<PitchScaleConfig>) => {
    shouldPersistRef.current = true;
    setSession((prev) => ({
      ...prev,
      scaleConfig: { ...prev.scaleConfig, ...patch },
    }));
  };

  const graillonConfig = useMemo<GraillonVocalConfig>(
    () => session.graillonFx || createDefaultGraillonConfig(session.scaleConfig),
    [session.graillonFx, session.scaleConfig]
  );

  const updateGraillonFx = useCallback((patch: Partial<GraillonVocalConfig>) => {
    shouldPersistRef.current = true;
    setSession((prev) => {
      const base = prev.graillonFx || createDefaultGraillonConfig(prev.scaleConfig);
      return {
        ...prev,
        graillonFx: { ...base, ...patch },
      };
    });
  }, []);

  const handleGenerateHarmonies = async (preset: HarmonyVoicePresetId) => {
    setIsHarmonyMenuOpen(false);
    await audioEngine.initContext();
    const specs = generateHarmonyVoiceBlobs(session.blobs, preset, session.scaleConfig);
    const srcBufId = session.originalBufferId || session.bufferId;
    const srcPcm = srcBufId ? audioEngine.getWaveformChannels(srcBufId) : null;

    const renderedSpecs = specs.map((spec, idx) => {
      const out = renderEditedBlobsToPcmChannels({
        sourceChannels: srcPcm?.channels,
        sampleRate: srcPcm?.sampleRate || 44100,
        durationSec: session.durationSec,
        blobs: spec.blobs,
        macros: session.globalMacros,
        scaleConfig: session.scaleConfig,
        graillonFx: session.graillonFx,
      });
      const newBufId = `buf_harm_${Date.now()}_${idx}_${spec.idSuffix}`;
      audioEngine.storePcmBuffer(newBufId, out.channels, out.sampleRate);
      return {
        ...spec,
        bufferId: newBufId,
        peaks: out.peaks,
        durationBeats: Math.max(1, out.duration / secPerBeat),
      };
    });

    onCreateHarmonyTracks?.(selectedTrack, renderedSpecs);
    showToast(`Created ${renderedSpecs.length} harmony track${renderedSpecs.length > 1 ? 's' : ''}`);
  };

  const handleAlignToReference = () => {
    if (!session.ghostReferenceTrackId || ghostBlobs.length === 0) {
      showToast('Pick a Ghost / Reference Track first');
      return;
    }
    const prevSnap = cloneBlobsForUndo(session.blobs);
    const aligned = alignBlobsToReferenceBlobs(session.blobs, ghostBlobs, matchPitchOnAlign);
    const next: PitchEditorSessionState = {
      ...session,
      undoStack: [...session.undoStack.slice(-24), prevSnap],
      redoStack: [],
      blobs: aligned,
    };
    setSession(next);
    persistSession(next);
    showToast(matchPitchOnAlign ? 'Aligned timing + pitch contour' : 'Aligned syllable timing to reference');
  };

  const handleExtractToMidi = () => {
    const notes = extractBlobsToMidiNotes(
      session.blobs,
      bpm,
      session.startBeat,
      session.globalMacros,
      session.scaleConfig
    );
    if (notes.length === 0) {
      showToast('No voiced notes to extract');
      return;
    }
    onExtractBlobsToMidiTrack?.(selectedTrack, notes, `${clipTarget.clipName} (MIDI)`);
    showToast(`Extracted ${notes.length} MIDI note${notes.length > 1 ? 's' : ''} + pitch bends`);
  };

  const handleRenderCommit = async () => {
    await audioEngine.initContext();
    const srcBufId = session.originalBufferId || session.bufferId;
    const srcPcm = srcBufId ? audioEngine.getWaveformChannels(srcBufId) : null;
    const rendered = renderEditedBlobsToPcmChannels({
      sourceChannels: srcPcm?.channels,
      sampleRate: srcPcm?.sampleRate || 44100,
      durationSec: session.durationSec,
      blobs: session.blobs,
      macros: session.globalMacros,
      scaleConfig: session.scaleConfig,
      graillonFx: session.graillonFx,
    });
    const commitBufId = `buf_pitch_commit_${Date.now()}`;
    audioEngine.storePcmBuffer(commitBufId, rendered.channels, rendered.sampleRate);

    const committedSession: PitchEditorSessionState = {
      ...session,
      committedBufferId: commitBufId,
      committedAt: Date.now(),
    };
    setSession(committedSession);

    if (onCommitClipAudio) {
      onCommitClipAudio({
        trackId: selectedTrack.id,
        clipId: clipTarget.clipId,
        clipKind: clipTarget.clipKind,
        bufferId: commitBufId,
        peaks: rendered.peaks,
        durationBeats: Math.max(1, rendered.duration / secPerBeat),
        sessionState: committedSession,
      });
    } else {
      persistSession(committedSession, { pitchEditorCommitted: true });
    }
    showToast('Committed tuned audio non-destructively');
  };

  const canUndo = session.undoStack.length > 0;
  const canRedo = session.redoStack.length > 0;

  return (
    <div
      data-testid="pitch-vocal-editor-deck"
      className="flex-1 flex flex-col min-h-0 overflow-hidden bg-[#090e0c] text-[#dce7e1]"
    >
      {/* 1. Top Macro & Global Tuning Control Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1 bg-[#0d1411] border-b border-white/[0.08] shrink-0">
        {/* 4 Global Correction Macros */}
        <div className="flex items-center gap-2.5 pr-2 border-r border-white/[0.08]">
          <RotaryKnob
            compact
            size={26}
            label="Pitch Ctr"
            testId="pitch-macro-center"
            value={session.globalMacros.pitchCenter}
            min={0}
            max={100}
            step={1}
            defaultValue={0}
            formatValue={(v) => `${Math.round(v)}%`}
            onChange={(v) => updateMacros({ pitchCenter: v })}
          />
          <RotaryKnob
            compact
            size={26}
            label="Drift"
            testId="pitch-macro-drift"
            value={session.globalMacros.pitchDrift}
            min={0}
            max={100}
            step={1}
            defaultValue={0}
            formatValue={(v) => `${Math.round(v)}%`}
            onChange={(v) => updateMacros({ pitchDrift: v })}
          />
          <RotaryKnob
            compact
            size={26}
            label="Vibrato"
            testId="pitch-macro-vibrato"
            value={session.globalMacros.vibratoScale}
            min={-100}
            max={200}
            step={1}
            defaultValue={100}
            formatValue={(v) => `${Math.round(v)}%`}
            onChange={(v) => updateMacros({ vibratoScale: v })}
          />
          <RotaryKnob
            compact
            size={26}
            label="Glide"
            testId="pitch-macro-transition"
            value={session.globalMacros.transitionSpeed}
            min={0}
            max={100}
            step={1}
            defaultValue={35}
            formatValue={(v) => `${Math.round(v)}%`}
            onChange={(v) => updateMacros({ transitionSpeed: v })}
          />
        </div>

        {/* Key, Scale, Raga, Just Intonation & Reference Tune A4 */}
        <div className="flex items-center gap-1.5 pr-2 border-r border-white/[0.08] text-[9.5px] font-mono">
          <select
            data-testid="pitch-scale-root"
            value={session.scaleConfig.root}
            onChange={(e) => updateScaleConfig({ root: Number(e.target.value) })}
            className="h-[24px] px-1.5 rounded bg-black/40 border border-white/[0.1] text-[#d8e6de] outline-none cursor-pointer"
            title="Key Root"
          >
            {NOTE_ROOT_NAMES.map((r, idx) => (
              <option key={r} value={idx}>
                {r}
              </option>
            ))}
          </select>
          <select
            data-testid="pitch-scale-mode"
            value={session.scaleConfig.scaleId}
            onChange={(e) => updateScaleConfig({ scaleId: e.target.value as PitchScaleModeId })}
            className="h-[24px] px-1.5 rounded bg-black/40 border border-white/[0.1] text-[#d8e6de] outline-none cursor-pointer max-w-[188px]"
            title="Scale / Raga / Microtonal Tuning"
          >
            {PITCH_SCALE_DEFINITIONS.map((def) => (
              <option key={def.id} value={def.id}>
                {def.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            data-testid="pitch-scale-snap-toggle"
            onClick={() => updateScaleConfig({ scaleSnap: !session.scaleConfig.scaleSnap })}
            className={`h-[24px] px-2 rounded border text-[9px] font-bold transition-colors cursor-pointer ${
              session.scaleConfig.scaleSnap
                ? 'bg-[var(--daw-accent)]/20 border-[var(--daw-accent)]/60 text-[var(--daw-accent)]'
                : 'bg-white/[0.03] border-white/[0.08] text-[#7e9388] hover:text-white'
            }`}
            title="Snap vertical pitch drags to selected scale"
          >
            Snap
          </button>
          <button
            type="button"
            data-testid="pitch-highlight-scale-toggle"
            onClick={() => updateScaleConfig({ highlightInScale: !session.scaleConfig.highlightInScale })}
            className={`h-[24px] px-2 rounded border text-[9px] transition-colors cursor-pointer ${
              session.scaleConfig.highlightInScale
                ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                : 'bg-white/[0.03] border-white/[0.08] text-[#7e9388] hover:text-white'
            }`}
            title="Highlight In-Scale pitch rows"
          >
            Rows
          </button>
          <RotaryKnob
            compact
            size={26}
            label="A4 Ref"
            testId="pitch-ref-tune-knob"
            value={session.scaleConfig.referenceTuneHz}
            min={415}
            max={466}
            step={1}
            defaultValue={440}
            formatValue={(v) => `${Math.round(v)}Hz`}
            onChange={(v) => updateScaleConfig({ referenceTuneHz: v })}
          />
        </div>

        {/* 5 Detection Algorithm Modes */}
        <div className="flex items-center gap-1 pr-2 border-r border-white/[0.08]">
          <select
            data-testid="pitch-algorithm-select"
            value={session.algorithmMode}
            onChange={(e) => reanalyzeClip(e.target.value as PitchAlgorithmMode)}
            className="h-[24px] px-1.5 rounded bg-black/40 border border-white/[0.1] text-[9.5px] font-mono text-[var(--daw-accent)] outline-none cursor-pointer"
            title="Detection Algorithm Mode"
          >
            {ALGORITHM_MODES.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            data-testid="pitch-reanalyze-btn"
            onClick={() => reanalyzeClip(session.algorithmMode)}
            className="h-[24px] px-1.5 rounded bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-[#9eb3a8] hover:text-white cursor-pointer"
            title="Re-analyze audio blobs with selected algorithm"
          >
            <RefreshCw className="w-3 h-3" />
          </button>
        </div>

        {/* Transport & Audition Toggles + Producer Actions */}
        <div className="flex items-center gap-1 text-[9px] font-mono">
          <button
            type="button"
            data-testid="pitch-slaved-sync-btn"
            onClick={() => setSession((p) => ({ ...p, slavedSync: !p.slavedSync }))}
            className={`h-[24px] px-2 rounded border transition-colors cursor-pointer ${
              session.slavedSync
                ? 'bg-[var(--daw-accent)]/20 border-[var(--daw-accent)]/50 text-[var(--daw-accent)] font-bold'
                : 'bg-white/[0.03] border-white/[0.08] text-[#83968c]'
            }`}
            title="Slaved Transport Sync (H): locks Pitch Editor playhead to main arrangement"
          >
            Sync (H)
          </button>
          <button
            type="button"
            data-testid="pitch-loop-sel-btn"
            onClick={() => setSession((p) => ({ ...p, loopSelection: !p.loopSelection }))}
            className={`h-[24px] px-2 rounded border transition-colors cursor-pointer ${
              session.loopSelection
                ? 'bg-sky-500/20 border-sky-400/50 text-sky-300'
                : 'bg-white/[0.03] border-white/[0.08] text-[#83968c]'
            }`}
            title="Loop Selection"
          >
            Loop Sel
          </button>
          <button
            type="button"
            data-testid="pitch-audition-btn"
            onClick={() => setSession((p) => ({ ...p, auditionEnabled: !p.auditionEnabled }))}
            className={`h-[24px] px-1.5 rounded border flex items-center gap-1 cursor-pointer ${
              session.auditionEnabled
                ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                : 'bg-white/[0.03] border-white/[0.08] text-[#83968c]'
            }`}
            title="Audition Notes on Click/Drag"
          >
            <Volume2 className="w-3 h-3" />
            <span>Aud</span>
          </button>
          <button
            type="button"
            data-testid="pitch-note-assign-btn"
            onClick={() => setSession((p) => ({ ...p, noteAssignmentMode: !p.noteAssignmentMode }))}
            className={`h-[24px] px-2 rounded border transition-colors cursor-pointer ${
              session.noteAssignmentMode
                ? 'bg-amber-500/20 border-amber-400/50 text-amber-300 font-bold'
                : 'bg-white/[0.03] border-white/[0.08] text-[#83968c]'
            }`}
            title="Note Assignment Mode: fix octave detection jumps without shifting real audio"
          >
            Assign
          </button>

          {/* Undo / Redo */}
          <button
            type="button"
            data-testid="pitch-undo-btn"
            disabled={!canUndo}
            onClick={() => {
              shouldPersistRef.current = true;
              setSession((prev) => {
                if (prev.undoStack.length === 0) return prev;
                const prevBlobs = prev.undoStack[prev.undoStack.length - 1];
                return {
                  ...prev,
                  undoStack: prev.undoStack.slice(0, -1),
                  redoStack: [...prev.redoStack, cloneBlobsForUndo(prev.blobs)],
                  blobs: prevBlobs,
                };
              });
            }}
            className="h-[24px] px-1.5 rounded bg-white/[0.03] border border-white/[0.08] disabled:opacity-35 hover:text-white cursor-pointer"
            title="Undo Pitch Edit (Ctrl+Z)"
          >
            <Undo2 className="w-3 h-3" />
          </button>
          <button
            type="button"
            data-testid="pitch-redo-btn"
            disabled={!canRedo}
            onClick={() => {
              shouldPersistRef.current = true;
              setSession((prev) => {
                if (prev.redoStack.length === 0) return prev;
                const nextBlobs = prev.redoStack[prev.redoStack.length - 1];
                return {
                  ...prev,
                  undoStack: [...prev.undoStack, cloneBlobsForUndo(prev.blobs)],
                  redoStack: prev.redoStack.slice(0, -1),
                  blobs: nextBlobs,
                };
              });
            }}
            className="h-[24px] px-1.5 rounded bg-white/[0.03] border border-white/[0.08] disabled:opacity-35 hover:text-white cursor-pointer"
            title="Redo Pitch Edit (Ctrl+Shift+Z)"
          >
            <Redo2 className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* 2. View Switcher (Blobs vs Graillon Wheel) + 6-Tool Precision Toolbar + Producer Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1 bg-[#0b120f] border-b border-white/[0.07] shrink-0 text-[9.5px] font-mono">
        {/* Left: 2-View Switcher + Tools 1-6 + Ghost Track */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <div className="flex items-center gap-0.5 bg-black/45 p-0.5 rounded border border-white/[0.1] mr-0.5">
            <button
              type="button"
              data-testid="pitch-view-blobs"
              onClick={() => setPitchViewMode('blobs')}
              className={`px-2 py-0.5 rounded transition-colors cursor-pointer whitespace-nowrap ${
                pitchViewMode === 'blobs'
                  ? 'bg-[var(--daw-accent)] text-[#07120d] font-bold'
                  : 'text-[#90a599] hover:text-white'
              }`}
              title="Melodyne-style Note Blobs Pitch & Timing Editor"
            >
              Note Blobs
            </button>
            <button
              type="button"
              data-testid="pitch-view-graillon"
              onClick={() => setPitchViewMode('graillon')}
              className={`flex items-center gap-1 px-2 py-0.5 rounded transition-colors cursor-pointer whitespace-nowrap ${
                pitchViewMode === 'graillon'
                  ? 'bg-[var(--daw-accent)] text-[#07120d] font-bold'
                  : 'text-[#90a599] hover:text-white'
              }`}
              title="Graillon 3 / Auto-Tune Circular Pitch Wheel & Piano Keyboard View"
            >
              <Disc3 className="w-3 h-3" />
              <span>Graillon Wheel</span>
            </button>
          </div>

          {pitchViewMode === 'blobs' && (
          <div className="flex items-center gap-0.5 bg-white/[0.03] p-0.5 rounded border border-white/[0.08]">
            {TOOLS.map((tool) => {
              const Icon = tool.icon;
              const active = session.activeTool === tool.id;
              return (
                <button
                  key={tool.id}
                  type="button"
                  data-testid={`pitch-tool-${tool.id}`}
                  onClick={() => setSession((p) => ({ ...p, activeTool: tool.id }))}
                  className={`flex items-center gap-1 px-2 py-0.5 rounded transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--daw-accent)] text-stone-950 font-bold'
                      : 'text-[#90a599] hover:text-white'
                  }`}
                  title={tool.title}
                >
                  <Icon className="w-3 h-3" />
                  <span>{tool.label}</span>
                  <span className="opacity-60 text-[8px]">{tool.shortcut}</span>
                </button>
              );
            })}
          </div>
          )}

          {session.activeTool === 'pitch_drift_formant' && (
            <div className="flex items-center gap-0.5 bg-white/[0.04] p-0.5 rounded border border-white/[0.08]">
              {(['pitch', 'drift', 'formant'] as PitchSubMode[]).map((sub) => (
                <button
                  key={sub}
                  type="button"
                  onClick={() => setSession((p) => ({ ...p, tool2SubMode: sub }))}
                  className={`px-1.5 py-0.5 rounded capitalize cursor-pointer ${
                    session.tool2SubMode === sub
                      ? 'bg-sky-500/25 text-sky-200 font-bold'
                      : 'text-[#84998e] hover:text-white'
                  }`}
                >
                  {sub}
                </button>
              ))}
            </div>
          )}

          {session.activeTool === 'pencil' && (
            <div className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-white/[0.03] border border-white/[0.08]">
              <span className="text-[#8ba095]">Smooth</span>
              <input
                type="range"
                min={0}
                max={100}
                value={session.pencilSmoothing}
                onChange={(e) => setSession((p) => ({ ...p, pencilSmoothing: Number(e.target.value) }))}
                className="w-16 h-1 accent-[#57d99f]"
                title="0% = Hard Auto-Tune Step, 100% = Silky Smooth Curve"
              />
              <span className="text-[var(--daw-accent)] w-6 text-right">{session.pencilSmoothing}%</span>
            </div>
          )}

          {/* Ghost Reference Track Selector */}
          <div className="flex items-center gap-1 pl-1">
            <Layers className="w-3 h-3 text-purple-300" />
            <select
              data-testid="pitch-ghost-track-select"
              value={session.ghostReferenceTrackId || ''}
              onChange={(e) =>
                setSession((p) => ({
                  ...p,
                  ghostReferenceTrackId: e.target.value ? e.target.value : null,
                }))
              }
              className="h-[22px] px-1.5 rounded bg-black/40 border border-white/[0.08] text-[9px] text-purple-200 outline-none cursor-pointer max-w-[125px]"
              title="Overlay Ghost Reference Blobs from another track"
            >
              <option value="">Ghost: Off</option>
              {otherTracks.map((t) => (
                <option key={t.id} value={t.id}>
                  Ghost: {t.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Center/Right: Compact Live Blob Inspector HUD */}
        <div
          data-testid="pitch-inspector-bar"
          className="flex items-center gap-2 px-2.5 py-0.5 rounded bg-black/35 border border-white/[0.07] text-[9px] font-mono tabular-nums"
        >
          <span className="text-[var(--daw-accent)] font-bold">{inspectorSnapshot.noteName}</span>
          <span className="text-[#9fb3a8]">
            {inspectorSnapshot.centsOffset >= 0 ? '+' : ''}
            {Math.round(inspectorSnapshot.centsOffset)}¢
          </span>
          <span className="text-[#7e9287]">{inspectorSnapshot.detectedHz.toFixed(1)}Hz</span>
          <span className="text-white/20">|</span>
          <span className="text-rose-300">Fmt {inspectorSnapshot.formantShiftSt >= 0 ? '+' : ''}{inspectorSnapshot.formantShiftSt.toFixed(1)}st</span>
          <span className="text-amber-300">Gain {inspectorSnapshot.gainDb >= 0 ? '+' : ''}{inspectorSnapshot.gainDb.toFixed(1)}dB</span>
          <span className="text-purple-300">Vib {inspectorSnapshot.vibratoPct}%</span>
          <span className="text-[#7e9287]">
            {inspectorSnapshot.startTimeSec.toFixed(2)}s ({inspectorSnapshot.durationSec.toFixed(2)}s)
          </span>
        </div>

        {/* Far Right: Producer One-Click Actions */}
        <div className="flex items-center gap-1.5 relative">
          {/* Generate Harmonies Popover */}
          <div className="relative">
            <button
              type="button"
              data-testid="pitch-harmonies-btn"
              onClick={() => setIsHarmonyMenuOpen((o) => !o)}
              className="h-[23px] px-2 rounded bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] flex items-center gap-1 text-emerald-200 cursor-pointer"
              title="Generate instant diatonic harmony or double-tracked L/R voices"
            >
              <GitBranch className="w-3 h-3" />
              <span>Harmonies</span>
            </button>
            {isHarmonyMenuOpen && (
              <div
                data-testid="pitch-harmonies-menu"
                className="absolute right-0 top-7 z-50 w-52 p-1.5 rounded-lg bg-[#0d1512]/95 border border-[var(--daw-accent)]/35 shadow-xl backdrop-blur-lg flex flex-col gap-1"
              >
                {[
                  { id: 'third_up' as HarmonyVoicePresetId, label: '+3rd Diatonic Above' },
                  { id: 'fifth_up' as HarmonyVoicePresetId, label: '+5th Above' },
                  { id: 'third_down' as HarmonyVoicePresetId, label: '-3rd Below' },
                  { id: 'octave_down' as HarmonyVoicePresetId, label: '-Octave Thickener' },
                  { id: 'double_lr' as HarmonyVoicePresetId, label: 'Wide Double-Track L/R' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`harmony-preset-${opt.id}`}
                    onClick={() => void handleGenerateHarmonies(opt.id)}
                    className="text-left px-2 py-1 rounded text-[10px] hover:bg-[var(--daw-accent)]/20 text-[#dce8e1] hover:text-white cursor-pointer"
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Align to Reference Track */}
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              data-testid="pitch-align-btn"
              onClick={handleAlignToReference}
              className="h-[23px] px-2 rounded-l bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] flex items-center gap-1 text-sky-200 cursor-pointer"
              title="VocAlign-style syllable timing alignment to selected Ghost Reference Track"
            >
              <Link2 className="w-3 h-3" />
              <span>Align</span>
            </button>
            <button
              type="button"
              data-testid="pitch-align-contour-toggle"
              onClick={() => setMatchPitchOnAlign((v) => !v)}
              className={`h-[23px] px-1.5 rounded-r border-y border-r border-white/[0.1] text-[8.5px] cursor-pointer ${
                matchPitchOnAlign ? 'bg-sky-500/25 text-sky-200 font-bold' : 'bg-white/[0.03] text-[#7c9286]'
              }`}
              title="Toggle matching pitch contour during VocAlign"
            >
              +Pitch
            </button>
          </div>

          {/* Extract to MIDI */}
          <button
            type="button"
            data-testid="pitch-extract-midi-btn"
            onClick={handleExtractToMidi}
            className="h-[23px] px-2 rounded bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] flex items-center gap-1 text-purple-200 cursor-pointer"
            title="Extract melodic/polyphonic blobs + MPE pitch glides to an editable MIDI track"
          >
            <Music className="w-3 h-3" />
            <span>Extract MIDI</span>
          </button>

          {/* Additive Graillon 3 Vocal Character & FX Toggle */}
          <button
            type="button"
            data-testid="pitch-graillon-toggle"
            onClick={() => setIsGraillonDrawerOpen((o) => !o)}
            className={`h-[23px] px-2 rounded border flex items-center gap-1 cursor-pointer transition-colors ${
              graillonConfig.enabled
                ? 'bg-[#34d399]/20 border-[#34d399]/60 text-[#6ee7b7] font-bold'
                : isGraillonDrawerOpen
                ? 'bg-white/[0.1] border-white/[0.2] text-white'
                : 'bg-white/[0.04] hover:bg-white/[0.1] border-white/[0.1] text-[#9eb3a8]'
            }`}
            title="Toggle Graillon 3 Vocal Character & FX Strip (G2/G3/I2, PTM, Doubler, Preamp, Gate)"
          >
            <Sparkles className="w-3 h-3" />
            <span>Graillon FX</span>
          </button>

          {/* Non-Destructive Commit / Bounce */}
          <button
            type="button"
            data-testid="pitch-commit-btn"
            onClick={() => void handleRenderCommit()}
            className="h-[23px] px-2.5 rounded bg-[var(--daw-accent)] text-[#07120d] font-bold hover:brightness-110 flex items-center gap-1 cursor-pointer shadow-sm"
            title="Non-destructive Render / Commit edits to clip (preserves Re-Open in Pitch Editor)"
          >
            {clipTarget.committed ? <CheckCircle2 className="w-3 h-3" /> : <Wand2 className="w-3 h-3" />}
            <span>Commit to Clip</span>
          </button>
        </div>
      </div>

      {/* Additive Collapsible Graillon 3 Character & FX Strip (in Note Blobs view) */}
      {pitchViewMode === 'blobs' && isGraillonDrawerOpen && (
        <div
          data-testid="pitch-graillon-drawer"
          className="liquid-pop-in px-3 py-1.5 bg-[#09120f]/95 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2 shrink-0 text-[9px] font-mono"
        >
          {/* Left: Power + Engine (G2 / G3 / I2) + Presets + Matrix Sync */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              data-testid="pitch-graillon-enable-btn"
              onClick={() => updateGraillonFx({ enabled: !graillonConfig.enabled })}
              className={`h-[22px] px-2 rounded border font-bold cursor-pointer transition-colors ${
                graillonConfig.enabled
                  ? 'bg-[#34d399] text-[#05130d] border-[#6ee7b7]'
                  : 'bg-white/[0.04] border-white/[0.12] text-[#7e9287] hover:text-white'
              }`}
              title="Enable/Bypass Graillon 3 vocal character & FX during Commit & Harmony generation"
            >
              {graillonConfig.enabled ? 'ON' : 'BYPASS'}
            </button>

            <div className="flex items-center gap-0.5 bg-black/40 p-0.5 rounded border border-white/[0.08]">
              {(['g2', 'g3', 'i2'] as GraillonEngineMode[]).map((eng) => (
                <button
                  key={eng}
                  type="button"
                  data-testid={`pitch-graillon-engine-${eng}`}
                  onClick={() => updateGraillonFx({ enabled: true, engineMode: eng })}
                  className={`px-1.5 py-[1px] rounded uppercase font-bold cursor-pointer ${
                    graillonConfig.engineMode === eng
                      ? 'bg-[#34d399]/25 text-[#6ee7b7] border border-[#34d399]/50'
                      : 'text-[#82978b] hover:text-white'
                  }`}
                  title={GRAILLON_ENGINE_CHARACTERS[eng].description}
                >
                  {eng}
                </button>
              ))}
            </div>

            <select
              data-testid="pitch-graillon-preset-select"
              value={graillonConfig.presetName}
              onChange={(e) => {
                const chosen = GRAILLON_FACTORY_PRESETS.find((p) => p.name === e.target.value);
                if (!chosen) return;
                updateGraillonFx({
                  ...DEFAULT_GRAILLON_CONFIG,
                  ...chosen.config,
                  enabled: true,
                  noteMatrix: chosen.config.noteMatrix || graillonConfig.noteMatrix,
                });
              }}
              className="h-[22px] px-1.5 rounded bg-black/40 border border-white/[0.1] text-[#d8e6de] outline-none cursor-pointer max-w-[138px]"
              title="Load Graillon 3 Factory Preset"
            >
              {GRAILLON_FACTORY_PRESETS.map((p) => (
                <option key={p.name} value={p.name}>
                  {p.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              data-testid="pitch-graillon-preserve-fmt"
              onClick={() => updateGraillonFx({ enabled: true, preserveFormants: !graillonConfig.preserveFormants })}
              className={`h-[22px] px-1.5 rounded border cursor-pointer ${
                graillonConfig.preserveFormants
                  ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-300'
                  : 'bg-white/[0.03] border-white/[0.08] text-[#7e9287]'
              }`}
              title="Preserve natural vocal throat formants when pitch-shifting"
            >
              Fmt Lock
            </button>

            <button
              type="button"
              data-testid="pitch-graillon-sync-matrix"
              onClick={() =>
                updateGraillonFx({
                  enabled: true,
                  noteMatrix: buildNoteMatrixFromScale(session.scaleConfig),
                })
              }
              className="h-[22px] px-1.5 rounded border bg-white/[0.04] hover:bg-white/[0.1] border-white/[0.1] text-[#9be28f] cursor-pointer"
              title="Sync 12-note correction matrix to active Key & Scale"
            >
              Sync Scale
            </button>

            {/* Compact 12-Note Matrix */}
            <div className="flex items-center gap-[2px] bg-black/35 px-1 py-0.5 rounded border border-white/[0.08]">
              {NOTE_ROOT_NAMES.map((n, idx) => {
                const active = graillonConfig.noteMatrix[idx];
                return (
                  <button
                    key={n}
                    type="button"
                    data-testid={`pitch-graillon-note-${idx}`}
                    onClick={() => {
                      const next = [...graillonConfig.noteMatrix];
                      next[idx] = !next[idx];
                      updateGraillonFx({ enabled: true, noteMatrix: next });
                    }}
                    className={`w-[16px] h-[16px] rounded-[2px] text-[7.5px] font-bold transition-colors duration-100 cursor-pointer ${
                      active
                        ? 'bg-[#34d399] text-[#05130d]'
                        : 'bg-white/[0.04] text-[#596b61] hover:text-white'
                    }`}
                    title={`Toggle ${n} in Graillon 12-note matrix`}
                  >
                    {n}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Rotary Knobs for All Graillon 3 Vocal Modules */}
          <div className="flex items-center gap-2 flex-wrap">
            <RotaryKnob compact size={22} label="Inertia" testId="pitch-graillon-inertia" value={graillonConfig.inertiaMs} min={0} max={150} step={1} defaultValue={28} color="#9be28f" formatValue={(v) => `${Math.round(v)}ms`} onChange={(v) => updateGraillonFx({ enabled: true, inertiaMs: Math.round(v) })} />
            <RotaryKnob compact size={22} label="Snap" testId="pitch-graillon-snap" value={graillonConfig.snapAmount} min={0} max={100} step={1} defaultValue={75} color="#6ee7b7" formatValue={(v) => `${Math.round(v)}%`} onChange={(v) => updateGraillonFx({ enabled: true, snapAmount: Math.round(v) })} />
            <RotaryKnob compact size={22} label="Shift" testId="pitch-graillon-shift" value={graillonConfig.pitchShiftSt} min={-12} max={12} step={1} defaultValue={0} color="#34d399" formatValue={(v) => `${v > 0 ? `+${v}` : v}st`} onChange={(v) => updateGraillonFx({ enabled: true, pitchShiftSt: Math.round(v) })} />
            <RotaryKnob compact size={22} label="Sub" testId="pitch-graillon-sub" value={graillonConfig.subOctaveMix} min={0} max={100} step={1} defaultValue={0} color="#c0a9cc" formatValue={(v) => `${Math.round(v)}%`} onChange={(v) => updateGraillonFx({ enabled: true, subOctaveMix: Math.round(v) })} />
            <RotaryKnob compact size={22} label="PTM" testId="pitch-graillon-ptm" value={graillonConfig.ptmAmount} min={0} max={100} step={1} defaultValue={0} color="#f59e0b" formatValue={(v) => `${Math.round(v)}%`} onChange={(v) => updateGraillonFx({ enabled: true, ptmAmount: Math.round(v) })} />
            <RotaryKnob compact size={22} label="Doubler" testId="pitch-graillon-doubler" value={graillonConfig.doublerMix} min={0} max={100} step={1} defaultValue={0} color="#38bdf8" formatValue={(v) => `${Math.round(v)}%`} onChange={(v) => updateGraillonFx({ enabled: true, doublerMix: Math.round(v) })} />
            <RotaryKnob compact size={22} label="Chorus" testId="pitch-graillon-chorus" value={graillonConfig.chorusMix} min={0} max={100} step={1} defaultValue={0} color="#818cf8" formatValue={(v) => `${Math.round(v)}%`} onChange={(v) => updateGraillonFx({ enabled: true, chorusMix: Math.round(v) })} />
            <RotaryKnob compact size={22} label="Preamp" testId="pitch-graillon-preamp" value={graillonConfig.preampDrive} min={0} max={100} step={1} defaultValue={0} color="#f59e0b" formatValue={(v) => `${Math.round(v)}%`} onChange={(v) => updateGraillonFx({ enabled: true, preampDrive: Math.round(v) })} />
            <RotaryKnob compact size={22} label="Comp" testId="pitch-graillon-comp" value={graillonConfig.fetOptoComp} min={0} max={100} step={1} defaultValue={0} color="#d4a359" formatValue={(v) => `${Math.round(v)}%`} onChange={(v) => updateGraillonFx({ enabled: true, fetOptoComp: Math.round(v) })} />
            <RotaryKnob compact size={22} label="Gate" testId="pitch-graillon-gate" value={graillonConfig.gateThresholdDb} min={-60} max={0} step={1} defaultValue={-60} color="#94a3b8" formatValue={(v) => `${Math.round(v)}dB`} onChange={(v) => updateGraillonFx({ enabled: true, gateThresholdDb: Math.round(v) })} />
            <RotaryKnob compact size={22} label="LowCut" testId="pitch-graillon-lowcut" value={graillonConfig.lowCutHz} min={20} max={300} step={5} defaultValue={20} color="#57d99f" formatValue={(v) => `${Math.round(v)}Hz`} onChange={(v) => updateGraillonFx({ enabled: true, lowCutHz: Math.round(v) })} />
            <RotaryKnob compact size={22} label="Crush" testId="pitch-graillon-crush" value={graillonConfig.bitcrusherAmount} min={0} max={100} step={1} defaultValue={0} color="#e5989b" formatValue={(v) => `${Math.round(v)}%`} onChange={(v) => updateGraillonFx({ enabled: true, bitcrusherAmount: Math.round(v) })} />
            <RotaryKnob compact size={22} label="Mix" testId="pitch-graillon-mix" value={graillonConfig.dryWetMix} min={0} max={100} step={1} defaultValue={100} color="#34d399" formatValue={(v) => `${Math.round(v)}%`} onChange={(v) => updateGraillonFx({ enabled: true, dryWetMix: Math.round(v) })} />
          </div>
        </div>
      )}

      {/* Optional compact status banner */}
      {statusFeedback && (
        <div className="liquid-pop-in px-3 py-0.5 bg-[var(--daw-accent)]/15 border-b border-[var(--daw-accent)]/30 text-[9.5px] font-mono text-[var(--daw-accent)] flex items-center gap-1.5 shrink-0">
          <Sparkles className="w-3 h-3" />
          <span>{statusFeedback}</span>
        </div>
      )}

      {/* 3. Main Pitch View: Note Blobs Canvas OR Graillon 3 Circular Pitch Wheel & Piano Keys */}
      {pitchViewMode === 'graillon' ? (
        <GraillonWheelConsole
          graillonConfig={graillonConfig}
          scaleConfig={session.scaleConfig}
          blobs={session.blobs}
          selectedBlobIds={selectedBlobIds}
          hoveredBlobId={hoveredBlobId}
          inspectorSnapshot={inspectorSnapshot}
          clipStartBeat={session.startBeat}
          bpm={bpm}
          isPlaying={isPlaying}
          auditionEnabled={session.auditionEnabled}
          onUpdateGraillon={updateGraillonFx}
          onAuditionMidiNote={(midi) => {
            if (session.auditionEnabled) {
              audioEngine.previewPitchEditorTone({
                freqHz: midiToHzWithRef(midi, session.scaleConfig.referenceTuneHz, session.scaleConfig),
                durationSec: 0.24,
              });
            }
          }}
        />
      ) : (
        <PitchEditorCanvas
          clipId={session.clipId}
          bufferId={session.originalBufferId || session.bufferId}
          durationSec={session.durationSec}
          startBeat={session.startBeat}
          bpm={bpm}
          blobs={session.blobs}
          ghostBlobs={ghostBlobs}
          selectedBlobIds={selectedBlobIds}
          hoveredBlobId={hoveredBlobId}
          macros={session.globalMacros}
          scaleConfig={session.scaleConfig}
          chordProgression={session.chordProgression}
          activeTool={session.activeTool}
          tool2SubMode={session.tool2SubMode}
          pencilSmoothing={session.pencilSmoothing}
          slavedSync={session.slavedSync}
          loopSelection={session.loopSelection}
          auditionEnabled={session.auditionEnabled}
          noteAssignmentMode={session.noteAssignmentMode}
          isPlaying={isPlaying}
          accentColor={selectedTrack.color || '#57d99f'}
          onSelectBlobs={setSelectedBlobIds}
          onHoverBlob={setHoveredBlobId}
          onBeginBlobMutation={() => {
            undoAnchorRef.current = cloneBlobsForUndo(session.blobs);
          }}
          onChangeBlobs={(nextBlobs, commitUndo = false) => {
            if (commitUndo) shouldPersistRef.current = true;
            setSession((prev) => {
              const nextUndo =
                commitUndo && undoAnchorRef.current
                  ? [...prev.undoStack.slice(-24), undoAnchorRef.current]
                  : prev.undoStack;
              if (commitUndo) undoAnchorRef.current = null;
              return {
                ...prev,
                undoStack: nextUndo,
                redoStack: commitUndo ? [] : prev.redoStack,
                blobs: nextBlobs,
              };
            });
          }}
          onChangeChordProgression={(nextChords: PitchChordSlot[]) => {
            shouldPersistRef.current = true;
            setSession((prev) => ({
              ...prev,
              chordProgression: nextChords,
            }));
          }}
          onAuditionMidiNote={(midi) => {
            if (session.auditionEnabled) {
              audioEngine.previewPitchEditorTone({
                freqHz: midiToHzWithRef(midi, session.scaleConfig.referenceTuneHz, session.scaleConfig),
                durationSec: 0.24,
              });
            }
            if (selectedBlobIds.size > 0) {
              const snapTarget = session.scaleConfig.scaleSnap
                ? snapMidiToPitchScale(midi, session.scaleConfig)
                : midi;
              shouldPersistRef.current = true;
              setSession((prev) => {
                const prevSnap = cloneBlobsForUndo(prev.blobs);
                const nextBlobs = prev.blobs.map((b) =>
                  selectedBlobIds.has(b.id) && !b.isSibilant
                    ? { ...b, targetMidiNote: snapTarget, centsOffset: 0 }
                    : b
                );
                return {
                  ...prev,
                  undoStack: [...prev.undoStack.slice(-24), prevSnap],
                  redoStack: [],
                  blobs: nextBlobs,
                };
              });
            }
          }}
        />
      )}
    </div>
  );
};
