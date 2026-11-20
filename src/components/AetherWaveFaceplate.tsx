import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Cpu,
  GripVertical,
  Music,
  Plus,
  RotateCcw,
  Sliders,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  AetherEnvelopeState,
  AetherFilterModel,
  AetherFilterState,
  AetherLfoMode,
  AetherLfoSyncRate,
  AetherModRoute,
  AetherModSourceId,
  AetherModTargetId,
  AetherNoiseType,
  AetherOscState,
  AetherTab,
  AetherWarpMode,
  AetherWaveSettings,
  Track,
} from '../types/daw';
import {
  AETHER_FILTER_MODELS,
  AETHER_LFO_SYNC_RATES,
  AETHER_MOD_SOURCE_META,
  AETHER_MOD_TARGET_LABELS,
  AETHER_WARP_MODES,
  LFO_SHAPE_PRESETS,
  computeEnvelopeNormalizedPoints,
  computeFilterResponseCurve,
  computeModulatedTargetPreview,
  computeUnisonSpreadLines,
  createDefaultAetherWaveSettings,
  evaluateLfoAtPhase,
  sampleWavetableSlice,
  upsertModulationRoute,
} from '../utils/aetherWave';
import { RotaryKnob } from './RotaryKnob';
import { MasterFxDeviceStrip } from './MasterFxDeviceStrip';
import { createDefaultAetherFxChain } from '../utils/masterFxRack';

export interface AetherNotePing {
  pitch: number;
  velocity: number;
  timestamp: number;
}

interface AetherWaveFaceplateProps {
  track: Track;
  bpm?: number;
  isPlaying?: boolean;
  onUpdateTrack: (trackId: string, updates: Partial<Track>) => void;
  onOpenPianoRoll: () => void;
  lastNoteEvent?: AetherNotePing | null;
}

interface ModulatedKnobProps {
  targetId: AetherModTargetId;
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  defaultValue: number;
  size?: number;
  color: string;
  formatValue: (v: number) => string;
  onChange: (v: number) => void;
  modRoutes: AetherModRoute[];
  sourceLevels: Record<AetherModSourceId, number>;
  armedSource: AetherModSourceId | null;
  onAssignModSource: (source: AetherModSourceId, target: AetherModTargetId) => void;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeSvgArc(cx: number, cy: number, r: number, startAngle: number, endAngle: number) {
  const start = polarToCartesian(cx, cy, r, startAngle);
  const end = polarToCartesian(cx, cy, r, endAngle);
  const diff = Math.abs(endAngle - startAngle);
  const largeArcFlag = diff > 180 ? '1' : '0';
  const sweepFlag = endAngle >= startAngle ? '1' : '0';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArcFlag} ${sweepFlag} ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

const ModulatedKnob: React.FC<ModulatedKnobProps> = ({
  targetId,
  label,
  value,
  min,
  max,
  step = 1,
  defaultValue,
  size = 32,
  color,
  formatValue,
  onChange,
  modRoutes,
  sourceLevels,
  armedSource,
  onAssignModSource,
}) => {
  const [isDragTarget, setIsDragTarget] = useState(false);
  const baseNorm = Math.max(0, Math.min(1, (value - min) / Math.max(0.0001, max - min)));
  const preview = computeModulatedTargetPreview(baseNorm, targetId, modRoutes, sourceLevels);
  const hasMods = preview.activeRoutes.length > 0;
  const primarySource = preview.activeRoutes[0]?.source;
  const ringColor = primarySource ? AETHER_MOD_SOURCE_META[primarySource].color : color;

  const ringSize = size + 10;
  const cx = ringSize / 2;
  const cy = ringSize / 2;
  const r = ringSize / 2 - 2.5;

  const normToAngle = (n: number) => -135 + Math.max(0, Math.min(1, n)) * 270;
  const arcStartDeg = normToAngle(preview.minRangeNorm);
  const arcEndDeg = normToAngle(preview.maxRangeNorm);
  const dotPos = polarToCartesian(cx, cy, r, normToAngle(preview.liveNormalized));

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragTarget(false);
    const src = e.dataTransfer.getData('application/x-aether-mod') as AetherModSourceId | '';
    if (src && AETHER_MOD_SOURCE_META[src]) {
      onAssignModSource(src, targetId);
    }
  };

  return (
    <div
      data-testid={`aether-knob-${targetId}`}
      data-modulated-by={preview.activeRoutes.map((route) => route.source).join(',')}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('application/x-aether-mod')) {
          e.preventDefault();
          setIsDragTarget(true);
        }
      }}
      onDragLeave={() => setIsDragTarget(false)}
      onDrop={handleDrop}
      onClick={() => {
        if (armedSource) {
          onAssignModSource(armedSource, targetId);
        }
      }}
      className={`relative flex flex-col items-center rounded p-0.5 transition-all ${
        isDragTarget
          ? 'ring-2 ring-[#57d99f] bg-[#192820]'
          : armedSource
          ? 'ring-1 ring-dashed ring-[#57d99f]/60 cursor-crosshair'
          : ''
      }`}
      title={
        hasMods
          ? `${label}: modulated by ${preview.activeRoutes
              .map((rt) => AETHER_MOD_SOURCE_META[rt.source].shortLabel)
              .join(', ')}`
          : armedSource
          ? `Click to modulate ${label} with ${AETHER_MOD_SOURCE_META[armedSource].shortLabel}`
          : `${label} (drop LFO / ENV / MACRO here)`
      }
    >
      <div className="relative flex items-center justify-center" style={{ width: ringSize, height: ringSize }}>
        {hasMods && (
          <svg
            width={ringSize}
            height={ringSize}
            viewBox={`0 0 ${ringSize} ${ringSize}`}
            className="absolute inset-0 pointer-events-none"
          >
            {Math.abs(arcEndDeg - arcStartDeg) > 1.5 && (
              <path
                data-testid={`aether-mod-arc-${targetId}`}
                d={describeSvgArc(cx, cy, r, arcStartDeg, arcEndDeg)}
                fill="none"
                stroke={ringColor}
                strokeWidth="2.4"
                strokeLinecap="round"
                opacity="0.72"
              />
            )}
            <circle
              data-testid={`aether-mod-dot-${targetId}`}
              cx={dotPos.x}
              cy={dotPos.y}
              r="2.6"
              fill={ringColor}
              stroke="#0e1210"
              strokeWidth="0.9"
            />
          </svg>
        )}

        <div className="relative z-10">
          <RotaryKnob
            label={label}
            value={value}
            min={min}
            max={max}
            step={step}
            defaultValue={defaultValue}
            size={size}
            color={hasMods ? ringColor : color}
            formatValue={formatValue}
            onChange={onChange}
          />
        </div>
      </div>
    </div>
  );
};

export const AetherWaveFaceplate: React.FC<AetherWaveFaceplateProps> = ({
  track,
  bpm = 128,
  isPlaying = false,
  onUpdateTrack,
  onOpenPianoRoll,
  lastNoteEvent,
}) => {
  const defaults = createDefaultAetherWaveSettings();
  const saved = track.instrumentSettings?.aetherWave;
  const synth: AetherWaveSettings = saved
    ? {
        ...defaults,
        ...saved,
        oscs: saved.oscs || defaults.oscs,
        noise: saved.noise || defaults.noise,
        filters: saved.filters || defaults.filters,
        envelopes: saved.envelopes || defaults.envelopes,
        lfos: saved.lfos || defaults.lfos,
        macros: saved.macros || defaults.macros,
        modRoutes: saved.modRoutes || defaults.modRoutes,
        fx: saved.fx || defaults.fx,
        adv: saved.adv || defaults.adv,
      }
    : defaults;

  const [phaseSec, setPhaseSec] = useState<number>(0);
  const [pulseBoost, setPulseBoost] = useState<number>(0);
  const [armedSource, setArmedSource] = useState<AetherModSourceId | null>(null);
  const [envDragNode, setEnvDragNode] = useState<'attack' | 'decay' | 'release' | null>(null);
  const [isDrawingLfo, setIsDrawingLfo] = useState<boolean>(false);

  const lfoCanvasRef = useRef<SVGSVGElement | null>(null);
  const envCanvasRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (lastNoteEvent && lastNoteEvent.timestamp > 0) {
      setPulseBoost(1);
      const t = window.setTimeout(() => setPulseBoost(0), 280);
      return () => window.clearTimeout(t);
    }
  }, [lastNoteEvent]);

  // Animate LFO / modulation ring dots only during playback or note trigger pulse
  useEffect(() => {
    if (!isPlaying && pulseBoost <= 0) return;
    let rafId = 0;
    const startMs = performance.now();
    const tick = (now: number) => {
      setPhaseSec((now - startMs) / 1000);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, pulseBoost]);

  const updateSynth = (partial: Partial<AetherWaveSettings>) => {
    onUpdateTrack(track.id, {
      instrumentSettings: {
        ...(track.instrumentSettings || {}),
        aetherWave: {
          ...synth,
          ...partial,
        },
      },
    });
  };

  const updateOsc = (idx: 0 | 1 | 2, partial: Partial<AetherOscState>) => {
    const nextOscs: [AetherOscState, AetherOscState, AetherOscState] = [
      idx === 0 ? { ...synth.oscs[0], ...partial } : synth.oscs[0],
      idx === 1 ? { ...synth.oscs[1], ...partial } : synth.oscs[1],
      idx === 2 ? { ...synth.oscs[2], ...partial } : synth.oscs[2],
    ];
    updateSynth({ oscs: nextOscs });
  };

  const updateFilter = (idx: 0 | 1, partial: Partial<AetherFilterState>) => {
    const nextFilters: [AetherFilterState, AetherFilterState] = [
      idx === 0 ? { ...synth.filters[0], ...partial } : synth.filters[0],
      idx === 1 ? { ...synth.filters[1], ...partial } : synth.filters[1],
    ];
    updateSynth({ filters: nextFilters });
  };

  const handleAssignModSource = (source: AetherModSourceId, target: AetherModTargetId) => {
    const nextRoutes = upsertModulationRoute(synth.modRoutes, source, target, 0.35);
    updateSynth({ modRoutes: nextRoutes });
    setArmedSource(null);
  };

  const beatsPerSec = Math.max(40, Math.min(260, bpm)) / 60;
  const rateBeats: Record<AetherLfoSyncRate, number> = {
    '1/1': 4,
    '1/2': 2,
    '1/4': 1,
    '1/8': 0.5,
    '1/16': 0.25,
    '1/16T': 0.1667,
  };
  const lfoPhase0 = (phaseSec * beatsPerSec) / rateBeats[synth.lfos[0].rateSync];
  const lfoPhase1 = (phaseSec * beatsPerSec) / rateBeats[synth.lfos[1].rateSync];
  const lfoPhase2 = (phaseSec * beatsPerSec) / rateBeats[synth.lfos[2].rateSync];
  const lfoPhase3 = (phaseSec * beatsPerSec) / rateBeats[synth.lfos[3].rateSync];

  const isModActive = isPlaying || pulseBoost > 0;
  const sourceLevels: Record<AetherModSourceId, number> = {
    env_1: isModActive ? 0.45 + 0.35 * Math.sin(phaseSec * 2.2) : 0.65,
    env_2: isModActive ? 0.4 + 0.38 * Math.abs(Math.sin(phaseSec * 1.8)) : 0.52,
    env_3: isModActive ? 0.5 + 0.3 * Math.cos(phaseSec * 1.3) : 0.48,
    lfo_1: evaluateLfoAtPhase(synth.lfos[0].points, isModActive ? lfoPhase0 : 0.25),
    lfo_2: evaluateLfoAtPhase(synth.lfos[1].points, isModActive ? lfoPhase1 : 0.25),
    lfo_3: evaluateLfoAtPhase(synth.lfos[2].points, isModActive ? lfoPhase2 : 0.25),
    lfo_4: evaluateLfoAtPhase(synth.lfos[3].points, isModActive ? lfoPhase3 : 0.25),
    macro_1: synth.macros[0].value / 100,
    macro_2: synth.macros[1].value / 100,
    macro_3: synth.macros[2].value / 100,
    macro_4: synth.macros[3].value / 100,
  };

  const activeEnv = synth.envelopes[synth.selectedEnvIndex] || synth.envelopes[0];
  const activeLfo = synth.lfos[synth.selectedLfoIndex] || synth.lfos[0];
  const activeLfoPhase = isModActive
    ? synth.selectedLfoIndex === 0
      ? lfoPhase0 % 1
      : synth.selectedLfoIndex === 1
      ? lfoPhase1 % 1
      : synth.selectedLfoIndex === 2
      ? lfoPhase2 % 1
      : lfoPhase3 % 1
    : 0.25;

  const updateSelectedEnv = (partial: Partial<AetherEnvelopeState>) => {
    const nextEnvs = synth.envelopes.map((env, i) =>
      i === synth.selectedEnvIndex ? { ...env, ...partial } : env
    ) as AetherWaveSettings['envelopes'];
    updateSynth({ envelopes: nextEnvs });
  };

  const updateSelectedLfoPoints = (clientX: number, clientY: number) => {
    const svg = lfoCanvasRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const nx = Math.max(0.02, Math.min(0.98, (clientX - rect.left) / Math.max(1, rect.width)));
    const ny = Math.max(0.02, Math.min(0.98, 1 - (clientY - rect.top) / Math.max(1, rect.height)));
    const pts = [...activeLfo.points];
    let closestIdx = -1;
    let bestDist = 0.08;
    for (let i = 0; i < pts.length; i++) {
      const d = Math.abs(pts[i].x - nx);
      if (d < bestDist) {
        bestDist = d;
        closestIdx = i;
      }
    }
    if (closestIdx >= 0) {
      pts[closestIdx] = {
        x: closestIdx === 0 ? 0 : closestIdx === pts.length - 1 ? 1 : Number(nx.toFixed(3)),
        y: Number(ny.toFixed(3)),
      };
    } else {
      pts.push({ x: Number(nx.toFixed(3)), y: Number(ny.toFixed(3)) });
    }
    const sorted = pts.sort((a, b) => a.x - b.x);
    const nextLfos = synth.lfos.map((l, i) =>
      i === synth.selectedLfoIndex ? { ...l, points: sorted } : l
    ) as AetherWaveSettings['lfos'];
    updateSynth({ lfos: nextLfos });
  };

  const renderModHandle = (sourceId: AetherModSourceId, shortText: string) => {
    const meta = AETHER_MOD_SOURCE_META[sourceId];
    const isArmed = armedSource === sourceId;
    return (
      <button
        type="button"
        draggable
        data-testid={`aether-mod-source-${sourceId}`}
        onDragStart={(e) => {
          e.dataTransfer.setData('application/x-aether-mod', sourceId);
          e.dataTransfer.effectAllowed = 'link';
        }}
        onClick={() => setArmedSource(isArmed ? null : sourceId)}
        className={`px-1.5 py-0.5 rounded text-[8.5px] font-mono font-bold flex items-center gap-0.5 cursor-grab active:cursor-grabbing border transition-all ${
          isArmed ? 'ring-2 ring-white scale-105' : 'hover:brightness-110'
        }`}
        style={{
          backgroundColor: `${meta.color}20`,
          borderColor: meta.color,
          color: meta.color,
        }}
        title={`Drag ${shortText} onto any knob (or click to arm, then click a knob)`}
      >
        <GripVertical className="w-2.5 h-2.5" />
        <span>{shortText}</span>
      </button>
    );
  };

  const envGeom = computeEnvelopeNormalizedPoints(activeEnv);
  const fallbackFxChain = useMemo(() => createDefaultAetherFxChain(), []);

  return (
    <div
      data-testid="aether-wave-faceplate"
      className="flex-1 flex flex-col liquid-glass-surface text-[#e8dfd8] overflow-hidden min-h-0"
    >
      {/* Top Flagship Header + Tabs (OSC, MATRIX, FX, ADV) */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-white/[0.04] backdrop-blur-md border-b border-white/[0.08] shrink-0 text-[10.5px]">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="w-2.5 h-2.5 rounded-xs bg-gradient-to-br from-[#57d99f] to-[#d4a359]" />
            <span className="font-extrabold tracking-tight text-[#e8dfd8] text-xs">
              Aether Wave
            </span>
          </div>

          {/* 4 Main Architecture Tabs */}
          <div className="flex items-center gap-0.5 bg-white/[0.04] backdrop-blur-md p-0.5 rounded-[7px] border border-white/[0.09] font-mono text-[10px]">
            {(['OSC', 'MATRIX', 'FX', 'ADV'] as AetherTab[]).map((tab) => (
              <button
                key={tab}
                type="button"
                data-testid={`aether-tab-${tab}`}
                onClick={() => updateSynth({ activeTab: tab })}
                className={`px-2.5 py-0.5 rounded font-bold transition-colors cursor-pointer ${
                  synth.activeTab === tab
                    ? 'bg-[#57d99f] text-stone-950'
                    : 'text-[#8e9e95] hover:text-white'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          <span className="text-[9.5px] font-mono text-[#7e8f86] hidden md:inline truncate">
            {synth.patchName} · 3×WT + Sub · Dual Filter
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {armedSource && (
            <button
              type="button"
              onClick={() => setArmedSource(null)}
              className="px-2 py-0.5 rounded bg-[#57d99f]/20 border border-[#57d99f] text-[#57d99f] text-[9.5px] font-mono cursor-pointer"
            >
              Mod Armed: {AETHER_MOD_SOURCE_META[armedSource].shortLabel} (click knob) ×
            </button>
          )}
          <button
            type="button"
            data-testid="instrument-preview-btn"
            onClick={() => {
              setPulseBoost(1);
              window.setTimeout(() => setPulseBoost(0), 320);
            }}
            className="px-2 py-1 rounded-[6px] bg-white/[0.05] hover:bg-[#57d99f] hover:text-stone-950 text-[#9be28f] border border-white/[0.1] text-[10px] font-bold flex items-center gap-1 transition-colors cursor-pointer liquid-glass-interactive"
          >
            <Sparkles className="w-3 h-3" />
            <span>Pulse Mod</span>
          </button>
          <button
            type="button"
            onClick={() => updateSynth(createDefaultAetherWaveSettings())}
            className="px-2 py-1 rounded-[6px] bg-white/[0.04] hover:bg-white/[0.09] text-[#8e9e95] hover:text-white border border-white/[0.09] text-[10px] flex items-center gap-1 cursor-pointer liquid-glass-interactive"
          >
            <RotateCcw className="w-3 h-3" />
            <span className="hidden sm:inline">Reset</span>
          </button>
          <button
            type="button"
            onClick={onOpenPianoRoll}
            className="px-2.5 py-1 rounded bg-[#57d99f] hover:bg-[#6ee7b7] text-stone-950 font-bold text-[10px] flex items-center gap-1 cursor-pointer"
          >
            <Music className="w-3 h-3" />
            <span>Piano Roll</span>
          </button>
        </div>
      </div>

      {/* ================================================================= */}
      {/* TAB 1: OSC (3 Wavetables + Noise/Sub + Dual Filters + Modulation) */}
      {/* ================================================================= */}
      {synth.activeTab === 'OSC' && (
        <div className="flex-1 overflow-auto p-2.5 space-y-2.5 min-h-0">
          {/* SECTION 1: 3 Oscillators + Noise/Sub Sampler */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2">
            {([0, 1, 2] as const).map((oscIdx) => {
              const osc = synth.oscs[oscIdx];
              const posTarget = (`osc${oscIdx + 1}_pos`) as AetherModTargetId;
              const warpTarget = (`osc${oscIdx + 1}_warp`) as AetherModTargetId;
              const detuneTarget = (`osc${oscIdx + 1}_detune`) as AetherModTargetId;
              const levelTarget = (`osc${oscIdx + 1}_level`) as AetherModTargetId;

              const modPosPreview = computeModulatedTargetPreview(
                osc.position / 100,
                posTarget,
                synth.modRoutes,
                sourceLevels
              );
              const livePos = modPosPreview.liveNormalized * 100;
              const frontSamples = sampleWavetableSlice(livePos, osc.warpMode, osc.warpAmount, 72);
              const backOffsets = [0.78, 0.56, 0.34];
              const unisonLines = computeUnisonSpreadLines(osc.unisonVoices, osc.unisonDetune);

              const frontPath = frontSamples
                .map((v, i) => {
                  const x = 14 + (i / (frontSamples.length - 1)) * 186;
                  const y = 44 - v * 22;
                  return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
                })
                .join(' ');

              const oscAccent = oscIdx === 0 ? '#57d99f' : oscIdx === 1 ? '#9be28f' : '#c0a9cc';

              return (
                <div
                  key={oscIdx}
                  data-testid={`aether-osc-${oscIdx + 1}`}
                  className={`rounded-lg border p-2 flex flex-col gap-1.5 transition-opacity liquid-glass-card ${
                    osc.enabled
                      ? 'border-white/[0.12]'
                      : 'border-white/[0.06] opacity-65'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <button
                        type="button"
                        data-testid={`aether-osc-${oscIdx + 1}-toggle`}
                        onClick={() => updateOsc(oscIdx, { enabled: !osc.enabled })}
                        className={`px-1.5 py-0.5 rounded text-[9px] font-bold font-mono cursor-pointer ${
                          osc.enabled
                            ? 'text-stone-950'
                            : 'bg-[#1f2823] text-[#7e8f86]'
                        }`}
                        style={osc.enabled ? { backgroundColor: oscAccent } : undefined}
                      >
                        OSC {oscIdx + 1}
                      </button>
                      <span className="text-[9.5px] font-mono text-[#a5b5ad] truncate">
                        {osc.wavetableName}
                      </span>
                    </div>
                    <span className="text-[8.5px] font-mono text-[#7e8f86] tabular-nums shrink-0">
                      {osc.semitone >= 0 ? `+${osc.semitone}` : osc.semitone}st
                    </span>
                  </div>

                  {/* 3D / 2D Morphing Wavetable SVG Box */}
                  <div className="rounded-[7px] border border-white/[0.09] bg-black/30 backdrop-blur-md p-1">
                    <svg
                      viewBox="0 0 212 72"
                      data-testid={`aether-osc-${oscIdx + 1}-wave`}
                      className="w-full h-16"
                    >
                      {backOffsets.map((depth, dIdx) => {
                        const depthSamples = sampleWavetableSlice(
                          Math.max(0, Math.min(100, livePos - (dIdx + 1) * 18)),
                          osc.warpMode,
                          osc.warpAmount * 0.7,
                          48
                        );
                        const shiftX = (dIdx + 1) * -4;
                        const shiftY = (dIdx + 1) * -5.5;
                        const dPath = depthSamples
                          .map((v, i) => {
                            const x = 14 + shiftX + (i / (depthSamples.length - 1)) * 186;
                            const y = 44 + shiftY - v * 17;
                            return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
                          })
                          .join(' ');
                        return (
                          <path
                            key={dIdx}
                            d={dPath}
                            fill="none"
                            stroke={oscAccent}
                            strokeWidth="0.9"
                            opacity={0.14 + (1 - depth) * 0.16}
                          />
                        );
                      })}
                      <line x1="12" y1="44" x2="202" y2="44" stroke="#1e2721" strokeWidth="0.8" />
                      <path d={frontPath} fill="none" stroke={oscAccent} strokeWidth="2" />
                    </svg>

                    {/* Unison Stereo Spread Visualizer */}
                    <div
                      data-testid={`aether-osc-${oscIdx + 1}-unison-viz`}
                      className="relative h-3.5 mt-0.5 rounded bg-black/30 border border-white/[0.08] overflow-hidden"
                      title={`Unison: ${osc.unisonVoices} voices across stereo field`}
                    >
                      {unisonLines.map((line, idx) => (
                        <span
                          key={idx}
                          className="absolute top-0.5 bottom-0.5 w-[2px] rounded-full"
                          style={{
                            left: `${50 + line.panOffset * 44}%`,
                            opacity: 0.45 + line.weight * 0.55,
                            backgroundColor: oscAccent,
                          }}
                        />
                      ))}
                      <span className="absolute right-1 top-0 text-[7.5px] font-mono text-[#8e9e95]">
                        {osc.unisonVoices}V
                      </span>
                    </div>
                  </div>

                  {/* Spectral Warp Mode Dropdown + Unison Voices Stepper */}
                  <div className="grid grid-cols-2 gap-1.5 text-[9px] font-mono">
                    <select
                      aria-label={`OSC ${oscIdx + 1} Warp Mode`}
                      data-testid={`aether-osc-${oscIdx + 1}-warp-select`}
                      value={osc.warpMode}
                      onChange={(e) =>
                        updateOsc(oscIdx, { warpMode: e.target.value as AetherWarpMode })
                      }
                      className="bg-black/35 border border-white/[0.1] rounded px-1.5 py-0.5 text-[#e6ece9] focus:outline-none focus:border-[#57d99f]"
                    >
                      {AETHER_WARP_MODES.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                    <label className="flex items-center justify-between bg-black/35 border border-white/[0.1] rounded px-1.5 py-0.5">
                      <span className="text-[#8e9e95]">Uni</span>
                      <input
                        type="number"
                        aria-label={`OSC ${oscIdx + 1} Unison Voices`}
                        data-testid={`aether-osc-${oscIdx + 1}-unison-input`}
                        min={1}
                        max={16}
                        value={osc.unisonVoices}
                        onChange={(e) =>
                          updateOsc(oscIdx, {
                            unisonVoices: Math.max(1, Math.min(16, parseInt(e.target.value, 10) || 1)),
                          })
                        }
                        className="w-10 bg-transparent text-right text-[#57d99f] font-bold focus:outline-none tabular-nums"
                      />
                    </label>
                  </div>

                  {/* Modulated Knobs: WT POS, WARP, DETUNE, LEVEL */}
                  <div className="flex items-center justify-between pt-0.5">
                    <ModulatedKnob
                      targetId={posTarget}
                      label="WT POS"
                      value={osc.position}
                      min={0}
                      max={100}
                      step={1}
                      defaultValue={38}
                      color={oscAccent}
                      formatValue={(v) => `${Math.round(v)}%`}
                      onChange={(v) => updateOsc(oscIdx, { position: v })}
                      modRoutes={synth.modRoutes}
                      sourceLevels={sourceLevels}
                      armedSource={armedSource}
                      onAssignModSource={handleAssignModSource}
                    />
                    <ModulatedKnob
                      targetId={warpTarget}
                      label="WARP"
                      value={osc.warpAmount}
                      min={0}
                      max={100}
                      step={1}
                      defaultValue={24}
                      color="#c0a9cc"
                      formatValue={(v) => `${Math.round(v)}%`}
                      onChange={(v) => updateOsc(oscIdx, { warpAmount: v })}
                      modRoutes={synth.modRoutes}
                      sourceLevels={sourceLevels}
                      armedSource={armedSource}
                      onAssignModSource={handleAssignModSource}
                    />
                    <ModulatedKnob
                      targetId={detuneTarget}
                      label="DETUNE"
                      value={osc.unisonDetune}
                      min={0}
                      max={100}
                      step={1}
                      defaultValue={28}
                      color="#9be28f"
                      formatValue={(v) => `${Math.round(v)}%`}
                      onChange={(v) => updateOsc(oscIdx, { unisonDetune: v })}
                      modRoutes={synth.modRoutes}
                      sourceLevels={sourceLevels}
                      armedSource={armedSource}
                      onAssignModSource={handleAssignModSource}
                    />
                    <ModulatedKnob
                      targetId={levelTarget}
                      label="LEVEL"
                      value={osc.level}
                      min={0}
                      max={100}
                      step={1}
                      defaultValue={80}
                      color="#d4a359"
                      formatValue={(v) => `${Math.round(v)}%`}
                      onChange={(v) => updateOsc(oscIdx, { level: v })}
                      modRoutes={synth.modRoutes}
                      sourceLevels={sourceLevels}
                      armedSource={armedSource}
                      onAssignModSource={handleAssignModSource}
                    />
                  </div>
                </div>
              );
            })}

            {/* 4th Module: Noise / Sub Sampler */}
            <div
              data-testid="aether-noise-sub"
              className={`rounded-lg border p-2 flex flex-col justify-between gap-1.5 liquid-glass-card ${
                synth.noise.enabled
                  ? 'border-white/[0.1]'
                  : 'border-white/[0.06] opacity-65'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <button
                  type="button"
                  onClick={() =>
                    updateSynth({ noise: { ...synth.noise, enabled: !synth.noise.enabled } })
                  }
                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold font-mono cursor-pointer ${
                    synth.noise.enabled
                      ? 'bg-[#d4a359] text-stone-950'
                      : 'bg-[#1f2823] text-[#7e8f86]'
                  }`}
                >
                  SMP / SUB
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateSynth({ noise: { ...synth.noise, toFilter1: !synth.noise.toFilter1 } })
                  }
                  className={`px-1.5 py-0.5 rounded text-[8.5px] font-mono cursor-pointer border ${
                    synth.noise.toFilter1
                      ? 'bg-[#1c2923] border-[#57d99f] text-[#57d99f]'
                      : 'bg-[#141916] border-[#26322b] text-[#8e9e95]'
                  }`}
                >
                  {synth.noise.toFilter1 ? '→ Filter 1' : 'Direct Out'}
                </button>
              </div>

              <select
                aria-label="Noise and Sub Mode"
                value={synth.noise.type}
                onChange={(e) =>
                  updateSynth({
                    noise: { ...synth.noise, type: e.target.value as AetherNoiseType },
                  })
                }
                className="bg-[#0e1210] border border-[#242f28] rounded px-1.5 py-1 text-[9.5px] font-mono text-[#e5c99b] focus:outline-none focus:border-[#d4a359]"
              >
                <option value="Tape Hiss">Analog Tape Hiss</option>
                <option value="Vinyl Crackle">Vinyl Crackle</option>
                <option value="Attack Transient">Attack Transient</option>
                <option value="Pure Sub Sine">Pure Sub-Bass Sine</option>
              </select>

              {/* Noise / Sub Waveform Graphic */}
              <div className="rounded border border-[#232e28] bg-[#0e1210] p-1">
                <svg viewBox="0 0 212 56" className="w-full h-14">
                  <line x1="8" y1="28" x2="204" y2="28" stroke="#1e2721" strokeWidth="0.8" />
                  <path
                    d={Array.from({ length: 64 })
                      .map((_, i) => {
                        const t = i / 63;
                        const amp =
                          synth.noise.type === 'Pure Sub Sine'
                            ? Math.sin(t * Math.PI * 4) * 18
                            : synth.noise.type === 'Attack Transient'
                            ? Math.exp(-t * 6.5) * Math.sin(t * 48) * 22
                            : Math.sin(i * 19.3 + (isModActive ? phaseSec * 2 : 0)) *
                              (synth.noise.type === 'Vinyl Crackle' && i % 11 === 0 ? 22 : 10);
                        const x = 8 + t * 196;
                        const y = 28 - amp * (synth.noise.level / 100);
                        return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
                      })
                      .join(' ')}
                    fill="none"
                    stroke="#d4a359"
                    strokeWidth="1.6"
                  />
                </svg>
              </div>

              <div className="flex items-center justify-around">
                <ModulatedKnob
                  targetId="noise_level"
                  label="LEVEL"
                  value={synth.noise.level}
                  min={0}
                  max={100}
                  step={1}
                  defaultValue={52}
                  color="#d4a359"
                  formatValue={(v) => `${Math.round(v)}%`}
                  onChange={(v) => updateSynth({ noise: { ...synth.noise, level: v } })}
                  modRoutes={synth.modRoutes}
                  sourceLevels={sourceLevels}
                  armedSource={armedSource}
                  onAssignModSource={handleAssignModSource}
                />
                <RotaryKnob
                  label="TONE"
                  value={synth.noise.tone}
                  min={0}
                  max={100}
                  step={1}
                  defaultValue={64}
                  size={32}
                  color="#57d99f"
                  formatValue={(v) => `${Math.round(v)}%`}
                  onChange={(v) => updateSynth({ noise: { ...synth.noise, tone: v } })}
                />
              </div>
            </div>
          </div>

          {/* SECTION 2: Dual Multimode Filters + Drag-Drop Modulation System */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-2.5">
            {/* Dual Filters (5 Cols) */}
            <div className="xl:col-span-5 grid grid-cols-1 sm:grid-cols-2 gap-2">
              {([0, 1] as const).map((fIdx) => {
                const flt = synth.filters[fIdx];
                const prefix = fIdx === 0 ? 'f1' : 'f2';
                const cutoffTarget = `${prefix}_cutoff` as AetherModTargetId;
                const cutoffMod = computeModulatedTargetPreview(
                  (Math.log10(Math.max(20, flt.cutoffHz)) - Math.log10(20)) /
                    (Math.log10(18000) - Math.log10(20)),
                  cutoffTarget,
                  synth.modRoutes,
                  sourceLevels
                );
                const liveCutoffHz = Math.pow(
                  10,
                  Math.log10(20) + cutoffMod.liveNormalized * (Math.log10(18000) - Math.log10(20))
                );
                const curvePts = computeFilterResponseCurve(
                  { ...flt, cutoffHz: liveCutoffHz },
                  56
                );
                const curvePath = curvePts
                  .map((v, i) => {
                    const x = (i / (curvePts.length - 1)) * 220;
                    const y = 66 - v * 58;
                    return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
                  })
                  .join(' ');
                const fillPath = `${curvePath} L 220 68 L 0 68 Z`;
                const fltColor = fIdx === 0 ? '#57d99f' : '#c0a9cc';

                return (
                  <div
                    key={fIdx}
                    data-testid={`aether-filter-${fIdx + 1}`}
                    className={`rounded-lg border p-2 flex flex-col gap-1.5 liquid-glass-card ${
                      flt.enabled
                        ? 'border-white/[0.12]'
                        : 'border-white/[0.06] opacity-65'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <button
                        type="button"
                        onClick={() => updateFilter(fIdx, { enabled: !flt.enabled })}
                        className={`px-1.5 py-0.5 rounded text-[9px] font-bold font-mono cursor-pointer ${
                          flt.enabled
                            ? 'text-stone-950'
                            : 'bg-[#1f2823] text-[#7e8f86]'
                        }`}
                        style={flt.enabled ? { backgroundColor: fltColor } : undefined}
                      >
                        FILTER {fIdx + 1}
                      </button>

                      {/* Routing Chips */}
                      <div className="flex items-center gap-0.5 text-[8px] font-mono">
                        {(['osc1', 'osc2', 'osc3', 'smp'] as const).map((rk, rIdx) => (
                          <button
                            key={rk}
                            type="button"
                            onClick={() =>
                              updateFilter(fIdx, {
                                routes: { ...flt.routes, [rk]: !flt.routes[rk] },
                              })
                            }
                            className={`px-1 py-0.2 rounded cursor-pointer ${
                              flt.routes[rk]
                                ? 'bg-[#57d99f] text-stone-950 font-bold'
                                : 'bg-[#1b221e] text-[#7e8f86]'
                            }`}
                          >
                            {rIdx < 3 ? rIdx + 1 : 'S'}
                          </button>
                        ))}
                        {fIdx === 1 && (
                          <button
                            type="button"
                            data-testid="aether-filter-serial-btn"
                            onClick={() =>
                              updateFilter(1, {
                                routes: {
                                  ...flt.routes,
                                  serial1To2: !flt.routes.serial1To2,
                                },
                              })
                            }
                            className={`px-1 py-0.2 rounded cursor-pointer ${
                              flt.routes.serial1To2
                                ? 'bg-[#f59e0b] text-stone-950 font-bold'
                                : 'bg-[#1b221e] text-[#7e8f86]'
                            }`}
                            title="Route Filter 1 into Filter 2 (Serial)"
                          >
                            1→2
                          </button>
                        )}
                      </div>
                    </div>

                    <select
                      aria-label={`Filter ${fIdx + 1} Model`}
                      data-testid={`aether-filter-${fIdx + 1}-model`}
                      value={flt.model}
                      onChange={(e) =>
                        updateFilter(fIdx, { model: e.target.value as AetherFilterModel })
                      }
                      className="bg-[#0e1210] border border-[#242f28] rounded px-1.5 py-0.5 text-[9.5px] font-mono text-[#e6ece9] focus:outline-none focus:border-[#57d99f]"
                    >
                      {AETHER_FILTER_MODELS.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>

                    {/* Frequency Response Curve SVG */}
                    <svg
                      viewBox="0 0 220 70"
                      className="w-full h-16 rounded bg-[#0e1210] border border-[#232e28] cursor-crosshair"
                      onClick={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                        const ny = Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / rect.height));
                        const hz = Math.round(
                          Math.pow(10, Math.log10(20) + nx * (Math.log10(18000) - Math.log10(20)))
                        );
                        updateFilter(fIdx, {
                          cutoffHz: hz,
                          resonance: Math.round(ny * 100),
                        });
                      }}
                    >
                      <path
                        d={fillPath}
                        fill={fIdx === 0 ? 'rgba(87, 217, 159, 0.16)' : 'rgba(192, 169, 204, 0.18)'}
                      />
                      <path
                        d={curvePath}
                        fill="none"
                        stroke={fltColor}
                        strokeWidth="2"
                      />
                    </svg>

                    <div className="flex items-center justify-between">
                      <ModulatedKnob
                        targetId={cutoffTarget}
                        label="CUTOFF"
                        value={flt.cutoffHz}
                        min={20}
                        max={18000}
                        step={10}
                        defaultValue={2400}
                        size={28}
                        color={fltColor}
                        formatValue={(v) =>
                          v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}`
                        }
                        onChange={(v) => updateFilter(fIdx, { cutoffHz: v })}
                        modRoutes={synth.modRoutes}
                        sourceLevels={sourceLevels}
                        armedSource={armedSource}
                        onAssignModSource={handleAssignModSource}
                      />
                      <ModulatedKnob
                        targetId={`${prefix}_res` as AetherModTargetId}
                        label="RES"
                        value={flt.resonance}
                        min={0}
                        max={100}
                        step={1}
                        defaultValue={34}
                        size={28}
                        color="#9be28f"
                        formatValue={(v) => `${Math.round(v)}%`}
                        onChange={(v) => updateFilter(fIdx, { resonance: v })}
                        modRoutes={synth.modRoutes}
                        sourceLevels={sourceLevels}
                        armedSource={armedSource}
                        onAssignModSource={handleAssignModSource}
                      />
                      <ModulatedKnob
                        targetId={`${prefix}_drive` as AetherModTargetId}
                        label="DRIVE"
                        value={flt.drive}
                        min={0}
                        max={100}
                        step={1}
                        defaultValue={18}
                        size={28}
                        color="#f59e0b"
                        formatValue={(v) => `${Math.round(v)}%`}
                        onChange={(v) => updateFilter(fIdx, { drive: v })}
                        modRoutes={synth.modRoutes}
                        sourceLevels={sourceLevels}
                        armedSource={armedSource}
                        onAssignModSource={handleAssignModSource}
                      />
                      <ModulatedKnob
                        targetId={`${prefix}_mix` as AetherModTargetId}
                        label="MIX"
                        value={flt.mix}
                        min={0}
                        max={100}
                        step={1}
                        defaultValue={100}
                        size={28}
                        color="#c0a9cc"
                        formatValue={(v) => `${Math.round(v)}%`}
                        onChange={(v) => updateFilter(fIdx, { mix: v })}
                        modRoutes={synth.modRoutes}
                        sourceLevels={sourceLevels}
                        armedSource={armedSource}
                        onAssignModSource={handleAssignModSource}
                      />
                    </div>

                    <label className="flex items-center gap-1.5 text-[8.5px] font-mono text-[#8e9e95]">
                      <span>Keytrk</span>
                      <input
                        type="range"
                        aria-label={`Filter ${fIdx + 1} Keytrack`}
                        min={0}
                        max={100}
                        value={flt.keytrackPct}
                        onChange={(e) =>
                          updateFilter(fIdx, { keytrackPct: parseInt(e.target.value, 10) })
                        }
                        className="flex-1 accent-[#57d99f] cursor-pointer"
                      />
                      <span className="w-7 text-right tabular-nums">{flt.keytrackPct}%</span>
                    </label>
                  </div>
                );
              })}
            </div>

            {/* Modulation System: 4 Macros + 3 Envelopes + 4 Custom LFOs (7 Cols) */}
            <div className="xl:col-span-7 grid grid-cols-1 lg:grid-cols-12 gap-2">
              {/* 4 Macro Performance Knobs (3 Cols) */}
              <div
                data-testid="aether-macros-panel"
                className="lg:col-span-3 rounded-lg border border-white/[0.1] liquid-glass-card p-2 flex flex-col justify-between gap-1.5"
              >
                <span className="text-[9.5px] font-mono font-bold text-[#d4a359]">
                  MACROS (DRAG TO KNOBS)
                </span>
                <div className="grid grid-cols-2 gap-1.5 flex-1 items-center">
                  {synth.macros.map((mac, mIdx) => (
                    <div
                      key={mac.id}
                      className="flex flex-col items-center gap-0.5 bg-[#101412] border border-[#242e28] rounded p-1"
                    >
                      {renderModHandle(mac.id, `M${mIdx + 1}`)}
                      <RotaryKnob
                        label={mac.label}
                        value={mac.value}
                        min={0}
                        max={100}
                        step={1}
                        defaultValue={25}
                        size={28}
                        color={AETHER_MOD_SOURCE_META[mac.id].color}
                        formatValue={(v) => `${Math.round(v)}%`}
                        onChange={(v) => {
                          const nextMacros = synth.macros.map((item, idx) =>
                            idx === mIdx ? { ...item, value: v } : item
                          ) as AetherWaveSettings['macros'];
                          updateSynth({ macros: nextMacros });
                        }}
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* 3 DAHDSR Envelopes (4 Cols) */}
              <div
                data-testid="aether-envelopes-panel"
                className="lg:col-span-4 rounded-lg border border-white/[0.1] liquid-glass-card p-2 flex flex-col justify-between gap-1.5"
              >
                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center gap-0.5 bg-[#101412] p-0.5 rounded border border-[#242e28]">
                    {synth.envelopes.map((env, eIdx) => (
                      <button
                        key={env.id}
                        type="button"
                        onClick={() => updateSynth({ selectedEnvIndex: eIdx })}
                        className={`px-1.5 py-0.5 rounded text-[8.5px] font-mono font-bold cursor-pointer ${
                          synth.selectedEnvIndex === eIdx
                            ? 'bg-[#57d99f] text-stone-950'
                            : 'text-[#8e9e95] hover:text-white'
                        }`}
                      >
                        {env.label}
                      </button>
                    ))}
                  </div>
                  {renderModHandle(activeEnv.id, activeEnv.label)}
                </div>

                {/* Draggable DAHDSR SVG */}
                <svg
                  ref={envCanvasRef}
                  viewBox="0 0 240 84"
                  data-testid="aether-env-svg"
                  onPointerMove={(e) => {
                    if (!envDragNode || !envCanvasRef.current) return;
                    const rect = envCanvasRef.current.getBoundingClientRect();
                    const nx = Math.max(0.02, Math.min(0.98, (e.clientX - rect.left) / rect.width));
                    const ny = Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / rect.height));
                    if (envDragNode === 'attack') {
                      updateSelectedEnv({ attackSec: Number((nx * 1.4).toFixed(3)) });
                    } else if (envDragNode === 'decay') {
                      updateSelectedEnv({
                        decaySec: Number((Math.max(0.03, nx * 1.8)).toFixed(2)),
                        sustainPct: Math.round(ny * 100),
                      });
                    } else if (envDragNode === 'release') {
                      updateSelectedEnv({
                        releaseSec: Number((Math.max(0.04, (1 - nx) * 2.2)).toFixed(2)),
                      });
                    }
                  }}
                  onPointerUp={() => setEnvDragNode(null)}
                  onPointerLeave={() => setEnvDragNode(null)}
                  className="w-full h-20 rounded bg-[#0e1210] border border-[#232e28] select-none touch-none"
                >
                  {(() => {
                    const xd = envGeom.xDelay * 240;
                    const xa = envGeom.xAttack * 240;
                    const xh = envGeom.xHold * 240;
                    const xdec = envGeom.xDecay * 240;
                    const xsus = envGeom.xSustain * 240;
                    const yTop = 10;
                    const yBot = 76;
                    const ySus = yBot - envGeom.ySustain * (yBot - yTop);
                    const ctrlAtkX = (xd + xa) * 0.5;
                    const ctrlAtkY = (yBot + yTop) * 0.5 + activeEnv.attackCurve * 16;
                    const ctrlDecX = (xh + xdec) * 0.5;
                    const ctrlDecY = (yTop + ySus) * 0.5 + activeEnv.decayCurve * 14;

                    const path = `M 0 ${yBot} L ${xd.toFixed(1)} ${yBot} Q ${ctrlAtkX.toFixed(1)} ${ctrlAtkY.toFixed(1)} ${xa.toFixed(1)} ${yTop} L ${xh.toFixed(1)} ${yTop} Q ${ctrlDecX.toFixed(1)} ${ctrlDecY.toFixed(1)} ${xdec.toFixed(1)} ${ySus.toFixed(1)} L ${xsus.toFixed(1)} ${ySus.toFixed(1)} L 240 ${yBot}`;

                    return (
                      <>
                        <path d={`${path} Z`} fill="rgba(87, 217, 159, 0.14)" />
                        <path d={path} fill="none" stroke="#57d99f" strokeWidth="2" />
                        <circle
                          cx={xa}
                          cy={yTop}
                          r="4.5"
                          fill="#57d99f"
                          className="cursor-ew-resize"
                          onPointerDown={() => setEnvDragNode('attack')}
                        />
                        <circle
                          cx={xdec}
                          cy={ySus}
                          r="4.5"
                          fill="#9be28f"
                          className="cursor-move"
                          onPointerDown={() => setEnvDragNode('decay')}
                        />
                        <circle
                          cx={xsus}
                          cy={ySus}
                          r="4"
                          fill="#c0a9cc"
                          className="cursor-ew-resize"
                          onPointerDown={() => setEnvDragNode('release')}
                        />
                      </>
                    );
                  })()}
                </svg>

                <div className="grid grid-cols-3 gap-1 text-[8.5px] font-mono text-[#8e9e95] tabular-nums">
                  <span>A {Math.round(activeEnv.attackSec * 1000)}ms</span>
                  <span>D {activeEnv.decaySec.toFixed(2)}s</span>
                  <span>S {activeEnv.sustainPct}%</span>
                  <span>H {Math.round(activeEnv.holdSec * 1000)}ms</span>
                  <span>R {activeEnv.releaseSec.toFixed(2)}s</span>
                  <span>Dly {Math.round(activeEnv.delaySec * 1000)}ms</span>
                </div>
              </div>

              {/* 4 Custom Drawable LFOs (5 Cols) */}
              <div
                data-testid="aether-lfos-panel"
                className="lg:col-span-5 rounded-lg border border-white/[0.1] liquid-glass-card p-2 flex flex-col justify-between gap-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <div className="flex items-center gap-0.5 bg-[#101412] p-0.5 rounded border border-[#242e28]">
                    {synth.lfos.map((lfo, lIdx) => (
                      <button
                        key={lfo.id}
                        type="button"
                        data-testid={`aether-lfo-tab-${lIdx + 1}`}
                        onClick={() => updateSynth({ selectedLfoIndex: lIdx })}
                        className={`px-1.5 py-0.5 rounded text-[8.5px] font-mono font-bold cursor-pointer ${
                          synth.selectedLfoIndex === lIdx
                            ? 'bg-[#9be28f] text-stone-950'
                            : 'text-[#8e9e95] hover:text-white'
                        }`}
                      >
                        {lfo.label}
                      </button>
                    ))}
                  </div>
                  {renderModHandle(activeLfo.id, activeLfo.label)}
                </div>

                {/* Click-to-Draw LFO Grid Canvas */}
                <svg
                  ref={lfoCanvasRef}
                  viewBox="0 0 260 80"
                  data-testid="aether-lfo-canvas"
                  onPointerDown={(e) => {
                    setIsDrawingLfo(true);
                    updateSelectedLfoPoints(e.clientX, e.clientY);
                  }}
                  onPointerMove={(e) => {
                    if (isDrawingLfo) updateSelectedLfoPoints(e.clientX, e.clientY);
                  }}
                  onPointerUp={() => setIsDrawingLfo(false)}
                  onPointerLeave={() => setIsDrawingLfo(false)}
                  className="w-full h-20 rounded bg-[#0e1210] border border-[#232e28] cursor-crosshair select-none touch-none"
                >
                  {[0.25, 0.5, 0.75].map((g) => (
                    <line
                      key={g}
                      x1={g * 260}
                      y1="0"
                      x2={g * 260}
                      y2="80"
                      stroke="#1d2721"
                      strokeDasharray="2 3"
                    />
                  ))}
                  {(() => {
                    const sorted = [...activeLfo.points].sort((a, b) => a.x - b.x);
                    const path = sorted
                      .map((pt, i) => {
                        const px = pt.x * 260;
                        const py = 74 - pt.y * 66;
                        return `${i === 0 ? 'M' : 'L'} ${px.toFixed(1)} ${py.toFixed(1)}`;
                      })
                      .join(' ');
                    const lfoColor = AETHER_MOD_SOURCE_META[activeLfo.id].color;
                    const curVal = evaluateLfoAtPhase(activeLfo.points, activeLfoPhase);
                    const dotX = activeLfoPhase * 260;
                    const dotY = 74 - curVal * 66;

                    return (
                      <>
                        <path
                          d={`${path} L 260 76 L 0 76 Z`}
                          fill={`${lfoColor}22`}
                        />
                        <path d={path} fill="none" stroke={lfoColor} strokeWidth="2" />
                        {sorted.map((pt, i) => (
                          <circle
                            key={i}
                            cx={pt.x * 260}
                            cy={74 - pt.y * 66}
                            r="3"
                            fill="#e8dfd8"
                            stroke={lfoColor}
                            strokeWidth="1.2"
                          />
                        ))}
                        {isModActive && (
                          <>
                            <line
                              x1={dotX}
                              y1="0"
                              x2={dotX}
                              y2="80"
                              stroke={lfoColor}
                              strokeOpacity="0.4"
                              strokeDasharray="2 2"
                            />
                            <circle cx={dotX} cy={dotY} r="4" fill={lfoColor} stroke="#0e1210" strokeWidth="1.2" />
                          </>
                        )}
                      </>
                    );
                  })()}
                </svg>

                {/* LFO BPM Sync, Mode & Quick Shape Buttons */}
                <div className="flex flex-wrap items-center justify-between gap-1 text-[8.5px] font-mono">
                  <div className="flex items-center gap-1">
                    <select
                      aria-label="LFO BPM Sync Rate"
                      value={activeLfo.rateSync}
                      onChange={(e) => {
                        const nextLfos = synth.lfos.map((l, i) =>
                          i === synth.selectedLfoIndex
                            ? { ...l, rateSync: e.target.value as AetherLfoSyncRate }
                            : l
                        ) as AetherWaveSettings['lfos'];
                        updateSynth({ lfos: nextLfos });
                      }}
                      className="bg-[#0e1210] border border-[#242f28] rounded px-1 py-0.5 text-[#57d99f]"
                    >
                      {AETHER_LFO_SYNC_RATES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="LFO Trigger Mode"
                      value={activeLfo.mode}
                      onChange={(e) => {
                        const nextLfos = synth.lfos.map((l, i) =>
                          i === synth.selectedLfoIndex
                            ? { ...l, mode: e.target.value as AetherLfoMode }
                            : l
                        ) as AetherWaveSettings['lfos'];
                        updateSynth({ lfos: nextLfos });
                      }}
                      className="bg-[#0e1210] border border-[#242f28] rounded px-1 py-0.5 text-[#9be28f]"
                    >
                      <option value="Trigger">Trigger</option>
                      <option value="Envelope">Envelope</option>
                      <option value="Sync">Sync</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-0.5">
                    {Object.keys(LFO_SHAPE_PRESETS).map((shapeName) => (
                      <button
                        key={shapeName}
                        type="button"
                        onClick={() => {
                          const nextLfos = synth.lfos.map((l, i) =>
                            i === synth.selectedLfoIndex
                              ? { ...l, points: [...LFO_SHAPE_PRESETS[shapeName]] }
                              : l
                          ) as AetherWaveSettings['lfos'];
                          updateSynth({ lfos: nextLfos });
                        }}
                        className="px-1.5 py-0.5 rounded bg-[#1b221e] hover:bg-[#25302a] text-[#9eb2a7] cursor-pointer"
                      >
                        {shapeName}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 2: MATRIX (Full Modulation Matrix Table)                      */}
      {/* ================================================================= */}
      {synth.activeTab === 'MATRIX' && (
        <div
          data-testid="aether-panel-MATRIX"
          className="flex-1 overflow-auto p-3 space-y-2 min-h-0"
        >
          <div className="flex items-center justify-between">
            <div className="text-xs font-bold text-[#e8dfd8] flex items-center gap-2">
              <Sliders className="w-3.5 h-3.5 text-[#57d99f]" />
              <span>Modulation Matrix ({synth.modRoutes.length} Active Routes)</span>
            </div>
            <button
              type="button"
              data-testid="aether-matrix-add-btn"
              onClick={() =>
                updateSynth({
                  modRoutes: [
                    ...synth.modRoutes,
                    {
                      id: `mod_${Date.now()}`,
                      source: 'lfo_1',
                      target: 'f1_cutoff',
                      amount: 0.25,
                      bipolar: false,
                      enabled: true,
                    },
                  ],
                })
              }
              className="px-2.5 py-1 rounded bg-[#1b2821] hover:bg-[#57d99f] hover:text-stone-950 text-[#57d99f] border border-[#2b4034] text-[10px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
            >
              <Plus className="w-3 h-3" />
              <span>Add Route</span>
            </button>
          </div>

          <div className="space-y-1.5">
            {synth.modRoutes.map((route) => (
              <div
                key={route.id}
                className="rounded border border-white/[0.08] liquid-glass-card px-3 py-2 grid grid-cols-12 items-center gap-2 text-[10px] font-mono"
              >
                <button
                  type="button"
                  onClick={() =>
                    updateSynth({
                      modRoutes: synth.modRoutes.map((r) =>
                        r.id === route.id ? { ...r, enabled: !r.enabled } : r
                      ),
                    })
                  }
                  className={`col-span-1 px-1.5 py-0.5 rounded font-bold cursor-pointer ${
                    route.enabled ? 'bg-[#57d99f] text-stone-950' : 'bg-[#1f2823] text-[#7e8f86]'
                  }`}
                >
                  {route.enabled ? 'ON' : 'OFF'}
                </button>

                <select
                  aria-label="Modulation Source"
                  value={route.source}
                  onChange={(e) =>
                    updateSynth({
                      modRoutes: synth.modRoutes.map((r) =>
                        r.id === route.id
                          ? { ...r, source: e.target.value as AetherModSourceId }
                          : r
                      ),
                    })
                  }
                  className="col-span-3 bg-[#0e1210] border border-[#242f28] rounded px-2 py-1 text-[#9be28f]"
                >
                  {(Object.keys(AETHER_MOD_SOURCE_META) as AetherModSourceId[]).map((sid) => (
                    <option key={sid} value={sid}>
                      {AETHER_MOD_SOURCE_META[sid].label}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Modulation Target"
                  value={route.target}
                  onChange={(e) =>
                    updateSynth({
                      modRoutes: synth.modRoutes.map((r) =>
                        r.id === route.id
                          ? { ...r, target: e.target.value as AetherModTargetId }
                          : r
                      ),
                    })
                  }
                  className="col-span-4 bg-[#0e1210] border border-[#242f28] rounded px-2 py-1 text-[#e8dfd8]"
                >
                  {(Object.keys(AETHER_MOD_TARGET_LABELS) as AetherModTargetId[]).map((tid) => (
                    <option key={tid} value={tid}>
                      {AETHER_MOD_TARGET_LABELS[tid]}
                    </option>
                  ))}
                </select>

                <div className="col-span-3 flex items-center gap-2">
                  <input
                    type="range"
                    aria-label="Modulation Amount"
                    min={-1}
                    max={1}
                    step={0.01}
                    value={route.amount}
                    onChange={(e) =>
                      updateSynth({
                        modRoutes: synth.modRoutes.map((r) =>
                          r.id === route.id ? { ...r, amount: parseFloat(e.target.value) } : r
                        ),
                      })
                    }
                    className="flex-1 accent-[#57d99f] cursor-pointer"
                  />
                  <span className="w-10 text-right tabular-nums text-[#57d99f]">
                    {route.amount >= 0 ? '+' : ''}
                    {Math.round(route.amount * 100)}%
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    updateSynth({
                      modRoutes: synth.modRoutes.filter((r) => r.id !== route.id),
                    })
                  }
                  className="col-span-1 p-1 rounded text-[#7e8f86] hover:text-red-400 justify-self-end cursor-pointer"
                  aria-label="Remove route"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 3: FX (Unified Horizontal Device Strip)                       */}
      {/* ================================================================= */}
      {synth.activeTab === 'FX' && (
        <div data-testid="aether-panel-FX" className="flex-1 flex flex-col min-h-0 overflow-hidden">
          <MasterFxDeviceStrip
            chain={synth.fxChain ?? fallbackFxChain}
            onChangeChain={(nextChain) => updateSynth({ fxChain: nextChain })}
            contextLabel="Aether Wave · Master FX Device Strip"
            accentColor="#57d99f"
            isPlaying={isPlaying}
            compactHeader
          />
        </div>
      )}

      {/* ================================================================= */}
      {/* TAB 4: ADV (Advanced Engine & Mip-Mapped Wavetable Architecture)  */}
      {/* ================================================================= */}
      {synth.activeTab === 'ADV' && (
        <div
          data-testid="aether-panel-ADV"
          className="flex-1 overflow-auto p-3 grid grid-cols-1 md:grid-cols-2 gap-3 min-h-0"
        >
          <div className="rounded-lg border border-white/[0.09] liquid-glass-card p-3 space-y-2.5">
            <div className="text-xs font-bold text-[#9be28f] flex items-center gap-2">
              <Cpu className="w-4 h-4" />
              <span>Wavetable Engine &amp; Voice Allocation</span>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[10px] font-mono">
              <label className="flex flex-col gap-1">
                <span className="text-[#8e9e95]">Oversampling</span>
                <select
                  value={synth.adv.oversampling}
                  onChange={(e) =>
                    updateSynth({
                      adv: { ...synth.adv, oversampling: e.target.value as '1x' | '2x' | '4x' },
                    })
                  }
                  className="bg-[#0e1210] border border-[#242f28] rounded px-2 py-1 text-[#e8dfd8]"
                >
                  <option value="1x">1x Draft</option>
                  <option value="2x">2x Studio</option>
                  <option value="4x">4x Ultra Linear</option>
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[#8e9e95]">Interpolation</span>
                <select
                  value={synth.adv.interpolation}
                  onChange={(e) =>
                    updateSynth({
                      adv: {
                        ...synth.adv,
                        interpolation: e.target.value as 'Linear' | 'Cubic' | 'Spectral',
                      },
                    })
                  }
                  className="bg-[#0e1210] border border-[#242f28] rounded px-2 py-1 text-[#e8dfd8]"
                >
                  <option value="Linear">Linear (Vec&lt;[f32; 2048]&gt;)</option>
                  <option value="Cubic">Cubic Hermite</option>
                  <option value="Spectral">Spectral FFT Morph</option>
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[#8e9e95]">Voice Mode</span>
                <select
                  value={synth.adv.voiceMode}
                  onChange={(e) =>
                    updateSynth({
                      adv: {
                        ...synth.adv,
                        voiceMode: e.target.value as 'Poly' | 'Mono' | 'Legato',
                      },
                    })
                  }
                  className="bg-[#0e1210] border border-[#242f28] rounded px-2 py-1 text-[#e8dfd8]"
                >
                  <option value="Poly">Polyphonic</option>
                  <option value="Mono">Mono Retrigger</option>
                  <option value="Legato">Legato Glide</option>
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[#8e9e95]">Polyphony Limit ({synth.adv.polyphony})</span>
                <input
                  type="range"
                  min={1}
                  max={16}
                  value={synth.adv.polyphony}
                  onChange={(e) =>
                    updateSynth({
                      adv: { ...synth.adv, polyphony: parseInt(e.target.value, 10) },
                    })
                  }
                  className="accent-[#57d99f] cursor-pointer"
                />
              </label>
            </div>
          </div>

          <div className="rounded-lg border border-white/[0.09] liquid-glass-card p-3 space-y-2.5">
            <div className="text-xs font-bold text-[#57d99f] flex items-center gap-2">
              <Activity className="w-4 h-4" />
              <span>Mip-Mapped Wavetable Frame Spec (Rust-Ready)</span>
            </div>
            <p className="text-[10.5px] text-[#9eb2a7] leading-relaxed">
              Pre-computed mip-mapped wavetable bank (<code>Vec&lt;[f32; 2048]&gt;</code>, 10 octave mip levels) with band-limited linear phase lookup. Stereo Width: <strong className="text-[#e8dfd8] tabular-nums">{synth.adv.stereoWidthPct}%</strong> · Pitch Bend: <strong className="text-[#e8dfd8] tabular-nums">±{synth.adv.pitchBendRangeSt}st</strong>.
            </p>
            <div className="flex items-center gap-4">
              <RotaryKnob
                label="WIDTH"
                value={synth.adv.stereoWidthPct}
                min={0}
                max={100}
                step={1}
                defaultValue={84}
                size={38}
                color="#57d99f"
                formatValue={(v) => `${Math.round(v)}%`}
                onChange={(v) => updateSynth({ adv: { ...synth.adv, stereoWidthPct: v } })}
              />
              <RotaryKnob
                label="BEND"
                value={synth.adv.pitchBendRangeSt}
                min={1}
                max={24}
                step={1}
                defaultValue={2}
                size={38}
                color="#d4a359"
                formatValue={(v) => `±${Math.round(v)}st`}
                onChange={(v) => updateSynth({ adv: { ...synth.adv, pitchBendRangeSt: v } })}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
