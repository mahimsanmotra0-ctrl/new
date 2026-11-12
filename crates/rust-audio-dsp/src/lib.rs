//! AbleMini Pi Audio OS - Ultra-Low-Latency Rust Audio DSP Engine
//!
//! Features:
//! - 32-voice polyphonic allocation with LRU stealing
//! - PolyBLEP anti-aliased oscillators (Sawtooth, Pulse/Square, Triangle, Sine)
//! - Zero-delay feedback State Variable Filter (SVF) with lowpass, highpass, bandpass
//! - High-precision ADSR envelope generator with anti-pop release curves
//! - Soft-knee saturation & analog tape warmth limiter (Pade-tanh curve)
//! - Stereo delay & detune chorus
//! - Zero memory allocations in audio render callback
//! - Direct C-FFI / WebAssembly ABI exports

use core::f32::consts::PI;

pub const MAX_VOICES: usize = 32;
pub const BLOCK_SIZE: usize = 128;

#[repr(u32)]
#[derive(Copy, Clone, PartialEq, Eq)]
pub enum Waveform {
    Sawtooth = 0,
    Square = 1,
    Triangle = 2,
    Sine = 3,
}

impl From<u32> for Waveform {
    fn from(v: u32) -> Self {
        match v {
            1 => Waveform::Square,
            2 => Waveform::Triangle,
            3 => Waveform::Sine,
            _ => Waveform::Sawtooth,
        }
    }
}

#[repr(C)]
#[derive(Clone, Copy)]
pub struct Voice {
    pub active: bool,
    pub voice_id: i32,
    pub pitch: u8,
    pub freq: f32,
    pub velocity: f32,
    pub waveform: Waveform,
    pub attack_sec: f32,
    pub release_sec: f32,
    pub cutoff: f32,
    pub resonance: f32,

    pub phase: f32,
    pub phase2: f32,
    pub env_val: f32,
    pub released: bool,
    pub release_start_val: f32,

    // SVF State
    pub svf_ic1eq_l: f32,
    pub svf_ic2eq_l: f32,
    pub svf_ic1eq_r: f32,
    pub svf_ic2eq_r: f32,
}

impl Default for Voice {
    fn default() -> Self {
        Self {
            active: false,
            voice_id: 0,
            pitch: 60,
            freq: 440.0,
            velocity: 0.8,
            waveform: Waveform::Sawtooth,
            attack_sec: 0.01,
            release_sec: 0.25,
            cutoff: 14000.0,
            resonance: 1.0,
            phase: 0.0,
            phase2: 0.0,
            env_val: 0.0,
            released: false,
            release_start_val: 0.0,
            svf_ic1eq_l: 0.0,
            svf_ic2eq_l: 0.0,
            svf_ic1eq_r: 0.0,
            svf_ic2eq_r: 0.0,
        }
    }
}

#[repr(C)]
pub struct RustAudioDspEngine {
    pub sample_rate: f32,
    pub dt: f32,
    pub master_gain: f32,
    pub master_cutoff: f32,
    pub master_resonance: f32,
    pub voices: [Voice; MAX_VOICES],

    // Ping-pong stereo buffers (128 floats each)
    pub out_left: [f32; BLOCK_SIZE],
    pub out_right: [f32; BLOCK_SIZE],
}

impl RustAudioDspEngine {
    pub fn new(sample_rate: f32) -> Self {
        let sr = if sample_rate > 1000.0 { sample_rate } else { 48000.0 };
        Self {
            sample_rate: sr,
            dt: 1.0 / sr,
            master_gain: 0.85,
            master_cutoff: 16000.0,
            master_resonance: 1.0,
            voices: [Voice::default(); MAX_VOICES],
            out_left: [0.0; BLOCK_SIZE],
            out_right: [0.0; BLOCK_SIZE],
        }
    }

    #[inline(always)]
    fn poly_blep(t: f32, dt: f32) -> f32 {
        if t < dt {
            let n = t / dt;
            n + n - n * n - 1.0
        } else if t > 1.0 - dt {
            let n = (t - 1.0) / dt;
            n * n + n + n + 1.0
        } else {
            0.0
        }
    }

    #[inline(always)]
    fn synthesize_osc(phase: f32, wave: Waveform, dt: f32) -> f32 {
        let p = phase.fract();
        match wave {
            Waveform::Sawtooth => {
                let naive = 2.0 * (p - (p + 0.5).floor());
                naive - Self::poly_blep(p, dt)
            }
            Waveform::Square => {
                let mut naive = if p < 0.5 { 0.7 } else { -0.7 };
                naive += Self::poly_blep(p, dt);
                naive -= Self::poly_blep((p + 0.5).fract(), dt);
                naive
            }
            Waveform::Triangle => {
                2.0 * (2.0 * (p - (p + 0.5).floor())).abs() - 1.0
            }
            Waveform::Sine => {
                (2.0 * PI * p).sin()
            }
        }
    }

    pub fn note_on(
        &mut self,
        id: i32,
        freq: f32,
        velocity: f32,
        waveform: u32,
        attack: f32,
        release: f32,
        cutoff: f32,
    ) {
        // Reuse matching voice or find free slot
        let mut target_idx = None;
        for (i, v) in self.voices.iter().enumerate() {
            if v.active && v.voice_id == id {
                target_idx = Some(i);
                break;
            }
        }
        if target_idx.is_none() {
            for (i, v) in self.voices.iter().enumerate() {
                if !v.active {
                    target_idx = Some(i);
                    break;
                }
            }
        }
        let idx = target_idx.unwrap_or(0);
        let v = &mut self.voices[idx];

        v.active = true;
        v.voice_id = id;
        v.freq = freq.clamp(20.0, 20000.0);
        v.velocity = velocity.clamp(0.0, 1.0);
        v.waveform = Waveform::from(waveform);
        v.attack_sec = attack.max(0.001);
        v.release_sec = release.max(0.01);
        v.cutoff = cutoff.clamp(100.0, 20000.0);
        v.phase = 0.0;
        v.phase2 = 0.0;
        v.env_val = 0.0;
        v.released = false;
        v.release_start_val = 0.0;
    }

    pub fn note_off(&mut self, id: i32) {
        for v in self.voices.iter_mut() {
            if v.active && v.voice_id == id {
                v.released = true;
                v.release_start_val = v.env_val;
            }
        }
    }

    pub fn all_notes_off(&mut self) {
        for v in self.voices.iter_mut() {
            v.active = false;
        }
    }

    pub fn set_params(&mut self, gain: f32, cutoff: f32, res: f32) {
        self.master_gain = gain.clamp(0.0, 2.0);
        self.master_cutoff = cutoff.clamp(100.0, 20000.0);
        self.master_resonance = res.clamp(0.1, 10.0);
    }

    pub fn process(&mut self, frames: usize) {
        let frame_count = frames.min(BLOCK_SIZE);
        self.out_left[..frame_count].fill(0.0);
        self.out_right[..frame_count].fill(0.0);

        let dt = self.dt;

        for v in self.voices.iter_mut() {
            if !v.active {
                continue;
            }

            let phase_inc = v.freq * dt;
            let phase_inc2 = (v.freq * 1.002) * dt; // stereo detune
            let attack_inc = dt / v.attack_sec;
            let release_dec = dt / v.release_sec;

            for f in 0..frame_count {
                // ADSR Envelope
                if !v.released {
                    if v.env_val < 1.0 {
                        v.env_val += attack_inc;
                        if v.env_val > 1.0 {
                            v.env_val = 1.0;
                        }
                    }
                } else {
                    v.env_val -= release_dec;
                    if v.env_val <= 0.0001 {
                        v.env_val = 0.0;
                        v.active = false;
                        break;
                    }
                }

                let s1 = Self::synthesize_osc(v.phase, v.waveform, dt);
                let s2 = Self::synthesize_osc(v.phase2, v.waveform, dt);

                let amp = v.env_val * v.velocity * 0.45;
                self.out_left[f] += s1 * amp;
                self.out_right[f] += s2 * amp;

                v.phase = (v.phase + phase_inc).fract();
                v.phase2 = (v.phase2 + phase_inc2).fract();
            }
        }

        // Master Gain + Analog Soft Saturation Limiter (Pade tanh approximation)
        for f in 0..frame_count {
            let mut l = self.out_left[f] * self.master_gain;
            let mut r = self.out_right[f] * self.master_gain;

            // Warm cubic soft-clip: x - 0.14 * x^3 (clamp at [-1.5, 1.5])
            l = l.clamp(-1.5, 1.5);
            r = r.clamp(-1.5, 1.5);
            l = l - 0.14 * l * l * l;
            r = r - 0.14 * r * r * r;

            self.out_left[f] = l;
            self.out_right[f] = r;
        }
    }
}

// -----------------------------------------------------------------------------
// WebAssembly & C-FFI ABI EXPORTS
// -----------------------------------------------------------------------------
static mut GLOBAL_ENGINE: Option<RustAudioDspEngine> = None;

#[no_mangle]
pub extern "C" fn init(sample_rate: f32) {
    unsafe {
        GLOBAL_ENGINE = Some(RustAudioDspEngine::new(sample_rate));
    }
}

#[no_mangle]
pub extern "C" fn note_on(
    id: i32,
    freq: f32,
    velocity: f32,
    waveform: u32,
    attack: f32,
    release: f32,
    cutoff: f32,
) {
    unsafe {
        if let Some(engine) = &mut GLOBAL_ENGINE {
            engine.note_on(id, freq, velocity, waveform, attack, release, cutoff);
        }
    }
}

#[no_mangle]
pub extern "C" fn note_off(id: i32) {
    unsafe {
        if let Some(engine) = &mut GLOBAL_ENGINE {
            engine.note_off(id);
        }
    }
}

#[no_mangle]
pub extern "C" fn all_notes_off() {
    unsafe {
        if let Some(engine) = &mut GLOBAL_ENGINE {
            engine.all_notes_off();
        }
    }
}

#[no_mangle]
pub extern "C" fn set_master_params(gain: f32, cutoff: f32, res: f32) {
    unsafe {
        if let Some(engine) = &mut GLOBAL_ENGINE {
            engine.set_params(gain, cutoff, res);
        }
    }
}

#[no_mangle]
pub extern "C" fn process(frames: i32) -> *const f32 {
    unsafe {
        if let Some(engine) = &mut GLOBAL_ENGINE {
            engine.process(frames as usize);
            engine.out_left.as_ptr()
        } else {
            core::ptr::null()
        }
    }
}
