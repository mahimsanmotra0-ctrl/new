import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Crosshair,
  Eye,
  EyeOff,
  HelpCircle,
  Lock,
  RotateCcw,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { AudioEngine } from '../audio/AudioEngine';
import { Track } from '../types/daw';
import {
  applySpectralBallistics,
  analyzeStereoLoudness,
  canvasXToFreq,
  canvasYToDb,
  computeMagnitudeSpectrumDb,
  createLoudnessAccumulator,
  dbToCanvasY,
  detectMixHints,
  formatFrequencyLabel,
  freqToCanvasX,
  freqToNoteInfo,
  MAX_SPECTRUM_DB,
  MIN_SPECTRUM_DB,
  MixHintBadge,
  sampleLogSpectrumPoints,
  SPECTRUM_FREQUENCY_ZONES,
  SPECTRUM_MODES,
  SpectrumChannelMode,
  SpectrumModePreset,
} from '../utils/spectrumDsp';

export type SpectrumTargetSource = 'master' | string;

interface SpectrumAnalyzerPanelProps {
  tracks: Track[];
  targetSourceId: SpectrumTargetSource;
  onChangeTargetSource: (sourceId: SpectrumTargetSource) => void;
  isPlaying: boolean;
}

const LOG_POINTS = 240;
const MAX_RING = 8192;

const FREQ_GRID_LINES = [
  { hz: 20, label: '20' },
  { hz: 30, label: '30' },
  { hz: 50, label: '50' },
  { hz: 100, label: '100' },
  { hz: 200, label: '200' },
  { hz: 300, label: '300' },
  { hz: 500, label: '500' },
  { hz: 1000, label: '1k' },
  { hz: 2000, label: '2k' },
  { hz: 3000, label: '3k' },
  { hz: 5000, label: '5k' },
  { hz: 10000, label: '10k' },
  { hz: 20000, label: '20k' },
];

const DB_GRID_LINES = [0, -12, -24, -36, -48, -60, -72, -84, -90];

const SLOPE_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 4.5, label: '4.5 dB/oct' },
  { value: 3.0, label: '3.0 dB/oct' },
  { value: 0, label: '0 dB/oct Flat' },
  { value: 6.0, label: '6.0 dB/oct' },
];

export const SpectrumAnalyzerPanel: React.FC<SpectrumAnalyzerPanelProps> = ({
  tracks,
  targetSourceId,
  onChangeTargetSource,
  isPlaying,
}) => {
  const audioEngine = useMemo(() => AudioEngine.getInstance(), []);

  const [underlaySourceId, setUnderlaySourceId] = useState<string>('none');
  const [modePreset, setModePreset] = useState<SpectrumModePreset>('high-res');
  const [slopeDbPerOct, setSlopeDbPerOct] = useState<number>(4.5);
  const [channelMode, setChannelMode] = useState<SpectrumChannelMode>('stereo');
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
  const canvasDimsRef = useRef<{ width: number; height: number; dpr: number }>({
    width: 960,
    height: 220,
    dpr: 1,
  });

  // Direct DOM refs for 60 FPS crosshair & 20 Hz metering without React re-render overhead
  const crosshairHudRef = useRef<HTMLDivElement | null>(null);
  const sweepHudRef = useRef<HTMLDivElement | null>(null);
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
    hasFrozenSnapshot: false,
  });

  const liveSettingsRef = useRef({
    targetSourceId,
    underlaySourceId,
    modePreset,
    slopeDbPerOct,
    channelMode,
    smoothing,
    showPeakHold,
    isFrozen,
    showZones,
    showHints,
    showMeters,
    primaryColor: '#57d99f',
    underlayColor: '#f59e0b',
  });

  const selectedTrackObj = useMemo(
    () => (targetSourceId === 'master' ? null : tracks.find((t) => t.id === targetSourceId) || null),
    [tracks, targetSourceId]
  );

  const underlayTrackObj = useMemo(
    () =>
      underlaySourceId === 'none' || underlaySourceId === 'master'
        ? null
        : tracks.find((t) => t.id === underlaySourceId) || null,
    [tracks, underlaySourceId]
  );

  useEffect(() => {
    liveSettingsRef.current = {
      targetSourceId,
      underlaySourceId,
      modePreset,
      slopeDbPerOct,
      channelMode,
      smoothing,
      showPeakHold,
      isFrozen,
      showZones,
      showHints,
      showMeters,
      primaryColor: selectedTrackObj?.color || '#57d99f',
      underlayColor: underlayTrackObj?.color || '#f59e0b',
    };
  }, [
    targetSourceId,
    underlaySourceId,
    modePreset,
    slopeDbPerOct,
    channelMode,
    smoothing,
    showPeakHold,
    isFrozen,
    showZones,
    showHints,
    showMeters,
    selectedTrackObj?.color,
    underlayTrackObj?.color,
  ]);

  // Register inspected tracks so synth voices route through per-track WebAudio nodes & taps
  useEffect(() => {
    const inspected: string[] = [];
    if (targetSourceId !== 'master') inspected.push(targetSourceId);
    if (underlaySourceId !== 'none' && underlaySourceId !== 'master') {
      inspected.push(underlaySourceId);
    }
    audioEngine.setSpectrumInspectedTracks(inspected);
    return () => {
      audioEngine.setSpectrumInspectedTracks([]);
    };
  }, [audioEngine, targetSourceId, underlaySourceId]);

  // Ensure valid source if targeted track was deleted
  useEffect(() => {
    if (targetSourceId !== 'master' && !tracks.some((t) => t.id === targetSourceId)) {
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

  const handleSelectMode = useCallback((nextMode: SpectrumModePreset) => {
    setModePreset(nextMode);
    setSmoothing(SPECTRUM_MODES[nextMode].defaultSmoothing);
    resetTriggerRef.current = true;
  }, []);

  // ResizeObserver for crisp HiDPI canvas sizing
  useEffect(() => {
    const container = canvasContainerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(240, Math.floor(rect.width));
      const height = Math.max(110, Math.floor(rect.height));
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

  // Clean up solo sweep filter if unmounted or window loses focus
  useEffect(() => {
    const releaseSweep = () => {
      if (soloSweepRef.current.active) {
        soloSweepRef.current.active = false;
        audioEngine.setSpectrumSoloSweep(false, soloSweepRef.current.freqHz);
        if (sweepHudRef.current) sweepHudRef.current.style.opacity = '0';
      }
    };
    window.addEventListener('mouseup', releaseSweep);
    window.addEventListener('blur', releaseSweep);
    return () => {
      window.removeEventListener('mouseup', releaseSweep);
      window.removeEventListener('blur', releaseSweep);
      releaseSweep();
    };
  }, [audioEngine]);

  // 60 FPS decoupled canvas + DSP ring-buffer sampling loop
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let lastMeterDomUpdate = 0;
    let lastHintUpdate = 0;
    let lastHintSig = '';

    const drawCurve = (
      ctx: CanvasRenderingContext2D,
      freqs: Float32Array,
      valuesDb: Float32Array,
      width: number,
      height: number,
      strokeColor: string,
      fillStyle: string | CanvasGradient | null,
      lineWidth: number = 1.5,
      dashed: boolean = false
    ) => {
      ctx.save();
      if (dashed) ctx.setLineDash([4, 3]);
      ctx.beginPath();

      const len = LOG_POINTS;
      let prevX = freqToCanvasX(freqs[0], width);
      let prevY = dbToCanvasY(valuesDb[0], height, MIN_SPECTRUM_DB, MAX_SPECTRUM_DB);
      ctx.moveTo(prevX, prevY);

      for (let i = 1; i < len; i++) {
        const x = freqToCanvasX(freqs[i], width);
        const y = dbToCanvasY(valuesDb[i], height, MIN_SPECTRUM_DB, MAX_SPECTRUM_DB);
        const midX = (prevX + x) * 0.5;
        const midY = (prevY + y) * 0.5;
        ctx.quadraticCurveTo(prevX, prevY, midX, midY);
        prevX = x;
        prevY = y;
      }
      ctx.lineTo(prevX, prevY);

      if (fillStyle) {
        ctx.save();
        ctx.lineTo(width, height + 2);
        ctx.lineTo(0, height + 2);
        ctx.closePath();
        ctx.fillStyle = fillStyle;
        ctx.fill();
        ctx.restore();

        // Redraw stroke path cleanly over fill
        ctx.beginPath();
        prevX = freqToCanvasX(freqs[0], width);
        prevY = dbToCanvasY(valuesDb[0], height, MIN_SPECTRUM_DB, MAX_SPECTRUM_DB);
        ctx.moveTo(prevX, prevY);
        for (let i = 1; i < len; i++) {
          const x = freqToCanvasX(freqs[i], width);
          const y = dbToCanvasY(valuesDb[i], height, MIN_SPECTRUM_DB, MAX_SPECTRUM_DB);
          const midX = (prevX + x) * 0.5;
          const midY = (prevY + y) * 0.5;
          ctx.quadraticCurveTo(prevX, prevY, midX, midY);
          prevX = x;
          prevY = y;
        }
        ctx.lineTo(prevX, prevY);
      }

      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = lineWidth;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.restore();
    };

    const tick = (now: number) => {
      const dtSec = Math.min(0.1, Math.max(0.004, (now - lastTime) / 1000));
      lastTime = now;

      const cfg = liveSettingsRef.current;
      const fftSize = SPECTRUM_MODES[cfg.modePreset].fftSize;
      const ws = workspaceRef.current;

      // 1. Read non-blocking audio ring buffers into preallocated scratch arrays
      const { sampleRate } = audioEngine.readStereoSpectrumTimeDomain(
        cfg.targetSourceId,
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
        // Stereo combined average in time-domain or power-domain (use L+R stereo energy)
        computeMagnitudeSpectrumDb(leftSlice, fftSize, ws.reScratch, ws.imScratch, ws.binsPrimary);
        computeMagnitudeSpectrumDb(rightSlice, fftSize, ws.reScratch, ws.imScratch, ws.binsSecondary);
        const binCount = (fftSize >>> 1) + 1;
        for (let b = 0; b < binCount; b++) {
          // Power average between L and R so stereo panned elements both appear accurately
          const lDb = ws.binsPrimary[b];
          const rDb = ws.binsSecondary[b];
          ws.binsPrimary[b] = Math.max(lDb, rDb) * 0.72 + ((lDb + rDb) * 0.5) * 0.28;
        }
      }

      const resetFlag = resetTriggerRef.current;
      resetTriggerRef.current = false;

      sampleLogSpectrumPoints({
        binsDb: ws.binsPrimary,
        sampleRate,
        fftSize,
        pointCount: LOG_POINTS,
        slopeDbPerOct: cfg.slopeDbPerOct,
        outDb: ws.targetPrimary,
        outFreqs: ws.freqs,
      });

      applySpectralBallistics({
        targetDb: ws.targetPrimary,
        smoothedDb: ws.smoothedPrimary,
        peakHoldDb: ws.peakHoldPrimary,
        smoothing: cfg.smoothing,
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
        });
        applySpectralBallistics({
          targetDb: ws.targetSecondary,
          smoothedDb: ws.smoothedSecondary,
          peakHoldDb: ws.peakHoldSecondary,
          smoothing: cfg.smoothing,
          dtSec,
          resetPeak: resetFlag,
        });
      }

      // Optional underlay track comparison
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
        });
        applySpectralBallistics({
          targetDb: ws.targetUnderlay,
          smoothedDb: ws.smoothedUnderlay,
          peakHoldDb: ws.underlayPeakDummy,
          smoothing: cfg.smoothing,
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
          // Correlation bar spans -1..+1 relative to center 50%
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

      // 3. Draw Canvas at 60 FPS
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const { width, height, dpr } = canvasDimsRef.current;
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, width, height);

          // Base dark studio canvas
          ctx.fillStyle = '#0c100e';
          ctx.fillRect(0, 0, width, height);

          // Beginner Frequency Zones subtle bands & top labels
          if (cfg.showZones) {
            ctx.save();
            ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
            ctx.textBaseline = 'top';
            SPECTRUM_FREQUENCY_ZONES.forEach((zone, idx) => {
              const x0 = freqToCanvasX(zone.minHz, width);
              const x1 = freqToCanvasX(zone.maxHz, width);
              if (idx % 2 === 1) {
                ctx.fillStyle = 'rgba(255, 255, 255, 0.018)';
                ctx.fillRect(x0, 0, x1 - x0, height);
              }
              if (idx > 0) {
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(x0, 0);
                ctx.lineTo(x0, height);
                ctx.stroke();
              }
              if (x1 - x0 > 46) {
                ctx.fillStyle = 'rgba(165, 181, 173, 0.56)';
                ctx.fillText(zone.label, x0 + 6, 5);
              }
            });
            ctx.restore();
          }

          // Horizontal dB Grid Lines (-90 to 0 dB)
          ctx.save();
          ctx.font = '500 9px ui-monospace, SFMono-Regular, Menlo, monospace';
          ctx.textBaseline = 'middle';
          for (const db of DB_GRID_LINES) {
            const y = Math.round(dbToCanvasY(db, height, MIN_SPECTRUM_DB, MAX_SPECTRUM_DB)) + 0.5;
            if (y < 10 || y > height - 8) continue;
            ctx.strokeStyle =
              db === 0
                ? 'rgba(244, 63, 94, 0.32)'
                : db === -24 || db === -48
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

          // Vertical Logarithmic Frequency Grid Lines (20 Hz to 20 kHz)
          ctx.textBaseline = 'bottom';
          for (const tickLine of FREQ_GRID_LINES) {
            const x = Math.round(freqToCanvasX(tickLine.hz, width)) + 0.5;
            ctx.strokeStyle =
              tickLine.hz === 100 || tickLine.hz === 1000 || tickLine.hz === 10000
                ? 'rgba(255, 255, 255, 0.09)'
                : 'rgba(255, 255, 255, 0.04)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, height);
            ctx.stroke();

            if (x > 22 && x < width - 16) {
              ctx.fillStyle = 'rgba(142, 158, 149, 0.78)';
              ctx.fillText(tickLine.label, x + 3, height - 4);
            }
          }
          ctx.restore();

          // Underlay comparison curve behind primary
          if (hasUnderlay) {
            const uGrad = ctx.createLinearGradient(0, 0, 0, height);
            uGrad.addColorStop(0, `${cfg.underlayColor}44`);
            uGrad.addColorStop(1, `${cfg.underlayColor}05`);
            drawCurve(
              ctx,
              ws.freqs,
              ws.smoothedUnderlay,
              width,
              height,
              `${cfg.underlayColor}cc`,
              uGrad,
              1.3
            );
          }

          // Primary spectrum fill + stroke
          const primColor = cfg.primaryColor || '#57d99f';
          const grad = ctx.createLinearGradient(0, 0, 0, height);
          grad.addColorStop(0, `${primColor}52`);
          grad.addColorStop(0.65, `${primColor}1c`);
          grad.addColorStop(1, `${primColor}03`);

          drawCurve(ctx, ws.freqs, ws.smoothedPrimary, width, height, primColor, grad, 1.75);

          // Secondary trace for Mid/Side (Side = amber) or Left/Right (Right = sky blue)
          if (hasSecondary) {
            const secColor = cfg.channelMode === 'mid-side' ? '#f59e0b' : '#38bdf8';
            const secGrad = ctx.createLinearGradient(0, 0, 0, height);
            secGrad.addColorStop(0, `${secColor}30`);
            secGrad.addColorStop(1, `${secColor}03`);
            drawCurve(ctx, ws.freqs, ws.smoothedSecondary, width, height, secColor, secGrad, 1.35);
          }

          // Peak Hold trace
          if (cfg.showPeakHold) {
            drawCurve(
              ctx,
              ws.freqs,
              ws.peakHoldPrimary,
              width,
              height,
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
              height,
              '#e2e8f0',
              null,
              1.5,
              true
            );
            if (hasSecondary) {
              drawCurve(
                ctx,
                ws.freqs,
                ws.frozenSecondary,
                width,
                height,
                'rgba(245, 158, 11, 0.75)',
                null,
                1.1,
                true
              );
            }
          }

          // Narrow-band Solo Sweep bracket overlay while sweeping
          if (soloSweepRef.current.active) {
            const sf = soloSweepRef.current.freqHz;
            const bwLeft = freqToCanvasX(sf * 0.86, width);
            const bwRight = freqToCanvasX(sf * 1.16, width);
            const sx = freqToCanvasX(sf, width);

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

          // Hover Precision Crosshair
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
  }, [audioEngine, isPlaying]);

  const updateCrosshairFromPointer = useCallback(
    (clientX: number, clientY: number, engageSweep: boolean, updateSweepIfActive: boolean) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const x = Math.max(0, Math.min(rect.width, clientX - rect.left));
      const y = Math.max(0, Math.min(rect.height, clientY - rect.top));
      const freqHz = canvasXToFreq(x, rect.width);
      const db = canvasYToDb(y, rect.height, MIN_SPECTRUM_DB, MAX_SPECTRUM_DB);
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

  const handleCanvasContextMenu = async (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const freqHz = canvasXToFreq(x, rect.width);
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
      data-testid="spectrum-analyzer-panel"
      data-target-source={targetSourceId}
      className="flex-1 flex flex-col min-h-0 bg-[#0d110f] text-[#dbe4df] select-none overflow-hidden"
    >
      {/* Top Precision Control Ribbon */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-[#121714] border-b border-white/[0.08] text-[10.5px] font-mono shrink-0">
        {/* Left Group: Source, Compare Underlay, Resolution Mode, Slope, Stereo Mode */}
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {/* Source Selector */}
          <label className="flex items-center gap-1.5 text-[#8e9e95]">
            <Activity className="w-3.5 h-3.5 text-[#57d99f] shrink-0" />
            <span className="hidden sm:inline">Source</span>
            <select
              data-testid="spectrum-source-select"
              value={targetSourceId}
              onChange={(e) => onChangeTargetSource(e.target.value)}
              className="bg-[#181f1b] border border-white/[0.1] rounded px-2 py-0.5 text-[10.5px] text-[#e6ece9] focus:outline-none focus:border-[#57d99f] cursor-pointer"
            >
              <option value="master">Master Bus (Out 1/2)</option>
              {tracks.map((trk) => (
                <option key={trk.id} value={trk.id}>
                  {trk.name}
                </option>
              ))}
            </select>
          </label>

          {/* Underlay Comparison Track */}
          <label className="flex items-center gap-1.5 text-[#8e9e95]">
            <span>Underlay</span>
            <select
              data-testid="spectrum-underlay-select"
              value={underlaySourceId}
              onChange={(e) => setUnderlaySourceId(e.target.value)}
              className="bg-[#181f1b] border border-white/[0.1] rounded px-2 py-0.5 text-[10.5px] text-[#e6ece9] focus:outline-none focus:border-[#f59e0b] cursor-pointer"
            >
              <option value="none">Off</option>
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

          {/* Resolution / Analysis Mode */}
          <select
            data-testid="spectrum-mode-select"
            value={modePreset}
            onChange={(e) => handleSelectMode(e.target.value as SpectrumModePreset)}
            className="bg-[#181f1b] border border-white/[0.1] rounded px-2 py-0.5 text-[10.5px] text-[#dbe4df] focus:outline-none focus:border-[#57d99f] cursor-pointer"
            title={SPECTRUM_MODES[modePreset].description}
          >
            {Object.values(SPECTRUM_MODES).map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>

          {/* Visual Slope / Tilt */}
          <select
            data-testid="spectrum-slope-select"
            value={String(slopeDbPerOct)}
            onChange={(e) => setSlopeDbPerOct(Number(e.target.value))}
            className="bg-[#181f1b] border border-white/[0.1] rounded px-2 py-0.5 text-[10.5px] text-[#dbe4df] focus:outline-none focus:border-[#57d99f] cursor-pointer"
            title="Frequency tilt slope around 1 kHz (4.5 dB/oct SPAN default)"
          >
            {SLOPE_OPTIONS.map((opt) => (
              <option key={opt.label} value={opt.value}>
                Slope {opt.label}
              </option>
            ))}
          </select>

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
                className={`px-2 py-0.5 rounded-[3px] transition-colors cursor-pointer whitespace-nowrap ${
                  channelMode === opt.id
                    ? 'bg-[#57d99f] text-stone-950 font-bold'
                    : 'text-[#8e9e95] hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Right Group: Smoothing, Peak, Freeze, Sweep, Zones, Hints, Meters, Reset */}
        <div className="flex flex-wrap items-center gap-1.5">
          <label className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#181f1b] border border-white/[0.08] text-[#8e9e95]">
            <span>Smooth</span>
            <input
              data-testid="spectrum-smoothing-slider"
              type="range"
              min={0}
              max={92}
              value={Math.round(smoothing * 100)}
              onChange={(e) => setSmoothing(Number(e.target.value) / 100)}
              className="w-14 h-1 bg-[#252c28] rounded appearance-none cursor-pointer accent-[#57d99f]"
            />
            <span className="w-7 text-right tabular-nums text-[#cfdad4]">
              {Math.round(smoothing * 100)}%
            </span>
          </label>

          <button
            type="button"
            data-testid="spectrum-peak-toggle"
            aria-pressed={showPeakHold}
            onClick={() => setShowPeakHold((v) => !v)}
            className={`px-2 py-0.5 rounded border transition-colors cursor-pointer whitespace-nowrap ${
              showPeakHold
                ? 'bg-white/[0.12] border-white/25 text-white font-semibold'
                : 'bg-[#181f1b] border-white/[0.08] text-[#7b8c83] hover:text-white'
            }`}
            title="Toggle Peak-Hold Envelope Line"
          >
            Peak
          </button>

          <button
            type="button"
            data-testid="spectrum-freeze-btn"
            aria-pressed={isFrozen}
            onClick={handleToggleFreeze}
            className={`flex items-center gap-1 px-2 py-0.5 rounded border transition-colors cursor-pointer whitespace-nowrap ${
              isFrozen
                ? 'bg-[#f59e0b]/20 border-[#f59e0b]/60 text-[#fcd34d] font-bold'
                : 'bg-[#181f1b] border-white/[0.08] text-[#9eb0a7] hover:text-white'
            }`}
            title="Freeze current spectrum snapshot for A/B visual comparison"
          >
            <Lock className="w-2.5 h-2.5" />
            <span>{isFrozen ? 'Frozen' : 'Hold'}</span>
          </button>

          <button
            type="button"
            data-testid="spectrum-solo-sweep-toggle"
            aria-pressed={soloSweepArmed}
            onClick={() => setSoloSweepArmed((v) => !v)}
            className={`flex items-center gap-1 px-2 py-0.5 rounded border transition-colors cursor-pointer whitespace-nowrap ${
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
            className={`px-2 py-0.5 rounded border transition-colors cursor-pointer whitespace-nowrap ${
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
            className={`flex items-center gap-1 px-2 py-0.5 rounded border transition-colors cursor-pointer whitespace-nowrap ${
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
            className="flex items-center gap-1 px-2 py-0.5 rounded border bg-[#181f1b] border-white/[0.08] text-[#9eb0a7] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            title={showMeters ? 'Hide bottom metering strip for wide view' : 'Show loudness & correlation meters'}
          >
            {showMeters ? <Eye className="w-2.5 h-2.5" /> : <EyeOff className="w-2.5 h-2.5" />}
            <span>Meters</span>
          </button>

          <button
            type="button"
            data-testid="spectrum-reset-btn"
            onClick={handleReset}
            className="flex items-center gap-1 px-2 py-0.5 rounded border bg-[#181f1b] border-white/[0.08] text-[#9eb0a7] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            title="Reset Peak Hold, True Peak Max, Clip indicator, and Integrated LUFS"
          >
            <RotateCcw className="w-2.5 h-2.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Main 60 FPS FFT Canvas Stage */}
      <div
        ref={canvasContainerRef}
        className="relative flex-1 min-h-0 overflow-hidden bg-[#0c100e]"
      >
        <canvas
          ref={canvasRef}
          data-testid="spectrum-fft-canvas"
          onMouseDown={handleCanvasMouseDown}
          onMouseMove={handleCanvasMouseMove}
          onMouseLeave={handleCanvasMouseLeave}
          onContextMenu={handleCanvasContextMenu}
          className="block w-full h-full cursor-crosshair"
        />

        {/* Legend & Active Comparison Readout (top-right subtle monospace text, zero pill clutter) */}
        <div className="absolute top-1.5 right-2.5 flex items-center gap-3 text-[9.5px] font-mono pointer-events-none">
          <span className="flex items-center gap-1 text-[#cfdad4]">
            <span
              className="w-2 h-0.5 inline-block"
              style={{ backgroundColor: selectedTrackObj?.color || '#57d99f' }}
            />
            <span>{selectedTrackObj ? selectedTrackObj.name : 'Master'}</span>
            {channelMode === 'mid-side' && <span className="text-[#8e9e95]">(Mid)</span>}
            {channelMode === 'left-right' && <span className="text-[#8e9e95]">(L)</span>}
          </span>
          {channelMode === 'mid-side' && (
            <span className="flex items-center gap-1 text-[#fcd34d]">
              <span className="w-2 h-0.5 inline-block bg-[#f59e0b]" />
              <span>Side</span>
            </span>
          )}
          {channelMode === 'left-right' && (
            <span className="flex items-center gap-1 text-[#7dd3fc]">
              <span className="w-2 h-0.5 inline-block bg-[#38bdf8]" />
              <span>Right</span>
            </span>
          )}
          {underlaySourceId !== 'none' && underlaySourceId !== targetSourceId && (
            <span className="flex items-center gap-1 text-[#fcd34d]">
              <span
                className="w-2 h-0.5 inline-block"
                style={{ backgroundColor: underlayTrackObj?.color || '#f59e0b' }}
              />
              <span>Underlay: {underlayTrackObj ? underlayTrackObj.name : 'Master'}</span>
            </span>
          )}
          <span className="text-[#6c7d74] hidden md:inline">
            Ctrl+Click: Sweep Solo · Right-Click: Copy Hz
          </span>
        </div>

        {/* Live Precision Crosshair HUD */}
        <div
          ref={crosshairHudRef}
          data-testid="spectrum-crosshair-readout"
          className="absolute bottom-2 right-2.5 px-2 py-0.5 rounded bg-[#0a0d0b]/90 border border-white/[0.12] text-[10px] font-mono tabular-nums text-[#e6ece9] pointer-events-none transition-opacity duration-100"
          style={{ opacity: 0 }}
        />

        {/* Active Narrow-Band Solo Sweep Indicator */}
        <div
          ref={sweepHudRef}
          data-testid="spectrum-sweep-readout"
          className="absolute top-6 right-2.5 px-2 py-0.5 rounded bg-[#0e1914]/95 border border-[#57d99f]/50 text-[10px] font-mono tabular-nums text-[#57d99f] pointer-events-none transition-opacity duration-100 flex items-center gap-1"
          style={{ opacity: 0 }}
        >
          <Volume2 className="w-3 h-3" />
          <span />
        </div>

        {/* Clipboard Copy Confirmation */}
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
                    ? 'bg-[#1c150c]/90 border-[#f59e0b]/45 text-[#fcd34d] hover:border-[#f59e0b]'
                    : 'bg-[#101815]/90 border-white/[0.14] text-[#cfdad4] hover:border-[#57d99f]/50'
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

      {/* Compact Integrated Metering Strip (Toggleable) */}
      {showMeters && (
        <div
          data-testid="spectrum-metering-strip"
          className="h-8 px-3 bg-[#101512] border-t border-white/[0.08] flex items-center justify-between gap-4 text-[10px] font-mono tabular-nums shrink-0 overflow-x-auto"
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

          {/* Stereo Correlation Meter (-1 to +1) */}
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[#788a81]">Correlation</span>
            <span className="text-[9px] text-[#64756c]">-1</span>
            <div className="relative w-28 h-2.5 rounded-[2px] bg-[#0a0d0b] border border-white/[0.1] overflow-hidden">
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
