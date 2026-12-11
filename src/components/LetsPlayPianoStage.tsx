import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Keyboard,
  Minus,
  Music,
  Plus,
} from 'lucide-react';
import { Track } from '../types/daw';
import { AudioEngine } from '../audio/AudioEngine';
import { RotaryKnob } from './RotaryKnob';
import { MusicalScaleId } from '../utils/pianoRollFreehandSketch';
import {
  ChordStampQuality,
  buildChordStampPitches,
  identifyChordFromPitches,
} from '../utils/pianoRollChordsAndTools';

const audioEngine = AudioEngine.getInstance();
import {
  PIANO_KEYS_SET_1,
  PianoKeySkinId,
  PianoKeyboardLayout,
  buildPianoKeyboardLayout,
  buildTrackPresetForPianoSkin,
  collectTimelineActiveNotes,
  computeKeyboardMidiRange,
  formatMidiNoteName,
  hitTestPianoKey,
  mapQwertyEventToMidiPitch,
  resolvePianoKeySkinForTrack,
  scaleVelocityBySensitivity,
} from '../utils/pianoKeysStage';
import { computeKeyClickVelocity } from '../audio/pianoKeysVoicing';
import {
  ActiveStageNoteVisual,
  InstrumentLayoutMetrics,
  renderDynamicKeyboardAndShimmer,
  renderStaticInstrumentBodyToCanvas,
} from '../utils/pianoTopDownRenderer';

type StageNoteSetMode = 'off' | 'triad' | '7th' | '9th' | 'neosoul' | 'strum' | 'arp' | 'ch_bass';

const STAGE_NOTE_SET_OPTIONS: Array<{ id: StageNoteSetMode; label: string }> = [
  { id: 'off', label: '1-Note' },
  { id: 'triad', label: 'Triad' },
  { id: '7th', label: '7th' },
  { id: '9th', label: '9th' },
  { id: 'neosoul', label: 'Neo' },
  { id: 'strum', label: 'Strum' },
  { id: 'arp', label: 'Arp' },
  { id: 'ch_bass', label: 'Ch+Bass' },
];

interface LetsPlayPianoStageProps {
  track: Track;
  isPlaying?: boolean;
  isRecording?: boolean;
  keyRoot?: number;
  scaleId?: MusicalScaleId;
  onUpdateTrack: (trackId: string, updates: Partial<Track>) => void;
  onLiveRecordNote?: (pitch: number, durationBeats?: number) => void;
  onOpenPianoRoll?: () => void;
}

export const LetsPlayPianoStage: React.FC<LetsPlayPianoStageProps> = ({
  track,
  isPlaying = false,
  isRecording = false,
  keyRoot = 0,
  scaleId = 'minor',
  onUpdateTrack,
  onLiveRecordNote,
  onOpenPianoRoll,
}) => {
  const skinId = useMemo<PianoKeySkinId>(() => resolvePianoKeySkinForTrack(track), [track]);
  const activePreset = useMemo(
    () => PIANO_KEYS_SET_1.find((p) => p.skinId === skinId) || PIANO_KEYS_SET_1[0],
    [skinId]
  );

  const [octaveShift, setOctaveShift] = useState<number>(0);
  const [velocitySensitivity, setVelocitySensitivity] = useState<number>(78);
  const [sustainToggle, setSustainToggle] = useState<boolean>(false);
  const [spaceSustainHeld, setSpaceSustainHeld] = useState<boolean>(false);
  const [qwertyEnabled, setQwertyEnabled] = useState<boolean>(true);
  const [noteSetMode, setNoteSetMode] = useState<StageNoteSetMode>('off');
  const [lastTriggeredLabel, setLastTriggeredLabel] = useState<string>('');

  const sustainEngaged = sustainToggle || spaceSustainHeld;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const staticBgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageSizeRef = useRef<{ width: number; height: number; dpr: number }>({
    width: 960,
    height: 280,
    dpr: 1,
  });
  const metricsRef = useRef<InstrumentLayoutMetrics | null>(null);
  const layoutRef = useRef<PianoKeyboardLayout | null>(null);

  // Live active voice tracking refs (avoid 60fps React re-renders!)
  const userPressedRef = useRef<Map<number, { velocity: number; code?: string }>>(new Map());
  const rootHeldRef = useRef<Set<number>>(new Set());
  const triggeredGroupRef = useRef<
    Map<number, { pitches: Set<number>; timers: number[]; intervals: number[] }>
  >(new Map());
  const sustainedNotesRef = useRef<Map<number, number>>(new Map());
  const pointerActivePitchRef = useRef<number | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const accentHexRef = useRef<string>('#57d99f');

  const trackRef = useRef(track);
  trackRef.current = track;
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const sustainEngagedRef = useRef(sustainEngaged);
  sustainEngagedRef.current = sustainEngaged;
  const velocitySensRef = useRef(velocitySensitivity);
  velocitySensRef.current = velocitySensitivity;
  const isRecordingRef = useRef(isRecording);
  isRecordingRef.current = isRecording;
  const onLiveRecordNoteRef = useRef(onLiveRecordNote);
  onLiveRecordNoteRef.current = onLiveRecordNote;
  const noteSetModeRef = useRef<StageNoteSetMode>(noteSetMode);
  noteSetModeRef.current = noteSetMode;
  const keyRootRef = useRef<number>(keyRoot);
  keyRootRef.current = keyRoot;
  const scaleIdRef = useRef<MusicalScaleId>(scaleId);
  scaleIdRef.current = scaleId;

  const midiRange = useMemo(() => computeKeyboardMidiRange(octaveShift), [octaveShift]);

  const selectInstrumentSkin = useCallback(
    (nextSkinId: PianoKeySkinId) => {
      const next = buildTrackPresetForPianoSkin(nextSkinId);
      onUpdateTrack(track.id, {
        instrumentType: next.instrumentType,
        keyInstrumentId: next.keyInstrumentId,
        instrumentSettings: next.instrumentSettings,
        soundfontInstrumentId: next.soundfontInstrumentId,
        gmBank: next.gmBank,
        gmProgram: next.gmProgram,
        waveform: next.waveform,
        attack: next.attack,
        release: next.release,
        fx: {
          ...track.fx,
          filterCutoff: next.filterCutoff,
          reverbMix: PIANO_KEYS_SET_1.find((p) => p.skinId === nextSkinId)?.defaultReverb ?? track.fx.reverbMix,
        },
      });
    },
    [onUpdateTrack, track.id, track.fx]
  );

  const cycleInstrumentSkin = useCallback(
    (dir: -1 | 1) => {
      const idx = PIANO_KEYS_SET_1.findIndex((p) => p.skinId === skinId);
      const nextIdx = (idx + dir + PIANO_KEYS_SET_1.length) % PIANO_KEYS_SET_1.length;
      selectInstrumentSkin(PIANO_KEYS_SET_1[nextIdx].skinId);
    },
    [selectInstrumentSkin, skinId]
  );

  const resolveNoteSetPitches = useCallback((rootMidi: number, mode: StageNoteSetMode): number[] => {
    if (mode === 'off') return [rootMidi];
    const qualityMap: Record<Exclude<StageNoteSetMode, 'off'>, ChordStampQuality> = {
      triad: 'triad',
      '7th': '7th',
      '9th': '9th',
      neosoul: 'neosoul',
      strum: '9th',
      arp: '7th',
      ch_bass: '7th',
    };
    const pitches = buildChordStampPitches({
      rootPitch: rootMidi,
      quality: qualityMap[mode],
      rootSemitone: keyRootRef.current,
      scaleId: scaleIdRef.current,
      scaleLockEnabled: true,
      inversion: mode === 'neosoul' ? 'open' : 'root',
    });
    if (mode === 'ch_bass' && pitches.length > 0) {
      const subBass = Math.max(24, pitches[0] - 12);
      if (!pitches.includes(subBass)) pitches.unshift(subBass);
    }
    return pitches.length > 0 ? pitches : [rootMidi];
  }, []);

  const triggerUserNoteOn = useCallback(
    (midi: number, rawVelocity: number, qwertyCode?: string) => {
      const t = trackRef.current;
      const vel = scaleVelocityBySensitivity(rawVelocity, velocitySensRef.current);
      const mode = noteSetModeRef.current;
      const pitches = resolveNoteSetPitches(midi, mode);
      rootHeldRef.current.add(midi);

      const group = {
        pitches: new Set<number>(),
        timers: [] as number[],
        intervals: [] as number[],
      };
      triggeredGroupRef.current.set(midi, group);

      if (pitches.length > 1) {
        const detected = identifyChordFromPitches(pitches);
        setLastTriggeredLabel(detected ? detected.label : formatMidiNoteName(midi));
      } else {
        setLastTriggeredLabel(formatMidiNoteName(midi));
      }

      if (mode === 'arp' && pitches.length > 1) {
        const arpSeq = [...pitches, Math.min(96, pitches[0] + 12), ...[...pitches].reverse().slice(1)];
        let step = 0;
        let lastArpPitch: number | null = null;
        const fireArpStep = () => {
          const curTrack = trackRef.current;
          if (!triggeredGroupRef.current.has(midi)) return;
          if (lastArpPitch !== null) {
            userPressedRef.current.delete(lastArpPitch);
            audioEngine.noteOff(lastArpPitch, curTrack.id, 0, 0.12);
          }
          const p = arpSeq[step % arpSeq.length];
          step++;
          sustainedNotesRef.current.delete(p);
          userPressedRef.current.set(p, { velocity: vel, code: qwertyCode });
          group.pitches.add(p);
          audioEngine.noteOn(p, vel, curTrack);
          if (isRecordingRef.current && onLiveRecordNoteRef.current) {
            onLiveRecordNoteRef.current(p, 0.25);
          }
          lastArpPitch = p;
        };
        fireArpStep();
        const ivId = window.setInterval(fireArpStep, 128);
        group.intervals.push(ivId);
        return;
      }

      const strumDelayMs = mode === 'strum' ? 30 : mode === 'neosoul' ? 16 : 0;
      pitches.forEach((p, idx) => {
        const fire = () => {
          if (!triggeredGroupRef.current.has(midi) && strumDelayMs > 0) return;
          const curTrack = trackRef.current;
          const v =
            mode === 'ch_bass' && idx === 0
              ? Math.min(127, Math.round(vel * 1.06))
              : mode === 'strum'
                ? Math.max(40, Math.round(vel * (1 - idx * 0.04)))
                : vel;
          sustainedNotesRef.current.delete(p);
          userPressedRef.current.set(p, { velocity: v, code: idx === 0 ? qwertyCode : undefined });
          group.pitches.add(p);
          audioEngine.noteOn(p, v, curTrack);
          if (isRecordingRef.current && onLiveRecordNoteRef.current) {
            onLiveRecordNoteRef.current(p, 0.5);
          }
        };
        if (strumDelayMs === 0 || idx === 0) {
          fire();
        } else {
          const tid = window.setTimeout(fire, idx * strumDelayMs);
          group.timers.push(tid);
        }
      });
    },
    [resolveNoteSetPitches]
  );

  const triggerUserNoteOff = useCallback((midi: number) => {
    const t = trackRef.current;
    rootHeldRef.current.delete(midi);
    const group = triggeredGroupRef.current.get(midi);
    if (group) {
      group.timers.forEach((tid) => window.clearTimeout(tid));
      group.intervals.forEach((ivId) => window.clearInterval(ivId));
      triggeredGroupRef.current.delete(midi);
      group.pitches.forEach((p) => {
        const prev = userPressedRef.current.get(p);
        userPressedRef.current.delete(p);
        if (sustainEngagedRef.current && prev) {
          sustainedNotesRef.current.set(p, prev.velocity);
        }
        audioEngine.noteOff(p, t.id, 0, Math.max(0.18, t.release || 0.35));
      });
      return;
    }

    const prev = userPressedRef.current.get(midi);
    userPressedRef.current.delete(midi);
    if (sustainEngagedRef.current && prev) {
      sustainedNotesRef.current.set(midi, prev.velocity);
    }
    audioEngine.noteOff(midi, t.id, 0, Math.max(0.18, t.release || 0.35));
  }, []);

  // Sync sustain pedal state directly into AudioEngine & clear held visual map when released
  useEffect(() => {
    audioEngine.setSustainPedal(track.id, sustainEngaged, Math.max(0.22, track.release || 0.38));
    if (!sustainEngaged) {
      sustainedNotesRef.current.clear();
    }
    return () => {
      audioEngine.setSustainPedal(track.id, false);
    };
  }, [sustainEngaged, track.id, track.release]);

  // Spacebar Hold for Sustain Pedal + QWERTY-to-MIDI musical typing
  useEffect(() => {
    const isEditableElement = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isEditableElement(e.target)) return;

      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) {
          setSpaceSustainHeld(true);
        }
        return;
      }

      if (!qwertyEnabled || e.repeat) return;
      const mapped = mapQwertyEventToMidiPitch(e.code, e.key, octaveShift);
      if (!mapped) return;
      e.preventDefault();
      if (!rootHeldRef.current.has(mapped.midi)) {
        triggerUserNoteOn(mapped.midi, 108, e.code);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        if (!isEditableElement(e.target)) {
          e.preventDefault();
        }
        setSpaceSustainHeld(false);
        return;
      }

      if (!qwertyEnabled) return;
      const mapped = mapQwertyEventToMidiPitch(e.code, e.key, octaveShift);
      if (!mapped) return;
      if (rootHeldRef.current.has(mapped.midi)) {
        triggerUserNoteOff(mapped.midi);
      }
    };

    const handleWindowBlur = () => {
      setSpaceSustainHeld(false);
      const heldRoots = Array.from(rootHeldRef.current);
      for (const midi of heldRoots) {
        triggerUserNoteOff(midi);
      }
      const activePitches = Array.from(userPressedRef.current.keys());
      for (const midi of activePitches) {
        triggerUserNoteOff(midi);
      }
      pointerActivePitchRef.current = null;
    };

    window.addEventListener('keydown', handleKeyDown, { capture: true });
    window.addEventListener('keyup', handleKeyUp, { capture: true });
    window.addEventListener('blur', handleWindowBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
      window.removeEventListener('keyup', handleKeyUp, { capture: true });
      window.removeEventListener('blur', handleWindowBlur);
    };
  }, [qwertyEnabled, octaveShift, triggerUserNoteOn, triggerUserNoteOff]);

  useEffect(() => {
    return () => {
      const heldRoots = Array.from(rootHeldRef.current);
      for (const midi of heldRoots) {
        triggerUserNoteOff(midi);
      }
    };
  }, [triggerUserNoteOff]);

  // Static Background Cache & ResizeObserver
  const rebuildStaticCache = useCallback(() => {
    const container = containerRef.current;
    const visCanvas = canvasRef.current;
    if (!container || !visCanvas) return;

    const rect = container.getBoundingClientRect();
    const width = Math.max(320, Math.floor(rect.width));
    const height = Math.max(170, Math.floor(rect.height));
    const dpr = Math.max(1, Math.min(2.5, window.devicePixelRatio || 1));

    stageSizeRef.current = { width, height, dpr };
    visCanvas.width = Math.round(width * dpr);
    visCanvas.height = Math.round(height * dpr);

    if (!staticBgCanvasRef.current && typeof document !== 'undefined') {
      staticBgCanvasRef.current = document.createElement('canvas');
    }
    const bgCanvas = staticBgCanvasRef.current;
    if (!bgCanvas) return;

    const metrics = renderStaticInstrumentBodyToCanvas(bgCanvas, skinId, width, height, dpr);
    metricsRef.current = metrics;
    layoutRef.current = buildPianoKeyboardLayout(
      midiRange.startMidi,
      midiRange.endMidi,
      metrics.keyboardX,
      metrics.keyboardY,
      metrics.keyboardW,
      metrics.keyboardH,
      midiRange.qwertyBaseMidi
    );

    const cssAccent = getComputedStyle(document.documentElement)
      .getPropertyValue('--daw-accent')
      .trim();
    if (/^#[0-9a-fA-F]{6}$/.test(cssAccent)) {
      accentHexRef.current = cssAccent;
    } else {
      accentHexRef.current = '#57d99f';
    }
  }, [skinId, midiRange]);

  useEffect(() => {
    rebuildStaticCache();
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver(() => {
      rebuildStaticCache();
    });
    obs.observe(container);
    return () => obs.disconnect();
  }, [rebuildStaticCache]);

  // 60 FPS Overlay Render Loop (only draws active keys & subtle string/tine shimmer over cached background!)
  useEffect(() => {
    let rafId: number;
    const renderLoop = (nowMs: number) => {
      const visCanvas = canvasRef.current;
      const bgCanvas = staticBgCanvasRef.current;
      const metrics = metricsRef.current;
      const layout = layoutRef.current;
      const { width, height, dpr } = stageSizeRef.current;

      if (visCanvas && bgCanvas && metrics && layout) {
        const ctx = visCanvas.getContext('2d');
        if (ctx) {
          const activeMap = new Map<number, ActiveStageNoteVisual>();

          // 1. Timeline playback active notes synced with AudioEngine exact beat
          if (isPlayingRef.current) {
            const beat = audioEngine.getExactContinuousBeat();
            const tNotes = collectTimelineActiveNotes(
              trackRef.current.notes,
              beat,
              trackRef.current.fx?.pitchSemitones ?? 0
            );
            tNotes.forEach((nInfo, pitch) => {
              activeMap.set(pitch, { velocity: nInfo.velocity, source: 'timeline' });
            });
          }

          // 1b. Merge AudioEngine real-time active voice pool (Web MIDI input, CC 64 sustained voices, voice-stealing aware)
          const engineActive = audioEngine.getActiveNotesForTrack(trackRef.current.id);
          engineActive.forEach((snap, pitch) => {
            const existing = activeMap.get(pitch);
            if (!existing || (!snap.sustained && existing.sustained)) {
              activeMap.set(pitch, {
                velocity: snap.velocity,
                source: snap.source === 'timeline' ? 'timeline' : 'user',
                sustained: snap.sustained,
              });
            }
          });

          // 2. Sustained tail notes (if pedal engaged via UI/Spacebar or external MIDI CC 64)
          const pedalEngaged =
            sustainEngagedRef.current || audioEngine.isSustainPedalHeld(trackRef.current.id);
          if (pedalEngaged) {
            sustainedNotesRef.current.forEach((vel, pitch) => {
              if (!activeMap.has(pitch)) {
                activeMap.set(pitch, { velocity: vel, source: 'user', sustained: true });
              }
            });
          }

          // 3. Direct user pressed keys (Pointer glissando + QWERTY typing)
          userPressedRef.current.forEach((info, pitch) => {
            activeMap.set(pitch, { velocity: info.velocity, source: 'user' });
          });

          ctx.save();
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          renderDynamicKeyboardAndShimmer(
            ctx,
            bgCanvas,
            skinId,
            width,
            height,
            metrics,
            layout,
            activeMap,
            pedalEngaged,
            accentHexRef.current,
            qwertyEnabled,
            nowMs
          );
          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(renderLoop);
    };

    rafId = requestAnimationFrame(renderLoop);
    return () => cancelAnimationFrame(rafId);
  }, [skinId, qwertyEnabled]);

  // Pointer click + smooth drag glissando handlers
  const resolvePointerHit = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    const layout = layoutRef.current;
    if (!canvas || !layout) return null;
    const rect = canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const hit = hitTestPianoKey(layout, px, py);
    if (!hit) return null;
    const relY = Math.max(0.05, Math.min(1, (py - hit.y) / Math.max(1, hit.height)));
    const rawVelocity = computeKeyClickVelocity(relY, 100);
    return { midi: hit.midi, rawVelocity };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    activePointerIdRef.current = e.pointerId;
    const hit = resolvePointerHit(e.clientX, e.clientY);
    if (hit) {
      pointerActivePitchRef.current = hit.midi;
      triggerUserNoteOn(hit.midi, hit.rawVelocity);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current !== e.pointerId) return;
    const hit = resolvePointerHit(e.clientX, e.clientY);
    const prevPitch = pointerActivePitchRef.current;
    if (hit) {
      if (prevPitch !== hit.midi) {
        if (prevPitch !== null) {
          triggerUserNoteOff(prevPitch);
        }
        pointerActivePitchRef.current = hit.midi;
        triggerUserNoteOn(hit.midi, hit.rawVelocity);
      }
    } else if (prevPitch !== null) {
      triggerUserNoteOff(prevPitch);
      pointerActivePitchRef.current = null;
    }
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerIdRef.current === e.pointerId) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      activePointerIdRef.current = null;
    }
    if (pointerActivePitchRef.current !== null) {
      triggerUserNoteOff(pointerActivePitchRef.current);
      pointerActivePitchRef.current = null;
    }
  };

  return (
    <div
      data-testid="lets-play-stage"
      data-lets-play-active="true"
      data-active-skin={skinId}
      className="flex-1 flex flex-col bg-[#0b0e0d] overflow-hidden select-none min-h-0"
    >
      {/* Compact Top Control Strip (~36px tall) */}
      <div className="h-9 px-3 bg-[#121715]/95 border-b border-white/[0.08] flex items-center justify-between gap-2 shrink-0 overflow-x-auto no-scrollbar">
        {/* Left: 7-Instrument Switcher & GM Badge */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => cycleInstrumentSkin(-1)}
            aria-label="Previous Keys Instrument"
            className="p-1 rounded bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-[#9eb2a7] hover:text-white cursor-pointer"
            title="Previous Pianos & Keys Instrument"
          >
            <ChevronLeft className="w-3 h-3" />
          </button>

          <select
            data-testid="lets-play-instrument-select"
            aria-label="Pianos and Keys Instrument"
            value={skinId}
            onChange={(e) => selectInstrumentSkin(e.target.value as PianoKeySkinId)}
            className="h-6 px-2 rounded bg-[#0c100e] border border-white/[0.12] text-[10.5px] font-semibold text-[#e6efe9] font-mono outline-none hover:border-[#57d99f]/60 cursor-pointer"
          >
            {PIANO_KEYS_SET_1.map((preset) => (
              <option key={preset.skinId} value={preset.skinId} className="bg-[#121715] text-[#e6efe9]">
                {preset.name} ({preset.gmLabel})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => cycleInstrumentSkin(1)}
            aria-label="Next Keys Instrument"
            className="p-1 rounded bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-[#9eb2a7] hover:text-white cursor-pointer"
            title="Next Pianos & Keys Instrument"
          >
            <ChevronRight className="w-3 h-3" />
          </button>

          <span className="px-1.5 py-0.5 rounded bg-white/[0.04] border border-white/[0.08] text-[9px] font-mono text-[#88bba3]">
            {activePreset.gmLabel}
          </span>
        </div>

        {/* Center: Performance Strip (Octave, Velocity, Sustain, Macros, QWERTY) */}
        <div className="flex items-center gap-2.5 shrink-0 text-[9.5px] font-mono">
          {/* Octave Shift -2 to +2 */}
          <div className="flex items-center gap-1 bg-white/[0.03] px-1.5 py-0.5 rounded border border-white/[0.08]">
            <span className="text-[#788a81] uppercase text-[8.5px]">Oct</span>
            <button
              type="button"
              data-testid="lets-play-octave-down"
              aria-label="Octave Down"
              disabled={octaveShift <= -2}
              onClick={() => setOctaveShift((o) => Math.max(-2, o - 1))}
              className="p-0.5 rounded hover:bg-white/[0.1] text-[#b4c4bc] disabled:opacity-35 cursor-pointer"
            >
              <Minus className="w-2.5 h-2.5" />
            </button>
            <span data-testid="lets-play-octave-readout" className="w-11 text-center font-bold text-[#e2ece7]">
              {octaveShift > 0 ? `+${octaveShift}` : octaveShift} ({formatMidiNoteName(midiRange.qwertyBaseMidi)})
            </span>
            <button
              type="button"
              data-testid="lets-play-octave-up"
              aria-label="Octave Up"
              disabled={octaveShift >= 2}
              onClick={() => setOctaveShift((o) => Math.min(2, o + 1))}
              className="p-0.5 rounded hover:bg-white/[0.1] text-[#b4c4bc] disabled:opacity-35 cursor-pointer"
            >
              <Plus className="w-2.5 h-2.5" />
            </button>
          </div>

          {/* Velocity Sensitivity Slider */}
          <label className="flex items-center gap-1.5 bg-white/[0.03] px-2 py-0.5 rounded border border-white/[0.08]">
            <span className="text-[#788a81] text-[8.5px] uppercase">Vel</span>
            <input
              type="range"
              aria-label="Velocity Sensitivity"
              min={0}
              max={100}
              value={velocitySensitivity}
              onChange={(e) => setVelocitySensitivity(Number(e.target.value))}
              className="w-14 accent-[#57d99f] cursor-pointer h-1"
            />
            <span className="text-[#cde0d6] w-7 text-right font-semibold">{velocitySensitivity}%</span>
          </label>

          {/* Sustain Pedal Toggle + Spacebar Hold Indicator */}
          <button
            type="button"
            data-testid="lets-play-sustain-btn"
            aria-pressed={sustainEngaged}
            onClick={() => setSustainToggle((v) => !v)}
            className={`px-2 py-0.5 rounded border font-semibold transition-colors cursor-pointer flex items-center gap-1 ${
              sustainEngaged
                ? 'bg-[#57d99f] border-[#57d99f] text-stone-950 font-bold'
                : 'bg-white/[0.03] border-white/[0.08] text-[#9eb2a7] hover:text-white'
            }`}
            title="Toggle Sustain Pedal (or Hold Spacebar while playing)"
          >
            <span>Sustain</span>
            <span className="text-[8px] opacity-75">[Space]</span>
          </button>

          {/* Compact Macro Knobs: Reverb & Brightness */}
          <div className="flex items-center gap-2 bg-white/[0.03] px-2 py-0.5 rounded border border-white/[0.08]">
            <div className="flex items-center gap-1">
              <RotaryKnob
                label="Reverb"
                value={track.fx?.reverbMix ?? activePreset.defaultReverb}
                min={0}
                max={1}
                step={0.01}
                defaultValue={activePreset.defaultReverb}
                size={22}
                color="#57d99f"
                hideUnderText
                formatValue={(v) => `${Math.round(v * 100)}%`}
                onChange={(v) =>
                  onUpdateTrack(track.id, {
                    fx: { ...track.fx, reverbMix: v },
                  })
                }
              />
              <span className="text-[8.5px] text-[#9eb2a7]">Rev</span>
            </div>

            <div className="w-[1px] h-3.5 bg-white/[0.08]" />

            <div className="flex items-center gap-1">
              <RotaryKnob
                label="Brightness"
                value={track.fx?.filterCutoff ?? activePreset.filterCutoff}
                min={700}
                max={18000}
                step={50}
                defaultValue={activePreset.filterCutoff}
                size={22}
                color="#7dd3fc"
                hideUnderText
                formatValue={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}`)}
                onChange={(v) =>
                  onUpdateTrack(track.id, {
                    fx: { ...track.fx, filterCutoff: v },
                  })
                }
              />
              <span className="text-[8.5px] text-[#9eb2a7]">Bright</span>
            </div>
          </div>

          {/* Chord / Note-Set Smart Trigger (VST Mode) */}
          <label
            className={`flex items-center gap-1 px-1.5 py-0.5 rounded border transition-colors ${
              noteSetMode !== 'off'
                ? 'bg-[#284a40] border-[#57d99f]/55 text-[#d7f5e6]'
                : 'bg-white/[0.03] border-white/[0.08] text-[#9eb2a7]'
            }`}
            title="Play single keys as scale-locked Chords, Strums, Arps, or Chord + Sub-Bass"
          >
            <span className="text-[8.5px] uppercase text-[#788a81]">Set</span>
            <select
              data-testid="lets-play-noteset-select"
              aria-label="Chord and Note-Set Trigger Mode"
              value={noteSetMode}
              onChange={(e) => setNoteSetMode(e.target.value as StageNoteSetMode)}
              className="bg-transparent text-[9.5px] font-bold outline-none cursor-pointer"
            >
              {STAGE_NOTE_SET_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id} className="bg-[#121715] text-[#e6efe9]">
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          {/* QWERTY-to-MIDI Typing Toggle */}
          <button
            type="button"
            data-testid="lets-play-qwerty-btn"
            aria-pressed={qwertyEnabled}
            onClick={() => setQwertyEnabled((v) => !v)}
            className={`px-2 py-0.5 rounded border font-semibold transition-colors cursor-pointer flex items-center gap-1 ${
              qwertyEnabled
                ? 'bg-[#284a40] border-[#57d99f]/55 text-[#d7f5e6]'
                : 'bg-white/[0.03] border-white/[0.08] text-[#83958b] hover:text-white'
            }`}
            title="Toggle Computer Keyboard (A W S E D F T G Y H U J K ...) to MIDI"
          >
            <Keyboard className="w-3 h-3" />
            <span>QWERTY</span>
          </button>
        </div>

        {/* Right: Active Note Monitor & Quick Piano Roll Switch */}
        <div className="flex items-center gap-2 shrink-0 text-[9px] font-mono">
          {lastTriggeredLabel && (
            <span className="px-1.5 py-0.5 rounded bg-white/[0.04] border border-white/[0.08] text-[#88bba3] font-bold">
              {lastTriggeredLabel}
            </span>
          )}
          {onOpenPianoRoll && (
            <button
              type="button"
              onClick={onOpenPianoRoll}
              className="px-2 py-0.5 rounded bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-[#a6bbb0] hover:text-white flex items-center gap-1 cursor-pointer"
              title="Switch back to Piano Roll Grid"
            >
              <Music className="w-3 h-3" />
              <span>Edit Roll</span>
            </button>
          )}
        </div>
      </div>

      {/* Overhead Full-Width Top-Down Instrument Canvas Stage */}
      <div ref={containerRef} className="flex-1 relative min-h-0 w-full overflow-hidden">
        <canvas
          ref={canvasRef}
          data-testid="lets-play-canvas"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          className="w-full h-full block cursor-pointer touch-none"
        />
      </div>
    </div>
  );
};
