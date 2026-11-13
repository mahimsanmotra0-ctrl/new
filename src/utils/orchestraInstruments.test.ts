import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GROUP_D_ORCHESTRA_INSTRUMENTS,
  computeAcousticSoundholePulse,
  computeAmpToneStackCurve,
  computeBowingExpressionWave,
  computeBrassPressureMeters,
  computeSoloVibratoWave,
  computeWorldStringNodes,
  createDefaultOrchestraInstrumentSettings,
  isOrchestraInstrumentId,
} from './orchestraInstruments';

test('GROUP_D_ORCHESTRA_INSTRUMENTS registers all 6 instruments and defaults', () => {
  assert.equal(GROUP_D_ORCHESTRA_INSTRUMENTS.length, 6);
  const expectedIds = [
    'acoustic_steel_guitar',
    'clean_electric_guitar',
    'orchestral_string_ensemble',
    'solo_violin_cello',
    'symphonic_brass_section',
    'world_plucks',
  ] as const;

  for (const id of expectedIds) {
    assert.equal(isOrchestraInstrumentId(id), true);
    const settings = createDefaultOrchestraInstrumentSettings(id);
    assert.ok(Object.keys(settings).length >= 4);
  }
  assert.equal(isOrchestraInstrumentId('grand_piano'), false);
});

test('Group D visual physics helpers produce bounded curves across controls', () => {
  const soundhole = computeAcousticSoundholePulse({
    bodyResonancePct: 80,
    pickAttackBrightness: 70,
    releaseDampingPct: 30,
    elapsedSec: 0.05,
  });
  assert.ok(soundhole.ringScale > 1.0 && soundhole.ringScale < 1.2);
  assert.equal(soundhole.stringVibrations.length, 6);

  const neckCurve = computeAmpToneStackCurve({ pickup: 'Neck', bass: 7, mid: 5, treble: 4 });
  const bridgeCurve = computeAmpToneStackCurve({ pickup: 'Bridge', bass: 4, mid: 5, treble: 8 });
  assert.ok(bridgeCurve[bridgeCurve.length - 1].gainDb > neckCurve[neckCurve.length - 1].gainDb);

  const bowLow = computeBowingExpressionWave({
    ccExpression: 20,
    swellAttackSec: 0.6,
    bowFrictionNoise: 25,
    warmthTiltDb: 2,
    phaseSec: 0.3,
  });
  const bowHigh = computeBowingExpressionWave({
    ccExpression: 120,
    swellAttackSec: 0.6,
    bowFrictionNoise: 25,
    warmthTiltDb: 2,
    phaseSec: 0.3,
  });
  const maxLow = Math.max(...bowLow.map(Math.abs));
  const maxHigh = Math.max(...bowHigh.map(Math.abs));
  assert.ok(maxHigh > maxLow);

  const vib = computeSoloVibratoWave({
    soloVoice: 'Violin',
    vibratoRateHz: 5.5,
    vibratoDepthCents: 30,
    bowPressurePct: 70,
    phaseSec: 0.25,
  });
  assert.ok(vib.length > 20);

  const brass = computeBrassPressureMeters({
    brassAttackSnap: 80,
    brillianceEdgePct: 60,
    roomMicDistance: 50,
    elapsedSec: 0.05,
  });
  assert.ok(brass.hornPressurePct >= 30 && brass.hornPressurePct <= 100);

  const sitarNodes = computeWorldStringNodes({
    voice: 'Sitar',
    bridgeBuzzPct: 60,
    sympatheticResonanceMix: 75,
    elapsedSec: 0.1,
  });
  assert.equal(sitarNodes.length, 7);
});
