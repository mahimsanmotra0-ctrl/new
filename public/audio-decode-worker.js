/**
 * Background Web Worker for Non-Blocking Audio Resampling & Waveform Peak Extraction
 * Keeps heavy sample-rate conversion and waveform analysis completely off the main UI & audio threads.
 */

self.onmessage = (event) => {
  const { id, type, channelData, sourceSampleRate, targetSampleRate, numPoints } = event.data || {};
  if (!channelData) return;

  if (type === 'extract-peaks') {
    const src = new Float32Array(channelData);
    const pts = Math.max(16, numPoints || 128);
    const step = Math.max(1, Math.ceil(src.length / pts));
    const peaks = new Array(pts);

    for (let i = 0; i < pts; i++) {
      const start = i * step;
      let maxVal = 0;
      const limit = Math.min(src.length, start + step);
      for (let j = start; j < limit; j++) {
        const v = Math.abs(src[j]);
        if (v > maxVal) maxVal = v;
      }
      peaks[i] = Math.round(maxVal * 100) / 100;
    }

    self.postMessage({ id, type: 'peaks-ready', peaks });
    return;
  }

  if (type === 'resample-channel') {
    const src = new Float32Array(channelData);
    const srcRate = sourceSampleRate || 44100;
    const dstRate = targetSampleRate || 48000;
    if (srcRate === dstRate || src.length < 2) {
      self.postMessage({ id, type: 'resampled-ready', buffer: src.buffer }, [src.buffer]);
      return;
    }

    const ratio = srcRate / dstRate;
    const outLen = Math.max(1, Math.round(src.length / ratio));
    const out = new Float32Array(outLen);

    // 4-point Hermite cubic interpolation for clean artifact-free sample-rate conversion
    for (let i = 0; i < outLen; i++) {
      const pos = i * ratio;
      const idx = Math.floor(pos);
      const frac = pos - idx;
      const xm1 = src[Math.max(0, idx - 1)];
      const x0 = src[Math.min(src.length - 1, idx)];
      const x1 = src[Math.min(src.length - 1, idx + 1)];
      const x2 = src[Math.min(src.length - 1, idx + 2)];
      const c = (x1 - xm1) * 0.5;
      const v = x0 - x1;
      const w = c + v;
      const a = w + v + (x2 - x0) * 0.5;
      const bNeg = w + a;
      out[i] = ((a * frac - bNeg) * frac + c) * frac + x0;
    }

    self.postMessage({ id, type: 'resampled-ready', buffer: out.buffer }, [out.buffer]);
  }
};
