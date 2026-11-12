/**
 * AbleMini Pi Audio OS - Categorized Sample Library
 * Structured JSON library for kicks, snares, claps, hi-hats, shakers, percussion, and loops.
 * Allows instant auditioning and drag-and-drop onto arrangement tracks.
 */

export interface SampleItem {
  id: string;
  name: string;
  category: 'Kicks' | 'Snares' | 'Claps' | 'Hi-Hats' | 'Shakers' | 'Percs' | 'Loops';
  durationSeconds: number;
  bpm?: number;
  color: string;
  peaks: number[];
  audioUrl?: string;
  waveformType?: string;
}

export const CATEGORIZED_SAMPLE_LIBRARY: Record<string, SampleItem[]> = {
  Kicks: [
    {
      id: 'smp_kick_808_sub',
      name: '808 Sub Heavy Kick',
      category: 'Kicks',
      durationSeconds: 0.85,
      color: '#57d99f',
      peaks: [0.98, 0.92, 0.84, 0.76, 0.68, 0.6, 0.52, 0.44, 0.36, 0.28, 0.2, 0.14, 0.08, 0.04],
      waveformType: 'kick',
    },
    {
      id: 'smp_kick_909_punch',
      name: '909 Punch Club Kick',
      category: 'Kicks',
      durationSeconds: 0.45,
      color: '#4ade80',
      peaks: [0.99, 0.85, 0.65, 0.45, 0.3, 0.18, 0.1, 0.05],
      waveformType: 'kick',
    },
    {
      id: 'smp_kick_acoustic_birch',
      name: 'Acoustic Birch Kick',
      category: 'Kicks',
      durationSeconds: 0.55,
      color: '#d8c29d',
      peaks: [0.95, 0.78, 0.55, 0.38, 0.25, 0.15, 0.08],
      waveformType: 'kick',
    },
    {
      id: 'smp_kick_lofi_vinyl',
      name: 'Lo-Fi Dusty Vinyl Kick',
      category: 'Kicks',
      durationSeconds: 0.48,
      color: '#e5989b',
      peaks: [0.88, 0.72, 0.52, 0.36, 0.24, 0.14, 0.06],
      waveformType: 'kick',
    },
  ],
  Snares: [
    {
      id: 'smp_snare_studio_crack',
      name: 'Studio Crack Snare',
      category: 'Snares',
      durationSeconds: 0.38,
      color: '#e5989b',
      peaks: [0.95, 0.88, 0.75, 0.58, 0.42, 0.28, 0.18, 0.09, 0.04],
      waveformType: 'snare',
    },
    {
      id: 'smp_snare_909_snap',
      name: '909 Snappy Snare',
      category: 'Snares',
      durationSeconds: 0.32,
      color: '#f97316',
      peaks: [0.92, 0.8, 0.64, 0.48, 0.32, 0.18, 0.08],
      waveformType: 'snare',
    },
    {
      id: 'smp_snare_acoustic_rim',
      name: 'Wood Rimshot Snare',
      category: 'Snares',
      durationSeconds: 0.22,
      color: '#d8c29d',
      peaks: [0.85, 0.7, 0.45, 0.25, 0.12, 0.05],
      waveformType: 'snare',
    },
    {
      id: 'smp_snare_trap_tight',
      name: 'Tight Trap Snare',
      category: 'Snares',
      durationSeconds: 0.28,
      color: '#ec4899',
      peaks: [0.98, 0.82, 0.55, 0.35, 0.2, 0.1],
      waveformType: 'snare',
    },
  ],
  Claps: [
    {
      id: 'smp_clap_808_crisp',
      name: '808 Crisp Multi-Clap',
      category: 'Claps',
      durationSeconds: 0.35,
      color: '#c0a9cc',
      peaks: [0.45, 0.75, 0.95, 0.78, 0.52, 0.32, 0.18, 0.08],
      waveformType: 'clap',
    },
    {
      id: 'smp_clap_studio_tight',
      name: 'Layered Pop Clap',
      category: 'Claps',
      durationSeconds: 0.3,
      color: '#d946ef',
      peaks: [0.55, 0.85, 0.98, 0.65, 0.4, 0.22, 0.09],
      waveformType: 'clap',
    },
    {
      id: 'smp_clap_room_reverb',
      name: 'Hall Ambient Clap',
      category: 'Claps',
      durationSeconds: 0.65,
      color: '#a855f7',
      peaks: [0.4, 0.8, 0.92, 0.7, 0.55, 0.42, 0.3, 0.2, 0.12, 0.05],
      waveformType: 'clap',
    },
  ],
  'Hi-Hats': [
    {
      id: 'smp_hat_closed_tight',
      name: 'Closed Tight Hat',
      category: 'Hi-Hats',
      durationSeconds: 0.12,
      color: '#4ea881',
      peaks: [0.85, 0.55, 0.25, 0.08],
      waveformType: 'hihat',
    },
    {
      id: 'smp_hat_open_909',
      name: '909 Sizzle Open Hat',
      category: 'Hi-Hats',
      durationSeconds: 0.45,
      color: '#9be28f',
      peaks: [0.92, 0.75, 0.58, 0.44, 0.32, 0.22, 0.14, 0.08],
      waveformType: 'hihat',
    },
    {
      id: 'smp_hat_trap_tick',
      name: 'Trap Roll Tick Hat',
      category: 'Hi-Hats',
      durationSeconds: 0.09,
      color: '#57d99f',
      peaks: [0.8, 0.4, 0.15],
      waveformType: 'hihat',
    },
  ],
  Shakers: [
    {
      id: 'smp_shaker_16th_groove',
      name: '16th Acoustic Shaker',
      category: 'Shakers',
      durationSeconds: 0.25,
      color: '#9be28f',
      peaks: [0.35, 0.75, 0.85, 0.6, 0.35, 0.15],
      waveformType: 'shaker',
    },
    {
      id: 'smp_shaker_tambourine',
      name: 'Studio Tambourine Jingle',
      category: 'Shakers',
      durationSeconds: 0.28,
      color: '#f59e0b',
      peaks: [0.5, 0.9, 0.7, 0.45, 0.25, 0.1],
      waveformType: 'shaker',
    },
  ],
  Loops: [
    {
      id: 'smp_loop_128_house_drum',
      name: '128 BPM Club House Beat.wav',
      category: 'Loops',
      durationSeconds: 7.5,
      bpm: 128,
      color: '#57d99f',
      peaks: [
        0.95, 0.4, 0.2, 0.8, 0.3, 0.9, 0.45, 0.25, 0.95, 0.4, 0.25, 0.85, 0.35, 0.9, 0.5, 0.2,
        0.95, 0.4, 0.2, 0.8, 0.3, 0.9, 0.45, 0.25, 0.95, 0.4, 0.25, 0.85, 0.35, 0.9, 0.5, 0.2,
      ],
      waveformType: 'loop',
    },
    {
      id: 'smp_loop_140_trap_bounce',
      name: '140 BPM Trap Drum Break.wav',
      category: 'Loops',
      durationSeconds: 6.85,
      bpm: 140,
      color: '#ec4899',
      peaks: [
        0.98, 0.25, 0.85, 0.3, 0.9, 0.2, 0.75, 0.4, 0.98, 0.3, 0.88, 0.25, 0.95, 0.35, 0.8, 0.5,
        0.98, 0.25, 0.85, 0.3, 0.9, 0.2, 0.75, 0.4, 0.98, 0.3, 0.88, 0.25, 0.95, 0.35, 0.8, 0.5,
      ],
      waveformType: 'loop',
    },
    {
      id: 'smp_loop_90_lofi_groove',
      name: '90 BPM Lo-Fi Dusty Break.wav',
      category: 'Loops',
      durationSeconds: 10.6,
      bpm: 90,
      color: '#c0a9cc',
      peaks: [
        0.85, 0.35, 0.15, 0.7, 0.25, 0.8, 0.4, 0.2, 0.85, 0.35, 0.2, 0.75, 0.3, 0.8, 0.45, 0.15,
        0.85, 0.35, 0.15, 0.7, 0.25, 0.8, 0.4, 0.2, 0.85, 0.35, 0.2, 0.75, 0.3, 0.8, 0.45, 0.15,
      ],
      waveformType: 'loop',
    },
  ],
};

/**
 * Procedurally synthesize realistic audio buffer for any sample item on-the-fly
 */
export function generateSampleAudioBuffer(ctx: AudioContext, sample: SampleItem): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.max(128, Math.floor(rate * sample.durationSeconds));
  const buffer = ctx.createBuffer(2, length, rate);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);

  if (sample.category === 'Kicks') {
    for (let i = 0; i < length; i++) {
      const t = i / rate;
      const freq = 160 * Math.exp(-t * 22) + 48;
      const env = Math.exp(-t * (sample.durationSeconds > 0.6 ? 4.5 : 7.5));
      const val = Math.sin(2 * Math.PI * freq * t) * env;
      left[i] = val;
      right[i] = val;
    }
  } else if (sample.category === 'Snares') {
    for (let i = 0; i < length; i++) {
      const t = i / rate;
      const tone = Math.sin(2 * Math.PI * 185 * t) * Math.exp(-t * 18) * 0.45;
      const noise = (Math.random() * 2 - 1) * Math.exp(-t * 11) * 0.55;
      const val = tone + noise;
      left[i] = val;
      right[i] = val;
    }
  } else if (sample.category === 'Claps') {
    for (let i = 0; i < length; i++) {
      const t = i / rate;
      const burst1 = Math.exp(-Math.pow((t - 0.01) * 120, 2)) * 0.4;
      const burst2 = Math.exp(-Math.pow((t - 0.025) * 110, 2)) * 0.6;
      const burst3 = Math.exp(-Math.pow((t - 0.045) * 70, 2)) * 0.8;
      const env = (burst1 + burst2 + burst3) * Math.exp(-t * 8);
      const val = (Math.random() * 2 - 1) * env;
      left[i] = val;
      right[i] = val;
    }
  } else if (sample.category === 'Hi-Hats' || sample.category === 'Shakers') {
    for (let i = 0; i < length; i++) {
      const t = i / rate;
      const env = Math.exp(-t * (sample.durationSeconds > 0.3 ? 8 : 28));
      const val = (Math.random() * 2 - 1) * env * 0.7;
      left[i] = val;
      right[i] = val;
    }
  } else {
    // Loops
    const bpm = sample.bpm || 120;
    const beatSec = 60 / bpm;
    for (let i = 0; i < length; i++) {
      const t = i / rate;
      const beatProgress = (t % beatSec) / beatSec;
      const beatNum = Math.floor(t / beatSec) % 4;

      let val = 0;
      // Kick on 0 and 2
      if (beatNum === 0 || beatNum === 2) {
        const kickT = (t % beatSec);
        val += Math.sin(2 * Math.PI * (140 * Math.exp(-kickT * 25) + 50) * kickT) * Math.exp(-kickT * 6);
      }
      // Snare on 1 and 3
      if (beatNum === 1 || beatNum === 3) {
        const snareT = (t % beatSec);
        val += (Math.random() * 2 - 1) * Math.exp(-snareT * 9) * 0.6;
      }
      // Hats on 8ths
      const hatT = (t % (beatSec / 2));
      val += (Math.random() * 2 - 1) * Math.exp(-hatT * 25) * 0.25;

      left[i] = Math.max(-1, Math.min(1, val * 0.75));
      right[i] = Math.max(-1, Math.min(1, val * 0.75));
    }
  }

  return buffer;
}

/**
 * Extracts high-resolution min/max decimation peaks directly from any AudioBuffer
 * Provides 100% genuine waveform amplitude curves matching real audio bytes
 */
export function extractRealAudioBufferPeaks(buffer: AudioBuffer, points: number = 128): number[] {
  const data = buffer.getChannelData(0);
  const step = Math.max(1, Math.floor(data.length / points));
  const peaks: number[] = [];

  for (let i = 0; i < points; i++) {
    const start = i * step;
    const end = Math.min(data.length, start + step);
    let max = 0;
    for (let j = start; j < end; j++) {
      const abs = Math.abs(data[j]);
      if (abs > max) max = abs;
    }
    peaks.push(Math.round(max * 1000) / 1000);
  }

  return peaks;
}
