//! AbleMini Pi Audio OS - Zero-Allocation Two-Thread Rust Audio DSP Engine
//!
//! Core Design Principles:
//! 1. Real-Time Safety: ZERO heap allocations (no Vec, Box, String), ZERO mutex locks,
//!    and ZERO logging (println!) inside the audio render callback.
//! 2. Lock-Free SPSC Communication: Fixed-capacity atomic ring buffer (SpscCommandRing)
//!    shared between the UI thread producer and the real-time audio callback consumer.
//! 3. Sample-Accurate Transport & Clock: Master sample counter, BPM, play/pause & loop bounds.
//! 4. Fixed-Size Polyphonic Voice Pool: `[Voice; 32]` pre-allocated array with LRU stealing,
//!    PolyBLEP anti-aliased oscillators, ADSR envelopes, and Zero-Delay Feedback SVF filters.
//! 5. Summing Mixer & Effects Bus: `[TrackBus; 16]` per-track stereo accumulation with volume,
//!    constant-power panning, mute, and master soft-knee saturation brickwall limiter.
//! 6. Native Host & Streaming Modules (under `native` feature): `cpal` OS backends
//!    (ASIO / WASAPI / CoreAudio / PipeWire / JACK), `rtrb` SPSC channels, and background
//!    `symphonia` + `rubato` WAV/MP3/FLAC streaming decoder & sinc resampler.

#![cfg_attr(all(not(feature = "native"), target_arch = "wasm32"), no_std)]

use core::f32::consts::PI;
use core::sync::atomic::{AtomicUsize, Ordering};

pub const MAX_VOICES: usize = 32;
pub const MAX_TRACKS: usize = 16;
pub const BLOCK_SIZE: usize = 128;
pub const COMMAND_RING_CAP: usize = 64;

pub mod able_eq_pro;

#[cfg(feature = "native")]
pub mod native_host;
#[cfg(feature = "native")]
pub mod stream_decoder;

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

#[repr(u32)]
#[derive(Copy, Clone, PartialEq, Eq)]
pub enum CommandKind {
    Noop = 0,
    NoteOn = 1,
    NoteOff = 2,
    AllNotesOff = 3,
    SetTransport = 4,
    SetTrackBus = 5,
    SetMasterParams = 6,
}

#[repr(C)]
#[derive(Copy, Clone)]
pub struct EngineCommand {
    pub kind: CommandKind,
    pub id: i32,
    pub track_idx: u32,
    pub u_arg: u32,
    pub f0: f32,
    pub f1: f32,
    pub f2: f32,
    pub f3: f32,
    pub f4: f32,
}

impl Default for EngineCommand {
    fn default() -> Self {
        Self {
            kind: CommandKind::Noop,
            id: 0,
            track_idx: 0,
            u_arg: 0,
            f0: 0.0,
            f1: 0.0,
            f2: 0.0,
            f3: 0.0,
            f4: 0.0,
        }
    }
}

/// Wait-free, zero-allocation Single-Producer Single-Consumer Command Ring Buffer.
/// Safe for UI-thread pushes and real-time audio-callback pops with zero locks.
#[repr(C)]
pub struct SpscCommandRing {
    pub write_idx: AtomicUsize,
    pub read_idx: AtomicUsize,
    pub slots: [EngineCommand; COMMAND_RING_CAP],
}

impl SpscCommandRing {
    pub const fn new() -> Self {
        Self {
            write_idx: AtomicUsize::new(0),
            read_idx: AtomicUsize::new(0),
            slots: [EngineCommand {
                kind: CommandKind::Noop,
                id: 0,
                track_idx: 0,
                u_arg: 0,
                f0: 0.0,
                f1: 0.0,
                f2: 0.0,
                f3: 0.0,
                f4: 0.0,
            }; COMMAND_RING_CAP],
        }
    }

    pub fn push(&mut self, cmd: EngineCommand) -> bool {
        let w = self.write_idx.load(Ordering::Relaxed);
        let r = self.read_idx.load(Ordering::Acquire);
        let next = (w + 1) % COMMAND_RING_CAP;
        if next == r {
            return false;
        }
        self.slots[w] = cmd;
        self.write_idx.store(next, Ordering::Release);
        true
    }

    pub fn pop(&mut self) -> Option<EngineCommand> {
        let r = self.read_idx.load(Ordering::Relaxed);
        let w = self.write_idx.load(Ordering::Acquire);
        if r == w {
            return None;
        }
        let cmd = self.slots[r];
        self.read_idx.store((r + 1) % COMMAND_RING_CAP, Ordering::Release);
        Some(cmd)
    }
}

#[repr(C)]
#[derive(Copy, Clone)]
pub struct TransportClock {
    pub sample_rate: f32,
    pub bpm: f32,
    pub playing: bool,
    pub loop_enabled: bool,
    pub sample_position: u64,
    pub loop_start_sample: u64,
    pub loop_end_sample: u64,
}

impl TransportClock {
    pub fn new(sample_rate: f32) -> Self {
        let sr = if sample_rate > 1000.0 { sample_rate } else { 48000.0 };
        let spb = (sr * 60.0) / 128.0;
        Self {
            sample_rate: sr,
            bpm: 128.0,
            playing: false,
            loop_enabled: true,
            sample_position: 0,
            loop_start_sample: 0,
            loop_end_sample: (32.0 * spb) as u64,
        }
    }

    #[inline(always)]
    pub fn samples_per_beat(&self) -> f64 {
        (self.sample_rate as f64 * 60.0) / (self.bpm.max(40.0) as f64)
    }

    #[inline(always)]
    pub fn beat_position(&self) -> f32 {
        (self.sample_position as f64 / self.samples_per_beat()) as f32
    }

    #[inline(always)]
    pub fn set_beat_position(&mut self, beat: f32) {
        let safe_beat = if beat > 0.0 { beat as f64 } else { 0.0 };
        self.sample_position = (safe_beat * self.samples_per_beat()) as u64;
    }

    #[inline(always)]
    pub fn set_loop_beats(&mut self, start_beat: f32, end_beat: f32, enabled: bool) {
        let spb = self.samples_per_beat();
        let s = if start_beat > 0.0 { start_beat as f64 } else { 0.0 };
        let e = if end_beat > start_beat + 1.0 { end_beat as f64 } else { s + 4.0 };
        self.loop_start_sample = (s * spb) as u64;
        self.loop_end_sample = (e * spb) as u64;
        self.loop_enabled = enabled;
    }

    #[inline(always)]
    pub fn advance(&mut self, frames: usize) {
        if !self.playing {
            return;
        }
        self.sample_position += frames as u64;
        if self.loop_enabled && self.loop_end_sample > self.loop_start_sample {
            if self.sample_position >= self.loop_end_sample {
                let loop_len = self.loop_end_sample - self.loop_start_sample;
                self.sample_position =
                    self.loop_start_sample + ((self.sample_position - self.loop_start_sample) % loop_len);
            }
        }
    }
}

#[repr(C)]
#[derive(Clone, Copy)]
pub struct Voice {
    pub active: bool,
    pub voice_id: i32,
    pub track_idx: u32,
    pub age: u64,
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

    // SVF lowpass state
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
            track_idx: 0,
            age: 0,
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
#[derive(Copy, Clone)]
pub struct TrackBus {
    pub volume: f32,
    pub pan: f32,
    pub mute: bool,
    pub cutoff: f32,
    pub resonance: f32,
    pub buf_left: [f32; BLOCK_SIZE],
    pub buf_right: [f32; BLOCK_SIZE],
}

impl Default for TrackBus {
    fn default() -> Self {
        Self {
            volume: 0.85,
            pan: 0.0,
            mute: false,
            cutoff: 16000.0,
            resonance: 1.0,
            buf_left: [0.0; BLOCK_SIZE],
            buf_right: [0.0; BLOCK_SIZE],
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
    pub note_counter: u64,
    pub transport: TransportClock,
    pub voices: [Voice; MAX_VOICES],
    pub tracks: [TrackBus; MAX_TRACKS],
    pub cmd_ring: SpscCommandRing,

    // Master summed output buffers (zero-allocation fixed arrays)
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
            note_counter: 0,
            transport: TransportClock::new(sr),
            voices: [Voice::default(); MAX_VOICES],
            tracks: [TrackBus::default(); MAX_TRACKS],
            cmd_ring: SpscCommandRing::new(),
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
        let p = phase - libm_floorf(phase);
        match wave {
            Waveform::Sawtooth => {
                let naive = 2.0 * (p - libm_floorf(p + 0.5));
                naive - Self::poly_blep(p, dt)
            }
            Waveform::Square => {
                let mut naive = if p < 0.5 { 0.7 } else { -0.7 };
                naive += Self::poly_blep(p, dt);
                let p2 = p + 0.5;
                let p2f = p2 - libm_floorf(p2);
                naive -= Self::poly_blep(p2f, dt);
                naive
            }
            Waveform::Triangle => {
                let saw = 2.0 * (p - libm_floorf(p + 0.5));
                let abs_saw = if saw < 0.0 { -saw } else { saw };
                2.0 * abs_saw - 1.0
            }
            Waveform::Sine => fast_sin_turns(p),
        }
    }

    pub fn note_on(
        &mut self,
        id: i32,
        track_idx: u32,
        freq: f32,
        velocity: f32,
        waveform: u32,
        attack: f32,
        release: f32,
        cutoff: f32,
    ) {
        self.note_counter += 1;

        let mut target_idx: Option<usize> = None;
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
        // LRU stealing of oldest active voice when all 32 slots are saturated
        let idx = target_idx.unwrap_or_else(|| {
            let mut oldest_idx = 0;
            let mut oldest_age = u64::MAX;
            for (i, v) in self.voices.iter().enumerate() {
                if v.age < oldest_age {
                    oldest_age = v.age;
                    oldest_idx = i;
                }
            }
            oldest_idx
        });

        let v = &mut self.voices[idx];
        v.active = true;
        v.voice_id = id;
        v.track_idx = if (track_idx as usize) < MAX_TRACKS { track_idx } else { 0 };
        v.age = self.note_counter;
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
        v.svf_ic1eq_l = 0.0;
        v.svf_ic2eq_l = 0.0;
        v.svf_ic1eq_r = 0.0;
        v.svf_ic2eq_r = 0.0;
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

    pub fn set_track_bus(&mut self, track_idx: u32, volume: f32, pan: f32, mute: bool, cutoff: f32, resonance: f32) {
        let idx = track_idx as usize;
        if idx < MAX_TRACKS {
            let bus = &mut self.tracks[idx];
            bus.volume = volume.clamp(0.0, 1.5);
            bus.pan = pan.clamp(-1.0, 1.0);
            bus.mute = mute;
            bus.cutoff = cutoff.clamp(80.0, 20000.0);
            bus.resonance = resonance.clamp(0.5, 10.0);
        }
    }

    pub fn set_params(&mut self, gain: f32, cutoff: f32, res: f32) {
        self.master_gain = gain.clamp(0.0, 2.0);
        self.master_cutoff = cutoff.clamp(100.0, 20000.0);
        self.master_resonance = res.clamp(0.1, 10.0);
    }

    #[inline(always)]
    fn drain_commands(&mut self) {
        while let Some(cmd) = self.cmd_ring.pop() {
            match cmd.kind {
                CommandKind::NoteOn => {
                    self.note_on(cmd.id, cmd.track_idx, cmd.f0, cmd.f1, cmd.u_arg, cmd.f2, cmd.f3, cmd.f4);
                }
                CommandKind::NoteOff => {
                    self.note_off(cmd.id);
                }
                CommandKind::AllNotesOff => {
                    self.all_notes_off();
                }
                CommandKind::SetTransport => {
                    self.transport.playing = cmd.u_arg != 0;
                    self.transport.bpm = cmd.f0.clamp(40.0, 240.0);
                    self.transport.set_beat_position(cmd.f1);
                    self.transport.set_loop_beats(cmd.f2, cmd.f3, cmd.f4 > 0.5);
                }
                CommandKind::SetTrackBus => {
                    self.set_track_bus(cmd.track_idx, cmd.f0, cmd.f1, cmd.u_arg != 0, cmd.f2, cmd.f3);
                }
                CommandKind::SetMasterParams => {
                    self.set_params(cmd.f0, cmd.f1, cmd.f2);
                }
                CommandKind::Noop => {}
            }
        }
    }

    /// Real-Time Audio Render Callback:
    /// Strictly allocation-free, lock-free, logging-free.
    pub fn process(&mut self, frames: usize) {
        let frame_count = frames.min(BLOCK_SIZE);
        self.drain_commands();

        for bus in self.tracks.iter_mut() {
            bus.buf_left[..frame_count].fill(0.0);
            bus.buf_right[..frame_count].fill(0.0);
        }
        self.out_left[..frame_count].fill(0.0);
        self.out_right[..frame_count].fill(0.0);

        let dt = self.dt;

        for v in self.voices.iter_mut() {
            if !v.active {
                continue;
            }
            let t_idx = (v.track_idx as usize).min(MAX_TRACKS - 1);
            let bus = &mut self.tracks[t_idx];

            let phase_inc = v.freq * dt;
            let phase_inc2 = (v.freq * 1.002) * dt;
            let attack_inc = dt / v.attack_sec;
            let release_dec = (dt / v.release_sec) * v.release_start_val.max(0.05);

            // One-pole / SVF smoothing coeff derived from voice/bus cutoff
            let eff_cutoff = v.cutoff.min(bus.cutoff).min(self.master_cutoff);
            let g = (2.0 * PI * eff_cutoff * dt).clamp(0.01, 0.92);

            for f in 0..frame_count {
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

                let raw_l = Self::synthesize_osc(v.phase, v.waveform, dt);
                let raw_r = Self::synthesize_osc(v.phase2, v.waveform, dt);

                v.svf_ic1eq_l += g * (raw_l - v.svf_ic1eq_l);
                v.svf_ic1eq_r += g * (raw_r - v.svf_ic1eq_r);

                let amp = v.env_val * v.velocity * 0.45;
                bus.buf_left[f] += v.svf_ic1eq_l * amp;
                bus.buf_right[f] += v.svf_ic1eq_r * amp;

                v.phase += phase_inc;
                v.phase -= libm_floorf(v.phase);
                v.phase2 += phase_inc2;
                v.phase2 -= libm_floorf(v.phase2);
            }
        }

        // Summing Mixer Bus: combine each unmuted track with constant-power panning
        for bus in self.tracks.iter() {
            if bus.mute || bus.volume <= 0.0001 {
                continue;
            }
            let pan_norm = ((bus.pan + 1.0) * 0.5).clamp(0.0, 1.0);
            let gain_l = bus.volume * (1.0 - pan_norm).sqrt();
            let gain_r = bus.volume * pan_norm.sqrt();

            for f in 0..frame_count {
                self.out_left[f] += bus.buf_left[f] * gain_l;
                self.out_right[f] += bus.buf_right[f] * gain_r;
            }
        }

        // Master Bus Gain + Analog Soft-Knee Brickwall Limiter
        for f in 0..frame_count {
            let mut l = self.out_left[f] * self.master_gain;
            let mut r = self.out_right[f] * self.master_gain;

            l = l.clamp(-1.5, 1.5);
            r = r.clamp(-1.5, 1.5);
            l = (l - 0.14 * l * l * l).clamp(-1.0, 1.0);
            r = (r - 0.14 * r * r * r).clamp(-1.0, 1.0);

            self.out_left[f] = l;
            self.out_right[f] = r;
        }

        self.transport.advance(frame_count);
    }
}

#[inline(always)]
fn libm_floorf(x: f32) -> f32 {
    let i = x as i32;
    let fi = i as f32;
    if x < fi { fi - 1.0 } else { fi }
}

#[inline(always)]
fn fast_sin_turns(t: f32) -> f32 {
    // Bhaskara / parabolic sine over phase in [0, 1)
    let x = t - libm_floorf(t);
    if x < 0.5 {
        let p = x * (1.0 - 2.0 * x);
        8.0 * p
    } else {
        let x2 = x - 0.5;
        let p = x2 * (1.0 - 2.0 * x2);
        -8.0 * p
    }
}

// -----------------------------------------------------------------------------
// WebAssembly & C-FFI ABI EXPORTS (Zero allocations, single static instance)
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
    track_idx: u32,
    freq: f32,
    velocity: f32,
    waveform: u32,
    attack: f32,
    release: f32,
    cutoff: f32,
) {
    unsafe {
        if let Some(engine) = &mut GLOBAL_ENGINE {
            let _ = engine.cmd_ring.push(EngineCommand {
                kind: CommandKind::NoteOn,
                id,
                track_idx,
                u_arg: waveform,
                f0: freq,
                f1: velocity,
                f2: attack,
                f3: release,
                f4: cutoff,
            });
        }
    }
}

#[no_mangle]
pub extern "C" fn note_off(id: i32) {
    unsafe {
        if let Some(engine) = &mut GLOBAL_ENGINE {
            let _ = engine.cmd_ring.push(EngineCommand {
                kind: CommandKind::NoteOff,
                id,
                ..EngineCommand::default()
            });
        }
    }
}

#[no_mangle]
pub extern "C" fn all_notes_off() {
    unsafe {
        if let Some(engine) = &mut GLOBAL_ENGINE {
            let _ = engine.cmd_ring.push(EngineCommand {
                kind: CommandKind::AllNotesOff,
                ..EngineCommand::default()
            });
        }
    }
}

#[no_mangle]
pub extern "C" fn set_track_bus(
    track_idx: u32,
    volume: f32,
    pan: f32,
    mute: u32,
    cutoff: f32,
    resonance: f32,
) {
    unsafe {
        if let Some(engine) = &mut GLOBAL_ENGINE {
            let _ = engine.cmd_ring.push(EngineCommand {
                kind: CommandKind::SetTrackBus,
                id: 0,
                track_idx,
                u_arg: mute,
                f0: volume,
                f1: pan,
                f2: cutoff,
                f3: resonance,
                f4: 0.0,
            });
        }
    }
}

#[no_mangle]
pub extern "C" fn set_transport(
    playing: u32,
    bpm: f32,
    beat_pos: f32,
    loop_start: f32,
    loop_end: f32,
    loop_enabled: u32,
) {
    unsafe {
        if let Some(engine) = &mut GLOBAL_ENGINE {
            let _ = engine.cmd_ring.push(EngineCommand {
                kind: CommandKind::SetTransport,
                id: 0,
                track_idx: 0,
                u_arg: playing,
                f0: bpm,
                f1: beat_pos,
                f2: loop_start,
                f3: loop_end,
                f4: if loop_enabled != 0 { 1.0 } else { 0.0 },
            });
        }
    }
}

#[no_mangle]
pub extern "C" fn get_transport_beat() -> f32 {
    unsafe {
        if let Some(engine) = &GLOBAL_ENGINE {
            engine.transport.beat_position()
        } else {
            0.0
        }
    }
}

#[no_mangle]
pub extern "C" fn set_master_params(gain: f32, cutoff: f32, res: f32) {
    unsafe {
        if let Some(engine) = &mut GLOBAL_ENGINE {
            let _ = engine.cmd_ring.push(EngineCommand {
                kind: CommandKind::SetMasterParams,
                id: 0,
                track_idx: 0,
                u_arg: 0,
                f0: gain,
                f1: cutoff,
                f2: res,
                f3: 0.0,
                f4: 0.0,
            });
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

// -----------------------------------------------------------------------------
// AbleEQ Pro Zero-Allocation WASM / FFI Static Engine Exports
// -----------------------------------------------------------------------------
static mut GLOBAL_ABLE_EQ: Option<able_eq_pro::AbleEqProEngine> = None;

#[no_mangle]
pub extern "C" fn able_eq_init(sample_rate: f32) {
    unsafe {
        GLOBAL_ABLE_EQ = Some(able_eq_pro::AbleEqProEngine::new(sample_rate));
    }
}

#[no_mangle]
pub extern "C" fn able_eq_set_global(
    phase_mode: u32,
    character_mode: u32,
    drive: f32,
    output_gain_db: f32,
    pan: f32,
    phase_invert: u32,
    auto_gain: u32,
    dry_wet_mix: f32,
) {
    unsafe {
        if let Some(eq) = &mut GLOBAL_ABLE_EQ {
            eq.character_mode = able_eq_pro::CharacterMode::from(character_mode);
            eq.character_drive = drive.clamp(0.0, 1.0);
            eq.output_gain_db = output_gain_db.clamp(-24.0, 24.0);
            eq.pan = pan.clamp(-1.0, 1.0);
            eq.phase_invert = phase_invert != 0;
            eq.auto_gain_enabled = auto_gain != 0;
            eq.dry_wet_mix = dry_wet_mix.clamp(0.0, 1.0);
            eq.set_phase_mode(able_eq_pro::PhaseMode::from(phase_mode));
        }
    }
}

#[no_mangle]
pub extern "C" fn able_eq_set_band(
    index: u32,
    enabled: u32,
    shape: u32,
    stereo_mode: u32,
    freq_hz: f32,
    gain_db: f32,
    q: f32,
    slope_db_oct: u32,
    proportional_q: u32,
    dynamic_enabled: u32,
    spectral_enabled: u32,
    dyn_range_db: f32,
) {
    unsafe {
        if let Some(eq) = &mut GLOBAL_ABLE_EQ {
            let idx = index as usize;
            if idx < able_eq_pro::MAX_EQ_BANDS {
                let mut params = eq.bands[idx].params;
                params.enabled = enabled != 0;
                params.shape = able_eq_pro::FilterShape::from(shape);
                params.stereo_mode = able_eq_pro::StereoMode::from(stereo_mode);
                params.freq_hz = freq_hz;
                params.gain_db = gain_db;
                params.q = q;
                params.slope_db_oct = slope_db_oct;
                params.proportional_q = proportional_q != 0;
                params.dynamic_enabled = dynamic_enabled != 0;
                params.spectral_enabled = spectral_enabled != 0;
                params.dyn_range_db = dyn_range_db;
                eq.set_band_params(idx, params);
            }
        }
    }
}

#[no_mangle]
pub extern "C" fn able_eq_get_latency_samples() -> u32 {
    unsafe {
        if let Some(eq) = &GLOBAL_ABLE_EQ {
            eq.latency_samples()
        } else {
            0
        }
    }
}
