import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bold,
  Check,
  Contrast,
  Grid3x3,
  Italic,
  Monitor,
  Moon,
  Palette,
  RotateCcw,
  Sparkles,
  Sun,
  SunMedium,
  Type,
  X,
} from 'lucide-react';
import {
  DAW_DENSITY_PRESETS,
  DAW_FONT_FAMILIES,
  DAW_THEMES,
  DEFAULT_DISPLAY_SETTINGS,
  DEFAULT_GLASS_BLEND,
  DEFAULT_GLOBAL_GLOW,
  DEFAULT_GLOBAL_GLOW_LEVEL,
  DEFAULT_HIGH_CONTRAST,
  DEFAULT_HIGH_CONTRAST_LEVEL,
  DawColorMode,
  DawDisplaySettings,
  DawFontFamilyId,
  DawScreenDensity,
  DawThemeId,
  clampFontSizePx,
  clampGlobalGlowLevel,
  clampGridVisibility,
  clampUiScale,
  getDensityPresetScale,
} from '../utils/dawTheme';

interface DawThemePopoverProps {
  isOpen: boolean;
  anchorRect: DOMRect | null;
  activeThemeId: DawThemeId;
  colorMode?: DawColorMode;
  onChangeColorMode?: (mode: DawColorMode) => void;
  glassBlend?: number;
  onChangeGlassBlend?: (blend: number) => void;
  allTracksSolidMatte?: boolean;
  onSetAllTracksSolidMatte?: (solidMatte: boolean) => void;
  highContrast?: boolean;
  highContrastLevel?: number;
  onToggleHighContrast?: () => void;
  onChangeHighContrastLevel?: (level: number) => void;
  globalGlowEnabled?: boolean;
  globalGlowLevel?: number;
  onToggleGlobalGlow?: () => void;
  onChangeGlobalGlowLevel?: (level: number) => void;
  display?: DawDisplaySettings;
  onChangeDisplay?: (next: DawDisplaySettings) => void;
  onSelectTheme: (themeId: DawThemeId) => void;
  onClose: () => void;
}

export const DawThemePopover: React.FC<DawThemePopoverProps> = ({
  isOpen,
  anchorRect,
  activeThemeId,
  colorMode = 'dark',
  onChangeColorMode,
  glassBlend = DEFAULT_GLASS_BLEND,
  onChangeGlassBlend,
  allTracksSolidMatte = false,
  onSetAllTracksSolidMatte,
  highContrast = DEFAULT_HIGH_CONTRAST,
  highContrastLevel = DEFAULT_HIGH_CONTRAST_LEVEL,
  onToggleHighContrast,
  onChangeHighContrastLevel,
  globalGlowEnabled = DEFAULT_GLOBAL_GLOW,
  globalGlowLevel = DEFAULT_GLOBAL_GLOW_LEVEL,
  onToggleGlobalGlow,
  onChangeGlobalGlowLevel,
  display = DEFAULT_DISPLAY_SETTINGS,
  onChangeDisplay,
  onSelectTheme,
  onClose,
}) => {
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 76, left: 900 });

  useLayoutEffect(() => {
    if (!isOpen || !anchorRect) return;
    const width = 348;
    const height = Math.min(640, window.innerHeight - 84);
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

  const isAppleTranslucent = glassBlend < 0.5;
  const glassSliderVal = Math.round(glassBlend * 100);
  const activeScalePct = Math.round(
    getDensityPresetScale(display.densityPreset, display.uiScale) * 100
  );

  const handleSelectDensity = (preset: DawScreenDensity) => {
    if (!onChangeDisplay) return;
    const scale = getDensityPresetScale(preset, display.uiScale);
    onChangeDisplay({
      ...display,
      densityPreset: preset,
      uiScale: scale,
    });
  };

  return createPortal(
    <div
      ref={popoverRef}
      data-testid="daw-theme-popover"
      className="fixed z-[130] w-[348px] max-w-[calc(100vw-24px)] max-h-[min(660px,calc(100vh-84px))] flex flex-col rounded-[12px] liquid-glass-popover liquid-pop-in text-[var(--daw-text)] select-none overflow-hidden"
      style={{ top: `${pos.top}px`, left: `${pos.left}px` }}
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
    >
      {/* Header */}
      <div className="px-3 py-2 border-b border-[var(--glass-border)] flex items-center justify-between bg-[var(--daw-control-bg)] shrink-0">
        <div className="flex items-center gap-2">
          <Palette className="w-3.5 h-3.5 text-[var(--daw-accent)]" />
          <div>
            <div className="text-[11px] font-bold text-[var(--daw-text)]">Studio Appearance</div>
            <div className="text-[8.5px] font-mono text-[var(--daw-text-subtle)] uppercase tracking-wider">
              Themes · Glass · View · Font
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {onChangeDisplay && (
            <button
              type="button"
              data-testid="display-reset-btn"
              onClick={() => onChangeDisplay({ ...DEFAULT_DISPLAY_SETTINGS })}
              className="px-1.5 py-0.5 rounded-[5px] text-[9.5px] font-mono text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] hover:bg-[var(--daw-control-hover-bg)] liquid-glass-interactive cursor-pointer flex items-center gap-1"
              title="Reset Screen Density & Typography"
            >
              <RotateCcw className="w-2.5 h-2.5" />
              <span>Reset</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="w-6 h-6 rounded-[5px] flex items-center justify-center text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] hover:bg-[var(--daw-control-hover-bg)] transition-colors cursor-pointer"
            aria-label="Close Appearance Settings"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[var(--glass-border)]">
        {/* 1. Dark / Light Mode Selector */}
        {onChangeColorMode && (
          <div className="px-2.5 py-2">
            <div className="grid grid-cols-2 gap-1 p-0.5 rounded-[7px] bg-[var(--daw-well-bg)] border border-[var(--daw-control-border)]">
              <button
                type="button"
                data-testid="color-mode-dark"
                aria-pressed={colorMode === 'dark'}
                onClick={() => onChangeColorMode('dark')}
                className={`py-1 px-2 rounded-[5px] text-[10px] font-semibold flex items-center justify-center gap-1.5 liquid-glass-interactive cursor-pointer ${
                  colorMode === 'dark'
                    ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] font-bold'
                    : 'text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
                }`}
              >
                <Moon className="w-3 h-3" />
                <span>Dark</span>
              </button>
              <button
                type="button"
                data-testid="color-mode-light"
                aria-pressed={colorMode === 'light'}
                onClick={() => onChangeColorMode('light')}
                className={`py-1 px-2 rounded-[5px] text-[10px] font-semibold flex items-center justify-center gap-1.5 liquid-glass-interactive cursor-pointer ${
                  colorMode === 'light'
                    ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] font-bold'
                    : 'text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
                }`}
              >
                <Sun className="w-3 h-3" />
                <span>Light</span>
              </button>
            </div>
          </div>
        )}

        {/* 2. Studio Color Themes (Compact 2-Column Palette Grid) */}
        <div className="p-2.5 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold text-[var(--daw-text)]">Studio Theme</span>
            <span className="text-[9px] font-mono text-[var(--daw-text-subtle)]">
              {DAW_THEMES.find((t) => t.id === activeThemeId)?.name}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {DAW_THEMES.map((theme) => {
              const isSelected = activeThemeId === theme.id;
              const swatchPalette = colorMode === 'light' ? theme.light : theme;
              return (
                <button
                  key={theme.id}
                  type="button"
                  data-testid={`daw-theme-option-${theme.id}`}
                  onClick={() => onSelectTheme(theme.id)}
                  className={`px-2 py-1.5 rounded-[7px] border flex items-center justify-between gap-1.5 text-left liquid-glass-interactive cursor-pointer ${
                    isSelected
                      ? 'border-[var(--daw-accent)] bg-[var(--daw-accent-soft)]'
                      : 'border-[var(--daw-control-border)] bg-[var(--daw-control-bg)] hover:bg-[var(--daw-control-hover-bg)]'
                  }`}
                  title={theme.subtitle}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <div
                      className="w-5 h-5 rounded-[4px] border border-[var(--daw-control-border)] shrink-0 grid grid-cols-2 grid-rows-2 overflow-hidden shadow-inner"
                      aria-hidden="true"
                    >
                      <span style={{ backgroundColor: swatchPalette.bg }} />
                      <span style={{ backgroundColor: swatchPalette.surfaceElevated }} />
                      <span style={{ backgroundColor: swatchPalette.accent }} />
                      <span style={{ backgroundColor: swatchPalette.accent2 }} />
                    </div>
                    <span className="text-[10px] font-semibold text-[var(--daw-text)] truncate">
                      {theme.name}
                    </span>
                  </div>

                  {isSelected ? (
                    <span
                      className="w-3.5 h-3.5 rounded-full flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: swatchPalette.accent,
                        color: swatchPalette.accentInk,
                      }}
                    >
                      <Check className="w-2 h-2 stroke-[2.75]" />
                    </span>
                  ) : (
                    <span
                      className="w-2 h-2 rounded-full border border-[var(--daw-control-border)] shrink-0"
                      style={{ backgroundColor: swatchPalette.accent }}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* 3. Unified Frosted Glass Translucency Slider */}
        {onChangeGlassBlend && (
          <div className="px-2.5 py-2 bg-[var(--daw-control-bg)] space-y-1.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[var(--daw-accent)]" />
                <span className="text-[10.5px] font-semibold text-[var(--daw-text)]">
                  Frosted Glass
                </span>
              </div>
              <span className="text-[9.5px] font-mono font-bold text-[var(--daw-accent)] tabular-nums">
                {isAppleTranslucent ? 'Frost' : 'Solid'} · {100 - glassSliderVal}%
              </span>
            </div>
            <div className="flex items-center gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => onChangeGlassBlend(0)}
                className={`text-[9px] font-mono cursor-pointer shrink-0 transition-colors ${
                  isAppleTranslucent
                    ? 'text-[var(--daw-accent)] font-bold'
                    : 'text-[var(--daw-text-subtle)] hover:text-[var(--daw-text)]'
                }`}
              >
                Frost
              </button>
              <input
                type="range"
                data-testid="popover-glass-slider"
                min={0}
                max={100}
                step={1}
                value={glassSliderVal}
                onChange={(e) => onChangeGlassBlend(Number(e.target.value) / 100)}
                className="apple-glass-range flex-1"
                aria-label="Theme Popover Frosted Glass Slider"
              />
              <button
                type="button"
                onClick={() => onChangeGlassBlend(1)}
                className={`text-[9px] font-mono cursor-pointer shrink-0 transition-colors ${
                  !isAppleTranslucent
                    ? 'text-[var(--daw-text)] font-bold'
                    : 'text-[var(--daw-text-subtle)] hover:text-[var(--daw-text)]'
                }`}
              >
                Solid
              </button>
            </div>
          </div>
        )}

        {/* 3.5 All Tracks Surface Finish (Liquid Glass vs Solid Matte) */}
        {onSetAllTracksSolidMatte && (
          <div className="px-2.5 py-2 bg-[var(--daw-control-bg)] space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-semibold text-[var(--daw-text)]">
                All Tracks Finish
              </span>
              <span
                data-testid="popover-all-tracks-finish-readout"
                className="text-[9.5px] font-mono font-bold text-[var(--daw-accent)]"
              >
                {allTracksSolidMatte ? 'Solid Matte' : 'Liquid Glass'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1 p-0.5 rounded-[7px] bg-[var(--daw-well-bg)] border border-[var(--daw-control-border)]">
              <button
                type="button"
                data-testid="popover-finish-glass-btn"
                aria-pressed={!allTracksSolidMatte}
                onClick={() => onSetAllTracksSolidMatte(false)}
                className={`py-1 px-2 rounded-[5px] text-[9.5px] font-semibold liquid-glass-interactive cursor-pointer ${
                  !allTracksSolidMatte
                    ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] font-bold'
                    : 'text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
                }`}
              >
                Liquid Glass
              </button>
              <button
                type="button"
                data-testid="popover-finish-matte-btn"
                aria-pressed={allTracksSolidMatte}
                onClick={() => onSetAllTracksSolidMatte(true)}
                className={`py-1 px-2 rounded-[5px] text-[9.5px] font-semibold liquid-glass-interactive cursor-pointer ${
                  allTracksSolidMatte
                    ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] font-bold'
                    : 'text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
                }`}
              >
                Solid Matte
              </button>
            </div>
          </div>
        )}

        {/* 4. Contrast Controls */}
        {onToggleHighContrast && (
          <div className="px-2.5 py-2 bg-[var(--daw-control-bg)] space-y-2">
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
                    : 'bg-[var(--daw-control-bg)] text-[var(--daw-text-muted)] border-[var(--daw-control-border)] hover:text-[var(--daw-text)]'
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

        {/* 4.2 Global Glow & Shine + Effectiveness Slider */}
        {onToggleGlobalGlow && (
          <div className="px-2.5 py-2 bg-[var(--daw-control-bg)] space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <SunMedium className="w-3.5 h-3.5 text-[var(--daw-accent)]" />
                <span className="text-[10.5px] font-semibold text-[var(--daw-text)]">
                  Global Glow &amp; Shine
                </span>
              </div>
              <button
                type="button"
                data-testid="popover-global-glow-toggle"
                onClick={onToggleGlobalGlow}
                aria-pressed={globalGlowEnabled}
                className={`px-2 py-0.5 rounded-[5px] text-[10px] font-mono font-bold border transition-colors cursor-pointer ${
                  globalGlowEnabled
                    ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] border-[var(--daw-accent)]'
                    : 'bg-[var(--daw-control-bg)] text-[var(--daw-text-muted)] border-[var(--daw-control-border)] hover:text-[var(--daw-text)]'
                }`}
              >
                {globalGlowEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
            {onChangeGlobalGlowLevel && (
              <div className="flex items-center gap-2 pt-0.5">
                <span className="text-[9px] font-mono text-[var(--daw-text-subtle)] shrink-0">
                  Effectiveness
                </span>
                <input
                  type="range"
                  data-testid="popover-global-glow-slider"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(clampGlobalGlowLevel(globalGlowLevel) * 100)}
                  onChange={(e) => onChangeGlobalGlowLevel(clampGlobalGlowLevel(Number(e.target.value) / 100))}
                  className="apple-glass-range flex-1"
                  aria-label="Global Glow and Shine Effectiveness"
                />
                <span
                  data-testid="popover-global-glow-readout"
                  className="text-[9.5px] font-mono font-bold text-[var(--daw-accent)] w-8 text-right tabular-nums"
                >
                  {Math.round(clampGlobalGlowLevel(globalGlowLevel) * 100)}%
                </span>
              </div>
            )}
          </div>
        )}

        {/* 4.5 Gridlines Visibility Slider */}
        {onChangeDisplay && (
          <div className="px-2.5 py-2 bg-[var(--daw-control-bg)] space-y-1.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Grid3x3 className="w-3.5 h-3.5 text-[var(--daw-accent)]" />
                <span className="text-[10.5px] font-semibold text-[var(--daw-text)]">
                  Gridlines Visibility
                </span>
              </div>
              <span
                data-testid="grid-visibility-readout"
                className="text-[9.5px] font-mono font-bold text-[var(--daw-accent)] tabular-nums"
              >
                {Math.round(clampGridVisibility(display.gridVisibility) * 100)}%
              </span>
            </div>
            <div className="flex items-center gap-2 pt-0.5">
              <span className="text-[9px] font-mono text-[var(--daw-text-subtle)] shrink-0">
                Subtle
              </span>
              <input
                type="range"
                data-testid="grid-visibility-slider"
                min={15}
                max={200}
                step={5}
                value={Math.round(clampGridVisibility(display.gridVisibility) * 100)}
                onChange={(e) =>
                  onChangeDisplay({
                    ...display,
                    gridVisibility: clampGridVisibility(Number(e.target.value) / 100),
                  })
                }
                className="apple-glass-range flex-1"
                aria-label="Timeline Gridlines Visibility"
              />
              <span className="text-[9px] font-mono text-[var(--daw-text-subtle)] shrink-0">
                Crisp
              </span>
            </div>
          </div>
        )}

        {/* 5. Screen Size / Density Presets + Custom Slider (Merged from View) */}
        {onChangeDisplay && (
          <div className="px-2.5 py-2 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold text-[var(--daw-text)] flex items-center gap-1.5">
                <Monitor className="w-3 h-3 text-[var(--daw-accent)]" />
                <span>Screen Size</span>
              </span>
              <span className="text-[9.5px] font-mono font-bold text-[var(--daw-accent)] tabular-nums">
                {display.densityPreset === 'custom'
                  ? `Custom · ${activeScalePct}%`
                  : `${activeScalePct}%`}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1">
              {DAW_DENSITY_PRESETS.map((preset) => {
                const isSelected = display.densityPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`density-preset-${preset.id}`}
                    onClick={() => handleSelectDensity(preset.id)}
                    className={`py-1 px-1 rounded-[6px] border text-[9.5px] font-medium liquid-glass-interactive cursor-pointer text-center ${
                      isSelected
                        ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] border-[var(--daw-accent)] font-bold'
                        : 'bg-[var(--daw-control-bg)] border-[var(--daw-control-border)] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] hover:bg-[var(--daw-control-hover-bg)]'
                    }`}
                    title={preset.description}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-2 pt-0.5">
              <span className="text-[9px] font-mono text-[var(--daw-text-subtle)] shrink-0">
                Custom
              </span>
              <input
                type="range"
                data-testid="density-custom-slider"
                min={80}
                max={124}
                step={1}
                value={activeScalePct}
                onChange={(e) => {
                  const nextScale = clampUiScale(Number(e.target.value) / 100);
                  onChangeDisplay({
                    ...display,
                    densityPreset: 'custom',
                    uiScale: nextScale,
                  });
                }}
                className="apple-glass-range flex-1"
                aria-label="Custom Screen Density Scale"
              />
            </div>
          </div>
        )}

        {/* 6. Text Size + Bold & Italic */}
        {onChangeDisplay && (
          <div className="px-2.5 py-2 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold text-[var(--daw-text)] flex items-center gap-1.5">
                <Type className="w-3 h-3 text-[var(--daw-accent)]" />
                <span>Text Size &amp; Style</span>
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  data-testid="font-bold-toggle"
                  aria-pressed={display.fontBold}
                  onClick={() => onChangeDisplay({ ...display, fontBold: !display.fontBold })}
                  className={`w-6 h-6 rounded-[5px] border flex items-center justify-center liquid-glass-interactive cursor-pointer ${
                    display.fontBold
                      ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] border-[var(--daw-accent)]'
                      : 'bg-[var(--daw-control-bg)] border-[var(--daw-control-border)] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
                  }`}
                  title="Toggle Bold UI Typography"
                  aria-label="Bold Text"
                >
                  <Bold className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  data-testid="font-italic-toggle"
                  aria-pressed={display.fontItalic}
                  onClick={() => onChangeDisplay({ ...display, fontItalic: !display.fontItalic })}
                  className={`w-6 h-6 rounded-[5px] border flex items-center justify-center liquid-glass-interactive cursor-pointer ${
                    display.fontItalic
                      ? 'bg-[var(--daw-accent)] text-[var(--daw-accent-ink)] border-[var(--daw-accent)]'
                      : 'bg-[var(--daw-control-bg)] border-[var(--daw-control-border)] text-[var(--daw-text-muted)] hover:text-[var(--daw-text)]'
                  }`}
                  title="Toggle Italic UI Typography"
                  aria-label="Italic Text"
                >
                  <Italic className="w-3 h-3" />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  onChangeDisplay({ ...display, fontSizePx: clampFontSizePx(display.fontSizePx - 1) })
                }
                className="w-5 h-5 rounded-[4px] bg-[var(--daw-control-bg)] border border-[var(--daw-control-border)] text-[11px] font-mono text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] cursor-pointer flex items-center justify-center"
                aria-label="Decrease Text Size"
              >
                -
              </button>
              <input
                type="range"
                data-testid="font-size-slider"
                min={12}
                max={18}
                step={1}
                value={display.fontSizePx}
                onChange={(e) =>
                  onChangeDisplay({ ...display, fontSizePx: clampFontSizePx(Number(e.target.value)) })
                }
                className="apple-glass-range flex-1"
                aria-label="Text Size"
              />
              <button
                type="button"
                onClick={() =>
                  onChangeDisplay({ ...display, fontSizePx: clampFontSizePx(display.fontSizePx + 1) })
                }
                className="w-5 h-5 rounded-[4px] bg-[var(--daw-control-bg)] border border-[var(--daw-control-border)] text-[11px] font-mono text-[var(--daw-text-muted)] hover:text-[var(--daw-text)] cursor-pointer flex items-center justify-center"
                aria-label="Increase Text Size"
              >
                +
              </button>
              <span
                data-testid="font-size-readout"
                className="text-[9.5px] font-mono font-bold text-[var(--daw-accent)] w-8 text-right tabular-nums"
              >
                {display.fontSizePx}px
              </span>
            </div>
          </div>
        )}

        {/* 7. Studio Font Family Picker */}
        {onChangeDisplay && (
          <div className="px-2.5 py-2 space-y-1.5">
            <div className="text-[10px] font-semibold text-[var(--daw-text)]">Studio Font</div>
            <div className="space-y-1">
              {DAW_FONT_FAMILIES.map((font) => {
                const isSelected = display.fontFamily === font.id;
                return (
                  <button
                    key={font.id}
                    type="button"
                    data-testid={`font-family-option-${font.id}`}
                    onClick={() =>
                      onChangeDisplay({ ...display, fontFamily: font.id as DawFontFamilyId })
                    }
                    className={`w-full px-2.5 py-1 rounded-[7px] border flex items-center justify-between gap-2 text-left liquid-glass-interactive cursor-pointer ${
                      isSelected
                        ? 'border-[var(--daw-accent)] bg-[var(--daw-accent-soft)]'
                        : 'border-[var(--daw-control-border)] bg-[var(--daw-control-bg)] hover:bg-[var(--daw-control-hover-bg)]'
                    }`}
                  >
                    <span
                      className="text-[11px] text-[var(--daw-text)] truncate"
                      style={{
                        fontFamily: font.cssFamily,
                        fontWeight: display.fontBold ? 600 : 500,
                        fontStyle: display.fontItalic ? 'italic' : 'normal',
                      }}
                    >
                      {font.label}
                    </span>
                    <span className="text-[9px] font-mono text-[var(--daw-text-subtle)] shrink-0">
                      {font.subtitle}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};

