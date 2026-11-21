import React, { useEffect, useRef, useState } from 'react';
import { Music, RotateCcw, Volume2 } from 'lucide-react';
import {
  KeyInstrumentId,
  KeyInstrumentSettings,
  LeslieSpeed,
  LidPosition,
  PickupPosition,
  Track,
  TremoloRateDivision,
  VelocityCurveMode,
} from '../types/daw';
import { RotaryKnob } from './RotaryKnob';
import {
  DRAWBAR_FOOTAGES,
  TREMOLO_DIVISIONS,
  computeClavinetFilterProfile,
  computeFeltDampingCutoff,
  computeGrandPianoCutoff,
  computeLeslieTargetRpm,
  computeTremoloPanAtTime,
  computeTremoloRateHz,
  createDefaultKeyInstrumentSettings,
  evaluateVelocityCurve,
  getKeyInstrumentCatalogItem,
  normalizeOrganDrawbars,
  samplePluckTransientPoints,
  sampleVelocityCurvePoints,
  snapDrawbarStep,
  stepLeslieRpm,
} from '../utils/keyInstruments';
import { AudioEngine } from '../audio/AudioEngine';

export interface NoteActivityPing {
  pitch: number;
  velocity: number;
  timestamp: number;
}

interface KeyInstrumentFaceplateProps {
  track: Track;
  bpm: number;
  onUpdateTrack: (trackId: string, updates: Partial<Track>) => void;
  onOpenPianoRoll: () => void;
  lastNoteEvent?: NoteActivityPing | null;
}

export const KeyInstrumentFaceplate: React.FC<KeyInstrumentFaceplateProps> = ({
  track,
  bpm,
  onUpdateTrack,
  onOpenPianoRoll,
  lastNoteEvent,
}) => {
  const instrumentId: KeyInstrumentId = track.keyInstrumentId || 'grand_piano';
  const catalog = getKeyInstrumentCatalogItem(instrumentId);
  const defaults = createDefaultKeyInstrumentSettings(instrumentId);
  const settings: KeyInstrumentSettings = {
    ...defaults,
    ...(track.instrumentSettings || {}),
  };

  const audioEngine = AudioEngine.getInstance();

  // Interactive visual activity states
  const [previewVelocity, setPreviewVelocity] = useState<number>(96);
  const [isDamperHeld, setIsDamperHeld] = useState<boolean>(false);
  const [notePulseTimestamp, setNotePulseTimestamp] = useState<number>(0);
  const [isHoldingPreviewNote, setIsHoldingPreviewNote] = useState<boolean>(false);

  // Real-time animated meters
  const [flutterMeterPct, setFlutterMeterPct] = useState<number>(0);
  const [tremoloPhaseSec, setTremoloPhaseSec] = useState<number>(0);
  const [leslieRpm, setLeslieRpm] = useState<number>(() =>
    computeLeslieTargetRpm(settings.leslieSpeed || 'Slow')
  );
  const [leslieAngleDeg, setLeslieAngleDeg] = useState<number>(0);

  const leslieStateRef = useRef({
    rpm: computeLeslieTargetRpm(settings.leslieSpeed || 'Slow'),
    angleDeg: 0,
    targetSpeed: settings.leslieSpeed || 'Slow',
  });
  leslieStateRef.current.targetSpeed = settings.leslieSpeed || 'Slow';

  // Propagate parent Piano Roll / MIDI activity into visual pulse
  useEffect(() => {
    if (lastNoteEvent && lastNoteEvent.timestamp > 0) {
      setPreviewVelocity(lastNoteEvent.velocity);
      setNotePulseTimestamp(lastNoteEvent.timestamp);
    }
  }, [lastNoteEvent]);

  // Listen for Spacebar / Sustain pedal hold for Grand Piano damper & Upright sustain
  useEffect(() => {
    const isTextEntryTarget = (target: EventTarget | null) => {
      if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) {
        return true;
      }
      if (target instanceof HTMLInputElement) {
        const t = target.type.toLowerCase();
        return t === 'text' || t === 'number' || t === 'search' || t === 'email' || t === 'password' || t === 'url';
      }
      return false;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isTextEntryTarget(e.target)) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        setIsDamperHeld(true);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setIsDamperHeld(false);
      }
    };
    const onBlur = () => setIsDamperHeld(false);

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  // Animation Loop tailored strictly to the active hardware instrument
  useEffect(() => {
    let animId: number | null = null;
    let lastMs = performance.now();

    if (instrumentId === 'upright_felt') {
      const tick = (nowMs: number) => {
        const dtSincePulse = (Date.now() - notePulseTimestamp) / 1000;
        const sustained = isHoldingPreviewNote || isDamperHeld || dtSincePulse < 2.2;
        const rate = Math.max(0.1, settings.flutterRate ?? 1.8);
        const envelope = sustained ? (isHoldingPreviewNote ? 1 : Math.max(0.12, 1 - dtSincePulse / 2.2)) : 0.04;
        const wobble =
          (Math.sin((nowMs / 1000) * Math.PI * 2 * rate) * 0.72 +
            Math.sin((nowMs / 1000) * Math.PI * 2 * (rate * 2.13)) * 0.28) *
          envelope;
        setFlutterMeterPct(wobble * 100);
        animId = requestAnimationFrame(tick);
      };
      animId = requestAnimationFrame(tick);
    } else if (instrumentId === 'electric_piano') {
      const tick = (nowMs: number) => {
        setTremoloPhaseSec(nowMs / 1000);
        animId = requestAnimationFrame(tick);
      };
      animId = requestAnimationFrame(tick);
    } else if (instrumentId === 'pipe_organ') {
      const tick = (nowMs: number) => {
        const dtSec = Math.min(0.1, (nowMs - lastMs) / 1000);
        lastMs = nowMs;
        const targetRpm = computeLeslieTargetRpm(leslieStateRef.current.targetSpeed);
        const nextRpm = stepLeslieRpm(leslieStateRef.current.rpm, targetRpm, dtSec);
        const degDelta = (nextRpm / 60) * 360 * dtSec;
        const nextAngle = (leslieStateRef.current.angleDeg + degDelta) % 360;
        leslieStateRef.current.rpm = nextRpm;
        leslieStateRef.current.angleDeg = nextAngle;
        setLeslieRpm(nextRpm);
        setLeslieAngleDeg(nextAngle);
        animId = requestAnimationFrame(tick);
      };
      animId = requestAnimationFrame(tick);
    }

    return () => {
      if (animId !== null) cancelAnimationFrame(animId);
    };
  }, [instrumentId, notePulseTimestamp, isHoldingPreviewNote, isDamperHeld, settings.flutterRate]);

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

  const triggerPreviewNote = (velocityOverride?: number) => {
    const vel = Math.max(1, Math.min(127, Math.round(velocityOverride ?? previewVelocity)));
    setPreviewVelocity(vel);
    setNotePulseTimestamp(Date.now());
    setIsHoldingPreviewNote(true);
    audioEngine.initContext();
    const mappedAmp =
      instrumentId === 'grand_piano'
        ? Math.max(12, Math.round(evaluateVelocityCurve(settings.velocityCurve || 'Linear', vel, settings.hammerHardness ?? 58) * 127))
        : vel;
    audioEngine.noteOn(60, mappedAmp, track);
  };

  const releasePreviewNote = () => {
    setIsHoldingPreviewNote(false);
    audioEngine.noteOff(60, track.id);
  };

  const handleResetDefaults = () => {
    const fresh = createDefaultKeyInstrumentSettings(instrumentId);
    onUpdateTrack(track.id, {
      instrumentSettings: fresh,
      fx: {
        ...track.fx,
        filterCutoff: catalog?.filterCutoff ?? 10000,
        drive: instrumentId === 'pipe_organ' ? 0.28 : instrumentId === 'electric_piano' ? 0.24 : 0,
      },
      release: catalog?.release ?? track.release,
    });
  };

  // Shared top instrument sub-header bar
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
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          data-testid="instrument-preview-btn"
          onPointerDown={() => triggerPreviewNote()}
          onPointerUp={releasePreviewNote}
          onPointerLeave={() => {
            if (isHoldingPreviewNote) releasePreviewNote();
          }}
          className="flex items-center gap-1 px-2.5 py-1 rounded-[6px] bg-[var(--daw-control-bg)] hover:bg-[var(--daw-control-hover-bg)] text-[var(--daw-text)] border border-[var(--daw-control-border)] font-mono text-[10px] whitespace-nowrap shrink-0 transition-colors cursor-pointer liquid-glass-interactive"
          title="Hold to audition instrument tone and drive live meters"
        >
          <Volume2 className="w-3 h-3 text-[var(--daw-accent)]" />
          <span>Audition C4</span>
        </button>

        <button
          onClick={handleResetDefaults}
          className="flex items-center gap-1 px-2 py-1 rounded-[6px] bg-[var(--daw-control-bg)] hover:bg-[var(--daw-control-hover-bg)] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] border border-[var(--daw-control-border)] font-mono text-[10px] whitespace-nowrap shrink-0 transition-colors liquid-glass-interactive cursor-pointer"
          title="Reset hardware parameters to factory defaults"
        >
          <RotateCcw className="w-3 h-3" />
          <span>Reset</span>
        </button>

        <button
          onClick={onOpenPianoRoll}
          className="flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--daw-accent)] hover:brightness-110 text-[var(--daw-accent-ink)] font-bold font-mono text-[10px] whitespace-nowrap shrink-0 transition-all cursor-pointer"
          title="Switch to Piano Roll Keys"
        >
          <Music className="w-3 h-3" />
          <span>Piano Roll</span>
        </button>
      </div>
    </div>
  );

  // ============================================================================
  // 1. GRAND PIANO
  // ============================================================================
  if (instrumentId === 'grand_piano') {
    const curveMode: VelocityCurveMode = settings.velocityCurve || 'Linear';
    const hammerHardness = settings.hammerHardness ?? 58;
    const lidPosition: LidPosition = settings.lidPosition || 'Full';
    const lidCutoffHz = computeGrandPianoCutoff(lidPosition, hammerHardness);

    const curvePoints = sampleVelocityCurvePoints(curveMode, hammerHardness, 36);
    const svgW = 280;
    const svgH = 128;
    const pad = 16;
    const plotW = svgW - pad * 2;
    const plotH = svgH - pad * 2;

    const polyPoints = curvePoints
      .map((pt) => {
        const px = pad + pt.xNorm * plotW;
        const py = pad + (1 - pt.yNorm) * plotH;
        return `${px.toFixed(1)},${py.toFixed(1)}`;
      })
      .join(' ');

    const areaPoints = `${pad},${pad + plotH} ${polyPoints} ${pad + plotW},${pad + plotH}`;
    const activeInNorm = previewVelocity / 127;
    const activeOutNorm = evaluateVelocityCurve(curveMode, previewVelocity, hammerHardness);
    const activePtX = pad + activeInNorm * plotW;
    const activePtY = pad + (1 - activeOutNorm) * plotH;

    const handleGraphPointer = (e: React.PointerEvent<SVGSVGElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const relX = Math.max(0, Math.min(1, (e.clientX - rect.left - (pad / svgW) * rect.width) / ((plotW / svgW) * rect.width)));
      const vel = Math.max(1, Math.min(127, Math.round(relX * 127)));
      setPreviewVelocity(vel);
      if (e.type === 'pointerdown') {
        triggerPreviewNote(vel);
      }
    };

    return (
      <div
        data-testid="faceplate-grand_piano"
        className="flex-1 flex flex-col min-h-0 overflow-y-auto liquid-glass-surface select-none"
      >
        {renderFaceplateToolbar('#c59b5f', `Acoustic Concert Grand · ${lidPosition} Lid`)}

        {/* Walnut Chassis Frame & Smoked Liquid Glass Studio Faceplate */}
        <div className="flex-1 p-3 flex items-stretch justify-center min-h-0">
          <div className="w-full max-w-5xl rounded border border-[#6f4b2c]/55 liquid-glass-card shadow-xl flex overflow-hidden min-h-[210px]">
            {/* Left Walnut Cheek */}
            <div className="w-3 bg-gradient-to-b from-[#4f321f] via-[#3a2315] to-[#2a180d] border-r border-[#6f4b2c]/40 shrink-0" />

            <div className="flex-1 p-3.5 grid grid-cols-12 gap-4 items-center">
              {/* Left 6 Cols: Interactive Velocity Response Curve Graph */}
              <div className="col-span-12 md:col-span-6 flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-[10px] font-mono">
                  <span className="text-[var(--daw-text)] font-semibold tracking-wide">
                    Velocity Response Curve
                  </span>
                  <span className="text-[var(--daw-accent)] font-bold tabular-nums">
                    In {previewVelocity} · Out {Math.round(activeOutNorm * 100)}%
                  </span>
                </div>

                <div className="rounded-[7px] border border-[var(--daw-border-strong)] bg-[#14110e] p-1.5 shadow-inner">
                  <svg
                    data-testid="velocity-curve-graph"
                    viewBox={`0 0 ${svgW} ${svgH}`}
                    onPointerDown={handleGraphPointer}
                    onPointerMove={(e) => {
                      if (e.buttons === 1) handleGraphPointer(e);
                    }}
                    onPointerUp={releasePreviewNote}
                    className="w-full h-32 cursor-crosshair block"
                  >
                    {/* Subtle Reference Grid */}
                    {[0.25, 0.5, 0.75].map((f) => (
                      <React.Fragment key={f}>
                        <line
                          x1={pad + f * plotW}
                          y1={pad}
                          x2={pad + f * plotW}
                          y2={pad + plotH}
                          stroke="#25201c"
                          strokeDasharray="2 2"
                        />
                        <line
                          x1={pad}
                          y1={pad + f * plotH}
                          x2={pad + plotW}
                          y2={pad + f * plotH}
                          stroke="#25201c"
                          strokeDasharray="2 2"
                        />
                      </React.Fragment>
                    ))}
                    <rect
                      x={pad}
                      y={pad}
                      width={plotW}
                      height={plotH}
                      fill="none"
                      stroke="#342c26"
                    />
                    {/* Linear Baseline */}
                    <line
                      x1={pad}
                      y1={pad + plotH}
                      x2={pad + plotW}
                      y2={pad}
                      stroke="#3d352d"
                      strokeWidth="1"
                      strokeDasharray="3 3"
                    />
                    {/* Shaded Response Area */}
                    <polygon points={areaPoints} fill="rgba(197, 155, 95, 0.14)" />
                    {/* Active Velocity Bezier Curve */}
                    <polyline
                      fill="none"
                      stroke="#d9aa63"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={polyPoints}
                    />
                    {/* Live Input -> Output Crosshair & Coordinate Dot */}
                    <line
                      x1={activePtX}
                      y1={pad + plotH}
                      x2={activePtX}
                      y2={activePtY}
                      stroke="#d9aa63"
                      strokeOpacity="0.45"
                      strokeDasharray="2 2"
                    />
                    <circle
                      cx={activePtX}
                      cy={activePtY}
                      r="4.5"
                      fill="#f5d08a"
                      stroke="#110f0e"
                      strokeWidth="1.5"
                    />
                    <text x={pad + 2} y={svgH - 3} fill="#7d7267" fontSize="8" fontFamily="monospace">
                      MIDI VEL 0
                    </text>
                    <text x={svgW - pad - 20} y={svgH - 3} fill="#7d7267" fontSize="8" fontFamily="monospace">
                      127
                    </text>
                  </svg>
                </div>
              </div>

              {/* Right 6 Cols: Key Controls & Damper Pedal Indicator */}
              <div className="col-span-12 md:col-span-6 flex flex-col justify-between gap-3">
                {/* Row 1: Velocity Curve Dropdown + Mini Damper Pedal Indicator */}
                <div className="grid grid-cols-12 gap-3 items-end">
                  <label className="col-span-7 flex flex-col gap-1">
                    <span className="text-[10px] font-mono text-[var(--daw-text-muted)]">Velocity Curve</span>
                    <select
                      aria-label="Velocity Curve"
                      data-testid="grand-velocity-curve-select"
                      value={curveMode}
                      onChange={(e) =>
                        updateSettings({ velocityCurve: e.target.value as VelocityCurveMode })
                      }
                      className="bg-[var(--daw-control-bg)] border border-[var(--daw-control-border)] rounded-[6px] px-2.5 py-1.5 text-xs text-[var(--daw-text)] font-mono focus:outline-none focus:border-[var(--daw-accent)]"
                    >
                      <option value="Linear">Linear</option>
                      <option value="Soft">Soft</option>
                      <option value="Hard">Hard</option>
                      <option value="Compressed">Compressed</option>
                    </select>
                  </label>

                  {/* Mini Damper Pedal Indicator */}
                  <div className="col-span-5 flex flex-col gap-1">
                    <span className="text-[10px] font-mono text-[var(--daw-text-muted)]">Damper Pedal (Space)</span>
                    <button
                      type="button"
                      data-testid="damper-pedal-indicator"
                      data-active={isDamperHeld ? 'true' : 'false'}
                      onPointerDown={() => setIsDamperHeld(true)}
                      onPointerUp={() => setIsDamperHeld(false)}
                      onPointerLeave={() => setIsDamperHeld(false)}
                      className={`px-2.5 py-1.5 rounded-[6px] border font-mono text-[10px] font-bold flex items-center justify-between transition-colors cursor-pointer whitespace-nowrap ${
                        isDamperHeld
                          ? 'bg-[#d9aa63] border-[#f6d99f] text-[#17120c] shadow-[0_0_12px_rgba(217,170,99,0.55)]'
                          : 'bg-[var(--daw-control-bg)] border-[var(--daw-control-border)] text-[var(--daw-text-muted)] hover:border-[var(--daw-border-strong)] hover:text-[var(--daw-text)]'
                      }`}
                      title="Lights up when Spacebar / Sustain Pedal is held (or hold here)"
                    >
                      <span className="flex items-center gap-1.5">
                        <span
                          className={`w-2.5 h-3.5 rounded-xs border ${
                            isDamperHeld
                              ? 'bg-[#3d280f] border-[#17120c]'
                              : 'bg-[var(--daw-well-bg)] border-[var(--daw-border-strong)]'
                          }`}
                        />
                        <span>PEDAL</span>
                      </span>
                      <span>{isDamperHeld ? 'HELD' : 'UP'}</span>
                    </button>
                  </div>
                </div>

                {/* Row 2: Hammer Hardness Slider with Live Readout */}
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[10px] font-mono">
                    <span className="text-[var(--daw-text-muted)]">Hammer Hardness</span>
                    <span
                      data-testid="hammer-hardness-readout"
                      className="text-[var(--daw-accent)] font-bold tabular-nums"
                    >
                      {hammerHardness}%
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Hammer Hardness"
                    data-testid="hammer-hardness-slider"
                    min={0}
                    max={100}
                    step={1}
                    value={hammerHardness}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      updateSettings(
                        { hammerHardness: val },
                        {
                          fx: {
                            ...track.fx,
                            filterCutoff: computeGrandPianoCutoff(lidPosition, val),
                          },
                        }
                      );
                    }}
                    className="w-full h-1.5 bg-[var(--daw-well-bg)] rounded appearance-none cursor-pointer accent-[#d9aa63]"
                  />
                </div>

                {/* Row 3: Lid Position Toggle (Closed, Half, Full -> filters high frequencies) */}
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[10px] font-mono">
                    <span className="text-[var(--daw-text-muted)]">Lid Position Tone Filter</span>
                    <span
                      data-testid="lid-cutoff-readout"
                      className="text-[var(--daw-accent)] font-bold tabular-nums"
                    >
                      {(lidCutoffHz / 1000).toFixed(1)} kHz
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1 bg-[var(--daw-well-bg)] p-1 rounded-[7px] border border-[var(--daw-control-border)] font-mono text-[10.5px]">
                    {(['Closed', 'Half', 'Full'] as LidPosition[]).map((pos) => (
                      <button
                        key={pos}
                        type="button"
                        data-testid={`lid-pos-${pos.toLowerCase()}`}
                        onClick={() => {
                          const nextCutoff = computeGrandPianoCutoff(pos, hammerHardness);
                          updateSettings(
                            { lidPosition: pos },
                            { fx: { ...track.fx, filterCutoff: nextCutoff } }
                          );
                        }}
                        className={`py-1 rounded font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          lidPosition === pos
                            ? 'bg-[#c59b5f] text-[#17120c] font-bold'
                            : 'text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
                        }`}
                      >
                        {pos}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Right Walnut Cheek */}
            <div className="w-3 bg-gradient-to-b from-[#4f321f] via-[#3a2315] to-[#2a180d] border-l border-[#6f4b2c]/40 shrink-0" />
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // 2. UPRIGHT FELT PIANO
  // ============================================================================
  if (instrumentId === 'upright_felt') {
    const feltSoftness = settings.feltSoftness ?? 62;
    const releaseNoiseVol = settings.releaseNoiseVol ?? 34;
    const flutterRate = settings.flutterRate ?? 1.8;
    const feltCutoffHz = computeFeltDampingCutoff(feltSoftness);
    const feltHeightPx = 10 + Math.round((feltSoftness / 100) * 26);

    return (
      <div
        data-testid="faceplate-upright_felt"
        className="flex-1 flex flex-col min-h-0 overflow-y-auto liquid-glass-surface select-none"
      >
        {renderFaceplateToolbar('#d9b66c', `Intimate Felt Upright · ${(feltCutoffHz / 1000).toFixed(2)} kHz`)}

        <div className="flex-1 p-3 flex items-stretch justify-center min-h-0">
          {/* Vintage Cream & Brass Chassis */}
          <div className="w-full max-w-5xl rounded border-2 border-[#a88440] bg-gradient-to-b from-[#f3ebd8] to-[#e6dac0] text-[#282016] shadow-xl p-3.5 grid grid-cols-12 gap-4 items-center min-h-[210px]">
            {/* Left 5 Cols: Felt-Damping Strip Graphic & Tape Flutter Wobble Meter */}
            <div className="col-span-12 md:col-span-5 flex flex-col gap-2.5">
              {/* Felt-Damping Strip Cross-Section */}
              <div className="rounded border border-[#bfa472] bg-[#faf5ea] p-2.5 shadow-inner">
                <div className="flex items-center justify-between text-[10px] font-mono text-[#5b4931] mb-1.5">
                  <span className="font-bold">Felt Damping Strip</span>
                  <span className="tabular-nums">{feltSoftness}% Damp</span>
                </div>
                <div
                  data-testid="felt-strip-graphic"
                  className="relative h-14 rounded bg-[#e8dcc2] border border-[#cbb68e] overflow-hidden flex items-end justify-around px-2"
                >
                  {/* Vertical Harp Brass Strings */}
                  {Array.from({ length: 14 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="w-px h-full bg-gradient-to-b from-[#b48b3d] to-[#876524] opacity-75"
                    />
                  ))}

                  {/* Brass Rail + Moving Wool Felt Strip */}
                  <div
                    className="absolute inset-x-0 top-0 flex flex-col transition-[height] duration-150"
                    style={{ height: `${feltHeightPx}px` }}
                  >
                    <div className="h-2 bg-gradient-to-r from-[#9e7730] via-[#d8b768] to-[#9e7730] border-b border-[#7a5b21]" />
                    <div
                      className="flex-1 bg-[#ebe3d0] border-b-2 border-[#c2b294] opacity-95"
                      style={{
                        backgroundImage:
                          'repeating-linear-gradient(45deg, rgba(120,100,70,0.08) 0 2px, transparent 2px 5px)',
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* Tape Flutter Wobble Meter */}
              <div
                data-testid="tape-flutter-meter"
                className="rounded border border-[#bfa472] bg-[#241f18] text-[#f3e9d2] p-2.5 flex items-center justify-between gap-3"
              >
                <div className="flex flex-col">
                  <span className="text-[10px] font-mono text-[#d6be8a] font-bold">
                    Tape Flutter Meter
                  </span>
                  <span className="text-[9px] font-mono text-[#a3947b] tabular-nums">
                    {flutterRate.toFixed(1)} Hz ·{' '}
                    {Math.abs(flutterMeterPct) > 8 ? 'Sustaining' : 'Idle'}
                  </span>
                </div>

                <div className="flex-1 h-7 rounded bg-[#15120d] border border-[#59472b] relative overflow-hidden flex items-center">
                  {/* Center Zero Mark */}
                  <div className="absolute left-1/2 top-0 bottom-0 w-px bg-[#7a6440]" />
                  {/* Wobble Indicator Needle */}
                  <div
                    className="w-1.5 h-5 rounded-xs bg-[#e5b963] shadow-[0_0_8px_rgba(229,185,99,0.7)] will-change-transform"
                    style={{
                      position: 'absolute',
                      left: '50%',
                      transform: `translate3d(calc(-50% + ${(flutterMeterPct / 100) * 44}px), 0, 0)`,
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Right 7 Cols: Felt Softness Knob, Mechanical Release Noise, Detune Flutter Rate */}
            <div className="col-span-12 md:col-span-7 grid grid-cols-12 gap-3 items-center">
              {/* Felt Softness Knob */}
              <div className="col-span-4 flex flex-col items-center justify-center rounded border border-[#cbb68e] bg-[#f8f2e4] p-2.5">
                <RotaryKnob
                  label="Felt Softness"
                  value={feltSoftness}
                  min={0}
                  max={100}
                  step={1}
                  defaultValue={62}
                  size={44}
                  color="#9a6f24"
                  labelClassName="text-[#4a3b27]"
                  valueClassName="text-[#7c5616] font-bold"
                  formatValue={(v) => `${Math.round(v)}%`}
                  onChange={(v) =>
                    updateSettings(
                      { feltSoftness: Math.round(v) },
                      { fx: { ...track.fx, filterCutoff: computeFeltDampingCutoff(v) } }
                    )
                  }
                />
                <span className="text-[9px] font-mono text-[#6a573e] mt-1 tabular-nums">
                  LPF {(feltCutoffHz / 1000).toFixed(2)}kHz
                </span>
              </div>

              {/* Release Noise & Flutter Rate Sliders */}
              <div className="col-span-8 flex flex-col gap-3 rounded border border-[#cbb68e] bg-[#f8f2e4] p-3">
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[10px] font-mono text-[#3d3020]">
                    <span className="font-semibold">Mechanical Key Release Noise</span>
                    <span
                      data-testid="release-noise-readout"
                      className="font-bold text-[#7c5616] tabular-nums"
                    >
                      {releaseNoiseVol}%
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Mechanical Key Release Noise"
                    data-testid="release-noise-slider"
                    min={0}
                    max={100}
                    step={1}
                    value={releaseNoiseVol}
                    onChange={(e) =>
                      updateSettings({ releaseNoiseVol: Number(e.target.value) })
                    }
                    className="w-full h-1.5 bg-[#d9cbb0] rounded appearance-none cursor-pointer accent-[#9a6f24]"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[10px] font-mono text-[#3d3020]">
                    <span className="font-semibold">Detune Flutter Rate</span>
                    <span
                      data-testid="flutter-rate-readout"
                      className="font-bold text-[#7c5616] tabular-nums"
                    >
                      {flutterRate.toFixed(1)} Hz
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Detune Flutter Rate"
                    data-testid="flutter-rate-slider"
                    min={0.1}
                    max={8.0}
                    step={0.1}
                    value={flutterRate}
                    onChange={(e) =>
                      updateSettings({ flutterRate: Number(e.target.value) })
                    }
                    className="w-full h-1.5 bg-[#d9cbb0] rounded appearance-none cursor-pointer accent-[#9a6f24]"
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
  // 3. ELECTRIC PIANO (RHODES / WURLITZER)
  // ============================================================================
  if (instrumentId === 'electric_piano') {
    const epVoicing = settings.epVoicing || 'Tine';
    const tremoloEnabled = settings.tremoloEnabled ?? true;
    const tineBellBoost = settings.tineBellBoost ?? 48;
    const barkDrive = settings.barkDrive ?? 24;
    const tremoloDivision: TremoloRateDivision = settings.tremoloRateDivision || '1/8';
    const tremoloDepth = settings.tremoloDepth ?? 62;
    const tremoloHz = computeTremoloRateHz(bpm, tremoloDivision);
    const livePan = computeTremoloPanAtTime(tremoloPhaseSec, tremoloHz, tremoloDepth, tremoloEnabled);

    const waveW = 260;
    const waveH = 72;
    const buildLfoPath = (phaseOffset: number) => {
      const pts: string[] = [];
      for (let i = 0; i <= 48; i++) {
        const t = i / 48;
        const x = (t * waveW).toFixed(1);
        const amp = tremoloEnabled ? (tremoloDepth / 100) * 24 : 2;
        const y =
          waveH / 2 -
          Math.sin((t * 2 + tremoloPhaseSec * tremoloHz) * Math.PI * 2 + phaseOffset) * amp;
        pts.push(`${x},${y.toFixed(1)}`);
      }
      return pts.join(' ');
    };

    const divIdx = Math.max(0, TREMOLO_DIVISIONS.indexOf(tremoloDivision));

    return (
      <div
        data-testid="faceplate-electric_piano"
        className="flex-1 flex flex-col min-h-0 overflow-y-auto liquid-glass-surface select-none"
      >
        {renderFaceplateToolbar('#94a3b8', `${epVoicing} Classic · ${tremoloDivision} (${tremoloHz} Hz)`)}

        <div className="flex-1 p-3 flex items-stretch justify-center min-h-0">
          {/* Silver Metallic Faceplate with Dark Silk-Screen & Black Rocker Switches */}
          <div className="w-full max-w-5xl rounded border border-[#e2e8f0]/40 bg-gradient-to-b from-[#d8dde4] via-[#c2cad4] to-[#aeb8c4] text-[#171c22] shadow-xl p-3.5 grid grid-cols-12 gap-4 items-center min-h-[210px]">
            {/* Left 5 Cols: Rocker Switches + Real-Time Tremolo LFO Scope */}
            <div className="col-span-12 md:col-span-5 flex flex-col gap-2.5">
              {/* Vintage Black Rocker Switches */}
              <div className="flex items-center justify-between gap-2 bg-[#b2bbc6] border border-[#8e98a6] rounded p-2">
                <div className="flex items-center gap-2">
                  <span className="text-[9.5px] font-mono font-bold uppercase tracking-wide text-[#1f262e]">
                    Voicing
                  </span>
                  <div className="flex rounded bg-[#14171a] p-0.5 border border-[#090b0d]">
                    {(['Tine', 'Reed'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        data-testid={`ep-voicing-${mode.toLowerCase()}`}
                        onClick={() => updateSettings({ epVoicing: mode })}
                        className={`px-2 py-0.5 rounded-xs text-[9.5px] font-mono font-bold transition-colors whitespace-nowrap cursor-pointer ${
                          epVoicing === mode
                            ? 'bg-[#2c333b] text-white shadow-inner border-t border-white/25'
                            : 'text-[#73808e] hover:text-[#c7d0da]'
                        }`}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  data-testid="ep-tremolo-rocker"
                  onClick={() => updateSettings({ tremoloEnabled: !tremoloEnabled })}
                  className={`px-2.5 py-1 rounded-xs font-mono text-[9.5px] font-bold border transition-colors whitespace-nowrap cursor-pointer ${
                    tremoloEnabled
                      ? 'bg-[#12161a] text-[#57d99f] border-[#0a0c0e] shadow-[inset_0_2px_4px_rgba(0,0,0,0.8)]'
                      : 'bg-[#2a3138] text-[#9aa5b1] border-[#111519]'
                  }`}
                >
                  Tremolo {tremoloEnabled ? 'ON' : 'OFF'}
                </button>
              </div>

              {/* Animated Stereo Tremolo LFO Wave Scope */}
              <div className="rounded border border-[#47525e] bg-[#0f1419] p-2 text-[#cbd5e1]">
                <div className="flex items-center justify-between text-[9.5px] font-mono mb-1">
                  <span className="text-[#94a3b8] font-semibold">Stereo Panning LFO</span>
                  <span className="text-[#57d99f] tabular-nums">
                    L {(Math.max(0, 0.5 - livePan * 0.5) * 100).toFixed(0)}% / R{' '}
                    {(Math.max(0, 0.5 + livePan * 0.5) * 100).toFixed(0)}%
                  </span>
                </div>
                <svg
                  data-testid="tremolo-lfo-wave"
                  viewBox={`0 0 ${waveW} ${waveH}`}
                  className="w-full h-16 block"
                >
                  <line x1={0} y1={waveH / 2} x2={waveW} y2={waveH / 2} stroke="#1e293b" />
                  <polyline
                    fill="none"
                    stroke="#38bdf8"
                    strokeWidth="1.6"
                    strokeOpacity="0.85"
                    points={buildLfoPath(Math.PI)}
                  />
                  <polyline
                    fill="none"
                    stroke="#57d99f"
                    strokeWidth="1.8"
                    points={buildLfoPath(0)}
                  />
                </svg>
                {/* Live Panning Dot Track */}
                <div className="mt-1 flex items-center gap-2 text-[8.5px] font-mono text-[#7c8a99]">
                  <span>L</span>
                  <div className="flex-1 h-1.5 rounded-full bg-[#1a222b] relative">
                    <div
                      className="w-2.5 h-2.5 rounded-full bg-[#57d99f] -top-0.5 absolute shadow-[0_0_6px_#57d99f]"
                      style={{ left: `calc(${((livePan + 1) / 2) * 100}% - 5px)` }}
                    />
                  </div>
                  <span>R</span>
                </div>
              </div>
            </div>

            {/* Right 7 Cols: 4 Precision Hardware Knobs */}
            <div className="col-span-12 md:col-span-7 grid grid-cols-4 gap-2.5 bg-[#bcc4ce]/80 border border-[#8e99a8] rounded p-3">
              <RotaryKnob
                label="Tine Bell"
                value={tineBellBoost}
                min={0}
                max={100}
                step={1}
                defaultValue={48}
                size={42}
                color="#0f766e"
                labelClassName="text-[#1e293b]"
                valueClassName="text-[#0f172a] font-bold"
                formatValue={(v) => `+${Math.round(v)}%`}
                onChange={(v) => updateSettings({ tineBellBoost: Math.round(v) })}
              />
              <RotaryKnob
                label="Bark Drive"
                value={barkDrive}
                min={0}
                max={100}
                step={1}
                defaultValue={24}
                size={42}
                color="#b45309"
                labelClassName="text-[#1e293b]"
                valueClassName="text-[#0f172a] font-bold"
                formatValue={(v) => `${Math.round(v)}%`}
                onChange={(v) =>
                  updateSettings(
                    { barkDrive: Math.round(v) },
                    { fx: { ...track.fx, drive: Math.round(v) / 100 } }
                  )
                }
              />
              <RotaryKnob
                label="BPM Rate"
                value={divIdx}
                min={0}
                max={TREMOLO_DIVISIONS.length - 1}
                step={1}
                defaultValue={3}
                size={42}
                color="#1d4ed8"
                labelClassName="text-[#1e293b]"
                valueClassName="text-[#0f172a] font-bold"
                formatValue={(v) => TREMOLO_DIVISIONS[Math.round(v)] || '1/8'}
                onChange={(v) => {
                  const div = TREMOLO_DIVISIONS[Math.round(v)] || '1/8';
                  updateSettings({ tremoloRateDivision: div });
                }}
              />
              <RotaryKnob
                label="Depth"
                value={tremoloDepth}
                min={0}
                max={100}
                step={1}
                defaultValue={62}
                size={42}
                color="#047857"
                labelClassName="text-[#1e293b]"
                valueClassName="text-[#0f172a] font-bold"
                formatValue={(v) => `${Math.round(v)}%`}
                onChange={(v) => updateSettings({ tremoloDepth: Math.round(v) })}
              />
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // 4. HARPSICHORD / CLAVINET
  // ============================================================================
  if (instrumentId === 'harpsichord_clav') {
    const pickup: PickupPosition = settings.pickupSelector || 'B';
    const decayMs = settings.releaseDampenerDecayMs ?? 220;
    const clavMode = settings.clavMode || 'Clavinet';
    const profile = computeClavinetFilterProfile(pickup, decayMs);
    const pulseAge = Math.max(0, (Date.now() - notePulseTimestamp) / 1000);
    const impulseStrength = pulseAge < 0.8 ? Math.max(0.75, 1.15 - pulseAge * 0.4) : 0.92;
    const points = samplePluckTransientPoints(pickup, decayMs, impulseStrength, 48);

    const gW = 280;
    const gH = 112;
    const midY = gH * 0.58;
    const polyPts = points
      .map((val, i) => {
        const x = (i / (points.length - 1)) * gW;
        const y = midY - val * (gH * 0.46);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

    return (
      <div
        data-testid="faceplate-harpsichord_clav"
        className="flex-1 flex flex-col min-h-0 overflow-y-auto liquid-glass-surface select-none"
      >
        {renderFaceplateToolbar('#d4af37', `${clavMode} · Pickup ${pickup} (${(profile.cutoffHz / 1000).toFixed(1)} kHz)`)}

        <div className="flex-1 p-3 flex items-stretch justify-center min-h-0">
          {/* Stark Black-and-Gold Baroque Wood-Trim Glass Chassis */}
          <div className="w-full max-w-5xl rounded border border-[#b59438]/55 liquid-glass-card shadow-xl flex overflow-hidden min-h-[210px]">
            <div className="w-3 bg-gradient-to-b from-[#4c2e16] via-[#2e1a0c] to-[#1f1208] border-r border-[#d4af37]/30 shrink-0" />

            <div className="flex-1 p-3.5 grid grid-cols-12 gap-4 items-center">
              {/* Left 6 Cols: Pluck Transient Spike Graphical Display */}
              <div className="col-span-12 md:col-span-6 flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-[10px] font-mono">
                  <span className="text-[#e6cf8b] font-semibold">Pluck Transient Spike</span>
                  <span className="text-[#b59c54] tabular-nums">
                    {(profile.cutoffHz / 1000).toFixed(1)} kHz · {decayMs} ms
                  </span>
                </div>
                <div className="rounded-[7px] border border-white/[0.09] bg-black/30 backdrop-blur-md p-2">
                  <svg
                    data-testid="pluck-transient-graph"
                    viewBox={`0 0 ${gW} ${gH}`}
                    className="w-full h-28 block"
                  >
                    <line x1={0} y1={midY} x2={gW} y2={midY} stroke="#2a2314" />
                    <line
                      x1={gW * 0.04}
                      y1={6}
                      x2={gW * 0.04}
                      y2={gH - 6}
                      stroke="#d4af37"
                      strokeOpacity="0.35"
                      strokeDasharray="2 2"
                    />
                    <polyline
                      fill="none"
                      stroke="#ecc95d"
                      strokeWidth="2.1"
                      strokeLinejoin="round"
                      points={polyPts}
                    />
                  </svg>
                </div>
              </div>

              {/* Right 6 Cols: Pickup Selector (A/B/C) & Release Dampener Decay Slider */}
              <div className="col-span-12 md:col-span-6 flex flex-col gap-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono text-[#a3946c]">Voicing Style</span>
                  <div className="flex gap-1 bg-black/30 backdrop-blur-md p-0.5 rounded-[6px] border border-white/[0.09] text-[10px] font-mono">
                    {(['Harpsichord', 'Clavinet'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => updateSettings({ clavMode: m })}
                        className={`px-2 py-0.5 rounded transition-colors cursor-pointer whitespace-nowrap ${
                          clavMode === m
                            ? 'bg-[#d4af37] text-[#11100d] font-bold'
                            : 'text-[#8e8260] hover:text-[#edd68d]'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Pickup Selector A / B / C */}
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-[10px] font-mono">
                    <span className="text-[#a3946c]">Pickup Selector (Tone Filter)</span>
                    <span className="text-[#ecc95d] font-bold">
                      {pickup === 'A' ? 'A · Warm Neck' : pickup === 'B' ? 'B · Balanced' : 'C · Bright Bridge'}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 bg-black/30 backdrop-blur-md p-1 rounded-[7px] border border-white/[0.09] font-mono text-xs">
                    {(['A', 'B', 'C'] as PickupPosition[]).map((pos) => (
                      <button
                        key={pos}
                        type="button"
                        data-testid={`pickup-selector-${pos.toLowerCase()}`}
                        onClick={() => {
                          const nextProfile = computeClavinetFilterProfile(pos, decayMs);
                          updateSettings(
                            { pickupSelector: pos },
                            { fx: { ...track.fx, filterCutoff: nextProfile.cutoffHz } }
                          );
                        }}
                        className={`py-1.5 rounded font-bold transition-colors cursor-pointer ${
                          pickup === pos
                            ? 'bg-[#d4af37] text-[#11100d]'
                            : 'text-[#8e8260] hover:text-[#edd68d] hover:bg-[#1b1811]'
                        }`}
                      >
                        {pos}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Release Dampener Decay Slider */}
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between text-[10px] font-mono">
                    <span className="text-[#a3946c]">Release Dampener Decay</span>
                    <span
                      data-testid="dampener-decay-readout"
                      className="text-[#ecc95d] font-bold tabular-nums"
                    >
                      {decayMs} ms
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Release Dampener Decay"
                    data-testid="dampener-decay-slider"
                    min={10}
                    max={900}
                    step={5}
                    value={decayMs}
                    onChange={(e) => {
                      const ms = Number(e.target.value);
                      updateSettings(
                        { releaseDampenerDecayMs: ms },
                        { release: Number((ms / 1000).toFixed(3)) }
                      );
                    }}
                    className="w-full h-1.5 bg-[#292315] rounded appearance-none cursor-pointer accent-[#d4af37]"
                  />
                </div>
              </div>
            </div>

            <div className="w-3 bg-gradient-to-b from-[#4c2e16] via-[#2e1a0c] to-[#1f1208] border-l border-[#d4af37]/30 shrink-0" />
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // 5. PIPE & DRAWBAR ORGAN (Hammond B3 9 Drawbars + Leslie Rotary Speaker)
  // ============================================================================
  if (instrumentId === 'pipe_organ') {
  const drawbars = normalizeOrganDrawbars(settings.drawbars);
  const leslieSpeed: LeslieSpeed = settings.leslieSpeed || 'Slow';
  const percussion3rd = settings.percussion3rd ?? true;
  const overdriveGain = settings.overdriveGain ?? 28;
  const registrationString = `${drawbars.slice(0, 2).join('')} ${drawbars.slice(2, 6).join('')} ${drawbars.slice(6, 9).join('')}`;

  const updateSingleDrawbar = (idx: number, rawStep: number) => {
    const snapped = snapDrawbarStep(rawStep);
    const next = [...drawbars];
    if (next[idx] === snapped) return;
    next[idx] = snapped;
    updateSettings({ drawbars: next });
  };

  const handleDrawbarPointer = (idx: number, e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    // Top = step 0 (pushed in), Bottom = step 8 (pulled all the way out, authentic B3 drawbar physics)
    const frac = Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height)));
    updateSingleDrawbar(idx, frac * 8);
  };

  return (
    <div
      data-testid="faceplate-pipe_organ"
      className="flex-1 flex flex-col min-h-0 overflow-y-auto liquid-glass-surface select-none"
    >
      {renderFaceplateToolbar('#d97706', `Hammond Registration ${registrationString} · Leslie ${leslieSpeed}`)}

      <div className="flex-1 p-3 flex items-stretch justify-center min-h-0">
        {/* Oiled Walnut Hammond Glass Console + Drawbar Bank */}
        <div className="w-full max-w-5xl rounded border border-[#7c5333]/55 liquid-glass-card shadow-xl flex overflow-hidden min-h-[220px]">
          <div className="w-3 bg-gradient-to-b from-[#5a3a22] via-[#3c2515] to-[#28180d] border-r border-[#7c5333]/40 shrink-0" />

          <div className="flex-1 p-3 grid grid-cols-12 gap-3.5 items-center">
            {/* Left 8 Cols: 9 Magnetic Vertical Harmonic Drawbars (0 to 8) */}
            <div className="col-span-12 lg:col-span-8 flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[10px] font-mono">
                <span className="text-[#e7d4b8] font-semibold">
                  9-Harmonic Drawbars (Magnetic Steps 0–8)
                </span>
                <span
                  data-testid="organ-registration-readout"
                  className="text-[#fbbf24] font-bold tabular-nums tracking-wider"
                >
                  {registrationString}
                </span>
              </div>

              <div className="grid grid-cols-9 gap-1.5 rounded-[7px] border border-white/[0.09] bg-black/30 backdrop-blur-md p-2">
                {DRAWBAR_FOOTAGES.map((bar, idx) => {
                  const val = drawbars[idx] ?? 0;
                  const fillPct = (val / 8) * 100;
                  const knobColors =
                    bar.colorScheme === 'brown'
                      ? 'bg-gradient-to-b from-[#7c4e2d] to-[#56331b] text-[#f7e7cf] border-[#9d6740]'
                      : bar.colorScheme === 'white'
                      ? 'bg-gradient-to-b from-[#f3efe4] to-[#d6ceb9] text-[#1f1913] border-[#ffffff]'
                      : 'bg-gradient-to-b from-[#2f2d2b] to-[#171615] text-[#f3efe4] border-[#4e4944]';

                  return (
                    <div key={bar.label} className="flex flex-col items-center gap-1">
                      <span className="text-[9px] font-mono font-bold text-[#c7b59b] whitespace-nowrap">
                        {bar.label}
                      </span>

                      {/* Vertical Drawbar Track (0 at top -> 8 at bottom) */}
                      <div
                        role="slider"
                        tabIndex={0}
                        aria-label={`Drawbar ${bar.label}`}
                        aria-valuemin={0}
                        aria-valuemax={8}
                        aria-valuenow={val}
                        data-testid={`organ-drawbar-${idx}`}
                        data-step={val}
                        onPointerDown={(e) => {
                          e.currentTarget.setPointerCapture(e.pointerId);
                          handleDrawbarPointer(idx, e);
                        }}
                        onPointerMove={(e) => {
                          if (e.buttons === 1) handleDrawbarPointer(idx, e);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
                            e.preventDefault();
                            updateSingleDrawbar(idx, val + 1);
                          } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
                            e.preventDefault();
                            updateSingleDrawbar(idx, val - 1);
                          }
                        }}
                        className="relative w-7 h-28 rounded-xs bg-[#090807] border border-[#2d2621] cursor-ns-resize touch-none overflow-hidden"
                        title={`${bar.label} (${bar.harmonicName}) — Click or drag vertically to snap step 0–8`}
                      >
                        {/* Discrete 0..8 Horizontal Detent Lines */}
                        {[1, 2, 3, 4, 5, 6, 7].map((tick) => (
                          <div
                            key={tick}
                            className="absolute inset-x-1 h-px bg-[#2b241f] pointer-events-none"
                            style={{ top: `${(tick / 8) * 100}%` }}
                          />
                        ))}

                        {/* Sliding Drawbar Shaft */}
                        <div
                          className="w-2.5 mx-auto bg-gradient-to-r from-[#87827b] via-[#bdb7ae] to-[#747069] border-x border-[#494642] pointer-events-none transition-[height] duration-75"
                          style={{ height: `${Math.max(12, fillPct)}%` }}
                        />

                        {/* Authentic Colored Drawbar Cap Handle */}
                        <div
                          className={`absolute inset-x-0.5 h-4 rounded-xs border shadow flex items-center justify-center text-[9px] font-mono font-black pointer-events-none transition-[top] duration-75 ${knobColors}`}
                          style={{ top: `calc(${fillPct}% - ${fillPct > 85 ? 16 : fillPct * 0.14}px)` }}
                        >
                          {val}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Right 4 Cols: Leslie Rotary Speaker (Slow/Fast smooth ramp) + Percussion 3rd + Overdrive */}
            <div className="col-span-12 lg:col-span-4 flex flex-col gap-2.5">
              {/* Leslie Rotary Speaker Module */}
              <div className="rounded border border-white/[0.1] liquid-glass-card p-2.5 flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5">
                  {/* Animated Spinning Horn Graphic */}
                  <div className="w-11 h-11 rounded-full bg-[#0a0908] border border-[#4a3c30] relative flex items-center justify-center shrink-0">
                    <div
                      data-testid="leslie-rotor-spinner"
                      className="w-8 h-2 rounded-full bg-gradient-to-r from-[#b45309] via-[#fbbf24] to-[#b45309] will-change-transform"
                      style={{ transform: `rotate(${leslieAngleDeg}deg)` }}
                    />
                    <div className="w-2.5 h-2.5 rounded-full bg-[#1b1714] border border-[#fbbf24] absolute" />
                  </div>

                  <div className="flex flex-col">
                    <span className="text-[10px] font-mono font-bold text-[#e7d4b8]">
                      Leslie Rotor
                    </span>
                    <span
                      data-testid="leslie-rpm-readout"
                      className="text-[10px] font-mono text-[#fbbf24] tabular-nums"
                    >
                      {Math.round(leslieRpm)} RPM
                    </span>
                  </div>
                </div>

                {/* Slow / Fast Toggle */}
                <div className="flex flex-col gap-1 bg-[#0a0908] p-0.5 rounded border border-[#322921] text-[9.5px] font-mono">
                  {(['Slow', 'Fast'] as LeslieSpeed[]).map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      data-testid={`leslie-speed-${spd.toLowerCase()}`}
                      onClick={() => updateSettings({ leslieSpeed: spd })}
                      className={`px-2.5 py-0.5 rounded-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                        leslieSpeed === spd
                          ? 'bg-[#d97706] text-[#17120c]'
                          : 'text-[#8e8274] hover:text-white'
                      }`}
                    >
                      {spd}
                    </button>
                  ))}
                </div>
              </div>

              {/* Percussion 3rd Harmonic + Overdrive Knob */}
              <div className="grid grid-cols-2 gap-2.5 rounded border border-white/[0.1] liquid-glass-card p-2.5 items-center">
                <div className="flex flex-col gap-1.5 items-center">
                  <span className="text-[9.5px] font-mono text-[#c7b59b] text-center">
                    Percussion 3rd
                  </span>
                  <button
                    type="button"
                    data-testid="organ-percussion-switch"
                    onClick={() => updateSettings({ percussion3rd: !percussion3rd })}
                    className={`w-full py-1.5 rounded font-mono text-[10px] font-bold border transition-colors cursor-pointer ${
                      percussion3rd
                        ? 'bg-[#f59e0b] text-[#17120c] border-[#fcd34d]'
                        : 'bg-[#1e1a17] text-[#8d8173] border-[#352d26]'
                    }`}
                  >
                    {percussion3rd ? '3RD ON' : 'OFF'}
                  </button>
                </div>

                <div className="flex justify-center">
                  <RotaryKnob
                    label="Overdrive"
                    value={overdriveGain}
                    min={0}
                    max={100}
                    step={1}
                    defaultValue={28}
                    size={38}
                    color="#f59e0b"
                    labelClassName="text-[#c7b59b]"
                    valueClassName="text-[#fbbf24] font-bold"
                    formatValue={(v) => `${Math.round(v)}%`}
                    onChange={(v) =>
                      updateSettings(
                        { overdriveGain: Math.round(v) },
                        { fx: { ...track.fx, drive: Math.round(v) / 100 } }
                      )
                    }
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="w-3 bg-gradient-to-b from-[#5a3a22] via-[#3c2515] to-[#28180d] border-l border-[#7c5333]/40 shrink-0" />
        </div>
      </div>
    </div>
  );
  }

  return null;
};
