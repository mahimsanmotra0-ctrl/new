#![windows_subsystem = "windows"]

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use plugin_host::{
    collect_plugin_bundles, default_plugin_directories, probe_plugin_bundle, probe_single_plugin,
    scan_directories_isolated, ClapPluginRunner, HostedPlugin, PluginFormat, PluginIndexCache,
    PluginMetadata, PluginMidiEvent, TransportContext, Vst3PluginRunner,
};
use raw_window_handle::{RawWindowHandle, Win32WindowHandle};
use serde::Serialize;
use tauri::Manager;

struct ActiveNativeInstance {
    plugin: Arc<Mutex<Box<dyn HostedPlugin>>>,
    native_hwnd: isize,
}

struct HostState {
    instances: Arc<Mutex<HashMap<String, ActiveNativeInstance>>>,
    pending_midi: Arc<Mutex<HashMap<String, Vec<PluginMidiEvent>>>>,
    sample_rate: f64,
}

#[derive(Serialize)]
struct OpenPluginResponse {
    instance_id: String,
    name: String,
    vendor: String,
    format: String,
    width: u32,
    height: u32,
    latency_samples: u32,
}

fn find_scanner_binary() -> Option<PathBuf> {
    let exe_name = if cfg!(target_os = "windows") {
        "plugin-scanner.exe"
    } else {
        "plugin-scanner"
    };
    if let Ok(curr) = std::env::current_exe() {
        if let Some(dir) = curr.parent() {
            let candidate = dir.join(exe_name);
            if candidate.exists() {
                return Some(candidate);
            }
        }
    }
    None
}

fn start_cpal_stream(
    instances: Arc<Mutex<HashMap<String, ActiveNativeInstance>>>,
    pending_midi: Arc<Mutex<HashMap<String, Vec<PluginMidiEvent>>>>,
) -> (f64, Option<cpal::Stream>) {
    let host = cpal::default_host();
    let Some(device) = host.default_output_device() else {
        return (48_000.0, None);
    };
    let Ok(default_cfg) = device.default_output_config() else {
        return (48_000.0, None);
    };

    let sample_rate = default_cfg.sample_rate().0 as f64;
    let channels = default_cfg.channels() as usize;
    let config: cpal::StreamConfig = default_cfg.into();

    let mut mix_l = vec![0.0f32; 512];
    let mut mix_r = vec![0.0f32; 512];
    let mut inst_l = vec![0.0f32; 512];
    let mut inst_r = vec![0.0f32; 512];
    let silent_l = vec![0.0f32; 512];
    let silent_r = vec![0.0f32; 512];
    let mut local_midi: Vec<PluginMidiEvent> = Vec::with_capacity(64);
    let mut pos_samples: i64 = 0;

    let stream = device
        .build_output_stream(
            &config,
            move |output: &mut [f32], _: &cpal::OutputCallbackInfo| {
                let total_frames = output.len() / channels.max(1);
                let mut offset = 0usize;
                while offset < total_frames {
                    let frames = (total_frames - offset).min(512);
                    mix_l[..frames].fill(0.0);
                    mix_r[..frames].fill(0.0);

                    if let Ok(guard) = instances.try_lock() {
                        let transport = TransportContext {
                            is_playing: true,
                            bpm: 120.0,
                            sample_rate,
                            position_samples: pos_samples,
                            position_beats: (pos_samples as f64 / sample_rate) * 2.0,
                            ..Default::default()
                        };

                        for (id, inst) in guard.iter() {
                            local_midi.clear();
                            if offset == 0 {
                                if let Ok(mut midi_map) = pending_midi.try_lock() {
                                    if let Some(ev_list) = midi_map.get_mut(id) {
                                        local_midi.extend_from_slice(ev_list);
                                        ev_list.clear();
                                    }
                                }
                            }

                            if let Ok(mut plugin) = inst.plugin.try_lock() {
                                inst_l[..frames].fill(0.0);
                                inst_r[..frames].fill(0.0);
                                let inputs: [&[f32]; 2] = [&silent_l[..frames], &silent_r[..frames]];
                                let mut outputs: [&mut [f32]; 2] =
                                    [&mut inst_l[..frames], &mut inst_r[..frames]];
                                if plugin
                                    .process(&inputs, &mut outputs, None, &local_midi, &[], &transport)
                                    .is_ok()
                                {
                                    for i in 0..frames {
                                        mix_l[i] += inst_l[i];
                                        mix_r[i] += inst_r[i];
                                    }
                                }
                            }
                        }
                    }

                    for i in 0..frames {
                        let base = (offset + i) * channels;
                        if channels >= 2 {
                            output[base] = mix_l[i].clamp(-1.0, 1.0);
                            output[base + 1] = mix_r[i].clamp(-1.0, 1.0);
                            for ch in 2..channels {
                                output[base + ch] = 0.0;
                            }
                        } else if channels == 1 {
                            output[base] = 0.5 * (mix_l[i] + mix_r[i]).clamp(-1.0, 1.0);
                        }
                    }
                    pos_samples = pos_samples.wrapping_add(frames as i64);
                    offset += frames;
                }
            },
            |_err| {},
            None,
        )
        .ok();

    if let Some(ref s) = stream {
        let _ = s.play();
    }

    (sample_rate, stream)
}

#[tauri::command]
fn get_plugin_index(app: tauri::AppHandle) -> Result<PluginIndexCache, String> {
    let cache_dir = app
        .path()
        .app_data_dir()
        .unwrap_or_else(|_| PathBuf::from("."));
    let cache_path = cache_dir.join("plugin-index.json");
    Ok(PluginIndexCache::load_from_file(&cache_path))
}

#[tauri::command]
async fn pick_plugin_file(app: tauri::AppHandle) -> Result<Vec<PluginMetadata>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(target_os = "windows")]
        {
            use std::os::windows::process::CommandExt;
            let script = r#"
                Add-Type -AssemblyName System.Windows.Forms
                $dlg = New-Object System.Windows.Forms.OpenFileDialog
                $dlg.Title = 'Select VST3 or CLAP Plugin'
                $dlg.Filter = 'Audio Plugins (*.vst3;*.clap)|*.vst3;*.clap|All files (*.*)|*.*'
                $dlg.InitialDirectory = 'C:\Program Files\Common Files'
                $dlg.DereferenceLinks = $true
                if ($dlg.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
                    Write-Output $dlg.FileName
                }
            "#;
            let out = std::process::Command::new("powershell")
                .args(["-NoProfile", "-STA", "-Command", script])
                .creation_flags(0x08000000)
                .output()
                .map_err(|e| format!("File dialog failed: {e}"))?;
            let selected = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if selected.is_empty() {
                return Ok(Vec::new());
            }
            let path = PathBuf::from(&selected);
            let format = if selected.to_ascii_lowercase().ends_with(".clap") {
                PluginFormat::Clap
            } else {
                PluginFormat::Vst3
            };
            let metas = probe_plugin_bundle(&path, format).map_err(|e| e.to_string())?;
            let cache_dir = app
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| PathBuf::from("."));
            let cache_path = cache_dir.join("plugin-index.json");
            let mut cache = PluginIndexCache::load_from_file(&cache_path);
            for m in &metas {
                if !cache.plugins.iter().any(|p| p.path == m.path && p.plugin_id == m.plugin_id) {
                    cache.plugins.push(m.clone());
                }
            }
            let _ = cache.save_to_file(&cache_path);
            return Ok(metas);
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = app;
            Ok(Vec::new())
        }
    })
    .await
    .map_err(|e| format!("Picker task failed: {e}"))?
}

#[tauri::command]
async fn scan_plugins(
    app: tauri::AppHandle,
    rescan_blacklisted: Option<bool>,
    custom_folders: Option<Vec<String>>,
) -> Result<PluginIndexCache, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let cache_dir = app
            .path()
            .app_data_dir()
            .unwrap_or_else(|_| PathBuf::from("."));
        let cache_path = cache_dir.join("plugin-index.json");
        let mut cache = PluginIndexCache::load_from_file(&cache_path);

        if let Some(folders) = custom_folders {
            for f in folders {
                if !f.trim().is_empty() && !cache.custom_folders.contains(&f) {
                    cache.custom_folders.push(f);
                }
            }
        }

        if let Some(scanner_bin) = find_scanner_binary() {
            scan_directories_isolated(
                &scanner_bin,
                &mut cache,
                rescan_blacklisted.unwrap_or(false),
            );
        } else {
            if rescan_blacklisted.unwrap_or(false) {
                cache.blacklist.clear();
            }
            let dirs = default_plugin_directories(&cache.custom_folders);
            let mut discovered = Vec::new();
            for dir in dirs {
                for (bundle_path, format) in collect_plugin_bundles(&dir) {
                    if let Ok(meta) = probe_single_plugin(&bundle_path, format) {
                        discovered.push(meta);
                    }
                }
            }
            cache.plugins = discovered;
        }

        let _ = cache.save_to_file(&cache_path);
        Ok(cache)
    })
    .await
    .map_err(|e| format!("Scan task failed: {e}"))?
}

#[cfg(target_os = "windows")]
fn create_win32_plugin_window_on_main_thread(
    title: &str,
    plugin: &mut Box<dyn HostedPlugin>,
) -> Result<(isize, u32, u32), String> {
    use std::num::NonZeroIsize;
    use windows_sys::Win32::Foundation::{HWND, LPARAM, LRESULT, WPARAM};
    use windows_sys::Win32::Graphics::Gdi::HBRUSH;
    use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        AdjustWindowRectEx, CreateWindowExW, DefWindowProcW, DestroyWindow, RegisterClassW,
        SetWindowPos, ShowWindow, CW_USEDEFAULT, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOZORDER, SW_HIDE,
        SW_SHOW, WM_CLOSE, WNDCLASSW, WS_CAPTION, WS_CLIPCHILDREN, WS_MINIMIZEBOX, WS_OVERLAPPED,
        WS_SYSMENU, WS_VISIBLE,
    };
    use windows_sys::Win32::Foundation::RECT;

    unsafe extern "system" fn wnd_proc(
        hwnd: HWND,
        msg: u32,
        wparam: WPARAM,
        lparam: LPARAM,
    ) -> LRESULT {
        if msg == WM_CLOSE {
            unsafe { ShowWindow(hwnd, SW_HIDE) };
            return 0;
        }
        unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) }
    }

    unsafe {
        let hinstance = GetModuleHandleW(std::ptr::null());
        let class_name: Vec<u16> = "AbleMiniPluginHostWnd\0".encode_utf16().collect();
        let wc = WNDCLASSW {
            style: 0,
            lpfnWndProc: Some(wnd_proc),
            cbClsExtra: 0,
            cbWndExtra: 0,
            hInstance: hinstance,
            hIcon: std::ptr::null_mut(),
            hCursor: std::ptr::null_mut(),
            hbrBackground: (1 as isize) as HBRUSH,
            lpszMenuName: std::ptr::null(),
            lpszClassName: class_name.as_ptr(),
        };
        RegisterClassW(&wc);

        let style = WS_OVERLAPPED | WS_CAPTION | WS_SYSMENU | WS_MINIMIZEBOX | WS_VISIBLE | WS_CLIPCHILDREN;
        let mut rect = RECT {
            left: 0,
            top: 0,
            right: 860,
            bottom: 580,
        };
        AdjustWindowRectEx(&mut rect, style, 0, 0);

        let title_w: Vec<u16> = title.encode_utf16().chain(std::iter::once(0)).collect();
        let hwnd = CreateWindowExW(
            0,
            class_name.as_ptr(),
            title_w.as_ptr(),
            style,
            CW_USEDEFAULT,
            CW_USEDEFAULT,
            rect.right - rect.left,
            rect.bottom - rect.top,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            hinstance,
            std::ptr::null(),
        );

        if hwnd.is_null() {
            return Err("CreateWindowExW returned null".to_string());
        }

        let Some(nz) = NonZeroIsize::new(hwnd as isize) else {
            DestroyWindow(hwnd);
            return Err("Invalid HWND".to_string());
        };
        let raw_handle = RawWindowHandle::Win32(Win32WindowHandle::new(nz));

        match plugin.open_editor(raw_handle) {
            Ok(size) => {
                let w = size.width.max(320) as i32;
                let h = size.height.max(200) as i32;
                let mut r = RECT {
                    left: 0,
                    top: 0,
                    right: w,
                    bottom: h,
                };
                AdjustWindowRectEx(&mut r, style, 0, 0);
                SetWindowPos(
                    hwnd,
                    std::ptr::null_mut(),
                    0,
                    0,
                    r.right - r.left,
                    r.bottom - r.top,
                    SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE,
                );
                ShowWindow(hwnd, SW_SHOW);
                Ok((hwnd as isize, w as u32, h as u32))
            }
            Err(err) => {
                DestroyWindow(hwnd);
                Err(format!("open_editor failed: {err}"))
            }
        }
    }
}

#[tauri::command]
async fn open_native_plugin(
    app: tauri::AppHandle,
    state: tauri::State<'_, HostState>,
    path: String,
    format: String,
    plugin_id: Option<String>,
    title: Option<String>,
    open_gui: Option<bool>,
) -> Result<OpenPluginResponse, String> {
    let should_open_gui = open_gui.unwrap_or(true);
    let sample_rate = state.sample_rate;
    let instances = state.instances.clone();
    let (tx, rx) = std::sync::mpsc::channel::<Result<OpenPluginResponse, String>>();

    let app_handle = app.clone();
    app.run_on_main_thread(move || {
        let _ = &app_handle;
        let result = (|| -> Result<OpenPluginResponse, String> {
            let plugin_path = PathBuf::from(&path);
            let is_clap = format.eq_ignore_ascii_case("clap");

            let mut plugin: Box<dyn HostedPlugin> = if is_clap {
                Box::new(
                    ClapPluginRunner::load(&plugin_path, plugin_id.as_deref())
                        .map_err(|e| e.to_string())?,
                )
            } else {
                Box::new(
                    Vst3PluginRunner::load(&plugin_path, plugin_id.as_deref())
                        .map_err(|e| e.to_string())?,
                )
            };

            plugin
                .activate(sample_rate, 512)
                .map_err(|e| e.to_string())?;

            let meta = plugin.metadata().clone();
            let latency = plugin.latency_samples();
            let instance_id = format!(
                "native_{}",
                std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .map(|d| d.as_millis())
                    .unwrap_or(0)
            );
            let format_str = match meta.format {
                PluginFormat::Clap => "CLAP".to_string(),
                PluginFormat::Vst3 => "VST3".to_string(),
            };
            let win_title = title.unwrap_or_else(|| format!("{} ({})", meta.name, format_str));

            #[cfg(target_os = "windows")]
            let (native_hwnd, width, height) = if should_open_gui {
                create_win32_plugin_window_on_main_thread(&win_title, &mut plugin)?
            } else {
                (0isize, 860u32, 580u32)
            };

            #[cfg(not(target_os = "windows"))]
            let (native_hwnd, width, height) = (0isize, 860u32, 580u32);

            instances.lock().unwrap().insert(
                instance_id.clone(),
                ActiveNativeInstance {
                    plugin: Arc::new(Mutex::new(plugin)),
                    native_hwnd,
                },
            );

            Ok(OpenPluginResponse {
                instance_id,
                name: meta.name,
                vendor: meta.vendor,
                format: format_str,
                width,
                height,
                latency_samples: latency,
            })
        })();
        let _ = tx.send(result);
    })
    .map_err(|e| format!("Failed to dispatch to main thread: {e}"))?;

    tauri::async_runtime::spawn_blocking(move || {
        rx.recv()
            .map_err(|_| "Main thread dropped plugin open response".to_string())?
    })
    .await
    .map_err(|e| format!("Join error: {e}"))?
}

#[tauri::command]
fn audition_native_plugin(
    state: tauri::State<'_, HostState>,
    instance_id: String,
    pitch: u8,
    velocity: u8,
    note_on: bool,
) -> Result<(), String> {
    let ev = PluginMidiEvent {
        sample_offset: 0,
        status: if note_on { 0x90 } else { 0x80 },
        data1: pitch,
        data2: if note_on { velocity } else { 0 },
        channel: 0,
    };
    state
        .pending_midi
        .lock()
        .unwrap()
        .entry(instance_id)
        .or_default()
        .push(ev);
    Ok(())
}

#[tauri::command]
async fn reopen_native_plugin_gui(
    app: tauri::AppHandle,
    state: tauri::State<'_, HostState>,
    instance_id: String,
) -> Result<(), String> {
    let instances = state.instances.clone();
    let (tx, rx) = std::sync::mpsc::channel::<Result<(), String>>();

    app.run_on_main_thread(move || {
        let res = (|| -> Result<(), String> {
            let (plugin_arc, hwnd_val) = {
                let guard = instances.lock().unwrap();
                guard
                    .get(&instance_id)
                    .map(|inst| (inst.plugin.clone(), inst.native_hwnd))
                    .ok_or_else(|| "Plugin instance not active".to_string())?
            };

            #[cfg(target_os = "windows")]
            {
                use windows_sys::Win32::Foundation::HWND;
                use windows_sys::Win32::UI::WindowsAndMessaging::{
                    IsWindow, SetForegroundWindow, ShowWindow, SW_SHOW,
                };
                if hwnd_val != 0 && unsafe { IsWindow(hwnd_val as HWND) } != 0 {
                    unsafe {
                        let hwnd = hwnd_val as HWND;
                        ShowWindow(hwnd, SW_SHOW);
                        SetForegroundWindow(hwnd);
                    }
                } else {
                    let mut p = plugin_arc.lock().unwrap();
                    let meta = p.metadata().clone();
                    let format_str = match meta.format {
                        PluginFormat::Clap => "CLAP",
                        PluginFormat::Vst3 => "VST3",
                    };
                    let title = format!("{} ({})", meta.name, format_str);
                    let (new_hwnd, _, _) =
                        create_win32_plugin_window_on_main_thread(&title, &mut p)?;
                    if let Some(inst) = instances.lock().unwrap().get_mut(&instance_id) {
                        inst.native_hwnd = new_hwnd;
                    }
                }
            }
            Ok(())
        })();
        let _ = tx.send(res);
    })
    .map_err(|e| format!("Main thread dispatch failed: {e}"))?;

    tauri::async_runtime::spawn_blocking(move || {
        rx.recv().map_err(|_| "Main thread dropped response".to_string())?
    })
    .await
    .map_err(|e| format!("Join error: {e}"))?
}

#[tauri::command]
fn close_native_plugin(
    state: tauri::State<'_, HostState>,
    instance_id: String,
) -> Result<(), String> {
    if let Some(inst) = state.instances.lock().unwrap().remove(&instance_id) {
        if let Ok(mut p) = inst.plugin.lock() {
            let _ = p.close_editor();
            p.deactivate();
        }
        #[cfg(target_os = "windows")]
        if inst.native_hwnd != 0 {
            use windows_sys::Win32::Foundation::HWND;
            use windows_sys::Win32::UI::WindowsAndMessaging::DestroyWindow;
            unsafe {
                DestroyWindow(inst.native_hwnd as HWND);
            }
        }
    }
    Ok(())
}

fn main() {
    let instances = Arc::new(Mutex::new(HashMap::new()));
    let pending_midi = Arc::new(Mutex::new(HashMap::new()));
    let (sample_rate, _audio_stream) =
        start_cpal_stream(instances.clone(), pending_midi.clone());

    tauri::Builder::default()
        .manage(HostState {
            instances,
            pending_midi,
            sample_rate,
        })
        .invoke_handler(tauri::generate_handler![
            get_plugin_index,
            pick_plugin_file,
            scan_plugins,
            open_native_plugin,
            reopen_native_plugin_gui,
            audition_native_plugin,
            close_native_plugin
        ])
        .run(tauri::generate_context!())
        .expect("error while running AbleMini Pi Audio OS");
}
