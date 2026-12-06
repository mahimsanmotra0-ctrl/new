/**
 * AbleMini Pi Audio OS - Native CLAP (clack-host) & VST3 (vst3-rs) Plugin Bridge
 * Provides desktop IPC communication with `crates/plugin-host` (`plugin-scanner`, `plugin-sandbox-worker`)
 * plus browser-safe cached index, blacklist, custom folders, and WAM 2.0 fallback.
 */

import type { VstFormat, VstPluginDefinition, VstPluginType } from '../types/daw';

export interface NativeVstPlugin {
  plugin_id?: string;
  uniqueId: string;
  path: string;
  name: string;
  format: 'VST3' | 'VST2' | 'WAM' | 'CLAP';
  vendor: string;
  version?: string;
  category: 'Instrument' | 'Effect' | 'Analyzer' | 'Synth' | 'Dynamics' | 'EQ' | 'Reverb';
  has_sidechain?: boolean;
  numInputs: number;
  numOutputs: number;
  hasEditor: boolean;
  parameters: Array<{
    id: number | string;
    name: string;
    min: number;
    max: number;
    defaultValue: number;
    currentValue: number;
    unit?: string;
  }>;
}

export interface BlacklistedPluginEntry {
  path: string;
  format: 'CLAP' | 'VST3';
  reason: string;
  timestamp: number;
}

export interface NativePluginIndex {
  plugins: VstPluginDefinition[];
  blacklist: BlacklistedPluginEntry[];
  customFolders: string[];
  lastScanTimestamp: number;
}

const INDEX_STORAGE_KEY = 'ablemini_native_plugin_index_v1';
const FAVORITES_STORAGE_KEY = 'ablemini_plugin_favorites_v1';

function mapRawPluginToDefinition(raw: any): VstPluginDefinition {
  const format: VstFormat = raw.format === 'CLAP' ? 'CLAP' : 'VST3';
  const catLower = String(raw.category || '').toLowerCase();
  const type: VstPluginType =
    catLower === 'instrument' || catLower === 'synth' ? 'instrument' : 'effect';

  return {
    id: raw.plugin_id || raw.uniqueId || `native_${format.toLowerCase()}_${raw.name}`,
    pluginId: raw.plugin_id || raw.uniqueId,
    name: raw.name || 'Unnamed Plugin',
    vendor: raw.vendor || 'Unknown Vendor',
    version: raw.version || '1.0.0',
    format,
    type,
    category: raw.category || (type === 'instrument' ? 'Instrument' : 'Effect'),
    description: `${format} native plugin (${raw.vendor || 'Third-Party'})`,
    color: format === 'CLAP' ? '#38bdf8' : '#a855f7',
    path: raw.path,
    hasSidechain: Boolean(raw.has_sidechain),
    numInputs: Number(raw.num_inputs ?? raw.numInputs ?? 2),
    numOutputs: Number(raw.num_outputs ?? raw.numOutputs ?? 2),
    latencySamples: Number(raw.latency_samples ?? 0),
    isNative: true,
    parameters: Array.isArray(raw.parameters)
      ? raw.parameters.map((p: any) => ({
          id: String(p.id),
          name: String(p.name || 'Param'),
          value: Number(p.currentValue ?? p.default_normalized ?? 0.5),
          min: Number(p.min ?? 0),
          max: Number(p.max ?? 1),
          defaultValue: Number(p.defaultValue ?? p.default_normalized ?? 0.5),
          unit: p.unit || '',
        }))
      : [
          { id: 'macro_1', name: 'Macro 1', value: 0.5, min: 0, max: 1, defaultValue: 0.5 },
          { id: 'macro_2', name: 'Macro 2', value: 0.5, min: 0, max: 1, defaultValue: 0.5 },
        ],
    presets: [{ name: 'Init Patch', parameters: {} }],
  };
}

export class NativeVstBridge {
  private static instance: NativeVstBridge;
  private isElectron: boolean = false;
  private ipcRenderer: any = null;

  private constructor() {
    if (typeof window !== 'undefined' && (window as any).process?.type === 'renderer') {
      try {
        this.ipcRenderer = (window as any).require('electron').ipcRenderer;
        this.isElectron = true;
      } catch {
        this.isElectron = false;
      }
    }
  }

  public static getInstance(): NativeVstBridge {
    if (!NativeVstBridge.instance) {
      NativeVstBridge.instance = new NativeVstBridge();
    }
    return NativeVstBridge.instance;
  }

  public isNativeHostAvailable(): boolean {
    return this.isElectron && Boolean(this.ipcRenderer);
  }

  public loadCachedIndex(): NativePluginIndex {
    try {
      const raw = localStorage.getItem(INDEX_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          plugins: Array.isArray(parsed.plugins) ? parsed.plugins : [],
          blacklist: Array.isArray(parsed.blacklist) ? parsed.blacklist : [],
          customFolders: Array.isArray(parsed.customFolders) ? parsed.customFolders : [],
          lastScanTimestamp: Number(parsed.lastScanTimestamp || 0),
        };
      }
    } catch {
      // ignore
    }
    return { plugins: [], blacklist: [], customFolders: [], lastScanTimestamp: 0 };
  }

  public saveCachedIndex(index: NativePluginIndex): void {
    try {
      localStorage.setItem(INDEX_STORAGE_KEY, JSON.stringify(index));
    } catch {
      // quota
    }
  }

  public getFavoritePluginIds(): string[] {
    try {
      const raw = localStorage.getItem(FAVORITES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
      }
    } catch {
      // ignore
    }
    return [];
  }

  public toggleFavoritePlugin(pluginId: string): string[] {
    const current = new Set(this.getFavoritePluginIds());
    if (current.has(pluginId)) {
      current.delete(pluginId);
    } else {
      current.add(pluginId);
    }
    const next = Array.from(current);
    try {
      localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
    return next;
  }

  public async fetchOrScanNativePlugins(options?: {
    rescanBlacklisted?: boolean;
    customFolders?: string[];
  }): Promise<NativePluginIndex> {
    const local = this.loadCachedIndex();
    if (this.isElectron && this.ipcRenderer) {
      try {
        const res = await this.ipcRenderer.invoke('plugin-host:scan', {
          rescanBlacklisted: Boolean(options?.rescanBlacklisted),
          customFolders: options?.customFolders ?? local.customFolders,
        });
        if (res?.index) {
          const mapped: NativePluginIndex = {
            plugins: (res.index.plugins || []).map(mapRawPluginToDefinition),
            blacklist: res.index.blacklist || [],
            customFolders: res.index.custom_folders || local.customFolders,
            lastScanTimestamp: Date.now(),
          };
          this.saveCachedIndex(mapped);
          return mapped;
        }
      } catch (err) {
        console.error('Failed to scan native CLAP/VST3 plugins:', err);
      }
    }
    if (options?.rescanBlacklisted) {
      const cleared: NativePluginIndex = { ...local, blacklist: [], lastScanTimestamp: Date.now() };
      this.saveCachedIndex(cleared);
      return cleared;
    }
    return local;
  }

  public async pickCustomPluginFolder(): Promise<string | null> {
    if (this.isElectron && this.ipcRenderer) {
      try {
        const res = await this.ipcRenderer.invoke('plugin-host:pick-folder');
        if (!res?.canceled && res?.folder) {
          return res.folder;
        }
      } catch {
        // ignore
      }
    }
    return null;
  }

  public async scanNativeDirectory(directoryPath: string): Promise<NativeVstPlugin[]> {
    if (this.isElectron && this.ipcRenderer) {
      try {
        const res = await this.ipcRenderer.invoke('vst:scan-directory', directoryPath);
        return res.plugins || [];
      } catch (err) {
        console.error('Failed to scan native VST directory:', err);
      }
    }
    return [];
  }

  public async instantiatePlugin(
    pluginPath: string,
    format: VstFormat = 'VST3',
    sandboxed: boolean = true
  ): Promise<{ instanceId: string } | null> {
    if (this.isElectron && this.ipcRenderer) {
      try {
        return await this.ipcRenderer.invoke('vst:instantiate', {
          pluginPath,
          format,
          sandboxed,
        });
      } catch (err) {
        console.error('Failed to instantiate native plugin:', err);
      }
    }
    return { instanceId: `vst_web_${Date.now()}` };
  }

  public async savePresetDialog(
    defaultName: string,
    format: VstFormat,
    dataBase64: string
  ): Promise<boolean> {
    if (this.isElectron && this.ipcRenderer) {
      try {
        const res = await this.ipcRenderer.invoke('plugin-host:save-preset', {
          defaultName,
          format,
          dataBase64,
        });
        return !res?.canceled;
      } catch {
        return false;
      }
    }
    return false;
  }

  public async loadPresetDialog(format: VstFormat): Promise<string | null> {
    if (this.isElectron && this.ipcRenderer) {
      try {
        const res = await this.ipcRenderer.invoke('plugin-host:load-preset', { format });
        if (!res?.canceled && typeof res?.dataBase64 === 'string') {
          return res.dataBase64;
        }
      } catch {
        return null;
      }
    }
    return null;
  }

  public async loadWamPlugin(url: string, audioCtx: AudioContext): Promise<AudioNode | null> {
    try {
      const wamModule = await import(/* @vite-ignore */ url);
      if (wamModule.default?.createInstance) {
        const instance = await wamModule.default.createInstance(audioCtx);
        return instance.audioNode || null;
      }
    } catch (err) {
      console.warn('WAM plugin dynamic import fallback:', err);
    }
    return null;
  }
}
