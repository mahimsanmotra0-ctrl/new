use std::ffi::{c_void, CString};
use std::path::{Path, PathBuf};
use std::ptr::null_mut;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use libloading::Library;
use raw_window_handle::RawWindowHandle;
use vst3::Steinberg::Vst::{
    AudioBusBuffers, Event, Event_, IAudioProcessor, IAudioProcessorTrait, IComponent,
    IComponentHandler, IComponentHandlerTrait, IComponentTrait, IConnectionPoint,
    IConnectionPointTrait, IEditController, IEditControllerTrait, IEventList, IEventListTrait,
    IHostApplication, IHostApplicationTrait, IParamValueQueue, IParamValueQueueTrait,
    IParameterChanges, IParameterChangesTrait, MediaTypes_, NoteOffEvent, NoteOnEvent,
    ParameterInfo, ProcessContext, ProcessData, ProcessModes_, SymbolicSampleSizes_,
};
use vst3::Steinberg::{
    kResultOk, tresult, FUnknown, IBStream, IBStreamTrait, IPlugView, IPlugViewTrait,
    IPluginBaseTrait, IPluginFactory, IPluginFactory2, IPluginFactory2Trait, IPluginFactoryTrait,
    PClassInfo, PClassInfo2, TUID, ViewRect,
};
use vst3::{Class, ComPtr, ComWrapper, Interface};

use crate::traits::HostedPlugin;
use crate::types::{
    EditorSize, HostError, LastTouchedParam, PluginCategory, PluginFormat, PluginMetadata,
    PluginMidiEvent, PluginParamChange, PluginParamDescriptor, TransportContext,
};

fn resolve_vst3_binary(bundle_path: &Path) -> PathBuf {
    if bundle_path.is_file() {
        return bundle_path.to_path_buf();
    }
    let stem = bundle_path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("plugin");

    #[cfg(target_os = "windows")]
    {
        let candidate = bundle_path
            .join("Contents")
            .join("x86_64-win")
            .join(format!("{stem}.vst3"));
        if candidate.exists() {
            return candidate;
        }
    }
    #[cfg(target_os = "macos")]
    {
        let candidate = bundle_path.join("Contents").join("MacOS").join(stem);
        if candidate.exists() {
            return candidate;
        }
    }
    #[cfg(target_os = "linux")]
    {
        for arch in &["x86_64-linux", "aarch64-linux"] {
            let candidate = bundle_path
                .join("Contents")
                .join(arch)
                .join(format!("{stem}.so"));
            if candidate.exists() {
                return candidate;
            }
        }
    }
    bundle_path.to_path_buf()
}

fn cstr_from_i8(slice: &[i8]) -> String {
    let bytes: Vec<u8> = slice
        .iter()
        .take_while(|&&c| c != 0)
        .map(|&c| c as u8)
        .collect();
    String::from_utf8_lossy(&bytes).to_string()
}

fn str_from_u16(slice: &[u16]) -> String {
    let len = slice.iter().position(|&c| c == 0).unwrap_or(slice.len());
    String::from_utf16_lossy(&slice[..len])
}

/// In-memory `IBStream` for VST3 `getState` / `setState`.
struct MemoryBStream {
    data: Mutex<Vec<u8>>,
    pos: Mutex<usize>,
}

impl MemoryBStream {
    fn new(initial: Vec<u8>) -> Self {
        Self {
            data: Mutex::new(initial),
            pos: Mutex::new(0),
        }
    }

    fn take_bytes(&self) -> Vec<u8> {
        self.data.lock().map(|g| g.clone()).unwrap_or_default()
    }
}

impl Class for MemoryBStream {
    type Interfaces = (IBStream,);
}

impl IBStreamTrait for MemoryBStream {
    unsafe fn read(&self, buffer: *mut c_void, num_bytes: i32, num_bytes_read: *mut i32) -> tresult {
        if buffer.is_null() || num_bytes < 0 {
            return vst3::Steinberg::kInvalidArgument;
        }
        let data = self.data.lock().unwrap();
        let mut pos = self.pos.lock().unwrap();
        let avail = data.len().saturating_sub(*pos);
        let to_read = (num_bytes as usize).min(avail);
        if to_read > 0 {
            std::ptr::copy_nonoverlapping(data.as_ptr().add(*pos), buffer as *mut u8, to_read);
            *pos += to_read;
        }
        if !num_bytes_read.is_null() {
            *num_bytes_read = to_read as i32;
        }
        kResultOk
    }

    unsafe fn write(&self, buffer: *mut c_void, num_bytes: i32, num_bytes_written: *mut i32) -> tresult {
        if buffer.is_null() || num_bytes < 0 {
            return vst3::Steinberg::kInvalidArgument;
        }
        let mut data = self.data.lock().unwrap();
        let mut pos = self.pos.lock().unwrap();
        let slice = std::slice::from_raw_parts(buffer as *const u8, num_bytes as usize);
        let end = *pos + slice.len();
        if end > data.len() {
            data.resize(end, 0);
        }
        data[*pos..end].copy_from_slice(slice);
        *pos = end;
        if !num_bytes_written.is_null() {
            *num_bytes_written = num_bytes;
        }
        kResultOk
    }

    unsafe fn seek(&self, pos_offset: i64, mode: i32, result: *mut i64) -> tresult {
        let data = self.data.lock().unwrap();
        let mut pos = self.pos.lock().unwrap();
        let next = match mode {
            0 => pos_offset,
            1 => *pos as i64 + pos_offset,
            2 => data.len() as i64 + pos_offset,
            _ => return vst3::Steinberg::kInvalidArgument,
        };
        if next < 0 {
            return vst3::Steinberg::kInvalidArgument;
        }
        *pos = next as usize;
        if !result.is_null() {
            *result = *pos as i64;
        }
        kResultOk
    }

    unsafe fn tell(&self, pos_out: *mut i64) -> tresult {
        let pos = self.pos.lock().unwrap();
        if !pos_out.is_null() {
            *pos_out = *pos as i64;
        }
        kResultOk
    }
}

struct HostApplication;

impl Class for HostApplication {
    type Interfaces = (IHostApplication,);
}

impl IHostApplicationTrait for HostApplication {
    unsafe fn getName(&self, name: *mut [u16; 128]) -> tresult {
        if !name.is_null() {
            let app_name: Vec<u16> = "AbleMini Pi Audio OS\0".encode_utf16().collect();
            let dst = &mut *name;
            let len = app_name.len().min(128);
            dst[..len].copy_from_slice(&app_name[..len]);
        }
        kResultOk
    }

    unsafe fn createInstance(
        &self,
        _cid: *mut TUID,
        _iid: *mut TUID,
        obj: *mut *mut c_void,
    ) -> tresult {
        if !obj.is_null() {
            *obj = null_mut();
        }
        vst3::Steinberg::kNotImplemented
    }
}

struct Vst3ComponentHandler {
    latency_changed: Arc<AtomicBool>,
    last_touched: Arc<Mutex<Option<LastTouchedParam>>>,
    params: Arc<Vec<PluginParamDescriptor>>,
}

impl Class for Vst3ComponentHandler {
    type Interfaces = (IComponentHandler,);
}

impl IComponentHandlerTrait for Vst3ComponentHandler {
    unsafe fn beginEdit(&self, _id: u32) -> tresult {
        kResultOk
    }

    unsafe fn performEdit(&self, id: u32, value_normalized: f64) -> tresult {
        if let Some(desc) = self.params.iter().find(|p| p.id == id) {
            if let Ok(mut guard) = self.last_touched.lock() {
                *guard = Some(LastTouchedParam {
                    param_id: id,
                    name: desc.name.clone(),
                    normalized_value: value_normalized.clamp(0.0, 1.0),
                    formatted_value: format!("{:.1}%", value_normalized.clamp(0.0, 1.0) * 100.0),
                });
            }
        }
        kResultOk
    }

    unsafe fn endEdit(&self, _id: u32) -> tresult {
        kResultOk
    }

    unsafe fn restartComponent(&self, flags: i32) -> tresult {
        // kLatencyChanged = 1 << 3
        if (flags & (1 << 3)) != 0 || flags != 0 {
            self.latency_changed.store(true, Ordering::Release);
        }
        kResultOk
    }
}

/// Pre-allocated parameter queue for zero-allocation RT audio processing.
struct RtParamQueue {
    param_id: u32,
    points: Vec<(i32, f64)>,
    count: usize,
}

impl RtParamQueue {
    fn new(capacity: usize) -> Self {
        Self {
            param_id: 0,
            points: vec![(0, 0.0); capacity],
            count: 0,
        }
    }
}

impl Class for RtParamQueue {
    type Interfaces = (IParamValueQueue,);
}

impl IParamValueQueueTrait for RtParamQueue {
    unsafe fn getParameterId(&self) -> u32 {
        self.param_id
    }

    unsafe fn getPointCount(&self) -> i32 {
        self.count as i32
    }

    unsafe fn getPoint(&self, index: i32, sample_offset: *mut i32, value: *mut f64) -> tresult {
        let idx = index as usize;
        if idx >= self.count {
            return vst3::Steinberg::kInvalidArgument;
        }
        let (off, val) = self.points[idx];
        if !sample_offset.is_null() {
            *sample_offset = off;
        }
        if !value.is_null() {
            *value = val;
        }
        kResultOk
    }

    unsafe fn addPoint(&self, _sample_offset: i32, _value: f64, _index: *mut i32) -> tresult {
        kResultOk
    }
}

struct RtParamChanges {
    queues: Vec<ComWrapper<RtParamQueue>>,
    active_count: Mutex<usize>,
}

impl RtParamChanges {
    fn new(max_queues: usize) -> Self {
        let mut queues = Vec::with_capacity(max_queues);
        for _ in 0..max_queues {
            queues.push(ComWrapper::new(RtParamQueue::new(16)));
        }
        Self {
            queues,
            active_count: Mutex::new(0),
        }
    }
}

impl Class for RtParamChanges {
    type Interfaces = (IParameterChanges,);
}

impl IParameterChangesTrait for RtParamChanges {
    unsafe fn getParameterCount(&self) -> i32 {
        *self.active_count.lock().unwrap() as i32
    }

    unsafe fn getParameterData(&self, index: i32) -> *mut IParamValueQueue {
        let idx = index as usize;
        if idx < self.queues.len() {
            self.queues[idx]
                .to_com_ptr::<IParamValueQueue>()
                .map(|p| p.as_ptr())
                .unwrap_or(null_mut())
        } else {
            null_mut()
        }
    }

    unsafe fn addParameterData(&self, _id: *const u32, _index: *mut i32) -> *mut IParamValueQueue {
        null_mut()
    }
}

struct RtEventList {
    events: Mutex<Vec<Event>>,
    count: std::sync::atomic::AtomicUsize,
}

impl RtEventList {
    fn new(capacity: usize) -> Self {
        Self {
            events: Mutex::new(vec![unsafe { std::mem::zeroed() }; capacity]),
            count: std::sync::atomic::AtomicUsize::new(0),
        }
    }

    fn set_midi(&self, midi_in: &[PluginMidiEvent]) {
        if let Ok(mut list) = self.events.try_lock() {
            let mut n = 0usize;
            for ev in midi_in {
                if n >= list.len() {
                    break;
                }
                let msg = ev.status & 0xF0;
                if msg == 0x90 || msg == 0x80 {
                    let mut e: Event = unsafe { std::mem::zeroed() };
                    e.busIndex = 0;
                    e.sampleOffset = ev.sample_offset as i32;
                    e.ppqPosition = 0.0;
                    e.flags = 1; // kIsLive
                    if msg == 0x90 && ev.data2 > 0 {
                        e.__field0.noteOn = NoteOnEvent {
                            channel: ev.channel as i16,
                            pitch: ev.data1 as i16,
                            tuning: 0.0,
                            velocity: ev.data2 as f32 / 127.0,
                            length: 0,
                            noteId: -1,
                        };
                        e.r#type = Event_::EventTypes_::kNoteOnEvent as u16;
                    } else {
                        e.__field0.noteOff = NoteOffEvent {
                            channel: ev.channel as i16,
                            pitch: ev.data1 as i16,
                            velocity: 0.0,
                            noteId: -1,
                            tuning: 0.0,
                        };
                        e.r#type = Event_::EventTypes_::kNoteOffEvent as u16;
                    };
                    list[n] = e;
                    n += 1;
                }
            }
            self.count.store(n, Ordering::Release);
        }
    }
}

impl Class for RtEventList {
    type Interfaces = (IEventList,);
}

impl IEventListTrait for RtEventList {
    unsafe fn getEventCount(&self) -> i32 {
        self.count.load(Ordering::Acquire) as i32
    }

    unsafe fn getEvent(&self, index: i32, e: *mut Event) -> tresult {
        let idx = index as usize;
        let count = self.count.load(Ordering::Acquire);
        if idx >= count || e.is_null() {
            return vst3::Steinberg::kInvalidArgument;
        }
        if let Ok(list) = self.events.try_lock() {
            *e = list[idx];
            return kResultOk;
        }
        vst3::Steinberg::kResultFalse
    }

    unsafe fn addEvent(&self, _e: *mut Event) -> tresult {
        kResultOk
    }
}

/// Zero-allocation VST3 COM plugin runner implementing `HostedPlugin`.
pub struct Vst3PluginRunner {
    // IMPORTANT: Rust drops fields in declaration order (top-to-bottom).
    // `_library` MUST be last so all COM pointers (`plug_view`, `controller`,
    // `processor`, `component`) are Released BEFORE `FreeLibrary` unloads the DLL!
    plug_view: Option<ComPtr<IPlugView>>,
    controller: Option<ComPtr<IEditController>>,
    processor: Option<ComPtr<IAudioProcessor>>,
    component: Option<ComPtr<IComponent>>,
    _handler: ComWrapper<Vst3ComponentHandler>,
    _host_app: ComWrapper<HostApplication>,
    metadata: PluginMetadata,
    params: Arc<Vec<PluginParamDescriptor>>,
    latency_changed: Arc<AtomicBool>,
    last_touched: Arc<Mutex<Option<LastTouchedParam>>>,
    // Pre-allocated RT audio buffers & COM ProcessData pointers
    in_buf_l: Vec<f32>,
    in_buf_r: Vec<f32>,
    out_buf_l: Vec<f32>,
    out_buf_r: Vec<f32>,
    in_ptrs: [*mut f32; 2],
    out_ptrs: [*mut f32; 2],
    in_bus_buf: AudioBusBuffers,
    out_bus_buf: AudioBusBuffers,
    param_changes_com: ComWrapper<RtParamChanges>,
    event_list_com: ComWrapper<RtEventList>,
    cached_latency: u32,
    cached_tail: u32,
    max_block_size: usize,
    controller_separate: bool,
    _library: Library,
}

impl Drop for Vst3PluginRunner {
    fn drop(&mut self) {
        if let Some(view) = self.plug_view.take() {
            unsafe {
                view.removed();
            }
        }
        self.processor = None;
        if let Some(ctrl) = self.controller.take() {
            if self.controller_separate {
                unsafe {
                    ctrl.terminate();
                }
            }
        }
        if let Some(comp) = self.component.take() {
            unsafe {
                comp.terminate();
            }
        }
        #[cfg(target_os = "windows")]
        unsafe {
            type ExitDllFn = unsafe extern "system" fn() -> bool;
            if let Ok(exit_dll) = self._library.get::<ExitDllFn>(b"ExitDll") {
                let _ = exit_dll();
            }
        }
    }
}

unsafe impl Send for Vst3PluginRunner {}

impl Vst3PluginRunner {
    /// Fast, crash-safe metadata probe using only `IPluginFactory` / `IPluginFactory2`
    /// without instantiating DSP or GUI components.
    pub fn probe_metadata(path: &Path) -> Result<Vec<PluginMetadata>, HostError> {
        let bin_path = resolve_vst3_binary(path);
        let library = unsafe {
            Library::new(&bin_path).map_err(|e| HostError::LoadFailed {
                path: bin_path.display().to_string(),
                reason: e.to_string(),
            })?
        };

        #[cfg(target_os = "windows")]
        unsafe {
            type InitDllFn = unsafe extern "system" fn() -> bool;
            if let Ok(init_dll) = library.get::<InitDllFn>(b"InitDll") {
                let _ = init_dll();
            }
        }

        let mut results = Vec::new();
        {
            type GetFactoryFn = unsafe extern "system" fn() -> *mut c_void;
            let get_factory: libloading::Symbol<GetFactoryFn> = unsafe {
                library.get(b"GetPluginFactory").map_err(|e| HostError::LoadFailed {
                    path: bin_path.display().to_string(),
                    reason: format!("Missing GetPluginFactory: {e}"),
                })?
            };

            let factory_raw = unsafe { get_factory() } as *mut IPluginFactory;
            let factory = unsafe {
                ComPtr::from_raw(factory_raw).ok_or_else(|| HostError::LoadFailed {
                    path: bin_path.display().to_string(),
                    reason: "GetPluginFactory returned null".to_string(),
                })?
            };

            let class_count = unsafe { factory.countClasses() };
            let factory2 = factory.cast::<IPluginFactory2>();

            for i in 0..class_count {
                let mut info: PClassInfo = unsafe { std::mem::zeroed() };
                if unsafe { factory.getClassInfo(i, &mut info) } != kResultOk {
                    continue;
                }
                let cat = cstr_from_i8(&info.category);
                if cat != "Audio Module Class" {
                    continue;
                }

                let cid_hex: String = info.cid.iter().map(|b| format!("{:02X}", *b as u8)).collect();
                let name = cstr_from_i8(&info.name);
                let mut vendor = String::from("Unknown Vendor");
                let mut version = String::from("1.0.0");
                let mut category = PluginCategory::Effect;

                if let Some(ref f2) = factory2 {
                    let mut info2: PClassInfo2 = unsafe { std::mem::zeroed() };
                    if unsafe { f2.getClassInfo2(i, &mut info2) } == kResultOk {
                        let v = cstr_from_i8(&info2.vendor);
                        if !v.is_empty() {
                            vendor = v;
                        }
                        let ver = cstr_from_i8(&info2.version);
                        if !ver.is_empty() {
                            version = ver;
                        }
                        let subcats = cstr_from_i8(&info2.subCategories).to_lowercase();
                        if subcats.contains("instrument") || subcats.contains("synth") {
                            category = PluginCategory::Instrument;
                        } else if subcats.contains("analyzer") {
                            category = PluginCategory::Analyzer;
                        }
                    }
                }

                results.push(PluginMetadata {
                    plugin_id: cid_hex,
                    name,
                    vendor,
                    format: PluginFormat::Vst3,
                    category,
                    version,
                    path: path.display().to_string(),
                    has_sidechain: false,
                    num_inputs: if category == PluginCategory::Instrument { 0 } else { 2 },
                    num_outputs: 2,
                });
            }
        }

        #[cfg(target_os = "windows")]
        unsafe {
            type ExitDllFn = unsafe extern "system" fn() -> bool;
            if let Ok(exit_dll) = library.get::<ExitDllFn>(b"ExitDll") {
                let _ = exit_dll();
            }
        }

        if results.is_empty() {
            return Err(HostError::PluginNotFound("Audio Module Class".to_string()));
        }
        Ok(results)
    }

    pub fn load(path: &Path, plugin_id: Option<&str>) -> Result<Self, HostError> {
        let bin_path = resolve_vst3_binary(path);
        let library = unsafe {
            Library::new(&bin_path).map_err(|e| HostError::LoadFailed {
                path: bin_path.display().to_string(),
                reason: e.to_string(),
            })?
        };

        #[cfg(target_os = "windows")]
        unsafe {
            type InitDllFn = unsafe extern "system" fn() -> bool;
            if let Ok(init_dll) = library.get::<InitDllFn>(b"InitDll") {
                let _ = init_dll();
            }
        }

        type GetFactoryFn = unsafe extern "system" fn() -> *mut c_void;
        let get_factory: libloading::Symbol<GetFactoryFn> = unsafe {
            library.get(b"GetPluginFactory").map_err(|e| HostError::LoadFailed {
                path: bin_path.display().to_string(),
                reason: format!("Missing GetPluginFactory: {e}"),
            })?
        };

        let factory_raw = unsafe { get_factory() } as *mut IPluginFactory;
        let factory = unsafe {
            ComPtr::from_raw(factory_raw).ok_or_else(|| HostError::LoadFailed {
                path: bin_path.display().to_string(),
                reason: "GetPluginFactory returned null".to_string(),
            })?
        };

        let class_count = unsafe { factory.countClasses() };
        let mut chosen_cid = None;
        let mut chosen_name = String::from("Unnamed VST3");
        let mut chosen_vendor = String::from("Unknown Vendor");
        let mut chosen_version = String::from("1.0.0");
        let mut chosen_category = PluginCategory::Effect;
        let mut chosen_id_str = String::new();

        for i in 0..class_count {
            let mut info: PClassInfo = unsafe { std::mem::zeroed() };
            if unsafe { factory.getClassInfo(i, &mut info) } != kResultOk {
                continue;
            }
            let cat = cstr_from_i8(&info.category);
            if cat != "Audio Module Class" {
                continue;
            }
            let cid_hex: String = info.cid.iter().map(|b| format!("{:02X}", *b as u8)).collect();
            if let Some(target) = plugin_id {
                if cid_hex != target {
                    continue;
                }
            }
            chosen_cid = Some(info.cid);
            chosen_name = cstr_from_i8(&info.name);
            chosen_id_str = cid_hex;

            if let Some(factory2) = factory.cast::<IPluginFactory2>() {
                let mut info2: PClassInfo2 = unsafe { std::mem::zeroed() };
                if unsafe { factory2.getClassInfo2(i, &mut info2) } == kResultOk {
                    chosen_vendor = cstr_from_i8(&info2.vendor);
                    chosen_version = cstr_from_i8(&info2.version);
                    let subcats = cstr_from_i8(&info2.subCategories).to_lowercase();
                    if subcats.contains("instrument") || subcats.contains("synth") {
                        chosen_category = PluginCategory::Instrument;
                    } else if subcats.contains("analyzer") {
                        chosen_category = PluginCategory::Analyzer;
                    }
                }
            }
            break;
        }

        let cid = chosen_cid.ok_or_else(|| {
            HostError::PluginNotFound(plugin_id.unwrap_or("Audio Module Class").to_string())
        })?;

        let mut component_raw: *mut c_void = null_mut();
        let res = unsafe {
            factory.createInstance(
                cid.as_ptr() as *const i8,
                IComponent::IID.as_ptr() as *const i8,
                &mut component_raw,
            )
        };
        if res != kResultOk || component_raw.is_null() {
            return Err(HostError::LoadFailed {
                path: bin_path.display().to_string(),
                reason: format!("createInstance(IComponent) failed with {res}"),
            });
        }

        let component = unsafe { ComPtr::from_raw(component_raw as *mut IComponent).unwrap() };
        let host_app = ComWrapper::new(HostApplication);
        let host_app_ptr = host_app
            .to_com_ptr::<IHostApplication>()
            .map(|p| p.as_ptr() as *mut FUnknown)
            .unwrap_or(null_mut());
        let init_res = unsafe { component.initialize(host_app_ptr) };
        if init_res != kResultOk {
            return Err(HostError::LoadFailed {
                path: bin_path.display().to_string(),
                reason: format!("IComponent::initialize failed: {init_res}"),
            });
        }

        let processor = component.cast::<IAudioProcessor>().ok_or_else(|| HostError::LoadFailed {
            path: bin_path.display().to_string(),
            reason: "Plugin does not implement IAudioProcessor".to_string(),
        })?;

        let mut controller_separate = false;
        let controller = if let Some(ctrl) = component.cast::<IEditController>() {
            Some(ctrl)
        } else {
            let mut ctrl_cid: TUID = [0; 16];
            if unsafe { component.getControllerClassId(&mut ctrl_cid) } == kResultOk {
                let mut ctrl_raw: *mut c_void = null_mut();
                let cres = unsafe {
                    factory.createInstance(
                        ctrl_cid.as_ptr() as *const i8,
                        IEditController::IID.as_ptr() as *const i8,
                        &mut ctrl_raw,
                    )
                };
                if cres == kResultOk && !ctrl_raw.is_null() {
                    let ctrl = unsafe { ComPtr::from_raw(ctrl_raw as *mut IEditController).unwrap() };
                    let _ = unsafe { ctrl.initialize(host_app_ptr) };
                    // Connect IComponent <-> IEditController via IConnectionPoint if supported
                    if let (Some(cp_comp), Some(cp_ctrl)) = (
                        component.cast::<IConnectionPoint>(),
                        ctrl.cast::<IConnectionPoint>(),
                    ) {
                        unsafe {
                            let _ = cp_comp.connect(cp_ctrl.as_ptr());
                            let _ = cp_ctrl.connect(cp_comp.as_ptr());
                        }
                    }
                    controller_separate = true;
                    Some(ctrl)
                } else {
                    None
                }
            } else {
                None
            }
        };
        let mut params_vec = Vec::new();
        if let Some(ctrl) = &controller {
            let count = unsafe { ctrl.getParameterCount() };
            for idx in 0..count {
                let mut pinfo: ParameterInfo = unsafe { std::mem::zeroed() };
                if unsafe { ctrl.getParameterInfo(idx, &mut pinfo) } == kResultOk {
                    params_vec.push(PluginParamDescriptor {
                        id: pinfo.id,
                        name: str_from_u16(&pinfo.title),
                        module: String::new(),
                        min: 0.0,
                        max: 1.0,
                        default_normalized: pinfo.defaultNormalizedValue,
                        unit: str_from_u16(&pinfo.units),
                        is_automatable: (pinfo.flags & 1) != 0,
                        step_count: pinfo.stepCount.max(0) as u32,
                    });
                }
            }
        }

        let params = Arc::new(params_vec);
        let latency_changed = Arc::new(AtomicBool::new(false));
        let last_touched = Arc::new(Mutex::new(None));

        let handler = ComWrapper::new(Vst3ComponentHandler {
            latency_changed: latency_changed.clone(),
            last_touched: last_touched.clone(),
            params: params.clone(),
        });

        if let Some(ctrl) = &controller {
            if let Some(h_ptr) = handler.to_com_ptr::<IComponentHandler>() {
                unsafe {
                    ctrl.setComponentHandler(h_ptr.as_ptr());
                }
            }
        }

        let num_inputs = unsafe { component.getBusCount(MediaTypes_::kAudio as i32, 0) }.max(0) as u32 * 2;
        let num_outputs = unsafe { component.getBusCount(MediaTypes_::kAudio as i32, 1) }.max(0) as u32 * 2;
        let has_sidechain = unsafe { component.getBusCount(MediaTypes_::kAudio as i32, 0) } > 1;
        let cached_latency = unsafe { processor.getLatencySamples() };
        let cached_tail = unsafe { processor.getTailSamples() };

        let metadata = PluginMetadata {
            plugin_id: chosen_id_str,
            name: chosen_name,
            vendor: chosen_vendor,
            format: PluginFormat::Vst3,
            category: chosen_category,
            version: chosen_version,
            path: path.display().to_string(),
            has_sidechain,
            num_inputs,
            num_outputs,
        };

        Ok(Self {
            plug_view: None,
            controller,
            processor: Some(processor),
            component: Some(component),
            _handler: handler,
            _host_app: host_app,
            metadata,
            params,
            latency_changed,
            last_touched,
            in_buf_l: Vec::new(),
            in_buf_r: Vec::new(),
            out_buf_l: Vec::new(),
            out_buf_r: Vec::new(),
            in_ptrs: [null_mut(), null_mut()],
            out_ptrs: [null_mut(), null_mut()],
            in_bus_buf: unsafe { std::mem::zeroed() },
            out_bus_buf: unsafe { std::mem::zeroed() },
            param_changes_com: ComWrapper::new(RtParamChanges::new(64)),
            event_list_com: ComWrapper::new(RtEventList::new(256)),
            cached_latency,
            cached_tail,
            max_block_size: 0,
            controller_separate,
            _library: library,
        })
    }
}

impl HostedPlugin for Vst3PluginRunner {
    fn metadata(&self) -> &PluginMetadata {
        &self.metadata
    }

    fn activate(&mut self, sample_rate: f64, max_block_size: usize) -> Result<(), HostError> {
        let block = max_block_size.max(64);
        self.max_block_size = block;

        // Pre-allocate all RT audio buffers and COM ProcessData pointers before cpal callback
        self.in_buf_l.resize(block, 0.0);
        self.in_buf_r.resize(block, 0.0);
        self.out_buf_l.resize(block, 0.0);
        self.out_buf_r.resize(block, 0.0);

        self.in_ptrs = [self.in_buf_l.as_mut_ptr(), self.in_buf_r.as_mut_ptr()];
        self.out_ptrs = [self.out_buf_l.as_mut_ptr(), self.out_buf_r.as_mut_ptr()];

        self.in_bus_buf = AudioBusBuffers {
            numChannels: 2,
            silenceFlags: 0,
            __field0: vst3::Steinberg::Vst::AudioBusBuffers__type0 {
                channelBuffers32: self.in_ptrs.as_mut_ptr(),
            },
        };
        self.out_bus_buf = AudioBusBuffers {
            numChannels: 2,
            silenceFlags: 0,
            __field0: vst3::Steinberg::Vst::AudioBusBuffers__type0 {
                channelBuffers32: self.out_ptrs.as_mut_ptr(),
            },
        };

        let mut setup = vst3::Steinberg::Vst::ProcessSetup {
            processMode: ProcessModes_::kRealtime as i32,
            symbolicSampleSize: SymbolicSampleSizes_::kSample32 as i32,
            maxSamplesPerBlock: block as i32,
            sampleRate: sample_rate,
        };

        let proc = self
            .processor
            .as_ref()
            .ok_or_else(|| HostError::ActivationFailed("Missing IAudioProcessor".into()))?;
        let comp = self
            .component
            .as_ref()
            .ok_or_else(|| HostError::ActivationFailed("Missing IComponent".into()))?;

        unsafe {
            proc.setupProcessing(&mut setup);
            comp.setActive(1);
            proc.setProcessing(1);
            self.cached_latency = proc.getLatencySamples();
            self.cached_tail = proc.getTailSamples();
        }

        Ok(())
    }

    fn deactivate(&mut self) {
        unsafe {
            if let Some(proc) = &self.processor {
                proc.setProcessing(0);
            }
            if let Some(comp) = &self.component {
                comp.setActive(0);
            }
        }
    }

    fn process(
        &mut self,
        inputs: &[&[f32]],
        outputs: &mut [&mut [f32]],
        _sidechain: Option<&[&[f32]]>,
        midi_in: &[PluginMidiEvent],
        param_changes: &[PluginParamChange],
        transport: &TransportContext,
    ) -> Result<(), HostError> {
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

        self.out_buf_l[..frames].fill(0.0);
        self.out_buf_r[..frames].fill(0.0);

        // Update pre-allocated RT event list (no heap allocation)
        self.event_list_com.set_midi(midi_in);

        if let Ok(mut active) = self.param_changes_com.active_count.try_lock() {
            *active = param_changes.len().min(self.param_changes_com.queues.len());
        }

        let mut ctx: ProcessContext = unsafe { std::mem::zeroed() };
        ctx.state = if transport.is_playing { 1 } else { 0 } | (1 << 10) | (1 << 9) | (1 << 11);
        ctx.sampleRate = transport.sample_rate;
        ctx.projectTimeSamples = transport.position_samples;
        ctx.tempo = transport.bpm;
        ctx.projectTimeMusic = transport.position_beats;
        ctx.timeSigNumerator = transport.time_sig_num as i32;
        ctx.timeSigDenominator = transport.time_sig_den as i32;
        ctx.cycleStartMusic = transport.loop_start_beats;
        ctx.cycleEndMusic = transport.loop_end_beats;

        let in_events_ptr = self
            .event_list_com
            .to_com_ptr::<IEventList>()
            .map(|p| p.as_ptr())
            .unwrap_or(null_mut());
        let in_params_ptr = self
            .param_changes_com
            .to_com_ptr::<IParameterChanges>()
            .map(|p| p.as_ptr())
            .unwrap_or(null_mut());

        let mut data = ProcessData {
            processMode: ProcessModes_::kRealtime as i32,
            symbolicSampleSize: SymbolicSampleSizes_::kSample32 as i32,
            numSamples: frames as i32,
            numInputs: if self.metadata.num_inputs == 0 { 0 } else { 1 },
            numOutputs: 1,
            inputs: if self.metadata.num_inputs == 0 { null_mut() } else { &mut self.in_bus_buf },
            outputs: &mut self.out_bus_buf,
            inputParameterChanges: in_params_ptr,
            outputParameterChanges: null_mut(),
            inputEvents: in_events_ptr,
            outputEvents: null_mut(),
            processContext: &mut ctx,
        };

        let proc = self
            .processor
            .as_ref()
            .ok_or_else(|| HostError::ProcessFailed("Missing IAudioProcessor".into()))?;
        let res = unsafe { proc.process(&mut data) };
        if res != kResultOk {
            return Err(HostError::ProcessFailed(format!("VST3 process() returned {res}")));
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
        if let Some(ctrl) = &self.controller {
            let mut str128 = [0u16; 128];
            let res = unsafe {
                ctrl.getParamStringByValue(param_id, normalized.clamp(0.0, 1.0), &mut str128)
            };
            if res == kResultOk {
                let s = str_from_u16(&str128);
                if !s.is_empty() {
                    return s;
                }
            }
        }
        format!("{:.1}%", normalized.clamp(0.0, 1.0) * 100.0)
    }

    fn get_state(&self) -> Result<Vec<u8>, HostError> {
        let comp = self
            .component
            .as_ref()
            .ok_or_else(|| HostError::StateError("Missing IComponent".into()))?;
        let stream = ComWrapper::new(MemoryBStream::new(Vec::new()));
        let stream_ptr = stream
            .to_com_ptr::<IBStream>()
            .ok_or_else(|| HostError::StateError("Failed to create IBStream".to_string()))?;
        let res = unsafe { comp.getState(stream_ptr.as_ptr()) };
        if res != kResultOk {
            return Err(HostError::StateError(format!("IComponent::getState failed: {res}")));
        }
        Ok(stream.take_bytes())
    }

    fn set_state(&mut self, blob: &[u8]) -> Result<(), HostError> {
        let comp = self
            .component
            .as_ref()
            .ok_or_else(|| HostError::StateError("Missing IComponent".into()))?;
        let stream = ComWrapper::new(MemoryBStream::new(blob.to_vec()));
        let stream_ptr = stream
            .to_com_ptr::<IBStream>()
            .ok_or_else(|| HostError::StateError("Failed to create IBStream".to_string()))?;
        let res = unsafe { comp.setState(stream_ptr.as_ptr()) };
        if res != kResultOk {
            return Err(HostError::StateError(format!("IComponent::setState failed: {res}")));
        }
        if let Some(ctrl) = &self.controller {
            let stream2 = ComWrapper::new(MemoryBStream::new(blob.to_vec()));
            if let Some(ptr2) = stream2.to_com_ptr::<IBStream>() {
                unsafe {
                    ctrl.setComponentState(ptr2.as_ptr());
                }
            }
        }
        Ok(())
    }

    fn open_editor(&mut self, parent_handle: RawWindowHandle) -> Result<EditorSize, HostError> {
        let ctrl = self
            .controller
            .as_ref()
            .ok_or_else(|| HostError::GuiError("Plugin has no IEditController".to_string()))?;
        let view_name = CString::new("editor").unwrap();
        let view_raw = unsafe { ctrl.createView(view_name.as_ptr()) };
        let view = unsafe {
            ComPtr::from_raw(view_raw).ok_or_else(|| HostError::GuiError("createView returned null".to_string()))?
        };

        let (platform_type, parent_ptr): (&[u8], *mut c_void) = match parent_handle {
            #[cfg(target_os = "windows")]
            RawWindowHandle::Win32(h) => (b"HWND\0", h.hwnd.get() as *mut c_void),
            #[cfg(target_os = "macos")]
            RawWindowHandle::AppKit(h) => (b"NSView\0", h.ns_view.as_ptr()),
            #[cfg(target_os = "linux")]
            RawWindowHandle::Xlib(h) => (b"X11EmbedWindowID\0", h.window as *mut c_void),
            _ => return Err(HostError::GuiError("Unsupported RawWindowHandle for VST3 GUI".to_string())),
        };

        let res = unsafe { view.attached(parent_ptr, platform_type.as_ptr() as *const i8) };
        if res != kResultOk {
            return Err(HostError::GuiError(format!("IPlugView::attached failed: {res}")));
        }

        let mut rect: ViewRect = unsafe { std::mem::zeroed() };
        let size = if unsafe { view.getSize(&mut rect) } == kResultOk {
            EditorSize {
                width: (rect.right - rect.left).max(320) as u32,
                height: (rect.bottom - rect.top).max(200) as u32,
            }
        } else {
            EditorSize {
                width: 800,
                height: 520,
            }
        };

        self.plug_view = Some(view);
        Ok(size)
    }

    fn close_editor(&mut self) -> Result<(), HostError> {
        if let Some(view) = self.plug_view.take() {
            unsafe {
                view.removed();
            }
        }
        Ok(())
    }

    fn take_last_touched_param(&mut self) -> Option<LastTouchedParam> {
        self.last_touched.lock().ok().and_then(|mut g| g.take())
    }

    fn take_latency_changed(&mut self) -> bool {
        let changed = self.latency_changed.swap(false, Ordering::AcqRel);
        if changed {
            if let Some(proc) = &self.processor {
                self.cached_latency = unsafe { proc.getLatencySamples() };
            }
        }
        changed
    }
}
