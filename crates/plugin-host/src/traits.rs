use raw_window_handle::RawWindowHandle;

use crate::types::{
    EditorSize, HostError, LastTouchedParam, PluginMetadata, PluginMidiEvent, PluginParamChange,
    PluginParamDescriptor, TransportContext,
};

/// Unified trait abstraction wrapping both `ClapPluginRunner` and `Vst3PluginRunner`
/// (as well as `SandboxedPluginHost`) so the Mixer, Track Rack, Studio Browser,
/// Automation Engine, and Project Serializer treat CLAP and VST3 plugins identically.
pub trait HostedPlugin: Send {
    fn metadata(&self) -> &PluginMetadata;

    fn activate(&mut self, sample_rate: f64, max_block_size: usize) -> Result<(), HostError>;

    fn deactivate(&mut self);

    fn process(
        &mut self,
        inputs: &[&[f32]],
        outputs: &mut [&mut [f32]],
        sidechain: Option<&[&[f32]]>,
        midi_in: &[PluginMidiEvent],
        param_changes: &[PluginParamChange],
        transport: &TransportContext,
    ) -> Result<(), HostError>;

    fn latency_samples(&self) -> u32;

    fn tail_samples(&self) -> u32;

    fn parameters(&self) -> &[PluginParamDescriptor];

    fn format_param_value(&self, param_id: u32, normalized: f64) -> String;

    fn get_state(&self) -> Result<Vec<u8>, HostError>;

    fn set_state(&mut self, blob: &[u8]) -> Result<(), HostError>;

    fn open_editor(&mut self, parent_handle: RawWindowHandle) -> Result<EditorSize, HostError>;

    fn close_editor(&mut self) -> Result<(), HostError>;

    fn take_last_touched_param(&mut self) -> Option<LastTouchedParam> {
        None
    }

    fn take_latency_changed(&mut self) -> bool {
        false
    }
}

/// Zero-allocation pre-allocated stereo delay line for Universal Wet/Dry Parallel Blend (0-100%)
/// with automatic phase-aligned latency compensation on the dry path.
pub struct WetDryProcessor {
    dry_ring_l: Vec<f32>,
    dry_ring_r: Vec<f32>,
    write_pos: usize,
    latency_samples: usize,
    max_latency: usize,
    scratch_wet_l: Vec<f32>,
    scratch_wet_r: Vec<f32>,
}

impl WetDryProcessor {
    pub fn new(max_latency_samples: usize, max_block_size: usize) -> Self {
        let cap = (max_latency_samples + max_block_size + 64).max(1024);
        Self {
            dry_ring_l: vec![0.0; cap],
            dry_ring_r: vec![0.0; cap],
            write_pos: 0,
            latency_samples: 0,
            max_latency: cap.saturating_sub(max_block_size + 1),
            scratch_wet_l: vec![0.0; max_block_size.max(64)],
            scratch_wet_r: vec![0.0; max_block_size.max(64)],
        }
    }

    /// Call on main/worker thread during activate() or when plugin reports latency change.
    pub fn configure(&mut self, latency_samples: u32, max_block_size: usize) {
        let lat = latency_samples as usize;
        if lat > self.max_latency {
            let new_cap = lat + max_block_size + 64;
            self.dry_ring_l.resize(new_cap, 0.0);
            self.dry_ring_r.resize(new_cap, 0.0);
            self.max_latency = lat;
        }
        if self.scratch_wet_l.len() < max_block_size {
            self.scratch_wet_l.resize(max_block_size, 0.0);
            self.scratch_wet_r.resize(max_block_size, 0.0);
        }
        self.latency_samples = lat;
    }

    pub fn reset(&mut self) {
        self.dry_ring_l.fill(0.0);
        self.dry_ring_r.fill(0.0);
        self.write_pos = 0;
    }

    /// Zero-allocation real-time wet/dry parallel blend.
    /// `wet_mix` is clamped to `0.0..=1.0`.
    /// `outputs` initially contains the wet signal produced by `plugin.process()`.
    #[inline]
    pub fn blend_stereo_in_place(
        &mut self,
        dry_in_l: &[f32],
        dry_in_r: &[f32],
        wet_out_l: &mut [f32],
        wet_out_r: &mut [f32],
        wet_mix: f32,
    ) {
        let frames = wet_out_l.len().min(wet_out_r.len()).min(dry_in_l.len()).min(dry_in_r.len());
        let wet = wet_mix.clamp(0.0, 1.0);
        let dry = 1.0 - wet;
        let cap = self.dry_ring_l.len();
        let delay = self.latency_samples.min(cap.saturating_sub(1));

        for i in 0..frames {
            self.dry_ring_l[self.write_pos] = dry_in_l[i];
            self.dry_ring_r[self.write_pos] = dry_in_r[i];

            let read_pos = (self.write_pos + cap - delay) % cap;
            let delayed_dry_l = self.dry_ring_l[read_pos];
            let delayed_dry_r = self.dry_ring_r[read_pos];

            wet_out_l[i] = delayed_dry_l * dry + wet_out_l[i] * wet;
            wet_out_r[i] = delayed_dry_r * dry + wet_out_r[i] * wet;

            self.write_pos = (self.write_pos + 1) % cap;
        }
    }

    pub fn latency_samples(&self) -> usize {
        self.latency_samples
    }
}
