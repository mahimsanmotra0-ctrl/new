/**
 * AbleMini Pi Audio OS - Drum Rack
 * Features:
 * - 4x4 or 6x6 drum pad grid with keyboard triggering
 * - Drag-and-drop local audio files (WAV, MP3, FLAC, OGG, M4A) directly onto any pad
 * - Detailed multi-channel PCM waveform display with dynamic timeline ruler & zoom
 * - Editable sample trim controls (start point, end point, volume, pitch transpose)
 */

import React, { useRef, useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Upload,
  Play,
  RotateCcw,
  Maximize2,
  Minimize2,
  Layers,
  Scissors,
  RefreshCw,
  Music,
  Bookmark,
  Trash2,
  Check,
  X,
  Pencil,
  ArrowRight,
} from 'lucide-react';
import { DrumPad, DrumPadSymbolId, MidiNote, Track } from '../types/daw';
import { AudioEngine } from '../audio/AudioEngine';
import { CanvasWaveform } from './CanvasWaveform';
import { DawSlider } from './DawSlider';
import { DrumPadSymbolIcon } from './DrumPadSymbolIcon';
import { DrumSlicerPanel } from './DrumSlicerPanel';
import {
  applySlicesToDrumPads,
  buildSlicesFromMarkers,
  createDefaultSlicerConfig,
  createMidiPatternFromSlices,
  detectTransientMarkers,
  estimateMusicalKeyLabel,
} from '../utils/drumSlicer';
import {
  DRUM_PAD_SYMBOLS,
  applyDrumPadSymbolChoice,
  getDrumPadSymbolMeta,
  resolveDrumPadSymbolId,
} from '../utils/drumPadSymbols';
import {
  CustomDrumKitPreset,
  getCustomDrumPresets,
  saveCustomDrumPreset,
  deleteCustomDrumPreset,
} from '../utils/presets';
import {
  clampFreeTrimRange,
  computeDragZoomLevel,
  computePanViewport,
  computeSmoothWheelZoomFactor,
  computeTimelineRulerTicks,
  computeZoomViewport,
} from '../utils/waveformGeometry';
import { mirrorTrimRange, reversePeaksArray } from '../utils/sampleReverse';
import { WaveformFadeOverlay } from './WaveformFadeOverlay';

function formatPadZoom(z: number): string {
  if (z >= 1000) return `${(z / 1000).toFixed(1)}kx`;
  if (z >= 10) return `${Math.round(z)}x`;
  return `${z.toFixed(1)}x`;
}

interface DrumRackDeckProps {
  selectedTrack?: Track;
  drumPads: DrumPad[];
  onUpdateDrumPads: (pads: DrumPad[]) => void;
  onUpdateTrack?: (trackId: string, updates: Partial<Track>) => void;
  onOpenDrumRoll?: () => void;
  isRecording?: boolean;
  onLiveRecordHit?: (pad: DrumPad) => void;
  onSwitchKit?: (kitName: '808' | '909' | 'acoustic' | 'lofi' | 'empty' | string, customPads?: DrumPad[]) => void;
  currentKitName?: '808' | '909' | 'acoustic' | 'lofi' | 'empty' | string;
  projectBpm?: number;
  projectKeyRoot?: number;
  onCreateMidiPatternClip?: (notes: MidiNote[], clipName: string) => void;
  selectedPadId?: number;
  onSelectPad?: (padId: number) => void;
}

export const DrumRackDeck: React.FC<DrumRackDeckProps> = ({
  selectedTrack,
  drumPads,
  onUpdateDrumPads,
  onUpdateTrack,
  onOpenDrumRoll,
  isRecording = false,
  onLiveRecordHit,
  onSwitchKit,
  currentKitName = '808',
  projectBpm = 120,
  projectKeyRoot = 0,
  onCreateMidiPatternClip,
  selectedPadId: controlledSelectedPadId,
  onSelectPad,
}) => {
  const [localSelectedPadId, setLocalSelectedPadId] = useState<number>(0);
  const selectedPadId = controlledSelectedPadId !== undefined ? controlledSelectedPadId : localSelectedPadId;
  const setSelectedPadId = (padId: number) => {
    setLocalSelectedPadId(padId);
    onSelectPad?.(padId);
  };
  const [gridSize, setGridSize] = useState<'4x4' | '6x6'>('4x4');
  const [activePadAnimation, setActivePadAnimation] = useState<number | null>(null);
  const [isExpandedWaveform, setIsExpandedWaveform] = useState<boolean>(false);
  const [isDraggingStart, setIsDraggingStart] = useState<boolean>(false);
  const [isDraggingEnd, setIsDraggingEnd] = useState<boolean>(false);
  const [padWaveformDrag, setPadWaveformDrag] = useState<{
    startX: number;
    anchorNorm: number;
    hasDragged: boolean;
  } | null>(null);
  const [editingPadId, setEditingPadId] = useState<number | null>(null);
  const [editingPadSource, setEditingPadSource] = useState<'grid' | 'header' | null>(null);
  const [padNameDraft, setPadNameDraft] = useState<string>('');
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [viewStart, setViewStart] = useState<number>(0);
  const [rulerZoomDrag, setRulerZoomDrag] = useState<{
    startX: number;
    startY: number;
    startZoom: number;
    startViewStart: number;
    anchorFraction: number;
    rulerWidth: number;
  } | null>(null);

  // Custom Drum Kits Presets State & Double-Click Pad Symbol Picker State
  const [isSaveKitModalOpen, setIsSaveKitModalOpen] = useState<boolean>(false);
  const [isMyKitsOpen, setIsMyKitsOpen] = useState<boolean>(false);
  const [kitNameInput, setKitNameInput] = useState<string>('');
  const [customKits, setCustomKits] = useState<CustomDrumKitPreset[]>(() => getCustomDrumPresets());
  const [saveKitNotice, setSaveKitNotice] = useState<string | null>(null);
  const [symbolPicker, setSymbolPicker] = useState<{ padId: number; anchorRect: DOMRect } | null>(null);
  const [symbolNameDraft, setSymbolNameDraft] = useState<string>('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const waveformContainerRef = useRef<HTMLDivElement | null>(null);
  const rulerRef = useRef<HTMLDivElement | null>(null);
  const myKitsRef = useRef<HTMLDivElement | null>(null);
  const symbolPopoverRef = useRef<HTMLDivElement | null>(null);

  const activeKitName = currentKitName || selectedTrack?.drumKitName || '808';

  const refreshCustomKits = useCallback(() => {
    setCustomKits(getCustomDrumPresets());
  }, []);

  useEffect(() => {
    const onPresetsChanged = () => {
      setCustomKits(getCustomDrumPresets());
    };
    window.addEventListener('ablemini-drum-presets-changed', onPresetsChanged);
    return () => window.removeEventListener('ablemini-drum-presets-changed', onPresetsChanged);
  }, []);

  useEffect(() => {
    if (!isMyKitsOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (myKitsRef.current && !myKitsRef.current.contains(e.target as Node)) {
        setIsMyKitsOpen(false);
      }
    };
    window.addEventListener('mousedown', onDocDown);
    return () => window.removeEventListener('mousedown', onDocDown);
  }, [isMyKitsOpen]);

  useEffect(() => {
    if (!symbolPicker) return;
    const onDocDown = (e: MouseEvent) => {
      if (symbolPopoverRef.current && !symbolPopoverRef.current.contains(e.target as Node)) {
        setSymbolPicker(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSymbolPicker(null);
    };
    window.addEventListener('mousedown', onDocDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDocDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [symbolPicker]);

  const handleSaveCurrentKit = () => {
    const trimmed = kitNameInput.trim();
    const name = trimmed || `Custom Drum Kit ${customKits.length + 1}`;
    const saved = saveCustomDrumPreset(name, drumPads);
    setCustomKits(getCustomDrumPresets());
    window.dispatchEvent(new Event('ablemini-drum-presets-changed'));
    if (onSwitchKit) {
      onSwitchKit(saved.name, saved.pads);
    } else if (selectedTrack && onUpdateTrack) {
      onUpdateTrack(selectedTrack.id, { drumKitName: saved.name });
    }
    setIsSaveKitModalOpen(false);
    setSaveKitNotice(`Saved "${saved.name}" to My Kits`);
    setTimeout(() => setSaveKitNotice(null), 3000);
  };

  const handleLoadCustomKit = (preset: CustomDrumKitPreset) => {
    onUpdateDrumPads(preset.pads);
    if (onSwitchKit) {
      onSwitchKit(preset.name, preset.pads);
    } else if (selectedTrack && onUpdateTrack) {
      onUpdateTrack(selectedTrack.id, { drumKitName: preset.name });
    }
    setIsMyKitsOpen(false);
  };

  const handleDeleteCustomKit = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    const updated = deleteCustomDrumPreset(id);
    setCustomKits(updated);
    window.dispatchEvent(new Event('ablemini-drum-presets-changed'));
  };

  const audioEngine = AudioEngine.getInstance();
  const currentPad = drumPads[selectedPadId] || drumPads[0];

  // Number of pads to display (16 for 4x4, 36 for 6x6)
  const displayPads = gridSize === '4x4' ? drumPads.slice(0, 16) : drumPads;

  // Keyboard shortcut listener for drum pad triggers & gate release
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      if (e.repeat) return;

      const key = e.key.toUpperCase();
      const pad = drumPads.find((p) => p.keyTrigger.toUpperCase() === key);
      if (pad && selectedTrack) {
        triggerPad(pad);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      const key = e.key.toUpperCase();
      const pad = drumPads.find((p) => p.keyTrigger.toUpperCase() === key);
      if (pad && selectedTrack) {
        releasePad(pad);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [drumPads, selectedTrack]);

  // Trigger drum pad playback with visual pop
  const triggerPad = (pad: DrumPad) => {
    if (!selectedTrack) return;
    audioEngine.initContext();
    audioEngine.triggerDrumPad(pad, selectedTrack.id);
    setActivePadAnimation(pad.id);
    setTimeout(() => setActivePadAnimation(null), 120);

    // Live recording support
    if (isRecording && onLiveRecordHit) {
      onLiveRecordHit(pad);
    }
  };

  const releasePad = (pad: DrumPad) => {
    if (!selectedTrack) return;
    if (pad.triggerBehavior === 'gate' || pad.triggerBehavior === 'thru') {
      audioEngine.releaseDrumPad(pad.id, selectedTrack.id, pad.release);
    }
  };

  const initializeSlicerFromPad = useCallback(
    (sourcePad: DrumPad, activate: boolean = true) => {
      if (!selectedTrack || !onUpdateTrack) return;
      const pcmEntry = audioEngine.getWaveformChannels(sourcePad.bufferId, sourcePad, Boolean(sourcePad.reverse));
      const pcmMono = pcmEntry?.channels?.[0];
      let existingPeaks: number[] = [];
      if (sourcePad.peaks && sourcePad.peaks.length >= 64) {
        existingPeaks = sourcePad.peaks;
      } else if (pcmMono && pcmMono.length > 0) {
        const pts = 256;
        const step = Math.max(1, Math.floor(pcmMono.length / pts));
        for (let i = 0; i < pts; i++) {
          let mx = 0;
          const s0 = i * step;
          const s1 = Math.min(pcmMono.length, s0 + step);
          for (let j = s0; j < s1; j++) {
            const a = Math.abs(pcmMono[j]);
            if (a > mx) mx = a;
          }
          existingPeaks.push(Math.round(mx * 1000) / 1000);
        }
      } else {
        existingPeaks = Array.from({ length: 256 }, (_, idx) => {
          const phase = (idx % 32) / 32;
          const env = Math.exp(-phase * 5.2) * (idx % 64 === 0 ? 0.95 : idx % 16 === 0 ? 0.72 : 0.42);
          return Math.max(-0.98, Math.min(0.98, Math.sin(idx * 0.65) * env + (idx % 32 === 0 ? 0.45 : 0)));
        });
      }
      const durSec = Math.max(0.25, sourcePad.durationSeconds || pcmEntry?.duration || (sourcePad.bufferId ? 2.0 : 1.6));
      const detBpm = sourcePad.bufferId ? audioEngine.analyzeBufferBpm(sourcePad.bufferId)?.bpm : undefined;
      const detectedBpm = detBpm && detBpm >= 45 && detBpm <= 220 ? Math.round(detBpm) : projectBpm;
      const detectedKey = estimateMusicalKeyLabel(existingPeaks, sourcePad.name || selectedTrack.name);
      const markers = detectTransientMarkers({
        peaks: existingPeaks,
        pcm: pcmMono,
        sampleRate: pcmEntry?.sampleRate || 44100,
        durationSec: durSec,
        sensitivity: 62,
        minSliceMs: 70,
        preAttackMs: 4,
        zeroCrossingSnap: true,
        maxSlices: 64,
      });
      const slices = buildSlicesFromMarkers(markers, []);
      const slicerConfig = createDefaultSlicerConfig({
        active: activate,
        sourceBufferId: sourcePad.bufferId,
        sourceName: sourcePad.sampleFileName || sourcePad.name || 'Chopped Sample',
        sourcePeaks: existingPeaks,
        sourceDurationSec: durSec,
        detectedBpm,
        detectedKey,
        slices,
      });
      const syncedPads = applySlicesToDrumPads(drumPads, slicerConfig.slices, slicerConfig);
      onUpdateTrack(selectedTrack.id, {
        slicer: slicerConfig,
        drumPads: syncedPads,
      });
    },
    [selectedTrack, onUpdateTrack, audioEngine, projectBpm, projectKeyRoot, drumPads]
  );

  const handleToggleSlicerMode = () => {
    if (!selectedTrack || !onUpdateTrack) return;
    if (selectedTrack.slicer && selectedTrack.slicer.slices.length > 0) {
      onUpdateTrack(selectedTrack.id, {
        slicer: { ...selectedTrack.slicer, active: !selectedTrack.slicer.active },
      });
      return;
    }
    const candidatePad =
      (!currentPad.isEmpty || currentPad.bufferId ? currentPad : drumPads.find((p) => !p.isEmpty || p.bufferId)) ||
      currentPad;
    initializeSlicerFromPad(candidatePad, true);
  };

  // Handle local audio file drop onto a specific pad
  const handleDropOnPad = async (padId: number, file: File) => {
    try {
      const res = await audioEngine.decodeAudioFile(file);
      const cleanName = file.name.replace(/\.[^/.]+$/, '').substring(0, 16);
      const updated = drumPads.map((p) => {
        if (p.id === padId) {
          const wasEmpty = Boolean(p.isEmpty || p.symbolId === 'empty');
          const inferredSymbol = wasEmpty
            ? resolveDrumPadSymbolId({
                name: cleanName,
                soundType: p.soundType,
                isEmpty: false,
                bufferId: res.bufferId,
              })
            : p.symbolId;
          const symMeta = inferredSymbol ? getDrumPadSymbolMeta(inferredSymbol) : null;
          return {
            ...p,
            name: cleanName,
            sampleFileName: file.name,
            bufferId: res.bufferId,
            peaks: res.peaks,
            durationSeconds: Math.round(res.buffer.duration * 100) / 100,
            trimStart: 0,
            trimEnd: 1,
            reverse: false,
            isEmpty: false,
            symbolId: inferredSymbol,
            color: wasEmpty && symMeta ? symMeta.defaultColor : p.color,
          };
        }
        return p;
      });
      onUpdateDrumPads(updated);
      setSelectedPadId(padId);
      if (selectedTrack?.slicer?.active || res.buffer.duration >= 2.2) {
        const droppedPad = updated.find((p) => p.id === padId);
        if (droppedPad && onUpdateTrack && selectedTrack) {
          const detBpm = audioEngine.analyzeBufferBpm(res.bufferId)?.bpm;
          const markers = detectTransientMarkers({
            peaks: res.peaks,
            durationSec: res.buffer.duration,
            sensitivity: selectedTrack.slicer?.sensitivity ?? 62,
            minSliceMs: selectedTrack.slicer?.minSliceMs ?? 70,
            preAttackMs: selectedTrack.slicer?.preAttackMs ?? 4,
            zeroCrossingSnap: selectedTrack.slicer?.zeroCrossingSnap ?? true,
            maxSlices: 64,
          });
          const slices = buildSlicesFromMarkers(markers, []);
          const nextSlicer = createDefaultSlicerConfig({
            ...selectedTrack.slicer,
            active: true,
            sourceBufferId: res.bufferId,
            sourceName: file.name,
            sourcePeaks: res.peaks,
            sourceDurationSec: Math.round(res.buffer.duration * 100) / 100,
            detectedBpm: detBpm && detBpm >= 45 && detBpm <= 220 ? Math.round(detBpm) : projectBpm,
            detectedKey: estimateMusicalKeyLabel(res.peaks, cleanName),
            slices,
          });
          onUpdateTrack(selectedTrack.id, {
            slicer: nextSlicer,
            drumPads: applySlicesToDrumPads(updated, nextSlicer.slices, nextSlicer),
          });
        }
      }
    } catch (err) {
      console.error('Failed to decode dropped drum sample', err);
    }
  };

  // Swap sounds and settings between two drum pads
  const handleSwapPads = (padAId: number, padBId: number) => {
    if (padAId === padBId) return;
    const padA = drumPads.find((p) => p.id === padAId);
    const padB = drumPads.find((p) => p.id === padBId);
    if (!padA || !padB) return;

    const updated = drumPads.map((p) => {
      if (p.id === padAId) {
        return {
          ...p,
          name: padB.name,
          soundType: padB.soundType,
          symbolId: padB.symbolId,
          isEmpty: padB.isEmpty,
          color: padB.color,
          bufferId: padB.bufferId,
          sampleFileName: padB.sampleFileName,
          peaks: padB.peaks,
          durationSeconds: padB.durationSeconds,
          trimStart: padB.trimStart,
          trimEnd: padB.trimEnd,
          reverse: padB.reverse,
          volume: padB.volume,
          pitchSemitones: padB.pitchSemitones,
          pan: padB.pan,
          isLoop: padB.isLoop,
        };
      }
      if (p.id === padBId) {
        return {
          ...p,
          name: padA.name,
          soundType: padA.soundType,
          symbolId: padA.symbolId,
          isEmpty: padA.isEmpty,
          color: padA.color,
          bufferId: padA.bufferId,
          sampleFileName: padA.sampleFileName,
          peaks: padA.peaks,
          durationSeconds: padA.durationSeconds,
          trimStart: padA.trimStart,
          trimEnd: padA.trimEnd,
          reverse: padA.reverse,
          volume: padA.volume,
          pitchSemitones: padA.pitchSemitones,
          pan: padA.pan,
          isLoop: padA.isLoop,
        };
      }
      return p;
    });

    onUpdateDrumPads(updated);
    setSelectedPadId(padBId);
  };

  // Crop / Cut pad sample
  const handleCropCurrentPad = () => {
    if (!currentPad.bufferId) return;
    audioEngine.initContext();
    const res = audioEngine.cropAudioBuffer(currentPad.bufferId, currentPad.trimStart, currentPad.trimEnd);
    if (res) {
      updateCurrentPad({
        bufferId: res.bufferId,
        peaks: res.peaks,
        durationSeconds: Math.round(res.buffer.duration * 100) / 100,
        trimStart: 0,
        trimEnd: 1,
      });
    }
  };

  // Non-destructive lossless Reverse toggle (works for both uploaded bufferId samples and built-in synthesized pads)
  const handleReverseCurrentPad = () => {
    if (currentPad.isEmpty && !currentPad.bufferId) return;
    audioEngine.initContext();
    const nextReverse = !currentPad.reverse;
    const mirrored = mirrorTrimRange(currentPad.trimStart, currentPad.trimEnd);
    const nextPeaks =
      currentPad.peaks && currentPad.peaks.length > 0
        ? reversePeaksArray(currentPad.peaks)
        : currentPad.peaks;

    updateCurrentPad({
      reverse: nextReverse,
      trimStart: mirrored.trimStart,
      trimEnd: mirrored.trimEnd,
      peaks: nextPeaks,
      fadeInNorm: currentPad.fadeOutNorm ?? 0,
      fadeOutNorm: currentPad.fadeInNorm ?? 0,
      fadeInCurve: currentPad.fadeOutCurve,
      fadeOutCurve: currentPad.fadeInCurve,
    });
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if ((e.key === 'r' || e.key === 'R') && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (currentPad.isEmpty && !currentPad.bufferId) return;
        e.preventDefault();
        audioEngine.initContext();
        const nextReverse = !currentPad.reverse;
        const mirrored = mirrorTrimRange(currentPad.trimStart, currentPad.trimEnd);
        const nextPeaks =
          currentPad.peaks && currentPad.peaks.length > 0
            ? reversePeaksArray(currentPad.peaks)
            : currentPad.peaks;
        const updated = drumPads.map((p) =>
          p.id === currentPad.id
            ? {
                ...p,
                reverse: nextReverse,
                trimStart: mirrored.trimStart,
                trimEnd: mirrored.trimEnd,
                peaks: nextPeaks,
                fadeInNorm: currentPad.fadeOutNorm ?? 0,
                fadeOutNorm: currentPad.fadeInNorm ?? 0,
                fadeInCurve: currentPad.fadeOutCurve,
                fadeOutCurve: currentPad.fadeInCurve,
              }
            : p
        );
        onUpdateDrumPads(updated);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [audioEngine, currentPad, drumPads, onUpdateDrumPads]);

  // Update selected pad parameter
  const updateCurrentPad = (updates: Partial<DrumPad>) => {
    const updated = drumPads.map((p) =>
      p.id === currentPad.id ? { ...p, ...updates } : p
    );
    onUpdateDrumPads(updated);
  };

  const beginPadRename = (pad: DrumPad, source: 'grid' | 'header', e?: React.MouseEvent) => {
    e?.stopPropagation();
    setEditingPadId(pad.id);
    setEditingPadSource(source);
    setPadNameDraft(pad.name);
  };

  const openPadSymbolPicker = (pad: DrumPad, anchorEl: HTMLElement, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setSelectedPadId(pad.id);
    setSymbolNameDraft(pad.name);
    setSymbolPicker({ padId: pad.id, anchorRect: anchorEl.getBoundingClientRect() });
  };

  const handleSelectPadSymbol = (padId: number, choiceId: DrumPadSymbolId) => {
    const targetPad = drumPads.find((p) => p.id === padId);
    if (!targetPad) return;
    const basePad: DrumPad =
      symbolNameDraft.trim() && symbolNameDraft.trim() !== targetPad.name
        ? { ...targetPad, name: symbolNameDraft.trim() }
        : targetPad;
    const nextPad = applyDrumPadSymbolChoice(basePad, choiceId);
    setSymbolNameDraft(nextPad.name);
    const updated = drumPads.map((p) => (p.id === padId ? nextPad : p));
    onUpdateDrumPads(updated);
    triggerPad(nextPad);
  };

  const handleCommitSymbolPickerName = (padId: number) => {
    const trimmed = symbolNameDraft.trim();
    if (!trimmed) return;
    const updated = drumPads.map((p) => (p.id === padId ? { ...p, name: trimmed } : p));
    onUpdateDrumPads(updated);
  };

  const commitPadRename = (padId: number) => {
    const trimmed = padNameDraft.trim();
    if (trimmed) {
      const updated = drumPads.map((p) =>
        p.id === padId ? { ...p, name: trimmed } : p
      );
      onUpdateDrumPads(updated);
    }
    setEditingPadId(null);
    setEditingPadSource(null);
  };

  const padDurSec = Math.max(0.05, currentPad.durationSeconds || 0.35);
  const padPcm = audioEngine.getWaveformChannels(currentPad.bufferId, currentPad, Boolean(currentPad.reverse));
  const padTotalSamples = padPcm?.channels[0]?.length || Math.round(padDurSec * 44100);
  // Allow zooming all the way down to ~8 PCM samples across the pad view (flattest possible curve)
  const maxPadZoom = Math.max(2048, Math.ceil(padTotalSamples / 8));

  const padViewSpan = Math.min(1, 1 / Math.max(1, zoomLevel));
  const clampedPadViewStart = Math.max(0, Math.min(1 - padViewSpan, viewStart));
  const padViewEnd = Math.min(1, clampedPadViewStart + padViewSpan);

  const padRulerRafRef = useRef<number | null>(null);
  const padWheelRafRef = useRef<number | null>(null);
  const padWheelPendingRef = useRef<{ factor: number; frac: number; panDeltaNorm: number } | null>(null);
  const livePadZoomRef = useRef({ zoomLevel: 1, viewStart: 0, viewSpan: 1, maxPadZoom: 2048 });
  livePadZoomRef.current = {
    zoomLevel,
    viewStart: clampedPadViewStart,
    viewSpan: padViewSpan,
    maxPadZoom,
  };

  const applyPadZoom = useCallback(
    (nextZoomRaw: number, anchorFraction: number = 0.5) => {
      const cur = livePadZoomRef.current;
      const nextZoom = Math.max(1, Math.min(cur.maxPadZoom, nextZoomRaw));
      const next = computeZoomViewport({
        currentViewStart: cur.viewStart,
        currentViewSpan: cur.viewSpan,
        nextZoom,
        anchorFractionInView: anchorFraction,
        maxZoom: cur.maxPadZoom,
      });
      livePadZoomRef.current.zoomLevel = nextZoom;
      livePadZoomRef.current.viewStart = next.viewStart;
      livePadZoomRef.current.viewSpan = next.viewSpan;
      setZoomLevel(nextZoom);
      setViewStart(next.viewStart);
    },
    []
  );

  // Non-passive rAF-coalesced Ctrl/Cmd+Wheel cursor-anchored zoom & smooth horizontal waveform pan
  useEffect(() => {
    const el = waveformContainerRef.current;
    if (!el) return;

    const flushWheel = () => {
      padWheelRafRef.current = null;
      const pending = padWheelPendingRef.current;
      padWheelPendingRef.current = null;
      if (!pending) return;
      if (Math.abs(pending.factor - 1) > 1e-6) {
        applyPadZoom(livePadZoomRef.current.zoomLevel * pending.factor, pending.frac);
      } else if (Math.abs(pending.panDeltaNorm) > 1e-9) {
        const cur = livePadZoomRef.current;
        setViewStart((prev) =>
          Math.max(0, Math.min(Math.max(0, 1 - cur.viewSpan), prev + pending.panDeltaNorm))
        );
      }
    };

    const onWheel = (e: WheelEvent) => {
      const cur = livePadZoomRef.current;
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const rect = el.getBoundingClientRect();
        const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
        const factor = computeSmoothWheelZoomFactor(e.deltaY, e.deltaMode, 0.005);
        if (padWheelPendingRef.current) {
          padWheelPendingRef.current.factor *= factor;
          padWheelPendingRef.current.frac = frac;
        } else {
          padWheelPendingRef.current = { factor, frac, panDeltaNorm: 0 };
        }
        if (padWheelRafRef.current === null) {
          padWheelRafRef.current = requestAnimationFrame(flushWheel);
        }
      } else if (cur.zoomLevel > 1.001 && (Math.abs(e.deltaX) > 0 || e.shiftKey)) {
        e.preventDefault();
        const rawDelta = Math.abs(e.deltaX) >= Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        const unitScale = e.deltaMode === 1 ? 20 : 1;
        const shift = rawDelta * unitScale * 0.0009 * cur.viewSpan;
        if (padWheelPendingRef.current) {
          padWheelPendingRef.current.panDeltaNorm += shift;
        } else {
          padWheelPendingRef.current = { factor: 1, frac: 0.5, panDeltaNorm: shift };
        }
        if (padWheelRafRef.current === null) {
          padWheelRafRef.current = requestAnimationFrame(flushWheel);
        }
      }
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
      if (padWheelRafRef.current !== null) {
        cancelAnimationFrame(padWheelRafRef.current);
        padWheelRafRef.current = null;
      }
      padWheelPendingRef.current = null;
    };
  }, [applyPadZoom]);

  // Interactive mouse dragging for waveform trim start / end markers + middle/Alt pan
  const handleWaveformMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!waveformContainerRef.current) return;
    if (e.button === 1 || (e.button === 0 && e.altKey)) {
      e.preventDefault();
      e.stopPropagation();
      const startX = e.clientX;
      const startView = livePadZoomRef.current.viewStart;
      const span = livePadZoomRef.current.viewSpan;
      const width = Math.max(1, waveformContainerRef.current.getBoundingClientRect().width);
      let rafId: number | null = null;
      let latestX = startX;
      const flushPan = () => {
        rafId = null;
        setViewStart(
          computePanViewport({
            startViewStart: startView,
            viewSpan: span,
            deltaX: latestX - startX,
            viewportWidthPx: width,
          })
        );
      };
      const onMove = (ev: MouseEvent) => {
        latestX = ev.clientX;
        if (rafId === null) rafId = requestAnimationFrame(flushPan);
      };
      const onUp = () => {
        if (rafId !== null) cancelAnimationFrame(rafId);
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
      return;
    }
    const rect = waveformContainerRef.current.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const clickNorm = Math.max(0, Math.min(1, clampedPadViewStart + frac * padViewSpan));

    setPadWaveformDrag({
      startX: e.clientX,
      anchorNorm: clickNorm,
      hasDragged: false,
    });
  };

  useEffect(() => {
    let latestX = rulerZoomDrag?.startX ?? 0;
    let latestY = rulerZoomDrag?.startY ?? 0;

    const flushRulerZoom = () => {
      padRulerRafRef.current = null;
      if (!rulerZoomDrag) return;
      const dx = latestX - rulerZoomDrag.startX;
      const dy = latestY - rulerZoomDrag.startY;
      const curMax = livePadZoomRef.current.maxPadZoom;
      const nextZoom = computeDragZoomLevel({
        startZoom: rulerZoomDrag.startZoom,
        deltaY: dy,
        minZoom: 1,
        maxZoom: curMax,
        sensitivity: 0.016,
      });
      const zoomed = computeZoomViewport({
        currentViewStart: rulerZoomDrag.startViewStart,
        currentViewSpan: 1 / Math.max(1, rulerZoomDrag.startZoom),
        nextZoom,
        anchorFractionInView: rulerZoomDrag.anchorFraction,
        maxZoom: curMax,
      });
      const pannedStart = computePanViewport({
        startViewStart: zoomed.viewStart,
        viewSpan: zoomed.viewSpan,
        deltaX: dx,
        viewportWidthPx: rulerZoomDrag.rulerWidth,
      });
      setZoomLevel(nextZoom);
      setViewStart(pannedStart);
    };

    const handleMouseMove = (e: MouseEvent) => {
      if (rulerZoomDrag) {
        latestX = e.clientX;
        latestY = e.clientY;
        if (padRulerRafRef.current === null) {
          padRulerRafRef.current = requestAnimationFrame(flushRulerZoom);
        }
        return;
      }

      if (padWaveformDrag && waveformContainerRef.current) {
        const dx = Math.abs(e.clientX - padWaveformDrag.startX);
        if (dx >= 4 || padWaveformDrag.hasDragged) {
          if (!padWaveformDrag.hasDragged) {
            setPadWaveformDrag((prev) => (prev ? { ...prev, hasDragged: true } : prev));
          }
          const rect = waveformContainerRef.current.getBoundingClientRect();
          const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
          const curNorm = Math.max(0, Math.min(1, clampedPadViewStart + frac * padViewSpan));
          const clamped = clampFreeTrimRange({
            start: padWaveformDrag.anchorNorm,
            end: curNorm,
            changedEdge: 'range',
            totalSamples: padTotalSamples,
          });
          updateCurrentPad({ trimStart: clamped.trimStart, trimEnd: clamped.trimEnd });
        }
        return;
      }

      if (!isDraggingStart && !isDraggingEnd) return;
      if (!waveformContainerRef.current) return;
      const rect = waveformContainerRef.current.getBoundingClientRect();
      const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
      const norm = Math.max(0, Math.min(1, clampedPadViewStart + frac * padViewSpan));

      if (isDraggingStart) {
        const clamped = clampFreeTrimRange({
          start: norm,
          end: currentPad.trimEnd,
          changedEdge: 'start',
          totalSamples: padTotalSamples,
        });
        updateCurrentPad({ trimStart: clamped.trimStart });
      } else if (isDraggingEnd) {
        const clamped = clampFreeTrimRange({
          start: currentPad.trimStart,
          end: norm,
          changedEdge: 'end',
          totalSamples: padTotalSamples,
        });
        updateCurrentPad({ trimEnd: clamped.trimEnd });
      }
    };

    const handleMouseUp = () => {
      if (padRulerRafRef.current !== null) {
        cancelAnimationFrame(padRulerRafRef.current);
        padRulerRafRef.current = null;
      }
      if (padWaveformDrag) {
        if (!padWaveformDrag.hasDragged) {
          triggerPad(currentPad);
        }
        setPadWaveformDrag(null);
      }
      setIsDraggingStart(false);
      setIsDraggingEnd(false);
      if (rulerZoomDrag) setRulerZoomDrag(null);
    };

    if (isDraggingStart || isDraggingEnd || padWaveformDrag || rulerZoomDrag) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }

    return () => {
      if (padRulerRafRef.current !== null) {
        cancelAnimationFrame(padRulerRafRef.current);
        padRulerRafRef.current = null;
      }
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDraggingStart, isDraggingEnd, padWaveformDrag, rulerZoomDrag, currentPad, clampedPadViewStart, padViewSpan, padTotalSamples]);

  const padRulerTicks = computeTimelineRulerTicks(
    clampedPadViewStart * padDurSec,
    padViewEnd * padDurSec,
    8
  );

  return (
    <div data-testid="drum-rack-deck" className="relative flex-1 flex flex-col liquid-glass-surface select-none text-[#d6ded9] overflow-hidden">
      {/* Top Deck Toolbar */}
      <div className="h-7 bg-white/[0.04] border-b border-white/[0.08] px-3 flex items-center justify-between text-xs shrink-0">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 font-bold text-[#e6ece9]">
            <Layers className="w-3.5 h-3.5 text-[#57d99f]" />
            <span>Drum Rack</span>
          </div>

          {/* Kit Switcher Pill & Custom Presets */}
          <div className="flex items-center gap-1.5">
            <div className="flex items-center gap-0.5 bg-[#1c221f] rounded p-0.5 border border-[#27322b] text-[10px] font-mono">
              {onSwitchKit && (
                <>
                  <span className="text-[9px] text-[#7e8f86] px-1 hidden md:inline">Kit:</span>
                  {[
                    { id: '808' as const, label: '808 Trap' },
                    { id: '909' as const, label: '909 Techno' },
                    { id: 'acoustic' as const, label: 'Acoustic' },
                    { id: 'lofi' as const, label: 'Lo-Fi' },
                    { id: 'empty' as const, label: 'Empty' },
                  ].map((k) => (
                    <button
                      key={k.id}
                      type="button"
                      onClick={() => onSwitchKit(k.id)}
                      className={`px-1.5 py-0.2 rounded transition-colors cursor-pointer ${
                        activeKitName === k.id
                          ? 'bg-[#57d99f] text-stone-950 font-bold'
                          : 'text-[#8e9e95] hover:text-white'
                      }`}
                      title={`Switch Drum Rack to ${k.label} preset`}
                    >
                      {k.label}
                    </button>
                  ))}
                </>
              )}

              {/* Click-Toggled My Custom Kits Dropdown */}
              <div
                ref={myKitsRef}
                className={`relative ${onSwitchKit ? 'border-l border-[#27352d] pl-0.5 ml-0.5' : ''}`}
              >
                <button
                  type="button"
                  data-testid="drum-my-kits-btn"
                  aria-expanded={isMyKitsOpen}
                  onClick={() => {
                    refreshCustomKits();
                    setIsMyKitsOpen((v) => !v);
                  }}
                  className={`px-1.5 py-0.2 rounded transition-colors flex items-center gap-1 cursor-pointer ${
                    customKits.some((k) => k.name === activeKitName)
                      ? 'bg-[#57d99f] text-stone-950 font-bold'
                      : 'text-[#8e9e95] hover:text-white'
                  }`}
                  title="Browse and load your custom drum kit presets"
                >
                  <span>My Kits ({customKits.length}) ▾</span>
                </button>

                {isMyKitsOpen && (
                  <div
                    data-testid="drum-my-kits-menu"
                    className="flex flex-col absolute left-0 top-full mt-1 liquid-glass-popover rounded shadow-2xl py-1.5 z-50 w-56 text-[10px]"
                  >
                    <div className="px-2.5 py-1 text-[8.5px] uppercase font-mono font-bold text-[#57d99f] border-b border-[#252f29] flex items-center justify-between">
                      <span>Saved Drum Kits</span>
                      <span className="text-[#7e8f86]">{customKits.length} kits</span>
                    </div>

                    {customKits.length > 0 ? (
                      <div className="max-h-44 overflow-y-auto py-0.5">
                        {customKits.map((ck) => (
                          <div
                            key={ck.id}
                            data-testid={`drum-custom-kit-${ck.id}`}
                            onClick={() => handleLoadCustomKit(ck)}
                            className={`px-2.5 py-1 hover:bg-[#27352d] flex items-center justify-between cursor-pointer group/item ${
                              ck.name === activeKitName
                                ? 'bg-[#1f3328] text-[#57d99f]'
                                : 'text-[#e6ece9] hover:text-white'
                            }`}
                          >
                            <div className="truncate pr-1">
                              <div className="font-semibold truncate">{ck.name}</div>
                              <div className="text-[8px] font-mono text-[#7e8f86]">
                                {ck.pads.length} pads • {new Date(ck.createdAt).toLocaleDateString()}
                              </div>
                            </div>
                            <button
                              type="button"
                              aria-label={`Delete custom kit ${ck.name}`}
                              onClick={(e) => handleDeleteCustomKit(e, ck.id)}
                              className="text-[#6c7d74] hover:text-red-400 p-1 opacity-70 hover:opacity-100 transition-opacity cursor-pointer"
                              title="Delete this custom drum kit"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="px-2.5 py-2 text-[8.5px] text-[#6c7d74] italic">
                        No custom drum kits saved yet. Click &quot;Save Preset&quot; to name and store your pads!
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Save Current Drum Kit Preset Button */}
            <button
              type="button"
              data-testid="drum-save-preset-btn"
              onClick={() => {
                setKitNameInput(
                  activeKitName && !['808', '909', 'acoustic', 'lofi', 'empty'].includes(activeKitName)
                    ? activeKitName
                    : ''
                );
                setIsSaveKitModalOpen(true);
              }}
              className="flex items-center gap-1 text-[10px] text-[#57d99f] hover:text-white px-2 py-0.5 rounded bg-[#1f2823] hover:bg-[#2a3830] border border-[#2c3d33] transition-colors font-semibold cursor-pointer"
              title="Name and save all current drum pads, symbols, and samples as a custom preset"
            >
              <Bookmark className="w-3 h-3 text-[#57d99f]" />
              <span className="hidden sm:inline">Save Preset</span>
            </button>
          </div>

          {/* Grid Toggle: 4x4 vs 6x6 */}
          <div className="flex items-center gap-1 bg-[#1c221f] rounded p-0.5 border border-[#27322b] text-[10px] font-mono hidden lg:flex">
            <button
              onClick={() => setGridSize('4x4')}
              className={`px-1.5 py-0.2 rounded transition-colors ${
                gridSize === '4x4'
                  ? 'bg-[#57d99f] text-stone-950 font-bold'
                  : 'text-[#8e9e95] hover:text-white'
              }`}
            >
              4x4
            </button>
            <button
              onClick={() => setGridSize('6x6')}
              className={`px-1.5 py-0.2 rounded transition-colors ${
                gridSize === '6x6'
                  ? 'bg-[#57d99f] text-stone-950 font-bold'
                  : 'text-[#8e9e95] hover:text-white'
              }`}
            >
              6x6
            </button>
          </div>

          <span className="text-[10px] text-[#6c7d74] font-mono hidden xl:inline">
            Active: <strong className="text-[#57d99f]">{currentPad.name}</strong>
          </span>
        </div>

        <div className="flex items-center gap-2">
          {selectedTrack && onUpdateTrack && (
            <button
              type="button"
              data-testid="drum-slicer-mode-btn"
              aria-pressed={Boolean(selectedTrack.slicer?.active)}
              onClick={handleToggleSlicerMode}
              className={`flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded border transition-all cursor-pointer ${
                selectedTrack.slicer?.active
                  ? 'bg-[#57d99f] text-stone-950 border-[#8ff0c3] shadow'
                  : 'bg-[#1f2522] text-[#e6ece9] hover:text-[#57d99f] border-[#2e3e34]'
              }`}
              title="Toggle Drum Rack Slicer / Chopper engine (Transient, Beat Division, Equal Regions & Live Tap)"
            >
              <Scissors className="w-3 h-3" />
              <span>{selectedTrack.slicer?.active ? 'Slicer / Chopper (ON)' : 'Slicer / Chopper'}</span>
            </button>
          )}

          {onOpenDrumRoll && (
            <button
              onClick={onOpenDrumRoll}
              className="flex items-center gap-1 text-[10px] text-stone-950 bg-[#57d99f] hover:bg-[#6ef0b4] font-bold px-2 py-0.5 rounded shadow transition-all"
              title="Open Piano Roll / Drum Sequencer to place hits and patterns across time"
            >
              <Music className="w-3 h-3" />
              <span>Sequence in Drum Roll</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          )}

          {/* Waveform Fullscreen Expand Toggle */}
          <button
            onClick={() => setIsExpandedWaveform(!isExpandedWaveform)}
            className="flex items-center gap-1 text-[10px] text-[#8e9e95] hover:text-[#57d99f] px-1.5 py-0.5 rounded bg-[#1f2522] border border-[#2b352f]"
            title={isExpandedWaveform ? 'Show Drum Pads' : 'Expand Waveform Detail'}
          >
            {isExpandedWaveform ? (
              <>
                <Minimize2 className="w-3 h-3" />
                <span>Show Pads</span>
              </>
            ) : (
              <>
                <Maximize2 className="w-3 h-3" />
                <span>Expand Waveform</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Save Kit Success Notice */}
      {saveKitNotice && (
        <div className="h-5 bg-[#1f382a] border-b border-[#2d523e] text-[#57d99f] px-3 flex items-center justify-between text-[9px] font-mono shrink-0">
          <div className="flex items-center gap-1.5">
            <Check className="w-3 h-3 text-[#57d99f]" />
            <span>{saveKitNotice}</span>
          </div>
          <button onClick={() => setSaveKitNotice(null)} className="text-[#8e9e95] hover:text-white">
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Save Custom Drum Kit Modal Dialog (Portal so it never clips inside overflow-hidden) */}
      {isSaveKitModalOpen &&
        createPortal(
          <div
            data-testid="drum-save-preset-modal"
            className="fixed inset-0 bg-black/55 backdrop-blur-sm flex items-center justify-center z-[140] p-4"
            onClick={() => setIsSaveKitModalOpen(false)}
          >
            <div
              className="liquid-glass-popover rounded-md p-4 w-96 max-w-full shadow-2xl space-y-3 text-xs text-[var(--daw-text)]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-[#242e27] pb-2">
                <div className="flex items-center gap-2 font-bold text-white">
                  <Bookmark className="w-4 h-4 text-[#57d99f]" />
                  <span>Save Custom Drum Kit Preset</span>
                </div>
                <button
                  type="button"
                  onClick={() => setIsSaveKitModalOpen(false)}
                  className="text-[#6c7d74] hover:text-white cursor-pointer"
                  aria-label="Close Save Preset Modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="drum-preset-name-field"
                  className="text-[10px] uppercase font-mono font-bold text-[#8e9e95] block"
                >
                  Drum Kit Preset Name
                </label>
                <input
                  id="drum-preset-name-field"
                  data-testid="drum-preset-name-input"
                  type="text"
                  autoFocus
                  value={kitNameInput}
                  onChange={(e) => setKitNameInput(e.target.value)}
                  placeholder="e.g. My Drill 808s, Vinyl BoomBap, Night Trap..."
                  className="w-full bg-[#111413] border border-[#2a362f] rounded px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#57d99f]"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSaveCurrentKit();
                    if (e.key === 'Escape') setIsSaveKitModalOpen(false);
                  }}
                />
              </div>

              {/* Kit Summary */}
              <div className="bg-[#111413] border border-[#222a25] rounded p-2 text-[9.5px] font-mono space-y-1 text-[#8e9e95]">
                <div className="flex justify-between">
                  <span>Pads Stored:</span>
                  <span className="text-[#57d99f] font-bold">{drumPads.length} Drum Pads</span>
                </div>
                <div className="flex justify-between">
                  <span>Custom Samples / Symbols:</span>
                  <span className="text-white">
                    {drumPads.filter((p) => p.sampleFileName).length} Audio Files • {drumPads.filter((p) => p.symbolId).length} Assigned Symbols
                  </span>
                </div>
                <div className="text-[8.5px] text-[#6c7d74] pt-1">
                  Saves all pad symbols, sound types, names, trims, volumes, and pitches so you can reuse this preset anytime.
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1 border-t border-[#242e27]">
                <button
                  type="button"
                  onClick={() => setIsSaveKitModalOpen(false)}
                  className="px-3 py-1 rounded bg-[#202723] hover:bg-[#2b3530] text-[#a5b5ad] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  data-testid="drum-save-preset-confirm-btn"
                  onClick={handleSaveCurrentKit}
                  className="px-3.5 py-1 rounded bg-[#57d99f] hover:bg-[#6ef3b2] text-stone-950 font-bold flex items-center gap-1 shadow cursor-pointer"
                >
                  <Bookmark className="w-3.5 h-3.5 fill-stone-950" />
                  <span>Save Kit Preset</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Double-Click Pad Symbol & Name Picker Popover */}
      {symbolPicker &&
        (() => {
          const targetPad = drumPads.find((p) => p.id === symbolPicker.padId);
          if (!targetPad) return null;
          const activeSymId = resolveDrumPadSymbolId(targetPad);
          const popW = 296;
          const popH = 290;
          const left = Math.max(
            12,
            Math.min(window.innerWidth - popW - 12, symbolPicker.anchorRect.left)
          );
          const openAbove = symbolPicker.anchorRect.top > popH + 16;
          const top = openAbove
            ? Math.max(12, symbolPicker.anchorRect.top - popH - 8)
            : Math.min(window.innerHeight - popH - 12, symbolPicker.anchorRect.bottom + 8);

          return createPortal(
            <div
              ref={symbolPopoverRef}
              data-testid="drum-pad-symbol-popover"
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              className="fixed z-[145] w-[296px] rounded-md liquid-glass-popover liquid-pop-in p-2.5 text-xs text-[var(--daw-text)] space-y-2 shadow-2xl"
              style={{ left: `${left}px`, top: `${top}px` }}
            >
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-1.5">
                <div className="flex items-center gap-1.5 font-bold text-[11px] text-white">
                  <DrumPadSymbolIcon symbolId={activeSymId} className="w-3.5 h-3.5 text-[#57d99f]" />
                  <span>Pad #{targetPad.id + 1} Symbol &amp; Sound</span>
                </div>
                <button
                  type="button"
                  onClick={() => setSymbolPicker(null)}
                  className="text-[#7e8f86] hover:text-white cursor-pointer"
                  aria-label="Close Pad Symbol Picker"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  data-testid="drum-pad-symbol-name-input"
                  value={symbolNameDraft}
                  onChange={(e) => setSymbolNameDraft(e.target.value)}
                  onBlur={() => handleCommitSymbolPickerName(targetPad.id)}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Enter') {
                      handleCommitSymbolPickerName(targetPad.id);
                      setSymbolPicker(null);
                    }
                    if (e.key === 'Escape') setSymbolPicker(null);
                  }}
                  placeholder="Custom pad name..."
                  className="flex-1 bg-[#111513] border border-[#2a362f] rounded px-2 py-1 text-[11px] text-white focus:outline-none focus:border-[#57d99f]"
                  aria-label="Pad Name"
                />
                <button
                  type="button"
                  onClick={() => {
                    handleCommitSymbolPickerName(targetPad.id);
                    setSymbolPicker(null);
                  }}
                  className="px-2 py-1 rounded bg-[#57d99f] text-stone-950 font-bold text-[10px] cursor-pointer"
                >
                  Done
                </button>
              </div>

              <div className="grid grid-cols-4 gap-1">
                {DRUM_PAD_SYMBOLS.map((sym) => {
                  const isChosen = activeSymId === sym.id;
                  return (
                    <button
                      key={sym.id}
                      type="button"
                      data-testid={`drum-symbol-option-${sym.id}`}
                      onClick={() => handleSelectPadSymbol(targetPad.id, sym.id)}
                      className={`px-1 py-1.5 rounded border flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                        isChosen
                          ? 'bg-[#57d99f] text-stone-950 border-[#57d99f] font-bold'
                          : 'bg-[#151917] border-[#26322b] text-[#cfd9d3] hover:bg-[#1f2924] hover:border-[#57d99f]/50'
                      }`}
                      title={`Assign ${sym.label} symbol & ${sym.soundType} voice`}
                    >
                      <DrumPadSymbolIcon symbolId={sym.id} className="w-3.5 h-3.5" />
                      <span className="text-[8.5px] leading-none truncate w-full text-center">
                        {sym.shortLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>,
            document.body
          );
        })()}

      {/* Main Body: Drum Pads + Ableton Simpler Waveform Editor */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left: 4x4 or 6x6 Drum Pad Grid (hidden if expanded waveform) */}
        {!isExpandedWaveform && (
          <div className="w-80 border-r border-white/[0.08] p-2 flex flex-col bg-white/[0.02] shrink-0">
            <div className="flex items-center justify-between pb-1.5 text-[9px] uppercase font-mono text-[#6c7d74]">
              <span>Drag & Drop Any Sample Onto Pad</span>
              <span>Keys 1-4, Q-R</span>
            </div>

            {/* Grid of Pads */}
            <div
              className={`flex-1 grid gap-1.5 ${
                gridSize === '4x4' ? 'grid-cols-4 grid-rows-4' : 'grid-cols-6 grid-rows-6'
              }`}
            >
              {displayPads.map((pad) => {
                const isSelected = pad.id === selectedPadId;
                const isTriggered = activePadAnimation === pad.id;
                const padSymbolId = resolveDrumPadSymbolId(pad);
                const symMeta = getDrumPadSymbolMeta(padSymbolId);

                const isEmptyPad = Boolean(pad.isEmpty && !pad.bufferId);
                const padRadiusClass = gridSize === '4x4' ? 'rounded-xl' : 'rounded-lg';

                return (
                  <div
                    key={pad.id}
                    data-testid={`drum-pad-${pad.id}`}
                    data-symbol-id={padSymbolId}
                    data-empty-pad={isEmptyPad ? 'true' : 'false'}
                    draggable={editingPadId !== pad.id}
                    onDragStart={(e) => {
                      e.dataTransfer.setData('text/pad-id', pad.id.toString());
                      e.dataTransfer.setData('text/plain', pad.id.toString());
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    onMouseDown={() => {
                      setSelectedPadId(pad.id);
                      if (editingPadId !== pad.id) {
                        triggerPad(pad);
                      }
                    }}
                    onMouseUp={() => releasePad(pad)}
                    onMouseLeave={() => releasePad(pad)}
                    onDoubleClick={(e) => openPadSymbolPicker(pad, e.currentTarget, e)}
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      const file = e.dataTransfer.files?.[0];
                      if (file) {
                        handleDropOnPad(pad.id, file);
                        return;
                      }
                      const fromIdStr = e.dataTransfer.getData('text/pad-id') || e.dataTransfer.getData('text/plain');
                      if (fromIdStr) {
                        const fromId = parseInt(fromIdStr, 10);
                        if (!isNaN(fromId) && fromId !== pad.id) {
                          handleSwapPads(fromId, pad.id);
                        }
                      }
                    }}
                    className={`${padRadiusClass} border p-1.5 flex flex-col cursor-pointer transition-all duration-100 relative overflow-hidden select-none shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] ${
                      isTriggered
                        ? 'scale-[0.96] bg-[#57d99f] border-[#9ff5cf] text-stone-950'
                        : isSelected
                        ? 'bg-[#222c26] border-[#57d99f] text-[#e6ece9] shadow-[inset_0_1px_0_rgba(255,255,255,0.09),0_0_0_1px_rgba(87,217,159,0.22)]'
                        : isEmptyPad
                        ? 'bg-[#151817]/75 border-dashed border-[#2b352f] text-[#7c8c84] hover:bg-[#1b201d] hover:border-[#3e4d44]'
                        : 'bg-[#1a1e1c] border-[#29342d] text-[#a5b5ad] hover:bg-[#202723] hover:border-[#3a4a40]'
                    }`}
                    title={
                      isEmptyPad
                        ? `Empty pad [${pad.keyTrigger}] • Drop an audio file or double-click to choose a drum sound`
                        : `Click or [${pad.keyTrigger}] to play • Double-click to choose symbol (${symMeta.label}) & rename • Drop audio file`
                    }
                  >
                    {/* Subtle Top Corners: Key shortcut & Pad number */}
                    <div className="flex items-center justify-between text-[7.5px] font-mono leading-none shrink-0">
                      <span
                        className={`px-1 py-0.5 rounded-md font-bold leading-none ${
                          isTriggered
                            ? 'bg-black/15 text-stone-950'
                            : isSelected
                            ? 'bg-[#57d99f] text-stone-950'
                            : 'bg-black/30 text-[#7d8e85]'
                        }`}
                      >
                        {pad.keyTrigger}
                      </span>
                      <span className="flex items-center gap-1">
                        {pad.reverse && !isEmptyPad && (
                          <span
                            data-testid={`drum-pad-rev-badge-${pad.id}`}
                            className={`px-1 py-0.2 rounded text-[6.5px] font-bold ${
                              isTriggered ? 'bg-black/20 text-stone-950' : 'bg-[#57d99f]/20 text-[#57d99f]'
                            }`}
                          >
                            REV
                          </span>
                        )}
                        <span className="opacity-40">#{pad.id + 1}</span>
                      </span>
                    </div>

                    {/* Centered Logo + Pad Name Below (No Waveform) */}
                    <div className="flex-1 flex flex-col items-center justify-center gap-1 min-h-0 px-0.5 text-center">
                      <span
                        data-testid={`drum-pad-symbol-${pad.id}`}
                        className="flex items-center justify-center shrink-0 transition-transform duration-100"
                        style={{
                          color: isTriggered
                            ? '#101312'
                            : isEmptyPad
                            ? '#6b7d73'
                            : pad.color || symMeta.defaultColor,
                        }}
                      >
                        <DrumPadSymbolIcon
                          symbolId={padSymbolId}
                          className={gridSize === '4x4' ? 'w-5 h-5' : 'w-3.5 h-3.5'}
                        />
                      </span>

                      {editingPadId === pad.id && editingPadSource === 'grid' ? (
                        <input
                          data-testid={`drum-pad-rename-input-${pad.id}`}
                          type="text"
                          autoFocus
                          value={padNameDraft}
                          onChange={(e) => setPadNameDraft(e.target.value)}
                          onClick={(e) => e.stopPropagation()}
                          onDoubleClick={(e) => e.stopPropagation()}
                          onBlur={() => commitPadRename(pad.id)}
                          onKeyDown={(e) => {
                            e.stopPropagation();
                            if (e.key === 'Enter') commitPadRename(pad.id);
                            if (e.key === 'Escape') {
                              setEditingPadId(null);
                              setEditingPadSource(null);
                            }
                          }}
                          className="w-full bg-[#111513] border border-[#57d99f] rounded px-1 py-0 text-[8.5px] font-bold text-white text-center focus:outline-none"
                        />
                      ) : (
                        <div
                          data-testid={`drum-pad-name-${pad.id}`}
                          className={`w-full text-center truncate leading-tight ${
                            gridSize === '4x4' ? 'text-[9px]' : 'text-[7.5px]'
                          } ${isEmptyPad ? 'font-medium opacity-75' : 'font-semibold'}`}
                        >
                          {pad.name}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Right: Drum Slicer / Chopper Mode OR Detailed PCM Waveform Editor */}
        {selectedTrack?.slicer?.active && onUpdateTrack ? (
          <div className="flex-1 flex flex-col bg-transparent overflow-hidden p-1.5">
            <DrumSlicerPanel
              track={selectedTrack}
              selectedPadId={selectedPadId}
              projectBpm={projectBpm}
              projectKeyRoot={projectKeyRoot}
              onSelectPad={setSelectedPadId}
              onTriggerPad={triggerPad}
              onReleasePad={releasePad}
              onUpdateTrack={(updatedTrack) => onUpdateTrack(selectedTrack.id, updatedTrack)}
              onDropMidiPatternToTimeline={(notes, clipName) => {
                if (onCreateMidiPatternClip) {
                  onCreateMidiPatternClip(notes, clipName);
                  return;
                }
                const existingClips = selectedTrack.midiClips || [];
                const nextClip = {
                  id: `mclip_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                  name: clipName,
                  startBeat: 0,
                  durationBeats: Math.max(4, Math.ceil((notes[notes.length - 1]?.startBeat || 0) + 1)),
                  color: selectedTrack.color,
                };
                onUpdateTrack(selectedTrack.id, {
                  notes: [...(selectedTrack.notes || []), ...notes],
                  midiClips: [...existingClips, nextClip],
                });
              }}
            />
          </div>
        ) : (
        <div className="flex-1 flex flex-col bg-transparent overflow-hidden">
          {/* Header Strip with Pad Symbol Button, Name, Rename Control & File Drop Prompt */}
          <div className="h-7 bg-white/[0.03] border-b border-white/[0.07] px-3 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <button
                type="button"
                data-testid="drum-active-pad-symbol-btn"
                onClick={(e) => openPadSymbolPicker(currentPad, e.currentTarget, e)}
                className="w-5 h-5 rounded border border-white/[0.12] bg-[#161b18] hover:border-[#57d99f] flex items-center justify-center cursor-pointer transition-colors"
                style={{ color: currentPad.color || '#57d99f' }}
                title="Click to change pad symbol & sound role"
              >
                <DrumPadSymbolIcon symbolId={resolveDrumPadSymbolId(currentPad)} className="w-3.5 h-3.5" />
              </button>
              {editingPadId === currentPad.id && editingPadSource === 'header' ? (
                <input
                  data-testid="drum-active-pad-rename-input"
                  type="text"
                  autoFocus
                  value={padNameDraft}
                  onChange={(e) => setPadNameDraft(e.target.value)}
                  onBlur={() => commitPadRename(currentPad.id)}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Enter') commitPadRename(currentPad.id);
                    if (e.key === 'Escape') {
                      setEditingPadId(null);
                      setEditingPadSource(null);
                    }
                  }}
                  className="bg-[#111513] border border-[#57d99f] rounded px-1.5 py-0.5 text-xs font-bold text-white w-36 focus:outline-none"
                />
              ) : (
                <div className="flex items-center gap-1 group/padname">
                  <span
                    data-testid="drum-active-pad-name"
                    onDoubleClick={(e) => beginPadRename(currentPad, 'header', e)}
                    className="font-bold text-[#e6ece9] cursor-text"
                    title="Double-click to rename pad"
                  >
                    Pad: {currentPad.name}
                  </span>
                  <button
                    type="button"
                    data-testid="drum-pad-rename-btn"
                    onClick={(e) => beginPadRename(currentPad, 'header', e)}
                    className="p-0.5 rounded text-[#7e8f86] hover:text-[#57d99f] transition-colors cursor-pointer"
                    title="Rename selected drum pad"
                  >
                    <Pencil className="w-2.5 h-2.5" />
                  </button>
                </div>
              )}
              <span className="text-[9px] font-mono text-[#6c7d74]">
                {currentPad.sampleFileName
                  ? `File: ${currentPad.sampleFileName}`
                  : currentPad.isEmpty && !currentPad.bufferId
                  ? 'Empty Pad — Drop Audio File or Double-Click Pad'
                  : 'Synthesized Pad Audio'}
              </span>
            </div>

            {/* Pad Action Buttons: Chop Sample, Crop, Reverse, Swap Pad, Load File */}
            <div className="flex items-center gap-1.5">
              {selectedTrack && onUpdateTrack && (
                <button
                  type="button"
                  data-testid="drum-chop-sample-btn"
                  onClick={() => initializeSlicerFromPad(currentPad, true)}
                  className="flex items-center gap-1 text-[10px] text-[#57d99f] hover:text-stone-950 hover:bg-[#57d99f] px-2 py-0.5 rounded bg-[#1a2620] border border-[#2d4a3a] transition-colors cursor-pointer font-semibold"
                  title="Chop this sample into interactive Drum Rack slices"
                >
                  <Scissors className="w-3 h-3" />
                  <span>Chop Sample</span>
                </button>
              )}

              {currentPad.bufferId && (
                <button
                  onClick={handleCropCurrentPad}
                  className="flex items-center gap-1 text-[10px] text-[#e6ece9] hover:text-white px-2 py-0.5 rounded bg-[#1e2722] hover:bg-[#28352e] border border-[#2e3e34] transition-colors cursor-pointer"
                  title="Crop / Cut Pad Sample"
                >
                  <Scissors className="w-3 h-3 text-[#57d99f]" />
                  <span>Crop / Cut</span>
                </button>
              )}

              {(!currentPad.isEmpty || Boolean(currentPad.bufferId)) && (
                <button
                  type="button"
                  data-testid="drum-reverse-btn"
                  aria-pressed={Boolean(currentPad.reverse)}
                  data-reversed={currentPad.reverse ? 'true' : 'false'}
                  onClick={handleReverseCurrentPad}
                  className={`flex items-center gap-1 text-[10px] px-2 py-0.5 rounded border transition-colors cursor-pointer font-semibold ${
                    currentPad.reverse
                      ? 'bg-[#57d99f] text-stone-950 border-[#57d99f]'
                      : 'text-[#e6ece9] hover:text-white bg-[#1e2722] hover:bg-[#28352e] border-[#2e3e34]'
                  }`}
                  title="Reverse Pad Sample (non-destructive lossless toggle)"
                >
                  <RotateCcw className={`w-3 h-3 ${currentPad.reverse ? 'text-stone-950' : 'text-[#9be28f]'}`} />
                  <span>{currentPad.reverse ? 'Reversed' : 'Reverse'}</span>
                </button>
              )}

              {/* Swap with another pad dropdown */}
              <div className="relative group">
                <button
                  className="flex items-center gap-1 text-[10px] text-[#57d99f] hover:text-white px-2 py-0.5 rounded bg-[#1e2722] hover:bg-[#28352e] border border-[#2e3e34] transition-colors"
                  title="Swap this pad sound with another pad"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Swap Pad ▾</span>
                </button>
                <div className="hidden group-hover:flex flex-col absolute right-0 top-full liquid-glass-popover rounded shadow-xl py-1 z-50 w-44 max-h-48 overflow-y-auto text-[10px]">
                  <span className="px-2 py-0.5 text-[8.5px] uppercase font-mono text-[#6c7d74] block border-b border-[#242d27]">
                    Swap With Pad:
                  </span>
                  {drumPads.map((otherPad) => {
                    if (otherPad.id === currentPad.id) return null;
                    return (
                      <button
                        key={otherPad.id}
                        onClick={() => handleSwapPads(currentPad.id, otherPad.id)}
                        className="px-2.5 py-1 text-left hover:bg-[#57d99f] hover:text-stone-950 flex items-center justify-between"
                      >
                        <span className="truncate">#{otherPad.id + 1} {otherPad.name}</span>
                        <span className="font-mono text-[8.5px] opacity-60">[{otherPad.keyTrigger}]</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-1 text-[10px] text-[#d6ded9] hover:text-white px-2 py-0.5 rounded bg-[#1e2722] hover:bg-[#28352e] border border-[#2e3e34] transition-colors"
                title="Load any WAV, MP3, FLAC, OGG, or M4A file"
              >
                <Upload className="w-3 h-3 text-[#57d99f]" />
                <span>Load File</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*,.mp3,.wav,.ogg,.flac,.m4a,.aac"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    handleDropOnPad(currentPad.id, file);
                    e.target.value = '';
                  }
                }}
              />
            </div>
          </div>

          {/* Interactive Waveform Display with Timeline Ruler & Smooth Zoom */}
          <div
            className="flex-1 flex flex-col p-2.5 relative overflow-hidden min-h-0"
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              const file = e.dataTransfer.files?.[0];
              if (file) handleDropOnPad(currentPad.id, file);
            }}
          >
            {/* Dynamic Timeline Ruler (Hold & Drag Left/Right to Slide, Down/Up to Zoom) + Zoom Slider */}
            <div className="h-6 bg-white/[0.04] border-t border-x border-white/[0.08] rounded-t flex items-center shrink-0 select-none overflow-hidden">
              <div
                ref={rulerRef}
                data-testid="drum-rack-ruler"
                data-zoom-level={zoomLevel.toFixed(2)}
                onMouseDown={(e) => {
                  if (!rulerRef.current) return;
                  const rect = rulerRef.current.getBoundingClientRect();
                  const anchorFraction = Math.max(
                    0,
                    Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width))
                  );
                  setRulerZoomDrag({
                    startX: e.clientX,
                    startY: e.clientY,
                    startZoom: zoomLevel,
                    startViewStart: clampedPadViewStart,
                    anchorFraction,
                    rulerWidth: Math.max(1, rect.width),
                  });
                }}
                className="flex-1 h-full relative cursor-move overflow-hidden"
                title="Hold & drag left/right to slide waveform • Drag down/up to zoom down to sample level"
              >
                {padRulerTicks.map((tick, idx) => (
                  <div
                    key={`${tick.timeSec.toFixed(6)}-${idx}`}
                    className="absolute top-0 bottom-0 flex flex-col justify-between pointer-events-none"
                    style={{ left: `${tick.posNorm * 100}%` }}
                  >
                    <span
                      className={`text-[8px] font-mono text-[#8ea598] pt-0.5 whitespace-nowrap ${
                        tick.posNorm > 0.88 ? '-translate-x-full pr-1' : 'pl-1'
                      }`}
                    >
                      {tick.label}
                    </span>
                    <div className={`w-px ${tick.isMajor ? 'h-1.5 bg-[#57d99f]/65' : 'h-1 bg-[#46594f]'}`} />
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-1.5 px-2 h-full border-l border-white/[0.08] bg-black/25 text-[8.5px] font-mono shrink-0">
                <span className="text-[#6c7d74]">Zoom</span>
                <DawSlider
                  ariaLabel="Pad Waveform Zoom"
                  testId="drum-rack-zoom-slider"
                  min={1}
                  max={maxPadZoom}
                  defaultValue={1}
                  value={zoomLevel}
                  logarithmic
                  accentColor="#57d99f"
                  onChange={(nextZoom) => applyPadZoom(nextZoom, 0.5)}
                  trackWidthClass="w-20"
                />
                <span className="text-[#57d99f] font-bold w-10 text-right">
                  {formatPadZoom(zoomLevel)}
                </span>
                {zoomLevel > 1.05 && (
                  <button
                    onClick={() => {
                      setZoomLevel(1);
                      setViewStart(0);
                    }}
                    className="px-1 rounded bg-[#1d2521] hover:bg-[#293630] text-[#9eb3a8] text-[8px]"
                  >
                    Fit
                  </button>
                )}
              </div>
            </div>

            {/* Interactive High-Detail PCM Waveform Canvas Container */}
            <div
              ref={waveformContainerRef}
              data-testid="drum-pad-waveform"
              onMouseDown={handleWaveformMouseDown}
              className="flex-1 min-h-0 bg-[#0e1110] border border-[#28332c] rounded-b relative cursor-crosshair overflow-hidden flex items-center justify-center group"
              title="Click and drag to set start & end trim points • Ctrl+Wheel zoom • Middle or Alt+drag pan"
            >
              {/* Genuine Stereo/Mono PCM Canvas Waveform or Empty Pad Hint */}
              {currentPad.isEmpty && !currentPad.bufferId ? (
                <div className="flex flex-col items-center justify-center gap-1.5 text-center px-4 pointer-events-none select-none">
                  <DrumPadSymbolIcon symbolId="empty" className="w-7 h-7 text-[#6b7d73]" />
                  <div className="text-xs font-semibold text-[#9aa8a0]">
                    Empty Pad #{currentPad.id + 1} [{currentPad.keyTrigger}]
                  </div>
                  <div className="text-[10px] font-mono text-[#6c7d74]">
                    Drop an audio file here or double-click the pad to choose a drum sound
                  </div>
                </div>
              ) : (
                <div className="absolute inset-0 pointer-events-none">
                  <CanvasWaveform
                    bufferId={currentPad.bufferId}
                    drumPad={currentPad}
                    reverse={Boolean(currentPad.reverse)}
                    peaks={currentPad.peaks}
                    color={currentPad.color || '#57d99f'}
                    trimStart={currentPad.trimStart}
                    trimEnd={currentPad.trimEnd}
                    viewStart={clampedPadViewStart}
                    viewEnd={padViewEnd}
                    gridLines={16}
                    showChannelLabels={true}
                    gainScale={currentPad.volume ?? 1}
                    fadeInFrac={currentPad.fadeInNorm ?? 0}
                    fadeOutFrac={currentPad.fadeOutNorm ?? 0}
                    fadeInCurve={currentPad.fadeInCurve || 'scurve'}
                    fadeOutCurve={currentPad.fadeOutCurve || 'scurve'}
                  />
                </div>
              )}

              {/* On-Waveform Fade-In, Fade-Out & Pad Gain Faders */}
              {!(currentPad.isEmpty && !currentPad.bufferId) && (() => {
                const startPct = Math.max(0, ((currentPad.trimStart - clampedPadViewStart) / padViewSpan) * 100);
                const endPct = Math.min(100, ((currentPad.trimEnd - clampedPadViewStart) / padViewSpan) * 100);
                if (endPct - startPct < 3) return null;
                const sliceDurMs = Math.max(
                  1,
                  Math.round((currentPad.trimEnd - currentPad.trimStart) * (currentPad.durationSeconds || 0.5) * 1000)
                );
                const fadeInMs = Math.round((currentPad.fadeInNorm ?? 0) * sliceDurMs);
                const fadeOutMs = Math.round((currentPad.fadeOutNorm ?? 0) * sliceDurMs);
                return (
                  <div
                    className="absolute top-0 bottom-0 pointer-events-none z-30"
                    style={{ left: `${startPct}%`, width: `${endPct - startPct}%` }}
                  >
                    <WaveformFadeOverlay
                      testIdPrefix="drum-pad-fade"
                      fadeInFrac={currentPad.fadeInNorm ?? 0}
                      fadeOutFrac={currentPad.fadeOutNorm ?? 0}
                      fadeInCurve={currentPad.fadeInCurve || 'scurve'}
                      fadeOutCurve={currentPad.fadeOutCurve || 'scurve'}
                      gainLinear={currentPad.volume ?? 1}
                      accentColor={currentPad.color || '#57d99f'}
                      fadeInLabel={`${fadeInMs} ms`}
                      fadeOutLabel={`${fadeOutMs} ms`}
                      onChangeFades={({ fadeInFrac, fadeOutFrac }) =>
                        updateCurrentPad({
                          fadeInNorm: fadeInFrac,
                          fadeOutNorm: fadeOutFrac,
                        })
                      }
                      onChangeFadeCurve={(edge, nextCurve) =>
                        updateCurrentPad(
                          edge === 'in' ? { fadeInCurve: nextCurve } : { fadeOutCurve: nextCurve }
                        )
                      }
                      onChangeGain={(nextGain) => updateCurrentPad({ volume: nextGain })}
                    />
                  </div>
                );
              })()}

              {/* Start Trim Marker Flag (Directly Draggable, Double-click to reset) */}
              {(() => {
                const startPct = ((currentPad.trimStart - clampedPadViewStart) / padViewSpan) * 100;
                if (startPct < -2 || startPct > 102) return null;
                return (
                  <div
                    data-testid="drum-trim-start-handle"
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      setIsDraggingStart(true);
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      updateCurrentPad({ trimStart: 0 });
                    }}
                    className="absolute top-0 bottom-0 w-2 -translate-x-1/2 z-20 cursor-ew-resize flex justify-center"
                    style={{ left: `${startPct}%` }}
                    title="Drag freely to trim Start • Double-click to reset to 0ms"
                  >
                    <div className="w-0.5 h-full bg-[#57d99f]" />
                    <div
                      className={`absolute bottom-0 px-1 py-0.2 bg-[#57d99f] text-stone-950 font-bold font-mono text-[8px] rounded-xs shadow ${
                        startPct < 6 ? 'left-0' : startPct > 94 ? 'right-0' : '-left-1.5'
                      }`}
                    >
                      S
                    </div>
                  </div>
                );
              })()}

              {/* End Trim Marker Flag (Directly Draggable, Double-click to reset) */}
              {(() => {
                const endPct = ((currentPad.trimEnd - clampedPadViewStart) / padViewSpan) * 100;
                if (endPct < -2 || endPct > 102) return null;
                return (
                  <div
                    data-testid="drum-trim-end-handle"
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      setIsDraggingEnd(true);
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      updateCurrentPad({ trimEnd: 1 });
                    }}
                    className="absolute top-0 bottom-0 w-2 -translate-x-1/2 z-20 cursor-ew-resize flex justify-center"
                    style={{ left: `${endPct}%` }}
                    title="Drag freely to trim End • Double-click to reset to full length"
                  >
                    <div className="w-0.5 h-full bg-[#57d99f]" />
                    <div
                      className={`absolute bottom-0 px-1 py-0.2 bg-[#57d99f] text-stone-950 font-bold font-mono text-[8px] rounded-xs shadow ${
                        endPct < 6 ? 'left-0' : endPct > 94 ? 'right-0' : '-left-1.5'
                      }`}
                    >
                      E
                    </div>
                  </div>
                );
              })()}

              {/* Floating Trigger Audition Button */}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  triggerPad(currentPad);
                }}
                className="absolute right-3 bottom-3 p-2 rounded-full bg-[#57d99f] hover:bg-[#6ef3b2] text-stone-950 shadow-sm z-30 transition-transform active:scale-90"
                title="Play Pad"
              >
                <Play className="w-4 h-4 fill-current" />
              </button>
            </div>

            {/* Zoom Pan Bar (visible whenever zoomed > 1x) */}
            {zoomLevel > 1.05 && (
              <div className="mt-1 flex items-center gap-2 px-1 shrink-0 text-[8.5px] font-mono text-[#7e8f86]">
                <span>Pan</span>
                <DawSlider
                  ariaLabel="Pad Horizontal Pan"
                  min={0}
                  max={Math.max(0.0001, 1 - padViewSpan)}
                  defaultValue={0}
                  value={clampedPadViewStart}
                  accentColor="#57d99f"
                  onChange={(nextStart) => setViewStart(nextStart)}
                  trackWidthClass="flex-1"
                />
                <span>
                  {zoomLevel >= 200
                    ? `${(clampedPadViewStart * padDurSec * 1000).toFixed(2)}ms – ${(padViewEnd * padDurSec * 1000).toFixed(2)}ms`
                    : `${Math.round(clampedPadViewStart * padDurSec * 1000)}ms – ${Math.round(padViewEnd * padDurSec * 1000)}ms`}
                </span>
              </div>
            )}

            {/* Pad Controls Bar: Free-form Trim sliders & ms inputs, Volume, Pitch transpose (Double-click resets) */}
            <div className="h-14 mt-1.5 liquid-glass-card rounded p-2 flex items-center justify-between text-xs font-mono gap-3 shrink-0">
              {/* Start Trim Free-Form Slider + Exact ms input */}
              <div className="flex-1 space-y-1">
                <div className="flex justify-between items-center text-[10px] text-[#8e9e95]">
                  <span>Start Trim</span>
                  <div className="flex items-center gap-0.5">
                    <input
                      data-testid="drum-start-ms-input"
                      type="number"
                      min={0}
                      max={Number((currentPad.trimEnd * padDurSec * 1000).toFixed(1))}
                      step="any"
                      value={Math.round(currentPad.trimStart * padDurSec * 1000 * 10) / 10}
                      onDoubleClick={() => updateCurrentPad({ trimStart: 0 })}
                      onChange={(e) => {
                        const ms = Number(e.target.value);
                        if (!Number.isFinite(ms)) return;
                        const clamped = clampFreeTrimRange({
                          start: ms / (padDurSec * 1000),
                          end: currentPad.trimEnd,
                          changedEdge: 'start',
                          totalSamples: padTotalSamples,
                        });
                        updateCurrentPad({ trimStart: clamped.trimStart });
                      }}
                      className="w-16 bg-[#111513] border border-[#28362e] rounded px-1.5 py-0 text-[9.5px] text-[#57d99f] text-right focus:outline-none focus:border-[#57d99f] [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                      title="Enter exact trim Start ms (double-click to reset)"
                    />
                    <span className="text-[9px] text-[#6c7d74]">ms</span>
                  </div>
                </div>
                <DawSlider
                  testId="drum-start-trim-slider"
                  ariaLabel="Pad Start Trim"
                  min={0}
                  max={0.999}
                  step={0.0001}
                  defaultValue={0}
                  value={currentPad.trimStart}
                  accentColor="#57d99f"
                  trackWidthClass="w-full"
                  onChange={(val) => {
                    const clamped = clampFreeTrimRange({
                      start: val,
                      end: currentPad.trimEnd,
                      changedEdge: 'start',
                      totalSamples: padTotalSamples,
                    });
                    updateCurrentPad({ trimStart: clamped.trimStart });
                  }}
                  title="Drag freely to trim start • Double-click to reset"
                />
              </div>

              {/* End Trim Free-Form Slider + Exact ms input */}
              <div className="flex-1 space-y-1">
                <div className="flex justify-between items-center text-[10px] text-[#8e9e95]">
                  <span>End Trim</span>
                  <div className="flex items-center gap-0.5">
                    <input
                      data-testid="drum-end-ms-input"
                      type="number"
                      min={Number((currentPad.trimStart * padDurSec * 1000).toFixed(1))}
                      max={Number((padDurSec * 1000).toFixed(1))}
                      step="any"
                      value={Math.round(currentPad.trimEnd * padDurSec * 1000 * 10) / 10}
                      onDoubleClick={() => updateCurrentPad({ trimEnd: 1 })}
                      onChange={(e) => {
                        const ms = Number(e.target.value);
                        if (!Number.isFinite(ms)) return;
                        const clamped = clampFreeTrimRange({
                          start: currentPad.trimStart,
                          end: ms / (padDurSec * 1000),
                          changedEdge: 'end',
                          totalSamples: padTotalSamples,
                        });
                        updateCurrentPad({ trimEnd: clamped.trimEnd });
                      }}
                      className="w-16 bg-[#111513] border border-[#28362e] rounded px-1.5 py-0 text-[9.5px] text-[#57d99f] text-right focus:outline-none focus:border-[#57d99f] [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                      title="Enter exact trim End ms (double-click to reset)"
                    />
                    <span className="text-[9px] text-[#6c7d74]">ms</span>
                  </div>
                </div>
                <DawSlider
                  testId="drum-end-trim-slider"
                  ariaLabel="Pad End Trim"
                  min={0.001}
                  max={1}
                  step={0.0001}
                  defaultValue={1}
                  value={currentPad.trimEnd}
                  accentColor="#57d99f"
                  trackWidthClass="w-full"
                  onChange={(val) => {
                    const clamped = clampFreeTrimRange({
                      start: currentPad.trimStart,
                      end: val,
                      changedEdge: 'end',
                      totalSamples: padTotalSamples,
                    });
                    updateCurrentPad({ trimEnd: clamped.trimEnd });
                  }}
                  title="Drag freely to trim end • Double-click to reset"
                />
              </div>

              {/* Pitch Transpose (-24 to +24 semitones, Double-click or Ctrl+Click to reset to 0) */}
              <div className="w-28 space-y-1">
                <div
                  className="flex justify-between text-[10px] text-[#8e9e95] cursor-pointer"
                  onDoubleClick={() => updateCurrentPad({ pitchSemitones: 0 })}
                  onClick={(e) => {
                    if (e.ctrlKey || e.metaKey) {
                      e.preventDefault();
                      updateCurrentPad({ pitchSemitones: 0 });
                    }
                  }}
                  title="Double-click or Ctrl+Click to reset Pitch to 0 st"
                >
                  <span>Pitch</span>
                  <span className="text-[#57d99f] tabular-nums">
                    {currentPad.pitchSemitones > 0 ? `+${currentPad.pitchSemitones}` : currentPad.pitchSemitones} st
                  </span>
                </div>
                <DawSlider
                  testId="drum-pitch-slider"
                  ariaLabel="Pad Pitch Semitones"
                  min={-24}
                  max={24}
                  step={1}
                  defaultValue={0}
                  value={currentPad.pitchSemitones || 0}
                  accentColor="#38bdf8"
                  trackWidthClass="w-full"
                  onChange={(val) => updateCurrentPad({ pitchSemitones: Math.round(val) })}
                  title="Double-click or Ctrl+Click to reset Pitch to 0 st"
                />
              </div>

              {/* Volume Slider (Double-click or Ctrl+Click to reset to 100%) */}
              <div className="w-28 space-y-1">
                <div
                  className="flex justify-between text-[10px] text-[#8e9e95] cursor-pointer"
                  onDoubleClick={() => updateCurrentPad({ volume: 1.0 })}
                  onClick={(e) => {
                    if (e.ctrlKey || e.metaKey) {
                      e.preventDefault();
                      updateCurrentPad({ volume: 1.0 });
                    }
                  }}
                  title="Double-click or Ctrl+Click to reset Volume to 100%"
                >
                  <span>Volume</span>
                  <span className="text-[#57d99f] tabular-nums">
                    {Math.round((currentPad.volume ?? 1.0) * 100)}%
                  </span>
                </div>
                <DawSlider
                  testId="drum-volume-slider"
                  ariaLabel="Pad Volume"
                  min={0}
                  max={1.5}
                  step={0.01}
                  defaultValue={1.0}
                  value={currentPad.volume ?? 1.0}
                  accentColor="#57d99f"
                  trackWidthClass="w-full"
                  onChange={(val) => updateCurrentPad({ volume: val })}
                  title="Double-click or Ctrl+Click to reset Volume to 100%"
                />
              </div>

              {/* Pad Choke Group + Quick Slicer Toggle */}
              <div className="flex items-center gap-1.5 shrink-0">
                <div className="flex flex-col gap-0.5">
                  <span className="text-[9px] text-[#8e9e95] leading-none">Choke</span>
                  <select
                    data-testid="drum-pad-choke-select"
                    aria-label="Pad Choke Group"
                    value={currentPad.chokeGroup || ''}
                    onChange={(e) =>
                      updateCurrentPad({
                        chokeGroup: (e.target.value as import('../types/daw').SlicerChokeGroup) || undefined,
                      })
                    }
                    className="h-5 px-1 rounded bg-[#111513] border border-[#28362e] text-[9.5px] text-[#57d99f] font-bold focus:outline-none focus:border-[#57d99f] cursor-pointer"
                    title="Assign Choke Group so pads cut each other cleanly (e.g., Closed Hat chokes Open Hat)"
                  >
                    <option value="">Off</option>
                    <option value="A">Grp A</option>
                    <option value="B">Grp B</option>
                    <option value="C">Grp C</option>
                    <option value="D">Grp D</option>
                  </select>
                </div>

                {selectedTrack && onUpdateTrack && (
                  <button
                    type="button"
                    data-testid="drum-pad-quick-slicer-btn"
                    onClick={() => initializeSlicerFromPad(currentPad, true)}
                    className="h-7 px-2 rounded bg-[#18241e] hover:bg-[#57d99f] text-[#57d99f] hover:text-stone-950 border border-[#2d4a3a] text-[9.5px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
                    title="Open Pad Sample Slicer / Chopper Controls"
                  >
                    <Scissors className="w-3 h-3" />
                    <span>Slicer</span>
                  </button>
                )}
              </div>

              {/* Reset Trim Button */}
              <button
                onClick={() =>
                  updateCurrentPad({
                    trimStart: 0,
                    trimEnd: 1,
                    pitchSemitones: 0,
                    volume: 1.0,
                    reverse: false,
                    chokeGroup: undefined,
                  })
                }
                className="p-1 rounded text-[#6c7d74] hover:text-[#57d99f] hover:bg-[#202723] transition-colors"
                title="Reset Trim, Pitch, Reverse, Choke, and Volume"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
        )}
      </div>
    </div>
  );
};
