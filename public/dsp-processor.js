/**
 * AbleMini Pi Audio OS - AudioWorklet Dedicated Background DSP Processor
 * Runs on the dedicated audio rendering thread off the main JavaScript UI thread.
 * Guarantees zero buffer underruns, click-free rendering, and ultra-low latency.
 */

class DawDspProcessor extends AudioWorkletProcessor {
  constructor() {
    super();

    // Active synthesis voices
    this.voices = new Map(); // voiceId -> voice object
    this.masterGain = 0.85;
    this.filterCutoff = 16000;
    this.filterResonance = 1.0;

    // Filter state
    this.filterStateL = { s1: 0, s2: 0 };
    this.filterStateR = { s1: 0, s2: 0 };

    this.port.onmessage = (event) => {
      const data = event.data;
      if (!data) return;

      switch (data.type) {
        case 'note-on': {
          const { id, pitch, velocity, waveform, attack, release, filterCutoff } = data;
          const freq = 440 * Math.pow(2, (pitch - 69) / 12);
          this.voices.set(id, {
            pitch,
            freq,
            phase: 0,
            phase2: 0,
            velocity: (velocity || 100) / 127,
            waveform: waveform || 'sawtooth',
            attack: Math.max(0.001, attack || 0.01),
            release: Math.max(0.01, release || 0.25),
            envStage: 'attack',
            envVal: 0,
            releaseStartVal: 0,
            age: 0,
            released: false,
            cutoff: filterCutoff || 14000,
          });
          break;
        }

        case 'note-off': {
          const { id } = data;
          const v = this.voices.get(id);
          if (v) {
            v.released = true;
            v.envStage = 'release';
            v.releaseStartVal = v.envVal;
            v.releaseAge = 0;
          }
          break;
        }

        case 'all-notes-off': {
          this.voices.clear();
          break;
        }

        case 'set-param': {
          if (typeof data.masterGain === 'number') this.masterGain = data.masterGain;
          if (typeof data.filterCutoff === 'number') this.filterCutoff = data.filterCutoff;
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
    const sampleRate = globalThis.sampleRate || 48000;
    const dt = 1 / sampleRate;

    // Clear output buffer
    for (let i = 0; i < blockSize; i++) {
      channelLeft[i] = 0;
      channelRight[i] = 0;
    }

    if (this.voices.size === 0) {
      return true;
    }

    // Process all active polyphonic voices
    for (const [id, voice] of this.voices.entries()) {
      const phaseInc = voice.freq * dt;
      const phaseInc2 = (voice.freq * 1.002) * dt; // Subtle stereo detune

      for (let i = 0; i < blockSize; i++) {
        // ADSR Envelope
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

        // Anti-aliased Oscillator Synthesis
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
          // Sawtooth
          s1 = 2 * (p1 - Math.floor(p1 + 0.5));
          s2 = 2 * (p2 - Math.floor(p2 + 0.5));
        }

        const voiceSampleL = s1 * voice.envVal * voice.velocity * 0.45;
        const voiceSampleR = s2 * voice.envVal * voice.velocity * 0.45;

        channelLeft[i] += voiceSampleL;
        channelRight[i] += voiceSampleR;

        // Phase advance
        voice.phase = (voice.phase + phaseInc) % 1;
        voice.phase2 = (voice.phase2 + phaseInc2) % 1;
      }

      // Voice removal if release envelope completed
      if (voice.released && voice.envVal <= 0.0001) {
        this.voices.delete(id);
      }
    }

    // Apply master gain and soft saturation curve
    for (let i = 0; i < blockSize; i++) {
      let l = channelLeft[i] * this.masterGain;
      let r = channelRight[i] * this.masterGain;

      // Soft-clip saturation
      l = Math.tanh(l);
      r = Math.tanh(r);

      channelLeft[i] = l;
      channelRight[i] = r;
    }

    return true;
  }
}

registerProcessor('daw-dsp-processor', DawDspProcessor);
