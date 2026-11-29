import React, { useState } from 'react';
import {
  ArrowLeftRight,
  FlipVertical,
  Gauge,
  Grid,
  Music,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import { MidiNote } from '../types/daw';
import {
  ArpPatternMode,
  ChordStackType,
  StrumDirection,
  addOrnamentFlamNotes,
  applyTransformToSelection,
  arpeggiateNotes,
  buildChordStackFromNotes,
  humanizeNotes,
  invertChordNotes,
  legatoNotes,
  pitchMirrorNotes,
  retrogradeNotes,
  smartQuantizeNotes,
  strumNotes,
  timeWarpNotes,
} from '../utils/midiTransforms';

import { formatMidiPitchName } from '../utils/pianoRollFreehandSketch';

interface MidiTransformPanelProps {
  notes: MidiNote[];
  selectedNoteIds: ReadonlySet<string>;
  bpm: number;
  scaleRoot: number;
  scaleMode: string;
  onApplyNotes: (nextNotes: MidiNote[]) => void;
  onHoverPreviewNotes?: (previewNotes: MidiNote[] | null, label?: string) => void;
  onHoverAuditionNotes?: (previewNotes: MidiNote[]) => void;
  onClose: () => void;
}

export const MidiTransformPanel: React.FC<MidiTransformPanelProps> = ({
  notes,
  selectedNoteIds,
  bpm,
  scaleRoot,
  scaleMode,
  onApplyNotes,
  onHoverPreviewNotes,
  onHoverAuditionNotes,
  onClose,
}) => {
  const [strumOffset, setStrumOffset] = useState<number>(0.08);
  const [strumTension, setStrumTension] = useState<number>(0);
  const [strumVelRamp, setStrumVelRamp] = useState<number>(0);
  const [strumDir, setStrumDir] = useState<StrumDirection>('up');
  const [humanizeMs, setHumanizeMs] = useState<number>(14);
  const [humanizeVelPct, setHumanizeVelPct] = useState<number>(16);
  const [arpMode, setArpMode] = useState<ArpPatternMode>('up');
  const [arpRate, setArpRate] = useState<number>(0.25);
  const [arpGate, setArpGate] = useState<number>(85);
  const [arpSwing, setArpSwing] = useState<number>(0);
  const [arpOctaves, setArpOctaves] = useState<number>(1);
  const [quantStrength, setQuantStrength] = useState<number>(100);
  const [quantSwing, setQuantSwing] = useState<number>(0);
  const [quantEnds, setQuantEnds] = useState<boolean>(false);
  const [chordType, setChordType] = useState<ChordStackType>('7th');
  const [hoverPreviewInfo, setHoverPreviewInfo] = useState<{ label: string; summary: string } | null>(null);

  const runTransform = (fn: (subset: MidiNote[]) => MidiNote[]) => {
    const next = applyTransformToSelection(notes, selectedNoteIds, fn);
    setHoverPreviewInfo(null);
    onHoverPreviewNotes?.(null);
    onApplyNotes(next);
  };

  const previewTransform = (
    label: string,
    fn: (subset: MidiNote[]) => MidiNote[],
    audition: boolean = false
  ) => {
    const next = applyTransformToSelection(notes, selectedNoteIds, fn);
    const pitches = Array.from(new Set(next.slice(0, 6).map((n) => formatMidiPitchName(n.pitch))));
    setHoverPreviewInfo({
      label,
      summary: pitches.length > 0 ? pitches.join(' · ') : `${next.length} notes`,
    });
    onHoverPreviewNotes?.(next, label);
    if (audition && next.length > 0) {
      onHoverAuditionNotes?.(next);
    }
  };

  const clearPreview = () => {
    setHoverPreviewInfo(null);
    onHoverPreviewNotes?.(null);
  };

  return (
    <aside
      data-testid="midi-transform-panel"
      aria-label="MIDI Transform Tools"
      className="w-64 shrink-0 bg-[var(--daw-surface)] border-l border-[var(--daw-border)] p-2.5 flex flex-col gap-2.5 overflow-y-auto text-[10px]"
    >
      <div className="flex items-center justify-between border-b border-white/10 pb-1.5">
        <div className="flex items-center gap-1.5 text-[var(--daw-accent)] font-bold uppercase tracking-wider">
          <Wand2 className="w-3.5 h-3.5" />
          <span>MIDI Transform</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-0.5 text-[var(--daw-text-muted)] hover:text-white cursor-pointer"
          aria-label="Close MIDI Transform Panel"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <p className="text-[9px] text-[var(--daw-text-muted)]">
        {selectedNoteIds.size > 0
          ? `Operating on ${selectedNoteIds.size} selected notes`
          : `Operating on all ${notes.length} track notes`}
      </p>

      {/* Strum Tool */}
      <div className="bg-black/25 border border-white/10 rounded p-2 flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <span className="font-bold text-white uppercase text-[9.5px]">Strum Guitar / Keys</span>
          <select
            aria-label="Strum direction"
            value={strumDir}
            onChange={(e) => setStrumDir(e.target.value as StrumDirection)}
            className="bg-black/45 border border-white/15 rounded px-1 py-0.2 text-[9px] text-white"
          >
            <option value="up">Upstroke</option>
            <option value="down">Downstroke</option>
            <option value="alternate">Alternate</option>
          </select>
        </div>
        <label className="flex items-center justify-between text-[9px] text-[var(--daw-text-muted)] tabular-nums">
          Offset {strumOffset.toFixed(2)}b
          <input
            type="range"
            min={0.02}
            max={0.25}
            step={0.01}
            value={strumOffset}
            onChange={(e) => setStrumOffset(Number(e.target.value))}
            className="w-24 accent-[var(--daw-accent)]"
          />
        </label>
        <label className="flex items-center justify-between text-[9px] text-[var(--daw-text-muted)] tabular-nums">
          Tension {strumTension > 0 ? `+${strumTension.toFixed(1)}` : strumTension.toFixed(1)}
          <input
            type="range"
            min={-1}
            max={1}
            step={0.1}
            value={strumTension}
            onChange={(e) => setStrumTension(Number(e.target.value))}
            className="w-24 accent-[var(--daw-accent)]"
          />
        </label>
        <label className="flex items-center justify-between text-[9px] text-[var(--daw-text-muted)] tabular-nums">
          Vel Ramp {strumVelRamp > 0 ? `+${strumVelRamp}%` : `${strumVelRamp}%`}
          <input
            type="range"
            min={-60}
            max={60}
            step={5}
            value={strumVelRamp}
            onChange={(e) => setStrumVelRamp(Number(e.target.value))}
            className="w-24 accent-[var(--daw-accent)]"
          />
        </label>
        <button
          type="button"
          data-testid="transform-strum-btn"
          onMouseEnter={() =>
            previewTransform('Strum', (sub) =>
              strumNotes(sub, {
                startOffsetBeats: strumOffset,
                tension: strumTension,
                velocityRampPct: strumVelRamp,
                direction: strumDir,
              })
            )
          }
          onMouseLeave={clearPreview}
          onClick={() =>
            runTransform((sub) =>
              strumNotes(sub, {
                startOffsetBeats: strumOffset,
                tension: strumTension,
                velocityRampPct: strumVelRamp,
                direction: strumDir,
              })
            )
          }
          className="w-full py-1 rounded bg-[var(--daw-accent)]/20 hover:bg-[var(--daw-accent)]/35 border border-[var(--daw-accent)]/50 text-[var(--daw-accent)] font-bold uppercase cursor-pointer"
        >
          Apply Strum
        </button>
      </div>

      {/* Humanize */}
      <div className="bg-black/25 border border-white/10 rounded p-2 flex flex-col gap-1.5">
        <span className="font-bold text-white uppercase text-[9.5px]">Humanize Feel</span>
        <label className="flex items-center justify-between text-[9px] text-[var(--daw-text-muted)]">
          Jitter {humanizeMs}ms
          <input
            type="range"
            min={0}
            max={40}
            value={humanizeMs}
            onChange={(e) => setHumanizeMs(Number(e.target.value))}
            className="w-24 accent-[var(--daw-accent)]"
          />
        </label>
        <label className="flex items-center justify-between text-[9px] text-[var(--daw-text-muted)]">
          Vel Var {humanizeVelPct}%
          <input
            type="range"
            min={0}
            max={50}
            value={humanizeVelPct}
            onChange={(e) => setHumanizeVelPct(Number(e.target.value))}
            className="w-24 accent-[var(--daw-accent)]"
          />
        </label>
        <button
          type="button"
          data-testid="transform-humanize-btn"
          onClick={() =>
            runTransform((sub) =>
              humanizeNotes(sub, {
                timingJitterMs: humanizeMs,
                velocityVarPct: humanizeVelPct,
                bpm,
                seed: Date.now() % 9973,
              })
            )
          }
          className="w-full py-1 rounded bg-white/10 hover:bg-white/20 text-white font-bold uppercase cursor-pointer"
        >
          Apply Humanize
        </button>
      </div>

      {/* Arpeggiator */}
      <div className="bg-black/25 border border-white/10 rounded p-2 flex flex-col gap-1.5">
        <span className="font-bold text-white uppercase text-[9.5px]">Arpeggiate</span>
        <div className="grid grid-cols-2 gap-1">
          <select
            aria-label="Arp pattern mode"
            value={arpMode}
            onChange={(e) => setArpMode(e.target.value as ArpPatternMode)}
            className="bg-black/45 border border-white/15 rounded px-1 py-0.5 text-[9px] text-white"
          >
            <option value="up">Up</option>
            <option value="down">Down</option>
            <option value="up-down">Up-Down</option>
            <option value="down-up">Down-Up</option>
            <option value="random">Random</option>
            <option value="order">Play Order</option>
            <option value="chord-pulse">Chord Pulse</option>
          </select>
          <select
            aria-label="Arp rate"
            value={arpRate}
            onChange={(e) => setArpRate(Number(e.target.value))}
            className="bg-black/45 border border-white/15 rounded px-1 py-0.5 text-[9px] text-white font-mono"
          >
            <option value={0.5}>1/8</option>
            <option value={0.25}>1/16</option>
            <option value={0.125}>1/32</option>
            <option value={1 / 3}>1/8T</option>
          </select>
        </div>
        <label className="flex items-center justify-between text-[9px] text-[var(--daw-text-muted)] tabular-nums">
          Octaves: {arpOctaves}
          <input
            type="range"
            min={1}
            max={4}
            value={arpOctaves}
            onChange={(e) => setArpOctaves(Number(e.target.value))}
            className="w-24 accent-[var(--daw-accent)]"
          />
        </label>
        <label className="flex items-center justify-between text-[9px] text-[var(--daw-text-muted)] tabular-nums">
          Gate: {arpGate}%
          <input
            type="range"
            min={15}
            max={140}
            step={5}
            value={arpGate}
            onChange={(e) => setArpGate(Number(e.target.value))}
            className="w-24 accent-[var(--daw-accent)]"
          />
        </label>
        <label className="flex items-center justify-between text-[9px] text-[var(--daw-text-muted)] tabular-nums">
          Swing: {arpSwing}%
          <input
            type="range"
            min={0}
            max={65}
            step={5}
            value={arpSwing}
            onChange={(e) => setArpSwing(Number(e.target.value))}
            className="w-24 accent-[var(--daw-accent)]"
          />
        </label>
        <button
          type="button"
          data-testid="transform-arp-btn"
          onMouseEnter={() =>
            previewTransform('Arpeggiate', (sub) =>
              arpeggiateNotes(sub, {
                mode: arpMode,
                rateBeats: arpRate,
                gatePct: arpGate,
                octaves: arpOctaves,
                swingPct: arpSwing,
              })
            )
          }
          onMouseLeave={clearPreview}
          onClick={() =>
            runTransform((sub) =>
              arpeggiateNotes(sub, {
                mode: arpMode,
                rateBeats: arpRate,
                gatePct: arpGate,
                octaves: arpOctaves,
                swingPct: arpSwing,
              })
            )
          }
          className="w-full py-1 rounded bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/40 text-sky-200 font-bold uppercase cursor-pointer"
        >
          Arpeggiate Notes
        </button>
      </div>

      {/* Chord Stack & Voicing */}
      <div className="bg-black/25 border border-white/10 rounded p-2 flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <span className="font-bold text-white uppercase text-[9.5px] flex items-center gap-1">
            <Music className="w-3 h-3 text-[var(--daw-accent-2)]" /> Chords & Voicing
          </span>
          <select
            aria-label="Chord stack type"
            value={chordType}
            onChange={(e) => setChordType(e.target.value as ChordStackType)}
            className="bg-black/45 border border-white/15 rounded px-1 py-0.2 text-[9px] text-white"
          >
            <option value="triad">Triad</option>
            <option value="7th">7th</option>
            <option value="9th">9th</option>
            <option value="11th">11th</option>
            <option value="sus4">Sus4</option>
            <option value="neosoul">Neo-Soul</option>
          </select>
        </div>
        <button
          type="button"
          onMouseEnter={() =>
            previewTransform(
              `${chordType} Stack`,
              (sub) => buildChordStackFromNotes(sub, chordType, scaleRoot, scaleMode, true),
              true
            )
          }
          onMouseLeave={clearPreview}
          onClick={() =>
            runTransform((sub) => buildChordStackFromNotes(sub, chordType, scaleRoot, scaleMode, true))
          }
          className="w-full py-1 rounded bg-[var(--daw-accent-2)]/20 hover:bg-[var(--daw-accent-2)]/35 border border-[var(--daw-accent-2)]/40 text-[var(--daw-accent-2)] font-bold uppercase cursor-pointer"
        >
          Build {chordType} Chord Stack
        </button>
        <div className="grid grid-cols-3 gap-1">
          <button
            type="button"
            onMouseEnter={() =>
              previewTransform('Invert +1 Oct', (sub) => invertChordNotes(sub, 'invert_up'), true)
            }
            onMouseLeave={clearPreview}
            onClick={() => runTransform((sub) => invertChordNotes(sub, 'invert_up'))}
            className="py-1 rounded bg-black/40 border border-white/15 hover:text-white text-[var(--daw-text-muted)] cursor-pointer"
          >
            Inv +1
          </button>
          <button
            type="button"
            onMouseEnter={() =>
              previewTransform('Invert -1 Oct', (sub) => invertChordNotes(sub, 'invert_down'), true)
            }
            onMouseLeave={clearPreview}
            onClick={() => runTransform((sub) => invertChordNotes(sub, 'invert_down'))}
            className="py-1 rounded bg-black/40 border border-white/15 hover:text-white text-[var(--daw-text-muted)] cursor-pointer"
          >
            Inv -1
          </button>
          <button
            type="button"
            onMouseEnter={() =>
              previewTransform('Drop-2 Voicing', (sub) => invertChordNotes(sub, 'drop2'), true)
            }
            onMouseLeave={clearPreview}
            onClick={() => runTransform((sub) => invertChordNotes(sub, 'drop2'))}
            className="py-1 rounded bg-black/40 border border-white/15 hover:text-white text-[var(--daw-text-muted)] cursor-pointer"
          >
            Drop-2
          </button>
        </div>
        {hoverPreviewInfo && (
          <div
            data-testid="midi-transform-hover-ghost"
            className="px-2 py-1 rounded bg-[var(--daw-accent)]/10 border border-dashed border-[var(--daw-accent)]/40 text-[8.5px] font-mono text-[var(--daw-accent)] flex items-center justify-between gap-1"
          >
            <span className="font-bold shrink-0">Ghost {hoverPreviewInfo.label}:</span>
            <span className="truncate text-white/85">{hoverPreviewInfo.summary}</span>
          </div>
        )}
      </div>

      {/* Smart Quantize, Legato & Ornaments */}
      <div className="bg-black/25 border border-white/10 rounded p-2 flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <span className="font-bold text-white uppercase text-[9.5px] flex items-center gap-1">
            <Grid className="w-3 h-3" /> Smart Quantize
          </span>
          <label className="flex items-center gap-1 text-[8.5px] text-[var(--daw-text-muted)] cursor-pointer">
            <input
              type="checkbox"
              checked={quantEnds}
              onChange={(e) => setQuantEnds(e.target.checked)}
              className="accent-[var(--daw-accent)]"
            />
            Ends
          </label>
        </div>
        <label className="flex items-center justify-between text-[9px] text-[var(--daw-text-muted)] tabular-nums">
          Strength {quantStrength}%
          <input
            type="range"
            min={0}
            max={100}
            value={quantStrength}
            onChange={(e) => setQuantStrength(Number(e.target.value))}
            className="w-24 accent-[var(--daw-accent)]"
          />
        </label>
        <label className="flex items-center justify-between text-[9px] text-[var(--daw-text-muted)] tabular-nums">
          Swing {quantSwing}%
          <input
            type="range"
            min={0}
            max={65}
            step={5}
            value={quantSwing}
            onChange={(e) => setQuantSwing(Number(e.target.value))}
            className="w-24 accent-[var(--daw-accent)]"
          />
        </label>
        <div className="grid grid-cols-3 gap-1">
          <button
            type="button"
            data-testid="transform-quantize-btn"
            onClick={() =>
              runTransform((sub) =>
                smartQuantizeNotes(sub, {
                  gridBeats: 0.25,
                  strengthPct: quantStrength,
                  swingPct: quantSwing,
                  quantizeEnds: quantEnds,
                })
              )
            }
            className="py-1 rounded bg-white/10 hover:bg-white/20 text-white font-bold cursor-pointer"
          >
            Quantize
          </button>
          <button
            type="button"
            onClick={() => runTransform(legatoNotes)}
            className="py-1 rounded bg-white/10 hover:bg-white/20 text-white font-bold cursor-pointer"
          >
            Legato
          </button>
          <button
            type="button"
            onClick={() => runTransform((sub) => addOrnamentFlamNotes(sub))}
            className="py-1 rounded bg-white/10 hover:bg-white/20 text-white font-bold cursor-pointer"
          >
            Flam
          </button>
        </div>
      </div>

      {/* Retrograde, Pitch Mirror & Time Warp */}
      <div className="bg-black/25 border border-white/10 rounded p-2 flex flex-col gap-1.5">
        <span className="font-bold text-white uppercase text-[9.5px] flex items-center gap-1">
          <Gauge className="w-3 h-3 text-amber-300" /> Flip & Time Warp
        </span>
        <div className="grid grid-cols-2 gap-1">
          <button
            type="button"
            data-testid="transform-retrograde-btn"
            onMouseEnter={() => previewTransform('Retrograde', retrogradeNotes)}
            onMouseLeave={clearPreview}
            onClick={() => runTransform(retrogradeNotes)}
            className="flex items-center justify-center gap-1 py-1 rounded bg-amber-500/20 border border-amber-400/40 text-amber-200 font-bold cursor-pointer"
          >
            <ArrowLeftRight className="w-3 h-3" />
            Retrograde
          </button>
          <button
            type="button"
            onMouseEnter={() => previewTransform('Mirror Pitch', (sub) => pitchMirrorNotes(sub))}
            onMouseLeave={clearPreview}
            onClick={() => runTransform((sub) => pitchMirrorNotes(sub))}
            className="flex items-center justify-center gap-1 py-1 rounded bg-purple-500/20 border border-purple-400/40 text-purple-200 font-bold cursor-pointer"
          >
            <FlipVertical className="w-3 h-3" />
            Mirror Pitch
          </button>
        </div>
        <div className="grid grid-cols-4 gap-1">
          {(['double', 'half', 'accelerando', 'ritardando'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => runTransform((sub) => timeWarpNotes(sub, m))}
              className="py-1 rounded bg-black/40 border border-white/15 hover:text-white text-[var(--daw-text-muted)] font-mono cursor-pointer"
              title={`Time warp: ${m}`}
            >
              {m === 'double' ? 'x2' : m === 'half' ? '/2' : m === 'accelerando' ? 'Accel' : 'Ritard'}
            </button>
          ))}
        </div>
      </div>
    </aside>
  );
};
