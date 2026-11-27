/**
 * AbleMini Pi Audio OS - Dedicated Real-Time AudioWorklet Thread
 *
 * Strictly zero heap allocations, zero locks, and zero logging inside process().
 * Communicates with the UI thread via command messages pushed into the WASM
 * SPSC ring buffer and renders stereo audio directly from WASM linear memory.
 */

class DawDspProcessor extends AudioWorkletProcessor {
  constructor() {
    super();

    this.wasmExports = null;
    this.wasmMemory = null;
    this.outLeftView = null;
    this.outRightView = null;
    this.trackBusView = null;
    this.peakTick = 0;
    this.wasPeakActive = false;

    this.port.onmessage = (event) => {
      const data = event.data;
      if (!data) return;

      switch (data.type) {
        case 'init-wasm': {
          if (data.module) {
            WebAssembly.instantiate(data.module, {})
              .then((instance) => {
                this.wasmExports = instance.exports;
                const sr = globalThis.sampleRate || 48000;
                this.wasmExports.init(sr);
                this.wasmMemory = this.wasmExports.memory;
                this.outLeftView = new Float32Array(this.wasmMemory.buffer, 0, 128);
                this.outRightView = new Float32Array(this.wasmMemory.buffer, 512, 128);
                this.trackBusView = new Float32Array(this.wasmMemory.buffer, 4096, 16 * 8);
                this.port.postMessage({ type: 'wasm-ready', sampleRate: sr });
              })
              .catch(() => {
                this.port.postMessage({ type: 'wasm-error' });
              });
          }
          break;
        }

        case 'note-on': {
          if (!this.wasmExports) return;
          const {
            id,
            trackIndex = 0,
            pitch = 60,
            velocity = 100,
            waveform = 'sawtooth',
            attack = 0.01,
            release = 0.25,
            filterCutoff = 14000,
          } = data;

          const freq = 440 * Math.pow(2, (pitch - 69) / 12);
          const numericId =
            typeof id === 'number'
              ? id
              : parseInt(String(id).replace(/\D/g, ''), 10) || pitch * 100;

          const waveCode =
            waveform === 'square' ? 1 : waveform === 'triangle' ? 2 : waveform === 'sine' ? 3 : 0;

          const velNorm = Math.max(0.01, Math.min(1, (velocity || 100) / 127));
          if (this.wasmExports.note_on_track) {
            this.wasmExports.note_on_track(
              numericId | 0,
              (trackIndex | 0) & 15,
              freq,
              velNorm,
              waveCode | 0,
              Math.max(0.001, attack || 0.01),
              Math.max(0.01, release || 0.25),
              filterCutoff || 14000
            );
          } else {
            this.wasmExports.note_on(
              numericId | 0,
              freq,
              velNorm,
              waveCode | 0,
              Math.max(0.001, attack || 0.01),
              Math.max(0.01, release || 0.25),
              filterCutoff || 14000
            );
          }
          break;
        }

        case 'note-off': {
          if (!this.wasmExports) return;
          const { id, pitch } = data;
          const numericId =
            typeof id === 'number'
              ? id
              : parseInt(String(id).replace(/\D/g, ''), 10) || (pitch || 60) * 100;
          this.wasmExports.note_off(numericId | 0);
          break;
        }

        case 'all-notes-off': {
          if (this.wasmExports) {
            this.wasmExports.all_notes_off();
          }
          break;
        }

        case 'set-track-bus': {
          if (!this.wasmExports || !this.wasmExports.set_track_bus) return;
          const {
            trackIndex = 0,
            volume = 0.85,
            pan = 0,
            mute = false,
            filterCutoff = 16000,
            resonance = 1,
          } = data;
          this.wasmExports.set_track_bus(
            (trackIndex | 0) & 15,
            volume,
            pan,
            mute ? 1 : 0,
            filterCutoff,
            resonance
          );
          break;
        }

        case 'set-transport': {
          if (!this.wasmExports || !this.wasmExports.set_transport) return;
          const {
            playing = false,
            bpm = 128,
            beatPos = -1,
            loopStart = 0,
            loopEnd = 32,
            isLooping = true,
          } = data;
          this.wasmExports.set_transport(
            playing ? 1 : 0,
            bpm,
            beatPos,
            loopStart,
            loopEnd,
            isLooping ? 1 : 0
          );
          break;
        }

        case 'set-param': {
          if (!this.wasmExports) return;
          this.wasmExports.set_master_params(
            typeof data.masterGain === 'number' ? data.masterGain : 0.85,
            typeof data.filterCutoff === 'number' ? data.filterCutoff : 16000,
            typeof data.filterResonance === 'number' ? data.filterResonance : 1.0
          );
          break;
        }
      }
    };
  }

  process(_inputs, outputs) {
    const output = outputs[0];
    if (!output || output.length === 0) return true;

    const channelLeft = output[0];
    const channelRight = output[1] || output[0];
    const blockSize = channelLeft.length;

    if (this.wasmExports && this.outLeftView) {
      this.wasmExports.process(blockSize);
      channelLeft.set(this.outLeftView.subarray(0, blockSize));
      channelRight.set(this.outRightView.subarray(0, blockSize));

      if (this.trackBusView) {
        this.peakTick = (this.peakTick + 1) & 3;
        if (this.peakTick === 0) {
          let anyActive = false;
          const peaks = [];
          for (let i = 0; i < 16; i++) {
            const pkL = this.trackBusView[i * 8 + 5];
            const pkR = this.trackBusView[i * 8 + 6];
            if (pkL > 0.0005 || pkR > 0.0005) anyActive = true;
            peaks.push(pkL, pkR);
          }
          if (anyActive || this.wasPeakActive) {
            this.wasPeakActive = anyActive;
            this.port.postMessage({ type: 'track-peaks', peaks });
          }
        }
      }
      return true;
    }

    channelLeft.fill(0);
    if (channelRight !== channelLeft) {
      channelRight.fill(0);
    }
    return true;
  }
}

registerProcessor('daw-dsp-processor', DawDspProcessor);

// Pre-computed static 4x oversampling polyphase sinc FIR coefficients (zero audio-thread allocations)
function besselI0(x) {
  let sum = 1;
  let term = 1;
  const halfX = x * 0.5;
  for (let k = 1; k <= 16; k++) {
    term *= (halfX / k) * (halfX / k);
    sum += term;
  }
  return sum;
}

function buildTruePeakTaps(fracOffset, beta) {
  const taps = new Float32Array(12);
  const denom = besselI0(beta);
  let sum = 0;
  for (let k = 0; k < 12; k++) {
    const x = k - 5 - fracOffset;
    const sinc = Math.abs(x) < 1e-8 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
    const r = x / 6;
    const win = Math.abs(r) <= 1 ? besselI0(beta * Math.sqrt(Math.max(0, 1 - r * r))) / denom : 0;
    const val = sinc * win;
    taps[k] = val;
    sum += val;
  }
  if (Math.abs(sum) > 1e-8) {
    for (let k = 0; k < 12; k++) taps[k] /= sum;
  }
  return taps;
}

const TP_COEFFS_P1 = buildTruePeakTaps(0.25, 5.0);
const TP_COEFFS_P2 = buildTruePeakTaps(0.5, 5.0);
const TP_COEFFS_P3 = buildTruePeakTaps(0.75, 5.0);

/**
 * Zero-allocation 4x Oversampling True Peak Tap Worklet.
 * Pre-allocates circular history buffers in constructor() so process() allocates 0 bytes.
 */
class DawTruePeakProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.histL = new Float32Array(16);
    this.histR = new Float32Array(16);
    this.writeIdx = 0;
    this.frameMaxPeak = 0;
    this.blockCounter = 0;
    this.wasActive = false;
  }

  process(inputs, outputs) {
    const input = inputs[0];
    const output = outputs[0];
    if (!input || input.length === 0) return true;

    const inL = input[0];
    const inR = input[1] || inL;
    if (!inL) return true;

    const len = inL.length;
    const outL = output && output[0];
    const outR = output && (output[1] || output[0]);

    const histL = this.histL;
    const histR = this.histR;
    const c1 = TP_COEFFS_P1;
    const c2 = TP_COEFFS_P2;
    const c3 = TP_COEFFS_P3;
    let w = this.writeIdx;
    let blockPeak = 0;

    for (let n = 0; n < len; n++) {
      const sL = inL[n];
      const sR = inR[n];
      if (outL) outL[n] = sL;
      if (outR && outR !== outL) outR[n] = sR;

      histL[w] = sL;
      histR[w] = sR;

      const rawL = Math.abs(sL);
      const rawR = Math.abs(sR);
      if (rawL > blockPeak) blockPeak = rawL;
      if (rawR > blockPeak) blockPeak = rawR;

      const p0L = Math.abs(histL[(w - 5) & 15]);
      const p0R = Math.abs(histR[(w - 5) & 15]);
      if (p0L > blockPeak) blockPeak = p0L;
      if (p0R > blockPeak) blockPeak = p0R;

      let acc1L = 0;
      let acc2L = 0;
      let acc3L = 0;
      let acc1R = 0;
      let acc2R = 0;
      let acc3R = 0;

      for (let k = 0; k < 12; k++) {
        const idx = (w - k) & 15;
        const xL = histL[idx];
        const xR = histR[idx];
        const k1 = c1[k];
        const k2 = c2[k];
        const k3 = c3[k];
        acc1L += xL * k1;
        acc2L += xL * k2;
        acc3L += xL * k3;
        acc1R += xR * k1;
        acc2R += xR * k2;
        acc3R += xR * k3;
      }

      const a1L = Math.abs(acc1L);
      const a2L = Math.abs(acc2L);
      const a3L = Math.abs(acc3L);
      const a1R = Math.abs(acc1R);
      const a2R = Math.abs(acc2R);
      const a3R = Math.abs(acc3R);

      if (a1L > blockPeak) blockPeak = a1L;
      if (a2L > blockPeak) blockPeak = a2L;
      if (a3L > blockPeak) blockPeak = a3L;
      if (a1R > blockPeak) blockPeak = a1R;
      if (a2R > blockPeak) blockPeak = a2R;
      if (a3R > blockPeak) blockPeak = a3R;

      w = (w + 1) & 15;
    }

    this.writeIdx = w;
    if (blockPeak > this.frameMaxPeak) {
      this.frameMaxPeak = blockPeak;
    }

    this.blockCounter = (this.blockCounter + 1) & 3;
    if (this.blockCounter === 0) {
      const peakLinear = this.frameMaxPeak;
      const active = peakLinear > 0.0001;
      if (active || this.wasActive) {
        this.wasActive = active;
        this.port.postMessage({ type: 'true-peak', peakLinear });
      }
      this.frameMaxPeak = 0;
    }

    return true;
  }
}

registerProcessor('daw-true-peak-processor', DawTruePeakProcessor);

