use std::path::PathBuf;

use plugin_host::{
    probe_plugin_bundle, scan_directories_isolated, PluginFormat, PluginIndexCache,
};

fn main() {
    let args: Vec<String> = std::env::args().collect();

    // Subprocess single-plugin probe mode:
    // plugin-scanner --probe <path> --format <clap|vst3>
    if let Some(pos) = args.iter().position(|a| a == "--probe") {
        let Some(path_arg) = args.get(pos + 1) else {
            eprintln!("Missing path after --probe");
            std::process::exit(2);
        };
        let fmt = args
            .iter()
            .position(|a| a == "--format")
            .and_then(|i| args.get(i + 1))
            .map(|s| s.to_ascii_lowercase())
            .unwrap_or_else(|| "vst3".to_string());

        let format = if fmt == "clap" {
            PluginFormat::Clap
        } else {
            PluginFormat::Vst3
        };

        match probe_plugin_bundle(&PathBuf::from(path_arg), format) {
            Ok(metas) => {
                println!("{}", serde_json::to_string(&metas).unwrap_or_default());
                std::process::exit(0);
            }
            Err(err) => {
                eprintln!("{err}");
                std::process::exit(1);
            }
        }
    }

    // Full directory scan mode:
    // plugin-scanner --cache <index.json> [--rescan-blacklisted] [--add-dir <dir>]
    let cache_path = args
        .iter()
        .position(|a| a == "--cache")
        .and_then(|i| args.get(i + 1))
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("plugin-index.json"));

    let rescan_blacklisted = args.iter().any(|a| a == "--rescan-blacklisted");
    let mut cache = PluginIndexCache::load_from_file(&cache_path);

    let mut idx = 0;
    while idx < args.len() {
        if args[idx] == "--add-dir" {
            if let Some(dir) = args.get(idx + 1) {
                if !cache.custom_folders.contains(dir) {
                    cache.custom_folders.push(dir.clone());
                }
            }
            idx += 2;
        } else {
            idx += 1;
        }
    }

    let self_exe = std::env::current_exe().unwrap_or_else(|_| PathBuf::from("plugin-scanner"));
    scan_directories_isolated(&self_exe, &mut cache, rescan_blacklisted);
    let _ = cache.save_to_file(&cache_path);

    println!("{}", serde_json::to_string_pretty(&cache).unwrap_or_default());
}
