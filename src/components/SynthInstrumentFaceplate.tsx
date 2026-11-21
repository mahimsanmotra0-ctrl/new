import React, { useEffect, useRef, useState } from 'react';
import { Music, RotateCcw, Sparkles, Volume2 } from 'lucide-react';
import {
  AnalogLfoTarget,
  ChiptuneArpMode,
  KeyInstrumentSettings,
  Track,
  UnisonVoiceCount,
} from '../types/daw';
import { RotaryKnob } from './RotaryKnob';
import {
  ANALOG_LFO_TARGETS,
  SynthInstrumentId,
  computeArpNoteSequence,
  computeCloudMorphLayers,
  computeFmSpectrumBars,
  computeSuperSawVoiceLines,
  computeSvfFilterResponse,
  createDefaultSynthInstrumentSettings,
  formatEnvelopeTime,
  normalizeChipSteps,
  sampleChiptunePulseWave,
  svfNormalizedCoordsToParams,
  svfParamsToNormalizedCoords,
} from '../utils/synthInstruments';
import { getKeyInstrumentCatalogItem } from '../utils/keyInstruments';

export interface SynthNotePing {
  pitch: number;
  velocity: number;
  timestamp: number;
}

interface SynthInstrumentFaceplateProps {
  track: Track;
  bpm: number;
  onUpdateTrack: (trackId: string, updates: Partial<Track>) => void;
  onOpenPianoRoll: () => void;
  lastNoteEvent?: SynthNotePing | null;
}

export const SynthInstrumentFaceplate: React.FC<SynthInstrumentFaceplateProps> = ({
  track,
  bpm,
  onUpdateTrack,
  onOpenPianoRoll,
  lastNoteEvent,
}) => {
  const instrumentId = (track.keyInstrumentId || 'supersaw_lead') as SynthInstrumentId;
  const catalog = getKeyInstrumentCatalogItem(instrumentId);
  const defaults = createDefaultSynthInstrumentSettings(instrumentId);
  const settings: KeyInstrumentSettings = {
    ...defaults,
    ...(track.instrumentSettings || {}),
  };

  const [animTimeSec, setAnimTimeSec] = useState<number>(0);
  const [pluckTimestampMs, setPluckTimestampMs] = useState<number>(() => Date.now());
  const [activeChipStep, setActiveChipStep] = useState<number>(0);
  const [isHoldingPreview, setIsHoldingPreview] = useState<boolean>(false);
  const [isDraggingSvf, setIsDraggingSvf] = useState<boolean>(false);

  const svfSvgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (lastNoteEvent && lastNoteEvent.timestamp > 0) {
      setPluckTimestampMs(Date.now());
    }
  }, [lastNoteEvent]);

  // Smooth ~20fps visual animation loop tailored per synth
  useEffect(() => {
    if (
      instrumentId !== 'supersaw_lead' &&
      instrumentId !== 'fm_crystal_bell' &&
      instrumentId !== 'warm_ambient_pad'
    ) {
      return;
    }

    const startMs = performance.now();
    const timerId = window.setInterval(() => {
      setAnimTimeSec((performance.now() - startMs) / 1000);
    }, 48);

    return () => {
      window.clearInterval(timerId);
    };
  }, [instrumentId]);

  // 16-step LED chase for Chiptune synth synced subtly to project BPM
  useEffect(() => {
    if (instrumentId !== 'chiptune_retro') return;
    const safeBpm = Math.max(40, Math.min(260, bpm || 120));
    const sixteenthMs = Math.max(70, Math.round((60 / safeBpm / 4) * 1000));
    const id = window.setInterval(() => {
      setActiveChipStep((prev) => (prev + 1) % 16);
    }, sixteenthMs);
    return () => window.clearInterval(id);
  }, [instrumentId, bpm]);

  const updateSettings = (
    partial: Partial<KeyInstrumentSettings>,
    extraTrackUpdates?: Partial<Track>
  ) => {
    onUpdateTrack(track.id, {
      ...(extraTrackUpdates || {}),
      instrumentSettings: {
        ...settings,
        ...partial,
      },
    });
  };

  const triggerPreviewNote = () => {
    setPluckTimestampMs(Date.now());
    setIsHoldingPreview(true);
  };

  const releasePreviewNote = () => {
    setIsHoldingPreview(false);
  };

  const handleResetDefaults = () => {
    const fresh = createDefaultSynthInstrumentSettings(instrumentId);
    onUpdateTrack(track.id, {
      instrumentSettings: fresh,
      fx: {
        ...track.fx,
        filterCutoff: catalog?.filterCutoff ?? 10000,
      },
      attack: catalog?.attack ?? track.attack,
      release: catalog?.release ?? track.release,
    });
  };

  const renderFaceplateToolbar = (accentHex: string, subtitleText: string) => (
    <div className="flex items-center justify-between px-3 py-1.5 bg-[var(--daw-control-bg)] border-b border-[var(--daw-border)] shrink-0 text-[10.5px]">
      <div className="flex items-center gap-2 min-w-0">
        <span
          className="w-2 h-2 rounded-xs shrink-0"
          style={{ backgroundColor: accentHex }}
        />
        <span className="font-bold text-[var(--daw-text)] tracking-tight truncate">
          {catalog?.name || track.name}
        </span>
        <span className="text-[var(--daw-text-subtle)] hidden sm:inline whitespace-nowrap">·</span>
        <span className="text-[var(--daw-text-muted)] font-mono text-[10px] hidden sm:inline truncate">
          {subtitleText}
        </span>
        <span className="px-1.5 py-0.5 rounded bg-[var(--daw-control-bg)] border border-[var(--daw-control-border)] text-[9px] font-mono text-[var(--daw-text-muted)] whitespace-nowrap shrink-0">
          UI Preview · No Audio
        </span>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          data-testid="instrument-preview-btn"
          onPointerDown={triggerPreviewNote}
          onPointerUp={releasePreviewNote}
          onPointerLeave={() => {
            if (isHoldingPreview) releasePreviewNote();
          }}
          className={`flex items-center gap-1 px-2.5 py-1 rounded-[6px] border font-mono text-[10px] whitespace-nowrap shrink-0 transition-colors cursor-pointer liquid-glass-interactive ${
            isHoldingPreview
              ? 'bg-[#2a3a31] border-[#57d99f] text-[#57d99f]'
              : 'bg-white/[0.05] hover:bg-white/[0.11] text-[#e6ece9] border-white/[0.1]'
          }`}
          title="Pulse synth visual response (UI Preview only — no audio)"
        >
          <Sparkles className="w-3 h-3 text-[#57d99f]" />
          <span>Pulse Visual</span>
        </button>

        <button
          type="button"
          onClick={handleResetDefaults}
          className="flex items-center gap-1 px-2 py-1 rounded-[6px] bg-white/[0.04] hover:bg-white/[0.09] text-[#9ab0a4] hover:text-white border border-white/[0.09] font-mono text-[10px] whitespace-nowrap shrink-0 transition-colors cursor-pointer liquid-glass-interactive"
          title="Reset synth panel to factory defaults"
        >
          <RotateCcw className="w-3 h-3" />
          <span>Reset</span>
        </button>

        <button
          type="button"
          onClick={onOpenPianoRoll}
          className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#57d99f] hover:bg-[#6ae2ad] text-stone-950 font-bold font-mono text-[10px] whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          title="Switch to Piano Roll Keys"
        >
          <Music className="w-3 h-3" />
          <span>Piano Roll</span>
        </button>
      </div>
    </div>
  );

  // ============================================================================
  // 1. SUPERSAW LEAD (7 Glowing Parallel Waveform Lines + Unison / Spread / HPF)
  // ============================================================================
  if (instrumentId === 'supersaw_lead') {
    const unisonVoices: UnisonVoiceCount = settings.unisonVoices || 7;
    const detuneSpread = settings.detuneSpread ?? 54;
    const stereoSpread = settings.stereoSpread ?? 68;
    const hpfCutoffHz = settings.hpfCutoffHz ?? 110;

    const svgW = 320;
    const svgH = 122;
    const { lines, fanSpanPx } = computeSuperSawVoiceLines({
      unisonVoices,
      detuneSpreadPct: detuneSpread,
      stereoSpreadPct: stereoSpread,
      hpfCutoffHz,
      phaseSec: animTimeSec * 0.6,
      widthPx: svgW,
      heightPx: svgH,
    });

    return (
      <div
        data-testid="faceplate-supersaw_lead"
        className="flex-1 flex flex-col min-h-0 overflow-y-auto liquid-glass-surface select-none"
      >
        {renderFaceplateToolbar('#38bdf8', `${unisonVoices} Voices · Stereo Width ${stereoSpread}% · HPF ${hpfCutoffHz} Hz`)}

        <div className="flex-1 p-3 flex items-stretch justify-center min-h-0">
          <div className="w-full max-w-5xl rounded border border-sky-400/25 liquid-glass-card shadow-xl p-3.5 grid grid-cols-12 gap-4 items-center min-h-[210px]">
            {/* Left 6 Cols: 7 Glowing Parallel Waveform Fan Scope */}
            <div className="col-span-12 md:col-span-6 flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[10px] font-mono">
                <span className="text-[#bae6fd] font-semibold">
                  Parallel Unison Waveform Stack
                </span>
                <span
                  data-testid="supersaw-spread-readout"
                  className="text-[#38bdf8] font-bold tabular-nums"
                >
                  {unisonVoices}x · Fan {Math.round(fanSpanPx)} px
                </span>
              </div>

              <div className="rounded-[7px] border border-sky-300/20 bg-black/30 backdrop-blur-md p-1.5 relative overflow-hidden">
                <svg
                  data-testid="supersaw-fan-graph"
                  data-fan-span={fanSpanPx.toFixed(1)}
                  data-active-voices={unisonVoices}
                  viewBox={`0 0 ${svgW} ${svgH}`}
                  className="w-full h-32 block"
                >
                  <defs>
                    <filter id="supersawGlow" x="-10%" y="-20%" width="120%" height="140%">
                      <feGaussianBlur stdDeviation="1.6" result="blur" />
                      <feMerge>
                        <feMergeNode in="blur" />
                        <feMergeNode in="SourceGraphic" />
                      </feMerge>
                    </filter>
                  </defs>
                  <line x1={0} y1={svgH / 2} x2={svgW} y2={svgH / 2} stroke="#102130" strokeDasharray="3 3" />
                  {lines.map((line) => (
                    <polyline
                      key={line.index}
                      data-active={line.active ? 'true' : 'false'}
                      fill="none"
                      stroke={line.index === Math.floor(lines.length / 2) ? '#e0f2fe' : '#38bdf8'}
                      strokeWidth={line.index === Math.floor(lines.length / 2) ? '2' : '1.4'}
                      strokeOpacity={line.opacity}
                      filter={line.active ? 'url(#supersawGlow)' : undefined}
                      points={line.points}
                    />
                  ))}
                </svg>
              </div>
            </div>

            {/* Right 6 Cols: Unison Voice Count (3,5,7,9), Detune Spread, Stereo Width, High-Pass */}
            <div className="col-span-12 md:col-span-6 flex flex-col gap-3">
              {/* Unison Voice Count */}
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-[10px] font-mono">
                  <span className="text-[#8cb4cc]">Unison Voice Count</span>
                  <span className="text-[#38bdf8] font-bold">{unisonVoices} Voices</span>
                </div>
                <div className="grid grid-cols-4 gap-1 bg-black/25 backdrop-blur-md p-1 rounded-[7px] border border-white/[0.1] font-mono text-[11px]">
                  {([3, 5, 7, 9] as UnisonVoiceCount[]).map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      data-testid={`supersaw-voices-${cnt}`}
                      onClick={() => updateSettings({ unisonVoices: cnt })}
                      className={`py-1 rounded font-bold transition-colors cursor-pointer ${
                        unisonVoices === cnt
                          ? 'bg-[#38bdf8] text-[#05111a]'
                          : 'text-[#7392a8] hover:text-white hover:bg-white/[0.07]'
                      }`}
                    >
                      {cnt} Voices
                    </button>
                  ))}
                </div>
              </div>

              {/* Width & Detune Knobs + High-Pass Filter */}
              <div className="grid grid-cols-12 gap-3 items-center rounded-[7px] border border-white/[0.1] bg-black/25 backdrop-blur-md p-2.5">
                <div className="col-span-4 flex justify-center">
                  <RotaryKnob
                    label="Detune"
                    value={detuneSpread}
                    min={0}
                    max={100}
                    step={1}
                    defaultValue={54}
                    size={42}
                    color="#0ea5e9"
                    labelClassName="text-[#94b8cf]"
                    valueClassName="text-[#7dd3fc] font-bold"
                    formatValue={(v) => `${Math.round(v)}%`}
                    onChange={(v) => updateSettings({ detuneSpread: Math.round(v) })}
                  />
                </div>
                <div className="col-span-4 flex justify-center">
                  <RotaryKnob
                    label="Stereo Width"
                    value={stereoSpread}
                    min={0}
                    max={100}
                    step={1}
                    defaultValue={68}
                    size={42}
                    color="#38bdf8"
                    labelClassName="text-[#94b8cf]"
                    valueClassName="text-[#bae6fd] font-bold"
                    formatValue={(v) => `${Math.round(v)}%`}
                    onChange={(v) => updateSettings({ stereoSpread: Math.round(v) })}
                  />
                </div>
                <div className="col-span-4 flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-[9.5px] font-mono">
                    <span className="text-[#94b8cf]">Width Trim</span>
                    <span className="text-[#38bdf8] font-bold tabular-nums">{stereoSpread}%</span>
                  </div>
                  <input
                    type="range"
                    aria-label="Stereo Spread Width"
                    data-testid="supersaw-width-slider"
                    min={0}
                    max={100}
                    step={1}
                    value={stereoSpread}
                    onChange={(e) => updateSettings({ stereoSpread: Number(e.target.value) })}
                    className="w-full h-1.5 bg-[#122434] rounded appearance-none cursor-pointer accent-[#38bdf8]"
                  />
                  <div className="flex items-center justify-between text-[9.5px] font-mono mt-0.5">
                    <span className="text-[#94b8cf]">High-Pass</span>
                    <span
                      data-testid="supersaw-hpf-readout"
                      className="text-[#38bdf8] font-bold tabular-nums"
                    >
                      {hpfCutoffHz} Hz
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="High-Pass Filter"
                    data-testid="supersaw-hpf-slider"
                    min={20}
                    max={600}
                    step={5}
                    value={hpfCutoffHz}
                    onChange={(e) => updateSettings({ hpfCutoffHz: Number(e.target.value) })}
                    className="w-full h-1.5 bg-[#122434] rounded appearance-none cursor-pointer accent-[#0ea5e9]"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // 2. ANALOG POLY SYNTH (Dual-Osc Block + Interactive Draggable SVF Curve + ADSR + LFO Matrix)
  // ============================================================================
  if (instrumentId === 'analog_poly') {
    const oscMix = settings.oscMix ?? 38; // 0 = Saw, 100 = Square
    const svfCutoffHz = settings.svfCutoffHz ?? 3600;
    const svfResonanceQ = settings.svfResonanceQ ?? 4.2;
    const envAttackSec = settings.envAttackSec ?? 0.018;
    const envDecaySec = settings.envDecaySec ?? 0.42;
    const envSustainPct = settings.envSustainPct ?? 68;
    const envReleaseSec = settings.envReleaseSec ?? 0.55;
    const lfoRoute: AnalogLfoTarget = settings.lfoRoute || 'Filter Cutoff';

    const svgW = 290;
    const svgH = 114;
    const padX = 12;
    const padY = 10;
    const plotW = svgW - padX * 2;
    const plotH = svgH - padY * 2;

    const svfCurve = computeSvfFilterResponse(svfCutoffHz, svfResonanceQ, 48);
    const polyPts = svfCurve
      .map((pt) => {
        const px = padX + pt.xNorm * plotW;
        const py = padY + pt.yNorm * plotH;
        return `${px.toFixed(1)},${py.toFixed(1)}`;
      })
      .join(' ');
    const areaPts = `${padX},${padY + plotH} ${polyPts} ${padX + plotW},${padY + plotH}`;
    const handleCoords = svfParamsToNormalizedCoords(svfCutoffHz, svfResonanceQ);
    const handleX = padX + handleCoords.xNorm * plotW;
    const handleY = padY + handleCoords.yNorm * plotH;

    const handleSvfPointer = (e: React.PointerEvent<SVGSVGElement>) => {
      const svg = svfSvgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const relX = (e.clientX - rect.left - (padX / svgW) * rect.width) / ((plotW / svgW) * rect.width);
      const relY = (e.clientY - rect.top - (padY / svgH) * rect.height) / ((plotH / svgH) * rect.height);
      const { cutoffHz, resonanceQ } = svfNormalizedCoordsToParams(relX, relY);
      updateSettings(
        { svfCutoffHz: cutoffHz, svfResonanceQ: resonanceQ },
        { fx: { ...track.fx, filterCutoff: cutoffHz, resonance: resonanceQ } }
      );
    };

    return (
      <div
        data-testid="faceplate-analog_poly"
        className="flex-1 flex flex-col min-h-0 overflow-y-auto liquid-glass-surface select-none"
      >
        {renderFaceplateToolbar('#f97316', `Dual-Osc SVF · ${svfCutoffHz} Hz · Q ${svfResonanceQ.toFixed(1)}`)}

        <div className="flex-1 p-3 flex items-stretch justify-center min-h-0">
          <div className="w-full max-w-5xl rounded border border-orange-400/25 liquid-glass-card shadow-xl p-3 grid grid-cols-12 gap-3 items-center min-h-[210px]">
            {/* Left 4 Cols: Dual-Oscillator Block + Osc Mix + LFO Routing Matrix */}
            <div className="col-span-12 md:col-span-4 flex flex-col gap-2">
              <div className="grid grid-cols-2 gap-1.5">
                <div className="rounded-[7px] border border-white/[0.1] bg-black/25 backdrop-blur-md p-2">
                  <div className="flex items-center justify-between text-[9px] font-mono text-[#fdba74] font-bold">
                    <span>OSC 1</span>
                    <span>SAW</span>
                  </div>
                  <div className="text-[10px] font-mono text-[#e7d6c7] font-bold mt-0.5 tabular-nums">
                    {100 - oscMix}%
                  </div>
                </div>
                <div className="rounded-[7px] border border-white/[0.1] bg-black/25 backdrop-blur-md p-2">
                  <div className="flex items-center justify-between text-[9px] font-mono text-[#fb923c] font-bold">
                    <span>OSC 2</span>
                    <span>SQR</span>
                  </div>
                  <div className="text-[10px] font-mono text-[#e7d6c7] font-bold mt-0.5 tabular-nums">
                    {oscMix}%
                  </div>
                </div>
              </div>

              <div className="rounded-[7px] border border-white/[0.1] bg-black/25 backdrop-blur-md p-2 flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-[9.5px] font-mono">
                  <span className="text-[#c2a896]">Osc Mix (Saw / Square)</span>
                  <span
                    data-testid="analog-osc-mix-readout"
                    className="text-[#fb923c] font-bold tabular-nums"
                  >
                    {100 - oscMix}/{oscMix}
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Oscillator Mix"
                  data-testid="analog-osc-mix-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={oscMix}
                  onChange={(e) => updateSettings({ oscMix: Number(e.target.value) })}
                  className="w-full h-1.5 bg-[#2e2119] rounded appearance-none cursor-pointer accent-[#f97316]"
                />
              </div>

              <label className="flex flex-col gap-1 rounded-[7px] border border-white/[0.1] bg-black/25 backdrop-blur-md p-2">
                <span className="text-[9.5px] font-mono text-[#c2a896]">LFO Routing Matrix</span>
                <select
                  aria-label="LFO Routing Matrix"
                  data-testid="analog-lfo-route-select"
                  value={lfoRoute}
                  onChange={(e) => updateSettings({ lfoRoute: e.target.value as AnalogLfoTarget })}
                  className="bg-black/35 border border-white/[0.12] rounded px-2 py-1 text-[10.5px] font-mono text-[#f7e7da] focus:outline-none focus:border-[#f97316]"
                >
                  {ANALOG_LFO_TARGETS.map((target) => (
                    <option key={target} value={target}>
                      LFO 1 → {target}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Middle 4 Cols: Interactive Draggable SVF Filter Response Curve */}
            <div className="col-span-12 md:col-span-4 flex flex-col gap-1">
              <div className="flex items-center justify-between text-[9.5px] font-mono">
                <span className="text-[#fed7aa] font-semibold">SVF Filter Response</span>
                <span
                  data-testid="svf-readout"
                  className="text-[#fb923c] font-bold tabular-nums"
                >
                  {svfCutoffHz >= 1000 ? `${(svfCutoffHz / 1000).toFixed(2)} kHz` : `${svfCutoffHz} Hz`} · Q {svfResonanceQ.toFixed(1)}
                </span>
              </div>
              <div className="rounded-[7px] border border-white/[0.1] bg-black/30 backdrop-blur-md p-1.5">
                <svg
                  ref={svfSvgRef}
                  data-testid="svf-filter-graph"
                  data-cutoff={svfCutoffHz}
                  data-resonance={svfResonanceQ}
                  viewBox={`0 0 ${svgW} ${svgH}`}
                  onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setIsDraggingSvf(true);
                    handleSvfPointer(e);
                  }}
                  onPointerMove={(e) => {
                    if (isDraggingSvf || e.buttons === 1) handleSvfPointer(e);
                  }}
                  onPointerUp={() => setIsDraggingSvf(false)}
                  className="w-full h-32 cursor-grab active:cursor-grabbing block touch-none"
                >
                  <line x1={padX} y1={padY + plotH * 0.375} x2={padX + plotW} y2={padY + plotH * 0.375} stroke="#281d16" strokeDasharray="2 2" />
                  <polygon points={areaPts} fill="rgba(249, 115, 22, 0.16)" />
                  <polyline
                    fill="none"
                    stroke="#f97316"
                    strokeWidth="2.2"
                    strokeLinejoin="round"
                    points={polyPts}
                  />
                  {/* Draggable Cutoff & Q Resonance Handle */}
                  <line x1={handleX} y1={padY} x2={handleX} y2={padY + plotH} stroke="#fb923c" strokeOpacity="0.35" strokeDasharray="2 2" />
                  <circle
                    data-testid="svf-handle"
                    cx={handleX}
                    cy={handleY}
                    r="6"
                    fill="#fb923c"
                    stroke="#120d0a"
                    strokeWidth="2"
                  />
                  <text x={padX + 2} y={svgH - 2} fill="#8a7464" fontSize="8" fontFamily="monospace">
                    30 Hz
                  </text>
                  <text x={svgW - padX - 32} y={svgH - 2} fill="#8a7464" fontSize="8" fontFamily="monospace">
                    18 kHz
                  </text>
                </svg>
              </div>
            </div>

            {/* Right 4 Cols: ADSR Envelope Sliders with numerical ms/sec readouts */}
            <div className="col-span-12 md:col-span-4 rounded-[7px] border border-white/[0.1] bg-black/25 backdrop-blur-md p-2.5 flex flex-col gap-1.5">
              <div className="text-[9.5px] font-mono font-bold text-[#fed7aa]">
                ADSR Amplitude &amp; Filter Envelope
              </div>

              {[
                {
                  label: 'Attack',
                  tid: 'analog-env-attack',
                  val: envAttackSec,
                  min: 0.002,
                  max: 2.5,
                  step: 0.005,
                  display: formatEnvelopeTime(envAttackSec),
                  onChange: (v: number) => updateSettings({ envAttackSec: v }, { attack: v }),
                },
                {
                  label: 'Decay',
                  tid: 'analog-env-decay',
                  val: envDecaySec,
                  min: 0.02,
                  max: 3.0,
                  step: 0.01,
                  display: formatEnvelopeTime(envDecaySec),
                  onChange: (v: number) => updateSettings({ envDecaySec: v }, { decay: v }),
                },
                {
                  label: 'Sustain',
                  tid: 'analog-env-sustain',
                  val: envSustainPct,
                  min: 0,
                  max: 100,
                  step: 1,
                  display: `${Math.round(envSustainPct)}%`,
                  onChange: (v: number) => updateSettings({ envSustainPct: v }, { sustain: v / 100 }),
                },
                {
                  label: 'Release',
                  tid: 'analog-env-release',
                  val: envReleaseSec,
                  min: 0.02,
                  max: 4.0,
                  step: 0.01,
                  display: formatEnvelopeTime(envReleaseSec),
                  onChange: (v: number) => updateSettings({ envReleaseSec: v }, { release: v }),
                },
              ].map((row) => (
                <div key={row.tid} className="flex items-center gap-2 text-[9.5px] font-mono">
                  <span className="w-12 text-[#b89f8d] shrink-0">{row.label}</span>
                  <input
                    type="range"
                    aria-label={row.label}
                    data-testid={row.tid}
                    min={row.min}
                    max={row.max}
                    step={row.step}
                    value={row.val}
                    onChange={(e) => row.onChange(Number(e.target.value))}
                    className="flex-1 h-1.5 bg-[#2e2119] rounded appearance-none cursor-pointer accent-[#f97316]"
                  />
                  <span
                    data-testid={`${row.tid}-readout`}
                    className="w-14 text-right text-[#fdba74] font-bold tabular-nums shrink-0"
                  >
                    {row.display}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // 3. FM CRYSTAL BELL / PLUCK (Glass-Morphism Translucent Panel + Fast-Decaying Spectrum)
  // ============================================================================
  if (instrumentId === 'fm_crystal_bell') {
    const fmRatio = settings.fmRatio ?? 3.5;
    const modDecayMs = settings.modDecayMs ?? 420;
    const shimmerAirBoost = settings.shimmerAirBoost ?? 64;
    const pitchEnvDepth = settings.pitchEnvDepth ?? 7;

    const ageSec = Math.max(0, (Date.now() - pluckTimestampMs) / 1000);
    const bars = computeFmSpectrumBars({
      fmRatio,
      modDecayMs,
      shimmerAirBoost,
      pitchEnvDepth,
      ageSec,
      numBars: 16,
    });

    return (
      <div
        data-testid="faceplate-fm_crystal_bell"
        className="flex-1 flex flex-col min-h-0 overflow-y-auto liquid-glass-surface select-none"
      >
        {renderFaceplateToolbar('#67e8f9', `FM Ratio ${fmRatio.toFixed(2)}x · Mod Decay ${modDecayMs} ms`)}

        <div
          className="flex-1 p-3 flex items-stretch justify-center min-h-0"
          style={{
            background:
              'radial-gradient(circle at 20% 20%, rgba(34, 211, 238, 0.14), transparent 55%), radial-gradient(circle at 80% 80%, rgba(167, 139, 250, 0.14), transparent 55%)',
          }}
        >
          {/* Glass-Morphism Translucent Panel */}
          <div className="w-full max-w-5xl rounded-lg border border-cyan-200/25 liquid-glass-card shadow-2xl p-3.5 grid grid-cols-12 gap-4 items-center min-h-[210px]">
            {/* Left 6 Cols: Fast-Decaying Harmonic Spectrum Bar Graph */}
            <div className="col-span-12 md:col-span-6 flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[10px] font-mono">
                <span className="text-[#cffafe] font-semibold flex items-center gap-1.5">
                  <Sparkles className="w-3 h-3 text-[#67e8f9]" />
                  <span>Harmonic Spectrum Analyzer</span>
                </span>
                <button
                  type="button"
                  data-testid="fm-trigger-pluck-btn"
                  onClick={() => setPluckTimestampMs(Date.now())}
                  className="px-2 py-0.5 rounded bg-cyan-300/15 hover:bg-cyan-300/25 border border-cyan-200/30 text-[#a5f3fc] text-[9px] font-bold cursor-pointer"
                >
                  Trigger Pluck
                </button>
              </div>

              <div
                data-testid="fm-spectrum-graph"
                className="h-32 rounded border border-white/15 bg-[#070d14]/75 p-2 flex items-end justify-between gap-1"
              >
                {bars.map((amp, idx) => (
                  <div
                    key={idx}
                    className="flex-1 h-full flex flex-col justify-end items-center gap-0.5"
                  >
                    <div
                      data-testid={`fm-bar-${idx}`}
                      className="w-full rounded-t-xs transition-[height] duration-75"
                      style={{
                        height: `${Math.round(amp * 100)}%`,
                        background:
                          idx === 0
                            ? 'linear-gradient(to top, #22d3ee, #ecfeff)'
                            : idx >= 10
                            ? 'linear-gradient(to top, #818cf8, #e0e7ff)'
                            : 'linear-gradient(to top, #06b6d4, #a5f3fc)',
                        boxShadow: amp > 0.45 ? '0 0 8px rgba(103, 232, 249, 0.45)' : 'none',
                      }}
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Right 6 Cols: FM Ratio, Modulator Decay, Shimmer/Air, Pitch Env Depth */}
            <div className="col-span-12 md:col-span-6 grid grid-cols-2 gap-2.5 rounded border border-white/15 bg-black/25 p-3">
              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-[10px] font-mono">
                  <span className="text-[#bae6fd]">FM Ratio</span>
                  <span
                    data-testid="fm-ratio-readout"
                    className="text-[#67e8f9] font-bold tabular-nums"
                  >
                    {fmRatio.toFixed(2)}x
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="FM Ratio"
                  data-testid="fm-ratio-slider"
                  min={0.5}
                  max={14.0}
                  step={0.25}
                  value={fmRatio}
                  onChange={(e) => {
                    setPluckTimestampMs(Date.now());
                    updateSettings({ fmRatio: Number(e.target.value) });
                  }}
                  className="w-full h-1.5 bg-cyan-950/80 rounded appearance-none cursor-pointer accent-[#67e8f9]"
                />
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex items-center justify-between text-[10px] font-mono">
                  <span className="text-[#bae6fd]">Modulator Decay</span>
                  <span
                    data-testid="fm-decay-readout"
                    className="text-[#67e8f9] font-bold tabular-nums"
                  >
                    {modDecayMs} ms
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Modulator Decay"
                  data-testid="fm-decay-slider"
                  min={40}
                  max={2500}
                  step={10}
                  value={modDecayMs}
                  onChange={(e) => {
                    setPluckTimestampMs(Date.now());
                    updateSettings({ modDecayMs: Number(e.target.value) });
                  }}
                  className="w-full h-1.5 bg-cyan-950/80 rounded appearance-none cursor-pointer accent-[#67e8f9]"
                />
              </div>

              <div className="flex flex-col gap-1 mt-1">
                <div className="flex items-center justify-between text-[10px] font-mono">
                  <span className="text-[#bae6fd]">Shimmer / Air Shelf</span>
                  <span
                    data-testid="fm-shimmer-readout"
                    className="text-[#c4b5fd] font-bold tabular-nums"
                  >
                    +{shimmerAirBoost}%
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Shimmer Air Boost"
                  data-testid="fm-shimmer-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={shimmerAirBoost}
                  onChange={(e) => {
                    setPluckTimestampMs(Date.now());
                    updateSettings({ shimmerAirBoost: Number(e.target.value) });
                  }}
                  className="w-full h-1.5 bg-indigo-950/80 rounded appearance-none cursor-pointer accent-[#a78bfa]"
                />
              </div>

              <div className="flex flex-col gap-1 mt-1">
                <div className="flex items-center justify-between text-[10px] font-mono">
                  <span className="text-[#bae6fd]">Pitch Env Depth</span>
                  <span
                    data-testid="fm-pitch-env-readout"
                    className="text-[#c4b5fd] font-bold tabular-nums"
                  >
                    {pitchEnvDepth >= 0 ? `+${pitchEnvDepth}` : pitchEnvDepth} st
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Pitch Envelope Depth"
                  data-testid="fm-pitch-env-slider"
                  min={-24}
                  max={24}
                  step={1}
                  value={pitchEnvDepth}
                  onChange={(e) => {
                    setPluckTimestampMs(Date.now());
                    updateSettings({ pitchEnvDepth: Number(e.target.value) });
                  }}
                  className="w-full h-1.5 bg-indigo-950/80 rounded appearance-none cursor-pointer accent-[#a78bfa]"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // 4. WARM AMBIENT PAD (Floating Cloud Morph + Slow Attack up to 10s + LFO Sweep + Chorus)
  // ============================================================================
  if (instrumentId === 'warm_ambient_pad') {
    const padAttackSec = settings.padAttackSec ?? 2.8;
    const padLfoSweepHz = settings.padLfoSweepHz ?? 0.28;
    const chorusEnsembleMix = settings.chorusEnsembleMix ?? 66;
    const airBoostDb = settings.airBoostDb ?? 5.5;

    const svgW = 280;
    const svgH = 116;
    const clouds = computeCloudMorphLayers({
      driftHz: padLfoSweepHz,
      attackSec: padAttackSec,
      chorusMixPct: chorusEnsembleMix,
      airBoostDb,
      timeSec: animTimeSec,
      widthPx: svgW,
      heightPx: svgH,
    });

    return (
      <div
        data-testid="faceplate-warm_ambient_pad"
        className="flex-1 flex flex-col min-h-0 overflow-y-auto liquid-glass-surface select-none"
      >
        {renderFaceplateToolbar('#c084fc', `Cloud Morph · Attack ${padAttackSec.toFixed(1)}s · LFO ${padLfoSweepHz.toFixed(2)} Hz`)}

        <div className="flex-1 p-3 flex items-stretch justify-center min-h-0">
          <div className="w-full max-w-5xl rounded border border-purple-400/25 liquid-glass-card shadow-xl p-3.5 grid grid-cols-12 gap-4 items-center min-h-[210px]">
            {/* Left 5 Cols: Soft Floating Cloud Morph Animation */}
            <div className="col-span-12 md:col-span-5 flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[10px] font-mono">
                <span className="text-[#e9d5ff] font-semibold">Morphing Cloud Field</span>
                <span className="text-[#c084fc] tabular-nums">
                  Drift {padLfoSweepHz.toFixed(2)} Hz
                </span>
              </div>

              <div className="rounded-[7px] border border-purple-300/20 bg-black/30 backdrop-blur-md p-1 overflow-hidden">
                <svg
                  data-testid="pad-cloud-svg"
                  viewBox={`0 0 ${svgW} ${svgH}`}
                  className="w-full h-32 block"
                >
                  <defs>
                    <filter id="padCloudBlur" x="-30%" y="-30%" width="160%" height="160%">
                      <feGaussianBlur stdDeviation="11" />
                    </filter>
                  </defs>
                  {clouds.map((blob, idx) => (
                    <ellipse
                      key={idx}
                      cx={blob.cx}
                      cy={blob.cy}
                      rx={blob.rx}
                      ry={blob.ry}
                      fill={idx % 2 === 0 ? '#a855f7' : '#f472b6'}
                      fillOpacity={blob.opacity}
                      filter="url(#padCloudBlur)"
                    />
                  ))}
                </svg>
              </div>
            </div>

            {/* Right 7 Cols: Slow Attack (up to 10s), Filter LFO Sweep Speed, Chorus Blend, Air Boost */}
            <div className="col-span-12 md:col-span-7 grid grid-cols-12 gap-3 items-center rounded-[7px] border border-white/[0.1] bg-black/25 backdrop-blur-md p-3">
              <div className="col-span-7 flex flex-col gap-3">
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[10px] font-mono">
                    <span className="text-[#d8b4fe]">Slow Attack (up to 10s)</span>
                    <span
                      data-testid="pad-attack-readout"
                      className="text-[#f3e8ff] font-bold tabular-nums"
                    >
                      {padAttackSec.toFixed(1)} s
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Slow Attack Time"
                    data-testid="pad-attack-slider"
                    min={0.1}
                    max={10.0}
                    step={0.1}
                    value={padAttackSec}
                    onChange={(e) => {
                      const sec = Number(e.target.value);
                      updateSettings({ padAttackSec: sec }, { attack: sec });
                    }}
                    className="w-full h-1.5 bg-[#291c42] rounded appearance-none cursor-pointer accent-[#c084fc]"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[10px] font-mono">
                    <span className="text-[#d8b4fe]">Filter Cutoff LFO Sweep</span>
                    <span
                      data-testid="pad-lfo-readout"
                      className="text-[#f3e8ff] font-bold tabular-nums"
                    >
                      {padLfoSweepHz.toFixed(2)} Hz
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Filter Cutoff LFO Sweep Speed"
                    data-testid="pad-lfo-slider"
                    min={0.05}
                    max={2.5}
                    step={0.05}
                    value={padLfoSweepHz}
                    onChange={(e) => updateSettings({ padLfoSweepHz: Number(e.target.value) })}
                    className="w-full h-1.5 bg-[#291c42] rounded appearance-none cursor-pointer accent-[#e879f9]"
                  />
                </div>
              </div>

              <div className="col-span-5 grid grid-cols-2 gap-2 justify-items-center">
                <RotaryKnob
                  label="Chorus Mix"
                  value={chorusEnsembleMix}
                  min={0}
                  max={100}
                  step={1}
                  defaultValue={66}
                  size={42}
                  color="#c084fc"
                  labelClassName="text-[#d8b4fe]"
                  valueClassName="text-[#f3e8ff] font-bold"
                  formatValue={(v) => `${Math.round(v)}%`}
                  onChange={(v) =>
                    updateSettings(
                      { chorusEnsembleMix: Math.round(v) },
                      { fx: { ...track.fx, chorus: Math.round(v) / 100 } }
                    )
                  }
                />
                <RotaryKnob
                  label="Air Boost"
                  value={airBoostDb}
                  min={0}
                  max={12}
                  step={0.5}
                  defaultValue={5.5}
                  size={42}
                  color="#f472b6"
                  labelClassName="text-[#d8b4fe]"
                  valueClassName="text-[#fbcfe8] font-bold"
                  formatValue={(v) => `+${v.toFixed(1)} dB`}
                  onChange={(v) => updateSettings({ airBoostDb: v })}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // 5. CHIPTUNE / 8-BIT RETRO SYNTH (CRT Scanlines, Pixel Aesthetic, 16 Step LEDs)
  // ============================================================================
  const pwmDutyPct = settings.pwmDutyPct ?? 25;
  const bitcrushBits = settings.bitcrushBits ?? 4;
  const arpMode: ChiptuneArpMode = settings.arpMode || 'Up';
  const chipSteps = normalizeChipSteps(settings.chipSteps);
  const arpIntervals = computeArpNoteSequence(arpMode);

  const wavePts = sampleChiptunePulseWave(pwmDutyPct, bitcrushBits, 64);
  const crtW = 260;
  const crtH = 74;
  const crtPoly = wavePts
    .map((pt) => {
      const x = (pt.xNorm * crtW).toFixed(1);
      const y = (crtH / 2 - pt.yNorm * (crtH * 0.36)).toFixed(1);
      return `${x},${y}`;
    })
    .join(' ');

  const toggleChipStep = (idx: number) => {
    const next = [...chipSteps];
    next[idx] = !next[idx];
    updateSettings({ chipSteps: next });
  };

  return (
    <div
      data-testid="faceplate-chiptune_retro"
      className="flex-1 flex flex-col min-h-0 overflow-y-auto liquid-glass-surface select-none"
    >
      {renderFaceplateToolbar('#4ade80', `CRT 8-Bit · PWM ${pwmDutyPct}% · ${bitcrushBits}-Bit · Arp ${arpMode}`)}

      <div className="flex-1 p-2.5 flex items-stretch justify-center min-h-0">
        {/* Retro CRT Chassis with Subtle Scanlines */}
        <div
          className="w-full max-w-5xl border-2 border-[#2a4d30] liquid-glass-card shadow-xl p-3 flex flex-col justify-between gap-2.5 relative overflow-hidden min-h-[214px]"
          style={{
            backgroundImage:
              'repeating-linear-gradient(0deg, rgba(0,0,0,0.22) 0px, rgba(0,0,0,0.22) 1px, transparent 1px, transparent 3px), var(--glass-card-bg)',
          }}
        >
          {/* Upper Row: CRT Phosphor Pulse Scope + PWM / Bitcrush / Arp Controls */}
          <div className="grid grid-cols-12 gap-3 items-center">
            <div className="col-span-12 md:col-span-5 border border-[#2d5e35] bg-[#040a05] p-2">
              <div className="flex items-center justify-between text-[9.5px] font-mono font-bold uppercase tracking-wider text-[#4ade80] mb-1">
                <span>CRT OSC · {bitcrushBits}-BIT</span>
                <span className="text-[#facc15]">ARP [{arpIntervals.join(',')}]</span>
              </div>
              <svg
                data-testid="chiptune-crt-wave"
                viewBox={`0 0 ${crtW} ${crtH}`}
                className="w-full h-16 block"
              >
                <line x1={0} y1={crtH / 2} x2={crtW} y2={crtH / 2} stroke="#143319" />
                <polyline
                  fill="none"
                  stroke="#4ade80"
                  strokeWidth="2.2"
                  shapeRendering="crispEdges"
                  points={crtPoly}
                />
              </svg>
            </div>

            <div className="col-span-12 md:col-span-7 grid grid-cols-12 gap-3 items-center border border-[#234729] bg-[#050d06] p-2.5">
              {/* PWM & Bitcrush Sliders */}
              <div className="col-span-7 flex flex-col gap-2.5">
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[10px] font-mono font-bold uppercase text-[#86efac]">
                    <span>PWM Duty Cycle</span>
                    <span data-testid="chip-pwm-readout" className="text-[#facc15] tabular-nums">
                      {pwmDutyPct}%
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Pulse Width Modulation"
                    data-testid="chip-pwm-slider"
                    min={10}
                    max={90}
                    step={1}
                    value={pwmDutyPct}
                    onChange={(e) => updateSettings({ pwmDutyPct: Number(e.target.value) })}
                    className="w-full h-2 bg-[#122b16] appearance-none cursor-pointer accent-[#4ade80]"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[10px] font-mono font-bold uppercase text-[#86efac]">
                    <span>Bitcrush Depth (8→2 Bit)</span>
                    <span data-testid="chip-bitcrush-readout" className="text-[#facc15] tabular-nums">
                      {bitcrushBits}-BIT
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Bitcrush Depth"
                    data-testid="chip-bitcrush-slider"
                    min={2}
                    max={8}
                    step={1}
                    value={bitcrushBits}
                    onChange={(e) => updateSettings({ bitcrushBits: Number(e.target.value) })}
                    className="w-full h-2 bg-[#122b16] appearance-none cursor-pointer accent-[#facc15]"
                  />
                </div>
              </div>

              {/* Arpeggiator Mode */}
              <div className="col-span-5 flex flex-col gap-1.5">
                <span className="text-[10px] font-mono font-bold uppercase text-[#86efac]">
                  Arpeggiator Mode
                </span>
                <div className="grid grid-cols-3 gap-1 bg-[#030704] p-1 border border-[#234729] font-mono text-[10px] font-bold uppercase">
                  {(['Up', 'Down', 'Random'] as ChiptuneArpMode[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      data-testid={`chip-arp-${mode.toLowerCase()}`}
                      onClick={() => updateSettings({ arpMode: mode })}
                      className={`py-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                        arpMode === mode
                          ? 'bg-[#4ade80] text-[#041106]'
                          : 'text-[#5b8c64] hover:text-[#bbf7d0]'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Row: 16 Step-Sequencer LED Buttons */}
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-[9px] font-mono font-bold uppercase tracking-wider text-[#6fb87b]">
              <span>16-Step Pattern Sequencer</span>
              <span>{chipSteps.filter(Boolean).length}/16 Active Steps</span>
            </div>
            <div className="grid grid-cols-16 gap-1">
              {chipSteps.map((on, idx) => {
                const isPlayhead = activeChipStep === idx;
                return (
                  <button
                    key={idx}
                    type="button"
                    data-testid={`chip-step-${idx}`}
                    data-active={on ? 'true' : 'false'}
                    onClick={() => toggleChipStep(idx)}
                    className={`h-8 border font-mono text-[9px] font-black flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                      on
                        ? 'bg-[#133319] border-[#4ade80] text-[#dcfce7]'
                        : 'bg-[#060c07] border-[#1f3b23] text-[#4a6b4f] hover:border-[#3c7344]'
                    }`}
                    title={`Step ${idx + 1} (${on ? 'ON' : 'OFF'})`}
                  >
                    <span
                      className={`w-2.5 h-1.5 ${
                        on
                          ? isPlayhead
                            ? 'bg-[#facc15] shadow-[0_0_6px_#facc15]'
                            : 'bg-[#4ade80] shadow-[0_0_5px_#4ade80]'
                          : isPlayhead
                          ? 'bg-[#854d0e]'
                          : 'bg-[#172b1a]'
                      }`}
                    />
                    <span>{idx + 1}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
