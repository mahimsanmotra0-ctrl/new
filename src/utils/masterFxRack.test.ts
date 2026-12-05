import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MASTER_FX_CATALOG,
  applyMacroKnobValue,
  applyMasterFxPreset,
  applySpectrumGrabCutToChain,
  computeBitcrusherStepSample,
  computeCompressorTransferPoint,
  computeGoniometerPoints,
  computeParametricEqResponse,
  computePingPongTaps,
  computeReverbDecayCurve,
  computeWaveshaperCurve,
  createDefaultEqBands,
  createFlatEqBands,
  createMasterFxCard,
  getActiveParametricEqBands,
  groupEffectsIntoMacroRack,
  reorderChainNodes,
  toggleMasterFxAbSlot,
  ungroupMacroRack,
  updateMasterFxParam,
  updateParametricEqBand,
} from './masterFxRack';

test('MASTER_FX_CATALOG contains all 13 core effects across 3 categories including Graillon Vocal Shifter', () => {
  assert.equal(MASTER_FX_CATALOG.length, 13);
  const categories = new Set(MASTER_FX_CATALOG.map((item) => item.category));
  assert.deepEqual(
    categories,
    new Set(['Dynamics & EQ', 'Distortion & Saturation', 'Time, Space & Modulation'])
  );
  const grail = MASTER_FX_CATALOG.find((item) => item.id === 'graillon_vocal');
  assert.ok(grail);
  assert.ok(grail.presets.length >= 6);
});

test('A/B compare preserves independent parameter edits and preset loading works', () => {
  let eq = createMasterFxCard('parametric_eq', '< Default >');
  assert.equal(eq.activeSlot, 'A');

  eq = updateParametricEqBand(eq, 3, { gainDb: 7.5, freqHz: 3200, q: 2.5 });
  assert.equal(eq.eqBandsA?.[2].gainDb, 7.5);
  assert.equal(eq.eqBandsB?.[2].gainDb, 2.5);

  eq = toggleMasterFxAbSlot(eq);
  assert.equal(eq.activeSlot, 'B');
  eq = applyMasterFxPreset(eq, 'Vocal Air');
  assert.equal(eq.presetName, 'Vocal Air');
  assert.equal(eq.eqBandsB?.[3].gainDb, 6.2);
  // Slot A still intact
  assert.equal(eq.eqBandsA?.[2].gainDb, 7.5);
});

test('reorderChainNodes moves effect cards cleanly without duplicating or dropping', () => {
  const c1 = createMasterFxCard('parametric_eq');
  const c2 = createMasterFxCard('multimode_distortion');
  const c3 = createMasterFxCard('algorithmic_reverb');
  const reordered = reorderChainNodes([c1, c2, c3], 2, 0);
  assert.deepEqual(
    reordered.map((c) => c.effectId),
    ['algorithmic_reverb', 'parametric_eq', 'multimode_distortion']
  );
});

test('groupEffectsIntoMacroRack groups 2+ cards, scales mapped params via Macro knob, and ungroups cleanly', () => {
  const dist = createMasterFxCard('multimode_distortion');
  const verb = createMasterFxCard('algorithmic_reverb');
  const eq = createMasterFxCard('parametric_eq');

  const grouped = groupEffectsIntoMacroRack([dist, verb, eq], [dist.instanceId, verb.instanceId]);
  assert.equal(grouped.length, 2);
  const rack = grouped[0];
  assert.equal(rack.kind, 'rack');
  if (rack.kind !== 'rack') throw new Error('Expected rack');
  assert.equal(rack.macros.length, 4);
  assert.equal(rack.children.length, 2);

  const tweakedRack = applyMacroKnobValue(rack, 'macro_1', 100);
  assert.equal(tweakedRack.children[0].paramsA.drive, 100);

  const ungrouped = ungroupMacroRack([tweakedRack, eq], tweakedRack.instanceId);
  assert.equal(ungrouped.length, 3);
  assert.equal(ungrouped[0].kind, 'effect');
});

test('DSP math helpers accurately model EQ, Compressor knee, Distortion, Bitcrusher, Reverb, Delay, Goniometer', () => {
  const bands = createDefaultEqBands();
  const flat = computeParametricEqResponse(
    bands.map((b) => ({ ...b, enabled: false })),
    0,
    32
  );
  assert.ok(flat.every((db) => db === 0));

  const compBelow = computeCompressorTransferPoint(-30, -18, 4, 0);
  assert.equal(compBelow.gainReductionDb, 0);
  const compAbove = computeCompressorTransferPoint(-6, -18, 4, 0);
  assert.equal(compAbove.outputDb, -15);
  assert.equal(compAbove.gainReductionDb, 9);

  const hardClip = computeWaveshaperCurve('Hard', 100, 0.8);
  assert.equal(hardClip, 1);

  const s1 = computeBitcrusherStepSample(0.11, 2, 8, 64, 0);
  const s2 = computeBitcrusherStepSample(0.12, 2, 8, 64, 0);
  assert.equal(s1, s2);

  const verbTail = computeReverbDecayCurve('Hall', 4.0, 20, 24);
  assert.ok(verbTail[2] > verbTail[23]);

  const taps = computePingPongTaps('1/4', '3/16', 50, true, true);
  assert.equal(taps[0].channel, 'L');
  assert.equal(taps[1].channel, 'R');

  const mono = computeGoniometerPoints(0, 0, 16);
  assert.equal(mono.correlation, 1);
  assert.ok(mono.points.every((p) => p.x === 0));

  const wide = computeGoniometerPoints(200, 0, 16);
  assert.ok(wide.correlation < mono.correlation);

  // Verify updateMasterFxParam updates active slot cleanly
  let comp = createMasterFxCard('dynamic_compressor');
  comp = updateMasterFxParam(comp, 'threshold', -24);
  assert.equal(comp.paramsA.threshold, -24);
});

test('createFlatEqBands starts neutral and applySpectrumGrabCutToChain creates or reuses EQ bands cleanly', () => {
  const flat = createFlatEqBands();
  assert.equal(flat.length, 4);
  assert.ok(flat.every((b) => b.gainDb === 0));
  assert.equal(getActiveParametricEqBands([]), null);

  // Auto-creates a flat Parametric EQ card when missing
  const created = applySpectrumGrabCutToChain([], {
    freqHz: 460,
    gainDb: -6.5,
    q: 4.5,
  });
  assert.equal(created.nextChain.length, 1);
  assert.equal(created.bandId, 2);
  const createdBands = getActiveParametricEqBands(created.nextChain);
  assert.ok(createdBands);
  assert.equal(createdBands[1].freqHz, 460);
  assert.equal(createdBands[1].gainDb, -6.5);
  assert.equal(createdBands[1].q, 4.5);
  assert.equal(createdBands[1].type, 'peaking');
  // Other bands remain untouched at 0 dB
  assert.equal(createdBands[0].gainDb, 0);
  assert.equal(createdBands[2].gainDb, 0);

  // Reuses existing card & updates matching band rather than creating duplicate EQ cards
  const updated = applySpectrumGrabCutToChain(created.nextChain, {
    freqHz: 475,
    gainDb: -9.0,
    q: 5.0,
    bandId: created.bandId,
  });
  assert.equal(updated.nextChain.length, 1);
  assert.equal(updated.bandId, created.bandId);
  assert.equal(updated.bands[1].gainDb, -9.0);

  // Also detects EQ nested inside a Macro Rack
  const dist = createMasterFxCard('multimode_distortion');
  const eq = createMasterFxCard('parametric_eq', '< Default >');
  const rackChain = groupEffectsIntoMacroRack([dist, eq], [dist.instanceId, eq.instanceId]);
  const rackBands = getActiveParametricEqBands(rackChain);
  assert.ok(rackBands);
  const rackUpdated = applySpectrumGrabCutToChain(rackChain, {
    freqHz: 2550,
    gainDb: -4.2,
  });
  assert.equal(rackUpdated.nextChain.length, 1);
  assert.equal(rackUpdated.nextChain[0].kind, 'rack');
});
