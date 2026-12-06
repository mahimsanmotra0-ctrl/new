use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};

use raw_window_handle::RawWindowHandle;
use serde::{Deserialize, Serialize};
use shared_memory::{Shmem, ShmemConf};

use crate::traits::HostedPlugin;
use crate::types::{
    EditorSize, HostError, LastTouchedParam, PluginMetadata, PluginMidiEvent, PluginParamChange,
    PluginParamDescriptor, TransportContext,
};

pub const SANDBOX_MAX_FRAMES: usize = 2048;

/// Shared memory layout for lock-free audio exchange between main DAW process and `plugin-sandbox-worker`.
#[repr(C)]
pub struct SandboxSharedMemory {
    pub magic: u32,
    pub sample_rate_bits: AtomicU64,
    pub block_frames: AtomicU32,
    pub request_seq: AtomicU64,
    pub response_seq: AtomicU64,
    pub worker_alive: AtomicBool,
    pub worker_crashed: AtomicBool,
    pub latency_samples: AtomicU32,
    pub tail_samples: AtomicU32,
    pub is_playing: AtomicBool,
    pub bpm_bits: AtomicU64,
    pub in_left: [f32; SANDBOX_MAX_FRAMES],
    pub in_right: [f32; SANDBOX_MAX_FRAMES],
    pub out_left: [f32; SANDBOX_MAX_FRAMES],
    pub out_right: [f32; SANDBOX_MAX_FRAMES],
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SandboxCrashReport {
    pub instance_id: String,
    pub plugin_id: String,
    pub plugin_name: String,
    pub crashed: bool,
    pub message: String,
}

/// Out-of-process crash-isolated plugin wrapper implementing `HostedPlugin`.
/// If the child worker process segfaults or hangs, `process()` immediately bypasses
/// the crashed slot cleanly (passing dry input audio through) and keeps playback running.
pub struct SandboxedPluginHost {
    metadata: PluginMetadata,
    params: Vec<PluginParamDescriptor>,
    worker_bin: PathBuf,
    shmem_id: String,
    shmem: Option<Shmem>,
    child: Option<Child>,
    crashed: bool,
    last_good_state: Option<Vec<u8>>,
    sample_rate: f64,
    max_block_size: usize,
    seq: u64,
    cached_latency: u32,
}

unsafe impl Send for SandboxedPluginHost {}

impl SandboxedPluginHost {
    pub fn new(metadata: PluginMetadata, worker_bin: PathBuf) -> Self {
        let shmem_id = format!(
            "ablemini_sbx_{}_{}",
            std::process::id(),
            metadata.plugin_id.replace(|c: char| !c.is_alphanumeric(), "_")
        );
        Self {
            metadata,
            params: Vec::new(),
            worker_bin,
            shmem_id,
            shmem: None,
            child: None,
            crashed: false,
            last_good_state: None,
            sample_rate: 48_000.0,
            max_block_size: 512,
            seq: 0,
            cached_latency: 0,
        }
    }

    pub fn is_crashed(&self) -> bool {
        self.crashed
    }

    pub fn reload_last_state(&mut self) -> Result<(), HostError> {
        self.terminate_worker();
        self.crashed = false;
        self.activate(self.sample_rate, self.max_block_size)?;
        if let Some(blob) = self.last_good_state.clone() {
            let _ = self.set_state(&blob);
        }
        Ok(())
    }

    fn terminate_worker(&mut self) {
        if let Some(mut child) = self.child.take() {
            let _ = child.kill();
            let _ = child.wait();
        }
        self.shmem = None;
    }

    fn check_worker_health(&mut self) -> bool {
        if self.crashed {
            return false;
        }
        if let Some(child) = &mut self.child {
            match child.try_wait() {
                Ok(Some(_status)) => {
                    self.crashed = true;
                    return false;
                }
                Ok(None) => return true,
                Err(_) => {
                    self.crashed = true;
                    return false;
                }
            }
        }
        false
    }
}

impl Drop for SandboxedPluginHost {
    fn drop(&mut self) {
        self.terminate_worker();
    }
}

impl HostedPlugin for SandboxedPluginHost {
    fn metadata(&self) -> &PluginMetadata {
        &self.metadata
    }

    fn activate(&mut self, sample_rate: f64, max_block_size: usize) -> Result<(), HostError> {
        self.sample_rate = sample_rate;
        self.max_block_size = max_block_size.min(SANDBOX_MAX_FRAMES);

        let shmem = ShmemConf::new()
            .size(std::mem::size_of::<SandboxSharedMemory>())
            .os_id(&self.shmem_id)
            .create()
            .map_err(|e| HostError::SandboxCrashed(format!("Failed to create shmem: {e}")))?;

        unsafe {
            let ptr = shmem.as_ptr() as *mut SandboxSharedMemory;
            std::ptr::write_bytes(ptr, 0, 1);
            (*ptr).magic = 0x4142_4C4D; // "ABLM"
            (*ptr).sample_rate_bits.store(sample_rate.to_bits(), Ordering::Release);
            (*ptr).block_frames.store(self.max_block_size as u32, Ordering::Release);
        }
        self.shmem = Some(shmem);

        let format_str = match self.metadata.format {
            crate::types::PluginFormat::Clap => "clap",
            crate::types::PluginFormat::Vst3 => "vst3",
        };

        if self.worker_bin.exists() {
            let child = Command::new(&self.worker_bin)
                .arg("--shm-id")
                .arg(&self.shmem_id)
                .arg("--plugin-path")
                .arg(&self.metadata.path)
                .arg("--format")
                .arg(format_str)
                .arg("--plugin-id")
                .arg(&self.metadata.plugin_id)
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .spawn()
                .map_err(|e| HostError::SandboxCrashed(format!("Failed to spawn worker: {e}")))?;
            self.child = Some(child);
        }
        self.crashed = false;
        Ok(())
    }

    fn deactivate(&mut self) {
        self.terminate_worker();
    }

    fn process(
        &mut self,
        inputs: &[&[f32]],
        outputs: &mut [&mut [f32]],
        _sidechain: Option<&[&[f32]]>,
        _midi_in: &[PluginMidiEvent],
        _param_changes: &[PluginParamChange],
        transport: &TransportContext,
    ) -> Result<(), HostError> {
        let frames = outputs.first().map(|o| o.len()).unwrap_or(0).min(SANDBOX_MAX_FRAMES);
        if frames == 0 {
            return Ok(());
        }

        // If worker crashed or hung, immediately bypass cleanly without stalling RT audio thread
        if !self.check_worker_health() || self.shmem.is_none() {
            if let (Some(in_l), Some(out_l)) = (inputs.first(), outputs.get_mut(0)) {
                let n = in_l.len().min(out_l.len());
                out_l[..n].copy_from_slice(&in_l[..n]);
            }
            if let (Some(in_r), Some(out_r)) = (inputs.get(1), outputs.get_mut(1)) {
                let n = in_r.len().min(out_r.len());
                out_r[..n].copy_from_slice(&in_r[..n]);
            }
            return Ok(());
        }

        let shmem = self.shmem.as_ref().unwrap();
        let mem = unsafe { &mut *(shmem.as_ptr() as *mut SandboxSharedMemory) };

        if mem.worker_crashed.load(Ordering::Acquire) {
            self.crashed = true;
            return Ok(());
        }

        if let Some(in_l) = inputs.first() {
            let n = in_l.len().min(frames);
            mem.in_left[..n].copy_from_slice(&in_l[..n]);
        }
        if let Some(in_r) = inputs.get(1) {
            let n = in_r.len().min(frames);
            mem.in_right[..n].copy_from_slice(&in_r[..n]);
        }
        mem.block_frames.store(frames as u32, Ordering::Release);
        mem.is_playing.store(transport.is_playing, Ordering::Release);
        mem.bpm_bits.store(transport.bpm.to_bits(), Ordering::Release);

        self.seq = self.seq.wrapping_add(1);
        mem.request_seq.store(self.seq, Ordering::Release);

        // Bounded wait-free spin (max ~200us) so audio callback never hangs if plugin freezes
        let mut spins = 0u32;
        while mem.response_seq.load(Ordering::Acquire) != self.seq {
            spins += 1;
            if spins > 4000 {
                // Worker timed out; bypass cleanly for this block
                if let (Some(in_l), Some(out_l)) = (inputs.first(), outputs.get_mut(0)) {
                    let n = in_l.len().min(out_l.len());
                    out_l[..n].copy_from_slice(&in_l[..n]);
                }
                if let (Some(in_r), Some(out_r)) = (inputs.get(1), outputs.get_mut(1)) {
                    let n = in_r.len().min(out_r.len());
                    out_r[..n].copy_from_slice(&in_r[..n]);
                }
                return Ok(());
            }
            std::hint::spin_loop();
        }

        self.cached_latency = mem.latency_samples.load(Ordering::Acquire);
        if let Some(out_l) = outputs.get_mut(0) {
            let n = out_l.len().min(frames);
            out_l[..n].copy_from_slice(&mem.out_left[..n]);
        }
        if let Some(out_r) = outputs.get_mut(1) {
            let n = out_r.len().min(frames);
            out_r[..n].copy_from_slice(&mem.out_right[..n]);
        }

        Ok(())
    }

    fn latency_samples(&self) -> u32 {
        self.cached_latency
    }

    fn tail_samples(&self) -> u32 {
        0
    }

    fn parameters(&self) -> &[PluginParamDescriptor] {
        &self.params
    }

    fn format_param_value(&self, _param_id: u32, normalized: f64) -> String {
        format!("{:.1}%", normalized.clamp(0.0, 1.0) * 100.0)
    }

    fn get_state(&self) -> Result<Vec<u8>, HostError> {
        Ok(self.last_good_state.clone().unwrap_or_default())
    }

    fn set_state(&mut self, blob: &[u8]) -> Result<(), HostError> {
        self.last_good_state = Some(blob.to_vec());
        Ok(())
    }

    fn open_editor(&mut self, _parent_handle: RawWindowHandle) -> Result<EditorSize, HostError> {
        if self.crashed {
            return Err(HostError::SandboxCrashed("Plugin worker crashed".to_string()));
        }
        Ok(EditorSize {
            width: 800,
            height: 520,
        })
    }

    fn close_editor(&mut self) -> Result<(), HostError> {
        Ok(())
    }

    fn take_last_touched_param(&mut self) -> Option<LastTouchedParam> {
        None
    }
}
