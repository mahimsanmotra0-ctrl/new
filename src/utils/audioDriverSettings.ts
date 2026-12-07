/**
 * Audio Settings & Preferences Manager
 * Handles audio driver selection, sample rate & buffer tuning, live vocal recording defaults,
 * MIDI takeover behavior, knob automation auto-close, warping presets, and preference search.
 */

import type { AudioInputChannelMode, AudioInputMonitoringMode, WarpAlgorithm } from '../types/daw';

export type AudioDriverType =
  | 'asio4all'
  | 'wasapi_exclusive'
  | 'webaudio_worklet';

export interface AudioDeviceOption {
  deviceId: string;
  label: string;
  kind: 'audioinput' | 'audiooutput';
  groupId?: string;
}

export type AutoWarpMode = 'on' | 'smart' | 'off';

export interface AudioWarpingSettings {
  autoWarpMode: AutoWarpMode;
  defaultWarpAlgorithm: WarpAlgorithm;
}

export interface LiveRecordingSettings {
  defaultChannelMode: AudioInputChannelMode;
  defaultMonitoring: AudioInputMonitoringMode;
  countInBars: 0 | 1 | 2;
  latencyCompensationMs: number;
  echoCancellation: boolean;
  exclusiveArm: boolean;
  declickFadeMs: number;
}

export type MidiTakeoverMode = 'none' | 'pickup' | 'value_scaling';
export type MidiVelocityCurve = 'soft' | 'linear' | 'hard';

export interface WorkflowPreferences {
  knobAutomationAutoCloseEnabled: boolean;
  knobAutomationAutoCloseDelayMs: number;
  midiTakeoverMode: MidiTakeoverMode;
  midiVelocityCurve: MidiVelocityCurve;
  metronomeAccentStrong: boolean;
  confirmBeforeTrackDelete: boolean;
}

export interface AudioSettingsState {
  driver: AudioDriverType;
  sampleRate: number; // 44100, 48000, 88200, 96000, 192000
  bufferSize: number; // 64, 128, 256, 512, 1024
  inputDeviceId: string;
  outputDeviceId: string;
  asio4allConfig?: {
    alwaysResample44k: boolean;
    hardwareBufferOffset: number;
    forceWdmKernelMode: boolean;
    exclusiveLock: boolean;
  };
  warping?: AudioWarpingSettings;
  recording?: LiveRecordingSettings;
  workflow?: WorkflowPreferences;
  pluginSandboxEnabled?: boolean;
  customPluginFolders?: string[];
}

export const DEFAULT_WARPING_SETTINGS: AudioWarpingSettings = {
  autoWarpMode: 'smart',
  defaultWarpAlgorithm: 'transient',
};

export const DEFAULT_RECORDING_SETTINGS: LiveRecordingSettings = {
  defaultChannelMode: 'mono-left',
  defaultMonitoring: 'auto',
  countInBars: 0,
  latencyCompensationMs: 0,
  echoCancellation: false,
  exclusiveArm: false,
  declickFadeMs: 4,
};

export const DEFAULT_WORKFLOW_PREFERENCES: WorkflowPreferences = {
  knobAutomationAutoCloseEnabled: true,
  knobAutomationAutoCloseDelayMs: 2500,
  midiTakeoverMode: 'pickup',
  midiVelocityCurve: 'linear',
  metronomeAccentStrong: true,
  confirmBeforeTrackDelete: false,
};

export const DEFAULT_AUDIO_SETTINGS: AudioSettingsState = {
  driver: 'asio4all',
  sampleRate: 48000,
  bufferSize: 128,
  inputDeviceId: 'default',
  outputDeviceId: 'default',
  asio4allConfig: {
    alwaysResample44k: true,
    hardwareBufferOffset: 0,
    forceWdmKernelMode: true,
    exclusiveLock: true,
  },
  warping: { ...DEFAULT_WARPING_SETTINGS },
  recording: { ...DEFAULT_RECORDING_SETTINGS },
  workflow: { ...DEFAULT_WORKFLOW_PREFERENCES },
  pluginSandboxEnabled: true,
  customPluginFolders: [],
};

export function mergeAudioSettingsState(
  base: AudioSettingsState,
  partial: Partial<AudioSettingsState>
): AudioSettingsState {
  return {
    ...DEFAULT_AUDIO_SETTINGS,
    ...base,
    ...partial,
    asio4allConfig: {
      ...DEFAULT_AUDIO_SETTINGS.asio4allConfig!,
      ...(base.asio4allConfig || {}),
      ...(partial.asio4allConfig || {}),
    },
    warping: {
      ...DEFAULT_WARPING_SETTINGS,
      ...(base.warping || {}),
      ...(partial.warping || {}),
    },
    recording: {
      ...DEFAULT_RECORDING_SETTINGS,
      ...(base.recording || {}),
      ...(partial.recording || {}),
    },
    workflow: {
      ...DEFAULT_WORKFLOW_PREFERENCES,
      ...(base.workflow || {}),
      ...(partial.workflow || {}),
    },
    customPluginFolders: partial.customPluginFolders ?? base.customPluginFolders ?? [],
  };
}

export type PreferencesCategoryId =
  | 'audio'
  | 'recording'
  | 'plugins'
  | 'warp'
  | 'midi'
  | 'look'
  | 'library';

export interface PreferenceCategoryMeta {
  id: PreferencesCategoryId;
  label: string;
  subtitle: string;
  keywords: string;
}

export const PREFERENCE_CATEGORIES: ReadonlyArray<PreferenceCategoryMeta> = [
  {
    id: 'audio',
    label: 'Audio & Drivers',
    subtitle: 'Driver, sample rate, buffer & latency',
    keywords: 'audio driver asio wasapi webaudio sample rate buffer output input latency benchmark test tone',
  },
  {
    id: 'recording',
    label: 'Input & Recording',
    subtitle: 'Live mic, monitoring, count-in & de-click',
    keywords: 'mic vocal input record arm monitoring mono stereo count-in pre-roll latency offset echo cancellation',
  },
  {
    id: 'plugins',
    label: 'Plugins (VST3 / CLAP)',
    subtitle: 'Crash sandbox, folders & rescanning',
    keywords: 'vst vst3 clap plugin sandbox crash worker folder rescan blacklist',
  },
  {
    id: 'warp',
    label: 'Record, Warp & Auto',
    subtitle: 'Auto-warp, stretch & knob automation',
    keywords: 'warp bpm stretch transient tonal complex repitch knob automation auto-close timeout',
  },
  {
    id: 'midi',
    label: 'MIDI & Sync',
    subtitle: 'Controllers, takeover mode & metronome',
    keywords: 'midi controller learn launchkey takeover pickup velocity curve metronome sync',
  },
  {
    id: 'look',
    label: 'Look & Display',
    subtitle: 'Themes, dark/light, glass, glow & layout',
    keywords: 'theme dark light color glass glow contrast font scale density track controls dock auto-hide',
  },
  {
    id: 'library',
    label: 'Library & Defaults',
    subtitle: 'Auto-save interval, backup & reset',
    keywords: 'autosave save backup export factory reset defaults',
  },
];

export function filterPreferenceCategories(query: string): PreferenceCategoryMeta[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...PREFERENCE_CATEGORIES];
  return PREFERENCE_CATEGORIES.filter(
    (cat) =>
      cat.label.toLowerCase().includes(q) ||
      cat.subtitle.toLowerCase().includes(q) ||
      cat.keywords.toLowerCase().includes(q)
  );
}

export const DRIVER_PRESETS: {
  id: AudioDriverType;
  name: string;
  os: string;
  badge: string;
  desc: string;
  recommendedBuffer: number;
}[] = [
  {
    id: 'asio4all',
    name: 'ASIO4ALL Universal Driver',
    os: 'Windows WDM Kernel Streaming',
    badge: 'Hardware Kernel Stream',
    desc: 'Direct in-process native contact with ASIO4ALL v2 (asio4all64.dll) for hardware buffer switching and minimal round-trip latency.',
    recommendedBuffer: 128,
  },
  {
    id: 'wasapi_exclusive',
    name: 'Windows WASAPI (CPAL Engine)',
    os: 'Windows 10/11 Native Audio',
    badge: 'CPAL Low Latency',
    desc: 'Native Rust playback via CPAL using Windows Audio Session API with fixed buffer sizing and dynamic I32/F32 routing.',
    recommendedBuffer: 128,
  },
  {
    id: 'webaudio_worklet',
    name: 'WebAudio Worklet + Rust WASM',
    os: 'Cross-Platform Engine',
    badge: 'Browser AudioWorklet',
    desc: 'Real-time audio worklet thread executing compiled Rust DSP with lock-free atomic rings across desktop and web.',
    recommendedBuffer: 128,
  },
];

export const SUPPORTED_SAMPLE_RATES = [44100, 48000, 88200, 96000, 192000] as const;
export const SUPPORTED_BUFFER_SIZES = [64, 128, 256, 512, 1024] as const;

export function calculateLatencyStats(sampleRate: number, bufferSize: number) {
  const bufferDurationMs = (bufferSize / sampleRate) * 1000;
  const driverOverheadMs = bufferSize <= 64 ? 0.8 : bufferSize <= 128 ? 1.4 : 2.6;
  const outputLatencyMs = parseFloat((bufferDurationMs + driverOverheadMs).toFixed(2));
  const inputLatencyMs = parseFloat((bufferDurationMs + driverOverheadMs * 0.9).toFixed(2));
  const roundTripLatencyMs = parseFloat((outputLatencyMs + inputLatencyMs).toFixed(2));

  return {
    bufferDurationMs: parseFloat(bufferDurationMs.toFixed(2)),
    outputLatencyMs,
    inputLatencyMs,
    roundTripLatencyMs,
  };
}
