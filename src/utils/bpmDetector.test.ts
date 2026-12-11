import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeClipWarpPlaybackRate,
  computeWarpedClipDurationBeats,
  detectBpmFromPcmChannels,
  foldTempoIntoMusicalRange,
  rescaleTracksForBpmChange,
} from './bpmDetector';
import type { Track } from '../types/daw';

function synthesizeClickTrack(bpm: number, durationSec: number, sampleRate: number = 44100): Float32Array {
  const totalSamples = Math.floor(durationSec * sampleRate);
  const buf = new Float32Array(totalSamples);
  const beatIntervalSec = 60 / bpm;
  const clickLen = Math.floor(sampleRate * 0.035);

  for (let beat = 0; beat * beatIntervalSec < durationSec; beat++) {
    const startIdx = Math.floor(beat * beatIntervalSec * sampleRate);
    const amp = beat % 4 === 0 ? 0.95 : 0.65;
    for (let i = 0; i < clickLen && startIdx + i < totalSamples; i++) {
      const env = Math.exp(-i / (sampleRate * 0.007));
      buf[startIdx + i] += amp * env * Math.sin((2 * Math.PI * 140 * i) / sampleRate);
    }
  }
  return buf;
}

test('detectBpmFromPcmChannels identifies 120 BPM, 128 BPM, 92 BPM, and 140 BPM pulse trains accurately', () => {
  for (const targetBpm of [92, 120, 128, 140]) {
    const pcm = synthesizeClickTrack(targetBpm, 8.0, 44100);
    const res = detectBpmFromPcmChannels([pcm], 44100);
    assert.ok(
      Math.abs(res.bpm - targetBpm) <= 1.5,
      `Expected ~${targetBpm} BPM, got ${res.bpm} BPM (confidence=${res.confidence})`
    );
    assert.ok(res.confidence > 0.25, `Expected solid confidence for ${targetBpm} BPM, got ${res.confidence}`);
    assert.equal(res.reliable, true);
  }
});

test('detectBpmFromPcmChannels handles silence gracefully without NaN', () => {
  const silence = new Float32Array(44100 * 2);
  const res = detectBpmFromPcmChannels([silence], 44100);
  assert.equal(res.bpm, 120);
  assert.equal(res.confidence, 0);
  assert.equal(res.reliable, false);
});

test('foldTempoIntoMusicalRange folds half-time and double-time values into [70..175]', () => {
  assert.equal(foldTempoIntoMusicalRange(64), 128);
  assert.equal(foldTempoIntoMusicalRange(260), 130);
  assert.equal(foldTempoIntoMusicalRange(95), 95);
});

test('computeClipWarpPlaybackRate and computeWarpedClipDurationBeats preserve grid alignment', () => {
  assert.equal(computeClipWarpPlaybackRate(100, 125, true), 1.25);
  assert.equal(computeClipWarpPlaybackRate(100, 125, false), 1);

  // 2.4s loop at 100 BPM = exact 4.0 beats; when warped, its timeline beat span stays 4.0 beats even at 125 project BPM
  const beatsWarped = computeWarpedClipDurationBeats({
    rawDurationSeconds: 2.4,
    sourceBpm: 100,
    projectBpm: 125,
    warpToProjectBpm: true,
  });
  assert.equal(beatsWarped, 4);

  const beatsUnwarped = computeWarpedClipDurationBeats({
    rawDurationSeconds: 2.4,
    sourceBpm: 100,
    projectBpm: 125,
    warpToProjectBpm: false,
  });
  assert.equal(beatsUnwarped, 5);
});

const DEFAULT_TEST_FX: Track['fx'] = {
  filterCutoff: 18000,
  reverbMix: 0,
  delayMix: 0,
  delayTime: 0.375,
  delayFeedback: 0.4,
  resonance: 1,
  highpassHz: 20,
  lowShelfGainDb: 0,
  highShelfGainDb: 0,
  drive: 0,
  compression: 0,
  chorus: 0,
};

test('rescaleTracksForBpmChange updates unwarped & looped audio clip lengths proportionally while keeping warped audio and MIDI locked to grid', () => {
  const tracks: Track[] = [
    {
      id: 't_unwarped',
      name: 'One-Shot / Unwarped',
      type: 'audio',
      color: '#57d99f',
      volume: 0.9,
      pan: 0,
      mute: false,
      solo: false,
      instrumentType: 'sampler',
      waveform: 'sine',
      attack: 0.01,
      release: 0.1,
      fx: { ...DEFAULT_TEST_FX },
      notes: [],
      sampleBufferId: 'buf_2s',
      sampleDurationSeconds: 2.0,
      audioClips: [
        {
          id: 'c_unwarped',
          name: '2s Sample',
          bufferId: 'buf_2s',
          startBeat: 0,
          durationBeats: 4, // 2.0s @ 120 BPM
          trimStart: 0,
          trimEnd: 1,
          fadeInBeats: 0.5,
          fadeOutBeats: 0.5,
          warpToProjectBpm: false,
          peaks: [],
        },
        {
          id: 'c_looped',
          name: 'Looped Unwarped',
          bufferId: 'buf_2s',
          startBeat: 8,
          durationBeats: 8, // 2 cycles of 4 beats @ 120 BPM
          sourceDurationBeats: 4,
          trimStart: 0,
          trimEnd: 1,
          warpToProjectBpm: false,
          peaks: [],
        },
      ],
    },
    {
      id: 't_warped',
      name: 'Warped Loop',
      type: 'audio',
      color: '#38bdf8',
      volume: 0.9,
      pan: 0,
      mute: false,
      solo: false,
      instrumentType: 'sampler',
      waveform: 'sine',
      attack: 0.01,
      release: 0.1,
      fx: { ...DEFAULT_TEST_FX },
      notes: [],
      audioClips: [
        {
          id: 'c_warped',
          name: 'Warped Drum Loop',
          bufferId: 'buf_loop',
          startBeat: 0,
          durationBeats: 8,
          sourceBpm: 120,
          warpToProjectBpm: true,
          peaks: [],
        },
      ],
    },
    {
      id: 't_midi',
      name: 'Synth',
      type: 'midi',
      color: '#a78bfa',
      volume: 0.9,
      pan: 0,
      mute: false,
      solo: false,
      instrumentType: 'synth',
      waveform: 'sawtooth',
      attack: 0.01,
      release: 0.2,
      fx: { ...DEFAULT_TEST_FX },
      notes: [{ id: 'n1', pitch: 60, startBeat: 0, durationBeats: 4, velocity: 100 }],
      midiClips: [{ id: 'm1', name: 'Lead', startBeat: 0, durationBeats: 4 }],
    },
  ];

  // Raise BPM from 120 -> 180 (1.5x): unwarped 2.0s clip grows from 4 beats to 6 beats (looped grows 8 -> 12 beats)
  const at180 = rescaleTracksForBpmChange({
    tracks,
    oldBpm: 120,
    newBpm: 180,
    getAudioBufferDurationSec: (id) => (id === 'buf_2s' ? 2.0 : 4.0),
  });
  assert.equal(at180[0].audioClips?.[0].durationBeats, 6);
  assert.equal(at180[0].audioClips?.[0].fadeInBeats, 0.75);
  assert.equal(at180[0].audioClips?.[1].sourceDurationBeats, 6);
  assert.equal(at180[0].audioClips?.[1].durationBeats, 12);
  // Warped audio clip & MIDI clip remain locked to beat grid
  assert.equal(at180[1].audioClips?.[0].durationBeats, 8);
  assert.equal(at180[2].midiClips?.[0].durationBeats, 4);

  // Lower back from 180 -> 90 (0.5x of 180, 0.75x of 120): unwarped 2.0s clip shrinks to 3 beats with zero drift
  const at90 = rescaleTracksForBpmChange({
    tracks: at180,
    oldBpm: 180,
    newBpm: 90,
    getAudioBufferDurationSec: (id) => (id === 'buf_2s' ? 2.0 : 4.0),
  });
  assert.equal(at90[0].audioClips?.[0].durationBeats, 3);
  assert.equal(at90[0].audioClips?.[0].fadeInBeats, 0.375);
  assert.equal(at90[0].audioClips?.[1].sourceDurationBeats, 3);
  assert.equal(at90[0].audioClips?.[1].durationBeats, 6);
});

