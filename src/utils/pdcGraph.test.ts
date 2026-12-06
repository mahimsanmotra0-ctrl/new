import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeProjectPdc,
  formatLatencyMs,
  parsePluginPresetBlob,
  serializePluginPresetBlob,
  solvePdcGraph,
} from './pdcGraph.ts';
import type { ProjectState, Track, VstPluginInstance } from '../types/daw.ts';

function makeMockVst(overrides: Partial<VstPluginInstance> = {}): VstPluginInstance {
  return {
    instanceId: 'vst_inst_1',
    pluginId: 'vst_pro_eq',
    name: 'Pro-EQ',
    type: 'effect',
    format: 'VST3',
    enabled: true,
    bypassed: false,
    mix: 1,
    wetDry: 100,
    parameters: { lowGain: 0 },
    ...overrides,
  };
}

test('solvePdcGraph aligns tracks, groups, sidechains, and master bus', () => {
  const res = solvePdcGraph([
    {
      id: 'trk_1',
      kind: 'track',
      targetBusId: 'grp_1',
      pluginLatencySamples: 512,
      sidechainSources: [],
    },
    {
      id: 'trk_2',
      kind: 'track',
      targetBusId: 'grp_1',
      pluginLatencySamples: 128,
      sidechainSources: ['trk_1'],
    },
    {
      id: 'grp_1',
      kind: 'group',
      targetBusId: 'master',
      pluginLatencySamples: 64,
      sidechainSources: [],
    },
    {
      id: 'trk_3',
      kind: 'track',
      targetBusId: 'master',
      pluginLatencySamples: 0,
      sidechainSources: [],
    },
    {
      id: 'master',
      kind: 'master',
      targetBusId: null,
      pluginLatencySamples: 32,
      sidechainSources: [],
    },
  ]);

  assert.equal(res.totalMasterLatencySamples, 608);
  assert.equal(res.nodes.trk_1.outputDelaySamples, 0);
  assert.equal(res.nodes.trk_2.outputDelaySamples, 384);
  assert.equal(res.nodes.trk_3.outputDelaySamples, 576);
  assert.equal(res.nodes.grp_1.outputDelaySamples, 0);
});

test('computeProjectPdc ignores bypassed, crashed, or missing plugins', () => {
  const activeInst = makeMockVst({ latencySamples: 256 });
  const crashedInst = makeMockVst({ instanceId: 'vst_inst_2', latencySamples: 512, crashed: true });

  const tracks = [
    {
      id: 't1',
      name: 'Track 1',
      type: 'midi',
      color: '#57d99f',
      volume: 0.8,
      pan: 0,
      mute: false,
      solo: false,
      instrumentType: 'synth',
      waveform: 'sawtooth',
      attack: 0.01,
      release: 0.2,
      fx: { filterCutoff: 12000, reverbMix: 0 },
      notes: [],
      vstPlugins: [activeInst, crashedInst],
    } as Track,
    {
      id: 't2',
      name: 'Track 2',
      type: 'audio',
      color: '#38bdf8',
      volume: 0.8,
      pan: 0,
      mute: false,
      solo: false,
      instrumentType: 'none',
      waveform: 'sine',
      attack: 0.01,
      release: 0.2,
      fx: { filterCutoff: 12000, reverbMix: 0 },
      notes: [],
      vstPlugins: [],
    } as Track,
  ];

  const pdc = computeProjectPdc({ tracks } as Pick<ProjectState, 'tracks'>);
  assert.equal(pdc.totalMasterLatencySamples, 256);
  assert.equal(pdc.nodes.t1.outputDelaySamples, 0);
  assert.equal(pdc.nodes.t2.outputDelaySamples, 256);
  assert.equal(formatLatencyMs(256, 48000), '5.3 ms');
});

test('preset serialization roundtrip', () => {
  const inst = makeMockVst({ wetDry: 65, mix: 0.65 });
  const serialized = serializePluginPresetBlob(inst);
  const parsed = parsePluginPresetBlob(serialized);
  assert.ok(parsed);
  assert.equal(parsed.wetDry, 65);
});
