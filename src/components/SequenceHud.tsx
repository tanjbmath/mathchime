import React from 'react';
import {
  Flame,
  MoonStar,
  Pause,
  Sparkles,
  Volume2,
  VolumeX,
  Waves,
} from 'lucide-react';
import { SEQUENCE_RULE_META, SEQUENCE_WAVE_SIZE } from '../game/sequence';
import { getComboTier } from '../game/rules';
import { getTheme } from '../game/themes';
import {
  DEFAULT_THEME_ID,
  type BeeMood,
  type RoundStats,
  type SequenceRule,
  type TapFeedback,
  type ThemeId,
} from '../game/types';
import { RoboBee } from './RoboBee';

interface SequenceHudProps {
  rule: SequenceRule;
  waveNumber: number;
  stepInWave: number; // 0..7
  lastHitValue: number | null;
  nextValue: number;
  bpm: number;
  stats: RoundStats;
  secondsLeft: number;
  beeMood: BeeMood;
  feedback: TapFeedback | null;
  theme?: ThemeId;
  onCycleTheme?: () => void;
  muted: boolean;
  reducedMotion: boolean;
  onToggleMute: () => void;
  onToggleReducedMotion: () => void;
  onPause: () => void;
}

/**
 * Clean minimal HUD for Pulse Count mode matching Tide Chime's top-bar layout.
 * Keeps the screen crisp with Score, Streak, Time, rule badge, wave progress,
 * and a reserved feedback line.
 */
export const SequenceHud: React.FC<SequenceHudProps> = ({
  rule,
  waveNumber,
  stepInWave,
  lastHitValue,
  nextValue,
  bpm,
  stats,
  secondsLeft,
  beeMood,
  feedback,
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
  const ruleMeta = SEQUENCE_RULE_META[rule];
  const hit = feedback?.sequence;

  return (
    <div
      data-testid="sequence-hud"
      data-theme={theme}
      data-rule={rule}
      data-wave={waveNumber}
      data-step={stepInWave}
      data-next-value={nextValue}
      data-score={stats.score}
      data-streak={stats.streak}
      className="game-hud w-full max-w-[680px] mx-auto flex flex-col gap-1.5 sm:gap-2 px-3 sm:px-6 safe-pt pointer-events-none select-none"
    >
      {/* Top perimeter stats + utility controls */}
      <div className="flex items-center justify-between gap-1.5 sm:gap-2 pt-1">
        <div className="flex items-start gap-2.5 sm:gap-6 min-w-0">
          <div className="flex flex-col leading-none min-w-[46px] sm:min-w-[68px]">
            <span className="text-[10px] sm:text-[11px] font-bold tracking-wider uppercase text-[var(--text-muted)]">
              Score
            </span>
            <span
              key={`ssc-${stats.score}`}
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
              Chain
            </span>
            <span
              key={justBroke ? `sbrk-${feedback?.id}` : `sst-${stats.streak}`}
              data-testid="hud-streak"
              className={`font-arcade text-2xl sm:text-3xl font-black tabular-nums text-stroke-sm transition-colors ${
                !reducedMotion && hit?.chainLevelUp
                  ? 'animate-streak-pop'
                  : !reducedMotion && justBroke
                    ? 'animate-streak-break'
                    : ''
              }`}
              style={{ color: combo.hudText }}
            >
              {stats.streak}
            </span>
            <div
              aria-hidden="true"
              className={`mt-1 h-[4px] w-full rounded-full overflow-hidden bg-[var(--meter-track)] ring-1 ring-[var(--meter-ring)] transition-opacity duration-200 ${
                stats.streak >= 1 ? 'opacity-100' : 'opacity-0'
              }`}
            >
              <div
                className="h-full w-full origin-left rounded-full transition-transform duration-200 ease-out motion-reduce:transition-none"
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
              aria-label={`Time: ${displayTime} seconds`}
              className={`font-arcade text-2xl sm:text-3xl font-black tabular-nums text-stroke-sm ${
                displayTime <= 15 ? 'text-[var(--time-low)]' : 'text-[var(--accent-secondary)]'
              }`}
            >
              {displayTime}s
            </span>
          </div>
        </div>

        {/* Utility buttons */}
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

      {/* Companion + Rule / Last / Wave progress strip */}
      <div className="w-full max-w-[460px] mx-auto flex items-center justify-center gap-2 sm:gap-3 pt-0.5">
        <RoboBee
          mood={beeMood}
          streak={stats.streak}
          size={44}
          theme={theme}
          className="shrink-0 sm:scale-105"
        />

        <div className="flex-1 min-w-0 flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-arcade text-sm sm:text-base font-black text-[var(--accent-secondary)] whitespace-nowrap">
              {ruleMeta.label}
            </span>
            <span className="text-[11px] sm:text-xs font-semibold text-[var(--text-muted)] tabular-nums truncate">
              {lastHitValue !== null ? `Last ${lastHitValue}` : ruleMeta.sample}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0 pl-2 border-l border-[var(--border-divider-soft)]">
            <div className="flex items-center gap-1" aria-label={`Wave ${waveNumber}, ${stepInWave} of ${SEQUENCE_WAVE_SIZE} lit`}>
              {Array.from({ length: SEQUENCE_WAVE_SIZE }, (_, idx) => (
                <span
                  key={idx}
                  aria-hidden="true"
                  className={`w-2 h-2 rounded-sm rotate-45 transition-colors duration-150 ${
                    idx < stepInWave
                      ? 'bg-[var(--accent-gold)]'
                      : 'bg-[var(--meter-track)] ring-1 ring-[var(--meter-ring)]'
                  }`}
                />
              ))}
            </div>
            <span className="font-arcade text-xs sm:text-sm font-extrabold text-[var(--text-soft)] tabular-nums whitespace-nowrap">
              W{waveNumber}
            </span>
          </div>
        </div>
      </div>

      {/* Reserved feedback row: the player can read timing without looking at the board. */}
      <div className="sequence-impact-row" aria-live="off">
        {feedback && hit ? (
          <div key={feedback.id} data-testid="tap-feedback" data-feedback-kind="correct"
            data-timing-tier={hit.tier} data-chain-level-up={hit.chainLevelUp}
            className="sequence-impact" data-reduced-motion={reducedMotion}>
            <span className="sequence-impact-grade">
              {hit.tier === 'perfect' ? <span aria-hidden="true">✦</span> : hit.tier === 'great' ? <span aria-hidden="true">◆</span> : null}
              {hit.tier}
            </span>
            <span className="sequence-impact-points">+{feedback.points}</span>
            {hit.waveClear ? <span className="sequence-impact-extra">Wave clear</span> :
              hit.chainLevelUp ? <span className="sequence-impact-extra" style={{ color: combo.hudText }}>{combo.label}</span> : null}
          </div>
        ) : feedback ? (
          <span data-testid="tap-feedback" data-feedback-kind={feedback.kind}
            className="font-arcade text-sm font-bold text-[var(--bad-feedback)]">{feedback.text}</span>
        ) : (
          <span className="text-xs font-semibold text-[var(--text-muted)] tabular-nums">
            Tap {ruleMeta.sample} on the beat · {bpm} BPM
          </span>
        )}
      </div>
    </div>
  );
};
