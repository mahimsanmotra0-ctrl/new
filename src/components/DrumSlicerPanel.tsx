import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AudioWaveform,
  ChevronDown,
  CopyPlus,
  FolderSearch,
  Headphones,
  Layers,
  ListMusic,
  Play,
  RotateCcw,
  Scissors,
  Search,
  Sparkles,
  SplitSquareHorizontal,
  Square,
  Trash2,
  Upload,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  DrumPad,
  DrumSliceItem,
  DrumSlicerConfig,
  SlicerBeatDivision,
  SlicerChokeGroup,
  SlicerEngineMode,
  SlicerFilterType,
  SlicerTriggerBehavior,
  Track,
} from '../types/daw';
import { AudioEngine } from '../audio/AudioEngine';
import { CanvasWaveform } from './CanvasWaveform';
import { DawSlider } from './DawSlider';
import { RotaryKnob } from './RotaryKnob';
import {
  CATEGORIZED_SAMPLE_LIBRARY,
  SampleItem,
  extractRealAudioBufferPeaks,
  generateSampleAudioBuffer,
} from '../utils/sampleLibrary';
import {
  UserCustomSample,
  ensureUserCustomSampleBuffer,
  getUserCustomSamples,
} from '../utils/customSampleStorage';
import {
  BEAT_DIVISION_BEATS,
  SlicerBrowserEntry,
  SlicerBrowserFilterCategory,
  addSliceMarker,
  applySlicesToDrumPads,
  buildSlicesFromMarkers,
  computeSemitonesToProjectKey,
  createMidiPatternFromSlices,
  detectTransientMarkers,
  duplicateSliceToNextPad,
  estimateMusicalKeyLabel,
  filterSlicerBrowserEntries,
  findSliceIndexAtNorm,
  generateBeatDivisionMarkers,
  generateEqualRegionMarkers,
  removeSliceMarkerAtIndex,
  sliceNormToViewPct,
  snapSampleIndexToZeroCrossing,
  subdivideSliceAtIndex,
  updateSliceParameters,
  viewFractionToSliceNorm,
} from '../utils/drumSlicer';
import {
  computeSmoothWheelZoomFactor,
  computeTimelineRulerTicks,
  computeZoomViewport,
} from '../utils/waveformGeometry';
import { publishCompactHud } from '../utils/workspaceManager';

interface DrumSlicerPanelProps {
  track: Track;
  selectedPadId: number;
  projectBpm: number;
  projectKeyRoot: number;
  onSelectPad: (padId: number) => void;
  onTriggerPad: (pad: DrumPad) => void;
  onReleasePad?: (pad: DrumPad) => void;
  onUpdateTrack: (updated: Track) => void;
  onDropMidiPatternToTimeline: (notes: ReturnType<typeof createMidiPatternFromSlices>, clipName: string) => void;
}

interface InternalBrowserItem extends SlicerBrowserEntry {
  librarySample?: SampleItem;
  userSample?: UserCustomSample;
}

const SLICE_COLORS = ['#57d99f', '#38bdf8', '#9be28f', '#a78bfa', '#2dd4bf', '#f472b6'];
const BEAT_DIVISIONS: SlicerBeatDivision[] = [
  '1/1', '1/2', '1/4', '1/8', '1/16', '1/32',
  '1/4T', '1/8T', '1/16T',
  '1/4D', '1/8D', '1/16D',
];
const EQUAL_COUNTS: Array<2 | 4 | 8 | 16 | 32 | 64> = [2, 4, 8, 16, 32, 64];
const CHOKE_GROUPS: SlicerChokeGroup[] = ['', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

function formatSlicerZoom(z: number): string {
  if (z >= 10) return `${Math.round(z)}x`;
  return `${z.toFixed(1)}x`;
}

export const DrumSlicerPanel: React.FC<DrumSlicerPanelProps> = ({
  track,
  selectedPadId,
  projectBpm,
  projectKeyRoot,
  onSelectPad,
  onTriggerPad,
  onReleasePad,
  onUpdateTrack,
  onDropMidiPatternToTimeline,
}) => {
  const slicer = track.slicer;
  const waveRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const auditionSourceRef = useRef<AudioBufferSourceNode | null>(null);

  const [draggingMarkerIdx, setDraggingMarkerIdx] = useState<number | null>(null);
  const [isLoopAuditioning, setIsLoopAuditioning] = useState<boolean>(false);
  const [auditionProgress, setAuditionProgress] = useState<number>(0);
  const auditionStartRef = useRef<number>(0);
  const [patternStyle, setPatternStyle] = useState<'stair' | 'groove'>('stair');

  // Waveform zoom/pan viewport [0..1]
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [viewStart, setViewStart] = useState<number>(0);

  // Integrated Sample Search Browser state
  const [isBrowserOpen, setIsBrowserOpen] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [browserCategory, setBrowserCategory] = useState<SlicerBrowserFilterCategory>('all');
  const [userSamples, setUserSamples] = useState<UserCustomSample[]>(() => getUserCustomSamples());
  const [auditioningEntryId, setAuditioningEntryId] = useState<string | null>(null);
  const previewSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const [hoveredSliceIdx, setHoveredSliceIdx] = useState<number | null>(null);
  const [hoverPreviewEnabled, setHoverPreviewEnabled] = useState<boolean>(true);
  const hoverSliceSourceRef = useRef<AudioBufferSourceNode | null>(null);

  const slices = slicer?.slices || [];
  const activeSliceIndex = useMemo(() => {
    if (slices.length === 0) return 0;
    const byPad = slices.findIndex((s) => s.padIndex === selectedPadId);
    return byPad >= 0 ? byPad : Math.min(selectedPadId, slices.length - 1);
  }, [slices, selectedPadId]);

  const currentSlice: DrumSliceItem | undefined = slices[activeSliceIndex] || slices[0];

  const viewSpan = Math.min(1, 1 / Math.max(1, zoomLevel));
  const clampedViewStart = Math.max(0, Math.min(1 - viewSpan, viewStart));
  const viewEnd = Math.min(1, clampedViewStart + viewSpan);

  const liveZoomRef = useRef({ zoomLevel: 1, viewStart: 0, viewSpan: 1 });
  liveZoomRef.current = { zoomLevel, viewStart: clampedViewStart, viewSpan };

  const applySlicerZoom = useCallback((nextZoomRaw: number, anchorFraction: number = 0.5) => {
    const cur = liveZoomRef.current;
    const nextZoom = Math.max(1, Math.min(64, nextZoomRaw));
    const next = computeZoomViewport({
      currentViewStart: cur.viewStart,
      currentViewSpan: cur.viewSpan,
      nextZoom,
      anchorFractionInView: anchorFraction,
      maxZoom: 64,
    });
    setZoomLevel(nextZoom);
    setViewStart(next.viewStart);
  }, []);

  const commitSlicer = useCallback(
    (nextSlicer: DrumSlicerConfig, nextPads?: DrumPad[]) => {
      const syncedPads = nextPads ?? applySlicesToDrumPads(track.drumPads || [], nextSlicer.slices, nextSlicer);
      onUpdateTrack({
        ...track,
        slicer: nextSlicer,
        drumPads: syncedPads,
      });
    },
    [track, onUpdateTrack]
  );

  const stopPreviewAudio = useCallback(() => {
    if (previewSourceRef.current) {
      try {
        previewSourceRef.current.stop();
        previewSourceRef.current.disconnect();
      } catch {
        // ignore
      }
      previewSourceRef.current = null;
    }
    setAuditioningEntryId(null);
  }, []);

  const stopLoopAudition = useCallback(() => {
    if (auditionSourceRef.current) {
      try {
        auditionSourceRef.current.stop();
        auditionSourceRef.current.disconnect();
      } catch {
        // ignore
      }
      auditionSourceRef.current = null;
    }
    setIsLoopAuditioning(false);
  }, []);

  const stopHoverSliceAudio = useCallback(() => {
    if (hoverSliceSourceRef.current) {
      try {
        hoverSliceSourceRef.current.stop();
        hoverSliceSourceRef.current.disconnect();
      } catch {
        // ignore
      }
      hoverSliceSourceRef.current = null;
    }
  }, []);

  const triggerHoverSlicePreview = useCallback(
    (idx: number, sl: DrumSliceItem, durationSec: number) => {
      setHoveredSliceIdx(idx);
      const sMs = Math.round(sl.startNorm * durationSec * 1000);
      const eMs = Math.round(sl.endNorm * durationSec * 1000);
      publishCompactHud({
        label: `Slice #${idx + 1} Ghost`,
        value: `${sMs}–${eMs} ms`,
        accent: SLICE_COLORS[idx % SLICE_COLORS.length],
      });
      if (!hoverPreviewEnabled || !slicer?.sourceBufferId) return;
      const engine = AudioEngine.getInstance();
      const ctx = engine.getContext();
      const buf = engine.getAudioBuffer(slicer.sourceBufferId);
      if (!ctx || !buf || ctx.state !== 'running') return;
      stopHoverSliceAudio();
      try {
        const startOffset = Math.max(0, Math.min(buf.duration - 0.02, sl.startNorm * buf.duration));
        const sliceLen = Math.max(0.03, Math.min(0.45, (sl.endNorm - sl.startNorm) * buf.duration));
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.001, ctx.currentTime);
        g.gain.linearRampToValueAtTime(0.28, ctx.currentTime + 0.006);
        g.gain.setValueAtTime(0.28, ctx.currentTime + Math.max(0.01, sliceLen - 0.025));
        g.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + sliceLen);
        src.connect(g);
        g.connect(ctx.destination);
        src.onended = () => {
          if (hoverSliceSourceRef.current === src) hoverSliceSourceRef.current = null;
        };
        hoverSliceSourceRef.current = src;
        src.start(ctx.currentTime, startOffset, sliceLen);
      } catch {
        stopHoverSliceAudio();
      }
    },
    [hoverPreviewEnabled, slicer?.sourceBufferId, stopHoverSliceAudio]
  );

  useEffect(() => {
    return () => {
      stopPreviewAudio();
      stopLoopAudition();
      stopHoverSliceAudio();
    };
  }, [stopPreviewAudio, stopLoopAudition, stopHoverSliceAudio]);

  // Build searchable catalog from Library Loops + One-Shots + User Custom Samples
  const allBrowserEntries = useMemo<InternalBrowserItem[]>(() => {
    const list: InternalBrowserItem[] = [];
    for (const smp of userSamples) {
      list.push({
        id: smp.id,
        name: smp.name,
        categoryLabel: 'My Library',
        group: 'custom',
        durationSeconds: smp.durationSeconds,
        color: '#38bdf8',
        bufferId: smp.bufferId,
        userSample: smp,
      });
    }
    for (const cat of Object.keys(CATEGORIZED_SAMPLE_LIBRARY)) {
      const items = CATEGORIZED_SAMPLE_LIBRARY[cat] || [];
      for (const item of items) {
        list.push({
          id: item.id,
          name: item.name,
          categoryLabel: item.category,
          group: item.category === 'Loops' ? 'loops' : 'drums',
          durationSeconds: item.durationSeconds,
          bpm: item.bpm,
          color: item.color,
          librarySample: item,
        });
      }
    }
    return list;
  }, [userSamples]);

  const filteredBrowserEntries = useMemo(
    () => filterSlicerBrowserEntries(allBrowserEntries, searchQuery, browserCategory),
    [allBrowserEntries, searchQuery, browserCategory]
  );

  // Load any AudioBuffer + PCM into Slicer and chop immediately
  const loadAudioBufferIntoSlicer = useCallback(
    async (params: {
      bufferId: string;
      buffer?: AudioBuffer;
      name: string;
      peaks: number[];
      durationSec: number;
      knownBpm?: number;
    }) => {
      if (!slicer) return;
      stopLoopAudition();
      const engine = AudioEngine.getInstance();
      const pcmInfo = engine.getWaveformChannels(params.bufferId);
      const pcm = params.buffer?.getChannelData(0) || pcmInfo?.channels?.[0];
      const rate = params.buffer?.sampleRate || pcmInfo?.sampleRate || 44100;
      const detectedBpm =
        params.knownBpm ||
        engine.analyzeBufferBpm(params.bufferId)?.bpm ||
        slicer.detectedBpm ||
        projectBpm ||
        120;
      const cleanBpm = Math.max(45, Math.min(220, Math.round(detectedBpm)));

      let markers: number[];
      if (slicer.engineMode === 'beat') {
        markers = generateBeatDivisionMarkers({
          durationSec: params.durationSec,
          bpm: cleanBpm,
          division: slicer.beatDivision,
          maxSlices: 64,
        });
      } else if (slicer.engineMode === 'equal') {
        markers = generateEqualRegionMarkers(slicer.equalCount);
      } else {
        markers = detectTransientMarkers({
          peaks: params.peaks,
          pcm,
          sampleRate: rate,
          durationSec: params.durationSec,
          sensitivity: slicer.sensitivity,
          minSliceMs: slicer.minSliceMs,
          preAttackMs: slicer.preAttackMs,
          zeroCrossingSnap: slicer.zeroCrossingSnap,
          maxSlices: 64,
        });
      }

      const nextSlices = buildSlicesFromMarkers(markers, []);
      const nextConfig: DrumSlicerConfig = {
        ...slicer,
        active: true,
        sourceBufferId: params.bufferId,
        sourceName: params.name,
        sourcePeaks: params.peaks,
        sourceDurationSec: Math.round(params.durationSec * 100) / 100,
        detectedBpm: cleanBpm,
        detectedKey: estimateMusicalKeyLabel(params.peaks, params.name),
        liveTapNextPad: 0,
        slices: nextSlices,
      };
      commitSlicer(nextConfig);
      onSelectPad(0);
      setZoomLevel(1);
      setViewStart(0);
    },
    [slicer, projectBpm, commitSlicer, onSelectPad, stopLoopAudition]
  );

  // Audition a sample browser entry
  const handleToggleBrowserAudition = async (entry: InternalBrowserItem) => {
    if (auditioningEntryId === entry.id) {
      stopPreviewAudio();
      return;
    }
    stopPreviewAudio();
    const engine = AudioEngine.getInstance();
    await engine.initContext();
    const ctx = engine.getContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') await ctx.resume();

    try {
      let buf: AudioBuffer | null = null;
      if (entry.userSample) {
        buf = await ensureUserCustomSampleBuffer(entry.userSample);
      } else if (entry.librarySample) {
        buf = generateSampleAudioBuffer(ctx, entry.librarySample);
      }
      if (!buf) return;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const gain = ctx.createGain();
      gain.gain.value = 0.85;
      src.connect(gain);
      gain.connect(ctx.destination);
      src.onended = () => {
        if (previewSourceRef.current === src) {
          previewSourceRef.current = null;
          setAuditioningEntryId(null);
        }
      };
      previewSourceRef.current = src;
      setAuditioningEntryId(entry.id);
      src.start();
    } catch {
      stopPreviewAudio();
    }
  };

  // Load sample browser entry directly into Chopper / Slicer
  const handleLoadBrowserEntryToSlicer = async (entry: InternalBrowserItem) => {
    stopPreviewAudio();
    const engine = AudioEngine.getInstance();
    await engine.initContext();
    const ctx = engine.getContext();
    if (!ctx) return;

    if (entry.userSample) {
      const buf = await ensureUserCustomSampleBuffer(entry.userSample);
      if (buf) {
        const peaks =
          entry.userSample.peaks.length >= 256
            ? entry.userSample.peaks
            : extractRealAudioBufferPeaks(buf, 512);
        await loadAudioBufferIntoSlicer({
          bufferId: entry.userSample.bufferId,
          buffer: buf,
          name: entry.userSample.name,
          peaks,
          durationSec: buf.duration,
        });
      }
      return;
    }

    if (entry.librarySample) {
      const bufId = `slicer_lib_${entry.librarySample.id}`;
      let buf = engine.getAudioBuffer(bufId);
      if (!buf) {
        buf = generateSampleAudioBuffer(ctx, entry.librarySample);
        engine.storeAudioBuffer(bufId, buf);
      }
      const peaks = extractRealAudioBufferPeaks(buf, 512);
      await loadAudioBufferIntoSlicer({
        bufferId: bufId,
        buffer: buf,
        name: entry.librarySample.name,
        peaks,
        durationSec: buf.duration,
        knownBpm: entry.librarySample.bpm,
      });
    }
  };

  const handleUploadLocalFileToSlicer = async (file: File) => {
    const engine = AudioEngine.getInstance();
    try {
      const res = await engine.decodeAudioFile(file);
      await loadAudioBufferIntoSlicer({
        bufferId: res.bufferId,
        buffer: res.buffer,
        name: file.name,
        peaks: res.peaks,
        durationSec: res.buffer.duration,
      });
      setUserSamples(getUserCustomSamples());
    } catch (err) {
      console.error('Failed to decode audio into Slicer', err);
    }
  };

  // Run auto-slice generation for Transient / Beat / Equal engines
  const resliceWithEngine = useCallback(
    (patch: Partial<DrumSlicerConfig>) => {
      if (!slicer) return;
      const merged: DrumSlicerConfig = { ...slicer, ...patch };
      const engine = AudioEngine.getInstance();
      const pcmInfo = engine.getWaveformChannels(merged.sourceBufferId);
      const pcm = pcmInfo?.channels?.[0];
      const sampleRate = pcmInfo?.sampleRate || 44100;
      let markers: number[] = merged.slices.map((s) => s.startNorm);

      if (merged.engineMode === 'transient') {
        markers = detectTransientMarkers({
          peaks: merged.sourcePeaks,
          pcm,
          sampleRate,
          durationSec: merged.sourceDurationSec,
          sensitivity: merged.sensitivity,
          minSliceMs: merged.minSliceMs,
          preAttackMs: merged.preAttackMs,
          zeroCrossingSnap: merged.zeroCrossingSnap,
          maxSlices: 64,
        });
      } else if (merged.engineMode === 'beat') {
        markers = generateBeatDivisionMarkers({
          durationSec: merged.sourceDurationSec,
          bpm: merged.detectedBpm || projectBpm || 120,
          division: merged.beatDivision,
          maxSlices: 64,
        });
      } else if (merged.engineMode === 'equal') {
        markers = generateEqualRegionMarkers(merged.equalCount);
      } else if (markers.length === 0) {
        markers = [0, 0.25, 0.5, 0.75];
      }

      const nextSlices = buildSlicesFromMarkers(markers, merged.slices);
      commitSlicer({ ...merged, slices: nextSlices });
    },
    [slicer, projectBpm, commitSlicer]
  );

  // Snap normalized position to real PCM zero crossing when available
  const snapNormIfEnabled = useCallback(
    (rawNorm: number, radiusSamples: number = 128): number => {
      if (!slicer?.zeroCrossingSnap) return rawNorm;
      const engine = AudioEngine.getInstance();
      const pcm = engine.getWaveformChannels(slicer.sourceBufferId)?.channels?.[0];
      if (pcm && pcm.length > 16) {
        const idx = snapSampleIndexToZeroCrossing(pcm, Math.round(rawNorm * pcm.length), radiusSamples);
        return idx / pcm.length;
      }
      if (slicer.sourcePeaks.length > 8) {
        const idx = snapSampleIndexToZeroCrossing(
          slicer.sourcePeaks.map((v, i) => (i % 2 === 0 ? v : -v)),
          Math.round(rawNorm * slicer.sourcePeaks.length),
          6
        );
        return idx / slicer.sourcePeaks.length;
      }
      return rawNorm;
    },
    [slicer]
  );

  // Live Tap-to-Slice (T key while loop plays or paused)
  const handleLiveTap = useCallback(() => {
    if (!slicer) return;
    const rawPos = isLoopAuditioning
      ? Math.max(0.01, Math.min(0.99, auditionProgress))
      : Math.max(0.02, Math.min(0.98, ((slicer.liveTapNextPad || 1) / 16) % 1));
    const snapped = snapNormIfEnabled(rawPos, 96);
    const nextSlices = addSliceMarker(slicer.slices, snapped);
    const nextPad = Math.min(63, (slicer.liveTapNextPad || 0) + 1);
    const nextConfig: DrumSlicerConfig = {
      ...slicer,
      engineMode: 'manual',
      liveTapNextPad: nextPad,
      slices: nextSlices,
    };
    commitSlicer(nextConfig);
    const newSliceIdx = nextSlices.findIndex((s) => Math.abs(s.startNorm - snapped) < 0.01);
    if (newSliceIdx >= 0) {
      onSelectPad(newSliceIdx);
      const createdPad = applySlicesToDrumPads(track.drumPads || [], nextSlices, nextConfig)[newSliceIdx];
      if (createdPad) onTriggerPad(createdPad);
    }
  }, [slicer, isLoopAuditioning, auditionProgress, snapNormIfEnabled, commitSlicer, onSelectPad, onTriggerPad, track.drumPads]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!slicer?.active) return;
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.key.toLowerCase() === 't' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        handleLiveTap();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [slicer?.active, handleLiveTap]);

  // Audition whole loop with real WebAudio playback + live playhead sweep
  const toggleLoopAudition = useCallback(async () => {
    if (!slicer) return;
    if (isLoopAuditioning) {
      stopLoopAudition();
      return;
    }

    const engine = AudioEngine.getInstance();
    await engine.initContext();
    const ctx = engine.getContext();
    if (ctx && ctx.state === 'suspended') {
      await ctx.resume();
    }

    if (ctx && slicer.sourceBufferId) {
      const buf = engine.getAudioBuffer(slicer.sourceBufferId);
      if (buf) {
        try {
          const src = ctx.createBufferSource();
          src.buffer = buf;
          src.loop = true;
          const gain = ctx.createGain();
          gain.gain.value = 0.82;
          src.connect(gain);
          gain.connect(ctx.destination);
          auditionSourceRef.current = src;
          src.start();
        } catch {
          // fallback silently to playhead visual sweep
        }
      }
    }

    setIsLoopAuditioning(true);
  }, [slicer, isLoopAuditioning, stopLoopAudition]);

  // Audition loop progress ticker
  useEffect(() => {
    if (!isLoopAuditioning || !slicer) return;
    auditionStartRef.current = performance.now();
    const durMs = Math.max(250, (slicer.sourceDurationSec || 2) * 1000);
    let raf = 0;
    const step = (now: number) => {
      const elapsed = (now - auditionStartRef.current) % durMs;
      setAuditionProgress(elapsed / durMs);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [isLoopAuditioning, slicer]);

  // Ctrl+Wheel zoom inside Slicer waveform
  useEffect(() => {
    const el = waveRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const rect = el.getBoundingClientRect();
        const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
        const factor = computeSmoothWheelZoomFactor(e.deltaY, e.deltaMode, 0.005);
        applySlicerZoom(liveZoomRef.current.zoomLevel * factor, frac);
      } else if (liveZoomRef.current.zoomLevel > 1.01 && (Math.abs(e.deltaX) > 0 || e.shiftKey)) {
        e.preventDefault();
        const rawDelta = Math.abs(e.deltaX) >= Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        const unitScale = e.deltaMode === 1 ? 20 : 1;
        const shift = rawDelta * unitScale * 0.0009 * liveZoomRef.current.viewSpan;
        setViewStart((prev) =>
          Math.max(0, Math.min(Math.max(0, 1 - liveZoomRef.current.viewSpan), prev + shift))
        );
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [applySlicerZoom]);

  // Drag existing slice marker (zoom-aware)
  useEffect(() => {
    if (draggingMarkerIdx === null || !slicer) return;
    const handleMove = (e: MouseEvent) => {
      const rect = waveRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;
      const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      let norm = viewFractionToSliceNorm(frac, clampedViewStart, viewEnd);
      norm = Math.max(0.002, Math.min(0.995, norm));
      norm = snapNormIfEnabled(norm, 96);
      const prevMarkers = slicer.slices.map((s) => s.startNorm);
      prevMarkers[draggingMarkerIdx] = norm;
      const nextSlices = buildSlicesFromMarkers(prevMarkers, slicer.slices);
      commitSlicer({ ...slicer, engineMode: 'manual', slices: nextSlices });
    };
    const handleUp = () => setDraggingMarkerIdx(null);
    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [draggingMarkerIdx, slicer, clampedViewStart, viewEnd, snapNormIfEnabled, commitSlicer]);

  const updateCurrentSlice = useCallback(
    (patch: Partial<DrumSliceItem>) => {
      if (!slicer) return;
      const nextSlices = updateSliceParameters(
        slicer.slices,
        activeSliceIndex,
        patch,
        slicer.editAllSlices
      );
      commitSlicer({ ...slicer, slices: nextSlices });
    },
    [slicer, activeSliceIndex, commitSlicer]
  );

  const durSec = Math.max(0.1, slicer?.sourceDurationSec || 2.0);
  const peaks = useMemo(
    () =>
      slicer && slicer.sourcePeaks.length > 0
        ? slicer.sourcePeaks
        : Array.from({ length: 256 }, (_, i) => Math.abs(Math.sin(i * 0.27)) * 0.75 + 0.15),
    [slicer]
  );

  const fallbackPad = useMemo<DrumPad | undefined>(() => {
    if (!slicer || slicer.sourceBufferId) return undefined;
    const base = track.drumPads?.[0];
    return {
      id: 0,
      name: slicer.sourceName || 'Pad Audio',
      keyTrigger: '1',
      soundType: base?.soundType || 'perc',
      isEmpty: false,
      peaks,
      durationSeconds: durSec,
      trimStart: 0,
      trimEnd: 1,
      volume: 1,
      pitchSemitones: 0,
      pan: 0,
      isLoop: false,
      reverse: false,
      color: '#57d99f',
    };
  }, [slicer, track.drumPads, peaks, durSec]);

  if (!slicer) return null;

  const detectedBpm = slicer.detectedBpm || projectBpm || 120;
  const detectedKey = slicer.detectedKey || estimateMusicalKeyLabel(slicer.sourcePeaks, slicer.sourceName);
  const rulerTicks = computeTimelineRulerTicks(clampedViewStart * durSec, viewEnd * durSec, 8);
  const playingSliceIdx = isLoopAuditioning ? findSliceIndexAtNorm(slicer.slices, auditionProgress) : -1;

  return (
    <div
      data-testid="drum-slicer-panel"
      className="flex-1 flex gap-2 min-w-0 h-full overflow-hidden text-[10px]"
    >
      {/* Hidden local file upload input for Chopper */}
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,.wav,.mp3,.ogg,.flac,.m4a,.aac"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleUploadLocalFileToSlicer(f);
          e.target.value = '';
        }}
      />

      {/* Left Collapsible Sample Search Browser inside Chopper / Slicer */}
      {isBrowserOpen && (
        <aside
          data-testid="slicer-search-browser"
          className="w-52 shrink-0 flex flex-col bg-[#0d1210] border border-white/[0.08] rounded-md overflow-hidden"
        >
          <div className="px-2 py-1.5 bg-white/[0.03] border-b border-white/[0.07] flex items-center justify-between gap-1 shrink-0">
            <div className="flex items-center gap-1.5 font-bold text-[#e6ece9] text-[10px]">
              <FolderSearch className="w-3.5 h-3.5 text-[#57d99f]" />
              <span>Sample Browser</span>
            </div>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#57d99f]/15 hover:bg-[#57d99f] text-[#57d99f] hover:text-[#08130e] border border-[#57d99f]/35 text-[8.5px] font-bold cursor-pointer transition-colors"
              title="Upload any audio file straight into Chopper / Slicer"
            >
              <Upload className="w-2.5 h-2.5" />
              <span>File</span>
            </button>
          </div>

          {/* Search Field */}
          <div className="p-1.5 border-b border-white/[0.06] space-y-1.5 shrink-0">
            <div className="relative flex items-center">
              <Search className="w-3 h-3 text-[#6f8379] absolute left-2 pointer-events-none" />
              <input
                type="text"
                data-testid="slicer-browser-search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search loops, drums..."
                className="w-full bg-[#080b0a] border border-white/[0.09] focus:border-[#57d99f] rounded pl-6 pr-5 py-1 text-[9.5px] text-white placeholder-[#5b6d63] focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear sample search"
                  className="absolute right-1.5 text-[#6f8379] hover:text-white cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {/* Category Segmented Tabs */}
            <div className="grid grid-cols-4 gap-0.5 bg-[#080b0a] p-0.5 rounded border border-white/[0.07] text-[8.5px] font-mono">
              {([
                { id: 'all', label: 'All' },
                { id: 'loops', label: 'Loops' },
                { id: 'drums', label: 'Drums' },
                { id: 'custom', label: 'Mine' },
              ] as const).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  data-testid={`slicer-browser-cat-${tab.id}`}
                  onClick={() => setBrowserCategory(tab.id)}
                  className={`py-0.5 rounded-[3px] font-semibold cursor-pointer transition-colors ${
                    browserCategory === tab.id
                      ? 'bg-[#57d99f] text-[#08130e] font-bold'
                      : 'text-[#84988e] hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Searchable Sample Results */}
          <div className="flex-1 min-h-0 overflow-y-auto p-1 space-y-1 scrollbar-thin scrollbar-thumb-[#2a3830]">
            {filteredBrowserEntries.length === 0 ? (
              <div className="p-3 text-center text-[9px] text-[#6d8076] font-mono">
                No samples match &ldquo;{searchQuery}&rdquo;
              </div>
            ) : (
              filteredBrowserEntries.map((entry) => {
                const isAuditioning = auditioningEntryId === entry.id;
                const isLoadedInSlicer =
                  slicer.sourceName === entry.name ||
                  (entry.bufferId && slicer.sourceBufferId === entry.bufferId);

                return (
                  <div
                    key={entry.id}
                    className={`rounded border px-1.5 py-1 flex items-center justify-between gap-1.5 transition-colors ${
                      isLoadedInSlicer
                        ? 'bg-[#172820] border-[#57d99f]/55'
                        : 'bg-[#111714] border-white/[0.06] hover:border-white/[0.18]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => void handleToggleBrowserAudition(entry)}
                      aria-label={isAuditioning ? `Stop ${entry.name}` : `Preview ${entry.name}`}
                      className={`w-5 h-5 rounded flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                        isAuditioning
                          ? 'bg-[#57d99f] text-[#08130e]'
                          : 'bg-black/35 text-[#8ea197] hover:text-white'
                      }`}
                    >
                      {isAuditioning ? <Square className="w-2.5 h-2.5 fill-current" /> : <Play className="w-2.5 h-2.5 fill-current" />}
                    </button>

                    <div className="flex-1 min-w-0">
                      <div className="text-[9px] font-semibold text-[#e5ede9] truncate" title={entry.name}>
                        {entry.name}
                      </div>
                      <div className="text-[8px] font-mono text-[#768a80] flex items-center gap-1">
                        <span>{entry.categoryLabel}</span>
                        <span>{entry.durationSeconds.toFixed(1)}s</span>
                        {entry.bpm && <span className="text-[#57d99f]">{entry.bpm}</span>}
                      </div>
                    </div>

                    <button
                      type="button"
                      data-testid={`slicer-load-item-${entry.id}`}
                      onClick={() => void handleLoadBrowserEntryToSlicer(entry)}
                      className={`px-1.5 py-0.5 rounded text-[8px] font-mono font-bold shrink-0 cursor-pointer transition-colors ${
                        isLoadedInSlicer
                          ? 'bg-[#57d99f] text-[#08130e]'
                          : 'bg-[#57d99f]/15 hover:bg-[#57d99f] text-[#57d99f] hover:text-[#08130e] border border-[#57d99f]/35'
                      }`}
                      title={`Load & slice "${entry.name}" into Chopper`}
                    >
                      Slice
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </aside>
      )}

      {/* Main Chopper / Slicer Editor Workspace */}
      <div className="flex-1 flex flex-col gap-1 min-w-0 h-full overflow-y-auto pr-0.5">
        {/* Top Engine, Detection Parameters & Key/BPM Bar */}
        <div className="flex flex-wrap items-center justify-between gap-1 bg-[#121815] border border-white/[0.08] rounded-md px-2 py-1 shrink-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              data-testid="slicer-browser-toggle"
              onClick={() => setIsBrowserOpen((v) => !v)}
              className={`flex items-center gap-1 px-1.5 py-0.5 rounded border text-[9px] font-bold cursor-pointer transition-colors ${
                isBrowserOpen
                  ? 'bg-[#57d99f]/15 border-[#57d99f]/45 text-[#57d99f]'
                  : 'bg-black/35 border-white/[0.09] text-[#9eb2a7] hover:text-white'
              }`}
              title="Toggle Integrated Sample Search Browser"
            >
              <FolderSearch className="w-3 h-3" />
              <span>Samples</span>
            </button>

            <div className="flex items-center gap-1 text-[#57d99f] font-bold tracking-wide px-1">
              <Scissors className="w-3 h-3 shrink-0" />
              <span className="truncate max-w-[125px] text-[#e7efea]" title={slicer.sourceName}>
                {slicer.sourceName || 'Loop Slicer'}
              </span>
            </div>

            {/* Slice Engine Segmented Mode */}
            <div className="flex items-center rounded border border-white/[0.09] overflow-hidden bg-black/35 text-[9px] font-mono">
              {(['transient', 'beat', 'equal', 'manual'] as SlicerEngineMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  data-testid={`slicer-mode-${mode}`}
                  onClick={() => resliceWithEngine({ engineMode: mode })}
                  className={`px-2 py-0.5 uppercase font-bold tracking-wider transition-colors cursor-pointer ${
                    slicer.engineMode === mode
                      ? 'bg-[#57d99f] text-[#08130e]'
                      : 'text-[#8ea197] hover:text-white'
                  }`}
                >
                  {mode === 'transient' ? 'Transient' : mode === 'beat' ? 'Beat' : mode === 'equal' ? 'Equal' : 'Manual'}
                </button>
              ))}
            </div>

            {/* Engine-specific Custom Hardware Sliders (Zero Raw Range Inputs) */}
            {slicer.engineMode === 'transient' && (
              <div className="flex items-center gap-1.5 flex-wrap">
                <DawSlider
                  compact
                  label="Sens"
                  value={slicer.sensitivity}
                  min={0}
                  max={100}
                  step={1}
                  defaultValue={62}
                  trackWidthClass="w-12"
                  formatValue={(v) => `${Math.round(v)}%`}
                  onChange={(v) => resliceWithEngine({ sensitivity: Math.round(v) })}
                />
                <DawSlider
                  compact
                  label="Min"
                  value={slicer.minSliceMs}
                  min={20}
                  max={350}
                  step={5}
                  defaultValue={70}
                  trackWidthClass="w-11"
                  accentColor="#38bdf8"
                  formatValue={(v) => `${Math.round(v)}ms`}
                  onChange={(v) => resliceWithEngine({ minSliceMs: Math.round(v) })}
                />
                <DawSlider
                  compact
                  label="Pre"
                  value={slicer.preAttackMs}
                  min={0}
                  max={20}
                  step={1}
                  defaultValue={4}
                  trackWidthClass="w-9"
                  accentColor="#9be28f"
                  formatValue={(v) => `${Math.round(v)}ms`}
                  onChange={(v) => resliceWithEngine({ preAttackMs: Math.round(v) })}
                />
              </div>
            )}

            {slicer.engineMode === 'beat' && (
              <div className="relative flex items-center">
                <select
                  aria-label="Beat division"
                  value={slicer.beatDivision}
                  onChange={(e) => resliceWithEngine({ beatDivision: e.target.value as SlicerBeatDivision })}
                  className="appearance-none bg-[#090d0b] border border-white/[0.1] rounded pl-2 pr-5 py-0.5 text-white font-mono text-[9px] focus:outline-none focus:border-[#57d99f] cursor-pointer"
                >
                  {BEAT_DIVISIONS.map((div) => (
                    <option key={div} value={div}>
                      {div} ({BEAT_DIVISION_BEATS[div].toFixed(2)}b)
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-2.5 h-2.5 text-[#7e9288] absolute right-1.5 pointer-events-none" />
              </div>
            )}

            {slicer.engineMode === 'equal' && (
              <div className="flex items-center gap-0.5 bg-[#090d0b] rounded border border-white/[0.09] p-0.5">
                {EQUAL_COUNTS.map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    onClick={() => resliceWithEngine({ equalCount: cnt })}
                    className={`px-1.5 py-0.2 rounded font-mono text-[9px] font-bold cursor-pointer transition-colors ${
                      slicer.equalCount === cnt
                        ? 'bg-[#57d99f] text-[#08130e]'
                        : 'text-[#8ea197] hover:text-white'
                    }`}
                  >
                    {cnt}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => commitSlicer({ ...slicer, zeroCrossingSnap: !slicer.zeroCrossingSnap })}
              className={`flex items-center gap-1 px-1.5 py-0.5 rounded border text-[9px] font-mono font-semibold cursor-pointer transition-colors ${
                slicer.zeroCrossingSnap
                  ? 'border-[#57d99f]/50 bg-[#57d99f]/15 text-[#57d99f]'
                  : 'border-white/[0.08] bg-black/30 text-[#7d8f86] hover:text-white'
              }`}
              title="Snap chop boundaries cleanly to zero-crossing points to prevent clicks"
            >
              <Activity className="w-2.5 h-2.5" />
              <span>Zero-X</span>
            </button>

            <button
              type="button"
              data-testid="slicer-live-tap-btn"
              onClick={handleLiveTap}
              className="flex items-center gap-1 px-2 py-0.5 rounded bg-[#38bdf8]/18 hover:bg-[#38bdf8]/30 border border-[#38bdf8]/45 text-[#7dd3fc] font-bold uppercase tracking-wider text-[9px] cursor-pointer transition-colors"
              title="Live Tap-to-Slice at playhead (shortcut: T)"
            >
              <Zap className="w-3 h-3" />
              <span>Tap (T)</span>
            </button>

            <button
              type="button"
              data-testid="slicer-subdivide-btn"
              onClick={() => {
                const nextSlices = subdivideSliceAtIndex(slicer.slices, activeSliceIndex);
                commitSlicer({ ...slicer, engineMode: 'manual', slices: nextSlices });
              }}
              className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/35 hover:bg-white/[0.1] border border-white/[0.09] text-[#cfe0d7] font-mono text-[9px] cursor-pointer transition-colors"
              title="Split selected slice cleanly in half"
            >
              <SplitSquareHorizontal className="w-3 h-3 text-[#a78bfa]" />
              <span>Split</span>
            </button>
          </div>

          {/* Key/BPM Analysis + Project Sync + Pattern Export */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <div className="flex items-center gap-1.5 bg-[#090d0b] border border-white/[0.09] rounded px-2 py-0.5 font-mono text-[9px]">
              <span className="text-[#57d99f] font-bold">{Math.round(detectedBpm)} BPM</span>
              <span className="w-px h-3 bg-white/15" />
              <span className="text-[#9be28f] font-bold">{detectedKey}</span>
              <button
                type="button"
                onClick={() => {
                  const ratioPct = Math.max(25, Math.min(200, Math.round((projectBpm / detectedBpm) * 100)));
                  const synced = updateSliceParameters(
                    slicer.slices,
                    activeSliceIndex,
                    { timeStretchPct: ratioPct },
                    true
                  );
                  commitSlicer({ ...slicer, detectedBpm: projectBpm, slices: synced });
                }}
                className="px-1.5 py-0.2 rounded bg-[#57d99f]/18 hover:bg-[#57d99f] text-[#57d99f] hover:text-[#08130e] font-semibold cursor-pointer transition-colors"
                title="Sync detected loop tempo to Project BPM"
              >
                Sync BPM
              </button>
              <button
                type="button"
                onClick={() => {
                  const semi = computeSemitonesToProjectKey(detectedKey, projectKeyRoot);
                  const shifted = updateSliceParameters(
                    slicer.slices,
                    activeSliceIndex,
                    { pitchSemitones: semi },
                    true
                  );
                  commitSlicer({ ...slicer, slices: shifted });
                }}
                className="px-1.5 py-0.2 rounded bg-[#a78bfa]/18 hover:bg-[#a78bfa] text-[#c4b5fd] hover:text-[#0b0914] font-semibold cursor-pointer transition-colors"
                title="Shift all slices cleanly to Project Key"
              >
                Shift Key
              </button>
            </div>

            <div className="flex items-center rounded border border-white/[0.09] overflow-hidden bg-[#090d0b]">
              {(['stair', 'groove'] as const).map((styleId) => (
                <button
                  key={styleId}
                  type="button"
                  onClick={() => setPatternStyle(styleId)}
                  className={`px-1.5 py-0.5 text-[8.5px] font-mono uppercase cursor-pointer transition-colors ${
                    patternStyle === styleId
                      ? 'bg-white/15 text-white font-bold'
                      : 'text-[#7e9187] hover:text-white'
                  }`}
                >
                  {styleId === 'stair' ? 'Chromatic' : 'Groove'}
                </button>
              ))}
              <button
                type="button"
                data-testid="slicer-create-midi-btn"
                onClick={() => {
                  const notes = createMidiPatternFromSlices({
                    slices: slicer.slices,
                    patternStyle,
                    stepBeats: 0.5,
                  });
                  onDropMidiPatternToTimeline(notes, `${slicer.sourceName || 'Chop'} Pattern`);
                }}
                className="flex items-center gap-1 px-2 py-0.5 bg-[#57d99f] text-[#08130e] font-bold uppercase tracking-wider hover:brightness-110 cursor-pointer"
                title="Generate MIDI slice clip directly on the timeline"
              >
                <ListMusic className="w-3 h-3" />
                <span>To MIDI</span>
              </button>
            </div>
          </div>
        </div>

        {/* Realistic PCM CanvasWaveform Slicer Deck with Ruler & Zoom */}
        <div
          className="relative bg-[#0c110f] border border-white/[0.09] rounded-md p-1.5 flex-1 min-h-[100px] flex flex-col gap-1"
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            const f = e.dataTransfer.files?.[0];
            if (f) void handleUploadLocalFileToSlicer(f);
          }}
        >
          {/* Ruler + Zoom Strip + Loop Audition */}
          <div className="flex items-center justify-between gap-2 text-[9px] font-mono px-0.5">
            <div className="flex items-center gap-2 text-[#81958b] min-w-0">
              <span className="text-[#e2ece7] font-bold shrink-0">
                {slicer.slices.length} Slices
              </span>
              <span className="hidden lg:inline truncate">
                Double-click waveform to add marker, drag handle to move, right-click to delete
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <DawSlider
                compact
                label="De-Click"
                value={slicer.microFadeMs}
                min={0}
                max={25}
                step={1}
                defaultValue={3}
                trackWidthClass="w-10"
                accentColor="#2dd4bf"
                formatValue={(v) => `${Math.round(v)}ms`}
                onChange={(v) => commitSlicer({ ...slicer, microFadeMs: Math.round(v) })}
              />

              {/* Waveform Zoom Controls */}
              <div className="flex items-center gap-1 bg-black/35 border border-white/[0.08] rounded px-1.5 py-0.5">
                <button
                  type="button"
                  onClick={() => applySlicerZoom(zoomLevel / 1.5, 0.5)}
                  aria-label="Zoom out slicer waveform"
                  className="text-[#8ea197] hover:text-white cursor-pointer"
                >
                  <ZoomOut className="w-3 h-3" />
                </button>
                <DawSlider
                  testId="slicer-zoom-slider"
                  ariaLabel="Slicer Waveform Zoom"
                  value={zoomLevel}
                  min={1}
                  max={64}
                  step={0.1}
                  defaultValue={1}
                  logarithmic
                  trackWidthClass="w-14"
                  formatValue={formatSlicerZoom}
                  onChange={(v) => applySlicerZoom(v, 0.5)}
                />
                <button
                  type="button"
                  onClick={() => applySlicerZoom(zoomLevel * 1.5, 0.5)}
                  aria-label="Zoom in slicer waveform"
                  className="text-[#8ea197] hover:text-white cursor-pointer"
                >
                  <ZoomIn className="w-3 h-3" />
                </button>
                {zoomLevel > 1.05 && (
                  <button
                    type="button"
                    onClick={() => {
                      setZoomLevel(1);
                      setViewStart(0);
                    }}
                    className="px-1 rounded bg-white/[0.07] hover:bg-white/[0.15] text-[8px] text-[#cfe0d7] cursor-pointer"
                  >
                    Fit
                  </button>
                )}
              </div>

              <button
                type="button"
                data-testid="slicer-hover-preview-toggle"
                aria-pressed={hoverPreviewEnabled}
                onClick={() => setHoverPreviewEnabled((v) => !v)}
                className={`flex items-center gap-1 px-1.5 py-0.5 rounded border text-[8.5px] font-mono cursor-pointer transition-colors ${
                  hoverPreviewEnabled
                    ? 'bg-[#57d99f]/15 border-[#57d99f]/45 text-[#57d99f]'
                    : 'bg-black/35 border-white/[0.08] text-[#7e9187] hover:text-white'
                }`}
                title="Lightly preview sample slices on hover before committing"
              >
                <Headphones className="w-2.5 h-2.5" />
                <span>Hover</span>
              </button>

              <button
                type="button"
                data-testid="slicer-audition-loop-btn"
                onClick={() => void toggleLoopAudition()}
                className={`flex items-center gap-1 px-2 py-0.5 rounded border text-[9px] font-bold cursor-pointer transition-colors ${
                  isLoopAuditioning
                    ? 'bg-[#57d99f] border-[#7ef0be] text-[#08130e]'
                    : 'bg-black/35 border-white/[0.1] text-[#c8d8d0] hover:text-white hover:border-[#57d99f]/50'
                }`}
              >
                {isLoopAuditioning ? <Square className="w-2.5 h-2.5 fill-current" /> : <Play className="w-2.5 h-2.5 fill-current" />}
                <span>{isLoopAuditioning ? 'Stop Loop' : 'Play Loop'}</span>
              </button>
            </div>
          </div>

          {/* Time Ruler */}
          <div className="h-4 relative bg-[#080b0a] border-t border-x border-white/[0.08] rounded-t overflow-hidden select-none">
            {rulerTicks.map((tick, idx) => (
              <div
                key={`${tick.timeSec.toFixed(5)}-${idx}`}
                className="absolute top-0 bottom-0 flex flex-col justify-between pointer-events-none"
                style={{ left: `${tick.posNorm * 100}%` }}
              >
                <span
                  className={`text-[7.5px] font-mono text-[#7c9085] leading-none pt-0.5 whitespace-nowrap ${
                    tick.posNorm > 0.88 ? '-translate-x-full pr-1' : 'pl-1'
                  }`}
                >
                  {tick.label}
                </span>
                <div className={`w-px ${tick.isMajor ? 'h-1.5 bg-[#57d99f]/55' : 'h-1 bg-white/15'}`} />
              </div>
            ))}
          </div>

          {/* Realistic Continuous PCM CanvasWaveform Viewport */}
          <div
            ref={waveRef}
            data-testid="slicer-waveform-canvas"
            onDoubleClick={(e) => {
              if (draggingMarkerIdx !== null) return;
              const rect = e.currentTarget.getBoundingClientRect();
              if (rect.width <= 0) return;
              const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              let norm = viewFractionToSliceNorm(frac, clampedViewStart, viewEnd);
              norm = Math.max(0.005, Math.min(0.992, norm));
              norm = snapNormIfEnabled(norm, 96);
              const nextSlices = addSliceMarker(slicer.slices, norm);
              commitSlicer({ ...slicer, engineMode: 'manual', slices: nextSlices });
              const hit = nextSlices.findIndex((s) => Math.abs(s.startNorm - norm) < 0.01);
              if (hit >= 0) onSelectPad(hit);
            }}
            className="relative flex-1 min-h-[70px] w-full rounded-b bg-[#070a09] border border-white/[0.1] overflow-hidden cursor-crosshair select-none"
          >
            {/* True DAW PCM CanvasWaveform */}
            <div className="absolute inset-0 pointer-events-none">
              <CanvasWaveform
                bufferId={slicer.sourceBufferId}
                drumPad={fallbackPad}
                peaks={peaks}
                viewStart={clampedViewStart}
                viewEnd={viewEnd}
                color="#57d99f"
                reverse={Boolean(currentSlice?.reverse && slicer.editAllSlices)}
                gainScale={currentSlice?.normalizeGain ?? 1}
                gridLines={16}
              />
            </div>

            {/* Translucent Slice Region Bands (Projected into [clampedViewStart..viewEnd]) */}
            {slicer.slices.map((sl, idx) => {
              const leftPct = sliceNormToViewPct(sl.startNorm, clampedViewStart, viewEnd);
              const rightPct = sliceNormToViewPct(sl.endNorm, clampedViewStart, viewEnd);
              if (rightPct < 0 || leftPct > 100) return null;
              const visLeft = Math.max(0, leftPct);
              const visWidth = Math.max(0.4, Math.min(100, rightPct) - visLeft);
              const col = SLICE_COLORS[idx % SLICE_COLORS.length];
              const isSel = idx === activeSliceIndex;
              const isPlayingHere = playingSliceIdx === idx;
              const sliceDurationSec = Math.max(0.05, (sl.endNorm - sl.startNorm) * Math.max(0.2, durSec));
              const atkPct = Math.min(45, (sl.attack / sliceDurationSec) * 100);
              const relPct = Math.min(45, (sl.release / sliceDurationSec) * 100);

              const isHoveredSlice = hoveredSliceIdx === idx && !isSel;
              return (
                <div
                  key={sl.id}
                  data-testid={`slicer-slice-band-${idx}`}
                  onMouseEnter={() => triggerHoverSlicePreview(idx, sl, durSec)}
                  onMouseLeave={() => {
                    setHoveredSliceIdx((prev) => (prev === idx ? null : prev));
                    stopHoverSliceAudio();
                  }}
                  onMouseDown={(ev) => {
                    if (ev.button === 0 && !ev.altKey) {
                      onSelectPad(idx);
                      const pad = track.drumPads?.[idx];
                      if (pad) onTriggerPad(pad);
                    }
                  }}
                  onMouseUp={() => {
                    const pad = track.drumPads?.[idx];
                    if (pad && sl.triggerBehavior === 'gate' && onReleasePad) onReleasePad(pad);
                  }}
                  style={{
                    left: `${visLeft}%`,
                    width: `${visWidth}%`,
                    backgroundColor: isPlayingHere
                      ? `${col}30`
                      : isSel
                      ? `${col}22`
                      : isHoveredSlice
                      ? `${col}1d`
                      : `${col}09`,
                    borderTop: isSel
                      ? `2px solid ${col}`
                      : isHoveredSlice
                      ? `2px dashed ${col}`
                      : '2px solid transparent',
                  }}
                  className="absolute inset-y-0 transition-colors overflow-hidden"
                >
                  {hoveredSliceIdx === idx && (
                    <div
                      data-testid="slicer-slice-hover-ghost"
                      className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-black/75 border border-dashed text-[7.5px] font-mono text-white whitespace-nowrap pointer-events-none z-20"
                      style={{ borderColor: col }}
                    >
                      Ghost #{idx + 1} · {Math.round(sliceDurationSec * 1000)}ms
                    </div>
                  )}
                  {isSel && (atkPct > 0.6 || relPct > 0.6) && (
                    <svg
                      className="absolute inset-0 w-full h-full pointer-events-none"
                      viewBox="0 0 100 100"
                      preserveAspectRatio="none"
                    >
                      {atkPct > 0.6 && (
                        <polygon
                          points={`0,0 ${atkPct},0 0,100`}
                          fill="rgba(5,9,7,0.48)"
                        />
                      )}
                      {relPct > 0.6 && (
                        <polygon
                          points={`${100 - relPct},0 100,0 100,100`}
                          fill="rgba(5,9,7,0.48)"
                        />
                      )}
                    </svg>
                  )}
                  {idx === 0 && (
                    <span
                      style={{ color: isSel ? '#08130e' : col, backgroundColor: isSel ? col : 'rgba(7,10,9,0.78)' }}
                      className="absolute top-0 left-0 px-1 rounded-br-[3px] font-mono text-[7px] font-bold pointer-events-none leading-tight shadow"
                    >
                      1
                    </span>
                  )}
                </div>
              );
            })}

            {/* Draggable Slice Boundary Markers */}
            {slicer.slices.map((sl, idx) => {
              if (idx === 0) return null;
              const markerPct = sliceNormToViewPct(sl.startNorm, clampedViewStart, viewEnd);
              if (markerPct < -1 || markerPct > 101) return null;
              const col = SLICE_COLORS[idx % SLICE_COLORS.length];
              return (
                <div
                  key={`m_${sl.id}`}
                  style={{ left: `${markerPct}%`, backgroundColor: col }}
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    if (e.button === 0 && !e.altKey) {
                      setDraggingMarkerIdx(idx);
                      onSelectPad(idx);
                    } else if (e.button === 0 && e.altKey) {
                      const nextSlices = removeSliceMarkerAtIndex(slicer.slices, idx);
                      commitSlicer({ ...slicer, engineMode: 'manual', slices: nextSlices });
                    }
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const nextSlices = removeSliceMarkerAtIndex(slicer.slices, idx);
                    commitSlicer({ ...slicer, engineMode: 'manual', slices: nextSlices });
                  }}
                  className="absolute inset-y-0 w-[1.5px] cursor-ew-resize z-10"
                  title={`Slice ${idx + 1} boundary (Drag to adjust, Right-click or Alt+Click to delete)`}
                >
                  <div
                    style={{ backgroundColor: col }}
                    className="w-3 h-3 -ml-[5px] rounded-b-[3px] text-[7px] font-mono font-bold text-[#07110d] flex items-center justify-center shadow"
                  >
                    {idx + 1}
                  </div>
                </div>
              );
            })}

            {/* Live Audition Playhead */}
            {isLoopAuditioning && (() => {
              const phPct = sliceNormToViewPct(auditionProgress, clampedViewStart, viewEnd);
              if (phPct < 0 || phPct > 100) return null;
              return (
                <div
                  style={{ left: `${phPct}%` }}
                  className="absolute inset-y-0 w-[1.5px] bg-white shadow-[0_0_8px_#57d99f] pointer-events-none z-20"
                />
              );
            })()}
          </div>

          {/* Horizontal Pan Bar when zoomed */}
          {zoomLevel > 1.05 && (
            <div className="flex items-center gap-2 px-1 pt-0.5 text-[8.5px] font-mono text-[#7c9085]">
              <span>Pan</span>
              <div className="flex-1">
                <DawSlider
                  ariaLabel="Slicer Horizontal Pan"
                  value={clampedViewStart / Math.max(0.0001, 1 - viewSpan)}
                  min={0}
                  max={1}
                  step={0.002}
                  defaultValue={0}
                  trackWidthClass="w-full"
                  onChange={(frac) => setViewStart(frac * Math.max(0, 1 - viewSpan))}
                />
              </div>
              <span className="tabular-nums">
                {Math.round(clampedViewStart * durSec * 1000)}ms - {Math.round(viewEnd * durSec * 1000)}ms
              </span>
            </div>
          )}
        </div>

        {/* Per-Slice Sculpting + Sibling Sync + Trigger / Filter / ADSR Bay */}
        {currentSlice && (
          <div className="bg-[#121815] border border-white/[0.08] rounded-md p-1.5 flex flex-col gap-1.5 shrink-0">
            <div className="flex flex-wrap items-center justify-between gap-1 border-b border-white/[0.08] pb-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  data-testid="slicer-audition-slice-btn"
                  onClick={() => {
                    const pad = track.drumPads?.[activeSliceIndex];
                    if (pad) onTriggerPad(pad);
                  }}
                  className="flex items-center gap-1 px-2 py-0.5 rounded bg-[#57d99f]/18 hover:bg-[#57d99f] text-[#57d99f] hover:text-[#08130e] border border-[#57d99f]/40 font-mono font-bold cursor-pointer transition-colors"
                  title="Audition selected slice pad"
                >
                  <Play className="w-2.5 h-2.5 fill-current" />
                  <span>Slice {activeSliceIndex + 1}/{slicer.slices.length}</span>
                </button>

                {/* Sibling Sync Toggle */}
                <button
                  type="button"
                  data-testid="slicer-edit-all-toggle"
                  onClick={() => commitSlicer({ ...slicer, editAllSlices: !slicer.editAllSlices })}
                  className={`flex items-center gap-1 px-2 py-0.5 rounded border font-bold uppercase tracking-wider text-[9px] cursor-pointer transition-colors ${
                    slicer.editAllSlices
                      ? 'bg-[#57d99f]/20 border-[#57d99f] text-[#57d99f]'
                      : 'bg-black/35 border-white/[0.09] text-[#8ea197] hover:text-white'
                  }`}
                  title="Toggle Edit All Slices (Sibling Sync) vs Single Slice sculpting"
                >
                  <Layers className="w-3 h-3" />
                  <span>{slicer.editAllSlices ? 'Edit All Slices' : 'Single Slice'}</span>
                </button>

                {/* Trigger Behavior Segmented Control */}
                <div className="flex items-center rounded border border-white/[0.09] overflow-hidden bg-[#090d0b]">
                  {(['trigger', 'gate', 'thru'] as SlicerTriggerBehavior[]).map((tb) => (
                    <button
                      key={tb}
                      type="button"
                      onClick={() => updateCurrentSlice({ triggerBehavior: tb })}
                      className={`px-1.5 py-0.5 uppercase font-mono font-semibold text-[8.5px] cursor-pointer ${
                        currentSlice.triggerBehavior === tb
                          ? 'bg-[#57d99f] text-[#08130e] font-bold'
                          : 'text-[#84988e] hover:text-white'
                      }`}
                    >
                      {tb}
                    </button>
                  ))}
                </div>

                {/* Polyphony & Choke Group */}
                <button
                  type="button"
                  onClick={() =>
                    updateCurrentSlice({
                      polyMode: currentSlice.polyMode === 'mono' ? 'poly' : 'mono',
                    })
                  }
                  className="px-1.5 py-0.5 rounded border border-white/[0.09] bg-[#090d0b] text-[#e6ece9] uppercase font-mono text-[8.5px] cursor-pointer hover:border-[#57d99f]/45"
                >
                  {currentSlice.polyMode}
                </button>

                <div className="relative flex items-center gap-1 bg-[#090d0b] border border-white/[0.09] rounded px-1.5 py-0.5 text-[8.5px] font-mono text-[#8ea197]">
                  <span>Choke</span>
                  <select
                    aria-label="Slice choke group"
                    value={currentSlice.chokeGroup}
                    onChange={(e) => updateCurrentSlice({ chokeGroup: e.target.value as SlicerChokeGroup })}
                    className="appearance-none bg-transparent pr-3.5 text-[#57d99f] font-bold focus:outline-none cursor-pointer"
                  >
                    {CHOKE_GROUPS.map((g) => (
                      <option key={g || 'none'} value={g} className="bg-[#111714]">
                        {g || 'Off'}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-2.5 h-2.5 text-[#7c9085] absolute right-1 pointer-events-none" />
                </div>
              </div>

              {/* Single-Slice Quick Utilities (Zero Amber) */}
              <div className="flex items-center gap-1 flex-wrap">
                <button
                  type="button"
                  onClick={() => updateCurrentSlice({ normalizeGain: 1.35 })}
                  className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/35 hover:bg-white/[0.1] border border-white/[0.09] text-[#dce7e1] cursor-pointer"
                  title="Normalize slice gain"
                >
                  <Sparkles className="w-2.5 h-2.5 text-[#57d99f]" />
                  <span>Norm</span>
                </button>
                <button
                  type="button"
                  onClick={() => updateCurrentSlice({ reverse: !currentSlice.reverse })}
                  className={`flex items-center gap-1 px-1.5 py-0.5 rounded border cursor-pointer transition-colors ${
                    currentSlice.reverse
                      ? 'bg-[#38bdf8]/22 border-[#38bdf8] text-[#7dd3fc] font-bold'
                      : 'bg-black/35 border-white/[0.09] text-[#dce7e1] hover:bg-white/[0.1]'
                  }`}
                  title="Reverse slice playback"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                  <span>Rev</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const nextSlices = duplicateSliceToNextPad(slicer.slices, activeSliceIndex);
                    commitSlicer({ ...slicer, engineMode: 'manual', slices: nextSlices });
                  }}
                  className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/35 hover:bg-white/[0.1] border border-white/[0.09] text-[#dce7e1] cursor-pointer"
                  title="Duplicate slice cleanly onto next pad"
                >
                  <CopyPlus className="w-2.5 h-2.5 text-[#9be28f]" />
                  <span>Dup</span>
                </button>
                {activeSliceIndex > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const nextSlices = removeSliceMarkerAtIndex(slicer.slices, activeSliceIndex);
                      commitSlicer({ ...slicer, engineMode: 'manual', slices: nextSlices });
                      onSelectPad(Math.max(0, activeSliceIndex - 1));
                    }}
                    className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500/15 hover:bg-rose-500/30 border border-rose-400/40 text-rose-300 cursor-pointer"
                    title="Delete current slice marker"
                  >
                    <Trash2 className="w-2.5 h-2.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Pitch, Stretch, Filter & ADSR Knobs Grid */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 px-1">
              <div className="flex items-center gap-2.5">
                <RotaryKnob
                  label="Pitch"
                  value={currentSlice.pitchSemitones}
                  min={-24}
                  max={24}
                  step={1}
                  defaultValue={0}
                  size={22}
                  color="#57d99f"
                  formatValue={(v) => `${v > 0 ? '+' : ''}${Math.round(v)}st`}
                  onChange={(v) => updateCurrentSlice({ pitchSemitones: Math.round(v) })}
                />
                <RotaryKnob
                  label="Fine"
                  value={currentSlice.fineTuneCents}
                  min={-100}
                  max={100}
                  step={1}
                  defaultValue={0}
                  size={22}
                  color="#57d99f"
                  formatValue={(v) => `${v > 0 ? '+' : ''}${Math.round(v)}c`}
                  onChange={(v) => updateCurrentSlice({ fineTuneCents: Math.round(v) })}
                />
                <RotaryKnob
                  label="Stretch"
                  value={currentSlice.timeStretchPct}
                  min={25}
                  max={200}
                  step={1}
                  defaultValue={100}
                  size={22}
                  color="#38bdf8"
                  formatValue={(v) => `${Math.round(v)}%`}
                  onChange={(v) => updateCurrentSlice({ timeStretchPct: Math.round(v) })}
                />
                <RotaryKnob
                  label="Pan"
                  value={currentSlice.pan}
                  min={-1}
                  max={1}
                  step={0.02}
                  defaultValue={0}
                  size={22}
                  color="#2dd4bf"
                  formatValue={(v) => (Math.abs(v) < 0.03 ? 'C' : v < 0 ? `${Math.round(-v * 50)}L` : `${Math.round(v * 50)}R`)}
                  onChange={(v) => updateCurrentSlice({ pan: v })}
                />
                <RotaryKnob
                  label="Drive"
                  value={currentSlice.drive}
                  min={0}
                  max={1}
                  step={0.01}
                  defaultValue={0}
                  size={22}
                  color="#f472b6"
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  onChange={(v) => updateCurrentSlice({ drive: v })}
                />
              </div>

              {/* Filter Segmented Selector + Cutoff/Reso + ADSR */}
              <div className="flex items-center gap-2.5 border-l border-white/[0.08] pl-2.5">
                <div className="flex flex-col gap-0.5">
                  <span className="text-[8px] font-bold text-[#7c9085] uppercase">Filter</span>
                  <div className="flex rounded border border-white/[0.09] overflow-hidden bg-[#090d0b]">
                    {([
                      { id: 'lowpass', label: 'LP' },
                      { id: 'highpass', label: 'HP' },
                      { id: 'bandpass', label: 'BP' },
                    ] as Array<{ id: SlicerFilterType; label: string }>).map((ft) => (
                      <button
                        key={ft.id}
                        type="button"
                        onClick={() => updateCurrentSlice({ filterType: ft.id })}
                        className={`px-1.5 py-0.5 text-[8px] font-mono font-bold cursor-pointer ${
                          currentSlice.filterType === ft.id
                            ? 'bg-[#a78bfa] text-[#090714]'
                            : 'text-[#84988e] hover:text-white'
                        }`}
                      >
                        {ft.label}
                      </button>
                    ))}
                  </div>
                </div>
                <RotaryKnob
                  label="Cutoff"
                  value={currentSlice.filterCutoff}
                  min={60}
                  max={18000}
                  step={20}
                  defaultValue={18000}
                  size={22}
                  color="#a78bfa"
                  formatValue={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}`)}
                  onChange={(v) => updateCurrentSlice({ filterCutoff: v })}
                />
                <RotaryKnob
                  label="Reso"
                  value={currentSlice.filterResonance}
                  min={0.5}
                  max={12}
                  step={0.1}
                  defaultValue={0.8}
                  size={22}
                  color="#a78bfa"
                  formatValue={(v) => v.toFixed(1)}
                  onChange={(v) => updateCurrentSlice({ filterResonance: v })}
                />
                <RotaryKnob
                  label="Atk"
                  value={currentSlice.attack}
                  min={0.001}
                  max={1.2}
                  step={0.005}
                  defaultValue={0.003}
                  size={24}
                  color="#9be28f"
                  formatValue={(v) => `${Math.round(v * 1000)}ms`}
                  onChange={(v) => updateCurrentSlice({ attack: v })}
                />
                <RotaryKnob
                  label="Dec"
                  value={currentSlice.decay}
                  min={0.02}
                  max={2.5}
                  step={0.02}
                  defaultValue={0.35}
                  size={24}
                  color="#9be28f"
                  formatValue={(v) => `${v.toFixed(2)}s`}
                  onChange={(v) => updateCurrentSlice({ decay: v })}
                />
                <RotaryKnob
                  label="Sus"
                  value={currentSlice.sustain}
                  min={0}
                  max={1}
                  step={0.02}
                  defaultValue={1}
                  size={24}
                  color="#9be28f"
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  onChange={(v) => updateCurrentSlice({ sustain: v })}
                />
                <RotaryKnob
                  label="Rel"
                  value={currentSlice.release}
                  min={0.005}
                  max={2.0}
                  step={0.01}
                  defaultValue={0.04}
                  size={24}
                  color="#9be28f"
                  formatValue={(v) => `${Math.round(v * 1000)}ms`}
                  onChange={(v) => updateCurrentSlice({ release: v })}
                />
              </div>

              {/* Exact Trim Range Readout */}
              <div className="flex items-center gap-2 border-l border-white/[0.08] pl-2.5 text-[9px] text-[#84988e] font-mono tabular-nums">
                <div className="flex flex-col gap-0.5">
                  <span className="flex items-center gap-1 uppercase text-[8px] font-bold text-[#6f8379]">
                    <AudioWaveform className="w-2.5 h-2.5 text-[#57d99f]" /> Region Bounds
                  </span>
                  <span className="text-[#dce7e1]">
                    {Math.round(currentSlice.startNorm * durSec * 1000)}ms to {Math.round(currentSlice.endNorm * durSec * 1000)}ms
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
