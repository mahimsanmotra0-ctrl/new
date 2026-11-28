import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioWaveform,
  CopyPlus,
  Layers,
  ListMusic,
  Play,
  RotateCcw,
  Scissors,
  Sliders,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react';
import {
  DrumPad,
  DrumSliceItem,
  DrumSlicerConfig,
  SlicerBeatDivision,
  SlicerChokeGroup,
  SlicerEngineMode,
  SlicerFilterType,
  SlicerTriggerBehavior,
  Track,
} from '../types/daw';
import { RotaryKnob } from './RotaryKnob';
import {
  BEAT_DIVISION_BEATS,
  addSliceMarker,
  applySlicesToDrumPads,
  buildSlicesFromMarkers,
  computeSemitonesToProjectKey,
  createMidiPatternFromSlices,
  detectTransientMarkers,
  duplicateSliceToNextPad,
  estimateMusicalKeyLabel,
  generateBeatDivisionMarkers,
  generateEqualRegionMarkers,
  removeSliceMarkerAtIndex,
  snapSampleIndexToZeroCrossing,
  updateSliceParameters,
} from '../utils/drumSlicer';

interface DrumSlicerPanelProps {
  track: Track;
  selectedPadId: number;
  projectBpm: number;
  projectKeyRoot: number;
  onSelectPad: (padId: number) => void;
  onTriggerPad: (pad: DrumPad) => void;
  onReleasePad?: (pad: DrumPad) => void;
  onUpdateTrack: (updated: Track) => void;
  onDropMidiPatternToTimeline: (notes: ReturnType<typeof createMidiPatternFromSlices>, clipName: string) => void;
}

const SLICE_COLORS = ['#57d99f', '#9be28f', '#c0a9cc', '#f59e0b', '#38bdf8', '#f472b6'];
const BEAT_DIVISIONS: SlicerBeatDivision[] = [
  '1/1', '1/2', '1/4', '1/8', '1/16', '1/32',
  '1/4T', '1/8T', '1/16T',
  '1/4D', '1/8D', '1/16D',
];
const EQUAL_COUNTS: Array<2 | 4 | 8 | 16 | 32 | 64> = [2, 4, 8, 16, 32, 64];
const CHOKE_GROUPS: SlicerChokeGroup[] = ['', 'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

export const DrumSlicerPanel: React.FC<DrumSlicerPanelProps> = ({
  track,
  selectedPadId,
  projectBpm,
  projectKeyRoot,
  onSelectPad,
  onTriggerPad,
  onReleasePad,
  onUpdateTrack,
  onDropMidiPatternToTimeline,
}) => {
  const slicer = track.slicer;
  const waveRef = useRef<HTMLDivElement | null>(null);
  const [draggingMarkerIdx, setDraggingMarkerIdx] = useState<number | null>(null);
  const [isLoopAuditioning, setIsLoopAuditioning] = useState<boolean>(false);
  const [auditionProgress, setAuditionProgress] = useState<number>(0);
  const auditionStartRef = useRef<number>(0);
  const [patternStyle, setPatternStyle] = useState<'stair' | 'groove'>('stair');

  const slices = slicer?.slices || [];
  const activeSliceIndex = useMemo(() => {
    if (slices.length === 0) return 0;
    const byPad = slices.findIndex((s) => s.padIndex === selectedPadId);
    return byPad >= 0 ? byPad : Math.min(selectedPadId, slices.length - 1);
  }, [slices, selectedPadId]);

  const currentSlice: DrumSliceItem | undefined = slices[activeSliceIndex] || slices[0];

  const commitSlicer = useCallback(
    (nextSlicer: DrumSlicerConfig, nextPads?: DrumPad[]) => {
      const syncedPads = nextPads ?? applySlicesToDrumPads(track.drumPads || [], nextSlicer.slices, nextSlicer);
      onUpdateTrack({
        ...track,
        slicer: nextSlicer,
        drumPads: syncedPads,
      });
    },
    [track, onUpdateTrack]
  );

  // Run auto-slice generation for Transient / Beat / Equal engines
  const resliceWithEngine = useCallback(
    (patch: Partial<DrumSlicerConfig>) => {
      if (!slicer) return;
      const merged: DrumSlicerConfig = { ...slicer, ...patch };
      let markers: number[] = merged.slices.map((s) => s.startNorm);

      if (merged.engineMode === 'transient') {
        markers = detectTransientMarkers({
          peaks: merged.sourcePeaks,
          durationSec: merged.sourceDurationSec,
          sensitivity: merged.sensitivity,
          minSliceMs: merged.minSliceMs,
          preAttackMs: merged.preAttackMs,
          zeroCrossingSnap: merged.zeroCrossingSnap,
          maxSlices: 64,
        });
      } else if (merged.engineMode === 'beat') {
        markers = generateBeatDivisionMarkers({
          durationSec: merged.sourceDurationSec,
          bpm: merged.detectedBpm || projectBpm || 120,
          division: merged.beatDivision,
          maxSlices: 64,
        });
      } else if (merged.engineMode === 'equal') {
        markers = generateEqualRegionMarkers(merged.equalCount);
      } else if (markers.length === 0) {
        markers = [0, 0.25, 0.5, 0.75];
      }

      const nextSlices = buildSlicesFromMarkers(markers, merged.slices);
      commitSlicer({ ...merged, slices: nextSlices });
    },
    [slicer, projectBpm, commitSlicer]
  );

  // Live Tap-to-Slice (T key while loop plays or paused)
  const handleLiveTap = useCallback(() => {
    if (!slicer) return;
    const normPos = isLoopAuditioning
      ? Math.max(0.01, Math.min(0.99, auditionProgress))
      : Math.max(0.02, Math.min(0.98, ((slicer.liveTapNextPad || 1) / 16) % 1));

    let snapped = normPos;
    if (slicer.zeroCrossingSnap && slicer.sourcePeaks.length > 8) {
      const idx = snapSampleIndexToZeroCrossing(
        slicer.sourcePeaks.map((v, i) => (i % 2 === 0 ? v : -v)),
        Math.round(normPos * slicer.sourcePeaks.length),
        8
      );
      snapped = idx / slicer.sourcePeaks.length;
    }

    const nextSlices = addSliceMarker(slicer.slices, snapped);
    const nextPad = Math.min(63, (slicer.liveTapNextPad || 0) + 1);
    const nextConfig: DrumSlicerConfig = {
      ...slicer,
      engineMode: 'manual',
      liveTapNextPad: nextPad,
      slices: nextSlices,
    };
    commitSlicer(nextConfig);
    const newSliceIdx = nextSlices.findIndex((s) => Math.abs(s.startNorm - snapped) < 0.01);
    if (newSliceIdx >= 0) {
      onSelectPad(newSliceIdx);
      const createdPad = applySlicesToDrumPads(track.drumPads || [], nextSlices, nextConfig)[newSliceIdx];
      if (createdPad) onTriggerPad(createdPad);
    }
  }, [slicer, isLoopAuditioning, auditionProgress, commitSlicer, onSelectPad, onTriggerPad, track.drumPads]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!slicer?.active) return;
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.key.toLowerCase() === 't' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        handleLiveTap();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [slicer?.active, handleLiveTap]);

  // Audition loop progress ticker
  useEffect(() => {
    if (!isLoopAuditioning || !slicer) return;
    auditionStartRef.current = performance.now();
    const durMs = Math.max(250, (slicer.sourceDurationSec || 2) * 1000);
    let raf = 0;
    const step = (now: number) => {
      const elapsed = (now - auditionStartRef.current) % durMs;
      setAuditionProgress(elapsed / durMs);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [isLoopAuditioning, slicer]);

  // Drag existing slice marker
  useEffect(() => {
    if (draggingMarkerIdx === null || !slicer) return;
    const handleMove = (e: MouseEvent) => {
      const rect = waveRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;
      let norm = Math.max(0.002, Math.min(0.995, (e.clientX - rect.left) / rect.width));
      if (slicer.zeroCrossingSnap && slicer.sourcePeaks.length > 8) {
        const idx = snapSampleIndexToZeroCrossing(
          slicer.sourcePeaks.map((v, i) => (i % 2 === 0 ? v : -v)),
          Math.round(norm * slicer.sourcePeaks.length),
          6
        );
        norm = idx / slicer.sourcePeaks.length;
      }
      const prevMarkers = slicer.slices.map((s) => s.startNorm);
      prevMarkers[draggingMarkerIdx] = norm;
      const nextSlices = buildSlicesFromMarkers(prevMarkers, slicer.slices);
      commitSlicer({ ...slicer, engineMode: 'manual', slices: nextSlices });
    };
    const handleUp = () => setDraggingMarkerIdx(null);
    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [draggingMarkerIdx, slicer, commitSlicer]);

  const updateCurrentSlice = useCallback(
    (patch: Partial<DrumSliceItem>) => {
      if (!slicer) return;
      const nextSlices = updateSliceParameters(
        slicer.slices,
        activeSliceIndex,
        patch,
        slicer.editAllSlices
      );
      commitSlicer({ ...slicer, slices: nextSlices });
    },
    [slicer, activeSliceIndex, commitSlicer]
  );

  if (!slicer) return null;

  const detectedBpm = slicer.detectedBpm || projectBpm || 120;
  const detectedKey = slicer.detectedKey || estimateMusicalKeyLabel(slicer.sourcePeaks, slicer.sourceName);
  const peaks = slicer.sourcePeaks.length > 0 ? slicer.sourcePeaks : Array.from({ length: 120 }, (_, i) => Math.abs(Math.sin(i * 0.27)) * 0.75 + 0.15);

  return (
    <div
      data-testid="drum-slicer-panel"
      className="flex-1 flex flex-col gap-2 min-w-0 h-full overflow-y-auto pr-1 text-[10px]"
    >
      {/* Top Engine & Key/BPM Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[var(--daw-surface)] border border-[var(--daw-border)] rounded-md px-2.5 py-1.5 shrink-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          <div className="flex items-center gap-1 text-[var(--daw-accent)] font-bold uppercase tracking-wider mr-1">
            <Scissors className="w-3.5 h-3.5" />
            <span className="truncate max-w-[140px]" title={slicer.sourceName}>{slicer.sourceName || 'Loop Slicer'}</span>
          </div>

          <div className="flex items-center rounded border border-[var(--daw-border)] overflow-hidden bg-black/30">
            {(['transient', 'beat', 'equal', 'manual'] as SlicerEngineMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                data-testid={`slicer-mode-${mode}`}
                onClick={() => resliceWithEngine({ engineMode: mode })}
                className={`px-2 py-0.5 uppercase font-bold tracking-wider transition-colors cursor-pointer ${
                  slicer.engineMode === mode
                    ? 'bg-[var(--daw-accent)] text-[#0a130f]'
                    : 'text-[var(--daw-text-muted)] hover:text-white'
                }`}
              >
                {mode === 'transient' ? 'Transient' : mode === 'beat' ? 'Beat Div' : mode === 'equal' ? 'Equal' : 'Manual/Tap'}
              </button>
            ))}
          </div>

          {/* Engine-specific Quick Controls */}
          {slicer.engineMode === 'transient' && (
            <div className="flex items-center gap-2 ml-1 bg-black/25 px-2 py-0.5 rounded border border-white/5">
              <label className="flex items-center gap-1 text-[9px] text-[var(--daw-text-muted)]">
                Sens {slicer.sensitivity}%
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={slicer.sensitivity}
                  onChange={(e) => resliceWithEngine({ sensitivity: Number(e.target.value) })}
                  className="w-14 accent-[var(--daw-accent)]"
                />
              </label>
              <label className="flex items-center gap-1 text-[9px] text-[var(--daw-text-muted)]">
                Min {slicer.minSliceMs}ms
                <input
                  type="range"
                  min={20}
                  max={350}
                  step={5}
                  value={slicer.minSliceMs}
                  onChange={(e) => resliceWithEngine({ minSliceMs: Number(e.target.value) })}
                  className="w-12 accent-[var(--daw-accent)]"
                />
              </label>
              <label className="flex items-center gap-1 text-[9px] text-[var(--daw-text-muted)]">
                Pre {slicer.preAttackMs}ms
                <input
                  type="range"
                  min={0}
                  max={20}
                  value={slicer.preAttackMs}
                  onChange={(e) => resliceWithEngine({ preAttackMs: Number(e.target.value) })}
                  className="w-10 accent-[var(--daw-accent)]"
                />
              </label>
            </div>
          )}

          {slicer.engineMode === 'beat' && (
            <select
              aria-label="Beat division"
              value={slicer.beatDivision}
              onChange={(e) => resliceWithEngine({ beatDivision: e.target.value as SlicerBeatDivision })}
              className="bg-black/40 border border-[var(--daw-border)] rounded px-1.5 py-0.5 text-white font-mono text-[9.5px] focus:outline-none"
            >
              {BEAT_DIVISIONS.map((div) => (
                <option key={div} value={div}>
                  {div} ({BEAT_DIVISION_BEATS[div].toFixed(2)} b)
                </option>
              ))}
            </select>
          )}

          {slicer.engineMode === 'equal' && (
            <div className="flex items-center gap-0.5 bg-black/30 rounded border border-[var(--daw-border)] p-0.5">
              {EQUAL_COUNTS.map((cnt) => (
                <button
                  key={cnt}
                  type="button"
                  onClick={() => resliceWithEngine({ equalCount: cnt })}
                  className={`px-1.5 py-0.5 rounded font-mono text-[9px] font-bold cursor-pointer ${
                    slicer.equalCount === cnt
                      ? 'bg-[var(--daw-accent)] text-[#0a130f]'
                      : 'text-[var(--daw-text-muted)] hover:text-white'
                  }`}
                >
                  {cnt}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => commitSlicer({ ...slicer, zeroCrossingSnap: !slicer.zeroCrossingSnap })}
            className={`px-1.5 py-0.5 rounded border text-[9px] font-semibold cursor-pointer ${
              slicer.zeroCrossingSnap
                ? 'border-[var(--daw-accent)]/60 bg-[var(--daw-accent)]/15 text-[var(--daw-accent)]'
                : 'border-[var(--daw-border)] text-[var(--daw-text-muted)]'
            }`}
            title="Zero-Crossing Snap eliminates clicks/pops automatically"
          >
            0-Cross Snap
          </button>

          <button
            type="button"
            data-testid="slicer-live-tap-btn"
            onClick={handleLiveTap}
            className="flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-300 font-bold uppercase tracking-wider cursor-pointer"
            title="Live Tap-to-Slice (shortcut: T)"
          >
            <Zap className="w-3 h-3" />
            Tap Slice (T)
          </button>
        </div>

        {/* Key/BPM Badge + Project Sync + Pattern Export */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <div className="flex items-center gap-1 bg-black/35 border border-[var(--daw-border)] rounded px-2 py-0.5 font-mono text-[9px]">
            <span className="text-[var(--daw-accent)] font-bold">{Math.round(detectedBpm)} BPM</span>
            <span className="text-white/25">•</span>
            <span className="text-[var(--daw-accent-2)] font-bold">{detectedKey}</span>
            <button
              type="button"
              onClick={() => {
                const ratioPct = Math.max(25, Math.min(200, Math.round((projectBpm / detectedBpm) * 100)));
                const synced = updateSliceParameters(
                  slicer.slices,
                  activeSliceIndex,
                  { timeStretchPct: ratioPct },
                  true
                );
                commitSlicer({ ...slicer, detectedBpm: projectBpm, slices: synced });
              }}
              className="ml-1 px-1 py-0.2 rounded bg-[var(--daw-accent)]/20 hover:bg-[var(--daw-accent)]/35 text-[var(--daw-accent)] font-semibold cursor-pointer"
              title="Sync detected sample BPM cleanly to Project BPM"
            >
              Sync BPM
            </button>
            <button
              type="button"
              onClick={() => {
                const semi = computeSemitonesToProjectKey(detectedKey, projectKeyRoot);
                const shifted = updateSliceParameters(
                  slicer.slices,
                  activeSliceIndex,
                  { pitchSemitones: semi },
                  true
                );
                commitSlicer({ ...slicer, slices: shifted });
              }}
              className="px-1 py-0.2 rounded bg-purple-500/20 hover:bg-purple-500/35 text-purple-200 font-semibold cursor-pointer"
              title="Shift all slices cleanly to Project Key"
            >
              Shift Key
            </button>
          </div>

          <div className="flex items-center rounded border border-[var(--daw-border)] overflow-hidden">
            <select
              aria-label="MIDI pattern groove style"
              value={patternStyle}
              onChange={(e) => setPatternStyle(e.target.value as 'stair' | 'groove')}
              className="bg-black/40 text-[9px] text-[var(--daw-text-muted)] px-1 py-0.5 focus:outline-none"
            >
              <option value="stair">Chromatic</option>
              <option value="groove">Groove</option>
            </select>
            <button
              type="button"
              data-testid="slicer-create-midi-btn"
              onClick={() => {
                const notes = createMidiPatternFromSlices({
                  slices: slicer.slices,
                  patternStyle,
                  stepBeats: 0.5,
                });
                onDropMidiPatternToTimeline(notes, `${slicer.sourceName || 'Chop'} Pattern`);
              }}
              className="flex items-center gap-1 px-2 py-0.5 bg-[var(--daw-accent)] text-[#0a130f] font-bold uppercase tracking-wider hover:brightness-110 cursor-pointer"
              title="Create chromatic or groove-quantized MIDI clip straight onto timeline"
            >
              <ListMusic className="w-3 h-3" />
              Create MIDI Pattern
            </button>
          </div>
        </div>
      </div>

      {/* Interactive Slicing Waveform Canvas */}
      <div className="relative bg-[#0d1110] border border-[var(--daw-border)] rounded-md p-1.5 flex flex-col gap-1">
        <div className="flex items-center justify-between text-[9px] text-[var(--daw-text-muted)] px-1">
          <span>
            Click waveform to drop marker • Drag handle to adjust • Right-click / Alt+Click marker to remove • {slicer.slices.length} slices ({slicer.microFadeMs}ms auto-fade)
          </span>
          <button
            type="button"
            onClick={() => setIsLoopAuditioning((v) => !v)}
            className={`flex items-center gap-1 px-1.5 py-0.2 rounded border text-[9px] font-bold cursor-pointer ${
              isLoopAuditioning
                ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                : 'border-[var(--daw-border)] text-[var(--daw-text-muted)] hover:text-white'
            }`}
          >
            <Play className="w-2.5 h-2.5" />
            {isLoopAuditioning ? 'Stop Audition' : 'Audition Loop'}
          </button>
        </div>

        <div
          ref={waveRef}
          data-testid="slicer-waveform-canvas"
          onClick={(e) => {
            if (draggingMarkerIdx !== null) return;
            const rect = e.currentTarget.getBoundingClientRect();
            if (rect.width <= 0) return;
            let norm = Math.max(0.005, Math.min(0.992, (e.clientX - rect.left) / rect.width));
            if (e.altKey) {
              // Alt+Click nearest non-zero slice marker to delete
              let bestIdx = -1;
              let bestDist = 0.03;
              slicer.slices.forEach((s, idx) => {
                if (idx > 0 && Math.abs(s.startNorm - norm) < bestDist) {
                  bestDist = Math.abs(s.startNorm - norm);
                  bestIdx = idx;
                }
              });
              if (bestIdx > 0) {
                const nextSlices = removeSliceMarkerAtIndex(slicer.slices, bestIdx);
                commitSlicer({ ...slicer, engineMode: 'manual', slices: nextSlices });
              }
              return;
            }
            if (slicer.zeroCrossingSnap && slicer.sourcePeaks.length > 8) {
              const idx = snapSampleIndexToZeroCrossing(
                slicer.sourcePeaks.map((v, i) => (i % 2 === 0 ? v : -v)),
                Math.round(norm * slicer.sourcePeaks.length),
                6
              );
              norm = idx / slicer.sourcePeaks.length;
            }
            const nextSlices = addSliceMarker(slicer.slices, norm);
            commitSlicer({ ...slicer, engineMode: 'manual', slices: nextSlices });
            const hit = nextSlices.findIndex((s) => Math.abs(s.startNorm - norm) < 0.01);
            if (hit >= 0) onSelectPad(hit);
          }}
          className="relative h-28 w-full rounded bg-[#070a09] border border-white/10 overflow-hidden cursor-crosshair select-none"
        >
          {/* Slice Colored Regions */}
          {slicer.slices.map((sl, idx) => {
            const leftPct = sl.startNorm * 100;
            const widthPct = Math.max(0.4, (sl.endNorm - sl.startNorm) * 100);
            const col = SLICE_COLORS[idx % SLICE_COLORS.length];
            const isSel = idx === activeSliceIndex;
            return (
              <div
                key={sl.id}
                onMouseDown={(ev) => {
                  if (ev.button === 0 && !ev.altKey) {
                    onSelectPad(idx);
                    const pad = track.drumPads?.[idx];
                    if (pad) onTriggerPad(pad);
                  }
                }}
                onMouseUp={() => {
                  const pad = track.drumPads?.[idx];
                  if (pad && sl.triggerBehavior === 'gate' && onReleasePad) onReleasePad(pad);
                }}
                style={{
                  left: `${leftPct}%`,
                  width: `${widthPct}%`,
                  backgroundColor: isSel ? `${col}30` : `${col}12`,
                  borderRight: '1px solid rgba(255,255,255,0.08)',
                }}
                className="absolute inset-y-0 transition-colors"
              >
                <span
                  style={{ color: col }}
                  className="absolute bottom-0.5 left-1 font-mono text-[8px] font-bold pointer-events-none"
                >
                  {idx + 1}
                </span>
              </div>
            );
          })}

          {/* Waveform Bars SVG */}
          <svg viewBox={`0 0 ${peaks.length} 100`} preserveAspectRatio="none" className="absolute inset-0 w-full h-full pointer-events-none">
            {peaks.map((pk, idx) => {
              const h = Math.max(4, Math.min(92, Math.abs(pk) * 88));
              const y = 50 - h / 2;
              return (
                <rect
                  key={idx}
                  x={idx}
                  y={y}
                  width={0.75}
                  height={h}
                  fill="rgba(218, 240, 228, 0.72)"
                />
              );
            })}
          </svg>

          {/* Draggable Slice Boundary Handles */}
          {slicer.slices.map((sl, idx) => {
            if (idx === 0) return null;
            const col = SLICE_COLORS[idx % SLICE_COLORS.length];
            return (
              <div
                key={`m_${sl.id}`}
                style={{ left: `${sl.startNorm * 100}%`, backgroundColor: col }}
                onMouseDown={(e) => {
                  e.stopPropagation();
                  if (e.button === 0 && !e.altKey) {
                    setDraggingMarkerIdx(idx);
                    onSelectPad(idx);
                  }
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  const nextSlices = removeSliceMarkerAtIndex(slicer.slices, idx);
                  commitSlicer({ ...slicer, engineMode: 'manual', slices: nextSlices });
                }}
                className="absolute inset-y-0 w-0.5 cursor-ew-resize z-10 group"
                title={`Slice ${idx + 1} marker (Drag to move • Right-click to delete)`}
              >
                <div
                  style={{ backgroundColor: col }}
                  className="w-2.5 h-3 -ml-[4px] rounded-b-sm text-[7px] font-bold text-black flex items-center justify-center shadow"
                >
                  {idx + 1}
                </div>
              </div>
            );
          })}

          {/* Audition Playhead */}
          {isLoopAuditioning && (
            <div
              style={{ left: `${auditionProgress * 100}%` }}
              className="absolute inset-y-0 w-0.5 bg-amber-400 shadow-[0_0_8px_#fbbf24] pointer-events-none z-20"
            />
          )}
        </div>
      </div>

      {/* Per-Slice Sculpting + Sibling Sync + Trigger / Choke Controls */}
      {currentSlice && (
        <div className="bg-[var(--daw-surface)] border border-[var(--daw-border)] rounded-md p-2 flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono font-bold text-[var(--daw-accent)] px-1.5 py-0.5 rounded bg-black/35 border border-[var(--daw-accent)]/30">
                Slice {activeSliceIndex + 1} / {slicer.slices.length}
              </span>

              {/* Sibling Sync Toggle */}
              <button
                type="button"
                data-testid="slicer-edit-all-toggle"
                onClick={() => commitSlicer({ ...slicer, editAllSlices: !slicer.editAllSlices })}
                className={`flex items-center gap-1 px-2 py-0.5 rounded border font-bold uppercase tracking-wider cursor-pointer ${
                  slicer.editAllSlices
                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                    : 'bg-black/30 border-[var(--daw-border)] text-[var(--daw-text-muted)]'
                }`}
                title="Toggle Edit All Slices vs Single Slice sculpting"
              >
                <Layers className="w-3 h-3" />
                {slicer.editAllSlices ? 'Edit All Slices (Sibling Sync)' : 'Edit Single Slice'}
              </button>

              {/* Trigger Behavior */}
              <div className="flex items-center rounded border border-[var(--daw-border)] overflow-hidden bg-black/30">
                {(['trigger', 'gate', 'thru'] as SlicerTriggerBehavior[]).map((tb) => (
                  <button
                    key={tb}
                    type="button"
                    onClick={() => updateCurrentSlice({ triggerBehavior: tb })}
                    className={`px-1.5 py-0.5 uppercase font-semibold cursor-pointer ${
                      currentSlice.triggerBehavior === tb
                        ? 'bg-[var(--daw-accent)] text-[#0a130f]'
                        : 'text-[var(--daw-text-muted)] hover:text-white'
                    }`}
                  >
                    {tb}
                  </button>
                ))}
              </div>

              {/* Polyphony & Choke Group */}
              <button
                type="button"
                onClick={() =>
                  updateCurrentSlice({
                    polyMode: currentSlice.polyMode === 'mono' ? 'poly' : 'mono',
                  })
                }
                className="px-1.5 py-0.5 rounded border border-[var(--daw-border)] bg-black/30 text-white uppercase font-mono cursor-pointer"
              >
                {currentSlice.polyMode}
              </button>
              <label className="flex items-center gap-1 text-[9px] text-[var(--daw-text-muted)]">
                Choke:
                <select
                  aria-label="Slice choke group"
                  value={currentSlice.chokeGroup}
                  onChange={(e) => updateCurrentSlice({ chokeGroup: e.target.value as SlicerChokeGroup })}
                  className="bg-black/40 border border-[var(--daw-border)] rounded px-1 py-0.5 text-white font-mono text-[9px]"
                >
                  {CHOKE_GROUPS.map((g) => (
                    <option key={g || 'none'} value={g}>
                      {g || 'None'}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Single-Slice Quick Utilities */}
            <div className="flex items-center gap-1 flex-wrap">
              <button
                type="button"
                onClick={() => updateCurrentSlice({ normalizeGain: 1.35 })}
                className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/30 hover:bg-white/10 border border-[var(--daw-border)] text-white cursor-pointer"
                title="Normalize slice loudness"
              >
                <Sparkles className="w-2.5 h-2.5 text-[var(--daw-accent)]" />
                Norm
              </button>
              <button
                type="button"
                onClick={() => updateCurrentSlice({ reverse: !currentSlice.reverse })}
                className={`flex items-center gap-1 px-1.5 py-0.5 rounded border cursor-pointer ${
                  currentSlice.reverse
                    ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                    : 'bg-black/30 border-[var(--daw-border)] text-white'
                }`}
                title="Reverse slice playback"
              >
                <RotateCcw className="w-2.5 h-2.5" />
                Rev
              </button>
              <button
                type="button"
                onClick={() => {
                  const nextSlices = duplicateSliceToNextPad(slicer.slices, activeSliceIndex);
                  commitSlicer({ ...slicer, engineMode: 'manual', slices: nextSlices });
                }}
                className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/30 hover:bg-white/10 border border-[var(--daw-border)] text-white cursor-pointer"
                title="Duplicate slice cleanly onto next pad"
              >
                <CopyPlus className="w-2.5 h-2.5 text-[var(--daw-accent-2)]" />
                Dup Next Pad
              </button>
              {activeSliceIndex > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const nextSlices = removeSliceMarkerAtIndex(slicer.slices, activeSliceIndex);
                    commitSlicer({ ...slicer, engineMode: 'manual', slices: nextSlices });
                    onSelectPad(Math.max(0, activeSliceIndex - 1));
                  }}
                  className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-500/15 hover:bg-red-500/30 border border-red-500/40 text-red-300 cursor-pointer"
                  title="Delete current slice marker"
                >
                  <Trash2 className="w-2.5 h-2.5" />
                </button>
              )}
            </div>
          </div>

          {/* Knobs Grid */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-1">
            <div className="flex items-center gap-2.5">
              <RotaryKnob
                label="Pitch"
                value={currentSlice.pitchSemitones}
                min={-24}
                max={24}
                step={1}
                defaultValue={0}
                size={28}
                formatValue={(v) => `${v > 0 ? '+' : ''}${Math.round(v)}st`}
                onChange={(v) => updateCurrentSlice({ pitchSemitones: Math.round(v) })}
              />
              <RotaryKnob
                label="Fine"
                value={currentSlice.fineTuneCents}
                min={-100}
                max={100}
                step={1}
                defaultValue={0}
                size={28}
                formatValue={(v) => `${v > 0 ? '+' : ''}${Math.round(v)}¢`}
                onChange={(v) => updateCurrentSlice({ fineTuneCents: Math.round(v) })}
              />
              <RotaryKnob
                label="Stretch"
                value={currentSlice.timeStretchPct}
                min={25}
                max={200}
                step={1}
                defaultValue={100}
                size={28}
                color="#38bdf8"
                formatValue={(v) => `${Math.round(v)}%`}
                onChange={(v) => updateCurrentSlice({ timeStretchPct: Math.round(v) })}
              />
              <RotaryKnob
                label="Pan"
                value={currentSlice.pan}
                min={-1}
                max={1}
                step={0.02}
                defaultValue={0}
                size={28}
                formatValue={(v) => (Math.abs(v) < 0.03 ? 'C' : v < 0 ? `${Math.round(-v * 50)}L` : `${Math.round(v * 50)}R`)}
                onChange={(v) => updateCurrentSlice({ pan: v })}
              />
              <RotaryKnob
                label="Drive"
                value={currentSlice.drive}
                min={0}
                max={1}
                step={0.01}
                defaultValue={0}
                size={28}
                color="#f59e0b"
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onChange={(v) => updateCurrentSlice({ drive: v })}
              />
            </div>

            {/* Filter & Envelope */}
            <div className="flex items-center gap-2.5 border-l border-white/10 pl-3">
              <div className="flex flex-col gap-0.5">
                <span className="text-[8px] font-bold text-[var(--daw-text-muted)] uppercase flex items-center gap-1">
                  <Sliders className="w-2.5 h-2.5" /> Filter
                </span>
                <select
                  aria-label="Slice filter mode"
                  value={currentSlice.filterType}
                  onChange={(e) => updateCurrentSlice({ filterType: e.target.value as SlicerFilterType })}
                  className="bg-black/40 border border-[var(--daw-border)] rounded px-1 py-0.5 text-[9px] text-white"
                >
                  <option value="lowpass">LP</option>
                  <option value="highpass">HP</option>
                  <option value="bandpass">BP</option>
                </select>
              </div>
              <RotaryKnob
                label="Cutoff"
                value={currentSlice.filterCutoff}
                min={60}
                max={18000}
                step={20}
                defaultValue={18000}
                size={28}
                formatValue={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}`)}
                onChange={(v) => updateCurrentSlice({ filterCutoff: v })}
              />
              <RotaryKnob
                label="Reso"
                value={currentSlice.filterResonance}
                min={0.5}
                max={12}
                step={0.1}
                defaultValue={0.8}
                size={28}
                formatValue={(v) => v.toFixed(1)}
                onChange={(v) => updateCurrentSlice({ filterResonance: v })}
              />
              <RotaryKnob
                label="Atk"
                value={currentSlice.attack}
                min={0.001}
                max={1.2}
                step={0.005}
                defaultValue={0.003}
                size={26}
                color="#9be28f"
                formatValue={(v) => `${Math.round(v * 1000)}ms`}
                onChange={(v) => updateCurrentSlice({ attack: v })}
              />
              <RotaryKnob
                label="Dec"
                value={currentSlice.decay}
                min={0.02}
                max={2.5}
                step={0.02}
                defaultValue={0.35}
                size={26}
                color="#9be28f"
                formatValue={(v) => `${v.toFixed(2)}s`}
                onChange={(v) => updateCurrentSlice({ decay: v })}
              />
              <RotaryKnob
                label="Sus"
                value={currentSlice.sustain}
                min={0}
                max={1}
                step={0.02}
                defaultValue={1}
                size={26}
                color="#9be28f"
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onChange={(v) => updateCurrentSlice({ sustain: v })}
              />
              <RotaryKnob
                label="Rel"
                value={currentSlice.release}
                min={0.005}
                max={2.0}
                step={0.01}
                defaultValue={0.04}
                size={26}
                color="#9be28f"
                formatValue={(v) => `${Math.round(v * 1000)}ms`}
                onChange={(v) => updateCurrentSlice({ release: v })}
              />
            </div>

            {/* Free-form Unrestricted Start/End */}
            <div className="flex items-center gap-2 border-l border-white/10 pl-3 text-[9px] text-[var(--daw-text-muted)] font-mono">
              <div className="flex flex-col gap-0.5">
                <span className="flex items-center gap-1 uppercase text-[8px] font-bold">
                  <AudioWaveform className="w-2.5 h-2.5" /> Trim Bounds
                </span>
                <span>Start {(currentSlice.startNorm * 100).toFixed(1)}% → End {(currentSlice.endNorm * 100).toFixed(1)}%</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
