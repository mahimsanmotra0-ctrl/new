import React, { useMemo, useRef, useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronRight,
  FlipVertical,
  Minimize2,
  Power,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { AutomationCurveType, AutomationLane, AutomationPoint } from '../types/daw';
import {
  LfoStampShape,
  applyLfoStampToPoints,
  createDefaultAutomationLane,
  denormalizeAutomationValue,
  generateLfoStampPoints,
  interpolateAutomationSegment,
  simplifyAutomationPoints,
  transformAutomationRange,
  upsertAutomationPoint,
} from '../utils/automationEngine';
import {
  commitOverlayAutomationLane,
  getOverlayParamCandidates,
  resolveTrackOverlayAutomationLane,
} from '../utils/automationOverlayMath';
import type { Track } from '../types/daw';

interface AutomationLanesOverlayProps {
  lanes: AutomationLane[];
  totalBeats: number;
  pixelsPerBeat: number;
  heightPx?: number;
  onUpdateLane: (lane: AutomationLane) => void;
  onRemoveLane?: (laneId: string) => void;
  focusedParamId?: string | null;
}

const CURVE_OPTIONS: Array<{ id: AutomationCurveType; label: string }> = [
  { id: 'linear', label: 'Linear' },
  { id: 'scurve', label: 'S-Curve' },
  { id: 'exp', label: 'Exp / Log' },
  { id: 'step', label: 'Step' },
];

function formatAutomationDomainValue(lane: AutomationLane, domainVal: number): string {
  if (lane.unit === '%') {
    if (lane.max <= 2) return `${Math.round(domainVal * 100)}%`;
    return `${Math.round(domainVal)}%`;
  }
  if (lane.unit === 'Hz') {
    return domainVal >= 1000 ? `${(domainVal / 1000).toFixed(2)} kHz` : `${Math.round(domainVal)} Hz`;
  }
  if (lane.unit === 'dB') {
    return `${domainVal > 0 ? '+' : ''}${domainVal.toFixed(1)} dB`;
  }
  if (lane.unit === 's') {
    return domainVal < 0.1 ? `${Math.round(domainVal * 1000)} ms` : `${domainVal.toFixed(2)} s`;
  }
  if (lane.unit === 'st') {
    return `${domainVal > 0 ? '+' : ''}${Math.round(domainVal)} st`;
  }
  if (lane.unit === 'ct') {
    return `${domainVal > 0 ? '+' : ''}${Math.round(domainVal)} ct`;
  }
  if (lane.unit === 'Q') {
    return `Q ${domainVal.toFixed(1)}`;
  }
  if (lane.paramId === 'track:pan') {
    if (Math.abs(domainVal) < 0.04) return 'C';
    return domainVal < 0 ? `${Math.round(-domainVal * 50)}L` : `${Math.round(domainVal * 50)}R`;
  }
  return `${domainVal.toFixed(2)}${lane.unit || ''}`;
}

export interface TrackAutomationSurfaceOverlayProps {
  trackId: string;
  trackColor?: string;
  lanes?: AutomationLane[];
  totalBeats: number;
  pixelsPerBeat: number;
  windowOriginPx?: number;
  surfaceWidthPx: number;
  laneHeightPx: number;
  volume?: number;
  pan?: number;
  fx?: Track['fx'];
  focusedParamId?: string | null;
  isMaster?: boolean;
  readOnly?: boolean;
  onCommitLane: (updatedLanes: AutomationLane[], editedLane: AutomationLane) => void;
  onAddSubLane?: (lane: AutomationLane) => void;
}

/**
 * Ableton Live-style Automation Envelope rendered directly ON TOP OF a track lane (or Master row).
 * Shows the active automation curve over audio waveforms / MIDI notes so curves are visible & editable
 * immediately when Automation Mode (A) is toggled on, without needing to open separate sub-lanes first.
 */
export const TrackAutomationSurfaceOverlay: React.FC<TrackAutomationSurfaceOverlayProps> = ({
  trackId,
  trackColor = '#57d99f',
  lanes = [],
  totalBeats,
  pixelsPerBeat,
  windowOriginPx = 0,
  surfaceWidthPx,
  laneHeightPx,
  volume = 0.85,
  pan = 0,
  fx,
  focusedParamId,
  isMaster = false,
  readOnly = false,
  onCommitLane,
  onAddSubLane,
}) => {
  const [selectedParamId, setSelectedParamId] = useState<string | null>(null);
  const [selectedPointId, setSelectedPointId] = useState<string | null>(null);

  const candidates = useMemo(() => {
    if (isMaster) {
      return [
        {
          paramId: 'master:volume',
          paramLabel: 'Master Vol',
          min: 0,
          max: 1.2,
          defaultValue: volume,
          unit: '%',
        },
      ];
    }
    return getOverlayParamCandidates({ volume, pan, fx });
  }, [isMaster, volume, pan, fx]);

  const effectiveSelectedParam =
    selectedParamId || focusedParamId || lanes[0]?.paramId || candidates[0]?.paramId || 'track:volume';

  const { lane, isVirtual } = useMemo(
    () =>
      resolveTrackOverlayAutomationLane({
        trackId,
        trackColor,
        lanes,
        selectedParamId: effectiveSelectedParam,
        focusedParamId,
        volume,
        pan,
        fx,
      }),
    [trackId, trackColor, lanes, effectiveSelectedParam, focusedParamId, volume, pan, fx]
  );

  // If Master row resolved a fallback track:volume virtual lane, label it nicely
  const displayLane = useMemo(() => {
    if (!isMaster) return lane;
    const masterMatch = lanes.find((l) => l.paramId === 'master:volume');
    if (masterMatch) return masterMatch;
    return {
      ...lane,
      paramId: 'master:volume',
      paramLabel: 'Master Vol',
    };
  }, [isMaster, lane, lanes]);

  const sortedPoints = useMemo(
    () => [...(displayLane.points || [])].sort((a, b) => a.beat - b.beat),
    [displayLane.points]
  );

  const authoredPassiveLanes = useMemo(
    () =>
      lanes.filter(
        (l) => !l.bypassed && Array.isArray(l.points) && l.points.length >= 2
      ),
    [lanes]
  );

  const svgHeight = Math.max(30, laneHeightPx - 18);
  const svgWidth = Math.max(320, surfaceWidthPx);
  const accentColor = 'var(--daw-accent, #57d99f)';
  const strokeHex = '#57d99f';
  const gradId = `trk_auto_surface_${trackId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;

  const buildLanePaths = (pts: AutomationPoint[]) => {
    const ordered = [...pts].sort((a, b) => a.beat - b.beat);
    if (ordered.length === 0) return { pathD: '', areaD: '' };
    const coords: Array<{ x: number; y: number }> = [];
    const firstY = Math.max(4, Math.min(svgHeight - 4, (1 - ordered[0].value) * svgHeight));
    coords.push({ x: 0, y: firstY });

    for (let i = 0; i < ordered.length - 1; i++) {
      const p0 = ordered[i];
      const p1 = ordered[i + 1];
      const samples = p0.curve === 'linear' && Math.abs(p0.tension) < 0.01 ? 2 : 24;
      for (let s = 0; s <= samples; s++) {
        const t = s / samples;
        const beat = p0.beat + (p1.beat - p0.beat) * t;
        const val = interpolateAutomationSegment(p0.value, p1.value, t, p0.curve, p0.tension);
        coords.push({
          x: beat * pixelsPerBeat - windowOriginPx,
          y: Math.max(4, Math.min(svgHeight - 4, (1 - val) * svgHeight)),
        });
      }
    }
    const lastPt = ordered[ordered.length - 1];
    coords.push({
      x: svgWidth,
      y: Math.max(4, Math.min(svgHeight - 4, (1 - lastPt.value) * svgHeight)),
    });

    const line = coords
      .map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
      .join(' ');
    const fill = `${line} L${svgWidth.toFixed(1)},${svgHeight} L0,${svgHeight} Z`;
    return { pathD: line, areaD: fill };
  };

  const { pathD, areaD } = useMemo(
    () => buildLanePaths(sortedPoints),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sortedPoints, pixelsPerBeat, windowOriginPx, svgHeight, svgWidth]
  );

  if (readOnly && authoredPassiveLanes.length === 0) {
    return null;
  }

  const activePoint =
    sortedPoints.find((p) => p.id === selectedPointId) ||
    sortedPoints[sortedPoints.length - 1] ||
    sortedPoints[0];

  const activeValueLabel = activePoint
    ? formatAutomationDomainValue(
        displayLane,
        denormalizeAutomationValue(displayLane, activePoint.value)
      )
    : '—';

  const commitUpdatedPoints = (nextPoints: AutomationPoint[]) => {
    const editedLane: AutomationLane = {
      ...displayLane,
      points: nextPoints,
    };
    const nextLanes = commitOverlayAutomationLane(lanes, editedLane);
    onCommitLane(nextLanes, editedLane);
  };

  const handleLineClick = (e: React.MouseEvent<SVGElement>) => {
    e.stopPropagation();
    const svgEl =
      e.currentTarget instanceof SVGSVGElement
        ? e.currentTarget
        : e.currentTarget.ownerSVGElement;
    const rect = svgEl?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    const xPx = e.clientX - rect.left + windowOriginPx;
    const yPx = e.clientY - rect.top;
    const beat = Math.max(0, Math.min(totalBeats, xPx / Math.max(1, pixelsPerBeat)));
    const value = Math.max(0, Math.min(1, 1 - yPx / rect.height));
    const newPt: AutomationPoint = {
      id: `apt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      beat: Number(beat.toFixed(3)),
      value: Number(value.toFixed(3)),
      curve: 'linear',
      tension: 0,
    };
    setSelectedPointId(newPt.id);
    commitUpdatedPoints(upsertAutomationPoint(sortedPoints, newPt, 0.08));
  };

  const handleDragPoint = (pt: AutomationPoint, startMouseX: number, startMouseY: number) => {
    const startBeat = pt.beat;
    const startVal = pt.value;
    const onMove = (ev: MouseEvent) => {
      const fine = ev.shiftKey ? 0.25 : 1;
      const dxBeats = ((ev.clientX - startMouseX) * fine) / Math.max(8, pixelsPerBeat);
      const dyNorm = (-(ev.clientY - startMouseY) * fine) / Math.max(24, svgHeight);
      const nextPt: AutomationPoint = {
        ...pt,
        beat: Math.max(0, Math.min(totalBeats, Number((startBeat + dxBeats).toFixed(3)))),
        value: Math.max(0, Math.min(1, Number((startVal + dyNorm).toFixed(3)))),
      };
      commitUpdatedPoints(
        upsertAutomationPoint(
          sortedPoints.filter((p) => p.id !== pt.id),
          nextPt,
          0.01
        )
      );
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleDragSegmentTension = (p0: AutomationPoint, startMouseY: number) => {
    const baseTension = p0.tension || 0;
    const onMove = (ev: MouseEvent) => {
      const fine = ev.shiftKey ? 0.35 : 1;
      const delta = (-(ev.clientY - startMouseY) * fine) / 48;
      const nextTension = Math.max(-1, Math.min(1, Number((baseTension + delta).toFixed(2))));
      commitUpdatedPoints(
        sortedPoints.map((p) => (p.id === p0.id ? { ...p, tension: nextTension } : p))
      );
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const glowFilterId = `trk_auto_glow_${trackId.replace(/[^a-zA-Z0-9_-]/g, '_')}`;

  return (
    <div
      data-testid={`track-auto-overlay-${trackId}`}
      className="absolute inset-0 z-[26] pointer-events-none flex items-end"
    >
      {/* On-Track SVG Automation Curve & Breakpoints */}
      <svg
        width={svgWidth}
        height={svgHeight}
        className="absolute inset-0 block pointer-events-none select-none"
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeHex} stopOpacity={0.045} />
            <stop offset="55%" stopColor={strokeHex} stopOpacity={0.01} />
            <stop offset="100%" stopColor={strokeHex} stopOpacity={0} />
          </linearGradient>
          <filter id={glowFilterId} x="-10%" y="-20%" width="120%" height="140%">
            <feGaussianBlur stdDeviation="0.4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {readOnly ? (
          authoredPassiveLanes.map((aLane, laneIdx) => {
            const paths = buildLanePaths(aLane.points || []);
            const laneColor = laneIdx === 0 ? strokeHex : (aLane.color || strokeHex);
            return (
              <g key={aLane.id}>
                {laneIdx === 0 && paths.areaD && (
                  <path
                    d={paths.areaD}
                    fill={`url(#${gradId})`}
                    opacity={0.22}
                    pointerEvents="none"
                  />
                )}
                {paths.pathD && (
                  <path
                    d={paths.pathD}
                    fill="none"
                    stroke={laneColor}
                    strokeWidth={laneIdx === 0 ? 1.65 : 1.25}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeOpacity={laneIdx === 0 ? 0.94 : 0.62}
                    pointerEvents="none"
                  />
                )}
              </g>
            );
          })
        ) : (
          <>
            {areaD && (
              <path
                d={areaD}
                fill={`url(#${gradId})`}
                pointerEvents="none"
              />
            )}
            {pathD && (
              <path
                d={pathD}
                fill="none"
                stroke="transparent"
                strokeWidth={12}
                className="pointer-events-auto cursor-crosshair"
                onMouseDown={(e) => {
                  if (e.button !== 0) return;
                  if (e.altKey && sortedPoints.length >= 2) {
                    e.stopPropagation();
                    const svgEl = e.currentTarget.ownerSVGElement;
                    const rect = svgEl?.getBoundingClientRect();
                    if (!rect) return;
                    const clickBeat = (e.clientX - rect.left + windowOriginPx) / Math.max(1, pixelsPerBeat);
                    const segIdx = sortedPoints.findIndex(
                      (p, i) => i < sortedPoints.length - 1 && clickBeat >= p.beat && clickBeat <= sortedPoints[i + 1].beat
                    );
                    if (segIdx >= 0) {
                      handleDragSegmentTension(sortedPoints[segIdx], e.clientY);
                    }
                    return;
                  }
                  if (!e.altKey) e.stopPropagation();
                }}
                onClick={(e) => {
                  if (e.altKey) return;
                  handleLineClick(e);
                }}
                onDoubleClick={(e) => e.stopPropagation()}
              />
            )}
            {pathD && (
              <path
                d={pathD}
                fill="none"
                stroke={strokeHex}
                strokeWidth={1.65}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeOpacity={0.92}
                filter={`url(#${glowFilterId})`}
                pointerEvents="none"
              />
            )}
          </>
        )}

        {/* Circular Segment Curve Bending Nodes (drag vertically to bend, double-click to reset, right-click to cycle curve) */}
        {!readOnly &&
          sortedPoints.slice(0, -1).map((p0, idx) => {
          const p1 = sortedPoints[idx + 1];
          if ((p1.beat - p0.beat) * pixelsPerBeat < 24) return null;
          const midBeat = (p0.beat + p1.beat) / 2;
          const midVal = interpolateAutomationSegment(p0.value, p1.value, 0.5, p0.curve, p0.tension);
          const cx = midBeat * pixelsPerBeat - windowOriginPx;
          if (cx < -12 || cx > svgWidth + 12) return null;
          const cy = Math.max(4, Math.min(svgHeight - 4, (1 - midVal) * svgHeight));
          const isBent = Math.abs(p0.tension || 0) > 0.02 || p0.curve !== 'linear';
          return (
            <g
              key={`st_${p0.id}`}
              className={`group/bend pointer-events-auto cursor-ns-resize transition-opacity ${
                isBent ? 'opacity-95' : 'opacity-65 hover:opacity-100'
              }`}
              onClick={(e) => e.stopPropagation()}
              onMouseDown={(e) => {
                if (e.button !== 0) return;
                e.stopPropagation();
                handleDragSegmentTension(p0, e.clientY);
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                commitUpdatedPoints(
                  sortedPoints.map((p) =>
                    p.id === p0.id ? { ...p, tension: 0, curve: 'linear' } : p
                  )
                );
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                const order: AutomationCurveType[] = ['linear', 'scurve', 'exp', 'step'];
                const nextCurve = order[(order.indexOf(p0.curve) + 1) % order.length];
                commitUpdatedPoints(
                  sortedPoints.map((p) =>
                    p.id === p0.id ? { ...p, curve: nextCurve } : p
                  )
                );
              }}
            >
              <title>{`Drag vertically to bend curve (${p0.curve}, ${(p0.tension || 0).toFixed(2)}) · Double-click reset · Right-click cycle shape`}</title>
              <circle cx={cx} cy={cy} r={7.5} fill="transparent" />
              <circle
                cx={cx}
                cy={cy}
                r={isBent ? 5.6 : 4.8}
                fill={strokeHex}
                fillOpacity={isBent ? 0.14 : 0}
                stroke={strokeHex}
                strokeOpacity={isBent ? 0.35 : 0}
                strokeWidth={0.8}
              />
              <circle
                cx={cx}
                cy={cy}
                r={3.2}
                fill="#07100c"
                stroke={strokeHex}
                strokeOpacity={isBent ? 0.95 : 0.72}
                strokeWidth={1.35}
              />
              <circle
                cx={cx}
                cy={cy}
                r={isBent ? 1.35 : 1}
                fill={isBent ? '#ffffff' : strokeHex}
                fillOpacity={isBent ? 0.95 : 0.65}
              />
            </g>
          );
        })}

        {!readOnly &&
          sortedPoints.map((pt) => {
          const cx = pt.beat * pixelsPerBeat - windowOriginPx;
          if (cx < -12 || cx > svgWidth + 12) return null;
          const cy = Math.max(4, Math.min(svgHeight - 4, (1 - pt.value) * svgHeight));
          const isSel = selectedPointId === pt.id;
          const domVal = formatAutomationDomainValue(
            displayLane,
            denormalizeAutomationValue(displayLane, pt.value)
          );
          return (
            <g key={pt.id}>
              {isSel && (
                <circle
                  cx={cx}
                  cy={cy}
                  r={6}
                  fill="none"
                  stroke={strokeHex}
                  strokeOpacity={0.38}
                  strokeWidth={1}
                  pointerEvents="none"
                />
              )}
              <circle
                cx={cx}
                cy={cy}
                r={isSel ? 3.5 : 2.7}
                fill={isSel ? '#ffffff' : strokeHex}
                stroke="#07100c"
                strokeWidth={1.25}
                className="pointer-events-auto cursor-grab active:cursor-grabbing"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedPointId(pt.id);
                  if (e.altKey) {
                    commitUpdatedPoints(sortedPoints.filter((p) => p.id !== pt.id));
                  }
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  commitUpdatedPoints(sortedPoints.filter((p) => p.id !== pt.id));
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  commitUpdatedPoints(sortedPoints.filter((p) => p.id !== pt.id));
                }}
                onMouseDown={(e) => {
                  if (e.button !== 0 || e.altKey) return;
                  e.stopPropagation();
                  setSelectedPointId(pt.id);
                  handleDragPoint(pt, e.clientX, e.clientY);
                }}
              >
                <title>{`${displayLane.paramLabel}: ${domVal} @ Beat ${pt.beat.toFixed(2)} (Drag • Shift+Drag fine • Double-click/Right-click delete)`}</title>
              </circle>
            </g>
          );
        })}
      </svg>

      {/* Compact Sticky Overlay Controls Pill in Bottom-Left Corner (only when Automation Mode is active) */}
      {!readOnly && (
      <div
        data-testid={`track-auto-overlay-badge-${trackId}`}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
        className="sticky left-2 bottom-1 ml-2 mb-1 w-max z-[28] pointer-events-auto flex items-center gap-1.5 px-1.5 py-[1px] rounded-[5px] bg-[#0a120e]/88 border border-[#57d99f]/40 shadow-md text-[8px] font-mono backdrop-blur-xs"
      >
        <span
          className="w-1.5 h-1.5 rounded-full shrink-0"
          style={{ backgroundColor: accentColor }}
        />
        {candidates.length > 1 ? (
          <select
            aria-label="Automation overlay parameter"
            data-testid={`track-auto-param-select-${trackId}`}
            value={displayLane.paramId}
            onChange={(e) => setSelectedParamId(e.target.value)}
            className="bg-transparent text-[#57d99f] font-bold uppercase tracking-wider focus:outline-none cursor-pointer"
          >
            {candidates.map((c) => (
              <option key={c.paramId} value={c.paramId} className="bg-[#0e1511] text-white">
                {c.paramLabel}
              </option>
            ))}
          </select>
        ) : (
          <span className="text-[#57d99f] font-bold uppercase tracking-wider">
            {displayLane.paramLabel}
          </span>
        )}
        <span className="text-[#d6ded9] tabular-nums">{activeValueLabel}</span>
        {isVirtual && (
          <span className="text-[7.5px] text-[#7d9288] hidden sm:inline">Line</span>
        )}
        {onAddSubLane && (
          <button
            type="button"
            data-testid={`track-auto-expand-lane-btn-${trackId}`}
            onClick={() => {
              const cand =
                candidates.find((c) => c.paramId === displayLane.paramId) || candidates[0];
              const materialized = isVirtual
                ? createDefaultAutomationLane(
                    trackId,
                    cand.paramId,
                    cand.paramLabel,
                    trackColor,
                    cand.min,
                    cand.max,
                    cand.defaultValue,
                    cand.unit
                  )
                : displayLane;
              onAddSubLane(materialized);
            }}
            className="px-1 py-0.2 rounded bg-[#57d99f]/20 hover:bg-[#57d99f] text-[#57d99f] hover:text-[#08130e] font-bold cursor-pointer transition-colors"
            title="Pin as separate expandable sub-lane below track"
          >
            + Lane
          </button>
        )}
      </div>
      )}
    </div>
  );
};

export const AutomationLanesOverlay: React.FC<AutomationLanesOverlayProps> = ({
  lanes,
  totalBeats,
  pixelsPerBeat,
  heightPx = 78,
  onUpdateLane,
  onRemoveLane,
  focusedParamId,
}) => {
  const [selectedPointId, setSelectedPointId] = useState<string | null>(null);
  const [lfoStampShape, setLfoStampShape] = useState<LfoStampShape>('sine');
  const [lfoCycles, setLfoCycles] = useState<number>(4);
  const svgWidth = Math.max(400, totalBeats * pixelsPerBeat);

  if (!lanes || lanes.length === 0) return null;

  return (
    <div
      data-testid="automation-lanes-overlay"
      className="flex flex-col w-full bg-[#090e0c]/90 border-t border-[var(--daw-accent)]/30 backdrop-blur-xs"
    >
      {lanes.map((lane) => (
        <SingleAutomationLaneCanvas
          key={lane.id}
          lane={lane}
          totalBeats={totalBeats}
          pixelsPerBeat={pixelsPerBeat}
          svgWidth={svgWidth}
          heightPx={lane.expanded ? Math.max(heightPx, 86) : 44}
          selectedPointId={selectedPointId}
          lfoStampShape={lfoStampShape}
          lfoCycles={lfoCycles}
          isFocused={Boolean(focusedParamId && lane.paramId === focusedParamId)}
          onChangeStampShape={setLfoStampShape}
          onChangeStampCycles={setLfoCycles}
          onSelectPoint={setSelectedPointId}
          onUpdateLane={onUpdateLane}
          onRemoveLane={onRemoveLane}
        />
      ))}
    </div>
  );
};

interface SingleAutomationLaneCanvasProps {
  lane: AutomationLane;
  totalBeats: number;
  pixelsPerBeat: number;
  svgWidth: number;
  heightPx: number;
  selectedPointId: string | null;
  lfoStampShape: LfoStampShape;
  lfoCycles: number;
  isFocused: boolean;
  onChangeStampShape: (s: LfoStampShape) => void;
  onChangeStampCycles: (c: number) => void;
  onSelectPoint: (id: string | null) => void;
  onUpdateLane: (lane: AutomationLane) => void;
  onRemoveLane?: (id: string) => void;
}

const SingleAutomationLaneCanvas: React.FC<SingleAutomationLaneCanvasProps> = ({
  lane,
  totalBeats,
  pixelsPerBeat,
  svgWidth,
  heightPx,
  selectedPointId,
  lfoStampShape,
  lfoCycles,
  isFocused,
  onChangeStampShape,
  onChangeStampCycles,
  onSelectPoint,
  onUpdateLane,
  onRemoveLane,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sortedPoints = useMemo(
    () => [...(lane.points || [])].sort((a, b) => a.beat - b.beat),
    [lane.points]
  );
  const accentColor = lane.color || '#57d99f';
  const gradId = `auto_fill_${lane.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`;

  // Build both stroke path and translucent area path underneath
  const { pathD, areaD } = useMemo(() => {
    if (sortedPoints.length === 0) return { pathD: '', areaD: '' };
    const coords: Array<{ x: number; y: number }> = [];
    const firstY = Math.max(3, Math.min(heightPx - 3, (1 - sortedPoints[0].value) * heightPx));
    coords.push({ x: 0, y: firstY });

    for (let i = 0; i < sortedPoints.length - 1; i++) {
      const p0 = sortedPoints[i];
      const p1 = sortedPoints[i + 1];
      const samples = p0.curve === 'linear' && Math.abs(p0.tension) < 0.01 ? 2 : 24;
      for (let s = 0; s <= samples; s++) {
        const t = s / samples;
        const beat = p0.beat + (p1.beat - p0.beat) * t;
        const val = interpolateAutomationSegment(p0.value, p1.value, t, p0.curve, p0.tension);
        coords.push({
          x: beat * pixelsPerBeat,
          y: Math.max(3, Math.min(heightPx - 3, (1 - val) * heightPx)),
        });
      }
    }
    const lastPt = sortedPoints[sortedPoints.length - 1];
    coords.push({
      x: svgWidth,
      y: Math.max(3, Math.min(heightPx - 3, (1 - lastPt.value) * heightPx)),
    });

    const line = coords
      .map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
      .join(' ');
    const fill = `${line} L${svgWidth.toFixed(1)},${heightPx} L0,${heightPx} Z`;
    return { pathD: line, areaD: fill };
  }, [sortedPoints, pixelsPerBeat, heightPx, svgWidth]);

  const activePoint =
    sortedPoints.find((p) => p.id === selectedPointId) ||
    sortedPoints[sortedPoints.length - 1] ||
    sortedPoints[0];

  const activeDomainDisplay = activePoint
    ? formatAutomationDomainValue(lane, denormalizeAutomationValue(lane, activePoint.value))
    : '—';

  const handleCanvasClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const xPx = e.clientX - rect.left;
    const yPx = e.clientY - rect.top;
    const beat = Math.max(0, Math.min(totalBeats, xPx / pixelsPerBeat));
    const value = Math.max(0, Math.min(1, 1 - yPx / rect.height));
    const newPt: AutomationPoint = {
      id: `apt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      beat: Number(beat.toFixed(3)),
      value: Number(value.toFixed(3)),
      curve: 'linear',
      tension: 0,
    };
    onSelectPoint(newPt.id);
    onUpdateLane({
      ...lane,
      points: upsertAutomationPoint(sortedPoints, newPt, 0.08),
    });
  };

  const handleDragPoint = (pt: AutomationPoint, startMouseX: number, startMouseY: number) => {
    const startBeat = pt.beat;
    const startVal = pt.value;
    const onMove = (ev: MouseEvent) => {
      const fine = ev.shiftKey ? 0.25 : 1;
      const dxBeats = ((ev.clientX - startMouseX) * fine) / Math.max(8, pixelsPerBeat);
      const dyNorm = (-(ev.clientY - startMouseY) * fine) / Math.max(24, heightPx);
      const nextPt: AutomationPoint = {
        ...pt,
        beat: Math.max(0, Math.min(totalBeats, Number((startBeat + dxBeats).toFixed(3)))),
        value: Math.max(0, Math.min(1, Number((startVal + dyNorm).toFixed(3)))),
      };
      onUpdateLane({
        ...lane,
        points: upsertAutomationPoint(
          sortedPoints.filter((p) => p.id !== pt.id),
          nextPt,
          0.01
        ),
      });
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleDragTension = (p0: AutomationPoint, startMouseY: number) => {
    const baseTension = p0.tension || 0;
    const onMove = (ev: MouseEvent) => {
      const fine = ev.shiftKey ? 0.35 : 1;
      const delta = (-(ev.clientY - startMouseY) * fine) / 48;
      const nextTension = Math.max(-1, Math.min(1, Number((baseTension + delta).toFixed(2))));
      onUpdateLane({
        ...lane,
        points: sortedPoints.map((p) => (p.id === p0.id ? { ...p, tension: nextTension } : p)),
      });
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <div
      ref={containerRef}
      data-testid={`automation-lane-${lane.paramId}`}
      className={`flex flex-col border-b border-white/[0.08] transition-opacity ${
        lane.bypassed ? 'opacity-45' : ''
      } ${isFocused ? 'bg-[color-mix(in_srgb,var(--daw-accent)_4%,transparent)]' : ''}`}
    >
      {/* Ableton-Caliber Sticky Lane Header */}
      <div className="sticky left-0 z-20 w-max max-w-[96vw] flex items-center gap-2 px-2 py-0.5 bg-[#0b110e]/95 border-b border-white/[0.07] text-[9px] whitespace-nowrap">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onUpdateLane({ ...lane, expanded: !lane.expanded })}
            className="text-[var(--daw-text-muted)] hover:text-white cursor-pointer"
            aria-label={lane.expanded ? 'Collapse automation lane' : 'Expand automation lane'}
          >
            {lane.expanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
          </button>
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: accentColor, boxShadow: `0 0 6px ${accentColor}88` }}
          />
          <span
            style={{ color: accentColor }}
            className="font-mono font-bold uppercase tracking-wider"
          >
            {lane.paramLabel}
          </span>
          <span
            data-testid={`automation-lane-readout-${lane.paramId}`}
            className="px-1.5 py-0.2 rounded-[4px] bg-white/[0.06] border border-white/[0.08] font-mono text-[8.5px] text-[#e6ece9] tabular-nums"
          >
            {activeDomainDisplay}
          </span>
          <button
            type="button"
            onClick={() => onUpdateLane({ ...lane, bypassed: !lane.bypassed })}
            className={`flex items-center gap-0.5 px-1.5 py-0.2 rounded-[4px] border cursor-pointer transition-colors ${
              lane.bypassed
                ? 'border-red-500/40 text-red-300 bg-red-500/15'
                : 'border-[var(--daw-accent)]/40 text-[var(--daw-accent)] bg-[var(--daw-accent)]/10'
            }`}
            title="Bypass / Enable automation lane"
          >
            <Power className="w-2.5 h-2.5" />
            <span>{lane.bypassed ? 'Off' : 'On'}</span>
          </button>

          {activePoint && (
            <select
              aria-label="Segment curve shape"
              value={activePoint.curve}
              onChange={(e) =>
                onUpdateLane({
                  ...lane,
                  points: sortedPoints.map((p) =>
                    p.id === activePoint.id ? { ...p, curve: e.target.value as AutomationCurveType } : p
                  ),
                })
              }
              className="bg-black/50 border border-white/12 rounded-[4px] px-1 py-0.2 text-[8.5px] text-white cursor-pointer"
            >
              {CURVE_OPTIONS.map((c) => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </select>
          )}
        </div>

        {/* LFO Stamp & Curve Transform Tools */}
        <div className="flex items-center gap-1 border-l border-white/[0.08] pl-2">
          <div className="flex items-center gap-1 bg-black/40 border border-white/10 rounded-[4px] px-1 py-0.2">
            <Activity className="w-2.5 h-2.5 text-[var(--daw-accent)]" />
            <select
              aria-label="LFO stamp waveform"
              value={lfoStampShape}
              onChange={(e) => onChangeStampShape(e.target.value as LfoStampShape)}
              className="bg-transparent text-[8.5px] text-white focus:outline-none cursor-pointer"
            >
              <option value="sine">Sine</option>
              <option value="triangle">Triangle</option>
              <option value="saw">Saw</option>
              <option value="square">Square</option>
              <option value="random">Random</option>
            </select>
            <input
              type="number"
              min={1}
              max={32}
              value={lfoCycles}
              onChange={(e) => onChangeStampCycles(Number(e.target.value))}
              className="w-7 bg-black/50 border border-white/15 rounded text-center text-white font-mono text-[8.5px] tabular-nums"
              title="LFO stamp cycles"
            />
            <button
              type="button"
              onClick={() => {
                const stamped = generateLfoStampPoints({
                  startBeat: 0,
                  endBeat: Math.min(16, totalBeats),
                  shape: lfoStampShape,
                  cycles: lfoCycles,
                });
                onUpdateLane({
                  ...lane,
                  points: applyLfoStampToPoints(sortedPoints, 0, Math.min(16, totalBeats), stamped),
                });
              }}
              className="px-1 rounded-[3px] bg-[var(--daw-accent)]/20 hover:bg-[var(--daw-accent)]/35 text-[var(--daw-accent)] font-bold cursor-pointer flex items-center gap-0.5"
              title="Stamp LFO curve across bars 1-4"
            >
              <Sparkles className="w-2.5 h-2.5" />
              <span>Stamp</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() =>
              onUpdateLane({
                ...lane,
                points: transformAutomationRange(sortedPoints, 0, totalBeats, { invert: true }),
              })
            }
            className="px-1.5 py-0.2 rounded-[4px] bg-black/40 border border-white/12 text-[var(--daw-text-muted)] hover:text-white cursor-pointer flex items-center gap-0.5"
            title="Invert automation curve"
          >
            <FlipVertical className="w-2.5 h-2.5" />
            <span>Inv</span>
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdateLane({
                ...lane,
                points: transformAutomationRange(sortedPoints, 0, totalBeats, { skewTiltDelta: 0.25 }),
              })
            }
            className="px-1.5 py-0.2 rounded-[4px] bg-black/40 border border-white/12 text-[var(--daw-text-muted)] hover:text-white cursor-pointer"
            title="Tilt automation upward across timeline"
          >
            Tilt+
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdateLane({
                ...lane,
                points: simplifyAutomationPoints(sortedPoints, 0.03),
              })
            }
            className="px-1.5 py-0.2 rounded-[4px] bg-black/40 border border-white/12 text-[var(--daw-text-muted)] hover:text-white cursor-pointer flex items-center gap-0.5"
            title="Simplify / thin redundant breakpoints"
          >
            <Minimize2 className="w-2.5 h-2.5" />
            <span>Thin</span>
          </button>

          {onRemoveLane && (
            <button
              type="button"
              onClick={() => onRemoveLane(lane.id)}
              className="p-0.5 text-red-400/80 hover:text-red-300 cursor-pointer"
              title="Remove automation lane"
            >
              <Trash2 className="w-2.5 h-2.5" />
            </button>
          )}
        </div>
      </div>

      {/* SVG Interactive Automation Curve Canvas */}
      <svg
        width={svgWidth}
        height={heightPx}
        onMouseDown={(e) => {
          if (e.button === 0 && e.altKey && sortedPoints.length >= 2) {
            e.stopPropagation();
            const rect = e.currentTarget.getBoundingClientRect();
            const clickBeat = (e.clientX - rect.left) / Math.max(1, pixelsPerBeat);
            const segIdx = sortedPoints.findIndex(
              (p, i) => i < sortedPoints.length - 1 && clickBeat >= p.beat && clickBeat <= sortedPoints[i + 1].beat
            );
            if (segIdx >= 0) {
              handleDragTension(sortedPoints[segIdx], e.clientY);
            }
          }
        }}
        onClick={(e) => {
          if (e.altKey) return;
          handleCanvasClick(e);
        }}
        className="block cursor-crosshair select-none"
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={accentColor} stopOpacity={0.055} />
            <stop offset="60%" stopColor={accentColor} stopOpacity={0.012} />
            <stop offset="100%" stopColor={accentColor} stopOpacity={0} />
          </linearGradient>
          <filter id={`${gradId}_glow`} x="-10%" y="-20%" width="120%" height="140%">
            <feGaussianBlur stdDeviation="0.45" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Clean solid reference guides */}
        {[0.25, 0.5, 0.75].map((ratio) => (
          <line
            key={ratio}
            x1={0}
            x2={svgWidth}
            y1={heightPx * ratio}
            y2={heightPx * ratio}
            stroke={ratio === 0.5 ? 'rgba(255,255,255,0.09)' : 'rgba(255,255,255,0.045)'}
            strokeWidth={1}
          />
        ))}

        {areaD && <path d={areaD} fill={`url(#${gradId})`} />}

        {pathD && (
          <path
            d={pathD}
            fill="none"
            stroke={accentColor}
            strokeWidth={1.7}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeOpacity={0.94}
            filter={`url(#${gradId}_glow)`}
          />
        )}

        {/* Circular Segment Curve Bending Nodes */}
        {sortedPoints.slice(0, -1).map((p0, idx) => {
          const p1 = sortedPoints[idx + 1];
          if ((p1.beat - p0.beat) * pixelsPerBeat < 22) return null;
          const midBeat = (p0.beat + p1.beat) / 2;
          const midVal = interpolateAutomationSegment(p0.value, p1.value, 0.5, p0.curve, p0.tension);
          const cx = midBeat * pixelsPerBeat;
          const cy = Math.max(4, Math.min(heightPx - 4, (1 - midVal) * heightPx));
          const isBent = Math.abs(p0.tension || 0) > 0.02 || p0.curve !== 'linear';
          return (
            <g
              key={`t_${p0.id}`}
              className={`cursor-ns-resize transition-opacity ${
                isBent ? 'opacity-95' : 'opacity-70 hover:opacity-100'
              }`}
              onClick={(e) => e.stopPropagation()}
              onMouseDown={(e) => {
                if (e.button !== 0) return;
                e.stopPropagation();
                handleDragTension(p0, e.clientY);
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                onUpdateLane({
                  ...lane,
                  points: sortedPoints.map((p) =>
                    p.id === p0.id ? { ...p, tension: 0, curve: 'linear' } : p
                  ),
                });
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                const order: AutomationCurveType[] = ['linear', 'scurve', 'exp', 'step'];
                const nextCurve = order[(order.indexOf(p0.curve) + 1) % order.length];
                onUpdateLane({
                  ...lane,
                  points: sortedPoints.map((p) =>
                    p.id === p0.id ? { ...p, curve: nextCurve } : p
                  ),
                });
              }}
            >
              <title>{`Drag vertically to bend curve (${p0.curve}, ${(p0.tension || 0).toFixed(2)}) · Double-click reset · Right-click cycle shape`}</title>
              <circle cx={cx} cy={cy} r={8} fill="transparent" />
              <circle
                cx={cx}
                cy={cy}
                r={isBent ? 5.8 : 5}
                fill={accentColor}
                fillOpacity={isBent ? 0.14 : 0}
                stroke={accentColor}
                strokeOpacity={isBent ? 0.38 : 0}
                strokeWidth={0.85}
              />
              <circle
                cx={cx}
                cy={cy}
                r={3.4}
                fill="#0a130f"
                stroke={accentColor}
                strokeOpacity={isBent ? 0.96 : 0.78}
                strokeWidth={1.35}
              />
              <circle
                cx={cx}
                cy={cy}
                r={isBent ? 1.4 : 1.05}
                fill={isBent ? '#ffffff' : accentColor}
                fillOpacity={isBent ? 0.95 : 0.7}
              />
            </g>
          );
        })}

        {/* Crisp Breakpoint Nodes */}
        {sortedPoints.map((pt) => {
          const cx = pt.beat * pixelsPerBeat;
          const cy = Math.max(4, Math.min(heightPx - 4, (1 - pt.value) * heightPx));
          const isSel = selectedPointId === pt.id;
          const domVal = formatAutomationDomainValue(lane, denormalizeAutomationValue(lane, pt.value));
          return (
            <g key={pt.id}>
              {isSel && (
                <circle
                  cx={cx}
                  cy={cy}
                  r={6.2}
                  fill="none"
                  stroke={accentColor}
                  strokeOpacity={0.4}
                  strokeWidth={1.1}
                />
              )}
              <circle
                cx={cx}
                cy={cy}
                r={isSel ? 3.8 : 2.9}
                fill={isSel ? '#ffffff' : accentColor}
                stroke="#0a130f"
                strokeWidth={1.3}
                className="cursor-grab active:cursor-grabbing"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectPoint(pt.id);
                  if (e.altKey) {
                    onUpdateLane({
                      ...lane,
                      points: sortedPoints.filter((p) => p.id !== pt.id),
                    });
                  }
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  onUpdateLane({
                    ...lane,
                    points: sortedPoints.filter((p) => p.id !== pt.id),
                  });
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onUpdateLane({
                    ...lane,
                    points: sortedPoints.filter((p) => p.id !== pt.id),
                  });
                }}
                onMouseDown={(e) => {
                  if (e.button !== 0 || e.altKey) return;
                  e.stopPropagation();
                  onSelectPoint(pt.id);
                  handleDragPoint(pt, e.clientX, e.clientY);
                }}
              >
                <title>{`Beat ${pt.beat.toFixed(2)} • ${domVal} (Drag • Shift+Drag fine • Double-click/Right-click delete)`}</title>
              </circle>
            </g>
          );
        })}
      </svg>
    </div>
  );
};
