import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Copy,
  Eye,
  Headphones,
  Layers,
  ListTree,
  Music2,
  Pause,
  Plus,
  Power,
  RotateCcw,
  ShieldAlert,
  Snowflake,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { MasterFxCardNode, MasterFxChainNode, Track } from '../types/daw';
import {
  AbleEqAnalyzerResolution,
  AbleEqBand,
  AbleEqCharacterMode,
  AbleEqFilterShape,
  AbleEqLinearRes,
  AbleEqPhaseMode,
  AbleEqProState,
  AbleEqSlope,
  AbleEqStereoMode,
} from '../types/ableEqPro';
import {
  ABLE_EQ_CHARACTER_MODES,
  ABLE_EQ_MAX_HZ,
  ABLE_EQ_MIN_HZ,
  ABLE_EQ_PRESETS,
  ABLE_EQ_SHAPE_META,
  ABLE_EQ_SLOPES,
  ABLE_EQ_STEREO_MODES,
  MAX_ABLE_EQ_BANDS,
  ableEqFreqToNormX,
  ableEqNormXToFreq,
  analyzerResolutionToFftSize,
  computeAutoGainCompensationDb,
  createAbleEqBand,
  createDefaultAbleEqProState,
  createMaskingCarveBand,
  evaluateAbleEqCurvePoint,
  evaluateBandComplexResponse,
  freqToNearestNoteLabel,
  generateEqMatchBands,
  getAbleEqPdcLatency,
  getPianoNoteAndHarmonics,
  HarmonicGuideLine,
  inferSmartFilterShapeForFreq,
  renumberAbleEqBands,
  sample64BandProfileFromColumns,
  scaleSelectedBandsGain,
} from '../utils/ableEqProDsp';
import {
  computeMagnitudeSpectrumDb,
  computeSlopeTiltDb,
  computeSpectralCollisions,
  evaluateReferenceCurveDb,
  findNearestSpectrumPeak,
  getPianoStripKeys,
  sampleLogSpectrumPoints,
  SpectralCollisionBand,
} from '../utils/spectrumDsp';
import { AudioEngine } from '../audio/AudioEngine';
import { AbleEqRotaryKnob } from './AbleEqRotaryKnob';

interface AbleEqProModalProps {
  isOpen: boolean;
  targetId: 'master' | string;
  targetName: string;
  tracks: Track[];
  state: AbleEqProState;
  activeSlot: 'A' | 'B';
  masterFxChain?: MasterFxChainNode[];
  onSelectTargetId?: (targetId: 'master' | string) => void;
  onToggleTargetEqBypass?: (targetId: 'master' | string) => void;
  onAddEqToTarget?: (targetId: 'master' | string) => void;
  onChangeState: (next: AbleEqProState) => void;
  onToggleAbSlot: () => void;
  onCopyAToB: () => void;
  onClose: () => void;
  embedded?: boolean;
}

function findEqCardInFxChain(chain?: MasterFxChainNode[]): MasterFxCardNode | null {
  if (!chain) return null;
  for (const node of chain) {
    if (node.kind === 'effect' && node.effectId === 'parametric_eq') return node;
    if (node.kind === 'rack') {
      const child = node.children.find((c) => c.effectId === 'parametric_eq');
      if (child) return child;
    }
  }
  return null;
}

function extractEqStateFromCard(card: MasterFxCardNode): AbleEqProState {
  const pro = card.activeSlot === 'B' ? card.ableEqProB : card.ableEqProA;
  if (pro) return pro;
  const legacy = card.activeSlot === 'B' ? card.eqBandsB : card.eqBandsA;
  return createDefaultAbleEqProState(legacy);
}

const SPEC_COLS = 180;
const MAX_FFT = 8192;

function formatHz(hz: number): string {
  if (hz >= 1000) {
    return `${(hz / 1000).toFixed(hz >= 10000 ? 1 : 2)} kHz`;
  }
  return `${hz < 100 ? hz.toFixed(1) : Math.round(hz)} Hz`;
}

function drawFourPointStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  color: string
) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx, cy - radius);
  ctx.quadraticCurveTo(cx, cy, cx + radius, cy);
  ctx.quadraticCurveTo(cx, cy, cx, cy + radius);
  ctx.quadraticCurveTo(cx, cy, cx - radius, cy);
  ctx.quadraticCurveTo(cx, cy, cx, cy - radius);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export const AbleEqProModal: React.FC<AbleEqProModalProps> = ({
  isOpen,
  targetId,
  targetName,
  tracks,
  state,
  activeSlot,
  masterFxChain,
  onSelectTargetId,
  onToggleTargetEqBypass,
  onAddEqToTarget,
  onChangeState,
  onToggleAbSlot,
  onCopyAToB,
  onClose,
  embedded = false,
}) => {
  const audioEngine = useMemo(() => AudioEngine.getInstance(), []);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  const [showInstancesRail, setShowInstancesRail] = useState(false);
  const [holdSoloRestoreRef] = useState<{ bandId: string; prevSolo: boolean } | null>(null);
  const momentarySoloRef = useRef<{ bandId: string; prevSolo: boolean } | null>(holdSoloRestoreRef);
  const [showEqMatchPanel, setShowEqMatchPanel] = useState(false);
  const [showPhaseCurve, setShowPhaseCurve] = useState(false);
  const [activeHarmonics, setActiveHarmonics] = useState<HarmonicGuideLine[] | null>(null);
  const [activePianoLabel, setActivePianoLabel] = useState<string | null>(null);
  const [hoveredPeak, setHoveredPeak] = useState<{ freqHz: number; db: number } | null>(null);
  const [collisions, setCollisions] = useState<SpectralCollisionBand[]>([]);
  const [contextMenu, setContextMenu] = useState<{
    bandId: string;
    x: number;
    y: number;
  } | null>(null);
  const [marqueeBox, setMarqueeBox] = useState<{
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  } | null>(null);

  // Interaction refs for smooth 60fps pointer drags without stale closures
  const dragModeRef = useRef<
    | null
    | { kind: 'node'; bandId: string; startX: number; startY: number; origFreq: number; origGain: number }
    | { kind: 'dyn_ring'; bandId: string; startY: number; origRange: number }
    | { kind: 'marquee'; startX: number; startY: number }
    | { kind: 'spec_grab'; bandId: string; startY: number; freqHz: number }
  >(null);

  // Pre-allocated typed arrays for 60 FPS zero-allocation DSP & rendering
  const buffersRef = useRef({
    preTimeL: new Float32Array(new ArrayBuffer(MAX_FFT * 4)),
    preTimeR: new Float32Array(new ArrayBuffer(MAX_FFT * 4)),
    postTimeL: new Float32Array(new ArrayBuffer(MAX_FFT * 4)),
    postTimeR: new Float32Array(new ArrayBuffer(MAX_FFT * 4)),
    scTimeL: new Float32Array(new ArrayBuffer(MAX_FFT * 4)),
    scTimeR: new Float32Array(new ArrayBuffer(MAX_FFT * 4)),
    monoBuf: new Float32Array(new ArrayBuffer(MAX_FFT * 4)),
    fftRe: new Float32Array(new ArrayBuffer(MAX_FFT * 4)),
    fftIm: new Float32Array(new ArrayBuffer(MAX_FFT * 4)),
    rawDb: new Float32Array(new ArrayBuffer((MAX_FFT / 2 + 1) * 4)),
    preCols: new Float32Array(new ArrayBuffer(SPEC_COLS * 4)).fill(-96),
    postCols: new Float32Array(new ArrayBuffer(SPEC_COLS * 4)).fill(-96),
    scCols: new Float32Array(new ArrayBuffer(SPEC_COLS * 4)).fill(-96),
    holdCols: new Float32Array(new ArrayBuffer(SPEC_COLS * 4)).fill(-96),
    colFreqs: new Float32Array(new ArrayBuffer(SPEC_COLS * 4)),
    clashCols: new Float32Array(new ArrayBuffer(SPEC_COLS * 4)),
    tmpCols: new Float32Array(new ArrayBuffer(SPEC_COLS * 4)).fill(-96),
    eqMagPts: new Float32Array(new ArrayBuffer(SPEC_COLS * 4)),
    eqPhasePts: new Float32Array(new ArrayBuffer(SPEC_COLS * 4)),
    eqMidPts: new Float32Array(new ArrayBuffer(SPEC_COLS * 4)),
    eqSidePts: new Float32Array(new ArrayBuffer(SPEC_COLS * 4)),
    dynOffsets: {} as Record<string, number>,
    midiFreqs: {} as Record<string, number>,
  });

  // Precompute column log frequencies once
  useEffect(() => {
    const { colFreqs } = buffersRef.current;
    for (let i = 0; i < SPEC_COLS; i++) {
      colFreqs[i] = ableEqNormXToFreq(i / (SPEC_COLS - 1), ABLE_EQ_MIN_HZ, ABLE_EQ_MAX_HZ);
    }
  }, []);

  const pianoKeys = useMemo(() => getPianoStripKeys(12, 108), []); // C0..C8

  const selectedBand = useMemo(() => {
    if (state.selectedBandIds.length === 0) return state.bands[0] || null;
    const primaryId = state.selectedBandIds[state.selectedBandIds.length - 1];
    return state.bands.find((b) => b.id === primaryId) || state.bands[0] || null;
  }, [state.bands, state.selectedBandIds]);

  const competingTracks = useMemo(
    () => tracks.filter((t) => t.id !== targetId),
    [tracks, targetId]
  );

  const pdcInfo = useMemo(
    () => getAbleEqPdcLatency(state.phaseMode, state.linearResolution, 48000),
    [state.phaseMode, state.linearResolution]
  );

  const autoGainPreviewDb = useMemo(
    () => (state.autoGainEnabled ? computeAutoGainCompensationDb(state) : 0),
    [state]
  );

  const updateBand = useCallback(
    (bandId: string, patch: Partial<AbleEqBand>) => {
      const cur = stateRef.current;
      onChangeState({
        ...cur,
        bands: cur.bands.map((b) => (b.id === bandId ? { ...b, ...patch } : b)),
      });
    },
    [onChangeState]
  );

  const deleteBand = useCallback(
    (bandId: string) => {
      const cur = stateRef.current;
      const remaining = renumberAbleEqBands(cur.bands.filter((b) => b.id !== bandId));
      onChangeState({
        ...cur,
        bands: remaining,
        selectedBandIds: cur.selectedBandIds.filter((id) => id !== bandId),
      });
    },
    [onChangeState]
  );

  const addBandAt = useCallback(
    (freqHz: number, gainDb: number, shape?: AbleEqFilterShape, extra?: Partial<AbleEqBand>) => {
      const cur = stateRef.current;
      if (cur.bands.length >= MAX_ABLE_EQ_BANDS) return null;
      const num = cur.bands.length + 1;
      const newBand = createAbleEqBand({
        number: num,
        freqHz: Math.max(ABLE_EQ_MIN_HZ, Math.min(ABLE_EQ_MAX_HZ, freqHz)),
        gainDb: Math.max(-30, Math.min(30, gainDb)),
        shape: shape ?? inferSmartFilterShapeForFreq(freqHz),
        ...extra,
      });
      onChangeState({
        ...cur,
        bands: [...cur.bands, newBand],
        selectedBandIds: [newBand.id],
      });
      return newBand;
    },
    [onChangeState]
  );

  // Coordinate converters matching canvas bounds
  const getCanvasCoords = useCallback((freqHz: number, gainDb: number, w: number, h: number) => {
    const x = ableEqFreqToNormX(freqHz, ABLE_EQ_MIN_HZ, ABLE_EQ_MAX_HZ) * w;
    const range = stateRef.current.dbRange;
    const y = (1 - (gainDb + range) / (range * 2)) * h;
    return { x, y };
  }, []);

  const canvasToFreqGain = useCallback((x: number, y: number, w: number, h: number) => {
    const nx = Math.max(0, Math.min(1, x / Math.max(1, w)));
    const ny = Math.max(0, Math.min(1, y / Math.max(1, h)));
    const range = stateRef.current.dbRange;
    const freqHz = ableEqNormXToFreq(nx, ABLE_EQ_MIN_HZ, ABLE_EQ_MAX_HZ);
    const gainDb = (1 - ny) * (range * 2) - range;
    return { freqHz, gainDb };
  }, []);

  // 60 FPS Render + Real-Time Analyzer & Dynamic EQ Loop
  useEffect(() => {
    if (!isOpen) return;
    let rafId = 0;
    let frameTick = 0;

    const renderFrame = () => {
      const canvas = canvasRef.current;
      const curState = stateRef.current;
      const bufs = buffersRef.current;

      if (canvas) {
        const rect = canvas.getBoundingClientRect();
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const w = Math.max(320, Math.round(rect.width));
        const h = Math.max(180, Math.round(rect.height));
        if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
          canvas.width = Math.round(w * dpr);
          canvas.height = Math.round(h * dpr);
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);

          // Theme-reactive accent colors from CSS variables
          const rootStyles = getComputedStyle(document.documentElement);
          const accent = rootStyles.getPropertyValue('--daw-accent').trim() || '#57d99f';
          const accent2 = rootStyles.getPropertyValue('--daw-accent-2').trim() || '#88bba3';

          // 1. Sample Live Audio Pre/Post & Sidechain/Collision Spectra
          const fftSize = analyzerResolutionToFftSize(curState.analyzer.resolution);
          const { active, sampleRate } = audioEngine.readAbleEqPrePostTimeDomain(
            targetId,
            bufs.preTimeL,
            bufs.preTimeR,
            bufs.postTimeL,
            bufs.postTimeR
          );

          // Tick dynamic EQ envelope followers + MIDI pitch tracking cleanly
          const liveMetrics = audioEngine.getAbleEqLiveMetrics(targetId);
          bufs.dynOffsets = liveMetrics.dynamicOffsets;
          bufs.midiFreqs = liveMetrics.midiFreqs;

          if (!curState.analyzer.frozen) {
            const smoothing = Math.max(0.2, Math.min(0.95, curState.analyzer.speed));
            const halfLen = fftSize / 2 + 1;

            if (curState.analyzer.showPreEq) {
              for (let i = 0; i < fftSize; i++) {
                bufs.monoBuf[i] = 0.5 * (bufs.preTimeL[i] + bufs.preTimeR[i]);
              }
              computeMagnitudeSpectrumDb(bufs.monoBuf, fftSize, bufs.fftRe, bufs.fftIm, bufs.rawDb);
              sampleLogSpectrumPoints({
                binsDb: bufs.rawDb.subarray(0, halfLen),
                sampleRate,
                fftSize,
                pointCount: SPEC_COLS,
                slopeDbPerOct: curState.analyzer.tiltDbOct,
                outDb: bufs.tmpCols,
                minHz: ABLE_EQ_MIN_HZ,
                maxHz: ABLE_EQ_MAX_HZ,
              });
              for (let c = 0; c < SPEC_COLS; c++) {
                bufs.preCols[c] = bufs.preCols[c] * smoothing + bufs.tmpCols[c] * (1 - smoothing);
              }
            }

            if (curState.analyzer.showPostEq) {
              for (let i = 0; i < fftSize; i++) {
                bufs.monoBuf[i] = 0.5 * (bufs.postTimeL[i] + bufs.postTimeR[i]);
              }
              computeMagnitudeSpectrumDb(bufs.monoBuf, fftSize, bufs.fftRe, bufs.fftIm, bufs.rawDb);
              sampleLogSpectrumPoints({
                binsDb: bufs.rawDb.subarray(0, halfLen),
                sampleRate,
                fftSize,
                pointCount: SPEC_COLS,
                slopeDbPerOct: curState.analyzer.tiltDbOct,
                outDb: bufs.tmpCols,
                minHz: ABLE_EQ_MIN_HZ,
                maxHz: ABLE_EQ_MAX_HZ,
              });
              for (let c = 0; c < SPEC_COLS; c++) {
                bufs.postCols[c] = bufs.postCols[c] * smoothing + bufs.tmpCols[c] * (1 - smoothing);
                if (curState.analyzer.peakHold) {
                  bufs.holdCols[c] = Math.max(bufs.holdCols[c] - 0.045, bufs.postCols[c]);
                } else {
                  bufs.holdCols[c] = bufs.postCols[c];
                }
              }
            }

            const scSourceId =
              curState.analyzer.collisionTrackId ||
              curState.bands.find((b) => b.enabled && b.dynamicEnabled && b.sidechainTrackId !== 'self')
                ?.sidechainTrackId ||
              null;

            if (scSourceId && (curState.analyzer.showSidechain || curState.analyzer.collisionTrackId)) {
              audioEngine.readStereoSpectrumTimeDomain(scSourceId, bufs.scTimeL, bufs.scTimeR);
              for (let i = 0; i < fftSize; i++) {
                bufs.monoBuf[i] = 0.5 * (bufs.scTimeL[i] + bufs.scTimeR[i]);
              }
              computeMagnitudeSpectrumDb(bufs.monoBuf, fftSize, bufs.fftRe, bufs.fftIm, bufs.rawDb);
              sampleLogSpectrumPoints({
                binsDb: bufs.rawDb.subarray(0, halfLen),
                sampleRate,
                fftSize,
                pointCount: SPEC_COLS,
                slopeDbPerOct: curState.analyzer.tiltDbOct,
                outDb: bufs.tmpCols,
                minHz: ABLE_EQ_MIN_HZ,
                maxHz: ABLE_EQ_MAX_HZ,
              });
              for (let c = 0; c < SPEC_COLS; c++) {
                bufs.scCols[c] = bufs.scCols[c] * smoothing + bufs.tmpCols[c] * (1 - smoothing);
              }
            }
          }

          // Compute collisions at ~12Hz to avoid excess React state updates
          frameTick++;
          if (curState.analyzer.collisionTrackId && frameTick % 5 === 0) {
            const det = computeSpectralCollisions({
              primaryDb: bufs.postCols,
              secondaryDb: bufs.scCols,
              freqs: bufs.colFreqs,
              outClash: bufs.clashCols,
              minActiveDb: -48,
              maxDeltaDb: 10,
            });
            setCollisions(det.slice(0, 4));
          } else if (!curState.analyzer.collisionTrackId && frameTick % 15 === 0) {
            bufs.clashCols.fill(0);
          }

          // 2. Matte Dark Frosted-Glass Backdrop
          ctx.clearRect(0, 0, w, h);
          const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
          bgGrad.addColorStop(0, 'rgba(13, 17, 15, 0.96)');
          bgGrad.addColorStop(0.5, 'rgba(10, 14, 12, 0.98)');
          bgGrad.addColorStop(1, 'rgba(8, 11, 10, 0.99)');
          ctx.fillStyle = bgGrad;
          ctx.fillRect(0, 0, w, h);

          // Subtle geometric diagonal & four-pointed star cues
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.025)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(0, h);
          ctx.lineTo(w, 0);
          ctx.moveTo(0, 0);
          ctx.lineTo(w, h);
          ctx.stroke();

          // Log-Frequency Gridlines + Labels + 4-pointed star cues at 100Hz / 1kHz / 10kHz
          const hzTicks = [20, 30, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];
          ctx.font = '9px monospace';
          for (const hz of hzTicks) {
            const gx = ableEqFreqToNormX(hz, ABLE_EQ_MIN_HZ, ABLE_EQ_MAX_HZ) * w;
            const isDecade = hz === 100 || hz === 1000 || hz === 10000;
            ctx.strokeStyle = isDecade ? 'rgba(255, 255, 255, 0.075)' : 'rgba(255, 255, 255, 0.032)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(gx, 0);
            ctx.lineTo(gx, h);
            ctx.stroke();

            if (isDecade) {
              drawFourPointStar(ctx, gx, h * 0.5, 4.2, 'rgba(255, 255, 255, 0.14)');
            }
            ctx.fillStyle = 'rgba(190, 205, 196, 0.48)';
            ctx.textAlign = 'center';
            ctx.fillText(hz >= 1000 ? `${hz / 1000}k` : `${hz}`, gx, h - 6);
          }

          // dB Horizontal Gridlines
          const range = curState.dbRange;
          const stepDb = range === 30 ? 10 : range === 18 ? 6 : 3;
          for (let db = -range + stepDb; db <= range - stepDb; db += stepDb) {
            const gy = (1 - (db + range) / (range * 2)) * h;
            const isZero = db === 0;
            ctx.strokeStyle = isZero ? 'rgba(255, 255, 255, 0.14)' : 'rgba(255, 255, 255, 0.035)';
            ctx.lineWidth = isZero ? 1.2 : 1;
            ctx.beginPath();
            ctx.moveTo(0, gy);
            ctx.lineTo(w, gy);
            ctx.stroke();

            ctx.fillStyle = isZero ? 'rgba(225, 238, 230, 0.65)' : 'rgba(170, 188, 178, 0.42)';
            ctx.textAlign = 'left';
            ctx.fillText(`${db > 0 ? `+${db}` : db} dB`, 6, gy - 3);
          }

          // 3. Harmonic Guide Lines (when Piano Ruler key clicked)
          if (activeHarmonics && activeHarmonics.length > 0) {
            for (const hg of activeHarmonics) {
              const hx = ableEqFreqToNormX(hg.freqHz, ABLE_EQ_MIN_HZ, ABLE_EQ_MAX_HZ) * w;
              ctx.save();
              ctx.strokeStyle = hg.order === 1 ? accent : 'rgba(192, 132, 252, 0.45)';
              ctx.setLineDash(hg.order === 1 ? [] : [3, 4]);
              ctx.lineWidth = hg.order === 1 ? 1.5 : 1;
              ctx.beginPath();
              ctx.moveTo(hx, 0);
              ctx.lineTo(hx, h);
              ctx.stroke();
              ctx.fillStyle = hg.order === 1 ? accent : '#c084fc';
              ctx.font = 'bold 9px monospace';
              ctx.textAlign = 'center';
              ctx.fillText(hg.label, hx, 12);
              ctx.restore();
            }
          }

          // 4. Cross-Track Frequency Collision Red Glowing Zones
          if (curState.analyzer.collisionTrackId) {
            for (let i = 0; i < SPEC_COLS; i++) {
              const c = bufs.clashCols[i];
              if (c <= 0.14) continue;
              const x0 = (i / (SPEC_COLS - 1)) * w;
              const colW = w / SPEC_COLS + 1;
              const colGrad = ctx.createLinearGradient(0, 0, 0, h);
              colGrad.addColorStop(0, `rgba(255, 59, 92, ${(c * 0.05).toFixed(3)})`);
              colGrad.addColorStop(0.5, `rgba(255, 59, 92, ${(c * 0.28).toFixed(3)})`);
              colGrad.addColorStop(1, `rgba(255, 59, 92, ${(c * 0.12).toFixed(3)})`);
              ctx.fillStyle = colGrad;
              ctx.fillRect(x0 - colW * 0.5, 0, colW, h);
            }
          }

          // Helper to map spectrum dBFS [-90..0] onto canvas Y
          const specDbToY = (db: number) => {
            const norm = Math.max(0, Math.min(1, (db - -90) / 90));
            return h * (1 - norm * 0.92);
          };

          // 5. Render Pre-EQ, External Sidechain, Post-EQ & Peak Hold Spectra
          const drawSpecCurve = (
            cols: Float32Array,
            stroke: string,
            fillTop: string | null,
            lineWidth = 1.2,
            dashed = false
          ) => {
            ctx.save();
            if (dashed) ctx.setLineDash([4, 4]);
            ctx.beginPath();
            for (let i = 0; i < SPEC_COLS; i++) {
              const x = (i / (SPEC_COLS - 1)) * w;
              const y = specDbToY(cols[i]);
              if (i === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
            if (fillTop) {
              ctx.save();
              ctx.lineTo(w, h);
              ctx.lineTo(0, h);
              ctx.closePath();
              const fg = ctx.createLinearGradient(0, 0, 0, h);
              fg.addColorStop(0, fillTop);
              fg.addColorStop(1, 'rgba(0,0,0,0)');
              ctx.fillStyle = fg;
              ctx.fill();
              ctx.restore();
            }
            ctx.strokeStyle = stroke;
            ctx.lineWidth = lineWidth;
            ctx.stroke();
            ctx.restore();
          };

          if (active || curState.analyzer.frozen) {
            if (curState.analyzer.showPreEq) {
              drawSpecCurve(bufs.preCols, 'rgba(148, 163, 184, 0.36)', null, 1.0);
            }
            if (curState.analyzer.showSidechain && curState.analyzer.collisionTrackId) {
              drawSpecCurve(bufs.scCols, 'rgba(251, 146, 60, 0.55)', null, 1.2, true);
            }
            if (curState.analyzer.showPostEq) {
              drawSpecCurve(bufs.postCols, accent, 'rgba(87, 217, 159, 0.14)', 1.6);
              if (curState.analyzer.peakHold) {
                drawSpecCurve(bufs.holdCols, 'rgba(255, 255, 255, 0.25)', null, 1.0);
              }
            }
          }

          // EQ Match Reference Overlay
          if (curState.eqMatch.referenceSpectrumDb) {
            const ref = curState.eqMatch.referenceSpectrumDb;
            ctx.save();
            ctx.strokeStyle = 'rgba(251, 191, 36, 0.65)';
            ctx.setLineDash([5, 4]);
            ctx.lineWidth = 1.3;
            ctx.beginPath();
            for (let i = 0; i < ref.length; i++) {
              const x = (i / Math.max(1, ref.length - 1)) * w;
              const y = specDbToY(ref[i] + computeSlopeTiltDb(ableEqNormXToFreq(i / 63), curState.analyzer.tiltDbOct - 4.5));
              if (i === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
            ctx.stroke();
            ctx.restore();
          }

          // 6. Selected Band Translucent Fill
          const selectedIdSet = new Set(curState.selectedBandIds);
          const zeroY = h * 0.5;
          for (const band of curState.bands) {
            if (!band.enabled) continue;
            if (!selectedIdSet.has(band.id) && curState.bands.length > 6) continue;
            const dynOff = bufs.dynOffsets[band.id] ?? 0;
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(0, zeroY);
            for (let i = 0; i < SPEC_COLS; i++) {
              const x = (i / (SPEC_COLS - 1)) * w;
              const { magDb } = evaluateBandComplexResponse(
                band,
                bufs.colFreqs[i],
                sampleRate,
                curState.phaseMode,
                curState.characterMode,
                dynOff
              );
              const y = (1 - (magDb + range) / (range * 2)) * h;
              ctx.lineTo(x, y);
            }
            ctx.lineTo(w, zeroY);
            ctx.closePath();
            ctx.fillStyle = `${band.color}${selectedIdSet.has(band.id) ? '22' : '10'}`;
            ctx.fill();
            ctx.restore();
          }

          // 7. Combined EQ Curve + Dynamic Envelope Curve + M/S curves + All-Pass Phase Overlay
          let hasMid = false;
          let hasSide = false;
          let hasAllPass = false;
          for (const b of curState.bands) {
            if (!b.enabled) continue;
            if (b.stereoMode === 'mid') hasMid = true;
            if (b.stereoMode === 'side') hasSide = true;
            if (b.shape === 'allpass') hasAllPass = true;
          }

          for (let i = 0; i < SPEC_COLS; i++) {
            const f = bufs.colFreqs[i];
            const staticPt = evaluateAbleEqCurvePoint(curState, f, 'all', sampleRate);
            const livePt = evaluateAbleEqCurvePoint(curState, f, 'all', sampleRate, bufs.dynOffsets);
            bufs.eqMagPts[i] = livePt.magDb;
            bufs.eqPhasePts[i] = staticPt.phaseDeg;
            if (hasMid) bufs.eqMidPts[i] = evaluateAbleEqCurvePoint(curState, f, 'mid', sampleRate, bufs.dynOffsets).magDb;
            if (hasSide) bufs.eqSidePts[i] = evaluateAbleEqCurvePoint(curState, f, 'side', sampleRate, bufs.dynOffsets).magDb;
          }

          if (hasMid) {
            ctx.save();
            ctx.strokeStyle = 'rgba(56, 189, 248, 0.5)';
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            for (let i = 0; i < SPEC_COLS; i++) {
              const x = (i / (SPEC_COLS - 1)) * w;
              const y = (1 - (bufs.eqMidPts[i] + range) / (range * 2)) * h;
              if (i === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
            ctx.stroke();
            ctx.restore();
          }

          if (hasSide) {
            ctx.save();
            ctx.strokeStyle = 'rgba(192, 132, 252, 0.5)';
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            for (let i = 0; i < SPEC_COLS; i++) {
              const x = (i / (SPEC_COLS - 1)) * w;
              const y = (1 - (bufs.eqSidePts[i] + range) / (range * 2)) * h;
              if (i === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
            ctx.stroke();
            ctx.restore();
          }

          // Phase Response Overlay (automatic for All-Pass or user toggle)
          if (showPhaseCurve || hasAllPass) {
            ctx.save();
            ctx.strokeStyle = 'rgba(167, 139, 250, 0.55)';
            ctx.setLineDash([4, 3]);
            ctx.lineWidth = 1.1;
            ctx.beginPath();
            for (let i = 0; i < SPEC_COLS; i++) {
              const x = (i / (SPEC_COLS - 1)) * w;
              const y = (1 - (bufs.eqPhasePts[i] + 180) / 360) * h;
              if (i === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
            ctx.stroke();
            ctx.restore();
          }

          // Main Combined EQ Curve (theme-reactive glow)
          ctx.save();
          ctx.shadowColor = accent;
          ctx.shadowBlur = 10;
          ctx.strokeStyle = accent;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          for (let i = 0; i < SPEC_COLS; i++) {
            const x = (i / (SPEC_COLS - 1)) * w;
            const y = (1 - (bufs.eqMagPts[i] + range) / (range * 2)) * h;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
          ctx.restore();

          // 8. Interactive Band Nodes + Dynamic Range Rings + MIDI Tracking + Spectral Shimmer
          for (const band of curState.bands) {
            const shapeMeta = ABLE_EQ_SHAPE_META[band.shape];
            const nodeGain = shapeMeta.usesGain ? band.gainDb * (band.invertGain ? -1 : 1) : 0;
            const trackedFreqHz =
              band.midiTrackEnabled && bufs.midiFreqs[band.id]
                ? bufs.midiFreqs[band.id]
                : band.freqHz;
            const { x: nx, y: ny } = getCanvasCoords(band.freqHz, nodeGain, w, h);
            const { x: liveNx } = getCanvasCoords(trackedFreqHz, nodeGain, w, h);
            const isSel = selectedIdSet.has(band.id);
            const dynOffset = bufs.dynOffsets[band.id] ?? 0;

            // MIDI Pitch-Tracking dashed frequency bridge + live tracked reticle
            if (band.midiTrackEnabled && Math.abs(liveNx - nx) > 1.5) {
              ctx.save();
              ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
              ctx.setLineDash([3, 3]);
              ctx.lineWidth = 1.25;
              ctx.beginPath();
              ctx.moveTo(nx, ny);
              ctx.lineTo(liveNx, ny);
              ctx.stroke();
              ctx.setLineDash([]);
              ctx.beginPath();
              ctx.arc(liveNx, ny, 5, 0, Math.PI * 2);
              ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
              ctx.fill();
              ctx.strokeStyle = '#38bdf8';
              ctx.lineWidth = 1.4;
              ctx.stroke();
              ctx.fillStyle = '#bae6fd';
              ctx.font = '8px monospace';
              ctx.textAlign = 'center';
              ctx.fillText(`MIDI ${formatHz(trackedFreqHz)}`, liveNx, Math.max(12, ny - 13));
              ctx.restore();
            }

            // Dynamic Range Ring (±24 dB arc) + Pro-Q 4 Gain-Reduction Sweep Arc
            if (band.dynamicEnabled || band.spectralEnabled) {
              const effX = band.midiTrackEnabled ? liveNx : nx;
              const dynY = getCanvasCoords(trackedFreqHz, nodeGain + band.dynamicRangeDb, w, h).y;
              const liveDynY = getCanvasCoords(trackedFreqHz, nodeGain + dynOffset, w, h).y;

              ctx.save();
              ctx.strokeStyle = band.spectralEnabled ? '#c084fc' : band.color;
              ctx.lineWidth = 1.6;
              ctx.setLineDash([2, 2]);
              ctx.beginPath();
              ctx.moveTo(effX, ny);
              ctx.lineTo(effX, dynY);
              ctx.stroke();
              ctx.setLineDash([]);

              // Base outer dynamic halo ring
              const ringRadius = isSel ? 15 : 12;
              ctx.beginPath();
              ctx.arc(effX, ny, ringRadius, 0, Math.PI * 2);
              ctx.strokeStyle = band.spectralEnabled
                ? 'rgba(192, 132, 252, 0.35)'
                : `${band.color}55`;
              ctx.lineWidth = 1.3;
              ctx.stroke();

              // Animated Pro-Q 4 Gain-Reduction / Boost Ring Arc
              if (Math.abs(dynOffset) > 0.12) {
                const denom = Math.max(1, Math.abs(band.dynamicRangeDb));
                const frac = Math.min(1, Math.abs(dynOffset) / denom);
                const sweep = frac * Math.PI * 2;
                const arcColor = band.spectralEnabled
                  ? '#d8b4fe'
                  : dynOffset < 0
                  ? '#57d99f'
                  : '#fbbf24';
                ctx.beginPath();
                ctx.arc(
                  effX,
                  ny,
                  ringRadius + 0.5,
                  -Math.PI / 2,
                  dynOffset < 0 ? -Math.PI / 2 - sweep : -Math.PI / 2 + sweep,
                  dynOffset < 0
                );
                ctx.strokeStyle = arcColor;
                ctx.lineWidth = 2.6;
                ctx.lineCap = 'round';
                ctx.stroke();

                // Crisp live dynamic dB readout tag
                ctx.fillStyle = arcColor;
                ctx.font = 'bold 8px monospace';
                ctx.textAlign = 'center';
                ctx.fillText(
                  `${dynOffset >= 0 ? '+' : ''}${dynOffset.toFixed(1)}dB`,
                  effX,
                  ny > h * 0.25 ? ny - ringRadius - 6 : ny + ringRadius + 11
                );
              }

              // Spectral Dynamics harmonic shimmer ticks
              if (band.spectralEnabled) {
                for (let s = -2; s <= 2; s++) {
                  const sx = effX + s * 6;
                  const shimmer = 4 + Math.abs(Math.sin(frameTick * 0.14 + s * 1.7)) * 8;
                  ctx.strokeStyle = 'rgba(192, 132, 252, 0.65)';
                  ctx.lineWidth = 1.2;
                  ctx.beginPath();
                  ctx.moveTo(sx, ny - shimmer);
                  ctx.lineTo(sx, ny + shimmer);
                  ctx.stroke();
                }
              }

              // Animated live gain-reduction indicator dot
              if (Math.abs(dynOffset) > 0.1) {
                ctx.fillStyle = band.spectralEnabled ? '#c084fc' : accent2;
                ctx.beginPath();
                ctx.arc(effX, liveDynY, 3.5, 0, Math.PI * 2);
                ctx.fill();
              }

              // Draggable range handle cap
              ctx.fillStyle = band.color;
              ctx.beginPath();
              ctx.arc(effX, dynY, 3.2, 0, Math.PI * 2);
              ctx.fill();
              ctx.restore();
            }

            // Node Body
            ctx.save();
            const r = isSel ? 9 : 7.5;
            if (band.solo) {
              ctx.shadowColor = '#fbbf24';
              ctx.shadowBlur = 12;
            } else if (band.midiTrackEnabled) {
              ctx.shadowColor = '#38bdf8';
              ctx.shadowBlur = 10;
            } else if (isSel) {
              ctx.shadowColor = band.color;
              ctx.shadowBlur = 10;
            }
            ctx.beginPath();
            ctx.arc(nx, ny, r, 0, Math.PI * 2);
            ctx.fillStyle = band.enabled ? `${band.color}44` : 'rgba(55, 65, 60, 0.35)';
            ctx.fill();
            ctx.lineWidth = isSel ? 2.2 : 1.5;
            ctx.strokeStyle = band.solo
              ? '#fbbf24'
              : band.midiTrackEnabled
              ? '#38bdf8'
              : band.enabled
              ? band.color
              : 'rgba(140, 155, 146, 0.5)';
            ctx.stroke();

            // Band Number
            ctx.shadowBlur = 0;
            ctx.fillStyle = band.enabled ? '#f3f7f5' : '#8b9b92';
            ctx.font = 'bold 8.5px monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(String(band.number), nx, ny + 0.5);

            // Stereo / MIDI micro-badge under node
            if (band.stereoMode !== 'stereo' || band.midiTrackEnabled) {
              const modeShort = band.midiTrackEnabled
                ? '♪'
                : band.stereoMode[0].toUpperCase();
              ctx.fillStyle = 'rgba(15, 20, 18, 0.85)';
              ctx.fillRect(nx - 6, ny + r + 2, 12, 10);
              ctx.fillStyle = band.midiTrackEnabled ? '#38bdf8' : '#c084fc';
              ctx.font = 'bold 7.5px monospace';
              ctx.fillText(modeShort, nx, ny + r + 7);
            }
            ctx.restore();
          }

          // 9. Spectrum Grab Peak Handle
          if (hoveredPeak) {
            const px = ableEqFreqToNormX(hoveredPeak.freqHz, ABLE_EQ_MIN_HZ, ABLE_EQ_MAX_HZ) * w;
            const py = specDbToY(hoveredPeak.db);
            ctx.save();
            ctx.beginPath();
            ctx.arc(px, py, 5.5, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(255, 90, 120, 0.45)';
            ctx.fill();
            ctx.strokeStyle = '#ff5a78';
            ctx.lineWidth = 1.6;
            ctx.stroke();
            ctx.fillStyle = '#ffd1da';
            ctx.font = '9px monospace';
            ctx.textAlign = 'center';
            ctx.fillText(`Grab ${formatHz(hoveredPeak.freqHz)}`, px, Math.max(12, py - 12));
            ctx.restore();
          }

          // 10. Box-Select Marquee Rectangle
          if (marqueeBox) {
            const mx = Math.min(marqueeBox.x0, marqueeBox.x1);
            const my = Math.min(marqueeBox.y0, marqueeBox.y1);
            const mw = Math.abs(marqueeBox.x1 - marqueeBox.x0);
            const mh = Math.abs(marqueeBox.y1 - marqueeBox.y0);
            ctx.save();
            ctx.fillStyle = 'rgba(87, 217, 159, 0.08)';
            ctx.strokeStyle = 'rgba(87, 217, 159, 0.55)';
            ctx.setLineDash([4, 3]);
            ctx.fillRect(mx, my, mw, mh);
            ctx.strokeRect(mx, my, mw, mh);
            ctx.restore();
          }

          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, [isOpen, targetId, activeHarmonics, showPhaseCurve, hoveredPeak, marqueeBox, getCanvasCoords]);

  // Hit-testing canvas nodes or dynamic handles
  const findHitTarget = useCallback(
    (x: number, y: number, w: number, h: number) => {
      const cur = stateRef.current;
      // Check Dynamic Range handles first
      for (let i = cur.bands.length - 1; i >= 0; i--) {
        const b = cur.bands[i];
        if (!b.dynamicEnabled && !b.spectralEnabled) continue;
        const usesGain = ABLE_EQ_SHAPE_META[b.shape].usesGain;
        const g = usesGain ? b.gainDb * (b.invertGain ? -1 : 1) : 0;
        const { x: nx } = getCanvasCoords(b.freqHz, g, w, h);
        const { y: dynY } = getCanvasCoords(b.freqHz, g + b.dynamicRangeDb, w, h);
        if (Math.hypot(x - nx, y - dynY) <= 8) {
          return { kind: 'dyn_ring' as const, band: b };
        }
      }
      // Check Band Nodes
      for (let i = cur.bands.length - 1; i >= 0; i--) {
        const b = cur.bands[i];
        const usesGain = ABLE_EQ_SHAPE_META[b.shape].usesGain;
        const g = usesGain ? b.gainDb * (b.invertGain ? -1 : 1) : 0;
        const { x: nx, y: ny } = getCanvasCoords(b.freqHz, g, w, h);
        if (Math.hypot(x - nx, y - ny) <= 13) {
          return { kind: 'node' as const, band: b };
        }
      }
      return null;
    },
    [getCanvasCoords]
  );

  // Canvas Pointer & Wheel handlers
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setContextMenu(null);
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const hit = findHitTarget(x, y, rect.width, rect.height);

    // Right-click node context menu handled in onContextMenu
    if (e.button === 2) return;

    if (hit?.kind === 'dyn_ring') {
      dragModeRef.current = {
        kind: 'dyn_ring',
        bandId: hit.band.id,
        startY: y,
        origRange: hit.band.dynamicRangeDb,
      };
      onChangeState({ ...stateRef.current, selectedBandIds: [hit.band.id] });
      return;
    }

    if (hit?.kind === 'node') {
      // Alt/Option + Click solos band cleanly
      if (e.altKey) {
        e.preventDefault();
        updateBand(hit.band.id, { solo: !hit.band.solo });
        onChangeState({
          ...stateRef.current,
          bands: stateRef.current.bands.map((b) =>
            b.id === hit.band.id ? { ...b, solo: !b.solo } : b
          ),
          selectedBandIds: [hit.band.id],
        });
        return;
      }

      // Shift+Click toggles multi-select
      if (e.shiftKey) {
        const curSel = stateRef.current.selectedBandIds;
        const exists = curSel.includes(hit.band.id);
        onChangeState({
          ...stateRef.current,
          selectedBandIds: exists
            ? curSel.filter((id) => id !== hit.band.id)
            : [...curSel, hit.band.id],
        });
      } else if (!stateRef.current.selectedBandIds.includes(hit.band.id)) {
        onChangeState({ ...stateRef.current, selectedBandIds: [hit.band.id] });
      }

      dragModeRef.current = {
        kind: 'node',
        bandId: hit.band.id,
        startX: x,
        startY: y,
        origFreq: hit.band.freqHz,
        origGain: hit.band.gainDb,
      };
      return;
    }

    // Spectrum Grab: click & drag down on hovered resonant peak creates a cut node
    if (hoveredPeak) {
      const created = addBandAt(hoveredPeak.freqHz, -2.0, 'bell', { q: 4.5 });
      if (created) {
        dragModeRef.current = {
          kind: 'spec_grab',
          bandId: created.id,
          startY: y,
          freqHz: created.freqHz,
        };
        return;
      }
    }

    // Empty space drag starts box-select marquee
    dragModeRef.current = { kind: 'marquee', startX: x, startY: y };
    setMarqueeBox({ x0: x, y0: y, x1: x, y1: y });
  };

  useEffect(() => {
    if (!isOpen) return;
    const onMove = (e: PointerEvent) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const mode = dragModeRef.current;

      if (!mode) {
        // Spectrum Grab hover detection when cursor is inside graph
        if (x >= 0 && x <= rect.width && y >= 0 && y <= rect.height) {
          const hit = findHitTarget(x, y, rect.width, rect.height);
          if (!hit && (stateRef.current.analyzer.frozen || stateRef.current.analyzer.showPostEq)) {
            const probeFreq = ableEqNormXToFreq(
              x / Math.max(1, rect.width),
              ABLE_EQ_MIN_HZ,
              ABLE_EQ_MAX_HZ
            );
            const bufs = buffersRef.current;
            const peak = findNearestSpectrumPeak({
              smoothedDb: stateRef.current.analyzer.peakHold ? bufs.holdCols : bufs.postCols,
              freqs: bufs.colFreqs,
              targetFreqHz: probeFreq,
              radiusCols: 7,
            });
            if (peak && peak.db > -52) {
              const norm = Math.max(0, Math.min(1, (peak.db - -90) / 90));
              const py = rect.height * (1 - norm * 0.92);
              if (Math.abs(y - py) < 20) {
                setHoveredPeak({ freqHz: peak.freqHz, db: peak.db });
                return;
              }
            }
          }
        }
        if (hoveredPeak) setHoveredPeak(null);
        return;
      }

      const cur = stateRef.current;
      if (mode.kind === 'node') {
        const scale = e.shiftKey ? 0.16 : 1.0;
        const effX = mode.startX + (x - mode.startX) * scale;
        const effY = mode.startY + (y - mode.startY) * scale;
        const { freqHz, gainDb } = canvasToFreqGain(effX, effY, rect.width, rect.height);
        const band = cur.bands.find((b) => b.id === mode.bandId);
        if (!band) return;
        const usesGain = ABLE_EQ_SHAPE_META[band.shape].usesGain;
        const roundedFreq = e.shiftKey ? Number(freqHz.toFixed(1)) : Math.round(freqHz);
        const roundedGain = e.shiftKey
          ? Number(gainDb.toFixed(2))
          : Number(gainDb.toFixed(1));
        updateBand(band.id, {
          freqHz: roundedFreq,
          ...(usesGain ? { gainDb: band.invertGain ? -roundedGain : roundedGain } : {}),
        });
      } else if (mode.kind === 'dyn_ring') {
        const dy = mode.startY - y;
        const nextRange = Math.max(
          -24,
          Math.min(24, Number((mode.origRange + dy * (e.shiftKey ? 0.04 : 0.18)).toFixed(1)))
        );
        updateBand(mode.bandId, { dynamicRangeDb: nextRange });
      } else if (mode.kind === 'spec_grab') {
        const dy = y - mode.startY;
        const cutDb = Math.max(-24, Math.min(0, Number((-2 - dy * 0.14).toFixed(1))));
        updateBand(mode.bandId, { gainDb: cutDb });
      } else if (mode.kind === 'marquee') {
        setMarqueeBox({ x0: mode.startX, y0: mode.startY, x1: x, y1: y });
      }
    };

    const onUp = (e: PointerEvent) => {
      const mode = dragModeRef.current;
      dragModeRef.current = null;
      if (mode?.kind === 'marquee' && canvasRef.current) {
        const rect = canvasRef.current.getBoundingClientRect();
        const x1 = e.clientX - rect.left;
        const y1 = e.clientY - rect.top;
        const minX = Math.min(mode.startX, x1);
        const maxX = Math.max(mode.startX, x1);
        const minY = Math.min(mode.startY, y1);
        const maxY = Math.max(mode.startY, y1);
        setMarqueeBox(null);
        if (maxX - minX > 6 || maxY - minY > 6) {
          const picked: string[] = [];
          for (const b of stateRef.current.bands) {
            const usesGain = ABLE_EQ_SHAPE_META[b.shape].usesGain;
            const g = usesGain ? b.gainDb * (b.invertGain ? -1 : 1) : 0;
            const { x: nx, y: ny } = getCanvasCoords(b.freqHz, g, rect.width, rect.height);
            if (nx >= minX && nx <= maxX && ny >= minY && ny <= maxY) {
              picked.push(b.id);
            }
          }
          onChangeState({ ...stateRef.current, selectedBandIds: picked });
        }
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [isOpen, canvasToFreqGain, findHitTarget, getCanvasCoords, hoveredPeak, onChangeState, updateBand]);

  // Canvas non-passive wheel over nodes adjusts Q bandwidth cleanly
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!isOpen || !canvas) return;
    const onWheel = (e: WheelEvent) => {
      const rect = canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const hit = findHitTarget(x, y, rect.width, rect.height);
      const targetBand =
        hit?.band ||
        stateRef.current.bands.find((b) => stateRef.current.selectedBandIds.includes(b.id));
      if (!targetBand) return;
      e.preventDefault();
      e.stopPropagation();
      const dir = e.deltaY < 0 ? 1 : -1;
      const factor = e.shiftKey || e.altKey ? 1.035 : 1.12;
      const nextQ = Math.max(
        0.1,
        Math.min(30, Number((dir > 0 ? targetBand.q * factor : targetBand.q / factor).toFixed(2)))
      );
      updateBand(targetBand.id, { q: nextQ });
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [isOpen, findHitTarget, updateBand]);

  if (!isOpen) return null;

  const handleCanvasDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const hit = findHitTarget(x, y, rect.width, rect.height);
    if (hit?.kind === 'node') {
      updateBand(hit.band.id, { enabled: !hit.band.enabled });
      return;
    }
    const { freqHz, gainDb } = canvasToFreqGain(x, y, rect.width, rect.height);
    const smartShape = inferSmartFilterShapeForFreq(freqHz);
    addBandAt(
      Math.round(freqHz),
      ABLE_EQ_SHAPE_META[smartShape].usesGain ? Number(gainDb.toFixed(1)) : 0,
      smartShape
    );
  };

  const handleCanvasContextMenu = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const hit = findHitTarget(x, y, rect.width, rect.height);
    if (hit?.kind === 'node') {
      onChangeState({ ...state, selectedBandIds: [hit.band.id] });
      setContextMenu({ bandId: hit.band.id, x: e.clientX, y: e.clientY });
    } else {
      setContextMenu(null);
    }
  };

  const handlePianoKeyClick = (midi: number) => {
    const info = getPianoNoteAndHarmonics(midi);
    setActiveHarmonics(info.harmonics);
    setActivePianoLabel(`${info.noteName} • ${info.fundamentalHz} Hz (2f..5f active)`);
    if (selectedBand) {
      updateBand(selectedBand.id, { freqHz: info.fundamentalHz });
    } else {
      addBandAt(info.fundamentalHz, 0, 'bell');
    }
  };

  const handleCarveMaskingSpace = () => {
    if (!state.analyzer.collisionTrackId || collisions.length === 0) return;
    const carved = createMaskingCarveBand({
      collisions,
      collisionTrackId: state.analyzer.collisionTrackId,
      nextBandNumber: state.bands.length + 1,
    });
    if (!carved || state.bands.length >= MAX_ABLE_EQ_BANDS) return;
    onChangeState({
      ...state,
      bands: [...state.bands, carved],
      selectedBandIds: [carved.id],
    });
  };

  const handleApplyEqMatch = (amountPct: number) => {
    if (!state.eqMatch.referenceSpectrumDb || !state.eqMatch.targetSpectrumDb) return;
    const filteredExisting = state.bands.filter(
      (b) => !state.eqMatch.generatedBandIds.includes(b.id)
    );
    const matched = generateEqMatchBands({
      referenceSpectrumDb: state.eqMatch.referenceSpectrumDb,
      targetSpectrumDb: state.eqMatch.targetSpectrumDb,
      matchAmountPct: amountPct,
      existingBandsCount: filteredExisting.length,
    });
    const combined = renumberAbleEqBands([...filteredExisting, ...matched]);
    onChangeState({
      ...state,
      bands: combined,
      selectedBandIds: matched[0] ? [matched[0].id] : state.selectedBandIds,
      eqMatch: {
        ...state.eqMatch,
        matchAmountPct: amountPct,
        generatedBandIds: matched.map((m) => m.id),
      },
    });
  };

  const contextBand = contextMenu
    ? state.bands.find((b) => b.id === contextMenu.bandId) || null
    : null;

  return (
    <div
      data-testid="able-eq-pro-modal"
      className={
        embedded
          ? 'relative w-full h-full flex flex-col text-[#dce5df] overflow-hidden select-none bg-[#0d110f]/75'
          : 'fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-md p-2.5 sm:p-4 select-none'
      }
      onClick={() => setContextMenu(null)}
    >
      <div
        className={
          embedded
            ? 'relative w-full h-full flex flex-col overflow-hidden'
            : 'relative w-full max-w-[1160px] max-h-[94vh] liquid-glass-popover rounded-xl shadow-2xl border border-white/[0.08] flex flex-col text-[#dce5df] overflow-hidden'
        }
        onClick={(e) => {
          if (!embedded) e.stopPropagation();
        }}
      >
        {/* TOP HEADER BAR */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 bg-white/[0.03] border-b border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            <div className="w-2.5 h-2.5 rounded-full bg-[var(--daw-accent)] shadow-[0_0_8px_var(--daw-accent)]" />
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold tracking-wide text-[#f0f5f2]">
                AbleEQ Pro
              </span>
              <span className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-white/[0.05] border border-white/[0.08] text-[var(--daw-accent)]">
                {targetName}
              </span>
              <span className="text-[10px] font-mono text-[#84958c] tabular-nums">
                {state.bands.length}/{MAX_ABLE_EQ_BANDS} Bands
              </span>
            </div>

            <button
              type="button"
              data-testid="able-eq-instances-toggle"
              onClick={() => setShowInstancesRail((v) => !v)}
              className={`flex items-center gap-1 px-2 py-1 rounded text-[9.5px] font-mono border transition-colors cursor-pointer whitespace-nowrap ${
                showInstancesRail
                  ? 'bg-[var(--daw-accent)]/20 border-[var(--daw-accent)]/50 text-[var(--daw-accent)] font-bold'
                  : 'bg-black/40 border-white/[0.08] text-[#9fb0a7] hover:text-white'
              }`}
              title="Toggle Multi-Track EQ Instance List to inspect, bypass, or switch between all track & master EQs"
            >
              <ListTree className="w-3 h-3" />
              <span>Instances</span>
            </button>

            {/* Preset Selector */}
            <select
              value=""
              onChange={(e) => {
                const found = ABLE_EQ_PRESETS.find((p) => p.name === e.target.value);
                if (!found) return;
                const patch = found.build();
                onChangeState({
                  ...state,
                  ...patch,
                  bands: renumberAbleEqBands(patch.bands ?? []),
                  selectedBandIds: patch.bands?.[0] ? [patch.bands[0].id] : [],
                });
              }}
              className="bg-black/40 border border-white/[0.08] rounded px-2 py-1 text-[10px] text-[#dce5df] focus:outline-none focus:border-[var(--daw-accent)]"
            >
              <option value="" disabled>
                Presets…
              </option>
              {ABLE_EQ_PRESETS.map((p) => (
                <option key={p.name} value={p.name}>
                  [{p.category}] {p.name}
                </option>
              ))}
            </select>
          </div>

          {/* Center Intelligence: Phase Mode + Analog Character + Masking + EQ Match */}
          <div className="flex flex-wrap items-center gap-1.5">
            {/* Phase Processing Mode */}
            <div className="flex items-center rounded bg-black/35 border border-white/[0.08] p-0.5 text-[9.5px] font-mono">
              {(
                [
                  { id: 'zero_latency', label: 'Zero Lat' },
                  { id: 'natural_phase', label: 'Natural' },
                  { id: 'linear_phase', label: 'Linear' },
                ] as Array<{ id: AbleEqPhaseMode; label: string }>
              ).map((pm) => (
                <button
                  key={pm.id}
                  type="button"
                  onClick={() => onChangeState({ ...state, phaseMode: pm.id })}
                  className={`px-2 py-0.5 rounded transition-colors cursor-pointer ${
                    state.phaseMode === pm.id
                      ? 'bg-[var(--daw-accent)] text-[#0a0f0c] font-bold'
                      : 'text-[#8e9e95] hover:text-white'
                  }`}
                >
                  {pm.label}
                </button>
              ))}
              {state.phaseMode === 'linear_phase' && (
                <select
                  value={state.linearResolution}
                  onChange={(e) =>
                    onChangeState({
                      ...state,
                      linearResolution: e.target.value as AbleEqLinearRes,
                    })
                  }
                  className="ml-1 bg-black/50 border-l border-white/[0.08] px-1.5 py-0.5 text-[9px] text-[var(--daw-accent)] focus:outline-none"
                >
                  <option value="low">Low</option>
                  <option value="medium">Med</option>
                  <option value="high">High</option>
                </select>
              )}
              <span
                className="px-1.5 text-[8.5px] text-[#7e8f86] tabular-nums"
                title="Plugin Delay Compensation reported to DAW engine"
              >
                PDC {pdcInfo.samples}s
              </span>
            </div>

            {/* Analog Character & Drive */}
            <div className="flex items-center gap-1 rounded bg-black/35 border border-white/[0.08] px-1.5 py-0.5 text-[9.5px] font-mono">
              <Sparkles className="w-3 h-3 text-amber-400/90" />
              <select
                value={state.characterMode}
                onChange={(e) =>
                  onChangeState({
                    ...state,
                    characterMode: e.target.value as AbleEqCharacterMode,
                    drivePct:
                      e.target.value !== 'clean_digital' && state.drivePct === 0
                        ? 22
                        : state.drivePct,
                  })
                }
                className="bg-transparent text-[9.5px] text-[#e6ece9] focus:outline-none cursor-pointer"
              >
                {ABLE_EQ_CHARACTER_MODES.map((cm) => (
                  <option key={cm.id} value={cm.id} className="bg-[#121614]">
                    {cm.label}
                  </option>
                ))}
              </select>
              {state.characterMode !== 'clean_digital' && (
                <div className="flex items-center gap-1 border-l border-white/[0.08] pl-1.5">
                  <span className="text-[8.5px] text-[#8e9e95]">Drv</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={state.drivePct}
                    onChange={(e) =>
                      onChangeState({ ...state, drivePct: Number(e.target.value) })
                    }
                    className="w-12 accent-amber-400 cursor-pointer"
                  />
                  <span className="text-[8.5px] tabular-nums w-6">{Math.round(state.drivePct)}%</span>
                </div>
              )}
            </div>

            {/* Cross-Track Masking Detector + One-Click Carve */}
            <div className="flex items-center gap-1 rounded bg-black/35 border border-white/[0.08] px-1.5 py-0.5 text-[9.5px] font-mono">
              <ShieldAlert
                className={`w-3 h-3 ${
                  collisions.length > 0 ? 'text-rose-400 animate-pulse' : 'text-[#7e8f86]'
                }`}
              />
              <select
                value={state.analyzer.collisionTrackId ?? ''}
                onChange={(e) => {
                  const nextId = e.target.value || null;
                  if (!nextId) setCollisions([]);
                  onChangeState({
                    ...state,
                    analyzer: { ...state.analyzer, collisionTrackId: nextId },
                  });
                }}
                className="bg-transparent text-[9.5px] text-[#dce5df] focus:outline-none max-w-[118px] cursor-pointer"
                title="Compare spectrum against another track to reveal frequency masking collisions"
              >
                <option value="" className="bg-[#121614]">
                  Masking: Off
                </option>
                {competingTracks.map((t) => (
                  <option key={t.id} value={t.id} className="bg-[#121614]">
                    vs {t.name}
                  </option>
                ))}
              </select>
              {state.analyzer.collisionTrackId && (
                <button
                  type="button"
                  onClick={handleCarveMaskingSpace}
                  disabled={collisions.length === 0 || state.bands.length >= MAX_ABLE_EQ_BANDS}
                  className={`px-1.5 py-0.5 rounded text-[8.5px] font-bold transition-colors cursor-pointer ${
                    collisions.length > 0
                      ? 'bg-rose-500/25 border border-rose-400/50 text-rose-200 hover:bg-rose-500/40'
                      : 'bg-white/[0.04] text-[#6d7c74] cursor-not-allowed'
                  }`}
                  title="Place a dynamic ducking dip linked to the competing track at the loudest clash"
                >
                  Carve Space
                </button>
              )}
            </div>

            {/* EQ Match Popover Trigger */}
            <button
              type="button"
              onClick={() => setShowEqMatchPanel((v) => !v)}
              className={`flex items-center gap-1 px-2 py-1 rounded text-[9.5px] font-mono border transition-colors cursor-pointer ${
                showEqMatchPanel || state.eqMatch.referenceSpectrumDb
                  ? 'bg-amber-400/15 border-amber-400/40 text-amber-200'
                  : 'bg-black/35 border-white/[0.08] text-[#9fb0a7] hover:text-white'
              }`}
            >
              <Wand2 className="w-3 h-3" />
              <span>EQ Match</span>
            </button>

            <button
              type="button"
              onClick={() =>
                onChangeState(createDefaultAbleEqProState())
              }
              className="p-1.5 rounded bg-black/35 border border-white/[0.08] text-[#8e9e95] hover:text-white cursor-pointer"
              title="Reset all bands to Flat"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            {!embedded && (
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded bg-black/35 border border-white/[0.08] text-[#8e9e95] hover:text-white cursor-pointer"
                title="Close AbleEQ Pro"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* COLLAPSIBLE EQ MATCH DRAWER */}
        {showEqMatchPanel && (
          <div className="px-4 py-2 bg-white/[0.025] border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3 text-[10px] font-mono">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-amber-300 font-bold uppercase">EQ Match & Reference:</span>
              <button
                type="button"
                onClick={() => {
                  const profile = sample64BandProfileFromColumns(buffersRef.current.postCols);
                  onChangeState({
                    ...state,
                    eqMatch: { ...state.eqMatch, targetSpectrumDb: profile },
                  });
                }}
                className="px-2 py-1 rounded bg-white/[0.06] border border-white/[0.1] hover:bg-white/[0.12] cursor-pointer"
              >
                1. Capture Target ({targetName})
              </button>

              <button
                type="button"
                onClick={() => {
                  const sc = state.analyzer.collisionTrackId
                    ? buffersRef.current.scCols
                    : buffersRef.current.preCols;
                  const profile = sample64BandProfileFromColumns(sc);
                  onChangeState({
                    ...state,
                    eqMatch: {
                      ...state.eqMatch,
                      referenceName: state.analyzer.collisionTrackId
                        ? tracks.find((t) => t.id === state.analyzer.collisionTrackId)?.name ||
                          'Track Reference'
                        : 'Captured Input',
                      referenceSpectrumDb: profile,
                    },
                  });
                }}
                className="px-2 py-1 rounded bg-white/[0.06] border border-white/[0.1] hover:bg-white/[0.12] cursor-pointer"
              >
                2. Capture Reference
              </button>

              <select
                value=""
                onChange={(e) => {
                  const presetId = e.target.value as 'balanced' | 'edm-bass' | 'vocal-clarity';
                  if (!presetId) return;
                  const ref = Array.from({ length: 64 }, (_, i) =>
                    Number(
                      evaluateReferenceCurveDb(
                        presetId,
                        ableEqNormXToFreq(i / 63, 20, 20000),
                        4.5,
                        -24
                      ).toFixed(2)
                    )
                  );
                  onChangeState({
                    ...state,
                    eqMatch: {
                      ...state.eqMatch,
                      referenceName: `Preset: ${presetId}`,
                      referenceSpectrumDb: ref,
                    },
                  });
                }}
                className="bg-black/50 border border-white/[0.1] rounded px-2 py-1 text-[#dce5df]"
              >
                <option value="">Or Load Studio Target Curve…</option>
                <option value="balanced">Balanced Mix Target</option>
                <option value="edm-bass">EDM / Sub Punch Target</option>
                <option value="vocal-clarity">Vocal Clarity Target</option>
              </select>
            </div>

            <div className="flex items-center gap-2.5">
              <span className="text-[#94a69c]">Match Amount:</span>
              <input
                type="range"
                min={0}
                max={100}
                value={state.eqMatch.matchAmountPct}
                onChange={(e) => handleApplyEqMatch(Number(e.target.value))}
                disabled={!state.eqMatch.referenceSpectrumDb || !state.eqMatch.targetSpectrumDb}
                className="w-28 accent-amber-400 cursor-pointer"
              />
              <span className="tabular-nums w-8">{state.eqMatch.matchAmountPct}%</span>
              <button
                type="button"
                disabled={!state.eqMatch.referenceSpectrumDb || !state.eqMatch.targetSpectrumDb}
                onClick={() => handleApplyEqMatch(state.eqMatch.matchAmountPct)}
                className="px-2.5 py-1 rounded bg-amber-400/20 border border-amber-400/40 text-amber-200 hover:bg-amber-400/30 disabled:opacity-40 cursor-pointer"
              >
                Match EQ
              </button>
              {state.eqMatch.referenceSpectrumDb && (
                <button
                  type="button"
                  onClick={() =>
                    onChangeState({
                      ...state,
                      eqMatch: {
                        referenceName: null,
                        referenceSpectrumDb: null,
                        targetSpectrumDb: null,
                        matchAmountPct: 65,
                        generatedBandIds: [],
                      },
                    })
                  }
                  className="text-[#8e9e95] hover:text-white cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        )}

        {/* MAIN BODY: OPTIONAL MULTI-TRACK INSTANCE LIST + EQ GRAPH */}
        <div className={`flex min-h-0 overflow-hidden border-b border-white/[0.08] ${embedded ? 'flex-1 min-h-[145px]' : 'h-[310px] sm:h-[340px]'}`}>
          {showInstancesRail && (
            <aside
              data-testid="able-eq-instances-rail"
              className="w-[196px] shrink-0 border-r border-white/[0.08] bg-[#0a0e0c]/90 flex flex-col overflow-hidden"
            >
              <div className="px-2.5 py-1.5 border-b border-white/[0.07] flex items-center justify-between text-[9px] font-mono text-[#84958c] uppercase tracking-wider">
                <span>EQ Instances</span>
                <span className="tabular-nums text-[var(--daw-accent)]">{tracks.length + 1}</span>
              </div>
              <div className="flex-1 overflow-y-auto p-1.5 space-y-1">
                {(
                  [
                    {
                      id: 'master',
                      name: 'Master Bus',
                      color: '#57d99f',
                      chain: masterFxChain,
                    },
                    ...tracks.map((t) => ({
                      id: t.id,
                      name: t.name,
                      color: t.color || '#88bba3',
                      chain: t.masterFxChain,
                    })),
                  ] as Array<{ id: 'master' | string; name: string; color: string; chain?: MasterFxChainNode[] }>
                ).map((inst) => {
                  const isCurrent = targetId === inst.id;
                  const card = findEqCardInFxChain(inst.chain);
                  const eqPro = isCurrent
                    ? state
                    : card
                    ? extractEqStateFromCard(card)
                    : null;
                  const hasCard = Boolean(card) || isCurrent;
                  const isEnabled = card ? card.enabled : isCurrent;
                  const ptsCount = 32;
                  const svgPath = eqPro
                    ? Array.from({ length: ptsCount }, (_, i) => {
                        const f = ableEqNormXToFreq(i / (ptsCount - 1), ABLE_EQ_MIN_HZ, ABLE_EQ_MAX_HZ);
                        const db = evaluateAbleEqCurvePoint(eqPro, f, 'all', 48000).magDb;
                        const x = (i / (ptsCount - 1)) * 164;
                        const y = Math.max(2, Math.min(22, 12 - (db / 18) * 10));
                        return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
                      }).join(' ')
                    : 'M 0 12 L 164 12';
                  const isClash = state.analyzer.collisionTrackId === inst.id;
                  return (
                    <div
                      key={inst.id}
                      onClick={() => onSelectTargetId?.(inst.id)}
                      className={`rounded border px-2 py-1.5 transition-colors cursor-pointer ${
                        isCurrent
                          ? 'bg-white/[0.08] border-[var(--daw-accent)]/60'
                          : 'bg-black/35 border-white/[0.06] hover:bg-white/[0.05]'
                      } ${!isEnabled && hasCard ? 'opacity-55' : ''}`}
                    >
                      <div className="flex items-center justify-between gap-1 text-[9.5px] font-mono mb-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className="w-1.5 h-3 rounded-sm shrink-0"
                            style={{ backgroundColor: inst.color }}
                          />
                          <span className="truncate font-semibold text-[#e6ece9]">{inst.name}</span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {inst.id !== targetId && inst.id !== 'master' && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onChangeState({
                                  ...state,
                                  analyzer: {
                                    ...state.analyzer,
                                    collisionTrackId: isClash ? null : inst.id,
                                  },
                                });
                              }}
                              className={`p-0.5 rounded cursor-pointer ${
                                isClash
                                  ? 'text-rose-300 bg-rose-500/20'
                                  : 'text-[#6d7e75] hover:text-white'
                              }`}
                              title="Overlay spectrum collision against this track"
                            >
                              <Eye className="w-2.5 h-2.5" />
                            </button>
                          )}
                          {hasCard ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleTargetEqBypass?.(inst.id);
                              }}
                              className={`p-0.5 rounded cursor-pointer ${
                                isEnabled
                                  ? 'text-[var(--daw-accent)]'
                                  : 'text-[#6d7e75] hover:text-white'
                              }`}
                              title={isEnabled ? 'Bypass Equalizer' : 'Enable Equalizer'}
                            >
                              <Power className="w-2.5 h-2.5" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onAddEqToTarget?.(inst.id);
                                onSelectTargetId?.(inst.id);
                              }}
                              className="px-1 py-0 rounded bg-white/[0.05] hover:bg-[var(--daw-accent)]/25 text-[8px] text-[var(--daw-accent)] cursor-pointer"
                              title="Insert AbleEQ Pro onto this channel"
                            >
                              +EQ
                            </button>
                          )}
                        </div>
                      </div>
                      <svg viewBox="0 0 164 24" className="w-full h-6 rounded bg-black/50 border border-white/[0.05]">
                        <line x1="0" y1="12" x2="164" y2="12" stroke="rgba(255,255,255,0.08)" strokeWidth="0.7" />
                        <path
                          d={svgPath}
                          fill="none"
                          stroke={hasCard ? (isEnabled ? inst.color : '#6d7e75') : 'rgba(255,255,255,0.16)'}
                          strokeWidth="1.4"
                        />
                      </svg>
                    </div>
                  );
                })}
              </div>
            </aside>
          )}

          {/* MAIN EQ GRAPH + FLOATING GAIN SCALE OVERLAY */}
          <div className="relative flex-1 min-w-0 h-full">
            <canvas
              ref={canvasRef}
              data-testid="able-eq-pro-canvas"
              onPointerDown={handleCanvasPointerDown}
              onDoubleClick={handleCanvasDoubleClick}
              onContextMenu={handleCanvasContextMenu}
              className="w-full h-full block cursor-crosshair"
            />

            {/* Top-Left Canvas Hint / Piano Snap Readout */}
            <div className="pointer-events-none absolute top-2 left-2.5 flex items-center gap-2 text-[9.5px] font-mono">
              <span className="px-2 py-0.5 rounded bg-black/45 border border-white/[0.08] text-[#9eb0a6]">
                Double-Click: Add Band • Alt+Click: Solo • Right-Click: Shape/M-S • Drag Box: Multi-Select
              </span>
              {activePianoLabel && (
                <span className="px-2 py-0.5 rounded bg-purple-500/20 border border-purple-400/40 text-purple-200">
                  {activePianoLabel}
                </span>
              )}
            </div>

            {/* Multi-Node Box-Select Floating Gain Scale HUD */}
            {state.selectedBandIds.length >= 2 && (
              <div
                data-testid="able-eq-gain-scale-hud"
                className="absolute top-2.5 right-3 liquid-glass-popover rounded-lg px-3 py-2 border border-white/[0.1] flex items-center gap-2.5 shadow-xl"
              >
                <Layers className="w-3.5 h-3.5 text-[var(--daw-accent)]" />
                <div className="text-[10px] font-mono">
                  <div className="text-white font-bold">
                    {state.selectedBandIds.length} Bands Selected
                  </div>
                  <div className="text-[#8e9e95] text-[8.5px]">Proportional Gain Scale</div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onChangeState({
                      ...state,
                      bands: scaleSelectedBandsGain(state.bands, state.selectedBandIds, 0.8),
                    })
                  }
                  className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/[0.1] text-[10px] font-mono hover:bg-white/[0.12] cursor-pointer"
                >
                  ×0.8
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeState({
                      ...state,
                      bands: scaleSelectedBandsGain(state.bands, state.selectedBandIds, 1.25),
                    })
                  }
                  className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/[0.1] text-[10px] font-mono hover:bg-white/[0.12] cursor-pointer"
                >
                  ×1.25
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeState({
                      ...state,
                      bands: scaleSelectedBandsGain(state.bands, state.selectedBandIds, -1),
                    })
                  }
                  className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/[0.1] text-[10px] font-mono hover:bg-white/[0.12] cursor-pointer"
                >
                  Invert
                </button>
              </div>
            )}
          </div>
        </div>

        {/* INTERACTIVE PIANO KEYBOARD & HARMONIC RULER (C0 - C8) */}
        <div
          data-testid="able-eq-piano-ruler"
          className="relative h-7 bg-[#0b0f0d] border-b border-white/[0.08] overflow-hidden"
          title="Click any musical key to snap the selected EQ band to exact fundamental Hz & highlight 2f..5f harmonics"
        >
          {pianoKeys.map((key) => {
            const x0 = ableEqFreqToNormX(key.lowHz, ABLE_EQ_MIN_HZ, ABLE_EQ_MAX_HZ) * 100;
            const x1 = ableEqFreqToNormX(key.highHz, ABLE_EQ_MIN_HZ, ABLE_EQ_MAX_HZ) * 100;
            const widthPct = Math.max(0.45, x1 - x0);
            const isSelectedNote =
              selectedBand &&
              Math.abs(Math.log2(Math.max(15, selectedBand.freqHz) / key.centerHz)) < 1 / 24;
            return (
              <button
                key={key.midi}
                type="button"
                onClick={() => handlePianoKeyClick(key.midi)}
                style={{ left: `${x0}%`, width: `${widthPct}%` }}
                className={`absolute top-0 bottom-0 border-r border-white/[0.06] text-[7px] font-mono transition-colors cursor-pointer flex items-end justify-center pb-0.5 ${
                  key.isBlack
                    ? 'bg-[#121815] text-[#6d7e75] hover:bg-purple-500/35 z-10 h-[62%]'
                    : isSelectedNote
                    ? 'bg-[var(--daw-accent)]/35 text-white font-bold'
                    : 'bg-white/[0.025] text-[#84958c] hover:bg-[var(--daw-accent)]/20 hover:text-white'
                }`}
                title={`${key.noteName} • ${key.centerHz.toFixed(1)} Hz`}
              >
                {key.isOctaveC ? key.noteName : ''}
              </button>
            );
          })}
          {activeHarmonics && (
            <button
              type="button"
              onClick={() => {
                setActiveHarmonics(null);
                setActivePianoLabel(null);
              }}
              className="absolute right-1.5 top-1 z-20 px-1.5 py-0.5 rounded bg-black/75 border border-white/[0.1] text-[8px] font-mono text-[#a5b5ad] hover:text-white cursor-pointer"
            >
              Clear 2f..5f
            </button>
          )}
        </div>

        {/* 24-BAND CHIP BAR + SELECTED BAND INSPECTOR */}
        <div className="bg-white/[0.02] border-b border-white/[0.08] px-3 py-2 space-y-2">
          {/* Band Tabs Row */}
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
            {state.bands.map((band) => {
              const isSel = state.selectedBandIds.includes(band.id);
              const meta = ABLE_EQ_SHAPE_META[band.shape];
              return (
                <div
                  key={band.id}
                  onClick={(e) =>
                    onChangeState({
                      ...state,
                      selectedBandIds: e.shiftKey
                        ? state.selectedBandIds.includes(band.id)
                          ? state.selectedBandIds.filter((id) => id !== band.id)
                          : [...state.selectedBandIds, band.id]
                        : [band.id],
                    })
                  }
                  className={`flex items-center gap-1 px-2 py-1 rounded border text-[9px] font-mono cursor-pointer shrink-0 transition-colors ${
                    isSel
                      ? 'bg-white/[0.09] border-white/[0.2] text-white'
                      : 'bg-black/30 border-white/[0.06] text-[#8b9c93] hover:bg-white/[0.05]'
                  } ${band.enabled ? '' : 'opacity-45'}`}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: band.color }}
                  />
                  <span className="font-bold">#{band.number}</span>
                  <span>{meta.short}</span>
                  <span className="tabular-nums text-[#b5c4bc]">{formatHz(band.freqHz)}</span>
                  {meta.usesGain && (
                    <span className="tabular-nums">
                      {band.gainDb >= 0 ? `+${band.gainDb.toFixed(1)}` : band.gainDb.toFixed(1)}
                    </span>
                  )}
                  {band.stereoMode !== 'stereo' && (
                    <span className="px-1 rounded bg-purple-500/20 text-purple-200 text-[7.5px]">
                      {band.stereoMode[0].toUpperCase()}
                    </span>
                  )}
                  {(band.dynamicEnabled || band.spectralEnabled) && (
                    <span className="px-1 rounded bg-emerald-500/20 text-emerald-200 text-[7.5px]">
                      {band.spectralEnabled ? 'SP' : 'DY'}
                    </span>
                  )}
                </div>
              );
            })}
            {state.bands.length < MAX_ABLE_EQ_BANDS && (
              <button
                type="button"
                onClick={() => addBandAt(1000, 0, 'bell')}
                className="flex items-center gap-1 px-2 py-1 rounded bg-white/[0.04] border border-white/[0.08] text-[9px] font-mono text-[var(--daw-accent)] hover:bg-white/[0.08] shrink-0 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>Add Band</span>
              </button>
            )}
          </div>

          {/* Selected Band Controls Console */}
          {selectedBand ? (
            <div className="flex flex-wrap items-center justify-between gap-3 px-2 py-1.5 rounded-lg bg-black/35 border border-white/[0.07]">
              {/* Left: Core EQ Knobs */}
              <div className="flex items-center gap-3">
                <AbleEqRotaryKnob
                  label="Freq"
                  value={selectedBand.freqHz}
                  min={ABLE_EQ_MIN_HZ}
                  max={ABLE_EQ_MAX_HZ}
                  step={1}
                  fineStep={0.1}
                  defaultValue={1000}
                  accentColor={selectedBand.color}
                  formatValue={(v) => `${formatHz(v)} (${freqToNearestNoteLabel(v)})`}
                  onChange={(v) => updateBand(selectedBand.id, { freqHz: v })}
                  onAltWheel={(dir, fine) => {
                    const f = fine ? 1.04 : 1.12;
                    updateBand(selectedBand.id, {
                      q: Math.max(0.1, Math.min(30, Number((dir > 0 ? selectedBand.q * f : selectedBand.q / f).toFixed(2)))),
                    });
                  }}
                />
                <AbleEqRotaryKnob
                  label="Gain"
                  value={selectedBand.gainDb}
                  min={-30}
                  max={30}
                  step={0.1}
                  fineStep={0.01}
                  defaultValue={0}
                  bipolar
                  disabled={!ABLE_EQ_SHAPE_META[selectedBand.shape].usesGain}
                  accentColor={selectedBand.color}
                  formatValue={(v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)} dB`}
                  onChange={(v) => updateBand(selectedBand.id, { gainDb: v })}
                  onAltWheel={(dir, fine) => {
                    const f = fine ? 1.04 : 1.12;
                    updateBand(selectedBand.id, {
                      q: Math.max(0.1, Math.min(30, Number((dir > 0 ? selectedBand.q * f : selectedBand.q / f).toFixed(2)))),
                    });
                  }}
                />
                <AbleEqRotaryKnob
                  label="Q"
                  value={selectedBand.q}
                  min={0.1}
                  max={30}
                  step={0.05}
                  fineStep={0.01}
                  defaultValue={1.2}
                  accentColor={selectedBand.color}
                  formatValue={(v) => v.toFixed(2)}
                  onChange={(v) => updateBand(selectedBand.id, { q: v })}
                />
              </div>

              {/* Middle: Shape, Slope, Q-Mode, Stereo Placement */}
              <div className="flex flex-wrap items-center gap-2 text-[9.5px] font-mono">
                <div className="flex flex-col gap-1">
                  <span className="text-[8px] uppercase text-[#7e8f86]">Shape</span>
                  <select
                    value={selectedBand.shape}
                    onChange={(e) =>
                      updateBand(selectedBand.id, { shape: e.target.value as AbleEqFilterShape })
                    }
                    className="bg-black/50 border border-white/[0.1] rounded px-1.5 py-1 text-[9.5px] text-[#e6ece9] focus:outline-none"
                  >
                    {(Object.keys(ABLE_EQ_SHAPE_META) as AbleEqFilterShape[]).map((sh) => (
                      <option key={sh} value={sh} className="bg-[#121614]">
                        {ABLE_EQ_SHAPE_META[sh].label}
                      </option>
                    ))}
                  </select>
                </div>

                {ABLE_EQ_SHAPE_META[selectedBand.shape].usesSlope && (
                  <div className="flex flex-col gap-1">
                    <span className="text-[8px] uppercase text-[#7e8f86]">Slope</span>
                    <select
                      value={selectedBand.slope}
                      onChange={(e) =>
                        updateBand(selectedBand.id, { slope: Number(e.target.value) as AbleEqSlope })
                      }
                      className="bg-black/50 border border-white/[0.1] rounded px-1.5 py-1 text-[9.5px] text-[#e6ece9] focus:outline-none"
                    >
                      {ABLE_EQ_SLOPES.map((sl) => (
                        <option key={sl} value={sl} className="bg-[#121614]">
                          {sl === 96 ? '96 dB/oct (Brick)' : `${sl} dB/oct`}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="flex flex-col gap-1">
                  <span className="text-[8px] uppercase text-[#7e8f86]">Q Mode</span>
                  <button
                    type="button"
                    onClick={() =>
                      updateBand(selectedBand.id, {
                        qMode: selectedBand.qMode === 'symmetric' ? 'proportional' : 'symmetric',
                      })
                    }
                    className={`px-2 py-1 rounded border cursor-pointer ${
                      selectedBand.qMode === 'proportional'
                        ? 'bg-sky-500/20 border-sky-400/40 text-sky-200'
                        : 'bg-black/40 border-white/[0.1] text-[#9eb0a6]'
                    }`}
                  >
                    {selectedBand.qMode === 'proportional' ? 'Prop-Q' : 'Sym-Q'}
                  </button>
                </div>

                {/* Per-Band Stereo Routing */}
                <div className="flex flex-col gap-1">
                  <span className="text-[8px] uppercase text-[#7e8f86]">Stereo Routing</span>
                  <div className="flex items-center rounded bg-black/40 border border-white/[0.08] p-0.5">
                    {ABLE_EQ_STEREO_MODES.map((sm) => (
                      <button
                        key={sm.id}
                        type="button"
                        onClick={() => updateBand(selectedBand.id, { stereoMode: sm.id })}
                        title={sm.label}
                        className={`px-1.5 py-0.5 rounded text-[9px] cursor-pointer ${
                          selectedBand.stereoMode === sm.id
                            ? 'bg-purple-500/35 text-white font-bold'
                            : 'text-[#84958c] hover:text-white'
                        }`}
                      >
                        {sm.short}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Right-Middle: Dynamic EQ + Spectral Dynamics + MIDI Pitch-Track + External SC */}
              <div className="flex flex-wrap items-center gap-2.5 border-l border-white/[0.08] pl-3">
                <div className="flex flex-col gap-1 text-[9px] font-mono">
                  <button
                    type="button"
                    onClick={() =>
                      updateBand(selectedBand.id, { dynamicEnabled: !selectedBand.dynamicEnabled })
                    }
                    className={`px-2 py-0.5 rounded border cursor-pointer ${
                      selectedBand.dynamicEnabled
                        ? 'bg-emerald-500/25 border-emerald-400/50 text-emerald-200 font-bold'
                        : 'bg-black/40 border-white/[0.08] text-[#8b9c93]'
                    }`}
                  >
                    Dynamic {selectedBand.dynamicEnabled ? 'ON' : 'OFF'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateBand(selectedBand.id, {
                        spectralEnabled: !selectedBand.spectralEnabled,
                        dynamicEnabled: !selectedBand.spectralEnabled ? true : selectedBand.dynamicEnabled,
                      })
                    }
                    className={`px-2 py-0.5 rounded border cursor-pointer ${
                      selectedBand.spectralEnabled
                        ? 'bg-purple-500/25 border-purple-400/50 text-purple-200 font-bold'
                        : 'bg-black/40 border-white/[0.08] text-[#8b9c93]'
                    }`}
                    title="Spectral Dynamics: tames only offending resonant harmonic bins without dulling the band"
                  >
                    Spectral {selectedBand.spectralEnabled ? 'ON' : 'OFF'}
                  </button>
                </div>

                {/* MIDI Pitch-Tracking EQ Controls */}
                <div className="flex flex-col gap-1 text-[8.5px] font-mono border-l border-white/[0.08] pl-2.5">
                  <button
                    type="button"
                    data-testid="able-eq-midi-track-toggle"
                    onClick={() =>
                      updateBand(selectedBand.id, {
                        midiTrackEnabled: !selectedBand.midiTrackEnabled,
                        midiSourceTrackId: selectedBand.midiSourceTrackId ?? 'self',
                        midiHarmonicRatio: selectedBand.midiHarmonicRatio ?? 1,
                        midiGlideMs: selectedBand.midiGlideMs ?? 25,
                      })
                    }
                    className={`flex items-center gap-1 px-2 py-0.5 rounded border cursor-pointer whitespace-nowrap ${
                      selectedBand.midiTrackEnabled
                        ? 'bg-sky-500/25 border-sky-400/50 text-sky-200 font-bold'
                        : 'bg-black/40 border-white/[0.08] text-[#8b9c93] hover:text-white'
                    }`}
                    title="Track live/sequenced MIDI pitch on the band frequency (Pro-Q 4 Pitch Follow)"
                  >
                    <Music2 className="w-2.5 h-2.5" />
                    <span>MIDI Track</span>
                  </button>
                  {selectedBand.midiTrackEnabled && (
                    <div className="flex items-center gap-1">
                      <select
                        value={selectedBand.midiSourceTrackId ?? 'self'}
                        onChange={(e) =>
                          updateBand(selectedBand.id, { midiSourceTrackId: e.target.value })
                        }
                        className="bg-black/50 border border-white/[0.1] rounded px-1 py-0.5 text-[8.5px] text-[#dce5df] max-w-[78px]"
                        title="MIDI Source Track"
                      >
                        <option value="self" className="bg-[#121614]">Self</option>
                        {competingTracks.map((t) => (
                          <option key={t.id} value={t.id} className="bg-[#121614]">
                            {t.name}
                          </option>
                        ))}
                      </select>
                      <select
                        value={selectedBand.midiHarmonicRatio ?? 1}
                        onChange={(e) =>
                          updateBand(selectedBand.id, {
                            midiHarmonicRatio: Number(e.target.value) as 0.5 | 1 | 2 | 3 | 4,
                          })
                        }
                        className="bg-black/50 border border-white/[0.1] rounded px-1 py-0.5 text-[8.5px] text-sky-200"
                        title="Harmonic Multiplier"
                      >
                        <option value={0.5} className="bg-[#121614]">0.5×</option>
                        <option value={1} className="bg-[#121614]">1×</option>
                        <option value={2} className="bg-[#121614]">2×</option>
                        <option value={3} className="bg-[#121614]">3×</option>
                        <option value={4} className="bg-[#121614]">4×</option>
                      </select>
                      <select
                        value={selectedBand.midiGlideMs ?? 25}
                        onChange={(e) =>
                          updateBand(selectedBand.id, { midiGlideMs: Number(e.target.value) })
                        }
                        className="bg-black/50 border border-white/[0.1] rounded px-1 py-0.5 text-[8.5px] text-[#b5c4bc]"
                        title="MIDI Pitch Glide Time"
                      >
                        <option value={0} className="bg-[#121614]">0ms</option>
                        <option value={15} className="bg-[#121614]">15ms</option>
                        <option value={35} className="bg-[#121614]">35ms</option>
                        <option value={80} className="bg-[#121614]">80ms</option>
                        <option value={150} className="bg-[#121614]">150ms</option>
                      </select>
                    </div>
                  )}
                </div>

                {(selectedBand.dynamicEnabled || selectedBand.spectralEnabled) && (
                  <>
                    <AbleEqRotaryKnob
                      label="DynRng"
                      value={selectedBand.dynamicRangeDb}
                      min={-24}
                      max={24}
                      step={0.1}
                      defaultValue={-4}
                      bipolar
                      size={28}
                      accentColor={selectedBand.spectralEnabled ? '#c084fc' : '#57d99f'}
                      formatValue={(v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}dB`}
                      onChange={(v) => updateBand(selectedBand.id, { dynamicRangeDb: v })}
                    />
                    <AbleEqRotaryKnob
                      label={selectedBand.autoThreshold ? 'AutoThr' : 'Thresh'}
                      value={selectedBand.dynamicThresholdDb}
                      min={-60}
                      max={0}
                      step={0.5}
                      defaultValue={-24}
                      size={28}
                      disabled={selectedBand.autoThreshold}
                      formatValue={(v) => (selectedBand.autoThreshold ? 'AUTO' : `${v.toFixed(0)}dB`)}
                      onChange={(v) => updateBand(selectedBand.id, { dynamicThresholdDb: v })}
                    />
                    <AbleEqRotaryKnob
                      label="Attack"
                      value={selectedBand.attackMs}
                      min={0.1}
                      max={200}
                      step={0.5}
                      defaultValue={8}
                      size={28}
                      formatValue={(v) => `${v.toFixed(1)}ms`}
                      onChange={(v) => updateBand(selectedBand.id, { attackMs: v })}
                    />
                    <AbleEqRotaryKnob
                      label="Release"
                      value={selectedBand.releaseMs}
                      min={5}
                      max={1000}
                      step={5}
                      defaultValue={120}
                      size={28}
                      formatValue={(v) => `${Math.round(v)}ms`}
                      onChange={(v) => updateBand(selectedBand.id, { releaseMs: v })}
                    />
                    <div className="flex flex-col gap-1 text-[8.5px] font-mono">
                      <button
                        type="button"
                        onClick={() =>
                          updateBand(selectedBand.id, { autoThreshold: !selectedBand.autoThreshold })
                        }
                        className={`px-1.5 py-0.5 rounded border cursor-pointer ${
                          selectedBand.autoThreshold
                            ? 'bg-[var(--daw-accent)]/20 border-[var(--daw-accent)]/40 text-[var(--daw-accent)]'
                            : 'bg-black/40 border-white/[0.08] text-[#8e9e95]'
                        }`}
                      >
                        Auto Thresh
                      </button>
                      <select
                        value={selectedBand.sidechainTrackId}
                        onChange={(e) =>
                          updateBand(selectedBand.id, { sidechainTrackId: e.target.value })
                        }
                        className="bg-black/50 border border-white/[0.1] rounded px-1.5 py-0.5 text-[8.5px] text-[#dce5df] max-w-[105px]"
                        title="External Sidechain Trigger"
                      >
                        <option value="self" className="bg-[#121614]">
                          SC: Self
                        </option>
                        <option value="master" className="bg-[#121614]">
                          SC: Master
                        </option>
                        {competingTracks.map((t) => (
                          <option key={t.id} value={t.id} className="bg-[#121614]">
                            SC: {t.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </>
                )}
              </div>

              {/* Far Right: Per-band Bypass, Solo Toggle, Momentary Audition Hold, Invert Gain, Delete */}
              <div className="flex items-center gap-1 border-l border-white/[0.08] pl-2.5">
                <button
                  type="button"
                  onClick={() => updateBand(selectedBand.id, { enabled: !selectedBand.enabled })}
                  className={`p-1.5 rounded border cursor-pointer ${
                    selectedBand.enabled
                      ? 'bg-[var(--daw-accent)]/20 border-[var(--daw-accent)]/45 text-[var(--daw-accent)]'
                      : 'bg-black/40 border-white/[0.08] text-[#6d7c74]'
                  }`}
                  title="Bypass Band"
                >
                  <Power className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => updateBand(selectedBand.id, { solo: !selectedBand.solo })}
                  className={`p-1.5 rounded border cursor-pointer ${
                    selectedBand.solo
                      ? 'bg-amber-400/25 border-amber-400/60 text-amber-200'
                      : 'bg-black/40 border-white/[0.08] text-[#8e9e95] hover:text-white'
                  }`}
                  title="Toggle Band Solo (Alt+Click node)"
                >
                  <Headphones className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  data-testid="able-eq-hold-audition-btn"
                  onPointerDown={() => {
                    momentarySoloRef.current = {
                      bandId: selectedBand.id,
                      prevSolo: selectedBand.solo,
                    };
                    if (!selectedBand.solo) {
                      updateBand(selectedBand.id, { solo: true });
                    }
                  }}
                  onPointerUp={() => {
                    if (momentarySoloRef.current) {
                      updateBand(momentarySoloRef.current.bandId, {
                        solo: momentarySoloRef.current.prevSolo,
                      });
                      momentarySoloRef.current = null;
                    }
                  }}
                  onPointerLeave={() => {
                    if (momentarySoloRef.current) {
                      updateBand(momentarySoloRef.current.bandId, {
                        solo: momentarySoloRef.current.prevSolo,
                      });
                      momentarySoloRef.current = null;
                    }
                  }}
                  className="px-1.5 py-1 rounded border text-[9px] font-mono bg-black/40 border-white/[0.08] text-[#a5b5ad] hover:border-amber-400/50 hover:text-amber-200 cursor-pointer whitespace-nowrap"
                  title="Press & hold to momentarily solo/audition this frequency band"
                >
                  Hold
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateBand(selectedBand.id, { invertGain: !selectedBand.invertGain })
                  }
                  className={`px-1.5 py-1 rounded border text-[9px] font-mono cursor-pointer ${
                    selectedBand.invertGain
                      ? 'bg-sky-500/25 border-sky-400/50 text-sky-200'
                      : 'bg-black/40 border-white/[0.08] text-[#8e9e95] hover:text-white'
                  }`}
                  title="Invert Band Gain"
                >
                  INV
                </button>
                <button
                  type="button"
                  onClick={() => deleteBand(selectedBand.id)}
                  className="p-1.5 rounded border bg-black/40 border-white/[0.08] text-[#8e9e95] hover:text-rose-400 cursor-pointer"
                  title="Delete Band"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ) : (
            <div className="px-3 py-2 text-center text-[10px] font-mono text-[#7e8f86]">
              Double-click anywhere on the frequency graph or click a piano key below to create an EQ band.
            </div>
          )}
        </div>

        {/* BOTTOM FOOTER BAR: A/B + Analyzer Suite + Auto-Gain + Output + Phase Invert (Ø) + Pan + Mix */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 bg-black/40 text-[9.5px] font-mono">
          {/* A/B State Compare + Copy A->B */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleAbSlot}
              className="px-2.5 py-1 rounded bg-white/[0.06] border border-white/[0.1] text-white font-bold hover:bg-white/[0.12] cursor-pointer"
              title="Compare A/B EQ States"
            >
              Slot {activeSlot}
            </button>
            <button
              type="button"
              onClick={onCopyAToB}
              className="flex items-center gap-1 px-2 py-1 rounded bg-white/[0.04] border border-white/[0.08] text-[#a5b5ad] hover:text-white cursor-pointer"
              title="Copy State A to State B"
            >
              <Copy className="w-3 h-3" />
              <span>A→B</span>
            </button>
          </div>

          {/* Pro Spectrum Analyzer Controls */}
          <div className="flex flex-wrap items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-[var(--daw-accent)]" />
            {(
              [
                { key: 'showPreEq', label: 'Pre' },
                { key: 'showPostEq', label: 'Post' },
                { key: 'showSidechain', label: 'SC' },
                { key: 'peakHold', label: 'Hold' },
              ] as const
            ).map((btn) => (
              <button
                key={btn.key}
                type="button"
                onClick={() =>
                  onChangeState({
                    ...state,
                    analyzer: {
                      ...state.analyzer,
                      [btn.key]: !state.analyzer[btn.key],
                    },
                  })
                }
                className={`px-1.5 py-0.5 rounded border cursor-pointer ${
                  state.analyzer[btn.key]
                    ? 'bg-[var(--daw-accent)]/20 border-[var(--daw-accent)]/40 text-[var(--daw-accent)]'
                    : 'bg-black/30 border-white/[0.08] text-[#7e8f86]'
                }`}
              >
                {btn.label}
              </button>
            ))}

            <button
              type="button"
              onClick={() =>
                onChangeState({
                  ...state,
                  analyzer: { ...state.analyzer, frozen: !state.analyzer.frozen },
                })
              }
              className={`flex items-center gap-1 px-1.5 py-0.5 rounded border cursor-pointer ${
                state.analyzer.frozen
                  ? 'bg-cyan-500/25 border-cyan-400/50 text-cyan-200'
                  : 'bg-black/30 border-white/[0.08] text-[#8e9e95]'
              }`}
            >
              {state.analyzer.frozen ? <Pause className="w-2.5 h-2.5" /> : <Snowflake className="w-2.5 h-2.5" />}
              <span>Freeze</span>
            </button>

            <button
              type="button"
              onClick={() => setShowPhaseCurve((v) => !v)}
              className={`px-1.5 py-0.5 rounded border cursor-pointer ${
                showPhaseCurve
                  ? 'bg-purple-500/25 border-purple-400/50 text-purple-200'
                  : 'bg-black/30 border-white/[0.08] text-[#7e8f86]'
              }`}
              title="Overlay Phase Response Curve"
            >
              Phase°
            </button>

            <select
              value={state.analyzer.tiltDbOct}
              onChange={(e) =>
                onChangeState({
                  ...state,
                  analyzer: {
                    ...state.analyzer,
                    tiltDbOct: Number(e.target.value) as 0 | 3 | 4.5,
                  },
                })
              }
              className="bg-black/45 border border-white/[0.08] rounded px-1.5 py-0.5 text-[#dce5df]"
              title="Analyzer Slope Tilt"
            >
              <option value={0}>0 dB/oct</option>
              <option value={3}>3 dB/oct</option>
              <option value={4.5}>4.5 dB/oct</option>
            </select>

            <select
              value={state.analyzer.resolution}
              onChange={(e) =>
                onChangeState({
                  ...state,
                  analyzer: {
                    ...state.analyzer,
                    resolution: e.target.value as AbleEqAnalyzerResolution,
                  },
                })
              }
              className="bg-black/45 border border-white/[0.08] rounded px-1.5 py-0.5 text-[#dce5df]"
              title="FFT Analyzer Resolution"
            >
              <option value="low">Res: Low</option>
              <option value="medium">Res: Med</option>
              <option value="high">Res: High</option>
              <option value="max">Res: Max (8192)</option>
            </select>

            <select
              value={state.dbRange}
              onChange={(e) =>
                onChangeState({ ...state, dbRange: Number(e.target.value) as 12 | 18 | 30 })
              }
              className="bg-black/45 border border-white/[0.08] rounded px-1.5 py-0.5 text-[#dce5df]"
            >
              <option value={12}>±12 dB</option>
              <option value={18}>±18 dB</option>
              <option value={30}>±30 dB</option>
            </select>
          </div>

          {/* Auto-Gain + Output Level + Phase Invert (Ø) + Pan + Mix */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() =>
                onChangeState({ ...state, autoGainEnabled: !state.autoGainEnabled })
              }
              className={`px-2 py-1 rounded border cursor-pointer ${
                state.autoGainEnabled
                  ? 'bg-[var(--daw-accent)]/25 border-[var(--daw-accent)]/50 text-[var(--daw-accent)] font-bold'
                  : 'bg-black/40 border-white/[0.08] text-[#8e9e95]'
              }`}
              title="Auto-Gain Compensation matches perceived output loudness after EQ moves"
            >
              Auto-Gain {state.autoGainEnabled ? `(${autoGainPreviewDb >= 0 ? '+' : ''}${autoGainPreviewDb}dB)` : ''}
            </button>

            <button
              type="button"
              onClick={() => onChangeState({ ...state, phaseInvert: !state.phaseInvert })}
              className={`px-2 py-1 rounded border font-bold cursor-pointer ${
                state.phaseInvert
                  ? 'bg-rose-500/25 border-rose-400/50 text-rose-200'
                  : 'bg-black/40 border-white/[0.08] text-[#8e9e95]'
              }`}
              title="Global Phase Invert (Ø)"
            >
              Ø
            </button>

            <AbleEqRotaryKnob
              label="Out"
              value={state.outputGainDb}
              min={-24}
              max={24}
              step={0.1}
              fineStep={0.01}
              defaultValue={0}
              bipolar
              size={26}
              formatValue={(v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}dB`}
              onChange={(v) => onChangeState({ ...state, outputGainDb: v })}
            />
            <AbleEqRotaryKnob
              label="Pan"
              value={state.pan}
              min={-1}
              max={1}
              step={0.02}
              defaultValue={0}
              bipolar
              size={26}
              formatValue={(v) =>
                Math.abs(v) < 0.02 ? 'C' : v < 0 ? `${Math.round(-v * 100)}L` : `${Math.round(v * 100)}R`
              }
              onChange={(v) => onChangeState({ ...state, pan: v })}
            />
            <AbleEqRotaryKnob
              label="Mix"
              value={state.dryWetMix}
              min={0}
              max={100}
              step={1}
              defaultValue={100}
              size={26}
              formatValue={(v) => `${Math.round(v)}%`}
              onChange={(v) => onChangeState({ ...state, dryWetMix: v })}
            />
          </div>
        </div>
      </div>

      {/* RIGHT-CLICK NODE CONTEXT MENU */}
      {contextMenu && contextBand && (
        <div
          style={{
            left: Math.min(window.innerWidth - 230, contextMenu.x),
            top: Math.min(window.innerHeight - 310, contextMenu.y),
          }}
          className="fixed z-60 w-56 liquid-glass-popover rounded-lg border border-white/[0.12] p-2 shadow-2xl text-[10px] font-mono space-y-2"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-1">
            <span className="font-bold text-white">
              Band #{contextBand.number} ({formatHz(contextBand.freqHz)})
            </span>
            <button
              type="button"
              onClick={() => setContextMenu(null)}
              className="text-[#8e9e95] hover:text-white cursor-pointer"
            >
              ×
            </button>
          </div>

          <div>
            <div className="text-[8px] uppercase text-[#7e8f86] mb-1">Filter Shape</div>
            <div className="grid grid-cols-2 gap-1">
              {(Object.keys(ABLE_EQ_SHAPE_META) as AbleEqFilterShape[]).map((sh) => (
                <button
                  key={sh}
                  type="button"
                  onClick={() => {
                    updateBand(contextBand.id, { shape: sh });
                    setContextMenu(null);
                  }}
                  className={`px-1.5 py-0.5 rounded text-left cursor-pointer ${
                    contextBand.shape === sh
                      ? 'bg-[var(--daw-accent)] text-[#0a0f0c] font-bold'
                      : 'bg-white/[0.04] hover:bg-white/[0.1]'
                  }`}
                >
                  {ABLE_EQ_SHAPE_META[sh].short}
                </button>
              ))}
            </div>
          </div>

          {ABLE_EQ_SHAPE_META[contextBand.shape].usesSlope && (
            <div>
              <div className="text-[8px] uppercase text-[#7e8f86] mb-1">Cut Slope</div>
              <div className="grid grid-cols-4 gap-1">
                {ABLE_EQ_SLOPES.map((sl) => (
                  <button
                    key={sl}
                    type="button"
                    onClick={() => {
                      updateBand(contextBand.id, { slope: sl });
                      setContextMenu(null);
                    }}
                    className={`px-1 py-0.5 rounded cursor-pointer ${
                      contextBand.slope === sl
                        ? 'bg-[var(--daw-accent)] text-[#0a0f0c] font-bold'
                        : 'bg-white/[0.04] hover:bg-white/[0.1]'
                    }`}
                  >
                    {sl}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <div className="text-[8px] uppercase text-[#7e8f86] mb-1">Stereo Placement</div>
            <div className="flex gap-1">
              {ABLE_EQ_STEREO_MODES.map((sm) => (
                <button
                  key={sm.id}
                  type="button"
                  onClick={() => {
                    updateBand(contextBand.id, { stereoMode: sm.id });
                    setContextMenu(null);
                  }}
                  className={`flex-1 py-0.5 rounded cursor-pointer ${
                    contextBand.stereoMode === sm.id
                      ? 'bg-purple-500/40 text-white font-bold'
                      : 'bg-white/[0.04] hover:bg-white/[0.1]'
                  }`}
                >
                  {sm.short}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1 pt-1 border-t border-white/[0.08]">
            <button
              type="button"
              onClick={() => {
                updateBand(contextBand.id, { dynamicEnabled: !contextBand.dynamicEnabled });
                setContextMenu(null);
              }}
              className="px-1.5 py-1 rounded bg-white/[0.05] hover:bg-white/[0.1] cursor-pointer"
            >
              {contextBand.dynamicEnabled ? 'Disable Dyn' : 'Make Dynamic'}
            </button>
            <button
              type="button"
              onClick={() => {
                updateBand(contextBand.id, {
                  spectralEnabled: !contextBand.spectralEnabled,
                  dynamicEnabled: true,
                });
                setContextMenu(null);
              }}
              className="px-1.5 py-1 rounded bg-white/[0.05] hover:bg-white/[0.1] cursor-pointer"
            >
              {contextBand.spectralEnabled ? 'Disable Spec' : 'Spectral Mode'}
            </button>
            <button
              type="button"
              onClick={() => {
                updateBand(contextBand.id, { solo: !contextBand.solo });
                setContextMenu(null);
              }}
              className="px-1.5 py-1 rounded bg-white/[0.05] hover:bg-white/[0.1] cursor-pointer"
            >
              {contextBand.solo ? 'Unsolo' : 'Solo Band'}
            </button>
            <button
              type="button"
              onClick={() => {
                deleteBand(contextBand.id);
                setContextMenu(null);
              }}
              className="px-1.5 py-1 rounded bg-rose-500/20 text-rose-200 hover:bg-rose-500/35 cursor-pointer"
            >
              Delete Band
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
