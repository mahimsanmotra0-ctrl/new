import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Plus,
  Shuffle,
  Sliders,
  Square,
  Volume2,
  Waves,
} from 'lucide-react';
import { MidiNote, Track } from '../types/daw';
import { AudioEngine } from '../audio/AudioEngine';
import {
  ArpPatternStyle,
  BasslinePatternStyle,
  CHORD_PROGRESSION_PRESETS,
  CHORD_STAMP_VOICINGS,
  ChordProgressionPreset,
  ChordProgressionStep,
  ChordStampQuality,
  ChordVoicingInversion,
  DiatonicChordPad,
  MelodyMotifStyle,
  NoteSetPerformanceConfig,
  OstinatoPatternStyle,
  ProgressionRhythmStyle,
  buildDiatonicChordPalette,
  buildNoteSetPerformanceNotes,
  buildSingleChordPerformanceNotes,
  createDefaultNoteSetPerformanceConfig,
} from '../utils/pianoRollChordsAndTools';
import {
  MUSICAL_SCALES,
  MusicalScaleId,
  NOTE_ROOT_NAMES,
} from '../utils/pianoRollFreehandSketch';

const audioEngine = AudioEngine.getInstance();

interface ChordsNoteSetPlayerPanelProps {
  selectedTrack: Track | null;
  bpm: number;
  rootSemitone: number;
  scaleId: MusicalScaleId;
  defaultVelocity: number;
  armedChordVoicing: ChordStampQuality | null;
  onToggleArmChordVoicing: (quality: ChordStampQuality) => void;
  chordInversion: ChordVoicingInversion;
  onChangeChordInversion: (inv: ChordVoicingInversion) => void;
  chordBassOctave: boolean;
  onToggleChordBassOctave: () => void;
  chordScaleLock: boolean;
  onToggleChordScaleLock: () => void;
  onInsertNotes: (
    notes: MidiNote[],
    options: { replaceBars?: number; appendMode?: boolean; label: string }
  ) => void;
}

type PlayerSubTab = 'perform' | 'feel' | 'progressions';

const WHITE_KEY_PCS = new Set([0, 2, 4, 5, 7, 9, 11]);

export const ChordsNoteSetPlayerPanel: React.FC<ChordsNoteSetPlayerPanelProps> = ({
  selectedTrack,
  bpm,
  rootSemitone,
  scaleId,
  defaultVelocity,
  armedChordVoicing,
  onToggleArmChordVoicing,
  chordInversion,
  onChangeChordInversion,
  chordBassOctave,
  onToggleChordBassOctave,
  chordScaleLock,
  onToggleChordScaleLock,
  onInsertNotes,
}) => {
  const [subTab, setSubTab] = useState<PlayerSubTab>('perform');
  const [padQuality, setPadQuality] = useState<ChordStampQuality>('7th');
  const [perfConfig, setPerfConfig] = useState<NoteSetPerformanceConfig>(() => ({
    ...createDefaultNoteSetPerformanceConfig(),
    inversion: chordInversion,
    includeBassInChord: chordBassOctave,
  }));

  // Progression builder state
  const [activePresetId, setActivePresetId] = useState<string>(CHORD_PROGRESSION_PRESETS[1].id);
  const [customSteps, setCustomSteps] = useState<ChordProgressionStep[]>(
    () => CHORD_PROGRESSION_PRESETS[1].steps.map((s) => ({ ...s }))
  );
  const [selectedStepIdx, setSelectedStepIdx] = useState<number>(0);
  const [progBars, setProgBars] = useState<4 | 8>(4);

  // Live playback & audition visual state
  const [activePadId, setActivePadId] = useState<string | null>(null);
  const [playingStepIdx, setPlayingStepIdx] = useState<number | null>(null);
  const [isLoopPlaying, setIsLoopPlaying] = useState<boolean>(false);
  const [soundingPitches, setSoundingPitches] = useState<Set<number>>(() => new Set());

  const timersRef = useRef<number[]>([]);
  const activeVoicesRef = useRef<Set<number>>(new Set());
  const loopIntervalRef = useRef<number | null>(null);
  const trackRef = useRef(selectedTrack);
  trackRef.current = selectedTrack;

  // Keep inversion & bass octave synchronized cleanly
  const syncedConfig = useMemo<NoteSetPerformanceConfig>(
    () => ({
      ...perfConfig,
      inversion: chordInversion,
      includeBassInChord: chordBassOctave,
    }),
    [perfConfig, chordInversion, chordBassOctave]
  );

  const scaleName = useMemo(
    () => MUSICAL_SCALES.find((s) => s.id === scaleId)?.name.split(' ')[0] ?? 'Minor',
    [scaleId]
  );

  const diatonicPads = useMemo(
    () =>
      buildDiatonicChordPalette({
        rootSemitone,
        scaleId,
        quality: padQuality,
        inversion: chordInversion,
        octaveMidi: 54,
      }),
    [rootSemitone, scaleId, padQuality, chordInversion]
  );

  const stopAllAudition = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    if (loopIntervalRef.current !== null) {
      window.clearTimeout(loopIntervalRef.current);
      loopIntervalRef.current = null;
    }
    const trk = trackRef.current;
    if (trk) {
      activeVoicesRef.current.forEach((p) => {
        audioEngine.noteOff(p, trk.id, 0, 0.14);
      });
    }
    activeVoicesRef.current.clear();
    setSoundingPitches(new Set());
    setPlayingStepIdx(null);
    setIsLoopPlaying(false);
    setActivePadId(null);
  }, []);

  useEffect(() => {
    return () => {
      stopAllAudition();
    };
  }, [stopAllAudition]);

  const scheduleNotesAudition = useCallback(
    (
      notes: MidiNote[],
      options?: {
        totalBeats?: number;
        stepOffsets?: Array<{ startBeat: number; endBeat: number; idx: number }>;
        onFinish?: () => void;
      }
    ) => {
      const trk = trackRef.current;
      if (!trk || notes.length === 0) return;

      audioEngine.initContext();
      const beatMs = (60 / Math.max(40, Math.min(260, bpm))) * 1000;

      // Schedule step visual highlight indicators
      if (options?.stepOffsets) {
        options.stepOffsets.forEach((s) => {
          const tId = window.setTimeout(() => {
            setPlayingStepIdx(s.idx);
          }, Math.max(0, Math.round(s.startBeat * beatMs)));
          timersRef.current.push(tId);
        });
      }

      notes.forEach((n) => {
        const onDelay = Math.max(0, Math.round(n.startBeat * beatMs));
        const durMs = Math.max(70, Math.round(n.durationBeats * beatMs));
        const offDelay = onDelay + durMs;

        const onTimer = window.setTimeout(() => {
          const curTrk = trackRef.current;
          if (!curTrk) return;
          audioEngine.noteOn(n.pitch, n.velocity, curTrk);
          activeVoicesRef.current.add(n.pitch);
          setSoundingPitches((prev) => {
            const next = new Set(prev);
            next.add(n.pitch);
            return next;
          });
        }, onDelay);

        const offTimer = window.setTimeout(() => {
          const curTrk = trackRef.current;
          if (curTrk) {
            audioEngine.noteOff(n.pitch, curTrk.id, 0, 0.18);
          }
          activeVoicesRef.current.delete(n.pitch);
          setSoundingPitches((prev) => {
            if (!prev.has(n.pitch)) return prev;
            const next = new Set(prev);
            next.delete(n.pitch);
            return next;
          });
        }, offDelay);

        timersRef.current.push(onTimer, offTimer);
      });

      const endBeats =
        options?.totalBeats ??
        notes.reduce((m, n) => Math.max(m, n.startBeat + n.durationBeats), 2);
      const endTimer = window.setTimeout(() => {
        setPlayingStepIdx(null);
        setActivePadId(null);
        options?.onFinish?.();
      }, Math.max(250, Math.round(endBeats * beatMs) + 120));
      timersRef.current.push(endTimer);
    },
    [bpm]
  );

  const auditionChordPad = useCallback(
    (pad: DiatonicChordPad, durationBeats: number = 2) => {
      stopAllAudition();
      setActivePadId(pad.id);
      const notes = buildSingleChordPerformanceNotes({
        degree: pad.degree,
        quality: pad.quality,
        chromaticOffset: pad.chromaticOffset,
        durationBeats,
        rootSemitone,
        scaleId,
        octaveMidi: 54,
        velocity: defaultVelocity,
        bpm,
        config: syncedConfig,
      });
      scheduleNotesAudition(notes, { totalBeats: durationBeats });
    },
    [
      stopAllAudition,
      rootSemitone,
      scaleId,
      defaultVelocity,
      bpm,
      syncedConfig,
      scheduleNotesAudition,
    ]
  );

  const playProgressionPreview = useCallback(
    (stepsToPlay: ChordProgressionStep[]) => {
      stopAllAudition();
      setIsLoopPlaying(true);

      const triggerPass = () => {
        const notes = buildNoteSetPerformanceNotes({
          steps: stepsToPlay,
          startBeat: 0,
          rootSemitone,
          scaleId,
          octaveMidi: 54,
          velocity: defaultVelocity,
          bpm,
          config: syncedConfig,
        });

        let cursor = 0;
        const stepOffsets = stepsToPlay.map((s, idx) => {
          const info = { startBeat: cursor, endBeat: cursor + s.beats, idx };
          cursor += s.beats;
          return info;
        });

        const beatMs = (60 / Math.max(40, Math.min(260, bpm))) * 1000;
        scheduleNotesAudition(notes, {
          totalBeats: cursor,
          stepOffsets,
        });

        loopIntervalRef.current = window.setTimeout(() => {
          triggerPass();
        }, Math.max(400, Math.round(cursor * beatMs)));
      };

      triggerPass();
    },
    [
      stopAllAudition,
      rootSemitone,
      scaleId,
      defaultVelocity,
      bpm,
      syncedConfig,
      scheduleNotesAudition,
    ]
  );

  const toggleLayer = (layer: keyof NoteSetPerformanceConfig['layers']) => {
    setPerfConfig((prev) => {
      const nextLayers = { ...prev.layers, [layer]: !prev.layers[layer] };
      // Guarantee at least one layer remains enabled
      if (!Object.values(nextLayers).some(Boolean)) {
        return prev;
      }
      return { ...prev, layers: nextLayers };
    });
  };

  const activeLayerCount = Object.values(perfConfig.layers).filter(Boolean).length;

  const updateStepAt = (idx: number, patch: Partial<ChordProgressionStep>) => {
    setCustomSteps((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };

  const handleLoadPreset = (preset: ChordProgressionPreset, autoPlay: boolean) => {
    setActivePresetId(preset.id);
    const cloned = preset.steps.map((s) => ({ ...s }));
    setCustomSteps(cloned);
    setSelectedStepIdx(0);
    if (autoPlay) {
      playProgressionPreview(cloned);
    }
  };

  const handleInsertProgression = (appendMode: boolean) => {
    const barOne = buildNoteSetPerformanceNotes({
      steps: customSteps,
      startBeat: 0,
      rootSemitone,
      scaleId,
      octaveMidi: 54,
      velocity: defaultVelocity,
      bpm,
      config: syncedConfig,
    });
    const barTwo =
      progBars === 8
        ? buildNoteSetPerformanceNotes({
            steps: customSteps,
            startBeat: 16,
            rootSemitone,
            scaleId,
            octaveMidi: 54,
            velocity: defaultVelocity,
            bpm,
            config: { ...syncedConfig, seed: (syncedConfig.seed ?? 1) + 17 },
          }).map((n, i) => ({ ...n, id: `${n.id}_b2_${i}` }))
        : [];
    const combined = [...barOne, ...barTwo];
    onInsertNotes(combined, {
      replaceBars: appendMode ? undefined : progBars,
      appendMode,
      label: `${activePresetId} (${progBars}B)`,
    });
  };

  const miniKeys = useMemo(() => {
    const out: number[] = [];
    for (let m = 36; m <= 83; m++) out.push(m);
    return out;
  }, []);

  return (
    <div
      data-testid="piano-roll-chords-popover"
      className="space-y-2.5 text-[10px] font-mono text-[var(--daw-text)]"
    >
      {/* 1. LIVE MINI KEYBOARD & SCALE CONTEXT HEADER */}
      <div className="rounded-[6px] bg-[var(--daw-well-bg)] border border-[var(--daw-control-border)] p-1.5 space-y-1.5">
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <Volume2 className="w-3 h-3 text-[var(--daw-accent)] shrink-0" />
            <span className="font-bold text-[10px] text-[var(--daw-text)] truncate">
              {NOTE_ROOT_NAMES[rootSemitone]} {scaleName}
            </span>
            <span className="text-[8.5px] text-[var(--daw-text-subtle)] tabular-nums">
              · {activeLayerCount} set{activeLayerCount > 1 ? 's' : ''}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {isLoopPlaying || activePadId || soundingPitches.size > 0 ? (
              <button
                type="button"
                data-testid="chords-player-stop-btn"
                onClick={stopAllAudition}
                className="px-2 py-0.5 rounded bg-rose-500/20 border border-rose-400/60 text-rose-200 font-bold text-[8.5px] flex items-center gap-1 cursor-pointer"
                title="Stop Chord / Note-Set Audition"
              >
                <Square className="w-2.5 h-2.5 fill-current" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="button"
                data-testid="chords-player-play-loop-btn"
                onClick={() => playProgressionPreview(customSteps)}
                className="px-2 py-0.5 rounded bg-[var(--daw-accent-soft)] hover:bg-[var(--daw-accent)] border border-[var(--daw-accent-ring)] text-[var(--daw-accent)] hover:text-[var(--daw-accent-ink)] font-bold text-[8.5px] flex items-center gap-1 cursor-pointer transition-colors"
                title="Preview Full Multi-Layer Progression Live"
              >
                <Play className="w-2.5 h-2.5 fill-current" />
                <span>Preview</span>
              </button>
            )}
          </div>
        </div>

        {/* Live 4-Octave Pitch Visualizer Strip */}
        <div
          aria-label="Live chord and note-set keyboard visualizer"
          className="h-5 w-full rounded-[4px] bg-black/50 border border-white/[0.06] flex items-stretch overflow-hidden p-[1px] gap-[1px]"
        >
          {miniKeys.map((midi) => {
            const pc = midi % 12;
            const isWhite = WHITE_KEY_PCS.has(pc);
            const active = soundingPitches.has(midi);
            return (
              <div
                key={midi}
                className={`flex-1 rounded-[1px] transition-colors duration-75 ${
                  active
                    ? 'bg-[var(--daw-accent)] shadow-[0_0_6px_var(--daw-accent)]'
                    : isWhite
                    ? 'bg-white/[0.16]'
                    : 'bg-white/[0.04]'
                }`}
              />
            );
          })}
        </div>
      </div>

      {/* 2. MULTI-LAYER NOTE-SET MATRIX ("NOT ONLY CHORDS, OTHER SETS OF NOTES") */}
      <div>
        <div className="flex items-center justify-between mb-1">
          <span className="text-[8.5px] font-bold uppercase tracking-wider text-[var(--daw-text-subtle)]">
            Active Note Sets (Layer Any Combo)
          </span>
          <button
            type="button"
            onClick={() =>
              setPerfConfig((prev) => ({ ...prev, seed: (prev.seed ?? 1) + 1 }))
            }
            className="text-[8.5px] text-[var(--daw-accent)] hover:underline flex items-center gap-0.5 cursor-pointer"
            title="Regenerate pattern variations"
          >
            <Shuffle className="w-2.5 h-2.5" />
            <span>Vary #{perfConfig.seed ?? 1}</span>
          </button>
        </div>

        <div className="grid grid-cols-5 gap-1 text-[8.5px]">
          {(
            [
              { id: 'chords' as const, label: 'Chords', hint: 'Voiced Harmony / Strum' },
              { id: 'arp' as const, label: 'Arp', hint: 'Cthulhu Step Arpeggiator' },
              { id: 'bass' as const, label: 'Bass', hint: 'Captain Bassline Set' },
              { id: 'melody' as const, label: 'Melody', hint: 'Topline Hook & Runs' },
              { id: 'ostinato' as const, label: 'Pulse', hint: 'Ostinato Harmonic Pluck' },
            ] as const
          ).map((layer) => {
            const on = perfConfig.layers[layer.id];
            return (
              <button
                key={layer.id}
                type="button"
                data-testid={`chords-layer-toggle-${layer.id}`}
                aria-pressed={on}
                onClick={() => toggleLayer(layer.id)}
                className={`py-1 px-1 rounded-[4px] border text-center transition-colors cursor-pointer whitespace-nowrap ${
                  on
                    ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] border-[var(--daw-accent)] font-bold'
                    : 'bg-[var(--daw-well-bg)] text-[var(--daw-text-muted)] border-[var(--daw-control-border)] hover:text-[var(--daw-text)]'
                }`}
                title={layer.hint}
              >
                {layer.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. SUB-NAVIGATION: PERFORM | FEEL & SETS | PROGRESSIONS */}
      <div className="grid grid-cols-3 gap-1 bg-[var(--daw-well-bg)] p-0.5 rounded-[5px] border border-[var(--daw-control-border)] text-[9px]">
        {(
          [
            { id: 'perform' as const, label: 'Pads & Stamp' },
            { id: 'feel' as const, label: 'Feel & Sets' },
            { id: 'progressions' as const, label: 'Progressions' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            data-testid={`chords-subtab-${t.id}`}
            onClick={() => setSubTab(t.id)}
            className={`py-1 rounded-[4px] transition-colors cursor-pointer whitespace-nowrap ${
              subTab === t.id
                ? 'bg-[var(--daw-accent-soft)] text-[var(--daw-accent)] font-bold'
                : 'text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* =================================================================== */}
      {/* TAB 1: LIVE DIATONIC PADS & GRID STAMP                             */}
      {/* =================================================================== */}
      {subTab === 'perform' && (
        <div className="space-y-2.5">
          {/* Voicing Flavor Selector for Pads + Grid Stamp */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-[8.5px] font-bold uppercase tracking-wider text-[var(--daw-text-subtle)]">
                Voicing Color ({padQuality})
              </span>
              {armedChordVoicing && (
                <button
                  type="button"
                  onClick={() => onToggleArmChordVoicing(armedChordVoicing)}
                  className="text-[8.5px] text-amber-300 hover:underline cursor-pointer"
                >
                  Disarm Stamp
                </button>
              )}
            </div>
            <div className="grid grid-cols-4 gap-1">
              {CHORD_STAMP_VOICINGS.slice(0, 12).map((v) => {
                const armed = armedChordVoicing === v.id;
                const activePadQ = padQuality === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    data-testid={`chord-stamp-${v.id}`}
                    onClick={() => {
                      setPadQuality(v.id);
                      onToggleArmChordVoicing(v.id);
                    }}
                    className={`px-1 py-1 rounded text-[8.5px] cursor-pointer transition-colors border ${
                      armed
                        ? 'bg-[var(--daw-accent)] border-[var(--daw-accent)] text-[var(--daw-accent-ink)] font-bold'
                        : activePadQ
                        ? 'bg-[var(--daw-accent-soft)] border-[var(--daw-accent-ring)] text-[var(--daw-accent)] font-semibold'
                        : 'bg-white/[0.04] border-white/[0.07] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
                    }`}
                    title={`${v.label} — Select voicing & arm grid stamp`}
                  >
                    {v.short}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Live Auditioning Diatonic + Borrowed Chord Pads */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-[8.5px] font-bold uppercase tracking-wider text-[var(--daw-text-subtle)]">
                Click Pad to Play Active Sets · + to Append
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1">
              {diatonicPads.map((pad) => {
                const isAuditioning = activePadId === pad.id;
                return (
                  <div
                    key={pad.id}
                    className={`group relative rounded-[5px] border transition-all overflow-hidden ${
                      isAuditioning
                        ? 'bg-[var(--daw-accent-soft)] border-[var(--daw-accent)] shadow-[0_0_10px_var(--daw-accent-ring)]'
                        : pad.isBorrowed
                        ? 'bg-amber-500/[0.07] border-amber-400/25 hover:border-amber-400/60'
                        : 'bg-[var(--daw-well-bg)] border-[var(--daw-control-border)] hover:border-[var(--daw-accent-ring)]'
                    }`}
                  >
                    <button
                      type="button"
                      data-testid={`chord-pad-${pad.id}`}
                      onClick={() => auditionChordPad(pad, 2.5)}
                      className="w-full text-left px-2 py-1.5 cursor-pointer"
                      title={`Audition ${pad.label} (${pad.roman}) across active note sets`}
                    >
                      <div className="flex items-center justify-between text-[8px] text-[var(--daw-text-subtle)]">
                        <span className={pad.isBorrowed ? 'text-amber-300 font-bold' : ''}>
                          {pad.roman}
                        </span>
                        <span className="opacity-70">{pad.role.slice(0, 3)}</span>
                      </div>
                      <div className="text-[10.5px] font-bold text-[var(--daw-text)] truncate mt-0.5">
                        {pad.label}
                      </div>
                    </button>

                    <button
                      type="button"
                      data-testid={`chord-pad-append-${pad.id}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        const notes = buildSingleChordPerformanceNotes({
                          degree: pad.degree,
                          quality: pad.quality,
                          chromaticOffset: pad.chromaticOffset,
                          durationBeats: 4,
                          rootSemitone,
                          scaleId,
                          octaveMidi: 54,
                          velocity: defaultVelocity,
                          bpm,
                          config: syncedConfig,
                        });
                        onInsertNotes(notes, {
                          appendMode: true,
                          label: `${pad.label} Set`,
                        });
                      }}
                      className="absolute top-1 right-1 w-4 h-4 rounded bg-white/[0.08] hover:bg-[var(--daw-accent)] text-[var(--daw-text-muted)] hover:text-[var(--daw-accent-ink)] flex items-center justify-center opacity-70 group-hover:opacity-100 transition-all cursor-pointer"
                      title={`Append ${pad.label} note-set to clip`}
                    >
                      <Plus className="w-2.5 h-2.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Inversion & Scale Lock Strip */}
          <div className="flex items-center justify-between gap-1 text-[8.5px]">
            <div className="flex items-center gap-0.5 bg-black/30 p-0.5 rounded overflow-x-auto">
              {(
                [
                  { id: 'voicelead', label: 'Lead' },
                  { id: 'root', label: 'Root' },
                  { id: 'inv1', label: 'Inv1' },
                  { id: 'inv2', label: 'Inv2' },
                  { id: 'drop2', label: 'Drop2' },
                  { id: 'open', label: 'Open' },
                ] as const
              ).map((inv) => (
                <button
                  key={inv.id}
                  type="button"
                  onClick={() => onChangeChordInversion(inv.id)}
                  className={`px-1.5 py-0.5 rounded cursor-pointer whitespace-nowrap ${
                    chordInversion === inv.id
                      ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] font-bold'
                      : 'text-[#8e9e95] hover:text-white'
                  }`}
                >
                  {inv.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={onToggleChordBassOctave}
                className={`px-1.5 py-0.5 rounded border cursor-pointer ${
                  chordBassOctave
                    ? 'bg-[var(--daw-accent-soft)] border-[var(--daw-accent-ring)] text-[var(--daw-accent)]'
                    : 'border-white/[0.08] text-[#8e9e95]'
                }`}
              >
                +Bass
              </button>
              <button
                type="button"
                onClick={onToggleChordScaleLock}
                className={`px-1.5 py-0.5 rounded border cursor-pointer ${
                  chordScaleLock
                    ? 'bg-[var(--daw-accent-soft)] border-[var(--daw-accent-ring)] text-[var(--daw-accent)]'
                    : 'border-white/[0.08] text-[#8e9e95]'
                }`}
              >
                Scale
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 2: VST FEEL, STRUM, ARP, BASSLINE & MELODY PATTERNS            */}
      {/* =================================================================== */}
      {subTab === 'feel' && (
        <div className="space-y-2.5">
          {/* Chord Articulation & Strum Timing */}
          <div className="rounded-[5px] bg-[var(--daw-well-bg)] border border-[var(--daw-control-border)] p-2 space-y-1.5">
            <div className="flex items-center justify-between text-[8.5px]">
              <span className="font-bold uppercase tracking-wider text-[var(--daw-accent)] flex items-center gap-1">
                <Waves className="w-3 h-3" />
                <span>Chord Feel & Strum</span>
              </span>
              <button
                type="button"
                onClick={() => diatonicPads[0] && auditionChordPad(diatonicPads[0], 3)}
                className="px-1.5 py-0.5 rounded bg-[var(--daw-accent-soft)] text-[var(--daw-accent)] hover:brightness-110 font-bold cursor-pointer"
              >
                Test Chord
              </button>
            </div>

            <div className="grid grid-cols-4 gap-1 text-[8.5px]">
              {(
                [
                  { id: 'sustained', label: 'Held' },
                  { id: 'strum_down', label: 'Strum ↓' },
                  { id: 'strum_up', label: 'Strum ↑' },
                  { id: 'strum_alt', label: 'Strum ⇅' },
                  { id: 'neosoul_roll', label: 'Neo Roll' },
                  { id: 'pianistic', label: 'Pianist' },
                  { id: 'stabs', label: 'Stabs' },
                  { id: 'syncopated', label: 'Bounce' },
                ] as Array<{ id: ProgressionRhythmStyle; label: string }>
              ).map((art) => (
                <button
                  key={art.id}
                  type="button"
                  onClick={() =>
                    setPerfConfig((p) => ({
                      ...p,
                      chordArticulation: art.id,
                      layers: { ...p.layers, chords: true },
                    }))
                  }
                  className={`py-1 rounded border cursor-pointer ${
                    perfConfig.chordArticulation === art.id
                      ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] border-[var(--daw-accent)] font-bold'
                      : 'bg-white/[0.04] border-white/[0.07] text-[var(--daw-text-muted)] hover:text-white'
                  }`}
                >
                  {art.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1 text-[8px] tabular-nums">
              <label className="flex flex-col gap-0.5">
                <span className="text-[var(--daw-text-subtle)]">
                  Strum {perfConfig.strumMs}ms
                </span>
                <input
                  type="range"
                  min={0}
                  max={85}
                  value={perfConfig.strumMs}
                  onChange={(e) =>
                    setPerfConfig((p) => ({ ...p, strumMs: Number(e.target.value) }))
                  }
                  className="accent-[var(--daw-accent)] h-1 cursor-pointer"
                />
              </label>
              <label className="flex flex-col gap-0.5">
                <span className="text-[var(--daw-text-subtle)]">
                  Human {perfConfig.humanizePct}%
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={perfConfig.humanizePct}
                  onChange={(e) =>
                    setPerfConfig((p) => ({ ...p, humanizePct: Number(e.target.value) }))
                  }
                  className="accent-[var(--daw-accent)] h-1 cursor-pointer"
                />
              </label>
              <label className="flex flex-col gap-0.5">
                <span className="text-[var(--daw-text-subtle)]">
                  Swing {perfConfig.swingPct}%
                </span>
                <input
                  type="range"
                  min={0}
                  max={60}
                  value={perfConfig.swingPct}
                  onChange={(e) =>
                    setPerfConfig((p) => ({ ...p, swingPct: Number(e.target.value) }))
                  }
                  className="accent-[var(--daw-accent)] h-1 cursor-pointer"
                />
              </label>
            </div>
          </div>

          {/* Cthulhu-Style Arpeggiator Settings */}
          <div className="rounded-[5px] bg-[var(--daw-well-bg)] border border-[var(--daw-control-border)] p-2 space-y-1.5">
            <div className="flex items-center justify-between text-[8.5px]">
              <span className="font-bold uppercase tracking-wider text-sky-300 flex items-center gap-1">
                <Sliders className="w-3 h-3" />
                <span>Arpeggiator Set</span>
              </span>
              <button
                type="button"
                onClick={() => toggleLayer('arp')}
                className={`px-1.5 py-0.5 rounded text-[8px] font-bold cursor-pointer ${
                  perfConfig.layers.arp
                    ? 'bg-sky-400 text-stone-950'
                    : 'bg-white/[0.06] text-[var(--daw-text-subtle)]'
                }`}
              >
                {perfConfig.layers.arp ? 'ACTIVE' : 'ENABLE'}
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5 text-[8.5px]">
              <label className="flex flex-col gap-0.5">
                <span className="text-[var(--daw-text-subtle)]">Pattern</span>
                <select
                  value={perfConfig.arpPattern}
                  onChange={(e) =>
                    setPerfConfig((p) => ({
                      ...p,
                      arpPattern: e.target.value as ArpPatternStyle,
                      layers: { ...p.layers, arp: true },
                    }))
                  }
                  className="bg-[#0e1311] border border-white/[0.1] rounded px-1 py-0.5 text-[var(--daw-text)] cursor-pointer"
                >
                  <option value="up">Up</option>
                  <option value="down">Down</option>
                  <option value="up_down">Up-Down</option>
                  <option value="converge">Converge</option>
                  <option value="thumb_chord">Thumb + Arp</option>
                  <option value="random">Seeded Rnd</option>
                </select>
              </label>
              <label className="flex flex-col gap-0.5">
                <span className="text-[var(--daw-text-subtle)]">Rate</span>
                <select
                  value={perfConfig.arpRateBeats}
                  onChange={(e) =>
                    setPerfConfig((p) => ({
                      ...p,
                      arpRateBeats: Number(e.target.value),
                      layers: { ...p.layers, arp: true },
                    }))
                  }
                  className="bg-[#0e1311] border border-white/[0.1] rounded px-1 py-0.5 text-[var(--daw-text)] cursor-pointer"
                >
                  <option value={1}>1/4 Note</option>
                  <option value={0.5}>1/8 Note</option>
                  <option value={0.25}>1/16 Note</option>
                  <option value={1 / 3}>1/8 Triplet</option>
                </select>
              </label>
              <label className="flex flex-col gap-0.5">
                <span className="text-[var(--daw-text-subtle)]">Octaves</span>
                <select
                  value={perfConfig.arpOctaves}
                  onChange={(e) =>
                    setPerfConfig((p) => ({
                      ...p,
                      arpOctaves: Number(e.target.value) as 1 | 2 | 3,
                      layers: { ...p.layers, arp: true },
                    }))
                  }
                  className="bg-[#0e1311] border border-white/[0.1] rounded px-1 py-0.5 text-[var(--daw-text)] cursor-pointer"
                >
                  <option value={1}>1 Oct</option>
                  <option value={2}>2 Oct</option>
                  <option value={3}>3 Oct</option>
                </select>
              </label>
            </div>
          </div>

          {/* Bassline, Melody Motif & Ostinato Sets */}
          <div className="grid grid-cols-3 gap-1.5 text-[8.5px]">
            <label className="rounded-[5px] bg-[var(--daw-well-bg)] border border-[var(--daw-control-border)] p-1.5 flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <span className="font-bold text-amber-300">Bass Set</span>
                <input
                  type="checkbox"
                  checked={perfConfig.layers.bass}
                  onChange={() => toggleLayer('bass')}
                  className="accent-[var(--daw-accent)] cursor-pointer"
                />
              </div>
              <select
                value={perfConfig.bassPattern}
                onChange={(e) =>
                  setPerfConfig((p) => ({
                    ...p,
                    bassPattern: e.target.value as BasslinePatternStyle,
                    layers: { ...p.layers, bass: true },
                  }))
                }
                className="bg-[#0e1311] border border-white/[0.1] rounded px-1 py-0.5 text-[var(--daw-text)] cursor-pointer"
              >
                <option value="sub_root">Sub Root</option>
                <option value="octave_pump">Oct Pump</option>
                <option value="walking_fifth">Walk 5th</option>
                <option value="syncopated_808">808 Bounce</option>
                <option value="offbeat_house">Offbeat</option>
              </select>
            </label>

            <label className="rounded-[5px] bg-[var(--daw-well-bg)] border border-[var(--daw-control-border)] p-1.5 flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[var(--daw-accent)]">Melody Set</span>
                <input
                  type="checkbox"
                  checked={perfConfig.layers.melody}
                  onChange={() => toggleLayer('melody')}
                  className="accent-[var(--daw-accent)] cursor-pointer"
                />
              </div>
              <select
                value={perfConfig.melodyPattern}
                onChange={(e) =>
                  setPerfConfig((p) => ({
                    ...p,
                    melodyPattern: e.target.value as MelodyMotifStyle,
                    layers: { ...p.layers, melody: true },
                  }))
                }
                className="bg-[#0e1311] border border-white/[0.1] rounded px-1 py-0.5 text-[var(--daw-text)] cursor-pointer"
              >
                <option value="lyrical_hook">Lyrical Hook</option>
                <option value="call_response">Call &amp; Resp</option>
                <option value="scale_run">Scale Run</option>
                <option value="sparkle_top">Top Sparkle</option>
              </select>
            </label>

            <label className="rounded-[5px] bg-[var(--daw-well-bg)] border border-[var(--daw-control-border)] p-1.5 flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <span className="font-bold text-violet-300">Pulse Set</span>
                <input
                  type="checkbox"
                  checked={perfConfig.layers.ostinato}
                  onChange={() => toggleLayer('ostinato')}
                  className="accent-[var(--daw-accent)] cursor-pointer"
                />
              </div>
              <select
                value={perfConfig.ostinatoPattern}
                onChange={(e) =>
                  setPerfConfig((p) => ({
                    ...p,
                    ostinatoPattern: e.target.value as OstinatoPatternStyle,
                    layers: { ...p.layers, ostinato: true },
                  }))
                }
                className="bg-[#0e1311] border border-white/[0.1] rounded px-1 py-0.5 text-[var(--daw-text)] cursor-pointer"
              >
                <option value="fifth_pulse">5th Pulse</option>
                <option value="bell_16th">Bell 16th</option>
                <option value="pedal_shimmer">Shimmer</option>
              </select>
            </label>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* TAB 3: EDITABLE 4-STEP PROGRESSION PLAYER + PRESETS                 */}
      {/* =================================================================== */}
      {subTab === 'progressions' && (
        <div className="space-y-2.5">
          {/* Interactive 4-Step Progression Builder */}
          <div className="rounded-[5px] bg-[var(--daw-well-bg)] border border-[var(--daw-control-border)] p-2 space-y-2">
            <div className="flex items-center justify-between text-[8.5px]">
              <span className="font-bold uppercase tracking-wider text-[var(--daw-text-subtle)]">
                Step Sequencer (Click Slot to Play / Edit)
              </span>
              <div className="flex items-center gap-1">
                {([4, 8] as const).map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => setProgBars(b)}
                    className={`px-1.5 py-0.5 rounded text-[8.5px] cursor-pointer ${
                      progBars === b
                        ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] font-bold'
                        : 'text-[var(--daw-text-subtle)] hover:text-white'
                    }`}
                  >
                    {b}B
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-4 gap-1">
              {customSteps.map((step, idx) => {
                const padMatch = diatonicPads[step.degree % 7];
                const isSelected = selectedStepIdx === idx;
                const isPlayingNow = playingStepIdx === idx;
                return (
                  <button
                    key={`step_${idx}`}
                    type="button"
                    data-testid={`progression-step-slot-${idx}`}
                    onClick={() => {
                      setSelectedStepIdx(idx);
                      auditionChordPad(
                        {
                          id: `step_aud_${idx}`,
                          degree: step.degree,
                          roman: padMatch?.roman || 'I',
                          label: padMatch?.label || 'Chord',
                          quality: step.quality,
                          chromaticOffset: step.chromaticOffset || 0,
                          role: 'Color',
                          pitches: [],
                        },
                        2
                      );
                    }}
                    className={`p-1.5 rounded-[4px] border text-left transition-all cursor-pointer ${
                      isPlayingNow
                        ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] border-[var(--daw-accent)] font-bold'
                        : isSelected
                        ? 'bg-[var(--daw-accent-soft)] border-[var(--daw-accent-ring)] text-[var(--daw-text)]'
                        : 'bg-white/[0.04] border-white/[0.08] text-[var(--daw-text-muted)] hover:text-white'
                    }`}
                  >
                    <div className="text-[7.5px] opacity-75">Bar {idx + 1}</div>
                    <div className="text-[9.5px] font-bold truncate">
                      {padMatch?.roman || `Deg ${step.degree + 1}`}
                    </div>
                    <div className="text-[7.5px] opacity-80 truncate">{step.quality}</div>
                  </button>
                );
              })}
            </div>

            {/* Inline Editor for Selected Step */}
            {customSteps[selectedStepIdx] && (
              <div className="grid grid-cols-2 gap-1.5 text-[8.5px] pt-1 border-t border-white/[0.06]">
                <select
                  aria-label="Step Scale Degree"
                  value={customSteps[selectedStepIdx].degree}
                  onChange={(e) =>
                    updateStepAt(selectedStepIdx, { degree: Number(e.target.value) })
                  }
                  className="bg-[#0e1311] border border-white/[0.1] rounded px-1.5 py-1 text-[var(--daw-text)] cursor-pointer"
                >
                  {diatonicPads.slice(0, 7).map((p) => (
                    <option key={p.id} value={p.degree}>
                      Degree {p.roman} ({p.label})
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Step Chord Quality"
                  value={customSteps[selectedStepIdx].quality}
                  onChange={(e) =>
                    updateStepAt(selectedStepIdx, {
                      quality: e.target.value as ChordStampQuality,
                    })
                  }
                  className="bg-[#0e1311] border border-white/[0.1] rounded px-1.5 py-1 text-[var(--daw-text)] cursor-pointer"
                >
                  {CHORD_STAMP_VOICINGS.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex items-center gap-1.5 pt-1">
              <button
                type="button"
                data-testid="chords-insert-replace-btn"
                onClick={() => handleInsertProgression(false)}
                className="flex-1 py-1 rounded bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] font-bold text-[9px] hover:brightness-110 cursor-pointer"
                title="Write active Note Sets (Chords/Arp/Bass/Melody/Pulse) starting at Beat 1"
              >
                Write {progBars} Bars to Roll
              </button>
              <button
                type="button"
                data-testid="chords-insert-append-btn"
                onClick={() => handleInsertProgression(true)}
                className="px-2.5 py-1 rounded bg-white/[0.08] hover:bg-white/[0.14] text-[var(--daw-text)] font-semibold text-[9px] cursor-pointer"
                title="Append active Note Sets after existing clip notes"
              >
                + Append
              </button>
            </div>
          </div>

          {/* Curated Progression Presets List */}
          <div className="space-y-1 max-h-40 overflow-y-auto pr-0.5">
            {CHORD_PROGRESSION_PRESETS.map((preset) => {
              const isCur = activePresetId === preset.id;
              return (
                <div
                  key={preset.id}
                  className={`flex items-center justify-between gap-1.5 px-2 py-1 rounded border transition-colors ${
                    isCur
                      ? 'bg-[var(--daw-accent-soft)] border-[var(--daw-accent-ring)]'
                      : 'bg-white/[0.03] hover:bg-white/[0.07] border-white/[0.06]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleLoadPreset(preset, true)}
                    className="flex-1 min-w-0 text-left cursor-pointer"
                    title={`Load & Play ${preset.name} (${preset.numerals})`}
                  >
                    <div className="text-[9.5px] text-[var(--daw-text)] font-semibold truncate flex items-center gap-1">
                      <Play className="w-2.5 h-2.5 text-[var(--daw-accent)] shrink-0" />
                      <span className="truncate">{preset.name}</span>
                    </div>
                    <div className="text-[8px] text-[var(--daw-text-subtle)] truncate">
                      {preset.numerals} · {preset.mood}
                    </div>
                  </button>
                  <button
                    type="button"
                    data-testid={`insert-progression-${preset.id}`}
                    onClick={() => {
                      const barOne = buildNoteSetPerformanceNotes({
                        steps: preset.steps,
                        startBeat: 0,
                        rootSemitone,
                        scaleId,
                        octaveMidi: 54,
                        velocity: defaultVelocity,
                        bpm,
                        config: syncedConfig,
                      });
                      const barTwo =
                        progBars === 8
                          ? buildNoteSetPerformanceNotes({
                              steps: preset.steps,
                              startBeat: 16,
                              rootSemitone,
                              scaleId,
                              octaveMidi: 54,
                              velocity: defaultVelocity,
                              bpm,
                              config: { ...syncedConfig, seed: (syncedConfig.seed ?? 1) + 17 },
                            }).map((n, i) => ({ ...n, id: `${n.id}_b2_${i}` }))
                          : [];
                      setActivePresetId(preset.id);
                      setCustomSteps(preset.steps.map((s) => ({ ...s })));
                      onInsertNotes([...barOne, ...barTwo], {
                        replaceBars: progBars,
                        label: `${preset.name} (${progBars}B)`,
                      });
                    }}
                    className="px-2 py-0.5 rounded bg-[var(--daw-accent-soft)] hover:bg-[var(--daw-accent)] text-[var(--daw-accent)] hover:text-[var(--daw-accent-ink)] font-bold text-[8.5px] shrink-0 cursor-pointer"
                  >
                    Insert
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
