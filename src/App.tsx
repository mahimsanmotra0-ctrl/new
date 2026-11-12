/**
 * AbleMini Pi Audio OS - Mint Mocha DAW
 * Ultra-fast, minimal, direct track controls, simple effects, endless piano roll, and audio sample loading.
 * Features:
 * - Undo (Ctrl+Z) & Redo (Ctrl+Y / Ctrl+Shift+Z)
 * - Best-in-class Auto-Save (15s/30s/1m/5m/Off) & Desktop Project Backup (.ablemini / .json)
 * - VST 2 & 3 Plugin Architecture (Instruments & Audio Effects with floating GUIs)
 * - Drag-and-drop VST effects onto timeline tracks and effect racks
 * - Real hardware MIDI controller support (Novation MK4, MPK, KeyLab) with MIDI Learn
 */

import React, { useEffect, useRef, useState } from 'react';
import { AudioEngine } from './audio/AudioEngine';
import {
  DrumPad,
  MidiNote,
  ProjectState,
  Track,
  VstPluginDefinition,
  VstPluginInstance,
} from './types/daw';
import { createDefaultDrumPads, createDefaultProject, MINT_MOCHA_COLORS } from './utils/defaults';
import { TopBar } from './components/TopBar';
import { SideDashboard } from './components/SideDashboard';
import { ArrangementTimeline } from './components/ArrangementTimeline';
import { PianoRollDeck } from './components/PianoRollDeck';
import { AudioExporter } from './components/AudioExporter';
import { MidiSettingsModal } from './components/MidiSettingsModal';
import { VstPluginWindow } from './components/VstPluginWindow';
import { BUILTIN_VST_PLUGINS, createVstInstance } from './utils/vstPlugins';
import {
  MidiManager,
  WebMidiDevice,
  MidiMapping,
  MidiActivityEvent,
  MidiTargetAction,
} from './utils/midiManager';
import { SampleItem, generateSampleAudioBuffer } from './utils/sampleLibrary';
import {
  UserCustomSample,
  restoreUserCustomSamplesToAudioEngine,
} from './utils/customSampleStorage';

export default function App() {
  const [project, setProject] = useState<ProjectState>(() => {
    const saved = localStorage.getItem('ablemini_mint_mocha_state');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch {
        // fallback
      }
    }
    return createDefaultProject();
  });

  // Undo / Redo History Stacks
  const [historyStack, setHistoryStack] = useState<ProjectState[]>([]);
  const [redoStack, setRedoStack] = useState<ProjectState[]>([]);

  // Auto-Save State & Timers
  const [autoSaveIntervalSec, setAutoSaveIntervalSec] = useState<number>(30);
  const [lastSavedText, setLastSavedText] = useState<string>('Just now');
  const [lastSavedTimestamp, setLastSavedTimestamp] = useState<number>(Date.now());

  // VST Plugin Floating Window
  const [activeVstModal, setActiveVstModal] = useState<{
    instance: VstPluginInstance;
    trackName: string;
    trackId: string;
  } | null>(null);

  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [isMetronomeOn, setIsMetronomeOn] = useState<boolean>(false);
  const [currentBeat, setCurrentBeat] = useState<number>(0);
  const [barNumber, setBarNumber] = useState<number>(1);
  const [quarterBeat, setQuarterBeat] = useState<number>(1);
  const [sixteenth, setSixteenth] = useState<number>(1);
  const [masterLevels, setMasterLevels] = useState<{ left: number; right: number }>({ left: 0, right: 0 });
  const [isExportOpen, setIsExportOpen] = useState<boolean>(false);

  // MIDI Controller States (Novation Launchkey MK4, MPK, KeyLab, etc.)
  const [midiDevices, setMidiDevices] = useState<WebMidiDevice[]>([]);
  const [isMidiModalOpen, setIsMidiModalOpen] = useState<boolean>(false);
  const [isMidiLearning, setIsMidiLearning] = useState<boolean>(false);
  const [learningTarget, setLearningTarget] = useState<MidiTargetAction | null>(null);
  const [lastMidiActivity, setLastMidiActivity] = useState<MidiActivityEvent | null>(null);
  const [isMidiActive, setIsMidiActive] = useState<boolean>(false);
  const [midiMappings, setMidiMappings] = useState<MidiMapping[]>(() => MidiManager.getInstance().getMappings());

  const audioEngine = AudioEngine.getInstance();
  const midiManager = MidiManager.getInstance();
  const midiLedTimerRef = useRef<number | null>(null);
  const projectRef = useRef(project);

  // Helper to push state onto undo stack before modifying
  const pushUndoSnapshot = () => {
    setHistoryStack((prev) => [...prev.slice(-25), projectRef.current]);
    setRedoStack([]);
  };

  const handleUndo = () => {
    if (historyStack.length === 0) return;
    const previous = historyStack[historyStack.length - 1];
    setRedoStack((prev) => [...prev, projectRef.current]);
    setHistoryStack((prev) => prev.slice(0, -1));
    setProject(previous);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setHistoryStack((prev) => [...prev, projectRef.current]);
    setRedoStack((prev) => prev.slice(0, -1));
    setProject(next);
  };

  useEffect(() => {
    projectRef.current = project;
  }, [project]);

  // Restore permanent user samples to AudioEngine on startup
  useEffect(() => {
    restoreUserCustomSamplesToAudioEngine();
  }, []);

  // Periodic Auto-Save
  useEffect(() => {
    if (autoSaveIntervalSec <= 0) return;
    const interval = setInterval(() => {
      try {
        localStorage.setItem('ablemini_mint_mocha_state', JSON.stringify(projectRef.current));
        setLastSavedTimestamp(Date.now());
        setLastSavedText('Just now');
      } catch {
        // quota
      }
    }, autoSaveIntervalSec * 1000);
    return () => clearInterval(interval);
  }, [autoSaveIntervalSec]);

  // Human-readable "Saved X ago" text ticker
  useEffect(() => {
    const timer = setInterval(() => {
      const diffSec = Math.floor((Date.now() - lastSavedTimestamp) / 1000);
      if (diffSec < 6) {
        setLastSavedText('Just now');
      } else if (diffSec < 60) {
        setLastSavedText(`Saved ${diffSec}s ago`);
      } else {
        const min = Math.floor(diffSec / 60);
        setLastSavedText(`Saved ${min}m ago`);
      }
    }, 4000);
    return () => clearInterval(timer);
  }, [lastSavedTimestamp]);

  const handleSaveProjectNow = () => {
    try {
      localStorage.setItem('ablemini_mint_mocha_state', JSON.stringify(projectRef.current));
      setLastSavedTimestamp(Date.now());
      setLastSavedText('Just now');
    } catch {
      // quota
    }
  };

  // Export Desktop Project File (.ablemini JSON)
  const handleExportProjectFile = () => {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(project, null, 2));
    const dlAnchorElem = document.createElement('a');
    dlAnchorElem.setAttribute('href', dataStr);
    const cleanName = (project.name || 'mint_mocha_project').toLowerCase().replace(/[^a-z0-9_-]/g, '_');
    dlAnchorElem.setAttribute('download', `${cleanName}.ablemini`);
    dlAnchorElem.click();
  };

  // Import Desktop Project File (.ablemini or .json)
  const handleImportProjectFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (parsed && Array.isArray(parsed.tracks)) {
        pushUndoSnapshot();
        setProject(parsed);
      } else {
        alert('Invalid project file format.');
      }
    } catch {
      alert(`Could not load project file "${file.name}".`);
    }
  };

  // Sync Audio DSP with tracks
  useEffect(() => {
    project.tracks.forEach((t) => {
      audioEngine.registerTrack(t);
    });
  }, [project.tracks, audioEngine]);

  useEffect(() => {
    audioEngine.setMasterVolume(project.masterVolume);
  }, [project.masterVolume, audioEngine]);

  useEffect(() => {
    audioEngine.setBpm(project.bpm);
    audioEngine.setLoop(project.loopStartBeat, project.loopEndBeat, project.isLooping);
  }, [project.bpm, project.loopStartBeat, project.loopEndBeat, project.isLooping, audioEngine]);

  // Audio Clock & Keyboard Shortcuts
  useEffect(() => {
    audioEngine.onBeatTick = (beat, bar, q, s) => {
      setCurrentBeat(beat);
      setBarNumber(bar);
      setQuarterBeat(q);
      setSixteenth(s);
    };

    audioEngine.onPlaybackStateChange = (playing) => {
      setIsPlaying(playing);
    };

    const vuInterval = setInterval(() => {
      if (audioEngine.isRunning()) {
        setMasterLevels(audioEngine.getMasterPeakLevels());
      } else {
        setMasterLevels({ left: 0, right: 0 });
      }
    }, 80);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      audioEngine.initContext();

      // Undo / Redo Global Hotkeys
      if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || e.key === 'Y')) {
        e.preventDefault();
        handleRedo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        handleSaveProjectNow();
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.key === 'r' || e.key === 'R') {
        setIsRecording((rec) => !rec);
      } else if (e.key === 'm' || e.key === 'M') {
        handleToggleMetronome();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      clearInterval(vuInterval);
    };
  }, []);

  const handleTogglePlay = () => {
    audioEngine.initContext();
    if (isPlaying) {
      audioEngine.stopPlayback();
      setIsPlaying(false);
    } else {
      audioEngine.startPlayback(() => projectRef.current.tracks);
      setIsPlaying(true);
    }
  };

  const handleStop = () => {
    audioEngine.initContext();
    audioEngine.stopPlayback();
    setIsPlaying(false);
    const start = project.isLooping ? project.loopStartBeat : 0;
    audioEngine.setPlayheadBeat(start);
    setCurrentBeat(start);
    setBarNumber(Math.floor(start / 4) + 1);
    setQuarterBeat((Math.floor(start) % 4) + 1);
    setSixteenth(1);
  };

  const handleToggleMetronome = () => {
    const next = !isMetronomeOn;
    setIsMetronomeOn(next);
    audioEngine.setMetronome(next);
  };

  const handleBpmChange = (newBpm: number) => {
    setProject((p) => ({ ...p, bpm: newBpm }));
  };

  const handleUpdateTrack = (trackId: string, updates: Partial<Track>) => {
    setProject((p) => ({
      ...p,
      tracks: p.tracks.map((t) => (t.id === trackId ? { ...t, ...updates } : t)),
    }));
  };

  // Delete Track option
  const handleDeleteTrack = (trackId: string) => {
    if (project.tracks.length <= 1) {
      alert('Cannot delete the last remaining track.');
      return;
    }
    pushUndoSnapshot();
    audioEngine.unregisterTrack(trackId);
    setProject((p) => {
      const remaining = p.tracks.filter((t) => t.id !== trackId);
      return {
        ...p,
        tracks: remaining,
        selectedTrackId: p.selectedTrackId === trackId ? remaining[0].id : p.selectedTrackId,
      };
    });
  };

  // Add new empty MIDI Track (Notes only, silent until device or sampler is loaded)
  const handleAddMidiTrack = () => {
    pushUndoSnapshot();
    const nextNum = project.tracks.length + 1;
    const newTrack: Track = {
      id: `trk_${Date.now()}`,
      name: `${nextNum} MIDI Track`,
      type: 'midi',
      color: MINT_MOCHA_COLORS.mint,
      volume: 0.85,
      pan: 0,
      mute: false,
      solo: false,
      instrumentType: 'empty',
      waveform: 'sine',
      attack: 0.01,
      release: 0.25,
      fx: {
        reverbMix: 0.1,
        filterCutoff: 14000,
        pitchSemitones: 0,
      },
      notes: [],
      clipStartBeat: 0,
      clipDurationBeats: 16,
    };

    setProject((p) => ({
      ...p,
      tracks: [...p.tracks, newTrack],
      selectedTrackId: newTrack.id,
    }));
  };

  // Add Audio Sample File as a track (All formats supported: MP3, WAV, OGG, FLAC, M4A, AAC)
  const handleAddAudioSampleFile = async (file: File) => {
    try {
      const res = await audioEngine.decodeAudioFile(file);
      pushUndoSnapshot();
      const nextNum = project.tracks.length + 1;

      const newTrack: Track = {
        id: `trk_audio_${Date.now()}`,
        name: `${nextNum} ${file.name.replace(/\.[^/.]+$/, '')}`,
        type: 'audio',
        color: MINT_MOCHA_COLORS.mint,
        volume: 0.9,
        pan: 0,
        mute: false,
        solo: false,
        instrumentType: 'drums',
        waveform: 'square',
        attack: 0.01,
        release: 0.1,
        fx: {
          reverbMix: 0.1,
          filterCutoff: 16000,
          pitchSemitones: 0,
        },
        notes: [],
        audioClip: {
          id: `clip_${Date.now()}`,
          name: file.name,
          bufferId: res.bufferId,
          startBeat: 0,
          durationBeats: 32,
          peaks: res.peaks,
        },
      };

      setProject((p) => ({
        ...p,
        tracks: [...p.tracks, newTrack],
        selectedTrackId: newTrack.id,
      }));
    } catch {
      alert(`Could not decode audio file "${file.name}". Please ensure it is a valid audio format.`);
    }
  };

  // Add Built-in Real Instrument Track (Soundfonts 30+, Piano, Rhodes, Pluck, Lead, Bass, Pad, 808 Drums, Simpler)
  const handleAddInstrumentTrack = (preset: {
    name: string;
    type: 'midi' | 'audio';
    instrumentType: 'piano' | 'rhodes' | 'pluck' | 'lead' | 'bass' | 'pad' | 'drums' | 'sampler' | 'synth' | 'custom';
    color: string;
    soundfontInstrumentId?: string;
    waveform?: 'sawtooth' | 'square' | 'triangle' | 'sine';
    attack?: number;
    release?: number;
    filterCutoff?: number;
    samplerPreset?: import('./utils/presets').CustomSamplerPreset;
    activeVstInstrument?: VstPluginInstance;
  }) => {
    pushUndoSnapshot();
    audioEngine.initContext();
    const nextNum = project.tracks.length + 1;

    if (preset.instrumentType === 'sampler') {
      const samplerPreset = preset.samplerPreset;

      const newTrack: Track = {
        id: `trk_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
        name: samplerPreset ? `${nextNum} ${samplerPreset.name}` : `${nextNum} Simpler`,
        type: 'midi',
        color: preset.color || '#57d99f',
        volume: 0.9,
        pan: 0,
        mute: false,
        solo: false,
        instrumentType: 'sampler',
        waveform: samplerPreset?.waveform || 'sine',
        attack: samplerPreset?.attack ?? 0.01,
        release: samplerPreset?.release ?? 0.35,
        sampleBufferId: samplerPreset?.sampleBufferId || 'default_sampler',
        sampleFileName: samplerPreset?.sampleFileName || 'Drop Audio or Load Sample',
        samplePeaks: samplerPreset?.samplePeaks || [
          0.85, 0.72, 0.65, 0.58, 0.52, 0.46, 0.41, 0.36, 0.32, 0.28, 0.24, 0.21, 0.18, 0.15,
          0.13, 0.11, 0.09, 0.08, 0.07, 0.06, 0.05, 0.04, 0.04, 0.03, 0.03, 0.02, 0.02, 0.01,
        ],
        sampleDurationSeconds: samplerPreset?.sampleDurationSeconds || 1.6,
        sampleTrimStart: samplerPreset?.sampleTrimStart ?? 0,
        sampleTrimEnd: samplerPreset?.sampleTrimEnd ?? 1,
        samplePitchSemitones: samplerPreset?.samplePitchSemitones ?? 0,
        samplePlaybackMode: samplerPreset?.samplePlaybackMode ?? 'classic',
        fx: samplerPreset?.fx || {
          reverbMix: 0.2,
          filterCutoff: 12000,
          pitchSemitones: 0,
        },
        notes: [], // Clean, blank empty MIDI track ready for sampling!
      };

      setProject((p) => ({
        ...p,
        tracks: [...p.tracks, newTrack],
        selectedTrackId: newTrack.id,
      }));
      return;
    }

    let waveform: 'sawtooth' | 'square' | 'triangle' | 'sine' = 'sawtooth';
    let attack = 0.02;
    let release = 0.25;
    let filterCutoff = 4500;
    let reverbMix = 0.2;

    if (preset.instrumentType === 'piano') {
      waveform = 'triangle';
      attack = 0.005;
      release = 0.35;
      filterCutoff = 8000;
      reverbMix = 0.25;
    } else if (preset.instrumentType === 'rhodes') {
      waveform = 'sine';
      attack = 0.008;
      release = 0.45;
      filterCutoff = 5500;
      reverbMix = 0.3;
    } else if (preset.instrumentType === 'pluck') {
      waveform = 'triangle';
      attack = 0.004;
      release = 0.2;
      filterCutoff = 6000;
      reverbMix = 0.2;
    } else if (preset.instrumentType === 'bass') {
      waveform = 'triangle';
      attack = 0.01;
      release = 0.15;
      filterCutoff = 900;
      reverbMix = 0.05;
    } else if (preset.instrumentType === 'pad') {
      waveform = 'sine';
      attack = 0.35;
      release = 0.8;
      filterCutoff = 4000;
      reverbMix = 0.45;
    } else if (preset.instrumentType === 'lead') {
      waveform = 'sawtooth';
      attack = 0.01;
      release = 0.2;
      filterCutoff = 5000;
      reverbMix = 0.2;
    } else if (preset.instrumentType === 'drums') {
      waveform = 'sine';
      attack = 0.002;
      release = 0.2;
      filterCutoff = 14000;
      reverbMix = 0.15;
    }

    if (preset.waveform) waveform = preset.waveform;
    if (preset.attack !== undefined) attack = preset.attack;
    if (preset.release !== undefined) release = preset.release;
    if (preset.filterCutoff !== undefined) filterCutoff = preset.filterCutoff;

    const newTrack: Track = {
      id: `trk_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
      name: `${nextNum} ${preset.name}`,
      type: preset.type,
      color: preset.color,
      volume: 0.85,
      pan: 0,
      mute: false,
      solo: false,
      instrumentType: preset.instrumentType,
      soundfontInstrumentId: preset.soundfontInstrumentId,
      waveform,
      attack,
      release,
      fx: {
        reverbMix,
        filterCutoff,
        pitchSemitones: 0,
      },
      notes: preset.instrumentType === 'drums'
        ? [
            { id: `dn1_${Date.now()}`, pitch: 36, startBeat: 0, durationBeats: 0.25, velocity: 115 }, // Kick
            { id: `dn2_${Date.now()}`, pitch: 36, startBeat: 2, durationBeats: 0.25, velocity: 110 }, // Kick
            { id: `dn3_${Date.now()}`, pitch: 37, startBeat: 1, durationBeats: 0.25, velocity: 105 }, // Snare
            { id: `dn4_${Date.now()}`, pitch: 37, startBeat: 3, durationBeats: 0.25, velocity: 105 }, // Snare
            { id: `dn5_${Date.now()}`, pitch: 39, startBeat: 0, durationBeats: 0.25, velocity: 90 },  // Hat
            { id: `dn6_${Date.now()}`, pitch: 39, startBeat: 0.5, durationBeats: 0.25, velocity: 85 },
            { id: `dn7_${Date.now()}`, pitch: 39, startBeat: 1, durationBeats: 0.25, velocity: 90 },
            { id: `dn8_${Date.now()}`, pitch: 39, startBeat: 1.5, durationBeats: 0.25, velocity: 85 },
            { id: `dn9_${Date.now()}`, pitch: 39, startBeat: 2, durationBeats: 0.25, velocity: 90 },
            { id: `dn10_${Date.now()}`, pitch: 39, startBeat: 2.5, durationBeats: 0.25, velocity: 85 },
            { id: `dn11_${Date.now()}`, pitch: 39, startBeat: 3, durationBeats: 0.25, velocity: 90 },
            { id: `dn12_${Date.now()}`, pitch: 39, startBeat: 3.5, durationBeats: 0.25, velocity: 85 },
          ]
        : [],
      drumPads: preset.instrumentType === 'drums' ? createDefaultDrumPads('808') : undefined,
      activeVstInstrument: preset.activeVstInstrument,
    };

    setProject((p) => ({
      ...p,
      tracks: [...p.tracks, newTrack],
      selectedTrackId: newTrack.id,
    }));
  };

  // Add Sample Item as new Audio Track from Categorized Sample Library
  const handleAddSampleItemTrack = (sampleItem: SampleItem) => {
    pushUndoSnapshot();
    audioEngine.initContext();
    const ctx = audioEngine.getContext();
    if (!ctx) return;

    const buf = generateSampleAudioBuffer(ctx, sampleItem);
    const bufId = `buf_${Date.now()}_${sampleItem.id}`;
    audioEngine.storeAudioBuffer(bufId, buf);
    const realPeaks = audioEngine.extractPeaks(buf, 128);

    const nextNum = project.tracks.length + 1;
    const newTrack: Track = {
      id: `trk_audio_${Date.now()}`,
      name: `${nextNum} ${sampleItem.name.replace(/\.[^/.]+$/, '')}`,
      type: 'audio',
      color: sampleItem.color || MINT_MOCHA_COLORS.mint,
      volume: 0.9,
      pan: 0,
      mute: false,
      solo: false,
      instrumentType: 'drums',
      waveform: 'square',
      attack: 0.01,
      release: 0.1,
      fx: {
        reverbMix: 0.1,
        filterCutoff: 16000,
        pitchSemitones: 0,
      },
      notes: [],
      audioClip: {
        id: `clip_${Date.now()}`,
        name: sampleItem.name,
        bufferId: bufId,
        startBeat: 0,
        durationBeats: Math.max(4, Math.round(sampleItem.durationSeconds / (60 / (project.bpm || 120)))),
        peaks: realPeaks,
      },
    };

    setProject((p) => ({
      ...p,
      tracks: [...p.tracks, newTrack],
      selectedTrackId: newTrack.id,
    }));
  };

  // Add User Custom Sample as new Audio Track from My Library
  const handleAddUserSampleTrack = async (smp: UserCustomSample) => {
    pushUndoSnapshot();
    audioEngine.initContext();
    const ctx = audioEngine.getContext();
    if (!ctx) return;

    let buffer = audioEngine.getAudioBuffer(smp.bufferId);
    if (!buffer && smp.dataUrl) {
      try {
        const res = await fetch(smp.dataUrl);
        const arrayBuf = await res.arrayBuffer();
        buffer = await ctx.decodeAudioData(arrayBuf);
        audioEngine.storeAudioBuffer(smp.bufferId, buffer);
      } catch {
        // ignore
      }
    }

    const nextNum = project.tracks.length + 1;
    const newTrack: Track = {
      id: `trk_audio_${Date.now()}`,
      name: `${nextNum} ${smp.name}`,
      type: 'audio',
      color: MINT_MOCHA_COLORS.mint,
      volume: 0.9,
      pan: 0,
      mute: false,
      solo: false,
      instrumentType: 'drums',
      waveform: 'square',
      attack: 0.01,
      release: 0.1,
      fx: {
        reverbMix: 0.1,
        filterCutoff: 16000,
        pitchSemitones: 0,
      },
      notes: [],
      audioClip: {
        id: `clip_${Date.now()}`,
        name: smp.name,
        bufferId: smp.bufferId,
        startBeat: 0,
        durationBeats: Math.max(4, Math.round(smp.durationSeconds / (60 / (project.bpm || 120)))),
        peaks: smp.peaks,
      },
    };

    setProject((p) => ({
      ...p,
      tracks: [...p.tracks, newTrack],
      selectedTrackId: newTrack.id,
    }));
  };

  // Add VST Instrument Track & open its GUI window
  const handleAddVstInstrumentTrack = (definition: VstPluginDefinition) => {
    pushUndoSnapshot();
    const inst = createVstInstance(definition);
    const nextNum = project.tracks.length + 1;
    const newTrack: Track = {
      id: `trk_vst_${Date.now()}`,
      name: `${nextNum} ${definition.name}`,
      type: 'midi',
      color: MINT_MOCHA_COLORS.mint,
      volume: 0.85,
      pan: 0,
      mute: false,
      solo: false,
      instrumentType: 'synth',
      waveform: 'sawtooth',
      attack: 0.01,
      release: 0.35,
      fx: {
        reverbMix: 0.15,
        filterCutoff: 14000,
        pitchSemitones: 0,
      },
      notes: [],
      activeVstInstrument: inst,
    };

    setProject((p) => ({
      ...p,
      tracks: [...p.tracks, newTrack],
      selectedTrackId: newTrack.id,
    }));

    setActiveVstModal({
      instance: inst,
      trackName: newTrack.name,
      trackId: newTrack.id,
    });
  };

  // Add VST Effect to specified track & open GUI
  const handleAddVstEffectToTrack = (trackId: string, definition: VstPluginDefinition) => {
    pushUndoSnapshot();
    const inst = createVstInstance(definition);
    setProject((p) => {
      const trk = p.tracks.find((t) => t.id === trackId);
      if (!trk || trackId === 'new_track') {
        // Auto-create a track to host this effect
        const nextNum = p.tracks.length + 1;
        const newTrack: Track = {
          id: `trk_fx_${Date.now()}`,
          name: `${nextNum} ${definition.name}`,
          type: 'midi',
          color: definition.color || MINT_MOCHA_COLORS.mint,
          volume: 0.85,
          pan: 0,
          mute: false,
          solo: false,
          instrumentType: 'synth',
          waveform: 'sawtooth',
          attack: 0.01,
          release: 0.35,
          fx: { reverbMix: 0.15, filterCutoff: 14000, pitchSemitones: 0 },
          notes: [],
          vstPlugins: [inst],
        };

        setActiveVstModal({
          instance: inst,
          trackName: newTrack.name,
          trackId: newTrack.id,
        });

        return {
          ...p,
          tracks: [...p.tracks, newTrack],
          selectedTrackId: newTrack.id,
        };
      }

      const trackName = trk.name;
      const updated = p.tracks.map((t) => {
        if (t.id === trackId) {
          return {
            ...t,
            vstPlugins: [...(t.vstPlugins || []), inst],
          };
        }
        return t;
      });

      setActiveVstModal({
        instance: inst,
        trackName,
        trackId,
      });

      return { ...p, tracks: updated };
    });
  };

  const handleDropVstEffect = (trackId: string, vstPluginId: string) => {
    const def = BUILTIN_VST_PLUGINS.find((p) => p.id === vstPluginId);
    if (def) {
      handleAddVstEffectToTrack(trackId, def);
    }
  };

  const handleOpenVstWindow = (instance: VstPluginInstance, trackName: string, trackId: string) => {
    setActiveVstModal({ instance, trackName, trackId });
  };

  const handleCloseVstWindow = () => {
    setActiveVstModal(null);
  };

  const handleUpdateVstParameters = (instanceId: string, parameters: Record<string, number>) => {
    if (!activeVstModal) return;
    const { trackId } = activeVstModal;

    setProject((prev) => ({
      ...prev,
      tracks: prev.tracks.map((t) => {
        if (t.id !== trackId) return t;

        if (t.activeVstInstrument && t.activeVstInstrument.instanceId === instanceId) {
          const updatedInst = { ...t.activeVstInstrument, parameters };
          setActiveVstModal((curr) => (curr ? { ...curr, instance: updatedInst } : null));
          return { ...t, activeVstInstrument: updatedInst };
        }

        if (t.vstPlugins) {
          const updatedPlugins = t.vstPlugins.map((p) =>
            p.instanceId === instanceId ? { ...p, parameters } : p
          );
          const found = updatedPlugins.find((p) => p.instanceId === instanceId);
          if (found) {
            setActiveVstModal((curr) => (curr ? { ...curr, instance: found } : null));
          }
          return { ...t, vstPlugins: updatedPlugins };
        }

        return t;
      }),
    }));
  };

  const handleUpdateDrumPads = (pads: DrumPad[]) => {
    setProject((p) => ({
      ...p,
      tracks: p.tracks.map((t) =>
        t.id === p.selectedTrackId ? { ...t, drumPads: pads } : t
      ),
    }));
  };

  // Add note in active MIDI track
  const handleAddNote = (note: MidiNote) => {
    pushUndoSnapshot();
    setProject((p) => ({
      ...p,
      tracks: p.tracks.map((t) =>
        t.id === p.selectedTrackId ? { ...t, notes: [...t.notes, note] } : t
      ),
    }));
  };

  // Delete note in active MIDI track
  const handleDeleteNote = (noteId: string) => {
    pushUndoSnapshot();
    setProject((p) => ({
      ...p,
      tracks: p.tracks.map((t) =>
        t.id === p.selectedTrackId ? { ...t, notes: t.notes.filter((n) => n.id !== noteId) } : t
      ),
    }));
  };

  const handleClearNotes = () => {
    pushUndoSnapshot();
    setProject((p) => ({
      ...p,
      tracks: p.tracks.map((t) =>
        t.id === p.selectedTrackId ? { ...t, notes: [] } : t
      ),
    }));
  };

  // Live recording of drum pad hits or piano keys while timeline is playing or recording
  const handleLiveRecordNote = (pitch: number, durationBeats: number = 0.25) => {
    if (!isRecording) return;
    const rawBeat = isPlaying ? currentBeat : 0;
    const startBeat = Math.max(0, Math.round(rawBeat * 4) / 4);

    const newNote: MidiNote = {
      id: `rec_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
      pitch,
      startBeat,
      durationBeats,
      velocity: 115,
    };

    setProject((p) => ({
      ...p,
      tracks: p.tracks.map((t) => {
        if (t.id !== p.selectedTrackId) return t;
        const filtered = t.notes.filter(
          (n) => !(n.pitch === pitch && Math.abs(n.startBeat - startBeat) < 0.15)
        );
        return {
          ...t,
          notes: [...filtered, newNote],
        };
      }),
    }));
  };

  // Switch drum kit (808, 909, acoustic, lofi)
  const handleSwitchDrumKit = (
    kitName: '808' | '909' | 'acoustic' | 'lofi' | string,
    customPads?: DrumPad[]
  ) => {
    pushUndoSnapshot();
    const newPads = customPads || createDefaultDrumPads(kitName);
    setProject((p) => ({
      ...p,
      tracks: p.tracks.map((t) =>
        t.id === p.selectedTrackId
          ? {
              ...t,
              drumKitName: kitName,
              drumPads: newPads,
            }
          : t
      ),
    }));
  };

  const activeTrack = project.tracks.find((t) => t.id === project.selectedTrackId) || project.tracks[0];
  const activeTrackRef = useRef(activeTrack);
  const isRecordingRef = useRef(isRecording);

  useEffect(() => {
    activeTrackRef.current = activeTrack;
  }, [activeTrack]);

  useEffect(() => {
    isRecordingRef.current = isRecording;
  }, [isRecording]);

  // Hardware MIDI Subsystem Initialization
  useEffect(() => {
    midiManager.init().then(() => {
      setMidiDevices(midiManager.getDevices());
    });

    midiManager.onDevicesChange = (devs) => {
      setMidiDevices([...devs]);
    };

    midiManager.onMappingsChange = (maps) => {
      setMidiMappings([...maps]);
    };

    midiManager.onLearningStateChange = (learning, target) => {
      setIsMidiLearning(learning);
      setLearningTarget(target);
    };

    midiManager.onActivity = (ev) => {
      setLastMidiActivity(ev);
      setIsMidiActive(true);
      if (midiLedTimerRef.current) {
        window.clearTimeout(midiLedTimerRef.current);
      }
      midiLedTimerRef.current = window.setTimeout(() => {
        setIsMidiActive(false);
      }, 140);
    };

    // Low-Latency Note-On directly triggering synth/sampler/drums
    midiManager.handleNoteOn = (pitch, velocity) => {
      audioEngine.initContext();
      const trk = activeTrackRef.current;
      if (trk) {
        audioEngine.noteOn(pitch, velocity, trk);
        if (isRecordingRef.current) {
          handleLiveRecordNote(pitch);
        }
      }
    };

    // Low-Latency Note-Off
    midiManager.handleNoteOff = (pitch) => {
      const trk = activeTrackRef.current;
      if (trk) {
        audioEngine.noteOff(pitch, trk.id);
      }
    };

    // Real-Time CC & Action Dispatcher
    midiManager.handleAction = (action, val, trackIndex, padIndex) => {
      audioEngine.initContext();
      switch (action) {
        case 'masterVolume': {
          const vol = Math.min(1.2, Math.max(0, (val / 127) * 1.2));
          setProject((p) => ({ ...p, masterVolume: vol }));
          break;
        }
        case 'trackVolume': {
          const idx = trackIndex ?? 0;
          const vol = Math.min(1.0, Math.max(0, val / 127));
          setProject((p) => {
            if (!p.tracks[idx]) return p;
            return {
              ...p,
              tracks: p.tracks.map((t, i) => (i === idx ? { ...t, volume: vol } : t)),
            };
          });
          break;
        }
        case 'trackPan': {
          const idx = trackIndex ?? 0;
          const pan = Number(((val - 64) / 64).toFixed(2));
          setProject((p) => {
            if (!p.tracks[idx]) return p;
            return {
              ...p,
              tracks: p.tracks.map((t, i) => (i === idx ? { ...t, pan } : t)),
            };
          });
          break;
        }
        case 'trackCutoff': {
          const idx = trackIndex ?? 0;
          const cutoff = Math.round(40 * Math.pow(18000 / 40, val / 127));
          setProject((p) => {
            if (!p.tracks[idx]) return p;
            return {
              ...p,
              tracks: p.tracks.map((t, i) =>
                i === idx ? { ...t, fx: { ...t.fx, filterCutoff: cutoff } } : t
              ),
            };
          });
          break;
        }
        case 'trackReverb': {
          const idx = trackIndex ?? 0;
          const reverb = Number(((val / 127) * 0.85).toFixed(2));
          setProject((p) => {
            if (!p.tracks[idx]) return p;
            return {
              ...p,
              tracks: p.tracks.map((t, i) =>
                i === idx ? { ...t, fx: { ...t.fx, reverbMix: reverb } } : t
              ),
            };
          });
          break;
        }
        case 'activeTrackVolume': {
          const vol = Math.min(1.0, Math.max(0, val / 127));
          const trk = activeTrackRef.current;
          if (trk) handleUpdateTrack(trk.id, { volume: vol });
          break;
        }
        case 'activeTrackPan': {
          const pan = Number(((val - 64) / 64).toFixed(2));
          const trk = activeTrackRef.current;
          if (trk) handleUpdateTrack(trk.id, { pan });
          break;
        }
        case 'activeTrackCutoff': {
          const cutoff = Math.round(40 * Math.pow(18000 / 40, val / 127));
          const trk = activeTrackRef.current;
          if (trk) handleUpdateTrack(trk.id, { fx: { ...trk.fx, filterCutoff: cutoff } });
          break;
        }
        case 'activeTrackReverb': {
          const reverb = Number(((val / 127) * 0.85).toFixed(2));
          const trk = activeTrackRef.current;
          if (trk) handleUpdateTrack(trk.id, { fx: { ...trk.fx, reverbMix: reverb } });
          break;
        }
        case 'activeTrackPitch': {
          let semitones = 0;
          if (val >= -1 && val <= 1) {
            semitones = Math.round(val * 2);
          } else {
            semitones = Math.round(((val - 64) / 64) * 12);
          }
          const trk = activeTrackRef.current;
          if (trk) handleUpdateTrack(trk.id, { fx: { ...trk.fx, pitchSemitones: semitones } });
          break;
        }
        case 'playToggle': {
          if (val > 0) handleTogglePlay();
          break;
        }
        case 'stop': {
          if (val > 0) handleStop();
          break;
        }
        case 'recordToggle': {
          if (val > 0) setIsRecording((r) => !r);
          break;
        }
        case 'loopToggle': {
          if (val > 0) setProject((p) => ({ ...p, isLooping: !p.isLooping }));
          break;
        }
        case 'metronomeToggle': {
          if (val > 0) handleToggleMetronome();
          break;
        }
        case 'selectTrackPrev': {
          if (val > 0) {
            setProject((p) => {
              const curIdx = p.tracks.findIndex((t) => t.id === p.selectedTrackId);
              const nextIdx = (curIdx - 1 + p.tracks.length) % p.tracks.length;
              return { ...p, selectedTrackId: p.tracks[nextIdx].id };
            });
          }
          break;
        }
        case 'selectTrackNext': {
          if (val > 0) {
            setProject((p) => {
              const curIdx = p.tracks.findIndex((t) => t.id === p.selectedTrackId);
              const nextIdx = (curIdx + 1) % p.tracks.length;
              return { ...p, selectedTrackId: p.tracks[nextIdx].id };
            });
          }
          break;
        }
        case 'drumPad': {
          const pIdx = padIndex ?? 0;
          const trk = activeTrackRef.current;
          if (trk && trk.drumPads && trk.drumPads[pIdx]) {
            const pad = trk.drumPads[pIdx];
            audioEngine.triggerDrumPad(pad, trk.id);
            if (isRecordingRef.current) {
              handleLiveRecordNote(36 + pad.id);
            }
          }
          break;
        }
      }
    };
  }, []);

  return (
    <div className="flex flex-col h-screen w-screen bg-[#141615] text-[#d6ded9] overflow-hidden select-none font-sans">
      {/* Mint Mocha Top Bar */}
      <TopBar
        bpm={project.bpm}
        onBpmChange={handleBpmChange}
        isPlaying={isPlaying}
        onTogglePlay={handleTogglePlay}
        onStop={handleStop}
        isRecording={isRecording}
        onToggleRecord={() => setIsRecording(!isRecording)}
        isLooping={project.isLooping}
        onToggleLoop={() => setProject((p) => ({ ...p, isLooping: !p.isLooping }))}
        isMetronomeOn={isMetronomeOn}
        onToggleMetronome={handleToggleMetronome}
        barNumber={barNumber}
        quarterBeat={quarterBeat}
        sixteenth={sixteenth}
        onRenderWav={() => setIsExportOpen(true)}
        onAddTrack={(type) => (type === 'midi' ? handleAddMidiTrack() : undefined)}
        midiDevices={midiDevices}
        isMidiActive={isMidiActive}
        isMidiLearning={isMidiLearning}
        onToggleMidiLearn={() => {
          if (isMidiLearning) {
            midiManager.cancelLearning();
          } else {
            midiManager.startLearning('activeTrackCutoff');
          }
        }}
        onOpenMidiSettings={() => setIsMidiModalOpen(true)}
        lastMidiActivity={lastMidiActivity}
        canUndo={historyStack.length > 0}
        canRedo={redoStack.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        autoSaveStatus={{
          enabled: autoSaveIntervalSec > 0,
          lastSavedText,
          intervalSec: autoSaveIntervalSec,
        }}
        onChangeAutoSaveInterval={setAutoSaveIntervalSec}
        onSaveProjectNow={handleSaveProjectNow}
        onExportProjectFile={handleExportProjectFile}
        onImportProjectFile={handleImportProjectFile}
        onNewBlankProject={() => {
          pushUndoSnapshot();
          setProject({
            ...createDefaultProject(),
            tracks: [],
            selectedTrackId: '',
          });
        }}
      />

      {/* Main Workspace (Minimizable Side Dashboard + Multitrack Arrangement Timeline) */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Side Dashboard: Track adding, active sound & simple effects, minimizable */}
        <SideDashboard
          selectedTrack={activeTrack}
          onAddMidiTrack={handleAddMidiTrack}
          onAddAudioSampleFile={handleAddAudioSampleFile}
          onAddSampleItemTrack={handleAddSampleItemTrack}
          onAddUserSampleTrack={handleAddUserSampleTrack}
          onAddInstrumentTrack={handleAddInstrumentTrack}
          onDeleteSelectedTrack={handleDeleteTrack}
          onUpdateTrack={handleUpdateTrack}
        />

        {/* Center Arrangement Timeline: Track controls next to each lane, real waveforms, no clutter */}
        <ArrangementTimeline
          tracks={project.tracks}
          selectedTrackId={project.selectedTrackId}
          currentBeat={currentBeat}
          isLooping={project.isLooping}
          loopStartBeat={project.loopStartBeat}
          loopEndBeat={project.loopEndBeat}
          onSelectTrack={(trkId) => setProject((p) => ({ ...p, selectedTrackId: trkId }))}
          onUpdateTrack={handleUpdateTrack}
          onDeleteTrack={handleDeleteTrack}
          onScrubTimeline={(beat) => {
            audioEngine.setPlayheadBeat(beat);
            setCurrentBeat(beat);
          }}
          onSetLoopRange={(start, end) => {
            const startBeat = Math.max(0, Math.min(start, end));
            const endBeat = Math.max(startBeat + 1, Math.max(start, end));
            audioEngine.setLoop(startBeat, endBeat, project.isLooping);
            setProject((p) => ({ ...p, loopStartBeat: startBeat, loopEndBeat: endBeat }));
          }}
          onOpenPianoRoll={(trkId) => setProject((p) => ({ ...p, selectedTrackId: trkId }))}
          masterVolume={project.masterVolume}
          onMasterVolumeChange={(vol) => setProject((p) => ({ ...p, masterVolume: vol }))}
          masterLevels={masterLevels}
          onDropVstEffect={handleDropVstEffect}
          bpm={project.bpm}
        />
      </div>

      {/* Bottom Deck: Piano Roll + Drum Rack & Simpler Sampler, with custom height */}
      <PianoRollDeck
        selectedTrack={activeTrack}
        drumPads={activeTrack?.drumPads || createDefaultDrumPads(activeTrack?.drumKitName || '808')}
        onUpdateDrumPads={handleUpdateDrumPads}
        onAddNote={handleAddNote}
        onDeleteNote={handleDeleteNote}
        onClearNotes={handleClearNotes}
        onUpdateTrack={handleUpdateTrack}
        isRecording={isRecording}
        onLiveRecordNote={handleLiveRecordNote}
        onSwitchKit={handleSwitchDrumKit}
        currentBeat={currentBeat}
        isPlaying={isPlaying}
        bpm={project.bpm}
      />

      {/* Audio Rendering & WAV Export Modal */}
      <AudioExporter
        isOpen={isExportOpen}
        onClose={() => setIsExportOpen(false)}
        project={project}
      />

      {/* External MIDI & Custom Controller Mapping Studio */}
      <MidiSettingsModal
        isOpen={isMidiModalOpen}
        onClose={() => setIsMidiModalOpen(false)}
        devices={midiDevices}
        mappings={midiMappings}
        isLearning={isMidiLearning}
        learningTarget={learningTarget}
        onStartLearning={(target, trkIdx, pIdx) => midiManager.startLearning(target, trkIdx, pIdx)}
        onCancelLearning={() => midiManager.cancelLearning()}
        onDeleteMapping={(id) => midiManager.deleteMapping(id)}
        onClearAll={() => midiManager.clearAllMappings()}
        onLoadPreset={(preset) => midiManager.loadPreset(preset)}
        lastActivity={lastMidiActivity}
        trackCount={project.tracks.length}
        onTriggerTestNote={() => {
          audioEngine.initContext();
          const trk = activeTrackRef.current;
          if (trk) {
            audioEngine.noteOn(60, 110, trk);
            setTimeout(() => audioEngine.noteOff(60, trk.id), 250);
          }
        }}
      />

      {/* Floating VST 2 & 3 Plugin Window */}
      <VstPluginWindow
        instance={activeVstModal?.instance || null}
        trackName={activeVstModal?.trackName || ''}
        isOpen={Boolean(activeVstModal)}
        onClose={handleCloseVstWindow}
        onUpdateParameters={handleUpdateVstParameters}
        onAuditionNote={(pitch) => {
          audioEngine.initContext();
          const trk = activeTrackRef.current;
          if (trk) {
            audioEngine.noteOn(pitch, 100, trk);
            setTimeout(() => audioEngine.noteOff(pitch, trk.id), 250);
          }
        }}
      />
    </div>
  );
}
