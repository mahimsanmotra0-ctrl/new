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
