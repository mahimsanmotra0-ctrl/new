import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DAW_THEMES,
  DEFAULT_DAW_THEME_ID,
  DEFAULT_GLASS_BLEND,
  clampGlassBlend,
  clampHighContrastLevel,
  computeAppleLiquidGlassVars,
  getDawThemeById,
} from './dawTheme';
import { getRelativeLuminance } from './trackAppearance';

test('dawTheme catalog & Apple Liquid Glass blend calculation', async (t) => {
  await t.test('provides Mint Mocha plus 6 curated whole-DAW studio themes with valid contrast', () => {
    assert.ok(DAW_THEMES.length >= 6);
    assert.equal(DAW_THEMES[0].id, DEFAULT_DAW_THEME_ID);

    const ids = new Set(DAW_THEMES.map((th) => th.id));
    assert.equal(ids.size, DAW_THEMES.length);
    assert.ok(ids.has('obsidian_noir'));
    assert.ok(ids.has('slate_graphite'));
    assert.ok(ids.has('midnight_cobalt'));

    for (const theme of DAW_THEMES) {
      assert.match(theme.bg, /^#[0-9a-f]{6}$/i);
      assert.match(theme.surface, /^#[0-9a-f]{6}$/i);
      assert.match(theme.accent, /^#[0-9a-f]{6}$/i);
      assert.match(theme.text, /^#[0-9a-f]{6}$/i);
      assert.ok(getRelativeLuminance(theme.text) > getRelativeLuminance(theme.bg) + 0.45);
      assert.ok(getRelativeLuminance(theme.accent) > getRelativeLuminance(theme.accentInk) + 0.18);
    }
  });

  await t.test('interpolates smoothly between Left (0 = Apple Translucent) and Right (1 = Original Default)', () => {
    const theme = getDawThemeById('obsidian_noir');
    const appleVars = computeAppleLiquidGlassVars(theme, 0);
    const midVars = computeAppleLiquidGlassVars(theme, 0.5);
    const originalVars = computeAppleLiquidGlassVars(theme, 1);

    const appleBlur = parseInt(appleVars['--glass-blur-surface'], 10);
    const midBlur = parseInt(midVars['--glass-blur-surface'], 10);
    const origBlur = parseInt(originalVars['--glass-blur-surface'], 10);

    assert.ok(appleBlur > midBlur && midBlur > origBlur);
    assert.equal(appleVars['--daw-apple-amount'], '1');
    assert.equal(originalVars['--daw-apple-amount'], '0');
    assert.equal(clampGlassBlend(-1), 0);
    assert.equal(clampGlassBlend(3), 1);
    assert.equal(clampGlassBlend(Number.NaN), DEFAULT_GLASS_BLEND);
  });

  await t.test('falls back cleanly to default Mint Mocha for unknown theme IDs', () => {
    assert.equal(getDawThemeById('non_existent').id, DEFAULT_DAW_THEME_ID);
    assert.equal(getDawThemeById(undefined).id, DEFAULT_DAW_THEME_ID);
  });

  await t.test('scales contrast luminance/depth darkening smoothly with highContrastLevel without whitening borders or touching grid tokens', () => {
    const theme = getDawThemeById('slate_graphite');
    const normalVars = computeAppleLiquidGlassVars(theme, 0.5, false, 1);
    const softHcVars = computeAppleLiquidGlassVars(theme, 0.5, true, 0.3);
    const maxHcVars = computeAppleLiquidGlassVars(theme, 0.5, true, 1);

    assert.ok(getRelativeLuminance(softHcVars['--daw-text']) >= getRelativeLuminance(normalVars['--daw-text']));
    assert.ok(getRelativeLuminance(maxHcVars['--daw-text']) >= getRelativeLuminance(softHcVars['--daw-text']));
    assert.ok(getRelativeLuminance(softHcVars['--daw-bg']) < getRelativeLuminance(normalVars['--daw-bg']));
    assert.ok(getRelativeLuminance(maxHcVars['--daw-bg']) < getRelativeLuminance(softHcVars['--daw-bg']));
    assert.ok(getRelativeLuminance(maxHcVars['--daw-surface']) < getRelativeLuminance(normalVars['--daw-surface']));
    // Borders must darken/stay restrained (never whiten into bright white outlines)
    assert.ok(getRelativeLuminance(maxHcVars['--daw-border']) <= getRelativeLuminance(normalVars['--daw-border']));
    assert.ok(getRelativeLuminance(maxHcVars['--daw-border-strong']) <= getRelativeLuminance(normalVars['--daw-border-strong']));
    assert.equal(softHcVars['--daw-grid-beat'], normalVars['--daw-grid-beat']);
    assert.equal(maxHcVars['--daw-grid-bar'], normalVars['--daw-grid-bar']);
    assert.equal(clampHighContrastLevel(-1), 0.1);
    assert.equal(clampHighContrastLevel(5), 1);
  });
});
