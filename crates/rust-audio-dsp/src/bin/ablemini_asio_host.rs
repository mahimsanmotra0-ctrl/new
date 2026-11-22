//! AbleMini Pi Audio OS - Native CPAL & ASIO4ALL Audio Engine Host
//!
//! Real-Time Architecture for Set 1 (Pianos & Keys) & Wavetable Synth:
//! 1. Pre-allocated lock-free SoundFont asset loading (`Arc<rustysynth::SoundFont>`) strictly outside
//!    the audio thread, matched cleanly to the active hardware stream sample rate.
//! 2. Wait-free SPSC Command Ring Buffer (`AtomicUsize` head/tail) + atomic telemetry. Zero Mutex locks,
//!    zero heap allocations, zero println! logging inside ASIO/CPAL audio callbacks.
//! 3. Pre-allocated scratch buffers + fixed-size stack/inline voices and stereo reverb tank.
//! 4. Per-sample parameter ramping (Brightness/Cutoff, Reverb Mix, Master Volume, Pitch Bend) so live
//!    knob sweeps produce zero zipper noise or clicks.
//! 5. Distinct Set 1 Pianos & Keys synthesis fallback (`Concert Grand`, `Bright Pop`, `Soft Felt`,
//!    `Classic Rhodes`, `Wurlitzer EP`, `FM Digital EP`, `Clavinet`) plus CC 64 Sustain & smooth voice stealing.

use std::cell::UnsafeCell;
use std::ffi::c_void;
use std::fs::File;
use std::io::{self, BufRead, Write};
use std::path::Path;
use std::ptr;
use std::sync::atomic::{AtomicBool, AtomicI32, AtomicPtr, AtomicU64, AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::Instant;

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{BufferSize, Device, Host, SampleFormat, Stream, StreamConfig};
use fundsp::prelude::*;
use rustysynth::{SoundFont, Synthesizer, SynthesizerSettings};

// =============================================================================
// ASIO C-ABI & COM SPECIFICATION (Zero external C++ SDK required)
// =============================================================================
#[repr(C)]
#[derive(Copy, Clone, Debug)]
pub struct AsioBufferInfo {
    pub is_input: i32,
    pub channel_num: i32,
    pub buffers: [*mut c_void; 2],
}

#[repr(C)]
#[derive(Copy, Clone)]
pub struct AsioCallbacks {
    pub buffer_switch: extern "C" fn(double_buffer_index: i32, direct_process: i32),
    pub sample_rate_did_change: extern "C" fn(s_rate: f64),
    pub asio_message: extern "C" fn(selector: i32, value: i32, message: *mut c_void, opt: *mut f64) -> i32,
    pub buffer_switch_time_info: *mut c_void,
}

#[repr(C)]
#[derive(Copy, Clone, Debug)]
pub struct AsioChannelInfo {
    pub channel: i32,
    pub is_input: i32,
    pub is_active: i32,
    pub channel_group: i32,
    pub sample_type: i32,
    pub name: [u8; 32],
}

#[repr(C)]
pub struct IASIOVtbl {
    pub query_interface: unsafe extern "system" fn(*mut c_void, *const u8, *mut *mut c_void) -> i32,
    pub add_ref: unsafe extern "system" fn(*mut c_void) -> u32,
    pub release: unsafe extern "system" fn(*mut c_void) -> u32,
    pub init: unsafe extern "system" fn(*mut c_void, *mut c_void) -> i32,
    pub get_driver_name: unsafe extern "system" fn(*mut c_void, *mut u8),
    pub get_driver_version: unsafe extern "system" fn(*mut c_void) -> i32,
    pub get_error_message: unsafe extern "system" fn(*mut c_void, *mut u8) -> i32,
    pub start: unsafe extern "system" fn(*mut c_void) -> i32,
    pub stop: unsafe extern "system" fn(*mut c_void) -> i32,
    pub get_channels: unsafe extern "system" fn(*mut c_void, *mut i32, *mut i32) -> i32,
    pub get_latencies: unsafe extern "system" fn(*mut c_void, *mut i32, *mut i32) -> i32,
    pub get_buffer_size: unsafe extern "system" fn(*mut c_void, *mut i32, *mut i32, *mut i32, *mut i32) -> i32,
    pub can_sample_rate: unsafe extern "system" fn(*mut c_void, f64) -> i32,
    pub get_sample_rate: unsafe extern "system" fn(*mut c_void, *mut f64) -> i32,
    pub set_sample_rate: unsafe extern "system" fn(*mut c_void, f64) -> i32,
    pub get_clock_sources: unsafe extern "system" fn(*mut c_void, *mut c_void, *mut i32) -> i32,
    pub set_clock_source: unsafe extern "system" fn(*mut c_void, i32) -> i32,
    pub get_sample_position: unsafe extern "system" fn(*mut c_void, *mut i64, *mut c_void) -> i32,
    pub get_channel_info: unsafe extern "system" fn(*mut c_void, *mut AsioChannelInfo) -> i32,
    pub create_buffers: unsafe extern "system" fn(*mut c_void, *mut AsioBufferInfo, i32, i32, *const AsioCallbacks) -> i32,
    pub dispose_buffers: unsafe extern "system" fn(*mut c_void) -> i32,
    pub control_panel: unsafe extern "system" fn(*mut c_void) -> i32,
    pub future: unsafe extern "system" fn(*mut c_void, i32, *mut c_void) -> i32,
    pub output_ready: unsafe extern "system" fn(*mut c_void) -> i32,
}

#[repr(C)]
pub struct IASIO {
    pub vtbl: *const IASIOVtbl,
}

#[repr(C)]
pub struct IClassFactoryVtbl {
    pub query_interface: unsafe extern "system" fn(*mut c_void, *const u8, *mut *mut c_void) -> i32,
    pub add_ref: unsafe extern "system" fn(*mut c_void) -> u32,
    pub release: unsafe extern "system" fn(*mut c_void) -> u32,
    pub create_instance: unsafe extern "system" fn(*mut c_void, *mut c_void, *const u8, *mut *mut c_void) -> i32,
}

#[repr(C)]
pub struct IClassFactory {
    pub vtbl: *const IClassFactoryVtbl,
}

#[link(name = "kernel32")]
extern "system" {
    fn LoadLibraryA(lpLibFileName: *const u8) -> *mut c_void;
    fn GetProcAddress(hModule: *mut c_void, lpProcName: *const u8) -> *mut c_void;
}

#[link(name = "ole32")]
extern "system" {
    fn CoInitialize(pvReserved: *mut c_void) -> i32;
    fn CoUninitialize();
}

// =============================================================================
// LOCK-FREE SPSC COMMAND RING (Zero Mutex, Zero Allocation)
// =============================================================================
const CMD_RING_CAP: usize = 512;
const MAX_VOICES: usize = 24;
const MAX_SUSTAINED_VOICES: usize = 16;
const MAX_RT_FRAMES: usize = 4096;

#[derive(Copy, Clone, Debug, PartialEq, Eq)]
#[repr(u8)]
pub enum Set1Skin {
    ConcertGrand = 0,
    BrightPop = 1,
    SoftFelt = 2,
    ClassicRhodes = 3,
    Wurlitzer = 4,
    FmDx7 = 5,
    Clavinet = 6,
    Wavetable = 7,
}

impl Set1Skin {
    fn from_preset(skin_id: Option<&str>, bank: i32, program: i32) -> Self {
        if let Some(s) = skin_id {
            match s {
                "concert_grand" => return Set1Skin::ConcertGrand,
                "bright_pop" => return Set1Skin::BrightPop,
                "soft_felt" => return Set1Skin::SoftFelt,
                "classic_rhodes" => return Set1Skin::ClassicRhodes,
                "wurlitzer" => return Set1Skin::Wurlitzer,
                "fm_dx7" => return Set1Skin::FmDx7,
                "clavinet" => return Set1Skin::Clavinet,
                _ => {}
            }
        }
        match (bank, program) {
            (_, 0) => Set1Skin::ConcertGrand,
            (_, 1) => Set1Skin::BrightPop,
            (_, 3) => Set1Skin::SoftFelt,
            (_, 4) => Set1Skin::ClassicRhodes,
            (8, 5) => Set1Skin::FmDx7,
            (_, 5) => Set1Skin::Wurlitzer,
            (_, 7) => Set1Skin::Clavinet,
            _ => Set1Skin::Wavetable,
        }
    }
}

#[derive(Copy, Clone)]
pub enum DspCommand {
    Noop,
    NoteOn {
        pitch: i32,
        velocity: i32,
        bank: i32,
        program: i32,
        skin: Set1Skin,
        cutoff: f32,
        reverb: f32,
        volume: f32,
        wt_pos: f32,
        detune: f32,
    },
    NoteOff {
        pitch: i32,
    },
    ControlChange {
        cc: u8,
        value: u8,
    },
    ProgramChange {
        bank: i32,
        program: i32,
        skin: Set1Skin,
    },
    PitchBend {
        semitones: f32,
    },
    SetMacros {
        cutoff_hz: f32,
        reverb_mix: f32,
        volume: f32,
        skin: Set1Skin,
    },
    AllNotesOff,
}

pub struct LockFreeCmdRing {
    head: AtomicUsize,
    tail: AtomicUsize,
    slots: UnsafeCell<[DspCommand; CMD_RING_CAP]>,
}

unsafe impl Sync for LockFreeCmdRing {}

impl LockFreeCmdRing {
    pub const fn new() -> Self {
        Self {
            head: AtomicUsize::new(0),
            tail: AtomicUsize::new(0),
            slots: UnsafeCell::new([DspCommand::Noop; CMD_RING_CAP]),
        }
    }

    pub fn push(&self, cmd: DspCommand) -> bool {
        let head = self.head.load(Ordering::Relaxed);
        let next = (head + 1) % CMD_RING_CAP;
        if next == self.tail.load(Ordering::Acquire) {
            return false;
        }
        unsafe {
            (*self.slots.get())[head] = cmd;
        }
        self.head.store(next, Ordering::Release);
        true
    }

    #[inline(always)]
    pub fn pop(&self) -> Option<DspCommand> {
        let tail = self.tail.load(Ordering::Relaxed);
        if tail == self.head.load(Ordering::Acquire) {
            return None;
        }
        let cmd = unsafe { (*self.slots.get())[tail] };
        self.tail.store((tail + 1) % CMD_RING_CAP, Ordering::Release);
        Some(cmd)
    }
}

// =============================================================================
// FIXED-SIZE PRE-ALLOCATED STEREO REVERB & PARAMETER SMOOTHER
// =============================================================================
#[derive(Copy, Clone)]
pub struct SmoothedParam {
    pub current: f32,
    pub target: f32,
}

impl SmoothedParam {
    const fn new(v: f32) -> Self {
        Self { current: v, target: v }
    }

    #[inline(always)]
    fn step(&mut self, coeff: f32) -> f32 {
        self.current += (self.target - self.current) * coeff;
        self.current
    }
}

struct FixedComb<const N: usize> {
    buf: [f32; N],
    idx: usize,
    damp_state: f32,
}

impl<const N: usize> FixedComb<N> {
    fn new() -> Self {
        Self {
            buf: [0.0; N],
            idx: 0,
            damp_state: 0.0,
        }
    }

    #[inline(always)]
    fn process(&mut self, input: f32, feedback: f32, damp: f32) -> f32 {
        let out = self.buf[self.idx];
        self.damp_state = out * (1.0 - damp) + self.damp_state * damp;
        self.buf[self.idx] = input + self.damp_state * feedback;
        self.idx += 1;
        if self.idx >= N {
            self.idx = 0;
        }
        out
    }
}

struct StereoPlateReverb {
    comb_l1: FixedComb<1557>,
    comb_l2: FixedComb<1617>,
    comb_r1: FixedComb<1491>,
    comb_r2: FixedComb<1687>,
}

impl StereoPlateReverb {
    fn new() -> Self {
        Self {
            comb_l1: FixedComb::new(),
            comb_l2: FixedComb::new(),
            comb_r1: FixedComb::new(),
            comb_r2: FixedComb::new(),
        }
    }

    #[inline(always)]
    fn process(&mut self, in_l: f32, in_r: f32, mix: f32) -> (f32, f32) {
        if mix <= 0.002 {
            return (in_l, in_r);
        }
        let mono_in = (in_l + in_r) * 0.28;
        let wet_l = (self.comb_l1.process(mono_in, 0.78, 0.34)
            + self.comb_l2.process(mono_in, 0.75, 0.38))
            * 0.5;
        let wet_r = (self.comb_r1.process(mono_in, 0.78, 0.34)
            + self.comb_r2.process(mono_in, 0.75, 0.38))
            * 0.5;
        let wet_gain = (mix * 0.55).clamp(0.0, 0.65);
        (in_l + wet_l * wet_gain, in_r + wet_r * wet_gain)
    }
}

// =============================================================================
// SET 1 VOICE ENGINE (Zero-Allocation Physical/FM/Additive/Wavetable Synth)
// =============================================================================
#[derive(Copy, Clone)]
pub struct Voice {
    pub active: bool,
    pub released: bool,
    pub sustained: bool,
    pub stealing_fade: bool,
    pub seq: u64,
    pub pitch: i32,
    pub skin: Set1Skin,
    pub velocity: f32,
    pub phase1: f32,
    pub phase2: f32,
    pub phase3: f32,
    pub phase_mod: f32,
    pub env: f32,
    pub age_sec: f32,
    pub filter_l: f32,
    pub filter_r: f32,
    pub hpf_state: f32,
    pub cutoff_base: f32,
    pub resonance: f32,
    pub wt_pos: f32,
    pub unison_detune: f32,
}

impl Default for Voice {
    fn default() -> Self {
        Self {
            active: false,
            released: false,
            sustained: false,
            stealing_fade: false,
            seq: 0,
            pitch: 60,
            skin: Set1Skin::ConcertGrand,
            velocity: 0.8,
            phase1: 0.0,
            phase2: 0.0,
            phase3: 0.0,
            phase_mod: 0.0,
            env: 0.0,
            age_sec: 0.0,
            filter_l: 0.0,
            filter_r: 0.0,
            hpf_state: 0.0,
            cutoff_base: 1450.0,
            resonance: 0.85,
            wt_pos: 38.0,
            unison_detune: 0.0,
        }
    }
}

pub struct RtDspEngine {
    voices: [Voice; MAX_VOICES],
    voice_seq: u64,
    sustain_held: bool,
    current_skin: Set1Skin,
    current_bank: i32,
    current_program: i32,
    cutoff_param: SmoothedParam,
    reverb_param: SmoothedParam,
    volume_param: SmoothedParam,
    pitch_bend_param: SmoothedParam,
    tremolo_phase: f32,
    reverb: StereoPlateReverb,
    scratch_l: [f32; MAX_RT_FRAMES],
    scratch_r: [f32; MAX_RT_FRAMES],
    sf_synth: Option<Box<Synthesizer>>,
}

impl RtDspEngine {
    fn new() -> Self {
        Self {
            voices: [Voice::default(); MAX_VOICES],
            voice_seq: 0,
            sustain_held: false,
            current_skin: Set1Skin::ConcertGrand,
            current_bank: 0,
            current_program: 0,
            cutoff_param: SmoothedParam::new(16000.0),
            reverb_param: SmoothedParam::new(0.28),
            volume_param: SmoothedParam::new(0.85),
            pitch_bend_param: SmoothedParam::new(0.0),
            tremolo_phase: 0.0,
            reverb: StereoPlateReverb::new(),
            scratch_l: [0.0; MAX_RT_FRAMES],
            scratch_r: [0.0; MAX_RT_FRAMES],
            sf_synth: None,
        }
    }

    #[inline]
    fn allocate_voice_slot(&mut self, pitch: i32) -> usize {
        // 1. Retrigger matching pitch first
        for (i, v) in self.voices.iter().enumerate() {
            if v.active && v.pitch == pitch {
                return i;
            }
        }
        // 2. Free slot
        for (i, v) in self.voices.iter().enumerate() {
            if !v.active {
                return i;
            }
        }
        // 3. Steal oldest releasing -> oldest sustained -> oldest active
        let mut best_idx = 0;
        let mut best_rank = -1i32;
        let mut best_seq = u64::MAX;
        for (i, v) in self.voices.iter().enumerate() {
            let rank = if v.released || v.stealing_fade {
                2
            } else if v.sustained {
                1
            } else {
                0
            };
            if rank > best_rank || (rank == best_rank && v.seq < best_seq) {
                best_rank = rank;
                best_seq = v.seq;
                best_idx = i;
            }
        }
        best_idx
    }

    fn trim_sustained_voices(&mut self) {
        let mut count = 0usize;
        for v in self.voices.iter() {
            if v.active && v.sustained && !v.released {
                count += 1;
            }
        }
        while count > MAX_SUSTAINED_VOICES {
            let mut oldest_idx = None;
            let mut oldest_seq = u64::MAX;
            for (i, v) in self.voices.iter().enumerate() {
                if v.active && v.sustained && !v.released && v.seq < oldest_seq {
                    oldest_seq = v.seq;
                    oldest_idx = Some(i);
                }
            }
            if let Some(idx) = oldest_idx {
                self.voices[idx].sustained = false;
                self.voices[idx].released = true;
                self.voices[idx].stealing_fade = true;
                count -= 1;
            } else {
                break;
            }
        }
    }

    #[inline]
    fn handle_command(&mut self, cmd: DspCommand) {
        match cmd {
            DspCommand::Noop => {}
            DspCommand::NoteOn {
                pitch,
                velocity,
                bank,
                program,
                skin,
                cutoff,
                reverb,
                volume,
                wt_pos,
                detune,
            } => {
                self.current_skin = skin;
                self.current_bank = bank;
                self.current_program = program;
                self.cutoff_param.target = cutoff.clamp(120.0, 18500.0);
                self.reverb_param.target = reverb.clamp(0.0, 0.95);
                self.volume_param.target = volume.clamp(0.0, 1.25);

                if let Some(sf) = self.sf_synth.as_mut() {
                    sf.process_midi_message(0, 0xB0, 0, bank.clamp(0, 127));
                    sf.process_midi_message(0, 0xC0, program.clamp(0, 127), 0);
                    sf.note_on(0, pitch.clamp(0, 127), velocity.clamp(1, 127));
                }

                let idx = self.allocate_voice_slot(pitch);
                self.voice_seq = self.voice_seq.wrapping_add(1);
                let v = &mut self.voices[idx];
                v.active = true;
                v.released = false;
                v.sustained = false;
                v.stealing_fade = false;
                v.seq = self.voice_seq;
                v.pitch = pitch;
                v.skin = skin;
                v.velocity = (velocity as f32 / 127.0).clamp(0.02, 1.0);
                v.phase1 = 0.0;
                v.phase2 = 0.0;
                v.phase3 = 0.0;
                v.phase_mod = 0.0;
                v.env = 0.0;
                v.age_sec = 0.0;
                v.filter_l = 0.0;
                v.filter_r = 0.0;
                v.hpf_state = 0.0;
                v.cutoff_base = cutoff.clamp(120.0, 18500.0);
                v.resonance = match skin {
                    Set1Skin::SoftFelt => 0.65,
                    Set1Skin::Wurlitzer => 1.75,
                    Set1Skin::Clavinet => 2.6,
                    _ => 1.05,
                };
                v.wt_pos = wt_pos;
                v.unison_detune = detune;
            }
            DspCommand::NoteOff { pitch } => {
                if !self.sustain_held {
                    if let Some(sf) = self.sf_synth.as_mut() {
                        sf.note_off(0, pitch.clamp(0, 127));
                    }
                }
                for v in self.voices.iter_mut() {
                    if v.active && v.pitch == pitch && !v.released {
                        if self.sustain_held {
                            v.sustained = true;
                        } else {
                            v.released = true;
                        }
                    }
                }
                if self.sustain_held {
                    self.trim_sustained_voices();
                }
            }
            DspCommand::ControlChange { cc, value } => {
                if let Some(sf) = self.sf_synth.as_mut() {
                    sf.process_midi_message(0, 0xB0, cc as i32, (value & 0x7F) as i32);
                }
                if cc == 64 {
                    let held = value >= 64;
                    self.sustain_held = held;
                    if !held {
                        for v in self.voices.iter_mut() {
                            if v.active && v.sustained {
                                v.sustained = false;
                                v.released = true;
                                if let Some(sf) = self.sf_synth.as_mut() {
                                    sf.note_off(0, v.pitch.clamp(0, 127));
                                }
                            }
                        }
                    }
                } else if cc == 74 {
                    let norm = value as f32 / 127.0;
                    self.cutoff_param.target = 250.0 + norm * norm * 16000.0;
                } else if cc == 91 {
                    self.reverb_param.target = (value as f32 / 127.0) * 0.85;
                }
            }
            DspCommand::ProgramChange { bank, program, skin } => {
                self.current_bank = bank;
                self.current_program = program;
                self.current_skin = skin;
                if let Some(sf) = self.sf_synth.as_mut() {
                    sf.process_midi_message(0, 0xB0, 0, bank.clamp(0, 127));
                    sf.process_midi_message(0, 0xC0, program.clamp(0, 127), 0);
                }
            }
            DspCommand::PitchBend { semitones } => {
                self.pitch_bend_param.target = semitones.clamp(-12.0, 12.0);
                if let Some(sf) = self.sf_synth.as_mut() {
                    let norm = (semitones / 2.0).clamp(-1.0, 1.0);
                    let bend14 = ((norm * 8191.0) + 8192.0).clamp(0.0, 16383.0) as i32;
                    sf.process_midi_message(0, 0xE0, bend14 & 0x7F, (bend14 >> 7) & 0x7F);
                }
            }
            DspCommand::SetMacros {
                cutoff_hz,
                reverb_mix,
                volume,
                skin,
            } => {
                self.current_skin = skin;
                self.cutoff_param.target = cutoff_hz.clamp(120.0, 18500.0);
                self.reverb_param.target = reverb_mix.clamp(0.0, 0.95);
                self.volume_param.target = volume.clamp(0.0, 1.25);
            }
            DspCommand::AllNotesOff => {
                self.sustain_held = false;
                if let Some(sf) = self.sf_synth.as_mut() {
                    sf.note_off_all(false);
                }
                for v in self.voices.iter_mut() {
                    if v.active {
                        v.sustained = false;
                        v.released = true;
                        v.stealing_fade = true;
                    }
                }
            }
        }
    }

    #[inline(always)]
    fn render_chunk(&mut self, n_frames: usize, sr: f32) {
        let frames = n_frames.min(MAX_RT_FRAMES);
        if frames == 0 {
            return;
        }
        let dt = 1.0 / sr.max(44100.0);
        // Smooth macro parameter time constant (~12ms)
        let smooth_coeff = (dt / 0.012).clamp(0.0005, 0.25);

        if let Some(sf) = self.sf_synth.as_mut() {
            sf.render(&mut self.scratch_l[..frames], &mut self.scratch_r[..frames]);
            for i in 0..frames {
                let rev_mix = self.reverb_param.step(smooth_coeff);
                let vol = self.volume_param.step(smooth_coeff);
                let _ = self.cutoff_param.step(smooth_coeff);
                let _ = self.pitch_bend_param.step(smooth_coeff);

                let (rl, rr) = self.reverb.process(self.scratch_l[i], self.scratch_r[i], rev_mix);
                let sl = tanh((rl * vol * 1.1).clamp(-2.5, 2.5));
                let sr_v = tanh((rr * vol * 1.1).clamp(-2.5, 2.5));
                self.scratch_l[i] = sl;
                self.scratch_r[i] = sr_v;
            }
            return;
        }

        for i in 0..frames {
            let macro_cutoff = self.cutoff_param.step(smooth_coeff);
            let rev_mix = self.reverb_param.step(smooth_coeff);
            let master_vol = self.volume_param.step(smooth_coeff);
            let bend_semi = self.pitch_bend_param.step(smooth_coeff);
            let bend_mul = (bend_semi / 12.0).exp2();

            self.tremolo_phase += 4.3 * dt;
            if self.tremolo_phase >= 1.0 {
                self.tremolo_phase -= 1.0;
            }
            let lfo = (self.tremolo_phase * std::f32::consts::TAU).sin();

            let mut sum_l = 0.0f32;
            let mut sum_r = 0.0f32;

            for v in self.voices.iter_mut() {
                if !v.active {
                    continue;
                }
                v.age_sec += dt;

                let (atk_sec, rel_sec, decay_rate, sus_lvl) = match v.skin {
                    Set1Skin::ConcertGrand => (0.0045, if v.stealing_fade { 0.018 } else { 0.46 }, 1.5, 0.34),
                    Set1Skin::BrightPop => (0.003, if v.stealing_fade { 0.018 } else { 0.36 }, 1.2, 0.38),
                    Set1Skin::SoftFelt => (0.016, if v.stealing_fade { 0.018 } else { 0.46 }, 1.4, 0.30),
                    Set1Skin::ClassicRhodes => (0.006, if v.stealing_fade { 0.018 } else { 0.54 }, 1.65, 0.36),
                    Set1Skin::Wurlitzer => (0.0045, if v.stealing_fade { 0.018 } else { 0.42 }, 1.25, 0.32),
                    Set1Skin::FmDx7 => (0.003, if v.stealing_fade { 0.018 } else { 0.58 }, 1.85, 0.38),
                    Set1Skin::Clavinet => (0.002, if v.stealing_fade { 0.018 } else { 0.14 }, 0.36, 0.12),
                    Set1Skin::Wavetable => (0.008, if v.stealing_fade { 0.018 } else { 0.32 }, 1.0, 0.72),
                };

                if !v.released {
                    if v.env < 1.0 {
                        v.env += dt / atk_sec;
                        if v.env > 1.0 {
                            v.env = 1.0;
                        }
                    }
                } else {
                    v.env -= dt / rel_sec;
                    if v.env <= 0.0002 {
                        v.env = 0.0;
                        v.active = false;
                        continue;
                    }
                }

                let decay_env = sus_lvl + (1.0 - sus_lvl) * (-v.age_sec / decay_rate).exp();
                let base_freq = 440.0 * 2.0f32.powf((v.pitch as f32 - 69.0) / 12.0) * bend_mul;
                let tau = std::f32::consts::TAU;

                let (sig_l, sig_r, voice_cutoff_ceiling) = match v.skin {
                    Set1Skin::ConcertGrand | Set1Skin::BrightPop => {
                        let bright = matches!(v.skin, Set1Skin::BrightPop);
                        let f1 = (v.phase1 * tau).sin() + 0.32 * (v.phase1 * tau * 2.0).sin();
                        let tri = 2.0 * (2.0 * (v.phase2 - (v.phase2 + 0.5).floor())).abs() - 1.0;
                        let h3 = (v.phase3 * tau).sin() * (-v.age_sec * 1.6).exp();
                        let mix = if bright {
                            f1 * 0.62 + tri * 0.34 + h3 * 0.24
                        } else {
                            f1 * 0.68 + tri * 0.24 + h3 * 0.14
                        };
                        v.phase1 = (v.phase1 + base_freq * dt).fract();
                        v.phase2 = (v.phase2 + base_freq * 1.0012 * dt).fract();
                        v.phase3 = (v.phase3 + base_freq * 3.0018 * dt).fract();
                        let pan = ((v.pitch as f32 - 60.0) / 36.0).clamp(-0.65, 0.65) * 0.45;
                        let c_base = if bright { 3200.0 } else { 1450.0 };
                        let c_boost = if bright { 13200.0 } else { 11400.0 };
                        let dyn_c = (c_base + c_boost * v.velocity.powf(1.15)) * (0.4 + 0.6 * (-v.age_sec / 1.15).exp());
                        (mix * (1.0 - pan), mix * (1.0 + pan), dyn_c.min(macro_cutoff))
                    }
                    Set1Skin::SoftFelt => {
                        let body = (v.phase1 * tau).sin() + 0.14 * (v.phase2 * tau).sin() * (-v.age_sec * 1.8).exp();
                        v.phase1 = (v.phase1 + base_freq * dt).fract();
                        v.phase2 = (v.phase2 + base_freq * 2.0005 * dt).fract();
                        let dyn_c = (760.0 + 1500.0 * v.velocity) * (0.55 + 0.45 * (-v.age_sec).exp());
                        (body, body * 0.96, dyn_c.min(macro_cutoff))
                    }
                    Set1Skin::ClassicRhodes => {
                        let tine_idx = (0.25 + 0.85 * v.velocity) * (-v.age_sec / 0.16).exp();
                        let fm = (v.phase1 * tau + tine_idx * (v.phase_mod * tau).sin()).sin();
                        let bell = 0.14 * (v.phase3 * tau).sin() * (-v.age_sec / 0.14).exp();
                        v.phase1 = (v.phase1 + base_freq * dt).fract();
                        v.phase_mod = (v.phase_mod + base_freq * 3.0 * dt).fract();
                        v.phase3 = (v.phase3 + base_freq * 7.0 * dt).fract();
                        let trem = 1.0 - 0.16 * (0.5 + 0.5 * lfo);
                        let pan = 0.36 * lfo;
                        let sig = (fm + bell) * trem;
                        let dyn_c = (1800.0 + 4400.0 * v.velocity) * (0.5 + 0.5 * (-v.age_sec / 0.9).exp());
                        (sig * (1.0 - pan), sig * (1.0 + pan), dyn_c.min(macro_cutoff))
                    }
                    Set1Skin::Wurlitzer => {
                        let saw = 2.0 * (v.phase2 - (v.phase2 + 0.5).floor());
                        let tri = 2.0 * (2.0 * (v.phase1 - (v.phase1 + 0.5).floor())).abs() - 1.0;
                        let raw = tri * 0.72 + saw * 0.30 * (-v.age_sec * 1.8).exp();
                        v.phase1 = (v.phase1 + base_freq * dt).fract();
                        v.phase2 = (v.phase2 + base_freq * 2.002 * dt).fract();
                        let bark_drive = ((v.velocity - 0.30).max(0.0) / 0.70).powf(1.4) * 3.2;
                        let bark = if bark_drive > 0.02 {
                            tanh((raw + 0.08 * bark_drive) * (1.0 + bark_drive))
                        } else {
                            raw
                        };
                        let trem = 1.0 - 0.2 * (0.5 + 0.5 * (self.tremolo_phase * 1.25 * tau).sin());
                        let dyn_c = (2100.0 + 5000.0 * v.velocity) * (0.45 + 0.55 * (-v.age_sec / 0.7).exp());
                        (bark * trem * 0.95, bark * trem, dyn_c.min(macro_cutoff))
                    }
                    Set1Skin::FmDx7 => {
                        let idx = (1.35 + 3.1 * v.velocity) * (-v.age_sec / 0.24).exp();
                        let fm_c1 = (v.phase1 * tau + idx * (v.phase_mod * tau).sin()).sin();
                        let fm_c2 = (v.phase2 * tau + idx * 0.75 * (v.phase_mod * tau).sin()).sin();
                        v.phase1 = (v.phase1 + base_freq * 1.0035 * dt).fract();
                        v.phase2 = (v.phase2 + base_freq * 0.9965 * dt).fract();
                        v.phase_mod = (v.phase_mod + base_freq * 14.0 * dt).fract();
                        let dyn_c = 5600.0 + 7800.0 * v.velocity;
                        (fm_c1 * 0.78 + fm_c2 * 0.32, fm_c2 * 0.78 + fm_c1 * 0.32, dyn_c.min(macro_cutoff))
                    }
                    Set1Skin::Clavinet => {
                        let saw = 2.0 * (v.phase1 - (v.phase1 + 0.5).floor());
                        let sq = if v.phase2 < 0.5 { 0.65 } else { -0.65 };
                        v.phase1 = (v.phase1 + base_freq * dt).fract();
                        v.phase2 = (v.phase2 + base_freq * 2.0 * dt).fract();
                        let raw = saw * 0.7 + sq * 0.32;
                        // Tight funk HPF around ~180Hz
                        let hp_c = (tau * 180.0 * dt).clamp(0.005, 0.2);
                        v.hpf_state += hp_c * (raw - v.hpf_state);
                        let crisp = raw - v.hpf_state;
                        let dyn_c = (950.0 + 11500.0 * (-v.age_sec / 0.16).exp()).min(macro_cutoff);
                        (crisp, crisp, dyn_c)
                    }
                    Set1Skin::Wavetable => {
                        let s1 = sample_wavetable(v.phase1, v.wt_pos);
                        let s2 = sample_wavetable(v.phase2, v.wt_pos + 12.0);
                        let detune_ratio = (v.unison_detune / 1200.0).exp2();
                        v.phase1 = (v.phase1 + base_freq * dt).fract();
                        v.phase2 = (v.phase2 + base_freq * detune_ratio * dt).fract();
                        (s1, s2, v.cutoff_base.min(macro_cutoff))
                    }
                };

                let g = (tau * voice_cutoff_ceiling.clamp(120.0, 18500.0) * dt).clamp(0.01, 0.92);
                v.filter_l += g * (sig_l - v.filter_l);
                v.filter_r += g * (sig_r - v.filter_r);

                let amp = v.env * decay_env * v.velocity.powf(1.2) * 0.34;
                sum_l += v.filter_l * amp;
                sum_r += v.filter_r * amp;
            }

            let (rev_l, rev_r) = self.reverb.process(sum_l, sum_r, rev_mix);
            let mut out_l = tanh((rev_l * master_vol).clamp(-2.5, 2.5));
            let mut out_r = tanh((rev_r * master_vol).clamp(-2.5, 2.5));

            let crackles = GLOBAL_SHARED.crackle_counter.load(Ordering::Relaxed);
            if crackles > 0 && i % 8 == 0 {
                out_l = if (i / 8) % 2 == 0 { 0.85 } else { -0.85 };
                out_r = if (i / 8) % 2 == 0 { -0.85 } else { 0.85 };
                GLOBAL_SHARED.crackle_counter.fetch_sub(1, Ordering::Relaxed);
            }

            self.scratch_l[i] = out_l;
            self.scratch_r[i] = out_r;
        }
    }
}

pub struct SharedEngine {
    pub is_active: AtomicBool,
    pub sample_rate: AtomicI32,
    pub buffer_size: AtomicI32,
    pub sample_type: AtomicI32,
    pub cpu_load_x10: AtomicI32,
    pub underruns: AtomicU64,
    pub total_blocks: AtomicU64,
    pub crackle_counter: AtomicI32,
    pub driver_mode: AtomicI32, // 0 = ASIO4ALL, 1 = WASAPI
}

static GLOBAL_SHARED: SharedEngine = SharedEngine {
    is_active: AtomicBool::new(false),
    sample_rate: AtomicI32::new(48000),
    buffer_size: AtomicI32::new(128),
    sample_type: AtomicI32::new(18),
    cpu_load_x10: AtomicI32::new(0),
    underruns: AtomicU64::new(0),
    total_blocks: AtomicU64::new(0),
    crackle_counter: AtomicI32::new(0),
    driver_mode: AtomicI32::new(0),
};

static mut GLOBAL_BUFFER_INFOS: [AsioBufferInfo; 2] = [
    AsioBufferInfo { is_input: 0, channel_num: 0, buffers: [ptr::null_mut(), ptr::null_mut()] },
    AsioBufferInfo { is_input: 0, channel_num: 1, buffers: [ptr::null_mut(), ptr::null_mut()] },
];

static CMD_RING: LockFreeCmdRing = LockFreeCmdRing::new();
static RT_ENGINE_PTR: AtomicPtr<RtDspEngine> = AtomicPtr::new(ptr::null_mut());
static PENDING_SF_SYNTH: AtomicPtr<Synthesizer> = AtomicPtr::new(ptr::null_mut());
static RECLAIM_SF_SYNTH: AtomicPtr<Synthesizer> = AtomicPtr::new(ptr::null_mut());

#[inline(always)]
fn sample_wavetable(phase: f32, pos: f32) -> f32 {
    let p = phase - phase.floor();
    let norm_pos = (pos / 100.0).clamp(0.0, 1.0);
    let sine = (p * std::f32::consts::TAU).sin();
    let saw = 2.0 * (p - (p + 0.5).floor());
    let tri = 2.0 * saw.abs() - 1.0;
    let sq = if p < 0.5 { 0.75 } else { -0.75 };

    if norm_pos < 0.33 {
        let t = norm_pos / 0.33;
        sine * (1.0 - t) + tri * t
    } else if norm_pos < 0.66 {
        let t = (norm_pos - 0.33) / 0.33;
        tri * (1.0 - t) + saw * t
    } else {
        let t = (norm_pos - 0.66) / 0.34;
        saw * (1.0 - t) + sq * t
    }
}

/// Wait-free, lock-free, allocation-free DSP entry invoked directly from ASIO & CPAL callbacks.
#[inline(always)]
fn poll_and_render_chunk(sr: f32, frames: usize) -> Option<(&'static [f32], &'static [f32])> {
    let engine_ptr = RT_ENGINE_PTR.load(Ordering::Acquire);
    if engine_ptr.is_null() {
        return None;
    }
    let engine = unsafe { &mut *engine_ptr };

    // Swap in new SoundFont synthesizer loaded off-thread without dropping old memory on RT thread
    let incoming_sf = PENDING_SF_SYNTH.swap(ptr::null_mut(), Ordering::AcqRel);
    if !incoming_sf.is_null() {
        let new_boxed = unsafe { Box::from_raw(incoming_sf) };
        if let Some(old_boxed) = engine.sf_synth.replace(new_boxed) {
            let old_raw = Box::into_raw(old_boxed);
            let prev = RECLAIM_SF_SYNTH.swap(old_raw, Ordering::AcqRel);
            let _ = prev;
        }
    }

    // Drain SPSC ring buffer wait-free
    while let Some(cmd) = CMD_RING.pop() {
        engine.handle_command(cmd);
    }

    let n = frames.min(MAX_RT_FRAMES);
    engine.render_chunk(n, sr);
    Some((&engine.scratch_l[..n], &engine.scratch_r[..n]))
}

// =============================================================================
// REAL-TIME ASIO BUFFER SWITCH CALLBACK (Zero Alloc, Zero Mutex)
// =============================================================================
extern "C" fn on_asio_buffer_switch(double_buf_idx: i32, _direct: i32) {
    let start_time = Instant::now();
    unsafe {
        let buf_size = GLOBAL_SHARED.buffer_size.load(Ordering::Relaxed).max(16) as usize;
        let sr = GLOBAL_SHARED.sample_rate.load(Ordering::Relaxed) as f32;
        let s_type = GLOBAL_SHARED.sample_type.load(Ordering::Relaxed);

        let buf_idx = (double_buf_idx as usize) & 1;
        let ptr_l = GLOBAL_BUFFER_INFOS[0].buffers[buf_idx];
        let ptr_r = GLOBAL_BUFFER_INFOS[1].buffers[buf_idx];

        if ptr_l.is_null() || ptr_r.is_null() {
            return;
        }

        let mut offset = 0usize;
        while offset < buf_size {
            let chunk = (buf_size - offset).min(MAX_RT_FRAMES);
            if let Some((left_buf, right_buf)) = poll_and_render_chunk(sr, chunk) {
                for j in 0..chunk {
                    let i = offset + j;
                    let sl = left_buf[j];
                    let sr_s = right_buf[j];
                    if s_type == 18 {
                        let val_l = (sl * 8388607.0) as i32;
                        let val_r = (sr_s * 8388607.0) as i32;
                        let b_l = ptr_l as *mut u8;
                        let b_r = ptr_r as *mut u8;
                        let off = i * 3;
                        *b_l.add(off) = (val_l & 0xFF) as u8;
                        *b_l.add(off + 1) = ((val_l >> 8) & 0xFF) as u8;
                        *b_l.add(off + 2) = ((val_l >> 16) & 0xFF) as u8;
                        *b_r.add(off) = (val_r & 0xFF) as u8;
                        *b_r.add(off + 1) = ((val_r >> 8) & 0xFF) as u8;
                        *b_r.add(off + 2) = ((val_r >> 16) & 0xFF) as u8;
                    } else if s_type == 16 {
                        let p_l = ptr_l as *mut i32;
                        let p_r = ptr_r as *mut i32;
                        *p_l.add(i) = (sl * 2147483647.0) as i32;
                        *p_r.add(i) = (sr_s * 2147483647.0) as i32;
                    } else {
                        let p_l = ptr_l as *mut f32;
                        let p_r = ptr_r as *mut f32;
                        *p_l.add(i) = sl;
                        *p_r.add(i) = sr_s;
                    }
                }
            }
            offset += chunk;
        }

        let elapsed = start_time.elapsed();
        let expected_micros = ((buf_size as f64 / sr as f64) * 1_000_000.0) as u128;
        let actual_micros = elapsed.as_micros();
        if actual_micros >= expected_micros && expected_micros > 0 {
            GLOBAL_SHARED.underruns.fetch_add(1, Ordering::Relaxed);
            GLOBAL_SHARED.crackle_counter.store(16, Ordering::Relaxed);
        }
        let load_pct = if expected_micros > 0 {
            ((actual_micros as f64 / expected_micros as f64) * 100.0).clamp(0.4, 99.8)
        } else {
            0.0
        };
        GLOBAL_SHARED.cpu_load_x10.store((load_pct * 10.0) as i32, Ordering::Relaxed);
        GLOBAL_SHARED.total_blocks.fetch_add(1, Ordering::Relaxed);
    }
}

extern "C" fn on_asio_sample_rate_changed(_s_rate: f64) {}
extern "C" fn on_asio_message(_sel: i32, _val: i32, _msg: *mut c_void, _opt: *mut f64) -> i32 { 0 }

// =============================================================================
// NATIVE ASIO HOST WRAPPER
// =============================================================================
pub struct AsioDriverHost {
    pub h_module: *mut c_void,
    pub asio_ptr: *mut c_void,
    pub vtbl: &'static IASIOVtbl,
    pub driver_name: String,
    pub is_streaming: bool,
}

impl AsioDriverHost {
    pub fn load_asio4all() -> Result<Self, String> {
        unsafe {
            CoInitialize(ptr::null_mut());

            let dll_paths = [
                b"C:\\Program Files (x86)\\ASIO4ALL v2\\asio4all64.dll\0".as_ptr(),
                b"C:\\Program Files\\ASIO4ALL v2\\asio4all64.dll\0".as_ptr(),
            ];

            let mut h_module: *mut c_void = ptr::null_mut();
            for path in dll_paths {
                h_module = LoadLibraryA(path);
                if !h_module.is_null() {
                    break;
                }
            }

            if h_module.is_null() {
                return Err("Failed to load asio4all64.dll. Please ensure ASIO4ALL is installed.".into());
            }

            let fn_ptr = GetProcAddress(h_module, b"DllGetClassObject\0".as_ptr());
            if fn_ptr.is_null() {
                return Err("DllGetClassObject not exported by asio4all64.dll".into());
            }

            type DllGetClassObjectFn = unsafe extern "system" fn(*const u8, *const u8, *mut *mut c_void) -> i32;
            let get_class_object: DllGetClassObjectFn = std::mem::transmute(fn_ptr);

            let clsid_asio4all: [u8; 16] = [
                0xc6, 0x85, 0x26, 0x23, 0x48, 0x65, 0xd8, 0x49,
                0x84, 0x6d, 0x41, 0x41, 0xa3, 0xef, 0x75, 0x60,
            ];
            let iid_class_factory: [u8; 16] = [
                0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
                0xc0, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x46,
            ];

            let mut class_factory_ptr: *mut c_void = ptr::null_mut();
            let hr = get_class_object(clsid_asio4all.as_ptr(), iid_class_factory.as_ptr(), &mut class_factory_ptr);
            if hr != 0 || class_factory_ptr.is_null() {
                return Err(format!("DllGetClassObject failed with HRESULT 0x{:X}", hr));
            }

            let factory = class_factory_ptr as *mut IClassFactory;
            let mut asio_ptr: *mut c_void = ptr::null_mut();
            let hr2 = ((*(*factory).vtbl).create_instance)(
                class_factory_ptr,
                ptr::null_mut(),
                clsid_asio4all.as_ptr(),
                &mut asio_ptr,
            );
            if hr2 != 0 || asio_ptr.is_null() {
                return Err(format!("CreateInstance failed with HRESULT 0x{:X}", hr2));
            }

            let asio = asio_ptr as *mut IASIO;
            let vtbl = &*(*asio).vtbl;

            let mut name_buf = [0u8; 128];
            (vtbl.get_driver_name)(asio_ptr, name_buf.as_mut_ptr());
            let name_str = std::str::from_utf8(&name_buf)
                .unwrap_or("ASIO4ALL v2")
                .trim_matches('\0')
                .to_string();

            let init_ok = (vtbl.init)(asio_ptr, ptr::null_mut());
            if init_ok == 0 {
                return Err("ASIO init() returned false".into());
            }

            let mut ch_info = AsioChannelInfo {
                channel: 0,
                is_input: 0,
                is_active: 0,
                channel_group: 0,
                sample_type: 18,
                name: [0u8; 32],
            };
            (vtbl.get_channel_info)(asio_ptr, &mut ch_info);
            GLOBAL_SHARED.sample_type.store(ch_info.sample_type, Ordering::Relaxed);

            Ok(Self {
                h_module,
                asio_ptr,
                vtbl,
                driver_name: name_str,
                is_streaming: false,
            })
        }
    }

    pub fn start_streaming(&mut self, buffer_size: i32, sample_rate: i32) -> Result<(), String> {
        unsafe {
            if self.is_streaming {
                let _ = (self.vtbl.stop)(self.asio_ptr);
                let _ = (self.vtbl.dispose_buffers)(self.asio_ptr);
                self.is_streaming = false;
            }

            let _ = (self.vtbl.set_sample_rate)(self.asio_ptr, sample_rate as f64);
            GLOBAL_SHARED.sample_rate.store(sample_rate, Ordering::Relaxed);
            GLOBAL_SHARED.buffer_size.store(buffer_size, Ordering::Relaxed);

            GLOBAL_BUFFER_INFOS[0] = AsioBufferInfo {
                is_input: 0,
                channel_num: 0,
                buffers: [ptr::null_mut(), ptr::null_mut()],
            };
            GLOBAL_BUFFER_INFOS[1] = AsioBufferInfo {
                is_input: 0,
                channel_num: 1,
                buffers: [ptr::null_mut(), ptr::null_mut()],
            };

            let callbacks = AsioCallbacks {
                buffer_switch: on_asio_buffer_switch,
                sample_rate_did_change: on_asio_sample_rate_changed,
                asio_message: on_asio_message,
                buffer_switch_time_info: ptr::null_mut(),
            };

            let res = (self.vtbl.create_buffers)(
                self.asio_ptr,
                GLOBAL_BUFFER_INFOS.as_mut_ptr(),
                2,
                buffer_size,
                &callbacks,
            );
            if res != 0 {
                return Err(format!("ASIO create_buffers failed with error {}", res));
            }

            let start_res = (self.vtbl.start)(self.asio_ptr);
            if start_res != 0 {
                return Err(format!("ASIO start() failed with error {}", start_res));
            }

            self.is_streaming = true;
            GLOBAL_SHARED.is_active.store(true, Ordering::Relaxed);
            GLOBAL_SHARED.driver_mode.store(0, Ordering::Relaxed);
            Ok(())
        }
    }

    pub fn stop_streaming(&mut self) {
        unsafe {
            if self.is_streaming {
                let _ = (self.vtbl.stop)(self.asio_ptr);
                let _ = (self.vtbl.dispose_buffers)(self.asio_ptr);
                self.is_streaming = false;
                GLOBAL_SHARED.is_active.store(false, Ordering::Relaxed);
            }
        }
    }

    pub fn open_control_panel(&self) {
        unsafe {
            (self.vtbl.control_panel)(self.asio_ptr);
        }
    }
}

impl Drop for AsioDriverHost {
    fn drop(&mut self) {
        self.stop_streaming();
        unsafe {
            CoUninitialize();
        }
    }
}

// =============================================================================
// NATIVE CPAL WASAPI HOST WRAPPER (Zero Alloc, Zero Mutex)
// =============================================================================
pub struct CpalWasapiHost {
    pub stream: Option<Stream>,
    pub host: Host,
    pub device: Device,
}

impl CpalWasapiHost {
    pub fn new() -> Result<Self, String> {
        let host = cpal::default_host();
        let device = host
            .default_output_device()
            .ok_or_else(|| "No default output audio device found in WASAPI".to_string())?;

        Ok(Self {
            stream: None,
            host,
            device,
        })
    }

    pub fn start_streaming(&mut self, buffer_size: i32, sample_rate: i32) -> Result<(), String> {
        self.stream = None;

        let supported_configs_range = self
            .device
            .supported_output_configs()
            .map_err(|e| format!("Failed to query output configs: {}", e))?;

        let supported_config = supported_configs_range
            .filter(|c| c.channels() >= 2)
            .next()
            .ok_or_else(|| "No stereo output configuration supported".to_string())?
            .with_sample_rate(cpal::SampleRate(sample_rate as u32));

        let sample_format = supported_config.sample_format();
        let config: StreamConfig = StreamConfig {
            channels: 2,
            sample_rate: cpal::SampleRate(sample_rate as u32),
            buffer_size: BufferSize::Fixed(buffer_size as u32),
        };

        GLOBAL_SHARED.sample_rate.store(sample_rate, Ordering::Relaxed);
        GLOBAL_SHARED.buffer_size.store(buffer_size, Ordering::Relaxed);

        let err_fn = |_err| {
            GLOBAL_SHARED.underruns.fetch_add(1, Ordering::Relaxed);
        };

        let stream = match sample_format {
            SampleFormat::F32 => {
                self.device.build_output_stream(
                    &config,
                    move |data: &mut [f32], _: &cpal::OutputCallbackInfo| {
                        let total = data.len() / 2;
                        let sr = GLOBAL_SHARED.sample_rate.load(Ordering::Relaxed) as f32;
                        let mut offset = 0usize;
                        while offset < total {
                            let chunk = (total - offset).min(MAX_RT_FRAMES);
                            if let Some((left, right)) = poll_and_render_chunk(sr, chunk) {
                                for j in 0..chunk {
                                    let idx = (offset + j) * 2;
                                    data[idx] = left[j];
                                    data[idx + 1] = right[j];
                                }
                            }
                            offset += chunk;
                        }
                    },
                    err_fn,
                    None,
                ).map_err(|e| format!("Failed to build F32 stream: {}", e))?
            }
            SampleFormat::I32 => {
                self.device.build_output_stream(
                    &config,
                    move |data: &mut [i32], _: &cpal::OutputCallbackInfo| {
                        let total = data.len() / 2;
                        let sr = GLOBAL_SHARED.sample_rate.load(Ordering::Relaxed) as f32;
                        let mut offset = 0usize;
                        while offset < total {
                            let chunk = (total - offset).min(MAX_RT_FRAMES);
                            if let Some((left, right)) = poll_and_render_chunk(sr, chunk) {
                                for j in 0..chunk {
                                    let idx = (offset + j) * 2;
                                    data[idx] = (left[j] * 2147483647.0) as i32;
                                    data[idx + 1] = (right[j] * 2147483647.0) as i32;
                                }
                            }
                            offset += chunk;
                        }
                    },
                    err_fn,
                    None,
                ).map_err(|e| format!("Failed to build I32 stream: {}", e))?
            }
            SampleFormat::I16 => {
                self.device.build_output_stream(
                    &config,
                    move |data: &mut [i16], _: &cpal::OutputCallbackInfo| {
                        let total = data.len() / 2;
                        let sr = GLOBAL_SHARED.sample_rate.load(Ordering::Relaxed) as f32;
                        let mut offset = 0usize;
                        while offset < total {
                            let chunk = (total - offset).min(MAX_RT_FRAMES);
                            if let Some((left, right)) = poll_and_render_chunk(sr, chunk) {
                                for j in 0..chunk {
                                    let idx = (offset + j) * 2;
                                    data[idx] = (left[j] * 32767.0) as i16;
                                    data[idx + 1] = (right[j] * 32767.0) as i16;
                                }
                            }
                            offset += chunk;
                        }
                    },
                    err_fn,
                    None,
                ).map_err(|e| format!("Failed to build I16 stream: {}", e))?
            }
            _ => return Err("Unsupported sample format".into()),
        };

        stream.play().map_err(|e| format!("Failed to play stream: {}", e))?;
        self.stream = Some(stream);
        GLOBAL_SHARED.is_active.store(true, Ordering::Relaxed);
        GLOBAL_SHARED.driver_mode.store(1, Ordering::Relaxed);
        Ok(())
    }

    pub fn stop_streaming(&mut self) {
        if let Some(s) = self.stream.take() {
            let _ = s.pause();
        }
        GLOBAL_SHARED.is_active.store(false, Ordering::Relaxed);
    }
}

// =============================================================================
// NON-REALTIME JSON PARSING & SOUNDFONT ASSET LOADING
// =============================================================================
fn parse_i32_field(line: &str, key: &str, default_val: i32) -> i32 {
    if let Some(idx) = line.find(key) {
        let s = line[idx + key.len()..].trim_start();
        let token: String = s
            .chars()
            .take_while(|c| c.is_ascii_digit() || *c == '-')
            .collect();
        if let Ok(v) = token.parse::<i32>() {
            return v;
        }
    }
    default_val
}

fn parse_f32_field(line: &str, key: &str, default_val: f32) -> f32 {
    if let Some(idx) = line.find(key) {
        let s = line[idx + key.len()..].trim_start();
        let token: String = s
            .chars()
            .take_while(|c| c.is_ascii_digit() || *c == '.' || *c == '-')
            .collect();
        if let Ok(v) = token.parse::<f32>() {
            return v;
        }
    }
    default_val
}

fn parse_str_field<'a>(line: &'a str, key: &str) -> Option<&'a str> {
    let idx = line.find(key)?;
    let rest = &line[idx + key.len()..];
    let q1 = rest.find('"')?;
    let after_q1 = &rest[q1 + 1..];
    let q2 = after_q1.find('"')?;
    Some(&after_q1[..q2])
}

fn reclaim_dropped_synthesizers() {
    let old = RECLAIM_SF_SYNTH.swap(ptr::null_mut(), Ordering::AcqRel);
    if !old.is_null() {
        unsafe {
            drop(Box::from_raw(old));
        }
    }
}

fn install_soundfont_for_rate(sf: &Arc<SoundFont>, sample_rate: i32) -> Result<(), String> {
    reclaim_dropped_synthesizers();
    let mut settings = SynthesizerSettings::new(sample_rate.max(22050));
    settings.maximum_polyphony = 32;
    let synth = Synthesizer::new(sf, &settings).map_err(|e| format!("Synthesizer init error: {:?}", e))?;
    let raw = Box::into_raw(Box::new(synth));
    let old_pending = PENDING_SF_SYNTH.swap(raw, Ordering::AcqRel);
    if !old_pending.is_null() {
        unsafe {
            drop(Box::from_raw(old_pending));
        }
    }
    Ok(())
}

fn try_load_soundfont_file(path_str: &str) -> Result<Arc<SoundFont>, String> {
    let mut file = File::open(path_str).map_err(|e| format!("Open failed: {e}"))?;
    let sf = SoundFont::new(&mut file).map_err(|e| format!("SoundFont parse failed: {:?}", e))?;
    Ok(Arc::new(sf))
}

fn find_default_soundfont() -> Option<String> {
    let candidates = [
        "public/soundfonts/core_instruments.sf2",
        "resources/soundfonts/core_instruments.sf2",
        "soundfonts/core_instruments.sf2",
    ];
    for c in candidates {
        if Path::new(c).exists() {
            return Some(c.to_string());
        }
    }
    None
}

// =============================================================================
// MAIN ENTRY: Persistent Stdin / Stdout JSON Command Pipeline
// =============================================================================
fn main() {
    let stdin = io::stdin();
    let mut stdout = io::stdout();

    // Allocate fixed-size RT DSP Engine once outside audio callbacks
    let engine_box = Box::new(RtDspEngine::new());
    RT_ENGINE_PTR.store(Box::into_raw(engine_box), Ordering::Release);

    let mut loaded_soundfont: Option<Arc<SoundFont>> = find_default_soundfont()
        .and_then(|p| try_load_soundfont_file(&p).ok());
    if let Some(ref sf) = loaded_soundfont {
        let _ = install_soundfont_for_rate(sf, GLOBAL_SHARED.sample_rate.load(Ordering::Relaxed));
    }

    let mut asio_host: Option<AsioDriverHost> = None;
    let mut wasapi_host: Option<CpalWasapiHost> = None;

    writeln!(stdout, "{{\"type\":\"ready\",\"msg\":\"AbleMini CPAL & Native ASIO DSP Host Online\"}}").unwrap();
    stdout.flush().unwrap();

    // Background telemetry thread (never inside RT callback)
    std::thread::spawn(move || {
        let mut telemetry_out = io::stdout();
        loop {
            std::thread::sleep(std::time::Duration::from_millis(200));
            let active = GLOBAL_SHARED.is_active.load(Ordering::Relaxed);
            let mode = GLOBAL_SHARED.driver_mode.load(Ordering::Relaxed);
            let driver_str = if mode == 0 { "ASIO4ALL v2" } else { "Windows WASAPI (CPAL)" };
            let is_tray = active && (mode == 0);

            if active {
                let sr = GLOBAL_SHARED.sample_rate.load(Ordering::Relaxed);
                let bs = GLOBAL_SHARED.buffer_size.load(Ordering::Relaxed);
                let cpu = GLOBAL_SHARED.cpu_load_x10.load(Ordering::Relaxed) as f32 / 10.0;
                let underruns = GLOBAL_SHARED.underruns.load(Ordering::Relaxed);
                let lat = (bs as f64 / sr.max(1) as f64) * 1000.0;

                let _ = writeln!(
                    telemetry_out,
                    "{{\"type\":\"status\",\"active\":true,\"driver\":\"{}\",\"buffer_size\":{},\"sample_rate\":{},\"cpu_load\":{:.1},\"underruns\":{},\"latency_ms\":{:.2},\"tray_active\":{}}}",
                    driver_str, bs, sr, cpu, underruns, lat, is_tray
                );
                let _ = telemetry_out.flush();
            }
        }
    });

    for line in stdin.lock().lines() {
        reclaim_dropped_synthesizers();
        let line = match line {
            Ok(l) => l.trim().to_string(),
            Err(_) => break,
        };
        if line.is_empty() {
            continue;
        }

        if line.contains("\"start\"") {
            let buf_size = parse_i32_field(&line, "\"buffer_size\":", 128).clamp(32, 4096);
            let sample_rate = parse_i32_field(&line, "\"sample_rate\":", 48000).clamp(22050, 192000);
            let use_wasapi = line.contains("\"driver\":\"wasapi\"");

            if let Some(ref sf) = loaded_soundfont {
                let _ = install_soundfont_for_rate(sf, sample_rate);
            }

            if use_wasapi {
                if let Some(host) = &mut asio_host {
                    host.stop_streaming();
                }
                if wasapi_host.is_none() {
                    match CpalWasapiHost::new() {
                        Ok(w) => wasapi_host = Some(w),
                        Err(e) => {
                            let _ = writeln!(stdout, "{{\"type\":\"error\",\"error\":\"{}\"}}", e);
                            let _ = stdout.flush();
                            continue;
                        }
                    }
                }
                if let Some(w) = &mut wasapi_host {
                    match w.start_streaming(buf_size, sample_rate) {
                        Ok(()) => {
                            let latency_ms = (buf_size as f64 / sample_rate as f64) * 1000.0;
                            let _ = writeln!(
                                stdout,
                                "{{\"type\":\"status\",\"active\":true,\"driver\":\"Windows WASAPI (CPAL)\",\"buffer_size\":{},\"sample_rate\":{},\"latency_ms\":{:.2},\"tray_active\":false}}",
                                buf_size, sample_rate, latency_ms
                            );
                            let _ = stdout.flush();
                        }
                        Err(e) => {
                            let _ = writeln!(stdout, "{{\"type\":\"error\",\"error\":\"{}\"}}", e);
                            let _ = stdout.flush();
                        }
                    }
                }
            } else {
                if let Some(w) = &mut wasapi_host {
                    w.stop_streaming();
                }
                if asio_host.is_none() {
                    match AsioDriverHost::load_asio4all() {
                        Ok(host) => asio_host = Some(host),
                        Err(e) => {
                            let _ = writeln!(stdout, "{{\"type\":\"error\",\"error\":\"{}\"}}", e);
                            let _ = stdout.flush();
                            continue;
                        }
                    }
                }

                if let Some(host) = &mut asio_host {
                    match host.start_streaming(buf_size, sample_rate) {
                        Ok(()) => {
                            let latency_ms = (buf_size as f64 / sample_rate as f64) * 1000.0;
                            let _ = writeln!(
                                stdout,
                                "{{\"type\":\"status\",\"active\":true,\"driver\":\"{}\",\"buffer_size\":{},\"sample_rate\":{},\"latency_ms\":{:.2},\"tray_active\":true}}",
                                host.driver_name, buf_size, sample_rate, latency_ms
                            );
                            let _ = stdout.flush();
                        }
                        Err(e) => {
                            let _ = writeln!(stdout, "{{\"type\":\"error\",\"error\":\"{}\"}}", e);
                            let _ = stdout.flush();
                        }
                    }
                }
            }
        } else if line.contains("\"load_soundfont\"") {
            if let Some(path_str) = parse_str_field(&line, "\"path\":") {
                match try_load_soundfont_file(path_str) {
                    Ok(sf) => {
                        let sr = GLOBAL_SHARED.sample_rate.load(Ordering::Relaxed);
                        if let Err(e) = install_soundfont_for_rate(&sf, sr) {
                            let _ = writeln!(stdout, "{{\"type\":\"error\",\"error\":\"{}\"}}", e);
                        } else {
                            loaded_soundfont = Some(sf);
                            let _ = writeln!(stdout, "{{\"type\":\"soundfont_loaded\"}}");
                        }
                    }
                    Err(e) => {
                        let _ = writeln!(stdout, "{{\"type\":\"error\",\"error\":\"{}\"}}", e);
                    }
                }
                let _ = stdout.flush();
            }
        } else if line.contains("\"open_control_panel\"") {
            if let Some(host) = &asio_host {
                host.open_control_panel();
                let _ = writeln!(stdout, "{{\"type\":\"panel_opened\"}}");
                let _ = stdout.flush();
            }
        } else if line.contains("\"note_on\"") {
            let pitch = parse_i32_field(&line, "\"pitch\":", 60);
            let velocity = parse_i32_field(&line, "\"velocity\":", 100);
            let bank = parse_i32_field(&line, "\"bank\":", 0);
            let program = parse_i32_field(&line, "\"program\":", 0);
            let cutoff = parse_f32_field(&line, "\"cutoff\":", 16000.0);
            let reverb = parse_f32_field(&line, "\"reverb\":", 0.28);
            let volume = parse_f32_field(&line, "\"volume\":", 0.85);
            let wt_pos = parse_f32_field(&line, "\"wt_pos\":", 38.0);
            let detune = parse_f32_field(&line, "\"detune\":", 0.0);
            let skin_id = parse_str_field(&line, "\"skinId\":");
            let skin = Set1Skin::from_preset(skin_id, bank, program);

            CMD_RING.push(DspCommand::NoteOn {
                pitch,
                velocity,
                bank,
                program,
                skin,
                cutoff,
                reverb,
                volume,
                wt_pos,
                detune,
            });
        } else if line.contains("\"note_off\"") {
            let pitch = parse_i32_field(&line, "\"pitch\":", 60);
            CMD_RING.push(DspCommand::NoteOff { pitch });
        } else if line.contains("\"cc\"") {
            let cc = parse_i32_field(&line, "\"cc\":", 64).clamp(0, 127) as u8;
            let value = parse_i32_field(&line, "\"value\":", 0).clamp(0, 127) as u8;
            CMD_RING.push(DspCommand::ControlChange { cc, value });
        } else if line.contains("\"program_change\"") {
            let bank = parse_i32_field(&line, "\"bank\":", 0);
            let program = parse_i32_field(&line, "\"program\":", 0);
            let skin_id = parse_str_field(&line, "\"skinId\":");
            let skin = Set1Skin::from_preset(skin_id, bank, program);
            CMD_RING.push(DspCommand::ProgramChange { bank, program, skin });
        } else if line.contains("\"pitch_bend\"") {
            let semitones = parse_f32_field(&line, "\"semitones\":", 0.0);
            CMD_RING.push(DspCommand::PitchBend { semitones });
        } else if line.contains("\"set_macros\"") {
            let cutoff_hz = parse_f32_field(&line, "\"cutoff\":", 16000.0);
            let reverb_mix = parse_f32_field(&line, "\"reverb\":", 0.28);
            let volume = parse_f32_field(&line, "\"volume\":", 0.85);
            let bank = parse_i32_field(&line, "\"bank\":", 0);
            let program = parse_i32_field(&line, "\"program\":", 0);
            let skin_id = parse_str_field(&line, "\"skinId\":");
            let skin = Set1Skin::from_preset(skin_id, bank, program);
            CMD_RING.push(DspCommand::SetMacros {
                cutoff_hz,
                reverb_mix,
                volume,
                skin,
            });
        } else if line.contains("\"all_notes_off\"") {
            CMD_RING.push(DspCommand::AllNotesOff);
        } else if line.contains("\"get_status\"") {
            let active = GLOBAL_SHARED.is_active.load(Ordering::Relaxed);
            let mode = GLOBAL_SHARED.driver_mode.load(Ordering::Relaxed);
            let driver_str = if mode == 0 { "ASIO4ALL v2" } else { "Windows WASAPI (CPAL)" };
            let sr = GLOBAL_SHARED.sample_rate.load(Ordering::Relaxed);
            let bs = GLOBAL_SHARED.buffer_size.load(Ordering::Relaxed);
            let cpu = GLOBAL_SHARED.cpu_load_x10.load(Ordering::Relaxed) as f32 / 10.0;
            let underruns = GLOBAL_SHARED.underruns.load(Ordering::Relaxed);
            let lat = (bs as f64 / sr.max(1) as f64) * 1000.0;
            let is_tray = active && (mode == 0);

            let _ = writeln!(
                stdout,
                "{{\"type\":\"status\",\"active\":{},\"driver\":\"{}\",\"buffer_size\":{},\"sample_rate\":{},\"cpu_load\":{:.1},\"underruns\":{},\"latency_ms\":{:.2},\"tray_active\":{}}}",
                active, driver_str, bs, sr, cpu, underruns, lat, is_tray
            );
            let _ = stdout.flush();
        } else if line.contains("\"stop\"") {
            CMD_RING.push(DspCommand::AllNotesOff);
            if let Some(host) = &mut asio_host {
                host.stop_streaming();
            }
            if let Some(w) = &mut wasapi_host {
                w.stop_streaming();
            }
            let _ = writeln!(stdout, "{{\"type\":\"status\",\"active\":false,\"driver\":\"ASIO4ALL v2\",\"tray_active\":false}}");
            let _ = stdout.flush();
        }
    }
}
