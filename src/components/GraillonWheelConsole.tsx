import React, { useEffect, useMemo, useState } from 'react';
import { Power, Sparkles, Volume2 } from 'lucide-react';
import { AudioEngine } from '../audio/AudioEngine';
import {
  GraillonEngineMode,
  GraillonVocalConfig,
  NoteBlob,
  PitchEditorInspectorSnapshot,
  PitchScaleConfig,
} from '../types/pitchEditor';
import {
  buildNoteMatrixFromScale,
  createChromaticNoteMatrix,
  DEFAULT_GRAILLON_CONFIG,
  GRAILLON_ENGINE_CHARACTERS,
  GRAILLON_FACTORY_PRESETS,
  snapMidiWithNoteMatrix,
} from '../utils/graillonDsp';
import { formatMidiNoteLabel, hzToMidiWithRef, midiToHzWithRef } from '../utils/pitchEditorMath';
import { NOTE_ROOT_NAMES } from '../utils/pianoRollFreehandSketch';
import { RotaryKnob } from './RotaryKnob';

interface GraillonWheelConsoleProps {
  graillonConfig: GraillonVocalConfig;
  scaleConfig: PitchScaleConfig;
  blobs: NoteBlob[];
  selectedBlobIds: Set<string>;
  hoveredBlobId: string | null;
  inspectorSnapshot: PitchEditorInspectorSnapshot;
  clipStartBeat: number;
  bpm: number;
  isPlaying: boolean;
  auditionEnabled: boolean;
  onUpdateGraillon: (patch: Partial<GraillonVocalConfig>) => void;
  onAuditionMidiNote: (midi: number, toggleMatrix?: boolean) => void;
}

const WHITE_KEY_PCS = [0, 2, 4, 5, 7, 9, 11];
const BLACK_KEY_SPECS: Array<{ pc: number; leftSlotIndex: number; label: string }> = [
  { pc: 1, leftSlotIndex: 0, label: 'C#' },
  { pc: 3, leftSlotIndex: 1, label: 'D#' },
  { pc: 6, leftSlotIndex: 3, label: 'F#' },
  { pc: 8, leftSlotIndex: 4, label: 'G#' },
  { pc: 10, leftSlotIndex: 5, label: 'A#' },
];

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number): { x: number; y: number } {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeAnnularSector(
  cx: number,
  cy: number,
  innerR: number,
  outerR: number,
  startDeg: number,
  endDeg: number
): string {
  const p1 = polarToCartesian(cx, cy, outerR, endDeg);
  const p2 = polarToCartesian(cx, cy, outerR, startDeg);
  const p3 = polarToCartesian(cx, cy, innerR, startDeg);
  const p4 = polarToCartesian(cx, cy, innerR, endDeg);
  const largeArc = endDeg - startDeg <= 180 ? '0' : '1';
  return [
    `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
    `A ${outerR} ${outerR} 0 ${largeArc} 0 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
    `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
    `A ${innerR} ${innerR} 0 ${largeArc} 1 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

function describeArcPath(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const start = polarToCartesian(cx, cy, r, startDeg);
  const end = polarToCartesian(cx, cy, r, endDeg);
  const sweep = endDeg >= startDeg ? 1 : 0;
  const largeArc = Math.abs(endDeg - startDeg) > 180 ? '1' : '0';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} ${sweep} ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

export const GraillonWheelConsole: React.FC<GraillonWheelConsoleProps> = ({
  graillonConfig,
  scaleConfig,
  blobs,
  selectedBlobIds,
  hoveredBlobId,
  inspectorSnapshot,
  clipStartBeat,
  bpm,
  isPlaying,
  auditionEnabled,
  onUpdateGraillon,
  onAuditionMidiNote,
}) => {
  const audioEngine = AudioEngine.getInstance();
  const [livePlayheadSec, setLivePlayheadSec] = useState<number | null>(null);

  useEffect(() => {
    if (!isPlaying) {
      setLivePlayheadSec(null);
      return;
    }
    let raf = 0;
    const secPerBeat = 60 / Math.max(40, bpm || 120);
    const tick = () => {
      const beat = audioEngine.getExactContinuousBeat();
      const relSec = Math.max(0, (beat - clipStartBeat) * secPerBeat);
      setLivePlayheadSec(relSec);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [audioEngine, bpm, clipStartBeat, isPlaying]);

  // Resolve active pitch telemetry from live playhead during playback, or hovered/selected/primary voiced blob
  const telemetry = useMemo(() => {
    let activeBlob: NoteBlob | undefined;
    if (livePlayheadSec !== null && blobs.length > 0) {
      activeBlob = blobs.find(
        (b) => !b.isSibilant && livePlayheadSec >= b.startTime && livePlayheadSec <= b.startTime + b.duration
      );
    }
    if (!activeBlob) {
      const targetId = hoveredBlobId || Array.from(selectedBlobIds)[0] || inspectorSnapshot.blobId;
      activeBlob =
        (targetId ? blobs.find((b) => b.id === targetId && !b.isSibilant) : undefined) ||
        blobs.find((b) => !b.isSibilant);
    }

    if (!activeBlob) {
      return {
        hasSignal: false,
        rawMidi: 60,
        correctedMidi: 60,
        rawPc: 0,
        targetPc: 0,
        rawNoteLabel: 'C4',
        targetNoteLabel: 'C4',
        centsError: 0,
        correctedHz: midiToHzWithRef(60, scaleConfig.referenceTuneHz, scaleConfig),
      };
    }

    const detectedMidi = hzToMidiWithRef(activeBlob.detectedPitchHz, scaleConfig.referenceTuneHz);
    const editedMidi = activeBlob.targetMidiNote + activeBlob.centsOffset / 100;
    const snappedMidi = graillonConfig.enabled
      ? snapMidiWithNoteMatrix(editedMidi, graillonConfig.noteMatrix, graillonConfig.snapAmount) +
        graillonConfig.pitchShiftSt
      : editedMidi;

    const rawRounded = Math.round(detectedMidi);
    const targetRounded = Math.round(snappedMidi);
    const centsError = (detectedMidi - rawRounded) * 100;

    return {
      hasSignal: true,
      rawMidi: detectedMidi,
      correctedMidi: snappedMidi,
      rawPc: ((rawRounded % 12) + 12) % 12,
      targetPc: ((targetRounded % 12) + 12) % 12,
      rawNoteLabel: formatMidiNoteLabel(rawRounded),
      targetNoteLabel: formatMidiNoteLabel(targetRounded),
      centsError,
      correctedHz: midiToHzWithRef(snappedMidi, scaleConfig.referenceTuneHz, scaleConfig),
    };
  }, [
    blobs,
    graillonConfig.enabled,
    graillonConfig.noteMatrix,
    graillonConfig.pitchShiftSt,
    graillonConfig.snapAmount,
    hoveredBlobId,
    inspectorSnapshot.blobId,
    livePlayheadSec,
    scaleConfig,
    selectedBlobIds,
  ]);

  const togglePitchClass = (pc: number, auditionMidi?: number) => {
    const next = [...graillonConfig.noteMatrix];
    const willEnable = !next[pc];
    next[pc] = willEnable;
    onUpdateGraillon({ enabled: true, noteMatrix: next });
    if (auditionEnabled && typeof auditionMidi === 'number') {
      onAuditionMidiNote(auditionMidi, false);
    }
  };

  // Angle helpers for circular wheel (0 deg = C at 12 o'clock, 30 deg per semitone)
  const rawAngleDeg = ((telemetry.rawMidi % 12 + 12) % 12) * 30;
  const targetAngleDeg = ((telemetry.correctedMidi % 12 + 12) % 12) * 30;
  const centsArcClamp = Math.max(-50, Math.min(50, telemetry.centsError));
  const centsNeedleDeg = (centsArcClamp / 50) * 58; // -58° .. +58° around top bezel

  const rawDot = polarToCartesian(130, 130, 86, rawAngleDeg);
  const targetDot = polarToCartesian(130, 130, 102, targetAngleDeg);

  // Two-octave keyboard (C3 = MIDI 48 .. B4 = MIDI 71)
  const octaves = [3, 4];

  return (
    <div
      data-testid="pitch-graillon-wheel-view"
      className="flex-1 min-h-0 overflow-y-auto px-4 py-3 flex flex-col lg:flex-row gap-4 items-stretch bg-[#070d0a]/90"
    >
      {/* Left Anchor: Graillon 3 Circular Pitch Wheel ("Screen Circle Showing Notes") */}
      <div className="lg:w-[272px] shrink-0 flex flex-col items-center justify-between rounded-xl border border-white/[0.08] bg-[#0b130f]/90 p-3 gap-2">
        <div className="w-full flex items-center justify-between text-[9.5px] font-mono">
          <span className="text-[var(--daw-text-muted)] font-semibold tracking-wide">
            Pitch Correction Circle
          </span>
          <button
            type="button"
            data-testid="graillon-wheel-power-btn"
            onClick={() => onUpdateGraillon({ enabled: !graillonConfig.enabled })}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border font-bold cursor-pointer transition-colors ${
              graillonConfig.enabled
                ? 'bg-[#57d99f] text-[#06150e] border-[#7be6b7]'
                : 'bg-white/[0.04] border-white/[0.12] text-[#83968c] hover:text-white'
            }`}
          >
            <Power className="w-2.5 h-2.5" />
            <span>{graillonConfig.enabled ? 'Active' : 'Bypass'}</span>
          </button>
        </div>

        {/* Circular SVG Chromatic Wheel */}
        <div className="relative w-[228px] h-[228px] shrink-0 select-none">
          <svg
            viewBox="0 0 260 260"
            className="w-full h-full overflow-visible"
            role="img"
            aria-label="Graillon 3 Circular Pitch Note Matrix Wheel"
          >
            <defs>
              <radialGradient id="graillonCenterGlow" cx="50%" cy="45%" r="60%">
                <stop offset="0%" stopColor="rgba(87, 217, 159, 0.16)" />
                <stop offset="100%" stopColor="rgba(7, 13, 10, 0.98)" />
              </radialGradient>
            </defs>

            {/* Outer fine-tuning cents arc background (-50¢ .. +50¢) */}
            <path
              d={describeArcPath(130, 130, 118, -58, 58)}
              fill="none"
              stroke="rgba(255,255,255,0.10)"
              strokeWidth={4}
              strokeLinecap="round"
            />
            <path
              d={describeArcPath(130, 130, 118, 0, centsNeedleDeg)}
              fill="none"
              stroke="#57d99f"
              strokeWidth={4}
              strokeLinecap="round"
              opacity={telemetry.hasSignal ? 0.9 : 0.25}
            />
            {/* Top 0¢ center notch */}
            <line x1="130" y1="6" x2="130" y2="16" stroke="rgba(255,255,255,0.45)" strokeWidth="1.5" />

            {/* 12 Clickable Chromatic Semitone Sectors */}
            {NOTE_ROOT_NAMES.map((noteName, pc) => {
              const startDeg = pc * 30 - 13.8;
              const endDeg = pc * 30 + 13.8;
              const isEnabled = Boolean(graillonConfig.noteMatrix[pc]);
              const isSharp = noteName.includes('#');
              const isTargetNote = telemetry.hasSignal && telemetry.targetPc === pc;
              const isInputNote = telemetry.hasSignal && telemetry.rawPc === pc;
              const labelPt = polarToCartesian(130, 130, 82, pc * 30);

              const fill = isTargetNote
                ? 'rgba(87, 217, 159, 0.34)'
                : isEnabled
                ? isSharp
                  ? 'rgba(87, 217, 159, 0.14)'
                  : 'rgba(87, 217, 159, 0.21)'
                : isSharp
                ? 'rgba(255, 255, 255, 0.025)'
                : 'rgba(255, 255, 255, 0.05)';

              const stroke = isTargetNote
                ? '#57d99f'
                : isInputNote
                ? '#f59e0b'
                : isEnabled
                ? 'rgba(87, 217, 159, 0.48)'
                : 'rgba(255, 255, 255, 0.09)';

              return (
                <g
                  key={noteName}
                  data-testid={`graillon-wheel-pc-${pc}`}
                  onClick={() => togglePitchClass(pc, 60 + pc)}
                  className="cursor-pointer transition-opacity hover:opacity-95"
                >
                  <title>{`Toggle ${noteName} in pitch correction circle`}</title>
                  <path
                    d={describeAnnularSector(130, 130, 56, 108, startDeg, endDeg)}
                    fill={fill}
                    stroke={stroke}
                    strokeWidth={isTargetNote ? 1.8 : 1}
                  />
                  <text
                    x={labelPt.x}
                    y={labelPt.y}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={noteName.length > 1 ? '9.5' : '11'}
                    fontWeight={isEnabled || isTargetNote ? '700' : '500'}
                    fontFamily="JetBrains Mono, monospace"
                    fill={
                      isTargetNote
                        ? '#eafff5'
                        : isEnabled
                        ? '#9be28f'
                        : 'rgba(180, 198, 188, 0.45)'
                    }
                    className="pointer-events-none select-none"
                  >
                    {noteName}
                  </text>
                </g>
              );
            })}

            {/* Live Pitch Input Vector vs Corrected Output Ring */}
            {telemetry.hasSignal && (
              <>
                <line
                  x1="130"
                  y1="130"
                  x2={rawDot.x}
                  y2={rawDot.y}
                  stroke="#fbbf24"
                  strokeWidth="1.5"
                  strokeDasharray="3 2"
                  opacity="0.75"
                  className="pointer-events-none"
                />
                <circle
                  cx={rawDot.x}
                  cy={rawDot.y}
                  r="4"
                  fill="#fbbf24"
                  stroke="#07100b"
                  strokeWidth="1.2"
                  className="pointer-events-none"
                />
                <circle
                  cx={targetDot.x}
                  cy={targetDot.y}
                  r="5.5"
                  fill="#57d99f"
                  stroke="#eafff5"
                  strokeWidth="1.5"
                  className="pointer-events-none"
                />
              </>
            )}

            {/* Center Telemetry Screen */}
            <circle
              cx="130"
              cy="130"
              r="50"
              fill="url(#graillonCenterGlow)"
              stroke="rgba(87, 217, 159, 0.35)"
              strokeWidth="1.2"
            />
            <text
              x="130"
              y="112"
              textAnchor="middle"
              fontSize="8.5"
              fontFamily="JetBrains Mono, monospace"
              fill="#84a393"
            >
              {telemetry.hasSignal ? `${telemetry.rawNoteLabel} IN` : 'READY'}
            </text>
            <text
              x="130"
              y="134"
              textAnchor="middle"
              fontSize="21"
              fontWeight="700"
              fontFamily="JetBrains Mono, monospace"
              fill="#57d99f"
            >
              {telemetry.hasSignal ? telemetry.targetNoteLabel : '—'}
            </text>
            <text
              x="130"
              y="153"
              textAnchor="middle"
              fontSize="9.5"
              fontFamily="JetBrains Mono, monospace"
              fill="#cfe5d8"
            >
              {telemetry.hasSignal
                ? `${telemetry.centsError >= 0 ? '+' : ''}${Math.round(telemetry.centsError)}¢ · ${telemetry.correctedHz.toFixed(0)}Hz`
                : 'Click notes to lock'}
            </text>
          </svg>
        </div>

        {/* Bottom Legend & Live Deviation Readout */}
        <div className="w-full flex items-center justify-between px-2 py-1 rounded bg-black/35 border border-white/[0.06] text-[9px] font-mono tabular-nums text-[#9eb3a8]">
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#fbbf24] inline-block" />
            <span>In: {telemetry.hasSignal ? telemetry.rawNoteLabel : '—'}</span>
          </span>
          <span className="flex items-center gap-1.5 text-[#57d99f] font-semibold">
            <span className="w-2 h-2 rounded-full bg-[#57d99f] inline-block" />
            <span>Out: {telemetry.hasSignal ? telemetry.targetNoteLabel : '—'}</span>
          </span>
          <span>{GRAILLON_ENGINE_CHARACTERS[graillonConfig.engineMode]?.shortLabel || 'G3'}</span>
        </div>
      </div>

      {/* Right Workspace: Interactive Piano Keys + Engine / Presets / Vocal Character Knobs */}
      <div className="flex-1 min-w-0 flex flex-col gap-3 justify-between">
        {/* Top Row: Engine Mode (G2/G3/I2), Factory Presets, Formant Lock, Scale Presets */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/[0.07] text-[9.5px] font-mono">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-0.5 bg-black/40 p-0.5 rounded border border-white/[0.08]">
              {(['g2', 'g3', 'i2'] as GraillonEngineMode[]).map((eng) => (
                <button
                  key={eng}
                  type="button"
                  data-testid={`graillon-console-engine-${eng}`}
                  onClick={() => onUpdateGraillon({ enabled: true, engineMode: eng })}
                  className={`px-2 py-0.5 rounded uppercase font-bold cursor-pointer transition-colors ${
                    graillonConfig.engineMode === eng
                      ? 'bg-[#57d99f]/25 text-[#6ee7b7] border border-[#57d99f]/50'
                      : 'text-[#84998e] hover:text-white'
                  }`}
                  title={GRAILLON_ENGINE_CHARACTERS[eng].description}
                >
                  {GRAILLON_ENGINE_CHARACTERS[eng].label}
                </button>
              ))}
            </div>

            <select
              data-testid="graillon-console-preset-select"
              value={graillonConfig.presetName}
              onChange={(e) => {
                const chosen = GRAILLON_FACTORY_PRESETS.find((p) => p.name === e.target.value);
                if (!chosen) return;
                onUpdateGraillon({
                  ...DEFAULT_GRAILLON_CONFIG,
                  ...chosen.config,
                  enabled: true,
                  noteMatrix: chosen.config.noteMatrix || graillonConfig.noteMatrix,
                });
              }}
              className="h-[24px] px-2 rounded bg-black/45 border border-white/[0.1] text-[#dce7e1] outline-none cursor-pointer"
              title="Load Graillon 3 Factory Vocal Preset"
            >
              {GRAILLON_FACTORY_PRESETS.map((p) => (
                <option key={p.name} value={p.name}>
                  {p.name}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() =>
                onUpdateGraillon({ enabled: true, preserveFormants: !graillonConfig.preserveFormants })
              }
              className={`h-[24px] px-2 rounded border cursor-pointer transition-colors ${
                graillonConfig.preserveFormants
                  ? 'bg-[#57d99f]/15 border-[#57d99f]/45 text-[#7be6b7] font-semibold'
                  : 'bg-white/[0.03] border-white/[0.08] text-[#84998e]'
              }`}
            >
              Formant Lock
            </button>
          </div>

          <div className="flex items-center gap-1 flex-wrap">
            <button
              type="button"
              data-testid="graillon-console-sync-scale"
              onClick={() =>
                onUpdateGraillon({
                  enabled: true,
                  noteMatrix: buildNoteMatrixFromScale(scaleConfig),
                })
              }
              className="h-[24px] px-2 rounded bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.1] text-[#9be28f] cursor-pointer"
            >
              Sync Key/Scale
            </button>
            <button
              type="button"
              data-testid="graillon-console-chromatic"
              onClick={() =>
                onUpdateGraillon({
                  enabled: true,
                  noteMatrix: createChromaticNoteMatrix(),
                })
              }
              className="h-[24px] px-2 rounded bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-[#cfe0d7] cursor-pointer"
            >
              Chromatic
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateGraillon({
                  enabled: true,
                  noteMatrix: graillonConfig.noteMatrix.map((v) => !v),
                })
              }
              className="h-[24px] px-2 rounded bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-[#9fb3a8] cursor-pointer"
            >
              Invert
            </button>
          </div>
        </div>

        {/* Middle Section: Interactive Two-Octave Piano Keyboard Matrix (Click Keys to Toggle & Audition) */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-[9px] font-mono text-[#8ea398]">
            <span className="flex items-center gap-1.5">
              <Sparkles className="w-3 h-3 text-[#57d99f]" />
              <span>Interactive Note Correction Keyboard (Click keys to toggle scale lock)</span>
            </span>
            <span className="flex items-center gap-1 text-[#7ea190]">
              <Volume2 className="w-3 h-3" />
              <span>{graillonConfig.noteMatrix.filter(Boolean).length}/12 Notes Active</span>
            </span>
          </div>

          <div
            data-testid="graillon-piano-keyboard"
            className="relative h-[88px] w-full rounded-lg border border-white/[0.1] bg-[#060b09] p-1.5 select-none overflow-hidden"
          >
            {/* White Keys Layer (14 white keys across C3..B4) */}
            <div className="relative flex w-full h-full gap-[2px]">
              {octaves.flatMap((oct) =>
                WHITE_KEY_PCS.map((pc) => {
                  const midi = (oct + 1) * 12 + pc;
                  const noteName = `${NOTE_ROOT_NAMES[pc]}${oct}`;
                  const enabled = Boolean(graillonConfig.noteMatrix[pc]);
                  const isTarget = telemetry.hasSignal && telemetry.targetPc === pc;
                  const isInput = telemetry.hasSignal && telemetry.rawPc === pc;
                  return (
                    <button
                      key={`wk-${oct}-${pc}`}
                      type="button"
                      data-testid={`graillon-piano-key-${midi}`}
                      onClick={() => togglePitchClass(pc, midi)}
                      className={`relative flex-1 h-full rounded-b-[4px] rounded-t-[2px] border transition-colors flex flex-col justify-end items-center pb-1.5 cursor-pointer ${
                        isTarget
                          ? 'bg-[#b9f7dc] border-[#57d99f] text-[#051a10] font-bold shadow-[0_0_12px_rgba(87,217,159,0.45)]'
                          : enabled
                          ? 'bg-[#e8f1ec] hover:bg-[#f4faf7] border-[#57d99f]/50 text-[#11241a] font-semibold'
                          : 'bg-[#2c3330] hover:bg-[#3a423e] border-white/[0.08] text-[#83968c]'
                      }`}
                      title={`Toggle ${noteName} (${NOTE_ROOT_NAMES[pc]} pitch class)`}
                    >
                      {enabled && (
                        <span
                          className={`w-2 h-2 rounded-full mb-1 ${
                            isTarget ? 'bg-[#051a10]' : 'bg-[#10b981]'
                          }`}
                        />
                      )}
                      {isInput && !isTarget && (
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-400 mb-0.5" />
                      )}
                      <span className="text-[8.5px] font-mono leading-none tabular-nums">
                        {noteName}
                      </span>
                    </button>
                  );
                })
              )}

              {/* Black Keys Overlay Layer */}
              {octaves.flatMap((oct, octIdx) =>
                BLACK_KEY_SPECS.map((bk) => {
                  const midi = (oct + 1) * 12 + bk.pc;
                  const noteName = `${bk.label}${oct}`;
                  const enabled = Boolean(graillonConfig.noteMatrix[bk.pc]);
                  const isTarget = telemetry.hasSignal && telemetry.targetPc === bk.pc;
                  const slot = octIdx * 7 + bk.leftSlotIndex;
                  const leftPct = ((slot + 0.68) / 14) * 100;
                  const widthPct = (0.64 / 14) * 100;
                  return (
                    <button
                      key={`bk-${oct}-${bk.pc}`}
                      type="button"
                      data-testid={`graillon-piano-key-${midi}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        togglePitchClass(bk.pc, midi);
                      }}
                      style={{
                        left: `${leftPct}%`,
                        width: `${widthPct}%`,
                      }}
                      className={`absolute top-0 h-[56%] z-10 rounded-b-[4px] border transition-colors flex flex-col justify-end items-center pb-1 cursor-pointer ${
                        isTarget
                          ? 'bg-[#34d399] border-[#a7f3d0] text-[#051a10] font-bold shadow-[0_0_10px_rgba(87,217,159,0.6)]'
                          : enabled
                          ? 'bg-[#15241c] hover:bg-[#1f362a] border-[#57d99f]/65 text-[#7be6b7] font-semibold'
                          : 'bg-[#090d0b] hover:bg-[#141a17] border-white/[0.14] text-[#5e6d65]'
                      }`}
                      title={`Toggle ${noteName} (${bk.label} pitch class)`}
                    >
                      {enabled && (
                        <span
                          className={`w-1.5 h-1.5 rounded-full mb-0.5 ${
                            isTarget ? 'bg-[#051a10]' : 'bg-[#57d99f]'
                          }`}
                        />
                      )}
                      <span className="text-[7px] font-mono leading-none">{bk.label}</span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Bottom Section: Full Graillon 3 Correction, Harmonic & Tone Rotary Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.07]">
          <RotaryKnob
            compact
            size={28}
            label="Inertia"
            value={graillonConfig.inertiaMs}
            min={0}
            max={150}
            step={1}
            defaultValue={28}
            color="#9be28f"
            formatValue={(v) => `${Math.round(v)}ms`}
            onChange={(v) => onUpdateGraillon({ enabled: true, inertiaMs: Math.round(v) })}
          />
          <RotaryKnob
            compact
            size={28}
            label="Snap"
            value={graillonConfig.snapAmount}
            min={0}
            max={100}
            step={1}
            defaultValue={75}
            color="#57d99f"
            formatValue={(v) => `${Math.round(v)}%`}
            onChange={(v) => onUpdateGraillon({ enabled: true, snapAmount: Math.round(v) })}
          />
          <RotaryKnob
            compact
            size={28}
            label="Shift"
            value={graillonConfig.pitchShiftSt}
            min={-12}
            max={12}
            step={1}
            defaultValue={0}
            color="#34d399"
            formatValue={(v) => `${v > 0 ? `+${v}` : v}st`}
            onChange={(v) => onUpdateGraillon({ enabled: true, pitchShiftSt: Math.round(v) })}
          />
          <RotaryKnob
            compact
            size={28}
            label="Formant"
            value={graillonConfig.formantShiftSt}
            min={-12}
            max={12}
            step={0.5}
            defaultValue={0}
            color="#f472b6"
            formatValue={(v) => `${v > 0 ? `+${v.toFixed(1)}` : v.toFixed(1)}st`}
            onChange={(v) => onUpdateGraillon({ enabled: true, formantShiftSt: v })}
          />
          <RotaryKnob
            compact
            size={28}
            label="Sub"
            value={graillonConfig.subOctaveMix}
            min={0}
            max={100}
            step={1}
            defaultValue={0}
            color="#c0a9cc"
            formatValue={(v) => `${Math.round(v)}%`}
            onChange={(v) => onUpdateGraillon({ enabled: true, subOctaveMix: Math.round(v) })}
          />
          <RotaryKnob
            compact
            size={28}
            label="PTM"
            value={graillonConfig.ptmAmount}
            min={0}
            max={100}
            step={1}
            defaultValue={0}
            color="#f59e0b"
            formatValue={(v) => `${Math.round(v)}%`}
            onChange={(v) => onUpdateGraillon({ enabled: true, ptmAmount: Math.round(v) })}
          />
          <RotaryKnob
            compact
            size={28}
            label="Doubler"
            value={graillonConfig.doublerMix}
            min={0}
            max={100}
            step={1}
            defaultValue={0}
            color="#38bdf8"
            formatValue={(v) => `${Math.round(v)}%`}
            onChange={(v) => onUpdateGraillon({ enabled: true, doublerMix: Math.round(v) })}
          />
          <RotaryKnob
            compact
            size={28}
            label="Chorus"
            value={graillonConfig.chorusMix}
            min={0}
            max={100}
            step={1}
            defaultValue={0}
            color="#818cf8"
            formatValue={(v) => `${Math.round(v)}%`}
            onChange={(v) => onUpdateGraillon({ enabled: true, chorusMix: Math.round(v) })}
          />
          <RotaryKnob
            compact
            size={28}
            label="Preamp"
            value={graillonConfig.preampDrive}
            min={0}
            max={100}
            step={1}
            defaultValue={0}
            color="#f59e0b"
            formatValue={(v) => `${Math.round(v)}%`}
            onChange={(v) => onUpdateGraillon({ enabled: true, preampDrive: Math.round(v) })}
          />
          <RotaryKnob
            compact
            size={28}
            label="Comp"
            value={graillonConfig.fetOptoComp}
            min={0}
            max={100}
            step={1}
            defaultValue={0}
            color="#d4a359"
            formatValue={(v) => `${Math.round(v)}%`}
            onChange={(v) => onUpdateGraillon({ enabled: true, fetOptoComp: Math.round(v) })}
          />
          <RotaryKnob
            compact
            size={28}
            label="Gate"
            value={graillonConfig.gateThresholdDb}
            min={-60}
            max={0}
            step={1}
            defaultValue={-60}
            color="#94a3b8"
            formatValue={(v) => `${Math.round(v)}dB`}
            onChange={(v) => onUpdateGraillon({ enabled: true, gateThresholdDb: Math.round(v) })}
          />
          <RotaryKnob
            compact
            size={28}
            label="LowCut"
            value={graillonConfig.lowCutHz}
            min={20}
            max={300}
            step={5}
            defaultValue={20}
            color="#57d99f"
            formatValue={(v) => `${Math.round(v)}Hz`}
            onChange={(v) => onUpdateGraillon({ enabled: true, lowCutHz: Math.round(v) })}
          />
          <RotaryKnob
            compact
            size={28}
            label="Mix"
            value={graillonConfig.dryWetMix}
            min={0}
            max={100}
            step={1}
            defaultValue={100}
            color="#57d99f"
            formatValue={(v) => `${Math.round(v)}%`}
            onChange={(v) => onUpdateGraillon({ enabled: true, dryWetMix: Math.round(v) })}
          />
        </div>
      </div>
    </div>
  );
};
