import React, { useRef, useState, useEffect } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Trash2,
  Layers,
  Music,
  Sparkles,
  Disc,
  Download,
  Plus,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import { DrumPad, MidiNote, Track } from '../types/daw';
import { AudioEngine } from '../audio/AudioEngine';
import { DrumRackDeck } from './DrumRackDeck';
import { SimplerDeck } from './SimplerDeck';
import { exportTrackToMidiFile } from '../utils/midiExport';

interface PianoRollDeckProps {
  selectedTrack?: Track;
  drumPads: DrumPad[];
  onUpdateDrumPads: (pads: DrumPad[]) => void;
  onAddNote: (note: MidiNote) => void;
  onDeleteNote: (noteId: string) => void;
  onClearNotes: () => void;
  onUpdateTrack?: (trackId: string, updates: Partial<Track>) => void;
  isRecording?: boolean;
  onLiveRecordNote?: (pitch: number, durationBeats?: number) => void;
  onSwitchKit?: (kitName: '808' | '909' | 'acoustic' | 'lofi' | string, customPads?: DrumPad[]) => void;
  currentBeat?: number;
  isPlaying?: boolean;
  bpm?: number;
  openSignal?: { trackId: string; openTab?: 'piano'; seq: number };
}

export const PianoRollDeck: React.FC<PianoRollDeckProps> = ({
  selectedTrack,
  drumPads,
  onUpdateDrumPads,
  onAddNote,
  onDeleteNote,
  onClearNotes,
  onUpdateTrack,
  isRecording = false,
  onLiveRecordNote,
  onSwitchKit,
  currentBeat = 0,
  isPlaying = false,
  bpm = 120,
  openSignal,
}) => {
  const [isMinimized, setIsMinimized] = useState<boolean>(false);
  const [isFullScreen, setIsFullScreen] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<'piano' | 'simpler' | 'drumrack' | 'drumlanes'>('piano');
  const [customDeckHeight, setCustomDeckHeight] = useState<number>(300);
  const [isDraggingDeckHeight, setIsDraggingDeckHeight] = useState<boolean>(false);
  const [dragStartY, setDragStartY] = useState<number>(0);
  const [startDeckHeight, setStartDeckHeight] = useState<number>(300);

  // Single unified cursor interaction: Click to draw, double-click to delete, drag edge to resize, hold to move!
  const [noteDuration, setNoteDuration] = useState<number>(0.25); // 1/16 default
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [extraBars, setExtraBars] = useState<number>(0);

  const [resizingNote, setResizingNote] = useState<{
    noteId: string;
    startBeat: number;
    initialDur: number;
    startX: number;
    edge: 'left' | 'right';
  } | null>(null);

  // Note Dragging State (Hold and drag notes across time & pitch)
  const [draggingNote, setDraggingNote] = useState<{
    noteId: string;
    initialStartBeat: number;
    initialPitch: number;
    startX: number;
    startY: number;
  } | null>(null);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const pianoPlayheadRef = useRef<HTMLDivElement | null>(null);
  const audioEngine = AudioEngine.getInstance();
  const stepPixelWidth = 24;

  // Locked 60 FPS Direct DOM Playhead Update Loop for Piano Roll
  useEffect(() => {
    let animId: number;
    const updatePlayhead = () => {
      const exactBeat = audioEngine.getExactContinuousBeat();
      const x = 64 + exactBeat * 4 * stepPixelWidth;
      if (pianoPlayheadRef.current) {
        pianoPlayheadRef.current.style.transform = `translate3d(${x}px, 0, 0)`;
      }
      animId = requestAnimationFrame(updatePlayhead);
    };
    animId = requestAnimationFrame(updatePlayhead);
    return () => cancelAnimationFrame(animId);
  }, [stepPixelWidth, audioEngine]);

  const isSimplerTrack =
    selectedTrack?.type !== 'audio' && selectedTrack?.instrumentType === 'sampler';
  const isDrumTrack =
    selectedTrack?.type !== 'audio' &&
    (selectedTrack?.instrumentType === 'drums' ||
      Boolean(selectedTrack?.drumPads && selectedTrack.drumPads.length > 0));

  const activePads: DrumPad[] =
    selectedTrack?.drumPads && selectedTrack.drumPads.length > 0
      ? selectedTrack.drumPads
      : drumPads;

  // Initial tab assignment when switching track type (unless overridden by double-click openSignal)
  useEffect(() => {
    if (isSimplerTrack) {
      setActiveTab('simpler');
    } else if (isDrumTrack) {
      setActiveTab('drumlanes');
    } else {
      setActiveTab('piano');
    }
  }, [selectedTrack?.id, selectedTrack?.instrumentType, isSimplerTrack, isDrumTrack]);

  // Explicit double-click on any track/clip opens Piano Roll directly
  useEffect(() => {
    if (!openSignal || openSignal.seq <= 0) return;
    setIsMinimized(false);
    setActiveTab(openSignal.openTab || 'piano');
  }, [openSignal?.seq]);

  // Full 6-octave chromatic range (C1 to C7 / 73 semitones: 24 to 96) so tall & fullscreen views fill cleanly
  const allPitches: Array<{ pitch: number; name: string; isBlack: boolean }> = [];
  const noteNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

  for (let p = 96; p >= 24; p--) {
    const octave = Math.floor(p / 12) - 1;
    const nIdx = p % 12;
    const name = `${noteNames[nIdx]}${octave}`;
    const isBlack = noteNames[nIdx].includes('#');
    allPitches.push({ pitch: p, name, isBlack });
  }

  // Drum kit lanes ordered top-to-bottom (Pad 15 down to Pad 0 so Kick & Snare are near bottom)
  const drumLanes = [...activePads].reverse().map((pad) => ({
    pad,
    pitch: 36 + pad.id,
    name: pad.name,
    color: pad.color || '#57d99f',
    key: pad.keyTrigger,
  }));

  // Dynamic Infinite Piano Roll length: automatically extends as notes are written or scrolled further right
  const maxNoteBeat = Math.max(
    0,
    ...(selectedTrack?.notes?.map((n) => n.startBeat + n.durationBeats) || [])
  );
  const totalBeats = Math.max(32, Math.ceil((maxNoteBeat + 16) / 16) * 16 + extraBars * 4);

  useEffect(() => {
    if (scrollRef.current) {
      if (isDrumTrack && activeTab === 'drumlanes') {
        scrollRef.current.scrollTop = 0;
      } else {
        scrollRef.current.scrollTop = 500; // Center around C4
      }
    }
  }, [selectedTrack?.id, isDrumTrack, activeTab]);

  // Keyboard shortcuts: Delete/Backspace to delete selected note, Arrow keys to shift
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      // Delete selected note via Backspace or Delete
      if ((e.key === 'Backspace' || e.key === 'Delete') && selectedNoteId) {
        e.preventDefault();
        onDeleteNote(selectedNoteId);
        setSelectedNoteId(null);
        return;
      }

      // Note length nudge with [ and ]
      if ((e.key === '[' || e.key === ']') && selectedNoteId && selectedTrack && onUpdateTrack) {
        const cur = selectedTrack.notes.find((n) => n.id === selectedNoteId);
        if (cur) {
          const delta = e.key === ']' ? 0.25 : -0.25;
          const nextDur = Math.max(0.125, Math.min(32, cur.durationBeats + delta));
          onUpdateTrack(selectedTrack.id, {
            notes: selectedTrack.notes.map((n) =>
              n.id === selectedNoteId ? { ...n, durationBeats: nextDur } : n
            ),
          });
        }
      }

      // Arrow keys to shift selected note(s) across timeline and pitches
      if (selectedNoteId && selectedTrack && onUpdateTrack) {
        const cur = selectedTrack.notes.find((n) => n.id === selectedNoteId);
        if (cur) {
          if (e.key === 'ArrowLeft') {
            e.preventDefault();
            if (e.shiftKey) {
              const nextDur = Math.max(0.125, cur.durationBeats - 0.25);
              onUpdateTrack(selectedTrack.id, {
                notes: selectedTrack.notes.map((n) =>
                  n.id === selectedNoteId ? { ...n, durationBeats: nextDur } : n
                ),
              });
            } else {
              const nextBeat = Math.max(0, cur.startBeat - 0.25);
              onUpdateTrack(selectedTrack.id, {
                notes: selectedTrack.notes.map((n) =>
                  n.id === selectedNoteId ? { ...n, startBeat: nextBeat } : n
                ),
              });
            }
          } else if (e.key === 'ArrowRight') {
            e.preventDefault();
            if (e.shiftKey) {
              const nextDur = Math.min(32, cur.durationBeats + 0.25);
              onUpdateTrack(selectedTrack.id, {
                notes: selectedTrack.notes.map((n) =>
                  n.id === selectedNoteId ? { ...n, durationBeats: nextDur } : n
                ),
              });
            } else {
              const nextBeat = cur.startBeat + 0.25;
              onUpdateTrack(selectedTrack.id, {
                notes: selectedTrack.notes.map((n) =>
                  n.id === selectedNoteId ? { ...n, startBeat: nextBeat } : n
                ),
              });
            }
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            if (isDrumTrack && activeTab === 'drumlanes') {
              const curIdx = drumLanes.findIndex((dl) => dl.pitch === cur.pitch);
              if (curIdx > 0) {
                const target = drumLanes[curIdx - 1];
                onUpdateTrack(selectedTrack.id, {
                  notes: selectedTrack.notes.map((n) =>
                    n.id === selectedNoteId ? { ...n, pitch: target.pitch } : n
                  ),
                });
                handleAuditionPad(target.pad);
              }
            } else {
              const step = e.shiftKey ? 12 : 1;
              const nextPitch = Math.min(96, cur.pitch + step);
              onUpdateTrack(selectedTrack.id, {
                notes: selectedTrack.notes.map((n) =>
                  n.id === selectedNoteId ? { ...n, pitch: nextPitch } : n
                ),
              });
              handleAuditionKey(nextPitch);
            }
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (isDrumTrack && activeTab === 'drumlanes') {
              const curIdx = drumLanes.findIndex((dl) => dl.pitch === cur.pitch);
              if (curIdx >= 0 && curIdx < drumLanes.length - 1) {
                const target = drumLanes[curIdx + 1];
                onUpdateTrack(selectedTrack.id, {
                  notes: selectedTrack.notes.map((n) =>
                    n.id === selectedNoteId ? { ...n, pitch: target.pitch } : n
                  ),
                });
                handleAuditionPad(target.pad);
              }
            } else {
              const step = e.shiftKey ? 12 : 1;
              const nextPitch = Math.max(24, cur.pitch - step);
              onUpdateTrack(selectedTrack.id, {
                notes: selectedTrack.notes.map((n) =>
                  n.id === selectedNoteId ? { ...n, pitch: nextPitch } : n
                ),
              });
              handleAuditionKey(nextPitch);
            }
          }
        }
      }
    };

    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [selectedNoteId, selectedTrack, onUpdateTrack, noteDuration, isDrumTrack, activeTab, drumLanes]);

  // Clamp custom deck height if viewport shrinks
  useEffect(() => {
    const onResize = () => {
      const maxAllowed = Math.max(220, window.innerHeight - 150);
      setCustomDeckHeight((h) => Math.max(160, Math.min(maxAllowed, h)));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Handle Custom Deck Height Resizing
  const handleStartDeckResize = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsDraggingDeckHeight(true);
    setDragStartY(e.clientY);
    setStartDeckHeight(customDeckHeight);
  };

  useEffect(() => {
    const handleMove = (e: MouseEvent) => {
      if (!isDraggingDeckHeight) return;
      const deltaY = dragStartY - e.clientY;
      const maxAllowed = Math.max(240, window.innerHeight - 150);
      const newHeight = Math.max(160, Math.min(maxAllowed, Math.round(startDeckHeight + deltaY)));
      setCustomDeckHeight(newHeight);
    };

    const handleUp = () => {
      if (isDraggingDeckHeight) setIsDraggingDeckHeight(false);
    };

    if (isDraggingDeckHeight) {
      window.addEventListener('mousemove', handleMove);
      window.addEventListener('mouseup', handleUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [isDraggingDeckHeight, dragStartY, startDeckHeight]);

  // Interactive Note Resizing Drag Handler
  useEffect(() => {
    const handleResizeMove = (e: MouseEvent) => {
      if (!resizingNote || !selectedTrack || !onUpdateTrack) return;
      const deltaX = e.clientX - resizingNote.startX;
      const deltaBeats = deltaX / (stepPixelWidth * 4); // 4 steps = 1 beat
      const snappedDelta = Math.round(deltaBeats * 4) / 4;

      if (scrollRef.current && e.clientX > window.innerWidth - 80) {
        scrollRef.current.scrollLeft += 16;
      }

      if (resizingNote.edge === 'right') {
        const nextDur = Math.max(0.125, resizingNote.initialDur + snappedDelta);
        if (resizingNote.startBeat + nextDur >= totalBeats - 4) {
          setExtraBars((prev) => prev + 8);
        }
        onUpdateTrack(selectedTrack.id, {
          notes: selectedTrack.notes.map((n) =>
            n.id === resizingNote.noteId ? { ...n, durationBeats: nextDur } : n
          ),
        });
      } else {
        const nextStart = Math.max(0, resizingNote.startBeat + snappedDelta);
        const nextDur = Math.max(0.125, resizingNote.initialDur - snappedDelta);
        onUpdateTrack(selectedTrack.id, {
          notes: selectedTrack.notes.map((n) =>
            n.id === resizingNote.noteId
              ? { ...n, startBeat: nextStart, durationBeats: nextDur }
              : n
          ),
        });
      }
    };

    const handleResizeUp = () => {
      if (resizingNote) setResizingNote(null);
    };

    if (resizingNote) {
      window.addEventListener('mousemove', handleResizeMove);
      window.addEventListener('mouseup', handleResizeUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleResizeMove);
      window.removeEventListener('mouseup', handleResizeUp);
    };
  }, [resizingNote, selectedTrack, onUpdateTrack, stepPixelWidth]);

  // Interactive Note Move / Drag Handler (Moving notes in time & pitch)
  useEffect(() => {
    const handleDragMove = (e: MouseEvent) => {
      if (!draggingNote || !selectedTrack || !onUpdateTrack) return;
      const deltaX = e.clientX - draggingNote.startX;
      const deltaY = e.clientY - draggingNote.startY;

      if (scrollRef.current && e.clientX > window.innerWidth - 80) {
        scrollRef.current.scrollLeft += 16;
      }

      // Snap to 1/16th beats
      const deltaBeats = Math.round((deltaX / stepPixelWidth)) * 0.25;
      const newStartBeat = Math.max(0, draggingNote.initialStartBeat + deltaBeats);

      // Auto-extend infinite timeline if note is moved near right edge
      if (newStartBeat + 4 >= totalBeats - 4) {
        setExtraBars((prev) => prev + 8);
      }

      // Vertical pitch or drum lane shift
      let newPitch = draggingNote.initialPitch;
      const rowHeight = isDrumTrack && activeTab === 'drumlanes' ? 24 : 18;
      const pitchDelta = -Math.round(deltaY / rowHeight);

      if (isDrumTrack && activeTab === 'drumlanes') {
        const currentIdx = drumLanes.findIndex((dl) => dl.pitch === draggingNote.initialPitch);
        if (currentIdx !== -1) {
          const targetIdx = Math.max(0, Math.min(drumLanes.length - 1, currentIdx - pitchDelta));
          newPitch = drumLanes[targetIdx].pitch;
        }
      } else {
        newPitch = Math.max(24, Math.min(96, draggingNote.initialPitch + pitchDelta));
      }

      onUpdateTrack(selectedTrack.id, {
        notes: selectedTrack.notes.map((n) =>
          n.id === draggingNote.noteId
            ? { ...n, startBeat: newStartBeat, pitch: newPitch }
            : n
        ),
      });
    };

    const handleDragUp = () => {
      if (draggingNote) setDraggingNote(null);
    };

    if (draggingNote) {
      window.addEventListener('mousemove', handleDragMove);
      window.addEventListener('mouseup', handleDragUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleDragMove);
      window.removeEventListener('mouseup', handleDragUp);
    };
  }, [draggingNote, selectedTrack, onUpdateTrack, isDrumTrack, activeTab, drumLanes, stepPixelWidth]);

  if (!selectedTrack) return null;

  // Single click on empty cell creates note and plays it
  const handleCellClick = async (pitch: number, beat: number, specificPad?: DrumPad) => {
    await audioEngine.initContext();

    if (specificPad) {
      audioEngine.triggerDrumPad(specificPad, selectedTrack.id);
    } else {
      audioEngine.noteOn(pitch, 110, selectedTrack);
      setTimeout(() => {
        audioEngine.noteOff(pitch, selectedTrack.id, 0, selectedTrack.release);
      }, 180);
    }

    // Check if clicking existing note
    const existing = selectedTrack.notes.find(
      (n) => n.pitch === pitch && Math.abs(n.startBeat - beat) < 0.2
    );

    if (existing) {
      setSelectedNoteId(existing.id);
    } else {
      const dur = isDrumTrack && activeTab === 'drumlanes' ? 0.25 : noteDuration;
      const newNote: MidiNote = {
        id: `note_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
        pitch,
        startBeat: beat,
        durationBeats: dur,
        velocity: 110,
      };
      onAddNote(newNote);
      setSelectedNoteId(newNote.id);
    }
  };

  const handleAuditionKey = async (pitch: number) => {
    await audioEngine.initContext();
    audioEngine.noteOn(pitch, 110, selectedTrack);
    setTimeout(() => {
      audioEngine.noteOff(pitch, selectedTrack.id, 0, selectedTrack.release);
    }, 200);

    if (isRecording && onLiveRecordNote) {
      onLiveRecordNote(pitch, noteDuration);
    }
  };

  const handleAuditionPad = async (pad: DrumPad) => {
    await audioEngine.initContext();
    audioEngine.triggerDrumPad(pad, selectedTrack.id);

    if (isRecording && onLiveRecordNote) {
      onLiveRecordNote(36 + pad.id, 0.25);
    }
  };

  const handleSetNoteDuration = (dur: number) => {
    setNoteDuration(dur);
    if (selectedNoteId && onUpdateTrack) {
      onUpdateTrack(selectedTrack.id, {
        notes: selectedTrack.notes.map((n) =>
          n.id === selectedNoteId ? { ...n, durationBeats: dur } : n
        ),
      });
    }
  };

  return (
    <div
      data-testid="piano-roll-deck"
      className={`bg-[#181b1a] flex flex-col select-none shrink-0 min-h-0 ${
        isFullScreen
          ? 'fixed inset-0 z-50 bg-[#141615] h-screen w-screen'
          : isMinimized
          ? 'h-7'
          : 'relative'
      }`}
      style={!isMinimized && !isFullScreen ? { height: `${customDeckHeight}px` } : {}}
    >
      {/* Draggable Top Splitter Bar for Custom Deck Height */}
      {!isMinimized && !isFullScreen && (
        <div
          onMouseDown={handleStartDeckResize}
          className="h-2 w-full bg-[#1b221e] hover:bg-[#57d99f] border-t border-[#26312a] cursor-row-resize flex items-center justify-center transition-colors group z-40 select-none shrink-0"
          title="Drag up or down to set custom Piano Roll height"
        >
          <div className="w-16 h-1 bg-[#42554a] group-hover:bg-stone-950 rounded-full transition-colors" />
        </div>
      )}

      {/* Header Bar with View Switchers & Controls */}
      <div className="h-7 bg-[#161817] border-b border-[#232926] px-3 flex items-center justify-between text-xs text-[#a5b5ad] shrink-0">
        <div className="flex items-center gap-2">
          <span className="font-bold text-xs text-[#e6ece9] flex items-center gap-1.5">
            <span
              className="w-2 h-2 rounded-full inline-block"
              style={{ backgroundColor: selectedTrack.color }}
            />
            {selectedTrack.name}
          </span>

          {/* 1. SIMPLER TRACK: Only 2 options (Simpler Sampler or Piano Roll Keys) */}
          {isSimplerTrack && (
            <div className="flex items-center bg-[#1c221f] p-0.5 rounded border border-[#27322b] text-[10px] font-mono">
              <button
                onClick={() => setActiveTab('simpler')}
                className={`flex items-center gap-1 px-2 py-0.5 rounded transition-colors ${
                  activeTab === 'simpler'
                    ? 'bg-[#57d99f] text-stone-950 font-bold'
                    : 'text-[#8e9e95] hover:text-white'
                }`}
                title="Dedicated Simpler Sampler with precise waveform timeline, trim & presets"
              >
                <Sparkles className="w-3 h-3" />
                <span>Simpler Sampler</span>
              </button>
              <button
                onClick={() => setActiveTab('piano')}
                className={`flex items-center gap-1 px-2 py-0.5 rounded transition-colors ${
                  activeTab === 'piano'
                    ? 'bg-[#57d99f] text-stone-950 font-bold'
                    : 'text-[#8e9e95] hover:text-white'
                }`}
                title="Play trimmed sample chromatically across Piano Roll"
              >
                <Music className="w-3 h-3" />
                <span>Piano Roll Keys</span>
              </button>
            </div>
          )}

          {/* 2. DRUM TRACK: Only 3 Options (Drum Lanes, Piano Roll Keys, Pads Drum Rack) */}
          {isDrumTrack && (
            <div className="flex items-center bg-[#1c221f] p-0.5 rounded border border-[#27322b] text-[10px] font-mono">
              <button
                onClick={() => setActiveTab('drumlanes')}
                className={`flex items-center gap-1 px-2 py-0.5 rounded transition-colors ${
                  activeTab === 'drumlanes'
                    ? 'bg-[#57d99f] text-stone-950 font-bold'
                    : 'text-[#8e9e95] hover:text-white'
                }`}
                title="Drum Lanes Step Sequencer with named pads"
              >
                <Music className="w-3 h-3" />
                <span>Drum Lanes</span>
              </button>
              <button
                onClick={() => setActiveTab('piano')}
                className={`flex items-center gap-1 px-2 py-0.5 rounded transition-colors ${
                  activeTab === 'piano'
                    ? 'bg-[#57d99f] text-stone-950 font-bold'
                    : 'text-[#8e9e95] hover:text-white'
                }`}
                title="Chromatic Piano Roll Keys for Drums"
              >
                <Music className="w-3 h-3" />
                <span>Piano Roll Keys</span>
              </button>
              <button
                onClick={() => setActiveTab('drumrack')}
                className={`flex items-center gap-1 px-2 py-0.5 rounded transition-colors ${
                  activeTab === 'drumrack'
                    ? 'bg-[#57d99f] text-stone-950 font-bold'
                    : 'text-[#8e9e95] hover:text-white'
                }`}
                title="Playable 4x4 or 6x6 Drum Pad Grid"
              >
                <Layers className="w-3 h-3" />
                <span>Pads Drum Rack</span>
              </button>
            </div>
          )}

          {/* 3. SYNTH / INSTRUMENT TRACK: Piano Roll */}
          {!isSimplerTrack && !isDrumTrack && (
            <div className="flex items-center bg-[#1c221f] p-0.5 rounded border border-[#27322b] text-[10px] font-mono">
              <button
                onClick={() => setActiveTab('piano')}
                className="flex items-center gap-1 px-2 py-0.5 rounded bg-[#57d99f] text-stone-950 font-bold"
              >
                <Music className="w-3 h-3" />
                <span>Piano Roll Keys</span>
              </button>
            </div>
          )}

          {/* Drum Kit Switcher inside Drum Track */}
          {isDrumTrack && onSwitchKit && (
            <div className="flex items-center gap-0.5 bg-[#171d1a] p-0.5 rounded border border-[#27362d] text-[9px] font-mono ml-1">
              <span className="text-[#6c7d74] px-1 hidden md:inline">Kit:</span>
              {[
                { id: '808' as const, label: '808' },
                { id: '909' as const, label: '909' },
                { id: 'acoustic' as const, label: 'Acoustic' },
                { id: 'lofi' as const, label: 'Lo-Fi' },
              ].map((k) => (
                <button
                  key={k.id}
                  onClick={() => onSwitchKit(k.id)}
                  className={`px-1.5 py-0.5 rounded transition-colors ${
                    (selectedTrack.drumKitName || '808') === k.id
                      ? 'bg-[#57d99f] text-stone-950 font-bold'
                      : 'text-[#8e9e95] hover:text-white'
                  }`}
                  title={`Switch to ${k.label} drum kit sound preset`}
                >
                  {k.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right Controls: Unified interaction guide, Note Length, Infinite Bars Extension, Clear, Height Presets, Minimize */}
        <div className="flex items-center gap-2 text-[11px]">
          {/* Natural Interaction Guide Hint */}
          <span className="text-[8.5px] font-mono text-[#6c7d74] hidden xl:inline">
            Click to add • Double-click to delete • Drag edge to resize • Hold to move
          </span>

          {/* Infinite Timeline Extension (+8 Bars) */}
          {(activeTab === 'piano' || activeTab === 'drumlanes') && (
            <button
              onClick={() => setExtraBars((b) => b + 8)}
              className="flex items-center gap-1 px-2 py-0.5 rounded bg-[#1e2722] hover:bg-[#29362f] text-[#57d99f] font-mono text-[9px] border border-[#2b3a31] transition-colors"
              title="Add 8 more bars to write endless infinite MIDI notes"
            >
              <Plus className="w-2.5 h-2.5" />
              <span>+8 Bars</span>
            </button>
          )}

          {/* Export MIDI (.mid) Button */}
          {(activeTab === 'piano' || activeTab === 'drumlanes') && (
            <button
              onClick={() => exportTrackToMidiFile(selectedTrack.notes, bpm, selectedTrack.name)}
              className="flex items-center gap-1 px-2 py-0.5 rounded bg-[#1d2622] hover:bg-[#28352f] text-[#cfdad4] hover:text-[#57d99f] font-mono text-[9px] border border-[#2a3730] transition-colors"
              title="Export this track as a Standard MIDI File (.mid) for use in any DAW or hardware"
            >
              <Download className="w-2.5 h-2.5 text-[#57d99f]" />
              <span className="hidden sm:inline">Export MIDI</span>
            </button>
          )}

          {/* Note Duration & Grid Density Selector */}
          {(activeTab === 'piano' || activeTab === 'drumlanes') && (
            <div className="flex items-center bg-[#1c221f] p-0.5 rounded border border-[#27322b] text-[9px] font-mono">
              <span className="text-[#6c7d74] px-1 hidden md:inline">Grid:</span>
              {[
                { label: '1/32', val: 0.125 },
                { label: '1/16', val: 0.25 },
                { label: '1/8', val: 0.5 },
                { label: '1/4', val: 1.0 },
                { label: '1/2', val: 2.0 },
                { label: '1B', val: 4.0 },
              ].map((d) => (
                <button
                  key={d.label}
                  onClick={() => handleSetNoteDuration(d.val)}
                  className={`px-1.5 py-0.2 rounded transition-colors ${
                    Math.abs(noteDuration - d.val) < 0.01
                      ? 'bg-[#57d99f] text-stone-950 font-bold'
                      : 'text-[#8e9e95] hover:text-white'
                  }`}
                  title={`Set grid & note duration to ${d.label}`}
                >
                  {d.label}
                </button>
              ))}

              {/* Nudge - and + buttons */}
              <div className="flex items-center border-l border-[#27352d] pl-0.5 ml-0.5 gap-0.5">
                <button
                  onClick={() => {
                    const next = Math.max(0.125, noteDuration - 0.25);
                    handleSetNoteDuration(next);
                  }}
                  className="px-1 py-0.2 rounded text-[#8e9e95] hover:text-white hover:bg-[#253029]"
                  title="Shrink note by 1/16th (Key: [)"
                >
                  -
                </button>
                <button
                  onClick={() => {
                    const next = Math.min(32, noteDuration + 0.25);
                    handleSetNoteDuration(next);
                  }}
                  className="px-1 py-0.2 rounded text-[#8e9e95] hover:text-white hover:bg-[#253029]"
                  title="Extend note by 1/16th (Key: ])"
                >
                  +
                </button>
              </div>

              {/* Selected Note Length Pill */}
              {selectedNoteId && (
                <div className="bg-[#26382f] text-[#57d99f] px-1.5 py-0.2 rounded font-bold border border-[#3b5949] ml-0.5 flex items-center gap-1">
                  <span>Sel:</span>
                  <span>
                    {selectedTrack.notes.find((n) => n.id === selectedNoteId)?.durationBeats.toFixed(2) ??
                      noteDuration.toFixed(2)}
                    b
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Live Recording Badge */}
          {isRecording && (
            <div className="flex items-center gap-1 bg-red-950/80 border border-red-500/60 text-red-300 px-1.5 py-0.5 rounded text-[9px] font-mono animate-pulse">
              <Disc className="w-3 h-3 text-red-400 fill-red-400" />
              <span>REC ON</span>
            </div>
          )}

          {/* Clear Notes Button */}
          {(activeTab === 'piano' || activeTab === 'drumlanes') && selectedTrack.notes.length > 0 && (
            <button
              onClick={onClearNotes}
              className="flex items-center gap-1 text-[10px] text-[#6c7d74] hover:text-red-400 ml-0.5 transition-colors"
              title="Clear all sequenced notes"
            >
              <Trash2 className="w-3 h-3" />
              <span className="hidden md:inline">Clear</span>
            </button>
          )}

          {/* Full Screen Toggle (Custom height is dragged freely via the top splitter bar) */}
          <div className="flex items-center bg-[#1c221f] p-0.5 rounded border border-[#27322b] text-[9px] font-mono">
            <button
              onClick={() => {
                setIsFullScreen(!isFullScreen);
                setIsMinimized(false);
              }}
              className={`px-2 py-0.2 rounded flex items-center gap-1 transition-colors ${
                isFullScreen
                  ? 'bg-[#57d99f] text-stone-950 font-bold'
                  : 'text-[#8e9e95] hover:text-white'
              }`}
              title={isFullScreen ? 'Exit Full Screen' : 'Toggle Full Screen Piano Roll View'}
            >
              {isFullScreen ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
              <span>{isFullScreen ? 'Exit Full' : 'Full'}</span>
            </button>
          </div>

          {/* Minimize / Maximize Deck Toggle */}
          <button
            onClick={() => {
              if (isFullScreen) setIsFullScreen(false);
              setIsMinimized(!isMinimized);
            }}
            className="p-1 rounded text-[#7e8f86] hover:text-[#57d99f] transition-colors"
            title={isMinimized ? 'Expand Piano Roll' : 'Minimize Piano Roll'}
          >
            {isMinimized ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      {!isMinimized && (
        <div className="flex-1 flex overflow-hidden min-h-0">
          {activeTab === 'simpler' && isSimplerTrack ? (
            <SimplerDeck
              selectedTrack={selectedTrack}
              onUpdateTrack={(trackId, updates) => onUpdateTrack?.(trackId, updates)}
              onOpenPianoRoll={() => setActiveTab('piano')}
            />
          ) : activeTab === 'drumrack' && isDrumTrack ? (
            <DrumRackDeck
              selectedTrack={selectedTrack}
              drumPads={activePads}
              onUpdateDrumPads={onUpdateDrumPads}
              onUpdateTrack={onUpdateTrack}
              onOpenDrumRoll={() => setActiveTab('drumlanes')}
              isRecording={isRecording}
              onLiveRecordHit={(pad) => onLiveRecordNote?.(36 + pad.id, 0.25)}
            />
          ) : (
            /* Endless Step Sequencer Grid (Drum Lanes OR Chromatic Piano Roll) */
            <div ref={scrollRef} className="flex-1 overflow-auto bg-[#121614] relative min-h-0">
              <div
                className="flex flex-col relative min-h-full bg-[#121614]"
                style={{ width: `${64 + totalBeats * 4 * stepPixelWidth}px` }}
              >
                {/* Microsecond Precise Zero-Stutter Playhead Cursor (spans full scrolled height) */}
                <div
                  ref={pianoPlayheadRef}
                  className="absolute top-0 bottom-0 w-0.5 bg-[#57d99f] z-30 pointer-events-none shadow-[0_0_10px_#57d99f] will-change-transform"
                  style={{
                    left: 0,
                    transform: 'translate3d(64px, 0, 0)',
                  }}
                >
                  <div className="sticky top-0 w-0 h-0 border-l-[4px] border-l-transparent border-r-[4px] border-r-transparent border-t-[6px] border-t-[#57d99f] -translate-x-[3px] shadow-sm" />
                </div>

                {/* DRUM LANES VIEW: Named pads on the left, horizontal step lane per drum */}
                {isDrumTrack && activeTab === 'drumlanes' ? (
                  <>
                    {/* Top Bar Ruler */}
                    <div
                      className="h-5 flex items-center sticky top-0 z-20 bg-[#171a19] border-b border-[#252c28] text-[9px] font-mono text-[#6c7d74] shrink-0"
                      style={{ width: `${64 + totalBeats * 4 * stepPixelWidth}px` }}
                    >
                      <div className="w-16 sticky left-0 z-30 bg-[#171a19] px-2 font-bold text-[#8e9e95] border-r border-[#252c28]">
                        Pad
                      </div>
                      {Array.from({ length: totalBeats }).map((_, beatIdx) => {
                        const barNum = Math.floor(beatIdx / 4) + 1;
                        const quarter = (beatIdx % 4) + 1;
                        const isBarStart = quarter === 1;

                        return (
                          <div
                            key={beatIdx}
                            className={`shrink-0 h-full flex items-center pl-1 border-r ${
                              isBarStart
                                ? 'border-[#334238] text-[#57d99f] font-bold bg-[#141a17]'
                                : 'border-[#1e2621] text-[#6c7d74]'
                            }`}
                            style={{ width: `${stepPixelWidth * 4}px` }}
                          >
                            {isBarStart ? `${barNum}.1` : `.${quarter}`}
                          </div>
                        );
                      })}
                    </div>

                    {/* Drum Pad Lanes (Pad 15 down to Pad 0) */}
                    {drumLanes.map(({ pad, pitch, name, color, key }) => {
                      const rowNotes = selectedTrack.notes.filter((n) => n.pitch === pitch);
                      const stepsPerLine = Math.max(1, Math.round(noteDuration / 0.25));

                      return (
                        <div
                          key={pad.id}
                          className="flex h-6 border-b border-[#1b221e] hover:bg-[#151c18]/60 group shrink-0"
                        >
                          {/* Sticky Left Pad Trigger Button */}
                          <button
                            onClick={() => handleAuditionPad(pad)}
                            className="w-16 h-full sticky left-0 z-10 flex items-center justify-between px-1.5 text-[9.5px] font-mono border-r border-[#253028] bg-[#161a18] hover:bg-[#232c26] text-[#cfdad4] transition-colors shrink-0"
                            style={{ borderLeft: `3px solid ${color}` }}
                            title={`Click to audition ${name} (${key})`}
                          >
                            <span className="truncate">{name}</span>
                            <span className="text-[7.5px] text-[#6c7d74] font-bold opacity-60">
                              {key}
                            </span>
                          </button>

                          {/* Interactive Step Grid for this Drum Lane */}
                          <div className="flex-1 flex relative">
                            {Array.from({ length: totalBeats * 4 }).map((_, stepIdx) => {
                              const beatPos = stepIdx * 0.25;
                              const isBarLine = (stepIdx + 1) % 16 === 0;
                              const isBeatLine = (stepIdx + 1) % 4 === 0;
                              const showGridLine = (stepIdx + 1) % stepsPerLine === 0;

                              return (
                                <div
                                  key={stepIdx}
                                  onClick={() => handleCellClick(pitch, beatPos, pad)}
                                  className={`h-full hover:bg-[#27382f]/80 cursor-pointer transition-colors relative shrink-0 ${
                                    isBarLine
                                      ? 'border-r border-[#334238]'
                                      : isBeatLine
                                      ? 'border-r border-[#26332b]'
                                      : showGridLine
                                      ? 'border-r border-[#1b221e]'
                                      : ''
                                  } ${stepIdx % 8 < 4 ? 'bg-[#121514]' : 'bg-[#0f1211]'}`}
                                  style={{ width: `${stepPixelWidth}px` }}
                                  title={`${name} • Beat ${beatPos.toFixed(2)}`}
                                >
                                  {noteDuration <= 0.13 && (
                                    <div className="absolute inset-y-0 left-1/2 w-px bg-[#1b221e]/70 pointer-events-none" />
                                  )}
                                </div>
                              );
                            })}

                          {/* Sequenced Drum Note Hits for this lane */}
                          {rowNotes.map((note) => {
                            const leftPx = (note.startBeat / 0.25) * stepPixelWidth;
                            const widthPx = Math.max(
                              stepPixelWidth - 2,
                              (note.durationBeats / 0.25) * stepPixelWidth - 2
                            );
                            const isSelected = selectedNoteId === note.id;

                            return (
                              <div
                                key={note.id}
                                onMouseDown={(e) => {
                                  e.stopPropagation();
                                  setSelectedNoteId(note.id);
                                  setDraggingNote({
                                    noteId: note.id,
                                    initialStartBeat: note.startBeat,
                                    initialPitch: note.pitch,
                                    startX: e.clientX,
                                    startY: e.clientY,
                                  });
                                }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedNoteId(note.id);
                                }}
                                onDoubleClick={(e) => {
                                  e.stopPropagation();
                                  onDeleteNote(note.id);
                                  if (selectedNoteId === note.id) setSelectedNoteId(null);
                                }}
                                onContextMenu={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  onDeleteNote(note.id);
                                  if (selectedNoteId === note.id) setSelectedNoteId(null);
                                }}
                                className={`absolute top-0.5 bottom-0.5 rounded-xs shadow-xs flex items-center justify-between z-20 transition-all border cursor-grab active:cursor-grabbing ${
                                  isSelected
                                    ? 'border-white ring-2 ring-white/80 shadow-md'
                                    : 'border-white/20 hover:opacity-95'
                                }`}
                                style={{
                                  left: `${leftPx}px`,
                                  width: `${widthPx}px`,
                                  backgroundColor: color,
                                }}
                                title={`${name} • Double-click or Right-click to delete. Drag edges to resize. Drag to move.`}
                              >
                                {/* Left Edge Drag Handle to resize note start */}
                                <div
                                  onMouseDown={(e) => {
                                    e.stopPropagation();
                                    setSelectedNoteId(note.id);
                                    setResizingNote({
                                      noteId: note.id,
                                      startBeat: note.startBeat,
                                      initialDur: note.durationBeats,
                                      startX: e.clientX,
                                      edge: 'left',
                                    });
                                  }}
                                  className="w-2 h-full cursor-ew-resize hover:bg-white/60 active:bg-white rounded-l-xs flex items-center justify-center shrink-0 border-r border-black/10"
                                  title="Drag left edge to resize note start"
                                >
                                  <div className="w-0.5 h-2 bg-stone-900/60 rounded-full" />
                                </div>

                                <span className="text-[7.5px] font-bold text-stone-950 truncate select-none px-0.5 pointer-events-none">
                                  {key}
                                </span>

                                {/* Right Edge Drag Handle to resize note end */}
                                <div
                                  onMouseDown={(e) => {
                                    e.stopPropagation();
                                    setSelectedNoteId(note.id);
                                    setResizingNote({
                                      noteId: note.id,
                                      startBeat: note.startBeat,
                                      initialDur: note.durationBeats,
                                      startX: e.clientX,
                                      edge: 'right',
                                    });
                                  }}
                                  className="w-2.5 h-full cursor-ew-resize hover:bg-white/60 active:bg-white rounded-r-xs flex items-center justify-center shrink-0 border-l border-black/10"
                                  title="Drag right edge to resize note length"
                                >
                                  <div className="w-0.5 h-2 bg-stone-900/60 rounded-full" />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                      );
                    })}
                    {/* Seamless bottom grid filler when deck height exceeds 16 drum lanes */}
                    <div className="flex flex-1 min-h-0">
                      <div className="w-16 sticky left-0 z-10 bg-[#141816] border-r border-[#253028] shrink-0" />
                      <div className="flex-1 flex">
                        {Array.from({ length: totalBeats * 4 }).map((_, stepIdx) => {
                          const stepsPerLine = Math.max(1, Math.round(noteDuration / 0.25));
                          const isBeatLine = (stepIdx + 1) % 4 === 0;
                          const showGridLine = (stepIdx + 1) % stepsPerLine === 0;
                          return (
                            <div
                              key={stepIdx}
                              className={`h-full shrink-0 ${
                                isBeatLine
                                  ? 'border-r border-[#26332b]'
                                  : showGridLine
                                  ? 'border-r border-[#1b221e]'
                                  : ''
                              } ${stepIdx % 8 < 4 ? 'bg-[#121514]' : 'bg-[#0f1211]'}`}
                              style={{ width: `${stepPixelWidth}px` }}
                            />
                          );
                        })}
                      </div>
                    </div>
                  </>
                ) : (
                  /* Chromatic Piano Roll (Traditional Black & White Piano Keys) */
                  <>
                    {/* Endless Time Bar Ruler across the top */}
                    <div
                      className="h-5 flex items-center sticky top-0 z-20 bg-[#171a19] border-b border-[#252c28] text-[9px] font-mono text-[#6c7d74] shrink-0"
                      style={{ width: `${64 + totalBeats * 4 * stepPixelWidth}px` }}
                    >
                      <div className="w-16 sticky left-0 z-30 bg-[#171a19] px-2 font-bold text-[#8e9e95] border-r border-[#252c28]">
                        Keys
                      </div>
                      {Array.from({ length: totalBeats }).map((_, beatIdx) => {
                        const barNum = Math.floor(beatIdx / 4) + 1;
                        const quarter = (beatIdx % 4) + 1;
                        const isBarStart = quarter === 1;

                        return (
                          <div
                            key={beatIdx}
                            className={`shrink-0 h-full flex items-center pl-1 border-r ${
                              isBarStart
                                ? 'border-[#334238] text-[#57d99f] font-bold bg-[#141a17]'
                                : 'border-[#1e2621] text-[#6c7d74]'
                            }`}
                            style={{ width: `${stepPixelWidth * 4}px` }}
                          >
                            {isBarStart ? `${barNum}.1` : `.${quarter}`}
                          </div>
                        );
                      })}
                    </div>

                    {/* Chromatic Piano Key Rows (96 down to 24) */}
                    {allPitches.map((k) => {
                      const isC = k.name.startsWith('C') && !k.isBlack;
                      const stepsPerLine = Math.max(1, Math.round(noteDuration / 0.25));

                      return (
                        <div
                          key={k.pitch}
                          className={`flex h-[18px] border-b border-[#1b201d] group shrink-0 ${
                            isC ? 'border-b-[#2e3e33]' : ''
                          }`}
                        >
                          {/* Realistic Acoustic Ivory & 3D Ebony Piano Key */}
                          <div className="w-16 h-full sticky left-0 z-10 flex items-center shrink-0 border-r border-[#253028] bg-[#161817]">
                            <button
                              onClick={() => handleAuditionKey(k.pitch)}
                              className={`w-full h-full flex items-center justify-between px-2 text-[8.5px] font-mono transition-all select-none active:translate-x-0.5 ${
                                k.isBlack
                                  ? 'bg-gradient-to-r from-[#262c28] via-[#171a18] to-[#0d0f0e] text-[#9caea4] hover:text-white border-y border-[#343e38] border-r-2 border-r-[#0a0c0b] shadow-[2px_1px_3px_rgba(0,0,0,0.7)] w-13 rounded-r-xs z-20'
                                  : 'bg-gradient-to-r from-[#fbfcfb] to-[#e1e7e2] text-[#141816] hover:bg-white border-b border-[#bcc8bf] shadow-[inset_0_-2px_0_#b2c0b7] z-10'
                              }`}
                              title={`Audition ${k.name} (Key ${k.pitch})`}
                            >
                              <span className={isC ? 'text-[#047857] font-black' : k.isBlack ? 'font-medium' : 'font-bold'}>
                                {k.name}
                              </span>
                              {isC && (
                                <span className="w-1.5 h-1.5 rounded-full bg-[#10b981] shadow-xs" />
                              )}
                            </button>
                          </div>

                          {/* Interactive Step Grid for this pitch */}
                          <div className="flex-1 flex relative">
                            {Array.from({ length: totalBeats * 4 }).map((_, stepIdx) => {
                              const beatPos = stepIdx * 0.25;
                              const isBarLine = (stepIdx + 1) % 16 === 0;
                              const isBeatLine = (stepIdx + 1) % 4 === 0;
                              const showGridLine = (stepIdx + 1) % stepsPerLine === 0;

                              return (
                                <div
                                  key={stepIdx}
                                  onClick={() => handleCellClick(k.pitch, beatPos)}
                                  className={`h-full hover:bg-[#27382f] cursor-pointer transition-colors relative shrink-0 ${
                                    isBarLine
                                      ? 'border-r border-[#334238]'
                                      : isBeatLine
                                      ? 'border-r border-[#27332c]'
                                      : showGridLine
                                      ? 'border-r border-[#1b221e]'
                                      : ''
                                  } ${
                                    k.isBlack
                                      ? 'bg-[#111413]'
                                      : isC
                                      ? 'bg-[#17201b]'
                                      : 'bg-[#141816]'
                                  }`}
                                  style={{ width: `${stepPixelWidth}px` }}
                                >
                                  {noteDuration <= 0.13 && (
                                    <div className="absolute inset-y-0 left-1/2 w-px bg-[#1b221e]/70 pointer-events-none" />
                                  )}
                                </div>
                              );
                            })}

                          {/* Render notes on this chromatic key */}
                          {selectedTrack.notes
                            .filter((n) => n.pitch === k.pitch)
                            .map((note) => {
                              const leftPx = (note.startBeat / 0.25) * stepPixelWidth;
                              const widthPx = Math.max(
                                stepPixelWidth - 2,
                                (note.durationBeats / 0.25) * stepPixelWidth - 2
                              );
                              const isSelected = selectedNoteId === note.id;

                              return (
                                <div
                                  key={note.id}
                                  onMouseDown={(e) => {
                                    e.stopPropagation();
                                    setSelectedNoteId(note.id);
                                    setDraggingNote({
                                      noteId: note.id,
                                      initialStartBeat: note.startBeat,
                                      initialPitch: note.pitch,
                                      startX: e.clientX,
                                      startY: e.clientY,
                                    });
                                  }}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedNoteId(note.id);
                                  }}
                                  onDoubleClick={(e) => {
                                    e.stopPropagation();
                                    onDeleteNote(note.id);
                                    if (selectedNoteId === note.id) setSelectedNoteId(null);
                                  }}
                                  onContextMenu={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    onDeleteNote(note.id);
                                    if (selectedNoteId === note.id) setSelectedNoteId(null);
                                  }}
                                  className={`absolute top-0.5 bottom-0.5 rounded-xs shadow-sm flex items-center justify-between z-20 transition-all border cursor-grab active:cursor-grabbing ${
                                    isSelected
                                      ? 'bg-[#70f2b6] border-white ring-2 ring-white/90 shadow-md'
                                      : 'bg-[#57d99f] border-[#85f3c5] hover:bg-[#68e4aa]'
                                  }`}
                                  style={{
                                    left: `${leftPx}px`,
                                    width: `${widthPx}px`,
                                  }}
                                  title={`${k.name} (${note.durationBeats.toFixed(2)} beats) • Double-click or Right-click to delete. Drag edges to resize. Drag to move.`}
                                >
                                  {/* Left Edge Drag Handle to resize note start */}
                                  <div
                                    onMouseDown={(e) => {
                                      e.stopPropagation();
                                      setSelectedNoteId(note.id);
                                      setResizingNote({
                                        noteId: note.id,
                                        startBeat: note.startBeat,
                                        initialDur: note.durationBeats,
                                        startX: e.clientX,
                                        edge: 'left',
                                      });
                                    }}
                                    className="w-2 h-full cursor-ew-resize hover:bg-stone-950/40 active:bg-stone-950/60 rounded-l-xs flex items-center justify-center shrink-0 border-r border-stone-900/10"
                                    title="Drag left edge to resize note start"
                                  >
                                    <div className="w-0.5 h-2 bg-stone-950/50 rounded-full" />
                                  </div>

                                  <span className="text-[8px] font-bold text-stone-950 truncate select-none px-0.5 pointer-events-none">
                                    {k.name}
                                  </span>

                                  {/* Right Edge Drag Handle to resize note length */}
                                  <div
                                    onMouseDown={(e) => {
                                      e.stopPropagation();
                                      setSelectedNoteId(note.id);
                                      setResizingNote({
                                        noteId: note.id,
                                        startBeat: note.startBeat,
                                        initialDur: note.durationBeats,
                                        startX: e.clientX,
                                        edge: 'right',
                                      });
                                    }}
                                    className="w-2.5 h-full cursor-ew-resize hover:bg-stone-950/40 active:bg-stone-950/60 rounded-r-xs flex items-center justify-center shrink-0 border-l border-stone-900/10"
                                    title="Drag right edge to resize note duration"
                                  >
                                    <div className="w-0.5 h-2 bg-stone-950/50 rounded-full" />
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
