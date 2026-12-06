use serde::{Deserialize, Serialize};
use thiserror::Error;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "UPPERCASE")]
pub enum PluginFormat {
    Clap,
    Vst3,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum PluginCategory {
    Instrument,
    Effect,
    Analyzer,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PluginMetadata {
    pub plugin_id: String,
    pub name: String,
    pub vendor: String,
    pub format: PluginFormat,
    pub category: PluginCategory,
    pub version: String,
    pub path: String,
    pub has_sidechain: bool,
    pub num_inputs: u32,
    pub num_outputs: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PluginParamDescriptor {
    pub id: u32,
    pub name: String,
    pub module: String,
    pub min: f64,
    pub max: f64,
    pub default_normalized: f64,
    pub unit: String,
    pub is_automatable: bool,
    pub step_count: u32,
}

#[derive(Debug, Clone, Copy, Default)]
pub struct PluginMidiEvent {
    pub sample_offset: u32,
    pub status: u8,
    pub data1: u8,
    pub data2: u8,
    pub channel: u8,
}

#[derive(Debug, Clone, Copy, Default)]
pub struct PluginParamChange {
    pub sample_offset: u32,
    pub param_id: u32,
    pub normalized_value: f64,
}

#[derive(Debug, Clone, Copy)]
pub struct TransportContext {
    pub is_playing: bool,
    pub bpm: f64,
    pub sample_rate: f64,
    pub position_samples: i64,
    pub position_beats: f64,
    pub time_sig_num: u16,
    pub time_sig_den: u16,
    pub is_looping: bool,
    pub loop_start_beats: f64,
    pub loop_end_beats: f64,
}

impl Default for TransportContext {
    fn default() -> Self {
        Self {
            is_playing: false,
            bpm: 120.0,
            sample_rate: 48_000.0,
            position_samples: 0,
            position_beats: 0.0,
            time_sig_num: 4,
            time_sig_den: 4,
            is_looping: false,
            loop_start_beats: 0.0,
            loop_end_beats: 16.0,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct EditorSize {
    pub width: u32,
    pub height: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LastTouchedParam {
    pub param_id: u32,
    pub name: String,
    pub normalized_value: f64,
    pub formatted_value: String,
}

#[derive(Debug, Error)]
pub enum HostError {
    #[error("Failed to load plugin binary '{path}': {reason}")]
    LoadFailed { path: String, reason: String },

    #[error("Plugin '{0}' not found in bundle")]
    PluginNotFound(String),

    #[error("Plugin activation failed: {0}")]
    ActivationFailed(String),

    #[error("Plugin audio processing failed: {0}")]
    ProcessFailed(String),

    #[error("Plugin state serialization error: {0}")]
    StateError(String),

    #[error("Plugin GUI error: {0}")]
    GuiError(String),

    #[error("Plugin sandbox worker crashed or timed out: {0}")]
    SandboxCrashed(String),

    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
}
