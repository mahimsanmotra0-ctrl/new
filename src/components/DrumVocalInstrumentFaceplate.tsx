import React, { useEffect, useRef, useState } from 'react';
import {
  Music,
  RotateCcw,
  Scissors,
  Sparkles,
  Upload,
} from 'lucide-react';
import {
  KeyInstrumentSettings,
  Track,
  VocalSliceGrid,
} from '../types/daw';
import { RotaryKnob } from './RotaryKnob';
import {
  buildVocalSlicesFromMarkers,
  clampSliceMarkers,
  computeSliceDisplayPeaks,
  createDefaultDrumVocalInstrumentSettings,
  createDefaultVocalLoopPeaks,
  getVocalSliceBounds,
  snapSliceMarkerNormalized,
} from '../utils/drumVocalInstruments';
import { getKeyInstrumentCatalogItem } from '../utils/keyInstruments';

export interface DrumVocalNotePing {
  pitch: number;
  velocity: number;
  timestamp: number;
}

interface DrumVocalInstrumentFaceplateProps {
  track: Track;
  bpm?: number;
  onUpdateTrack: (trackId: string, updates: Partial<Track>) => void;
  onOpenPianoRoll: () => void;
  lastNoteEvent?: DrumVocalNotePing | null;
}

export const DrumVocalInstrumentFaceplate: React.FC<DrumVocalInstrumentFaceplateProps> = ({
  track,
  bpm = 128,
  onUpdateTrack,
  onOpenPianoRoll,
  lastNoteEvent,
}) => {
  const catalog = getKeyInstrumentCatalogItem('vocal_chop_slicer');
  const defaults = createDefaultDrumVocalInstrumentSettings('vocal_chop_slicer');
  const settings: KeyInstrumentSettings = {
    ...defaults,
    ...(track.instrumentSettings || {}),
  };

  const slicerSvgRef = useRef<SVGSVGElement | null>(null);
  const vocalFileInputRef = useRef<HTMLInputElement | null>(null);
  const [draggingMarkerIdx, setDraggingMarkerIdx] = useState<number | null>(null);
  const [slicePulseIdx, setSlicePulseIdx] = useState<number | null>(null);

  useEffect(() => {
    if (!lastNoteEvent || lastNoteEvent.timestamp <= 0) return;
    const sliceCount = settings.vocalSlices?.length || 5;
    const sliceIdx = Math.abs(lastNoteEvent.pitch - 36) % Math.max(1, sliceCount);
    triggerSliceVisual(sliceIdx);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastNoteEvent]);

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

  const triggerSliceVisual = (sliceIndex: number) => {
    setSlicePulseIdx(sliceIndex);
    updateSettings({ selectedVocalSliceIndex: sliceIndex });
    window.setTimeout(() => {
      setSlicePulseIdx((curr) => (curr === sliceIndex ? null : curr));
    }, 320);
  };

  const handleResetDefaults = () => {
    const fresh = createDefaultDrumVocalInstrumentSettings('vocal_chop_slicer');
    onUpdateTrack(track.id, {
      instrumentSettings: fresh,
      fx: {
        ...track.fx,
        filterCutoff: catalog?.filterCutoff ?? 15200,
      },
      attack: catalog?.attack ?? track.attack,
      release: catalog?.release ?? track.release,
    });
  };

  const sampleName = settings.vocalSampleName || 'Midnight Vox Phrase 128bpm.wav';
  const basePeaks =
    settings.vocalPeaks && settings.vocalPeaks.length >= 24
      ? settings.vocalPeaks
      : createDefaultVocalLoopPeaks(96);
  const totalBeats = settings.vocalTotalBeats ?? 4;
  const gridSnap: VocalSliceGrid = settings.vocalGridSnap || '1/16';
  const markers = settings.vocalSliceMarkers ?? [0.1875, 0.375, 0.5625, 0.75];
  const slices =
    settings.vocalSlices && settings.vocalSlices.length === markers.length + 1
      ? settings.vocalSlices
      : buildVocalSlicesFromMarkers(markers);
  const selectedSliceIdx = Math.max(
    0,
    Math.min(slices.length - 1, settings.selectedVocalSliceIndex ?? 1)
  );
  const bpmSync = settings.vocalBpmSync ?? true;
  const vocalPitch = settings.vocalPitchSemitones ?? 0;
  const vocalFormant = settings.vocalFormantSemitones ?? 2;
  const crossfadeMs = settings.vocalCrossfadeMs ?? 12;

  const activeSlice = slices[selectedSliceIdx] || slices[0];
  const displayPeaks = computeSliceDisplayPeaks(basePeaks, markers, slices, crossfadeMs);

  const clientXToSnappedNorm = (clientX: number): number => {
    const svg = slicerSvgRef.current;
    if (!svg) return 0.5;
    const rect = svg.getBoundingClientRect();
    const raw = (clientX - rect.left) / Math.max(1, rect.width);
    return snapSliceMarkerNormalized(raw, gridSnap, totalBeats);
  };

  const handleMarkerPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (draggingMarkerIdx === null) return;
    const snapped = clientXToSnappedNorm(e.clientX);
    const updatedMarkers = markers.map((m, i) => (i === draggingMarkerIdx ? snapped : m));
    const clamped = clampSliceMarkers(updatedMarkers, 0.05);
    updateSettings({
      vocalSliceMarkers: clamped,
      vocalSlices: buildVocalSlicesFromMarkers(clamped, slices),
    });
  };

  const handleSplitActiveSlice = () => {
    const bounds = getVocalSliceBounds(markers, selectedSliceIdx);
    const mid = (bounds.startNorm + bounds.endNorm) * 0.5;
    const snapped = snapSliceMarkerNormalized(mid, gridSnap, totalBeats);
    const clamped = clampSliceMarkers([...markers, snapped], 0.05);
    if (clamped.length === markers.length) return;
    updateSettings({
      vocalSliceMarkers: clamped,
      vocalSlices: buildVocalSlicesFromMarkers(clamped, slices),
    });
  };

  const handleToggleSliceReverse = () => {
    const nextSlices = slices.map((s, idx) =>
      idx === selectedSliceIdx ? { ...s, reverse: !s.reverse } : s
    );
    updateSettings({ vocalSlices: nextSlices });
    triggerSliceVisual(selectedSliceIdx);
  };

  const handleLoadVocalFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const seedPeaks = createDefaultVocalLoopPeaks(96).map((v, idx) =>
      Math.max(0.06, Math.min(0.98, Number((v * (0.78 + 0.35 * Math.abs(Math.sin(idx + file.name.length)))).toFixed(3))))
    );
    updateSettings({
      vocalSampleName: file.name,
      vocalPeaks: seedPeaks,
    });
    e.target.value = '';
  };

  const gridDivisions = gridSnap === '1/8' ? totalBeats * 2 : totalBeats * 4;
  const syncRatioPct = bpmSync ? Math.round((bpm / 128) * 100) : 100;

  return (
    <div
      data-testid="drumvocal-faceplate-vocal_chop_slicer"
      className="flex-1 flex flex-col liquid-glass-surface text-[#e8dfd8] overflow-hidden min-h-0"
    >
      <div className="flex items-center justify-between px-3 py-1.5 bg-white/[0.04] border-b border-white/[0.08] shrink-0 text-[10.5px]">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2 h-2 rounded-xs shrink-0 bg-[#e5989b]" />
          <span className="font-bold text-[#e8dfd8] tracking-tight truncate">
            {catalog?.name || track.name}
          </span>
          <span className="text-[#6c7d74] hidden sm:inline whitespace-nowrap">·</span>
          <span className="text-[#8e9e95] font-mono text-[10px] hidden sm:inline truncate">
            {sampleName} · {slices.length} Slices · Snap {gridSnap}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-testid="instrument-preview-btn"
            onClick={() => triggerSliceVisual(selectedSliceIdx)}
            className="px-2.5 py-1 rounded-[6px] text-[10px] font-bold flex items-center gap-1 bg-white/[0.05] hover:bg-[#57d99f] hover:text-stone-950 text-[#9be28f] border border-white/[0.1] transition-colors cursor-pointer whitespace-nowrap shrink-0 liquid-glass-interactive"
            title="Trigger active slice preview"
          >
            <Sparkles className="w-3 h-3" />
            <span>Trigger Slice</span>
          </button>

          <button
            type="button"
            onClick={handleResetDefaults}
            className="px-2 py-1 rounded-[6px] bg-white/[0.04] hover:bg-white/[0.09] text-[#8e9e95] hover:text-white border border-white/[0.09] text-[10px] flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 liquid-glass-interactive"
            title="Reset controls to factory defaults"
          >
            <RotateCcw className="w-3 h-3" />
            <span className="hidden sm:inline">Reset</span>
          </button>

          <button
            type="button"
            onClick={onOpenPianoRoll}
            className="px-2.5 py-1 rounded bg-[#57d99f] hover:bg-[#6ee7b7] text-stone-950 font-bold text-[10px] flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            title="Switch to Piano Roll Grid"
          >
            <Music className="w-3 h-3" />
            <span>Piano Roll</span>
          </button>
        </div>
      </div>

      <input
        ref={vocalFileInputRef}
        type="file"
        accept="audio/*,.wav,.mp3,.ogg,.flac,.aiff,.m4a"
        onChange={handleLoadVocalFile}
        className="hidden"
        aria-label="Load vocal loop audio file"
      />

      {/* Slicer Mode & Grid Bar */}
      <div className="px-3 py-1.5 bg-white/[0.025] border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-2 shrink-0 text-[9.5px] font-mono">
        <div className="flex items-center gap-2">
          <button
            type="button"
            data-testid="vocal-bpm-sync-btn"
            onClick={() => updateSettings({ vocalBpmSync: !bpmSync })}
            className={`px-2 py-0.5 rounded font-bold cursor-pointer transition-colors ${
              bpmSync
                ? 'bg-[#57d99f] text-stone-950'
                : 'bg-[#1e2521] text-[#9eb2a7] hover:text-white border border-[#2c3831]'
            }`}
          >
            {bpmSync ? `BPM Sync: ON (${bpm} BPM · ${syncRatioPct}%)` : 'BPM Sync: OFF'}
          </button>

          <div className="flex items-center gap-0.5 bg-white/[0.04] backdrop-blur-md p-0.5 rounded-[6px] border border-white/[0.09]">
            <span className="px-1.5 text-[#7e8f86]">Snap:</span>
            {(['1/8', '1/16'] as VocalSliceGrid[]).map((g) => (
              <button
                key={g}
                type="button"
                data-testid={`vocal-grid-${g}`}
                onClick={() => {
                  const resnapped = clampSliceMarkers(
                    markers.map((m) => snapSliceMarkerNormalized(m, g, totalBeats)),
                    0.05
                  );
                  updateSettings({
                    vocalGridSnap: g,
                    vocalSliceMarkers: resnapped,
                    vocalSlices: buildVocalSlicesFromMarkers(resnapped, slices),
                  });
                }}
                className={`px-2 py-0.5 rounded font-bold cursor-pointer ${
                  gridSnap === g
                    ? 'bg-[#9be28f] text-stone-950'
                    : 'text-[#8e9e95] hover:text-white'
                }`}
              >
                {g}
              </button>
            ))}
          </div>

          <button
            type="button"
            data-testid="vocal-split-slice-btn"
            onClick={handleSplitActiveSlice}
            className="px-2 py-0.5 rounded-[6px] bg-white/[0.04] hover:bg-white/[0.09] text-[#e6ece9] border border-white/[0.09] flex items-center gap-1 cursor-pointer liquid-glass-interactive"
          >
            <Scissors className="w-3 h-3 text-[#57d99f]" />
            <span>Split Slice</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[#a5b5ad] truncate max-w-[200px]">{sampleName}</span>
          <button
            type="button"
            onClick={() => vocalFileInputRef.current?.click()}
            className="px-2 py-0.5 rounded-[6px] bg-white/[0.04] hover:bg-[#57d99f] hover:text-stone-950 text-[#57d99f] border border-white/[0.09] flex items-center gap-1 cursor-pointer transition-colors"
          >
            <Upload className="w-3 h-3" />
            <span>Load Loop</span>
          </button>
        </div>
      </div>

      {/* Main High-Resolution Waveform & Transient Marker Canvas */}
      <div className="flex-1 flex flex-col justify-between gap-2.5 p-3 overflow-auto min-h-0">
        <div
          className="relative rounded-lg border border-white/[0.09] bg-black/35 p-2 shadow-inner"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const file = e.dataTransfer.files?.[0];
            if (file) {
              updateSettings({ vocalSampleName: file.name });
            }
          }}
        >
          <svg
            ref={slicerSvgRef}
            viewBox="0 0 800 132"
            data-testid="vocal-slicer-canvas"
            onPointerMove={handleMarkerPointerMove}
            onPointerUp={() => setDraggingMarkerIdx(null)}
            onPointerLeave={() => setDraggingMarkerIdx(null)}
            className="w-full h-32 select-none touch-none"
          >
            {slices.map((slice, idx) => {
              const { startNorm, endNorm } = getVocalSliceBounds(markers, idx);
              const x = startNorm * 800;
              const w = Math.max(8, (endNorm - startNorm) * 800);
              const isSelected = idx === selectedSliceIdx;
              const isPulsed = idx === slicePulseIdx;
              return (
                <g
                  key={slice.id}
                  data-testid={`vocal-slice-region-${idx}`}
                  onClick={() => triggerSliceVisual(idx)}
                  className="cursor-pointer"
                >
                  <rect
                    x={x}
                    y={0}
                    width={w}
                    height={132}
                    fill={slice.color}
                    fillOpacity={isPulsed ? 0.28 : isSelected ? 0.18 : 0.08}
                  />
                  <rect
                    x={x}
                    y={0}
                    width={w}
                    height={18}
                    fill={slice.color}
                    fillOpacity={isSelected ? 0.55 : 0.25}
                  />
                  <text
                    x={x + 6}
                    y={12}
                    fill="#f8fafc"
                    fontSize="9"
                    fontWeight="700"
                    fontFamily="monospace"
                  >
                    {slice.label}
                    {slice.reverse ? ' ◀ REV' : ''}
                  </text>
                </g>
              );
            })}

            {Array.from({ length: gridDivisions + 1 }).map((_, stepIdx) => {
              const gx = (stepIdx / gridDivisions) * 800;
              const isBeat = stepIdx % (gridSnap === '1/8' ? 2 : 4) === 0;
              return (
                <line
                  key={stepIdx}
                  x1={gx}
                  y1={18}
                  x2={gx}
                  y2={132}
                  stroke={isBeat ? '#ffffff26' : '#ffffff10'}
                  strokeWidth={isBeat ? 1 : 0.6}
                />
              );
            })}

            <line x1="0" y1="76" x2="800" y2="76" stroke="#ffffff18" strokeWidth="1" />

            {displayPeaks.map((amp, i) => {
              const norm = (i + 0.5) / displayPeaks.length;
              let regionColor = slices[0]?.color || '#57d99f';
              for (let s = 0; s < slices.length; s++) {
                const bounds = getVocalSliceBounds(markers, s);
                if (norm >= bounds.startNorm && norm <= bounds.endNorm) {
                  regionColor = slices[s].color;
                  break;
                }
              }
              const barH = Math.max(4, amp * 94);
              const barW = 800 / displayPeaks.length - 1.4;
              const x = i * (800 / displayPeaks.length) + 0.7;
              return (
                <rect
                  key={i}
                  x={x}
                  y={76 - barH / 2}
                  width={Math.max(2, barW)}
                  height={barH}
                  rx="1"
                  fill={regionColor}
                  fillOpacity="0.92"
                />
              );
            })}

            {markers.map((markerNorm, idx) => {
              const mx = markerNorm * 800;
              const isDraggingThis = draggingMarkerIdx === idx;
              return (
                <g
                  key={`marker-${idx}`}
                  data-testid={`vocal-slice-marker-${idx}`}
                  data-marker-norm={markerNorm.toFixed(4)}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    (e.currentTarget as Element).closest('svg')?.setPointerCapture?.(e.pointerId);
                    setDraggingMarkerIdx(idx);
                  }}
                  className="cursor-ew-resize"
                >
                  <rect x={mx - 8} y={0} width={16} height={132} fill="transparent" />
                  <line
                    x1={mx}
                    y1={0}
                    x2={mx}
                    y2={132}
                    stroke={isDraggingThis ? '#ffffff' : '#f59e0b'}
                    strokeWidth={isDraggingThis ? 2.5 : 1.8}
                    strokeDasharray={isDraggingThis ? undefined : '4 2'}
                  />
                  <polygon
                    points={`${mx - 6},0 ${mx + 6},0 ${mx},11`}
                    fill={isDraggingThis ? '#ffffff' : '#f59e0b'}
                  />
                </g>
              );
            })}
          </svg>
        </div>

        {/* Bottom Function Controls */}
        <div className="rounded-lg border border-white/[0.09] liquid-glass-card px-4 py-2 flex flex-wrap items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-5">
            <RotaryKnob
              label="PITCH"
              value={vocalPitch}
              min={-12}
              max={12}
              step={1}
              defaultValue={0}
              size={38}
              color="#57d99f"
              formatValue={(v) => `${v >= 0 ? '+' : ''}${Math.round(v)}st`}
              onChange={(v) => updateSettings({ vocalPitchSemitones: Math.round(v) })}
            />
            <RotaryKnob
              label="FORMANT"
              value={vocalFormant}
              min={-12}
              max={12}
              step={1}
              defaultValue={2}
              size={38}
              color="#c0a9cc"
              formatValue={(v) => `${v >= 0 ? '+' : ''}${Math.round(v)}st`}
              onChange={(v) => updateSettings({ vocalFormantSemitones: Math.round(v) })}
            />
          </div>

          <label className="flex-1 min-w-[180px] max-w-xs flex flex-col gap-1 text-[9.5px] font-mono">
            <div className="flex justify-between">
              <span className="text-[#8e9e95]">Slice Crossfade (De-Click)</span>
              <span
                data-testid="vocal-crossfade-readout"
                className="text-[#57d99f] font-bold tabular-nums"
              >
                {Math.round(crossfadeMs)} ms
              </span>
            </div>
            <input
              type="range"
              aria-label="Slice Crossfade Duration"
              data-testid="vocal-crossfade-slider"
              min={0}
              max={50}
              step={1}
              value={crossfadeMs}
              onChange={(e) =>
                updateSettings({ vocalCrossfadeMs: parseInt(e.target.value, 10) })
              }
              className="w-full accent-[#57d99f] cursor-pointer"
            />
          </label>

          <div className="flex items-center gap-2">
            <div className="text-[9.5px] font-mono text-[#8e9e95] pr-1">
              Active:{' '}
              <span className="font-bold text-[#e8dfd8]">{activeSlice.label}</span>
            </div>
            <button
              type="button"
              data-testid="vocal-reverse-slice-btn"
              onClick={handleToggleSliceReverse}
              className={`px-3 py-1.5 rounded text-[10px] font-bold transition-colors cursor-pointer border ${
                activeSlice.reverse
                  ? 'bg-[#e5989b] text-stone-950 border-[#e5989b]'
                  : 'bg-[#1e2622] text-[#e6ece9] border-[#2d3b33] hover:bg-[#26322c]'
              }`}
            >
              {activeSlice.reverse ? 'Reverse Slice: ON' : 'Reverse Slice'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
