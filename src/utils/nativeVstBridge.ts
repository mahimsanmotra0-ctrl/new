/**
 * AbleMini Pi Audio OS - Native VST3 & Web Audio Module (WAM 2.0) Bridge
 * Provides desktop IPC communication with C++/JUCE wrapper processes for .vst3/.dll plugins
 * and browser-native Web Audio Module (WAM) standard instantiation.
 */

export interface NativeVstPlugin {
  path: string;
  name: string;
  format: 'VST3' | 'VST2' | 'WAM' | 'CLAP';
  vendor: string;
  category: 'Synth' | 'Effect' | 'Dynamics' | 'EQ' | 'Reverb';
  uniqueId: string;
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

export class NativeVstBridge {
  private static instance: NativeVstBridge;
  private isElectron: boolean = false;
  private ipcRenderer: any = null;

  private constructor() {
    // Check if running inside Electron desktop container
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

  /**
   * Scan native desktop VST3 directory
   */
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

  /**
   * Instantiate native VST3 plugin instance via C++/JUCE IPC bridge
   */
  public async instantiatePlugin(pluginPath: string): Promise<{ instanceId: string } | null> {
    if (this.isElectron && this.ipcRenderer) {
      try {
        return await this.ipcRenderer.invoke('vst:instantiate', { pluginPath });
      } catch (err) {
        console.error('Failed to instantiate native VST plugin:', err);
      }
    }
    return { instanceId: `vst_web_${Date.now()}` };
  }

  /**
   * Web Audio Module (WAM 2.0) loader
   */
  public async loadWamPlugin(url: string, audioCtx: AudioContext): Promise<AudioNode | null> {
    try {
      // Dynamic WAM module import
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
