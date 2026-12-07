import React, { useEffect, useRef, useState } from 'react';
import { Headphones, RotateCcw, Upload } from 'lucide-react';
import { AudioEngine } from '../audio/AudioEngine';
import type { MasterControlRoomState, Track } from '../types/daw';
import { createDefaultMasterControlRoom } from '../utils/defaults';

interface AbleConsoleControlRoomProps {
  controlRoom?: MasterControlRoomState;
  allTracks: Track[];
  compact?: boolean;
  onChangeControlRoom: (next: MasterControlRoomState) => void;
  onSelectReferenceSessionTrack?: (trackId: string | null, active: boolean) => void;
}

/**
 * Master Control Room Monitor Matrix + Real-Time Loudness / Phase Correlation / Reference A-B.
 * Polls AudioEngine.getControlRoomTelemetry() smoothly at 20Hz inside the component without re-rendering parent App.
 */
export const AbleConsoleControlRoom: React.FC<AbleConsoleControlRoomProps> = ({
  controlRoom,
  allTracks,
  compact = false,
  onChangeControlRoom,
  onSelectReferenceSessionTrack,
}) => {
  const cr = controlRoom || createDefaultMasterControlRoom();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [telemetry, setTelemetry] = useState(() => ({
    shortTermLufs: -96,
    integratedLufs: -96,
    peakDb: -96,
    rmsDb: -96,
    correlation: 1,
    balance: 0,
  }));
  const [refNotice, setRefNotice] = useState<string | null>(null);

  useEffect(() => {
    const engine = AudioEngine.getInstance();
    const id = window.setInterval(() => {
      if (!engine.getContext()) return;
      setTelemetry(engine.getControlRoomTelemetry());
    }, 65);
    return () => clearInterval(id);
  }, []);

  const handleLoadRefFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const res = await AudioEngine.getInstance().loadReferenceTrackFile(file);
      onChangeControlRoom({
        ...cr,
        referenceLabel: res.label,
        referenceTrackId: null,
        referenceActive: true,
      });
      setRefNotice(null);
    } catch {
      setRefNotice('Unsupported audio file');
    }
  };

  const hasRefLoaded = AudioEngine.getInstance().hasLoadedReferenceBuffer() || Boolean(cr.referenceTrackId);
  const corrPct = ((telemetry.correlation + 1) * 0.5) * 100;
  const balPct = ((telemetry.balance + 1) * 0.5) * 100;

  return (
    <div
      className={`rounded-[6px] bg-black/35 border border-white/[0.08] p-1.5 flex flex-col gap-1 text-[8px] font-mono select-none ${
        compact ? '' : 'w-full'
      }`}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between gap-1 text-[7.5px] uppercase tracking-wider text-[var(--daw-text-muted)]">
        <span className="flex items-center gap-1 font-bold text-[var(--daw-text)]">
          <Headphones className="w-2.5 h-2.5 text-[#57d99f]" />
          <span>Control Room</span>
        </span>
        <button
          type="button"
          onClick={() => AudioEngine.getInstance().resetIntegratedLufs()}
          className="px-1 py-[0.5px] rounded bg-white/[0.05] hover:text-[#57d99f] cursor-pointer flex items-center gap-0.5"
          title="Reset Integrated LUFS Meter"
        >
          <RotateCcw className="w-2 h-2" />
          <span>RST</span>
        </button>
      </div>

      {/* Live LUFS & Peak/RMS Readout */}
      <div className="grid grid-cols-2 gap-1 bg-black/40 rounded-[4px] p-1 border border-white/[0.06] tabular-nums">
        <div className="flex items-center justify-between">
          <span className="text-[var(--daw-text-subtle)]">INT</span>
          <span className="text-[#57d99f] font-bold">
            {telemetry.integratedLufs > -90 ? `${telemetry.integratedLufs.toFixed(1)}` : '-∞'}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-[var(--daw-text-subtle)]">ST</span>
          <span className="text-[var(--daw-text)]">
            {telemetry.shortTermLufs > -90 ? `${telemetry.shortTermLufs.toFixed(1)}` : '-∞'}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-[var(--daw-text-subtle)]">PK</span>
          <span className={telemetry.peakDb >= -0.3 ? 'text-rose-400 font-bold' : 'text-[var(--daw-text)]'}>
            {telemetry.peakDb > -90 ? `${telemetry.peakDb.toFixed(1)}` : '-∞'}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-[var(--daw-text-subtle)]">RMS</span>
          <span className="text-[var(--daw-text-muted)]">
            {telemetry.rmsDb > -90 ? `${telemetry.rmsDb.toFixed(1)}` : '-∞'}
          </span>
        </div>
      </div>

      {/* Stereo Phase Correlation & Balance Bars */}
      <div className="space-y-1">
        <div>
          <div className="flex justify-between text-[7px] text-[var(--daw-text-subtle)] tabular-nums">
            <span>-1</span>
            <span>CORR {telemetry.correlation.toFixed(2)}</span>
            <span>+1</span>
          </div>
          <div className="h-[4px] w-full rounded-full bg-black/60 border border-white/[0.08] relative overflow-hidden">
            <div className="absolute left-1/2 top-0 bottom-0 w-[1px] bg-white/25" />
            <div
              className="absolute top-0 bottom-0 w-2 rounded-full -translate-x-1/2"
              style={{
                left: `${corrPct}%`,
                backgroundColor: telemetry.correlation < 0 ? '#f43f5e' : '#57d99f',
              }}
            />
          </div>
        </div>
        <div>
          <div className="flex justify-between text-[7px] text-[var(--daw-text-subtle)] tabular-nums">
            <span>L</span>
            <span>BAL</span>
            <span>R</span>
          </div>
          <div className="h-[4px] w-full rounded-full bg-black/60 border border-white/[0.08] relative overflow-hidden">
            <div className="absolute left-1/2 top-0 bottom-0 w-[1px] bg-white/25" />
            <div
              className="absolute top-0 bottom-0 w-2 rounded-full -translate-x-1/2 bg-sky-400"
              style={{ left: `${balPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Monitor Actions: Mono Check + Dim -20dB */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          data-testid="control-room-mono-btn"
          onClick={() => onChangeControlRoom({ ...cr, monoCheck: !cr.monoCheck })}
          className={`flex-1 py-0.5 rounded-[4px] border font-bold cursor-pointer transition-colors ${
            cr.monoCheck
              ? 'bg-amber-400 border-amber-300 text-stone-950'
              : 'bg-white/[0.04] border-white/[0.08] text-[var(--daw-text-muted)] hover:text-white'
          }`}
          title="Sum Master Monitor Output to Mono"
        >
          MONO
        </button>
        <button
          type="button"
          data-testid="control-room-dim-btn"
          onClick={() => onChangeControlRoom({ ...cr, dimEnabled: !cr.dimEnabled })}
          className={`flex-1 py-0.5 rounded-[4px] border font-bold cursor-pointer transition-colors ${
            cr.dimEnabled
              ? 'bg-sky-400 border-sky-300 text-stone-950'
              : 'bg-white/[0.04] border-white/[0.08] text-[var(--daw-text-muted)] hover:text-white'
          }`}
          title="Dim Monitor Level (-20 dB)"
        >
          DIM -20
        </button>
      </div>

      {/* Reference Track Loader & Instant A/B Compare */}
      <div className="flex items-center gap-1 pt-0.5 border-t border-white/[0.06]">
        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={handleLoadRefFile}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="px-1.5 py-0.5 rounded-[4px] bg-white/[0.05] border border-white/[0.08] hover:border-[var(--daw-accent)] text-[var(--daw-text-muted)] hover:text-white cursor-pointer flex items-center gap-0.5 shrink-0"
          title="Load External Reference Audio File"
        >
          <Upload className="w-2.5 h-2.5" />
          <span>Ref</span>
        </button>
        <select
          aria-label="Reference Track Source"
          value={cr.referenceTrackId || ''}
          onChange={(e) => {
            const val = e.target.value || null;
            onChangeControlRoom({
              ...cr,
              referenceTrackId: val,
              referenceLabel: val
                ? allTracks.find((t) => t.id === val)?.name || 'Track'
                : cr.referenceLabel,
            });
            if (cr.referenceActive && onSelectReferenceSessionTrack) {
              onSelectReferenceSessionTrack(val, true);
            }
          }}
          className="flex-1 min-w-0 px-1 py-0.5 rounded-[4px] bg-black/45 border border-white/[0.08] text-[7.5px] text-[var(--daw-text-muted)] focus:outline-none truncate"
        >
          <option value="">
            {AudioEngine.getInstance().hasLoadedReferenceBuffer()
              ? cr.referenceLabel || 'Loaded File'
              : 'Track / File...'}
          </option>
          {allTracks.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          data-testid="control-room-ref-ab-btn"
          disabled={!hasRefLoaded}
          onClick={() => {
            const nextActive = !cr.referenceActive;
            onChangeControlRoom({ ...cr, referenceActive: nextActive });
            if (cr.referenceTrackId && onSelectReferenceSessionTrack) {
              onSelectReferenceSessionTrack(cr.referenceTrackId, nextActive);
            }
          }}
          className={`px-1.5 py-0.5 rounded-[4px] border font-bold cursor-pointer shrink-0 transition-colors ${
            !hasRefLoaded
              ? 'opacity-40 cursor-not-allowed bg-white/[0.03] border-white/[0.06] text-[var(--daw-text-subtle)]'
              : cr.referenceActive
              ? 'bg-[#57d99f] border-[#86efac] text-stone-950'
              : 'bg-white/[0.05] border-white/[0.1] text-[var(--daw-text-muted)] hover:text-white'
          }`}
          title="Instant Reference A/B Monitor Switch"
        >
          {cr.referenceActive ? 'REF' : 'MIX'}
        </button>
      </div>
      {refNotice && <div className="text-[7px] text-rose-300">{refNotice}</div>}
    </div>
  );
};

interface AbleConsoleCrossfaderBarProps {
  position: number;
  onChange: (nextPos: number) => void;
}

export const AbleConsoleCrossfaderBar: React.FC<AbleConsoleCrossfaderBarProps> = ({
  position,
  onChange,
}) => {
  return (
    <div
      data-testid="ableconsole-crossfader-bar"
      className="h-[24px] px-3 border-t border-white/[0.07] bg-black/35 flex items-center justify-center gap-2 text-[8.5px] font-mono shrink-0 select-none"
    >
      <button
        type="button"
        onClick={() => onChange(-1)}
        className={`px-1.5 py-[1px] rounded-[3px] border font-bold cursor-pointer ${
          position <= -0.85
            ? 'bg-amber-400 border-amber-300 text-stone-950'
            : 'bg-white/[0.05] border-white/[0.1] text-amber-300'
        }`}
      >
        A
      </button>
      <span className="text-[var(--daw-text-subtle)] text-[7.5px] uppercase tracking-wider">
        Crossfader
      </span>
      <input
        type="range"
        aria-label="Master DJ Crossfader"
        min={-1}
        max={1}
        step={0.02}
        value={position}
        onChange={(e) => onChange(Number(e.target.value))}
        onDoubleClick={() => onChange(0)}
        title="Drag DJ Crossfader (Double-click to center)"
        className="w-44 h-1.5 accent-[var(--daw-accent)] cursor-pointer"
      />
      <button
        type="button"
        onClick={() => onChange(1)}
        className={`px-1.5 py-[1px] rounded-[3px] border font-bold cursor-pointer ${
          position >= 0.85
            ? 'bg-sky-400 border-sky-300 text-stone-950'
            : 'bg-white/[0.05] border-white/[0.1] text-sky-300'
        }`}
      >
        B
      </button>
      <span className="w-10 text-right tabular-nums text-[var(--daw-text-muted)]">
        {Math.abs(position) < 0.03 ? 'CTR' : position < 0 ? `A${Math.round(-position * 100)}` : `B${Math.round(position * 100)}`}
      </span>
    </div>
  );
};
