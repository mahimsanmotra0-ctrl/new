import React, { useEffect, useState } from 'react';
import { Music, RotateCcw, Sparkles } from 'lucide-react';
import {
  GuitarPickupMode,
  KeyInstrumentSettings,
  SoloStringVoice,
  Track,
  WorldPluckVoice,
} from '../types/daw';
import { RotaryKnob } from './RotaryKnob';
import {
  OrchestraInstrumentId,
  computeAcousticSoundholePulse,
  computeAmpToneStackCurve,
  computeBowingExpressionWave,
  computeBrassPressureMeters,
  computeSoloVibratoWave,
  computeWorldStringNodes,
  createDefaultOrchestraInstrumentSettings,
} from '../utils/orchestraInstruments';
import { getKeyInstrumentCatalogItem } from '../utils/keyInstruments';

export interface OrchestraNotePing {
  pitch: number;
  velocity: number;
  timestamp: number;
}

interface OrchestraInstrumentFaceplateProps {
  track: Track;
  onUpdateTrack: (trackId: string, updates: Partial<Track>) => void;
  onOpenPianoRoll: () => void;
  lastNoteEvent?: OrchestraNotePing | null;
}

export const OrchestraInstrumentFaceplate: React.FC<OrchestraInstrumentFaceplateProps> = ({
  track,
  onUpdateTrack,
  onOpenPianoRoll,
  lastNoteEvent,
}) => {
  const instrumentId = (track.keyInstrumentId || 'acoustic_steel_guitar') as OrchestraInstrumentId;
  const catalog = getKeyInstrumentCatalogItem(instrumentId);
  const defaults = createDefaultOrchestraInstrumentSettings(instrumentId);
  const settings: KeyInstrumentSettings = {
    ...defaults,
    ...(track.instrumentSettings || {}),
  };

  const [animTimeSec, setAnimTimeSec] = useState<number>(0);
  const [pulseTimestampMs, setPulseTimestampMs] = useState<number>(() => Date.now());
  const [isPulsing, setIsPulsing] = useState<boolean>(false);

  useEffect(() => {
    if (lastNoteEvent && lastNoteEvent.timestamp > 0) {
      setPulseTimestampMs(Date.now());
    }
  }, [lastNoteEvent]);

  useEffect(() => {
    const startMs = performance.now();
    const timerId = window.setInterval(() => {
      setAnimTimeSec((performance.now() - startMs) / 1000);
    }, 48);
    return () => window.clearInterval(timerId);
  }, [instrumentId]);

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

  const triggerVisualPulse = () => {
    setPulseTimestampMs(Date.now());
    setIsPulsing(true);
    window.setTimeout(() => setIsPulsing(false), 260);
  };

  const handleResetDefaults = () => {
    const fresh = createDefaultOrchestraInstrumentSettings(instrumentId);
    onUpdateTrack(track.id, {
      instrumentSettings: fresh,
      fx: {
        ...track.fx,
        filterCutoff: catalog?.filterCutoff ?? 9000,
      },
      attack: catalog?.attack ?? track.attack,
      release: catalog?.release ?? track.release,
    });
  };

  const elapsedSincePulseSec = Math.max(0, (Date.now() - pulseTimestampMs) / 1000);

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
          onClick={triggerVisualPulse}
          className={`flex items-center gap-1 px-2.5 py-1 rounded-[6px] border font-mono text-[10px] whitespace-nowrap shrink-0 transition-colors cursor-pointer liquid-glass-interactive ${
            isPulsing
              ? 'bg-[#2a3a31] border-[#57d99f] text-[#57d99f]'
              : 'bg-white/[0.05] hover:bg-white/[0.11] text-[#e6ece9] border-white/[0.1]'
          }`}
          title="Pulse instrument visual response (UI Preview only — no audio)"
        >
          <Sparkles className="w-3 h-3 text-[#57d99f]" />
          <span>Pulse Visual</span>
        </button>

        <button
          type="button"
          onClick={handleResetDefaults}
          className="flex items-center gap-1 px-2 py-1 rounded-[6px] bg-white/[0.04] hover:bg-white/[0.09] text-[#9ab0a4] hover:text-white border border-white/[0.09] font-mono text-[10px] whitespace-nowrap shrink-0 transition-colors cursor-pointer liquid-glass-interactive"
          title="Reset parameters to factory defaults"
        >
          <RotateCcw className="w-3 h-3" />
          <span>Reset</span>
        </button>

        <button
          type="button"
          onClick={onOpenPianoRoll}
          className="flex items-center gap-1 px-2.5 py-1 rounded-[6px] bg-white/[0.06] hover:bg-[#57d99f] hover:text-stone-950 text-[#57d99f] border border-white/[0.1] font-bold text-[10px] whitespace-nowrap shrink-0 transition-colors cursor-pointer liquid-glass-interactive"
          title="Open Piano Roll step sequencer"
        >
          <Music className="w-3 h-3" />
          <span>Piano Roll</span>
        </button>
      </div>
    </div>
  );

  // ============================================================================
  // 1. ACOUSTIC STEEL GUITAR
  // ============================================================================
  if (instrumentId === 'acoustic_steel_guitar') {
    const bodyResonance = settings.bodyResonancePct ?? 68;
    const pickAttack = settings.pickAttackBrightness ?? 62;
    const stringSqueak = settings.stringSqueakVol ?? 24;
    const releaseDamping = settings.releaseDampingPct ?? 45;

    const pulse = computeAcousticSoundholePulse({
      bodyResonancePct: bodyResonance,
      pickAttackBrightness: pickAttack,
      releaseDampingPct: releaseDamping,
      elapsedSec: elapsedSincePulseSec,
    });

    return (
      <div
        data-testid="orchestra-faceplate-acoustic_steel_guitar"
        className="flex-1 flex flex-col liquid-glass-surface overflow-hidden min-h-0"
      >
        {renderFaceplateToolbar('#d97706', 'Spruce Top · Piezo & Body IR')}

        <div className="flex-1 flex flex-col sm:flex-row items-center justify-center gap-5 px-5 py-3 overflow-auto bg-[radial-gradient(circle_at_28%_45%,rgba(120,74,30,0.22)_0%,transparent_72%)]">
          {/* Wooden Soundhole Graphic with Amplitude Pulse */}
          <div className="relative w-52 h-44 shrink-0 rounded-lg border border-[#5b3d22] bg-[#2a1c10] shadow-xl flex items-center justify-center overflow-hidden">
            <svg viewBox="0 0 220 180" className="w-full h-full">
              <defs>
                <radialGradient id="spruceWood" cx="50%" cy="50%" r="70%">
                  <stop offset="0%" stopColor="#9c6a38" />
                  <stop offset="60%" stopColor="#6c431f" />
                  <stop offset="100%" stopColor="#3c220e" />
                </radialGradient>
                <radialGradient id="soundholeVoid" cx="50%" cy="50%" r="55%">
                  <stop offset="0%" stopColor="#090604" />
                  <stop offset="78%" stopColor="#140d07" />
                  <stop offset="100%" stopColor="#26170b" />
                </radialGradient>
              </defs>
              {/* Wood grain top */}
              <rect x="0" y="0" width="220" height="180" fill="url(#spruceWood)" />
              {/* Subtle vertical wood grain lines */}
              {[18, 34, 52, 74, 96, 124, 146, 168, 188, 204].map((gx) => (
                <line
                  key={gx}
                  x1={gx}
                  y1={0}
                  x2={gx}
                  y2={180}
                  stroke="#3b200c"
                  strokeWidth="0.7"
                  strokeOpacity="0.28"
                />
              ))}

              {/* Amplitude Resonance Glow Ring */}
              <circle
                cx="110"
                cy="90"
                r={56 * pulse.ringScale}
                fill="none"
                stroke="#f59e0b"
                strokeWidth="2.5"
                strokeOpacity={pulse.glowOpacity}
              />

              {/* Traditional Inlaid Rosette Rings */}
              <circle cx="110" cy="90" r="56" fill="none" stroke="#e9c88e" strokeWidth="1.5" strokeOpacity="0.75" />
              <circle cx="110" cy="90" r="51" fill="none" stroke="#301809" strokeWidth="3.5" />
              <circle cx="110" cy="90" r="48" fill="none" stroke="#f2d59e" strokeWidth="1" strokeDasharray="3 2" strokeOpacity="0.85" />

              {/* Dark Soundhole Void */}
              <circle cx="110" cy="90" r="44" fill="url(#soundholeVoid)" stroke="#1b0e05" strokeWidth="2" />

              {/* Internal spruce label badge inside soundhole */}
              <rect x="86" y="79" width="48" height="22" rx="2" fill="#d4b587" fillOpacity="0.18" stroke="#c89e64" strokeOpacity="0.35" strokeWidth="0.6" />
              <text x="110" y="93" textAnchor="middle" fill="#e5caa0" fontSize="6.5" fontFamily="monospace" opacity="0.65">
                STEEL IR
              </text>

              {/* 6 Steel Strings vibrating horizontally across soundhole */}
              {pulse.stringVibrations.map((vib, idx) => {
                const yBase = 68 + idx * 8.8;
                const thickness = 1.65 - idx * 0.16;
                const ctrlY = yBase + vib * 4.5;
                return (
                  <path
                    key={idx}
                    d={`M 0 ${yBase} Q 110 ${ctrlY.toFixed(2)} 220 ${yBase}`}
                    fill="none"
                    stroke={idx < 4 ? '#d9a45b' : '#e5e7eb'}
                    strokeWidth={thickness}
                    strokeOpacity="0.9"
                  />
                );
              })}
            </svg>
            <div className="absolute bottom-1.5 right-2 text-[8.5px] font-mono text-amber-200/80 bg-black/50 px-1.5 py-0.5 rounded">
              IR {bodyResonance}%
            </div>
          </div>

          {/* 4 Acoustic Guitar Controls */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 items-center liquid-glass-card border-[#3d2d1d]/70 rounded-lg px-5 py-3.5">
            <RotaryKnob
              label="BODY IR"
              value={bodyResonance}
              min={0}
              max={100}
              step={1}
              defaultValue={68}
              size={44}
              color="#f59e0b"
              formatValue={(v) => `${Math.round(v)}%`}
              onChange={(v) => updateSettings({ bodyResonancePct: v })}
            />
            <RotaryKnob
              label="PICK ATK"
              value={pickAttack}
              min={0}
              max={100}
              step={1}
              defaultValue={62}
              size={44}
              color="#fbbf24"
              formatValue={(v) => `${Math.round(v)}%`}
              onChange={(v) => updateSettings({ pickAttackBrightness: v })}
            />
            <RotaryKnob
              label="SQUEAK"
              value={stringSqueak}
              min={0}
              max={100}
              step={1}
              defaultValue={24}
              size={44}
              color="#d97706"
              formatValue={(v) => `${Math.round(v)}%`}
              onChange={(v) => updateSettings({ stringSqueakVol: v })}
            />
            <RotaryKnob
              label="DAMPING"
              value={releaseDamping}
              min={0}
              max={100}
              step={1}
              defaultValue={45}
              size={44}
              color="#b45309"
              formatValue={(v) => `${Math.round(v)}%`}
              onChange={(v) => updateSettings({ releaseDampingPct: v })}
            />
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // 2. CLEAN ELECTRIC GUITAR (Fender-style Cream Grill Amp Head)
  // ============================================================================
  if (instrumentId === 'clean_electric_guitar') {
    const pickup: GuitarPickupMode = settings.ampPickup || 'Neck';
    const springReverb = settings.springReverbMix ?? 38;
    const ampBass = settings.ampBass ?? 5.5;
    const ampMid = settings.ampMid ?? 6.2;
    const ampTreble = settings.ampTreble ?? 6.8;

    const toneCurve = computeAmpToneStackCurve({
      pickup,
      bass: ampBass,
      mid: ampMid,
      treble: ampTreble,
    });
    const curvePath = toneCurve
      .map((pt, i) => {
        const x = 8 + pt.xNorm * 164;
        const y = 32 - (pt.gainDb / 12) * 22;
        return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');

    return (
      <div
        data-testid="orchestra-faceplate-clean_electric_guitar"
        className="flex-1 flex flex-col liquid-glass-surface overflow-hidden min-h-0"
      >
        {renderFaceplateToolbar('#f5deb3', 'Twin Cream Amp · Spring Reverb & Tone Stack')}

        <div className="flex-1 flex items-center justify-center p-3 overflow-auto bg-transparent">
          {/* Fender-style Cream Grill Cloth Amp Head */}
          <div
            className="w-full max-w-3xl rounded-lg border-4 border-[#c9a86a] shadow-2xl overflow-hidden flex flex-col"
            style={{
              backgroundColor: '#eee3c8',
              backgroundImage:
                'repeating-linear-gradient(45deg, rgba(168,142,96,0.16) 0px, rgba(168,142,96,0.16) 2px, transparent 2px, transparent 6px), repeating-linear-gradient(-45deg, rgba(130,104,64,0.14) 0px, rgba(130,104,64,0.14) 2px, transparent 2px, transparent 6px)',
            }}
          >
            {/* Top Cream Grill Banner with Jewel Lamp & Tone Response */}
            <div className="px-4 py-2.5 flex items-center justify-between gap-4 border-b-2 border-[#b79458]/60">
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-4 h-4 rounded-full border-2 border-[#78350f] shadow-md transition-all ${
                    isPulsing
                      ? 'bg-red-400 shadow-[0_0_14px_#ef4444]'
                      : 'bg-red-600 shadow-[0_0_8px_#dc2626]'
                  }`}
                  title="Tube Pilot Jewel Light"
                />
                <div>
                  <div className="text-xs font-extrabold tracking-widest uppercase text-[#3b2a14]">
                    TWIN CREAM 65 REVERB
                  </div>
                  <div className="text-[9px] font-mono text-[#6b5332]">
                    SINGLE-COIL CLEAN CHANNEL
                  </div>
                </div>
              </div>

              {/* Pickup Selector Switch */}
              <div className="flex items-center gap-1 bg-[#2b2216] p-1 rounded border border-[#745931]">
                <span className="text-[9px] font-mono uppercase text-[#d8c196] px-1.5">
                  Pickup
                </span>
                {(['Neck', 'Both', 'Bridge'] as GuitarPickupMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => updateSettings({ ampPickup: mode })}
                    className={`px-2.5 py-0.5 rounded text-[10px] font-bold transition-colors cursor-pointer ${
                      pickup === mode
                        ? 'bg-[#f5deb3] text-[#23190c]'
                        : 'text-[#d4be96] hover:text-white'
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>

            {/* Black/Chrome Faceplate Strip with EQ Knobs + Tone Stack Plot */}
            <div className="bg-[#181715] px-4 py-3 flex flex-wrap items-center justify-between gap-4 border-t border-[#423828]">
              <div className="flex items-center gap-4">
                <RotaryKnob
                  label="SPRING REV"
                  value={springReverb}
                  min={0}
                  max={100}
                  step={1}
                  defaultValue={38}
                  size={40}
                  color="#f5deb3"
                  formatValue={(v) => `${Math.round(v)}%`}
                  onChange={(v) => updateSettings({ springReverbMix: v })}
                />
                <RotaryKnob
                  label="BASS"
                  value={ampBass}
                  min={0}
                  max={10}
                  step={0.1}
                  defaultValue={5.5}
                  size={40}
                  color="#e6c88a"
                  formatValue={(v) => v.toFixed(1)}
                  onChange={(v) => updateSettings({ ampBass: v })}
                />
                <RotaryKnob
                  label="MID"
                  value={ampMid}
                  min={0}
                  max={10}
                  step={0.1}
                  defaultValue={6.2}
                  size={40}
                  color="#e6c88a"
                  formatValue={(v) => v.toFixed(1)}
                  onChange={(v) => updateSettings({ ampMid: v })}
                />
                <RotaryKnob
                  label="TREBLE"
                  value={ampTreble}
                  min={0}
                  max={10}
                  step={0.1}
                  defaultValue={6.8}
                  size={40}
                  color="#f5deb3"
                  formatValue={(v) => v.toFixed(1)}
                  onChange={(v) => updateSettings({ ampTreble: v })}
                />
              </div>

              {/* Compact Amp Tone Stack Response Curve */}
              <div className="bg-[#0e100f] border border-[#2c2a24] rounded px-2 py-1 flex flex-col items-end">
                <span className="text-[8px] font-mono text-[#a39478] uppercase">
                  Tone Stack · {pickup}
                </span>
                <svg viewBox="0 0 180 64" className="w-40 h-14">
                  <line x1="8" y1="32" x2="172" y2="32" stroke="#2d2922" strokeDasharray="2 2" />
                  <path d={curvePath} fill="none" stroke="#f5deb3" strokeWidth="2" />
                </svg>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // 3. ORCHESTRAL STRING ENSEMBLE
  // ============================================================================
  if (instrumentId === 'orchestral_string_ensemble') {
    const swellAttack = settings.swellAttackSec ?? 0.65;
    const stereoWidth = settings.ensembleStereoWidth ?? 74;
    const warmthTilt = settings.warmthTiltDb ?? 1.8;
    const bowFriction = settings.bowFrictionNoise ?? 28;
    const ccExpression = settings.ccExpression ?? 96;

    const wavePts = computeBowingExpressionWave({
      ccExpression,
      swellAttackSec: swellAttack,
      bowFrictionNoise: bowFriction,
      warmthTiltDb: warmthTilt,
      phaseSec: animTimeSec,
    });

    const upperPath = wavePts
      .map((v, i) => {
        const x = (i / (wavePts.length - 1)) * 320;
        const y = 52 - v * 36;
        return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
    const lowerPath = wavePts
      .map((v, i) => {
        const x = (i / (wavePts.length - 1)) * 320;
        const y = 52 + v * 26;
        return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');

    return (
      <div
        data-testid="orchestra-faceplate-orchestral_string_ensemble"
        className="flex-1 flex flex-col liquid-glass-surface overflow-hidden min-h-0"
      >
        {renderFaceplateToolbar('#e11d48', '60-Piece Symphonic Hall · CC11 Bowing')}

        <div className="flex-1 flex flex-col sm:flex-row items-center justify-center gap-5 px-5 py-3 overflow-auto bg-[radial-gradient(circle_at_30%_30%,rgba(159,18,57,0.22)_0%,transparent_72%)]">
          {/* Dynamic Bowing Expression Wave Display */}
          <div className="w-full max-w-sm rounded-lg border border-rose-500/30 liquid-glass-card p-2.5 flex flex-col gap-2 shadow-xl">
            <div className="flex items-center justify-between text-[9.5px] font-mono text-rose-200/80">
              <span>BOWING EXPRESSION WAVE</span>
              <span className="text-rose-400 font-bold">CC11: {Math.round(ccExpression)}</span>
            </div>
            <svg viewBox="0 0 320 104" className="w-full h-24 rounded bg-[#0a0608] border border-[#2f1620]">
              <line x1="0" y1="52" x2="320" y2="52" stroke="#331722" strokeWidth="1" />
              <path d={lowerPath} fill="none" stroke="#fb7185" strokeOpacity="0.35" strokeWidth="1.5" />
              <path d={upperPath} fill="none" stroke="#f43f5e" strokeWidth="2.2" />
            </svg>
            <div className="flex items-center gap-2 text-[9.5px] font-mono">
              <span className="text-[#c095a3] shrink-0">CC Expr</span>
              <input
                type="range"
                aria-label="MIDI CC Expression"
                min={0}
                max={127}
                step={1}
                value={ccExpression}
                onChange={(e) => updateSettings({ ccExpression: parseInt(e.target.value, 10) })}
                className="flex-1 accent-rose-500 cursor-pointer"
              />
              <span className="w-7 text-right text-rose-300">{Math.round(ccExpression)}</span>
            </div>
          </div>

          {/* 4 String Ensemble Controls */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 liquid-glass-card border-rose-500/25 rounded-lg px-5 py-3.5">
            <RotaryKnob
              label="SWELL ATK"
              value={swellAttack}
              min={0.05}
              max={4.0}
              step={0.05}
              defaultValue={0.65}
              size={44}
              color="#f43f5e"
              formatValue={(v) => `${v.toFixed(2)}s`}
              onChange={(v) => updateSettings({ swellAttackSec: v })}
            />
            <RotaryKnob
              label="WIDTH"
              value={stereoWidth}
              min={0}
              max={100}
              step={1}
              defaultValue={74}
              size={44}
              color="#fb7185"
              formatValue={(v) => `${Math.round(v)}%`}
              onChange={(v) => updateSettings({ ensembleStereoWidth: v })}
            />
            <RotaryKnob
              label="WARMTH"
              value={warmthTilt}
              min={-6}
              max={6}
              step={0.2}
              defaultValue={1.8}
              size={44}
              color="#fda4af"
              formatValue={(v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}dB`}
              onChange={(v) => updateSettings({ warmthTiltDb: v })}
            />
            <RotaryKnob
              label="FRICTION"
              value={bowFriction}
              min={0}
              max={100}
              step={1}
              defaultValue={28}
              size={44}
              color="#e11d48"
              formatValue={(v) => `${Math.round(v)}%`}
              onChange={(v) => updateSettings({ bowFrictionNoise: v })}
            />
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // 4. SOLO VIOLIN / CELLO
  // ============================================================================
  if (instrumentId === 'solo_violin_cello') {
    const soloVoice: SoloStringVoice = settings.soloVoice || 'Violin';
    const vibRate = settings.vibratoRateHz ?? 5.4;
    const vibDepth = settings.vibratoDepthCents ?? 24;
    const bowPressure = settings.bowPressurePct ?? 64;
    const portamento = settings.portamentoMs ?? 65;

    const vibWave = computeSoloVibratoWave({
      soloVoice,
      vibratoRateHz: vibRate,
      vibratoDepthCents: vibDepth,
      bowPressurePct: bowPressure,
      phaseSec: animTimeSec,
    });
    const vibPath = vibWave
      .map((v, i) => {
        const x = (i / (vibWave.length - 1)) * 300;
        const y = 46 - v * 34;
        return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');

    return (
      <div
        data-testid="orchestra-faceplate-solo_violin_cello"
        className="flex-1 flex flex-col liquid-glass-surface overflow-hidden min-h-0"
      >
        {renderFaceplateToolbar('#fb7185', `${soloVoice} · Micro-Pitch Vibrato & Glide`)}

        <div className="flex-1 flex flex-col sm:flex-row items-center justify-center gap-5 px-5 py-3 overflow-auto bg-[radial-gradient(circle_at_30%_35%,rgba(159,18,57,0.20)_0%,transparent_72%)]">
          {/* Pitch-Bend Vibrato Wave Visualizer */}
          <div className="w-full max-w-sm rounded-lg border border-rose-400/30 liquid-glass-card p-2.5 flex flex-col gap-2 shadow-xl">
            <div className="flex items-center justify-between">
              <span className="text-[9.5px] font-mono text-rose-200/80">
                PITCH-BEND VIBRATO TRACE
              </span>
              <div className="flex items-center gap-1 bg-[#1e1419] p-0.5 rounded border border-[#3e222f]">
                {(['Violin', 'Cello'] as SoloStringVoice[]).map((voice) => (
                  <button
                    key={voice}
                    type="button"
                    onClick={() => updateSettings({ soloVoice: voice })}
                    className={`px-2 py-0.5 rounded text-[9px] font-bold transition-colors cursor-pointer ${
                      soloVoice === voice
                        ? 'bg-rose-400 text-stone-950'
                        : 'text-rose-200/70 hover:text-white'
                    }`}
                  >
                    {voice}
                  </button>
                ))}
              </div>
            </div>

            <svg viewBox="0 0 300 92" className="w-full h-24 rounded bg-[#090608] border border-[#2c1721]">
              <line x1="0" y1="46" x2="300" y2="46" stroke="#361c28" strokeDasharray="3 3" />
              <text x="6" y="14" fill="#a87c8c" fontSize="8" fontFamily="monospace">
                +{Math.round(vibDepth)}c
              </text>
              <text x="6" y="84" fill="#a87c8c" fontSize="8" fontFamily="monospace">
                -{Math.round(vibDepth)}c
              </text>
              <path d={vibPath} fill="none" stroke="#fb7185" strokeWidth="2.2" />
            </svg>

            <div className="flex items-center gap-2 text-[9.5px] font-mono">
              <span className="text-[#c596a6] shrink-0">Bow Press</span>
              <input
                type="range"
                aria-label="Bow Pressure Dynamics"
                min={0}
                max={100}
                step={1}
                value={bowPressure}
                onChange={(e) => updateSettings({ bowPressurePct: parseInt(e.target.value, 10) })}
                className="flex-1 accent-rose-400 cursor-pointer"
              />
              <span className="w-8 text-right text-rose-300">{Math.round(bowPressure)}%</span>
            </div>
          </div>

          {/* Vibrato & Portamento Controls */}
          <div className="grid grid-cols-3 gap-4 liquid-glass-card border-rose-400/25 rounded-lg px-5 py-4">
            <RotaryKnob
              label="VIB RATE"
              value={vibRate}
              min={1}
              max={9}
              step={0.1}
              defaultValue={5.4}
              size={46}
              color="#fb7185"
              formatValue={(v) => `${v.toFixed(1)}Hz`}
              onChange={(v) => updateSettings({ vibratoRateHz: v })}
            />
            <RotaryKnob
              label="VIB DEPTH"
              value={vibDepth}
              min={0}
              max={60}
              step={1}
              defaultValue={24}
              size={46}
              color="#fda4af"
              formatValue={(v) => `${Math.round(v)}c`}
              onChange={(v) => updateSettings({ vibratoDepthCents: v })}
            />
            <RotaryKnob
              label="GLIDE"
              value={portamento}
              min={0}
              max={450}
              step={5}
              defaultValue={65}
              size={46}
              color="#f43f5e"
              formatValue={(v) => `${Math.round(v)}ms`}
              onChange={(v) => updateSettings({ portamentoMs: v })}
            />
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // 5. SYMPHONIC BRASS SECTION
  // ============================================================================
  if (instrumentId === 'symphonic_brass_section') {
    const attackSnap = settings.brassAttackSnap ?? 72;
    const brillianceEdge = settings.brillianceEdgePct ?? 58;
    const roomDistance = settings.roomMicDistance ?? 44;
    const brassRelease = settings.brassReleaseSec ?? 0.48;

    const meters = computeBrassPressureMeters({
      brassAttackSnap: attackSnap,
      brillianceEdgePct: brillianceEdge,
      roomMicDistance: roomDistance,
      elapsedSec: elapsedSincePulseSec,
    });

    return (
      <div
        data-testid="orchestra-faceplate-symphonic_brass_section"
        className="flex-1 flex flex-col liquid-glass-surface overflow-hidden min-h-0"
      >
        {renderFaceplateToolbar('#eab308', 'Horns & Trombones · Dynamic Brass Bell')}

        <div className="flex-1 flex flex-col sm:flex-row items-center justify-center gap-5 px-5 py-3 overflow-auto bg-[radial-gradient(circle_at_28%_45%,rgba(161,98,7,0.20)_0%,transparent_72%)]">
          {/* Golden Brass Horn Bell + Dynamic Pressure Meters */}
          <div className="flex items-center gap-4 rounded-lg border border-amber-400/30 liquid-glass-card p-3 shadow-xl">
            <svg viewBox="0 0 120 120" className="w-28 h-28 shrink-0">
              <defs>
                <radialGradient id="brassBellGrad" cx="42%" cy="40%" r="60%">
                  <stop offset="0%" stopColor="#fef08a" />
                  <stop offset="45%" stopColor="#eab308" />
                  <stop offset="82%" stopColor="#a16207" />
                  <stop offset="100%" stopColor="#422006" />
                </radialGradient>
                <radialGradient id="brassThroatGrad" cx="50%" cy="50%" r="55%">
                  <stop offset="0%" stopColor="#140b03" />
                  <stop offset="70%" stopColor="#452708" />
                  <stop offset="100%" stopColor="#854d0e" />
                </radialGradient>
              </defs>
              {/* Horn Tube Stem */}
              <path d="M 10 92 Q 30 92 48 68 L 58 58" fill="none" stroke="#ca8a04" strokeWidth="10" strokeLinecap="round" />
              {/* Outer Flared Bell */}
              <circle cx="70" cy="54" r="42" fill="url(#brassBellGrad)" stroke="#fde047" strokeOpacity="0.55" strokeWidth="1.5" />
              <circle cx="70" cy="54" r="30" fill="none" stroke="#fef08a" strokeOpacity="0.3" strokeWidth="1" />
              <circle cx="70" cy="54" r="18" fill="url(#brassThroatGrad)" />
            </svg>

            {/* Dynamic Horn Pressure Meters */}
            <div className="flex items-end gap-2.5 h-28 px-2 py-1 bg-[#0b0906] rounded border border-[#2e2412]">
              {[
                { label: 'PRESS', pct: meters.hornPressurePct },
                { label: 'EDGE', pct: meters.brilliancePct },
                { label: 'ROOM', pct: meters.roomTailPct },
              ].map((m) => (
                <div key={m.label} className="flex flex-col items-center gap-1 h-full">
                  <div className="w-3.5 flex-1 bg-[#1b160d] rounded-xs overflow-hidden flex items-end border border-[#322714]">
                    <div
                      className="w-full bg-gradient-to-t from-amber-600 via-yellow-400 to-red-500 transition-all duration-100"
                      style={{ height: `${m.pct}%` }}
                    />
                  </div>
                  <span className="text-[7.5px] font-mono text-amber-200/80">{m.label}</span>
                </div>
              ))}
            </div>
          </div>

          {/* 4 Brass Section Controls */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 liquid-glass-card border-amber-400/25 rounded-lg px-5 py-3.5">
            <RotaryKnob
              label="ATK SNAP"
              value={attackSnap}
              min={0}
              max={100}
              step={1}
              defaultValue={72}
              size={44}
              color="#eab308"
              formatValue={(v) => `${Math.round(v)}%`}
              onChange={(v) => updateSettings({ brassAttackSnap: v })}
            />
            <RotaryKnob
              label="EDGE"
              value={brillianceEdge}
              min={0}
              max={100}
              step={1}
              defaultValue={58}
              size={44}
              color="#fde047"
              formatValue={(v) => `${Math.round(v)}%`}
              onChange={(v) => updateSettings({ brillianceEdgePct: v })}
            />
            <RotaryKnob
              label="ROOM MIC"
              value={roomDistance}
              min={0}
              max={100}
              step={1}
              defaultValue={44}
              size={44}
              color="#ca8a04"
              formatValue={(v) => `${Math.round(v)}%`}
              onChange={(v) => updateSettings({ roomMicDistance: v })}
            />
            <RotaryKnob
              label="RELEASE"
              value={brassRelease}
              min={0.05}
              max={2.5}
              step={0.05}
              defaultValue={0.48}
              size={44}
              color="#f59e0b"
              formatValue={(v) => `${v.toFixed(2)}s`}
              onChange={(v) => updateSettings({ brassReleaseSec: v })}
            />
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // 6. WORLD PLUCKS (Sitar / Koto / Kalimba)
  // ============================================================================
  const worldVoice: WorldPluckVoice = settings.worldVoice || 'Sitar';
  const bridgeBuzz = settings.bridgeBuzzPct ?? 54;
  const bendRange = settings.pitchBendRangeSt ?? 4;
  const worldDecay = settings.worldDecaySec ?? 2.1;
  const sympatheticMix = settings.sympatheticResonanceMix ?? 62;

  const nodes = computeWorldStringNodes({
    voice: worldVoice,
    bridgeBuzzPct: bridgeBuzz,
    sympatheticResonanceMix: sympatheticMix,
    elapsedSec: elapsedSincePulseSec,
  });

  return (
    <div
      data-testid="orchestra-faceplate-world_plucks"
      className="flex-1 flex flex-col liquid-glass-surface overflow-hidden min-h-0"
    >
      {renderFaceplateToolbar('#14b8a6', `${worldVoice} · Sympathetic Bridge & Nodes`)}

      <div className="flex-1 flex flex-col sm:flex-row items-center justify-center gap-5 px-5 py-3 overflow-auto">
        {/* Traditional Ornamental Filigree Border + String Tension Nodes */}
        <div className="w-full max-w-sm rounded-lg p-1 bg-gradient-to-br from-amber-500/35 via-teal-500/35 to-amber-500/35 shadow-xl">
          <div className="rounded-md liquid-glass-card border border-amber-300/30 p-2.5 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-[9.5px] font-mono text-amber-200/85 tracking-wide">
                ❖ STRING TENSION NODES
              </span>
              <div className="flex items-center gap-1 bg-[#142220] p-0.5 rounded border border-teal-500/30">
                {(['Sitar', 'Koto', 'Kalimba'] as WorldPluckVoice[]).map((voice) => (
                  <button
                    key={voice}
                    type="button"
                    onClick={() => updateSettings({ worldVoice: voice })}
                    className={`px-2 py-0.5 rounded text-[9px] font-bold transition-colors cursor-pointer ${
                      worldVoice === voice
                        ? 'bg-teal-400 text-stone-950'
                        : 'text-teal-200/75 hover:text-white'
                    }`}
                  >
                    {voice}
                  </button>
                ))}
              </div>
            </div>

            <svg viewBox="0 0 300 96" className="w-full h-24 rounded bg-[#080e0d] border border-teal-900/50">
              {/* Ornamental corner brackets */}
              <path d="M 8 18 L 8 8 L 18 8 M 282 8 L 292 8 L 292 18 M 8 78 L 8 88 L 18 88 M 282 88 L 292 88 L 292 78" fill="none" stroke="#f59e0b" strokeOpacity="0.45" strokeWidth="1.2" />
              {nodes.map((n, idx) => {
                const yBase = 16 + idx * (64 / Math.max(1, nodes.length - 1));
                const nodeX = n.xNorm * 300;
                const ctrlY = yBase + n.displacement * 9;
                return (
                  <g key={n.index}>
                    <path
                      d={`M 16 ${yBase.toFixed(1)} Q ${nodeX.toFixed(1)} ${ctrlY.toFixed(1)} 284 ${yBase.toFixed(1)}`}
                      fill="none"
                      stroke="#2dd4bf"
                      strokeOpacity={0.45 + n.resonantGlow * 0.5}
                      strokeWidth="1.3"
                    />
                    <circle
                      cx={nodeX}
                      cy={(yBase + ctrlY) * 0.5}
                      r={3 + n.resonantGlow * 1.5}
                      fill="#fbbf24"
                      fillOpacity={0.7 + n.resonantGlow * 0.3}
                    />
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* 4 World Pluck Controls */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 liquid-glass-card border-teal-500/25 rounded-lg px-5 py-3.5">
          <RotaryKnob
            label="BRIDGE BUZZ"
            value={bridgeBuzz}
            min={0}
            max={100}
            step={1}
            defaultValue={54}
            size={44}
            color="#f59e0b"
            formatValue={(v) => `${Math.round(v)}%`}
            onChange={(v) => updateSettings({ bridgeBuzzPct: v })}
          />
          <RotaryKnob
            label="BEND RANGE"
            value={bendRange}
            min={1}
            max={12}
            step={1}
            defaultValue={4}
            size={44}
            color="#2dd4bf"
            formatValue={(v) => `±${Math.round(v)}st`}
            onChange={(v) => updateSettings({ pitchBendRangeSt: v })}
          />
          <RotaryKnob
            label="DECAY"
            value={worldDecay}
            min={0.2}
            max={6.0}
            step={0.1}
            defaultValue={2.1}
            size={44}
            color="#14b8a6"
            formatValue={(v) => `${v.toFixed(1)}s`}
            onChange={(v) => updateSettings({ worldDecaySec: v })}
          />
          <RotaryKnob
            label="SYMPATHETIC"
            value={sympatheticMix}
            min={0}
            max={100}
            step={1}
            defaultValue={62}
            size={44}
            color="#fbbf24"
            formatValue={(v) => `${Math.round(v)}%`}
            onChange={(v) => updateSettings({ sympatheticResonanceMix: v })}
          />
        </div>
      </div>
    </div>
  );
};
