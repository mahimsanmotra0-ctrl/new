import { useEffect, useState } from 'react';

export interface AbleCompDawThemePalette {
  isLight: boolean;
  accent: string;
  accent2: string;
  accentSoft: string;
  accentRing: string;
  bg: string;
  surface: string;
  surfaceAlt: string;
  surfaceElevated: string;
  wellBg: string;
  border: string;
  borderStrong: string;
  text: string;
  textMuted: string;
  textSubtle: string;
}

function readVar(styles: CSSStyleDeclaration, name: string, fallback: string): string {
  const val = styles.getPropertyValue(name).trim();
  return val || fallback;
}

export function hexToRgba(hex: string, alpha: number): string {
  const cleaned = hex.replace('#', '').trim();
  if (cleaned.length === 3) {
    const r = parseInt(cleaned[0] + cleaned[0], 16);
    const g = parseInt(cleaned[1] + cleaned[1], 16);
    const b = parseInt(cleaned[2] + cleaned[2], 16);
    if ([r, g, b].every(Number.isFinite)) return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  if (cleaned.length >= 6) {
    const r = parseInt(cleaned.slice(0, 2), 16);
    const g = parseInt(cleaned.slice(2, 4), 16);
    const b = parseInt(cleaned.slice(4, 6), 16);
    if ([r, g, b].every(Number.isFinite)) return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  return `rgba(87, 217, 159, ${alpha})`;
}

export function readAbleCompDawThemePalette(): AbleCompDawThemePalette {
  if (typeof document === 'undefined') {
    return {
      isLight: false,
      accent: '#57d99f',
      accent2: '#9be28f',
      accentSoft: 'rgba(87, 217, 159, 0.14)',
      accentRing: 'rgba(87, 217, 159, 0.35)',
      bg: '#111312',
      surface: '#191c1b',
      surfaceAlt: '#161918',
      surfaceElevated: '#202523',
      wellBg: 'rgba(0, 0, 0, 0.28)',
      border: '#252c28',
      borderStrong: '#303b35',
      text: '#e2ebe6',
      textMuted: '#a5b5ad',
      textSubtle: '#7c8e84',
    };
  }
  const root = document.documentElement;
  const styles = getComputedStyle(root);
  const isLight = root.getAttribute('data-color-mode') === 'light';
  const accent = readVar(styles, '--daw-accent', '#57d99f');
  const accent2 = readVar(styles, '--daw-accent-2', '#9be28f');
  return {
    isLight,
    accent,
    accent2,
    accentSoft: readVar(styles, '--daw-accent-soft', hexToRgba(accent, 0.14)),
    accentRing: readVar(styles, '--daw-accent-ring', hexToRgba(accent, 0.35)),
    bg: readVar(styles, '--daw-bg', isLight ? '#e5eee9' : '#111312'),
    surface: readVar(styles, '--daw-surface', isLight ? '#eef5f1' : '#191c1b'),
    surfaceAlt: readVar(styles, '--daw-surface-alt', isLight ? '#dbe7e0' : '#161918'),
    surfaceElevated: readVar(styles, '--daw-surface-elevated', isLight ? '#f6faf7' : '#202523'),
    wellBg: readVar(styles, '--daw-well-bg', isLight ? 'rgba(15, 23, 20, 0.08)' : 'rgba(0, 0, 0, 0.34)'),
    border: readVar(styles, '--daw-border', isLight ? '#b8cac0' : '#252c28'),
    borderStrong: readVar(styles, '--daw-border-strong', isLight ? '#8ca699' : '#303b35'),
    text: readVar(styles, '--daw-text', isLight ? '#13201a' : '#e2ebe6'),
    textMuted: readVar(styles, '--daw-text-muted', isLight ? '#384c43' : '#a5b5ad'),
    textSubtle: readVar(styles, '--daw-text-subtle', isLight ? '#556c61' : '#7c8e84'),
  };
}

export function useAbleCompDawTheme(): AbleCompDawThemePalette {
  const [palette, setPalette] = useState<AbleCompDawThemePalette>(() => readAbleCompDawThemePalette());

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const sync = () => setPalette(readAbleCompDawThemePalette());
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['style', 'data-color-mode', 'data-daw-theme', 'class'],
    });
    return () => observer.disconnect();
  }, []);

  return palette;
}
