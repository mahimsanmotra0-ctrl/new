import { MidiNote } from '../types/daw';
import {
  MusicalScaleId,
  snapPitchToMusicalScale,
} from './pianoRollFreehandSketch';

export type RiffPatternDirection = 'up' | 'down' | 'updown' | 'chord_chop' | 'random';

export interface RiffMachineOptions {
  stepBeats: number; // e.g., 0.25 (1/16), 0.5 (1/8), 0.125 (1/32), 1 (1/4)
  direction: RiffPatternDirection;
  octaveRange: number; // 1 | 2 | 3
  gatePct: number; // 15..100
  swingPct: number; // 0..60
  humanizeVel: number; // 0..35
  fitToScale: boolean;
  rootSemitone: number;
  scaleId: MusicalScaleId;
  seed?: number;
}

export const DEFAULT_RIFF_MACHINE_OPTIONS: RiffMachineOptions = {
  stepBeats: 0.25,
  direction: 'updown',
  octaveRange: 2,
  gatePct: 75,
  swingPct: 12,
  humanizeVel: 14,
  fitToScale: true,
  rootSemitone: 0,
  scaleId: 'minor',
  seed: 1,
};

function seededUnit(seed: number): number {
  const x = Math.sin(seed * 9301 + 49297) * 233280;
  return x - Math.floor(x);
}

/**
 * Generate rhythmic arpeggios, chopped chord gates, or octave riff variations from source notes/chords.
 * Pure, deterministic given seed.
 */
export function generateRiffMachineNotes(
  sourceNotes: MidiNote[],
  options: RiffMachineOptions,
  fallbackSpanBeats: number = 8
): MidiNote[] {
  const stepBeats = Math.max(0.125, Math.min(2, options.stepBeats || 0.25));
  const gateMul = Math.max(0.15, Math.min(1, (options.gatePct ?? 75) / 100));
  const swingFrac = Math.max(0, Math.min(0.45, ((options.swingPct ?? 0) / 100) * 0.5));
  const octaves = Math.max(1, Math.min(3, Math.round(options.octaveRange || 1)));
  const seedBase = options.seed ?? 1;

  // Fallback progression if track is empty
  const workingSource: MidiNote[] =
    sourceNotes.length > 0
      ? sourceNotes
      : [
          { id: 'rf_0', pitch: 60, startBeat: 0, durationBeats: 2, velocity: 102 },
          { id: 'rf_1', pitch: 63, startBeat: 0, durationBeats: 2, velocity: 98 },
          { id: 'rf_2', pitch: 67, startBeat: 0, durationBeats: 2, velocity: 100 },
          { id: 'rf_3', pitch: 70, startBeat: 0, durationBeats: 2, velocity: 96 },
          { id: 'rf_4', pitch: 58, startBeat: 2, durationBeats: 2, velocity: 102 },
          { id: 'rf_5', pitch: 62, startBeat: 2, durationBeats: 2, velocity: 96 },
          { id: 'rf_6', pitch: 65, startBeat: 2, durationBeats: 2, velocity: 100 },
          { id: 'rf_7', pitch: 68, startBeat: 4, durationBeats: 4, velocity: 100 },
          { id: 'rf_8', pitch: 72, startBeat: 4, durationBeats: 4, velocity: 96 },
          { id: 'rf_9', pitch: 75, startBeat: 4, durationBeats: 4, velocity: 94 },
        ];

  const minBeat = Math.max(0, Math.min(...workingSource.map((n) => n.startBeat)));
  const maxEnd =
    sourceNotes.length > 0
      ? Math.max(
          minBeat + 1,
          ...workingSource.map((n) => n.startBeat + Math.max(0.25, n.durationBeats))
        )
      : Math.max(
          minBeat + fallbackSpanBeats,
          ...workingSource.map((n) => n.startBeat + Math.max(0.25, n.durationBeats))
        );

  // Build chord slices covering [minBeat, maxEnd)
  const sliceAnchors = Array.from(
    new Set(workingSource.map((n) => Number((Math.floor(n.startBeat * 4) / 4).toFixed(4))))
  ).sort((a, b) => a - b);

  const generated: MidiNote[] = [];
  let seqIdx = 0;

  for (let sIdx = 0; sIdx < sliceAnchors.length; sIdx++) {
    const sliceStart = sliceAnchors[sIdx];
    const nextAnchor = sIdx + 1 < sliceAnchors.length ? sliceAnchors[sIdx + 1] : maxEnd;
    const activeInSlice = workingSource.filter(
      (n) => n.startBeat <= sliceStart + 0.05 && n.startBeat + n.durationBeats > sliceStart + 0.01
    );
    const basePool = activeInSlice.length > 0 ? activeInSlice : workingSource;

    const rawPitches = Array.from(new Set(basePool.map((n) => Math.round(n.pitch)))).sort(
      (a, b) => a - b
    );
    const avgVel =
      basePool.reduce((acc, n) => acc + (n.velocity ?? 100), 0) / Math.max(1, basePool.length);

    // Expand across octaveRange
    const expanded: number[] = [];
    for (let oct = 0; oct < octaves; oct++) {
      for (const p of rawPitches) {
        const candidate = p + oct * 12;
        if (candidate <= 108) {
          expanded.push(
            options.fitToScale
              ? snapPitchToMusicalScale({
                  rawPitch: candidate,
                  pitchMode: 'scale',
                  rootSemitone: options.rootSemitone,
                  scaleId: options.scaleId,
                  minPitch: 24,
                  maxPitch: 108,
                })
              : candidate
          );
        }
      }
    }
    const uniqueSorted = Array.from(new Set(expanded)).sort((a, b) => a - b);
    if (uniqueSorted.length === 0) continue;

    let patternOrder: number[] = uniqueSorted;
    if (options.direction === 'down') {
      patternOrder = [...uniqueSorted].reverse();
    } else if (options.direction === 'updown') {
      const desc = uniqueSorted.length > 2 ? [...uniqueSorted].slice(1, -1).reverse() : [];
      patternOrder = [...uniqueSorted, ...desc];
    }

    const totalSteps = Math.max(1, Math.floor((nextAnchor - sliceStart) / stepBeats + 1e-6));
    for (let step = 0; step < totalSteps; step++) {
      const isOffbeat = step % 2 === 1;
      const swingOffset = isOffbeat ? stepBeats * swingFrac : 0;
      const startBeat = Number((sliceStart + step * stepBeats + swingOffset).toFixed(4));
      if (startBeat >= nextAnchor - 0.02) break;

      const noteDur = Number(
        Math.max(0.0625, Math.min(nextAnchor - startBeat, stepBeats * gateMul)).toFixed(4)
      );

      if (options.direction === 'chord_chop') {
        // Rhythmic chopped stabs with subtle octave lift on accented steps
        const accentOct = step % 4 === 2 && octaves > 1 ? 12 : 0;
        for (let cpIdx = 0; cpIdx < uniqueSorted.slice(0, rawPitches.length).length; cpIdx++) {
          const baseP = uniqueSorted[cpIdx];
          const pitch = Math.min(108, baseP + accentOct);
          const jitter =
            options.humanizeVel > 0
              ? Math.round((seededUnit(seedBase + seqIdx * 7 + cpIdx) - 0.5) * 2 * options.humanizeVel)
              : 0;
          generated.push({
            id: `riff_${seedBase}_${seqIdx}_${cpIdx}`,
            pitch,
            startBeat,
            durationBeats: noteDur,
            velocity: Math.max(24, Math.min(127, Math.round(avgVel + jitter))),
          });
        }
      } else {
        const pickIdx =
          options.direction === 'random'
            ? Math.floor(seededUnit(seedBase + seqIdx * 13) * patternOrder.length)
            : step % patternOrder.length;
        const pitch = patternOrder[Math.max(0, Math.min(patternOrder.length - 1, pickIdx))];
        const jitter =
          options.humanizeVel > 0
            ? Math.round((seededUnit(seedBase + seqIdx * 11) - 0.5) * 2 * options.humanizeVel)
            : 0;
        generated.push({
          id: `riff_${seedBase}_${seqIdx}`,
          pitch,
          startBeat,
          durationBeats: noteDur,
          velocity: Math.max(24, Math.min(127, Math.round(avgVel + jitter))),
        });
      }
      seqIdx++;
    }
  }

  return generated.sort((a, b) => a.startBeat - b.startBeat || a.pitch - b.pitch);
}
