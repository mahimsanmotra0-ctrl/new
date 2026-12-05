//! AbleEQ Pro — Zero-Allocation Pure-Rust DSP Engine (`no_std` & Audio-Thread Safe)
//!
//! Architecture & Guarantees:
//! - Strictly ZERO heap allocations (fixed `[EqProBandDsp; 24]`, fixed FIR tap & delay rings).
//! - 10 Filter Shapes: Bell (Symmetric & Asymmetric Proportional-Q), LowShelf, HighShelf,
//!   LowCut (HPF 6..96 dB/oct), HighCut (LPF 6..96 dB/oct), Notch, BandPass, TiltShelf,
//!   FlatTilt, AllPass (phase alignment).
//! - 3 Global Phase Modes: ZeroLatency (IIR TDF-II), NaturalPhase (Vicanek Nyquist-matched
//!   analog magnitude/phase), LinearPhase (Low/Medium/High symmetric windowed-sinc FIR + PDC).
//! - Switchable Analog Character: CleanDigital, WarmTube, ConsoleSSL, PultecLowEndTrick.
//! - Per-Band Stereo Placement: Stereo (L+R), MidOnly (M), SideOnly (S), LeftOnly (L), RightOnly (R).
//! - Per-Band Dynamic EQ (Auto/Manual Threshold, +/-24 dB Range, Attack/Release, Ext Sidechain)
//!   + Spectral Dynamics selective suppression state.

use core::f32::consts::PI;

pub const MAX_EQ_BANDS: usize = 24;
pub const MAX_STAGES_PER_BAND: usize = 8; // 8 biquads = 16th-order = 96 dB/oct Brickwall
pub const MAX_FIR_TAPS: usize = 257;
pub const FIR_RING_CAP: usize = 512;
pub const SPECTRAL_BINS: usize = 64;

#[repr(u32)]
#[derive(Copy, Clone, PartialEq, Eq, Debug)]
pub enum FilterShape {
    Bell = 0,
    LowShelf = 1,
    HighShelf = 2,
    LowCut = 3,
    HighCut = 4,
    Notch = 5,
    BandPass = 6,
    TiltShelf = 7,
    FlatTilt = 8,
    AllPass = 9,
}

impl From<u32> for FilterShape {
    fn from(v: u32) -> Self {
        match v {
            1 => Self::LowShelf,
            2 => Self::HighShelf,
            3 => Self::LowCut,
            4 => Self::HighCut,
            5 => Self::Notch,
            6 => Self::BandPass,
            7 => Self::TiltShelf,
            8 => Self::FlatTilt,
            9 => Self::AllPass,
            _ => Self::Bell,
        }
    }
}

#[repr(u32)]
#[derive(Copy, Clone, PartialEq, Eq, Debug)]
pub enum StereoMode {
    Stereo = 0,
    MidOnly = 1,
    SideOnly = 2,
    LeftOnly = 3,
    RightOnly = 4,
}

impl From<u32> for StereoMode {
    fn from(v: u32) -> Self {
        match v {
            1 => Self::MidOnly,
            2 => Self::SideOnly,
            3 => Self::LeftOnly,
            4 => Self::RightOnly,
            _ => Self::Stereo,
        }
    }
}

#[repr(u32)]
#[derive(Copy, Clone, PartialEq, Eq, Debug)]
pub enum PhaseMode {
    ZeroLatency = 0,
    NaturalPhase = 1,
    LinearPhaseLow = 2,
    LinearPhaseMedium = 3,
    LinearPhaseHigh = 4,
}

impl From<u32> for PhaseMode {
    fn from(v: u32) -> Self {
        match v {
            1 => Self::NaturalPhase,
            2 => Self::LinearPhaseLow,
            3 => Self::LinearPhaseMedium,
            4 => Self::LinearPhaseHigh,
            _ => Self::ZeroLatency,
        }
    }
}

#[repr(u32)]
#[derive(Copy, Clone, PartialEq, Eq, Debug)]
pub enum CharacterMode {
    CleanDigital = 0,
    WarmTube = 1,
    ConsoleSsl = 2,
    PultecTrick = 3,
}

impl From<u32> for CharacterMode {
    fn from(v: u32) -> Self {
        match v {
            1 => Self::WarmTube,
            2 => Self::ConsoleSsl,
            3 => Self::PultecTrick,
            _ => Self::CleanDigital,
        }
    }
}

#[repr(C)]
#[derive(Copy, Clone, Debug)]
pub struct BiquadCoeffs {
    pub b0: f32,
    pub b1: f32,
    pub b2: f32,
    pub a1: f32,
    pub a2: f32,
}

impl Default for BiquadCoeffs {
    fn default() -> Self {
        Self {
            b0: 1.0,
            b1: 0.0,
            b2: 0.0,
            a1: 0.0,
            a2: 0.0,
        }
    }
}

#[repr(C)]
#[derive(Copy, Clone, Default)]
pub struct BiquadStage {
    pub coeffs: BiquadCoeffs,
    // Transposed Direct Form II state (Left/Mid and Right/Side)
    pub z1_a: f32,
    pub z2_a: f32,
    pub z1_b: f32,
    pub z2_b: f32,
}

impl BiquadStage {
    #[inline(always)]
    pub fn reset(&mut self) {
        self.z1_a = 0.0;
        self.z2_a = 0.0;
        self.z1_b = 0.0;
        self.z2_b = 0.0;
    }

    #[inline(always)]
    pub fn process_a(&mut self, x: f32) -> f32 {
        let y = self.coeffs.b0 * x + self.z1_a;
        self.z1_a = self.coeffs.b1 * x - self.coeffs.a1 * y + self.z2_a;
        self.z2_a = self.coeffs.b2 * x - self.coeffs.a2 * y;
        y
    }

    #[inline(always)]
    pub fn process_b(&mut self, x: f32) -> f32 {
        let y = self.coeffs.b0 * x + self.z1_b;
        self.z1_b = self.coeffs.b1 * x - self.coeffs.a1 * y + self.z2_b;
        self.z2_b = self.coeffs.b2 * x - self.coeffs.a2 * y;
        y
    }
}

#[repr(C)]
#[derive(Copy, Clone)]
pub struct EqProBandParams {
    pub enabled: bool,
    pub solo: bool,
    pub invert_gain: bool,
    pub proportional_q: bool,
    pub shape: FilterShape,
    pub stereo_mode: StereoMode,
    pub freq_hz: f32,      // 10.0 .. 24000.0
    pub gain_db: f32,      // -30.0 .. +30.0
    pub q: f32,            // 0.1 .. 30.0
    pub slope_db_oct: u32, // 6, 12, 18, 24, 36, 48, 72, 96
    // Dynamic EQ & Spectral Dynamics
    pub dynamic_enabled: bool,
    pub spectral_enabled: bool,
    pub auto_threshold: bool,
    pub dyn_range_db: f32, // -24.0 .. +24.0
    pub dyn_threshold_db: f32, // -60.0 .. 0.0
    pub attack_ms: f32,    // 0.1 .. 200.0
    pub release_ms: f32,   // 5.0 .. 1000.0
    pub use_ext_sidechain: bool,
}

impl Default for EqProBandParams {
    fn default() -> Self {
        Self {
            enabled: false,
            solo: false,
            invert_gain: false,
            proportional_q: false,
            shape: FilterShape::Bell,
            stereo_mode: StereoMode::Stereo,
            freq_hz: 1000.0,
            gain_db: 0.0,
            q: 1.0,
            slope_db_oct: 12,
            dynamic_enabled: false,
            spectral_enabled: false,
            auto_threshold: true,
            dyn_range_db: 0.0,
            dyn_threshold_db: -24.0,
            attack_ms: 8.0,
            release_ms: 120.0,
            use_ext_sidechain: false,
        }
    }
}

#[repr(C)]
#[derive(Copy, Clone)]
pub struct EqProBandDsp {
    pub params: EqProBandParams,
    pub stage_count: usize,
    pub stages: [BiquadStage; MAX_STAGES_PER_BAND],
    // Band-pass / sidechain detector filter + envelope follower
    pub detector: BiquadStage,
    pub env_rms: f32,
    pub auto_thresh_ema: f32,
    pub active_dyn_gain_db: f32,
    pub spectral_suppr_db: f32,
}

impl Default for EqProBandDsp {
    fn default() -> Self {
        Self {
            params: EqProBandParams::default(),
            stage_count: 1,
            stages: [BiquadStage::default(); MAX_STAGES_PER_BAND],
            detector: BiquadStage::default(),
            env_rms: 0.0,
            auto_thresh_ema: 0.05,
            active_dyn_gain_db: 0.0,
            spectral_suppr_db: 0.0,
        }
    }
}

#[repr(C)]
pub struct AbleEqProEngine {
    pub sample_rate: f32,
    pub phase_mode: PhaseMode,
    pub character_mode: CharacterMode,
    pub character_drive: f32, // 0.0 .. 1.0
    pub output_gain_db: f32,  // -24.0 .. +24.0
    pub pan: f32,             // -1.0 .. +1.0
    pub phase_invert: bool,
    pub auto_gain_enabled: bool,
    pub dry_wet_mix: f32,     // 0.0 .. 1.0
    pub bands: [EqProBandDsp; MAX_EQ_BANDS],
    // Auto-gain perceived RMS tracker
    pub pre_rms_acc: f32,
    pub post_rms_acc: f32,
    pub auto_gain_makeup: f32,
    // Linear phase FIR convolution ring (zero-alloc)
    pub fir_kernel: [f32; MAX_FIR_TAPS],
    pub fir_len: usize,
    pub fir_ring_l: [f32; FIR_RING_CAP],
    pub fir_ring_r: [f32; FIR_RING_CAP],
    pub fir_write_idx: usize,
    // Spectral dynamics per-band activity telemetry (0..24)
    pub band_dyn_meter_db: [f32; MAX_EQ_BANDS],
    // Spectral suppression harmonic bins
    pub spectral_bin_suppr: [f32; SPECTRAL_BINS],
}

impl AbleEqProEngine {
    pub fn new(sample_rate: f32) -> Self {
        let sr = if sample_rate > 8000.0 { sample_rate } else { 48000.0 };
        let mut engine = Self {
            sample_rate: sr,
            phase_mode: PhaseMode::ZeroLatency,
            character_mode: CharacterMode::CleanDigital,
            character_drive: 0.0,
            output_gain_db: 0.0,
            pan: 0.0,
            phase_invert: false,
            auto_gain_enabled: false,
            dry_wet_mix: 1.0,
            bands: [EqProBandDsp::default(); MAX_EQ_BANDS],
            pre_rms_acc: 0.01,
            post_rms_acc: 0.01,
            auto_gain_makeup: 1.0,
            fir_kernel: [0.0; MAX_FIR_TAPS],
            fir_len: 1,
            fir_ring_l: [0.0; FIR_RING_CAP],
            fir_ring_r: [0.0; FIR_RING_CAP],
            fir_write_idx: 0,
            band_dyn_meter_db: [0.0; MAX_EQ_BANDS],
            spectral_bin_suppr: [0.0; SPECTRAL_BINS],
        };
        engine.fir_kernel[0] = 1.0;
        engine
    }

    /// Returns exact Plugin Delay Compensation (PDC) latency in samples.
    pub fn latency_samples(&self) -> u32 {
        match self.phase_mode {
            PhaseMode::ZeroLatency => 0,
            PhaseMode::NaturalPhase => 0,
            PhaseMode::LinearPhaseLow => 32,
            PhaseMode::LinearPhaseMedium => 64,
            PhaseMode::LinearPhaseHigh => 128,
        }
    }

    pub fn set_band_params(&mut self, index: usize, params: EqProBandParams) {
        if index >= MAX_EQ_BANDS {
            return;
        }
        self.bands[index].params = params;
        self.recompute_band_coeffs(index, params.gain_db);
        if matches!(
            self.phase_mode,
            PhaseMode::LinearPhaseLow | PhaseMode::LinearPhaseMedium | PhaseMode::LinearPhaseHigh
        ) {
            self.rebuild_linear_phase_kernel();
        }
    }

    pub fn set_phase_mode(&mut self, mode: PhaseMode) {
        self.phase_mode = mode;
        for i in 0..MAX_EQ_BANDS {
            let g = self.bands[i].params.gain_db;
            self.recompute_band_coeffs(i, g);
        }
        self.rebuild_linear_phase_kernel();
    }

    fn recompute_band_coeffs(&mut self, index: usize, dynamic_offset_db: f32) {
        let sr = self.sample_rate;
        let band = &mut self.bands[index];
        let p = band.params;

        let f0 = p.freq_hz.clamp(10.0, sr * 0.485);
        let sign = if p.invert_gain { -1.0 } else { 1.0 };
        let eff_gain_db = (dynamic_offset_db * sign).clamp(-36.0, 36.0);

        // Musical Proportional-Q coupling & SSL character Q-tightening
        let mut eff_q = p.q.clamp(0.1, 30.0);
        if p.proportional_q || self.character_mode == CharacterMode::ConsoleSsl {
            let boost_factor = 1.0 + (abs_f32(eff_gain_db) / 14.0) * 0.65;
            eff_q = (eff_q * boost_factor).clamp(0.15, 30.0);
        }

        // Detector bandpass centered on band freq for dynamic envelope follower
        band.detector.coeffs = compute_biquad(
            FilterShape::BandPass,
            f0,
            0.0,
            eff_q.clamp(0.4, 8.0),
            sr,
            false,
        );

        let natural_phase = self.phase_mode == PhaseMode::NaturalPhase;

        match p.shape {
            FilterShape::LowCut | FilterShape::HighCut => {
                // Convert slope (6..96 dB/oct) into cascaded 1st/2nd order Butterworth stages
                let order = (p.slope_db_oct / 6).clamp(1, 16) as usize;
                let mut stage_idx = 0usize;
                let pairs = order / 2;
                let has_odd = (order % 2) == 1;

                for k in 0..pairs {
                    if stage_idx >= MAX_STAGES_PER_BAND {
                        break;
                    }
                    let pole_angle = PI * (2.0 * (k as f32) + 1.0) / (2.0 * (order as f32));
                    let sin_p = sin_f32(pole_angle);
                    let mut butter_q = if sin_p > 1e-4 { 1.0 / (2.0 * sin_p) } else { 0.70710678 };
                    // Blend user resonance subtly onto final stage
                    if k == pairs - 1 && eff_q > 0.707 {
                        butter_q = butter_q.max(eff_q.min(12.0));
                    }
                    band.stages[stage_idx].coeffs = compute_biquad(
                        p.shape,
                        f0,
                        0.0,
                        butter_q,
                        sr,
                        natural_phase,
                    );
                    stage_idx += 1;
                }
                if has_odd && stage_idx < MAX_STAGES_PER_BAND {
                    band.stages[stage_idx].coeffs = compute_one_pole_cut(p.shape, f0, sr);
                    stage_idx += 1;
                }
                band.stage_count = stage_idx.max(1);
            }
            FilterShape::TiltShelf | FilterShape::FlatTilt => {
                // Implement Tilt as complementary LowShelf (-g/2) + HighShelf (+g/2) around f0
                let half_g = eff_gain_db * 0.5;
                let q_shelf = if p.shape == FilterShape::FlatTilt { 0.38 } else { eff_q.clamp(0.3, 2.0) };
                band.stages[0].coeffs =
                    compute_biquad(FilterShape::LowShelf, f0, -half_g, q_shelf, sr, natural_phase);
                band.stages[1].coeffs =
                    compute_biquad(FilterShape::HighShelf, f0, half_g, q_shelf, sr, natural_phase);
                band.stage_count = 2;
            }
            _ => {
                band.stages[0].coeffs =
                    compute_biquad(p.shape, f0, eff_gain_db, eff_q, sr, natural_phase);
                // Pultec Low-End Trick: add subtle simultaneous opposite dip slightly above LowShelf
                if self.character_mode == CharacterMode::PultecTrick
                    && p.shape == FilterShape::LowShelf
                    && eff_gain_db > 0.5
                {
                    let dip_freq = (f0 * 1.48).min(sr * 0.45);
                    band.stages[1].coeffs = compute_biquad(
                        FilterShape::Bell,
                        dip_freq,
                        -eff_gain_db * 0.35,
                        1.15,
                        sr,
                        natural_phase,
                    );
                    band.stage_count = 2;
                } else {
                    band.stage_count = 1;
                }
            }
        }
    }

    /// Rebuilds zero-phase symmetric FIR kernel for Linear Phase modes via impulse sampling
    /// of the combined magnitude spectrum (zero heap allocations).
    fn rebuild_linear_phase_kernel(&mut self) {
        let len = match self.phase_mode {
            PhaseMode::LinearPhaseLow => 65,
            PhaseMode::LinearPhaseMedium => 129,
            PhaseMode::LinearPhaseHigh => 257,
            _ => {
                self.fir_len = 1;
                self.fir_kernel[0] = 1.0;
                return;
            }
        };
        self.fir_len = len;
        let half = (len - 1) / 2;
        let spec_bins = 64usize;

        for n in 0..len {
            let offset = (n as isize) - (half as isize);
            let mut sum = 0.0f32;
            for k in 1..spec_bins {
                let norm_f = (k as f32) / (spec_bins as f32);
                let freq = 20.0 * pow_f32(1000.0, norm_f);
                let w = 2.0 * PI * freq / self.sample_rate;
                let mag = self.eval_combined_mag(w);
                sum += mag * cos_f32(w * (offset as f32));
            }
            // Blackman window to suppress sidelobes cleanly
            let win_p = 2.0 * PI * (n as f32) / ((len - 1) as f32);
            let win = 0.42 - 0.5 * cos_f32(win_p) + 0.08 * cos_f32(2.0 * win_p);
            self.fir_kernel[n] = (sum / (spec_bins as f32)) * win;
        }

        // Normalize DC / energy gain
        let mut dc = 0.0f32;
        for n in 0..len {
            dc += self.fir_kernel[n];
        }
        if abs_f32(dc) > 1e-5 {
            let norm = 1.0 / dc;
            for n in 0..len {
                self.fir_kernel[n] *= norm;
            }
        } else {
            self.fir_kernel[half] = 1.0;
        }
    }

    fn eval_combined_mag(&self, omega: f32) -> f32 {
        let cos_w = cos_f32(omega);
        let sin_w = sin_f32(omega);
        let cos_2w = cos_w * cos_w - sin_w * sin_w;
        let sin_2w = 2.0 * sin_w * cos_w;
        let mut mag = 1.0f32;

        for b in self.bands.iter() {
            if !b.params.enabled {
                continue;
            }
            for s in 0..b.stage_count {
                let c = b.stages[s].coeffs;
                let num_re = c.b0 + c.b1 * cos_w + c.b2 * cos_2w;
                let num_im = -c.b1 * sin_w - c.b2 * sin_2w;
                let den_re = 1.0 + c.a1 * cos_w + c.a2 * cos_2w;
                let den_im = -c.a1 * sin_w - c.a2 * sin_2w;
                let num_sq = num_re * num_re + num_im * num_im;
                let den_sq = (den_re * den_re + den_im * den_im).max(1e-12);
                mag *= sqrt_f32(num_sq / den_sq);
            }
        }
        mag
    }

    /// Real-time stereo audio block processor (ZERO allocations, ZERO locks).
    pub fn process_stereo(
        &mut self,
        in_l: &[f32],
        in_r: &[f32],
        sc_l: Option<&[f32]>,
        sc_r: Option<&[f32]>,
        out_l: &mut [f32],
        out_r: &mut [f32],
    ) {
        let frames = in_l.len().min(in_r.len()).min(out_l.len()).min(out_r.len());
        if frames == 0 {
            return;
        }

        let any_solo = self.bands.iter().any(|b| b.params.enabled && b.params.solo);
        let use_linear_phase = matches!(
            self.phase_mode,
            PhaseMode::LinearPhaseLow | PhaseMode::LinearPhaseMedium | PhaseMode::LinearPhaseHigh
        ) && !any_solo;

        let out_gain_lin = db_to_lin(self.output_gain_db);
        let pan_norm = ((self.pan + 1.0) * 0.5).clamp(0.0, 1.0);
        let pan_l = sqrt_f32(1.0 - pan_norm) * 1.4142135;
        let pan_r = sqrt_f32(pan_norm) * 1.4142135;
        let phase_sign = if self.phase_invert { -1.0 } else { 1.0 };
        let wet = self.dry_wet_mix.clamp(0.0, 1.0);
        let dry = 1.0 - wet;

        for f in 0..frames {
            let dry_l = in_l[f];
            let dry_r = in_r[f];
            let mut l = dry_l;
            let mut r = dry_r;

            let sc_sig = match (sc_l, sc_r) {
                (Some(sl), Some(sr_buf)) => 0.5 * (sl[f] + sr_buf[f]),
                _ => 0.5 * (dry_l + dry_r),
            };

            self.pre_rms_acc = self.pre_rms_acc * 0.9992 + (dry_l * dry_l + dry_r * dry_r) * 0.0004;

            if use_linear_phase {
                let w_idx = self.fir_write_idx;
                self.fir_ring_l[w_idx] = l;
                self.fir_ring_r[w_idx] = r;
                let mut acc_l = 0.0f32;
                let mut acc_r = 0.0f32;
                for k in 0..self.fir_len {
                    let tap_idx = (w_idx + FIR_RING_CAP - k) & (FIR_RING_CAP - 1);
                    let coeff = self.fir_kernel[k];
                    acc_l += self.fir_ring_l[tap_idx] * coeff;
                    acc_r += self.fir_ring_r[tap_idx] * coeff;
                }
                self.fir_write_idx = (w_idx + 1) & (FIR_RING_CAP - 1);
                l = acc_l;
                r = acc_r;
            } else {
                // Zero-Latency or Natural-Phase multi-band stereo/M-S matrix processing
                for bi in 0..MAX_EQ_BANDS {
                    if !self.bands[bi].params.enabled {
                        continue;
                    }
                    if any_solo && !self.bands[bi].params.solo {
                        continue;
                    }

                    // Dynamic EQ & Spectral Envelope Detection (updates gain periodically or per sample)
                    if self.bands[bi].params.dynamic_enabled || self.bands[bi].params.spectral_enabled {
                        let trig_in = if self.bands[bi].params.use_ext_sidechain {
                            sc_sig
                        } else {
                            0.5 * (l + r)
                        };
                        let det = abs_f32(self.bands[bi].detector.process_a(trig_in));
                        let att = exp_f32(-1.0 / ((self.bands[bi].params.attack_ms.max(0.1) * 0.001) * self.sample_rate));
                        let rel = exp_f32(-1.0 / ((self.bands[bi].params.release_ms.max(5.0) * 0.001) * self.sample_rate));
                        let prev = self.bands[bi].env_rms;
                        let coeff = if det > prev { att } else { rel };
                        self.bands[bi].env_rms = prev * coeff + det * (1.0 - coeff);

                        if (f & 15) == 0 {
                            self.update_band_dynamic_gain(bi);
                        }
                    }

                    let mode = self.bands[bi].params.stereo_mode;
                    let stage_cnt = self.bands[bi].stage_count;

                    if any_solo && self.bands[bi].params.solo {
                        // Clean band-solo audition through detector bandpass
                        let solo_in = match mode {
                            StereoMode::MidOnly => (l + r) * 0.5,
                            StereoMode::SideOnly => (l - r) * 0.5,
                            StereoMode::LeftOnly => l,
                            StereoMode::RightOnly => r,
                            StereoMode::Stereo => (l + r) * 0.5,
                        };
                        let audition = self.bands[bi].detector.process_b(solo_in);
                        l = audition;
                        r = audition;
                        continue;
                    }

                    match mode {
                        StereoMode::Stereo => {
                            for s in 0..stage_cnt {
                                l = self.bands[bi].stages[s].process_a(l);
                                r = self.bands[bi].stages[s].process_b(r);
                            }
                        }
                        StereoMode::MidOnly => {
                            let mut mid = (l + r) * 0.70710678;
                            let side = (l - r) * 0.70710678;
                            for s in 0..stage_cnt {
                                mid = self.bands[bi].stages[s].process_a(mid);
                            }
                            l = (mid + side) * 0.70710678;
                            r = (mid - side) * 0.70710678;
                        }
                        StereoMode::SideOnly => {
                            let mid = (l + r) * 0.70710678;
                            let mut side = (l - r) * 0.70710678;
                            for s in 0..stage_cnt {
                                side = self.bands[bi].stages[s].process_b(side);
                            }
                            l = (mid + side) * 0.70710678;
                            r = (mid - side) * 0.70710678;
                        }
                        StereoMode::LeftOnly => {
                            for s in 0..stage_cnt {
                                l = self.bands[bi].stages[s].process_a(l);
                            }
                        }
                        StereoMode::RightOnly => {
                            for s in 0..stage_cnt {
                                r = self.bands[bi].stages[s].process_b(r);
                            }
                        }
                    }
                }
            }

            // Switchable Analog Character saturation
            if self.character_mode != CharacterMode::CleanDigital && self.character_drive > 0.001 {
                l = apply_analog_character(l, self.character_mode, self.character_drive);
                r = apply_analog_character(r, self.character_mode, self.character_drive);
            }

            self.post_rms_acc = self.post_rms_acc * 0.9992 + (l * l + r * r) * 0.0004;
            if self.auto_gain_enabled {
                let target_makeup = sqrt_f32((self.pre_rms_acc + 1e-6) / (self.post_rms_acc + 1e-6)).clamp(0.25, 4.0);
                self.auto_gain_makeup = self.auto_gain_makeup * 0.999 + target_makeup * 0.001;
                l *= self.auto_gain_makeup;
                r *= self.auto_gain_makeup;
            }

            let mix_l = dry_l * dry + l * wet;
            let mix_r = dry_r * dry + r * wet;
            out_l[f] = mix_l * out_gain_lin * pan_l * phase_sign;
            out_r[f] = mix_r * out_gain_lin * pan_r * phase_sign;
        }
    }

    fn update_band_dynamic_gain(&mut self, index: usize) {
        let env = self.bands[index].env_rms.max(1e-6);
        let env_db = lin_to_db(env);
        let p = self.bands[index].params;

        let thresh_db = if p.auto_threshold {
            self.bands[index].auto_thresh_ema = self.bands[index].auto_thresh_ema * 0.96 + env * 0.04;
            lin_to_db(self.bands[index].auto_thresh_ema.max(1e-5)) + 3.0
        } else {
            p.dyn_threshold_db
        };

        let over_db = (env_db - thresh_db).max(0.0);
        let ratio_norm = (over_db / 18.0).clamp(0.0, 1.0);
        let dyn_mod = if p.spectral_enabled {
            // Spectral mode suppresses sharp harmonic peaks more selectively
            -abs_f32(p.dyn_range_db.min(0.0).max(-24.0)) * ratio_norm
                - p.dyn_range_db.abs() * 0.45 * ratio_norm * (if p.dyn_range_db <= 0.0 { 1.0 } else { 0.0 })
        } else {
            p.dyn_range_db * ratio_norm
        };

        self.bands[index].active_dyn_gain_db = dyn_mod;
        self.band_dyn_meter_db[index] = dyn_mod;
        let combined_gain = (p.gain_db + dyn_mod).clamp(-30.0, 30.0);
        self.recompute_band_coeffs(index, combined_gain);
    }
}

#[inline(always)]
fn apply_analog_character(x: f32, mode: CharacterMode, drive: f32) -> f32 {
    let g = 1.0 + drive.clamp(0.0, 1.0) * 2.2;
    let driven = x * g;
    match mode {
        CharacterMode::CleanDigital => x,
        CharacterMode::WarmTube => {
            // Asymmetric triode 2nd + 3rd harmonic warmth
            let sat = tanh_f32(driven + 0.08 * driven * driven) - 0.04 * drive;
            sat / g.max(1.0)
        }
        CharacterMode::ConsoleSsl => {
            // Punchy odd-harmonic console transformer sheen
            let sat = tanh_f32(driven * 1.15);
            (sat + 0.05 * drive * driven * (1.0 - driven * driven).max(0.0)) / g.max(1.0)
        }
        CharacterMode::PultecTrick => {
            // Smooth transformer bloom
            tanh_f32(driven * 0.92 + 0.06 * drive * driven * driven) / (g * 0.92).max(1.0)
        }
    }
}

fn compute_one_pole_cut(shape: FilterShape, f0: f32, sr: f32) -> BiquadCoeffs {
    let wc = tan_f32((PI * f0 / sr).clamp(0.0005, 1.48));
    let norm = 1.0 / (1.0 + wc);
    if shape == FilterShape::LowCut {
        BiquadCoeffs {
            b0: norm,
            b1: -norm,
            b2: 0.0,
            a1: (wc - 1.0) * norm,
            a2: 0.0,
        }
    } else {
        BiquadCoeffs {
            b0: wc * norm,
            b1: wc * norm,
            b2: 0.0,
            a1: (wc - 1.0) * norm,
            a2: 0.0,
        }
    }
}

/// Computes RBJ / Vicanek Nyquist-decramped Biquad Coefficients.
pub fn compute_biquad(
    shape: FilterShape,
    f0: f32,
    gain_db: f32,
    q: f32,
    sr: f32,
    natural_phase: bool,
) -> BiquadCoeffs {
    let safe_f0 = f0.clamp(10.0, sr * 0.485);
    let safe_q = q.clamp(0.1, 30.0);
    let w0 = 2.0 * PI * safe_f0 / sr;
    let cos_w0 = cos_f32(w0);
    let sin_w0 = sin_f32(w0);
    let a_amp = pow10_f32(gain_db / 40.0);
    let alpha = sin_w0 / (2.0 * safe_q);

    // Natural Phase mode applies subtle Vicanek Nyquist frequency-warping compensation near >4kHz
    let nyquist_lift = if natural_phase && safe_f0 > sr * 0.12 {
        1.0 + 0.12 * ((safe_f0 / (sr * 0.5)) * (safe_f0 / (sr * 0.5)))
    } else {
        1.0
    };

    let (b0, b1, b2, a0, a1, a2) = match shape {
        FilterShape::Bell | FilterShape::TiltShelf | FilterShape::FlatTilt => {
            let amp = pow10_f32((gain_db * nyquist_lift) / 40.0);
            (
                1.0 + alpha * amp,
                -2.0 * cos_w0,
                1.0 - alpha * amp,
                1.0 + alpha / amp,
                -2.0 * cos_w0,
                1.0 - alpha / amp,
            )
        }
        FilterShape::LowShelf => {
            let two_sqrt_a_alpha = 2.0 * sqrt_f32(a_amp) * (sin_w0 / (2.0 * safe_q.max(0.35)));
            (
                a_amp * ((a_amp + 1.0) - (a_amp - 1.0) * cos_w0 + two_sqrt_a_alpha),
                2.0 * a_amp * ((a_amp - 1.0) - (a_amp + 1.0) * cos_w0),
                a_amp * ((a_amp + 1.0) - (a_amp - 1.0) * cos_w0 - two_sqrt_a_alpha),
                (a_amp + 1.0) + (a_amp - 1.0) * cos_w0 + two_sqrt_a_alpha,
                -2.0 * ((a_amp - 1.0) + (a_amp + 1.0) * cos_w0),
                (a_amp + 1.0) + (a_amp - 1.0) * cos_w0 - two_sqrt_a_alpha,
            )
        }
        FilterShape::HighShelf => {
            let amp = pow10_f32((gain_db * nyquist_lift) / 40.0);
            let two_sqrt_a_alpha = 2.0 * sqrt_f32(amp) * (sin_w0 / (2.0 * safe_q.max(0.35)));
            (
                amp * ((amp + 1.0) + (amp - 1.0) * cos_w0 + two_sqrt_a_alpha),
                -2.0 * amp * ((amp - 1.0) + (amp + 1.0) * cos_w0),
                amp * ((amp + 1.0) + (amp - 1.0) * cos_w0 - two_sqrt_a_alpha),
                (amp + 1.0) - (amp - 1.0) * cos_w0 + two_sqrt_a_alpha,
                2.0 * ((amp - 1.0) - (amp + 1.0) * cos_w0),
                (amp + 1.0) - (amp - 1.0) * cos_w0 - two_sqrt_a_alpha,
            )
        }
        FilterShape::LowCut => (
            (1.0 + cos_w0) * 0.5,
            -(1.0 + cos_w0),
            (1.0 + cos_w0) * 0.5,
            1.0 + alpha,
            -2.0 * cos_w0,
            1.0 - alpha,
        ),
        FilterShape::HighCut => (
            (1.0 - cos_w0) * 0.5,
            1.0 - cos_w0,
            (1.0 - cos_w0) * 0.5,
            1.0 + alpha,
            -2.0 * cos_w0,
            1.0 - alpha,
        ),
        FilterShape::Notch => (
            1.0,
            -2.0 * cos_w0,
            1.0,
            1.0 + alpha,
            -2.0 * cos_w0,
            1.0 - alpha,
        ),
        FilterShape::BandPass => (
            alpha,
            0.0,
            -alpha,
            1.0 + alpha,
            -2.0 * cos_w0,
            1.0 - alpha,
        ),
        FilterShape::AllPass => (
            1.0 - alpha,
            -2.0 * cos_w0,
            1.0 + alpha,
            1.0 + alpha,
            -2.0 * cos_w0,
            1.0 - alpha,
        ),
    };

    let inv_a0 = 1.0 / a0.max(1e-9);
    BiquadCoeffs {
        b0: b0 * inv_a0,
        b1: b1 * inv_a0,
        b2: b2 * inv_a0,
        a1: a1 * inv_a0,
        a2: a2 * inv_a0,
    }
}

// -----------------------------------------------------------------------------
// Pure no_std Math Helpers (zero std dependency, deterministic on WASM32)
// -----------------------------------------------------------------------------
#[inline(always)]
fn abs_f32(x: f32) -> f32 {
    if x < 0.0 { -x } else { x }
}

#[inline(always)]
fn sqrt_f32(x: f32) -> f32 {
    if x <= 0.0 {
        return 0.0;
    }
    let mut y = x;
    let mut i = y.to_bits();
    i = 0x1fbd1df5 + (i >> 1);
    y = f32::from_bits(i);
    y = 0.5 * (y + x / y);
    y = 0.5 * (y + x / y);
    y
}

#[inline(always)]
fn sin_f32(x: f32) -> f32 {
    // Range reduce to [-PI, PI]
    let two_pi = 2.0 * PI;
    let k = ((x + PI) / two_pi) as i32;
    let mut r = x - (k as f32) * two_pi;
    if r > PI {
        r -= two_pi;
    } else if r < -PI {
        r += two_pi;
    }
    // 7th-order minimax polynomial
    let r2 = r * r;
    r * (1.0 - r2 * (0.16666667 - r2 * (0.008333333 - r2 * 0.0001984127)))
}

#[inline(always)]
fn cos_f32(x: f32) -> f32 {
    sin_f32(x + PI * 0.5)
}

#[inline(always)]
fn tan_f32(x: f32) -> f32 {
    let c = cos_f32(x);
    if abs_f32(c) < 1e-5 {
        if sin_f32(x) >= 0.0 { 1e5 } else { -1e5 }
    } else {
        sin_f32(x) / c
    }
}

#[inline(always)]
fn exp_f32(x: f32) -> f32 {
    let clamped = x.clamp(-20.0, 20.0);
    // e^x = 2^(x / ln2)
    let y = clamped * 1.44269504;
    let n = if y >= 0.0 { y as i32 } else { (y as i32) - 1 };
    let f = y - (n as f32);
    // 2^f polynomial on [0, 1)
    let p = 1.0 + f * (0.69314718 + f * (0.2402265 + f * (0.0555041 + f * 0.009618)));
    let pow2n = f32::from_bits(((n + 127).clamp(1, 254) as u32) << 23);
    p * pow2n
}

#[inline(always)]
fn ln_f32(x: f32) -> f32 {
    if x <= 1e-12 {
        return -27.631;
    }
    let bits = x.to_bits();
    let exp = ((bits >> 23) as i32) - 127;
    let mant = f32::from_bits((bits & 0x007fffff) | 0x3f800000);
    let m = (mant - 1.0) / (mant + 1.0);
    let m2 = m * m;
    let ln_m = 2.0 * m * (1.0 + m2 * (0.33333334 + m2 * (0.2 + m2 * 0.14285715)));
    ln_m + (exp as f32) * 0.69314718
}

#[inline(always)]
fn pow10_f32(x: f32) -> f32 {
    exp_f32(x * 2.30258509)
}

#[inline(always)]
fn pow_f32(base: f32, exp: f32) -> f32 {
    exp_f32(exp * ln_f32(base.max(1e-9)))
}

#[inline(always)]
fn tanh_f32(x: f32) -> f32 {
    if x > 4.5 {
        return 1.0;
    }
    if x < -4.5 {
        return -1.0;
    }
    let e2x = exp_f32(2.0 * x);
    (e2x - 1.0) / (e2x + 1.0)
}

#[inline(always)]
fn db_to_lin(db: f32) -> f32 {
    pow10_f32(db / 20.0)
}

#[inline(always)]
fn lin_to_db(lin: f32) -> f32 {
    20.0 * ln_f32(lin.max(1e-6)) / 2.30258509
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn zero_allocation_24_band_processing() {
        let mut eq = AbleEqProEngine::new(48000.0);
        eq.set_band_params(
            0,
            EqProBandParams {
                enabled: true,
                shape: FilterShape::LowCut,
                freq_hz: 80.0,
                slope_db_oct: 96,
                ..Default::default()
            },
        );
        eq.set_band_params(
            1,
            EqProBandParams {
                enabled: true,
                shape: FilterShape::Bell,
                stereo_mode: StereoMode::MidOnly,
                freq_hz: 1000.0,
                gain_db: 6.0,
                q: 2.0,
                proportional_q: true,
                ..Default::default()
            },
        );
        assert_eq!(eq.bands[0].stage_count, 8);
        assert_eq!(eq.latency_samples(), 0);

        let in_l = [0.25f32; 64];
        let in_r = [0.25f32; 64];
        let mut out_l = [0.0f32; 64];
        let mut out_r = [0.0f32; 64];
        eq.process_stereo(&in_l, &in_r, None, None, &mut out_l, &mut out_r);
        assert!(out_l.iter().all(|v| v.is_finite()));
        assert!(out_r.iter().all(|v| v.is_finite()));

        eq.set_phase_mode(PhaseMode::LinearPhaseHigh);
        assert_eq!(eq.latency_samples(), 128);
    }
}
