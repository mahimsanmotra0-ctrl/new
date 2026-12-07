/**
 * AbleMini Pi Audio OS - Low-Latency Live Microphone & Line Audio Recorder
 * Captures uncompressed Float32 PCM via WebAudio (AudioWorklet with ScriptProcessor fallback),
 * streams real-time waveform peaks for live timeline drawing, applies latency compensation
 * and cosine de-clicking, and routes optional live input monitoring through track FX.
 */

import type { AudioInputChannelMode } from '../types/daw';
import type { AudioDeviceOption } from '../utils/audioDriverSettings';
import { finalizeCapturedPcmTake, type LiveRecordedTakeResult } from '../utils/liveRecordingMath';

const CAPTURE_WORKLET_CODE = `
class AbleMiniLiveCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._active = true;
    this.port.onmessage = (e) => {
      if (e.data && e.data.type === 'stop') {
        this._active = false;
      }
    };
  }
  process(inputs) {
    if (!this._active) return false;
    const input = inputs[0];
    if (input && input.length > 0 && input[0] && input[0].length > 0) {
      const left = new Float32Array(input[0]);
      const right = input[1] ? new Float32Array(input[1]) : new Float32Array(input[0]);
      this.port.postMessage({ left, right }, [left.buffer, right.buffer]);
    }
    return true;
  }
}
registerProcessor('ablemini-live-capture-processor', AbleMiniLiveCaptureProcessor);
`;

export interface LiveInputSessionConfig {
  deviceId?: string;
  channelMode?: AudioInputChannelMode;
  inputGainLinear?: number;
  echoCancellation?: boolean;
}

export interface StartLiveRecordingParams extends LiveInputSessionConfig {
  ctx: AudioContext;
  trackId: string;
  bpm: number;
  startBeat: number;
  latencyCompensationMs: number;
  declickFadeMs: number;
  monitorEnabled: boolean;
  monitorDest?: AudioNode | null;
}

export interface LiveRecordingPreviewSnapshot {
  trackId: string;
  startBeat: number;
  durationBeats: number;
  peaks: number[];
  liveInputLevel: number;
}

export class LiveAudioRecorder {
  private static instance: LiveAudioRecorder;

  private stream: MediaStream | null = null;
  private activeDeviceId: string = 'default';
  private activeEchoCancellation: boolean = false;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private trimGainNode: GainNode | null = null;
  private analyserNode: AnalyserNode | null = null;
  private monitorRouteGain: GainNode | null = null;
  private silentSinkGain: GainNode | null = null;
  private analyserBuf: Float32Array<ArrayBuffer> = new Float32Array(256);

  // Active recording state
  private workletRegisteredCtx: WeakSet<AudioContext> = new WeakSet();
  private captureNode: AudioWorkletNode | ScriptProcessorNode | null = null;
  private recordingCtx: AudioContext | null = null;
  private isRecordingFlag: boolean = false;
  private activeRecordingTrackId: string | null = null;
  private recordingStartBeat: number = 0;
  private recordingStartCtxTime: number = 0;
  private recordingBpm: number = 120;
  private recordingChannelMode: AudioInputChannelMode = 'mono-left';
  private recordingLatencyMs: number = 0;
  private recordingDeclickMs: number = 4;
  private recordingGainLinear: number = 1.0;

  private leftChunks: Float32Array[] = [];
  private rightChunks: Float32Array[] = [];
  private livePeaks: number[] = [];
  private livePeakAccumulator: number = 0;
  private livePeakSampleCounter: number = 0;

  public static getInstance(): LiveAudioRecorder {
    if (!LiveAudioRecorder.instance) {
      LiveAudioRecorder.instance = new LiveAudioRecorder();
    }
    return LiveAudioRecorder.instance;
  }

  public async enumerateInputDevices(requestPermissionIfNeeded: boolean = false): Promise<AudioDeviceOption[]> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
      return [
        {
          deviceId: 'default',
          label: 'Default Microphone / Line In',
          kind: 'audioinput',
        },
      ];
    }

    if (requestPermissionIfNeeded && navigator.mediaDevices.getUserMedia) {
      try {
        const tempStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        tempStream.getTracks().forEach((t) => t.stop());
      } catch {
        // Ignore; still enumerate whatever metadata browser exposes
      }
    }

    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const inputs: AudioDeviceOption[] = devices
        .filter((d) => d.kind === 'audioinput')
        .map((d, idx) => ({
          deviceId: d.deviceId || 'default',
          label: d.label || `Audio Input ${idx + 1}`,
          kind: 'audioinput' as const,
          groupId: d.groupId,
        }));

      if (inputs.length === 0) {
        inputs.push({
          deviceId: 'default',
          label: 'Default Microphone / Line In',
          kind: 'audioinput',
        });
      }
      return inputs;
    } catch {
      return [
        {
          deviceId: 'default',
          label: 'Default Microphone / Line In',
          kind: 'audioinput',
        },
      ];
    }
  }

  private async ensureStreamGraph(
    ctx: AudioContext,
    config: LiveInputSessionConfig,
    monitorEnabled: boolean,
    monitorDest?: AudioNode | null
  ): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Microphone input is not supported in this browser environment.');
    }

    const reqDeviceId = config.deviceId || 'default';
    const reqEcho = Boolean(config.echoCancellation);
    const hasLiveTrack =
      this.stream !== null &&
      this.stream.getAudioTracks().some((t) => t.readyState === 'live');

    const needsNewStream =
      !hasLiveTrack ||
      this.activeDeviceId !== reqDeviceId ||
      this.activeEchoCancellation !== reqEcho;

    if (needsNewStream) {
      this.teardownInputGraph();
      const audioConstraints: MediaTrackConstraints = {
        echoCancellation: reqEcho,
        noiseSuppression: reqEcho,
        autoGainControl: reqEcho,
        channelCount: config.channelMode === 'stereo' ? 2 : 1,
      };
      if (reqDeviceId && reqDeviceId !== 'default') {
        audioConstraints.deviceId = { exact: reqDeviceId };
      }
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
      this.activeDeviceId = reqDeviceId;
      this.activeEchoCancellation = reqEcho;
    }

    if (!this.sourceNode || this.sourceNode.context !== ctx) {
      if (this.sourceNode) {
        try {
          this.sourceNode.disconnect();
        } catch {
          // ignore
        }
      }
      this.sourceNode = ctx.createMediaStreamSource(this.stream!);
      this.trimGainNode = ctx.createGain();
      this.analyserNode = ctx.createAnalyser();
      this.analyserNode.fftSize = 256;
      this.analyserNode.smoothingTimeConstant = 0.4;
      this.monitorRouteGain = ctx.createGain();
      this.silentSinkGain = ctx.createGain();
      this.silentSinkGain.gain.value = 0;

      this.sourceNode.connect(this.trimGainNode);
      this.trimGainNode.connect(this.analyserNode);
      this.trimGainNode.connect(this.monitorRouteGain);
      this.silentSinkGain.connect(ctx.destination);
    }

    const gainLinear = Math.max(0.1, Math.min(4.0, config.inputGainLinear ?? 1.0));
    if (this.trimGainNode) {
      this.trimGainNode.gain.setTargetAtTime(gainLinear, ctx.currentTime, 0.01);
    }
    this.updateMonitorRouting(ctx, monitorEnabled, monitorDest);
  }

  public updateMonitorRouting(
    ctx: AudioContext,
    monitorEnabled: boolean,
    monitorDest?: AudioNode | null
  ): void {
    if (!this.monitorRouteGain) return;
    try {
      this.monitorRouteGain.disconnect();
    } catch {
      // ignore
    }
    const targetGain = monitorEnabled && monitorDest ? 1 : 0;
    this.monitorRouteGain.gain.setTargetAtTime(targetGain, ctx.currentTime, 0.01);
    if (monitorEnabled && monitorDest) {
      this.monitorRouteGain.connect(monitorDest);
    }
  }

  public async ensureLiveMeterPreview(
    ctx: AudioContext,
    config: LiveInputSessionConfig,
    monitorEnabled: boolean,
    monitorDest?: AudioNode | null
  ): Promise<void> {
    await this.ensureStreamGraph(ctx, config, monitorEnabled, monitorDest);
  }

  public getInputMeterPeak(): number {
    if (!this.analyserNode) return 0;
    this.analyserNode.getFloatTimeDomainData(this.analyserBuf);
    let pk = 0;
    for (let i = 0; i < this.analyserBuf.length; i++) {
      const a = Math.abs(this.analyserBuf[i]);
      if (a > pk) pk = a;
    }
    return Math.min(1, pk);
  }

  public isRecording(): boolean {
    return this.isRecordingFlag;
  }

  public getLiveRecordingSnapshot(currentPlayheadBeat?: number): LiveRecordingPreviewSnapshot | null {
    if (!this.isRecordingFlag || !this.activeRecordingTrackId) return null;
    const ctxNow = this.recordingCtx ? this.recordingCtx.currentTime : 0;
    const elapsedSec = Math.max(0, ctxNow - this.recordingStartCtxTime);
    const derivedBeats = elapsedSec * (this.recordingBpm / 60);
    const playheadSpan =
      typeof currentPlayheadBeat === 'number'
        ? Math.max(0.05, currentPlayheadBeat - this.recordingStartBeat)
        : derivedBeats;

    return {
      trackId: this.activeRecordingTrackId,
      startBeat: this.recordingStartBeat,
      durationBeats: Math.max(0.1, Math.max(derivedBeats, playheadSpan)),
      peaks: this.livePeaks.slice(-512),
      liveInputLevel: this.getInputMeterPeak(),
    };
  }

  private pushCapturedFrame(left: Float32Array, right: Float32Array, sampleRate: number) {
    this.leftChunks.push(left);
    this.rightChunks.push(right);

    const binSamples = Math.max(256, Math.round(sampleRate / 32)); // ~32 peak bars/sec
    for (let i = 0; i < left.length; i++) {
      const s = Math.max(Math.abs(left[i]), Math.abs(right[i]));
      if (s > this.livePeakAccumulator) this.livePeakAccumulator = s;
      this.livePeakSampleCounter += 1;
      if (this.livePeakSampleCounter >= binSamples) {
        this.livePeaks.push(Math.max(0.04, Math.min(1, this.livePeakAccumulator)));
        this.livePeakAccumulator = 0;
        this.livePeakSampleCounter = 0;
      }
    }
  }

  public async startRecording(params: StartLiveRecordingParams): Promise<void> {
    if (this.isRecordingFlag) {
      this.abortCaptureNode();
    }

    await this.ensureStreamGraph(
      params.ctx,
      {
        deviceId: params.deviceId,
        channelMode: params.channelMode,
        inputGainLinear: params.inputGainLinear,
        echoCancellation: params.echoCancellation,
      },
      params.monitorEnabled,
      params.monitorDest
    );

    this.leftChunks = [];
    this.rightChunks = [];
    this.livePeaks = [];
    this.livePeakAccumulator = 0;
    this.livePeakSampleCounter = 0;

    this.recordingCtx = params.ctx;
    this.activeRecordingTrackId = params.trackId;
    this.recordingStartBeat = Math.max(0, params.startBeat);
    this.recordingStartCtxTime = params.ctx.currentTime;
    this.recordingBpm = params.bpm || 120;
    this.recordingChannelMode = params.channelMode || 'mono-left';
    this.recordingLatencyMs = Math.max(0, params.latencyCompensationMs || 0);
    this.recordingDeclickMs = Math.max(0, params.declickFadeMs ?? 4);
    this.recordingGainLinear = Math.max(0.1, Math.min(4.0, params.inputGainLinear ?? 1.0));

    // Capture post-trim audio cleanly with AudioWorklet (fallback to ScriptProcessor if blocked)
    let workletMounted = false;
    if (params.ctx.audioWorklet && typeof Blob !== 'undefined' && typeof URL !== 'undefined') {
      try {
        if (!this.workletRegisteredCtx.has(params.ctx)) {
          const blob = new Blob([CAPTURE_WORKLET_CODE], { type: 'application/javascript' });
          const blobUrl = URL.createObjectURL(blob);
          try {
            await params.ctx.audioWorklet.addModule(blobUrl);
            this.workletRegisteredCtx.add(params.ctx);
          } finally {
            URL.revokeObjectURL(blobUrl);
          }
        }
        const worklet = new AudioWorkletNode(params.ctx, 'ablemini-live-capture-processor', {
          numberOfInputs: 1,
          numberOfOutputs: 1,
          channelCount: 2,
        });
        worklet.port.onmessage = (ev) => {
          if (!this.isRecordingFlag) return;
          const data = ev.data as { left?: Float32Array; right?: Float32Array };
          if (data?.left && data?.right) {
            this.pushCapturedFrame(data.left, data.right, params.ctx.sampleRate);
          }
        };
        this.trimGainNode!.connect(worklet);
        worklet.connect(this.silentSinkGain!);
        this.captureNode = worklet;
        workletMounted = true;
      } catch {
        workletMounted = false;
      }
    }

    if (!workletMounted) {
      const scriptNode = params.ctx.createScriptProcessor(1024, 2, 2);
      scriptNode.onaudioprocess = (ev) => {
        if (!this.isRecordingFlag) return;
        const inL = new Float32Array(ev.inputBuffer.getChannelData(0));
        const inR =
          ev.inputBuffer.numberOfChannels > 1
            ? new Float32Array(ev.inputBuffer.getChannelData(1))
            : new Float32Array(inL);
        this.pushCapturedFrame(inL, inR, params.ctx.sampleRate);
      };
      this.trimGainNode!.connect(scriptNode);
      scriptNode.connect(this.silentSinkGain!);
      this.captureNode = scriptNode;
    }

    this.isRecordingFlag = true;
  }

  private abortCaptureNode() {
    this.isRecordingFlag = false;
    if (this.captureNode) {
      try {
        if ('port' in this.captureNode) {
          this.captureNode.port.postMessage({ type: 'stop' });
        }
        this.captureNode.disconnect();
      } catch {
        // ignore
      }
      this.captureNode = null;
    }
  }

  public stopRecording(): {
    trackId: string;
    startBeat: number;
    take: LiveRecordedTakeResult;
  } | null {
    if (!this.isRecordingFlag || !this.activeRecordingTrackId) {
      this.abortCaptureNode();
      return null;
    }

    const trackId = this.activeRecordingTrackId;
    const startBeat = this.recordingStartBeat;
    const sampleRate = this.recordingCtx?.sampleRate || 48000;

    this.abortCaptureNode();
    this.activeRecordingTrackId = null;

    const take = finalizeCapturedPcmTake({
      leftChunks: this.leftChunks,
      rightChunks: this.rightChunks,
      sampleRate,
      bpm: this.recordingBpm,
      channelMode: this.recordingChannelMode,
      latencyCompensationMs: this.recordingLatencyMs,
      inputGainLinear: 1.0, // Already scaled live by trimGainNode before capture
      declickMs: this.recordingDeclickMs,
      applySoftSafetyLimiter: true,
    });

    this.leftChunks = [];
    this.rightChunks = [];
    this.livePeaks = [];

    if (!take) return null;
    return { trackId, startBeat, take };
  }

  public teardownInputGraph() {
    this.abortCaptureNode();
    try {
      this.sourceNode?.disconnect();
    } catch {
      // ignore
    }
    try {
      this.trimGainNode?.disconnect();
    } catch {
      // ignore
    }
    try {
      this.monitorRouteGain?.disconnect();
    } catch {
      // ignore
    }
    try {
      this.silentSinkGain?.disconnect();
    } catch {
      // ignore
    }
    this.sourceNode = null;
    this.trimGainNode = null;
    this.analyserNode = null;
    this.monitorRouteGain = null;
    this.silentSinkGain = null;

    if (this.stream) {
      this.stream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      this.stream = null;
    }
  }
}
