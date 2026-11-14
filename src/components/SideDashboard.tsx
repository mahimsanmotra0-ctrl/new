/**
 * AbleMini Pi Audio OS - Studio Browser & Track Controls
 * Features:
 * - Two main action buttons: + Load Audio & + Blank MIDI
 * - 3 Clean Library Tabs: Instruments (All Synths & Soundfonts), Loops & Samples, and My Library (Permanent User Samples)
 * - Zero VST naming: all instruments are named cleanly (Wavetable Poly Synth, Modular Hybrid Synth, Grand Piano, Rhodes, etc.)
 * - Permanent User Sample Library saved in localStorage across all projects
 * - Removed confusing VST Effects Rack Dropper!
 * - 10-12 Quick Sound-Altering Knobs (Pitch, Cutoff, Resonance, Reverb, Delay, Drive, Punch, Attack, Release, Chorus, Pan, Volume)
 * - Smooth, unblocked scrolling with generous bottom padding so rotary knobs are always accessible
 * - Non-intrusive AdSense banner at bottom
 */

import React, { useRef, useState, useEffect } from 'react';
import {
  Plus,
  Upload,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Music,
  Sparkles,
  Layers,
  SlidersHorizontal,
  Volume2,
  Play,
  Square,
  Bookmark,
  FolderOpen,
  Power,
} from 'lucide-react';
import {
  KeyInstrumentId,
  KeyInstrumentSettings,
  MasterFxCardNode,
  MasterFxCategory,
  MasterFxChainNode,
  MasterFxId,
  Track,
} from '../types/daw';
import { RotaryKnob } from './RotaryKnob';
import { CustomSamplerPreset, getCustomSamplerPresets } from '../utils/presets';
import {
  GROUP_A_KEY_INSTRUMENTS,
  KeyInstrumentCatalogItem,
  createDefaultKeyInstrumentSettings,
} from '../utils/keyInstruments';
import { GROUP_C_SYNTH_INSTRUMENTS, isSynthInstrumentId } from '../utils/synthInstruments';
import { GROUP_D_ORCHESTRA_INSTRUMENTS, isOrchestraInstrumentId } from '../utils/orchestraInstruments';
import { GROUP_E_DRUM_VOCAL_INSTRUMENTS, isDrumVocalInstrumentId } from '../utils/drumVocalInstruments';
import { AETHER_WAVE_CATALOG_ITEM, isAetherWaveInstrumentId } from '../utils/aetherWave';
import {
  MASTER_FX_CATALOG,
  getCardActiveParams,
  getMasterFxCatalogItem,
} from '../utils/masterFxRack';
import { SOUNDFONT_INSTRUMENTS, SoundfontInstrument, SoundfontManager } from '../audio/SoundfontManager';
import {
  CATEGORIZED_SAMPLE_LIBRARY,
  SampleItem,
  generateSampleAudioBuffer,
} from '../utils/sampleLibrary';
import {
  getUserCustomSamples,
  saveUserCustomSample,
  deleteUserCustomSample,
  UserCustomSample,
} from '../utils/customSampleStorage';
import { AdSenseBanner } from './AdSenseBanner';
import { AudioEngine } from '../audio/AudioEngine';

interface SideDashboardProps {
  selectedTrack?: Track;
  onAddMidiTrack: () => void;
  onAddAudioSampleFile: (file: File) => void;
  onAddSampleItemTrack?: (sample: SampleItem) => void;
  onAddUserSampleTrack?: (userSample: UserCustomSample) => void;
  onAddInstrumentTrack?: (preset: {
    name: string;
    type: 'midi' | 'audio';
    instrumentType: 'piano' | 'rhodes' | 'pluck' | 'harpsichord' | 'organ' | 'guitar' | 'strings' | 'brass' | 'lead' | 'bass' | 'pad' | 'drums' | 'vocal' | 'sampler' | 'synth' | 'custom';
    color: string;
    keyInstrumentId?: KeyInstrumentId;
    instrumentSettings?: KeyInstrumentSettings;
    soundfontInstrumentId?: string;
    waveform?: 'sawtooth' | 'square' | 'triangle' | 'sine';
    attack?: number;
    release?: number;
    filterCutoff?: number;
    samplerPreset?: CustomSamplerPreset;
  }) => void;
  onAddMasterFxEffect?: (effectId: MasterFxId) => void;
  onInspectTrackFx?: (trackId: string, fxInstanceId: string) => void;
  onDeleteSelectedTrack: (trackId: string) => void;
  onUpdateTrack: (trackId: string, updates: Partial<Track>) => void;
}

function flattenTrackFxCards(chain?: MasterFxChainNode[]): Array<{ card: MasterFxCardNode; rackName?: string }> {
  if (!chain || chain.length === 0) return [];
  const list: Array<{ card: MasterFxCardNode; rackName?: string }> = [];
  for (const node of chain) {
    if (node.kind === 'effect') {
      list.push({ card: node });
    } else if (node.kind === 'rack') {
      for (const child of node.children) {
        list.push({ card: child, rackName: node.name });
      }
    }
  }
  return list;
}

function toggleFxCardBypassInChain(chain: MasterFxChainNode[], instanceId: string): MasterFxChainNode[] {
  return chain.map((node) => {
    if (node.kind === 'effect') {
      return node.instanceId === instanceId ? { ...node, enabled: !node.enabled } : node;
    }
    return {
      ...node,
      children: node.children.map((c) =>
        c.instanceId === instanceId ? { ...c, enabled: !c.enabled } : c
      ),
    };
  });
}

function removeFxCardInChain(chain: MasterFxChainNode[], instanceId: string): MasterFxChainNode[] {
  const next: MasterFxChainNode[] = [];
  for (const node of chain) {
    if (node.kind === 'effect') {
      if (node.instanceId !== instanceId) next.push(node);
    } else {
      const remaining = node.children.filter((c) => c.instanceId !== instanceId);
      if (remaining.length > 0) {
        next.push({ ...node, children: remaining });
      }
    }
  }
  return next;
}

export const SideDashboard: React.FC<SideDashboardProps> = ({
  selectedTrack,
  onAddMidiTrack,
  onAddAudioSampleFile,
  onAddSampleItemTrack,
  onAddUserSampleTrack,
  onAddInstrumentTrack,
  onAddMasterFxEffect,
  onInspectTrackFx,
  onDeleteSelectedTrack,
  onUpdateTrack,
}) => {
  const [isMinimized, setIsMinimized] = useState<boolean>(false);

  // 4 Primary Library Sections: Instruments, Loops & Sounds, FX Effects, My Library
  const [libraryTab, setLibraryTab] = useState<'instruments' | 'samples' | 'fx' | 'mylibrary'>('instruments');
  const [instrumentCategoryFilter, setInstrumentCategoryFilter] = useState<string>('All');
  const [sampleCategoryFilter, setSampleCategoryFilter] = useState<string>('Loops');

  // Permanent User Custom Samples state
  const [userSamples, setUserSamples] = useState<UserCustomSample[]>(() => getUserCustomSamples());
  const [isUploadingUserSample, setIsUploadingUserSample] = useState<boolean>(false);

  // Sample audition state
  const [auditioningSampleId, setAuditioningSampleId] = useState<string | null>(null);
  const activeAuditionSourceRef = useRef<AudioBufferSourceNode | null>(null);

  // Instrument audition state
  const [auditioningInstId, setAuditioningInstId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const userSampleInputRef = useRef<HTMLInputElement | null>(null);
  const samplerFileInputRef = useRef<HTMLInputElement | null>(null);

  const audioEngine = AudioEngine.getInstance();

  useEffect(() => {
    setUserSamples(getUserCustomSamples());
  }, []);

  const refreshUserSamples = () => {
    setUserSamples(getUserCustomSamples());
  };

  // Stop any playing audition
  const stopAudition = () => {
    if (activeAuditionSourceRef.current) {
      try {
        activeAuditionSourceRef.current.stop();
        activeAuditionSourceRef.current.disconnect();
      } catch {
        // already stopped
      }
      activeAuditionSourceRef.current = null;
    }
    setAuditioningSampleId(null);
    setAuditioningInstId(null);
  };

  // Sample Audition Player (Factory sample)
  const handleToggleAuditionSample = async (sample: SampleItem) => {
    if (auditioningSampleId === sample.id) {
      stopAudition();
      return;
    }

    stopAudition();
    await audioEngine.initContext();
    const ctx = audioEngine.getContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    try {
      const buffer = generateSampleAudioBuffer(ctx, sample);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      const gain = ctx.createGain();
      gain.gain.value = 0.85;
      source.connect(gain);
      gain.connect(ctx.destination);

      source.onended = () => {
        if (activeAuditionSourceRef.current === source) {
          activeAuditionSourceRef.current = null;
          setAuditioningSampleId(null);
        }
      };

      activeAuditionSourceRef.current = source;
      setAuditioningSampleId(sample.id);
      source.start();
    } catch {
      stopAudition();
    }
  };

  // Audition permanent user sample
  const handleToggleAuditionUserSample = async (smp: UserCustomSample) => {
    if (auditioningSampleId === smp.id) {
      stopAudition();
      return;
    }

    stopAudition();
    await audioEngine.initContext();
    const ctx = audioEngine.getContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    try {
      let buffer = audioEngine.getAudioBuffer(smp.bufferId);
      if (!buffer && smp.dataUrl) {
        const res = await fetch(smp.dataUrl);
        const arrayBuf = await res.arrayBuffer();
        buffer = await ctx.decodeAudioData(arrayBuf);
        audioEngine.storeAudioBuffer(smp.bufferId, buffer);
      }
      if (!buffer) return;

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      const gain = ctx.createGain();
      gain.gain.value = 0.85;
      source.connect(gain);
      gain.connect(ctx.destination);

      source.onended = () => {
        if (activeAuditionSourceRef.current === source) {
          activeAuditionSourceRef.current = null;
          setAuditioningSampleId(null);
        }
      };

      activeAuditionSourceRef.current = source;
      setAuditioningSampleId(smp.id);
      source.start();
    } catch {
      stopAudition();
    }
  };

  // Instrument Audition Player (Plays C4 chord / note)
  const handleAuditionInstrument = async (inst: SoundfontInstrument) => {
    stopAudition();
    await audioEngine.initContext();
    const ctx = audioEngine.getContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    setAuditioningInstId(inst.id);
    const sfm = SoundfontManager.getInstance();
    sfm.previewNote(ctx, inst.id, 60, 0.9, 0.85);

    setTimeout(() => {
      setAuditioningInstId((curr) => (curr === inst.id ? null : curr));
    }, 900);
  };

  // Add Instrument Track
  const handleAddSoundfontTrack = (inst: SoundfontInstrument) => {
    onAddInstrumentTrack?.({
      name: inst.name,
      type: 'midi',
      instrumentType:
        inst.category === 'Piano & Keys'
          ? 'piano'
          : inst.category === 'Guitar & Pluck'
          ? 'pluck'
          : inst.category === 'Bass'
          ? 'bass'
          : inst.category === 'Drums & Kits'
          ? 'drums'
          : 'synth',
      color: inst.color,
      soundfontInstrumentId: inst.id,
      waveform: inst.waveform || 'triangle',
      attack: inst.attack ?? 0.01,
      release: inst.release ?? 0.35,
      filterCutoff: inst.filterCutoff ?? 10000,
    });
  };

  // Preview Group A (audio) or Group C/D/E/Aether Wave (visual-only dummy preview, no sound)
  const handleAuditionKeyInstrument = async (item: KeyInstrumentCatalogItem) => {
    stopAudition();
    if (
      isSynthInstrumentId(item.id) ||
      isOrchestraInstrumentId(item.id) ||
      isDrumVocalInstrumentId(item.id) ||
      isAetherWaveInstrumentId(item.id)
    ) {
      setAuditioningInstId(item.id);
      setTimeout(() => {
        setAuditioningInstId((curr) => (curr === item.id ? null : curr));
      }, 600);
      return;
    }
    await audioEngine.initContext();
    const ctx = audioEngine.getContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    setAuditioningInstId(item.id);
    if (item.soundfontInstrumentId) {
      SoundfontManager.getInstance().previewNote(ctx, item.soundfontInstrumentId, 60, 0.75, 0.85);
    }
    setTimeout(() => {
      setAuditioningInstId((curr) => (curr === item.id ? null : curr));
    }, 750);
  };

  const handleAddKeyInstrumentTrack = (item: KeyInstrumentCatalogItem) => {
    const resolvedType =
      item.instrumentType === 'harpsichord' ||
      item.instrumentType === 'organ' ||
      item.instrumentType === 'rhodes' ||
      item.instrumentType === 'piano' ||
      item.instrumentType === 'lead' ||
      item.instrumentType === 'synth' ||
      item.instrumentType === 'pluck' ||
      item.instrumentType === 'pad' ||
      item.instrumentType === 'guitar' ||
      item.instrumentType === 'strings' ||
      item.instrumentType === 'brass' ||
      item.instrumentType === 'drums' ||
      item.instrumentType === 'vocal'
        ? item.instrumentType
        : 'piano';
    onAddInstrumentTrack?.({
      name: item.name,
      type: 'midi',
      instrumentType: resolvedType,
      color: item.color,
      keyInstrumentId: item.id,
      instrumentSettings: createDefaultKeyInstrumentSettings(item.id),
      soundfontInstrumentId: item.soundfontInstrumentId,
      waveform: item.waveform,
      attack: item.attack,
      release: item.release,
      filterCutoff: item.filterCutoff,
    });
  };

  // Upload to Permanent My Library
  const handleUploadUserCustomSample = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploadingUserSample(true);
    try {
      const saved = await saveUserCustomSample(file, 'My Samples');
      refreshUserSamples();
      setLibraryTab('mylibrary');
    } catch {
      alert(`Could not process "${file.name}". Please ensure it is a valid audio file.`);
    } finally {
      setIsUploadingUserSample(false);
      e.target.value = '';
    }
  };

  const handleDeleteUserSample = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    deleteUserCustomSample(id);
    refreshUserSamples();
  };

  if (isMinimized) {
    return (
      <div className="w-7 bg-[#181b1a] border-r border-[#242b27] flex flex-col items-center py-2 select-none shrink-0">
        <button
          onClick={() => setIsMinimized(false)}
          className="text-[#7e8f86] hover:text-[#57d99f] p-1 rounded"
          title="Open Studio Browser"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    );
  }

  const instrumentCategories = [
    'All',
    'Synthesizers',
    'Piano & Keys',
    'Guitar & Pluck',
    'Bass',
    'Strings & Ensemble',
    'Brass & Winds',
  ];

  // Core Real Synthesizers (Clean naming without VST labels)
  const coreSynthesizers: SoundfontInstrument[] = [
    {
      id: 'synth_wavetable_poly',
      name: 'Wavetable Poly Synth',
      category: 'Synths & Pads',
      gmProgram: 81,
      color: '#57d99f',
      description: 'Dual morphing wavetable synth with warm unison and dynamic multi-mode filter',
      waveform: 'sawtooth',
      attack: 0.01,
      release: 0.35,
      filterCutoff: 14000,
    },
    {
      id: 'synth_modular_hybrid',
      name: 'Modular Hybrid Synth',
      category: 'Synths & Pads',
      gmProgram: 82,
      color: '#06b6d4',
      description: 'Multi-oscillator hybrid subtractive & FM synth with sub-harmonics',
      waveform: 'square',
      attack: 0.008,
      release: 0.4,
      filterCutoff: 12000,
    },
    {
      id: 'synth_analog_sub',
      name: 'Analog Poly Sub Synth',
      category: 'Synths & Pads',
      gmProgram: 83,
      color: '#38bdf8',
      description: 'Warm analog voltage-controlled polyphonic synthesizer with chorus',
      waveform: 'sawtooth',
      attack: 0.015,
      release: 0.45,
      filterCutoff: 9500,
    },
    {
      id: 'synth_dx7_fm',
      name: 'DX7 FM Digital Keys',
      category: 'Piano & Keys',
      gmProgram: 5,
      color: '#a78bfa',
      description: 'Pure 6-operator frequency modulation digital synth with glass bell resonance',
      waveform: 'sine',
      attack: 0.005,
      release: 0.55,
      filterCutoff: 11000,
    },
  ];

  const allAvailableInstruments = [
    ...coreSynthesizers,
    ...SOUNDFONT_INSTRUMENTS.filter(
      (i) => !coreSynthesizers.some((s) => s.id === i.id)
    ),
  ];

  const filteredInstruments = allAvailableInstruments.filter((inst) => {
    if (instrumentCategoryFilter === 'All') return true;
    if (instrumentCategoryFilter === 'Synthesizers') {
      return (
        inst.category === 'Synths & Pads' ||
        inst.name.toLowerCase().includes('synth') ||
        inst.name.toLowerCase().includes('fm')
      );
    }
    return inst.category === instrumentCategoryFilter;
  });

  const sampleCategories = Object.keys(CATEGORIZED_SAMPLE_LIBRARY);
  const currentSamples = CATEGORIZED_SAMPLE_LIBRARY[sampleCategoryFilter] || [];

  return (
    <aside className="w-72 bg-[#181b1a] border-r border-[#242b27] flex flex-col select-none text-xs text-[#a5b5ad] shrink-0 h-full min-h-0 overflow-hidden">
      {/* Side Bar Header with Minimize Button */}
      <div className="p-2 border-b border-[#242b27] flex items-center justify-between bg-[#161817] shrink-0">
        <div className="flex items-center gap-1.5">
          <SlidersHorizontal className="w-3.5 h-3.5 text-[#57d99f]" />
          <span className="font-bold text-xs text-[#e6ece9]">Studio Browser</span>
        </div>
        <button
          onClick={() => setIsMinimized(true)}
          className="p-1 rounded text-[#7e8f86] hover:text-[#57d99f] transition-colors"
          title="Minimize Studio Browser"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* DEDICATED FULL-HEIGHT SCROLL CONTAINER WITH FRICTIONLESS VERTICAL SCROLLING */}
      <div
        tabIndex={0}
        className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden touch-pan-y overscroll-contain p-2.5 space-y-3.5 scrollbar-thin scrollbar-thumb-[#33473d] hover:scrollbar-thumb-[#4b6658] pb-36 focus:outline-none scroll-smooth"
        style={{
          scrollbarGutter: 'stable',
          WebkitOverflowScrolling: 'touch',
        }}
      >
        {/* TWO PRIMARY MAIN ACTIONS AT THE TOP */}
        <div className="grid grid-cols-2 gap-1.5 shrink-0">
          <button
            onClick={() => fileInputRef.current?.click()}
            className="py-1.5 px-2 rounded bg-[#1e2722] hover:bg-[#28372f] border border-[#2f4237] text-[#57d99f] font-bold text-[9.5px] flex items-center justify-center gap-1.5 transition-colors shadow-xs"
            title="Load Audio File (.wav, .mp3, .flac, .ogg)"
          >
            <Upload className="w-3 h-3 text-[#57d99f]" />
            <span>+ Load Audio</span>
          </button>

          <button
            onClick={onAddMidiTrack}
            className="py-1.5 px-2 rounded bg-[#1f2228] hover:bg-[#2b303b] border border-[#313947] text-[#60a5fa] font-bold text-[9.5px] flex items-center justify-center gap-1.5 transition-colors shadow-xs"
            title="Add blank empty MIDI track ready for notes"
          >
            <Music className="w-3 h-3 text-[#60a5fa]" />
            <span>+ Blank MIDI</span>
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*,.mp3,.wav,.ogg,.flac,.m4a,.aac"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              onAddAudioSampleFile(file);
              e.target.value = '';
            }
          }}
        />

        {/* 4 CLEAN LIBRARY TABS: INSTRUMENTS, LOOPS & SOUNDS, FX EFFECTS, MY LIBRARY */}
        <div className="space-y-2 pt-1 border-t border-[#232b26]">
          <div className="grid grid-cols-2 gap-1 bg-[#131615] p-1 rounded border border-[#232b26] text-[8.5px] font-mono">
            <button
              data-testid="browser-tab-instruments"
              onClick={() => setLibraryTab('instruments')}
              className={`py-1 px-1.5 rounded text-center uppercase font-bold transition-colors cursor-pointer ${
                libraryTab === 'instruments'
                  ? 'bg-[#57d99f] text-[#0d1410] shadow-xs'
                  : 'text-[#7e8f86] hover:text-[#cfdad4]'
              }`}
            >
              Instruments
            </button>
            <button
              data-testid="browser-tab-samples"
              onClick={() => setLibraryTab('samples')}
              className={`py-1 px-1.5 rounded text-center uppercase font-bold transition-colors cursor-pointer ${
                libraryTab === 'samples'
                  ? 'bg-[#57d99f] text-[#0d1410] shadow-xs'
                  : 'text-[#7e8f86] hover:text-[#cfdad4]'
              }`}
            >
              Loops &amp; Sounds
            </button>
            <button
              data-testid="browser-tab-fx"
              onClick={() => setLibraryTab('fx')}
              className={`py-1 px-1.5 rounded text-center uppercase font-bold transition-colors flex items-center justify-center gap-1 cursor-pointer ${
                libraryTab === 'fx'
                  ? 'bg-[#57d99f] text-[#0d1410] shadow-xs'
                  : 'text-[#7e8f86] hover:text-[#cfdad4]'
              }`}
              title="12 Core Studio FX Effects (Drag onto any clip, track, or FX Device Strip)"
            >
              <Sparkles className="w-2.5 h-2.5 shrink-0" />
              <span>FX Effects</span>
            </button>
            <button
              data-testid="browser-tab-mylibrary"
              onClick={() => setLibraryTab('mylibrary')}
              className={`py-1 px-1.5 rounded text-center uppercase font-bold transition-colors flex items-center justify-center gap-1 cursor-pointer ${
                libraryTab === 'mylibrary'
                  ? 'bg-[#60a5fa] text-[#0d1410] shadow-xs'
                  : 'text-[#7e8f86] hover:text-[#cfdad4]'
              }`}
              title="Permanent Custom Sample Library (Persists across all projects)"
            >
              <Bookmark className="w-2.5 h-2.5 shrink-0" />
              <span>My Library</span>
            </button>
          </div>

          {/* TAB 1: ALL REAL INSTRUMENTS & SYNTHS (Instruments section maintained, items cleared per instruction) */}
          {libraryTab === 'instruments' && (
            <div className="space-y-2.5">
              <div className="p-2.5 rounded bg-[#151a17] border border-[#233128] space-y-2">
                <div className="text-[9px] font-bold text-[#e6ece9] uppercase tracking-wide flex items-center gap-1.5">
                  <SlidersHorizontal className="w-3 h-3 text-[#57d99f]" />
                  <span>Instrument Track Bay</span>
                </div>
                <p className="text-[8px] text-[#7e8f86] leading-relaxed">
                  Click to add a track or drag any instrument directly onto any timeline track lane to apply it to existing notes.
                </p>

                {/* Primary Instrument Track Creation & Drag Actions */}
                <div className="grid grid-cols-1 gap-1.5 pt-1 text-[8.5px]">
                  <button
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData(
                        'application/json',
                        JSON.stringify({
                          dragKind: 'instrument',
                          name: 'Poly Synth',
                          type: 'midi',
                          instrumentType: 'synth',
                          waveform: 'sawtooth',
                          attack: 0.01,
                          release: 0.3,
                          filterCutoff: 10000,
                          color: '#57d99f',
                        })
                      );
                      e.dataTransfer.setData('text/plain', 'Poly Synth');
                    }}
                    onClick={onAddMidiTrack}
                    className="p-2 rounded bg-[#1e2722] hover:bg-[#283830] border border-[#2f4237] text-[#57d99f] font-bold flex items-center justify-between transition-colors shadow-xs cursor-grab active:cursor-grabbing"
                    title="Click to add Blank MIDI Track or drag to apply Poly Synth to any lane"
                  >
                    <div className="flex items-center gap-1.5 truncate">
                      <Music className="w-3 h-3 shrink-0 text-[#57d99f]" />
                      <span className="truncate">+ Blank Instrument Track</span>
                    </div>
                    <Plus className="w-3 h-3 shrink-0" />
                  </button>

                  <button
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData(
                        'application/json',
                        JSON.stringify({
                          dragKind: 'instrument',
                          name: 'Simpler',
                          type: 'midi',
                          instrumentType: 'sampler',
                          color: '#57d99f',
                        })
                      );
                      e.dataTransfer.setData('text/plain', 'Simpler');
                    }}
                    onClick={() =>
                      onAddInstrumentTrack?.({
                        name: 'Simpler',
                        type: 'midi',
                        instrumentType: 'sampler',
                        color: '#57d99f',
                      })
                    }
                    className="p-2 rounded bg-[#16221c] hover:bg-[#20332a] border border-[#284133] text-[#57d99f] font-semibold flex items-center justify-between transition-colors shadow-xs cursor-grab active:cursor-grabbing"
                    title="Click or drag Simpler onto any timeline track"
                  >
                    <div className="flex items-center gap-1.5 truncate">
                      <Sparkles className="w-3 h-3 shrink-0 text-[#57d99f]" />
                      <span className="truncate">+ Simpler</span>
                    </div>
                    <Plus className="w-3 h-3 shrink-0" />
                  </button>

                  <button
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData(
                        'application/json',
                        JSON.stringify({
                          dragKind: 'instrument',
                          name: 'Drum Rack',
                          type: 'midi',
                          instrumentType: 'drums',
                          color: '#e5989b',
                        })
                      );
                      e.dataTransfer.setData('text/plain', 'Drum Rack');
                    }}
                    onClick={() =>
                      onAddInstrumentTrack?.({
                        name: 'Drum Rack',
                        type: 'midi',
                        instrumentType: 'drums',
                        color: '#e5989b',
                      })
                    }
                    className="p-2 rounded bg-[#20181b] hover:bg-[#2f2227] border border-[#402a32] text-[#e5989b] font-semibold flex items-center justify-between transition-colors shadow-xs cursor-grab active:cursor-grabbing"
                    title="Click or drag Drum Rack onto any timeline track"
                  >
                    <div className="flex items-center gap-1.5 truncate">
                      <Layers className="w-3 h-3 shrink-0 text-[#e5989b]" />
                      <span className="truncate">+ Drum Rack</span>
                    </div>
                    <Plus className="w-3 h-3 shrink-0" />
                  </button>

                  <button
                    data-testid="add-aether-wave-btn"
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData(
                        'application/json',
                        JSON.stringify({
                          dragKind: 'instrument',
                          name: AETHER_WAVE_CATALOG_ITEM.name,
                          type: 'midi',
                          instrumentType: 'synth',
                          keyInstrumentId: AETHER_WAVE_CATALOG_ITEM.id,
                          instrumentSettings: createDefaultKeyInstrumentSettings(
                            AETHER_WAVE_CATALOG_ITEM.id
                          ),
                          waveform: AETHER_WAVE_CATALOG_ITEM.waveform,
                          attack: AETHER_WAVE_CATALOG_ITEM.attack,
                          release: AETHER_WAVE_CATALOG_ITEM.release,
                          filterCutoff: AETHER_WAVE_CATALOG_ITEM.filterCutoff,
                          color: AETHER_WAVE_CATALOG_ITEM.color,
                        })
                      );
                      e.dataTransfer.setData('text/plain', AETHER_WAVE_CATALOG_ITEM.name);
                    }}
                    onClick={() => handleAddKeyInstrumentTrack(AETHER_WAVE_CATALOG_ITEM)}
                    className="p-2 rounded bg-[#14211b] hover:bg-[#1b2e25] border border-[#2a4a3a] text-[#57d99f] font-bold flex items-center justify-between transition-colors shadow-xs cursor-grab active:cursor-grabbing"
                    title="Flagship Master Wavetable Synth (3 Osc + Dual Filter + Drag-Drop Matrix)"
                  >
                    <div className="flex items-center gap-1.5 truncate">
                      <Sparkles className="w-3 h-3 shrink-0 text-[#57d99f]" />
                      <span className="truncate">+ Aether Wave (Synth)</span>
                    </div>
                    <Plus className="w-3 h-3 shrink-0" />
                  </button>
                </div>
              </div>

              {/* Group A: Keys & Pianos */}
              <div className="p-2.5 rounded bg-[#141816] border border-[#232e27] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[9.5px] font-bold text-[#e6ece9] tracking-wide">
                    Group A: Keys &amp; Pianos
                  </span>
                  <span className="text-[8.5px] font-mono text-[#7e8f86]">5</span>
                </div>

                <div className="space-y-1.5">
                  {GROUP_A_KEY_INSTRUMENTS.map((item) => {
                    const isAuditioning = auditioningInstId === item.id;
                    return (
                      <div
                        key={item.id}
                        draggable
                        data-testid={`instrument-item-${item.id}`}
                        onDragStart={(e) => {
                          e.dataTransfer.setData(
                            'application/json',
                            JSON.stringify({
                              dragKind: 'instrument',
                              name: item.name,
                              type: 'midi',
                              instrumentType: item.instrumentType,
                              keyInstrumentId: item.id,
                              instrumentSettings: createDefaultKeyInstrumentSettings(item.id),
                              soundfontInstrumentId: item.soundfontInstrumentId,
                              waveform: item.waveform,
                              attack: item.attack,
                              release: item.release,
                              filterCutoff: item.filterCutoff,
                              color: item.color,
                            })
                          );
                          e.dataTransfer.setData('text/plain', item.name);
                        }}
                        className="p-1.5 rounded bg-[#181d1a] hover:bg-[#1f2722] border border-[#27332c] flex items-center justify-between gap-1.5 group cursor-grab active:cursor-grabbing transition-colors"
                        title={`Click + to add ${item.name} or drag onto any timeline track`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <button
                            type="button"
                            onClick={() => handleAuditionKeyInstrument(item)}
                            className={`w-5 h-5 rounded flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                              isAuditioning
                                ? 'bg-[#57d99f] text-stone-950'
                                : 'bg-[#202924] text-[#90a399] hover:text-[#57d99f]'
                            }`}
                            title={`Audition ${item.name}`}
                          >
                            {isAuditioning ? (
                              <Square className="w-2.5 h-2.5" />
                            ) : (
                              <Play className="w-2.5 h-2.5" />
                            )}
                          </button>

                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span
                                className="w-1.5 h-1.5 rounded-xs shrink-0"
                                style={{ backgroundColor: item.color }}
                              />
                              <span className="text-[10px] font-semibold text-[#e6ece9] truncate">
                                {item.name}
                              </span>
                            </div>
                            <div className="text-[8px] font-mono text-[#7a8b82] truncate">
                              {item.subtitle}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          data-testid={`add-instrument-${item.id}`}
                          onClick={() => handleAddKeyInstrumentTrack(item)}
                          className="px-2 py-1 rounded bg-[#1f2923] hover:bg-[#57d99f] hover:text-stone-950 text-[#57d99f] font-bold text-[8.5px] flex items-center gap-0.5 transition-colors shrink-0 whitespace-nowrap cursor-pointer"
                          title={`Add ${item.name} track`}
                        >
                          <Plus className="w-2.5 h-2.5" />
                          <span>Add</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Group C: Synths & Leads (UI Preview · No Audio) */}
              <div
                data-testid="instrument-group-c"
                className="p-2.5 rounded bg-[#141816] border border-[#232e27] space-y-2"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[9.5px] font-bold text-[#e6ece9] tracking-wide truncate">
                    Group C: Synths &amp; Leads
                  </span>
                  <span className="text-[8px] font-mono text-[#7e8f86] shrink-0">
                    {GROUP_C_SYNTH_INSTRUMENTS.length} · UI
                  </span>
                </div>

                <div className="space-y-1.5">
                  {GROUP_C_SYNTH_INSTRUMENTS.map((item) => {
                    const isPulsing = auditioningInstId === item.id;
                    return (
                      <div
                        key={item.id}
                        draggable
                        data-testid={`instrument-item-${item.id}`}
                        onDragStart={(e) => {
                          e.dataTransfer.setData(
                            'application/json',
                            JSON.stringify({
                              dragKind: 'instrument',
                              name: item.name,
                              type: 'midi',
                              instrumentType: item.instrumentType,
                              keyInstrumentId: item.id,
                              instrumentSettings: createDefaultKeyInstrumentSettings(item.id),
                              waveform: item.waveform,
                              attack: item.attack,
                              release: item.release,
                              filterCutoff: item.filterCutoff,
                              color: item.color,
                            })
                          );
                          e.dataTransfer.setData('text/plain', item.name);
                        }}
                        className="p-1.5 rounded bg-[#181d1a] hover:bg-[#1f2722] border border-[#27332c] flex items-center justify-between gap-1.5 group cursor-grab active:cursor-grabbing transition-colors"
                        title={`Click + to open ${item.name} UI Preview or drag onto timeline`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <button
                            type="button"
                            onClick={() => handleAuditionKeyInstrument(item)}
                            className={`w-5 h-5 rounded flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                              isPulsing
                                ? 'bg-[#57d99f] text-stone-950'
                                : 'bg-[#202924] text-[#90a399] hover:text-[#57d99f]'
                            }`}
                            title={`${item.name} UI Preview (no sound)`}
                          >
                            <Sparkles className="w-2.5 h-2.5" />
                          </button>

                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span
                                className="w-1.5 h-1.5 rounded-xs shrink-0"
                                style={{ backgroundColor: item.color }}
                              />
                              <span className="text-[10px] font-semibold text-[#e6ece9] truncate">
                                {item.name}
                              </span>
                            </div>
                            <div className="text-[8px] font-mono text-[#7a8b82] truncate">
                              {item.subtitle}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          data-testid={`add-instrument-${item.id}`}
                          onClick={() => handleAddKeyInstrumentTrack(item)}
                          className="px-2 py-1 rounded bg-[#1f2923] hover:bg-[#57d99f] hover:text-stone-950 text-[#57d99f] font-bold text-[8.5px] flex items-center gap-0.5 transition-colors shrink-0 whitespace-nowrap cursor-pointer"
                          title={`Add ${item.name} UI track (no sound)`}
                        >
                          <Plus className="w-2.5 h-2.5" />
                          <span>Add</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Group D: Guitars, Strings & Orchestra (UI Preview · No Audio) */}
              <div
                data-testid="instrument-group-d"
                className="p-2.5 rounded bg-[#141816] border border-[#232e27] space-y-2"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[9.5px] font-bold text-[#e6ece9] tracking-wide truncate">
                    Group D: Guitars, Strings &amp; Orchestra
                  </span>
                  <span className="text-[8px] font-mono text-[#7e8f86] shrink-0">
                    {GROUP_D_ORCHESTRA_INSTRUMENTS.length} · UI
                  </span>
                </div>

                <div className="space-y-1.5">
                  {GROUP_D_ORCHESTRA_INSTRUMENTS.map((item) => {
                    const isPulsing = auditioningInstId === item.id;
                    return (
                      <div
                        key={item.id}
                        draggable
                        data-testid={`instrument-item-${item.id}`}
                        onDragStart={(e) => {
                          e.dataTransfer.setData(
                            'application/json',
                            JSON.stringify({
                              dragKind: 'instrument',
                              name: item.name,
                              type: 'midi',
                              instrumentType: item.instrumentType,
                              keyInstrumentId: item.id,
                              instrumentSettings: createDefaultKeyInstrumentSettings(item.id),
                              waveform: item.waveform,
                              attack: item.attack,
                              release: item.release,
                              filterCutoff: item.filterCutoff,
                              color: item.color,
                            })
                          );
                          e.dataTransfer.setData('text/plain', item.name);
                        }}
                        className="p-1.5 rounded bg-[#181d1a] hover:bg-[#1f2722] border border-[#27332c] flex items-center justify-between gap-1.5 group cursor-grab active:cursor-grabbing transition-colors"
                        title={`Click + to open ${item.name} UI Preview or drag onto timeline`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <button
                            type="button"
                            onClick={() => handleAuditionKeyInstrument(item)}
                            className={`w-5 h-5 rounded flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                              isPulsing
                                ? 'bg-[#57d99f] text-stone-950'
                                : 'bg-[#202924] text-[#90a399] hover:text-[#57d99f]'
                            }`}
                            title={`${item.name} UI Preview (no sound)`}
                          >
                            <Sparkles className="w-2.5 h-2.5" />
                          </button>

                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span
                                className="w-1.5 h-1.5 rounded-xs shrink-0"
                                style={{ backgroundColor: item.color }}
                              />
                              <span className="text-[10px] font-semibold text-[#e6ece9] truncate">
                                {item.name}
                              </span>
                            </div>
                            <div className="text-[8px] font-mono text-[#7a8b82] truncate">
                              {item.subtitle}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          data-testid={`add-instrument-${item.id}`}
                          onClick={() => handleAddKeyInstrumentTrack(item)}
                          className="px-2 py-1 rounded bg-[#1f2923] hover:bg-[#57d99f] hover:text-stone-950 text-[#57d99f] font-bold text-[8.5px] flex items-center gap-0.5 transition-colors shrink-0 whitespace-nowrap cursor-pointer"
                          title={`Add ${item.name} UI track (no sound)`}
                        >
                          <Plus className="w-2.5 h-2.5" />
                          <span>Add</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Group E: Vocals & Loops (UI Preview · No Audio) */}
              <div
                data-testid="instrument-group-e"
                className="p-2.5 rounded bg-[#141816] border border-[#232e27] space-y-2"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[9.5px] font-bold text-[#e6ece9] tracking-wide truncate">
                    Group E: Vocals &amp; Loops
                  </span>
                  <span className="text-[8px] font-mono text-[#7e8f86] shrink-0">
                    {GROUP_E_DRUM_VOCAL_INSTRUMENTS.length} · UI
                  </span>
                </div>

                <div className="space-y-1.5">
                  {GROUP_E_DRUM_VOCAL_INSTRUMENTS.map((item) => {
                    const isPulsing = auditioningInstId === item.id;
                    return (
                      <div
                        key={item.id}
                        draggable
                        data-testid={`instrument-item-${item.id}`}
                        onDragStart={(e) => {
                          e.dataTransfer.setData(
                            'application/json',
                            JSON.stringify({
                              dragKind: 'instrument',
                              name: item.name,
                              type: 'midi',
                              instrumentType: item.instrumentType,
                              keyInstrumentId: item.id,
                              instrumentSettings: createDefaultKeyInstrumentSettings(item.id),
                              waveform: item.waveform,
                              attack: item.attack,
                              release: item.release,
                              filterCutoff: item.filterCutoff,
                              color: item.color,
                            })
                          );
                          e.dataTransfer.setData('text/plain', item.name);
                        }}
                        className="p-1.5 rounded bg-[#181d1a] hover:bg-[#1f2722] border border-[#27332c] flex items-center justify-between gap-1.5 group cursor-grab active:cursor-grabbing transition-colors"
                        title={`Click + to open ${item.name} UI Preview or drag onto timeline`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          <button
                            type="button"
                            onClick={() => handleAuditionKeyInstrument(item)}
                            className={`w-5 h-5 rounded flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                              isPulsing
                                ? 'bg-[#57d99f] text-stone-950'
                                : 'bg-[#202924] text-[#90a399] hover:text-[#57d99f]'
                            }`}
                            title={`${item.name} UI Preview (no sound)`}
                          >
                            <Sparkles className="w-2.5 h-2.5" />
                          </button>

                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span
                                className="w-1.5 h-1.5 rounded-xs shrink-0"
                                style={{ backgroundColor: item.color }}
                              />
                              <span className="text-[10px] font-semibold text-[#e6ece9] truncate">
                                {item.name}
                              </span>
                            </div>
                            <div className="text-[8px] font-mono text-[#7a8b82] truncate">
                              {item.subtitle}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          data-testid={`add-instrument-${item.id}`}
                          onClick={() => handleAddKeyInstrumentTrack(item)}
                          className="px-2 py-1 rounded bg-[#1f2923] hover:bg-[#57d99f] hover:text-stone-950 text-[#57d99f] font-bold text-[8.5px] flex items-center gap-0.5 transition-colors shrink-0 whitespace-nowrap cursor-pointer"
                          title={`Add ${item.name} UI track (no sound)`}
                        >
                          <Plus className="w-2.5 h-2.5" />
                          <span>Add</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: LOOPS & SAMPLES */}
          {libraryTab === 'samples' && (
            <div className="space-y-2">
              {/* Category Pills */}
              <div className="flex items-center gap-1 overflow-x-auto pb-1 text-[7.5px] font-mono no-scrollbar">
                {sampleCategories.map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setSampleCategoryFilter(cat)}
                    className={`px-1.5 py-0.5 rounded shrink-0 border transition-colors ${
                      sampleCategoryFilter === cat
                        ? 'bg-[#57d99f]/20 border-[#57d99f] text-[#57d99f] font-bold'
                        : 'bg-[#141716] border-[#242b27] text-[#7e8f86] hover:text-white'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {/* Sample list with real audition and drag & drop - natural flow for easy whole-sidebar scrolling */}
              <div className="space-y-1 pr-0.5">
                {currentSamples.map((smp) => {
                  const isAuditioning = auditioningSampleId === smp.id;
                  return (
                    <div
                      key={smp.id}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData(
                          'application/json',
                          JSON.stringify({ ...smp, dragKind: 'sample' })
                        );
                        e.dataTransfer.setData('text/plain', smp.name);
                      }}
                      className="p-1.5 rounded bg-[#141917] hover:bg-[#1d2722] border border-[#233128] flex items-center justify-between group cursor-grab transition-colors"
                      title={`Drag ${smp.name} onto any timeline track`}
                    >
                      <div className="flex items-center gap-1.5 truncate">
                        <button
                          onClick={() => handleToggleAuditionSample(smp)}
                          className={`w-5 h-5 rounded flex items-center justify-center transition-colors shrink-0 ${
                            isAuditioning
                              ? 'bg-[#57d99f] text-black animate-pulse'
                              : 'bg-[#1e2722] text-[#7e8f86] group-hover:text-[#57d99f]'
                          }`}
                          title={isAuditioning ? 'Stop audition' : 'Audition sample'}
                        >
                          {isAuditioning ? <Square className="w-2.5 h-2.5" /> : <Play className="w-2.5 h-2.5" />}
                        </button>
                        <div className="truncate">
                          <div className="text-[9px] font-semibold text-[#cfdad4] group-hover:text-white truncate">
                            {smp.name}
                          </div>
                          <div className="text-[7.5px] font-mono text-[#6c7d74] truncate">
                            {smp.durationSeconds}s {smp.bpm ? `• ${smp.bpm} BPM` : ''}
                          </div>
                        </div>
                      </div>

                      <button
                        onClick={() => onAddSampleItemTrack?.(smp)}
                        className="px-1.5 py-0.5 rounded bg-[#1f2823] hover:bg-[#57d99f] hover:text-black text-[#57d99f] font-semibold text-[8px] flex items-center gap-0.5 transition-colors shrink-0"
                        title="Add as audio track"
                      >
                        <Plus className="w-2.5 h-2.5" />
                        <span>Track</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 2.5: FX EFFECTS (12 Core Effects Categorized) */}
          {libraryTab === 'fx' && (
            <div data-testid="browser-fx-effects-list" className="space-y-2.5">
              <div className="p-2 rounded bg-[#141816] border border-[#24322b] text-[8px] font-mono text-[#9db2a7] leading-relaxed">
                Drag onto any <span className="text-[#57d99f] font-bold">Audio/MIDI clip</span> or track lane, then click the effect in <span className="text-[#e6ece9] font-bold">Selected Track</span> to open its strip below.
              </div>

              {(
                [
                  { cat: 'Dynamics & EQ' as MasterFxCategory, title: 'A. Dynamics & EQ' },
                  { cat: 'Distortion & Saturation' as MasterFxCategory, title: 'B. Distortion & Saturation' },
                  { cat: 'Time, Space & Modulation' as MasterFxCategory, title: 'C. Time, Space & Modulation' },
                ] as const
              ).map((group) => {
                const items = MASTER_FX_CATALOG.filter((fx) => fx.category === group.cat);
                return (
                  <div
                    key={group.cat}
                    className="p-2 rounded bg-[#141816] border border-[#232e27] space-y-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[9px] font-bold text-[#e6ece9] tracking-wide">
                        {group.title}
                      </span>
                      <span className="text-[8px] font-mono text-[#7a8b82]">{items.length}</span>
                    </div>

                    <div className="space-y-1">
                      {items.map((fx) => (
                        <div
                          key={fx.id}
                          draggable
                          data-testid={`fx-browser-item-${fx.id}`}
                          onDragStart={(e) => {
                            e.dataTransfer.setData(
                              'application/json',
                              JSON.stringify({
                                dragKind: 'masterFx',
                                effectId: fx.id,
                                name: fx.name,
                              })
                            );
                            e.dataTransfer.setData('text/plain', fx.name);
                          }}
                          className="p-1.5 rounded bg-[#181d1a] hover:bg-[#1f2722] border border-[#27332c] flex items-center justify-between gap-1.5 cursor-grab active:cursor-grabbing transition-colors"
                          title={`Drag ${fx.name} onto any clip or track lane`}
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: fx.accentColor }}
                            />
                            <div className="min-w-0">
                              <div className="text-[9px] font-semibold text-[#e6ece9] truncate">
                                {fx.name}
                              </div>
                              <div className="text-[7.5px] font-mono text-[#7a8b82] truncate">
                                {fx.subtitle}
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            data-testid={`add-fx-${fx.id}`}
                            onClick={() => onAddMasterFxEffect?.(fx.id)}
                            className="px-1.5 py-0.5 rounded bg-[#1c2922] hover:bg-[#57d99f] hover:text-stone-950 border border-[#2d4638] text-[#57d99f] font-bold text-[8px] flex items-center gap-0.5 shrink-0 cursor-pointer transition-colors"
                            title={`Insert ${fx.name} onto track FX Rack`}
                          >
                            <Plus className="w-2.5 h-2.5" />
                            <span>Add</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* TAB 3: PERMANENT USER CUSTOM SAMPLE LIBRARY */}
          {libraryTab === 'mylibrary' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[8px] font-mono text-[#60a5fa] uppercase font-bold">
                  Permanent Samples ({userSamples.length})
                </span>
                <button
                  onClick={() => userSampleInputRef.current?.click()}
                  disabled={isUploadingUserSample}
                  className="py-1 px-2 rounded bg-[#17253b] hover:bg-[#203657] border border-[#2b4c7c] text-[#60a5fa] font-bold text-[8.5px] flex items-center gap-1 transition-colors"
                  title="Upload audio file to save permanently for all future projects"
                >
                  <Plus className="w-2.5 h-2.5" />
                  <span>{isUploadingUserSample ? 'Importing...' : 'Add Sample'}</span>
                </button>
              </div>

              <input
                ref={userSampleInputRef}
                type="file"
                accept="audio/*,.wav,.mp3,.ogg,.flac,.m4a"
                className="hidden"
                onChange={handleUploadUserCustomSample}
              />

              {userSamples.length === 0 ? (
                <div className="p-3 bg-[#141716] border border-dashed border-[#242c27] rounded text-center text-[#7e8f86] text-[8.5px] space-y-1">
                  <div>No custom samples uploaded yet.</div>
                  <div className="text-[#57d99f]">Upload kicks, loops, or vocals to keep them permanently across all projects!</div>
                </div>
              ) : (
                <div className="space-y-1 pr-0.5">
                  {userSamples.map((smp) => {
                    const isAuditioning = auditioningSampleId === smp.id;
                    return (
                      <div
                        key={smp.id}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData(
                            'application/json',
                            JSON.stringify({
                              dragKind: 'userSample',
                              id: smp.id,
                              bufferId: smp.bufferId,
                              dataUrl: smp.dataUrl,
                              name: smp.name,
                              durationSeconds: smp.durationSeconds,
                              peaks: smp.peaks,
                              category: 'User Custom',
                            })
                          );
                          e.dataTransfer.setData('text/plain', smp.name);
                        }}
                        className="p-1.5 rounded bg-[#131a22] hover:bg-[#1a2533] border border-[#233549] flex items-center justify-between group cursor-grab transition-colors"
                        title={`Drag ${smp.name} onto any timeline track`}
                      >
                        <div className="flex items-center gap-1.5 truncate">
                          <button
                            onClick={() => handleToggleAuditionUserSample(smp)}
                            className={`w-5 h-5 rounded flex items-center justify-center transition-colors shrink-0 ${
                              isAuditioning
                                ? 'bg-[#60a5fa] text-black animate-pulse'
                                : 'bg-[#1b2636] text-[#7e8f86] group-hover:text-[#60a5fa]'
                            }`}
                            title={isAuditioning ? 'Stop audition' : 'Audition sample'}
                          >
                            {isAuditioning ? <Square className="w-2.5 h-2.5" /> : <Play className="w-2.5 h-2.5" />}
                          </button>
                          <div className="truncate">
                            <div className="text-[9px] font-semibold text-[#e6ece9] group-hover:text-white truncate">
                              {smp.name}
                            </div>
                            <div className="text-[7.5px] font-mono text-[#6c7d74] truncate">
                              {smp.durationSeconds}s • {smp.fileSizeFormatted}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() => onAddUserSampleTrack?.(smp)}
                            className="px-1.5 py-0.5 rounded bg-[#1e2e42] hover:bg-[#60a5fa] hover:text-black text-[#60a5fa] font-semibold text-[8px] flex items-center gap-0.5 transition-colors"
                            title="Add to song as audio track"
                          >
                            <Plus className="w-2.5 h-2.5" />
                            <span>Track</span>
                          </button>
                          <button
                            onClick={(e) => handleDeleteUserSample(smp.id, e)}
                            className="p-1 rounded text-[#6c7d74] hover:text-red-400 hover:bg-red-950/30 transition-colors"
                            title="Delete sample from library"
                          >
                            <Trash2 className="w-2.5 h-2.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* -------------------- SELECTED TRACK INSPECTOR & 10+ QUICK SOUND KNOBS -------------------- */}
        {selectedTrack ? (
          <div className="space-y-2.5 pt-2 border-t border-[#242b27]">
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase font-bold text-[#6c7d74] tracking-wider">
                Selected Track
              </span>
              <button
                onClick={() => onDeleteSelectedTrack(selectedTrack.id)}
                className="flex items-center gap-1 text-[9px] text-red-400 hover:text-red-300 transition-colors p-1 rounded hover:bg-red-950/40"
                title="Delete this track"
              >
                <Trash2 className="w-3 h-3" />
                <span>Delete Track</span>
              </button>
            </div>

            {/* Track Name & Type */}
            <div className="p-2 bg-[#141615] border border-[#242b27] rounded space-y-1">
              <div className="flex items-center gap-2">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: selectedTrack.color }}
                />
                <input
                  type="text"
                  value={selectedTrack.name}
                  onChange={(e) =>
                    onUpdateTrack(selectedTrack.id, { name: e.target.value })
                  }
                  className="font-bold text-xs text-[#e6ece9] bg-transparent focus:outline-none w-full border-b border-transparent focus:border-[#57d99f]"
                />
              </div>
              <div className="flex items-center justify-between text-[8px] font-mono text-[#6c7d74]">
                <span className="uppercase">{selectedTrack.type} Track</span>
                <span className={selectedTrack.instrumentType === 'empty' || selectedTrack.instrumentType === 'none' ? 'text-amber-400 font-bold' : 'text-[#57d99f]'}>
                  {selectedTrack.instrumentType === 'empty' || selectedTrack.instrumentType === 'none'
                    ? 'Empty (Notes Only • Drop Instrument)'
                    : (selectedTrack.instrumentType || 'synth')}
                </span>
              </div>
            </div>

            {/* APPLIED FX LIST FOR SELECTED TRACK (Click any item to inspect in bottom FX Strip) */}
            {(() => {
              const appliedCards = flattenTrackFxCards(selectedTrack.masterFxChain);
              return (
                <div
                  data-testid="selected-track-applied-fx"
                  className="p-2 bg-[#141715] border border-[#242e28] rounded space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[9.5px] uppercase font-bold text-[#9be28f] tracking-wider">
                      Applied FX
                    </span>
                    <span className="text-[8px] font-mono text-[#7a8b82] tabular-nums">
                      {appliedCards.length} active
                    </span>
                  </div>

                  {appliedCards.length === 0 ? (
                    <div className="text-[8.5px] font-mono text-[#6c7d74] py-1">
                      Drop any FX onto a clip or track lane to apply it here.
                    </div>
                  ) : (
                    <div className="space-y-1">
                      {appliedCards.map(({ card, rackName }) => {
                        const catalog = getMasterFxCatalogItem(card.effectId);
                        const params = getCardActiveParams(card);
                        const mixVal = Math.round(Number(params.mixPct ?? 100));
                        return (
                          <div
                            key={card.instanceId}
                            role="button"
                            tabIndex={0}
                            data-testid={`selected-track-fx-item-${card.effectId}`}
                            onClick={() => onInspectTrackFx?.(selectedTrack.id, card.instanceId)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                onInspectTrackFx?.(selectedTrack.id, card.instanceId);
                              }
                            }}
                            className={`px-1.5 py-1 rounded border flex items-center justify-between gap-1.5 cursor-pointer transition-colors ${
                              card.enabled
                                ? 'bg-[#181d1a] hover:bg-[#1f2823] border-[#29362e]'
                                : 'bg-[#121514] hover:bg-[#181c1a] border-[#212824] opacity-60'
                            }`}
                            title="Click to open and inspect this effect in the bottom FX Strip"
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: catalog.accentColor }}
                              />
                              <div className="min-w-0">
                                <div className="text-[9.5px] font-semibold text-[#e6ece9] truncate">
                                  {catalog.name}
                                </div>
                                <div className="text-[7.5px] font-mono text-[#7a8b82] truncate">
                                  {rackName ? `${rackName} · ` : ''}Mix {mixVal}%
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onUpdateTrack(selectedTrack.id, {
                                    masterFxChain: toggleFxCardBypassInChain(
                                      selectedTrack.masterFxChain || [],
                                      card.instanceId
                                    ),
                                  });
                                }}
                                className={`w-5 h-5 rounded flex items-center justify-center border transition-colors ${
                                  card.enabled
                                    ? 'bg-[#1d2b23] border-[#355644] text-[#57d99f]'
                                    : 'bg-[#161a18] border-[#27312b] text-[#6a7a72]'
                                }`}
                                title={card.enabled ? 'Bypass effect' : 'Enable effect'}
                              >
                                <Power className="w-2.5 h-2.5" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onUpdateTrack(selectedTrack.id, {
                                    masterFxChain: removeFxCardInChain(
                                      selectedTrack.masterFxChain || [],
                                      card.instanceId
                                    ),
                                  });
                                }}
                                className="w-5 h-5 rounded flex items-center justify-center border border-[#27312b] bg-[#161a18] text-[#7a8b82] hover:text-red-400 hover:border-red-500/40 transition-colors"
                                title="Remove effect"
                              >
                                <Trash2 className="w-2.5 h-2.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* 10+ DIRECT SOUND SHAPING ROTARY KNOBS (NO CLUNKY VST EFFECTS RACK) */}
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between">
                <span className="text-[10px] uppercase font-bold text-[#57d99f] tracking-wider block">
                  Sound Knobs
                </span>
                <span className="text-[8px] font-mono text-[#57d99f] flex items-center gap-1 font-semibold">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#57d99f] inline-block" />
                  Real-Time FX
                </span>
              </div>

              {/* 10-12 Precision Rotary Controls Grid */}
              <div className="grid grid-cols-3 gap-2 bg-[#131615] p-2 rounded border border-[#232b27]">
                {/* 1. CUTOFF */}
                <RotaryKnob
                  label="CUTOFF"
                  value={selectedTrack.fx.filterCutoff}
                  min={100}
                  max={18000}
                  step={100}
                  defaultValue={16000}
                  size={28}
                  color="#57d99f"
                  formatValue={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${v}Hz`)}
                  onChange={(v) =>
                    onUpdateTrack(selectedTrack.id, {
                      fx: { ...selectedTrack.fx, filterCutoff: v },
                    })
                  }
                />

                {/* 2. RESONANCE */}
                <RotaryKnob
                  label="RESO"
                  value={selectedTrack.fx.resonance ?? 1}
                  min={0.1}
                  max={12}
                  step={0.1}
                  defaultValue={1}
                  size={28}
                  color="#4ade80"
                  formatValue={(v) => `Q${v.toFixed(1)}`}
                  onChange={(v) =>
                    onUpdateTrack(selectedTrack.id, {
                      fx: { ...selectedTrack.fx, resonance: v },
                    })
                  }
                />

                {/* 3. REVERB */}
                <RotaryKnob
                  label="REVERB"
                  value={selectedTrack.fx.reverbMix}
                  min={0}
                  max={1}
                  step={0.01}
                  defaultValue={0.2}
                  size={28}
                  color="#9be28f"
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  onChange={(v) =>
                    onUpdateTrack(selectedTrack.id, {
                      fx: { ...selectedTrack.fx, reverbMix: v },
                    })
                  }
                />

                {/* 4. DELAY / ECHO */}
                <RotaryKnob
                  label="DELAY"
                  value={selectedTrack.fx.delayMix ?? 0}
                  min={0}
                  max={1}
                  step={0.01}
                  defaultValue={0}
                  size={28}
                  color="#38bdf8"
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  onChange={(v) =>
                    onUpdateTrack(selectedTrack.id, {
                      fx: { ...selectedTrack.fx, delayMix: v },
                    })
                  }
                />

                {/* 5. DRIVE / SATURATION */}
                <RotaryKnob
                  label="DRIVE"
                  value={selectedTrack.fx.drive ?? 0}
                  min={0}
                  max={1}
                  step={0.02}
                  defaultValue={0}
                  size={28}
                  color="#fb923c"
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  onChange={(v) =>
                    onUpdateTrack(selectedTrack.id, {
                      fx: { ...selectedTrack.fx, drive: v },
                    })
                  }
                />

                {/* 6. PUNCH / COMPRESSION */}
                <RotaryKnob
                  label="PUNCH"
                  value={selectedTrack.fx.compression ?? 0}
                  min={0}
                  max={1}
                  step={0.02}
                  defaultValue={0}
                  size={28}
                  color="#f43f5e"
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  onChange={(v) =>
                    onUpdateTrack(selectedTrack.id, {
                      fx: { ...selectedTrack.fx, compression: v },
                    })
                  }
                />

                {/* 7. ATTACK */}
                <RotaryKnob
                  label="ATTACK"
                  value={selectedTrack.attack || 0.01}
                  min={0.001}
                  max={1.5}
                  step={0.005}
                  defaultValue={0.01}
                  size={28}
                  color="#e879f9"
                  formatValue={(v) => (v < 0.1 ? `${Math.round(v * 1000)}ms` : `${v.toFixed(2)}s`)}
                  onChange={(v) =>
                    onUpdateTrack(selectedTrack.id, {
                      attack: v,
                      fx: { ...selectedTrack.fx, attack: v },
                    })
                  }
                />

                {/* 8. RELEASE */}
                <RotaryKnob
                  label="RELEASE"
                  value={selectedTrack.release || 0.35}
                  min={0.02}
                  max={3.0}
                  step={0.02}
                  defaultValue={0.35}
                  size={28}
                  color="#c084fc"
                  formatValue={(v) => `${v.toFixed(2)}s`}
                  onChange={(v) =>
                    onUpdateTrack(selectedTrack.id, {
                      release: v,
                      fx: { ...selectedTrack.fx, release: v },
                    })
                  }
                />

                {/* 9. PITCH */}
                <RotaryKnob
                  label="PITCH"
                  value={selectedTrack.fx.pitchSemitones ?? 0}
                  min={-24}
                  max={24}
                  step={1}
                  defaultValue={0}
                  size={28}
                  color="#c0a9cc"
                  formatValue={(v) => (v > 0 ? `+${v}st` : `${v}st`)}
                  onChange={(v) =>
                    onUpdateTrack(selectedTrack.id, {
                      fx: { ...selectedTrack.fx, pitchSemitones: v },
                    })
                  }
                />

                {/* 10. CHORUS */}
                <RotaryKnob
                  label="WIDTH"
                  value={selectedTrack.fx.chorus ?? 0}
                  min={0}
                  max={1}
                  step={0.02}
                  defaultValue={0}
                  size={28}
                  color="#2dd4bf"
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  onChange={(v) =>
                    onUpdateTrack(selectedTrack.id, {
                      fx: { ...selectedTrack.fx, chorus: v },
                    })
                  }
                />

                {/* 11. PAN */}
                <RotaryKnob
                  label="PAN"
                  value={selectedTrack.pan}
                  min={-1}
                  max={1}
                  step={0.02}
                  defaultValue={0}
                  size={28}
                  color="#4ea881"
                  formatValue={(v) => {
                    if (Math.abs(v) < 0.04) return 'C';
                    return v < 0 ? `${Math.round(-v * 50)}L` : `${Math.round(v * 50)}R`;
                  }}
                  onChange={(v) => onUpdateTrack(selectedTrack.id, { pan: v })}
                />

                {/* 12. GAIN / VOLUME */}
                <RotaryKnob
                  label="GAIN"
                  value={selectedTrack.volume}
                  min={0}
                  max={1.2}
                  step={0.01}
                  defaultValue={0.85}
                  size={28}
                  color="#57d99f"
                  formatValue={(v) => `${Math.round(v * 100)}%`}
                  onChange={(v) => onUpdateTrack(selectedTrack.id, { volume: v })}
                />
              </div>
            </div>
          </div>
        ) : (
          <div className="text-[11px] text-[#6c7d74] py-4 text-center">
            Click any track to shape its sound with the 12 quick knobs.
          </div>
        )}

        {/* GOOGLE ADSENSE MONETIZATION BANNER AT BOTTOM */}
        <AdSenseBanner className="mt-2" slotId="5678901234" />
      </div>
    </aside>
  );
};
