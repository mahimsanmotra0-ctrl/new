/**
 * AbleMini Pi Audio OS - Simpler
 * Features:
 * - Detailed multi-channel PCM waveform with 1x–64x smooth Zoom Slider & vertical hold-drag zooming
 * - Dynamic millisecond/second timeline ruler that updates ticks continuously as you zoom & pan
 * - Click anywhere on the Simpler timeline ruler or waveform to audition from that exact point
 * - Drag START/END flags or sweep across the waveform to select a portion; selected portion plays
 *   directly in Audition and chromatically in Piano Roll without needing to crop
 * - Working Reverse buffer action + Upload any audio file + Save & load your own Custom Presets
 */

import React, { useRef, useState, useEffect, useCallback } from 'react';
import {
  RotateCcw,
  Play,
  Square,
  Upload,
  Music,
  ArrowRight,
  Bookmark,
  Trash2,
  Check,
  X,
  FolderOpen,
} from 'lucide-react';
import { AudioClipData, Track, UniversalMacroKnob } from '../types/daw';
import { AudioEngine } from '../audio/AudioEngine';
import { CanvasWaveform } from './CanvasWaveform';
import { ClipEnvelopesDrawer, useClipEnvelopeDrawerState } from './ClipEnvelopesDrawer';
import {
  CustomSamplerPreset,
  getCustomSamplerPresets,
  saveCustomSamplerPreset,
  deleteCustomSamplerPreset,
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
import { deriveTrackVisualTokens } from '../utils/trackAppearance';
import { buildAudioClipUpdates, getTrackAudioClips } from '../utils/timelineClips';
import { WaveformFadeOverlay } from './WaveformFadeOverlay';
import {
  clampNormalizedFades,
  dbToGainLinear,
  formatGainDbLabel,
  gainLinearToDb,
} from '../utils/waveformFades';
import { detectBpmFromPcmChannels } from '../utils/bpmDetector';
import {
  computeSemitonesToProjectKey,
  estimateMusicalKeyLabel,
} from '../utils/drumSlicer';
import { publishCompactHud } from '../utils/workspaceManager';

interface SimplerDeckProps {
  selectedTrack: Track;
  selectedClipId?: string | null;
  universalKnobs?: UniversalMacroKnob[];
  clipDurationBeats?: number;
  bpm?: number;
  projectKeyRoot?: number;
  onSyncProjectBpm?: (bpm: number) => void;
  onUpdateTrack: (trackId: string, updates: Partial<Track>) => void;
  onOpenPianoRoll?: () => void;
}

const MIN_ZOOM = 1;

function formatZoomReadout(z: number): string {
  if (z >= 1000) return `${(z / 1000).toFixed(1)}kx`;
  if (z >= 10) return `${Math.round(z)}x`;
  return `${z.toFixed(1)}x`;
}

export const SimplerDeck: React.FC<SimplerDeckProps> = ({
  selectedTrack,
  selectedClipId,
  universalKnobs,
  clipDurationBeats: clipDurationBeatsProp,
  bpm = 128,
  projectKeyRoot = 0,
  onSyncProjectBpm,
  onUpdateTrack,
  onOpenPianoRoll,
}) => {
  const waveformRef = useRef<HTMLDivElement | null>(null);
  const rulerRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isPlayingAudition, setIsPlayingAudition] = useState<boolean>(false);
  const [auditionPlayheadNorm, setAuditionPlayheadNorm] = useState<number | null>(null);
  const auditionAnimRef = useRef<number | null>(null);
  const [isDropHover, setIsDropHover] = useState<boolean>(false);
  const [hoverWaveformNorm, setHoverWaveformNorm] = useState<number | null>(null);

  // Smooth zoom [1..64] and normalized horizontal window [viewStart .. viewStart + 1/zoomLevel]
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [viewStart, setViewStart] = useState<number>(0);

  // Preset saving & loading modal states (custom user presets only)
  const [isSaveModalOpen, setIsSaveModalOpen] = useState<boolean>(false);
  const [isPresetsOpen, setIsPresetsOpen] = useState<boolean>(false);
  const [presetNameInput, setPresetNameInput] = useState<string>('');
  const [customPresets, setCustomPresets] = useState<CustomSamplerPreset[]>(() =>
    getCustomSamplerPresets()
  );
  const [saveSuccessNotice, setSaveSuccessNotice] = useState<string | null>(null);

  // Trim flag drag state ('start' | 'end' | null)
  const [draggingHandle, setDraggingHandle] = useState<'start' | 'end' | null>(null);

  // Waveform body click-to-play OR drag-to-select portion state
  const [waveformDrag, setWaveformDrag] = useState<{
    startX: number;
    anchorNorm: number;
    hasDragged: boolean;
  } | null>(null);

  // Ruler click-to-play OR vertical hold-drag zoom + horizontal hold-drag slide/pan
  const [rulerDrag, setRulerDrag] = useState<{
    startX: number;
    startY: number;
    startZoom: number;
    startViewStart: number;
    anchorFraction: number;
    rulerWidth: number;
    clickNorm: number;
    hasDragged: boolean;
  } | null>(null);

  const audioEngine = AudioEngine.getInstance();

  const isAudioClipTrack = selectedTrack.type === 'audio';
  const trackAudioClips = getTrackAudioClips(selectedTrack);
  const primaryAudioClip =
    (selectedClipId ? trackAudioClips.find((c) => c.id === selectedClipId) : undefined) ||
    trackAudioClips[0] ||
    selectedTrack.audioClip;
  const resolvedClipDurationBeats = Math.max(
    1,
    clipDurationBeatsProp || primaryAudioClip?.durationBeats || selectedTrack.clipDurationBeats || 4
  );

  const updateAudioSettingsSynced = useCallback(
    (trackPatch: Partial<Track>, clipPatch?: Partial<AudioClipData>) => {
      if (clipPatch && primaryAudioClip) {
        const nextClips = (trackAudioClips.length > 0 ? trackAudioClips : [primaryAudioClip]).map((c) =>
          c.id === primaryAudioClip.id ? { ...c, ...clipPatch } : c
        );
        onUpdateTrack(selectedTrack.id, {
          ...trackPatch,
          ...buildAudioClipUpdates(nextClips),
        });
      } else {
        onUpdateTrack(selectedTrack.id, trackPatch);
      }
    },
    [onUpdateTrack, primaryAudioClip, selectedTrack.id, trackAudioClips]
  );

  const currentPitchSemitones = Math.round(
    primaryAudioClip?.pitchSemitones ??
      selectedTrack.samplePitchSemitones ??
      selectedTrack.fx?.pitchSemitones ??
      0
  );
  const currentFineTuneCents = Math.round(primaryAudioClip?.fineTuneCents ?? 0);
  const isWarpToBpmEnabled = Boolean(primaryAudioClip?.warpToProjectBpm);

  // Audio Clip Envelopes & Relative Modulation Drawer State
  const [isAudioEnvelopeExpanded, setIsAudioEnvelopeExpanded] = useState<boolean>(
    Boolean(selectedTrack.clipEnvelopeState?.isExpanded)
  );
  const [audioEnvelopeHeightPx, setAudioEnvelopeHeightPx] = useState<number>(116);
  const [isResizingAudioEnv, setIsResizingAudioEnv] = useState<boolean>(false);
  const audioEnvResizeStartY = useRef<number>(0);
  const audioEnvStartH = useRef<number>(116);

  const { clipEnvelopes, editorState, setClipEnvelopes, setEditorState } =
    useClipEnvelopeDrawerState({
      track: selectedTrack,
      onUpdateTrack,
      clipDurationBeats: resolvedClipDurationBeats,
    });

  useEffect(() => {
    if (!isResizingAudioEnv) return;
    const onMove = (e: MouseEvent) => {
      const deltaY = audioEnvResizeStartY.current - e.clientY;
      setAudioEnvelopeHeightPx(Math.max(92, Math.min(220, Math.round(audioEnvStartH.current + deltaY))));
    };
    const onUp = () => setIsResizingAudioEnv(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [isResizingAudioEnv]);

  const bufferId = selectedTrack.sampleBufferId || primaryAudioClip?.bufferId || 'default_sampler';
  const isReversed = Boolean(selectedTrack.sampleReverse ?? primaryAudioClip?.reverse);
  const durationSec = Math.max(0.05, selectedTrack.sampleDurationSeconds ?? 1.6);
  const pcmInfo = audioEngine.getWaveformChannels(bufferId, undefined, isReversed);
  const totalSamples = pcmInfo?.channels[0]?.length || Math.round(durationSec * 44100);
  const freeTrim = clampFreeTrimRange({
    start: selectedTrack.sampleTrimStart ?? primaryAudioClip?.trimStart ?? 0,
    end: selectedTrack.sampleTrimEnd ?? primaryAudioClip?.trimEnd ?? 1,
    changedEdge: 'range',
    totalSamples,
  });
  const trimStart = freeTrim.trimStart;
  const trimEnd = freeTrim.trimEnd;
  // Allow zooming all the way down to ~8 PCM samples across the screen (flattest possible sample curve)
  const maxZoom = Math.max(4096, Math.ceil(totalSamples / 8));
  const peaks = selectedTrack.samplePeaks || primaryAudioClip?.peaks || [
    0.85, 0.72, 0.65, 0.58, 0.52, 0.46, 0.41, 0.36, 0.32, 0.28, 0.24, 0.21, 0.18, 0.15,
    0.13, 0.11, 0.09, 0.08, 0.07, 0.06, 0.05, 0.04, 0.04, 0.03, 0.03, 0.02, 0.02, 0.01,
  ];

  const viewSpan = Math.min(1, 1 / Math.max(MIN_ZOOM, zoomLevel));
  const clampedViewStart = Math.max(0, Math.min(1 - viewSpan, viewStart));
  const viewEnd = Math.min(1, clampedViewStart + viewSpan);

  const sampleName = selectedTrack.sampleFileName || primaryAudioClip?.name || 'Audio Clip Waveform';
  const sampleGain = Math.max(0, Math.min(1.5, selectedTrack.sampleGain ?? 1.0));
  const sampleFadeInNorm = Math.max(0, Math.min(0.95, selectedTrack.sampleFadeInNorm ?? 0));
  const sampleFadeOutNorm = Math.max(0, Math.min(0.95, selectedTrack.sampleFadeOutNorm ?? 0));
  const sampleFadeInCurve = selectedTrack.sampleFadeInCurve || 'scurve';
  const sampleFadeOutCurve = selectedTrack.sampleFadeOutCurve || 'scurve';

  const detectedSampleBpm = React.useMemo(() => {
    if (selectedTrack.sampleDetectedBpm && selectedTrack.sampleDetectedBpm > 0) {
      return Math.round(selectedTrack.sampleDetectedBpm);
    }
    if (primaryAudioClip?.detectedBpm && primaryAudioClip.detectedBpm > 0) {
      return Math.round(primaryAudioClip.detectedBpm);
    }
    if (pcmInfo && pcmInfo.channels.length > 0) {
      const res = detectBpmFromPcmChannels(pcmInfo.channels, pcmInfo.sampleRate || 44100);
      if (res.bpm > 0) return Math.round(res.bpm);
    }
    return Math.round(bpm || 128);
  }, [selectedTrack.sampleDetectedBpm, primaryAudioClip?.detectedBpm, pcmInfo, sampleName, bpm]);

  const detectedSampleKey = React.useMemo(
    () =>
      selectedTrack.sampleDetectedKey ||
      primaryAudioClip?.detectedKey ||
      estimateMusicalKeyLabel(peaks, sampleName),
    [selectedTrack.sampleDetectedKey, primaryAudioClip?.detectedKey, peaks, sampleName]
  );

  const startMsRaw = trimStart * durationSec * 1000;
  const endMsRaw = trimEnd * durationSec * 1000;
  const startMs = Math.round(startMsRaw * 10) / 10;
  const endMs = Math.round(endMsRaw * 10) / 10;
  const trimmedDurationMs = Math.max(0.1, Math.round((endMsRaw - startMsRaw) * 10) / 10);
  const trimmedDurationSec = ((endMsRaw - startMsRaw) / 1000).toFixed(3);
  const fadeInMs = Math.round(sampleFadeInNorm * trimmedDurationMs);
  const fadeOutMs = Math.round(sampleFadeOutNorm * trimmedDurationMs);

  const refreshCustomPresets = () => {
    setCustomPresets(getCustomSamplerPresets());
  };

  // Stop audition animation cleanly on unmount
  useEffect(() => {
    return () => {
      if (auditionAnimRef.current !== null) {
        cancelAnimationFrame(auditionAnimRef.current);
      }
      audioEngine.stopSampleAudition();
    };
  }, [audioEngine]);

  const rulerRafRef = useRef<number | null>(null);
  const wheelRafRef = useRef<number | null>(null);
  const wheelPendingRef = useRef<{ factor: number; frac: number; panDeltaNorm: number } | null>(null);
  const liveZoomRef = useRef({ zoomLevel: 1, viewStart: 0, viewSpan: 1, maxZoom: 4096 });
  liveZoomRef.current = { zoomLevel, viewStart: clampedViewStart, viewSpan, maxZoom };

  // Apply new zoom level while keeping focal fraction centered
  const applyZoom = useCallback(
    (nextZoomRaw: number, anchorFractionInView: number = 0.5) => {
      const cur = liveZoomRef.current;
      const nextZoom = Math.max(MIN_ZOOM, Math.min(cur.maxZoom, nextZoomRaw));
      const next = computeZoomViewport({
        currentViewStart: cur.viewStart,
        currentViewSpan: cur.viewSpan,
        nextZoom,
        anchorFractionInView,
        maxZoom: cur.maxZoom,
      });
      liveZoomRef.current.zoomLevel = nextZoom;
      liveZoomRef.current.viewStart = next.viewStart;
      liveZoomRef.current.viewSpan = next.viewSpan;
      setZoomLevel(nextZoom);
      setViewStart(next.viewStart);
    },
    []
  );

  // Non-passive rAF-coalesced Ctrl/Cmd+Wheel cursor-anchored zoom & smooth horizontal waveform pan
  useEffect(() => {
    const el = waveformRef.current;
    if (!el) return;

    const flushWheel = () => {
      wheelRafRef.current = null;
      const pending = wheelPendingRef.current;
      wheelPendingRef.current = null;
      if (!pending) return;
      if (Math.abs(pending.factor - 1) > 1e-6) {
        applyZoom(liveZoomRef.current.zoomLevel * pending.factor, pending.frac);
      } else if (Math.abs(pending.panDeltaNorm) > 1e-9) {
        const cur = liveZoomRef.current;
        setViewStart((prev) =>
          Math.max(0, Math.min(Math.max(0, 1 - cur.viewSpan), prev + pending.panDeltaNorm))
        );
      }
    };

    const onWheel = (e: WheelEvent) => {
      const cur = liveZoomRef.current;
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const rect = el.getBoundingClientRect();
        const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
        const factor = computeSmoothWheelZoomFactor(e.deltaY, e.deltaMode, 0.005);
        if (wheelPendingRef.current) {
          wheelPendingRef.current.factor *= factor;
          wheelPendingRef.current.frac = frac;
        } else {
          wheelPendingRef.current = { factor, frac, panDeltaNorm: 0 };
        }
        if (wheelRafRef.current === null) {
          wheelRafRef.current = requestAnimationFrame(flushWheel);
        }
      } else if (cur.zoomLevel > 1.001 && (Math.abs(e.deltaX) > 0 || e.shiftKey)) {
        e.preventDefault();
        const rawDelta = Math.abs(e.deltaX) >= Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        const unitScale = e.deltaMode === 1 ? 20 : 1;
        const shift = rawDelta * unitScale * 0.0009 * cur.viewSpan;
        if (wheelPendingRef.current) {
          wheelPendingRef.current.panDeltaNorm += shift;
        } else {
          wheelPendingRef.current = { factor: 1, frac: 0.5, panDeltaNorm: shift };
        }
        if (wheelRafRef.current === null) {
          wheelRafRef.current = requestAnimationFrame(flushWheel);
        }
      }
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
      if (wheelRafRef.current !== null) {
        cancelAnimationFrame(wheelRafRef.current);
        wheelRafRef.current = null;
      }
      wheelPendingRef.current = null;
    };
  }, [applyZoom]);

  // Play sample cleanly from any normalized [fromNorm .. toNorm] segment and sweep playhead
  const startAuditionFrom = useCallback(
    async (fromNorm: number, toNorm: number) => {
      if (auditionAnimRef.current !== null) {
        cancelAnimationFrame(auditionAnimRef.current);
        auditionAnimRef.current = null;
      }

      const safeFrom = Math.max(0, Math.min(0.9995, fromNorm));
      const safeTo = Math.max(safeFrom + 0.0002, Math.min(1, toNorm));
      setIsPlayingAudition(true);
      setAuditionPlayheadNorm(safeFrom);

      const res = await audioEngine.auditionSampleSegment(
        bufferId,
        safeFrom,
        safeTo,
        selectedTrack,
        () => {
          if (auditionAnimRef.current !== null) {
            cancelAnimationFrame(auditionAnimRef.current);
            auditionAnimRef.current = null;
          }
          setIsPlayingAudition(false);
          setAuditionPlayheadNorm(null);
        }
      );

      if (!res.started || res.durationSec <= 0) {
        setIsPlayingAudition(false);
        setAuditionPlayheadNorm(null);
        return;
      }

      const startedAt = performance.now();
      const durMs = Math.max(30, res.durationSec * 1000);
      const tick = () => {
        const elapsed = performance.now() - startedAt;
        const t = Math.min(1, elapsed / durMs);
        setAuditionPlayheadNorm(safeFrom + (safeTo - safeFrom) * t);
        if (t < 1) {
          auditionAnimRef.current = requestAnimationFrame(tick);
        }
      };
      auditionAnimRef.current = requestAnimationFrame(tick);
    },
    [audioEngine, bufferId, selectedTrack]
  );

  const handleToggleAudition = () => {
    if (isPlayingAudition) {
      audioEngine.stopSampleAudition();
      if (auditionAnimRef.current !== null) {
        cancelAnimationFrame(auditionAnimRef.current);
        auditionAnimRef.current = null;
      }
      setIsPlayingAudition(false);
      setAuditionPlayheadNorm(null);
      return;
    }
    void startAuditionFrom(trimStart, trimEnd);
  };

  // Non-destructive lossless Reverse toggle: flips playback & visual waveform, mirrors trim & fades cleanly
  const handleReverse = useCallback(async () => {
    await audioEngine.initContext();
    const nextReverse = !isReversed;
    const mirrored = mirrorTrimRange(trimStart, trimEnd);
    const reversedPeaks =
      peaks && peaks.length > 0 ? reversePeaksArray(peaks) : peaks;
    onUpdateTrack(selectedTrack.id, {
      sampleReverse: nextReverse,
      samplePeaks: reversedPeaks,
      sampleTrimStart: mirrored.trimStart,
      sampleTrimEnd: mirrored.trimEnd,
      sampleFadeInNorm: sampleFadeOutNorm,
      sampleFadeOutNorm: sampleFadeInNorm,
      sampleFadeInCurve: sampleFadeOutCurve,
      sampleFadeOutCurve: sampleFadeInCurve,
    });
  }, [
    audioEngine,
    isReversed,
    trimStart,
    trimEnd,
    peaks,
    onUpdateTrack,
    selectedTrack.id,
    sampleFadeOutNorm,
    sampleFadeInNorm,
    sampleFadeOutCurve,
    sampleFadeInCurve,
  ]);

  // Universal `R` shortcut inside Simpler to reverse sample cleanly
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
        e.preventDefault();
        void handleReverse();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleReverse]);

  // Convert clientX in waveform/ruler to normalized full-buffer coordinate [0..1]
  const clientXToBufferNorm = useCallback(
    (clientX: number, el: HTMLElement | null): number => {
      if (!el) return 0;
      const rect = el.getBoundingClientRect();
      const frac = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      return Math.max(0, Math.min(1, clampedViewStart + frac * viewSpan));
    },
    [clampedViewStart, viewSpan]
  );

  // Global mouse listeners for trim flag drag, waveform selection drag, and rAF ruler zoom/click-to-play
  useEffect(() => {
    let rulerHasDraggedLive = Boolean(rulerDrag?.hasDragged);
    let latestRulerX = rulerDrag?.startX ?? 0;
    let latestRulerY = rulerDrag?.startY ?? 0;

    const flushRulerZoom = () => {
      rulerRafRef.current = null;
      if (!rulerDrag) return;
      const dx = latestRulerX - rulerDrag.startX;
      const dy = latestRulerY - rulerDrag.startY;
      const curMaxZoom = liveZoomRef.current.maxZoom;
      const nextZoom = computeDragZoomLevel({
        startZoom: rulerDrag.startZoom,
        deltaY: dy,
        minZoom: MIN_ZOOM,
        maxZoom: curMaxZoom,
        sensitivity: 0.016,
      });
      const startSpan = 1 / Math.max(MIN_ZOOM, rulerDrag.startZoom);
      const zoomed = computeZoomViewport({
        currentViewStart: rulerDrag.startViewStart,
        currentViewSpan: startSpan,
        nextZoom,
        anchorFractionInView: rulerDrag.anchorFraction,
        maxZoom: curMaxZoom,
      });
      const pannedStart = computePanViewport({
        startViewStart: zoomed.viewStart,
        viewSpan: zoomed.viewSpan,
        deltaX: dx,
        viewportWidthPx: rulerDrag.rulerWidth,
      });
      setZoomLevel(nextZoom);
      setViewStart(pannedStart);
    };

    const handleMouseMove = (e: MouseEvent) => {
      if (draggingHandle && waveformRef.current) {
        const norm = clientXToBufferNorm(e.clientX, waveformRef.current);
        if (draggingHandle === 'start') {
          const clamped = clampFreeTrimRange({
            start: norm,
            end: trimEnd,
            changedEdge: 'start',
            totalSamples,
          });
          onUpdateTrack(selectedTrack.id, {
            sampleTrimStart: clamped.trimStart,
          });
        } else {
          const clamped = clampFreeTrimRange({
            start: trimStart,
            end: norm,
            changedEdge: 'end',
            totalSamples,
          });
          onUpdateTrack(selectedTrack.id, {
            sampleTrimEnd: clamped.trimEnd,
          });
        }
        return;
      }

      if (waveformDrag && waveformRef.current) {
        const dx = Math.abs(e.clientX - waveformDrag.startX);
        if (dx >= 4 || waveformDrag.hasDragged) {
          if (!waveformDrag.hasDragged) {
            setWaveformDrag((prev) => (prev ? { ...prev, hasDragged: true } : prev));
          }
          const curNorm = clientXToBufferNorm(e.clientX, waveformRef.current);
          const clamped = clampFreeTrimRange({
            start: waveformDrag.anchorNorm,
            end: curNorm,
            changedEdge: 'range',
            totalSamples,
          });
          onUpdateTrack(selectedTrack.id, {
            sampleTrimStart: clamped.trimStart,
            sampleTrimEnd: clamped.trimEnd,
          });
        }
        return;
      }

      if (rulerDrag) {
        latestRulerX = e.clientX;
        latestRulerY = e.clientY;
        const dx = latestRulerX - rulerDrag.startX;
        const dy = latestRulerY - rulerDrag.startY;
        if (!rulerHasDraggedLive && (Math.abs(dx) >= 4 || Math.abs(dy) >= 4)) {
          rulerHasDraggedLive = true;
          setRulerDrag((prev) => (prev ? { ...prev, hasDragged: true } : prev));
        }
        if (rulerHasDraggedLive && rulerRafRef.current === null) {
          rulerRafRef.current = requestAnimationFrame(flushRulerZoom);
        }
      }
    };

    const handleMouseUp = () => {
      if (rulerRafRef.current !== null) {
        cancelAnimationFrame(rulerRafRef.current);
        rulerRafRef.current = null;
      }
      if (draggingHandle) setDraggingHandle(null);
      if (waveformDrag) {
        if (!waveformDrag.hasDragged) {
          // Click anywhere inside waveform plays from that exact clicked point
          const targetEnd = waveformDrag.anchorNorm < trimEnd ? trimEnd : 1;
          void startAuditionFrom(waveformDrag.anchorNorm, targetEnd);
        }
        setWaveformDrag(null);
      }
      if (rulerDrag) {
        if (!rulerHasDraggedLive) {
          // Click anywhere on Simpler timeline ruler plays from that exact clicked point
          const targetEnd = rulerDrag.clickNorm < trimEnd ? trimEnd : 1;
          void startAuditionFrom(rulerDrag.clickNorm, targetEnd);
        }
        setRulerDrag(null);
      }
    };

    if (draggingHandle || waveformDrag || rulerDrag) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }
    return () => {
      if (rulerRafRef.current !== null) {
        cancelAnimationFrame(rulerRafRef.current);
        rulerRafRef.current = null;
      }
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [
    draggingHandle,
    waveformDrag,
    rulerDrag,
    clientXToBufferNorm,
    onUpdateTrack,
    selectedTrack.id,
    trimStart,
    trimEnd,
    startAuditionFrom,
  ]);

  // Decode and load dropped or selected audio file
  const handleLoadAudioFile = async (file: File) => {
    try {
      await audioEngine.initContext();
      const res = await audioEngine.decodeAudioFile(file);
      setZoomLevel(1);
      setViewStart(0);
      onUpdateTrack(selectedTrack.id, {
        instrumentType: 'sampler',
        sampleBufferId: res.bufferId,
        sampleFileName: file.name,
        samplePeaks: res.peaks,
        sampleDurationSeconds: Math.round(res.buffer.duration * 1000) / 1000,
        sampleTrimStart: 0,
        sampleTrimEnd: 1,
        sampleReverse: false,
        name:
          selectedTrack.name.includes('Simpler') || selectedTrack.name.includes('MIDI')
            ? `Simpler (${file.name.replace(/\.[^/.]+$/, '').substring(0, 14)})`
            : selectedTrack.name,
      });
    } catch {
      setSaveSuccessNotice(`Could not decode "${file.name}". Please ensure it is a valid audio format.`);
      window.setTimeout(() => setSaveSuccessNotice(null), 3500);
    }
  };

  // Save current sample & trimmed portion directly as a custom preset
  const handleSavePreset = () => {
    const defaultName =
      presetNameInput.trim() ||
      selectedTrack.sampleFileName?.replace(/\.[^/.]+$/, '') ||
      'Custom Simpler Preset';

    const saved = saveCustomSamplerPreset({
      name: defaultName,
      sampleFileName: selectedTrack.sampleFileName || 'Custom Sample.wav',
      sampleBufferId: bufferId,
      samplePeaks: peaks,
      sampleDurationSeconds: durationSec,
      sampleTrimStart: trimStart,
      sampleTrimEnd: trimEnd,
      sampleReverse: isReversed,
      samplePitchSemitones: selectedTrack.samplePitchSemitones ?? 0,
      attack: selectedTrack.attack ?? 0.01,
      release: selectedTrack.release ?? 0.35,
      waveform: selectedTrack.waveform,
      fx: selectedTrack.fx,
    });

    setCustomPresets(getCustomSamplerPresets());
    setIsSaveModalOpen(false);
    setSaveSuccessNotice(`Saved "${saved.name}" to My Presets!`);
    setTimeout(() => setSaveSuccessNotice(null), 3000);
  };

  const handleLoadCustomPreset = (preset: CustomSamplerPreset) => {
    setIsPresetsOpen(false);
    setZoomLevel(1);
    setViewStart(0);
    onUpdateTrack(selectedTrack.id, {
      instrumentType: 'sampler',
      sampleBufferId: preset.sampleBufferId,
      sampleFileName: preset.sampleFileName,
      samplePeaks: preset.samplePeaks,
      sampleDurationSeconds: preset.sampleDurationSeconds,
      sampleTrimStart: preset.sampleTrimStart,
      sampleTrimEnd: preset.sampleTrimEnd,
      sampleReverse: Boolean(preset.sampleReverse),
      samplePitchSemitones: preset.samplePitchSemitones ?? 0,
      attack: preset.attack,
      release: preset.release,
      waveform: preset.waveform,
      fx: preset.fx,
      name: `Simpler (${preset.name})`,
    });
  };

  const handleDeleteCustomPreset = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    const updated = deleteCustomSamplerPreset(id);
    setCustomPresets(updated);
  };

  // Dynamic ruler ticks for visible [clampedViewStart .. viewEnd] window
  const viewStartSec = clampedViewStart * durationSec;
  const viewEndSec = viewEnd * durationSec;
  const rulerTicks = computeTimelineRulerTicks(viewStartSec, viewEndSec, 10);

  // Convert normalized full-buffer positions [0..1] to percentage inside visible viewport
  const toViewPct = (norm: number) => ((norm - clampedViewStart) / viewSpan) * 100;
  const trimStartPct = toViewPct(trimStart);
  const trimEndPct = toViewPct(trimEnd);
  const playheadPct = auditionPlayheadNorm !== null ? toViewPct(auditionPlayheadNorm) : null;

  return (
    <div
      data-testid="simpler-deck"
      className="flex-1 min-h-0 h-full flex flex-col liquid-glass-surface select-none text-[#d6ded9] overflow-hidden relative"
    >
      {/* Top Device Header: Title ("Simpler"), Sample Name, Audition, Reverse, Load File, Custom Presets, Piano Roll */}
      <div className="min-h-[34px] bg-white/[0.04] border-b border-white/[0.08] px-3 py-1 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
        <div className="flex items-center gap-2.5 overflow-hidden">
          <div className="flex items-center gap-1.5 font-bold text-[#e6ece9] shrink-0">
            <span className="w-2.5 h-2.5 rounded-full bg-[#57d99f]" />
            <span data-testid="simpler-mode-badge" className="text-[#57d99f]">
              {isAudioClipTrack ? 'Audio Clip' : 'Simpler'}
            </span>
            <span className="text-[#7e8f86] font-mono text-[10px]">|</span>
            <span className="text-white text-xs truncate max-w-[180px]" title={sampleName}>
              {sampleName}
            </span>
          </div>

          <span className="text-[9.5px] font-mono text-[#7e8f86] bg-[#1a201c] px-2 py-0.5 rounded border border-[#26312a] shrink-0">
            {isAudioClipTrack ? 'Len' : 'Slice'}:{' '}
            <strong className="text-[#57d99f]">{trimmedDurationSec}s</strong> / {durationSec.toFixed(3)}s
          </span>

          {/* Key & BPM Detection Badge with 1-Click Sync BPM & Shift Key */}
          <div
            data-testid="simpler-key-bpm-badge"
            className="flex items-center gap-1.5 bg-[#0e1411] border border-white/[0.09] rounded px-2 py-0.5 font-mono text-[9px] shrink-0"
          >
            <span className="text-[#57d99f] font-bold tabular-nums">{detectedSampleBpm} BPM</span>
            <span className="w-px h-2.5 bg-white/15" />
            <span className="text-[#9be28f] font-bold">{detectedSampleKey}</span>
            <button
              type="button"
              data-testid="simpler-sync-bpm-btn"
              onClick={() => {
                onSyncProjectBpm?.(detectedSampleBpm);
                updateAudioSettingsSynced(
                  { sampleDetectedBpm: detectedSampleBpm },
                  { sourceBpm: detectedSampleBpm, detectedBpm: detectedSampleBpm }
                );
              }}
              className="px-1.5 py-0.2 rounded bg-[#57d99f]/18 hover:bg-[#57d99f] text-[#57d99f] hover:text-[#08130e] font-semibold cursor-pointer transition-colors"
              title="Sync Project BPM to this sample's detected tempo"
            >
              Sync BPM
            </button>
            <button
              type="button"
              data-testid="simpler-shift-key-btn"
              onClick={() => {
                const semi = computeSemitonesToProjectKey(detectedSampleKey, projectKeyRoot);
                updateAudioSettingsSynced(
                  {
                    samplePitchSemitones: semi,
                    fx: { ...selectedTrack.fx, pitchSemitones: semi },
                  },
                  { pitchSemitones: semi }
                );
              }}
              className="px-1.5 py-0.2 rounded bg-[#a78bfa]/18 hover:bg-[#a78bfa] text-[#c4b5fd] hover:text-[#0b0914] font-semibold cursor-pointer transition-colors"
              title="Shift sample pitch cleanly to match Project Key"
            >
              Shift Key
            </button>
          </div>
        </div>

        {/* Action Toolbar (No Crop, No Classic/1-Shot, No Factory Presets) */}
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            data-testid="simpler-audition-btn"
            onClick={handleToggleAudition}
            className={`flex items-center gap-1 text-[10px] px-2.5 py-0.5 rounded border transition-colors font-semibold ${
              isPlayingAudition
                ? 'bg-[#57d99f] text-stone-950 border-[#57d99f]'
                : 'bg-[#202723] hover:bg-[#2b3530] text-[#57d99f] border-[#2e3b33]'
            }`}
            title="Play selected sample portion (or click anywhere on ruler/waveform to play from there)"
          >
            {isPlayingAudition ? <Square className="w-3 h-3 fill-current" /> : <Play className="w-3 h-3 fill-current" />}
            <span>{isPlayingAudition ? 'Stop' : 'Audition'}</span>
          </button>

          <button
            type="button"
            data-testid="simpler-reverse-btn"
            aria-pressed={isReversed}
            data-reversed={isReversed ? 'true' : 'false'}
            onClick={handleReverse}
            className={`flex items-center gap-1 text-[10px] px-2.5 py-0.5 rounded border transition-colors font-semibold cursor-pointer ${
              isReversed
                ? 'bg-[#57d99f] text-stone-950 border-[#57d99f]'
                : 'text-[#e6ece9] hover:text-white bg-[#202723] hover:bg-[#2b3530] border-[#2e3b33]'
            }`}
            title="Reverse loaded audio sample (non-destructive lossless toggle)"
          >
            <RotateCcw className={`w-3 h-3 ${isReversed ? 'text-stone-950' : 'text-[#9be28f]'}`} />
            <span>{isReversed ? 'Reversed' : 'Reverse'}</span>
          </button>

          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1 text-[10px] text-[#e6ece9] hover:text-white px-2.5 py-0.5 rounded bg-[#202723] hover:bg-[#2b3530] border border-[#2e3b33] transition-colors font-semibold"
            title="Load audio file (.wav, .mp3, .flac, .ogg, .m4a)"
          >
            <Upload className="w-3 h-3 text-[#57d99f]" />
            <span>Load File</span>
          </button>

          <button
            onClick={() => {
              setPresetNameInput(sampleName.replace(/\.[^/.]+$/, ''));
              setIsSaveModalOpen(true);
            }}
            className="flex items-center gap-1 text-[10px] text-[#57d99f] hover:text-white px-2.5 py-0.5 rounded bg-[#1f2823] hover:bg-[#2a3830] border border-[#2c3d33] transition-colors font-semibold"
            title="Save this sample and selected slice as a custom preset"
          >
            <Bookmark className="w-3 h-3 text-[#57d99f]" />
            <span>Save Preset</span>
          </button>

          {/* Custom User Saved Presets Dropdown (Only custom saves, no factory presets) */}
          <div className="relative">
            <button
              data-testid="simpler-custom-presets-btn"
              onClick={() => {
                refreshCustomPresets();
                setIsPresetsOpen((o) => !o);
              }}
              className="flex items-center gap-1 text-[10px] text-[#d6ded9] hover:text-white px-2.5 py-0.5 rounded bg-[#202723] hover:bg-[#2b3530] border border-[#2e3b33] transition-colors"
              title="Browse your custom saved Simpler presets"
            >
              <FolderOpen className="w-3 h-3 text-[#57d99f]" />
              <span>My Presets ({customPresets.length}) ▾</span>
            </button>

            {isPresetsOpen && (
              <div className="flex flex-col absolute right-0 top-full mt-1 liquid-glass-popover rounded shadow-2xl py-1.5 z-50 w-60 text-[10px]">
                <div className="px-2.5 py-1 text-[8.5px] uppercase font-mono font-bold text-[#57d99f] border-b border-[#252f29] flex items-center justify-between">
                  <span>My Saved Presets</span>
                  <button
                    onClick={() => setIsPresetsOpen(false)}
                    className="text-[#7e8f86] hover:text-white"
                    aria-label="Close Presets Menu"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>

                {customPresets.length > 0 ? (
                  <div className="max-h-44 overflow-y-auto py-0.5">
                    {customPresets.map((p) => (
                      <div
                        key={p.id}
                        onClick={() => handleLoadCustomPreset(p)}
                        className="px-2.5 py-1.5 hover:bg-[#27352d] text-[#e6ece9] hover:text-white flex items-center justify-between cursor-pointer group/item"
                      >
                        <div className="truncate pr-1">
                          <div className="font-semibold truncate">{p.name}</div>
                          <div className="text-[8px] font-mono text-[#7e8f86]">
                            {p.sampleDurationSeconds.toFixed(2)}s • {p.sampleFileName}
                          </div>
                        </div>
                        <button
                          onClick={(e) => handleDeleteCustomPreset(e, p.id)}
                          className="text-[#6c7d74] hover:text-red-400 p-1 opacity-70 group-hover/item:opacity-100 transition-opacity"
                          title={`Delete preset ${p.name}`}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="px-2.5 py-2 text-[8.5px] text-[#6c7d74] italic">
                    No custom presets saved yet. Click &quot;Save Preset&quot; to save yours.
                  </div>
                )}
              </div>
            )}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*,.mp3,.wav,.ogg,.flac,.m4a,.aac"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                void handleLoadAudioFile(f);
                e.target.value = '';
              }
            }}
          />

          {!isAudioClipTrack && onOpenPianoRoll && (
            <button
              data-testid="simpler-open-piano-roll-btn"
              onClick={onOpenPianoRoll}
              className="flex items-center gap-1 text-[10px] text-stone-950 bg-[#57d99f] hover:bg-[#6ef0b4] font-bold px-2.5 py-0.5 rounded shadow transition-all ml-0.5"
              title="Play your selected slice chromatically in the Piano Roll"
            >
              <Music className="w-3 h-3" />
              <span>Play in Piano Roll</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Save Success Notice Banner */}
      {saveSuccessNotice && (
        <div className="h-5 bg-[#1f382a] border-b border-[#2d523e] text-[#57d99f] px-3 flex items-center justify-between text-[9px] font-mono shrink-0">
          <div className="flex items-center gap-1.5">
            <Check className="w-3 h-3 text-[#57d99f]" />
            <span>{saveSuccessNotice}</span>
          </div>
          <button onClick={() => setSaveSuccessNotice(null)} className="text-[#8e9e95] hover:text-white">
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Save Custom Preset Dialog */}
      {isSaveModalOpen && (
        <div className="absolute inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="liquid-glass-popover rounded-md p-4 w-96 max-w-full shadow-2xl space-y-3 text-xs">
            <div className="flex items-center justify-between border-b border-[#242e27] pb-2">
              <div className="flex items-center gap-2 font-bold text-white">
                <Bookmark className="w-4 h-4 text-[#57d99f]" />
                <span>Save Simpler Preset</span>
              </div>
              <button onClick={() => setIsSaveModalOpen(false)} className="text-[#6c7d74] hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] uppercase font-mono font-bold text-[#8e9e95] block">
                Preset Name
              </label>
              <input
                type="text"
                autoFocus
                value={presetNameInput}
                onChange={(e) => setPresetNameInput(e.target.value)}
                placeholder="e.g. Vocal Chop Slice, Warm Pad Cut..."
                className="w-full bg-[#111413] border border-[#2a362f] rounded px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-[#57d99f]"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSavePreset();
                  if (e.key === 'Escape') setIsSaveModalOpen(false);
                }}
              />
            </div>

            <div className="bg-[#111413] border border-[#222a25] rounded p-2 text-[9.5px] font-mono space-y-1 text-[#8e9e95]">
              <div className="flex justify-between">
                <span>Sample File:</span>
                <span className="text-white truncate max-w-[170px]">{sampleName}</span>
              </div>
              <div className="flex justify-between">
                <span>Selected Portion:</span>
                <span className="text-[#57d99f]">
                  {startMs}ms → {endMs}ms ({trimmedDurationMs}ms)
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1 border-t border-[#242e27]">
              <button
                onClick={() => setIsSaveModalOpen(false)}
                className="px-3 py-1 rounded bg-[#202723] hover:bg-[#2b3530] text-[#a5b5ad]"
              >
                Cancel
              </button>
              <button
                onClick={handleSavePreset}
                className="px-3.5 py-1 rounded bg-[#57d99f] hover:bg-[#6ef3b2] text-stone-950 font-bold flex items-center gap-1 shadow"
              >
                <Bookmark className="w-3.5 h-3.5 fill-stone-950" />
                <span>Save Preset</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Waveform Workspace */}
      <div
        className={`flex-1 flex flex-col p-2 relative transition-colors overflow-hidden min-h-0 ${
          isDropHover ? 'bg-[#57d99f]/10 border-2 border-dashed border-[#57d99f]' : 'bg-transparent'
        }`}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDropHover(true);
        }}
        onDragLeave={() => setIsDropHover(false)}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDropHover(false);
          const file = e.dataTransfer.files?.[0];
          if (file) void handleLoadAudioFile(file);
        }}
      >
        {/* TOP DETAILED TIMELINE RULER (Click to Play, Hold & Drag Left/Right to Slide, Drag Down/Up to Zoom) */}
        <div className="h-7 bg-white/[0.04] border border-white/[0.08] rounded-t flex items-center shrink-0 select-none overflow-hidden">
          <div
            ref={rulerRef}
            data-testid="simpler-ruler"
            data-zoom-level={zoomLevel.toFixed(2)}
            onMouseDown={(e) => {
              if (!rulerRef.current) return;
              const rect = rulerRef.current.getBoundingClientRect();
              const anchorFraction = Math.max(
                0,
                Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width))
              );
              const clickNorm = Math.max(0, Math.min(1, clampedViewStart + anchorFraction * viewSpan));
              setRulerDrag({
                startX: e.clientX,
                startY: e.clientY,
                startZoom: zoomLevel,
                startViewStart: clampedViewStart,
                anchorFraction,
                rulerWidth: Math.max(1, rect.width),
                clickNorm,
                hasDragged: false,
              });
            }}
            className={`flex-1 h-full relative overflow-hidden ${
              rulerDrag?.hasDragged ? 'cursor-move' : 'cursor-pointer'
            }`}
            title="Click to play from here • Hold & drag left/right to slide waveform • Drag down/up to zoom down to sample level"
          >
            {rulerTicks.map((tick, idx) => (
              <div
                key={`${tick.timeSec.toFixed(6)}-${idx}`}
                className="absolute top-0 bottom-0 flex flex-col justify-between pointer-events-none"
                style={{ left: `${tick.posNorm * 100}%` }}
              >
                <span
                  className={`text-[8.5px] font-mono text-[#8ea598] pt-0.5 whitespace-nowrap ${
                    tick.posNorm > 0.88 ? '-translate-x-full pr-1' : 'pl-1'
                  }`}
                >
                  {tick.label}
                </span>
                <div
                  className={`w-px ${
                    tick.isMajor ? 'h-2 bg-[#57d99f]/70' : 'h-1.5 bg-[#46594f]'
                  }`}
                />
              </div>
            ))}
          </div>

          {/* Smooth Continuous Zoom Slider + Fit */}
          <div className="flex items-center gap-1.5 px-2 h-full border-l border-[#232c26] bg-[#121614] text-[9px] font-mono shrink-0">
            <span className="text-[#6c7d74]">Zoom</span>
            <input
              type="range"
              aria-label="Simpler Waveform Zoom"
              data-testid="simpler-zoom-slider"
              min={0}
              max={1000}
              step={2}
              value={Math.round((Math.log(Math.max(1, zoomLevel)) / Math.log(maxZoom)) * 1000)}
              onChange={(e) => {
                const t = Number(e.target.value) / 1000;
                const nextZoom = Math.pow(maxZoom, t);
                applyZoom(nextZoom, 0.5);
              }}
              className="w-24 h-1 bg-[#252c28] rounded appearance-none cursor-pointer accent-[#57d99f]"
              title="Slide to zoom waveform detail down to flattest sample view (or hold & drag on ruler)"
            />
            <span className="text-[#57d99f] font-bold w-11 text-right">
              {formatZoomReadout(zoomLevel)}
            </span>
            {zoomLevel > 1.05 && (
              <button
                onClick={() => {
                  setZoomLevel(1);
                  setViewStart(0);
                }}
                className="px-1 py-0.2 rounded bg-[#1d2521] hover:bg-[#293630] text-[#9eb3a8] text-[8px]"
                title="Reset Zoom to 1x"
              >
                Fit
              </button>
            )}
          </div>
        </div>

        {/* Interactive High-Detail Windowed Waveform Canvas */}
        <div
          ref={waveformRef}
          data-testid="simpler-waveform"
          onMouseDown={(e) => {
            if (!waveformRef.current) return;
            if (e.button === 1 || (e.button === 0 && e.altKey)) {
              e.preventDefault();
              e.stopPropagation();
              const startX = e.clientX;
              const startView = liveZoomRef.current.viewStart;
              const span = liveZoomRef.current.viewSpan;
              const width = Math.max(1, waveformRef.current.getBoundingClientRect().width);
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
            const norm = clientXToBufferNorm(e.clientX, waveformRef.current);
            setWaveformDrag({
              startX: e.clientX,
              anchorNorm: norm,
              hasDragged: false,
            });
          }}
          onMouseMove={(e) => {
            if (!waveformRef.current) return;
            const norm = clientXToBufferNorm(e.clientX, waveformRef.current);
            setHoverWaveformNorm(norm);
            publishCompactHud({
              label: 'Slice Pos',
              value: `${Math.round(norm * durationSec * 1000)} ms`,
            }, 900);
          }}
          onMouseLeave={() => setHoverWaveformNorm(null)}
          className="flex-1 min-h-0 relative bg-[var(--daw-well-bg)] border-x border-b border-[var(--daw-border)] rounded-b cursor-pointer overflow-hidden select-none"
          title="Click anywhere to play • Drag to select portion • Ctrl+Wheel zoom / Middle or Alt+drag pan"
        >
          {/* High-Detail Windowed Stereo/Mono CanvasWaveform */}
          <div className="absolute inset-0 pointer-events-none">
            <CanvasWaveform
              bufferId={bufferId}
              reverse={isReversed}
              peaks={peaks}
              color={deriveTrackVisualTokens(selectedTrack.color).waveformColor}
              trimStart={trimStart}
              trimEnd={trimEnd}
              viewStart={clampedViewStart}
              viewEnd={viewEnd}
              gridLines={16}
              showChannelLabels={true}
              gainScale={sampleGain}
              fadeInFrac={sampleFadeInNorm}
              fadeOutFrac={sampleFadeOutNorm}
              fadeInCurve={sampleFadeInCurve}
              fadeOutCurve={sampleFadeOutCurve}
            />
          </div>

          {/* Ableton-Style Interactive On-Waveform Fade-In, Fade-Out & Sample Gain Faders */}
          {(() => {
            const visLeft = Math.max(0, trimStartPct);
            const visRight = Math.min(100, trimEndPct);
            if (visRight - visLeft < 3) return null;
            return (
              <div
                className="absolute top-0 bottom-0 pointer-events-none z-30"
                style={{ left: `${visLeft}%`, width: `${visRight - visLeft}%` }}
              >
                <WaveformFadeOverlay
                  testIdPrefix="simpler-fade"
                  fadeInFrac={sampleFadeInNorm}
                  fadeOutFrac={sampleFadeOutNorm}
                  fadeInCurve={sampleFadeInCurve}
                  fadeOutCurve={sampleFadeOutCurve}
                  gainLinear={sampleGain}
                  accentColor={deriveTrackVisualTokens(selectedTrack.color).waveformColor}
                  fadeInLabel={`${fadeInMs} ms`}
                  fadeOutLabel={`${fadeOutMs} ms`}
                  onChangeFades={({ fadeInFrac, fadeOutFrac }) =>
                    onUpdateTrack(selectedTrack.id, {
                      sampleFadeInNorm: fadeInFrac,
                      sampleFadeOutNorm: fadeOutFrac,
                    })
                  }
                  onChangeFadeCurve={(edge, nextCurve) =>
                    onUpdateTrack(
                      selectedTrack.id,
                      edge === 'in'
                        ? { sampleFadeInCurve: nextCurve }
                        : { sampleFadeOutCurve: nextCurve }
                    )
                  }
                  onChangeGain={(nextGain) =>
                    onUpdateTrack(selectedTrack.id, { sampleGain: nextGain })
                  }
                />
              </div>
            );
          })()}

          {/* Start Trim Flag Handle (Independently Draggable, Double-Click to Reset) */}
          {trimStartPct >= -2 && trimStartPct <= 102 && (
            <div
              data-testid="simpler-trim-start-handle"
              onMouseDown={(e) => {
                e.stopPropagation();
                setDraggingHandle('start');
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                onUpdateTrack(selectedTrack.id, { sampleTrimStart: 0 });
              }}
              className="absolute top-0 bottom-0 z-20 -translate-x-1/2 cursor-ew-resize group"
              style={{ left: `${trimStartPct}%` }}
              title="Drag to set Slice Start freely • Double-click to reset Start to 0ms"
            >
              <div className="w-2.5 h-full flex justify-center">
                <div className="w-[1.5px] h-full bg-[#57d99f]" />
              </div>
              <div
                className={`absolute top-0 bg-[#57d99f] text-stone-950 font-bold font-mono text-[8px] px-1.5 py-0.5 rounded-b shadow-md whitespace-nowrap ${
                  trimStartPct < 10
                    ? 'left-1 translate-x-0'
                    : trimStartPct > 90
                    ? 'right-1 translate-x-0'
                    : 'left-1/2 -translate-x-1/2'
                }`}
              >
                START {startMs}ms
              </div>
            </div>
          )}

          {/* End Trim Flag Handle (Independently Draggable, Double-Click to Reset) */}
          {trimEndPct >= -2 && trimEndPct <= 102 && (
            <div
              data-testid="simpler-trim-end-handle"
              onMouseDown={(e) => {
                e.stopPropagation();
                setDraggingHandle('end');
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                onUpdateTrack(selectedTrack.id, { sampleTrimEnd: 1 });
              }}
              className="absolute top-0 bottom-0 z-20 -translate-x-1/2 cursor-ew-resize group"
              style={{ left: `${trimEndPct}%` }}
              title="Drag to set Slice End freely • Double-click to reset End to full length"
            >
              <div className="w-2.5 h-full flex justify-center">
                <div className="w-[1.5px] h-full bg-[#57d99f]" />
              </div>
              <div
                className={`absolute bottom-0 bg-[#57d99f] text-stone-950 font-bold font-mono text-[8px] px-1.5 py-0.5 rounded-t shadow-md whitespace-nowrap ${
                  trimEndPct < 10
                    ? 'left-1 translate-x-0'
                    : trimEndPct > 90
                    ? 'right-1 translate-x-0'
                    : 'left-1/2 -translate-x-1/2'
                }`}
              >
                END {endMs}ms
              </div>
            </div>
          )}

          {/* Live Audition Playhead Marker */}
          {playheadPct !== null && playheadPct >= 0 && playheadPct <= 100 && (
            <div
              data-testid="simpler-playhead"
              className="absolute top-0 bottom-0 w-[1.5px] bg-white z-30 pointer-events-none"
              style={{ left: `${playheadPct}%` }}
            />
          )}

          {/* Hover Ghost Slice Cursor & Millisecond Readout */}
          {hoverWaveformNorm !== null && (() => {
            const hoverPct = ((hoverWaveformNorm - clampedViewStart) / viewSpan) * 100;
            if (hoverPct < 0 || hoverPct > 100) return null;
            return (
              <div
                data-testid="simpler-hover-ghost"
                className="absolute top-0 bottom-0 border-l border-dashed border-[#6ee7b7]/70 pointer-events-none z-25"
                style={{ left: `${hoverPct}%` }}
              >
                <span
                  className={`absolute top-1.5 px-1 py-0.2 rounded bg-black/80 border border-[#57d99f]/45 text-[7.5px] font-mono text-[#6ee7b7] whitespace-nowrap ${
                    hoverPct > 84 ? 'right-1' : 'left-1'
                  }`}
                >
                  {Math.round(hoverWaveformNorm * durationSec * 1000)}ms
                </span>
              </div>
            );
          })()}

          {/* Subtle Drop Hint (centered away from corner fade handles) */}
          <div className="hidden md:block absolute top-1.5 left-1/2 -translate-x-1/2 text-[8px] font-mono text-[#7e8f86]/90 bg-[#141816]/80 px-2 py-0.5 rounded border border-[#232c26] pointer-events-none whitespace-nowrap">
            Click to audition • Drag to slice • Drop audio file • Right-click fade for curve
          </div>
        </div>

        {/* Zoom Pan Bar (visible whenever zoomed > 1x) */}
        {zoomLevel > 1.05 && (
          <div className="mt-1 flex items-center gap-2 px-1 shrink-0 text-[9px] font-mono text-[#7e8f86]">
            <span>Pan:</span>
            <input
              type="range"
              aria-label="Simpler Horizontal Pan"
              min={0}
              max={1000}
              step={1}
              value={Math.round((clampedViewStart / Math.max(0.0001, 1 - viewSpan)) * 1000)}
              onChange={(e) => {
                const frac = Number(e.target.value) / 1000;
                setViewStart(frac * Math.max(0, 1 - viewSpan));
              }}
              className="flex-1 h-1 bg-[#222a25] rounded appearance-none cursor-pointer accent-[#57d99f]"
            />
            <span>
              {zoomLevel >= 200
                ? `${(viewStartSec * 1000).toFixed(2)}ms – ${(viewEndSec * 1000).toFixed(2)}ms`
                : `${Math.round(viewStartSec * 1000)}ms – ${Math.round(viewEndSec * 1000)}ms`}
            </span>
          </div>
        )}

        {/* BOTTOM PRECISION SLICE BAR (Start ms, End ms, Active Len, Reset — No Tune, No Gain) */}
        <div className="mt-1.5 bg-[#161a18] border border-[#242b27] rounded px-3 py-1.5 flex flex-wrap items-center justify-between text-xs font-mono gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-4">
            {/* Start Trim Stepper (Free-form precision, double-click to reset) */}
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] text-[#8e9e95] uppercase font-bold">Start:</span>
              <input
                type="number"
                data-testid="simpler-start-ms-input"
                min={0}
                max={endMs}
                step="any"
                value={startMs}
                onDoubleClick={() => onUpdateTrack(selectedTrack.id, { sampleTrimStart: 0 })}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (!Number.isFinite(val)) return;
                  const clamped = clampFreeTrimRange({
                    start: val / (durationSec * 1000),
                    end: trimEnd,
                    changedEdge: 'start',
                    totalSamples,
                  });
                  onUpdateTrack(selectedTrack.id, { sampleTrimStart: clamped.trimStart });
                }}
                className="w-20 bg-[#111413] border border-[#28362e] rounded px-1.5 py-0.5 text-[10px] text-[#57d99f] font-mono text-right focus:outline-none focus:border-[#57d99f] [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                title="Enter any exact Start position in ms (double-click to reset to 0ms)"
              />
              <span className="text-[9px] text-[#6c7d74]">ms</span>
            </div>

            {/* End Trim Stepper (Free-form precision, double-click to reset) */}
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] text-[#8e9e95] uppercase font-bold">End:</span>
              <input
                type="number"
                data-testid="simpler-end-ms-input"
                min={startMs}
                max={Number((durationSec * 1000).toFixed(2))}
                step="any"
                value={endMs}
                onDoubleClick={() => onUpdateTrack(selectedTrack.id, { sampleTrimEnd: 1 })}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (!Number.isFinite(val)) return;
                  const clamped = clampFreeTrimRange({
                    start: trimStart,
                    end: val / (durationSec * 1000),
                    changedEdge: 'end',
                    totalSamples,
                  });
                  onUpdateTrack(selectedTrack.id, { sampleTrimEnd: clamped.trimEnd });
                }}
                className="w-20 bg-[#111413] border border-[#28362e] rounded px-1.5 py-0.5 text-[10px] text-[#57d99f] font-mono text-right focus:outline-none focus:border-[#57d99f] [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                title="Enter any exact End position in ms (double-click to reset to full sample)"
              />
              <span className="text-[9px] text-[#6c7d74]">ms</span>
            </div>

            {/* Trimmed Length Readout */}
            <div className="flex items-center gap-1 bg-[#121614] px-2 py-0.5 rounded border border-[#222c25] text-[10px]">
              <span className="text-[#8e9e95]">Slice:</span>
              <span className="text-[#57d99f] font-bold">{trimmedDurationMs}ms</span>
            </div>

            {/* Direct Pitch, Fine Tune, Warp & Clip BPM Controls */}
            <div
              data-testid="simpler-pitch-warp-controls"
              className="flex flex-wrap items-center gap-2.5 bg-[#121614] px-2.5 py-0.5 rounded border border-[#222c25] text-[9.5px]"
            >
              <label
                className="flex items-center gap-1 text-[#8e9e95] cursor-pointer"
                onDoubleClick={() =>
                  updateAudioSettingsSynced(
                    { samplePitchSemitones: 0, fx: { ...selectedTrack.fx, pitchSemitones: 0 } },
                    { pitchSemitones: 0 }
                  )
                }
                title="Transpose audio pitch in semitones (-24 to +24 st, double-click label to reset)"
              >
                <span>Pitch</span>
                <input
                  type="range"
                  aria-label="Audio Pitch Semitones"
                  data-testid="simpler-pitch-slider"
                  min={-24}
                  max={24}
                  step={1}
                  value={currentPitchSemitones}
                  onChange={(e) => {
                    const semi = Math.max(-24, Math.min(24, Math.round(Number(e.target.value))));
                    updateAudioSettingsSynced(
                      { samplePitchSemitones: semi, fx: { ...selectedTrack.fx, pitchSemitones: semi } },
                      { pitchSemitones: semi }
                    );
                  }}
                  className="w-16 h-1 bg-[#252c28] rounded appearance-none cursor-pointer accent-[#57d99f]"
                />
                <span className="text-[#57d99f] font-bold tabular-nums w-9 text-right">
                  {currentPitchSemitones > 0 ? `+${currentPitchSemitones}` : currentPitchSemitones}st
                </span>
              </label>

              <label
                className="flex items-center gap-1 text-[#8e9e95] cursor-pointer"
                onDoubleClick={() => updateAudioSettingsSynced({}, { fineTuneCents: 0 })}
                title="Fine tune in cents (-100 to +100 ct, double-click label to reset)"
              >
                <span>Fine</span>
                <input
                  type="range"
                  aria-label="Audio Fine Tune Cents"
                  data-testid="simpler-fine-slider"
                  min={-100}
                  max={100}
                  step={1}
                  value={currentFineTuneCents}
                  onChange={(e) => {
                    const ct = Math.max(-100, Math.min(100, Math.round(Number(e.target.value))));
                    updateAudioSettingsSynced({}, { fineTuneCents: ct });
                  }}
                  className="w-12 h-1 bg-[#252c28] rounded appearance-none cursor-pointer accent-[#9be28f]"
                />
                <span className="text-[#9be28f] tabular-nums w-8 text-right">
                  {currentFineTuneCents > 0 ? `+${currentFineTuneCents}` : currentFineTuneCents}c
                </span>
              </label>

              {primaryAudioClip && (
                <button
                  type="button"
                  data-testid="simpler-warp-toggle"
                  aria-pressed={isWarpToBpmEnabled}
                  onClick={() =>
                    updateAudioSettingsSynced(
                      {},
                      {
                        warpToProjectBpm: !isWarpToBpmEnabled,
                        sourceBpm: primaryAudioClip.sourceBpm || detectedSampleBpm,
                      }
                    )
                  }
                  className={`px-1.5 py-0.2 rounded border text-[9px] font-bold transition-colors cursor-pointer ${
                    isWarpToBpmEnabled
                      ? 'bg-[#57d99f] border-[#57d99f] text-stone-950'
                      : 'bg-[#1a201c] border-[#2b3730] text-[#8e9e95] hover:text-white'
                  }`}
                  title="Toggle Tempo Warp to Project BPM"
                >
                  Warp
                </button>
              )}

              <label className="flex items-center gap-1 text-[#8e9e95]">
                <span>BPM</span>
                <input
                  type="number"
                  aria-label="Clip Source BPM"
                  data-testid="simpler-source-bpm-input"
                  min={30}
                  max={300}
                  step={1}
                  value={Math.round(
                    primaryAudioClip?.sourceBpm ||
                      selectedTrack.sampleDetectedBpm ||
                      detectedSampleBpm
                  )}
                  onChange={(e) => {
                    const nextBpm = Math.max(30, Math.min(300, Number(e.target.value) || 120));
                    updateAudioSettingsSynced(
                      { sampleDetectedBpm: nextBpm },
                      { sourceBpm: nextBpm, detectedBpm: nextBpm }
                    );
                  }}
                  className="w-12 bg-[#111413] border border-[#28362e] rounded px-1 py-0.2 text-[9.5px] text-[#57d99f] font-mono text-right focus:outline-none focus:border-[#57d99f] tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  title="Original audio file BPM"
                />
              </label>
            </div>

            {/* Direct Fade-In, Fade-Out & Sample Gain Faders */}
            <div className="flex items-center gap-2.5 bg-[#121614] px-2.5 py-0.5 rounded border border-[#222c25] text-[9.5px]">
              <label
                className="flex items-center gap-1 text-[#8e9e95] cursor-pointer"
                onDoubleClick={() => onUpdateTrack(selectedTrack.id, { sampleFadeInNorm: 0 })}
                title="Fade In length (double-click label to reset)"
              >
                <span>In</span>
                <input
                  type="range"
                  aria-label="Simpler Fade In"
                  data-testid="simpler-fade-in-slider"
                  min={0}
                  max={0.95}
                  step={0.01}
                  value={sampleFadeInNorm}
                  onChange={(e) => {
                    const clamped = clampNormalizedFades({
                      fadeInNorm: Number(e.target.value),
                      fadeOutNorm: sampleFadeOutNorm,
                      changedEdge: 'in',
                    });
                    onUpdateTrack(selectedTrack.id, {
                      sampleFadeInNorm: clamped.fadeInNorm,
                      sampleFadeOutNorm: clamped.fadeOutNorm,
                    });
                  }}
                  className="w-14 h-1 bg-[#252c28] rounded appearance-none cursor-pointer accent-[#57d99f]"
                />
                <span className="text-[#57d99f] tabular-nums w-9 text-right">{fadeInMs}ms</span>
              </label>

              <label
                className="flex items-center gap-1 text-[#8e9e95] cursor-pointer"
                onDoubleClick={() => onUpdateTrack(selectedTrack.id, { sampleFadeOutNorm: 0 })}
                title="Fade Out length (double-click label to reset)"
              >
                <span>Out</span>
                <input
                  type="range"
                  aria-label="Simpler Fade Out"
                  data-testid="simpler-fade-out-slider"
                  min={0}
                  max={0.95}
                  step={0.01}
                  value={sampleFadeOutNorm}
                  onChange={(e) => {
                    const clamped = clampNormalizedFades({
                      fadeInNorm: sampleFadeInNorm,
                      fadeOutNorm: Number(e.target.value),
                      changedEdge: 'out',
                    });
                    onUpdateTrack(selectedTrack.id, {
                      sampleFadeInNorm: clamped.fadeInNorm,
                      sampleFadeOutNorm: clamped.fadeOutNorm,
                    });
                  }}
                  className="w-14 h-1 bg-[#252c28] rounded appearance-none cursor-pointer accent-[#57d99f]"
                />
                <span className="text-[#57d99f] tabular-nums w-9 text-right">{fadeOutMs}ms</span>
              </label>

              <label
                className="flex items-center gap-1 text-[#8e9e95] cursor-pointer"
                onDoubleClick={() => onUpdateTrack(selectedTrack.id, { sampleGain: 1.0 })}
                title="Sample Clip Gain (-24 to +3.5 dB, double-click label to reset to 0 dB)"
              >
                <span>Gain</span>
                <input
                  type="range"
                  aria-label="Simpler Sample Gain"
                  data-testid="simpler-gain-slider"
                  min={-24}
                  max={3.5}
                  step={0.1}
                  value={sampleGain <= 0.002 ? -24 : Math.max(-24, Math.min(3.5, gainLinearToDb(sampleGain)))}
                  onChange={(e) => {
                    const db = Number(e.target.value);
                    onUpdateTrack(selectedTrack.id, {
                      sampleGain: db <= -23.9 ? 0 : dbToGainLinear(db, 1.5),
                    });
                  }}
                  className="w-14 h-1 bg-[#252c28] rounded appearance-none cursor-pointer accent-[#57d99f]"
                />
                <span className="text-[#57d99f] tabular-nums w-12 text-right">
                  {formatGainDbLabel(sampleGain)}
                </span>
              </label>
            </div>
          </div>

          <button
            onClick={() => {
              updateAudioSettingsSynced(
                {
                  sampleTrimStart: 0,
                  sampleTrimEnd: 1,
                  sampleFadeInNorm: 0,
                  sampleFadeOutNorm: 0,
                  sampleGain: 1,
                  samplePitchSemitones: 0,
                  fx: { ...selectedTrack.fx, pitchSemitones: 0 },
                },
                {
                  trimStart: 0,
                  trimEnd: 1,
                  pitchSemitones: 0,
                  fineTuneCents: 0,
                  warpToProjectBpm: false,
                }
              );
            }}
            className="flex items-center gap-1 px-2 py-0.5 rounded text-[10px] text-[#8e9e95] hover:text-[#57d99f] hover:bg-[#202723] transition-colors"
            title="Reset Start, End, Pitch, Fades & Gain to defaults"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset Slice</span>
          </button>
        </div>
      </div>

      {/* Expandable Bottom Audio Clip Envelopes & Relative Modulation Drawer */}
      <ClipEnvelopesDrawer
        contextKind="audio"
        track={selectedTrack}
        universalKnobs={universalKnobs}
        clipEnvelopes={clipEnvelopes}
        onChangeClipEnvelopes={setClipEnvelopes}
        editorState={editorState}
        onChangeEditorState={setEditorState}
        totalBeats={resolvedClipDurationBeats}
        clipDurationBeats={resolvedClipDurationBeats}
        audioViewStart={clampedViewStart}
        audioViewEnd={viewEnd}
        isExpanded={isAudioEnvelopeExpanded}
        onToggleExpanded={() => {
          const next = !isAudioEnvelopeExpanded;
          setIsAudioEnvelopeExpanded(next);
          setEditorState({ isExpanded: next });
        }}
        drawerHeightPx={audioEnvelopeHeightPx}
        onStartResizeHeight={(e) => {
          audioEnvResizeStartY.current = e.clientY;
          audioEnvStartH.current = audioEnvelopeHeightPx;
          setIsResizingAudioEnv(true);
        }}
      />
    </div>
  );
};
