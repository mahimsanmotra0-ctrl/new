import React, { useEffect, useRef } from 'react';
import type {
  AbleReelEnvelopeState,
  AbleReelFilterState,
  AbleReelFxModule,
  AbleReelLfoNode,
  AbleReelLfoState,
  AbleReelMasterScopeMode,
  AbleReelModCurvePoint,
  AbleReelModLink,
  AbleReelModSourceId,
  AbleReelOscState,
  AbleReelPreset,
  AbleReelRandomState,
  AbleReelSubNoiseState,
  AbleReelWavetableBank,
} from '../types/ableReelPro';
import {
  WT_HARMONIC_BINS,
  applyCurveTension,
  computeAbleReelTargetModulation,
  computeEnvelopeBreakpoints,
  computeSvfFrequencyResponse,
  evaluateEnvelopeAtTime,
  evaluateLfoCurveAtPhase,
  evaluateRandomAtTime,
  evaluateRemapCurve,
  evaluateWavetableFrame,
  harmonicsToSamples,
  resolveWavetableBank,
  samplesToHarmonics,
} from '../utils/ableReelPro';

export interface ActiveSimVoice {
  id: number;
  pitch: number;
  velocity: number;
  startedAtMs: number;
  releasedAtMs: number | null;
}

export interface AbleReelSimSnapshot {
  timeSec: number;
  sourceValues: Record<AbleReelModSourceId, number>;
  activeVoices: ActiveSimVoice[];
  lfoPhases: [number, number, number, number];
  peakL: number;
  peakR: number;
  lufs: number;
}

export interface AbleReelCanvasTheme {
  isLight: boolean;
  accentA: string;
  accentB: string;
  accentWarm: string;
  accentMint: string;
  gridLine: string;
  hudText: string;
  hudMuted: string;
  nodeFill: string;
  playheadDot: string;
  ghostStroke: string;
}

export const DEFAULT_REEL_CANVAS_THEME: AbleReelCanvasTheme = {
  isLight: false,
  accentA: '#38bdf8',
  accentB: '#a78bfa',
  accentWarm: '#f59e0b',
  accentMint: '#57d99f',
  gridLine: 'rgba(255,255,255,0.05)',
  hudText: 'rgba(226, 238, 248, 0.80)',
  hudMuted: 'rgba(156, 176, 196, 0.78)',
  nodeFill: '#070b11',
  playheadDot: '#ffffff',
  ghostStroke: 'rgba(255,255,255,0.22)',
};

type FrameRegisterFn = (cb: (snap: AbleReelSimSnapshot) => void) => () => void;

function setupCanvasDpr(canvas: HTMLCanvasElement): {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
} | null {
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(10, Math.round(rect.width));
  const h = Math.max(10, Math.round(rect.height));
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const targetW = Math.round(w * dpr);
  const targetH = Math.round(h * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

// ============================================================================
// 1. 3-MODE 256-FRAME WAVETABLE CANVAS (3D ISOMETRIC / 2D WAVE / HARMONICS)
// ============================================================================

export const WavetableCanvas: React.FC<{
  osc: AbleReelOscState;
  otherOscSamples?: number[];
  bank: AbleReelWavetableBank;
  accentColor: string;
  modLinks: AbleReelModLink[];
  registerFrame: FrameRegisterFn;
  onScrubWtPos?: (wtPos: number) => void;
  testId?: string;
  theme?: AbleReelCanvasTheme;
}> = ({
  osc,
  otherOscSamples,
  bank,
  accentColor,
  modLinks,
  registerFrame,
  onScrubWtPos,
  testId,
  theme = DEFAULT_REEL_CANVAS_THEME,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef({ osc, otherOscSamples, bank, accentColor, modLinks, theme });
  propsRef.current = { osc, otherOscSamples, bank, accentColor, modLinks, theme };

  useEffect(() => {
    const draw = (snap: AbleReelSimSnapshot) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const box = setupCanvasDpr(canvas);
      if (!box) return;
      const { ctx, w, h } = box;
      const { osc: curOsc, otherOscSamples: fmSrc, bank: curBank, accentColor: col, modLinks: links, theme: t } =
        propsRef.current;

      ctx.clearRect(0, 0, w, h);

      const posTarget = curOsc.id === 'oscA' ? 'oscA_wtPos' : 'oscB_wtPos';
      const warpTarget = curOsc.id === 'oscA' ? 'oscA_warp' : 'oscB_warp';
      const modPos = computeAbleReelTargetModulation(
        curOsc.wtPos / 255,
        posTarget,
        links,
        snap.sourceValues
      );
      const modWarp = computeAbleReelTargetModulation(
        curOsc.warpAmount / 100,
        warpTarget,
        links,
        snap.sourceValues
      );

      const livePos = modPos.liveNorm * 255;
      const liveWarp = modWarp.liveNorm * 100;

      // Subtle calibration hairline grid
      ctx.strokeStyle = t.gridLine;
      ctx.lineWidth = 1;
      for (let gx = 1; gx < 4; gx++) {
        const x = (w * gx) / 4;
        ctx.beginPath();
        ctx.moveTo(x, 4);
        ctx.lineTo(x, h - 4);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(4, h / 2);
      ctx.lineTo(w - 4, h / 2);
      ctx.stroke();

      const activeEval = evaluateWavetableFrame(
        curBank,
        livePos,
        curOsc.warpMode,
        liveWarp,
        fmSrc
      );

      if (curOsc.visualMode === '3d') {
        const sliceCount = 13;
        const padX = 14;
        const baseY = h * 0.58;
        const waveW = w - padX * 2 - 26;
        const amp = h * 0.19;

        for (let s = sliceCount - 1; s >= 0; s--) {
          const offsetFrames = (s - 6) * 12;
          const fPos = Math.max(0, Math.min(255, livePos + offsetFrames));
          const evalSlice =
            s === 6
              ? activeEval
              : evaluateWavetableFrame(curBank, fPos, curOsc.warpMode, liveWarp * 0.85, fmSrc);
          const depthShiftX = (sliceCount - 1 - s) * 1.9;
          const depthShiftY = (s - 6) * -2.9;
          const isFront = s === 6;

          ctx.beginPath();
          const len = evalSlice.samples.length;
          for (let i = 0; i < len; i++) {
            const x = padX + depthShiftX + (i / (len - 1)) * waveW;
            const y = baseY + depthShiftY - evalSlice.samples[i] * amp;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }

          if (isFront) {
            ctx.save();
            ctx.strokeStyle = col;
            ctx.lineWidth = 2.1;
            ctx.shadowColor = col;
            ctx.shadowBlur = 10;
            ctx.stroke();
            ctx.restore();

            ctx.lineTo(padX + depthShiftX + waveW, baseY + depthShiftY);
            ctx.lineTo(padX + depthShiftX, baseY + depthShiftY);
            ctx.closePath();
            const g3d = ctx.createLinearGradient(0, baseY - amp, 0, baseY + amp);
            g3d.addColorStop(0, `${col}26`);
            g3d.addColorStop(1, `${col}05`);
            ctx.fillStyle = g3d;
            ctx.fill();
          } else {
            const dist = Math.abs(s - 6) / 6;
            ctx.strokeStyle = col;
            ctx.globalAlpha = 0.08 + (1 - dist) * 0.22;
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.globalAlpha = 1;
          }
        }
      } else if (curOsc.visualMode === '2d') {
        const padX = 10;
        const waveW = w - padX * 2;
        const amp = h * 0.36;
        const phaseShift = ((curOsc.phase / 360) + (snap.activeVoices.length > 0 ? snap.timeSec * 0.45 : 0)) % 1;

        // Static base ghost curve when modulated
        if (Math.abs(livePos - curOsc.wtPos) > 1.5 || Math.abs(liveWarp - curOsc.warpAmount) > 1.5) {
          const baseEval = evaluateWavetableFrame(curBank, curOsc.wtPos, curOsc.warpMode, curOsc.warpAmount, fmSrc);
          ctx.beginPath();
          const len = baseEval.samples.length;
          for (let i = 0; i < len; i++) {
            const x = padX + (i / (len - 1)) * waveW;
            const y = h / 2 - baseEval.samples[i] * amp;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = t.ghostStroke;
          ctx.setLineDash([3, 3]);
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // Glow fill + crisp live waveform
        const len = activeEval.samples.length;
        const shiftIdx = Math.floor(phaseShift * len);
        ctx.beginPath();
        for (let i = 0; i < len; i++) {
          const idx = (i + shiftIdx) % len;
          const x = padX + (i / (len - 1)) * waveW;
          const y = h / 2 - activeEval.samples[idx] * amp;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.save();
        ctx.strokeStyle = col;
        ctx.lineWidth = 2.2;
        ctx.shadowColor = col;
        ctx.shadowBlur = 10;
        ctx.stroke();
        ctx.restore();

        // Gradient fill under wave
        ctx.lineTo(padX + waveW, h / 2);
        ctx.lineTo(padX, h / 2);
        ctx.closePath();
        const grad = ctx.createLinearGradient(0, h * 0.14, 0, h * 0.86);
        grad.addColorStop(0, `${col}2e`);
        grad.addColorStop(0.5, `${col}05`);
        grad.addColorStop(1, `${col}24`);
        ctx.fillStyle = grad;
        ctx.fill();
      } else {
        // Harmonic Spectrum Bars (1st .. 64th partial)
        const bins = WT_HARMONIC_BINS;
        const padX = 8;
        const barAreaW = w - padX * 2;
        const barW = Math.max(1.5, barAreaW / bins - 1);
        for (let b = 0; b < bins; b++) {
          const mag = activeEval.harmonics[b] ?? 0;
          const barH = Math.max(1.5, mag * (h - 14));
          const x = padX + (b / bins) * barAreaW;
          const y = h - 6 - barH;
          ctx.fillStyle = b === 0 ? t.playheadDot : col;
          ctx.globalAlpha = 0.25 + mag * 0.75;
          ctx.fillRect(x, y, barW, barH);
        }
        ctx.globalAlpha = 1;
      }

      // Bottom Unison Voice Spread Fan (visualizes unisonVoices + detuneSpread + stereoWidth)
      const uniN = Math.max(1, Math.min(16, curOsc.unisonVoices));
      const detSpread = (curOsc.detuneSpread / 100) * (0.25 + 0.75 * (curOsc.stereoWidth / 100));
      const fanCenterX = w / 2;
      const fanMaxW = Math.max(10, w * 0.38 * detSpread);
      ctx.fillStyle = t.isLight ? 'rgba(15, 26, 20, 0.05)' : 'rgba(255,255,255,0.04)';
      ctx.fillRect(0, h - 8, w, 8);
      for (let v = 0; v < uniN; v++) {
        const normOffset = uniN === 1 ? 0 : (v / (uniN - 1)) * 2 - 1;
        const vx = fanCenterX + normOffset * fanMaxW;
        const isCenter = Math.abs(normOffset) < 0.08;
        ctx.fillStyle = isCenter ? t.playheadDot : col;
        ctx.globalAlpha = isCenter ? 0.9 : 0.65;
        ctx.fillRect(vx - 1, h - 7, 2, 6);
      }
      ctx.globalAlpha = 1;

      // Corner HUD telemetry inside canvas
      ctx.fillStyle = t.hudText;
      ctx.font = '600 8.5px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText(`FRM ${Math.round(livePos).toString().padStart(3, '0')}/255`, 7, 11);
      const rightHud =
        curOsc.warpMode !== 'None'
          ? `${curOsc.warpMode} ${Math.round(liveWarp)}%`
          : `UNI ${uniN} · ${Math.round(curOsc.detuneSpread)}%`;
      const tw = ctx.measureText(rightHud).width;
      ctx.fillStyle = t.hudMuted;
      ctx.fillText(rightHud, w - tw - 7, 11);
    };

    return registerFrame(draw);
  }, [registerFrame]);

  const handlePointerScrub = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!onScrubWtPos || e.button !== 0) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const updateFromX = (clientX: number) => {
      const rect = canvas.getBoundingClientRect();
      const norm = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      onScrubWtPos(Math.round(norm * 255));
    };
    updateFromX(e.clientX);
    const onMove = (ev: PointerEvent) => updateFromX(ev.clientX);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <canvas
      ref={canvasRef}
      data-testid={testId}
      onPointerDown={handlePointerScrub}
      className="w-full h-[86px] rounded-md cursor-ew-resize block border"
      style={{
        backgroundColor: 'var(--reel-canvas-bg, rgba(6, 10, 16, 0.85))',
        borderColor: 'var(--reel-border, rgba(255, 255, 255, 0.08))',
      }}
      title="Drag horizontally to scrub Wavetable Position (0–255)"
    />
  );
};

// ============================================================================
// 2. INTERACTIVE SVF FILTER + LIVE PRE/POST SPECTRUM CANVAS
// ============================================================================

export const SvfFilterCanvas: React.FC<{
  filter: AbleReelFilterState;
  modLinks: AbleReelModLink[];
  registerFrame: FrameRegisterFn;
  onDragNode: (cutoffHz: number, resonance: number) => void;
  theme?: AbleReelCanvasTheme;
}> = ({ filter, modLinks, registerFrame, onDragNode, theme = DEFAULT_REEL_CANVAS_THEME }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef({ filter, modLinks, theme });
  propsRef.current = { filter, modLinks, theme };

  useEffect(() => {
    const draw = (snap: AbleReelSimSnapshot) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const box = setupCanvasDpr(canvas);
      if (!box) return;
      const { ctx, w, h } = box;
      const { filter: f, modLinks: links, theme: t } = propsRef.current;

      ctx.clearRect(0, 0, w, h);

      const minLog = Math.log10(20);
      const maxLog = Math.log10(20000);
      const logToX = (hz: number) =>
        ((Math.log10(Math.max(20, Math.min(20000, hz))) - minLog) / (maxLog - minLog)) * w;

      // Grid frequency markers (100Hz, 1kHz, 10kHz) + horizontal 0dB / -12dB lines
      ctx.strokeStyle = t.gridLine;
      ctx.lineWidth = 1;
      for (const hz of [100, 1000, 10000]) {
        const gx = logToX(hz);
        ctx.beginPath();
        ctx.moveTo(gx, 4);
        ctx.lineTo(gx, h - 4);
        ctx.stroke();
      }
      for (const gy of [0.35, 0.68]) {
        ctx.beginPath();
        ctx.moveTo(4, h * gy);
        ctx.lineTo(w - 4, h * gy);
        ctx.stroke();
      }

      const cutNorm = (Math.log10(Math.max(20, f.cutoffHz)) - minLog) / (maxLog - minLog);
      const modCut = computeAbleReelTargetModulation(
        cutNorm,
        'filter_cutoff',
        links,
        snap.sourceValues
      );
      const modRes = computeAbleReelTargetModulation(
        f.resonance / 100,
        'filter_res',
        links,
        snap.sourceValues
      );
      const liveCutHz = Math.pow(10, minLog + modCut.liveNorm * (maxLog - minLog));
      const liveRes = modRes.liveNorm * 100;

      const baseCurve = computeSvfFrequencyResponse(f, 84);
      const liveCurve = computeSvfFrequencyResponse(
        { ...f, cutoffHz: liveCutHz, resonance: liveRes },
        84
      );

      // Live Pre/Post FFT spectrum bars behind filter curve
      const voiceEnergy = snap.activeVoices.length > 0 ? 0.85 : 0.28;
      const barCount = 52;
      const bw = w / barCount;
      for (let i = 0; i < barCount; i++) {
        const normX = i / (barCount - 1);
        const curveIdx = Math.min(liveCurve.length - 1, Math.round(normX * (liveCurve.length - 1)));
        const preSpec =
          (0.25 + 0.55 * Math.pow(1 - normX * 0.72, 1.4)) *
          (0.65 + 0.35 * Math.sin(snap.timeSec * 6.2 + i * 0.65)) *
          voiceEnergy;
        const postSpec = preSpec * liveCurve[curveIdx];

        ctx.fillStyle = t.isLight ? 'rgba(30, 48, 38, 0.12)' : 'rgba(148, 163, 184, 0.13)';
        ctx.fillRect(i * bw + 1, h - preSpec * (h * 0.78), Math.max(1, bw - 2), preSpec * (h * 0.78));

        ctx.fillStyle = f.enabled ? `${t.accentA}44` : 'rgba(148,163,184,0.15)';
        ctx.fillRect(i * bw + 1, h - postSpec * (h * 0.78), Math.max(1, bw - 2), postSpec * (h * 0.78));
      }

      // Ghost animated modulated curve if modulated
      if (modCut.activeLinks.length > 0 || modRes.activeLinks.length > 0) {
        ctx.beginPath();
        liveCurve.forEach((m, idx) => {
          const x = (idx / (liveCurve.length - 1)) * w;
          const y = h - 7 - m * (h - 16);
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.strokeStyle = `${t.accentB}b5`;
        ctx.setLineDash([4, 3]);
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Primary glowing SVF curve + translucent area fill
      ctx.beginPath();
      baseCurve.forEach((m, idx) => {
        const x = (idx / (baseCurve.length - 1)) * w;
        const y = h - 7 - m * (h - 16);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.save();
      ctx.strokeStyle = f.enabled ? t.accentA : '#64748b';
      ctx.lineWidth = 2;
      if (f.enabled) {
        ctx.shadowColor = t.accentA;
        ctx.shadowBlur = 9;
      }
      ctx.stroke();
      ctx.restore();

      ctx.lineTo(w, h - 7);
      ctx.lineTo(0, h - 7);
      ctx.closePath();
      const svfGrad = ctx.createLinearGradient(0, 8, 0, h - 7);
      svfGrad.addColorStop(0, f.enabled ? `${t.accentA}2b` : 'rgba(148,163,184,0.06)');
      svfGrad.addColorStop(1, `${t.accentA}03`);
      ctx.fillStyle = svfGrad;
      ctx.fill();

      // Axis frequency ticks + top-right live telemetry
      ctx.fillStyle = t.hudMuted;
      ctx.font = '600 8px ui-monospace, SFMono-Regular, monospace';
      for (const [hz, lbl] of [
        [100, '100'],
        [1000, '1k'],
        [10000, '10k'],
      ] as const) {
        ctx.fillText(lbl, logToX(hz) + 2, h - 3);
      }
      const hudTxt = `${f.cutoffHz >= 1000 ? `${(f.cutoffHz / 1000).toFixed(1)}kHz` : `${Math.round(f.cutoffHz)}Hz`} · Q ${Math.round(f.resonance)}%`;
      const htw = ctx.measureText(hudTxt).width;
      ctx.fillStyle = t.hudText;
      ctx.fillText(hudTxt, w - htw - 7, 11);

      // Draggable Cutoff / Resonance Node
      const nodeX = logToX(f.cutoffHz);
      const nodeY = Math.max(9, Math.min(h - 9, h - 10 - (f.resonance / 100) * (h - 20)));
      ctx.beginPath();
      ctx.arc(nodeX, nodeY, 5, 0, Math.PI * 2);
      ctx.fillStyle = t.nodeFill;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = f.enabled ? t.accentA : '#94a3b8';
      ctx.stroke();
    };

    return registerFrame(draw);
  }, [registerFrame]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const minLog = Math.log10(20);
    const maxLog = Math.log10(20000);

    const updateFromPointer = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      const nx = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      const ny = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / Math.max(1, rect.height)));
      const hz = Math.round(Math.pow(10, minLog + nx * (maxLog - minLog)));
      const res = Math.round(ny * 100);
      onDragNode(hz, res);
    };

    updateFromPointer(e.clientX, e.clientY);
    const onMove = (ev: PointerEvent) => updateFromPointer(ev.clientX, ev.clientY);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <canvas
      ref={canvasRef}
      data-testid="ablereel-svf-canvas"
      onPointerDown={handlePointerDown}
      className="w-full h-[90px] rounded-md cursor-crosshair block border"
      style={{
        backgroundColor: 'var(--reel-canvas-bg, rgba(6, 10, 16, 0.85))',
        borderColor: 'var(--reel-border, rgba(255, 255, 255, 0.08))',
      }}
      title="Drag node directly on graph: X = Cutoff (20Hz–20kHz), Y = Resonance"
    />
  );
};

// ============================================================================
// 3. INTERACTIVE BEZIER ADSR ENVELOPE CANVAS (WITH LIVE VOICE PLAYHEADS)
// ============================================================================

export const AdsrEnvelopeCanvas: React.FC<{
  env: AbleReelEnvelopeState;
  accentColor: string;
  registerFrame: FrameRegisterFn;
  onChangeEnv: (partial: Partial<AbleReelEnvelopeState>) => void;
  theme?: AbleReelCanvasTheme;
}> = ({ env, accentColor, registerFrame, onChangeEnv, theme = DEFAULT_REEL_CANVAS_THEME }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef({ env, accentColor, theme });
  propsRef.current = { env, accentColor, theme };

  useEffect(() => {
    const draw = (snap: AbleReelSimSnapshot) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const box = setupCanvasDpr(canvas);
      if (!box) return;
      const { ctx, w, h } = box;
      const { env: curEnv, accentColor: col, theme: t } = propsRef.current;

      ctx.clearRect(0, 0, w, h);

      const pad = 10;
      const plotW = w - pad * 2;
      const plotH = h - pad * 2;
      const bp = computeEnvelopeBreakpoints(curEnv);
      const px = (n: number) => pad + n * plotW;
      const py = (n: number) => pad + (1 - n) * plotH;

      // Time grid
      ctx.strokeStyle = t.gridLine;
      ctx.lineWidth = 1;
      for (let i = 1; i < 6; i++) {
        const gx = pad + (plotW * i) / 6;
        ctx.beginPath();
        ctx.moveTo(gx, pad);
        ctx.lineTo(gx, h - pad);
        ctx.stroke();
      }

      // Build curved path
      const steps = 28;
      ctx.beginPath();
      ctx.moveTo(px(0), py(0));
      ctx.lineTo(px(bp.xDelay), py(0));

      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const x = bp.xDelay + (bp.xAttack - bp.xDelay) * t;
        const y = applyCurveTension(t, curEnv.attackCurve);
        ctx.lineTo(px(x), py(y));
      }
      ctx.lineTo(px(bp.xHold), py(1));
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const x = bp.xHold + (bp.xDecay - bp.xHold) * t;
        const y = 1 - (1 - bp.ySustain) * applyCurveTension(t, curEnv.decayCurve);
        ctx.lineTo(px(x), py(y));
      }
      ctx.lineTo(px(bp.xSustain), py(bp.ySustain));
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const x = bp.xSustain + (bp.xRelease - bp.xSustain) * t;
        const y = bp.ySustain * (1 - applyCurveTension(t, curEnv.releaseCurve));
        ctx.lineTo(px(x), py(y));
      }

      ctx.save();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.2;
      ctx.shadowColor = col;
      ctx.shadowBlur = 9;
      ctx.stroke();
      ctx.restore();

      // Fill gradient
      ctx.lineTo(px(bp.xRelease), py(0));
      ctx.closePath();
      const grad = ctx.createLinearGradient(0, pad, 0, h - pad);
      grad.addColorStop(0, `${col}32`);
      grad.addColorStop(1, `${col}04`);
      ctx.fillStyle = grad;
      ctx.fill();

      // Breakpoints
      const pts = [
        { x: bp.xDelay, y: 0 },
        { x: bp.xAttack, y: 1 },
        { x: bp.xHold, y: 1 },
        { x: bp.xDecay, y: bp.ySustain },
        { x: bp.xSustain, y: bp.ySustain },
        { x: bp.xRelease, y: 0 },
      ];
      for (const pt of pts) {
        ctx.beginPath();
        ctx.arc(px(pt.x), py(pt.y), 4, 0, Math.PI * 2);
        ctx.fillStyle = t.nodeFill;
        ctx.fill();
        ctx.lineWidth = 1.8;
        ctx.strokeStyle = col;
        ctx.stroke();
      }

      // Mid-segment curve handles (small diamonds)
      const curveHandles = [
        {
          x: (bp.xDelay + bp.xAttack) * 0.5,
          y: applyCurveTension(0.5, curEnv.attackCurve),
        },
        {
          x: (bp.xHold + bp.xDecay) * 0.5,
          y: 1 - (1 - bp.ySustain) * applyCurveTension(0.5, curEnv.decayCurve),
        },
        {
          x: (bp.xSustain + bp.xRelease) * 0.5,
          y: curEnv.sustainPct > 2 ? bp.ySustain * (1 - applyCurveTension(0.5, curEnv.releaseCurve)) : 0,
        },
      ];
      for (const ch of curveHandles) {
        ctx.beginPath();
        ctx.arc(px(ch.x), py(ch.y), 2.8, 0, Math.PI * 2);
        ctx.fillStyle = t.hudText;
        ctx.fill();
      }

      // Live glowing voice playhead tracers
      const nowMs = performance.now();
      for (const voice of snap.activeVoices) {
        const elapsed = Math.max(0, (nowMs - voice.startedAtMs) / 1000);
        const relElapsed = voice.releasedAtMs ? Math.max(0, (nowMs - voice.releasedAtMs) / 1000) : 0;
        const evalV = evaluateEnvelopeAtTime(curEnv, elapsed, voice.releasedAtMs !== null, relElapsed);
        if (evalV.stage !== 'done') {
          ctx.save();
          ctx.beginPath();
          ctx.arc(px(evalV.xNorm), py(evalV.level), 4.8, 0, Math.PI * 2);
          ctx.fillStyle = t.playheadDot;
          ctx.shadowColor = col;
          ctx.shadowBlur = 12;
          ctx.fill();
          ctx.restore();
        }
      }

      // Compact ADSR numerical readout
      const fmtT = (sec: number) => (sec < 1 ? `${Math.round(sec * 1000)}ms` : `${sec.toFixed(1)}s`);
      const summary = `A ${fmtT(curEnv.attackSec)} · D ${fmtT(curEnv.decaySec)} · S ${Math.round(curEnv.sustainPct)}% · R ${fmtT(curEnv.releaseSec)}`;
      ctx.font = '600 8px ui-monospace, SFMono-Regular, monospace';
      const sw = ctx.measureText(summary).width;
      ctx.fillStyle = t.hudMuted;
      ctx.fillText(summary, w - sw - 8, 11);
    };

    return registerFrame(draw);
  }, [registerFrame]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const pad = 10;
    const plotW = Math.max(10, rect.width - pad * 2);
    const plotH = Math.max(10, rect.height - pad * 2);
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left - pad) / plotW));
    const ny = Math.max(0, Math.min(1, 1 - (e.clientY - rect.top - pad) / plotH));
    const bp = computeEnvelopeBreakpoints(env);

    // Pick closest handle (breakpoints or mid-segment curve tension handles)
    type DragTarget =
      | 'delay'
      | 'attack'
      | 'hold'
      | 'decay'
      | 'sustain'
      | 'release'
      | 'attackCurve'
      | 'decayCurve'
      | 'releaseCurve';

    const candidates: Array<{ key: DragTarget; x: number; y: number }> = [
      { key: 'delay', x: bp.xDelay, y: 0 },
      { key: 'attack', x: bp.xAttack, y: 1 },
      { key: 'hold', x: bp.xHold, y: 1 },
      { key: 'decay', x: bp.xDecay, y: bp.ySustain },
      { key: 'sustain', x: bp.xSustain, y: bp.ySustain },
      { key: 'release', x: bp.xRelease, y: 0 },
      { key: 'attackCurve', x: (bp.xDelay + bp.xAttack) * 0.5, y: applyCurveTension(0.5, env.attackCurve) },
      { key: 'decayCurve', x: (bp.xHold + bp.xDecay) * 0.5, y: 1 - (1 - bp.ySustain) * applyCurveTension(0.5, env.decayCurve) },
      { key: 'releaseCurve', x: (bp.xSustain + bp.xRelease) * 0.5, y: bp.ySustain * (1 - applyCurveTension(0.5, env.releaseCurve)) },
    ];

    let target: DragTarget = 'decay';
    let bestD = Infinity;
    for (const c of candidates) {
      const d = Math.hypot(c.x - nx, c.y - ny);
      if (d < bestD) {
        bestD = d;
        target = c.key;
      }
    }

    const startY = e.clientY;
    const initEnv = { ...env };
    const span = bp.spanSec;

    const onMove = (ev: PointerEvent) => {
      const cx = Math.max(0, Math.min(1, (ev.clientX - rect.left - pad) / plotW));
      const cy = Math.max(0, Math.min(1, 1 - (ev.clientY - rect.top - pad) / plotH));
      const tSec = cx * span;

      if (target === 'delay') {
        onChangeEnv({ delaySec: Math.max(0, Math.min(2, Number(tSec.toFixed(3)))) });
      } else if (target === 'attack') {
        const aSec = Math.max(0.002, tSec - initEnv.delaySec);
        onChangeEnv({ attackSec: Math.min(16, Number(aSec.toFixed(3))) });
      } else if (target === 'hold') {
        const hSec = Math.max(0, tSec - initEnv.delaySec - initEnv.attackSec);
        onChangeEnv({ holdSec: Math.min(4, Number(hSec.toFixed(3))) });
      } else if (target === 'decay' || target === 'sustain') {
        const base = initEnv.delaySec + initEnv.attackSec + initEnv.holdSec;
        const dSec = target === 'decay' ? Math.max(0.005, tSec - base) : initEnv.decaySec;
        onChangeEnv({
          decaySec: Math.min(16, Number(dSec.toFixed(3))),
          sustainPct: Math.round(cy * 100),
        });
      } else if (target === 'release') {
        const base = initEnv.delaySec + initEnv.attackSec + initEnv.holdSec + initEnv.decaySec + Math.max(0.12, span * 0.16);
        const rSec = Math.max(0.005, tSec - base);
        onChangeEnv({ releaseSec: Math.min(32, Number(rSec.toFixed(3))) });
      } else if (target === 'attackCurve') {
        const dy = (ev.clientY - startY) / 70;
        onChangeEnv({ attackCurve: Math.max(-1, Math.min(1, Number((initEnv.attackCurve + dy).toFixed(2)))) });
      } else if (target === 'decayCurve') {
        const dy = (ev.clientY - startY) / 70;
        onChangeEnv({ decayCurve: Math.max(-1, Math.min(1, Number((initEnv.decayCurve + dy).toFixed(2)))) });
      } else if (target === 'releaseCurve') {
        const dy = (ev.clientY - startY) / 70;
        onChangeEnv({ releaseCurve: Math.max(-1, Math.min(1, Number((initEnv.releaseCurve + dy).toFixed(2)))) });
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <canvas
      ref={canvasRef}
      data-testid={`ablereel-env-${env.id}-canvas`}
      onPointerDown={handlePointerDown}
      className="w-full h-[84px] rounded-md cursor-crosshair block border"
      style={{
        backgroundColor: 'var(--reel-canvas-bg, rgba(6, 10, 16, 0.85))',
        borderColor: 'var(--reel-border, rgba(255, 255, 255, 0.08))',
      }}
      title="Drag Delay/Attack/Hold/Decay/Sustain/Release breakpoints or mid-segment curve handles"
    />
  );
};

// ============================================================================
// 4. INTERACTIVE MULTI-NODE LFO CURVE EDITOR (DOUBLE-CLICK ADD / R-CLICK DELETE / DUAL L+R TRACERS)
// ============================================================================

export const LfoEditorCanvas: React.FC<{
  lfo: AbleReelLfoState;
  lfoIndex: 0 | 1 | 2 | 3;
  accentColor: string;
  registerFrame: FrameRegisterFn;
  onChangePoints: (points: AbleReelLfoNode[]) => void;
  theme?: AbleReelCanvasTheme;
}> = ({ lfo, lfoIndex, accentColor, registerFrame, onChangePoints, theme = DEFAULT_REEL_CANVAS_THEME }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef({ lfo, lfoIndex, accentColor, theme });
  propsRef.current = { lfo, lfoIndex, accentColor, theme };

  useEffect(() => {
    const draw = (snap: AbleReelSimSnapshot) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const box = setupCanvasDpr(canvas);
      if (!box) return;
      const { ctx, w, h } = box;
      const { lfo: curLfo, lfoIndex: idx, accentColor: col, theme: t } = propsRef.current;

      ctx.clearRect(0, 0, w, h);

      const pad = 9;
      const plotW = w - pad * 2;
      const plotH = h - pad * 2;
      const px = (x: number) => pad + x * plotW;
      const py = (y: number) => pad + (1 - y) * plotH;

      // Grid X x Y
      ctx.strokeStyle = curLfo.snapToGrid
        ? t.isLight
          ? 'rgba(18, 32, 24, 0.12)'
          : 'rgba(255,255,255,0.08)'
        : t.gridLine;
      ctx.lineWidth = 1;
      for (let gx = 1; gx < curLfo.gridX; gx++) {
        const x = px(gx / curLfo.gridX);
        ctx.beginPath();
        ctx.moveTo(x, pad);
        ctx.lineTo(x, h - pad);
        ctx.stroke();
      }
      for (let gy = 1; gy < curLfo.gridY; gy++) {
        const y = py(gy / curLfo.gridY);
        ctx.beginPath();
        ctx.moveTo(pad, y);
        ctx.lineTo(w - pad, y);
        ctx.stroke();
      }

      // Curve path evaluated continuously
      ctx.beginPath();
      const samples = 96;
      for (let i = 0; i <= samples; i++) {
        const x = i / samples;
        const y = evaluateLfoCurveAtPhase(curLfo.points, x, curLfo.smooth);
        if (i === 0) ctx.moveTo(px(x), py(y));
        else ctx.lineTo(px(x), py(y));
      }
      ctx.save();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.1;
      ctx.shadowColor = col;
      ctx.shadowBlur = 9;
      ctx.stroke();
      ctx.restore();

      ctx.lineTo(px(1), py(0));
      ctx.lineTo(px(0), py(0));
      ctx.closePath();
      const grad = ctx.createLinearGradient(0, pad, 0, h - pad);
      grad.addColorStop(0, `${col}2c`);
      grad.addColorStop(1, `${col}04`);
      ctx.fillStyle = grad;
      ctx.fill();

      // Editable nodes & midpoint tension handles
      const sorted = [...curLfo.points].sort((a, b) => a.x - b.x);
      for (let i = 0; i < sorted.length; i++) {
        const pt = sorted[i];
        ctx.beginPath();
        ctx.arc(px(pt.x), py(pt.y), 3.8, 0, Math.PI * 2);
        ctx.fillStyle = t.nodeFill;
        ctx.fill();
        ctx.lineWidth = 1.8;
        ctx.strokeStyle = col;
        ctx.stroke();

        if (i < sorted.length - 1) {
          const next = sorted[i + 1];
          const midX = (pt.x + next.x) * 0.5;
          const midY = pt.y + (next.y - pt.y) * applyCurveTension(0.5, pt.curve ?? 0);
          ctx.beginPath();
          ctx.arc(px(midX), py(midY), 2.4, 0, Math.PI * 2);
          ctx.fillStyle = t.hudText;
          ctx.fill();
        }
      }

      // Dual L / R Stereo Phase Tracer Dots
      const basePhase = (snap.lfoPhases[idx] + curLfo.phaseOffset) % 1;
      const rightPhase = ((basePhase + curLfo.stereoOffset) % 1 + 1) % 1;
      const yL = evaluateLfoCurveAtPhase(curLfo.points, basePhase, curLfo.smooth);
      const yR = evaluateLfoCurveAtPhase(curLfo.points, rightPhase, curLfo.smooth);

      if (Math.abs(curLfo.stereoOffset) > 0.01) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(px(rightPhase), py(yR), 4.2, 0, Math.PI * 2);
        ctx.fillStyle = t.accentWarm;
        ctx.shadowColor = t.accentWarm;
        ctx.shadowBlur = 10;
        ctx.fill();
        ctx.restore();
      }

      ctx.save();
      ctx.beginPath();
      ctx.arc(px(basePhase), py(yL), 4.6, 0, Math.PI * 2);
      ctx.fillStyle = t.playheadDot;
      ctx.shadowColor = col;
      ctx.shadowBlur = 12;
      ctx.fill();
      ctx.restore();

      const rateHud = curLfo.syncTempo ? `SYNC ${curLfo.tempoRate}` : `${curLfo.rateHz.toFixed(1)}Hz`;
      ctx.font = '600 8px ui-monospace, SFMono-Regular, monospace';
      const rtw = ctx.measureText(rateHud).width;
      ctx.fillStyle = t.hudMuted;
      ctx.fillText(rateHud, w - rtw - 8, 11);
    };

    return registerFrame(draw);
  }, [registerFrame]);

  const coordsFromEvent = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { nx: 0.5, ny: 0.5 };
    const rect = canvas.getBoundingClientRect();
    const pad = 9;
    const plotW = Math.max(10, rect.width - pad * 2);
    const plotH = Math.max(10, rect.height - pad * 2);
    let nx = Math.max(0, Math.min(1, (clientX - rect.left - pad) / plotW));
    let ny = Math.max(0, Math.min(1, 1 - (clientY - rect.top - pad) / plotH));
    if (lfo.snapToGrid) {
      nx = Math.round(nx * lfo.gridX) / lfo.gridX;
      ny = Math.round(ny * lfo.gridY) / lfo.gridY;
    }
    return { nx: Number(nx.toFixed(3)), ny: Number(ny.toFixed(3)) };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    const { nx, ny } = coordsFromEvent(e.clientX, e.clientY);
    const sorted = [...lfo.points].sort((a, b) => a.x - b.x);

    // Check existing node hit first
    let hitNodeIdx = -1;
    let bestNodeDist = 0.07;
    for (let i = 0; i < sorted.length; i++) {
      const d = Math.hypot(sorted[i].x - nx, sorted[i].y - ny);
      if (d < bestNodeDist) {
        bestNodeDist = d;
        hitNodeIdx = i;
      }
    }

    if (hitNodeIdx >= 0) {
      const onMove = (ev: PointerEvent) => {
        const pt = coordsFromEvent(ev.clientX, ev.clientY);
        const next = sorted.map((p, i) =>
          i === hitNodeIdx
            ? {
                ...p,
                x: hitNodeIdx === 0 ? 0 : hitNodeIdx === sorted.length - 1 ? 1 : pt.nx,
                y: pt.ny,
              }
            : p
        );
        onChangePoints(next.sort((a, b) => a.x - b.x));
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      return;
    }

    // Check midpoint curve handle hit
    let hitSegIdx = -1;
    let bestSegDist = 0.09;
    for (let i = 0; i < sorted.length - 1; i++) {
      const midX = (sorted[i].x + sorted[i + 1].x) * 0.5;
      const midY = sorted[i].y + (sorted[i + 1].y - sorted[i].y) * applyCurveTension(0.5, sorted[i].curve ?? 0);
      const d = Math.hypot(midX - nx, midY - ny);
      if (d < bestSegDist) {
        bestSegDist = d;
        hitSegIdx = i;
      }
    }

    if (hitSegIdx >= 0) {
      const startY = e.clientY;
      const startCurve = sorted[hitSegIdx].curve ?? 0;
      const onMove = (ev: PointerEvent) => {
        const dy = (ev.clientY - startY) / 70;
        const nextCurve = Math.max(-1, Math.min(1, Number((startCurve + dy).toFixed(2))));
        const next = sorted.map((p, i) => (i === hitSegIdx ? { ...p, curve: nextCurve } : p));
        onChangePoints(next);
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    }
  };

  const handleDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const { nx, ny } = coordsFromEvent(e.clientX, e.clientY);
    const clampedX = Math.max(0.02, Math.min(0.98, nx));
    const next = [...lfo.points, { x: clampedX, y: ny, curve: 0 }].sort((a, b) => a.x - b.x);
    onChangePoints(next);
  };

  const handleContextMenu = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    if (lfo.points.length <= 2) return;
    const { nx, ny } = coordsFromEvent(e.clientX, e.clientY);
    const sorted = [...lfo.points].sort((a, b) => a.x - b.x);
    let killIdx = -1;
    let bestD = 0.08;
    for (let i = 1; i < sorted.length - 1; i++) {
      const d = Math.hypot(sorted[i].x - nx, sorted[i].y - ny);
      if (d < bestD) {
        bestD = d;
        killIdx = i;
      }
    }
    if (killIdx > 0) {
      onChangePoints(sorted.filter((_, i) => i !== killIdx));
    }
  };

  return (
    <canvas
      ref={canvasRef}
      data-testid={`ablereel-lfo-${lfo.id}-canvas`}
      onPointerDown={handlePointerDown}
      onDoubleClick={handleDoubleClick}
      onContextMenu={handleContextMenu}
      className="w-full h-[84px] rounded-md cursor-crosshair block border"
      style={{
        backgroundColor: 'var(--reel-canvas-bg, rgba(6, 10, 16, 0.85))',
        borderColor: 'var(--reel-border, rgba(255, 255, 255, 0.08))',
      }}
      title="Drag nodes • Drag midpoints to bend curve • Double-click to add node • Right-click node to delete"
    />
  );
};

// ============================================================================
// 5. RANDOM / CHAOS PERLIN & SAMPLE-HOLD VISUALIZER CANVAS
// ============================================================================

export const RandomModCanvas: React.FC<{
  rnd: AbleReelRandomState;
  accentColor: string;
  registerFrame: FrameRegisterFn;
  theme?: AbleReelCanvasTheme;
}> = ({ rnd, accentColor, registerFrame, theme = DEFAULT_REEL_CANVAS_THEME }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef({ rnd, accentColor, theme });
  propsRef.current = { rnd, accentColor, theme };

  useEffect(() => {
    const draw = (snap: AbleReelSimSnapshot) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const box = setupCanvasDpr(canvas);
      if (!box) return;
      const { ctx, w, h } = box;
      const { rnd: curRnd, accentColor: col, theme: t } = propsRef.current;

      ctx.clearRect(0, 0, w, h);

      if (curRnd.bipolar) {
        ctx.strokeStyle = t.gridLine;
        ctx.beginPath();
        ctx.moveTo(4, h / 2);
        ctx.lineTo(w - 4, h / 2);
        ctx.stroke();
      }

      const spanSec = 2.4;
      const steps = 72;
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const t = snap.timeSec - ((steps - i) / steps) * spanSec;
        const v = evaluateRandomAtTime(curRnd, t);
        const x = 6 + (i / steps) * (w - 18);
        const y = h - 6 - v * (h - 12);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.8;
      ctx.stroke();

      const liveV = evaluateRandomAtTime(curRnd, snap.timeSec);
      ctx.beginPath();
      ctx.arc(w - 10, h - 6 - liveV * (h - 12), 3.6, 0, Math.PI * 2);
      ctx.fillStyle = t.playheadDot;
      ctx.fill();
    };

    return registerFrame(draw);
  }, [registerFrame]);

  return (
    <canvas
      ref={canvasRef}
      data-testid={`ablereel-rnd-${rnd.id}-canvas`}
      className="w-full h-[38px] rounded-md block border"
      style={{
        backgroundColor: 'var(--reel-canvas-bg, rgba(6, 10, 16, 0.85))',
        borderColor: 'var(--reel-border, rgba(255, 255, 255, 0.08))',
      }}
    />
  );
};

// ============================================================================
// 5B. SUB / TEXTURED NOISE LIVE PREVIEW CANVAS
// ============================================================================

export const SubNoisePreviewCanvas: React.FC<{
  subNoise: AbleReelSubNoiseState;
  registerFrame: FrameRegisterFn;
  theme?: AbleReelCanvasTheme;
}> = ({ subNoise, registerFrame, theme = DEFAULT_REEL_CANVAS_THEME }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const subRef = useRef({ subNoise, theme });
  subRef.current = { subNoise, theme };

  useEffect(() => {
    const draw = (snap: AbleReelSimSnapshot) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const box = setupCanvasDpr(canvas);
      if (!box) return;
      const { ctx, w, h } = box;
      const { subNoise: sn, theme: t } = subRef.current;
      ctx.clearRect(0, 0, w, h);

      ctx.strokeStyle = t.gridLine;
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();

      const noiseWeight = sn.subBlend / 100;
      const subWeight = 1 - noiseWeight;
      const amp = (h * 0.36) * (0.25 + 0.75 * (sn.level / 100)) * (sn.enabled && !sn.mute ? 1 : 0.22);

      ctx.beginPath();
      const pts = 72;
      for (let i = 0; i < pts; i++) {
        const tIdx = i / (pts - 1);
        const ph = (tIdx * 2 + snap.timeSec * 1.4) % 1;
        let subVal = 0;
        if (sn.subWaveform === 'Sine') subVal = Math.sin(ph * Math.PI * 2);
        else if (sn.subWaveform === 'Triangle') subVal = 1 - 4 * Math.abs(Math.round(ph - 0.25) - (ph - 0.25));
        else if (sn.subWaveform === 'Saw') subVal = 2 * ph - 1;
        else subVal = ph < 0.5 ? 0.9 : -0.9;

        const seed = Math.sin(i * 19.37 + snap.timeSec * (sn.noiseType === 'Metallic' ? 37 : 21)) * 43758.5453;
        const nVal = (seed - Math.floor(seed)) * 2 - 1;
        const yVal = subVal * subWeight + nVal * noiseWeight * (0.4 + 0.6 * (sn.tone / 100));
        const x = 4 + tIdx * (w - 8);
        const y = h / 2 - yVal * amp;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = sn.enabled && !sn.mute ? t.accentWarm : '#64748b';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    };
    return registerFrame(draw);
  }, [registerFrame]);

  return (
    <canvas
      ref={canvasRef}
      data-testid="ablereel-subnoise-canvas"
      className="w-full h-8 rounded block border"
      style={{
        backgroundColor: 'var(--reel-canvas-bg, rgba(6, 10, 16, 0.85))',
        borderColor: 'var(--reel-border-subtle, rgba(255, 255, 255, 0.07))',
      }}
    />
  );
};

// ============================================================================
// 6. MASTER OSCILLOSCOPE / FFT SPECTRUM / LISSAJOUS VECTORSCOPE & STEREO PEAK/LUFS METER
// ============================================================================

export const MasterScopeCanvas: React.FC<{
  mode: AbleReelMasterScopeMode;
  preset: AbleReelPreset;
  registerFrame: FrameRegisterFn;
  theme?: AbleReelCanvasTheme;
}> = ({ mode, preset, registerFrame, theme = DEFAULT_REEL_CANVAS_THEME }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef({ mode, preset, theme });
  propsRef.current = { mode, preset, theme };

  useEffect(() => {
    const draw = (snap: AbleReelSimSnapshot) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const box = setupCanvasDpr(canvas);
      if (!box) return;
      const { ctx, w, h } = box;
      const { mode: scopeMode, preset: p, theme: t } = propsRef.current;

      ctx.clearRect(0, 0, w, h);

      const bankA = resolveWavetableBank(p.oscA.wavetableId, p.customWavetables);
      const bankB = resolveWavetableBank(p.oscB.wavetableId, p.customWavetables);
      const evalA = evaluateWavetableFrame(bankA, p.oscA.wtPos, p.oscA.warpMode, p.oscA.warpAmount);
      const evalB = evaluateWavetableFrame(bankB, p.oscB.wtPos, p.oscB.warpMode, p.oscB.warpAmount);

      const envLevel =
        snap.activeVoices.length > 0 ? Math.max(0.35, snap.sourceValues.env_1) : 0.25;
      const gain = (p.masterLevel / 100) * envLevel;

      if (scopeMode === 'oscilloscope') {
        ctx.strokeStyle = t.gridLine;
        ctx.beginPath();
        ctx.moveTo(0, h / 2);
        ctx.lineTo(w, h / 2);
        ctx.stroke();

        ctx.beginPath();
        const len = evalA.samples.length;
        const shift = Math.floor((snap.timeSec * 48) % len);
        for (let i = 0; i < len; i++) {
          const idxA = (i + shift) % len;
          const idxB = (i * 2 + shift) % len;
          const sA = p.oscA.enabled ? evalA.samples[idxA] * (p.oscA.level / 100) : 0;
          const sB = p.oscB.enabled ? evalB.samples[idxB] * (p.oscB.level / 100) : 0;
          const mix = Math.max(-1, Math.min(1, (sA + sB) * 0.6 * gain));
          const x = (i / (len - 1)) * w;
          const y = h / 2 - mix * (h * 0.4);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = t.accentA;
        ctx.lineWidth = 1.7;
        ctx.stroke();
      } else if (scopeMode === 'fft') {
        const bars = 24;
        const bw = w / bars;
        for (let i = 0; i < bars; i++) {
          const hA = evalA.harmonics[i] ?? 0;
          const hB = evalB.harmonics[i] ?? 0;
          const mag = Math.min(1, (hA * 0.65 + hB * 0.45) * gain * 1.35);
          const bh = Math.max(2, mag * (h - 6));
          ctx.fillStyle = i < 6 ? t.accentA : i < 15 ? t.accentB : t.accentWarm;
          ctx.globalAlpha = 0.35 + mag * 0.65;
          ctx.fillRect(i * bw + 1, h - bh - 2, Math.max(1, bw - 2), bh);
        }
        ctx.globalAlpha = 1;
      } else {
        // Lissajous Stereo Phase Vectorscope
        ctx.strokeStyle = t.gridLine;
        ctx.beginPath();
        ctx.moveTo(w / 2, 2);
        ctx.lineTo(w / 2, h - 2);
        ctx.moveTo(2, h / 2);
        ctx.lineTo(w - 2, h / 2);
        ctx.stroke();

        const cx = w / 2;
        const cy = h / 2;
        const r = Math.min(w, h) * 0.4;
        const widthFactor = Math.max(0.15, p.oscA.stereoWidth / 100);
        ctx.beginPath();
        const pts = evalA.samples.length;
        for (let i = 0; i < pts; i++) {
          const l = evalA.samples[i] * gain;
          const rIdx = (i + Math.round(widthFactor * 16)) % pts;
          const rSig = evalB.samples[rIdx] * gain;
          const mid = (l + rSig) * 0.5;
          const side = (l - rSig) * 0.5 * widthFactor;
          const x = cx + side * r;
          const y = cy - mid * r;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = t.accentB;
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
    };

    return registerFrame(draw);
  }, [registerFrame]);

  return (
    <canvas
      ref={canvasRef}
      data-testid="ablereel-master-scope"
      className="w-28 h-8 rounded block shrink-0 border"
      style={{
        backgroundColor: 'var(--reel-canvas-bg, rgba(0, 0, 0, 0.45))',
        borderColor: 'var(--reel-border, rgba(255, 255, 255, 0.08))',
      }}
    />
  );
};

export const StereoLufsMeterCanvas: React.FC<{
  registerFrame: FrameRegisterFn;
  theme?: AbleReelCanvasTheme;
}> = ({ registerFrame, theme = DEFAULT_REEL_CANVAS_THEME }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const themeRef = useRef(theme);
  themeRef.current = theme;

  useEffect(() => {
    const draw = (snap: AbleReelSimSnapshot) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const box = setupCanvasDpr(canvas);
      if (!box) return;
      const { ctx, w, h } = box;
      const t = themeRef.current;

      ctx.clearRect(0, 0, w, h);

      const drawBar = (y: number, level: number) => {
        ctx.fillStyle = t.isLight ? 'rgba(18, 32, 24, 0.12)' : 'rgba(255,255,255,0.08)';
        ctx.fillRect(0, y, w, 4);
        const fillW = Math.max(0, Math.min(w, level * w));
        const grad = ctx.createLinearGradient(0, 0, w, 0);
        grad.addColorStop(0, t.accentA);
        grad.addColorStop(0.75, t.accentMint);
        grad.addColorStop(1, t.accentWarm);
        ctx.fillStyle = grad;
        ctx.fillRect(0, y, fillW, 4);
      };

      drawBar(2, snap.peakL);
      drawBar(8, snap.peakR);

      ctx.fillStyle = t.hudMuted;
      ctx.font = '600 8.5px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText(`${snap.lufs.toFixed(1)} LUFS`, 0, h - 2);
    };
    return registerFrame(draw);
  }, [registerFrame]);

  return (
    <canvas
      ref={canvasRef}
      data-testid="ablereel-lufs-meter"
      className="w-20 h-6 block shrink-0"
    />
  );
};

// ============================================================================
// 7. WAVETABLE EDITOR CANVASES (FREEHAND/LINE/CURVE SCULPTOR & 64 HARMONIC BINS)
// ============================================================================

export const WavetableEditorCanvas: React.FC<{
  samples: number[];
  tool: 'freehand' | 'line' | 'curve';
  onChangeSamples: (nextSamples: number[]) => void;
  theme?: AbleReelCanvasTheme;
}> = ({ samples, tool, onChangeSamples, theme = DEFAULT_REEL_CANVAS_THEME }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const box = setupCanvasDpr(canvas);
    if (!box) return;
    const { ctx, w, h } = box;

    ctx.clearRect(0, 0, w, h);

    // Sub-grid
    ctx.strokeStyle = theme.gridLine;
    ctx.lineWidth = 1;
    for (let i = 1; i < 8; i++) {
      const gx = (w * i) / 8;
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    ctx.beginPath();
    const len = samples.length || 1;
    for (let i = 0; i < len; i++) {
      const x = (i / (len - 1)) * w;
      const y = h / 2 - samples[i] * (h * 0.42);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = theme.accentA;
    ctx.lineWidth = 2.2;
    ctx.stroke();
  }, [samples, theme]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const working = [...samples];
    let lastIdx = -1;
    let anchorIdx = -1;
    let anchorVal = 0;

    const getSampleCoords = (clientX: number, clientY: number) => {
      const nx = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      const ny = Math.max(-1, Math.min(1, 1 - ((clientY - rect.top) / Math.max(1, rect.height)) * 2));
      const idx = Math.max(0, Math.min(working.length - 1, Math.round(nx * (working.length - 1))));
      return { idx, val: Number(ny.toFixed(4)) };
    };

    const start = getSampleCoords(e.clientX, e.clientY);
    anchorIdx = start.idx;
    anchorVal = start.val;
    lastIdx = start.idx;
    working[start.idx] = start.val;
    onChangeSamples([...working]);

    const onMove = (ev: PointerEvent) => {
      const cur = getSampleCoords(ev.clientX, ev.clientY);
      if (tool === 'freehand') {
        const minI = Math.min(lastIdx, cur.idx);
        const maxI = Math.max(lastIdx, cur.idx);
        const startV = lastIdx <= cur.idx ? working[lastIdx] : cur.val;
        const endV = lastIdx <= cur.idx ? cur.val : working[lastIdx];
        for (let i = minI; i <= maxI; i++) {
          const t = maxI === minI ? 1 : (i - minI) / (maxI - minI);
          working[i] = Number((startV * (1 - t) + endV * t).toFixed(4));
        }
        lastIdx = cur.idx;
        onChangeSamples([...working]);
      } else {
        // Line or Smooth Curve from anchor to cursor
        const next = [...samples];
        const minI = Math.min(anchorIdx, cur.idx);
        const maxI = Math.max(anchorIdx, cur.idx);
        const v0 = anchorIdx <= cur.idx ? anchorVal : cur.val;
        const v1 = anchorIdx <= cur.idx ? cur.val : anchorVal;
        for (let i = minI; i <= maxI; i++) {
          const t = maxI === minI ? 1 : (i - minI) / (maxI - minI);
          const shaped = tool === 'curve' ? t * t * (3 - 2 * t) : t;
          next[i] = Number((v0 * (1 - shaped) + v1 * shaped).toFixed(4));
        }
        onChangeSamples(next);
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <canvas
      ref={canvasRef}
      data-testid="ablereel-wt-sculpt-canvas"
      onPointerDown={handlePointerDown}
      className="w-full h-44 rounded-lg cursor-crosshair block border"
      style={{
        backgroundColor: 'var(--reel-canvas-bg, rgba(0, 0, 0, 0.40))',
        borderColor: 'var(--reel-border, rgba(255, 255, 255, 0.08))',
      }}
    />
  );
};

export const HarmonicDrawerCanvas: React.FC<{
  harmonics: number[];
  onChangeHarmonics: (nextHarmonics: number[], nextSamples: number[]) => void;
  theme?: AbleReelCanvasTheme;
}> = ({ harmonics, onChangeHarmonics, theme = DEFAULT_REEL_CANVAS_THEME }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const box = setupCanvasDpr(canvas);
    if (!box) return;
    const { ctx, w, h } = box;

    ctx.clearRect(0, 0, w, h);
    const bins = WT_HARMONIC_BINS;
    const padX = 6;
    const areaW = w - padX * 2;
    const bw = Math.max(2, areaW / bins - 1.5);

    for (let b = 0; b < bins; b++) {
      const mag = harmonics[b] ?? 0;
      const barH = Math.max(2, mag * (h - 14));
      const x = padX + (b / bins) * areaW;
      const y = h - 6 - barH;
      ctx.fillStyle = b === 0 ? theme.accentA : b % 2 === 0 ? theme.accentB : theme.accentMint;
      ctx.globalAlpha = 0.28 + mag * 0.72;
      ctx.fillRect(x, y, bw, barH);
    }
    ctx.globalAlpha = 1;
  }, [harmonics, theme]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const working = [...harmonics];

    const applyBar = (clientX: number, clientY: number) => {
      const nx = Math.max(0, Math.min(0.999, (clientX - rect.left - 6) / Math.max(10, rect.width - 12)));
      const ny = Math.max(0, Math.min(1, 1 - (clientY - rect.top - 4) / Math.max(10, rect.height - 10)));
      const bin = Math.min(WT_HARMONIC_BINS - 1, Math.floor(nx * WT_HARMONIC_BINS));
      working[bin] = Number(ny.toFixed(3));
      const nextSamples = harmonicsToSamples(working);
      onChangeHarmonics([...working], nextSamples);
    };

    applyBar(e.clientX, e.clientY);
    const onMove = (ev: PointerEvent) => applyBar(ev.clientX, ev.clientY);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <canvas
      ref={canvasRef}
      data-testid="ablereel-harmonic-drawer-canvas"
      onPointerDown={handlePointerDown}
      className="w-full h-32 rounded-lg cursor-ns-resize block border"
      style={{
        backgroundColor: 'var(--reel-canvas-bg, rgba(0, 0, 0, 0.40))',
        borderColor: 'var(--reel-border, rgba(255, 255, 255, 0.08))',
      }}
      title="Draw across 1st–64th harmonic partials to resynthesize the wavetable keyframe"
    />
  );
};

// ============================================================================
// 8. MOD MATRIX BEZIER REMAP CURVE CANVAS
// ============================================================================

export const ModRemapCurveCanvas: React.FC<{
  link: AbleReelModLink | null;
  registerFrame: FrameRegisterFn;
  onChangeCurve: (pts: AbleReelModCurvePoint[]) => void;
  theme?: AbleReelCanvasTheme;
}> = ({ link, registerFrame, onChangeCurve, theme = DEFAULT_REEL_CANVAS_THEME }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const propsRef = useRef({ link, theme });
  propsRef.current = { link, theme };

  useEffect(() => {
    const draw = (snap: AbleReelSimSnapshot) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const box = setupCanvasDpr(canvas);
      if (!box) return;
      const { ctx, w, h } = box;
      const { link: curLink, theme: t } = propsRef.current;

      ctx.clearRect(0, 0, w, h);

      const pad = 14;
      const plotW = w - pad * 2;
      const plotH = h - pad * 2;
      const px = (x: number) => pad + x * plotW;
      const py = (y: number) => pad + (1 - y) * plotH;

      // Grid & diagonal reference
      ctx.strokeStyle = t.gridLine;
      ctx.lineWidth = 1;
      for (let i = 0; i <= 4; i++) {
        const tVal = i / 4;
        ctx.beginPath();
        ctx.moveTo(px(tVal), pad);
        ctx.lineTo(px(tVal), h - pad);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(pad, py(tVal));
        ctx.lineTo(w - pad, py(tVal));
        ctx.stroke();
      }
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(px(0), py(0));
      ctx.lineTo(px(1), py(1));
      ctx.stroke();
      ctx.setLineDash([]);

      if (!curLink) return;

      ctx.beginPath();
      for (let i = 0; i <= 64; i++) {
        const x = i / 64;
        const y = evaluateRemapCurve(curLink.remapCurve, x);
        if (i === 0) ctx.moveTo(px(x), py(y));
        else ctx.lineTo(px(x), py(y));
      }
      ctx.strokeStyle = t.accentB;
      ctx.lineWidth = 2.4;
      ctx.stroke();

      const sorted = [...curLink.remapCurve].sort((a, b) => a.x - b.x);
      for (let i = 0; i < sorted.length; i++) {
        const pt = sorted[i];
        ctx.beginPath();
        ctx.arc(px(pt.x), py(pt.y), 4.5, 0, Math.PI * 2);
        ctx.fillStyle = t.nodeFill;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = t.accentB;
        ctx.stroke();
      }

      // Live modulated input -> remapped output dot
      const rawIn = snap.sourceValues[curLink.source] ?? 0;
      const outY = evaluateRemapCurve(curLink.remapCurve, rawIn);
      ctx.beginPath();
      ctx.arc(px(rawIn), py(outY), 4.5, 0, Math.PI * 2);
      ctx.fillStyle = t.accentA;
      ctx.fill();
    };
    return registerFrame(draw);
  }, [registerFrame]);

  const toNorm = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { nx: 0.5, ny: 0.5 };
    const rect = canvas.getBoundingClientRect();
    const pad = 14;
    const nx = Math.max(0, Math.min(1, (clientX - rect.left - pad) / Math.max(10, rect.width - pad * 2)));
    const ny = Math.max(0, Math.min(1, 1 - (clientY - rect.top - pad) / Math.max(10, rect.height - pad * 2)));
    return { nx: Number(nx.toFixed(3)), ny: Number(ny.toFixed(3)) };
  };

  return (
    <canvas
      ref={canvasRef}
      data-testid="ablereel-mod-remap-canvas"
      onPointerDown={(e) => {
        if (!link || e.button !== 0) return;
        const { nx, ny } = toNorm(e.clientX, e.clientY);
        const sorted = [...link.remapCurve].sort((a, b) => a.x - b.x);
        let hitIdx = -1;
        let best = 0.08;
        for (let i = 0; i < sorted.length; i++) {
          const d = Math.hypot(sorted[i].x - nx, sorted[i].y - ny);
          if (d < best) {
            best = d;
            hitIdx = i;
          }
        }
        if (hitIdx >= 0) {
          const onMove = (ev: PointerEvent) => {
            const p = toNorm(ev.clientX, ev.clientY);
            const next = sorted.map((pt, idx) =>
              idx === hitIdx
                ? { ...pt, x: hitIdx === 0 ? 0 : hitIdx === sorted.length - 1 ? 1 : p.nx, y: p.ny }
                : pt
            );
            onChangeCurve(next.sort((a, b) => a.x - b.x));
          };
          const onUp = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
          };
          window.addEventListener('pointermove', onMove);
          window.addEventListener('pointerup', onUp);
        } else {
          // Adjust tension on segment
          const segIdx = Math.max(0, sorted.findIndex((p) => p.x >= nx) - 1);
          const startY = e.clientY;
          const baseCurve = sorted[segIdx]?.curve ?? 0;
          const onMove = (ev: PointerEvent) => {
            const dy = (ev.clientY - startY) / 80;
            const c = Math.max(-1, Math.min(1, Number((baseCurve + dy).toFixed(2))));
            onChangeCurve(sorted.map((pt, i) => (i === segIdx ? { ...pt, curve: c } : pt)));
          };
          const onUp = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
          };
          window.addEventListener('pointermove', onMove);
          window.addEventListener('pointerup', onUp);
        }
      }}
      onDoubleClick={(e) => {
        if (!link) return;
        const { nx, ny } = toNorm(e.clientX, e.clientY);
        const next = [...link.remapCurve, { x: Math.max(0.03, Math.min(0.97, nx)), y: ny, curve: 0 }].sort(
          (a, b) => a.x - b.x
        );
        onChangeCurve(next);
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        if (!link || link.remapCurve.length <= 2) return;
        const { nx, ny } = toNorm(e.clientX, e.clientY);
        const sorted = [...link.remapCurve].sort((a, b) => a.x - b.x);
        let kill = -1;
        let best = 0.08;
        for (let i = 1; i < sorted.length - 1; i++) {
          const d = Math.hypot(sorted[i].x - nx, sorted[i].y - ny);
          if (d < best) {
            best = d;
            kill = i;
          }
        }
        if (kill > 0) onChangeCurve(sorted.filter((_, i) => i !== kill));
      }}
      className="w-full h-56 rounded-lg cursor-crosshair block border"
      style={{
        backgroundColor: 'var(--reel-canvas-bg, rgba(0, 0, 0, 0.40))',
        borderColor: 'var(--reel-border, rgba(255, 255, 255, 0.08))',
      }}
      title="Drag points • Drag empty area to bend curve • Double-click to add point • Right-click interior point to delete"
    />
  );
};

// ============================================================================
// 9. INTERNAL FX RACK LIVE MINI-CURVE CANVAS
// ============================================================================

export const FxMiniCurveCanvas: React.FC<{
  module: AbleReelFxModule;
  registerFrame: FrameRegisterFn;
  theme?: AbleReelCanvasTheme;
}> = ({ module, registerFrame, theme = DEFAULT_REEL_CANVAS_THEME }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const modRef = useRef({ module, theme });
  modRef.current = { module, theme };

  useEffect(() => {
    const draw = (snap: AbleReelSimSnapshot) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const box = setupCanvasDpr(canvas);
      if (!box) return;
      const { ctx, w, h } = box;
      const { module: m, theme: t } = modRef.current;

      ctx.clearRect(0, 0, w, h);

      const accent = !m.enabled
        ? '#64748b'
        : m.type === 'chorus'
        ? t.accentA
        : m.type === 'multiband_ott'
        ? t.accentB
        : m.type === 'distortion'
        ? t.accentWarm
        : m.type === 'delay'
        ? t.accentA
        : m.type === 'reverb'
        ? t.accentMint
        : t.accentB;

      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.8;

      if (m.type === 'multiband_ott') {
        const bands = [m.paramA / 100, m.paramB / 100, m.paramC / 100];
        const bw = (w - 16) / 3;
        bands.forEach((b, idx) => {
          const bounce = 0.08 * Math.sin(snap.timeSec * (4 + idx * 1.3));
          const bh = Math.max(6, (b + bounce) * (h - 14));
          ctx.fillStyle = `${accent}44`;
          ctx.fillRect(8 + idx * bw + 2, h - 6 - bh, bw - 4, bh);
          ctx.strokeRect(8 + idx * bw + 2, h - 6 - bh, bw - 4, bh);
        });
      } else if (m.type === 'delay') {
        const taps = 5;
        const fb = 0.35 + (m.paramB / 100) * 0.52;
        for (let i = 0; i < taps; i++) {
          const x = 10 + (i / (taps - 1)) * (w - 20);
          const tapH = Math.pow(fb, i) * (h - 14);
          ctx.fillStyle = accent;
          ctx.fillRect(x, h - 6 - tapH, 4, tapH);
        }
      } else if (m.type === 'reverb') {
        ctx.beginPath();
        const decay = 0.4 + (m.paramA / 100) * 2.4;
        for (let i = 0; i <= 40; i++) {
          const t = i / 40;
          const amp = Math.exp(-t * (3.8 - decay));
          const x = 6 + t * (w - 12);
          const y = h - 6 - amp * (h - 14);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      } else if (m.type === 'distortion') {
        ctx.beginPath();
        const drive = 1 + (m.paramA / 100) * 6;
        for (let i = 0; i <= 40; i++) {
          const xNorm = (i / 40) * 2 - 1;
          const yVal = Math.tanh(xNorm * drive);
          const x = 6 + (i / 40) * (w - 12);
          const y = h / 2 - yVal * (h * 0.38);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      } else if (m.type === 'eq') {
        ctx.beginPath();
        const low = (m.paramA - 50) / 50;
        const high = (m.paramB - 50) / 50;
        for (let i = 0; i <= 40; i++) {
          const t = i / 40;
          const curve = low * (1 - t) * (1 - t) + high * t * t;
          const x = 6 + t * (w - 12);
          const y = h / 2 - curve * (h * 0.36);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      } else {
        // Chorus dual wave phase
        for (let v = 0; v < 2; v++) {
          ctx.beginPath();
          const spread = (m.paramB / 100) * 1.4;
          for (let i = 0; i <= 40; i++) {
            const t = i / 40;
            const y = h / 2 - Math.sin(t * Math.PI * 3 + snap.timeSec * 2 + v * spread) * (h * 0.32);
            const x = 6 + t * (w - 12);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.globalAlpha = v === 0 ? 1 : 0.45;
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
      }
    };
    return registerFrame(draw);
  }, [registerFrame]);

  return (
    <canvas
      ref={canvasRef}
      className="w-full h-14 rounded block border"
      style={{
        backgroundColor: 'var(--reel-canvas-bg, rgba(0, 0, 0, 0.35))',
        borderColor: 'var(--reel-border-subtle, rgba(255, 255, 255, 0.06))',
      }}
    />
  );
};

// ============================================================================
// 10. 256-FRAME 3D WATERFALL OVERVIEW FOR WAVETABLE EDITOR TAB
// ============================================================================

export const WavetableWaterfallPreviewCanvas: React.FC<{
  bank: AbleReelWavetableBank;
  activeFrameIndex: number;
  onSelectFrame: (frameIndex: number) => void;
  theme?: AbleReelCanvasTheme;
}> = ({ bank, activeFrameIndex, onSelectFrame, theme = DEFAULT_REEL_CANVAS_THEME }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const box = setupCanvasDpr(canvas);
    if (!box) return;
    const { ctx, w, h } = box;

    ctx.clearRect(0, 0, w, h);

    const sliceCount = 18;
    const padX = 16;
    const waveW = w - padX * 2 - 28;
    const baseY = h * 0.65;
    const amp = h * 0.14;

    for (let s = sliceCount - 1; s >= 0; s--) {
      const fPos = Math.round((s / (sliceCount - 1)) * 255);
      const evalSlice = evaluateWavetableFrame(bank, fPos, 'None', 0);
      const depthShiftX = (sliceCount - 1 - s) * 1.4;
      const depthShiftY = (s - 9) * -2.3;
      const isSelected = Math.abs(fPos - activeFrameIndex) <= 8;

      ctx.beginPath();
      const len = evalSlice.samples.length;
      for (let i = 0; i < len; i++) {
        const x = padX + depthShiftX + (i / (len - 1)) * waveW;
        const y = baseY + depthShiftY - evalSlice.samples[i] * amp;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = isSelected ? theme.accentA : `${theme.accentB}55`;
      ctx.lineWidth = isSelected ? 2.1 : 1;
      ctx.stroke();
    }

    // Active slice highlight
    const activeEval = evaluateWavetableFrame(bank, activeFrameIndex, 'None', 0);
    const activeRatio = activeFrameIndex / 255;
    const aShiftX = (1 - activeRatio) * 17 * 1.4;
    const aShiftY = (activeRatio * 17 - 9) * -2.3;
    ctx.beginPath();
    for (let i = 0; i < activeEval.samples.length; i++) {
      const x = padX + aShiftX + (i / (activeEval.samples.length - 1)) * waveW;
      const y = baseY + aShiftY - activeEval.samples[i] * amp;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.save();
    ctx.strokeStyle = theme.accentA;
    ctx.lineWidth = 2.3;
    ctx.shadowColor = theme.accentA;
    ctx.shadowBlur = 10;
    ctx.stroke();
    ctx.restore();
  }, [bank, activeFrameIndex, theme]);

  return (
    <canvas
      ref={canvasRef}
      data-testid="ablereel-wt-waterfall-canvas"
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        const canvas = canvasRef.current;
        if (!canvas) return;
        const pick = (clientX: number) => {
          const rect = canvas.getBoundingClientRect();
          const norm = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
          onSelectFrame(Math.round(norm * 255));
        };
        pick(e.clientX);
        const onMove = (ev: PointerEvent) => pick(ev.clientX);
        const onUp = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
      }}
      className="w-full h-28 rounded-lg cursor-ew-resize block border"
      style={{
        backgroundColor: 'var(--reel-canvas-bg, rgba(6, 10, 16, 0.85))',
        borderColor: 'var(--reel-border, rgba(255, 255, 255, 0.08))',
      }}
      title="256-Frame 3D Bank Preview • Scrub horizontally to jump frames"
    />
  );
};

// Re-export helper so callers can sync edited waveform samples back into harmonics seamlessly
export { samplesToHarmonics };
