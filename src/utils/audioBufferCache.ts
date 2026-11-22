/**
 * Lightweight IndexedDB cache for decoded & rendered PCM audio buffers so
 * Simpler, Drum Rack, and Audio clips always retain full sample-accurate waveform detail
 * across auto-save restores and page reloads without ever degrading to boxy coarse peaks.
 */

const DB_NAME = 'ablemini_pcm_cache_v1';
const STORE_NAME = 'buffers';

export interface CachedPcmEntry {
  bufferId: string;
  sampleRate: number;
  duration: number;
  channels: Float32Array[];
}

function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'bufferId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function savePcmBufferToCache(entry: CachedPcmEntry): Promise<void> {
  if (!entry.bufferId || entry.bufferId === 'default_sampler' || entry.bufferId === 'default_drums') {
    return;
  }
  const db = await openCacheDb();
  if (!db) return;
  try {
    const packed = {
      bufferId: entry.bufferId,
      sampleRate: entry.sampleRate,
      duration: entry.duration,
      channels: entry.channels.map((ch) => new Float32Array(ch).buffer),
    };
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(packed);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore quota / IndexedDB serialization issues
  }
}

export async function loadPcmBufferFromCache(bufferId: string): Promise<CachedPcmEntry | null> {
  if (!bufferId) return null;
  const db = await openCacheDb();
  if (!db) return null;
  try {
    return await new Promise<CachedPcmEntry | null>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(bufferId);
      req.onsuccess = () => {
        const res = req.result as
          | { bufferId: string; sampleRate: number; duration: number; channels: ArrayBuffer[] }
          | undefined;
        if (!res || !Array.isArray(res.channels) || res.channels.length === 0) {
          resolve(null);
          return;
        }
        resolve({
          bufferId: res.bufferId,
          sampleRate: res.sampleRate,
          duration: res.duration,
          channels: res.channels.map((ab) => new Float32Array(ab)),
        });
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}
