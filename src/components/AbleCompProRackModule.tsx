import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Activity,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Headphones,
  Maximize2,
  Minimize2,
  RotateCcw,
  Search,
  Sliders,
  Zap,
} from 'lucide-react';
import type {
  AbleCompBayPane,
  AbleCompOversampling,
  AbleCompPreset,
  AbleCompProState,
  AbleCompSignalSource,
  AbleCompStereoMode,
  AbleCompStyle,
} from '../types/ableCompPro';
import {
  ABLE_COMP_PRESETS,
  ABLE_COMP_PRESET_CATEGORIES,
  ABLE_COMP_SIGNAL_SOURCES,
  ABLE_COMP_STYLES,
  computeAutoGainCompensationDb,
  createDefaultAbleCompProState,
  evaluateAbleCompTransfer,
  getAbleCompStyleMeta,
  sampleSimulatedSignalFrame,
} from '../utils/ableCompProPresets';
import { hexToRgba, useAbleCompDawTheme } from '../utils/ableCompTheme';
import { AbleCompRotaryKnob } from './AbleCompRotaryKnob';

interface AbleCompProRackModuleProps {
  state: AbleCompProState;
  activeSlot: 'A' | 'B';
  enabled: boolean;
  liveLevel?: number;
  isPlaying?: boolean;
  onChangeState: (next: AbleCompProState) => void;
  onToggleAbSlot: () => void;
  onCopyAToB: () => void;
}

function dbToNorm60(db: number): number {
  return Math.max(0, Math.min(1, (db + 60) / 60));
}

function norm60ToDb(n: number): number {
  return -60 + Math.max(0, Math.min(1, n)) * 60;
}

function formatHzCompact(hz: number): string {
  if (hz >= 1000) {
    return `${(hz / 1000).toFixed(hz >= 10000 ? 1 : 2)}k`;
  }
  return `${Math.round(hz)}`;
}

function hzToLogNorm(hz: number, minHz: number = 20, maxHz: number = 20000): number {
  const c = Math.max(minHz, Math.min(maxHz, hz));
  return Math.log(c / minHz) / Math.log(maxHz / minHz);
}

function logNormToHz(norm: number, minHz: number = 20, maxHz: number = 20000): number {
  const n = Math.max(0, Math.min(1, norm));
  return minHz * Math.pow(maxHz / minHz, n);
}

interface TelemetrySample {
  inNorm: number;
  outNorm: number;
  grDb: number;
}

interface HardwareVuMeterProps {
  label: string;
  accentColor: string;
  bypassed: boolean;
  compact?: boolean;
  needleRef: React.RefObject<SVGLineElement | null>;
}

/**
 * 2D-Realistic Recessed Analog VU Meter (Pulsar VM-Comp + Forest Steel fusion)
 * Pivot centered at (60, 74) inside viewBox 0..120 x 0..64; needle rotated smoothly at 60 FPS via ref.
 */
const HardwareVuMeter: React.FC<HardwareVuMeterProps> = ({
  label,
  accentColor,
  bypassed,
  compact = false,
  needleRef,
}) => {
  const uid = React.useId().replace(/:/g, '');
  const marks = [
    { db: 20, text: '-20', major: true },
    { db: 15, text: '', major: false },
    { db: 10, text: '-10', major: true },
    { db: 7, text: '-7', major: true },
    { db: 5, text: '-5', major: true },
    { db: 3, text: '-3', major: true },
    { db: 1, text: '-1', major: false },
    { db: 0, text: '0', major: true },
  ];

  const px = 60;
  const py = 74;
  const r = 46;

  return (
    <div
      className={`relative rounded-[5px] overflow-hidden border border-black/75 shadow-[inset_0_2px_6px_rgba(0,0,0,0.85),0_1px_0_rgba(255,255,255,0.08)] bg-[#090c0f] ${
        compact ? 'w-[96px] h-[54px]' : 'w-[136px] h-[66px]'
      } shrink-0`}
    >
      <svg viewBox="0 0 120 64" className="w-full h-full block">
        <defs>
          <radialGradient id={`vu-glow-${uid}`} cx="50%" cy="88%" r="72%">
            <stop
              offset="0%"
              stopColor={bypassed ? 'rgba(90,100,110,0.18)' : hexToRgba(accentColor, 0.28)}
            />
            <stop
              offset="55%"
              stopColor={bypassed ? 'rgba(30,36,42,0.5)' : 'rgba(28, 34, 38, 0.85)'}
            />
            <stop offset="100%" stopColor="#090c0f" />
          </radialGradient>
          <linearGradient id={`vu-glass-${uid}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="rgba(255,255,255,0.13)" />
            <stop offset="42%" stopColor="rgba(255,255,255,0.02)" />
            <stop offset="100%" stopColor="rgba(255,255,255,0)" />
          </linearGradient>
        </defs>

        {/* Backlit Dial Face */}
        <rect x="2" y="2" width="116" height="60" rx="3" fill={`url(#vu-glow-${uid})`} />

        {/* Curved Scale Arc */}
        <path
          d="M 24 44 A 46 46 0 0 1 96 44"
          fill="none"
          stroke="rgba(226, 235, 230, 0.28)"
          strokeWidth="1"
        />

        {/* Calibrated Scale Ticks & Numerals */}
        {marks.map((m) => {
          // 0 dB on right (+38 deg), -20 dB on left (-38 deg)
          const frac = 1 - m.db / 20;
          const deg = -38 + frac * 76;
          const rad = ((deg - 90) * Math.PI) / 180;
          const x1 = px + (r - (m.major ? 4 : 2.5)) * Math.cos(rad);
          const y1 = py + (r - (m.major ? 4 : 2.5)) * Math.sin(rad);
          const x2 = px + (r + 2) * Math.cos(rad);
          const y2 = py + (r + 2) * Math.sin(rad);
          const lx = px + (r - 10) * Math.cos(rad);
          const ly = py + (r - 10) * Math.sin(rad);
          const isHot = m.db >= 10;
          return (
            <g key={m.db}>
              <line
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={isHot ? 'rgba(245, 158, 11, 0.8)' : 'rgba(226, 235, 230, 0.6)'}
                strokeWidth={m.major ? 1.15 : 0.75}
                strokeLinecap="round"
              />
              {m.text && (
                <text
                  x={lx}
                  y={ly + 1}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fill={isHot ? '#fbbf24' : 'rgba(226, 235, 230, 0.78)'}
                  fontSize="6.4"
                  fontWeight="600"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {m.text}
                </text>
              )}
            </g>
          );
        })}

        {/* Channel & Function Legend */}
        <text
          x="60"
          y="12"
          textAnchor="middle"
          fill="rgba(235, 242, 238, 0.85)"
          fontSize="6.8"
          fontWeight="700"
          letterSpacing="0.08em"
          fontFamily="JetBrains Mono, monospace"
        >
          {label}
        </text>
        <text
          x="60"
          y="48"
          textAnchor="middle"
          fill="rgba(203, 213, 208, 0.48)"
          fontSize="5.4"
          fontWeight="600"
          letterSpacing="0.08em"
          fontFamily="JetBrains Mono, monospace"
        >
          GAIN REDUCTION
        </text>

        {/* Ballistic Needle (rotated smoothly around 60,74 at 60 FPS) */}
        <line
          ref={needleRef}
          x1="60"
          y1="62"
          x2="60"
          y2="24"
          transform="rotate(38 60 74)"
          stroke={bypassed ? '#64748b' : '#f8fafc'}
          strokeWidth="1.45"
          strokeLinecap="round"
        />

        {/* Pivot Cap */}
        <path d="M 52 62 A 8 8 0 0 1 68 62 Z" fill="#171b20" stroke="rgba(255,255,255,0.12)" strokeWidth="0.6" />

        {/* Glass Specular Sheen */}
        <rect x="2" y="2" width="116" height="26" rx="2" fill={`url(#vu-glass-${uid})`} />
      </svg>
    </div>
  );
};

export const AbleCompProRackModule: React.FC<AbleCompProRackModuleProps> = ({
  state,
  activeSlot,
  enabled,
  onChangeState,
  onToggleAbSlot,
  onCopyAToB,
}) => {
  const dawTheme = useAbleCompDawTheme();
  const dawThemeRef = useRef(dawTheme);
  dawThemeRef.current = dawTheme;

  const effectiveState = useMemo<AbleCompProState>(
    () => ({
      ...state,
      bypassed: !enabled || state.bypassed,
    }),
    [state, enabled]
  );

  const stateRef = useRef(effectiveState);
  stateRef.current = effectiveState;
  const onChangeStateRef = useRef(onChangeState);
  onChangeStateRef.current = onChangeState;

  const mainCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const vuMonoNeedleRef = useRef<SVGLineElement | null>(null);
  const vuLeftNeedleRef = useRef<SVGLineElement | null>(null);
  const vuRightNeedleRef = useRef<SVGLineElement | null>(null);
  const presetMenuRef = useRef<HTMLDivElement | null>(null);
  const presetPortalRef = useRef<HTMLDivElement | null>(null);
  const scDrawerRef = useRef<HTMLDivElement | null>(null);

  const [presetMenuOpen, setPresetMenuOpen] = useState(false);
  const [presetMenuPos, setPresetMenuPos] = useState<{ top: number; left: number } | null>(null);
  const [presetSearch, setPresetSearch] = useState('');
  const [draggingTransferNode, setDraggingTransferNode] = useState<'threshold' | 'ratio' | null>(
    null
  );
  const [draggingCrossover, setDraggingCrossover] = useState<'lowMid' | 'midHigh' | null>(null);
  const [draggingScNode, setDraggingScNode] = useState<'hpf' | 'lpf' | null>(null);
  const [resizingWidth, setResizingWidth] = useState(false);
  const [resizingHeight, setResizingHeight] = useState(false);

  const rackMode = state.rackViewMode ?? 'compact';
  const isExpanded = rackMode === 'expanded';
  const bayPane: AbleCompBayPane = state.bayPane ?? 'split';

  const cardWidthPx = useMemo(() => {
    const raw = state.rackWidthPx ?? (isExpanded ? 696 : 444);
    if (isExpanded) return Math.max(560, Math.min(960, raw));
    return Math.max(360, Math.min(560, raw));
  }, [state.rackWidthPx, isExpanded]);

  const analyzerHeightPx = useMemo(() => {
    const raw = state.analyzerHeightPx ?? (isExpanded ? 116 : 86);
    if (isExpanded) return Math.max(88, Math.min(200, raw));
    return Math.max(70, Math.min(130, raw));
  }, [state.analyzerHeightPx, isExpanded]);

  const styleMeta = useMemo(() => getAbleCompStyleMeta(state.style), [state.style]);
  const autoGainDb = useMemo(
    () => computeAutoGainCompensationDb(effectiveState),
    [effectiveState]
  );

  const updateState = useCallback((patch: Partial<AbleCompProState>) => {
    onChangeStateRef.current({ ...stateRef.current, ...patch });
  }, []);

  // Close preset dropdown on outside click or Escape & track portal anchor
  useEffect(() => {
    if (!presetMenuOpen) return;
    const syncPos = () => {
      const el = presetMenuRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const menuW = 256;
      const left = Math.max(8, Math.min(window.innerWidth - menuW - 8, r.right - menuW));
      const estH = 276;
      const top =
        r.bottom + 4 + estH > window.innerHeight - 8 ? Math.max(8, r.top - estH - 4) : r.bottom + 4;
      setPresetMenuPos({ top, left });
    };
    syncPos();
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        presetMenuRef.current &&
        !presetMenuRef.current.contains(target) &&
        (!presetPortalRef.current || !presetPortalRef.current.contains(target))
      ) {
        setPresetMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPresetMenuOpen(false);
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', syncPos);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', syncPos);
    };
  }, [presetMenuOpen]);

  // Telemetry state refs for single 60 FPS rAF loop
  const historyBufferRef = useRef<TelemetrySample[]>(
    Array.from({ length: 140 }, () => ({ inNorm: 0.14, outNorm: 0.14, grDb: 0 }))
  );
  const ballisticsTrailRef = useRef<{ xDb: number; yDb: number; grDb: number }[]>([]);
  const morphCurveRef = useRef<number[]>(Array.from({ length: 57 }, (_, i) => -60 + (i / 56) * 60));
  const envRef = useRef({
    grSmoothDb: 0,
    peakGrDb: 0,
    peakGrHoldFrames: 0,
    grLeftDb: 0,
    grRightDb: 0,
    inPeakDb: -32,
    outPeakDb: -32,
    inPeakHoldDb: -32,
    outPeakHoldDb: -32,
    lowUpDb: 0,
    lowDownDb: 0,
    midUpDb: 0,
    midDownDb: 0,
    highUpDb: 0,
    highDownDb: 0,
    crestDb: 9.2,
    drDb: 8.1,
  });

  const [hud, setHud] = useState({
    grDb: 0,
    peakGrDb: 0,
    crestDb: 9.2,
    drDb: 8.1,
    lowUpPct: 22,
    lowDownPct: 30,
    midUpPct: 16,
    midDownPct: 28,
    highUpPct: 24,
    highDownPct: 22,
  });

  // Single 60 FPS requestAnimationFrame loop driving the digital glass bay + analog VU needles
  useEffect(() => {
    let rafId = 0;
    let lastHudSync = 0;

    const renderFrame = (nowMs: number) => {
      const st = stateRef.current;
      const theme = dawThemeRef.current;
      const tSec = nowMs * 0.001;
      const sig = sampleSimulatedSignalFrame(st.signalSource, tSec);

      const atkRate = Math.max(0.08, Math.min(0.85, 16 / (st.attackMs + 6)));
      const relMsEff = st.autoRelease ? st.releaseMs * 0.85 : st.releaseMs;
      const relRate = Math.max(0.025, Math.min(0.35, 38 / (relMsEff + 35)));
      const scDamping = st.scHpfHz > 140 ? Math.max(0.42, 1 - (st.scHpfHz - 120) / 1400) : 1.0;
      const effectiveInDb = Math.max(-60, Math.min(0, sig.inputDb + (scDamping - 1) * 8));
      const xfer = evaluateAbleCompTransfer(effectiveInDb, st);
      const targetGr = st.bypassed ? 0 : xfer.gainReductionDb;

      const env = envRef.current;
      if (targetGr > env.grSmoothDb) {
        env.grSmoothDb += (targetGr - env.grSmoothDb) * atkRate;
      } else {
        env.grSmoothDb += (targetGr - env.grSmoothDb) * relRate;
      }

      if (env.grSmoothDb >= env.peakGrDb) {
        env.peakGrDb = env.grSmoothDb;
        env.peakGrHoldFrames = 75;
      } else if (env.peakGrHoldFrames > 0) {
        env.peakGrHoldFrames -= 1;
      } else {
        env.peakGrDb = Math.max(0, env.peakGrDb - 0.14);
      }

      const lrImbalance = (sig.inputLeftDb - sig.inputRightDb) * (1 - st.stereoLinkPct / 100);
      env.grLeftDb = Math.max(0, env.grSmoothDb + lrImbalance * 0.55);
      env.grRightDb = Math.max(0, env.grSmoothDb - lrImbalance * 0.55);

      const ottMix = st.bypassed ? 0 : st.mixPct / 100;
      const ottSpeed = Math.max(0.15, Math.min(0.65, (100 / Math.max(20, st.ottTimePct)) * 0.3));
      env.lowUpDb +=
        (Math.max(0, (-14 - sig.lowDb) * 0.35 * (st.ottUpwardPct / 100)) * ottMix - env.lowUpDb) *
        ottSpeed;
      env.lowDownDb +=
        (Math.max(0, (sig.lowDb + 26) * 0.42 * (st.ottDownwardPct / 100)) * ottMix -
          env.lowDownDb) *
        ottSpeed;
      env.midUpDb +=
        (Math.max(0, (-16 - sig.midDb) * 0.32 * (st.ottUpwardPct / 100)) * ottMix - env.midUpDb) *
        ottSpeed;
      env.midDownDb +=
        (Math.max(0, (sig.midDb + 24) * 0.4 * (st.ottDownwardPct / 100)) * ottMix -
          env.midDownDb) *
        ottSpeed;
      env.highUpDb +=
        (Math.max(0, (-18 - sig.highDb) * 0.38 * (st.ottUpwardPct / 100)) * ottMix -
          env.highUpDb) *
        ottSpeed;
      env.highDownDb +=
        (Math.max(0, (sig.highDb + 25) * 0.38 * (st.ottDownwardPct / 100)) * ottMix -
          env.highDownDb) *
        ottSpeed;

      const autoComp = st.autoGain ? computeAutoGainCompensationDb(st) : 0;
      const makeupTotal = st.bypassed ? 0 : (st.makeupGainDb + autoComp) * (st.mixPct / 100);
      const outDb = st.bypassed
        ? sig.inputDb
        : Math.max(
            -60,
            Math.min(1.5, sig.inputDb - env.grSmoothDb + xfer.upwardBoostDb * 0.4 + makeupTotal)
          );
      env.inPeakDb += (sig.inputDb - env.inPeakDb) * 0.38;
      env.outPeakDb += (outDb - env.outPeakDb) * 0.38;
      env.inPeakHoldDb = Math.max(env.inPeakDb, env.inPeakHoldDb - 0.12);
      env.outPeakHoldDb = Math.max(env.outPeakDb, env.outPeakHoldDb - 0.12);

      env.crestDb += (sig.crestDb - env.crestDb) * 0.14;
      env.drDb += (Math.max(2.4, env.crestDb - env.grSmoothDb * 0.52) - env.drDb) * 0.14;

      // Update hardware SVG analog VU needles directly at 60 FPS with zero React re-renders
      const grToAngle = (gr: number) => {
        const clamped = st.bypassed ? 0 : Math.max(0, Math.min(20, gr));
        return -38 + (1 - clamped / 20) * 76;
      };
      if (vuMonoNeedleRef.current) {
        vuMonoNeedleRef.current.setAttribute(
          'transform',
          `rotate(${grToAngle(env.grSmoothDb).toFixed(2)} 60 74)`
        );
      }
      if (vuLeftNeedleRef.current) {
        vuLeftNeedleRef.current.setAttribute(
          'transform',
          `rotate(${grToAngle(env.grLeftDb).toFixed(2)} 60 74)`
        );
      }
      if (vuRightNeedleRef.current) {
        vuRightNeedleRef.current.setAttribute(
          'transform',
          `rotate(${grToAngle(env.grRightDb).toFixed(2)} 60 74)`
        );
      }

      const hist = historyBufferRef.current;
      hist.push({
        inNorm: sig.waveformAmp,
        outNorm: Math.max(
          0.04,
          Math.min(1, sig.waveformAmp * Math.pow(10, (-env.grSmoothDb + makeupTotal * 0.35) / 28))
        ),
        grDb: env.grSmoothDb,
      });
      if (hist.length > 150) hist.shift();

      const trail = ballisticsTrailRef.current;
      trail.push({
        xDb: effectiveInDb,
        yDb: xfer.outputDb,
        grDb: env.grSmoothDb,
      });
      if (trail.length > 14) trail.shift();

      const canvas = mainCanvasRef.current;
      if (canvas) {
        const rect = canvas.getBoundingClientRect();
        if (rect.width >= 20 && rect.height >= 20) {
          const dpr = Math.min(2, window.devicePixelRatio || 1);
          const tw = Math.round(rect.width * dpr);
          const th = Math.round(rect.height * dpr);
          if (canvas.width !== tw || canvas.height !== th) {
            canvas.width = tw;
            canvas.height = th;
          }
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            const w = rect.width;
            const h = rect.height;
            const expandedMode = (st.rackViewMode ?? 'compact') === 'expanded';
            const activePane = st.bayPane ?? 'split';

            const primaryAccent = theme.accent;
            const secondaryAccent = theme.accent2;

            ctx.clearRect(0, 0, w, h);
            // Deep obsidian-slate recessed digital screen background
            const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
            bgGrad.addColorStop(0, '#070a0d');
            bgGrad.addColorStop(1, '#0b1014');
            ctx.fillStyle = bgGrad;
            ctx.fillRect(0, 0, w, h);

            // Clean Pulsar-inspired 3-pane layout: [Transfer/SC] [Waveform/OTT] [Digital Peak Ladders]
            const rightPaneW = expandedMode ? 88 : 66;
            const leftPaneW = expandedMode
              ? Math.min(188, Math.max(138, (w - rightPaneW) * 0.34))
              : Math.min(130, Math.max(102, (w - rightPaneW) * 0.38));
            const centerPaneW = Math.max(80, w - leftPaneW - rightPaneW);

            // Hairline pane dividers
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(leftPaneW, 6);
            ctx.lineTo(leftPaneW, h - 6);
            ctx.moveTo(leftPaneW + centerPaneW, 6);
            ctx.lineTo(leftPaneW + centerPaneW, h - 6);
            ctx.stroke();

            // ---------------------------------------------------------------
            // PANE 1 (LEFT): INTERACTIVE TRANSFER CURVE OR SIDECHAIN EQ
            // ---------------------------------------------------------------
            const p1L = 8;
            const p1T = 8;
            const p1W = leftPaneW - 16;
            const p1H = h - 16;

            if (expandedMode && activePane === 'sc') {
              ctx.strokeStyle = 'rgba(255,255,255,0.05)';
              for (const hz of [50, 200, 1000, 5000]) {
                const gx = p1L + hzToLogNorm(hz) * p1W;
                ctx.beginPath();
                ctx.moveTo(gx, p1T);
                ctx.lineTo(gx, p1T + p1H);
                ctx.stroke();
              }
              ctx.beginPath();
              for (let i = 0; i <= 60; i++) {
                const nx = i / 60;
                const hz = logNormToHz(nx);
                const hpfA = hz < st.scHpfHz ? -24 * Math.log2(st.scHpfHz / Math.max(10, hz)) : 0;
                const lpfA = hz > st.scLpfHz ? -24 * Math.log2(hz / Math.max(100, st.scLpfHz)) : 0;
                const totalDb = Math.max(-36, hpfA + lpfA);
                const py = p1T + 10 + (-totalDb / 36) * (p1H - 18);
                if (i === 0) ctx.moveTo(p1L + nx * p1W, py);
                else ctx.lineTo(p1L + nx * p1W, py);
              }
              ctx.strokeStyle = st.scAudition ? '#f59e0b' : primaryAccent;
              ctx.lineWidth = 1.9;
              ctx.stroke();

              const hpfX = p1L + hzToLogNorm(st.scHpfHz) * p1W;
              const lpfX = p1L + hzToLogNorm(st.scLpfHz) * p1W;
              for (const [nx, col] of [
                [hpfX, primaryAccent],
                [lpfX, secondaryAccent],
              ] as const) {
                ctx.beginPath();
                ctx.arc(nx, p1T + 10, 4, 0, Math.PI * 2);
                ctx.fillStyle = '#090d11';
                ctx.strokeStyle = col;
                ctx.lineWidth = 1.6;
                ctx.fill();
                ctx.stroke();
              }
              ctx.fillStyle = 'rgba(226, 235, 230, 0.72)';
              ctx.font = '600 7.5px "JetBrains Mono", monospace';
              ctx.textAlign = 'left';
              ctx.fillText(`HP ${formatHzCompact(st.scHpfHz)}`, p1L + 1, p1T + p1H - 3);
              ctx.textAlign = 'right';
              ctx.fillText(`LP ${formatHzCompact(st.scLpfHz)}`, p1L + p1W - 1, p1T + p1H - 3);
            } else {
              const toX = (db: number) => p1L + dbToNorm60(db) * p1W;
              const toY = (db: number) => p1T + (1 - dbToNorm60(db)) * p1H;

              ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
              ctx.lineWidth = 0.8;
              for (const db of [-45, -30, -15]) {
                ctx.beginPath();
                ctx.moveTo(toX(db), p1T);
                ctx.lineTo(toX(db), p1T + p1H);
                ctx.moveTo(p1L, toY(db));
                ctx.lineTo(p1L + p1W, toY(db));
                ctx.stroke();
              }

              ctx.save();
              ctx.setLineDash([2.5, 2.5]);
              ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
              ctx.beginPath();
              ctx.moveTo(toX(-60), toY(-60));
              ctx.lineTo(toX(0), toY(0));
              ctx.stroke();
              ctx.restore();

              const morphArr = morphCurveRef.current;
              const pts: { x: number; y: number; inDb: number }[] = [];
              for (let i = 0; i < morphArr.length; i++) {
                const inDb = -60 + (i / (morphArr.length - 1)) * 60;
                const tgt = evaluateAbleCompTransfer(inDb, st).outputDb;
                morphArr[i] += (tgt - morphArr[i]) * 0.26;
                pts.push({ x: toX(inDb), y: toY(morphArr[i]), inDb });
              }

              ctx.save();
              ctx.beginPath();
              ctx.moveTo(pts[0].x, pts[0].y);
              for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
              for (let i = pts.length - 1; i >= 0; i--) ctx.lineTo(toX(pts[i].inDb), toY(pts[i].inDb));
              ctx.closePath();
              ctx.fillStyle = st.bypassed ? 'rgba(148,163,184,0.05)' : hexToRgba(primaryAccent, 0.14);
              ctx.fill();

              const cGrad = ctx.createLinearGradient(p1L, p1T + p1H, p1L + p1W, p1T);
              cGrad.addColorStop(0, st.bypassed ? '#64748b' : secondaryAccent);
              cGrad.addColorStop(0.65, st.bypassed ? '#64748b' : primaryAccent);
              cGrad.addColorStop(1, st.bypassed ? '#64748b' : '#fbbf24');
              ctx.strokeStyle = cGrad;
              ctx.lineWidth = 1.9;
              ctx.shadowColor = st.bypassed ? 'transparent' : hexToRgba(primaryAccent, 0.4);
              ctx.shadowBlur = st.bypassed ? 0 : 7;
              ctx.beginPath();
              ctx.moveTo(pts[0].x, pts[0].y);
              for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
              ctx.stroke();
              ctx.restore();

              if (!st.bypassed && trail.length > 1) {
                for (let i = 0; i < trail.length; i++) {
                  const pt = trail[i];
                  const frac = (i + 1) / trail.length;
                  ctx.beginPath();
                  ctx.arc(toX(pt.xDb), toY(pt.yDb), 1 + frac * 1.9, 0, Math.PI * 2);
                  ctx.fillStyle =
                    pt.grDb > 0.4
                      ? `rgba(245, 158, 11, ${(frac * 0.42).toFixed(2)})`
                      : hexToRgba(primaryAccent, frac * 0.36);
                  ctx.fill();
                }
                const head = trail[trail.length - 1];
                ctx.beginPath();
                ctx.arc(toX(head.xDb), toY(head.yDb), 2.8, 0, Math.PI * 2);
                ctx.fillStyle = head.grDb > 0.35 ? '#fbbf24' : '#f8fafc';
                ctx.fill();
              }

              const thX = toX(st.thresholdDb);
              const thY = toY(evaluateAbleCompTransfer(st.thresholdDb, st).outputDb);
              ctx.beginPath();
              ctx.arc(thX, thY, 3.8, 0, Math.PI * 2);
              ctx.fillStyle = '#090d11';
              ctx.strokeStyle = st.bypassed ? '#94a3b8' : primaryAccent;
              ctx.lineWidth = 1.7;
              ctx.fill();
              ctx.stroke();

              ctx.font = '600 7.5px "JetBrains Mono", monospace';
              ctx.fillStyle = 'rgba(226, 235, 230, 0.72)';
              ctx.textAlign = 'left';
              ctx.fillText(
                `${st.thresholdDb.toFixed(0)}dB · ${
                  st.style === 'punchy_fet' && st.allButtonsIn
                    ? 'ALL'
                    : st.ratio >= 20.2
                    ? '∞:1'
                    : `${st.ratio.toFixed(1)}:1`
                }`,
                p1L + 1,
                p1T + 7
              );
            }

            // ---------------------------------------------------------------
            // PANE 2 (CENTER): PULSAR GR RIBBON OR FOREST-STEEL 3-BAND OTT
            // ---------------------------------------------------------------
            const p2L = leftPaneW + 8;
            const p2T = 8;
            const p2W = centerPaneW - 16;
            const p2H = h - 16;

            if (st.style === 'ott_3band') {
              const lowMidX = p2L + hzToLogNorm(st.ottLowMidHz) * p2W;
              const midHighX = p2L + hzToLogNorm(st.ottMidHighHz) * p2W;

              const bandsVis = [
                { x0: p2L, x1: lowMidX, col: '#57d99f', label: 'LOW', db: sig.lowDb, mute: st.ottBands.low.mute },
                { x0: lowMidX, x1: midHighX, col: '#f59e0b', label: 'MID', db: sig.midDb, mute: st.ottBands.mid.mute },
                { x0: midHighX, x1: p2L + p2W, col: '#38bdf8', label: 'HIGH', db: sig.highDb, mute: st.ottBands.high.mute },
              ];

              for (const bv of bandsVis) {
                const bw = Math.max(4, bv.x1 - bv.x0);
                ctx.fillStyle = bv.mute ? 'rgba(100,116,139,0.04)' : hexToRgba(bv.col, 0.06);
                ctx.fillRect(bv.x0, p2T, bw, p2H);

                ctx.beginPath();
                const steps = 24;
                for (let s = 0; s <= steps; s++) {
                  const fx = bv.x0 + (s / steps) * bw;
                  const shape = Math.sin((s / steps) * Math.PI);
                  const energy = Math.max(
                    0.08,
                    Math.min(0.92, dbToNorm60(bv.db) * (0.65 + 0.35 * shape) + 0.06 * Math.sin(tSec * 6 + s))
                  );
                  const fy = p2T + p2H - (bv.mute ? 0.07 : energy) * (p2H - 14);
                  if (s === 0) ctx.moveTo(fx, fy);
                  else ctx.lineTo(fx, fy);
                }
                ctx.strokeStyle = bv.mute ? '#64748b' : bv.col;
                ctx.lineWidth = 1.75;
                ctx.stroke();

                ctx.font = '700 7.5px "JetBrains Mono", monospace';
                ctx.fillStyle = bv.mute ? '#64748b' : bv.col;
                ctx.textAlign = 'center';
                ctx.fillText(bv.label, bv.x0 + bw / 2, p2T + 8);
              }

              for (const [cxPos, hzVal, col] of [
                [lowMidX, st.ottLowMidHz, '#57d99f'],
                [midHighX, st.ottMidHighHz, '#38bdf8'],
              ] as const) {
                ctx.strokeStyle = hexToRgba(col, 0.6);
                ctx.lineWidth = 1.25;
                ctx.beginPath();
                ctx.moveTo(cxPos, p2T);
                ctx.lineTo(cxPos, p2T + p2H);
                ctx.stroke();

                ctx.font = '600 7px "JetBrains Mono", monospace';
                ctx.fillStyle = 'rgba(226, 235, 230, 0.78)';
                ctx.textAlign = 'center';
                ctx.fillText(formatHzCompact(hzVal), cxPos, p2T + p2H - 3);
              }
            } else {
              const count = hist.length;
              for (const g of [0, 8, 16, 24]) {
                const gy = p2T + (g / 24) * p2H;
                ctx.strokeStyle = g === 0 ? 'rgba(255,255,255,0.09)' : 'rgba(255,255,255,0.04)';
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(p2L, gy);
                ctx.lineTo(p2L + p2W, gy);
                ctx.stroke();
              }

              // Clean translucent output waveform silhouette
              ctx.beginPath();
              for (let i = 0; i < count; i++) {
                const sx = p2L + (i / Math.max(1, count - 1)) * p2W;
                const sy = p2T + p2H - hist[i].outNorm * p2H * 0.76;
                if (i === 0) ctx.moveTo(sx, p2T + p2H);
                ctx.lineTo(sx, sy);
              }
              ctx.lineTo(p2L + p2W, p2T + p2H);
              ctx.closePath();
              ctx.fillStyle = st.bypassed ? 'rgba(148,163,184,0.05)' : hexToRgba(primaryAccent, 0.13);
              ctx.fill();

              // Pulsar-inspired Gain-Reduction trace descending smoothly from top 0 dB line
              ctx.beginPath();
              ctx.moveTo(p2L, p2T);
              for (let i = 0; i < count; i++) {
                const sx = p2L + (i / Math.max(1, count - 1)) * p2W;
                const gy = p2T + (Math.min(24, hist[i].grDb) / 24) * p2H;
                ctx.lineTo(sx, gy);
              }
              ctx.lineTo(p2L + p2W, p2T);
              ctx.closePath();
              const rGrad = ctx.createLinearGradient(0, p2T, 0, p2T + p2H);
              rGrad.addColorStop(0, st.bypassed ? 'rgba(148,163,184,0.06)' : 'rgba(244, 63, 94, 0.12)');
              rGrad.addColorStop(1, st.bypassed ? 'rgba(148,163,184,0.14)' : 'rgba(251, 113, 133, 0.34)');
              ctx.fillStyle = rGrad;
              ctx.fill();

              ctx.beginPath();
              for (let i = 0; i < count; i++) {
                const sx = p2L + (i / Math.max(1, count - 1)) * p2W;
                const gy = p2T + (Math.min(24, hist[i].grDb) / 24) * p2H;
                if (i === 0) ctx.moveTo(sx, gy);
                else ctx.lineTo(sx, gy);
              }
              ctx.strokeStyle = st.bypassed ? '#64748b' : '#f43f5e';
              ctx.lineWidth = 1.65;
              ctx.stroke();

              ctx.font = '700 8px "JetBrains Mono", monospace';
              ctx.fillStyle = st.bypassed ? '#94a3b8' : '#fb7185';
              ctx.textAlign = 'right';
              ctx.fillText(`GR -${env.grSmoothDb.toFixed(1)} dB`, p2L + p2W - 2, p2T + p2H - 3);
            }

            // ---------------------------------------------------------------
            // PANE 3 (RIGHT): PULSAR PRECISION VERTICAL IN / GR / OUT METERS
            // ---------------------------------------------------------------
            const p3L = leftPaneW + centerPaneW + 7;
            const p3T = 16;
            const p3W = rightPaneW - 14;
            const p3H = h - 24;

            const cols = [
              { label: 'IN', valDb: env.inPeakDb, norm: dbToNorm60(env.inPeakDb), col: secondaryAccent, topDown: false },
              { label: 'GR', valDb: -env.grSmoothDb, norm: Math.min(1, env.grSmoothDb / 20), col: '#fb7185', topDown: true },
              { label: 'OUT', valDb: env.outPeakDb, norm: dbToNorm60(env.outPeakDb), col: primaryAccent, topDown: false },
            ];
            const barW = expandedMode ? 12 : 9;
            const gap = Math.max(4, (p3W - cols.length * barW) / 2);

            cols.forEach((c, idx) => {
              const bx = p3L + idx * (barW + gap);
              // Peak numeric header
              ctx.font = '600 6.8px "JetBrains Mono", monospace';
              ctx.fillStyle = st.bypassed ? '#64748b' : 'rgba(226, 235, 230, 0.78)';
              ctx.textAlign = 'center';
              ctx.fillText(c.label, bx + barW / 2, 10);

              // Meter slot track
              ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
              ctx.fillRect(bx, p3T, barW, p3H);

              const fillH = Math.max(0, Math.min(p3H, c.norm * p3H));
              ctx.fillStyle = st.bypassed ? '#475569' : c.col;
              if (c.topDown) {
                ctx.fillRect(bx + 1, p3T, barW - 2, fillH);
              } else {
                ctx.fillRect(bx + 1, p3T + p3H - fillH, barW - 2, fillH);
              }

              // Fine horizontal LED segment grooves
              ctx.strokeStyle = 'rgba(7, 10, 13, 0.75)';
              ctx.lineWidth = 1;
              for (let sy = p3T + 4; sy < p3T + p3H; sy += 4) {
                ctx.beginPath();
                ctx.moveTo(bx, sy);
                ctx.lineTo(bx + barW, sy);
                ctx.stroke();
              }
            });

            // Subtle top digital glass sheen
            const sheen = ctx.createLinearGradient(0, 0, 0, h * 0.28);
            sheen.addColorStop(0, 'rgba(255, 255, 255, 0.045)');
            sheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
            ctx.fillStyle = sheen;
            ctx.fillRect(0, 0, w, h * 0.28);
          }
        }
      }

      if (nowMs - lastHudSync > 90) {
        lastHudSync = nowMs;
        setHud({
          grDb: Number(env.grSmoothDb.toFixed(1)),
          peakGrDb: Number(env.peakGrDb.toFixed(1)),
          crestDb: Number(env.crestDb.toFixed(1)),
          drDb: Number(env.drDb.toFixed(1)),
          lowUpPct: Math.min(100, Math.round((env.lowUpDb / 10) * 100)),
          lowDownPct: Math.min(100, Math.round((env.lowDownDb / 12) * 100)),
          midUpPct: Math.min(100, Math.round((env.midUpDb / 10) * 100)),
          midDownPct: Math.min(100, Math.round((env.midDownDb / 12) * 100)),
          highUpPct: Math.min(100, Math.round((env.highUpDb / 10) * 100)),
          highDownPct: Math.min(100, Math.round((env.highDownDb / 12) * 100)),
        });
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Canvas pointer interaction (Transfer curve threshold/ratio + OTT crossovers + SC nodes)
  const getCanvasPaneMetrics = (clientX: number, clientY: number) => {
    const canvas = mainCanvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const w = rect.width;
    const h = rect.height;
    const rightPaneW = isExpanded ? 88 : 66;
    const leftPaneW = isExpanded
      ? Math.min(188, Math.max(138, (w - rightPaneW) * 0.34))
      : Math.min(130, Math.max(102, (w - rightPaneW) * 0.38));
    const centerPaneW = Math.max(80, w - leftPaneW - rightPaneW);
    return {
      px: clientX - rect.left,
      py: clientY - rect.top,
      w,
      h,
      leftPaneW,
      centerPaneW,
    };
  };

  useEffect(() => {
    if (!draggingTransferNode && !draggingCrossover && !draggingScNode) return;
    const onMove = (e: PointerEvent) => {
      const m = getCanvasPaneMetrics(e.clientX, e.clientY);
      if (!m) return;
      const cur = stateRef.current;

      if (draggingTransferNode) {
        const p1L = 8;
        const p1T = 8;
        const p1W = m.leftPaneW - 16;
        const p1H = m.h - 16;
        const nx = Math.max(0, Math.min(1, (m.px - p1L) / p1W));
        const ny = Math.max(0, Math.min(1, 1 - (m.py - p1T) / p1H));
        const xDb = norm60ToDb(nx);
        const yDb = norm60ToDb(ny);
        if (draggingTransferNode === 'threshold') {
          const nextThresh = Math.max(-60, Math.min(0, Number(xDb.toFixed(1))));
          const deltaY = yDb - nextThresh;
          const mappedRatio = Math.max(1, Math.min(20.5, Number((4.0 - deltaY * 0.28).toFixed(1))));
          updateState({
            thresholdDb: nextThresh,
            ratio: e.shiftKey ? cur.ratio : mappedRatio,
          });
        } else {
          const span = Math.max(2, -4 - cur.thresholdDb);
          const compressedSpan = Math.max(0.1, yDb - cur.thresholdDb);
          updateState({
            ratio: Math.max(1, Math.min(20.5, Number((span / compressedSpan).toFixed(1)))),
          });
        }
      } else if (draggingScNode) {
        const p1L = 8;
        const p1W = m.leftPaneW - 16;
        const nx = Math.max(0, Math.min(1, (m.px - p1L) / p1W));
        const hz = Math.round(logNormToHz(nx, 20, 20000));
        if (draggingScNode === 'hpf') {
          updateState({ scHpfHz: Math.max(20, Math.min(1000, Math.min(cur.scLpfHz - 200, hz))) });
        } else {
          updateState({ scLpfHz: Math.max(Math.max(1000, cur.scHpfHz + 200), Math.min(20000, hz)) });
        }
      } else if (draggingCrossover) {
        const p2L = m.leftPaneW + 8;
        const p2W = m.centerPaneW - 16;
        const nx = Math.max(0, Math.min(1, (m.px - p2L) / p2W));
        const hz = Math.round(logNormToHz(nx, 20, 20000));
        if (draggingCrossover === 'lowMid') {
          updateState({
            ottLowMidHz: Math.max(40, Math.min(600, Math.min(cur.ottMidHighHz - 200, hz))),
          });
        } else {
          updateState({
            ottMidHighHz: Math.max(Math.max(800, cur.ottLowMidHz + 200), Math.min(8000, hz)),
          });
        }
      }
    };
    const onUp = () => {
      setDraggingTransferNode(null);
      setDraggingCrossover(null);
      setDraggingScNode(null);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [draggingTransferNode, draggingCrossover, draggingScNode, isExpanded, updateState]);

  const resizeWidthStartRef = useRef<{ x: number; w: number }>({ x: 0, w: 444 });
  useEffect(() => {
    if (!resizingWidth) return;
    const onMove = (e: PointerEvent) => {
      const dx = e.clientX - resizeWidthStartRef.current.x;
      const next = resizeWidthStartRef.current.w + dx;
      const clamped = isExpanded
        ? Math.max(560, Math.min(960, Math.round(next)))
        : Math.max(360, Math.min(560, Math.round(next)));
      updateState({ rackWidthPx: clamped });
    };
    const onUp = () => setResizingWidth(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [resizingWidth, isExpanded, updateState]);

  const resizeHeightStartRef = useRef<{ y: number; h: number }>({ y: 0, h: 96 });
  useEffect(() => {
    if (!resizingHeight) return;
    const onMove = (e: PointerEvent) => {
      const dy = e.clientY - resizeHeightStartRef.current.y;
      const next = resizeHeightStartRef.current.h + dy;
      const clamped = isExpanded
        ? Math.max(88, Math.min(200, Math.round(next)))
        : Math.max(70, Math.min(130, Math.round(next)));
      updateState({ analyzerHeightPx: clamped });
    };
    const onUp = () => setResizingHeight(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [resizingHeight, isExpanded, updateState]);

  const handleSelectStyle = (styleId: AbleCompStyle) => {
    const meta = getAbleCompStyleMeta(styleId);
    updateState({
      style: styleId,
      thresholdDb: meta.defaultThresholdDb,
      ratio: meta.defaultRatio,
      kneeDb: meta.defaultKneeDb,
      attackMs: meta.defaultAttackMs,
      releaseMs: meta.defaultReleaseMs,
      autoRelease: meta.defaultAutoRelease,
      allButtonsIn: styleId === 'punchy_fet' ? state.allButtonsIn : false,
    });
  };

  const handleApplyPreset = (preset: AbleCompPreset) => {
    updateState({
      ...preset.patch,
      presetName: preset.name,
    });
    setPresetMenuOpen(false);
  };

  const handleStepPreset = (dir: -1 | 1) => {
    const idx = ABLE_COMP_PRESETS.findIndex((p) => p.name === state.presetName);
    const safeIdx = idx < 0 ? 0 : idx;
    const nextIdx = (safeIdx + dir + ABLE_COMP_PRESETS.length) % ABLE_COMP_PRESETS.length;
    handleApplyPreset(ABLE_COMP_PRESETS[nextIdx]);
  };

  const filteredPresets = useMemo(() => {
    const q = presetSearch.trim().toLowerCase();
    if (!q) return ABLE_COMP_PRESETS;
    return ABLE_COMP_PRESETS.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q)
    );
  }, [presetSearch]);

  const toggleRackExpand = () => {
    const nextExpanded = !isExpanded;
    updateState({
      rackViewMode: nextExpanded ? 'expanded' : 'compact',
      rackWidthPx: nextExpanded ? 696 : 444,
      analyzerHeightPx: nextExpanded ? 116 : 86,
    });
  };

  const isOtt = state.style === 'ott_3band';
  const isFet = state.style === 'punchy_fet';
  const accent = dawTheme.accent;
  const accentRing = dawTheme.accentRing;

  // 2D-Realistic brushed aluminum + matte slate chassis tones synced with DAW light/dark mode
  const faceplateStyle: React.CSSProperties = dawTheme.isLight
    ? {
        background: `linear-gradient(180deg, #e5ece8 0%, #d4ded9 48%, #c7d3cd 100%)`,
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.65), inset 0 -1px 0 rgba(0,0,0,0.12)',
      }
    : {
        background: `linear-gradient(180deg, #1b2025 0%, #14181c 48%, #101317 100%)`,
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.06), inset 0 -1px 0 rgba(0,0,0,0.6)',
      };

  return (
    <div
      data-testid="ablecomp-in-rack-module"
      data-rack-mode={rackMode}
      style={{ width: cardWidthPx }}
      className="relative flex flex-col justify-between rounded-[6px] overflow-hidden border border-[var(--daw-border-strong)] bg-[var(--daw-surface)] text-[var(--daw-text)] select-none shadow-[0_6px_18px_rgba(0,0,0,0.32)]"
    >
      {/* 1. BRUSHED MINIMALIST CONSOLE STRIP */}
      <div
        className="h-7 px-2 flex items-center justify-between gap-1.5 border-b border-[var(--daw-border)] shrink-0"
        style={{
          background: dawTheme.isLight
            ? 'linear-gradient(180deg, #edf2ef 0%, #dfe7e2 100%)'
            : 'linear-gradient(180deg, #21272d 0%, #171b20 100%)',
        }}
      >
        {/* Circuit Mode Rail (Single-line, pill-free hairline segmentation) */}
        <div className="flex items-center gap-0.5 bg-black/25 px-0.5 py-0.5 rounded-[4px] border border-white/[0.06] overflow-x-auto no-scrollbar min-w-0">
          {ABLE_COMP_STYLES.map((stItem) => {
            const active = state.style === stItem.id;
            const compactLabel =
              !isExpanded && stItem.id === 'vocal_leveler' ? 'VOC' : stItem.shortLabel;
            return (
              <button
                key={stItem.id}
                type="button"
                data-testid={`ablecomp-style-${stItem.id}`}
                onClick={(e) => {
                  e.stopPropagation();
                  handleSelectStyle(stItem.id);
                }}
                className={`relative ${
                  isExpanded ? 'px-1.5 text-[8px]' : 'px-1 text-[7.5px]'
                } py-[2px] font-mono font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 rounded-[2px] ${
                  active
                    ? 'text-[var(--daw-accent)] bg-white/[0.08]'
                    : 'text-[var(--daw-text-subtle)] hover:text-[var(--daw-text)]'
                }`}
                title={`${stItem.label} — ${stItem.tagline}`}
              >
                <span>{compactLabel}</span>
                {active && (
                  <span
                    className="absolute left-0.5 right-0.5 -bottom-[1px] h-[1.5px] rounded-full"
                    style={{ backgroundColor: accent }}
                  />
                )}
              </button>
            );
          })}
          {isFet && (
            <button
              type="button"
              data-testid="ablecomp-all-buttons-btn"
              onClick={(e) => {
                e.stopPropagation();
                updateState({ allButtonsIn: !state.allButtonsIn });
              }}
              className={`ml-0.5 px-1 py-[1px] rounded-[2px] text-[7px] font-mono font-bold flex items-center gap-0.5 cursor-pointer transition-colors whitespace-nowrap shrink-0 ${
                state.allButtonsIn
                  ? 'bg-amber-500/25 text-amber-300'
                  : 'text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
              }`}
              title="1176 All-Buttons-In British Mode"
            >
              <Zap className="w-2.5 h-2.5" />
              <span>ALL</span>
            </button>
          )}
        </div>

        {/* Clean Right Console Actions: Preset + Signal Sim + Expand */}
        <div className="flex items-center gap-1 shrink-0">
          <div
            ref={presetMenuRef}
            className="relative flex items-center bg-black/25 border border-white/[0.07] rounded-[4px]"
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleStepPreset(-1);
              }}
              className="px-0.5 py-[2px] text-[var(--daw-text-subtle)] hover:text-[var(--daw-text)] cursor-pointer"
              title="Previous Preset"
            >
              <ChevronLeft className="w-2.5 h-2.5" />
            </button>
            <button
              type="button"
              data-testid="ablecomp-preset-trigger"
              onClick={(e) => {
                e.stopPropagation();
                setPresetMenuOpen((o) => !o);
              }}
              className={`flex items-center gap-0.5 px-1 py-[2px] text-[7.5px] font-mono text-[var(--daw-text)] hover:text-[var(--daw-accent)] cursor-pointer whitespace-nowrap ${
                isExpanded ? 'max-w-[116px]' : 'max-w-[68px]'
              }`}
              title={state.presetName}
            >
              <span className="truncate">{state.presetName}</span>
              <ChevronDown className="w-2.5 h-2.5 shrink-0 opacity-70" />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleStepPreset(1);
              }}
              className="px-0.5 py-[2px] text-[var(--daw-text-subtle)] hover:text-[var(--daw-text)] cursor-pointer"
              title="Next Preset"
            >
              <ChevronRight className="w-2.5 h-2.5" />
            </button>

            {presetMenuOpen &&
              presetMenuPos &&
              typeof document !== 'undefined' &&
              createPortal(
                <div
                  ref={presetPortalRef}
                  onClick={(e) => e.stopPropagation()}
                  style={{ top: presetMenuPos.top, left: presetMenuPos.left }}
                  className="fixed z-[360] w-64 rounded-lg bg-[var(--daw-surface-elevated)] backdrop-blur-2xl border border-[var(--daw-border-strong)] shadow-2xl p-2 space-y-1.5 text-[var(--daw-text)]"
                >
                  <div className="flex items-center gap-1.5 px-2 py-1 rounded bg-[var(--daw-well-bg)] border border-[var(--daw-control-border)]">
                    <Search className="w-3 h-3 text-[var(--daw-text-subtle)]" />
                    <input
                      type="text"
                      autoFocus
                      value={presetSearch}
                      onChange={(e) => setPresetSearch(e.target.value)}
                      placeholder="Search presets..."
                      className="w-full bg-transparent text-[10px] text-[var(--daw-text)] placeholder:text-[var(--daw-text-subtle)] focus:outline-none"
                    />
                  </div>
                  <div className="max-h-52 overflow-y-auto space-y-1.5 pr-0.5">
                    {ABLE_COMP_PRESET_CATEGORIES.map((cat) => {
                      const items = filteredPresets.filter((p) => p.category === cat);
                      if (items.length === 0) return null;
                      return (
                        <div key={cat} className="space-y-0.5">
                          <div className="px-1 text-[8px] font-semibold tracking-wider text-[var(--daw-text-subtle)] uppercase">
                            {cat}
                          </div>
                          {items.map((preset) => (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => handleApplyPreset(preset)}
                              className={`w-full text-left px-2 py-1 rounded transition-colors cursor-pointer ${
                                state.presetName === preset.name
                                  ? 'bg-[var(--daw-accent-soft)] text-[var(--daw-accent)]'
                                  : 'hover:bg-[var(--daw-control-hover-bg)] text-[var(--daw-text)]'
                              }`}
                            >
                              <div className="text-[9.5px] font-semibold leading-tight">
                                {preset.name}
                              </div>
                              <div className="text-[8px] text-[var(--daw-text-muted)] truncate">
                                {preset.description}
                              </div>
                            </button>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                </div>,
                document.body
              )}
          </div>

          <div
            className="flex items-center gap-0.5 px-1 py-[2px] rounded-[4px] bg-black/25 border border-white/[0.07]"
            title="Interactive 60 FPS Signal Simulator"
          >
            <Activity className="w-2.5 h-2.5 text-[var(--daw-accent)] shrink-0" />
            <select
              aria-label="Signal Simulator Source"
              data-testid="ablecomp-signal-select"
              value={state.signalSource}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => updateState({ signalSource: e.target.value as AbleCompSignalSource })}
              className="bg-transparent text-[8px] font-mono text-[var(--daw-text-muted)] focus:outline-none cursor-pointer max-w-[66px]"
            >
              {ABLE_COMP_SIGNAL_SOURCES.map((src) => (
                <option key={src.id} value={src.id} className="bg-[var(--daw-surface)]">
                  {src.shortLabel}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            data-testid="fx-comp-open-able-comp-pro-btn"
            onClick={(e) => {
              e.stopPropagation();
              toggleRackExpand();
            }}
            className="px-1.5 py-[2px] rounded-[4px] bg-[var(--daw-accent-soft)] hover:bg-[var(--daw-accent)] text-[var(--daw-accent)] hover:text-[var(--daw-accent-ink)] text-[8px] font-mono font-bold flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap shrink-0"
            title={
              isExpanded
                ? 'Switch to Compact In-Rack View'
                : 'Expand AbleComp Pro Studio View inside FX Rack'
            }
          >
            {isExpanded ? <Minimize2 className="w-2.5 h-2.5" /> : <Maximize2 className="w-2.5 h-2.5" />}
            <span>{isExpanded ? 'Compact' : 'Expand'}</span>
          </button>
        </div>
      </div>

      {/* 2. UPPER TIER: RECESSED DIGITAL GLASS ANALYZER + VERTICAL LADDER METERS */}
      <div className="relative bg-[#070a0d] border-b border-black/80 shadow-[inset_0_2px_8px_rgba(0,0,0,0.8)]">
        {isExpanded && (
          <div className="px-2.5 py-0.5 bg-black/50 border-b border-white/[0.06] flex items-center justify-between gap-2 text-[8px] font-mono">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  updateState({ bayPane: 'split' });
                }}
                className={`cursor-pointer transition-colors ${
                  bayPane === 'split'
                    ? 'text-[var(--daw-accent)] font-bold'
                    : 'text-[#8ea298] hover:text-white'
                }`}
              >
                Transfer Curve
              </button>
              <span className="text-white/20">·</span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  updateState({ bayPane: 'sc' });
                }}
                className={`cursor-pointer transition-colors ${
                  bayPane === 'sc'
                    ? 'text-[var(--daw-accent)] font-bold'
                    : 'text-[#8ea298] hover:text-white'
                }`}
              >
                SC EQ ({formatHzCompact(state.scHpfHz)})
              </button>
            </div>

            <div className="flex items-center gap-2 tabular-nums text-[#95a89f]">
              <span>
                Peak <strong className="text-[#fb7185]">-{hud.peakGrDb.toFixed(1)} dB</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Crest <strong className="text-[var(--daw-accent)]">{hud.crestDb.toFixed(1)} dB</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                DR <strong className="text-[#d6e0db]">{hud.drDb.toFixed(1)}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-[var(--daw-accent)]">{state.oversampling}</span>
            </div>
          </div>
        )}

        <canvas
          ref={mainCanvasRef}
          data-testid="ablecomp-rack-canvas"
          style={{ height: analyzerHeightPx }}
          onPointerDown={(e) => {
            e.stopPropagation();
            const m = getCanvasPaneMetrics(e.clientX, e.clientY);
            if (!m) return;
            if (m.px <= m.leftPaneW) {
              if (isExpanded && bayPane === 'sc') {
                const p1L = 8;
                const p1W = m.leftPaneW - 16;
                const clickHz = logNormToHz(Math.max(0, Math.min(1, (m.px - p1L) / p1W)));
                const dHpf = Math.abs(Math.log2(clickHz) - Math.log2(state.scHpfHz));
                const dLpf = Math.abs(Math.log2(clickHz) - Math.log2(state.scLpfHz));
                setDraggingScNode(dHpf <= dLpf ? 'hpf' : 'lpf');
              } else {
                setDraggingTransferNode('threshold');
              }
            } else if (isOtt && m.px > m.leftPaneW && m.px < m.leftPaneW + m.centerPaneW) {
              const p2L = m.leftPaneW + 8;
              const p2W = m.centerPaneW - 16;
              const clickHz = logNormToHz(Math.max(0, Math.min(1, (m.px - p2L) / p2W)));
              const dLow = Math.abs(Math.log2(clickHz) - Math.log2(state.ottLowMidHz));
              const dHigh = Math.abs(Math.log2(clickHz) - Math.log2(state.ottMidHighHz));
              setDraggingCrossover(dLow <= dHigh ? 'lowMid' : 'midHigh');
            }
          }}
          onDoubleClick={(e) => {
            e.stopPropagation();
            const m = getCanvasPaneMetrics(e.clientX, e.clientY);
            if (m && m.px <= m.leftPaneW) {
              updateState({
                thresholdDb: styleMeta.defaultThresholdDb,
                ratio: styleMeta.defaultRatio,
              });
            } else {
              toggleRackExpand();
            }
          }}
          className="w-full block cursor-crosshair"
          title="Drag Transfer Curve node · Double-click curve to reset or analyzer to Expand/Compact"
        />

        {/* Slim Resize Seam */}
        <div
          onPointerDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            resizeHeightStartRef.current = { y: e.clientY, h: analyzerHeightPx };
            setResizingHeight(true);
          }}
          className="h-1 w-full bg-white/[0.02] hover:bg-[var(--daw-accent-soft)] cursor-ns-resize transition-colors"
          title="Drag vertically to resize analyzer bay height"
        />
      </div>

      {/* 3. LOWER TIER: 2D-REALISTIC BRUSHED HARDWARE CONSOLE (VU METERS + PRECISION KNOBS) */}
      <div
        className="relative px-2.5 py-2 transition-colors"
        style={faceplateStyle}
      >
        {/* Subtle Pulsar-Inspired Central Taper Accent */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 w-[38%] opacity-25"
          style={{
            background: `linear-gradient(180deg, ${hexToRgba(accent, 0.22)} 0%, ${hexToRgba(accent, 0.04)} 100%)`,
            clipPath: 'polygon(0% 0%, 100% 0%, 82% 100%, 18% 100%)',
          }}
        />

        {!isExpanded ? (
          /* COMPACT HARDWARE CONSOLE: [BACKLIT VU] + [5 PRECISION KNOBS] + [WALNUT MIX & SWITCHES] */
          <div className="relative z-10 flex items-center justify-between gap-2">
            <HardwareVuMeter
              compact
              label="GR"
              accentColor={accent}
              bypassed={effectiveState.bypassed}
              needleRef={vuMonoNeedleRef}
            />

            <div className="flex items-center justify-around flex-1 gap-1 px-1 border-x border-white/[0.06]">
              <AbleCompRotaryKnob
                compact
                variant="fluted"
                size={31}
                label="THR"
                value={state.thresholdDb}
                min={-60}
                max={0}
                step={0.5}
                defaultValue={styleMeta.defaultThresholdDb}
                accentColor={accent}
                glowColor={accentRing}
                formatValue={(v) => `${v.toFixed(0)}dB`}
                onChange={(v) => updateState({ thresholdDb: v })}
              />
              <AbleCompRotaryKnob
                compact
                variant="fluted"
                size={31}
                label="RAT"
                value={state.ratio}
                min={1}
                max={20.5}
                step={0.1}
                defaultValue={styleMeta.defaultRatio}
                accentColor={accent}
                glowColor={accentRing}
                formatValue={(v) =>
                  isFet && state.allButtonsIn
                    ? 'ALL'
                    : v >= 20.2
                    ? '∞:1'
                    : `${v.toFixed(1)}`
                }
                onChange={(v) => updateState({ ratio: v })}
              />
              <AbleCompRotaryKnob
                compact
                variant="machined"
                size={31}
                label="ATK"
                value={state.attackMs}
                min={0.05}
                max={250}
                step={0.1}
                logarithmic
                defaultValue={styleMeta.defaultAttackMs}
                accentColor={dawTheme.accent2}
                glowColor={accentRing}
                formatValue={(v) => (v < 1 ? `${v.toFixed(1)}` : `${Math.round(v)}m`)}
                onChange={(v) => updateState({ attackMs: v })}
              />
              <AbleCompRotaryKnob
                compact
                variant="machined"
                size={31}
                label="REL"
                value={state.releaseMs}
                min={5}
                max={2500}
                step={5}
                logarithmic
                defaultValue={styleMeta.defaultReleaseMs}
                accentColor={dawTheme.accent2}
                glowColor={accentRing}
                badgeLabel="A"
                badgeActive={state.autoRelease}
                onToggleBadge={() => updateState({ autoRelease: !state.autoRelease })}
                formatValue={(v) => (state.autoRelease ? 'AUTO' : `${Math.round(v)}`)}
                onChange={(v) => updateState({ releaseMs: v })}
              />
              <AbleCompRotaryKnob
                compact
                variant="fluted"
                size={31}
                label="KNEE"
                value={state.kneeDb}
                min={0}
                max={24}
                step={0.5}
                defaultValue={styleMeta.defaultKneeDb}
                accentColor={accent}
                glowColor={accentRing}
                formatValue={(v) => `${v.toFixed(0)}dB`}
                onChange={(v) => updateState({ kneeDb: v })}
              />
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <AbleCompRotaryKnob
                compact
                variant="mix"
                size={34}
                label="MIX"
                value={state.mixPct}
                min={0}
                max={100}
                step={1}
                defaultValue={100}
                accentColor={accent}
                glowColor={accentRing}
                formatValue={(v) => `${Math.round(v)}%`}
                onChange={(v) => updateState({ mixPct: Math.round(v) })}
              />

              <div className="flex flex-col gap-1 text-[7.5px] font-mono shrink-0">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    updateState({ autoGain: !state.autoGain });
                  }}
                  className={`px-1.5 py-[2px] rounded-[3px] border cursor-pointer leading-none flex items-center gap-1 whitespace-nowrap ${
                    state.autoGain
                      ? 'bg-black/45 border-[var(--daw-accent-ring)] text-[var(--daw-accent)] font-bold'
                      : 'bg-black/25 border-white/[0.08] text-[var(--daw-text-subtle)]'
                  }`}
                  title={`Auto-Gain Compensation (${autoGainDb >= 0 ? `+${autoGainDb}` : autoGainDb} dB)`}
                >
                  <span>AUTO</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    updateState({ scHpfHz: state.scHpfHz > 40 ? 25 : 100 });
                  }}
                  className={`px-1.5 py-[2px] rounded-[3px] border cursor-pointer leading-none whitespace-nowrap ${
                    state.scHpfHz > 40
                      ? 'bg-black/45 border-[var(--daw-accent-ring)] text-[var(--daw-accent)] font-bold'
                      : 'bg-black/25 border-white/[0.08] text-[var(--daw-text-subtle)]'
                  }`}
                  title="Toggle 100 Hz Sidechain High-Pass Filter"
                >
                  SC {state.scHpfHz > 40 ? `${Math.round(state.scHpfHz)}` : 'OFF'}
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* EXPANDED HARDWARE CONSOLE: PULSAR DUAL-VU SYMMETRY + FOREST-STEEL KNOBS */
          <div className="relative z-10 space-y-2.5">
            {/* Upper Hardware Console Row: [VU L] — [Center Badge + Walnut Mix + Switches] — [VU R] */}
            <div className="flex items-center justify-between gap-3 pb-2 border-b border-white/[0.07]">
              <HardwareVuMeter
                label="VU  L"
                accentColor={accent}
                bypassed={effectiveState.bypassed}
                needleRef={vuLeftNeedleRef}
              />

              {/* Centerpiece Console: Title + Walnut Wet/Dry Dial + Hardware Switches */}
              <div className="flex items-center justify-center gap-4 flex-1 min-w-0">
                <AbleCompRotaryKnob
                  testId="ablecomp-knob-mix"
                  variant="mix"
                  size={48}
                  label="Wet / Dry"
                  value={state.mixPct}
                  min={0}
                  max={100}
                  step={1}
                  defaultValue={100}
                  accentColor={accent}
                  glowColor={accentRing}
                  formatValue={(v) => `${Math.round(v)}%`}
                  onChange={(v) => updateState({ mixPct: Math.round(v) })}
                />

                <div className="flex flex-col gap-1.5 min-w-[138px]">
                  <div className="flex items-center justify-between gap-2 text-[8.5px] font-mono">
                    <span className="font-bold tracking-[0.12em] uppercase text-[var(--daw-text)]">
                      AbleComp
                    </span>
                    <span className="text-[var(--daw-text-muted)] tabular-nums">
                      {styleMeta.label}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-1 text-[8px] font-mono">
                    <button
                      type="button"
                      data-testid="ablecomp-autogain-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        updateState({ autoGain: !state.autoGain });
                      }}
                      className={`px-1.5 py-1 rounded-[3px] border cursor-pointer flex items-center justify-between gap-1 whitespace-nowrap ${
                        state.autoGain
                          ? 'bg-black/45 border-[var(--daw-accent-ring)] text-[var(--daw-accent)] font-bold'
                          : 'bg-black/25 border-white/[0.08] text-[var(--daw-text-subtle)]'
                      }`}
                    >
                      <span>Auto Gain</span>
                      <span className="tabular-nums">
                        {autoGainDb >= 0 ? `+${autoGainDb.toFixed(1)}` : autoGainDb.toFixed(1)}
                      </span>
                    </button>

                    <button
                      type="button"
                      data-testid="ablecomp-sc-drawer-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        updateState({ scDrawerOpen: !state.scDrawerOpen });
                      }}
                      className={`px-1.5 py-1 rounded-[3px] border cursor-pointer flex items-center justify-center gap-1 whitespace-nowrap ${
                        state.scDrawerOpen
                          ? 'bg-black/45 border-[var(--daw-accent-ring)] text-[var(--daw-accent)] font-bold'
                          : 'bg-black/25 border-white/[0.08] text-[var(--daw-text-muted)]'
                      }`}
                    >
                      <Sliders className="w-2.5 h-2.5" />
                      <span>SC / M-S</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1 text-[8px] font-mono">
                    <button
                      type="button"
                      data-testid="ablecomp-ab-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleAbSlot();
                      }}
                      className="flex-1 px-1.5 py-0.5 rounded-[3px] bg-black/30 border border-white/[0.08] text-[var(--daw-accent)] font-bold cursor-pointer whitespace-nowrap"
                      title="Compare Slot A / B"
                    >
                      Slot {activeSlot}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onCopyAToB();
                      }}
                      className="px-1.5 py-0.5 rounded-[3px] bg-black/30 border border-white/[0.08] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] cursor-pointer"
                      title="Copy A→B"
                    >
                      <Copy className="w-2.5 h-2.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onChangeState(
                          createDefaultAbleCompProState({
                            rackViewMode: 'expanded',
                            rackWidthPx: cardWidthPx,
                            analyzerHeightPx,
                            signalSource: state.signalSource,
                          })
                        );
                      }}
                      className="px-1.5 py-0.5 rounded-[3px] bg-black/30 border border-white/[0.08] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] cursor-pointer"
                      title="Reset to defaults"
                    >
                      <RotateCcw className="w-2.5 h-2.5" />
                    </button>
                  </div>
                </div>
              </div>

              <HardwareVuMeter
                label="VU  R"
                accentColor={accent}
                bypassed={effectiveState.bypassed}
                needleRef={vuRightNeedleRef}
              />
            </div>

            {/* Lower Hardware Knob Deck: 7 Calibrated Rotary Controls */}
            <div className="flex items-center justify-around gap-1 pt-0.5">
              <AbleCompRotaryKnob
                testId="ablecomp-knob-threshold"
                variant="fluted"
                size={42}
                label="Threshold"
                value={state.thresholdDb}
                min={-60}
                max={0}
                step={0.1}
                defaultValue={styleMeta.defaultThresholdDb}
                accentColor={accent}
                glowColor={accentRing}
                formatValue={(v) => `${v.toFixed(1)} dB`}
                onChange={(v) => updateState({ thresholdDb: v })}
              />
              <AbleCompRotaryKnob
                testId="ablecomp-knob-ratio"
                variant="fluted"
                size={42}
                label="Ratio"
                value={state.ratio}
                min={1}
                max={20.5}
                step={0.1}
                defaultValue={styleMeta.defaultRatio}
                accentColor={accent}
                glowColor={accentRing}
                badgeLabel={isFet && state.allButtonsIn ? 'ALL' : state.ratio >= 20.2 ? '∞:1' : undefined}
                badgeActive={isFet && state.allButtonsIn}
                onToggleBadge={isFet ? () => updateState({ allButtonsIn: !state.allButtonsIn }) : undefined}
                formatValue={(v) =>
                  isFet && state.allButtonsIn ? 'ALL' : v >= 20.2 ? '∞:1' : `${v.toFixed(1)}:1`
                }
                onChange={(v) => updateState({ ratio: v })}
              />
              <AbleCompRotaryKnob
                testId="ablecomp-knob-knee"
                variant="fluted"
                size={42}
                label="Knee"
                value={state.kneeDb}
                min={0}
                max={24}
                step={0.5}
                defaultValue={styleMeta.defaultKneeDb}
                accentColor={dawTheme.accent2}
                glowColor={accentRing}
                formatValue={(v) => (v <= 0.4 ? 'Hard' : `${v.toFixed(1)} dB`)}
                onChange={(v) => updateState({ kneeDb: v })}
              />
              <div className="w-[1px] h-10 bg-white/[0.07]" />
              <AbleCompRotaryKnob
                testId="ablecomp-knob-attack"
                variant="machined"
                size={42}
                label="Attack"
                value={state.attackMs}
                min={0.05}
                max={250}
                step={0.1}
                logarithmic
                defaultValue={styleMeta.defaultAttackMs}
                accentColor={accent}
                glowColor={accentRing}
                formatValue={(v) => (v < 1 ? `${v.toFixed(2)} ms` : `${v.toFixed(1)} ms`)}
                onChange={(v) => updateState({ attackMs: v })}
              />
              <AbleCompRotaryKnob
                testId="ablecomp-knob-release"
                variant="machined"
                size={42}
                label="Release"
                value={state.releaseMs}
                min={5}
                max={2500}
                step={1}
                logarithmic
                defaultValue={styleMeta.defaultReleaseMs}
                accentColor={dawTheme.accent2}
                glowColor={accentRing}
                badgeLabel="Auto"
                badgeActive={state.autoRelease}
                onToggleBadge={() => updateState({ autoRelease: !state.autoRelease })}
                formatValue={(v) => (state.autoRelease ? `A·${Math.round(v)}` : `${Math.round(v)} ms`)}
                onChange={(v) => updateState({ releaseMs: v })}
              />
              <div className="w-[1px] h-10 bg-white/[0.07]" />
              <AbleCompRotaryKnob
                testId="ablecomp-knob-makeup"
                variant="machined"
                size={42}
                label="Output"
                value={state.makeupGainDb}
                min={-12}
                max={24}
                step={0.1}
                bipolar
                defaultValue={2.0}
                accentColor={accent}
                glowColor={accentRing}
                formatValue={(v) => `${v >= 0 ? `+${v.toFixed(1)}` : v.toFixed(1)} dB`}
                onChange={(v) => updateState({ makeupGainDb: v })}
              />
              <AbleCompRotaryKnob
                testId="ablecomp-knob-range"
                variant="fluted"
                size={42}
                label="Range"
                value={state.rangeDb}
                min={-48}
                max={0}
                step={0.5}
                defaultValue={-32}
                accentColor="#fb7185"
                glowColor="rgba(251, 113, 133, 0.35)"
                formatValue={(v) => (v >= -0.2 ? 'Off' : `${v.toFixed(0)} dB`)}
                onChange={(v) => updateState({ rangeDb: v })}
              />
            </div>

            {/* Forest-Steel Inspired 3-Band OTT Console Row */}
            {isOtt && (
              <div
                data-testid="ablecomp-ott-visualizer"
                className="pt-2 border-t border-white/[0.07] grid grid-cols-12 gap-2 items-center"
              >
                {(
                  [
                    { key: 'low' as const, label: 'LOW / ROOT', col: '#57d99f', up: hud.lowUpPct, dn: hud.lowDownPct },
                    { key: 'mid' as const, label: 'MID / BODY', col: '#f59e0b', up: hud.midUpPct, dn: hud.midDownPct },
                    { key: 'high' as const, label: 'HIGH / AIR', col: '#38bdf8', up: hud.highUpPct, dn: hud.highDownPct },
                  ] as const
                ).map((band) => {
                  const cfg = state.ottBands[band.key];
                  return (
                    <div
                      key={band.key}
                      className="col-span-3 px-2 py-1 rounded-[4px] bg-black/25 border border-white/[0.06] space-y-1"
                    >
                      <div className="flex items-center justify-between gap-1 text-[8px] font-mono">
                        <span className="font-bold tracking-wide" style={{ color: band.col }}>
                          {band.label}
                        </span>
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              updateState({
                                ottBands: {
                                  ...state.ottBands,
                                  [band.key]: { ...cfg, solo: !cfg.solo },
                                },
                              });
                            }}
                            className={`px-1 rounded-[2px] text-[7.5px] font-bold cursor-pointer ${
                              cfg.solo
                                ? 'bg-[var(--daw-accent-soft)] text-[var(--daw-accent)]'
                                : 'text-[var(--daw-text-subtle)] hover:text-white'
                            }`}
                          >
                            S
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              updateState({
                                ottBands: {
                                  ...state.ottBands,
                                  [band.key]: { ...cfg, mute: !cfg.mute },
                                },
                              });
                            }}
                            className={`px-1 rounded-[2px] text-[7.5px] font-bold cursor-pointer ${
                              cfg.mute
                                ? 'bg-rose-500/25 text-rose-300'
                                : 'text-[var(--daw-text-subtle)] hover:text-white'
                            }`}
                          >
                            M
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 text-[7.5px] font-mono text-[#7dd3fc]">
                        <span className="w-4">UP</span>
                        <div className="flex-1 h-1 rounded-full bg-black/50 overflow-hidden">
                          <div className="h-full bg-[#38bdf8]" style={{ width: `${cfg.mute ? 0 : band.up}%` }} />
                        </div>
                      </div>
                      <div className="flex items-center gap-1 text-[7.5px] font-mono text-[#fbbf24]">
                        <span className="w-4">DN</span>
                        <div className="flex-1 h-1 rounded-full bg-black/50 overflow-hidden">
                          <div className="h-full bg-[#f59e0b]" style={{ width: `${cfg.mute ? 0 : band.dn}%` }} />
                        </div>
                      </div>

                      <label className="flex items-center gap-1 text-[7.5px] font-mono text-[var(--daw-text-muted)]">
                        <span>Gain</span>
                        <input
                          type="range"
                          min={-12}
                          max={12}
                          step={0.5}
                          value={cfg.gainDb}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) =>
                            updateState({
                              ottBands: {
                                ...state.ottBands,
                                [band.key]: { ...cfg, gainDb: parseFloat(e.target.value) },
                              },
                            })
                          }
                          className="flex-1 h-1 accent-[var(--daw-accent)] cursor-pointer"
                        />
                        <span className="tabular-nums w-6 text-right">
                          {cfg.gainDb >= 0 ? `+${cfg.gainDb.toFixed(0)}` : cfg.gainDb.toFixed(0)}
                        </span>
                      </label>
                    </div>
                  );
                })}

                <div className="col-span-3 flex items-center justify-around gap-1">
                  <AbleCompRotaryKnob
                    compact
                    variant="machined"
                    size={30}
                    label="UP %"
                    value={state.ottUpwardPct}
                    min={0}
                    max={100}
                    step={1}
                    defaultValue={58}
                    accentColor="#38bdf8"
                    glowColor="rgba(56, 189, 248, 0.35)"
                    formatValue={(v) => `${Math.round(v)}%`}
                    onChange={(v) => updateState({ ottUpwardPct: Math.round(v) })}
                  />
                  <AbleCompRotaryKnob
                    compact
                    variant="machined"
                    size={30}
                    label="DN %"
                    value={state.ottDownwardPct}
                    min={0}
                    max={100}
                    step={1}
                    defaultValue={68}
                    accentColor="#f59e0b"
                    glowColor="rgba(245, 158, 11, 0.35)"
                    formatValue={(v) => `${Math.round(v)}%`}
                    onChange={(v) => updateState({ ottDownwardPct: Math.round(v) })}
                  />
                  <AbleCompRotaryKnob
                    compact
                    variant="fluted"
                    size={30}
                    label="TIME"
                    value={state.ottTimePct}
                    min={10}
                    max={250}
                    step={1}
                    defaultValue={100}
                    accentColor={accent}
                    glowColor={accentRing}
                    formatValue={(v) => `${Math.round(v)}%`}
                    onChange={(v) => updateState({ ottTimePct: Math.round(v) })}
                  />
                </div>
              </div>
            )}

            {/* Collapsible Sidechain EQ, Stereo / Mid-Side & Oversampling Strip */}
            {state.scDrawerOpen && (
              <div
                ref={scDrawerRef}
                data-testid="ablecomp-sc-drawer"
                className="pt-2 border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-2 text-[8.5px] font-mono"
              >
                <div className="flex items-center gap-1.5">
                  <span className="text-[var(--daw-text-muted)] tabular-nums">
                    HPF {formatHzCompact(state.scHpfHz)}
                  </span>
                  <input
                    type="range"
                    min={20}
                    max={1000}
                    step={5}
                    value={state.scHpfHz}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => updateState({ scHpfHz: parseInt(e.target.value, 10) })}
                    className="w-16 h-1 accent-[var(--daw-accent)] cursor-pointer"
                  />
                  <span className="text-[var(--daw-text-muted)] tabular-nums">
                    LPF {formatHzCompact(state.scLpfHz)}
                  </span>
                  <input
                    type="range"
                    min={1000}
                    max={20000}
                    step={100}
                    value={state.scLpfHz}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => updateState({ scLpfHz: parseInt(e.target.value, 10) })}
                    className="w-16 h-1 accent-[var(--daw-accent)] cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      updateState({ scExternal: !state.scExternal });
                    }}
                    className={`px-1.5 py-0.5 rounded-[3px] border cursor-pointer ${
                      state.scExternal
                        ? 'bg-black/45 border-[var(--daw-accent-ring)] text-[var(--daw-accent)]'
                        : 'bg-black/25 border-white/[0.08] text-[var(--daw-text-subtle)]'
                    }`}
                  >
                    Ext SC
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      updateState({ scAudition: !state.scAudition });
                    }}
                    className={`px-1.5 py-0.5 rounded-[3px] border flex items-center gap-0.5 cursor-pointer ${
                      state.scAudition
                        ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                        : 'bg-black/25 border-white/[0.08] text-[var(--daw-text-subtle)]'
                    }`}
                  >
                    <Headphones className="w-2.5 h-2.5" />
                    <span>Aud</span>
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  {(
                    [
                      { id: 'stereo', label: 'ST' },
                      { id: 'mid_only', label: 'MID' },
                      { id: 'side_only', label: 'SIDE' },
                      { id: 'ms_balance', label: 'M↔S' },
                    ] as { id: AbleCompStereoMode; label: string }[]
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        updateState({ stereoMode: m.id });
                      }}
                      className={`px-1.5 py-0.5 rounded-[3px] cursor-pointer ${
                        state.stereoMode === m.id
                          ? 'bg-white/[0.1] text-[var(--daw-accent)] font-bold'
                          : 'text-[var(--daw-text-subtle)] hover:text-[var(--daw-text)]'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                  <span className="text-[var(--daw-text-muted)] tabular-nums">
                    Link {state.stereoLinkPct}%
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={state.stereoLinkPct}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => updateState({ stereoLinkPct: parseInt(e.target.value, 10) })}
                    className="w-12 h-1 accent-[var(--daw-accent)] cursor-pointer"
                  />
                  {state.stereoMode === 'ms_balance' && (
                    <input
                      type="range"
                      min={-100}
                      max={100}
                      value={state.msBalancePct}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => updateState({ msBalancePct: parseInt(e.target.value, 10) })}
                      className="w-12 h-1 accent-[var(--daw-accent-2)] cursor-pointer"
                      title={`Mid↔Side Balance: ${state.msBalancePct}%`}
                    />
                  )}
                  <span className="text-[var(--daw-text-muted)] tabular-nums">
                    LA {state.lookaheadMs.toFixed(1)}ms
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={10}
                    step={0.5}
                    value={state.lookaheadMs}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => updateState({ lookaheadMs: parseFloat(e.target.value) })}
                    className="w-12 h-1 accent-[var(--daw-accent)] cursor-pointer"
                  />
                  <span className="text-[var(--daw-text-muted)] tabular-nums">
                    Hold {state.holdMs}ms
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={2}
                    value={state.holdMs}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => updateState({ holdMs: parseInt(e.target.value, 10) })}
                    className="w-12 h-1 accent-[var(--daw-accent)] cursor-pointer"
                  />
                </div>

                <div className="flex items-center gap-0.5">
                  {(['1x', '2x', '4x'] as AbleCompOversampling[]).map((os) => (
                    <button
                      key={os}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        updateState({ oversampling: os });
                      }}
                      className={`px-1.5 py-0.5 rounded-[3px] cursor-pointer ${
                        state.oversampling === os
                          ? 'bg-white/[0.1] text-[var(--daw-accent)] font-bold'
                          : 'text-[var(--daw-text-subtle)]'
                      }`}
                    >
                      {os}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right-Edge Horizontal Resize Grip Directly on the FX Rack Module */}
      <div
        data-testid="ablecomp-resize-width-handle"
        onPointerDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          resizeWidthStartRef.current = { x: e.clientX, w: cardWidthPx };
          setResizingWidth(true);
        }}
        className="absolute right-0 top-1 bottom-1 w-1.5 cursor-ew-resize group flex items-center justify-center z-20"
        title="Drag horizontally to resize AbleComp Pro module width inside FX Rack"
      >
        <div className="w-[2px] h-10 rounded-full bg-white/15 group-hover:bg-[var(--daw-accent)] transition-colors" />
      </div>
    </div>
  );
};
