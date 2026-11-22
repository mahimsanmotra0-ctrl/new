/**
 * AbleMini Pi Audio OS — Off-Thread AudioWorklet SoundFont (.sf3 / .sf2) Synthesizer Engine
 * Powered by spessasynth_lib (WorkletSynthesizer) running inside an isolated AudioWorklet thread.
 * Automatically activates when `core_instruments.sf3` is present or loaded, leaving zero main-thread
 * sample-decoding stutter on low-end PCs, while cleanly allowing the WebAudio Set 1 fallback when absent.
 */

import { WorkletSynthesizer } from 'spessasynth_lib';
import { PianoKeysVoicingProfile, resolveSet1VoicingProfile } from './pianoKeysVoicing';
import { Track } from '../types/daw';

export interface Sf3VoiceHandle {
  channel: number;
  pitch: number;
}

const CHANNEL_POOL = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15]; // Avoid GM drum ch 9

export class SpessaSf3WorkletEngine {
  private ctx: AudioContext | null = null;
  private synth: WorkletSynthesizer | null = null;
  private outputNode: GainNode | null = null;
  private initStarted = false;
  private workletModuleLoaded = false;
  private soundBankLoaded = false;
  private bankLoadPromise: Promise<boolean> | null = null;

  private trackChannelMap: Map<string, number> = new Map();
  private channelProgramState: Map<number, { bank: number; program: number; cutoffNorm: number; reverbNorm: number }> = new Map();
  private onStateChange?: () => void;

  constructor(onStateChange?: () => void) {
    this.onStateChange = onStateChange;
  }

  public isSoundBankReady(): boolean {
    return Boolean(this.synth && this.soundBankLoaded);
  }

  public getTrackChannel(trackId: string): number {
    const existing = this.trackChannelMap.get(trackId);
    if (existing !== undefined) return existing;
    const assigned = CHANNEL_POOL[this.trackChannelMap.size % CHANNEL_POOL.length];
    this.trackChannelMap.set(trackId, assigned);
    return assigned;
  }

  /**
   * Probes /soundfonts/manifest.json cleanly (200 OK) so browser DevTools stays free of 404 console spam
   * when core_instruments.sf3 is not bundled yet, and automatically initializes the AudioWorklet when present.
   */
  public async tryAutoInitialize(ctx: AudioContext, targetNode: AudioNode): Promise<boolean> {
    if (this.soundBankLoaded) return true;
    if (this.bankLoadPromise) return this.bankLoadPromise;

    this.ctx = ctx;
    this.bankLoadPromise = (async () => {
      try {
        // Check manifest first to guarantee zero 404 network error spam
        let soundfontUrl: string | null = null;

        // Under Electron desktop preview/dev, check local disk via fs if available
        if (typeof window !== 'undefined' && (window as unknown as { require?: (mod: string) => unknown }).require) {
          try {
            const fs = (window as unknown as { require: (m: string) => { existsSync: (p: string) => boolean; readFileSync: (p: string) => Uint8Array } }).require('fs');
            const path = (window as unknown as { require: (m: string) => { join: (...args: string[]) => string } }).require('path');
            const proc = (window as unknown as { process?: { cwd?: () => string } }).process;
            const cwd = proc?.cwd?.() || '';
            const diskCandidates = [
              path.join(cwd, 'public', 'soundfonts', 'core_instruments.sf3'),
              path.join(cwd, 'dist', 'soundfonts', 'core_instruments.sf3'),
            ];
            for (const candidate of diskCandidates) {
              if (fs.existsSync(candidate)) {
                const raw = fs.readFileSync(candidate);
                const copy = new Uint8Array(raw.byteLength);
                copy.set(raw);
                return await this.loadSoundFontBuffer(ctx, targetNode, copy.buffer);
              }
            }
          } catch {
            // fallback to browser manifest probe
          }
        }

        const manifestResp = await fetch('/soundfonts/manifest.json', { cache: 'no-cache' });
        if (manifestResp.ok) {
          const manifest = (await manifestResp.json()) as { coreSoundFontUrl?: string | null };
          if (manifest && typeof manifest.coreSoundFontUrl === 'string' && manifest.coreSoundFontUrl.trim()) {
            soundfontUrl = manifest.coreSoundFontUrl.trim();
          }
        }

        if (!soundfontUrl) {
          return false;
        }

        const sfResp = await fetch(soundfontUrl);
        if (!sfResp.ok) {
          return false;
        }
        const buffer = await sfResp.arrayBuffer();
        return await this.loadSoundFontBuffer(ctx, targetNode, buffer);
      } catch {
        return false;
      } finally {
        this.bankLoadPromise = null;
      }
    })();

    return this.bankLoadPromise;
  }

  public async loadSoundFontBuffer(
    ctx: AudioContext,
    targetNode: AudioNode,
    arrayBuffer: ArrayBuffer
  ): Promise<boolean> {
    if (!ctx.audioWorklet) return false;
    this.ctx = ctx;

    try {
      if (!this.workletModuleLoaded) {
        await ctx.audioWorklet.addModule('/spessasynth_processor.min.js');
        this.workletModuleLoaded = true;
      }

      if (!this.synth && !this.initStarted) {
        this.initStarted = true;
        this.synth = new WorkletSynthesizer(ctx, {
          eventsEnabled: false,
        });
        this.outputNode = ctx.createGain();
        this.outputNode.gain.setValueAtTime(1.0, ctx.currentTime);
        this.synth.connect(this.outputNode);
        this.outputNode.connect(targetNode);
        await this.synth.isReady;
        // Cap polyphony gracefully for low-end CPUs
        try {
          this.synth.setSystemParameter('voiceCap', 28);
        } catch {
          // ignore if optional
        }
      }

      if (!this.synth) return false;
      await this.synth.soundBankManager.addSoundBank(arrayBuffer, 'core_instruments');
      this.soundBankLoaded = true;
      this.onStateChange?.();
      return true;
    } catch {
      this.soundBankLoaded = false;
      return false;
    }
  }

  public syncTrackPreset(track: Track): PianoKeysVoicingProfile | null {
    const profile = resolveSet1VoicingProfile({
      keyInstrumentId: track.keyInstrumentId,
      soundfontInstrumentId: track.soundfontInstrumentId,
      gmBank: track.gmBank,
      gmProgram: track.gmProgram,
    });
    if (!profile || !this.synth || !this.soundBankLoaded) return profile;

    const ch = this.getTrackChannel(track.id);
    const cutoffHz = track.fx?.filterCutoff ?? profile.baseCutoffHz + profile.velocityCutoffBoostHz;
    const cutoffNorm = Math.max(0, Math.min(127, Math.round(((Math.log2(Math.max(250, cutoffHz) / 250)) / 6.2) * 127)));
    const reverbNorm = Math.max(0, Math.min(127, Math.round((track.fx?.reverbMix ?? profile.reverbSendDefault) * 127)));

    const prev = this.channelProgramState.get(ch);
    if (!prev || prev.bank !== profile.gmBank || prev.program !== profile.gmProgram) {
      // Bank Select MSB (CC 0) + Program Change
      this.synth.controllerChange(ch, 0, profile.gmBank);
      this.synth.programChange(ch, profile.gmProgram);
      // Channel Pan
      const pan7 = Math.max(0, Math.min(127, Math.round(((track.pan ?? 0) + 1) * 63.5)));
      this.synth.controllerChange(ch, 10, pan7);
      // Channel Volume
      const vol7 = Math.max(0, Math.min(127, Math.round(Math.min(1, track.volume ?? 0.85) * 127)));
      this.synth.controllerChange(ch, 7, vol7);
    }

    if (!prev || Math.abs(prev.cutoffNorm - cutoffNorm) >= 2) {
      // CC 74 Brightness / Lowpass Cutoff
      this.synth.controllerChange(ch, 74, cutoffNorm);
    }
    if (!prev || Math.abs(prev.reverbNorm - reverbNorm) >= 2) {
      // CC 91 Reverb Send Level
      this.synth.controllerChange(ch, 91, reverbNorm);
      // CC 93 Chorus Send (subtle shimmer on DX7 / Rhodes)
      const chorusNorm = profile.chorusShimmerCents > 0 ? Math.min(127, Math.round(profile.chorusShimmerCents * 10)) : 0;
      this.synth.controllerChange(ch, 93, chorusNorm);
    }

    this.channelProgramState.set(ch, {
      bank: profile.gmBank,
      program: profile.gmProgram,
      cutoffNorm,
      reverbNorm,
    });
    return profile;
  }

  public noteOn(track: Track, pitch: number, velocity: number, timeSec?: number): boolean {
    if (!this.synth || !this.soundBankLoaded || !this.ctx) return false;
    this.syncTrackPreset(track);
    const ch = this.getTrackChannel(track.id);
    const midi = Math.max(0, Math.min(127, Math.round(pitch)));
    const vel = Math.max(1, Math.min(127, Math.round(velocity)));

    if (timeSec && timeSec > this.ctx.currentTime + 0.002) {
      this.synth.noteOn(ch, midi, vel, { time: timeSec });
    } else {
      this.synth.noteOn(ch, midi, vel);
    }
    return true;
  }

  public noteOff(trackId: string, pitch: number, timeSec?: number): boolean {
    if (!this.synth || !this.soundBankLoaded || !this.ctx) return false;
    const ch = this.getTrackChannel(trackId);
    const midi = Math.max(0, Math.min(127, Math.round(pitch)));

    if (timeSec && timeSec > this.ctx.currentTime + 0.002) {
      this.synth.noteOff(ch, midi, { time: timeSec });
    } else {
      this.synth.noteOff(ch, midi);
    }
    return true;
  }

  public setSustainPedal(trackId: string, held: boolean): void {
    if (!this.synth || !this.soundBankLoaded) return;
    const ch = this.getTrackChannel(trackId);
    this.synth.controllerChange(ch, 64, held ? 127 : 0);
  }

  public setPitchBend(trackId: string, normalizedMinus1To1: number): void {
    if (!this.synth || !this.soundBankLoaded) return;
    const ch = this.getTrackChannel(trackId);
    const clamped = Math.max(-1, Math.min(1, normalizedMinus1To1));
    const wheel14 = Math.max(0, Math.min(16383, Math.round(8192 + clamped * 8191)));
    this.synth.pitchWheel(ch, wheel14);
  }

  public stopAll(): void {
    if (!this.synth) return;
    try {
      this.synth.stopAll(false);
    } catch {
      // ignore
    }
  }

  public dispose(): void {
    if (this.synth) {
      try {
        this.synth.stopAll(true);
        this.synth.destroy();
      } catch {
        // ignore
      }
      this.synth = null;
    }
    this.soundBankLoaded = false;
    this.initStarted = false;
  }
}
