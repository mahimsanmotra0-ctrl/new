/**
 * AbleMini Pi Audio OS - High-Performance Web MIDI Manager
 * Direct hardware controller connection (Novation Launchkey MK4 49, Akai MPK, Arturia KeyLab, etc.)
 * Provides ultra-low latency (<2ms) note triggering, CC mappings, and live MIDI Learn.
 */

import { AudioEngine } from '../audio/AudioEngine';
import { Track } from '../types/daw';

export interface WebMidiDevice {
  id: string;
  name: string;
  manufacturer: string;
  state: 'connected' | 'disconnected';
  type: 'input' | 'output';
}

export type MidiTargetAction =
  | 'masterVolume'
  | 'trackVolume'
  | 'trackPan'
  | 'trackCutoff'
  | 'trackReverb'
  | 'trackPitch'
  | 'activeTrackVolume'
  | 'activeTrackPan'
  | 'activeTrackCutoff'
  | 'activeTrackReverb'
  | 'activeTrackPitch'
  | 'trackMute'
  | 'trackSolo'
  | 'playToggle'
  | 'stop'
  | 'recordToggle'
  | 'loopToggle'
  | 'metronomeToggle'
  | 'selectTrackPrev'
  | 'selectTrackNext'
  | 'drumPad';

export interface MidiMapping {
  id: string;
  sourceType: 'cc' | 'note';
  channel: number; // 0 = any, 1-16
  number: number; // CC number (0-127) or Note number (0-127)
  target: MidiTargetAction;
  trackIndex?: number; // 0-based
  padIndex?: number; // 0-based
  label: string;
}

export interface MidiActivityEvent {
  type: 'noteon' | 'noteoff' | 'cc' | 'pitchbend';
  channel: number;
  number: number;
  value: number;
  timestamp: number;
  deviceName: string;
  latencyMs: number;
}

const STORAGE_KEY = 'ablemini_midi_mappings';

export const LAUNCHKEY_MK4_PRESET: MidiMapping[] = [
  // Faders 1-8 -> Tracks 1-8 Volume
  { id: 'lk_fader_1', sourceType: 'cc', channel: 0, number: 41, target: 'trackVolume', trackIndex: 0, label: 'Fader 1 → Track 1 Vol' },
  { id: 'lk_fader_2', sourceType: 'cc', channel: 0, number: 42, target: 'trackVolume', trackIndex: 1, label: 'Fader 2 → Track 2 Vol' },
  { id: 'lk_fader_3', sourceType: 'cc', channel: 0, number: 43, target: 'trackVolume', trackIndex: 2, label: 'Fader 3 → Track 3 Vol' },
  { id: 'lk_fader_4', sourceType: 'cc', channel: 0, number: 44, target: 'trackVolume', trackIndex: 3, label: 'Fader 4 → Track 4 Vol' },
  { id: 'lk_fader_5', sourceType: 'cc', channel: 0, number: 45, target: 'trackVolume', trackIndex: 4, label: 'Fader 5 → Track 5 Vol' },
  { id: 'lk_fader_6', sourceType: 'cc', channel: 0, number: 46, target: 'trackVolume', trackIndex: 5, label: 'Fader 6 → Track 6 Vol' },
  { id: 'lk_fader_7', sourceType: 'cc', channel: 0, number: 47, target: 'trackVolume', trackIndex: 6, label: 'Fader 7 → Track 7 Vol' },
  { id: 'lk_fader_8', sourceType: 'cc', channel: 0, number: 48, target: 'trackVolume', trackIndex: 7, label: 'Fader 8 → Track 8 Vol' },
  // Master Fader -> Master Volume
  { id: 'lk_master', sourceType: 'cc', channel: 0, number: 7, target: 'masterVolume', label: 'Master Fader (CC 7) → Master Vol' },
  // Rotary Pots 1-4 -> Active Track Controls
  { id: 'lk_knob_1', sourceType: 'cc', channel: 0, number: 21, target: 'activeTrackCutoff', label: 'Knob 1 (CC 21) → Active Filter Cutoff' },
  { id: 'lk_knob_2', sourceType: 'cc', channel: 0, number: 22, target: 'activeTrackReverb', label: 'Knob 2 (CC 22) → Active Reverb Mix' },
  { id: 'lk_knob_3', sourceType: 'cc', channel: 0, number: 23, target: 'activeTrackPan', label: 'Knob 3 (CC 23) → Active Track Pan' },
  { id: 'lk_knob_4', sourceType: 'cc', channel: 0, number: 24, target: 'activeTrackVolume', label: 'Knob 4 (CC 24) → Active Track Vol' },
  // Mod Wheel -> Active Cutoff
  { id: 'lk_mod', sourceType: 'cc', channel: 0, number: 1, target: 'activeTrackCutoff', label: 'Mod Wheel (CC 1) → Filter Cutoff' },
  // Transport Controls
  { id: 'lk_play', sourceType: 'cc', channel: 0, number: 115, target: 'playToggle', label: 'Play Button (CC 115)' },
  { id: 'lk_stop', sourceType: 'cc', channel: 0, number: 116, target: 'stop', label: 'Stop Button (CC 116)' },
  { id: 'lk_rec', sourceType: 'cc', channel: 0, number: 117, target: 'recordToggle', label: 'Record Button (CC 117)' },
  { id: 'lk_loop', sourceType: 'cc', channel: 0, number: 118, target: 'loopToggle', label: 'Loop Button (CC 118)' },
];

export const GENERIC_CONTROLLER_PRESET: MidiMapping[] = [
  { id: 'gen_vol', sourceType: 'cc', channel: 0, number: 7, target: 'activeTrackVolume', label: 'CC 7 → Active Track Vol' },
  { id: 'gen_pan', sourceType: 'cc', channel: 0, number: 10, target: 'activeTrackPan', label: 'CC 10 → Active Track Pan' },
  { id: 'gen_exp', sourceType: 'cc', channel: 0, number: 11, target: 'activeTrackCutoff', label: 'CC 11 → Filter Cutoff' },
  { id: 'gen_mod', sourceType: 'cc', channel: 0, number: 1, target: 'activeTrackCutoff', label: 'Mod Wheel (CC 1) → Filter Cutoff' },
  { id: 'gen_master', sourceType: 'cc', channel: 0, number: 14, target: 'masterVolume', label: 'CC 14 → Master Volume' },
];

// Fallback interfaces for Web MIDI API
interface GenericMidiInput {
  id: string;
  name?: string;
  manufacturer?: string;
  state: string;
  onmidimessage: ((event: GenericMidiMessageEvent) => void) | null;
}

interface GenericMidiMessageEvent {
  data: Uint8Array | number[];
  timeStamp: number;
}

interface GenericMidiAccess {
  inputs: Map<string, GenericMidiInput>;
  onstatechange: ((e: unknown) => void) | null;
}

export class MidiManager {
  private static instance: MidiManager;
  private midiAccess: GenericMidiAccess | null = null;
  private isSupported: boolean = false;
  private devices: WebMidiDevice[] = [];
  private mappings: MidiMapping[] = [];
  private sustainedNotes: Set<number> = new Set();
  private isSustainActive: boolean = false;

  // MIDI Learn State
  private isLearning: boolean = false;
  private learningTarget: MidiTargetAction | null = null;
  private learningTrackIndex?: number;
  private learningPadIndex?: number;

  // Live state callback delegates
  public onDevicesChange?: (devices: WebMidiDevice[]) => void;
  public onActivity?: (event: MidiActivityEvent) => void;
  public onMappingsChange?: (mappings: MidiMapping[]) => void;
  public onLearningStateChange?: (isLearning: boolean, target: MidiTargetAction | null) => void;

  // External Action Handlers provided by App
  public handleNoteOn?: (pitch: number, velocity: number) => void;
  public handleNoteOff?: (pitch: number) => void;
  public handleSustainPedal?: (held: boolean) => void;
  public handlePitchBend?: (normalized: number) => void;
  public handleAction?: (action: MidiTargetAction, value: number, trackIndex?: number, padIndex?: number) => void;

  private lastActiveTimestamp: number = 0;

  private constructor() {
    this.loadMappings();
  }

  public static getInstance(): MidiManager {
    if (!MidiManager.instance) {
      MidiManager.instance = new MidiManager();
    }
    return MidiManager.instance;
  }

  public async init(): Promise<boolean> {
    if (typeof window === 'undefined') return false;

    // Check Web MIDI API support
    const nav = navigator as unknown as { requestMIDIAccess?: (opt: { sysex: boolean }) => Promise<GenericMidiAccess> };
    if (!nav.requestMIDIAccess) {
      console.warn('Web MIDI API is not supported in this browser.');
      this.isSupported = false;
      return false;
    }

    try {
      const access = await nav.requestMIDIAccess({ sysex: false });
      this.midiAccess = access;
      this.isSupported = true;

      this.updateConnectedDevices();

      // Listen for hot-plug events (plugging in Novation Launchkey MK4, MPK, etc.)
      this.midiAccess.onstatechange = () => {
        this.updateConnectedDevices();
      };

      return true;
    } catch (err) {
      console.warn('Web MIDI Access request rejected or unavailable:', err);
      this.isSupported = false;
      return false;
    }
  }

  private updateConnectedDevices() {
    if (!this.midiAccess) return;

    const list: WebMidiDevice[] = [];
    this.midiAccess.inputs.forEach((input) => {
      list.push({
        id: input.id,
        name: input.name || 'External MIDI Device',
        manufacturer: input.manufacturer || 'Hardware Controller',
        state: input.state === 'connected' ? 'connected' : 'disconnected',
        type: 'input',
      });

      // Bind listener
      input.onmidimessage = (e) => this.onMidiMessage(e, input.name || 'MIDI Device');
    });

    this.devices = list;
    if (this.onDevicesChange) {
      this.onDevicesChange(list);
    }
  }

  /**
   * Ultra-fast zero-latency MIDI message dispatcher
   */
  private onMidiMessage(event: GenericMidiMessageEvent, deviceName: string) {
    const data = event.data;
    if (!data || data.length < 2) return;

    const status = data[0];
    const messageType = status & 0xf0;
    const channel = (status & 0x0f) + 1;
    const byte1 = data[1];
    const byte2 = data.length > 2 ? data[2] : 0;

    const now = performance.now();
    const latency = Math.max(0.1, Number((now - (event.timeStamp || now)).toFixed(2)));
    this.lastActiveTimestamp = Date.now();

    // 1. NOTE ON (0x90)
    if (messageType === 0x90 && byte2 > 0) {
      const pitch = byte1;
      const velocity = byte2;

      this.emitActivity({
        type: 'noteon',
        channel,
        number: pitch,
        value: velocity,
        timestamp: this.lastActiveTimestamp,
        deviceName,
        latencyMs: latency,
      });

      // Handle MIDI Learn if waiting for a note
      if (this.isLearning && this.learningTarget) {
        this.completeLearning('note', channel, pitch);
        return;
      }

      // Check custom mappings for this note
      const mapped = this.mappings.find(
        (m) => m.sourceType === 'note' && (m.channel === 0 || m.channel === channel) && m.number === pitch
      );

      if (mapped) {
        if (this.handleAction) {
          this.handleAction(mapped.target, velocity, mapped.trackIndex, mapped.padIndex);
        }
        return;
      }

      // Standard direct note playback
      if (this.handleNoteOn) {
        this.handleNoteOn(pitch, velocity);
      }
      return;
    }

    // 2. NOTE OFF (0x80 or 0x90 with velocity 0)
    if (messageType === 0x80 || (messageType === 0x90 && byte2 === 0)) {
      const pitch = byte1;

      this.emitActivity({
        type: 'noteoff',
        channel,
        number: pitch,
        value: 0,
        timestamp: this.lastActiveTimestamp,
        deviceName,
        latencyMs: latency,
      });

      // When App/AudioEngine owns CC 64 sustain deferral, pass NoteOff directly through;
      // otherwise use local MidiManager sustain tracking fallback.
      if (!this.handleSustainPedal && this.isSustainActive) {
        this.sustainedNotes.add(pitch);
        return;
      }

      if (this.handleNoteOff) {
        this.handleNoteOff(pitch);
      }
      return;
    }

    // 3. CONTROL CHANGE (0xB0)
    if (messageType === 0xb0) {
      const cc = byte1;
      const val = byte2;

      this.emitActivity({
        type: 'cc',
        channel,
        number: cc,
        value: val,
        timestamp: this.lastActiveTimestamp,
        deviceName,
        latencyMs: latency,
      });

      // Sustain Pedal (CC 64)
      if (cc === 64) {
        const held = val >= 64;
        this.isSustainActive = held;
        if (this.handleSustainPedal) {
          this.sustainedNotes.clear();
          this.handleSustainPedal(held);
        } else if (!held) {
          if (this.handleNoteOff) {
            this.sustainedNotes.forEach((p) => this.handleNoteOff?.(p));
          }
          this.sustainedNotes.clear();
        }
      }

      // Handle MIDI Learn for CC
      if (this.isLearning && this.learningTarget) {
        this.completeLearning('cc', channel, cc);
        return;
      }

      // Check custom CC mappings
      const mapped = this.mappings.find(
        (m) => m.sourceType === 'cc' && (m.channel === 0 || m.channel === channel) && m.number === cc
      );

      if (mapped && this.handleAction) {
        this.handleAction(mapped.target, val, mapped.trackIndex, mapped.padIndex);
        return;
      }

      // Default Mod Wheel (CC 1)
      if (cc === 1 && this.handleAction) {
        this.handleAction('activeTrackCutoff', val);
      }
      return;
    }

    // 4. PITCH BEND (0xE0)
    if (messageType === 0xe0) {
      const bend14 = (byte2 << 7) | byte1; // 0 to 16383, 8192 center
      const normalized = (bend14 - 8192) / 8192; // -1.0 to +1.0

      this.emitActivity({
        type: 'pitchbend',
        channel,
        number: 0,
        value: bend14,
        timestamp: this.lastActiveTimestamp,
        deviceName,
        latencyMs: latency,
      });

      if (this.handlePitchBend) {
        this.handlePitchBend(normalized);
      } else if (this.handleAction) {
        this.handleAction('activeTrackPitch', normalized);
      }
    }
  }

  private emitActivity(ev: MidiActivityEvent) {
    if (this.onActivity) {
      this.onActivity(ev);
    }
  }

  // --- MIDI Learn Workflow ---

  public startLearning(target: MidiTargetAction, trackIndex?: number, padIndex?: number) {
    this.isLearning = true;
    this.learningTarget = target;
    this.learningTrackIndex = trackIndex;
    this.learningPadIndex = padIndex;

    if (this.onLearningStateChange) {
      this.onLearningStateChange(true, target);
    }
  }

  public cancelLearning() {
    this.isLearning = false;
    this.learningTarget = null;
    this.learningTrackIndex = undefined;
    this.learningPadIndex = undefined;

    if (this.onLearningStateChange) {
      this.onLearningStateChange(false, null);
    }
  }

  private completeLearning(sourceType: 'cc' | 'note', channel: number, number: number) {
    if (!this.learningTarget) return;

    // Remove any previous mapping for this source or target to avoid collisions
    const target = this.learningTarget;
    const trackIndex = this.learningTrackIndex;
    const padIndex = this.learningPadIndex;

    const label = `${sourceType.toUpperCase()} ${number} (Ch ${channel}) → ${this.formatTargetLabel(
      target,
      trackIndex,
      padIndex
    )}`;

    const newMapping: MidiMapping = {
      id: `map_${Date.now()}`,
      sourceType,
      channel,
      number,
      target,
      trackIndex,
      padIndex,
      label,
    };

    // Filter out existing mapping with the same CC/note or same target
    const updated = this.mappings.filter(
      (m) =>
        !(m.sourceType === sourceType && m.channel === channel && m.number === number) &&
        !(m.target === target && m.trackIndex === trackIndex && m.padIndex === padIndex)
    );

    updated.push(newMapping);
    this.setMappings(updated);
    this.cancelLearning();
  }

  private formatTargetLabel(target: MidiTargetAction, trackIndex?: number, padIndex?: number): string {
    switch (target) {
      case 'masterVolume':
        return 'Master Volume';
      case 'trackVolume':
        return `Track ${(trackIndex ?? 0) + 1} Volume`;
      case 'trackPan':
        return `Track ${(trackIndex ?? 0) + 1} Pan`;
      case 'trackCutoff':
        return `Track ${(trackIndex ?? 0) + 1} Filter Cutoff`;
      case 'trackReverb':
        return `Track ${(trackIndex ?? 0) + 1} Reverb Mix`;
      case 'trackPitch':
        return `Track ${(trackIndex ?? 0) + 1} Pitch`;
      case 'activeTrackVolume':
        return 'Active Track Volume';
      case 'activeTrackPan':
        return 'Active Track Pan';
      case 'activeTrackCutoff':
        return 'Active Track Filter Cutoff';
      case 'activeTrackReverb':
        return 'Active Track Reverb Mix';
      case 'activeTrackPitch':
        return 'Active Track Pitch';
      case 'playToggle':
        return 'Play / Pause';
      case 'stop':
        return 'Stop';
      case 'recordToggle':
        return 'Record';
      case 'loopToggle':
        return 'Loop Toggle';
      case 'metronomeToggle':
        return 'Metronome Toggle';
      case 'selectTrackPrev':
        return 'Previous Track';
      case 'selectTrackNext':
        return 'Next Track';
      case 'drumPad':
        return `Drum Pad ${(padIndex ?? 0) + 1}`;
      default:
        return target;
    }
  }

  // --- Mappings Management ---

  public getMappings(): MidiMapping[] {
    return this.mappings;
  }

  public setMappings(mappings: MidiMapping[]) {
    this.mappings = mappings;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(mappings));
    } catch {
      // ignore
    }
    if (this.onMappingsChange) {
      this.onMappingsChange(mappings);
    }
  }

  public deleteMapping(id: string) {
    const updated = this.mappings.filter((m) => m.id !== id);
    this.setMappings(updated);
  }

  public clearAllMappings() {
    this.setMappings([]);
  }

  public loadPreset(name: 'launchkey' | 'generic') {
    if (name === 'launchkey') {
      this.setMappings([...LAUNCHKEY_MK4_PRESET]);
    } else {
      this.setMappings([...GENERIC_CONTROLLER_PRESET]);
    }
  }

  private loadMappings() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        this.mappings = JSON.parse(saved);
        return;
      }
    } catch {
      // fallback
    }
    // Default to Launchkey MK4 mappings
    this.mappings = [...LAUNCHKEY_MK4_PRESET];
  }

  public getDevices(): WebMidiDevice[] {
    return this.devices;
  }

  public getIsSupported(): boolean {
    return this.isSupported;
  }

  public getIsLearning(): boolean {
    return this.isLearning;
  }

  public getLearningTarget(): MidiTargetAction | null {
    return this.learningTarget;
  }
}
