import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Activity,
  ArrowLeftRight,
  ChevronDown,
  Clock,
  FileText,
  GripHorizontal,
  Headphones,
  Layers,
  Maximize2,
  Mic,
  Minimize2,
  PanelBottom,
  PanelRight,
  Pin,
  Plus,
  Power,
  Sliders,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import { AudioEngine } from '../audio/AudioEngine';
import type {
  ChannelStripPreset,
  CrossfaderAssign,
  MasterControlRoomState,
  MasterFxChainNode,
  MixerSnapshot,
  MixerViewMatrixState,
  MixerWidthMode,
  ProjectState,
  Track,
  VcaGroup,
} from '../types/daw';
import { clampBottomInspectorWidth } from '../utils/workspaceLayoutMath';
import {
  computeAdaptiveMixerDensity,
  faderNormalizedToGain,
  formatMixerDbReadout,
  gainToFaderNormalized,
  MixerLayoutMode,
} from '../utils/mixerRoutingMath';
import { formatPanLabel } from '../utils/trackMetering';
import { formatTrackInputLabel } from '../utils/liveRecordingMath';
import { isGroupTrack, isReturnTrack } from '../utils/trackGrouping';
import {
  createDefaultMasterControlRoom,
  createDefaultMixerViewMatrix,
  createDefaultVcaGroups,
} from '../utils/defaults';
import {
  applyFlRoutingAction,
  applyMixerSnapshot,
  captureMixerSnapshot,
  createDefaultConsoleEq,
  filterTracksForSpill,
  FlRoutingAction,
  getFlLinkStatus,
  reorderFxChainSlot,
} from '../utils/ableConsolePro';
import { InstrumentSymbolIcon } from './InstrumentSymbolIcon';
import { deriveTrackVisualTokens, resolveTrackSymbolId } from '../utils/trackAppearance';
import { LiveMixerStereoMeter } from './LiveEngineMeters';
import { RotaryKnob } from './RotaryKnob';
import { TrackInputPopover } from './TrackInputPopover';
import { isResetModifierClick } from '../utils/parameterControl';
import {
  createInitialDragWiggleState,
  decayDragWiggleState,
  DragWigglePhysicsState,
  formatDragWiggleTransform,
  stepDragWiggleState,
} from '../utils/dragWiggleMath';
import {
  AbleConsoleRoutingCanvas,
  AbleConsoleRoutingContextMenu,
  RoutingContextMenuState,
  RoutingDragState,
} from './AbleConsoleRoutingCanvas';
import {
  AbleConsoleStripFxStack,
  FX_DRAG_MIME,
} from './AbleConsoleStripFxStack';
import {
  AbleConsoleControlRoom,
  AbleConsoleCrossfaderBar,
} from './AbleConsoleControlRoom';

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
  isFloating?: boolean;
  onToggleFloating?: () => void;
  isMixerMinimized?: boolean;
  onToggleMixerMinimized?: () => void;
  onCloseMixer?: () => void;
  // AbleConsole Pro optional state & callbacks
  vcaGroups?: VcaGroup[];
  vcaGroupsSuspended?: boolean;
  spilledBusId?: string | null;
  faderFlipBusId?: string | null;
  crossfaderPosition?: number;
  mixerViewMatrix?: MixerViewMatrixState;
  mixerSnapshots?: MixerSnapshot[];
  activeMixerSnapshotId?: string | null;
  channelStripPresets?: ChannelStripPreset[];
  masterControlRoom?: MasterControlRoomState;
  selectedTrackIds?: string[];
  onUpdateProjectConsole?: (updates: Partial<ProjectState>, undoLabel?: string) => void;
  onAutoRouteTracksSequential?: () => void;
  onReorderTrackFx?: (targetId: 'master' | string, fromIdx: number, toIdx: number) => void;
  onCopyFxToTrack?: (sourceTargetId: 'master' | string, instanceId: string, destTargetId: 'master' | string) => void;
}

const INSPECTOR_WIDTH_KEY = 'ablemini_bottom_inspector_width_px';
const MIXER_LAYOUT_KEY = 'ablemini_hybrid_mixer_layout';
const MIXER_SHOW_FX_KEY = 'ablemini_hybrid_mixer_show_fx';

const DEFAULT_HEIGHT_BY_MODE: Record<MixerLayoutMode, number> = {
  mini: 46,
  compact: 266,
  studio: 330,
  wide: 370,
};

const STRIP_WIDTH_PX: Record<MixerWidthMode, number> = {
  compact: 76,
  standard: 94,
  wide: 114,
};

/**
 * Studio-Grade Vertical Fader Rail with dB scale marks, unity snap, Fader Flip & Relative Trim modes.
 */
const VerticalChannelFader: React.FC<{
  value: number;
  min?: number;
  max?: number;
  defaultValue?: number;
  color: string;
  isSelected?: boolean;
  isFlipOrTrim?: boolean;
  heightClass?: string;
  heightPx?: number;
  ariaLabel: string;
  onChange: (nextVal: number) => void;
}> = React.memo(
  ({
    value,
    min = 0,
    max = 1.2,
    defaultValue = 0.85,
    color,
    isSelected = false,
    isFlipOrTrim = false,
    heightClass = 'h-[104px]',
    heightPx,
    ariaLabel,
    onChange,
  }) => {
    const railRef = useRef<HTMLDivElement | null>(null);
    const [isDragging, setIsDragging] = useState(false);

    const isBipolarTrim = min < 0;
    const norm = isBipolarTrim
      ? Math.max(0, Math.min(1, (value - min) / Math.max(0.001, max - min)))
      : gainToFaderNormalized(value);
    const unityNorm = isBipolarTrim ? 0.5 : gainToFaderNormalized(1.0);

    const updateFromClientY = useCallback(
      (clientY: number, fine: boolean) => {
        const rect = railRef.current?.getBoundingClientRect();
        if (!rect || rect.height <= 4) return;
        const ratio = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / rect.height));
        if (isBipolarTrim) {
          const raw = min + ratio * (max - min);
          const next = fine ? value + (raw - value) * 0.25 : raw;
          onChange(Math.max(min, Math.min(max, Number(next.toFixed(1)))));
        } else {
          const rawGain = faderNormalizedToGain(ratio);
          const scaled =
            max > 1.2
              ? Math.max(min, Math.min(max, Number((ratio * max).toFixed(2))))
              : Math.max(min, Math.min(max, rawGain));
          const next = fine ? value + (scaled - value) * 0.25 : scaled;
          onChange(Math.max(min, Math.min(max, Number(next.toFixed(3)))));
        }
      },
      [isBipolarTrim, max, min, onChange, value]
    );

    const showScale = !heightPx || heightPx >= 60;

    return (
      <div
        className={`relative flex items-center gap-1 select-none ${heightPx ? '' : heightClass} shrink-0`}
        style={heightPx ? { height: `${heightPx}px` } : undefined}
      >
        {showScale && (
        <div className="h-full flex flex-col justify-between items-end pr-0.5 text-[6px] leading-none font-mono text-[var(--daw-text-subtle)] tabular-nums pointer-events-none">
          {isBipolarTrim ? (
            <>
              <span>+12</span>
              <span>+6</span>
              <span className="text-[var(--daw-text-muted)] font-bold">0</span>
              <span>-6</span>
              <span>-12</span>
            </>
          ) : (
            <>
              <span>+6</span>
              <span className="text-[var(--daw-text-muted)] font-bold">0</span>
              <span>-6</span>
              <span>-12</span>
              <span>-24</span>
              <span>-48</span>
            </>
          )}
        </div>
        )}

        <div
          ref={railRef}
          role="slider"
          tabIndex={0}
          aria-label={ariaLabel}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={Number(value.toFixed(2))}
          onPointerDown={(e) => {
            e.stopPropagation();
            if (isResetModifierClick(e)) {
              onChange(defaultValue);
              return;
            }
            e.currentTarget.setPointerCapture(e.pointerId);
            setIsDragging(true);
            updateFromClientY(e.clientY, e.shiftKey);
          }}
          onPointerMove={(e) => {
            if (!isDragging) return;
            updateFromClientY(e.clientY, e.shiftKey);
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
            if (isBipolarTrim) {
              onChange(0);
            } else {
              onChange(Math.abs(value - 1.0) < 0.02 ? defaultValue : 1.0);
            }
          }}
          onKeyDown={(e) => {
            const step = isBipolarTrim ? 0.5 : 0.03;
            if (e.key === 'ArrowUp') {
              e.preventDefault();
              onChange(Math.min(max, Number((value + step).toFixed(2))));
            } else if (e.key === 'ArrowDown') {
              e.preventDefault();
              onChange(Math.max(min, Number((value - step).toFixed(2))));
            }
          }}
          title="Drag vertically (Shift for fine) · Double-click for 0 dB · Ctrl+Click reset"
          className="relative w-5 h-full flex items-center justify-center cursor-ns-resize touch-none"
        >
          <div className="w-[3px] h-full rounded-full bg-black/65 border border-white/[0.1] relative overflow-hidden">
            <div
              className="absolute left-0 right-0 bottom-0 opacity-75 transition-none"
              style={{ height: `${norm * 100}%`, backgroundColor: color }}
            />
          </div>
          <div
            className="absolute left-0.5 right-0.5 h-[1px] bg-white/30 pointer-events-none"
            style={{ bottom: `${unityNorm * 100}%` }}
          />
          <div
            className={`absolute left-0 right-0 h-[11px] rounded-[2.5px] border shadow-[0_2px_6px_rgba(0,0,0,0.65)] pointer-events-none flex items-center justify-center translate-y-1/2 ${
              isDragging || isSelected || isFlipOrTrim
                ? 'border-white/55'
                : 'border-white/25'
            }`}
            style={{
              bottom: `${norm * 100}%`,
              background:
                isSelected || isFlipOrTrim
                  ? `linear-gradient(180deg, ${color}, color-mix(in srgb, ${color} 68%, #0c120f))`
                  : 'linear-gradient(180deg, #9aa8a0 0%, #58655e 48%, #85948c 100%)',
            }}
          >
            <div className="w-3 h-[1.5px] bg-black/65 rounded-full" />
          </div>
        </div>
      </div>
    );
  }
);

/**
 * Auto-mirroring "Current" Utility Strip: always mirrors the currently selected track
 * with a live 60fps time-domain oscilloscope/spectrum strip + quick telemetry.
 */
const CurrentUtilityTrackStrip: React.FC<{
  track?: Track;
  widthPx: number;
  heightClass: string;
  heightPx?: number;
  showOscilloscope?: boolean;
  showAnalyzeButton?: boolean;
  meterMode: 'led' | 'waveform';
  onOpenAbleEqPro?: (targetId: 'master' | string) => void;
}> = React.memo(({ track, widthPx, heightClass, heightPx, showOscilloscope = true, showAnalyzeButton = true, meterMode, onOpenAbleEqPro }) => {
  const scopeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sampleBufRef = useRef<Float32Array<ArrayBuffer>>(new Float32Array(256));

  useEffect(() => {
    let rafId = 0;
    const engine = AudioEngine.getInstance();
    const renderScope = () => {
      const canvas = scopeCanvasRef.current;
      if (canvas && track && engine.getContext()) {
        const rect = canvas.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;
        const w = Math.max(20, Math.round(rect.width * dpr));
        const h = Math.max(20, Math.round(rect.height * dpr));
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, w, h);

          // Recessed gradient well
          const wellGrad = ctx.createLinearGradient(0, 0, 0, h);
          wellGrad.addColorStop(0, 'rgba(7, 10, 12, 0.78)');
          wellGrad.addColorStop(1, 'rgba(13, 17, 19, 0.56)');
          ctx.fillStyle = wellGrad;
          ctx.fillRect(0, 0, w, h);

          const ok = engine.readTrackMeterTimeDomain(track.id, sampleBufRef.current);
          const midY = h * 0.5;

          // Subtle dotted center baseline
          ctx.save();
          ctx.strokeStyle = 'rgba(255,255,255,0.09)';
          ctx.lineWidth = Math.max(1, dpr * 0.7);
          ctx.setLineDash([2 * dpr, 3 * dpr]);
          ctx.beginPath();
          ctx.moveTo(0, midY);
          ctx.lineTo(w, midY);
          ctx.stroke();
          ctx.restore();

          if (ok) {
            const buf = sampleBufRef.current;
            const color = track.color || '#57d99f';
            const ptsCount = Math.min(64, buf.length);
            const pts: Array<{ x: number; y: number }> = [];
            for (let i = 0; i < ptsCount; i++) {
              const idx = Math.floor((i / Math.max(1, ptsCount - 1)) * (buf.length - 1));
              pts.push({
                x: (i / Math.max(1, ptsCount - 1)) * w,
                y: midY - Math.max(-1, Math.min(1, buf[idx])) * (h * 0.40),
              });
            }

            const traceCurve = () => {
              ctx.beginPath();
              ctx.moveTo(pts[0].x, pts[0].y);
              for (let i = 1; i < pts.length - 1; i++) {
                const mx = (pts[i].x + pts[i + 1].x) * 0.5;
                const my = (pts[i].y + pts[i + 1].y) * 0.5;
                ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
              }
              ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
            };

            // Soft area fill fading toward baseline
            ctx.save();
            traceCurve();
            ctx.lineTo(w, midY);
            ctx.lineTo(0, midY);
            ctx.closePath();
            const fg = ctx.createLinearGradient(0, 0, 0, h);
            fg.addColorStop(0, color);
            fg.addColorStop(0.5, 'rgba(0,0,0,0)');
            fg.addColorStop(1, color);
            ctx.globalAlpha = 0.22;
            ctx.fillStyle = fg;
            ctx.fill();
            ctx.restore();

            // Ambient halo stroke
            ctx.save();
            ctx.strokeStyle = color;
            ctx.lineWidth = Math.max(2.2, dpr * 2.8);
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.globalAlpha = 0.18;
            traceCurve();
            ctx.stroke();
            ctx.restore();

            // Crisp core line
            ctx.save();
            ctx.strokeStyle = color;
            ctx.lineWidth = Math.max(1.1, dpr * 1.25);
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.globalAlpha = 0.95;
            traceCurve();
            ctx.stroke();
            ctx.restore();
          }
        }
      }
      rafId = requestAnimationFrame(renderScope);
    };
    rafId = requestAnimationFrame(renderScope);
    return () => cancelAnimationFrame(rafId);
  }, [track]);

  const accent = track?.color || '#57d99f';

  return (
    <div
      style={{ width: `${widthPx}px` }}
      className="h-full flex flex-col justify-between rounded-[7px] bg-[#0e1412]/70 backdrop-blur-md border border-black/35 shrink-0 relative overflow-hidden select-none"
      title="FL-Style Current Track Monitor — automatically mirrors the focused channel"
    >
      <div className="h-[3px] w-full opacity-85" style={{ backgroundColor: accent }} />
      <div className="px-1.5 pt-1 pb-0.5 flex items-center justify-between gap-1 border-b border-black/25">
        <span className="text-[7.5px] font-bold text-[#57d99f] tracking-wider uppercase">
          ✦ Current
        </span>
        <span className="text-[7.5px] text-[var(--daw-text-subtle)] truncate max-w-[44px]">
          {track ? track.name : '—'}
        </span>
      </div>

      {/* Live Oscilloscope Window */}
      {showOscilloscope && (
        <div className="mx-1 mt-1 h-[34px] rounded-[5px] bg-black/40 border border-black/40 shadow-[inset_0_1px_3px_rgba(0,0,0,0.45)] overflow-hidden shrink-0">
          <canvas ref={scopeCanvasRef} className="w-full h-full block" />
        </div>
      )}

      {/* Mirrored Live Meter */}
      <div className="flex-1 min-h-0 px-1 py-1 flex items-center justify-center">
        {track ? (
          <LiveMixerStereoMeter
            track={track}
            heightClass={heightClass}
            heightPx={heightPx}
            showDbBoxes={showAnalyzeButton}
            meterMode={meterMode}
            accentColor={accent}
          />
        ) : (
          <span className="text-[8px] text-[var(--daw-text-subtle)]">Select Track</span>
        )}
      </div>

      {showAnalyzeButton && (
        <div className="px-1 py-1 border-t border-black/25 bg-black/20 flex items-center justify-center shrink-0">
          <button
            type="button"
            disabled={!track}
            onClick={() => track && onOpenAbleEqPro?.(track.id)}
            className="w-full py-0.5 rounded-[4px] bg-black/25 hover:bg-[var(--daw-accent)] hover:text-stone-950 text-[7.5px] font-bold cursor-pointer transition-colors disabled:opacity-35"
          >
            Analyze EQ
          </button>
        </div>
      )}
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
  isFloating = false,
  onToggleFloating,
  isMixerMinimized: controlledMinimized,
  onToggleMixerMinimized,
  onCloseMixer,
  vcaGroups: propVcaGroups,
  vcaGroupsSuspended = false,
  spilledBusId = null,
  faderFlipBusId = null,
  crossfaderPosition = 0,
  mixerViewMatrix: propViewMatrix,
  mixerSnapshots = [],
  activeMixerSnapshotId = null,
  channelStripPresets = [],
  masterControlRoom: propControlRoom,
  onUpdateProjectConsole,
  onAutoRouteTracksSequential,
  onReorderTrackFx,
  onCopyFxToTrack,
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
  const [lastExpandedMode, setLastExpandedMode] = useState<Exclude<MixerLayoutMode, 'mini'>>('studio');
  const [localFloatMinimized, setLocalFloatMinimized] = useState<boolean>(false);
  const effectiveFloatMinimized = isFloating
    ? (controlledMinimized ?? localFloatMinimized)
    : false;
  const isDockedMinimized =
    !isFloating && (controlledMinimized !== undefined ? controlledMinimized : layoutMode === 'mini');
  const [floatingRect, setFloatingRect] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  }>(() => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
    const width = Math.min(Math.max(640, vw - 64), 1120);
    const height = Math.min(Math.max(280, vh - 120), 344);
    return {
      x: Math.max(16, Math.round((vw - width) / 2)),
      y: Math.max(64, vh - height - 24),
      width,
      height,
    };
  });
  const floatDragRef = useRef<{
    kind: 'move' | 'resize-n' | 'resize-s' | 'resize-e' | 'resize-w' | 'resize-ne' | 'resize-nw' | 'resize-se' | 'resize-sw';
    startX: number;
    startY: number;
    startLeft: number;
    startTop: number;
    startWidth: number;
    startHeight: number;
  } | null>(null);
  const floatWiggleRef = useRef<DragWigglePhysicsState | null>(null);
  const [floatWiggleStyle, setFloatWiggleStyle] = useState<{
    isMoving: boolean;
    angleDeg: number;
    liftY: number;
    scale: number;
  }>({ isMoving: false, angleDeg: 0, liftY: 0, scale: 1 });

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
        return clampBottomInspectorWidth(Math.min(400, saved));
      }
    } catch {
      // ignore
    }
    return 300;
  });

  const [localViewMatrix, setLocalViewMatrix] = useState<MixerViewMatrixState>(() =>
    createDefaultMixerViewMatrix()
  );
  const viewMatrix = propViewMatrix || localViewMatrix;
  const vcaGroups = propVcaGroups || createDefaultVcaGroups();
  const controlRoom = propControlRoom || createDefaultMasterControlRoom();

  const updateViewMatrix = useCallback(
    (patch: Partial<MixerViewMatrixState>) => {
      const next = { ...viewMatrix, ...patch };
      if (onUpdateProjectConsole) {
        onUpdateProjectConsole({ mixerViewMatrix: next });
      } else {
        setLocalViewMatrix(next);
      }
    },
    [viewMatrix, onUpdateProjectConsole]
  );

  // Alt/Opt + W global shortcut toggles LED <-> Waveform meter mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.altKey &&
        !e.ctrlKey &&
        !e.metaKey &&
        (e.key === 'w' || e.key === 'W' || e.code === 'KeyW')
      ) {
        if (
          e.target instanceof HTMLInputElement ||
          e.target instanceof HTMLTextAreaElement ||
          e.target instanceof HTMLSelectElement
        ) {
          return;
        }
        e.preventDefault();
        updateViewMatrix({
          meterMode: viewMatrix.meterMode === 'waveform' ? 'led' : 'waveform',
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [viewMatrix.meterMode, updateViewMatrix]);

  const [isResizingSide, setIsResizingSide] = useState(false);
  const [isResizingHeight, setIsResizingHeight] = useState(false);
  const [inputPopoverState, setInputPopoverState] = useState<{
    trackId: string;
    rect: DOMRect;
  } | null>(null);
  const [inspectorTab, setInspectorTab] = useState<'fx' | 'controlroom'>('fx');
  const [vcaPopoverOpen, setVcaPopoverOpen] = useState(false);
  const [notepadTrackId, setNotepadTrackId] = useState<string | null>(null);
  const [routingMenu, setRoutingMenu] = useState<RoutingContextMenuState | null>(null);
  const [dragRouting, setDragRouting] = useState<RoutingDragState | null>(null);
  const [cycleToast, setCycleToast] = useState<string | null>(null);
  const [scrollWindow, setScrollWindow] = useState({ left: 0, width: 1200 });

  const resizeStartRef = useRef<{ x: number; width: number }>({ x: 0, width: inspectorWidth });
  const heightStartRef = useRef<{ y: number; height: number }>({ y: 0, height: 308 });
  const canvasWrapperRef = useRef<HTMLDivElement | null>(null);
  const stripsContainerRef = useRef<HTMLDivElement | null>(null);
  const stripAnchorRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const jackAnchorRefs = useRef<Map<string, HTMLElement>>(new Map());

  const activeDisplayMode: MixerLayoutMode =
    isFloating && layoutMode === 'mini' ? lastExpandedMode : layoutMode;

  const resolvedHeightPx = isFloating
    ? Math.max(240, floatingRect.height - 36)
    : isDockedMinimized
    ? 36
    : customHeightPx ?? DEFAULT_HEIGHT_BY_MODE[activeDisplayMode];

  useLayoutEffect(() => {
    onMixerHeightChange?.(isFloating ? 0 : resolvedHeightPx);
  }, [isFloating, resolvedHeightPx, onMixerHeightChange]);

  const handleToggleMinimizeAction = useCallback(() => {
    if (onToggleMixerMinimized) {
      if (!isFloating && isDockedMinimized && layoutMode === 'mini') {
        setCustomHeightPx(null);
        setLayoutMode(lastExpandedMode);
      }
      onToggleMixerMinimized();
      return;
    }
    if (isFloating) {
      setLocalFloatMinimized((prev) => !prev);
      return;
    }
    if (layoutMode === 'mini') {
      setCustomHeightPx(null);
      setLayoutMode(lastExpandedMode);
    } else {
      setLastExpandedMode(layoutMode);
      setCustomHeightPx(null);
      setLayoutMode('mini');
    }
  }, [isFloating, isDockedMinimized, onToggleMixerMinimized, layoutMode, lastExpandedMode]);

  useEffect(() => {
    let decayTimer: number | null = null;
    const stopDecay = () => {
      if (decayTimer !== null) {
        window.clearInterval(decayTimer);
        decayTimer = null;
      }
    };
    const onMove = (e: MouseEvent) => {
      const s = floatDragRef.current;
      if (!s) return;
      const dx = e.clientX - s.startX;
      const dy = e.clientY - s.startY;
      const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
      const vh = typeof window !== 'undefined' ? window.innerHeight : 900;

      if (s.kind === 'move') {
        const nextX = Math.max(-Math.max(0, s.startWidth - 220), Math.min(vw - 220, s.startLeft + dx));
        const nextY = Math.max(4, Math.min(Math.max(48, vh - 40), s.startTop + dy));
        setFloatingRect((prev) => ({
          ...prev,
          x: Math.round(nextX),
          y: Math.round(nextY),
        }));
        const now = performance.now();
        const prevPhysics = floatWiggleRef.current ?? createInitialDragWiggleState(e.clientX, e.clientY, now);
        const nextPhysics = stepDragWiggleState(prevPhysics, e.clientX, e.clientY, now, {
          maxTiltDeg: 1.45,
          tiltSensitivity: 0.065,
          liftScale: 1.008,
          activeLiftY: -2,
        });
        floatWiggleRef.current = nextPhysics;
        setFloatWiggleStyle({
          isMoving: true,
          angleDeg: nextPhysics.angleDeg,
          liftY: nextPhysics.liftY,
          scale: nextPhysics.scale,
        });
        if (decayTimer === null) {
          decayTimer = window.setInterval(() => {
            if (!floatDragRef.current || floatDragRef.current.kind !== 'move' || !floatWiggleRef.current) {
              stopDecay();
              return;
            }
            const decayed = decayDragWiggleState(floatWiggleRef.current);
            floatWiggleRef.current = decayed;
            setFloatWiggleStyle({
              isMoving: true,
              angleDeg: decayed.angleDeg,
              liftY: decayed.liftY,
              scale: decayed.scale,
            });
          }, 28);
        }
        return;
      }

      const dir = s.kind.replace('resize-', '');
      const minW = Math.min(540, Math.max(360, vw - 24));
      const minH = 220;
      let nextX = s.startLeft;
      let nextY = s.startTop;
      let nextW = s.startWidth;
      let nextH = s.startHeight;

      if (dir.includes('e')) {
        nextW = Math.max(minW, Math.min(vw - s.startLeft - 6, s.startWidth + dx));
      }
      if (dir.includes('s')) {
        nextH = Math.max(minH, Math.min(vh - s.startTop - 6, s.startHeight + dy));
      }
      if (dir.includes('w')) {
        const maxLeft = s.startLeft + s.startWidth - minW;
        const clampedX = Math.max(6, Math.min(maxLeft, s.startLeft + dx));
        nextW = s.startWidth - (clampedX - s.startLeft);
        nextX = clampedX;
      }
      if (dir.includes('n')) {
        const maxTop = s.startTop + s.startHeight - minH;
        const clampedY = Math.max(6, Math.min(maxTop, s.startTop + dy));
        nextH = s.startHeight - (clampedY - s.startTop);
        nextY = clampedY;
      }
      setFloatingRect({
        x: Math.round(nextX),
        y: Math.round(nextY),
        width: Math.round(nextW),
        height: Math.round(nextH),
      });
    };

    const onUp = () => {
      floatDragRef.current = null;
      floatWiggleRef.current = null;
      stopDecay();
      setFloatWiggleStyle({ isMoving: false, angleDeg: 0, liftY: 0, scale: 1 });
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      stopDecay();
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, []);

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
        Math.max(240, Math.min(460, Math.round(resizeStartRef.current.width + deltaX)))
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
      setCustomHeightPx(
        Math.max(128, Math.min(500, Math.round(heightStartRef.current.height + deltaY)))
      );
    };
    const onUp = () => setIsResizingHeight(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [isResizingHeight]);

  const showCycleWarning = useCallback((msg: string) => {
    setCycleToast(msg);
    window.setTimeout(() => {
      setCycleToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  const commitFlRouting = useCallback(
    (sourceId: string, targetId: string, action: FlRoutingAction) => {
      const res = applyFlRoutingAction(allTracks, sourceId, targetId, action);
      if (res.blockedCycle) {
        if (res.warning) showCycleWarning(res.warning);
        return;
      }
      if (onUpdateProjectConsole) {
        onUpdateProjectConsole({ tracks: res.tracks }, 'Mixer Routing');
      } else {
        const updatedSrc = res.tracks.find((t) => t.id === sourceId);
        if (updatedSrc) {
          onUpdateTrack?.(sourceId, {
            sends: updatedSrc.sends,
            outputTargetId: updatedSrc.outputTargetId,
          });
        }
      }
    },
    [allTracks, onUpdateProjectConsole, onUpdateTrack, showCycleWarning]
  );

  // Drag-to-Connect Routing String Pointer Listeners
  useEffect(() => {
    if (!dragRouting) return;
    const onMove = (e: PointerEvent) => {
      const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      const jackEl = el?.closest('[data-jack-target-id]') as HTMLElement | null;
      const hovered = jackEl?.dataset.jackTargetId || null;
      setDragRouting((prev) =>
        prev
          ? {
              ...prev,
              clientX: e.clientX,
              clientY: e.clientY,
              hoveredTargetId: hovered && hovered !== prev.sourceId ? hovered : null,
            }
          : null
      );
    };
    const onUp = (e: PointerEvent) => {
      setDragRouting((prev) => {
        if (prev?.hoveredTargetId && prev.hoveredTargetId !== prev.sourceId) {
          const action: FlRoutingAction = e.altKey
            ? 'sidechain'
            : e.shiftKey
            ? 'route_only'
            : 'route_parallel';
          commitFlRouting(prev.sourceId, prev.hoveredTargetId, action);
        }
        return null;
      });
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [dragRouting, commitFlRouting]);

  // Partition tracks: Returns, Center Inserts (with Spill filter), and Pinned Dock Side
  const { returnTracks, centerInserts } = useMemo(() => {
    const returns = allTracks.filter((t) => isReturnTrack(t));
    const inserts = allTracks.filter((t) => !isReturnTrack(t));
    const spilled = spilledBusId
      ? filterTracksForSpill(inserts, spilledBusId, vcaGroups)
      : inserts;
    return {
      returnTracks: returns,
      centerInserts: spilled,
    };
  }, [allTracks, spilledBusId, vcaGroups]);

  const widthMode: MixerWidthMode =
    viewMatrix.widthMode ||
    (layoutMode === 'wide' ? 'wide' : layoutMode === 'compact' ? 'compact' : 'standard');
  const stripWidthPx = STRIP_WIDTH_PX[widthMode];
  const isCompactMode = layoutMode === 'compact' || widthMode === 'compact';

  const handleContainerScroll = useCallback(() => {
    const sc = stripsContainerRef.current;
    if (!sc) return;
    setScrollWindow((prev) => {
      if (Math.abs(prev.left - sc.scrollLeft) < 24 && Math.abs(prev.width - sc.clientWidth) < 24) {
        return prev;
      }
      return { left: sc.scrollLeft, width: sc.clientWidth };
    });
  }, []);

  useEffect(() => {
    const sc = stripsContainerRef.current;
    if (!sc) return;
    setScrollWindow({ left: sc.scrollLeft, width: sc.clientWidth });
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      setScrollWindow({ left: sc.scrollLeft, width: sc.clientWidth });
    });
    ro.observe(sc);
    return () => ro.disconnect();
  }, [layoutMode]);

  // 60 FPS Viewport Culling for 60+ Track Sessions (keeps DOM lightweight when > 20 insert tracks)
  const { visibleInserts, leftSpacerPx, rightSpacerPx } = useMemo(() => {
    if (centerInserts.length <= 20) {
      return { visibleInserts: centerInserts, leftSpacerPx: 0, rightSpacerPx: 0 };
    }
    const slotPx = stripWidthPx + 6;
    const overscan = 3;
    const startIdx = Math.max(0, Math.floor(scrollWindow.left / slotPx) - overscan);
    const visibleCount = Math.ceil(scrollWindow.width / slotPx) + overscan * 2;
    const endIdx = Math.min(centerInserts.length, startIdx + visibleCount);
    return {
      visibleInserts: centerInserts.slice(startIdx, endIdx),
      leftSpacerPx: startIdx * slotPx,
      rightSpacerPx: Math.max(0, (centerInserts.length - endIdx) * slotPx),
    };
  }, [centerInserts, stripWidthPx, scrollWindow]);

  const density = useMemo(
    () => computeAdaptiveMixerDensity(resolvedHeightPx, viewMatrix, isCompactMode),
    [resolvedHeightPx, viewMatrix, isCompactMode]
  );

  const meterFaderHeightClass =
    resolvedHeightPx >= 335
      ? 'h-[112px]'
      : resolvedHeightPx >= 285
      ? 'h-[92px]'
      : 'h-[72px]';

  const activeFaderFlipReturn = useMemo(
    () => (faderFlipBusId ? returnTracks.find((r) => r.id === faderFlipBusId) : undefined),
    [faderFlipBusId, returnTracks]
  );

  const activeSnap = useMemo(
    () => mixerSnapshots.find((s) => s.id === activeMixerSnapshotId) || mixerSnapshots[0],
    [mixerSnapshots, activeMixerSnapshotId]
  );

  const inspectedFxChain = isMasterSelected ? masterFxChain : selectedTrack?.masterFxChain || [];
  const inspectorTargetId: 'master' | string = isMasterSelected
    ? 'master'
    : selectedTrack?.id || 'master';

  const inputPopoverTrack = inputPopoverState
    ? allTracks.find((t) => t.id === inputPopoverState.trackId)
    : undefined;

  // --------------------------------------------------------------------------
  // MINI COLLAPSED BAR MODE (Docked only)
  // --------------------------------------------------------------------------
  if (!isFloating && layoutMode === 'mini') {
    return (
      <div
        data-testid="bottom-track-controls-bar"
        className="h-[46px] w-full liquid-glass-mixer border-t border-white/[0.1] px-3 flex items-center gap-2 text-[10px] font-mono shrink-0 select-none"
      >
        <div className="flex items-center gap-1.5 shrink-0">
          {onToggleTrackControlsPlacement && (
            <button
              type="button"
              data-testid="bottom-controls-undock-btn"
              onClick={onToggleTrackControlsPlacement}
              className="px-2 py-1 rounded-[6px] bg-white/[0.05] border border-white/[0.08] text-[var(--daw-text-muted)] hover:text-[var(--daw-accent)] hover:border-[var(--daw-accent)] cursor-pointer whitespace-nowrap"
            >
              Timeline ↗
            </button>
          )}
          <button
            type="button"
            data-testid="mixer-expand-studio-btn"
            onClick={() => {
              setCustomHeightPx(null);
              setLayoutMode(lastExpandedMode);
            }}
            className="px-2 py-1 rounded-[6px] bg-[var(--daw-accent-soft)] border border-[var(--daw-accent-ring)] text-[var(--daw-accent)] font-bold cursor-pointer whitespace-nowrap"
          >
            ✦ AbleConsole Pro ▲
          </button>
          {onToggleFloating && (
            <button
              type="button"
              data-testid="mixer-float-toggle-btn"
              onClick={onToggleFloating}
              className="p-1 rounded-[6px] bg-white/[0.05] border border-white/[0.08] text-[var(--daw-text-muted)] hover:text-[var(--daw-accent)] hover:border-[var(--daw-accent)] cursor-pointer"
              title="Float Mixer Window"
            >
              <Maximize2 className="w-3 h-3" />
            </button>
          )}
          {onCloseMixer && (
            <button
              type="button"
              data-testid="mixer-close-btn"
              onClick={onCloseMixer}
              className="p-1 rounded-[6px] bg-white/[0.05] border border-white/[0.08] text-[var(--daw-text-muted)] hover:text-red-300 hover:border-red-400/50 cursor-pointer"
              title="Close Bottom Mixer"
              aria-label="Close Mixer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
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
                    : 'bg-white/[0.04] border-white/[0.07] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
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
                  : 'bg-white/[0.04] border-white/[0.07] text-[var(--daw-text-muted)]'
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
                selectedTrack.solo ? 'bg-blue-400 border-blue-300 text-stone-950' : 'bg-white/[0.05] border-white/[0.08] text-[var(--daw-text-muted)]'
              }`}
            >
              S
            </button>
            <button
              type="button"
              data-testid="bottom-track-mute-btn"
              onClick={() => onUpdateTrack?.(selectedTrack.id, { mute: !selectedTrack.mute })}
              className={`w-6 h-6 rounded border font-bold cursor-pointer ${
                selectedTrack.mute ? 'bg-red-500 border-red-400 text-white' : 'bg-white/[0.05] border-white/[0.08] text-[var(--daw-text-muted)]'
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
  // RENDER SINGLE CHANNEL STRIP (AbleConsole Pro)
  // --------------------------------------------------------------------------
  const renderTrackStrip = (trk: Track, idx: number, isReturn: boolean = false) => {
    const isSelected = !isMasterSelected && selectedTrack?.id === trk.id;
    const stripTokens = deriveTrackVisualTokens(trk.color || '#57d99f', isSelected, 'dark');
    const trackColor = stripTokens.railColor;
    const chanNum = typeof trk.mixerChannel === 'number' ? trk.mixerChannel : idx + 1;
    const symbolId = resolveTrackSymbolId(trk);
    const trackVca = trk.vcaGroupId ? vcaGroups.find((g) => g.id === trk.vcaGroupId) : undefined;
    const isSnapIsolated = Boolean(activeSnap?.isolatedTrackIds?.includes(trk.id));

    const linkStatus = !isMasterSelected && selectedTrack
      ? getFlLinkStatus(selectedTrack, trk.id)
      : { connected: false, isPrimaryOut: false, isSidechain: false, level: 0 };

    const isReceivingFromAny = allTracks.some(
      (other) => other.id !== trk.id && getFlLinkStatus(other, trk.id).connected
    );

    const outputLabel =
      trk.outputTargetId === 'none'
        ? 'Sidechain Only'
        : trk.outputTargetId && trk.outputTargetId !== 'master'
        ? allTracks.find((t) => t.id === trk.outputTargetId)?.name || 'Bus'
        : trk.groupId
        ? allTracks.find((t) => t.id === trk.groupId)?.name || 'Group'
        : 'Master';

    // Fader Flip or Relative Trim Value Resolution
    const isFlipActive = Boolean(activeFaderFlipReturn && !isReturn && trk.id !== activeFaderFlipReturn.id);
    const flipLevel = activeFaderFlipReturn
      ? trk.sends?.[activeFaderFlipReturn.id]?.level ?? 0
      : 0;
    const isTrimActive = Boolean(viewMatrix.relativeTrimMode && !isFlipActive);
    const faderVal = isFlipActive
      ? flipLevel
      : isTrimActive
      ? trk.relativeTrimDb ?? 0
      : trk.volume;
    const faderColor = isFlipActive
      ? activeFaderFlipReturn?.color || '#38bdf8'
      : isTrimActive
      ? '#fbbf24'
      : trackColor;

    const handleFaderChange = (val: number) => {
      if (isFlipActive && activeFaderFlipReturn) {
        onUpdateTrack?.(trk.id, {
          sends: {
            ...(trk.sends || {}),
            [activeFaderFlipReturn.id]: {
              level: Math.max(0, Math.min(1.25, val)),
              preFader: trk.sends?.[activeFaderFlipReturn.id]?.preFader ?? false,
              isSidechain: false,
            },
          },
        });
      } else if (isTrimActive) {
        onUpdateTrack?.(trk.id, { relativeTrimDb: val });
      } else {
        onUpdateTrack?.(trk.id, { volume: val });
      }
    };

    const faderReadoutText = isFlipActive
      ? `${Math.round(flipLevel * 100)}%`
      : isTrimActive
      ? `${(trk.relativeTrimDb ?? 0) >= 0 ? '+' : ''}${(trk.relativeTrimDb ?? 0).toFixed(1)}`
      : formatMixerDbReadout(trk.volume);

    const consoleEq = trk.consoleEq || createDefaultConsoleEq();

    return (
      <div
        key={trk.id}
        ref={(el) => {
          if (el) stripAnchorRefs.current.set(trk.id, el);
          else stripAnchorRefs.current.delete(trk.id);
        }}
        data-testid={`bottom-track-tab-${trk.id}`}
        style={{ width: `${stripWidthPx}px` }}
        onClick={() => onSelectTrack?.(trk.id)}
        onDoubleClick={(e) => {
          if ((e.target as HTMLElement).closest('button, input, select, [role="slider"]')) return;
          e.stopPropagation();
          onSelectTrack?.(trk.id);
          onOpenTrackEditor?.(trk.id);
        }}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes(FX_DRAG_MIME)) {
            e.preventDefault();
          }
        }}
        onDrop={(e) => {
          const raw = e.dataTransfer.getData(FX_DRAG_MIME);
          if (!raw) return;
          e.preventDefault();
          e.stopPropagation();
          try {
            const parsed = JSON.parse(raw) as { sourceTargetId: string; instanceId: string };
            if (parsed.sourceTargetId !== trk.id) {
              onCopyFxToTrack?.(parsed.sourceTargetId, parsed.instanceId, trk.id);
            }
          } catch {
            // ignore
          }
        }}
        className={`h-full flex flex-col justify-between rounded-[8px] border transition-colors shrink-0 relative overflow-hidden cursor-pointer ${
          isSelected
            ? 'bg-[color-mix(in_srgb,var(--daw-accent)_12%,rgba(44,50,58,0.34))] backdrop-blur-xl border-[var(--daw-accent)]'
            : 'liquid-glass-mixer-strip border-black/30 hover:border-black/50'
        }`}
      >
        {/* Top Accent Strip + Track Badge + Name + VCA / Spill / Pin */}
        <div className="shrink-0">
          <div className="h-[3px] w-full" style={{ backgroundColor: trackColor }} />
          <div className="px-1 pt-0.5 pb-0.5 flex items-center justify-between gap-0.5 border-b border-black/20">
            <span
              className={`px-1 py-[0.5px] rounded-[3px] text-[7.5px] font-bold tabular-nums shrink-0 ${
                isSelected ? 'text-stone-950' : 'bg-white/[0.07] text-[var(--daw-text)]'
              }`}
              style={isSelected ? { backgroundColor: trackColor } : undefined}
            >
              {isReturn ? trk.returnSlot || 'R' : isGroupTrack(trk) ? 'BUS' : chanNum}
            </span>
            <span className="truncate text-[8.5px] font-semibold text-[var(--daw-text)] flex-1 text-center">
              {trk.name}
            </span>
            <span style={{ color: trackColor }} className="shrink-0">
              <InstrumentSymbolIcon symbolId={symbolId} className="w-2.5 h-2.5" />
            </span>
          </div>

          {/* Micro Utility Badges: VCA tag, Bus Spill, Return Flip, Snapshot Isolate Pin, Notepad */}
          {density.showMicroBadges && (
          <div
            className="px-1 py-[2px] flex items-center justify-between gap-0.5 bg-black/10 border-b border-black/20 text-[7px]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-0.5 min-w-0">
              {trackVca && (
                <span
                  className="px-1 rounded-[2px] font-bold truncate max-w-[34px]"
                  style={{
                    backgroundColor: `${trackVca.color}25`,
                    color: trackVca.color,
                  }}
                  title={`VCA Group: ${trackVca.name}`}
                >
                  {trackVca.name}
                </span>
              )}
              {isGroupTrack(trk) && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateProjectConsole?.({
                      spilledBusId: spilledBusId === trk.id ? null : trk.id,
                    })
                  }
                  className={`px-1 rounded-[2px] border font-bold cursor-pointer ${
                    spilledBusId === trk.id
                      ? 'bg-[var(--daw-accent)] border-[var(--daw-accent)] text-stone-950'
                      : 'bg-white/[0.04] border-white/[0.08] text-[var(--daw-text-subtle)] hover:text-white'
                  }`}
                  title="Spill Focus on Group Bus"
                >
                  Spill
                </button>
              )}
              {isReturn && (
                <button
                  type="button"
                  onClick={() =>
                    onUpdateProjectConsole?.({
                      faderFlipBusId: faderFlipBusId === trk.id ? null : trk.id,
                    })
                  }
                  className={`px-1 rounded-[2px] border font-bold cursor-pointer ${
                    faderFlipBusId === trk.id
                      ? 'bg-sky-400 border-sky-300 text-stone-950'
                      : 'bg-white/[0.04] border-white/[0.08] text-sky-300/80 hover:text-sky-200'
                  }`}
                  title="Fader Flip: control track sends to this Return bus on main faders"
                >
                  Flip
                </button>
              )}
            </div>

            <div className="flex items-center gap-0.5 shrink-0">
              {activeSnap && (
                <button
                  type="button"
                  onClick={() => {
                    const existing = activeSnap.isolatedTrackIds || [];
                    const nextIso = existing.includes(trk.id)
                      ? existing.filter((id) => id !== trk.id)
                      : [...existing, trk.id];
                    onUpdateProjectConsole?.({
                      mixerSnapshots: mixerSnapshots.map((s) =>
                        s.id === activeSnap.id ? { ...s, isolatedTrackIds: nextIso } : s
                      ),
                    });
                  }}
                  className={`p-[1px] rounded cursor-pointer ${
                    isSnapIsolated
                      ? 'text-amber-300'
                      : 'text-[var(--daw-text-subtle)] hover:text-white opacity-60 hover:opacity-100'
                  }`}
                  title={isSnapIsolated ? 'Isolated from Snapshot Recall' : 'Pin Isolate / Safe from Snapshot Recall'}
                >
                  <Pin className="w-2.5 h-2.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setNotepadTrackId((prev) => (prev === trk.id ? null : trk.id))}
                className={`p-[1px] rounded cursor-pointer relative ${
                  trk.notepad
                    ? 'text-[#57d99f]'
                    : 'text-[var(--daw-text-subtle)] hover:text-white opacity-60 hover:opacity-100'
                }`}
                title={trk.notepad ? `Channel Note: ${trk.notepad}` : 'Open Channel Notepad'}
              >
                <FileText className="w-2.5 h-2.5" />
              </button>
            </div>
          </div>
          )}
        </div>

        {/* Channel Notepad Popover */}
        {notepadTrackId === trk.id && (
          <div
            className="absolute inset-x-1 top-11 z-40 rounded-[6px] bg-[#0c1210]/95 border border-white/[0.12] p-1.5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between text-[7.5px] text-[var(--daw-text-muted)] mb-1">
              <span>Channel Note</span>
              <button
                type="button"
                onClick={() => setNotepadTrackId(null)}
                className="hover:text-white cursor-pointer"
              >
                <X className="w-2.5 h-2.5" />
              </button>
            </div>
            <textarea
              value={trk.notepad || ''}
              onChange={(e) => onUpdateTrack?.(trk.id, { notepad: e.target.value })}
              placeholder="Mic, EQ, bus note..."
              rows={3}
              className="w-full rounded bg-black/55 border border-white/[0.08] p-1 text-[8px] text-white focus:outline-none focus:border-[var(--daw-accent)] resize-none"
            />
          </div>
        )}

        {/* Collapsible View Matrix Section 1: I/O & Monitoring */}
        {density.showIo && (
          <div
            className="px-1 py-0.5 space-y-0.5 border-b border-black/20 bg-black/10 text-[7px] shrink-0"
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
              >
                <Mic className="w-2 h-2 text-[#f43f5e] shrink-0" />
                <span className="truncate">{formatTrackInputLabel(trk.inputChannelMode || 'mono-left')}</span>
                <ChevronDown className="w-2 h-2 opacity-60 shrink-0" />
              </button>
            ) : (
              <div className="px-1 py-[1px] rounded-[3px] bg-black/25 border border-white/[0.05] text-[var(--daw-text-subtle)] flex items-center justify-between truncate">
                <span>{isReturn ? 'Return' : 'MIDI'}</span>
                <span className="text-[var(--daw-text-muted)]">{isReturn ? 'Bus' : 'All Ins'}</span>
              </div>
            )}

            {!isReturn && (
              <div className="flex items-center gap-[1px] bg-black/35 p-[1px] rounded-[3px] border border-white/[0.06]">
                {(['in', 'auto', 'off'] as const).map((m) => {
                  const curMon = trk.inputMonitoring || 'auto';
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => onUpdateTrack?.(trk.id, { inputMonitoring: m })}
                      className={`flex-1 py-[0.5px] rounded-[2px] uppercase font-bold cursor-pointer ${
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

            {!isReturn && (
              <select
                aria-label={`${trk.name} Output Target`}
                value={trk.outputTargetId || trk.groupId || 'master'}
                onChange={(e) => onUpdateTrack?.(trk.id, { outputTargetId: e.target.value })}
                className="w-full px-1 py-[1px] rounded-[3px] bg-black/40 border border-white/[0.07] text-[var(--daw-text-muted)] text-[7px] focus:outline-none focus:border-[var(--daw-accent)] cursor-pointer truncate"
                title={`Audio To: ${outputLabel}`}
              >
                <option value="master">To: Master</option>
                <option value="none">Sidechain Only</option>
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

        {/* Collapsible View Matrix Section 2: Console Strip (Trim, EQ Curve, Comp/Drive, Phase/Swap) */}
        {density.showConsoleStrip && (
          <div
            className="px-1 py-0.5 space-y-0.5 border-b border-black/20 bg-black/10 shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-0.5">
              <RotaryKnob
                label="Trim"
                value={trk.inputGainDb ?? 0}
                min={-24}
                max={24}
                step={0.5}
                defaultValue={0}
                size={15}
                compact
                hideUnderText
                color="#9be28f"
                formatValue={(v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}dB`}
                modTrackId={trk.id}
                modTargetKey="track:inputGainDb"
                onChange={(val) => onUpdateTrack?.(trk.id, { inputGainDb: val })}
              />
              <button
                type="button"
                onClick={() => onUpdateTrack?.(trk.id, { phaseInvert: !trk.phaseInvert })}
                className={`px-1 py-[1px] rounded-[3px] border text-[7px] font-bold cursor-pointer ${
                  trk.phaseInvert
                    ? 'bg-amber-400 border-amber-300 text-stone-950'
                    : 'bg-white/[0.04] border-white/[0.08] text-[var(--daw-text-subtle)]'
                }`}
                title="Phase Invert (Ø)"
              >
                Ø
              </button>
              <button
                type="button"
                onClick={() => onUpdateTrack?.(trk.id, { swapStereo: !trk.swapStereo })}
                className={`px-1 py-[1px] rounded-[3px] border cursor-pointer ${
                  trk.swapStereo
                    ? 'bg-sky-400 border-sky-300 text-stone-950'
                    : 'bg-white/[0.04] border-white/[0.08] text-[var(--daw-text-subtle)]'
                }`}
                title="Swap L/R Stereo"
              >
                <ArrowLeftRight className="w-2 h-2" />
              </button>
              <RotaryKnob
                label="Comp"
                value={trk.consoleCompDrive ?? 0}
                min={0}
                max={1}
                step={0.02}
                defaultValue={0}
                size={15}
                compact
                hideUnderText
                color="#f59e0b"
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onChange={(val) =>
                  onUpdateTrack?.(trk.id, {
                    consoleCompDrive: val,
                    fx: { ...trk.fx, compression: val },
                  })
                }
              />
            </div>

            {/* 4-Band Mini-EQ Curve + AbleEQ Shortcut */}
            <button
              type="button"
              onClick={() => onOpenAbleEqPro?.(trk.id)}
              className="w-full h-[20px] rounded-[3px] bg-black/50 border border-white/[0.07] hover:border-[var(--daw-accent)]/50 overflow-hidden relative cursor-pointer"
              title="Console 4-Band Mini-EQ — Click to open AbleEQ Pro"
            >
              <svg viewBox="0 0 80 18" className="w-full h-full">
                <line x1="0" y1="9" x2="80" y2="9" stroke="rgba(255,255,255,0.08)" />
                <path
                  d={`M ${Math.min(18, ((consoleEq.hpfHz - 20) / 480) * 16)} 17 L 18 ${
                    9 - consoleEq.lowGainDb * 0.45
                  } Q 42 ${9 - consoleEq.midGainDb * 0.45} 62 ${
                    9 - consoleEq.highGainDb * 0.45
                  } L 80 ${9 - consoleEq.highGainDb * 0.45}`}
                  fill="none"
                  stroke={trackColor}
                  strokeWidth="1.2"
                />
              </svg>
            </button>
          </div>
        )}

        {/* Collapsible View Matrix Section 3: Inline Insert FX Slots */}
        {density.showFxSlots && (
          <AbleConsoleStripFxStack
            targetId={trk.id}
            track={trk}
            fxChain={trk.masterFxChain || []}
            postFaderStartIndex={trk.postFaderFxStartIndex}
            fxBypassed={trk.fxBypassed}
            compactStrip
            maxVisibleSlots={density.tier === 'standard' ? 2 : layoutMode === 'wide' ? 4 : 3}
            userPresets={channelStripPresets}
            onToggleTrackFxBypass={() => onUpdateTrack?.(trk.id, { fxBypassed: !trk.fxBypassed })}
            onChangePostFaderIndex={(idx2) => onUpdateTrack?.(trk.id, { postFaderFxStartIndex: idx2 })}
            onToggleFxCard={(instId) => onToggleMasterFxCard?.(trk.id, instId)}
            onUpdateFxMix={(instId, mix) => onUpdateMasterFxCardMix?.(trk.id, instId, mix)}
            onInspectFx={(instId, fxId) =>
              fxId === 'parametric_eq'
                ? onOpenAbleEqPro?.(trk.id)
                : onInspectTrackFx?.(trk.id, instId)
            }
            onAddQuickFx={(fxId) => onAddMasterFxToTarget?.(trk.id, fxId)}
            onReorderFx={(fromIdx, toIdx) => {
              if (onReorderTrackFx) {
                onReorderTrackFx(trk.id, fromIdx, toIdx);
              } else {
                const res = reorderFxChainSlot(
                  trk.masterFxChain || [],
                  fromIdx,
                  toIdx,
                  trk.postFaderFxStartIndex
                );
                onUpdateTrack?.(trk.id, {
                  masterFxChain: res.chain,
                  postFaderFxStartIndex: res.postFaderStartIndex,
                });
              }
            }}
            onCopyFxFromExternal={(srcId, instId) => onCopyFxToTrack?.(srcId, instId, trk.id)}
            onApplyStripPreset={(patch) => onUpdateTrack?.(trk.id, patch)}
            onSaveStripPreset={(preset) =>
              onUpdateProjectConsole?.(
                { channelStripPresets: [...channelStripPresets, preset] },
                `Save Strip Preset: ${preset.name}`
              )
            }
          />
        )}

        {/* Center Meter + Fader Bay */}
        <div className="flex-1 min-h-0 overflow-hidden px-1 py-0.5 flex items-center justify-center gap-1">
          <LiveMixerStereoMeter
            track={trk}
            heightClass={meterFaderHeightClass}
            heightPx={density.faderHeightPx}
            showDbBoxes={density.showDbReadoutBadge}
            meterMode={viewMatrix.meterMode}
            accentColor={trackColor}
          />
          <div className="flex flex-col items-center justify-end gap-0.5">
            {density.showDbReadoutBadge && (
              <span
                className={`w-[34px] text-center px-0.5 py-[1px] rounded-[3px] bg-black/45 border font-mono text-[7.5px] leading-tight tabular-nums ${
                  isFlipActive
                    ? 'border-sky-400/50 text-sky-300'
                    : isTrimActive
                    ? 'border-amber-400/50 text-amber-300'
                    : 'border-white/[0.08] text-[var(--daw-text)]'
                }`}
              >
                {faderReadoutText}
              </span>
            )}
            <VerticalChannelFader
              value={faderVal}
              min={isTrimActive ? -12 : 0}
              max={isFlipActive ? 1.25 : isTrimActive ? 12 : 1.2}
              defaultValue={isFlipActive || isTrimActive ? 0 : 0.85}
              color={faderColor}
              isSelected={isSelected}
              isFlipOrTrim={isFlipActive || isTrimActive}
              heightClass={meterFaderHeightClass}
              heightPx={density.faderHeightPx}
              ariaLabel={`${trk.name} Mixer Fader`}
              onChange={handleFaderChange}
            />
          </div>
        </div>

        {/* Stereo Separation + Balance/Split Pan + M / S(SoloSafe) / PFL / Arm */}
        <div
          className={`px-1 border-t border-black/20 flex flex-col shrink-0 bg-black/10 ${
            density.tier === 'micro' ? 'py-[2px] gap-[2px]' : 'py-0.5 gap-0.5'
          }`}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-around gap-0.5">
            {/* Stereo Separation Knob (Adaptive at compact heights) */}
            {density.showSepKnob && (
            <RotaryKnob
              label="Sep"
              value={trk.stereoSeparation ?? 0}
              min={-1}
              max={1}
              step={0.05}
              defaultValue={0}
              size={16}
              compact
              hideUnderText
              color="#a78bfa"
              formatValue={(v) =>
                v < -0.05
                  ? `${Math.round(-v * 100)}% Mono`
                  : v > 0.05
                  ? `${Math.round(v * 100)}% Sep`
                  : 'Orig'
              }
              modTrackId={trk.id}
              modTargetKey="track:stereoSeparation"
              onChange={(val) => onUpdateTrack?.(trk.id, { stereoSeparation: val })}
            />
            )}

            {/* Right-click to toggle Balance vs Split Dual L/R Pan */}
            <div
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onUpdateTrack?.(trk.id, {
                  panMode: trk.panMode === 'split' ? 'balance' : 'split',
                });
              }}
              title="Pan Dial · Right-click to toggle Balance ↔ Dual Split L/R Pan"
              className="flex items-center gap-0.5"
            >
              {trk.panMode === 'split' ? (
                <>
                  <RotaryKnob
                    label="L"
                    value={trk.panLeft ?? -1}
                    min={-1}
                    max={1}
                    step={0.04}
                    defaultValue={-1}
                    size={15}
                    compact
                    hideUnderText
                    color="#38bdf8"
                    formatValue={(v) => formatPanLabel(v)}
                    modTrackId={trk.id}
                    modTargetKey="track:panLeft"
                    onChange={(val) => onUpdateTrack?.(trk.id, { panLeft: val })}
                  />
                  <RotaryKnob
                    label="R"
                    value={trk.panRight ?? 1}
                    min={-1}
                    max={1}
                    step={0.04}
                    defaultValue={1}
                    size={15}
                    compact
                    hideUnderText
                    color="#f472b6"
                    formatValue={(v) => formatPanLabel(v)}
                    modTrackId={trk.id}
                    modTargetKey="track:panRight"
                    onChange={(val) => onUpdateTrack?.(trk.id, { panRight: val })}
                  />
                </>
              ) : (
                <RotaryKnob
                  label="Pan"
                  value={trk.pan}
                  min={-1}
                  max={1}
                  step={0.02}
                  defaultValue={0}
                  size={17}
                  compact
                  hideUnderText
                  color="#38bdf8"
                  formatValue={(v) => formatPanLabel(v)}
                  modTrackId={trk.id}
                  modTargetKey="track:pan"
                  onChange={(val) => onUpdateTrack?.(trk.id, { pan: val })}
                />
              )}
            </div>
          </div>

          <div className="flex items-center justify-center gap-0.5">
            <button
              type="button"
              data-testid={isSelected ? 'bottom-track-mute-btn' : undefined}
              onClick={() => onUpdateTrack?.(trk.id, { mute: !trk.mute })}
              className={`w-[17px] h-[17px] rounded-[3px] text-[7.5px] font-bold flex items-center justify-center border cursor-pointer ${
                trk.mute
                  ? 'bg-red-500 border-red-400 text-white'
                  : 'bg-[#17201b] border-[#57d99f]/40 text-[#86efac]'
              }`}
              title={trk.mute ? 'Unmute' : 'Mute'}
            >
              M
            </button>
            <button
              type="button"
              data-testid={isSelected ? 'bottom-track-solo-btn' : undefined}
              onClick={(e) => {
                if (e.ctrlKey || e.metaKey) {
                  onUpdateTrack?.(trk.id, { soloSafe: !trk.soloSafe });
                } else {
                  onUpdateTrack?.(trk.id, { solo: !trk.solo });
                }
              }}
              className={`w-[17px] h-[17px] rounded-[3px] text-[7.5px] font-bold flex items-center justify-center border cursor-pointer ${
                trk.soloSafe
                  ? 'bg-emerald-400/20 border-emerald-300 text-emerald-300'
                  : trk.solo
                  ? 'bg-blue-400 border-blue-300 text-stone-950'
                  : 'bg-white/[0.04] border-white/[0.09] text-[var(--daw-text-muted)]'
              }`}
              title="Solo · Ctrl/Cmd+Click to toggle Solo-Safe"
            >
              {trk.soloSafe ? 'Ŝ' : 'S'}
            </button>
            {density.showPflArm && (
            <button
              type="button"
              onClick={() => onUpdateTrack?.(trk.id, { pflCue: !trk.pflCue })}
              className={`w-[17px] h-[17px] rounded-[3px] text-[7px] font-bold flex items-center justify-center border cursor-pointer ${
                trk.pflCue
                  ? 'bg-amber-400 border-amber-300 text-stone-950'
                  : 'bg-white/[0.04] border-white/[0.09] text-[var(--daw-text-subtle)] hover:text-white'
              }`}
              title="PFL Pre-Fader Listen Cue"
            >
              P
            </button>
            )}
            {density.showPflArm && !isReturn && (
              <button
                type="button"
                data-testid={isSelected && trk.type === 'audio' ? 'bottom-track-arm-btn' : undefined}
                onClick={() => onUpdateTrack?.(trk.id, { recordArmed: !trk.recordArmed })}
                className={`w-[17px] h-[17px] rounded-[3px] text-[7.5px] font-bold flex items-center justify-center border cursor-pointer ${
                  trk.recordArmed
                    ? 'bg-[#e11d48] border-[#fb7185] text-white'
                    : 'bg-white/[0.04] border-white/[0.09] text-[var(--daw-text-muted)]'
                }`}
                title="Record Arm"
              >
                ●
              </button>
            )}
          </div>

          {/* Crossfader Assign A / - / B */}
          {density.showCrossfaderAssign && !isReturn && (
            <div className="flex items-center gap-[1px] bg-black/40 rounded-[3px] p-[1px] border border-white/[0.06] text-[7px]">
              {(['A', 'none', 'B'] as CrossfaderAssign[]).map((side) => {
                const cur = trk.crossfaderAssign || 'none';
                return (
                  <button
                    key={side}
                    type="button"
                    onClick={() => onUpdateTrack?.(trk.id, { crossfaderAssign: side })}
                    className={`flex-1 py-[0.5px] rounded-[2px] font-bold cursor-pointer ${
                      cur === side
                        ? side === 'A'
                          ? 'bg-amber-400 text-stone-950'
                          : side === 'B'
                          ? 'bg-sky-400 text-stone-950'
                          : 'bg-white/20 text-white'
                        : 'text-[var(--daw-text-subtle)] hover:text-white'
                    }`}
                  >
                    {side === 'none' ? '—' : side}
                  </button>
                );
              })}
            </div>
          )}

          {/* Per-Track Delay (-100..+100 ms) */}
          {density.showTrackDelay && !isReturn && (
            <div className="flex items-center justify-between gap-0.5 px-1 py-[1px] rounded-[3px] bg-black/40 border border-white/[0.06] text-[7px] tabular-nums">
              <button
                type="button"
                onClick={() =>
                  onUpdateTrack?.(trk.id, {
                    delayMs: Math.max(-100, Number(((trk.delayMs ?? 0) - 1).toFixed(1))),
                  })
                }
                className="px-1 hover:text-white cursor-pointer"
              >
                -
              </button>
              <span
                onDoubleClick={() => onUpdateTrack?.(trk.id, { delayMs: 0 })}
                className={(trk.delayMs ?? 0) !== 0 ? 'text-sky-300 font-bold' : 'text-[var(--daw-text-subtle)]'}
                title="Per-Track Delay (ms) · Double-click to reset"
              >
                {(trk.delayMs ?? 0) > 0 ? '+' : ''}
                {(trk.delayMs ?? 0).toFixed(0)}ms
              </span>
              <button
                type="button"
                onClick={() =>
                  onUpdateTrack?.(trk.id, {
                    delayMs: Math.min(100, Number(((trk.delayMs ?? 0) + 1).toFixed(1))),
                  })
                }
                className="px-1 hover:text-white cursor-pointer"
              >
                +
              </button>
            </div>
          )}

          {/* FL STUDIO BOTTOM ROUTING JACK (▲ / ▼ + Inline 0-125% Send Knob + Drag + Context Menu) */}
          {density.showRoutingJack && (
          <div className="flex items-center justify-center gap-1 pt-0.5 border-t border-white/[0.06]">
            {isSelected ? (
              <div
                ref={(el) => {
                  if (el) jackAnchorRefs.current.set(trk.id, el);
                  else jackAnchorRefs.current.delete(trk.id);
                }}
                data-jack-target-id={trk.id}
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  e.stopPropagation();
                  setDragRouting({
                    sourceId: trk.id,
                    sourceName: trk.name,
                    clientX: e.clientX,
                    clientY: e.clientY,
                    hoveredTargetId: null,
                  });
                }}
                className="inline-flex items-center gap-1 px-1.5 py-[1px] rounded-[4px] bg-[#57d99f]/20 border border-[#57d99f]/45 text-[#57d99f] text-[7.5px] font-bold cursor-grab active:cursor-grabbing"
                title="Drag to another track's jack to connect routing string (Shift=Only, Alt=Sidechain)"
              >
                <span>▲</span>
                <span>SRC</span>
                {isReceivingFromAny && <span className="text-[7px] opacity-75">▼</span>}
              </div>
            ) : selectedTrack ? (
              <div className="flex items-center gap-1">
                <button
                  ref={(el) => {
                    if (el) jackAnchorRefs.current.set(trk.id, el);
                    else jackAnchorRefs.current.delete(trk.id);
                  }}
                  type="button"
                  data-testid={`mixer-send-link-${trk.id}`}
                  data-jack-target-id={trk.id}
                  onClick={() => commitFlRouting(selectedTrack.id, trk.id, 'toggle')}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setRoutingMenu({
                      sourceId: selectedTrack.id,
                      targetId: trk.id,
                      x: e.clientX,
                      y: e.clientY,
                    });
                  }}
                  className={`px-1.5 py-[1px] rounded-[4px] border text-[7px] font-bold cursor-pointer transition-colors ${
                    dragRouting?.hoveredTargetId === trk.id
                      ? 'bg-[#57d99f] border-[#86efac] text-stone-950 scale-105'
                      : linkStatus.isSidechain
                      ? 'bg-amber-400/20 border-amber-300/60 text-amber-300'
                      : linkStatus.connected
                      ? 'bg-[#57d99f] border-[#57d99f] text-stone-950'
                      : 'bg-white/[0.04] border-white/[0.09] text-[var(--daw-text-subtle)] hover:text-[#57d99f]'
                  }`}
                  title="Left-Click: Toggle Send · Right-Click: FL Routing Menu (Parallel / Only / Sidechain)"
                >
                  {linkStatus.isSidechain
                    ? 'SC'
                    : linkStatus.connected
                    ? `▲ ${Math.round(linkStatus.level * 100)}%`
                    : '▲'}
                  {isReceivingFromAny && !linkStatus.connected ? ' ▼' : ''}
                </button>
                {linkStatus.connected && !linkStatus.isSidechain && !linkStatus.isPrimaryOut && (
                  <RotaryKnob
                    label="Snd"
                    value={linkStatus.level}
                    min={0}
                    max={1.25}
                    step={0.02}
                    defaultValue={1.0}
                    size={14}
                    compact
                    hideUnderText
                    color="#57d99f"
                    formatValue={(v) => `${Math.round(v * 100)}%`}
                    modTrackId={selectedTrack.id}
                    modTargetKey={`send:${trk.id}`}
                    onChange={(val) =>
                      onUpdateTrack?.(selectedTrack.id, {
                        sends: {
                          ...(selectedTrack.sends || {}),
                          [trk.id]: {
                            level: val,
                            preFader: selectedTrack.sends?.[trk.id]?.preFader ?? false,
                            isSidechain: false,
                          },
                        },
                      })
                    }
                  />
                )}
              </div>
            ) : null}
          </div>
          )}
        </div>
      </div>
    );
  };

  // Master + Optional Current Dock Section
  const renderMasterAndCurrentDock = () => (
    <div
      className={`flex items-stretch gap-1.5 shrink-0 ${
        viewMatrix.dockSide === 'right'
          ? 'pl-1.5 border-l border-white/[0.1]'
          : 'pr-1.5 border-r border-white/[0.1]'
      }`}
    >
      {/* Master Bus Strip */}
      <div
        ref={(el) => {
          if (el) stripAnchorRefs.current.set('master', el);
          else stripAnchorRefs.current.delete('master');
        }}
        data-testid="bottom-track-tab-master"
        onClick={onSelectMaster}
        style={{ width: `${Math.max(88, stripWidthPx)}px` }}
        className={`h-full flex flex-col justify-between rounded-[8px] border shrink-0 relative overflow-hidden cursor-pointer transition-colors ${
          isMasterSelected
            ? 'bg-[color-mix(in_srgb,var(--daw-accent)_14%,rgba(44,50,58,0.36))] backdrop-blur-xl border-[var(--daw-accent)] shadow-[0_0_14px_color-mix(in_srgb,var(--daw-accent)_22%,transparent)]'
            : 'liquid-glass-mixer-strip border-black/35 hover:border-[var(--daw-accent)]/55'
        }`}
      >
        <div className="h-[3px] w-full bg-[var(--daw-accent)]" />
        <div className="px-1.5 py-0.5 flex items-center justify-between border-b border-black/20">
          <span className="px-1 py-[0.5px] rounded-[3px] bg-[var(--daw-accent)] text-stone-950 font-bold text-[7.5px]">
            M
          </span>
          <span className="font-bold text-[9px] text-[var(--daw-text)] truncate">Master</span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setInspectorTab((t) => (t === 'controlroom' ? 'fx' : 'controlroom'));
              setShowFxInspector(true);
            }}
            className="text-[var(--daw-accent)] hover:brightness-125 cursor-pointer"
            title="Toggle Control Room Panel"
          >
            <Headphones className="w-2.5 h-2.5" />
          </button>
        </div>

        <div className="flex-1 min-h-0 px-1 py-0.5 flex items-center justify-center gap-1">
          <LiveMixerStereoMeter
            isMaster
            heightClass={meterFaderHeightClass}
            heightPx={density.faderHeightPx}
            showDbBoxes={density.showDbReadoutBadge}
            meterMode={viewMatrix.meterMode}
            accentColor="#57d99f"
          />
          <div className="flex flex-col items-center justify-end gap-0.5">
            {density.showDbReadoutBadge && (
              <span className="w-[34px] text-center px-0.5 py-[1px] rounded-[3px] bg-black/50 border border-white/[0.09] font-mono text-[7.5px] leading-tight text-[var(--daw-accent)] tabular-nums">
                {formatMixerDbReadout(masterVolume)}
              </span>
            )}
            <VerticalChannelFader
              value={masterVolume}
              defaultValue={0.85}
              color="#57d99f"
              isSelected={isMasterSelected}
              heightClass={meterFaderHeightClass}
              heightPx={density.faderHeightPx}
              ariaLabel="Master Volume"
              onChange={(nextVol) => onMasterVolumeChange?.(nextVol)}
            />
          </div>
        </div>

        {/* Master Quick Control Room + EQ/Lim + Master Jack */}
        {density.showMasterControlButtons && (
        <div
          className="px-1 py-1 border-t border-black/20 space-y-1 bg-black/10 shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() =>
                onUpdateProjectConsole?.({
                  masterControlRoom: { ...controlRoom, monoCheck: !controlRoom.monoCheck },
                })
              }
              className={`flex-1 py-[1px] rounded-[3px] text-[7px] font-bold border cursor-pointer ${
                controlRoom.monoCheck
                  ? 'bg-amber-400 border-amber-300 text-stone-950'
                  : 'bg-white/[0.05] border-white/[0.08] text-[var(--daw-text-muted)]'
              }`}
              title="Control Room Mono Check"
            >
              MONO
            </button>
            <button
              type="button"
              onClick={() =>
                onUpdateProjectConsole?.({
                  masterControlRoom: { ...controlRoom, dimEnabled: !controlRoom.dimEnabled },
                })
              }
              className={`flex-1 py-[1px] rounded-[3px] text-[7px] font-bold border cursor-pointer ${
                controlRoom.dimEnabled
                  ? 'bg-sky-400 border-sky-300 text-stone-950'
                  : 'bg-white/[0.05] border-white/[0.08] text-[var(--daw-text-muted)]'
              }`}
              title="Control Room Dim -20dB"
            >
              DIM
            </button>
          </div>
          <div className="flex items-center justify-between gap-0.5">
            <button
              type="button"
              onClick={() => onOpenAbleEqPro?.('master')}
              className="flex-1 py-0.5 rounded-[3px] bg-white/[0.06] hover:bg-[var(--daw-accent)] hover:text-stone-950 text-[7.5px] font-bold cursor-pointer"
            >
              EQ
            </button>
            <button
              type="button"
              onClick={() => onOpenMasterLimiter?.()}
              className="flex-1 py-0.5 rounded-[3px] bg-white/[0.06] hover:bg-amber-400 hover:text-stone-950 text-[7.5px] font-bold cursor-pointer"
            >
              LIM
            </button>
            <button
              ref={(el) => {
                if (el) jackAnchorRefs.current.set('master', el);
                else jackAnchorRefs.current.delete('master');
              }}
              type="button"
              data-jack-target-id="master"
              onClick={() => {
                if (selectedTrack && !isMasterSelected) {
                  commitFlRouting(selectedTrack.id, 'master', 'route_only');
                }
              }}
              onContextMenu={(e) => {
                if (!selectedTrack || isMasterSelected) return;
                e.preventDefault();
                e.stopPropagation();
                setRoutingMenu({
                  sourceId: selectedTrack.id,
                  targetId: 'master',
                  x: e.clientX,
                  y: e.clientY,
                });
              }}
              className={`px-1 py-0.5 rounded-[3px] border text-[7.5px] font-bold cursor-pointer ${
                dragRouting?.hoveredTargetId === 'master'
                  ? 'bg-[#57d99f] border-[#86efac] text-stone-950'
                  : 'bg-white/[0.06] border-white/[0.08] text-[#86efac]'
              }`}
              title="Master Bus Input Jack"
            >
              ▼
            </button>
          </div>
        </div>
        )}
      </div>

      {/* Optional Auto-Mirroring FL "Current" Utility Strip */}
      {density.showCurrentTrack && (
        <CurrentUtilityTrackStrip
          track={!isMasterSelected ? selectedTrack : allTracks[0]}
          widthPx={Math.max(76, stripWidthPx - 6)}
          heightClass={meterFaderHeightClass}
          heightPx={density.faderHeightPx}
          showOscilloscope={density.showCurrentOscilloscope}
          showAnalyzeButton={density.showMasterControlButtons}
          meterMode={viewMatrix.meterMode}
          onOpenAbleEqPro={onOpenAbleEqPro}
        />
      )}
    </div>
  );

  if (isDockedMinimized) {
    return (
      <div
        data-testid="bottom-track-controls-bar"
        data-mixer-minimized="true"
        onDoubleClick={(e) => {
          if ((e.target as HTMLElement).closest('button')) return;
          handleToggleMinimizeAction();
        }}
        style={{ height: '36px' }}
        className="w-full h-[36px] shrink-0 liquid-glass-mixer border-t border-b border-white/[0.1] px-3 flex items-center justify-between gap-2 text-[10px] font-mono select-none cursor-pointer"
        title="Double-click to expand Mixer"
      >
        <div className="flex items-center gap-2 min-w-0">
          {onToggleTrackControlsPlacement && (
            <button
              type="button"
              data-testid="bottom-controls-undock-btn"
              onClick={onToggleTrackControlsPlacement}
              className="px-1.5 py-0.5 rounded-[5px] bg-white/[0.05] border border-white/[0.08] text-[var(--daw-text-muted)] hover:text-[var(--daw-accent)] cursor-pointer whitespace-nowrap"
            >
              Timeline ↗
            </button>
          )}
          <span className="px-1.5 py-0.5 rounded-[5px] bg-[var(--daw-accent-soft)] border border-[var(--daw-accent-ring)] text-[var(--daw-accent)] font-bold text-[8.5px] flex items-center gap-1 shrink-0">
            <span>✦</span>
            <span>Mixer</span>
          </span>
          <span className="text-[9.5px] text-[var(--daw-text-muted)] truncate">
            {allTracks.length} Ch · {isMasterSelected ? 'Master Bus' : selectedTrack?.name || 'No Track'}
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-testid="mixer-minimize-toggle-btn"
            onClick={handleToggleMinimizeAction}
            className="px-2 py-0.5 rounded-[5px] border border-white/[0.1] bg-white/[0.06] hover:bg-white/[0.14] text-[#e6ece9] flex items-center gap-1 text-[9px] font-semibold cursor-pointer"
            title="Expand Mixer Console"
          >
            <Maximize2 className="w-2.5 h-2.5" />
            <span>Expand</span>
          </button>
          {onToggleFloating && (
            <button
              type="button"
              data-testid="mixer-float-toggle-btn"
              onClick={onToggleFloating}
              className="px-2 py-0.5 rounded-[5px] border border-[var(--daw-accent-ring)] bg-[var(--daw-accent-soft)] hover:bg-[var(--daw-accent)] text-[var(--daw-accent)] hover:text-stone-950 flex items-center gap-1 text-[9px] font-bold cursor-pointer"
              title="Float Mixer in a movable & resizable window"
            >
              <Maximize2 className="w-2.5 h-2.5" />
              <span>Float</span>
            </button>
          )}
          {onCloseMixer && (
            <button
              type="button"
              data-testid="mixer-close-btn"
              onClick={onCloseMixer}
              className="p-1 rounded-[5px] border border-white/[0.08] bg-white/[0.04] hover:border-red-400/50 hover:text-red-300 text-[var(--daw-text-muted)] cursor-pointer"
              title="Close Bottom Mixer"
              aria-label="Close Mixer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>
    );
  }

  const mainConsoleSurface = (
    <div
      data-testid="bottom-track-controls-bar"
      style={isFloating ? undefined : { height: `${resolvedHeightPx}px` }}
      className={`${
        isFloating ? 'flex-1 min-h-0' : 'shrink-0 border-t border-b border-black/30'
      } w-full liquid-glass-mixer flex flex-col text-[10px] font-mono select-none relative`}
    >
      {/* Top Vertical Resize Handle (Docked Mode Only) */}
      {!isFloating && (
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize AbleConsole Pro height"
          onMouseDown={(e) => {
            e.preventDefault();
            e.stopPropagation();
            heightStartRef.current = { y: e.clientY, height: resolvedHeightPx };
            setIsResizingHeight(true);
          }}
          className="h-1.5 w-full bg-white/[0.03] hover:bg-[var(--daw-accent)] cursor-ns-resize flex items-center justify-center transition-colors group shrink-0"
        >
          <div className="w-14 h-[2px] rounded-full bg-white/20 group-hover:bg-stone-950" />
        </div>
      )}

      {/* Organized 2-Tier Console Header: Primary Actions (Row 1) + View & Utility Strip (Row 2) */}
      <div className="border-b border-black/20 bg-transparent flex flex-col shrink-0">
        {/* Tier 1: Brand, Console Density, Add Channels, Routing & Window Controls */}
        <div
          onDoubleClick={(e) => {
            if (isFloating) return;
            if ((e.target as HTMLElement).closest('button, input, select')) return;
            handleToggleMinimizeAction();
          }}
          className="h-[28px] px-2.5 flex items-center justify-between gap-2 border-b border-white/[0.06]"
          title={!isFloating ? 'Double-click header to minimize Mixer' : undefined}
        >
          <div className="flex items-center gap-2 min-w-0">
            {!isFloating && onToggleTrackControlsPlacement && (
              <button
                type="button"
                data-testid="bottom-controls-undock-btn"
                onClick={onToggleTrackControlsPlacement}
                className="px-2 py-[2px] rounded-[5px] bg-white/[0.055] border border-white/[0.09] text-[var(--daw-text-muted)] hover:text-[var(--daw-accent)] hover:border-[var(--daw-accent-ring)] text-[8.5px] font-semibold cursor-pointer whitespace-nowrap transition-colors"
              >
                Timeline ↗
              </button>
            )}

            <span className="px-2 py-[2px] rounded-[5px] bg-[var(--daw-accent-soft)] border border-[var(--daw-accent-ring)] text-[var(--daw-accent)] font-bold text-[9px] flex items-center gap-1 shrink-0">
              <span>✦</span>
              <span>AbleConsole Pro</span>
            </span>

            {/* Layout / Width Mode Selector */}
            <div className="flex items-center gap-0.5 bg-black/45 p-[2px] rounded-[6px] border border-white/[0.08] text-[9px] shrink-0">
              {(['mini', 'compact', 'studio', 'wide'] as MixerLayoutMode[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  data-testid={`mixer-layout-${mode}`}
                  onClick={() => {
                    if (mode === 'mini') {
                      handleToggleMinimizeAction();
                      return;
                    }
                    if (controlledMinimized && onToggleMixerMinimized) {
                      onToggleMixerMinimized();
                    }
                    setLastExpandedMode(mode);
                    setCustomHeightPx(null);
                    setLayoutMode(mode);
                    updateViewMatrix({
                      widthMode:
                        mode === 'wide' ? 'wide' : mode === 'compact' ? 'compact' : 'standard',
                    });
                  }}
                  className={`px-2 py-[1.5px] rounded-[4px] capitalize cursor-pointer transition-colors ${
                    activeDisplayMode === mode
                      ? 'bg-[var(--daw-accent)] text-stone-950 font-bold'
                      : 'text-[var(--daw-text-muted)] hover:text-white'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>

            {spilledBusId && (
              <button
                type="button"
                onClick={() => onUpdateProjectConsole?.({ spilledBusId: null })}
                className="px-1.5 py-[2px] rounded-[4px] bg-[var(--daw-accent)] text-stone-950 font-bold text-[8px] cursor-pointer whitespace-nowrap flex items-center gap-0.5 shrink-0"
                title="Exit Bus Spill View"
              >
                <span>Spill</span>
                <X className="w-2.5 h-2.5" />
              </button>
            )}

            {activeFaderFlipReturn && (
              <button
                type="button"
                onClick={() => onUpdateProjectConsole?.({ faderFlipBusId: null })}
                className="px-1.5 py-[2px] rounded-[4px] bg-sky-400 text-stone-950 font-bold text-[8px] cursor-pointer whitespace-nowrap flex items-center gap-0.5 shrink-0"
              >
                <span>Flip:{activeFaderFlipReturn.returnSlot || 'R'}</span>
                <X className="w-2.5 h-2.5" />
              </button>
            )}
          </div>

          {/* Right Tier 1: Channel Creation, Auto-Routing & Window Controls */}
          <div className="flex items-center gap-1.5 shrink-0">
            {(onAddMidiTrack || onAddAudioTrack || onAddReturnTrack) && (
              <div className="flex items-center gap-0.5 bg-black/35 p-[2px] rounded-[6px] border border-white/[0.07]">
                {onAddMidiTrack && (
                  <button
                    type="button"
                    onClick={onAddMidiTrack}
                    className="px-1.5 py-[1.5px] rounded-[4px] hover:bg-white/[0.08] text-[var(--daw-text-muted)] hover:text-[var(--daw-accent)] text-[8px] font-semibold cursor-pointer flex items-center gap-0.5 transition-colors"
                    title="Add MIDI Channel"
                  >
                    <Plus className="w-2.5 h-2.5" />
                    <span>MIDI</span>
                  </button>
                )}
                {onAddAudioTrack && (
                  <button
                    type="button"
                    onClick={onAddAudioTrack}
                    className="px-1.5 py-[1.5px] rounded-[4px] hover:bg-white/[0.08] text-[var(--daw-text-muted)] hover:text-[var(--daw-accent)] text-[8px] font-semibold cursor-pointer flex items-center gap-0.5 transition-colors"
                    title="Add Audio Channel"
                  >
                    <Plus className="w-2.5 h-2.5" />
                    <span>Audio</span>
                  </button>
                )}
                {onAddReturnTrack && (
                  <button
                    type="button"
                    onClick={onAddReturnTrack}
                    className="px-1.5 py-[1.5px] rounded-[4px] bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 text-[8px] font-semibold cursor-pointer flex items-center gap-0.5 transition-colors"
                    title="Add Return / Aux Bus"
                  >
                    <Plus className="w-2.5 h-2.5" />
                    <span>Return</span>
                  </button>
                )}
              </div>
            )}

            {((onSplitTrackByChannel && selectedTrack && (selectedTrack.notes?.length || 0) > 0) ||
              (onAutoRouteTrackMixer && selectedTrack) ||
              onAutoRouteTracksSequential) && (
              <div className="flex items-center gap-0.5 bg-black/35 p-[2px] rounded-[6px] border border-white/[0.07]">
                {onSplitTrackByChannel && selectedTrack && (selectedTrack.notes?.length || 0) > 0 && (
                  <button
                    type="button"
                    data-testid="bottom-split-channel-btn"
                    onClick={() => onSplitTrackByChannel(selectedTrack.id)}
                    className="px-1.5 py-[1.5px] rounded-[4px] hover:bg-white/[0.08] text-[var(--daw-text-muted)] hover:text-white text-[8px] cursor-pointer"
                  >
                    Split
                  </button>
                )}
                {onAutoRouteTrackMixer && selectedTrack && (
                  <button
                    type="button"
                    data-testid="bottom-auto-route-btn"
                    onClick={(e) =>
                      e.shiftKey && onAutoRouteTracksSequential
                        ? onAutoRouteTracksSequential()
                        : onAutoRouteTrackMixer(selectedTrack.id)
                    }
                    className="px-1.5 py-[1.5px] rounded-[4px] hover:bg-white/[0.08] text-[var(--daw-text-muted)] hover:text-[var(--daw-accent)] text-[8px] cursor-pointer"
                    title="Ctrl+L: Route Track · Shift+Click / Shift+Ctrl+L: Route All Sequentially"
                  >
                    Mix ^L
                  </button>
                )}
                {onAutoRouteTracksSequential && (
                  <button
                    type="button"
                    data-testid="bottom-seq-route-btn"
                    onClick={onAutoRouteTracksSequential}
                    className="px-1.5 py-[1.5px] rounded-[4px] hover:bg-white/[0.08] text-[var(--daw-text-muted)] hover:text-[var(--daw-accent)] text-[8px] cursor-pointer"
                    title="Shift+Ctrl+L: Route Selected/Unrouted Tracks Sequentially"
                  >
                    Seq ⇧^L
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              data-testid="mixer-toggle-fx-inspector-btn"
              aria-pressed={showFxInspector}
              onClick={() => setShowFxInspector((v) => !v)}
              className={`px-2 py-[2px] rounded-[5px] border flex items-center gap-1 text-[8px] font-semibold cursor-pointer transition-colors ${
                showFxInspector
                  ? 'bg-[var(--daw-accent-soft)] border-[var(--daw-accent)] text-[var(--daw-accent)]'
                  : 'bg-white/[0.04] border-white/[0.08] text-[var(--daw-text-muted)] hover:text-white'
              }`}
            >
              <PanelRight className="w-2.5 h-2.5" />
              <span>FX Rack</span>
            </button>

            {!isFloating && (
              <div className="flex items-center gap-1 pl-1 border-l border-white/[0.08]">
                <button
                  type="button"
                  data-testid="mixer-minimize-toggle-btn"
                  onClick={handleToggleMinimizeAction}
                  className="px-1.5 py-[2px] rounded-[5px] border border-white/[0.08] bg-white/[0.04] hover:bg-white/[0.1] text-[var(--daw-text-muted)] hover:text-white flex items-center gap-0.5 text-[8px] font-semibold cursor-pointer"
                  title="Minimize Mixer into compact strip"
                >
                  <Minimize2 className="w-2.5 h-2.5" />
                  <span>Min</span>
                </button>
                {onToggleFloating && (
                  <button
                    type="button"
                    data-testid="mixer-float-toggle-btn"
                    onClick={onToggleFloating}
                    className="px-1.5 py-[2px] rounded-[5px] border border-[var(--daw-accent-ring)] bg-[var(--daw-accent-soft)] hover:bg-[var(--daw-accent)] text-[var(--daw-accent)] hover:text-stone-950 flex items-center gap-0.5 text-[8px] font-bold cursor-pointer transition-colors"
                    title="Float Mixer in a movable & resizable window"
                  >
                    <Maximize2 className="w-2.5 h-2.5" />
                    <span>Float</span>
                  </button>
                )}
                {onCloseMixer && (
                  <button
                    type="button"
                    data-testid="mixer-close-btn"
                    onClick={onCloseMixer}
                    className="p-0.5 rounded-[5px] border border-white/[0.08] bg-white/[0.04] hover:border-red-400/50 hover:text-red-300 text-[var(--daw-text-muted)] cursor-pointer"
                    title="Close Bottom Mixer"
                    aria-label="Close Mixer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Tier 2: View Matrix, Routing Strings, Meter/Trim/Dock Utilities, VCA & Snapshots */}
        <div className="h-[26px] px-2.5 flex items-center justify-between gap-2 bg-transparent">
          <div className="flex items-center gap-2 min-w-0 overflow-x-auto no-scrollbar">
            {/* View Matrix Strip Modules */}
            <div className="flex items-center gap-0.5 bg-black/20 p-[2px] rounded-[6px] border border-black/25 text-[9px] shrink-0">
              <span className="px-1.5 text-[7.5px] uppercase tracking-wider text-[var(--daw-text-subtle)] font-semibold hidden sm:inline">
                View
              </span>
              {(
                [
                  ['showIo', 'I/O'],
                  ['showRoutingStrings', 'Strings'],
                  ['showFxSlots', 'FX Slots'],
                  ['showConsoleStrip', 'Console'],
                  ['showTrackDelay', 'Delay'],
                  ['showCrossfader', 'X-Fader'],
                ] as Array<[keyof MixerViewMatrixState, string]>
              ).map(([key, label]) => {
                const active = Boolean(viewMatrix[key]);
                return (
                  <button
                    key={key}
                    type="button"
                    data-testid={`view-matrix-${key}`}
                    onClick={() => updateViewMatrix({ [key]: !active })}
                    className={`px-2 py-[1.5px] rounded-[4px] cursor-pointer whitespace-nowrap tracking-[0.01em] transition-colors ${
                      active
                        ? 'bg-white/[0.13] text-[#86efac] font-semibold'
                        : 'text-[var(--daw-text-subtle)] hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            {/* Strings Overlay + Opacity */}
            {viewMatrix.showRoutingStrings && (
              <div className="flex items-center gap-1.5 px-2 py-[1px] rounded-[5px] bg-black/35 border border-white/[0.07] text-[8px] shrink-0">
                <button
                  type="button"
                  onClick={() => updateViewMatrix({ showAllStrings: !viewMatrix.showAllStrings })}
                  className={`cursor-pointer whitespace-nowrap ${
                    viewMatrix.showAllStrings ? 'text-[#57d99f] font-bold' : 'text-[var(--daw-text-muted)] hover:text-white'
                  }`}
                  title="Show routing strings for all tracks simultaneously"
                >
                  All Strings
                </button>
                {viewMatrix.showAllStrings && (
                  <input
                    type="range"
                    aria-label="Routing Strings Opacity"
                    min={0.15}
                    max={1}
                    step={0.05}
                    value={viewMatrix.stringsOpacity}
                    onChange={(e) => updateViewMatrix({ stringsOpacity: Number(e.target.value) })}
                    className="w-11 h-1 accent-[#57d99f] cursor-pointer"
                  />
                )}
              </div>
            )}

            {/* Meter & Dock Controls Group */}
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                data-testid="mixer-meter-mode-btn"
                onClick={() =>
                  updateViewMatrix({
                    meterMode: viewMatrix.meterMode === 'waveform' ? 'led' : 'waveform',
                  })
                }
                className={`px-1.5 py-[1px] rounded-[4px] border text-[8px] cursor-pointer whitespace-nowrap flex items-center gap-1 transition-colors ${
                  viewMatrix.meterMode === 'waveform'
                    ? 'bg-[#57d99f]/20 border-[#57d99f]/50 text-[#57d99f] font-bold'
                    : 'bg-white/[0.04] border-white/[0.08] text-[var(--daw-text-muted)] hover:text-white'
                }`}
                title="Toggle LED vs Scrolling Waveform Meter Mode (Alt/Opt + W)"
              >
                <Activity className="w-2.5 h-2.5" />
                <span>{viewMatrix.meterMode === 'waveform' ? 'Wave' : 'LED'}</span>
              </button>

              <button
                type="button"
                onClick={() => updateViewMatrix({ relativeTrimMode: !viewMatrix.relativeTrimMode })}
                className={`px-1.5 py-[1px] rounded-[4px] border text-[8px] cursor-pointer whitespace-nowrap transition-colors ${
                  viewMatrix.relativeTrimMode
                    ? 'bg-amber-400/20 border-amber-300/60 text-amber-300 font-bold'
                    : 'bg-white/[0.04] border-white/[0.08] text-[var(--daw-text-muted)] hover:text-white'
                }`}
                title="Relative Trim Mode (-12..+12 dB trim over automated faders)"
              >
                Trim
              </button>

              <button
                type="button"
                onClick={() =>
                  updateViewMatrix({
                    dockSide: viewMatrix.dockSide === 'right' ? 'left' : 'right',
                  })
                }
                className="px-1.5 py-[1px] rounded-[4px] bg-white/[0.04] border border-white/[0.08] text-[var(--daw-text-muted)] hover:text-white text-[8px] cursor-pointer whitespace-nowrap"
                title="Pin Master + Current dock on Left or Right"
              >
                Dock:{viewMatrix.dockSide === 'right' ? 'R' : 'L'}
              </button>

              <button
                type="button"
                onClick={() => updateViewMatrix({ showCurrentTrack: !viewMatrix.showCurrentTrack })}
                className={`px-1.5 py-[1px] rounded-[4px] border text-[8px] cursor-pointer whitespace-nowrap transition-colors ${
                  viewMatrix.showCurrentTrack
                    ? 'bg-[#57d99f]/18 border-[#57d99f]/45 text-[#57d99f] font-semibold'
                    : 'bg-white/[0.04] border-white/[0.08] text-[var(--daw-text-subtle)] hover:text-white'
                }`}
                title="Show/Hide Auto-Mirroring Current Track Analyzer"
              >
                Current
              </button>
            </div>
          </div>

          {/* Right Tier 2: VCA Groups & Snapshots S1-S4 */}
          <div className="flex items-center gap-1.5 shrink-0 relative">
            <button
              type="button"
              onClick={() => setVcaPopoverOpen((v) => !v)}
              className={`px-2 py-[1px] rounded-[4px] border text-[8px] cursor-pointer whitespace-nowrap transition-colors ${
                vcaPopoverOpen || vcaGroupsSuspended
                  ? 'bg-amber-400/20 border-amber-300/55 text-amber-200 font-bold'
                  : 'bg-white/[0.04] border-white/[0.08] text-[var(--daw-text-muted)] hover:text-white'
              }`}
              title="Configure VCA / Link Groups, Trim Faders & Suspend"
            >
              VCA{vcaGroupsSuspended ? ' (Susp)' : ''}
            </button>

            <div className="flex items-center gap-0.5 bg-black/40 p-[1.5px] rounded-[4px] border border-white/[0.07] text-[8px]">
              <span className="px-1 text-[7px] uppercase tracking-wider text-[var(--daw-text-subtle)] hidden sm:inline">
                Snap
              </span>
              {['snap_1', 'snap_2', 'snap_3', 'snap_4'].map((snapId, idx) => {
                const saved = mixerSnapshots.find((s) => s.id === snapId);
                const isCur = activeMixerSnapshotId === snapId;
                return (
                  <button
                    key={snapId}
                    type="button"
                    onClick={(e) => {
                      if (e.shiftKey || !saved) {
                        const nextSnaps = captureMixerSnapshot(
                          {
                            id: 'cur',
                            name: 'Cur',
                            bpm: 120,
                            timeSignature: [4, 4],
                            tracks: allTracks,
                            selectedTrackId: selectedTrack?.id || '',
                            masterVolume,
                            isLooping: false,
                            loopStartBeat: 0,
                            loopEndBeat: 16,
                          },
                          snapId,
                          `Snap ${idx + 1}`,
                          mixerSnapshots
                        );
                        onUpdateProjectConsole?.({
                          mixerSnapshots: nextSnaps,
                          activeMixerSnapshotId: snapId,
                        });
                      } else {
                        const recalled = applyMixerSnapshot(
                          {
                            id: 'cur',
                            name: 'Cur',
                            bpm: 120,
                            timeSignature: [4, 4],
                            tracks: allTracks,
                            selectedTrackId: selectedTrack?.id || '',
                            masterVolume,
                            isLooping: false,
                            loopStartBeat: 0,
                            loopEndBeat: 16,
                          },
                          saved
                        );
                        onUpdateProjectConsole?.(
                          {
                            tracks: recalled.tracks,
                            masterVolume: recalled.masterVolume,
                            activeMixerSnapshotId: snapId,
                          },
                          `Recall Snap ${idx + 1}`
                        );
                      }
                    }}
                    title={
                      saved
                        ? `Click: Recall Snap ${idx + 1} · Shift+Click: Overwrite Snap ${idx + 1}`
                        : `Click to Save Snap ${idx + 1}`
                    }
                    className={`px-1.5 py-[0.5px] rounded-[3px] cursor-pointer font-bold transition-colors ${
                      isCur
                        ? 'bg-[#57d99f] text-stone-950'
                        : saved
                        ? 'bg-white/[0.1] text-[#86efac]'
                        : 'text-[var(--daw-text-subtle)] hover:text-white'
                    }`}
                  >
                    S{idx + 1}
                  </button>
                );
              })}
            </div>

            {/* VCA Groups Floating Popover */}
            {vcaPopoverOpen && (
              <div
                className="absolute right-0 top-full mt-1 z-50 w-[264px] rounded-[8px] bg-[#0d1311]/95 backdrop-blur-md border border-white/[0.12] shadow-2xl p-2 space-y-1.5 text-[8.5px]"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between border-b border-white/[0.08] pb-1">
                  <span className="font-bold text-[var(--daw-text)]">VCA / Link Groups</span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateProjectConsole?.({ vcaGroupsSuspended: !vcaGroupsSuspended })
                      }
                      className={`px-1.5 py-0.5 rounded border cursor-pointer ${
                        vcaGroupsSuspended
                          ? 'bg-amber-400 border-amber-300 text-stone-950 font-bold'
                          : 'bg-white/[0.05] border-white/[0.1] text-[var(--daw-text-muted)]'
                      }`}
                    >
                      {vcaGroupsSuspended ? 'Suspended' : 'Suspend All'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setVcaPopoverOpen(false)}
                      className="text-[var(--daw-text-subtle)] hover:text-white cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                {selectedTrack && !isMasterSelected && (
                  <div className="flex items-center justify-between gap-1 bg-black/35 rounded p-1 border border-white/[0.06]">
                    <span className="truncate text-[var(--daw-text-muted)]">
                      Link {selectedTrack.name}:
                    </span>
                    <select
                      aria-label="Assign Track to VCA Group"
                      value={selectedTrack.vcaGroupId || ''}
                      onChange={(e) =>
                        onUpdateTrack?.(selectedTrack.id, { vcaGroupId: e.target.value || null })
                      }
                      className="px-1 py-0.5 rounded bg-black/60 border border-white/[0.1] text-[8.5px] text-white cursor-pointer"
                    >
                      <option value="">None</option>
                      {vcaGroups.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="space-y-1">
                  {vcaGroups.map((vca) => (
                    <div
                      key={vca.id}
                      className="flex items-center gap-1.5 bg-black/30 rounded p-1 border border-white/[0.06]"
                    >
                      <span
                        className="w-2 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: vca.color }}
                      />
                      <span className="w-12 truncate font-semibold">{vca.name}</span>
                      <input
                        type="range"
                        aria-label={`${vca.name} VCA Trim`}
                        min={0}
                        max={1.2}
                        step={0.01}
                        value={vca.volume}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          onUpdateProjectConsole?.({
                            vcaGroups: vcaGroups.map((g) =>
                              g.id === vca.id ? { ...g, volume: val } : g
                            ),
                          });
                        }}
                        onDoubleClick={() =>
                          onUpdateProjectConsole?.({
                            vcaGroups: vcaGroups.map((g) =>
                              g.id === vca.id ? { ...g, volume: 1.0 } : g
                            ),
                          })
                        }
                        className="flex-1 h-1 accent-[var(--daw-accent)] cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateProjectConsole?.({
                            vcaGroups: vcaGroups.map((g) =>
                              g.id === vca.id ? { ...g, mute: !g.mute } : g
                            ),
                          })
                        }
                        className={`px-1 rounded border text-[7.5px] font-bold cursor-pointer ${
                          vca.mute
                            ? 'bg-red-500 border-red-400 text-white'
                            : 'bg-white/[0.05] border-white/[0.08] text-[var(--daw-text-muted)]'
                        }`}
                      >
                        M
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateProjectConsole?.({
                            spilledBusId: spilledBusId === vca.id ? null : vca.id,
                          })
                        }
                        className={`px-1 rounded border text-[7.5px] font-bold cursor-pointer ${
                          spilledBusId === vca.id
                            ? 'bg-[var(--daw-accent)] border-[var(--daw-accent)] text-stone-950'
                            : 'bg-white/[0.05] border-white/[0.08] text-[var(--daw-text-muted)]'
                        }`}
                      >
                        Spill
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Track Minimap / Quick-Jump Bar */}
      {density.showMinimap && centerInserts.length > 0 && (
        <div
          data-testid="mixer-track-minimap"
          onClick={(e) => {
            const sc = stripsContainerRef.current;
            if (!sc) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            const maxScroll = Math.max(0, sc.scrollWidth - sc.clientWidth);
            sc.scrollTo({ left: ratio * maxScroll, behavior: 'smooth' });
          }}
          className="h-[10px] px-2 bg-transparent border-b border-black/20 flex items-center gap-[2px] cursor-pointer relative shrink-0"
          title="Track Minimap — Click anywhere to jump horizontally across mixer strips"
        >
          {centerInserts.map((t) => {
            const isSel = !isMasterSelected && t.id === selectedTrack?.id;
            return (
              <div
                key={t.id}
                className={`flex-1 h-[4px] rounded-full transition-opacity ${
                  isSel ? 'opacity-100 ring-1 ring-white/50' : 'opacity-45 hover:opacity-80'
                }`}
                style={{ backgroundColor: t.color || '#57d99f' }}
              />
            );
          })}
        </div>
      )}

      {/* Main Console Body */}
      <div className="flex-1 min-h-0 flex items-stretch overflow-hidden relative">
        {/* Non-scrolling Canvas + Scrollable Strips Wrapper */}
        <div ref={canvasWrapperRef} className="flex-1 min-w-0 relative flex items-stretch overflow-hidden">
          <AbleConsoleRoutingCanvas
            visible={viewMatrix.showRoutingStrings && density.showRoutingJack}
            allTracks={allTracks}
            selectedTrack={selectedTrack}
            isMasterSelected={isMasterSelected}
            showAllStrings={viewMatrix.showAllStrings}
            stringsOpacity={viewMatrix.stringsOpacity}
            wrapperRef={canvasWrapperRef}
            scrollContainerRef={stripsContainerRef}
            jackAnchorRefs={jackAnchorRefs}
            stripAnchorRefs={stripAnchorRefs}
            dragState={dragRouting}
          />

          <div
            ref={stripsContainerRef}
            onScroll={handleContainerScroll}
            className="flex-1 min-w-0 flex items-stretch gap-1.5 p-1.5 overflow-x-auto overflow-y-hidden no-scrollbar"
          >
            {viewMatrix.dockSide === 'left' && renderMasterAndCurrentDock()}

            {/* Center Viewport-Culled Insert Strips */}
            <div className="flex items-stretch gap-1.5 shrink-0">
              {leftSpacerPx > 0 && <div style={{ width: `${leftSpacerPx}px` }} className="shrink-0" />}
              {visibleInserts.map((trk, idx) =>
                renderTrackStrip(trk, idx, false)
              )}
              {rightSpacerPx > 0 && <div style={{ width: `${rightSpacerPx}px` }} className="shrink-0" />}
            </div>

            {/* Return / Send Buses behind a subtle Frosted Divider */}
            {returnTracks.length > 0 && (
              <div className="flex items-stretch gap-1.5 shrink-0 pl-2 ml-0.5 border-l border-black/20 bg-transparent rounded-r-[8px] pr-1">
                {returnTracks.map((ret, idx) => renderTrackStrip(ret, idx, true))}
              </div>
            )}

            {viewMatrix.dockSide === 'right' && renderMasterAndCurrentDock()}
          </div>
        </div>

        {/* Right-Side FX Slots & Master Control Room Inspector */}
        {showFxInspector && (
          <>
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize inspector width"
              data-testid="bottom-controls-side-resize"
              onMouseDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                resizeStartRef.current = { x: e.clientX, width: inspectorWidth };
                setIsResizingSide(true);
              }}
              className="w-1.5 h-full flex items-center justify-center cursor-ew-resize shrink-0 group border-l border-black/25 hover:bg-[var(--daw-accent)]/25 transition-colors"
            >
              <div
                className={`w-[2px] h-10 rounded-full ${
                  isResizingSide ? 'bg-[var(--daw-accent)]' : 'bg-white/15 group-hover:bg-[var(--daw-accent)]'
                }`}
              />
            </div>

            <div
              data-testid="bottom-track-inspector"
              style={{ width: `${inspectorWidth}px` }}
              className="h-full liquid-glass-mixer-panel flex flex-col justify-between shrink-0 overflow-hidden"
            >
              {/* Inspector Header + Tab Switch */}
              <div className="px-2 py-1 border-b border-black/20 flex items-center justify-between gap-1 bg-transparent shrink-0">
                <div className="flex items-center gap-1 min-w-0">
                  <button
                    type="button"
                    onClick={() => setInspectorTab('fx')}
                    className={`px-1.5 py-[1px] rounded text-[8px] font-bold cursor-pointer ${
                      inspectorTab === 'fx'
                        ? 'bg-[var(--daw-accent)] text-stone-950'
                        : 'bg-white/[0.05] text-[var(--daw-text-muted)]'
                    }`}
                  >
                    FX & EQ
                  </button>
                  <button
                    type="button"
                    onClick={() => setInspectorTab('controlroom')}
                    className={`px-1.5 py-[1px] rounded text-[8px] font-bold cursor-pointer flex items-center gap-0.5 ${
                      inspectorTab === 'controlroom'
                        ? 'bg-[var(--daw-accent)] text-stone-950'
                        : 'bg-white/[0.05] text-[var(--daw-text-muted)]'
                    }`}
                  >
                    <Volume2 className="w-2.5 h-2.5" />
                    <span>Monitor</span>
                  </button>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <span className="text-[8.5px] font-semibold truncate max-w-[90px] text-[var(--daw-text)]">
                    {isMasterSelected ? 'Master' : selectedTrack?.name || '—'}
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenAbleEqPro?.(inspectorTargetId)}
                    className="px-1.5 py-[1px] rounded bg-[#57d99f]/15 border border-[#57d99f]/45 text-[#57d99f] hover:bg-[#57d99f] hover:text-stone-950 text-[7.5px] font-bold cursor-pointer"
                  >
                    + EQ
                  </button>
                </div>
              </div>

              {/* Inspector Body */}
              <div className="flex-1 min-h-0 overflow-y-auto p-1.5 space-y-1.5 no-scrollbar">
                {inspectorTab === 'controlroom' ? (
                  <AbleConsoleControlRoom
                    controlRoom={controlRoom}
                    allTracks={allTracks}
                    onChangeControlRoom={(nextCr) =>
                      onUpdateProjectConsole?.({ masterControlRoom: nextCr })
                    }
                    onSelectReferenceSessionTrack={(refId, active) => {
                      if (!refId || !onUpdateProjectConsole) return;
                      onUpdateProjectConsole({
                        tracks: allTracks.map((t) => ({
                          ...t,
                          solo: active ? t.id === refId : false,
                        })),
                      });
                    }}
                  />
                ) : (
                  <>
                    <AbleConsoleStripFxStack
                      targetId={inspectorTargetId}
                      track={!isMasterSelected ? selectedTrack : undefined}
                      fxChain={inspectedFxChain}
                      postFaderStartIndex={
                        !isMasterSelected ? selectedTrack?.postFaderFxStartIndex : undefined
                      }
                      fxBypassed={!isMasterSelected ? selectedTrack?.fxBypassed : false}
                      userPresets={channelStripPresets}
                      onToggleTrackFxBypass={
                        !isMasterSelected && selectedTrack
                          ? () =>
                              onUpdateTrack?.(selectedTrack.id, {
                                fxBypassed: !selectedTrack.fxBypassed,
                              })
                          : undefined
                      }
                      onChangePostFaderIndex={
                        !isMasterSelected && selectedTrack
                          ? (idx2) =>
                              onUpdateTrack?.(selectedTrack.id, { postFaderFxStartIndex: idx2 })
                          : undefined
                      }
                      onToggleFxCard={(instId) => onToggleMasterFxCard?.(inspectorTargetId, instId)}
                      onUpdateFxMix={(instId, mix) =>
                        onUpdateMasterFxCardMix?.(inspectorTargetId, instId, mix)
                      }
                      onInspectFx={(instId, fxId) =>
                        fxId === 'parametric_eq'
                          ? onOpenAbleEqPro?.(inspectorTargetId)
                          : !isMasterSelected && selectedTrack
                          ? onInspectTrackFx?.(selectedTrack.id, instId)
                          : undefined
                      }
                      onAddQuickFx={(fxId) => onAddMasterFxToTarget?.(inspectorTargetId, fxId)}
                      onReorderFx={(fromIdx, toIdx) => {
                        if (onReorderTrackFx) {
                          onReorderTrackFx(inspectorTargetId, fromIdx, toIdx);
                        } else if (!isMasterSelected && selectedTrack) {
                          const res = reorderFxChainSlot(
                            selectedTrack.masterFxChain || [],
                            fromIdx,
                            toIdx,
                            selectedTrack.postFaderFxStartIndex
                          );
                          onUpdateTrack?.(selectedTrack.id, {
                            masterFxChain: res.chain,
                            postFaderFxStartIndex: res.postFaderStartIndex,
                          });
                        }
                      }}
                      onCopyFxFromExternal={(srcId, instId) =>
                        onCopyFxToTrack?.(srcId, instId, inspectorTargetId)
                      }
                      onApplyStripPreset={
                        !isMasterSelected && selectedTrack
                          ? (patch) => onUpdateTrack?.(selectedTrack.id, patch)
                          : undefined
                      }
                      onSaveStripPreset={(preset) =>
                        onUpdateProjectConsole?.(
                          { channelStripPresets: [...channelStripPresets, preset] },
                          `Save Strip Preset: ${preset.name}`
                        )
                      }
                    />

                    {/* Channel Mini EQ Curve + Quick Tone Dials */}
                    {selectedTrack && !isMasterSelected && (
                      <div className="rounded-[6px] bg-black/35 border border-white/[0.08] p-1.5 flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onOpenAbleEqPro?.(selectedTrack.id)}
                          className="flex-1 h-[42px] rounded-[4px] bg-[#0a0f0d] border border-white/[0.08] hover:border-[#57d99f]/50 relative overflow-hidden cursor-pointer group"
                        >
                          <svg viewBox="0 0 120 40" className="w-full h-full">
                            <line
                              x1="0"
                              y1="20"
                              x2="120"
                              y2="20"
                              stroke="rgba(255,255,255,0.09)"
                              strokeDasharray="2 2"
                            />
                            {(() => {
                              const lo = selectedTrack.fx?.lowShelfGainDb ?? 0;
                              const hi = selectedTrack.fx?.highShelfGainDb ?? 0;
                              const lpf = selectedTrack.fx?.filterCutoff ?? 16000;
                              const lpfX = Math.max(
                                40,
                                Math.min(118, (Math.log10(Math.max(80, lpf)) - 1.9) * 50)
                              );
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

                        <div className="flex items-center gap-1 shrink-0">
                          <RotaryKnob
                            label="Lo"
                            value={selectedTrack.fx?.lowShelfGainDb ?? 0}
                            min={-12}
                            max={12}
                            step={0.5}
                            defaultValue={0}
                            size={18}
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
                            size={18}
                            compact
                            hideUnderText
                            color="#38bdf8"
                            formatValue={(v) =>
                              v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}Hz`
                            }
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
                            size={18}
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
                  </>
                )}
              </div>

              {/* Inspector Footer */}
              <div className="px-2 py-1 border-t border-white/[0.07] bg-black/30 flex items-center justify-between gap-2 text-[7.5px] text-[var(--daw-text-muted)] shrink-0">
                <span className="flex items-center gap-1 tabular-nums">
                  <Clock className="w-2.5 h-2.5 text-sky-400" />
                  <span>PDC {selectedTrack?.inputLatencyMs ?? 0} ms</span>
                </span>
                <span className="flex items-center gap-1 truncate">
                  <Layers className="w-2.5 h-2.5 text-[#57d99f]" />
                  <span className="truncate">
                    Out:{' '}
                    {isMasterSelected
                      ? 'Audio Interface'
                      : selectedTrack?.outputTargetId === 'none'
                      ? 'Sidechain Only'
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

      {/* Horizontal DJ A/B Crossfader Bar */}
      {density.showCrossfaderBar && (
        <AbleConsoleCrossfaderBar
          position={crossfaderPosition}
          onChange={(pos) => onUpdateProjectConsole?.({ crossfaderPosition: pos })}
        />
      )}

      {/* Cycle / Feedback Loop Guard Toast */}
      {cycleToast && (
        <div
          role="status"
          className="fixed bottom-14 left-1/2 -translate-x-1/2 z-[130] px-3 py-1.5 rounded-[7px] bg-rose-950/95 border border-rose-400/50 text-rose-200 text-[10px] font-mono shadow-2xl"
        >
          {cycleToast}
        </div>
      )}

      {/* FL Studio 4-Option Right-Click Routing Context Menu */}
      {routingMenu && (
        <AbleConsoleRoutingContextMenu
          menu={routingMenu}
          sourceName={
            allTracks.find((t) => t.id === routingMenu.sourceId)?.name || 'Source'
          }
          targetName={
            routingMenu.targetId === 'master'
              ? 'Master'
              : allTracks.find((t) => t.id === routingMenu.targetId)?.name || 'Target'
          }
          isConnected={
            routingMenu.targetId === 'master'
              ? true
              : getFlLinkStatus(
                  allTracks.find((t) => t.id === routingMenu.sourceId),
                  routingMenu.targetId
                ).connected
          }
          onSelectAction={(action) => {
            commitFlRouting(routingMenu.sourceId, routingMenu.targetId, action);
            setRoutingMenu(null);
          }}
          onClose={() => setRoutingMenu(null)}
        />
      )}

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

  if (isFloating && typeof document !== 'undefined') {
    const startDragMove = (e: React.MouseEvent) => {
      if ((e.target as HTMLElement).closest('button, input, select')) return;
      e.preventDefault();
      floatDragRef.current = {
        kind: 'move',
        startX: e.clientX,
        startY: e.clientY,
        startLeft: floatingRect.x,
        startTop: floatingRect.y,
        startWidth: floatingRect.width,
        startHeight: floatingRect.height,
      };
    };

    const startResize = (dir: 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw') => (e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      floatDragRef.current = {
        kind: `resize-${dir}`,
        startX: e.clientX,
        startY: e.clientY,
        startLeft: floatingRect.x,
        startTop: floatingRect.y,
        startWidth: floatingRect.width,
        startHeight: floatingRect.height,
      };
    };

    const windowHeight = effectiveFloatMinimized ? 36 : floatingRect.height;

    return createPortal(
      <div
        data-testid="floating-mixer-window"
        role="dialog"
        aria-label="Floating AbleConsole Pro Mixer"
        className={`fixed flex flex-col rounded-[11px] liquid-glass-popover border border-white/[0.14] overflow-hidden select-none z-[96] fl-drag-wiggle-active ${
          floatWiggleStyle.isMoving
            ? 'shadow-[0_28px_72px_rgba(0,0,0,0.68),0_0_24px_var(--daw-accent-ring)]'
            : 'shadow-[0_24px_64px_rgba(0,0,0,0.6)]'
        }`}
        style={{
          left: `${floatingRect.x}px`,
          top: `${floatingRect.y}px`,
          width: `${floatingRect.width}px`,
          height: `${windowHeight}px`,
          transform: floatWiggleStyle.isMoving
            ? formatDragWiggleTransform(
                floatWiggleStyle.angleDeg,
                floatWiggleStyle.scale,
                floatWiggleStyle.liftY
              )
            : undefined,
        }}
      >
        {/* 8-Way Resize Edges when expanded */}
        {!effectiveFloatMinimized && (
          <>
            <div onMouseDown={startResize('n')} className="absolute -top-1 left-2 right-2 h-2 cursor-ns-resize z-30" />
            <div onMouseDown={startResize('s')} className="absolute -bottom-1 left-2 right-2 h-2 cursor-ns-resize z-30" />
            <div onMouseDown={startResize('e')} className="absolute top-2 bottom-2 -right-1 w-2 cursor-ew-resize z-30" />
            <div onMouseDown={startResize('w')} className="absolute top-2 bottom-2 -left-1 w-2 cursor-ew-resize z-30" />
            <div onMouseDown={startResize('nw')} className="absolute -top-1 -left-1 w-3 h-3 cursor-nwse-resize z-40" />
            <div onMouseDown={startResize('ne')} className="absolute -top-1 -right-1 w-3 h-3 cursor-nesw-resize z-40" />
            <div onMouseDown={startResize('sw')} className="absolute -bottom-1 -left-1 w-3 h-3 cursor-nesw-resize z-40" />
            <div onMouseDown={startResize('se')} className="absolute -bottom-1 -right-1 w-3 h-3 cursor-nwse-resize z-40" />
          </>
        )}

        {/* Draggable Title Bar */}
        <div
          onMouseDown={startDragMove}
          onDoubleClick={handleToggleMinimizeAction}
          className="h-9 px-3 border-b border-white/[0.08] bg-black/45 flex items-center justify-between gap-2 cursor-move shrink-0 font-mono"
        >
          <div className="flex items-center gap-2 min-w-0">
            <GripHorizontal className="w-3.5 h-3.5 text-[var(--daw-text-subtle)] shrink-0" />
            <span className="text-[11px] font-bold text-[var(--daw-accent)] truncate">
              ✦ AbleConsole Pro Mixer
            </span>
            <span className="text-[9.5px] text-[var(--daw-text-muted)] truncate">
              {allTracks.length} Ch · {selectedTrack ? selectedTrack.name : 'Master'}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-testid="mixer-minimize-toggle-btn"
              onClick={handleToggleMinimizeAction}
              className="flex items-center gap-1 px-2 py-0.5 rounded-[5px] bg-white/[0.06] hover:bg-white/[0.14] border border-white/[0.1] text-[9.5px] text-[var(--daw-text-muted)] hover:text-white cursor-pointer"
              title={effectiveFloatMinimized ? 'Restore Mixer Window' : 'Minimize Mixer Window'}
            >
              {effectiveFloatMinimized ? (
                <>
                  <Maximize2 className="w-2.5 h-2.5" />
                  <span>Expand</span>
                </>
              ) : (
                <>
                  <Minimize2 className="w-2.5 h-2.5" />
                  <span>Min</span>
                </>
              )}
            </button>
            {onToggleFloating && (
              <button
                type="button"
                data-testid="mixer-float-toggle-btn"
                onClick={onToggleFloating}
                className="flex items-center gap-1 px-2 py-0.5 rounded-[5px] bg-white/[0.06] hover:bg-[var(--daw-accent-soft)] border border-white/[0.1] hover:border-[var(--daw-accent)] text-[9.5px] text-[var(--daw-text-muted)] hover:text-[var(--daw-accent)] cursor-pointer"
                title="Dock Mixer at Bottom"
              >
                <PanelBottom className="w-2.5 h-2.5" />
                <span>Dock</span>
              </button>
            )}
            {onCloseMixer && (
              <button
                type="button"
                data-testid="mixer-close-btn"
                onClick={onCloseMixer}
                className="p-1 rounded-[5px] text-[var(--daw-text-subtle)] hover:text-red-300 hover:bg-red-950/35 cursor-pointer"
                title="Close Mixer"
                aria-label="Close Floating Mixer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {!effectiveFloatMinimized && mainConsoleSurface}
      </div>,
      document.body
    );
  }

  return mainConsoleSurface;
};
