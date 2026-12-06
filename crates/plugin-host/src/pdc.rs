use std::collections::HashMap;

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum PdcNodeKind {
    Track,
    Group,
    Return,
    Master,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PdcNodeInput {
    pub id: String,
    pub kind: PdcNodeKind,
    /// Target bus id (e.g., parent group id, or "master"). None for Master.
    pub target_bus_id: Option<String>,
    /// Sum of latencies (in samples) of active, unbypassed plugins in this node's chain.
    pub plugin_latency_samples: u32,
    /// Optional sidechain source track/bus IDs feeding into plugins on this node.
    pub sidechain_sources: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct PdcNodeCompensation {
    pub id: String,
    /// Intrinsic latency of this node's own plugins.
    pub intrinsic_latency_samples: u32,
    /// Cumulative latency from this node's inputs through its target bus chain to Master.
    pub path_latency_samples: u32,
    /// Delay (in samples) to insert after this node's output so all parallel paths align.
    pub output_delay_samples: u32,
    /// Per-sidechain-source delay (in samples) needed to align sidechain tap with this node's audio.
    pub sidechain_delays: HashMap<String, u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct PdcGraphResult {
    pub total_master_latency_samples: u32,
    pub nodes: HashMap<String, PdcNodeCompensation>,
}

/// Computes Automatic Plugin Delay Compensation (PDC) across tracks, group buses,
/// return buses, sidechains, and the master bus.
pub struct PdcGraph;

impl PdcGraph {
    pub fn solve(inputs: &[PdcNodeInput]) -> PdcGraphResult {
        let mut by_id: HashMap<&str, &PdcNodeInput> = HashMap::with_capacity(inputs.len());
        for node in inputs {
            by_id.insert(node.id.as_str(), node);
        }

        // Compute upstream subtree latency for each node (max over all children + own latency).
        // Uses iterative relaxation with cycle guard (max depth = inputs.len()).
        let mut subtree_latency: HashMap<String, u32> = HashMap::with_capacity(inputs.len());
        for node in inputs {
            subtree_latency.insert(node.id.clone(), node.plugin_latency_samples);
        }

        let max_iters = inputs.len().max(1);
        for _ in 0..max_iters {
            let mut changed = false;
            for node in inputs {
                if let Some(target) = node.target_bus_id.as_deref() {
                    if let Some(&target_node) = by_id.get(target) {
                        let child_lat = subtree_latency.get(&node.id).copied().unwrap_or(0);
                        let candidate = child_lat.saturating_add(target_node.plugin_latency_samples);
                        let entry = subtree_latency.entry(target_node.id.clone()).or_insert(0);
                        if candidate > *entry {
                            *entry = candidate;
                            changed = true;
                        }
                    }
                }
            }
            if !changed {
                break;
            }
        }

        // Compute max incoming child latency for each bus so siblings align at the bus input.
        let mut max_child_at_bus: HashMap<String, u32> = HashMap::new();
        for node in inputs {
            if let Some(target) = node.target_bus_id.as_deref() {
                let lat = subtree_latency.get(&node.id).copied().unwrap_or(0);
                let entry = max_child_at_bus.entry(target.to_string()).or_insert(0);
                if lat > *entry {
                    *entry = lat;
                }
            }
        }

        let master_total = inputs
            .iter()
            .find(|n| n.kind == PdcNodeKind::Master)
            .and_then(|n| subtree_latency.get(&n.id).copied())
            .unwrap_or_else(|| {
                subtree_latency.values().copied().max().unwrap_or(0)
            });

        let mut result_nodes = HashMap::with_capacity(inputs.len());
        for node in inputs {
            let own_lat = node.plugin_latency_samples;
            let sub_lat = subtree_latency.get(&node.id).copied().unwrap_or(own_lat);
            let output_delay = if let Some(target) = node.target_bus_id.as_deref() {
                let target_max = max_child_at_bus.get(target).copied().unwrap_or(sub_lat);
                target_max.saturating_sub(sub_lat)
            } else {
                0
            };

            let mut sidechain_delays = HashMap::new();
            for sc_id in &node.sidechain_sources {
                let sc_lat = subtree_latency.get(sc_id).copied().unwrap_or(0);
                // Sidechain signal arrives with sc_lat; main signal at this node's input
                // has (sub_lat - own_lat) upstream latency.
                let node_input_lat = sub_lat.saturating_sub(own_lat);
                let delay = node_input_lat.saturating_sub(sc_lat);
                sidechain_delays.insert(sc_id.clone(), delay);
            }

            result_nodes.insert(
                node.id.clone(),
                PdcNodeCompensation {
                    id: node.id.clone(),
                    intrinsic_latency_samples: own_lat,
                    path_latency_samples: sub_lat,
                    output_delay_samples: output_delay,
                    sidechain_delays,
                },
            );
        }

        PdcGraphResult {
            total_master_latency_samples: master_total,
            nodes: result_nodes,
        }
    }
}

/// Zero-allocation pre-allocated stereo delay line for sample-accurate PDC alignment.
pub struct PdcDelayLine {
    ring_l: Vec<f32>,
    ring_r: Vec<f32>,
    write_pos: usize,
    delay_samples: usize,
}

impl PdcDelayLine {
    pub fn new(max_delay_samples: usize) -> Self {
        let cap = (max_delay_samples + 64).max(256);
        Self {
            ring_l: vec![0.0; cap],
            ring_r: vec![0.0; cap],
            write_pos: 0,
            delay_samples: 0,
        }
    }

    pub fn set_delay(&mut self, delay_samples: u32) {
        let d = delay_samples as usize;
        if d >= self.ring_l.len() {
            let new_cap = d + 64;
            self.ring_l.resize(new_cap, 0.0);
            self.ring_r.resize(new_cap, 0.0);
        }
        self.delay_samples = d;
    }

    pub fn reset(&mut self) {
        self.ring_l.fill(0.0);
        self.ring_r.fill(0.0);
        self.write_pos = 0;
    }

    #[inline]
    pub fn process_in_place(&mut self, left: &mut [f32], right: &mut [f32]) {
        if self.delay_samples == 0 {
            return;
        }
        let frames = left.len().min(right.len());
        let cap = self.ring_l.len();
        let delay = self.delay_samples.min(cap - 1);

        for i in 0..frames {
            let in_l = left[i];
            let in_r = right[i];
            self.ring_l[self.write_pos] = in_l;
            self.ring_r[self.write_pos] = in_r;

            let read_pos = (self.write_pos + cap - delay) % cap;
            left[i] = self.ring_l[read_pos];
            right[i] = self.ring_r[read_pos];

            self.write_pos = (self.write_pos + 1) % cap;
        }
    }
}
