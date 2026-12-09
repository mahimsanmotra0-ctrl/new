import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronDown,
  ChevronUp,
  Lock,
  MousePointer2,
  Pencil,
  Repeat,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import type {
  AutomationCurveType,
  AutomationPoint,
  ClipEnvelopeEditorState,
  ClipEnvelopeGridDivision,
  ClipEnvelopeLane,
  ClipEnvelopeModeTab,
  ClipEnvelopeMpeSubLane,
  ClipEnvelopeStampShape,
  MidiNote,
  Track,
  UniversalMacroKnob,
} from '../types/daw';
import { clamp01, upsertAutomationPoint } from '../utils/automationEngine';
import { publishCompactHud } from '../utils/workspaceManager';
import {
  CLIP_ENVELOPE_GRID_OPTIONS,
  CLIP_ENVELOPE_STAMP_SHAPES,
  ClipEnvelopeDeviceOption,
  applyMpeGlidePresetToNote,
  applyStampToClipEnvelopeLane,
  compilePencilStrokeToEnvelopePoints,
  computeEnvelopeSegmentMidpoint,
  computePolyrhythmicRepeatCycles,
  computeVisibleEnvelopeBeatWindow,
  createEmptyClipEnvelopeLane,
  evaluateClipEnvelopeAtBeat,
  evaluateNoteMpeAtRelBeat,
  formatEnvelopeReadout,
  generateClipEnvelopeStamp,
  getNoteMpePoints,
  gridDivisionToBeats,
  normToRelativeOffsetPct,
  quantizeEnvelopeBeat,
  resolveClipEnvelopeDevices,
  snapSemitoneValue,
  updateEnvelopeSegmentTension,
  upsertClipEnvelopeLane,
  upsertNoteMpePoint,
} from '../utils/clipEnvelopes';
import { clampVelocity } from '../utils/timelineClips';

export interface ClipEnvelopesDrawerProps {
  contextKind: 'midi' | 'audio';
  track?: Track;
  universalKnobs?: UniversalMacroKnob[];
  notes?: MidiNote[];
  visibleNotes?: MidiNote[];
  selectedNoteId?: string | null;
  onSelectNote?: (noteId: string | null) => void;
  onUpdateNotes?: (nextNotes: MidiNote[]) => void;
  onUpdateNoteVelocity?: (noteId: string, velocity: number) => void;
  defaultDrawVelocity?: number;
  onChangeDefaultDrawVelocity?: (vel: number) => void;
  clipEnvelopes: ClipEnvelopeLane[];
  onChangeClipEnvelopes: (next: ClipEnvelopeLane[]) => void;
  editorState?: ClipEnvelopeEditorState;
  onChangeEditorState?: (next: ClipEnvelopeEditorState) => void;
  /** Total beats represented across clip / editor */
  totalBeats: number;
  /** Actual clip length in beats (for Sync to Clip button & polyrhythmic default) */
  clipDurationBeats: number;
  /** Piano-roll synced horizontal scroll state OR Audio viewport [viewStart..viewEnd] */
  scrollLeftPx?: number;
  viewportWidthPx?: number;
  pxPerBeat?: number;
  /** Audio Clip / Simpler normalized viewport [0..1] */
  audioViewStart?: number;
  audioViewEnd?: number;
  /** Expand / height control */
  isExpanded: boolean;
  onToggleExpanded: () => void;
  drawerHeightPx: number;
  onStartResizeHeight?: (e: React.MouseEvent<HTMLDivElement>) => void;
  /** Sticky left header width cap for wide horizontal Piano Roll scrollers */
  stickyHeaderWidthPx?: number;
}

/**
 * Typed State Hook for managing Clip Envelopes & Editor State immutably on a Track or Clip.
 */
export function useClipEnvelopeDrawerState(params: {
  track?: Track;
  onUpdateTrack?: (trackId: string, updates: Partial<Track>) => void;
  clipDurationBeats?: number;
}) {
  const { track, onUpdateTrack } = params;
  const clipEnvelopes = useMemo(() => track?.clipEnvelopes ?? [], [track?.clipEnvelopes]);
  const editorState = useMemo(() => track?.clipEnvelopeState ?? {}, [track?.clipEnvelopeState]);

  const setClipEnvelopes = useCallback(
    (next: ClipEnvelopeLane[]) => {
      if (!track || !onUpdateTrack) return;
      onUpdateTrack(track.id, { clipEnvelopes: next });
    },
    [track, onUpdateTrack]
  );

  const setEditorState = useCallback(
    (next: ClipEnvelopeEditorState) => {
      if (!track || !onUpdateTrack) return;
      onUpdateTrack(track.id, {
        clipEnvelopeState: {
          ...(track.clipEnvelopeState || {}),
          ...next,
        },
      });
    },
    [track, onUpdateTrack]
  );

  return {
    clipEnvelopes,
    editorState,
    setClipEnvelopes,
    setEditorState,
  };
}

interface ThemeCanvasPalette {
  isLight: boolean;
  accent: string;
  accent2: string;
  surface: string;
  text: string;
  textMuted: string;
  border: string;
  gridBar: string;
  gridBeat: string;
  wellBg: string;
}

function readThemePalette(): ThemeCanvasPalette {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return {
      isLight: false,
      accent: '#57d99f',
      accent2: '#9be28f',
      surface: '#191c1b',
      text: '#e6ece9',
      textMuted: '#889b91',
      border: 'rgba(255,255,255,0.08)',
      gridBar: 'rgba(255,255,255,0.14)',
      gridBeat: 'rgba(255,255,255,0.06)',
      wellBg: 'rgba(11,15,13,0.72)',
    };
  }
  const s = getComputedStyle(document.documentElement);
  const v = (k: string, fb: string) => s.getPropertyValue(k).trim() || fb;
  const isLight = document.documentElement.getAttribute('data-color-mode') === 'light';
  return {
    isLight,
    accent: v('--daw-accent', '#57d99f'),
    accent2: v('--daw-accent-2', '#9be28f'),
    surface: v('--daw-surface', isLight ? '#eef5f1' : '#191c1b'),
    text: v('--daw-text', isLight ? '#13201a' : '#e6ece9'),
    textMuted: v('--daw-text-muted', isLight ? '#384c43' : '#889b91'),
    border: v('--daw-border', isLight ? 'rgba(19,32,26,0.14)' : 'rgba(255,255,255,0.08)'),
    gridBar: v('--daw-piano-grid-bar', 'rgba(255,255,255,0.14)'),
    gridBeat: v('--daw-piano-grid-beat', 'rgba(255,255,255,0.06)'),
    wellBg: v('--daw-well-bg', isLight ? 'rgba(235,244,239,0.58)' : 'rgba(11,15,13,0.52)'),
  };
}

function drawFourPointStarCue(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  color: string
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx, cy - radius * 0.7);
  ctx.lineTo(cx, cy + radius * 0.7);
  ctx.stroke();
  ctx.restore();
}

export const ClipEnvelopesDrawer: React.FC<ClipEnvelopesDrawerProps> = ({
  contextKind,
  track,
  universalKnobs,
  notes = [],
  visibleNotes,
  selectedNoteId = null,
  onSelectNote,
  onUpdateNotes,
  onUpdateNoteVelocity,
  defaultDrawVelocity = 110,
  onChangeDefaultDrawVelocity,
  clipEnvelopes,
  onChangeClipEnvelopes,
  editorState,
  onChangeEditorState,
  totalBeats,
  clipDurationBeats,
  scrollLeftPx = 0,
  viewportWidthPx = 900,
  pxPerBeat: pxPerBeatProp,
  audioViewStart = 0,
  audioViewEnd = 1,
  isExpanded,
  onToggleExpanded,
  drawerHeightPx,
  onStartResizeHeight,
  stickyHeaderWidthPx,
}) => {
  const defaultTab: ClipEnvelopeModeTab =
    contextKind === 'audio' ? 'clip_modulation' : 'velocity_chance';
  const [localTab, setLocalTab] = useState<ClipEnvelopeModeTab>(
    editorState?.activeTab || defaultTab
  );
  const activeTab: ClipEnvelopeModeTab =
    contextKind === 'audio' && localTab === 'velocity_chance' ? 'clip_modulation' : localTab;

  const [drawMode, setDrawMode] = useState<'breakpoint' | 'pencil'>(
    editorState?.drawMode || 'breakpoint'
  );
  const [segmentCurve, setSegmentCurve] = useState<AutomationCurveType>(
    editorState?.segmentCurve || 'scurve'
  );
  const [gridDivision, setGridDivision] = useState<ClipEnvelopeGridDivision>(
    editorState?.gridDivision || '1/16'
  );
  const [mpeSubLane, setMpeSubLane] = useState<ClipEnvelopeMpeSubLane>(
    editorState?.mpeSubLane || 'pitch'
  );
  const [snapSemitones, setSnapSemitones] = useState<boolean>(
    editorState?.snapSemitones ?? true
  );
  const [velChanceMode, setVelChanceMode] = useState<'velocity' | 'chance' | 'deviation'>('velocity');

  const [selectedDeviceId, setSelectedDeviceId] = useState<string>(
    editorState?.selectedDeviceId || ''
  );
  const [selectedParamId, setSelectedParamId] = useState<string>(
    editorState?.selectedParamId || ''
  );

  const [deviceDropdownOpen, setDeviceDropdownOpen] = useState<boolean>(false);
  const [paramDropdownOpen, setParamDropdownOpen] = useState<boolean>(false);
  const [menuAnchor, setMenuAnchor] = useState<{ left: number; bottom: number } | null>(null);
  const [hoveredStampShape, setHoveredStampShape] = useState<ClipEnvelopeStampShape | null>(null);
  const [hoverReadout, setHoverReadout] = useState<string | null>(null);
  const [selectedPointId, setSelectedPointId] = useState<string | null>(null);

  const [palette, setPalette] = useState<ThemeCanvasPalette>(() => readThemePalette());
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasBoxRef = useRef<HTMLDivElement | null>(null);
  const rulerBoxRef = useRef<HTMLDivElement | null>(null);
  const dropdownContainerRef = useRef<HTMLDivElement | null>(null);
  const deviceBtnRef = useRef<HTMLButtonElement | null>(null);
  const paramBtnRef = useRef<HTMLButtonElement | null>(null);
  const deviceMenuRef = useRef<HTMLDivElement | null>(null);
  const paramMenuRef = useRef<HTMLDivElement | null>(null);
  const [measuredCanvasW, setMeasuredCanvasW] = useState<number>(640);
  const [measuredCanvasH, setMeasuredCanvasH] = useState<number>(84);

  // Sync local activeTab when switching between MIDI and Audio tracks
  useEffect(() => {
    if (editorState?.activeTab) {
      setLocalTab(editorState.activeTab);
    } else {
      setLocalTab(contextKind === 'audio' ? 'clip_modulation' : 'velocity_chance');
    }
  }, [track?.id, contextKind]);

  // Theme reactive CSS var listener
  useEffect(() => {
    const refresh = () => setPalette(readThemePalette());
    refresh();
    if (typeof MutationObserver === 'undefined') return;
    const mo = new MutationObserver(refresh);
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-daw-theme', 'data-color-mode', 'style', 'class'],
    });
    return () => mo.disconnect();
  }, []);

  // Measure canvas box cleanly via ResizeObserver
  useEffect(() => {
    const el = canvasBoxRef.current;
    if (!el || !isExpanded) return;
    const updateSize = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 10 && r.height > 10) {
        setMeasuredCanvasW(Math.round(r.width));
        setMeasuredCanvasH(Math.round(r.height));
      }
    };
    updateSize();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isExpanded, drawerHeightPx, viewportWidthPx]);

  // Dismiss chooser menus on outside click, Escape, or window resize
  useEffect(() => {
    if (!deviceDropdownOpen && !paramDropdownOpen) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      const inTriggers = dropdownContainerRef.current?.contains(target);
      const inDeviceMenu = deviceMenuRef.current?.contains(target);
      const inParamMenu = paramMenuRef.current?.contains(target);
      if (!inTriggers && !inDeviceMenu && !inParamMenu) {
        setDeviceDropdownOpen(false);
        setParamDropdownOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDeviceDropdownOpen(false);
        setParamDropdownOpen(false);
      }
    };
    const onResize = () => {
      setDeviceDropdownOpen(false);
      setParamDropdownOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
    };
  }, [deviceDropdownOpen, paramDropdownOpen]);

  // Keyboard shortcut: `B` toggles Breakpoint vs Pencil Draw Mode when drawer is active on curve tabs
  useEffect(() => {
    if (!isExpanded) return;
    if (activeTab === 'velocity_chance') return;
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
      if ((e.key === 'b' || e.key === 'B') && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        const next = drawMode === 'pencil' ? 'breakpoint' : 'pencil';
        setDrawMode(next);
        onChangeEditorState?.({ drawMode: next });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isExpanded, activeTab, drawMode, onChangeEditorState]);

  const isCurveTab = activeTab === 'clip_modulation' || activeTab === 'midi_cc_pitch';
  const targetMode: 'clip_modulation' | 'midi_cc_pitch' =
    activeTab === 'midi_cc_pitch' ? 'midi_cc_pitch' : 'clip_modulation';

  const deviceOptions: ClipEnvelopeDeviceOption[] = useMemo(
    () =>
      resolveClipEnvelopeDevices({
        track,
        universalKnobs,
        mode: targetMode,
        existingEnvelopes: clipEnvelopes,
      }),
    [track, universalKnobs, targetMode, clipEnvelopes]
  );

  const activeDevice = useMemo(
    () =>
      deviceOptions.find((d) => d.id === selectedDeviceId) ||
      deviceOptions[0],
    [deviceOptions, selectedDeviceId]
  );

  const activeParam = useMemo(
    () =>
      activeDevice?.params.find((p) => p.id === selectedParamId) ||
      activeDevice?.params[0],
    [activeDevice, selectedParamId]
  );

  const activeLane: ClipEnvelopeLane = useMemo(() => {
    if (!activeDevice || !activeParam) {
      return {
        id: 'cenv_fallback',
        mode: targetMode,
        deviceId: 'clip',
        deviceCategory: 'clip',
        deviceLabel: 'Clip Pitch / Gain',
        paramId: 'clip:gain',
        paramLabel: 'Clip Gain',
        bipolar: true,
        min: -24,
        max: 12,
        unit: 'dB',
        loopEnabled: false,
        loopStartBeat: 0,
        loopEndBeat: Math.max(1, clipDurationBeats),
        enabled: true,
        points: [],
      };
    }
    const existing = clipEnvelopes.find(
      (l) => l.deviceId === activeDevice.id && l.paramId === activeParam.id
    );
    return (
      existing ||
      createEmptyClipEnvelopeLane({
        mode: targetMode,
        device: activeDevice,
        param: activeParam,
        clipDurationBeats,
      })
    );
  }, [activeDevice, activeParam, clipEnvelopes, targetMode, clipDurationBeats]);

  // Coordinate system conversions supporting BOTH Piano Roll (pixel scroll synced) & Audio Clip (viewStart..viewEnd)
  const safeTotalBeats = Math.max(1, totalBeats);
  const safeClipDur = Math.max(1, clipDurationBeats);

  const viewWindow = useMemo(() => {
    if (contextKind === 'audio') {
      const s = Math.max(0, Math.min(0.99, audioViewStart)) * safeTotalBeats;
      const e = Math.max(s + 0.05, Math.min(1, audioViewEnd) * safeTotalBeats);
      const pxPerBeat = measuredCanvasW / Math.max(0.05, e - s);
      return {
        visStartBeat: s,
        visEndBeat: e,
        pxPerBeat,
        scrollOffsetPx: s * pxPerBeat,
      };
    }
    const pxPerBeat = Math.max(8, pxPerBeatProp ?? 96);
    const win = computeVisibleEnvelopeBeatWindow({
      scrollLeftPx,
      viewportWidthPx: Math.max(240, viewportWidthPx - 64),
      pxPerBeat,
      totalBeats: safeTotalBeats,
      marginBeats: 0.5,
    });
    return {
      visStartBeat: win.startBeat,
      visEndBeat: win.endBeat,
      pxPerBeat,
      scrollOffsetPx: scrollLeftPx,
    };
  }, [
    contextKind,
    audioViewStart,
    audioViewEnd,
    safeTotalBeats,
    measuredCanvasW,
    pxPerBeatProp,
    scrollLeftPx,
    viewportWidthPx,
  ]);

  const beatToX = useCallback(
    (beat: number) => beat * viewWindow.pxPerBeat - viewWindow.scrollOffsetPx,
    [viewWindow]
  );

  const xToBeat = useCallback(
    (xPx: number) => Math.max(0, Math.min(safeTotalBeats, (xPx + viewWindow.scrollOffsetPx) / viewWindow.pxPerBeat)),
    [viewWindow, safeTotalBeats]
  );

  const normToY = useCallback(
    (norm: number, h: number) => {
      const pad = 7;
      const usable = Math.max(12, h - pad * 2);
      return pad + (1 - clamp01(norm)) * usable;
    },
    []
  );

  const yToNorm = useCallback((yPx: number, h: number) => {
    const pad = 7;
    const usable = Math.max(12, h - pad * 2);
    return clamp01(1 - (yPx - pad) / usable);
  }, []);

  const semitoneToY = useCallback((st: number, h: number) => {
    const pad = 7;
    const usable = Math.max(12, h - pad * 2);
    const norm = (Math.max(-24, Math.min(24, st)) + 24) / 48;
    return pad + (1 - norm) * usable;
  }, []);

  const yToSemitone = useCallback((yPx: number, h: number) => {
    const pad = 7;
    const usable = Math.max(12, h - pad * 2);
    const norm = clamp01(1 - (yPx - pad) / usable);
    return norm * 48 - 24;
  }, []);

  const commitActiveLane = useCallback(
    (nextLane: ClipEnvelopeLane) => {
      const updated = upsertClipEnvelopeLane(clipEnvelopes, nextLane);
      onChangeClipEnvelopes(updated);
    },
    [clipEnvelopes, onChangeClipEnvelopes]
  );

  // Drag state refs for zero-lag 60fps pointer manipulation
  const dragActionRef = useRef<
    | { kind: 'point'; pointId: string }
    | { kind: 'tension'; segmentIdx: number }
    | { kind: 'pencil'; samples: Array<{ beat: number; value: number }> }
    | { kind: 'loop_start' | 'loop_end' }
    | { kind: 'mpe_point'; noteId: string; pointId: string }
    | { kind: 'vel_chance'; activeNoteId?: string | null; anchorBeat?: number; anchorValue?: number }
    | null
  >(null);

  const [pencilPreview, setPencilPreview] = useState<Array<{ beat: number; value: number }> | null>(null);
  const [selectedMpeNoteId, setSelectedMpeNoteId] = useState<string | null>(selectedNoteId);

  useEffect(() => {
    if (selectedNoteId) setSelectedMpeNoteId(selectedNoteId);
  }, [selectedNoteId]);

  const activeMpeNote = useMemo(() => {
    if (selectedMpeNoteId) {
      const found = notes.find((n) => n.id === selectedMpeNoteId);
      if (found) return found;
    }
    return notes[0] || null;
  }, [notes, selectedMpeNoteId]);

  // 1-Click Rhythmic Shape Stamp handler
  const handleStampShape = useCallback(
    (shape: ClipEnvelopeStampShape) => {
      if (!isCurveTab) return;
      const startBeat = activeLane.loopEnabled ? activeLane.loopStartBeat : 0;
      const endBeat = activeLane.loopEnabled
        ? Math.max(startBeat + 0.5, activeLane.loopEndBeat)
        : Math.min(safeTotalBeats, Math.max(4, safeClipDur));
      const stamped = generateClipEnvelopeStamp({
        startBeat,
        endBeat,
        shape,
        gridDivision,
        bipolar: activeLane.bipolar,
        depthPct: 82,
        seed: Date.now() & 0xffff,
      });
      const nextLane = applyStampToClipEnvelopeLane(activeLane, stamped, startBeat, endBeat);
      commitActiveLane(nextLane);
    },
    [isCurveTab, activeLane, safeTotalBeats, safeClipDur, gridDivision, commitActiveLane]
  );

  // ============================================================================
  // 60 FPS VIEWPORT-CULLED CANVAS RENDERING LOOP
  // ============================================================================
  useEffect(() => {
    if (!isExpanded) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    let rafId: number;
    const draw = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(100, measuredCanvasW);
      const h = Math.max(40, measuredCanvasH);
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      // Subtle frosted well matching Light/Dark mode
      ctx.fillStyle = palette.wellBg;
      ctx.fillRect(0, 0, w, h);

      const { visStartBeat, visEndBeat } = viewWindow;
      const firstBeat = Math.max(0, Math.floor(visStartBeat));
      const lastBeat = Math.min(safeTotalBeats, Math.ceil(visEndBeat));

      // Grid lines & subtle 4-point geometric star cues at bar intersections
      const centerY = h * 0.5;
      for (let b = firstBeat; b <= lastBeat; b++) {
        const x = Math.round(beatToX(b)) + 0.5;
        if (x < -2 || x > w + 2) continue;
        const isBar = b % 4 === 0;
        ctx.strokeStyle = isBar ? palette.gridBar : palette.gridBeat;
        ctx.lineWidth = isBar ? 1 : 0.75;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();

        if (isBar && b > 0) {
          drawFourPointStarCue(ctx, x, centerY, 4.5, `${palette.accent}55`);
        }
      }

      // Draw sub-grid cues when zoomed in enough
      const stepB = gridDivisionToBeats(gridDivision);
      if (stepB * viewWindow.pxPerBeat >= 12 && stepB < 1) {
        ctx.strokeStyle = palette.isLight ? 'rgba(15, 26, 21, 0.04)' : 'rgba(255,255,255,0.025)';
        ctx.lineWidth = 0.5;
        const startSub = Math.floor(visStartBeat / stepB) * stepB;
        for (let sb = startSub; sb <= visEndBeat; sb += stepB) {
          if (Math.abs(sb - Math.round(sb)) < 1e-4) continue;
          const x = Math.round(beatToX(sb)) + 0.5;
          if (x >= 0 && x <= w) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, h);
            ctx.stroke();
          }
        }
      }

      // MODE 1: VELOCITY & CHANCE (Solid subtle center + clean stems overlay)
      if (activeTab === 'velocity_chance') {
        ctx.save();
        ctx.strokeStyle = palette.isLight ? 'rgba(15, 26, 21, 0.11)' : 'rgba(255,255,255,0.08)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, centerY);
        ctx.lineTo(w, centerY);
        ctx.stroke();
        ctx.restore();

        // Render probability lollipops & velocity deviation whiskers for visible notes
        const sourceNotes = visibleNotes || notes;
        for (const n of sourceNotes) {
          if (n.startBeat + 0.5 < visStartBeat || n.startBeat > visEndBeat) continue;
          const x = beatToX(n.startBeat) + Math.min(8, viewWindow.pxPerBeat * 0.08);
          const chance = Math.max(0, Math.min(100, n.chance ?? 100));
          const chanceY = normToY(chance / 100, h);
          const isSel = n.id === selectedNoteId;

          if (velChanceMode === 'chance' || chance < 100) {
            ctx.save();
            ctx.strokeStyle = velChanceMode === 'chance' ? palette.accent2 : `${palette.accent2}88`;
            ctx.lineWidth = velChanceMode === 'chance' ? 1.8 : 1.2;
            ctx.beginPath();
            ctx.moveTo(x + 4, h - 2);
            ctx.lineTo(x + 4, chanceY);
            ctx.stroke();

            ctx.fillStyle = isSel ? '#ffffff' : palette.accent2;
            ctx.beginPath();
            ctx.arc(x + 4, chanceY, isSel ? 3.5 : 2.7, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }

          const vel = clampVelocity(n.velocity);
          const dev = Math.max(-64, Math.min(64, n.velocityDeviation ?? 0));
          if (velChanceMode === 'deviation' || dev !== 0) {
            const minVel = Math.max(1, vel - Math.abs(dev));
            const maxVel = Math.min(127, vel + Math.abs(dev));
            const yTop = normToY(maxVel / 127, h);
            const yBot = normToY(minVel / 127, h);
            const yMid = normToY(vel / 127, h);
            ctx.save();
            ctx.strokeStyle = velChanceMode === 'deviation' ? 'rgba(251, 191, 36, 0.85)' : 'rgba(251, 191, 36, 0.5)';
            ctx.lineWidth = velChanceMode === 'deviation' ? 1.4 : 1.0;
            ctx.beginPath();
            ctx.moveTo(x + 8, yBot);
            ctx.lineTo(x + 8, yTop);
            ctx.moveTo(x + 5, yTop);
            ctx.lineTo(x + 11, yTop);
            ctx.moveTo(x + 5, yBot);
            ctx.lineTo(x + 11, yBot);
            ctx.stroke();
            ctx.fillStyle = isSel ? '#ffffff' : '#fbbf24';
            ctx.beginPath();
            ctx.arc(x + 8, yMid, 2.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        }
      }

      // MODE 2 & 3: CLIP MODULATION (RELATIVE) OR MIDI CC & PITCH BEND
      if (isCurveTab) {
        const isPitchBendParam =
          activeTab === 'midi_cc_pitch' && activeLane.paramId === 'midi:pitch_bend';

        if (isPitchBendParam) {
          // Semitone snap guide lines (-12, -6, 0, +6, +12 st)
          const guides = [-12, -6, 0, 6, 12];
          for (const g of guides) {
            const norm = (g + 12) / 24;
            const gy = Math.round(normToY(norm, h)) + 0.5;
            ctx.save();
            ctx.strokeStyle = g === 0 ? `${palette.accent}44` : 'rgba(255,255,255,0.05)';
            ctx.lineWidth = g === 0 ? 1 : 0.75;
            ctx.beginPath();
            ctx.moveTo(0, gy);
            ctx.lineTo(w, gy);
            ctx.stroke();
            ctx.restore();
          }
        } else if (activeLane.bipolar) {
          // Zero-center solid baseline (0% offset)
          const zeroY = Math.round(normToY(0.5, h)) + 0.5;
          ctx.save();
          ctx.strokeStyle = `${palette.accent}44`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(0, zeroY);
          ctx.lineTo(w, zeroY);
          ctx.stroke();
          ctx.restore();
        }

        // Polyrhythmic Envelope Loop Brace Shading & Ghost Cycles
        if (activeLane.loopEnabled && activeLane.loopEndBeat > activeLane.loopStartBeat + 0.05) {
          const lx0 = beatToX(activeLane.loopStartBeat);
          const lx1 = beatToX(activeLane.loopEndBeat);
          ctx.fillStyle = `${palette.accent}0b`;
          ctx.fillRect(lx0, 0, Math.max(2, lx1 - lx0), h);
          ctx.strokeStyle = `${palette.accent}55`;
          ctx.lineWidth = 1;
          ctx.strokeRect(lx0 + 0.5, 0.5, Math.max(1, lx1 - lx0 - 1), h - 1);

          // Ghost polyrhythmic repeats across the rest of the clip (solid translucent)
          const cycles = computePolyrhythmicRepeatCycles({
            loopStartBeat: activeLane.loopStartBeat,
            loopEndBeat: activeLane.loopEndBeat,
            visStartBeat,
            visEndBeat,
            maxBeat: safeTotalBeats,
          });
          for (const cyc of cycles) {
            const cx0 = beatToX(cyc.cycleStartBeat);
            const cx1 = beatToX(cyc.cycleEndBeat);
            if (cx1 < 0 || cx0 > w) continue;

            ctx.save();
            ctx.strokeStyle = `${palette.accent2}38`;
            ctx.lineWidth = 1.15;
            ctx.beginPath();
            const samples = Math.max(12, Math.min(96, Math.round((cx1 - cx0) / 4)));
            for (let i = 0; i <= samples; i++) {
              const b = cyc.cycleStartBeat + ((cyc.cycleEndBeat - cyc.cycleStartBeat) * i) / samples;
              const ev = evaluateClipEnvelopeAtBeat(activeLane, b);
              const px = beatToX(b);
              const py = normToY(ev.norm, h);
              if (i === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.stroke();
            ctx.restore();
          }
        }

        const pts = [...activeLane.points].sort((a, b) => a.beat - b.beat);
        if (pts.length > 0) {
          const baseRefY = activeLane.bipolar ? normToY(0.5, h) : normToY(0, h);
          const curveStartB = Math.max(0, visStartBeat);
          const curveEndB = activeLane.loopEnabled
            ? Math.min(visEndBeat, activeLane.loopEndBeat)
            : Math.min(visEndBeat, safeTotalBeats);

          if (curveEndB >= curveStartB) {
            const samplePx = 3;
            const spanPx = Math.max(12, (curveEndB - curveStartB) * viewWindow.pxPerBeat);
            const steps = Math.max(16, Math.min(480, Math.round(spanPx / samplePx)));

            // Bipolar / unipolar subtle translucent glow fill
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(beatToX(curveStartB), baseRefY);
            for (let i = 0; i <= steps; i++) {
              const b = curveStartB + ((curveEndB - curveStartB) * i) / steps;
              const ev = evaluateClipEnvelopeAtBeat(
                { ...activeLane, loopEnabled: false },
                b
              );
              ctx.lineTo(beatToX(b), normToY(ev.norm, h));
            }
            ctx.lineTo(beatToX(curveEndB), baseRefY);
            ctx.closePath();
            const grad = ctx.createLinearGradient(0, 0, 0, h);
            grad.addColorStop(0, `${palette.accent}36`);
            grad.addColorStop(0.5, `${palette.accent}12`);
            grad.addColorStop(1, `${palette.accent2}30`);
            ctx.fillStyle = grad;
            ctx.fill();
            ctx.restore();

            // Main theme-reactive curve with subtle soft glow
            ctx.save();
            ctx.shadowColor = palette.accent;
            ctx.shadowBlur = 3.2;
            ctx.strokeStyle = palette.accent;
            ctx.lineWidth = 1.7;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.beginPath();
            for (let i = 0; i <= steps; i++) {
              const b = curveStartB + ((curveEndB - curveStartB) * i) / steps;
              const ev = evaluateClipEnvelopeAtBeat(
                { ...activeLane, loopEnabled: false },
                b
              );
              const px = beatToX(b);
              const py = normToY(ev.norm, h);
              if (i === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.stroke();
            ctx.restore();
          }

          // Clean minimalist segment midpoint pill handles (culled to viewport)
          for (let i = 0; i < pts.length - 1; i++) {
            const mid = computeEnvelopeSegmentMidpoint(pts[i], pts[i + 1]);
            if (mid.beat < visStartBeat - 0.5 || mid.beat > visEndBeat + 0.5) continue;
            if ((pts[i + 1].beat - pts[i].beat) * viewWindow.pxPerBeat < 26) continue;
            const mx = beatToX(mid.beat);
            const my = normToY(mid.value, h);
            ctx.save();
            ctx.globalAlpha = 0.72;
            ctx.fillStyle = palette.surface;
            ctx.strokeStyle = palette.accent2;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.roundRect(mx - 4.5, my - 1.75, 9, 3.5, 1.75);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
          }

          // Crisp compact breakpoint nodes (culled to viewport)
          for (const pt of pts) {
            if (pt.beat < visStartBeat - 0.5 || pt.beat > visEndBeat + 0.5) continue;
            const px = beatToX(pt.beat);
            const py = normToY(pt.value, h);
            const isSel = pt.id === selectedPointId;
            ctx.save();
            if (isSel) {
              ctx.strokeStyle = `${palette.accent}66`;
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.arc(px, py, 6, 0, Math.PI * 2);
              ctx.stroke();
            }
            ctx.fillStyle = isSel ? palette.text : palette.accent;
            ctx.strokeStyle = palette.surface;
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.arc(px, py, isSel ? 3.5 : 2.7, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
          }
        } else {
          // Clean center hint when lane has no envelope breakpoints yet
          ctx.save();
          ctx.fillStyle = palette.textMuted;
          ctx.globalAlpha = 0.65;
          ctx.font = '10px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillText(
            drawMode === 'pencil'
              ? 'Drag to sketch envelope curve (or click a Shape Stamp above)'
              : 'Click to add breakpoints • Drag midpoint pill or Alt+Drag curve for tension • Press B for Pencil',
            w * 0.5,
            centerY - 8
          );
          ctx.restore();
        }

        // Active Pencil stroke live trail (solid)
        if (pencilPreview && pencilPreview.length > 1) {
          ctx.save();
          ctx.strokeStyle = palette.accent2;
          ctx.lineWidth = 1.8;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          pencilPreview.forEach((p, idx) => {
            const px = beatToX(p.beat);
            const py = normToY(p.value, h);
            if (idx === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          });
          ctx.stroke();
          ctx.restore();
        }

        // Ghost Shape Stamp Hover Preview (solid translucent preview)
        if (hoveredStampShape) {
          const previewStart = activeLane.loopEnabled ? activeLane.loopStartBeat : 0;
          const previewEnd = activeLane.loopEnabled
            ? Math.max(previewStart + 0.5, activeLane.loopEndBeat)
            : Math.min(safeTotalBeats, Math.max(4, safeClipDur));
          const ghostPoints = generateClipEnvelopeStamp({
            startBeat: previewStart,
            endBeat: previewEnd,
            shape: hoveredStampShape,
            gridDivision,
            bipolar: activeLane.bipolar,
            depthPct: 82,
            seed: 1337,
          });
          if (ghostPoints.length > 1) {
            ctx.save();
            ctx.strokeStyle = palette.accent2;
            ctx.globalAlpha = 0.5;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ghostPoints.forEach((gp, idx) => {
              const px = beatToX(gp.beat);
              const py = normToY(gp.value, h);
              if (idx === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            });
            ctx.stroke();
            ctx.restore();
          }
        }
      }

      // MODE 4: MPE PER-NOTE EXPRESSION (-24 to +24 st Pitch Glide, Slide CC74, Pressure)
      if (activeTab === 'mpe_expression') {
        if (mpeSubLane === 'pitch') {
          const semitoneLines = [-24, -18, -12, -6, 0, 6, 12, 18, 24];
          for (const st of semitoneLines) {
            const sy = Math.round(semitoneToY(st, h)) + 0.5;
            ctx.save();
            if (st === 0) {
              ctx.strokeStyle = `${palette.accent}55`;
              ctx.lineWidth = 1.0;
            } else if (st % 12 === 0) {
              ctx.strokeStyle = palette.isLight ? 'rgba(15, 26, 21, 0.14)' : 'rgba(255,255,255,0.10)';
              ctx.lineWidth = 0.8;
            } else {
              ctx.strokeStyle = palette.isLight ? 'rgba(15, 26, 21, 0.05)' : 'rgba(255,255,255,0.035)';
              ctx.lineWidth = 0.5;
            }
            ctx.beginPath();
            ctx.moveTo(0, sy);
            ctx.lineTo(w, sy);
            ctx.stroke();
            ctx.restore();
          }
        } else {
          const zeroY = Math.round(normToY(0.5, h)) + 0.5;
          ctx.save();
          ctx.strokeStyle = palette.isLight ? 'rgba(15, 26, 21, 0.13)' : 'rgba(255,255,255,0.10)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(0, zeroY);
          ctx.lineTo(w, zeroY);
          ctx.stroke();
          ctx.restore();
        }

        // Render each visible MIDI note's span header + MPE expression curve directly underneath
        const sourceNotes = visibleNotes || notes;
        for (const n of sourceNotes) {
          const nEnd = n.startBeat + n.durationBeats;
          if (nEnd < visStartBeat || n.startBeat > visEndBeat) continue;
          const x0 = beatToX(n.startBeat);
          const x1 = beatToX(nEnd);
          const nw = Math.max(8, x1 - x0);
          const isTarget = activeMpeNote?.id === n.id;

          // Subtle note zone backdrop & top anchor bar
          ctx.fillStyle = isTarget
            ? `${palette.accent}1a`
            : palette.isLight
            ? 'rgba(15, 26, 21, 0.04)'
            : 'rgba(255,255,255,0.03)';
          ctx.fillRect(x0, 2, nw, h - 4);
          ctx.fillStyle = isTarget
            ? palette.accent
            : palette.isLight
            ? 'rgba(15, 26, 21, 0.20)'
            : 'rgba(255,255,255,0.22)';
          ctx.fillRect(x0, 2, nw, 2.5);

          // Sample per-note curve across [0 .. durationBeats]
          const pts = getNoteMpePoints(n, mpeSubLane);
          const steps = Math.max(10, Math.min(80, Math.round(nw / 3)));

          ctx.save();
          ctx.strokeStyle = isTarget ? palette.accent : palette.accent2;
          if (isTarget) {
            ctx.shadowColor = palette.accent;
            ctx.shadowBlur = 3;
          }
          ctx.lineWidth = isTarget ? 1.8 : 1.35;
          ctx.beginPath();
          for (let i = 0; i <= steps; i++) {
            const relB = (n.durationBeats * i) / steps;
            const val = evaluateNoteMpeAtRelBeat(n, mpeSubLane, relB);
            const px = beatToX(n.startBeat + relB);
            const py = mpeSubLane === 'pitch' ? semitoneToY(val, h) : normToY(val, h);
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
          ctx.restore();

          // MPE breakpoints
          for (const pt of pts) {
            const px = beatToX(n.startBeat + pt.relBeat);
            const py =
              mpeSubLane === 'pitch' ? semitoneToY(pt.value, h) : normToY(pt.value, h);
            ctx.save();
            ctx.fillStyle = isTarget ? palette.text : palette.accent2;
            ctx.strokeStyle = palette.surface;
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.arc(px, py, isTarget ? 3.4 : 2.6, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
          }
        }

        if (sourceNotes.length === 0) {
          ctx.save();
          ctx.fillStyle = palette.textMuted;
          ctx.globalAlpha = 0.65;
          ctx.font = '10px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillText(
            'Add MIDI notes above to draw Per-Note MPE Pitch Glides, Slide (CC74), & Pressure',
            w * 0.5,
            centerY
          );
          ctx.restore();
        }
      }

      ctx.restore();
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [
    isExpanded,
    measuredCanvasW,
    measuredCanvasH,
    viewWindow,
    safeTotalBeats,
    palette,
    activeTab,
    isCurveTab,
    activeLane,
    gridDivision,
    drawMode,
    selectedPointId,
    pencilPreview,
    notes,
    visibleNotes,
    selectedNoteId,
    velChanceMode,
    mpeSubLane,
    activeMpeNote,
    hoveredStampShape,
    safeClipDur,
    beatToX,
    normToY,
    semitoneToY,
  ]);

  // ============================================================================
  // CANVAS POINTER INTERACTIONS (Breakpoint, Tension, Pencil, MPE, Chance)
  // ============================================================================
  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const box = canvasBoxRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const beat = xToBeat(x);
    const norm = yToNorm(y, rect.height);

    // 1. Velocity, Chance & Deviation sub-mode interaction (with horizontal sweep & Shift+Drag ramp)
    if (activeTab === 'velocity_chance') {
      const hitTolerance = Math.max(0.18, 12 / Math.max(24, viewWindow.pxPerBeat));
      const hit =
        notes.find((n) => Math.abs(n.startBeat - beat) <= hitTolerance) ||
        notes.find((n) => beat >= n.startBeat && beat <= n.startBeat + Math.max(0.12, n.durationBeats));
      if (hit) {
        onSelectNote?.(hit.id);
        if (velChanceMode === 'chance' && onUpdateNotes) {
          const ch = Math.max(1, Math.min(100, Math.round(norm * 100)));
          onUpdateNotes(notes.map((n) => (n.id === hit.id ? { ...n, chance: ch } : n)));
          setHoverReadout(`${ch}% Chance`);
          dragActionRef.current = {
            kind: 'vel_chance',
            activeNoteId: hit.id,
            anchorBeat: hit.startBeat,
            anchorValue: ch,
          };
        } else if (velChanceMode === 'deviation' && onUpdateNotes) {
          const dev = Math.max(-64, Math.min(64, Math.round((norm - 0.5) * 128)));
          onUpdateNotes(notes.map((n) => (n.id === hit.id ? { ...n, velocityDeviation: dev } : n)));
          setHoverReadout(`${dev >= 0 ? '+' : ''}${dev} VelRange`);
          dragActionRef.current = {
            kind: 'vel_chance',
            activeNoteId: hit.id,
            anchorBeat: hit.startBeat,
            anchorValue: dev,
          };
        } else {
          const vel = clampVelocity(Math.round(norm * 127));
          onUpdateNoteVelocity?.(hit.id, vel);
          setHoverReadout(`Vel ${vel}`);
          dragActionRef.current = {
            kind: 'vel_chance',
            activeNoteId: hit.id,
            anchorBeat: hit.startBeat,
            anchorValue: vel,
          };
        }
      } else {
        // Clicking open space still begins a sweep / Shift-ramp stroke
        dragActionRef.current = {
          kind: 'vel_chance',
          anchorBeat: beat,
          anchorValue:
            velChanceMode === 'chance'
              ? Math.max(1, Math.min(100, Math.round(norm * 100)))
              : velChanceMode === 'deviation'
              ? Math.max(-64, Math.min(64, Math.round((norm - 0.5) * 128)))
              : clampVelocity(Math.round(norm * 127)),
        };
      }
      return;
    }

    // 2. MPE Per-Note Expression interaction
    if (activeTab === 'mpe_expression') {
      if (!onUpdateNotes) return;
      // Find note under cursor beat (or closest note)
      let targetNote = notes.find(
        (n) => beat >= n.startBeat - 0.1 && beat <= n.startBeat + n.durationBeats + 0.1
      );
      if (!targetNote && activeMpeNote) targetNote = activeMpeNote;
      if (!targetNote) return;

      setSelectedMpeNoteId(targetNote.id);
      onSelectNote?.(targetNote.id);

      const relBeat = Math.max(0, Math.min(targetNote.durationBeats, beat - targetNote.startBeat));
      const pts = getNoteMpePoints(targetNote, mpeSubLane);
      const hitPt = pts.find((p) => {
        const px = beatToX(targetNote!.startBeat + p.relBeat);
        const py =
          mpeSubLane === 'pitch' ? semitoneToY(p.value, rect.height) : normToY(p.value, rect.height);
        return Math.hypot(px - x, py - y) <= 9;
      });

      if (hitPt) {
        if (e.button === 2 || e.altKey) {
          // Delete MPE point
          const remaining = pts.filter((p) => p.id !== hitPt.id);
          onUpdateNotes(
            notes.map((n) =>
              n.id === targetNote!.id
                ? {
                    ...n,
                    mpe: {
                      ...(n.mpe || {}),
                      ...(mpeSubLane === 'pitch'
                        ? { pitchGlidePoints: remaining }
                        : mpeSubLane === 'slide'
                        ? { slidePoints: remaining }
                        : { pressurePoints: remaining }),
                    },
                  }
                : n
            )
          );
          return;
        }
        dragActionRef.current = {
          kind: 'mpe_point',
          noteId: targetNote.id,
          pointId: hitPt.id,
        };
        return;
      }

      const nextVal =
        mpeSubLane === 'pitch'
          ? snapSemitoneValue(yToSemitone(y, rect.height), snapSemitones && !e.shiftKey)
          : norm;
      const newPtId = `mpept_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
      const updatedNote = upsertNoteMpePoint(
        targetNote,
        mpeSubLane,
        {
          id: newPtId,
          relBeat,
          value: nextVal,
          curve: segmentCurve,
          tension: 0,
        },
        snapSemitones && !e.shiftKey
      );
      onUpdateNotes(notes.map((n) => (n.id === targetNote!.id ? updatedNote : n)));
      dragActionRef.current = {
        kind: 'mpe_point',
        noteId: targetNote.id,
        pointId: newPtId,
      };
      setHoverReadout(
        mpeSubLane === 'pitch'
          ? `${nextVal > 0 ? '+' : ''}${nextVal} st`
          : `${Math.round(nextVal * 100)}%`
      );
      return;
    }

    // 3. Clip Modulation / MIDI CC Curve interactions
    if (isCurveTab) {
      if (drawMode === 'pencil') {
        const qBeat = e.altKey ? beat : quantizeEnvelopeBeat(beat, gridDivision, safeTotalBeats);
        const startSamples = [{ beat: qBeat, value: norm }];
        setPencilPreview(startSamples);
        dragActionRef.current = { kind: 'pencil', samples: startSamples };
        return;
      }

      const sortedPts = [...activeLane.points].sort((a, b) => a.beat - b.beat);

      // Check existing breakpoint hit
      const hitPt = sortedPts.find((p) => {
        const px = beatToX(p.beat);
        const py = normToY(p.value, rect.height);
        return Math.hypot(px - x, py - y) <= 9;
      });
      if (hitPt) {
        if (e.button === 2 || e.detail === 2 || e.altKey) {
          commitActiveLane({
            ...activeLane,
            points: activeLane.points.filter((p) => p.id !== hitPt.id),
          });
          setSelectedPointId(null);
          return;
        }
        setSelectedPointId(hitPt.id);
        dragActionRef.current = { kind: 'point', pointId: hitPt.id };
        setHoverReadout(formatEnvelopeReadout(activeLane, hitPt.value));
        return;
      }

      // Check segment midpoint Tension handle hit (or Alt+Click anywhere on a segment)
      for (let i = 0; i < sortedPts.length - 1; i++) {
        const mid = computeEnvelopeSegmentMidpoint(sortedPts[i], sortedPts[i + 1]);
        const mx = beatToX(mid.beat);
        const my = normToY(mid.value, rect.height);
        const inSegX = beat >= sortedPts[i].beat && beat <= sortedPts[i + 1].beat;
        if (Math.hypot(mx - x, my - y) <= 10 || (e.altKey && inSegX)) {
          dragActionRef.current = { kind: 'tension', segmentIdx: i };
          return;
        }
      }

      // Add new Breakpoint
      const targetBeat = e.altKey ? beat : quantizeEnvelopeBeat(beat, gridDivision, safeTotalBeats);
      const newId = `cpt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
      const nextPts = upsertAutomationPoint(
        activeLane.points,
        {
          id: newId,
          beat: targetBeat,
          value: norm,
          curve: segmentCurve,
          tension: 0,
        },
        0.02
      );
      commitActiveLane({ ...activeLane, enabled: true, points: nextPts });
      setSelectedPointId(newId);
      dragActionRef.current = { kind: 'point', pointId: newId };
      setHoverReadout(formatEnvelopeReadout(activeLane, norm));
    }
  };

  // Global window drag listeners for smooth 60fps pointer drags
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const drag = dragActionRef.current;
      if (!drag) return;

      if (drag.kind === 'loop_start' || drag.kind === 'loop_end') {
        const ruler = rulerBoxRef.current;
        if (!ruler) return;
        const r = ruler.getBoundingClientRect();
        const rawBeat = xToBeat(e.clientX - r.left);
        const q = e.altKey ? rawBeat : quantizeEnvelopeBeat(rawBeat, '1/4', safeTotalBeats);
        if (drag.kind === 'loop_start') {
          const nextStart = Math.max(0, Math.min(activeLane.loopEndBeat - 0.5, q));
          commitActiveLane({ ...activeLane, loopEnabled: true, loopStartBeat: nextStart });
        } else {
          const nextEnd = Math.max(activeLane.loopStartBeat + 0.5, Math.min(safeTotalBeats, q));
          commitActiveLane({ ...activeLane, loopEnabled: true, loopEndBeat: nextEnd });
        }
        return;
      }

      const box = canvasBoxRef.current;
      if (!box) return;
      const rect = box.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const beat = xToBeat(x);
      const norm = yToNorm(y, rect.height);

      if (drag.kind === 'vel_chance') {
        const hitTolerance = Math.max(0.18, 12 / Math.max(24, viewWindow.pxPerBeat));
        const anchorB = drag.anchorBeat ?? beat;
        const curVal =
          velChanceMode === 'chance'
            ? Math.max(1, Math.min(100, Math.round(norm * 100)))
            : velChanceMode === 'deviation'
            ? Math.max(-64, Math.min(64, Math.round((norm - 0.5) * 128)))
            : clampVelocity(Math.round(norm * 127));

        if (e.shiftKey && onUpdateNotes && Math.abs(beat - anchorB) > 0.05) {
          const bMin = Math.min(anchorB, beat);
          const bMax = Math.max(anchorB, beat);
          const vStart = drag.anchorValue ?? curVal;
          const vEnd = curVal;
          const span = Math.max(0.05, beat - anchorB);
          onUpdateNotes(
            notes.map((n) => {
              if (n.startBeat < bMin - 0.05 || n.startBeat > bMax + 0.05) return n;
              const t = clamp01((n.startBeat - anchorB) / span);
              const interp = Math.round(vStart + (vEnd - vStart) * t);
              if (velChanceMode === 'chance') {
                return { ...n, chance: Math.max(1, Math.min(100, interp)) };
              }
              if (velChanceMode === 'deviation') {
                return { ...n, velocityDeviation: Math.max(-64, Math.min(64, interp)) };
              }
              return { ...n, velocity: clampVelocity(interp) };
            })
          );
          setHoverReadout(`Ramp → ${curVal}`);
          return;
        }

        const hit =
          notes.find((n) => Math.abs(n.startBeat - beat) <= hitTolerance) ||
          (drag.activeNoteId ? notes.find((n) => n.id === drag.activeNoteId) : undefined);
        if (hit) {
          drag.activeNoteId = hit.id;
          if (velChanceMode === 'chance' && onUpdateNotes) {
            onUpdateNotes(notes.map((n) => (n.id === hit.id ? { ...n, chance: curVal } : n)));
            setHoverReadout(`${curVal}% Chance`);
          } else if (velChanceMode === 'deviation' && onUpdateNotes) {
            onUpdateNotes(
              notes.map((n) => (n.id === hit.id ? { ...n, velocityDeviation: curVal } : n))
            );
            setHoverReadout(`${curVal >= 0 ? '+' : ''}${curVal} VelRange`);
          } else {
            onUpdateNoteVelocity?.(hit.id, curVal);
            setHoverReadout(`Vel ${curVal}`);
          }
        }
        return;
      }

      if (drag.kind === 'mpe_point' && onUpdateNotes) {
        const targetNote = notes.find((n) => n.id === drag.noteId);
        if (!targetNote) return;
        const relBeat = Math.max(0, Math.min(targetNote.durationBeats, beat - targetNote.startBeat));
        const val =
          mpeSubLane === 'pitch'
            ? snapSemitoneValue(yToSemitone(y, rect.height), snapSemitones && !e.shiftKey)
            : norm;
        const nextNote = upsertNoteMpePoint(
          targetNote,
          mpeSubLane,
          {
            id: drag.pointId,
            relBeat,
            value: val,
            curve: segmentCurve,
            tension: 0,
          },
          snapSemitones && !e.shiftKey
        );
        onUpdateNotes(notes.map((n) => (n.id === targetNote.id ? nextNote : n)));
        setHoverReadout(
          mpeSubLane === 'pitch' ? `${val > 0 ? '+' : ''}${val} st` : `${Math.round(val * 100)}%`
        );
        return;
      }

      if (drag.kind === 'point') {
        const qBeat = e.altKey ? beat : quantizeEnvelopeBeat(beat, gridDivision, safeTotalBeats);
        const existingPt = activeLane.points.find((p) => p.id === drag.pointId);
        const nextPts = upsertAutomationPoint(
          activeLane.points,
          {
            id: drag.pointId,
            beat: qBeat,
            value: norm,
            curve: existingPt?.curve || segmentCurve,
            tension: existingPt?.tension || 0,
          },
          0.015
        );
        commitActiveLane({ ...activeLane, enabled: true, points: nextPts });
        setHoverReadout(formatEnvelopeReadout(activeLane, norm));
        return;
      }

      if (drag.kind === 'tension') {
        const sorted = [...activeLane.points].sort((a, b) => a.beat - b.beat);
        const p0 = sorted[drag.segmentIdx];
        const p1 = sorted[drag.segmentIdx + 1];
        if (!p0 || !p1) return;
        const linearMid = (p0.value + p1.value) / 2;
        const delta = norm - linearMid;
        const dir = p1.value >= p0.value ? -1 : 1;
        const nextTension = Math.max(-1, Math.min(1, delta * 3.5 * dir));
        const nextPts = updateEnvelopeSegmentTension(sorted, drag.segmentIdx, nextTension);
        commitActiveLane({ ...activeLane, points: nextPts });
        setHoverReadout(`Tension ${Math.round(nextTension * 100)}%`);
        return;
      }

      if (drag.kind === 'pencil') {
        const qBeat = e.altKey ? beat : quantizeEnvelopeBeat(beat, gridDivision, safeTotalBeats);
        drag.samples.push({ beat: qBeat, value: norm });
        setPencilPreview([...drag.samples]);
        setHoverReadout(formatEnvelopeReadout(activeLane, norm));
      }
    };

    const onUp = () => {
      const drag = dragActionRef.current;
      if (!drag) return;
      dragActionRef.current = null;
      if (drag.kind === 'pencil' && drag.samples.length > 0) {
        const compiled = compilePencilStrokeToEnvelopePoints({
          existingPoints: activeLane.points,
          strokeSamples: drag.samples,
          gridDivision,
          curve: segmentCurve,
        });
        commitActiveLane({ ...activeLane, enabled: true, points: compiled });
        setPencilPreview(null);
      }
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [
    xToBeat,
    yToNorm,
    yToSemitone,
    safeTotalBeats,
    activeLane,
    commitActiveLane,
    notes,
    velChanceMode,
    onUpdateNotes,
    onUpdateNoteVelocity,
    mpeSubLane,
    snapSemitones,
    segmentCurve,
    gridDivision,
  ]);

  // Selected note readout for Velocity, Chance & Deviation mode
  const selNote = notes.find((n) => n.id === selectedNoteId) || null;
  const activeVel = selNote ? clampVelocity(selNote.velocity) : defaultDrawVelocity;
  const activeChance = selNote ? Math.max(1, Math.min(100, selNote.chance ?? 100)) : 100;
  const activeVelDev = selNote ? Math.max(-64, Math.min(64, selNote.velocityDeviation ?? 0)) : 0;

  const isLoopPolyrhythmic =
    activeLane.loopEnabled &&
    Math.abs(activeLane.loopEndBeat - activeLane.loopStartBeat - safeClipDur) > 0.05;

  const activeEnvelopeCount = clipEnvelopes.filter((l) => l.enabled && l.points.length > 0).length;

  const loopStartX = beatToX(activeLane.loopStartBeat);
  const loopEndX = beatToX(activeLane.loopEndBeat);

  const tabs: Array<{ id: ClipEnvelopeModeTab; label: string; shortLabel: string }> =
    contextKind === 'audio'
      ? [
          { id: 'clip_modulation', label: 'Clip Modulation (Relative)', shortLabel: 'Clip Mod' },
          { id: 'midi_cc_pitch', label: 'MIDI CC & Pitch Bend', shortLabel: 'MIDI CC / Pitch' },
        ]
      : [
          { id: 'velocity_chance', label: 'Velocity & Chance', shortLabel: 'Vel & Chance' },
          { id: 'clip_modulation', label: 'Clip Modulation (Relative)', shortLabel: 'Clip Mod' },
          { id: 'midi_cc_pitch', label: 'MIDI CC & Pitch Bend', shortLabel: 'CC & Pitch' },
          { id: 'mpe_expression', label: 'MPE Per-Note Expression', shortLabel: 'MPE Glide' },
        ];

  const handleSelectTab = (tabId: ClipEnvelopeModeTab) => {
    setLocalTab(tabId);
    onChangeEditorState?.({ activeTab: tabId });
    if (!isExpanded) onToggleExpanded();
  };

  const computeMenuAnchor = (el: HTMLElement | null, menuWidth: number) => {
    if (!el || typeof window === 'undefined') return null;
    const rect = el.getBoundingClientRect();
    const left = Math.max(8, Math.min(window.innerWidth - menuWidth - 8, rect.left));
    const bottom = Math.max(8, window.innerHeight - rect.top + 4);
    return { left, bottom };
  };

  return (
    <div
      data-testid={contextKind === 'midi' ? 'velocity-lane' : 'audio-clip-envelopes-drawer'}
      className="w-full shrink-0 flex flex-col border-t border-[var(--daw-border)] backdrop-blur-md transition-[height] duration-150 select-none"
      style={{
        height: isExpanded ? `${drawerHeightPx}px` : '30px',
        backgroundColor: 'color-mix(in srgb, var(--daw-surface) 88%, transparent)',
      }}
    >
      {/* Resizable Top Border Handle */}
      {isExpanded && onStartResizeHeight && (
        <div
          data-testid="envelope-drawer-resize-handle"
          onMouseDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onStartResizeHeight(e);
          }}
          className="h-1.5 w-full bg-white/[0.03] hover:bg-[var(--daw-accent)]/70 cursor-row-resize shrink-0 transition-colors"
          title="Drag vertically to resize Clip Envelopes Drawer"
        />
      )}

      {/* TOP TAB & TARGET CHOOSER STRIP */}
      <div
        data-testid="clip-envelopes-header"
        className="w-full z-40 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 px-2 py-1 border-b border-[var(--daw-border)] min-h-[29px] shrink-0 overflow-visible"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--daw-surface-alt) 90%, transparent)',
        }}
      >
        {/* Left: Expand toggle + Quick Mode Tabs */}
        <div className="flex items-center gap-1.5 min-w-0 shrink-0">
          <button
            type="button"
            data-testid="envelope-drawer-expand-btn"
            aria-expanded={isExpanded}
            aria-label={isExpanded ? 'Collapse Clip Envelopes Drawer' : 'Expand Clip Envelopes Drawer'}
            onClick={onToggleExpanded}
            className="w-5 h-5 rounded flex items-center justify-center text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] hover:bg-white/[0.06] cursor-pointer transition-colors"
            title={isExpanded ? 'Collapse Envelopes Drawer' : 'Expand Envelopes Drawer'}
          >
            {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </button>

          <div
            role="tablist"
            aria-label="Clip Envelope Modes"
            className="flex items-center gap-0.5 bg-black/25 p-0.5 rounded-[6px] border border-[var(--daw-border)] text-[10px] font-mono"
          >
            {tabs.map((tab) => {
              const isAct = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isAct}
                  data-testid={`envelope-tab-${tab.id}`}
                  onClick={() => handleSelectTab(tab.id)}
                  className={`px-2 py-0.5 rounded-[4px] whitespace-nowrap transition-colors cursor-pointer ${
                    isAct
                      ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] font-bold'
                      : 'text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Center/Right Controls when expanded */}
        {isExpanded && (
          <div className="flex flex-wrap items-center gap-1.5 min-w-0 flex-1 justify-end">
            {/* Dual Ableton-Style Device & Parameter Choosers + Relative Mode Readout */}
            {isCurveTab && (
              <div
                ref={dropdownContainerRef}
                className="flex items-center gap-1 relative shrink-0"
              >
                {/* Device Chooser */}
                <div className="relative">
                  <button
                    ref={deviceBtnRef}
                    type="button"
                    data-testid="envelope-device-chooser"
                    aria-expanded={deviceDropdownOpen}
                    onClick={() => {
                      const nextOpen = !deviceDropdownOpen;
                      if (nextOpen) setMenuAnchor(computeMenuAnchor(deviceBtnRef.current, 212));
                      setDeviceDropdownOpen(nextOpen);
                      setParamDropdownOpen(false);
                    }}
                    className="h-5 px-2 rounded bg-black/30 hover:bg-black/45 border border-[var(--daw-border)] text-[10px] font-mono text-[var(--daw-text)] flex items-center gap-1.5 cursor-pointer max-w-[150px]"
                    title="Choose Modulation Device Target"
                  >
                    {activeDevice?.hasActiveEnvelope && (
                      <span
                        data-testid="device-active-dot"
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{
                          backgroundColor: 'var(--daw-accent)',
                          boxShadow: '0 0 6px var(--daw-accent)',
                        }}
                      />
                    )}
                    <span className="truncate">{activeDevice?.label || 'Device'}</span>
                    <ChevronDown className="w-2.5 h-2.5 opacity-60 shrink-0" />
                  </button>

                  {deviceDropdownOpen &&
                    menuAnchor &&
                    typeof document !== 'undefined' &&
                    createPortal(
                      <div
                        ref={deviceMenuRef}
                        data-testid="envelope-device-menu"
                        className="fixed w-[212px] max-h-64 overflow-y-auto rounded-lg liquid-glass-popover p-1 z-[9999] text-[10px] font-mono"
                        style={{ left: `${menuAnchor.left}px`, bottom: `${menuAnchor.bottom}px` }}
                      >
                        {deviceOptions.map((dev) => (
                          <button
                            key={dev.id}
                            type="button"
                            onClick={() => {
                              setSelectedDeviceId(dev.id);
                              const firstParam = dev.params[0]?.id || '';
                              setSelectedParamId(firstParam);
                              onChangeEditorState?.({
                                selectedDeviceId: dev.id,
                                selectedParamId: firstParam,
                              });
                              setDeviceDropdownOpen(false);
                            }}
                            className={`w-full text-left px-2 py-1 rounded flex items-center justify-between gap-2 cursor-pointer ${
                              activeDevice?.id === dev.id
                                ? 'bg-[var(--daw-accent)]/15 text-[var(--daw-accent)] font-bold'
                                : 'text-[var(--daw-text)] hover:bg-white/[0.06]'
                            }`}
                          >
                            <span className="flex items-center gap-1.5 truncate">
                              {dev.hasActiveEnvelope ? (
                                <span
                                  className="w-1.5 h-1.5 rounded-full shrink-0"
                                  style={{
                                    backgroundColor: 'var(--daw-accent)',
                                    boxShadow: '0 0 6px var(--daw-accent)',
                                  }}
                                />
                              ) : (
                                <span className="w-1.5 h-1.5 rounded-full shrink-0 bg-white/10" />
                              )}
                              <span className="truncate">{dev.label}</span>
                            </span>
                            <span className="text-[8.5px] opacity-50 shrink-0">
                              {dev.params.length}
                            </span>
                          </button>
                        ))}
                      </div>,
                      document.body
                    )}
                </div>

                {/* Parameter Chooser */}
                <div className="relative">
                  <button
                    ref={paramBtnRef}
                    type="button"
                    data-testid="envelope-param-chooser"
                    aria-expanded={paramDropdownOpen}
                    onClick={() => {
                      const nextOpen = !paramDropdownOpen;
                      if (nextOpen) setMenuAnchor(computeMenuAnchor(paramBtnRef.current, 196));
                      setParamDropdownOpen(nextOpen);
                      setDeviceDropdownOpen(false);
                    }}
                    className="h-5 px-2 rounded bg-black/30 hover:bg-black/45 border border-[var(--daw-border)] text-[10px] font-mono text-[var(--daw-accent)] flex items-center gap-1.5 cursor-pointer max-w-[140px]"
                    title="Choose Target Parameter"
                  >
                    {activeParam?.hasActiveEnvelope && (
                      <span
                        data-testid="param-active-dot"
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{
                          backgroundColor: 'var(--daw-accent)',
                          boxShadow: '0 0 6px var(--daw-accent)',
                        }}
                      />
                    )}
                    <span className="truncate">{activeParam?.label || 'Parameter'}</span>
                    <ChevronDown className="w-2.5 h-2.5 opacity-60 shrink-0" />
                  </button>

                  {paramDropdownOpen &&
                    activeDevice &&
                    menuAnchor &&
                    typeof document !== 'undefined' &&
                    createPortal(
                      <div
                        ref={paramMenuRef}
                        data-testid="envelope-param-menu"
                        className="fixed w-[196px] max-h-64 overflow-y-auto rounded-lg liquid-glass-popover p-1 z-[9999] text-[10px] font-mono"
                        style={{ left: `${menuAnchor.left}px`, bottom: `${menuAnchor.bottom}px` }}
                      >
                        {activeDevice.params.map((prm) => (
                          <button
                            key={prm.id}
                            type="button"
                            onClick={() => {
                              setSelectedParamId(prm.id);
                              onChangeEditorState?.({ selectedParamId: prm.id });
                              setParamDropdownOpen(false);
                            }}
                            className={`w-full text-left px-2 py-1 rounded flex items-center justify-between gap-2 cursor-pointer ${
                              activeParam?.id === prm.id
                                ? 'bg-[var(--daw-accent)]/15 text-[var(--daw-accent)] font-bold'
                                : 'text-[var(--daw-text)] hover:bg-white/[0.06]'
                            }`}
                          >
                            <span className="flex items-center gap-1.5 truncate">
                              {prm.hasActiveEnvelope ? (
                                <span
                                  className="w-1.5 h-1.5 rounded-full shrink-0"
                                  style={{
                                    backgroundColor: 'var(--daw-accent)',
                                    boxShadow: '0 0 6px var(--daw-accent)',
                                  }}
                                />
                              ) : (
                                <span className="w-1.5 h-1.5 rounded-full shrink-0 bg-white/10" />
                              )}
                              <span className="truncate">{prm.label}</span>
                            </span>
                            <span className="text-[8.5px] opacity-55 shrink-0 tabular-nums">
                              {prm.id === 'midi:pitch_bend'
                                ? '±12 st'
                                : prm.bipolar
                                ? '±100%'
                                : `${prm.min}–${prm.max}`}
                            </span>
                          </button>
                        ))}
                      </div>,
                      document.body
                    )}
                </div>

                {/* Relative Modulation Mode Readout */}
                {activeLane.bipolar && (
                  <span
                    data-testid="relative-modulation-badge"
                    className="h-5 px-1.5 rounded bg-[var(--daw-accent)]/10 border border-[var(--daw-accent)]/25 text-[9px] font-mono text-[var(--daw-accent)] flex items-center whitespace-nowrap tabular-nums"
                    title="Zero-center dashed 0% baseline modulates relative to the live knob or track automation"
                  >
                    {activeLane.paramId === 'midi:pitch_bend' ? 'Pitch ±12 st' : 'Relative ±100%'}
                  </span>
                )}
              </div>
            )}

            {/* Pro Curve Tools: Breakpoint / Pencil (B), Segment Curve, Grid, Rhythmic Shape Stamps */}
            {isCurveTab && (
              <div className="flex flex-wrap items-center gap-1 shrink-0">
                <div className="flex items-center bg-black/25 p-0.5 rounded border border-[var(--daw-border)] text-[9.5px] font-mono">
                  <button
                    type="button"
                    data-testid="envelope-mode-breakpoint"
                    onClick={() => {
                      setDrawMode('breakpoint');
                      onChangeEditorState?.({ drawMode: 'breakpoint' });
                    }}
                    className={`px-1.5 py-0.5 rounded flex items-center gap-1 cursor-pointer ${
                      drawMode === 'breakpoint'
                        ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] font-bold'
                        : 'text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
                    }`}
                    title="Breakpoint Edit Mode (B to toggle Pencil)"
                  >
                    <MousePointer2 className="w-2.5 h-2.5" />
                    <span>Break</span>
                  </button>
                  <button
                    type="button"
                    data-testid="envelope-mode-pencil"
                    onClick={() => {
                      setDrawMode('pencil');
                      onChangeEditorState?.({ drawMode: 'pencil' });
                    }}
                    className={`px-1.5 py-0.5 rounded flex items-center gap-1 cursor-pointer ${
                      drawMode === 'pencil'
                        ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] font-bold'
                        : 'text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
                    }`}
                    title="Pencil Freehand Draw Mode (Shortcut: B)"
                  >
                    <Pencil className="w-2.5 h-2.5" />
                    <span>Pencil (B)</span>
                  </button>
                </div>

                {/* Segment Curve Type & Grid */}
                <select
                  aria-label="Segment Curve Shape"
                  data-testid="envelope-curve-select"
                  value={segmentCurve}
                  onChange={(e) => {
                    const next = e.target.value as AutomationCurveType;
                    setSegmentCurve(next);
                    onChangeEditorState?.({ segmentCurve: next });
                    if (selectedPointId) {
                      commitActiveLane({
                        ...activeLane,
                        points: activeLane.points.map((p) =>
                          p.id === selectedPointId ? { ...p, curve: next } : p
                        ),
                      });
                    }
                  }}
                  className="h-5 px-1 rounded bg-black/30 border border-[var(--daw-border)] text-[9.5px] font-mono text-[var(--daw-text)] outline-none cursor-pointer"
                >
                  <option value="linear">Linear</option>
                  <option value="scurve">S-Curve</option>
                  <option value="exp">Exp</option>
                  <option value="step">Step / Hold</option>
                </select>

                <select
                  aria-label="Envelope Grid Division"
                  data-testid="envelope-grid-select"
                  value={gridDivision}
                  onChange={(e) => {
                    const next = e.target.value as ClipEnvelopeGridDivision;
                    setGridDivision(next);
                    onChangeEditorState?.({ gridDivision: next });
                  }}
                  className="h-5 px-1 rounded bg-black/30 border border-[var(--daw-border)] text-[9.5px] font-mono text-[var(--daw-text)] outline-none cursor-pointer tabular-nums"
                >
                  {CLIP_ENVELOPE_GRID_OPTIONS.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.label}
                    </option>
                  ))}
                </select>

                {/* 1-Click Rhythmic Shape Stamps */}
                <div
                  data-testid="envelope-shape-stamps"
                  className="flex items-center bg-black/25 p-0.5 rounded border border-[var(--daw-border)] text-[9px] font-mono"
                >
                  {CLIP_ENVELOPE_STAMP_SHAPES.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      data-testid={`envelope-stamp-${s.id}`}
                      onMouseEnter={() => {
                        setHoveredStampShape(s.id);
                        setHoverReadout(`Ghost: ${s.label}`);
                        publishCompactHud({ label: 'Shape Stamp', value: s.label });
                      }}
                      onMouseLeave={() => {
                        setHoveredStampShape(null);
                        setHoverReadout(null);
                      }}
                      onClick={() => {
                        setHoveredStampShape(null);
                        handleStampShape(s.id);
                      }}
                      className="px-1.5 py-0.5 rounded text-[var(--daw-text-muted)] hover:text-[var(--daw-accent)] hover:bg-white/[0.06] cursor-pointer whitespace-nowrap"
                      title={`Preview & stamp ${s.label} across ${activeLane.loopEnabled ? 'envelope loop' : 'clip range'}`}
                    >
                      {s.shortLabel}
                    </button>
                  ))}
                </div>

                {/* Clear current envelope */}
                {activeLane.points.length > 0 && (
                  <button
                    type="button"
                    data-testid="envelope-clear-btn"
                    onClick={() => commitActiveLane({ ...activeLane, points: [] })}
                    className="h-5 px-1.5 rounded text-[9.5px] font-mono text-[var(--daw-text-muted)] hover:text-rose-400 hover:bg-rose-950/30 flex items-center gap-0.5 cursor-pointer"
                    title="Clear current envelope points"
                  >
                    <Trash2 className="w-2.5 h-2.5" />
                  </button>
                )}
              </div>
            )}

            {/* Velocity & Chance sub-toolbar */}
            {activeTab === 'velocity_chance' && (
              <div className="flex items-center gap-1.5 text-[9.5px] font-mono shrink-0">
                <div className="flex items-center bg-black/25 p-0.5 rounded border border-[var(--daw-border)]">
                  <button
                    type="button"
                    data-testid="velchance-submode-velocity"
                    onClick={() => setVelChanceMode('velocity')}
                    className={`px-2 py-0.5 rounded cursor-pointer ${
                      velChanceMode === 'velocity'
                        ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] font-bold'
                        : 'text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
                    }`}
                  >
                    Velocity
                  </button>
                  <button
                    type="button"
                    data-testid="velchance-submode-chance"
                    onClick={() => setVelChanceMode('chance')}
                    className={`px-2 py-0.5 rounded cursor-pointer ${
                      velChanceMode === 'chance'
                        ? 'bg-[var(--daw-accent-2)] text-[var(--daw-accent-ink)] font-bold'
                        : 'text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
                    }`}
                  >
                    Chance %
                  </button>
                  <button
                    type="button"
                    data-testid="velchance-submode-deviation"
                    onClick={() => setVelChanceMode('deviation')}
                    className={`px-2 py-0.5 rounded cursor-pointer ${
                      velChanceMode === 'deviation'
                        ? 'bg-amber-400 text-stone-950 font-bold'
                        : 'text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
                    }`}
                    title="Ableton-style Velocity Deviation range (±64 randomized spread per note trigger)"
                  >
                    Vel ±
                  </button>
                </div>
                {activeEnvelopeCount > 0 && (
                  <span className="text-[9px] text-[var(--daw-accent)] tabular-nums">
                    {activeEnvelopeCount} env active
                  </span>
                )}
              </div>
            )}

            {/* MPE Per-Note Expression sub-toolbar */}
            {activeTab === 'mpe_expression' && (
              <div className="flex items-center gap-1.5 text-[9.5px] font-mono shrink-0">
                <div className="flex items-center bg-black/25 p-0.5 rounded border border-[var(--daw-border)]">
                  {[
                    { id: 'pitch' as const, label: 'Pitch Glide (st)' },
                    { id: 'slide' as const, label: 'Slide (CC74)' },
                    { id: 'pressure' as const, label: 'Pressure' },
                  ].map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      data-testid={`mpe-sublane-${sub.id}`}
                      onClick={() => {
                        setMpeSubLane(sub.id);
                        onChangeEditorState?.({ mpeSubLane: sub.id });
                      }}
                      className={`px-2 py-0.5 rounded cursor-pointer whitespace-nowrap ${
                        mpeSubLane === sub.id
                          ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] font-bold'
                          : 'text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
                      }`}
                    >
                      {sub.label}
                    </button>
                  ))}
                </div>

                {mpeSubLane === 'pitch' && (
                  <>
                    <button
                      type="button"
                      data-testid="mpe-snap-semitones-btn"
                      aria-pressed={snapSemitones}
                      onClick={() => {
                        const next = !snapSemitones;
                        setSnapSemitones(next);
                        onChangeEditorState?.({ snapSemitones: next });
                      }}
                      className={`h-5 px-1.5 rounded border flex items-center gap-1 cursor-pointer ${
                        snapSemitones
                          ? 'bg-[var(--daw-accent)]/15 border-[var(--daw-accent)]/40 text-[var(--daw-accent)] font-bold'
                          : 'bg-black/25 border-[var(--daw-border)] text-[var(--daw-text-muted)]'
                      }`}
                      title="Snap pitch glide points to semitones (-24..+24 st)"
                    >
                      <Lock className="w-2.5 h-2.5" />
                      <span>Snap st</span>
                    </button>

                    {activeMpeNote && onUpdateNotes && (
                      <div className="flex items-center gap-0.5 bg-black/25 p-0.5 rounded border border-[var(--daw-border)]">
                        {[
                          { id: '808_glide_up' as const, label: '808 ↑12' },
                          { id: '808_drop_oct' as const, label: 'Drop ↓12' },
                          { id: 'vocal_scoop' as const, label: 'Scoop' },
                          { id: 'reset' as const, label: 'Reset' },
                        ].map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            data-testid={`mpe-preset-${p.id}`}
                            onClick={() => {
                              const nextNote = applyMpeGlidePresetToNote(
                                activeMpeNote,
                                p.id,
                                snapSemitones
                              );
                              onUpdateNotes(
                                notes.map((n) => (n.id === activeMpeNote.id ? nextNote : n))
                              );
                            }}
                            className="px-1.5 py-0.5 rounded text-[9px] text-[var(--daw-text-muted)] hover:text-[var(--daw-accent)] hover:bg-white/[0.06] cursor-pointer whitespace-nowrap"
                          >
                            {p.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* Live Hover / Selection Value Readout */}
            {hoverReadout && (
              <span
                data-testid="envelope-live-readout"
                className="text-[9.5px] font-mono font-bold text-[var(--daw-accent)] tabular-nums whitespace-nowrap pl-1"
              >
                {hoverReadout}
              </span>
            )}
          </div>
        )}
      </div>

      {/* EXPANDED BODY */}
      {isExpanded && (
        <div className="flex-1 flex flex-col min-h-0">
          {/* INDEPENDENT ENVELOPE LOOP BRACE RULER (Polyrhythmic Clip Modulation) */}
          {isCurveTab && (
            <div className="h-[19px] flex border-b border-[var(--daw-border)] shrink-0 bg-black/25">
              {/* Left 64px label & Sync to Clip button */}
              <div className="w-16 bg-[var(--daw-surface-alt)]/95 border-r border-[var(--daw-border)] px-1 flex items-center justify-between shrink-0">
                <button
                  type="button"
                  data-testid="envelope-loop-toggle-btn"
                  aria-pressed={activeLane.loopEnabled}
                  onClick={() =>
                    commitActiveLane({
                      ...activeLane,
                      loopEnabled: !activeLane.loopEnabled,
                    })
                  }
                  className={`px-1 py-0.2 rounded text-[8.5px] font-mono flex items-center gap-0.5 cursor-pointer ${
                    activeLane.loopEnabled
                      ? 'text-[var(--daw-accent)] font-bold'
                      : 'text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
                  }`}
                  title="Toggle Independent Polyrhythmic Envelope Loop"
                >
                  <Repeat className="w-2.5 h-2.5" />
                  <span>Loop</span>
                </button>
                <button
                  type="button"
                  data-testid="envelope-sync-clip-btn"
                  onClick={() =>
                    commitActiveLane({
                      ...activeLane,
                      loopEnabled: false,
                      loopStartBeat: 0,
                      loopEndBeat: safeClipDur,
                    })
                  }
                  className="text-[8.5px] font-mono text-[var(--daw-text-muted)] hover:text-[var(--daw-accent)] cursor-pointer"
                  title="Sync Envelope Loop to Clip Length"
                >
                  <RotateCcw className="w-2.5 h-2.5" />
                </button>
              </div>

              {/* Viewport-Sized Loop Brace Track */}
              <div
                ref={rulerBoxRef}
                data-testid="envelope-loop-ruler"
                className="flex-1 relative h-full overflow-hidden"
              >
                {/* Interactive Loop Brace Bar */}
                <div
                  data-testid="envelope-loop-brace"
                  className={`absolute top-0.5 bottom-0.5 rounded-[3px] border flex items-center justify-between transition-colors ${
                    activeLane.loopEnabled
                      ? 'bg-[var(--daw-accent)]/20 border-[var(--daw-accent)]/60'
                      : 'bg-white/[0.04] border-white/15'
                  }`}
                  style={{
                    left: `${loopStartX}px`,
                    width: `${Math.max(18, loopEndX - loopStartX)}px`,
                  }}
                >
                  <button
                    type="button"
                    aria-label="Drag Envelope Loop Start"
                    data-testid="envelope-loop-start-handle"
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      dragActionRef.current = { kind: 'loop_start' };
                    }}
                    className="w-2 h-full cursor-ew-resize hover:bg-[var(--daw-accent)] rounded-l-[2px] shrink-0"
                  />
                  <span className="text-[8.5px] font-mono text-[var(--daw-text)] truncate px-1 tabular-nums">
                    {activeLane.loopEnabled
                      ? `${Number((activeLane.loopEndBeat - activeLane.loopStartBeat).toFixed(2))}b${isLoopPolyrhythmic ? ' Poly' : ''}`
                      : `Clip (${safeClipDur}b)`}
                  </span>
                  <button
                    type="button"
                    aria-label="Drag Envelope Loop End"
                    data-testid="envelope-loop-end-handle"
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      dragActionRef.current = { kind: 'loop_end' };
                    }}
                    className="w-2 h-full cursor-ew-resize hover:bg-[var(--daw-accent)] rounded-r-[2px] shrink-0"
                  />
                </div>

                {/* Quick Polyrhythmic Ratio & Sync to Clip Chips inside ruler */}
                <div className="absolute right-1.5 top-0 bottom-0 flex items-center gap-1 z-20">
                  {[
                    { label: '3/4', beats: 3 },
                    { label: '5/8', beats: 2.5 },
                    { label: '2B', beats: 8 },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      data-testid={`envelope-loop-preset-${preset.label.replace('/', '_')}`}
                      onClick={() =>
                        commitActiveLane({
                          ...activeLane,
                          loopEnabled: true,
                          loopStartBeat: 0,
                          loopEndBeat: preset.beats,
                        })
                      }
                      className={`px-1 py-0 rounded text-[8px] font-mono cursor-pointer border ${
                        activeLane.loopEnabled &&
                        Math.abs(activeLane.loopEndBeat - activeLane.loopStartBeat - preset.beats) < 0.05
                          ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] border-transparent font-bold'
                          : 'bg-black/45 text-[var(--daw-text-muted)] border-[var(--daw-border)] hover:text-[var(--daw-text)]'
                      }`}
                      title={`Set ${preset.label} (${preset.beats} beats) polyrhythmic envelope loop`}
                    >
                      {preset.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    data-testid="envelope-sync-clip-text-btn"
                    onClick={() =>
                      commitActiveLane({
                        ...activeLane,
                        loopEnabled: false,
                        loopStartBeat: 0,
                        loopEndBeat: safeClipDur,
                      })
                    }
                    className="px-1.5 py-0 rounded text-[8px] font-mono bg-black/45 border border-[var(--daw-border)] text-[var(--daw-text-muted)] hover:text-[var(--daw-accent)] cursor-pointer whitespace-nowrap"
                  >
                    Sync to Clip
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* MAIN CONTENT ROW: Sticky 64px Left Scale Sidebar + 60 FPS Viewport-Culled Canvas */}
          <div className="flex-1 flex min-h-0">
            {/* Left 64px Sidebar (Aligned 1:1 with Piano Keys column) */}
            <div className="w-16 bg-[var(--daw-surface)]/92 border-r border-[var(--daw-border)] px-1.5 py-1 flex flex-col justify-between shrink-0 overflow-hidden">
              {activeTab === 'velocity_chance' ? (
                <>
                  <div className="flex items-center justify-between text-[8.5px] font-mono leading-none">
                    <span className="text-[var(--daw-text-muted)] font-bold">
                      {velChanceMode === 'chance' ? 'CHNC' : velChanceMode === 'deviation' ? 'VDEV' : 'VEL'}
                    </span>
                    <span
                      data-testid="selected-velocity-value"
                      className="text-[var(--daw-accent)] font-bold tabular-nums"
                    >
                      {velChanceMode === 'chance'
                        ? `${activeChance}%`
                        : velChanceMode === 'deviation'
                        ? `${activeVelDev >= 0 ? '+' : ''}${activeVelDev}`
                        : activeVel}
                    </span>
                  </div>
                  <div className="px-0.5 flex items-center">
                    <input
                      data-testid="selected-velocity-slider"
                      type="range"
                      min={velChanceMode === 'deviation' ? -64 : 1}
                      max={velChanceMode === 'chance' ? 100 : velChanceMode === 'deviation' ? 64 : 127}
                      value={
                        velChanceMode === 'chance'
                          ? activeChance
                          : velChanceMode === 'deviation'
                          ? activeVelDev
                          : activeVel
                      }
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (velChanceMode === 'chance' && selNote && onUpdateNotes) {
                          onUpdateNotes(
                            notes.map((n) => (n.id === selNote.id ? { ...n, chance: val } : n))
                          );
                        } else if (velChanceMode === 'deviation' && selNote && onUpdateNotes) {
                          onUpdateNotes(
                            notes.map((n) => (n.id === selNote.id ? { ...n, velocityDeviation: val } : n))
                          );
                        } else {
                          const clamped = clampVelocity(val);
                          if (selNote) onUpdateNoteVelocity?.(selNote.id, clamped);
                          else onChangeDefaultDrawVelocity?.(clamped);
                        }
                      }}
                      className="w-full max-w-full block m-0 accent-[var(--daw-accent)] cursor-pointer h-1.5"
                    />
                  </div>
                  <span className="text-[7.5px] font-mono text-[var(--daw-text-subtle)] truncate leading-tight tabular-nums">
                    {selNote
                      ? `${activeVel}v · ${activeChance}%${activeVelDev !== 0 ? ` · ±${Math.abs(activeVelDev)}` : ''}`
                      : 'Draw Vel'}
                  </span>
                </>
              ) : activeTab === 'mpe_expression' ? (
                <>
                  <span className="text-[8px] font-mono text-[var(--daw-text-muted)] tabular-nums">
                    {mpeSubLane === 'pitch' ? '+24 st' : '100%'}
                  </span>
                  <span className="text-[8px] font-mono text-[var(--daw-accent)] font-bold tabular-nums">
                    {mpeSubLane === 'pitch' ? '0 st' : '50%'}
                  </span>
                  <span className="text-[8px] font-mono text-[var(--daw-text-muted)] tabular-nums">
                    {mpeSubLane === 'pitch' ? '-24 st' : '0%'}
                  </span>
                </>
              ) : activeLane.paramId === 'midi:pitch_bend' ? (
                <>
                  <span className="text-[8px] font-mono text-[var(--daw-text-muted)] tabular-nums">
                    +12 st
                  </span>
                  <span className="text-[8px] font-mono text-[var(--daw-accent)] font-bold tabular-nums">
                    0 st
                  </span>
                  <span className="text-[8px] font-mono text-[var(--daw-text-muted)] tabular-nums">
                    -12 st
                  </span>
                </>
              ) : (
                <>
                  <span className="text-[8px] font-mono text-[var(--daw-text-muted)] tabular-nums">
                    {activeLane.bipolar ? '+100%' : `${activeLane.max}`}
                  </span>
                  <span className="text-[8px] font-mono text-[var(--daw-accent)] font-bold tabular-nums">
                    {activeLane.bipolar ? '0%' : `${Math.round((activeLane.min + activeLane.max) / 2)}`}
                  </span>
                  <span className="text-[8px] font-mono text-[var(--daw-text-muted)] tabular-nums">
                    {activeLane.bipolar ? '-100%' : `${activeLane.min}`}
                  </span>
                </>
              )}
            </div>

            {/* Viewport-Sized 60 FPS Canvas Region */}
            <div
              ref={canvasBoxRef}
              data-testid={activeTab === 'velocity_chance' ? 'velocity-canvas' : 'envelope-canvas-container'}
              onContextMenu={(e) => e.preventDefault()}
              onMouseDown={handleCanvasMouseDown}
              className="flex-1 relative cursor-crosshair overflow-hidden min-h-0"
            >
              <canvas
                ref={canvasRef}
                data-testid="clip-envelope-canvas"
                className="w-full h-full block pointer-events-none"
              />

              {/* FL Studio / Ableton Live Lollipop Velocity Stems */}
              {activeTab === 'velocity_chance' &&
                (visibleNotes || notes).map((note) => {
                  const vel = clampVelocity(note.velocity);
                  const pct = Math.max(6, Math.round((vel / 127) * 92));
                  const stepPx = viewWindow.pxPerBeat / 4;
                  const xPx =
                    beatToX(note.startBeat) + Math.max(0, Math.min(6, stepPx * 0.25));
                  if (xPx < -16 || xPx > measuredCanvasW + 16) return null;
                  const isSelected = selectedNoteId === note.id;
                  const stemColor = isSelected
                    ? 'var(--daw-selection, #38bdf8)'
                    : vel >= 108
                    ? '#f59e0b'
                    : vel >= 72
                    ? 'var(--daw-accent, #57d99f)'
                    : '#7ea893';
                  return (
                    <div
                      key={`vel_${note.id}`}
                      data-testid={`velocity-bar-${note.id}`}
                      data-velocity={vel}
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        onSelectNote?.(note.id);
                        const box = canvasBoxRef.current;
                        if (box) {
                          const rect = box.getBoundingClientRect();
                          const norm = yToNorm(e.clientY - rect.top, rect.height);
                          if (velChanceMode === 'chance' && onUpdateNotes) {
                            const ch = Math.max(1, Math.min(100, Math.round(norm * 100)));
                            onUpdateNotes(
                              notes.map((n) => (n.id === note.id ? { ...n, chance: ch } : n))
                            );
                            dragActionRef.current = {
                              kind: 'vel_chance',
                              activeNoteId: note.id,
                              anchorBeat: note.startBeat,
                              anchorValue: ch,
                            };
                          } else if (velChanceMode === 'deviation' && onUpdateNotes) {
                            const dev = Math.max(-64, Math.min(64, Math.round((norm - 0.5) * 128)));
                            onUpdateNotes(
                              notes.map((n) => (n.id === note.id ? { ...n, velocityDeviation: dev } : n))
                            );
                            dragActionRef.current = {
                              kind: 'vel_chance',
                              activeNoteId: note.id,
                              anchorBeat: note.startBeat,
                              anchorValue: dev,
                            };
                          } else {
                            const nextVel = clampVelocity(Math.round(norm * 127));
                            onUpdateNoteVelocity?.(note.id, nextVel);
                            dragActionRef.current = {
                              kind: 'vel_chance',
                              activeNoteId: note.id,
                              anchorBeat: note.startBeat,
                              anchorValue: nextVel,
                            };
                          }
                        } else {
                          dragActionRef.current = {
                            kind: 'vel_chance',
                            activeNoteId: note.id,
                            anchorBeat: note.startBeat,
                            anchorValue: vel,
                          };
                        }
                      }}
                      className={`absolute bottom-0 w-3 -translate-x-1 flex flex-col items-center justify-end cursor-ns-resize z-10 group ${
                        velChanceMode !== 'velocity' ? 'opacity-35' : 'opacity-100'
                      }`}
                      style={{ left: `${xPx}px`, height: '100%' }}
                      title={`Velocity: ${vel} (Drag across stems or Shift+Drag for ramp) · Chance: ${note.chance ?? 100}%${note.velocityDeviation ? ` · Dev: ${note.velocityDeviation >= 0 ? '+' : ''}${note.velocityDeviation}` : ''}`}
                    >
                      {isSelected && (
                        <span
                          className="absolute px-1 rounded bg-[#141816]/95 border border-[var(--daw-selection)]/60 text-[7px] font-mono font-bold text-white leading-tight pointer-events-none z-20 tabular-nums"
                          style={{ bottom: `${Math.min(78, Math.max(10, pct + 6))}%` }}
                        >
                          {vel}
                        </span>
                      )}
                      {/* Lollipop Cap Head */}
                      <div
                        className="piano-vel-stem absolute rounded-full transition-transform group-hover:scale-125 pointer-events-none z-[2]"
                        style={{
                          width: isSelected ? '8px' : '7px',
                          height: isSelected ? '8px' : '7px',
                          bottom: `calc(${pct}% - 3.5px)`,
                          backgroundColor: stemColor,
                          border: isSelected ? '1.5px solid #ffffff' : '1px solid #0b100e',
                          boxShadow: isSelected ? `0 0 6px ${stemColor}` : '0 1px 2px rgba(0,0,0,0.7)',
                        }}
                      />
                      {/* Thin Lollipop Stem */}
                      <div
                        className="w-[2px] rounded-t pointer-events-none"
                        style={{
                          height: `${pct}%`,
                          backgroundColor: stemColor,
                          opacity: isSelected ? 1 : 0.85,
                        }}
                      />
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
