import {
  GraillonEngineMode,
  GraillonVocalConfig,
  NoteBlob,
  PitchEditorMacros,
  PitchScaleConfig,
} from '../types/pitchEditor';
import {
  evaluateBlobEffectiveTrace,
  hzToMidiWithRef,
  midiToHzWithRef,
  PITCH_SCALE_DEFINITIONS,
} from './pitchEditorMath';
import { interpolateFrameContour, readCubicSample } from './pitchMotionMath';

export interface GraillonEngineCharacter {
  id: GraillonEngineMode;
  label: string;
  shortLabel: string;
  description: string;
  grainWindowSec: number;
  bassPreserveFactor: number;
  harmonicEdge: number;
  ptmCrispness: number;
}

export const GRAILLON_ENGINE_CHARACTERS: Record<GraillonEngineMode, GraillonEngineCharacter> = {
  g2: {
    id: 'g2',
    label: 'G2 Classic',
    shortLabel: 'G2',
    description: 'Punchy vintage Graillon 2 granular vocal character with tight edge',
    grainWindowSec: 0.022,
    bassPreserveFactor: 0.45,
    harmonicEdge: 0.24,
    ptmCrispness: 0.72,
  },
  g3: {
    id: 'g3',
    label: 'G3 Clean',
    shortLabel: 'G3',
    description: 'Fast high-note tracking, transparent shifting, and crisp PTM sidebands',
    grainWindowSec: 0.032,
    bassPreserveFactor: 0.72,
    harmonicEdge: 0.1,
    ptmCrispness: 0.95,
  },
  i2: {
    id: 'i2',
    label: 'I2 Inner Pitch',
    shortLabel: 'I2',
    description: 'Acoustic phase-respecting PSOLA engine preserving chest weight & natural timbre',
    grainWindowSec: 0.044,
    bassPreserveFactor: 0.96,
    harmonicEdge: 0.04,
    ptmCrispness: 0.65,
  },
};

export function createChromaticNoteMatrix(): boolean[] {
  return Array.from({ length: 12 }, () => true);
}

export function buildNoteMatrixFromScale(scaleConfig?: PitchScaleConfig): boolean[] {
  if (!scaleConfig || scaleConfig.scaleId === 'chromatic') {
    return createChromaticNoteMatrix();
  }
  const def =
    PITCH_SCALE_DEFINITIONS.find((d) => d.id === scaleConfig.scaleId) || PITCH_SCALE_DEFINITIONS[0];
  const mask = Array.from({ length: 12 }, () => false);
  for (const deg of def.intervals) {
    const pc = (((scaleConfig.root + deg) % 12) + 12) % 12;
    mask[pc] = true;
  }
  return mask;
}

export function noteMatrixToBitmask(matrix: boolean[]): number {
  let mask = 0;
  for (let i = 0; i < 12; i++) {
    if (matrix[i]) mask |= 1 << i;
  }
  return mask || 0b111111111111;
}

export function bitmaskToNoteMatrix(bitmask: number): boolean[] {
  const safe = bitmask > 0 ? bitmask : 0b111111111111;
  return Array.from({ length: 12 }, (_, i) => Boolean((safe >> i) & 1));
}

export const DEFAULT_GRAILLON_CONFIG: GraillonVocalConfig = {
  enabled: false,
  engineMode: 'g3',
  presetName: '< Default >',
  inertiaMs: 28,
  snapAmount: 75,
  noteMatrix: createChromaticNoteMatrix(),
  pitchShiftSt: 0,
  formantShiftSt: 0,
  preserveFormants: true,
  subOctaveMix: 0,
  subOctaveDepth: -12,
  ptmAmount: 0,
  ptmToneHz: 4800,
  doublerMix: 0,
  chorusMix: 0,
  preampDrive: 0,
  fetOptoComp: 0,
  gateThresholdDb: -60,
  lowCutHz: 20,
  bitcrusherAmount: 0,
  dryWetMix: 100,
};

export function createDefaultGraillonConfig(scaleConfig?: PitchScaleConfig): GraillonVocalConfig {
  return {
    ...DEFAULT_GRAILLON_CONFIG,
    noteMatrix: buildNoteMatrixFromScale(scaleConfig),
  };
}

export interface GraillonFactoryPreset {
  name: string;
  config: Omit<GraillonVocalConfig, 'enabled' | 'noteMatrix'> & { noteMatrix?: boolean[] };
}

export const GRAILLON_FACTORY_PRESETS: GraillonFactoryPreset[] = [
  {
    name: '< Default >',
    config: {
      engineMode: 'g3',
      presetName: '< Default >',
      inertiaMs: 28,
      snapAmount: 75,
      pitchShiftSt: 0,
      formantShiftSt: 0,
      preserveFormants: true,
      subOctaveMix: 0,
      subOctaveDepth: -12,
      ptmAmount: 0,
      ptmToneHz: 4800,
      doublerMix: 0,
      chorusMix: 0,
      preampDrive: 0,
      fetOptoComp: 0,
      gateThresholdDb: -60,
      lowCutHz: 20,
      bitcrusherAmount: 0,
      dryWetMix: 100,
    },
  },
  {
    name: 'Clean Pop Tune',
    config: {
      engineMode: 'g3',
      presetName: 'Clean Pop Tune',
      inertiaMs: 24,
      snapAmount: 78,
      pitchShiftSt: 0,
      formantShiftSt: 0,
      preserveFormants: true,
      subOctaveMix: 0,
      subOctaveDepth: -12,
      ptmAmount: 0,
      ptmToneHz: 5200,
      doublerMix: 24,
      chorusMix: 12,
      preampDrive: 18,
      fetOptoComp: 36,
      gateThresholdDb: -46,
      lowCutHz: 85,
      bitcrusherAmount: 0,
      dryWetMix: 100,
    },
  },
  {
    name: 'Hard Trap Auto',
    config: {
      engineMode: 'g3',
      presetName: 'Hard Trap Auto',
      inertiaMs: 2,
      snapAmount: 100,
      pitchShiftSt: 0,
      formantShiftSt: 0.8,
      preserveFormants: true,
      subOctaveMix: 10,
      subOctaveDepth: -12,
      ptmAmount: 8,
      ptmToneHz: 6200,
      doublerMix: 18,
      chorusMix: 20,
      preampDrive: 28,
      fetOptoComp: 54,
      gateThresholdDb: -42,
      lowCutHz: 95,
      bitcrusherAmount: 0,
      dryWetMix: 100,
    },
  },
  {
    name: 'I2 Warm Acoustic',
    config: {
      engineMode: 'i2',
      presetName: 'I2 Warm Acoustic',
      inertiaMs: 48,
      snapAmount: 58,
      pitchShiftSt: 0,
      formantShiftSt: -0.5,
      preserveFormants: true,
      subOctaveMix: 0,
      subOctaveDepth: -12,
      ptmAmount: 0,
      ptmToneHz: 4200,
      doublerMix: 12,
      chorusMix: 6,
      preampDrive: 22,
      fetOptoComp: 34,
      gateThresholdDb: -50,
      lowCutHz: 75,
      bitcrusherAmount: 0,
      dryWetMix: 92,
    },
  },
  {
    name: 'PTM Cyber Robot',
    config: {
      engineMode: 'g3',
      presetName: 'PTM Cyber Robot',
      inertiaMs: 4,
      snapAmount: 100,
      pitchShiftSt: 0,
      formantShiftSt: -2.5,
      preserveFormants: false,
      subOctaveMix: 28,
      subOctaveDepth: -12,
      ptmAmount: 76,
      ptmToneHz: 5600,
      doublerMix: 40,
      chorusMix: 24,
      preampDrive: 35,
      fetOptoComp: 48,
      gateThresholdDb: -44,
      lowCutHz: 110,
      bitcrusherAmount: 24,
      dryWetMix: 100,
    },
  },
  {
    name: 'Sub-Octave Demon',
    config: {
      engineMode: 'g2',
      presetName: 'Sub-Octave Demon',
      inertiaMs: 14,
      snapAmount: 85,
      pitchShiftSt: -5,
      formantShiftSt: -4.5,
      preserveFormants: false,
      subOctaveMix: 68,
      subOctaveDepth: -12,
      ptmAmount: 22,
      ptmToneHz: 2600,
      doublerMix: 34,
      chorusMix: 15,
      preampDrive: 48,
      fetOptoComp: 58,
      gateThresholdDb: -45,
      lowCutHz: 45,
      bitcrusherAmount: 10,
      dryWetMix: 100,
    },
  },
  {
    name: 'Wide Doubled Hook',
    config: {
      engineMode: 'i2',
      presetName: 'Wide Doubled Hook',
      inertiaMs: 22,
      snapAmount: 72,
      pitchShiftSt: 0,
      formantShiftSt: 0,
      preserveFormants: true,
      subOctaveMix: 14,
      subOctaveDepth: -12,
      ptmAmount: 0,
      ptmToneHz: 5000,
      doublerMix: 76,
      chorusMix: 44,
      preampDrive: 20,
      fetOptoComp: 42,
      gateThresholdDb: -48,
      lowCutHz: 90,
      bitcrusherAmount: 0,
      dryWetMix: 100,
    },
  },
  {
    name: 'Lo-Fi Telephone Vox',
    config: {
      engineMode: 'g2',
      presetName: 'Lo-Fi Telephone Vox',
      inertiaMs: 10,
      snapAmount: 90,
      pitchShiftSt: 0,
      formantShiftSt: 2.2,
      preserveFormants: false,
      subOctaveMix: 0,
      subOctaveDepth: -12,
      ptmAmount: 26,
      ptmToneHz: 2800,
      doublerMix: 15,
      chorusMix: 8,
      preampDrive: 58,
      fetOptoComp: 66,
      gateThresholdDb: -40,
      lowCutHz: 260,
      bitcrusherAmount: 62,
      dryWetMix: 95,
    },
  },
];

export function snapMidiWithNoteMatrix(
  midi: number,
  noteMatrix: boolean[],
  snapAmountPct: number,
  prevCorrectedMidi?: number,
  inertiaMs = 0,
  frameDtSec = 0.02
): number {
  const hasAny = noteMatrix.some(Boolean);
  let target = Math.round(midi);
  if (hasAny) {
    let bestDist = Infinity;
    const baseOct = Math.floor(midi / 12);
    for (let oct = baseOct - 1; oct <= baseOct + 1; oct++) {
      for (let pc = 0; pc < 12; pc++) {
        if (!noteMatrix[pc]) continue;
        const cand = oct * 12 + pc;
        const d = Math.abs(cand - midi);
        if (d < bestDist) {
          bestDist = d;
          target = cand;
        }
      }
    }
  }
  const snapWeight = Math.max(0, Math.min(1, snapAmountPct / 100));
  const rawCorrected = midi + (target - midi) * snapWeight;

  if (prevCorrectedMidi === undefined || inertiaMs <= 0.5) {
    return rawCorrected;
  }
  const tauSec = Math.max(0.001, inertiaMs / 1000);
  const alpha = 1 - Math.exp(-Math.max(0.001, frameDtSec) / tauSec);
  return prevCorrectedMidi + (rawCorrected - prevCorrectedMidi) * alpha;
}

export function graillonConfigToFxParams(
  cfg: GraillonVocalConfig
): Record<string, number | boolean | string> {
  return {
    engineMode: cfg.engineMode,
    inertiaMs: cfg.inertiaMs,
    snapAmount: cfg.snapAmount,
    noteMatrixMask: noteMatrixToBitmask(cfg.noteMatrix),
    pitchShiftSt: cfg.pitchShiftSt,
    formantShiftSt: cfg.formantShiftSt,
    preserveFormants: cfg.preserveFormants,
    subOctaveMix: cfg.subOctaveMix,
    subOctaveDepth: cfg.subOctaveDepth,
    ptmAmount: cfg.ptmAmount,
    ptmToneHz: cfg.ptmToneHz,
    doublerMix: cfg.doublerMix,
    chorusMix: cfg.chorusMix,
    preampDrive: cfg.preampDrive,
    fetOptoComp: cfg.fetOptoComp,
    gateThresholdDb: cfg.gateThresholdDb,
    lowCutHz: cfg.lowCutHz,
    bitcrusherAmount: cfg.bitcrusherAmount,
  };
}

export function fxParamsToGraillonConfig(
  params: Record<string, number | boolean | string> | undefined,
  mix = 100,
  enabled = true,
  presetName = '< Default >'
): GraillonVocalConfig {
  const p = params || {};
  const eng = String(p.engineMode ?? 'g3');
  const engineMode: GraillonEngineMode = eng === 'g2' || eng === 'i2' ? eng : 'g3';
  return {
    enabled,
    engineMode,
    presetName,
    inertiaMs: Number(p.inertiaMs ?? DEFAULT_GRAILLON_CONFIG.inertiaMs),
    snapAmount: Number(p.snapAmount ?? DEFAULT_GRAILLON_CONFIG.snapAmount),
    noteMatrix: bitmaskToNoteMatrix(Number(p.noteMatrixMask ?? 4095)),
    pitchShiftSt: Number(p.pitchShiftSt ?? 0),
    formantShiftSt: Number(p.formantShiftSt ?? 0),
    preserveFormants:
      typeof p.preserveFormants === 'boolean' ? p.preserveFormants : true,
    subOctaveMix: Number(p.subOctaveMix ?? 0),
    subOctaveDepth: Number(p.subOctaveDepth ?? -12) === -24 ? -24 : -12,
    ptmAmount: Number(p.ptmAmount ?? 0),
    ptmToneHz: Number(p.ptmToneHz ?? 4800),
    doublerMix: Number(p.doublerMix ?? 0),
    chorusMix: Number(p.chorusMix ?? 0),
    preampDrive: Number(p.preampDrive ?? 0),
    fetOptoComp: Number(p.fetOptoComp ?? 0),
    gateThresholdDb: Number(p.gateThresholdDb ?? -60),
    lowCutHz: Number(p.lowCutHz ?? 20),
    bitcrusherAmount: Number(p.bitcrusherAmount ?? 0),
    dryWetMix: Math.max(0, Math.min(100, mix)),
  };
}

export function computeGraillonConfigSignature(cfg: GraillonVocalConfig): string {
  return [
    cfg.enabled ? 1 : 0,
    cfg.engineMode,
    Math.round(cfg.inertiaMs),
    Math.round(cfg.snapAmount),
    noteMatrixToBitmask(cfg.noteMatrix),
    cfg.pitchShiftSt.toFixed(1),
    cfg.formantShiftSt.toFixed(1),
    cfg.preserveFormants ? 1 : 0,
    Math.round(cfg.subOctaveMix),
    cfg.subOctaveDepth,
    Math.round(cfg.ptmAmount),
    Math.round(cfg.ptmToneHz),
    Math.round(cfg.doublerMix),
    Math.round(cfg.chorusMix),
    Math.round(cfg.preampDrive),
    Math.round(cfg.fetOptoComp),
    Math.round(cfg.gateThresholdDb),
    Math.round(cfg.lowCutHz),
    Math.round(cfg.bitcrusherAmount),
    Math.round(cfg.dryWetMix),
  ].join(':');
}

function fastTrackFrameMidi(
  buf: Float32Array,
  startIdx: number,
  frameSize: number,
  sampleRate: number,
  refHz: number
): number | null {
  const minLag = Math.max(8, Math.floor(sampleRate / 900));
  const maxLag = Math.min(Math.floor(frameSize * 0.55), Math.floor(sampleRate / 65));
  if (maxLag <= minLag + 2 || startIdx + frameSize >= buf.length) return null;

  let energy = 0;
  for (let i = 0; i < frameSize; i++) {
    const s = buf[startIdx + i];
    energy += s * s;
  }
  if (energy < 1e-5) return null;

  let bestLag = -1;
  let bestCorr = -1;
  for (let lag = minLag; lag <= maxLag; lag++) {
    let corr = 0;
    const lim = frameSize - lag;
    for (let i = 0; i < lim; i += 2) {
      corr += buf[startIdx + i] * buf[startIdx + i + lag];
    }
    if (corr > bestCorr) {
      bestCorr = corr;
      bestLag = lag;
    }
  }
  if (bestLag <= minLag) return null;
  const hz = sampleRate / bestLag;
  return hzToMidiWithRef(hz, refHz);
}

/**
 * Full Graillon 3 Signal Chain on Stereo PCM Float32Array[] Buffers:
 * Low-Cut HPF -> Vocal Gate -> Preamp + FET/Opto Comp -> 3-Engine Pitch/Inertia/Matrix
 * + Formant -> Sub-Octave -> Pitch-Tracking Modulation (PTM) -> Bitcrusher
 * -> Vocal Doubler + Stereo Chorus -> Dry/Wet Mix.
 */
export function processGraillonPcmChannels(params: {
  channels: Float32Array[];
  sampleRate: number;
  config: GraillonVocalConfig;
  blobs?: NoteBlob[];
  macros?: PitchEditorMacros;
  scaleConfig?: PitchScaleConfig;
}): Float32Array[] {
  const { channels, sampleRate, config, blobs, macros, scaleConfig } = params;
  if (!config.enabled || channels.length === 0) return channels;

  const dryLeft = channels[0];
  const dryRight = channels[1] || dryLeft;
  const len = dryLeft.length;
  if (len === 0 || sampleRate <= 0) return channels;

  const engineChar = GRAILLON_ENGINE_CHARACTERS[config.engineMode] || GRAILLON_ENGINE_CHARACTERS.g3;
  const refHz = scaleConfig?.referenceTuneHz || 440;

  // Step 1: Pre-build per-frame target frequency & pitch ratio contour (~20ms hop)
  const hopSamples = Math.max(128, Math.round(sampleRate * 0.02));
  const numFrames = Math.max(1, Math.ceil(len / hopSamples));
  const frameTargetHz = new Float32Array(numFrames);
  const framePitchRatio = new Float32Array(numFrames);
  const sortedBlobs = blobs && blobs.length > 0 ? [...blobs].sort((a, b) => a.startTime - b.startTime) : null;

  const preEvaluatedTraces =
    sortedBlobs && macros && scaleConfig
      ? sortedBlobs.map((b, idx) =>
          evaluateBlobEffectiveTrace(
            b,
            idx > 0 ? sortedBlobs[idx - 1] : null,
            idx < sortedBlobs.length - 1 ? sortedBlobs[idx + 1] : null,
            macros,
            scaleConfig
          )
        )
      : null;

  let prevSnappedMidi: number | undefined;
  let bCursor = 0;

  for (let f = 0; f < numFrames; f++) {
    const tSec = (f * hopSamples) / sampleRate;
    let detectedMidi = 60;
    let baseCorrectedMidi = 60;

    if (sortedBlobs) {
      while (bCursor < sortedBlobs.length - 1 && sortedBlobs[bCursor].startTime + sortedBlobs[bCursor].duration < tSec) {
        bCursor++;
      }
      const b = sortedBlobs[bCursor];
      if (b && tSec >= b.startTime && tSec <= b.startTime + b.duration) {
        detectedMidi = hzToMidiWithRef(b.detectedPitchHz, refHz);
        if (preEvaluatedTraces) {
          const effTrace = preEvaluatedTraces[bCursor];
          const u = b.duration > 0 ? Math.max(0, Math.min(1, (tSec - b.startTime) / b.duration)) : 0;
          const exactIdx = u * Math.max(0, effTrace.length - 1);
          const idx0 = Math.min(effTrace.length - 1, Math.floor(exactIdx));
          const idx1 = Math.min(effTrace.length - 1, idx0 + 1);
          const frac = exactIdx - idx0;
          const p0 = effTrace[idx0]?.midiPitch ?? b.targetMidiNote;
          const p1 = effTrace[idx1]?.midiPitch ?? p0;
          baseCorrectedMidi = p0 + (p1 - p0) * frac;
        } else {
          baseCorrectedMidi = b.targetMidiNote + b.centsOffset / 100;
        }
      }
    } else {
      const est = fastTrackFrameMidi(dryLeft, f * hopSamples, Math.min(1024, len - f * hopSamples), sampleRate, refHz);
      if (est !== null) {
        detectedMidi = est;
        baseCorrectedMidi = est;
      } else if (prevSnappedMidi !== undefined) {
        detectedMidi = prevSnappedMidi;
        baseCorrectedMidi = prevSnappedMidi;
      }
    }

    const snapped = snapMidiWithNoteMatrix(
      baseCorrectedMidi,
      config.noteMatrix,
      config.snapAmount,
      prevSnappedMidi,
      config.inertiaMs,
      hopSamples / sampleRate
    );
    prevSnappedMidi = snapped;

    const shiftedMidi = snapped + config.pitchShiftSt;
    frameTargetHz[f] = midiToHzWithRef(shiftedMidi, refHz, scaleConfig);

    // If preserveFormants is enabled, temper extreme grain rate jumps slightly to respect throat formants
    const semitoneDelta = shiftedMidi - detectedMidi;
    const formantDampen = config.preserveFormants
      ? engineChar.bassPreserveFactor * 0.25
      : 0;
    const effDelta = semitoneDelta * (1 - formantDampen) + config.formantShiftSt * 0.15;
    framePitchRatio[f] = Math.max(0.45, Math.min(2.2, Math.pow(2, effDelta / 12)));
  }

  // Step 2: Input conditioning (Low-Cut HPF, Feedback Vocal Gate, Preamp + FET/Opto Comp)
  const condL = new Float32Array(len);
  const condR = new Float32Array(len);

  const hpRc = 1 / (2 * Math.PI * Math.max(20, Math.min(400, config.lowCutHz)));
  const dt = 1 / sampleRate;
  const hpAlpha = config.lowCutHz > 24 ? hpRc / (hpRc + dt) : 0;
  let hpPrevInL = 0;
  let hpPrevInR = 0;
  let hpPrevOutL = 0;
  let hpPrevOutR = 0;

  const gateThreshLin = Math.pow(10, Math.max(-60, Math.min(0, config.gateThresholdDb)) / 20);
  const gateActive = config.gateThresholdDb > -59;
  let envRms = 0;
  let gateEnv = 1;
  let compGain = 1;

  const preampNorm = Math.max(0, Math.min(1, config.preampDrive / 100));
  const compNorm = Math.max(0, Math.min(1, config.fetOptoComp / 100));
  const preampGain = 1 + preampNorm * 3.8 + engineChar.harmonicEdge * preampNorm * 1.4;

  for (let i = 0; i < len; i++) {
    let sL = dryLeft[i];
    let sR = dryRight[i];

    // Low-Cut HPF
    if (hpAlpha > 0) {
      const yL = hpAlpha * (hpPrevOutL + sL - hpPrevInL);
      const yR = hpAlpha * (hpPrevOutR + sR - hpPrevInR);
      hpPrevInL = sL;
      hpPrevInR = sR;
      hpPrevOutL = yL;
      hpPrevOutR = yR;
      sL = yL;
      sR = yR;
    }

    // Envelope follower
    const absPeak = Math.max(Math.abs(sL), Math.abs(sR));
    envRms = envRms * 0.992 + absPeak * 0.008;

    // Fast feedback vocal gate
    if (gateActive) {
      const targetGate = envRms >= gateThreshLin ? 1 : 0.03;
      const coeff = targetGate > gateEnv ? 0.06 : 0.004;
      gateEnv += (targetGate - gateEnv) * coeff;
      sL *= gateEnv;
      sR *= gateEnv;
    }

    // Preamp warm saturation
    if (preampNorm > 0.005) {
      sL = Math.tanh(sL * preampGain) / Math.tanh(preampGain);
      sR = Math.tanh(sR * preampGain) / Math.tanh(preampGain);
    }

    // FET + Opto hybrid leveler
    if (compNorm > 0.005) {
      const thresh = 0.45 - compNorm * 0.34;
      const ratio = 1 + compNorm * 7;
      const targetGain =
        envRms > thresh ? (thresh + (envRms - thresh) / ratio) / Math.max(1e-5, envRms) : 1;
      const makeup = 1 + compNorm * 0.55;
      const desired = Math.min(1.6, targetGain * makeup);
      compGain += (desired - compGain) * (desired < compGain ? 0.035 : 0.0035);
      sL *= compGain;
      sR *= compGain;
    }

    condL[i] = sL;
    condR[i] = sR;
  }

  // Step 3: Dual-Grain Overlap-Add Pitch Engine (G2 / G3 / I2) + Sub-Octave + PTM + Bitcrusher
  const wetL = new Float32Array(len);
  const wetR = new Float32Array(len);

  const grainSamples = Math.max(256, Math.round(engineChar.grainWindowSec * sampleRate));
  const halfGrain = grainSamples * 0.5;
  const subNorm = Math.max(0, Math.min(1, config.subOctaveMix / 100));
  const ptmNorm = Math.max(0, Math.min(1, config.ptmAmount / 100));
  const ptmToneCoeff = Math.min(0.95, Math.max(0.05, (2 * Math.PI * config.ptmToneHz) / (sampleRate + 2 * Math.PI * config.ptmToneHz)));
  const crushNorm = Math.max(0, Math.min(1, config.bitcrusherAmount / 100));
  const crushSteps = Math.max(1, Math.round(1 + crushNorm * 14));
  const quantLevels = Math.pow(2, Math.max(3, Math.round(16 - crushNorm * 12)) - 1);

  let phaseOffsetA = 0;
  let subPhase = 0;
  let ptmPhase = 0;
  let ptmLpL = 0;
  let ptmLpR = 0;
  let heldCrushL = 0;
  let heldCrushR = 0;

  for (let i = 0; i < len; i++) {
    const exactFrame = i / hopSamples;
    const pitchRatio = interpolateFrameContour(framePitchRatio, exactFrame);
    const targetHz = interpolateFrameContour(frameTargetHz, exactFrame) || 220;

    // Two staggered Hann-windowed delay taps with cubic Catmull-Rom interpolation for silky pitch shifting
    const speedDelta = pitchRatio - 1;
    phaseOffsetA = (phaseOffsetA + speedDelta) % grainSamples;
    if (phaseOffsetA < 0) phaseOffsetA += grainSamples;
    const phaseOffsetB = (phaseOffsetA + halfGrain) % grainSamples;

    const uA = phaseOffsetA / grainSamples;
    const uB = phaseOffsetB / grainSamples;
    const winA = 0.5 - 0.5 * Math.cos(2 * Math.PI * uA);
    const winB = 0.5 - 0.5 * Math.cos(2 * Math.PI * uB);

    const readPosA = i - phaseOffsetA;
    const readPosB = i - phaseOffsetB;

    let vL =
      Math.abs(speedDelta) < 0.002 && !config.formantShiftSt
        ? condL[i]
        : readCubicSample(condL, readPosA) * winA + readCubicSample(condL, readPosB) * winB;
    let vR =
      Math.abs(speedDelta) < 0.002 && !config.formantShiftSt
        ? condR[i]
        : readCubicSample(condR, readPosA) * winA + readCubicSample(condR, readPosB) * winB;

    // Formant brightness / throat resonance tilt approximation
    if (Math.abs(config.formantShiftSt) > 0.1) {
      const fTilt = (config.formantShiftSt / 12) * 0.22;
      const diffL = i > 0 ? vL - condL[i - 1] : 0;
      const diffR = i > 0 ? vR - condR[i - 1] : 0;
      vL = vL * (1 - Math.max(0, -fTilt) * 0.25) + diffL * fTilt;
      vR = vR * (1 - Math.max(0, -fTilt) * 0.25) + diffR * fTilt;
    }

    // Sub-Octave Blend (-12 st / -24 st) phase-locked to vocal envelope
    if (subNorm > 0.01) {
      const subHz = targetHz * (config.subOctaveDepth === -24 ? 0.25 : 0.5);
      subPhase += (2 * Math.PI * subHz) / sampleRate;
      if (subPhase > Math.PI * 2) subPhase -= Math.PI * 2;
      const env = Math.min(1, Math.max(Math.abs(vL), Math.abs(vR)) * 1.45);
      const subSig = (Math.sin(subPhase) + Math.sin(subPhase * 2) * 0.25) * env * subNorm * 0.58;
      vL += subSig;
      vR += subSig;
    }

    // Pitch-Tracking Modulation (PTM): fundamental-locked ring/FM character
    if (ptmNorm > 0.01) {
      const carrierHz = targetHz * (config.engineMode === 'g2' ? 1.5 : 2.0);
      ptmPhase += (2 * Math.PI * carrierHz) / sampleRate;
      if (ptmPhase > Math.PI * 2) ptmPhase -= Math.PI * 2;
      const modWave = Math.sin(ptmPhase) + engineChar.ptmCrispness * 0.45 * Math.sin(ptmPhase * 2);
      const modL = vL * modWave;
      const modR = vR * modWave;
      ptmLpL += ptmToneCoeff * (modL - ptmLpL);
      ptmLpR += ptmToneCoeff * (modR - ptmLpR);
      vL = vL * (1 - ptmNorm * 0.45) + ptmLpL * ptmNorm * 0.85;
      vR = vR * (1 - ptmNorm * 0.45) + ptmLpR * ptmNorm * 0.85;
    }

    // Bitcrusher / Lo-Fi Quantizer
    if (crushNorm > 0.01) {
      if (i % crushSteps === 0) {
        heldCrushL = Math.round(vL * quantLevels) / quantLevels;
        heldCrushR = Math.round(vR * quantLevels) / quantLevels;
      }
      vL = vL * (1 - crushNorm) + heldCrushL * crushNorm;
      vR = vR * (1 - crushNorm) + heldCrushR * crushNorm;
    }

    wetL[i] = vL;
    wetR[i] = vR;
  }

  // Step 4: Vocal Doubler (Haas L/R Micro-Voices) + Stereo Chorus + Master Dry/Wet Mix
  const outL = new Float32Array(len);
  const outR = new Float32Array(len);
  const doubNorm = Math.max(0, Math.min(1, config.doublerMix / 100));
  const chorusNorm = Math.max(0, Math.min(1, config.chorusMix / 100));
  const mixNorm = Math.max(0, Math.min(1, config.dryWetMix / 100));

  const doubDelayL = Math.round(sampleRate * 0.014); // 14ms Haas left
  const doubDelayR = Math.round(sampleRate * 0.023); // 23ms Haas right

  for (let i = 0; i < len; i++) {
    let fxL = wetL[i];
    let fxR = wetR[i];

    if (doubNorm > 0.01) {
      const idxL = Math.max(0, i - doubDelayL);
      const idxR = Math.max(0, i - doubDelayR);
      const dVoiceL = wetR[idxL] * (1 + 0.06 * Math.sin((2 * Math.PI * 1.1 * i) / sampleRate));
      const dVoiceR = wetL[idxR] * (1 + 0.06 * Math.cos((2 * Math.PI * 1.35 * i) / sampleRate));
      fxL = fxL * (1 - doubNorm * 0.25) + dVoiceL * doubNorm * 0.52;
      fxR = fxR * (1 - doubNorm * 0.25) + dVoiceR * doubNorm * 0.52;
    }

    if (chorusNorm > 0.01) {
      const modL = sampleRate * (0.008 + 0.004 * Math.sin((2 * Math.PI * 0.9 * i) / sampleRate));
      const modR = sampleRate * (0.011 + 0.004 * Math.cos((2 * Math.PI * 1.15 * i) / sampleRate));
      const chL = readCubicSample(wetL, Math.max(0, i - modL));
      const chR = readCubicSample(wetR, Math.max(0, i - modR));
      fxL = fxL * (1 - chorusNorm * 0.22) + chL * chorusNorm * 0.45;
      fxR = fxR * (1 - chorusNorm * 0.22) + chR * chorusNorm * 0.45;
    }

    const mixedL = dryLeft[i] * (1 - mixNorm) + fxL * mixNorm;
    const mixedR = dryRight[i] * (1 - mixNorm) + fxR * mixNorm;
    outL[i] = Math.max(-0.98, Math.min(0.98, mixedL));
    outR[i] = Math.max(-0.98, Math.min(0.98, mixedR));
  }

  return channels.length === 1 ? [outL] : [outL, outR];
}
