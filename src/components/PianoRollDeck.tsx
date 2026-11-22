import React, { useRef, useState, useEffect, useLayoutEffect, useCallback } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Trash2,
  Layers,
  Music,
  Sparkles,
  Disc,
  Download,
  Plus,
  Maximize2,
  Minimize2,
  Ghost,
  SlidersHorizontal,
} from 'lucide-react';
import { DrumPad, MasterFxChainNode, MidiNote, Track } from '../types/daw';
import { StereoLevels } from '../utils/trackMetering';
import { AudioEngine } from '../audio/AudioEngine';
import { DrumRackDeck } from './DrumRackDeck';
import { SimplerDeck } from './SimplerDeck';
import { KeyInstrumentFaceplate, NoteActivityPing } from './KeyInstrumentFaceplate';
import { SynthInstrumentFaceplate } from './SynthInstrumentFaceplate';
import { OrchestraInstrumentFaceplate } from './OrchestraInstrumentFaceplate';
import { DrumVocalInstrumentFaceplate } from './DrumVocalInstrumentFaceplate';
import { AetherWaveFaceplate } from './AetherWaveFaceplate';
import { MasterFxDeviceStrip } from './MasterFxDeviceStrip';
import { getKeyInstrumentCatalogItem } from '../utils/keyInstruments';
import { isSynthInstrumentId } from '../utils/synthInstruments';
import { isOrchestraInstrumentId } from '../utils/orchestraInstruments';
import { isDrumVocalInstrumentId } from '../utils/drumVocalInstruments';
import { isAetherWaveInstrumentId } from '../utils/aetherWave';
import { exportTrackToMidiFile } from '../utils/midiExport';
import { clampVelocity, quantizeMidiNotes } from '../utils/timelineClips';
import {
  buildPianoRollGridBackground,
  computeAnchoredAxisZoom,
  computeDragZoomLevel,
  computePianoRollBeatFromOffset,
  computeSmoothWheelZoomFactor,
} from '../utils/waveformGeometry';

const MIN_PIANO_STEP_PX = 6;
const DEFAULT_PIANO_STEP_PX = 24;
const MAX_PIANO_STEP_PX = 120;
const MIN_PIANO_ROW_H = 12;
const DEFAULT_PIANO_ROW_H = 18;
const MAX_PIANO_ROW_H = 38;
const MIN_DRUM_ROW_H = 18;
const DEFAULT_DRUM_ROW_H = 24;
const MAX_DRUM_ROW_H = 44;

interface PianoRollDeckProps {
  selectedTrack?: Track;
  allTracks?: Track[];
  onSelectTrack?: (trackId: string) => void;
  drumPads: DrumPad[];
  onUpdateDrumPads: (pads: DrumPad[]) => void;
  onAddNote: (note: MidiNote) => void;
  onDeleteNote: (noteId: string) => void;
  onClearNotes: () => void;
  onQuantizeNotes?: (trackId: string, gridStepBeats: number) => void;
  onUpdateTrack?: (trackId: string, updates: Partial<Track>) => void;
  isRecording?: boolean;
  onLiveRecordNote?: (pitch: number, durationBeats?: number) => void;
  onSwitchKit?: (kitName: '808' | '909' | 'acoustic' | 'lofi' | string, customPads?: DrumPad[]) => void;
  currentBeat?: number;
  isPlaying?: boolean;
  trackLevels?: Record<string, StereoLevels>;
  bpm?: number;
  openSignal?: { trackId: string; openTab?: 'piano' | 'simpler' | 'fx'; fxInstanceId?: string; seq: number };
  onOverlayHeightChange?: (heightPx: number) => void;
}

export const PianoRollDeck: React.FC<PianoRollDeckProps> = ({
  selectedTrack,
  allTracks = [],
  onSelectTrack,
  drumPads,
  onUpdateDrumPads,
  onAddNote,
  onDeleteNote,
  onClearNotes,
  onQuantizeNotes,
  onUpdateTrack,
  isRecording = false,
  onLiveRecordNote,
  onSwitchKit,
  currentBeat = 0,
  isPlaying = false,
  trackLevels,
  bpm = 120,
  openSignal,
  onOverlayHeightChange,
}) => {
  const [isMinimized, setIsMinimized] = useState<boolean>(false);
  const [isFullScreen, setIsFullScreen] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<'piano' | 'instrument' | 'simpler' | 'drumrack' | 'drumlanes' | 'fx'>('piano');
  const [focusedFxInstanceId, setFocusedFxInstanceId] = useState<string | null>(null);
  const [lastNoteActivity, setLastNoteActivity] = useState<NoteActivityPing | null>(null);
  const [customDeckHeight, setCustomDeckHeight] = useState<number>(330);
  const [isDraggingDeckHeight, setIsDraggingDeckHeight] = useState<boolean>(false);
  const [dragStartY, setDragStartY] = useState<number>(0);
  const [startDeckHeight, setStartDeckHeight] = useState<number>(330);

  useLayoutEffect(() => {
    if (!selectedTrack) {
      onOverlayHeightChange?.(0);
      return;
    }
    onOverlayHeightChange?.(isFullScreen ? 0 : (isMinimized ? 46 : customDeckHeight) + 24);
  }, [selectedTrack, isFullScreen, isMinimized, customDeckHeight, onOverlayHeightChange]);

  // Ghost Notes State (FL Studio Alt+V & Ableton Multi-Clip reference overlay)
  const [showGhostNotes, setShowGhostNotes] = useState<boolean>(true);
  const [showGhostMenu, setShowGhostMenu] = useState<boolean>(false);
  const [ghostTrackFilter, setGhostTrackFilter] = useState<'all' | string[]>('all');

  // Velocity Lane State
  const [showVelocityLane, setShowVelocityLane] = useState<boolean>(true);
  const [velocityLaneHeight, setVelocityLaneHeight] = useState<number>(78);
  const [isResizingVelocityLane, setIsResizingVelocityLane] = useState<boolean>(false);
  const [velResizeStartY, setVelResizeStartY] = useState<number>(0);
  const [velStartHeight, setVelStartHeight] = useState<number>(74);
  const [defaultDrawVelocity, setDefaultDrawVelocity] = useState<number>(110);
  const [velocityPaintState, setVelocityPaintState] = useState<{ activeNoteId: string | null } | null>(null);

  // Single unified cursor interaction: Click to draw, double-click to delete, drag edge to resize, hold to move!
  const [noteDuration, setNoteDuration] = useState<number>(0.25); // 1/16 default
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [extraBars, setExtraBars] = useState<number>(0);

  const [resizingNote, setResizingNote] = useState<{
    noteId: string;
    startBeat: number;
    initialDur: number;
    startX: number;
    edge: 'left' | 'right';
  } | null>(null);

  // Note Dragging State (Hold and drag notes across time & pitch)
  const [draggingNote, setDraggingNote] = useState<{
    noteId: string;
    initialStartBeat: number;
    initialPitch: number;
    startX: number;
    startY: number;
  } | null>(null);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const velocityCanvasRef = useRef<HTMLDivElement | null>(null);
  const pianoPlayheadRef = useRef<HTMLDivElement | null>(null);
  const audioEngine = AudioEngine.getInstance();

  // Smooth horizontal zoom (stepPixelWidth: 6..120px per 1/16th step) & vertical lane/key height zoom
  const [stepPixelWidth, setStepPixelWidth] = useState<number>(DEFAULT_PIANO_STEP_PX);
  const [pianoRowHeight, setPianoRowHeight] = useState<number>(DEFAULT_PIANO_ROW_H);
  const [drumRowHeight, setDrumRowHeight] = useState<number>(DEFAULT_DRUM_ROW_H);

  // Ruler 2D drag (vertical = zoom in/out anchored, horizontal = slide) & hand-pan state
  const [rulerDrag, setRulerDrag] = useState<{
    startX: number;
    startY: number;
    startStepPx: number;
    anchorBeat: number;
    pointerGridX: number;
    hasDragged: boolean;
  } | null>(null);
  const [isHandPanning, setIsHandPanning] = useState<boolean>(false);

  const pendingScrollRef = useRef<{ left?: number; top?: number } | null>(null);
  const wheelRafRef = useRef<number | null>(null);
  const wheelPendingRef = useRef<{
    xFactor: number;
    yFactor: number;
    clientX: number;
    clientY: number;
  } | null>(null);
  const rulerRafRef = useRef<number | null>(null);
  const suppressNextClickRef = useRef<boolean>(false);

  const isSimplerTrack =
    selectedTrack?.type !== 'audio' &&
    selectedTrack?.instrumentType === 'sampler' &&
    !selectedTrack?.keyInstrumentId;
  const isDrumTrack =
    selectedTrack?.type !== 'audio' &&
    !selectedTrack?.keyInstrumentId &&
    (selectedTrack?.instrumentType === 'drums' ||
      Boolean(selectedTrack?.drumPads && selectedTrack.drumPads.length > 0));
  const isKeyInstrumentTrack =
    selectedTrack?.type !== 'audio' &&
    !isSimplerTrack &&
    !isDrumTrack &&
    Boolean(selectedTrack?.keyInstrumentId);
  const keyInstrumentInfo = getKeyInstrumentCatalogItem(selectedTrack?.keyInstrumentId);
  const isDrumLanesActive = Boolean(isDrumTrack && activeTab === 'drumlanes');

  const pianoNavRef = useRef({
    stepPixelWidth: DEFAULT_PIANO_STEP_PX,
    pianoRowHeight: DEFAULT_PIANO_ROW_H,
    drumRowHeight: DEFAULT_DRUM_ROW_H,
    isDrumLanesActive: false,
  });
  pianoNavRef.current = {
    stepPixelWidth,
    pianoRowHeight,
    drumRowHeight,
    isDrumLanesActive,
  };

  const applyHorizontalZoom = useCallback((nextStepRaw: number, anchorGridOffsetX: number) => {
    const scroller = scrollRef.current;
    const { stepPixelWidth: curStep } = pianoNavRef.current;
    const res = computeAnchoredAxisZoom({
      currentScale: curStep,
      nextScale: nextStepRaw,
      minScale: MIN_PIANO_STEP_PX,
      maxScale: MAX_PIANO_STEP_PX,
      currentScrollPx: scroller ? scroller.scrollLeft : 0,
      anchorViewportOffsetPx: anchorGridOffsetX,
    });
    pianoNavRef.current.stepPixelWidth = res.scale;
    if (scroller) {
      pendingScrollRef.current = {
        ...(pendingScrollRef.current || {}),
        left: res.nextScrollPx,
      };
    }
    setStepPixelWidth(res.scale);
  }, []);

  const applyVerticalZoom = useCallback((nextHeightRaw: number, anchorRowsOffsetY: number) => {
    const scroller = scrollRef.current;
    const {
      isDrumLanesActive: drumMode,
      drumRowHeight: curDrumH,
      pianoRowHeight: curPianoH,
    } = pianoNavRef.current;
    const curScale = drumMode ? curDrumH : curPianoH;
    const minScale = drumMode ? MIN_DRUM_ROW_H : MIN_PIANO_ROW_H;
    const maxScale = drumMode ? MAX_DRUM_ROW_H : MAX_PIANO_ROW_H;
    const res = computeAnchoredAxisZoom({
      currentScale: curScale,
      nextScale: nextHeightRaw,
      minScale,
      maxScale,
      currentScrollPx: scroller ? scroller.scrollTop : 0,
      anchorViewportOffsetPx: anchorRowsOffsetY,
    });
    if (drumMode) {
      pianoNavRef.current.drumRowHeight = res.scale;
      setDrumRowHeight(res.scale);
    } else {
      pianoNavRef.current.pianoRowHeight = res.scale;
      setPianoRowHeight(res.scale);
    }
    if (scroller) {
      pendingScrollRef.current = {
        ...(pendingScrollRef.current || {}),
        top: res.nextScrollPx,
      };
    }
  }, []);

  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    const pending = pendingScrollRef.current;
    if (!scroller || !pending) return;
    pendingScrollRef.current = null;
    if (pending.left !== undefined) {
      scroller.scrollLeft = Math.max(0, pending.left);
    }
    if (pending.top !== undefined) {
      scroller.scrollTop = Math.max(0, pending.top);
    }
  }, [stepPixelWidth, pianoRowHeight, drumRowHeight]);

  // Locked 60 FPS Direct DOM Playhead Update Loop for Piano Roll
  useEffect(() => {
    let animId: number;
    const updatePlayhead = () => {
      const exactBeat = audioEngine.getExactContinuousBeat();
      const x = 64 + exactBeat * 4 * pianoNavRef.current.stepPixelWidth;
      if (pianoPlayheadRef.current) {
        pianoPlayheadRef.current.style.transform = `translate3d(${x}px, 0, 0)`;
      }
      animId = requestAnimationFrame(updatePlayhead);
    };
    animId = requestAnimationFrame(updatePlayhead);
    return () => cancelAnimationFrame(animId);
  }, [audioEngine]);

  const activePads: DrumPad[] =
    selectedTrack?.drumPads && selectedTrack.drumPads.length > 0
      ? selectedTrack.drumPads
      : drumPads;

  // Initial tab assignment when switching track type (unless overridden by double-click openSignal)
  useEffect(() => {
    if (isSimplerTrack) {
      setActiveTab('simpler');
    } else if (isDrumTrack) {
      setActiveTab('drumlanes');
    } else if (isKeyInstrumentTrack) {
      setActiveTab('instrument');
    } else {
      setActiveTab('piano');
    }
  }, [selectedTrack?.id, selectedTrack?.instrumentType, selectedTrack?.keyInstrumentId, isSimplerTrack, isDrumTrack, isKeyInstrumentTrack]);

  // Explicit double-click on any track/clip or click on Applied FX opens target tab & focuses FX card
  useEffect(() => {
    if (!openSignal || openSignal.seq <= 0) return;
    setIsMinimized(false);
    setActiveTab(openSignal.openTab || 'piano');
    if (openSignal.fxInstanceId) {
      setFocusedFxInstanceId(openSignal.fxInstanceId);
      if (selectedTrack && selectedTrack.id === openSignal.trackId && selectedTrack.masterFxChain && onUpdateTrack) {
        let changed = false;
        const uncollapseNode = (nodes: MasterFxChainNode[]): MasterFxChainNode[] =>
          nodes.map((node) => {
            if (node.kind === 'effect') {
              if (node.instanceId === openSignal.fxInstanceId && node.collapsed) {
                changed = true;
                return { ...node, collapsed: false };
              }
              return node;
            }
            const nextChildren = node.children.map((c) => {
              if (c.instanceId === openSignal.fxInstanceId && c.collapsed) {
                changed = true;
                return { ...c, collapsed: false };
              }
              return c;
            });
            return { ...node, children: nextChildren };
          });
        const nextChain = uncollapseNode(selectedTrack.masterFxChain);
        if (changed) {
          onUpdateTrack(selectedTrack.id, { masterFxChain: nextChain });
        }
      }
    }
  }, [openSignal?.seq]);

  // Full 6-octave chromatic range (C1 to C7 / 73 semitones: 24 to 96) so tall & fullscreen views fill cleanly
  const allPitches: Array<{ pitch: number; name: string; isBlack: boolean }> = [];
  const noteNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

  for (let p = 96; p >= 24; p--) {
    const octave = Math.floor(p / 12) - 1;
    const nIdx = p % 12;
    const name = `${noteNames[nIdx]}${octave}`;
    const isBlack = noteNames[nIdx].includes('#');
    allPitches.push({ pitch: p, name, isBlack });
  }

  // Drum kit lanes ordered top-to-bottom (Pad 15 down to Pad 0 so Kick & Snare are near bottom)
  const drumLanes = [...activePads].reverse().map((pad) => ({
    pad,
    pitch: 36 + pad.id,
    name: pad.name,
    color: pad.color || '#57d99f',
    key: pad.keyTrigger,
  }));

  // Ghost Notes derived from other tracks in project
  const otherTracksWithNotes = allTracks.filter(
    (t) => t.id !== selectedTrack?.id && Array.isArray(t.notes) && t.notes.length > 0
  );
  const visibleGhostTracks = showGhostNotes
    ? otherTracksWithNotes.filter(
        (t) => ghostTrackFilter === 'all' || ghostTrackFilter.includes(t.id)
      )
    : [];
  const ghostNotes = visibleGhostTracks.flatMap((t) =>
    t.notes.map((n) => ({
      trackId: t.id,
      trackName: t.name,
      color: t.color || '#a5b5ad',
      note: n,
    }))
  );
  const ghostPitchSet = new Set<number>(ghostNotes.map((g) => g.note.pitch));

  // Dynamic Infinite Piano Roll length: automatically extends as notes or ghost notes reach right
  const maxNoteBeat = Math.max(
    0,
    ...(selectedTrack?.notes?.map((n) => n.startBeat + n.durationBeats) || []),
    ...ghostNotes.map((g) => g.note.startBeat + g.note.durationBeats)
  );
  const totalBeats = Math.max(64, Math.ceil((maxNoteBeat + 16) / 16) * 16 + extraBars * 4);

  useEffect(() => {
    if (scrollRef.current) {
      if (isDrumTrack && activeTab === 'drumlanes') {
        scrollRef.current.scrollTop = 0;
      } else {
        scrollRef.current.scrollTop = Math.round(28 * pianoNavRef.current.pianoRowHeight); // Center around C4
      }
    }
  }, [selectedTrack?.id, isDrumTrack, activeTab]);

  // Smooth rAF-coalesced Wheel Zoom (Ctrl/Cmd+Wheel horizontal cursor-anchored, Alt/Ctrl+Shift+Wheel vertical row zoom, Shift+Wheel pan)
  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller || isMinimized || (activeTab !== 'piano' && activeTab !== 'drumlanes')) return;

    const flushWheel = () => {
      wheelRafRef.current = null;
      const pending = wheelPendingRef.current;
      wheelPendingRef.current = null;
      const el = scrollRef.current;
      if (!pending || !el) return;
      const rect = el.getBoundingClientRect();

      if (Math.abs(pending.xFactor - 1) > 1e-6) {
        const anchorGridX = Math.max(0, pending.clientX - rect.left - 64);
        applyHorizontalZoom(pianoNavRef.current.stepPixelWidth * pending.xFactor, anchorGridX);
      }
      if (Math.abs(pending.yFactor - 1) > 1e-6) {
        const anchorRowsY = Math.max(0, pending.clientY - rect.top - 20);
        const curRowH = pianoNavRef.current.isDrumLanesActive
          ? pianoNavRef.current.drumRowHeight
          : pianoNavRef.current.pianoRowHeight;
        applyVerticalZoom(curRowH * pending.yFactor, anchorRowsY);
      }
    };

    const handleWheel = (e: WheelEvent) => {
      const isCtrlZoom = e.ctrlKey || e.metaKey;
      const isAltVerticalZoom = e.altKey && !isCtrlZoom;

      if (isCtrlZoom || isAltVerticalZoom) {
        e.preventDefault();
        const factor = computeSmoothWheelZoomFactor(e.deltaY, e.deltaMode, 0.0048);
        const cur = wheelPendingRef.current || {
          xFactor: 1,
          yFactor: 1,
          clientX: e.clientX,
          clientY: e.clientY,
        };
        if (isAltVerticalZoom || (isCtrlZoom && e.shiftKey)) {
          cur.yFactor *= factor;
        } else {
          cur.xFactor *= factor;
        }
        cur.clientX = e.clientX;
        cur.clientY = e.clientY;
        wheelPendingRef.current = cur;
        if (wheelRafRef.current === null) {
          wheelRafRef.current = requestAnimationFrame(flushWheel);
        }
      } else if (e.shiftKey && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        const unitScale = e.deltaMode === 1 ? 24 : 1;
        scroller.scrollLeft += e.deltaY * unitScale;
      }
    };

    scroller.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      scroller.removeEventListener('wheel', handleWheel);
      if (wheelRafRef.current !== null) {
        cancelAnimationFrame(wheelRafRef.current);
        wheelRafRef.current = null;
      }
      wheelPendingRef.current = null;
    };
  }, [selectedTrack?.id, activeTab, isMinimized, applyHorizontalZoom, applyVerticalZoom]);

  // Smooth rAF-coalesced 2D Top Bar Ruler Hold-Drag (Up/Down = anchored zoom, Left/Right = slide)
  useEffect(() => {
    if (!rulerDrag) return;
    let latestX = rulerDrag.startX;
    let latestY = rulerDrag.startY;
    let hasDraggedLive = rulerDrag.hasDragged;

    const flushRuler = () => {
      rulerRafRef.current = null;
      const scroller = scrollRef.current;
      if (!scroller) return;
      const dx = latestX - rulerDrag.startX;
      const dy = latestY - rulerDrag.startY;
      const nextStep = computeDragZoomLevel({
        startZoom: rulerDrag.startStepPx,
        deltaY: dy,
        minZoom: MIN_PIANO_STEP_PX,
        maxZoom: MAX_PIANO_STEP_PX,
        sensitivity: 0.015,
      });
      const anchorOffsetInGrid = rulerDrag.pointerGridX + dx;
      const desiredScrollLeft = Math.max(0, rulerDrag.anchorBeat * 4 * nextStep - anchorOffsetInGrid);
      pianoNavRef.current.stepPixelWidth = nextStep;
      pendingScrollRef.current = {
        ...(pendingScrollRef.current || {}),
        left: desiredScrollLeft,
      };
      setStepPixelWidth(nextStep);
    };

    const handleMove = (e: MouseEvent) => {
      latestX = e.clientX;
      latestY = e.clientY;
      const dx = latestX - rulerDrag.startX;
      const dy = latestY - rulerDrag.startY;
      if (!hasDraggedLive && (Math.abs(dx) >= 4 || Math.abs(dy) >= 4)) {
        hasDraggedLive = true;
        setRulerDrag((prev) => (prev ? { ...prev, hasDragged: true } : prev));
      }
      if (hasDraggedLive && rulerRafRef.current === null) {
        rulerRafRef.current = requestAnimationFrame(flushRuler);
      }
    };

    const handleUp = () => {
      if (rulerRafRef.current !== null) {
        cancelAnimationFrame(rulerRafRef.current);
        rulerRafRef.current = null;
      }
      setRulerDrag(null);
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      if (rulerRafRef.current !== null) {
        cancelAnimationFrame(rulerRafRef.current);
        rulerRafRef.current = null;
      }
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [rulerDrag]);

  // Keyboard shortcuts: Alt+V ghost notes toggle, Delete/Backspace to delete selected note, Arrow keys to shift
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (e.altKey && (e.key === 'v' || e.key === 'V')) {
        e.preventDefault();
        setShowGhostNotes((prev) => !prev);
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'q' || e.key === 'Q')) {
        if ((activeTab === 'piano' || activeTab === 'drumlanes') && selectedTrack && selectedTrack.notes.length > 0) {
          e.preventDefault();
          if (onQuantizeNotes) {
            onQuantizeNotes(selectedTrack.id, noteDuration);
          } else if (onUpdateTrack) {
            onUpdateTrack(selectedTrack.id, {
              notes: quantizeMidiNotes(selectedTrack.notes, noteDuration),
            });
          }
          return;
        }
      }

      // Delete selected note via Backspace or Delete
      if ((e.key === 'Backspace' || e.key === 'Delete') && selectedNoteId) {
        e.preventDefault();
        onDeleteNote(selectedNoteId);
        setSelectedNoteId(null);
        return;
      }

      // Note length nudge with [ and ]
      if ((e.key === '[' || e.key === ']') && selectedNoteId && selectedTrack && onUpdateTrack) {
        const cur = selectedTrack.notes.find((n) => n.id === selectedNoteId);
        if (cur) {
          const delta = e.key === ']' ? 0.25 : -0.25;
          const nextDur = Math.max(0.125, Math.min(32, cur.durationBeats + delta));
          onUpdateTrack(selectedTrack.id, {
            notes: selectedTrack.notes.map((n) =>
              n.id === selectedNoteId ? { ...n, durationBeats: nextDur } : n
            ),
          });
        }
      }

      // Arrow keys to shift selected note(s) across timeline and pitches
      if (selectedNoteId && selectedTrack && onUpdateTrack) {
        const cur = selectedTrack.notes.find((n) => n.id === selectedNoteId);
        if (cur) {
          if (e.key === 'ArrowLeft') {
            e.preventDefault();
            if (e.shiftKey) {
              const nextDur = Math.max(0.125, cur.durationBeats - 0.25);
              onUpdateTrack(selectedTrack.id, {
                notes: selectedTrack.notes.map((n) =>
                  n.id === selectedNoteId ? { ...n, durationBeats: nextDur } : n
                ),
              });
            } else {
              const nextBeat = Math.max(0, cur.startBeat - 0.25);
              onUpdateTrack(selectedTrack.id, {
                notes: selectedTrack.notes.map((n) =>
                  n.id === selectedNoteId ? { ...n, startBeat: nextBeat } : n
                ),
              });
            }
          } else if (e.key === 'ArrowRight') {
            e.preventDefault();
            if (e.shiftKey) {
              const nextDur = Math.min(32, cur.durationBeats + 0.25);
              onUpdateTrack(selectedTrack.id, {
                notes: selectedTrack.notes.map((n) =>
                  n.id === selectedNoteId ? { ...n, durationBeats: nextDur } : n
                ),
              });
            } else {
              const nextBeat = cur.startBeat + 0.25;
              onUpdateTrack(selectedTrack.id, {
                notes: selectedTrack.notes.map((n) =>
                  n.id === selectedNoteId ? { ...n, startBeat: nextBeat } : n
                ),
              });
            }
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            if (isDrumTrack && activeTab === 'drumlanes') {
              const curIdx = drumLanes.findIndex((dl) => dl.pitch === cur.pitch);
              if (curIdx > 0) {
                const target = drumLanes[curIdx - 1];
                onUpdateTrack(selectedTrack.id, {
                  notes: selectedTrack.notes.map((n) =>
                    n.id === selectedNoteId ? { ...n, pitch: target.pitch } : n
                  ),
                });
                handleAuditionPad(target.pad);
              }
            } else {
              const step = e.shiftKey ? 12 : 1;
              const nextPitch = Math.min(96, cur.pitch + step);
              onUpdateTrack(selectedTrack.id, {
                notes: selectedTrack.notes.map((n) =>
                  n.id === selectedNoteId ? { ...n, pitch: nextPitch } : n
                ),
              });
              handleAuditionKey(nextPitch);
            }
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (isDrumTrack && activeTab === 'drumlanes') {
              const curIdx = drumLanes.findIndex((dl) => dl.pitch === cur.pitch);
              if (curIdx >= 0 && curIdx < drumLanes.length - 1) {
                const target = drumLanes[curIdx + 1];
                onUpdateTrack(selectedTrack.id, {
                  notes: selectedTrack.notes.map((n) =>
                    n.id === selectedNoteId ? { ...n, pitch: target.pitch } : n
                  ),
                });
                handleAuditionPad(target.pad);
              }
            } else {
              const step = e.shiftKey ? 12 : 1;
              const nextPitch = Math.max(24, cur.pitch - step);
              onUpdateTrack(selectedTrack.id, {
                notes: selectedTrack.notes.map((n) =>
                  n.id === selectedNoteId ? { ...n, pitch: nextPitch } : n
                ),
              });
              handleAuditionKey(nextPitch);
            }
          }
        }
      }
    };

    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [selectedNoteId, selectedTrack, onUpdateTrack, onQuantizeNotes, noteDuration, isDrumTrack, activeTab, drumLanes]);

  // Clamp custom deck height if viewport shrinks
  useEffect(() => {
    const onResize = () => {
      const maxAllowed = Math.max(220, window.innerHeight - 150);
      setCustomDeckHeight((h) => Math.max(160, Math.min(maxAllowed, h)));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Handle Custom Deck Height Resizing
  const handleStartDeckResize = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsDraggingDeckHeight(true);
    setDragStartY(e.clientY);
    setStartDeckHeight(customDeckHeight);
  };

  useEffect(() => {
    const handleMove = (e: MouseEvent) => {
      if (!isDraggingDeckHeight) return;
      const deltaY = dragStartY - e.clientY;
      const maxAllowed = Math.max(240, window.innerHeight - 150);
      const newHeight = Math.max(160, Math.min(maxAllowed, Math.round(startDeckHeight + deltaY)));
      setCustomDeckHeight(newHeight);
    };

    const handleUp = () => {
      if (isDraggingDeckHeight) setIsDraggingDeckHeight(false);
    };

    if (isDraggingDeckHeight) {
      window.addEventListener('mousemove', handleMove);
      window.addEventListener('mouseup', handleUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [isDraggingDeckHeight, dragStartY, startDeckHeight]);

  // Interactive Note Resizing Drag Handler
  useEffect(() => {
    const handleResizeMove = (e: MouseEvent) => {
      if (!resizingNote || !selectedTrack || !onUpdateTrack) return;
      const deltaX = e.clientX - resizingNote.startX;
      const deltaBeats = deltaX / (stepPixelWidth * 4); // 4 steps = 1 beat
      const snappedDelta = Math.round(deltaBeats * 4) / 4;

      if (scrollRef.current && e.clientX > window.innerWidth - 80) {
        scrollRef.current.scrollLeft += 16;
      }

      if (resizingNote.edge === 'right') {
        const nextDur = Math.max(0.125, resizingNote.initialDur + snappedDelta);
        if (resizingNote.startBeat + nextDur >= totalBeats - 4) {
          setExtraBars((prev) => prev + 8);
        }
        onUpdateTrack(selectedTrack.id, {
          notes: selectedTrack.notes.map((n) =>
            n.id === resizingNote.noteId ? { ...n, durationBeats: nextDur } : n
          ),
        });
      } else {
        const nextStart = Math.max(0, resizingNote.startBeat + snappedDelta);
        const nextDur = Math.max(0.125, resizingNote.initialDur - snappedDelta);
        onUpdateTrack(selectedTrack.id, {
          notes: selectedTrack.notes.map((n) =>
            n.id === resizingNote.noteId
              ? { ...n, startBeat: nextStart, durationBeats: nextDur }
              : n
          ),
        });
      }
    };

    const handleResizeUp = () => {
      if (resizingNote) setResizingNote(null);
    };

    if (resizingNote) {
      window.addEventListener('mousemove', handleResizeMove);
      window.addEventListener('mouseup', handleResizeUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleResizeMove);
      window.removeEventListener('mouseup', handleResizeUp);
    };
  }, [resizingNote, selectedTrack, onUpdateTrack, stepPixelWidth]);

  // Interactive Note Move / Drag Handler (Moving notes in time & pitch)
  useEffect(() => {
    const handleDragMove = (e: MouseEvent) => {
      if (!draggingNote || !selectedTrack || !onUpdateTrack) return;
      const deltaX = e.clientX - draggingNote.startX;
      const deltaY = e.clientY - draggingNote.startY;

      if (scrollRef.current && e.clientX > window.innerWidth - 80) {
        scrollRef.current.scrollLeft += 16;
      }

      // Snap to 1/16th beats
      const deltaBeats = Math.round((deltaX / stepPixelWidth)) * 0.25;
      const newStartBeat = Math.max(0, draggingNote.initialStartBeat + deltaBeats);

      // Auto-extend infinite timeline if note is moved near right edge
      if (newStartBeat + 4 >= totalBeats - 4) {
        setExtraBars((prev) => prev + 8);
      }

      // Vertical pitch or drum lane shift
      let newPitch = draggingNote.initialPitch;
      const rowHeight = isDrumTrack && activeTab === 'drumlanes' ? drumRowHeight : pianoRowHeight;
      const pitchDelta = -Math.round(deltaY / rowHeight);

      if (isDrumTrack && activeTab === 'drumlanes') {
        const currentIdx = drumLanes.findIndex((dl) => dl.pitch === draggingNote.initialPitch);
        if (currentIdx !== -1) {
          const targetIdx = Math.max(0, Math.min(drumLanes.length - 1, currentIdx - pitchDelta));
          newPitch = drumLanes[targetIdx].pitch;
        }
      } else {
        newPitch = Math.max(24, Math.min(96, draggingNote.initialPitch + pitchDelta));
      }

      onUpdateTrack(selectedTrack.id, {
        notes: selectedTrack.notes.map((n) =>
          n.id === draggingNote.noteId
            ? { ...n, startBeat: newStartBeat, pitch: newPitch }
            : n
        ),
      });
    };

    const handleDragUp = () => {
      if (draggingNote) setDraggingNote(null);
    };

    if (draggingNote) {
      window.addEventListener('mousemove', handleDragMove);
      window.addEventListener('mouseup', handleDragUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleDragMove);
      window.removeEventListener('mouseup', handleDragUp);
    };
  }, [draggingNote, selectedTrack, onUpdateTrack, isDrumTrack, activeTab, drumLanes, stepPixelWidth, drumRowHeight, pianoRowHeight]);

  // Velocity Lane Vertical Resize Handler
  useEffect(() => {
    if (!isResizingVelocityLane) return;
    const onMove = (e: MouseEvent) => {
      const deltaY = velResizeStartY - e.clientY;
      setVelocityLaneHeight(Math.max(48, Math.min(148, Math.round(velStartHeight + deltaY))));
    };
    const onUp = () => setIsResizingVelocityLane(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [isResizingVelocityLane, velResizeStartY, velStartHeight]);

  // Velocity Lane Stem Drag / Sweep Sculpting Handler
  useEffect(() => {
    if (!velocityPaintState || !selectedTrack || !onUpdateTrack) return;

    const applyVelocityAtPoint = (clientX: number, clientY: number) => {
      const rect = velocityCanvasRef.current?.getBoundingClientRect();
      if (!rect) return;
      const normY = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / Math.max(20, rect.height - 8)));
      const nextVel = clampVelocity(Math.round(normY * 127));
      const beatAtX = Math.max(0, (clientX - rect.left) / (stepPixelWidth * 4));

      if (velocityPaintState.activeNoteId) {
        onUpdateTrack(selectedTrack.id, {
          notes: selectedTrack.notes.map((n) =>
            n.id === velocityPaintState.activeNoteId ? { ...n, velocity: nextVel } : n
          ),
        });
        setDefaultDrawVelocity(nextVel);
        return;
      }

      // Sweep paint: update any note near the cursor's beat column
      let hitNoteId: string | null = null;
      const updated = selectedTrack.notes.map((n) => {
        if (Math.abs(n.startBeat - beatAtX) <= 0.16) {
          hitNoteId = n.id;
          return { ...n, velocity: nextVel };
        }
        return n;
      });
      if (hitNoteId) {
        setSelectedNoteId(hitNoteId);
        setDefaultDrawVelocity(nextVel);
        onUpdateTrack(selectedTrack.id, { notes: updated });
      }
    };

    const onMove = (e: MouseEvent) => applyVelocityAtPoint(e.clientX, e.clientY);
    const onUp = () => setVelocityPaintState(null);

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [velocityPaintState, selectedTrack, onUpdateTrack, stepPixelWidth]);

  if (!selectedTrack) return null;

  const updateNoteVelocity = (noteId: string, nextVel: number) => {
    const clamped = clampVelocity(nextVel);
    setDefaultDrawVelocity(clamped);
    if (onUpdateTrack) {
      onUpdateTrack(selectedTrack.id, {
        notes: selectedTrack.notes.map((n) => (n.id === noteId ? { ...n, velocity: clamped } : n)),
      });
    }
  };

  // Single click on empty cell creates note and plays it (Alt+Click on a ghost note switches to that track)
  const handleCellClick = async (
    pitch: number,
    beat: number,
    specificPad?: DrumPad,
    altKey: boolean = false
  ) => {
    if (altKey && onSelectTrack && showGhostNotes) {
      const ghostHit = ghostNotes.find(
        (g) =>
          g.note.pitch === pitch &&
          beat >= g.note.startBeat - 0.12 &&
          beat < g.note.startBeat + g.note.durationBeats + 0.12
      );
      if (ghostHit) {
        onSelectTrack(ghostHit.trackId);
        return;
      }
    }

    await audioEngine.initContext();

    // Check if clicking existing note
    const existing = selectedTrack.notes.find(
      (n) => n.pitch === pitch && Math.abs(n.startBeat - beat) < 0.2
    );

    const auditionVel = existing ? clampVelocity(existing.velocity) : defaultDrawVelocity;

    if (specificPad) {
      audioEngine.triggerDrumPad(specificPad, selectedTrack.id, 0, auditionVel);
    } else {
      audioEngine.noteOn(pitch, auditionVel, selectedTrack);
      setTimeout(() => {
        audioEngine.noteOff(pitch, selectedTrack.id, 0, selectedTrack.release);
      }, 180);
    }

    setLastNoteActivity({ pitch, velocity: auditionVel, timestamp: Date.now() });

    if (existing) {
      setSelectedNoteId(existing.id);
    } else {
      const dur = isDrumTrack && activeTab === 'drumlanes' ? 0.25 : noteDuration;
      const newNote: MidiNote = {
        id: `note_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
        pitch,
        startBeat: beat,
        durationBeats: dur,
        velocity: defaultDrawVelocity,
      };
      onAddNote(newNote);
      setSelectedNoteId(newNote.id);
    }
  };

  const handleAuditionKey = async (pitch: number) => {
    await audioEngine.initContext();
    setLastNoteActivity({ pitch, velocity: 110, timestamp: Date.now() });
    audioEngine.noteOn(pitch, 110, selectedTrack);
    setTimeout(() => {
      audioEngine.noteOff(pitch, selectedTrack.id, 0, selectedTrack.release);
    }, 200);

    if (isRecording && onLiveRecordNote) {
      onLiveRecordNote(pitch, noteDuration);
    }
  };

  const handleAuditionPad = async (pad: DrumPad) => {
    await audioEngine.initContext();
    audioEngine.triggerDrumPad(pad, selectedTrack.id);

    if (isRecording && onLiveRecordNote) {
      onLiveRecordNote(36 + pad.id, 0.25);
    }
  };

  const handleSetNoteDuration = (dur: number) => {
    setNoteDuration(dur);
    if (selectedNoteId && onUpdateTrack) {
      onUpdateTrack(selectedTrack.id, {
        notes: selectedTrack.notes.map((n) =>
          n.id === selectedNoteId ? { ...n, durationBeats: dur } : n
        ),
      });
    }
  };

  return (
    <div
      data-testid="piano-roll-deck"
      className={`liquid-glass-surface flex flex-col select-none shrink-0 min-h-0 border-t border-white/[0.12] ${
        isFullScreen
          ? 'fixed inset-0 z-50 h-screen w-screen'
          : isMinimized
          ? 'absolute bottom-6 left-0 right-0 z-30 h-[46px] overflow-hidden'
          : 'absolute bottom-6 left-0 right-0 z-30'
      }`}
      style={!isMinimized && !isFullScreen ? { height: `${customDeckHeight}px` } : {}}
    >
      {/* Draggable Top Splitter Bar for Custom Deck Height */}
      {!isMinimized && !isFullScreen && (
        <div
          onMouseDown={handleStartDeckResize}
          className="h-2 w-full bg-white/[0.04] hover:bg-[var(--daw-accent)] border-t border-white/[0.08] cursor-row-resize flex items-center justify-center transition-colors group z-40 select-none shrink-0"
          title="Drag up or down to set custom Piano Roll height"
        >
          <div className="w-16 h-1 bg-white/25 group-hover:bg-stone-950 rounded-full transition-colors" />
        </div>
      )}

      {/* Header Bar with View Switchers & Controls */}
      <div className="min-h-[46px] w-full bg-white/[0.02] border-b border-white/[0.08] px-4 py-1.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-xs text-[#a5b5ad] shrink-0">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <span className="font-bold text-xs text-[#e6ece9] flex items-center gap-2 whitespace-nowrap shrink-0 pr-1">
            <span
              className="w-2.5 h-2.5 rounded-full inline-block shrink-0"
              style={{ backgroundColor: selectedTrack.color }}
            />
            {selectedTrack.name}
          </span>

          {/* 1. SIMPLER TRACK: Only 2 options (Simpler or Piano Roll Keys) */}
          {isSimplerTrack && (
            <div className="flex items-center gap-0.5 bg-white/[0.04] p-1 rounded-[7px] border border-white/[0.09] text-[10.5px] font-mono shadow-inner">
              <button
                onClick={() => setActiveTab('simpler')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded transition-colors ${
                  activeTab === 'simpler'
                    ? 'bg-[#57d99f] text-stone-950 font-bold'
                    : 'text-[#8e9e95] hover:text-white'
                }`}
                title="Simpler with high-detail waveform, zoom & slice controls"
              >
                <Sparkles className="w-3 h-3" />
                <span>Simpler</span>
              </button>
              <button
                onClick={() => setActiveTab('piano')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded transition-colors ${
                  activeTab === 'piano'
                    ? 'bg-[#57d99f] text-stone-950 font-bold'
                    : 'text-[#8e9e95] hover:text-white'
                }`}
                title="Play selected slice chromatically across Piano Roll"
              >
                <Music className="w-3 h-3" />
                <span>Piano Roll Keys</span>
              </button>
              <button
                data-testid="tab-fx-rack"
                onClick={() => setActiveTab('fx')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded transition-colors ${
                  activeTab === 'fx'
                    ? 'bg-[#57d99f] text-stone-950 font-bold'
                    : 'text-[#8e9e95] hover:text-white'
                }`}
                title="Track Master FX Device Strip"
              >
                <SlidersHorizontal className="w-3 h-3" />
                <span>FX Rack{selectedTrack.masterFxChain?.length ? ` (${selectedTrack.masterFxChain.length})` : ''}</span>
              </button>
            </div>
          )}

          {/* 2. DRUM TRACK: Drum Lanes, Piano Keys, Pad, FX Rack */}
          {isDrumTrack && (
            <div className="flex items-center gap-0.5 bg-white/[0.04] p-1 rounded-[7px] border border-white/[0.09] text-[10.5px] font-mono shrink-0 shadow-inner">
              <button
                onClick={() => setActiveTab('drumlanes')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded whitespace-nowrap transition-colors ${
                  activeTab === 'drumlanes'
                    ? 'bg-[#57d99f] text-stone-950 font-bold'
                    : 'text-[#8e9e95] hover:text-white'
                }`}
                title="Drum Lanes Step Sequencer with named pads"
              >
                <Music className="w-3 h-3 shrink-0" />
                <span>Drum Lanes</span>
              </button>
              <button
                onClick={() => setActiveTab('piano')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded whitespace-nowrap transition-colors ${
                  activeTab === 'piano'
                    ? 'bg-[#57d99f] text-stone-950 font-bold'
                    : 'text-[#8e9e95] hover:text-white'
                }`}
                title="Chromatic Piano Roll Keys for Drums"
              >
                <Music className="w-3 h-3 shrink-0" />
                <span>Piano Keys</span>
              </button>
              <button
                onClick={() => setActiveTab('drumrack')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded whitespace-nowrap transition-colors ${
                  activeTab === 'drumrack'
                    ? 'bg-[#57d99f] text-stone-950 font-bold'
                    : 'text-[#8e9e95] hover:text-white'
                }`}
                title="Drum Rack Pad Grid & Waveform Editor"
              >
                <Layers className="w-3 h-3 shrink-0" />
                <span>Pad</span>
              </button>
              <button
                data-testid="tab-fx-rack"
                onClick={() => setActiveTab('fx')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded whitespace-nowrap transition-colors ${
                  activeTab === 'fx'
                    ? 'bg-[#57d99f] text-stone-950 font-bold'
                    : 'text-[#8e9e95] hover:text-white'
                }`}
                title="Track Master FX Device Strip"
              >
                <SlidersHorizontal className="w-3 h-3 shrink-0" />
                <span>FX Rack{selectedTrack.masterFxChain?.length ? ` (${selectedTrack.masterFxChain.length})` : ''}</span>
              </button>
            </div>
          )}

          {/* 3. KEY INSTRUMENT TRACK: Instrument Faceplate, Piano Roll Keys, FX Rack */}
          {isKeyInstrumentTrack && (
            <div className="flex items-center gap-0.5 bg-white/[0.04] p-1 rounded-[7px] border border-white/[0.09] text-[10.5px] font-mono shrink-0 shadow-inner">
              <button
                data-testid="tab-key-instrument"
                onClick={() => setActiveTab('instrument')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded transition-colors whitespace-nowrap ${
                  activeTab === 'instrument'
                    ? 'bg-[#57d99f] text-stone-950 font-bold'
                    : 'text-[#8e9e95] hover:text-white'
                }`}
                title="Open hardware instrument controls"
              >
                <SlidersHorizontal className="w-3 h-3 shrink-0" />
                <span>{keyInstrumentInfo?.name || 'Instrument'}</span>
              </button>
              <button
                data-testid="tab-piano-roll-keys"
                onClick={() => setActiveTab('piano')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded transition-colors whitespace-nowrap ${
                  activeTab === 'piano'
                    ? 'bg-[#57d99f] text-stone-950 font-bold'
                    : 'text-[#8e9e95] hover:text-white'
                }`}
                title="Open Piano Roll Keys"
              >
                <Music className="w-3 h-3 shrink-0" />
                <span>Piano Roll Keys</span>
              </button>
              <button
                data-testid="tab-fx-rack"
                onClick={() => setActiveTab('fx')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded transition-colors whitespace-nowrap ${
                  activeTab === 'fx'
                    ? 'bg-[#57d99f] text-stone-950 font-bold'
                    : 'text-[#8e9e95] hover:text-white'
                }`}
                title="Track Master FX Device Strip"
              >
                <SlidersHorizontal className="w-3 h-3 shrink-0" />
                <span>FX Rack{selectedTrack.masterFxChain?.length ? ` (${selectedTrack.masterFxChain.length})` : ''}</span>
              </button>
            </div>
          )}

          {/* 4. STANDARD SYNTH / EMPTY / AUDIO TRACK: Piano Roll & FX Rack */}
          {!isSimplerTrack && !isDrumTrack && !isKeyInstrumentTrack && (
            <div className="flex items-center gap-0.5 bg-white/[0.04] p-1 rounded-[7px] border border-white/[0.09] text-[10.5px] font-mono shrink-0 shadow-inner">
              <button
                onClick={() => setActiveTab('piano')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded transition-colors whitespace-nowrap ${
                  activeTab === 'piano'
                    ? 'bg-[#57d99f] text-stone-950 font-bold'
                    : 'text-[#8e9e95] hover:text-white'
                }`}
              >
                <Music className="w-3 h-3 shrink-0" />
                <span>Piano Roll Keys</span>
              </button>
              <button
                data-testid="tab-fx-rack"
                onClick={() => setActiveTab('fx')}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded transition-colors whitespace-nowrap ${
                  activeTab === 'fx'
                    ? 'bg-[#57d99f] text-stone-950 font-bold'
                    : 'text-[#8e9e95] hover:text-white'
                }`}
                title="Track Master FX Device Strip"
              >
                <SlidersHorizontal className="w-3 h-3 shrink-0" />
                <span>FX Rack{selectedTrack.masterFxChain?.length ? ` (${selectedTrack.masterFxChain.length})` : ''}</span>
              </button>
            </div>
          )}

          {/* Drum Kit Switcher inside Drum Track */}
          {isDrumTrack && onSwitchKit && (
            <div className="flex items-center gap-1 bg-white/[0.04] p-1 rounded-[7px] border border-white/[0.09] text-[10px] font-mono">
              <span className="text-[#6c7d74] px-1.5">Kit:</span>
              {[
                { id: '808' as const, label: '808' },
                { id: '909' as const, label: '909' },
                { id: 'acoustic' as const, label: 'Acoustic' },
                { id: 'lofi' as const, label: 'Lo-Fi' },
              ].map((k) => (
                <button
                  key={k.id}
                  onClick={() => onSwitchKit(k.id)}
                  className={`px-2 py-0.5 rounded transition-colors ${
                    (selectedTrack.drumKitName || '808') === k.id
                      ? 'bg-[#57d99f] text-stone-950 font-bold'
                      : 'text-[#8e9e95] hover:text-white'
                  }`}
                  title={`Switch to ${k.label} drum kit sound preset`}
                >
                  {k.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right Controls: Unified interaction guide, Note Length, Infinite Bars Extension, Clear, Full Screen, Minimize */}
        <div className="flex flex-wrap items-center gap-2 text-[11px] min-w-0">
          {/* Natural Interaction Guide Hint */}
          <span className="text-[9.5px] font-mono text-[#6c7d74] hidden 2xl:inline whitespace-nowrap pr-1">
            Click to add • Double-click to delete • Drag edge to resize • Hold to move
          </span>

          {/* Ghost Notes Toggle + Source Filter Popover */}
          {(activeTab === 'piano' || activeTab === 'drumlanes') && (
            <div className="relative flex items-center gap-0.5 bg-white/[0.04] p-1 rounded-[7px] border border-white/[0.09] text-[10px] font-mono">
              <button
                data-testid="ghost-notes-toggle"
                onClick={() => setShowGhostNotes((v) => !v)}
                className={`flex items-center gap-1.5 px-2 py-0.5 rounded transition-colors ${
                  showGhostNotes
                    ? 'bg-[#57d99f] text-stone-950 font-bold'
                    : 'text-[#8e9e95] hover:text-white'
                }`}
                title="Toggle Ghost Notes from other tracks (Alt+V)"
              >
                <Ghost className="w-3 h-3" />
                <span>Ghost</span>
                {ghostNotes.length > 0 && (
                  <span className="text-[9px] opacity-80">({ghostNotes.length})</span>
                )}
              </button>
              {otherTracksWithNotes.length > 0 && (
                <button
                  data-testid="ghost-source-filter-btn"
                  onClick={() => setShowGhostMenu((m) => !m)}
                  className="px-1.5 py-0.5 text-[#8e9e95] hover:text-white rounded"
                  title="Choose which tracks appear as Ghost Notes"
                >
                  ▾
                </button>
              )}

              {showGhostMenu && (
                <div
                  data-testid="ghost-source-picker"
                  className="absolute right-0 bottom-9 w-56 liquid-glass-popover rounded-[10px] p-2 z-50 text-[10px]"
                >
                  <div className="flex items-center justify-between mb-1.5 pb-1 border-b border-[#25302a]">
                    <span className="font-bold text-[#cfdad4]">Ghost Note Tracks</span>
                    <button
                      onClick={() => setGhostTrackFilter('all')}
                      className="text-[9px] text-[#57d99f] hover:underline"
                    >
                      All
                    </button>
                  </div>
                  <div className="flex flex-col gap-1 max-h-36 overflow-y-auto">
                    {otherTracksWithNotes.map((t) => {
                      const isIncluded =
                        ghostTrackFilter === 'all' || ghostTrackFilter.includes(t.id);
                      return (
                        <div
                          key={t.id}
                          className="flex items-center justify-between gap-1 px-1 py-0.5 rounded hover:bg-[#1f2622]"
                        >
                          <label className="flex items-center gap-1.5 cursor-pointer truncate">
                            <input
                              type="checkbox"
                              checked={isIncluded}
                              onChange={() => {
                                if (ghostTrackFilter === 'all') {
                                  setGhostTrackFilter(
                                    otherTracksWithNotes
                                      .filter((ot) => ot.id !== t.id)
                                      .map((ot) => ot.id)
                                  );
                                } else if (ghostTrackFilter.includes(t.id)) {
                                  setGhostTrackFilter(ghostTrackFilter.filter((id) => id !== t.id));
                                } else {
                                  setGhostTrackFilter([...ghostTrackFilter, t.id]);
                                }
                              }}
                              className="accent-[#57d99f]"
                            />
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: t.color }}
                            />
                            <span className="truncate text-[#d6ded9]">{t.name}</span>
                          </label>
                          {onSelectTrack && (
                            <button
                              onClick={() => {
                                onSelectTrack(t.id);
                                setShowGhostMenu(false);
                              }}
                              className="text-[8.5px] text-[#57d99f] hover:underline shrink-0"
                              title={`Switch focus to ${t.name}`}
                            >
                              Edit
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Velocity Lane Toggle */}
          {(activeTab === 'piano' || activeTab === 'drumlanes') && (
            <button
              data-testid="velocity-lane-toggle"
              onClick={() => setShowVelocityLane((v) => !v)}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-[7px] font-mono text-[10px] border whitespace-nowrap shrink-0 transition-colors liquid-glass-interactive ${
                showVelocityLane
                  ? 'bg-[#57d99f] text-stone-950 font-bold border-[#57d99f]'
                  : 'bg-white/[0.04] text-[#8e9e95] hover:text-white border-white/[0.09]'
              }`}
              title="Toggle Custom Velocity Editing Lane"
            >
              <SlidersHorizontal className="w-3 h-3 shrink-0" />
              <span>Vel</span>
            </button>
          )}

          {/* Infinite Timeline Extension (+8 Bars) */}
          {(activeTab === 'piano' || activeTab === 'drumlanes') && (
            <button
              onClick={() => setExtraBars((b) => b + 8)}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-[7px] bg-white/[0.04] hover:bg-white/[0.09] text-[#57d99f] font-mono text-[10px] border border-white/[0.09] whitespace-nowrap shrink-0 transition-colors liquid-glass-interactive"
              title="Add 8 more bars to write endless infinite MIDI notes"
            >
              <Plus className="w-3 h-3 shrink-0" />
              <span>+8 Bars</span>
            </button>
          )}

          {/* Export MIDI (.mid) Button */}
          {(activeTab === 'piano' || activeTab === 'drumlanes') && (
            <button
              onClick={() => exportTrackToMidiFile(selectedTrack.notes, bpm, selectedTrack.name)}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-[7px] bg-white/[0.04] hover:bg-white/[0.09] text-[#cfdad4] hover:text-[#57d99f] font-mono text-[10px] border border-white/[0.09] whitespace-nowrap shrink-0 transition-colors liquid-glass-interactive"
              title="Export this track as a Standard MIDI File (.mid) for use in any DAW or hardware"
            >
              <Download className="w-3 h-3 text-[#57d99f] shrink-0" />
              <span>Export MIDI</span>
            </button>
          )}

          {/* Note Duration & Grid Density Selector */}
          {(activeTab === 'piano' || activeTab === 'drumlanes') && (
            <div className="flex items-center gap-0.5 bg-white/[0.04] p-1 rounded-[7px] border border-white/[0.09] text-[10px] font-mono">
              <span className="text-[#6c7d74] px-1.5">Grid:</span>
              {[
                { label: '1/32', val: 0.125 },
                { label: '1/16', val: 0.25 },
                { label: '1/8', val: 0.5 },
                { label: '1/4', val: 1.0 },
                { label: '1/2', val: 2.0 },
                { label: '1B', val: 4.0 },
              ].map((d) => (
                <button
                  key={d.label}
                  onClick={() => handleSetNoteDuration(d.val)}
                  className={`px-2 py-0.5 rounded transition-colors ${
                    Math.abs(noteDuration - d.val) < 0.01
                      ? 'bg-[#57d99f] text-stone-950 font-bold'
                      : 'text-[#8e9e95] hover:text-white'
                  }`}
                  title={`Set grid & note duration to ${d.label}`}
                >
                  {d.label}
                </button>
              ))}

              {/* Nudge - and + buttons */}
              <div className="flex items-center border-l border-[#27352d] pl-1 ml-1 gap-0.5">
                <button
                  onClick={() => {
                    const next = Math.max(0.125, noteDuration - 0.25);
                    handleSetNoteDuration(next);
                  }}
                  className="px-1.5 py-0.5 rounded text-[#8e9e95] hover:text-white hover:bg-[#253029]"
                  title="Shrink note by 1/16th (Key: [)"
                >
                  -
                </button>
                <button
                  onClick={() => {
                    const next = Math.min(32, noteDuration + 0.25);
                    handleSetNoteDuration(next);
                  }}
                  className="px-1.5 py-0.5 rounded text-[#8e9e95] hover:text-white hover:bg-[#253029]"
                  title="Extend note by 1/16th (Key: ])"
                >
                  +
                </button>
              </div>

              {/* Selected Note Length Pill */}
              {selectedNoteId && (
                <div className="bg-[#26382f] text-[#57d99f] px-2 py-0.5 rounded font-bold border border-[#3b5949] ml-1 flex items-center gap-1">
                  <span>Sel:</span>
                  <span>
                    {selectedTrack.notes.find((n) => n.id === selectedNoteId)?.durationBeats.toFixed(2) ??
                      noteDuration.toFixed(2)}
                    b
                  </span>
                </div>
              )}

              {/* Quantize Notes to Active Grid */}
              <button
                data-testid="piano-roll-quantize-btn"
                disabled={selectedTrack.notes.length === 0}
                onClick={() => {
                  if (onQuantizeNotes) {
                    onQuantizeNotes(selectedTrack.id, noteDuration);
                  } else if (onUpdateTrack) {
                    onUpdateTrack(selectedTrack.id, {
                      notes: quantizeMidiNotes(selectedTrack.notes, noteDuration),
                    });
                  }
                }}
                className="ml-1 px-2 py-0.5 rounded bg-[#23322b] hover:bg-[#57d99f] hover:text-stone-950 text-[#57d99f] font-bold border border-[#2f453a] transition-colors disabled:opacity-40 disabled:pointer-events-none"
                title="Quantize all notes on this track to the active grid division (Q)"
              >
                Quantize
              </button>
            </div>
          )}

          {/* Smooth Exponential Horizontal Zoom Slider & Reset */}
          {(activeTab === 'piano' || activeTab === 'drumlanes') && (
            <div className="flex items-center gap-1 bg-white/[0.04] backdrop-blur-md px-1.5 py-0.5 rounded-[7px] border border-white/[0.09] text-[10px] font-mono shrink-0">
              <span className="text-[#6c7d74]">Zoom:</span>
              <button
                onClick={() => {
                  const scroller = scrollRef.current;
                  const visW = Math.max(100, (scroller?.clientWidth ?? 600) - 64);
                  applyHorizontalZoom(stepPixelWidth * 0.78, visW * 0.5);
                }}
                className="px-1 text-[#8e9e95] hover:text-[#57d99f] font-bold"
                title="Zoom Out Piano Roll"
              >
                -
              </button>
              <input
                type="range"
                aria-label="Piano Roll Zoom"
                data-testid="piano-roll-zoom-slider"
                min={0}
                max={1000}
                step={2}
                value={Math.round(
                  (Math.log(Math.max(MIN_PIANO_STEP_PX, Math.min(MAX_PIANO_STEP_PX, stepPixelWidth)) / MIN_PIANO_STEP_PX) /
                    Math.log(MAX_PIANO_STEP_PX / MIN_PIANO_STEP_PX)) *
                    1000
                )}
                onChange={(e) => {
                  const t = Number(e.target.value) / 1000;
                  const nextStep = MIN_PIANO_STEP_PX * Math.pow(MAX_PIANO_STEP_PX / MIN_PIANO_STEP_PX, t);
                  const scroller = scrollRef.current;
                  const visW = Math.max(100, (scroller?.clientWidth ?? 600) - 64);
                  applyHorizontalZoom(nextStep, visW * 0.5);
                }}
                className="w-16 h-1 bg-[#252c28] rounded appearance-none cursor-pointer accent-[#57d99f]"
                title="Slide to zoom smoothly (or Ctrl+Wheel / drag ruler • Ctrl+Shift+Wheel or Alt+Wheel adjusts row height)"
              />
              <button
                onClick={() => {
                  const scroller = scrollRef.current;
                  const visW = Math.max(100, (scroller?.clientWidth ?? 600) - 64);
                  applyHorizontalZoom(stepPixelWidth * 1.28, visW * 0.5);
                }}
                className="px-1 text-[#8e9e95] hover:text-[#57d99f] font-bold"
                title="Zoom In Piano Roll"
              >
                +
              </button>
              <button
                onClick={() => {
                  const scroller = scrollRef.current;
                  const visW = Math.max(100, (scroller?.clientWidth ?? 600) - 64);
                  applyHorizontalZoom(DEFAULT_PIANO_STEP_PX, visW * 0.5);
                }}
                className="text-[9px] text-[#57d99f] hover:underline font-bold w-9 text-right tabular-nums"
                title="Click to reset Piano Roll zoom to 100%"
              >
                {Math.round((stepPixelWidth / DEFAULT_PIANO_STEP_PX) * 100)}%
              </button>
            </div>
          )}

          {/* Live Recording Badge */}
          {isRecording && (
            <div className="flex items-center gap-1.5 bg-red-950/80 border border-red-500/60 text-red-300 px-2 py-1 rounded text-[10px] font-mono animate-pulse">
              <Disc className="w-3 h-3 text-red-400 fill-red-400" />
              <span>REC ON</span>
            </div>
          )}

          {/* Clear Notes Button */}
          {(activeTab === 'piano' || activeTab === 'drumlanes') && selectedTrack.notes.length > 0 && (
            <button
              onClick={onClearNotes}
              className="flex items-center gap-1.5 px-2 py-1 rounded border border-transparent hover:border-red-500/30 hover:bg-red-950/30 text-[10.5px] text-[#8e9e95] hover:text-red-400 transition-colors"
              title="Clear all sequenced notes"
            >
              <Trash2 className="w-3 h-3" />
              <span>Clear</span>
            </button>
          )}

          {/* Full Screen Toggle (Custom height is dragged freely via the top splitter bar) */}
          <div className="flex items-center bg-white/[0.04] p-1 rounded-[7px] border border-white/[0.09] text-[10px] font-mono">
            <button
              onClick={() => {
                setIsFullScreen(!isFullScreen);
                setIsMinimized(false);
              }}
              className={`px-2.5 py-0.5 rounded flex items-center gap-1.5 transition-colors ${
                isFullScreen
                  ? 'bg-[#57d99f] text-stone-950 font-bold'
                  : 'text-[#8e9e95] hover:text-white'
              }`}
              title={isFullScreen ? 'Exit Full Screen' : 'Toggle Full Screen Piano Roll View'}
            >
              {isFullScreen ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
              <span>{isFullScreen ? 'Exit Full' : 'Full'}</span>
            </button>
          </div>

          {/* Minimize / Maximize Deck Toggle */}
          <button
            onClick={() => {
              if (isFullScreen) setIsFullScreen(false);
              setIsMinimized(!isMinimized);
            }}
            className="p-1.5 rounded-[7px] text-[#7e8f86] hover:text-[#57d99f] hover:bg-white/[0.06] transition-colors"
            title={isMinimized ? 'Expand Piano Roll' : 'Minimize Piano Roll'}
          >
            {isMinimized ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      {!isMinimized && (
        <div className="flex-1 flex overflow-hidden min-h-0">
          {activeTab === 'instrument' && isKeyInstrumentTrack ? (
            isAetherWaveInstrumentId(selectedTrack.keyInstrumentId) ? (
              <AetherWaveFaceplate
                track={selectedTrack}
                bpm={bpm}
                isPlaying={isPlaying}
                onUpdateTrack={(trackId, updates) => onUpdateTrack?.(trackId, updates)}
                onOpenPianoRoll={() => setActiveTab('piano')}
                lastNoteEvent={lastNoteActivity}
              />
            ) : isSynthInstrumentId(selectedTrack.keyInstrumentId) ? (
              <SynthInstrumentFaceplate
                track={selectedTrack}
                bpm={bpm}
                onUpdateTrack={(trackId, updates) => onUpdateTrack?.(trackId, updates)}
                onOpenPianoRoll={() => setActiveTab('piano')}
                lastNoteEvent={lastNoteActivity}
              />
            ) : isOrchestraInstrumentId(selectedTrack.keyInstrumentId) ? (
              <OrchestraInstrumentFaceplate
                track={selectedTrack}
                onUpdateTrack={(trackId, updates) => onUpdateTrack?.(trackId, updates)}
                onOpenPianoRoll={() => setActiveTab('piano')}
                lastNoteEvent={lastNoteActivity}
              />
            ) : isDrumVocalInstrumentId(selectedTrack.keyInstrumentId) ? (
              <DrumVocalInstrumentFaceplate
                track={selectedTrack}
                bpm={bpm}
                onUpdateTrack={(trackId, updates) => onUpdateTrack?.(trackId, updates)}
                onOpenPianoRoll={() => setActiveTab('piano')}
                lastNoteEvent={lastNoteActivity}
              />
            ) : (
              <KeyInstrumentFaceplate
                track={selectedTrack}
                bpm={bpm}
                onUpdateTrack={(trackId, updates) => onUpdateTrack?.(trackId, updates)}
                onOpenPianoRoll={() => setActiveTab('piano')}
                lastNoteEvent={lastNoteActivity}
              />
            )
          ) : activeTab === 'simpler' && isSimplerTrack ? (
            <SimplerDeck
              selectedTrack={selectedTrack}
              onUpdateTrack={(trackId, updates) => onUpdateTrack?.(trackId, updates)}
              onOpenPianoRoll={() => setActiveTab('piano')}
            />
          ) : activeTab === 'drumrack' && isDrumTrack ? (
            <DrumRackDeck
              selectedTrack={selectedTrack}
              drumPads={activePads}
              onUpdateDrumPads={onUpdateDrumPads}
              onUpdateTrack={onUpdateTrack}
              onOpenDrumRoll={() => setActiveTab('drumlanes')}
              isRecording={isRecording}
              onLiveRecordHit={(pad) => onLiveRecordNote?.(36 + pad.id, 0.25)}
            />
          ) : activeTab === 'fx' ? (
            <MasterFxDeviceStrip
              chain={selectedTrack.masterFxChain || []}
              onChangeChain={(nextChain) =>
                onUpdateTrack?.(selectedTrack.id, { masterFxChain: nextChain })
              }
              contextLabel={`${selectedTrack.name} · Track FX Device Strip`}
              accentColor={selectedTrack.color || '#57d99f'}
              isPlaying={isPlaying}
              signalLevel={
                isPlaying && trackLevels?.[selectedTrack.id]
                  ? Math.min(
                      1,
                      Math.max(
                        trackLevels[selectedTrack.id].left,
                        trackLevels[selectedTrack.id].right
                      ) / 100
                    )
                  : 0
              }
              focusedInstanceId={focusedFxInstanceId}
            />
          ) : (
            /* Endless Step Sequencer Grid (Drum Lanes OR Chromatic Piano Roll) */
            <div
              ref={scrollRef}
              data-testid="piano-roll-scroll"
              data-step-width={stepPixelWidth.toFixed(2)}
              data-row-height={isDrumLanesActive ? drumRowHeight.toFixed(2) : pianoRowHeight.toFixed(2)}
              onMouseDownCapture={(e) => {
                const isMiddle = e.button === 1;
                const isAltLeft = e.button === 0 && e.altKey;
                if (!isMiddle && !isAltLeft) return;
                const scroller = scrollRef.current;
                if (!scroller) return;
                if (isMiddle) {
                  e.preventDefault();
                  e.stopPropagation();
                }

                const startX = e.clientX;
                const startY = e.clientY;
                const startLeft = scroller.scrollLeft;
                const startTop = scroller.scrollTop;
                let engaged = isMiddle;
                if (engaged) setIsHandPanning(true);

                let panRaf: number | null = null;
                let latestX = startX;
                let latestY = startY;

                const flushHandPan = () => {
                  panRaf = null;
                  const el = scrollRef.current;
                  if (!el) return;
                  el.scrollLeft = Math.max(0, startLeft - (latestX - startX));
                  el.scrollTop = Math.max(0, startTop - (latestY - startY));
                };

                const onMove = (ev: MouseEvent) => {
                  latestX = ev.clientX;
                  latestY = ev.clientY;
                  if (!engaged && (Math.abs(latestX - startX) >= 4 || Math.abs(latestY - startY) >= 4)) {
                    engaged = true;
                    setIsHandPanning(true);
                  }
                  if (engaged && panRaf === null) {
                    panRaf = requestAnimationFrame(flushHandPan);
                  }
                };

                const onUp = () => {
                  if (panRaf !== null) cancelAnimationFrame(panRaf);
                  if (engaged) {
                    suppressNextClickRef.current = true;
                    setTimeout(() => {
                      suppressNextClickRef.current = false;
                    }, 0);
                  }
                  setIsHandPanning(false);
                  window.removeEventListener('mousemove', onMove);
                  window.removeEventListener('mouseup', onUp);
                };

                window.addEventListener('mousemove', onMove);
                window.addEventListener('mouseup', onUp);
              }}
              className={`flex-1 overflow-auto bg-transparent relative min-h-0 overscroll-contain ${
                isHandPanning ? 'cursor-grabbing' : ''
              }`}
            >
              <div
                className="flex flex-col relative min-h-full"
                style={{ width: `${64 + totalBeats * 4 * stepPixelWidth}px` }}
              >
                {/* Microsecond Precise Zero-Stutter Playhead Cursor (spans full scrolled height) */}
                <div
                  ref={pianoPlayheadRef}
                  className="absolute top-0 bottom-0 w-0.5 bg-[#57d99f] z-30 pointer-events-none shadow-[0_0_10px_#57d99f] will-change-transform"
                  style={{
                    left: 0,
                    transform: 'translate3d(64px, 0, 0)',
                  }}
                >
                  <div className="sticky top-0 w-0 h-0 border-l-[4px] border-l-transparent border-r-[4px] border-r-transparent border-t-[6px] border-t-[#57d99f] -translate-x-[3px] shadow-sm" />
                </div>

                {/* DRUM LANES VIEW: Named pads on the left, horizontal step lane per drum */}
                {isDrumTrack && activeTab === 'drumlanes' ? (
                  <>
                    {/* Top Bar Ruler (2D Hold-Drag: Up/Down = Zoom, Left/Right = Slide) */}
                    <div
                      data-testid="piano-roll-ruler"
                      data-step-width={stepPixelWidth.toFixed(2)}
                      onMouseDown={(e) => {
                        if (e.button !== 0 || e.altKey) return;
                        const scroller = scrollRef.current;
                        if (!scroller) return;
                        const rect = scroller.getBoundingClientRect();
                        const pointerGridX = e.clientX - rect.left - 64;
                        if (pointerGridX < 0) return;
                        const anchorBeat = Math.max(
                          0,
                          (scroller.scrollLeft + pointerGridX) / Math.max(1, stepPixelWidth * 4)
                        );
                        setRulerDrag({
                          startX: e.clientX,
                          startY: e.clientY,
                          startStepPx: stepPixelWidth,
                          anchorBeat,
                          pointerGridX,
                          hasDragged: false,
                        });
                      }}
                      className={`h-5 flex items-center sticky top-0 z-20 liquid-glass-card border-b border-white/[0.1] text-[9px] font-mono text-[#6c7d74] shrink-0 select-none ${
                        rulerDrag?.hasDragged ? 'cursor-grabbing' : 'cursor-move'
                      }`}
                      style={{ width: `${64 + totalBeats * 4 * stepPixelWidth}px` }}
                      title="Hold & drag up/down to zoom • Hold & drag left/right to slide smoothly"
                    >
                      <div className="w-16 h-full flex items-center shrink-0 sticky left-0 z-30 liquid-glass-card px-2 font-bold text-[#8e9e95] border-r border-white/[0.1] cursor-default">
                        Pad
                      </div>
                      {Array.from({ length: totalBeats }).map((_, beatIdx) => {
                        const barNum = Math.floor(beatIdx / 4) + 1;
                        const quarter = (beatIdx % 4) + 1;
                        const isBarStart = quarter === 1;
                        const beatW = stepPixelWidth * 4;
                        const showSubLabel = beatW >= 44;

                        return (
                          <div
                            key={beatIdx}
                            className={`shrink-0 h-full flex items-center pl-1 border-r overflow-hidden ${
                              isBarStart
                                ? 'border-white/[0.14] text-[#57d99f] font-bold bg-white/[0.04]'
                                : 'border-white/[0.05] text-[#6c7d74]'
                            }`}
                            style={{ width: `${beatW}px` }}
                          >
                            {isBarStart ? `${barNum}.1` : showSubLabel ? `.${quarter}` : ''}
                          </div>
                        );
                      })}
                    </div>

                    {/* Drum Pad Lanes (Pad 15 down to Pad 0) */}
                    {drumLanes.map(({ pad, pitch, name, color, key }) => {
                      const rowNotes = selectedTrack.notes.filter((n) => n.pitch === pitch);
                      const laneGridBg = buildPianoRollGridBackground({
                        stepPixelWidth,
                        noteDuration,
                        variant: 'drum',
                      });

                      return (
                        <div
                          key={pad.id}
                          className="flex border-b border-[#1b221e] hover:brightness-110 group shrink-0"
                          style={{ height: `${drumRowHeight}px` }}
                        >
                          {/* Sticky Left Pad Trigger Button */}
                          <button
                            onClick={() => handleAuditionPad(pad)}
                            className="w-16 h-full sticky left-0 z-10 flex items-center justify-between px-1.5 text-[9.5px] font-mono border-r border-white/[0.1] liquid-glass-card hover:brightness-125 text-[#cfdad4] transition-colors shrink-0 cursor-pointer"
                            style={{ borderLeft: `3px solid ${color}` }}
                            title={`Click to audition ${name} (${key})`}
                          >
                            <span className="truncate">{name}</span>
                            <span className="text-[7.5px] text-[#6c7d74] font-bold opacity-60">
                              {key}
                            </span>
                          </button>

                          {/* GPU-Composited Step Grid + Interactive Notes for this Drum Lane */}
                          <div
                            className="flex-1 relative cursor-pointer"
                            style={laneGridBg}
                            onClick={(e) => {
                              if (suppressNextClickRef.current) return;
                              const rect = e.currentTarget.getBoundingClientRect();
                              const beatPos = computePianoRollBeatFromOffset({
                                offsetPx: e.clientX - rect.left,
                                stepPixelWidth,
                                noteDuration,
                              });
                              void handleCellClick(pitch, beatPos, pad, e.altKey);
                            }}
                            title={`${name} • Click to place drum hit (Ctrl+Wheel zoom, Middle/Alt+drag pan)`}
                          >
                            {/* Ghost Drum Hits from other tracks */}
                            {showGhostNotes &&
                              ghostNotes
                                .filter((g) => g.note.pitch === pitch)
                                .map((gn) => {
                                  const leftPx = (gn.note.startBeat / 0.25) * stepPixelWidth;
                                  const widthPx = Math.max(
                                    Math.max(4, stepPixelWidth - 2),
                                    (gn.note.durationBeats / 0.25) * stepPixelWidth - 2
                                  );
                                  return (
                                    <div
                                      key={`ghost_${gn.trackId}_${gn.note.id}`}
                                      data-testid={`ghost-note-${gn.trackId}-${gn.note.id}`}
                                      className="absolute top-1 bottom-1 rounded-xs pointer-events-none z-10 flex items-center px-1"
                                      style={{
                                        left: `${leftPx}px`,
                                        width: `${widthPx}px`,
                                        backgroundColor: `${gn.color}28`,
                                        border: `1px dashed ${gn.color}90`,
                                      }}
                                    >
                                      <span className="text-[7px] font-mono text-white/50 truncate">
                                        {gn.trackName}
                                      </span>
                                    </div>
                                  );
                                })}

                            {/* Sequenced Drum Note Hits for this lane */}
                            {rowNotes.map((note) => {
                              const leftPx = (note.startBeat / 0.25) * stepPixelWidth;
                              const widthPx = Math.max(
                                Math.max(4, stepPixelWidth - 2),
                                (note.durationBeats / 0.25) * stepPixelWidth - 2
                              );
                              const isSelected = selectedNoteId === note.id;
                              const vel = clampVelocity(note.velocity);
                              const velOpacity = 0.42 + 0.58 * (vel / 127);

                              return (
                                <div
                                  key={note.id}
                                  data-testid={`drum-note-${note.id}`}
                                  data-velocity={vel}
                                  onMouseDown={(e) => {
                                    if (e.button !== 0 || e.altKey) return;
                                    e.stopPropagation();
                                    setSelectedNoteId(note.id);
                                    setDraggingNote({
                                      noteId: note.id,
                                      initialStartBeat: note.startBeat,
                                      initialPitch: note.pitch,
                                      startX: e.clientX,
                                      startY: e.clientY,
                                    });
                                  }}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedNoteId(note.id);
                                  }}
                                  onDoubleClick={(e) => {
                                    e.stopPropagation();
                                    onDeleteNote(note.id);
                                    if (selectedNoteId === note.id) setSelectedNoteId(null);
                                  }}
                                  onContextMenu={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    onDeleteNote(note.id);
                                    if (selectedNoteId === note.id) setSelectedNoteId(null);
                                  }}
                                  className={`absolute top-0.5 bottom-0.5 rounded-xs shadow-xs flex items-center justify-between z-20 transition-colors border cursor-grab active:cursor-grabbing ${
                                    isSelected
                                      ? 'border-white ring-2 ring-white/80 shadow-md'
                                      : 'border-white/20 hover:opacity-95'
                                  }`}
                                  style={{
                                    left: `${leftPx}px`,
                                    width: `${widthPx}px`,
                                    backgroundColor: color,
                                    opacity: velOpacity,
                                  }}
                                  title={`${name} • Vel ${vel} • Double-click or Right-click to delete. Drag edges to resize.`}
                                >
                                  {/* Left Edge Drag Handle to resize note start */}
                                  <div
                                    onMouseDown={(e) => {
                                      if (e.button !== 0 || e.altKey) return;
                                      e.stopPropagation();
                                      setSelectedNoteId(note.id);
                                      setResizingNote({
                                        noteId: note.id,
                                        startBeat: note.startBeat,
                                        initialDur: note.durationBeats,
                                        startX: e.clientX,
                                        edge: 'left',
                                      });
                                    }}
                                    className="w-2 h-full cursor-ew-resize hover:bg-white/60 active:bg-white rounded-l-xs flex items-center justify-center shrink-0 border-r border-black/10"
                                    title="Drag left edge to resize note start"
                                  >
                                    <div className="w-0.5 h-2 bg-stone-900/60 rounded-full" />
                                  </div>

                                  <span className="text-[7.5px] font-bold text-stone-950 truncate select-none px-0.5 pointer-events-none">
                                    {key}
                                  </span>

                                  {/* Right Edge Drag Handle to resize note end */}
                                  <div
                                    onMouseDown={(e) => {
                                      if (e.button !== 0 || e.altKey) return;
                                      e.stopPropagation();
                                      setSelectedNoteId(note.id);
                                      setResizingNote({
                                        noteId: note.id,
                                        startBeat: note.startBeat,
                                        initialDur: note.durationBeats,
                                        startX: e.clientX,
                                        edge: 'right',
                                      });
                                    }}
                                    className="w-2.5 h-full cursor-ew-resize hover:bg-white/60 active:bg-white rounded-r-xs flex items-center justify-center shrink-0 border-l border-black/10"
                                    title="Drag right edge to resize note length"
                                  >
                                    <div className="w-0.5 h-2 bg-stone-900/60 rounded-full" />
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                    {/* Seamless bottom grid filler when deck height exceeds 16 drum lanes */}
                    <div className="flex flex-1 min-h-0">
                      <div className="w-16 sticky left-0 z-10 liquid-glass-card border-r border-white/[0.1] shrink-0" />
                      <div
                        className="flex-1"
                        style={buildPianoRollGridBackground({
                          stepPixelWidth,
                          noteDuration,
                          variant: 'drum',
                        })}
                      />
                    </div>
                  </>
                ) : (
                  /* Chromatic Piano Roll (Traditional Black & White Piano Keys) */
                  <>
                    {/* Endless Time Bar Ruler across the top (2D Hold-Drag: Up/Down = Zoom, Left/Right = Slide) */}
                    <div
                      data-testid="piano-roll-ruler"
                      data-step-width={stepPixelWidth.toFixed(2)}
                      onMouseDown={(e) => {
                        if (e.button !== 0 || e.altKey) return;
                        const scroller = scrollRef.current;
                        if (!scroller) return;
                        const rect = scroller.getBoundingClientRect();
                        const pointerGridX = e.clientX - rect.left - 64;
                        if (pointerGridX < 0) return;
                        const anchorBeat = Math.max(
                          0,
                          (scroller.scrollLeft + pointerGridX) / Math.max(1, stepPixelWidth * 4)
                        );
                        setRulerDrag({
                          startX: e.clientX,
                          startY: e.clientY,
                          startStepPx: stepPixelWidth,
                          anchorBeat,
                          pointerGridX,
                          hasDragged: false,
                        });
                      }}
                      className={`h-5 flex items-center sticky top-0 z-20 liquid-glass-card border-b border-white/[0.1] text-[9px] font-mono text-[#6c7d74] shrink-0 select-none ${
                        rulerDrag?.hasDragged ? 'cursor-grabbing' : 'cursor-move'
                      }`}
                      style={{ width: `${64 + totalBeats * 4 * stepPixelWidth}px` }}
                      title="Hold & drag up/down to zoom • Hold & drag left/right to slide smoothly"
                    >
                      <div className="w-16 h-full flex items-center shrink-0 sticky left-0 z-30 liquid-glass-card px-2 font-bold text-[#8e9e95] border-r border-white/[0.1] cursor-default">
                        Keys
                      </div>
                      {Array.from({ length: totalBeats }).map((_, beatIdx) => {
                        const barNum = Math.floor(beatIdx / 4) + 1;
                        const quarter = (beatIdx % 4) + 1;
                        const isBarStart = quarter === 1;
                        const beatW = stepPixelWidth * 4;
                        const showSubLabel = beatW >= 44;

                        return (
                          <div
                            key={beatIdx}
                            className={`shrink-0 h-full flex items-center pl-1 border-r overflow-hidden ${
                              isBarStart
                                ? 'border-white/[0.14] text-[#57d99f] font-bold bg-white/[0.04]'
                                : 'border-white/[0.05] text-[#6c7d74]'
                            }`}
                            style={{ width: `${beatW}px` }}
                          >
                            {isBarStart ? `${barNum}.1` : showSubLabel ? `.${quarter}` : ''}
                          </div>
                        );
                      })}
                    </div>

                    {/* Chromatic Piano Key Rows (96 down to 24) */}
                    {allPitches.map((k) => {
                      const isC = k.name.startsWith('C') && !k.isBlack;
                      const keyGridBg = buildPianoRollGridBackground({
                        stepPixelWidth,
                        noteDuration,
                        variant: 'chromatic',
                        isBlackKey: k.isBlack,
                        isCKey: isC,
                      });

                      return (
                        <div
                          key={k.pitch}
                          className={`flex border-b border-white/[0.05] group shrink-0 ${
                            isC ? 'border-b-white/[0.12]' : ''
                          }`}
                          style={{ height: `${pianoRowHeight}px` }}
                        >
                          {/* Realistic Acoustic Ivory & 3D Ebony Piano Key */}
                          <div className="w-16 h-full sticky left-0 z-10 flex items-center shrink-0 border-r border-white/[0.1] bg-black/15">
                            <button
                              onClick={() => handleAuditionKey(k.pitch)}
                              className={`w-full h-full flex items-center justify-between px-2 text-[8.5px] font-mono transition-colors select-none active:translate-x-0.5 ${
                                k.isBlack
                                  ? 'bg-gradient-to-r from-[#262c28] via-[#171a18] to-[#0d0f0e] text-[#9caea4] hover:text-white border-y border-[#343e38] border-r-2 border-r-[#0a0c0b] shadow-[2px_1px_3px_rgba(0,0,0,0.7)] w-13 rounded-r-xs z-20'
                                  : 'bg-gradient-to-r from-[#fbfcfb] to-[#e1e7e2] text-[#141816] hover:bg-white border-b border-[#bcc8bf] shadow-[inset_0_-2px_0_#b2c0b7] z-10'
                              }`}
                              title={`Audition ${k.name} (Key ${k.pitch})`}
                            >
                              <span className={isC ? 'text-[#047857] font-black' : k.isBlack ? 'font-medium' : 'font-bold'}>
                                {k.name}
                              </span>
                              <div className="flex items-center gap-0.5">
                                {showGhostNotes && ghostPitchSet.has(k.pitch) && (
                                  <span
                                    data-ghost-key="true"
                                    className="w-1.5 h-1.5 rounded-full bg-amber-400/80 shadow-xs"
                                    title="Pitch used in ghost track"
                                  />
                                )}
                                {isC && (
                                  <span className="w-1.5 h-1.5 rounded-full bg-[#10b981] shadow-xs" />
                                )}
                              </div>
                            </button>
                          </div>

                          {/* GPU-Composited Step Grid + Interactive Notes for this pitch */}
                          <div
                            className="flex-1 relative cursor-pointer"
                            style={keyGridBg}
                            onClick={(e) => {
                              if (suppressNextClickRef.current) return;
                              const rect = e.currentTarget.getBoundingClientRect();
                              const beatPos = computePianoRollBeatFromOffset({
                                offsetPx: e.clientX - rect.left,
                                stepPixelWidth,
                                noteDuration,
                              });
                              void handleCellClick(k.pitch, beatPos, undefined, e.altKey);
                            }}
                            title={`${k.name} • Click to place note (Ctrl+Wheel zoom, Alt+Wheel key height, Middle/Alt+drag pan)`}
                          >
                            {/* Render Ghost Notes on this pitch behind active notes (click-through) */}
                            {showGhostNotes &&
                              ghostNotes
                                .filter((g) => g.note.pitch === k.pitch)
                                .map((gn) => {
                                  const leftPx = (gn.note.startBeat / 0.25) * stepPixelWidth;
                                  const widthPx = Math.max(
                                    Math.max(4, stepPixelWidth - 2),
                                    (gn.note.durationBeats / 0.25) * stepPixelWidth - 2
                                  );
                                  return (
                                    <div
                                      key={`ghost_${gn.trackId}_${gn.note.id}`}
                                      data-testid={`ghost-note-${gn.trackId}-${gn.note.id}`}
                                      className="absolute top-0.5 bottom-0.5 rounded-xs pointer-events-none z-10 flex items-center px-1"
                                      style={{
                                        left: `${leftPx}px`,
                                        width: `${widthPx}px`,
                                        backgroundColor: `${gn.color}28`,
                                        border: `1px dashed ${gn.color}88`,
                                      }}
                                    >
                                      <span className="text-[7px] font-mono text-white/45 truncate">
                                        {gn.trackName}
                                      </span>
                                    </div>
                                  );
                                })}

                            {/* Render active notes on this chromatic key */}
                            {selectedTrack.notes
                              .filter((n) => n.pitch === k.pitch)
                              .map((note) => {
                                const leftPx = (note.startBeat / 0.25) * stepPixelWidth;
                                const widthPx = Math.max(
                                  Math.max(4, stepPixelWidth - 2),
                                  (note.durationBeats / 0.25) * stepPixelWidth - 2
                                );
                                const isSelected = selectedNoteId === note.id;
                                const vel = clampVelocity(note.velocity);
                                const velOpacity = 0.42 + 0.58 * (vel / 127);

                                return (
                                  <div
                                    key={note.id}
                                    data-testid={`piano-note-${note.id}`}
                                    data-velocity={vel}
                                    onMouseDown={(e) => {
                                      if (e.button !== 0 || e.altKey) return;
                                      e.stopPropagation();
                                      setSelectedNoteId(note.id);
                                      setDraggingNote({
                                        noteId: note.id,
                                        initialStartBeat: note.startBeat,
                                        initialPitch: note.pitch,
                                        startX: e.clientX,
                                        startY: e.clientY,
                                      });
                                    }}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedNoteId(note.id);
                                    }}
                                    onDoubleClick={(e) => {
                                      e.stopPropagation();
                                      onDeleteNote(note.id);
                                      if (selectedNoteId === note.id) setSelectedNoteId(null);
                                    }}
                                    onContextMenu={(e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      onDeleteNote(note.id);
                                      if (selectedNoteId === note.id) setSelectedNoteId(null);
                                    }}
                                    className={`absolute top-0.5 bottom-0.5 rounded-xs shadow-sm flex items-center justify-between z-20 transition-colors border cursor-grab active:cursor-grabbing ${
                                      isSelected
                                        ? 'bg-[#70f2b6] border-white ring-2 ring-white/90 shadow-md'
                                        : 'bg-[#57d99f] border-[#85f3c5] hover:bg-[#68e4aa]'
                                    }`}
                                    style={{
                                      left: `${leftPx}px`,
                                      width: `${widthPx}px`,
                                      opacity: velOpacity,
                                    }}
                                    title={`${k.name} (${note.durationBeats.toFixed(2)} beats • Vel ${vel}) • Double-click or Right-click to delete.`}
                                  >
                                    {/* Left Edge Drag Handle to resize note start */}
                                    <div
                                      onMouseDown={(e) => {
                                        if (e.button !== 0 || e.altKey) return;
                                        e.stopPropagation();
                                        setSelectedNoteId(note.id);
                                        setResizingNote({
                                          noteId: note.id,
                                          startBeat: note.startBeat,
                                          initialDur: note.durationBeats,
                                          startX: e.clientX,
                                          edge: 'left',
                                        });
                                      }}
                                      className="w-2 h-full cursor-ew-resize hover:bg-stone-950/40 active:bg-stone-950/60 rounded-l-xs flex items-center justify-center shrink-0 border-r border-stone-900/10"
                                      title="Drag left edge to resize note start"
                                    >
                                      <div className="w-0.5 h-2 bg-stone-950/50 rounded-full" />
                                    </div>

                                    <span className="text-[8px] font-bold text-stone-950 truncate select-none px-0.5 pointer-events-none">
                                      {k.name}
                                    </span>

                                    {/* Right Edge Drag Handle to resize note length */}
                                    <div
                                      onMouseDown={(e) => {
                                        if (e.button !== 0 || e.altKey) return;
                                        e.stopPropagation();
                                        setSelectedNoteId(note.id);
                                        setResizingNote({
                                          noteId: note.id,
                                          startBeat: note.startBeat,
                                          initialDur: note.durationBeats,
                                          startX: e.clientX,
                                          edge: 'right',
                                        });
                                      }}
                                      className="w-2.5 h-full cursor-ew-resize hover:bg-stone-950/40 active:bg-stone-950/60 rounded-r-xs flex items-center justify-center shrink-0 border-l border-stone-900/10"
                                      title="Drag right edge to resize note duration"
                                    >
                                      <div className="w-0.5 h-2 bg-stone-950/50 rounded-full" />
                                    </div>
                                  </div>
                                );
                              })}
                          </div>
                        </div>
                      );
                    })}
                  </>
                )}

                {/* STICKY BOTTOM CUSTOM VELOCITY LANE (aligned 1:1 horizontally with notes & beats) */}
                {showVelocityLane && (
                  <div
                    data-testid="velocity-lane"
                    className="sticky bottom-0 z-30 flex flex-col border-t-2 border-white/[0.14] shrink-0 shadow-[0_-4px_12px_rgba(0,0,0,0.35)]"
                    style={{
                      height: `${velocityLaneHeight}px`,
                      width: `${64 + totalBeats * 4 * stepPixelWidth}px`,
                      backgroundColor: 'color-mix(in srgb, var(--daw-surface) 86%, transparent)',
                    }}
                  >
                    {/* Resizable Top Border */}
                    <div
                      onMouseDown={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setIsResizingVelocityLane(true);
                        setVelResizeStartY(e.clientY);
                        setVelStartHeight(velocityLaneHeight);
                      }}
                      className="h-1.5 w-full bg-white/[0.04] hover:bg-[var(--daw-accent)] cursor-row-resize shrink-0 transition-colors"
                      title="Drag up or down to resize Velocity Lane height"
                    />

                    <div className="flex-1 flex min-h-0">
                      {/* Sticky Left Velocity Readout & Direct Slider */}
                      {(() => {
                        const selNote = selectedTrack.notes.find((n) => n.id === selectedNoteId);
                        const activeVel = selNote ? clampVelocity(selNote.velocity) : defaultDrawVelocity;
                        return (
                          <div className="w-16 sticky left-0 z-30 bg-[var(--daw-surface)] border-r border-[var(--daw-border)] px-1.5 pt-1 pb-2 flex flex-col justify-between shrink-0 overflow-hidden">
                            <div className="flex items-center justify-between text-[8.5px] font-mono leading-none">
                              <span className="text-[var(--daw-text-muted)] font-bold">VEL</span>
                              <span
                                data-testid="selected-velocity-value"
                                className="text-[var(--daw-accent)] font-bold tabular-nums"
                              >
                                {activeVel}
                              </span>
                            </div>
                            <div className="px-0.5 flex items-center">
                              <input
                                data-testid="selected-velocity-slider"
                                type="range"
                                min={1}
                                max={127}
                                value={activeVel}
                                onChange={(e) => {
                                  const val = clampVelocity(Number(e.target.value));
                                  if (selNote) {
                                    updateNoteVelocity(selNote.id, val);
                                  } else {
                                    setDefaultDrawVelocity(val);
                                  }
                                }}
                                className="w-full max-w-full block m-0 accent-[var(--daw-accent)] cursor-pointer h-1.5"
                                title={
                                  selNote
                                    ? `Adjust selected note velocity (${activeVel})`
                                    : `Default draw velocity (${activeVel})`
                                }
                              />
                            </div>
                            <span className="text-[7.5px] font-mono text-[var(--daw-text-subtle)] truncate leading-tight">
                              {selNote ? 'Selected' : 'Draw Vel'}
                            </span>
                          </div>
                        );
                      })()}

                      {/* Velocity Stems & Horizontal Sweep Canvas */}
                      <div
                        ref={velocityCanvasRef}
                        data-testid="velocity-canvas"
                        onMouseDown={(e) => {
                          e.stopPropagation();
                          const rect = velocityCanvasRef.current?.getBoundingClientRect();
                          if (!rect) return;
                          const normY = Math.max(
                            0,
                            Math.min(1, 1 - (e.clientY - rect.top) / Math.max(20, rect.height - 8))
                          );
                          const vel = clampVelocity(Math.round(normY * 127));
                          const beatAtX = Math.max(0, (e.clientX - rect.left) / (stepPixelWidth * 4));
                          const hit = selectedTrack.notes.find(
                            (n) => Math.abs(n.startBeat - beatAtX) <= 0.16
                          );
                          if (hit) {
                            setSelectedNoteId(hit.id);
                            updateNoteVelocity(hit.id, vel);
                            setVelocityPaintState({ activeNoteId: hit.id });
                          } else {
                            setVelocityPaintState({ activeNoteId: null });
                          }
                        }}
                        className="flex-1 relative bg-black/25 backdrop-blur-md cursor-crosshair overflow-hidden"
                      >
                        {/* 50% & 100% Reference Guidelines */}
                        <div className="absolute inset-x-0 top-1/2 border-t border-dashed border-[#242e29] pointer-events-none" />

                        {/* Beat Vertical Lines (GPU-composited repeating CSS grid synced 1:1 with stepPixelWidth) */}
                        <div
                          className="absolute inset-0 pointer-events-none"
                          style={{
                            backgroundImage: `repeating-linear-gradient(to right, transparent 0, transparent ${Math.max(1, stepPixelWidth * 16 - 1)}px, #2b3930 ${Math.max(1, stepPixelWidth * 16 - 1)}px, #2b3930 ${stepPixelWidth * 16}px), repeating-linear-gradient(to right, transparent 0, transparent ${Math.max(1, stepPixelWidth * 4 - 1)}px, #19201c ${Math.max(1, stepPixelWidth * 4 - 1)}px, #19201c ${stepPixelWidth * 4}px)`,
                            backgroundSize: `${stepPixelWidth * 16}px 100%, ${stepPixelWidth * 4}px 100%`,
                          }}
                        />

                        {/* Interactive Note Velocity Stems */}
                        {selectedTrack.notes.map((note) => {
                          const vel = clampVelocity(note.velocity);
                          const pct = Math.max(4, Math.round((vel / 127) * 100));
                          const leftPx = (note.startBeat / 0.25) * stepPixelWidth + Math.max(0, Math.min(6, stepPixelWidth * 0.25));
                          const isSelected = selectedNoteId === note.id;
                          return (
                            <div
                              key={`vel_${note.id}`}
                              data-testid={`velocity-bar-${note.id}`}
                              data-velocity={vel}
                              onMouseDown={(e) => {
                                e.stopPropagation();
                                setSelectedNoteId(note.id);
                                const rect = velocityCanvasRef.current?.getBoundingClientRect();
                                if (rect) {
                                  const normY = Math.max(
                                    0,
                                    Math.min(1, 1 - (e.clientY - rect.top) / Math.max(20, rect.height - 8))
                                  );
                                  updateNoteVelocity(note.id, Math.round(normY * 127));
                                }
                                setVelocityPaintState({ activeNoteId: note.id });
                              }}
                              className="absolute bottom-0 w-3 flex flex-col items-center justify-end cursor-ns-resize z-10 group"
                              style={{ left: `${leftPx}px`, height: '100%' }}
                              title={`Velocity: ${vel} (Drag up/down)`}
                            >
                              {isSelected && (
                                <span
                                  className="absolute px-1 rounded bg-[#141816]/95 border border-[#57d99f]/50 text-[7px] font-mono font-bold text-white leading-tight pointer-events-none z-20"
                                  style={{ bottom: `${Math.min(78, Math.max(6, pct + 2))}%` }}
                                >
                                  {vel}
                                </span>
                              )}
                              <div
                                className={`w-2 rounded-t transition-colors ${
                                  isSelected
                                    ? 'bg-white shadow-[0_0_6px_rgba(255,255,255,0.8)]'
                                    : 'bg-[#57d99f] group-hover:bg-[#7ef3be]'
                                }`}
                                style={{ height: `${pct}%` }}
                              />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
