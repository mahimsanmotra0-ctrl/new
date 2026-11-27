/**
 * Real-Time LFO & Envelope Follower Modulation Engine
 * Runs outside React state at ~30Hz to modulate AudioEngine DSP parameters
 * and update subscribed RotaryKnob modulation indicators directly without re-rendering React trees.
 */

import type { ModulatorDevice, ModulatorMapping, Track } from '../types/daw';
import {
  computeModulatedParameterValue,
  evaluateLfoSample,
  stepEnvelopeFollower,
} from '../utils/modulators';
import { AudioEngine } from './AudioEngine';

export interface ModulationTargetDescriptor {
  targetTrackId: string;
  targetKey: string;
  targetLabel: string;
  min: number;
  max: number;
}

export interface ModulationLearnSource {
  trackId: string;
  modulatorId: string;
  modulatorName: string;
}

type LearnListener = (source: ModulationLearnSource | null) => void;
type TargetUiListener = (normalizedModulatedPos: number | null) => void;
type ModSignalListener = (signal: number) => void;
type MappingAssignHandler = (source: ModulationLearnSource, target: ModulationTargetDescriptor) => void;
type VstModApplyHandler = (trackId: string, instanceId: string, paramId: string, value: number) => void;

export class ModulationEngine {
  private static instance: ModulationEngine;
  private tracks: Track[] = [];
  private bpm: number = 128;
  private timerId: number | null = null;
  private lastTickMs: number = 0;

  private envStates: Map<string, number> = new Map();
  private modSignals: Map<string, number> = new Map();

  private learnSource: ModulationLearnSource | null = null;
  private learnListeners: Set<LearnListener> = new Set();
  private assignHandler: MappingAssignHandler | null = null;
  private vstApplyHandler: VstModApplyHandler | null = null;

  private targetUiListeners: Map<string, Set<TargetUiListener>> = new Map();
  private modSignalListeners: Map<string, Set<ModSignalListener>> = new Map();
  private activeTargetKeys: Set<string> = new Set();

  public static getInstance(): ModulationEngine {
    if (!ModulationEngine.instance) {
      ModulationEngine.instance = new ModulationEngine();
    }
    return ModulationEngine.instance;
  }

  public setAssignHandler(handler: MappingAssignHandler | null) {
    this.assignHandler = handler;
  }

  public setVstApplyHandler(handler: VstModApplyHandler | null) {
    this.vstApplyHandler = handler;
  }

  public syncProject(tracks: Track[], bpm: number) {
    this.tracks = tracks;
    this.bpm = Math.max(40, Math.min(240, bpm || 128));
    this.ensureLoopState();
  }

  public getLearnSource(): ModulationLearnSource | null {
    return this.learnSource;
  }

  public setLearnSource(source: ModulationLearnSource | null) {
    this.learnSource = source;
    this.learnListeners.forEach((cb) => {
      try {
        cb(source);
      } catch {
        // ignore
      }
    });
  }

  public toggleLearnSource(source: ModulationLearnSource) {
    if (
      this.learnSource &&
      this.learnSource.trackId === source.trackId &&
      this.learnSource.modulatorId === source.modulatorId
    ) {
      this.setLearnSource(null);
    } else {
      this.setLearnSource(source);
    }
  }

  public tryBindTarget(target: ModulationTargetDescriptor): boolean {
    if (!this.learnSource) return false;
    const src = this.learnSource;
    this.setLearnSource(null);
    this.assignHandler?.(src, target);
    return true;
  }

  public subscribeLearnMode(cb: LearnListener): () => void {
    this.learnListeners.add(cb);
    cb(this.learnSource);
    return () => {
      this.learnListeners.delete(cb);
    };
  }

  public static makeUiTargetId(trackId: string, targetKey: string): string {
    return `${trackId}::${targetKey}`;
  }

  public subscribeTargetUi(uiTargetId: string, cb: TargetUiListener): () => void {
    let set = this.targetUiListeners.get(uiTargetId);
    if (!set) {
      set = new Set();
      this.targetUiListeners.set(uiTargetId, set);
    }
    set.add(cb);
    return () => {
      const s = this.targetUiListeners.get(uiTargetId);
      if (s) {
        s.delete(cb);
        if (s.size === 0) this.targetUiListeners.delete(uiTargetId);
      }
    };
  }

  public subscribeModSignal(modulatorId: string, cb: ModSignalListener): () => void {
    let set = this.modSignalListeners.get(modulatorId);
    if (!set) {
      set = new Set();
      this.modSignalListeners.set(modulatorId, set);
    }
    set.add(cb);
    cb(this.modSignals.get(modulatorId) ?? 0);
    this.ensureLoopState();
    return () => {
      const s = this.modSignalListeners.get(modulatorId);
      if (s) {
        s.delete(cb);
        if (s.size === 0) this.modSignalListeners.delete(modulatorId);
      }
      this.ensureLoopState();
    };
  }

  private hasActiveWork(): boolean {
    if (this.modSignalListeners.size > 0) return true;
    for (const track of this.tracks) {
      if (track.modulators?.some((m) => m.enabled && m.mappings.length > 0)) {
        return true;
      }
    }
    return false;
  }

  private ensureLoopState() {
    if (typeof window === 'undefined') return;
    if (this.hasActiveWork()) {
      if (this.timerId === null) {
        this.lastTickMs = performance.now();
        this.timerId = window.setInterval(() => this.tick(), 33);
      }
    } else if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
      this.clearAllTargetUi();
    }
  }

  private clearAllTargetUi() {
    this.activeTargetKeys.forEach((uiId) => {
      this.targetUiListeners.get(uiId)?.forEach((cb) => cb(null));
    });
    this.activeTargetKeys.clear();
  }

  private readBaseValue(track: Track, targetKey: string): number | null {
    if (targetKey === 'track:volume') return track.volume;
    if (targetKey === 'track:pan') return track.pan;
    if (targetKey.startsWith('fx:')) {
      const fxProp = targetKey.slice(3) as keyof Track['fx'];
      const val = track.fx?.[fxProp];
      if (typeof val === 'number') return val;
      if (fxProp === 'filterCutoff') return 16000;
      if (fxProp === 'resonance') return 1;
      if (fxProp === 'highpassHz') return 20;
      return 0;
    }
    if (targetKey.startsWith('vst:')) {
      const parts = targetKey.split(':');
      const instanceId = parts[1];
      const paramId = parts[2];
      const inst =
        track.activeVstInstrument?.instanceId === instanceId
          ? track.activeVstInstrument
          : track.vstPlugins?.find((p) => p.instanceId === instanceId);
      if (inst && typeof inst.parameters[paramId] === 'number') {
        return inst.parameters[paramId];
      }
    }
    return null;
  }

  private tick() {
    const nowMs = performance.now();
    const dtMs = Math.max(5, Math.min(120, nowMs - (this.lastTickMs || nowMs - 33)));
    this.lastTickMs = nowMs;

    const engine = AudioEngine.getInstance();
    const ctx = engine.getContext();
    const timeSec = ctx ? ctx.currentTime : nowMs / 1000;

    // Collect contributions per uiTargetId = `${targetTrackId}::${targetKey}`
    const grouped = new Map<
      string,
      {
        mapping: ModulatorMapping;
        contributions: Array<{ signal: number; depthPct: number }>;
      }
    >();

    for (const track of this.tracks) {
      const mods: ModulatorDevice[] | undefined = track.modulators;
      if (!mods || mods.length === 0) continue;

      for (const mod of mods) {
        let sig = 0;
        if (mod.enabled) {
          if (mod.kind === 'lfo') {
            sig = evaluateLfoSample({
              timeSec,
              bpm: this.bpm,
              rateHz: mod.rateHz,
              syncEnabled: mod.syncEnabled,
              syncDivision: mod.syncDivision,
              waveform: mod.waveform,
              phaseDeg: mod.phaseDeg,
              depth: mod.depth,
              jitter: mod.jitter,
              jitterSeed: mod.id.length * 31,
            });
          } else {
            const srcId = mod.envSourceTrackId === 'self' ? track.id : mod.envSourceTrackId;
            const rawPeak = engine.getRawBusPeakLinear(srcId);
            const prevEnv = this.envStates.get(mod.id) ?? 0;
            const nextEnv = stepEnvelopeFollower({
              prevEnv,
              inputPeakLinear: rawPeak,
              attackMs: mod.attackMs,
              releaseMs: mod.releaseMs,
              sensitivity: mod.sensitivity,
              dtMs,
            });
            this.envStates.set(mod.id, nextEnv);
            sig = nextEnv * Math.max(0, Math.min(1, mod.depth ?? 1));
          }
        }
        this.modSignals.set(mod.id, sig);
        this.modSignalListeners.get(mod.id)?.forEach((cb) => cb(sig));

        if (!mod.enabled || mod.mappings.length === 0) continue;
        for (const mapping of mod.mappings) {
          const uiId = ModulationEngine.makeUiTargetId(mapping.targetTrackId, mapping.targetKey);
          let entry = grouped.get(uiId);
          if (!entry) {
            entry = { mapping, contributions: [] };
            grouped.set(uiId, entry);
          }
          entry.contributions.push({ signal: sig, depthPct: mapping.depthPct });
        }
      }
    }

    // Clear indicators for targets that are no longer modulated
    this.activeTargetKeys.forEach((uiId) => {
      if (!grouped.has(uiId)) {
        this.targetUiListeners.get(uiId)?.forEach((cb) => cb(null));
        this.activeTargetKeys.delete(uiId);
      }
    });

    grouped.forEach(({ mapping, contributions }, uiId) => {
      const targetTrack = this.tracks.find((t) => t.id === mapping.targetTrackId);
      if (!targetTrack) return;
      const baseVal = this.readBaseValue(targetTrack, mapping.targetKey);
      if (baseVal === null) return;

      const finalVal = computeModulatedParameterValue(
        baseVal,
        mapping.min,
        mapping.max,
        contributions
      );

      if (mapping.targetKey.startsWith('vst:')) {
        const [, instanceId, paramId] = mapping.targetKey.split(':');
        this.vstApplyHandler?.(mapping.targetTrackId, instanceId, paramId, finalVal);
      } else {
        engine.applyModulatedTrackParam(mapping.targetTrackId, mapping.targetKey, finalVal);
      }

      const span = Math.max(1e-6, mapping.max - mapping.min);
      const norm = Math.max(0, Math.min(1, (finalVal - mapping.min) / span));
      this.activeTargetKeys.add(uiId);
      this.targetUiListeners.get(uiId)?.forEach((cb) => cb(norm));
    });
  }
}
