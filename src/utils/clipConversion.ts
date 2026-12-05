/**
 * Pure adaptive drag-and-drop conversion helpers for Drum Rack, Simpler, Sequencer & Instruments.
 * Ensures audio clips or offline-rendered MIDI clips seamlessly convert and auto-slice into Drum Rack / Simpler.
 */

import type {
  AudioClipData,
  DrumPad,
  DrumSlicerConfig,
  KeyInstrumentId,
  KeyInstrumentSettings,
  MidiClipData,
  MidiNote,
  Track,
} from '../types/daw';
import {
  applySlicesToDrumPads,
  buildSlicesFromMarkers,
  createDefaultSlicerConfig,
  createMidiPatternFromSlices,
  detectTransientMarkers,
  estimateMusicalKeyLabel,
  generateBeatDivisionMarkers,
  generateEqualRegionMarkers,
} from './drumSlicer';
import { createDefaultDrumPads } from './defaults';
import { buildAudioClipUpdates } from './timelineClips';
import { createDefaultUltimateSequencer } from './ultimateSequencer';

export interface AudioBufferSliceSource {
  bufferId: string;
  fileName: string;
  peaks: number[];
  pcm?: Float32Array;
  sampleRate?: number;
  durationSeconds: number;
  detectedBpm?: number;
  detectedKey?: string;
}

/**
 * Slices an audio buffer (either directly from an Audio clip or rendered from a MIDI clip)
 * into Drum Rack pads + active Slicer config + stair-stepped trigger MIDI clip.
 */
export function buildSlicedDrumTrackPatch(params: {
  track: Track;
  source: AudioBufferSliceSource;
  projectBpm: number;
  dropStartBeat?: number;
}): {
  patch: Partial<Track>;
  sliceCount: number;
} {
  const { track, source, projectBpm, dropStartBeat = 0 } = params;
  const durSec = Math.max(0.15, source.durationSeconds || 2);
  const detectedBpm = source.detectedBpm || projectBpm || 120;
  const detectedKey =
    source.detectedKey || estimateMusicalKeyLabel(source.peaks || [], source.fileName);

  // Run transient detection first; if too sparse (e.g., sustained synth chord MIDI render), fall back to beat division / equal regions
  let markers = detectTransientMarkers({
    peaks: source.peaks || [],
    pcm: source.pcm,
    sampleRate: source.sampleRate || 44100,
    durationSec: durSec,
    sensitivity: 68,
    minSliceMs: 65,
    preAttackMs: 4,
    zeroCrossingSnap: true,
    maxSlices: 16,
  });

  if (markers.length < 3) {
    const beatMarkers = generateBeatDivisionMarkers({
      durationSec: durSec,
      bpm: detectedBpm,
      division: durSec >= 2 ? '1/4' : '1/8',
      maxSlices: 16,
    });
    markers =
      beatMarkers.length >= 3
        ? beatMarkers
        : generateEqualRegionMarkers(Math.min(16, Math.max(4, Math.round(durSec * 4))));
  }

  const slices = buildSlicesFromMarkers(markers);
  const slicerConfig: DrumSlicerConfig = createDefaultSlicerConfig({
    active: true,
    sourceBufferId: source.bufferId,
    sourceName: source.fileName,
    sourcePeaks: source.peaks || [],
    sourceDurationSec: durSec,
    engineMode: 'transient',
    detectedBpm,
    detectedKey,
    slices,
  });

  const basePads = createDefaultDrumPads('empty');
  const slicedPads: DrumPad[] = applySlicesToDrumPads(basePads, slices, slicerConfig);

  // Build matching stair-stepped trigger MIDI notes + clip so playback reproduces the chopped slices
  const stepBeats = slices.length >= 16 ? 0.25 : 0.5;
  const patternNotes: MidiNote[] = createMidiPatternFromSlices({
    slices,
    startBeat: Math.max(0, dropStartBeat),
    stepBeats,
    patternStyle: 'stair',
  });
  const totalBeats = Math.max(
    4,
    Math.ceil(Math.max(slices.length * stepBeats, (durSec * (projectBpm || 120)) / 60))
  );
  const cleanName = source.fileName.replace(/\.[^/.]+$/, '');
  const midiClip: MidiClipData = {
    id: `mclip_rack_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    name: `${cleanName} Slices`,
    startBeat: Math.max(0, dropStartBeat),
    durationBeats: totalBeats,
    color: track.color,
  };

  return {
    sliceCount: slices.length,
    patch: {
      type: 'midi',
      instrumentType: 'drums',
      isSequencerTrack: false,
      keyInstrumentId: undefined,
      instrumentSettings: undefined,
      drumKitName: 'sliced',
      drumPads: slicedPads,
      slicer: slicerConfig,
      sampleBufferId: source.bufferId,
      sampleFileName: source.fileName,
      samplePeaks: source.peaks || [],
      sampleDurationSeconds: Math.round(durSec * 1000) / 1000,
      sampleDetectedBpm: detectedBpm,
      notes: patternNotes,
      midiClips: [midiClip],
      clipStartBeat: midiClip.startBeat,
      clipDurationBeats: midiClip.durationBeats,
      ...buildAudioClipUpdates([]),
    },
  };
}

/**
 * Adapts a track when Sequencer is dropped onto an Audio or MIDI track/clip.
 * If audio source is provided, loads it onto Pad 0 + slices initial hits so Sequencer triggers the loaded audio immediately.
 */
export function buildSequencerAdaptationPatch(params: {
  track: Track;
  audioSource?: AudioBufferSliceSource | null;
  projectBpm: number;
}): Partial<Track> {
  const { track, audioSource, projectBpm } = params;
  const sequencer = track.sequencer || createDefaultUltimateSequencer();
  if (!audioSource) {
    return {
      type: 'midi',
      instrumentType: 'drums',
      isSequencerTrack: true,
      sequencer,
      drumPads:
        track.drumPads && track.drumPads.length > 0
          ? track.drumPads
          : createDefaultDrumPads(track.drumKitName || '808'),
    };
  }

  const durSec = Math.max(0.15, audioSource.durationSeconds || 2);
  let markers = detectTransientMarkers({
    peaks: audioSource.peaks || [],
    pcm: audioSource.pcm,
    sampleRate: audioSource.sampleRate || 44100,
    durationSec: durSec,
    sensitivity: 65,
    minSliceMs: 65,
    preAttackMs: 4,
    zeroCrossingSnap: true,
    maxSlices: 8,
  });
  if (markers.length < 2) {
    markers = generateEqualRegionMarkers(4);
  }
  const slices = buildSlicesFromMarkers(markers);
  const slicer = createDefaultSlicerConfig({
    active: false,
    sourceBufferId: audioSource.bufferId,
    sourceName: audioSource.fileName,
    sourcePeaks: audioSource.peaks || [],
    sourceDurationSec: durSec,
    detectedBpm: audioSource.detectedBpm || projectBpm || 120,
    slices,
  });
  const basePads =
    track.drumPads && track.drumPads.length > 0
      ? track.drumPads
      : createDefaultDrumPads(track.drumKitName || '808');
  const slicedPads = applySlicesToDrumPads(basePads, slices, slicer);

  return {
    type: 'midi',
    instrumentType: 'drums',
    isSequencerTrack: true,
    sequencer,
    drumPads: slicedPads,
    slicer,
    sampleBufferId: audioSource.bufferId,
    sampleFileName: audioSource.fileName,
    samplePeaks: audioSource.peaks || [],
    sampleDurationSeconds: durSec,
    ...buildAudioClipUpdates([]),
  };
}

/**
 * Adapts an Audio or MIDI track when any melodic instrument preset (Synth, Key Instrument, Aether Wave) is dropped on it.
 */
export function buildMelodicInstrumentAdaptationPatch(params: {
  track: Track;
  preset: {
    name?: string;
    instrumentType?: Track['instrumentType'];
    keyInstrumentId?: KeyInstrumentId;
    instrumentSettings?: KeyInstrumentSettings;
    soundfontInstrumentId?: string;
    gmBank?: number;
    gmProgram?: number;
    waveform?: Track['waveform'];
    attack?: number;
    release?: number;
    filterCutoff?: number;
  };
  dropBeat?: number;
}): Partial<Track> {
  const { track, preset, dropBeat = 0 } = params;
  const nextInstType = preset.instrumentType || 'synth';
  const hasMidiClips = Boolean(track.midiClips && track.midiClips.length > 0);
  const defaultMidiClip: MidiClipData[] | undefined =
    track.type === 'audio' && !hasMidiClips
      ? [
          {
            id: `mclip_conv_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
            name: `${preset.name || 'Instrument'} Pattern`,
            startBeat: Math.max(0, dropBeat),
            durationBeats: 8,
            color: track.color,
          },
        ]
      : undefined;

  return {
    type: 'midi',
    instrumentType: nextInstType,
    isSequencerTrack: false,
    keyInstrumentId: preset.keyInstrumentId,
    instrumentSettings: preset.instrumentSettings,
    soundfontInstrumentId: preset.soundfontInstrumentId ?? track.soundfontInstrumentId,
    gmBank: preset.gmBank !== undefined ? preset.gmBank : track.gmBank,
    gmProgram: preset.gmProgram !== undefined ? preset.gmProgram : track.gmProgram,
    waveform: preset.waveform || track.waveform,
    attack: preset.attack ?? track.attack,
    release: preset.release ?? track.release,
    fx: {
      ...track.fx,
      filterCutoff: preset.filterCutoff ?? track.fx.filterCutoff,
    },
    ...(defaultMidiClip
      ? {
          midiClips: defaultMidiClip,
          clipStartBeat: defaultMidiClip[0].startBeat,
          clipDurationBeats: defaultMidiClip[0].durationBeats,
        }
      : {}),
  };
}

/**
 * Helper to resolve the best AudioClipData target for a drop on a track.
 */
export function findTargetAudioClipOnTrack(
  audioClips: ReadonlyArray<AudioClipData>,
  dropBeat: number,
  targetClip?: { clipId: string; clipKind: 'audio' | 'midi' }
): AudioClipData | undefined {
  if (targetClip?.clipKind === 'audio') {
    return audioClips.find((c) => c.id === targetClip.clipId);
  }
  if (targetClip?.clipKind === 'midi') {
    return undefined;
  }
  return (
    audioClips.find(
      (c) => dropBeat >= c.startBeat - 0.05 && dropBeat <= c.startBeat + c.durationBeats + 0.05
    ) || audioClips[0]
  );
}
