import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AudioClipData, MidiClipData, MidiNote, Track } from '../types/daw';
import { getTrackAudioClips, getTrackMidiClips } from '../utils/timelineClips';
import type { BottomDeckTabId } from '../utils/workspaceManager';

interface MiniClipPreviewChipProps {
  track?: Track;
  selectedClip?: { trackId: string; clipId: string; clipKind: 'audio' | 'midi' } | null;
  bpm?: number;
  isDeckMinimized?: boolean;
  openOnHoverNear?: boolean;
  onClickOpen: (targetTab: BottomDeckTabId) => void;
}

export const MiniClipPreviewChip: React.FC<MiniClipPreviewChipProps> = ({
  track,
  selectedClip,
  bpm = 120,
  isDeckMinimized = false,
  openOnHoverNear,
  onClickOpen,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hoverTimerRef = useRef<number | null>(null);
  const [isNearHovered, setIsNearHovered] = useState(false);
  const shouldOpenOnHoverNear = openOnHoverNear ?? isDeckMinimized;

  const clearHoverTimer = useCallback(() => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearHoverTimer, [clearHoverTimer]);

  const previewInfo = useMemo(() => {
    if (!track) return null;

    const audioClips: AudioClipData[] = getTrackAudioClips(track);
    const midiClips: MidiClipData[] = getTrackMidiClips(track);

    const activeAudioClip =
      (selectedClip?.trackId === track.id && selectedClip.clipKind === 'audio'
        ? audioClips.find((c) => c.id === selectedClip.clipId)
        : undefined) ||
      audioClips[0] ||
      track.audioClip;

    const activeMidiClip =
      (selectedClip?.trackId === track.id && selectedClip.clipKind === 'midi'
        ? midiClips.find((c) => c.id === selectedClip.clipId)
        : undefined) || midiClips[0];

    const isAudioMode =
      track.type === 'audio' ||
      track.instrumentType === 'sampler' ||
      (Boolean(activeAudioClip) && (track.notes?.length || 0) === 0);

    if (isAudioMode) {
      const peaks =
        activeAudioClip?.peaks && activeAudioClip.peaks.length > 0
          ? activeAudioClip.peaks
          : track.samplePeaks && track.samplePeaks.length > 0
          ? track.samplePeaks
          : [0.65, 0.45, 0.8, 0.35, 0.72, 0.52, 0.9, 0.48, 0.32, 0.62, 0.4, 0.25];
      const clipBpm = Math.round(
        activeAudioClip?.sourceBpm ||
          activeAudioClip?.detectedBpm ||
          track.sampleDetectedBpm ||
          bpm
      );
      const label =
        activeAudioClip?.name || track.sampleFileName || track.name || 'Audio Clip';
      return {
        kind: 'audio' as const,
        targetTab: 'simpler' as BottomDeckTabId,
        peaks,
        notes: [] as MidiNote[],
        clipStart: 0,
        clipDur: 4,
        label,
        badge: `${clipBpm} BPM`,
        color: track.color || '#57d99f',
      };
    }

    const allNotes = track.notes || [];
    const clipStart = activeMidiClip ? activeMidiClip.startBeat : 0;
    const maxNoteEnd = allNotes.reduce(
      (acc, n) => Math.max(acc, n.startBeat + n.durationBeats),
      4
    );
    const clipDur = Math.max(
      1,
      activeMidiClip ? activeMidiClip.durationBeats : Math.ceil(maxNoteEnd - clipStart)
    );
    const notesInSpan = activeMidiClip
      ? allNotes.filter(
          (n) => n.startBeat < clipStart + clipDur && n.startBeat + n.durationBeats > clipStart
        )
      : allNotes;

    const targetTab: BottomDeckTabId = track.isSequencerTrack
      ? 'sequencer'
      : track.instrumentType === 'drums'
      ? 'drumlanes'
      : 'piano';

    return {
      kind: 'midi' as const,
      targetTab,
      peaks: [] as number[],
      notes: notesInSpan,
      clipStart,
      clipDur,
      label: activeMidiClip?.name || track.name || 'MIDI Clip',
      badge: `${notesInSpan.length}n`,
      color: track.color || '#57d99f',
    };
  }, [track, selectedClip, bpm]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !previewInfo) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const w = 96;
    const h = 24;
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Subtle baseline / center hairlines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    const accent = '#57d99f';

    if (previewInfo.kind === 'audio') {
      const peaks = previewInfo.peaks;
      const barCount = Math.min(40, Math.max(12, peaks.length));
      const stepX = w / barCount;
      ctx.fillStyle = accent;
      for (let i = 0; i < barCount; i++) {
        const srcIdx = Math.min(
          peaks.length - 1,
          Math.floor((i / barCount) * peaks.length)
        );
        const amp = Math.max(0.08, Math.min(1, Math.abs(peaks[srcIdx] || 0)));
        const barH = Math.max(2, amp * (h - 4));
        const x = i * stepX + 0.5;
        const y = (h - barH) / 2;
        ctx.fillRect(x, y, Math.max(1.2, stepX - 1), barH);
      }
      return;
    }

    const notes = previewInfo.notes;
    if (notes.length === 0) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.font = '8px ui-monospace, monospace';
      ctx.fillText('EMPTY MIDI', 18, 15);
      return;
    }

    let minPitch = 127;
    let maxPitch = 0;
    for (const n of notes) {
      if (n.pitch < minPitch) minPitch = n.pitch;
      if (n.pitch > maxPitch) maxPitch = n.pitch;
    }
    const pitchRange = Math.max(8, maxPitch - minPitch + 2);
    ctx.fillStyle = accent;

    for (const n of notes) {
      const relStart = Math.max(0, (n.startBeat - previewInfo.clipStart) / previewInfo.clipDur);
      const relDur = Math.max(0.02, n.durationBeats / previewInfo.clipDur);
      const x = relStart * (w - 4) + 2;
      const nw = Math.max(2.5, Math.min(w - 2 - x, relDur * (w - 4)));
      const pitchNorm = (n.pitch - (minPitch - 1)) / pitchRange;
      const y = Math.max(2, Math.min(h - 4, h - 3 - pitchNorm * (h - 6)));
      ctx.fillRect(x, y, nw, 2.5);
    }
  }, [previewInfo]);

  if (!previewInfo) return null;

  const handleProximityEnter = (e: React.PointerEvent<HTMLDivElement>) => {
    setIsNearHovered(true);
    if (!shouldOpenOnHoverNear || e.buttons !== 0) return;
    clearHoverTimer();
    hoverTimerRef.current = window.setTimeout(() => {
      hoverTimerRef.current = null;
      onClickOpen(previewInfo.targetTab);
    }, 140);
  };

  const handleProximityLeave = () => {
    setIsNearHovered(false);
    clearHoverTimer();
  };

  return (
    <div
      data-testid="bottom-mini-clip-preview-zone"
      onPointerEnter={handleProximityEnter}
      onPointerLeave={handleProximityLeave}
      className={isDeckMinimized ? 'p-3 -m-3 inline-flex items-center justify-center' : 'inline-flex items-center'}
    >
      <button
        type="button"
        data-testid="bottom-mini-clip-preview"
        data-preview-kind={previewInfo.kind}
        onClick={() => {
          clearHoverTimer();
          onClickOpen(previewInfo.targetTab);
        }}
        className={`flex items-center gap-2 px-2 py-0.5 rounded-[8px] border transition-all duration-150 shrink-0 cursor-pointer group ${
          isDeckMinimized
            ? isNearHovered
              ? 'bg-[#121c18]/95 border-[#57d99f]/70 shadow-2xl scale-[1.03]'
              : 'bg-[#0f1613]/95 border-[#57d99f]/35 shadow-xl'
            : isNearHovered
            ? 'bg-[#57d99f]/15 border-[#57d99f]/65'
            : 'bg-white/[0.05] border-white/[0.11]'
        } hover:bg-[#57d99f]/15 hover:border-[#57d99f]/65`}
        title={`Hover near or click to open ${
          previewInfo.kind === 'audio' ? 'Audio Waveform Editor' : 'MIDI Piano Roll'
        }${isDeckMinimized ? ' & expand panel' : ''}`}
      >
        <canvas
          ref={canvasRef}
          className="w-[96px] h-[24px] rounded-[4px] bg-[#0b100d] border border-white/[0.06] shrink-0"
        />
        <div className="flex flex-col items-start leading-tight max-w-[92px] min-w-0 text-left">
          <span className="text-[9.5px] font-semibold text-[#e6ece9] group-hover:text-white truncate w-full">
            {previewInfo.label}
          </span>
          <span className="text-[8px] font-mono text-[#57d99f] uppercase tracking-wider tabular-nums">
            {previewInfo.kind === 'audio' ? 'WAV' : 'MIDI'} · {previewInfo.badge}
          </span>
        </div>
      </button>
    </div>
  );
};
