import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Mic } from 'lucide-react';
import { Track } from '../types/daw';
import {
  DEFAULT_BOTTOM_INSPECTOR_WIDTH_PX,
  clampBottomInspectorWidth,
} from '../utils/workspaceLayoutMath';
import { formatGainDbLabel } from '../utils/waveformFades';
import { formatTrackInputLabel } from '../utils/liveRecordingMath';
import { TrackInputPopover } from './TrackInputPopover';

interface BottomTrackControlsBarProps {
  allTracks: Track[];
  selectedTrack?: Track;
  isMasterSelected?: boolean;
  masterVolume?: number;
  onSelectTrack?: (trackId: string) => void;
  onSelectMaster?: () => void;
  onUpdateTrack?: (trackId: string, updates: Partial<Track>) => void;
  onMasterVolumeChange?: (vol: number) => void;
  onToggleTrackControlsPlacement?: () => void;
  onSplitTrackByChannel?: (trackId: string) => void;
  onAutoRouteTrackMixer?: (trackId: string) => void;
}

const STORAGE_KEY = 'ablemini_bottom_inspector_width_px';

export const BottomTrackControlsBar: React.FC<BottomTrackControlsBarProps> = ({
  allTracks,
  selectedTrack,
  isMasterSelected = false,
  masterVolume = 0.85,
  onSelectTrack,
  onSelectMaster,
  onUpdateTrack,
  onMasterVolumeChange,
  onToggleTrackControlsPlacement,
  onSplitTrackByChannel,
  onAutoRouteTrackMixer,
}) => {
  const [inspectorWidth, setInspectorWidth] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(STORAGE_KEY));
      if (Number.isFinite(saved) && saved > 0) {
        return clampBottomInspectorWidth(saved);
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_BOTTOM_INSPECTOR_WIDTH_PX;
  });

  const [isResizingSide, setIsResizingSide] = useState<boolean>(false);
  const [inputPopoverRect, setInputPopoverRect] = useState<DOMRect | null>(null);
  const resizeStartRef = useRef<{ x: number; width: number }>({
    x: 0,
    width: inspectorWidth,
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, String(inspectorWidth));
    } catch {
      // ignore
    }
  }, [inspectorWidth]);

  useEffect(() => {
    if (!isResizingSide) return;
    const onMove = (e: MouseEvent) => {
      // Dragging left widens the right-docked track inspector; dragging right narrows it
      const deltaX = resizeStartRef.current.x - e.clientX;
      setInspectorWidth(
        clampBottomInspectorWidth(
          resizeStartRef.current.width + deltaX,
          typeof window !== 'undefined' ? window.innerWidth : undefined
        )
      );
    };
    const onUp = () => setIsResizingSide(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [isResizingSide]);

  const formatPanLabel = (pan: number) => {
    if (Math.abs(pan) < 0.04) return 'C';
    return pan < 0 ? `${Math.round(-pan * 50)}L` : `${Math.round(pan * 50)}R`;
  };

  return (
    <div
      data-testid="bottom-track-controls-bar"
      className="h-[48px] w-full bg-[var(--daw-surface-alt)] border-t border-[var(--daw-border)] px-3 flex items-center gap-2 text-[10.5px] font-mono shrink-0 select-none"
    >
      {/* Left Zone: Timeline Dock Switch + Spacious Scrollable Track & Master Strip */}
      <div className="flex items-center gap-2 min-w-0 flex-1 overflow-x-auto no-scrollbar py-1">
        {onToggleTrackControlsPlacement && (
          <button
            type="button"
            data-testid="bottom-controls-undock-btn"
            onClick={onToggleTrackControlsPlacement}
            className="px-2 py-1 rounded-[6px] bg-[var(--daw-control-bg)] border border-[var(--daw-border)] text-[var(--daw-text-muted)] hover:text-[var(--daw-accent)] hover:border-[var(--daw-accent)] shrink-0 cursor-pointer whitespace-nowrap"
            title="Move Track Controls back to Timeline Right Bay"
          >
            Timeline ↗
          </button>
        )}

        {allTracks.map((trk) => {
          const active = !isMasterSelected && trk.id === selectedTrack?.id;
          return (
            <button
              key={trk.id}
              type="button"
              data-testid={`bottom-track-tab-${trk.id}`}
              onClick={() => onSelectTrack?.(trk.id)}
              className={`flex items-center gap-2 px-2.5 py-1 rounded-[7px] border transition-colors shrink-0 cursor-pointer ${
                active
                  ? 'bg-[var(--daw-accent-soft)] border-[var(--daw-accent)] text-[var(--daw-text)] font-bold daw-accent-glow'
                  : 'bg-[var(--daw-control-bg)] border-[var(--daw-border)] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
              }`}
            >
              <span
                className="w-1.5 h-3.5 rounded-full shrink-0"
                style={{ backgroundColor: trk.color || '#57d99f' }}
              />
              <span className="max-w-[110px] truncate">{trk.name}</span>
              {typeof trk.mixerChannel === 'number' && (
                <span className="text-[8.5px] px-1 rounded bg-[var(--daw-accent)]/20 text-[var(--daw-accent)] font-bold tabular-nums">
                  M{trk.mixerChannel}
                </span>
              )}
              {trk.mute && (
                <span className="text-[8.5px] px-1 rounded bg-red-500/80 text-white font-bold">M</span>
              )}
              {trk.solo && (
                <span className="text-[8.5px] px-1 rounded bg-blue-400 text-stone-950 font-bold">S</span>
              )}
            </button>
          );
        })}

        {onSelectMaster && (
          <button
            type="button"
            data-testid="bottom-track-tab-master"
            onClick={onSelectMaster}
            className={`flex items-center gap-2 px-2.5 py-1 rounded-[7px] border transition-colors shrink-0 cursor-pointer ${
              isMasterSelected
                ? 'bg-[var(--daw-accent-soft)] border-[var(--daw-accent)] text-[var(--daw-text)] font-bold daw-accent-glow'
                : 'bg-[var(--daw-control-bg)] border-[var(--daw-border)] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
            }`}
          >
            <span className="w-1.5 h-3.5 rounded-full bg-[var(--daw-accent)] shrink-0" />
            <span>Master</span>
          </button>
        )}
      </div>

      {/* Side-Resizable Vertical Divider Handle */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize bottom track controls width"
        data-testid="bottom-controls-side-resize"
        onMouseDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          resizeStartRef.current = { x: e.clientX, width: inspectorWidth };
          setIsResizingSide(true);
        }}
        className={`w-2 h-8 flex items-center justify-center cursor-ew-resize shrink-0 group ${
          isResizingSide ? 'text-[var(--daw-accent)]' : ''
        }`}
        title="Drag left or right to resize Track Controls width"
      >
        <div
          className={`w-[3px] h-6 rounded-full transition-colors ${
            isResizingSide
              ? 'bg-[var(--daw-accent)]'
              : 'bg-white/15 group-hover:bg-[var(--daw-accent)]'
          }`}
        />
      </div>

      {/* Right Zone: Spacious Side-Resizable Active Track / Master Controls */}
      <div
        data-testid="bottom-track-inspector"
        style={{ width: `${inspectorWidth}px` }}
        className="flex items-center justify-end gap-2.5 shrink-0 pl-1.5 overflow-x-auto no-scrollbar"
      >
        {isMasterSelected ? (
          <div className="flex items-center gap-3 w-full justify-end">
            <span className="text-[9.5px] uppercase font-bold text-[var(--daw-accent)] tracking-wider shrink-0">
              Master Out
            </span>
            <input
              type="range"
              aria-label="Master Volume"
              min={0}
              max={1.2}
              step={0.01}
              value={masterVolume}
              onChange={(e) => onMasterVolumeChange?.(Number(e.target.value))}
              className="flex-1 max-w-[200px] min-w-[90px] h-1.5 accent-[var(--daw-accent)] cursor-pointer"
            />
            <span className="text-[10px] tabular-nums w-12 text-right text-[var(--daw-text)] shrink-0">
              {formatGainDbLabel(masterVolume)}
            </span>
          </div>
        ) : selectedTrack ? (
          <div className="flex items-center gap-2.5 w-full justify-end min-w-0">
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                data-testid="bottom-track-solo-btn"
                onClick={() => onUpdateTrack?.(selectedTrack.id, { solo: !selectedTrack.solo })}
                className={`w-6 h-6 rounded-[5px] border text-[9.5px] font-bold cursor-pointer transition-colors ${
                  selectedTrack.solo
                    ? 'bg-blue-400 border-blue-300 text-stone-950'
                    : 'bg-[var(--daw-control-bg)] border-[var(--daw-border)] text-[var(--daw-text-muted)] hover:text-white'
                }`}
                title="Solo Selected Track"
              >
                S
              </button>
              <button
                type="button"
                data-testid="bottom-track-mute-btn"
                onClick={() => onUpdateTrack?.(selectedTrack.id, { mute: !selectedTrack.mute })}
                className={`w-6 h-6 rounded-[5px] border text-[9.5px] font-bold cursor-pointer transition-colors ${
                  selectedTrack.mute
                    ? 'bg-red-500 border-red-400 text-white'
                    : 'bg-[var(--daw-control-bg)] border-[var(--daw-border)] text-[var(--daw-text-muted)] hover:text-white'
                }`}
                title="Mute Selected Track"
              >
                M
              </button>
              {selectedTrack.type === 'audio' && (
                <>
                  <button
                    type="button"
                    data-testid="bottom-track-arm-btn"
                    onClick={() =>
                      onUpdateTrack?.(selectedTrack.id, { recordArmed: !selectedTrack.recordArmed })
                    }
                    className={`w-6 h-6 rounded-[5px] border text-[9.5px] font-bold cursor-pointer transition-colors ${
                      selectedTrack.recordArmed
                        ? 'bg-[#e11d48] border-[#fb7185] text-white'
                        : 'bg-[var(--daw-control-bg)] border-[var(--daw-border)] text-[var(--daw-text-muted)] hover:text-rose-300'
                    }`}
                    title={selectedTrack.recordArmed ? 'Disarm Track Recording' : 'Arm Track for Live Recording'}
                  >
                    ●
                  </button>
                  <button
                    type="button"
                    data-testid="bottom-track-input-btn"
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      setInputPopoverRect((prev) => (prev ? null : rect));
                    }}
                    className="h-6 px-1.5 rounded-[5px] border bg-[var(--daw-control-bg)] border-[var(--daw-border)] hover:border-[var(--daw-accent)] text-[9px] font-mono font-semibold text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] flex items-center gap-0.5 cursor-pointer"
                    title="Select Audio Input Device, Channel & Monitoring"
                  >
                    <Mic className="w-2.5 h-2.5 text-[#f43f5e]" />
                    <span>{formatTrackInputLabel(selectedTrack.inputChannelMode || 'mono-left')}</span>
                    <ChevronDown className="w-2.5 h-2.5 opacity-75" />
                  </button>
                </>
              )}
            </div>

            <div className="flex items-center gap-1.5 flex-1 min-w-[110px] max-w-[190px]">
              <span className="text-[9px] text-[var(--daw-text-subtle)] shrink-0">Vol</span>
              <input
                type="range"
                aria-label="Selected Track Volume"
                min={0}
                max={1.2}
                step={0.01}
                value={selectedTrack.volume}
                onChange={(e) =>
                  onUpdateTrack?.(selectedTrack.id, { volume: Number(e.target.value) })
                }
                className="flex-1 min-w-[54px] h-1.5 accent-[var(--daw-accent)] cursor-pointer"
              />
              <span className="text-[9.5px] tabular-nums w-9 text-right text-[var(--daw-text)] shrink-0">
                {Math.round(selectedTrack.volume * 100)}%
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <span className="text-[9px] text-[var(--daw-text-subtle)]">Pan</span>
              <input
                type="range"
                aria-label="Selected Track Pan"
                min={-1}
                max={1}
                step={0.02}
                value={selectedTrack.pan}
                onChange={(e) =>
                  onUpdateTrack?.(selectedTrack.id, { pan: Number(e.target.value) })
                }
                className="w-16 h-1.5 accent-[var(--daw-accent)] cursor-pointer"
              />
              <span className="text-[9px] tabular-nums w-7 text-right text-[var(--daw-text-muted)]">
                {formatPanLabel(selectedTrack.pan)}
              </span>
            </div>

            {inspectorWidth >= 420 && (
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[9px] text-[var(--daw-text-subtle)]">Rev</span>
                <input
                  type="range"
                  aria-label="Selected Track Reverb Mix"
                  min={0}
                  max={1}
                  step={0.01}
                  value={selectedTrack.fx?.reverbMix ?? 0}
                  onChange={(e) =>
                    onUpdateTrack?.(selectedTrack.id, {
                      fx: { ...selectedTrack.fx, reverbMix: Number(e.target.value) },
                    })
                  }
                  className="w-12 h-1.5 accent-[#9be28f] cursor-pointer"
                />
              </div>
            )}

            {onSplitTrackByChannel && (selectedTrack.notes?.length || 0) > 0 && (
              <button
                type="button"
                data-testid="bottom-split-channel-btn"
                onClick={() => onSplitTrackByChannel(selectedTrack.id)}
                className="px-2 py-1 rounded-[5px] bg-[var(--daw-control-bg)] border border-[var(--daw-border)] hover:border-[var(--daw-accent)] text-[var(--daw-text-muted)] hover:text-[var(--daw-accent)] font-semibold cursor-pointer shrink-0"
                title="Split by Channel"
              >
                Split Ch
              </button>
            )}
            {onAutoRouteTrackMixer && (
              <button
                type="button"
                data-testid="bottom-auto-route-btn"
                onClick={() => onAutoRouteTrackMixer(selectedTrack.id)}
                className="px-2 py-1 rounded-[5px] bg-[var(--daw-control-bg)] border border-[var(--daw-border)] hover:border-[var(--daw-accent)] text-[var(--daw-text-muted)] hover:text-[var(--daw-accent)] font-semibold cursor-pointer shrink-0"
                title="Instant Mixer Routing (Ctrl+L)"
              >
                Mix ^L
              </button>
            )}
          </div>
        ) : (
          <span className="text-[9.5px] text-[var(--daw-text-subtle)]">
            Add or select a track to adjust controls
          </span>
        )}
      </div>
      {inputPopoverRect && selectedTrack && selectedTrack.type === 'audio' && onUpdateTrack && (
        <TrackInputPopover
          track={selectedTrack}
          anchorRect={inputPopoverRect}
          onUpdateTrack={onUpdateTrack}
          onClose={() => setInputPopoverRect(null)}
        />
      )}
    </div>
  );
};
