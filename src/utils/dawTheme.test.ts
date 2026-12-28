import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DAW_DENSITY_PRESETS,
  DAW_FONT_FAMILIES,
  DAW_THEMES,
  DEFAULT_DAW_THEME_ID,
  DEFAULT_DISPLAY_SETTINGS,
  DEFAULT_GLASS_BLEND,
  DEFAULT_GLOBAL_GLOW,
  DEFAULT_GLOBAL_GLOW_LEVEL,
  DEFAULT_GRID_VISIBILITY,
  DEFAULT_HIGH_CONTRAST,
  DEFAULT_HIGH_CONTRAST_LEVEL,
  clampFontSizePx,
  clampGlassBlend,
  clampGlobalGlowLevel,
  clampGridVisibility,
  clampHighContrastLevel,
  clampUiScale,
  computeAppleLiquidGlassVars,
  computeDisplayCssVars,
  getDawThemeById,
  getDensityPresetScale,
} from './dawTheme';
import { getRelativeLuminance } from './trackAppearance';

test('dawTheme catalog, Light/Dark modes, Display Settings & Apple Liquid Glass', async (t) => {
  await t.test('provides Mint Mocha plus 6 curated whole-DAW studio themes with valid Dark & Light contrast', () => {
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

      // Light mode palette: sculpted stone (never blinding pure white), crisp dark ink
      const lightBgLum = getRelativeLuminance(theme.light.bg);
      const lightTextLum = getRelativeLuminance(theme.light.text);
      assert.ok(lightBgLum > 0.55 && lightBgLum < 0.85, `Expected non-glaring light bg for ${theme.id}, got ${lightBgLum}`);
      assert.ok(lightTextLum < 0.05, `Expected crisp dark text for light mode ${theme.id}, got ${lightTextLum}`);
      assert.ok(lightBgLum - lightTextLum > 0.5);
    }
  });

  await t.test('interpolates smoothly between Left (0 = Apple Translucent) and Right (1 = Original Studio)', () => {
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
    assert.ok(appleVars['--glass-track-controls-bg'].includes('linear-gradient'));
    assert.ok(appleVars['--glass-dock-bg'].includes('linear-gradient'));
    const mintDockVars = computeAppleLiquidGlassVars(getDawThemeById('mint_mocha'), 0);
    const cobaltDockVars = computeAppleLiquidGlassVars(getDawThemeById('midnight_cobalt'), 0);
    assert.equal(
      mintDockVars['--glass-dock-bg'],
      cobaltDockVars['--glass-dock-bg'],
      'Frosted dock glass must stay neutral and not wash with theme colors'
    );
    assert.ok(mintDockVars['--glass-dock-bg'].includes('0.3)'), 'Expected lighter see-through frosted dock dark top alpha');
    const lightMintDockVars = computeAppleLiquidGlassVars(getDawThemeById('mint_mocha'), 0, false, 1, 'light');
    assert.ok(lightMintDockVars['--glass-dock-bg'].includes('0.58)'), 'Expected sunlit crystal frosted dock light top alpha');
    assert.ok(!mintDockVars['--glass-refraction'].includes('radial-gradient'));
    assert.equal(clampGlassBlend(-1), 0);
    assert.equal(clampGlassBlend(3), 1);
    assert.equal(clampGlassBlend(Number.NaN), DEFAULT_GLASS_BLEND);
  });

  await t.test('falls back cleanly to default Mint Mocha for unknown theme IDs', () => {
    assert.equal(getDawThemeById('non_existent').id, DEFAULT_DAW_THEME_ID);
    assert.equal(getDawThemeById(undefined).id, DEFAULT_DAW_THEME_ID);
  });

  await t.test('scales contrast luminance/depth darkening smoothly in Dark mode without whitening borders or touching grid tokens', () => {
    const theme = getDawThemeById('slate_graphite');
    const normalVars = computeAppleLiquidGlassVars(theme, 0.5, false, 1, 'dark');
    const softHcVars = computeAppleLiquidGlassVars(theme, 0.5, true, 0.3, 'dark');
    const maxHcVars = computeAppleLiquidGlassVars(theme, 0.5, true, 1, 'dark');

    assert.ok(getRelativeLuminance(softHcVars['--daw-text']) >= getRelativeLuminance(normalVars['--daw-text']));
    assert.ok(getRelativeLuminance(maxHcVars['--daw-text']) >= getRelativeLuminance(softHcVars['--daw-text']));
    assert.ok(getRelativeLuminance(softHcVars['--daw-bg']) < getRelativeLuminance(normalVars['--daw-bg']));
    assert.ok(getRelativeLuminance(maxHcVars['--daw-bg']) < getRelativeLuminance(softHcVars['--daw-bg']));
    assert.ok(getRelativeLuminance(maxHcVars['--daw-surface']) < getRelativeLuminance(normalVars['--daw-surface']));
    assert.ok(getRelativeLuminance(maxHcVars['--daw-border']) <= getRelativeLuminance(normalVars['--daw-border']));
    assert.ok(getRelativeLuminance(maxHcVars['--daw-border-strong']) <= getRelativeLuminance(normalVars['--daw-border-strong']));
    assert.equal(softHcVars['--daw-grid-beat'], normalVars['--daw-grid-beat']);
    assert.equal(maxHcVars['--daw-grid-bar'], normalVars['--daw-grid-bar']);
    assert.equal(clampHighContrastLevel(-1), 0.1);
    assert.equal(clampHighContrastLevel(5), 1);
  });

  await t.test('scales Light mode Contrast smoothly (deeper ink & sculpted borders without glaring white) and keeps grid steady', () => {
    const theme = getDawThemeById('mint_mocha');
    const lightNormal = computeAppleLiquidGlassVars(theme, 0.35, false, 1, 'light');
    const lightHc = computeAppleLiquidGlassVars(theme, 0.35, true, 1, 'light');

    assert.ok(getRelativeLuminance(lightHc['--daw-text']) <= getRelativeLuminance(lightNormal['--daw-text']));
    assert.ok(getRelativeLuminance(lightHc['--daw-border']) < getRelativeLuminance(lightNormal['--daw-border']));
    assert.ok(getRelativeLuminance(lightHc['--daw-surface']) < 0.96, 'Light surface must stay crystal-tinted, not pure #ffffff white');
    assert.equal(lightHc['--daw-grid-beat'], lightNormal['--daw-grid-beat']);
    assert.equal(lightHc['--daw-grid-bar'], lightNormal['--daw-grid-bar']);
  });

  await t.test('computes screen density presets, custom UI scaling, practical font families, and bold/italic CSS tokens', () => {
    assert.ok(DAW_FONT_FAMILIES.length >= 4);
    assert.ok(DAW_DENSITY_PRESETS.some((p) => p.id === 'congested'));
    assert.ok(DAW_DENSITY_PRESETS.some((p) => p.id === 'compact'));
    assert.ok(DAW_DENSITY_PRESETS.some((p) => p.id === 'spacious'));

    assert.ok(getDensityPresetScale('congested') < getDensityPresetScale('compact'));
    assert.ok(getDensityPresetScale('compact') < getDensityPresetScale('standard'));
    assert.ok(getDensityPresetScale('standard') < getDensityPresetScale('spacious'));
    assert.equal(getDensityPresetScale('custom', 1.17), 1.17);
    assert.equal(clampUiScale(0.2), 0.8);
    assert.equal(clampUiScale(2.5), 1.24);
    assert.equal(clampFontSizePx(8), 12);
    assert.equal(clampFontSizePx(30), 18);

    const vars = computeDisplayCssVars({
      ...DEFAULT_DISPLAY_SETTINGS,
      densityPreset: 'compact',
      fontSizePx: 16,
      fontFamily: 'ibm_plex',
      fontBold: true,
      fontItalic: true,
    });
    assert.equal(vars['--daw-font-size-px'], '16px');
    assert.equal(vars['--daw-font-weight-base'], '600');
    assert.equal(vars['--daw-font-style'], 'italic');
    assert.ok(vars['--daw-font-family'].includes('IBM Plex Sans'));
    assert.ok(parseInt(vars['--daw-sidebar-w'], 10) < 288);
    assert.ok(parseInt(vars['--daw-track-ctrl-w'], 10) < 256);
  });

  await t.test('defaults Contrast ON at 50%, defaults Gridlines Intensity to 70% with non-whitish colors, and keeps Piano Roll heavily frosted', () => {
    assert.equal(DEFAULT_HIGH_CONTRAST, true);
    assert.equal(DEFAULT_HIGH_CONTRAST_LEVEL, 0.5);
    assert.equal(DEFAULT_GRID_VISIBILITY, 0.7);
    assert.equal(DEFAULT_DISPLAY_SETTINGS.gridVisibility, 0.7);

    assert.equal(clampGridVisibility(0), 0.15);
    assert.equal(clampGridVisibility(5), 2.0);

    const theme = getDawThemeById('mint_mocha');
    const dimGrid = computeAppleLiquidGlassVars(theme, 0.25, true, 0.5, 'dark', 0.3);
    const defaultGrid = computeAppleLiquidGlassVars(theme, 0.25, true, 0.5, 'dark', DEFAULT_GRID_VISIBILITY);
    const brightGrid = computeAppleLiquidGlassVars(theme, 0.25, true, 0.5, 'dark', 1.8);

    const extractAlpha = (rgba: string) => {
      const m = /,\s*([0-9.]+)\)$/.exec(rgba);
      return m ? parseFloat(m[1]) : 0;
    };

    assert.ok(
      extractAlpha(dimGrid['--daw-grid-bar-line']) < extractAlpha(defaultGrid['--daw-grid-bar-line']) &&
        extractAlpha(defaultGrid['--daw-grid-bar-line']) < extractAlpha(brightGrid['--daw-grid-bar-line']),
      'Gridlines visibility slider must scale bar line alpha monotonically'
    );
    assert.ok(
      extractAlpha(defaultGrid['--daw-grid-beat-line']) >= 0.11,
      'Default grid beat visibility should remain readable at 70% default intensity'
    );
    assert.ok(
      !defaultGrid['--daw-grid-bar-line'].startsWith('rgba(255, 255, 255'),
      'Dark mode gridlines must use theme-integrated slate hues rather than pure white'
    );
    assert.ok(
      extractAlpha(defaultGrid['--daw-clip-grid-bar']) < extractAlpha(defaultGrid['--daw-grid-bar-line']),
      'Inside-clip bar lines should stay softer than outer timeline gridlines'
    );
    assert.ok(
      extractAlpha(defaultGrid['--daw-clip-grid-beat']) < extractAlpha(defaultGrid['--daw-grid-beat-line']),
      'Inside-clip beat lines should stay softer than outer timeline gridlines'
    );
    assert.ok(
      extractAlpha(defaultGrid['--daw-piano-grid-bar']) > extractAlpha(defaultGrid['--daw-grid-bar-line']) &&
        extractAlpha(defaultGrid['--daw-piano-grid-beat']) > extractAlpha(defaultGrid['--daw-grid-beat-line']),
      'Piano Roll gridlines should be better defined than outer arrangement gridlines'
    );
    assert.ok(defaultGrid['--daw-hover-glow'].startsWith('rgba('));
    assert.ok(defaultGrid['--daw-subtle-glow'].includes('0 0 10px'));

    // Light mode scaling too
    const lightBright = computeAppleLiquidGlassVars(theme, 0.25, true, 0.5, 'light', 1.8);
    assert.ok(extractAlpha(lightBright['--daw-grid-major-bar']) > 0.7);

    // Piano roll glass is subtly frosted and translucent over the timeline behind
    const pianoAlphaMatch = /rgba\([^,]+,[^,]+,[^,]+,\s*([0-9.]+)\)/.exec(defaultGrid['--glass-piano-roll-bg']);
    assert.ok(pianoAlphaMatch && parseFloat(pianoAlphaMatch[1]) >= 0.25 && parseFloat(pianoAlphaMatch[1]) <= 0.42);
    assert.ok(
      parseInt(defaultGrid['--glass-blur-piano-roll'], 10) >= 8 &&
        parseInt(defaultGrid['--glass-blur-piano-roll'], 10) <= 14
    );

    // At 100% Frost (glassBlend = 0) with default 50% Contrast, DAW surfaces stay crisply translucent
    const frost100 = computeAppleLiquidGlassVars(theme, 0, true, 0.5, 'dark', DEFAULT_GRID_VISIBILITY);
    const surfAlphaMatch = /rgba\([^,]+,[^,]+,[^,]+,\s*([0-9.]+)\)/.exec(frost100['--glass-surface-bg']);
    const ctrlAlphaMatch = /rgba\([^,]+,[^,]+,[^,]+,\s*([0-9.]+)\)/.exec(frost100['--glass-track-controls-bg']);
    assert.ok(surfAlphaMatch && parseFloat(surfAlphaMatch[1]) < 0.33);
    assert.ok(ctrlAlphaMatch && parseFloat(ctrlAlphaMatch[1]) < 0.30);
    assert.ok(
      parseInt(defaultGrid['--glass-blur-track-controls'], 10) >
        parseInt(defaultGrid['--glass-blur-surface'], 10),
      'Track Controls should have stronger frosted blur than general surfaces'
    );
  });

  await t.test('computes global glow effectiveness tokens and cohesive Ableton-style selection colors', () => {
    assert.equal(DEFAULT_GLOBAL_GLOW, false);
    assert.equal(DEFAULT_GLOBAL_GLOW_LEVEL, 0.55);
    assert.equal(clampGlobalGlowLevel(-0.5), 0);
    assert.equal(clampGlobalGlowLevel(2), 1);
    assert.equal(clampGlobalGlowLevel(Number.NaN), DEFAULT_GLOBAL_GLOW_LEVEL);

    const theme = getDawThemeById('mint_mocha');
    const glowOff = computeAppleLiquidGlassVars(theme, 0.25, true, 0.5, 'dark', 0.9, false, 0.75);
    const glowMid = computeAppleLiquidGlassVars(theme, 0.25, true, 0.5, 'dark', 0.9, true, 0.5);
    const glowMax = computeAppleLiquidGlassVars(theme, 0.25, true, 0.5, 'dark', 0.9, true, 1.0);

    assert.equal(glowOff['--daw-global-glow-amount'], '0');
    assert.equal(glowMid['--daw-global-glow-amount'], '0.5');
    assert.equal(glowMax['--daw-global-glow-amount'], '1');
    assert.ok(parseFloat(glowMax['--daw-global-shine-alpha']) > parseFloat(glowMid['--daw-global-shine-alpha']));
    assert.equal(glowOff['--daw-selection'], '#57d99f');
    assert.ok(glowOff['--daw-selection-soft'].includes('0.055'));

    const lightVars = computeAppleLiquidGlassVars(theme, 0.25, true, 0.5, 'light', 0.9, true, 0.8);
    assert.equal(lightVars['--daw-selection'], '#0f7e54');
    assert.equal(lightVars['--daw-global-glow-amount'], '0.8');
  });
});
