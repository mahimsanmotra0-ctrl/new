import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILTIN_WAVETABLE_BANKS,
  buildAbletonParamJson,
  buildPreviewMidiBytes,
  buildReelPackBundleJson,
  buildSfzInstrumentExport,
  computeAbleReelTargetModulation,
  computeSvfFrequencyResponse,
  createInitAbleReelPreset,
  evaluateEnvelopeAtTime,
  evaluateLfoCurveAtPhase,
  evaluateRemapCurve,
  evaluateWavetableFrame,
  harmonicsToSamples,
  parseReelPresetJson,
  parseWavetableImportFile,
  samplesToHarmonics,
  serializeReelPreset,
  serializeReelWavetable,
  upsertAbleReelModLink,
} from './ableReelPro';

describe('AbleReel Pro — ReelSynth Engine Model & Interop', () => {
  it('interpolates 256-frame wavetables smoothly and computes 64 harmonic bins', () => {
    const bank = BUILTIN_WAVETABLE_BANKS[0];
    assert.equal(bank.frameCount, 256);

    const frame0 = evaluateWavetableFrame(bank, 0, 'None', 0);
    const frame128 = evaluateWavetableFrame(bank, 128, 'None', 0);
    const frame255 = evaluateWavetableFrame(bank, 255, 'None', 0);

    assert.equal(frame0.samples.length, 128);
    assert.equal(frame0.harmonics.length, 64);
    assert.ok(frame0.harmonics[0] > 0.75, 'Sine frame 0 should peak at 1st harmonic');
    assert.ok(frame255.harmonics[2] > 0.15, 'Square frame 255 should contain odd harmonics');
    assert.notDeepEqual(frame0.samples, frame128.samples);

    // Warping changes sample contour visibly
    const warped = evaluateWavetableFrame(bank, 128, 'Sync', 65);
    assert.notDeepEqual(warped.samples, frame128.samples);
  });

  it('roundtrips harmonic bins to waveform samples and back cleanly', () => {
    const bins = new Array<number>(64).fill(0);
    bins[0] = 0.9;
    bins[2] = 0.35;
    const samples = harmonicsToSamples(bins);
    const analyzed = samplesToHarmonics(samples);
    assert.ok(analyzed[0] > 0.75);
    assert.ok(analyzed[2] > 0.25);
    assert.ok(analyzed[1] < 0.05);
  });

  it('evaluates SVF filter modes, ADSR stages, LFO curve & Bezier remap curves', () => {
    const lp = computeSvfFrequencyResponse({
      mode: 'LP 24dB',
      cutoffHz: 1200,
      resonance: 60,
      drive: 15,
      morph: 0,
    });
    assert.ok(lp[4] > lp[lp.length - 4], 'LP filter should attenuate top end');

    const preset = createInitAbleReelPreset();
    const env = preset.envelopes[0];
    const att = evaluateEnvelopeAtTime(env, env.attackSec * 0.5, false, 0);
    assert.equal(att.stage, 'attack');
    assert.ok(att.level > 0 && att.level <= 1);
    const rel = evaluateEnvelopeAtTime(env, 1.0, true, env.releaseSec * 0.5);
    assert.equal(rel.stage, 'release');

    const lfoVal = evaluateLfoCurveAtPhase(preset.lfos[0].points, 0.25, 0);
    assert.ok(lfoVal > 0.85);

    const remap = evaluateRemapCurve(
      [
        { x: 0, y: 0, curve: 0.6 },
        { x: 1, y: 1, curve: 0 },
      ],
      0.5
    );
    assert.ok(remap < 0.5, 'Positive curve tension produces convex/exp response');
  });

  it('supports drag-drop modulation linking and range previews', () => {
    let links = createInitAbleReelPreset().modLinks;
    links = upsertAbleReelModLink(links, 'lfo_2', 'oscB_wtPos', 0.45);
    const mod = computeAbleReelTargetModulation(0.5, 'oscB_wtPos', links, {
      env_1: 0,
      env_2: 0,
      env_3: 0,
      lfo_1: 0,
      lfo_2: 0.8,
      lfo_3: 0,
      lfo_4: 0,
      rnd_1: 0,
      rnd_2: 0,
      macro_1: 0,
      macro_2: 0,
      macro_3: 0,
      macro_4: 0,
      vel: 0,
      mod: 0,
      note: 0,
      aftertouch: 0,
    });
    assert.equal(mod.activeLinks.length, 1);
    assert.ok(mod.liveNorm > 0.8);
    assert.ok(mod.maxNorm >= mod.liveNorm);
  });

  it('bridges .reelpreset, .reelwt, .vitaltable, reelpack, Ableton JSON, SFZ, and MIDI exports', () => {
    const preset = createInitAbleReelPreset({ name: 'Test Aurora' });
    const json = serializeReelPreset(preset);
    const parsed = parseReelPresetJson(json);
    assert.ok(parsed);
    assert.equal(parsed?.name, 'Test Aurora');

    const wtJson = serializeReelWavetable(BUILTIN_WAVETABLE_BANKS[1]);
    const wtBuf = new TextEncoder().encode(wtJson).buffer;
    const wtImported = parseWavetableImportFile('analog.reelwt', wtBuf);
    assert.ok(wtImported.bank);
    assert.equal(wtImported.bank?.frameCount, 256);

    const vitalJson = JSON.stringify({
      name: 'Vital Test',
      groups: [
        {
          components: [
            {
              keyframes: [
                { position: 0, wave_data: [0, 0.5, 1, 0.5, 0, -0.5, -1, -0.5] },
                { position: 255, wave_data: [1, 1, 1, 1, -1, -1, -1, -1] },
              ],
            },
          ],
        },
      ],
    });
    const vitalImported = parseWavetableImportFile(
      'crystal.vitaltable',
      new TextEncoder().encode(vitalJson).buffer
    );
    assert.ok(vitalImported.bank);
    assert.equal(vitalImported.bank?.sourceFormat, 'vitaltable');

    const abletonJson = JSON.parse(buildAbletonParamJson(preset));
    assert.equal(abletonJson.schema, 'ableton-reelsynth-device-v1');
    const sfz = buildSfzInstrumentExport(preset);
    assert.ok(sfz.includes('<global>') && sfz.includes('ampeg_attack='));
    const pack = JSON.parse(
      buildReelPackBundleJson(preset, BUILTIN_WAVETABLE_BANKS[0], BUILTIN_WAVETABLE_BANKS[1])
    );
    assert.equal(pack.format, 'reelpack-bundle-v1');
    const midi = buildPreviewMidiBytes(preset.name);
    assert.equal(String.fromCharCode(midi[0], midi[1], midi[2], midi[3]), 'MThd');
  });
});
