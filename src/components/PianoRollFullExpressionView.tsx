import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MousePointer2, Pencil, Repeat, RotateCcw, Trash2 } from 'lucide-react';
import type {
  AutomationCurveType,
  AutomationPoint,
  ClipEnvelopeEditorState,
  ClipEnvelopeGridDivision,
  ClipEnvelopeLane,
  ClipEnvelopeMpeSubLane,
  ClipEnvelopeStampShape,
  MidiNote,
  Track,
  UniversalMacroKnob,
} from '../types/daw';
import { clamp01, upsertAutomationPoint } from '../utils/automationEngine';
import {
  CLIP_ENVELOPE_GRID_OPTIONS,
  CLIP_ENVELOPE_STAMP_SHAPES,
  applyMpeGlidePresetToNote,
  applyStampToClipEnvelopeLane,
  compilePencilStrokeToEnvelopePoints,
  computeEnvelopeSegmentMidpoint,
  createEmptyClipEnvelopeLane,
  evaluateClipEnvelopeAtBeat,
  evaluateNoteMpeAtRelBeat,
  formatEnvelopeReadout,
  generateClipEnvelopeStamp,
  getNoteMpePoints,
  gridDivisionToBeats,
  quantizeEnvelopeBeat,
  resolveClipEnvelopeDevices,
  snapSemitoneValue,
  updateEnvelopeSegmentTension,
  upsertClipEnvelopeLane,
  upsertNoteMpePoint,
} from '../utils/clipEnvelopes';
import { formatMidiPitchName } from '../utils/pianoRollFreehandSketch';

interface PianoRollFullExpressionViewProps {
  mode: 'envelopes' | 'mpe';
  track: Track;
  universalKnobs?: UniversalMacroKnob[];
  notes: MidiNote[];
  selectedNoteId: string | null;
  onSelectNote: (noteId: string | null) => void;
  onUpdateNotes: (nextNotes: MidiNote[]) => void;
  clipEnvelopes: ClipEnvelopeLane[];
  onChangeClipEnvelopes: (next: ClipEnvelopeLane[]) => void;
  editorState: ClipEnvelopeEditorState;
  onChangeEditorState: (next: ClipEnvelopeEditorState) => void;
  totalBeats: number;
  clipDurationBeats: number;
  beatPx: number;
  scrollLeftPx: number;
  onScrollLeftSync?: (nextScrollLeft: number) => void;
}

/**
 * Full-canvas Ableton Live 12–inspired Clip Modulation ("Envelopes") & Per-Note MPE Editor
 * rendered directly inside the Piano Roll stage over ghost MIDI notes aligned 1:1 with the timeline.
 */
export const PianoRollFullExpressionView: React.FC<PianoRollFullExpressionViewProps> = ({
  mode,
  track,
  universalKnobs,
  notes,
  selectedNoteId,
  onSelectNote,
  onUpdateNotes,
  clipEnvelopes,
  onChangeClipEnvelopes,
  editorState,
  onChangeEditorState,
  totalBeats,
  clipDurationBeats,
  beatPx,
  scrollLeftPx,
  onScrollLeftSync,
}) => {
  const safeTotalBeats = Math.max(4, totalBeats);
  const safeClipDur = Math.max(1, clipDurationBeats || 16);
  const timelineWidthPx = Math.max(320, Math.round(safeTotalBeats * beatPx));

  const drawMode = editorState.drawMode || 'breakpoint';
  const segmentCurve: AutomationCurveType = editorState.segmentCurve || 'scurve';
  const gridDivision: ClipEnvelopeGridDivision = editorState.gridDivision || '1/16';
  const mpeSubLane: ClipEnvelopeMpeSubLane = editorState.mpeSubLane || 'pitch';
  const snapSemitones = editorState.snapSemitones ?? true;

  const devices = useMemo(
    () => [
      ...resolveClipEnvelopeDevices({
        track,
        universalKnobs,
        mode: 'clip_modulation',
        existingEnvelopes: clipEnvelopes,
      }),
      ...resolveClipEnvelopeDevices({
        track,
        universalKnobs,
        mode: 'midi_cc_pitch',
        existingEnvelopes: clipEnvelopes,
      }),
    ],
    [track, universalKnobs, clipEnvelopes]
  );

  const activeDevice = useMemo(() => {
    return (
      devices.find((d) => d.id === editorState.selectedDeviceId) ||
      devices.find((d) => d.hasActiveEnvelope) ||
      devices[0]
    );
  }, [devices, editorState.selectedDeviceId]);

  const activeParam = useMemo(() => {
    if (!activeDevice) return undefined;
    return (
      activeDevice.params.find((p) => p.id === editorState.selectedParamId) ||
      activeDevice.params.find((p) => p.hasActiveEnvelope) ||
      activeDevice.params[0]
    );
  }, [activeDevice, editorState.selectedParamId]);

  const activeLane: ClipEnvelopeLane = useMemo(() => {
    if (!activeDevice || !activeParam) {
      const fallbackParam = {
        id: 'track:volume',
        label: 'Track Volume',
        bipolar: true,
        min: -100,
        max: 100,
        unit: '%',
        hasActiveEnvelope: false,
      };
      const fallbackDevice = {
        id: 'mixer',
        category: 'mixer' as const,
        label: 'Track Mixer',
        hasActiveEnvelope: false,
        params: [fallbackParam],
      };
      return createEmptyClipEnvelopeLane({
        mode: 'clip_modulation',
        device: fallbackDevice,
        param: fallbackParam,
        clipDurationBeats: safeClipDur,
      });
    }
    const found = clipEnvelopes.find(
      (l) => l.deviceId === activeDevice.id && l.paramId === activeParam.id
    );
    return (
      found ||
      createEmptyClipEnvelopeLane({
        mode: activeDevice.category === 'midi_cc' ? 'midi_cc_pitch' : 'clip_modulation',
        device: activeDevice,
        param: activeParam,
        clipDurationBeats: safeClipDur,
      })
    );
  }, [activeDevice, activeParam, clipEnvelopes, safeClipDur]);

  const activeMpeNote = useMemo(() => {
    return notes.find((n) => n.id === selectedNoteId) || notes[0] || null;
  }, [notes, selectedNoteId]);

  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stageHeight, setStageHeight] = useState<number>(220);
  const [hoverReadout, setHoverReadout] = useState<string | null>(null);
  const [pencilSamples, setPencilSamples] = useState<Array<{ beat: number; value: number }>>([]);
  const [selectedPointId, setSelectedPointId] = useState<string | null>(null);

  const dragRef = useRef<
    | null
    | { kind: 'env_point'; pointId: string }
    | { kind: 'env_tension'; segmentIdx: number }
    | { kind: 'env_pencil'; samples: Array<{ beat: number; value: number }> }
    | { kind: 'mpe_point'; noteId: string; pointId: string }
  >(null);

  useEffect(() => {
    setHoverReadout(null);
  }, [mode]);

  useEffect(() => {
    const sc = scrollerRef.current;
    if (sc && Math.abs(sc.scrollLeft - scrollLeftPx) > 2) {
      sc.scrollLeft = scrollLeftPx;
    }
  }, [scrollLeftPx]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const sync = () => {
      const h = Math.round(el.getBoundingClientRect().height);
      if (h > 40) setStageHeight(h);
    };
    sync();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const commitActiveLane = useCallback(
    (updated: ClipEnvelopeLane) => {
      onChangeClipEnvelopes(upsertClipEnvelopeLane(clipEnvelopes, updated));
    },
    [clipEnvelopes, onChangeClipEnvelopes]
  );

  const yToNorm = (y: number, h: number) => clamp01(1 - (y - 10) / Math.max(24, h - 20));
  const normToY = (norm: number, h: number) => 10 + (1 - clamp01(norm)) * Math.max(24, h - 20);
  const yToSemitone = (y: number, h: number) => (yToNorm(y, h) - 0.5) * 48;
  const semitoneToY = (st: number, h: number) => normToY(clamp01((st + 24) / 48), h);

  const noteBounds = useMemo(() => {
    if (notes.length === 0) return { minP: 48, maxP: 72 };
    let minP = 127;
    let maxP = 0;
    for (const n of notes) {
      if (n.pitch < minP) minP = n.pitch;
      if (n.pitch > maxP) maxP = n.pitch;
    }
    return { minP: Math.max(0, minP - 2), maxP: Math.min(127, maxP + 2) };
  }, [notes]);

  const handleStageMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.button !== 2) return;
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const beat = Math.max(0, Math.min(safeTotalBeats, x / Math.max(8, beatPx)));
    const norm = yToNorm(y, rect.height);

    if (mode === 'mpe') {
      let target = notes.find(
        (n) => beat >= n.startBeat - 0.08 && beat <= n.startBeat + n.durationBeats + 0.08
      );
      if (!target) target = activeMpeNote || undefined;
      if (!target) return;
      onSelectNote(target.id);
      const relBeat = Math.max(0, Math.min(target.durationBeats, beat - target.startBeat));
      const pts = getNoteMpePoints(target, mpeSubLane);
      const hitPt = pts.find((p) => {
        const px = (target!.startBeat + p.relBeat) * beatPx;
        const py = mpeSubLane === 'pitch' ? semitoneToY(p.value, rect.height) : normToY(p.value, rect.height);
        return Math.hypot(px - x, py - y) <= 10;
      });
      if (hitPt) {
        if (e.button === 2 || e.altKey || e.detail === 2) {
          const remaining = pts.filter((p) => p.id !== hitPt.id);
          onUpdateNotes(
            notes.map((n) =>
              n.id === target!.id
                ? {
                    ...n,
                    mpe: {
                      ...(n.mpe || {}),
                      ...(mpeSubLane === 'pitch'
                        ? { pitchGlidePoints: remaining }
                        : mpeSubLane === 'slide'
                        ? { slidePoints: remaining }
                        : { pressurePoints: remaining }),
                    },
                  }
                : n
            )
          );
          return;
        }
        dragRef.current = { kind: 'mpe_point', noteId: target.id, pointId: hitPt.id };
        return;
      }
      const nextVal =
        mpeSubLane === 'pitch'
          ? snapSemitoneValue(yToSemitone(y, rect.height), snapSemitones && !e.shiftKey)
          : norm;
      const newId = `mpept_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
      const updated = upsertNoteMpePoint(
        target,
        mpeSubLane,
        { id: newId, relBeat, value: nextVal, curve: segmentCurve, tension: 0 },
        snapSemitones && !e.shiftKey
      );
      onUpdateNotes(notes.map((n) => (n.id === target!.id ? updated : n)));
      dragRef.current = { kind: 'mpe_point', noteId: target.id, pointId: newId };
      setHoverReadout(
        mpeSubLane === 'pitch' ? `${nextVal > 0 ? '+' : ''}${nextVal} st` : `${Math.round(nextVal * 100)}%`
      );
      return;
    }

    // Envelopes mode
    if (drawMode === 'pencil') {
      const qBeat = e.altKey ? beat : quantizeEnvelopeBeat(beat, gridDivision, safeTotalBeats);
      const startSamples = [{ beat: qBeat, value: norm }];
      setPencilSamples(startSamples);
      dragRef.current = { kind: 'env_pencil', samples: startSamples };
      return;
    }

    const sorted = [...activeLane.points].sort((a, b) => a.beat - b.beat);
    const hitPt = sorted.find((p) => {
      const px = p.beat * beatPx;
      const py = normToY(p.value, rect.height);
      return Math.hypot(px - x, py - y) <= 10;
    });
    if (hitPt) {
      if (e.button === 2 || e.detail === 2 || e.altKey) {
        commitActiveLane({
          ...activeLane,
          points: activeLane.points.filter((p) => p.id !== hitPt.id),
        });
        setSelectedPointId(null);
        return;
      }
      setSelectedPointId(hitPt.id);
      dragRef.current = { kind: 'env_point', pointId: hitPt.id };
      setHoverReadout(formatEnvelopeReadout(activeLane, hitPt.value));
      return;
    }

    for (let i = 0; i < sorted.length - 1; i++) {
      const mid = computeEnvelopeSegmentMidpoint(sorted[i], sorted[i + 1]);
      const mx = mid.beat * beatPx;
      const my = normToY(mid.value, rect.height);
      const inSegX = beat >= sorted[i].beat && beat <= sorted[i + 1].beat;
      if (Math.hypot(mx - x, my - y) <= 11 || (e.altKey && inSegX)) {
        dragRef.current = { kind: 'env_tension', segmentIdx: i };
        return;
      }
    }

    const targetBeat = e.altKey ? beat : quantizeEnvelopeBeat(beat, gridDivision, safeTotalBeats);
    const newId = `cpt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
    const nextPts = upsertAutomationPoint(
      activeLane.points,
      { id: newId, beat: targetBeat, value: norm, curve: segmentCurve, tension: 0 },
      0.02
    );
    commitActiveLane({ ...activeLane, enabled: true, points: nextPts });
    setSelectedPointId(newId);
    dragRef.current = { kind: 'env_point', pointId: newId };
    setHoverReadout(formatEnvelopeReadout(activeLane, norm));
  };

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const drag = dragRef.current;
      const stage = stageRef.current;
      if (!drag || !stage) return;
      const rect = stage.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const beat = Math.max(0, Math.min(safeTotalBeats, x / Math.max(8, beatPx)));
      const norm = yToNorm(y, rect.height);

      if (drag.kind === 'mpe_point') {
        const targetNote = notes.find((n) => n.id === drag.noteId);
        if (!targetNote) return;
        const relBeat = Math.max(0, Math.min(targetNote.durationBeats, beat - targetNote.startBeat));
        const val =
          mpeSubLane === 'pitch'
            ? snapSemitoneValue(yToSemitone(y, rect.height), snapSemitones && !e.shiftKey)
            : norm;
        const updated = upsertNoteMpePoint(
          targetNote,
          mpeSubLane,
          { id: drag.pointId, relBeat, value: val, curve: segmentCurve, tension: 0 },
          snapSemitones && !e.shiftKey
        );
        onUpdateNotes(notes.map((n) => (n.id === targetNote.id ? updated : n)));
        setHoverReadout(
          mpeSubLane === 'pitch' ? `${val > 0 ? '+' : ''}${val} st` : `${Math.round(val * 100)}%`
        );
      } else if (drag.kind === 'env_point') {
        const qBeat = e.altKey ? beat : quantizeEnvelopeBeat(beat, gridDivision, safeTotalBeats);
        const existingPt = activeLane.points.find((p) => p.id === drag.pointId);
        const nextPts = upsertAutomationPoint(
          activeLane.points,
          {
            id: drag.pointId,
            beat: qBeat,
            value: norm,
            curve: existingPt?.curve || segmentCurve,
            tension: existingPt?.tension || 0,
          },
          0.015
        );
        commitActiveLane({ ...activeLane, enabled: true, points: nextPts });
        setHoverReadout(formatEnvelopeReadout(activeLane, norm));
      } else if (drag.kind === 'env_tension') {
        const sorted = [...activeLane.points].sort((a, b) => a.beat - b.beat);
        const p0 = sorted[drag.segmentIdx];
        const p1 = sorted[drag.segmentIdx + 1];
        if (!p0 || !p1) return;
        const linearMid = (p0.value + p1.value) / 2;
        const delta = norm - linearMid;
        const dir = p1.value >= p0.value ? -1 : 1;
        const nextTension = Math.max(-1, Math.min(1, delta * 3.5 * dir));
        commitActiveLane({
          ...activeLane,
          points: updateEnvelopeSegmentTension(sorted, drag.segmentIdx, nextTension),
        });
        setHoverReadout(`Bend ${Math.round(nextTension * 100)}%`);
      } else if (drag.kind === 'env_pencil') {
        const qBeat = e.altKey ? beat : quantizeEnvelopeBeat(beat, gridDivision, safeTotalBeats);
        drag.samples.push({ beat: qBeat, value: norm });
        setPencilSamples([...drag.samples]);
        setHoverReadout(formatEnvelopeReadout(activeLane, norm));
      }
    };

    const onUp = () => {
      const drag = dragRef.current;
      if (!drag) return;
      dragRef.current = null;
      if (drag.kind === 'env_pencil' && drag.samples.length > 0) {
        const compiled = compilePencilStrokeToEnvelopePoints({
          existingPoints: activeLane.points,
          strokeSamples: drag.samples,
          gridDivision,
          curve: segmentCurve,
        });
        commitActiveLane({ ...activeLane, enabled: true, points: compiled });
        setPencilSamples([]);
      }
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [
    safeTotalBeats,
    beatPx,
    notes,
    mpeSubLane,
    snapSemitones,
    segmentCurve,
    gridDivision,
    activeLane,
    commitActiveLane,
    onUpdateNotes,
  ]);

  const sortedEnvPoints = useMemo(
    () => [...activeLane.points].sort((a, b) => a.beat - b.beat),
    [activeLane.points]
  );

  const envCurvePath = useMemo(() => {
    const loopEnd = activeLane.loopEnabled ? activeLane.loopEndBeat : safeClipDur;
    const evalMax = Math.min(safeTotalBeats, Math.max(safeClipDur, loopEnd, 16));
    const samples: string[] = [];
    const stepB = Math.max(0.125, Math.min(0.25, 16 / Math.max(8, beatPx)));
    for (let b = 0; b <= evalMax + 0.001; b += stepB) {
      const clampedB = Math.min(safeTotalBeats, b);
      const val = evaluateClipEnvelopeAtBeat(activeLane, clampedB).norm;
      const px = (clampedB * beatPx).toFixed(1);
      const py = normToY(val, stageHeight).toFixed(1);
      samples.push(`${samples.length === 0 ? 'M' : 'L'}${px},${py}`);
    }
    return samples.join(' ');
  }, [activeLane, safeClipDur, safeTotalBeats, beatPx, stageHeight]);

  const barCount = Math.ceil(safeTotalBeats / 4);
  const gridStepBeats = gridDivisionToBeats(gridDivision);

  return (
    <div
      data-testid={mode === 'envelopes' ? 'piano-roll-envelopes-view' : 'piano-roll-mpe-view'}
      className="flex-1 flex flex-col min-h-0 min-w-0 bg-[var(--daw-bg)] select-none"
    >
      {/* Ableton-Style Expression Controls Strip */}
      <div className="px-3 py-1 border-b border-white/[0.08] bg-[var(--daw-surface)]/80 flex flex-wrap items-center justify-between gap-2 text-[9.5px] font-mono shrink-0">
        {mode === 'envelopes' ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <select
              aria-label="Envelope Device Target"
              data-testid="full-env-device-select"
              value={activeDevice?.id || ''}
              onChange={(e) => {
                const dev = devices.find((d) => d.id === e.target.value);
                onChangeEditorState({
                  ...editorState,
                  selectedDeviceId: e.target.value,
                  selectedParamId: dev?.params[0]?.id || '',
                });
              }}
              className="px-2 py-0.5 rounded bg-black/45 border border-white/[0.12] text-[var(--daw-text)] cursor-pointer"
            >
              {devices.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.hasActiveEnvelope ? `● ${d.label}` : d.label}
                </option>
              ))}
            </select>
            <select
              aria-label="Envelope Parameter Target"
              data-testid="full-env-param-select"
              value={activeParam?.id || ''}
              onChange={(e) =>
                onChangeEditorState({
                  ...editorState,
                  selectedParamId: e.target.value,
                })
              }
              className="px-2 py-0.5 rounded bg-black/45 border border-white/[0.12] text-[var(--daw-accent)] font-bold cursor-pointer"
            >
              {(activeDevice?.params || []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.hasActiveEnvelope ? `● ${p.label}` : p.label}
                </option>
              ))}
            </select>

            <div className="flex items-center bg-black/35 p-0.5 rounded border border-white/[0.09]">
              <button
                type="button"
                onClick={() => onChangeEditorState({ ...editorState, drawMode: 'breakpoint' })}
                className={`px-1.5 py-0.5 rounded flex items-center gap-1 cursor-pointer ${
                  drawMode === 'breakpoint'
                    ? 'bg-[var(--daw-accent)] text-stone-950 font-bold'
                    : 'text-[var(--daw-text-muted)]'
                }`}
              >
                <MousePointer2 className="w-2.5 h-2.5" />
                <span>Points</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeEditorState({ ...editorState, drawMode: 'pencil' })}
                className={`px-1.5 py-0.5 rounded flex items-center gap-1 cursor-pointer ${
                  drawMode === 'pencil'
                    ? 'bg-[var(--daw-accent)] text-stone-950 font-bold'
                    : 'text-[var(--daw-text-muted)]'
                }`}
              >
                <Pencil className="w-2.5 h-2.5" />
                <span>Pencil</span>
              </button>
            </div>

            <select
              aria-label="Envelope Curve Shape"
              value={segmentCurve}
              onChange={(e) =>
                onChangeEditorState({
                  ...editorState,
                  segmentCurve: e.target.value as AutomationCurveType,
                })
              }
              className="px-1.5 py-0.5 rounded bg-black/45 border border-white/[0.1] text-[var(--daw-text-muted)] cursor-pointer"
            >
              <option value="scurve">S-Curve</option>
              <option value="linear">Linear</option>
              <option value="exp">Exp/Log</option>
              <option value="step">Step</option>
            </select>

            <select
              aria-label="Envelope Grid Step"
              value={gridDivision}
              onChange={(e) =>
                onChangeEditorState({
                  ...editorState,
                  gridDivision: e.target.value as ClipEnvelopeGridDivision,
                })
              }
              className="px-1.5 py-0.5 rounded bg-black/45 border border-white/[0.1] text-[var(--daw-text-muted)] cursor-pointer"
            >
              {CLIP_ENVELOPE_GRID_OPTIONS.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.label}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-0.5 bg-black/35 p-0.5 rounded border border-white/[0.08]">
              {CLIP_ENVELOPE_STAMP_SHAPES.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => {
                    const endBeat = activeLane.loopEnabled ? activeLane.loopEndBeat : safeClipDur;
                    const stamped = generateClipEnvelopeStamp({
                      startBeat: 0,
                      endBeat,
                      shape: st.id as ClipEnvelopeStampShape,
                      gridDivision,
                      bipolar: activeLane.bipolar,
                    });
                    commitActiveLane(applyStampToClipEnvelopeLane(activeLane, stamped, 0, endBeat));
                  }}
                  className="px-1.5 py-0.5 rounded text-[var(--daw-text-muted)] hover:text-stone-950 hover:bg-[var(--daw-accent)] cursor-pointer"
                  title={`Stamp ${st.label} modulation across clip`}
                >
                  {st.shortLabel}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() =>
                commitActiveLane({ ...activeLane, loopEnabled: !activeLane.loopEnabled })
              }
              className={`px-1.5 py-0.5 rounded border flex items-center gap-1 cursor-pointer ${
                activeLane.loopEnabled
                  ? 'bg-[var(--daw-accent-soft)] border-[var(--daw-accent)] text-[var(--daw-accent)] font-bold'
                  : 'bg-white/[0.04] border-white/[0.09] text-[var(--daw-text-muted)]'
              }`}
              title="Toggle independent envelope loop"
            >
              <Repeat className="w-2.5 h-2.5" />
              <span>Loop {activeLane.loopEnabled ? `${activeLane.loopEndBeat}b` : 'Off'}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                commitActiveLane({
                  ...activeLane,
                  loopEnabled: false,
                  loopStartBeat: 0,
                  loopEndBeat: safeClipDur,
                })
              }
              className="p-1 rounded bg-white/[0.04] border border-white/[0.09] text-[var(--daw-text-muted)] hover:text-white cursor-pointer"
              title="Sync loop to clip length"
            >
              <RotateCcw className="w-2.5 h-2.5" />
            </button>
            <button
              type="button"
              onClick={() =>
                commitActiveLane({
                  ...activeLane,
                  enabled: false,
                  points: [],
                })
              }
              className="p-1 rounded bg-red-500/10 border border-red-400/30 text-red-300 hover:bg-red-500 hover:text-white cursor-pointer"
              title="Clear active envelope curve"
            >
              <Trash2 className="w-2.5 h-2.5" />
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex items-center bg-black/35 p-0.5 rounded border border-white/[0.09]">
              {(
                [
                  { id: 'pitch' as const, label: 'Pitch ±24 st' },
                  { id: 'slide' as const, label: 'Slide CC74' },
                  { id: 'pressure' as const, label: 'Pressure' },
                ]
              ).map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  data-testid={`full-mpe-lane-${sub.id}`}
                  onClick={() => onChangeEditorState({ ...editorState, mpeSubLane: sub.id })}
                  className={`px-2 py-0.5 rounded cursor-pointer ${
                    mpeSubLane === sub.id
                      ? 'bg-[#38bdf8] text-stone-950 font-bold'
                      : 'text-[var(--daw-text-muted)] hover:text-white'
                  }`}
                >
                  {sub.label}
                </button>
              ))}
            </div>

            {mpeSubLane === 'pitch' && (
              <button
                type="button"
                onClick={() =>
                  onChangeEditorState({ ...editorState, snapSemitones: !snapSemitones })
                }
                className={`px-2 py-0.5 rounded border cursor-pointer ${
                  snapSemitones
                    ? 'bg-[var(--daw-accent-soft)] border-[var(--daw-accent)] text-[var(--daw-accent)] font-bold'
                    : 'bg-white/[0.04] border-white/[0.09] text-[var(--daw-text-muted)]'
                }`}
              >
                {snapSemitones ? 'Semitone Snap' : 'Continuous Pitch'}
              </button>
            )}

            {activeMpeNote && (
              <div className="flex items-center gap-1 bg-black/35 px-1.5 py-0.5 rounded border border-white/[0.08]">
                <span className="text-[var(--daw-accent)] font-bold">
                  {formatMidiPitchName(activeMpeNote.pitch)}
                </span>
                {(
                  [
                    { id: 'reset' as const, label: 'Flat' },
                    { id: '808_glide_up' as const, label: 'Glide +12' },
                    { id: 'vocal_scoop' as const, label: 'Scoop' },
                    { id: '808_drop_oct' as const, label: 'Drop -12' },
                  ]
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      const nextNote = applyMpeGlidePresetToNote(activeMpeNote, p.id, snapSemitones);
                      onUpdateNotes(notes.map((n) => (n.id === activeMpeNote.id ? nextNote : n)));
                      setHoverReadout(p.label);
                    }}
                    className="px-1.5 py-0.5 rounded bg-white/[0.05] hover:bg-[#38bdf8] hover:text-stone-950 text-[var(--daw-text-muted)] cursor-pointer"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="flex items-center gap-2 text-[9px] text-[var(--daw-text-muted)]">
          {hoverReadout && (
            <span className="px-1.5 py-0.5 rounded bg-[var(--daw-accent-soft)] text-[var(--daw-accent)] font-bold tabular-nums">
              {hoverReadout}
            </span>
          )}
          <span>Click: Add Point · Drag Midpoint: Bend Curve · Right/Dbl-Click: Delete</span>
        </div>
      </div>

      {/* Main Scrollable Stage */}
      <div
        ref={scrollerRef}
        onScroll={(e) => onScrollLeftSync?.(e.currentTarget.scrollLeft)}
        className="flex-1 flex flex-col overflow-x-auto overflow-y-hidden relative min-h-0"
      >
        {/* Top Timeline Ruler */}
        <div
          className="h-5 flex items-center bg-[var(--daw-surface)]/80 border-b border-white/[0.1] text-[9px] font-mono text-[#6c7d74] shrink-0"
          style={{ width: `${64 + timelineWidthPx}px` }}
        >
          <div className="w-16 h-full sticky left-0 z-20 bg-[var(--daw-surface-alt)] border-r border-white/[0.1] px-2 flex items-center font-bold text-[var(--daw-accent)]">
            {mode === 'envelopes' ? 'Env' : 'MPE'}
          </div>
          <div className="relative flex-1 h-full">
            {Array.from({ length: Math.ceil(safeTotalBeats) }).map((_, b) => {
              const barNum = Math.floor(b / 4) + 1;
              const beatInBar = (b % 4) + 1;
              return (
                <div
                  key={b}
                  className={`absolute top-0 bottom-0 flex items-center pl-1 border-r ${
                    beatInBar === 1
                      ? 'border-white/[0.14] text-[#57d99f] font-bold bg-white/[0.03]'
                      : 'border-white/[0.05]'
                  }`}
                  style={{ left: `${b * beatPx}px`, width: `${beatPx}px` }}
                >
                  {beatInBar === 1 ? `${barNum}.1` : beatPx >= 44 ? `.${beatInBar}` : ''}
                </div>
              );
            })}
          </div>
        </div>

        {/* Scale Gutter + Full-Height Interactive Envelope / MPE Canvas */}
        <div className="flex-1 flex min-h-0 relative" style={{ width: `${64 + timelineWidthPx}px` }}>
          {/* Sticky Y-Axis Scale Gutter */}
          <div className="w-16 sticky left-0 z-20 bg-[var(--daw-surface)]/92 border-r border-white/[0.1] flex flex-col justify-between py-2 px-1.5 text-[8.5px] font-mono text-[var(--daw-text-muted)] shrink-0 tabular-nums">
            {mode === 'mpe' && mpeSubLane === 'pitch' ? (
              <>
                <span>+24 st</span>
                <span>+12 st</span>
                <span className="text-[#38bdf8] font-bold">0 st</span>
                <span>-12 st</span>
                <span>-24 st</span>
              </>
            ) : activeLane.bipolar && mode === 'envelopes' ? (
              <>
                <span>+100%</span>
                <span>+50%</span>
                <span className="text-[var(--daw-accent)] font-bold">0%</span>
                <span>-50%</span>
                <span>-100%</span>
              </>
            ) : (
              <>
                <span>100%</span>
                <span>75%</span>
                <span>50%</span>
                <span>25%</span>
                <span>0%</span>
              </>
            )}
          </div>

          {/* Interactive Stage */}
          <div
            ref={stageRef}
            onMouseDown={handleStageMouseDown}
            onContextMenu={(e) => e.preventDefault()}
            className="flex-1 relative cursor-crosshair overflow-hidden"
            style={{
              backgroundColor: 'rgba(9, 13, 11, 0.94)',
            }}
          >
            {/* Ghost MIDI Notes Backdrop */}
            {notes.map((n) => {
              const spanP = Math.max(1, noteBounds.maxP - noteBounds.minP);
              const topPct = 10 + (1 - (n.pitch - noteBounds.minP) / spanP) * 76;
              const isSel = activeMpeNote?.id === n.id;
              return (
                <div
                  key={`ghost_expr_${n.id}`}
                  onMouseDown={(e) => {
                    if (mode === 'mpe') {
                      e.stopPropagation();
                      onSelectNote(n.id);
                    }
                  }}
                  className={`absolute h-[10px] rounded-[2px] border pointer-events-auto transition-colors ${
                    isSel && mode === 'mpe'
                      ? 'bg-[#38bdf8]/22 border-[#38bdf8]/60'
                      : 'bg-[#57d99f]/10 border-[#57d99f]/22'
                  }`}
                  style={{
                    left: `${n.startBeat * beatPx}px`,
                    width: `${Math.max(6, n.durationBeats * beatPx)}px`,
                    top: `${topPct}%`,
                  }}
                />
              );
            })}

            {/* Zero-Center Baseline */}
            {(mode === 'mpe' || activeLane.bipolar) && (
              <div
                className="absolute left-0 right-0 border-t border-dashed border-white/20 pointer-events-none"
                style={{ top: `${normToY(0.5, stageHeight)}px` }}
              />
            )}

            {/* SVG Curve & Handle Layer */}
            <svg
              width={timelineWidthPx}
              height={stageHeight}
              className="absolute inset-0 pointer-events-none"
            >
              {mode === 'envelopes' && (
                <>
                  {envCurvePath && (
                    <path
                      d={envCurvePath}
                      fill="none"
                      stroke="#57d99f"
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                  {pencilSamples.length > 1 && (
                    <path
                      d={pencilSamples
                        .map(
                          (pt, i) =>
                            `${i === 0 ? 'M' : 'L'}${(pt.beat * beatPx).toFixed(1)},${normToY(
                              pt.value,
                              stageHeight
                            ).toFixed(1)}`
                        )
                        .join(' ')}
                      fill="none"
                      stroke="#9be28f"
                      strokeWidth={2}
                      strokeDasharray="4 3"
                    />
                  )}
                  {/* Segment Midpoint Tension Bending Circles */}
                  {sortedEnvPoints.slice(0, -1).map((p0, idx) => {
                    const p1 = sortedEnvPoints[idx + 1];
                    if ((p1.beat - p0.beat) * beatPx < 20) return null;
                    const mid = computeEnvelopeSegmentMidpoint(p0, p1);
                    const mx = mid.beat * beatPx;
                    const my = normToY(mid.value, stageHeight);
                    return (
                      <circle
                        key={`bend_${p0.id}`}
                        cx={mx}
                        cy={my}
                        r={3.5}
                        fill="#0f1512"
                        stroke="#9be28f"
                        strokeWidth={1.4}
                      />
                    );
                  })}
                  {/* Breakpoints */}
                  {sortedEnvPoints.map((pt) => {
                    const cx = pt.beat * beatPx;
                    const cy = normToY(pt.value, stageHeight);
                    const isSel = selectedPointId === pt.id;
                    return (
                      <circle
                        key={pt.id}
                        cx={cx}
                        cy={cy}
                        r={isSel ? 5.5 : 4.5}
                        fill={isSel ? '#ffffff' : '#57d99f'}
                        stroke="#0b100e"
                        strokeWidth={1.5}
                      />
                    );
                  })}
                </>
              )}

              {mode === 'mpe' &&
                notes.map((note) => {
                  const isActive = activeMpeNote?.id === note.id;
                  const pts = getNoteMpePoints(note, mpeSubLane);
                  const dParts: string[] = [];
                  const steps = Math.max(8, Math.round(note.durationBeats * 8));
                  for (let s = 0; s <= steps; s++) {
                    const relB = (s / steps) * note.durationBeats;
                    const v = evaluateNoteMpeAtRelBeat(note, mpeSubLane, relB);
                    const px = (note.startBeat + relB) * beatPx;
                    const py =
                      mpeSubLane === 'pitch'
                        ? semitoneToY(v, stageHeight)
                        : normToY(v, stageHeight);
                    dParts.push(`${s === 0 ? 'M' : 'L'}${px.toFixed(1)},${py.toFixed(1)}`);
                  }
                  return (
                    <g key={`mpe_${note.id}`}>
                      <path
                        d={dParts.join(' ')}
                        fill="none"
                        stroke={isActive ? '#38bdf8' : 'rgba(56,189,248,0.35)'}
                        strokeWidth={isActive ? 2.2 : 1.2}
                      />
                      {isActive &&
                        pts.map((pt) => {
                          const cx = (note.startBeat + pt.relBeat) * beatPx;
                          const cy =
                            mpeSubLane === 'pitch'
                              ? semitoneToY(pt.value, stageHeight)
                              : normToY(pt.value, stageHeight);
                          return (
                            <circle
                              key={pt.id}
                              cx={cx}
                              cy={cy}
                              r={4.5}
                              fill="#ffffff"
                              stroke="#0369a1"
                              strokeWidth={1.8}
                            />
                          );
                        })}
                    </g>
                  );
                })}
            </svg>

            {/* Front Vertical Grid Overlay — always visible above ghost notes and expression curves */}
            <div
              data-testid="expression-front-grid"
              className="absolute inset-0 pointer-events-none z-[25]"
              style={{
                backgroundImage: `repeating-linear-gradient(90deg, rgba(255,255,255,0.12) 0px, rgba(255,255,255,0.12) 1px, transparent 1px, transparent ${
                  beatPx * 4
                }px), repeating-linear-gradient(90deg, rgba(255,255,255,0.045) 0px, rgba(255,255,255,0.045) 1px, transparent 1px, transparent ${Math.max(
                  10,
                  beatPx * gridStepBeats
                )}px)`,
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
