import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultDrumPads } from './defaults';
import {
  DRUM_PAD_SYMBOLS,
  applyDrumPadSymbolChoice,
  getDrumPadSymbolMeta,
  resolveDrumPadSymbolId,
} from './drumPadSymbols';
import { DrumPad } from '../types/daw';

function makePad(overrides: Partial<DrumPad> = {}): DrumPad {
  return {
    id: 0,
    name: 'Kick 808',
    keyTrigger: '1',
    soundType: 'kick',
    peaks: [0.5, 0.2],
    durationSeconds: 0.4,
    trimStart: 0,
    trimEnd: 1,
    volume: 1,
    pitchSemitones: 0,
    pan: 0,
    isLoop: false,
    color: '#57d99f',
    ...overrides,
  };
}

test('drumPadSymbols catalog, resolution & assignment', async (t) => {
  await t.test('covers all core DrumPad soundTypes plus cowbell & fx', () => {
    const ids = new Set(DRUM_PAD_SYMBOLS.map((s) => s.id));
    for (const required of [
      'kick',
      'snare',
      'clap',
      'hihat',
      'openhat',
      'tom',
      'crash',
      'ride',
      'rimshot',
      'shaker',
      'bass808',
      'perc',
      'cowbell',
      'fx',
    ] as const) {
      assert.ok(ids.has(required), `Missing drum symbol ${required}`);
    }
    assert.equal(getDrumPadSymbolMeta('hihat').soundType, 'hihat');
    assert.equal(getDrumPadSymbolMeta('cowbell').soundType, 'perc');
  });

  await t.test('resolves explicit symbolId first and falls back to pad name/soundType', () => {
    assert.equal(resolveDrumPadSymbolId(makePad({ symbolId: 'openhat' })), 'openhat');
    assert.equal(resolveDrumPadSymbolId(makePad({ name: 'Cowbell Live', soundType: 'perc' })), 'cowbell');
    assert.equal(resolveDrumPadSymbolId(makePad({ name: 'Vinyl Hat Closed', soundType: 'hihat' })), 'hihat');
    assert.equal(resolveDrumPadSymbolId(makePad({ name: 'Custom Sample', soundType: 'snare' })), 'snare');
  });

  await t.test('assigns symbol choice & soundType cleanly while respecting custom vs default names', () => {
    const customWavPad = makePad({ name: 'My Tight Hat.wav', sampleFileName: 'My Tight Hat.wav' });
    const assignedCustom = applyDrumPadSymbolChoice(customWavPad, 'hihat');
    assert.equal(assignedCustom.symbolId, 'hihat');
    assert.equal(assignedCustom.soundType, 'hihat');
    assert.equal(assignedCustom.name, 'My Tight Hat.wav');

    const defaultNamedPad = makePad({ name: 'Kick' });
    const assignedRole = applyDrumPadSymbolChoice(defaultNamedPad, 'openhat');
    assert.equal(assignedRole.symbolId, 'openhat');
    assert.equal(assignedRole.soundType, 'openhat');
    assert.equal(assignedRole.name, 'Open Hat');
  });

  await t.test('creates silent empty kit pads and activates them when a symbol is assigned', () => {
    const emptyPads = createDefaultDrumPads('empty');
    assert.equal(emptyPads.length, 16);
    assert.equal(emptyPads[0].isEmpty, true);
    assert.equal(emptyPads[0].name, 'Empty');
    assert.deepEqual(emptyPads[0].peaks, []);
    assert.equal(resolveDrumPadSymbolId(emptyPads[0]), 'empty');

    const filled = applyDrumPadSymbolChoice(emptyPads[0], 'snare');
    assert.equal(filled.isEmpty, false);
    assert.equal(filled.symbolId, 'snare');
    assert.equal(filled.soundType, 'snare');
    assert.equal(filled.name, 'Snare');
  });
});
