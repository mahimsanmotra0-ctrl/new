import { hexToRgb, hexToRgba, mixHexColors } from './trackAppearance';

export type DawThemeId =
  | 'mint_mocha'
  | 'obsidian_noir'
  | 'slate_graphite'
  | 'midnight_cobalt'
  | 'warm_titanium'
  | 'amber_console'
  | 'velvet_rose';

export type DawColorMode = 'dark' | 'light';

export type DawScreenDensity = 'congested' | 'compact' | 'standard' | 'spacious' | 'custom';

export type DawFontFamilyId = 'jakarta' | 'dm_sans' | 'manrope' | 'outfit' | 'ibm_plex';

export interface DawThemePalette {
  bg: string;
  surface: string;
  surfaceAlt: string;
  surfaceElevated: string;
  border: string;
  borderStrong: string;
  accent: string;
  accent2: string;
  accentInk: string;
  text: string;
  textMuted: string;
  textSubtle: string;
  meshGlowA: string;
  meshGlowB: string;
}

export interface DawThemeDefinition extends DawThemePalette {
  id: DawThemeId;
  name: string;
  subtitle: string;
  light: DawThemePalette;
}

export interface DawDisplaySettings {
  densityPreset: DawScreenDensity;
  uiScale: number;
  fontSizePx: number;
  fontFamily: DawFontFamilyId;
  fontBold: boolean;
  fontItalic: boolean;
  gridVisibility: number;
}

export interface DawFontOption {
  id: DawFontFamilyId;
  label: string;
  subtitle: string;
  cssFamily: string;
}

export interface DawDensityPresetOption {
  id: Exclude<DawScreenDensity, 'custom'>;
  label: string;
  scale: number;
  description: string;
}

export const DAW_FONT_FAMILIES: ReadonlyArray<DawFontOption> = [
  {
    id: 'jakarta',
    label: 'Plus Jakarta Sans',
    subtitle: 'Studio Geometric',
    cssFamily: "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif",
  },
  {
    id: 'dm_sans',
    label: 'DM Sans',
    subtitle: 'Swiss Clean',
    cssFamily: "'DM Sans', system-ui, -apple-system, sans-serif",
  },
  {
    id: 'manrope',
    label: 'Manrope',
    subtitle: 'Crisp Technical',
    cssFamily: "'Manrope', system-ui, -apple-system, sans-serif",
  },
  {
    id: 'outfit',
    label: 'Outfit',
    subtitle: 'Modern Minimal',
    cssFamily: "'Outfit', system-ui, -apple-system, sans-serif",
  },
  {
    id: 'ibm_plex',
    label: 'IBM Plex Sans',
    subtitle: 'Console Precision',
    cssFamily: "'IBM Plex Sans', system-ui, -apple-system, sans-serif",
  },
];

export const DAW_DENSITY_PRESETS: ReadonlyArray<DawDensityPresetOption> = [
  { id: 'congested', label: 'Congested', scale: 0.84, description: 'Max workspace density' },
  { id: 'compact', label: 'Compact', scale: 0.92, description: 'Tighter studio chrome' },
  { id: 'standard', label: 'Default', scale: 1.0, description: 'Balanced AbleMini grid' },
  { id: 'spacious', label: 'Spacious', scale: 1.12, description: 'Airy comfortable spacing' },
];

export const DEFAULT_DAW_THEME_ID: DawThemeId = 'mint_mocha';
export const DEFAULT_COLOR_MODE: DawColorMode = 'dark';
/**
 * 1 = Right side (Original Studio Liquid Glass)
 * 0 = Left side (Apple iOS Translucent Liquid Glass)
 * Default leans balanced-translucent while preserving crisp studio readability.
 */
export const DEFAULT_GLASS_BLEND = 0.25;
export const DEFAULT_HIGH_CONTRAST = true;
export const DEFAULT_HIGH_CONTRAST_LEVEL = 0.5;
export const DEFAULT_GRID_VISIBILITY = 0.7;
export const DEFAULT_GLOBAL_GLOW = false;
export const DEFAULT_GLOBAL_GLOW_LEVEL = 0.55;

export const DEFAULT_DISPLAY_SETTINGS: DawDisplaySettings = {
  densityPreset: 'standard',
  uiScale: 1.0,
  fontSizePx: 14,
  fontFamily: 'jakarta',
  fontBold: false,
  fontItalic: false,
  gridVisibility: DEFAULT_GRID_VISIBILITY,
};

export const DAW_THEMES: ReadonlyArray<DawThemeDefinition> = [
  {
    id: 'mint_mocha',
    name: 'Mint Mocha',
    subtitle: 'Signature Espresso & Mint',
    bg: '#111312',
    surface: '#191c1b',
    surfaceAlt: '#161918',
    surfaceElevated: '#202523',
    border: '#252c28',
    borderStrong: '#303b35',
    accent: '#57d99f',
    accent2: '#9be28f',
    accentInk: '#0c1612',
    text: '#e2ebe6',
    textMuted: '#a5b5ad',
    textSubtle: '#7c8e84',
    meshGlowA: '#235943',
    meshGlowB: '#283f52',
    light: {
      bg: '#e5eee9',
      surface: '#eef5f1',
      surfaceAlt: '#dbe7e0',
      surfaceElevated: '#f6faf7',
      border: '#b8cac0',
      borderStrong: '#8ca699',
      accent: '#0f7e54',
      accent2: '#238251',
      accentInk: '#f5fbf8',
      text: '#13201a',
      textMuted: '#384c43',
      textSubtle: '#586d63',
      meshGlowA: '#a4e6c7',
      meshGlowB: '#bee4f5',
    },
  },
  {
    id: 'obsidian_noir',
    name: 'Obsidian Mono',
    subtitle: 'Minimalistic Pitch Carbon',
    bg: '#08090a',
    surface: '#101114',
    surfaceAlt: '#0c0d10',
    surfaceElevated: '#181a1f',
    border: '#23252b',
    borderStrong: '#343841',
    accent: '#e4e4e7',
    accent2: '#a1a1aa',
    accentInk: '#09090b',
    text: '#f4f4f5',
    textMuted: '#a1a1aa',
    textSubtle: '#71717a',
    meshGlowA: '#2a2d36',
    meshGlowB: '#1c1e24',
    light: {
      bg: '#e8eaee',
      surface: '#f1f3f6',
      surfaceAlt: '#dfe2e8',
      surfaceElevated: '#f7f8fa',
      border: '#c2c7d0',
      borderStrong: '#989fa9',
      accent: '#1e242b',
      accent2: '#464e5a',
      accentInk: '#f7f8fa',
      text: '#14171c',
      textMuted: '#3e444f',
      textSubtle: '#5f6673',
      meshGlowA: '#c9d7ea',
      meshGlowB: '#e8e0cf',
    },
  },
  {
    id: 'slate_graphite',
    name: 'Studio Graphite',
    subtitle: 'Minimalistic Neutral Grey',
    bg: '#1b1d21',
    surface: '#23262b',
    surfaceAlt: '#1f2227',
    surfaceElevated: '#2d3138',
    border: '#383d46',
    borderStrong: '#4a515d',
    accent: '#cbd5e1',
    accent2: '#94a3b8',
    accentInk: '#111418',
    text: '#eef1f5',
    textMuted: '#b0b8c4',
    textSubtle: '#828b98',
    meshGlowA: '#3a4250',
    meshGlowB: '#2b323d',
    light: {
      bg: '#e4e9f0',
      surface: '#eef2f6',
      surfaceAlt: '#dae1eb',
      surfaceElevated: '#f5f7fa',
      border: '#bcc6d4',
      borderStrong: '#91a0b5',
      accent: '#27405c',
      accent2: '#425d7d',
      accentInk: '#f4f7fb',
      text: '#141c26',
      textMuted: '#3c4a5c',
      textSubtle: '#5c6c80',
      meshGlowA: '#bfd4ee',
      meshGlowB: '#d9e1f0',
    },
  },
  {
    id: 'midnight_cobalt',
    name: 'Midnight Cobalt',
    subtitle: 'Deep Studio Sapphire',
    bg: '#0b101b',
    surface: '#121927',
    surfaceAlt: '#0e1420',
    surfaceElevated: '#192336',
    border: '#24314a',
    borderStrong: '#324566',
    accent: '#60a5fa',
    accent2: '#38bdf8',
    accentInk: '#09111f',
    text: '#e6eef9',
    textMuted: '#9fb3cf',
    textSubtle: '#6f85a6',
    meshGlowA: '#1c3b6b',
    meshGlowB: '#16455c',
    light: {
      bg: '#e2ebf5',
      surface: '#ecf2fa',
      surfaceAlt: '#d6e3f2',
      surfaceElevated: '#f5f8fd',
      border: '#b6c7de',
      borderStrong: '#8aa2c4',
      accent: '#1a56b0',
      accent2: '#0e78a4',
      accentInk: '#f3f8fe',
      text: '#111b2a',
      textMuted: '#374863',
      textSubtle: '#556988',
      meshGlowA: '#a3cdfa',
      meshGlowB: '#b4e4ef',
    },
  },
  {
    id: 'warm_titanium',
    name: 'Warm Titanium',
    subtitle: 'Brushed Dark Taupe',
    bg: '#141312',
    surface: '#1d1b19',
    surfaceAlt: '#191715',
    surfaceElevated: '#272421',
    border: '#34302c',
    borderStrong: '#47413b',
    accent: '#d6c3a5',
    accent2: '#bfa582',
    accentInk: '#171410',
    text: '#efeae2',
    textMuted: '#b8afa4',
    textSubtle: '#8c8378',
    meshGlowA: '#4a3d2e',
    meshGlowB: '#2f2d2a',
    light: {
      bg: '#ede8df',
      surface: '#f4f0e9',
      surfaceAlt: '#e3dcd0',
      surfaceElevated: '#faf7f2',
      border: '#cbc2b4',
      borderStrong: '#a69a88',
      accent: '#745633',
      accent2: '#8d6c45',
      accentInk: '#fcf9f4',
      text: '#1d1813',
      textMuted: '#4c4339',
      textSubtle: '#6c6256',
      meshGlowA: '#eed9b7',
      meshGlowB: '#d8e6dd',
    },
  },
  {
    id: 'amber_console',
    name: 'Amber Console',
    subtitle: 'Analog Hardware Desk',
    bg: '#12100d',
    surface: '#1b1712',
    surfaceAlt: '#16130f',
    surfaceElevated: '#252019',
    border: '#352e23',
    borderStrong: '#483e2f',
    accent: '#eab34a',
    accent2: '#d48c46',
    accentInk: '#171108',
    text: '#f2ece0',
    textMuted: '#b8ad99',
    textSubtle: '#8b806d',
    meshGlowA: '#543b18',
    meshGlowB: '#3b2b1a',
    light: {
      bg: '#efe8db',
      surface: '#f6f1e7',
      surfaceAlt: '#e6dcc9',
      surfaceElevated: '#fbf8f1',
      border: '#cfc3ad',
      borderStrong: '#aa9b7f',
      accent: '#9f5d0f',
      accent2: '#864915',
      accentInk: '#fcf9f3',
      text: '#1e170e',
      textMuted: '#4f4332',
      textSubtle: '#6f604a',
      meshGlowA: '#f5d292',
      meshGlowB: '#f2e3b8',
    },
  },
  {
    id: 'velvet_rose',
    name: 'Velvet Noir',
    subtitle: 'Muted Plum & Dusk',
    bg: '#130f13',
    surface: '#1c151c',
    surfaceAlt: '#171217',
    surfaceElevated: '#261d26',
    border: '#362936',
    borderStrong: '#4a374a',
    accent: '#e091a3',
    accent2: '#b68dc7',
    accentInk: '#1a0f14',
    text: '#f0e9ef',
    textMuted: '#b8a5b5',
    textSubtle: '#897787',
    meshGlowA: '#4d2740',
    meshGlowB: '#33244a',
    light: {
      bg: '#eee6ed',
      surface: '#f5eff4',
      surfaceAlt: '#e4d9e3',
      surfaceElevated: '#faf6f9',
      border: '#cbbcc9',
      borderStrong: '#a38fa1',
      accent: '#923757',
      accent2: '#6e4588',
      accentInk: '#fcf6f9',
      text: '#1e141c',
      textMuted: '#4c3c49',
      textSubtle: '#6c5968',
      meshGlowA: '#efc2d4',
      meshGlowB: '#d9c8ef',
    },
  },
];

export function getDawThemeById(id?: string | null): DawThemeDefinition {
  return DAW_THEMES.find((t) => t.id === id) || DAW_THEMES[0];
}

export function getDawFontOptionById(id?: string | null): DawFontOption {
  return DAW_FONT_FAMILIES.find((f) => f.id === id) || DAW_FONT_FAMILIES[0];
}

export function clampGlassBlend(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_GLASS_BLEND;
  return Math.max(0, Math.min(1, value));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function clampHighContrastLevel(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_HIGH_CONTRAST_LEVEL;
  return Math.max(0.1, Math.min(1, value));
}

export function clampUiScale(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_DISPLAY_SETTINGS.uiScale;
  return Number(Math.max(0.8, Math.min(1.24, value)).toFixed(3));
}

export function clampFontSizePx(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_DISPLAY_SETTINGS.fontSizePx;
  return Math.round(Math.max(12, Math.min(18, value)));
}

export function clampGridVisibility(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_GRID_VISIBILITY;
  return Number(Math.max(0.15, Math.min(2.0, value)).toFixed(2));
}

export function clampGlobalGlowLevel(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_GLOBAL_GLOW_LEVEL;
  return Number(Math.max(0, Math.min(1, value)).toFixed(2));
}

export function getDensityPresetScale(preset: DawScreenDensity, customScale?: number): number {
  if (preset === 'custom') return clampUiScale(customScale ?? DEFAULT_DISPLAY_SETTINGS.uiScale);
  const found = DAW_DENSITY_PRESETS.find((p) => p.id === preset);
  return found ? found.scale : 1.0;
}

/**
 * Computes CSS custom properties for the active whole-DAW theme (Dark or Light),
 * Apple iOS Liquid Glass blend, Contrast mode, Gridlines visibility, and Global Glow & Shine.
 * - glassBlend = 0 (Left): Apple iOS Translucent Liquid Glass (high frost, multi-layer specular refraction)
 * - glassBlend = 1 (Right): Rich Studio Liquid Glass
 * - highContrast = true:
 *   - In Dark Mode: deepens surfaces cleanly while keeping borders dark/subtle (zero harsh white outlines)
 *   - In Light Mode: deepens ink, borders, and surface stepping cleanly (zero glaring washed-out white)
 */
export function computeAppleLiquidGlassVars(
  theme: DawThemeDefinition,
  glassBlend: number,
  highContrast: boolean = false,
  highContrastLevel: number = 1,
  colorMode: DawColorMode = 'dark',
  gridVisibility: number = DEFAULT_GRID_VISIBILITY,
  globalGlowEnabled: boolean = DEFAULT_GLOBAL_GLOW,
  globalGlowLevel: number = DEFAULT_GLOBAL_GLOW_LEVEL
): Record<string, string> {
  const blend = clampGlassBlend(glassBlend);
  const appleAmount = 1 - blend;
  const hcAmount = highContrast ? clampHighContrastLevel(highContrastLevel) : 0;
  const gridVis = clampGridVisibility(gridVisibility);
  const glowAmount = globalGlowEnabled ? clampGlobalGlowLevel(globalGlowLevel) : 0;
  const isLight = colorMode === 'light';
  const palette: DawThemePalette = isLight ? theme.light : theme;

  let resolvedBg: string;
  let resolvedSurface: string;
  let resolvedSurfaceAlt: string;
  let resolvedSurfaceElevated: string;
  let resolvedBorder: string;
  let resolvedBorderStrong: string;
  let resolvedText: string;
  let resolvedTextMuted: string;
  let resolvedTextSubtle: string;

  if (isLight) {
    // Sunlit Frosted Crystal Contrast in Light Mode: bright airy daylight + crisp deep ink & sculpted edges
    const hcLightBg = mixHexColors('#dae4de', palette.bg, 0.72);
    const hcLightSurfaceAlt = mixHexColors('#cfdcd4', palette.surfaceAlt, 0.66);
    const hcLightSurface = mixHexColors('#f2f7f4', palette.surface, 0.65);
    const hcLightSurfaceElev = mixHexColors('#f8fbf9', palette.surfaceElevated, 0.65);
    const hcLightBorder = mixHexColors('#73887d', palette.border, 0.50);
    const hcLightBorderStrong = mixHexColors('#4d6257', palette.borderStrong, 0.45);
    const hcLightText = '#0f1a15';
    const hcLightTextMuted = '#2b3e35';
    const hcLightTextSubtle = '#4b5f55';

    resolvedBg = hcAmount > 0 ? mixHexColors(palette.bg, hcLightBg, hcAmount) : palette.bg;
    resolvedSurface = hcAmount > 0 ? mixHexColors(palette.surface, hcLightSurface, hcAmount) : palette.surface;
    resolvedSurfaceAlt = hcAmount > 0 ? mixHexColors(palette.surfaceAlt, hcLightSurfaceAlt, hcAmount) : palette.surfaceAlt;
    resolvedSurfaceElevated =
      hcAmount > 0 ? mixHexColors(palette.surfaceElevated, hcLightSurfaceElev, hcAmount) : palette.surfaceElevated;
    resolvedBorder = hcAmount > 0 ? mixHexColors(palette.border, hcLightBorder, hcAmount) : palette.border;
    resolvedBorderStrong =
      hcAmount > 0 ? mixHexColors(palette.borderStrong, hcLightBorderStrong, hcAmount) : palette.borderStrong;
    resolvedText = hcAmount > 0 ? mixHexColors(palette.text, hcLightText, hcAmount) : palette.text;
    resolvedTextMuted = hcAmount > 0 ? mixHexColors(palette.textMuted, hcLightTextMuted, hcAmount) : palette.textMuted;
    resolvedTextSubtle = hcAmount > 0 ? mixHexColors(palette.textSubtle, hcLightTextSubtle, hcAmount) : palette.textSubtle;
  } else {
    // Aesthetic darkening Contrast in Dark Mode: deepens backgrounds & recessed wells while keeping borders dark/subtle
    const hcBg = mixHexColors('#020303', palette.bg, 0.16);
    const hcSurfaceAlt = mixHexColors('#050707', palette.surfaceAlt, 0.22);
    const hcSurface = mixHexColors('#090b0b', palette.surface, 0.28);
    const hcSurfaceElevated = mixHexColors('#111514', palette.surfaceElevated, 0.42);
    const hcBorder = mixHexColors('#050706', palette.border, 0.55);
    const hcBorderStrong = mixHexColors('#0a0d0c', palette.borderStrong, 0.65);
    const hcTextMuted = '#dce6e0';
    const hcTextSubtle = '#a8b8af';

    resolvedBg = hcAmount > 0 ? mixHexColors(palette.bg, hcBg, hcAmount) : palette.bg;
    resolvedSurface = hcAmount > 0 ? mixHexColors(palette.surface, hcSurface, hcAmount) : palette.surface;
    resolvedSurfaceAlt = hcAmount > 0 ? mixHexColors(palette.surfaceAlt, hcSurfaceAlt, hcAmount) : palette.surfaceAlt;
    resolvedSurfaceElevated =
      hcAmount > 0 ? mixHexColors(palette.surfaceElevated, hcSurfaceElevated, hcAmount) : palette.surfaceElevated;
    resolvedBorder = hcAmount > 0 ? mixHexColors(palette.border, hcBorder, hcAmount) : palette.border;
    resolvedBorderStrong =
      hcAmount > 0 ? mixHexColors(palette.borderStrong, hcBorderStrong, hcAmount) : palette.borderStrong;
    resolvedText = hcAmount > 0 ? mixHexColors(palette.text, '#f4f8f6', hcAmount) : palette.text;
    resolvedTextMuted = hcAmount > 0 ? mixHexColors(palette.textMuted, hcTextMuted, hcAmount) : palette.textMuted;
    resolvedTextSubtle = hcAmount > 0 ? mixHexColors(palette.textSubtle, hcTextSubtle, hcAmount) : palette.textSubtle;
  }

  const bgRgb = hexToRgb(resolvedBg);
  const borderRgb = hexToRgb(resolvedBorderStrong);

  // Sunlit pearl frosted glass in Light mode; deep smoked obsidian glass in Dark mode
  const glassBaseRgb = isLight ? hexToRgb(mixHexColors('#fcfdfb', palette.surface, 0.22)) : { r: 22, g: 24, b: 27 };
  const glassDeepRgb = isLight ? hexToRgb(mixHexColors('#eef5f1', palette.bg, 0.28)) : { r: 15, g: 17, b: 20 };
  const glassCardRgb = isLight ? hexToRgb(mixHexColors('#ffffff', palette.surfaceElevated, 0.16)) : { r: 30, g: 32, b: 36 };

  const hcOpacityLift = lerp(0.025, 0.08, blend) * hcAmount;
  const dockTopAlpha = Number(Math.min(0.94, lerp(isLight ? 0.58 : 0.30, isLight ? 0.90 : 0.88, blend) + hcOpacityLift).toFixed(3));
  const dockBotAlpha = Number(Math.min(0.96, lerp(isLight ? 0.68 : 0.37, isLight ? 0.94 : 0.93, blend) + hcOpacityLift).toFixed(3));
  const surfaceTopAlpha = Number(Math.min(0.95, lerp(isLight ? 0.56 : 0.28, isLight ? 0.88 : 0.86, blend) + hcOpacityLift).toFixed(3));
  const surfaceBotAlpha = Number(Math.min(0.97, lerp(isLight ? 0.68 : 0.39, isLight ? 0.93 : 0.92, blend) + hcOpacityLift).toFixed(3));
  const trackCtrlTopAlpha = Number(Math.min(0.76, lerp(isLight ? 0.34 : 0.03, isLight ? 0.64 : 0.08, blend) + hcOpacityLift * 0.08).toFixed(3));
  const trackCtrlBotAlpha = Number(Math.min(0.82, lerp(isLight ? 0.48 : 0.11, isLight ? 0.80 : 0.20, blend) + hcOpacityLift * 0.12).toFixed(3));
  const trackCtrlTopRgb = isLight ? glassCardRgb : { r: 30, g: 34, b: 38 };
  const trackCtrlBotRgb = isLight ? glassBaseRgb : { r: 18, g: 22, b: 26 };
  const cardTopAlpha = Number(Math.min(0.93, lerp(isLight ? 0.56 : 0.18, isLight ? 0.86 : 0.64, blend) + hcOpacityLift).toFixed(3));
  const cardBotAlpha = Number(Math.min(0.96, lerp(isLight ? 0.66 : 0.27, isLight ? 0.92 : 0.76, blend) + hcOpacityLift).toFixed(3));
  const itemTopAlpha = Number(Math.min(0.92, lerp(isLight ? 0.52 : 0.16, isLight ? 0.84 : 0.58, blend) + hcOpacityLift).toFixed(3));
  const itemBotAlpha = Number(Math.min(0.95, lerp(isLight ? 0.62 : 0.24, isLight ? 0.90 : 0.72, blend) + hcOpacityLift).toFixed(3));
  const itemHoverTopAlpha = Number(Math.min(0.96, lerp(isLight ? 0.72 : 0.28, isLight ? 0.92 : 0.74, blend) + hcOpacityLift).toFixed(3));
  const itemHoverBotAlpha = Number(Math.min(0.98, lerp(isLight ? 0.82 : 0.38, isLight ? 0.96 : 0.84, blend) + hcOpacityLift).toFixed(3));
  const popoverTopAlpha = Number(Math.min(0.96, lerp(isLight ? 0.72 : 0.40, isLight ? 0.94 : 0.88, blend) + hcOpacityLift).toFixed(3));
  const popoverBotAlpha = Number(Math.min(0.98, lerp(isLight ? 0.82 : 0.52, isLight ? 0.97 : 0.94, blend) + hcOpacityLift).toFixed(3));

  const blurSurfacePx = Math.round(lerp(24, 12, blend));
  const blurTrackControlsPx = Math.round(lerp(56, 34, blend));
  const blurCardPx = Math.round(lerp(20, 10, blend));
  const blurPopoverPx = Math.round(lerp(28, 18, blend));
  const saturatePct = Math.round(lerp(isLight ? 195 : 185, isLight ? 135 : 125, blend));

  const pianoRollTopAlpha = Number(
    Math.min(0.62, lerp(isLight ? 0.36 : 0.24, isLight ? 0.54 : 0.44, blend) + hcOpacityLift * 0.22).toFixed(3)
  );
  const pianoRollBotAlpha = Number(
    Math.min(0.70, lerp(isLight ? 0.46 : 0.32, isLight ? 0.62 : 0.52, blend) + hcOpacityLift * 0.22).toFixed(3)
  );
  const blurPianoRollPx = Math.round(lerp(12, 8, blend));
  const pianoRollSaturatePct = Math.round(lerp(isLight ? 128 : 122, 110, blend));

  const hcEdgeDamp = isLight ? 1 : 1 - 0.42 * hcAmount;
  const specularAlpha = Number(
    (isLight ? lerp(0.90, 0.66, blend) : lerp(0.20, 0.08, blend) * hcEdgeDamp).toFixed(3)
  );
  const specularHoverAlpha = Number(
    (isLight ? lerp(0.96, 0.76, blend) : lerp(0.28, 0.13, blend) * hcEdgeDamp).toFixed(3)
  );
  const borderAlpha = Number(
    (isLight
      ? Math.min(0.42, lerp(0.18, 0.24, blend) + 0.12 * hcAmount)
      : lerp(0.14, 0.08, blend) * (1 - 0.48 * hcAmount)).toFixed(3)
  );
  const refractionAlpha = Number((lerp(0.085, 0.02, blend) * (isLight ? 3.4 : 1 - 0.25 * hcAmount)).toFixed(3));
  const meshOpacity = Number((lerp(isLight ? 0.66 : 0.58, isLight ? 0.38 : 0.20, blend) * (1 - 0.18 * hcAmount)).toFixed(3));

  const scaleAlpha = (base: number) => Number(Math.max(0.01, Math.min(0.95, base * gridVis)).toFixed(3));
  const gridBeatColor = mixHexColors(palette.bg, palette.accent, isLight ? 0.14 : 0.14);
  const gridBarColor = mixHexColors(palette.bg, palette.accent, isLight ? 0.28 : 0.28);
  const gridLineBaseHex = isLight
    ? mixHexColors(palette.text, palette.textSubtle, 0.35)
    : mixHexColors(palette.textMuted, palette.text, 0.42);
  const majorBarLineHex = mixHexColors(gridLineBaseHex, palette.accent, isLight ? 0.32 : 0.28);
  const laneDividerHex = isLight
    ? mixHexColors(resolvedBorderStrong, palette.textSubtle, 0.22)
    : mixHexColors(palette.border, palette.textSubtle, 0.28);

  return {
    '--daw-bg': resolvedBg,
    '--daw-bg-rgb': `${bgRgb.r}, ${bgRgb.g}, ${bgRgb.b}`,
    '--daw-surface': resolvedSurface,
    '--daw-surface-alt': resolvedSurfaceAlt,
    '--daw-surface-elevated': resolvedSurfaceElevated,
    '--daw-border': resolvedBorder,
    '--daw-border-strong': resolvedBorderStrong,
    '--daw-lane-divider': hexToRgba(laneDividerHex, isLight ? 0.48 : 0.56),
    '--daw-accent': palette.accent,
    '--daw-accent-2': palette.accent2,
    '--daw-accent-ink': palette.accentInk,
    '--daw-accent-soft': hexToRgba(palette.accent, isLight ? 0.14 + 0.04 * hcAmount : 0.14 + 0.06 * hcAmount),
    '--daw-accent-ring': hexToRgba(palette.accent, isLight ? 0.42 : 0.35),
    '--daw-text': resolvedText,
    '--daw-text-muted': resolvedTextMuted,
    '--daw-text-subtle': resolvedTextSubtle,
    '--daw-grid-beat': hexToRgba(gridBeatColor, isLight ? 0.26 : 0.24),
    '--daw-grid-bar': hexToRgba(gridBarColor, isLight ? 0.48 : 0.46),
    '--daw-grid-major-bar': hexToRgba(majorBarLineHex, scaleAlpha(isLight ? 0.48 : 0.52)),
    '--daw-grid-bar-line': hexToRgba(gridLineBaseHex, scaleAlpha(isLight ? 0.34 : 0.40)),
    '--daw-grid-beat-line': hexToRgba(gridLineBaseHex, scaleAlpha(isLight ? 0.19 : 0.22)),
    '--daw-grid-sub-line': hexToRgba(gridLineBaseHex, scaleAlpha(isLight ? 0.10 : 0.12)),
    '--daw-clip-grid-major': hexToRgba(majorBarLineHex, scaleAlpha(isLight ? 0.38 : 0.42)),
    '--daw-clip-grid-bar': hexToRgba(gridLineBaseHex, scaleAlpha(isLight ? 0.28 : 0.32)),
    '--daw-clip-grid-beat': hexToRgba(gridLineBaseHex, scaleAlpha(isLight ? 0.17 : 0.20)),
    '--daw-clip-grid-sub': hexToRgba(gridLineBaseHex, scaleAlpha(isLight ? 0.095 : 0.11)),
    '--daw-piano-grid-bar': hexToRgba(majorBarLineHex, scaleAlpha(isLight ? 0.38 : 0.44)),
    '--daw-piano-grid-beat': hexToRgba(gridLineBaseHex, scaleAlpha(isLight ? 0.22 : 0.26)),
    '--daw-piano-grid-sub': hexToRgba(gridLineBaseHex, scaleAlpha(isLight ? 0.11 : 0.14)),
    '--daw-piano-row-black': isLight ? 'rgba(18, 34, 26, 0.065)' : 'rgba(0, 0, 0, 0.20)',
    '--daw-piano-row-c': isLight ? 'rgba(255, 255, 255, 0.46)' : 'rgba(255, 255, 255, 0.062)',
    '--daw-piano-row-white': isLight ? 'rgba(255, 255, 255, 0.18)' : 'rgba(255, 255, 255, 0.018)',
    '--daw-drum-grid-bar': hexToRgba(majorBarLineHex, scaleAlpha(isLight ? 0.38 : 0.44)),
    '--daw-drum-grid-beat': hexToRgba(gridLineBaseHex, scaleAlpha(isLight ? 0.22 : 0.26)),
    '--daw-drum-grid-sub': hexToRgba(gridLineBaseHex, scaleAlpha(isLight ? 0.11 : 0.14)),
    '--daw-drum-grid-alt': hexToRgba(gridLineBaseHex, isLight ? 0.032 : 0.034),
    '--daw-mesh-a': hexToRgba(palette.meshGlowA, meshOpacity),
    '--daw-mesh-b': hexToRgba(palette.meshGlowB, meshOpacity * 0.90),
    '--daw-apple-amount': String(Number(appleAmount.toFixed(3))),
    '--daw-hc-amount': String(Number(hcAmount.toFixed(3))),

    // Semantic control tokens for Light & Dark dual-theme fidelity
    '--daw-control-bg': isLight
      ? `rgba(${glassCardRgb.r}, ${glassCardRgb.g}, ${glassCardRgb.b}, ${lerp(0.72, 0.90, blend).toFixed(3)})`
      : `rgba(255, 255, 255, ${lerp(0.06, 0.04, blend).toFixed(3)})`,
    '--daw-control-hover-bg': isLight
      ? `rgba(${glassCardRgb.r}, ${glassCardRgb.g}, ${glassCardRgb.b}, ${lerp(0.92, 0.98, blend).toFixed(3)})`
      : `rgba(255, 255, 255, ${lerp(0.115, 0.085, blend).toFixed(3)})`,
    '--daw-control-border': isLight
      ? `rgba(${borderRgb.r}, ${borderRgb.g}, ${borderRgb.b}, ${(0.22 + 0.16 * hcAmount).toFixed(3)})`
      : `rgba(255, 255, 255, ${(0.095 * hcEdgeDamp).toFixed(3)})`,
    '--daw-well-bg': isLight
      ? `rgba(${glassDeepRgb.r}, ${glassDeepRgb.g}, ${glassDeepRgb.b}, 0.58)`
      : 'rgba(0, 0, 0, 0.24)',
    '--daw-hover-glow': hexToRgba(palette.accent, isLight ? 0.22 : 0.28),
    '--daw-subtle-glow': `0 0 10px ${hexToRgba(palette.accent, isLight ? 0.18 : 0.24)}`,
    '--daw-text-glow': `0 0 8px ${hexToRgba(palette.accent, isLight ? 0.12 : 0.20)}`,

    // Cohesive Studio Mint Green selection tokens with ultra-light transparent fill across the DAW
    '--daw-selection': isLight ? '#0f7e54' : '#57d99f',
    '--daw-selection-2': isLight ? '#238251' : '#9be28f',
    '--daw-selection-ink': isLight ? '#f5fbf8' : '#07140e',
    '--daw-selection-soft': isLight ? 'rgba(15, 126, 84, 0.065)' : 'rgba(87, 217, 159, 0.055)',
    '--daw-selection-glow': isLight ? 'rgba(15, 126, 84, 0.22)' : 'rgba(87, 217, 159, 0.28)',

    // Optional Global Glow & Shine effectiveness tokens (0..1)
    '--daw-global-glow-amount': String(glowAmount),
    '--daw-global-glow-color': hexToRgba(
      palette.accent,
      isLight ? Number((0.20 * glowAmount).toFixed(3)) : Number((0.26 * glowAmount).toFixed(3))
    ),
    '--daw-global-glow-color-2': hexToRgba(
      palette.accent2,
      isLight ? Number((0.15 * glowAmount).toFixed(3)) : Number((0.19 * glowAmount).toFixed(3))
    ),
    '--daw-global-shine-alpha': String(Number((glowAmount * (isLight ? 0.36 : 0.15)).toFixed(3))),
    '--daw-global-glow-shadow':
      glowAmount > 0
        ? `0 0 ${Math.round(7 + glowAmount * 15)}px ${hexToRgba(
            palette.accent,
            isLight
              ? Number((0.08 + 0.14 * glowAmount).toFixed(3))
              : Number((0.10 + 0.20 * glowAmount).toFixed(3))
          )}`
        : 'none',
    '--daw-global-inset-shine':
      glowAmount > 0
        ? `inset 0 1px 0 rgba(255, 255, 255, ${(glowAmount * (isLight ? 0.45 : 0.18)).toFixed(3)})`
        : 'none',

    '--glass-dock-bg': `linear-gradient(180deg, rgba(${glassBaseRgb.r}, ${glassBaseRgb.g}, ${glassBaseRgb.b}, ${dockTopAlpha}) 0%, rgba(${glassDeepRgb.r}, ${glassDeepRgb.g}, ${glassDeepRgb.b}, ${dockBotAlpha}) 100%)`,
    '--glass-piano-roll-bg': `linear-gradient(180deg, rgba(${glassBaseRgb.r}, ${glassBaseRgb.g}, ${glassBaseRgb.b}, ${pianoRollTopAlpha}) 0%, rgba(${glassDeepRgb.r}, ${glassDeepRgb.g}, ${glassDeepRgb.b}, ${pianoRollBotAlpha}) 100%)`,
    '--glass-surface-bg': `linear-gradient(180deg, rgba(${glassBaseRgb.r}, ${glassBaseRgb.g}, ${glassBaseRgb.b}, ${surfaceTopAlpha}) 0%, rgba(${glassDeepRgb.r}, ${glassDeepRgb.g}, ${glassDeepRgb.b}, ${surfaceBotAlpha}) 100%)`,
    '--glass-track-controls-bg': `linear-gradient(90deg, rgba(${trackCtrlTopRgb.r}, ${trackCtrlTopRgb.g}, ${trackCtrlTopRgb.b}, ${trackCtrlTopAlpha}) 0%, rgba(${trackCtrlBotRgb.r}, ${trackCtrlBotRgb.g}, ${trackCtrlBotRgb.b}, ${trackCtrlBotAlpha}) 100%)`,
    '--glass-card-bg': `linear-gradient(160deg, rgba(${glassCardRgb.r}, ${glassCardRgb.g}, ${glassCardRgb.b}, ${cardTopAlpha}) 0%, rgba(${glassBaseRgb.r}, ${glassBaseRgb.g}, ${glassBaseRgb.b}, ${cardBotAlpha}) 100%)`,
    '--glass-item-bg': `linear-gradient(180deg, rgba(${glassCardRgb.r}, ${glassCardRgb.g}, ${glassCardRgb.b}, ${itemTopAlpha}) 0%, rgba(${glassBaseRgb.r}, ${glassBaseRgb.g}, ${glassBaseRgb.b}, ${itemBotAlpha}) 100%)`,
    '--glass-item-hover-bg': `linear-gradient(180deg, rgba(${glassCardRgb.r}, ${glassCardRgb.g}, ${glassCardRgb.b}, ${itemHoverTopAlpha}) 0%, rgba(${glassBaseRgb.r}, ${glassBaseRgb.g}, ${glassBaseRgb.b}, ${itemHoverBotAlpha}) 100%)`,
    '--glass-popover-bg': `linear-gradient(155deg, rgba(${glassCardRgb.r}, ${glassCardRgb.g}, ${glassCardRgb.b}, ${popoverTopAlpha}) 0%, rgba(${glassDeepRgb.r}, ${glassDeepRgb.g}, ${glassDeepRgb.b}, ${popoverBotAlpha}) 100%)`,
    '--glass-topbar-bg': `linear-gradient(180deg, rgba(${glassBaseRgb.r}, ${glassBaseRgb.g}, ${glassBaseRgb.b}, ${Number(Math.min(0.98, lerp(isLight ? 0.58 : 0.31, isLight ? 0.90 : 0.92, blend) + hcOpacityLift).toFixed(3))}) 0%, rgba(${glassDeepRgb.r}, ${glassDeepRgb.g}, ${glassDeepRgb.b}, ${Number(Math.min(0.99, lerp(isLight ? 0.70 : 0.40, isLight ? 0.94 : 0.95, blend) + hcOpacityLift).toFixed(3))}) 100%)`,

    '--glass-blur-surface': `${blurSurfacePx}px`,
    '--glass-blur-track-controls': `${blurTrackControlsPx}px`,
    '--glass-blur-piano-roll': `${blurPianoRollPx}px`,
    '--glass-blur-card': `${blurCardPx}px`,
    '--glass-blur-popover': `${blurPopoverPx}px`,
    '--glass-saturate': `${saturatePct}%`,
    '--glass-piano-roll-saturate': `${pianoRollSaturatePct}%`,
    '--glass-specular': `rgba(255, 255, 255, ${specularAlpha})`,
    '--glass-specular-hover': isLight
      ? `rgba(${borderRgb.r}, ${borderRgb.g}, ${borderRgb.b}, ${(0.34 + 0.14 * hcAmount).toFixed(3)})`
      : `rgba(255, 255, 255, ${specularHoverAlpha})`,
    '--glass-border': isLight
      ? `rgba(${borderRgb.r}, ${borderRgb.g}, ${borderRgb.b}, ${borderAlpha})`
      : `rgba(255, 255, 255, ${borderAlpha})`,
    '--glass-inner-rim': isLight
      ? `rgba(255, 255, 255, ${lerp(0.86, 0.62, blend).toFixed(3)})`
      : `rgba(255, 255, 255, ${(lerp(0.11, 0.035, blend) * hcEdgeDamp).toFixed(3)})`,
    '--glass-refraction': isLight
      ? `linear-gradient(135deg, rgba(255, 255, 255, ${refractionAlpha}) 0%, rgba(255, 255, 255, 0.06) 44%, rgba(255, 250, 224, ${(refractionAlpha * 0.65).toFixed(3)}) 100%)`
      : `linear-gradient(135deg, rgba(255, 255, 255, ${refractionAlpha}) 0%, rgba(255, 255, 255, 0) 45%, rgba(255, 255, 255, ${(refractionAlpha * 0.45).toFixed(3)}) 100%)`,
  };
}

export function computeDisplayCssVars(display: DawDisplaySettings): Record<string, string> {
  const scale = getDensityPresetScale(display.densityPreset, display.uiScale);
  const fontSizePx = clampFontSizePx(display.fontSizePx);
  const fontOption = getDawFontOptionById(display.fontFamily);
  const sidebarW = Math.round(288 * scale);
  const trackCtrlW = Math.round(256 * scale);
  const textZoom = Number((fontSizePx / 14).toFixed(3));

  return {
    '--daw-ui-scale': String(scale),
    '--daw-font-size-px': `${fontSizePx}px`,
    '--daw-text-zoom': String(textZoom),
    '--daw-font-family': fontOption.cssFamily,
    '--daw-font-weight-base': display.fontBold ? '600' : '400',
    '--daw-font-style': display.fontItalic ? 'italic' : 'normal',
    '--daw-sidebar-w': `${sidebarW}px`,
    '--daw-track-ctrl-w': `${trackCtrlW}px`,
  };
}

export function applyDawAppearanceToRoot(
  themeId: DawThemeId,
  glassBlend: number,
  highContrast: boolean = DEFAULT_HIGH_CONTRAST,
  highContrastLevel: number = DEFAULT_HIGH_CONTRAST_LEVEL,
  colorMode: DawColorMode = DEFAULT_COLOR_MODE,
  display: DawDisplaySettings = DEFAULT_DISPLAY_SETTINGS,
  globalGlowEnabled: boolean = DEFAULT_GLOBAL_GLOW,
  globalGlowLevel: number = DEFAULT_GLOBAL_GLOW_LEVEL
): void {
  if (typeof document === 'undefined') return;
  const theme = getDawThemeById(themeId);
  const resolvedLevel = clampHighContrastLevel(highContrastLevel);
  const resolvedMode: DawColorMode = colorMode === 'light' ? 'light' : 'dark';
  const resolvedGridVis = clampGridVisibility(display.gridVisibility);
  const resolvedGlowEnabled = Boolean(globalGlowEnabled);
  const resolvedGlowLevel = clampGlobalGlowLevel(globalGlowLevel);
  const vars = computeAppleLiquidGlassVars(
    theme,
    glassBlend,
    highContrast,
    resolvedLevel,
    resolvedMode,
    resolvedGridVis,
    resolvedGlowEnabled,
    resolvedGlowLevel
  );
  const displayVars = computeDisplayCssVars(display);
  const root = document.documentElement;

  if (resolvedMode === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }

  root.setAttribute('data-color-mode', resolvedMode);
  root.setAttribute('data-daw-theme', theme.id);
  root.setAttribute('data-glass-mode', clampGlassBlend(glassBlend) < 0.5 ? 'translucent' : 'studio');
  root.setAttribute('data-high-contrast', highContrast ? 'true' : 'false');
  root.setAttribute('data-high-contrast-level', highContrast ? String(Math.round(resolvedLevel * 100)) : '0');
  root.setAttribute('data-global-glow', resolvedGlowEnabled && resolvedGlowLevel > 0 ? 'true' : 'false');
  root.setAttribute(
    'data-global-glow-level',
    resolvedGlowEnabled ? String(Math.round(resolvedGlowLevel * 100)) : '0'
  );
  root.setAttribute('data-ui-density', display.densityPreset);
  root.setAttribute('data-font-family', display.fontFamily);
  root.setAttribute('data-font-bold', display.fontBold ? 'true' : 'false');
  root.setAttribute('data-font-italic', display.fontItalic ? 'true' : 'false');

  for (const [key, value] of Object.entries({ ...vars, ...displayVars })) {
    root.style.setProperty(key, value);
  }
}

export const DAW_APPEARANCE_STORAGE_KEY = 'ablemini_daw_appearance_v4';

export interface DawAppearanceState {
  themeId: DawThemeId;
  colorMode: DawColorMode;
  glassBlend: number;
  highContrast: boolean;
  highContrastLevel: number;
  globalGlowEnabled?: boolean;
  globalGlowLevel?: number;
  allTracksSolidMatte?: boolean;
  display: DawDisplaySettings;
}

const VALID_DENSITIES: ReadonlyArray<DawScreenDensity> = [
  'congested',
  'compact',
  'standard',
  'spacious',
  'custom',
];

export function loadDawAppearanceState(): DawAppearanceState {
  const fallback: DawAppearanceState = {
    themeId: DEFAULT_DAW_THEME_ID,
    colorMode: DEFAULT_COLOR_MODE,
    glassBlend: DEFAULT_GLASS_BLEND,
    highContrast: DEFAULT_HIGH_CONTRAST,
    highContrastLevel: DEFAULT_HIGH_CONTRAST_LEVEL,
    globalGlowEnabled: DEFAULT_GLOBAL_GLOW,
    globalGlowLevel: DEFAULT_GLOBAL_GLOW_LEVEL,
    allTracksSolidMatte: false,
    display: { ...DEFAULT_DISPLAY_SETTINGS },
  };
  try {
    if (typeof localStorage === 'undefined') return fallback;
    const rawV3 = localStorage.getItem(DAW_APPEARANCE_STORAGE_KEY);
    if (!rawV3) return fallback;
    const parsed = JSON.parse(rawV3);
    const theme = getDawThemeById(parsed?.themeId);
    const colorMode: DawColorMode = parsed?.colorMode === 'light' ? 'light' : 'dark';
    const glassBlend = clampGlassBlend(
      typeof parsed?.glassBlend === 'number' ? parsed.glassBlend : DEFAULT_GLASS_BLEND
    );
    const highContrast =
      typeof parsed?.highContrast === 'boolean' ? parsed.highContrast : DEFAULT_HIGH_CONTRAST;
    const highContrastLevel = clampHighContrastLevel(
      typeof parsed?.highContrastLevel === 'number'
        ? parsed.highContrastLevel
        : DEFAULT_HIGH_CONTRAST_LEVEL
    );
    const globalGlowEnabled =
      typeof parsed?.globalGlowEnabled === 'boolean'
        ? parsed.globalGlowEnabled
        : DEFAULT_GLOBAL_GLOW;
    const globalGlowLevel = clampGlobalGlowLevel(
      typeof parsed?.globalGlowLevel === 'number'
        ? parsed.globalGlowLevel
        : DEFAULT_GLOBAL_GLOW_LEVEL
    );
    const d = parsed?.display || {};
    const densityPreset: DawScreenDensity = VALID_DENSITIES.includes(d.densityPreset)
      ? d.densityPreset
      : DEFAULT_DISPLAY_SETTINGS.densityPreset;
    const fontFamily = getDawFontOptionById(d.fontFamily).id;
    const display: DawDisplaySettings = {
      densityPreset,
      uiScale: getDensityPresetScale(densityPreset, typeof d.uiScale === 'number' ? d.uiScale : 1),
      fontSizePx: clampFontSizePx(
        typeof d.fontSizePx === 'number' ? d.fontSizePx : DEFAULT_DISPLAY_SETTINGS.fontSizePx
      ),
      fontFamily,
      fontBold: typeof d.fontBold === 'boolean' ? d.fontBold : false,
      fontItalic: typeof d.fontItalic === 'boolean' ? d.fontItalic : false,
      gridVisibility: clampGridVisibility(
        typeof d.gridVisibility === 'number'
          ? d.gridVisibility
          : DEFAULT_DISPLAY_SETTINGS.gridVisibility
      ),
    };
    return {
      themeId: theme.id,
      colorMode,
      glassBlend,
      highContrast,
      highContrastLevel,
      globalGlowEnabled,
      globalGlowLevel,
      allTracksSolidMatte: Boolean(parsed?.allTracksSolidMatte),
      display,
    };
  } catch {
    return fallback;
  }
}

export function saveDawAppearanceState(state: DawAppearanceState): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(
      DAW_APPEARANCE_STORAGE_KEY,
      JSON.stringify({
        themeId: getDawThemeById(state.themeId).id,
        colorMode: state.colorMode === 'light' ? 'light' : 'dark',
        glassBlend: clampGlassBlend(state.glassBlend),
        highContrast: Boolean(state.highContrast),
        highContrastLevel: clampHighContrastLevel(state.highContrastLevel),
        globalGlowEnabled: Boolean(state.globalGlowEnabled ?? DEFAULT_GLOBAL_GLOW),
        globalGlowLevel: clampGlobalGlowLevel(
          state.globalGlowLevel ?? DEFAULT_GLOBAL_GLOW_LEVEL
        ),
        allTracksSolidMatte: Boolean(state.allTracksSolidMatte),
        display: {
          densityPreset: state.display.densityPreset,
          uiScale: clampUiScale(state.display.uiScale),
          fontSizePx: clampFontSizePx(state.display.fontSizePx),
          fontFamily: getDawFontOptionById(state.display.fontFamily).id,
          fontBold: Boolean(state.display.fontBold),
          fontItalic: Boolean(state.display.fontItalic),
          gridVisibility: clampGridVisibility(state.display.gridVisibility),
        },
      })
    );
  } catch {
    // ignore storage quota errors
  }
}
