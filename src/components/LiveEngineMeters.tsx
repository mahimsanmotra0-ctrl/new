import React, { useEffect, useRef, useState } from 'react';
import { Volume2 } from 'lucide-react';
import { AudioEngine } from '../audio/AudioEngine';
import { Track } from '../types/daw';
import { StereoLevels, stepMeterBallistics } from '../utils/trackMetering';
import { meterPercentToDbReadout } from '../utils/mixerRoutingMath';
import { formatDbTP } from '../utils/truePeak';
import { isResetModifierClick, parseAndClampParameterInput } from '../utils/parameterControl';

/**
 * Isolated Transport Position Counter (Bar . Beat . 16th) subscribed directly to AudioEngine
 * so beat ticks never re-render the parent App, Timeline, or Piano Roll trees.
 */
export const LiveTransportCounter: React.FC<{
  initialBeat?: number;
}> = ({ initialBeat = 0 }) => {
  const [pos, setPos] = useState(() => ({
    bar: Math.floor(initialBeat / 4) + 1,
    quarter: (Math.floor(initialBeat) % 4) + 1,
    sixteenth: (Math.floor(initialBeat * 4) % 4) + 1,
  }));

  useEffect(() => {
    const engine = AudioEngine.getInstance();
    const beat = engine.getPlayheadBeat();
    setPos({
      bar: Math.floor(beat / 4) + 1,
      quarter: (Math.floor(beat) % 4) + 1,
      sixteenth: (Math.floor(beat * 4) % 4) + 1,
    });
    return engine.subscribeBeatTick((_beat, bar, quarter, sixteenth) => {
      setPos((prev) =>
        prev.bar === bar && prev.quarter === quarter && prev.sixteenth === sixteenth
          ? prev
          : { bar, quarter, sixteenth }
      );
    });
  }, []);

  return (
    <div
      data-testid="transport-position-counter"
      className="flex items-center h-[26px] px-2.5 bg-gradient-to-b from-[#07090b]/85 to-[#0d1113]/70 rounded-full border border-black/50 shadow-[inset_0_1px_3px_rgba(0,0,0,0.52)] font-mono text-[11px] font-bold text-[var(--daw-text)] min-w-[68px] justify-center gap-[1px] tabular-nums tracking-wide"
    >
      <span className="text-[var(--daw-accent)]">{pos.bar}</span>
      <span className="opacity-35 mx-[1px]">.</span>
      <span>{pos.quarter}</span>
      <span className="opacity-35 mx-[1px]">.</span>
      <span className="text-[var(--daw-text-muted)]">{pos.sixteenth}</span>
    </div>
  );
};

// Shared singleton meter telemetry hub — samples ONLY currently mounted track meters
type MeterSubscriber = (levels: StereoLevels) => void;
export interface MasterTruePeakStatus {
  currentDbtp: number;
  maxDbtp: number;
  clipped: boolean;
  ceilingDbtp: number;
}
type TruePeakSubscriber = (status: MasterTruePeakStatus) => void;

class LiveMeterHub {
  private static instance: LiveMeterHub;
  private trackEntries = new Map<string, { track: Track; subs: Set<MeterSubscriber> }>();
  private trackStates = new Map<string, StereoLevels>();
  private masterSubs = new Set<MeterSubscriber>();
  private masterState: StereoLevels = { left: 0, right: 0 };
  private truePeakSubs = new Set<TruePeakSubscriber>();
  private truePeakState: MasterTruePeakStatus = {
    currentDbtp: -96,
    maxDbtp: -96,
    clipped: false,
    ceilingDbtp: 0.0,
  };
  private timerId: number | null = null;

  public static getInstance(): LiveMeterHub {
    if (!LiveMeterHub.instance) {
      LiveMeterHub.instance = new LiveMeterHub();
    }
    return LiveMeterHub.instance;
  }

  private ensureRunning() {
    if (this.timerId !== null) return;
    this.timerId = window.setInterval(() => {
      this.tick();
    }, 55);
  }

  private stopIfIdle() {
    if (
      this.masterSubs.size === 0 &&
      this.trackEntries.size === 0 &&
      this.truePeakSubs.size === 0 &&
      this.timerId !== null
    ) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  private tick() {
    const engine = AudioEngine.getInstance();
    const hasCtx = Boolean(engine.getContext());

    if (this.masterSubs.size > 0) {
      const rawMaster = hasCtx ? engine.getMasterPeakLevels() : { left: 0, right: 0 };
      const nextMaster = stepMeterBallistics(this.masterState, rawMaster, 0.55);
      if (nextMaster.left !== this.masterState.left || nextMaster.right !== this.masterState.right) {
        this.masterState = nextMaster;
        this.masterSubs.forEach((cb) => cb(nextMaster));
      }
    }

    if (this.truePeakSubs.size > 0) {
      const nextTp = engine.getMasterTruePeakStatus();
      if (
        Math.abs(nextTp.currentDbtp - this.truePeakState.currentDbtp) >= 0.05 ||
        Math.abs(nextTp.maxDbtp - this.truePeakState.maxDbtp) >= 0.05 ||
        nextTp.clipped !== this.truePeakState.clipped ||
        nextTp.ceilingDbtp !== this.truePeakState.ceilingDbtp
      ) {
        this.truePeakState = nextTp;
        this.truePeakSubs.forEach((cb) => cb(nextTp));
      }
    }

    if (this.trackEntries.size > 0) {
      const activeTracks: Track[] = [];
      this.trackEntries.forEach((entry) => activeTracks.push(entry.track));
      const rawTracks = hasCtx ? engine.getTrackPeakLevels(activeTracks) : {};

      this.trackEntries.forEach((entry, trackId) => {
        const prev = this.trackStates.get(trackId) || { left: 0, right: 0 };
        const target = rawTracks[trackId] || { left: 0, right: 0 };
        const stepped = stepMeterBallistics(prev, target, 0.55);
        if (stepped.left !== prev.left || stepped.right !== prev.right) {
          this.trackStates.set(trackId, stepped);
          entry.subs.forEach((cb) => cb(stepped));
        }
      });
    }
  }

  public subscribeTrack(track: Track, cb: MeterSubscriber): () => void {
    let entry = this.trackEntries.get(track.id);
    if (!entry) {
      entry = { track, subs: new Set() };
      this.trackEntries.set(track.id, entry);
    } else {
      entry.track = track;
    }
    entry.subs.add(cb);
    const initial = this.trackStates.get(track.id) || { left: 0, right: 0 };
    cb(initial);
    this.ensureRunning();

    return () => {
      const cur = this.trackEntries.get(track.id);
      if (cur) {
        cur.subs.delete(cb);
        if (cur.subs.size === 0) {
          this.trackEntries.delete(track.id);
        }
      }
      this.stopIfIdle();
    };
  }

  public updateTrackRef(track: Track) {
    const entry = this.trackEntries.get(track.id);
    if (entry) {
      entry.track = track;
    }
  }

  public subscribeMaster(cb: MeterSubscriber): () => void {
    this.masterSubs.add(cb);
    cb(this.masterState);
    this.ensureRunning();
    return () => {
      this.masterSubs.delete(cb);
      this.stopIfIdle();
    };
  }

  public subscribeTruePeak(cb: TruePeakSubscriber): () => void {
    this.truePeakSubs.add(cb);
    this.truePeakState = AudioEngine.getInstance().getMasterTruePeakStatus();
    cb(this.truePeakState);
    this.ensureRunning();
    return () => {
      this.truePeakSubs.delete(cb);
      this.stopIfIdle();
    };
  }

  public syncTruePeakNow() {
    this.truePeakState = AudioEngine.getInstance().getMasterTruePeakStatus();
    this.truePeakSubs.forEach((cb) => cb(this.truePeakState));
  }
}

export function useLiveTrackSignalLevel(track: Track | undefined, isPlaying: boolean): number {
  const [signal, setSignal] = useState(0);
  useEffect(() => {
    if (!track || !isPlaying) {
      setSignal(0);
      return;
    }
    return LiveMeterHub.getInstance().subscribeTrack(track, (levels) => {
      const next = Math.min(1, Math.max(levels.left, levels.right) / 100);
      setSignal(next);
    });
  }, [track, isPlaying]);
  return signal;
}

/**
 * Direct-DOM-updated Track Stereo L/R Level Meter + Volume Fader.
 * Avoids 20Hz React reconciliation across 50 tracks during playback.
 */
export const LiveTrackStereoMeter: React.FC<{
  track: Track;
  panRoutingText: string;
  onUpdateTrack: (trackId: string, updates: Partial<Track>) => void;
  compact?: boolean;
  slim?: boolean;
  onVolumeInteractStart?: () => void;
  onVolumeInteractEnd?: () => void;
}> = React.memo(({ track, panRoutingText, onUpdateTrack, compact = false, slim = false, onVolumeInteractStart, onVolumeInteractEnd }) => {
  const meterRootRef = useRef<HTMLDivElement | null>(null);
  const leftBarRef = useRef<HTMLDivElement | null>(null);
  const rightBarRef = useRef<HTMLDivElement | null>(null);
  const iconWrapRef = useRef<HTMLSpanElement | null>(null);
  const volumeRef = useRef(track.volume);
  const panRoutingRef = useRef(panRoutingText);
  const trackNameRef = useRef(track.name);

  volumeRef.current = track.volume;
  panRoutingRef.current = panRoutingText;
  trackNameRef.current = track.name;

  useEffect(() => {
    const hub = LiveMeterHub.getInstance();
    hub.updateTrackRef(track);
  }, [track]);

  useEffect(() => {
    const hub = LiveMeterHub.getInstance();
    return hub.subscribeTrack(track, (level) => {
      if (meterRootRef.current) {
        meterRootRef.current.dataset.leftLevel = String(level.left);
        meterRootRef.current.dataset.rightLevel = String(level.right);
        meterRootRef.current.title = compact
          ? `L: ${level.left}% R: ${level.right}% (${panRoutingRef.current})`
          : `${trackNameRef.current} Volume (${Math.round(
              volumeRef.current * 100
            )}%) • L: ${level.left}% R: ${level.right}% (${panRoutingRef.current})`;
      }
      if (leftBarRef.current) {
        if (compact) leftBarRef.current.style.height = `${level.left}%`;
        else leftBarRef.current.style.width = `${level.left}%`;
      }
      if (rightBarRef.current) {
        if (compact) rightBarRef.current.style.height = `${level.right}%`;
        else rightBarRef.current.style.width = `${level.right}%`;
      }
      if (iconWrapRef.current) {
        const active = level.left > 2 || level.right > 2;
        iconWrapRef.current.style.color = active ? '#57d99f' : '#6c7d74';
      }
    });
  }, [track.id, compact]);

  if (compact) {
    return (
      <div
        ref={meterRootRef}
        data-testid={`track-meter-mini-${track.id}`}
        data-left-level={0}
        data-right-level={0}
        className="flex items-end gap-0.5 h-5 w-4 px-0.5 bg-[#0f1311] rounded-xs border border-[#232b26] py-0.5"
        title={`L: 0% R: 0% (${panRoutingText})`}
      >
        <div className="flex-1 h-full flex items-end bg-[#161b18] rounded-[1px] overflow-hidden">
          <div
            ref={leftBarRef}
            className="w-full bg-gradient-to-t from-[#57d99f] via-[#9be28f] to-red-500"
            style={{ height: '0%' }}
          />
        </div>
        <div className="flex-1 h-full flex items-end bg-[#161b18] rounded-[1px] overflow-hidden">
          <div
            ref={rightBarRef}
            className="w-full bg-gradient-to-t from-[#57d99f] via-[#9be28f] to-red-500"
            style={{ height: '0%' }}
          />
        </div>
      </div>
    );
  }

  const volumeFaderPct = Math.max(0, Math.min(100, (track.volume / 1.2) * 100));
  const [isEditingVol, setIsEditingVol] = useState(false);
  const [volDraft, setVolDraft] = useState('');

  const openVolInput = () => {
    setVolDraft(String(Math.round(track.volume * 100)));
    setIsEditingVol(true);
  };

  const commitVolInput = () => {
    const parsed = parseAndClampParameterInput(volDraft, 0, 1.2, 0.01, {
      isPercentDisplay: true,
    });
    if (parsed !== null) {
      onUpdateTrack(track.id, { volume: parsed });
    }
    setIsEditingVol(false);
  };

  return (
    <div
      className={
        slim
          ? 'flex items-center gap-0.5 min-w-[84px] max-w-[126px] flex-1 shrink-0'
          : 'flex-1 flex items-center gap-1 ml-1'
      }
      onClick={(e) => e.stopPropagation()}
    >
      <span ref={iconWrapRef} className="shrink-0 transition-colors" style={{ color: '#6c7d74' }}>
        <Volume2 className={slim ? 'w-2.5 h-2.5' : 'w-3 h-3'} />
      </span>
      <div
        ref={meterRootRef}
        data-testid={`track-meter-${track.id}`}
        data-left-level={0}
        data-right-level={0}
        className={`relative flex-1 ${
          slim ? 'h-[15px] min-w-[58px]' : 'h-[17px]'
        } bg-black/38 rounded-full border border-white/[0.075] shadow-[inset_0_1px_3px_rgba(0,0,0,0.5)] overflow-hidden flex flex-col justify-center gap-[1.5px] px-[3px] py-[2px]`}
        title={`${track.name} Volume (${Math.round(track.volume * 100)}%) • L: 0% R: 0% (${panRoutingText})`}
      >
        {/* Left Channel Meter */}
        <div className="relative w-full h-[4.5px] bg-white/[0.05] rounded-full overflow-hidden flex items-center">
          <div
            ref={leftBarRef}
            data-testid={`track-meter-left-${track.id}`}
            className="h-full rounded-full bg-gradient-to-r from-[#57d99f] via-[#a6e690] to-rose-500"
            style={{ width: '0%' }}
          />
          <span className="absolute left-1 text-[5.5px] leading-none font-mono font-bold text-white/35 pointer-events-none">
            L
          </span>
        </div>
        {/* Right Channel Meter */}
        <div className="relative w-full h-[4.5px] bg-white/[0.05] rounded-full overflow-hidden flex items-center">
          <div
            ref={rightBarRef}
            data-testid={`track-meter-right-${track.id}`}
            className="h-full rounded-full bg-gradient-to-r from-[#57d99f] via-[#a6e690] to-rose-500"
            style={{ width: '0%' }}
          />
          <span className="absolute left-1 text-[5.5px] leading-none font-mono font-bold text-white/35 pointer-events-none">
            R
          </span>
        </div>

        {/* Sculpted Volume Fader Pill Handle */}
        <div
          className="absolute top-[2px] bottom-[2px] w-[5px] bg-[var(--daw-text)] border border-black/45 shadow-[0_0_6px_rgba(255,255,255,0.42)] pointer-events-none -translate-x-1/2 rounded-full"
          style={{ left: `${volumeFaderPct}%` }}
        />

        {/* Accessible Transparent Range Input */}
        <input
          type="range"
          data-testid={`track-volume-slider-${track.id}`}
          aria-label={`${track.name} Volume`}
          min={0}
          max={1.2}
          step={0.01}
          value={track.volume}
          onPointerDown={(e) => {
            onVolumeInteractStart?.();
            if (isResetModifierClick(e)) {
              e.preventDefault();
              e.stopPropagation();
              onUpdateTrack(track.id, { volume: 0.85 });
              onVolumeInteractEnd?.();
            }
          }}
          onPointerUp={() => onVolumeInteractEnd?.()}
          onPointerCancel={() => onVolumeInteractEnd?.()}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              e.stopPropagation();
              openVolInput();
            }
          }}
          onChange={(e) => onUpdateTrack(track.id, { volume: parseFloat(e.target.value) })}
          onDoubleClick={(e) => {
            e.stopPropagation();
            onVolumeInteractStart?.();
            onUpdateTrack(track.id, { volume: 0.85 });
            onVolumeInteractEnd?.();
          }}
          title="Drag to adjust track volume • Double-click or Ctrl+Click to reset to 85% • Enter to type %"
          className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize z-10"
        />
      </div>
      {isEditingVol ? (
        <input
          type="text"
          data-testid={`track-volume-input-${track.id}`}
          autoFocus
          value={volDraft}
          onChange={(e) => setVolDraft(e.target.value)}
          onFocus={(e) => e.currentTarget.select()}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') {
              e.preventDefault();
              commitVolInput();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              setIsEditingVol(false);
            }
          }}
          onBlur={commitVolInput}
          className="w-8 px-0.5 py-0 rounded bg-black/75 border border-[var(--daw-accent)] text-[9px] font-mono text-[var(--daw-text)] text-right focus:outline-none tabular-nums"
        />
      ) : (
        <span
          data-testid={`track-volume-value-${track.id}`}
          onDoubleClick={(e) => {
            e.stopPropagation();
            openVolInput();
          }}
          className={`${slim ? 'text-[8px] w-[24px]' : 'text-[9px] w-7'} font-mono font-semibold text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] text-right tabular-nums cursor-text shrink-0`}
          title="Double-click to type volume %"
        >
          {Math.round(track.volume * 100)}%
        </span>
      )}
    </div>
  );
});

/**
 * Direct-DOM-updated Master Stereo Meter (minimized vertical or full horizontal)
 */
export const LiveMasterStereoMeter: React.FC<{
  masterVolume: number;
  onMasterVolumeChange: (vol: number) => void;
  compact?: boolean;
  slim?: boolean;
  onInteractStart?: () => void;
  onInteractEnd?: () => void;
}> = React.memo(({ masterVolume, onMasterVolumeChange, compact = false, slim = false, onInteractStart, onInteractEnd }) => {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const leftRef = useRef<HTMLDivElement | null>(null);
  const rightRef = useRef<HTMLDivElement | null>(null);
  const volRef = useRef(masterVolume);
  volRef.current = masterVolume;

  useEffect(() => {
    return LiveMeterHub.getInstance().subscribeMaster((level) => {
      if (rootRef.current) {
        rootRef.current.title = compact
          ? `Master L: ${level.left}% R: ${level.right}%`
          : `Master Output (${Math.round(volRef.current * 100)}%) • L: ${level.left}% R: ${level.right}%`;
      }
      if (leftRef.current) {
        if (compact) leftRef.current.style.height = `${level.left}%`;
        else leftRef.current.style.width = `${level.left}%`;
      }
      if (rightRef.current) {
        if (compact) rightRef.current.style.height = `${level.right}%`;
        else rightRef.current.style.width = `${level.right}%`;
      }
    });
  }, [compact]);

  if (compact) {
    return (
      <div
        ref={rootRef}
        className="flex items-end gap-0.5 h-6 w-4 px-0.5 bg-[#0f1311] rounded-xs border border-[#232b26] py-0.5"
        title="Master L: 0% R: 0%"
      >
        <div className="flex-1 h-full flex items-end bg-[#161b18] rounded-[1px] overflow-hidden">
          <div
            ref={leftRef}
            className="w-full bg-gradient-to-t from-[#57d99f] via-[#9be28f] to-red-500"
            style={{ height: '0%' }}
          />
        </div>
        <div className="flex-1 h-full flex items-end bg-[#161b18] rounded-[1px] overflow-hidden">
          <div
            ref={rightRef}
            className="w-full bg-gradient-to-t from-[#57d99f] via-[#9be28f] to-red-500"
            style={{ height: '0%' }}
          />
        </div>
      </div>
    );
  }

  const [isEditingMasterVol, setIsEditingMasterVol] = useState(false);
  const [masterVolDraft, setMasterVolDraft] = useState('');

  const openMasterVolInput = () => {
    setMasterVolDraft(String(Math.round(masterVolume * 100)));
    setIsEditingMasterVol(true);
  };

  const commitMasterVolInput = () => {
    const parsed = parseAndClampParameterInput(masterVolDraft, 0, 1.5, 0.01, {
      isPercentDisplay: true,
    });
    if (parsed !== null) {
      onMasterVolumeChange(parsed);
    }
    setIsEditingMasterVol(false);
  };

  return (
    <div
      className={slim ? 'flex items-center gap-1 min-w-[78px] max-w-[122px] shrink-0' : 'flex items-center gap-1.5'}
      onClick={(e) => e.stopPropagation()}
    >
      <Volume2 className={`${slim ? 'w-2.5 h-2.5' : 'w-3 h-3'} shrink-0 text-[var(--daw-accent)]`} />
      <div
        ref={rootRef}
        data-testid="master-meter"
        className={`relative flex-1 ${
          slim ? 'h-[15px] min-w-[52px]' : 'h-[17px]'
        } bg-black/38 rounded-full border border-white/[0.075] shadow-[inset_0_1px_3px_rgba(0,0,0,0.5)] overflow-hidden flex flex-col justify-center gap-[1.5px] px-[3px] py-[2px]`}
        title={`Master Output (${Math.round(masterVolume * 100)}%) • L: 0% R: 0%`}
      >
        <div className="relative w-full h-[4.5px] bg-white/[0.05] rounded-full overflow-hidden flex items-center">
          <div
            ref={leftRef}
            className="h-full rounded-full bg-gradient-to-r from-[#57d99f] via-[#a6e690] to-rose-500"
            style={{ width: '0%' }}
          />
          <span className="absolute left-1 text-[5.5px] leading-none font-mono font-bold text-white/35 pointer-events-none">
            L
          </span>
        </div>
        <div className="relative w-full h-[4.5px] bg-white/[0.05] rounded-full overflow-hidden flex items-center">
          <div
            ref={rightRef}
            className="h-full rounded-full bg-gradient-to-r from-[#57d99f] via-[#a6e690] to-rose-500"
            style={{ width: '0%' }}
          />
          <span className="absolute left-1 text-[5.5px] leading-none font-mono font-bold text-white/35 pointer-events-none">
            R
          </span>
        </div>

        <div
          className="absolute top-[2px] bottom-[2px] w-[5px] bg-[var(--daw-text)] border border-black/45 shadow-[0_0_6px_rgba(255,255,255,0.42)] pointer-events-none -translate-x-1/2 rounded-full"
          style={{ left: `${Math.max(0, Math.min(100, (masterVolume / 1.5) * 100))}%` }}
        />

        <input
          type="range"
          data-testid="master-volume-slider"
          aria-label="Master Volume"
          min={0}
          max={1.5}
          step={0.01}
          value={masterVolume}
          onPointerDown={(e) => {
            onInteractStart?.();
            if (isResetModifierClick(e)) {
              e.preventDefault();
              e.stopPropagation();
              onMasterVolumeChange(0.85);
              onInteractEnd?.();
            }
          }}
          onPointerUp={() => onInteractEnd?.()}
          onPointerCancel={() => onInteractEnd?.()}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              e.stopPropagation();
              openMasterVolInput();
            }
          }}
          onChange={(e) => onMasterVolumeChange(parseFloat(e.target.value))}
          onDoubleClick={(e) => {
            e.stopPropagation();
            onInteractStart?.();
            onMasterVolumeChange(0.85);
            onInteractEnd?.();
          }}
          title="Drag to adjust Master Volume (focuses Master Volume Automation) • Double-click or Ctrl+Click to reset to 85% • Enter to type %"
          className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize z-10"
        />
      </div>
      {isEditingMasterVol ? (
        <input
          type="text"
          data-testid="master-volume-input"
          autoFocus
          value={masterVolDraft}
          onChange={(e) => setMasterVolDraft(e.target.value)}
          onFocus={(e) => e.currentTarget.select()}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') {
              e.preventDefault();
              commitMasterVolInput();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              setIsEditingMasterVol(false);
            }
          }}
          onBlur={commitMasterVolInput}
          className="w-8 px-0.5 py-0 rounded bg-black/75 border border-[var(--daw-accent)] text-[9px] font-mono text-[var(--daw-text)] text-right focus:outline-none tabular-nums"
        />
      ) : (
        <span
          data-testid="master-volume-value"
          onDoubleClick={(e) => {
            e.stopPropagation();
            openMasterVolInput();
          }}
          className={`${slim ? 'text-[8.5px] w-7' : 'text-[9px] w-8'} font-mono text-[var(--daw-text-muted)] hover:text-white text-right tabular-nums cursor-text shrink-0`}
          title="Double-click to type Master Volume %"
        >
          {Math.round(masterVolume * 100)}%
        </span>
      )}
    </div>
  );
});

/**
 * Isolated Master 4x True Peak (dBTP) Latch Warning Indicator & Ceiling Toggle
 */
export const LiveMasterTruePeakBadge: React.FC<{
  compact?: boolean;
}> = React.memo(({ compact = false }) => {
  const [tp, setTp] = useState<MasterTruePeakStatus>(() =>
    AudioEngine.getInstance().getMasterTruePeakStatus()
  );

  useEffect(() => {
    return LiveMeterHub.getInstance().subscribeTruePeak((status) => {
      setTp(status);
    });
  }, []);

  const handleResetClip = (e: React.MouseEvent) => {
    e.stopPropagation();
    AudioEngine.getInstance().resetMasterTruePeakClip();
    LiveMeterHub.getInstance().syncTruePeakNow();
  };

  const handleToggleCeiling = (e: React.MouseEvent) => {
    e.stopPropagation();
    const nextCeil = tp.ceilingDbtp <= -0.5 ? 0.0 : -1.0;
    AudioEngine.getInstance().setMasterTruePeakCeiling(nextCeil);
    LiveMeterHub.getInstance().syncTruePeakNow();
  };

  if (compact) {
    return (
      <button
        type="button"
        data-testid="master-true-peak-badge"
        data-clipped={tp.clipped ? 'true' : 'false'}
        onClick={handleResetClip}
        className={`w-6 h-3.5 text-[7px] font-mono font-bold rounded-[3px] border flex items-center justify-center cursor-pointer tabular-nums ${
          tp.clipped
            ? 'bg-red-600 border-red-400 text-white'
            : 'bg-white/[0.05] border-white/[0.08] text-[#8e9e95]'
        }`}
        title={
          tp.clipped
            ? `True Peak CLIP (${formatDbTP(tp.maxDbtp)}) • Click to reset latch`
            : `Master True Peak (Max ${formatDbTP(tp.maxDbtp)} • Ceiling ${tp.ceilingDbtp.toFixed(1)} dBTP)`
        }
      >
        {tp.clipped ? 'TP!' : 'TP'}
      </button>
    );
  }

  return (
    <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        data-testid="master-true-peak-badge"
        data-clipped={tp.clipped ? 'true' : 'false'}
        onClick={handleResetClip}
        className={`h-[18px] text-[8px] font-mono font-semibold px-1.5 rounded-full border transition-colors cursor-pointer tabular-nums whitespace-nowrap flex items-center ${
          tp.clipped
            ? 'bg-rose-600 border-rose-400 text-white font-bold shadow-[0_0_8px_rgba(244,63,94,0.45)]'
            : 'bg-black/26 border-white/[0.08] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
        }`}
        title={
          tp.clipped
            ? `4x True Peak Clipped (${formatDbTP(tp.maxDbtp)} > ${tp.ceilingDbtp.toFixed(1)} dBTP) • Click to reset`
            : `4x Oversampled Master True Peak: ${formatDbTP(tp.currentDbtp)} (Max ${formatDbTP(tp.maxDbtp)})`
        }
      >
        {tp.clipped
          ? `CLIP ${tp.maxDbtp >= 0 ? `+${tp.maxDbtp.toFixed(1)}` : tp.maxDbtp.toFixed(1)}`
          : tp.maxDbtp > -90
          ? `${tp.maxDbtp.toFixed(1)}TP`
          : '-∞TP'}
      </button>
      <button
        type="button"
        data-testid="master-true-peak-ceiling-btn"
        onClick={handleToggleCeiling}
        className="h-[18px] text-[7.5px] font-mono font-semibold px-1.5 rounded-full border bg-black/26 border-white/[0.08] text-[var(--daw-text-subtle)] hover:text-[var(--daw-accent)] hover:border-[var(--daw-accent-ring)] cursor-pointer tabular-nums flex items-center"
        title={`True Peak Clip Ceiling (${tp.ceilingDbtp.toFixed(1)} dBTP) • Click to switch between 0.0 and -1.0 dBTP`}
      >
        {tp.ceilingDbtp.toFixed(0)}dB
      </button>
    </div>
  );
});

/**
 * Direct-DOM-updated Vertical Stereo Peak Meter + Live dB Readout for the Hybrid Mixer Strip.
 * Zero React re-renders during playback!
 */
export const LiveMixerStereoMeter: React.FC<{
  track?: Track;
  isMaster?: boolean;
  heightClass?: string;
  heightPx?: number;
  showDbBoxes?: boolean;
  meterMode?: 'led' | 'waveform';
  accentColor?: string;
}> = React.memo(({ track, isMaster = false, heightClass = 'h-[112px]', heightPx, showDbBoxes = true, meterMode = 'led', accentColor = '#57d99f' }) => {
  const leftBarRef = useRef<HTMLDivElement | null>(null);
  const rightBarRef = useRef<HTMLDivElement | null>(null);
  const leftHoldRef = useRef<HTMLDivElement | null>(null);
  const rightHoldRef = useRef<HTMLDivElement | null>(null);
  const clipDotRef = useRef<HTMLButtonElement | null>(null);
  const peakReadoutRef = useRef<HTMLSpanElement | null>(null);
  const waveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const waveHistoryRef = useRef<Float32Array>(new Float32Array(96));
  const scratchBufRef = useRef<Float32Array<ArrayBuffer>>(new Float32Array(256));
  const peakNumRef = useRef<number>(0);
  const holdLRef = useRef<number>(0);
  const holdRRef = useRef<number>(0);
  const clippedRef = useRef<boolean>(false);

  const resetClipAndHold = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    peakNumRef.current = 0;
    holdLRef.current = 0;
    holdRRef.current = 0;
    clippedRef.current = false;
    if (peakReadoutRef.current) peakReadoutRef.current.textContent = '-inf';
    if (leftHoldRef.current) leftHoldRef.current.style.bottom = '0%';
    if (rightHoldRef.current) rightHoldRef.current.style.bottom = '0%';
    if (clipDotRef.current) {
      clipDotRef.current.style.backgroundColor = 'rgba(255,255,255,0.06)';
      clipDotRef.current.style.boxShadow = 'none';
    }
  };

  useEffect(() => {
    const hub = LiveMeterHub.getInstance();
    const engine = AudioEngine.getInstance();
    const applyLevels = (levels: StereoLevels) => {
      if (leftBarRef.current) leftBarRef.current.style.height = `${levels.left}%`;
      if (rightBarRef.current) rightBarRef.current.style.height = `${levels.right}%`;

      holdLRef.current = levels.left >= holdLRef.current ? levels.left : Math.max(levels.left, holdLRef.current - 1.3);
      holdRRef.current = levels.right >= holdRRef.current ? levels.right : Math.max(levels.right, holdRRef.current - 1.3);
      if (leftHoldRef.current) leftHoldRef.current.style.bottom = `${Math.min(98, holdLRef.current)}%`;
      if (rightHoldRef.current) rightHoldRef.current.style.bottom = `${Math.min(98, holdRRef.current)}%`;

      const maxPct = Math.max(levels.left, levels.right);
      if (maxPct >= 98) {
        clippedRef.current = true;
      }
      if (clipDotRef.current) {
        clipDotRef.current.style.backgroundColor = clippedRef.current ? '#ef4444' : 'rgba(255,255,255,0.06)';
        clipDotRef.current.style.boxShadow = clippedRef.current ? '0 0 6px rgba(239,68,68,0.8)' : 'none';
      }

      if (maxPct > peakNumRef.current) {
        peakNumRef.current = maxPct;
      } else {
        peakNumRef.current = Math.max(maxPct, peakNumRef.current * 0.94);
      }
      if (peakReadoutRef.current) {
        const label = meterPercentToDbReadout(clippedRef.current ? 99.5 : peakNumRef.current);
        peakReadoutRef.current.textContent = label;
        peakReadoutRef.current.style.color =
          clippedRef.current || peakNumRef.current >= 95
            ? '#ef4444'
            : peakNumRef.current > 2
            ? 'var(--daw-text)'
            : 'var(--daw-text-subtle)';
      }

      if (meterMode === 'waveform' && waveCanvasRef.current) {
        const canvas = waveCanvasRef.current;
        const hist = waveHistoryRef.current;
        let sampleAmp = maxPct / 100;
        if (!isMaster && track) {
          const ok = engine.readTrackMeterTimeDomain(track.id, scratchBufRef.current);
          if (ok) {
            let pk = 0;
            const buf = scratchBufRef.current;
            for (let i = 0; i < buf.length; i += 2) {
              const a = Math.abs(buf[i]);
              if (a > pk) pk = a;
            }
            sampleAmp = Math.max(sampleAmp * 0.4, Math.min(1, pk));
          }
        }
        hist.copyWithin(0, 1);
        hist[hist.length - 1] = sampleAmp;

        const rect = canvas.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;
        const w = Math.max(12, Math.round(rect.width * dpr));
        const h = Math.max(40, Math.round(rect.height * dpr));
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, w, h);
          const grad = ctx.createLinearGradient(0, h, 0, 0);
          grad.addColorStop(0, `${accentColor}22`);
          grad.addColorStop(0.65, `${accentColor}66`);
          grad.addColorStop(1, '#ef4444aa');
          ctx.fillStyle = grad;

          // Subtle spectral glow backdrop proportional to current energy
          if (sampleAmp > 0.02) {
            ctx.fillRect(0, h * (1 - Math.min(1, sampleAmp * 0.9)), w, h * Math.min(1, sampleAmp * 0.9));
          }

          ctx.strokeStyle = accentColor;
          ctx.lineWidth = Math.max(1, dpr * 1.1);
          ctx.beginPath();
          const midX = w * 0.5;
          for (let i = 0; i < hist.length; i++) {
            const y = h - (i / (hist.length - 1)) * h;
            const amp = hist[i] * (w * 0.46);
            if (i === 0) ctx.moveTo(midX - amp, y);
            else ctx.lineTo(midX - amp, y);
          }
          for (let i = hist.length - 1; i >= 0; i--) {
            const y = h - (i / (hist.length - 1)) * h;
            const amp = hist[i] * (w * 0.46);
            ctx.lineTo(midX + amp, y);
          }
          ctx.closePath();
          ctx.fillStyle = `${accentColor}44`;
          ctx.fill();
          ctx.stroke();
        }
      }
    };

    if (isMaster) {
      return hub.subscribeMaster(applyLevels);
    }
    if (!track) return;
    hub.updateTrackRef(track);
    return hub.subscribeTrack(track, applyLevels);
  }, [isMaster, track?.id, track, meterMode, accentColor]);

  return (
    <div className="flex flex-col items-center gap-0.5 shrink-0 select-none">
      {showDbBoxes && (
        <span
          ref={peakReadoutRef}
          onClick={resetClipAndHold}
          className="w-[34px] text-center px-0.5 py-[1px] rounded-[3px] bg-black/50 border border-white/[0.08] font-mono text-[8px] leading-tight text-[var(--daw-text-subtle)] tabular-nums cursor-pointer"
          title="Live peak dB readout (click to reset peak & clip)"
        >
          -inf
        </span>
      )}
      <div
        className={`flex flex-col items-center gap-[2px] ${heightPx ? '' : heightClass}`}
        style={heightPx ? { height: `${heightPx}px` } : undefined}
      >
        <button
          ref={clipDotRef}
          type="button"
          onClick={resetClipAndHold}
          className="w-[14px] h-[4px] rounded-[1px] border border-white/[0.1] cursor-pointer shrink-0 transition-colors"
          title="Clip indicator (click to clear)"
        />
        {meterMode === 'waveform' ? (
          <div className="relative flex-1 w-[16px] rounded-[3px] bg-[#0b0e0d] border border-white/[0.1] overflow-hidden">
            <canvas ref={waveCanvasRef} className="w-full h-full block" />
          </div>
        ) : (
          <div className="flex-1 flex items-end gap-[2px] w-[14px] p-[1.5px] rounded-[3px] bg-[#0b0e0d] border border-white/[0.1] shadow-inner relative">
            <div className="flex-1 h-full flex items-end bg-[#151a18] rounded-[1px] overflow-hidden relative">
              <div
                ref={leftBarRef}
                className="w-full bg-gradient-to-t from-[#57d99f] via-[#a3e635] to-[#ef4444] transition-none"
                style={{ height: '0%' }}
              />
              <div
                ref={leftHoldRef}
                className="absolute left-0 right-0 h-[1.5px] bg-white/80 pointer-events-none"
                style={{ bottom: '0%' }}
              />
            </div>
            <div className="flex-1 h-full flex items-end bg-[#151a18] rounded-[1px] overflow-hidden relative">
              <div
                ref={rightBarRef}
                className="w-full bg-gradient-to-t from-[#57d99f] via-[#a3e635] to-[#ef4444] transition-none"
                style={{ height: '0%' }}
              />
              <div
                ref={rightHoldRef}
                className="absolute left-0 right-0 h-[1.5px] bg-white/80 pointer-events-none"
                style={{ bottom: '0%' }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
});

