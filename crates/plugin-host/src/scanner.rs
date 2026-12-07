use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

use serde::{Deserialize, Serialize};

use crate::clap_host::ClapPluginRunner;
use crate::types::{HostError, PluginFormat, PluginMetadata};
use crate::vst3_host::Vst3PluginRunner;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BlacklistedPlugin {
    pub path: String,
    pub format: PluginFormat,
    pub reason: String,
    pub timestamp: u64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct PluginIndexCache {
    pub plugins: Vec<PluginMetadata>,
    pub blacklist: Vec<BlacklistedPlugin>,
    pub custom_folders: Vec<String>,
    pub last_scan_timestamp: u64,
}

impl PluginIndexCache {
    pub fn load_from_file(path: &Path) -> Self {
        if let Ok(text) = fs::read_to_string(path) {
            if let Ok(parsed) = serde_json::from_str::<Self>(&text) {
                return parsed;
            }
        }
        Self::default()
    }

    pub fn save_to_file(&self, path: &Path) -> Result<(), HostError> {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent)?;
        }
        let json = serde_json::to_string_pretty(self)
            .map_err(|e| HostError::StateError(e.to_string()))?;
        fs::write(path, json)?;
        Ok(())
    }
}

/// Returns standard OS plugin directories for VST3 and CLAP.
pub fn default_plugin_directories(custom_folders: &[String]) -> Vec<PathBuf> {
    let mut dirs: Vec<PathBuf> = Vec::new();

    #[cfg(target_os = "windows")]
    {
        dirs.push(PathBuf::from(r"C:\Program Files\Common Files\VST3"));
        dirs.push(PathBuf::from(r"C:\Program Files\Common Files\CLAP"));
        dirs.push(PathBuf::from(r"C:\Program Files (x86)\Common Files\VST3"));
        dirs.push(PathBuf::from(r"C:\Program Files (x86)\Common Files\CLAP"));
        if let Ok(local_app) = std::env::var("LOCALAPPDATA") {
            dirs.push(PathBuf::from(&local_app).join("Programs").join("Common").join("VST3"));
            dirs.push(PathBuf::from(&local_app).join("Programs").join("Common").join("CLAP"));
        }
        if let Ok(app_data) = std::env::var("APPDATA") {
            dirs.push(PathBuf::from(&app_data).join("VST3"));
            dirs.push(PathBuf::from(&app_data).join("CLAP"));
        }
    }

    #[cfg(target_os = "macos")]
    {
        dirs.push(PathBuf::from("/Library/Audio/Plug-Ins/VST3"));
        dirs.push(PathBuf::from("/Library/Audio/Plug-Ins/CLAP"));
        if let Ok(home) = std::env::var("HOME") {
            dirs.push(PathBuf::from(&home).join("Library/Audio/Plug-Ins/VST3"));
            dirs.push(PathBuf::from(&home).join("Library/Audio/Plug-Ins/CLAP"));
        }
    }

    #[cfg(target_os = "linux")]
    {
        dirs.push(PathBuf::from("/usr/lib/vst3"));
        dirs.push(PathBuf::from("/usr/lib/clap"));
        dirs.push(PathBuf::from("/usr/local/lib/vst3"));
        dirs.push(PathBuf::from("/usr/local/lib/clap"));
        if let Ok(home) = std::env::var("HOME") {
            dirs.push(PathBuf::from(&home).join(".vst3"));
            dirs.push(PathBuf::from(&home).join(".clap"));
        }
    }

    for folder in custom_folders {
        let p = PathBuf::from(folder);
        if !dirs.contains(&p) {
            dirs.push(p);
        }
    }

    dirs
}

/// Recursively collects `.vst3` and `.clap` bundle paths from a directory.
pub fn collect_plugin_bundles(dir: &Path) -> Vec<(PathBuf, PluginFormat)> {
    let mut found = Vec::new();
    if !dir.exists() {
        return found;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return found;
    };

    for entry in entries.flatten() {
        let path = entry.path();
        if let Some(ext) = path.extension().and_then(|e| e.to_str()) {
            let lower = ext.to_ascii_lowercase();
            if lower == "vst3" {
                found.push((path, PluginFormat::Vst3));
                continue;
            }
            if lower == "clap" {
                found.push((path, PluginFormat::Clap));
                continue;
            }
        }
        if path.is_dir() {
            found.extend(collect_plugin_bundles(&path));
        }
    }
    found
}

/// Probes a single plugin binary in-process using fast metadata-only inspection
/// (called by the isolated `plugin-scanner --probe` subprocess).
pub fn probe_plugin_bundle(path: &Path, format: PluginFormat) -> Result<Vec<PluginMetadata>, HostError> {
    match format {
        PluginFormat::Clap => ClapPluginRunner::probe_metadata(path),
        PluginFormat::Vst3 => Vst3PluginRunner::probe_metadata(path),
    }
}

pub fn probe_single_plugin(path: &Path, format: PluginFormat) -> Result<PluginMetadata, HostError> {
    let list = probe_plugin_bundle(path, format)?;
    list.into_iter()
        .next()
        .ok_or_else(|| HostError::PluginNotFound("default".to_string()))
}

/// Scans all directories by spawning isolated `plugin-scanner --probe` child processes
/// in parallel (up to 4 workers) with a 3-second per-plugin timeout.
pub fn scan_directories_isolated(
    scanner_bin: &Path,
    cache: &mut PluginIndexCache,
    include_blacklisted: bool,
) {
    if include_blacklisted {
        cache.blacklist.clear();
    }

    let dirs = default_plugin_directories(&cache.custom_folders);
    let mut candidates = Vec::new();
    for dir in dirs {
        for (bundle_path, format) in collect_plugin_bundles(&dir) {
            let path_str = bundle_path.display().to_string();
            if !cache.blacklist.iter().any(|b| b.path == path_str) {
                candidates.push((bundle_path, path_str, format));
            }
        }
    }

    let queue = std::sync::Mutex::new(candidates.into_iter());
    let discovered = std::sync::Mutex::new(Vec::new());
    let new_blacklist = std::sync::Mutex::new(Vec::new());

    std::thread::scope(|s| {
        for _ in 0..4 {
            s.spawn(|| {
                loop {
                    let next = {
                        let mut q = queue.lock().unwrap();
                        q.next()
                    };
                    let Some((bundle_path, path_str, format)) = next else {
                        break;
                    };

                    let fmt_arg = match format {
                        PluginFormat::Clap => "clap",
                        PluginFormat::Vst3 => "vst3",
                    };

                    let mut cmd = Command::new(scanner_bin);
                    cmd.arg("--probe")
                        .arg(&bundle_path)
                        .arg("--format")
                        .arg(fmt_arg)
                        .stdin(Stdio::null())
                        .stdout(Stdio::piped())
                        .stderr(Stdio::piped());

                    #[cfg(target_os = "windows")]
                    {
                        const CREATE_NO_WINDOW: u32 = 0x08000000;
                        cmd.creation_flags(CREATE_NO_WINDOW);
                    }

                    match cmd.spawn() {
                        Ok(mut child) => {
                            let deadline = Instant::now() + Duration::from_secs(3);
                            let mut exited_status = None;
                            loop {
                                match child.try_wait() {
                                    Ok(Some(status)) => {
                                        exited_status = Some(status);
                                        break;
                                    }
                                    Ok(None) => {
                                        if Instant::now() >= deadline {
                                            let _ = child.kill();
                                            let _ = child.wait();
                                            break;
                                        }
                                        std::thread::sleep(Duration::from_millis(25));
                                    }
                                    Err(_) => break,
                                }
                            }

                            match exited_status {
                                Some(status) if status.success() => {
                                    let mut stdout_buf = Vec::new();
                                    if let Some(mut out) = child.stdout.take() {
                                        let _ = out.read_to_end(&mut stdout_buf);
                                    }
                                    if let Ok(metas) = serde_json::from_slice::<Vec<PluginMetadata>>(&stdout_buf) {
                                        discovered.lock().unwrap().extend(metas);
                                    } else if let Ok(meta) = serde_json::from_slice::<PluginMetadata>(&stdout_buf) {
                                        discovered.lock().unwrap().push(meta);
                                    }
                                }
                                Some(status) => {
                                    let mut stderr_buf = Vec::new();
                                    if let Some(mut err) = child.stderr.take() {
                                        let _ = err.read_to_end(&mut stderr_buf);
                                    }
                                    let reason = String::from_utf8_lossy(&stderr_buf).trim().to_string();
                                    new_blacklist.lock().unwrap().push(BlacklistedPlugin {
                                        path: path_str,
                                        format,
                                        reason: if reason.is_empty() {
                                            format!("Probe exited with status {status}")
                                        } else {
                                            reason
                                        },
                                        timestamp: 0,
                                    });
                                }
                                None => {
                                    new_blacklist.lock().unwrap().push(BlacklistedPlugin {
                                        path: path_str,
                                        format,
                                        reason: "Probe timed out after 3s".to_string(),
                                        timestamp: 0,
                                    });
                                }
                            }
                        }
                        Err(e) => {
                            new_blacklist.lock().unwrap().push(BlacklistedPlugin {
                                path: path_str,
                                format,
                                reason: format!("Failed to spawn probe: {e}"),
                                timestamp: 0,
                            });
                        }
                    }
                }
            });
        }
    });

    cache.plugins = discovered.into_inner().unwrap();
    cache.blacklist.extend(new_blacklist.into_inner().unwrap());
}
