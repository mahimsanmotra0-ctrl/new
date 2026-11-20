import { hexToRgb, hexToRgba, mixHexColors } from './trackAppearance';

export type DawThemeId =
  | 'mint_mocha'
  | 'obsidian_noir'
  | 'slate_graphite'
  | 'midnight_cobalt'
  | 'warm_titanium'
  | 'amber_console'
  | 'velvet_rose';

export interface DawThemeDefinition {
  id: DawThemeId;
  name: string;
  subtitle: string;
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

export const DEFAULT_DAW_THEME_ID: DawThemeId = 'mint_mocha';
/**
 * 1 = Right side (Original Studio Liquid Glass, default)
 * 0 = Left side (Apple Translucent Liquid Glass)
 */
export const DEFAULT_GLASS_BLEND = 1;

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
  },
];

export function getDawThemeById(id?: string | null): DawThemeDefinition {
  return DAW_THEMES.find((t) => t.id === id) || DAW_THEMES[0];
}

export function clampGlassBlend(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_GLASS_BLEND;
  return Math.max(0, Math.min(1, value));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export const DEFAULT_HIGH_CONTRAST = false;
export const DEFAULT_HIGH_CONTRAST_LEVEL = 0.75;

export function clampHighContrastLevel(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_HIGH_CONTRAST_LEVEL;
  return Math.max(0.1, Math.min(1, value));
}

/**
 * Computes CSS custom properties for the active whole-DAW theme, Apple Liquid Glass blend, and High Contrast mode.
 * - glassBlend = 0 (Left): Apple Translucent Liquid Glass (high frost, lower surface opacity, crisp refraction rim)
 * - glassBlend = 1 (Right, Default): Original Studio Liquid Glass from our baseline design
 * - highContrast = true: Crisp minimal high-contrast palette scaled by highContrastLevel (0.1..1.0)
 */
export function computeAppleLiquidGlassVars(
  theme: DawThemeDefinition,
  glassBlend: number,
  highContrast: boolean = false,
  highContrastLevel: number = 1
): Record<string, string> {
  const blend = clampGlassBlend(glassBlend);
  const appleAmount = 1 - blend; // 1 when fully Left (Apple Translucent), 0 when fully Right (Original)
  const hcAmount = highContrast ? clampHighContrastLevel(highContrastLevel) : 0;

  // Aesthetic darkening Contrast: deepens backgrounds & recessed wells while keeping borders dark/subtle (never white outlines)
  const hcBg = mixHexColors('#020303', theme.bg, 0.16);
  const hcSurfaceAlt = mixHexColors('#050707', theme.surfaceAlt, 0.22);
  const hcSurface = mixHexColors('#090b0b', theme.surface, 0.28);
  const hcSurfaceElevated = mixHexColors('#111514', theme.surfaceElevated, 0.42);
  const hcBorder = mixHexColors('#050706', theme.border, 0.55);
  const hcBorderStrong = mixHexColors('#0a0d0c', theme.borderStrong, 0.65);
  const hcTextMuted = '#dce6e0';
  const hcTextSubtle = '#a8b8af';

  const resolvedBg = hcAmount > 0 ? mixHexColors(theme.bg, hcBg, hcAmount) : theme.bg;
  const resolvedSurface = hcAmount > 0 ? mixHexColors(theme.surface, hcSurface, hcAmount) : theme.surface;
  const resolvedSurfaceAlt = hcAmount > 0 ? mixHexColors(theme.surfaceAlt, hcSurfaceAlt, hcAmount) : theme.surfaceAlt;
  const resolvedSurfaceElevated =
    hcAmount > 0 ? mixHexColors(theme.surfaceElevated, hcSurfaceElevated, hcAmount) : theme.surfaceElevated;
  const resolvedBorder = hcAmount > 0 ? mixHexColors(theme.border, hcBorder, hcAmount) : theme.border;
  const resolvedBorderStrong =
    hcAmount > 0 ? mixHexColors(theme.borderStrong, hcBorderStrong, hcAmount) : theme.borderStrong;
  const resolvedText = hcAmount > 0 ? mixHexColors(theme.text, '#f4f8f6', hcAmount) : theme.text;
  const resolvedTextMuted = hcAmount > 0 ? mixHexColors(theme.textMuted, hcTextMuted, hcAmount) : theme.textMuted;
  const resolvedTextSubtle = hcAmount > 0 ? mixHexColors(theme.textSubtle, hcTextSubtle, hcAmount) : theme.textSubtle;

  const surfRgb = hexToRgb(resolvedSurface);
  const altRgb = hexToRgb(resolvedSurfaceAlt);
  const elevRgb = hexToRgb(resolvedSurfaceElevated);
  const bgRgb = hexToRgb(resolvedBg);
  const accentRgb = hexToRgb(theme.accent);
  const accent2Rgb = hexToRgb(theme.accent2);

  // Darken & deepen surface alpha slightly under Contrast without losing frosted glass clarity
  const hcOpacityLift = 0.08 * hcAmount;
  const surfaceTopAlpha = Number(Math.min(0.94, lerp(0.36, 0.78, blend) + hcOpacityLift).toFixed(3));
  const surfaceBotAlpha = Number(Math.min(0.97, lerp(0.48, 0.88, blend) + hcOpacityLift).toFixed(3));
  const cardTopAlpha = Number(Math.min(0.90, lerp(0.24, 0.56, blend) + hcOpacityLift).toFixed(3));
  const cardBotAlpha = Number(Math.min(0.94, lerp(0.34, 0.72, blend) + hcOpacityLift).toFixed(3));
  const itemTopAlpha = Number(Math.min(0.88, lerp(0.22, 0.52, blend) + hcOpacityLift).toFixed(3));
  const itemBotAlpha = Number(Math.min(0.92, lerp(0.32, 0.68, blend) + hcOpacityLift).toFixed(3));
  const itemHoverTopAlpha = Number(Math.min(0.94, lerp(0.36, 0.70, blend) + hcOpacityLift).toFixed(3));
  const itemHoverBotAlpha = Number(Math.min(0.96, lerp(0.48, 0.82, blend) + hcOpacityLift).toFixed(3));
  const popoverTopAlpha = Number(Math.min(0.95, lerp(0.48, 0.84, blend) + hcOpacityLift).toFixed(3));
  const popoverBotAlpha = Number(Math.min(0.98, lerp(0.62, 0.92, blend) + hcOpacityLift).toFixed(3));

  const blurSurfacePx = Math.round(lerp(32, 18, blend));
  const blurCardPx = Math.round(lerp(24, 14, blend));
  const blurPopoverPx = Math.round(lerp(38, 28, blend));
  const saturatePct = Math.round(lerp(205, 142, blend));

  // Keep hairline specular & border restrained (even lower under Contrast so no harsh white outlines appear)
  const hcEdgeDamp = 1 - 0.42 * hcAmount;
  const specularAlpha = Number((lerp(0.22, 0.075, blend) * hcEdgeDamp).toFixed(3));
  const specularHoverAlpha = Number((lerp(0.30, 0.12, blend) * hcEdgeDamp).toFixed(3));
  const borderAlpha = Number((lerp(0.16, 0.08, blend) * (1 - 0.48 * hcAmount)).toFixed(3));
  const refractionAlpha = Number((lerp(0.13, 0.025, blend) * (1 - 0.25 * hcAmount)).toFixed(3));
  const tintGlowAlpha = Number((lerp(0.12, 0.02, blend) * (1 - 0.35 * hcAmount)).toFixed(3));
  const meshOpacity = Number((lerp(0.78, 0.20, blend) * (1 - 0.30 * hcAmount)).toFixed(3));

  // Keep timeline grid tokens steady & untouched by Contrast toggles
  const gridBeatColor = mixHexColors(theme.bg, theme.accent, 0.16);
  const gridBarColor = mixHexColors(theme.bg, theme.accent, 0.34);

  return {
    '--daw-bg': resolvedBg,
    '--daw-bg-rgb': `${bgRgb.r}, ${bgRgb.g}, ${bgRgb.b}`,
    '--daw-surface': resolvedSurface,
    '--daw-surface-alt': resolvedSurfaceAlt,
    '--daw-surface-elevated': resolvedSurfaceElevated,
    '--daw-border': resolvedBorder,
    '--daw-border-strong': resolvedBorderStrong,
    '--daw-accent': theme.accent,
    '--daw-accent-2': theme.accent2,
    '--daw-accent-ink': theme.accentInk,
    '--daw-accent-soft': hexToRgba(theme.accent, 0.14 + 0.06 * hcAmount),
    '--daw-accent-ring': hexToRgba(theme.accent, 0.35),
    '--daw-text': resolvedText,
    '--daw-text-muted': resolvedTextMuted,
    '--daw-text-subtle': resolvedTextSubtle,
    '--daw-grid-beat': hexToRgba(gridBeatColor, 0.45),
    '--daw-grid-bar': hexToRgba(gridBarColor, 0.72),
    '--daw-mesh-a': hexToRgba(theme.meshGlowA, meshOpacity),
    '--daw-mesh-b': hexToRgba(theme.meshGlowB, meshOpacity * 0.85),
    '--daw-apple-amount': String(Number(appleAmount.toFixed(3))),
    '--daw-hc-amount': String(Number(hcAmount.toFixed(3))),

    '--glass-surface-bg': `linear-gradient(180deg, rgba(${surfRgb.r}, ${surfRgb.g}, ${surfRgb.b}, ${surfaceTopAlpha}) 0%, rgba(${altRgb.r}, ${altRgb.g}, ${altRgb.b}, ${surfaceBotAlpha}) 100%)`,
    '--glass-card-bg': `linear-gradient(160deg, rgba(${elevRgb.r}, ${elevRgb.g}, ${elevRgb.b}, ${cardTopAlpha}) 0%, rgba(${surfRgb.r}, ${surfRgb.g}, ${surfRgb.b}, ${cardBotAlpha}) 100%)`,
    '--glass-item-bg': `linear-gradient(180deg, rgba(${elevRgb.r}, ${elevRgb.g}, ${elevRgb.b}, ${itemTopAlpha}) 0%, rgba(${surfRgb.r}, ${surfRgb.g}, ${surfRgb.b}, ${itemBotAlpha}) 100%)`,
    '--glass-item-hover-bg': `linear-gradient(180deg, rgba(${elevRgb.r}, ${elevRgb.g}, ${elevRgb.b}, ${itemHoverTopAlpha}) 0%, rgba(${surfRgb.r}, ${surfRgb.g}, ${surfRgb.b}, ${itemHoverBotAlpha}) 100%)`,
    '--glass-popover-bg': `linear-gradient(155deg, rgba(${elevRgb.r}, ${elevRgb.g}, ${elevRgb.b}, ${popoverTopAlpha}) 0%, rgba(${altRgb.r}, ${altRgb.g}, ${altRgb.b}, ${popoverBotAlpha}) 100%)`,
    '--glass-topbar-bg': `linear-gradient(180deg, rgba(${surfRgb.r}, ${surfRgb.g}, ${surfRgb.b}, ${Number(Math.min(0.98, lerp(0.42, 0.94, blend) + hcOpacityLift).toFixed(3))}) 0%, rgba(${altRgb.r}, ${altRgb.g}, ${altRgb.b}, ${Number(Math.min(0.99, lerp(0.54, 0.96, blend) + hcOpacityLift).toFixed(3))}) 100%)`,

    '--glass-blur-surface': `${blurSurfacePx}px`,
    '--glass-blur-card': `${blurCardPx}px`,
    '--glass-blur-popover': `${blurPopoverPx}px`,
    '--glass-saturate': `${saturatePct}%`,
    '--glass-specular': `rgba(255, 255, 255, ${specularAlpha})`,
    '--glass-specular-hover': `rgba(255, 255, 255, ${specularHoverAlpha})`,
    '--glass-border': `rgba(255, 255, 255, ${borderAlpha})`,
    '--glass-refraction': `radial-gradient(85% 65% at 14% 0%, rgba(${accentRgb.r}, ${accentRgb.g}, ${accentRgb.b}, ${tintGlowAlpha}) 0%, transparent 62%), radial-gradient(70% 60% at 88% 100%, rgba(${accent2Rgb.r}, ${accent2Rgb.g}, ${accent2Rgb.b}, ${(tintGlowAlpha * 0.72).toFixed(3)}) 0%, transparent 65%), linear-gradient(135deg, rgba(255, 255, 255, ${refractionAlpha}) 0%, rgba(255, 255, 255, 0) 44%, rgba(255, 255, 255, ${(refractionAlpha * 0.48).toFixed(3)}) 100%)`,
  };
}

export function applyDawAppearanceToRoot(
  themeId: DawThemeId,
  glassBlend: number,
  highContrast: boolean = false,
  highContrastLevel: number = DEFAULT_HIGH_CONTRAST_LEVEL
): void {
  if (typeof document === 'undefined') return;
  const theme = getDawThemeById(themeId);
  const resolvedLevel = clampHighContrastLevel(highContrastLevel);
  const vars = computeAppleLiquidGlassVars(theme, glassBlend, highContrast, resolvedLevel);
  const root = document.documentElement;
  root.setAttribute('data-daw-theme', theme.id);
  root.setAttribute('data-glass-mode', clampGlassBlend(glassBlend) < 0.5 ? 'translucent' : 'studio');
  root.setAttribute('data-high-contrast', highContrast ? 'true' : 'false');
  root.setAttribute('data-high-contrast-level', highContrast ? String(Math.round(resolvedLevel * 100)) : '0');
  for (const [key, value] of Object.entries(vars)) {
    root.style.setProperty(key, value);
  }
}

export const DAW_APPEARANCE_STORAGE_KEY = 'ablemini_daw_appearance_v1';

export interface DawAppearanceState {
  themeId: DawThemeId;
  glassBlend: number;
  highContrast: boolean;
  highContrastLevel: number;
}

export function loadDawAppearanceState(): DawAppearanceState {
  try {
    if (typeof localStorage === 'undefined') {
      return {
        themeId: DEFAULT_DAW_THEME_ID,
        glassBlend: DEFAULT_GLASS_BLEND,
        highContrast: DEFAULT_HIGH_CONTRAST,
        highContrastLevel: DEFAULT_HIGH_CONTRAST_LEVEL,
      };
    }
    const raw = localStorage.getItem(DAW_APPEARANCE_STORAGE_KEY);
    if (!raw) {
      return {
        themeId: DEFAULT_DAW_THEME_ID,
        glassBlend: DEFAULT_GLASS_BLEND,
        highContrast: DEFAULT_HIGH_CONTRAST,
        highContrastLevel: DEFAULT_HIGH_CONTRAST_LEVEL,
      };
    }
    const parsed = JSON.parse(raw);
    const theme = getDawThemeById(parsed?.themeId);
    const glassBlend = clampGlassBlend(
      typeof parsed?.glassBlend === 'number' ? parsed.glassBlend : DEFAULT_GLASS_BLEND
    );
    const highContrast = typeof parsed?.highContrast === 'boolean' ? parsed.highContrast : false;
    const highContrastLevel = clampHighContrastLevel(
      typeof parsed?.highContrastLevel === 'number'
        ? parsed.highContrastLevel
        : DEFAULT_HIGH_CONTRAST_LEVEL
    );
    return { themeId: theme.id, glassBlend, highContrast, highContrastLevel };
  } catch {
    return {
      themeId: DEFAULT_DAW_THEME_ID,
      glassBlend: DEFAULT_GLASS_BLEND,
      highContrast: DEFAULT_HIGH_CONTRAST,
      highContrastLevel: DEFAULT_HIGH_CONTRAST_LEVEL,
    };
  }
}

export function saveDawAppearanceState(state: DawAppearanceState): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(
      DAW_APPEARANCE_STORAGE_KEY,
      JSON.stringify({
        themeId: getDawThemeById(state.themeId).id,
        glassBlend: clampGlassBlend(state.glassBlend),
        highContrast: Boolean(state.highContrast),
        highContrastLevel: clampHighContrastLevel(state.highContrastLevel),
      })
    );
  } catch {
    // ignore storage quota errors
  }
}
