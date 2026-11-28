import React, { useEffect, useState } from 'react';
import { Activity, ShieldCheck, Sliders, X, Zap } from 'lucide-react';
import { MasterLimiterClipperState, SoftClipperKnee } from '../types/daw';
import { RotaryKnob } from './RotaryKnob';
import { createDefaultMasterDynamics } from '../utils/defaults';
import { evaluateMasterDynamicsSnapshot } from '../utils/clipWarping';
import { AudioEngine } from '../audio/AudioEngine';

interface MasterDynamicsModalProps {
  dynamics: MasterLimiterClipperState;
  onChange: (next: MasterLimiterClipperState) => void;
  onClose: () => void;
}

const KNEE_MODES: Array<{ id: SoftClipperKnee; label: string; desc: string }> = [
  { id: 'soft_analog', label: 'Soft Analog', desc: 'Warm smooth tanh saturation' },
  { id: 'medium_punch', label: 'Medium Punch', desc: 'Crisp drum & bass snap' },
  { id: 'hard_clip', label: 'Hard Clip', desc: 'Surgical transparent peak shave' },
];

export const MasterDynamicsModal: React.FC<MasterDynamicsModalProps> = ({
  dynamics,
  onChange,
  onClose,
}) => {
  const [liveMeter, setLiveMeter] = useState(() =>
    evaluateMasterDynamicsSnapshot({
      inputPeakLinear: 0.72,
      inputRmsLinear: 0.32,
      dynamics,
    })
  );

  // Poll live master audio bus levels for real-time GR, True Peak dBTP, and Short-Term LUFS
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const levels = AudioEngine.getInstance().getMasterPeakLevels();
      const rawPeak = Math.max(0.05, Math.min(1.5, Math.max(levels.left, levels.right)));
      const rawRms = rawPeak * 0.52;
      setLiveMeter(
        evaluateMasterDynamicsSnapshot({
          inputPeakLinear: rawPeak,
          inputRmsLinear: rawRms,
          dynamics,
        })
      );
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [dynamics]);

  const update = (patch: Partial<MasterLimiterClipperState>) => {
    onChange({ ...dynamics, ...patch });
  };

  return (
    <div
      data-testid="master-dynamics-modal"
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-[var(--daw-surface)] border border-[var(--daw-border-strong)] rounded-xl shadow-2xl overflow-hidden text-white"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--daw-border)] bg-black/30">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[var(--daw-accent)]" />
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider">
                Master Bus Limiter & Analog Soft Clipper
              </h2>
              <p className="text-[10px] text-[var(--daw-text-muted)]">
                Dual-Stage Mastering Chain • Zero-Overshoot True-Peak Limiting
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onChange(createDefaultMasterDynamics())}
              className="px-2 py-1 rounded border border-[var(--daw-border)] text-[10px] text-[var(--daw-text-muted)] hover:text-white cursor-pointer"
            >
              Reset Defaults
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded hover:bg-white/10 text-[var(--daw-text-muted)] hover:text-white cursor-pointer"
              aria-label="Close Master Limiter Modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Live Telemetry & Metering Strip */}
        <div className="grid grid-cols-3 gap-2 px-4 py-2.5 bg-[#0c100f] border-b border-[var(--daw-border)] font-mono">
          <div className="flex flex-col bg-black/40 border border-white/10 rounded p-2">
            <span className="text-[9px] uppercase text-[var(--daw-text-muted)] flex items-center gap-1">
              <Activity className="w-3 h-3 text-amber-400" /> Gain Reduction
            </span>
            <span data-testid="master-gr-readout" className="text-sm font-bold text-amber-300 mt-0.5">
              -{liveMeter.gainReductionDb.toFixed(1)} dB
            </span>
            <div className="w-full h-1.5 bg-white/10 rounded overflow-hidden mt-1">
              <div
                style={{ width: `${Math.min(100, (liveMeter.gainReductionDb / 18) * 100)}%` }}
                className="h-full bg-amber-400 transition-all duration-75"
              />
            </div>
          </div>

          <div className="flex flex-col bg-black/40 border border-white/10 rounded p-2">
            <span className="text-[9px] uppercase text-[var(--daw-text-muted)]">
              True-Peak Output
            </span>
            <span
              data-testid="master-dbtp-readout"
              className={`text-sm font-bold mt-0.5 ${
                liveMeter.outputPeakDbTP > -0.2 ? 'text-red-400' : 'text-[var(--daw-accent)]'
              }`}
            >
              {liveMeter.outputPeakDbTP.toFixed(2)} dBTP
            </span>
            <span className="text-[8.5px] text-[var(--daw-text-muted)] mt-0.5">
              Ceiling: {dynamics.limiterCeilingDb.toFixed(1)} dB
            </span>
          </div>

          <div className="flex flex-col bg-black/40 border border-white/10 rounded p-2">
            <span className="text-[9px] uppercase text-[var(--daw-text-muted)]">
              Short-Term LUFS
            </span>
            <span data-testid="master-lufs-readout" className="text-sm font-bold text-sky-300 mt-0.5">
              {liveMeter.shortTermLufs.toFixed(1)} LUFS
            </span>
            <span className="text-[8.5px] text-emerald-400 mt-0.5">
              {liveMeter.safetyClamped ? 'Auto-Safety Clamped (-0.1dB)' : 'Clean Headroom'}
            </span>
          </div>
        </div>

        {/* Stage 1 & Stage 2 Dual Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-4">
          {/* Stage 1: Analog Soft Clipper */}
          <div className="bg-black/25 border border-[var(--daw-border)] rounded-lg p-3 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-amber-400" />
                <span className="text-[11px] font-bold uppercase tracking-wider">
                  Stage 1: Soft Clipper
                </span>
              </div>
              <button
                type="button"
                data-testid="soft-clip-toggle"
                onClick={() => update({ softClipEnabled: !dynamics.softClipEnabled })}
                className={`px-2 py-0.5 rounded text-[9.5px] font-bold uppercase cursor-pointer border ${
                  dynamics.softClipEnabled
                    ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                    : 'bg-white/5 border-white/15 text-[var(--daw-text-muted)]'
                }`}
              >
                {dynamics.softClipEnabled ? 'Active' : 'Bypassed'}
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1 bg-black/40 p-1 rounded border border-white/10">
              {KNEE_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => update({ softClipKnee: m.id })}
                  title={m.desc}
                  className={`py-1 rounded text-[9px] font-bold cursor-pointer transition-colors ${
                    dynamics.softClipKnee === m.id
                      ? 'bg-amber-400 text-black'
                      : 'text-[var(--daw-text-muted)] hover:text-white'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-around py-1">
              <RotaryKnob
                label="Threshold"
                value={dynamics.softClipThresholdDb}
                min={-18}
                max={0}
                step={0.2}
                defaultValue={-2.5}
                size={40}
                color="#f59e0b"
                formatValue={(v) => `${v.toFixed(1)}dB`}
                onChange={(v) => update({ softClipThresholdDb: v })}
              />
              <RotaryKnob
                label="Drive"
                value={dynamics.softClipDriveDb}
                min={0}
                max={18}
                step={0.2}
                defaultValue={1.5}
                size={40}
                color="#f59e0b"
                formatValue={(v) => `+${v.toFixed(1)}dB`}
                onChange={(v) => update({ softClipDriveDb: v })}
              />
              <RotaryKnob
                label="Harmonics"
                value={dynamics.softClipHarmonics}
                min={0}
                max={100}
                step={1}
                defaultValue={35}
                size={40}
                color="#fb923c"
                formatValue={(v) => `${Math.round(v)}%`}
                onChange={(v) => update({ softClipHarmonics: v })}
              />
            </div>
          </div>

          {/* Stage 2: True-Peak Brickwall Limiter */}
          <div className="bg-black/25 border border-[var(--daw-border)] rounded-lg p-3 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5 text-[var(--daw-accent)]" />
                <span className="text-[11px] font-bold uppercase tracking-wider">
                  Stage 2: Brickwall Limiter
                </span>
              </div>
              <button
                type="button"
                data-testid="brickwall-limiter-toggle"
                onClick={() => update({ limiterEnabled: !dynamics.limiterEnabled })}
                className={`px-2 py-0.5 rounded text-[9.5px] font-bold uppercase cursor-pointer border ${
                  dynamics.limiterEnabled
                    ? 'bg-[var(--daw-accent)]/20 border-[var(--daw-accent)] text-[var(--daw-accent)]'
                    : 'bg-white/5 border-white/15 text-[var(--daw-text-muted)]'
                }`}
              >
                {dynamics.limiterEnabled ? 'Active' : 'Bypassed'}
              </button>
            </div>

            <div className="flex items-center justify-around py-1">
              <RotaryKnob
                label="Gain Drive"
                value={dynamics.limiterDriveDb}
                min={0}
                max={24}
                step={0.2}
                defaultValue={2}
                size={40}
                color="#57d99f"
                formatValue={(v) => `+${v.toFixed(1)}dB`}
                onChange={(v) => update({ limiterDriveDb: v })}
              />
              <RotaryKnob
                label="Ceiling"
                value={dynamics.limiterCeilingDb}
                min={-6}
                max={0}
                step={0.1}
                defaultValue={-0.3}
                size={40}
                color="#38bdf8"
                formatValue={(v) => `${v.toFixed(1)}dB`}
                onChange={(v) => update({ limiterCeilingDb: v })}
              />
              <RotaryKnob
                label="Lookahead"
                value={dynamics.limiterLookaheadMs}
                min={0}
                max={5}
                step={0.2}
                defaultValue={2.5}
                size={36}
                color="#9be28f"
                formatValue={(v) => `${v.toFixed(1)}ms`}
                onChange={(v) => update({ limiterLookaheadMs: v })}
              />
              <RotaryKnob
                label="Stereo Link"
                value={dynamics.limiterStereoLinkPct}
                min={0}
                max={100}
                step={1}
                defaultValue={100}
                size={36}
                color="#c0a9cc"
                formatValue={(v) => `${Math.round(v)}%`}
                onChange={(v) => update({ limiterStereoLinkPct: v })}
              />
            </div>

            <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10 text-[9.5px]">
              <label className="flex items-center gap-1.5 cursor-pointer text-[var(--daw-text-muted)] hover:text-white">
                <input
                  type="checkbox"
                  checked={dynamics.limiterAutoRelease}
                  onChange={(e) => update({ limiterAutoRelease: e.target.checked })}
                  className="accent-[var(--daw-accent)]"
                />
                Auto Release
              </label>

              {!dynamics.limiterAutoRelease && (
                <label className="flex items-center gap-1 font-mono text-[9px]">
                  Rel {Math.round(dynamics.limiterReleaseMs)}ms
                  <input
                    type="range"
                    min={5}
                    max={400}
                    value={dynamics.limiterReleaseMs}
                    onChange={(e) => update({ limiterReleaseMs: Number(e.target.value) })}
                    className="w-16 accent-[var(--daw-accent)]"
                  />
                </label>
              )}

              <label className="flex items-center gap-1.5 cursor-pointer text-emerald-300">
                <input
                  type="checkbox"
                  checked={dynamics.autoSafetyClamp}
                  onChange={(e) => update({ autoSafetyClamp: e.target.checked })}
                  className="accent-emerald-400"
                />
                Auto-Safety Clamp (-0.1 dBTP)
              </label>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
