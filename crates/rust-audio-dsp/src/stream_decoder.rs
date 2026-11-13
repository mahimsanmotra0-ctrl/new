//! Background Audio File Decoding & Resampling (`symphonia` + `rubato`)
//!
//! Runs strictly on a dedicated background I/O worker thread (NEVER inside the audio callback),
//! decoding WAV / MP3 / FLAC files and resampling stereo PCM chunks to match the hardware
//! soundcard sample rate, streaming lock-free via `rtrb`.

use std::fs::File;
use std::path::PathBuf;
use std::thread;

use rtrb::Producer;
use rubato::{
    Resampler, SincFixedIn, SincInterpolationParameters, SincInterpolationType, WindowFunction,
};
use symphonia::core::audio::SampleBuffer;
use symphonia::core::codecs::DecoderOptions;
use symphonia::core::formats::FormatOptions;
use symphonia::core::io::MediaSourceStream;
use symphonia::core::meta::MetadataOptions;
use symphonia::core::probe::Hint;

#[repr(C)]
#[derive(Copy, Clone)]
pub struct DecodedStereoFrame {
    pub left: f32,
    pub right: f32,
}

pub fn spawn_audio_stream_decoder(
    path: PathBuf,
    target_sample_rate: usize,
    mut pcm_producer: Producer<DecodedStereoFrame>,
) -> thread::JoinHandle<Result<(), String>> {
    thread::spawn(move || {
        let file = File::open(&path).map_err(|e| format!("Open failed: {e}"))?;
        let mss = MediaSourceStream::new(Box::new(file), Default::default());

        let mut hint = Hint::new();
        if let Some(ext) = path.extension().and_then(|e| e.to_str()) {
            hint.with_extension(ext);
        }

        let probed = symphonia::default::get_probe()
            .format(
                &hint,
                mss,
                &FormatOptions::default(),
                &MetadataOptions::default(),
            )
            .map_err(|e| format!("Probe failed: {e}"))?;

        let mut format = probed.format;
        let track = format
            .default_track()
            .ok_or_else(|| String::from("No decodable audio track found"))?
            .clone();

        let source_sr = track.codec_params.sample_rate.unwrap_or(44100) as usize;
        let mut decoder = symphonia::default::get_codecs()
            .make(&track.codec_params, &DecoderOptions::default())
            .map_err(|e| format!("Codec init failed: {e}"))?;

        let chunk_size = 1024usize;
        let mut resampler = if source_sr != target_sample_rate {
            let params = SincInterpolationParameters {
                sinc_len: 128,
                f_cutoff: 0.95,
                interpolation: SincInterpolationType::Linear,
                oversampling_factor: 128,
                window: WindowFunction::BlackmanHarris2,
            };
            Some(
                SincFixedIn::<f32>::new(
                    target_sample_rate as f64 / source_sr as f64,
                    2.0,
                    params,
                    chunk_size,
                    2,
                )
                .map_err(|e| format!("Resampler init failed: {e}"))?,
            )
        } else {
            None
        };

        let mut pending_l: Vec<f32> = Vec::with_capacity(chunk_size * 2);
        let mut pending_r: Vec<f32> = Vec::with_capacity(chunk_size * 2);

        while let Ok(packet) = format.next_packet() {
            if packet.track_id() != track.id {
                continue;
            }
            if let Ok(decoded) = decoder.decode(&packet) {
                let spec = *decoded.spec();
                let ch_count = spec.channels.count().max(1);
                let mut sample_buf = SampleBuffer::<f32>::new(decoded.capacity() as u64, spec);
                sample_buf.copy_interleaved_ref(decoded);
                let samples = sample_buf.samples();

                for frame in samples.chunks(ch_count) {
                    let l = frame[0];
                    let r = if ch_count > 1 { frame[1] } else { l };
                    pending_l.push(l);
                    pending_r.push(r);
                }

                if let Some(res) = resampler.as_mut() {
                    while pending_l.len() >= chunk_size && pending_r.len() >= chunk_size {
                        let in_l: Vec<f32> = pending_l.drain(..chunk_size).collect();
                        let in_r: Vec<f32> = pending_r.drain(..chunk_size).collect();
                        if let Ok(out) = res.process(&[in_l, in_r], None) {
                            for i in 0..out[0].len() {
                                let frame = DecodedStereoFrame {
                                    left: out[0][i],
                                    right: out[1][i],
                                };
                                while pcm_producer.push(frame).is_err() {
                                    thread::yield_now();
                                }
                            }
                        }
                    }
                } else {
                    for i in 0..pending_l.len() {
                        let frame = DecodedStereoFrame {
                            left: pending_l[i],
                            right: pending_r[i],
                        };
                        while pcm_producer.push(frame).is_err() {
                            thread::yield_now();
                        }
                    }
                    pending_l.clear();
                    pending_r.clear();
                }
            }
        }

        Ok(())
    })
}
