/**
 * AbleMini Pi Audio OS - Ableton-Inspired Studio Preferences & Audio Engine Console
 * Multi-category searchable settings modal unifying Hardware Audio Drivers,
 * Live Vocal & Input Recording, VST3/CLAP Sandbox, Warping & Knob Automation,
 * MIDI & Sync, Look & Display Themes, and Library & Auto-Save Defaults.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Cpu,
  FolderOpen,
  Gauge,
  Mic,
  Music2,
  Palette,
  Play,
  Plug,
  Radio,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Shield,
  Sliders,
  SlidersHorizontal,
  Speaker,
  Volume2,
  Workflow,
  X,
} from 'lucide-react';
import {
  AudioDeviceOption,
  AudioSettingsState,
  AutoWarpMode,
  DEFAULT_AUDIO_SETTINGS,
  DEFAULT_RECORDING_SETTINGS,
  DEFAULT_WARPING_SETTINGS,
  DEFAULT_WORKFLOW_PREFERENCES,
  DRIVER_PRESETS,
  MidiTakeoverMode,
  MidiVelocityCurve,
  PREFERENCE_CATEGORIES,
  PreferencesCategoryId,
  SUPPORTED_BUFFER_SIZES,
  SUPPORTED_SAMPLE_RATES,
  calculateLatencyStats,
  filterPreferenceCategories,
} from '../utils/audioDriverSettings';
import type { AudioInputChannelMode, AudioInputMonitoringMode, WarpAlgorithm } from '../types/daw';
import { AudioEngine } from '../audio/AudioEngine';
import { NativeVstBridge, type BlacklistedPluginEntry } from '../utils/nativeVstBridge';
import {
  DAW_DENSITY_PRESETS,
  DAW_THEMES,
  DawColorMode,
  DawDisplaySettings,
  DawThemeId,
} from '../utils/dawTheme';

interface AudioSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: AudioSettingsState;
  onUpdateSettings: (newSettings: Partial<AudioSettingsState>) => void;
  onApplyConfig: () => void;
  dawThemeId?: DawThemeId;
  onChangeDawTheme?: (themeId: DawThemeId) => void;
  colorMode?: DawColorMode;
  onChangeColorMode?: (mode: DawColorMode) => void;
  glassBlend?: number;
  onChangeGlassBlend?: (blend: number) => void;
  globalGlowEnabled?: boolean;
  onSetGlobalGlow?: (enabled: boolean) => void;
  globalGlowLevel?: number;
  onChangeGlobalGlowLevel?: (level: number) => void;
  displaySettings?: DawDisplaySettings;
  onChangeDisplaySettings?: (next: DawDisplaySettings) => void;
  autoSaveIntervalSec?: number;
  onChangeAutoSaveInterval?: (sec: number) => void;
  onSaveProjectNow?: () => void;
  onExportProjectFile?: () => void;
  autoHidePanels?: boolean;
  onToggleAutoHidePanels?: () => void;
  trackControlsPlacement?: 'timeline' | 'bottom';
  onToggleTrackControlsPlacement?: () => void;
  onOpenMidiSettings?: () => void;
  onResetToDefaults?: () => void;
  midiDevicesCount?: number;
  onPlayTestTone?: () => void;
}

interface AsioTelemetry {
  active: boolean;
  driver: string;
  buffer_size: number;
  sample_rate: number;
  cpu_load: number;
  underruns: number;
  latency_ms: number;
  tray_active: boolean;
}

const CATEGORY_ICONS: Record<PreferencesCategoryId, React.ReactNode> = {
  audio: <Cpu className="w-3.5 h-3.5 shrink-0" />,
  recording: <Mic className="w-3.5 h-3.5 shrink-0" />,
  plugins: <Plug className="w-3.5 h-3.5 shrink-0" />,
  warp: <Workflow className="w-3.5 h-3.5 shrink-0" />,
  midi: <Music2 className="w-3.5 h-3.5 shrink-0" />,
  look: <Palette className="w-3.5 h-3.5 shrink-0" />,
  library: <FolderOpen className="w-3.5 h-3.5 shrink-0" />,
};

export const AudioSettingsModal: React.FC<AudioSettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
  onApplyConfig,
  dawThemeId = 'mint_mocha',
  onChangeDawTheme,
  colorMode = 'dark',
  onChangeColorMode,
  glassBlend = 0.25,
  onChangeGlassBlend,
  globalGlowEnabled = false,
  onSetGlobalGlow,
  globalGlowLevel = 0.55,
  onChangeGlobalGlowLevel,
  displaySettings,
  onChangeDisplaySettings,
  autoSaveIntervalSec = 30,
  onChangeAutoSaveInterval,
  onSaveProjectNow,
  onExportProjectFile,
  autoHidePanels = true,
  onToggleAutoHidePanels,
  trackControlsPlacement = 'timeline',
  onToggleTrackControlsPlacement,
  onOpenMidiSettings,
  onResetToDefaults,
  midiDevicesCount = 0,
  onPlayTestTone,
}) => {
  const [activeCategory, setActiveCategory] = useState<PreferencesCategoryId>('audio');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [inputDevices, setInputDevices] = useState<AudioDeviceOption[]>([]);
  const [outputDevices, setOutputDevices] = useState<AudioDeviceOption[]>([]);
  const [isRefreshingDevices, setIsRefreshingDevices] = useState(false);
  const [liveMeasuring, setLiveMeasuring] = useState(false);
  const [measuredLatencyMs, setMeasuredLatencyMs] = useState<number | null>(null);
  const [isApplying, setIsApplying] = useState(false);
  const [testToneActive, setTestToneActive] = useState(false);
  const [asioTelemetry, setAsioTelemetry] = useState<AsioTelemetry>({
    active: false,
    driver: 'ASIO4ALL v2',
    buffer_size: settings.bufferSize || 128,
    sample_rate: settings.sampleRate || 48000,
    cpu_load: 3.5,
    underruns: 0,
    latency_ms: ((settings.bufferSize || 128) / (settings.sampleRate || 48000)) * 1000,
    tray_active: false,
  });

  const audioEngine = AudioEngine.getInstance();
  const nativeBridge = NativeVstBridge.getInstance();
  const [blacklistedPlugins, setBlacklistedPlugins] = useState<BlacklistedPluginEntry[]>(() =>
    nativeBridge.loadCachedIndex().blacklist
  );
  const [isRescanningBlacklisted, setIsRescanningBlacklisted] = useState(false);

  const recSettings = settings.recording || DEFAULT_RECORDING_SETTINGS;
  const wfSettings = settings.workflow || DEFAULT_WORKFLOW_PREFERENCES;
  const warpSettings = settings.warping || DEFAULT_WARPING_SETTINGS;
  const latencyStats = calculateLatencyStats(settings.sampleRate, settings.bufferSize);

  const filteredCategories = useMemo(
    () => filterPreferenceCategories(searchQuery),
    [searchQuery]
  );

  useEffect(() => {
    if (
      filteredCategories.length > 0 &&
      !filteredCategories.some((c) => c.id === activeCategory)
    ) {
      setActiveCategory(filteredCategories[0].id);
    }
  }, [filteredCategories, activeCategory]);

  const getIpc = () => {
    if (
      typeof window !== 'undefined' &&
      (window as unknown as { require?: (mod: string) => { ipcRenderer?: any } }).require
    ) {
      try {
        const electron = (window as unknown as {
          require: (mod: string) => { ipcRenderer: any };
        }).require('electron');
        return electron.ipcRenderer;
      } catch {
        return null;
      }
    }
    return null;
  };

  useEffect(() => {
    const ipc = getIpc();
    if (!ipc) return;

    const handleTelemetry = (_event: any, data: AsioTelemetry) => {
      if (data) setAsioTelemetry(data);
    };

    ipc.on('asio:telemetry', handleTelemetry);
    void ipc
      .invoke('asio:get-status')
      .then((status: AsioTelemetry) => {
        if (status) setAsioTelemetry(status);
      })
      .catch(() => {});

    return () => {
      ipc.removeListener('asio:telemetry', handleTelemetry);
    };
  }, []);

  useEffect(() => {
    if (isOpen && settings.driver === 'asio4all') {
      const ipc = getIpc();
      if (ipc) {
        void ipc
          .invoke('asio:start', {
            bufferSize: settings.bufferSize,
            sampleRate: settings.sampleRate,
          })
          .then((res: { success: boolean; status?: AsioTelemetry }) => {
            if (res?.status) setAsioTelemetry(res.status);
          })
          .catch(() => {});
      }
    }
  }, [isOpen, settings.driver, settings.bufferSize, settings.sampleRate]);

  const refreshDevices = async () => {
    setIsRefreshingDevices(true);
    try {
      if (navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const inputs: AudioDeviceOption[] = [];
        const outputs: AudioDeviceOption[] = [];

        devices.forEach((dev) => {
          if (dev.kind === 'audioinput') {
            inputs.push({
              deviceId: dev.deviceId || 'default',
              label: dev.label || `Microphone / Input ${inputs.length + 1}`,
              kind: 'audioinput',
              groupId: dev.groupId,
            });
          } else if (dev.kind === 'audiooutput') {
            outputs.push({
              deviceId: dev.deviceId || 'default',
              label: dev.label || `Speakers / Output ${outputs.length + 1}`,
              kind: 'audiooutput',
              groupId: dev.groupId,
            });
          }
        });

        if (inputs.length === 0) {
          inputs.push({
            deviceId: 'default',
            label: 'Default Audio Input (Mic/Line In)',
            kind: 'audioinput',
          });
        }
        if (outputs.length === 0) {
          outputs.push({
            deviceId: 'default',
            label: 'Default Audio Output (Speakers/Headphones)',
            kind: 'audiooutput',
          });
        }

        setInputDevices(inputs);
        setOutputDevices(outputs);
      }
    } catch (err) {
      console.warn('Failed to enumerate audio devices:', err);
    } finally {
      setIsRefreshingDevices(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      void refreshDevices();
    }
  }, [isOpen]);

  const handleRunLatencyTest = () => {
    setLiveMeasuring(true);
    if (settings.driver === 'asio4all') {
      setTimeout(() => {
        setMeasuredLatencyMs(parseFloat(asioTelemetry.latency_ms.toFixed(2)));
        setLiveMeasuring(false);
      }, 90);
      return;
    }

    const ctx = audioEngine.getContext();
    if (!ctx) {
      void audioEngine.initContext().then(() => {
        setTimeout(() => {
          setMeasuredLatencyMs(audioEngine.getLiveBaseLatencyMs());
          setLiveMeasuring(false);
        }, 120);
      });
      return;
    }

    setTimeout(() => {
      setMeasuredLatencyMs(audioEngine.getLiveBaseLatencyMs());
      setLiveMeasuring(false);
    }, 80);
  };

  const handleTriggerTestTone = () => {
    setTestToneActive(true);
    if (onPlayTestTone) {
      onPlayTestTone();
    } else {
      void audioEngine.playTestTone();
    }
    setTimeout(() => setTestToneActive(false), 620);
  };

  const handleApplyEngineConfig = async () => {
    setIsApplying(true);
    try {
      const ipc = getIpc();
      if (ipc && (settings.driver === 'asio4all' || settings.driver === 'wasapi_exclusive')) {
        await ipc.invoke('asio:start', {
          bufferSize: settings.bufferSize,
          sampleRate: settings.sampleRate,
          driver: settings.driver,
        });
      }
      await audioEngine.recreateContextWithConfig(settings.sampleRate);
      if (settings.outputDeviceId && settings.outputDeviceId !== 'default') {
        await audioEngine.setAudioOutputDevice(settings.outputDeviceId);
      }
      onApplyConfig();
    } finally {
      setIsApplying(false);
    }
  };

  const handleSelectBufferSize = (bs: number) => {
    onUpdateSettings({ bufferSize: bs });
    const ipc = getIpc();
    if (ipc && (settings.driver === 'asio4all' || settings.driver === 'wasapi_exclusive')) {
      void ipc
        .invoke('asio:start', {
          bufferSize: bs,
          sampleRate: settings.sampleRate,
          driver: settings.driver,
        })
        .then((res: { success: boolean; status?: AsioTelemetry }) => {
          if (res?.status) setAsioTelemetry(res.status);
        });
    }
  };

  const handleSelectSampleRate = (sr: number) => {
    onUpdateSettings({ sampleRate: sr });
    const ipc = getIpc();
    if (ipc && (settings.driver === 'asio4all' || settings.driver === 'wasapi_exclusive')) {
      void ipc
        .invoke('asio:start', {
          bufferSize: settings.bufferSize,
          sampleRate: sr,
          driver: settings.driver,
        })
        .then((res: { success: boolean; status?: AsioTelemetry }) => {
          if (res?.status) setAsioTelemetry(res.status);
        });
    }
  };

  const handleOpenAsioPanel = () => {
    const ipc = getIpc();
    if (ipc) {
      void ipc.invoke('asio:open-panel');
    }
  };

  if (!isOpen) return null;

  const currentDriver =
    DRIVER_PRESETS.find((d) => d.id === settings.driver) || DRIVER_PRESETS[0];
  const activeMeta =
    PREFERENCE_CATEGORIES.find((c) => c.id === activeCategory) || PREFERENCE_CATEGORIES[0];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Studio Preferences & Settings"
      data-testid="studio-preferences-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl h-[min(82vh,660px)] bg-[var(--daw-surface)] border border-[var(--daw-border-strong)] rounded-xl shadow-2xl overflow-hidden flex flex-col text-[var(--daw-text)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Studio Header + Live Preferences Search */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 bg-[var(--daw-surface-alt)] border-b border-[var(--daw-border)] shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-[var(--daw-surface-elevated)] border border-[var(--daw-border-strong)] flex items-center justify-center text-[var(--daw-accent)]">
              <SlidersHorizontal className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-[14px] font-bold tracking-tight text-[var(--daw-text)] leading-tight">
                Studio Preferences & Engine
              </h2>
              <p className="text-[11px] text-[var(--daw-text-subtle)]">
                Audio drivers, live recording, plugins, MIDI workflow & workspace look
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative w-64 sm:w-72">
              <Search className="w-3.5 h-3.5 text-[var(--daw-text-subtle)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                data-testid="preferences-search-input"
                aria-label="Search studio preferences"
                placeholder="Search settings (mic, warp, theme)"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-7 py-1.5 rounded-md bg-[var(--daw-bg)] border border-[var(--daw-border-strong)] text-[11.5px] text-[var(--daw-text)] placeholder:text-[var(--daw-text-subtle)] focus:outline-none focus:border-[var(--daw-accent)]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear settings search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--daw-text-subtle)] hover:text-[var(--daw-text)] cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close Studio Preferences"
              className="w-8 h-8 rounded-md bg-[var(--daw-control-bg)] hover:bg-[var(--daw-control-hover-bg)] border border-[var(--daw-border)] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Ableton-Inspired Split Body: Category Sidebar + Content Surface */}
        <div className="flex flex-1 min-h-0 overflow-hidden">
          {/* Left Navigation Sidebar */}
          <nav
            aria-label="Preference Categories"
            className="w-[216px] sm:w-[228px] shrink-0 border-r border-[var(--daw-border)] bg-[var(--daw-surface-alt)] p-2.5 overflow-y-auto flex flex-col gap-1"
          >
            {filteredCategories.map((cat) => {
              const active = cat.id === activeCategory;
              return (
                <button
                  key={cat.id}
                  type="button"
                  data-testid={`settings-nav-${cat.id}`}
                  onClick={() => setActiveCategory(cat.id)}
                  className={`w-full text-left px-3 py-2.5 rounded-lg border transition-colors cursor-pointer flex items-start gap-2.5 ${
                    active
                      ? 'bg-[var(--daw-accent-soft)] border-[var(--daw-border-strong)] text-[var(--daw-text)]'
                      : 'bg-transparent border-transparent text-[var(--daw-text-muted)] hover:bg-[var(--daw-surface-elevated)] hover:text-[var(--daw-text)]'
                  }`}
                >
                  <span
                    className={`mt-0.5 ${
                      active ? 'text-[var(--daw-accent)]' : 'text-[var(--daw-text-subtle)]'
                    }`}
                  >
                    {CATEGORY_ICONS[cat.id]}
                  </span>
                  <div className="min-w-0">
                    <div className="text-[11.5px] font-semibold leading-snug truncate">
                      {cat.label}
                    </div>
                    <div className="text-[10px] text-[var(--daw-text-subtle)] leading-tight truncate">
                      {cat.subtitle}
                    </div>
                  </div>
                </button>
              );
            })}

            {filteredCategories.length === 0 && (
              <div className="p-3 text-center space-y-2">
                <div className="text-[11px] text-[var(--daw-text-muted)]">
                  No matching settings
                </div>
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="px-2.5 py-1 rounded bg-[var(--daw-control-bg)] border border-[var(--daw-border)] text-[10.5px] text-[var(--daw-accent)] cursor-pointer"
                >
                  Clear Filter
                </button>
              </div>
            )}
          </nav>

          {/* Right Scrollable Detail Panel */}
          <main className="flex-1 min-w-0 overflow-y-auto p-5 space-y-4 bg-[var(--daw-bg)]">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--daw-border)]">
              <div>
                <h3 className="text-[13px] font-bold text-[var(--daw-text)]">{activeMeta.label}</h3>
                <p className="text-[11px] text-[var(--daw-text-subtle)]">{activeMeta.subtitle}</p>
              </div>
              {activeCategory === 'audio' && (
                <button
                  type="button"
                  data-testid="preferences-test-tone-btn"
                  onClick={handleTriggerTestTone}
                  className={`px-3 py-1.5 rounded-md text-[11px] font-semibold border flex items-center gap-1.5 cursor-pointer transition-colors ${
                    testToneActive
                      ? 'bg-[var(--daw-accent)] border-[var(--daw-accent)] text-[var(--daw-accent-ink)]'
                      : 'bg-[var(--daw-surface)] border-[var(--daw-border-strong)] text-[var(--daw-text)] hover:border-[var(--daw-accent)]'
                  }`}
                >
                  <Play className="w-3 h-3" />
                  <span>{testToneActive ? 'Playing A440...' : 'Test Tone (440 Hz)'}</span>
                </button>
              )}
            </div>

            {/* 1. AUDIO & DRIVERS */}
            {activeCategory === 'audio' && (
              <div className="space-y-4">
                <section className="rounded-lg bg-[var(--daw-surface)] border border-[var(--daw-border)] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11.5px] font-bold text-[var(--daw-text)] flex items-center gap-1.5">
                      <Radio className="w-3.5 h-3.5 text-[var(--daw-accent)]" />
                      <span>Driver Type</span>
                    </span>
                    <span className="text-[10.5px] font-mono text-[var(--daw-accent)]">
                      {currentDriver.badge}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                    {DRIVER_PRESETS.map((d) => {
                      const isSelected = settings.driver === d.id;
                      return (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => {
                            onUpdateSettings({
                              driver: d.id,
                              bufferSize: d.recommendedBuffer,
                            });
                            const ipc = getIpc();
                            if (
                              ipc &&
                              (d.id === 'asio4all' || d.id === 'wasapi_exclusive')
                            ) {
                              void ipc
                                .invoke('asio:start', {
                                  bufferSize: d.recommendedBuffer,
                                  sampleRate: settings.sampleRate,
                                  driver: d.id,
                                })
                                .then((res: { success: boolean; status?: AsioTelemetry }) => {
                                  if (res?.status) setAsioTelemetry(res.status);
                                });
                            }
                          }}
                          className={`p-3 rounded-lg text-left border transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-[var(--daw-accent-soft)] border-[var(--daw-accent)] text-[var(--daw-text)]'
                              : 'bg-[var(--daw-bg)] hover:bg-[var(--daw-surface-elevated)] border-[var(--daw-border)] text-[var(--daw-text-muted)]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 mb-1">
                            <span className="text-[11.5px] font-bold leading-tight">{d.name}</span>
                            {isSelected && (
                              <Check className="w-3.5 h-3.5 text-[var(--daw-accent)] shrink-0" />
                            )}
                          </div>
                          <div className="text-[10px] font-mono text-[var(--daw-text-subtle)] mb-1">
                            {d.os}
                          </div>
                          <div className="text-[10.5px] text-[var(--daw-text-muted)] leading-snug line-clamp-2">
                            {d.desc}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {settings.driver === 'asio4all' && (
                    <div className="pt-3 border-t border-[var(--daw-border)] space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-[var(--daw-text)] flex items-center gap-1.5">
                          <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--daw-accent)]" />
                          <span>ASIO4ALL v2 Hardware Bridge</span>
                        </span>
                        <button
                          type="button"
                          onClick={handleOpenAsioPanel}
                          className="px-2.5 py-1 rounded bg-[var(--daw-surface-elevated)] hover:bg-[var(--daw-accent)] hover:text-[var(--daw-accent-ink)] border border-[var(--daw-border-strong)] text-[10.5px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          <Sliders className="w-3 h-3" />
                          <span>Hardware Setup</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center font-mono tabular-nums">
                        <div className="p-2 rounded bg-[var(--daw-bg)] border border-[var(--daw-border)]">
                          <div className="text-[9.5px] text-[var(--daw-text-subtle)] uppercase">
                            ASIO Latency
                          </div>
                          <div className="text-[13px] font-bold text-[var(--daw-accent)]">
                            {asioTelemetry.latency_ms.toFixed(2)} ms
                          </div>
                        </div>
                        <div className="p-2 rounded bg-[var(--daw-bg)] border border-[var(--daw-border)]">
                          <div className="text-[9.5px] text-[var(--daw-text-subtle)] uppercase">
                            DSP Load
                          </div>
                          <div className="text-[13px] font-bold text-[var(--daw-text)]">
                            {asioTelemetry.cpu_load.toFixed(1)}%
                          </div>
                        </div>
                        <div className="p-2 rounded bg-[var(--daw-bg)] border border-[var(--daw-border)]">
                          <div className="text-[9.5px] text-[var(--daw-text-subtle)] uppercase">
                            Underruns
                          </div>
                          <div
                            className={`text-[13px] font-bold ${
                              asioTelemetry.underruns > 0
                                ? 'text-amber-400'
                                : 'text-[var(--daw-text-muted)]'
                            }`}
                          >
                            {asioTelemetry.underruns}
                          </div>
                        </div>
                        <div className="p-2 rounded bg-[var(--daw-bg)] border border-[var(--daw-border)]">
                          <div className="text-[9.5px] text-[var(--daw-text-subtle)] uppercase">
                            Driver DLL
                          </div>
                          <div className="text-[11.5px] font-semibold text-[var(--daw-text)] truncate">
                            asio4all64.dll
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </section>

                {/* Sample Rate & Buffer Size */}
                <section className="rounded-lg bg-[var(--daw-surface)] border border-[var(--daw-border)] p-4 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-[11px] font-bold text-[var(--daw-text)] flex items-center gap-1.5">
                          <Sliders className="w-3.5 h-3.5 text-[var(--daw-accent)]" />
                          <span>In/Out Sample Rate</span>
                        </label>
                        <span className="text-[10.5px] font-mono tabular-nums text-[var(--daw-text-subtle)]">
                          {settings.sampleRate / 1000} kHz
                        </span>
                      </div>
                      <div className="grid grid-cols-3 sm:grid-cols-5 gap-1">
                        {SUPPORTED_SAMPLE_RATES.map((sr) => {
                          const active = settings.sampleRate === sr;
                          return (
                            <button
                              key={sr}
                              type="button"
                              onClick={() => handleSelectSampleRate(sr)}
                              className={`py-1.5 px-1 rounded text-[11px] font-mono font-semibold border transition-colors cursor-pointer ${
                                active
                                  ? 'bg-[var(--daw-accent)] border-[var(--daw-accent)] text-[var(--daw-accent-ink)] font-bold'
                                  : 'bg-[var(--daw-bg)] hover:bg-[var(--daw-surface-elevated)] border-[var(--daw-border)] text-[var(--daw-text-muted)]'
                              }`}
                            >
                              {sr === 44100 ? '44.1k' : `${sr / 1000}k`}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-[11px] font-bold text-[var(--daw-text)] flex items-center gap-1.5">
                          <Gauge className="w-3.5 h-3.5 text-[var(--daw-accent)]" />
                          <span>Buffer Size</span>
                        </label>
                        <span className="text-[10.5px] font-mono tabular-nums text-[var(--daw-accent)]">
                          {latencyStats.bufferDurationMs.toFixed(2)} ms
                        </span>
                      </div>
                      <div className="grid grid-cols-5 gap-1">
                        {SUPPORTED_BUFFER_SIZES.map((bs) => {
                          const active = settings.bufferSize === bs;
                          return (
                            <button
                              key={bs}
                              type="button"
                              onClick={() => handleSelectBufferSize(bs)}
                              className={`py-1.5 px-1 rounded text-[11px] font-mono font-semibold border transition-colors cursor-pointer ${
                                active
                                  ? 'bg-[var(--daw-accent)] border-[var(--daw-accent)] text-[var(--daw-accent-ink)] font-bold'
                                  : 'bg-[var(--daw-bg)] hover:bg-[var(--daw-surface-elevated)] border-[var(--daw-border)] text-[var(--daw-text-muted)]'
                              }`}
                            >
                              {bs}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {settings.bufferSize <= 64 && (
                    <div className="p-2.5 rounded bg-amber-950/35 border border-amber-500/40 text-[10.5px] text-amber-200 flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                      <span>
                        Ultra-low 64-sample buffer increases CPU interrupt frequency. Raise to 128 or 256 samples if clicks occur.
                      </span>
                    </div>
                  )}

                  {/* Hardware Input / Output Devices */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[var(--daw-border)]">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label
                          htmlFor="pref-audio-input-select"
                          className="text-[11px] font-bold text-[var(--daw-text)] flex items-center gap-1.5"
                        >
                          <Mic className="w-3.5 h-3.5 text-[var(--daw-accent)]" />
                          <span>Audio Input Device</span>
                        </label>
                        <button
                          type="button"
                          onClick={refreshDevices}
                          disabled={isRefreshingDevices}
                          className="text-[10px] text-[var(--daw-accent)] hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <RefreshCw
                            className={`w-2.5 h-2.5 ${isRefreshingDevices ? 'animate-spin' : ''}`}
                          />
                          <span>Rescan</span>
                        </button>
                      </div>
                      <select
                        id="pref-audio-input-select"
                        value={settings.inputDeviceId}
                        onChange={(e) => onUpdateSettings({ inputDeviceId: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-md bg-[var(--daw-bg)] border border-[var(--daw-border-strong)] text-[11.5px] font-mono text-[var(--daw-text)] focus:outline-none focus:border-[var(--daw-accent)] cursor-pointer"
                      >
                        {inputDevices.map((dev) => (
                          <option key={dev.deviceId} value={dev.deviceId}>
                            {dev.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label
                          htmlFor="pref-audio-output-select"
                          className="text-[11px] font-bold text-[var(--daw-text)] flex items-center gap-1.5"
                        >
                          <Speaker className="w-3.5 h-3.5 text-[var(--daw-accent)]" />
                          <span>Audio Output Device</span>
                        </label>
                        <span className="text-[10px] font-mono text-[var(--daw-text-subtle)]">
                          Stereo 1/2
                        </span>
                      </div>
                      <select
                        id="pref-audio-output-select"
                        value={settings.outputDeviceId}
                        onChange={(e) => onUpdateSettings({ outputDeviceId: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-md bg-[var(--daw-bg)] border border-[var(--daw-border-strong)] text-[11.5px] font-mono text-[var(--daw-text)] focus:outline-none focus:border-[var(--daw-accent)] cursor-pointer"
                      >
                        {outputDevices.map((dev) => (
                          <option key={dev.deviceId} value={dev.deviceId}>
                            {dev.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </section>

                {/* Latency Summary & Measure */}
                <section className="rounded-lg bg-[var(--daw-surface)] border border-[var(--daw-border)] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11.5px] font-bold text-[var(--daw-text)]">
                      Latency Budget
                    </span>
                    <button
                      type="button"
                      onClick={handleRunLatencyTest}
                      disabled={liveMeasuring}
                      className="px-2.5 py-1 rounded bg-[var(--daw-surface-elevated)] hover:bg-[var(--daw-accent)] hover:text-[var(--daw-accent-ink)] border border-[var(--daw-border-strong)] text-[10.5px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <RefreshCw className={`w-3 h-3 ${liveMeasuring ? 'animate-spin' : ''}`} />
                      <span>{liveMeasuring ? 'Measuring...' : 'Measure Round-Trip'}</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center font-mono tabular-nums">
                    <div className="p-2.5 rounded bg-[var(--daw-bg)] border border-[var(--daw-border)]">
                      <div className="text-[9.5px] text-[var(--daw-text-subtle)] uppercase">
                        Input Latency
                      </div>
                      <div className="text-[14px] font-bold text-[var(--daw-text)]">
                        {latencyStats.inputLatencyMs.toFixed(2)} ms
                      </div>
                    </div>
                    <div className="p-2.5 rounded bg-[var(--daw-bg)] border border-[var(--daw-border)]">
                      <div className="text-[9.5px] text-[var(--daw-text-subtle)] uppercase">
                        Output Latency
                      </div>
                      <div className="text-[14px] font-bold text-[var(--daw-accent)]">
                        {latencyStats.outputLatencyMs.toFixed(2)} ms
                      </div>
                    </div>
                    <div className="p-2.5 rounded bg-[var(--daw-bg)] border border-[var(--daw-border)]">
                      <div className="text-[9.5px] text-[var(--daw-text-subtle)] uppercase">
                        Overall Round-Trip
                      </div>
                      <div className="text-[14px] font-bold text-[var(--daw-text)]">
                        {measuredLatencyMs !== null
                          ? `${measuredLatencyMs} ms`
                          : `${latencyStats.roundTripLatencyMs.toFixed(2)} ms`}
                      </div>
                    </div>
                  </div>
                </section>
              </div>
            )}

            {/* 2. INPUT & LIVE VOCAL RECORDING */}
            {activeCategory === 'recording' && (
              <div className="space-y-4">
                <section className="rounded-lg bg-[var(--daw-surface)] border border-[var(--daw-border)] p-4 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <span className="text-[11px] font-bold text-[var(--daw-text)] block">
                        Default Input Format (New Vocal Tracks)
                      </span>
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            { id: 'mono-left', label: 'Mono 1 (L)' },
                            { id: 'mono-right', label: 'Mono 2 (R)' },
                            { id: 'stereo', label: 'Stereo 1/2' },
                          ] as const
                        ).map((opt) => {
                          const active = recSettings.defaultChannelMode === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() =>
                                onUpdateSettings({
                                  recording: { ...recSettings, defaultChannelMode: opt.id },
                                })
                              }
                              className={`py-1.5 px-1.5 rounded text-[10.5px] font-semibold border cursor-pointer transition-colors ${
                                active
                                  ? 'bg-[var(--daw-accent)] border-[var(--daw-accent)] text-[var(--daw-accent-ink)]'
                                  : 'bg-[var(--daw-bg)] border-[var(--daw-border)] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <span className="text-[11px] font-bold text-[var(--daw-text)] block">
                        Default Input Monitoring
                      </span>
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            { id: 'in', label: 'In (Always)' },
                            { id: 'auto', label: 'Auto (Armed)' },
                            { id: 'off', label: 'Off (Mute)' },
                          ] as Array<{ id: AudioInputMonitoringMode; label: string }>
                        ).map((m) => {
                          const active = recSettings.defaultMonitoring === m.id;
                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() =>
                                onUpdateSettings({
                                  recording: { ...recSettings, defaultMonitoring: m.id },
                                })
                              }
                              className={`py-1.5 px-1.5 rounded text-[10.5px] font-semibold border cursor-pointer transition-colors ${
                                active
                                  ? 'bg-[var(--daw-accent)] border-[var(--daw-accent)] text-[var(--daw-accent-ink)]'
                                  : 'bg-[var(--daw-bg)] border-[var(--daw-border)] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
                              }`}
                            >
                              {m.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[var(--daw-border)]">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold text-[var(--daw-text)]">
                          Driver Recording Offset
                        </span>
                        <span className="font-mono tabular-nums text-[var(--daw-accent)]">
                          {recSettings.latencyCompensationMs} ms
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label="Driver Recording Latency Compensation"
                        min={0}
                        max={60}
                        step={1}
                        value={recSettings.latencyCompensationMs}
                        onChange={(e) =>
                          onUpdateSettings({
                            recording: {
                              ...recSettings,
                              latencyCompensationMs: Number(e.target.value),
                            },
                          })
                        }
                        className="w-full h-1.5 accent-[var(--daw-accent)] cursor-pointer"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold text-[var(--daw-text)]">
                          Take De-Click Edge Ramp
                        </span>
                        <span className="font-mono tabular-nums text-[var(--daw-accent)]">
                          {recSettings.declickFadeMs} ms
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label="Take De-Click Edge Ramp"
                        min={0}
                        max={15}
                        step={1}
                        value={recSettings.declickFadeMs}
                        onChange={(e) =>
                          onUpdateSettings({
                            recording: {
                              ...recSettings,
                              declickFadeMs: Number(e.target.value),
                            },
                          })
                        }
                        className="w-full h-1.5 accent-[var(--daw-accent)] cursor-pointer"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-[var(--daw-border)]">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSettings({
                          recording: {
                            ...recSettings,
                            exclusiveArm: !recSettings.exclusiveArm,
                          },
                        })
                      }
                      className="flex items-center justify-between p-3 rounded-lg bg-[var(--daw-bg)] border border-[var(--daw-border)] hover:border-[var(--daw-border-strong)] cursor-pointer"
                    >
                      <div className="text-left">
                        <div className="text-[11px] font-bold text-[var(--daw-text)]">
                          Exclusive Track Arm
                        </div>
                        <div className="text-[10px] text-[var(--daw-text-subtle)]">
                          Arming one track disarms others
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          recSettings.exclusiveArm
                            ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)]'
                            : 'bg-[var(--daw-surface-elevated)] text-[var(--daw-text-muted)]'
                        }`}
                      >
                        {recSettings.exclusiveArm ? 'ON' : 'OFF'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        onUpdateSettings({
                          recording: {
                            ...recSettings,
                            echoCancellation: !recSettings.echoCancellation,
                          },
                        })
                      }
                      className="flex items-center justify-between p-3 rounded-lg bg-[var(--daw-bg)] border border-[var(--daw-border)] hover:border-[var(--daw-border-strong)] cursor-pointer"
                    >
                      <div className="text-left">
                        <div className="text-[11px] font-bold text-[var(--daw-text)]">
                          Browser Echo Cancel Default
                        </div>
                        <div className="text-[10px] text-[var(--daw-text-subtle)]">
                          Off preserves raw studio condenser signal
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          recSettings.echoCancellation
                            ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)]'
                            : 'bg-[var(--daw-surface-elevated)] text-[var(--daw-text-muted)]'
                        }`}
                      >
                        {recSettings.echoCancellation ? 'ON' : 'RAW'}
                      </span>
                    </button>
                  </div>
                </section>
              </div>
            )}

            {/* 3. PLUGINS (VST3 / CLAP) */}
            {activeCategory === 'plugins' && (
              <div className="space-y-4">
                <section className="rounded-lg bg-[var(--daw-surface)] border border-[var(--daw-border)] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h4 className="text-[12px] font-bold text-[var(--daw-text)] flex items-center gap-1.5">
                        <Shield className="w-3.5 h-3.5 text-[var(--daw-accent)]" />
                        <span>CLAP & VST3 Crash Isolation Sandbox</span>
                      </h4>
                      <p className="text-[10.5px] text-[var(--daw-text-subtle)]">
                        Hosts third-party plugins in an isolated worker process so plugin faults cannot crash playback.
                      </p>
                    </div>
                    <button
                      type="button"
                      data-testid="plugin-sandbox-toggle"
                      onClick={() =>
                        onUpdateSettings({
                          pluginSandboxEnabled: !(settings.pluginSandboxEnabled ?? true),
                        })
                      }
                      className={`px-3 py-1.5 rounded-md text-[11px] font-bold border transition-colors cursor-pointer ${
                        (settings.pluginSandboxEnabled ?? true)
                          ? 'bg-[var(--daw-accent-soft)] border-[var(--daw-accent)] text-[var(--daw-accent)]'
                          : 'bg-[var(--daw-bg)] border-[var(--daw-border)] text-[var(--daw-text-muted)]'
                      }`}
                    >
                      {(settings.pluginSandboxEnabled ?? true)
                        ? 'Sandbox: ON (Isolated)'
                        : 'Sandbox: OFF (In-Process)'}
                    </button>
                  </div>

                  <div className="pt-3 border-t border-[var(--daw-border)] space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-[11px] text-[var(--daw-text-muted)]">
                        Blacklisted plugins:{' '}
                        <strong className="text-[var(--daw-text)] font-mono tabular-nums">
                          {blacklistedPlugins.length}
                        </strong>
                        {blacklistedPlugins.length > 0 && (
                          <span className="ml-2 text-[10px] text-amber-400 font-mono">
                            ({blacklistedPlugins.map((b) => b.path.split(/[\\/]/).pop()).join(', ')})
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          data-testid="add-custom-plugin-folder-btn"
                          onClick={async () => {
                            const folder = await nativeBridge.pickCustomPluginFolder();
                            if (folder) {
                              const prev = settings.customPluginFolders ?? [];
                              if (!prev.includes(folder)) {
                                onUpdateSettings({ customPluginFolders: [...prev, folder] });
                              }
                            }
                          }}
                          className="px-2.5 py-1.5 rounded-md bg-[var(--daw-bg)] hover:bg-[var(--daw-surface-elevated)] border border-[var(--daw-border-strong)] text-[11px] font-semibold text-[var(--daw-text)] cursor-pointer"
                        >
                          + Add Custom Folder
                        </button>
                        <button
                          type="button"
                          data-testid="rescan-blacklisted-plugins-btn"
                          disabled={isRescanningBlacklisted}
                          onClick={async () => {
                            setIsRescanningBlacklisted(true);
                            try {
                              const next = await nativeBridge.fetchOrScanNativePlugins({
                                rescanBlacklisted: true,
                                customFolders: settings.customPluginFolders,
                              });
                              setBlacklistedPlugins(next.blacklist);
                            } finally {
                              setIsRescanningBlacklisted(false);
                            }
                          }}
                          className="px-2.5 py-1.5 rounded-md bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-[11px] font-semibold text-amber-300 flex items-center gap-1 cursor-pointer"
                        >
                          <RefreshCw
                            className={`w-3 h-3 ${isRescanningBlacklisted ? 'animate-spin' : ''}`}
                          />
                          <span>Rescan Blacklisted</span>
                        </button>
                      </div>
                    </div>

                    {(settings.customPluginFolders?.length ?? 0) > 0 && (
                      <div className="space-y-1 pt-2">
                        {settings.customPluginFolders!.map((folder) => (
                          <div
                            key={folder}
                            className="flex items-center justify-between px-2.5 py-1 rounded bg-[var(--daw-bg)] border border-[var(--daw-border)] text-[10.5px] font-mono text-[var(--daw-text-muted)]"
                          >
                            <span className="truncate">{folder}</span>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateSettings({
                                  customPluginFolders: (settings.customPluginFolders || []).filter(
                                    (f) => f !== folder
                                  ),
                                })
                              }
                              className="text-[var(--daw-text-subtle)] hover:text-red-400 cursor-pointer ml-2"
                            >
                              Remove
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </section>
              </div>
            )}

            {/* 4. RECORD, WARP & AUTOMATION */}
            {activeCategory === 'warp' && (
              <div className="space-y-4">
                <section
                  data-testid="audio-settings-warping-section"
                  className="rounded-lg bg-[var(--daw-surface)] border border-[var(--daw-border)] p-4 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11.5px] font-bold text-[var(--daw-text)]">
                      Warping & BPM Sync Behavior
                    </span>
                    <span className="text-[10px] font-mono text-[var(--daw-text-subtle)]">
                      Auto-Warp on Sample Drop
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <span className="text-[10.5px] font-semibold text-[var(--daw-text-muted)] block">
                        Auto-Warp Long Samples
                      </span>
                      <div className="grid grid-cols-3 gap-1.5">
                        {([
                          { id: 'on' as AutoWarpMode, label: 'Auto On' },
                          { id: 'smart' as AutoWarpMode, label: 'Smart Ask' },
                          { id: 'off' as AutoWarpMode, label: 'Keep Raw' },
                        ]).map((opt) => {
                          const active = warpSettings.autoWarpMode === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              data-testid={`warp-mode-${opt.id}`}
                              onClick={() =>
                                onUpdateSettings({
                                  warping: { ...warpSettings, autoWarpMode: opt.id },
                                })
                              }
                              className={`py-1.5 px-2 rounded text-[11px] font-bold border transition-colors cursor-pointer ${
                                active
                                  ? 'bg-[var(--daw-accent)] border-[var(--daw-accent)] text-[var(--daw-accent-ink)]'
                                  : 'bg-[var(--daw-bg)] hover:bg-[var(--daw-surface-elevated)] border-[var(--daw-border)] text-[var(--daw-text-muted)]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="default-warp-algo"
                        className="text-[10.5px] font-semibold text-[var(--daw-text-muted)] block"
                      >
                        Default Stretch Algorithm
                      </label>
                      <select
                        id="default-warp-algo"
                        aria-label="Default Warp Algorithm"
                        data-testid="default-warp-algorithm-select"
                        value={warpSettings.defaultWarpAlgorithm}
                        onChange={(e) =>
                          onUpdateSettings({
                            warping: {
                              ...warpSettings,
                              defaultWarpAlgorithm: e.target.value as WarpAlgorithm,
                            },
                          })
                        }
                        className="w-full px-2.5 py-1.5 rounded-md bg-[var(--daw-bg)] border border-[var(--daw-border-strong)] text-[11.5px] font-mono text-[var(--daw-text)] focus:outline-none focus:border-[var(--daw-accent)] cursor-pointer"
                      >
                        <option value="transient">Transient / Beats (Drums)</option>
                        <option value="tonal">Tonal (Vocals & Bass)</option>
                        <option value="complex">Complex Pro (Full Mix)</option>
                        <option value="repitch">Repitch (Vinyl Turntable)</option>
                      </select>
                    </div>
                  </div>
                </section>

                {/* Knob-Triggered Automation Auto-Close */}
                <section className="rounded-lg bg-[var(--daw-surface)] border border-[var(--daw-border)] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[11.5px] font-bold text-[var(--daw-text)]">
                        Knob-Triggered Automation Auto-Close
                      </div>
                      <div className="text-[10.5px] text-[var(--daw-text-subtle)]">
                        Automatically hides automation overlay after Sound/Universal Knob tinkering stops. Manual "A" toggle always stays open.
                      </div>
                    </div>
                    <button
                      type="button"
                      data-testid="knob-autoclose-toggle"
                      onClick={() =>
                        onUpdateSettings({
                          workflow: {
                            ...wfSettings,
                            knobAutomationAutoCloseEnabled:
                              !wfSettings.knobAutomationAutoCloseEnabled,
                          },
                        })
                      }
                      className={`px-3 py-1.5 rounded-md text-[11px] font-bold border cursor-pointer transition-colors ${
                        wfSettings.knobAutomationAutoCloseEnabled
                          ? 'bg-[var(--daw-accent)] border-[var(--daw-accent)] text-[var(--daw-accent-ink)]'
                          : 'bg-[var(--daw-bg)] border-[var(--daw-border)] text-[var(--daw-text-muted)]'
                      }`}
                    >
                      {wfSettings.knobAutomationAutoCloseEnabled ? 'Enabled' : 'Disabled'}
                    </button>
                  </div>

                  {wfSettings.knobAutomationAutoCloseEnabled && (
                    <div className="pt-2 border-t border-[var(--daw-border)] space-y-1.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-[var(--daw-text-muted)] font-semibold">
                          Auto-Close Idle Delay
                        </span>
                        <span className="font-mono tabular-nums text-[var(--daw-accent)]">
                          {(wfSettings.knobAutomationAutoCloseDelayMs / 1000).toFixed(1)} s
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label="Knob Automation Auto-Close Delay"
                        min={1800}
                        max={5000}
                        step={100}
                        value={wfSettings.knobAutomationAutoCloseDelayMs}
                        onChange={(e) =>
                          onUpdateSettings({
                            workflow: {
                              ...wfSettings,
                              knobAutomationAutoCloseDelayMs: Number(e.target.value),
                            },
                          })
                        }
                        className="w-full h-1.5 accent-[var(--daw-accent)] cursor-pointer"
                      />
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* 5. MIDI & SYNC */}
            {activeCategory === 'midi' && (
              <div className="space-y-4">
                <section className="rounded-lg bg-[var(--daw-surface)] border border-[var(--daw-border)] p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-[11.5px] font-bold text-[var(--daw-text)]">
                        Hardware MIDI Controllers
                      </div>
                      <div className="text-[10.5px] text-[var(--daw-text-subtle)]">
                        {midiDevicesCount > 0
                          ? `${midiDevicesCount} WebMIDI port(s) detected`
                          : 'Connect Launchkey, MPK, KeyLab, or any USB MIDI device'}
                      </div>
                    </div>
                    {onOpenMidiSettings && (
                      <button
                        type="button"
                        data-testid="preferences-open-midi-studio-btn"
                        onClick={() => {
                          onClose();
                          onOpenMidiSettings();
                        }}
                        className="px-3 py-1.5 rounded-md bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] text-[11px] font-bold cursor-pointer"
                      >
                        Open MIDI Mapping Studio
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[var(--daw-border)]">
                    <div className="space-y-1.5">
                      <span className="text-[11px] font-bold text-[var(--daw-text)] block">
                        Takeover Mode
                      </span>
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            { id: 'none', label: 'None' },
                            { id: 'pickup', label: 'Pick-Up' },
                            { id: 'value_scaling', label: 'Scaling' },
                          ] as Array<{ id: MidiTakeoverMode; label: string }>
                        ).map((mode) => {
                          const active = wfSettings.midiTakeoverMode === mode.id;
                          return (
                            <button
                              key={mode.id}
                              type="button"
                              onClick={() =>
                                onUpdateSettings({
                                  workflow: { ...wfSettings, midiTakeoverMode: mode.id },
                                })
                              }
                              className={`py-1.5 px-2 rounded text-[10.5px] font-semibold border cursor-pointer transition-colors ${
                                active
                                  ? 'bg-[var(--daw-accent)] border-[var(--daw-accent)] text-[var(--daw-accent-ink)]'
                                  : 'bg-[var(--daw-bg)] border-[var(--daw-border)] text-[var(--daw-text-muted)]'
                              }`}
                            >
                              {mode.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <span className="text-[11px] font-bold text-[var(--daw-text)] block">
                        Velocity Response Curve
                      </span>
                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            { id: 'soft', label: 'Soft' },
                            { id: 'linear', label: 'Linear' },
                            { id: 'hard', label: 'Hard' },
                          ] as Array<{ id: MidiVelocityCurve; label: string }>
                        ).map((curve) => {
                          const active = wfSettings.midiVelocityCurve === curve.id;
                          return (
                            <button
                              key={curve.id}
                              type="button"
                              onClick={() =>
                                onUpdateSettings({
                                  workflow: { ...wfSettings, midiVelocityCurve: curve.id },
                                })
                              }
                              className={`py-1.5 px-2 rounded text-[10.5px] font-semibold border cursor-pointer transition-colors ${
                                active
                                  ? 'bg-[var(--daw-accent)] border-[var(--daw-accent)] text-[var(--daw-accent-ink)]'
                                  : 'bg-[var(--daw-bg)] border-[var(--daw-border)] text-[var(--daw-text-muted)]'
                              }`}
                            >
                              {curve.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </section>
              </div>
            )}

            {/* 6. LOOK & DISPLAY */}
            {activeCategory === 'look' && (
              <div className="space-y-4">
                <section className="rounded-lg bg-[var(--daw-surface)] border border-[var(--daw-border)] p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-[11.5px] font-bold text-[var(--daw-text)]">
                        Appearance Polarity & Studio Theme
                      </div>
                      <div className="text-[10.5px] text-[var(--daw-text-subtle)]">
                        Live switching across all 7 studio color palettes
                      </div>
                    </div>

                    <div className="flex items-center gap-1 p-1 rounded-md bg-[var(--daw-bg)] border border-[var(--daw-border)]">
                      {(['dark', 'light'] as const).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          data-testid={`preferences-colormode-${mode}`}
                          onClick={() => onChangeColorMode?.(mode)}
                          className={`px-3 py-1 rounded text-[10.5px] font-bold capitalize cursor-pointer transition-colors ${
                            colorMode === mode
                              ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)]'
                              : 'text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
                          }`}
                        >
                          {mode}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {DAW_THEMES.map((theme) => {
                      const active = dawThemeId === theme.id;
                      const swatch = colorMode === 'light' ? theme.light : theme;
                      return (
                        <button
                          key={theme.id}
                          type="button"
                          onClick={() => onChangeDawTheme?.(theme.id)}
                          className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                            active
                              ? 'bg-[var(--daw-accent-soft)] border-[var(--daw-accent)] text-[var(--daw-text)]'
                              : 'bg-[var(--daw-bg)] hover:bg-[var(--daw-surface-elevated)] border-[var(--daw-border)] text-[var(--daw-text-muted)]'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 mb-1">
                            <span
                              className="w-3 h-3 rounded-full border border-white/20 shrink-0"
                              style={{ backgroundColor: swatch.accent }}
                            />
                            <span className="text-[11px] font-bold truncate">{theme.name}</span>
                          </div>
                          <div className="text-[9.5px] text-[var(--daw-text-subtle)] truncate">
                            {theme.subtitle}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* Glass, Glow & Density */}
                <section className="rounded-lg bg-[var(--daw-surface)] border border-[var(--daw-border)] p-4 space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold text-[var(--daw-text)]">Liquid Glass Depth</span>
                        <span className="font-mono tabular-nums text-[var(--daw-accent)]">
                          {Math.round(glassBlend * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label="Liquid Glass Translucency"
                        min={0}
                        max={1}
                        step={0.05}
                        value={glassBlend}
                        onChange={(e) => onChangeGlassBlend?.(Number(e.target.value))}
                        className="w-full h-1.5 accent-[var(--daw-accent)] cursor-pointer"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold text-[var(--daw-text)]">Global Specular Glow</span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono tabular-nums text-[var(--daw-accent)]">
                            {Math.round(globalGlowLevel * 100)}%
                          </span>
                          <button
                            type="button"
                            onClick={() => onSetGlobalGlow?.(!globalGlowEnabled)}
                            className={`px-2 py-0.5 rounded text-[9.5px] font-bold cursor-pointer ${
                              globalGlowEnabled
                                ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)]'
                                : 'bg-[var(--daw-bg)] border border-[var(--daw-border)] text-[var(--daw-text-muted)]'
                            }`}
                          >
                            {globalGlowEnabled ? 'ON' : 'OFF'}
                          </button>
                        </div>
                      </div>
                      <input
                        type="range"
                        aria-label="Global Specular Glow Intensity"
                        min={0.1}
                        max={1}
                        step={0.05}
                        value={globalGlowLevel}
                        onChange={(e) => {
                          if (!globalGlowEnabled) onSetGlobalGlow?.(true);
                          onChangeGlobalGlowLevel?.(Number(e.target.value));
                        }}
                        className="w-full h-1.5 accent-[var(--daw-accent)] cursor-pointer"
                      />
                    </div>
                  </div>

                  {displaySettings && onChangeDisplaySettings && (
                    <div className="space-y-3 pt-3 border-t border-[var(--daw-border)]">
                      <div className="space-y-1.5">
                        <span className="text-[11px] font-bold text-[var(--daw-text)] block">
                          Screen Density & Workspace Scale
                        </span>
                        <div className="grid grid-cols-4 gap-1.5">
                          {DAW_DENSITY_PRESETS.map((preset) => {
                            const active = displaySettings.densityPreset === preset.id;
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() =>
                                  onChangeDisplaySettings({
                                    ...displaySettings,
                                    densityPreset: preset.id,
                                    uiScale: preset.scale,
                                  })
                                }
                                className={`py-1.5 px-2 rounded text-[10.5px] font-semibold border cursor-pointer ${
                                  active
                                    ? 'bg-[var(--daw-accent)] border-[var(--daw-accent)] text-[var(--daw-accent-ink)]'
                                    : 'bg-[var(--daw-bg)] border-[var(--daw-border)] text-[var(--daw-text-muted)]'
                                }`}
                              >
                                {preset.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[10.5px]">
                            <span className="text-[var(--daw-text-muted)] font-semibold">
                              UI Zoom Scale
                            </span>
                            <span className="font-mono tabular-nums text-[var(--daw-accent)]">
                              {Math.round(displaySettings.uiScale * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            aria-label="UI Zoom Scale"
                            min={0.8}
                            max={1.2}
                            step={0.02}
                            value={displaySettings.uiScale}
                            onChange={(e) =>
                              onChangeDisplaySettings({
                                ...displaySettings,
                                densityPreset: 'custom',
                                uiScale: Number(e.target.value),
                              })
                            }
                            className="w-full h-1.5 accent-[var(--daw-accent)] cursor-pointer"
                          />
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[10.5px]">
                            <span className="text-[var(--daw-text-muted)] font-semibold">
                              Grid Line Visibility
                            </span>
                            <span className="font-mono tabular-nums text-[var(--daw-accent)]">
                              {Math.round(displaySettings.gridVisibility * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            aria-label="Grid Line Visibility"
                            min={0.2}
                            max={1.4}
                            step={0.05}
                            value={displaySettings.gridVisibility}
                            onChange={(e) =>
                              onChangeDisplaySettings({
                                ...displaySettings,
                                gridVisibility: Number(e.target.value),
                              })
                            }
                            className="w-full h-1.5 accent-[var(--daw-accent)] cursor-pointer"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-[var(--daw-border)]">
                    <button
                      type="button"
                      onClick={onToggleAutoHidePanels}
                      className="flex items-center justify-between p-3 rounded-lg bg-[var(--daw-bg)] border border-[var(--daw-border)] hover:border-[var(--daw-border-strong)] cursor-pointer"
                    >
                      <div className="text-left">
                        <div className="text-[11px] font-bold text-[var(--daw-text)]">
                          Auto-Hide Side Panels
                        </div>
                        <div className="text-[10px] text-[var(--daw-text-subtle)]">
                          Maximize arrangement canvas space
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          autoHidePanels
                            ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)]'
                            : 'bg-[var(--daw-surface-elevated)] text-[var(--daw-text-muted)]'
                        }`}
                      >
                        {autoHidePanels ? 'ON' : 'PINNED'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={onToggleTrackControlsPlacement}
                      className="flex items-center justify-between p-3 rounded-lg bg-[var(--daw-bg)] border border-[var(--daw-border)] hover:border-[var(--daw-border-strong)] cursor-pointer"
                    >
                      <div className="text-left">
                        <div className="text-[11px] font-bold text-[var(--daw-text)]">
                          Track Controls Location
                        </div>
                        <div className="text-[10px] text-[var(--daw-text-subtle)]">
                          Timeline column vs bottom dock bar
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[var(--daw-surface-elevated)] text-[var(--daw-accent)] uppercase">
                        {trackControlsPlacement}
                      </span>
                    </button>
                  </div>
                </section>
              </div>
            )}

            {/* 7. LIBRARY & DEFAULTS */}
            {activeCategory === 'library' && (
              <div className="space-y-4">
                <section className="rounded-lg bg-[var(--daw-surface)] border border-[var(--daw-border)] p-4 space-y-4">
                  <div className="space-y-1.5">
                    <span className="text-[11.5px] font-bold text-[var(--daw-text)] block">
                      Project Auto-Save Cadence
                    </span>
                    <div className="grid grid-cols-5 gap-1.5">
                      {[
                        { sec: 0, label: 'Off' },
                        { sec: 15, label: '15s' },
                        { sec: 30, label: '30s' },
                        { sec: 60, label: '1m' },
                        { sec: 300, label: '5m' },
                      ].map((opt) => {
                        const active = autoSaveIntervalSec === opt.sec;
                        return (
                          <button
                            key={opt.sec}
                            type="button"
                            onClick={() => onChangeAutoSaveInterval?.(opt.sec)}
                            className={`py-1.5 px-2 rounded text-[11px] font-mono font-semibold border cursor-pointer ${
                              active
                                ? 'bg-[var(--daw-accent)] border-[var(--daw-accent)] text-[var(--daw-accent-ink)]'
                                : 'bg-[var(--daw-bg)] border-[var(--daw-border)] text-[var(--daw-text-muted)]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[var(--daw-border)]">
                    {onSaveProjectNow && (
                      <button
                        type="button"
                        onClick={onSaveProjectNow}
                        className="px-3 py-1.5 rounded-md bg-[var(--daw-bg)] hover:bg-[var(--daw-surface-elevated)] border border-[var(--daw-border-strong)] text-[11px] font-semibold text-[var(--daw-text)] flex items-center gap-1.5 cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5 text-[var(--daw-accent)]" />
                        <span>Save Session Now</span>
                      </button>
                    )}
                    {onExportProjectFile && (
                      <button
                        type="button"
                        onClick={onExportProjectFile}
                        className="px-3 py-1.5 rounded-md bg-[var(--daw-bg)] hover:bg-[var(--daw-surface-elevated)] border border-[var(--daw-border-strong)] text-[11px] font-semibold text-[var(--daw-text)] flex items-center gap-1.5 cursor-pointer"
                      >
                        <FolderOpen className="w-3.5 h-3.5 text-[var(--daw-accent)]" />
                        <span>Export .ablemini Backup</span>
                      </button>
                    )}
                  </div>

                  <div className="pt-3 border-t border-[var(--daw-border)] flex items-center justify-between gap-3">
                    <div>
                      <div className="text-[11.5px] font-bold text-[var(--daw-text)]">
                        Reset Engine & Workflow Preferences
                      </div>
                      <div className="text-[10.5px] text-[var(--daw-text-subtle)]">
                        Restores buffer, recording, warping, and auto-close settings to factory defaults.
                      </div>
                    </div>
                    <button
                      type="button"
                      data-testid="preferences-reset-defaults-btn"
                      onClick={() => {
                        onUpdateSettings(DEFAULT_AUDIO_SETTINGS);
                        onResetToDefaults?.();
                      }}
                      className="px-3 py-1.5 rounded-md bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-[11px] font-bold text-rose-300 flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reset Defaults</span>
                    </button>
                  </div>
                </section>
              </div>
            )}
          </main>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-5 py-3 bg-[var(--daw-surface-alt)] border-t border-[var(--daw-border)] shrink-0">
          <div className="text-[11px] text-[var(--daw-text-muted)] font-mono tabular-nums flex items-center gap-2">
            <Volume2 className="w-3.5 h-3.5 text-[var(--daw-accent)]" />
            <span>
              <strong className="text-[var(--daw-accent)]">{settings.sampleRate} Hz</strong> ·{' '}
              <strong className="text-[var(--daw-text)]">{settings.bufferSize} spls</strong> ·{' '}
              {latencyStats.bufferDurationMs.toFixed(2)} ms
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-md bg-[var(--daw-control-bg)] hover:bg-[var(--daw-control-hover-bg)] border border-[var(--daw-border)] text-[11.5px] font-semibold text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handleApplyEngineConfig}
              disabled={isApplying}
              className="px-4 py-1.5 rounded-md bg-[var(--daw-accent)] hover:opacity-95 text-[var(--daw-accent-ink)] text-[11.5px] font-bold flex items-center gap-1.5 transition-opacity cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{isApplying ? 'Applying...' : 'Apply Audio Engine'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
