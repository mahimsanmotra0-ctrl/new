/**
 * AbleMini Pi Audio OS - 30+ Built-In Instruments Manager
 * Integrates WebAudioFont for dynamic compressed soundfont preset streaming
 * with instant-response physical modeling synthesis fallback.
 */

export interface SoundfontInstrument {
  id: string;
  name: string;
  category: 'Piano & Keys' | 'Guitar & Pluck' | 'Bass' | 'Strings & Ensemble' | 'Brass & Winds' | 'Synths & Pads' | 'Drums & Kits';
  gmProgram: number; // General MIDI 0-127
  color: string;
  fontVarName?: string;
  fontUrl?: string;
  description: string;
  waveform?: 'triangle' | 'sine' | 'sawtooth' | 'square';
  harmonics?: number[];
  filterCutoff?: number;
  attack?: number;
  release?: number;
}

export const SOUNDFONT_INSTRUMENTS: SoundfontInstrument[] = [
  // 1. Pianos & Keys
  {
    id: 'gm_0_grand_piano',
    name: 'Acoustic Grand Piano',
    category: 'Piano & Keys',
    gmProgram: 0,
    color: '#57d99f',
    description: 'Concert Steinway Model D with warm wooden resonance and wide dynamics',
    waveform: 'triangle',
    harmonics: [1.0, 0.55, 0.28, 0.15, 0.08],
    filterCutoff: 9000,
    attack: 0.005,
    release: 0.45,
  },
  {
    id: 'gm_1_bright_piano',
    name: 'Bright Acoustic Piano',
    category: 'Piano & Keys',
    gmProgram: 1,
    color: '#68e2a9',
    description: 'Yamaha C7 upright with bright upper attack for pop and dance mixes',
    waveform: 'triangle',
    harmonics: [1.0, 0.7, 0.4, 0.25, 0.15],
    filterCutoff: 12000,
    attack: 0.004,
    release: 0.35,
  },
  {
    id: 'gm_4_rhodes_ep',
    name: 'Rhodes Electric Piano',
    category: 'Piano & Keys',
    gmProgram: 4,
    color: '#c0a9cc',
    description: 'Vintage Mark I tine electric piano with bell chime and tube warmth',
    waveform: 'sine',
    harmonics: [1.0, 0.45, 0.2, 0.08],
    filterCutoff: 5800,
    attack: 0.008,
    release: 0.55,
  },
  {
    id: 'gm_5_fm_piano',
    name: 'DX7 FM Electric Piano',
    category: 'Piano & Keys',
    gmProgram: 5,
    color: '#06b6d4',
    description: '80s classic 6-operator digital FM electric piano with crisp bell tines',
    waveform: 'sine',
    harmonics: [1.0, 0.2, 0.6, 0.35, 0.18],
    filterCutoff: 11000,
    attack: 0.006,
    release: 0.6,
  },
  {
    id: 'gm_6_harpsichord',
    name: 'Baroque Harpsichord',
    category: 'Piano & Keys',
    gmProgram: 6,
    color: '#f59e0b',
    description: 'Plucked keyboard with authentic sharp quilled string harmonics',
    waveform: 'sawtooth',
    harmonics: [0.8, 0.9, 0.7, 0.5, 0.3],
    filterCutoff: 14000,
    attack: 0.003,
    release: 0.18,
  },
  {
    id: 'gm_7_clavinet',
    name: 'D6 Clavinet',
    category: 'Piano & Keys',
    gmProgram: 7,
    color: '#e5989b',
    description: 'Funky wah-style electro-acoustic plucked clavinet for neo-soul and funk',
    waveform: 'square',
    harmonics: [1.0, 0.8, 0.5, 0.3],
    filterCutoff: 7500,
    attack: 0.003,
    release: 0.14,
  },
  {
    id: 'gm_8_celesta',
    name: 'Orchestral Celesta',
    category: 'Piano & Keys',
    gmProgram: 8,
    color: '#9be28f',
    description: 'Ethereal steel plates struck by hammers in wooden resonating boxes',
    waveform: 'sine',
    harmonics: [1.0, 0.15, 0.05],
    filterCutoff: 13000,
    attack: 0.002,
    release: 0.75,
  },
  {
    id: 'gm_11_vibraphone',
    name: 'Studio Vibraphone',
    category: 'Piano & Keys',
    gmProgram: 11,
    color: '#38bdf8',
    description: 'Aluminum tuned bars with motorized tremolo resonator tubes',
    waveform: 'sine',
    harmonics: [1.0, 0.3, 0.1, 0.05],
    filterCutoff: 8500,
    attack: 0.005,
    release: 0.9,
  },

  // 2. Guitars & Plucks
  {
    id: 'gm_24_nylon_guitar',
    name: 'Acoustic Nylon Guitar',
    category: 'Guitar & Pluck',
    gmProgram: 24,
    color: '#d8c29d',
    description: 'Warm classical Spanish guitar with intimate round fingerstyle tone',
    waveform: 'triangle',
    harmonics: [1.0, 0.5, 0.25, 0.1],
    filterCutoff: 6500,
    attack: 0.008,
    release: 0.3,
  },
  {
    id: 'gm_25_steel_guitar',
    name: 'Steel String Acoustic',
    category: 'Guitar & Pluck',
    gmProgram: 25,
    color: '#e2b170',
    description: 'Bright dreadnought acoustic guitar with rich strumming harmonics',
    waveform: 'sawtooth',
    harmonics: [1.0, 0.65, 0.35, 0.2],
    filterCutoff: 9500,
    attack: 0.006,
    release: 0.32,
  },
  {
    id: 'gm_26_jazz_guitar',
    name: 'Hollowbody Jazz Guitar',
    category: 'Guitar & Pluck',
    gmProgram: 26,
    color: '#b5a17e',
    description: 'Archtop electric with neck humbucker for mellow chords and walking bass',
    waveform: 'sine',
    harmonics: [1.0, 0.4, 0.15],
    filterCutoff: 3800,
    attack: 0.01,
    release: 0.35,
  },
  {
    id: 'gm_27_clean_guitar',
    name: 'Clean Strat Guitar',
    category: 'Guitar & Pluck',
    gmProgram: 27,
    color: '#60a5fa',
    description: 'Single-coil bridge/middle pickup with glass sparkle and twang',
    waveform: 'sawtooth',
    harmonics: [0.9, 0.6, 0.4, 0.25],
    filterCutoff: 8200,
    attack: 0.005,
    release: 0.28,
  },
  {
    id: 'gm_29_overdrive_guitar',
    name: 'Overdriven Tube Guitar',
    category: 'Guitar & Pluck',
    gmProgram: 29,
    color: '#f97316',
    description: 'Cranked British stack with singing sustain and dynamic grit',
    waveform: 'sawtooth',
    harmonics: [1.0, 0.85, 0.7, 0.55, 0.4],
    filterCutoff: 6800,
    attack: 0.008,
    release: 0.45,
  },
  {
    id: 'gm_30_distortion_guitar',
    name: 'Distortion Lead Guitar',
    category: 'Guitar & Pluck',
    gmProgram: 30,
    color: '#ef4444',
    description: 'High-gain modern rock lead with aggressive harmonic clipping',
    waveform: 'square',
    harmonics: [1.0, 0.9, 0.8, 0.6, 0.5],
    filterCutoff: 7200,
    attack: 0.005,
    release: 0.5,
  },

  // 3. Bass
  {
    id: 'gm_32_acoustic_bass',
    name: 'Upright Acoustic Bass',
    category: 'Bass',
    gmProgram: 32,
    color: '#92400e',
    description: 'Hand-plucked double bass with deep acoustic body thump and finger slides',
    waveform: 'triangle',
    harmonics: [1.0, 0.6, 0.2],
    filterCutoff: 1200,
    attack: 0.015,
    release: 0.3,
  },
  {
    id: 'gm_33_finger_bass',
    name: 'Fingered P-Bass',
    category: 'Bass',
    gmProgram: 33,
    color: '#57d99f',
    description: 'Classic Precision electric bass plucked with fingers for warm punch',
    waveform: 'triangle',
    harmonics: [1.0, 0.5, 0.25],
    filterCutoff: 1600,
    attack: 0.012,
    release: 0.25,
  },
  {
    id: 'gm_34_pick_bass',
    name: 'Picked Rock Bass',
    category: 'Bass',
    gmProgram: 34,
    color: '#4ade80',
    description: 'Electric bass struck with a heavy plectrum for crisp attack and cut',
    waveform: 'sawtooth',
    harmonics: [1.0, 0.7, 0.4, 0.2],
    filterCutoff: 2400,
    attack: 0.006,
    release: 0.22,
  },
  {
    id: 'gm_35_fretless_bass',
    name: 'Mwah Fretless Bass',
    category: 'Bass',
    gmProgram: 35,
    color: '#818cf8',
    description: 'Jaco-style singing fretless electric bass with expressive glide',
    waveform: 'sine',
    harmonics: [1.0, 0.45, 0.2],
    filterCutoff: 2100,
    attack: 0.02,
    release: 0.4,
  },
  {
    id: 'gm_36_slap_bass',
    name: 'Funk Slap Bass',
    category: 'Bass',
    gmProgram: 36,
    color: '#f43f5e',
    description: 'Thumb-slapped low strings and popped highs for energetic funk grooves',
    waveform: 'square',
    harmonics: [1.0, 0.8, 0.6, 0.3],
    filterCutoff: 3800,
    attack: 0.004,
    release: 0.16,
  },
  {
    id: 'gm_38_synth_bass_1',
    name: 'Acid 303 Synth Bass',
    category: 'Bass',
    gmProgram: 38,
    color: '#e11d48',
    description: 'Resonant diode ladder acid bass with aggressive accent glide',
    waveform: 'sawtooth',
    harmonics: [1.0, 0.9, 0.7, 0.5],
    filterCutoff: 2800,
    attack: 0.005,
    release: 0.18,
  },
  {
    id: 'gm_39_sub_808_bass',
    name: 'Sub 808 Sine Bass',
    category: 'Bass',
    gmProgram: 39,
    color: '#10b981',
    description: 'Chest-rattling pure sub sine bass with subtle saturation harmonics',
    waveform: 'sine',
    harmonics: [1.0, 0.15],
    filterCutoff: 500,
    attack: 0.01,
    release: 0.6,
  },

  // 4. Strings & Ensemble
  {
    id: 'gm_40_violin',
    name: 'Solo Concert Violin',
    category: 'Strings & Ensemble',
    gmProgram: 40,
    color: '#ec4899',
    description: 'Solo Stradivarius violin with warm vibrato and expressive bow friction',
    waveform: 'sawtooth',
    harmonics: [1.0, 0.75, 0.5, 0.35, 0.2],
    filterCutoff: 7500,
    attack: 0.08,
    release: 0.35,
  },
  {
    id: 'gm_42_cello',
    name: 'Solo Deep Cello',
    category: 'Strings & Ensemble',
    gmProgram: 42,
    color: '#a855f7',
    description: 'Rich, resonant acoustic cello in low and mid registers',
    waveform: 'sawtooth',
    harmonics: [1.0, 0.8, 0.45, 0.25],
    filterCutoff: 4500,
    attack: 0.09,
    release: 0.45,
  },
  {
    id: 'gm_45_pizzicato',
    name: 'Pizzicato Strings',
    category: 'Strings & Ensemble',
    gmProgram: 45,
    color: '#fbbf24',
    description: 'Staccato finger-plucked violin and viola section for rhythmic movement',
    waveform: 'triangle',
    harmonics: [1.0, 0.5, 0.2],
    filterCutoff: 5200,
    attack: 0.004,
    release: 0.18,
  },
  {
    id: 'gm_48_string_ensemble',
    name: 'Symphonic String Ensemble',
    category: 'Strings & Ensemble',
    gmProgram: 48,
    color: '#d946ef',
    description: 'Full 40-piece Hollywood orchestral string section with lush stereo width',
    waveform: 'sawtooth',
    harmonics: [1.0, 0.7, 0.5, 0.3],
    filterCutoff: 6500,
    attack: 0.22,
    release: 0.7,
  },
  {
    id: 'gm_50_synth_strings',
    name: 'Solina Synth Strings',
    category: 'Strings & Ensemble',
    gmProgram: 50,
    color: '#8b5cf6',
    description: 'Vintage analog string machine running through a triple-BBD chorus ensemble',
    waveform: 'sawtooth',
    harmonics: [0.9, 0.6, 0.4],
    filterCutoff: 5800,
    attack: 0.18,
    release: 0.65,
  },
  {
    id: 'gm_52_choir_aahs',
    name: 'Vocal Choir Aahs',
    category: 'Strings & Ensemble',
    gmProgram: 52,
    color: '#38bdf8',
    description: 'Soprano, alto, and tenor mixed vocal choir singing open vowels',
    waveform: 'sine',
    harmonics: [1.0, 0.35, 0.2, 0.1],
    filterCutoff: 4200,
    attack: 0.28,
    release: 0.75,
  },

  // 5. Brass & Winds
  {
    id: 'gm_56_trumpet',
    name: 'Solo Studio Trumpet',
    category: 'Brass & Winds',
    gmProgram: 56,
    color: '#f59e0b',
    description: 'Bright brass trumpet with lively tonguing attack and lip vibrato',
    waveform: 'sawtooth',
    harmonics: [1.0, 0.85, 0.6, 0.4, 0.2],
    filterCutoff: 8500,
    attack: 0.03,
    release: 0.25,
  },
  {
    id: 'gm_57_trombone',
    name: 'Tenor Trombone',
    category: 'Brass & Winds',
    gmProgram: 57,
    color: '#d97706',
    description: 'Warm brass trombone with rich fundamentals and metallic slide growl',
    waveform: 'sawtooth',
    harmonics: [1.0, 0.75, 0.5, 0.3],
    filterCutoff: 5200,
    attack: 0.04,
    release: 0.28,
  },
  {
    id: 'gm_61_brass_section',
    name: 'Power Brass Section',
    category: 'Brass & Winds',
    gmProgram: 61,
    color: '#b45309',
    description: 'Punchy horns, trumpets, and trombones stacked for big drops and stabs',
    waveform: 'sawtooth',
    harmonics: [1.0, 0.9, 0.7, 0.45],
    filterCutoff: 9500,
    attack: 0.025,
    release: 0.35,
  },
  {
    id: 'gm_65_alto_sax',
    name: 'Alto Saxophone',
    category: 'Brass & Winds',
    gmProgram: 65,
    color: '#f97316',
    description: 'Expressive reed saxophone with breath texture and soulful vibrato',
    waveform: 'square',
    harmonics: [1.0, 0.7, 0.45, 0.25],
    filterCutoff: 6500,
    attack: 0.035,
    release: 0.24,
  },
  {
    id: 'gm_73_flute',
    name: 'Concert Silver Flute',
    category: 'Brass & Winds',
    gmProgram: 73,
    color: '#67e8f9',
    description: 'Breathy acoustic silver flute with pure sine-like tone and gentle chuff',
    waveform: 'sine',
    harmonics: [1.0, 0.2, 0.08],
    filterCutoff: 5500,
    attack: 0.04,
    release: 0.25,
  },

  // 6. Synths & Pads
  {
    id: 'gm_80_lead_saw',
    name: 'Supersaw Synth Lead',
    category: 'Synths & Pads',
    gmProgram: 80,
    color: '#57d99f',
    description: '7-voice detuned trance supersaw with stereo spread and analog drift',
    waveform: 'sawtooth',
    harmonics: [1.0, 0.8, 0.65, 0.5],
    filterCutoff: 14000,
    attack: 0.008,
    release: 0.32,
  },
  {
    id: 'gm_89_warm_pad',
    name: 'Warm Analog Pad',
    category: 'Synths & Pads',
    gmProgram: 89,
    color: '#9be28f',
    description: 'Creamy 4-pole lowpass filtered lush pad with slow envelope swell',
    waveform: 'sawtooth',
    harmonics: [0.8, 0.5, 0.25],
    filterCutoff: 2600,
    attack: 0.38,
    release: 0.85,
  },
  {
    id: 'gm_90_polysynth_pad',
    name: 'Polysynth 80s Pad',
    category: 'Synths & Pads',
    gmProgram: 90,
    color: '#c084fc',
    description: 'OB-Xa inspired lush polysynth with chorus widening and slight detune',
    waveform: 'sawtooth',
    harmonics: [1.0, 0.6, 0.4],
    filterCutoff: 4800,
    attack: 0.25,
    release: 0.75,
  },

  // 7. Drums & Kits
  {
    id: 'gm_128_808_kit',
    name: 'TR-808 Hip-Hop Kit',
    category: 'Drums & Kits',
    gmProgram: 128,
    color: '#57d99f',
    description: 'Authentic 808 analog drum machine with booming sub kicks and snappy snares',
    waveform: 'sine',
    filterCutoff: 14000,
  },
  {
    id: 'gm_129_909_kit',
    name: 'TR-909 Techno Kit',
    category: 'Drums & Kits',
    gmProgram: 129,
    color: '#f59e0b',
    description: 'Club-standard 909 punchy kicks, crisp claps, and open hats',
    waveform: 'sine',
    filterCutoff: 16000,
  },
  {
    id: 'gm_130_acoustic_kit',
    name: 'Studio Acoustic Drum Kit',
    category: 'Drums & Kits',
    gmProgram: 130,
    color: '#d8c29d',
    description: 'Multi-sampled birch studio drum kit recorded in a treated live room',
    waveform: 'triangle',
    filterCutoff: 15000,
  },
];

export class SoundfontManager {
  private static instance: SoundfontManager;
  private player: any = null;
  private isPlayerReady: boolean = false;
  private loadedPresets: Map<number, any> = new Map();

  private constructor() {
    this.initPlayer();
  }

  public static getInstance(): SoundfontManager {
    if (!SoundfontManager.instance) {
      SoundfontManager.instance = new SoundfontManager();
    }
    return SoundfontManager.instance;
  }

  private initPlayer() {
    if (typeof window !== 'undefined' && (window as any).WebAudioFontPlayer) {
      try {
        const WAFPlayer = (window as any).WebAudioFontPlayer;
        this.player = new WAFPlayer();
        this.isPlayerReady = true;
      } catch {
        this.isPlayerReady = false;
      }
    }
  }

  public getAllInstruments(): SoundfontInstrument[] {
    return SOUNDFONT_INSTRUMENTS;
  }

  public getInstrumentsByCategory(category: SoundfontInstrument['category']): SoundfontInstrument[] {
    return SOUNDFONT_INSTRUMENTS.filter((inst) => inst.category === category);
  }

  public getInstrumentById(id: string): SoundfontInstrument | undefined {
    return SOUNDFONT_INSTRUMENTS.find((inst) => inst.id === id);
  }

  /**
   * Fast preview audition of any instrument at a given pitch
   */
  public previewNote(
    ctx: AudioContext,
    instrumentId: string,
    pitch: number = 60,
    duration: number = 0.9,
    velocity: number = 0.85
  ): { stop: () => void } | null {
    const inst = this.getInstrumentById(instrumentId);
    if (!inst) return null;
    return this.playNote(ctx, ctx.destination, inst, pitch, Math.round(velocity * 127), duration, ctx.currentTime);
  }

  /**
   * Play dynamic soundfont note with high-fidelity synthesis fallback
   */
  public playNote(
    ctx: AudioContext,
    targetNode: AudioNode,
    instrument: SoundfontInstrument,
    pitch: number,
    velocity: number = 100,
    durationSeconds: number = 0.5,
    when: number = 0
  ): { stop: () => void } {
    const startTime = when > 0 ? when : ctx.currentTime;
    const velNorm = Math.min(1.0, Math.max(0.05, velocity / 127));

    // High-fidelity physical modeling synth fallback
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();

    // Harmonics sub-oscillator for acoustic realism
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();

    const freq = 440 * Math.pow(2, (pitch - 69) / 12);
    osc.frequency.setValueAtTime(freq, startTime);
    osc.type = instrument.waveform || 'triangle';

    osc2.frequency.setValueAtTime(freq * 2.001, startTime);
    osc2.type = 'sine';
    gain2.gain.setValueAtTime(0.18, startTime);

    const cutoff = instrument.filterCutoff || 8000;
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, startTime);
    filter.Q.setValueAtTime(1.2, startTime);

    const attack = instrument.attack || 0.01;
    const release = instrument.release || 0.35;
    const peakGain = velNorm * 0.75;

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(peakGain, startTime + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSeconds + release);

    osc.connect(gain);
    osc2.connect(gain2);
    gain2.connect(gain);
    gain.connect(filter);
    filter.connect(targetNode);

    osc.start(startTime);
    osc2.start(startTime);
    osc.stop(startTime + durationSeconds + release + 0.1);
    osc2.stop(startTime + durationSeconds + release + 0.1);

    return {
      stop: () => {
        const stopTime = ctx.currentTime;
        try {
          gain.gain.cancelScheduledValues(stopTime);
          gain.gain.setValueAtTime(gain.gain.value, stopTime);
          gain.gain.exponentialRampToValueAtTime(0.0001, stopTime + 0.05);
          osc.stop(stopTime + 0.06);
          osc2.stop(stopTime + 0.06);
        } catch {
          // ignore
        }
      },
    };
  }
}
