# Third-Party Licenses & Notices

AbleMini Pi Audio OS uses commercial-safe, permissive open-source dependencies for its native CLAP and VST3 plugin host (`crates/plugin-host`).

## Plugin Format & SDK Notices

### Steinberg VST3 SDK License Acknowledgment
VST3 is a trademark of Steinberg Media Technologies GmbH.
This application uses `vst3` (`coupler-rs/vst3-rs`, dual-licensed under MIT OR Apache-2.0) to interface with the VST 3 ABI.
For commercial distribution of a VST3 host:
- Steinberg's VST 3 SDK is available under a dual license (MIT / Steinberg VST 3 License).
- Please ensure compliance with Steinberg's VST 3 trademark and SDK licensing guidelines when distributing commercial binaries containing VST 3 hosting support.

### CLAP (Clever Audio Plugin)
- **License**: MIT License
- **Crates**: `clack-host` and `clack-extensions` (dual-licensed under MIT OR Apache-2.0)
- Provides native `.clap` instrument and effect hosting with audio-ports, note-ports, params, state, gui, latency, tail, thread-check, timer, posix-fd, preset-discovery, and raw-window-handle 0.6 support.

## Rust Crate Dependencies (Permissive Licenses)
- `clack-host` (0.2.x) — MIT / Apache-2.0
- `clack-extensions` (0.2.x) — MIT / Apache-2.0
- `vst3` (0.3.x) — MIT / Apache-2.0
- `raw-window-handle` (0.6.x) — MIT / Apache-2.0 / Zlib
- `rtrb` (0.3.x) — MIT / Apache-2.0
- `shared_memory` (0.12.x) — MIT / Apache-2.0
- `libloading` (0.8.x) — ISC
- `serde` / `serde_json` — MIT / Apache-2.0
- `base64` — MIT / Apache-2.0
- `thiserror` — MIT / Apache-2.0
