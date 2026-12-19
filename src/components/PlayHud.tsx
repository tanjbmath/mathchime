import React from 'react';
import { Flame, MoonStar, Pause, Shuffle, Sparkles, Volume2, VolumeX, Waves } from 'lucide-react';
import { countInLabel, getComboTier } from '../game/rules';
import { getTheme } from '../game/themes';
import {
  DEFAULT_THEME_ID,
  type BeeMood,
  type PlayPhase,
  type Question,
  type RoundStats,
  type TapFeedback,
  type ThemeId,
  type TrackId,
} from '../game/types';
import { BeatRail } from './BeatRail';
import { RoboBee } from './RoboBee';

interface PlayHudProps {
  phase: PlayPhase;
  currentBeat: number; // 1..5
  countInBeat: number; // 0..3
  question: Question | null;
  stats: RoundStats;
  secondsLeft: number;
  phraseIndex: number;
  totalPhrases: number;
  activeTrackId?: TrackId;
  activeTrackName?: string;
  activeBpm?: number;
  wasRandomTrack?: boolean;
  beeMood: BeeMood;
  feedback: TapFeedback | null;
  theme?: ThemeId;
  onCycleTheme?: () => void;
  muted: boolean;
  reducedMotion: boolean;
  onToggleMute: () => void;
  onToggleReducedMotion: () => void;
  onPause: () => void;
  getPhraseProgress: () => number;
}

/**
 * World-matched active-play HUD:
 * - Compact top perimeter counters (Score, Streak, Time) + icon utility buttons.
 * - Upper-center companion buddy and 5-beat visual rhythm rail directly above the question crown.
 */
export const PlayHud: React.FC<PlayHudProps> = ({
  phase,
  currentBeat,
  countInBeat,
  question,
  stats,
  secondsLeft,
  phraseIndex,
  totalPhrases,
  activeTrackId,
  activeTrackName,
  activeBpm,
  wasRandomTrack = false,
  beeMood,
  feedback,
  theme = DEFAULT_THEME_ID,
  onCycleTheme,
  muted,
  reducedMotion,
  onToggleMute,
  onToggleReducedMotion,
  onPause,
  getPhraseProgress,
}) => {
  const showA = phase === 'phrase' && question !== null && currentBeat >= 1;
  const showOp = phase === 'phrase' && question !== null && currentBeat >= 2;
  const showB = phase === 'phrase' && question !== null && currentBeat >= 3;
  const isAnswerWindow = phase === 'phrase' && currentBeat >= 4;

  const themeDef = getTheme(theme);
  const ThemeIcon = theme === 'ember' ? Flame : theme === 'aurora' ? MoonStar : Waves;
  const combo = getComboTier(stats.streak, theme);
  const displayTime = Math.max(0, Math.ceil(secondsLeft));
  const liveAnnouncement =
    phase === 'countin'
      ? countInLabel(countInBeat)
      : showB && question
        ? `${question.a} ${question.symbol} ${question.b}`
        : showOp && question
          ? `${question.a} ${question.symbol}`
          : showA && question
            ? `${question.a}`
            : '';

  const justBroke =
    stats.streak === 0 && (feedback?.kind === 'wrong' || feedback?.kind === 'missed');

  return (
    <div
      data-testid="play-hud"
      data-theme={theme}
      data-phase={phase}
      data-beat={phase === 'phrase' ? currentBeat : 0}
      data-phrase={phraseIndex + 1}
      data-total-phrases={totalPhrases}
      data-score={stats.score}
      data-streak={stats.streak}
      data-combo-tier={combo.tier}
      data-track-id={activeTrackId}
      data-bpm={activeBpm}
      data-random-track={wasRandomTrack ? 'true' : 'false'}
      className="game-hud w-full max-w-[680px] mx-auto flex flex-col gap-1.5 sm:gap-2 px-3 sm:px-6 safe-pt pointer-events-none select-none"
    >
      {/* Top compact perimeter cluster */}
      <div className="flex items-center justify-between gap-1.5 sm:gap-2 pt-1">
        <div className="flex items-start gap-2.5 sm:gap-6 min-w-0">
          <div className="flex flex-col leading-none min-w-[46px] sm:min-w-[68px]">
            <span className="text-[10px] sm:text-[11px] font-bold tracking-wider uppercase text-[var(--text-muted)]">
              Score
            </span>
            <span
              key={`sc-${stats.score}`}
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
                  <span className="sr-only">Streak </span>
                  {combo.label}
                </>
              ) : (
                'Streak'
              )}
            </span>
            <span
              key={justBroke ? `brk-${feedback?.id}` : `st-${stats.streak}`}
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
            {/* Slim reserved chain-charge meter toward the next combo tier (zero layout shift) */}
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
              Time
            </span>
            <span
              data-testid="hud-time"
              className={`font-arcade text-2xl sm:text-3xl font-black tabular-nums text-stroke-sm ${
                displayTime <= 10 ? 'text-[var(--time-low)]' : 'text-[var(--accent-secondary)]'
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

      {/* Accessible live readout matching the 3 question tiles inside the hive */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {phase === 'countin' ? (
          <span data-testid="countin-label">{liveAnnouncement}</span>
        ) : (
          <span>{liveAnnouncement}</span>
        )}
      </div>

      {/* Compact companion + 5-beat rhythm rail directly above the question tiles */}
      <div className="w-full max-w-[440px] mx-auto flex items-center justify-center gap-2.5 sm:gap-3.5 pt-0.5">
        <RoboBee
          mood={beeMood}
          streak={stats.streak}
          size={46}
          theme={theme}
          className="shrink-0 sm:scale-110"
        />
        <div className="flex-1 min-w-0 max-w-[360px]">
          <BeatRail
            phase={phase}
            currentBeat={currentBeat}
            countInBeat={countInBeat}
            comboTier={combo.tier}
            theme={theme}
            getPhraseProgress={getPhraseProgress}
            reducedMotion={reducedMotion}
          />
        </div>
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
                : feedback.kind === 'early'
                  ? 'text-[var(--accent-secondary)]'
                  : 'text-[var(--bad-feedback)]'
            }`}
            style={feedback.kind === 'correct' && combo.tier >= 1 ? { color: combo.hudText } : undefined}
          >
            {feedback.text}
          </span>
        ) : phase === 'phrase' ? (
          <span className="text-xs font-semibold text-[var(--text-muted)]">
            {isAnswerWindow
              ? 'Tap the answer now'
              : `Question ${phraseIndex + 1} of ${totalPhrases}`}
          </span>
        ) : wasRandomTrack && activeTrackName ? (
          <span
            data-testid="countin-track"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-gold)] max-w-full truncate"
          >
            <Shuffle className="w-3.5 h-3.5 text-[var(--accent-secondary)] shrink-0" aria-hidden="true" />
            <span className="truncate">{activeTrackName} · Tap on 4 or 5</span>
          </span>
        ) : (
          <span className="text-xs font-semibold text-[var(--accent-gold)]">
            Get ready to tap on 4 or 5
          </span>
        )}
      </div>
    </div>
  );
};
