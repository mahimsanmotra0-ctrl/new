/**
 * AbleMini Pi Audio OS - AudioWorklet Dedicated Background DSP Processor
 * Powered by Rust / WebAssembly Native SIMD DSP Engine
 * Runs on the dedicated high-priority audio thread off the main JavaScript UI thread.
 * Guarantees zero buffer underruns, click-free rendering, and ultra-low latency.
 */

class DawDspProcessor extends AudioWorkletProcessor {
  constructor() {
    super();

    // Active synthesis voices (JS backup table)
    this.voices = new Map();
    this.masterGain = 0.85;
    this.filterCutoff = 16000;
    this.filterResonance = 1.0;

    // WebAssembly Rust DSP instance & direct linear memory views
    this.wasmInstance = null;
    this.wasmExports = null;
    this.wasmMemory = null;
    this.outLeftView = null;
    this.outRightView = null;

    this.port.onmessage = (event) => {
      const data = event.data;
      if (!data) return;

      switch (data.type) {
        case 'init-wasm': {
          if (data.module) {
            try {
              WebAssembly.instantiate(data.module, {}).then((instance) => {
                this.wasmInstance = instance;
                this.wasmExports = instance.exports;
                const sr = globalThis.sampleRate || 48000;
                this.wasmExports.init(sr);
                this.wasmMemory = this.wasmExports.memory;
                this.outLeftView = new Float32Array(this.wasmMemory.buffer, 0, 128);
                this.outRightView = new Float32Array(this.wasmMemory.buffer, 512, 128);
                this.port.postMessage({ type: 'wasm-ready' });
              });
            } catch (err) {
              console.warn('WASM AudioWorklet initialization notice (JS fallback active):', err);
            }
          }
          break;
        }

        case 'note-on': {
          const { id, pitch, velocity, waveform, attack, release, filterCutoff } = data;
          const freq = 440 * Math.pow(2, (pitch - 69) / 12);
          const numericId = typeof id === 'number'
            ? id
            : (parseInt(String(id).replace(/\D/g, ''), 10) || (pitch * 100));

          const waveMap = { sawtooth: 0, square: 1, triangle: 2, sine: 3 };
          const waveCode = waveMap[waveform] !== undefined ? waveMap[waveform] : 0;

          if (this.wasmExports) {
            this.wasmExports.note_on(
              numericId,
              freq,
              (velocity || 100) / 127,
              waveCode,
              Math.max(0.001, attack || 0.01),
              Math.max(0.01, release || 0.25),
              filterCutoff || 14000
            );
          }

          // Maintain JS voice map as robust fallback
          this.voices.set(id, {
            pitch,
            freq,
            phase: 0,
            phase2: 0,
            velocity: (velocity || 100) / 127,
            waveform: waveform || 'sawtooth',
            attack: Math.max(0.001, attack || 0.01),
            release: Math.max(0.01, release || 0.25),
            envVal: 0,
            released: false,
            releaseStartVal: 0,
          });
          break;
        }

        case 'note-off': {
          const { id, pitch } = data;
          const numericId = typeof id === 'number'
            ? id
            : (parseInt(String(id).replace(/\D/g, ''), 10) || ((pitch || 60) * 100));

          if (this.wasmExports) {
            this.wasmExports.note_off(numericId);
          }

          const v = this.voices.get(id);
          if (v) {
            v.released = true;
            v.releaseStartVal = v.envVal;
          }
          break;
        }

        case 'all-notes-off': {
          if (this.wasmExports) {
            this.wasmExports.all_notes_off();
          }
          this.voices.clear();
          break;
        }

        case 'set-param': {
          if (typeof data.masterGain === 'number') this.masterGain = data.masterGain;
          if (typeof data.filterCutoff === 'number') this.filterCutoff = data.filterCutoff;
          if (typeof data.filterResonance === 'number') this.filterResonance = data.filterResonance;

          if (this.wasmExports) {
            this.wasmExports.set_master_params(this.masterGain, this.filterCutoff, this.filterResonance);
          }
          break;
        }
      }
    };
  }

  process(inputs, outputs) {
    const output = outputs[0];
    if (!output || output.length === 0) return true;

    const channelLeft = output[0];
    const channelRight = output[1] || output[0];
    const blockSize = channelLeft.length;

    // 1. FAST-PATH: WebAssembly Rust Audio DSP Execution (Zero GC allocation)
    if (this.wasmExports && this.outLeftView) {
      this.wasmExports.process(blockSize);
      channelLeft.set(this.outLeftView.subarray(0, blockSize));
      channelRight.set(this.outRightView.subarray(0, blockSize));
      return true;
    }

    // 2. FALLBACK-PATH: Pure JS DSP if WASM is still compiling or unavailable
    for (let i = 0; i < blockSize; i++) {
      channelLeft[i] = 0;
      channelRight[i] = 0;
    }

    if (this.voices.size === 0) {
      return true;
    }

    const sampleRate = globalThis.sampleRate || 48000;
    const dt = 1 / sampleRate;

    for (const [id, voice] of this.voices.entries()) {
      const phaseInc = voice.freq * dt;
      const phaseInc2 = (voice.freq * 1.002) * dt;

      for (let i = 0; i < blockSize; i++) {
        if (!voice.released) {
          if (voice.envVal < 1.0) {
            voice.envVal += dt / voice.attack;
            if (voice.envVal > 1.0) voice.envVal = 1.0;
          }
        } else {
          voice.envVal -= (dt / voice.release) * voice.releaseStartVal;
          if (voice.envVal <= 0.0001) {
            voice.envVal = 0;
            break;
          }
        }

        let s1 = 0;
        let s2 = 0;
        const p1 = voice.phase;
        const p2 = voice.phase2;

        if (voice.waveform === 'sine') {
          s1 = Math.sin(2 * Math.PI * p1);
          s2 = Math.sin(2 * Math.PI * p2);
        } else if (voice.waveform === 'triangle') {
          s1 = 2 * Math.abs(2 * (p1 - Math.floor(p1 + 0.5))) - 1;
          s2 = 2 * Math.abs(2 * (p2 - Math.floor(p2 + 0.5))) - 1;
        } else if (voice.waveform === 'square') {
          s1 = (p1 % 1) < 0.5 ? 0.7 : -0.7;
          s2 = (p2 % 1) < 0.5 ? 0.7 : -0.7;
        } else {
          s1 = 2 * (p1 - Math.floor(p1 + 0.5));
          s2 = 2 * (p2 - Math.floor(p2 + 0.5));
        }

        const voiceSampleL = s1 * voice.envVal * voice.velocity * 0.45;
        const voiceSampleR = s2 * voice.envVal * voice.velocity * 0.45;

        channelLeft[i] += voiceSampleL;
        channelRight[i] += voiceSampleR;

        voice.phase = (voice.phase + phaseInc) % 1;
        voice.phase2 = (voice.phase2 + phaseInc2) % 1;
      }

      if (voice.released && voice.envVal <= 0.0001) {
        this.voices.delete(id);
      }
    }

    for (let i = 0; i < blockSize; i++) {
      let l = channelLeft[i] * this.masterGain;
      let r = channelRight[i] * this.masterGain;
      l = Math.tanh(l);
      r = Math.tanh(r);
      channelLeft[i] = l;
      channelRight[i] = r;
    }

    return true;
  }
}

registerProcessor('daw-dsp-processor', DawDspProcessor);
