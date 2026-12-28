import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DARK_TRACK_PALETTE,
  MAJOR_INSTRUMENT_SYMBOLS,
  deriveTrackVisualTokens,
  getDefaultDarkTrackColor,
  getRandomDarkTrackColor,
  getRelativeLuminance,
  hexToHsv,
  hsvToHex,
  normalizeHexColor,
  resolveTrackSymbolId,
} from './trackAppearance';

describe('trackAppearance dark palette & infinite color math', () => {
  it('provides bright, vibrant studio swatches', () => {
    assert.ok(DARK_TRACK_PALETTE.length >= 8);
    for (const swatch of DARK_TRACK_PALETTE) {
      assert.match(swatch.hex, /^#[0-9a-f]{6}$/);
      const lum = getRelativeLuminance(swatch.hex);
      assert.ok(lum >= 0.25 && lum <= 0.72, `Expected bright vibrant luminance for ${swatch.name}, got ${lum}`);
      const { s, v } = hexToHsv(swatch.hex);
      assert.ok(s >= 35 && s <= 75, `Expected vibrant non-garish saturation for ${swatch.name}, got ${s}`);
      assert.ok(v >= 78 && v <= 96, `Expected bright studio value for ${swatch.name}, got ${v}`);
    }
  });

  it('cycles bright vibrant studio colors cleanly for new tracks', () => {
    const c0 = getDefaultDarkTrackColor(0, 'empty');
    const c1 = getDefaultDarkTrackColor(1, 'synth');
    const c2 = getDefaultDarkTrackColor(2, 'drums');
    assert.match(c0, /^#[0-9a-f]{6}$/);
    assert.match(c1, /^#[0-9a-f]{6}$/);
    assert.match(c2, /^#[0-9a-f]{6}$/);
    assert.ok(getRelativeLuminance(c0) >= 0.25 && getRelativeLuminance(c0) <= 0.72);
    assert.ok(getRelativeLuminance(c1) >= 0.25 && getRelativeLuminance(c1) <= 0.72);
  });

  it('round-trips HSV and Hex conversions accurately for infinite color selection', () => {
    const samples = ['#284a40', '#3b82f6', '#d97706', '#9333ea', '#14b8a6', '#ffffff', '#000000'];
    for (const hex of samples) {
      const hsv = hexToHsv(hex);
      const back = hsvToHex(hsv.h, hsv.s, hsv.v);
      const backHsv = hexToHsv(back);
      assert.ok(Math.abs(backHsv.s - hsv.s) <= 2);
      assert.ok(Math.abs(backHsv.v - hsv.v) <= 2);
    }
    assert.equal(hsvToHex(0, 100, 100), '#ff0000');
    assert.equal(hsvToHex(120, 100, 100), '#00ff00');
    assert.equal(hsvToHex(240, 100, 100), '#0000ff');
  });

  it('normalizes 3-digit and 6-digit hex inputs safely', () => {
    assert.equal(normalizeHexColor('abc'), '#aabbcc');
    assert.equal(normalizeHexColor('#284A40'), '#284a40');
    assert.equal(normalizeHexColor('invalid', '#323d5e'), '#323d5e');
  });

  it('derives readable high-contrast clip ink and crisp outline tokens even from dark base colors', () => {
    const tokens = deriveTrackVisualTokens('#284a40', false);
    assert.match(tokens.outlineColor, /^#[0-9a-f]{6}$/);
    assert.match(tokens.waveformColor, /^#[0-9a-f]{6}$/);
    assert.ok(getRelativeLuminance(tokens.headerInkColor) > 0.35);
    assert.ok(getRelativeLuminance(tokens.waveformColor) > 0.18);
    assert.ok(getRelativeLuminance(tokens.badgeIconColor) > 0.4);
    assert.ok(tokens.clipBodyBg.includes('linear-gradient'));
    assert.ok(tokens.clipHeaderBg.includes('linear-gradient'));
  });

  it('derives sunlit frosted-crystal tokens with deep legible jewel ink in Light Mode', () => {
    for (const swatch of DARK_TRACK_PALETTE) {
      const lightTokens = deriveTrackVisualTokens(swatch.hex, true, 'light');
      assert.ok(
        getRelativeLuminance(lightTokens.headerInkColor) < 0.25,
        `Expected deep legible header ink on sunlit pearl clip for ${swatch.name}, got ${lightTokens.headerInkColor}`
      );
      assert.ok(
        getRelativeLuminance(lightTokens.waveformColor) < 0.35,
        `Expected rich saturated waveform ink on sunlit pearl clip for ${swatch.name}, got ${lightTokens.waveformColor}`
      );
      assert.ok(lightTokens.clipBodyBg.includes('linear-gradient'));
      assert.ok(lightTokens.clipHeaderBg.includes('linear-gradient'));
      assert.ok(lightTokens.badgeFill.includes('linear-gradient'));
    }
  });

  it('includes 24 major & studio instrument symbols and resolves defaults + explicit overrides', () => {
    assert.equal(MAJOR_INSTRUMENT_SYMBOLS.length, 24);
    const ids = MAJOR_INSTRUMENT_SYMBOLS.map((s) => s.id);
    for (const req of [
      'piano', 'synth', 'bass', 'sub808', 'guitar', 'electric_guitar',
      'strings', 'brass', 'woodwind', 'sax', 'drums', 'percussion',
      'pad', 'arp', 'bell', 'vocal', 'choir', 'organ',
      'pluck', 'harp', 'sampler', 'loop', 'fx', 'bus',
    ]) {
      assert.ok(ids.includes(req as any), `Missing symbol ${req}`);
    }

    assert.equal(
      resolveTrackSymbolId({ instrumentType: 'guitar', type: 'midi', name: 'Lead Guitar' }),
      'guitar'
    );
    assert.equal(
      resolveTrackSymbolId({
        instrumentSymbol: 'brass',
        instrumentType: 'guitar',
        type: 'midi',
        name: 'Override Brass',
      }),
      'brass'
    );
    assert.equal(
      resolveTrackSymbolId({ instrumentType: 'empty', type: 'audio', name: 'Audio Stem' }),
      'sampler'
    );
    assert.equal(
      resolveTrackSymbolId({ instrumentType: 'empty', type: 'midi', name: 'Heavy 808 Sub' }),
      'sub808'
    );
  });

  it('assigns varied randomized studio colors for new tracks and avoids repeating the previous swatch', () => {
    const first = DARK_TRACK_PALETTE[0].hex;
    for (let i = 0; i < 20; i++) {
      const picked = getRandomDarkTrackColor(first, () => (i + 0.5) / 20);
      assert.notEqual(picked.toLowerCase(), first.toLowerCase());
      const lum = getRelativeLuminance(picked);
      assert.ok(lum >= 0.25 && lum <= 0.72);
      const tokens = deriveTrackVisualTokens(picked, false);
      assert.ok(getRelativeLuminance(tokens.waveformColor) > 0.18);
    }
  });

  it('derives opaque Logic-Pro-style Solid Matte Finish tokens with pure white notes/waveforms and minimalistic grid contrast', () => {
    const unselected = deriveTrackVisualTokens('#43705e', false, 'dark', { solidMatte: true });
    assert.equal(unselected.isSolidMatte, true);
    assert.equal(unselected.clipBodyBg, 'none');
    assert.equal(unselected.noteColor, '#ffffff');
    assert.equal(unselected.waveformColor, '#ffffff');
    assert.match(unselected.clipBodySolidBg, /^#[0-9a-f]{6}$/);

    const selected = deriveTrackVisualTokens('#43705e', true, 'dark', { solidMatte: true });
    assert.equal(selected.isSolidMatte, true);
    assert.equal(selected.clipBodyBg, 'none');
    assert.equal(selected.noteColor, '#ffffff');
    assert.equal(selected.waveformColor, '#ffffff');
    assert.match(selected.clipBodySolidBg, /^#[0-9a-f]{6}$/);
    assert.notEqual(selected.clipBodySolidBg, unselected.clipBodySolidBg);
    assert.ok(selected.clipGridColorMajor.startsWith('rgba('));
    assert.ok(selected.clipGridColorBar.startsWith('rgba('));
    assert.ok(selected.clipGridColorBeat.startsWith('rgba('));

    const brightSelected = deriveTrackVisualTokens('#f5e6a3', true, 'light', { solidMatte: true });
    assert.equal(brightSelected.clipHeaderInkColor, '#101814');
    assert.ok(brightSelected.clipGridColorMajor.startsWith('rgba(12, 21, 17'));
  });
});
