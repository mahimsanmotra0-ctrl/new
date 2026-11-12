/**
 * AbleMini Pi Audio OS - Ableton Style Arrangement Timeline
 * Features:
 * - Ableton Arrangement Overview Scrubber Bar ("small bar") on top with draggable viewport lens
 * - 64-bar arrangement timeline (256 beats) for extended song arrangements
 * - Track controls docked on the RIGHTMOST side next to each track lane (sticky right)
 * - Timeline ruler with playhead cursor triangle and click-and-drag loop range selection
 * - Real waveforms and MIDI note previews
 * - Dark Mint-Mocha styling
 */

import React, { useRef, useState, useEffect } from 'react';
import { Track } from '../types/daw';
import {
  Trash2,
  Volume2,
  MoveHorizontal,
  GripHorizontal,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  PanelRightClose,
  PanelRightOpen,
} from 'lucide-react';
import { RotaryKnob } from './RotaryKnob';
import { AudioEngine } from '../audio/AudioEngine';
import { CanvasWaveform } from './CanvasWaveform';
import { generateSampleAudioBuffer } from '../utils/sampleLibrary';

interface ArrangementTimelineProps {
  tracks: Track[];
  selectedTrackId: string;
  currentBeat: number;
  isLooping: boolean;
  loopStartBeat: number;
  loopEndBeat: number;
  onSelectTrack: (trackId: string) => void;
  onUpdateTrack: (trackId: string, updates: Partial<Track>) => void;
  onDeleteTrack: (trackId: string) => void;
  onScrubTimeline: (beat: number) => void;
  onSetLoopRange?: (startBeat: number, endBeat: number) => void;
  onOpenPianoRoll: (trackId: string) => void;
  masterVolume: number;
  onMasterVolumeChange: (vol: number) => void;
  masterLevels: { left: number; right: number };
  onDropVstEffect?: (trackId: string, vstPluginId: string) => void;
  bpm?: number;
}

export const ArrangementTimeline: React.FC<ArrangementTimelineProps> = ({
  tracks,
  selectedTrackId,
  currentBeat,
  isLooping,
  loopStartBeat,
  loopEndBeat,
  onSelectTrack,
  onUpdateTrack,
  onDeleteTrack,
  onScrubTimeline,
  onSetLoopRange,
  onOpenPianoRoll,
  masterVolume,
  onMasterVolumeChange,
  masterLevels,
  onDropVstEffect,
  bpm = 120,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const overviewRef = useRef<HTMLDivElement | null>(null);
  const rulerPlayheadRef = useRef<HTMLDivElement | null>(null);
  const timelinePlayheadRef = useRef<HTMLDivElement | null>(null);
  const audioEngine = AudioEngine.getInstance();

  // Dynamic Infinite Timeline Length: automatically extends infinitely as clips are dragged, stretched, or arranged
  const [extraTimelineBars, setExtraTimelineBars] = useState<number>(0);

  const furthestBeat = Math.max(
    64 * 4,
    ...(tracks.flatMap((t) => [
      ...t.notes.map((n) => n.startBeat + n.durationBeats),
      t.audioClip ? t.audioClip.startBeat + t.audioClip.durationBeats : 0,
    ]))
  );
  const totalBars = Math.max(64, Math.ceil((furthestBeat + 32) / 4)) + extraTimelineBars;

  // Horizontal Timeline Stretch / Zoom (36px to 280px per bar)
  const [pixelsPerBar, setPixelsPerBar] = useState<number>(84);
  const [rulerMode, setRulerMode] = useState<'both' | 'seconds' | 'bars'>('both');
  const [isTrackControlsMinimized, setIsTrackControlsMinimized] = useState<boolean>(false);

  const pixelsPerBeat = pixelsPerBar / 4;
  const timelinePixelWidth = totalBars * pixelsPerBar;

  const playheadX = currentBeat * pixelsPerBeat;
  const loopStartX = loopStartBeat * pixelsPerBeat;
  const loopEndX = loopEndBeat * pixelsPerBeat;
  const loopWidth = Math.max(12, loopEndX - loopStartX);

  // Track Vertical Resizing state
  const [globalTrackHeight, setGlobalTrackHeight] = useState<number>(80);
  const [resizingTrack, setResizingTrack] = useState<{
    trackId: string;
    startY: number;
    startHeight: number;
  } | null>(null);

  // Ableton-style Audio Clip Dragging & Resizing state
  const [draggingClip, setDraggingClip] = useState<{
    trackId: string;
    initialStartBeat: number;
    startX: number;
  } | null>(null);

  const [resizingClip, setResizingClip] = useState<{
    trackId: string;
    edge: 'left' | 'right';
    initialStartBeat: number;
    initialDurationBeats: number;
    startX: number;
  } | null>(null);

  // Locked 60 FPS Direct DOM Playhead Update Loop (bypasses React setState overhead)
  useEffect(() => {
    let animId: number;
    const renderPlayhead = () => {
      const exactBeat = audioEngine.getExactContinuousBeat();
      const x = exactBeat * pixelsPerBeat;
      if (rulerPlayheadRef.current) {
        rulerPlayheadRef.current.style.transform = `translate3d(${x}px, 0, 0)`;
      }
      if (timelinePlayheadRef.current) {
        timelinePlayheadRef.current.style.transform = `translate3d(${x}px, 0, 0)`;
      }
      animId = requestAnimationFrame(renderPlayhead);
    };
    animId = requestAnimationFrame(renderPlayhead);
    return () => cancelAnimationFrame(animId);
  }, [pixelsPerBeat, audioEngine]);

  // Handle Audio Clip Dragging & Edge Resizing
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      // Auto-scroll timeline when dragging close to right edge
      if (scrollContainerRef.current && e.clientX > window.innerWidth - 80) {
        scrollContainerRef.current.scrollLeft += 16;
      }

      if (draggingClip) {
        const deltaX = e.clientX - draggingClip.startX;
        const deltaBeats = Math.round((deltaX / pixelsPerBeat) * 4) / 4;
        const newStart = Math.max(0, draggingClip.initialStartBeat + deltaBeats);
        const trk = tracks.find((t) => t.id === draggingClip.trackId);
        if (trk) {
          if (trk.audioClip) {
            const clipDur = trk.audioClip.durationBeats || 32;
            if (newStart + clipDur >= (totalBars - 8) * 4) {
              setExtraTimelineBars((prev) => prev + 16);
            }
            onUpdateTrack(trk.id, {
              audioClip: { ...trk.audioClip, startBeat: newStart },
            });
          } else {
            // MIDI / Empty track clip drag
            const currentClipStart = trk.clipStartBeat ?? 0;
            const diff = newStart - currentClipStart;
            const clipDur = trk.clipDurationBeats ?? 16;
            if (newStart + clipDur >= (totalBars - 8) * 4) {
              setExtraTimelineBars((prev) => prev + 16);
            }
            const updatedNotes = (trk.notes || []).map((n) => ({
              ...n,
              startBeat: Math.max(0, n.startBeat + diff),
            }));
            onUpdateTrack(trk.id, {
              clipStartBeat: newStart,
              notes: updatedNotes,
            });
          }
        }
      } else if (resizingClip) {
        const deltaX = e.clientX - resizingClip.startX;
        const deltaBeats = Math.round((deltaX / pixelsPerBeat) * 4) / 4;
        const trk = tracks.find((t) => t.id === resizingClip.trackId);
        if (trk) {
          if (trk.audioClip) {
            if (resizingClip.edge === 'right') {
              const nextDur = Math.max(1, resizingClip.initialDurationBeats + deltaBeats);
              if (resizingClip.initialStartBeat + nextDur >= (totalBars - 8) * 4) {
                setExtraTimelineBars((prev) => prev + 16);
              }
              onUpdateTrack(trk.id, {
                audioClip: { ...trk.audioClip, durationBeats: nextDur },
              });
            } else {
              const nextStart = Math.max(
                0,
                Math.min(
                  resizingClip.initialStartBeat + resizingClip.initialDurationBeats - 1,
                  resizingClip.initialStartBeat + deltaBeats
                )
              );
              const nextDur = Math.max(
                1,
                resizingClip.initialDurationBeats - (nextStart - resizingClip.initialStartBeat)
              );
              onUpdateTrack(trk.id, {
                audioClip: { ...trk.audioClip, startBeat: nextStart, durationBeats: nextDur },
              });
            }
          } else {
            // MIDI / Empty track clip resize
            if (resizingClip.edge === 'right') {
              const nextDur = Math.max(1, resizingClip.initialDurationBeats + deltaBeats);
              if (resizingClip.initialStartBeat + nextDur >= (totalBars - 8) * 4) {
                setExtraTimelineBars((prev) => prev + 16);
              }
              onUpdateTrack(trk.id, {
                clipDurationBeats: nextDur,
              });
            } else {
              const nextStart = Math.max(
                0,
                Math.min(
                  resizingClip.initialStartBeat + resizingClip.initialDurationBeats - 1,
                  resizingClip.initialStartBeat + deltaBeats
                )
              );
              const nextDur = Math.max(
                1,
                resizingClip.initialDurationBeats - (nextStart - resizingClip.initialStartBeat)
              );
              const diff = nextStart - (trk.clipStartBeat ?? 0);
              const updatedNotes = (trk.notes || []).map((n) => ({
                ...n,
                startBeat: Math.max(0, n.startBeat + diff),
              }));
              onUpdateTrack(trk.id, {
                clipStartBeat: nextStart,
                clipDurationBeats: nextDur,
                notes: updatedNotes,
              });
            }
          }
        }
      }
    };

    const handleMouseUp = () => {
      if (draggingClip) setDraggingClip(null);
      if (resizingClip) setResizingClip(null);
    };

    if (draggingClip || resizingClip) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [draggingClip, resizingClip, pixelsPerBeat, tracks, onUpdateTrack]);

  // Overview Bar Viewport Lens state (normalized 0 to 1)
  const [viewportLens, setViewportLens] = useState<{ leftNorm: number; widthNorm: number }>({
    leftNorm: 0,
    widthNorm: 0.25,
  });
  const [isDraggingLens, setIsDraggingLens] = useState<boolean>(false);
  const [lensDragStartX, setLensDragStartX] = useState<number>(0);
  const [lensInitialLeftNorm, setLensInitialLeftNorm] = useState<number>(0);

  // Drag-to-loop state on Ruler
  const [isSelectingLoop, setIsSelectingLoop] = useState<boolean>(false);
  const [dragStartBeat, setDragStartBeat] = useState<number>(0);

  // Handle Track Resizing Drag
  const handleStartResizeTrack = (e: React.MouseEvent, trackId: string, currentH: number) => {
    e.preventDefault();
    e.stopPropagation();
    setResizingTrack({
      trackId,
      startY: e.clientY,
      startHeight: currentH,
    });
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!resizingTrack) return;
      const deltaY = e.clientY - resizingTrack.startY;
      const nextH = Math.max(48, Math.min(260, Math.round(resizingTrack.startHeight + deltaY)));
      onUpdateTrack(resizingTrack.trackId, { trackHeight: nextH });
    };

    const handleMouseUp = () => {
      if (resizingTrack) setResizingTrack(null);
    };

    if (resizingTrack) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [resizingTrack, onUpdateTrack]);

  // Sync Overview Lens with Timeline Scroll
  const updateViewportLens = () => {
    if (!scrollContainerRef.current) return;
    const container = scrollContainerRef.current;
    const scrollLeft = container.scrollLeft;
    // Exclude the 256px sticky right controls column from visible timeline width
    const visibleWidth = Math.max(100, container.clientWidth - 256);

    const leftNorm = Math.max(0, Math.min(1, scrollLeft / timelinePixelWidth));
    const widthNorm = Math.max(0.05, Math.min(1, visibleWidth / timelinePixelWidth));

    setViewportLens({ leftNorm, widthNorm });
  };

  useEffect(() => {
    updateViewportLens();
    window.addEventListener('resize', updateViewportLens);
    return () => window.removeEventListener('resize', updateViewportLens);
  }, [timelinePixelWidth]);

  // Click on Overview Bar to jump/scroll to that region
  const handleOverviewMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!overviewRef.current || !scrollContainerRef.current) return;
    const rect = overviewRef.current.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickNorm = Math.max(0, Math.min(1, clickX / rect.width));

    const lensLeft = viewportLens.leftNorm * rect.width;
    const lensRight = (viewportLens.leftNorm + viewportLens.widthNorm) * rect.width;

    if (clickX >= lensLeft && clickX <= lensRight) {
      // User grabbed inside the viewport lens box
      setIsDraggingLens(true);
      setLensDragStartX(e.clientX);
      setLensInitialLeftNorm(viewportLens.leftNorm);
    } else {
      // Jump view to click position and scrub
      const targetLeftNorm = Math.max(0, Math.min(1 - viewportLens.widthNorm, clickNorm - viewportLens.widthNorm / 2));
      scrollContainerRef.current.scrollLeft = targetLeftNorm * timelinePixelWidth;
      const targetBeat = clickNorm * totalBars * 4;
      onScrubTimeline(targetBeat);
      setIsDraggingLens(true);
      setLensDragStartX(e.clientX);
      setLensInitialLeftNorm(targetLeftNorm);
    }
  };

  // Dragging the Overview Viewport Lens
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDraggingLens || !overviewRef.current || !scrollContainerRef.current) return;
      const rect = overviewRef.current.getBoundingClientRect();
      const deltaX = e.clientX - lensDragStartX;
      const deltaNorm = deltaX / rect.width;

      const newLeftNorm = Math.max(
        0,
        Math.min(1 - viewportLens.widthNorm, lensInitialLeftNorm + deltaNorm)
      );

      scrollContainerRef.current.scrollLeft = newLeftNorm * timelinePixelWidth;
    };

    const handleMouseUp = () => {
      if (isDraggingLens) setIsDraggingLens(false);
    };

    if (isDraggingLens) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDraggingLens, lensDragStartX, lensInitialLeftNorm, viewportLens.widthNorm, timelinePixelWidth]);

  // Ruler click / drag-to-loop handler
  const handleRulerMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!scrollContainerRef.current) return;
    const rect = scrollContainerRef.current.getBoundingClientRect();
    const scrollLeft = scrollContainerRef.current.scrollLeft;
    const clickX = e.clientX - rect.left + scrollLeft;
    const clickedBeat = Math.max(0, clickX / pixelsPerBeat);

    // If shift key or clicked on top loop strip: start loop selection
    if (e.shiftKey || e.clientY - rect.top < 46) {
      setIsSelectingLoop(true);
      setDragStartBeat(clickedBeat);
      if (onSetLoopRange) {
        onSetLoopRange(clickedBeat, clickedBeat + 4);
      }
    } else {
      onScrubTimeline(clickedBeat);
    }
  };

  // Drag-to-loop mousemove
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isSelectingLoop || !scrollContainerRef.current) return;
      const rect = scrollContainerRef.current.getBoundingClientRect();
      const scrollLeft = scrollContainerRef.current.scrollLeft;
      const currentX = e.clientX - rect.left + scrollLeft;
      const currentBeatVal = Math.max(0, currentX / pixelsPerBeat);

      const start = Math.min(dragStartBeat, currentBeatVal);
      const end = Math.max(dragStartBeat, currentBeatVal);

      if (onSetLoopRange && Math.abs(end - start) >= 0.5) {
        onSetLoopRange(Math.floor(start * 2) / 2, Math.ceil(end * 2) / 2);
      }
    };

    const handleMouseUp = () => {
      if (isSelectingLoop) setIsSelectingLoop(false);
    };

    if (isSelectingLoop) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    }

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isSelectingLoop, dragStartBeat, pixelsPerBeat, onSetLoopRange]);

  return (
    <div className="flex-1 flex flex-col bg-[#141716] overflow-hidden select-none text-[#d6ded9]">
      {/* 1. ABLETON ARRANGEMENT OVERVIEW BAR (Small bar on top for full-song navigation) */}
      <div className="h-6 bg-[#111413] border-b border-[#252c28] flex items-center px-2 shrink-0 relative select-none">
        {/* Left Label */}
        <div className="flex items-center gap-1.5 text-[9px] font-mono text-[#6c7d74] mr-2 shrink-0">
          <MoveHorizontal className="w-3 h-3 text-[#57d99f]" />
          <span className="hidden sm:inline uppercase font-bold tracking-wider">Overview</span>
        </div>

        {/* Small Navigation Bar Canvas */}
        <div
          ref={overviewRef}
          onMouseDown={handleOverviewMouseDown}
          className="flex-1 h-3.5 bg-[#171b19] border border-[#232b27] rounded-xs relative cursor-pointer overflow-hidden"
          title="Drag the highlighted lens or click to scroll anywhere in the 64-bar arrangement"
        >
          {/* Mini Track Silhouettes */}
          <div className="absolute inset-0 flex flex-col justify-around py-0.5 opacity-40 pointer-events-none">
            {tracks.slice(0, 4).map((t) => (
              <div
                key={t.id}
                className="h-0.5 mx-0.5 rounded-full"
                style={{ backgroundColor: t.color, width: t.notes.length > 0 ? '70%' : '50%' }}
              />
            ))}
          </div>

          {/* Mini Loop Region Marker */}
          {isLooping && (
            <div
              className="absolute top-0 bottom-0 bg-[#57d99f]/30 border-x border-[#57d99f] pointer-events-none"
              style={{
                left: `${(loopStartBeat / (totalBars * 4)) * 100}%`,
                width: `${((loopEndBeat - loopStartBeat) / (totalBars * 4)) * 100}%`,
              }}
            />
          )}

          {/* Mini Playhead Marker */}
          <div
            className="absolute top-0 bottom-0 w-0.5 bg-[#57d99f] pointer-events-none z-10"
            style={{ left: `${(currentBeat / (totalBars * 4)) * 100}%` }}
          />

          {/* DRAGGABLE VIEWPORT LENS (Ableton Overview Box) */}
          <div
            className={`absolute top-0 bottom-0 rounded-xs transition-colors cursor-grab active:cursor-grabbing border-y border-x border-[#57d99f] ${
              isDraggingLens
                ? 'bg-[#57d99f]/35 shadow-sm shadow-[#57d99f]/40'
                : 'bg-[#57d99f]/20 hover:bg-[#57d99f]/28'
            }`}
            style={{
              left: `${viewportLens.leftNorm * 100}%`,
              width: `${viewportLens.widthNorm * 100}%`,
            }}
          >
            {/* Small drag grip handle lines */}
            <div className="absolute inset-y-0 left-1 w-0.5 bg-[#57d99f]/70" />
            <div className="absolute inset-y-0 right-1 w-0.5 bg-[#57d99f]/70" />
          </div>
        </div>

        {/* Timeline Stretch / Zoom in detailed Seconds or Bars */}
        <div className="flex items-center gap-1.5 ml-3 shrink-0">
          <div className="flex items-center gap-1 bg-[#131715] px-1.5 py-0.5 rounded border border-[#232b26] text-[8.5px] font-mono">
            <span className="text-[#6c7d74]">Zoom:</span>
            <button
              onClick={() => setPixelsPerBar((p) => Math.max(40, p - 16))}
              className="px-1 text-[#8e9e95] hover:text-[#57d99f] font-bold"
              title="Zoom Out"
            >
              -
            </button>
            <input
              type="range"
              min={40}
              max={260}
              step={4}
              value={pixelsPerBar}
              onChange={(e) => setPixelsPerBar(parseInt(e.target.value))}
              className="w-14 h-1 bg-[#232b26] rounded appearance-none cursor-pointer accent-[#57d99f]"
              title="Drag to stretch or compress timeline in detailed seconds"
            />
            <button
              onClick={() => setPixelsPerBar((p) => Math.min(260, p + 16))}
              className="px-1 text-[#8e9e95] hover:text-[#57d99f] font-bold"
              title="Zoom In"
            >
              +
            </button>
          </div>

          {/* Time Ruler Mode Switcher (Both, Seconds, Bars) */}
          <div className="flex items-center bg-[#131715] p-0.5 rounded border border-[#232b26] text-[8px] font-mono">
            <button
              onClick={() => setRulerMode('both')}
              className={`px-1.5 py-0.2 rounded transition-colors ${
                rulerMode === 'both' ? 'bg-[#57d99f] text-stone-950 font-bold' : 'text-[#7e8f86]'
              }`}
              title="Show both Bar Numbers and Time in Seconds"
            >
              Bar + Sec
            </button>
            <button
              onClick={() => setRulerMode('seconds')}
              className={`px-1.5 py-0.2 rounded transition-colors ${
                rulerMode === 'seconds' ? 'bg-[#57d99f] text-stone-950 font-bold' : 'text-[#7e8f86]'
              }`}
              title="Show Detailed Seconds (1s, 2s, 3s...)"
            >
              Secs
            </button>
            <button
              onClick={() => setRulerMode('bars')}
              className={`px-1.5 py-0.2 rounded transition-colors ${
                rulerMode === 'bars' ? 'bg-[#57d99f] text-stone-950 font-bold' : 'text-[#7e8f86]'
              }`}
              title="Show Musical Bars (1, 2, 3...)"
            >
              Bars
            </button>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => setExtraTimelineBars((b) => b + 32)}
              className="px-1.5 py-0.5 rounded bg-[#1c2420] hover:bg-[#25332c] border border-[#2c3d33] text-[#57d99f] text-[8px] font-mono font-bold flex items-center gap-0.5 transition-colors shadow-xs"
              title="Extend Timeline by 32 Bars to infinity"
            >
              +32 Bars
            </button>
            <div className="text-[9px] font-mono text-[#6c7d74] shrink-0">
              <span className="text-[#57d99f] font-bold">{totalBars}</span> Bars (
              {Math.round(((totalBars * 4) / (bpm || 120)) * 60)}s)
            </div>
          </div>
        </div>
      </div>

      {/* 2. MAIN UNIFIED TIMELINE SCROLL CONTAINER */}
      <div
        ref={scrollContainerRef}
        onScroll={updateViewportLens}
        className="flex-1 overflow-x-auto overflow-y-auto relative"
      >
        {/* Full Timeline Canvas width + sticky right column */}
        <div
          className="flex flex-col relative"
          style={{ width: `${timelinePixelWidth + (isTrackControlsMinimized ? 36 : 256)}px`, minWidth: '100%' }}
        >
          {/* HEADER ROW: Ruler + Sticky Right Track Controls Header */}
          <div className="flex h-9 bg-[#181c1a] border-b border-[#252c28] sticky top-0 z-30 shrink-0">
            {/* Ruler Canvas spanning full totalBars */}
            <div
              onMouseDown={handleRulerMouseDown}
              className="h-full relative cursor-crosshair select-none"
              style={{ width: `${timelinePixelWidth}px` }}
              title="Click to scrub playhead, drag on top to select loop region"
            >
              {/* Loop Scrubber Strip on Top */}
              <div className="absolute top-0 left-0 right-0 h-3 bg-[#131615] border-b border-[#232926] z-10">
                {isLooping && (
                  <div
                    className="absolute top-0 bottom-0 bg-[#57d99f] rounded-xs z-20 flex items-center justify-between px-1 cursor-grab"
                    style={{ left: `${loopStartX}px`, width: `${loopWidth}px` }}
                  >
                    <span className="text-[8px] font-bold text-stone-950 font-mono select-none">[</span>
                    <span className="text-[8px] font-bold text-stone-950 font-mono tracking-wider uppercase truncate">
                      LOOP
                    </span>
                    <span className="text-[8px] font-bold text-stone-950 font-mono select-none">]</span>
                  </div>
                )}
              </div>

              {/* Direct DOM Playhead Triangle Cursor on Top */}
              <div
                ref={rulerPlayheadRef}
                className="absolute top-2 w-0 h-0 border-l-[4px] border-l-transparent border-r-[4px] border-r-transparent border-t-[6px] border-t-[#57d99f] z-30 pointer-events-none -translate-x-1/2 will-change-transform"
                style={{ left: 0, transform: `translate3d(${playheadX}px, 0, 0)` }}
              />

              {/* Measure Numbers & Seconds Ruler across all bars */}
              <div className="flex items-end h-full pt-3">
                {Array.from({ length: totalBars }).map((_, barIdx) => {
                  const barNum = barIdx + 1;
                  const isMajor = barNum % 4 === 1;
                  const barSecExact = ((barIdx * 4) / (bpm || 120)) * 60;
                  const barSeconds = Math.round(barSecExact);
                  const minutes = Math.floor(barSeconds / 60);
                  const secs = barSeconds % 60;
                  const timeString = `${minutes}:${secs < 10 ? '0' : ''}${secs}`;

                  return (
                    <div
                      key={barIdx}
                      className="shrink-0 h-full border-r border-[#222825] flex flex-col justify-end pb-0.5 pl-1.5 font-mono text-[#6c7d74]"
                      style={{ width: `${pixelsPerBar}px` }}
                    >
                      {(rulerMode === 'both' || rulerMode === 'bars') && (
                        <span className={isMajor ? 'font-bold text-[#8e9e95] text-[10px]' : 'text-[8.5px] opacity-50'}>
                          {barNum}
                        </span>
                      )}
                      {(rulerMode === 'both' || rulerMode === 'seconds') && (
                        <span className="text-[7.5px] text-[#57d99f]/90 leading-none font-bold">
                          {pixelsPerBar >= 110 ? `${barSecExact.toFixed(1)}s` : `${timeString}`}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* STICKY RIGHT COLUMN HEADER: Track Controls & Global Height Zoom */}
            {isTrackControlsMinimized ? (
              <div className="sticky right-0 w-9 border-l border-[#252c28] bg-[#161a18] shrink-0 z-40 shadow-[-4px_0_12px_rgba(0,0,0,0.5)] flex items-center justify-center">
                <button
                  onClick={() => setIsTrackControlsMinimized(false)}
                  className="w-full h-full flex items-center justify-center text-[#7a8c82] hover:text-[#57d99f] transition-colors"
                  title="Expand Track Controls (Show volume, knobs, solo, mute)"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="sticky right-0 w-64 border-l border-[#252c28] px-2 flex items-center justify-between text-[10px] font-bold uppercase text-[#7a8c82] bg-[#161a18] shrink-0 z-40 shadow-[-4px_0_12px_rgba(0,0,0,0.5)]">
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setIsTrackControlsMinimized(true)}
                    className="p-1 rounded text-[#7a8c82] hover:text-[#57d99f] hover:bg-[#202522] transition-colors"
                    title="Minimize Track Controls to right wall"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                  <span>Track Controls</span>
                </div>
                <div className="flex items-center gap-1 font-mono text-[9px] lowercase">
                  <span className="text-[#5e7066] uppercase text-[8px] mr-0.5 hidden sm:inline">H:</span>
                  {[
                    { label: 'S', h: 54 },
                    { label: 'M', h: 80 },
                    { label: 'L', h: 128 },
                  ].map((z) => (
                    <button
                      key={z.label}
                      onClick={() => {
                        setGlobalTrackHeight(z.h);
                        tracks.forEach((t) => onUpdateTrack(t.id, { trackHeight: z.h }));
                      }}
                      className={`px-1.5 py-0.2 rounded transition-colors uppercase font-bold ${
                        globalTrackHeight === z.h
                          ? 'bg-[#57d99f] text-stone-950'
                          : 'bg-[#222926] text-[#8e9e95] hover:text-white'
                      }`}
                      title={`Set all track heights to ${z.h}px (${z.label})`}
                    >
                      {z.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* SINGLE DIRECT DOM TIMELINE PLAYHEAD LINE (Spans all tracks) */}
          <div
            ref={timelinePlayheadRef}
            className="absolute top-9 bottom-0 w-0.5 bg-[#57d99f] z-30 pointer-events-none shadow-[0_0_8px_#57d99f] will-change-transform"
            style={{ left: 0, transform: `translate3d(${playheadX}px, 0, 0)` }}
          />

          {/* PRECISE ABLETON STRAIGHT TRANSLUCENT VERTICAL GRIDLINES (Full height across all tracks) */}
          <div
            className="absolute top-9 bottom-0 pointer-events-none z-10 flex overflow-hidden"
            style={{ width: `${timelinePixelWidth}px` }}
          >
            {Array.from({ length: totalBars }).map((_, barIdx) => {
              const isMajor = (barIdx + 1) % 4 === 1;
              return (
                <div
                  key={barIdx}
                  className={`h-full shrink-0 flex ${
                    isMajor ? 'border-r-2 border-[#57d99f]/35' : 'border-r border-[#3a4d42]/70'
                  }`}
                  style={{ width: `${pixelsPerBar}px` }}
                >
                  {/* Straight vertical beat hairlines inside each bar */}
                  {pixelsPerBar >= 48 && (
                    <>
                      <div className="h-full flex-1 border-r border-[#2a3830]/45" />
                      <div className="h-full flex-1 border-r border-[#364b3e]/60" />
                      <div className="h-full flex-1 border-r border-[#2a3830]/45" />
                      <div className="h-full flex-1" />
                    </>
                  )}
                </div>
              );
            })}
          </div>

          {/* BLANK PROJECT EMPTY STATE (When tracks is []) */}
          {tracks.length === 0 && (
            <div className="h-64 flex flex-col items-center justify-center text-center p-6 text-[#7e8f86] border-b border-[#202723]">
              <div className="w-12 h-12 rounded-full bg-[#18201b] border border-[#26352b] flex items-center justify-center text-[#57d99f] mb-3">
                <Sparkles className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-bold text-white mb-1">Clean Blank Project Boot</h3>
              <p className="text-xs text-[#a5b5ad] max-w-md mb-4 leading-relaxed">
                Zero preloaded dummy tracks. Drag and drop samples from the Studio Browser or click below to start producing.
              </p>
            </div>
          )}

          {/* TRACK ROWS (Waveform / Notes Lane + Sticky Right Controls + Bottom Drag Resizer) */}
          {tracks.map((track) => {
            const isSelected = track.id === selectedTrackId;
            const trackH = track.trackHeight || globalTrackHeight;
            const isCompact = trackH < 66;

            return (
              <div
                key={track.id}
                onClick={() => {
                  onSelectTrack(track.id);
                  onOpenPianoRoll(track.id);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'copy';
                }}
                onDrop={async (e) => {
                  e.preventDefault();
                  // Calculate exact drop beat relative to timeline track
                  const laneRect = e.currentTarget.getBoundingClientRect();
                  const scrollLeft = scrollContainerRef.current?.scrollLeft || 0;
                  const dropX = e.clientX - laneRect.left + scrollLeft;
                  const dropBeat = Math.max(0, Math.round((dropX / pixelsPerBeat) * 4) / 4);

                  // 1. Native desktop audio file dropped
                  if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                    const file = e.dataTransfer.files[0];
                    if (file && (file.type.startsWith('audio/') || /\.(mp3|wav|ogg|flac|m4a|aac)$/i.test(file.name))) {
                      try {
                        const res = await audioEngine.decodeAudioFile(file);
                        const durBeats = Math.max(4, Math.round((res.buffer.duration / (60 / (bpm || 120))) * 4) / 4);
                        onUpdateTrack(track.id, {
                          name: file.name.replace(/\.[^/.]+$/, ''),
                          type: 'audio',
                          audioClip: {
                            id: `clip_${Date.now()}`,
                            name: file.name,
                            bufferId: res.bufferId,
                            startBeat: dropBeat,
                            durationBeats: durBeats,
                            peaks: res.peaks,
                          },
                        });
                        return;
                      } catch {
                        // ignore
                      }
                    }
                  }

                  // 2. Studio Browser sample item dropped
                  const sampleDataStr = e.dataTransfer.getData('application/json');
                  if (sampleDataStr) {
                    try {
                      const sampleItem = JSON.parse(sampleDataStr);
                      if (sampleItem && sampleItem.name) {
                        const ctx = audioEngine.getContext();
                        if (ctx) {
                          const buf = generateSampleAudioBuffer(ctx, sampleItem);
                          const bufId = `buf_${Date.now()}`;
                          audioEngine.storeAudioBuffer(bufId, buf);
                          const durBeats = Math.max(4, Math.round((sampleItem.durationSeconds / (60 / (bpm || 120))) * 4) / 4);

                          if (track.instrumentType === 'sampler') {
                            onUpdateTrack(track.id, {
                              sampleBufferId: bufId,
                              sampleFileName: sampleItem.name,
                              samplePeaks: sampleItem.peaks,
                              sampleDurationSeconds: sampleItem.durationSeconds,
                            });
                          } else {
                            onUpdateTrack(track.id, {
                              name: sampleItem.name.replace(/\.[^/.]+$/, ''),
                              type: 'audio',
                              audioClip: {
                                id: `clip_${Date.now()}`,
                                name: sampleItem.name,
                                bufferId: bufId,
                                startBeat: dropBeat,
                                durationBeats: durBeats,
                                peaks: sampleItem.peaks || [0.9, 0.7, 0.5, 0.3],
                              },
                            });
                          }
                        }
                        return;
                      }
                    } catch {
                      // ignore
                    }
                  }

                  // 3. VST Effect drop
                  const vstId = e.dataTransfer.getData('vst-id') || e.dataTransfer.getData('text/plain');
                  if (vstId && onDropVstEffect) {
                    onDropVstEffect(track.id, vstId);
                  }
                }}
                className={`border-b flex items-stretch transition-colors cursor-pointer relative select-none ${
                  isSelected
                    ? 'bg-[#1a211d]/90 border-[#2c3731]'
                    : 'bg-[#141716]/80 border-[#1c221f] hover:bg-[#171c19]/90'
                }`}
                style={{ height: `${trackH}px` }}
              >
                {/* 1. Track Timeline Lane spanning full 64-bar width */}
                <div
                  className="relative h-full flex items-center px-2 shrink-0 overflow-hidden"
                  style={{ width: `${timelinePixelWidth}px` }}
                >
                  {/* Loop Region Highlight Overlay */}
                  {isLooping && (
                    <div
                      className="absolute top-0 bottom-0 bg-[#57d99f]/5 border-x border-[#57d99f]/20 pointer-events-none z-10"
                      style={{ left: `${loopStartX}px`, width: `${loopWidth}px` }}
                    />
                  )}

                  {/* Audio Clip with Ableton-style Drag & Resize + HTML5 Canvas Waveform */}
                  {track.type === 'audio' && track.audioClip ? (
                    <div
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        setDraggingClip({
                          trackId: track.id,
                          initialStartBeat: track.audioClip!.startBeat || 0,
                          startX: e.clientX,
                        });
                      }}
                      className="absolute top-1 bottom-1 rounded border overflow-hidden flex flex-col justify-between shadow-sm group select-none cursor-move transition-shadow hover:shadow-md"
                      style={{
                        left: `${(track.audioClip.startBeat || 0) * pixelsPerBeat}px`,
                        width: `${Math.max(40, (track.audioClip.durationBeats || 32) * pixelsPerBeat)}px`,
                        backgroundColor: `${track.color}18`,
                        borderColor: track.color,
                      }}
                      title="Drag header to move clip horizontally • Drag edges to trim/resize"
                    >
                      {/* Clip Header with Name & Duration */}
                      <div className="flex items-center justify-between px-1.5 py-0.5 bg-[#121614]/90 border-b border-[#222a25] text-[9px] font-semibold truncate shrink-0" style={{ color: track.color }}>
                        <div className="flex items-center gap-1 truncate">
                          <GripHorizontal className="w-2.5 h-2.5 opacity-60" />
                          <span className="truncate">{track.audioClip.name || track.name}</span>
                        </div>
                        <span className="text-[7.5px] font-mono text-[#7e8f86] shrink-0">
                          {track.audioClip.durationBeats || 32}b
                        </span>
                      </div>

                      {/* HTML5 Canvas Waveform Rendering with precise decimation */}
                      <div className="flex-1 relative overflow-hidden px-1 py-0.5">
                        <CanvasWaveform
                          peaks={track.audioClip.peaks || []}
                          color={track.color}
                          trimStart={track.audioClip.trimStart}
                          trimEnd={track.audioClip.trimEnd}
                          height={Math.max(16, trackH - 36)}
                          beats={track.audioClip.durationBeats || 32}
                        />
                      </div>

                      {/* Left Trim Handle */}
                      <div
                        onMouseDown={(e) => {
                          e.stopPropagation();
                          setResizingClip({
                            trackId: track.id,
                            edge: 'left',
                            initialStartBeat: track.audioClip!.startBeat || 0,
                            initialDurationBeats: track.audioClip!.durationBeats || 32,
                            startX: e.clientX,
                          });
                        }}
                        className="absolute left-0 top-0 bottom-0 w-2.5 cursor-ew-resize hover:bg-white/40 active:bg-white/80 transition-colors z-20"
                        title="Trim Start"
                      />

                      {/* Right Trim Handle */}
                      <div
                        onMouseDown={(e) => {
                          e.stopPropagation();
                          setResizingClip({
                            trackId: track.id,
                            edge: 'right',
                            initialStartBeat: track.audioClip!.startBeat || 0,
                            initialDurationBeats: track.audioClip!.durationBeats || 32,
                            startX: e.clientX,
                          });
                        }}
                        className="absolute right-0 top-0 bottom-0 w-2.5 cursor-ew-resize hover:bg-white/40 active:bg-white/80 transition-colors z-20"
                        title="Resize / Extend End"
                      />
                    </div>
                  ) : (
                    /* MIDI / Instrument / Empty Track Ableton-style Movable & Stretchable Clip */
                    (() => {
                      const midiClipStart = track.clipStartBeat ?? 0;
                      const midiClipDur = track.clipDurationBeats ?? 16;
                      const midiClipWidth = Math.max(48, midiClipDur * pixelsPerBeat);
                      const isEmptyTrack = track.instrumentType === 'empty' || track.instrumentType === 'none';

                      return (
                        <div
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            setDraggingClip({
                              trackId: track.id,
                              initialStartBeat: midiClipStart,
                              startX: e.clientX,
                            });
                          }}
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            onSelectTrack(track.id);
                            onOpenPianoRoll(track.id);
                          }}
                          className="absolute top-1 bottom-1 rounded border overflow-hidden flex flex-col justify-between shadow-sm group select-none cursor-move transition-shadow hover:shadow-md"
                          style={{
                            left: `${midiClipStart * pixelsPerBeat}px`,
                            width: `${midiClipWidth}px`,
                            backgroundColor: `${track.color}18`,
                            borderColor: track.color,
                          }}
                          title="Drag header to move MIDI clip • Drag edges to stretch/trim • Double click to open Piano Roll"
                        >
                          {/* Clip Header with Name & Duration */}
                          <div
                            className="flex items-center justify-between px-1.5 py-0.5 bg-[#121614]/90 border-b border-[#222a25] text-[9px] font-semibold truncate shrink-0"
                            style={{ color: track.color }}
                          >
                            <div className="flex items-center gap-1 truncate">
                              <GripHorizontal className="w-2.5 h-2.5 opacity-60" />
                              <span className="truncate">
                                {isEmptyTrack
                                  ? `${track.name} (Notes Only)`
                                  : track.notes && track.notes.length > 0
                                  ? `${track.name} (${track.notes.length} ${track.instrumentType === 'drums' ? 'Drum' : 'MIDI'} Notes)`
                                  : `${track.name} (MIDI)`}
                              </span>
                            </div>
                            <span className="text-[7.5px] font-mono text-[#7e8f86] shrink-0">
                              {midiClipDur}b
                            </span>
                          </div>

                          {/* Notes preview visualization */}
                          <div className="flex-1 relative overflow-hidden px-1 py-0.5">
                            {track.notes && track.notes.length > 0 ? (
                              track.notes.map((n) => {
                                const relBeat = n.startBeat - midiClipStart;
                                if (relBeat + n.durationBeats < 0 || relBeat > midiClipDur) return null;
                                const noteLeft = relBeat * pixelsPerBeat;
                                const noteWidth = Math.max(3, n.durationBeats * pixelsPerBeat);
                                const noteTop = Math.max(4, Math.min(84, 100 - ((n.pitch - 36) / 48) * 100));

                                return (
                                  <div
                                    key={n.id}
                                    className="absolute h-1.5 rounded-xs shadow-xs"
                                    style={{
                                      left: `${noteLeft}px`,
                                      width: `${noteWidth}px`,
                                      top: `${noteTop}%`,
                                      backgroundColor: track.color,
                                    }}
                                  />
                                );
                              })
                            ) : (
                              <div className="h-full flex items-center justify-center text-[8px] font-mono text-[#6c7d74] italic">
                                {isEmptyTrack ? 'Double click to write notes' : 'Empty MIDI clip'}
                              </div>
                            )}
                          </div>

                          {/* Left Trim Handle */}
                          <div
                            onMouseDown={(e) => {
                              e.stopPropagation();
                              setResizingClip({
                                trackId: track.id,
                                edge: 'left',
                                initialStartBeat: midiClipStart,
                                initialDurationBeats: midiClipDur,
                                startX: e.clientX,
                              });
                            }}
                            className="absolute left-0 top-0 bottom-0 w-2.5 cursor-ew-resize hover:bg-white/40 active:bg-white/80 transition-colors z-20"
                            title="Trim / Move Start"
                          />

                          {/* Right Trim Handle */}
                          <div
                            onMouseDown={(e) => {
                              e.stopPropagation();
                              setResizingClip({
                                trackId: track.id,
                                edge: 'right',
                                initialStartBeat: midiClipStart,
                                initialDurationBeats: midiClipDur,
                                startX: e.clientX,
                              });
                            }}
                            className="absolute right-0 top-0 bottom-0 w-2.5 cursor-ew-resize hover:bg-white/40 active:bg-white/80 transition-colors z-20"
                            title="Stretch / Extend End"
                          />
                        </div>
                      );
                    })()
                  )}
                </div>

                {/* 2. STICKY RIGHTMOST Track Controls (Ableton Live Style: docked on the right) */}
                {isTrackControlsMinimized ? (
                  <div
                    className="sticky right-0 w-9 border-l border-[#252c28] py-1 flex flex-col items-center justify-between shrink-0 bg-[#181c1a] z-30 shadow-[-4px_0_12px_rgba(0,0,0,0.5)] overflow-hidden"
                    style={{ borderRight: `3px solid ${track.color}` }}
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0 mt-0.5"
                      style={{ backgroundColor: track.color }}
                      title={track.name}
                    />
                    <div className="flex flex-col items-center gap-1 my-auto">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onUpdateTrack(track.id, { solo: !track.solo });
                        }}
                        className={`w-5 h-4 text-[8px] font-bold rounded flex items-center justify-center transition-colors ${
                          track.solo
                            ? 'bg-blue-400 text-stone-950'
                            : 'bg-[#222825] text-[#8e9e95] hover:text-white'
                        }`}
                        title="Solo Track"
                      >
                        S
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onUpdateTrack(track.id, { mute: !track.mute });
                        }}
                        className={`w-5 h-4 text-[8px] font-bold rounded flex items-center justify-center transition-colors ${
                          track.mute
                            ? 'bg-red-500 text-white'
                            : 'bg-[#222825] text-[#8e9e95] hover:text-white'
                        }`}
                        title="Mute Track"
                      >
                        M
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    className="sticky right-0 w-64 border-l border-[#252c28] p-2 flex flex-col justify-between shrink-0 bg-[#181c1a] z-30 shadow-[-4px_0_12px_rgba(0,0,0,0.5)] overflow-hidden"
                    style={{ borderRight: `4px solid ${track.color}` }}
                  >
                    {/* Track Name + Type + Delete button */}
                    <div className="flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1.5 overflow-hidden">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: track.color }}
                        />
                        <span className="text-xs font-bold text-[#e6ece9] truncate">
                          {track.name}
                        </span>
                      </div>

                    <div className="flex items-center gap-1">
                      <span className="text-[9px] font-mono uppercase bg-[#141615] px-1 py-0.5 rounded text-[#6c7d74]">
                        {track.instrumentType || track.type}
                      </span>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteTrack(track.id);
                        }}
                        className="p-1 rounded text-[#6c7d74] hover:text-red-400 hover:bg-red-950/30 transition-colors"
                        title="Delete Track"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  {/* Solo, Mute, and Volume Slider Section */}
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onUpdateTrack(track.id, { solo: !track.solo });
                      }}
                      className={`px-2 py-0.5 text-[10px] font-bold rounded transition-colors ${
                        track.solo
                          ? 'bg-blue-400 text-stone-950'
                          : 'bg-[#252c28] text-[#a5b5ad] hover:text-white'
                      }`}
                      title="Solo Track"
                    >
                      S
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        onUpdateTrack(track.id, { mute: !track.mute });
                      }}
                      className={`px-2 py-0.5 text-[10px] font-bold rounded transition-colors ${
                        track.mute
                          ? 'bg-red-500 text-white'
                          : 'bg-[#252c28] text-[#a5b5ad] hover:text-white'
                      }`}
                      title="Mute Track"
                    >
                      M
                    </button>

                    {/* Volume Slider */}
                    <div className="flex-1 flex items-center gap-1 ml-1" onClick={(e) => e.stopPropagation()}>
                      <Volume2 className="w-3 h-3 text-[#6c7d74] shrink-0" />
                      <input
                        type="range"
                        min={0}
                        max={1.2}
                        step={0.01}
                        value={track.volume}
                        onChange={(e) =>
                          onUpdateTrack(track.id, { volume: parseFloat(e.target.value) })
                        }
                        className="w-full h-1 bg-[#252c28] rounded appearance-none cursor-pointer accent-[#57d99f]"
                      />
                      <span className="text-[9px] font-mono text-[#8e9e95] w-6 text-right">
                        {Math.round(track.volume * 100)}%
                      </span>
                    </div>
                  </div>

                  {/* Pan, Reverb, and Pitch Rotary Knobs (Ableton Style Precision Rotary Dials) */}
                  {!isCompact && (
                    <div
                      className="flex items-center justify-around pt-1 border-t border-[#202723]"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <RotaryKnob
                        label="PAN"
                        value={track.pan}
                        min={-1}
                        max={1}
                        step={0.02}
                        defaultValue={0}
                        size={trackH > 100 ? 28 : 22}
                        color="#57d99f"
                        formatValue={(v) => {
                          if (Math.abs(v) < 0.04) return 'C';
                          return v < 0 ? `${Math.round(-v * 50)}L` : `${Math.round(v * 50)}R`;
                        }}
                        onChange={(newPan) => onUpdateTrack(track.id, { pan: newPan })}
                      />

                      <RotaryKnob
                        label="REV"
                        value={track.fx.reverbMix}
                        min={0}
                        max={1}
                        step={0.01}
                        defaultValue={0}
                        size={trackH > 100 ? 28 : 22}
                        color="#9be28f"
                        formatValue={(v) => `${Math.round(v * 100)}%`}
                        onChange={(newRev) =>
                          onUpdateTrack(track.id, { fx: { ...track.fx, reverbMix: newRev } })
                        }
                      />

                      <RotaryKnob
                        label="PITCH"
                        value={track.fx.pitchSemitones ?? 0}
                        min={-24}
                        max={24}
                        step={1}
                        defaultValue={0}
                        size={trackH > 100 ? 28 : 22}
                        color="#c0a9cc"
                        formatValue={(v) => (v > 0 ? `+${v}st` : `${v}st`)}
                        onChange={(newPitch) =>
                          onUpdateTrack(track.id, { fx: { ...track.fx, pitchSemitones: newPitch } })
                        }
                      />
                    </div>
                  )}
                </div>
              )}

                {/* Bottom Draggable Resizing Edge Handle */}
                <div
                  onMouseDown={(e) => handleStartResizeTrack(e, track.id, trackH)}
                  className="absolute bottom-0 left-0 right-0 h-2 cursor-row-resize hover:bg-[#57d99f]/60 transition-colors z-40 group flex items-center justify-center select-none"
                  title="Drag up or down to resize track lane height"
                >
                  <div className="w-16 h-0.5 bg-transparent group-hover:bg-stone-950 rounded-full transition-colors" />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Master Output Section on Bottom-Right */}
      <div className="h-6 bg-[#161a18] border-t border-[#252c28] px-3 flex items-center justify-between text-xs text-[#a5b5ad] shrink-0">
        <div className="flex items-center gap-3">
          <span className="font-bold text-[10px] text-[#57d99f] uppercase tracking-wide">
            Master Bus
          </span>
          <div className="flex items-center gap-1.5 w-36">
            <Volume2 className="w-3.5 h-3.5 text-[#57d99f]" />
            <input
              type="range"
              min={0}
              max={1.5}
              step={0.01}
              value={masterVolume}
              onChange={(e) => onMasterVolumeChange(parseFloat(e.target.value))}
              className="w-full h-1 bg-[#232b27] rounded appearance-none cursor-pointer accent-[#57d99f]"
            />
          </div>
          <span className="text-[10px] font-mono text-[#8e9e95]">
            {Math.round(masterVolume * 100)}%
          </span>
        </div>

        {/* Master Stereo VU Meters */}
        <div className="flex items-center gap-1.5">
          <span className="text-[9px] font-mono text-[#6c7d74]">L</span>
          <div className="w-20 h-2 bg-[#121514] rounded-xs overflow-hidden flex border border-[#242c27]">
            <div
              className="h-full bg-gradient-to-r from-[#57d99f] via-[#9be28f] to-red-500 transition-all duration-75"
              style={{ width: `${masterLevels.left}%` }}
            />
          </div>
          <span className="text-[9px] font-mono text-[#6c7d74]">R</span>
          <div className="w-20 h-2 bg-[#121514] rounded-xs overflow-hidden flex border border-[#242c27]">
            <div
              className="h-full bg-gradient-to-r from-[#57d99f] via-[#9be28f] to-red-500 transition-all duration-75"
              style={{ width: `${masterLevels.right}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
