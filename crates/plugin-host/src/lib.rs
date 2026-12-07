pub mod clap_host;
pub mod pdc;
pub mod sandbox;
pub mod scanner;
pub mod traits;
pub mod types;
pub mod vst3_host;

pub use clap_host::ClapPluginRunner;
pub use pdc::{PdcDelayLine, PdcGraph, PdcGraphResult, PdcNodeCompensation, PdcNodeInput, PdcNodeKind};
pub use sandbox::{SandboxCrashReport, SandboxSharedMemory, SandboxedPluginHost};
pub use scanner::{
    collect_plugin_bundles, default_plugin_directories, probe_plugin_bundle, probe_single_plugin,
    scan_directories_isolated, BlacklistedPlugin, PluginIndexCache,
};
pub use traits::{HostedPlugin, WetDryProcessor};
pub use types::{
    EditorSize, HostError, LastTouchedParam, PluginCategory, PluginFormat, PluginMetadata,
    PluginMidiEvent, PluginParamChange, PluginParamDescriptor, TransportContext,
};
pub use vst3_host::Vst3PluginRunner;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_wet_dry_processor_phase_aligned_compensation() {
        let mut wd = WetDryProcessor::new(16, 8);
        wd.configure(4, 8);

        // Dry input: impulse at sample 0
        let dry_l = [1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0];
        let dry_r = [1.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0];
        // Wet output from a plugin with 4 samples of latency: impulse arrives at sample 4
        let mut wet_l = [0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0];
        let mut wet_r = [0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0];

        // 50% wet/dry blend: delayed dry impulse at sample 4 should sum coherently with wet impulse at sample 4
        wd.blend_stereo_in_place(&dry_l, &dry_r, &mut wet_l, &mut wet_r, 0.5);
        assert!((wet_l[0]).abs() < 1e-6);
        assert!((wet_l[4] - 1.0).abs() < 1e-6, "Expected 0.5*1.0 + 0.5*1.0 = 1.0 at sample 4, got {}", wet_l[4]);
    }

    #[test]
    fn test_pdc_graph_aligns_tracks_groups_and_sidechain() {
        let nodes = vec![
            PdcNodeInput {
                id: "trk_1".into(),
                kind: PdcNodeKind::Track,
                target_bus_id: Some("grp_1".into()),
                plugin_latency_samples: 512,
                sidechain_sources: vec![],
            },
            PdcNodeInput {
                id: "trk_2".into(),
                kind: PdcNodeKind::Track,
                target_bus_id: Some("grp_1".into()),
                plugin_latency_samples: 128,
                sidechain_sources: vec!["trk_1".into()],
            },
            PdcNodeInput {
                id: "grp_1".into(),
                kind: PdcNodeKind::Group,
                target_bus_id: Some("master".into()),
                plugin_latency_samples: 64,
                sidechain_sources: vec![],
            },
            PdcNodeInput {
                id: "trk_3".into(),
                kind: PdcNodeKind::Track,
                target_bus_id: Some("master".into()),
                plugin_latency_samples: 0,
                sidechain_sources: vec![],
            },
            PdcNodeInput {
                id: "master".into(),
                kind: PdcNodeKind::Master,
                target_bus_id: None,
                plugin_latency_samples: 32,
                sidechain_sources: vec![],
            },
        ];

        let res = PdcGraph::solve(&nodes);
        // grp_1 subtree = max(512, 128) + 64 = 576
        // master total = 576 + 32 = 608
        assert_eq!(res.total_master_latency_samples, 608);
        assert_eq!(res.nodes["trk_1"].output_delay_samples, 0);
        assert_eq!(res.nodes["trk_2"].output_delay_samples, 384);
        assert_eq!(res.nodes["trk_3"].output_delay_samples, 576);
        assert_eq!(res.nodes["grp_1"].output_delay_samples, 0);
    }

    #[test]
    fn test_pdc_delay_line_zero_alloc_shift() {
        let mut dl = PdcDelayLine::new(32);
        dl.set_delay(3);
        let mut l = [1.0, 2.0, 3.0, 4.0, 5.0];
        let mut r = [1.0, 2.0, 3.0, 4.0, 5.0];
        dl.process_in_place(&mut l, &mut r);
        assert_eq!(l, [0.0, 0.0, 0.0, 1.0, 2.0]);
        assert_eq!(r, [0.0, 0.0, 0.0, 1.0, 2.0]);
    }
}
