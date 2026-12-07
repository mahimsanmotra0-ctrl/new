import React, { useState } from 'react';
import { FolderOpen, Plus, Power, Save } from 'lucide-react';
import type {
  ChannelStripPreset,
  MasterFxCardNode,
  MasterFxChainNode,
  Track,
} from '../types/daw';
import { getMasterFxCatalogItem } from '../utils/masterFxRack';
import {
  FACTORY_CHANNEL_STRIP_PRESETS,
  applyChannelStripPreset,
  serializeChannelStripPreset,
} from '../utils/ableConsolePro';
import { RotaryKnob } from './RotaryKnob';

export const FX_DRAG_MIME = 'application/ablemini-fx-card';

export function flattenConsoleFxCards(nodes?: MasterFxChainNode[]): MasterFxCardNode[] {
  if (!nodes || nodes.length === 0) return [];
  const out: MasterFxCardNode[] = [];
  for (const n of nodes) {
    if (n.kind === 'effect') out.push(n);
    else if (n.children) out.push(...flattenConsoleFxCards(n.children));
  }
  return out;
}

interface AbleConsoleStripFxStackProps {
  targetId: 'master' | string;
  track?: Track;
  fxChain: MasterFxChainNode[];
  postFaderStartIndex?: number;
  fxBypassed?: boolean;
  compactStrip?: boolean;
  maxVisibleSlots?: number;
  userPresets?: ChannelStripPreset[];
  onToggleTrackFxBypass?: () => void;
  onChangePostFaderIndex?: (idx: number) => void;
  onToggleFxCard?: (instanceId: string) => void;
  onUpdateFxMix?: (instanceId: string, mix: number) => void;
  onInspectFx?: (instanceId: string, effectId: string) => void;
  onAddQuickFx?: (effectId: string) => void;
  onReorderFx?: (fromIdx: number, toIdx: number) => void;
  onCopyFxFromExternal?: (sourceTargetId: string, instanceId: string) => void;
  onApplyStripPreset?: (updates: Partial<Track>) => void;
  onSaveStripPreset?: (preset: ChannelStripPreset) => void;
}

/**
 * FL-Style Numbered Insert FX Slot Stack with:
 * - Per-slot Power & 0..100% Wet/Dry Mix Knob
 * - Cubase-style Pre/Post-Fader Divider Line
 * - Hover Shift+Mouse-Wheel & Drag Reordering
 * - Cross-Strip Drag-to-Copy FX
 * - Logic-style Save/Load Channel Strip Preset Menu
 */
export const AbleConsoleStripFxStack: React.FC<AbleConsoleStripFxStackProps> = ({
  targetId,
  track,
  fxChain,
  postFaderStartIndex,
  fxBypassed = false,
  compactStrip = false,
  maxVisibleSlots = 6,
  userPresets = [],
  onToggleTrackFxBypass,
  onChangePostFaderIndex,
  onToggleFxCard,
  onUpdateFxMix,
  onInspectFx,
  onAddQuickFx,
  onReorderFx,
  onCopyFxFromExternal,
  onApplyStripPreset,
  onSaveStripPreset,
}) => {
  const [presetMenuOpen, setPresetMenuOpen] = useState(false);
  const [savingDraft, setSavingDraft] = useState('');
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);

  const cards = flattenConsoleFxCards(fxChain);
  const resolvedPostStart =
    typeof postFaderStartIndex === 'number'
      ? Math.max(0, Math.min(cards.length, postFaderStartIndex))
      : cards.length;

  const slotLimit = compactStrip
    ? Math.max(2, Math.min(maxVisibleSlots, cards.length + 1))
    : Math.max(4, Math.min(8, cards.length + 1));

  const handleDropOnSlot = (e: React.DragEvent, destSlotIdx: number) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverIdx(null);
    const raw = e.dataTransfer.getData(FX_DRAG_MIME);
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as {
        sourceTargetId: string;
        instanceId: string;
        fromIdx: number;
      };
      if (parsed.sourceTargetId === targetId) {
        if (typeof parsed.fromIdx === 'number' && parsed.fromIdx !== destSlotIdx) {
          const clampedDest = Math.max(0, Math.min(cards.length - 1, destSlotIdx));
          onReorderFx?.(parsed.fromIdx, clampedDest);
        }
      } else {
        onCopyFxFromExternal?.(parsed.sourceTargetId, parsed.instanceId);
      }
    } catch {
      // ignore malformed drop payload
    }
  };

  return (
    <div
      className={`flex flex-col gap-0.5 select-none ${
        compactStrip ? 'px-1 py-0.5 border-b border-white/[0.06] bg-black/15' : ''
      }`}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Compact Header: Track Master FX Bypass + Strip Preset Menu */}
      <div className="flex items-center justify-between gap-1 text-[7.5px] relative">
        <span className="uppercase tracking-wider text-[var(--daw-text-subtle)] font-bold">
          FX {cards.length > 0 ? `(${cards.length})` : ''}
        </span>
        <div className="flex items-center gap-0.5">
          {track && onApplyStripPreset && (
            <button
              type="button"
              onClick={() => setPresetMenuOpen((v) => !v)}
              className="px-1 py-[0.5px] rounded-[3px] bg-white/[0.05] border border-white/[0.08] hover:border-[var(--daw-accent)] text-[var(--daw-text-muted)] hover:text-white cursor-pointer flex items-center gap-0.5"
              title="Load or Save Full Channel Strip Preset"
            >
              <FolderOpen className="w-2 h-2" />
              {!compactStrip && <span>Strip</span>}
            </button>
          )}
          {onToggleTrackFxBypass && (
            <button
              type="button"
              onClick={onToggleTrackFxBypass}
              className={`px-1 py-[0.5px] rounded-[3px] border cursor-pointer flex items-center gap-0.5 transition-colors ${
                fxBypassed
                  ? 'bg-amber-500/80 border-amber-300 text-stone-950 font-bold'
                  : 'bg-white/[0.05] border-white/[0.08] text-[#57d99f] hover:border-[#57d99f]/50'
              }`}
              title={fxBypassed ? 'Master Track FX Bypassed — Click to Activate' : 'Bypass All FX on Strip'}
            >
              <Power className="w-2 h-2" />
              {!compactStrip && <span>{fxBypassed ? 'BYP' : 'ON'}</span>}
            </button>
          )}
        </div>

        {/* Channel Strip Preset Popover */}
        {presetMenuOpen && track && onApplyStripPreset && (
          <div className="absolute right-0 top-5 z-50 w-[196px] rounded-[7px] bg-[#0e1411]/95 backdrop-blur-md border border-white/[0.12] shadow-xl p-1.5 text-[9px] space-y-1">
            <div className="text-[8px] uppercase tracking-wider text-[var(--daw-text-muted)] px-1">
              Channel Strip Presets
            </div>
            {[...userPresets, ...FACTORY_CHANNEL_STRIP_PRESETS].map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  onApplyStripPreset(applyChannelStripPreset(track, preset));
                  setPresetMenuOpen(false);
                }}
                className="w-full text-left px-1.5 py-1 rounded-[4px] hover:bg-white/[0.08] hover:text-[#57d99f] cursor-pointer flex items-center justify-between gap-1"
              >
                <span className="truncate">{preset.name}</span>
                <span className="text-[7.5px] opacity-55 shrink-0">
                  {preset.category || 'Strip'}
                </span>
              </button>
            ))}
            {onSaveStripPreset && (
              <div className="pt-1 border-t border-white/[0.08] flex items-center gap-1">
                <input
                  type="text"
                  value={savingDraft}
                  onChange={(e) => setSavingDraft(e.target.value)}
                  placeholder="Save strip name..."
                  className="flex-1 min-w-0 px-1.5 py-0.5 rounded bg-black/50 border border-white/[0.1] text-[8.5px] text-white focus:outline-none focus:border-[var(--daw-accent)]"
                />
                <button
                  type="button"
                  onClick={() => {
                    onSaveStripPreset(
                      serializeChannelStripPreset(track, savingDraft || `${track.name} Strip`)
                    );
                    setSavingDraft('');
                    setPresetMenuOpen(false);
                  }}
                  className="p-1 rounded bg-[var(--daw-accent)] text-stone-950 hover:brightness-110 cursor-pointer"
                  title="Save Channel Strip Preset"
                >
                  <Save className="w-2.5 h-2.5" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Insert Slot Rows + Cubase Pre/Post-Fader Divider */}
      <div className="space-y-[2px]">
        {Array.from({ length: slotLimit }).map((_, slotIdx) => {
          const card = cards[slotIdx];
          const showPrePostDivider =
            slotIdx === resolvedPostStart && cards.length > 0 && slotIdx <= cards.length;

          return (
            <React.Fragment key={card ? card.instanceId : `empty_${slotIdx}`}>
              {showPrePostDivider && (
                <div
                  onClick={() => {
                    if (!onChangePostFaderIndex) return;
                    const nextIdx =
                      resolvedPostStart >= cards.length ? Math.max(0, cards.length - 1) : resolvedPostStart + 1;
                    onChangePostFaderIndex(nextIdx);
                  }}
                  className="flex items-center gap-1 py-[1px] cursor-pointer group"
                  title="Pre / Post-Fader FX Divider (click to shift split point)"
                >
                  <div className="flex-1 h-[1px] bg-sky-400/55 group-hover:bg-sky-300" />
                  <span className="text-[6.5px] uppercase tracking-wider text-sky-300/80 font-bold">
                    {resolvedPostStart === 0 ? 'Post' : 'Fader'}
                  </span>
                  <div className="flex-1 h-[1px] bg-sky-400/55 group-hover:bg-sky-300" />
                </div>
              )}

              {!card ? (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverIdx(slotIdx);
                  }}
                  onDragLeave={() => setDragOverIdx(null)}
                  onDrop={(e) => handleDropOnSlot(e, slotIdx)}
                  className={`h-[18px] px-1 rounded-[3px] border flex items-center justify-between text-[7.5px] transition-colors ${
                    dragOverIdx === slotIdx
                      ? 'bg-[#57d99f]/15 border-[#57d99f]'
                      : 'bg-white/[0.02] border-white/[0.05] text-[var(--daw-text-subtle)]'
                  }`}
                >
                  <span>{slotIdx + 1}. —</span>
                  {slotIdx === cards.length && onAddQuickFx && (
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        onClick={() => onAddQuickFx('parametric_eq')}
                        className="px-1 rounded bg-white/[0.05] hover:text-[#57d99f] cursor-pointer"
                        title="Insert AbleEQ"
                      >
                        <Plus className="w-2 h-2 inline" />
                        EQ
                      </button>
                      {!compactStrip && (
                        <button
                          type="button"
                          onClick={() => onAddQuickFx('dynamic_compressor')}
                          className="px-1 rounded bg-white/[0.05] hover:text-[#57d99f] cursor-pointer"
                          title="Insert Compressor"
                        >
                          +C
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData(
                      FX_DRAG_MIME,
                      JSON.stringify({
                        sourceTargetId: targetId,
                        instanceId: card.instanceId,
                        fromIdx: slotIdx,
                      })
                    );
                    e.dataTransfer.effectAllowed = 'copyMove';
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverIdx(slotIdx);
                  }}
                  onDragLeave={() => setDragOverIdx(null)}
                  onDrop={(e) => handleDropOnSlot(e, slotIdx)}
                  onWheel={(e) => {
                    if (!e.shiftKey || !onReorderFx) return;
                    e.preventDefault();
                    e.stopPropagation();
                    const dir = e.deltaY > 0 ? 1 : -1;
                    const nextIdx = Math.max(0, Math.min(cards.length - 1, slotIdx + dir));
                    if (nextIdx !== slotIdx) onReorderFx(slotIdx, nextIdx);
                  }}
                  className={`h-[20px] px-1 rounded-[3px] border flex items-center justify-between gap-1 text-[7.5px] transition-colors ${
                    dragOverIdx === slotIdx
                      ? 'border-[#57d99f] bg-[#57d99f]/15'
                      : card.enabled && !fxBypassed
                      ? 'bg-white/[0.055] border-white/[0.1] text-[var(--daw-text)]'
                      : 'bg-black/35 border-white/[0.05] text-[var(--daw-text-subtle)] line-through'
                  }`}
                  title="Shift+Wheel or drag to reorder · Drag onto another strip to copy"
                >
                  <button
                    type="button"
                    onClick={() => onInspectFx?.(card.instanceId, card.effectId)}
                    className="flex-1 min-w-0 text-left truncate hover:text-[#57d99f] cursor-pointer"
                  >
                    {slotIdx + 1}. {getMasterFxCatalogItem(card.effectId)?.name || card.effectId}
                  </button>
                  {onUpdateFxMix && (
                    <RotaryKnob
                      label="Mix"
                      value={card.mix ?? 100}
                      min={0}
                      max={100}
                      step={1}
                      defaultValue={100}
                      size={compactStrip ? 13 : 15}
                      compact
                      hideUnderText
                      color="#57d99f"
                      formatValue={(v) => `${Math.round(v)}%`}
                      modTrackId={targetId === 'master' ? undefined : targetId}
                      modTargetKey={targetId === 'master' ? undefined : `fxslot:${card.instanceId}:mix`}
                      onChange={(val) => onUpdateFxMix(card.instanceId, val)}
                    />
                  )}
                  {onToggleFxCard && (
                    <button
                      type="button"
                      onClick={() => onToggleFxCard(card.instanceId)}
                      className={`w-2 h-2 rounded-full border shrink-0 cursor-pointer ${
                        card.enabled
                          ? 'bg-[#57d99f] border-[#9ef0ca]'
                          : 'bg-black/60 border-white/20'
                      }`}
                      title={card.enabled ? 'Disable FX slot' : 'Enable FX slot'}
                    />
                  )}
                </div>
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
};
