//! Native OS Low-Latency Audio Host Driver Integration (`cpal` + `rtrb`)
//!
//! Strictly enforces the Two-Thread Model:
//! - UI Thread owns the `rtrb::Producer<EngineCommand>`
//! - High-Priority Audio Callback Thread owns `rtrb::Consumer<EngineCommand>` and `RustAudioDspEngine`
//! - ZERO heap allocations (`Vec`, `Box`, `String`), ZERO mutex locks, ZERO logging in audio callback.

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use rtrb::{Consumer, Producer, RingBuffer};

use crate::{EngineCommand, RustAudioDspEngine, BLOCK_SIZE};

pub struct NativeAudioHost {
    pub cmd_producer: Producer<EngineCommand>,
    pub sample_rate: f32,
    pub _stream: cpal::Stream,
}

pub fn start_native_audio_engine(ring_capacity: usize) -> Result<NativeAudioHost, String> {
    let host = cpal::default_host();
    let device = host
        .default_output_device()
        .ok_or_else(|| String::from("No native audio output device available"))?;

    let default_cfg = device
        .default_output_config()
        .map_err(|e| format!("Failed to query default audio config: {e}"))?;

    let sample_rate = default_cfg.sample_rate().0 as f32;
    let channels = default_cfg.channels() as usize;

    let mut config: cpal::StreamConfig = default_cfg.into();
    // Sub-5ms low-latency buffer request (128 samples @ 48kHz ~ 2.66ms)
    config.buffer_size = cpal::BufferSize::Fixed(BLOCK_SIZE as u32);

    let (cmd_producer, mut cmd_consumer): (Producer<EngineCommand>, Consumer<EngineCommand>) =
        RingBuffer::new(ring_capacity.max(64));

    // Pre-allocated engine moves into real-time audio callback thread: zero further allocations!
    let mut engine = RustAudioDspEngine::new(sample_rate);

    let stream = device
        .build_output_stream(
            &config,
            move |output: &mut [f32], _: &cpal::OutputCallbackInfo| {
                // Drain lock-free rtrb command queue (wait-free, zero alloc, zero locks, zero println!)
                while let Ok(cmd) = cmd_consumer.pop() {
                    let _ = engine.cmd_ring.push(cmd);
                }

                let total_frames = output.len() / channels.max(1);
                let mut offset_frame = 0;

                while offset_frame < total_frames {
                    let chunk = (total_frames - offset_frame).min(BLOCK_SIZE);
                    engine.process(chunk);

                    for i in 0..chunk {
                        let base = (offset_frame + i) * channels;
                        if channels >= 2 {
                            output[base] = engine.out_left[i];
                            output[base + 1] = engine.out_right[i];
                            for ch in 2..channels {
                                output[base + ch] = 0.0;
                            }
                        } else if channels == 1 {
                            output[base] = 0.5 * (engine.out_left[i] + engine.out_right[i]);
                        }
                    }

                    offset_frame += chunk;
                }
            },
            |_err| {
                // Real-time thread: intentionally no println! or heap operations
            },
            None,
        )
        .map_err(|e| format!("Failed to open low-latency cpal stream: {e}"))?;

    stream
        .play()
        .map_err(|e| format!("Failed to start cpal stream: {e}"))?;

    Ok(NativeAudioHost {
        cmd_producer,
        sample_rate,
        _stream: stream,
    })
}
