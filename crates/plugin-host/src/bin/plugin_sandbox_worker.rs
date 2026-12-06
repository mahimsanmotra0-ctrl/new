use std::path::PathBuf;
use std::sync::atomic::Ordering;

use plugin_host::sandbox::SandboxSharedMemory;
use plugin_host::{ClapPluginRunner, HostedPlugin, TransportContext, Vst3PluginRunner};
use shared_memory::ShmemConf;

fn main() {
    let args: Vec<String> = std::env::args().collect();

    let get_arg = |flag: &str| -> Option<String> {
        args.iter()
            .position(|a| a == flag)
            .and_then(|i| args.get(i + 1))
            .cloned()
    };

    let Some(shm_id) = get_arg("--shm-id") else {
        eprintln!("Missing --shm-id");
        std::process::exit(2);
    };
    let Some(plugin_path) = get_arg("--plugin-path") else {
        eprintln!("Missing --plugin-path");
        std::process::exit(2);
    };
    let format = get_arg("--format").unwrap_or_else(|| "vst3".to_string());
    let plugin_id = get_arg("--plugin-id");

    let shmem = match ShmemConf::new().os_id(&shm_id).open() {
        Ok(s) => s,
        Err(e) => {
            eprintln!("Failed to open shared memory {shm_id}: {e}");
            std::process::exit(3);
        }
    };

    let mem = unsafe { &mut *(shmem.as_ptr() as *mut SandboxSharedMemory) };
    let sample_rate = f64::from_bits(mem.sample_rate_bits.load(Ordering::Acquire)).max(44100.0);
    let block_frames = (mem.block_frames.load(Ordering::Acquire) as usize).clamp(64, 2048);

    let path = PathBuf::from(&plugin_path);
    let mut plugin: Box<dyn HostedPlugin> = if format.eq_ignore_ascii_case("clap") {
        match ClapPluginRunner::load(&path, plugin_id.as_deref()) {
            Ok(p) => Box::new(p),
            Err(e) => {
                eprintln!("CLAP load failed: {e}");
                mem.worker_crashed.store(true, Ordering::Release);
                std::process::exit(4);
            }
        }
    } else {
        match Vst3PluginRunner::load(&path, plugin_id.as_deref()) {
            Ok(p) => Box::new(p),
            Err(e) => {
                eprintln!("VST3 load failed: {e}");
                mem.worker_crashed.store(true, Ordering::Release);
                std::process::exit(4);
            }
        }
    };

    if let Err(e) = plugin.activate(sample_rate, block_frames) {
        eprintln!("Activation failed: {e}");
        mem.worker_crashed.store(true, Ordering::Release);
        std::process::exit(5);
    }

    mem.latency_samples
        .store(plugin.latency_samples(), Ordering::Release);
    mem.tail_samples
        .store(plugin.tail_samples(), Ordering::Release);
    mem.worker_alive.store(true, Ordering::Release);

    let mut out_l = vec![0.0f32; block_frames];
    let mut out_r = vec![0.0f32; block_frames];
    let mut last_seq = 0u64;

    loop {
        let req_seq = mem.request_seq.load(Ordering::Acquire);
        if req_seq == last_seq {
            std::thread::yield_now();
            continue;
        }
        last_seq = req_seq;

        let frames = (mem.block_frames.load(Ordering::Acquire) as usize).min(block_frames);
        let transport = TransportContext {
            is_playing: mem.is_playing.load(Ordering::Acquire),
            bpm: f64::from_bits(mem.bpm_bits.load(Ordering::Acquire)).max(20.0),
            sample_rate,
            ..Default::default()
        };

        let in_l = &mem.in_left[..frames];
        let in_r = &mem.in_right[..frames];
        let inputs: [&[f32]; 2] = [in_l, in_r];
        let mut outputs: [&mut [f32]; 2] = [&mut out_l[..frames], &mut out_r[..frames]];

        let _ = plugin.process(&inputs, &mut outputs, None, &[], &[], &transport);

        mem.out_left[..frames].copy_from_slice(&out_l[..frames]);
        mem.out_right[..frames].copy_from_slice(&out_r[..frames]);
        mem.latency_samples
            .store(plugin.latency_samples(), Ordering::Release);
        mem.response_seq.store(req_seq, Ordering::Release);
    }
}
