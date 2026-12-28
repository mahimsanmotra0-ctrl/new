import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Pipette, X } from 'lucide-react';
import { InstrumentSymbolId } from '../types/daw';
import {
  DARK_TRACK_PALETTE,
  MAJOR_INSTRUMENT_SYMBOLS,
  deriveTrackVisualTokens,
  hexToHsv,
  hsvToHex,
  normalizeHexColor,
} from '../utils/trackAppearance';
import { InstrumentSymbolIcon } from './InstrumentSymbolIcon';

interface TrackAppearancePopoverProps {
  isOpen: boolean;
  anchorRect: DOMRect | null;
  trackName: string;
  targetKind?: 'track' | 'clip';
  color: string;
  solidMatte?: boolean;
  symbolId: InstrumentSymbolId;
  onChangeColor: (hex: string) => void;
  onToggleSolidMatte?: (solidMatte: boolean) => void;
  onChangeSymbol: (symbolId: InstrumentSymbolId) => void;
  onApplyFinishToAll?: (solidMatte: boolean) => void;
  onApplyColorToAll?: (hex: string) => void;
  onApplyToTrackClips?: (color: string, solidMatte: boolean) => void;
  onClose: () => void;
}

export const TrackAppearancePopover: React.FC<TrackAppearancePopoverProps> = ({
  isOpen,
  anchorRect,
  trackName,
  targetKind = 'track',
  color,
  solidMatte = false,
  symbolId,
  onChangeColor,
  onToggleSolidMatte,
  onChangeSymbol,
  onApplyFinishToAll,
  onApplyColorToAll,
  onApplyToTrackClips,
  onClose,
}) => {
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const svPadRef = useRef<HTMLDivElement | null>(null);
  const hueBarRef = useRef<HTMLDivElement | null>(null);

  const [hsv, setHsv] = useState<{ h: number; s: number; v: number }>(() => hexToHsv(color));
  const [hexInput, setHexInput] = useState<string>(() => normalizeHexColor(color));
  const [draggingTarget, setDraggingTarget] = useState<'sv' | 'hue' | null>(null);
  const [position, setPosition] = useState<{ top: number; left: number }>({ top: 120, left: 420 });

  useEffect(() => {
    if (!isOpen) return;
    const norm = normalizeHexColor(color);
    setHexInput(norm);
    if (!draggingTarget) {
      setHsv(hexToHsv(norm));
    }
  }, [color, isOpen, draggingTarget]);

  useLayoutEffect(() => {
    if (!isOpen || !anchorRect) return;
    const panelWidth = 486;
    const panelHeight = 338;
    const margin = 12;

    // Open to the left of Track Controls so it never goes off the right screen edge
    let left = anchorRect.left - panelWidth - 10;
    if (left < margin) {
      left = Math.min(window.innerWidth - panelWidth - margin, anchorRect.right + 10);
    }
    let top = anchorRect.top - 12;
    if (top + panelHeight > window.innerHeight - margin) {
      top = Math.max(margin, window.innerHeight - panelHeight - margin);
    }
    top = Math.max(margin, top);

    setPosition({ top, left });
  }, [isOpen, anchorRect]);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (popoverRef.current && popoverRef.current.contains(target)) return;
      const el = e.target as HTMLElement | null;
      if (el?.closest?.('[data-track-appearance-trigger="true"]')) return;
      onClose();
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKey);
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!draggingTarget) return;

    const applySvFromClient = (clientX: number, clientY: number) => {
      const rect = svPadRef.current?.getBoundingClientRect();
      if (!rect) return;
      const s = Math.max(0, Math.min(100, ((clientX - rect.left) / Math.max(1, rect.width)) * 100));
      const v = Math.max(0, Math.min(100, (1 - (clientY - rect.top) / Math.max(1, rect.height)) * 100));
      const next = { h: hsv.h, s: Math.round(s), v: Math.round(v) };
      setHsv(next);
      const nextHex = hsvToHex(next.h, next.s, next.v);
      setHexInput(nextHex);
      onChangeColor(nextHex);
    };

    const applyHueFromClient = (clientX: number) => {
      const rect = hueBarRef.current?.getBoundingClientRect();
      if (!rect) return;
      const h = Math.max(0, Math.min(359, ((clientX - rect.left) / Math.max(1, rect.width)) * 360));
      const next = { h: Math.round(h), s: hsv.s, v: hsv.v };
      setHsv(next);
      const nextHex = hsvToHex(next.h, next.s, next.v);
      setHexInput(nextHex);
      onChangeColor(nextHex);
    };

    const handleMove = (e: MouseEvent) => {
      if (draggingTarget === 'sv') applySvFromClient(e.clientX, e.clientY);
      else if (draggingTarget === 'hue') applyHueFromClient(e.clientX);
    };
    const handleUp = () => setDraggingTarget(null);

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleUp);
    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleUp);
    };
  }, [draggingTarget, hsv.h, hsv.s, hsv.v, onChangeColor]);

  if (!isOpen || !anchorRect) return null;

  const tokens = deriveTrackVisualTokens(color, true, 'dark', { solidMatte });
  const pureHueHex = hsvToHex(hsv.h, 100, 100);

  return createPortal(
    <div
      ref={popoverRef}
      data-testid="track-appearance-popover"
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      className="fixed z-[120] w-[486px] max-w-[calc(100vw-24px)] rounded-[12px] liquid-glass-popover liquid-pop-in text-[var(--daw-text)] select-none overflow-hidden"
      style={{ top: `${position.top}px`, left: `${position.left}px` }}
    >
      {/* Header Strip */}
      <div className="px-3 py-2 border-b border-white/[0.08] flex items-center justify-between bg-white/[0.025]">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-5 h-5 rounded-[4px] border flex items-center justify-center shrink-0 transition-transform duration-200"
            style={{
              backgroundColor: tokens.badgeFill,
              borderColor: tokens.badgeBorder,
              color: tokens.badgeIconColor,
            }}
          >
            <InstrumentSymbolIcon symbolId={symbolId} className="w-3 h-3" />
          </span>
          <div className="min-w-0">
            <div className="text-[11px] font-bold text-[#eef5f1] truncate">{trackName}</div>
            <div className="text-[8.5px] font-mono text-[#8fa197] uppercase tracking-wider">
              {targetKind === 'clip'
                ? 'Clip Color & Solid Matte Finish'
                : 'Color Spectrum, Matte Finish & Symbol'}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="w-6 h-6 rounded-[5px] flex items-center justify-center text-[#8fa197] hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
          title="Close"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Dual-Column Body: Infinite Color Picker (Left) + Major Instrument Symbols (Right) */}
      <div className="p-3 grid grid-cols-[192px_1fr] gap-3">
        {/* LEFT: Infinite Color Selection Panel */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-[9px] font-mono uppercase tracking-wider text-[#9db0a6]">
            <span className="flex items-center gap-1">
              <Pipette className="w-2.5 h-2.5 text-[#9eb9ab]" />
              Infinite Color
            </span>
            <span className="text-[8px] text-[#788a80]">H{hsv.h}°</span>
          </div>

          {/* 2D Saturation / Brightness Field */}
          <div
            ref={svPadRef}
            data-testid="infinite-color-sv-pad"
            onMouseDown={(e) => {
              e.preventDefault();
              const rect = e.currentTarget.getBoundingClientRect();
              const s = Math.max(0, Math.min(100, ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100));
              const v = Math.max(0, Math.min(100, (1 - (e.clientY - rect.top) / Math.max(1, rect.height)) * 100));
              const next = { h: hsv.h, s: Math.round(s), v: Math.round(v) };
              setHsv(next);
              const nextHex = hsvToHex(next.h, next.s, next.v);
              setHexInput(nextHex);
              onChangeColor(nextHex);
              setDraggingTarget('sv');
            }}
            className="relative w-full h-[126px] rounded-[6px] border border-white/[0.12] overflow-hidden cursor-crosshair shadow-inner"
            style={{
              backgroundColor: pureHueHex,
              backgroundImage:
                'linear-gradient(to top, #000000, rgba(0,0,0,0)), linear-gradient(to right, #ffffff, rgba(255,255,255,0))',
            }}
          >
            <div
              className="absolute w-3 h-3 rounded-full border-2 border-white shadow-[0_1px_4px_rgba(0,0,0,0.9)] -translate-x-1/2 -translate-y-1/2 pointer-events-none"
              style={{
                left: `${hsv.s}%`,
                top: `${100 - hsv.v}%`,
                backgroundColor: color,
              }}
            />
          </div>

          {/* Continuous Hue Spectrum Slider */}
          <div
            ref={hueBarRef}
            data-testid="infinite-color-hue-bar"
            onMouseDown={(e) => {
              e.preventDefault();
              const rect = e.currentTarget.getBoundingClientRect();
              const h = Math.max(0, Math.min(359, ((e.clientX - rect.left) / Math.max(1, rect.width)) * 360));
              const next = { h: Math.round(h), s: hsv.s, v: hsv.v };
              setHsv(next);
              const nextHex = hsvToHex(next.h, next.s, next.v);
              setHexInput(nextHex);
              onChangeColor(nextHex);
              setDraggingTarget('hue');
            }}
            className="relative w-full h-3 rounded-[4px] border border-white/[0.14] cursor-ew-resize"
            style={{
              background:
                'linear-gradient(to right, #ff0000 0%, #ffff00 17%, #00ff00 33%, #00ffff 50%, #0000ff 67%, #ff00ff 83%, #ff0000 100%)',
            }}
            title="Drag anywhere across full 360° hue spectrum"
          >
            <div
              className="absolute top-1/2 w-2 h-4 -translate-x-1/2 -translate-y-1/2 rounded-[2px] bg-white border border-black/70 shadow-sm pointer-events-none"
              style={{ left: `${(hsv.h / 360) * 100}%` }}
            />
          </div>

          {/* Hex Readout & Native Input */}
          <div className="flex items-center gap-1.5">
            <div
              className="w-6 h-6 rounded-[4px] border border-white/[0.16] shrink-0 shadow-inner"
              style={{ backgroundColor: normalizeHexColor(color) }}
            />
            <input
              type="text"
              aria-label="Custom Hex Color"
              data-testid="infinite-color-hex-input"
              value={hexInput}
              onChange={(e) => {
                const raw = e.target.value;
                setHexInput(raw);
                if (/^#?[0-9a-fA-F]{6}$/.test(raw.trim())) {
                  const norm = normalizeHexColor(raw);
                  setHsv(hexToHsv(norm));
                  onChangeColor(norm);
                }
              }}
              onBlur={() => setHexInput(normalizeHexColor(color))}
              className="flex-1 min-w-0 h-6 px-2 rounded-[4px] bg-black/35 border border-white/[0.1] focus:border-white/30 focus:outline-none text-[10px] font-mono uppercase text-[#e6ece9]"
            />
          </div>

          {/* Curated Dark Studio Presets */}
          <div className="space-y-1">
            <div className="text-[8px] font-mono uppercase tracking-wider text-[#788a80]">
              Dark Studio Tones
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {DARK_TRACK_PALETTE.map((swatch) => {
                const active = normalizeHexColor(color) === swatch.hex;
                return (
                  <button
                    key={swatch.hex}
                    type="button"
                    data-testid={`dark-swatch-${swatch.hex.slice(1)}`}
                    onClick={() => {
                      setHexInput(swatch.hex);
                      setHsv(hexToHsv(swatch.hex));
                      onChangeColor(swatch.hex);
                    }}
                    className={`h-5 rounded-[4px] border flex items-center justify-center transition-transform duration-150 hover:scale-105 cursor-pointer ${
                      active ? 'border-white/80 ring-1 ring-white/40' : 'border-white/[0.12]'
                    }`}
                    style={{ backgroundColor: swatch.hex }}
                    title={swatch.name}
                  >
                    {active && <Check className="w-2.5 h-2.5 text-white/90" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Surface Finish Selector: Liquid Glass vs Solid Matte Finish */}
          {onToggleSolidMatte && (
            <div className="pt-1 border-t border-white/[0.08] space-y-1">
              <div className="flex items-center justify-between text-[8px] font-mono uppercase tracking-wider text-[#788a80]">
                <span>Surface Finish</span>
                <span className="text-[#9db0a6]">{solidMatte ? 'Solid Matte' : 'Liquid Glass'}</span>
              </div>
              <div className="grid grid-cols-2 gap-1 bg-black/35 p-0.5 rounded-[5px] border border-white/[0.08]">
                <button
                  type="button"
                  data-testid="appearance-finish-glass-btn"
                  onClick={() => onToggleSolidMatte(false)}
                  className={`py-1 px-1.5 rounded-[4px] text-[8.5px] font-semibold transition-colors cursor-pointer ${
                    !solidMatte
                      ? 'bg-white/[0.14] text-white border border-white/[0.18]'
                      : 'text-[#8fa197] hover:text-white'
                  }`}
                >
                  Liquid Glass
                </button>
                <button
                  type="button"
                  data-testid="appearance-finish-matte-btn"
                  onClick={() => onToggleSolidMatte(true)}
                  className={`py-1 px-1.5 rounded-[4px] text-[8.5px] font-semibold transition-colors cursor-pointer ${
                    solidMatte
                      ? 'bg-[var(--daw-accent)] text-[#0a130f] font-bold'
                      : 'text-[#8fa197] hover:text-white'
                  }`}
                >
                  Solid Matte
                </button>
              </div>
              {(onApplyFinishToAll || onApplyColorToAll || onApplyToTrackClips) && (
                <div className="grid grid-cols-2 gap-1 pt-1">
                  {onApplyFinishToAll && (
                    <button
                      type="button"
                      data-testid="appearance-apply-finish-all-btn"
                      onClick={() => onApplyFinishToAll(solidMatte)}
                      className="py-1 px-1.5 rounded-[4px] bg-white/[0.06] hover:bg-[var(--daw-accent-soft)] border border-white/[0.10] hover:border-[var(--daw-accent-ring)] text-[7.5px] font-mono font-semibold text-[#d3e1da] hover:text-[var(--daw-accent)] transition-colors cursor-pointer truncate"
                      title={
                        targetKind === 'clip'
                          ? 'Apply this surface finish to every clip & track'
                          : 'Apply this surface finish to all tracks, Master, and Track Controls header'
                      }
                    >
                      {targetKind === 'clip' ? 'Finish → All Clips' : 'Finish → All + Master'}
                    </button>
                  )}
                  {onApplyColorToAll && (
                    <button
                      type="button"
                      data-testid="appearance-apply-color-all-btn"
                      onClick={() => onApplyColorToAll(color)}
                      className="py-1 px-1.5 rounded-[4px] bg-white/[0.06] hover:bg-[var(--daw-accent-soft)] border border-white/[0.10] hover:border-[var(--daw-accent-ring)] text-[7.5px] font-mono font-semibold text-[#d3e1da] hover:text-[var(--daw-accent)] transition-colors cursor-pointer truncate"
                      title={
                        targetKind === 'clip'
                          ? 'Apply this color to every clip & track'
                          : 'Apply this color to all tracks & clips'
                      }
                    >
                      {targetKind === 'clip' ? 'Color → All Clips' : 'Color → All Tracks'}
                    </button>
                  )}
                  {targetKind === 'clip' && onApplyToTrackClips && (
                    <button
                      type="button"
                      data-testid="appearance-apply-track-clips-btn"
                      onClick={() => onApplyToTrackClips(color, solidMatte)}
                      className="col-span-2 py-1 px-1.5 rounded-[4px] bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.10] text-[7.5px] font-mono font-semibold text-[#c7d9d0] hover:text-white transition-colors cursor-pointer"
                    >
                      Apply Color &amp; Finish to All Clips on Track
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* RIGHT: Major Instrument Symbols Grid */}
        <div className="border-l border-white/[0.08] pl-3 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-[9px] font-mono uppercase tracking-wider text-[#9db0a6] mb-2">
              <span>Instrument Symbol</span>
              <span className="text-[8px] text-[#788a80]">{MAJOR_INSTRUMENT_SYMBOLS.length}</span>
            </div>

            <div className="grid grid-cols-4 gap-1">
              {MAJOR_INSTRUMENT_SYMBOLS.map((sym) => {
                const isSelected = symbolId === sym.id;
                return (
                  <button
                    key={sym.id}
                    type="button"
                    data-testid={`instrument-symbol-option-${sym.id}`}
                    onClick={() => onChangeSymbol(sym.id)}
                    className={`px-1 py-1.5 rounded-[5px] border flex flex-col items-center justify-center gap-0.5 transition-all duration-150 cursor-pointer liquid-glass-interactive ${
                      isSelected
                        ? 'text-white shadow-sm'
                        : 'bg-white/[0.025] border-white/[0.07] text-[#a5b5ad] hover:bg-white/[0.06] hover:border-white/[0.16] hover:text-white'
                    }`}
                    style={
                      isSelected
                        ? {
                            backgroundColor: tokens.badgeFill,
                            borderColor: tokens.outlineColor,
                            color: tokens.badgeIconColor,
                          }
                        : undefined
                    }
                    title={sym.label}
                  >
                    <InstrumentSymbolIcon symbolId={sym.id} className="w-3.5 h-3.5 shrink-0" />
                    <span className="text-[8px] font-medium leading-none truncate max-w-full">
                      {sym.shortLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-2 mt-2 border-t border-white/[0.06] flex items-center justify-between text-[8px] font-mono text-[#7c8e84]">
            <span>Updates track &amp; clips live</span>
            <button
              type="button"
              onClick={onClose}
              className="px-2 py-0.5 rounded-[4px] bg-white/[0.07] hover:bg-white/[0.14] text-[#dce7e1] font-semibold transition-colors cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
