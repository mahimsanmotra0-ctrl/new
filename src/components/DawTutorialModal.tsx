import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  LayoutGrid,
  Music,
  Plus,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import {
  DAW_TUTORIAL_CHAPTERS,
  DAW_TUTORIAL_SLIDES,
  STUDIO_INSPIRATION_QUOTES,
} from '../data/dawTutorialSlides';
import { DawTutorialVisuals } from './DawTutorialVisuals';

interface DawWelcomeOverlayProps {
  isOpen: boolean;
  quoteIndex: number;
  onShuffleQuote: () => void;
  onStartCreating: () => void;
  onOpenTutorial: () => void;
  onAddMidiTrack?: () => void;
  onTriggerLoadAudio?: () => void;
}

export const DawWelcomeOverlay: React.FC<DawWelcomeOverlayProps> = ({
  isOpen,
  quoteIndex,
  onShuffleQuote,
  onStartCreating,
  onOpenTutorial,
  onAddMidiTrack,
  onTriggerLoadAudio,
}) => {
  if (!isOpen) return null;

  const activeQuote =
    STUDIO_INSPIRATION_QUOTES[
      ((quoteIndex % STUDIO_INSPIRATION_QUOTES.length) + STUDIO_INSPIRATION_QUOTES.length) %
        STUDIO_INSPIRATION_QUOTES.length
    ];

  return (
    <div
      data-testid="daw-welcome-overlay"
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/65 backdrop-blur-md p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="daw-welcome-title"
    >
      <div className="w-full max-w-xl rounded-xl border border-[var(--daw-border-strong)] bg-[var(--daw-surface-elevated)] text-[var(--daw-text)] shadow-2xl p-6 sm:p-8 space-y-6">
        <div className="flex items-center justify-between gap-4 border-b border-[var(--daw-border)] pb-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-[var(--daw-accent-soft)] border border-[var(--daw-accent-ring)] flex items-center justify-center text-[var(--daw-accent)] shrink-0">
              <Music className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs text-[var(--daw-text-subtle)] font-medium">
                AbleMini Pi Audio OS · New Blank Session
              </p>
              <h1
                id="daw-welcome-title"
                className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--daw-text)]"
                style={{ textWrap: 'balance' }}
              >
                Ready to make something new
              </h1>
            </div>
          </div>

          <button
            type="button"
            onClick={onStartCreating}
            className="p-1.5 rounded-md text-[var(--daw-text-subtle)] hover:text-[var(--daw-text)] hover:bg-[var(--daw-control-hover-bg)] transition-colors cursor-pointer shrink-0"
            title="Close welcome and enter studio"
            aria-label="Close welcome dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Uplifting Quote Block (clean surface contrast + hairline border, zero left-stripe clutter) */}
        <div className="rounded-lg border border-[var(--daw-border)] bg-[var(--daw-surface)] p-5 space-y-2.5">
          <p className="text-base sm:text-lg font-medium leading-relaxed text-[var(--daw-text)]">
            “{activeQuote.text}”
          </p>
          <div className="flex items-center justify-between gap-3 pt-1">
            <span className="text-xs text-[var(--daw-text-muted)]">{activeQuote.note}</span>
            <button
              type="button"
              data-testid="welcome-shuffle-quote-btn"
              onClick={onShuffleQuote}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] hover:bg-[var(--daw-control-hover-bg)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title="Show another uplifting studio thought"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Another thought</span>
            </button>
          </div>
        </div>

        {/* Primary & Secondary Call to Action */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <button
            type="button"
            data-testid="welcome-start-creating-btn"
            onClick={onStartCreating}
            className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] font-semibold text-sm hover:brightness-110 transition-all cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Start Creating</span>
          </button>

          <button
            type="button"
            data-testid="welcome-open-tutorial-btn"
            onClick={onOpenTutorial}
            className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg border border-[var(--daw-border-strong)] bg-[var(--daw-control-bg)] hover:bg-[var(--daw-control-hover-bg)] text-[var(--daw-text)] font-medium text-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <BookOpen className="w-4 h-4 text-[var(--daw-accent)]" />
            <span>Studio Flashcard Guide ({DAW_TUTORIAL_SLIDES.length} Cards)</span>
          </button>
        </div>

        {/* Optional Fast Jump Shortcuts */}
        {(onAddMidiTrack || onTriggerLoadAudio) && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[var(--daw-border)] text-xs text-[var(--daw-text-subtle)]">
            <span>Quick launch directly with:</span>
            <div className="flex items-center gap-2">
              {onAddMidiTrack && (
                <button
                  type="button"
                  data-testid="welcome-quick-midi-btn"
                  onClick={() => {
                    onAddMidiTrack();
                    onStartCreating();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[var(--daw-border)] bg-[var(--daw-control-bg)] hover:text-[var(--daw-text)] hover:border-[var(--daw-accent)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5 text-[var(--daw-accent)]" />
                  <span>First MIDI Track</span>
                </button>
              )}
              {onTriggerLoadAudio && (
                <button
                  type="button"
                  data-testid="welcome-quick-audio-btn"
                  onClick={() => {
                    onStartCreating();
                    onTriggerLoadAudio();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[var(--daw-border)] bg-[var(--daw-control-bg)] hover:text-[var(--daw-text)] hover:border-[var(--daw-accent)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Upload className="w-3.5 h-3.5 text-[var(--daw-accent)]" />
                  <span>Import Audio</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

interface DawTutorialFlashcardsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onStartCreating?: () => void;
}

export const DawTutorialFlashcardsModal: React.FC<DawTutorialFlashcardsModalProps> = ({
  isOpen,
  onClose,
  onStartCreating,
}) => {
  const [slideIndex, setSlideIndex] = useState<number>(0);
  const [showAllIndex, setShowAllIndex] = useState<boolean>(false);

  const totalSlides = DAW_TUTORIAL_SLIDES.length;
  const currentSlide = DAW_TUTORIAL_SLIDES[Math.max(0, Math.min(totalSlides - 1, slideIndex))];

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setSlideIndex((idx) => Math.min(totalSlides - 1, idx + 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setSlideIndex((idx) => Math.max(0, idx - 1));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, totalSlides, onClose]);

  const progressPct = useMemo(
    () => Math.round(((slideIndex + 1) / totalSlides) * 100),
    [slideIndex, totalSlides]
  );

  if (!isOpen) return null;

  return (
    <div
      data-testid="daw-tutorial-modal"
      className="fixed inset-0 z-[130] flex items-center justify-center bg-black/72 backdrop-blur-md p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="daw-tutorial-slide-title"
    >
      <div className="w-full max-w-5xl max-h-[92vh] flex flex-col rounded-xl border border-[var(--daw-border-strong)] bg-[var(--daw-surface-elevated)] text-[var(--daw-text)] shadow-2xl overflow-hidden">
        {/* Top Modal Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-[var(--daw-border)] bg-[var(--daw-surface)] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <BookOpen className="w-4 h-4 text-[var(--daw-accent)] shrink-0" />
            <div className="flex items-center gap-2 text-xs text-[var(--daw-text-muted)] truncate">
              <span className="font-semibold text-[var(--daw-text)]">AbleMini Studio Flashcards</span>
              <span aria-hidden="true">·</span>
              <span>
                Chapter {currentSlide.chapterNumber}: {currentSlide.chapterTitle}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-[var(--daw-accent)] font-semibold">
                {String(slideIndex + 1).padStart(2, '0')} / {totalSlides}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="tutorial-toggle-index-btn"
              onClick={() => setShowAllIndex((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                showAllIndex
                  ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] border-[var(--daw-accent)]'
                  : 'bg-[var(--daw-control-bg)] border-[var(--daw-border)] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>{showAllIndex ? 'Back to Card' : `All ${totalSlides} Cards`}</span>
            </button>

            <button
              type="button"
              data-testid="tutorial-close-btn"
              onClick={onClose}
              className="p-1.5 rounded-md text-[var(--daw-text-subtle)] hover:text-[var(--daw-text)] hover:bg-[var(--daw-control-hover-bg)] transition-colors cursor-pointer"
              title="Close Guide (Esc)"
              aria-label="Close Tutorial"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Thin Linear Progress Strip */}
        <div className="h-1 w-full bg-[var(--daw-border)] shrink-0">
          <div
            className="h-full bg-[var(--daw-accent)] transition-all duration-200"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Chapter Quick Jump Bar */}
        <div className="flex items-center gap-1.5 px-5 py-2.5 border-b border-[var(--daw-border)] bg-[var(--daw-surface)] overflow-x-auto shrink-0">
          {DAW_TUTORIAL_CHAPTERS.map((chap) => {
            const firstIdx = DAW_TUTORIAL_SLIDES.findIndex((s) => s.chapterNumber === chap.number);
            const isActive = currentSlide.chapterNumber === chap.number && !showAllIndex;
            return (
              <button
                key={chap.number}
                type="button"
                onClick={() => {
                  if (firstIdx >= 0) setSlideIndex(firstIdx);
                  setShowAllIndex(false);
                }}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  isActive
                    ? 'bg-[var(--daw-accent-soft)] text-[var(--daw-accent)] border border-[var(--daw-accent-ring)]'
                    : 'text-[var(--daw-text-subtle)] hover:text-[var(--daw-text)] hover:bg-[var(--daw-control-hover-bg)] border border-transparent'
                }`}
              >
                {chap.number}. {chap.title}
              </button>
            );
          })}
        </div>

        {/* Main Card Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-7">
          {showAllIndex ? (
            <div className="space-y-5">
              <div className="flex items-center justify-between gap-4">
                <h2 className="text-lg font-bold text-[var(--daw-text)]">
                  Complete Studio Feature Directory ({totalSlides} Flashcards)
                </h2>
                <span className="text-xs text-[var(--daw-text-subtle)]">
                  Click any card to inspect its screenshot and guide
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {DAW_TUTORIAL_SLIDES.map((s, idx) => {
                  const selected = idx === slideIndex;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      data-testid={`tutorial-index-card-${idx + 1}`}
                      onClick={() => {
                        setSlideIndex(idx);
                        setShowAllIndex(false);
                      }}
                      className={`text-left p-3.5 rounded-lg border transition-colors cursor-pointer flex flex-col gap-1.5 ${
                        selected
                          ? 'bg-[var(--daw-accent-soft)] border-[var(--daw-accent)]'
                          : 'bg-[var(--daw-surface)] border-[var(--daw-border)] hover:border-[var(--daw-accent-ring)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs text-[var(--daw-text-subtle)]">
                        <span>
                          Ch. {s.chapterNumber} · {s.chapterTitle}
                        </span>
                        <span className="font-mono tabular-nums font-semibold text-[var(--daw-accent)]">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                      </div>
                      <div className="text-sm font-semibold text-[var(--daw-text)] leading-snug">
                        {s.title}
                      </div>
                      <p className="text-xs text-[var(--daw-text-muted)] line-clamp-2 leading-relaxed">
                        {s.whatItDoes}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              {/* Left 7 Cols: Schematic Screenshot + Pointing Arrows */}
              <div className="lg:col-span-7 flex flex-col justify-center">
                <DawTutorialVisuals
                  visualKind={currentSlide.visualKind}
                  callouts={currentSlide.callouts}
                />
              </div>

              {/* Right 5 Cols: Gentle, Scannable Feature Guide */}
              <div className="lg:col-span-5 flex flex-col justify-between gap-5">
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 text-xs text-[var(--daw-text-subtle)]">
                      <span>Card {slideIndex + 1} of {totalSlides}</span>
                      <span aria-hidden="true">·</span>
                      <span>{currentSlide.chapterTitle}</span>
                    </div>
                    <h2
                      id="daw-tutorial-slide-title"
                      className="text-xl font-bold tracking-tight text-[var(--daw-text)] leading-tight"
                      style={{ textWrap: 'balance' }}
                    >
                      {currentSlide.title}
                    </h2>
                  </div>

                  <div className="space-y-3 text-sm leading-relaxed">
                    <div>
                      <h3 className="text-xs font-semibold text-[var(--daw-accent)] mb-1">
                        What it does
                      </h3>
                      <p className="text-[var(--daw-text)] text-[13.5px] leading-relaxed">
                        {currentSlide.whatItDoes}
                      </p>
                    </div>

                    <div className="pt-3 border-t border-[var(--daw-border)]">
                      <h3 className="text-xs font-semibold text-[var(--daw-text-muted)] mb-1">
                        How to use it
                      </h3>
                      <p className="text-[var(--daw-text-muted)] text-[13px] leading-relaxed">
                        {currentSlide.howToUse}
                      </p>
                    </div>

                    <div className="rounded-lg border border-[var(--daw-border)] bg-[var(--daw-surface)] p-3.5 space-y-1">
                      <h3 className="text-xs font-semibold text-amber-300">Studio Tip</h3>
                      <p className="text-xs text-[var(--daw-text-muted)] leading-relaxed">
                        {currentSlide.proTip}
                      </p>
                      {currentSlide.shortcut && (
                        <p className="pt-1.5 text-xs font-mono text-[var(--daw-accent)]">
                          Shortcut: {currentSlide.shortcut}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Navigation Bar */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-t border-[var(--daw-border)] bg-[var(--daw-surface)] shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="tutorial-prev-btn"
              disabled={slideIndex === 0}
              onClick={() => {
                setShowAllIndex(false);
                setSlideIndex((idx) => Math.max(0, idx - 1));
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[var(--daw-border)] bg-[var(--daw-control-bg)] hover:bg-[var(--daw-control-hover-bg)] text-xs font-medium text-[var(--daw-text)] disabled:opacity-35 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Previous</span>
            </button>

            <button
              type="button"
              data-testid="tutorial-next-btn"
              disabled={slideIndex === totalSlides - 1}
              onClick={() => {
                setShowAllIndex(false);
                setSlideIndex((idx) => Math.min(totalSlides - 1, idx + 1));
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[var(--daw-border-strong)] bg-[var(--daw-control-bg)] hover:bg-[var(--daw-control-hover-bg)] text-xs font-semibold text-[var(--daw-accent)] disabled:opacity-35 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Next Card</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="hidden md:flex items-center gap-1 text-xs font-mono text-[var(--daw-text-subtle)] tabular-nums">
            <span>Use ← / → Arrow Keys to flip cards</span>
          </div>

          <button
            type="button"
            data-testid="tutorial-start-creating-btn"
            onClick={() => {
              onClose();
              onStartCreating?.();
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] text-xs font-semibold hover:brightness-110 transition-all cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Start Creating</span>
          </button>
        </div>
      </div>
    </div>
  );
};
