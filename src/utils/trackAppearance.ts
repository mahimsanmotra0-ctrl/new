import { InstrumentSymbolId, KeyInstrumentId, Track } from '../types/daw';

export interface DarkPaletteSwatch {
  name: string;
  hex: string;
}

/**
 * Curated studio track & clip color palette.
 * Restrained non-neon saturation with crisp, minimally brighter tonal clarity.
 */
export const DARK_TRACK_PALETTE: ReadonlyArray<DarkPaletteSwatch> = [
  { name: 'Sage Pine', hex: '#43705e' },
  { name: 'Fjord Slate', hex: '#42667a' },
  { name: 'Indigo Dusk', hex: '#525f85' },
  { name: 'Plum Berry', hex: '#70507d' },
  { name: 'Ochre Amber', hex: '#856542' },
  { name: 'Rosewood', hex: '#824d58' },
  { name: 'Olive Moss', hex: '#58704a' },
  { name: 'Teal Mist', hex: '#3e6e6e' },
  { name: 'Terracotta Clay', hex: '#875743' },
  { name: 'Cobalt Harbor', hex: '#435b82' },
];

export interface InstrumentSymbolMeta {
  id: InstrumentSymbolId;
  label: string;
  shortLabel: string;
  category: string;
}

export const MAJOR_INSTRUMENT_SYMBOLS: ReadonlyArray<InstrumentSymbolMeta> = [
  { id: 'piano', label: 'Piano / Keys', shortLabel: 'Piano', category: 'Keys' },
  { id: 'synth', label: 'Synth / Lead', shortLabel: 'Synth', category: 'Synths' },
  { id: 'bass', label: 'Bass / Sub', shortLabel: 'Bass', category: 'Low End' },
  { id: 'sub808', label: '808 / Sub Boom', shortLabel: '808', category: 'Low End' },
  { id: 'guitar', label: 'Acoustic Guitar', shortLabel: 'Acoustic', category: 'Strings' },
  { id: 'electric_guitar', label: 'Electric Guitar', shortLabel: 'Elec Gtr', category: 'Strings' },
  { id: 'strings', label: 'Strings / Violin', shortLabel: 'Strings', category: 'Orchestra' },
  { id: 'brass', label: 'Brass / Horn', shortLabel: 'Brass', category: 'Orchestra' },
  { id: 'woodwind', label: 'Flute / Winds', shortLabel: 'Winds', category: 'Orchestra' },
  { id: 'sax', label: 'Saxophone / Reed', shortLabel: 'Sax', category: 'Orchestra' },
  { id: 'drums', label: 'Drums / Kit', shortLabel: 'Drums', category: 'Rhythm' },
  { id: 'percussion', label: 'Percussion', shortLabel: 'Perc', category: 'Rhythm' },
  { id: 'pad', label: 'Pad / Ambient', shortLabel: 'Pad', category: 'Texture' },
  { id: 'arp', label: 'Arp / Sequencer', shortLabel: 'Arp', category: 'Synths' },
  { id: 'bell', label: 'Bell / Mallet', shortLabel: 'Bell', category: 'Keys' },
  { id: 'vocal', label: 'Vocal / Mic', shortLabel: 'Vocal', category: 'Voice' },
  { id: 'choir', label: 'Choir / Harmony', shortLabel: 'Choir', category: 'Voice' },
  { id: 'organ', label: 'Organ / Pipes', shortLabel: 'Organ', category: 'Keys' },
  { id: 'pluck', label: 'Pluck / World', shortLabel: 'Pluck', category: 'World' },
  { id: 'harp', label: 'Harp / Celesta', shortLabel: 'Harp', category: 'Orchestra' },
  { id: 'sampler', label: 'Sampler / Audio', shortLabel: 'Sample', category: 'Audio' },
  { id: 'loop', label: 'Loop / Slicer', shortLabel: 'Loop', category: 'Audio' },
  { id: 'fx', label: 'FX / Riser', shortLabel: 'FX', category: 'Routing' },
  { id: 'bus', label: 'Bus / Group', shortLabel: 'Bus', category: 'Routing' },
];

const INSTRUMENT_FAMILY_COLOR_MAP: Partial<Record<Track['instrumentType'], string>> = {
  piano: '#856542',
  rhodes: '#3e6e6e',
  harpsichord: '#875743',
  organ: '#856542',
  keys: '#856542',
  synth: '#42667a',
  lead: '#525f85',
  pad: '#70507d',
  bass: '#435b82',
  guitar: '#875743',
  strings: '#824d58',
  brass: '#856542',
  pluck: '#43705e',
  drums: '#824d58',
  vocal: '#70507d',
  sampler: '#43705e',
  empty: '#3e6e6e',
  none: '#3e6e6e',
};

export function getDefaultDarkTrackColor(
  trackIndex: number,
  instrumentType?: Track['instrumentType']
): string {
  if (instrumentType && INSTRUMENT_FAMILY_COLOR_MAP[instrumentType]) {
    if (trackIndex === 0 || instrumentType === 'empty' || instrumentType === 'none') {
      return INSTRUMENT_FAMILY_COLOR_MAP[instrumentType]!;
    }
    const baseIdx = DARK_TRACK_PALETTE.findIndex(
      (s) => s.hex === INSTRUMENT_FAMILY_COLOR_MAP[instrumentType]
    );
    const resolvedIdx =
      baseIdx >= 0
        ? (baseIdx + Math.max(0, trackIndex)) % DARK_TRACK_PALETTE.length
        : Math.abs(trackIndex) % DARK_TRACK_PALETTE.length;
    return DARK_TRACK_PALETTE[resolvedIdx].hex;
  }
  const safeIdx = Math.abs(Math.floor(trackIndex)) % DARK_TRACK_PALETTE.length;
  return DARK_TRACK_PALETTE[safeIdx].hex;
}

/**
 * Picks a randomized dark, non-neon swatch for newly created tracks while avoiding
 * matching the immediately preceding track color when possible.
 */
export function getRandomDarkTrackColor(
  excludeHex?: string,
  rng: () => number = Math.random
): string {
  const normalizedExclude = excludeHex ? normalizeHexColor(excludeHex, '') : '';
  const candidates = normalizedExclude
    ? DARK_TRACK_PALETTE.filter((s) => s.hex.toLowerCase() !== normalizedExclude.toLowerCase())
    : DARK_TRACK_PALETTE;
  const pool = candidates.length > 0 ? candidates : DARK_TRACK_PALETTE;
  const raw = Number(rng());
  const clamped = Number.isFinite(raw) ? Math.max(0, Math.min(0.9999999, raw)) : 0;
  const idx = Math.floor(clamped * pool.length);
  return pool[idx].hex;
}

export function normalizeHexColor(input: string, fallback: string = '#284a40'): string {
  const trimmed = (input || '').trim();
  const six = /^#?([0-9a-fA-F]{6})$/.exec(trimmed);
  if (six) return `#${six[1].toLowerCase()}`;
  const three = /^#?([0-9a-fA-F]{3})$/.exec(trimmed);
  if (three) {
    const [r, g, b] = three[1].toLowerCase().split('');
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return fallback;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const norm = normalizeHexColor(hex);
  const num = parseInt(norm.slice(1), 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clampByte = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clampByte(r), clampByte(g), clampByte(b)]
      .map((c) => c.toString(16).padStart(2, '0'))
      .join('')
  );
}

export function hsvToHex(h: number, s: number, v: number): string {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.max(0, Math.min(100, s)) / 100;
  const val = Math.max(0, Math.min(100, v)) / 100;

  const c = val * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = val - c;

  let rPrime = 0;
  let gPrime = 0;
  let bPrime = 0;

  if (hue < 60) {
    rPrime = c;
    gPrime = x;
  } else if (hue < 120) {
    rPrime = x;
    gPrime = c;
  } else if (hue < 180) {
    gPrime = c;
    bPrime = x;
  } else if (hue < 240) {
    gPrime = x;
    bPrime = c;
  } else if (hue < 300) {
    rPrime = x;
    bPrime = c;
  } else {
    rPrime = c;
    bPrime = x;
  }

  return rgbToHex((rPrime + m) * 255, (gPrime + m) * 255, (bPrime + m) * 255);
}

export function hexToHsv(hex: string): { h: number; s: number; v: number } {
  const { r, g, b } = hexToRgb(hex);
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;

  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;

  let h = 0;
  if (delta > 1e-6) {
    if (max === rn) {
      h = 60 * (((gn - bn) / delta) % 6);
    } else if (max === gn) {
      h = 60 * ((bn - rn) / delta + 2);
    } else {
      h = 60 * ((rn - gn) / delta + 4);
    }
  }
  if (h < 0) h += 360;

  const s = max <= 1e-6 ? 0 : (delta / max) * 100;
  const v = max * 100;

  return {
    h: Math.round(h),
    s: Math.round(s),
    v: Math.round(v),
  };
}

export function mixHexColors(hexA: string, hexB: string, weightB: number): string {
  const w = Math.max(0, Math.min(1, weightB));
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  return rgbToHex(
    a.r + (b.r - a.r) * w,
    a.g + (b.g - a.g) * w,
    a.b + (b.b - a.b) * w
  );
}

export function hexToRgba(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  const clamped = Math.max(0, Math.min(1, alpha));
  return `rgba(${r}, ${g}, ${b}, ${clamped})`;
}

export function getRelativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const toLinear = (c: number) => {
    const srgb = c / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export interface TrackVisualTokens {
  baseColor: string;
  outlineColor: string;
  selectedOutlineColor: string;
  headerBg: string;
  bodyBg: string;
  headerInkColor: string;
  waveformColor: string;
  noteColor: string;
  badgeFill: string;
  badgeBorder: string;
  badgeIconColor: string;
  railColor: string;
  clipBodyBg: string;
  clipBodySolidBg: string;
  clipHeaderBg: string;
  clipHeaderSolidBg: string;
  clipHeaderInkColor: string;
  clipBorderColor: string;
  clipSpecularColor: string;
  clipShadow: string;
  metaMutedColor: string;
  isSolidMatte: boolean;
  clipGridColorMajor: string;
  clipGridColorBar: string;
  clipGridColorBeat: string;
  clipGridColorSub: string;
}

export interface DeriveTrackVisualTokenOptions {
  solidMatte?: boolean;
}

/**
 * Derives crisp, legible, non-neon outline, glass tint or solid matte finish, and high-contrast ink tokens
 * from any arbitrary user-selected track/clip hex color in either Dark or Sunlit Light mode.
 */
export function deriveTrackVisualTokens(
  baseHex: string,
  isSelected: boolean = false,
  colorMode: 'dark' | 'light' = 'dark',
  options?: DeriveTrackVisualTokenOptions
): TrackVisualTokens {
  const base = normalizeHexColor(baseHex, '#284a40');
  const lum = getRelativeLuminance(base);
  const { h: baseHue, s: baseSat, v: baseVal } = hexToHsv(base);
  const isLight = colorMode === 'light';
  const solidMatte = Boolean(options?.solidMatte);

  if (solidMatte) {
    // Logic-Pro-inspired solid matte region paint: clean saturated-yet-tasteful flat matte hue
    // with pure white MIDI notes & audio waveforms and ultra-minimalistic hairline grid lines.
    const matteBodyHex =
      baseSat < 8
        ? hsvToHex(
            baseHue,
            baseSat,
            isSelected
              ? isLight
                ? Math.max(54, Math.min(72, baseVal + 10))
                : Math.max(38, Math.min(56, baseVal + 10))
              : isLight
              ? Math.max(48, Math.min(66, baseVal + 4))
              : Math.max(32, Math.min(48, baseVal + 4))
          )
        : hsvToHex(
            baseHue,
            Math.min(76, Math.max(36, baseSat * (isSelected ? 1.16 : 1.08))),
            isSelected
              ? isLight
                ? Math.max(66, Math.min(84, baseVal + 16))
                : Math.max(52, Math.min(72, baseVal + 18))
              : isLight
              ? Math.max(58, Math.min(78, baseVal + 8))
              : Math.max(44, Math.min(62, baseVal + 10))
          );

    const bodyLum = getRelativeLuminance(matteBodyHex);
    const bodyIsVeryBright = bodyLum > 0.54;

    const matteHeaderHex = mixHexColors(
      matteBodyHex,
      bodyIsVeryBright ? '#14201a' : '#080c0a',
      isSelected ? 0.16 : 0.22
    );
    const matteHeaderLum = getRelativeLuminance(matteHeaderHex);
    const headerInk = matteHeaderLum > 0.34 ? '#101814' : '#ffffff';

    const noteAndWaveInk = bodyIsVeryBright ? '#101814' : '#ffffff';
    const gridInk = bodyIsVeryBright ? '#0c1511' : '#ffffff';
    const gridMajor = hexToRgba(gridInk, isSelected ? 0.42 : 0.34);
    const gridBar = hexToRgba(gridInk, isSelected ? 0.30 : 0.24);
    const gridBeat = hexToRgba(gridInk, isSelected ? 0.18 : 0.14);
    const gridSub = hexToRgba(gridInk, isSelected ? 0.10 : 0.075);

    const outlineHex = bodyIsVeryBright
      ? mixHexColors(matteBodyHex, '#0c1612', 0.30)
      : mixHexColors(matteBodyHex, '#ffffff', 0.22);
    const selectedOutlineHex = bodyIsVeryBright ? '#101814' : '#ffffff';

    const badgeText =
      lum > 0.48 ? '#0f1814' : '#ffffff';

    return {
      baseColor: base,
      outlineColor: outlineHex,
      selectedOutlineColor: selectedOutlineHex,
      headerBg: matteHeaderHex,
      bodyBg: matteBodyHex,
      headerInkColor: bodyIsVeryBright ? '#101814' : '#ffffff',
      waveformColor: noteAndWaveInk,
      noteColor: noteAndWaveInk,
      badgeFill: matteBodyHex,
      badgeBorder: hexToRgba(outlineHex, 0.72),
      badgeIconColor: badgeText,
      railColor: base,
      clipBodyBg: 'none',
      clipBodySolidBg: matteBodyHex,
      clipHeaderBg: 'none',
      clipHeaderSolidBg: matteHeaderHex,
      clipHeaderInkColor: headerInk,
      clipBorderColor: isSelected ? selectedOutlineHex : hexToRgba(outlineHex, 0.78),
      clipSpecularColor: 'rgba(255, 255, 255, 0)',
      clipShadow: isSelected
        ? `0 0 0 1px ${hexToRgba(selectedOutlineHex, 0.82)}, 0 4px 14px rgba(0, 0, 0, 0.32)`
        : `0 1px 3px rgba(0, 0, 0, 0.24)`,
      metaMutedColor: hexToRgba(headerInk, 0.82),
      isSolidMatte: true,
      clipGridColorMajor: gridMajor,
      clipGridColorBar: gridBar,
      clipGridColorBeat: gridBeat,
      clipGridColorSub: gridSub,
    };
  }

  if (isLight) {
    // Sunlit frosted crystal tokens: airy tinted pearl glass + solid saturated jewel clip header
    const deepHueInk = hsvToHex(
      baseHue,
      baseSat < 8 ? 8 : Math.min(72, Math.max(32, baseSat * 1.12)),
      Math.min(34, Math.max(18, baseVal * 0.56))
    );
    const vibrantWave = hsvToHex(
      baseHue,
      baseSat < 8 ? 10 : Math.min(82, Math.max(38, baseSat * 1.18)),
      Math.min(44, Math.max(26, baseVal * 0.76))
    );
    const railHex = hsvToHex(
      baseHue,
      baseSat < 8 ? 14 : Math.min(78, Math.max(42, baseSat * 1.16)),
      Math.min(54, Math.max(36, baseVal * 0.88))
    );
    const pearlTintTop = mixHexColors('#fafcfb', base, isSelected ? 0.18 : 0.12);
    const pearlTintBot = mixHexColors('#eef3f0', base, isSelected ? 0.24 : 0.16);
    const solidHeaderHex =
      baseSat < 8
        ? mixHexColors('#d6e0db', '#c5d2cb', isSelected ? 0.65 : 0.25)
        : hsvToHex(
            baseHue,
            Math.min(64, Math.max(40, baseSat * 1.12)),
            isSelected ? 86 : 82
          );

    const outlineColor = railHex;
    const selectedOutlineColor = mixHexColors(railHex, '#0c1f17', 0.22);

    return {
      baseColor: base,
      outlineColor,
      selectedOutlineColor,
      headerBg: hexToRgba(base, 0.18),
      bodyBg: hexToRgba(base, 0.08),
      headerInkColor: deepHueInk,
      waveformColor: vibrantWave,
      noteColor: vibrantWave,
      badgeFill: `linear-gradient(145deg, ${hexToRgba(pearlTintTop, 0.94)} 0%, ${hexToRgba(base, 0.22)} 100%)`,
      badgeBorder: hexToRgba(railHex, 0.52),
      badgeIconColor: deepHueInk,
      railColor: railHex,
      clipBodyBg: `linear-gradient(180deg, ${hexToRgba(pearlTintTop, 0.90)} 0%, ${hexToRgba(pearlTintBot, 0.82)} 100%)`,
      clipBodySolidBg: 'transparent',
      clipHeaderBg: `linear-gradient(180deg, ${solidHeaderHex} 0%, ${solidHeaderHex} 100%)`,
      clipHeaderSolidBg: solidHeaderHex,
      clipHeaderInkColor: deepHueInk,
      clipBorderColor: isSelected ? selectedOutlineColor : hexToRgba(railHex, 0.44),
      clipSpecularColor: 'rgba(255, 255, 255, 0.88)',
      clipShadow: isSelected
        ? `inset 0 1px 0 rgba(255,255,255,0.92), 0 6px 18px ${hexToRgba(railHex, 0.20)}, 0 1px 4px rgba(15,28,22,0.08)`
        : `inset 0 1px 0 rgba(255,255,255,0.82), 0 3px 10px rgba(15,28,22,0.08)`,
      metaMutedColor: hexToRgba(deepHueInk, 0.72),
      isSolidMatte: false,
      clipGridColorMajor: 'var(--daw-clip-grid-major)',
      clipGridColorBar: 'var(--daw-clip-grid-bar)',
      clipGridColorBeat: 'var(--daw-clip-grid-beat)',
      clipGridColorSub: 'var(--daw-clip-grid-sub)',
    };
  }

  // Dark mode: deep jewel-tinted obsidian frosted glass + clean opaque solid jewel clip header
  const outlineColor =
    lum < 0.08
      ? hsvToHex(baseHue, Math.max(12, baseSat * 0.85), Math.max(58, baseVal + 20))
      : lum < 0.19
      ? hsvToHex(baseHue, Math.max(12, baseSat * 0.92), Math.max(66, baseVal + 14))
      : base;

  const selectedOutlineColor = mixHexColors(outlineColor, '#eef5f1', isSelected ? 0.28 : 0.20);

  const headerInkColor =
    lum < 0.16
      ? mixHexColors(base, '#f3f7f5', 0.62)
      : lum < 0.30
      ? mixHexColors(base, '#f5f9f7', 0.42)
      : base;

  const waveformColor =
    baseSat < 8
      ? mixHexColors(base, '#e4ece8', 0.45)
      : lum < 0.28
      ? hsvToHex(baseHue, Math.min(68, Math.max(24, baseSat * 1.04)), Math.max(78, baseVal + 28))
      : base;

  const noteColor =
    baseSat < 8
      ? mixHexColors(base, '#eaf1ed', 0.50)
      : lum < 0.30
      ? hsvToHex(baseHue, Math.min(64, Math.max(22, baseSat * 0.98)), Math.max(82, baseVal + 30))
      : base;

  const badgeIconColor =
    lum < 0.18
      ? mixHexColors(base, '#f3f7f5', 0.72)
      : lum > 0.62
      ? '#0d1411'
      : mixHexColors(base, '#ffffff', 0.65);

  const railColor =
    baseSat < 8
      ? mixHexColors(base, '#dce6e0', 0.48)
      : hsvToHex(baseHue, Math.min(72, Math.max(28, baseSat * 1.08)), Math.max(74, baseVal + 22));

  const bodyTintTop = mixHexColors('#151a18', base, isSelected ? 0.28 : 0.22);
  const bodyTintBot = mixHexColors('#101412', base, isSelected ? 0.18 : 0.13);
  const solidHeaderHex =
    baseSat < 8
      ? mixHexColors('#a4b3ab', '#c4d1ca', isSelected ? 0.72 : 0.25)
      : hsvToHex(
          baseHue,
          Math.min(72, Math.max(46, baseSat * 1.18)),
          isSelected ? 88 : 80
        );
  const clipHeaderInkColor =
    getRelativeLuminance(solidHeaderHex) > 0.18
      ? hsvToHex(baseHue, Math.min(44, Math.max(16, baseSat * 0.65)), 12)
      : '#f5f9f7';

  return {
    baseColor: base,
    outlineColor,
    selectedOutlineColor,
    headerBg: hexToRgba(base, 0.28),
    bodyBg: hexToRgba(base, 0.09),
    headerInkColor,
    waveformColor,
    noteColor,
    badgeFill: hexToRgba(base, lum < 0.14 ? 0.42 : 0.28),
    badgeBorder: hexToRgba(outlineColor, 0.78),
    badgeIconColor,
    railColor,
    clipBodyBg: `linear-gradient(180deg, ${hexToRgba(bodyTintTop, 0.88)} 0%, ${hexToRgba(bodyTintBot, 0.84)} 100%)`,
    clipBodySolidBg: 'transparent',
    clipHeaderBg: `linear-gradient(180deg, ${solidHeaderHex} 0%, ${solidHeaderHex} 100%)`,
    clipHeaderSolidBg: solidHeaderHex,
    clipHeaderInkColor,
    clipBorderColor: isSelected ? selectedOutlineColor : hexToRgba(outlineColor, 0.64),
    clipSpecularColor: 'rgba(255, 255, 255, 0.14)',
    clipShadow: isSelected
      ? `inset 0 1px 0 rgba(255,255,255,0.16), 0 6px 20px rgba(0,0,0,0.42)`
      : `inset 0 1px 0 rgba(255,255,255,0.09), 0 3px 10px rgba(0,0,0,0.28)`,
    metaMutedColor: hexToRgba(clipHeaderInkColor, 0.78),
    isSolidMatte: false,
    clipGridColorMajor: 'var(--daw-clip-grid-major)',
    clipGridColorBar: 'var(--daw-clip-grid-bar)',
    clipGridColorBeat: 'var(--daw-clip-grid-beat)',
    clipGridColorSub: 'var(--daw-clip-grid-sub)',
  };
}

const KEY_INSTRUMENT_TO_SYMBOL: Partial<Record<KeyInstrumentId, InstrumentSymbolId>> = {
  grand_piano: 'piano',
  bright_pop_piano: 'piano',
  upright_felt: 'piano',
  electric_piano: 'piano',
  wurlitzer_ep: 'piano',
  fm_digital_ep: 'piano',
  harpsichord_clav: 'organ',
  pipe_organ: 'organ',
  supersaw_lead: 'synth',
  analog_poly: 'synth',
  fm_crystal_bell: 'bell',
  warm_ambient_pad: 'pad',
  chiptune_retro: 'arp',
  acoustic_steel_guitar: 'guitar',
  clean_electric_guitar: 'electric_guitar',
  orchestral_string_ensemble: 'strings',
  solo_violin_cello: 'strings',
  symphonic_brass_section: 'brass',
  world_plucks: 'pluck',
  vocal_chop_slicer: 'loop',
  aether_wave: 'synth',
  able_reel_pro: 'synth',
};

export function resolveTrackSymbolId(
  track: Pick<Track, 'instrumentSymbol' | 'instrumentType' | 'keyInstrumentId' | 'type' | 'name'>
): InstrumentSymbolId {
  if (track.instrumentSymbol) {
    return track.instrumentSymbol;
  }
  if (track.keyInstrumentId && KEY_INSTRUMENT_TO_SYMBOL[track.keyInstrumentId]) {
    return KEY_INSTRUMENT_TO_SYMBOL[track.keyInstrumentId]!;
  }
  switch (track.instrumentType) {
    case 'piano':
    case 'rhodes':
    case 'keys':
      return 'piano';
    case 'organ':
    case 'harpsichord':
      return 'organ';
    case 'synth':
    case 'lead':
      return 'synth';
    case 'bass':
      return 'bass';
    case 'guitar':
      return 'guitar';
    case 'strings':
      return 'strings';
    case 'brass':
      return 'brass';
    case 'drums':
      return 'drums';
    case 'pad':
      return 'pad';
    case 'vocal':
      return 'vocal';
    case 'pluck':
      return 'pluck';
    case 'sampler':
      return 'sampler';
    default: {
      const lower = (track.name || '').toLowerCase();
      if (lower.includes('808') || lower.includes('sub boom')) {
        return 'sub808';
      }
      if (lower.includes('sax')) {
        return 'sax';
      }
      if (lower.includes('flute') || lower.includes('wind') || lower.includes('clarinet') || lower.includes('oboe')) {
        return 'woodwind';
      }
      if (lower.includes('perc') || lower.includes('shaker') || lower.includes('hat')) {
        return 'percussion';
      }
      if (lower.includes('bell') || lower.includes('chime') || lower.includes('marimba')) {
        return 'bell';
      }
      if (lower.includes('arp') || lower.includes('seq')) {
        return 'arp';
      }
      if (lower.includes('choir') || lower.includes('vox')) {
        return 'choir';
      }
      if (lower.includes('harp')) {
        return 'harp';
      }
      if (lower.includes('bus') || lower.includes('group')) {
        return 'bus';
      }
      if (lower.includes('fx') || lower.includes('riser')) {
        return 'fx';
      }
      return track.type === 'audio' ? 'sampler' : 'synth';
    }
  }
}
