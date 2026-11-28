import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { BookmarkPlus, Camera, History, RotateCcw, Trash2, Undo2, X } from 'lucide-react';
import { LabeledHistoryEntry, ProjectTimelineSnapshot } from '../utils/workspaceManager';

interface HistorySnapshotsDrawerProps {
  isOpen: boolean;
  historyEntries: LabeledHistoryEntry[];
  snapshots: ProjectTimelineSnapshot[];
  onClose: () => void;
  onRestoreHistoryIndex: (index: number) => void;
  onCreateSnapshot: (name: string) => void;
  onRestoreSnapshot: (snapshotId: string) => void;
  onDeleteSnapshot: (snapshotId: string) => void;
}

export const HistorySnapshotsDrawer: React.FC<HistorySnapshotsDrawerProps> = ({
  isOpen,
  historyEntries,
  snapshots,
  onClose,
  onRestoreHistoryIndex,
  onCreateSnapshot,
  onRestoreSnapshot,
  onDeleteSnapshot,
}) => {
  const [snapshotName, setSnapshotName] = useState<string>('');
  const [activeSection, setActiveSection] = useState<'snapshots' | 'history'>('snapshots');

  if (!isOpen || typeof document === 'undefined') return null;

  const handleSave = (e?: React.FormEvent) => {
    e?.preventDefault();
    onCreateSnapshot(snapshotName);
    setSnapshotName('');
  };

  return createPortal(
    <div
      data-testid="history-snapshots-backdrop"
      className="fixed inset-0 z-[165] bg-black/45 backdrop-blur-[2px] flex justify-end"
      onClick={onClose}
    >
      <aside
        data-testid="history-snapshots-drawer"
        role="dialog"
        aria-label="Undo History and Timeline Snapshots"
        className="w-80 max-w-full h-full border-l border-white/[0.12] liquid-glass-popover shadow-2xl flex flex-col text-xs text-[var(--daw-text)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-3 py-2.5 border-b border-white/[0.08] flex items-center justify-between bg-black/25">
          <div className="flex items-center gap-1.5 font-bold text-white">
            <History className="w-4 h-4 text-[var(--daw-accent)]" />
            <span>History &amp; Snapshots</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close History and Snapshots Drawer"
            className="p-1 rounded text-[var(--daw-text-muted)] hover:text-white hover:bg-white/[0.08] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Section Tabs */}
        <div className="p-2 border-b border-white/[0.08] grid grid-cols-2 gap-1 bg-black/15 font-mono text-[10px]">
          <button
            type="button"
            data-testid="drawer-tab-snapshots"
            onClick={() => setActiveSection('snapshots')}
            className={`py-1 rounded font-bold cursor-pointer transition-colors ${
              activeSection === 'snapshots'
                ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)]'
                : 'text-[var(--daw-text-muted)] hover:text-white hover:bg-white/[0.05]'
            }`}
          >
            Snapshots ({snapshots.length})
          </button>
          <button
            type="button"
            data-testid="drawer-tab-history"
            onClick={() => setActiveSection('history')}
            className={`py-1 rounded font-bold cursor-pointer transition-colors ${
              activeSection === 'history'
                ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)]'
                : 'text-[var(--daw-text-muted)] hover:text-white hover:bg-white/[0.05]'
            }`}
          >
            Undo Steps ({historyEntries.length})
          </button>
        </div>

        {activeSection === 'snapshots' ? (
          <div className="flex-1 flex flex-col min-h-0 p-2.5 gap-2.5 overflow-hidden">
            {/* Save New Named Snapshot */}
            <form onSubmit={handleSave} className="space-y-1.5 bg-black/25 p-2 rounded-md border border-white/[0.08]">
              <label
                htmlFor="timeline-snapshot-name-input"
                className="text-[9.5px] font-mono font-bold uppercase text-[var(--daw-text-muted)] block"
              >
                Save Timeline Snapshot
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  id="timeline-snapshot-name-input"
                  data-testid="snapshot-name-input"
                  type="text"
                  value={snapshotName}
                  onChange={(e) => setSnapshotName(e.target.value)}
                  placeholder="e.g. Before Mix Tweaks, Idea A..."
                  className="flex-1 min-w-0 bg-black/45 border border-white/[0.12] rounded px-2 py-1 text-[11px] font-mono text-white placeholder:text-[var(--daw-text-subtle)] focus:outline-none focus:border-[var(--daw-accent)]"
                />
                <button
                  type="submit"
                  data-testid="snapshot-save-btn"
                  className="px-2.5 py-1 rounded bg-[var(--daw-accent)] hover:brightness-110 text-[var(--daw-accent-ink)] font-bold text-[10px] flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <Camera className="w-3 h-3" />
                  <span>Save</span>
                </button>
              </div>
              <div className="flex items-center gap-1 flex-wrap pt-0.5">
                {['Before Mix Tweaks', 'Idea A', 'Idea B'].map((presetLabel) => (
                  <button
                    key={presetLabel}
                    type="button"
                    onClick={() => onCreateSnapshot(presetLabel)}
                    className="px-1.5 py-0.5 rounded bg-white/[0.05] hover:bg-white/[0.12] border border-white/[0.08] text-[9px] font-mono text-[var(--daw-text-muted)] hover:text-white cursor-pointer"
                  >
                    + {presetLabel}
                  </button>
                ))}
              </div>
            </form>

            {/* Saved Snapshots List */}
            <div className="flex-1 overflow-y-auto space-y-1.5 pr-0.5">
              {snapshots.length === 0 ? (
                <div className="py-8 px-3 text-center text-[10px] font-mono text-[var(--daw-text-muted)] border border-dashed border-white/[0.1] rounded-md space-y-1">
                  <BookmarkPlus className="w-5 h-5 mx-auto text-[var(--daw-accent)] opacity-70" />
                  <div>No snapshots saved yet.</div>
                  <div className="text-[9px] opacity-75">
                    Save &ldquo;Idea A vs. B&rdquo; or &ldquo;Before Mix Tweaks&rdquo; to A/B versions safely.
                  </div>
                </div>
              ) : (
                [...snapshots].reverse().map((snap) => (
                  <div
                    key={snap.id}
                    data-testid={`snapshot-row-${snap.id}`}
                    className="p-2 rounded-md bg-black/25 hover:bg-black/35 border border-white/[0.08] flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold text-white truncate">{snap.name}</div>
                      <div className="text-[9px] font-mono text-[var(--daw-text-subtle)] tabular-nums">
                        {snap.trackCount} tracks · {snap.bpm} BPM ·{' '}
                        {new Date(snap.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        data-testid={`snapshot-restore-${snap.id}`}
                        onClick={() => onRestoreSnapshot(snap.id)}
                        className="px-2 py-1 rounded bg-[var(--daw-accent-soft)] hover:bg-[var(--daw-accent)] hover:text-[var(--daw-accent-ink)] border border-[var(--daw-accent-ring)] text-[var(--daw-accent)] font-mono font-bold text-[9.5px] flex items-center gap-1 cursor-pointer"
                        title={`Restore "${snap.name}"`}
                      >
                        <RotateCcw className="w-2.5 h-2.5" />
                        <span>Restore</span>
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete snapshot ${snap.name}`}
                        onClick={() => onDeleteSnapshot(snap.id)}
                        className="p-1 rounded text-[var(--daw-text-subtle)] hover:text-rose-400 hover:bg-rose-950/35 cursor-pointer"
                        title={`Delete "${snap.name}"`}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-2.5 space-y-1">
            {historyEntries.length === 0 ? (
              <div className="py-8 px-3 text-center text-[10px] font-mono text-[var(--daw-text-muted)] border border-dashed border-white/[0.1] rounded-md">
                Recent edits appear here as you arrange, edit notes, or tweak controls.
              </div>
            ) : (
              [...historyEntries].reverse().map((entry, revIdx) => {
                const realIdx = historyEntries.length - 1 - revIdx;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    data-testid={`history-step-${realIdx}`}
                    onClick={() => onRestoreHistoryIndex(realIdx)}
                    className="w-full p-2 rounded-md bg-black/25 hover:bg-[var(--daw-accent-soft)] border border-white/[0.07] hover:border-[var(--daw-accent-ring)] flex items-center justify-between gap-2 text-left transition-colors cursor-pointer group"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Undo2 className="w-3 h-3 text-[var(--daw-accent)] shrink-0" />
                      <div className="min-w-0">
                        <div className="text-[10.5px] font-medium text-white truncate">
                          {entry.label}
                        </div>
                        <div className="text-[8.5px] font-mono text-[var(--daw-text-subtle)] tabular-nums">
                          {new Date(entry.timestamp).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                          })}
                        </div>
                      </div>
                    </div>
                    <span className="text-[9px] font-mono text-[var(--daw-accent)] opacity-0 group-hover:opacity-100 shrink-0">
                      Revert
                    </span>
                  </button>
                );
              })
            )}
          </div>
        )}
      </aside>
    </div>,
    document.body
  );
};
