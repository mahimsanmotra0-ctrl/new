import { DrumPad, DrumPadSymbolId } from '../types/daw';

export interface DrumPadSymbolMeta {
  id: DrumPadSymbolId;
  label: string;
  shortLabel: string;
  soundType: DrumPad['soundType'];
  defaultColor: string;
}

export const DRUM_PAD_SYMBOLS: ReadonlyArray<DrumPadSymbolMeta> = [
  { id: 'kick', label: 'Kick Drum', shortLabel: 'Kick', soundType: 'kick', defaultColor: '#57d99f' },
  { id: 'snare', label: 'Snare Drum', shortLabel: 'Snare', soundType: 'snare', defaultColor: '#9be28f' },
  { id: 'clap', label: 'Hand Clap', shortLabel: 'Clap', soundType: 'clap', defaultColor: '#c0a9cc' },
  { id: 'hihat', label: 'Closed Hat', shortLabel: 'Hat', soundType: 'hihat', defaultColor: '#4ea881' },
  { id: 'openhat', label: 'Open Hat', shortLabel: 'Open Hat', soundType: 'openhat', defaultColor: '#7ee787' },
  { id: 'tom', label: 'Tom Drum', shortLabel: 'Tom', soundType: 'tom', defaultColor: '#7cb39b' },
  { id: 'crash', label: 'Crash Cymbal', shortLabel: 'Crash', soundType: 'crash', defaultColor: '#f59e0b' },
  { id: 'ride', label: 'Ride Cymbal', shortLabel: 'Ride', soundType: 'ride', defaultColor: '#f59e0b' },
  { id: 'rimshot', label: 'Rimshot', shortLabel: 'Rim', soundType: 'rimshot', defaultColor: '#c0a9cc' },
  { id: 'shaker', label: 'Shaker', shortLabel: 'Shaker', soundType: 'shaker', defaultColor: '#9be28f' },
  { id: 'bass808', label: '808 Sub', shortLabel: '808 Sub', soundType: 'bass808', defaultColor: '#57d99f' },
  { id: 'perc', label: 'Percussion', shortLabel: 'Perc', soundType: 'perc', defaultColor: '#e5989b' },
  { id: 'cowbell', label: 'Cowbell', shortLabel: 'Cowbell', soundType: 'perc', defaultColor: '#eab34a' },
  { id: 'fx', label: 'FX / Hit', shortLabel: 'FX Hit', soundType: 'perc', defaultColor: '#a5b5ad' },
];

export function getDrumPadSymbolMeta(symbolId?: DrumPadSymbolId | string | null): DrumPadSymbolMeta {
  return DRUM_PAD_SYMBOLS.find((s) => s.id === symbolId) || DRUM_PAD_SYMBOLS[0];
}

export function resolveDrumPadSymbolId(
  pad: Pick<DrumPad, 'symbolId' | 'soundType' | 'name' | 'isEmpty' | 'bufferId'>
): DrumPadSymbolId {
  if (pad.symbolId === 'empty' || (pad.isEmpty && !pad.bufferId)) {
    return 'empty';
  }
  if (pad.symbolId && DRUM_PAD_SYMBOLS.some((s) => s.id === pad.symbolId)) {
    return pad.symbolId;
  }
  const lower = (pad.name || '').toLowerCase();
  if (lower.includes('cowbell')) return 'cowbell';
  if (/\b(zap|laser|glitch|fx)\b/.test(lower)) {
    return 'fx';
  }
  if (lower.includes('open') && /\bhat\b/.test(lower)) return 'openhat';
  if (/\bhat\b/.test(lower) || lower.includes('hi-hat') || lower.includes('hihat')) return 'hihat';
  if (lower.includes('kick')) return 'kick';
  if (lower.includes('snare')) return 'snare';
  if (lower.includes('clap')) return 'clap';
  if (lower.includes('crash')) return 'crash';
  if (/\bride\b/.test(lower)) return 'ride';
  if (/\brim(shot)?\b/.test(lower)) return 'rimshot';
  if (lower.includes('shaker') || lower.includes('tambourine')) return 'shaker';
  if (lower.includes('808') || /\bsub\b/.test(lower)) return 'bass808';
  if (/\btom(s)?\b/.test(lower)) return 'tom';

  if (pad.soundType && DRUM_PAD_SYMBOLS.some((s) => s.id === pad.soundType)) {
    return pad.soundType;
  }
  return 'perc';
}

const KNOWN_DEFAULT_NAMES = new Set<string>([
  ...DRUM_PAD_SYMBOLS.flatMap((s) => [s.label.toLowerCase(), s.shortLabel.toLowerCase()]),
  'empty',
]);

export function applyDrumPadSymbolChoice(
  pad: DrumPad,
  choiceId: DrumPadSymbolId,
  options?: { renameToChoice?: boolean }
): DrumPad {
  const meta = getDrumPadSymbolMeta(choiceId);
  const currentLower = (pad.name || '').trim().toLowerCase();
  const shouldRename =
    options?.renameToChoice === true ||
    !currentLower ||
    KNOWN_DEFAULT_NAMES.has(currentLower);

  return {
    ...pad,
    symbolId: meta.id,
    soundType: meta.soundType,
    isEmpty: false,
    color: pad.isEmpty ? meta.defaultColor : pad.color,
    name: shouldRename ? meta.shortLabel : pad.name,
  };
}
