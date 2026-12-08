import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AudioEngine } from '../audio/AudioEngine';
import {
  NoteBlob,
  PitchBlobHandleHit,
  PitchChordSlot,
  PitchEditorMacros,
  PitchEditorTool,
  PitchScaleConfig,
  PitchSubMode,
} from '../types/pitchEditor';
import {
  applyFreehandPitchCurveToBlobs,
  applyScaleBrushToBlobs,
  evaluateBlobEffectiveTrace,
  EvaluatedTraceSample,
  formatMidiNoteLabel,
  getChordAtTimeSec,
  getVisibleNoteBlobs,
  glueAdjacentBlobs,
  hzToMidiWithRef,
  isMidiNoteInPitchScale,
  midiToHzWithRef,
  moveBlobsPitch,
  parseChordSymbol,
  removeTimeAnchorPin,
  slipBlobInternalPhase,
  snapMidiToPitchScale,
  splitBlobAtTime,
  stretchBlobTimingWithElasticity,
  upsertTimeAnchorPin,
} from '../utils/pitchEditorMath';
import {
  clampPitchCamera,
  computeCursorAnchoredCameraTarget,
  computePlayheadFollowScrollLeft,
  dampValue,
  PitchCameraBounds,
  PitchCameraState,
  sampleTraceMidiAtTime,
  stepPitchCamera,
  strokeSmoothQuadraticPath,
  traceSmoothOrganicBlobBody,
  XYPoint,
} from '../utils/pitchMotionMath';

const MIN_MIDI = 12; // C0
const MAX_MIDI = 108; // C8
const TOTAL_ROWS = MAX_MIDI - MIN_MIDI + 1; // 97 rows
const PIANO_RAIL_WIDTH = 76;
const CENT_RULER_WIDTH = 16;
const CHORD_HEADER_HEIGHT = 22;

const CHORD_QUICK_PALETTE = [
  'Cmaj7',
  'Am7',
  'Fmaj7',
  'G6',
  'Dm7',
  'Em7',
  'G7',
  'BbMaj7',
  'Fm7',
  'Cm7',
  'AbMaj7',
  'Gm7',
];

function isBlackKey(midi: number): boolean {
  const pc = ((midi % 12) + 12) % 12;
  return pc === 1 || pc === 3 || pc === 6 || pc === 8 || pc === 10;
}

export interface PitchEditorCanvasProps {
  clipId: string;
  bufferId?: string;
  durationSec: number;
  startBeat: number;
  bpm: number;
  blobs: NoteBlob[];
  ghostBlobs: NoteBlob[];
  selectedBlobIds: Set<string>;
  hoveredBlobId: string | null;
  macros: PitchEditorMacros;
  scaleConfig: PitchScaleConfig;
  chordProgression: PitchChordSlot[];
  activeTool: PitchEditorTool;
  tool2SubMode: PitchSubMode;
  pencilSmoothing: number;
  slavedSync: boolean;
  loopSelection: boolean;
  auditionEnabled: boolean;
  noteAssignmentMode: boolean;
  isPlaying: boolean;
  accentColor: string;
  onSelectBlobs: (ids: Set<string>) => void;
  onHoverBlob: (blobId: string | null) => void;
  onBeginBlobMutation: () => void;
  onChangeBlobs: (nextBlobs: NoteBlob[], commitUndo?: boolean) => void;
  onChangeChordProgression: (next: PitchChordSlot[]) => void;
  onAuditionMidiNote: (midi: number) => void;
}

export const PitchEditorCanvas: React.FC<PitchEditorCanvasProps> = ({
  bufferId,
  durationSec,
  startBeat,
  bpm,
  blobs,
  ghostBlobs,
  selectedBlobIds,
  hoveredBlobId,
  macros,
  scaleConfig,
  chordProgression,
  activeTool,
  tool2SubMode,
  pencilSmoothing,
  slavedSync,
  loopSelection,
  auditionEnabled,
  noteAssignmentMode,
  isPlaying,
  accentColor,
  onSelectBlobs,
  onHoverBlob,
  onBeginBlobMutation,
  onChangeBlobs,
  onChangeChordProgression,
  onAuditionMidiNote,
}) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const gridCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const blobCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pianoCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const minimapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const offscreenGridRef = useRef<HTMLCanvasElement | null>(null);
  const gridCacheKeyRef = useRef<string>('');
  const chordStripInnerRef = useRef<HTMLDivElement | null>(null);

  const safeDurationSec = Math.max(2, durationSec || 8);
  const initialScrollTop = Math.max(0, (MAX_MIDI - 68) * 14);

  // Damped 60 FPS Camera State
  const camCurrentRef = useRef<PitchCameraState>({
    pxPerSec: 150,
    rowHeightPx: 14,
    scrollLeft: 0,
    scrollTop: initialScrollTop,
  });
  const camTargetRef = useRef<PitchCameraState>({ ...camCurrentRef.current });

  const [displayZoom, setDisplayZoom] = useState<{ pxPerSec: number; rowHeightPx: number }>({
    pxPerSec: 150,
    rowHeightPx: 14,
  });
  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>({ w: 860, h: 250 });

  const [hoveredHandle, setHoveredHandle] = useState<PitchBlobHandleHit | null>(null);
  const [hoveredPianoMidi, setHoveredPianoMidi] = useState<number | null>(null);
  const hoveredPianoMidiRef = useRef<number | null>(null);
  hoveredPianoMidiRef.current = hoveredPianoMidi;
  const [editingChordId, setEditingChordId] = useState<string | null>(null);
  const [activeChordIdx, setActiveChordIdx] = useState<number>(0);

  // Dynamic overlay refs for 0-lag 60fps cursor tracking & drags
  const marqueeRectRef = useRef<{ x1: number; y1: number; x2: number; y2: number } | null>(null);
  const pencilTrailRef = useRef<Array<{ timeSec: number; midiPitch: number }>>([]);
  const brushCursorRef = useRef<{ timeSec: number; midi: number } | null>(null);
  const bladeHoverRef = useRef<{ timeSec: number; blobId: string | null; isGlue: boolean } | null>(null);
  const liveDragBlobsRef = useRef<NoteBlob[] | null>(null);
  const draggingTargetIdsRef = useRef<Set<string> | null>(null);
  const blobHoverBlendRef = useRef<Map<string, number>>(new Map());
  const manualScrollLockUntilRef = useRef<number>(0);
  const lastHoveredBlobIdRef = useRef<string | null>(null);
  const lastHoveredHandleKeyRef = useRef<string>('');
  const smoothPlayheadBeatRef = useRef<number | null>(null);
  const smoothedPlayheadXRef = useRef<number | null>(null);
  const activePlayheadPitchMidiRef = useRef<number | null>(null);

  const audioEngine = AudioEngine.getInstance();

  const getBounds = useCallback(
    (vp = viewportSize): PitchCameraBounds => ({
      minPxPerSec: 40,
      maxPxPerSec: 480,
      minRowHeight: 9,
      maxRowHeight: 28,
      durationSec: safeDurationSec,
      totalRows: TOTAL_ROWS,
      viewportW: vp.w,
      viewportH: vp.h,
    }),
    [safeDurationSec, viewportSize]
  );

  const resolvedAccent = useMemo(() => {
    if (typeof window === 'undefined') return accentColor || '#57d99f';
    const cssVar = getComputedStyle(document.documentElement).getPropertyValue('--daw-accent').trim();
    return cssVar || accentColor || '#57d99f';
  }, [accentColor]);

  // Measure canvas wrapper dimensions with ResizeObserver for 1:1 device-pixel crispness
  useEffect(() => {
    const wrap = canvasWrapRef.current;
    const el = viewportRef.current;
    if (!wrap && !el) return;
    const updateSize = () => {
      if (wrap) {
        const rect = wrap.getBoundingClientRect();
        if (rect.width >= 16 && rect.height >= 16) {
          setViewportSize((prev) =>
            Math.abs(prev.w - rect.width) < 0.5 && Math.abs(prev.h - rect.height) < 0.5
              ? prev
              : { w: rect.width, h: rect.height }
          );
          return;
        }
      }
      if (el) {
        const w = Math.max(64, el.clientWidth - PIANO_RAIL_WIDTH);
        const h = Math.max(48, el.clientHeight - CHORD_HEADER_HEIGHT - 18);
        setViewportSize({ w, h });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    if (wrap) ro.observe(wrap);
    if (el) ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Center vertical scroll around active melodic blobs on open
  useEffect(() => {
    if (blobs.length === 0) return;
    const melodic = blobs.filter((b) => !b.isSibilant);
    const avgMidi =
      melodic.length > 0
        ? melodic.reduce((s, b) => s + b.targetMidiNote, 0) / melodic.length
        : 60;
    const curCam = camTargetRef.current;
    const bounds = getBounds();
    const desiredTop = Math.max(
      0,
      (MAX_MIDI - avgMidi + 0.5) * curCam.rowHeightPx - bounds.viewportH * 0.45
    );
    const clamped = clampPitchCamera({ ...curCam, scrollTop: desiredTop }, bounds);
    camTargetRef.current = clamped;
    if (Math.abs(camCurrentRef.current.scrollTop - clamped.scrollTop) > 120) {
      camCurrentRef.current = {
        ...camCurrentRef.current,
        scrollTop: clamped.scrollTop + (camCurrentRef.current.scrollTop - clamped.scrollTop) * 0.25,
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blobs.length > 0]);

  const timeToX = useCallback((tSec: number) => {
    const c = camCurrentRef.current;
    return tSec * c.pxPerSec - c.scrollLeft;
  }, []);
  const xToTime = useCallback((xPx: number) => {
    const c = camCurrentRef.current;
    return Math.max(0, (xPx + c.scrollLeft) / c.pxPerSec);
  }, []);

  const midiToY = useCallback((midiFloat: number) => {
    const c = camCurrentRef.current;
    return (MAX_MIDI - midiFloat) * c.rowHeightPx - c.scrollTop;
  }, []);
  const yToMidi = useCallback((yPx: number) => {
    const c = camCurrentRef.current;
    return Math.max(MIN_MIDI, Math.min(MAX_MIDI, MAX_MIDI - (yPx + c.scrollTop) / c.rowHeightPx));
  }, []);

  // Memoize sorted blobs & evaluated pitch traces
  const sortedAndEvaluated = useMemo(() => {
    const sorted = [...blobs].sort((a, b) => a.startTime - b.startTime);
    const traceMap = new Map<string, EvaluatedTraceSample[]>();
    const neighborMap = new Map<string, { prev: NoteBlob | null; next: NoteBlob | null }>();
    for (let i = 0; i < sorted.length; i++) {
      const b = sorted[i];
      const prev = i > 0 ? sorted[i - 1] : null;
      const next = i < sorted.length - 1 ? sorted[i + 1] : null;
      neighborMap.set(b.id, { prev, next });
      if (!b.isSibilant) {
        traceMap.set(b.id, evaluateBlobEffectiveTrace(b, prev, next, macros, scaleConfig));
      }
    }
    return { sorted, traceMap, neighborMap };
  }, [blobs, macros, scaleConfig]);

  const dragTraceCacheRef = useRef<{
    blobsRef: NoteBlob[] | null;
    sorted: NoteBlob[];
    traceMap: Map<string, EvaluatedTraceSample[]>;
  }>({
    blobsRef: null,
    sorted: [],
    traceMap: new Map(),
  });

  const drawStateRef = useRef({
    blobs,
    sortedAndEvaluated,
    ghostBlobs,
    selectedBlobIds,
    hoveredBlobId,
    hoveredHandle,
    macros,
    scaleConfig,
    chordProgression,
    activeTool,
    tool2SubMode,
    slavedSync,
    loopSelection,
    isPlaying,
    bpm,
    startBeat,
    viewportSize,
    resolvedAccent,
    getBounds,
  });

  drawStateRef.current = {
    blobs,
    sortedAndEvaluated,
    ghostBlobs,
    selectedBlobIds,
    hoveredBlobId,
    hoveredHandle,
    macros,
    scaleConfig,
    chordProgression,
    activeTool,
    tool2SubMode,
    slavedSync,
    loopSelection,
    isPlaying,
    bpm,
    startBeat,
    viewportSize,
    resolvedAccent,
    getBounds,
  };

  // Adaptive hit-testing that prioritizes edge-stretch vs body vs corner micro-handles cleanly
  const hitTestPoint = useCallback(
    (localX: number, localY: number, altKey: boolean): PitchBlobHandleHit | null => {
      const cam = camCurrentRef.current;
      const worldTime = xToTime(localX);
      const minTime = xToTime(0) - 0.5;
      const maxTime = xToTime(viewportSize.w) + 0.5;
      const minMidi = yToMidi(viewportSize.h) - 2;
      const maxMidi = yToMidi(0) + 2;
      const sourceBlobs = liveDragBlobsRef.current || blobs;
      const visible = getVisibleNoteBlobs(sourceBlobs, minTime, maxTime, minMidi, maxMidi);

      // Blade glue detection near boundary between two adjacent blobs when Alt held
      if (activeTool === 'blade' && altKey) {
        for (let i = 0; i < visible.length; i++) {
          const b = visible[i];
          const bEndX = timeToX(b.startTime + b.duration);
          const cy = midiToY(b.targetMidiNote + b.centsOffset / 100) + cam.rowHeightPx * 0.5;
          if (Math.abs(localX - bEndX) <= 11 && Math.abs(localY - cy) <= cam.rowHeightPx * 1.5) {
            const neighbor = visible.find(
              (other) => other.id !== b.id && Math.abs(other.startTime - (b.startTime + b.duration)) < 0.08
            );
            if (neighbor) {
              return { blobId: b.id, handleType: 'splitBoundary', neighborBlobId: neighbor.id };
            }
          }
        }
      }

      for (let i = visible.length - 1; i >= 0; i--) {
        const b = visible[i];
        const bx = timeToX(b.startTime);
        const bw = Math.max(16, b.duration * cam.pxPerSec);
        const centerMidi = b.targetMidiNote + b.centsOffset / 100;
        const centerY = midiToY(centerMidi) + cam.rowHeightPx * 0.5;
        const gainHBoost = Math.max(0.55, Math.min(1.65, Math.pow(10, (b.gainDb || 0) / 36)));
        const halfH = Math.max(10, cam.rowHeightPx * 0.92 * gainHBoost);

        if (localX < bx - 8 || localX > bx + bw + 11 || localY < centerY - halfH - 8 || localY > centerY + halfH + 8) {
          continue;
        }

        // Check Time-Warp Anchor Pins first
        for (const pin of b.timeAnchors) {
          const px = timeToX(pin.targetTimeSec);
          if (Math.hypot(localX - px, localY - centerY) <= 7.5) {
            return { blobId: b.id, handleType: 'timeAnchor', anchorId: pin.id };
          }
        }

        if (activeTool === 'smart') {
          const showCornerMicroHandles = bw >= 38;
          if (showCornerMicroHandles) {
            if (Math.hypot(localX - (bx + 5), localY - (centerY - halfH + 2)) <= 6.5) {
              return { blobId: b.id, handleType: 'rampIn' };
            }
            if (Math.hypot(localX - (bx + bw - 5), localY - (centerY - halfH + 2)) <= 6.5) {
              return { blobId: b.id, handleType: 'rampOut' };
            }
            if (Math.hypot(localX - (bx + 6), localY - (centerY + halfH - 2)) <= 6.5) {
              return { blobId: b.id, handleType: 'vibratoLeft' };
            }
            if (Math.hypot(localX - (bx + bw - 6), localY - (centerY + halfH - 2)) <= 6.5) {
              return { blobId: b.id, handleType: 'vibratoRight' };
            }
          }
          if (bw >= 24) {
            if (Math.hypot(localX - (bx + bw * 0.5), localY - (centerY - halfH)) <= 6.5) {
              return { blobId: b.id, handleType: 'topGain' };
            }
            if (Math.hypot(localX - (bx + bw * 0.5), localY - (centerY + halfH)) <= 7) {
              return { blobId: b.id, handleType: 'bottomSlip' };
            }
          }
          if (Math.hypot(localX - (bx + bw + 6), localY - centerY) <= 6.5) {
            return { blobId: b.id, handleType: 'formantRight' };
          }
          const edgeHitW = bw < 26 ? 3.5 : 5.5;
          if (Math.abs(localX - bx) <= edgeHitW) {
            return { blobId: b.id, handleType: 'left' };
          }
          if (Math.abs(localX - (bx + bw)) <= edgeHitW) {
            return { blobId: b.id, handleType: 'right' };
          }
        }

        if (worldTime >= b.startTime - 0.04 && worldTime <= b.startTime + b.duration + 0.04) {
          return { blobId: b.id, handleType: 'body' };
        }
      }
      return null;
    },
    [activeTool, blobs, midiToY, timeToX, viewportSize.h, viewportSize.w, xToTime, yToMidi]
  );

  // Non-passive wheel listener for cursor-anchored zoom + inertial pan
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const handleNativeWheel = (e: WheelEvent) => {
      const rect = el.getBoundingClientRect();
      const anchorX = Math.max(0, e.clientX - rect.left - PIANO_RAIL_WIDTH);
      const anchorY = Math.max(0, e.clientY - rect.top - CHORD_HEADER_HEIGHT);
      const bounds = getBounds();
      const target = camTargetRef.current;

      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        if (Math.abs(e.deltaY) >= Math.abs(e.deltaX)) {
          const factor = Math.exp(-e.deltaY * 0.0022);
          camTargetRef.current = computeCursorAnchoredCameraTarget(
            target,
            target.pxPerSec * factor,
            target.rowHeightPx,
            anchorX,
            anchorY,
            MAX_MIDI,
            bounds
          );
        } else {
          const rowDelta = -e.deltaX * 0.03;
          camTargetRef.current = computeCursorAnchoredCameraTarget(
            target,
            target.pxPerSec,
            target.rowHeightPx + rowDelta,
            anchorX,
            anchorY,
            MAX_MIDI,
            bounds
          );
        }
        return;
      }

      e.preventDefault();
      manualScrollLockUntilRef.current = performance.now() + 2400;

      if (e.shiftKey) {
        camTargetRef.current = clampPitchCamera(
          { ...target, scrollLeft: target.scrollLeft + e.deltaY * 0.9 },
          bounds
        );
      } else {
        camTargetRef.current = clampPitchCamera(
          {
            ...target,
            scrollLeft: target.scrollLeft + e.deltaX * 0.9,
            scrollTop: target.scrollTop + e.deltaY * 0.9,
          },
          bounds
        );
      }
    };

    el.addEventListener('wheel', handleNativeWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleNativeWheel);
  }, [getBounds]);

  // Master 60 FPS Render Loop: Offscreen Cached Grid + Organic Blobs + Dual Traces + 60 FPS Piano Rail + Mini-Map Overview
  useEffect(() => {
    let rafId: number | null = null;
    let lastTimestamp = performance.now();
    let lastDrawnGridBlitKey = '';
    let lastReactSyncMs = 0;

    const renderFrame = (now: number) => {
      const dtSec = Math.max(0.001, Math.min(0.05, (now - lastTimestamp) / 1000));
      lastTimestamp = now;

      const s = drawStateRef.current;
      const bounds = s.getBounds(s.viewportSize);

      // Slaved Playhead & Gentle Auto-Follow
      let localPlayheadSec: number | null = null;
      if (s.slavedSync) {
        const secPerBeat = 60 / Math.max(40, s.bpm || 120);
        const rawBeat = audioEngine.getExactContinuousBeat();
        if (!s.isPlaying || smoothPlayheadBeatRef.current === null || Math.abs(rawBeat - smoothPlayheadBeatRef.current) > 1.5) {
          smoothPlayheadBeatRef.current = rawBeat;
        } else {
          smoothPlayheadBeatRef.current = dampValue(smoothPlayheadBeatRef.current, rawBeat, 32, dtSec, 1e-4);
        }
        localPlayheadSec = (smoothPlayheadBeatRef.current - s.startBeat) * secPerBeat;

        if (s.isPlaying && localPlayheadSec >= 0 && localPlayheadSec <= safeDurationSec + 0.25 && now > manualScrollLockUntilRef.current) {
          const worldW = Math.max(bounds.viewportW, Math.ceil(bounds.durationSec * camTargetRef.current.pxPerSec) + 120);
          const maxLeft = Math.max(0, worldW - bounds.viewportW);
          const desiredLeft = computePlayheadFollowScrollLeft(
            camTargetRef.current.scrollLeft,
            localPlayheadSec,
            camTargetRef.current.pxPerSec,
            bounds.viewportW,
            maxLeft
          );
          if (Math.abs(desiredLeft - camTargetRef.current.scrollLeft) > 0.5) {
            camTargetRef.current = {
              ...camTargetRef.current,
              scrollLeft: dampValue(camTargetRef.current.scrollLeft, desiredLeft, 7.5, dtSec, 0.2),
            };
          }
        }
      }

      // Step Damped Camera
      const stepped = stepPitchCamera(camCurrentRef.current, camTargetRef.current, bounds, dtSec, 22);
      const cam = stepped.camera;
      camCurrentRef.current = cam;

      // GPU-synced chord progression header
      if (chordStripInnerRef.current) {
        chordStripInnerRef.current.style.transform = `translate3d(${(-cam.scrollLeft).toFixed(2)}px, 0, 0)`;
      }

      // Throttled zoom readout & active chord slot sync (~15Hz)
      if (now - lastReactSyncMs > 66 || stepped.settled) {
        const roundedPx = Math.round(cam.pxPerSec);
        const roundedRow = Math.round(cam.rowHeightPx * 10) / 10;
        setDisplayZoom((prev) =>
          prev.pxPerSec === roundedPx && prev.rowHeightPx === roundedRow
            ? prev
            : { pxPerSec: roundedPx, rowHeightPx: roundedRow }
        );
        const lookTime = (cam.scrollLeft + bounds.viewportW * 0.25) / cam.pxPerSec;
        const cSlot = getChordAtTimeSec(s.chordProgression, lookTime);
        const cIdx = cSlot ? s.chordProgression.findIndex((c) => c.id === cSlot.id) : 0;
        if (cIdx >= 0) {
          setActiveChordIdx((prev) => (prev === cIdx ? prev : cIdx));
        }
        lastReactSyncMs = now;
      }

      const dpr = typeof window !== 'undefined' ? Math.min(2.5, window.devicePixelRatio || 1) : 1;
      const gridCanvas = gridCanvasRef.current;
      const blobCanvas = blobCanvasRef.current;
      const wrapRect = (canvasWrapRef.current || blobCanvas)?.getBoundingClientRect();
      const w = wrapRect && wrapRect.width >= 16 ? wrapRect.width : s.viewportSize.w;
      const h = wrapRect && wrapRect.height >= 16 ? wrapRect.height : s.viewportSize.h;

      if (!gridCanvas || !blobCanvas || w <= 0 || h <= 0) {
        rafId = requestAnimationFrame(renderFrame);
        return;
      }

      const pxW = Math.max(16, Math.round(w * dpr));
      const pxH = Math.max(16, Math.round(h * dpr));
      const scaleX = pxW / w;
      const scaleY = pxH / h;
      if (gridCanvas.width !== pxW || gridCanvas.height !== pxH) {
        gridCanvas.width = pxW;
        gridCanvas.height = pxH;
        blobCanvas.width = pxW;
        blobCanvas.height = pxH;
        lastDrawnGridBlitKey = '';
      }

      // 1. Cached Offscreen Grid Layer (Surgical Studio Backdrop)
      const cacheKey = [
        pxW,
        pxH,
        cam.pxPerSec.toFixed(2),
        cam.rowHeightPx.toFixed(2),
        cam.scrollLeft.toFixed(2),
        cam.scrollTop.toFixed(2),
        s.scaleConfig.root,
        s.scaleConfig.scaleId,
        s.scaleConfig.highlightInScale ? 1 : 0,
        s.chordProgression.map((c) => `${c.label}:${c.startTimeSec}`).join('|'),
      ].join(':');

      if (!offscreenGridRef.current) {
        offscreenGridRef.current = document.createElement('canvas');
      }
      const off = offscreenGridRef.current;
      if (off.width !== gridCanvas.width || off.height !== gridCanvas.height || gridCacheKeyRef.current !== cacheKey) {
        off.width = gridCanvas.width;
        off.height = gridCanvas.height;
        gridCacheKeyRef.current = cacheKey;

        const gctx = off.getContext('2d');
        if (gctx) {
          gctx.save();
          gctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
          gctx.fillStyle = '#080c0a';
          gctx.fillRect(0, 0, w, h);

          const startMidi = Math.min(MAX_MIDI, Math.ceil(MAX_MIDI - cam.scrollTop / cam.rowHeightPx) + 1);
          const endMidi = Math.max(MIN_MIDI, Math.floor(MAX_MIDI - (cam.scrollTop + h) / cam.rowHeightPx) - 1);

          for (let midi = startMidi; midi >= endMidi; midi--) {
            const ry = (MAX_MIDI - midi) * cam.rowHeightPx - cam.scrollTop;
            const inScale = isMidiNoteInPitchScale(midi, s.scaleConfig);
            const black = isBlackKey(midi);
            const isC = midi % 12 === 0;

            if (s.scaleConfig.highlightInScale) {
              gctx.fillStyle = inScale
                ? black
                  ? 'rgba(87, 217, 159, 0.048)'
                  : 'rgba(87, 217, 159, 0.075)'
                : black
                ? 'rgba(4, 7, 6, 0.78)'
                : 'rgba(255, 255, 255, 0.012)';
            } else {
              gctx.fillStyle = black ? 'rgba(0, 0, 0, 0.25)' : 'rgba(255, 255, 255, 0.018)';
            }
            gctx.fillRect(0, ry, w, cam.rowHeightPx);

            // Pitch center hairline + row separator
            gctx.strokeStyle = isC ? 'rgba(87, 217, 159, 0.24)' : 'rgba(255, 255, 255, 0.042)';
            gctx.lineWidth = 1;
            const lineY = Math.round(ry + cam.rowHeightPx) - 0.5;
            gctx.beginPath();
            gctx.moveTo(0, lineY);
            gctx.lineTo(w, lineY);
            gctx.stroke();
          }

          // Subtle Chord-Tone Lane Highlights
          const secPerBeat = 60 / Math.max(40, s.bpm || 120);
          for (const slot of s.chordProgression) {
            const sx = slot.startTimeSec * cam.pxPerSec - cam.scrollLeft;
            const sw = slot.durationSec * cam.pxPerSec;
            if (sx + sw < 0 || sx > w) continue;
            const cxStart = Math.max(0, sx);
            const cxEnd = Math.min(w, sx + sw);
            if (cxEnd <= cxStart) continue;

            for (let midi = startMidi; midi >= endMidi; midi--) {
              const pc = ((midi % 12) + 12) % 12;
              if (slot.chordToneSemitones.includes(pc)) {
                const ry = (MAX_MIDI - midi) * cam.rowHeightPx - cam.scrollTop;
                gctx.fillStyle =
                  pc === slot.root ? 'rgba(56, 189, 248, 0.07)' : 'rgba(56, 189, 248, 0.03)';
                gctx.fillRect(cxStart, ry + 1, cxEnd - cxStart, Math.max(1, cam.rowHeightPx - 2));
              }
            }
          }

          // Vertical Beat & Sub-Beat Grid Lines
          const minT = cam.scrollLeft / cam.pxPerSec;
          const maxT = (cam.scrollLeft + w) / cam.pxPerSec;
          const firstBeat = Math.max(0, Math.floor(minT / secPerBeat));
          const lastBeat = Math.ceil(maxT / secPerBeat);

          for (let beat = firstBeat; beat <= lastBeat; beat++) {
            const tx = beat * secPerBeat * cam.pxPerSec - cam.scrollLeft;
            const crispX = Math.round(tx) + 0.5;
            const isBar = beat % 4 === 0;
            gctx.strokeStyle = isBar ? 'rgba(255, 255, 255, 0.14)' : 'rgba(255, 255, 255, 0.045)';
            gctx.lineWidth = 1;
            gctx.beginPath();
            gctx.moveTo(crispX, 0);
            gctx.lineTo(crispX, h);
            gctx.stroke();

            if (cam.pxPerSec * secPerBeat >= 72) {
              const halfX = Math.round((beat + 0.5) * secPerBeat * cam.pxPerSec - cam.scrollLeft) + 0.5;
              gctx.strokeStyle = 'rgba(255, 255, 255, 0.022)';
              gctx.beginPath();
              gctx.moveTo(halfX, 0);
              gctx.lineTo(halfX, h);
              gctx.stroke();
            }

            if (isBar) {
              for (let midi = startMidi; midi >= endMidi; midi--) {
                if (midi % 12 === 0) {
                  const cy = (MAX_MIDI - midi) * cam.rowHeightPx - cam.scrollTop + cam.rowHeightPx * 0.5;
                  gctx.fillStyle = 'rgba(155, 226, 143, 0.22)';
                  gctx.beginPath();
                  gctx.arc(tx, cy, 1.3, 0, Math.PI * 2);
                  gctx.fill();
                }
              }
            }
          }
          gctx.restore();
        }
      }

      if (lastDrawnGridBlitKey !== cacheKey) {
        const mainGridCtx = gridCanvas.getContext('2d');
        if (mainGridCtx) {
          mainGridCtx.clearRect(0, 0, gridCanvas.width, gridCanvas.height);
          mainGridCtx.drawImage(off, 0, 0);
          lastDrawnGridBlitKey = cacheKey;
        }
      }

      // 2. Dynamic Foreground Canvas (Blobs, Original+Corrected Traces, Handles, Playhead)
      const ctx = blobCanvas.getContext('2d');
      const dragBlobs = liveDragBlobsRef.current;
      let sortedBlobs: NoteBlob[] = s.sortedAndEvaluated.sorted;
      let traceMap: Map<string, EvaluatedTraceSample[]> = s.sortedAndEvaluated.traceMap;

      if (dragBlobs) {
        if (dragTraceCacheRef.current.blobsRef !== dragBlobs) {
          const sorted = [...dragBlobs].sort((a, b) => a.startTime - b.startTime);
          const map = new Map<string, EvaluatedTraceSample[]>();
          for (let i = 0; i < sorted.length; i++) {
            const b = sorted[i];
            if (!b.isSibilant) {
              map.set(
                b.id,
                evaluateBlobEffectiveTrace(
                  b,
                  i > 0 ? sorted[i - 1] : null,
                  i < sorted.length - 1 ? sorted[i + 1] : null,
                  s.macros,
                  s.scaleConfig
                )
              );
            }
          }
          dragTraceCacheRef.current = { blobsRef: dragBlobs, sorted, traceMap: map };
        }
        sortedBlobs = dragTraceCacheRef.current.sorted;
        traceMap = dragTraceCacheRef.current.traceMap;
      }

      let activePlayheadPitchMidi: number | null = null;

      if (ctx) {
        ctx.save();
        ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
        ctx.clearRect(0, 0, w, h);

        const minT = cam.scrollLeft / cam.pxPerSec - 0.5;
        const maxT = (cam.scrollLeft + w) / cam.pxPerSec + 0.5;
        const minM = MAX_MIDI - (cam.scrollTop + h) / cam.rowHeightPx - 2;
        const maxM = MAX_MIDI - cam.scrollTop / cam.rowHeightPx + 2;

        // Magnetic row highlight when dragging pitch or hovering piano key
        if (dragBlobs && draggingTargetIdsRef.current && draggingTargetIdsRef.current.size > 0) {
          for (const b of sortedBlobs) {
            if (draggingTargetIdsRef.current.has(b.id)) {
              const rowY = (MAX_MIDI - b.targetMidiNote) * cam.rowHeightPx - cam.scrollTop;
              ctx.fillStyle = 'rgba(87, 217, 159, 0.1)';
              ctx.fillRect(0, rowY, w, cam.rowHeightPx);
              ctx.strokeStyle = 'rgba(87, 217, 159, 0.34)';
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.moveTo(0, rowY + cam.rowHeightPx * 0.5);
              ctx.lineTo(w, rowY + cam.rowHeightPx * 0.5);
              ctx.stroke();
              break;
            }
          }
        } else if (hoveredPianoMidiRef.current !== null) {
          const rowY = (MAX_MIDI - hoveredPianoMidiRef.current) * cam.rowHeightPx - cam.scrollTop;
          ctx.fillStyle = 'rgba(87, 217, 159, 0.065)';
          ctx.fillRect(0, rowY, w, cam.rowHeightPx);
        }

        // Ghost Reference Track Blobs
        const visibleGhost = getVisibleNoteBlobs(s.ghostBlobs, minT, maxT, minM, maxM);
        for (const gb of visibleGhost) {
          const gx = gb.startTime * cam.pxPerSec - cam.scrollLeft;
          const gw = Math.max(8, gb.duration * cam.pxPerSec);
          const gy = (MAX_MIDI - (gb.targetMidiNote + gb.centsOffset / 100)) * cam.rowHeightPx - cam.scrollTop;
          ctx.fillStyle = 'rgba(167, 139, 250, 0.12)';
          ctx.strokeStyle = 'rgba(167, 139, 250, 0.38)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect(gx, gy + 1, gw, Math.max(6, cam.rowHeightPx - 2), 4);
          ctx.fill();
          ctx.stroke();
        }

        // Loop Selection Region Band
        if (s.loopSelection && s.selectedBlobIds.size > 0) {
          let lMin = Infinity;
          let lMax = -Infinity;
          for (const b of sortedBlobs) {
            if (s.selectedBlobIds.has(b.id)) {
              lMin = Math.min(lMin, b.startTime);
              lMax = Math.max(lMax, b.startTime + b.duration);
            }
          }
          if (lMax > lMin) {
            const lx = lMin * cam.pxPerSec - cam.scrollLeft;
            const lw = (lMax - lMin) * cam.pxPerSec;
            ctx.fillStyle = 'rgba(56, 189, 248, 0.06)';
            ctx.fillRect(lx, 0, lw, h);
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.42)';
            ctx.setLineDash([4, 3]);
            ctx.strokeRect(lx + 0.5, 0.5, lw, h - 1);
            ctx.setLineDash([]);
          }
        }

        // Active Note Blobs (Organic Surgical Style)
        const visibleBlobs = getVisibleNoteBlobs(sortedBlobs, minT, maxT, minM, maxM);

        for (let vi = 0; vi < visibleBlobs.length; vi++) {
          const blob = visibleBlobs[vi];
          const bx = blob.startTime * cam.pxPerSec - cam.scrollLeft;
          const bw = Math.max(16, blob.duration * cam.pxPerSec);
          const effCenterMidi = blob.targetMidiNote + blob.centsOffset / 100;
          const centerY = (MAX_MIDI - effCenterMidi) * cam.rowHeightPx - cam.scrollTop + cam.rowHeightPx * 0.5;
          const targetRowCenterY = (MAX_MIDI - blob.targetMidiNote) * cam.rowHeightPx - cam.scrollTop + cam.rowHeightPx * 0.5;
          const gainBoost = Math.max(0.55, Math.min(1.65, Math.pow(10, (blob.gainDb || 0) / 36)));
          const baseHalfH = Math.max(9.5, cam.rowHeightPx * 0.9 * gainBoost);

          const isSelected = s.selectedBlobIds.has(blob.id);
          const isHovered = s.hoveredBlobId === blob.id;

          const prevBlend = blobHoverBlendRef.current.get(blob.id) ?? 0;
          const targetBlend = isSelected ? 1 : isHovered ? 0.92 : 0;
          const blend = dampValue(prevBlend, targetBlend, 24, dtSec, 0.01);
          if (blend > 0.005) blobHoverBlendRef.current.set(blob.id, blend);
          else blobHoverBlendRef.current.delete(blob.id);

          // Subtle 0¢ target center-guide line inside blob (replaces cluttered rectangle box)
          ctx.strokeStyle = isSelected
            ? 'rgba(87, 217, 159, 0.42)'
            : `rgba(255, 255, 255, ${(0.09 + blend * 0.14).toFixed(3)})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(bx + 2, Math.round(targetRowCenterY) + 0.5);
          ctx.lineTo(bx + bw - 2, Math.round(targetRowCenterY) + 0.5);
          ctx.stroke();

          // Smooth Organic Amplitude-Envelope Silhouette
          const env = blob.volumeEnvelope.length >= 2 ? blob.volumeEnvelope : [0.5, 0.85, 0.85, 0.5];
          const upperPts: XYPoint[] = [];
          const lowerPts: XYPoint[] = [];
          for (let k = 0; k < env.length; k++) {
            const u = env.length > 1 ? k / (env.length - 1) : 0;
            const px = bx + u * bw;
            const ampH = Math.max(4, env[k] * baseHalfH);
            upperPts.push({ x: px, y: centerY - ampH });
            lowerPts.push({ x: px, y: centerY + ampH });
          }
          ctx.beginPath();
          traceSmoothOrganicBlobBody(ctx, upperPts, lowerPts);

          if (blob.isSibilant) {
            ctx.fillStyle = isSelected ? 'rgba(251, 191, 36, 0.25)' : `rgba(251, 191, 36, ${(0.12 + blend * 0.08).toFixed(3)})`;
            ctx.fill();
            ctx.save();
            ctx.clip();
            ctx.strokeStyle = 'rgba(251, 191, 36, 0.34)';
            ctx.lineWidth = 1;
            for (let hx = bx - baseHalfH * 2; hx < bx + bw + baseHalfH * 2; hx += 6) {
              ctx.beginPath();
              ctx.moveTo(hx, centerY - baseHalfH);
              ctx.lineTo(hx + baseHalfH * 1.6, centerY + baseHalfH);
              ctx.stroke();
            }
            ctx.restore();
            ctx.strokeStyle = isSelected ? '#fbbf24' : `rgba(251, 191, 36, ${(0.52 + blend * 0.28).toFixed(3)})`;
            ctx.lineWidth = isSelected ? 1.55 : 1 + blend * 0.45;
            ctx.stroke();
          } else {
            const isPolyHarmonic = (blob.voiceIndex || 0) > 0;
            const grad = ctx.createLinearGradient(bx, centerY - baseHalfH, bx, centerY + baseHalfH);
            if (isPolyHarmonic) {
              grad.addColorStop(0, isSelected ? 'rgba(56, 189, 248, 0.44)' : `rgba(56, 189, 248, ${(0.22 + blend * 0.14).toFixed(3)})`);
              grad.addColorStop(1, isSelected ? 'rgba(14, 116, 144, 0.32)' : `rgba(14, 116, 144, ${(0.14 + blend * 0.10).toFixed(3)})`);
            } else {
              grad.addColorStop(0, isSelected ? 'rgba(87, 217, 159, 0.44)' : `rgba(87, 217, 159, ${(0.22 + blend * 0.14).toFixed(3)})`);
              grad.addColorStop(1, isSelected ? 'rgba(16, 185, 129, 0.28)' : `rgba(16, 185, 129, ${(0.11 + blend * 0.10).toFixed(3)})`);
            }
            ctx.fillStyle = grad;
            ctx.fill();
            ctx.strokeStyle = isSelected
              ? s.resolvedAccent
              : blend > 0.1
              ? 'rgba(155, 226, 143, 0.85)'
              : isPolyHarmonic
              ? 'rgba(56, 189, 248, 0.50)'
              : 'rgba(87, 217, 159, 0.52)';
            ctx.lineWidth = isSelected ? 1.65 : 1.05 + blend * 0.45;
            ctx.stroke();

            // Formant shift indicator bar on right edge when non-zero
            if (Math.abs(blob.formantShiftSt || 0) >= 0.1) {
              const fmtBarH = Math.min(baseHalfH * 0.9, Math.abs(blob.formantShiftSt) * 1.4);
              const fmtY = blob.formantShiftSt > 0 ? centerY - fmtBarH : centerY;
              ctx.fillStyle = '#fb7185';
              ctx.fillRect(bx + bw - 2.5, fmtY, 2.5, Math.max(2, fmtBarH));
            }
          }

          // Dual Pitch Trace: Faint Original Detected Contour + Crisp Corrected Contour
          if (!blob.isSibilant) {
            const origPts: XYPoint[] =
              blob.pitchTracePoints.length >= 2
                ? blob.pitchTracePoints.map((pt) => ({
                    x: (blob.startTime + pt.tRelSec) * cam.pxPerSec - cam.scrollLeft,
                    y: (MAX_MIDI - pt.midiPitch) * cam.rowHeightPx - cam.scrollTop + cam.rowHeightPx * 0.5,
                  }))
                : [];
            const detMidi = hzToMidiWithRef(blob.detectedPitchHz, s.scaleConfig.referenceTuneHz);
            if (origPts.length >= 2 && Math.abs(effCenterMidi - detMidi) > 0.08) {
              ctx.save();
              ctx.strokeStyle = 'rgba(226, 232, 240, 0.22)';
              ctx.lineWidth = 1;
              ctx.setLineDash([2, 2]);
              ctx.beginPath();
              strokeSmoothQuadraticPath(ctx, origPts);
              ctx.stroke();
              ctx.restore();
            }

            const trace = traceMap.get(blob.id) || [];
            if (trace.length > 0) {
              if (
                localPlayheadSec !== null &&
                localPlayheadSec >= blob.startTime &&
                localPlayheadSec <= blob.startTime + blob.duration
              ) {
                const tracked = sampleTraceMidiAtTime(trace, localPlayheadSec);
                if (tracked !== null) activePlayheadPitchMidi = tracked;
              }

              const screenPts: XYPoint[] = trace.map((pt) => ({
                x: pt.timeSec * cam.pxPerSec - cam.scrollLeft,
                y: (MAX_MIDI - pt.midiPitch) * cam.rowHeightPx - cam.scrollTop + cam.rowHeightPx * 0.5,
              }));

              ctx.save();
              ctx.lineCap = 'round';
              ctx.lineJoin = 'round';
              ctx.strokeStyle = 'rgba(6, 12, 9, 0.82)';
              ctx.lineWidth = isSelected ? 3.2 : 2.5;
              ctx.beginPath();
              strokeSmoothQuadraticPath(ctx, screenPts);
              ctx.stroke();

              ctx.strokeStyle = isSelected ? '#ffffff' : s.resolvedAccent;
              ctx.lineWidth = isSelected ? 1.85 : 1.4 + blend * 0.3;
              ctx.beginPath();
              strokeSmoothQuadraticPath(ctx, screenPts);
              ctx.stroke();
              ctx.restore();
            }
          }

          // Time-Warp Anchor Pins
          for (const pin of blob.timeAnchors) {
            const px = pin.targetTimeSec * cam.pxPerSec - cam.scrollLeft;
            const isHoverPin = s.hoveredHandle?.blobId === blob.id && s.hoveredHandle.anchorId === pin.id;
            ctx.fillStyle = isHoverPin ? '#ffffff' : '#38bdf8';
            ctx.strokeStyle = '#07110d';
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(px, centerY - 5.5);
            ctx.lineTo(px + 5, centerY);
            ctx.lineTo(px, centerY + 5.5);
            ctx.lineTo(px - 5, centerY);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
          }

          // Note Label (or Breath/SIB tag)
          ctx.font = '600 9px ui-monospace, SFMono-Regular, Menlo, monospace';
          if (bw >= 30) {
            ctx.fillStyle = blob.isSibilant ? 'rgba(253, 230, 138, 0.94)' : 'rgba(241, 248, 244, 0.92)';
            const label = blob.isSibilant ? 'BREATH' : formatMidiNoteLabel(blob.targetMidiNote);
            ctx.fillText(bw < 46 && blob.isSibilant ? 'SIB' : label, bx + 5, centerY + 3);
          }

          // Floating Cents / Gain Tag when hovered or selected
          if (blend > 0.08) {
            ctx.save();
            ctx.globalAlpha = Math.min(1, blend);
            const centsStr = blob.isSibilant
              ? `${blob.gainDb >= 0 ? '+' : ''}${blob.gainDb.toFixed(1)}dB`
              : `${blob.centsOffset >= 0 ? '+' : ''}${Math.round(blob.centsOffset)}¢`;
            const badgeW = 38;
            const badgeX = bx + bw * 0.5 - badgeW * 0.5;
            const badgeY = Math.max(2, centerY - baseHalfH - 17 - (1 - blend) * 2);
            ctx.fillStyle = 'rgba(8, 12, 10, 0.92)';
            ctx.strokeStyle = blob.isSibilant ? 'rgba(251, 191, 36, 0.5)' : 'rgba(87, 217, 159, 0.45)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.roundRect(badgeX, badgeY, badgeW, 14, 3);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = blob.isSibilant ? '#fcd34d' : '#9be28f';
            ctx.textAlign = 'center';
            ctx.fillText(centsStr, badgeX + badgeW * 0.5, badgeY + 10);
            ctx.textAlign = 'left';
            ctx.restore();
          }

          // Adaptive Width-Aware Smart Micro-Handles
          if (s.activeTool === 'smart' && blend > 0.08) {
            ctx.save();
            ctx.globalAlpha = Math.min(1, blend);
            const scaleFactor = 0.7 + 0.3 * blend;
            const drawHandleDot = (hx: number, hy: number, activeColor: string, isThisHover: boolean) => {
              ctx.fillStyle = isThisHover ? '#ffffff' : activeColor;
              ctx.strokeStyle = '#07110d';
              ctx.lineWidth = 1.2;
              ctx.beginPath();
              ctx.arc(hx, hy, (isThisHover ? 4.4 : 3.3) * scaleFactor, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
            };

            const hh = s.hoveredHandle?.blobId === blob.id ? s.hoveredHandle.handleType : null;
            if (bw >= 24) {
              drawHandleDot(bx + bw * 0.5, centerY - baseHalfH, '#fbbf24', hh === 'topGain');
              drawHandleDot(bx + bw * 0.5, centerY + baseHalfH, '#38bdf8', hh === 'bottomSlip');
            }
            if (bw >= 38) {
              drawHandleDot(bx + 6, centerY + baseHalfH - 2, '#c084fc', hh === 'vibratoLeft');
              drawHandleDot(bx + bw - 6, centerY + baseHalfH - 2, '#c084fc', hh === 'vibratoRight');
              drawHandleDot(bx + 5, centerY - baseHalfH + 2, '#57d99f', hh === 'rampIn');
              drawHandleDot(bx + bw - 5, centerY - baseHalfH + 2, '#57d99f', hh === 'rampOut');
            }

            const fx = bx + bw + 6;
            const rDiamond = (hh === 'formantRight' ? 5 : 4.2) * scaleFactor;
            ctx.fillStyle = hh === 'formantRight' ? '#ffffff' : '#fb7185';
            ctx.strokeStyle = '#07110d';
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(fx, centerY - rDiamond);
            ctx.lineTo(fx + rDiamond, centerY);
            ctx.lineTo(fx, centerY + rDiamond);
            ctx.lineTo(fx - rDiamond, centerY);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
            ctx.restore();
          }
        }

        activePlayheadPitchMidiRef.current = activePlayheadPitchMidi;

        // Blade Cut Preview (clamped cleanly to hovered blob or glue seam!)
        if (s.activeTool === 'blade' && bladeHoverRef.current) {
          const bh = bladeHoverRef.current;
          const cutX = bh.timeSec * cam.pxPerSec - cam.scrollLeft;
          const targetBlob = bh.blobId ? sortedBlobs.find((b) => b.id === bh.blobId) : null;
          if (targetBlob) {
            const effM = targetBlob.targetMidiNote + targetBlob.centsOffset / 100;
            const cy = (MAX_MIDI - effM) * cam.rowHeightPx - cam.scrollTop + cam.rowHeightPx * 0.5;
            const spanH = Math.max(14, cam.rowHeightPx * 1.15);
            const drawX = bh.isGlue ? (targetBlob.startTime + targetBlob.duration) * cam.pxPerSec - cam.scrollLeft : cutX;
            ctx.strokeStyle = bh.isGlue ? '#34d399' : '#f87171';
            ctx.setLineDash(bh.isGlue ? [] : [3, 2]);
            ctx.lineWidth = bh.isGlue ? 2.2 : 1.6;
            ctx.beginPath();
            ctx.moveTo(drawX, cy - spanH);
            ctx.lineTo(drawX, cy + spanH);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = bh.isGlue ? '#34d399' : '#f87171';
            ctx.beginPath();
            ctx.arc(drawX, cy - spanH, 2.5, 0, Math.PI * 2);
            ctx.arc(drawX, cy + spanH, 2.5, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Freehand Pitch Pencil preview
        if (pencilTrailRef.current.length > 0) {
          const trailScreen: XYPoint[] = pencilTrailRef.current.map((pt) => ({
            x: pt.timeSec * cam.pxPerSec - cam.scrollLeft,
            y: (MAX_MIDI - pt.midiPitch) * cam.rowHeightPx - cam.scrollTop + cam.rowHeightPx * 0.5,
          }));
          ctx.save();
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 2.1;
          ctx.lineCap = 'round';
          ctx.beginPath();
          strokeSmoothQuadraticPath(ctx, trailScreen);
          ctx.stroke();
          const tip = trailScreen[trailScreen.length - 1];
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(tip.x, tip.y, 3.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Scale-Snap Brush reticle
        if (s.activeTool === 'scale_brush' && brushCursorRef.current) {
          const cx = brushCursorRef.current.timeSec * cam.pxPerSec - cam.scrollLeft;
          const cy = (MAX_MIDI - brushCursorRef.current.midi) * cam.rowHeightPx - cam.scrollTop + cam.rowHeightPx * 0.5;
          ctx.strokeStyle = 'rgba(87, 217, 159, 0.78)';
          ctx.fillStyle = 'rgba(87, 217, 159, 0.09)';
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.arc(cx, cy, 22, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }

        // Marquee selection box
        if (marqueeRectRef.current) {
          const mr = marqueeRectRef.current;
          const rx = Math.min(mr.x1, mr.x2);
          const ry = Math.min(mr.y1, mr.y2);
          const rw = Math.abs(mr.x2 - mr.x1);
          const rh = Math.abs(mr.y2 - mr.y1);
          ctx.fillStyle = 'rgba(87, 217, 159, 0.11)';
          ctx.strokeStyle = s.resolvedAccent;
          ctx.lineWidth = 1;
          ctx.fillRect(rx, ry, rw, rh);
          ctx.strokeRect(rx, ry, rw, rh);
        }

        // Slaved Playhead & Active Contour Pitch Bead
        if (s.slavedSync && localPlayheadSec !== null && localPlayheadSec >= -0.05 && localPlayheadSec <= safeDurationSec + 0.5) {
          const targetPhX = localPlayheadSec * cam.pxPerSec - cam.scrollLeft;
          smoothedPlayheadXRef.current =
            smoothedPlayheadXRef.current === null || !s.isPlaying
              ? targetPhX
              : dampValue(smoothedPlayheadXRef.current, targetPhX, 34, dtSec, 0.1);
          const phX = smoothedPlayheadXRef.current;

          if (phX >= -24 && phX <= w + 24) {
            if (s.isPlaying) {
              const trailGrad = ctx.createLinearGradient(phX - 24, 0, phX, 0);
              trailGrad.addColorStop(0, 'rgba(87, 217, 159, 0)');
              trailGrad.addColorStop(1, 'rgba(87, 217, 159, 0.12)');
              ctx.fillStyle = trailGrad;
              ctx.fillRect(phX - 24, 0, 24, h);
            }

            ctx.strokeStyle = s.isPlaying ? '#ffffff' : 'rgba(87, 217, 159, 0.78)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(phX, 0);
            ctx.lineTo(phX, h);
            ctx.stroke();

            ctx.fillStyle = s.resolvedAccent;
            ctx.beginPath();
            ctx.moveTo(phX - 4.5, 0);
            ctx.lineTo(phX + 4.5, 0);
            ctx.lineTo(phX, 6.5);
            ctx.closePath();
            ctx.fill();

            if (activePlayheadPitchMidi !== null) {
              const beadY =
                (MAX_MIDI - activePlayheadPitchMidi) * cam.rowHeightPx - cam.scrollTop + cam.rowHeightPx * 0.5;
              ctx.save();
              ctx.fillStyle = '#ffffff';
              ctx.strokeStyle = s.resolvedAccent;
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.arc(phX, beadY, 4, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
              ctx.restore();
            }
          }
        }

        ctx.restore();
      }

      // 3. 60 FPS GPU Piano Key Rail & Cent-Deviation Telemetry Ruler (zero DOM scroll desync!)
      const pCanvas = pianoCanvasRef.current;
      if (pCanvas && h > 0) {
        const pPxW = Math.round(PIANO_RAIL_WIDTH * dpr);
        const pPxH = Math.round(h * dpr);
        if (pCanvas.width !== pPxW || pCanvas.height !== pPxH) {
          pCanvas.width = pPxW;
          pCanvas.height = pPxH;
        }
        const pctx = pCanvas.getContext('2d');
        if (pctx) {
          pctx.save();
          pctx.setTransform(pPxW / PIANO_RAIL_WIDTH, 0, 0, pPxH / h, 0, 0);
          pctx.fillStyle = '#090f0c';
          pctx.fillRect(0, 0, PIANO_RAIL_WIDTH, h);

          const keyW = PIANO_RAIL_WIDTH - CENT_RULER_WIDTH;
          const startMidi = Math.min(MAX_MIDI, Math.ceil(MAX_MIDI - cam.scrollTop / cam.rowHeightPx) + 1);
          const endMidi = Math.max(MIN_MIDI, Math.floor(MAX_MIDI - (cam.scrollTop + h) / cam.rowHeightPx) - 1);

          // Active blob MIDI highlight
          const activeMidiHighlight =
            hoveredPianoMidiRef.current ??
            (activePlayheadPitchMidi !== null ? Math.round(activePlayheadPitchMidi) : null);

          for (let midi = startMidi; midi >= endMidi; midi--) {
            const ry = (MAX_MIDI - midi) * cam.rowHeightPx - cam.scrollTop;
            const black = isBlackKey(midi);
            const isC = midi % 12 === 0;
            const inScale = isMidiNoteInPitchScale(midi, s.scaleConfig);
            const isKeyActive = activeMidiHighlight === midi;

            pctx.fillStyle = isKeyActive
              ? 'rgba(87, 217, 159, 0.28)'
              : black
              ? '#0f1613'
              : '#18231e';
            pctx.fillRect(0, ry, keyW, cam.rowHeightPx);

            if (inScale && s.scaleConfig.highlightInScale) {
              pctx.fillStyle = 'rgba(87, 217, 159, 0.72)';
              pctx.fillRect(0, ry + 1, 2.5, Math.max(1, cam.rowHeightPx - 2));
            }

            pctx.strokeStyle = 'rgba(255, 255, 255, 0.055)';
            pctx.lineWidth = 1;
            const ly = Math.round(ry + cam.rowHeightPx) - 0.5;
            pctx.beginPath();
            pctx.moveTo(0, ly);
            pctx.lineTo(keyW, ly);
            pctx.stroke();

            if (isC || cam.rowHeightPx >= 11.5 || isKeyActive) {
              pctx.font = `${isC ? '700' : '500'} 8px ui-monospace, SFMono-Regular, Menlo, monospace`;
              pctx.fillStyle = isKeyActive
                ? '#ffffff'
                : isC
                ? s.resolvedAccent
                : black
                ? '#7e9388'
                : '#c8d6ce';
              pctx.fillText(formatMidiNoteLabel(midi), 6, ry + cam.rowHeightPx * 0.5 + 2.8);
            }
          }

          // Cent-Deviation Telemetry Ruler on right 16px edge of Piano Rail
          pctx.fillStyle = '#060a08';
          pctx.fillRect(keyW, 0, CENT_RULER_WIDTH, h);
          pctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
          pctx.beginPath();
          pctx.moveTo(keyW + 0.5, 0);
          pctx.lineTo(keyW + 0.5, h);
          pctx.stroke();

          // Draw subtle cent needle indicator for currently selected/hovered/playing blob
          let centVal: number | null = null;
          if (activePlayheadPitchMidi !== null) {
            centVal = (activePlayheadPitchMidi - Math.round(activePlayheadPitchMidi)) * 100;
          } else {
            const inspectId = s.hoveredBlobId || Array.from(s.selectedBlobIds)[0] || null;
            const inspectBlob = inspectId ? sortedBlobs.find((b) => b.id === inspectId) : null;
            if (inspectBlob && !inspectBlob.isSibilant) centVal = inspectBlob.centsOffset;
          }

          const rulerMidY = h * 0.5;
          pctx.strokeStyle = 'rgba(87, 217, 159, 0.35)';
          pctx.beginPath();
          pctx.moveTo(keyW + 3, rulerMidY);
          pctx.lineTo(PIANO_RAIL_WIDTH - 2, rulerMidY);
          pctx.stroke();

          pctx.font = '600 6.5px ui-monospace, SFMono-Regular, Menlo, monospace';
          pctx.fillStyle = '#5e7368';
          pctx.textAlign = 'center';
          pctx.fillText('+50', keyW + CENT_RULER_WIDTH * 0.5, 9);
          pctx.fillStyle = s.resolvedAccent;
          pctx.fillText('0¢', keyW + CENT_RULER_WIDTH * 0.5, rulerMidY - 3);
          pctx.fillStyle = '#5e7368';
          pctx.fillText('-50', keyW + CENT_RULER_WIDTH * 0.5, h - 4);
          pctx.textAlign = 'left';

          if (centVal !== null) {
            const clampedCent = Math.max(-50, Math.min(50, centVal));
            const needleY = rulerMidY - (clampedCent / 50) * (h * 0.42);
            pctx.fillStyle = Math.abs(clampedCent) <= 8 ? s.resolvedAccent : '#fbbf24';
            pctx.fillRect(keyW + 2, needleY - 1.5, CENT_RULER_WIDTH - 4, 3);
          }

          pctx.restore();
        }
      }

      // 4. 60 FPS Mini-Map Blob Overview Scrollbar
      const mCanvas = minimapCanvasRef.current;
      if (mCanvas && mCanvas.clientWidth > 16) {
        const mw = mCanvas.clientWidth;
        const mh = mCanvas.clientHeight || 16;
        const mPxW = Math.round(mw * dpr);
        const mPxH = Math.round(mh * dpr);
        if (mCanvas.width !== mPxW || mCanvas.height !== mPxH) {
          mCanvas.width = mPxW;
          mCanvas.height = mPxH;
        }
        const mctx = mCanvas.getContext('2d');
        if (mctx) {
          mctx.save();
          mctx.setTransform(mPxW / mw, 0, 0, mPxH / mh, 0, 0);
          mctx.fillStyle = '#060a08';
          mctx.fillRect(0, 0, mw, mh);

          const totalWorldW = Math.max(bounds.viewportW, Math.ceil(bounds.durationSec * cam.pxPerSec) + 120);
          const totalDur = Math.max(bounds.durationSec, totalWorldW / Math.max(1e-4, cam.pxPerSec));

          // Mini note ticks
          for (const b of sortedBlobs) {
            const mx = (b.startTime / totalDur) * mw;
            const mWidth = Math.max(2, (b.duration / totalDur) * mw);
            const mNorm = 1 - Math.max(0, Math.min(1, (b.targetMidiNote - 36) / 48));
            const my = 2 + mNorm * (mh - 6);
            mctx.fillStyle = b.isSibilant
              ? 'rgba(251, 191, 36, 0.65)'
              : s.selectedBlobIds.has(b.id)
              ? '#ffffff'
              : 'rgba(87, 217, 159, 0.58)';
            mctx.fillRect(mx, my, mWidth, 2);
          }

          // Live playhead tick
          if (s.slavedSync && localPlayheadSec !== null && localPlayheadSec >= 0 && localPlayheadSec <= totalDur) {
            const pX = (localPlayheadSec / totalDur) * mw;
            mctx.fillStyle = '#ffffff';
            mctx.fillRect(pX - 0.5, 0, 1.2, mh);
          }

          // Interactive viewport window frame
          const vx = (cam.scrollLeft / totalWorldW) * mw;
          const vw = Math.max(18, (bounds.viewportW / totalWorldW) * mw);
          mctx.fillStyle = 'rgba(87, 217, 159, 0.14)';
          mctx.strokeStyle = 'rgba(87, 217, 159, 0.58)';
          mctx.lineWidth = 1;
          mctx.fillRect(vx, 0.5, vw, mh - 1);
          mctx.strokeRect(vx + 0.5, 0.5, vw - 1, mh - 1);
          mctx.restore();
        }
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [audioEngine, safeDurationSec]);

  // Interactive Canvas Pointer Interactions across all 6 Tools + Smart Micro-Handles
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button === 2) return;
    const canvas = blobCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const localX = e.clientX - rect.left;
    const localY = e.clientY - rect.top;
    const pointerTime = xToTime(localX);
    const pointerMidi = yToMidi(localY);
    const cam = camCurrentRef.current;

    // Tool 3: Blade Split / Alt+Click Boundary Glue
    if (activeTool === 'blade') {
      const hit = hitTestPoint(localX, localY, e.altKey);
      if (hit?.handleType === 'splitBoundary' && hit.neighborBlobId) {
        onBeginBlobMutation();
        onChangeBlobs(glueAdjacentBlobs(blobs, hit.blobId, hit.neighborBlobId), true);
        return;
      }
      if (hit) {
        onBeginBlobMutation();
        const res = splitBlobAtTime(blobs, hit.blobId, pointerTime);
        onChangeBlobs(res.blobs, true);
        if (res.rightBlobId) onSelectBlobs(new Set([res.rightBlobId]));
      }
      return;
    }

    // Tool 5: Freehand Pitch Pencil
    if (activeTool === 'pencil') {
      onBeginBlobMutation();
      const trail: Array<{ timeSec: number; midiPitch: number }> = [
        { timeSec: pointerTime, midiPitch: pointerMidi },
      ];
      pencilTrailRef.current = trail;

      const onMove = (ev: PointerEvent) => {
        const mx = ev.clientX - rect.left;
        const my = ev.clientY - rect.top;
        trail.push({ timeSec: xToTime(mx), midiPitch: yToMidi(my) });
        pencilTrailRef.current = trail;
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        const updated = applyFreehandPitchCurveToBlobs(blobs, trail, pencilSmoothing, scaleConfig);
        pencilTrailRef.current = [];
        onChangeBlobs(updated, true);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      return;
    }

    // Tool 6: Scale-Snap / Quantize Brush
    if (activeTool === 'scale_brush') {
      onBeginBlobMutation();
      let working = applyScaleBrushToBlobs(
        blobs,
        pointerTime,
        pointerMidi,
        22 / cam.pxPerSec,
        22 / cam.rowHeightPx,
        scaleConfig,
        e.shiftKey ? 60 / Math.max(40, bpm) / 4 : undefined
      );
      liveDragBlobsRef.current = working;
      let syncRaf = 0;

      const onMove = (ev: PointerEvent) => {
        const mx = ev.clientX - rect.left;
        const my = ev.clientY - rect.top;
        const t = xToTime(mx);
        const m = yToMidi(my);
        brushCursorRef.current = { timeSec: t, midi: m };
        working = applyScaleBrushToBlobs(
          working,
          t,
          m,
          22 / camCurrentRef.current.pxPerSec,
          22 / camCurrentRef.current.rowHeightPx,
          scaleConfig,
          ev.shiftKey ? 60 / Math.max(40, bpm) / 4 : undefined
        );
        liveDragBlobsRef.current = working;
        if (!syncRaf) {
          syncRaf = requestAnimationFrame(() => {
            syncRaf = 0;
            onChangeBlobs(working, false);
          });
        }
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        if (syncRaf) cancelAnimationFrame(syncRaf);
        liveDragBlobsRef.current = null;
        onChangeBlobs(working, true);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      return;
    }

    const hit = hitTestPoint(localX, localY, e.altKey);

    // Tool 4: Time-Warp Anchor Pin (Alt+Click deletes existing anchor pin)
    if (activeTool === 'time_warp') {
      if (!hit) return;
      const target = blobs.find((b) => b.id === hit.blobId);
      if (!target) return;
      if (e.altKey && hit.anchorId) {
        onBeginBlobMutation();
        onChangeBlobs(removeTimeAnchorPin(blobs, target.id, hit.anchorId), true);
        return;
      }
      onBeginBlobMutation();
      onSelectBlobs(new Set([target.id]));
      const relNorm = Math.max(
        0.06,
        Math.min(0.94, (pointerTime - target.startTime) / Math.max(1e-4, target.duration))
      );
      let working = upsertTimeAnchorPin(blobs, target.id, relNorm, pointerTime, hit.anchorId);
      liveDragBlobsRef.current = working.blobs;
      const pinId = working.anchorId;
      let syncRaf = 0;

      const onMove = (ev: PointerEvent) => {
        const mx = ev.clientX - rect.left;
        working = upsertTimeAnchorPin(working.blobs, target.id, relNorm, xToTime(mx), pinId);
        liveDragBlobsRef.current = working.blobs;
        if (!syncRaf) {
          syncRaf = requestAnimationFrame(() => {
            syncRaf = 0;
            onChangeBlobs(working.blobs, false);
          });
        }
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        if (syncRaf) cancelAnimationFrame(syncRaf);
        liveDragBlobsRef.current = null;
        onChangeBlobs(working.blobs, true);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      return;
    }

    // Marquee selection on empty grid
    if (!hit) {
      if (!e.shiftKey) onSelectBlobs(new Set());
      const startBox = { x1: localX, y1: localY, x2: localX, y2: localY };
      marqueeRectRef.current = startBox;
      const onMove = (ev: PointerEvent) => {
        const mx = ev.clientX - rect.left;
        const my = ev.clientY - rect.top;
        marqueeRectRef.current = { x1: startBox.x1, y1: startBox.y1, x2: mx, y2: my };
      };
      const onUp = (ev: PointerEvent) => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        const mx = ev.clientX - rect.left;
        const my = ev.clientY - rect.top;
        const minX = Math.min(startBox.x1, mx);
        const maxX = Math.max(startBox.x1, mx);
        const minY = Math.min(startBox.y1, my);
        const maxY = Math.max(startBox.y1, my);
        if (Math.hypot(mx - startBox.x1, my - startBox.y1) > 6) {
          const picked = new Set<string>(e.shiftKey ? Array.from(selectedBlobIds) : []);
          const tMin = xToTime(minX);
          const tMax = xToTime(maxX);
          const mMax = yToMidi(minY);
          const mMin = yToMidi(maxY);
          for (const b of blobs) {
            const bm = b.targetMidiNote + b.centsOffset / 100;
            if (b.startTime + b.duration >= tMin && b.startTime <= tMax && bm >= mMin - 1 && bm <= mMax + 1) {
              picked.add(b.id);
            }
          }
          onSelectBlobs(picked);
        }
        marqueeRectRef.current = null;
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      return;
    }

    // Alt+Click directly deletes a Time Anchor pin even in Smart tool
    if (e.altKey && hit.handleType === 'timeAnchor' && hit.anchorId) {
      onBeginBlobMutation();
      onChangeBlobs(removeTimeAnchorPin(blobs, hit.blobId, hit.anchorId), true);
      return;
    }

    const activeIds =
      selectedBlobIds.has(hit.blobId) && selectedBlobIds.size > 1
        ? new Set(selectedBlobIds)
        : e.shiftKey
        ? new Set([...Array.from(selectedBlobIds), hit.blobId])
        : new Set([hit.blobId]);
    onSelectBlobs(activeIds);

    const clickedBlob = blobs.find((b) => b.id === hit.blobId);
    if (!clickedBlob) return;

    if (auditionEnabled) {
      const hz = midiToHzWithRef(
        clickedBlob.targetMidiNote + clickedBlob.centsOffset / 100,
        scaleConfig.referenceTuneHz,
        scaleConfig
      );
      audioEngine.previewPitchEditorTone({
        freqHz: hz,
        durationSec: Math.min(0.32, Math.max(0.1, clickedBlob.duration)),
        formantSt: clickedBlob.formantShiftSt,
        gainDb: clickedBlob.gainDb,
        bufferId,
        offsetSec: clickedBlob.startTime,
        semitoneShift:
          clickedBlob.targetMidiNote +
          clickedBlob.centsOffset / 100 -
          Math.round(Math.log2(Math.max(20, clickedBlob.detectedPitchHz) / 440) * 12 + 69),
        isSibilant: clickedBlob.isSibilant,
      });
    }

    onBeginBlobMutation();
    const initialBlobs = blobs;
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    let latestBlobs = blobs;
    let lastAuditionMidi = clickedBlob.targetMidiNote;
    let syncRaf = 0;

    const effectiveMode =
      activeTool === 'pitch_drift_formant'
        ? tool2SubMode === 'formant'
          ? 'formantRight'
          : tool2SubMode === 'drift'
          ? 'driftControl'
          : 'body'
        : hit.handleType;

    draggingTargetIdsRef.current = effectiveMode === 'body' ? activeIds : null;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startClientX;
      const dy = ev.clientY - startClientY;
      const liveCam = camCurrentRef.current;

      if (effectiveMode === 'body') {
        const deltaMidi = -dy / liveCam.rowHeightPx;
        latestBlobs = moveBlobsPitch(
          initialBlobs,
          activeIds,
          deltaMidi,
          scaleConfig,
          ev.altKey || ev.shiftKey,
          noteAssignmentMode
        );
        const curPrimary = latestBlobs.find((b) => b.id === hit.blobId);
        if (curPrimary && auditionEnabled && curPrimary.targetMidiNote !== lastAuditionMidi) {
          lastAuditionMidi = curPrimary.targetMidiNote;
          audioEngine.previewPitchEditorTone({
            freqHz: midiToHzWithRef(
              curPrimary.targetMidiNote + curPrimary.centsOffset / 100,
              scaleConfig.referenceTuneHz,
              scaleConfig
            ),
            durationSec: 0.16,
            formantSt: curPrimary.formantShiftSt,
            gainDb: curPrimary.gainDb,
          });
        }
      } else if (effectiveMode === 'left' || effectiveMode === 'right') {
        const origEdge =
          effectiveMode === 'left'
            ? clickedBlob.startTime
            : clickedBlob.startTime + clickedBlob.duration;
        latestBlobs = stretchBlobTimingWithElasticity(
          initialBlobs,
          clickedBlob.id,
          effectiveMode,
          origEdge + dx / liveCam.pxPerSec,
          safeDurationSec
        );
      } else if (effectiveMode === 'topGain') {
        const deltaDb = -dy * 0.25;
        latestBlobs = initialBlobs.map((b) =>
          activeIds.has(b.id)
            ? { ...b, gainDb: Number(Math.max(-24, Math.min(18, b.gainDb + deltaDb)).toFixed(1)) }
            : b
        );
      } else if (effectiveMode === 'bottomSlip') {
        latestBlobs = slipBlobInternalPhase(initialBlobs, clickedBlob.id, dx / liveCam.pxPerSec);
      } else if (effectiveMode === 'driftControl') {
        // Dedicated vertical drag controls Pitch Drift flattening cleanly [0..1]
        const deltaDrift = -dy * 0.01;
        latestBlobs = initialBlobs.map((b) =>
          activeIds.has(b.id)
            ? { ...b, driftScale: Number(Math.max(0, Math.min(1, b.driftScale + deltaDrift)).toFixed(2)) }
            : b
        );
      } else if (effectiveMode === 'vibratoLeft' || effectiveMode === 'vibratoRight') {
        const deltaVib = -dy * 0.015;
        latestBlobs = initialBlobs.map((b) =>
          activeIds.has(b.id)
            ? {
                ...b,
                vibratoScale: Number(Math.max(-1, Math.min(2, b.vibratoScale + deltaVib)).toFixed(2)),
              }
            : b
        );
      } else if (effectiveMode === 'formantRight') {
        const deltaFormant = -dy * 0.08 + dx * 0.04;
        latestBlobs = initialBlobs.map((b) =>
          activeIds.has(b.id)
            ? {
                ...b,
                formantShiftSt: Number(
                  Math.max(-12, Math.min(12, b.formantShiftSt + deltaFormant)).toFixed(1)
                ),
              }
            : b
        );
      } else if (effectiveMode === 'rampIn') {
        latestBlobs = initialBlobs.map((b) =>
          activeIds.has(b.id)
            ? {
                ...b,
                transitionInMs: Math.round(Math.max(0, Math.min(250, b.transitionInMs + dx * 1.4))),
              }
            : b
        );
      } else if (effectiveMode === 'rampOut') {
        latestBlobs = initialBlobs.map((b) =>
          activeIds.has(b.id)
            ? {
                ...b,
                transitionOutMs: Math.round(Math.max(0, Math.min(250, b.transitionOutMs - dx * 1.4))),
              }
            : b
        );
      }

      liveDragBlobsRef.current = latestBlobs;
      if (!syncRaf) {
        syncRaf = requestAnimationFrame(() => {
          syncRaf = 0;
          onChangeBlobs(latestBlobs, false);
        });
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (syncRaf) cancelAnimationFrame(syncRaf);
      liveDragBlobsRef.current = null;
      draggingTargetIdsRef.current = null;
      onChangeBlobs(latestBlobs, true);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleCanvasDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = blobCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const hit = hitTestPoint(e.clientX - rect.left, e.clientY - rect.top, e.altKey);
    if (!hit) return;
    const target = blobs.find((b) => b.id === hit.blobId);
    if (!target) return;
    onBeginBlobMutation();
    const snapped = scaleConfig.scaleSnap
      ? snapMidiToPitchScale(target.targetMidiNote + target.centsOffset / 100, scaleConfig)
      : target.targetMidiNote;
    onChangeBlobs(
      blobs.map((b) =>
        b.id === target.id || selectedBlobIds.has(b.id)
          ? {
              ...b,
              targetMidiNote:
                b.id === target.id
                  ? snapped
                  : scaleConfig.scaleSnap
                  ? snapMidiToPitchScale(b.targetMidiNote + b.centsOffset / 100, scaleConfig)
                  : b.targetMidiNote,
              centsOffset: 0,
            }
          : b
      ),
      true
    );
  };

  const handleCanvasContextMenu = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = blobCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const hit = hitTestPoint(e.clientX - rect.left, e.clientY - rect.top, false);
    if (hit?.handleType === 'timeAnchor' && hit.anchorId) {
      e.preventDefault();
      onBeginBlobMutation();
      onChangeBlobs(removeTimeAnchorPin(blobs, hit.blobId, hit.anchorId), true);
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = blobCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const localX = e.clientX - rect.left;
    const localY = e.clientY - rect.top;
    const hit = hitTestPoint(localX, localY, e.altKey);

    const nextBlobId = hit?.blobId || null;
    if (nextBlobId !== lastHoveredBlobIdRef.current) {
      lastHoveredBlobIdRef.current = nextBlobId;
      onHoverBlob(nextBlobId);
    }

    const nextHandleKey = hit ? `${hit.blobId}:${hit.handleType}:${hit.anchorId || ''}` : '';
    if (nextHandleKey !== lastHoveredHandleKeyRef.current) {
      lastHoveredHandleKeyRef.current = nextHandleKey;
      setHoveredHandle(hit);
    }

    if (activeTool === 'blade') {
      bladeHoverRef.current = {
        timeSec: xToTime(localX),
        blobId: hit?.blobId || null,
        isGlue: hit?.handleType === 'splitBoundary',
      };
    } else {
      bladeHoverRef.current = null;
    }

    brushCursorRef.current =
      activeTool === 'scale_brush' ? { timeSec: xToTime(localX), midi: yToMidi(localY) } : null;
  };

  // Interactive 60 FPS Piano Key Rail pointer events
  const handlePianoRailPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const localY = e.clientY - rect.top;
    const midi = Math.round(yToMidi(localY));
    if (midi >= MIN_MIDI && midi <= MAX_MIDI) {
      setHoveredPianoMidi(midi);
    } else {
      setHoveredPianoMidi(null);
    }
  };

  const handlePianoRailPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const localY = e.clientY - rect.top;
    const midi = Math.round(yToMidi(localY));
    if (midi >= MIN_MIDI && midi <= MAX_MIDI) {
      onAuditionMidiNote(midi);
    }
  };

  // Interactive Mini-Map Overview Scrollbar drag
  const handleMinimapPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();
    const jumpFromClientX = (clientX: number) => {
      const bounds = getBounds();
      const totalWorldW = Math.max(bounds.viewportW, Math.ceil(bounds.durationSec * camCurrentRef.current.pxPerSec) + 120);
      const frac = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      const desiredLeft = frac * totalWorldW - bounds.viewportW * 0.5;
      manualScrollLockUntilRef.current = performance.now() + 2400;
      const clamped = clampPitchCamera({ ...camTargetRef.current, scrollLeft: desiredLeft }, bounds);
      camTargetRef.current = clamped;
      camCurrentRef.current = { ...camCurrentRef.current, scrollLeft: clamped.scrollLeft };
    };
    jumpFromClientX(e.clientX);
    const onMove = (ev: PointerEvent) => jumpFromClientX(ev.clientX);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const cursorClass = useMemo(() => {
    if (activeTool === 'blade') return 'cursor-crosshair';
    if (activeTool === 'pencil' || activeTool === 'scale_brush') return 'cursor-crosshair';
    if (activeTool === 'time_warp') return 'cursor-ew-resize';
    if (activeTool === 'pitch_drift_formant') {
      return tool2SubMode === 'formant' ? 'cursor-nwse-resize' : 'cursor-ns-resize';
    }
    if (hoveredHandle?.handleType === 'left' || hoveredHandle?.handleType === 'right' || hoveredHandle?.handleType === 'bottomSlip') {
      return 'cursor-ew-resize';
    }
    if (hoveredHandle?.handleType === 'topGain' || hoveredHandle?.handleType === 'vibratoLeft' || hoveredHandle?.handleType === 'vibratoRight') {
      return 'cursor-ns-resize';
    }
    if (hoveredHandle?.handleType === 'formantRight') return 'cursor-nwse-resize';
    if (hoveredHandle?.handleType === 'body') return 'cursor-grab';
    return 'cursor-default';
  }, [activeTool, hoveredHandle, tool2SubMode]);

  const zoomHorizontal = (factor: number) => {
    const bounds = getBounds();
    const target = camTargetRef.current;
    camTargetRef.current = computeCursorAnchoredCameraTarget(
      target,
      target.pxPerSec * factor,
      target.rowHeightPx,
      bounds.viewportW * 0.5,
      bounds.viewportH * 0.5,
      MAX_MIDI,
      bounds
    );
  };

  const zoomVertical = (deltaRow: number) => {
    const bounds = getBounds();
    const target = camTargetRef.current;
    camTargetRef.current = computeCursorAnchoredCameraTarget(
      target,
      target.pxPerSec,
      target.rowHeightPx + deltaRow,
      bounds.viewportW * 0.5,
      bounds.viewportH * 0.5,
      MAX_MIDI,
      bounds
    );
  };

  const initialWorldWidth = Math.max(viewportSize.w, Math.ceil(safeDurationSec * displayZoom.pxPerSec) + 120);

  return (
    <div
      ref={viewportRef}
      className="relative flex-1 flex flex-col min-h-0 overflow-hidden bg-[#080c0a] border-t border-white/[0.06] select-none"
      data-testid="pitch-editor-canvas-shell"
    >
      {/* Top Interactive Chord Progression & Pitch Key Telemetry Header */}
      <div className="h-[22px] flex items-center shrink-0 border-b border-white/[0.08] bg-[#0b110e]">
        <div
          className="shrink-0 h-full flex items-center justify-between px-2 border-r border-white/[0.08] text-[8.5px] font-mono text-[#8da397] whitespace-nowrap"
          style={{ width: `${PIANO_RAIL_WIDTH}px` }}
          title="Piano Keys C0-C8 + Cent Deviation Ruler"
        >
          <span>{hoveredPianoMidi !== null ? formatMidiNoteLabel(hoveredPianoMidi) : 'C0–C8'}</span>
          <span className="text-[7.5px] text-[var(--daw-accent)] tabular-nums">
            {hoveredPianoMidi !== null
              ? `${Math.round(midiToHzWithRef(hoveredPianoMidi, scaleConfig.referenceTuneHz, scaleConfig))}Hz`
              : `${scaleConfig.referenceTuneHz}Hz`}
          </span>
        </div>
        <div className="relative flex-1 h-full overflow-hidden">
          <div
            ref={chordStripInnerRef}
            className="absolute top-0 bottom-0 left-0 will-change-transform"
            style={{ width: `${initialWorldWidth}px` }}
          >
            {chordProgression.map((slot, idx) => {
              const left = slot.startTimeSec * displayZoom.pxPerSec;
              const width = Math.max(36, slot.durationSec * displayZoom.pxPerSec);
              const isEditing = editingChordId === slot.id;
              return (
                <div
                  key={slot.id}
                  style={{ left: `${left}px`, width: `${width}px` }}
                  className="absolute top-0 bottom-0 border-r border-white/[0.07] flex items-center px-1.5"
                >
                  {isEditing ? (
                    <select
                      autoFocus
                      value={slot.label}
                      onBlur={() => setEditingChordId(null)}
                      onChange={(e) => {
                        const nextLabel = e.target.value;
                        const parsed = parseChordSymbol(nextLabel);
                        onChangeChordProgression(
                          chordProgression.map((c) =>
                            c.id === slot.id
                              ? { ...c, label: nextLabel, root: parsed.root, chordToneSemitones: parsed.chordToneSemitones }
                              : c
                          )
                        );
                        setEditingChordId(null);
                      }}
                      className="h-[17px] text-[9px] font-mono bg-[#0b1310] text-[var(--daw-accent)] border border-[var(--daw-accent)]/50 rounded px-1 outline-none"
                    >
                      {CHORD_QUICK_PALETTE.map((lbl) => (
                        <option key={lbl} value={lbl}>
                          {lbl}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <button
                      type="button"
                      data-testid={`chord-slot-${slot.id}`}
                      onClick={() => setEditingChordId(slot.id)}
                      className={`flex items-center gap-1 text-[9px] font-mono font-semibold px-1.5 py-0.2 rounded transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                        activeChordIdx === idx
                          ? 'text-sky-300 bg-sky-500/15'
                          : 'text-[#9fb3a8] hover:text-white hover:bg-white/[0.06]'
                      }`}
                      title="Click to edit chord slot (shades chord-tone rows)"
                    >
                      <span>{slot.label}</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Split: Left 60 FPS Canvas Piano Rail + Cent Ruler | Dual-Layer 60 FPS Canvas */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        <div
          data-testid="pitch-piano-rail"
          className="relative shrink-0 h-full overflow-hidden border-r border-white/[0.08] bg-[#090f0c]"
          style={{ width: `${PIANO_RAIL_WIDTH}px` }}
        >
          <canvas
            ref={pianoCanvasRef}
            onPointerMove={handlePianoRailPointerMove}
            onPointerLeave={() => setHoveredPianoMidi(null)}
            onPointerDown={handlePianoRailPointerDown}
            className="w-full h-full cursor-pointer block"
            title="Click any key to audition note & snap selected blobs"
          />
        </div>

        {/* Dual-Canvas Workspace (Cached Offscreen Grid + 60 FPS Interactive Blob Overlay) */}
        <div ref={canvasWrapRef} className="relative flex-1 h-full overflow-hidden">
          <canvas
            ref={gridCanvasRef}
            className="absolute inset-0 w-full h-full pointer-events-none"
          />
          <canvas
            ref={blobCanvasRef}
            data-testid="pitch-editor-blob-canvas"
            onPointerDown={handleCanvasPointerDown}
            onPointerMove={handleCanvasPointerMove}
            onDoubleClick={handleCanvasDoubleClick}
            onContextMenu={handleCanvasContextMenu}
            onPointerLeave={() => {
              lastHoveredBlobIdRef.current = null;
              lastHoveredHandleKeyRef.current = '';
              onHoverBlob(null);
              setHoveredHandle(null);
              bladeHoverRef.current = null;
              brushCursorRef.current = null;
            }}
            className={`absolute inset-0 w-full h-full ${cursorClass}`}
          />

          {/* Compact Zoom / Fit Corner Controls */}
          <div className="absolute bottom-2 right-2 flex items-center gap-1 px-1.5 py-0.5 rounded-[5px] bg-[#090e0c]/95 border border-white/[0.1] text-[8.5px] font-mono text-[#8fa69a] tabular-nums whitespace-nowrap">
            <button
              type="button"
              onClick={() => zoomHorizontal(0.8)}
              className="px-1 hover:text-white transition-colors duration-100 cursor-pointer"
              title="Zoom Out Time"
            >
              −
            </button>
            <span>{displayZoom.pxPerSec}px/s</span>
            <button
              type="button"
              onClick={() => zoomHorizontal(1.25)}
              className="px-1 hover:text-white transition-colors duration-100 cursor-pointer"
              title="Zoom In Time"
            >
              +
            </button>
            <span className="text-white/15">|</span>
            <button
              type="button"
              onClick={() => zoomVertical(-2.5)}
              className="px-1 hover:text-white transition-colors duration-100 cursor-pointer"
              title="Compact Pitch Rows"
            >
              ↕−
            </button>
            <button
              type="button"
              onClick={() => zoomVertical(2.5)}
              className="px-1 hover:text-white transition-colors duration-100 cursor-pointer"
              title="Expand Pitch Rows"
            >
              ↕+
            </button>
          </div>
        </div>
      </div>

      {/* Interactive 60 FPS Mini-Map Blob Overview Scrollbar */}
      <div className="h-[18px] shrink-0 bg-[#060a08] border-t border-white/[0.06] flex items-center">
        <div
          style={{ width: `${PIANO_RAIL_WIDTH}px` }}
          className="shrink-0 h-full border-r border-white/[0.06] flex items-center justify-center text-[7.5px] font-mono text-[#5e7368] uppercase tracking-wider"
        >
          Overview
        </div>
        <canvas
          ref={minimapCanvasRef}
          data-testid="pitch-minimap-scrollbar"
          onPointerDown={handleMinimapPointerDown}
          className="flex-1 h-full cursor-ew-resize block"
          title="Drag or click to pan across vocal phrase"
        />
      </div>
    </div>
  );
};
