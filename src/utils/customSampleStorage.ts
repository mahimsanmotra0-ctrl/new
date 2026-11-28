/**
 * AbleMini Pi Audio OS - Unlimited-Length Persistent User Custom Sample Library
 * Stores raw audio binaries (ArrayBuffer) + decoded PCM in IndexedDB without any 5MB cap,
 * while keeping lightweight metadata & adaptive-density waveform peaks in localStorage.
 */

import { AudioEngine } from '../audio/AudioEngine';
import { loadPcmBufferFromCache, savePcmBufferToCache } from './audioBufferCache';
import {
  extractSamplePeaksFromChannel,
  formatSampleByteSize,
} from './customSampleMath';

export interface UserCustomSample {
  id: string;
  name: string;
  category: string;
  durationSeconds: number;
  peaks: number[];
  bufferId: string;
  dataUrl?: string; // Legacy fallback only; new unlimited files persist directly in IndexedDB
  mimeType?: string;
  createdAt: number;
  fileSizeFormatted: string;
}

const STORAGE_KEY = 'ablemini_permanent_user_samples_v1';
const SAMPLE_IDB_NAME = 'ablemini_custom_samples_idb_v1';
const SAMPLE_IDB_STORE = 'sample_blobs';

function openSampleBlobDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(SAMPLE_IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(SAMPLE_IDB_STORE)) {
          db.createObjectStore(SAMPLE_IDB_STORE, { keyPath: 'bufferId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function saveSampleBlobToIdb(
  bufferId: string,
  mimeType: string,
  data: ArrayBuffer
): Promise<void> {
  const db = await openSampleBlobDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(SAMPLE_IDB_STORE, 'readwrite');
      tx.objectStore(SAMPLE_IDB_STORE).put({ bufferId, mimeType, data });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore IndexedDB quota errors
  }
}

async function loadSampleBlobFromIdb(
  bufferId: string
): Promise<{ mimeType: string; data: ArrayBuffer } | null> {
  const db = await openSampleBlobDb();
  if (!db) return null;
  try {
    return await new Promise<{ mimeType: string; data: ArrayBuffer } | null>((resolve) => {
      const tx = db.transaction(SAMPLE_IDB_STORE, 'readonly');
      const req = tx.objectStore(SAMPLE_IDB_STORE).get(bufferId);
      req.onsuccess = () => {
        const res = req.result as { bufferId: string; mimeType?: string; data?: ArrayBuffer } | undefined;
        if (!res || !res.data) {
          resolve(null);
          return;
        }
        resolve({ mimeType: res.mimeType || 'audio/wav', data: res.data });
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function deleteSampleBlobFromIdb(bufferId: string): Promise<void> {
  const db = await openSampleBlobDb();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(SAMPLE_IDB_STORE, 'readwrite');
      tx.objectStore(SAMPLE_IDB_STORE).delete(bufferId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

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
 * Ensures any user sample (of any length/size) is hydrated into AudioEngine on demand
 * from memory, IndexedDB PCM cache, IndexedDB raw binary blob, or legacy dataUrl.
 */
export async function ensureUserCustomSampleBuffer(
  smp: Pick<UserCustomSample, 'bufferId' | 'dataUrl'>
): Promise<AudioBuffer | null> {
  const audioEngine = AudioEngine.getInstance();
  const existing = audioEngine.getAudioBuffer(smp.bufferId);
  if (existing) return existing;

  await audioEngine.initContext();
  const ctx = audioEngine.getContext();
  if (!ctx) return null;

  // 1. Try instant decoded PCM cache
  const pcm = await loadPcmBufferFromCache(smp.bufferId);
  if (pcm && pcm.channels.length > 0) {
    const frameCount = pcm.channels[0].length;
    const restoredBuf = ctx.createBuffer(pcm.channels.length, frameCount, pcm.sampleRate);
    for (let ch = 0; ch < pcm.channels.length; ch++) {
      restoredBuf.copyToChannel(new Float32Array(pcm.channels[ch]), ch);
    }
    audioEngine.storeAudioBuffer(smp.bufferId, restoredBuf);
    return restoredBuf;
  }

  // 2. Try unlimited-size IndexedDB raw file blob
  const blobEntry = await loadSampleBlobFromIdb(smp.bufferId);
  if (blobEntry) {
    try {
      const decoded = await ctx.decodeAudioData(blobEntry.data.slice(0));
      audioEngine.storeAudioBuffer(smp.bufferId, decoded);
      return decoded;
    } catch {
      // fall through
    }
  }

  // 3. Legacy dataUrl fallback
  if (smp.dataUrl) {
    try {
      const res = await fetch(smp.dataUrl);
      const arrayBuf = await res.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arrayBuf);
      audioEngine.storeAudioBuffer(smp.bufferId, decoded);
      return decoded;
    } catch {
      return null;
    }
  }

  return null;
}

/**
 * Saves an unlimited-length user sample permanently across sessions using IndexedDB + metadata index.
 */
export async function saveUserCustomSample(
  file: File,
  category: string = 'My Samples'
): Promise<UserCustomSample> {
  const audioEngine = AudioEngine.getInstance();
  await audioEngine.initContext();
  const ctx = audioEngine.getContext();
  if (!ctx) throw new Error('AudioContext not ready');

  const rawBuffer = await file.arrayBuffer();
  const decodeCopy = rawBuffer.slice(0);
  const audioBuffer = await ctx.decodeAudioData(decodeCopy);

  const peaks = extractSamplePeaksFromChannel(audioBuffer.getChannelData(0), audioBuffer.duration);

  const sampleId = `user_smp_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
  const bufferId = `buf_${sampleId}`;
  audioEngine.storeAudioBuffer(bufferId, audioBuffer);

  // Persist raw file bytes (no size limit) and decoded PCM in IndexedDB
  await saveSampleBlobToIdb(bufferId, file.type || 'audio/wav', rawBuffer);
  const channels: Float32Array[] = [];
  for (let ch = 0; ch < audioBuffer.numberOfChannels; ch++) {
    channels.push(new Float32Array(audioBuffer.getChannelData(ch)));
  }
  await savePcmBufferToCache({
    bufferId,
    sampleRate: audioBuffer.sampleRate,
    duration: audioBuffer.duration,
    channels,
  });

  const newSample: UserCustomSample = {
    id: sampleId,
    name: file.name.replace(/\.[^/.]+$/, ''),
    category,
    durationSeconds: Math.round(audioBuffer.duration * 100) / 100,
    peaks,
    bufferId,
    mimeType: file.type || 'audio/wav',
    createdAt: Date.now(),
    fileSizeFormatted: formatSampleByteSize(file.size),
  };

  const current = getUserCustomSamples();
  const updated = [newSample, ...current.filter((s) => s.id !== newSample.id)];

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Strip any legacy dataUrl payloads if quota gets tight
    const compact = updated.map((s) => ({ ...s, dataUrl: undefined }));
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
    } catch {
      // ignore
    }
  }

  return newSample;
}

/**
 * Deletes a user sample permanently (both localStorage index and IndexedDB binary blob)
 */
export function deleteUserCustomSample(id: string): void {
  try {
    const current = getUserCustomSamples();
    const target = current.find((s) => s.id === id);
    const updated = current.filter((s) => s.id !== id);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    if (target?.bufferId) {
      void deleteSampleBlobFromIdb(target.bufferId);
    }
  } catch {
    // ignore
  }
}

/**
 * Loads all stored user samples (including unlimited-length files from IndexedDB) into AudioEngine on boot
 */
export async function restoreUserCustomSamplesToAudioEngine(): Promise<void> {
  const audioEngine = AudioEngine.getInstance();
  const ctx = audioEngine.getContext();
  if (!ctx) return;

  const samples = getUserCustomSamples();
  for (const s of samples) {
    if (!audioEngine.hasAudioBuffer(s.bufferId)) {
      await ensureUserCustomSampleBuffer(s);
    }
  }
}
