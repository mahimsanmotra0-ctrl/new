import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeMidiNotesToNoteBlobs,
  analyzePcmToNoteBlobs,
  inferAlgorithmForTrackName,
  renderEditedBlobsToPcmChannels,
} from './pitchDetection';
import {
  createDefaultPitchScaleConfig,
  DEFAULT_PITCH_MACROS,
} from './pitchEditorMath';

function synthesizeTestSineBuffer(freqHz: number, durationSec: number, sampleRate = 22050): Float32Array {
  const len = Math.floor(durationSec * sampleRate);
  const buf = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const t = i / sampleRate;
    const env = Math.min(1, t * 25) * Math.min(1, (durationSec - t) * 25);
    buf[i] = Math.sin(2 * Math.PI * freqHz * t) * 0.55 * env;
  }
  return buf;
}

test('analyzePcmToNoteBlobs accurately detects 440Hz A4 pitch and builds NoteBlobs', () => {
  const sr = 22050;
  const pcm = synthesizeTestSineBuffer(440, 0.7, sr);
  const scaleCfg = createDefaultPitchScaleConfig(0, 'chromatic');
  const blobs = analyzePcmToNoteBlobs({
    channels: [pcm],
    sampleRate: sr,
    algorithmMode: 'melodic_vocal',
    scaleConfig: scaleCfg,
    clipId: 'test_a4',
  });

  assert.ok(blobs.length >= 1);
  const melodic = blobs.find((b) => !b.isSibilant);
  assert.ok(melodic, 'expected voiced melodic blob');
  assert.equal(melodic!.targetMidiNote, 69); // A4
  assert.ok(Math.abs(melodic!.detectedPitchHz - 440) < 10);
  assert.ok(melodic!.pitchTracePoints.length >= 4);
});

test('analyzePcmToNoteBlobs classifies high-ZCR unvoiced burst as sibilant', () => {
  const sr = 22050;
  const len = Math.floor(0.45 * sr);
  const noise = new Float32Array(len);
  // Deterministic alternating high-frequency burst
  for (let i = 0; i < len; i++) {
    noise[i] = (i % 2 === 0 ? 1 : -1) * 0.28 * Math.sin(i * 0.37);
  }
  const scaleCfg = createDefaultPitchScaleConfig(0, 'major');
  const blobs = analyzePcmToNoteBlobs({
    channels: [noise],
    sampleRate: sr,
    algorithmMode: 'melodic_vocal',
    scaleConfig: scaleCfg,
    clipId: 'test_sib',
  });
  assert.ok(blobs.length >= 1);
  assert.equal(blobs.some((b) => b.isSibilant), true);
});

test('analyzeMidiNotesToNoteBlobs and renderEditedBlobsToPcmChannels preserve duration and valid PCM output', () => {
  const scaleCfg = createDefaultPitchScaleConfig(0, 'major');
  const blobs = analyzeMidiNotesToNoteBlobs({
    notes: [
      { id: 'n1', pitch: 60, startBeat: 0, durationBeats: 1, velocity: 100 },
      { id: 'n2', pitch: 64, startBeat: 1, durationBeats: 1, velocity: 110 },
    ],
    bpm: 120,
    scaleConfig: scaleCfg,
  });
  assert.equal(blobs.length, 2);
  assert.equal(blobs[0].targetMidiNote, 60);
  assert.equal(blobs[1].targetMidiNote, 64);

  const edited = blobs.map((b) => ({ ...b, targetMidiNote: b.targetMidiNote + 2, gainDb: 3 }));
  const rendered = renderEditedBlobsToPcmChannels({
    sourceChannels: null,
    sampleRate: 22050,
    durationSec: 1.0,
    blobs: edited,
    macros: DEFAULT_PITCH_MACROS,
    scaleConfig: scaleCfg,
  });

  assert.equal(rendered.channels.length, 2);
  assert.ok(rendered.channels[0].length >= 22050);
  assert.equal(rendered.peaks.length, 128);
  const maxPeak = Math.max(...rendered.peaks);
  assert.ok(maxPeak > 0.05 && maxPeak <= 1.0);
});

test('inferAlgorithmForTrackName maps vocal, 808/bass, guitar/piano, and drums sensibly', () => {
  assert.equal(inferAlgorithmForTrackName('Lead Vocal', 'vocal'), 'melodic_vocal');
  assert.equal(inferAlgorithmForTrackName('808 Sub', 'bass'), 'bass_808');
  assert.equal(inferAlgorithmForTrackName('Acoustic Guitar', 'guitar'), 'polyphonic_dna');
  assert.equal(inferAlgorithmForTrackName('Snare Tom', 'drums'), 'percussive_drop');
});

test('TD-PSOLA renderEditedBlobsToPcmChannels shifts pitch up +7 semitones while preserving exact clip duration', () => {
  const sr = 22050;
  const durSec = 0.65;
  const len = Math.round(durSec * sr);
  const harmonicWave = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const env = Math.min(1, t * 30) * Math.min(1, (durSec - t) * 30);
    harmonicWave[i] =
      (Math.sin(2 * Math.PI * 220 * t) + 0.45 * Math.sin(2 * Math.PI * 440 * t)) * 0.4 * env;
  }

  const scaleCfg = createDefaultPitchScaleConfig(0, 'chromatic');
  const blobs = analyzePcmToNoteBlobs({
    channels: [harmonicWave],
    sampleRate: sr,
    algorithmMode: 'melodic_vocal',
    scaleConfig: scaleCfg,
    clipId: 'test_psola',
  });
  assert.ok(blobs.length >= 1);

  // Shift +7 semitones (A3 57 -> E4 64 = ~329.63 Hz)
  const shifted = blobs.map((b) =>
    b.isSibilant ? b : { ...b, targetMidiNote: 64, centsOffset: 0 }
  );
  const rendered = renderEditedBlobsToPcmChannels({
    sourceChannels: [harmonicWave],
    sampleRate: sr,
    durationSec: durSec,
    blobs: shifted,
    macros: { ...DEFAULT_PITCH_MACROS, pitchCenter: 100, formantPreserve: true },
    scaleConfig: scaleCfg,
  });

  assert.equal(rendered.channels[0].length, harmonicWave.length);
  const reAnalyzed = analyzePcmToNoteBlobs({
    channels: rendered.channels,
    sampleRate: sr,
    algorithmMode: 'melodic_vocal',
    scaleConfig: scaleCfg,
    clipId: 'test_psola_out',
  });
  const mainOut = reAnalyzed.find((b) => !b.isSibilant);
  assert.ok(mainOut, 'expected pitched melodic output after TD-PSOLA shift');
  assert.ok(
    Math.abs(mainOut!.detectedPitchHz - 329.63) < 25,
    `expected shifted pitch near 329.63Hz, got ${mainOut!.detectedPitchHz}`
  );
});

test('renderEditedBlobsToPcmChannels applies breathGainDb and deEssAmount selectively to sibilant blobs', () => {
  const sr = 22050;
  const durSec = 0.5;
  const len = Math.floor(durSec * sr);
  const sibWave = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    sibWave[i] = Math.sin(2 * Math.PI * 5800 * (i / sr)) * 0.5;
  }

  const scaleCfg = createDefaultPitchScaleConfig(0, 'chromatic');
  const sibBlob = {
    id: 'sib1',
    startTime: 0.05,
    duration: 0.35,
    detectedPitchHz: 440,
    targetMidiNote: 69,
    centsOffset: 0,
    formantShiftSt: 0,
    vibratoScale: 1,
    driftScale: 0,
    transitionInMs: 20,
    transitionOutMs: 20,
    gainDb: 0,
    isSibilant: true,
    volumeEnvelope: [0.6, 0.8, 0.6],
    pitchTracePoints: [],
    timeAnchors: [],
  };

  const dryRendered = renderEditedBlobsToPcmChannels({
    sourceChannels: [sibWave],
    sampleRate: sr,
    durationSec: durSec,
    blobs: [sibBlob],
    macros: { ...DEFAULT_PITCH_MACROS, deEssAmount: 0, breathGainDb: 0 },
    scaleConfig: scaleCfg,
  });
  const cleanedRendered = renderEditedBlobsToPcmChannels({
    sourceChannels: [sibWave],
    sampleRate: sr,
    durationSec: durSec,
    blobs: [sibBlob],
    macros: { ...DEFAULT_PITCH_MACROS, deEssAmount: 100, breathGainDb: -12 },
    scaleConfig: scaleCfg,
  });

  const calcRms = (arr: Float32Array) => {
    let s = 0;
    for (let i = Math.floor(0.1 * sr); i < Math.floor(0.35 * sr); i++) s += arr[i] * arr[i];
    return Math.sqrt(s / (0.25 * sr));
  };
  const dryRms = calcRms(dryRendered.channels[0]);
  const cleanRms = calcRms(cleanedRendered.channels[0]);
  assert.ok(cleanRms < dryRms * 0.25, `expected strong sibilant attenuation, dry=${dryRms} clean=${cleanRms}`);
});

