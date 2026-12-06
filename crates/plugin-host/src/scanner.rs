use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

use serde::{Deserialize, Serialize};

use crate::clap_host::ClapPluginRunner;
use crate::traits::HostedPlugin;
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

/// Probes a single plugin binary in-process (called by the isolated `plugin-scanner --probe` subprocess).
pub fn probe_single_plugin(path: &Path, format: PluginFormat) -> Result<PluginMetadata, HostError> {
    match format {
        PluginFormat::Clap => {
            let runner = ClapPluginRunner::load(path, None)?;
            Ok(runner.metadata().clone())
        }
        PluginFormat::Vst3 => {
            let runner = Vst3PluginRunner::load(path, None)?;
            Ok(runner.metadata().clone())
        }
    }
}

/// Scans all directories by spawning an isolated `plugin-scanner --probe` child process per binary.
/// Any binary that segfaults or exits abnormally during probe is blacklisted and scanning continues.
pub fn scan_directories_isolated(
    scanner_bin: &Path,
    cache: &mut PluginIndexCache,
    include_blacklisted: bool,
) {
    if include_blacklisted {
        cache.blacklist.clear();
    }

    let dirs = default_plugin_directories(&cache.custom_folders);
    let mut discovered = Vec::new();

    for dir in dirs {
        for (bundle_path, format) in collect_plugin_bundles(&dir) {
            let path_str = bundle_path.display().to_string();
            if cache.blacklist.iter().any(|b| b.path == path_str) {
                continue;
            }

            let fmt_arg = match format {
                PluginFormat::Clap => "clap",
                PluginFormat::Vst3 => "vst3",
            };

            let output = Command::new(scanner_bin)
                .arg("--probe")
                .arg(&bundle_path)
                .arg("--format")
                .arg(fmt_arg)
                .output();

            match output {
                Ok(out) if out.status.success() => {
                    if let Ok(meta) = serde_json::from_slice::<PluginMetadata>(&out.stdout) {
                        discovered.push(meta);
                    }
                }
                Ok(out) => {
                    let reason = String::from_utf8_lossy(&out.stderr).trim().to_string();
                    cache.blacklist.push(BlacklistedPlugin {
                        path: path_str,
                        format,
                        reason: if reason.is_empty() {
                            format!("Probe exited with status {}", out.status)
                        } else {
                            reason
                        },
                        timestamp: 0,
                    });
                }
                Err(e) => {
                    cache.blacklist.push(BlacklistedPlugin {
                        path: path_str,
                        format,
                        reason: format!("Failed to spawn probe: {e}"),
                        timestamp: 0,
                    });
                }
            }
        }
    }

    cache.plugins = discovered;
}
