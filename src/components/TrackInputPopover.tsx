import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Mic, RefreshCw, Volume2, X, Shield, Sliders } from 'lucide-react';
import type { AudioInputChannelMode, AudioInputMonitoringMode, Track } from '../types/daw';
import type { AudioDeviceOption } from '../utils/audioDriverSettings';
import { AudioEngine } from '../audio/AudioEngine';
import { LiveAudioRecorder } from '../audio/LiveAudioRecorder';
import { formatGainDbLabel } from '../utils/waveformFades';

interface TrackInputPopoverProps {
  track: Track;
  anchorRect: DOMRect;
  onUpdateTrack: (trackId: string, updates: Partial<Track>) => void;
  onClose: () => void;
}

export const TrackInputPopover: React.FC<TrackInputPopoverProps> = ({
  track,
  anchorRect,
  onUpdateTrack,
  onClose,
}) => {
  const [devices, setDevices] = useState<AudioDeviceOption[]>([
    { deviceId: 'default', label: 'Default Microphone / Line In', kind: 'audioinput' },
  ]);
  const [isScanning, setIsScanning] = useState(false);
  const [micPermissionError, setMicPermissionError] = useState<string | null>(null);
  const meterBarRef = useRef<HTMLDivElement | null>(null);
  const meterDbRef = useRef<HTMLSpanElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const recorder = LiveAudioRecorder.getInstance();
  const audioEngine = AudioEngine.getInstance();

  const channelMode: AudioInputChannelMode = track.inputChannelMode || 'mono-left';
  const monitoring: AudioInputMonitoringMode = track.inputMonitoring || 'auto';
  const inputGain = track.inputGain ?? 1.0;
  const echoCancellation = Boolean(track.inputEchoCancellation);
  const selectedDeviceId = track.inputDeviceId || 'default';

  const scanDevices = async (requestPerm: boolean) => {
    setIsScanning(true);
    setMicPermissionError(null);
    try {
      const list = await recorder.enumerateInputDevices(requestPerm);
      setDevices(list);
      if (requestPerm) {
        const ctx = await audioEngine.initContext();
        const monitorDest = audioEngine.getTrackInput(track.id);
        await recorder.ensureLiveMeterPreview(
          ctx,
          {
            deviceId: selectedDeviceId,
            channelMode,
            inputGainLinear: inputGain,
            echoCancellation,
          },
          Boolean(track.recordArmed) && monitoring !== 'off',
          monitorDest
        );
      }
    } catch (err) {
      setMicPermissionError(
        err instanceof Error ? err.message : 'Microphone permission denied or unavailable.'
      );
    } finally {
      setIsScanning(false);
    }
  };

  useEffect(() => {
    void scanDevices(false);
  }, []);

  // Live direct-DOM input level meter while popover is open
  useEffect(() => {
    let rafId = 0;
    const tick = () => {
      const peak = recorder.getInputMeterPeak();
      if (meterBarRef.current) {
        const pct = Math.min(100, Math.round(Math.pow(peak, 0.55) * 100));
        meterBarRef.current.style.width = `${pct}%`;
        meterBarRef.current.style.backgroundColor =
          peak > 0.92 ? '#ef4444' : peak > 0.72 ? '#f59e0b' : 'var(--daw-accent)';
      }
      if (meterDbRef.current) {
        meterDbRef.current.textContent =
          peak < 0.001 ? '-inf dB' : `${(20 * Math.log10(peak)).toFixed(1)} dB`;
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [recorder]);

  // Outside click / Escape dismissal
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
  const popoverW = 304;
  const popoverH = 360;
  const left = Math.max(12, Math.min(vw - popoverW - 12, anchorRect.left - popoverW + anchorRect.width));
  const top =
    anchorRect.bottom + 6 + popoverH <= vh - 12
      ? anchorRect.bottom + 6
      : Math.max(12, anchorRect.top - popoverH - 6);

  const applyInputUpdate = async (updates: Partial<Track>) => {
    onUpdateTrack(track.id, updates);
    const nextDevice = updates.inputDeviceId ?? selectedDeviceId;
    const nextChannel = updates.inputChannelMode ?? channelMode;
    const nextGain = updates.inputGain ?? inputGain;
    const nextEcho = updates.inputEchoCancellation ?? echoCancellation;
    const nextArmed = updates.recordArmed ?? Boolean(track.recordArmed);
    const nextMon = updates.inputMonitoring ?? monitoring;

    try {
      const ctx = await audioEngine.initContext();
      const dest = audioEngine.getTrackInput(track.id);
      await recorder.ensureLiveMeterPreview(
        ctx,
        {
          deviceId: nextDevice,
          channelMode: nextChannel,
          inputGainLinear: nextGain,
          echoCancellation: nextEcho,
        },
        nextArmed && nextMon !== 'off',
        dest
      );
      setMicPermissionError(null);
    } catch (err) {
      setMicPermissionError(
        err instanceof Error ? err.message : 'Could not open selected audio input device.'
      );
    }
  };

  return createPortal(
    <div
      ref={popoverRef}
      role="dialog"
      aria-label={`Audio Input Settings for ${track.name}`}
      data-testid={`track-input-popover-${track.id}`}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      style={{ top: `${top}px`, left: `${left}px`, width: `${popoverW}px` }}
      className="fixed z-[120] rounded-lg border border-[var(--daw-border-strong)] bg-[var(--daw-surface)] text-[var(--daw-text)] shadow-2xl p-3 space-y-3 select-none backdrop-blur-xl"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--daw-border)]">
        <div className="flex items-center gap-2 min-w-0">
          <Mic className="w-3.5 h-3.5 text-[#f43f5e] shrink-0" />
          <div className="min-w-0">
            <div className="text-[11px] font-bold truncate">{track.name} Input</div>
            <div className="text-[9.5px] text-[var(--daw-text-subtle)] truncate">
              Mic / Line Source · Channel · Monitor
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Input Selector"
          className="p-1 rounded hover:bg-white/10 text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Live Input Signal Meter */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[10px]">
          <span className="text-[var(--daw-text-muted)] font-medium">Input Signal</span>
          <span ref={meterDbRef} className="font-mono tabular-nums text-[var(--daw-text-subtle)]">
            -inf dB
          </span>
        </div>
        <div className="h-2 w-full rounded bg-black/40 border border-[var(--daw-border)] overflow-hidden">
          <div
            ref={meterBarRef}
            className="h-full transition-[width] duration-75"
            style={{ width: '0%', backgroundColor: 'var(--daw-accent)' }}
          />
        </div>
      </div>

      {micPermissionError && (
        <div className="px-2 py-1.5 rounded bg-rose-950/50 border border-rose-500/40 text-[10px] text-rose-200 leading-snug">
          {micPermissionError}
        </div>
      )}

      {/* Input Device Picker */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label
            htmlFor={`track-input-device-${track.id}`}
            className="text-[10px] font-semibold text-[var(--daw-text-muted)]"
          >
            Audio Input Device
          </label>
          <button
            type="button"
            data-testid={`track-input-refresh-${track.id}`}
            onClick={() => void scanDevices(true)}
            disabled={isScanning}
            className="text-[9.5px] font-mono text-[var(--daw-accent)] hover:underline flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-2.5 h-2.5 ${isScanning ? 'animate-spin' : ''}`} />
            <span>{isScanning ? 'Scanning...' : 'Scan / Test Mic'}</span>
          </button>
        </div>
        <select
          id={`track-input-device-${track.id}`}
          data-testid={`track-input-device-select-${track.id}`}
          value={selectedDeviceId}
          onChange={(e) => void applyInputUpdate({ inputDeviceId: e.target.value })}
          className="w-full px-2 py-1.5 rounded-[5px] bg-[var(--daw-bg)] border border-[var(--daw-border-strong)] text-[11px] font-mono text-[var(--daw-text)] focus:outline-none focus:border-[var(--daw-accent)] cursor-pointer"
        >
          {devices.map((dev) => (
            <option key={dev.deviceId} value={dev.deviceId}>
              {dev.label}
            </option>
          ))}
        </select>
      </div>

      {/* Channel Configuration */}
      <div className="space-y-1">
        <span className="text-[10px] font-semibold text-[var(--daw-text-muted)] block">
          Input Channel
        </span>
        <div className="grid grid-cols-3 gap-1">
          {(
            [
              { id: 'mono-left', label: 'Mono 1 (L)' },
              { id: 'mono-right', label: 'Mono 2 (R)' },
              { id: 'stereo', label: 'Stereo 1/2' },
            ] as const
          ).map((opt) => {
            const active = channelMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                data-testid={`track-input-channel-${track.id}-${opt.id}`}
                onClick={() => void applyInputUpdate({ inputChannelMode: opt.id })}
                className={`py-1 px-1.5 rounded-[5px] text-[10px] font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] border-[var(--daw-accent)]'
                    : 'bg-[var(--daw-control-bg)] border-[var(--daw-border)] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Input Monitoring (Ableton-Style Off / Auto / In) */}
      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-semibold text-[var(--daw-text-muted)] flex items-center gap-1">
            <Volume2 className="w-3 h-3" />
            <span>Monitor</span>
          </span>
          <span className="text-[9px] text-[var(--daw-text-subtle)]">
            {monitoring === 'in'
              ? 'Always hear input'
              : monitoring === 'auto'
              ? 'Hear when armed'
              : 'Muted while recording'}
          </span>
        </div>
        <div className="grid grid-cols-3 gap-1">
          {(
            [
              { id: 'in', label: 'In' },
              { id: 'auto', label: 'Auto' },
              { id: 'off', label: 'Off' },
            ] as const
          ).map((m) => {
            const active = monitoring === m.id;
            return (
              <button
                key={m.id}
                type="button"
                data-testid={`track-input-monitor-${track.id}-${m.id}`}
                onClick={() => void applyInputUpdate({ inputMonitoring: m.id })}
                className={`py-1 px-2 rounded-[5px] text-[10px] font-bold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] border-[var(--daw-accent)]'
                    : 'bg-[var(--daw-control-bg)] border-[var(--daw-border)] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Preamp Input Gain Trim */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[10px]">
          <span className="font-semibold text-[var(--daw-text-muted)] flex items-center gap-1">
            <Sliders className="w-3 h-3" />
            <span>Preamp Gain Trim</span>
          </span>
          <span className="font-mono tabular-nums text-[var(--daw-accent)]">
            {formatGainDbLabel(inputGain)}
          </span>
        </div>
        <input
          type="range"
          aria-label="Track Input Preamp Gain"
          min={0.25}
          max={4.0}
          step={0.05}
          value={inputGain}
          onChange={(e) => void applyInputUpdate({ inputGain: Number(e.target.value) })}
          onDoubleClick={() => void applyInputUpdate({ inputGain: 1.0 })}
          className="w-full h-1.5 accent-[var(--daw-accent)] cursor-pointer"
        />
      </div>

      {/* Footer toggles: Echo Cancel / Record Arm */}
      <div className="pt-2 border-t border-[var(--daw-border)] flex items-center justify-between gap-2">
        <button
          type="button"
          data-testid={`track-input-echo-btn-${track.id}`}
          onClick={() => void applyInputUpdate({ inputEchoCancellation: !echoCancellation })}
          className={`px-2 py-1 rounded-[5px] text-[9.5px] font-medium border flex items-center gap-1 cursor-pointer transition-colors ${
            echoCancellation
              ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
              : 'bg-[var(--daw-control-bg)] border-[var(--daw-border)] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
          }`}
          title="Studio Raw leaves browser AGC/noise gates off; Echo Cancel helps on laptop speakers"
        >
          <Shield className="w-3 h-3" />
          <span>{echoCancellation ? 'Echo Cancel On' : 'Studio Raw Mic'}</span>
        </button>

        <button
          type="button"
          data-testid={`track-input-arm-toggle-${track.id}`}
          onClick={() => void applyInputUpdate({ recordArmed: !track.recordArmed })}
          className={`px-2.5 py-1 rounded-[5px] text-[10px] font-bold border cursor-pointer transition-colors ${
            track.recordArmed
              ? 'bg-[#e11d48] border-[#fb7185] text-white'
              : 'bg-[var(--daw-control-bg)] border-[var(--daw-border)] text-[var(--daw-text-muted)] hover:text-white'
          }`}
        >
          {track.recordArmed ? 'Armed ●' : 'Arm Track'}
        </button>
      </div>
    </div>,
    document.body
  );
};
