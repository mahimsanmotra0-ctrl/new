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
  denormalizeAutomationValue,
  generateLfoStampPoints,
  interpolateAutomationSegment,
  simplifyAutomationPoints,
  transformAutomationRange,
  upsertAutomationPoint,
} from '../utils/automationEngine';

interface AutomationLanesOverlayProps {
  lanes: AutomationLane[];
  totalBeats: number;
  pixelsPerBeat: number;
  heightPx?: number;
  onUpdateLane: (lane: AutomationLane) => void;
  onRemoveLane?: (laneId: string) => void;
}

const CURVE_OPTIONS: Array<{ id: AutomationCurveType; label: string }> = [
  { id: 'linear', label: 'Linear' },
  { id: 'scurve', label: 'S-Curve' },
  { id: 'exp', label: 'Exp / Log' },
  { id: 'step', label: 'Step' },
];

export const AutomationLanesOverlay: React.FC<AutomationLanesOverlayProps> = ({
  lanes,
  totalBeats,
  pixelsPerBeat,
  heightPx = 76,
  onUpdateLane,
  onRemoveLane,
}) => {
  const [selectedPointId, setSelectedPointId] = useState<string | null>(null);
  const [lfoStampShape, setLfoStampShape] = useState<LfoStampShape>('sine');
  const [lfoCycles, setLfoCycles] = useState<number>(4);
  const svgWidth = Math.max(400, totalBeats * pixelsPerBeat);

  if (!lanes || lanes.length === 0) return null;

  return (
    <div
      data-testid="automation-lanes-overlay"
      className="flex flex-col gap-1 w-full bg-[#090d0b]/85 border-t border-[var(--daw-accent)]/35"
    >
      {lanes.map((lane) => (
        <SingleAutomationLaneCanvas
          key={lane.id}
          lane={lane}
          totalBeats={totalBeats}
          pixelsPerBeat={pixelsPerBeat}
          svgWidth={svgWidth}
          heightPx={lane.expanded ? Math.max(heightPx, 92) : 52}
          selectedPointId={selectedPointId}
          lfoStampShape={lfoStampShape}
          lfoCycles={lfoCycles}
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
  const accentColor = lane.color || 'var(--daw-accent)';

  // Build SVG path matching curve shapes + tension exactly
  const pathD = useMemo(() => {
    if (sortedPoints.length === 0) return '';
    const coords: Array<{ x: number; y: number }> = [];
    const firstX = 0;
    const firstY = (1 - sortedPoints[0].value) * heightPx;
    coords.push({ x: firstX, y: firstY });

    for (let i = 0; i < sortedPoints.length - 1; i++) {
      const p0 = sortedPoints[i];
      const p1 = sortedPoints[i + 1];
      const samples = p0.curve === 'linear' && Math.abs(p0.tension) < 0.01 ? 2 : 16;
      for (let s = 0; s <= samples; s++) {
        const t = s / samples;
        const beat = p0.beat + (p1.beat - p0.beat) * t;
        const val = interpolateAutomationSegment(p0.value, p1.value, t, p0.curve, p0.tension);
        coords.push({
          x: beat * pixelsPerBeat,
          y: Math.max(2, Math.min(heightPx - 2, (1 - val) * heightPx)),
        });
      }
    }
    const lastPt = sortedPoints[sortedPoints.length - 1];
    coords.push({
      x: svgWidth,
      y: Math.max(2, Math.min(heightPx - 2, (1 - lastPt.value) * heightPx)),
    });

    return coords.map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`).join(' ');
  }, [sortedPoints, pixelsPerBeat, heightPx, svgWidth]);

  const activePoint = sortedPoints.find((p) => p.id === selectedPointId) || sortedPoints[0];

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
      const dxBeats = (ev.clientX - startMouseX) / Math.max(8, pixelsPerBeat);
      const dyNorm = -(ev.clientY - startMouseY) / Math.max(24, heightPx);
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
      const delta = -(ev.clientY - startMouseY) / 48;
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
      className={`flex flex-col border-b border-white/10 ${lane.bypassed ? 'opacity-45' : ''}`}
    >
      {/* Inline Lane Controls */}
      <div className="sticky left-0 z-20 w-max max-w-[96vw] flex flex-wrap items-center gap-2 px-2 py-0.5 bg-[#090d0b]/95 border-b border-white/10 text-[9px]">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => onUpdateLane({ ...lane, expanded: !lane.expanded })}
            className="text-[var(--daw-text-muted)] hover:text-white cursor-pointer"
            aria-label={lane.expanded ? 'Collapse automation lane' : 'Expand automation lane'}
          >
            {lane.expanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
          </button>
          <span
            style={{ color: accentColor }}
            className="font-mono font-bold uppercase tracking-wider"
          >
            {lane.paramLabel}
          </span>
          <button
            type="button"
            onClick={() => onUpdateLane({ ...lane, bypassed: !lane.bypassed })}
            className={`flex items-center gap-0.5 px-1 rounded border cursor-pointer ${
              lane.bypassed
                ? 'border-red-500/40 text-red-300 bg-red-500/15'
                : 'border-[var(--daw-accent)]/40 text-[var(--daw-accent)] bg-[var(--daw-accent)]/10'
            }`}
            title="Bypass / Enable automation lane"
          >
            <Power className="w-2.5 h-2.5" />
            {lane.bypassed ? 'Off' : 'Active'}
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
              className="bg-black/60 border border-white/15 rounded px-1 py-0.2 text-[8.5px] text-white"
            >
              {CURVE_OPTIONS.map((c) => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </select>
          )}
        </div>

        {/* LFO Stamp & Range Transform Tools */}
        <div className="flex items-center gap-1 flex-wrap">
          <div className="flex items-center gap-1 bg-black/40 border border-white/10 rounded px-1 py-0.2">
            <Activity className="w-2.5 h-2.5 text-[var(--daw-accent)]" />
            <select
              aria-label="LFO stamp waveform"
              value={lfoStampShape}
              onChange={(e) => onChangeStampShape(e.target.value as LfoStampShape)}
              className="bg-transparent text-[8.5px] text-white focus:outline-none"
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
              className="w-8 bg-black/50 border border-white/15 rounded text-center text-white font-mono text-[8.5px]"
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
              className="px-1 rounded bg-[var(--daw-accent)]/20 hover:bg-[var(--daw-accent)]/35 text-[var(--daw-accent)] font-bold cursor-pointer"
              title="Stamp LFO curve across bars 1-4"
            >
              <Sparkles className="w-2.5 h-2.5 inline mr-0.5" />
              Stamp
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
            className="px-1 py-0.2 rounded bg-black/40 border border-white/15 text-[var(--daw-text-muted)] hover:text-white cursor-pointer"
            title="Invert automation curve"
          >
            <FlipVertical className="w-2.5 h-2.5 inline" /> Inv
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdateLane({
                ...lane,
                points: transformAutomationRange(sortedPoints, 0, totalBeats, { skewTiltDelta: 0.25 }),
              })
            }
            className="px-1 py-0.2 rounded bg-black/40 border border-white/15 text-[var(--daw-text-muted)] hover:text-white cursor-pointer"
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
            className="px-1 py-0.2 rounded bg-black/40 border border-white/15 text-[var(--daw-text-muted)] hover:text-white cursor-pointer"
            title="Simplify / thin redundant breakpoints"
          >
            <Minimize2 className="w-2.5 h-2.5 inline" /> Thin
          </button>

          {onRemoveLane && (
            <button
              type="button"
              onClick={() => onRemoveLane(lane.id)}
              className="p-0.5 text-red-400 hover:text-red-300 cursor-pointer"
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
        onClick={handleCanvasClick}
        className="block cursor-crosshair select-none"
      >
        {pathD && (
          <path
            d={pathD}
            fill="none"
            stroke={accentColor}
            strokeWidth={2}
            strokeOpacity={0.92}
          />
        )}

        {/* Segment Tension Diamond Handles */}
        {sortedPoints.slice(0, -1).map((p0, idx) => {
          const p1 = sortedPoints[idx + 1];
          const midBeat = (p0.beat + p1.beat) / 2;
          const midVal = interpolateAutomationSegment(p0.value, p1.value, 0.5, p0.curve, p0.tension);
          const cx = midBeat * pixelsPerBeat;
          const cy = Math.max(4, Math.min(heightPx - 4, (1 - midVal) * heightPx));
          return (
            <polygon
              key={`t_${p0.id}`}
              points={`${cx},${cy - 4} ${cx + 4},${cy} ${cx},${cy + 4} ${cx - 4},${cy}`}
              fill="#0a130f"
              stroke={accentColor}
              strokeWidth={1.3}
              className="cursor-ns-resize"
              onClick={(e) => e.stopPropagation()}
              onMouseDown={(e) => {
                e.stopPropagation();
                handleDragTension(p0, e.clientY);
              }}
            >
              <title>Drag vertically to bend curve tension ({p0.curve})</title>
            </polygon>
          );
        })}

        {/* Breakpoint Handles */}
        {sortedPoints.map((pt) => {
          const cx = pt.beat * pixelsPerBeat;
          const cy = Math.max(4, Math.min(heightPx - 4, (1 - pt.value) * heightPx));
          const isSel = selectedPointId === pt.id;
          const domVal = denormalizeAutomationValue(lane, pt.value);
          return (
            <circle
              key={pt.id}
              cx={cx}
              cy={cy}
              r={isSel ? 5 : 4}
              fill={isSel ? '#ffffff' : accentColor}
              stroke="#0a130f"
              strokeWidth={1.5}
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
              <title>{`Beat ${pt.beat.toFixed(2)} • ${domVal.toFixed(2)}${lane.unit || ''} (Drag • Right-click/Alt-click delete)`}</title>
            </circle>
          );
        })}
      </svg>
    </div>
  );
};
