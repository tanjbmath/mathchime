import React from 'react';
import {
  Flame,
  Lightbulb,
  MoonStar,
  Pause,
  Sparkles,
  Volume2,
  VolumeX,
  Waves,
} from 'lucide-react';
import { evaluateCrossEquation } from '../game/cross';
import { operationSymbol } from '../game/questions';
import { getComboTier } from '../game/rules';
import { getTheme } from '../game/themes';
import {
  DEFAULT_THEME_ID,
  type BeeMood,
  type Operation,
  type RoundStats,
  type TapFeedback,
  type ThemeId,
} from '../game/types';
import { RoboBee } from './RoboBee';

interface CrossHudProps {
  bonusActive: boolean;
  boardNumber: number;
  boardsCleared: number;
  solvedCount: number;
  targetCount: number;
  remainingLinks: number;
  operation: Operation;
  selectedValues: number[];
  stats: RoundStats;
  secondsLeft: number;
  beeMood: BeeMood;
  feedback: TapFeedback | null;
  exampleText: string;
  hintActive: boolean;
  onRequestHint: () => void;
  theme?: ThemeId;
  onCycleTheme?: () => void;
  muted: boolean;
  reducedMotion: boolean;
  onToggleMute: () => void;
  onToggleReducedMotion: () => void;
  onPause: () => void;
}

/**
 * World-matched HUD for Cross Link mode:
 * - Same compact top perimeter counters (Score, Chain, Time) + 4 utility icon buttons as Beat Tap.
 * - Compact companion buddy + live equation builder strip (`a + b = c`) + target hex pips + Hint button.
 * - Reserved single-line feedback slot (zero layout shift).
 */
export const CrossHud: React.FC<CrossHudProps> = ({
  bonusActive,
  boardNumber,
  boardsCleared,
  solvedCount,
  targetCount,
  remainingLinks,
  operation,
  selectedValues,
  stats,
  secondsLeft,
  beeMood,
  feedback,
  exampleText,
  hintActive,
  onRequestHint,
  theme = DEFAULT_THEME_ID,
  onCycleTheme,
  muted,
  reducedMotion,
  onToggleMute,
  onToggleReducedMotion,
  onPause,
}) => {
  const themeDef = getTheme(theme);
  const ThemeIcon = theme === 'ember' ? Flame : theme === 'aurora' ? MoonStar : Waves;
  const combo = getComboTier(stats.streak, theme);
  const displayTime = Math.max(0, Math.ceil(secondsLeft));
  const justBroke = stats.streak === 0 && feedback?.kind === 'wrong';

  const aVal = selectedValues[0];
  const bVal = selectedValues[1];
  const cVal = selectedValues[2];
  const liveEval =
    selectedValues.length === 3
      ? evaluateCrossEquation(aVal, bVal, cVal, operation)
      : { valid: false, op: null, symbol: null };
  const opChar =
    operation !== 'mixed'
      ? operationSymbol(operation)
      : liveEval.symbol ?? '?';

  const readoutText =
    selectedValues.length === 0
      ? ''
      : selectedValues.length === 1
        ? `${aVal} ${opChar}`
        : selectedValues.length === 2
          ? `${aVal} ${opChar} ${bVal} =`
          : `${aVal} ${opChar} ${bVal} = ${cVal}`;

  return (
    <div
      data-testid="cross-hud"
      data-theme={theme}
      data-bonus={bonusActive ? 'true' : 'false'}
      data-board={boardNumber}
      data-boards-cleared={boardsCleared}
      data-solved={solvedCount}
      data-target={targetCount}
      data-remaining-links={remainingLinks}
      data-score={stats.score}
      data-streak={stats.streak}
      data-combo-tier={combo.tier}
      data-selection-count={selectedValues.length}
      className="game-hud w-full max-w-[680px] mx-auto flex flex-col gap-1.5 sm:gap-2 px-3 sm:px-6 safe-pt pointer-events-none select-none"
    >
      {/* Top compact perimeter cluster (mirrors PlayHud) */}
      <div className="flex items-center justify-between gap-1.5 sm:gap-2 pt-1">
        <div className="flex items-start gap-2.5 sm:gap-6 min-w-0">
          <div className="flex flex-col leading-none min-w-[46px] sm:min-w-[68px]">
            <span className="text-[10px] sm:text-[11px] font-bold tracking-wider uppercase text-[var(--text-muted)]">
              Score
            </span>
            <span
              key={`csc-${stats.score}`}
              data-testid="hud-score"
              className={`font-arcade text-2xl sm:text-3xl font-black text-[var(--text-primary)] tabular-nums text-stroke-sm ${
                stats.score > 0 ? 'animate-score-tick' : ''
              }`}
            >
              {stats.score}
            </span>
          </div>

          <div className="flex flex-col leading-none min-w-[62px] sm:min-w-[86px]">
            <span
              data-testid="combo-tier-label"
              className="text-[10px] sm:text-[11px] font-extrabold tracking-wider uppercase whitespace-nowrap transition-colors"
              style={{ color: combo.hudLabel }}
            >
              {combo.tier >= 1 ? (
                <>
                  <span className="sr-only">Chain </span>
                  {combo.label}
                </>
              ) : (
                'Chain'
              )}
            </span>
            <span
              key={justBroke ? `cbrk-${feedback?.id}` : `cst-${stats.streak}`}
              data-testid="hud-streak"
              className={`font-arcade text-2xl sm:text-3xl font-black tabular-nums text-stroke-sm transition-colors ${
                stats.streak >= 1
                  ? 'animate-streak-pop'
                  : justBroke
                    ? 'animate-streak-break'
                    : ''
              }`}
              style={{ color: combo.hudText }}
            >
              {stats.streak}
              {stats.streak >= 2 ? '×' : ''}
            </span>
            <div
              aria-hidden="true"
              className={`mt-1 h-[4px] w-full rounded-full overflow-hidden bg-[var(--meter-track)] ring-1 ring-[var(--meter-ring)] transition-opacity duration-200 ${
                stats.streak >= 1 ? 'opacity-100' : 'opacity-0'
              }`}
            >
              <div
                className="h-full w-full origin-left rounded-full transition-transform duration-200 ease-out"
                style={{
                  background: combo.hudBarGradient ?? combo.hudBar,
                  transform: `scaleX(${(stats.streak >= 1 ? Math.max(0.2, combo.progress) : 0).toFixed(3)})`,
                }}
              />
            </div>
          </div>

          <div className="flex flex-col leading-none min-w-[40px]">
            <span className="text-[10px] sm:text-[11px] font-bold tracking-wider uppercase text-[var(--text-muted)]">
              {bonusActive ? 'Bonus' : 'Time'}
            </span>
            <span
              data-testid="hud-time"
              aria-label={bonusActive ? `Bonus time: ${displayTime} seconds` : `Time: ${displayTime} seconds`}
              className={`font-arcade text-2xl sm:text-3xl font-black tabular-nums text-stroke-sm ${
                bonusActive ? 'text-[var(--accent-gold)]' : displayTime <= 15 ? 'text-[var(--time-low)]' : 'text-[var(--accent-secondary)]'
              }`}
            >
              {displayTime}s
            </span>
          </div>
        </div>

        {/* Utility icon buttons */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 pointer-events-auto">
          {onCycleTheme && (
            <button
              type="button"
              tabIndex={-1}
              data-testid="theme-toggle-btn"
              data-theme={theme}
              onClick={(e) => {
                e.currentTarget.blur();
                onCycleTheme();
              }}
              aria-label={`Change theme (current: ${themeDef.name})`}
              title={`Theme: ${themeDef.name} (T)`}
              className="w-10 h-10 rounded-lg border bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--accent-secondary)] hover:border-[var(--border-btn-hover)] inline-flex items-center justify-center transition-colors"
            >
              <ThemeIcon className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleReducedMotion();
            }}
            aria-label={reducedMotion ? 'Turn animations on' : 'Reduce motion'}
            aria-pressed={reducedMotion}
            className={`w-10 h-10 rounded-lg border inline-flex items-center justify-center transition-colors ${
              reducedMotion
                ? 'bg-[var(--bg-util-active)] border-[var(--border-active)] text-[var(--text-on-active)]'
                : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Sparkles className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            aria-pressed={muted}
            className={`w-10 h-10 rounded-lg border inline-flex items-center justify-center transition-colors ${
              muted
                ? 'bg-[var(--bad-bg)] border-[var(--bad-border)] text-[var(--bad-text)]'
                : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-primary)]'
            }`}
          >
            {muted ? (
              <VolumeX className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Volume2 className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            aria-label="Pause game"
            className="w-10 h-10 rounded-lg border bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--border-btn-hover)] inline-flex items-center justify-center transition-colors"
          >
            <Pause className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Accessible live readout */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {readoutText}
      </div>

      {/* Companion + Live equation strip + board goal pips + Hint */}
      <div className="w-full max-w-[460px] mx-auto flex items-center justify-center gap-2 sm:gap-3 pt-0.5">
        <RoboBee
          mood={beeMood}
          streak={stats.streak}
          size={44}
          theme={theme}
          className="shrink-0 sm:scale-105"
        />

        <div className="flex-1 min-w-0 flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
          {/* Live equation readout (fixed slot widths so dragging never shifts layout) */}
          <div
            data-testid="cross-equation-readout"
            className="flex items-center gap-1 sm:gap-1.5 font-arcade font-black text-lg sm:text-xl tabular-nums leading-none"
          >
            <span
              className={`min-w-[24px] sm:min-w-[28px] text-center ${
                aVal !== undefined ? 'text-[var(--text-primary)]' : 'text-[var(--text-subtle)] opacity-55'
              }`}
            >
              {aVal !== undefined ? aVal : '·'}
            </span>
            <span className="text-[var(--accent-secondary)] text-base sm:text-lg w-4 text-center">
              {opChar}
            </span>
            <span
              className={`min-w-[24px] sm:min-w-[28px] text-center ${
                bVal !== undefined ? 'text-[var(--text-primary)]' : 'text-[var(--text-subtle)] opacity-55'
              }`}
            >
              {bVal !== undefined ? bVal : '·'}
            </span>
            <span className="text-[var(--text-muted)] text-base sm:text-lg w-4 text-center">=</span>
            <span
              className={`min-w-[24px] sm:min-w-[30px] text-center ${
                cVal !== undefined
                  ? liveEval.valid
                    ? 'text-[var(--accent-gold)]'
                    : 'text-[var(--text-primary)]'
                  : 'text-[var(--text-subtle)] opacity-55'
              }`}
            >
              {cVal !== undefined ? cVal : '·'}
            </span>
          </div>

          {/* Full-hive tile coverage progress bar (switches to remaining link count once all tiles are lit) */}
          <div
            data-testid="cross-progress"
            className="flex items-center gap-1.5 shrink-0 pl-2 border-l border-[var(--border-divider-soft)]"
            aria-label={
              solvedCount >= targetCount && remainingLinks > 0
                ? `All ${targetCount} tiles lit, ${remainingLinks} ${remainingLinks === 1 ? 'link' : 'links'} left`
                : `${solvedCount} of ${targetCount} tiles solved, ${remainingLinks} ${remainingLinks === 1 ? 'link' : 'links'} left`
            }
          >
            <svg viewBox="0 0 16 18" className="w-3.5 h-4 shrink-0" aria-hidden="true">
              <polygon
                points="8,1 15,5 15,13 8,17 1,13 1,5"
                fill={solvedCount >= targetCount ? 'var(--accent-gold)' : 'transparent'}
                stroke={solvedCount > 0 ? 'var(--accent-gold)' : 'var(--border-btn)'}
                strokeWidth="1.9"
              />
            </svg>
            <div
              aria-hidden="true"
              className="hidden sm:block w-14 h-2 rounded-full overflow-hidden bg-[var(--meter-track)] ring-1 ring-[var(--meter-ring)]"
            >
              <div
                className="h-full w-full origin-left rounded-full transition-transform duration-200 ease-out"
                style={{
                  background: 'var(--accent-gold)',
                  transform: `scaleX(${Math.max(0, Math.min(1, targetCount > 0 ? solvedCount / targetCount : 0)).toFixed(3)})`,
                }}
              />
            </div>
            <span
              className={`font-arcade text-xs sm:text-sm font-extrabold tabular-nums whitespace-nowrap ${
                solvedCount >= targetCount && remainingLinks > 0
                  ? 'text-[var(--accent-gold)]'
                  : 'text-[var(--text-soft)]'
              }`}
            >
              {solvedCount >= targetCount && remainingLinks > 0
                ? `${remainingLinks} left`
                : `${solvedCount}/${targetCount}`}
            </span>
          </div>
        </div>

        <button
          type="button"
          tabIndex={-1}
          data-testid="cross-hint-btn"
          onClick={(e) => {
            e.currentTarget.blur();
            onRequestHint();
          }}
          aria-label="Highlight starting tile hint"
          aria-pressed={hintActive}
          title="Hint (H)"
          className={`pointer-events-auto w-10 h-10 rounded-xl border inline-flex items-center justify-center shrink-0 transition-colors ${
            hintActive
              ? 'bg-[var(--bg-util-active)] border-[var(--border-active)] text-[var(--accent-gold)]'
              : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--accent-gold)] hover:border-[var(--border-btn-hover)]'
          }`}
        >
          <Lightbulb className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Reserved single-line feedback slot (zero layout shift) */}
      <div className="h-6 flex items-center justify-center">
        {feedback ? (
          <span
            key={feedback.id}
            data-testid="tap-feedback"
            data-feedback-kind={feedback.kind}
            className={`animate-feedback-rise font-arcade text-sm sm:text-base font-extrabold tracking-wide tabular-nums ${
              feedback.kind === 'correct'
                ? combo.tier >= 1
                  ? ''
                  : 'text-[var(--accent-gold)]'
                : feedback.kind === 'info' || feedback.kind === 'early'
                  ? 'text-[var(--accent-secondary)]'
                  : 'text-[var(--bad-feedback)]'
            }`}
            style={
              feedback.kind === 'correct' && combo.tier >= 1
                ? { color: combo.hudText }
                : undefined
            }
          >
            {feedback.text}
          </span>
        ) : (
          <span className="text-xs font-semibold text-[var(--text-muted)]">
            {bonusActive ? 'Bonus round · Find more links!' : `Drag 3 touching tiles (can turn) · ${exampleText}`}
          </span>
        )}
      </div>
    </div>
  );
};
