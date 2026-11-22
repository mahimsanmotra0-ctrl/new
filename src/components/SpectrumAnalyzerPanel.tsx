import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Camera,
  Crosshair,
  Eye,
  EyeOff,
  HelpCircle,
  Lock,
  Move,
  PanelBottom,
  PanelRight,
  PanelTop,
  RotateCcw,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import { AudioEngine } from '../audio/AudioEngine';
import { Track } from '../types/daw';
import {
  applySpectralBallistics,
  analyzeStereoLoudness,
  buildWaterfallColorLut,
  canvasXToFreq,
  canvasYToDb,
  computeMagnitudeSpectrumDb,
  computeSpectralCollisions,
  createLoudnessAccumulator,
  dbToCanvasY,
  detectMixHints,
  evaluateReferenceCurveDb,
  formatFrequencyLabel,
  freqToCanvasX,
  freqToNormX,
  freqToNoteInfo,
  MAX_SPECTRUM_HZ,
  MIN_SPECTRUM_HZ,
  MixHintBadge,
  sampleLogSpectrumPoints,
  SPECTRUM_COLOR_MODES,
  SPECTRUM_DB_RANGES,
  SPECTRUM_FREQ_RANGES,
  SPECTRUM_FREQUENCY_ZONES,
  SPECTRUM_HEAT_STOPS,
  SPECTRUM_MODES,
  SPECTRUM_REFERENCE_PRESETS,
  SPECTRUM_ZONE_TINTS,
  SpectrumChannelMode,
  SpectrumColorMode,
  SpectrumDbRangeId,
  SpectrumFftSize,
  SpectrumFreqRangeId,
  SpectrumModePreset,
  SpectrumReferenceCurveId,
  SpectrumViewMode,
} from '../utils/spectrumDsp';
import { hexToRgba } from '../utils/trackAppearance';

export type SpectrumTargetSource = 'master' | 'all' | string;
export type SpectrumPlacementMode = 'dock' | 'bottom-right' | 'top-ceiling' | 'floating';

interface SpectrumAnalyzerPanelProps {
  tracks: Track[];
  targetSourceId: SpectrumTargetSource;
  sourceSetting?: 'auto' | 'master' | 'all' | string;
  activeTrackId?: string;
  onChangeTargetSource: (sourceId: 'auto' | 'master' | 'all' | string) => void;
  isPlaying: boolean;
  placementMode?: SpectrumPlacementMode;
  onChangePlacementMode?: (mode: SpectrumPlacementMode) => void;
  showPlacementInRibbon?: boolean;
}

const LOG_POINTS = 240;
const MAX_RING = 8192;

const ALL_FREQ_TICKS = [
  20, 30, 40, 50, 60, 80, 100, 150, 200, 300, 400, 500, 700, 1000, 1500, 2000, 3000, 5000, 7000,
  10000, 15000, 20000,
];

function formatFreqTick(hz: number): string {
  if (hz >= 1000) return `${hz / 1000}k`;
  return String(hz);
}

const SLOPE_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 4.5, label: '4.5 dB/oct' },
  { value: 3.0, label: '3.0 dB/oct' },
  { value: 0, label: '0 dB/oct Flat' },
  { value: 6.0, label: '6.0 dB/oct' },
];

export const SpectrumAnalyzerPanel: React.FC<SpectrumAnalyzerPanelProps> = ({
  tracks,
  targetSourceId,
  sourceSetting,
  activeTrackId,
  onChangeTargetSource,
  isPlaying,
  placementMode = 'dock',
  onChangePlacementMode,
  showPlacementInRibbon = true,
}) => {
  const audioEngine = useMemo(() => AudioEngine.getInstance(), []);
  const panelRootRef = useRef<HTMLDivElement | null>(null);
  const [panelDims, setPanelDims] = useState<{ width: number; height: number }>({
    width: 960,
    height: 280,
  });
  const isCompactWidth = panelDims.width < 680;
  const isCeilingMode = placementMode === 'top-ceiling';
  const isUltraShort = isCeilingMode && panelDims.height < 120;
  const isShortHeight = panelDims.height < 185 || isCeilingMode;
  const isAllTracksMode = targetSourceId === 'all';
  const prevSingleSourceRef = useRef<string>('master');

  useEffect(() => {
    const curSetting = sourceSetting ?? targetSourceId;
    if (curSetting && curSetting !== 'all') {
      prevSingleSourceRef.current = curSetting;
    }
  }, [sourceSetting, targetSourceId]);

  const tracksMetaRef = useRef<Array<{ id: string; name: string; color: string; mute: boolean }>>([]);
  useEffect(() => {
    tracksMetaRef.current = tracks.map((t) => ({
      id: t.id,
      name: t.name,
      color: t.color || '#57d99f',
      mute: Boolean(t.mute),
    }));
  }, [tracks]);

  const allTracksPoolRef = useRef<
    Map<
      string,
      {
        bins: Float32Array;
        target: Float32Array;
        smoothed: Float32Array;
        peakHold: Float32Array;
      }
    >
  >(new Map());

  const [underlaySourceId, setUnderlaySourceId] = useState<string>('none');
  const [modePreset, setModePreset] = useState<SpectrumModePreset>('high-res');
  const [slopeDbPerOct, setSlopeDbPerOct] = useState<number>(4.5);
  const [channelMode, setChannelMode] = useState<SpectrumChannelMode>('stereo');
  const [colorMode, setColorMode] = useState<SpectrumColorMode>('theme');
  const [viewMode, setViewMode] = useState<SpectrumViewMode>('curve');
  const [freqRangeId, setFreqRangeId] = useState<SpectrumFreqRangeId | 'custom'>('full');
  const [freqWindow, setFreqWindow] = useState<{ minHz: number; maxHz: number }>({
    minHz: MIN_SPECTRUM_HZ,
    maxHz: MAX_SPECTRUM_HZ,
  });
  const [dbRangeId, setDbRangeId] = useState<SpectrumDbRangeId>('mixing');
  const [refCurveId, setRefCurveId] = useState<SpectrumReferenceCurveId>('none');
  const [hasSnapshot, setHasSnapshot] = useState<boolean>(false);
  const [showSnapshot, setShowSnapshot] = useState<boolean>(false);

  const [smoothing, setSmoothing] = useState<number>(SPECTRUM_MODES['high-res'].defaultSmoothing);
  const [showPeakHold, setShowPeakHold] = useState<boolean>(true);
  const [isFrozen, setIsFrozen] = useState<boolean>(false);
  const [showZones, setShowZones] = useState<boolean>(true);
  const [showHints, setShowHints] = useState<boolean>(true);
  const [showMeters, setShowMeters] = useState<boolean>(true);
  const [soloSweepArmed, setSoloSweepArmed] = useState<boolean>(false);
  const [copiedLabel, setCopiedLabel] = useState<string | null>(null);
  const [mixHints, setMixHints] = useState<MixHintBadge[]>([]);

  const canvasContainerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const goniometerCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const fillLayerCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const waterfallCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const waterfallRowImgRef = useRef<ImageData | null>(null);
  const waterfallLutRef = useMemo(() => buildWaterfallColorLut(), []);

  const canvasDimsRef = useRef<{ width: number; height: number; dpr: number }>({
    width: 960,
    height: 220,
    dpr: 1,
  });

  // Direct DOM refs for 60 FPS crosshair & 20 Hz metering without React re-render overhead
  const crosshairHudRef = useRef<HTMLDivElement | null>(null);
  const sweepHudRef = useRef<HTMLDivElement | null>(null);
  const clashBadgeElRef = useRef<HTMLSpanElement | null>(null);
  const samplePeakElRef = useRef<HTMLSpanElement | null>(null);
  const truePeakElRef = useRef<HTMLSpanElement | null>(null);
  const rmsElRef = useRef<HTMLSpanElement | null>(null);
  const lufsElRef = useRef<HTMLSpanElement | null>(null);
  const corrValueElRef = useRef<HTMLSpanElement | null>(null);
  const corrBarElRef = useRef<HTMLDivElement | null>(null);
  const clipBadgeElRef = useRef<HTMLButtonElement | null>(null);

  const hoverRef = useRef<{ active: boolean; x: number; y: number; freqHz: number; db: number }>({
    active: false,
    x: 0,
    y: 0,
    freqHz: 1000,
    db: -48,
  });

  const soloSweepRef = useRef<{ active: boolean; freqHz: number }>({
    active: false,
    freqHz: 1000,
  });

  const loudnessAccRef = useRef(createLoudnessAccumulator());
  const freezeTriggerRef = useRef<boolean>(false);
  const resetTriggerRef = useRef<boolean>(false);
  const snapshotTriggerRef = useRef<boolean>(false);

  // Sync DAW theme accent colors without polling inside the 60 FPS loop
  const themeAccentsRef = useRef<{ accent: string; accent2: string }>({
    accent: '#57d99f',
    accent2: '#9be28f',
  });

  useEffect(() => {
    const syncThemeAccents = () => {
      if (typeof window === 'undefined') return;
      const styles = getComputedStyle(document.documentElement);
      const a1 = styles.getPropertyValue('--daw-accent').trim();
      const a2 = styles.getPropertyValue('--daw-accent-2').trim();
      themeAccentsRef.current = {
        accent: /^#[0-9a-f]{6}$/i.test(a1) ? a1 : '#57d99f',
        accent2: /^#[0-9a-f]{6}$/i.test(a2) ? a2 : '#9be28f',
      };
    };
    syncThemeAccents();
    const observer = new MutationObserver(syncThemeAccents);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['style', 'data-daw-theme', 'data-color-mode', 'class'],
    });
    return () => observer.disconnect();
  }, []);

  // Pre-allocated zero-GC typed workspaces for 60 FPS canvas loop
  const workspaceRef = useRef({
    leftRing: new Float32Array(MAX_RING) as Float32Array<ArrayBuffer>,
    rightRing: new Float32Array(MAX_RING) as Float32Array<ArrayBuffer>,
    midBuf: new Float32Array(MAX_RING),
    sideBuf: new Float32Array(MAX_RING),
    underlayLeftRing: new Float32Array(MAX_RING) as Float32Array<ArrayBuffer>,
    underlayRightRing: new Float32Array(MAX_RING) as Float32Array<ArrayBuffer>,
    underlayMix: new Float32Array(MAX_RING),
    reScratch: new Float32Array(MAX_RING),
    imScratch: new Float32Array(MAX_RING),
    binsPrimary: new Float32Array(MAX_RING / 2 + 1),
    binsSecondary: new Float32Array(MAX_RING / 2 + 1),
    binsUnderlay: new Float32Array(MAX_RING / 2 + 1),
    snapshotBinsDb: new Float32Array(MAX_RING / 2 + 1).fill(-105),
    snapshotSampleRate: 48000,
    snapshotFftSize: 8192 as SpectrumFftSize,
    freqs: new Float32Array(LOG_POINTS),
    targetPrimary: new Float32Array(LOG_POINTS),
    smoothedPrimary: new Float32Array(LOG_POINTS).fill(-105),
    peakHoldPrimary: new Float32Array(LOG_POINTS).fill(-105),
    frozenPrimary: new Float32Array(LOG_POINTS).fill(-105),
    targetSecondary: new Float32Array(LOG_POINTS),
    smoothedSecondary: new Float32Array(LOG_POINTS).fill(-105),
    peakHoldSecondary: new Float32Array(LOG_POINTS).fill(-105),
    frozenSecondary: new Float32Array(LOG_POINTS).fill(-105),
    targetUnderlay: new Float32Array(LOG_POINTS),
    smoothedUnderlay: new Float32Array(LOG_POINTS).fill(-105),
    underlayPeakDummy: new Float32Array(LOG_POINTS).fill(-105),
    snapshotResampledDb: new Float32Array(LOG_POINTS).fill(-105),
    refCurveDb: new Float32Array(LOG_POINTS).fill(-105),
    clashScores: new Float32Array(LOG_POINTS),
    overlapDb: new Float32Array(LOG_POINTS),
    hasFrozenSnapshot: false,
    hasCapturedSnapshot: false,
    lastZoomSig: '20:20000',
  });

  const selectedTrackObj = useMemo(
    () =>
      targetSourceId === 'master' || targetSourceId === 'all'
        ? null
        : tracks.find((t) => t.id === targetSourceId) || null,
    [tracks, targetSourceId]
  );

  const activeTrackObj = useMemo(
    () => (activeTrackId ? tracks.find((t) => t.id === activeTrackId) || null : null),
    [tracks, activeTrackId]
  );

  const effectiveSourceSelectValue = sourceSetting ?? targetSourceId;

  const underlayTrackObj = useMemo(
    () =>
      underlaySourceId === 'none' || underlaySourceId === 'master'
        ? null
        : tracks.find((t) => t.id === underlaySourceId) || null,
    [tracks, underlaySourceId]
  );

  const liveSettingsRef = useRef({
    targetSourceId,
    underlaySourceId,
    modePreset,
    slopeDbPerOct,
    channelMode,
    colorMode,
    viewMode,
    minHz: freqWindow.minHz,
    maxHz: freqWindow.maxHz,
    minDb: SPECTRUM_DB_RANGES[dbRangeId].minDb,
    maxDb: SPECTRUM_DB_RANGES[dbRangeId].maxDb,
    dbGridLines: SPECTRUM_DB_RANGES[dbRangeId].gridLines,
    refCurveId,
    showSnapshot,
    smoothing,
    showPeakHold,
    isFrozen,
    showZones,
    showHints,
    showMeters,
  });

  useEffect(() => {
    const dbRange = SPECTRUM_DB_RANGES[dbRangeId];
    liveSettingsRef.current = {
      targetSourceId,
      underlaySourceId,
      modePreset,
      slopeDbPerOct,
      channelMode,
      colorMode,
      viewMode,
      minHz: freqWindow.minHz,
      maxHz: freqWindow.maxHz,
      minDb: dbRange.minDb,
      maxDb: dbRange.maxDb,
      dbGridLines: dbRange.gridLines,
      refCurveId,
      showSnapshot,
      smoothing,
      showPeakHold,
      isFrozen,
      showZones,
      showHints,
      showMeters,
    };
  }, [
    targetSourceId,
    underlaySourceId,
    modePreset,
    slopeDbPerOct,
    channelMode,
    colorMode,
    viewMode,
    freqWindow.minHz,
    freqWindow.maxHz,
    dbRangeId,
    refCurveId,
    showSnapshot,
    smoothing,
    showPeakHold,
    isFrozen,
    showZones,
    showHints,
    showMeters,
  ]);

  // Register inspected tracks so synth voices route through per-track WebAudio nodes & taps
  useEffect(() => {
    const inspected: string[] = [];
    if (targetSourceId === 'all') {
      for (const trk of tracks) {
        if (!trk.mute) inspected.push(trk.id);
      }
    } else if (targetSourceId !== 'master') {
      inspected.push(targetSourceId);
    }
    if (
      underlaySourceId !== 'none' &&
      underlaySourceId !== 'master' &&
      underlaySourceId !== 'all' &&
      !inspected.includes(underlaySourceId)
    ) {
      inspected.push(underlaySourceId);
    }
    audioEngine.setSpectrumInspectedTracks(inspected);
    return () => {
      audioEngine.setSpectrumInspectedTracks([]);
    };
  }, [audioEngine, targetSourceId, underlaySourceId, tracks]);

  // Ensure valid source if targeted track was deleted
  useEffect(() => {
    if (
      targetSourceId !== 'master' &&
      targetSourceId !== 'all' &&
      !tracks.some((t) => t.id === targetSourceId)
    ) {
      onChangeTargetSource('master');
    }
    if (
      underlaySourceId !== 'none' &&
      underlaySourceId !== 'master' &&
      !tracks.some((t) => t.id === underlaySourceId)
    ) {
      setUnderlaySourceId('none');
    }
  }, [tracks, targetSourceId, underlaySourceId, onChangeTargetSource]);

  const handleReset = useCallback(() => {
    loudnessAccRef.current = createLoudnessAccumulator();
    resetTriggerRef.current = true;
    setMixHints([]);
  }, []);

  const handleToggleFreeze = useCallback(() => {
    setIsFrozen((prev) => {
      const next = !prev;
      if (next) {
        freezeTriggerRef.current = true;
      } else {
        workspaceRef.current.hasFrozenSnapshot = false;
      }
      return next;
    });
  }, []);

  const handleCaptureSnapshot = useCallback(() => {
    snapshotTriggerRef.current = true;
    setHasSnapshot(true);
    setShowSnapshot(true);
    setCopiedLabel('Captured Before Snapshot');
    window.setTimeout(() => setCopiedLabel(null), 1500);
  }, []);

  const handleClearSnapshot = useCallback(() => {
    workspaceRef.current.hasCapturedSnapshot = false;
    setHasSnapshot(false);
    setShowSnapshot(false);
  }, []);

  const handleExportSnapshotPng = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const out = document.createElement('canvas');
    out.width = canvas.width;
    out.height = canvas.height;
    const octx = out.getContext('2d');
    if (!octx) return;

    octx.fillStyle = '#0c100e';
    octx.fillRect(0, 0, out.width, out.height);
    octx.drawImage(canvas, 0, 0);

    const link = document.createElement('a');
    const sourceSlug = (selectedTrackObj?.name || 'master')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-');
    link.download = `ablemini-spectrum-${sourceSlug}-${Date.now()}.png`;
    link.href = out.toDataURL('image/png');
    link.click();

    setCopiedLabel('Exported Spectrum PNG');
    window.setTimeout(() => setCopiedLabel(null), 1600);
  }, [selectedTrackObj?.name]);

  const handleSelectMode = useCallback((nextMode: SpectrumModePreset) => {
    setModePreset(nextMode);
    setSmoothing(SPECTRUM_MODES[nextMode].defaultSmoothing);
    resetTriggerRef.current = true;
  }, []);

  const handleSelectFreqRange = useCallback((id: SpectrumFreqRangeId) => {
    const preset = SPECTRUM_FREQ_RANGES[id];
    setFreqRangeId(id);
    setFreqWindow({ minHz: preset.minHz, maxHz: preset.maxHz });
  }, []);

  // Track overall panel size for compact layout adaptation in Side-Right / Ceiling / Floating modes
  useEffect(() => {
    const root = panelRootRef.current;
    if (!root) return;
    const syncDims = () => {
      const rect = root.getBoundingClientRect();
      setPanelDims((prev) =>
        Math.abs(prev.width - rect.width) > 4 || Math.abs(prev.height - rect.height) > 4
          ? { width: Math.round(rect.width), height: Math.round(rect.height) }
          : prev
      );
    };
    syncDims();
    const observer = new ResizeObserver(syncDims);
    observer.observe(root);
    return () => observer.disconnect();
  }, []);

  // ResizeObserver for crisp HiDPI canvas sizing
  useEffect(() => {
    const container = canvasContainerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(200, Math.floor(rect.width));
      const height = Math.max(52, Math.floor(rect.height));
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvasDimsRef.current = { width, height, dpr };
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  // Clean up solo sweep listeners if unmounted or window loses focus
  useEffect(() => {
    const releaseAll = () => {
      if (soloSweepRef.current.active) {
        soloSweepRef.current.active = false;
        audioEngine.setSpectrumSoloSweep(false, soloSweepRef.current.freqHz);
        if (sweepHudRef.current) sweepHudRef.current.style.opacity = '0';
      }
    };
    window.addEventListener('mouseup', releaseAll);
    window.addEventListener('blur', releaseAll);
    return () => {
      window.removeEventListener('mouseup', releaseAll);
      window.removeEventListener('blur', releaseAll);
      releaseAll();
    };
  }, [audioEngine]);

  // 60 FPS decoupled canvas + DSP ring-buffer sampling loop
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let lastMeterDomUpdate = 0;
    let lastHintUpdate = 0;
    let lastHintSig = '';

    const traceCurvePath = (
      ctx: CanvasRenderingContext2D,
      freqs: Float32Array,
      valuesDb: Float32Array,
      width: number,
      curveHeight: number,
      minHz: number,
      maxHz: number,
      minDb: number,
      maxDb: number
    ) => {
      ctx.beginPath();
      const len = LOG_POINTS;
      let prevX = freqToCanvasX(freqs[0], width, minHz, maxHz);
      let prevY = dbToCanvasY(valuesDb[0], curveHeight, minDb, maxDb);
      ctx.moveTo(prevX, prevY);

      for (let i = 1; i < len; i++) {
        const x = freqToCanvasX(freqs[i], width, minHz, maxHz);
        const y = dbToCanvasY(valuesDb[i], curveHeight, minDb, maxDb);
        const midX = (prevX + x) * 0.5;
        const midY = (prevY + y) * 0.5;
        ctx.quadraticCurveTo(prevX, prevY, midX, midY);
        prevX = x;
        prevY = y;
      }
      ctx.lineTo(prevX, prevY);
    };

    const drawCurve = (
      ctx: CanvasRenderingContext2D,
      freqs: Float32Array,
      valuesDb: Float32Array,
      width: number,
      curveHeight: number,
      minHz: number,
      maxHz: number,
      minDb: number,
      maxDb: number,
      strokeColor: string | CanvasGradient,
      fillStyle: string | CanvasGradient | null,
      lineWidth: number = 1.5,
      dashPattern?: number[],
      glow?: { color: string; blur: number }
    ) => {
      ctx.save();
      if (dashPattern && dashPattern.length > 0) ctx.setLineDash(dashPattern);

      if (fillStyle) {
        traceCurvePath(ctx, freqs, valuesDb, width, curveHeight, minHz, maxHz, minDb, maxDb);
        ctx.lineTo(width, curveHeight + 2);
        ctx.lineTo(0, curveHeight + 2);
        ctx.closePath();
        ctx.fillStyle = fillStyle;
        ctx.fill();
      }

      traceCurvePath(ctx, freqs, valuesDb, width, curveHeight, minHz, maxHz, minDb, maxDb);
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = lineWidth;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      if (glow) {
        ctx.shadowColor = glow.color;
        ctx.shadowBlur = glow.blur;
      }
      ctx.stroke();
      ctx.restore();
    };

    const drawZoneTintedFill = (
      ctx: CanvasRenderingContext2D,
      freqs: Float32Array,
      valuesDb: Float32Array,
      width: number,
      curveHeight: number,
      dpr: number,
      minHz: number,
      maxHz: number,
      minDb: number,
      maxDb: number
    ) => {
      let layer = fillLayerCanvasRef.current;
      if (!layer) {
        layer = document.createElement('canvas');
        fillLayerCanvasRef.current = layer;
      }
      const targetW = Math.max(1, Math.floor(width * dpr));
      const targetH = Math.max(1, Math.floor(curveHeight * dpr));
      if (layer.width !== targetW || layer.height !== targetH) {
        layer.width = targetW;
        layer.height = targetH;
      }
      const lctx = layer.getContext('2d');
      if (!lctx) return;

      lctx.save();
      lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      lctx.clearRect(0, 0, width, curveHeight);

      const hGrad = lctx.createLinearGradient(0, 0, width, 0);
      for (const stop of SPECTRUM_ZONE_TINTS) {
        hGrad.addColorStop(freqToNormX(stop.hz, minHz, maxHz), stop.fill);
      }
      traceCurvePath(lctx, freqs, valuesDb, width, curveHeight, minHz, maxHz, minDb, maxDb);
      lctx.lineTo(width, curveHeight + 2);
      lctx.lineTo(0, curveHeight + 2);
      lctx.closePath();
      lctx.fillStyle = hGrad;
      lctx.fill();

      lctx.globalCompositeOperation = 'destination-in';
      const vMask = lctx.createLinearGradient(0, 0, 0, curveHeight);
      vMask.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
      vMask.addColorStop(0.55, 'rgba(255, 255, 255, 0.58)');
      vMask.addColorStop(1, 'rgba(255, 255, 255, 0.08)');
      lctx.fillStyle = vMask;
      lctx.fillRect(0, 0, width, curveHeight);
      lctx.restore();

      ctx.save();
      ctx.drawImage(layer, 0, 0, width, curveHeight);
      ctx.restore();
    };

    const tick = (now: number) => {
      const dtSec = Math.min(0.1, Math.max(0.004, (now - lastTime) / 1000));
      lastTime = now;

      const cfg = liveSettingsRef.current;
      const fftSize = SPECTRUM_MODES[cfg.modePreset].fftSize;
      const ws = workspaceRef.current;

      // 1. Read non-blocking audio ring buffers into preallocated scratch arrays
      const primaryAudioSourceId = cfg.targetSourceId === 'all' ? 'master' : cfg.targetSourceId;
      const { sampleRate } = audioEngine.readStereoSpectrumTimeDomain(
        primaryAudioSourceId,
        ws.leftRing,
        ws.rightRing
      );
      const tailOffset = MAX_RING - fftSize;
      const leftSlice = ws.leftRing.subarray(tailOffset, MAX_RING);
      const rightSlice = ws.rightRing.subarray(tailOffset, MAX_RING);

      const hasSecondary = cfg.channelMode === 'mid-side' || cfg.channelMode === 'left-right';
      if (cfg.channelMode === 'mid-side') {
        for (let i = 0; i < fftSize; i++) {
          const l = leftSlice[i];
          const r = rightSlice[i];
          ws.midBuf[i] = 0.5 * (l + r);
          ws.sideBuf[i] = 0.5 * (l - r);
        }
        computeMagnitudeSpectrumDb(
          ws.midBuf.subarray(0, fftSize),
          fftSize,
          ws.reScratch,
          ws.imScratch,
          ws.binsPrimary
        );
        computeMagnitudeSpectrumDb(
          ws.sideBuf.subarray(0, fftSize),
          fftSize,
          ws.reScratch,
          ws.imScratch,
          ws.binsSecondary
        );
      } else if (cfg.channelMode === 'left-right') {
        computeMagnitudeSpectrumDb(leftSlice, fftSize, ws.reScratch, ws.imScratch, ws.binsPrimary);
        computeMagnitudeSpectrumDb(rightSlice, fftSize, ws.reScratch, ws.imScratch, ws.binsSecondary);
      } else {
        computeMagnitudeSpectrumDb(leftSlice, fftSize, ws.reScratch, ws.imScratch, ws.binsPrimary);
        computeMagnitudeSpectrumDb(rightSlice, fftSize, ws.reScratch, ws.imScratch, ws.binsSecondary);
        const binCount = (fftSize >>> 1) + 1;
        for (let b = 0; b < binCount; b++) {
          const lDb = ws.binsPrimary[b];
          const rDb = ws.binsSecondary[b];
          ws.binsPrimary[b] = Math.max(lDb, rDb) * 0.72 + ((lDb + rDb) * 0.5) * 0.28;
        }
      }

      const zoomSig = `${cfg.minHz.toFixed(1)}:${cfg.maxHz.toFixed(1)}`;
      const zoomChanged = ws.lastZoomSig !== zoomSig;
      ws.lastZoomSig = zoomSig;

      const resetFlag = resetTriggerRef.current || zoomChanged;
      resetTriggerRef.current = false;

      sampleLogSpectrumPoints({
        binsDb: ws.binsPrimary,
        sampleRate,
        fftSize,
        pointCount: LOG_POINTS,
        slopeDbPerOct: cfg.slopeDbPerOct,
        outDb: ws.targetPrimary,
        outFreqs: ws.freqs,
        minHz: cfg.minHz,
        maxHz: cfg.maxHz,
      });

      applySpectralBallistics({
        targetDb: ws.targetPrimary,
        smoothedDb: ws.smoothedPrimary,
        peakHoldDb: ws.peakHoldPrimary,
        smoothing: zoomChanged ? 0 : cfg.smoothing,
        dtSec,
        resetPeak: resetFlag,
      });

      if (hasSecondary) {
        sampleLogSpectrumPoints({
          binsDb: ws.binsSecondary,
          sampleRate,
          fftSize,
          pointCount: LOG_POINTS,
          slopeDbPerOct: cfg.slopeDbPerOct,
          outDb: ws.targetSecondary,
          minHz: cfg.minHz,
          maxHz: cfg.maxHz,
        });
        applySpectralBallistics({
          targetDb: ws.targetSecondary,
          smoothedDb: ws.smoothedSecondary,
          peakHoldDb: ws.peakHoldSecondary,
          smoothing: zoomChanged ? 0 : cfg.smoothing,
          dtSec,
          resetPeak: resetFlag,
        });
      }

      const hasUnderlay = cfg.underlaySourceId !== 'none' && cfg.underlaySourceId !== cfg.targetSourceId;
      if (hasUnderlay) {
        const uRes = audioEngine.readStereoSpectrumTimeDomain(
          cfg.underlaySourceId,
          ws.underlayLeftRing,
          ws.underlayRightRing
        );
        const uL = ws.underlayLeftRing.subarray(tailOffset, MAX_RING);
        const uR = ws.underlayRightRing.subarray(tailOffset, MAX_RING);
        for (let i = 0; i < fftSize; i++) {
          ws.underlayMix[i] = 0.5 * (uL[i] + uR[i]);
        }
        computeMagnitudeSpectrumDb(
          ws.underlayMix.subarray(0, fftSize),
          fftSize,
          ws.reScratch,
          ws.imScratch,
          ws.binsUnderlay
        );
        sampleLogSpectrumPoints({
          binsDb: ws.binsUnderlay,
          sampleRate: uRes.sampleRate,
          fftSize,
          pointCount: LOG_POINTS,
          slopeDbPerOct: cfg.slopeDbPerOct,
          outDb: ws.targetUnderlay,
          minHz: cfg.minHz,
          maxHz: cfg.maxHz,
        });
        applySpectralBallistics({
          targetDb: ws.targetUnderlay,
          smoothedDb: ws.smoothedUnderlay,
          peakHoldDb: ws.underlayPeakDummy,
          smoothing: zoomChanged ? 0 : cfg.smoothing,
          dtSec,
          resetPeak: resetFlag,
        });
      }

      if (freezeTriggerRef.current) {
        freezeTriggerRef.current = false;
        ws.frozenPrimary.set(ws.smoothedPrimary);
        ws.frozenSecondary.set(ws.smoothedSecondary);
        ws.hasFrozenSnapshot = true;
      }

      if (snapshotTriggerRef.current) {
        snapshotTriggerRef.current = false;
        ws.snapshotBinsDb.set(ws.binsPrimary);
        ws.snapshotSampleRate = sampleRate;
        ws.snapshotFftSize = fftSize;
        ws.hasCapturedSnapshot = true;
      }

      // 2. Loudness, True Peak, Correlation & Mix Hints
      const meterSliceLen = Math.min(2048, fftSize);
      const mOff = MAX_RING - meterSliceLen;
      const metrics = analyzeStereoLoudness(
        ws.leftRing.subarray(mOff, MAX_RING),
        ws.rightRing.subarray(mOff, MAX_RING),
        loudnessAccRef.current
      );

      if (now - lastMeterDomUpdate >= 50) {
        lastMeterDomUpdate = now;
        if (samplePeakElRef.current) {
          samplePeakElRef.current.textContent =
            metrics.samplePeakDb <= -89 ? '-∞' : metrics.samplePeakDb.toFixed(1);
        }
        if (truePeakElRef.current) {
          truePeakElRef.current.textContent =
            metrics.truePeakDb <= -89 ? '-∞' : metrics.truePeakDb.toFixed(1);
          truePeakElRef.current.style.color = metrics.clipped ? '#fb7185' : '#e6ece9';
        }
        if (rmsElRef.current) {
          rmsElRef.current.textContent = metrics.rmsDb <= -89 ? '-∞' : metrics.rmsDb.toFixed(1);
        }
        if (lufsElRef.current) {
          lufsElRef.current.textContent =
            metrics.integratedLufs <= -69 ? '-∞' : metrics.integratedLufs.toFixed(1);
        }
        if (corrValueElRef.current) {
          corrValueElRef.current.textContent = `${metrics.correlation >= 0 ? '+' : ''}${metrics.correlation.toFixed(2)}`;
          corrValueElRef.current.style.color =
            metrics.correlation < 0 ? '#fb7185' : metrics.correlation < 0.25 ? '#f59e0b' : '#57d99f';
        }
        if (corrBarElRef.current) {
          const c = metrics.correlation;
          const pct = Math.abs(c) * 50;
          corrBarElRef.current.style.left = c >= 0 ? '50%' : `${50 - pct}%`;
          corrBarElRef.current.style.width = `${Math.max(2, pct)}%`;
          corrBarElRef.current.style.backgroundColor =
            c < 0 ? '#fb7185' : c < 0.25 ? '#f59e0b' : '#57d99f';
        }
        if (clipBadgeElRef.current) {
          clipBadgeElRef.current.dataset.clipped = metrics.clipped ? 'true' : 'false';
          clipBadgeElRef.current.style.borderColor = metrics.clipped
            ? 'rgba(244, 63, 94, 0.85)'
            : 'rgba(255, 255, 255, 0.1)';
          clipBadgeElRef.current.style.backgroundColor = metrics.clipped
            ? 'rgba(244, 63, 94, 0.22)'
            : 'rgba(255, 255, 255, 0.04)';
          clipBadgeElRef.current.style.color = metrics.clipped ? '#fda4af' : '#6c7d74';
        }
      }

      if (cfg.showHints && now - lastHintUpdate >= 260) {
        lastHintUpdate = now;
        const nextHints = detectMixHints({
          smoothedDb: ws.smoothedPrimary,
          freqs: ws.freqs,
          slopeDbPerOct: cfg.slopeDbPerOct,
          correlation: metrics.correlation,
        });
        const nextSig = nextHints.map((h) => h.id).join('|');
        if (nextSig !== lastHintSig) {
          lastHintSig = nextSig;
          setMixHints(nextHints);
        }
      } else if (!cfg.showHints && lastHintSig !== '') {
        lastHintSig = '';
        setMixHints([]);
      }

      // 3. Draw Mini Stereo Phase Scope (Goniometer) in bottom metering strip
      const gCanvas = goniometerCanvasRef.current;
      if (gCanvas && cfg.showMeters) {
        const gctx = gCanvas.getContext('2d');
        if (gctx) {
          const gw = gCanvas.width;
          const gh = gCanvas.height;
          gctx.fillStyle = 'rgba(9, 13, 11, 0.36)';
          gctx.fillRect(0, 0, gw, gh);

          const cx = gw * 0.5;
          const cy = gh * 0.5;
          // L / R +45° / -45° reference axes
          gctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
          gctx.lineWidth = 1;
          gctx.beginPath();
          gctx.moveTo(2, 2);
          gctx.lineTo(gw - 2, gh - 2);
          gctx.moveTo(gw - 2, 2);
          gctx.lineTo(2, gh - 2);
          gctx.stroke();

          const gLen = 160;
          const gStart = MAX_RING - gLen;
          let maxAbs = 0.002;
          for (let i = 0; i < gLen; i++) {
            const al = Math.abs(ws.leftRing[gStart + i]);
            const ar = Math.abs(ws.rightRing[gStart + i]);
            if (al > maxAbs) maxAbs = al;
            if (ar > maxAbs) maxAbs = ar;
          }
          const scale = maxAbs > 0.01 ? 0.85 / maxAbs : 1;
          const radX = gw * 0.44;
          const radY = gh * 0.44;

          gctx.strokeStyle =
            metrics.correlation < 0
              ? 'rgba(251, 113, 133, 0.85)'
              : metrics.correlation < 0.25
              ? 'rgba(251, 191, 36, 0.85)'
              : 'rgba(87, 217, 159, 0.85)';
          gctx.lineWidth = 1.1;
          gctx.beginPath();
          for (let i = 0; i < gLen; i += 2) {
            const l = ws.leftRing[gStart + i] * scale;
            const r = ws.rightRing[gStart + i] * scale;
            const sx = (l - r) * 0.7071;
            const my = (l + r) * 0.7071;
            const px = cx + sx * radX;
            const py = cy - my * radY;
            if (i === 0) gctx.moveTo(px, py);
            else gctx.lineTo(px, py);
          }
          gctx.stroke();
        }
      }

      // 4. Draw Main Spectrum / Waterfall / Hybrid Canvas at 60 FPS
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const { width, height, dpr } = canvasDimsRef.current;
          const curveHeight =
            cfg.viewMode === 'curve'
              ? height
              : cfg.viewMode === 'waterfall'
              ? 0
              : Math.floor(height * 0.56);
          const waterfallTop = cfg.viewMode === 'hybrid' ? curveHeight + 1 : 0;
          const waterfallHeight =
            cfg.viewMode === 'curve' ? 0 : Math.max(0, height - waterfallTop);

          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, width, height);

          ctx.fillStyle = 'rgba(10, 14, 12, 0.22)';
          ctx.fillRect(0, 0, width, height);

          // ---- CURVE SECTION (Curve or Hybrid top) ----
          if (curveHeight > 0) {
            ctx.save();
            ctx.beginPath();
            ctx.rect(0, 0, width, curveHeight);
            ctx.clip();

            const isMiniHeight = curveHeight < 86;

            // Frequency Zones subtle bands & top labels
            if (cfg.showZones && !isMiniHeight) {
              ctx.save();
              ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
              ctx.textBaseline = 'top';
              SPECTRUM_FREQUENCY_ZONES.forEach((zone, idx) => {
                if (zone.maxHz < cfg.minHz || zone.minHz > cfg.maxHz) return;
                const zMin = Math.max(cfg.minHz, zone.minHz);
                const zMax = Math.min(cfg.maxHz, zone.maxHz);
                const x0 = freqToCanvasX(zMin, width, cfg.minHz, cfg.maxHz);
                const x1 = freqToCanvasX(zMax, width, cfg.minHz, cfg.maxHz);
                const zoneTint = SPECTRUM_ZONE_TINTS.find((z) => z.zoneId === zone.id);
                if (cfg.colorMode === 'zones' && zoneTint) {
                  ctx.fillStyle = hexToRgba(zoneTint.stroke, 0.045);
                  ctx.fillRect(x0, 0, x1 - x0, curveHeight);
                } else if (idx % 2 === 1) {
                  ctx.fillStyle = 'rgba(255, 255, 255, 0.018)';
                  ctx.fillRect(x0, 0, x1 - x0, curveHeight);
                }
                if (zone.minHz > cfg.minHz) {
                  ctx.strokeStyle =
                    cfg.colorMode === 'zones' && zoneTint
                      ? hexToRgba(zoneTint.stroke, 0.2)
                      : 'rgba(255, 255, 255, 0.06)';
                  ctx.lineWidth = 1;
                  ctx.beginPath();
                  ctx.moveTo(x0, 0);
                  ctx.lineTo(x0, curveHeight);
                  ctx.stroke();
                }
                if (x1 - x0 > 42) {
                  ctx.fillStyle =
                    cfg.colorMode === 'zones' && zoneTint
                      ? hexToRgba(zoneTint.stroke, 0.85)
                      : 'rgba(165, 181, 173, 0.56)';
                  ctx.fillText(zone.label, x0 + 6, 5);
                }
              });
              ctx.restore();
            }

            // Horizontal dB Grid Lines (dynamic for Mixing -90..0 vs Mastering -36..0)
            ctx.save();
            ctx.font = '500 9px ui-monospace, SFMono-Regular, Menlo, monospace';
            ctx.textBaseline = 'middle';
            for (const db of cfg.dbGridLines) {
              if (isMiniHeight && db !== 0 && db !== -24 && db !== -48 && db !== -72) continue;
              const y = Math.round(dbToCanvasY(db, curveHeight, cfg.minDb, cfg.maxDb)) + 0.5;
              if (y < 6 || y > curveHeight - 5) continue;
              ctx.strokeStyle =
                db === 0
                  ? 'rgba(244, 63, 94, 0.32)'
                  : db === -12 || db === -24 || db === -48
                  ? 'rgba(255, 255, 255, 0.08)'
                  : 'rgba(255, 255, 255, 0.04)';
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.moveTo(0, y);
              ctx.lineTo(width, y);
              ctx.stroke();

              ctx.fillStyle = 'rgba(142, 158, 149, 0.72)';
              ctx.fillText(`${db}`, 6, y);
            }

            // Vertical Logarithmic Frequency Grid Lines (zoom-aware)
            ctx.textBaseline = 'bottom';
            for (const hz of ALL_FREQ_TICKS) {
              if (hz < cfg.minHz || hz > cfg.maxHz) continue;
              if (isMiniHeight && hz !== 50 && hz !== 100 && hz !== 200 && hz !== 500 && hz !== 1000 && hz !== 2000 && hz !== 5000 && hz !== 10000) {
                continue;
              }
              const x = Math.round(freqToCanvasX(hz, width, cfg.minHz, cfg.maxHz)) + 0.5;
              ctx.strokeStyle =
                hz === 100 || hz === 1000 || hz === 10000
                  ? 'rgba(255, 255, 255, 0.09)'
                  : 'rgba(255, 255, 255, 0.04)';
              ctx.lineWidth = 1;
              ctx.beginPath();
              ctx.moveTo(x, 0);
              ctx.lineTo(x, curveHeight);
              ctx.stroke();

              if (x > 20 && x < width - 16) {
                ctx.fillStyle = 'rgba(142, 158, 149, 0.78)';
                ctx.fillText(formatFreqTick(hz), x + 3, curveHeight - 3);
              }
            }
            ctx.restore();

            // Underlay comparison curve behind primary
            if (hasUnderlay) {
              const uGrad = ctx.createLinearGradient(0, 0, 0, curveHeight);
              uGrad.addColorStop(0, 'rgba(129, 140, 248, 0.36)');
              uGrad.addColorStop(0.55, 'rgba(56, 189, 248, 0.16)');
              uGrad.addColorStop(1, 'rgba(30, 58, 138, 0.03)');
              drawCurve(
                ctx,
                ws.freqs,
                ws.smoothedUnderlay,
                width,
                curveHeight,
                cfg.minHz,
                cfg.maxHz,
                cfg.minDb,
                cfg.maxDb,
                '#818cf8',
                uGrad,
                1.5,
                undefined,
                { color: 'rgba(129, 140, 248, 0.45)', blur: 7 }
              );
            }

            // Primary spectrum rendering: "All Spectrums" multi-track overlay (only when enabled) OR active single Source
            const { accent, accent2 } = themeAccentsRef.current;
            const activeTracks = tracksMetaRef.current.filter((t) => !t.mute);
            if (cfg.targetSourceId === 'all' && activeTracks.length > 0) {
              // Subtle dim Master reference outline behind per-track curves
              drawCurve(
                ctx,
                ws.freqs,
                ws.smoothedPrimary,
                width,
                curveHeight,
                cfg.minHz,
                cfg.maxHz,
                cfg.minDb,
                cfg.maxDb,
                'rgba(255, 255, 255, 0.22)',
                'rgba(255, 255, 255, 0.04)',
                1.0
              );

              const pool = allTracksPoolRef.current;
              for (const trk of activeTracks) {
                let entry = pool.get(trk.id);
                if (!entry) {
                  entry = {
                    bins: new Float32Array(MAX_RING / 2 + 1),
                    target: new Float32Array(LOG_POINTS),
                    smoothed: new Float32Array(LOG_POINTS).fill(-105),
                    peakHold: new Float32Array(LOG_POINTS).fill(-105),
                  };
                  pool.set(trk.id, entry);
                }
                const tRes = audioEngine.readStereoSpectrumTimeDomain(
                  trk.id,
                  ws.underlayLeftRing,
                  ws.underlayRightRing
                );
                const tL = ws.underlayLeftRing.subarray(tailOffset, MAX_RING);
                const tR = ws.underlayRightRing.subarray(tailOffset, MAX_RING);
                for (let i = 0; i < fftSize; i++) {
                  ws.underlayMix[i] = 0.5 * (tL[i] + tR[i]);
                }
                computeMagnitudeSpectrumDb(
                  ws.underlayMix.subarray(0, fftSize),
                  fftSize,
                  ws.reScratch,
                  ws.imScratch,
                  entry.bins
                );
                sampleLogSpectrumPoints({
                  binsDb: entry.bins,
                  sampleRate: tRes.sampleRate,
                  fftSize,
                  pointCount: LOG_POINTS,
                  slopeDbPerOct: cfg.slopeDbPerOct,
                  outDb: entry.target,
                  minHz: cfg.minHz,
                  maxHz: cfg.maxHz,
                });
                applySpectralBallistics({
                  targetDb: entry.target,
                  smoothedDb: entry.smoothed,
                  peakHoldDb: entry.peakHold,
                  smoothing: zoomChanged ? 0 : cfg.smoothing,
                  dtSec,
                  resetPeak: resetFlag,
                });

                const tGrad = ctx.createLinearGradient(0, 0, 0, curveHeight);
                tGrad.addColorStop(0, hexToRgba(trk.color, 0.28));
                tGrad.addColorStop(1, hexToRgba(trk.color, 0.02));
                drawCurve(
                  ctx,
                  ws.freqs,
                  entry.smoothed,
                  width,
                  curveHeight,
                  cfg.minHz,
                  cfg.maxHz,
                  cfg.minDb,
                  cfg.maxDb,
                  trk.color,
                  tGrad,
                  1.75,
                  undefined,
                  { color: hexToRgba(trk.color, 0.45), blur: 6 }
                );
              }
            } else if (cfg.colorMode === 'heat') {
              const heatFillGrad = ctx.createLinearGradient(0, 0, 0, curveHeight);
              const heatStrokeGrad = ctx.createLinearGradient(0, 0, 0, curveHeight);
              // Map true dB thresholds onto active [minDb..maxDb] range so Mastering Zoom (-36..0) stays physically accurate
              const heatDbStops: Array<{ db: number; stroke: string; fill: string }> = [
                { db: 0, stroke: SPECTRUM_HEAT_STOPS[0].stroke, fill: SPECTRUM_HEAT_STOPS[0].fill },
                { db: -12, stroke: SPECTRUM_HEAT_STOPS[1].stroke, fill: SPECTRUM_HEAT_STOPS[1].fill },
                { db: -24, stroke: SPECTRUM_HEAT_STOPS[2].stroke, fill: SPECTRUM_HEAT_STOPS[2].fill },
                { db: -38, stroke: SPECTRUM_HEAT_STOPS[3].stroke, fill: SPECTRUM_HEAT_STOPS[3].fill },
                { db: -56, stroke: SPECTRUM_HEAT_STOPS[4].stroke, fill: SPECTRUM_HEAT_STOPS[4].fill },
                { db: -74, stroke: SPECTRUM_HEAT_STOPS[5].stroke, fill: SPECTRUM_HEAT_STOPS[5].fill },
                { db: -90, stroke: SPECTRUM_HEAT_STOPS[6].stroke, fill: SPECTRUM_HEAT_STOPS[6].fill },
              ];
              let prevOff = -1;
              for (const hs of heatDbStops) {
                const rawOff = (cfg.maxDb - hs.db) / Math.max(1, cfg.maxDb - cfg.minDb);
                const off = Math.max(0, Math.min(1, rawOff));
                if (off > prevOff + 0.001) {
                  heatFillGrad.addColorStop(off, hs.fill);
                  heatStrokeGrad.addColorStop(off, hs.stroke);
                  prevOff = off;
                }
              }
              drawCurve(
                ctx,
                ws.freqs,
                ws.smoothedPrimary,
                width,
                curveHeight,
                cfg.minHz,
                cfg.maxHz,
                cfg.minDb,
                cfg.maxDb,
                heatStrokeGrad,
                heatFillGrad,
                1.95,
                undefined,
                { color: 'rgba(87, 217, 159, 0.38)', blur: 8 }
              );

              const hotPeakY = dbToCanvasY(-20, curveHeight, cfg.minDb, cfg.maxDb);
              if (hotPeakY > 2) {
                ctx.save();
                ctx.beginPath();
                ctx.rect(0, 0, width, hotPeakY);
                ctx.clip();
                traceCurvePath(
                  ctx,
                  ws.freqs,
                  ws.smoothedPrimary,
                  width,
                  curveHeight,
                  cfg.minHz,
                  cfg.maxHz,
                  cfg.minDb,
                  cfg.maxDb
                );
                ctx.strokeStyle = '#ff6b6b';
                ctx.lineWidth = 2.4;
                ctx.lineJoin = 'round';
                ctx.lineCap = 'round';
                ctx.shadowColor = 'rgba(255, 77, 109, 0.85)';
                ctx.shadowBlur = 13;
                ctx.stroke();
                ctx.restore();
              }
            } else if (cfg.colorMode === 'zones') {
              drawZoneTintedFill(
                ctx,
                ws.freqs,
                ws.smoothedPrimary,
                width,
                curveHeight,
                dpr,
                cfg.minHz,
                cfg.maxHz,
                cfg.minDb,
                cfg.maxDb
              );
              const zoneStrokeGrad = ctx.createLinearGradient(0, 0, width, 0);
              for (const stop of SPECTRUM_ZONE_TINTS) {
                zoneStrokeGrad.addColorStop(freqToNormX(stop.hz, cfg.minHz, cfg.maxHz), stop.stroke);
              }
              drawCurve(
                ctx,
                ws.freqs,
                ws.smoothedPrimary,
                width,
                curveHeight,
                cfg.minHz,
                cfg.maxHz,
                cfg.minDb,
                cfg.maxDb,
                zoneStrokeGrad,
                null,
                1.95,
                undefined,
                { color: 'rgba(87, 217, 159, 0.42)', blur: 9 }
              );
            } else {
              // Theme Gradient (Default): Deep blue base fading into bright mint/lime green
              const themeFillGrad = ctx.createLinearGradient(0, 0, 0, curveHeight);
              themeFillGrad.addColorStop(0.0, hexToRgba(accent2, 0.56));
              themeFillGrad.addColorStop(0.26, hexToRgba(accent, 0.4));
              themeFillGrad.addColorStop(0.56, 'rgba(24, 108, 148, 0.25)');
              themeFillGrad.addColorStop(0.84, 'rgba(18, 54, 112, 0.13)');
              themeFillGrad.addColorStop(1.0, 'rgba(12, 26, 62, 0.03)');

              const themeStrokeGrad = ctx.createLinearGradient(0, 0, 0, curveHeight);
              themeStrokeGrad.addColorStop(0.0, '#d9ffad');
              themeStrokeGrad.addColorStop(0.26, accent2);
              themeStrokeGrad.addColorStop(0.52, accent);
              themeStrokeGrad.addColorStop(0.78, '#38bdf8');
              themeStrokeGrad.addColorStop(1.0, '#2563eb');

              drawCurve(
                ctx,
                ws.freqs,
                ws.smoothedPrimary,
                width,
                curveHeight,
                cfg.minHz,
                cfg.maxHz,
                cfg.minDb,
                cfg.maxDb,
                themeStrokeGrad,
                themeFillGrad,
                2.0,
                undefined,
                { color: hexToRgba(accent, 0.65), blur: 11 }
              );
            }

            // Secondary trace for Mid/Side (Side = translucent lavender-violet) or Left/Right (Right = sky cyan)
            if (hasSecondary) {
              const isMs = cfg.channelMode === 'mid-side';
              const secStroke = isMs ? '#a78bfa' : '#38bdf8';
              const secGrad = ctx.createLinearGradient(0, 0, 0, curveHeight);
              secGrad.addColorStop(
                0,
                isMs ? 'rgba(167, 139, 250, 0.34)' : 'rgba(56, 189, 248, 0.32)'
              );
              secGrad.addColorStop(
                0.6,
                isMs ? 'rgba(139, 92, 246, 0.13)' : 'rgba(14, 165, 233, 0.12)'
              );
              secGrad.addColorStop(1, 'rgba(30, 58, 138, 0.03)');
              drawCurve(
                ctx,
                ws.freqs,
                ws.smoothedSecondary,
                width,
                curveHeight,
                cfg.minHz,
                cfg.maxHz,
                cfg.minDb,
                cfg.maxDb,
                secStroke,
                secGrad,
                1.45,
                undefined,
                {
                  color: isMs ? 'rgba(167, 139, 250, 0.45)' : 'rgba(56, 189, 248, 0.45)',
                  blur: 7,
                }
              );
            }

            // Automatic warm red/amber collision glow where two tracks (or Mid vs Side) clash
            const showCollisions = hasUnderlay || cfg.channelMode === 'mid-side';
            let topClashLabel = '';
            if (showCollisions) {
              const secondaryForClash = hasUnderlay ? ws.smoothedUnderlay : ws.smoothedSecondary;
              const clashBands = computeSpectralCollisions({
                primaryDb: ws.smoothedPrimary,
                secondaryDb: secondaryForClash,
                freqs: ws.freqs,
                outClash: ws.clashScores,
              });

              if (clashBands.length > 0) {
                for (let i = 0; i < LOG_POINTS; i++) {
                  ws.overlapDb[i] = Math.min(ws.smoothedPrimary[i], secondaryForClash[i]);
                }

                const bandsToDraw = clashBands.slice(0, 4);
                for (const band of bandsToDraw) {
                  const x0 = Math.max(0, freqToCanvasX(band.startHz, width, cfg.minHz, cfg.maxHz) - 4);
                  const x1 = Math.min(width, freqToCanvasX(band.endHz, width, cfg.minHz, cfg.maxHz) + 4);
                  const bandW = Math.max(6, x1 - x0);
                  const peakX = freqToCanvasX(band.peakHz, width, cfg.minHz, cfg.maxHz);

                  const beamGrad = ctx.createLinearGradient(x0, 0, x1, 0);
                  beamGrad.addColorStop(0, 'rgba(245, 158, 11, 0)');
                  beamGrad.addColorStop(
                    0.5,
                    `rgba(239, 68, 68, ${(0.08 + band.intensity * 0.14).toFixed(3)})`
                  );
                  beamGrad.addColorStop(1, 'rgba(245, 158, 11, 0)');
                  ctx.fillStyle = beamGrad;
                  ctx.fillRect(x0, 0, bandW, curveHeight);

                  ctx.save();
                  ctx.beginPath();
                  ctx.rect(x0, 0, bandW, curveHeight);
                  ctx.clip();

                  const clashFill = ctx.createLinearGradient(0, 0, 0, curveHeight);
                  clashFill.addColorStop(
                    0,
                    `rgba(244, 63, 94, ${(0.44 * band.intensity).toFixed(3)})`
                  );
                  clashFill.addColorStop(
                    0.55,
                    `rgba(245, 158, 11, ${(0.24 * band.intensity).toFixed(3)})`
                  );
                  clashFill.addColorStop(1, 'rgba(239, 68, 68, 0.02)');

                  drawCurve(
                    ctx,
                    ws.freqs,
                    ws.overlapDb,
                    width,
                    curveHeight,
                    cfg.minHz,
                    cfg.maxHz,
                    cfg.minDb,
                    cfg.maxDb,
                    '#fb7185',
                    clashFill,
                    2.2,
                    undefined,
                    { color: 'rgba(245, 158, 11, 0.9)', blur: 13 }
                  );
                  ctx.restore();

                  if (band.intensity >= 0.24) {
                    const peakIdx = Math.max(
                      0,
                      Math.min(
                        LOG_POINTS - 1,
                        Math.round(freqToNormX(band.peakHz, cfg.minHz, cfg.maxHz) * (LOG_POINTS - 1))
                      )
                    );
                    const peakY = dbToCanvasY(ws.overlapDb[peakIdx], curveHeight, cfg.minDb, cfg.maxDb);
                    ctx.save();
                    ctx.fillStyle = '#fbbf24';
                    ctx.shadowColor = 'rgba(239, 68, 68, 0.95)';
                    ctx.shadowBlur = 10;
                    ctx.beginPath();
                    ctx.arc(peakX, peakY, 3, 0, Math.PI * 2);
                    ctx.fill();

                    ctx.shadowBlur = 0;
                    ctx.font = '600 9px ui-monospace, SFMono-Regular, Menlo, monospace';
                    ctx.fillStyle = '#fca5a5';
                    ctx.textBaseline = 'bottom';
                    const tagText = `Clash ${formatFrequencyLabel(band.peakHz)}`;
                    const tagX = Math.max(6, Math.min(width - 78, peakX - 24));
                    const tagY = Math.max(22, peakY - 7);
                    ctx.fillText(tagText, tagX, tagY);
                    ctx.restore();
                  }
                }

                topClashLabel = `Clash ${formatFrequencyLabel(clashBands[0].peakHz)}`;
              }
            }

            if (clashBadgeElRef.current) {
              if (topClashLabel) {
                clashBadgeElRef.current.style.display = 'inline-flex';
                clashBadgeElRef.current.textContent = topClashLabel;
              } else {
                clashBadgeElRef.current.style.display = 'none';
              }
            }

            // Built-in Tonal Balance Reference Target Guide (dotted subtle curve)
            if (cfg.refCurveId !== 'none') {
              const anchorDb = cfg.minDb >= -40 ? -15 : -24;
              for (let i = 0; i < LOG_POINTS; i++) {
                ws.refCurveDb[i] = evaluateReferenceCurveDb(
                  cfg.refCurveId,
                  ws.freqs[i],
                  cfg.slopeDbPerOct,
                  anchorDb
                );
              }
              drawCurve(
                ctx,
                ws.freqs,
                ws.refCurveDb,
                width,
                curveHeight,
                cfg.minHz,
                cfg.maxHz,
                cfg.minDb,
                cfg.maxDb,
                'rgba(186, 230, 253, 0.56)',
                null,
                1.35,
                [2, 4]
              );
            }

            // Captured Before-and-After Snapshot Overlay (re-sampled at active zoom & slope!)
            if (cfg.showSnapshot && ws.hasCapturedSnapshot) {
              sampleLogSpectrumPoints({
                binsDb: ws.snapshotBinsDb,
                sampleRate: ws.snapshotSampleRate,
                fftSize: ws.snapshotFftSize,
                pointCount: LOG_POINTS,
                slopeDbPerOct: cfg.slopeDbPerOct,
                outDb: ws.snapshotResampledDb,
                minHz: cfg.minHz,
                maxHz: cfg.maxHz,
              });
              drawCurve(
                ctx,
                ws.freqs,
                ws.snapshotResampledDb,
                width,
                curveHeight,
                cfg.minHz,
                cfg.maxHz,
                cfg.minDb,
                cfg.maxDb,
                'rgba(251, 191, 36, 0.82)',
                null,
                1.4,
                [5, 3]
              );
            }

            // Peak Hold trace
            if (cfg.showPeakHold) {
              drawCurve(
                ctx,
                ws.freqs,
                ws.peakHoldPrimary,
                width,
                curveHeight,
                cfg.minHz,
                cfg.maxHz,
                cfg.minDb,
                cfg.maxDb,
                'rgba(226, 232, 240, 0.5)',
                null,
                1
              );
            }

            // Hold / Freeze Snapshot overlay
            if (cfg.isFrozen && ws.hasFrozenSnapshot) {
              drawCurve(
                ctx,
                ws.freqs,
                ws.frozenPrimary,
                width,
                curveHeight,
                cfg.minHz,
                cfg.maxHz,
                cfg.minDb,
                cfg.maxDb,
                '#e2e8f0',
                null,
                1.5,
                [4, 3]
              );
              if (hasSecondary) {
                drawCurve(
                  ctx,
                  ws.freqs,
                  ws.frozenSecondary,
                  width,
                  curveHeight,
                  cfg.minHz,
                  cfg.maxHz,
                  cfg.minDb,
                  cfg.maxDb,
                  'rgba(167, 139, 250, 0.75)',
                  null,
                  1.1,
                  [4, 3]
                );
              }
            }

            ctx.restore();
          }

          // ---- WATERFALL SPECTROGRAM SECTION (Waterfall or Hybrid bottom) ----
          if (waterfallHeight > 0) {
            if (cfg.viewMode === 'hybrid') {
              ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
              ctx.fillRect(0, curveHeight, width, 1);
            }

            let wfCanvas = waterfallCanvasRef.current;
            if (!wfCanvas) {
              wfCanvas = document.createElement('canvas');
              waterfallCanvasRef.current = wfCanvas;
            }
            const wfW = Math.max(120, Math.floor(width));
            const wfH = Math.max(80, Math.floor(waterfallHeight));
            if (wfCanvas.width !== wfW || wfCanvas.height !== wfH) {
              wfCanvas.width = wfW;
              wfCanvas.height = wfH;
              const initCtx = wfCanvas.getContext('2d');
              if (initCtx) {
                initCtx.fillStyle = '#0a0e0d';
                initCtx.fillRect(0, 0, wfW, wfH);
              }
              waterfallRowImgRef.current = null;
            }

            const wctx = wfCanvas.getContext('2d');
            if (wctx) {
              if (!cfg.isFrozen) {
                const rowStep = 2;
                wctx.drawImage(wfCanvas, 0, 0, wfW, wfH - rowStep, 0, rowStep, wfW, wfH - rowStep);

                if (!waterfallRowImgRef.current || waterfallRowImgRef.current.width !== wfW) {
                  waterfallRowImgRef.current = wctx.createImageData(wfW, 1);
                }
                const rowImg = waterfallRowImgRef.current;
                const data = rowImg.data;
                const dbSpan = Math.max(1, cfg.maxDb - cfg.minDb);
                const lut = waterfallLutRef;

                for (let x = 0; x < wfW; x++) {
                  const pos = wfW > 1 ? (x / (wfW - 1)) * (LOG_POINTS - 1) : 0;
                  const idx0 = Math.floor(pos);
                  const idx1 = Math.min(LOG_POINTS - 1, idx0 + 1);
                  const frac = pos - idx0;
                  const db = ws.smoothedPrimary[idx0] * (1 - frac) + ws.smoothedPrimary[idx1] * frac;
                  const norm = Math.max(0, Math.min(1, (db - cfg.minDb) / dbSpan));
                  const lutIdx = Math.min(255, Math.max(0, Math.round(norm * 255))) * 4;
                  const outIdx = x * 4;
                  data[outIdx] = lut[lutIdx];
                  data[outIdx + 1] = lut[lutIdx + 1];
                  data[outIdx + 2] = lut[lutIdx + 2];
                  data[outIdx + 3] = 255;
                }
                wctx.putImageData(rowImg, 0, 0);
                wctx.putImageData(rowImg, 0, 1);
              }

              ctx.drawImage(wfCanvas, 0, waterfallTop, width, waterfallHeight);

              // Frequency vertical ticks over waterfall so alignment with Curve & Piano is razor-sharp
              ctx.save();
              ctx.font = '500 9px ui-monospace, SFMono-Regular, Menlo, monospace';
              ctx.textBaseline = 'bottom';
              for (const hz of ALL_FREQ_TICKS) {
                if (hz < cfg.minHz || hz > cfg.maxHz) continue;
                const x = Math.round(freqToCanvasX(hz, width, cfg.minHz, cfg.maxHz)) + 0.5;
                ctx.strokeStyle =
                  hz === 100 || hz === 1000 || hz === 10000
                    ? 'rgba(255, 255, 255, 0.14)'
                    : 'rgba(255, 255, 255, 0.06)';
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(x, waterfallTop);
                ctx.lineTo(x, height);
                ctx.stroke();

                if (cfg.viewMode === 'waterfall' && x > 20 && x < width - 16) {
                  ctx.fillStyle = 'rgba(203, 213, 225, 0.72)';
                  ctx.fillText(formatFreqTick(hz), x + 3, height - 4);
                }
              }
              ctx.restore();
            }
          }

          // Narrow-band Solo Sweep bracket overlay across full stage
          if (soloSweepRef.current.active) {
            const sf = soloSweepRef.current.freqHz;
            const bwLeft = freqToCanvasX(sf * 0.86, width, cfg.minHz, cfg.maxHz);
            const bwRight = freqToCanvasX(sf * 1.16, width, cfg.minHz, cfg.maxHz);
            const sx = freqToCanvasX(sf, width, cfg.minHz, cfg.maxHz);

            ctx.save();
            ctx.fillStyle = 'rgba(87, 217, 159, 0.14)';
            ctx.fillRect(bwLeft, 0, Math.max(4, bwRight - bwLeft), height);
            ctx.strokeStyle = '#57d99f';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(sx, 0);
            ctx.lineTo(sx, height);
            ctx.stroke();
            ctx.restore();
          }

          // Hover Precision Crosshair across Curve + Waterfall
          if (hoverRef.current.active) {
            const hx = hoverRef.current.x;
            const hy = hoverRef.current.y;
            ctx.save();
            ctx.strokeStyle = 'rgba(230, 236, 233, 0.28)';
            ctx.lineWidth = 1;
            ctx.setLineDash([3, 3]);
            ctx.beginPath();
            ctx.moveTo(hx, 0);
            ctx.lineTo(hx, height);
            ctx.moveTo(0, hy);
            ctx.lineTo(width, hy);
            ctx.stroke();
            ctx.restore();
          }
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [audioEngine, isPlaying, waterfallLutRef]);

  const updateCrosshairFromPointer = useCallback(
    (clientX: number, clientY: number, engageSweep: boolean, updateSweepIfActive: boolean) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const cfg = liveSettingsRef.current;
      const rect = canvas.getBoundingClientRect();
      const x = Math.max(0, Math.min(rect.width, clientX - rect.left));
      const y = Math.max(0, Math.min(rect.height, clientY - rect.top));
      const freqHz = canvasXToFreq(x, rect.width, cfg.minHz, cfg.maxHz);
      const curveHeight =
        cfg.viewMode === 'hybrid'
          ? Math.floor(rect.height * 0.56)
          : rect.height;
      const db = canvasYToDb(Math.min(y, curveHeight), curveHeight, cfg.minDb, cfg.maxDb);
      const note = freqToNoteInfo(freqHz);

      hoverRef.current = { active: true, x, y, freqHz, db };

      if (crosshairHudRef.current) {
        crosshairHudRef.current.style.opacity = '1';
        crosshairHudRef.current.textContent = `${formatFrequencyLabel(freqHz)} · ${db.toFixed(1)} dB · ${note.label}`;
      }

      if (engageSweep || (updateSweepIfActive && soloSweepRef.current.active)) {
        soloSweepRef.current = { active: true, freqHz };
        void audioEngine.initContext();
        audioEngine.setSpectrumSoloSweep(true, freqHz, 6.5);
        if (sweepHudRef.current) {
          sweepHudRef.current.style.opacity = '1';
          sweepHudRef.current.textContent = `Bandpass Solo: ${formatFrequencyLabel(freqHz)} (${note.noteName})`;
        }
      }
    },
    [audioEngine]
  );

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    if (e.ctrlKey || e.metaKey || soloSweepArmed) {
      e.preventDefault();
      updateCrosshairFromPointer(e.clientX, e.clientY, true, true);
    }
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const ctrlPressed = e.ctrlKey || e.metaKey || soloSweepArmed;
    const buttonsLeft = (e.buttons & 1) === 1;
    updateCrosshairFromPointer(
      e.clientX,
      e.clientY,
      ctrlPressed && buttonsLeft && !soloSweepRef.current.active,
      soloSweepRef.current.active
    );
  };

  const handleCanvasMouseLeave = () => {
    hoverRef.current.active = false;
    if (crosshairHudRef.current) {
      crosshairHudRef.current.style.opacity = '0';
    }
  };

  const handleCanvasWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const anchorNorm = rect.width > 0 ? x / rect.width : 0.5;
    const zoomFactor = e.deltaY < 0 ? 0.82 : 1.22;

    setFreqWindow((prev) => {
      const logMin = Math.log10(prev.minHz);
      const logMax = Math.log10(prev.maxHz);
      const span = logMax - logMin;
      const anchorLog = logMin + anchorNorm * span;
      const nextSpan = Math.max(0.28, Math.min(3.0, span * zoomFactor));
      let nextLogMin = anchorLog - anchorNorm * nextSpan;
      let nextLogMax = nextLogMin + nextSpan;

      const absMinLog = Math.log10(MIN_SPECTRUM_HZ);
      const absMaxLog = Math.log10(MAX_SPECTRUM_HZ);
      if (nextLogMin < absMinLog) {
        nextLogMin = absMinLog;
        nextLogMax = Math.min(absMaxLog, absMinLog + nextSpan);
      }
      if (nextLogMax > absMaxLog) {
        nextLogMax = absMaxLog;
        nextLogMin = Math.max(absMinLog, absMaxLog - nextSpan);
      }

      const nextMinHz = Math.round(Math.pow(10, nextLogMin));
      const nextMaxHz = Math.round(Math.pow(10, nextLogMax));
      if (nextMinHz <= 21 && nextMaxHz >= 19800) {
        setFreqRangeId('full');
        return { minHz: MIN_SPECTRUM_HZ, maxHz: MAX_SPECTRUM_HZ };
      }
      setFreqRangeId('custom');
      return { minHz: nextMinHz, maxHz: nextMaxHz };
    });
  };

  const handleCanvasDoubleClick = () => {
    handleSelectFreqRange('full');
  };

  const handleCanvasContextMenu = async (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const cfg = liveSettingsRef.current;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const freqHz = canvasXToFreq(x, rect.width, cfg.minHz, cfg.maxHz);
    const formatted = `${freqHz.toFixed(1)} Hz`;
    try {
      await navigator.clipboard.writeText(formatted);
      setCopiedLabel(`Copied ${formatted}`);
      window.setTimeout(() => setCopiedLabel(null), 1600);
    } catch {
      setCopiedLabel(formatted);
      window.setTimeout(() => setCopiedLabel(null), 1600);
    }
  };

  const handleJumpSweepHint = (freqHz: number) => {
    void audioEngine.initContext();
    soloSweepRef.current = { active: true, freqHz };
    audioEngine.setSpectrumSoloSweep(true, freqHz, 5.5);
    if (sweepHudRef.current) {
      sweepHudRef.current.style.opacity = '1';
      sweepHudRef.current.textContent = `Auditioning: ${formatFrequencyLabel(freqHz)}`;
    }
    window.setTimeout(() => {
      if (soloSweepRef.current.active && Math.abs(soloSweepRef.current.freqHz - freqHz) < 1) {
        soloSweepRef.current.active = false;
        audioEngine.setSpectrumSoloSweep(false, freqHz);
        if (sweepHudRef.current) sweepHudRef.current.style.opacity = '0';
      }
    }, 950);
  };

  return (
    <div
      ref={panelRootRef}
      data-testid="spectrum-analyzer-panel"
      data-target-source={targetSourceId}
      data-placement-mode={placementMode}
      className="flex-1 flex flex-col min-h-0 bg-transparent text-[#dbe4df] select-none overflow-hidden"
    >
      {/* Top Precision Control Ribbon (Ultra-slim when Top-Ceiling is compact; full controls when taller) */}
      <div
        className={`flex items-center justify-between gap-1.5 bg-white/[0.03] border-b border-white/[0.08] font-mono shrink-0 ${
          isUltraShort
            ? 'flex-nowrap overflow-x-auto px-2 py-0.5 text-[9.5px]'
            : isCompactWidth
            ? 'flex-nowrap overflow-x-auto px-2 py-1 text-[10.5px]'
            : 'flex-wrap px-3 py-1.5 text-[10.5px]'
        }`}
      >
        {/* Left Group: Source, All Spectrums Option, Underlay, View Mode, Color Mode, etc. */}
        <div
          className={`flex items-center gap-1.5 min-w-0 ${
            isUltraShort || isCompactWidth ? 'flex-nowrap shrink-0' : 'flex-wrap'
          }`}
        >
          {/* Source Selector */}
          <label className="flex items-center gap-1 text-[#8e9e95] shrink-0">
            <Activity className="w-3 h-3 text-[#57d99f] shrink-0" />
            {!isCompactWidth && !isUltraShort && <span className="hidden sm:inline">Source</span>}
            <select
              data-testid="spectrum-source-select"
              value={effectiveSourceSelectValue}
              onChange={(e) => onChangeTargetSource(e.target.value)}
              className="bg-[#181f1b] border border-white/[0.1] rounded px-1.5 py-0.5 text-[10px] text-[#e6ece9] focus:outline-none focus:border-[#57d99f] cursor-pointer max-w-[168px]"
            >
              <option value="auto">
                Active Track{activeTrackObj ? ` (${activeTrackObj.name})` : ' (Live)'}
              </option>
              <option value="all">All Spectrums</option>
              <option value="master">Master Bus (Out 1/2)</option>
              {tracks.map((trk) => (
                <option key={trk.id} value={trk.id}>
                  {trk.name}
                </option>
              ))}
            </select>
          </label>

          {/* Direct Toggle for All Spectrums (only displays multi-track curves when ON) */}
          <button
            type="button"
            data-testid="spectrum-all-tracks-btn"
            aria-pressed={isAllTracksMode}
            onClick={() =>
              onChangeTargetSource(isAllTracksMode ? prevSingleSourceRef.current || 'master' : 'all')
            }
            className={`px-1.5 py-0.5 rounded border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              isAllTracksMode
                ? 'bg-[#57d99f] border-[#57d99f] text-stone-950 font-bold'
                : 'bg-[#181f1b] border-white/[0.08] text-[#9eb0a7] hover:text-white'
            }`}
            title="Show overlaid frequency curves for all active tracks (active only when ON)"
          >
            All Specs
          </button>

          {/* Underlay Comparison Track (hidden in ultra-short mode) */}
          {!isUltraShort && (
            <label className="flex items-center gap-1 text-[#8e9e95]">
              <span>vs</span>
              <select
                data-testid="spectrum-underlay-select"
                value={underlaySourceId}
                onChange={(e) => setUnderlaySourceId(e.target.value)}
                className="bg-[#181f1b] border border-white/[0.1] rounded px-1.5 py-0.5 text-[10.5px] text-[#e6ece9] focus:outline-none focus:border-[#818cf8] cursor-pointer"
              >
                <option value="none">Underlay: Off</option>
                {targetSourceId !== 'master' && <option value="master">Master Bus</option>}
                {tracks
                  .filter((trk) => trk.id !== targetSourceId)
                  .map((trk) => (
                    <option key={trk.id} value={trk.id}>
                      {trk.name}
                    </option>
                  ))}
              </select>
            </label>
          )}

          {/* View Mode Switcher: Curve / Waterfall / Hybrid */}
          <div
            data-testid="spectrum-view-mode"
            className="flex items-center bg-[#181f1b] p-0.5 rounded border border-white/[0.08]"
            title="Switch between FFT Curve, Waterfall Spectrogram, or Split Hybrid view"
          >
            {(
              [
                { id: 'curve', label: 'Curve' },
                { id: 'waterfall', label: 'Waterfall' },
                { id: 'hybrid', label: 'Hybrid' },
              ] as Array<{ id: SpectrumViewMode; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                data-testid={`spectrum-view-${opt.id}`}
                aria-pressed={viewMode === opt.id}
                onClick={() => setViewMode(opt.id)}
                className={`px-1.5 py-0.5 rounded-[3px] transition-colors cursor-pointer whitespace-nowrap ${
                  viewMode === opt.id
                    ? 'bg-[#57d99f] text-stone-950 font-bold'
                    : 'text-[#8e9e95] hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Spectrum Color Mode Segmented Toggle */}
          <div
            data-testid="spectrum-color-mode"
            className="flex items-center bg-[#181f1b] p-0.5 rounded border border-white/[0.08]"
          >
            {(
              [
                { id: 'theme', label: 'Theme' },
                { id: 'heat', label: 'Heat' },
                { id: 'zones', label: 'Zones' },
              ] as Array<{ id: SpectrumColorMode; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                data-testid={`spectrum-color-${opt.id}`}
                aria-pressed={colorMode === opt.id}
                onClick={() => setColorMode(opt.id)}
                title={SPECTRUM_COLOR_MODES[opt.id].description}
                className={`px-1.5 py-0.5 rounded-[3px] transition-colors cursor-pointer whitespace-nowrap ${
                  colorMode === opt.id
                    ? 'bg-[#57d99f] text-stone-950 font-bold'
                    : 'text-[#8e9e95] hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Stereo / M-S / L-R, Zoom, dB Range, Reference, Resolution, Slope (hidden when Top-Ceiling is ultra-short; expand automatically on resize) */}
          {!isUltraShort && (
            <>
              {/* Stereo / M-S / L-R Segmented Toggle */}
              <div
                data-testid="spectrum-channel-mode"
                className="flex items-center bg-[#181f1b] p-0.5 rounded border border-white/[0.08]"
              >
                {(
                  [
                    { id: 'stereo', label: 'Stereo' },
                    { id: 'mid-side', label: 'M/S' },
                    { id: 'left-right', label: 'L/R' },
                  ] as Array<{ id: SpectrumChannelMode; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`spectrum-channel-${opt.id}`}
                    onClick={() => setChannelMode(opt.id)}
                    className={`px-1.5 py-0.5 rounded-[3px] transition-colors cursor-pointer whitespace-nowrap ${
                      channelMode === opt.id
                        ? 'bg-[#57d99f] text-stone-950 font-bold'
                        : 'text-[#8e9e95] hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {/* Frequency Axis Zoom Preset */}
              <select
                data-testid="spectrum-freq-range"
                value={freqRangeId}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val !== 'custom') handleSelectFreqRange(val as SpectrumFreqRangeId);
                }}
                className="bg-[#181f1b] border border-white/[0.1] rounded px-1.5 py-0.5 text-[10.5px] text-[#dbe4df] focus:outline-none focus:border-[#57d99f] cursor-pointer"
                title="Zoom frequency axis (or scroll mouse wheel on graph, double-click to reset)"
              >
                {Object.values(SPECTRUM_FREQ_RANGES).map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
                {freqRangeId === 'custom' && (
                  <option value="custom">
                    Zoom {freqWindow.minHz}–{formatFreqTick(freqWindow.maxHz)}
                  </option>
                )}
              </select>

              {/* dB Dynamic Range Preset (Mixing -90..0 vs Mastering -36..0) */}
              <select
                data-testid="spectrum-db-range"
                value={dbRangeId}
                onChange={(e) => setDbRangeId(e.target.value as SpectrumDbRangeId)}
                className="bg-[#181f1b] border border-white/[0.1] rounded px-1.5 py-0.5 text-[10.5px] text-[#dbe4df] focus:outline-none focus:border-[#57d99f] cursor-pointer"
                title="Switch between Mixing (-90..0 dB) and Mastering Zoom (-36..0 dB)"
              >
                {Object.values(SPECTRUM_DB_RANGES).map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>

              {/* Reference Balance Curve Guide */}
              <select
                data-testid="spectrum-ref-select"
                value={refCurveId}
                onChange={(e) => setRefCurveId(e.target.value as SpectrumReferenceCurveId)}
                className="bg-[#181f1b] border border-white/[0.1] rounded px-1.5 py-0.5 text-[10.5px] text-[#dbe4df] focus:outline-none focus:border-[#38bdf8] cursor-pointer"
                title={SPECTRUM_REFERENCE_PRESETS[refCurveId].description}
              >
                {Object.values(SPECTRUM_REFERENCE_PRESETS).map((ref) => (
                  <option key={ref.id} value={ref.id}>
                    {ref.label}
                  </option>
                ))}
              </select>

              {/* Resolution & Slope */}
              <select
                data-testid="spectrum-mode-select"
                value={modePreset}
                onChange={(e) => handleSelectMode(e.target.value as SpectrumModePreset)}
                className="bg-[#181f1b] border border-white/[0.1] rounded px-1.5 py-0.5 text-[10.5px] text-[#dbe4df] focus:outline-none focus:border-[#57d99f] cursor-pointer"
                title={SPECTRUM_MODES[modePreset].description}
              >
                {Object.values(SPECTRUM_MODES).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.shortLabel}
                  </option>
                ))}
              </select>

              <select
                data-testid="spectrum-slope-select"
                value={String(slopeDbPerOct)}
                onChange={(e) => setSlopeDbPerOct(Number(e.target.value))}
                className="bg-[#181f1b] border border-white/[0.1] rounded px-1.5 py-0.5 text-[10.5px] text-[#dbe4df] focus:outline-none focus:border-[#57d99f] cursor-pointer"
                title="Frequency tilt slope around 1 kHz (4.5 dB/oct SPAN default)"
              >
                {SLOPE_OPTIONS.map((opt) => (
                  <option key={opt.label} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </>
          )}
        </div>

        {/* Right Group: Essential Hold & Reset always visible; secondary tools shown when not ultra-short */}
        <div
          className={`flex items-center gap-1 ${
            isUltraShort || isCompactWidth ? 'flex-nowrap shrink-0' : 'flex-wrap'
          }`}
        >
          {!isUltraShort && (
            <>
              <label className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#181f1b] border border-white/[0.08] text-[#8e9e95]">
                <span>Smooth</span>
                <input
                  data-testid="spectrum-smoothing-slider"
                  type="range"
                  min={0}
                  max={92}
                  value={Math.round(smoothing * 100)}
                  onChange={(e) => setSmoothing(Number(e.target.value) / 100)}
                  className="w-12 h-1 bg-[#252c28] rounded appearance-none cursor-pointer accent-[#57d99f]"
                />
                <span className="w-6 text-right tabular-nums text-[#cfdad4]">
                  {Math.round(smoothing * 100)}%
                </span>
              </label>

              <button
                type="button"
                data-testid="spectrum-peak-toggle"
                aria-pressed={showPeakHold}
                onClick={() => setShowPeakHold((v) => !v)}
                className={`px-1.5 py-0.5 rounded border transition-colors cursor-pointer whitespace-nowrap ${
                  showPeakHold
                    ? 'bg-white/[0.12] border-white/25 text-white font-semibold'
                    : 'bg-[#181f1b] border-white/[0.08] text-[#7b8c83] hover:text-white'
                }`}
                title="Toggle Peak-Hold Envelope Line"
              >
                Peak
              </button>
            </>
          )}

          <button
            type="button"
            data-testid="spectrum-freeze-btn"
            aria-pressed={isFrozen}
            onClick={handleToggleFreeze}
            className={`flex items-center gap-1 px-1.5 py-0.5 rounded border transition-colors cursor-pointer whitespace-nowrap ${
              isFrozen
                ? 'bg-[#f59e0b]/20 border-[#f59e0b]/60 text-[#fcd34d] font-bold'
                : 'bg-[#181f1b] border-white/[0.08] text-[#9eb0a7] hover:text-white'
            }`}
            title="Freeze current spectrum snapshot for A/B visual comparison"
          >
            <Lock className="w-2.5 h-2.5" />
            <span>{isFrozen ? 'Frozen' : 'Hold'}</span>
          </button>

          {!isUltraShort && (
            <>
              {/* One-Click Before/After Snapshot Capture & Toggle */}
              <div className="flex items-center">
                <button
                  type="button"
                  data-testid="spectrum-snapshot-btn"
                  onClick={handleCaptureSnapshot}
                  className={`flex items-center gap-1 px-1.5 py-0.5 rounded border transition-colors cursor-pointer whitespace-nowrap ${
                    hasSnapshot && showSnapshot
                      ? 'bg-[#f59e0b]/20 border-[#f59e0b]/55 text-[#fcd34d] font-semibold'
                      : 'bg-[#181f1b] border-white/[0.08] text-[#9eb0a7] hover:text-white'
                  }`}
                  title="Capture current frequency curve as Before snapshot for before/after comparison"
                >
                  <Camera className="w-2.5 h-2.5" />
                  <span>Snap</span>
                </button>
                {hasSnapshot && (
                  <button
                    type="button"
                    data-testid="spectrum-snapshot-clear"
                    onClick={handleClearSnapshot}
                    className="ml-0.5 px-1 py-0.5 rounded border bg-[#181f1b] border-white/[0.08] text-[#9eb0a7] hover:text-rose-300 cursor-pointer"
                    title="Clear captured Before/After snapshot"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                )}
              </div>

              <button
                type="button"
                data-testid="spectrum-export-btn"
                onClick={handleExportSnapshotPng}
                className="flex items-center gap-1 px-1.5 py-0.5 rounded border bg-[#181f1b] border-white/[0.08] text-[#9eb0a7] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                title="Export Spectrum Graph PNG Snapshot"
              >
                <span>PNG</span>
              </button>

              <button
                type="button"
                data-testid="spectrum-solo-sweep-toggle"
                aria-pressed={soloSweepArmed}
                onClick={() => setSoloSweepArmed((v) => !v)}
                className={`flex items-center gap-1 px-1.5 py-0.5 rounded border transition-colors cursor-pointer whitespace-nowrap ${
                  soloSweepArmed
                    ? 'bg-[#57d99f] border-[#57d99f] text-stone-950 font-bold'
                    : 'bg-[#181f1b] border-white/[0.08] text-[#9eb0a7] hover:text-white'
                }`}
                title="Arm Narrow-Band Solo Sweep (or hold Ctrl + Click & drag directly on the graph)"
              >
                <Crosshair className="w-2.5 h-2.5" />
                <span>Sweep</span>
              </button>

              <button
                type="button"
                data-testid="spectrum-zones-toggle"
                aria-pressed={showZones}
                onClick={() => setShowZones((v) => !v)}
                className={`px-1.5 py-0.5 rounded border transition-colors cursor-pointer whitespace-nowrap ${
                  showZones
                    ? 'bg-white/[0.1] border-white/20 text-[#dbe4df]'
                    : 'bg-[#181f1b] border-white/[0.08] text-[#7b8c83] hover:text-white'
                }`}
                title="Toggle Sub / Bass / Low-Mids / Mids / Presence frequency zone labels"
              >
                Zones
              </button>

              <button
                type="button"
                data-testid="spectrum-hints-toggle"
                aria-pressed={showHints}
                onClick={() => setShowHints((v) => !v)}
                className={`flex items-center gap-1 px-1.5 py-0.5 rounded border transition-colors cursor-pointer whitespace-nowrap ${
                  showHints
                    ? 'bg-white/[0.1] border-white/20 text-[#dbe4df]'
                    : 'bg-[#181f1b] border-white/[0.08] text-[#7b8c83] hover:text-white'
                }`}
                title="Toggle beginner-friendly non-intrusive mix balance hints"
              >
                <HelpCircle className="w-2.5 h-2.5" />
                <span>Hints</span>
              </button>

              <button
                type="button"
                data-testid="spectrum-meters-toggle"
                aria-pressed={showMeters}
                onClick={() => setShowMeters((v) => !v)}
                className="flex items-center gap-1 px-1.5 py-0.5 rounded border bg-[#181f1b] border-white/[0.08] text-[#9eb0a7] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                title={showMeters ? 'Hide bottom metering strip for wide view' : 'Show loudness & phase scope'}
              >
                {showMeters ? <Eye className="w-2.5 h-2.5" /> : <EyeOff className="w-2.5 h-2.5" />}
                <span>Meters</span>
              </button>
            </>
          )}

          <button
            type="button"
            data-testid="spectrum-reset-btn"
            onClick={handleReset}
            className="flex items-center gap-1 px-1.5 py-0.5 rounded border bg-[#181f1b] border-white/[0.08] text-[#9eb0a7] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            title="Reset Peak Hold, True Peak Max, Clip indicator, and Integrated LUFS"
          >
            <RotateCcw className="w-2.5 h-2.5" />
            <span>Reset</span>
          </button>

          {onChangePlacementMode && showPlacementInRibbon && (
            <div
              data-testid="spectrum-placement-switcher"
              className="flex items-center bg-[#181f1b] p-0.5 rounded border border-white/[0.08] ml-0.5 shrink-0"
              title="Choose Spectrum Analyzer window placement"
            >
              {(
                [
                  { id: 'dock', label: 'Dock', title: 'Dock inside bottom deck tab', Icon: PanelBottom },
                  { id: 'bottom-right', label: 'Side R', title: 'Pin to Bottom Right side-by-side while playing instruments', Icon: PanelRight },
                  { id: 'top-ceiling', label: 'Ceiling', title: 'Pin full-width along Topmost Ceiling', Icon: PanelTop },
                  { id: 'floating', label: 'Float', title: 'Detach as freely movable & resizable window anywhere', Icon: Move },
                ] as const
              ).map(({ id, label, title, Icon }) => (
                <button
                  key={id}
                  type="button"
                  data-testid={`spectrum-place-${id}`}
                  aria-pressed={placementMode === id}
                  onClick={() => onChangePlacementMode(id)}
                  title={title}
                  className={`flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] transition-colors cursor-pointer whitespace-nowrap ${
                    placementMode === id
                      ? 'bg-[#57d99f] text-stone-950 font-bold'
                      : 'text-[#8e9e95] hover:text-white'
                  }`}
                >
                  <Icon className="w-2.5 h-2.5 shrink-0" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Main 60 FPS FFT / Waterfall Canvas Stage (See-through Frosted Glass) */}
      <div
        ref={canvasContainerRef}
        className="relative flex-1 min-h-0 overflow-hidden bg-transparent"
      >
        <canvas
          ref={canvasRef}
          data-testid="spectrum-fft-canvas"
          onMouseDown={handleCanvasMouseDown}
          onMouseMove={handleCanvasMouseMove}
          onMouseLeave={handleCanvasMouseLeave}
          onWheel={handleCanvasWheel}
          onDoubleClick={handleCanvasDoubleClick}
          onContextMenu={handleCanvasContextMenu}
          className="block w-full h-full cursor-crosshair"
        />

        {/* Legend & Active Comparison Readout (top-right subtle monospace text, zero pill clutter) */}
        <div className="absolute top-1 right-2.5 flex items-center gap-2.5 text-[9.5px] font-mono pointer-events-none">
          {isAllTracksMode ? (
            <div data-testid="spectrum-all-tracks-legend" className="flex items-center gap-2">
              {tracks.filter((t) => !t.mute).length > 0 ? (
                tracks
                  .filter((t) => !t.mute)
                  .slice(0, 6)
                  .map((trk) => (
                    <span key={trk.id} className="flex items-center gap-1 text-[#cfdad4]">
                      <span
                        className="w-2 h-0.5 inline-block rounded-full"
                        style={{ backgroundColor: trk.color || '#57d99f' }}
                      />
                      <span className="truncate max-w-[78px]">{trk.name}</span>
                    </span>
                  ))
              ) : (
                <span className="text-[#8e9e95]">All Spectrums · Add tracks to overlay</span>
              )}
            </div>
          ) : (
            <span className="flex items-center gap-1 text-[#cfdad4]">
              <span
                className="w-2.5 h-0.5 inline-block"
                style={{
                  background:
                    colorMode === 'heat'
                      ? 'linear-gradient(90deg, #3b82f6, #57d99f, #f59e0b, #ff3b5c)'
                      : colorMode === 'zones'
                      ? 'linear-gradient(90deg, #818cf8, #38bdf8, #57d99f, #fbbf24)'
                      : 'linear-gradient(90deg, #2563eb, #57d99f, #9be28f)',
                }}
              />
              <span>{selectedTrackObj ? selectedTrackObj.name : 'Master'}</span>
              {channelMode === 'mid-side' && <span className="text-[#8e9e95]">(Mid)</span>}
              {channelMode === 'left-right' && <span className="text-[#8e9e95]">(L)</span>}
            </span>
          )}
          {!isAllTracksMode && channelMode === 'mid-side' && (
            <span className="flex items-center gap-1 text-[#c4b5fd]">
              <span className="w-2 h-0.5 inline-block bg-[#a78bfa]" />
              <span>Side</span>
            </span>
          )}
          {!isAllTracksMode && channelMode === 'left-right' && (
            <span className="flex items-center gap-1 text-[#7dd3fc]">
              <span className="w-2 h-0.5 inline-block bg-[#38bdf8]" />
              <span>Right</span>
            </span>
          )}
          {underlaySourceId !== 'none' && underlaySourceId !== targetSourceId && (
            <span className="flex items-center gap-1 text-[#a5b4fc]">
              <span className="w-2 h-0.5 inline-block bg-[#818cf8]" />
              <span>Underlay: {underlayTrackObj ? underlayTrackObj.name : 'Master'}</span>
            </span>
          )}
          {hasSnapshot && showSnapshot && (
            <span className="flex items-center gap-1 text-[#fcd34d]">
              <span className="w-2 h-0.5 inline-block border-t border-dashed border-[#fbbf24]" />
              <span>Snap</span>
            </span>
          )}
          {refCurveId !== 'none' && (
            <span className="flex items-center gap-1 text-[#bae6fd]">
              <span className="w-2 h-0.5 inline-block border-t border-dotted border-[#bae6fd]" />
              <span>{SPECTRUM_REFERENCE_PRESETS[refCurveId].label}</span>
            </span>
          )}
          <span
            ref={clashBadgeElRef}
            data-testid="spectrum-clash-readout"
            className="items-center gap-1 text-[#fca5a5]"
            style={{ display: 'none' }}
          />
          {!isUltraShort && (
            <span className="text-[#6c7d74] hidden xl:inline">
              Wheel: Zoom · Ctrl+Click: Sweep
            </span>
          )}
        </div>

        {/* Live Precision Crosshair HUD */}
        <div
          ref={crosshairHudRef}
          data-testid="spectrum-crosshair-readout"
          className="absolute bottom-2 right-2.5 px-2 py-0.5 rounded bg-black/55 border border-white/[0.12] text-[10px] font-mono tabular-nums text-[#e6ece9] pointer-events-none transition-opacity duration-100"
          style={{ opacity: 0 }}
        />

        {/* Active Narrow-Band Solo Sweep Indicator */}
        <div
          ref={sweepHudRef}
          data-testid="spectrum-sweep-readout"
          className="absolute top-6 right-2.5 px-2 py-0.5 rounded bg-black/60 border border-[#57d99f]/50 text-[10px] font-mono tabular-nums text-[#57d99f] pointer-events-none transition-opacity duration-100 flex items-center gap-1"
          style={{ opacity: 0 }}
        >
          <Volume2 className="w-3 h-3" />
          <span />
        </div>

        {/* Clipboard / Snapshot Toast Confirmation */}
        {copiedLabel && (
          <div
            data-testid="spectrum-copy-toast"
            className="absolute bottom-8 right-2.5 px-2 py-0.5 rounded bg-[#14231c] border border-[#57d99f]/50 text-[10px] font-mono text-[#57d99f] pointer-events-none"
          >
            {copiedLabel}
          </div>
        )}

        {/* Non-Intrusive Beginner Mix Hint Badges (bottom-left) */}
        {showHints && mixHints.length > 0 && (
          <div
            data-testid="spectrum-mix-hints"
            className="absolute bottom-6 left-8 flex flex-wrap items-center gap-1.5"
          >
            {mixHints.map((hint) => (
              <button
                key={hint.id}
                type="button"
                onClick={() => handleJumpSweepHint(hint.freqHz)}
                className={`flex items-center gap-1.5 px-2 py-0.5 rounded border text-[9.5px] font-mono cursor-pointer transition-colors ${
                  hint.severity === 'warn'
                    ? 'bg-[#1c150c]/80 border-[#f59e0b]/45 text-[#fcd34d] hover:border-[#f59e0b]'
                    : 'bg-black/45 border-white/[0.14] text-[#cfdad4] hover:border-[#57d99f]/50'
                }`}
                title={`${hint.detail} — Click to solo-audition ${Math.round(hint.freqHz)} Hz briefly`}
              >
                <Sparkles className="w-2.5 h-2.5 opacity-80" />
                <span className="font-semibold">{hint.title}</span>
                <span className="text-[#8e9e95] hidden sm:inline">· {hint.detail}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Compact Integrated Metering Strip + Mini Stereo Phase Scope (Goniometer) */}
      {showMeters && !isShortHeight && (
        <div
          data-testid="spectrum-metering-strip"
          className="h-9 px-3 bg-white/[0.03] border-t border-white/[0.08] flex items-center justify-between gap-4 text-[10px] font-mono tabular-nums shrink-0 overflow-x-auto"
        >
          <div className="flex items-center gap-4 shrink-0">
            <div className="flex items-center gap-1.5">
              <span className="text-[#788a81]">Sample Peak</span>
              <span ref={samplePeakElRef} className="text-[#e6ece9] font-semibold w-10 text-right">
                -∞
              </span>
              <span className="text-[#64756c]">dBFS</span>
            </div>

            <div className="h-3 w-px bg-white/[0.08]" />

            <div className="flex items-center gap-1.5">
              <span className="text-[#788a81]">True Peak</span>
              <span
                ref={truePeakElRef}
                data-testid="spectrum-true-peak"
                className="text-[#e6ece9] font-semibold w-10 text-right"
              >
                -∞
              </span>
              <span className="text-[#64756c]">dBTP</span>
            </div>

            <button
              ref={clipBadgeElRef}
              type="button"
              data-testid="spectrum-clip-indicator"
              data-clipped="false"
              onClick={handleReset}
              className="px-1.5 py-0.5 rounded border border-white/10 bg-white/[0.04] text-[9px] font-bold tracking-wider cursor-pointer transition-colors"
              title="Clipping indicator (clicks to reset peak & clip hold)"
            >
              CLIP
            </button>

            <div className="h-3 w-px bg-white/[0.08]" />

            <div className="flex items-center gap-1.5">
              <span className="text-[#788a81]">RMS</span>
              <span ref={rmsElRef} className="text-[#cfdad4] font-semibold w-10 text-right">
                -∞
              </span>
              <span className="text-[#64756c]">dB</span>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-[#788a81]">Int LUFS</span>
              <span
                ref={lufsElRef}
                data-testid="spectrum-integrated-lufs"
                className="text-[#57d99f] font-semibold w-10 text-right"
              >
                -∞
              </span>
              <span className="text-[#64756c]">LUFS</span>
            </div>
          </div>

          {/* Stereo Correlation Meter (-1 to +1) + Mini Goniometer Phase Scope */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="flex items-center gap-1.5">
              <span className="text-[#788a81]">Phase</span>
              <canvas
                ref={goniometerCanvasRef}
                data-testid="spectrum-goniometer-canvas"
                width={44}
                height={28}
                title="Real-time Stereo Goniometer Phase Scope (vertical = mono center, diagonal = L/R, horizontal = out-of-phase)"
                className="w-11 h-7 rounded-[3px] bg-black/25 border border-white/[0.12] shrink-0"
              />
            </div>

            <div className="h-4 w-px bg-white/[0.08]" />

            <span className="text-[#788a81]">Correlation</span>
            <span className="text-[9px] text-[#64756c]">-1</span>
            <div className="relative w-24 h-2.5 rounded-[2px] bg-black/30 border border-white/[0.1] overflow-hidden">
              <div className="absolute left-1/2 top-0 bottom-0 w-px bg-white/25 z-10" />
              <div
                ref={corrBarElRef}
                className="absolute top-0.5 bottom-0.5 transition-[left,width] duration-75"
                style={{ left: '50%', width: '48%', backgroundColor: '#57d99f' }}
              />
            </div>
            <span className="text-[9px] text-[#64756c]">+1</span>
            <span
              ref={corrValueElRef}
              data-testid="spectrum-correlation-value"
              className="w-11 text-right font-semibold text-[#57d99f]"
            >
              +1.00
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
