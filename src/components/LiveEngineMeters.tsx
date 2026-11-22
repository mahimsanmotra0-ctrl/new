import React, { useEffect, useRef, useState } from 'react';
import { Volume2 } from 'lucide-react';
import { AudioEngine } from '../audio/AudioEngine';
import { Track } from '../types/daw';
import { StereoLevels, stepMeterBallistics } from '../utils/trackMetering';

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
      className="flex items-center px-2 py-1 bg-black/30 rounded-[5px] border border-white/[0.08] font-mono text-xs font-bold text-[var(--daw-text)] min-w-[66px] justify-center tabular-nums"
    >
      <span className="text-[var(--daw-accent)]">{pos.bar}</span>
      <span className="opacity-45">.</span>
      <span>{pos.quarter}</span>
      <span className="opacity-45">.</span>
      <span className="text-[var(--daw-text-muted)]">{pos.sixteenth}</span>
    </div>
  );
};

// Shared singleton meter telemetry hub — samples ONLY currently mounted track meters
type MeterSubscriber = (levels: StereoLevels) => void;

class LiveMeterHub {
  private static instance: LiveMeterHub;
  private trackEntries = new Map<string, { track: Track; subs: Set<MeterSubscriber> }>();
  private trackStates = new Map<string, StereoLevels>();
  private masterSubs = new Set<MeterSubscriber>();
  private masterState: StereoLevels = { left: 0, right: 0 };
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
    if (this.masterSubs.size === 0 && this.trackEntries.size === 0 && this.timerId !== null) {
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
}> = React.memo(({ track, panRoutingText, onUpdateTrack, compact = false }) => {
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

  return (
    <div className="flex-1 flex items-center gap-1 ml-1" onClick={(e) => e.stopPropagation()}>
      <span ref={iconWrapRef} className="shrink-0 transition-colors" style={{ color: '#6c7d74' }}>
        <Volume2 className="w-3 h-3" />
      </span>
      <div
        ref={meterRootRef}
        data-testid={`track-meter-${track.id}`}
        data-left-level={0}
        data-right-level={0}
        className="relative flex-1 h-4 bg-[#101412] rounded-xs border border-[#252e29] overflow-hidden flex flex-col justify-center gap-[1px] px-0.5 py-[2px]"
        title={`${track.name} Volume (${Math.round(track.volume * 100)}%) • L: 0% R: 0% (${panRoutingText})`}
      >
        {/* Left Channel Meter */}
        <div className="relative w-full h-[5px] bg-[var(--daw-well-bg)] rounded-[1px] overflow-hidden flex items-center">
          <div
            ref={leftBarRef}
            data-testid={`track-meter-left-${track.id}`}
            className="h-full bg-gradient-to-r from-[#57d99f] via-[#9be28f] to-red-500"
            style={{ width: '0%' }}
          />
          <span className="absolute left-0.5 text-[6.5px] leading-none font-mono text-[var(--daw-text-subtle)] pointer-events-none">
            L
          </span>
        </div>
        {/* Right Channel Meter */}
        <div className="relative w-full h-[5px] bg-[var(--daw-well-bg)] rounded-[1px] overflow-hidden flex items-center">
          <div
            ref={rightBarRef}
            data-testid={`track-meter-right-${track.id}`}
            className="h-full bg-gradient-to-r from-[#57d99f] via-[#9be28f] to-red-500"
            style={{ width: '0%' }}
          />
          <span className="absolute left-0.5 text-[6.5px] leading-none font-mono text-[var(--daw-text-subtle)] pointer-events-none">
            R
          </span>
        </div>

        {/* Volume Fader Handle Marker */}
        <div
          className="absolute top-0 bottom-0 w-1.5 bg-[var(--daw-text)] border border-[var(--daw-bg)] shadow-[0_0_4px_rgba(0,0,0,0.45)] pointer-events-none -translate-x-1/2 rounded-[1px]"
          style={{ left: `${volumeFaderPct}%` }}
        />

        {/* Accessible Transparent Range Input */}
        <input
          type="range"
          aria-label={`${track.name} Volume`}
          min={0}
          max={1.2}
          step={0.01}
          value={track.volume}
          onChange={(e) => onUpdateTrack(track.id, { volume: parseFloat(e.target.value) })}
          onDoubleClick={(e) => {
            e.stopPropagation();
            onUpdateTrack(track.id, { volume: 0.85 });
          }}
          title="Drag to adjust track volume • Double-click to reset to 85%"
          className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize z-10"
        />
      </div>
      <span className="text-[9px] font-mono text-[#8e9e95] w-7 text-right tabular-nums">
        {Math.round(track.volume * 100)}%
      </span>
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
}> = React.memo(({ masterVolume, onMasterVolumeChange, compact = false }) => {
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

  return (
    <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
      <Volume2 className="w-3 h-3 shrink-0 text-[var(--daw-accent)]" />
      <div
        ref={rootRef}
        data-testid="master-meter"
        className="relative flex-1 h-4 bg-[#101412] rounded-xs border border-[#252e29] overflow-hidden flex flex-col justify-center gap-[1px] px-0.5 py-[2px]"
        title={`Master Output (${Math.round(masterVolume * 100)}%) • L: 0% R: 0%`}
      >
        <div className="relative w-full h-[5px] bg-[var(--daw-well-bg)] rounded-[1px] overflow-hidden flex items-center">
          <div
            ref={leftRef}
            className="h-full bg-gradient-to-r from-[#57d99f] via-[#9be28f] to-red-500"
            style={{ width: '0%' }}
          />
          <span className="absolute left-0.5 text-[6.5px] leading-none font-mono text-[var(--daw-text-subtle)] pointer-events-none">
            L
          </span>
        </div>
        <div className="relative w-full h-[5px] bg-[var(--daw-well-bg)] rounded-[1px] overflow-hidden flex items-center">
          <div
            ref={rightRef}
            className="h-full bg-gradient-to-r from-[#57d99f] via-[#9be28f] to-red-500"
            style={{ width: '0%' }}
          />
          <span className="absolute left-0.5 text-[6.5px] leading-none font-mono text-[var(--daw-text-subtle)] pointer-events-none">
            R
          </span>
        </div>

        <div
          className="absolute top-0 bottom-0 w-1.5 bg-[var(--daw-text)] border border-[var(--daw-bg)] shadow-[0_0_4px_rgba(0,0,0,0.45)] pointer-events-none -translate-x-1/2 rounded-[1px]"
          style={{ left: `${Math.max(0, Math.min(100, (masterVolume / 1.5) * 100))}%` }}
        />

        <input
          type="range"
          aria-label="Master Volume"
          min={0}
          max={1.5}
          step={0.01}
          value={masterVolume}
          onChange={(e) => onMasterVolumeChange(parseFloat(e.target.value))}
          onDoubleClick={(e) => {
            e.stopPropagation();
            onMasterVolumeChange(0.85);
          }}
          title="Drag to adjust Master Volume • Double-click to reset to 85%"
          className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize z-10"
        />
      </div>
      <span className="text-[9px] font-mono text-[var(--daw-text-muted)] w-8 text-right tabular-nums">
        {Math.round(masterVolume * 100)}%
      </span>
    </div>
  );
});
