import React from 'react';
import {
  ArrowDown,
  ArrowUp,
  Lightbulb,
  Pause,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { getComboTier } from '../game/rules';
import { getTheme } from '../game/themes';
import { TRAIL_ORDER_META } from '../game/trail';
import {
  DEFAULT_THEME_ID,
  type BeeMood,
  type RoundStats,
  type TapFeedback,
  type ThemeId,
  type TrailOrder,
} from '../game/types';
import { RoboBee } from './RoboBee';
import { themeIcons } from './themeIcons';

interface OrderTrailHudProps {
  order: TrailOrder;
  boardNumber: number;
  boardsCleared: number;
  connectedCount: number;
  targetCount: number;
  nextValue: number | null;
  lastValue: number | null;
  stats: RoundStats;
  secondsLeft: number;
  beeMood: BeeMood;
  feedback: TapFeedback | null;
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

export const OrderTrailHud: React.FC<OrderTrailHudProps> = ({
  order,
  boardNumber,
  boardsCleared,
  connectedCount,
  targetCount,
  nextValue,
  lastValue,
  stats,
  secondsLeft,
  beeMood,
  feedback,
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
  const ThemeIcon = themeIcons[theme];
  const combo = getComboTier(stats.streak, theme);
  const displayTime = Math.max(0, Math.ceil(secondsLeft));
  const justBroke = stats.streak === 0 && feedback?.kind === 'wrong';
  const orderMeta = TRAIL_ORDER_META[order];
  const OrderIcon = order === 'asc' ? ArrowUp : ArrowDown;

  return (
    <div
      data-testid="trail-hud"
      data-theme={theme}
      data-order={order}
      data-board={boardNumber}
      data-boards-cleared={boardsCleared}
      data-connected={connectedCount}
      data-target={targetCount}
      data-score={stats.score}
      data-streak={stats.streak}
      className="game-hud w-full max-w-[680px] mx-auto flex flex-col gap-1.5 sm:gap-2 px-3 sm:px-6 safe-pt pointer-events-none select-none"
    >
      {/* Top compact perimeter counters (mirrors CrossHud / SequenceHud) */}
      <div className="flex items-center justify-between gap-1.5 sm:gap-2 pt-1">
        <div className="hud-stats">
          <div className="flex flex-col leading-none">
            <span className="text-[10px] sm:text-[11px] font-bold tracking-wider uppercase text-[var(--text-muted)]">
              Score
            </span>
            <span
              key={`tsc-${stats.score}`}
              data-testid="hud-score"
              className={`font-arcade text-2xl sm:text-3xl font-black text-[var(--text-primary)] tabular-nums text-stroke-sm ${
                stats.score > 0 ? 'animate-score-tick' : ''
              }`}
            >
              {stats.score}
            </span>
          </div>

          <div className="flex flex-col leading-none">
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
              key={justBroke ? `tbrk-${feedback?.id}` : `tst-${stats.streak}`}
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

          <div className="flex flex-col leading-none">
            <span className="text-[10px] sm:text-[11px] font-bold tracking-wider uppercase text-[var(--text-muted)]">
              Time
            </span>
            <span
              data-testid="hud-time"
              aria-label={`Time: ${displayTime} seconds`}
              className={`font-arcade text-2xl sm:text-3xl font-black tabular-nums text-stroke-sm ${
                displayTime <= 15 ? 'text-[var(--time-low)]' : 'text-[var(--accent-secondary)]'
              }`}
            >
              {displayTime}s
            </span>
          </div>
        </div>

        {/* Utility icon buttons */}
        <div className="hud-tools pointer-events-auto">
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

      {/* Companion + Order badge + Progress bar + Hint */}
      <div className="w-full max-w-[460px] mx-auto flex items-center justify-center gap-2 sm:gap-3 pt-0.5">
        <RoboBee
          mood={beeMood}
          streak={stats.streak}
          size={44}
          theme={theme}
          className="shrink-0 sm:scale-105"
        />

        <div className="flex-1 min-w-0 flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1 font-arcade text-sm sm:text-base font-black text-[var(--accent-secondary)] whitespace-nowrap">
              <OrderIcon className="w-4 h-4" aria-hidden="true" />
              {orderMeta.label}
            </span>
            <span className="text-[11px] sm:text-xs font-semibold text-[var(--text-muted)] tabular-nums truncate">
              {lastValue !== null
                ? `At ${lastValue}`
                : nextValue !== null
                  ? `Start ${nextValue}`
                  : orderMeta.sample}
            </span>
          </div>

          <div
            data-testid="trail-progress"
            className="flex items-center gap-1.5 shrink-0 pl-2 border-l border-[var(--border-divider-soft)]"
            aria-label={`${connectedCount} of ${targetCount} tiles connected`}
          >
            <div
              aria-hidden="true"
              className="hidden sm:block w-14 h-2 rounded-full overflow-hidden bg-[var(--meter-track)] ring-1 ring-[var(--meter-ring)]"
            >
              <div
                className="h-full w-full origin-left rounded-full transition-transform duration-150 ease-out"
                style={{
                  background: 'var(--accent-gold)',
                  transform: `scaleX(${Math.max(0, Math.min(1, targetCount > 0 ? connectedCount / targetCount : 0)).toFixed(3)})`,
                }}
              />
            </div>
            <span className="font-arcade text-xs sm:text-sm font-extrabold text-[var(--text-soft)] tabular-nums whitespace-nowrap">
              {connectedCount}/{targetCount}
            </span>
          </div>
        </div>

        <button
          type="button"
          tabIndex={-1}
          data-testid="trail-hint-btn"
          onClick={(e) => {
            e.currentTarget.blur();
            onRequestHint();
          }}
          aria-label="Highlight next tile hint"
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
                : feedback.kind === 'info'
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
            {orderMeta.tagline} · Hive {boardNumber}
          </span>
        )}
      </div>
    </div>
  );
};
