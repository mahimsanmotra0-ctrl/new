import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Contrast, Palette, X } from 'lucide-react';
import { DAW_THEMES, DawThemeId } from '../utils/dawTheme';

interface DawThemePopoverProps {
  isOpen: boolean;
  anchorRect: DOMRect | null;
  activeThemeId: DawThemeId;
  highContrast?: boolean;
  highContrastLevel?: number;
  onToggleHighContrast?: () => void;
  onChangeHighContrastLevel?: (level: number) => void;
  onSelectTheme: (themeId: DawThemeId) => void;
  onClose: () => void;
}

export const DawThemePopover: React.FC<DawThemePopoverProps> = ({
  isOpen,
  anchorRect,
  activeThemeId,
  highContrast = false,
  highContrastLevel = 0.75,
  onToggleHighContrast,
  onChangeHighContrastLevel,
  onSelectTheme,
  onClose,
}) => {
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 76, left: 900 });

  useLayoutEffect(() => {
    if (!isOpen || !anchorRect) return;
    const width = 288;
    const height = 446;
    const margin = 12;

    const left = Math.max(
      margin,
      Math.min(window.innerWidth - width - margin, anchorRect.right - width)
    );
    const top = Math.max(
      margin,
      Math.min(window.innerHeight - height - margin, anchorRect.bottom + 8)
    );
    setPos({ top, left });
  }, [isOpen, anchorRect]);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (popoverRef.current?.contains(target)) return;
      const el = e.target as HTMLElement | null;
      if (el?.closest?.('[data-daw-theme-trigger="true"]')) return;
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

  if (!isOpen || !anchorRect) return null;

  return createPortal(
    <div
      ref={popoverRef}
      data-testid="daw-theme-popover"
      className="fixed z-[130] w-[288px] max-w-[calc(100vw-24px)] rounded-[12px] liquid-glass-popover liquid-pop-in text-[var(--daw-text)] select-none overflow-hidden"
      style={{ top: `${pos.top}px`, left: `${pos.left}px` }}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="px-3 py-2 border-b border-white/[0.08] flex items-center justify-between bg-white/[0.03]">
        <div className="flex items-center gap-2">
          <Palette className="w-3.5 h-3.5 text-[var(--daw-accent)]" />
          <div>
            <div className="text-[11px] font-bold text-[var(--daw-text)]">Studio Color Themes</div>
            <div className="text-[8.5px] font-mono text-[var(--daw-text-subtle)] uppercase tracking-wider">
              Whole-DAW Appearance
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="w-6 h-6 rounded-[5px] flex items-center justify-center text-[var(--daw-text-muted)] hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
          aria-label="Close Theme Picker"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="p-2 space-y-1 max-h-[380px] overflow-y-auto">
        {DAW_THEMES.map((theme) => {
          const isSelected = activeThemeId === theme.id;
          return (
            <button
              key={theme.id}
              type="button"
              data-testid={`daw-theme-option-${theme.id}`}
              onClick={() => onSelectTheme(theme.id)}
              className={`w-full px-2.5 py-1.5 rounded-[7px] border flex items-center justify-between gap-2 text-left liquid-glass-interactive cursor-pointer ${
                isSelected
                  ? 'border-[var(--daw-accent)] bg-white/[0.08]'
                  : 'border-white/[0.07] bg-white/[0.02] hover:bg-white/[0.055] hover:border-white/[0.15]'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className="w-6 h-6 rounded-[5px] border border-white/[0.16] shrink-0 grid grid-cols-2 grid-rows-2 overflow-hidden shadow-inner"
                  aria-hidden="true"
                >
                  <span style={{ backgroundColor: theme.bg }} />
                  <span style={{ backgroundColor: theme.surfaceElevated }} />
                  <span style={{ backgroundColor: theme.accent }} />
                  <span style={{ backgroundColor: theme.accent2 }} />
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-[var(--daw-text)] truncate">
                    {theme.name}
                  </div>
                  <div className="text-[9px] text-[var(--daw-text-subtle)] truncate">
                    {theme.subtitle}
                  </div>
                </div>
              </div>

              <div className="shrink-0 flex items-center">
                {isSelected ? (
                  <span
                    className="w-4 h-4 rounded-full flex items-center justify-center"
                    style={{
                      backgroundColor: theme.accent,
                      color: theme.accentInk,
                    }}
                  >
                    <Check className="w-2.5 h-2.5 stroke-[2.75]" />
                  </span>
                ) : (
                  <span
                    className="w-2.5 h-2.5 rounded-full border border-white/20"
                    style={{ backgroundColor: theme.accent }}
                  />
                )}
              </div>
            </button>
          );
        })}
      </div>

      {onToggleHighContrast && (
        <div className="px-2.5 py-2 border-t border-white/[0.08] bg-white/[0.02] space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Contrast className="w-3.5 h-3.5 text-[var(--daw-accent)]" />
              <span className="text-[10.5px] font-semibold text-[var(--daw-text)]">
                Contrast
              </span>
            </div>
            <button
              type="button"
              data-testid="popover-high-contrast-toggle"
              onClick={onToggleHighContrast}
              aria-pressed={highContrast}
              className={`px-2 py-0.5 rounded-[5px] text-[10px] font-mono font-bold border transition-colors cursor-pointer ${
                highContrast
                  ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] border-[var(--daw-accent)]'
                  : 'bg-white/[0.05] text-[var(--daw-text-muted)] border-white/[0.09] hover:text-white'
              }`}
            >
              {highContrast ? 'ON' : 'OFF'}
            </button>
          </div>
          {highContrast && onChangeHighContrastLevel && (
            <div className="flex items-center gap-2 pt-0.5">
              <span className="text-[9px] font-mono text-[var(--daw-text-subtle)] shrink-0">
                Depth
              </span>
              <input
                type="range"
                data-testid="popover-high-contrast-slider"
                min={10}
                max={100}
                step={1}
                value={Math.round(highContrastLevel * 100)}
                onChange={(e) => onChangeHighContrastLevel(Number(e.target.value) / 100)}
                className="apple-glass-range flex-1"
                aria-label="Contrast Intensity"
              />
              <span className="text-[9.5px] font-mono font-bold text-[var(--daw-accent)] w-8 text-right tabular-nums">
                {Math.round(highContrastLevel * 100)}%
              </span>
            </div>
          )}
        </div>
      )}
    </div>,
    document.body
  );
};
