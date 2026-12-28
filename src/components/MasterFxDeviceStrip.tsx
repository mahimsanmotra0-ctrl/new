import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ChevronRight,
  GripVertical,
  Layers,
  Link2,
  Maximize2,
  Minimize2,
  Plus,
  Power,
  Trash2,
  Unlink2,
} from 'lucide-react';
import {
  EqBandState,
  MasterFxCardNode,
  MasterFxChainNode,
  MasterFxId,
  MasterFxMacroKnob,
  MasterFxRackGroup,
} from '../types/daw';
import {
  MASTER_FX_CATALOG,
  applyMacroKnobValue,
  applyMasterFxPreset,
  computeBitcrusherStepSample,
  computeGoniometerPoints,
  computeParametricEqResponse,
  computePingPongTaps,
  computeReverbDecayCurve,
  computeWaveshaperCurve,
  createMasterFxCard,
  freqToLogNorm,
  getCardActiveAbleEqPro,
  getCardActiveEqBands,
  getCardActiveParams,
  getMasterFxCatalogItem,
  groupEffectsIntoMacroRack,
  logNormToFreq,
  reorderChainNodes,
  toggleMasterFxAbSlot,
  ungroupMacroRack,
  updateMasterFxParam,
  updateParametricEqBand,
} from '../utils/masterFxRack';
import {
  ABLE_EQ_MAX_HZ,
  ABLE_EQ_MIN_HZ,
  ABLE_EQ_SHAPE_META,
  ableEqFreqToNormX,
  ableEqNormXToFreq,
  evaluateAbleEqCurvePoint,
} from '../utils/ableEqProDsp';
import {
  bitmaskToNoteMatrix,
  GRAILLON_ENGINE_CHARACTERS,
  noteMatrixToBitmask,
} from '../utils/graillonDsp';
import { createDefaultAbleCompProState } from '../utils/ableCompProPresets';
import { AbleCompProRackModule } from './AbleCompProRackModule';
import { RotaryKnob } from './RotaryKnob';

interface MasterFxDeviceStripProps {
  chain: MasterFxChainNode[];
  onChangeChain: (nextChain: MasterFxChainNode[]) => void;
  contextLabel?: string;
  accentColor?: string;
  compactHeader?: boolean;
  isPlaying?: boolean;
  signalLevel?: number; // 0..1 live audio peak level
  focusedInstanceId?: string | null;
  onOpenAbleEqPro?: (card: MasterFxCardNode) => void;
  onOpenAbleCompPro?: (card: MasterFxCardNode) => void;
}

const BAND_COLORS: Record<1 | 2 | 3 | 4, string> = {
  1: '#e5989b', // Coral
  2: '#f59e0b', // Amber
  3: '#9be28f', // Sage
  4: '#57d99f', // Mint
};

const BAND_SHORT_LABELS: Record<1 | 2 | 3 | 4, string> = {
  1: 'B1 LS',
  2: 'B2 PK',
  3: 'B3 PK',
  4: 'B4 HS',
};

const GAIN_TO_NORM = (db: number) => Math.max(0, Math.min(1, (db + 18) / 36));
const NORM_TO_GAIN = (norm: number) => Number(((Math.max(0, Math.min(1, norm)) * 36) - 18).toFixed(1));

// ---------------------------------------------------------------------------
// Compact Inline IN / OUT Trim Badge (replaces heavy black side edge rails)
// ---------------------------------------------------------------------------
const CompactTrimPill: React.FC<{
  side: 'IN' | 'OUT';
  gainDb: number;
  levelNorm: number;
  enabled: boolean;
  onChangeGainDb: (db: number) => void;
}> = ({ side, gainDb, levelNorm, enabled, onChangeGainDb }) => {
  const scaled =
    enabled && levelNorm > 0.005
      ? Math.max(0, Math.min(1.12, levelNorm * Math.pow(10, gainDb / 28)))
      : 0;
  const pct = Math.min(100, scaled * 92);
  const clipped = scaled > 0.96;

  return (
    <button
      type="button"
      onDoubleClick={(e) => {
        e.stopPropagation();
        onChangeGainDb(0);
      }}
      onClick={(e) => {
        e.stopPropagation();
        const rect = e.currentTarget.getBoundingClientRect();
        const rightHalf = e.clientX >= rect.left + rect.width / 2;
        onChangeGainDb(Math.max(-24, Math.min(24, Number((gainDb + (rightHalf ? 1.5 : -1.5)).toFixed(1)))));
      }}
      onWheel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        const delta = e.deltaY < 0 ? 1 : -1;
        onChangeGainDb(Math.max(-24, Math.min(24, Number((gainDb + delta).toFixed(1)))));
      }}
      className="h-[18px] px-1.5 rounded-[5px] bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] flex items-center gap-1 text-[7.5px] font-mono tabular-nums cursor-ew-resize shrink-0 transition-colors"
      title={`${side} Gain Trim: ${gainDb > 0 ? `+${gainDb}` : gainDb} dB (Scroll or click left/right to step, double-click to reset)`}
    >
      <span className="text-[var(--daw-text-subtle)]">{side}</span>
      <span className="w-4 h-[4px] rounded-full bg-black/45 overflow-hidden inline-flex items-center">
        <span
          className="h-full transition-[width] duration-75"
          style={{
            width: `${pct}%`,
            backgroundColor: clipped ? '#ef4444' : pct > 80 ? '#f59e0b' : 'var(--daw-accent)',
          }}
        />
      </span>
      <span
        className={
          gainDb > 0
            ? 'text-amber-300'
            : gainDb < 0
            ? 'text-[var(--daw-accent)]'
            : 'text-[var(--daw-text-muted)]'
        }
      >
        {gainDb > 0 ? `+${gainDb.toFixed(0)}` : gainDb.toFixed(0)}
      </span>
    </button>
  );
};

// ---------------------------------------------------------------------------
// 1. Parametric EQ Interactive Visualizer (20Hz-20kHz + Real Live Spectrum + 4 Handles)
// ---------------------------------------------------------------------------
const ParametricEqVisualizer: React.FC<{
  card: MasterFxCardNode;
  phase: number;
  liveLevel: number;
  onUpdateCard: (next: MasterFxCardNode) => void;
  onOpenAbleEqPro?: (card: MasterFxCardNode) => void;
}> = ({ card, phase, liveLevel, onUpdateCard, onOpenAbleEqPro }) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dragBandId, setDragBandId] = useState<1 | 2 | 3 | 4 | null>(null);
  const bands = getCardActiveEqBands(card);
  const params = getCardActiveParams(card);
  const tilt = Number(params.tilt ?? 0);
  const explicitProState = card.activeSlot === 'B' ? card.ableEqProB : card.ableEqProA;
  const resolvedProState = useMemo(
    () => (explicitProState ? getCardActiveAbleEqPro(card) : null),
    [explicitProState, card]
  );

  const responsePoints = useMemo(() => {
    if (resolvedProState) {
      const pts: number[] = [];
      for (let i = 0; i < 84; i++) {
        const norm = i / 83;
        const hz = ableEqNormXToFreq(norm, ABLE_EQ_MIN_HZ, ABLE_EQ_MAX_HZ);
        const mag = evaluateAbleEqCurvePoint(resolvedProState, hz, 'all', 48000).magDb;
        const tilted = mag + (norm - 0.5) * tilt;
        pts.push(Math.max(-18, Math.min(18, tilted)));
      }
      return pts;
    }
    return computeParametricEqResponse(bands, tilt, 84);
  }, [resolvedProState, bands, tilt]);

  const W = 290;
  const H = 84;

  const curvePath = useMemo(() => {
    return responsePoints
      .map((db, idx) => {
        const x = (idx / (responsePoints.length - 1)) * W;
        const y = (1 - GAIN_TO_NORM(db)) * H;
        return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
  }, [responsePoints]);

  const fillPath = `${curvePath} L ${W} ${H / 2} L 0 ${H / 2} Z`;

  // Live FFT bars only activate when real audio is playing (calm & empty when idle)
  const fftBars = useMemo(() => {
    if (!card.enabled || liveLevel <= 0.01) return [];
    const bars: number[] = [];
    for (let i = 0; i < 36; i++) {
      const n = i / 35;
      const harmonic =
        0.55 * Math.exp(-Math.pow((n - 0.16) * 4, 2)) +
        0.42 * Math.exp(-Math.pow((n - 0.45) * 4.2, 2)) +
        0.3 * Math.exp(-Math.pow((n - 0.72) * 5, 2));
      const motion = 0.18 * Math.sin(phase * 2.5 + i * 0.55) + 0.12 * Math.cos(phase * 1.4 - i * 0.3);
      const eqInfluence = responsePoints[Math.min(responsePoints.length - 1, Math.round(n * (responsePoints.length - 1)))] / 36;
      const val = Math.max(0.04, Math.min(0.92, liveLevel * (harmonic + 0.22 + motion) + eqInfluence * 0.35));
      bars.push(val);
    }
    return bars;
  }, [phase, liveLevel, card.enabled, responsePoints]);

  useEffect(() => {
    if (!dragBandId) return;
    const handleMove = (e: MouseEvent) => {
      const svg = svgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const ny = Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / rect.height));
      onUpdateCard(
        updateParametricEqBand(card, dragBandId, {
          freqHz: logNormToFreq(nx),
          gainDb: NORM_TO_GAIN(ny),
        })
      );
    };
    const handleUp = () => setDragBandId(null);
    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [dragBandId, card, onUpdateCard]);

  const handleCurveDoubleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const clickFreq = logNormToFreq((e.clientX - rect.left) / rect.width);
    let nearest = bands[0];
    let bestDist = Infinity;
    for (const b of bands) {
      const d = Math.abs(Math.log2(b.freqHz) - Math.log2(clickFreq));
      if (d < bestDist) {
        bestDist = d;
        nearest = b;
      }
    }
    onUpdateCard(updateParametricEqBand(card, nearest.id, { enabled: !nearest.enabled }));
  };

  const proState = card.activeSlot === 'B' ? card.ableEqProB : card.ableEqProA;
  const proBandCount = proState?.bands?.length ?? bands.length;
  const proPhaseLabel =
    proState?.phaseMode === 'linear_phase'
      ? 'Linear'
      : proState?.phaseMode === 'natural_phase'
      ? 'Natural'
      : 'Zero-Lat';

  return (
    <div className="space-y-1">
      {onOpenAbleEqPro && (
        <div className="flex items-center justify-between gap-1 text-[7.5px] font-mono">
          <span className="text-[#8e9e95] truncate">
            {proBandCount} Bands · {proPhaseLabel}
          </span>
          <button
            type="button"
            data-testid="fx-eq-open-able-eq-pro-btn"
            onClick={(e) => {
              e.stopPropagation();
              onOpenAbleEqPro(card);
            }}
            className="px-1.5 py-[1px] rounded-[4px] bg-white/[0.06] hover:bg-[#57d99f]/20 border border-white/[0.1] hover:border-[#57d99f]/60 text-[#57d99f] font-bold flex items-center gap-1 cursor-pointer transition-colors shrink-0"
            title="Open Fullscreen 24-Band AbleEQ Pro Studio (Dynamic, Spectral, M/S, EQ Match)"
          >
            <Maximize2 className="w-2.5 h-2.5" />
            <span>AbleEQ Pro</span>
          </button>
        </div>
      )}
      <svg
        ref={svgRef}
        data-testid="fx-eq-svg"
        viewBox={`0 0 ${W} ${H}`}
        onDoubleClick={handleCurveDoubleClick}
        className="w-full h-[74px] rounded bg-[#0e1210] border border-[#232d27] select-none cursor-crosshair"
      >
        {/* Log Frequency Gridlines */}
        {[50, 100, 250, 500, 1000, 2500, 5000, 10000].map((hz) => {
          const x = freqToLogNorm(hz) * W;
          return <line key={hz} x1={x} y1={0} x2={x} y2={H} stroke="#1a221d" strokeWidth="0.8" />;
        })}
        {/* Gain horizontal lines (-9, 0, +9 dB) */}
        {[0.25, 0.5, 0.75].map((yFrac, i) => (
          <line
            key={i}
            x1={0}
            y1={H * yFrac}
            x2={W}
            y2={H * yFrac}
            stroke={i === 1 ? '#29352e' : '#18201b'}
            strokeWidth={i === 1 ? '1' : '0.7'}
          />
        ))}
        {/* Live FFT Spectrum Bars (only active during real audio playback) */}
        {fftBars.map((val, idx) => {
          const bw = W / fftBars.length;
          const bh = val * H * 0.88;
          return (
            <rect
              key={idx}
              x={idx * bw + 0.8}
              y={H - bh}
              width={Math.max(2, bw - 1.8)}
              height={bh}
              fill="rgba(87, 217, 159, 0.16)"
            />
          );
        })}
        {/* EQ Response Fill & Curve */}
        <path d={fillPath} fill={card.enabled ? 'rgba(87, 217, 159, 0.14)' : 'rgba(110, 128, 118, 0.08)'} />
        <path
          d={curvePath}
          fill="none"
          stroke={card.enabled ? '#57d99f' : '#5c6b63'}
          strokeWidth="2"
        />
        {/* Multi-Band Preview Dots for 24-Band AbleEQ Pro OR 4 Legacy Handles */}
        {resolvedProState ? (
          resolvedProState.bands.map((pb) => {
            const cx = ableEqFreqToNormX(pb.freqHz, ABLE_EQ_MIN_HZ, ABLE_EQ_MAX_HZ) * W;
            const nodeGain = ABLE_EQ_SHAPE_META[pb.shape].usesGain
              ? pb.gainDb * (pb.invertGain ? -1 : 1)
              : 0;
            const cy = (1 - GAIN_TO_NORM(nodeGain)) * H;
            return (
              <g
                key={pb.id}
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenAbleEqPro?.(card);
                }}
                className="cursor-pointer"
              >
                {(pb.dynamicEnabled || pb.spectralEnabled) && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={6.5}
                    fill="none"
                    stroke={pb.spectralEnabled ? '#c084fc' : '#57d99f'}
                    strokeOpacity={0.65}
                    strokeWidth="1"
                    strokeDasharray="2 1.5"
                  />
                )}
                {pb.midiTrackEnabled && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={8}
                    fill="none"
                    stroke="#38bdf8"
                    strokeOpacity={0.75}
                    strokeWidth="0.9"
                  />
                )}
                <circle
                  cx={cx}
                  cy={cy}
                  r={4}
                  fill={pb.enabled ? pb.color : '#26302a'}
                  fillOpacity={pb.enabled ? 0.36 : 0.45}
                  stroke={pb.enabled ? pb.color : '#6c7d74'}
                  strokeWidth="1.4"
                />
              </g>
            );
          })
        ) : (
          bands.map((b: EqBandState) => {
            const cx = freqToLogNorm(b.freqHz) * W;
            const cy = (1 - GAIN_TO_NORM(b.gainDb)) * H;
            const col = BAND_COLORS[b.id];
            return (
              <g
                key={b.id}
                data-testid={`fx-eq-band-${b.id}`}
                className="cursor-grab active:cursor-grabbing"
                onMouseDown={(e) => {
                  e.stopPropagation();
                  setDragBandId(b.id);
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  onUpdateCard(updateParametricEqBand(card, b.id, { enabled: !b.enabled }));
                }}
                onWheel={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  const nextQ = Math.max(0.3, Math.min(12, Number((b.q + (e.deltaY < 0 ? 0.35 : -0.35)).toFixed(2))));
                  onUpdateCard(updateParametricEqBand(card, b.id, { q: nextQ }));
                }}
              >
                <circle
                  cx={cx}
                  cy={cy}
                  r={7}
                  fill={b.enabled ? col : '#26302a'}
                  fillOpacity={b.enabled ? 0.28 : 0.45}
                  stroke={b.enabled ? col : '#6c7d74'}
                  strokeWidth="1.8"
                />
                <text
                  x={cx}
                  y={cy + 3}
                  textAnchor="middle"
                  fontSize="8"
                  fontWeight="bold"
                  fill="#ffffff"
                  className="pointer-events-none font-mono"
                >
                  {b.id}
                </text>
              </g>
            );
          })
        )}
      </svg>

      {/* Band Readout Strip */}
      <div className="grid grid-cols-4 gap-1 text-[7.5px] font-mono leading-tight">
        {bands.map((b) => (
          <button
            key={b.id}
            type="button"
            onClick={() => onUpdateCard(updateParametricEqBand(card, b.id, { enabled: !b.enabled }))}
            className={`px-1 py-[2px] rounded border text-left transition-colors cursor-pointer ${
              b.enabled
                ? 'bg-[#121614] border-[#26322b] text-[#e6ece9]'
                : 'bg-[#0f1311] border-[#1d2420] text-[#58675f]'
            }`}
            title="Click to toggle band on/off • Drag handle on curve • Wheel on handle to adjust Q"
          >
            <div className="flex items-center justify-between">
              <span className="font-bold" style={{ color: BAND_COLORS[b.id] }}>
                {BAND_SHORT_LABELS[b.id]}
              </span>
              <span className="tabular-nums">{b.gainDb >= 0 ? `+${b.gainDb.toFixed(1)}` : b.gainDb.toFixed(1)}</span>
            </div>
            <div className="text-[#7e8f86] flex items-center justify-between text-[7px] tabular-nums">
              <span>{b.freqHz >= 1000 ? `${(b.freqHz / 1000).toFixed(1)}k` : `${b.freqHz}`}</span>
              <span>Q{b.q.toFixed(1)}</span>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 2. Brickwall Limiter Transfer & Ceiling Envelope Canvas
// ---------------------------------------------------------------------------
const LimiterCanvasVisualizer: React.FC<{
  gainBoost: number;
  ceiling: number;
  enabled: boolean;
  liveLevel: number;
}> = ({ gainBoost, ceiling, enabled, liveLevel }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#0e1210';
    ctx.fillRect(0, 0, W, H);

    // Subtle dB reference grid
    ctx.strokeStyle = '#1b241f';
    ctx.lineWidth = 1;
    [0.25, 0.5, 0.75].forEach((f) => {
      ctx.beginPath();
      ctx.moveTo(0, H * f);
      ctx.lineTo(W, H * f);
      ctx.stroke();
    });

    const ceilNorm = Math.max(0.18, Math.min(0.92, 1 + ceiling / 14));
    const ceilY = H * (1 - ceilNorm);
    const boostNorm = Math.min(1.38, (0.38 + gainBoost / 16) * (liveLevel > 0.01 ? 0.6 + liveLevel * 0.65 : 1));

    // Static reference transient profile shaped by boost vs brickwall ceiling (no fake scrolling)
    const cols = 48;
    const colW = W / cols;
    const envWeights = [
      0.92, 0.74, 0.56, 0.42, 0.34, 0.28, 0.68, 0.52,
      0.38, 0.3, 0.84, 0.64, 0.48, 0.35, 0.29, 0.58,
    ];
    for (let i = 0; i < cols; i++) {
      const w = envWeights[i % envWeights.length];
      const rawNorm = Math.min(1.25, w * boostNorm * (enabled ? 1 : 0.5));
      const barH = rawNorm * H * 0.85;
      const topY = H - barH;

      // Clean body below ceiling in Mint-Sage
      ctx.fillStyle = enabled ? '#57d99f' : '#4a5750';
      const unclippedY = Math.max(topY, ceilY);
      ctx.fillRect(i * colW + 1, unclippedY, Math.max(1.5, colW - 2), H - unclippedY);

      // Shaved headroom above ceiling in Warm Amber
      if (topY < ceilY && enabled) {
        ctx.fillStyle = 'rgba(245, 158, 11, 0.65)';
        ctx.fillRect(i * colW + 1, topY, Math.max(1.5, colW - 2), ceilY - topY);
      }
    }

    // Horizontal ceiling line
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, ceilY);
    ctx.lineTo(W, ceilY);
    ctx.stroke();
  }, [gainBoost, ceiling, enabled, liveLevel]);

  return (
    <canvas
      ref={canvasRef}
      data-testid="fx-limiter-canvas"
      width={240}
      height={54}
      className="w-full h-[54px] rounded border border-[#232d27]"
    />
  );
};

// ---------------------------------------------------------------------------
// 3. Stereo Imager Circular Goniometer Canvas
// ---------------------------------------------------------------------------
const GoniometerCanvasVisualizer: React.FC<{
  widthPct: number;
  phase: number;
  liveLevel: number;
  enabled: boolean;
}> = ({ widthPct, phase, liveLevel, enabled }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const effectivePhase = liveLevel > 0.01 ? phase * 1.8 : 0;
  const { points, correlation } = useMemo(
    () => computeGoniometerPoints(enabled ? widthPct : 100, effectivePhase, 56),
    [widthPct, effectivePhase, enabled]
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    const cx = W / 2;
    const cy = H / 2;
    const R = Math.min(cx, cy) - 6;

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#0e1210';
    ctx.fillRect(0, 0, W, H);

    // Outer circle & L/R diagonal axes
    ctx.strokeStyle = '#232e28';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx - R * 0.7, cy - R * 0.7);
    ctx.lineTo(cx + R * 0.7, cy + R * 0.7);
    ctx.moveTo(cx + R * 0.7, cy - R * 0.7);
    ctx.lineTo(cx - R * 0.7, cy + R * 0.7);
    ctx.stroke();

    // Stereo field Lissajous points
    const phaseWarn = correlation < 0;
    ctx.fillStyle = !enabled
      ? 'rgba(130, 145, 136, 0.55)'
      : phaseWarn
      ? 'rgba(245, 158, 11, 0.88)'
      : 'rgba(87, 217, 159, 0.88)';
    for (const p of points) {
      const px = cx + p.x * R * 0.86;
      const py = cy - p.y * R * 0.86;
      ctx.beginPath();
      ctx.arc(px, py, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }, [points, correlation, enabled]);

  const corrPct = ((correlation + 1) / 2) * 100;

  return (
    <div className="flex flex-col items-center gap-1">
      <canvas
        ref={canvasRef}
        data-testid="fx-goniometer-canvas"
        width={116}
        height={64}
        className="w-[116px] h-[64px] rounded border border-[#232d27]"
      />
      {/* Correlation Meter (-1 to +1) */}
      <div className="w-full flex items-center gap-1 text-[7.5px] font-mono">
        <span className="text-[#e5989b]">-1</span>
        <div className="flex-1 h-2 bg-[#0e1210] border border-[#232d27] rounded relative overflow-hidden">
          <div className="absolute left-1/2 top-0 bottom-0 w-px bg-[#2e3a33]" />
          <div
            className={`absolute top-0.5 bottom-0.5 w-1.5 rounded-xs ${
              correlation < 0 ? 'bg-[#f59e0b]' : 'bg-[#57d99f]'
            }`}
            style={{ left: `calc(${Math.max(2, Math.min(96, corrPct))}% - 3px)` }}
          />
        </div>
        <span className="text-[#57d99f]">+1</span>
        <span className="text-[#a5b5ad] tabular-nums w-7 text-right">
          {correlation >= 0 ? `+${correlation.toFixed(1)}` : correlation.toFixed(1)}
        </span>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Individual Effect Card Component (Collapsed 60px Strip OR Full Expanded)
// ---------------------------------------------------------------------------
const MasterFxCard: React.FC<{
  card: MasterFxCardNode;
  phase: number;
  liveLevel: number;
  isSelectedForGroup: boolean;
  isFocused?: boolean;
  inRack?: boolean;
  onToggleSelectForGroup: () => void;
  onUpdateCard: (next: MasterFxCardNode) => void;
  onRemoveCard: () => void;
  onDragStartCard?: (e: React.DragEvent) => void;
  onOpenAbleEqPro?: (card: MasterFxCardNode) => void;
  onOpenAbleCompPro?: (card: MasterFxCardNode) => void;
  isFloating?: boolean;
  onToggleFloat?: () => void;
}> = ({
  card,
  phase,
  liveLevel,
  isSelectedForGroup,
  isFocused = false,
  inRack = false,
  onToggleSelectForGroup,
  onUpdateCard,
  onRemoveCard,
  onDragStartCard,
  onOpenAbleEqPro,
  onOpenAbleCompPro,
  isFloating = false,
  onToggleFloat,
}) => {
  const def = getMasterFxCatalogItem(card.effectId);
  const params = getCardActiveParams(card);

  // COLLAPSED 60px VERTICAL STRIP VIEW
  if (card.collapsed) {
    return (
      <div
        data-testid={`fx-card-${card.effectId}`}
        data-instance-id={card.instanceId}
        data-collapsed="true"
        draggable={!inRack}
        onDragStart={onDragStartCard}
        className={`w-[60px] shrink-0 rounded-[12px] liquid-glass-card border flex flex-col items-center justify-between py-1.5 px-1 select-none transition-all ${
          isFocused
            ? 'border-[var(--daw-accent)] ring-1 ring-[var(--daw-accent-ring)]'
            : card.enabled
            ? 'border-white/[0.14]'
            : 'border-white/[0.07] opacity-65'
        }`}
        style={{
          boxShadow:
            'inset 0 1px 0 rgba(255,255,255,0.16), inset 0 -1px 0 rgba(0,0,0,0.28), 0 6px 16px rgba(0,0,0,0.26)',
        }}
      >
        <div className="flex flex-col items-center gap-0.5 w-full">
          <div className="flex items-center justify-between w-full px-0.5">
            <button
              type="button"
              data-testid={`fx-power-btn-${card.effectId}`}
              onClick={() => onUpdateCard({ ...card, enabled: !card.enabled })}
              className={`w-3.5 h-3.5 rounded-full flex items-center justify-center border cursor-pointer ${
                card.enabled
                  ? 'bg-[#57d99f]/20 border-[#57d99f] text-[#57d99f]'
                  : 'bg-[#101412] border-[#2d3832] text-[#5c6c63]'
              }`}
              title="Toggle Effect Power (Bypass)"
            >
              <Power className="w-2 h-2" />
            </button>
            <button
              type="button"
              data-testid={`fx-expand-btn-${card.effectId}`}
              onClick={() => onUpdateCard({ ...card, collapsed: false })}
              className="text-[#8e9e95] hover:text-white cursor-pointer"
              title="Expand module"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <span
            className="text-[7.5px] font-mono font-bold uppercase tracking-wider px-0.5 rounded leading-none"
            style={{ color: def.accentColor }}
          >
            {def.shortName}
          </span>
        </div>

        {/* Vertical Title */}
        <div className="flex-1 flex items-center justify-center overflow-hidden my-0.5 min-h-[28px]">
          <span
            className="text-[9px] font-mono font-bold text-[#e6ece9] whitespace-nowrap -rotate-90 origin-center tracking-wide"
            title={def.name}
          >
            {def.shortName}
          </span>
        </div>

        {/* Standardized Dry/Wet Knob at Bottom */}
        <RotaryKnob
          label="MIX"
          value={card.mix}
          min={0}
          max={100}
          step={1}
          defaultValue={def.defaultMix}
          size={21}
          compact
          color={def.accentColor}
          formatValue={(v) => `${Math.round(v)}%`}
          onChange={(v) => onUpdateCard({ ...card, mix: Math.round(v) })}
        />
      </div>
    );
  }

  // EXPANDED CARD VIEW
  const cardWidthClass =
    card.effectId === 'dynamic_compressor'
      ? 'w-auto'
      : card.effectId === 'graillon_vocal'
      ? 'w-[418px]'
      : card.effectId === 'parametric_eq'
      ? 'w-[356px]'
      : card.effectId === 'multiband_dynamics'
      ? 'w-[336px]'
      : 'w-[308px]';

  return (
    <div
      data-testid={`fx-card-${card.effectId}`}
      data-instance-id={card.instanceId}
      data-collapsed="false"
      className={`${cardWidthClass} shrink-0 rounded-[14px] liquid-glass-card border flex overflow-hidden transition-all ${
        isFocused
          ? 'border-[var(--daw-accent)] ring-1 ring-[var(--daw-accent-ring)]'
          : isSelectedForGroup
          ? 'border-[#9be28f] ring-1 ring-[#9be28f]/45'
          : card.enabled
          ? 'border-white/[0.14]'
          : 'border-white/[0.07] opacity-70'
      }`}
      style={{
        boxShadow:
          'inset 0 1px 0 rgba(255,255,255,0.16), inset 0 -1px 0 rgba(0,0,0,0.32), 0 8px 22px rgba(0,0,0,0.28)',
      }}
    >
      {/* Main Module Body (no black left/right side rails) */}
      <div className="flex-1 min-w-0 flex flex-col justify-between">
        {/* Header Bar */}
        <div
          draggable={!inRack && !isFloating}
          onDragStart={isFloating ? undefined : onDragStartCard}
          className={`h-7 px-2.5 bg-white/[0.045] border-b border-white/[0.08] flex items-center justify-between gap-1.5 shrink-0 ${
            isFloating ? '' : 'cursor-grab active:cursor-grabbing'
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            {!inRack && (
              <input
                type="checkbox"
                checked={isSelectedForGroup}
                onChange={onToggleSelectForGroup}
                onClick={(e) => e.stopPropagation()}
                title="Select 2+ effects to group into a Parallel Macro Rack"
                className="w-3 h-3 accent-[var(--daw-accent)] cursor-pointer shrink-0"
              />
            )}
            <button
              type="button"
              data-testid={`fx-power-btn-${card.effectId}`}
              onClick={(e) => {
                e.stopPropagation();
                onUpdateCard({ ...card, enabled: !card.enabled });
              }}
              className={`w-4 h-4 rounded-full flex items-center justify-center border shrink-0 cursor-pointer transition-all ${
                card.enabled
                  ? 'bg-[var(--daw-accent-soft)] border-[var(--daw-accent)] text-[var(--daw-accent)]'
                  : 'bg-black/35 border-white/[0.14] text-[#6d7c74]'
              }`}
              title="Power Toggle (Bypass effect cleanly)"
            >
              <Power className="w-2.5 h-2.5" />
            </button>
            <GripVertical className="w-3 h-3 text-white/25 shrink-0" />
            <span className="text-[10px] font-bold font-mono text-[var(--daw-text)] truncate" title={def.name}>
              {def.name}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {/* Compact inline IN / OUT gain trim badges */}
            <CompactTrimPill
              side="IN"
              gainDb={card.inputGainDb}
              levelNorm={liveLevel}
              enabled={card.enabled}
              onChangeGainDb={(db) => onUpdateCard({ ...card, inputGainDb: db })}
            />
            <CompactTrimPill
              side="OUT"
              gainDb={card.outputGainDb}
              levelNorm={liveLevel * (0.65 + (card.mix / 100) * 0.4)}
              enabled={card.enabled}
              onChangeGainDb={(db) => onUpdateCard({ ...card, outputGainDb: db })}
            />

            {/* Preset Dropdown (AbleComp Pro manages its own categorized preset browser) */}
            {card.effectId !== 'dynamic_compressor' && (
              <select
                aria-label={`${def.name} Preset`}
                data-testid={`fx-preset-select-${card.effectId}`}
                value={card.presetName}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => onUpdateCard(applyMasterFxPreset(card, e.target.value))}
                className="max-w-[94px] bg-black/35 border border-white/[0.1] rounded-[5px] px-1 py-0.5 text-[8.5px] font-mono text-[var(--daw-text)] focus:outline-none focus:border-[var(--daw-accent)]"
              >
                {def.presets.map((p) => (
                  <option key={p.name} value={p.name} className="bg-[var(--daw-surface)]">
                    {p.name}
                  </option>
                ))}
              </select>
            )}

            {onToggleFloat && (
              <button
                type="button"
                data-testid={`fx-float-btn-${card.effectId}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleFloat();
                }}
                className="p-0.5 rounded-[4px] text-[var(--daw-text-muted)] hover:text-[var(--daw-accent)] hover:bg-white/[0.08] cursor-pointer"
                title={isFloating ? 'Dock effect back into FX Rack' : 'Float effect plugin window'}
              >
                {isFloating ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
              </button>
            )}
            <button
              type="button"
              data-testid={`fx-collapse-btn-${card.effectId}`}
              onClick={(e) => {
                e.stopPropagation();
                onUpdateCard({ ...card, collapsed: true });
              }}
              className="p-0.5 rounded-[4px] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] hover:bg-white/[0.1] cursor-pointer"
              title="Collapse to 60px vertical strip"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              data-testid={`fx-remove-btn-${card.effectId}`}
              onClick={(e) => {
                e.stopPropagation();
                onRemoveCard();
              }}
              className="p-0.5 rounded-[4px] text-[var(--daw-text-subtle)] hover:text-red-400 hover:bg-white/[0.1] cursor-pointer"
              title="Remove effect"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Center Visualizer + Workflow Controls */}
        <div
          className={`flex-1 flex flex-col justify-between gap-1 min-h-0 ${
            card.effectId === 'dynamic_compressor' ? 'p-1.5' : 'px-2 py-1.5'
          }`}
        >
          {/* A.1 PARAMETRIC EQ */}
          {card.effectId === 'parametric_eq' && (
            <ParametricEqVisualizer
              card={card}
              phase={phase}
              liveLevel={liveLevel}
              onUpdateCard={onUpdateCard}
              onOpenAbleEqPro={onOpenAbleEqPro}
            />
          )}

          {/* A.2 DYNAMIC COMPRESSOR — ABLECOMP PRO IN-RACK MODULE */}
          {card.effectId === 'dynamic_compressor' && (() => {
            const explicitComp =
              card.activeSlot === 'B' ? card.ableCompProB : card.ableCompProA;
            const compState =
              explicitComp ??
              createDefaultAbleCompProState({
                bypassed: !card.enabled,
                presetName: card.presetName,
                thresholdDb: Number(params.threshold ?? -18),
                ratio: Number(params.ratio ?? 4),
                attackMs: Number(params.attack ?? 12),
                releaseMs: Number(params.release ?? 140),
                kneeDb: Number(params.knee ?? 4),
                autoGain: Boolean(params.autoMakeup ?? true),
                scHpfHz: params.scFilter ? 100 : 25,
                mixPct: Math.round(card.mix),
              });

            const activeParamsKey = card.activeSlot === 'B' ? 'paramsB' : 'paramsA';
            const activeCompKey = card.activeSlot === 'B' ? 'ableCompProB' : 'ableCompProA';

            return (
              <AbleCompProRackModule
                state={compState}
                activeSlot={card.activeSlot}
                enabled={card.enabled}
                liveLevel={liveLevel}
                isPlaying={phase > 0}
                onChangeState={(nextState) => {
                  const syncedParams = {
                    ...(card[activeParamsKey] || {}),
                    threshold: nextState.thresholdDb,
                    ratio: nextState.ratio,
                    attack: nextState.attackMs,
                    release: nextState.releaseMs,
                    knee: nextState.kneeDb,
                    makeupGain: nextState.makeupGainDb,
                    autoMakeup: nextState.autoGain,
                    scFilter: nextState.scHpfHz > 40,
                  };
                  onUpdateCard({
                    ...card,
                    enabled: !nextState.bypassed,
                    mix: Math.round(nextState.mixPct),
                    presetName: nextState.presetName,
                    [activeParamsKey]: syncedParams,
                    [activeCompKey]: nextState,
                  });
                }}
                onToggleAbSlot={() => onUpdateCard(toggleMasterFxAbSlot(card))}
                onCopyAToB={() => {
                  const source = card.ableCompProA ?? compState;
                  onUpdateCard({
                    ...card,
                    ableCompProB: { ...source },
                    paramsB: { ...(card.paramsA || {}) },
                  });
                }}
              />
            );
          })()}

          {/* A.3 MULTIBAND DYNAMICS (OTT 3-Band) */}
          {card.effectId === 'multiband_dynamics' && (() => {
            const depth = Number(params.depth ?? 65);
            const time = Number(params.time ?? 100);
            const bandsCfg = [
              { key: 'high', label: 'HIGH', up: Number(params.highUp ?? 32), down: Number(params.highDown ?? 74), inG: Number(params.highIn ?? 1.5), outG: Number(params.highOut ?? 3) },
              { key: 'mid', label: 'MID', up: Number(params.midUp ?? 28), down: Number(params.midDown ?? 70), inG: Number(params.midIn ?? 0), outG: Number(params.midOut ?? 1) },
              { key: 'low', label: 'LOW', up: Number(params.lowUp ?? 35), down: Number(params.lowDown ?? 72), inG: Number(params.lowIn ?? 1), outG: Number(params.lowOut ?? 2) },
            ];
            return (
              <div className="space-y-1">
                <div className="space-y-0.5">
                  {bandsCfg.map((b, idx) => {
                    const liveAct = liveLevel > 0.01
                      ? Math.max(8, Math.min(94, liveLevel * 85 + Math.sin(phase * 2.1 + idx * 1.4) * 14))
                      : 0;
                    return (
                      <div key={b.key} className="bg-[#0e1210] border border-[#232d27] rounded px-1.5 py-[2px] space-y-0.5">
                        <div className="flex items-center justify-between text-[7px] font-mono leading-none">
                          <span className="font-bold text-[#c0a9cc] w-6">{b.label}</span>
                          <div className="flex-1 h-2 bg-[#141a17] rounded relative mx-1 overflow-hidden">
                            {/* Active compression target zone */}
                            <div
                              className="absolute top-0 bottom-0 bg-[#57d99f]/15"
                              style={{ left: `${b.up}%`, width: `${Math.max(4, b.down - b.up)}%` }}
                            />
                            {/* Real audio level bar when playing */}
                            {liveAct > 0 && (
                              <div
                                className="absolute left-0 top-0 bottom-0 rounded-xs"
                                style={{
                                  width: `${card.enabled ? liveAct : 0}%`,
                                  background: liveAct > b.down ? '#f59e0b' : '#57d99f',
                                }}
                              />
                            )}
                            {/* Upward / Downward Brackets */}
                            <div
                              className="absolute top-0 bottom-0 w-1 bg-[#9be28f]"
                              style={{ left: `${b.up}%` }}
                              title="Upward Expansion Threshold"
                            />
                            <div
                              className="absolute top-0 bottom-0 w-1 bg-[#f59e0b]"
                              style={{ left: `${b.down}%` }}
                              title="Downward Compression Threshold"
                            />
                          </div>
                          <span className="text-[#a5b5ad] tabular-nums w-10 text-right">
                            {b.outG >= 0 ? `+${b.outG.toFixed(1)}` : b.outG.toFixed(1)}dB
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-[6.5px] font-mono text-[#7e8f86] leading-none">
                          <label className="flex items-center gap-1 flex-1">
                            <span>In</span>
                            <input
                              type="range"
                              min={-12}
                              max={12}
                              step={0.5}
                              value={b.inG}
                              onChange={(e) => onUpdateCard(updateMasterFxParam(card, `${b.key}In`, parseFloat(e.target.value)))}
                              className="w-full h-1 accent-[#c0a9cc] cursor-pointer"
                            />
                          </label>
                          <label className="flex items-center gap-1 flex-1">
                            <span>Out</span>
                            <input
                              type="range"
                              min={-12}
                              max={12}
                              step={0.5}
                              value={b.outG}
                              onChange={(e) => onUpdateCard(updateMasterFxParam(card, `${b.key}Out`, parseFloat(e.target.value)))}
                              className="w-full h-1 accent-[#57d99f] cursor-pointer"
                            />
                          </label>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="flex items-center justify-between gap-2 text-[7.5px] font-mono text-[#8e9e95]">
                  <label className="flex-1 flex items-center gap-1">
                    <span className="text-[#c0a9cc] font-bold">DEPTH</span>
                    <input type="range" min={0} max={100} step={1} value={depth} onChange={(e) => onUpdateCard(updateMasterFxParam(card, 'depth', parseInt(e.target.value, 10)))} className="w-full h-1 accent-[#c0a9cc] cursor-pointer" />
                    <span className="tabular-nums w-7 text-right">{Math.round(depth)}%</span>
                  </label>
                  <label className="flex-1 flex items-center gap-1">
                    <span className="text-[#57d99f] font-bold">TIME</span>
                    <input type="range" min={10} max={250} step={5} value={time} onChange={(e) => onUpdateCard(updateMasterFxParam(card, 'time', parseInt(e.target.value, 10)))} className="w-full h-1 accent-[#57d99f] cursor-pointer" />
                    <span className="tabular-nums w-8 text-right">{Math.round(time)}%</span>
                  </label>
                </div>
              </div>
            );
          })()}

          {/* A.4 BRICKWALL LIMITER */}
          {card.effectId === 'brickwall_limiter' && (() => {
            const gainBoost = Number(params.gainBoost ?? 4.5);
            const ceiling = Number(params.ceiling ?? -0.1);
            const release = Number(params.release ?? 65);
            const lufs = (-13.8 - gainBoost * 0.48).toFixed(1);
            return (
              <div className="space-y-1">
                <LimiterCanvasVisualizer
                  gainBoost={gainBoost}
                  ceiling={ceiling}
                  enabled={card.enabled}
                  liveLevel={liveLevel}
                />
                <div className="flex items-center justify-between gap-1.5">
                  <label className="flex-1 flex flex-col gap-0.5 text-[7.5px] font-mono">
                    <span className="text-[#8e9e95] flex justify-between leading-none">
                      <span>BOOST</span>
                      <span className="text-[#57d99f] tabular-nums">+{gainBoost.toFixed(1)}dB</span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={18}
                      step={0.5}
                      value={gainBoost}
                      onMouseDown={(e) => {
                        if (e.ctrlKey || e.metaKey) {
                          e.preventDefault();
                          onUpdateCard(updateMasterFxParam(card, 'gainBoost', 4.5));
                        }
                      }}
                      onDoubleClick={() => onUpdateCard(updateMasterFxParam(card, 'gainBoost', 4.5))}
                      onChange={(e) => onUpdateCard(updateMasterFxParam(card, 'gainBoost', parseFloat(e.target.value)))}
                      className="w-full h-1.5 accent-[#57d99f] cursor-pointer"
                      title="Double-click or Ctrl+Click to reset"
                    />
                  </label>
                  <RotaryKnob compact label="CEIL" value={ceiling} min={-6} max={0} step={0.1} defaultValue={-0.1} size={20} color="#ef4444" formatValue={(v) => `${v.toFixed(1)}`} onChange={(v) => onUpdateCard(updateMasterFxParam(card, 'ceiling', v))} />
                  <RotaryKnob compact label="REL" value={release} min={5} max={400} step={5} defaultValue={65} size={20} color="#f59e0b" formatValue={(v) => `${Math.round(v)}ms`} onChange={(v) => onUpdateCard(updateMasterFxParam(card, 'release', Math.round(v)))} />
                  <div className="px-1.5 py-0.5 rounded bg-[#0e1210] border border-[#232d27] text-[7px] font-mono text-right leading-tight tabular-nums">
                    <div className="text-[#57d99f] font-bold">{lufs} LUFS</div>
                    <div className="text-[#e5989b]">{ceiling.toFixed(1)} dBTP</div>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* B.1 MULTI-MODE DISTORTION */}
          {card.effectId === 'multimode_distortion' && (() => {
            const mode = String(params.mode ?? 'Tube');
            const drive = Number(params.drive ?? 48);
            const tilt = Number(params.tilt ?? 2);
            const prePost = String(params.prePost ?? 'Post');
            const modes = ['Tube', 'Soft', 'Hard', 'Fold', 'Diode'];
            const curvePts: string[] = [];
            for (let i = 0; i <= 40; i++) {
              const x = (i / 40) * 2 - 1;
              const y = computeWaveshaperCurve(mode, drive, x);
              const px = (i / 40) * 90;
              const py = (1 - (y + 1) / 2) * 58;
              curvePts.push(`${i === 0 ? 'M' : 'L'} ${px.toFixed(1)} ${py.toFixed(1)}`);
            }
            return (
              <div className="space-y-1">
                <div className="grid grid-cols-5 gap-1 text-[7.5px] font-mono">
                  {modes.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => onUpdateCard(updateMasterFxParam(card, 'mode', m))}
                      className={`py-[2px] rounded border cursor-pointer leading-tight ${
                        mode === m
                          ? 'bg-[#f59e0b] text-stone-950 font-bold border-[#f59e0b]'
                          : 'bg-[#0e1210] border-[#232d27] text-[#8e9e95]'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <svg viewBox="0 0 90 58" className="w-[78px] h-[58px] shrink-0 rounded bg-[#0e1210] border border-[#232d27]">
                    <line x1="0" y1="58" x2="90" y2="0" stroke="#222b25" strokeWidth="1" />
                    <path d={curvePts.join(' ')} fill="none" stroke="#f59e0b" strokeWidth="2" />
                  </svg>
                  <div className="flex-1 flex flex-col gap-1">
                    <div className="flex items-center gap-2">
                      <RotaryKnob compact label="DRIVE" value={drive} min={0} max={100} step={1} defaultValue={48} size={21} color="#f59e0b" formatValue={(v) => `${Math.round(v)}%`} onChange={(v) => onUpdateCard(updateMasterFxParam(card, 'drive', Math.round(v)))} />
                      <button
                        type="button"
                        onClick={() => onUpdateCard(updateMasterFxParam(card, 'prePost', prePost === 'Pre' ? 'Post' : 'Pre'))}
                        className="px-1.5 py-0.5 rounded bg-[#101412] border border-[#26322b] text-[7.5px] font-mono text-[#d4a359] cursor-pointer"
                      >
                        Tilt: {prePost}
                      </button>
                    </div>
                    <label className="text-[7px] font-mono text-[#8e9e95] leading-none">
                      <div className="flex justify-between"><span>TILT</span><span className="tabular-nums">{tilt > 0 ? `+${tilt}` : tilt}dB</span></div>
                      <input
                        type="range"
                        min={-12}
                        max={12}
                        step={0.5}
                        value={tilt}
                        onMouseDown={(e) => {
                          if (e.ctrlKey || e.metaKey) {
                            e.preventDefault();
                            onUpdateCard(updateMasterFxParam(card, 'tilt', 2));
                          }
                        }}
                        onDoubleClick={() => onUpdateCard(updateMasterFxParam(card, 'tilt', 2))}
                        onChange={(e) => onUpdateCard(updateMasterFxParam(card, 'tilt', parseFloat(e.target.value)))}
                        className="w-full h-1 accent-[#f59e0b] cursor-pointer"
                        title="Double-click or Ctrl+Click to reset"
                      />
                    </label>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* B.2 ANALOG TAPE & TUBE SATURATOR */}
          {card.effectId === 'tape_saturator' && (() => {
            const saturation = Number(params.saturation ?? 42);
            const warmth = Number(params.warmth ?? 55);
            const flutter = Boolean(params.flutter);
            const rolloff = Number(params.rolloff ?? 14500);
            // Needle rests calmly at -38 deg when idle; deflects with real audio level when playing
            const needleDeg = liveLevel > 0.01
              ? -36 + Math.min(1, liveLevel * (0.7 + saturation / 130)) * 68
              : -38 + (saturation / 100) * 14;
            return (
              <div className="space-y-1">
                <div
                  className="h-[54px] rounded border border-[#2d3830] px-2 py-1 flex items-center justify-between gap-2"
                  style={{
                    background: 'linear-gradient(135deg, #1d221f 0%, #151917 55%, #1c201d 100%)',
                  }}
                >
                  {/* Calibrated Warm Cream Analog VU Meter */}
                  <svg viewBox="0 0 110 56" className="w-[106px] h-[44px] rounded bg-[#efe2c6] border border-[#3a3122]">
                    <path d="M 16 44 A 42 42 0 0 1 74 22" fill="none" stroke="#362c1c" strokeWidth="1.5" />
                    <path d="M 74 22 A 42 42 0 0 1 94 44" fill="none" stroke="#dc2626" strokeWidth="2.5" />
                    <text x="55" y="48" textAnchor="middle" fontSize="8" fontWeight="bold" fill="#443828">VU</text>
                    <g transform={`translate(55, 52) rotate(${needleDeg.toFixed(1)})`}>
                      <line x1="0" y1="0" x2="0" y2="-40" stroke="#18181b" strokeWidth="1.6" />
                    </g>
                    <circle cx="55" cy="52" r="3" fill="#27272a" />
                  </svg>
                  {/* Warm Tube Filament */}
                  <div className="flex flex-col items-center gap-0.5">
                    <div
                      className="w-6 h-6 rounded-full border border-[#3a423c] bg-[#101412] flex items-center justify-center"
                      style={{
                        boxShadow: card.enabled
                          ? `0 0 ${4 + (saturation / 100) * 12}px rgba(245, 158, 11, ${0.2 + (saturation / 100) * 0.55})`
                          : undefined,
                      }}
                    >
                      <div
                        className="w-2.5 h-2.5 rounded-full"
                        style={{
                          backgroundColor: card.enabled ? '#f59e0b' : '#3a463f',
                          opacity: 0.35 + (saturation / 100) * 0.65,
                        }}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => onUpdateCard(updateMasterFxParam(card, 'flutter', !flutter))}
                      className={`px-1 py-[1px] rounded text-[7px] font-mono border cursor-pointer leading-tight ${
                        flutter ? 'bg-[#f59e0b]/20 border-[#f59e0b] text-[#fde68a] font-bold' : 'bg-[#101412] border-[#29332d] text-[#7e8f86]'
                      }`}
                    >
                      FLUTTER
                    </button>
                  </div>
                </div>
                <div className="flex items-center justify-around">
                  <RotaryKnob compact label="SAT" value={saturation} min={0} max={100} step={1} defaultValue={42} size={20} color="#d4a359" formatValue={(v) => `${Math.round(v)}%`} onChange={(v) => onUpdateCard(updateMasterFxParam(card, 'saturation', Math.round(v)))} />
                  <RotaryKnob compact label="BIAS" value={warmth} min={0} max={100} step={1} defaultValue={55} size={20} color="#f59e0b" formatValue={(v) => `${Math.round(v)}%`} onChange={(v) => onUpdateCard(updateMasterFxParam(card, 'warmth', Math.round(v)))} />
                  <RotaryKnob compact label="HICUT" value={rolloff} min={4000} max={20000} step={200} defaultValue={14500} size={20} color="#57d99f" formatValue={(v) => `${(v / 1000).toFixed(1)}k`} onChange={(v) => onUpdateCard(updateMasterFxParam(card, 'rolloff', Math.round(v)))} />
                </div>
              </div>
            );
          })()}

          {/* B.3 BITCRUSHER / LO-FI DEGRADER */}
          {card.effectId === 'bitcrusher' && (() => {
            const bits = Number(params.bits ?? 8);
            const downsample = Number(params.downsample ?? 6);
            const jitter = Number(params.jitter ?? 18);
            const noiseBlend = Number(params.noiseBlend ?? 15);
            const steps: string[] = [];
            const N = 64;
            for (let i = 0; i < N; i++) {
              const s = computeBitcrusherStepSample(i / N, bits, downsample, N, jitter);
              const x = (i / (N - 1)) * 220;
              const y = (1 - (s + 1) / 2) * 52;
              steps.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
            }
            return (
              <div className="space-y-1">
                <svg viewBox="0 0 220 54" className="w-full h-[52px] rounded bg-[#0e1210] border border-[#232d27]">
                  <line x1="0" y1="27" x2="220" y2="27" stroke="#1e2721" strokeWidth="1" />
                  <path d={steps.join(' ')} fill="none" stroke="#e5989b" strokeWidth="2" />
                </svg>
                <div className="flex items-center justify-around">
                  <RotaryKnob compact label="BITS" value={bits} min={2} max={16} step={1} defaultValue={8} size={20} color="#e5989b" formatValue={(v) => `${Math.round(v)}b`} onChange={(v) => onUpdateCard(updateMasterFxParam(card, 'bits', Math.round(v)))} />
                  <RotaryKnob compact label="DOWNS" value={downsample} min={1} max={32} step={1} defaultValue={6} size={20} color="#f59e0b" formatValue={(v) => `${Math.round(v)}x`} onChange={(v) => onUpdateCard(updateMasterFxParam(card, 'downsample', Math.round(v)))} />
                  <RotaryKnob compact label="JITTER" value={jitter} min={0} max={100} step={1} defaultValue={18} size={20} color="#c0a9cc" formatValue={(v) => `${Math.round(v)}%`} onChange={(v) => onUpdateCard(updateMasterFxParam(card, 'jitter', Math.round(v)))} />
                  <RotaryKnob compact label="NOISE" value={noiseBlend} min={0} max={100} step={1} defaultValue={15} size={20} color="#57d99f" formatValue={(v) => `${Math.round(v)}%`} onChange={(v) => onUpdateCard(updateMasterFxParam(card, 'noiseBlend', Math.round(v)))} />
                </div>
              </div>
            );
          })()}

          {/* C.1 ALGORITHMIC REVERB */}
          {card.effectId === 'algorithmic_reverb' && (() => {
            const alg = String(params.algorithm ?? 'Hall');
            const decay = Number(params.decay ?? 2.8);
            const preDelay = Number(params.preDelay ?? 24);
            const roomSize = Number(params.roomSize ?? 68);
            const lowCut = Number(params.lowCut ?? 160);
            const highCut = Number(params.highCut ?? 8800);
            const tail = computeReverbDecayCurve(alg, decay, preDelay, 42);
            const tailPath = tail
              .map((v, i) => `${i === 0 ? 'M' : 'L'} ${((i / (tail.length - 1)) * 220).toFixed(1)} ${(54 - v * 46).toFixed(1)}`)
              .join(' ');
            const boxScale = 0.45 + (roomSize / 100) * 0.5;
            const bw = 64 * boxScale;
            const bh = 36 * boxScale;
            const bx = 110 - bw / 2;
            const by = 28 - bh / 2;

            return (
              <div className="space-y-1">
                <div className="grid grid-cols-4 gap-1 text-[7.5px] font-mono">
                  {['Hall', 'Plate', 'Room', 'Shimmer'].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => onUpdateCard(updateMasterFxParam(card, 'algorithm', m))}
                      className={`py-[2px] rounded border cursor-pointer leading-tight ${
                        alg === m
                          ? 'bg-[#57d99f] text-stone-950 font-bold border-[#57d99f]'
                          : 'bg-[#0e1210] border-[#232d27] text-[#8e9e95]'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
                <svg viewBox="0 0 220 54" className="w-full h-[46px] rounded bg-[#0e1210] border border-[#232d27]">
                  <rect x={bx} y={by} width={bw} height={bh} fill="none" stroke="rgba(87,217,159,0.22)" strokeWidth="1" />
                  <rect x={bx + 8} y={by - 4} width={bw} height={bh} fill="none" stroke="rgba(87,217,159,0.16)" strokeWidth="1" />
                  <line x1={bx} y1={by} x2={bx + 8} y2={by - 4} stroke="rgba(87,217,159,0.22)" />
                  <line x1={bx + bw} y1={by} x2={bx + bw + 8} y2={by - 4} stroke="rgba(87,217,159,0.22)" />
                  <path d={`${tailPath} L 220 54 L 0 54 Z`} fill="rgba(87,217,159,0.18)" />
                  <path d={tailPath} fill="none" stroke="#57d99f" strokeWidth="2" />
                </svg>
                <div className="flex items-center justify-between gap-1.5">
                  <RotaryKnob compact label="DECAY" value={decay} min={0.2} max={15} step={0.1} defaultValue={2.8} size={20} color="#57d99f" formatValue={(v) => `${v.toFixed(1)}s`} onChange={(v) => onUpdateCard(updateMasterFxParam(card, 'decay', v))} />
                  <RotaryKnob compact label="PRE" value={preDelay} min={0} max={250} step={2} defaultValue={24} size={20} color="#9be28f" formatValue={(v) => `${Math.round(v)}ms`} onChange={(v) => onUpdateCard(updateMasterFxParam(card, 'preDelay', Math.round(v)))} />
                  <RotaryKnob compact label="SIZE" value={roomSize} min={10} max={100} step={1} defaultValue={68} size={20} color="#c0a9cc" formatValue={(v) => `${Math.round(v)}%`} onChange={(v) => onUpdateCard(updateMasterFxParam(card, 'roomSize', Math.round(v)))} />
                  <div className="flex-1 flex flex-col gap-0.5 text-[7px] font-mono text-[#7e8f86]">
                    <label className="flex items-center gap-1">
                      <span className="w-4">LC</span>
                      <input type="range" min={20} max={800} step={10} value={lowCut} onChange={(e) => onUpdateCard(updateMasterFxParam(card, 'lowCut', parseInt(e.target.value, 10)))} className="w-full h-1 accent-[#57d99f]" />
                    </label>
                    <label className="flex items-center gap-1">
                      <span className="w-4">HC</span>
                      <input type="range" min={1500} max={18000} step={200} value={highCut} onChange={(e) => onUpdateCard(updateMasterFxParam(card, 'highCut', parseInt(e.target.value, 10)))} className="w-full h-1 accent-[#9be28f]" />
                    </label>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* C.2 STEREO PING-PONG DELAY */}
          {card.effectId === 'pingpong_delay' && (() => {
            const syncMode = Boolean(params.syncMode);
            const leftTime = String(params.leftTime ?? '1/4');
            const rightTime = String(params.rightTime ?? '3/16');
            const leftMs = Number(params.leftMs ?? 375);
            const rightMs = Number(params.rightMs ?? 280);
            const link = Boolean(params.link);
            const feedback = Number(params.feedback ?? 48);
            const pingPong = Boolean(params.pingPong);
            const bpFilter = Number(params.bpFilter ?? 3200);
            const taps = computePingPongTaps(leftTime, rightTime, feedback, pingPong, syncMode, leftMs, rightMs);

            return (
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-1 text-[7.5px] font-mono">
                  <button
                    type="button"
                    onClick={() => onUpdateCard(updateMasterFxParam(card, 'syncMode', !syncMode))}
                    className={`px-1.5 py-[2px] rounded border cursor-pointer leading-tight ${syncMode ? 'bg-[#57d99f]/20 border-[#57d99f] text-[#57d99f] font-bold' : 'bg-[#0e1210] border-[#232d27] text-[#8e9e95]'}`}
                  >
                    {syncMode ? 'SYNC' : 'MS'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateCard(updateMasterFxParam(card, 'pingPong', !pingPong))}
                    className={`px-1.5 py-[2px] rounded border cursor-pointer leading-tight ${pingPong ? 'bg-[#f59e0b]/20 border-[#f59e0b] text-[#fde68a] font-bold' : 'bg-[#0e1210] border-[#232d27] text-[#8e9e95]'}`}
                  >
                    PING-PONG
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateCard(updateMasterFxParam(card, 'link', !link))}
                    className={`px-1.5 py-[2px] rounded border flex items-center gap-0.5 cursor-pointer leading-tight ${link ? 'bg-[#9be28f]/20 border-[#9be28f] text-[#9be28f]' : 'bg-[#0e1210] border-[#232d27] text-[#8e9e95]'}`}
                  >
                    {link ? <Link2 className="w-2.5 h-2.5" /> : <Unlink2 className="w-2.5 h-2.5" />}
                    <span>LNK</span>
                  </button>
                </div>
                {/* Staggered L / R Timeline Grid */}
                <svg viewBox="0 0 220 50" className="w-full h-[46px] rounded bg-[#0e1210] border border-[#232d27]">
                  <line x1="0" y1="25" x2="220" y2="25" stroke="#1e2721" strokeWidth="1" />
                  <text x="4" y="12" fontSize="8" fill="#57d99f" fontFamily="monospace">L</text>
                  <text x="4" y="43" fontSize="8" fill="#c0a9cc" fontFamily="monospace">R</text>
                  {taps.map((tap, i) => {
                    const x = Math.min(212, 16 + (tap.beatPos / 5) * 195);
                    const h = tap.amp * 19;
                    return (
                      <rect
                        key={i}
                        x={x}
                        y={tap.channel === 'L' ? 24 - h : 26}
                        width={6}
                        height={Math.max(2, h)}
                        rx={1}
                        fill={tap.channel === 'L' ? '#57d99f' : '#c0a9cc'}
                      />
                    );
                  })}
                </svg>
                <div className="flex items-center justify-between gap-1">
                  {syncMode ? (
                    <div className="flex items-center gap-1 text-[8px] font-mono">
                      <select
                        value={leftTime}
                        onChange={(e) => {
                          const v = e.target.value;
                          let next = updateMasterFxParam(card, 'leftTime', v);
                          if (link) next = updateMasterFxParam(next, 'rightTime', v);
                          onUpdateCard(next);
                        }}
                        className="bg-[#0e1210] border border-[#232d27] rounded px-1 py-0.5 text-[#57d99f]"
                      >
                        {['1/16', '1/8', '3/16', '1/4', '3/8', '1/2'].map((d) => <option key={d} value={d}>{d}</option>)}
                      </select>
                      <select
                        value={rightTime}
                        onChange={(e) => {
                          const v = e.target.value;
                          let next = updateMasterFxParam(card, 'rightTime', v);
                          if (link) next = updateMasterFxParam(next, 'leftTime', v);
                          onUpdateCard(next);
                        }}
                        className="bg-[#0e1210] border border-[#232d27] rounded px-1 py-0.5 text-[#c0a9cc]"
                      >
                        {['1/16', '1/8', '3/16', '1/4', '3/8', '1/2'].map((d) => <option key={d} value={d}>{d}</option>)}
                      </select>
                    </div>
                  ) : (
                    <>
                      <RotaryKnob compact label="L ms" value={leftMs} min={20} max={1200} step={5} defaultValue={375} size={20} color="#57d99f" formatValue={(v) => `${Math.round(v)}`} onChange={(v) => { let next = updateMasterFxParam(card, 'leftMs', v); if (link) next = updateMasterFxParam(next, 'rightMs', v); onUpdateCard(next); }} />
                      <RotaryKnob compact label="R ms" value={rightMs} min={20} max={1200} step={5} defaultValue={280} size={20} color="#c0a9cc" formatValue={(v) => `${Math.round(v)}`} onChange={(v) => { let next = updateMasterFxParam(card, 'rightMs', v); if (link) next = updateMasterFxParam(next, 'leftMs', v); onUpdateCard(next); }} />
                    </>
                  )}
                  <RotaryKnob compact label="FDBK" value={feedback} min={0} max={95} step={1} defaultValue={48} size={20} color="#9be28f" formatValue={(v) => `${Math.round(v)}%`} onChange={(v) => onUpdateCard(updateMasterFxParam(card, 'feedback', Math.round(v)))} />
                  <RotaryKnob compact label="BP" value={bpFilter} min={300} max={12000} step={100} defaultValue={3200} size={20} color="#f59e0b" formatValue={(v) => `${(v / 1000).toFixed(1)}k`} onChange={(v) => onUpdateCard(updateMasterFxParam(card, 'bpFilter', Math.round(v)))} />
                </div>
              </div>
            );
          })()}

          {/* C.3 HYPER / DIMENSION EXPANDER */}
          {card.effectId === 'hyper_dimension' && (() => {
            const hyperRate = Number(params.hyperRate ?? 1.8);
            const hyperDetune = Number(params.hyperDetune ?? 42);
            const hyperMix = Number(params.hyperMix ?? 58);
            const dimSize = Number(params.dimSize ?? 38);
            const dimMix = Number(params.dimMix ?? 46);
            const activePhase = liveLevel > 0.01 ? phase : 0;
            return (
              <div className="space-y-1">
                <div className="space-y-0.5">
                  <svg viewBox="0 0 220 30" className="w-full h-[28px] rounded bg-[#0e1210] border border-[#232d27]">
                    {[0, 1, 2, 3].map((r) => {
                      const pts: string[] = [];
                      const phaseOffset = r * (0.25 + (hyperDetune / 100) * 0.9);
                      for (let i = 0; i <= 28; i++) {
                        const x = (i / 28) * 220;
                        const y = 15 + Math.sin(i * 0.36 + activePhase * hyperRate + phaseOffset) * (3 + (hyperDetune / 100) * 9);
                        pts.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
                      }
                      return <path key={r} d={pts.join(' ')} fill="none" stroke={['#57d99f', '#9be28f', '#4ea881', '#c0a9cc'][r]} strokeWidth="1.4" strokeOpacity={0.35 + (hyperMix / 100) * 0.65} />;
                    })}
                  </svg>
                  <svg viewBox="0 0 220 24" className="w-full h-[24px] rounded bg-[#0e1210] border border-[#232d27]">
                    <line x1="110" y1="0" x2="110" y2="24" stroke="#1f2923" strokeWidth="1" />
                    {[0, 1, 2, 3].map((idx) => {
                      const offset = (12 + idx * 20) * (0.35 + (dimSize / 100) * 0.75);
                      const x = idx % 2 === 0 ? 110 - offset : 110 + offset;
                      const h = 6 + (dimMix / 100) * 14;
                      return <rect key={idx} x={x} y={22 - h} width="3" height={h} fill="#57d99f" rx="1" />;
                    })}
                  </svg>
                </div>
                <div className="flex items-center justify-between">
                  <RotaryKnob compact label="RATE" value={hyperRate} min={0.1} max={8} step={0.1} defaultValue={1.8} size={20} color="#4ea881" formatValue={(v) => `${v.toFixed(1)}`} onChange={(v) => onUpdateCard(updateMasterFxParam(card, 'hyperRate', v))} />
                  <RotaryKnob compact label="DETUNE" value={hyperDetune} min={0} max={100} step={1} defaultValue={42} size={20} color="#57d99f" formatValue={(v) => `${Math.round(v)}%`} onChange={(v) => onUpdateCard(updateMasterFxParam(card, 'hyperDetune', Math.round(v)))} />
                  <RotaryKnob compact label="HYP" value={hyperMix} min={0} max={100} step={1} defaultValue={58} size={20} color="#9be28f" formatValue={(v) => `${Math.round(v)}%`} onChange={(v) => onUpdateCard(updateMasterFxParam(card, 'hyperMix', Math.round(v)))} />
                  <RotaryKnob compact label="SIZE" value={dimSize} min={0} max={100} step={1} defaultValue={38} size={20} color="#c0a9cc" formatValue={(v) => `${Math.round(v)}%`} onChange={(v) => onUpdateCard(updateMasterFxParam(card, 'dimSize', Math.round(v)))} />
                  <RotaryKnob compact label="DIM" value={dimMix} min={0} max={100} step={1} defaultValue={46} size={20} color="#d4a359" formatValue={(v) => `${Math.round(v)}%`} onChange={(v) => onUpdateCard(updateMasterFxParam(card, 'dimMix', Math.round(v)))} />
                </div>
              </div>
            );
          })()}

          {/* C.4 STEREO CHORUS / PHASER */}
          {card.effectId === 'chorus_phaser' && (() => {
            const mode = String(params.mode ?? 'Chorus');
            const rate = Number(params.rate ?? 1.4);
            const depth = Number(params.depth ?? 64);
            const feedback = Number(params.feedback ?? 35);
            const stages = Number(params.stages ?? 4);
            const activePhase = liveLevel > 0.01 ? phase : 0;
            return (
              <div className="space-y-1">
                <div className="grid grid-cols-3 gap-1 text-[7.5px] font-mono">
                  {['Chorus', 'Phaser', 'Flanger'].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => onUpdateCard(updateMasterFxParam(card, 'mode', m))}
                      className={`py-[2px] rounded border cursor-pointer leading-tight ${
                        mode === m
                          ? 'bg-[#d4a359] text-stone-950 font-bold border-[#d4a359]'
                          : 'bg-[#0e1210] border-[#232d27] text-[#8e9e95]'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
                <svg viewBox="0 0 220 48" className="w-full h-[46px] rounded bg-[#0e1210] border border-[#232d27]">
                  {mode === 'Phaser' ? (
                    (() => {
                      const pts: string[] = [];
                      const sweep = liveLevel > 0.01 ? Math.sin(activePhase * rate) * (depth / 100) * 0.22 : ((depth - 50) / 100) * 0.14;
                      for (let i = 0; i <= 60; i++) {
                        const nx = i / 60;
                        let notch = 0;
                        for (let s = 1; s <= stages; s++) {
                          const pos = (s / (stages + 1)) + sweep;
                          notch += Math.exp(-Math.pow((nx - pos) * 18, 2));
                        }
                        const y = 12 + Math.min(30, notch * 22);
                        pts.push(`${i === 0 ? 'M' : 'L'} ${(nx * 220).toFixed(1)} ${y.toFixed(1)}`);
                      }
                      return <path d={pts.join(' ')} fill="none" stroke="#d4a359" strokeWidth="2" />;
                    })()
                  ) : (
                    [0, 1, 2].map((s) => {
                      const pts: string[] = [];
                      for (let i = 0; i <= 36; i++) {
                        const x = (i / 36) * 220;
                        const y = 24 + Math.sin(i * 0.35 + activePhase * rate + s * (0.4 + (feedback / 100) * 0.9)) * (4 + (depth / 100) * 14);
                        pts.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
                      }
                      return <path key={s} d={pts.join(' ')} fill="none" stroke={['#d4a359', '#57d99f', '#c0a9cc'][s]} strokeWidth="1.6" />;
                    })
                  )}
                </svg>
                <div className="flex items-center justify-between gap-1">
                  <RotaryKnob compact label="RATE" value={rate} min={0.1} max={10} step={0.1} defaultValue={1.4} size={20} color="#d4a359" formatValue={(v) => `${v.toFixed(1)}Hz`} onChange={(v) => onUpdateCard(updateMasterFxParam(card, 'rate', v))} />
                  <RotaryKnob compact label="DEPTH" value={depth} min={0} max={100} step={1} defaultValue={64} size={20} color="#57d99f" formatValue={(v) => `${Math.round(v)}%`} onChange={(v) => onUpdateCard(updateMasterFxParam(card, 'depth', Math.round(v)))} />
                  <RotaryKnob compact label="FDBK" value={feedback} min={0} max={90} step={1} defaultValue={35} size={20} color="#c0a9cc" formatValue={(v) => `${Math.round(v)}%`} onChange={(v) => onUpdateCard(updateMasterFxParam(card, 'feedback', Math.round(v)))} />
                  <div className="flex gap-0.5 text-[7.5px] font-mono">
                    {[2, 4, 8].map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => onUpdateCard(updateMasterFxParam(card, 'stages', st))}
                        className={`px-1.5 py-0.5 rounded border cursor-pointer ${
                          stages === st ? 'bg-[#d4a359]/25 border-[#d4a359] text-[#fde68a] font-bold' : 'bg-[#0e1210] border-[#232d27] text-[#7e8f86]'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            );
          })()}

          {/* C.5 STEREO IMAGER & GONIOMETER */}
          {card.effectId === 'stereo_imager' && (() => {
            const width = Number(params.width ?? 125);
            const bassMonoHz = Number(params.bassMonoHz ?? 115);
            return (
              <div className="flex items-center gap-2">
                <GoniometerCanvasVisualizer
                  widthPct={width}
                  phase={phase}
                  liveLevel={liveLevel}
                  enabled={card.enabled}
                />
                <div className="flex-1 flex flex-col gap-1.5">
                  <div className="flex justify-center">
                    <RotaryKnob compact label="WIDTH" value={width} min={0} max={200} step={1} defaultValue={125} size={26} color="#57d99f" formatValue={(v) => `${Math.round(v)}%`} onChange={(v) => onUpdateCard(updateMasterFxParam(card, 'width', Math.round(v)))} />
                  </div>
                  <label className="text-[7px] font-mono text-[#8e9e95]">
                    <div className="flex justify-between">
                      <span>BASS MONO</span>
                      <span className="text-[#57d99f] tabular-nums">{Math.round(bassMonoHz)}Hz</span>
                    </div>
                    <input
                      type="range"
                      min={20}
                      max={250}
                      step={5}
                      value={bassMonoHz}
                      onMouseDown={(e) => {
                        if (e.ctrlKey || e.metaKey) {
                          e.preventDefault();
                          onUpdateCard(updateMasterFxParam(card, 'bassMonoHz', 120));
                        }
                      }}
                      onDoubleClick={() => onUpdateCard(updateMasterFxParam(card, 'bassMonoHz', 120))}
                      onChange={(e) => onUpdateCard(updateMasterFxParam(card, 'bassMonoHz', parseInt(e.target.value, 10)))}
                      className="w-full h-1 accent-[#57d99f] cursor-pointer"
                      title="Double-click or Ctrl+Click to reset"
                    />
                  </label>
                </div>
              </div>
            );
          })()}

          {/* C.6 GRAILLON VOCAL SHIFTER (G2/G3/I2 · 12-Note Matrix · PTM · Doubler · Preamp) */}
          {card.effectId === 'graillon_vocal' && (() => {
            const engineMode = (String(params.engineMode ?? 'g3') as 'g2' | 'g3' | 'i2');
            const inertiaMs = Number(params.inertiaMs ?? 28);
            const snapAmount = Number(params.snapAmount ?? 75);
            const matrix = bitmaskToNoteMatrix(Number(params.noteMatrixMask ?? 4095));
            const pitchShiftSt = Number(params.pitchShiftSt ?? 0);
            const formantShiftSt = Number(params.formantShiftSt ?? 0);
            const preserveFormants = typeof params.preserveFormants === 'boolean' ? params.preserveFormants : true;
            const subOctaveMix = Number(params.subOctaveMix ?? 0);
            const subOctaveDepth = Number(params.subOctaveDepth ?? -12) === -24 ? -24 : -12;
            const ptmAmount = Number(params.ptmAmount ?? 0);
            const doublerMix = Number(params.doublerMix ?? 0);
            const chorusMix = Number(params.chorusMix ?? 0);
            const preampDrive = Number(params.preampDrive ?? 0);
            const fetOptoComp = Number(params.fetOptoComp ?? 0);
            const gateThresholdDb = Number(params.gateThresholdDb ?? -60);
            const lowCutHz = Number(params.lowCutHz ?? 20);
            const bitcrusherAmount = Number(params.bitcrusherAmount ?? 0);
            const noteNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
            const isSharp = (idx: number) => idx === 1 || idx === 3 || idx === 6 || idx === 8 || idx === 10;
            const engineMeta = GRAILLON_ENGINE_CHARACTERS[engineMode] || GRAILLON_ENGINE_CHARACTERS.g3;
            const liveCents = card.enabled && liveLevel > 0.01 ? Math.round(Math.sin(phase * 1.9) * (100 - snapAmount) * 0.45) : 0;

            return (
              <div className="space-y-1" data-testid="graillon-fx-card-body">
                {/* Top Strip: 3 Engines (G2 / G3 / I2) + Preserve Formants + Live Pitch/PTM Readout */}
                <div className="flex items-center justify-between gap-1 text-[7.5px] font-mono">
                  <div className="flex items-center gap-0.5 bg-[#0e1210] p-0.5 rounded border border-[#232d27]">
                    {(['g2', 'g3', 'i2'] as const).map((eng) => (
                      <button
                        key={eng}
                        type="button"
                        data-testid={`fx-graillon-engine-${eng}`}
                        onClick={() => onUpdateCard(updateMasterFxParam(card, 'engineMode', eng))}
                        className={`px-1.5 py-[1px] rounded uppercase font-bold cursor-pointer ${
                          engineMode === eng
                            ? 'bg-[#34d399] text-stone-950'
                            : 'text-[#84998e] hover:text-white'
                        }`}
                        title={GRAILLON_ENGINE_CHARACTERS[eng].description}
                      >
                        {eng}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    data-testid="fx-graillon-preserve-fmt"
                    onClick={() => onUpdateCard(updateMasterFxParam(card, 'preserveFormants', !preserveFormants))}
                    className={`px-1.5 py-[2px] rounded border cursor-pointer leading-tight ${
                      preserveFormants
                        ? 'bg-[#34d399]/18 border-[#34d399]/60 text-[#6ee7b7] font-bold'
                        : 'bg-[#0e1210] border-[#232d27] text-[#7e8f86]'
                    }`}
                    title="Preserve natural vocal throat resonance during pitch shifting"
                  >
                    Fmt Lock
                  </button>
                  <button
                    type="button"
                    data-testid="fx-graillon-sub-depth"
                    onClick={() => onUpdateCard(updateMasterFxParam(card, 'subOctaveDepth', subOctaveDepth === -12 ? -24 : -12))}
                    className="px-1.5 py-[2px] rounded border bg-[#0e1210] border-[#232d27] text-[#9be28f] cursor-pointer leading-tight tabular-nums"
                    title="Toggle Sub-Octave interval (-12 st or -24 st)"
                  >
                    Sub {subOctaveDepth}st
                  </button>
                  <span className="text-[7.5px] text-[#7e9287] tabular-nums truncate" title={engineMeta.label}>
                    {liveCents >= 0 ? `+${liveCents}¢` : `${liveCents}¢`} · {engineMeta.shortLabel}
                  </span>
                </div>

                {/* Interactive 12-Note Scale Snap Matrix */}
                <div className="grid grid-cols-12 gap-[2px] bg-[#0b100d] p-1 rounded border border-[#232d27]">
                  {noteNames.map((n, idx) => {
                    const active = matrix[idx];
                    const sharp = isSharp(idx);
                    return (
                      <button
                        key={n}
                        type="button"
                        data-testid={`fx-graillon-note-${idx}`}
                        onClick={() => {
                          const next = [...matrix];
                          next[idx] = !next[idx];
                          onUpdateCard(updateMasterFxParam(card, 'noteMatrixMask', noteMatrixToBitmask(next)));
                        }}
                        className={`h-[18px] rounded-[2px] text-[7px] font-mono font-bold transition-colors cursor-pointer ${
                          active
                            ? sharp
                              ? 'bg-[#059669] text-white border border-[#34d399]/70'
                              : 'bg-[#34d399] text-stone-950 border border-[#6ee7b7]'
                            : sharp
                            ? 'bg-[#090d0b] text-[#45564d] border border-[#1a221e]'
                            : 'bg-[#121815] text-[#5e7167] border border-[#222c26]'
                        }`}
                        title={`Toggle ${n} in 12-note pitch correction matrix`}
                      >
                        {n}
                      </button>
                    );
                  })}
                </div>

                {/* Two Compact Rows of Graillon 3 Vocal Knobs */}
                <div className="grid grid-cols-7 gap-1 pt-0.5">
                  <RotaryKnob compact label="Shift" value={pitchShiftSt} min={-12} max={12} step={1} defaultValue={0} size={18} color="#34d399" formatValue={(v) => `${v > 0 ? `+${v}` : v}st`} onChange={(v) => onUpdateCard(updateMasterFxParam(card, 'pitchShiftSt', Math.round(v)))} />
                  <RotaryKnob compact label="Fmt" value={formantShiftSt} min={-12} max={12} step={0.5} defaultValue={0} size={18} color="#57d99f" formatValue={(v) => `${v > 0 ? `+${v.toFixed(1)}` : v.toFixed(1)}`} onChange={(v) => onUpdateCard(updateMasterFxParam(card, 'formantShiftSt', Number(v.toFixed(1))))} />
                  <RotaryKnob compact label="Snap" value={snapAmount} min={0} max={100} step={1} defaultValue={75} size={18} color="#6ee7b7" formatValue={(v) => `${Math.round(v)}%`} onChange={(v) => onUpdateCard(updateMasterFxParam(card, 'snapAmount', Math.round(v)))} />
                  <RotaryKnob compact label="Inertia" value={inertiaMs} min={0} max={150} step={1} defaultValue={28} size={18} color="#9be28f" formatValue={(v) => `${Math.round(v)}ms`} onChange={(v) => onUpdateCard(updateMasterFxParam(card, 'inertiaMs', Math.round(v)))} />
                  <RotaryKnob compact label="Sub" value={subOctaveMix} min={0} max={100} step={1} defaultValue={0} size={18} color="#c0a9cc" formatValue={(v) => `${Math.round(v)}%`} onChange={(v) => onUpdateCard(updateMasterFxParam(card, 'subOctaveMix', Math.round(v)))} />
                  <RotaryKnob compact label="PTM" value={ptmAmount} min={0} max={100} step={1} defaultValue={0} size={18} color="#f59e0b" formatValue={(v) => `${Math.round(v)}%`} onChange={(v) => onUpdateCard(updateMasterFxParam(card, 'ptmAmount', Math.round(v)))} />
                  <RotaryKnob compact label="Crush" value={bitcrusherAmount} min={0} max={100} step={1} defaultValue={0} size={18} color="#e5989b" formatValue={(v) => `${Math.round(v)}%`} onChange={(v) => onUpdateCard(updateMasterFxParam(card, 'bitcrusherAmount', Math.round(v)))} />
                </div>
                <div className="grid grid-cols-6 gap-1">
                  <RotaryKnob compact label="Doubler" value={doublerMix} min={0} max={100} step={1} defaultValue={0} size={18} color="#38bdf8" formatValue={(v) => `${Math.round(v)}%`} onChange={(v) => onUpdateCard(updateMasterFxParam(card, 'doublerMix', Math.round(v)))} />
                  <RotaryKnob compact label="Chorus" value={chorusMix} min={0} max={100} step={1} defaultValue={0} size={18} color="#818cf8" formatValue={(v) => `${Math.round(v)}%`} onChange={(v) => onUpdateCard(updateMasterFxParam(card, 'chorusMix', Math.round(v)))} />
                  <RotaryKnob compact label="Preamp" value={preampDrive} min={0} max={100} step={1} defaultValue={0} size={18} color="#f59e0b" formatValue={(v) => `${Math.round(v)}%`} onChange={(v) => onUpdateCard(updateMasterFxParam(card, 'preampDrive', Math.round(v)))} />
                  <RotaryKnob compact label="FET/Opto" value={fetOptoComp} min={0} max={100} step={1} defaultValue={0} size={18} color="#d4a359" formatValue={(v) => `${Math.round(v)}%`} onChange={(v) => onUpdateCard(updateMasterFxParam(card, 'fetOptoComp', Math.round(v)))} />
                  <RotaryKnob compact label="Gate" value={gateThresholdDb} min={-60} max={0} step={1} defaultValue={-60} size={18} color="#94a3b8" formatValue={(v) => `${Math.round(v)}dB`} onChange={(v) => onUpdateCard(updateMasterFxParam(card, 'gateThresholdDb', Math.round(v)))} />
                  <RotaryKnob compact label="LowCut" value={lowCutHz} min={20} max={300} step={5} defaultValue={20} size={18} color="#57d99f" formatValue={(v) => `${Math.round(v)}Hz`} onChange={(v) => onUpdateCard(updateMasterFxParam(card, 'lowCutHz', Math.round(v)))} />
                </div>
              </div>
            );
          })()}

          {/* Standardized Bottom Footer: A/B Compare + Global Dry/Wet Mix (AbleComp Pro renders its own integrated A/B + Mix deck) */}
          {card.effectId !== 'dynamic_compressor' && (
            <div className="pt-0.5 border-t border-[#232d27] flex items-center justify-between gap-2 shrink-0">
              <button
                type="button"
                data-testid={`fx-ab-btn-${card.effectId}`}
                onClick={() => onUpdateCard(toggleMasterFxAbSlot(card))}
                className={`px-1.5 py-[2px] rounded text-[8px] font-mono font-bold border cursor-pointer transition-colors leading-tight ${
                  card.activeSlot === 'A'
                    ? 'bg-[#57d99f]/15 border-[#57d99f] text-[#57d99f]'
                    : 'bg-[#f59e0b]/15 border-[#f59e0b] text-[#fde68a]'
                }`}
                title="Toggle between independent A and B parameter states"
              >
                A/B · {card.activeSlot}
              </button>

              <div className="flex items-center gap-1.5">
                <span className="text-[7.5px] font-mono text-[#7e8f86] font-bold">MIX</span>
                <RotaryKnob
                  label="MIX"
                  value={card.mix}
                  min={0}
                  max={100}
                  step={1}
                  defaultValue={def.defaultMix}
                  size={20}
                  hideUnderText
                  color={def.accentColor}
                  formatValue={(v) => `${Math.round(v)}%`}
                  testId={`fx-mix-knob-${card.effectId}`}
                  onChange={(v) => onUpdateCard({ ...card, mix: Math.round(v) })}
                />
                <span
                  data-testid={`fx-mix-value-${card.effectId}`}
                  className="text-[8.5px] font-mono font-bold tabular-nums w-8 text-right"
                  style={{ color: def.accentColor }}
                >
                  {Math.round(card.mix)}%
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Parallel Split / Macro Rack Component
// ---------------------------------------------------------------------------
const MasterFxMacroRackView: React.FC<{
  rack: MasterFxRackGroup;
  phase: number;
  liveLevel: number;
  focusedInstanceId?: string | null;
  onUpdateRack: (next: MasterFxRackGroup) => void;
  onUngroup: () => void;
  onDragStartRack: (e: React.DragEvent) => void;
  onOpenAbleEqPro?: (card: MasterFxCardNode) => void;
  onOpenAbleCompPro?: (card: MasterFxCardNode) => void;
}> = ({ rack, phase, liveLevel, focusedInstanceId, onUpdateRack, onUngroup, onDragStartRack, onOpenAbleEqPro, onOpenAbleCompPro }) => {
  const [mapMenuMacro, setMapMenuMacro] = useState<MasterFxMacroKnob['id'] | null>(null);

  return (
    <div
      data-testid="fx-macro-rack"
      className="shrink-0 rounded-[16px] liquid-glass-card border border-[var(--daw-accent)]/45 flex overflow-hidden"
      style={{
        boxShadow:
          'inset 0 1px 0 rgba(255,255,255,0.22), inset 1px 0 0 rgba(255,255,255,0.08), inset -1px 0 0 rgba(255,255,255,0.05), inset 0 -2px 0 rgba(0,0,0,0.45), 0 12px 28px rgba(0,0,0,0.44)',
      }}
    >
      {/* Left 4-Macro + Parallel Wet Mixer Panel */}
      <div className="w-[186px] shrink-0 bg-white/[0.03] border-r border-white/[0.08] p-2 flex flex-col justify-between">
        <div
          draggable
          onDragStart={onDragStartRack}
          className="flex items-center justify-between gap-1 pb-0.5 border-b border-[#232d27] cursor-grab"
        >
          <div className="flex items-center gap-1 min-w-0">
            <button
              type="button"
              onClick={() => onUpdateRack({ ...rack, enabled: !rack.enabled })}
              className={`w-3.5 h-3.5 rounded-full border flex items-center justify-center cursor-pointer ${
                rack.enabled ? 'bg-[#57d99f]/20 border-[#57d99f] text-[#57d99f]' : 'bg-[#101412] border-[#2d3832] text-[#58675f]'
              }`}
            >
              <Power className="w-2 h-2" />
            </button>
            <Layers className="w-3 h-3 text-[#57d99f] shrink-0" />
            <span className="text-[8.5px] font-mono font-bold text-[#e8dfd8] truncate">{rack.name}</span>
          </div>
          <button
            type="button"
            data-testid="fx-rack-ungroup-btn"
            onClick={onUngroup}
            className="px-1.5 py-[1px] rounded bg-[#1b221e] hover:bg-[#26322b] text-[7.5px] font-mono text-[#9eb2a7] cursor-pointer"
            title="Ungroup Macro Rack back into flat signal chain"
          >
            Ungroup
          </button>
        </div>

        {/* 4 Macro Knobs */}
        <div className="grid grid-cols-2 gap-1 py-0.5">
          {rack.macros.map((m) => (
            <div key={m.id} className="flex flex-col items-center bg-[#161b18] border border-[#242e28] rounded px-1 py-[2px] relative">
              <div className="flex items-center gap-1">
                <RotaryKnob
                  label={m.label}
                  value={m.value}
                  min={0}
                  max={100}
                  step={1}
                  defaultValue={50}
                  size={20}
                  hideUnderText
                  color="#57d99f"
                  formatValue={(v) => `${Math.round(v)}%`}
                  testId={`fx-rack-${m.id}`}
                  onChange={(v) => onUpdateRack(applyMacroKnobValue(rack, m.id, v))}
                />
                <div className="flex flex-col text-[7px] font-mono leading-tight">
                  <span className="text-[#8e9e95] font-bold">{m.label}</span>
                  <span className="text-[#57d99f] tabular-nums">{Math.round(m.value)}%</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMapMenuMacro(mapMenuMacro === m.id ? null : m.id)}
                className="text-[6.5px] font-mono text-[#7c9487] hover:text-[#57d99f] leading-none mt-[1px] cursor-pointer"
              >
                {m.mappings.length} map{m.mappings.length === 1 ? '' : 's'}
              </button>
              {mapMenuMacro === m.id && (
                <div className="absolute left-0 top-full mt-1 w-44 liquid-glass-popover rounded shadow-xl p-1.5 z-50 text-[8px] font-mono space-y-1">
                  <div className="text-[#a5b5ad] font-bold">Bind to Child Param:</div>
                  {rack.children.map((ch) => {
                    const chDef = getMasterFxCatalogItem(ch.effectId);
                    return chDef.numericParams.slice(0, 2).map((pm) => {
                      const active = m.mappings.some(
                        (mp) => mp.cardInstanceId === ch.instanceId && mp.paramKey === pm.key
                      );
                      return (
                        <button
                          key={`${ch.instanceId}_${pm.key}`}
                          type="button"
                          onClick={() => {
                            const nextMappings = active
                              ? m.mappings.filter((mp) => !(mp.cardInstanceId === ch.instanceId && mp.paramKey === pm.key))
                              : [...m.mappings, { cardInstanceId: ch.instanceId, paramKey: pm.key, amount: 1 }];
                            const nextMacros = rack.macros.map((km) =>
                              km.id === m.id ? { ...km, mappings: nextMappings } : km
                            ) as MasterFxRackGroup['macros'];
                            onUpdateRack({ ...rack, macros: nextMacros });
                          }}
                          className={`w-full text-left px-1 py-0.5 rounded flex justify-between cursor-pointer ${
                            active ? 'bg-[#57d99f]/20 text-[#57d99f]' : 'hover:bg-[#1a221d] text-[#a5b5ad]'
                          }`}
                        >
                          <span className="truncate">{chDef.shortName} · {pm.label}</span>
                          <span>{active ? 'ON' : '+'}</span>
                        </button>
                      );
                    });
                  })}
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Dry / Parallel Wet Chain Mixer */}
        <label className="text-[7px] font-mono text-[#8e9e95] space-y-0.5 pt-0.5 border-t border-[#232d27] leading-none">
          <div className="flex justify-between">
            <span>PARALLEL WET MIX</span>
            <span className="text-[#57d99f] font-bold tabular-nums">{Math.round(rack.parallelMix)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={rack.parallelMix}
            onMouseDown={(e) => {
              if (e.ctrlKey || e.metaKey) {
                e.preventDefault();
                onUpdateRack({ ...rack, parallelMix: 100 });
              }
            }}
            onDoubleClick={() => onUpdateRack({ ...rack, parallelMix: 100 })}
            onChange={(e) => onUpdateRack({ ...rack, parallelMix: parseInt(e.target.value, 10) })}
            className="w-full h-1 accent-[#57d99f] cursor-pointer"
            title="Double-click or Ctrl+Click to reset"
          />
        </label>
      </div>

      {/* Grouped Child Cards with generous spacing */}
      <div className="flex items-stretch gap-3 p-2.5 bg-transparent">
        {rack.children.map((ch, idx) => (
          <MasterFxCard
            key={ch.instanceId}
            card={ch}
            phase={phase}
            liveLevel={rack.enabled ? liveLevel : 0}
            isSelectedForGroup={false}
            isFocused={focusedInstanceId === ch.instanceId}
            inRack
            onToggleSelectForGroup={() => {}}
            onUpdateCard={(nextCh) => {
              const nextChildren = rack.children.map((c, ci) => (ci === idx ? nextCh : c));
              onUpdateRack({ ...rack, children: nextChildren });
            }}
            onRemoveCard={() => {
              const remaining = rack.children.filter((_, ci) => ci !== idx);
              if (remaining.length === 0) onUngroup();
              else onUpdateRack({ ...rack, children: remaining });
            }}
            onOpenAbleEqPro={onOpenAbleEqPro}
            onOpenAbleCompPro={onOpenAbleCompPro}
          />
        ))}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Main Unified Horizontal Device Strip
// ---------------------------------------------------------------------------
export const MasterFxDeviceStrip: React.FC<MasterFxDeviceStripProps> = ({
  chain,
  onChangeChain,
  contextLabel = 'Track FX Chain',
  accentColor = '#57d99f',
  compactHeader = false,
  isPlaying = false,
  signalLevel = 0,
  focusedInstanceId = null,
  onOpenAbleEqPro,
  onOpenAbleCompPro,
}) => {
  const [phase, setPhase] = useState(0);
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dropSlotIndex, setDropSlotIndex] = useState<number | null>(null);
  const [quickAddEffectId, setQuickAddEffectId] = useState<MasterFxId | ''>('');
  const [floatingCardIds, setFloatingCardIds] = useState<string[]>([]);
  const [floatingPositions, setFloatingPositions] = useState<Record<string, { x: number; y: number }>>({});
  const [draggingFloat, setDraggingFloat] = useState<{
    instanceId: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!draggingFloat) return;
    const onMove = (e: MouseEvent) => {
      const dx = e.clientX - draggingFloat.startX;
      const dy = e.clientY - draggingFloat.startY;
      setFloatingPositions((prev) => ({
        ...prev,
        [draggingFloat.instanceId]: {
          x: Math.max(12, Math.min(window.innerWidth - 180, draggingFloat.origX + dx)),
          y: Math.max(12, Math.min(window.innerHeight - 100, draggingFloat.origY + dy)),
        },
      }));
    };
    const onUp = () => setDraggingFloat(null);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [draggingFloat]);

  const toggleFloatCard = (instanceId: string) => {
    setFloatingCardIds((prev) => {
      if (prev.includes(instanceId)) {
        return prev.filter((id) => id !== instanceId);
      }
      setFloatingPositions((pos) => {
        if (pos[instanceId]) return pos;
        const offset = (prev.length % 5) * 28;
        return {
          ...pos,
          [instanceId]: {
            x: Math.max(40, Math.round(window.innerWidth * 0.24) + offset),
            y: Math.max(60, Math.round(window.innerHeight * 0.22) + offset),
          },
        };
      });
      return [...prev, instanceId];
    });
  };

  // Real playback-only animation loop (idle & quiet when stopped)
  useEffect(() => {
    if (!isPlaying || chain.length === 0) {
      setPhase(0);
      return;
    }
    let rafId = 0;
    const startMs = performance.now();
    const tick = (now: number) => {
      setPhase(((now - startMs) / 1000) * 3.2);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, chain.length]);

  // Scroll focused effect card cleanly into view when clicked from Selected Track
  useEffect(() => {
    if (!focusedInstanceId || !scrollAreaRef.current) return;
    const target = scrollAreaRef.current.querySelector(
      `[data-instance-id="${focusedInstanceId}"]`
    ) as HTMLElement | null;
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [focusedInstanceId, chain.length]);

  const liveLevel = isPlaying ? Math.max(0.18, Math.min(1, signalLevel || 0.45)) : 0;

  const handleAddEffect = (effectId: MasterFxId, atIndex?: number) => {
    const newCard = createMasterFxCard(effectId);
    if (typeof atIndex === 'number') {
      const next = [...chain];
      next.splice(Math.max(0, Math.min(next.length, atIndex)), 0, newCard);
      onChangeChain(next);
    } else {
      onChangeChain([...chain, newCard]);
    }
  };

  const handleDropAtSlot = (e: React.DragEvent, targetSlot: number) => {
    e.preventDefault();
    e.stopPropagation();

    const reorderIdxStr = e.dataTransfer.getData('application/x-masterfx-index');
    if (reorderIdxStr !== '') {
      const fromIdx = parseInt(reorderIdxStr, 10);
      if (!Number.isNaN(fromIdx)) {
        onChangeChain(reorderChainNodes(chain, fromIdx, targetSlot));
      }
      setDragIndex(null);
      setDropSlotIndex(null);
      return;
    }

    const jsonStr = e.dataTransfer.getData('application/json');
    if (jsonStr) {
      try {
        const parsed = JSON.parse(jsonStr);
        if (parsed?.dragKind === 'masterFx' && parsed.effectId) {
          handleAddEffect(parsed.effectId as MasterFxId, targetSlot);
        }
      } catch {
        // ignore invalid payload
      }
    }

    setDragIndex(null);
    setDropSlotIndex(null);
  };

  const rootCards = chain.filter((n): n is MasterFxCardNode => n.kind === 'effect');
  const canGroupSelected = selectedGroupIds.filter((id) => rootCards.some((c) => c.instanceId === id)).length >= 2;
  const canAutoGroup = !canGroupSelected && rootCards.length >= 2;

  return (
    <div
      data-testid="master-fx-device-strip"
      className="flex flex-col flex-1 min-h-0 liquid-glass-fx-rack text-[#e8dfd8] select-none overflow-hidden"
    >
      {/* Top Signal Flow & Add Toolbar */}
      <div
        className={`px-3 ${
          compactHeader ? 'py-1' : 'py-1.5'
        } bg-white/[0.04] border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2 shrink-0`}
      >
        <div className="flex items-center gap-2 text-[10px] font-mono">
          <span
            className="w-2 h-2 rounded-full inline-block"
            style={{ backgroundColor: accentColor }}
          />
          <span className="font-bold text-[#e8dfd8]">{contextLabel}</span>
          <span className="px-1.5 py-0.5 rounded bg-[#0e1210] border border-[#242e28] text-[8.5px] text-[#8e9e95]">
            {chain.length} {chain.length === 1 ? 'Module' : 'Modules'} · Drag cards to reorder signal flow
          </span>
        </div>

        <div className="flex items-center gap-1.5 text-[9.5px] font-mono">
          {/* Quick Add Effect Picker */}
          <div className="flex items-center gap-1 bg-[#0e1210] border border-[#26322b] rounded px-1.5 py-0.5">
            <Plus className="w-3 h-3 text-[#57d99f]" />
            <select
              aria-label="Add FX Effect"
              data-testid="fx-strip-add-select"
              value={quickAddEffectId}
              onChange={(e) => {
                const val = e.target.value as MasterFxId | '';
                if (val) {
                  handleAddEffect(val);
                  setQuickAddEffectId('');
                }
              }}
              className="bg-transparent text-[#e6ece9] focus:outline-none cursor-pointer"
            >
              <option value="" className="bg-[#141816]">+ Insert Core FX...</option>
              {MASTER_FX_CATALOG.map((fx) => (
                <option key={fx.id} value={fx.id} className="bg-[#141816]">
                  {fx.name} ({fx.category})
                </option>
              ))}
            </select>
          </div>

          {/* Parallel Split / Macro Rack Grouping */}
          {(canGroupSelected || canAutoGroup) && (
            <button
              type="button"
              data-testid="fx-group-rack-btn"
              onClick={() => {
                const idsToGroup = canGroupSelected
                  ? selectedGroupIds
                  : rootCards.slice(0, 2).map((c) => c.instanceId);
                onChangeChain(groupEffectsIntoMacroRack(chain, idsToGroup));
                setSelectedGroupIds([]);
              }}
              className="px-2 py-0.5 rounded bg-[#18251e] hover:bg-[#1f3228] border border-[#57d99f]/50 text-[#57d99f] font-bold flex items-center gap-1 cursor-pointer transition-colors"
              title="Group 2+ effects into a Parallel Split / Macro Rack with 4 Macro Knobs"
            >
              <Layers className="w-3 h-3" />
              <span>{canGroupSelected ? 'Group Selected Rack' : 'Group Macro Rack'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Horizontal Scrollable Signal Flow Strip */}
      <div
        ref={scrollAreaRef}
        data-testid="fx-strip-scroll-area"
        className="flex-1 min-h-0 overflow-x-auto overflow-y-auto px-4 py-3 flex items-stretch gap-1.5 scrollbar-thin scrollbar-thumb-[#2c3831]"
        onDragOver={(e) => {
          e.preventDefault();
          if (dropSlotIndex === null) setDropSlotIndex(chain.length);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) {
            setDropSlotIndex(null);
          }
        }}
        onDrop={(e) => handleDropAtSlot(e, dropSlotIndex ?? chain.length)}
      >
        {chain.length === 0 ? (
          <div className="flex-1 min-w-[420px] rounded-[12px] border border-dashed border-white/[0.12] bg-white/[0.025] flex flex-col items-center justify-center gap-2 p-4 text-center">
            <div className="text-xs font-mono font-bold text-[#a5b5ad]">
              Empty Device Strip — Drag effects from &ldquo;FX Effects&rdquo; onto any clip, track, or insert below
            </div>
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {(['parametric_eq', 'dynamic_compressor', 'multiband_dynamics', 'algorithmic_reverb'] as MasterFxId[]).map(
                (id) => {
                  const item = getMasterFxCatalogItem(id);
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => handleAddEffect(id)}
                      className="px-2 py-1 rounded bg-[#191f1c] hover:bg-[#222c26] border border-[#2a3730] text-[9.5px] font-mono text-[#e6ece9] cursor-pointer transition-colors"
                    >
                      + {item.name}
                    </button>
                  );
                }
              )}
            </div>
          </div>
        ) : (
          <>
            {chain.map((node, index) => (
              <React.Fragment key={node.instanceId}>
                {/* Insertion Drop Zone Before Each Card */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setDropSlotIndex(index);
                  }}
                  onDrop={(e) => handleDropAtSlot(e, index)}
                  className="w-3.5 shrink-0 flex items-stretch justify-center relative"
                >
                  {dropSlotIndex === index && (
                    <div
                      data-testid="fx-drop-indicator"
                      className="w-[3px] rounded-full bg-[#57d99f]"
                    />
                  )}
                </div>

                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const rect = e.currentTarget.getBoundingClientRect();
                    const target = e.clientX < rect.left + rect.width / 2 ? index : index + 1;
                    setDropSlotIndex(target);
                  }}
                  onDrop={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const target = e.clientX < rect.left + rect.width / 2 ? index : index + 1;
                    handleDropAtSlot(e, target);
                  }}
                  className={`flex items-stretch ${dragIndex === index ? 'opacity-50' : ''}`}
                >
                  {node.kind === 'rack' ? (
                    <MasterFxMacroRackView
                      rack={node}
                      phase={phase}
                      liveLevel={liveLevel}
                      focusedInstanceId={focusedInstanceId}
                      onOpenAbleEqPro={onOpenAbleEqPro}
                      onOpenAbleCompPro={onOpenAbleCompPro}
                      onUpdateRack={(nextRack) =>
                        onChangeChain(chain.map((n, ni) => (ni === index ? nextRack : n)))
                      }
                      onUngroup={() => onChangeChain(ungroupMacroRack(chain, node.instanceId))}
                      onDragStartRack={(e) => {
                        setDragIndex(index);
                        e.dataTransfer.setData('application/x-masterfx-index', String(index));
                        e.dataTransfer.effectAllowed = 'move';
                      }}
                    />
                  ) : (
                    <MasterFxCard
                      card={node}
                      phase={phase}
                      liveLevel={liveLevel}
                      isSelectedForGroup={selectedGroupIds.includes(node.instanceId)}
                      isFocused={focusedInstanceId === node.instanceId}
                      isFloating={floatingCardIds.includes(node.instanceId)}
                      onToggleFloat={() => toggleFloatCard(node.instanceId)}
                      onToggleSelectForGroup={() =>
                        setSelectedGroupIds((prev) =>
                          prev.includes(node.instanceId)
                            ? prev.filter((id) => id !== node.instanceId)
                            : [...prev, node.instanceId]
                        )
                      }
                      onUpdateCard={(nextCard) =>
                        onChangeChain(chain.map((n, ni) => (ni === index ? nextCard : n)))
                      }
                      onRemoveCard={() => {
                        setFloatingCardIds((prev) => prev.filter((id) => id !== node.instanceId));
                        onChangeChain(chain.filter((_, ni) => ni !== index));
                      }}
                      onDragStartCard={(e) => {
                        setDragIndex(index);
                        e.dataTransfer.setData('application/x-masterfx-index', String(index));
                        e.dataTransfer.effectAllowed = 'move';
                      }}
                      onOpenAbleEqPro={onOpenAbleEqPro}
                      onOpenAbleCompPro={onOpenAbleCompPro}
                    />
                  )}
                </div>
              </React.Fragment>
            ))}

            {/* Trailing Insertion Drop Zone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setDropSlotIndex(chain.length);
              }}
              onDrop={(e) => handleDropAtSlot(e, chain.length)}
              className="w-6 shrink-0 flex items-stretch justify-center"
            >
              {dropSlotIndex === chain.length && (
                <div
                  data-testid="fx-drop-indicator"
                  className="w-[3px] rounded-full bg-[#57d99f]"
                />
              )}
            </div>
          </>
        )}
      </div>

      {/* Floating Pop-Out FX Plugin Windows */}
      {typeof document !== 'undefined' &&
        floatingCardIds.map((fid, zIdx) => {
          const cardIdx = chain.findIndex((n) => n.kind === 'effect' && n.instanceId === fid);
          if (cardIdx < 0) return null;
          const cardNode = chain[cardIdx] as MasterFxCardNode;
          const def = getMasterFxCatalogItem(cardNode.effectId);
          const pos = floatingPositions[fid] ?? { x: 180 + zIdx * 24, y: 120 + zIdx * 24 };
          return createPortal(
            <div
              key={`float-${fid}`}
              data-testid={`floating-fx-window-${cardNode.effectId}`}
              className="fixed rounded-[14px] liquid-glass-popover border border-white/[0.14] overflow-hidden select-none shadow-[0_20px_54px_rgba(0,0,0,0.48)]"
              style={{
                left: `${pos.x}px`,
                top: `${pos.y}px`,
                zIndex: 85 + zIdx,
              }}
            >
              <div
                onMouseDown={(e) => {
                  e.preventDefault();
                  setDraggingFloat({
                    instanceId: fid,
                    startX: e.clientX,
                    startY: e.clientY,
                    origX: pos.x,
                    origY: pos.y,
                  });
                }}
                className="h-6 px-2.5 bg-white/[0.05] border-b border-white/[0.08] flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing text-[9px] font-mono text-[var(--daw-text)]"
              >
                <span className="font-bold truncate">
                  {def.name} · Floating Plugin
                </span>
                <button
                  type="button"
                  onMouseDown={(e) => e.stopPropagation()}
                  onClick={() => toggleFloatCard(fid)}
                  className="px-1.5 py-[1px] rounded-[4px] bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-[8px] cursor-pointer"
                >
                  Dock
                </button>
              </div>
              <div className="p-2">
                <MasterFxCard
                  card={{ ...cardNode, collapsed: false }}
                  phase={phase}
                  liveLevel={liveLevel}
                  isSelectedForGroup={false}
                  isFocused
                  isFloating
                  onToggleFloat={() => toggleFloatCard(fid)}
                  onToggleSelectForGroup={() => {}}
                  onUpdateCard={(nextCard) =>
                    onChangeChain(chain.map((n, ni) => (ni === cardIdx ? nextCard : n)))
                  }
                  onRemoveCard={() => {
                    setFloatingCardIds((prev) => prev.filter((id) => id !== fid));
                    onChangeChain(chain.filter((_, ni) => ni !== cardIdx));
                  }}
                  onOpenAbleEqPro={onOpenAbleEqPro}
                  onOpenAbleCompPro={onOpenAbleCompPro}
                />
              </div>
            </div>,
            document.body
          );
        })}
    </div>
  );
};
