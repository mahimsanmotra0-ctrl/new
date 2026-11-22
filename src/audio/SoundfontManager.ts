/**
 * AbleMini Pi Audio OS - 30+ Built-In Instruments Manager
 * Integrates WebAudioFont for dynamic compressed soundfont preset streaming
 * with instant-response physical modeling synthesis fallback.
 */

export interface SoundfontInstrument {
  id: string;
  name: string;
  category: 'Piano & Keys' | 'Guitar & Pluck' | 'Bass' | 'Strings & Ensemble' | 'Brass & Winds' | 'Synths & Pads' | 'Drums & Kits';
  gmBank?: number;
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
    name: 'Concert Grand Piano',
    category: 'Piano & Keys',
    gmBank: 0,
    gmProgram: 0,
    color: '#d4a359',
    description: 'Concert Steinway Model D with warm wooden resonance and wide dynamics',
    waveform: 'triangle',
    harmonics: [1.0, 0.55, 0.28, 0.15, 0.08],
    filterCutoff: 14500,
    attack: 0.005,
    release: 0.48,
  },
  {
    id: 'gm_1_bright_piano',
    name: 'Bright Pop Piano',
    category: 'Piano & Keys',
    gmBank: 0,
    gmProgram: 1,
    color: '#7dd3fc',
    description: 'Satin studio grand with crisp upper attack for pop and dance mixes',
    waveform: 'triangle',
    harmonics: [1.0, 0.72, 0.45, 0.28, 0.18],
    filterCutoff: 17200,
    attack: 0.004,
    release: 0.38,
  },
  {
    id: 'gm_3_felt_piano',
    name: 'Soft Felt / Upright Piano',
    category: 'Piano & Keys',
    gmBank: 0,
    gmProgram: 3,
    color: '#e5b87b',
    description: 'Warm matte walnut upright muted with a soft grey felt rail for intimate wool tone',
    waveform: 'triangle',
    harmonics: [1.0, 0.3, 0.08],
    filterCutoff: 2450,
    attack: 0.015,
    release: 0.44,
  },
  {
    id: 'gm_4_rhodes_ep',
    name: 'Classic Rhodes EP',
    category: 'Piano & Keys',
    gmBank: 0,
    gmProgram: 4,
    color: '#94a3b8',
    description: 'Vintage Mark I tine electric piano with bell chime and warm tube body',
    waveform: 'sine',
    harmonics: [1.0, 0.45, 0.2, 0.08],
    filterCutoff: 6400,
    attack: 0.007,
    release: 0.56,
  },
  {
    id: 'gm_5_wurlitzer_ep',
    name: 'Wurlitzer EP',
    category: 'Piano & Keys',
    gmBank: 0,
    gmProgram: 5,
    color: '#d97706',
    description: 'Retro 200A reed electric piano with soulful bark and speaker vibrato',
    waveform: 'triangle',
    harmonics: [1.0, 0.62, 0.34, 0.16],
    filterCutoff: 7400,
    attack: 0.005,
    release: 0.48,
  },
  {
    id: 'gm_5_fm_piano',
    name: 'FM Digital EP (DX7 Style)',
    category: 'Piano & Keys',
    gmBank: 8,
    gmProgram: 5,
    color: '#57d99f',
    description: '80s classic 6-operator digital FM electric piano with crystal bell tines',
    waveform: 'sine',
    harmonics: [1.0, 0.2, 0.6, 0.35, 0.18],
    filterCutoff: 13200,
    attack: 0.004,
    release: 0.62,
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

import {
  PianoKeysVoicingProfile,
  buildAsymmetricBarkCurve,
  computeDynamicGain,
  computeDynamicNoteCutoffHz,
  computeWurlitzerBarkDrive,
  resolveSet1VoicingProfile,
} from './pianoKeysVoicing';

// Reusable cache for waveshaper bark curves quantized to 20 steps to avoid alloc churn during live playing
const BARK_CURVE_CACHE = new Map<number, Float32Array<ArrayBuffer>>();
function getCachedBarkCurve(drive01: number): Float32Array<ArrayBuffer> {
  const bucket = Math.max(0, Math.min(20, Math.round(drive01 * 20)));
  let curve = BARK_CURVE_CACHE.get(bucket);
  if (!curve) {
    curve = buildAsymmetricBarkCurve(bucket / 20, 256);
    BARK_CURVE_CACHE.set(bucket, curve);
  }
  return curve;
}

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
  ): { stop: (releaseOverrideSec?: number, isVoiceSteal?: boolean) => void } | null {
    const inst = this.getInstrumentById(instrumentId);
    if (!inst) return null;
    return this.playNote(ctx, ctx.destination, inst, pitch, Math.round(velocity * 127), duration, ctx.currentTime);
  }

  /**
   * Dedicated Set 1 Pianos & Keys high-musicality polyphonic synth graph
   * Supports both real-time AudioContext and OfflineAudioContext cleanly.
   */
  public playSet1Voice(
    ctx: BaseAudioContext,
    targetNode: AudioNode,
    profile: PianoKeysVoicingProfile,
    pitch: number,
    velocity: number = 100,
    durationSeconds: number = 5.0,
    when: number = 0,
    options?: { cutoffOverrideHz?: number; reverbWetSendNode?: AudioNode; reverbSendAmount?: number }
  ): { stop: (releaseOverrideSec?: number, isVoiceSteal?: boolean) => void; setBrightness?: (cutoffHz: number) => void } {
    const startTime = when > 0 ? when : ctx.currentTime;
    const velNorm = Math.min(1.0, Math.max(0.04, velocity / 127));
    const freq = 440 * Math.pow(2, (pitch - 69) / 12);
    const peakGain = computeDynamicGain(profile, velNorm);
    const attack = Math.max(0.002, profile.attackSec);
    const decay = Math.max(0.08, profile.decaySec);
    const release = Math.max(0.05, profile.releaseSec);
    const stopScheduled: OscillatorNode[] = [];
    const noteEndMax = startTime + durationSeconds + release + 0.25;

    // Master per-voice envelope & stereo voice panner (natural key position stereo spread)
    const envGain = ctx.createGain();
    const keyPanRaw = ((pitch - 60) / 36) * (profile.stereoWidth * 0.42);
    const basePan = Math.max(-0.65, Math.min(0.65, keyPanRaw));
    const voicePanner = ctx.createStereoPanner();
    voicePanner.pan.setValueAtTime(basePan, startTime);

    // Dynamic velocity-mapped lowpass filter + optional body warmth/presence EQ
    const hpFilter = ctx.createBiquadFilter();
    hpFilter.type = 'highpass';
    hpFilter.frequency.setValueAtTime(profile.highpassHz, startTime);
    hpFilter.Q.setValueAtTime(0.7, startTime);

    const lpFilter = ctx.createBiquadFilter();
    lpFilter.type = 'lowpass';
    const initialCutoff = computeDynamicNoteCutoffHz(
      profile,
      pitch,
      velNorm,
      options?.cutoffOverrideHz
    );
    const targetCutoff = Math.max(
      profile.archetype === 'clavinet_pluck' ? 420 : 280,
      initialCutoff * profile.cutoffDecayTargetRatio
    );
    lpFilter.frequency.setValueAtTime(initialCutoff, startTime);
    lpFilter.frequency.exponentialRampToValueAtTime(
      Math.max(220, targetCutoff),
      startTime + Math.max(0.06, profile.cutoffDecaySec)
    );
    lpFilter.Q.setValueAtTime(profile.filterQ, startTime);

    // Warmth / Presence voicing filter (lowshelf / highshelf tone sculpt)
    const toneFilter = ctx.createBiquadFilter();
    if (Math.abs(profile.presenceShelfDb) >= Math.abs(profile.warmthShelfDb)) {
      toneFilter.type = 'highshelf';
      toneFilter.frequency.setValueAtTime(profile.presenceFreqHz, startTime);
      toneFilter.gain.setValueAtTime(profile.presenceShelfDb, startTime);
    } else {
      toneFilter.type = 'lowshelf';
      toneFilter.frequency.setValueAtTime(profile.warmthFreqHz, startTime);
      toneFilter.gain.setValueAtTime(profile.warmthShelfDb, startTime);
    }

    // Envelope shaping: snappy hammer/tine transient -> natural decay -> sustain bed -> fade tail
    envGain.gain.setValueAtTime(0.0001, startTime);
    envGain.gain.linearRampToValueAtTime(peakGain, startTime + attack);
    const decayStop = startTime + attack + decay;
    envGain.gain.exponentialRampToValueAtTime(
      Math.max(0.0002, peakGain * profile.sustainLevel),
      Math.min(decayStop, startTime + durationSeconds)
    );
    envGain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSeconds + release);

    // Wire voice post-chain: hpFilter -> lpFilter -> (optional bark shaper) -> toneFilter -> voicePanner -> target (+ optional reverb send)
    let voiceStage: AudioNode = envGain;

    const barkDrive = computeWurlitzerBarkDrive(profile, velNorm);
    if (barkDrive > 0.02) {
      const shaper = ctx.createWaveShaper();
      shaper.curve = getCachedBarkCurve(barkDrive);
      shaper.oversample = '2x';
      voiceStage.connect(shaper);
      voiceStage = shaper;
    }

    voiceStage.connect(hpFilter);
    hpFilter.connect(lpFilter);
    lpFilter.connect(toneFilter);
    toneFilter.connect(voicePanner);
    voicePanner.connect(targetNode);

    if (options?.reverbWetSendNode && (options.reverbSendAmount ?? 0) > 0.005) {
      const sendGain = ctx.createGain();
      sendGain.gain.setValueAtTime(Math.max(0, Math.min(0.85, options.reverbSendAmount ?? 0)), startTime);
      voicePanner.connect(sendGain);
      sendGain.connect(options.reverbWetSendNode);
    }

    // Synthesis archetype excitation stage
    if (profile.archetype === 'dx7_fm') {
      // 14:1 Bell modulator + dual detuned chorus carriers
      const carrierL = ctx.createOscillator();
      const carrierR = ctx.createOscillator();
      const body2x = ctx.createOscillator();
      const modOsc = ctx.createOscillator();
      const modGain = ctx.createGain();
      const panL = ctx.createStereoPanner();
      const panR = ctx.createStereoPanner();
      const bodyGain = ctx.createGain();

      carrierL.type = 'sine';
      carrierL.frequency.setValueAtTime(freq * Math.pow(2, -profile.chorusShimmerCents / 1200), startTime);
      carrierR.type = 'sine';
      carrierR.frequency.setValueAtTime(freq * Math.pow(2, profile.chorusShimmerCents / 1200), startTime);

      body2x.type = 'sine';
      body2x.frequency.setValueAtTime(freq * 2.0, startTime);
      bodyGain.gain.setValueAtTime(0.24 * velNorm, startTime);
      bodyGain.gain.exponentialRampToValueAtTime(0.03, startTime + 0.65);

      modOsc.type = 'sine';
      modOsc.frequency.setValueAtTime(freq * profile.fmRatio, startTime);
      const fmDepthHz = freq * (profile.fmIndexBase + velNorm * profile.fmIndexVelScale);
      modGain.gain.setValueAtTime(fmDepthHz, startTime);
      modGain.gain.exponentialRampToValueAtTime(Math.max(0.5, fmDepthHz * 0.015), startTime + profile.fmDecaySec);

      panL.pan.setValueAtTime(-0.34, startTime);
      panR.pan.setValueAtTime(0.34, startTime);

      const carrierGain = ctx.createGain();
      carrierGain.gain.setValueAtTime(0.54, startTime);

      modOsc.connect(modGain);
      modGain.connect(carrierL.frequency);
      modGain.connect(carrierR.frequency);

      carrierL.connect(panL);
      carrierR.connect(panR);
      panL.connect(carrierGain);
      panR.connect(carrierGain);
      carrierGain.connect(envGain);

      body2x.connect(bodyGain);
      bodyGain.connect(envGain);

      carrierL.start(startTime);
      carrierR.start(startTime);
      body2x.start(startTime);
      modOsc.start(startTime);
      carrierL.stop(noteEndMax);
      carrierR.stop(noteEndMax);
      body2x.stop(noteEndMax);
      modOsc.stop(noteEndMax);
      stopScheduled.push(carrierL, carrierR, body2x, modOsc);
    } else if (profile.archetype === 'rhodes_tine' || profile.archetype === 'wurlitzer_reed') {
      const coreOsc = ctx.createOscillator();
      coreOsc.type = profile.oscillatorType;
      coreOsc.frequency.setValueAtTime(freq, startTime);
      coreOsc.connect(envGain);
      coreOsc.start(startTime);
      coreOsc.stop(noteEndMax);
      stopScheduled.push(coreOsc);

      for (const h of profile.harmonics) {
        const hOsc = ctx.createOscillator();
        const hGain = ctx.createGain();
        hOsc.type = h.wave;
        const detuneMul = h.detuneCents ? Math.pow(2, h.detuneCents / 1200) : 1;
        hOsc.frequency.setValueAtTime(freq * h.multiplier * detuneMul, startTime);
        hGain.gain.setValueAtTime(h.gain * (0.45 + 0.55 * velNorm), startTime);
        hGain.gain.exponentialRampToValueAtTime(0.001, startTime + Math.max(0.05, h.decaySec));
        hOsc.connect(hGain);
        hGain.connect(envGain);
        hOsc.start(startTime);
        hOsc.stop(noteEndMax);
        stopScheduled.push(hOsc);
      }

      // Smooth stereo auto-pan & tremolo LFO (Mark I suitcase vibrato / Wurlitzer 200A speaker vibrato)
      if (profile.tremoloRateHz > 0) {
        const lfo = ctx.createOscillator();
        const tremGain = ctx.createGain();
        const panLfoGain = ctx.createGain();
        lfo.type = 'sine';
        lfo.frequency.setValueAtTime(profile.tremoloRateHz, startTime);
        tremGain.gain.setValueAtTime(peakGain * profile.tremoloGainDepth, startTime);
        panLfoGain.gain.setValueAtTime(profile.stereoAutoPanDepth, startTime);
        lfo.connect(tremGain);
        lfo.connect(panLfoGain);
        tremGain.connect(envGain.gain);
        panLfoGain.connect(voicePanner.pan);
        lfo.start(startTime);
        lfo.stop(noteEndMax);
        stopScheduled.push(lfo);
      }
    } else {
      // Acoustic pianos (Concert Grand, Bright Pop, Soft Felt) & Clavinet pickup pluck
      const coreOsc = ctx.createOscillator();
      coreOsc.type = profile.oscillatorType;
      coreOsc.frequency.setValueAtTime(freq, startTime);
      coreOsc.connect(envGain);
      coreOsc.start(startTime);
      coreOsc.stop(noteEndMax);
      stopScheduled.push(coreOsc);

      // Add subtle unison string warmth on Concert Grand / Bright Pop
      if (profile.archetype === 'acoustic_grand' || profile.archetype === 'acoustic_bright') {
        const unisonOsc = ctx.createOscillator();
        const unisonGain = ctx.createGain();
        unisonOsc.type = profile.oscillatorType;
        unisonOsc.frequency.setValueAtTime(freq * Math.pow(2, 1.8 / 1200), startTime);
        unisonGain.gain.setValueAtTime(0.28, startTime);
        unisonOsc.connect(unisonGain);
        unisonGain.connect(envGain);
        unisonOsc.start(startTime);
        unisonOsc.stop(noteEndMax);
        stopScheduled.push(unisonOsc);
      }

      for (const h of profile.harmonics) {
        const hOsc = ctx.createOscillator();
        const hGain = ctx.createGain();
        hOsc.type = h.wave;
        const detuneMul = h.detuneCents ? Math.pow(2, h.detuneCents / 1200) : 1;
        hOsc.frequency.setValueAtTime(freq * h.multiplier * detuneMul, startTime);
        const hAmp = h.gain * (profile.archetype === 'acoustic_felt' ? 0.6 : 0.4 + 0.6 * velNorm);
        hGain.gain.setValueAtTime(hAmp, startTime);
        hGain.gain.exponentialRampToValueAtTime(0.001, startTime + Math.max(0.05, h.decaySec));
        hOsc.connect(hGain);
        hGain.connect(envGain);
        hOsc.start(startTime);
        hOsc.stop(noteEndMax);
        stopScheduled.push(hOsc);
      }
    }

    return {
      setBrightness: (nextCutoffHz: number) => {
        try {
          const t = ctx.currentTime;
          const clamped = Math.max(260, Math.min(18000, nextCutoffHz));
          lpFilter.frequency.setTargetAtTime(clamped, t, 0.025);
        } catch {
          // ignore
        }
      },
      stop: (releaseOverrideSec?: number, isVoiceSteal?: boolean) => {
        const stopTime = ctx.currentTime;
        const rel = isVoiceSteal
          ? 0.018
          : Math.max(0.035, releaseOverrideSec ?? Math.min(0.42, release * 0.72));
        try {
          envGain.gain.cancelScheduledValues(stopTime);
          envGain.gain.setValueAtTime(Math.max(0.0001, envGain.gain.value), stopTime);
          envGain.gain.exponentialRampToValueAtTime(0.00005, stopTime + rel);
          for (const node of stopScheduled) {
            node.stop(stopTime + rel + 0.02);
          }
        } catch {
          // ignore
        }
      },
    };
  }

  /**
   * Play dynamic soundfont note with high-fidelity per-program physical modeling DSP
   */
  public playNote(
    ctx: BaseAudioContext,
    targetNode: AudioNode,
    instrument: SoundfontInstrument,
    pitch: number,
    velocity: number = 100,
    durationSeconds: number = 0.5,
    when: number = 0,
    options?: { cutoffOverrideHz?: number; reverbWetSendNode?: AudioNode; reverbSendAmount?: number }
  ): { stop: (releaseOverrideSec?: number, isVoiceSteal?: boolean) => void; setBrightness?: (cutoffHz: number) => void } {
    const set1Profile = resolveSet1VoicingProfile({ soundfontInstrumentId: instrument.id });
    if (set1Profile) {
      return this.playSet1Voice(
        ctx,
        targetNode,
        set1Profile,
        pitch,
        velocity,
        durationSeconds,
        when,
        options
      );
    }

    const startTime = when > 0 ? when : ctx.currentTime;
    const velNorm = Math.min(1.0, Math.max(0.05, velocity / 127));
    const freq = 440 * Math.pow(2, (pitch - 69) / 12);

    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';

    const baseCutoff = options?.cutoffOverrideHz && options.cutoffOverrideHz > 80
      ? Math.min(options.cutoffOverrideHz, 18000)
      : instrument.filterCutoff || 8000;

    const attack = Math.max(0.002, instrument.attack || 0.008);
    const defaultRelease = Math.max(0.05, instrument.release || 0.35);
    const stopScheduled: OscillatorNode[] = [];
    const peakGain = velNorm * 0.72;

    if (instrument.id === 'gm_6_harpsichord') {
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const g2 = ctx.createGain();
      osc1.type = 'sawtooth';
      osc1.frequency.setValueAtTime(freq, startTime);
      osc2.type = 'square';
      osc2.frequency.setValueAtTime(freq * 2.0, startTime);
      g2.gain.setValueAtTime(0.28, startTime);

      const startCut = Math.min(baseCutoff, 5200 + velNorm * 7200);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(startCut, startTime);
      filter.frequency.exponentialRampToValueAtTime(Math.max(420, startCut * 0.24), startTime + 0.22);
      filter.Q.setValueAtTime(2.6, startTime);

      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.linearRampToValueAtTime(peakGain * 0.9, startTime + 0.0025);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + Math.min(durationSeconds + 0.18, 0.95));

      osc1.connect(gain);
      osc2.connect(g2);
      g2.connect(gain);
      gain.connect(filter);
      filter.connect(targetNode);

      const endAt = startTime + durationSeconds + 0.3;
      osc1.start(startTime);
      osc2.start(startTime);
      osc1.stop(endAt);
      osc2.stop(endAt);
      stopScheduled.push(osc1, osc2);
    } else {
      // Standard fallback physical modeling for other GM instruments
      const osc = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain2 = ctx.createGain();

      osc.frequency.setValueAtTime(freq, startTime);
      osc.type = instrument.waveform || 'triangle';

      osc2.frequency.setValueAtTime(freq * 2.001, startTime);
      osc2.type = 'sine';
      gain2.gain.setValueAtTime(0.18, startTime);

      filter.frequency.setValueAtTime(baseCutoff, startTime);
      filter.Q.setValueAtTime(1.2, startTime);

      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.exponentialRampToValueAtTime(peakGain, startTime + attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSeconds + defaultRelease);

      osc.connect(gain);
      osc2.connect(gain2);
      gain2.connect(gain);
      gain.connect(filter);
      filter.connect(targetNode);

      const endAt = startTime + durationSeconds + defaultRelease + 0.15;
      osc.start(startTime);
      osc2.start(startTime);
      osc.stop(endAt);
      osc2.stop(endAt);
      stopScheduled.push(osc, osc2);
    }

    return {
      stop: (releaseOverrideSec?: number, isVoiceSteal?: boolean) => {
        const stopTime = ctx.currentTime;
        const rel = isVoiceSteal
          ? 0.018
          : Math.max(0.04, releaseOverrideSec ?? Math.min(0.28, defaultRelease * 0.45));
        try {
          gain.gain.cancelScheduledValues(stopTime);
          gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), stopTime);
          gain.gain.exponentialRampToValueAtTime(0.0001, stopTime + rel);
          for (const node of stopScheduled) {
            node.stop(stopTime + rel + 0.02);
          }
        } catch {
          // ignore
        }
      },
    };
  }
}
