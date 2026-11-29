import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Command, CornerDownLeft, Search, X } from 'lucide-react';
import { CommandPaletteAction, filterCommandPaletteItems } from '../utils/workspaceManager';

interface CommandPaletteModalProps {
  isOpen: boolean;
  actions: CommandPaletteAction[];
  onClose: () => void;
}

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  isOpen,
  actions,
  onClose,
}) => {
  const [query, setQuery] = useState<string>('');
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const filtered = useMemo(() => filterCommandPaletteItems(actions, query), [actions, query]);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setActiveIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [isOpen]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!isOpen || typeof document === 'undefined') return null;

  const executeItem = (item?: CommandPaletteAction) => {
    if (!item || item.disabled) return;
    onClose();
    item.onExecute();
  };

  return createPortal(
    <div
      data-testid="command-palette-backdrop"
      className="fixed inset-0 z-[170] bg-black/55 backdrop-blur-sm flex items-start justify-center pt-[12vh] px-4"
      onClick={onClose}
    >
      <div
        data-testid="command-palette-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Quick Command Palette"
        className="w-full max-w-lg rounded-lg border border-white/[0.14] shadow-2xl overflow-hidden flex flex-col liquid-glass-popover"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input Header */}
        <div className="flex items-center gap-2 px-3 py-2.5 border-b border-white/[0.08] bg-black/25">
          <Search className="w-4 h-4 text-[var(--daw-accent)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            data-testid="command-palette-input"
            aria-label="Search commands, tracks, presets, and shortcuts"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((prev) =>
                  filtered.length === 0 ? 0 : (prev + 1) % filtered.length
                );
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((prev) =>
                  filtered.length === 0 ? 0 : (prev - 1 + filtered.length) % filtered.length
                );
              } else if (e.key === 'Enter') {
                e.preventDefault();
                executeItem(filtered[activeIndex]);
              }
            }}
            placeholder="Type a command, workspace preset, track, effect, or marker..."
            className="flex-1 bg-transparent text-xs font-mono text-[var(--daw-text)] placeholder:text-[var(--daw-text-subtle)] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Command Palette"
            className="p-1 rounded text-[var(--daw-text-muted)] hover:text-white hover:bg-white/[0.08] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Results List */}
        <div className="max-h-[340px] overflow-y-auto py-1.5 px-1.5 space-y-0.5">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-[11px] font-mono text-[var(--daw-text-muted)]">
              No matching commands for &ldquo;{query}&rdquo;
            </div>
          ) : (
            filtered.map((item, idx) => {
              const isSelected = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`command-item-${item.id}`}
                  disabled={item.disabled}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => executeItem(item)}
                  className={`w-full px-2.5 py-2 rounded-md flex items-center justify-between gap-2 text-left transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    isSelected
                      ? 'bg-[var(--daw-accent-soft)] text-white border border-[var(--daw-accent-ring)]'
                      : 'text-[var(--daw-text)] hover:bg-white/[0.06] border border-transparent'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="px-1.5 py-0.5 rounded bg-black/35 border border-white/[0.08] text-[8.5px] font-mono uppercase tracking-wider text-[var(--daw-accent)] shrink-0">
                      {item.category}
                    </span>
                    <span className="text-[11px] font-medium truncate">{item.label}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {item.shortcut && (
                      <span className="px-1.5 py-0.5 rounded bg-black/40 border border-white/[0.1] text-[9px] font-mono text-[var(--daw-text-muted)]">
                        {item.shortcut}
                      </span>
                    )}
                    {isSelected && <CornerDownLeft className="w-3 h-3 text-[var(--daw-accent)]" />}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Footer Hint */}
        <div className="px-3 py-1.5 border-t border-white/[0.08] bg-black/30 flex items-center justify-between text-[9px] font-mono text-[var(--daw-text-subtle)]">
          <span className="flex items-center gap-1.5">
            <Command className="w-3 h-3 text-[var(--daw-accent)]" />
            <span>Quick Command Palette</span>
            <span className="px-1 py-0.2 rounded bg-white/[0.06] text-[var(--daw-text-muted)] tabular-nums">
              {filtered.length}/{actions.length}
            </span>
          </span>
          <span>↑↓ Navigate · Enter Run · Esc Close</span>
        </div>
      </div>
    </div>,
    document.body
  );
};
