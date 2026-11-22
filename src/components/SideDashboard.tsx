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
import { InstrumentSymbolIcon } from './InstrumentSymbolIcon';
import { deriveTrackVisualTokens, resolveTrackSymbolId } from '../utils/trackAppearance';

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
  bottomClearancePx?: number;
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
  bottomClearancePx = 0,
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
      <div className="relative z-0 w-7 liquid-glass-surface border-r border-white/[0.08] flex flex-col items-center py-2 select-none shrink-0">
        <button
          onClick={() => setIsMinimized(false)}
          className="text-[#8fa197] hover:text-white p-1 rounded-[4px] liquid-glass-interactive cursor-pointer"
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
    <aside
      data-testid="studio-browser"
      className="relative z-0 w-72 liquid-glass-surface border-r border-white/[0.08] flex flex-col select-none text-xs text-[#a5b5ad] shrink-0 h-full min-h-0 overflow-hidden"
    >
      {/* Side Bar Header with Minimize Button */}
      <div className="p-2 border-b border-white/[0.08] flex items-center justify-between bg-white/[0.025] shrink-0">
        <div className="flex items-center gap-1.5">
          <SlidersHorizontal className="w-3.5 h-3.5 text-[#88bba3]" />
          <span className="font-bold text-xs text-[#e6ece9] tracking-wide">Studio Browser</span>
        </div>
        <button
          onClick={() => setIsMinimized(true)}
          className="p-1 rounded-[4px] text-[#8fa197] hover:text-white hover:bg-white/[0.08] liquid-glass-interactive cursor-pointer"
          title="Minimize Studio Browser"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* DEDICATED FULL-HEIGHT SCROLL CONTAINER WITH FRICTIONLESS VERTICAL SCROLLING */}
      <div
        tabIndex={0}
        className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden touch-pan-y overscroll-contain p-2.5 space-y-3.5 scrollbar-thin scrollbar-thumb-[#33473d] hover:scrollbar-thumb-[#4b6658] focus:outline-none scroll-smooth"
        style={{
          scrollbarGutter: 'stable',
          WebkitOverflowScrolling: 'touch',
          paddingBottom: `${Math.max(144, bottomClearancePx + 32)}px`,
        }}
      >
        {/* TWO PRIMARY MAIN ACTIONS AT THE TOP */}
        <div className="grid grid-cols-2 gap-1.5 shrink-0">
          <button
            onClick={() => fileInputRef.current?.click()}
            className="py-1.5 px-2 rounded-[5px] liquid-glass-item text-[#89cbb0] hover:text-[#b7e8d3] font-bold text-[9.5px] flex items-center justify-center gap-1.5 cursor-pointer"
            title="Load Audio File (.wav, .mp3, .flac, .ogg)"
          >
            <Upload className="w-3 h-3 text-[#89cbb0]" />
            <span>+ Load Audio</span>
          </button>

          <button
            onClick={onAddMidiTrack}
            className="py-1.5 px-2 rounded-[5px] liquid-glass-item text-[#8db8e8] hover:text-[#bedbff] font-bold text-[9.5px] flex items-center justify-center gap-1.5 cursor-pointer"
            title="Add blank empty MIDI track ready for notes"
          >
            <Music className="w-3 h-3 text-[#8db8e8]" />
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
        <div className="space-y-2 pt-1.5 border-t border-white/[0.07]">
          <div className="grid grid-cols-2 gap-1 bg-black/30 p-1 rounded-[6px] border border-white/[0.08] text-[8.5px] font-mono backdrop-blur-md">
            <button
              data-testid="browser-tab-instruments"
              onClick={() => setLibraryTab('instruments')}
              className={`py-1 px-1.5 rounded-[4px] text-center uppercase font-bold liquid-glass-interactive cursor-pointer ${
                libraryTab === 'instruments'
                  ? 'bg-[#284a40] border border-white/[0.16] text-[#e7f3ed] shadow-xs'
                  : 'text-[#84958c] hover:text-[#dce7e1] hover:bg-white/[0.04]'
              }`}
            >
              Instruments
            </button>
            <button
              data-testid="browser-tab-samples"
              onClick={() => setLibraryTab('samples')}
              className={`py-1 px-1.5 rounded-[4px] text-center uppercase font-bold liquid-glass-interactive cursor-pointer ${
                libraryTab === 'samples'
                  ? 'bg-[#284a40] border border-white/[0.16] text-[#e7f3ed] shadow-xs'
                  : 'text-[#84958c] hover:text-[#dce7e1] hover:bg-white/[0.04]'
              }`}
            >
              Loops &amp; Sounds
            </button>
            <button
              data-testid="browser-tab-fx"
              onClick={() => setLibraryTab('fx')}
              className={`py-1 px-1.5 rounded-[4px] text-center uppercase font-bold liquid-glass-interactive flex items-center justify-center gap-1 cursor-pointer ${
                libraryTab === 'fx'
                  ? 'bg-[#284a40] border border-white/[0.16] text-[#e7f3ed] shadow-xs'
                  : 'text-[#84958c] hover:text-[#dce7e1] hover:bg-white/[0.04]'
              }`}
              title="12 Core Studio FX Effects (Drag onto any clip, track, or FX Device Strip)"
            >
              <Sparkles className="w-2.5 h-2.5 shrink-0" />
              <span>FX Effects</span>
            </button>
            <button
              data-testid="browser-tab-mylibrary"
              onClick={() => setLibraryTab('mylibrary')}
              className={`py-1 px-1.5 rounded-[4px] text-center uppercase font-bold liquid-glass-interactive flex items-center justify-center gap-1 cursor-pointer ${
                libraryTab === 'mylibrary'
                  ? 'bg-[#28405c] border border-white/[0.16] text-[#e4eef9] shadow-xs'
                  : 'text-[#84958c] hover:text-[#dce7e1] hover:bg-white/[0.04]'
              }`}
              title="Permanent Custom Sample Library (Persists across all projects)"
            >
              <Bookmark className="w-2.5 h-2.5 shrink-0" />
              <span>My Library</span>
            </button>
          </div>

          {/* TAB 1: ALL REAL INSTRUMENTS & SYNTHS (Instruments section maintained, items cleared per instruction) */}
          {libraryTab === 'instruments' && (
            <div className="space-y-2.5 liquid-tab-enter">
              <div className="p-2.5 rounded-[6px] liquid-glass-card space-y-2">
                <div className="text-[9px] font-bold text-[#e6ece9] uppercase tracking-wide flex items-center gap-1.5">
                  <SlidersHorizontal className="w-3 h-3 text-[#88bba3]" />
                  <span>Instrument Track Bay</span>
                </div>
                <p className="text-[8px] text-[#83958b] leading-relaxed">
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
                          color: '#254756',
                        })
                      );
                      e.dataTransfer.setData('text/plain', 'Poly Synth');
                    }}
                    onClick={onAddMidiTrack}
                    className="p-2 rounded-[5px] liquid-glass-item text-[#8fd0b3] hover:text-[#c7ebda] font-bold flex items-center justify-between cursor-grab active:cursor-grabbing"
                    title="Click to add Blank MIDI Track or drag to apply Poly Synth to any lane"
                  >
                    <div className="flex items-center gap-1.5 truncate">
                      <Music className="w-3 h-3 shrink-0 text-[#8fd0b3]" />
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
                          color: '#284a40',
                        })
                      );
                      e.dataTransfer.setData('text/plain', 'Simpler');
                    }}
                    onClick={() =>
                      onAddInstrumentTrack?.({
                        name: 'Simpler',
                        type: 'midi',
                        instrumentType: 'sampler',
                        color: '#284a40',
                      })
                    }
                    className="p-2 rounded-[5px] liquid-glass-item text-[#a4d4bc] hover:text-white font-semibold flex items-center justify-between cursor-grab active:cursor-grabbing"
                    title="Click or drag Simpler onto any timeline track"
                  >
                    <div className="flex items-center gap-1.5 truncate">
                      <Sparkles className="w-3 h-3 shrink-0 text-[#8fd0b3]" />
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
                          color: '#592e37',
                        })
                      );
                      e.dataTransfer.setData('text/plain', 'Drum Rack');
                    }}
                    onClick={() =>
                      onAddInstrumentTrack?.({
                        name: 'Drum Rack',
                        type: 'midi',
                        instrumentType: 'drums',
                        color: '#592e37',
                      })
                    }
                    className="p-2 rounded-[5px] liquid-glass-item text-[#d9a6af] hover:text-white font-semibold flex items-center justify-between cursor-grab active:cursor-grabbing"
                    title="Click or drag Drum Rack onto any timeline track"
                  >
                    <div className="flex items-center gap-1.5 truncate">
                      <Layers className="w-3 h-3 shrink-0 text-[#d9a6af]" />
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
                    className="p-2 rounded-[5px] liquid-glass-item text-[#a8d8c2] hover:text-white font-bold flex items-center justify-between cursor-grab active:cursor-grabbing"
                    title="Flagship Master Wavetable Synth (3 Osc + Dual Filter + Drag-Drop Matrix)"
                  >
                    <div className="flex items-center gap-1.5 truncate">
                      <Sparkles className="w-3 h-3 shrink-0 text-[#88bba3]" />
                      <span className="truncate">+ Aether Wave (Synth)</span>
                    </div>
                    <Plus className="w-3 h-3 shrink-0" />
                  </button>
                </div>
              </div>

              {/* Group A: Keys & Pianos */}
              <div className="p-2.5 rounded-[6px] liquid-glass-card space-y-2">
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
                        className="p-1.5 rounded-[5px] liquid-glass-item flex items-center justify-between gap-1.5 group cursor-grab active:cursor-grabbing"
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
                className="p-2.5 rounded-[6px] liquid-glass-card space-y-2"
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
                        className="p-1.5 rounded-[5px] liquid-glass-item flex items-center justify-between gap-1.5 group cursor-grab active:cursor-grabbing"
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
                className="p-2.5 rounded-[6px] liquid-glass-card space-y-2"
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
                        className="p-1.5 rounded-[5px] liquid-glass-item flex items-center justify-between gap-1.5 group cursor-grab active:cursor-grabbing"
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
                className="p-2.5 rounded-[6px] liquid-glass-card space-y-2"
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
                        className="p-1.5 rounded-[5px] liquid-glass-item flex items-center justify-between gap-1.5 group cursor-grab active:cursor-grabbing"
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
            <div className="space-y-2 liquid-tab-enter">
              {/* Category Pills */}
              <div className="flex items-center gap-1 overflow-x-auto pb-1 text-[7.5px] font-mono no-scrollbar">
                {sampleCategories.map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setSampleCategoryFilter(cat)}
                    className={`px-1.5 py-0.5 rounded-[4px] shrink-0 border liquid-glass-interactive cursor-pointer ${
                      sampleCategoryFilter === cat
                        ? 'bg-[#284a40] border-white/[0.16] text-[#e7f3ed] font-bold'
                        : 'bg-white/[0.03] border-white/[0.07] text-[#84958c] hover:text-white hover:bg-white/[0.08]'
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
                      className="p-1.5 rounded-[5px] liquid-glass-item flex items-center justify-between group cursor-grab"
                      title={`Drag ${smp.name} onto any timeline track`}
                    >
                      <div className="flex items-center gap-1.5 truncate">
                        <button
                          onClick={() => handleToggleAuditionSample(smp)}
                          className={`w-5 h-5 rounded-[4px] flex items-center justify-center liquid-glass-interactive shrink-0 cursor-pointer ${
                            isAuditioning
                              ? 'bg-[#284a40] text-white'
                              : 'bg-white/[0.06] text-[#7e8f86] group-hover:text-[#a4d4bc]'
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
                        className="px-1.5 py-0.5 rounded-[4px] bg-white/[0.06] hover:bg-[#284a40] text-[#9ec9b5] hover:text-white font-semibold text-[8px] flex items-center gap-0.5 liquid-glass-interactive shrink-0 cursor-pointer"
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
            <div data-testid="browser-fx-effects-list" className="space-y-2.5 liquid-tab-enter">
              <div className="p-2 rounded-[6px] liquid-glass-card text-[8px] font-mono text-[#9db2a7] leading-relaxed">
                Drag onto any <span className="text-[#a4d4bc] font-bold">Audio/MIDI clip</span> or track lane, then click the effect in <span className="text-[#e6ece9] font-bold">Selected Track</span> to open its strip below.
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
                    className="p-2 rounded-[6px] liquid-glass-card space-y-1.5"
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
                          className="p-1.5 rounded-[5px] liquid-glass-item flex items-center justify-between gap-1.5 cursor-grab active:cursor-grabbing"
                          title={`Drag ${fx.name} onto any clip or track lane`}
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className="w-2 h-2 rounded-[2px] shrink-0"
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
                            className="px-1.5 py-0.5 rounded-[4px] bg-white/[0.06] hover:bg-[#284a40] border border-white/[0.08] text-[#9ec9b5] hover:text-white font-bold text-[8px] flex items-center gap-0.5 shrink-0 cursor-pointer liquid-glass-interactive"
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
            <div className="space-y-2 liquid-tab-enter">
              <div className="flex items-center justify-between">
                <span className="text-[8px] font-mono text-[#90bce8] uppercase font-bold">
                  Permanent Samples ({userSamples.length})
                </span>
                <button
                  onClick={() => userSampleInputRef.current?.click()}
                  disabled={isUploadingUserSample}
                  className="py-1 px-2 rounded-[5px] bg-sky-500/12 hover:bg-sky-500/20 border border-sky-400/25 text-[#9bc6f2] font-bold text-[8.5px] flex items-center gap-1 liquid-glass-interactive cursor-pointer"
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
                <div className="p-3 liquid-glass-card border-dashed rounded-[6px] text-center text-[#7e8f86] text-[8.5px] space-y-1">
                  <div>No custom samples uploaded yet.</div>
                  <div className="text-[#8fc8af]">Upload kicks, loops, or vocals to keep them permanently across all projects!</div>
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
                        className="p-1.5 rounded-[5px] liquid-glass-item flex items-center justify-between group cursor-grab"
                        title={`Drag ${smp.name} onto any timeline track`}
                      >
                        <div className="flex items-center gap-1.5 truncate">
                          <button
                            onClick={() => handleToggleAuditionUserSample(smp)}
                            className={`w-5 h-5 rounded-[4px] flex items-center justify-center liquid-glass-interactive shrink-0 ${
                              isAuditioning
                                ? 'bg-sky-500/30 border border-sky-400/50 text-sky-100'
                                : 'bg-white/[0.04] border border-white/[0.06] text-[#83968c] group-hover:text-sky-200'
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
                            className="px-1.5 py-0.5 rounded-[4px] bg-sky-500/12 hover:bg-sky-500/24 border border-sky-400/25 text-[#9bc6f2] font-semibold text-[8px] flex items-center gap-0.5 liquid-glass-interactive cursor-pointer"
                            title="Add to song as audio track"
                          >
                            <Plus className="w-2.5 h-2.5" />
                            <span>Track</span>
                          </button>
                          <button
                            onClick={(e) => handleDeleteUserSample(smp.id, e)}
                            className="p-1 rounded-[4px] text-[#6c7d74] hover:text-red-300 hover:bg-red-950/35 liquid-glass-interactive cursor-pointer"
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
          <div className="space-y-2.5 pt-2 border-t border-white/[0.08]">
            <div className="flex items-center justify-between">
              <span className="text-[10px] uppercase font-bold text-[#7c8e84] tracking-wider">
                Selected Track
              </span>
              <button
                onClick={() => onDeleteSelectedTrack(selectedTrack.id)}
                className="flex items-center gap-1 text-[9px] text-red-400 hover:text-red-300 liquid-glass-interactive p-1 rounded-[4px] hover:bg-red-950/40 cursor-pointer"
                title="Delete this track"
              >
                <Trash2 className="w-3 h-3" />
                <span>Delete Track</span>
              </button>
            </div>

            {/* Track Name, Symbol & Type */}
            {(() => {
              const selTokens = deriveTrackVisualTokens(selectedTrack.color, true);
              const selSymbol = resolveTrackSymbolId(selectedTrack);
              return (
                <div className="p-2 rounded-[6px] liquid-glass-card space-y-1">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-5 h-5 rounded-[4px] border shrink-0 flex items-center justify-center"
                      style={{
                        backgroundColor: selTokens.badgeFill,
                        borderColor: selTokens.badgeBorder,
                        color: selTokens.badgeIconColor,
                      }}
                    >
                      <InstrumentSymbolIcon symbolId={selSymbol} className="w-3 h-3" />
                    </span>
                    <input
                      type="text"
                      value={selectedTrack.name}
                      onChange={(e) =>
                        onUpdateTrack(selectedTrack.id, { name: e.target.value })
                      }
                      className="font-bold text-xs text-[#e6ece9] bg-transparent focus:outline-none w-full border-b border-transparent focus:border-[#88bba3]"
                    />
                  </div>
                  <div className="flex items-center justify-between text-[8px] font-mono text-[#7a8b82]">
                    <span className="uppercase">{selectedTrack.type} Track</span>
                    <span className={selectedTrack.instrumentType === 'empty' || selectedTrack.instrumentType === 'none' ? 'text-amber-300/90 font-bold' : 'text-[#9ec9b5]'}>
                      {selectedTrack.instrumentType === 'empty' || selectedTrack.instrumentType === 'none'
                        ? 'Empty (Notes Only • Drop Instrument)'
                        : (selectedTrack.instrumentType || 'synth')}
                    </span>
                  </div>
                </div>
              );
            })()}

            {/* APPLIED FX LIST FOR SELECTED TRACK (Click any item to inspect in bottom FX Strip) */}
            {(() => {
              const appliedCards = flattenTrackFxCards(selectedTrack.masterFxChain);
              return (
                <div
                  data-testid="selected-track-applied-fx"
                  className="p-2 rounded-[6px] liquid-glass-card space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[9.5px] uppercase font-bold text-[#a4d4bc] tracking-wider">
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
                            className={`px-1.5 py-1 rounded-[5px] liquid-glass-item flex items-center justify-between gap-1.5 cursor-pointer ${
                              card.enabled ? '' : 'opacity-60'
                            }`}
                            title="Click to open and inspect this effect in the bottom FX Strip"
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className="w-2 h-2 rounded-[2px] shrink-0"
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
                                className={`w-5 h-5 rounded-[4px] flex items-center justify-center border liquid-glass-interactive cursor-pointer ${
                                  card.enabled
                                    ? 'bg-[#284a40] border-white/[0.16] text-[#cfe8dc]'
                                    : 'bg-white/[0.04] border-white/[0.07] text-[#6a7a72]'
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
                                className="w-5 h-5 rounded-[4px] flex items-center justify-center border border-white/[0.07] bg-white/[0.04] text-[#7a8b82] hover:text-red-400 hover:border-red-500/40 liquid-glass-interactive cursor-pointer"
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

            {/* 18 DIRECT SOUND SHAPING ROTARY KNOBS (REAL-TIME DSP + INLINE RENAME + WHEEL + DBLCLICK RESET) */}
            <div className="space-y-1.5 pt-1" data-testid="sound-knobs-section">
              <div className="flex items-center justify-between">
                <span className="text-[10px] uppercase font-bold text-[#9ec9b5] tracking-wider block">
                  Sound Knobs (18)
                </span>
                <span className="text-[8px] font-mono text-[#8fb8a4] flex items-center gap-1 font-semibold">
                  Real-Time FX
                </span>
              </div>

              {(() => {
                const getKnobLabel = (key: string, fallback: string) =>
                  selectedTrack.customKnobLabels?.[key] || fallback;
                const handleRenameKnob = (key: string, nextLabel: string) => {
                  onUpdateTrack(selectedTrack.id, {
                    customKnobLabels: {
                      ...(selectedTrack.customKnobLabels || {}),
                      [key]: nextLabel,
                    },
                  });
                };

                return (
                  <div className="grid grid-cols-3 gap-x-1.5 gap-y-2.5 p-2 rounded-[6px] liquid-glass-card">
                    {/* 1. CUTOFF */}
                    <RotaryKnob
                      testId="knob-cutoff"
                      label={getKnobLabel('filterCutoff', 'CUTOFF')}
                      labelEditable
                      onRenameLabel={(next) => handleRenameKnob('filterCutoff', next)}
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
                      testId="knob-reso"
                      label={getKnobLabel('resonance', 'RESO')}
                      labelEditable
                      onRenameLabel={(next) => handleRenameKnob('resonance', next)}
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

                    {/* 3. HIGHPASS */}
                    <RotaryKnob
                      testId="knob-hpf"
                      label={getKnobLabel('highpassHz', 'HPF')}
                      labelEditable
                      onRenameLabel={(next) => handleRenameKnob('highpassHz', next)}
                      value={selectedTrack.fx.highpassHz ?? 20}
                      min={20}
                      max={2500}
                      step={10}
                      defaultValue={20}
                      size={28}
                      color="#6ee7b7"
                      formatValue={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}Hz`)}
                      onChange={(v) =>
                        onUpdateTrack(selectedTrack.id, {
                          fx: { ...selectedTrack.fx, highpassHz: v },
                        })
                      }
                    />

                    {/* 4. LOW SHELF EQ */}
                    <RotaryKnob
                      testId="knob-low-eq"
                      label={getKnobLabel('lowShelfGainDb', 'LOW EQ')}
                      labelEditable
                      onRenameLabel={(next) => handleRenameKnob('lowShelfGainDb', next)}
                      value={selectedTrack.fx.lowShelfGainDb ?? 0}
                      min={-12}
                      max={12}
                      step={0.5}
                      defaultValue={0}
                      size={28}
                      color="#fbbf24"
                      formatValue={(v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}dB`}
                      onChange={(v) =>
                        onUpdateTrack(selectedTrack.id, {
                          fx: { ...selectedTrack.fx, lowShelfGainDb: v },
                        })
                      }
                    />

                    {/* 5. HIGH SHELF EQ */}
                    <RotaryKnob
                      testId="knob-high-eq"
                      label={getKnobLabel('highShelfGainDb', 'HIGH EQ')}
                      labelEditable
                      onRenameLabel={(next) => handleRenameKnob('highShelfGainDb', next)}
                      value={selectedTrack.fx.highShelfGainDb ?? 0}
                      min={-12}
                      max={12}
                      step={0.5}
                      defaultValue={0}
                      size={28}
                      color="#34d399"
                      formatValue={(v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}dB`}
                      onChange={(v) =>
                        onUpdateTrack(selectedTrack.id, {
                          fx: { ...selectedTrack.fx, highShelfGainDb: v },
                        })
                      }
                    />

                    {/* 6. REVERB */}
                    <RotaryKnob
                      testId="knob-reverb"
                      label={getKnobLabel('reverbMix', 'REVERB')}
                      labelEditable
                      onRenameLabel={(next) => handleRenameKnob('reverbMix', next)}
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

                    {/* 7. DELAY MIX */}
                    <RotaryKnob
                      testId="knob-delay"
                      label={getKnobLabel('delayMix', 'DELAY')}
                      labelEditable
                      onRenameLabel={(next) => handleRenameKnob('delayMix', next)}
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

                    {/* 8. DELAY TIME */}
                    <RotaryKnob
                      testId="knob-delay-time"
                      label={getKnobLabel('delayTime', 'DLY TIME')}
                      labelEditable
                      onRenameLabel={(next) => handleRenameKnob('delayTime', next)}
                      value={selectedTrack.fx.delayTime ?? 0.32}
                      min={0.05}
                      max={1.0}
                      step={0.01}
                      defaultValue={0.32}
                      size={28}
                      color="#60a5fa"
                      formatValue={(v) => `${Math.round(v * 1000)}ms`}
                      onChange={(v) =>
                        onUpdateTrack(selectedTrack.id, {
                          fx: { ...selectedTrack.fx, delayTime: v },
                        })
                      }
                    />

                    {/* 9. DELAY FEEDBACK */}
                    <RotaryKnob
                      testId="knob-delay-feedback"
                      label={getKnobLabel('delayFeedback', 'ECHO FB')}
                      labelEditable
                      onRenameLabel={(next) => handleRenameKnob('delayFeedback', next)}
                      value={selectedTrack.fx.delayFeedback ?? 0.35}
                      min={0}
                      max={0.85}
                      step={0.01}
                      defaultValue={0.35}
                      size={28}
                      color="#818cf8"
                      formatValue={(v) => `${Math.round(v * 100)}%`}
                      onChange={(v) =>
                        onUpdateTrack(selectedTrack.id, {
                          fx: { ...selectedTrack.fx, delayFeedback: v },
                        })
                      }
                    />

                    {/* 10. DRIVE / SATURATION */}
                    <RotaryKnob
                      testId="knob-drive"
                      label={getKnobLabel('drive', 'DRIVE')}
                      labelEditable
                      onRenameLabel={(next) => handleRenameKnob('drive', next)}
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

                    {/* 11. PUNCH / COMPRESSION */}
                    <RotaryKnob
                      testId="knob-punch"
                      label={getKnobLabel('compression', 'PUNCH')}
                      labelEditable
                      onRenameLabel={(next) => handleRenameKnob('compression', next)}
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

                    {/* 12. WIDTH */}
                    <RotaryKnob
                      testId="knob-width"
                      label={getKnobLabel('chorus', 'WIDTH')}
                      labelEditable
                      onRenameLabel={(next) => handleRenameKnob('chorus', next)}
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

                    {/* 13. ATTACK */}
                    <RotaryKnob
                      testId="knob-attack"
                      label={getKnobLabel('attack', 'ATTACK')}
                      labelEditable
                      onRenameLabel={(next) => handleRenameKnob('attack', next)}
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

                    {/* 14. RELEASE */}
                    <RotaryKnob
                      testId="knob-release"
                      label={getKnobLabel('release', 'RELEASE')}
                      labelEditable
                      onRenameLabel={(next) => handleRenameKnob('release', next)}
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

                    {/* 15. PITCH */}
                    <RotaryKnob
                      testId="knob-pitch"
                      label={getKnobLabel('pitchSemitones', 'PITCH')}
                      labelEditable
                      onRenameLabel={(next) => handleRenameKnob('pitchSemitones', next)}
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

                    {/* 16. DETUNE (FINE CENTS) */}
                    <RotaryKnob
                      testId="knob-detune"
                      label={getKnobLabel('fineTuneCents', 'DETUNE')}
                      labelEditable
                      onRenameLabel={(next) => handleRenameKnob('fineTuneCents', next)}
                      value={selectedTrack.fx.fineTuneCents ?? 0}
                      min={-100}
                      max={100}
                      step={1}
                      defaultValue={0}
                      size={28}
                      color="#a78bfa"
                      formatValue={(v) => `${v > 0 ? '+' : ''}${Math.round(v)}ct`}
                      onChange={(v) =>
                        onUpdateTrack(selectedTrack.id, {
                          fx: { ...selectedTrack.fx, fineTuneCents: v },
                        })
                      }
                    />

                    {/* 17. PAN */}
                    <RotaryKnob
                      testId="knob-pan"
                      label={getKnobLabel('pan', 'PAN')}
                      labelEditable
                      onRenameLabel={(next) => handleRenameKnob('pan', next)}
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

                    {/* 18. GAIN / VOLUME */}
                    <RotaryKnob
                      testId="knob-gain"
                      label={getKnobLabel('volume', 'GAIN')}
                      labelEditable
                      onRenameLabel={(next) => handleRenameKnob('volume', next)}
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
                );
              })()}
            </div>
          </div>
        ) : (
          <div className="text-[11px] text-[#6c7d74] py-4 text-center">
            Click any track to shape its sound with the 18 quick knobs.
          </div>
        )}

        {/* GOOGLE ADSENSE MONETIZATION BANNER AT BOTTOM */}
        <AdSenseBanner className="mt-2" slotId="5678901234" />
      </div>
    </aside>
  );
};
