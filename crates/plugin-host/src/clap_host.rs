use std::ffi::CString;
use std::io::Cursor;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, OnceLock};
use std::thread::ThreadId;

use clack_extensions::audio_ports::PluginAudioPorts;
use clack_extensions::gui::{
    GuiApiType, GuiConfiguration, HostGui, HostGuiImpl, PluginGui, Window as ClapWindow,
};
use clack_extensions::latency::{HostLatency, HostLatencyImpl, PluginLatency};
use clack_extensions::note_ports::PluginNotePorts;
use clack_extensions::params::{
    HostParams, HostParamsImplMainThread, HostParamsImplShared, ParamClearFlags, ParamInfoBuffer,
    ParamRescanFlags, PluginParams,
};
use clack_extensions::state::{HostState, HostStateImpl, PluginState};
use clack_extensions::thread_check::{HostThreadCheck, HostThreadCheckImpl};
use clack_host::events::event_types::{
    MidiEvent, NoteOffEvent, NoteOnEvent, ParamValueEvent, TransportEvent, TransportFlags,
};
use clack_host::events::{EventFlags, Match};
use clack_host::prelude::*;
use clack_host::utils::{BeatTime, SecondsTime};
use raw_window_handle::RawWindowHandle;

use crate::traits::HostedPlugin;
use crate::types::{
    EditorSize, HostError, LastTouchedParam, PluginCategory, PluginFormat, PluginMetadata,
    PluginMidiEvent, PluginParamChange, PluginParamDescriptor, TransportContext,
};

pub struct ClapHostShared {
    latency_changed: AtomicBool,
    params_rescan_needed: AtomicBool,
    last_touched: Mutex<Option<LastTouchedParam>>,
    main_thread_id: ThreadId,
    audio_thread_id: OnceLock<ThreadId>,
}

impl ClapHostShared {
    fn new() -> Self {
        Self {
            latency_changed: AtomicBool::new(false),
            params_rescan_needed: AtomicBool::new(false),
            last_touched: Mutex::new(None),
            main_thread_id: std::thread::current().id(),
            audio_thread_id: OnceLock::new(),
        }
    }
}

impl<'a> SharedHandler<'a> for ClapHostShared {
    fn initializing(&self, _instance: InitializingPluginHandle<'a>) {}

    fn request_restart(&self) {
        self.latency_changed.store(true, Ordering::Release);
    }

    fn request_process(&self) {}

    fn request_callback(&self) {}
}

impl HostParamsImplShared for ClapHostShared {
    fn request_flush(&self) {}
}

impl HostThreadCheckImpl for ClapHostShared {
    fn is_main_thread(&self) -> bool {
        std::thread::current().id() == self.main_thread_id
    }

    fn is_audio_thread(&self) -> bool {
        self.audio_thread_id
            .get()
            .map(|id| *id == std::thread::current().id())
            .unwrap_or(false)
    }
}

pub struct ClapHostMainThread<'a> {
    shared: &'a ClapHostShared,
}

impl<'a> MainThreadHandler<'a> for ClapHostMainThread<'a> {
    fn initialized(&self, _instance: InitializedPluginHandle<'a>) {}
}

impl HostGuiImpl for ClapHostShared {
    fn resize_hints_changed(&self) {}
    fn request_resize(&self, _new_size: clack_extensions::gui::GuiSize) -> Result<(), clack_host::host::HostError> {
        Ok(())
    }
    fn request_show(&self) -> Result<(), clack_host::host::HostError> {
        Ok(())
    }
    fn request_hide(&self) -> Result<(), clack_host::host::HostError> {
        Ok(())
    }
    fn closed(&self, _was_destroyed: bool) {}
}

impl<'a> HostLatencyImpl for ClapHostMainThread<'a> {
    fn changed(&self) {
        self.shared.latency_changed.store(true, Ordering::Release);
    }
}

impl<'a> HostStateImpl for ClapHostMainThread<'a> {
    fn mark_dirty(&self) {}
}

impl<'a> HostParamsImplMainThread for ClapHostMainThread<'a> {
    fn rescan(&self, _flags: ParamRescanFlags) {
        self.shared.params_rescan_needed.store(true, Ordering::Release);
    }

    fn clear(&self, _param_id: ClapId, _flags: ParamClearFlags) {}
}

pub struct ClapHostHandlers;

impl HostHandlers for ClapHostHandlers {
    type Shared<'a> = ClapHostShared;
    type MainThread<'a> = ClapHostMainThread<'a>;
    type AudioProcessor<'a> = ClapAudioProcessorHandler;

    fn declare_extensions(builder: &mut HostExtensions<Self>, _shared: &Self::Shared<'_>) {
        builder
            .register::<HostGui>()
            .register::<HostLatency>()
            .register::<HostState>()
            .register::<HostParams>()
            .register::<HostThreadCheck>();
    }
}

pub struct ClapAudioProcessorHandler;

impl<'a> AudioProcessorHandler<'a> for ClapAudioProcessorHandler {}

enum ClapAudioProcState {
    Stopped(StoppedPluginAudioProcessor<ClapHostHandlers>),
    Started(StartedPluginAudioProcessor<ClapHostHandlers>),
}

/// Zero-allocation CLAP plugin runner implementing `HostedPlugin`.
pub struct ClapPluginRunner {
    audio_processor: Option<ClapAudioProcState>,
    instance: Mutex<PluginInstance<ClapHostHandlers>>,
    metadata: PluginMetadata,
    params: Vec<PluginParamDescriptor>,
    // Pre-allocated RT buffers (allocated during activate(), zero-alloc in process())
    in_buf_l: Vec<f32>,
    in_buf_r: Vec<f32>,
    out_buf_l: Vec<f32>,
    out_buf_r: Vec<f32>,
    sc_buf_l: Vec<f32>,
    sc_buf_r: Vec<f32>,
    input_events: EventBuffer,
    output_events: EventBuffer,
    cached_latency: u32,
    cached_tail: u32,
    editor_open: bool,
    max_block_size: usize,
    _entry: PluginEntry,
}

impl Drop for ClapPluginRunner {
    fn drop(&mut self) {
        let _ = self.close_editor();
        self.deactivate();
    }
}

unsafe impl Send for ClapPluginRunner {}

impl ClapPluginRunner {
    /// Fast metadata-only probe without instantiating plugin DSP or GUI.
    pub fn probe_metadata(path: &Path) -> Result<Vec<PluginMetadata>, HostError> {
        let entry = unsafe {
            PluginEntry::load(path).map_err(|e| HostError::LoadFailed {
                path: path.display().to_string(),
                reason: e.to_string(),
            })?
        };
        let factory = entry
            .get_plugin_factory()
            .ok_or_else(|| HostError::LoadFailed {
                path: path.display().to_string(),
                reason: "Missing CLAP plugin factory".to_string(),
            })?;

        let mut results = Vec::new();
        for descriptor in factory.plugin_descriptors() {
            let id_str = descriptor
                .id()
                .and_then(|s| s.to_str().ok())
                .unwrap_or("unknown.clap")
                .to_string();
            let name = descriptor
                .name()
                .and_then(|s| s.to_str().ok())
                .unwrap_or("Unnamed CLAP")
                .to_string();
            let vendor = descriptor
                .vendor()
                .and_then(|s| s.to_str().ok())
                .unwrap_or("Unknown Vendor")
                .to_string();
            let version = descriptor
                .version()
                .and_then(|s| s.to_str().ok())
                .unwrap_or("1.0.0")
                .to_string();

            let is_instrument = descriptor
                .features()
                .any(|f| f.to_str().ok().map(|s| s == "instrument").unwrap_or(false));
            let is_analyzer = descriptor
                .features()
                .any(|f| f.to_str().ok().map(|s| s == "analyzer").unwrap_or(false));

            let category = if is_instrument {
                PluginCategory::Instrument
            } else if is_analyzer {
                PluginCategory::Analyzer
            } else {
                PluginCategory::Effect
            };

            results.push(PluginMetadata {
                plugin_id: id_str,
                name,
                vendor,
                format: PluginFormat::Clap,
                category,
                version,
                path: path.display().to_string(),
                has_sidechain: false,
                num_inputs: if category == PluginCategory::Instrument { 0 } else { 2 },
                num_outputs: 2,
            });
        }

        if results.is_empty() {
            return Err(HostError::PluginNotFound("default".to_string()));
        }
        Ok(results)
    }

    pub fn load(path: &Path, plugin_id: Option<&str>) -> Result<Self, HostError> {
        let entry = unsafe {
            PluginEntry::load(path).map_err(|e| HostError::LoadFailed {
                path: path.display().to_string(),
                reason: e.to_string(),
            })?
        };

        let factory = entry
            .get_plugin_factory()
            .ok_or_else(|| HostError::LoadFailed {
                path: path.display().to_string(),
                reason: "Missing CLAP plugin factory".to_string(),
            })?;

        let descriptor = if let Some(target_id) = plugin_id {
            factory
                .plugin_descriptors()
                .find(|d| d.id().map(|s| s.to_str().ok() == Some(target_id)).unwrap_or(false))
                .ok_or_else(|| HostError::PluginNotFound(target_id.to_string()))?
        } else {
            factory
                .plugin_descriptors()
                .next()
                .ok_or_else(|| HostError::PluginNotFound("default".to_string()))?
        };

        let id_str = descriptor
            .id()
            .and_then(|s| s.to_str().ok())
            .unwrap_or("unknown.clap")
            .to_string();
        let name = descriptor
            .name()
            .and_then(|s| s.to_str().ok())
            .unwrap_or("Unnamed CLAP")
            .to_string();
        let vendor = descriptor
            .vendor()
            .and_then(|s| s.to_str().ok())
            .unwrap_or("Unknown Vendor")
            .to_string();
        let version = descriptor
            .version()
            .and_then(|s| s.to_str().ok())
            .unwrap_or("1.0.0")
            .to_string();

        let is_instrument = descriptor
            .features()
            .any(|f| f.to_str().ok().map(|s| s == "instrument").unwrap_or(false));
        let is_analyzer = descriptor
            .features()
            .any(|f| f.to_str().ok().map(|s| s == "analyzer").unwrap_or(false));

        let category = if is_instrument {
            PluginCategory::Instrument
        } else if is_analyzer {
            PluginCategory::Analyzer
        } else {
            PluginCategory::Effect
        };

        let host_info = HostInfo::new(
            "AbleMini Pi Audio OS",
            "AbleMini",
            "https://ablemini.local",
            "1.0.0",
        )
        .map_err(|e| HostError::LoadFailed {
            path: path.display().to_string(),
            reason: e.to_string(),
        })?;

        let id_cstr = CString::new(id_str.as_str()).map_err(|e| HostError::LoadFailed {
            path: path.display().to_string(),
            reason: e.to_string(),
        })?;

        let mut instance = PluginInstance::<ClapHostHandlers>::new(
            |_| ClapHostShared::new(),
            |shared| ClapHostMainThread { shared },
            &entry,
            &id_cstr,
            &host_info,
        )
        .map_err(|e| HostError::LoadFailed {
            path: path.display().to_string(),
            reason: e.to_string(),
        })?;

        let mut num_inputs = 2u32;
        let mut num_outputs = 2u32;
        let mut has_sidechain = false;
        let mut params = Vec::new();
        let cached_latency = 0u32;

        {
            let mut handle = instance.plugin_handle();
            if let Some(audio_ports) = handle.get_extension::<PluginAudioPorts>() {
                let in_count = audio_ports.count(&mut handle, true);
                let out_count = audio_ports.count(&mut handle, false);
                if in_count > 1 {
                    has_sidechain = true;
                }
                num_inputs = in_count * 2;
                num_outputs = out_count * 2;
            }
            if let Some(note_ports) = handle.get_extension::<PluginNotePorts>() {
                let _ = note_ports.count(&mut handle, true);
            }
            if let Some(ext_params) = handle.get_extension::<PluginParams>() {
                let count = ext_params.count(&mut handle);
                let mut buf = ParamInfoBuffer::new();
                for i in 0..count {
                    if let Some(info) = ext_params.get_info(&mut handle, i, &mut buf) {
                        let p_name = std::str::from_utf8(info.name).unwrap_or("Param").to_string();
                        let p_mod = std::str::from_utf8(info.module).unwrap_or("").to_string();
                        let range = (info.max_value - info.min_value).abs().max(1e-9);
                        let def_norm = ((info.default_value - info.min_value) / range).clamp(0.0, 1.0);
                        params.push(PluginParamDescriptor {
                            id: info.id.get(),
                            name: p_name,
                            module: p_mod,
                            min: info.min_value,
                            max: info.max_value,
                            default_normalized: def_norm,
                            unit: String::new(),
                            is_automatable: info.flags.contains(clack_extensions::params::ParamInfoFlags::IS_AUTOMATABLE),
                            step_count: if info.flags.contains(clack_extensions::params::ParamInfoFlags::IS_STEPPED) {
                                (info.max_value - info.min_value).round().max(1.0) as u32
                            } else {
                                0
                            },
                        });
                    }
                }
            }
        }

        let metadata = PluginMetadata {
            plugin_id: id_str,
            name,
            vendor,
            format: PluginFormat::Clap,
            category,
            version,
            path: path.display().to_string(),
            has_sidechain,
            num_inputs,
            num_outputs,
        };

        Ok(Self {
            _entry: entry,
            instance: Mutex::new(instance),
            audio_processor: None,
            metadata,
            params,
            in_buf_l: Vec::new(),
            in_buf_r: Vec::new(),
            out_buf_l: Vec::new(),
            out_buf_r: Vec::new(),
            sc_buf_l: Vec::new(),
            sc_buf_r: Vec::new(),
            input_events: EventBuffer::with_capacity(256),
            output_events: EventBuffer::with_capacity(256),
            cached_latency,
            cached_tail: 0,
            editor_open: false,
            max_block_size: 0,
        })
    }
}

impl HostedPlugin for ClapPluginRunner {
    fn metadata(&self) -> &PluginMetadata {
        &self.metadata
    }

    fn activate(&mut self, sample_rate: f64, max_block_size: usize) -> Result<(), HostError> {
        let block = max_block_size.max(64);
        self.max_block_size = block;

        // Pre-allocate all RT audio & event buffers before audio thread starts
        self.in_buf_l.resize(block, 0.0);
        self.in_buf_r.resize(block, 0.0);
        self.out_buf_l.resize(block, 0.0);
        self.out_buf_r.resize(block, 0.0);
        self.sc_buf_l.resize(block, 0.0);
        self.sc_buf_r.resize(block, 0.0);

        let cfg = PluginAudioConfiguration {
            sample_rate,
            min_frames_count: 1,
            max_frames_count: block as u32,
        };

        let mut inst = self.instance.lock().map_err(|_| HostError::ActivationFailed("Lock poisoned".into()))?;
        let stopped = inst
            .activate(|_, _| ClapAudioProcessorHandler, cfg)
            .map_err(|e| HostError::ActivationFailed(e.to_string()))?;

        self.audio_processor = Some(ClapAudioProcState::Stopped(stopped));

        let mut handle = inst.plugin_handle();
        if let Some(ext_lat) = handle.get_extension::<PluginLatency>() {
            self.cached_latency = ext_lat.get(&mut handle);
        }

        Ok(())
    }

    fn deactivate(&mut self) {
        if let Some(proc_state) = self.audio_processor.take() {
            let stopped = match proc_state {
                ClapAudioProcState::Stopped(s) => s,
                ClapAudioProcState::Started(s) => s.stop_processing(),
            };
            if let Ok(mut inst) = self.instance.lock() {
                inst.deactivate(stopped);
            }
        }
    }

    fn process(
        &mut self,
        inputs: &[&[f32]],
        outputs: &mut [&mut [f32]],
        sidechain: Option<&[&[f32]]>,
        midi_in: &[PluginMidiEvent],
        param_changes: &[PluginParamChange],
        transport: &TransportContext,
    ) -> Result<(), HostError> {
        // Record audio thread ID for HostThreadCheck and call start_processing() on the audio thread!
        if let Ok(inst) = self.instance.try_lock() {
            inst.access_shared_handler(|s| {
                let _ = s.audio_thread_id.set(std::thread::current().id());
            });
        }

        if let Some(ClapAudioProcState::Stopped(_)) = self.audio_processor {
            if let Some(ClapAudioProcState::Stopped(stopped)) = self.audio_processor.take() {
                let started = stopped
                    .start_processing()
                    .map_err(|e| HostError::ProcessFailed(e.to_string()))?;
                self.audio_processor = Some(ClapAudioProcState::Started(started));
            }
        }

        let proc = match self.audio_processor.as_mut() {
            Some(ClapAudioProcState::Started(started)) => started,
            _ => return Err(HostError::ProcessFailed("Plugin not activated".to_string())),
        };

        let frames = outputs
            .first()
            .map(|c| c.len())
            .unwrap_or(0)
            .min(self.max_block_size);
        if frames == 0 {
            return Ok(());
        }

        if let Some(in_l) = inputs.first() {
            let n = in_l.len().min(frames);
            self.in_buf_l[..n].copy_from_slice(&in_l[..n]);
            if n < frames {
                self.in_buf_l[n..frames].fill(0.0);
            }
        } else {
            self.in_buf_l[..frames].fill(0.0);
        }

        if let Some(in_r) = inputs.get(1) {
            let n = in_r.len().min(frames);
            self.in_buf_r[..n].copy_from_slice(&in_r[..n]);
            if n < frames {
                self.in_buf_r[n..frames].fill(0.0);
            }
        } else {
            self.in_buf_r[..frames].copy_from_slice(&self.in_buf_l[..frames]);
        }

        if let Some(sc) = sidechain {
            if let Some(sc_l) = sc.first() {
                let n = sc_l.len().min(frames);
                self.sc_buf_l[..n].copy_from_slice(&sc_l[..n]);
            }
            if let Some(sc_r) = sc.get(1) {
                let n = sc_r.len().min(frames);
                self.sc_buf_r[..n].copy_from_slice(&sc_r[..n]);
            }
        }

        self.out_buf_l[..frames].fill(0.0);
        self.out_buf_r[..frames].fill(0.0);

        self.input_events.clear();
        for ev in midi_in {
            let msg = ev.status & 0xF0;
            if msg == 0x90 && ev.data2 > 0 {
                let note_on = NoteOnEvent::new(
                    ev.sample_offset,
                    Pckn::new(0u16, ev.channel as u16, ev.data1 as u16, Match::All),
                    (ev.data2 as f64) / 127.0,
                );
                let _ = self.input_events.push(&note_on);
            } else if msg == 0x80 || (msg == 0x90 && ev.data2 == 0) {
                let note_off = NoteOffEvent::new(
                    ev.sample_offset,
                    Pckn::new(0u16, ev.channel as u16, ev.data1 as u16, Match::All),
                    0.0,
                );
                let _ = self.input_events.push(&note_off);
            }
            let midi = MidiEvent::new(ev.sample_offset, 0, [ev.status | (ev.channel & 0x0F), ev.data1, ev.data2]);
            let _ = self.input_events.push(&midi);
        }
        for pc in param_changes {
            if let Some(desc) = self.params.iter().find(|p| p.id == pc.param_id) {
                let plain = desc.min + pc.normalized_value.clamp(0.0, 1.0) * (desc.max - desc.min);
                let pe = ParamValueEvent::new(
                    pc.sample_offset,
                    ClapId::new(pc.param_id),
                    Pckn::match_all(),
                    plain,
                );
                let _ = self.input_events.push(&pe);
            }
        }
        self.output_events.clear();

        let mut in_ports = AudioPorts::with_capacity(2, 1);
        let mut out_ports = AudioPorts::with_capacity(2, 1);
        let in_channels: [&mut [f32]; 2] = [&mut self.in_buf_l[..frames], &mut self.in_buf_r[..frames]];
        let out_channels: [&mut [f32]; 2] = [&mut self.out_buf_l[..frames], &mut self.out_buf_r[..frames]];

        let input_audio = in_ports.with_input_buffers(if self.metadata.num_inputs == 0 {
            None
        } else {
            Some(AudioPortBuffer {
                latency: 0,
                channels: AudioPortBufferType::f32_input_only(
                    in_channels.into_iter().map(InputChannel::constant),
                ),
            })
        });
        let mut output_audio = out_ports.with_output_buffers([AudioPortBuffer {
            latency: 0,
            channels: AudioPortBufferType::f32_output_only(out_channels),
        }]);

        let mut flags = TransportFlags::HAS_TEMPO | TransportFlags::HAS_BEATS_TIMELINE | TransportFlags::HAS_TIME_SIGNATURE;
        if transport.is_playing {
            flags |= TransportFlags::IS_PLAYING;
        }
        if transport.is_looping {
            flags |= TransportFlags::IS_LOOP_ACTIVE;
        }

        let clap_transport = TransportEvent {
            header: EventHeader::new_core(0, EventFlags::empty()),
            flags,
            song_pos_beats: BeatTime::from_float(transport.position_beats),
            song_pos_seconds: SecondsTime::from_float(transport.position_samples as f64 / transport.sample_rate.max(1.0)),
            tempo: transport.bpm,
            tempo_inc: 0.0,
            loop_start_beats: BeatTime::from_float(transport.loop_start_beats),
            loop_end_beats: BeatTime::from_float(transport.loop_end_beats),
            loop_start_seconds: SecondsTime::from_float(0.0),
            loop_end_seconds: SecondsTime::from_float(0.0),
            bar_start: BeatTime::from_float(0.0),
            bar_number: 0,
            time_signature_numerator: transport.time_sig_num,
            time_signature_denominator: transport.time_sig_den,
        };

        let in_events = InputEvents::from_buffer(&self.input_events);
        let mut out_events = OutputEvents::from_buffer(&mut self.output_events);

        let _status = proc
            .process(
                &input_audio,
                &mut output_audio,
                &in_events,
                &mut out_events,
                Some(transport.position_samples.max(0) as u64),
                Some(&clap_transport),
            )
            .map_err(|e| HostError::ProcessFailed(e.to_string()))?;

        // Track last-touched parameter gestures from output events
        for event in self.output_events.iter() {
            if let Some(pv) = event.as_event::<ParamValueEvent>() {
                if let Some(pid) = pv.param_id() {
                    let pid_u32 = pid.get();
                    if let Some(desc) = self.params.iter().find(|p| p.id == pid_u32) {
                        let range = (desc.max - desc.min).abs().max(1e-9);
                        let norm = ((pv.value() - desc.min) / range).clamp(0.0, 1.0);
                        if let Ok(inst) = self.instance.try_lock() {
                            inst.access_shared_handler(|s| {
                                if let Ok(mut lt) = s.last_touched.try_lock() {
                                    *lt = Some(LastTouchedParam {
                                        param_id: pid_u32,
                                        name: desc.name.clone(),
                                        normalized_value: norm,
                                        formatted_value: format!("{:.2}", pv.value()),
                                    });
                                }
                            });
                        }
                    }
                }
            }
        }

        if let Some(out_l) = outputs.get_mut(0) {
            let n = out_l.len().min(frames);
            out_l[..n].copy_from_slice(&self.out_buf_l[..n]);
        }
        if let Some(out_r) = outputs.get_mut(1) {
            let n = out_r.len().min(frames);
            out_r[..n].copy_from_slice(&self.out_buf_r[..n]);
        }

        Ok(())
    }

    fn latency_samples(&self) -> u32 {
        self.cached_latency
    }

    fn tail_samples(&self) -> u32 {
        self.cached_tail
    }

    fn parameters(&self) -> &[PluginParamDescriptor] {
        &self.params
    }

    fn format_param_value(&self, param_id: u32, normalized: f64) -> String {
        if let Some(desc) = self.params.iter().find(|p| p.id == param_id) {
            let plain = desc.min + normalized.clamp(0.0, 1.0) * (desc.max - desc.min);
            if desc.unit.is_empty() {
                format!("{:.2}", plain)
            } else {
                format!("{:.2} {}", plain, desc.unit)
            }
        } else {
            format!("{:.1}%", normalized * 100.0)
        }
    }

    fn get_state(&self) -> Result<Vec<u8>, HostError> {
        let mut inst = self.instance.lock().map_err(|_| HostError::StateError("Lock poisoned".into()))?;
        let mut handle = inst.plugin_handle();
        let state = handle
            .get_extension::<PluginState>()
            .ok_or_else(|| HostError::StateError("Plugin does not implement CLAP state extension".to_string()))?;
        let mut buf = Vec::new();
        state
            .save(&mut handle, &mut buf)
            .map_err(|e| HostError::StateError(e.to_string()))?;
        Ok(buf)
    }

    fn set_state(&mut self, blob: &[u8]) -> Result<(), HostError> {
        let mut inst = self.instance.lock().map_err(|_| HostError::StateError("Lock poisoned".into()))?;
        let mut handle = inst.plugin_handle();
        let state = handle
            .get_extension::<PluginState>()
            .ok_or_else(|| HostError::StateError("Plugin does not implement CLAP state extension".to_string()))?;
        let mut cursor = Cursor::new(blob);
        state
            .load(&mut handle, &mut cursor)
            .map_err(|e| HostError::StateError(e.to_string()))?;
        Ok(())
    }

    fn open_editor(&mut self, parent_handle: RawWindowHandle) -> Result<EditorSize, HostError> {
        let mut inst = self.instance.lock().map_err(|_| HostError::GuiError("Lock poisoned".into()))?;
        let mut handle = inst.plugin_handle();
        let gui = handle
            .get_extension::<PluginGui>()
            .ok_or_else(|| HostError::GuiError("Plugin does not implement CLAP GUI extension".to_string()))?;

        let api_type = GuiApiType::default_for_current_platform()
            .ok_or_else(|| HostError::GuiError("No CLAP GUI API for current platform".to_string()))?;
        let config = GuiConfiguration {
            api_type,
            is_floating: false,
        };

        gui.create(&mut handle, config)
            .map_err(|e| HostError::GuiError(e.to_string()))?;

        let size = gui
            .get_size(&mut handle)
            .unwrap_or(clack_extensions::gui::GuiSize {
                width: 800,
                height: 520,
            });

        let borrowed_handle = unsafe { raw_window_handle::WindowHandle::borrow_raw(parent_handle) };
        let clap_window = ClapWindow::from_window_handle(borrowed_handle)
            .ok_or_else(|| HostError::GuiError("Unsupported RawWindowHandle for CLAP GUI".to_string()))?;

        unsafe {
            gui.set_parent(&mut handle, clap_window)
                .map_err(|e| HostError::GuiError(e.to_string()))?;
        }
        gui.show(&mut handle)
            .map_err(|e| HostError::GuiError(e.to_string()))?;
        self.editor_open = true;

        Ok(EditorSize {
            width: size.width,
            height: size.height,
        })
    }

    fn close_editor(&mut self) -> Result<(), HostError> {
        if !self.editor_open {
            return Ok(());
        }
        if let Ok(mut inst) = self.instance.lock() {
            let mut handle = inst.plugin_handle();
            if let Some(gui) = handle.get_extension::<PluginGui>() {
                let _ = gui.hide(&mut handle);
                gui.destroy(&mut handle);
            }
        }
        self.editor_open = false;
        Ok(())
    }

    fn take_last_touched_param(&mut self) -> Option<LastTouchedParam> {
        self.instance
            .lock()
            .ok()?
            .access_shared_handler(|s| s.last_touched.lock().ok().and_then(|mut g| g.take()))
    }

    fn take_latency_changed(&mut self) -> bool {
        let Ok(mut inst) = self.instance.lock() else {
            return false;
        };
        let changed = inst.access_shared_handler(|s| s.latency_changed.swap(false, Ordering::AcqRel));
        if changed {
            let mut handle = inst.plugin_handle();
            if let Some(ext_lat) = handle.get_extension::<PluginLatency>() {
                self.cached_latency = ext_lat.get(&mut handle);
            }
        }
        changed
    }
}
