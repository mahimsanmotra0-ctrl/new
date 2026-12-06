/**
 * Audio Settings & Device Manager
 * Handles audio driver selection (ASIO4ALL Native Kernel Streaming, Windows WASAPI CPAL, WebAudio Worklet),
 * sample rate switching, hardware buffer size tuning, and live telemetry benchmarking.
 */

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

import type { WarpAlgorithm } from '../types/daw';

export type AutoWarpMode = 'on' | 'smart' | 'off';

export interface AudioWarpingSettings {
  autoWarpMode: AutoWarpMode;
  defaultWarpAlgorithm: WarpAlgorithm;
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
  pluginSandboxEnabled?: boolean;
  customPluginFolders?: string[];
}

export const DEFAULT_WARPING_SETTINGS: AudioWarpingSettings = {
  autoWarpMode: 'smart',
  defaultWarpAlgorithm: 'transient',
};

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
    badge: 'Hardware Kernel Stream (Tray Icon)',
    desc: 'Direct in-process native contact with ASIO4ALL v2 (asio4all64.dll). Provides real hardware buffer switch callbacks, genuine latency scaling, and activates the Windows system tray notification icon.',
    recommendedBuffer: 128,
  },
  {
    id: 'wasapi_exclusive',
    name: 'Windows WASAPI (CPAL Engine)',
    os: 'Windows 10/11 Native Audio',
    badge: 'CPAL Low Latency',
    desc: 'Native Rust playback via CPAL (cpal::traits::*) using Windows Audio Session API. Supports fixed buffer sizing and dynamic I32/F32 format routing.',
    recommendedBuffer: 128,
  },
  {
    id: 'webaudio_worklet',
    name: 'WebAudio Worklet + Rust WASM',
    os: 'Cross-Platform Engine',
    badge: 'Browser AudioWorklet',
    desc: 'High-priority real-time audio thread executing pre-compiled Rust DSP with lock-free atomic rings.',
    recommendedBuffer: 128,
  },
];

export const SUPPORTED_SAMPLE_RATES = [44100, 48000, 88200, 96000, 192000] as const;
export const SUPPORTED_BUFFER_SIZES = [64, 128, 256, 512, 1024] as const;

export function calculateLatencyStats(sampleRate: number, bufferSize: number) {
  const bufferDurationMs = (bufferSize / sampleRate) * 1000;
  // Estimated OS driver pipeline overhead based on buffer size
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
