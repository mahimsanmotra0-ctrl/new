/**
 * AbleMini Pi Audio OS - Custom Presets Storage Manager
 * Handles user-saved custom drum kits and custom sampler instruments in LocalStorage
 */

import { DrumPad } from '../types/daw';

export interface CustomDrumKitPreset {
  id: string;
  name: string;
  createdAt: number;
  pads: DrumPad[];
}

export interface CustomSamplerPreset {
  id: string;
  name: string;
  createdAt: number;
  sampleFileName: string;
  sampleBufferId: string;
  samplePeaks: number[];
  sampleDurationSeconds: number;
  sampleTrimStart: number;
  sampleTrimEnd: number;
  samplePitchSemitones?: number;
  samplePlaybackMode?: 'classic' | 'oneshot';
  sampleReverse?: boolean;
  attack: number;
  release: number;
  waveform?: 'sawtooth' | 'square' | 'triangle' | 'sine';
  fx: {
    reverbMix: number;
    filterCutoff: number;
    pitchSemitones?: number;
  };
}

const DRUM_PRESETS_KEY = 'ablemini_custom_drum_presets';
const SAMPLER_PRESETS_KEY = 'ablemini_custom_sampler_presets';

// ================= DRUM KIT PRESETS =================
export function getCustomDrumPresets(): CustomDrumKitPreset[] {
  try {
    const raw = localStorage.getItem(DRUM_PRESETS_KEY);
    if (!raw) return [];
    return JSON.parse(raw);
  } catch (err) {
    console.error('Failed to load custom drum presets', err);
    return [];
  }
}

export function saveCustomDrumPreset(name: string, pads: DrumPad[]): CustomDrumKitPreset {
  const existing = getCustomDrumPresets();
  const newPreset: CustomDrumKitPreset = {
    id: `drum_preset_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    name: name.trim() || `Custom Drum Kit ${existing.length + 1}`,
    createdAt: Date.now(),
    // Clone pads to preserve independent state
    pads: JSON.parse(JSON.stringify(pads)),
  };

  const updated = [newPreset, ...existing];
  try {
    localStorage.setItem(DRUM_PRESETS_KEY, JSON.stringify(updated));
  } catch (err) {
    console.error('Failed to save drum preset to localStorage', err);
  }
  return newPreset;
}

export function deleteCustomDrumPreset(id: string): CustomDrumKitPreset[] {
  const existing = getCustomDrumPresets();
  const updated = existing.filter((p) => p.id !== id);
  try {
    localStorage.setItem(DRUM_PRESETS_KEY, JSON.stringify(updated));
  } catch (err) {
    console.error('Failed to update drum presets after deletion', err);
  }
  return updated;
}

// ================= SAMPLER PRESETS =================
export function getCustomSamplerPresets(): CustomSamplerPreset[] {
  try {
    const raw = localStorage.getItem(SAMPLER_PRESETS_KEY);
    if (!raw) return [];
    return JSON.parse(raw);
  } catch (err) {
    console.error('Failed to load custom sampler presets', err);
    return [];
  }
}

export function saveCustomSamplerPreset(
  presetData: Omit<CustomSamplerPreset, 'id' | 'createdAt'>
): CustomSamplerPreset {
  const existing = getCustomSamplerPresets();
  const newPreset: CustomSamplerPreset = {
    ...presetData,
    id: `sampler_preset_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    name: presetData.name.trim() || `Custom Sampler ${existing.length + 1}`,
    createdAt: Date.now(),
  };

  const updated = [newPreset, ...existing];
  try {
    localStorage.setItem(SAMPLER_PRESETS_KEY, JSON.stringify(updated));
  } catch (err) {
    console.error('Failed to save sampler preset to localStorage', err);
  }
  return newPreset;
}

export function deleteCustomSamplerPreset(id: string): CustomSamplerPreset[] {
  const existing = getCustomSamplerPresets();
  const updated = existing.filter((p) => p.id !== id);
  try {
    localStorage.setItem(SAMPLER_PRESETS_KEY, JSON.stringify(updated));
  } catch (err) {
    console.error('Failed to update sampler presets after deletion', err);
  }
  return updated;
}
