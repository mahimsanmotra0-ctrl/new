import { MidiNote } from '../types/daw';
import {
  GraillonVocalConfig,
  NoteBlob,
  PitchAlgorithmMode,
  PitchEditorMacros,
  PitchScaleConfig,
  PitchTracePoint,
} from '../types/pitchEditor';
import { processGraillonPcmChannels } from './graillonDsp';
import {
  evaluateBlobEffectiveTrace,
  hzToMidiWithRef,
  midiToHzWithRef,
  snapMidiToPitchScale,
} from './pitchEditorMath';

export function inferAlgorithmForTrackName(name?: string, instrumentType?: string): PitchAlgorithmMode {
  const hay = `${name || ''} ${instrumentType || ''}`.toLowerCase();
  if (/808|sub|bass/.test(hay)) return 'bass_808';
  if (/guitar|piano|chord|keys|poly|pad|rhodes|organ|strings/.test(hay)) return 'polyphonic_dna';
  if (/kick|snare|tom|perc|drum|clap/.test(hay)) return 'percussive_drop';
  if (/vocal|vox|voice|acapella|sing|choir|lead|sax|violin|flute/.test(hay)) return 'melodic_vocal';
  return 'universal_complex';
}

interface FrameAnalysis {
  timeSec: number;
  rms: number;
  f0Hz: number;
  confidence: number;
  isSibilant: boolean;
  polyHarmonicsHz: number[];
}

function estimateYinF0(
  frame: Float32Array,
  sampleRate: number,
  minHz: number,
  maxHz: number
): { hz: number; confidence: number } {
  const n = frame.length;
  const maxLag = Math.min(Math.floor(n * 0.6), Math.floor(sampleRate / Math.max(25, minHz)));
  const minLag = Math.max(4, Math.floor(sampleRate / Math.min(sampleRate * 0.4, maxHz)));
  if (maxLag <= minLag + 2) return { hz: 0, confidence: 0 };

  const diff = new Float32Array(maxLag + 1);
  for (let tau = minLag; tau <= maxLag; tau++) {
    let sum = 0;
    const limit = n - tau;
    for (let i = 0; i < limit; i++) {
      const d = frame[i] - frame[i + tau];
      sum += d * d;
    }
    diff[tau] = sum;
  }

  // Cumulative mean normalized difference
  const cmnd = new Float32Array(maxLag + 1);
  cmnd[0] = 1;
  let runningSum = 0;
  for (let tau = 1; tau <= maxLag; tau++) {
    runningSum += diff[tau];
    cmnd[tau] = runningSum > 1e-9 ? (diff[tau] * tau) / runningSum : 1;
  }

  const threshold = 0.22;
  let chosenLag = -1;
  let minVal = 1.0;

  for (let tau = minLag + 1; tau < maxLag; tau++) {
    if (cmnd[tau] < threshold && cmnd[tau] <= cmnd[tau - 1] && cmnd[tau] <= cmnd[tau + 1]) {
      chosenLag = tau;
      minVal = cmnd[tau];
      break;
    }
    if (cmnd[tau] < minVal) {
      minVal = cmnd[tau];
      chosenLag = tau;
    }
  }

  if (chosenLag <= minLag || minVal > 0.65) {
    return { hz: 0, confidence: Math.max(0, 1 - minVal) };
  }

  // Parabolic interpolation around chosenLag
  const s0 = cmnd[chosenLag - 1] ?? minVal;
  const s1 = cmnd[chosenLag];
  const s2 = cmnd[chosenLag + 1] ?? minVal;
  const denom = 2 * (2 * s1 - s2 - s0);
  const shift = Math.abs(denom) > 1e-7 ? (s2 - s0) / denom : 0;
  const exactLag = Math.max(minLag, chosenLag + Math.max(-0.5, Math.min(0.5, shift)));

  return {
    hz: sampleRate / exactLag,
    confidence: Math.max(0, Math.min(1, 1 - minVal)),
  };
}

function estimateSecondaryPolyHarmonics(
  frame: Float32Array,
  sampleRate: number,
  primaryHz: number
): number[] {
  if (primaryHz <= 0) return [];
  // Simple Goertzel / DFT scan over likely diatonic/chord intervals above primary
  const ratios = [1.1892, 1.2599, 1.3348, 1.4983, 1.5874, 1.7818, 2.0]; // m3, M3, P4, P5, m6, m7, Oct
  const scored: Array<{ hz: number; energy: number }> = [];
  const n = frame.length;

  for (const r of ratios) {
    const testHz = primaryHz * r;
    if (testHz > 1800) continue;
    const w = (2 * Math.PI * testHz) / sampleRate;
    let re = 0;
    let im = 0;
    for (let i = 0; i < n; i++) {
      const win = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1));
      const s = frame[i] * win;
      re += s * Math.cos(w * i);
      im -= s * Math.sin(w * i);
    }
    const mag = Math.sqrt(re * re + im * im) / n;
    scored.push({ hz: testHz, energy: mag });
  }

  scored.sort((a, b) => b.energy - a.energy);
  const top = scored[0];
  if (!top || top.energy < 0.025) return [];
  return scored.filter((s) => s.energy >= top.energy * 0.58 && s.energy > 0.025).slice(0, 2).map((s) => s.hz);
}

/**
 * Analyzes real PCM Float32Array audio into Pitch/Vocal NoteBlobs (supporting
 * Melodic Vocal, Polyphonic DNA stacked voices, Bass/808 Sub, Percussive Pitch-Drop, Universal Complex).
 */
export function analyzePcmToNoteBlobs(params: {
  channels: Float32Array[];
  sampleRate: number;
  algorithmMode: PitchAlgorithmMode;
  scaleConfig: PitchScaleConfig;
  clipId: string;
}): NoteBlob[] {
  const { channels, sampleRate, algorithmMode, scaleConfig, clipId } = params;
  const mono = channels[0];
  if (!mono || mono.length < 256 || sampleRate <= 0) return [];

  const durationSec = mono.length / sampleRate;
  const minHz = algorithmMode === 'bass_808' ? 28 : algorithmMode === 'percussive_drop' ? 35 : 70;
  const maxHz = algorithmMode === 'bass_808' ? 280 : algorithmMode === 'percussive_drop' ? 420 : 1250;

  const frameSize = algorithmMode === 'bass_808' ? 2048 : 1024;
  const hopSize = Math.max(128, Math.round(sampleRate * 0.02)); // 20 ms hop (50 fps analysis)

  const frames: FrameAnalysis[] = [];
  const frameBuf = new Float32Array(frameSize);

  let maxRms = 1e-6;
  for (let start = 0; start + frameSize <= mono.length; start += hopSize) {
    let sumSq = 0;
    let zcrCount = 0;
    let hfEnergy = 0;
    let prev = mono[start];
    for (let i = 0; i < frameSize; i++) {
      const s = mono[start + i];
      frameBuf[i] = s;
      sumSq += s * s;
      if ((s >= 0 && prev < 0) || (s < 0 && prev >= 0)) zcrCount++;
      hfEnergy += Math.abs(s - prev);
      prev = s;
    }
    const rms = Math.sqrt(sumSq / frameSize);
    if (rms > maxRms) maxRms = rms;
    const zcrRate = zcrCount / frameSize;
    const hfRatio = hfEnergy / (sumSq * frameSize + 1e-5);

    const yin = estimateYinF0(frameBuf, sampleRate, minHz, maxHz);
    const isSibilant =
      algorithmMode !== 'bass_808' &&
      (zcrRate > 0.24 || yin.confidence < 0.34 || hfRatio > 1.8) &&
      rms > 0.008;

    const polyHarmonicsHz =
      algorithmMode === 'polyphonic_dna' && yin.hz > 0 && !isSibilant
        ? estimateSecondaryPolyHarmonics(frameBuf, sampleRate, yin.hz)
        : [];

    frames.push({
      timeSec: start / sampleRate,
      rms,
      f0Hz: yin.hz,
      confidence: yin.confidence,
      isSibilant,
      polyHarmonicsHz,
    });
  }

  if (frames.length === 0) return [];
  const silenceGate = Math.max(0.004, maxRms * 0.06);

  // Segment active frames into NoteBlobs based on pitch jumps (> 0.65 st), sibilant transitions, or silence dips
  const blobs: NoteBlob[] = [];
  let curFrames: FrameAnalysis[] = [];
  let curSibilant = false;
  let lastValidMidi = 60;

  const flushSegment = () => {
    if (curFrames.length < 2) {
      curFrames = [];
      return;
    }
    const segStart = curFrames[0].timeSec;
    const segEnd = Math.min(durationSec, curFrames[curFrames.length - 1].timeSec + hopSize / sampleRate);
    const segDur = Math.max(0.04, segEnd - segStart);

    const voicedMidis = curFrames
      .filter((f) => f.f0Hz > 0)
      .map((f) => hzToMidiWithRef(f.f0Hz, scaleConfig.referenceTuneHz));

    const meanMidi =
      voicedMidis.length > 0
        ? voicedMidis.reduce((s, m) => s + m, 0) / voicedMidis.length
        : lastValidMidi;

    const clampedMidi = Math.max(18, Math.min(102, meanMidi));
    const targetMidi = curSibilant
      ? Math.round(clampedMidi)
      : scaleConfig.scaleSnap
      ? snapMidiToPitchScale(clampedMidi, scaleConfig)
      : Math.round(clampedMidi);

    const detectedHz = midiToHzWithRef(clampedMidi, scaleConfig.referenceTuneHz, scaleConfig);
    const centsOffset = curSibilant ? 0 : Math.round((clampedMidi - targetMidi) * 100);

    const envSamples: number[] = curFrames.map((f) => Math.max(0.08, Math.min(1, f.rms / maxRms)));
    const tracePts: PitchTracePoint[] = curFrames.map((f) => {
      const m = f.f0Hz > 0 ? hzToMidiWithRef(f.f0Hz, scaleConfig.referenceTuneHz) : clampedMidi;
      return {
        tRelSec: Number(Math.max(0, f.timeSec - segStart).toFixed(4)),
        midiPitch: Number(Math.max(12, Math.min(108, m)).toFixed(3)),
        amplitude: Number(Math.max(0.08, Math.min(1, f.rms / maxRms)).toFixed(3)),
      };
    });

    const blobId = `blob_${clipId}_${blobs.length}`;
    blobs.push({
      id: blobId,
      startTime: Number(segStart.toFixed(4)),
      duration: Number(segDur.toFixed(4)),
      detectedPitchHz: Number(detectedHz.toFixed(2)),
      targetMidiNote: targetMidi,
      centsOffset,
      formantShiftSt: 0,
      vibratoScale: 1,
      driftScale: 0,
      transitionInMs: 28,
      transitionOutMs: 24,
      gainDb: 0,
      isSibilant: curSibilant,
      voiceIndex: 0,
      volumeEnvelope: envSamples,
      pitchTracePoints: tracePts,
      timeAnchors: [],
    });

    // Polyphonic DNA stacked chord harmonics at the same timestamp
    if (algorithmMode === 'polyphonic_dna' && !curSibilant) {
      const voiceBuckets = new Map<number, number[]>();
      curFrames.forEach((f) => {
        f.polyHarmonicsHz.forEach((hz, vIdx) => {
          const list = voiceBuckets.get(vIdx + 1) || [];
          list.push(hzToMidiWithRef(hz, scaleConfig.referenceTuneHz));
          voiceBuckets.set(vIdx + 1, list);
        });
      });
      voiceBuckets.forEach((midiList, voiceIndex) => {
        if (midiList.length < 2) return;
        const avgVoiceMidi = midiList.reduce((s, m) => s + m, 0) / midiList.length;
        const vTarget = scaleConfig.scaleSnap
          ? snapMidiToPitchScale(avgVoiceMidi, scaleConfig)
          : Math.round(avgVoiceMidi);
        blobs.push({
          id: `${blobId}_v${voiceIndex}`,
          startTime: Number(segStart.toFixed(4)),
          duration: Number(segDur.toFixed(4)),
          detectedPitchHz: Number(midiToHzWithRef(avgVoiceMidi, scaleConfig.referenceTuneHz).toFixed(2)),
          targetMidiNote: vTarget,
          centsOffset: Math.round((avgVoiceMidi - vTarget) * 100),
          formantShiftSt: 0,
          vibratoScale: 1,
          driftScale: 0,
          transitionInMs: 20,
          transitionOutMs: 20,
          gainDb: -3,
          isSibilant: false,
          voiceIndex,
          volumeEnvelope: envSamples.map((v) => v * 0.72),
          pitchTracePoints: tracePts.map((pt) => ({
            ...pt,
            midiPitch: Number((pt.midiPitch + (avgVoiceMidi - clampedMidi)).toFixed(3)),
            amplitude: Number((pt.amplitude * 0.72).toFixed(3)),
          })),
          timeAnchors: [],
        });
      });
    }

    curFrames = [];
  };

  for (const frame of frames) {
    if (frame.rms < silenceGate) {
      flushSegment();
      continue;
    }
    const frameMidi = frame.f0Hz > 0 ? hzToMidiWithRef(frame.f0Hz, scaleConfig.referenceTuneHz) : lastValidMidi;
    const pitchJump =
      curFrames.length > 0 &&
      !curSibilant &&
      !frame.isSibilant &&
      frame.f0Hz > 0 &&
      Math.abs(frameMidi - lastValidMidi) > (algorithmMode === 'percussive_drop' ? 3.5 : 0.85);

    if (
      curFrames.length > 0 &&
      (frame.isSibilant !== curSibilant || pitchJump || curFrames.length * (hopSize / sampleRate) > 1.8)
    ) {
      flushSegment();
    }
    if (curFrames.length === 0) {
      curSibilant = frame.isSibilant;
    }
    if (frame.f0Hz > 0 && !frame.isSibilant) {
      lastValidMidi = frameMidi;
    }
    curFrames.push(frame);
  }
  flushSegment();

  // If PCM was pure silence or ultra-short transient, synthesize clean fallback melodic blobs from duration
  if (blobs.length === 0 && durationSec > 0.1) {
    return createSyntheticVocalBlobs({
      clipId,
      durationSec,
      scaleConfig,
      algorithmMode,
    });
  }

  return blobs;
}

/**
 * Generates expressive NoteBlobs directly from MIDI notes (including chord stacks for Polyphonic DNA).
 */
export function analyzeMidiNotesToNoteBlobs(params: {
  notes: MidiNote[];
  bpm: number;
  scaleConfig: PitchScaleConfig;
  clipStartBeat?: number;
  clipDurationBeats?: number;
  algorithmMode?: PitchAlgorithmMode;
}): NoteBlob[] {
  const secPerBeat = 60 / Math.max(40, params.bpm || 120);
  const clipStart = params.clipStartBeat || 0;
  const clipEnd = params.clipDurationBeats ? clipStart + params.clipDurationBeats : Infinity;

  const inRange = params.notes
    .filter((n) => n.startBeat + n.durationBeats > clipStart && n.startBeat < clipEnd)
    .sort((a, b) => a.startBeat - b.startBeat);

  if (inRange.length === 0) {
    const durSec = Math.max(2, (params.clipDurationBeats || 8) * secPerBeat);
    return createSyntheticVocalBlobs({
      clipId: 'midi_empty',
      durationSec: durSec,
      scaleConfig: params.scaleConfig,
      algorithmMode: params.algorithmMode || 'melodic_vocal',
    });
  }

  return inRange.map((note, idx) => {
    const startSec = Math.max(0, (note.startBeat - clipStart) * secPerBeat);
    const durSec = Math.max(0.06, note.durationBeats * secPerBeat);
    const amp = Math.max(0.18, Math.min(1, note.velocity / 127));
    const steps = Math.max(8, Math.min(28, Math.round(durSec * 30)));
    const pitchGlide = note.mpe?.pitchGlidePoints || [];

    const tracePts: PitchTracePoint[] = [];
    const env: number[] = [];
    for (let i = 0; i < steps; i++) {
      const u = steps > 1 ? i / (steps - 1) : 0;
      const tRel = u * durSec;
      const vib = Math.sin(u * Math.PI * 2 * Math.max(1.5, durSec * 5.2)) * 0.14 * Math.min(1, u * 3);
      let mpeOffset = 0;
      if (pitchGlide.length > 0) {
        const relBeat = u * note.durationBeats;
        const nearest = pitchGlide.reduce((best, cur) =>
          Math.abs(cur.relBeat - relBeat) < Math.abs(best.relBeat - relBeat) ? cur : best
        );
        mpeOffset = nearest.value;
      }
      const envVal = amp * Math.sin(Math.min(1, u * 5) * (Math.PI / 2)) * Math.min(1, (1 - u) * 5 + 0.25);
      env.push(Number(Math.max(0.12, envVal).toFixed(3)));
      tracePts.push({
        tRelSec: Number(tRel.toFixed(4)),
        midiPitch: Number((note.pitch + mpeOffset + vib).toFixed(3)),
        amplitude: Number(Math.max(0.12, envVal).toFixed(3)),
      });
    }

    const hz = midiToHzWithRef(note.pitch, params.scaleConfig.referenceTuneHz, params.scaleConfig);
    return {
      id: `mblob_${note.id}_${idx}`,
      startTime: Number(startSec.toFixed(4)),
      duration: Number(durSec.toFixed(4)),
      detectedPitchHz: Number(hz.toFixed(2)),
      targetMidiNote: Math.round(note.pitch),
      centsOffset: Math.round((note.pitch - Math.round(note.pitch)) * 100),
      formantShiftSt: 0,
      vibratoScale: 1,
      driftScale: 0,
      transitionInMs: 25,
      transitionOutMs: 22,
      gainDb: Number(((amp - 0.8) * 10).toFixed(1)),
      isSibilant: false,
      voiceIndex: idx % 3,
      volumeEnvelope: env,
      pitchTracePoints: tracePts,
      timeAnchors: [],
    };
  });
}

export function createSyntheticVocalBlobs(params: {
  clipId: string;
  durationSec: number;
  scaleConfig: PitchScaleConfig;
  algorithmMode: PitchAlgorithmMode;
}): NoteBlob[] {
  const phraseOffsets =
    params.algorithmMode === 'bass_808'
      ? [0, 0, 3, 5, 7, 5, 3, 0]
      : [0, 2, 4, 7, 5, 4, 2, 0];
  const baseMidi = params.algorithmMode === 'bass_808' ? 36 : 60 + params.scaleConfig.root;
  const totalDur = Math.max(1.5, params.durationSec);
  const slotDur = totalDur / phraseOffsets.length;

  return phraseOffsets.map((stepOff, idx) => {
    const startSec = idx * slotDur;
    const isBreath = params.algorithmMode === 'melodic_vocal' && idx === 3;
    const durSec = Math.max(0.08, slotDur * (isBreath ? 0.22 : 0.88));
    const midi = baseMidi + stepOff;
    const driftBias = isBreath ? 0 : ((idx % 3) - 1) * 0.22;
    const steps = 14;
    const tracePts: PitchTracePoint[] = [];
    const env: number[] = [];

    for (let i = 0; i < steps; i++) {
      const u = i / (steps - 1);
      const tRel = u * durSec;
      const scoop = !isBreath && u < 0.2 ? -0.35 * (1 - u / 0.2) : 0;
      const vib = !isBreath ? Math.sin(u * Math.PI * 5) * 0.16 * u : 0;
      const amp = isBreath ? 0.32 * (1 - u * 0.5) : Math.sin(Math.min(1, u * 4) * (Math.PI / 2)) * (0.65 + 0.3 * Math.sin(u * Math.PI));
      env.push(Number(Math.max(0.1, amp).toFixed(3)));
      tracePts.push({
        tRelSec: Number(tRel.toFixed(4)),
        midiPitch: Number((midi + driftBias + scoop + vib).toFixed(3)),
        amplitude: Number(Math.max(0.1, amp).toFixed(3)),
      });
    }

    return {
      id: `syn_${params.clipId}_${idx}`,
      startTime: Number(startSec.toFixed(4)),
      duration: Number(durSec.toFixed(4)),
      detectedPitchHz: Number(
        midiToHzWithRef(midi + driftBias, params.scaleConfig.referenceTuneHz, params.scaleConfig).toFixed(2)
      ),
      targetMidiNote: snapMidiToPitchScale(midi, params.scaleConfig),
      centsOffset: Math.round(driftBias * 100),
      formantShiftSt: 0,
      vibratoScale: 1,
      driftScale: 0,
      transitionInMs: 28,
      transitionOutMs: 24,
      gainDb: isBreath ? -3 : 0,
      isSibilant: isBreath,
      voiceIndex: 0,
      volumeEnvelope: env,
      pitchTracePoints: tracePts,
      timeAnchors: [],
    };
  });
}

/**
 * Renders edited NoteBlobs into non-destructive PCM Float32Array[] channels for Commit / Bounce.
 * When sourceChannels are provided, applies pitch-ratio grain resampling + per-blob gainDb + formant EQ tilt
 * over each blob's [startTime, startTime + duration] window. When sourceChannels are unavailable (or MIDI track),
 * synthesizes clean formant-shaped audio ready to bounce as a timeline clip.
 */
export function renderEditedBlobsToPcmChannels(params: {
  sourceChannels?: Float32Array[] | null;
  sampleRate: number;
  durationSec: number;
  blobs: NoteBlob[];
  macros: PitchEditorMacros;
  scaleConfig: PitchScaleConfig;
  graillonFx?: GraillonVocalConfig;
}): { sampleRate: number; duration: number; channels: Float32Array[]; peaks: number[] } {
  const sr = params.sampleRate || 44100;
  const maxBlobEnd = params.blobs.reduce((m, b) => Math.max(m, b.startTime + b.duration), 0);
  const totalSec = Math.max(0.25, params.durationSec, maxBlobEnd);
  const totalSamples = Math.max(256, Math.round(totalSec * sr));

  const srcLeft = params.sourceChannels?.[0];
  const srcRight = params.sourceChannels?.[1] || srcLeft;
  const outLeft = new Float32Array(totalSamples);
  const outRight = new Float32Array(totalSamples);

  const sorted = [...params.blobs].sort((a, b) => a.startTime - b.startTime);

  if (srcLeft && srcLeft.length > 0) {
    // Copy baseline dry audio first at reduced bleed so silences/gaps stay intact
    for (let i = 0; i < Math.min(totalSamples, srcLeft.length); i++) {
      outLeft[i] = srcLeft[i];
      outRight[i] = srcRight ? srcRight[i] : srcLeft[i];
    }

    for (let bIdx = 0; bIdx < sorted.length; bIdx++) {
      const blob = sorted[bIdx];
      const trace = evaluateBlobEffectiveTrace(
        blob,
        bIdx > 0 ? sorted[bIdx - 1] : null,
        bIdx < sorted.length - 1 ? sorted[bIdx + 1] : null,
        params.macros,
        params.scaleConfig
      );
      const detectedMidi = hzToMidiWithRef(blob.detectedPitchHz, params.scaleConfig.referenceTuneHz);
      const startSample = Math.max(0, Math.floor(blob.startTime * sr));
      const endSample = Math.min(totalSamples, Math.ceil((blob.startTime + blob.duration) * sr));
      const segLen = Math.max(1, endSample - startSample);
      const gainLin = Math.pow(10, Math.max(-24, Math.min(18, blob.gainDb || 0)) / 20);
      const formantRatio = Math.pow(2, (blob.formantShiftSt || 0) / 12);
      const crossfadeSamples = Math.min(Math.floor(segLen * 0.15), Math.round(0.012 * sr));

      let readPhase = startSample + (blob.internalSlipSec || 0) * sr;
      for (let i = 0; i < segLen; i++) {
        const outPos = startSample + i;
        const u = segLen > 1 ? i / (segLen - 1) : 0;
        const traceIdx = Math.min(trace.length - 1, Math.max(0, Math.floor(u * (trace.length - 1))));
        const effMidi = trace[traceIdx]?.midiPitch ?? detectedMidi;
        const pitchRatio = blob.isSibilant ? 1 : Math.pow(2, (effMidi - detectedMidi) / 12);

        const clampedRead = Math.max(0, Math.min(srcLeft.length - 2, readPhase));
        const r0 = Math.floor(clampedRead);
        const frac = clampedRead - r0;
        const sL = srcLeft[r0] + (srcLeft[r0 + 1] - srcLeft[r0]) * frac;
        const sR = srcRight ? srcRight[r0] + (srcRight[r0 + 1] - srcRight[r0]) * frac : sL;

        // Subtle formant brightness tilt approximation
        const formantTilt = 1 + (formantRatio - 1) * 0.18;
        const envIn = i < crossfadeSamples ? i / Math.max(1, crossfadeSamples) : 1;
        const envOut = segLen - 1 - i < crossfadeSamples ? (segLen - 1 - i) / Math.max(1, crossfadeSamples) : 1;
        const blend = Math.min(envIn, envOut);

        const wetL = Math.max(-0.98, Math.min(0.98, sL * gainLin * formantTilt));
        const wetR = Math.max(-0.98, Math.min(0.98, sR * gainLin * formantTilt));
        outLeft[outPos] = outLeft[outPos] * (1 - blend) + wetL * blend;
        outRight[outPos] = outRight[outPos] * (1 - blend) + wetR * blend;

        readPhase += pitchRatio;
      }
    }
  } else {
    // Synthesize harmonic formant voice directly from NoteBlobs
    let phase = 0;
    for (let bIdx = 0; bIdx < sorted.length; bIdx++) {
      const blob = sorted[bIdx];
      const trace = evaluateBlobEffectiveTrace(
        blob,
        bIdx > 0 ? sorted[bIdx - 1] : null,
        bIdx < sorted.length - 1 ? sorted[bIdx + 1] : null,
        params.macros,
        params.scaleConfig
      );
      const startSample = Math.max(0, Math.floor(blob.startTime * sr));
      const endSample = Math.min(totalSamples, Math.ceil((blob.startTime + blob.duration) * sr));
      const segLen = Math.max(1, endSample - startSample);
      const gainLin = Math.pow(10, Math.max(-24, Math.min(18, blob.gainDb || 0)) / 20);
      const formantScale = Math.pow(2, (blob.formantShiftSt || 0) / 12);

      for (let i = 0; i < segLen; i++) {
        const u = segLen > 1 ? i / (segLen - 1) : 0;
        const traceIdx = Math.min(trace.length - 1, Math.max(0, Math.floor(u * (trace.length - 1))));
        const effMidi = trace[traceIdx]?.midiPitch ?? blob.targetMidiNote;
        const freq = midiToHzWithRef(effMidi, params.scaleConfig.referenceTuneHz, params.scaleConfig);
        phase += (2 * Math.PI * freq) / sr;
        const fade = Math.min(1, u * 12) * Math.min(1, (1 - u) * 12);
        let sample = 0;
        if (blob.isSibilant) {
          sample = (Math.sin(i * 1.93) * 0.5 + Math.cos(i * 3.17) * 0.5) * 0.14 * fade * gainLin;
        } else {
          const h1 = Math.sin(phase);
          const h2 = Math.sin(phase * 2 * Math.min(1.3, Math.max(0.75, formantScale))) * 0.42;
          const h3 = Math.sin(phase * 3) * 0.18;
          sample = (h1 + h2 + h3) * 0.34 * fade * gainLin;
        }
        const outPos = startSample + i;
        outLeft[outPos] = Math.max(-0.98, Math.min(0.98, outLeft[outPos] + sample));
        outRight[outPos] = Math.max(-0.98, Math.min(0.98, outRight[outPos] + sample));
      }
    }
  }

  const finalChannels =
    params.graillonFx && params.graillonFx.enabled
      ? processGraillonPcmChannels({
          channels: [outLeft, outRight],
          sampleRate: sr,
          config: params.graillonFx,
          blobs: sorted,
          macros: params.macros,
          scaleConfig: params.scaleConfig,
        })
      : [outLeft, outRight];

  const finalL = finalChannels[0] || outLeft;
  const finalR = finalChannels[1] || finalL;

  // Extract 128 visual waveform peaks for AudioClipData
  const peakCount = 128;
  const peaks: number[] = [];
  const binSize = Math.max(1, Math.floor(totalSamples / peakCount));
  for (let p = 0; p < peakCount; p++) {
    const start = p * binSize;
    let peak = 0;
    for (let k = start; k < Math.min(totalSamples, start + binSize); k++) {
      const v = Math.abs(finalL[k]);
      if (v > peak) peak = v;
    }
    peaks.push(Number(Math.min(1, peak).toFixed(4)));
  }

  return {
    sampleRate: sr,
    duration: totalSec,
    channels: [finalL, finalR],
    peaks,
  };
}
