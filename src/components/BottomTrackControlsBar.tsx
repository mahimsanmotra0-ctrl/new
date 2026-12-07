import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeftRight,
  ChevronDown,
  Clock,
  Layers,
  Mic,
  PanelRight,
  Plus,
  Power,
  Sliders,
  Sparkles,
} from 'lucide-react';
import { MasterFxCardNode, MasterFxChainNode, Track } from '../types/daw';
import {
  clampBottomInspectorWidth,
} from '../utils/workspaceLayoutMath';
import {
  faderNormalizedToGain,
  formatMixerDbReadout,
  gainToFaderNormalized,
  MixerLayoutMode,
  toggleTrackSendLink,
} from '../utils/mixerRoutingMath';
import { formatPanLabel } from '../utils/trackMetering';
import { formatTrackInputLabel } from '../utils/liveRecordingMath';
import { isGroupTrack, isReturnTrack } from '../utils/trackGrouping';
import { getMasterFxCatalogItem } from '../utils/masterFxRack';
import { InstrumentSymbolIcon } from './InstrumentSymbolIcon';
import { resolveTrackSymbolId } from '../utils/trackAppearance';
import { LiveMixerStereoMeter } from './LiveEngineMeters';
import { RotaryKnob } from './RotaryKnob';
import { TrackInputPopover } from './TrackInputPopover';
import { isResetModifierClick } from '../utils/parameterControl';

interface BottomTrackControlsBarProps {
  allTracks: Track[];
  selectedTrack?: Track;
  isMasterSelected?: boolean;
  masterVolume?: number;
  masterFxChain?: MasterFxChainNode[];
  onSelectTrack?: (trackId: string) => void;
  onSelectMaster?: () => void;
  onUpdateTrack?: (trackId: string, updates: Partial<Track>) => void;
  onMasterVolumeChange?: (vol: number) => void;
  onToggleTrackControlsPlacement?: () => void;
  onSplitTrackByChannel?: (trackId: string) => void;
  onAutoRouteTrackMixer?: (trackId: string) => void;
  onAddMidiTrack?: () => void;
  onAddAudioTrack?: () => void;
  onAddReturnTrack?: () => void;
  onOpenAbleEqPro?: (targetId: 'master' | string) => void;
  onInspectTrackFx?: (trackId: string, fxInstanceId: string) => void;
  onAddMasterFxToTarget?: (targetId: 'master' | string, effectId: string) => void;
  onToggleMasterFxCard?: (targetId: 'master' | string, instanceId: string) => void;
  onUpdateMasterFxCardMix?: (targetId: 'master' | string, instanceId: string, mix: number) => void;
  onOpenMasterLimiter?: () => void;
  onOpenTrackEditor?: (trackId: string) => void;
  onMixerHeightChange?: (heightPx: number) => void;
}

const INSPECTOR_WIDTH_KEY = 'ablemini_bottom_inspector_width_px';
const MIXER_LAYOUT_KEY = 'ablemini_hybrid_mixer_layout';
const MIXER_SHOW_FX_KEY = 'ablemini_hybrid_mixer_show_fx';

const DEFAULT_HEIGHT_BY_MODE: Record<MixerLayoutMode, number> = {
  mini: 46,
  compact: 236,
  studio: 292,
  wide: 330,
};

const flattenFxCards = (nodes?: MasterFxChainNode[]): MasterFxCardNode[] => {
  if (!nodes || nodes.length === 0) return [];
  const out: MasterFxCardNode[] = [];
  for (const n of nodes) {
    if (n.kind === 'effect') out.push(n);
    else if (n.children) out.push(...flattenFxCards(n.children));
  }
  return out;
};

/**
 * Studio-Grade Vertical Fader Rail with dB scale marks, unity snap, and Shift fine control.
 */
const VerticalChannelFader: React.FC<{
  value: number;
  defaultValue?: number;
  color: string;
  isSelected?: boolean;
  heightClass?: string;
  ariaLabel: string;
  onChange: (nextGain: number) => void;
}> = React.memo(({ value, defaultValue = 0.85, color, isSelected = false, heightClass = 'h-[112px]', ariaLabel, onChange }) => {
  const railRef = useRef<HTMLDivElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const norm = gainToFaderNormalized(value);
  const unityNorm = gainToFaderNormalized(1.0);

  const updateFromClientY = useCallback(
    (clientY: number) => {
      const rect = railRef.current?.getBoundingClientRect();
      if (!rect || rect.height <= 4) return;
      const ratio = 1 - (clientY - rect.top) / rect.height;
      onChange(faderNormalizedToGain(ratio));
    },
    [onChange]
  );

  return (
    <div className={`relative flex items-center gap-1 select-none ${heightClass} shrink-0`}>
      {/* Ableton-style dB scale ticks */}
      <div className="h-full flex flex-col justify-between items-end pr-0.5 text-[6.5px] leading-none font-mono text-[var(--daw-text-subtle)] tabular-nums pointer-events-none">
        <span>+6</span>
        <span className="text-[var(--daw-text-muted)] font-bold">0</span>
        <span>-6</span>
        <span>-12</span>
        <span>-24</span>
        <span>-48</span>
      </div>

      {/* Interactive Fader Slot */}
      <div
        ref={railRef}
        role="slider"
        tabIndex={0}
        aria-label={ariaLabel}
        aria-valuemin={0}
        aria-valuemax={1.2}
        aria-valuenow={Number(value.toFixed(2))}
        onPointerDown={(e) => {
          e.stopPropagation();
          if (isResetModifierClick(e)) {
            onChange(defaultValue);
            return;
          }
          e.currentTarget.setPointerCapture(e.pointerId);
          setIsDragging(true);
          updateFromClientY(e.clientY);
        }}
        onPointerMove={(e) => {
          if (!isDragging) return;
          updateFromClientY(e.clientY);
        }}
        onPointerUp={(e) => {
          if (isDragging) {
            try {
              e.currentTarget.releasePointerCapture(e.pointerId);
            } catch {
              // ignore
            }
            setIsDragging(false);
          }
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          onChange(Math.abs(value - 1.0) < 0.02 ? defaultValue : 1.0);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp') {
            e.preventDefault();
            onChange(Math.min(1.2, Number((value + 0.03).toFixed(2))));
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            onChange(Math.max(0, Number((value - 0.03).toFixed(2))));
          }
        }}
        title="Drag vertically to set channel level · Double-click for 0.0 dB · Ctrl+Click to reset"
        className="relative w-5 h-full flex items-center justify-center cursor-ns-resize touch-none"
      >
        {/* Rail Groove */}
        <div className="w-[3px] h-full rounded-full bg-black/65 border border-white/[0.12] relative overflow-hidden">
          <div
            className="absolute left-0 right-0 bottom-0 opacity-75 transition-none"
            style={{ height: `${norm * 100}%`, backgroundColor: color }}
          />
        </div>
        {/* 0 dB Unity Reference Line */}
        <div
          className="absolute left-0.5 right-0.5 h-[1px] bg-white/35 pointer-events-none"
          style={{ bottom: `${unityNorm * 100}%` }}
        />
        {/* Hardware Fader Cap (FL + Ableton Hybrid) */}
        <div
          className={`absolute left-0 right-0 h-[11px] rounded-[2.5px] border shadow-[0_2px_6px_rgba(0,0,0,0.65)] pointer-events-none flex items-center justify-center translate-y-1/2 ${
            isDragging || isSelected
              ? 'border-white/75'
              : 'border-white/35'
          }`}
          style={{
            bottom: `${norm * 100}%`,
            background: isSelected
              ? `linear-gradient(180deg, ${color}, color-mix(in srgb, ${color} 68%, #0c120f))`
              : 'linear-gradient(180deg, #9aa8a0 0%, #58655e 48%, #85948c 100%)',
          }}
        >
          <div className="w-3 h-[1.5px] bg-black/65 rounded-full" />
        </div>
      </div>
    </div>
  );
});

export const BottomTrackControlsBar: React.FC<BottomTrackControlsBarProps> = ({
  allTracks,
  selectedTrack,
  isMasterSelected = false,
  masterVolume = 0.85,
  masterFxChain = [],
  onSelectTrack,
  onSelectMaster,
  onUpdateTrack,
  onMasterVolumeChange,
  onToggleTrackControlsPlacement,
  onSplitTrackByChannel,
  onAutoRouteTrackMixer,
  onAddMidiTrack,
  onAddAudioTrack,
  onAddReturnTrack,
  onOpenAbleEqPro,
  onInspectTrackFx,
  onAddMasterFxToTarget,
  onToggleMasterFxCard,
  onUpdateMasterFxCardMix,
  onOpenMasterLimiter,
  onOpenTrackEditor,
  onMixerHeightChange,
}) => {
  const [layoutMode, setLayoutMode] = useState<MixerLayoutMode>(() => {
    try {
      const saved = localStorage.getItem(MIXER_LAYOUT_KEY);
      if (saved === 'mini' || saved === 'compact' || saved === 'studio' || saved === 'wide') {
        return saved;
      }
    } catch {
      // ignore
    }
    return 'studio';
  });

  const [customHeightPx, setCustomHeightPx] = useState<number | null>(null);
  const [showFxInspector, setShowFxInspector] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(MIXER_SHOW_FX_KEY);
      if (saved === 'false') return false;
    } catch {
      // ignore
    }
    return true;
  });

  const [inspectorWidth, setInspectorWidth] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(INSPECTOR_WIDTH_KEY));
      if (Number.isFinite(saved) && saved > 0) {
        return clampBottomInspectorWidth(Math.min(380, saved));
      }
    } catch {
      // ignore
    }
    return 296;
  });

  const [isResizingSide, setIsResizingSide] = useState<boolean>(false);
  const [isResizingHeight, setIsResizingHeight] = useState<boolean>(false);
  const [inputPopoverState, setInputPopoverState] = useState<{
    trackId: string;
    rect: DOMRect;
  } | null>(null);

  const resizeStartRef = useRef<{ x: number; width: number }>({ x: 0, width: inspectorWidth });
  const heightStartRef = useRef<{ y: number; height: number }>({ y: 0, height: 292 });
  const stripsContainerRef = useRef<HTMLDivElement | null>(null);
  const stripAnchorRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const [cablePaths, setCablePaths] = useState<Array<{ key: string; d: string; level: number; color: string }>>([]);

  const resolvedHeightPx =
    layoutMode === 'mini'
      ? DEFAULT_HEIGHT_BY_MODE.mini
      : customHeightPx ?? DEFAULT_HEIGHT_BY_MODE[layoutMode];

  useLayoutEffect(() => {
    onMixerHeightChange?.(resolvedHeightPx);
  }, [resolvedHeightPx, onMixerHeightChange]);

  useEffect(() => {
    try {
      localStorage.setItem(MIXER_LAYOUT_KEY, layoutMode);
    } catch {
      // ignore
    }
  }, [layoutMode]);

  useEffect(() => {
    try {
      localStorage.setItem(MIXER_SHOW_FX_KEY, String(showFxInspector));
    } catch {
      // ignore
    }
  }, [showFxInspector]);

  useEffect(() => {
    try {
      localStorage.setItem(INSPECTOR_WIDTH_KEY, String(inspectorWidth));
    } catch {
      // ignore
    }
  }, [inspectorWidth]);

  useEffect(() => {
    if (!isResizingSide) return;
    const onMove = (e: MouseEvent) => {
      const deltaX = resizeStartRef.current.x - e.clientX;
      setInspectorWidth(
        Math.max(240, Math.min(440, Math.round(resizeStartRef.current.width + deltaX)))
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

  useEffect(() => {
    if (!isResizingHeight) return;
    const onMove = (e: MouseEvent) => {
      const deltaY = heightStartRef.current.y - e.clientY;
      setCustomHeightPx(Math.max(216, Math.min(420, Math.round(heightStartRef.current.height + deltaY))));
    };
    const onUp = () => setIsResizingHeight(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [isResizingHeight]);

  // Partition tracks into FL-style docks: Return/Left Dock, Center Scrollable Inserts, Right Dock
  const { leftDockReturns, middleInserts, rightDockTracks, returnTracks } = useMemo(() => {
    const returns = allTracks.filter((t) => isReturnTrack(t));
    const nonReturns = allTracks.filter((t) => !isReturnTrack(t));
    const leftExtra = nonReturns.filter((t) => t.mixerDock === 'left');
    const rightDocked = nonReturns.filter((t) => t.mixerDock === 'right');
    const middle = nonReturns.filter((t) => t.mixerDock !== 'left' && t.mixerDock !== 'right');
    return {
      leftDockReturns: [...returns, ...leftExtra],
      middleInserts: middle,
      rightDockTracks: rightDocked,
      returnTracks: returns,
    };
  }, [allTracks]);

  const recomputeSendCables = useCallback(() => {
    const container = stripsContainerRef.current;
    if (!container || layoutMode === 'mini' || isMasterSelected || !selectedTrack) {
      setCablePaths([]);
      return;
    }
    const cRect = container.getBoundingClientRect();
    const srcEl = stripAnchorRefs.current.get(selectedTrack.id);
    if (!srcEl) {
      setCablePaths([]);
      return;
    }
    const sRect = srcEl.getBoundingClientRect();
    const sx = sRect.left - cRect.left + sRect.width / 2;
    const sy = sRect.bottom - cRect.top - 7;

    const nextPaths: Array<{ key: string; d: string; level: number; color: string }> = [];

    // Primary Audio Output cable (Master or selected outputTargetId / groupId)
    const primaryTargetId =
      selectedTrack.outputTargetId && selectedTrack.outputTargetId !== 'master'
        ? selectedTrack.outputTargetId
        : selectedTrack.groupId || 'master';
    const primaryTargetEl = stripAnchorRefs.current.get(primaryTargetId);
    if (primaryTargetEl && primaryTargetId !== selectedTrack.id) {
      const tRect = primaryTargetEl.getBoundingClientRect();
      const tx = tRect.left - cRect.left + tRect.width / 2;
      const ty = tRect.bottom - cRect.top - 7;
      const sag = Math.min(18, Math.max(8, Math.abs(tx - sx) * 0.05));
      const midX = (sx + tx) / 2;
      const midY = Math.max(sy, ty) + sag;
      nextPaths.push({
        key: `out_${selectedTrack.id}_${primaryTargetId}`,
        d: `M ${sx} ${sy} Q ${midX} ${midY} ${tx} ${ty}`,
        level: 1,
        color: '#86efac',
      });
    }

    // Active Send cables
    const sends = selectedTrack.sends || {};
    Object.entries(sends).forEach(([targetId, cfg]) => {
      if (!cfg || cfg.level <= 0.001 || targetId === selectedTrack.id) return;
      const tEl = stripAnchorRefs.current.get(targetId);
      if (!tEl) return;
      const tRect = tEl.getBoundingClientRect();
      const tx = tRect.left - cRect.left + tRect.width / 2;
      const ty = tRect.bottom - cRect.top - 7;
      const sag = Math.min(20, Math.max(9, Math.abs(tx - sx) * 0.06));
      const midX = (sx + tx) / 2;
      const midY = Math.max(sy, ty) + sag;
      nextPaths.push({
        key: `send_${selectedTrack.id}_${targetId}`,
        d: `M ${sx} ${sy} Q ${midX} ${midY} ${tx} ${ty}`,
        level: cfg.level,
        color: '#57d99f',
      });
    });

    setCablePaths(nextPaths);
  }, [layoutMode, isMasterSelected, selectedTrack]);

  useLayoutEffect(() => {
    recomputeSendCables();
  }, [recomputeSendCables, allTracks, inspectorWidth, showFxInspector, resolvedHeightPx]);

  useEffect(() => {
    if (typeof ResizeObserver === 'undefined' || !stripsContainerRef.current) return;
    const ro = new ResizeObserver(() => recomputeSendCables());
    ro.observe(stripsContainerRef.current);
    return () => ro.disconnect();
  }, [recomputeSendCables]);

  const inputPopoverTrack = inputPopoverState
    ? allTracks.find((t) => t.id === inputPopoverState.trackId)
    : undefined;

  // Compute heights inside mixer cleanly
  const isCompactMode = layoutMode === 'compact';
  const showAbletonIo = layoutMode === 'studio' || layoutMode === 'wide';
  const showAbletonSends = layoutMode === 'wide' || layoutMode === 'studio';
  const stripWidthClass =
    layoutMode === 'wide' ? 'w-[104px]' : layoutMode === 'studio' ? 'w-[90px]' : 'w-[76px]';
  const meterFaderHeightClass =
    resolvedHeightPx >= 320
      ? 'h-[118px]'
      : resolvedHeightPx >= 270
      ? 'h-[96px]'
      : 'h-[76px]';

  // Active target FX chain for FL Inspector (Selected Track or Master)
  const inspectedFxChain = isMasterSelected ? masterFxChain : selectedTrack?.masterFxChain || [];
  const inspectedCards = flattenFxCards(inspectedFxChain);
  const inspectorTargetId: 'master' | string = isMasterSelected
    ? 'master'
    : selectedTrack?.id || 'master';

  // --------------------------------------------------------------------------
  // MINI COLLAPSED BAR MODE (keeps compact ribbon when user minimizes console)
  // --------------------------------------------------------------------------
  if (layoutMode === 'mini') {
    return (
      <div
        data-testid="bottom-track-controls-bar"
        className="h-[46px] w-full bg-[var(--daw-surface-alt)] border-t border-[var(--daw-border)] px-3 flex items-center gap-2 text-[10px] font-mono shrink-0 select-none"
      >
        <div className="flex items-center gap-1.5 shrink-0">
          {onToggleTrackControlsPlacement && (
            <button
              type="button"
              data-testid="bottom-controls-undock-btn"
              onClick={onToggleTrackControlsPlacement}
              className="px-2 py-1 rounded-[6px] bg-[var(--daw-control-bg)] border border-[var(--daw-border)] text-[var(--daw-text-muted)] hover:text-[var(--daw-accent)] hover:border-[var(--daw-accent)] cursor-pointer whitespace-nowrap"
            >
              Timeline ↗
            </button>
          )}
          <button
            type="button"
            data-testid="mixer-expand-studio-btn"
            onClick={() => {
              setCustomHeightPx(null);
              setLayoutMode('studio');
            }}
            className="px-2 py-1 rounded-[6px] bg-[var(--daw-accent-soft)] border border-[var(--daw-accent-ring)] text-[var(--daw-accent)] font-bold cursor-pointer whitespace-nowrap"
            title="Expand Full Hybrid Ableton + FL Studio Mixer"
          >
            Expand Mixer ▲
          </button>
        </div>

        <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-x-auto no-scrollbar py-1">
          {allTracks.map((trk) => {
            const active = !isMasterSelected && trk.id === selectedTrack?.id;
            return (
              <button
                key={trk.id}
                type="button"
                data-testid={`bottom-track-tab-${trk.id}`}
                onClick={() => onSelectTrack?.(trk.id)}
                className={`flex items-center gap-1.5 px-2 py-1 rounded-[6px] border transition-colors shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[var(--daw-accent-soft)] border-[var(--daw-accent)] text-[var(--daw-text)] font-bold'
                    : 'bg-[var(--daw-control-bg)] border-[var(--daw-border)] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
                }`}
              >
                <span className="w-1.5 h-3 rounded-full shrink-0" style={{ backgroundColor: trk.color || '#57d99f' }} />
                <span className="max-w-[96px] truncate">{trk.name}</span>
              </button>
            );
          })}
          {onSelectMaster && (
            <button
              type="button"
              data-testid="bottom-track-tab-master"
              onClick={onSelectMaster}
              className={`flex items-center gap-1.5 px-2 py-1 rounded-[6px] border shrink-0 cursor-pointer ${
                isMasterSelected
                  ? 'bg-[var(--daw-accent-soft)] border-[var(--daw-accent)] text-[var(--daw-text)] font-bold'
                  : 'bg-[var(--daw-control-bg)] border-[var(--daw-border)] text-[var(--daw-text-muted)]'
              }`}
            >
              <span className="w-1.5 h-3 rounded-full bg-[var(--daw-accent)]" />
              <span>Master</span>
            </button>
          )}
        </div>

        {selectedTrack && !isMasterSelected && (
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-testid="bottom-track-solo-btn"
              onClick={() => onUpdateTrack?.(selectedTrack.id, { solo: !selectedTrack.solo })}
              className={`w-6 h-6 rounded border font-bold cursor-pointer ${
                selectedTrack.solo ? 'bg-blue-400 border-blue-300 text-stone-950' : 'bg-[var(--daw-control-bg)] border-[var(--daw-border)] text-[var(--daw-text-muted)]'
              }`}
            >
              S
            </button>
            <button
              type="button"
              data-testid="bottom-track-mute-btn"
              onClick={() => onUpdateTrack?.(selectedTrack.id, { mute: !selectedTrack.mute })}
              className={`w-6 h-6 rounded border font-bold cursor-pointer ${
                selectedTrack.mute ? 'bg-red-500 border-red-400 text-white' : 'bg-[var(--daw-control-bg)] border-[var(--daw-border)] text-[var(--daw-text-muted)]'
              }`}
            >
              M
            </button>
            <input
              type="range"
              aria-label="Selected Track Volume"
              min={0}
              max={1.2}
              step={0.01}
              value={selectedTrack.volume}
              onChange={(e) => onUpdateTrack?.(selectedTrack.id, { volume: Number(e.target.value) })}
              className="w-24 h-1.5 accent-[var(--daw-accent)] cursor-pointer"
            />
          </div>
        )}
      </div>
    );
  }

  // --------------------------------------------------------------------------
  // RENDER SINGLE VERTICAL CHANNEL STRIP (Ableton + FL Studio Hybrid)
  // --------------------------------------------------------------------------
  const renderTrackStrip = (trk: Track, idx: number, isReturn: boolean = false) => {
    const isSelected = !isMasterSelected && selectedTrack?.id === trk.id;
    const isReceivingSendFromSelected =
      !isMasterSelected &&
      selectedTrack &&
      selectedTrack.id !== trk.id &&
      Boolean(selectedTrack.sends?.[trk.id] && selectedTrack.sends[trk.id].level > 0.001);
    const activeSendLevel =
      selectedTrack && selectedTrack.id !== trk.id ? selectedTrack.sends?.[trk.id]?.level ?? 0 : 0;

    const sendTargetA = returnTracks[0];
    const sendTargetB = returnTracks[1];
    const sendValA = sendTargetA ? trk.sends?.[sendTargetA.id]?.level ?? 0 : trk.fx?.reverbMix ?? 0;
    const sendValB = sendTargetB ? trk.sends?.[sendTargetB.id]?.level ?? 0 : trk.fx?.delayMix ?? 0;
    const trackColor = trk.color || '#57d99f';
    const chanNum = typeof trk.mixerChannel === 'number' ? trk.mixerChannel : idx + 1;
    const symbolId = resolveTrackSymbolId(trk);

    const outputLabel =
      trk.outputTargetId && trk.outputTargetId !== 'master'
        ? allTracks.find((t) => t.id === trk.outputTargetId)?.name || 'Bus'
        : trk.groupId
        ? allTracks.find((t) => t.id === trk.groupId)?.name || 'Group'
        : 'Master';

    return (
      <div
        key={trk.id}
        ref={(el) => {
          if (el) stripAnchorRefs.current.set(trk.id, el);
          else stripAnchorRefs.current.delete(trk.id);
        }}
        data-testid={`bottom-track-tab-${trk.id}`}
        onClick={() => onSelectTrack?.(trk.id)}
        onDoubleClick={(e) => {
          if ((e.target as HTMLElement).closest('button, input, select, [role="slider"]')) return;
          e.stopPropagation();
          onSelectTrack?.(trk.id);
          onOpenTrackEditor?.(trk.id);
        }}
        className={`${stripWidthClass} h-full flex flex-col justify-between rounded-[7px] border transition-colors shrink-0 relative overflow-hidden cursor-pointer ${
          isSelected
            ? 'bg-[color-mix(in_srgb,var(--daw-accent)_9%,var(--daw-surface))] border-[var(--daw-accent)] shadow-[inset_0_0_0_1px_var(--daw-accent-ring)]'
            : 'bg-[var(--daw-well-bg)] border-[var(--daw-border)] hover:border-[var(--daw-border-strong)]'
        }`}
      >
        {/* Top Color Accent Strip + Track Number + Icon + Name */}
        <div className="shrink-0">
          <div className="h-[4px] w-full" style={{ backgroundColor: trackColor }} />
          <div className="px-1.5 pt-1 pb-0.5 flex items-center justify-between gap-1 border-b border-white/[0.06]">
            <span
              className={`px-1 py-[0.5px] rounded-[3px] text-[8px] font-bold tabular-nums shrink-0 ${
                isSelected ? 'text-stone-950' : 'bg-white/[0.08] text-[var(--daw-text)]'
              }`}
              style={isSelected ? { backgroundColor: trackColor } : undefined}
            >
              {isReturn ? trk.returnSlot || 'R' : isGroupTrack(trk) ? 'BUS' : chanNum}
            </span>
            <span className="truncate text-[9px] font-semibold text-[var(--daw-text)] flex-1 text-center">
              {trk.name}
            </span>
            <span style={{ color: trackColor }} className="shrink-0">
              <InstrumentSymbolIcon symbolId={symbolId} className="w-3 h-3" />
            </span>
          </div>
        </div>

        {/* Ableton Live Style I/O + Monitor Section */}
        {showAbletonIo && (
          <div
            className="px-1 py-0.5 space-y-0.5 border-b border-white/[0.06] bg-black/15 text-[7.5px] shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            {trk.type === 'audio' ? (
              <button
                type="button"
                data-testid={isSelected ? 'bottom-track-input-btn' : undefined}
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  setInputPopoverState((prev) =>
                    prev?.trackId === trk.id ? null : { trackId: trk.id, rect }
                  );
                }}
                className="w-full px-1 py-[1px] rounded-[3px] bg-black/35 border border-white/[0.08] hover:border-[var(--daw-accent)] text-[var(--daw-text-muted)] flex items-center justify-between gap-0.5 cursor-pointer truncate"
                title="Select Audio Input & Channel"
              >
                <Mic className="w-2.5 h-2.5 text-[#f43f5e] shrink-0" />
                <span className="truncate">{formatTrackInputLabel(trk.inputChannelMode || 'mono-left')}</span>
                <ChevronDown className="w-2 h-2 opacity-60 shrink-0" />
              </button>
            ) : (
              <div className="px-1 py-[1px] rounded-[3px] bg-black/25 border border-white/[0.06] text-[var(--daw-text-subtle)] flex items-center justify-between truncate">
                <span>{isReturn ? 'Return' : 'MIDI'}</span>
                <span className="text-[var(--daw-text-muted)]">{isReturn ? 'Sends' : 'All Ins'}</span>
              </div>
            )}

            {/* Monitor In | Auto | Off */}
            {!isReturn && (
              <div className="flex items-center gap-[1px] bg-black/35 p-[1px] rounded-[3px] border border-white/[0.07]">
                {(['in', 'auto', 'off'] as const).map((m) => {
                  const curMon = trk.inputMonitoring || 'auto';
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => onUpdateTrack?.(trk.id, { inputMonitoring: m })}
                      className={`flex-1 py-[0.5px] rounded-[2px] uppercase font-bold cursor-pointer transition-colors ${
                        curMon === m
                          ? 'bg-[var(--daw-accent)] text-stone-950'
                          : 'text-[var(--daw-text-subtle)] hover:text-white'
                      }`}
                    >
                      {m}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Audio To (Master / Group Bus) */}
            {!isReturn && (
              <select
                aria-label={`${trk.name} Output Target`}
                value={trk.outputTargetId || trk.groupId || 'master'}
                onChange={(e) =>
                  onUpdateTrack?.(trk.id, { outputTargetId: e.target.value })
                }
                className="w-full px-1 py-[1px] rounded-[3px] bg-black/40 border border-white/[0.08] text-[var(--daw-text-muted)] text-[7.5px] focus:outline-none focus:border-[var(--daw-accent)] cursor-pointer truncate"
                title={`Audio To: ${outputLabel}`}
              >
                <option value="master">To: Master</option>
                {allTracks
                  .filter((t) => t.id !== trk.id && (isGroupTrack(t) || isReturnTrack(t)))
                  .map((bus) => (
                    <option key={bus.id} value={bus.id}>
                      To: {bus.name}
                    </option>
                  ))}
              </select>
            )}
          </div>
        )}

        {/* Ableton Live Style Sends A/B Row */}
        {showAbletonSends && !isReturn && (
          <div
            className="px-1 py-0.5 flex items-center justify-around border-b border-white/[0.06] shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            <RotaryKnob
              label={sendTargetA ? `Snd ${sendTargetA.returnSlot || 'A'}` : 'Rev'}
              value={sendValA}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0}
              size={19}
              compact
              hideUnderText
              color="#38bdf8"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              modTrackId={trk.id}
              modTargetKey={sendTargetA ? `send:${sendTargetA.id}` : 'fx:reverbMix'}
              onChange={(val) => {
                if (sendTargetA) {
                  onUpdateTrack?.(trk.id, {
                    sends: {
                      ...(trk.sends || {}),
                      [sendTargetA.id]: {
                        level: val,
                        preFader: trk.sends?.[sendTargetA.id]?.preFader ?? false,
                      },
                    },
                  });
                } else {
                  onUpdateTrack?.(trk.id, { fx: { ...trk.fx, reverbMix: val } });
                }
              }}
            />
            <RotaryKnob
              label={sendTargetB ? `Snd ${sendTargetB.returnSlot || 'B'}` : 'Dly'}
              value={sendValB}
              min={0}
              max={1}
              step={0.01}
              defaultValue={0}
              size={19}
              compact
              hideUnderText
              color="#a78bfa"
              formatValue={(v) => `${Math.round(v * 100)}%`}
              modTrackId={trk.id}
              modTargetKey={sendTargetB ? `send:${sendTargetB.id}` : 'fx:delayMix'}
              onChange={(val) => {
                if (sendTargetB) {
                  onUpdateTrack?.(trk.id, {
                    sends: {
                      ...(trk.sends || {}),
                      [sendTargetB.id]: {
                        level: val,
                        preFader: trk.sends?.[sendTargetB.id]?.preFader ?? false,
                      },
                    },
                  });
                } else {
                  onUpdateTrack?.(trk.id, { fx: { ...trk.fx, delayMix: val } });
                }
              }}
            />
          </div>
        )}

        {/* Center Meter + Fader Bay (Ableton 60fps Dual Meter + FL Colored Fader Cap) */}
        <div className="flex-1 min-h-0 px-1 py-1 flex items-center justify-center gap-1.5">
          <div className="flex flex-col items-center justify-end gap-0.5">
            <LiveMixerStereoMeter
              track={trk}
              heightClass={meterFaderHeightClass}
              showDbBoxes={!isCompactMode}
            />
          </div>
          <div className="flex flex-col items-center justify-end gap-0.5">
            {!isCompactMode && (
              <span
                className="w-[34px] text-center px-0.5 py-[1px] rounded-[3px] bg-black/40 border border-white/[0.08] font-mono text-[8px] leading-tight text-[var(--daw-text)] tabular-nums"
                title="Channel Fader Gain (dB)"
              >
                {formatMixerDbReadout(trk.volume)}
              </span>
            )}
            <VerticalChannelFader
              value={trk.volume}
              defaultValue={0.85}
              color={trackColor}
              isSelected={isSelected}
              heightClass={meterFaderHeightClass}
              ariaLabel={`${trk.name} Mixer Fader`}
              onChange={(nextVol) => onUpdateTrack?.(trk.id, { volume: nextVol })}
            />
          </div>
        </div>

        {/* Bottom Core Strip Controls: Pan Dial + M / S / Arm */}
        <div
          className="px-1 py-1 border-t border-white/[0.06] flex items-center justify-between gap-1 shrink-0 bg-black/20"
          onClick={(e) => e.stopPropagation()}
        >
          <RotaryKnob
            label="Pan"
            value={trk.pan}
            min={-1}
            max={1}
            step={0.02}
            defaultValue={0}
            size={20}
            compact
            hideUnderText
            color="#38bdf8"
            formatValue={(v) => formatPanLabel(v)}
            modTrackId={trk.id}
            modTargetKey="track:pan"
            onChange={(val) => onUpdateTrack?.(trk.id, { pan: val })}
          />
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              data-testid={isSelected ? 'bottom-track-mute-btn' : undefined}
              onClick={() => onUpdateTrack?.(trk.id, { mute: !trk.mute })}
              className={`w-[18px] h-[18px] rounded-[3px] text-[8px] font-bold flex items-center justify-center border cursor-pointer transition-colors ${
                trk.mute
                  ? 'bg-red-500 border-red-400 text-white'
                  : 'bg-[#1b241f] border-[#57d99f]/45 text-[#86efac] hover:bg-[#233229]'
              }`}
              title={trk.mute ? 'Unmute Track' : 'Mute Track'}
            >
              M
            </button>
            <button
              type="button"
              data-testid={isSelected ? 'bottom-track-solo-btn' : undefined}
              onClick={() => onUpdateTrack?.(trk.id, { solo: !trk.solo })}
              className={`w-[18px] h-[18px] rounded-[3px] text-[8px] font-bold flex items-center justify-center border cursor-pointer transition-colors ${
                trk.solo
                  ? 'bg-blue-400 border-blue-300 text-stone-950'
                  : 'bg-[var(--daw-control-bg)] border-[var(--daw-border)] text-[var(--daw-text-muted)] hover:text-white'
              }`}
              title="Solo Track"
            >
              S
            </button>
            {!isReturn && (
              <button
                type="button"
                data-testid={isSelected && trk.type === 'audio' ? 'bottom-track-arm-btn' : undefined}
                onClick={() => onUpdateTrack?.(trk.id, { recordArmed: !trk.recordArmed })}
                className={`w-[18px] h-[18px] rounded-[3px] text-[8px] font-bold flex items-center justify-center border cursor-pointer transition-colors ${
                  trk.recordArmed
                    ? 'bg-[#e11d48] border-[#fb7185] text-white'
                    : 'bg-[var(--daw-control-bg)] border-[var(--daw-border)] text-[var(--daw-text-muted)] hover:text-rose-300'
                }`}
                title={trk.recordArmed ? 'Disarm Recording' : 'Arm Track Recording'}
              >
                ●
              </button>
            )}
          </div>
        </div>

        {/* FL Studio Strip Matrix Switches: Phase Ø, Swap L/R, Stereo Sep, Bypass All FX, Send Switch */}
        <div
          className="px-1 pb-1 pt-0.5 border-t border-white/[0.06] flex flex-col gap-1 shrink-0 bg-black/30"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between gap-0.5 text-[7.5px]">
            <button
              type="button"
              onClick={() => onUpdateTrack?.(trk.id, { phaseInvert: !trk.phaseInvert })}
              className={`px-1 py-[1px] rounded-[3px] border font-bold cursor-pointer ${
                trk.phaseInvert
                  ? 'bg-amber-400 border-amber-300 text-stone-950'
                  : 'bg-white/[0.04] border-white/[0.08] text-[var(--daw-text-subtle)] hover:text-white'
              }`}
              title="FL Strip: Invert Polarity / Phase (Ø)"
            >
              Ø
            </button>
            <button
              type="button"
              onClick={() => onUpdateTrack?.(trk.id, { swapStereo: !trk.swapStereo })}
              className={`px-1 py-[1px] rounded-[3px] border flex items-center justify-center cursor-pointer ${
                trk.swapStereo
                  ? 'bg-sky-400 border-sky-300 text-stone-950'
                  : 'bg-white/[0.04] border-white/[0.08] text-[var(--daw-text-subtle)] hover:text-white'
              }`}
              title="FL Strip: Swap Left & Right Stereo Channels"
            >
              <ArrowLeftRight className="w-2.5 h-2.5" />
            </button>
            <button
              type="button"
              onClick={() => onUpdateTrack?.(trk.id, { fxBypassed: !trk.fxBypassed })}
              className={`px-1 py-[1px] rounded-[3px] border flex items-center justify-center cursor-pointer ${
                trk.fxBypassed
                  ? 'bg-amber-500/80 border-amber-300 text-stone-950'
                  : 'bg-white/[0.04] border-white/[0.08] text-[#57d99f] hover:text-white'
              }`}
              title={trk.fxBypassed ? 'FX Bypassed — Click to Re-enable FX' : 'FX Active — Click to Disable All Insert FX'}
            >
              <Power className="w-2.5 h-2.5" />
            </button>
            <RotaryKnob
              label="Sep"
              value={trk.stereoSeparation ?? 0}
              min={-1}
              max={1}
              step={0.05}
              defaultValue={0}
              size={15}
              compact
              hideUnderText
              color="#a78bfa"
              formatValue={(v) => (v < -0.05 ? `${Math.round(-v * 100)}% Mono` : v > 0.05 ? `${Math.round(v * 100)}% Sep` : 'Orig')}
              onChange={(val) => onUpdateTrack?.(trk.id, { stereoSeparation: val })}
            />
          </div>

          {/* FL Interactive Send Routing Switch + Send Level Ring */}
          <div className="flex items-center justify-center gap-1 pt-0.5">
            {isSelected ? (
              <span
                className="inline-flex items-center gap-1 px-1.5 py-[1px] rounded-full bg-[#57d99f]/20 border border-[#57d99f]/50 text-[#57d99f] text-[7.5px] font-bold"
                title="Active Source Track — click another track's Send arrow (▲) to link audio send"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[#57d99f]" />
                <span>SRC</span>
              </span>
            ) : selectedTrack ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  data-testid={`mixer-send-link-${trk.id}`}
                  onClick={() => {
                    const nextSends = toggleTrackSendLink(selectedTrack.sends, trk.id, 0.45);
                    onUpdateTrack?.(selectedTrack.id, { sends: nextSends });
                  }}
                  className={`px-1.5 py-[1px] rounded-[4px] border text-[7.5px] font-bold cursor-pointer transition-colors ${
                    isReceivingSendFromSelected
                      ? 'bg-[#57d99f] border-[#57d99f] text-stone-950'
                      : 'bg-white/[0.04] border-white/[0.1] text-[var(--daw-text-subtle)] hover:text-[#57d99f] hover:border-[#57d99f]/60'
                  }`}
                  title={
                    isReceivingSendFromSelected
                      ? `Unlink send from ${selectedTrack.name} → ${trk.name}`
                      : `Route audio send from ${selectedTrack.name} → ${trk.name}`
                  }
                >
                  ▲ {isReceivingSendFromSelected ? `${Math.round(activeSendLevel * 100)}%` : 'Send'}
                </button>
                {isReceivingSendFromSelected && (
                  <RotaryKnob
                    label="Lvl"
                    value={activeSendLevel}
                    min={0.01}
                    max={1}
                    step={0.02}
                    defaultValue={0.45}
                    size={15}
                    compact
                    hideUnderText
                    color="#57d99f"
                    formatValue={(v) => `${Math.round(v * 100)}%`}
                    onChange={(val) =>
                      onUpdateTrack?.(selectedTrack.id, {
                        sends: {
                          ...(selectedTrack.sends || {}),
                          [trk.id]: {
                            level: val,
                            preFader: selectedTrack.sends?.[trk.id]?.preFader ?? false,
                          },
                        },
                      })
                    }
                  />
                )}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      data-testid="bottom-track-controls-bar"
      style={{ height: `${resolvedHeightPx}px` }}
      className="w-full bg-[var(--daw-surface-alt)] border-t border-[var(--daw-border)] flex flex-col text-[10px] font-mono shrink-0 select-none relative"
    >
      {/* Top Vertical Resize Handle */}
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize Hybrid Mixer height"
        onMouseDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          heightStartRef.current = { y: e.clientY, height: resolvedHeightPx };
          setIsResizingHeight(true);
        }}
        className="h-1.5 w-full bg-white/[0.03] hover:bg-[var(--daw-accent)] cursor-ns-resize flex items-center justify-center transition-colors group shrink-0"
        title="Drag vertically to resize Hybrid Mixer height"
      >
        <div className="w-14 h-[2px] rounded-full bg-white/20 group-hover:bg-stone-950" />
      </div>

      {/* Hybrid Mixer Toolbar (FL Studio Top Strip + Ableton Dock Switch) */}
      <div className="h-[28px] px-2.5 border-b border-[var(--daw-border)] bg-black/25 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0 overflow-x-auto no-scrollbar">
          {onToggleTrackControlsPlacement && (
            <button
              type="button"
              data-testid="bottom-controls-undock-btn"
              onClick={onToggleTrackControlsPlacement}
              className="px-2 py-0.5 rounded-[5px] bg-[var(--daw-control-bg)] border border-[var(--daw-border)] text-[var(--daw-text-muted)] hover:text-[var(--daw-accent)] hover:border-[var(--daw-accent)] cursor-pointer whitespace-nowrap"
              title="Move Track Controls back to Timeline Right Bay"
            >
              Timeline ↗
            </button>
          )}

          <span className="px-1.5 py-0.5 rounded bg-[var(--daw-accent-soft)] border border-[var(--daw-accent-ring)] text-[var(--daw-accent)] font-bold text-[9px] flex items-center gap-1 shrink-0">
            <Sliders className="w-2.5 h-2.5" />
            <span>Hybrid Mixer</span>
          </span>

          {/* FL-Style Mixer Layout Mode Selector */}
          <div className="flex items-center bg-black/40 p-[1.5px] rounded-[5px] border border-[var(--daw-border)] text-[8.5px] shrink-0">
            {(['mini', 'compact', 'studio', 'wide'] as MixerLayoutMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                data-testid={`mixer-layout-${mode}`}
                onClick={() => {
                  setCustomHeightPx(null);
                  setLayoutMode(mode);
                }}
                className={`px-1.5 py-[1px] rounded-[4px] capitalize cursor-pointer transition-colors ${
                  layoutMode === mode
                    ? 'bg-[var(--daw-accent)] text-stone-950 font-bold'
                    : 'text-[var(--daw-text-muted)] hover:text-white'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>

          {/* Add Tracks / Returns */}
          <div className="flex items-center gap-1 shrink-0">
            {onAddMidiTrack && (
              <button
                type="button"
                onClick={onAddMidiTrack}
                className="px-1.5 py-0.5 rounded-[5px] bg-[var(--daw-control-bg)] border border-[var(--daw-border)] hover:border-[var(--daw-accent)] text-[var(--daw-text-muted)] hover:text-[var(--daw-accent)] flex items-center gap-0.5 cursor-pointer whitespace-nowrap"
                title="Add Insert MIDI Track"
              >
                <Plus className="w-2.5 h-2.5" />
                <span>MIDI</span>
              </button>
            )}
            {onAddAudioTrack && (
              <button
                type="button"
                onClick={onAddAudioTrack}
                className="px-1.5 py-0.5 rounded-[5px] bg-[var(--daw-control-bg)] border border-[var(--daw-border)] hover:border-[var(--daw-accent)] text-[var(--daw-text-muted)] hover:text-[var(--daw-accent)] flex items-center gap-0.5 cursor-pointer whitespace-nowrap"
                title="Add Insert Audio Track"
              >
                <Plus className="w-2.5 h-2.5" />
                <span>Audio</span>
              </button>
            )}
            {onAddReturnTrack && (
              <button
                type="button"
                onClick={onAddReturnTrack}
                className="px-1.5 py-0.5 rounded-[5px] bg-sky-500/12 border border-sky-400/35 hover:border-sky-300 text-sky-300 flex items-center gap-0.5 cursor-pointer whitespace-nowrap"
                title="Add Return / Send Bus (A..L)"
              >
                <Plus className="w-2.5 h-2.5" />
                <span>Return</span>
              </button>
            )}
          </div>
        </div>

        {/* Right Toolbar Actions: Split Ch, Mix ^L, Toggle FX Inspector */}
        <div className="flex items-center gap-1.5 shrink-0">
          {onSplitTrackByChannel && selectedTrack && (selectedTrack.notes?.length || 0) > 0 && (
            <button
              type="button"
              data-testid="bottom-split-channel-btn"
              onClick={() => onSplitTrackByChannel(selectedTrack.id)}
              className="px-2 py-0.5 rounded-[5px] bg-[var(--daw-control-bg)] border border-[var(--daw-border)] hover:border-[var(--daw-accent)] text-[var(--daw-text-muted)] hover:text-[var(--daw-accent)] font-semibold cursor-pointer whitespace-nowrap"
            >
              Split Ch
            </button>
          )}
          {onAutoRouteTrackMixer && selectedTrack && (
            <button
              type="button"
              data-testid="bottom-auto-route-btn"
              onClick={() => onAutoRouteTrackMixer(selectedTrack.id)}
              className="px-2 py-0.5 rounded-[5px] bg-[var(--daw-control-bg)] border border-[var(--daw-border)] hover:border-[var(--daw-accent)] text-[var(--daw-text-muted)] hover:text-[var(--daw-accent)] font-semibold cursor-pointer whitespace-nowrap"
              title="Instant Mixer Auto-Route (Ctrl+L)"
            >
              Mix ^L
            </button>
          )}
          <button
            type="button"
            data-testid="mixer-toggle-fx-inspector-btn"
            aria-pressed={showFxInspector}
            onClick={() => setShowFxInspector((v) => !v)}
            className={`px-2 py-0.5 rounded-[5px] border flex items-center gap-1 font-semibold cursor-pointer whitespace-nowrap transition-colors ${
              showFxInspector
                ? 'bg-[var(--daw-accent-soft)] border-[var(--daw-accent)] text-[var(--daw-accent)]'
                : 'bg-[var(--daw-control-bg)] border-[var(--daw-border)] text-[var(--daw-text-muted)] hover:text-white'
            }`}
            title="Show/Hide Right-Side FL-Style Track FX & EQ Inspector Panel"
          >
            <PanelRight className="w-3 h-3" />
            <span>FX Panel</span>
          </button>
        </div>
      </div>

      {/* Main Console Body: Left Dock (Master & Returns) | Insert Strips + Send Cables | FL FX Inspector */}
      <div className="flex-1 min-h-0 flex items-stretch overflow-hidden">
        {/* Scrollable Mixer Strips + SVG Send Link Cables */}
        <div
          ref={stripsContainerRef}
          onScroll={recomputeSendCables}
          className="flex-1 min-w-0 flex items-stretch gap-1.5 p-1.5 overflow-x-auto overflow-y-hidden relative no-scrollbar"
        >
          {/* SVG Send & Routing Cable Overlay (FL Studio Style Bottom Link Curves) */}
          {cablePaths.length > 0 && (
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 w-full h-full z-20 overflow-visible"
            >
              <defs>
                <filter id="mixer-cable-glow" x="-20%" y="-20%" width="140%" height="140%">
                  <feGaussianBlur stdDeviation="1.6" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>
              {cablePaths.map((cable) => (
                <path
                  key={cable.key}
                  d={cable.d}
                  fill="none"
                  stroke={cable.color}
                  strokeWidth={Math.max(1.2, 1.2 + cable.level * 1.3)}
                  strokeOpacity={0.55 + cable.level * 0.4}
                  filter="url(#mixer-cable-glow)"
                />
              ))}
            </svg>
          )}

          {/* LEFT DOCK: MASTER BUS + RETURN BUSES */}
          <div className="flex items-stretch gap-1.5 shrink-0 pr-1.5 border-r-2 border-white/[0.12]">
            {/* Master Strip */}
            <div
              ref={(el) => {
                if (el) stripAnchorRefs.current.set('master', el);
                else stripAnchorRefs.current.delete('master');
              }}
              data-testid="bottom-track-tab-master"
              onClick={onSelectMaster}
              className={`${
                layoutMode === 'wide' ? 'w-[104px]' : 'w-[88px]'
              } h-full flex flex-col justify-between rounded-[7px] border shrink-0 relative overflow-hidden cursor-pointer transition-colors ${
                isMasterSelected
                  ? 'bg-[color-mix(in_srgb,var(--daw-accent)_12%,var(--daw-surface))] border-[var(--daw-accent)]'
                  : 'bg-[#121916] border-white/[0.14] hover:border-[var(--daw-accent)]/60'
              }`}
            >
              <div className="h-[4px] w-full bg-[var(--daw-accent)]" />
              <div className="px-1.5 py-0.5 flex items-center justify-between border-b border-white/[0.08]">
                <span className="px-1 py-[0.5px] rounded-[3px] bg-[var(--daw-accent)] text-stone-950 font-bold text-[8px]">
                  M
                </span>
                <span className="font-bold text-[9.5px] text-[var(--daw-text)] truncate">Master</span>
              </div>

              <div className="flex-1 min-h-0 px-1 py-1 flex items-center justify-center gap-1.5">
                <LiveMixerStereoMeter
                  isMaster
                  heightClass={meterFaderHeightClass}
                  showDbBoxes={!isCompactMode}
                />
                <div className="flex flex-col items-center justify-end gap-0.5">
                  {!isCompactMode && (
                    <span className="w-[34px] text-center px-0.5 py-[1px] rounded-[3px] bg-black/50 border border-white/[0.1] font-mono text-[8px] leading-tight text-[var(--daw-accent)] tabular-nums">
                      {formatMixerDbReadout(masterVolume)}
                    </span>
                  )}
                  <VerticalChannelFader
                    value={masterVolume}
                    defaultValue={0.85}
                    color="#57d99f"
                    isSelected={isMasterSelected}
                    heightClass={meterFaderHeightClass}
                    ariaLabel="Master Volume"
                    onChange={(nextVol) => onMasterVolumeChange?.(nextVol)}
                  />
                </div>
              </div>

              {/* Master Quick EQ & Limiter Buttons */}
              <div
                className="px-1 py-1 border-t border-white/[0.08] flex items-center justify-between gap-1 bg-black/25 shrink-0"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => onOpenAbleEqPro?.('master')}
                  className="flex-1 py-0.5 rounded-[3px] bg-white/[0.06] hover:bg-[var(--daw-accent)] hover:text-stone-950 text-[8px] font-bold cursor-pointer transition-colors"
                  title="Open Master 24-Band AbleEQ Pro"
                >
                  EQ
                </button>
                <button
                  type="button"
                  onClick={() => onOpenMasterLimiter?.()}
                  className="flex-1 py-0.5 rounded-[3px] bg-white/[0.06] hover:bg-amber-400 hover:text-stone-950 text-[8px] font-bold cursor-pointer transition-colors"
                  title="Open Master True-Peak Limiter & Soft Clipper"
                >
                  LIM
                </button>
              </div>
            </div>

            {/* Docked Return Buses */}
            {leftDockReturns.map((retTrack, idx) =>
              renderTrackStrip(retTrack, idx, isReturnTrack(retTrack))
            )}
          </div>

          {/* CENTER SCROLLABLE INSERT TRACKS */}
          <div className="flex items-stretch gap-1.5 shrink-0">
            {middleInserts.map((trk, idx) => renderTrackStrip(trk, idx, false))}
          </div>

          {/* RIGHT DOCKED TRACKS (If any pinned right) */}
          {rightDockTracks.length > 0 && (
            <div className="flex items-stretch gap-1.5 shrink-0 pl-1.5 border-l-2 border-white/[0.12]">
              {rightDockTracks.map((trk, idx) => renderTrackStrip(trk, idx, false))}
            </div>
          )}
        </div>

        {/* FL STUDIO RIGHT-SIDE FX & TRACK PROPERTIES INSPECTOR */}
        {showFxInspector && (
          <>
            {/* Horizontal Width Resize Handle */}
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
              className="w-1.5 h-full flex items-center justify-center cursor-ew-resize shrink-0 group border-l border-[var(--daw-border)] hover:bg-[var(--daw-accent)]/25 transition-colors"
              title="Drag left or right to resize Mixer FX Inspector width"
            >
              <div
                className={`w-[2px] h-10 rounded-full transition-colors ${
                  isResizingSide ? 'bg-[var(--daw-accent)]' : 'bg-white/15 group-hover:bg-[var(--daw-accent)]'
                }`}
              />
            </div>

            <div
              data-testid="bottom-track-inspector"
              style={{ width: `${inspectorWidth}px` }}
              className="h-full bg-black/25 flex flex-col justify-between shrink-0 overflow-hidden"
            >
              {/* Inspector Header: Track + Pre/Post FX + Audio Input + PDC */}
              <div className="px-2 py-1 border-b border-white/[0.08] flex items-center justify-between gap-1.5 bg-white/[0.02] shrink-0">
                <div className="flex items-center gap-1 min-w-0">
                  {selectedTrack && !isMasterSelected && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateTrack?.(selectedTrack.id, {
                          prePostRecording:
                            selectedTrack.prePostRecording === 'post' ? 'pre' : 'post',
                        })
                      }
                      className={`px-1 py-[1px] rounded text-[7.5px] font-bold border cursor-pointer shrink-0 ${
                        selectedTrack.prePostRecording === 'post'
                          ? 'bg-amber-400/20 border-amber-400/50 text-amber-300'
                          : 'bg-white/[0.06] border-white/[0.12] text-[var(--daw-text-muted)]'
                      }`}
                      title="Toggle Pre-FX / Post-FX Recording Tap"
                    >
                      {selectedTrack.prePostRecording === 'post' ? 'POST' : 'PRE'}
                    </button>
                  )}
                  <span className="font-bold text-[9.5px] text-[var(--daw-text)] truncate">
                    {isMasterSelected
                      ? 'Master Bus FX'
                      : selectedTrack
                      ? selectedTrack.name
                      : 'No Track'}
                  </span>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {selectedTrack && !isMasterSelected && selectedTrack.type === 'audio' && (
                    <button
                      type="button"
                      onClick={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        setInputPopoverState((prev) =>
                          prev?.trackId === selectedTrack.id ? null : { trackId: selectedTrack.id, rect }
                        );
                      }}
                      className="px-1.5 py-[1px] rounded bg-white/[0.06] border border-white/[0.1] hover:border-[var(--daw-accent)] text-[8px] text-[var(--daw-text-muted)] flex items-center gap-0.5 cursor-pointer"
                      title="Configure Audio Input Device"
                    >
                      <Mic className="w-2.5 h-2.5 text-[#f43f5e]" />
                      <span>{formatTrackInputLabel(selectedTrack.inputChannelMode || 'mono-left')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenAbleEqPro?.(inspectorTargetId)}
                    className="px-1.5 py-[1px] rounded bg-[#57d99f]/15 border border-[#57d99f]/45 text-[#57d99f] hover:bg-[#57d99f] hover:text-stone-950 text-[8px] font-bold cursor-pointer transition-colors"
                    title="Open 24-Band AbleEQ Pro Equalizer"
                  >
                    + EQ
                  </button>
                </div>
              </div>

              {/* Middle Split: Insert FX Slots (Slots 1..6) + Track Properties EQ */}
              <div className="flex-1 min-h-0 flex flex-col overflow-y-auto p-1.5 gap-1.5 no-scrollbar">
                {/* Insert FX Slot Stack */}
                <div className="space-y-0.5">
                  {Array.from({ length: Math.max(4, Math.min(8, inspectedCards.length + 1)) }).map(
                    (_, slotIdx) => {
                      const card = inspectedCards[slotIdx];
                      if (!card) {
                        return (
                          <div
                            key={`empty-slot-${slotIdx}`}
                            className="h-[20px] px-1.5 rounded-[4px] bg-white/[0.025] border border-white/[0.05] flex items-center justify-between text-[8px] text-[var(--daw-text-subtle)]"
                          >
                            <span>Slot {slotIdx + 1}</span>
                            {slotIdx === inspectedCards.length && onAddMasterFxToTarget && (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => onAddMasterFxToTarget(inspectorTargetId, 'parametric_eq')}
                                  className="px-1 rounded bg-white/[0.05] hover:text-[#57d99f] cursor-pointer"
                                >
                                  +EQ
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onAddMasterFxToTarget(inspectorTargetId, 'dynamic_compressor')}
                                  className="px-1 rounded bg-white/[0.05] hover:text-[#57d99f] cursor-pointer"
                                >
                                  +Comp
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onAddMasterFxToTarget(inspectorTargetId, 'algorithmic_reverb')}
                                  className="px-1 rounded bg-white/[0.05] hover:text-[#57d99f] cursor-pointer"
                                >
                                  +Rev
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      }

                      const fxName = getMasterFxCatalogItem(card.effectId)?.name || card.effectId;
                      return (
                        <div
                          key={card.instanceId}
                          className={`h-[22px] px-1.5 rounded-[4px] border flex items-center justify-between gap-1.5 text-[8.5px] ${
                            card.enabled
                              ? 'bg-white/[0.06] border-white/[0.12] text-[var(--daw-text)]'
                              : 'bg-black/30 border-white/[0.05] text-[var(--daw-text-subtle)] line-through'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              if (card.effectId === 'parametric_eq') {
                                onOpenAbleEqPro?.(inspectorTargetId);
                              } else if (!isMasterSelected && selectedTrack) {
                                onInspectTrackFx?.(selectedTrack.id, card.instanceId);
                              }
                            }}
                            className="flex-1 text-left truncate hover:text-[#57d99f] cursor-pointer font-medium"
                            title={`Click to open ${fxName}`}
                          >
                            {slotIdx + 1}. {fxName}
                          </button>
                          <RotaryKnob
                            label="Mix"
                            value={card.mix ?? 100}
                            min={0}
                            max={100}
                            step={1}
                            defaultValue={100}
                            size={15}
                            compact
                            hideUnderText
                            color="#57d99f"
                            formatValue={(v) => `${Math.round(v)}%`}
                            onChange={(val) =>
                              onUpdateMasterFxCardMix?.(inspectorTargetId, card.instanceId, val)
                            }
                          />
                          <button
                            type="button"
                            onClick={() =>
                              onToggleMasterFxCard?.(inspectorTargetId, card.instanceId)
                            }
                            className={`w-2.5 h-2.5 rounded-full border cursor-pointer shrink-0 ${
                              card.enabled
                                ? 'bg-[#57d99f] border-[#9ef0ca] shadow-[0_0_6px_rgba(87,217,159,0.65)]'
                                : 'bg-black/60 border-white/20'
                            }`}
                            title={card.enabled ? `Bypass ${fxName}` : `Enable ${fxName}`}
                          />
                        </div>
                      );
                    }
                  )}
                </div>

                {/* FL Studio Track Properties Mini 3-Band EQ Curve + Quick Tone Sliders */}
                {selectedTrack && !isMasterSelected && (
                  <div className="rounded-[6px] bg-black/35 border border-white/[0.08] p-1.5 flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenAbleEqPro?.(selectedTrack.id)}
                      className="flex-1 h-[46px] rounded-[4px] bg-[#0c110e] border border-white/[0.08] hover:border-[#57d99f]/55 relative overflow-hidden cursor-pointer group"
                      title="Track EQ Curve Preview — Click to open full 24-Band AbleEQ Pro"
                    >
                      <svg viewBox="0 0 120 40" className="w-full h-full">
                        <line x1="0" y1="20" x2="120" y2="20" stroke="rgba(255,255,255,0.1)" strokeDasharray="2 2" />
                        {(() => {
                          const lo = selectedTrack.fx?.lowShelfGainDb ?? 0;
                          const hi = selectedTrack.fx?.highShelfGainDb ?? 0;
                          const lpf = selectedTrack.fx?.filterCutoff ?? 16000;
                          const lpfX = Math.max(40, Math.min(118, (Math.log10(Math.max(80, lpf)) - 1.9) * 50));
                          const yLo = 20 - lo * 1.1;
                          const yHi = 20 - hi * 1.1;
                          return (
                            <path
                              d={`M 0 ${yLo} C 26 ${yLo}, 45 20, 62 20 C 82 20, ${lpfX - 10} ${yHi}, ${lpfX} ${yHi} L 120 ${lpf < 8000 ? 38 : yHi}`}
                              fill="none"
                              stroke="#57d99f"
                              strokeWidth="1.6"
                            />
                          );
                        })()}
                      </svg>
                      <span className="absolute bottom-0.5 right-1 text-[7px] text-[#7f9489] group-hover:text-[#57d99f] flex items-center gap-0.5">
                        <Sparkles className="w-2 h-2" />
                        <span>AbleEQ</span>
                      </span>
                    </button>

                    {/* 3 Quick Tone Knobs (Lo Shelf, Filter Cutoff, Hi Shelf) */}
                    <div className="flex items-center gap-1 shrink-0">
                      <RotaryKnob
                        label="Lo"
                        value={selectedTrack.fx?.lowShelfGainDb ?? 0}
                        min={-12}
                        max={12}
                        step={0.5}
                        defaultValue={0}
                        size={19}
                        compact
                        hideUnderText
                        color="#9be28f"
                        formatValue={(v) => `${v > 0 ? '+' : ''}${v.toFixed(1)} dB`}
                        onChange={(val) =>
                          onUpdateTrack?.(selectedTrack.id, {
                            fx: { ...selectedTrack.fx, lowShelfGainDb: val },
                          })
                        }
                      />
                      <RotaryKnob
                        label="Cut"
                        value={selectedTrack.fx?.filterCutoff ?? 16000}
                        min={120}
                        max={18000}
                        step={50}
                        defaultValue={16000}
                        size={19}
                        compact
                        hideUnderText
                        color="#38bdf8"
                        formatValue={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}Hz`)}
                        onChange={(val) =>
                          onUpdateTrack?.(selectedTrack.id, {
                            fx: { ...selectedTrack.fx, filterCutoff: val },
                          })
                        }
                      />
                      <RotaryKnob
                        label="Hi"
                        value={selectedTrack.fx?.highShelfGainDb ?? 0}
                        min={-12}
                        max={12}
                        step={0.5}
                        defaultValue={0}
                        size={19}
                        compact
                        hideUnderText
                        color="#a78bfa"
                        formatValue={(v) => `${v > 0 ? '+' : ''}${v.toFixed(1)} dB`}
                        onChange={(val) =>
                          onUpdateTrack?.(selectedTrack.id, {
                            fx: { ...selectedTrack.fx, highShelfGainDb: val },
                          })
                        }
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Inspector Footer: PDC Latency & Output Bus */}
              <div className="px-2 py-1 border-t border-white/[0.08] bg-black/30 flex items-center justify-between gap-2 text-[8px] text-[var(--daw-text-muted)] shrink-0">
                <span className="flex items-center gap-1 tabular-nums" title="Plugin Delay Compensation Offset">
                  <Clock className="w-2.5 h-2.5 text-sky-400" />
                  <span>PDC {selectedTrack?.inputLatencyMs ?? 0} ms</span>
                </span>
                <span className="flex items-center gap-1 truncate">
                  <Layers className="w-2.5 h-2.5 text-[#57d99f]" />
                  <span className="truncate">
                    Out:{' '}
                    {isMasterSelected
                      ? 'Audio Interface'
                      : selectedTrack?.outputTargetId && selectedTrack.outputTargetId !== 'master'
                      ? allTracks.find((t) => t.id === selectedTrack.outputTargetId)?.name || 'Bus'
                      : 'Master'}
                  </span>
                </span>
              </div>
            </div>
          </>
        )}
      </div>

      {inputPopoverState && inputPopoverTrack && onUpdateTrack && (
        <TrackInputPopover
          track={inputPopoverTrack}
          anchorRect={inputPopoverState.rect}
          onUpdateTrack={onUpdateTrack}
          onClose={() => setInputPopoverState(null)}
        />
      )}
    </div>
  );
};
