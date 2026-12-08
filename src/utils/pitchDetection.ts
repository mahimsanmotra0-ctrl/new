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
import { readCubicSample } from './pitchMotionMath';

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
  const maxLag = Math.min(Math.floor(n * 0.58), Math.floor(sampleRate / Math.max(25, minHz)));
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

  const threshold = 0.20;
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

  if (chosenLag <= minLag || minVal > 0.62) {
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
  // 10ms hop (100 fps) for crisp onset boundaries, sibilance isolation, and vibrato fidelity
  const hopSize = Math.max(128, Math.round(sampleRate * 0.01));

  const hann = new Float32Array(frameSize);
  for (let i = 0; i < frameSize; i++) {
    hann[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / Math.max(1, frameSize - 1));
  }

  const frames: FrameAnalysis[] = [];
  const frameBuf = new Float32Array(frameSize);

  let maxRms = 1e-6;
  for (let start = 0; start + frameSize <= mono.length; start += hopSize) {
    let sumSq = 0;
    let sumAbs = 0;
    let zcrCount = 0;
    let hfEnergy = 0;
    let prev = mono[start];
    for (let i = 0; i < frameSize; i++) {
      const s = mono[start + i];
      frameBuf[i] = s * (0.35 + 0.65 * hann[i]);
      sumSq += s * s;
      sumAbs += Math.abs(s);
      if ((s >= 0 && prev < 0) || (s < 0 && prev >= 0)) zcrCount++;
      hfEnergy += Math.abs(s - prev);
      prev = s;
    }
    const rms = Math.sqrt(sumSq / frameSize);
    if (rms > maxRms) maxRms = rms;
    const zcrRate = zcrCount / frameSize;
    // Normalized first-difference / L1 amplitude ratio (~0..2 independent of input gain)
    const hfRatio = hfEnergy / (sumAbs + 1e-6);

    const yin = estimateYinF0(frameBuf, sampleRate, minHz, maxHz);
    const isSibilant =
      algorithmMode !== 'bass_808' &&
      rms > 0.006 &&
      (zcrRate > 0.24 || hfRatio > 0.72 || (yin.confidence < 0.30 && hfRatio > 0.36));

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
  const silenceGate = Math.max(0.0035, maxRms * 0.05);

  // De-glitch single-frame (10ms) isolated sibilant flips and octave spikes inside voiced phrases
  for (let i = 1; i < frames.length - 1; i++) {
    const prev = frames[i - 1];
    const cur = frames[i];
    const next = frames[i + 1];
    if (prev.rms >= silenceGate && next.rms >= silenceGate) {
      if (prev.isSibilant === next.isSibilant && cur.isSibilant !== prev.isSibilant) {
        cur.isSibilant = prev.isSibilant;
      }
      if (!cur.isSibilant && cur.f0Hz > 0 && prev.f0Hz > 0 && next.f0Hz > 0) {
        const mPrev = hzToMidiWithRef(prev.f0Hz, scaleConfig.referenceTuneHz);
        const mCur = hzToMidiWithRef(cur.f0Hz, scaleConfig.referenceTuneHz);
        const mNext = hzToMidiWithRef(next.f0Hz, scaleConfig.referenceTuneHz);
        const neighborMid = (mPrev + mNext) * 0.5;
        if (Math.abs(mPrev - mNext) < 2.2 && Math.abs(mCur - neighborMid) > 7.5) {
          // Correct isolated octave error toward neighbor trajectory
          const octaveStep = Math.round((neighborMid - mCur) / 12) * 12;
          if (octaveStep !== 0) {
            cur.f0Hz = midiToHzWithRef(mCur + octaveStep, scaleConfig.referenceTuneHz, scaleConfig);
          } else {
            cur.f0Hz = midiToHzWithRef(neighborMid, scaleConfig.referenceTuneHz, scaleConfig);
          }
        }
      }
    }
  }

  // Segment active frames into NoteBlobs based on pitch jumps (> 0.85 st), sibilant transitions, or silence dips
  const blobs: NoteBlob[] = [];
  let curFrames: FrameAnalysis[] = [];
  let curSibilant = false;
  let lastValidMidi = 60;

  const flushSegment = () => {
    if (curFrames.length < 3) {
      curFrames = [];
      return;
    }
    const segStart = curFrames[0].timeSec;
    const segEnd = Math.min(durationSec, curFrames[curFrames.length - 1].timeSec + hopSize / sampleRate);
    const segDur = Math.max(0.04, segEnd - segStart);

    const voicedMidis = curFrames
      .filter((f) => f.f0Hz > 0)
      .map((f) => hzToMidiWithRef(f.f0Hz, scaleConfig.referenceTuneHz));

    // Median-robust pitch center to reject transient onset scoop outliers
    let meanMidi = lastValidMidi;
    if (voicedMidis.length > 0) {
      const sortedM = [...voicedMidis].sort((a, b) => a - b);
      const q1 = Math.floor(sortedM.length * 0.2);
      const q3 = Math.max(q1 + 1, Math.ceil(sortedM.length * 0.8));
      const trimmed = sortedM.slice(q1, q3);
      meanMidi = trimmed.reduce((s, m) => s + m, 0) / trimmed.length;
    }

    const clampedMidi = Math.max(18, Math.min(102, meanMidi));
    const targetMidi = curSibilant
      ? Math.round(clampedMidi)
      : scaleConfig.scaleSnap
      ? snapMidiToPitchScale(clampedMidi, scaleConfig)
      : Math.round(clampedMidi);

    const detectedHz = midiToHzWithRef(clampedMidi, scaleConfig.referenceTuneHz, scaleConfig);
    const centsOffset = curSibilant ? 0 : Math.round((clampedMidi - targetMidi) * 100);
    const avgConf = curFrames.reduce((s, f) => s + f.confidence, 0) / curFrames.length;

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
      classificationConfidence: Number(Math.max(0.1, Math.min(1, curSibilant ? 1 - avgConf : avgConf)).toFixed(2)),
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
        if (midiList.length < 3) return;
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
          classificationConfidence: 0.78,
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
      curFrames.length >= 3 &&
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
 * Piecewise-linear time warp mapping output blob-relative time [0 .. blob.duration]
 * to source time [0 .. blob.duration] via blob.timeAnchors + internalSlipSec.
 */
function mapBlobOutputTimeToSourceSec(blob: NoteBlob, tRelOutSec: number): number {
  const dur = Math.max(1e-4, blob.duration);
  const clampedOut = Math.max(0, Math.min(dur, tRelOutSec));
  const slip = blob.internalSlipSec || 0;
  if (!blob.timeAnchors || blob.timeAnchors.length === 0) {
    return clampedOut + slip;
  }

  const anchors = [...blob.timeAnchors]
    .map((a) => ({
      outT: Math.max(0.001, Math.min(dur - 0.001, a.targetTimeSec - blob.startTime)),
      srcT: Math.max(0.001, Math.min(dur - 0.001, a.relNorm * dur)),
    }))
    .sort((a, b) => a.outT - b.outT);

  const nodes = [{ outT: 0, srcT: 0 }, ...anchors, { outT: dur, srcT: dur }];
  for (let i = 0; i < nodes.length - 1; i++) {
    const a = nodes[i];
    const b = nodes[i + 1];
    if (clampedOut >= a.outT && clampedOut <= b.outT) {
      const span = Math.max(1e-6, b.outT - a.outT);
      const u = (clampedOut - a.outT) / span;
      return a.srcT + (b.srcT - a.srcT) * u + slip;
    }
  }
  return clampedOut + slip;
}

/**
 * Computes Biquad peaking EQ coefficients for de-essing (attenuating 4.5-8.5 kHz) or formant sheen.
 */
function applyBiquadPeakingInPlace(
  left: Float32Array,
  right: Float32Array,
  startIdx: number,
  endIdx: number,
  sr: number,
  centerHz: number,
  q: number,
  gainDb: number
) {
  if (Math.abs(gainDb) < 0.15 || endIdx <= startIdx + 4) return;
  const A = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * Math.min(sr * 0.45, Math.max(40, centerHz))) / sr;
  const alpha = Math.sin(w0) / (2 * Math.max(0.3, q));
  const cosW0 = Math.cos(w0);

  const b0 = 1 + alpha * A;
  const b1 = -2 * cosW0;
  const b2 = 1 - alpha * A;
  const a0 = 1 + alpha / A;
  const a1 = -2 * cosW0;
  const a2 = 1 - alpha / A;

  const nb0 = b0 / a0;
  const nb1 = b1 / a0;
  const nb2 = b2 / a0;
  const na1 = a1 / a0;
  const na2 = a2 / a0;

  let lx1 = 0, lx2 = 0, ly1 = 0, ly2 = 0;
  let rx1 = 0, rx2 = 0, ry1 = 0, ry2 = 0;

  for (let i = startIdx; i < endIdx; i++) {
    const xl = left[i];
    const yl = nb0 * xl + nb1 * lx1 + nb2 * lx2 - na1 * ly1 - na2 * ly2;
    lx2 = lx1; lx1 = xl; ly2 = ly1; ly1 = yl;
    left[i] = Math.max(-0.98, Math.min(0.98, yl));

    const xr = right[i];
    const yr = nb0 * xr + nb1 * rx1 + nb2 * rx2 - na1 * ry1 - na2 * ry2;
    rx2 = rx1; rx1 = xr; ry2 = ry1; ry1 = yr;
    right[i] = Math.max(-0.98, Math.min(0.98, yr));
  }
}

/**
 * Finds local glottal-pulse / waveform peak analysis marks spaced near nominal input period `periodSamples`.
 */
function findAnalysisPeriodMarks(
  src: Float32Array,
  startSample: number,
  endSample: number,
  periodSamples: number
): number[] {
  const marks: number[] = [];
  const safePeriod = Math.max(24, Math.min(1800, periodSamples));
  const searchRadius = Math.max(4, Math.floor(safePeriod * 0.28));
  let cur = Math.max(0, startSample);
  const limit = Math.min(src.length - 1, endSample);

  while (cur <= limit) {
    let bestIdx = Math.round(cur);
    let bestScore = -1;
    const lo = Math.max(0, bestIdx - searchRadius);
    const hi = Math.min(src.length - 1, bestIdx + searchRadius);
    for (let j = lo; j <= hi; j++) {
      // Favor positive local maxima / glottal excitation energy
      const val = src[j];
      if (val > bestScore) {
        bestScore = val;
        bestIdx = j;
      }
    }
    marks.push(bestIdx);
    cur = bestIdx + safePeriod;
  }
  if (marks.length === 0) {
    marks.push(Math.max(0, Math.min(src.length - 1, Math.round(startSample))));
  }
  return marks;
}

/**
 * Renders edited NoteBlobs into non-destructive PCM Float32Array[] channels for Live Preview & Commit / Bounce.
 * Uses pitch-synchronous TD-PSOLA grain overlap-add with 4-point Catmull-Rom cubic interpolation,
 * piecewise time-anchor warping, formant preservation/shift, global De-Ess biquad, and Breath gain trim.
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
  const formantPreserve = params.macros.formantPreserve !== false;
  const breathGainLin = Math.pow(10, Math.max(-24, Math.min(12, params.macros.breathGainDb || 0)) / 20);
  const deEssDb = -((Math.max(0, Math.min(100, params.macros.deEssAmount || 0)) / 100) * 14.5);

  if (srcLeft && srcLeft.length > 0) {
    // Baseline dry audio preserves breaths, room tone, and unedited gaps intact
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
      const detectedHz = Math.max(35, Math.min(1800, blob.detectedPitchHz || 180));
      const detectedMidi = hzToMidiWithRef(detectedHz, params.scaleConfig.referenceTuneHz);
      const startSample = Math.max(0, Math.floor(blob.startTime * sr));
      const endSample = Math.min(totalSamples, Math.ceil((blob.startTime + blob.duration) * sr));
      const segLen = Math.max(1, endSample - startSample);

      const blobGainLin = Math.pow(10, Math.max(-24, Math.min(18, blob.gainDb || 0)) / 20);
      const effectiveGainLin = blob.isSibilant ? blobGainLin * breathGainLin : blobGainLin;
      const crossfadeSamples = Math.min(Math.floor(segLen * 0.2), Math.round(0.012 * sr));

      // Fast transparent pass-through when blob pitch, timing, and formant are untouched
      const maxTraceDevSt = trace.reduce((m, pt) => Math.max(m, Math.abs(pt.midiPitch - detectedMidi)), 0);
      const hasTimeWarp = (blob.timeAnchors && blob.timeAnchors.length > 0) || Math.abs(blob.internalSlipSec || 0) > 1e-4;
      const hasFormantShift = Math.abs(blob.formantShiftSt || 0) > 0.05;

      const wetL = new Float32Array(segLen);
      const wetR = new Float32Array(segLen);

      if (blob.isSibilant || (maxTraceDevSt < 0.04 && !hasTimeWarp && !hasFormantShift)) {
        for (let i = 0; i < segLen; i++) {
          const outTimeRel = i / sr;
          const srcRel = mapBlobOutputTimeToSourceSec(blob, outTimeRel);
          const readIdx = blob.startTime * sr + srcRel * sr;
          wetL[i] = readCubicSample(srcLeft, readIdx) * effectiveGainLin;
          wetR[i] = (srcRight ? readCubicSample(srcRight, readIdx) : wetL[i] / Math.max(1e-6, effectiveGainLin)) * effectiveGainLin;
        }
        if (blob.isSibilant && Math.abs(deEssDb) > 0.15) {
          applyBiquadPeakingInPlace(wetL, wetR, 0, segLen, sr, 5800, 1.35, deEssDb);
        }
      } else {
        // Pitch-Synchronous TD-PSOLA synthesis preserving duration + time-anchors + formants
        const srcWinStart = Math.max(0, startSample + Math.round((blob.internalSlipSec || 0) * sr) - Math.round(0.04 * sr));
        const srcWinEnd = Math.min(srcLeft.length - 1, endSample + Math.round((blob.internalSlipSec || 0) * sr) + Math.round(0.04 * sr));
        const pIn = sr / detectedHz;
        const analysisMarks = findAnalysisPeriodMarks(srcLeft, srcWinStart, srcWinEnd, pIn);

        const weightSum = new Float32Array(segLen);
        const formantShiftRatio = Math.pow(2, (blob.formantShiftSt || 0) / 12);

        let synPos = 0;
        let markCursor = 0;
        const safeLoopGuard = Math.max(16, Math.ceil(segLen / 16) + 8);
        let guard = 0;

        while (synPos < segLen && guard++ < safeLoopGuard) {
          const u = segLen > 1 ? synPos / (segLen - 1) : 0;
          const traceIdx = Math.min(trace.length - 1, Math.max(0, Math.floor(u * (trace.length - 1))));
          const effMidi = trace[traceIdx]?.midiPitch ?? detectedMidi;
          const targetHz = Math.max(35, Math.min(2000, midiToHzWithRef(effMidi, params.scaleConfig.referenceTuneHz, params.scaleConfig)));
          const pOut = sr / targetHz;
          const pitchRatio = targetHz / detectedHz;

          const tOutRel = synPos / sr;
          const desiredSrcSample = blob.startTime * sr + mapBlobOutputTimeToSourceSec(blob, tOutRel) * sr;

          // Advance cursor to nearest analysis glottal mark to preserve phase coherence
          while (
            markCursor + 1 < analysisMarks.length &&
            Math.abs(analysisMarks[markCursor + 1] - desiredSrcSample) <= Math.abs(analysisMarks[markCursor] - desiredSrcSample)
          ) {
            markCursor++;
          }
          const ta = analysisMarks[markCursor] ?? desiredSrcSample;

          const halfW = Math.max(36, Math.min(1400, Math.round(Math.max(pIn, pOut) * 1.05)));
          const grainReadRate = (formantPreserve ? 1 : pitchRatio) * formantShiftRatio;
          const synCenter = Math.round(synPos);

          for (let k = -halfW; k <= halfW; k++) {
            const outIdx = synCenter + k;
            if (outIdx < 0 || outIdx >= segLen) continue;
            // Raised cosine Hann window over [-halfW .. +halfW]
            const win = 0.5 * (1 + Math.cos((Math.PI * k) / halfW));
            const readPos = ta + k * grainReadRate;
            const sL = readCubicSample(srcLeft, readPos);
            const sR = srcRight ? readCubicSample(srcRight, readPos) : sL;
            wetL[outIdx] += sL * win;
            wetR[outIdx] += sR * win;
            weightSum[outIdx] += win;
          }

          synPos += Math.max(12, Math.min(1800, pOut));
        }

        for (let i = 0; i < segLen; i++) {
          const w = weightSum[i];
          if (w > 1e-4) {
            wetL[i] = (wetL[i] / w) * effectiveGainLin;
            wetR[i] = (wetR[i] / w) * effectiveGainLin;
          } else {
            const fbPos = blob.startTime * sr + mapBlobOutputTimeToSourceSec(blob, i / sr) * sr;
            wetL[i] = readCubicSample(srcLeft, fbPos) * effectiveGainLin;
            wetR[i] = (srcRight ? readCubicSample(srcRight, fbPos) : wetL[i]) * effectiveGainLin;
          }
        }
      }

      for (let i = 0; i < segLen; i++) {
        const outPos = startSample + i;
        const envIn = i < crossfadeSamples ? i / Math.max(1, crossfadeSamples) : 1;
        const envOut = segLen - 1 - i < crossfadeSamples ? (segLen - 1 - i) / Math.max(1, crossfadeSamples) : 1;
        const blend = Math.min(envIn, envOut);

        outLeft[outPos] = Math.max(-0.98, Math.min(0.98, outLeft[outPos] * (1 - blend) + wetL[i] * blend));
        outRight[outPos] = Math.max(-0.98, Math.min(0.98, outRight[outPos] * (1 - blend) + wetR[i] * blend));
      }
    }
  } else {
    // Synthesize harmonic formant voice directly from NoteBlobs (for MIDI / synthetic tracks)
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
      const baseGainLin = Math.pow(10, Math.max(-24, Math.min(18, blob.gainDb || 0)) / 20);
      const gainLin = blob.isSibilant ? baseGainLin * breathGainLin : baseGainLin;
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
          const deEssLin = Math.pow(10, deEssDb / 20);
          sample = (Math.sin(i * 1.93) * 0.5 + Math.cos(i * 3.17) * 0.5) * 0.14 * fade * gainLin * deEssLin;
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
