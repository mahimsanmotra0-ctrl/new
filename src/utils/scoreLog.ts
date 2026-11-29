import { MidiNote } from '../types/daw';

export interface ScoreLogEntry {
  id: string;
  pitch: number;
  velocity: number;
  timestampMs: number;
  durationMs: number;
  trackId?: string;
}

export const SCORE_LOG_RETENTION_MS = 30 * 60 * 1000; // 30 minutes (FL Studio style)
const MAX_SCORE_LOG_ENTRIES = 1200;

interface PendingLiveNote {
  pitch: number;
  velocity: number;
  startMs: number;
  trackId?: string;
}

class ScoreLogBuffer {
  private entries: ScoreLogEntry[] = [];
  private activeByKey = new Map<string, PendingLiveNote>();

  private prune(nowMs: number) {
    const cutoff = nowMs - SCORE_LOG_RETENTION_MS;
    if (this.entries.length > 0 && this.entries[0].timestampMs < cutoff) {
      this.entries = this.entries.filter((e) => e.timestampMs >= cutoff);
    }
    if (this.entries.length > MAX_SCORE_LOG_ENTRIES) {
      this.entries = this.entries.slice(-MAX_SCORE_LOG_ENTRIES);
    }
  }

  public recordNoteOn(
    pitch: number,
    velocity: number = 100,
    trackId?: string,
    nowMs: number = Date.now()
  ) {
    const cleanPitch = Math.max(0, Math.min(127, Math.round(pitch)));
    const cleanVel = Math.max(1, Math.min(127, Math.round(velocity)));
    const key = `${trackId || 'global'}_${cleanPitch}`;
    // Close any dangling previous instance cleanly
    const prev = this.activeByKey.get(key);
    if (prev) {
      this.commitEntry(prev, nowMs);
    }
    this.activeByKey.set(key, {
      pitch: cleanPitch,
      velocity: cleanVel,
      startMs: nowMs,
      trackId,
    });
  }

  public recordNoteOff(pitch: number, trackId?: string, nowMs: number = Date.now()) {
    const cleanPitch = Math.max(0, Math.min(127, Math.round(pitch)));
    const key = `${trackId || 'global'}_${cleanPitch}`;
    const pending = this.activeByKey.get(key);
    if (!pending) return;
    this.activeByKey.delete(key);
    this.commitEntry(pending, nowMs);
  }

  private commitEntry(pending: PendingLiveNote, endMs: number) {
    const durMs = Math.max(90, Math.min(12000, endMs - pending.startMs));
    this.entries.push({
      id: `slog_${pending.startMs}_${pending.pitch}_${Math.random().toString(36).slice(2, 5)}`,
      pitch: pending.pitch,
      velocity: pending.velocity,
      timestampMs: pending.startMs,
      durationMs: durMs,
      trackId: pending.trackId,
    });
    this.prune(endMs);
  }

  public getEntries(nowMs: number = Date.now()): ScoreLogEntry[] {
    this.prune(nowMs);
    // Include currently held notes with provisional duration so immediate dump doesn't drop last held note
    const activeProvisional: ScoreLogEntry[] = [];
    this.activeByKey.forEach((p) => {
      activeProvisional.push({
        id: `slog_live_${p.startMs}_${p.pitch}`,
        pitch: p.pitch,
        velocity: p.velocity,
        timestampMs: p.startMs,
        durationMs: Math.max(140, Math.min(4000, nowMs - p.startMs)),
        trackId: p.trackId,
      });
    });
    return [...this.entries, ...activeProvisional].sort(
      (a, b) => a.timestampMs - b.timestampMs || a.pitch - b.pitch
    );
  }

  public clear() {
    this.entries = [];
    this.activeByKey.clear();
  }
}

export const globalScoreLog = new ScoreLogBuffer();

/**
 * Convert recent ScoreLog entries within `windowMinutes` (default last active phrase or 5/30 min)
 * into clean beat-quantized MidiNote[] starting at `anchorBeat`.
 */
export function dumpScoreLogToMidiNotes(params: {
  entries: ScoreLogEntry[];
  bpm: number;
  windowMinutes?: number;
  anchorBeat?: number;
  quantizeBeats?: number;
  nowMs?: number;
}): MidiNote[] {
  const {
    entries,
    bpm,
    windowMinutes = 5,
    anchorBeat = 0,
    quantizeBeats = 0.25,
    nowMs = Date.now(),
  } = params;

  if (!entries || entries.length === 0) return [];
  const safeBpm = Math.max(40, Math.min(240, bpm || 120));
  const beatsPerMs = safeBpm / 60000;
  const cutoff = nowMs - Math.max(1, windowMinutes) * 60 * 1000;
  const recent = entries.filter((e) => e.timestampMs >= cutoff);
  const pool = recent.length > 0 ? recent : entries.slice(-64);
  if (pool.length === 0) return [];

  // Cluster by natural phrase gap (> 4.5s silence separates older noodling from latest riff)
  const ordered = [...pool].sort((a, b) => a.timestampMs - b.timestampMs);
  let phraseStartIdx = 0;
  if (windowMinutes <= 5) {
    for (let i = ordered.length - 1; i > 0; i--) {
      if (ordered[i].timestampMs - ordered[i - 1].timestampMs > 4500) {
        phraseStartIdx = i;
        break;
      }
    }
  }
  const selected = ordered.slice(phraseStartIdx);
  const t0 = selected[0].timestampMs;
  const qStep = quantizeBeats > 0 ? quantizeBeats : 0;

  return selected.map((ev, idx) => {
    const rawRelBeats = (ev.timestampMs - t0) * beatsPerMs;
    const rawDurBeats = Math.max(0.125, ev.durationMs * beatsPerMs);
    const snappedRel = qStep > 0 ? Math.round(rawRelBeats / qStep) * qStep : rawRelBeats;
    const snappedDur =
      qStep > 0 ? Math.max(qStep, Math.round(rawDurBeats / qStep) * qStep) : rawDurBeats;

    return {
      id: `dump_${Date.now().toString(36)}_${idx}`,
      pitch: Math.max(0, Math.min(127, Math.round(ev.pitch))),
      startBeat: Number(Math.max(0, anchorBeat + snappedRel).toFixed(4)),
      durationBeats: Number(Math.min(16, snappedDur).toFixed(4)),
      velocity: Math.max(1, Math.min(127, Math.round(ev.velocity))),
    };
  });
}
