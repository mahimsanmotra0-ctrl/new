/**
 * AbleMini Pi Audio OS - Persistent User Custom Sample Library
 * Persists user-uploaded samples across all projects and browser reloads.
 * Saves waveform peaks, audio buffers, metadata, and data URLs.
 */

import { AudioEngine } from '../audio/AudioEngine';

export interface UserCustomSample {
  id: string;
  name: string;
  category: string;
  durationSeconds: number;
  peaks: number[];
  bufferId: string;
  dataUrl?: string; // base64 audio stored permanently in localStorage
  createdAt: number;
  fileSizeFormatted: string;
}

const STORAGE_KEY = 'ablemini_permanent_user_samples_v1';

/**
 * Retrieves all permanently stored user samples
 */
export function getUserCustomSamples(): UserCustomSample[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Saves a user sample into permanent storage and decodes its buffer
 */
export async function saveUserCustomSample(
  file: File,
  category: string = 'My Samples'
): Promise<UserCustomSample> {
  const audioEngine = AudioEngine.getInstance();
  await audioEngine.initContext();
  const ctx = audioEngine.getContext();
  if (!ctx) throw new Error('AudioContext not ready');

  // Decode audio data for peaks and buffer
  const arrayBuffer = await file.arrayBuffer();
  // Clone array buffer for decodeAudioData which detaches it
  const arrayBufferCopy = arrayBuffer.slice(0);
  const audioBuffer = await ctx.decodeAudioData(arrayBuffer);

  // Generate 512-bin peak decimation for crisp Ableton-style waveform fallback
  const channelData = audioBuffer.getChannelData(0);
  const peakCount = 512;
  const step = Math.max(1, Math.floor(channelData.length / peakCount));
  const peaks: number[] = [];
  for (let i = 0; i < peakCount; i++) {
    const start = i * step;
    const end = Math.min(channelData.length, start + step);
    let max = 0;
    for (let j = start; j < end; j++) {
      const abs = Math.abs(channelData[j]);
      if (abs > max) max = abs;
    }
    peaks.push(Math.round(max * 1000) / 1000);
  }

  // Generate bufferId and store in AudioEngine
  const sampleId = `user_smp_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  const bufferId = `buf_${sampleId}`;
  audioEngine.storeAudioBuffer(bufferId, audioBuffer);

  // Convert to base64 DataURL for permanent cross-session storage
  let dataUrl: string | undefined;
  if (arrayBufferCopy.byteLength < 5 * 1024 * 1024) {
    try {
      const bytes = new Uint8Array(arrayBufferCopy);
      let binary = '';
      const len = bytes.byteLength;
      for (let i = 0; i < len; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      dataUrl = `data:${file.type || 'audio/wav'};base64,${btoa(binary)}`;
    } catch {
      // ignore
    }
  }

  const sizeKb = Math.round(file.size / 1024);
  const fileSizeFormatted = sizeKb > 1024 ? `${(sizeKb / 1024).toFixed(1)} MB` : `${sizeKb} KB`;

  const newSample: UserCustomSample = {
    id: sampleId,
    name: file.name.replace(/\.[^/.]+$/, ''),
    category,
    durationSeconds: Math.round(audioBuffer.duration * 100) / 100,
    peaks,
    bufferId,
    dataUrl,
    createdAt: Date.now(),
    fileSizeFormatted,
  };

  const current = getUserCustomSamples();
  const updated = [newSample, ...current.filter((s) => s.id !== newSample.id)];

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // If quota exceeded, save without dataUrl
    const lightweight = updated.map((s) => ({ ...s, dataUrl: undefined }));
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(lightweight));
    } catch {
      // ignore
    }
  }

  return newSample;
}

/**
 * Deletes a user sample permanently
 */
export function deleteUserCustomSample(id: string): void {
  try {
    const current = getUserCustomSamples();
    const updated = current.filter((s) => s.id !== id);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // ignore
  }
}

/**
 * Loads all stored user samples into AudioEngine on boot
 */
export async function restoreUserCustomSamplesToAudioEngine(): Promise<void> {
  const audioEngine = AudioEngine.getInstance();
  const ctx = audioEngine.getContext();
  if (!ctx) return;

  const samples = getUserCustomSamples();
  for (const s of samples) {
    if (s.dataUrl && !audioEngine.hasAudioBuffer(s.bufferId)) {
      try {
        const res = await fetch(s.dataUrl);
        const arrayBuf = await res.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arrayBuf);
        audioEngine.storeAudioBuffer(s.bufferId, decoded);
      } catch {
        // ignore
      }
    }
  }
}
