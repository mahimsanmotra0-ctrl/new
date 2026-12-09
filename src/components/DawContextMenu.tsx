import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check } from 'lucide-react';

export interface DawContextMenuItem {
  id: string;
  label?: string;
  type?: 'separator';
  separator?: boolean;
  kind?: 'separator' | 'item';
  icon?: React.ReactNode;
  shortcut?: string;
  checked?: boolean;
  danger?: boolean;
  disabled?: boolean;
  accent?: boolean;
  onSelect?: () => void;
}

export interface DawContextMenuSeparator {
  kind?: 'separator';
  type?: 'separator';
  separator?: boolean;
  id: string;
}

export type DawContextMenuEntry = DawContextMenuItem | DawContextMenuSeparator;

interface DawContextMenuProps {
  isOpen?: boolean;
  x: number;
  y: number;
  title: string;
  subtitle?: string;
  entries?: DawContextMenuEntry[];
  items?: DawContextMenuEntry[];
  onClose: () => void;
  testId?: string;
}

export const DawContextMenu: React.FC<DawContextMenuProps> = ({
  isOpen = true,
  x,
  y,
  title,
  subtitle,
  entries,
  items,
  onClose,
  testId = 'daw-context-menu',
}) => {
  const resolvedEntries = entries ?? items ?? [];
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ left: number; top: number }>({ left: x, top: y });

  useLayoutEffect(() => {
    if (!isOpen) return;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
    const rect = menuRef.current?.getBoundingClientRect();
    const w = rect?.width ?? 216;
    const h = rect?.height ?? 260;
    const clampedLeft = Math.max(8, Math.min(vw - w - 8, x));
    const clampedTop = Math.max(8, Math.min(vh - h - 8, y));
    setCoords({ left: clampedLeft, top: clampedTop });
  }, [isOpen, x, y, resolvedEntries.length]);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    const handleBlur = () => onClose();

    window.addEventListener('mousedown', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('blur', handleBlur);
    };
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      ref={menuRef}
      data-testid={testId}
      role="menu"
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      className="fixed min-w-[208px] max-w-[264px] rounded-lg liquid-glass-popover p-1 z-[9999] text-[11px] font-medium text-[var(--daw-text)] select-none"
      style={{ left: `${coords.left}px`, top: `${coords.top}px` }}
    >
      <div className="px-2 py-1 text-[9.5px] font-mono uppercase tracking-wider text-[var(--daw-text-subtle)] border-b border-[var(--daw-border)] mb-1 flex items-center justify-between gap-2">
        <span className="truncate font-bold">{title}</span>
        {subtitle && (
          <span className="text-[8.5px] opacity-80 truncate normal-case">{subtitle}</span>
        )}
      </div>

      {resolvedEntries.map((entry) => {
        if (
          ('kind' in entry && entry.kind === 'separator') ||
          ('type' in entry && entry.type === 'separator') ||
          ('separator' in entry && entry.separator === true)
        ) {
          return <div key={entry.id} className="h-px bg-[var(--daw-border)] my-1" />;
        }
        const item = entry as DawContextMenuItem;
        return (
          <button
            key={item.id}
            type="button"
            role="menuitem"
            data-testid={`ctx-item-${item.id}`}
            disabled={item.disabled}
            onClick={() => {
              if (item.disabled) return;
              onClose();
              item.onSelect?.();
            }}
            className={`w-full text-left px-2 py-1 rounded flex items-center justify-between gap-2 transition-colors ${
              item.disabled
                ? 'opacity-35 cursor-not-allowed'
                : item.danger
                ? 'text-rose-300 hover:bg-rose-500/20 hover:text-rose-200 cursor-pointer'
                : item.accent
                ? 'text-[var(--daw-accent)] hover:bg-[var(--daw-control-hover-bg)] cursor-pointer font-semibold'
                : 'hover:bg-[var(--daw-control-hover-bg)] cursor-pointer'
            }`}
          >
            <span className="flex items-center gap-1.5 min-w-0">
              {item.icon && <span className="shrink-0 opacity-85">{item.icon}</span>}
              <span className="truncate">{item.label}</span>
            </span>
            <span className="flex items-center gap-1.5 shrink-0">
              {item.shortcut && (
                <span className="text-[9px] font-mono text-[var(--daw-text-subtle)]">
                  {item.shortcut}
                </span>
              )}
              {item.checked && <Check className="w-3 h-3 text-[var(--daw-accent)]" />}
            </span>
          </button>
        );
      })}
    </div>,
    document.body
  );
};
