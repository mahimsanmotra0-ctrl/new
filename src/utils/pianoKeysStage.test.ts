import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PIANO_KEYS_SET_1,
  buildPianoKeyboardLayout,
  collectTimelineActiveNotes,
  computeKeyboardMidiRange,
  formatMidiNoteName,
  hitTestPianoKey,
  isPianoKeysSet1Track,
  mapQwertyEventToMidiPitch,
  resolvePianoKeySkinForTrack,
  scaleVelocityBySensitivity,
} from './pianoKeysStage';

test('PIANO_KEYS_SET_1 defines all 7 requested instruments with valid GM bank/program mappings', () => {
  assert.equal(PIANO_KEYS_SET_1.length, 7);
  assert.deepEqual(
    PIANO_KEYS_SET_1.map((i) => ({
      name: i.name,
      bank: i.gmBank,
      program: i.gmProgram,
    })),
    [
      { name: 'Concert Grand Piano', bank: 0, program: 0 },
      { name: 'Bright Pop Piano', bank: 0, program: 1 },
      { name: 'Soft Felt / Upright Piano', bank: 0, program: 3 },
      { name: 'Classic Rhodes EP', bank: 0, program: 4 },
      { name: 'Wurlitzer EP', bank: 0, program: 5 },
      { name: 'FM Digital EP (DX7 Style)', bank: 8, program: 5 },
      { name: 'Clavinet', bank: 0, program: 7 },
    ]
  );
});

test('resolvePianoKeySkinForTrack maps KeyInstrumentId, Soundfont ID, and GM Bank/Program accurately', () => {
  assert.equal(resolvePianoKeySkinForTrack({ keyInstrumentId: 'grand_piano' }), 'concert_grand');
  assert.equal(resolvePianoKeySkinForTrack({ keyInstrumentId: 'bright_pop_piano' }), 'bright_pop');
  assert.equal(resolvePianoKeySkinForTrack({ keyInstrumentId: 'upright_felt' }), 'soft_felt');
  assert.equal(resolvePianoKeySkinForTrack({ keyInstrumentId: 'electric_piano' }), 'classic_rhodes');
  assert.equal(resolvePianoKeySkinForTrack({ keyInstrumentId: 'wurlitzer_ep' }), 'wurlitzer');
  assert.equal(resolvePianoKeySkinForTrack({ keyInstrumentId: 'fm_digital_ep' }), 'fm_dx7');
  assert.equal(resolvePianoKeySkinForTrack({ keyInstrumentId: 'harpsichord_clav' }), 'clavinet');

  assert.equal(
    resolvePianoKeySkinForTrack({ soundfontInstrumentId: 'gm_5_fm_piano' }),
    'fm_dx7'
  );
  assert.equal(
    resolvePianoKeySkinForTrack({ gmBank: 8, gmProgram: 5 }),
    'fm_dx7'
  );
  assert.equal(
    resolvePianoKeySkinForTrack({ gmBank: 0, gmProgram: 3 }),
    'soft_felt'
  );
  assert.equal(
    isPianoKeysSet1Track({ keyInstrumentId: 'fm_digital_ep' }),
    true
  );
  assert.equal(
    isPianoKeysSet1Track({ keyInstrumentId: 'supersaw_lead' }),
    false
  );
});

test('mapQwertyEventToMidiPitch handles musical typing with octave bounds -2..+2', () => {
  assert.deepEqual(mapQwertyEventToMidiPitch('KeyA', 'a', 0), { midi: 60, keyLabel: 'A' });
  assert.deepEqual(mapQwertyEventToMidiPitch('KeyW', 'w', 0), { midi: 61, keyLabel: 'W' });
  assert.deepEqual(mapQwertyEventToMidiPitch('KeyK', 'k', 0), { midi: 72, keyLabel: 'K' });
  assert.deepEqual(mapQwertyEventToMidiPitch('KeyA', 'a', -2), { midi: 36, keyLabel: 'A' });
  assert.deepEqual(mapQwertyEventToMidiPitch('KeyA', 'a', 2), { midi: 84, keyLabel: 'A' });
  assert.equal(mapQwertyEventToMidiPitch('KeyZ', 'z', 0), null);
});

test('buildPianoKeyboardLayout & hitTestPianoKey prioritize topmost black keys cleanly', () => {
  const { startMidi, endMidi, qwertyBaseMidi } = computeKeyboardMidiRange(0);
  assert.equal(startMidi, 36);
  assert.equal(endMidi, 84);
  assert.equal(qwertyBaseMidi, 60);
  assert.equal(formatMidiNoteName(60), 'C4');

  const layout = buildPianoKeyboardLayout(startMidi, endMidi, 0, 100, 1000, 120, qwertyBaseMidi);
  // C3..C7 span across 4 octaves = 29 white keys, 20 black keys
  assert.equal(layout.whiteKeys.length, 29);
  assert.equal(layout.blackKeys.length, 20);

  const cSharp4 = layout.allKeysByMidi.get(61)!;
  assert.equal(cSharp4.isBlack, true);
  // Click inside black key upper region hits C#4, not C4 or D4
  const hitBlack = hitTestPianoKey(layout, cSharp4.x + cSharp4.width * 0.5, cSharp4.y + 12);
  assert.equal(hitBlack?.midi, 61);

  // Click below black key hits white C4
  const c4 = layout.allKeysByMidi.get(60)!;
  const hitWhite = hitTestPianoKey(layout, c4.x + c4.width * 0.35, layout.y + layout.height - 10);
  assert.equal(hitWhite?.midi, 60);
});

test('scaleVelocityBySensitivity & collectTimelineActiveNotes behave deterministically', () => {
  assert.equal(scaleVelocityBySensitivity(40, 0), 104);
  assert.equal(scaleVelocityBySensitivity(40, 100), 40);
  assert.equal(scaleVelocityBySensitivity(127, 100), 127);

  const active = collectTimelineActiveNotes(
    [
      { id: 'n1', pitch: 60, startBeat: 1.0, durationBeats: 1.0, velocity: 92 },
      { id: 'n2', pitch: 64, startBeat: 1.5, durationBeats: 0.75, velocity: 110 },
      { id: 'n3', pitch: 67, startBeat: 2.0, durationBeats: 1.0, velocity: 100 },
    ],
    1.75,
    0
  );
  assert.equal(active.has(60), true);
  assert.equal(active.has(64), true);
  assert.equal(active.has(67), false);
});
