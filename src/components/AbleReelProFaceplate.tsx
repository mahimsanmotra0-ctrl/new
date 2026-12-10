import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FolderOpen,
  GripVertical,
  Keyboard,
  Music,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type { Track } from '../types/daw';
import type {
  AbleReelEnvelopeState,
  AbleReelFilterMode,
  AbleReelFxModule,
  AbleReelLfoMode,
  AbleReelLfoPresetShape,
  AbleReelLfoState,
  AbleReelMasterScopeMode,
  AbleReelModLink,
  AbleReelModSourceId,
  AbleReelModTargetId,
  AbleReelNoiseType,
  AbleReelOscState,
  AbleReelOversampling,
  AbleReelPreset,
  AbleReelPresetCategory,
  AbleReelRandomState,
  AbleReelSubWaveform,
  AbleReelTabId,
  AbleReelVisualMode,
  AbleReelVoiceMode,
  AbleReelWarpMode,
  AbleReelWavetableBank,
} from '../types/ableReelPro';
import {
  ABLE_REEL_FACTORY_PRESETS,
  ABLE_REEL_FILTER_MODES,
  ABLE_REEL_FX_PARAM_LABELS,
  ABLE_REEL_MOD_SOURCES,
  ABLE_REEL_MOD_SOURCE_MAP,
  ABLE_REEL_MOD_TARGETS,
  ABLE_REEL_TEMPO_RATES,
  ABLE_REEL_WARP_MODES,
  BUILTIN_WAVETABLE_BANKS,
  LFO_PRESET_SHAPES,
  buildAbletonParamJson,
  buildPreviewMidiBytes,
  buildReelPackBundleJson,
  buildSfzInstrumentExport,
  createInitAbleReelPreset,
  dcCenterWaveSamples,
  evaluateEnvelopeAtTime,
  evaluateLfoCurveAtPhase,
  evaluateRandomAtTime,
  evaluateWavetableFrame,
  harmonicsToSamples,
  mergeWavFilesIntoBank,
  mirrorWaveSamples,
  normalizeWaveSamples,
  parseWavetableImportFile,
  resolveWavetableBank,
  samplesToHarmonics,
  serializeReelPreset,
  serializeReelWavetable,
  smoothWaveSamples,
  triggerDownloadBlob,
  upsertAbleReelModLink,
} from '../utils/ableReelPro';
import { AbleReelKnob } from './AbleReelKnob';
import {
  type AbleReelCanvasTheme,
  type AbleReelSimSnapshot,
  type ActiveSimVoice,
  AdsrEnvelopeCanvas,
  DEFAULT_REEL_CANVAS_THEME,
  FxMiniCurveCanvas,
  HarmonicDrawerCanvas,
  LfoEditorCanvas,
  MasterScopeCanvas,
  ModRemapCurveCanvas,
  RandomModCanvas,
  StereoLufsMeterCanvas,
  SubNoisePreviewCanvas,
  SvfFilterCanvas,
  WavetableCanvas,
  WavetableEditorCanvas,
  WavetableWaterfallPreviewCanvas,
} from './AbleReelCanvases';

interface DawLiveTokens {
  isLight: boolean;
  accent: string;
  accent2: string;
  accentInk: string;
  bg: string;
  surface: string;
  surfaceAlt: string;
  surfaceElevated: string;
  border: string;
  borderStrong: string;
  text: string;
  textMuted: string;
  textSubtle: string;
  wellBg: string;
}

function readDawLiveTokens(): DawLiveTokens {
  if (typeof document === 'undefined') {
    return {
      isLight: false,
      accent: '#57d99f',
      accent2: '#9be28f',
      accentInk: '#0c1612',
      bg: '#111312',
      surface: '#191c1b',
      surfaceAlt: '#161918',
      surfaceElevated: '#202523',
      border: '#252c28',
      borderStrong: '#303b35',
      text: '#e2ebe6',
      textMuted: '#a5b5ad',
      textSubtle: '#7c8e84',
      wellBg: 'rgba(0,0,0,0.24)',
    };
  }
  const root = document.documentElement;
  const cs = getComputedStyle(root);
  const g = (name: string, fb: string) => cs.getPropertyValue(name).trim() || fb;
  const isLight = root.getAttribute('data-color-mode') === 'light';
  return {
    isLight,
    accent: g('--daw-accent', isLight ? '#0f7e54' : '#57d99f'),
    accent2: g('--daw-accent-2', isLight ? '#238251' : '#9be28f'),
    accentInk: g('--daw-accent-ink', isLight ? '#f5fbf8' : '#0c1612'),
    bg: g('--daw-bg', isLight ? '#e5eee9' : '#111312'),
    surface: g('--daw-surface', isLight ? '#eef5f1' : '#191c1b'),
    surfaceAlt: g('--daw-surface-alt', isLight ? '#dbe7e0' : '#161918'),
    surfaceElevated: g('--daw-surface-elevated', isLight ? '#f6faf7' : '#202523'),
    border: g('--daw-border', isLight ? '#b8cac0' : '#252c28'),
    borderStrong: g('--daw-border-strong', isLight ? '#8ca699' : '#303b35'),
    text: g('--daw-text', isLight ? '#13201a' : '#e2ebe6'),
    textMuted: g('--daw-text-muted', isLight ? '#384c43' : '#a5b5ad'),
    textSubtle: g('--daw-text-subtle', isLight ? '#5a7266' : '#7c8e84'),
    wellBg: g('--daw-well-bg', isLight ? 'rgba(210, 224, 217, 0.58)' : 'rgba(0,0,0,0.28)'),
  };
}

export interface AbleReelNotePing {
  pitch: number;
  velocity: number;
  timestamp: number;
}

interface AbleReelProFaceplateProps {
  track: Track;
  bpm?: number;
  isPlaying?: boolean;
  onUpdateTrack: (trackId: string, updates: Partial<Track>) => void;
  onOpenPianoRoll: () => void;
  lastNoteEvent?: AbleReelNotePing | null;
}

const KEYBED_START_MIDI = 48; // C3
const KEYBED_END_MIDI = 79; // G5 (32 keys)
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const BLACK_SEMITONES = new Set([1, 3, 6, 8, 10]);

const QWERTY_TO_MIDI: Record<string, number> = {
  z: 48, s: 49, x: 50, d: 51, c: 52, v: 53, g: 54, b: 55, h: 56, n: 57, j: 58, m: 59,
  q: 60, '2': 61, w: 62, '3': 63, e: 64, r: 65, '5': 66, t: 67, '6': 68, y: 69, '7': 70, u: 71,
  i: 72, '9': 73, o: 74, '0': 75, p: 76,
};

const TEMPO_RATE_TO_BEATS: Record<string, number> = {
  '1/32': 0.125,
  '1/16T': 1 / 6,
  '1/16': 0.25,
  '1/8T': 1 / 3,
  '1/8': 0.5,
  '1/4T': 2 / 3,
  '1/4': 1,
  '1/2': 2,
  '1/1': 4,
  '2 Bars': 8,
  '4 Bars': 16,
  '8 Bars': 32,
};

export const AbleReelProFaceplate: React.FC<AbleReelProFaceplateProps> = ({
  track,
  bpm = 128,
  isPlaying = false,
  onUpdateTrack,
  onOpenPianoRoll,
  lastNoteEvent,
}) => {
  const defaultPreset = useMemo(() => createInitAbleReelPreset(), []);
  const saved = track.instrumentSettings?.ableReelPro;
  const preset: AbleReelPreset = useMemo(() => {
    if (!saved) return defaultPreset;
    return {
      ...defaultPreset,
      ...saved,
      oscA: { ...defaultPreset.oscA, ...(saved.oscA || {}) },
      oscB: { ...defaultPreset.oscB, ...(saved.oscB || {}) },
      subNoise: { ...defaultPreset.subNoise, ...(saved.subNoise || {}) },
      filter: { ...defaultPreset.filter, ...(saved.filter || {}) },
      envelopes: saved.envelopes?.length === 3 ? saved.envelopes : defaultPreset.envelopes,
      lfos: saved.lfos?.length === 4 ? saved.lfos : defaultPreset.lfos,
      randoms: saved.randoms?.length === 2 ? saved.randoms : defaultPreset.randoms,
      macros: saved.macros?.length === 4 ? saved.macros : defaultPreset.macros,
      modLinks: Array.isArray(saved.modLinks) ? saved.modLinks : defaultPreset.modLinks,
      fxRack: Array.isArray(saved.fxRack) ? saved.fxRack : defaultPreset.fxRack,
      customWavetables: Array.isArray(saved.customWavetables) ? saved.customWavetables : [],
    };
  }, [saved, defaultPreset]);

  // A/B Compare snapshots
  const [abSlot, setAbSlot] = useState<'A' | 'B'>('A');
  const slotBRef = useRef<AbleReelPreset>(createInitAbleReelPreset(ABLE_REEL_FACTORY_PRESETS[1]));
  const slotARef = useRef<AbleReelPreset>(preset);
  if (abSlot === 'A') slotARef.current = preset;
  else slotBRef.current = preset;

  // Browser & Interop UI state
  const [browserOpen, setBrowserOpen] = useState(false);
  const [browserSearch, setBrowserSearch] = useState('');
  const [browserCategory, setBrowserCategory] = useState<'All' | AbleReelPresetCategory>('All');
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [armedSource, setArmedSource] = useState<AbleReelModSourceId | null>(null);

  // Wavetable Editor & Mod Matrix local UI state
  const [editorTool, setEditorTool] = useState<'freehand' | 'line' | 'curve'>('freehand');
  const [modFilterGroup, setModFilterGroup] = useState<'all' | 'env' | 'lfo' | 'rnd' | 'macro' | 'midi'>('all');
  const [modFilterQuery, setModFilterQuery] = useState('');

  // Keybed & QWERTY state
  const [qwertyEnabled, setQwertyEnabled] = useState(false);
  const [activeKeyPitches, setActiveKeyPitches] = useState<number[]>([]);
  const [voiceDotCount, setVoiceDotCount] = useState(0);
  const [dawTokens, setDawTokens] = useState<DawLiveTokens>(() => readDawLiveTokens());

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const refresh = () => setDawTokens(readDawLiveTokens());
    refresh();
    const obs = new MutationObserver(refresh);
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['style', 'data-daw-theme', 'data-color-mode', 'data-high-contrast', 'data-glass-mode'],
    });
    return () => obs.disconnect();
  }, []);

  const isDawSynced = Boolean(preset.followDawTheme);
  const isLightMode = isDawSynced && dawTokens.isLight;
  const accentA = isDawSynced ? dawTokens.accent : '#38bdf8';
  const accentB = isDawSynced ? (dawTokens.accent2 !== dawTokens.accent ? dawTokens.accent2 : dawTokens.accent) : '#a78bfa';
  const accentWarm = isDawSynced ? (dawTokens.isLight ? '#b45309' : '#f59e0b') : '#f59e0b';
  const accentMint = isDawSynced ? dawTokens.accent : '#57d99f';
  const accentCyan = isDawSynced ? dawTokens.accent2 : '#22d3ee';
  const accentInk = isDawSynced ? dawTokens.accentInk : '#050a10';

  const canvasTheme: AbleReelCanvasTheme = useMemo(() => {
    if (!isDawSynced) return DEFAULT_REEL_CANVAS_THEME;
    return {
      isLight: dawTokens.isLight,
      accentA,
      accentB,
      accentWarm,
      accentMint,
      gridLine: dawTokens.isLight ? 'rgba(15, 28, 22, 0.08)' : 'rgba(255, 255, 255, 0.055)',
      hudText: dawTokens.isLight ? dawTokens.text : 'rgba(226, 238, 248, 0.85)',
      hudMuted: dawTokens.textMuted,
      nodeFill: dawTokens.isLight ? dawTokens.surfaceElevated : dawTokens.bg,
      playheadDot: dawTokens.isLight ? dawTokens.text : '#ffffff',
      ghostStroke: dawTokens.isLight ? 'rgba(15, 28, 22, 0.22)' : 'rgba(255, 255, 255, 0.22)',
    };
  }, [isDawSynced, dawTokens, accentA, accentB, accentWarm, accentMint]);

  const reelRootStyle = useMemo((): React.CSSProperties => {
    if (!isDawSynced) {
      return {
        backgroundColor: 'rgba(7, 11, 17, 0.86)',
        color: '#dde8f2',
        ['--reel-bg' as string]: 'rgba(7, 11, 17, 0.92)',
        ['--reel-subbar' as string]: 'rgba(10, 15, 23, 0.82)',
        ['--reel-card' as string]: 'rgba(10, 15, 24, 0.84)',
        ['--reel-well' as string]: 'rgba(5, 9, 14, 0.62)',
        ['--reel-canvas-bg' as string]: 'rgba(5, 8, 13, 0.90)',
        ['--reel-control' as string]: 'rgba(255, 255, 255, 0.045)',
        ['--reel-border' as string]: 'rgba(255, 255, 255, 0.09)',
        ['--reel-border-subtle' as string]: 'rgba(255, 255, 255, 0.055)',
        ['--reel-popover' as string]: 'rgba(11, 16, 24, 0.97)',
        ['--reel-text' as string]: '#eef5fc',
        ['--reel-text-muted' as string]: '#8ea3b8',
        ['--reel-text-subtle' as string]: '#6e8399',
        ['--reel-option-bg' as string]: '#0b1018',
        ['--reel-accent-a' as string]: '#38bdf8',
        ['--reel-accent-b' as string]: '#a78bfa',
        ['--reel-accent-ink' as string]: '#050a10',
        ['--reel-knob-tick' as string]: 'rgba(255,255,255,0.22)',
        ['--reel-knob-track' as string]: 'rgba(255,255,255,0.11)',
        ['--reel-knob-cap-bg' as string]: 'radial-gradient(circle at 32% 28%, #2a3644 0%, #141a22 62%, #090c11 100%)',
        ['--reel-knob-cap-border' as string]: 'rgba(255,255,255,0.15)',
        ['--reel-knob-cap-border-hover' as string]: 'rgba(255,255,255,0.32)',
        ['--reel-knob-cap-shadow' as string]: 'inset 0 1px 1px rgba(255,255,255,0.2), 0 1.5px 4px rgba(0,0,0,0.72)',
        ['--reel-knob-active-ptr' as string]: '#ffffff',
        ['--reel-knob-dot-ring' as string]: '#070a0f',
      };
    }
    return {
      backgroundColor: dawTokens.bg,
      color: dawTokens.text,
      ['--reel-bg' as string]: dawTokens.bg,
      ['--reel-subbar' as string]: dawTokens.surfaceAlt,
      ['--reel-card' as string]: dawTokens.surface,
      ['--reel-well' as string]: dawTokens.isLight ? dawTokens.surfaceAlt : dawTokens.wellBg,
      ['--reel-canvas-bg' as string]: dawTokens.isLight
        ? `color-mix(in srgb, ${dawTokens.surfaceAlt} 78%, ${dawTokens.bg})`
        : `color-mix(in srgb, ${dawTokens.bg} 86%, #000000)`,
      ['--reel-control' as string]: dawTokens.isLight ? dawTokens.surfaceElevated : 'rgba(255, 255, 255, 0.05)',
      ['--reel-border' as string]: dawTokens.borderStrong,
      ['--reel-border-subtle' as string]: dawTokens.border,
      ['--reel-popover' as string]: dawTokens.surfaceElevated,
      ['--reel-text' as string]: dawTokens.text,
      ['--reel-text-muted' as string]: dawTokens.textMuted,
      ['--reel-text-subtle' as string]: dawTokens.textSubtle,
      ['--reel-option-bg' as string]: dawTokens.surfaceElevated,
      ['--reel-accent-a' as string]: accentA,
      ['--reel-accent-b' as string]: accentB,
      ['--reel-accent-ink' as string]: accentInk,
      ['--reel-knob-tick' as string]: dawTokens.isLight ? 'rgba(15,28,22,0.28)' : 'rgba(255,255,255,0.22)',
      ['--reel-knob-track' as string]: dawTokens.isLight ? 'rgba(15,28,22,0.16)' : 'rgba(255,255,255,0.12)',
      ['--reel-knob-cap-bg' as string]: dawTokens.isLight
        ? `radial-gradient(circle at 32% 28%, #ffffff 0%, ${dawTokens.surfaceElevated} 62%, ${dawTokens.surfaceAlt} 100%)`
        : `radial-gradient(circle at 32% 28%, ${dawTokens.surfaceElevated} 0%, ${dawTokens.surface} 62%, ${dawTokens.bg} 100%)`,
      ['--reel-knob-cap-border' as string]: dawTokens.isLight ? 'rgba(15,28,22,0.22)' : 'rgba(255,255,255,0.16)',
      ['--reel-knob-cap-border-hover' as string]: accentA,
      ['--reel-knob-cap-shadow' as string]: dawTokens.isLight
        ? 'inset 0 1px 1px rgba(255,255,255,0.9), 0 1px 3px rgba(15,28,22,0.22)'
        : 'inset 0 1px 1px rgba(255,255,255,0.18), 0 1.5px 4px rgba(0,0,0,0.68)',
      ['--reel-knob-active-ptr' as string]: dawTokens.isLight ? dawTokens.text : '#ffffff',
      ['--reel-knob-dot-ring' as string]: dawTokens.bg,
    };
  }, [isDawSynced, dawTokens, accentA, accentB, accentInk]);

  // File refs
  const singleImportRef = useRef<HTMLInputElement | null>(null);
  const folderImportRef = useRef<HTMLInputElement | null>(null);

  // Unified 60 FPS Simulation State (refs so animation never triggers React re-renders!)
  const presetRef = useRef(preset);
  presetRef.current = preset;
  const bpmRef = useRef(bpm);
  bpmRef.current = bpm;
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;

  const activeVoicesRef = useRef<ActiveSimVoice[]>([]);
  const voiceSeqRef = useRef(1);
  const lastNoteVelocityRef = useRef(0.78);
  const lastNotePitchNormRef = useRef(0.5);
  const frameListenersRef = useRef<Set<(snap: AbleReelSimSnapshot) => void>>(new Set());
  const dotListenersRef = useRef<Set<() => void>>(new Set());
  const liveSourceValuesRef = useRef<Record<AbleReelModSourceId, number>>({
    env_1: 0,
    env_2: 0,
    env_3: 0,
    lfo_1: 0.5,
    lfo_2: 0.5,
    lfo_3: 0.5,
    lfo_4: 0.5,
    rnd_1: 0.5,
    rnd_2: 0.5,
    macro_1: 0.44,
    macro_2: 0.36,
    macro_3: 0.32,
    macro_4: 0.22,
    vel: 0.78,
    mod: 0.28,
    note: 0.5,
    aftertouch: 0.12,
  });

  const registerFrame = useCallback((cb: (snap: AbleReelSimSnapshot) => void) => {
    frameListenersRef.current.add(cb);
    return () => {
      frameListenersRef.current.delete(cb);
    };
  }, []);

  const registerModDotCallback = useCallback((cb: () => void) => {
    dotListenersRef.current.add(cb);
    return () => {
      dotListenersRef.current.delete(cb);
    };
  }, []);

  const updatePreset = useCallback(
    (partial: Partial<AbleReelPreset>) => {
      const next: AbleReelPreset = { ...presetRef.current, ...partial };
      onUpdateTrack(track.id, {
        instrumentSettings: {
          ...(track.instrumentSettings || {}),
          ableReelPro: next,
        },
      });
    },
    [onUpdateTrack, track.id, track.instrumentSettings]
  );

  // Voice Trigger / Release Helpers (Visual UI Simulation Only — No Audio Engine)
  const triggerVisualNote = useCallback((pitch: number, velocity: number = 104, autoReleaseMs?: number) => {
    const now = performance.now();
    const velNorm = Math.max(0.05, Math.min(1, velocity / 127));
    lastNoteVelocityRef.current = velNorm;
    lastNotePitchNormRef.current = Math.max(0, Math.min(1, (pitch - 24) / 72));

    const id = voiceSeqRef.current++;
    const voice: ActiveSimVoice = {
      id,
      pitch,
      velocity: velNorm,
      startedAtMs: now,
      releasedAtMs: autoReleaseMs ? now + autoReleaseMs : null,
    };
    activeVoicesRef.current = [...activeVoicesRef.current.slice(-7), voice];
    setActiveKeyPitches((prev) => (prev.includes(pitch) ? prev : [...prev, pitch]));
  }, []);

  const releaseVisualNote = useCallback((pitch: number) => {
    const now = performance.now();
    activeVoicesRef.current = activeVoicesRef.current.map((v) =>
      v.pitch === pitch && v.releasedAtMs === null ? { ...v, releasedAtMs: now } : v
    );
    setActiveKeyPitches((prev) => prev.filter((p) => p !== pitch));
  }, []);

  useEffect(() => {
    if (lastNoteEvent && lastNoteEvent.timestamp > 0) {
      triggerVisualNote(lastNoteEvent.pitch, lastNoteEvent.velocity, 360);
    }
  }, [lastNoteEvent, triggerVisualNote]);

  // Unified Single requestAnimationFrame 60 FPS Simulation Loop
  useEffect(() => {
    let rafId = 0;
    const startMs = performance.now();
    let prevVoiceCount = -1;

    const step = (nowMs: number) => {
      const timeSec = (nowMs - startMs) / 1000;
      const p = presetRef.current;
      const beatsPerSec = Math.max(40, Math.min(260, bpmRef.current)) / 60;

      // Prune finished voices
      const maxRelMs = Math.max(180, p.envelopes[0].releaseSec * 1000 + 80);
      activeVoicesRef.current = activeVoicesRef.current.filter((v) => {
        if (v.releasedAtMs === null) return true;
        return nowMs - v.releasedAtMs < maxRelMs;
      });
      const vCount = activeVoicesRef.current.length;
      if (vCount !== prevVoiceCount) {
        prevVoiceCount = vCount;
        setVoiceDotCount(vCount);
      }

      // Compute LFO phases
      const lfoPhases: [number, number, number, number] = [0, 0, 0, 0];
      for (let i = 0; i < 4; i++) {
        const lfo = p.lfos[i];
        const cycPerSec = lfo.syncTempo
          ? beatsPerSec / (TEMPO_RATE_TO_BEATS[lfo.tempoRate] || 1)
          : lfo.rateHz;
        lfoPhases[i] = (timeSec * cycPerSec) % 1;
      }

      // Compute Env levels from active voices (or gentle idle pulse during DAW playback)
      const leadVoice = activeVoicesRef.current[activeVoicesRef.current.length - 1];
      let env1 = 0;
      let env2 = 0;
      let env3 = 0;
      if (leadVoice) {
        const elapsed = Math.max(0, (nowMs - leadVoice.startedAtMs) / 1000);
        const released = leadVoice.releasedAtMs !== null && nowMs >= leadVoice.releasedAtMs;
        const relElapsed = released && leadVoice.releasedAtMs ? (nowMs - leadVoice.releasedAtMs) / 1000 : 0;
        env1 = evaluateEnvelopeAtTime(p.envelopes[0], elapsed, released, relElapsed).level;
        env2 = evaluateEnvelopeAtTime(p.envelopes[1], elapsed, released, relElapsed).level;
        env3 = evaluateEnvelopeAtTime(p.envelopes[2], elapsed, released, relElapsed).level;
      } else if (isPlayingRef.current) {
        env1 = 0.38 + 0.25 * Math.sin(timeSec * 3.1);
        env2 = 0.34 + 0.24 * Math.abs(Math.sin(timeSec * 2.2));
        env3 = 0.4 + 0.2 * Math.cos(timeSec * 1.6);
      }

      const sources: Record<AbleReelModSourceId, number> = {
        env_1: env1,
        env_2: env2,
        env_3: env3,
        lfo_1: evaluateLfoCurveAtPhase(p.lfos[0].points, lfoPhases[0] + p.lfos[0].phaseOffset, p.lfos[0].smooth),
        lfo_2: evaluateLfoCurveAtPhase(p.lfos[1].points, lfoPhases[1] + p.lfos[1].phaseOffset, p.lfos[1].smooth),
        lfo_3: evaluateLfoCurveAtPhase(p.lfos[2].points, lfoPhases[2] + p.lfos[2].phaseOffset, p.lfos[2].smooth),
        lfo_4: evaluateLfoCurveAtPhase(p.lfos[3].points, lfoPhases[3] + p.lfos[3].phaseOffset, p.lfos[3].smooth),
        rnd_1: evaluateRandomAtTime(p.randoms[0], timeSec),
        rnd_2: evaluateRandomAtTime(p.randoms[1], timeSec),
        macro_1: p.macros[0].value / 100,
        macro_2: p.macros[1].value / 100,
        macro_3: p.macros[2].value / 100,
        macro_4: p.macros[3].value / 100,
        vel: lastNoteVelocityRef.current,
        mod: p.modWheel,
        note: lastNotePitchNormRef.current,
        aftertouch: vCount > 0 ? 0.35 + 0.25 * Math.sin(timeSec * 4) : 0,
      };
      liveSourceValuesRef.current = sources;

      const energy = vCount > 0 ? Math.max(0.25, env1 * 0.92) : isPlayingRef.current ? 0.32 : 0.08;
      const gainNorm = p.masterLevel / 100;
      const peakL = Math.min(1, energy * gainNorm * (0.88 + 0.12 * Math.sin(timeSec * 11)));
      const peakR = Math.min(1, energy * gainNorm * (0.86 + 0.14 * Math.cos(timeSec * 9.7)));
      const lufs = vCount > 0 || isPlayingRef.current ? -28 + energy * gainNorm * 19.5 : -48.0;

      const snap: AbleReelSimSnapshot = {
        timeSec,
        sourceValues: sources,
        activeVoices: activeVoicesRef.current,
        lfoPhases,
        peakL,
        peakR,
        lufs,
      };

      frameListenersRef.current.forEach((cb) => cb(snap));
      dotListenersRef.current.forEach((cb) => cb());

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Optional QWERTY keyboard listener
  useEffect(() => {
    if (!qwertyEnabled) return;
    const held = new Set<string>();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const midi = QWERTY_TO_MIDI[e.key.toLowerCase()];
      if (midi !== undefined && !held.has(e.key.toLowerCase())) {
        held.add(e.key.toLowerCase());
        triggerVisualNote(midi, 108);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const midi = QWERTY_TO_MIDI[k];
      if (midi !== undefined) {
        held.delete(k);
        releaseVisualNote(midi);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [qwertyEnabled, triggerVisualNote, releaseVisualNote]);

  // Preset & Oscillator Helpers
  const allBanks = useMemo(
    () => [...BUILTIN_WAVETABLE_BANKS, ...(preset.customWavetables || [])],
    [preset.customWavetables]
  );
  const bankA = useMemo(
    () => resolveWavetableBank(preset.oscA.wavetableId, preset.customWavetables),
    [preset.oscA.wavetableId, preset.customWavetables]
  );
  const bankB = useMemo(
    () => resolveWavetableBank(preset.oscB.wavetableId, preset.customWavetables),
    [preset.oscB.wavetableId, preset.customWavetables]
  );
  const oscBSamplesForFm = useMemo(
    () => evaluateWavetableFrame(bankB, preset.oscB.wtPos, preset.oscB.warpMode, preset.oscB.warpAmount).samples,
    [bankB, preset.oscB.wtPos, preset.oscB.warpMode, preset.oscB.warpAmount]
  );
  const oscASamplesForFm = useMemo(
    () => evaluateWavetableFrame(bankA, preset.oscA.wtPos, preset.oscA.warpMode, preset.oscA.warpAmount).samples,
    [bankA, preset.oscA.wtPos, preset.oscA.warpMode, preset.oscA.warpAmount]
  );

  const updateOsc = (which: 'oscA' | 'oscB', partial: Partial<AbleReelOscState>) => {
    updatePreset({ [which]: { ...preset[which], ...partial } } as Partial<AbleReelPreset>);
  };

  const handleAssignMod = useCallback(
    (source: AbleReelModSourceId, target: AbleReelModTargetId) => {
      updatePreset({ modLinks: upsertAbleReelModLink(presetRef.current.modLinks, source, target, 0.35) });
      setArmedSource(null);
    },
    [updatePreset]
  );

  const handleUpdateModLink = useCallback(
    (linkId: string, partial: Partial<AbleReelModLink>) => {
      updatePreset({
        modLinks: presetRef.current.modLinks.map((l) => (l.id === linkId ? { ...l, ...partial } : l)),
      });
    },
    [updatePreset]
  );

  const handleRemoveModLink = useCallback(
    (linkId: string) => {
      const next = presetRef.current.modLinks.filter((l) => l.id !== linkId);
      updatePreset({
        modLinks: next,
        selectedModLinkId:
          presetRef.current.selectedModLinkId === linkId ? next[0]?.id || null : presetRef.current.selectedModLinkId,
      });
    },
    [updatePreset]
  );

  const filteredFactoryPresets = useMemo(() => {
    const q = browserSearch.trim().toLowerCase();
    return ABLE_REEL_FACTORY_PRESETS.filter((p) => {
      if (browserCategory !== 'All' && p.category !== browserCategory) return false;
      if (q && !p.name.toLowerCase().includes(q) && !p.category.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [browserSearch, browserCategory]);

  const stepPreset = (delta: -1 | 1) => {
    const idx = ABLE_REEL_FACTORY_PRESETS.findIndex((p) => p.id === preset.id);
    const nextIdx =
      idx < 0
        ? 0
        : (idx + delta + ABLE_REEL_FACTORY_PRESETS.length) % ABLE_REEL_FACTORY_PRESETS.length;
    const target = ABLE_REEL_FACTORY_PRESETS[nextIdx];
    updatePreset({
      ...createInitAbleReelPreset(target),
      activeTab: preset.activeTab,
      customWavetables: preset.customWavetables,
      followDawTheme: preset.followDawTheme,
    });
  };

  const switchAbSlot = (nextSlot: 'A' | 'B') => {
    if (nextSlot === abSlot) return;
    if (nextSlot === 'B') {
      slotARef.current = preset;
      setAbSlot('B');
      updatePreset({ ...slotBRef.current, activeTab: preset.activeTab, followDawTheme: preset.followDawTheme });
    } else {
      slotBRef.current = preset;
      setAbSlot('A');
      updatePreset({ ...slotARef.current, activeTab: preset.activeTab, followDawTheme: preset.followDawTheme });
    }
  };

  const handleImportFiles = async (fileList: FileList | null, asFolderBank: boolean = false) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    if (asFolderBank || (files.length > 1 && files.every((f) => f.name.toLowerCase().endsWith('.wav')))) {
      const entries = await Promise.all(
        files
          .filter((f) => f.name.toLowerCase().endsWith('.wav'))
          .slice(0, 32)
          .map(async (f) => ({ name: f.name, buffer: await f.arrayBuffer() }))
      );
      if (entries.length > 0) {
        const bank = mergeWavFilesIntoBank(entries);
        const nextCustom = [...(preset.customWavetables || []), bank];
        updatePreset({
          customWavetables: nextCustom,
          oscA: { ...preset.oscA, wavetableId: bank.id, wavetableName: bank.name },
          activeEditorBankId: bank.id,
        });
        setImportNotice(`Merged ${entries.length} WAV cycles into "${bank.name}"`);
      }
      return;
    }

    const file = files[0];
    const buf = await file.arrayBuffer();
    const res = parseWavetableImportFile(file.name, buf);
    if (res.preset) {
      updatePreset({ ...res.preset, customWavetables: preset.customWavetables, followDawTheme: preset.followDawTheme });
    } else if (res.bank) {
      const nextCustom = [...(preset.customWavetables || []), res.bank];
      updatePreset({
        customWavetables: nextCustom,
        oscA: { ...preset.oscA, wavetableId: res.bank.id, wavetableName: res.bank.name },
        activeEditorBankId: res.bank.id,
      });
    }
    setImportNotice(res.note);
  };

  useEffect(() => {
    if (!importNotice) return;
    const t = window.setTimeout(() => setImportNotice(null), 3200);
    return () => window.clearTimeout(t);
  }, [importNotice]);

  // Active Envelope & LFO
  const activeEnv = preset.envelopes[preset.selectedEnvIndex] || preset.envelopes[0];
  const activeLfo = preset.lfos[preset.selectedLfoIndex] || preset.lfos[0];
  const envAccent = preset.selectedEnvIndex === 0 ? accentA : preset.selectedEnvIndex === 1 ? accentB : accentWarm;
  const lfoAccent =
    preset.selectedLfoIndex === 0
      ? accentCyan
      : preset.selectedLfoIndex === 1
      ? accentB
      : preset.selectedLfoIndex === 2
      ? accentWarm
      : accentMint;

  // Active Wavetable Editor Bank & Keyframe
  const editorBank = resolveWavetableBank(
    preset.activeEditorBankId || preset.oscA.wavetableId,
    preset.customWavetables
  );
  const editorFrameIdx = preset.activeEditorFrameIndex ?? 0;
  const activeEditorEval = useMemo(
    () => evaluateWavetableFrame(editorBank, editorFrameIdx, 'None', 0),
    [editorBank, editorFrameIdx]
  );

  const commitEditedKeyframe = (nextSamples: number[], nextHarmonics?: number[]) => {
    const harmonics = nextHarmonics || samplesToHarmonics(nextSamples);
    const targetBankId = editorBank.id;
    const existingCustom = preset.customWavetables || [];
    const baseBank = resolveWavetableBank(targetBankId, existingCustom);
    const updatedKeyframes = [...baseBank.keyframes];
    const kfIdx = updatedKeyframes.findIndex((k) => k.frameIndex === editorFrameIdx);
    const newKf = { frameIndex: editorFrameIdx, samples: nextSamples, harmonics };
    if (kfIdx >= 0) updatedKeyframes[kfIdx] = newKf;
    else {
      updatedKeyframes.push(newKf);
      updatedKeyframes.sort((a, b) => a.frameIndex - b.frameIndex);
    }

    const editedBank: AbleReelWavetableBank = {
      ...baseBank,
      id: baseBank.sourceFormat === 'builtin' ? `${baseBank.id}_edit` : baseBank.id,
      name: baseBank.sourceFormat === 'builtin' ? `${baseBank.name} (Edited)` : baseBank.name,
      sourceFormat: 'reelwt',
      keyframes: updatedKeyframes,
    };

    const nextCustom = existingCustom.some((b) => b.id === editedBank.id)
      ? existingCustom.map((b) => (b.id === editedBank.id ? editedBank : b))
      : [...existingCustom, editedBank];

    updatePreset({
      customWavetables: nextCustom,
      activeEditorBankId: editedBank.id,
      oscA:
        preset.oscA.wavetableId === targetBankId
          ? { ...preset.oscA, wavetableId: editedBank.id, wavetableName: editedBank.name }
          : preset.oscA,
      oscB:
        preset.oscB.wavetableId === targetBankId
          ? { ...preset.oscB, wavetableId: editedBank.id, wavetableName: editedBank.name }
          : preset.oscB,
    });
  };

  // Helper to render Draggable Modulator Source Chip
  const renderModChip = (sourceId: AbleReelModSourceId) => {
    const meta = ABLE_REEL_MOD_SOURCE_MAP[sourceId];
    const isArmed = armedSource === sourceId;
    return (
      <button
        key={sourceId}
        type="button"
        draggable
        data-testid={`ablereel-mod-chip-${sourceId}`}
        onDragStart={(e) => {
          e.dataTransfer.setData('application/x-reelsynth-mod', sourceId);
          e.dataTransfer.effectAllowed = 'link';
        }}
        onClick={() => setArmedSource(isArmed ? null : sourceId)}
        className={`px-1.5 py-0.5 rounded-[5px] border text-[8.5px] font-mono font-semibold flex items-center gap-0.5 cursor-grab active:cursor-grabbing whitespace-nowrap shrink-0 transition-all ${
          isArmed ? 'scale-105' : 'hover:brightness-110'
        }`}
        style={{
          color: isLightMode ? 'var(--reel-text)' : meta.color,
          borderColor: isLightMode ? `${meta.color}99` : `${meta.color}55`,
          backgroundColor: isLightMode ? `${meta.color}24` : `${meta.color}14`,
          boxShadow: isArmed ? `0 0 0 2px ${meta.color}` : undefined,
        }}
        title={`Drag ${meta.label} onto any knob (or click to arm, then click a knob)`}
      >
        <GripVertical className="w-2.5 h-2.5 opacity-85" style={{ color: meta.color }} />
        <span>{meta.shortLabel}</span>
      </button>
    );
  };

  // Keybed geometry
  const keys = useMemo(() => {
    const arr: Array<{ midi: number; isBlack: boolean; label: string }> = [];
    for (let m = KEYBED_START_MIDI; m <= KEYBED_END_MIDI; m++) {
      const semi = m % 12;
      const oct = Math.floor(m / 12) - 1;
      arr.push({
        midi: m,
        isBlack: BLACK_SEMITONES.has(semi),
        label: `${NOTE_NAMES[semi]}${oct}`,
      });
    }
    return arr;
  }, []);
  const whiteKeys = useMemo(() => keys.filter((k) => !k.isBlack), [keys]);
  const blackKeys = useMemo(() => keys.filter((k) => k.isBlack), [keys]);

  const selectedModLink =
    preset.modLinks.find((l) => l.id === preset.selectedModLinkId) || preset.modLinks[0] || null;

  return (
    <div
      data-testid="ablereel-pro-faceplate"
      data-reel-daw-sync={isDawSynced ? 'on' : 'off'}
      className="flex-1 flex flex-col min-h-0 overflow-hidden select-none transition-colors duration-150"
      style={reelRootStyle}
    >
      {/* ================================================================= */}
      {/* TOP INSTRUMENT & TELEMETRY STRIP                                  */}
      {/* ================================================================= */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 backdrop-blur-md border-b shrink-0"
        style={{
          backgroundColor: 'var(--reel-bg)',
          borderColor: 'var(--reel-border)',
        }}
      >
        {/* Brand + Four-Pointed Star Micro-Accent + Sub-View Tabs */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex items-center gap-1.5 shrink-0">
            <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" style={{ color: accentA }} aria-hidden="true">
              <path
                d="M8 0.5 L9.8 6.2 L15.5 8 L9.8 9.8 L8 15.5 L6.2 9.8 L0.5 8 L6.2 6.2 Z"
                fill="currentColor"
              />
            </svg>
            <span
              className="text-[11.5px] font-extrabold tracking-tight whitespace-nowrap"
              style={{ color: 'var(--reel-text)' }}
            >
              AbleReel Pro
            </span>
          </div>

          <span className="h-3.5 w-px shrink-0" style={{ backgroundColor: 'var(--reel-border)' }} aria-hidden="true" />

          <div
            className="flex items-center gap-0.5 p-0.5 rounded-md border text-[9.5px] font-medium"
            style={{
              backgroundColor: 'var(--reel-well)',
              borderColor: 'var(--reel-border)',
            }}
          >
            {(
              [
                { id: 'voice', label: 'Voice & Synth' },
                { id: 'wt_editor', label: 'Wavetable Editor' },
                { id: 'mod_matrix', label: 'Mod Matrix' },
                { id: 'fx_rack', label: 'FX Rack' },
              ] as Array<{ id: AbleReelTabId; label: string }>
            ).map((t) => {
              const active = preset.activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  data-testid={`ablereel-tab-${t.id}`}
                  onClick={() => updatePreset({ activeTab: t.id })}
                  className="px-2 py-0.5 rounded-[5px] whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                  style={
                    active
                      ? { backgroundColor: accentA, color: accentInk, fontWeight: 700 }
                      : { color: 'var(--reel-text-muted)' }
                  }
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Live Telemetry: Polyphony Voice Dots, Oversampling, A/B Compare, Master Scope & Gain */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Polyphony Voice Dots */}
          <div
            data-testid="ablereel-voice-dots"
            className="flex items-center gap-1 px-1.5 py-0.5 rounded border"
            style={{
              backgroundColor: 'var(--reel-well)',
              borderColor: 'var(--reel-border-subtle)',
            }}
            title={`Active Polyphony Voices: ${voiceDotCount}/8`}
          >
            <div className="flex items-center gap-0.5">
              {Array.from({ length: 8 }).map((_, idx) => {
                const lit = idx < voiceDotCount;
                const dotColor = idx % 2 === 0 ? accentA : accentB;
                return (
                  <span
                    key={idx}
                    className="w-1.5 h-1.5 rounded-full transition-all duration-100"
                    style={{
                      backgroundColor: lit
                        ? dotColor
                        : isLightMode
                        ? 'rgba(15, 28, 22, 0.16)'
                        : 'rgba(255,255,255,0.12)',
                      boxShadow: lit ? `0 0 5px ${dotColor}` : 'none',
                    }}
                  />
                );
              })}
            </div>
            <span
              className="text-[8.5px] font-mono tabular-nums ml-0.5"
              style={{ color: 'var(--reel-text-muted)' }}
            >
              {voiceDotCount}/8
            </span>
          </div>

          {/* Oversampling Selector */}
          <div
            className="flex items-center rounded border p-0.5 text-[8.5px] font-mono"
            style={{
              backgroundColor: 'var(--reel-well)',
              borderColor: 'var(--reel-border)',
            }}
          >
            {(['1x', '2x', '4x'] as AbleReelOversampling[]).map((os) => {
              const active = preset.oversampling === os;
              return (
                <button
                  key={os}
                  type="button"
                  onClick={() => updatePreset({ oversampling: os })}
                  className="px-1.5 py-0 rounded whitespace-nowrap cursor-pointer transition-colors"
                  style={
                    active
                      ? { backgroundColor: 'var(--reel-control)', color: accentA, fontWeight: 700 }
                      : { color: 'var(--reel-text-subtle)' }
                  }
                >
                  {os}
                </button>
              );
            })}
          </div>

          {/* A / B Compare */}
          <div
            className="flex items-center gap-0.5 rounded border p-0.5 text-[8.5px] font-mono"
            style={{
              backgroundColor: 'var(--reel-well)',
              borderColor: 'var(--reel-border)',
            }}
          >
            <button
              type="button"
              data-testid="ablereel-ab-a"
              onClick={() => switchAbSlot('A')}
              className="px-1.5 py-0 rounded cursor-pointer transition-colors"
              style={
                abSlot === 'A'
                  ? { backgroundColor: accentA, color: accentInk, fontWeight: 700 }
                  : { color: 'var(--reel-text-muted)' }
              }
            >
              A
            </button>
            <button
              type="button"
              data-testid="ablereel-ab-b"
              onClick={() => switchAbSlot('B')}
              className="px-1.5 py-0 rounded cursor-pointer transition-colors"
              style={
                abSlot === 'B'
                  ? { backgroundColor: accentB, color: accentInk, fontWeight: 700 }
                  : { color: 'var(--reel-text-muted)' }
              }
            >
              B
            </button>
            <button
              type="button"
              data-testid="ablereel-copy-ab"
              onClick={() => {
                if (abSlot === 'A') {
                  slotBRef.current = JSON.parse(JSON.stringify(preset));
                } else {
                  slotARef.current = JSON.parse(JSON.stringify(preset));
                }
                setImportNotice(abSlot === 'A' ? 'Copied Patch A → B' : 'Copied Patch B → A');
              }}
              className="px-1 py-0 rounded cursor-pointer flex items-center gap-0.5 hover:opacity-90"
              style={{ color: 'var(--reel-text-muted)' }}
              title="Copy current patch to other A/B slot"
            >
              <Copy className="w-2.5 h-2.5" />
              <span className="hidden xl:inline">{abSlot === 'A' ? 'A→B' : 'B→A'}</span>
            </button>
          </div>

          <span className="h-3.5 w-px hidden sm:inline-block shrink-0" style={{ backgroundColor: 'var(--reel-border)' }} aria-hidden="true" />

          {/* Switchable Master Oscilloscope / FFT / Vectorscope */}
          <div className="hidden sm:flex items-center gap-1">
            <div className="flex flex-col gap-0.5 text-[7px] font-mono">
              {(
                [
                  { id: 'oscilloscope', label: 'OSC' },
                  { id: 'fft', label: 'FFT' },
                  { id: 'vectorscope', label: 'VEC' },
                ] as Array<{ id: AbleReelMasterScopeMode; label: string }>
              ).map((m) => {
                const active = preset.scopeMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => updatePreset({ scopeMode: m.id })}
                    className="px-1 py-0 rounded cursor-pointer leading-tight transition-colors"
                    style={
                      active
                        ? {
                            backgroundColor: `color-mix(in srgb, ${accentA} 22%, transparent)`,
                            color: accentA,
                            fontWeight: 700,
                          }
                        : { color: 'var(--reel-text-subtle)' }
                    }
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
            <MasterScopeCanvas mode={preset.scopeMode} preset={preset} registerFrame={registerFrame} theme={canvasTheme} />
          </div>

          {/* Master Output Knob & Stereo Peak / LUFS Meter */}
          <div className="flex items-center gap-1">
            <AbleReelKnob
              label="MASTER"
              value={preset.masterLevel}
              min={0}
              max={100}
              step={1}
              defaultValue={82}
              size={24}
              accentColor={accentA}
              formatValue={(v) => `${Math.round(v)}%`}
              onChange={(v) => updatePreset({ masterLevel: v })}
              targetId="master_gain"
              modLinks={preset.modLinks}
              liveSourceValuesRef={liveSourceValuesRef}
              armedSource={armedSource}
              onAssignMod={handleAssignMod}
              onUpdateModLink={handleUpdateModLink}
              onRemoveModLink={handleRemoveModLink}
              registerModDotCallback={registerModDotCallback}
              testId="ablereel-master-knob"
            />
            <StereoLufsMeterCanvas registerFrame={registerFrame} theme={canvasTheme} />
          </div>

          <span className="h-3.5 w-px shrink-0" style={{ backgroundColor: 'var(--reel-border)' }} aria-hidden="true" />

          {/* Minimalistic Small DAW Theme Sync Toggle */}
          <button
            type="button"
            data-testid="ablereel-daw-theme-btn"
            aria-pressed={isDawSynced}
            onClick={() => updatePreset({ followDawTheme: !isDawSynced })}
            className="px-1.5 py-0.5 rounded-[5px] border text-[8.5px] font-mono flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-all"
            style={
              isDawSynced
                ? {
                    backgroundColor: `color-mix(in srgb, ${dawTokens.accent} 18%, transparent)`,
                    borderColor: `color-mix(in srgb, ${dawTokens.accent} 65%, transparent)`,
                    color: 'var(--reel-text)',
                  }
                : {
                    backgroundColor: 'var(--reel-control)',
                    borderColor: 'var(--reel-border)',
                    color: 'var(--reel-text-muted)',
                  }
            }
            title={
              isDawSynced
                ? 'Synced with Studio Appearance DAW theme (click to use default dark faceplate)'
                : 'Adapt AbleReel Pro colors to Studio Appearance DAW theme'
            }
          >
            <span
              className="w-2 h-2 rounded-full shrink-0 border border-black/25"
              style={{
                background: `linear-gradient(135deg, ${dawTokens.accent} 0%, ${dawTokens.accent2} 100%)`,
                boxShadow: isDawSynced ? `0 0 6px ${dawTokens.accent}` : 'none',
              }}
            />
            <span>Theme</span>
          </button>

          <button
            type="button"
            onClick={onOpenPianoRoll}
            className="px-2 py-1 rounded font-bold text-[9.5px] flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer hover:brightness-110 transition-all"
            style={{ backgroundColor: accentA, color: accentInk }}
          >
            <Music className="w-3 h-3" />
            <span>Piano Roll</span>
          </button>
        </div>
      </div>

      {/* ================================================================= */}
      {/* PATCH BROWSER, VOICE ARCHITECTURE & REELSYNTH BRIDGE              */}
      {/* ================================================================= */}
      <div
        className="relative flex flex-wrap items-center justify-between gap-2 px-3 py-1 border-b shrink-0 text-[9.5px]"
        style={{
          backgroundColor: 'var(--reel-subbar)',
          borderColor: 'var(--reel-border-subtle)',
        }}
      >
        {/* Searchable Preset Selector + Prev/Next + Init + Voice Mode */}
        <div className="flex items-center gap-1.5 min-w-0">
          <div
            className="flex items-center rounded border"
            style={{
              backgroundColor: 'var(--reel-well)',
              borderColor: 'var(--reel-border)',
            }}
          >
            <button
              type="button"
              data-testid="ablereel-prev-preset"
              onClick={() => stepPreset(-1)}
              className="px-1 py-0.5 cursor-pointer border-r hover:opacity-80"
              style={{ color: 'var(--reel-text-muted)', borderColor: 'var(--reel-border-subtle)' }}
              title="Previous Factory Patch"
            >
              <ChevronLeft className="w-3 h-3" />
            </button>

            <div className="relative">
              <button
                type="button"
                data-testid="ablereel-preset-browser-btn"
                onClick={() => setBrowserOpen((o) => !o)}
                className="px-2 py-0.5 font-medium flex items-center gap-2 min-w-[172px] justify-between cursor-pointer"
                style={{ color: 'var(--reel-text)' }}
              >
                <span className="truncate">{preset.name}</span>
                <span className="text-[8.5px] font-mono shrink-0" style={{ color: 'var(--reel-text-subtle)' }}>
                  {preset.category}
                </span>
              </button>

              {browserOpen && (
                <div
                  data-testid="ablereel-preset-dropdown"
                  className="absolute left-0 top-full mt-1 z-50 w-80 rounded-lg border backdrop-blur-xl shadow-2xl p-2 space-y-2"
                  style={{
                    backgroundColor: 'var(--reel-popover)',
                    borderColor: 'var(--reel-border)',
                    color: 'var(--reel-text)',
                  }}
                >
                  <div
                    className="flex items-center gap-1.5 px-2 py-1 rounded border"
                    style={{
                      backgroundColor: 'var(--reel-well)',
                      borderColor: 'var(--reel-border)',
                    }}
                  >
                    <Search className="w-3 h-3" style={{ color: 'var(--reel-text-subtle)' }} />
                    <input
                      type="text"
                      value={browserSearch}
                      onChange={(e) => setBrowserSearch(e.target.value)}
                      placeholder="Search patches or categories..."
                      className="w-full bg-transparent text-[10.5px] focus:outline-none"
                      style={{ color: 'var(--reel-text)' }}
                    />
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {(['All', 'Bass', 'Lead', 'Pad', 'Pluck', 'Keys', 'FX'] as const).map((cat) => {
                      const active = browserCategory === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setBrowserCategory(cat)}
                          className="px-2 py-0.5 rounded text-[9px] font-medium cursor-pointer"
                          style={
                            active
                              ? { backgroundColor: accentA, color: accentInk, fontWeight: 700 }
                              : { backgroundColor: 'var(--reel-control)', color: 'var(--reel-text-muted)' }
                          }
                        >
                          {cat}
                        </button>
                      );
                    })}
                  </div>
                  <div className="max-h-44 overflow-y-auto space-y-0.5">
                    {filteredFactoryPresets.map((fp) => {
                      const active = preset.id === fp.id;
                      return (
                        <button
                          key={fp.id}
                          type="button"
                          onClick={() => {
                            updatePreset({
                              ...createInitAbleReelPreset(fp),
                              activeTab: preset.activeTab,
                              customWavetables: preset.customWavetables,
                              followDawTheme: preset.followDawTheme,
                            });
                            setBrowserOpen(false);
                          }}
                          className="w-full text-left px-2 py-1.5 rounded flex items-center justify-between text-[10px] cursor-pointer transition-colors"
                          style={
                            active
                              ? {
                                  backgroundColor: `color-mix(in srgb, ${accentA} 20%, transparent)`,
                                  color: 'var(--reel-text)',
                                }
                              : { color: 'var(--reel-text-muted)' }
                          }
                        >
                          <span className="font-medium truncate">{fp.name}</span>
                          <span className="text-[9px] font-mono shrink-0" style={{ color: 'var(--reel-text-subtle)' }}>
                            {fp.category} · {fp.author}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              data-testid="ablereel-next-preset"
              onClick={() => stepPreset(1)}
              className="px-1 py-0.5 cursor-pointer border-l hover:opacity-80"
              style={{ color: 'var(--reel-text-muted)', borderColor: 'var(--reel-border-subtle)' }}
              title="Next Factory Patch"
            >
              <ChevronRight className="w-3 h-3" />
            </button>
          </div>

          <button
            type="button"
            data-testid="ablereel-init-patch"
            onClick={() =>
              updatePreset({
                ...createInitAbleReelPreset(),
                activeTab: preset.activeTab,
                customWavetables: preset.customWavetables,
                followDawTheme: preset.followDawTheme,
              })
            }
            className="px-1.5 py-0.5 rounded border flex items-center gap-1 cursor-pointer whitespace-nowrap hover:brightness-110"
            style={{
              backgroundColor: 'var(--reel-control)',
              borderColor: 'var(--reel-border)',
              color: 'var(--reel-text-muted)',
            }}
          >
            <RotateCcw className="w-2.5 h-2.5" />
            <span>Init</span>
          </button>

          {/* Compact Voice Architecture Selector */}
          <div
            className="hidden md:flex items-center rounded border p-0.5 text-[8.5px] font-mono"
            style={{
              backgroundColor: 'var(--reel-well)',
              borderColor: 'var(--reel-border-subtle)',
            }}
          >
            {(['Poly', 'Mono', 'Legato'] as AbleReelVoiceMode[]).map((vm) => {
              const active = (preset.voiceMode || 'Poly') === vm;
              return (
                <button
                  key={vm}
                  type="button"
                  onClick={() => updatePreset({ voiceMode: vm })}
                  className="px-1.5 py-0 rounded cursor-pointer transition-colors"
                  style={
                    active
                      ? { backgroundColor: 'var(--reel-control)', color: 'var(--reel-text)', fontWeight: 700 }
                      : { color: 'var(--reel-text-subtle)' }
                  }
                >
                  {vm}
                </button>
              );
            })}
          </div>

          {armedSource && (
            <button
              type="button"
              onClick={() => setArmedSource(null)}
              className="px-1.5 py-0.5 rounded border text-[8.5px] font-mono cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: `color-mix(in srgb, ${accentA} 18%, transparent)`,
                borderColor: `color-mix(in srgb, ${accentA} 55%, transparent)`,
                color: accentA,
              }}
            >
              Armed: {ABLE_REEL_MOD_SOURCE_MAP[armedSource].shortLabel} (click knob) ×
            </button>
          )}
          {importNotice && (
            <span className="text-[9px] font-mono whitespace-nowrap" style={{ color: accentMint }}>
              {importNotice}
            </span>
          )}
        </div>

        {/* ReelSynth Format Bridge Actions */}
        <div className="flex items-center gap-1 shrink-0">
          <input
            ref={singleImportRef}
            type="file"
            accept=".reelwt,.vitaltable,.fxp,.wav,.reelpreset"
            className="hidden"
            onChange={(e) => {
              void handleImportFiles(e.target.files, false);
              e.currentTarget.value = '';
            }}
          />
          <input
            ref={folderImportRef}
            type="file"
            multiple
            accept=".wav"
            className="hidden"
            onChange={(e) => {
              void handleImportFiles(e.target.files, true);
              e.currentTarget.value = '';
            }}
          />

          <button
            type="button"
            data-testid="ablereel-save-preset-btn"
            onClick={() => {
              const safe = preset.name.replace(/[^a-zA-Z0-9_-]+/g, '_');
              triggerDownloadBlob(`${safe}.reelpreset`, serializeReelPreset(preset), 'application/json');
              setImportNotice(`Saved ${safe}.reelpreset`);
            }}
            className="px-1.5 py-0.5 rounded border flex items-center gap-1 cursor-pointer whitespace-nowrap hover:brightness-110"
            style={{
              backgroundColor: 'var(--reel-control)',
              borderColor: 'var(--reel-border)',
              color: 'var(--reel-text)',
            }}
          >
            <Download className="w-2.5 h-2.5" style={{ color: accentA }} />
            <span>Save .reelpreset</span>
          </button>

          <button
            type="button"
            data-testid="ablereel-import-file-btn"
            onClick={() => singleImportRef.current?.click()}
            className="px-1.5 py-0.5 rounded border flex items-center gap-1 cursor-pointer whitespace-nowrap hover:brightness-110"
            style={{
              backgroundColor: 'var(--reel-control)',
              borderColor: 'var(--reel-border)',
              color: 'var(--reel-text)',
            }}
            title="Import .reelwt, .vitaltable, Serum .fxp, .reelpreset, or single-cycle .wav"
          >
            <Upload className="w-2.5 h-2.5" style={{ color: accentB }} />
            <span>Import Table/Patch</span>
          </button>

          <button
            type="button"
            onClick={() => folderImportRef.current?.click()}
            className="px-1.5 py-0.5 rounded border hidden md:flex items-center gap-1 cursor-pointer whitespace-nowrap hover:brightness-110"
            style={{
              backgroundColor: 'var(--reel-control)',
              borderColor: 'var(--reel-border)',
              color: 'var(--reel-text)',
            }}
            title="Import multi-file single-cycle .wav folder into 256-frame bank"
          >
            <FolderOpen className="w-2.5 h-2.5" style={{ color: accentWarm }} />
            <span>WAV Folder</span>
          </button>

          <div className="relative">
            <button
              type="button"
              data-testid="ablereel-export-bundle-btn"
              onClick={() => setExportMenuOpen((o) => !o)}
              className="px-1.5 py-0.5 rounded border font-medium flex items-center gap-1 cursor-pointer whitespace-nowrap hover:brightness-110"
              style={{
                backgroundColor: `color-mix(in srgb, ${accentB} 16%, transparent)`,
                borderColor: `color-mix(in srgb, ${accentB} 44%, transparent)`,
                color: 'var(--reel-text)',
              }}
            >
              <Sparkles className="w-2.5 h-2.5" style={{ color: accentB }} />
              <span>Export Bundle</span>
            </button>
            {exportMenuOpen && (
              <div
                className="absolute right-0 top-full mt-1 z-50 w-52 rounded-lg border backdrop-blur-xl shadow-2xl p-1 flex flex-col text-[10px]"
                style={{
                  backgroundColor: 'var(--reel-popover)',
                  borderColor: 'var(--reel-border)',
                  color: 'var(--reel-text)',
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    const safe = preset.name.replace(/[^a-zA-Z0-9_-]+/g, '_');
                    triggerDownloadBlob(
                      `${safe}.reelpack.json`,
                      buildReelPackBundleJson(preset, bankA, bankB),
                      'application/json'
                    );
                    setExportMenuOpen(false);
                    setImportNotice(`Exported ${safe}.reelpack.json`);
                  }}
                  className="text-left px-2 py-1.5 rounded hover:bg-white/[0.08] cursor-pointer"
                >
                  reelpack/ Bundle (.reelpack.json)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const safe = bankA.name.replace(/[^a-zA-Z0-9_-]+/g, '_');
                    triggerDownloadBlob(`${safe}.reelwt`, serializeReelWavetable(bankA), 'application/json');
                    setExportMenuOpen(false);
                    setImportNotice(`Exported ${safe}.reelwt`);
                  }}
                  className="text-left px-2 py-1.5 rounded hover:bg-white/[0.08] cursor-pointer"
                >
                  Osc A 256-Frame (.reelwt)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const safe = preset.name.replace(/[^a-zA-Z0-9_-]+/g, '_');
                    triggerDownloadBlob(`${safe}.ableton.json`, buildAbletonParamJson(preset), 'application/json');
                    setExportMenuOpen(false);
                    setImportNotice(`Exported Ableton param JSON`);
                  }}
                  className="text-left px-2 py-1.5 rounded hover:bg-white/[0.08] cursor-pointer"
                >
                  Ableton Param JSON
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const safe = preset.name.replace(/[^a-zA-Z0-9_-]+/g, '_');
                    triggerDownloadBlob(`${safe}.sfz`, buildSfzInstrumentExport(preset), 'text/plain');
                    setExportMenuOpen(false);
                    setImportNotice(`Exported ${safe}.sfz`);
                  }}
                  className="text-left px-2 py-1.5 rounded hover:bg-white/[0.08] cursor-pointer"
                >
                  SFZ Instrument (.sfz)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const safe = preset.name.replace(/[^a-zA-Z0-9_-]+/g, '_');
                    const bytes = buildPreviewMidiBytes(preset.name);
                    triggerDownloadBlob(`${safe}_preview.mid`, new Uint8Array(bytes).buffer, 'audio/midi');
                    setExportMenuOpen(false);
                    setImportNotice(`Exported ${safe}_preview.mid`);
                  }}
                  className="text-left px-2 py-1.5 rounded hover:bg-white/[0.08] cursor-pointer"
                >
                  Standard MIDI (.mid)
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ================================================================= */}
      {/* TAB 1: VOICE & SYNTH (COMPACT, ORGANIZED 12-COL SYNTH ARCHITECTURE) */}
      {/* ================================================================= */}
      {preset.activeTab === 'voice' && (
        <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5 min-h-0">
          {/* ROW 1: OSC A | OSC B | SVF FILTER + SUB/NOISE */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-stretch">
            {(['oscA', 'oscB'] as const).map((oscKey) => {
              const osc = preset[oscKey];
              const isA = oscKey === 'oscA';
              const oscColor = isA ? accentA : accentB;
              const bank = isA ? bankA : bankB;
              const prefix = isA ? 'oscA' : 'oscB';

              const cycleVisualMode = () => {
                const order: AbleReelVisualMode[] = ['3d', '2d', 'spectrum'];
                const next = order[(order.indexOf(osc.visualMode) + 1) % order.length];
                updateOsc(oscKey, { visualMode: next });
              };

              const stepBank = (delta: -1 | 1) => {
                const idx = allBanks.findIndex((b) => b.id === osc.wavetableId);
                const next = allBanks[(idx + delta + allBanks.length) % allBanks.length];
                if (next) updateOsc(oscKey, { wavetableId: next.id, wavetableName: next.name });
              };

              return (
                <div
                  key={oscKey}
                  data-testid={`ablereel-${oscKey}-card`}
                  className={`lg:col-span-4 h-full rounded-xl border backdrop-blur-md p-2.5 flex flex-col gap-2 transition-opacity ${
                    osc.enabled && !osc.mute ? '' : 'opacity-60'
                  }`}
                  style={{
                    backgroundColor: 'var(--reel-card)',
                    borderColor: 'var(--reel-border)',
                    boxShadow: isLightMode ? '0 1px 3px rgba(15,28,22,0.06)' : 'inset 0 1px 0 rgba(255,255,255,0.05)',
                  }}
                >
                  {/* Osc Header */}
                  <div
                    className="flex items-center justify-between gap-1.5 pb-1.5 border-b"
                    style={{ borderColor: 'var(--reel-border-subtle)' }}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => updateOsc(oscKey, { enabled: !osc.enabled })}
                        className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold cursor-pointer shrink-0 transition-colors"
                        style={{
                          backgroundColor: osc.enabled ? oscColor : 'var(--reel-control)',
                          color: osc.enabled ? accentInk : 'var(--reel-text-muted)',
                        }}
                      >
                        {isA ? 'OSC A' : 'OSC B'}
                      </button>

                      <div
                        className="flex items-center rounded border min-w-0"
                        style={{
                          backgroundColor: 'var(--reel-well)',
                          borderColor: 'var(--reel-border)',
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => stepBank(-1)}
                          className="px-0.5 py-0.5 cursor-pointer hover:opacity-80"
                          style={{ color: 'var(--reel-text-muted)' }}
                          title="Previous Wavetable"
                        >
                          <ChevronLeft className="w-2.5 h-2.5" />
                        </button>
                        <select
                          aria-label={`${isA ? 'Oscillator A' : 'Oscillator B'} Wavetable`}
                          value={osc.wavetableId}
                          onChange={(e) => {
                            const picked = allBanks.find((b) => b.id === e.target.value);
                            if (picked) updateOsc(oscKey, { wavetableId: picked.id, wavetableName: picked.name });
                          }}
                          className="bg-transparent px-1 py-0.5 text-[9.5px] font-medium focus:outline-none truncate max-w-[106px]"
                          style={{ color: 'var(--reel-text)' }}
                        >
                          {allBanks.map((b) => (
                            <option key={b.id} value={b.id} style={{ backgroundColor: 'var(--reel-option-bg)', color: 'var(--reel-text)' }}>
                              {b.name}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => stepBank(1)}
                          className="px-0.5 py-0.5 cursor-pointer hover:opacity-80"
                          style={{ color: 'var(--reel-text-muted)' }}
                          title="Next Wavetable"
                        >
                          <ChevronRight className="w-2.5 h-2.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        data-testid={`ablereel-${oscKey}-vis-badge`}
                        onClick={cycleVisualMode}
                        className="px-1.5 py-0.5 rounded border text-[8px] font-mono cursor-pointer whitespace-nowrap hover:brightness-110"
                        style={{
                          backgroundColor: 'var(--reel-control)',
                          borderColor: 'var(--reel-border)',
                          color: 'var(--reel-text)',
                        }}
                        title="Click to switch 3D Isometric Mesh / 2D Waveform / Harmonic Spectrum Bars"
                      >
                        {osc.visualMode === '3d'
                          ? '3D'
                          : osc.visualMode === '2d'
                          ? '2D'
                          : 'FFT'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updatePreset({
                            activeTab: 'wt_editor',
                            activeEditorBankId: bank.id,
                            activeEditorFrameIndex: osc.wtPos,
                          })
                        }
                        className="px-1.5 py-0.5 rounded border text-[8px] font-mono cursor-pointer hover:brightness-110"
                        style={{
                          backgroundColor: 'var(--reel-control)',
                          borderColor: 'var(--reel-border)',
                          color: 'var(--reel-text-muted)',
                        }}
                        title="Edit this wavetable in Wavetable Editor"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => updateOsc(oscKey, { solo: !osc.solo })}
                        className="w-4 h-4 rounded text-[8px] font-mono font-bold cursor-pointer"
                        style={
                          osc.solo
                            ? { backgroundColor: oscColor, color: accentInk }
                            : { backgroundColor: 'var(--reel-control)', color: 'var(--reel-text-muted)' }
                        }
                      >
                        S
                      </button>
                      <button
                        type="button"
                        onClick={() => updateOsc(oscKey, { mute: !osc.mute })}
                        className="w-4 h-4 rounded text-[8px] font-mono font-bold cursor-pointer"
                        style={
                          osc.mute
                            ? { backgroundColor: '#ef4444', color: '#ffffff' }
                            : { backgroundColor: 'var(--reel-control)', color: 'var(--reel-text-muted)' }
                        }
                      >
                        M
                      </button>
                    </div>
                  </div>

                  {/* 3-Mode 256-Frame Wavetable Canvas + Frame Scrubber */}
                  <WavetableCanvas
                    osc={osc}
                    otherOscSamples={isA ? oscBSamplesForFm : oscASamplesForFm}
                    bank={bank}
                    accentColor={oscColor}
                    modLinks={preset.modLinks}
                    registerFrame={registerFrame}
                    onScrubWtPos={(pos) => updateOsc(oscKey, { wtPos: pos })}
                    testId={`ablereel-${oscKey}-canvas`}
                    theme={canvasTheme}
                  />

                  <div className="flex items-center gap-1.5 text-[8.5px] font-mono px-0.5">
                    <span className="shrink-0" style={{ color: 'var(--reel-text-subtle)' }}>WT</span>
                    <input
                      type="range"
                      min={0}
                      max={255}
                      value={osc.wtPos}
                      onChange={(e) => updateOsc(oscKey, { wtPos: Number(e.target.value) })}
                      className="flex-1 h-1 cursor-pointer"
                      style={{ accentColor: oscColor }}
                    />
                    <span className="tabular-nums w-6 text-right" style={{ color: 'var(--reel-text)' }}>{osc.wtPos}</span>
                  </div>

                  {/* Sleek Pitch + Unison + Spectral Warp Bar */}
                  <div className="grid grid-cols-4 gap-1 text-[8.5px] font-mono">
                    <div
                      className="flex items-center justify-between border rounded px-1 py-0.5"
                      style={{ backgroundColor: 'var(--reel-well)', borderColor: 'var(--reel-border-subtle)' }}
                    >
                      <span style={{ color: 'var(--reel-text-subtle)' }}>OCT</span>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => updateOsc(oscKey, { octave: Math.max(-4, osc.octave - 1) })}
                          className="px-0.5 cursor-pointer hover:opacity-75"
                          style={{ color: 'var(--reel-text-muted)' }}
                        >
                          -
                        </button>
                        <span className="font-semibold tabular-nums w-4 text-center" style={{ color: 'var(--reel-text)' }}>
                          {osc.octave > 0 ? `+${osc.octave}` : osc.octave}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateOsc(oscKey, { octave: Math.min(4, osc.octave + 1) })}
                          className="px-0.5 cursor-pointer hover:opacity-75"
                          style={{ color: 'var(--reel-text-muted)' }}
                        >
                          +
                        </button>
                      </div>
                    </div>
                    <div
                      className="flex items-center justify-between border rounded px-1 py-0.5"
                      style={{ backgroundColor: 'var(--reel-well)', borderColor: 'var(--reel-border-subtle)' }}
                    >
                      <span style={{ color: 'var(--reel-text-subtle)' }}>SEMI</span>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => updateOsc(oscKey, { semitones: Math.max(-12, osc.semitones - 1) })}
                          className="px-0.5 cursor-pointer hover:opacity-75"
                          style={{ color: 'var(--reel-text-muted)' }}
                        >
                          -
                        </button>
                        <span className="font-semibold tabular-nums w-5 text-center" style={{ color: 'var(--reel-text)' }}>
                          {osc.semitones > 0 ? `+${osc.semitones}` : osc.semitones}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateOsc(oscKey, { semitones: Math.min(12, osc.semitones + 1) })}
                          className="px-0.5 cursor-pointer hover:opacity-75"
                          style={{ color: 'var(--reel-text-muted)' }}
                        >
                          +
                        </button>
                      </div>
                    </div>
                    <div
                      className="flex items-center justify-between border rounded px-1 py-0.5"
                      style={{ backgroundColor: 'var(--reel-well)', borderColor: 'var(--reel-border-subtle)' }}
                    >
                      <span style={{ color: 'var(--reel-text-subtle)' }}>UNI</span>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => updateOsc(oscKey, { unisonVoices: Math.max(1, osc.unisonVoices - 1) })}
                          className="px-0.5 cursor-pointer hover:opacity-75"
                          style={{ color: 'var(--reel-text-muted)' }}
                        >
                          -
                        </button>
                        <span className="font-bold tabular-nums w-4 text-center" style={{ color: oscColor }}>
                          {osc.unisonVoices}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateOsc(oscKey, { unisonVoices: Math.min(16, osc.unisonVoices + 1) })}
                          className="px-0.5 cursor-pointer hover:opacity-75"
                          style={{ color: 'var(--reel-text-muted)' }}
                        >
                          +
                        </button>
                      </div>
                    </div>
                    <select
                      aria-label={`${oscKey} Warp Mode`}
                      value={osc.warpMode}
                      onChange={(e) => updateOsc(oscKey, { warpMode: e.target.value as AbleReelWarpMode })}
                      className="border rounded px-1 py-0.5 focus:outline-none truncate"
                      style={{
                        backgroundColor: 'var(--reel-well)',
                        borderColor: 'var(--reel-border-subtle)',
                        color: 'var(--reel-text)',
                      }}
                    >
                      {ABLE_REEL_WARP_MODES.map((wm) => (
                        <option key={wm} value={wm} style={{ backgroundColor: 'var(--reel-option-bg)', color: 'var(--reel-text)' }}>
                          {wm}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Recessed Modulated Knobs Bay (5 + 4) */}
                  <div
                    className="rounded-lg border px-1.5 py-1.5 space-y-1 mt-auto"
                    style={{
                      backgroundColor: 'var(--reel-well)',
                      borderColor: 'var(--reel-border-subtle)',
                    }}
                  >
                    <div className="grid grid-cols-5 gap-0.5">
                      <AbleReelKnob
                        label="WT POS"
                        value={osc.wtPos}
                        min={0}
                        max={255}
                        step={1}
                        defaultValue={isA ? 96 : 128}
                        size={23}
                        accentColor={oscColor}
                        formatValue={(v) => `${Math.round(v)}`}
                        onChange={(v) => updateOsc(oscKey, { wtPos: v })}
                        targetId={`${prefix}_wtPos` as AbleReelModTargetId}
                        modLinks={preset.modLinks}
                        liveSourceValuesRef={liveSourceValuesRef}
                        armedSource={armedSource}
                        onAssignMod={handleAssignMod}
                        onUpdateModLink={handleUpdateModLink}
                        onRemoveModLink={handleRemoveModLink}
                        registerModDotCallback={registerModDotCallback}
                        testId={`ablereel-${oscKey}-wtpos`}
                      />
                      <AbleReelKnob
                        label="WARP"
                        value={osc.warpAmount}
                        min={0}
                        max={100}
                        step={1}
                        defaultValue={22}
                        size={23}
                        accentColor={accentB}
                        formatValue={(v) => `${Math.round(v)}%`}
                        onChange={(v) => updateOsc(oscKey, { warpAmount: v })}
                        targetId={`${prefix}_warp` as AbleReelModTargetId}
                        modLinks={preset.modLinks}
                        liveSourceValuesRef={liveSourceValuesRef}
                        armedSource={armedSource}
                        onAssignMod={handleAssignMod}
                        onUpdateModLink={handleUpdateModLink}
                        onRemoveModLink={handleRemoveModLink}
                        registerModDotCallback={registerModDotCallback}
                        testId={`ablereel-${oscKey}-warp`}
                      />
                      <AbleReelKnob
                        label="DETUNE"
                        value={osc.detuneSpread}
                        min={0}
                        max={100}
                        step={1}
                        defaultValue={26}
                        size={23}
                        accentColor={accentCyan}
                        formatValue={(v) => `${Math.round(v)}%`}
                        onChange={(v) => updateOsc(oscKey, { detuneSpread: v })}
                        targetId={`${prefix}_detune` as AbleReelModTargetId}
                        modLinks={preset.modLinks}
                        liveSourceValuesRef={liveSourceValuesRef}
                        armedSource={armedSource}
                        onAssignMod={handleAssignMod}
                        onUpdateModLink={handleUpdateModLink}
                        onRemoveModLink={handleRemoveModLink}
                        registerModDotCallback={registerModDotCallback}
                      />
                      <AbleReelKnob
                        label="WIDTH"
                        value={osc.stereoWidth}
                        min={0}
                        max={100}
                        step={1}
                        defaultValue={74}
                        size={23}
                        accentColor={accentMint}
                        formatValue={(v) => `${Math.round(v)}%`}
                        onChange={(v) => updateOsc(oscKey, { stereoWidth: v })}
                        targetId={`${prefix}_spread` as AbleReelModTargetId}
                        modLinks={preset.modLinks}
                        liveSourceValuesRef={liveSourceValuesRef}
                        armedSource={armedSource}
                        onAssignMod={handleAssignMod}
                        onUpdateModLink={handleUpdateModLink}
                        onRemoveModLink={handleRemoveModLink}
                        registerModDotCallback={registerModDotCallback}
                      />
                      <AbleReelKnob
                        label="LEVEL"
                        value={osc.level}
                        min={0}
                        max={100}
                        step={1}
                        defaultValue={isA ? 82 : 64}
                        size={23}
                        accentColor={accentWarm}
                        formatValue={(v) => `${Math.round(v)}%`}
                        onChange={(v) => updateOsc(oscKey, { level: v })}
                        targetId={`${prefix}_level` as AbleReelModTargetId}
                        modLinks={preset.modLinks}
                        liveSourceValuesRef={liveSourceValuesRef}
                        armedSource={armedSource}
                        onAssignMod={handleAssignMod}
                        onUpdateModLink={handleUpdateModLink}
                        onRemoveModLink={handleRemoveModLink}
                        registerModDotCallback={registerModDotCallback}
                      />
                    </div>
                    <div
                      className="grid grid-cols-4 gap-0.5 border-t pt-1"
                      style={{ borderColor: 'var(--reel-border-subtle)' }}
                    >
                      <AbleReelKnob
                        label="FINE"
                        value={osc.fineCents}
                        min={-100}
                        max={100}
                        step={1}
                        defaultValue={0}
                        size={21}
                        accentColor={oscColor}
                        formatValue={(v) => `${v > 0 ? `+${Math.round(v)}` : Math.round(v)}ct`}
                        onChange={(v) => updateOsc(oscKey, { fineCents: v })}
                        targetId={`${prefix}_fine` as AbleReelModTargetId}
                        modLinks={preset.modLinks}
                        liveSourceValuesRef={liveSourceValuesRef}
                        armedSource={armedSource}
                        onAssignMod={handleAssignMod}
                        onUpdateModLink={handleUpdateModLink}
                        onRemoveModLink={handleRemoveModLink}
                        registerModDotCallback={registerModDotCallback}
                      />
                      <AbleReelKnob
                        label="PHASE"
                        value={osc.phase}
                        min={0}
                        max={360}
                        step={1}
                        defaultValue={0}
                        size={21}
                        accentColor={oscColor}
                        formatValue={(v) => `${Math.round(v)}°`}
                        onChange={(v) => updateOsc(oscKey, { phase: v })}
                        targetId={`${prefix}_phase` as AbleReelModTargetId}
                        modLinks={preset.modLinks}
                        liveSourceValuesRef={liveSourceValuesRef}
                        armedSource={armedSource}
                        onAssignMod={handleAssignMod}
                        onUpdateModLink={handleUpdateModLink}
                        onRemoveModLink={handleRemoveModLink}
                        registerModDotCallback={registerModDotCallback}
                      />
                      <AbleReelKnob
                        label="PH RND"
                        value={osc.phaseRandom}
                        min={0}
                        max={100}
                        step={1}
                        defaultValue={42}
                        size={21}
                        accentColor={isLightMode ? dawTokens.textMuted : '#9cb0c4'}
                        formatValue={(v) => `${Math.round(v)}%`}
                        onChange={(v) => updateOsc(oscKey, { phaseRandom: v })}
                      />
                      <AbleReelKnob
                        label="PAN"
                        value={osc.pan}
                        min={-1}
                        max={1}
                        step={0.01}
                        defaultValue={0}
                        size={21}
                        accentColor={accentWarm}
                        formatValue={(v) =>
                          Math.abs(v) < 0.03 ? 'C' : v < 0 ? `L${Math.round(-v * 100)}` : `R${Math.round(v * 100)}`
                        }
                        onChange={(v) => updateOsc(oscKey, { pan: v })}
                        targetId={`${prefix}_pan` as AbleReelModTargetId}
                        modLinks={preset.modLinks}
                        liveSourceValuesRef={liveSourceValuesRef}
                        armedSource={armedSource}
                        onAssignMod={handleAssignMod}
                        onUpdateModLink={handleUpdateModLink}
                        onRemoveModLink={handleRemoveModLink}
                        registerModDotCallback={registerModDotCallback}
                      />
                    </div>
                  </div>
                </div>
              );
            })}

            {/* SUB / TEXTURED NOISE + SVF FILTER STACKED ON RIGHT 4 COLS */}
            <div className="lg:col-span-4 flex flex-col gap-2.5 h-full">
              {/* Interactive SVF Filter + Live Spectrum */}
              <div
                data-testid="ablereel-svf-card"
                className="rounded-xl border backdrop-blur-md p-2.5 flex flex-col gap-2 flex-1"
                style={{
                  backgroundColor: 'var(--reel-card)',
                  borderColor: 'var(--reel-border)',
                  boxShadow: isLightMode ? '0 1px 3px rgba(15,28,22,0.06)' : 'inset 0 1px 0 rgba(255,255,255,0.05)',
                }}
              >
                <div
                  className="flex items-center justify-between gap-1.5 pb-1.5 border-b"
                  style={{ borderColor: 'var(--reel-border-subtle)' }}
                >
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => updatePreset({ filter: { ...preset.filter, enabled: !preset.filter.enabled } })}
                      className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold cursor-pointer transition-colors"
                      style={
                        preset.filter.enabled
                          ? { backgroundColor: accentA, color: accentInk }
                          : { backgroundColor: 'var(--reel-control)', color: 'var(--reel-text-muted)' }
                      }
                    >
                      SVF FILTER
                    </button>
                    <select
                      aria-label="SVF Filter Mode"
                      value={preset.filter.mode}
                      onChange={(e) =>
                        updatePreset({ filter: { ...preset.filter, mode: e.target.value as AbleReelFilterMode } })
                      }
                      className="border rounded px-1 py-0.5 text-[9.5px] font-mono focus:outline-none"
                      style={{
                        backgroundColor: 'var(--reel-well)',
                        borderColor: 'var(--reel-border)',
                        color: 'var(--reel-text)',
                      }}
                    >
                      {ABLE_REEL_FILTER_MODES.map((m) => (
                        <option key={m} value={m} style={{ backgroundColor: 'var(--reel-option-bg)', color: 'var(--reel-text)' }}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Routing Toggles */}
                  <div className="flex items-center gap-0.5 text-[8px] font-mono">
                    {(
                      [
                        { key: 'routeOscA', label: 'A' },
                        { key: 'routeOscB', label: 'B' },
                        { key: 'routeSubNoise', label: 'S/N' },
                      ] as const
                    ).map((rt) => {
                      const active = preset.filter[rt.key];
                      return (
                        <button
                          key={rt.key}
                          type="button"
                          onClick={() =>
                            updatePreset({ filter: { ...preset.filter, [rt.key]: !preset.filter[rt.key] } })
                          }
                          className="px-1.5 py-0.5 rounded border cursor-pointer transition-colors"
                          style={
                            active
                              ? {
                                  backgroundColor: `color-mix(in srgb, ${accentA} 20%, transparent)`,
                                  borderColor: `color-mix(in srgb, ${accentA} 52%, transparent)`,
                                  color: accentA,
                                  fontWeight: 700,
                                }
                              : {
                                  backgroundColor: 'var(--reel-well)',
                                  borderColor: 'var(--reel-border-subtle)',
                                  color: 'var(--reel-text-subtle)',
                                }
                          }
                        >
                          {rt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <SvfFilterCanvas
                  filter={preset.filter}
                  modLinks={preset.modLinks}
                  registerFrame={registerFrame}
                  onDragNode={(cutoffHz, resonance) =>
                    updatePreset({ filter: { ...preset.filter, cutoffHz, resonance } })
                  }
                  theme={canvasTheme}
                />

                <div
                  className="grid grid-cols-6 gap-0.5 rounded-lg border px-1 py-1.5"
                  style={{
                    backgroundColor: 'var(--reel-well)',
                    borderColor: 'var(--reel-border-subtle)',
                  }}
                >
                  <AbleReelKnob
                    label="CUTOFF"
                    value={preset.filter.cutoffHz}
                    min={20}
                    max={20000}
                    step={5}
                    defaultValue={3200}
                    size={22}
                    accentColor={accentA}
                    formatValue={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}Hz`)}
                    onChange={(v) => updatePreset({ filter: { ...preset.filter, cutoffHz: v } })}
                    targetId="filter_cutoff"
                    modLinks={preset.modLinks}
                    liveSourceValuesRef={liveSourceValuesRef}
                    armedSource={armedSource}
                    onAssignMod={handleAssignMod}
                    onUpdateModLink={handleUpdateModLink}
                    onRemoveModLink={handleRemoveModLink}
                    registerModDotCallback={registerModDotCallback}
                    testId="ablereel-filter-cutoff"
                  />
                  <AbleReelKnob
                    label="RES"
                    value={preset.filter.resonance}
                    min={0}
                    max={100}
                    step={1}
                    defaultValue={34}
                    size={22}
                    accentColor={accentB}
                    formatValue={(v) => `${Math.round(v)}%`}
                    onChange={(v) => updatePreset({ filter: { ...preset.filter, resonance: v } })}
                    targetId="filter_res"
                    modLinks={preset.modLinks}
                    liveSourceValuesRef={liveSourceValuesRef}
                    armedSource={armedSource}
                    onAssignMod={handleAssignMod}
                    onUpdateModLink={handleUpdateModLink}
                    onRemoveModLink={handleRemoveModLink}
                    registerModDotCallback={registerModDotCallback}
                  />
                  <AbleReelKnob
                    label="DRIVE"
                    value={preset.filter.drive}
                    min={0}
                    max={100}
                    step={1}
                    defaultValue={18}
                    size={22}
                    accentColor={accentWarm}
                    formatValue={(v) => `${Math.round(v)}%`}
                    onChange={(v) => updatePreset({ filter: { ...preset.filter, drive: v } })}
                    targetId="filter_drive"
                    modLinks={preset.modLinks}
                    liveSourceValuesRef={liveSourceValuesRef}
                    armedSource={armedSource}
                    onAssignMod={handleAssignMod}
                    onUpdateModLink={handleUpdateModLink}
                    onRemoveModLink={handleRemoveModLink}
                    registerModDotCallback={registerModDotCallback}
                  />
                  <AbleReelKnob
                    label="MORPH"
                    value={preset.filter.morph}
                    min={0}
                    max={100}
                    step={1}
                    defaultValue={14}
                    size={22}
                    accentColor={accentCyan}
                    formatValue={(v) => `${Math.round(v)}%`}
                    onChange={(v) => updatePreset({ filter: { ...preset.filter, morph: v } })}
                    targetId="filter_morph"
                    modLinks={preset.modLinks}
                    liveSourceValuesRef={liveSourceValuesRef}
                    armedSource={armedSource}
                    onAssignMod={handleAssignMod}
                    onUpdateModLink={handleUpdateModLink}
                    onRemoveModLink={handleRemoveModLink}
                    registerModDotCallback={registerModDotCallback}
                  />
                  <AbleReelKnob
                    label="KEYTRK"
                    value={preset.filter.keyTrackPct}
                    min={0}
                    max={100}
                    step={1}
                    defaultValue={45}
                    size={22}
                    accentColor={accentMint}
                    formatValue={(v) => `${Math.round(v)}%`}
                    onChange={(v) => updatePreset({ filter: { ...preset.filter, keyTrackPct: v } })}
                  />
                  <AbleReelKnob
                    label="PAN"
                    value={preset.filter.pan}
                    min={-1}
                    max={1}
                    step={0.01}
                    defaultValue={0}
                    size={22}
                    accentColor={isLightMode ? dawTokens.textMuted : '#9cb0c4'}
                    formatValue={(v) =>
                      Math.abs(v) < 0.03 ? 'C' : v < 0 ? `L${Math.round(-v * 100)}` : `R${Math.round(v * 100)}`
                    }
                    onChange={(v) => updatePreset({ filter: { ...preset.filter, pan: v } })}
                    targetId="filter_pan"
                    modLinks={preset.modLinks}
                    liveSourceValuesRef={liveSourceValuesRef}
                    armedSource={armedSource}
                    onAssignMod={handleAssignMod}
                    onUpdateModLink={handleUpdateModLink}
                    onRemoveModLink={handleRemoveModLink}
                    registerModDotCallback={registerModDotCallback}
                  />
                </div>
              </div>

              {/* Sub & Textured Noise Generator */}
              <div
                data-testid="ablereel-sub-card"
                className="rounded-xl border backdrop-blur-md p-2.5 flex flex-col gap-1.5"
                style={{
                  backgroundColor: 'var(--reel-card)',
                  borderColor: 'var(--reel-border)',
                  boxShadow: isLightMode ? '0 1px 3px rgba(15,28,22,0.06)' : 'inset 0 1px 0 rgba(255,255,255,0.05)',
                }}
              >
                <div
                  className="flex items-center justify-between gap-1 text-[8.5px] font-mono pb-1.5 border-b"
                  style={{ borderColor: 'var(--reel-border-subtle)' }}
                >
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        updatePreset({ subNoise: { ...preset.subNoise, enabled: !preset.subNoise.enabled } })
                      }
                      className="px-1.5 py-0.5 rounded font-bold cursor-pointer transition-colors"
                      style={
                        preset.subNoise.enabled
                          ? { backgroundColor: accentWarm, color: '#0b0e12' }
                          : { backgroundColor: 'var(--reel-control)', color: 'var(--reel-text-muted)' }
                      }
                    >
                      SUB / NOISE
                    </button>
                    <select
                      aria-label="Sub Octave"
                      value={preset.subNoise.subOctave}
                      onChange={(e) =>
                        updatePreset({
                          subNoise: { ...preset.subNoise, subOctave: Number(e.target.value) as -2 | -1 | 0 },
                        })
                      }
                      className="border rounded px-1 py-0.5"
                      style={{
                        backgroundColor: 'var(--reel-well)',
                        borderColor: 'var(--reel-border-subtle)',
                        color: 'var(--reel-text)',
                      }}
                    >
                      <option value={-2} style={{ backgroundColor: 'var(--reel-option-bg)', color: 'var(--reel-text)' }}>-2 Oct</option>
                      <option value={-1} style={{ backgroundColor: 'var(--reel-option-bg)', color: 'var(--reel-text)' }}>-1 Oct</option>
                      <option value={0} style={{ backgroundColor: 'var(--reel-option-bg)', color: 'var(--reel-text)' }}>0 Oct</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-1">
                    <select
                      aria-label="Sub Waveform"
                      value={preset.subNoise.subWaveform}
                      onChange={(e) =>
                        updatePreset({
                          subNoise: { ...preset.subNoise, subWaveform: e.target.value as AbleReelSubWaveform },
                        })
                      }
                      className="border rounded px-1 py-0.5"
                      style={{
                        backgroundColor: 'var(--reel-well)',
                        borderColor: 'var(--reel-border-subtle)',
                        color: 'var(--reel-text)',
                      }}
                    >
                      {(['Sine', 'Triangle', 'Saw', 'Square'] as AbleReelSubWaveform[]).map((w) => (
                        <option key={w} value={w} style={{ backgroundColor: 'var(--reel-option-bg)', color: 'var(--reel-text)' }}>
                          {w}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Noise Texture"
                      value={preset.subNoise.noiseType}
                      onChange={(e) =>
                        updatePreset({
                          subNoise: { ...preset.subNoise, noiseType: e.target.value as AbleReelNoiseType },
                        })
                      }
                      className="border rounded px-1 py-0.5"
                      style={{
                        backgroundColor: 'var(--reel-well)',
                        borderColor: 'var(--reel-border-subtle)',
                        color: 'var(--reel-text)',
                      }}
                    >
                      {(['White', 'Pink', 'Tape Hiss', 'Vinyl Crackle', 'Metallic'] as AbleReelNoiseType[]).map((nt) => (
                        <option key={nt} value={nt} style={{ backgroundColor: 'var(--reel-option-bg)', color: 'var(--reel-text)' }}>
                          {nt}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        updatePreset({ subNoise: { ...preset.subNoise, directOut: !preset.subNoise.directOut } })
                      }
                      className="px-1 py-0.5 rounded border cursor-pointer transition-colors"
                      style={
                        preset.subNoise.directOut
                          ? {
                              backgroundColor: `color-mix(in srgb, ${accentWarm} 20%, transparent)`,
                              borderColor: `color-mix(in srgb, ${accentWarm} 55%, transparent)`,
                              color: accentWarm,
                              fontWeight: 700,
                            }
                          : {
                              backgroundColor: 'var(--reel-well)',
                              borderColor: 'var(--reel-border-subtle)',
                              color: 'var(--reel-text-subtle)',
                            }
                      }
                      title="Direct Out (bypass filter)"
                    >
                      DIR
                    </button>
                  </div>
                </div>

                <SubNoisePreviewCanvas subNoise={preset.subNoise} registerFrame={registerFrame} theme={canvasTheme} />

                <div
                  className="grid grid-cols-4 gap-0.5 rounded-lg border px-1 py-1"
                  style={{
                    backgroundColor: 'var(--reel-well)',
                    borderColor: 'var(--reel-border-subtle)',
                  }}
                >
                  <AbleReelKnob
                    label="BLEND"
                    value={preset.subNoise.subBlend}
                    min={0}
                    max={100}
                    step={1}
                    defaultValue={24}
                    size={21}
                    accentColor={accentWarm}
                    formatValue={(v) => `${Math.round(v)}%`}
                    onChange={(v) => updatePreset({ subNoise: { ...preset.subNoise, subBlend: v } })}
                  />
                  <AbleReelKnob
                    label="TONE"
                    value={preset.subNoise.tone}
                    min={0}
                    max={100}
                    step={1}
                    defaultValue={62}
                    size={21}
                    accentColor={accentWarm}
                    formatValue={(v) => `${Math.round(v)}%`}
                    onChange={(v) => updatePreset({ subNoise: { ...preset.subNoise, tone: v } })}
                    targetId="sub_tone"
                    modLinks={preset.modLinks}
                    liveSourceValuesRef={liveSourceValuesRef}
                    armedSource={armedSource}
                    onAssignMod={handleAssignMod}
                    onUpdateModLink={handleUpdateModLink}
                    onRemoveModLink={handleRemoveModLink}
                    registerModDotCallback={registerModDotCallback}
                  />
                  <AbleReelKnob
                    label="PAN"
                    value={preset.subNoise.pan}
                    min={-1}
                    max={1}
                    step={0.01}
                    defaultValue={0}
                    size={21}
                    accentColor={isLightMode ? dawTokens.textMuted : '#9cb0c4'}
                    formatValue={(v) =>
                      Math.abs(v) < 0.03 ? 'C' : v < 0 ? `L${Math.round(-v * 100)}` : `R${Math.round(v * 100)}`
                    }
                    onChange={(v) => updatePreset({ subNoise: { ...preset.subNoise, pan: v } })}
                    targetId="sub_pan"
                    modLinks={preset.modLinks}
                    liveSourceValuesRef={liveSourceValuesRef}
                    armedSource={armedSource}
                    onAssignMod={handleAssignMod}
                    onUpdateModLink={handleUpdateModLink}
                    onRemoveModLink={handleRemoveModLink}
                    registerModDotCallback={registerModDotCallback}
                  />
                  <AbleReelKnob
                    label="LEVEL"
                    value={preset.subNoise.level}
                    min={0}
                    max={100}
                    step={1}
                    defaultValue={48}
                    size={21}
                    accentColor={accentWarm}
                    formatValue={(v) => `${Math.round(v)}%`}
                    onChange={(v) => updatePreset({ subNoise: { ...preset.subNoise, level: v } })}
                    targetId="sub_level"
                    modLinks={preset.modLinks}
                    liveSourceValuesRef={liveSourceValuesRef}
                    armedSource={armedSource}
                    onAssignMod={handleAssignMod}
                    onUpdateModLink={handleUpdateModLink}
                    onRemoveModLink={handleRemoveModLink}
                    registerModDotCallback={registerModDotCallback}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* SLIM MODULATION SPINE (DRAGGABLE CHIPS + MATRIX SHORTCUT) */}
          <div
            className="rounded-lg border px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-1.5"
            style={{
              backgroundColor: 'var(--reel-subbar)',
              borderColor: 'var(--reel-border)',
            }}
          >
            <div className="flex flex-wrap items-center gap-1">
              <span
                className="text-[8.5px] font-mono font-semibold mr-1 whitespace-nowrap tracking-[0.04em]"
                style={{ color: 'var(--reel-text-subtle)' }}
              >
                MOD SOURCES
              </span>
              {ABLE_REEL_MOD_SOURCES.map((s, idx) => (
                <React.Fragment key={s.id}>
                  {(idx === 3 || idx === 7 || idx === 9 || idx === 13) && (
                    <span
                      className="h-3 w-px mx-0.5"
                      style={{ backgroundColor: 'var(--reel-border)' }}
                      aria-hidden="true"
                    />
                  )}
                  {renderModChip(s.id)}
                </React.Fragment>
              ))}
            </div>
            <button
              type="button"
              onClick={() => updatePreset({ activeTab: 'mod_matrix' })}
              className="px-2 py-0.5 rounded border text-[8.5px] font-mono cursor-pointer whitespace-nowrap hover:brightness-110"
              style={{
                backgroundColor: 'var(--reel-control)',
                borderColor: 'var(--reel-border)',
                color: 'var(--reel-text-muted)',
              }}
            >
              {preset.modLinks.filter((l) => !l.bypassed).length} Links · Matrix →
            </button>
          </div>

          {/* ROW 2: BEZIER ADSR ENVELOPES (ENV 1-3) | MULTI-NODE LFO (LFO 1-4) | RANDOMIZER (RND 1-2) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-stretch">
            {/* 3 Interactive Bezier ADSR Envelopes */}
            <div
              className="lg:col-span-5 h-full rounded-xl border backdrop-blur-md p-2.5 flex flex-col gap-2"
              style={{
                backgroundColor: 'var(--reel-card)',
                borderColor: 'var(--reel-border)',
                boxShadow: isLightMode ? '0 1px 3px rgba(15,28,22,0.06)' : 'inset 0 1px 0 rgba(255,255,255,0.05)',
              }}
            >
              <div
                className="flex items-center justify-between gap-1 pb-1.5 border-b"
                style={{ borderColor: 'var(--reel-border-subtle)' }}
              >
                <div className="flex items-center gap-1">
                  {([0, 1, 2] as const).map((i) => {
                    const active = preset.selectedEnvIndex === i;
                    return (
                      <button
                        key={i}
                        type="button"
                        onClick={() => updatePreset({ selectedEnvIndex: i })}
                        className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold cursor-pointer transition-colors"
                        style={
                          active
                            ? { backgroundColor: accentA, color: accentInk }
                            : { backgroundColor: 'var(--reel-control)', color: 'var(--reel-text-muted)' }
                        }
                      >
                        ENV {i + 1}
                      </button>
                    );
                  })}
                  {renderModChip(activeEnv.id)}
                </div>

                <label className="flex items-center gap-1 text-[8.5px] font-mono" style={{ color: 'var(--reel-text-muted)' }}>
                  <span>Grid</span>
                  <select
                    aria-label="Envelope Time Grid Zoom"
                    value={activeEnv.zoomSpanSec}
                    onChange={(e) => {
                      const next = preset.envelopes.map((ev, idx) =>
                        idx === preset.selectedEnvIndex ? { ...ev, zoomSpanSec: Number(e.target.value) } : ev
                      ) as AbleReelPreset['envelopes'];
                      updatePreset({ envelopes: next });
                    }}
                    className="border rounded px-1 py-0.5"
                    style={{
                      backgroundColor: 'var(--reel-well)',
                      borderColor: 'var(--reel-border)',
                      color: 'var(--reel-text)',
                    }}
                  >
                    <option value={0.5} style={{ backgroundColor: 'var(--reel-option-bg)', color: 'var(--reel-text)' }}>0.5s</option>
                    <option value={2.0} style={{ backgroundColor: 'var(--reel-option-bg)', color: 'var(--reel-text)' }}>2.0s</option>
                    <option value={5.0} style={{ backgroundColor: 'var(--reel-option-bg)', color: 'var(--reel-text)' }}>5.0s</option>
                    <option value={12.0} style={{ backgroundColor: 'var(--reel-option-bg)', color: 'var(--reel-text)' }}>12s</option>
                    <option value={32.0} style={{ backgroundColor: 'var(--reel-option-bg)', color: 'var(--reel-text)' }}>32s</option>
                  </select>
                </label>
              </div>

              <AdsrEnvelopeCanvas
                env={activeEnv}
                accentColor={envAccent}
                registerFrame={registerFrame}
                onChangeEnv={(partial: Partial<AbleReelEnvelopeState>) => {
                  const next = preset.envelopes.map((ev, idx) =>
                    idx === preset.selectedEnvIndex ? { ...ev, ...partial } : ev
                  ) as AbleReelPreset['envelopes'];
                  updatePreset({ envelopes: next });
                }}
                theme={canvasTheme}
              />

              <div
                className="grid grid-cols-6 gap-0.5 rounded-lg border px-1 py-1.5 mt-auto"
                style={{
                  backgroundColor: 'var(--reel-well)',
                  borderColor: 'var(--reel-border-subtle)',
                }}
              >
                {(
                  [
                    { key: 'delaySec', label: 'DELAY', max: 4, def: 0, fmt: (v: number) => `${v.toFixed(2)}s` },
                    { key: 'attackSec', label: 'ATTACK', max: 16, def: 0.015, fmt: (v: number) => v < 1 ? `${Math.round(v * 1000)}ms` : `${v.toFixed(2)}s` },
                    { key: 'holdSec', label: 'HOLD', max: 4, def: 0.04, fmt: (v: number) => `${Math.round(v * 1000)}ms` },
                    { key: 'decaySec', label: 'DECAY', max: 16, def: 0.45, fmt: (v: number) => `${v.toFixed(2)}s` },
                    { key: 'sustainPct', label: 'SUSTAIN', max: 100, def: 74, fmt: (v: number) => `${Math.round(v)}%` },
                    { key: 'releaseSec', label: 'RELEASE', max: 32, def: 0.48, fmt: (v: number) => `${v.toFixed(2)}s` },
                  ] as const
                ).map((k) => (
                  <AbleReelKnob
                    key={k.key}
                    label={k.label}
                    value={activeEnv[k.key]}
                    min={k.key === 'delaySec' || k.key === 'holdSec' || k.key === 'sustainPct' ? 0 : 0.001}
                    max={k.max}
                    step={k.key === 'sustainPct' ? 1 : 0.005}
                    defaultValue={k.def}
                    size={22}
                    accentColor={envAccent}
                    formatValue={k.fmt}
                    onChange={(val) => {
                      const next = preset.envelopes.map((ev, idx) =>
                        idx === preset.selectedEnvIndex ? { ...ev, [k.key]: val } : ev
                      ) as AbleReelPreset['envelopes'];
                      updatePreset({ envelopes: next });
                    }}
                  />
                ))}
              </div>
            </div>

            {/* 4 Interactive Multi-Point LFO Curve Editors */}
            <div
              className="lg:col-span-5 h-full rounded-xl border backdrop-blur-md p-2.5 flex flex-col gap-2"
              style={{
                backgroundColor: 'var(--reel-card)',
                borderColor: 'var(--reel-border)',
                boxShadow: isLightMode ? '0 1px 3px rgba(15,28,22,0.06)' : 'inset 0 1px 0 rgba(255,255,255,0.05)',
              }}
            >
              <div
                className="flex flex-wrap items-center justify-between gap-1 pb-1.5 border-b"
                style={{ borderColor: 'var(--reel-border-subtle)' }}
              >
                <div className="flex items-center gap-1">
                  {([0, 1, 2, 3] as const).map((i) => {
                    const active = preset.selectedLfoIndex === i;
                    return (
                      <button
                        key={i}
                        type="button"
                        onClick={() => updatePreset({ selectedLfoIndex: i })}
                        className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold cursor-pointer transition-colors"
                        style={
                          active
                            ? { backgroundColor: accentB, color: accentInk }
                            : { backgroundColor: 'var(--reel-control)', color: 'var(--reel-text-muted)' }
                        }
                      >
                        LFO {i + 1}
                      </button>
                    );
                  })}
                  {renderModChip(activeLfo.id)}
                </div>

                <div className="flex items-center gap-1 text-[8.5px] font-mono">
                  <select
                    aria-label="LFO Shape Preset"
                    value=""
                    onChange={(e) => {
                      const shape = e.target.value as AbleReelLfoPresetShape;
                      if (!shape || !LFO_PRESET_SHAPES[shape]) return;
                      const next = preset.lfos.map((l, idx) =>
                        idx === preset.selectedLfoIndex ? { ...l, points: [...LFO_PRESET_SHAPES[shape]] } : l
                      ) as AbleReelPreset['lfos'];
                      updatePreset({ lfos: next });
                    }}
                    className="border rounded px-1 py-0.5"
                    style={{
                      backgroundColor: 'var(--reel-well)',
                      borderColor: 'var(--reel-border)',
                      color: 'var(--reel-text)',
                    }}
                  >
                    <option value="" style={{ backgroundColor: 'var(--reel-option-bg)', color: 'var(--reel-text)' }}>Shape...</option>
                    {(Object.keys(LFO_PRESET_SHAPES) as AbleReelLfoPresetShape[]).map((sh) => (
                      <option key={sh} value={sh} style={{ backgroundColor: 'var(--reel-option-bg)', color: 'var(--reel-text)' }}>
                        {sh}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      const next = preset.lfos.map((l, idx) =>
                        idx === preset.selectedLfoIndex ? { ...l, snapToGrid: !l.snapToGrid } : l
                      ) as AbleReelPreset['lfos'];
                      updatePreset({ lfos: next });
                    }}
                    className="px-1.5 py-0.5 rounded border cursor-pointer transition-colors"
                    style={
                      activeLfo.snapToGrid
                        ? {
                            backgroundColor: `color-mix(in srgb, ${accentCyan} 20%, transparent)`,
                            borderColor: `color-mix(in srgb, ${accentCyan} 55%, transparent)`,
                            color: accentCyan,
                            fontWeight: 700,
                          }
                        : {
                            backgroundColor: 'var(--reel-well)',
                            borderColor: 'var(--reel-border)',
                            color: 'var(--reel-text-muted)',
                          }
                    }
                  >
                    Snap {activeLfo.gridX}×{activeLfo.gridY}
                  </button>
                </div>
              </div>

              <LfoEditorCanvas
                lfo={activeLfo}
                lfoIndex={preset.selectedLfoIndex}
                accentColor={lfoAccent}
                registerFrame={registerFrame}
                onChangePoints={(pts) => {
                  const next = preset.lfos.map((l, idx) =>
                    idx === preset.selectedLfoIndex ? { ...l, points: pts } : l
                  ) as AbleReelPreset['lfos'];
                  updatePreset({ lfos: next });
                }}
                theme={canvasTheme}
              />

              <div
                className="flex items-center justify-between gap-1 text-[8.5px] font-mono rounded-lg border px-1.5 py-1 mt-auto"
                style={{
                  backgroundColor: 'var(--reel-well)',
                  borderColor: 'var(--reel-border-subtle)',
                }}
              >
                <div className="flex items-center gap-1">
                  <select
                    aria-label="LFO Mode"
                    value={activeLfo.mode}
                    onChange={(e) => {
                      const next = preset.lfos.map((l, idx) =>
                        idx === preset.selectedLfoIndex ? { ...l, mode: e.target.value as AbleReelLfoMode } : l
                      ) as AbleReelPreset['lfos'];
                      updatePreset({ lfos: next });
                    }}
                    className="border rounded px-1 py-0.5"
                    style={{
                      backgroundColor: 'var(--reel-card)',
                      borderColor: 'var(--reel-border)',
                      color: 'var(--reel-text)',
                    }}
                  >
                    {(['Trigger', 'Sync', 'Envelope', 'Sustain Loop'] as AbleReelLfoMode[]).map((m) => (
                      <option key={m} value={m} style={{ backgroundColor: 'var(--reel-option-bg)', color: 'var(--reel-text)' }}>
                        {m}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      const next = preset.lfos.map((l, idx) =>
                        idx === preset.selectedLfoIndex ? { ...l, syncTempo: !l.syncTempo } : l
                      ) as AbleReelPreset['lfos'];
                      updatePreset({ lfos: next });
                    }}
                    className="px-1.5 py-0.5 rounded border cursor-pointer transition-colors"
                    style={
                      activeLfo.syncTempo
                        ? {
                            backgroundColor: `color-mix(in srgb, ${accentA} 20%, transparent)`,
                            borderColor: `color-mix(in srgb, ${accentA} 50%, transparent)`,
                            color: accentA,
                            fontWeight: 700,
                          }
                        : {
                            backgroundColor: 'var(--reel-card)',
                            borderColor: 'var(--reel-border)',
                            color: 'var(--reel-text-muted)',
                          }
                    }
                  >
                    {activeLfo.syncTempo ? 'Tempo' : 'Hz'}
                  </button>
                  {activeLfo.syncTempo && (
                    <select
                      aria-label="LFO Tempo Rate"
                      value={activeLfo.tempoRate}
                      onChange={(e) => {
                        const next = preset.lfos.map((l, idx) =>
                          idx === preset.selectedLfoIndex ? { ...l, tempoRate: e.target.value } : l
                        ) as AbleReelPreset['lfos'];
                        updatePreset({ lfos: next });
                      }}
                      className="border rounded px-1 py-0.5 font-semibold"
                      style={{
                        backgroundColor: 'var(--reel-card)',
                        borderColor: 'var(--reel-border)',
                        color: accentA,
                      }}
                    >
                      {ABLE_REEL_TEMPO_RATES.map((r) => (
                        <option key={r} value={r} style={{ backgroundColor: 'var(--reel-option-bg)', color: 'var(--reel-text)' }}>
                          {r}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  {!activeLfo.syncTempo && (
                    <AbleReelKnob
                      label="RATE"
                      value={activeLfo.rateHz}
                      min={0.05}
                      max={30}
                      step={0.05}
                      defaultValue={2.2}
                      size={21}
                      accentColor={lfoAccent}
                      formatValue={(v) => `${v.toFixed(1)}Hz`}
                      onChange={(v) => {
                        const next = preset.lfos.map((l, idx) =>
                          idx === preset.selectedLfoIndex ? { ...l, rateHz: v } : l
                        ) as AbleReelPreset['lfos'];
                        updatePreset({ lfos: next });
                      }}
                    />
                  )}
                  <AbleReelKnob
                    label="SMOOTH"
                    value={activeLfo.smooth}
                    min={0}
                    max={100}
                    step={1}
                    defaultValue={8}
                    size={21}
                    accentColor={lfoAccent}
                    formatValue={(v) => `${Math.round(v)}%`}
                    onChange={(v) => {
                      const next = preset.lfos.map((l, idx) =>
                        idx === preset.selectedLfoIndex ? { ...l, smooth: v } : l
                      ) as AbleReelPreset['lfos'];
                      updatePreset({ lfos: next });
                    }}
                  />
                  <AbleReelKnob
                    label="PHASE"
                    value={activeLfo.phaseOffset}
                    min={0}
                    max={1}
                    step={0.01}
                    defaultValue={0}
                    size={21}
                    accentColor={lfoAccent}
                    formatValue={(v) => `${Math.round(v * 360)}°`}
                    onChange={(v) => {
                      const next = preset.lfos.map((l, idx) =>
                        idx === preset.selectedLfoIndex ? { ...l, phaseOffset: v } : l
                      ) as AbleReelPreset['lfos'];
                      updatePreset({ lfos: next });
                    }}
                  />
                  <AbleReelKnob
                    label="STEREO"
                    value={activeLfo.stereoOffset}
                    min={-0.5}
                    max={0.5}
                    step={0.01}
                    defaultValue={0.12}
                    size={21}
                    accentColor={accentWarm}
                    formatValue={(v) => `${Math.round(v * 360)}°`}
                    onChange={(v) => {
                      const next = preset.lfos.map((l, idx) =>
                        idx === preset.selectedLfoIndex ? { ...l, stereoOffset: v } : l
                      ) as AbleReelPreset['lfos'];
                      updatePreset({ lfos: next });
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Random / Chaos Modulators (RND 1 & RND 2) */}
            <div
              className="lg:col-span-2 h-full rounded-xl border backdrop-blur-md p-2.5 flex flex-col justify-between gap-2"
              style={{
                backgroundColor: 'var(--reel-card)',
                borderColor: 'var(--reel-border)',
                boxShadow: isLightMode ? '0 1px 3px rgba(15,28,22,0.06)' : 'inset 0 1px 0 rgba(255,255,255,0.05)',
              }}
            >
              {([0, 1] as const).map((rIdx) => {
                const rnd = preset.randoms[rIdx];
                const rColor = isDawSynced
                  ? rIdx === 0
                    ? accentA
                    : accentB
                  : rIdx === 0
                  ? '#f472b6'
                  : '#fb923c';
                const updateRnd = (partial: Partial<AbleReelRandomState>) => {
                  const next = preset.randoms.map((r, i) => (i === rIdx ? { ...r, ...partial } : r)) as AbleReelPreset['randoms'];
                  updatePreset({ randoms: next });
                };
                return (
                  <div
                    key={rnd.id}
                    className="space-y-1.5 border-b last:border-b-0 pb-1.5 last:pb-0"
                    style={{ borderColor: 'var(--reel-border-subtle)' }}
                  >
                    <div className="flex items-center justify-between gap-1 text-[8px] font-mono">
                      {renderModChip(rnd.id)}
                      <button
                        type="button"
                        onClick={() =>
                          updateRnd({ mode: rnd.mode === 'Perlin' ? 'Sample & Hold' : 'Perlin' })
                        }
                        className="px-1.5 py-0.5 rounded border cursor-pointer hover:brightness-110"
                        style={{
                          backgroundColor: 'var(--reel-control)',
                          borderColor: 'var(--reel-border-subtle)',
                          color: 'var(--reel-text)',
                        }}
                      >
                        {rnd.mode === 'Perlin' ? 'Perlin' : 'S&H'}
                      </button>
                      <button
                        type="button"
                        onClick={() => updateRnd({ bipolar: !rnd.bipolar })}
                        className="px-1.5 py-0.5 rounded border cursor-pointer hover:brightness-110"
                        style={{
                          backgroundColor: 'var(--reel-control)',
                          borderColor: 'var(--reel-border-subtle)',
                          color: 'var(--reel-text-muted)',
                        }}
                      >
                        {rnd.bipolar ? '±' : '+'}
                      </button>
                    </div>
                    <RandomModCanvas rnd={rnd} accentColor={rColor} registerFrame={registerFrame} theme={canvasTheme} />
                    <div
                      className="flex items-center justify-around rounded-lg border py-1"
                      style={{
                        backgroundColor: 'var(--reel-well)',
                        borderColor: 'var(--reel-border-subtle)',
                      }}
                    >
                      <AbleReelKnob
                        label="RATE"
                        value={rnd.rateHz}
                        min={0.1}
                        max={40}
                        step={0.1}
                        defaultValue={1.8}
                        size={19}
                        accentColor={rColor}
                        formatValue={(v) => `${v.toFixed(1)}Hz`}
                        onChange={(v) => updateRnd({ rateHz: v })}
                      />
                      <AbleReelKnob
                        label="SLEW"
                        value={rnd.slew}
                        min={0}
                        max={100}
                        step={1}
                        defaultValue={52}
                        size={19}
                        accentColor={rColor}
                        formatValue={(v) => `${Math.round(v)}%`}
                        onChange={(v) => updateRnd({ slew: v })}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: INTERACTIVE WAVETABLE EDITOR (FREEHAND + 64 HARMONICS + 3D)*/}
      {/* ================================================================= */}
      {preset.activeTab === 'wt_editor' && (
        <div
          data-testid="ablereel-wt-editor-tab"
          className="flex-1 overflow-y-auto p-2.5 space-y-2.5 min-h-0"
        >
          <div
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-2.5"
            style={{
              backgroundColor: 'var(--reel-card)',
              borderColor: 'var(--reel-border)',
            }}
          >
            <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
              <span className="font-semibold" style={{ color: 'var(--reel-text)' }}>Bank</span>
              <select
                value={editorBank.id}
                onChange={(e) => updatePreset({ activeEditorBankId: e.target.value })}
                className="border rounded px-2 py-0.5 font-mono text-[9.5px]"
                style={{
                  backgroundColor: 'var(--reel-well)',
                  borderColor: 'var(--reel-border)',
                  color: 'var(--reel-text)',
                }}
              >
                {allBanks.map((b) => (
                  <option key={b.id} value={b.id} style={{ backgroundColor: 'var(--reel-option-bg)', color: 'var(--reel-text)' }}>
                    {b.name} ({b.keyframes.length} KF · 256 frames)
                  </option>
                ))}
              </select>
              <div
                className="flex items-center gap-0.5 p-0.5 rounded border text-[9px]"
                style={{
                  backgroundColor: 'var(--reel-well)',
                  borderColor: 'var(--reel-border)',
                }}
              >
                {(['freehand', 'line', 'curve'] as const).map((tool) => {
                  const active = editorTool === tool;
                  return (
                    <button
                      key={tool}
                      type="button"
                      onClick={() => setEditorTool(tool)}
                      className="px-2 py-0.5 rounded capitalize cursor-pointer transition-colors"
                      style={
                        active
                          ? { backgroundColor: accentA, color: accentInk, fontWeight: 700 }
                          : { color: 'var(--reel-text-muted)' }
                      }
                    >
                      {tool}
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center gap-1 text-[8.5px] font-mono">
                {(
                  [
                    { label: 'Normalize', fn: () => commitEditedKeyframe(normalizeWaveSamples(activeEditorEval.samples)) },
                    { label: 'DC Zero', fn: () => commitEditedKeyframe(dcCenterWaveSamples(activeEditorEval.samples)) },
                    { label: 'Smooth', fn: () => commitEditedKeyframe(smoothWaveSamples(activeEditorEval.samples)) },
                    { label: 'Invert', fn: () => commitEditedKeyframe(mirrorWaveSamples(activeEditorEval.samples)) },
                  ] as const
                ).map((act) => (
                  <button
                    key={act.label}
                    type="button"
                    onClick={act.fn}
                    className="px-1.5 py-0.5 rounded border cursor-pointer hover:brightness-110"
                    style={{
                      backgroundColor: 'var(--reel-control)',
                      borderColor: 'var(--reel-border-subtle)',
                      color: 'var(--reel-text)',
                    }}
                  >
                    {act.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-1.5 text-[9.5px]">
              <button
                type="button"
                onClick={() => commitEditedKeyframe(activeEditorEval.samples, activeEditorEval.harmonics)}
                className="px-2 py-0.5 rounded border cursor-pointer flex items-center gap-1 hover:brightness-110"
                style={{
                  backgroundColor: `color-mix(in srgb, ${accentA} 18%, transparent)`,
                  borderColor: `color-mix(in srgb, ${accentA} 50%, transparent)`,
                  color: accentA,
                  fontWeight: 600,
                }}
              >
                <Plus className="w-3 h-3" />
                <span>Add/Update KF {editorFrameIdx}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const safe = editorBank.name.replace(/[^a-zA-Z0-9_-]+/g, '_');
                  triggerDownloadBlob(`${safe}.reelwt`, serializeReelWavetable(editorBank), 'application/json');
                }}
                className="px-2 py-0.5 rounded border cursor-pointer flex items-center gap-1 hover:brightness-110"
                style={{
                  backgroundColor: 'var(--reel-control)',
                  borderColor: 'var(--reel-border)',
                  color: 'var(--reel-text)',
                }}
              >
                <Download className="w-3 h-3" style={{ color: accentA }} />
                <span>Export .reelwt</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-stretch">
            <div
              className="lg:col-span-7 rounded-xl border p-2.5 space-y-2"
              style={{
                backgroundColor: 'var(--reel-card)',
                borderColor: 'var(--reel-border)',
              }}
            >
              <div
                className="flex items-center justify-between text-[10px] pb-1.5 border-b"
                style={{ borderColor: 'var(--reel-border-subtle)' }}
              >
                <span className="font-semibold" style={{ color: 'var(--reel-text)' }}>
                  Waveform Sculptor (Frame {editorFrameIdx} / 255)
                </span>
                <span className="font-mono text-[9px]" style={{ color: 'var(--reel-text-subtle)' }}>
                  Drag canvas to sculpt · Morphs automatically across 256 frames
                </span>
              </div>
              <WavetableEditorCanvas
                samples={activeEditorEval.samples}
                tool={editorTool}
                onChangeSamples={(nextSamples) => commitEditedKeyframe(nextSamples)}
                theme={canvasTheme}
              />
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[9px] font-mono" style={{ color: 'var(--reel-text-muted)' }}>
                  <span>Keyframe Timeline (0–255)</span>
                  <span className="font-bold tabular-nums" style={{ color: accentA }}>Frame {editorFrameIdx}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={255}
                  value={editorFrameIdx}
                  onChange={(e) => updatePreset({ activeEditorFrameIndex: Number(e.target.value) })}
                  className="w-full cursor-pointer"
                  style={{ accentColor: accentA }}
                />
                <div className="flex flex-wrap gap-1">
                  {editorBank.keyframes.map((kf) => {
                    const active = editorFrameIdx === kf.frameIndex;
                    return (
                      <button
                        key={kf.frameIndex}
                        type="button"
                        onClick={() => updatePreset({ activeEditorFrameIndex: kf.frameIndex })}
                        className="px-2 py-0.5 rounded text-[8.5px] font-mono cursor-pointer border transition-colors"
                        style={
                          active
                            ? { backgroundColor: accentA, borderColor: accentA, color: accentInk, fontWeight: 700 }
                            : {
                                backgroundColor: 'var(--reel-well)',
                                borderColor: 'var(--reel-border)',
                                color: 'var(--reel-text-muted)',
                              }
                        }
                      >
                        KF {kf.frameIndex}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div
              className="lg:col-span-5 rounded-xl border p-2.5 space-y-2"
              style={{
                backgroundColor: 'var(--reel-card)',
                borderColor: 'var(--reel-border)',
              }}
            >
              <div
                className="flex items-center justify-between text-[10px] pb-1.5 border-b"
                style={{ borderColor: 'var(--reel-border-subtle)' }}
              >
                <span className="font-semibold" style={{ color: 'var(--reel-text)' }}>256-Frame 3D Bank Waterfall</span>
                <span className="font-mono text-[9px]" style={{ color: 'var(--reel-text-subtle)' }}>Scrub horizontally</span>
              </div>
              <WavetableWaterfallPreviewCanvas
                bank={editorBank}
                activeFrameIndex={editorFrameIdx}
                onSelectFrame={(f) => updatePreset({ activeEditorFrameIndex: f })}
                theme={canvasTheme}
              />

              <div className="flex items-center justify-between text-[10px] pt-1">
                <span className="font-semibold" style={{ color: 'var(--reel-text)' }}>Harmonic Partial Bins (1–64)</span>
                <div className="flex items-center gap-1 text-[8.5px] font-mono">
                  <button
                    type="button"
                    onClick={() => {
                      const saw = Array.from({ length: 64 }, (_, i) => Number((1 / (i + 1)).toFixed(3)));
                      commitEditedKeyframe(harmonicsToSamples(saw), saw);
                    }}
                    className="px-1.5 py-0.5 rounded border cursor-pointer hover:brightness-110"
                    style={{
                      backgroundColor: 'var(--reel-control)',
                      borderColor: 'var(--reel-border-subtle)',
                      color: 'var(--reel-text)',
                    }}
                  >
                    1/N Saw
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const odd = activeEditorEval.harmonics.map((v, i) => (i % 2 === 0 ? v : 0));
                      commitEditedKeyframe(harmonicsToSamples(odd), odd);
                    }}
                    className="px-1.5 py-0.5 rounded border cursor-pointer hover:brightness-110"
                    style={{
                      backgroundColor: 'var(--reel-control)',
                      borderColor: 'var(--reel-border-subtle)',
                      color: 'var(--reel-text)',
                    }}
                  >
                    Odd Only
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const lp = activeEditorEval.harmonics.map((v, i) => (i < 12 ? v : Number((v * 0.25).toFixed(3))));
                      commitEditedKeyframe(harmonicsToSamples(lp), lp);
                    }}
                    className="px-1.5 py-0.5 rounded border cursor-pointer hover:brightness-110"
                    style={{
                      backgroundColor: 'var(--reel-control)',
                      borderColor: 'var(--reel-border-subtle)',
                      color: 'var(--reel-text)',
                    }}
                  >
                    Damp Highs
                  </button>
                </div>
              </div>
              <HarmonicDrawerCanvas
                harmonics={activeEditorEval.harmonics}
                onChangeHarmonics={(nextHarm, nextSamples) => commitEditedKeyframe(nextSamples, nextHarm)}
                theme={canvasTheme}
              />
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: MOD MATRIX & BEZIER REMAP CURVE EDITOR                     */}
      {/* ================================================================= */}
      {preset.activeTab === 'mod_matrix' && (
        <div
          data-testid="ablereel-mod-matrix-tab"
          className="flex-1 overflow-y-auto p-2.5 grid grid-cols-1 lg:grid-cols-12 gap-2.5 min-h-0"
        >
          {/* Left 7 Cols: Filterable Routing Table */}
          <div
            className="lg:col-span-7 rounded-xl border p-2.5 flex flex-col gap-2"
            style={{
              backgroundColor: 'var(--reel-card)',
              borderColor: 'var(--reel-border)',
            }}
          >
            <div
              className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b"
              style={{ borderColor: 'var(--reel-border-subtle)' }}
            >
              <div className="flex items-center gap-1">
                {(['all', 'env', 'lfo', 'rnd', 'macro', 'midi'] as const).map((grp) => {
                  const active = modFilterGroup === grp;
                  return (
                    <button
                      key={grp}
                      type="button"
                      onClick={() => setModFilterGroup(grp)}
                      className="px-2 py-0.5 rounded text-[9px] font-mono uppercase cursor-pointer transition-colors"
                      style={
                        active
                          ? { backgroundColor: accentA, color: accentInk, fontWeight: 700 }
                          : { backgroundColor: 'var(--reel-control)', color: 'var(--reel-text-muted)' }
                      }
                    >
                      {grp}
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={modFilterQuery}
                  onChange={(e) => setModFilterQuery(e.target.value)}
                  placeholder="Filter links..."
                  className="border rounded px-2 py-0.5 text-[10px] focus:outline-none w-32"
                  style={{
                    backgroundColor: 'var(--reel-well)',
                    borderColor: 'var(--reel-border)',
                    color: 'var(--reel-text)',
                  }}
                />
                <button
                  type="button"
                  data-testid="ablereel-add-mod-link"
                  onClick={() => {
                    const newLink: AbleReelModLink = {
                      id: `rmod_${Date.now()}`,
                      source: 'lfo_2',
                      target: 'oscB_wtPos',
                      amount: 0.35,
                      bipolar: false,
                      bypassed: false,
                      remapCurve: [
                        { x: 0, y: 0, curve: 0 },
                        { x: 1, y: 1, curve: 0 },
                      ],
                    };
                    updatePreset({
                      modLinks: [...preset.modLinks, newLink],
                      selectedModLinkId: newLink.id,
                    });
                  }}
                  className="px-2 py-0.5 rounded font-bold text-[9.5px] flex items-center gap-1 cursor-pointer hover:brightness-110"
                  style={{ backgroundColor: accentA, color: accentInk }}
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Link</span>
                </button>
              </div>
            </div>

            <div
              className="grid grid-cols-12 gap-1.5 px-2 text-[8.5px] font-mono border-b pb-1"
              style={{ color: 'var(--reel-text-subtle)', borderColor: 'var(--reel-border-subtle)' }}
            >
              <span className="col-span-3">Source</span>
              <span className="col-span-4">Target Parameter</span>
              <span className="col-span-3">Modulation Depth</span>
              <span className="col-span-2 text-right">Mode</span>
            </div>

            <div className="space-y-1 overflow-y-auto max-h-64">
              {preset.modLinks
                .filter((link) => {
                  const meta = ABLE_REEL_MOD_SOURCE_MAP[link.source];
                  if (modFilterGroup !== 'all' && meta.group !== modFilterGroup) return false;
                  const q = modFilterQuery.trim().toLowerCase();
                  if (
                    q &&
                    !meta.label.toLowerCase().includes(q) &&
                    !ABLE_REEL_MOD_TARGETS[link.target].toLowerCase().includes(q)
                  ) {
                    return false;
                  }
                  return true;
                })
                .map((link) => {
                  const srcMeta = ABLE_REEL_MOD_SOURCE_MAP[link.source];
                  const isSel = selectedModLink?.id === link.id;
                  return (
                    <div
                      key={link.id}
                      onClick={() => updatePreset({ selectedModLinkId: link.id })}
                      className={`grid grid-cols-12 gap-1.5 items-center px-2 py-1 rounded-lg border text-[9.5px] font-mono cursor-pointer transition-colors ${
                        link.bypassed ? 'opacity-50' : ''
                      }`}
                      style={
                        isSel
                          ? {
                              backgroundColor: `color-mix(in srgb, ${accentA} 12%, transparent)`,
                              borderColor: `color-mix(in srgb, ${accentA} 52%, transparent)`,
                            }
                          : {
                              backgroundColor: 'var(--reel-well)',
                              borderColor: 'var(--reel-border-subtle)',
                            }
                      }
                    >
                      <select
                        value={link.source}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          handleUpdateModLink(link.id, { source: e.target.value as AbleReelModSourceId })
                        }
                        className="col-span-3 border rounded px-1 py-0.5 text-[9.5px]"
                        style={{
                          backgroundColor: 'var(--reel-card)',
                          borderColor: 'var(--reel-border)',
                          color: srcMeta.color,
                        }}
                      >
                        {ABLE_REEL_MOD_SOURCES.map((s) => (
                          <option key={s.id} value={s.id} style={{ backgroundColor: 'var(--reel-option-bg)', color: 'var(--reel-text)' }}>
                            {s.label}
                          </option>
                        ))}
                      </select>

                      <select
                        value={link.target}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          handleUpdateModLink(link.id, { target: e.target.value as AbleReelModTargetId })
                        }
                        className="col-span-4 border rounded px-1 py-0.5 text-[9.5px]"
                        style={{
                          backgroundColor: 'var(--reel-card)',
                          borderColor: 'var(--reel-border)',
                          color: 'var(--reel-text)',
                        }}
                      >
                        {(Object.keys(ABLE_REEL_MOD_TARGETS) as AbleReelModTargetId[]).map((t) => (
                          <option key={t} value={t} style={{ backgroundColor: 'var(--reel-option-bg)', color: 'var(--reel-text)' }}>
                            {ABLE_REEL_MOD_TARGETS[t]}
                          </option>
                        ))}
                      </select>

                      <div className="col-span-3 flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="range"
                          min={-100}
                          max={100}
                          value={Math.round(link.amount * 100)}
                          onChange={(e) =>
                            handleUpdateModLink(link.id, { amount: Number(e.target.value) / 100 })
                          }
                          className="w-full h-1 cursor-pointer"
                          style={{ accentColor: accentA }}
                        />
                        <span className="w-9 text-right tabular-nums" style={{ color: 'var(--reel-text)' }}>
                          {Math.round(link.amount * 100)}%
                        </span>
                      </div>

                      <div className="col-span-2 flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => handleUpdateModLink(link.id, { bipolar: !link.bipolar })}
                          className="px-1 py-0.5 rounded text-[8.5px] cursor-pointer"
                          style={
                            link.bipolar
                              ? { backgroundColor: accentB, color: accentInk, fontWeight: 700 }
                              : { backgroundColor: 'var(--reel-control)', color: 'var(--reel-text-muted)' }
                          }
                          title="Toggle Bipolar (-/+)"
                        >
                          ±
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUpdateModLink(link.id, { bypassed: !link.bypassed })}
                          className="px-1 py-0.5 rounded text-[8.5px] cursor-pointer"
                          style={
                            link.bypassed
                              ? { backgroundColor: accentWarm, color: '#050a10', fontWeight: 700 }
                              : { backgroundColor: 'var(--reel-control)', color: 'var(--reel-text-muted)' }
                          }
                          title="Bypass Link"
                        >
                          Byp
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveModLink(link.id)}
                          className="p-0.5 rounded text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                          title="Remove Link"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>

          {/* Right 5 Cols: Interactive Bezier Remap Curve Shaper */}
          <div
            className="lg:col-span-5 rounded-xl border p-2.5 flex flex-col gap-2"
            style={{
              backgroundColor: 'var(--reel-card)',
              borderColor: 'var(--reel-border)',
            }}
          >
            <div
              className="flex flex-wrap items-center justify-between gap-1 text-[10px] pb-1.5 border-b"
              style={{ borderColor: 'var(--reel-border-subtle)' }}
            >
              <span className="font-semibold" style={{ color: 'var(--reel-text)' }}>
                Remap Curve{' '}
                {selectedModLink
                  ? `(${ABLE_REEL_MOD_SOURCE_MAP[selectedModLink.source].shortLabel} → ${ABLE_REEL_MOD_TARGETS[selectedModLink.target]})`
                  : ''}
              </span>
              {selectedModLink && (
                <div className="flex items-center gap-1 text-[8.5px] font-mono">
                  {(
                    [
                      { label: 'Linear', pts: [{ x: 0, y: 0, curve: 0 }, { x: 1, y: 1, curve: 0 }] },
                      { label: 'Exp', pts: [{ x: 0, y: 0, curve: 0.65 }, { x: 1, y: 1, curve: 0 }] },
                      { label: 'Log', pts: [{ x: 0, y: 0, curve: -0.65 }, { x: 1, y: 1, curve: 0 }] },
                      { label: 'S-Curve', pts: [{ x: 0, y: 0, curve: 0.55 }, { x: 0.5, y: 0.5, curve: -0.55 }, { x: 1, y: 1, curve: 0 }] },
                      { label: 'Invert', pts: [{ x: 0, y: 1, curve: 0 }, { x: 1, y: 0, curve: 0 }] },
                    ]
                  ).map((cp) => (
                    <button
                      key={cp.label}
                      type="button"
                      onClick={() => handleUpdateModLink(selectedModLink.id, { remapCurve: cp.pts })}
                      className="px-1.5 py-0.5 rounded border cursor-pointer hover:brightness-110"
                      style={{
                        backgroundColor: 'var(--reel-control)',
                        borderColor: 'var(--reel-border-subtle)',
                        color: 'var(--reel-text)',
                      }}
                    >
                      {cp.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <ModRemapCurveCanvas
              link={selectedModLink}
              registerFrame={registerFrame}
              onChangeCurve={(pts) => {
                if (selectedModLink) handleUpdateModLink(selectedModLink.id, { remapCurve: pts });
              }}
              theme={canvasTheme}
            />
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 4: REORDERABLE INTERNAL FX RACK + SIGNAL CHAIN FLOW           */}
      {/* ================================================================= */}
      {preset.activeTab === 'fx_rack' && (
        <div
          data-testid="ablereel-fx-rack-tab"
          className="flex-1 overflow-y-auto p-3 flex flex-col gap-2.5 min-h-0"
        >
          {/* Interactive Signal Flow Bar */}
          <div
            className="flex flex-wrap items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[9px] font-mono shrink-0"
            style={{
              backgroundColor: 'var(--reel-subbar)',
              borderColor: 'var(--reel-border)',
            }}
          >
            <span className="mr-0.5 uppercase tracking-wider text-[8px]" style={{ color: 'var(--reel-text-muted)' }}>
              Signal Chain
            </span>
            <span style={{ color: 'var(--reel-text)' }}>Synth Voice</span>
            {preset.fxRack.map((mod, idx) => (
              <React.Fragment key={mod.id}>
                <span style={{ color: 'var(--reel-text-muted)' }}>→</span>
                <button
                  type="button"
                  onClick={() =>
                    updatePreset({
                      fxRack: preset.fxRack.map((m) => (m.id === mod.id ? { ...m, enabled: !m.enabled } : m)),
                    })
                  }
                  className={`px-1.5 py-0.5 rounded border cursor-pointer transition-colors ${
                    mod.enabled ? 'font-semibold' : 'line-through opacity-65'
                  }`}
                  style={
                    mod.enabled
                      ? {
                          backgroundColor: `${accentA}22`,
                          borderColor: `${accentA}70`,
                          color: 'var(--reel-text)',
                        }
                      : {
                          backgroundColor: 'var(--reel-control)',
                          borderColor: 'var(--reel-border-subtle)',
                          color: 'var(--reel-text-muted)',
                        }
                  }
                >
                  {idx + 1}. {mod.name}
                </button>
              </React.Fragment>
            ))}
            <span style={{ color: 'var(--reel-text-muted)' }}>→</span>
            <span className="font-semibold" style={{ color: accentMint }}>
              Master Out
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
            {preset.fxRack.map((mod, idx) => {
              const mixTarget = (
                mod.type === 'chorus'
                  ? 'fx_chorus_mix'
                  : mod.type === 'multiband_ott'
                  ? 'fx_ott_mix'
                  : mod.type === 'distortion'
                  ? 'fx_dist_mix'
                  : mod.type === 'delay'
                  ? 'fx_delay_mix'
                  : mod.type === 'reverb'
                  ? 'fx_reverb_mix'
                  : 'fx_eq_mix'
              ) as AbleReelModTargetId;
              const fxLabels = ABLE_REEL_FX_PARAM_LABELS[mod.type];

              const moveFx = (delta: -1 | 1) => {
                const targetIdx = idx + delta;
                if (targetIdx < 0 || targetIdx >= preset.fxRack.length) return;
                const next = [...preset.fxRack];
                const [item] = next.splice(idx, 1);
                next.splice(targetIdx, 0, item);
                updatePreset({ fxRack: next });
              };

              const updateFx = (partial: Partial<AbleReelFxModule>) => {
                updatePreset({
                  fxRack: preset.fxRack.map((m) => (m.id === mod.id ? { ...m, ...partial } : m)),
                });
              };

              return (
                <div
                  key={mod.id}
                  data-testid={`ablereel-fx-${mod.type}`}
                  className={`rounded-xl border p-2.5 flex flex-col gap-2 transition-opacity ${
                    mod.enabled ? '' : 'opacity-60'
                  }`}
                  style={{
                    backgroundColor: 'var(--reel-card)',
                    borderColor: 'var(--reel-border)',
                  }}
                >
                  <div
                    className="flex items-center justify-between gap-1 pb-1.5 border-b"
                    style={{ borderColor: 'var(--reel-border-subtle)' }}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => updateFx({ enabled: !mod.enabled })}
                        className="px-1.5 py-0.5 rounded text-[8.5px] font-mono font-bold cursor-pointer transition-colors"
                        style={
                          mod.enabled
                            ? { backgroundColor: accentA, color: accentInk }
                            : {
                                backgroundColor: 'var(--reel-control)',
                                color: 'var(--reel-text-muted)',
                              }
                        }
                      >
                        {mod.enabled ? 'ON' : 'OFF'}
                      </button>
                      <span className="text-[10.5px] font-semibold truncate" style={{ color: 'var(--reel-text)' }}>
                        {mod.name}
                      </span>
                      <span className="text-[8.5px] hidden sm:inline truncate" style={{ color: 'var(--reel-text-muted)' }}>
                        · {fxLabels.hint}
                      </span>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveFx(-1)}
                        className="p-0.5 rounded hover:brightness-125 disabled:opacity-30 cursor-pointer"
                        style={{ color: 'var(--reel-text-muted)' }}
                        title="Move Module Earlier in Signal Chain"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === preset.fxRack.length - 1}
                        onClick={() => moveFx(1)}
                        className="p-0.5 rounded hover:brightness-125 disabled:opacity-30 cursor-pointer"
                        style={{ color: 'var(--reel-text-muted)' }}
                        title="Move Module Later in Signal Chain"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  <FxMiniCurveCanvas module={mod} registerFrame={registerFrame} theme={canvasTheme} />

                  <div
                    className="grid grid-cols-4 gap-0.5 rounded-lg border px-1 py-1.5"
                    style={{
                      backgroundColor: 'var(--reel-well)',
                      borderColor: 'var(--reel-border-subtle)',
                    }}
                  >
                    <AbleReelKnob
                      label={fxLabels.a}
                      value={mod.paramA}
                      min={0}
                      max={100}
                      step={1}
                      defaultValue={50}
                      size={23}
                      accentColor={accentA}
                      formatValue={(v) => `${Math.round(v)}%`}
                      onChange={(v) => updateFx({ paramA: v })}
                    />
                    <AbleReelKnob
                      label={fxLabels.b}
                      value={mod.paramB}
                      min={0}
                      max={100}
                      step={1}
                      defaultValue={50}
                      size={23}
                      accentColor={accentB}
                      formatValue={(v) => `${Math.round(v)}%`}
                      onChange={(v) => updateFx({ paramB: v })}
                    />
                    <AbleReelKnob
                      label={fxLabels.c}
                      value={mod.paramC}
                      min={0}
                      max={100}
                      step={1}
                      defaultValue={50}
                      size={23}
                      accentColor={accentWarm}
                      formatValue={(v) => `${Math.round(v)}%`}
                      onChange={(v) => updateFx({ paramC: v })}
                    />
                    <AbleReelKnob
                      label="MIX"
                      value={mod.mix}
                      min={0}
                      max={100}
                      step={1}
                      defaultValue={35}
                      size={23}
                      accentColor={accentMint}
                      formatValue={(v) => `${Math.round(v)}%`}
                      onChange={(v) => updateFx({ mix: v })}
                      targetId={mixTarget}
                      modLinks={preset.modLinks}
                      liveSourceValuesRef={liveSourceValuesRef}
                      armedSource={armedSource}
                      onAssignMod={handleAssignMod}
                      onUpdateModLink={handleUpdateModLink}
                      onRemoveModLink={handleRemoveModLink}
                      registerModDotCallback={registerModDotCallback}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* BOTTOM PLAYABLE KEYBED, VERTICAL WHEELS, GLIDE & 4 MACROS         */}
      {/* ================================================================= */}
      <div
        className="px-3 py-1.5 border-t shrink-0 flex flex-wrap lg:flex-nowrap items-center gap-2.5"
        style={{
          backgroundColor: 'var(--reel-bg)',
          borderColor: 'var(--reel-border)',
        }}
      >
        {/* Vertical Interactive Pitch & Mod Wheels + Glide */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Vertical Spring-Return Pitch Wheel */}
          <div className="flex flex-col items-center gap-0.5">
            <div
              role="slider"
              aria-label="Pitch Bend"
              aria-valuemin={-100}
              aria-valuemax={100}
              aria-valuenow={Math.round(preset.pitchBend * 100)}
              tabIndex={0}
              onPointerDown={(e) => {
                e.preventDefault();
                const rect = e.currentTarget.getBoundingClientRect();
                const updateBend = (clientY: number) => {
                  const norm = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / Math.max(1, rect.height)));
                  updatePreset({ pitchBend: Number((norm * 2 - 1).toFixed(2)) });
                };
                updateBend(e.clientY);
                const onMove = (ev: PointerEvent) => updateBend(ev.clientY);
                const onUp = () => {
                  updatePreset({ pitchBend: 0 });
                  window.removeEventListener('pointermove', onMove);
                  window.removeEventListener('pointerup', onUp);
                };
                window.addEventListener('pointermove', onMove);
                window.addEventListener('pointerup', onUp);
              }}
              className="relative w-3.5 h-10 rounded border cursor-ns-resize overflow-hidden"
              style={{
                backgroundColor: 'var(--reel-well)',
                borderColor: 'var(--reel-border)',
              }}
              title="Pitch Bend Wheel (spring return)"
            >
              <div
                className="absolute inset-x-0 top-1/2 h-px"
                style={{ backgroundColor: 'var(--reel-border)' }}
              />
              <div
                className="absolute inset-x-0.5 h-1.5 rounded-xs"
                style={{
                  top: `calc(${(1 - (preset.pitchBend + 1) / 2) * 100}% - 3px)`,
                  backgroundColor: accentA,
                  boxShadow: `0 0 6px ${accentA}`,
                }}
              />
            </div>
            <span className="text-[7px] font-mono leading-none" style={{ color: 'var(--reel-text-muted)' }}>
              PITCH
            </span>
          </div>

          {/* Vertical Mod Wheel */}
          <div className="flex flex-col items-center gap-0.5">
            <div
              role="slider"
              aria-label="Mod Wheel"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(preset.modWheel * 100)}
              tabIndex={0}
              onPointerDown={(e) => {
                e.preventDefault();
                const rect = e.currentTarget.getBoundingClientRect();
                const updateModW = (clientY: number) => {
                  const norm = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / Math.max(1, rect.height)));
                  updatePreset({ modWheel: Number(norm.toFixed(2)) });
                };
                updateModW(e.clientY);
                const onMove = (ev: PointerEvent) => updateModW(ev.clientY);
                const onUp = () => {
                  window.removeEventListener('pointermove', onMove);
                  window.removeEventListener('pointerup', onUp);
                };
                window.addEventListener('pointermove', onMove);
                window.addEventListener('pointerup', onUp);
              }}
              className="relative w-3.5 h-10 rounded border cursor-ns-resize overflow-hidden"
              style={{
                backgroundColor: 'var(--reel-well)',
                borderColor: 'var(--reel-border)',
              }}
              title="Modulation Wheel"
            >
              <div
                className="absolute inset-x-0 bottom-0"
                style={{
                  height: `${preset.modWheel * 100}%`,
                  backgroundColor: `${accentB}38`,
                }}
              />
              <div
                className="absolute inset-x-0.5 h-1.5 rounded-xs"
                style={{
                  top: `calc(${(1 - preset.modWheel) * 100}% - 3px)`,
                  backgroundColor: accentB,
                  boxShadow: `0 0 6px ${accentB}`,
                }}
              />
            </div>
            <span className="text-[7px] font-mono leading-none" style={{ color: 'var(--reel-text-muted)' }}>
              MOD
            </span>
          </div>

          <AbleReelKnob
            label="GLIDE"
            value={preset.glideMs}
            min={0}
            max={2000}
            step={2}
            defaultValue={24}
            size={21}
            accentColor={accentCyan}
            formatValue={(v) => `${Math.round(v)}ms`}
            onChange={(v) => updatePreset({ glideMs: v })}
            targetId="glide_ms"
            modLinks={preset.modLinks}
            liveSourceValuesRef={liveSourceValuesRef}
            armedSource={armedSource}
            onAssignMod={handleAssignMod}
            onUpdateModLink={handleUpdateModLink}
            onRemoveModLink={handleRemoveModLink}
            registerModDotCallback={registerModDotCallback}
          />
        </div>

        {/* Interactive Velocity-Sensitive Keybed + QWERTY Toggle */}
        <div className="flex-1 min-w-[260px] flex items-center gap-1.5">
          <button
            type="button"
            data-testid="ablereel-qwerty-toggle"
            onClick={() => setQwertyEnabled((q) => !q)}
            className="px-2 py-1 rounded-md border text-[8px] font-mono flex items-center gap-1 cursor-pointer shrink-0 transition-colors hover:brightness-110"
            style={
              qwertyEnabled
                ? {
                    backgroundColor: `${accentA}24`,
                    borderColor: accentA,
                    color: isLightMode ? 'var(--reel-text)' : accentA,
                    fontWeight: 700,
                  }
                : {
                    backgroundColor: 'var(--reel-control)',
                    borderColor: 'var(--reel-border)',
                    color: 'var(--reel-text-muted)',
                  }
            }
            title="Enable/Disable QWERTY Computer Keyboard Notes (Z–M / Q–P)"
          >
            <Keyboard className="w-3 h-3" />
            <span className="hidden sm:inline">QWERTY</span>
          </button>

          <div
            data-testid="ablereel-keybed"
            className="relative flex-1 h-10 rounded-md overflow-hidden border flex select-none shadow-inner"
            style={{
              backgroundColor: 'var(--reel-well)',
              borderColor: 'var(--reel-border)',
            }}
            onPointerLeave={() => {
              activeKeyPitches.forEach((p) => releaseVisualNote(p));
            }}
          >
            {whiteKeys.map((wk) => {
              const isDown = activeKeyPitches.includes(wk.midi);
              return (
                <div
                  key={wk.midi}
                  data-testid={`ablereel-key-${wk.midi}`}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    const rect = e.currentTarget.getBoundingClientRect();
                    const vel = Math.round(
                      36 + Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)) * 91
                    );
                    triggerVisualNote(wk.midi, vel);
                  }}
                  onPointerEnter={(e) => {
                    if (e.buttons === 1) {
                      triggerVisualNote(wk.midi, 100);
                    }
                  }}
                  onPointerUp={() => releaseVisualNote(wk.midi)}
                  onPointerLeave={() => {
                    if (isDown) releaseVisualNote(wk.midi);
                  }}
                  className={`flex-1 h-full border-r last:border-r-0 border-black/35 flex items-end justify-center pb-0.5 text-[7px] font-mono cursor-pointer transition-colors ${
                    isDown ? 'font-bold' : 'hover:brightness-105'
                  }`}
                  style={
                    isDown
                      ? { backgroundColor: accentA, color: accentInk }
                      : {
                          background: 'linear-gradient(180deg, #dde7f2 0%, #f3f7fc 75%, #dbe5f0 100%)',
                          color: '#3a4a5a',
                        }
                  }
                >
                  {wk.midi % 12 === 0 ? wk.label : ''}
                </div>
              );
            })}

            {blackKeys.map((bk) => {
              const isDown = activeKeyPitches.includes(bk.midi);
              const whiteBefore = keys.filter((k) => !k.isBlack && k.midi < bk.midi).length;
              const leftPct = (whiteBefore / whiteKeys.length) * 100;
              const widthPct = (0.62 / whiteKeys.length) * 100;
              return (
                <div
                  key={bk.midi}
                  data-testid={`ablereel-key-${bk.midi}`}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    triggerVisualNote(bk.midi, 110);
                  }}
                  onPointerEnter={(e) => {
                    if (e.buttons === 1) triggerVisualNote(bk.midi, 104);
                  }}
                  onPointerUp={(e) => {
                    e.stopPropagation();
                    releaseVisualNote(bk.midi);
                  }}
                  onPointerLeave={() => {
                    if (isDown) releaseVisualNote(bk.midi);
                  }}
                  className="absolute top-0 h-[62%] rounded-b-sm border border-black/80 z-10 cursor-pointer transition-colors hover:brightness-115 shadow-sm"
                  style={{
                    left: `calc(${leftPct}% - ${widthPct / 2}%)`,
                    width: `${widthPct}%`,
                    background: isDown
                      ? accentB
                      : 'linear-gradient(180deg, #1b2432 0%, #0f151e 85%, #243042 100%)',
                  }}
                />
              );
            })}
          </div>
        </div>

        {/* 4 Assignable Performance Macros (Editable Labels + Mod Knobs) */}
        <div
          className="flex items-center gap-1.5 shrink-0 rounded-lg border px-1.5 py-0.5"
          style={{
            backgroundColor: 'var(--reel-well)',
            borderColor: 'var(--reel-border-subtle)',
          }}
        >
          {preset.macros.map((mac, idx) => (
            <div key={mac.id} className="flex flex-col items-center">
              <AbleReelKnob
                label={mac.label}
                value={mac.value}
                min={0}
                max={100}
                step={1}
                defaultValue={30}
                size={21}
                accentColor={idx === 0 ? accentA : idx === 1 ? accentB : idx === 2 ? accentWarm : accentMint}
                formatValue={(v) => `${Math.round(v)}%`}
                labelEditable
                onRenameLabel={(nextLbl) => {
                  const next = preset.macros.map((m, i) => (i === idx ? { ...m, label: nextLbl } : m)) as AbleReelPreset['macros'];
                  updatePreset({ macros: next });
                }}
                onChange={(val) => {
                  const next = preset.macros.map((m, i) => (i === idx ? { ...m, value: val } : m)) as AbleReelPreset['macros'];
                  updatePreset({ macros: next });
                }}
                testId={`ablereel-macro-${idx + 1}`}
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
