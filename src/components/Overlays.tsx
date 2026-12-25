import { getTheme } from '../game/themes';
import React from 'react';
import { Home, Play, RotateCcw, Trophy } from 'lucide-react';
import { operationLabel } from '../game/questions';
import { SEQUENCE_RULE_META } from '../game/sequence';
import { TRAIL_ORDER_META } from '../game/trail';
import { getTrack } from '../game/tracks';
import type { GameMode, RoundSummary, ThemeId } from '../game/types';
import { MATH_LEVELS, MODE_META } from './homeOptions';
import { RoboBee } from './RoboBee';

interface PauseModalProps {
  theme?: ThemeId;
  mode?: GameMode;
  onResume: () => void;
  onRestart: () => void;
  onReturnTitle: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  theme = 'reef',
  mode = 'rhythm',
  onResume,
  onRestart,
  onReturnTitle,
}) => {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pause-heading"
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[var(--bg-scrim)]"
    >
      <div className="hive-plaque w-full max-w-[340px] rounded-2xl p-6 flex flex-col items-center gap-5 text-center">
        <RoboBee mood="idle" streak={0} size={64} theme={theme} />
        <div className="flex flex-col gap-1">
          <h2
            id="pause-heading"
            className="font-arcade text-3xl font-black tracking-wide text-[var(--text-primary)]"
          >
            Paused
          </h2>
          <p className="text-sm text-[var(--text-muted)]">
            {mode === 'cross'
              ? 'Take a breather — your board is waiting.'
              : mode === 'sequence'
                ? 'Take a breather — your wave is waiting.'
                : mode === 'trail'
                  ? 'Take a breather — your trail is waiting.'
                  : 'You’ll get a short count-in when you resume.'}
          </p>
        </div>

        <div className="w-full flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="hive-cta w-full h-12 rounded-xl font-arcade text-lg font-black inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <Play className="w-4 h-4 fill-current" aria-hidden="true" />
            Resume
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="hive-btn-secondary w-full h-11 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            Restart round
          </button>
          <button
            type="button"
            onClick={onReturnTitle}
            className="h-10 rounded-xl text-sm font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)] inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            <Home className="w-4 h-4" aria-hidden="true" />
            Change setup
          </button>
        </div>
      </div>
    </div>
  );
};

interface ResultsModalProps {
  summary: RoundSummary;
  theme?: ThemeId;
  onReplay: () => void;
  onReturnTitle: () => void;
}

export const ResultsModal: React.FC<ResultsModalProps> = ({
  summary,
  theme = 'reef',
  onReplay,
  onReturnTitle,
}) => {
  const isCross = summary.settings.mode === 'cross';
  const isSequence = summary.settings.mode === 'sequence';
  const isTrail = summary.settings.mode === 'trail';
  const track = getTrack(summary.settings.trackId);
  const levelLabel = MATH_LEVELS.find(level => level.id === summary.settings.mathLevel)?.label;
  const topHeadline = `${getTheme(theme).name} Master!`;
  const endedNoMoves = isCross && Boolean(summary.endedNoMoves);
  const hiveLit = isCross && (summary.boardsCleared ?? 0) > 0;
  const bonusText = summary.bonusLinks === undefined ? '' : ` · ${summary.bonusLinks} bonus ${summary.bonusLinks === 1 ? 'link' : 'links'}`;
  const headline = isCross
    ? endedNoMoves
      ? 'All Links Found!'
      : hiveLit
        ? 'Hive Complete!'
        : summary.correct >= 8 && summary.accuracy >= 80
          ? topHeadline
          : summary.correct >= 4
            ? 'Great Linking!'
            : summary.correct > 0
              ? 'Nice Practice!'
              : 'Time’s Up'
    : isSequence
      ? summary.correct >= 21 && summary.accuracy >= 85
        ? topHeadline
        : summary.correct >= 14
          ? 'In the Groove!'
          : summary.correct > 0
            ? 'Nice Rhythm!'
            : 'Time’s Up'
      : isTrail
        ? (summary.boardsCleared ?? 0) >= 2 && summary.accuracy >= 85
          ? topHeadline
          : (summary.boardsCleared ?? 0) >= 1
            ? 'Trail Complete!'
            : summary.correct > 0
              ? 'Nice Tracing!'
              : 'Time’s Up'
        : summary.accuracy >= 90
          ? topHeadline
          : summary.accuracy >= 70
            ? 'Smooth Sailing!'
            : summary.correct > 0
              ? 'Nice Practice!'
              : 'Round Complete';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="results-heading"
      data-testid="results-modal"
      data-end-reason={isCross ? (endedNoMoves ? 'no-moves' : summary.bonusLinks !== undefined ? 'bonus-time' : 'time') : 'complete'}
      className="fixed inset-0 z-30 flex items-start justify-center p-4 bg-[var(--bg-scrim)] overflow-y-auto"
    >
      <div className="hive-plaque my-auto w-full max-w-[400px] rounded-2xl p-6 sm:p-7 flex flex-col items-center gap-5 text-center">
        <RoboBee
          mood={endedNoMoves || hiveLit || (isTrail && (summary.boardsCleared ?? 0) > 0) || summary.accuracy >= 70 ? 'celebrate' : 'happy'}
          streak={summary.bestStreak}
          size={72}
          theme={theme}
        />

        <div className="flex flex-col gap-1">
          {summary.isNewBest && (
            <span className="text-xs font-extrabold tracking-wider uppercase text-[var(--accent-secondary)]">
              New personal best
            </span>
          )}
          <h2
            id="results-heading"
            className="font-arcade text-3xl sm:text-4xl font-black tracking-wide text-[var(--text-primary)]"
          >
            {headline}
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-muted)]">
            {isCross
              ? `Cross Link · ${operationLabel(summary.settings.operation)} · ${summary.settings.crossSize} tiles${
                  endedNoMoves
                    ? ' · No more links left'
                    : (summary.boardsCleared ?? 0) > 0
                      ? ' · All tiles lit'
                      : ''
                }${bonusText}`
              : isSequence
                ? `Pulse Count · ${SEQUENCE_RULE_META[summary.settings.sequenceRule].label} · ${summary.sequenceWaves ?? 0} waves · ${track.name} · ${summary.settings.bpm} BPM`
                : isTrail
                  ? `Order Trail · ${TRAIL_ORDER_META[summary.settings.trailOrder].label} · ${summary.settings.crossSize} tiles · ${summary.boardsCleared ?? 0} ${summary.boardsCleared === 1 ? 'hive' : 'hives'}`
                  : `${operationLabel(summary.settings.operation)} · ${summary.settings.cellCount} tiles · ${track.name} · ${summary.settings.bpm} BPM`}
          </p>
        </div>

        {/* Hero score readout */}
        <div className="flex flex-col items-center leading-none">
          <span className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
            Score
          </span>
          <span
            data-testid="results-score"
            className="font-arcade text-5xl font-black text-[var(--accent-gold)] tabular-nums text-stroke-sm mt-1"
          >
            {summary.score}
          </span>
          {summary.difficultyScore && (
            <span data-testid="results-difficulty-score" className="mt-2 text-xs font-semibold leading-snug text-[var(--text-muted)] tabular-nums">
              {levelLabel}: {summary.difficultyScore.base} × {summary.difficultyScore.multiplier.toFixed(2)}
              {summary.score > summary.difficultyScore.base && (
                <span className="text-[var(--accent-secondary)]"> (+{summary.score - summary.difficultyScore.base})</span>
              )}
            </span>
          )}
          {summary.modeRank && (
            <span className="inline-flex items-center gap-1 mt-2 text-sm font-bold text-[var(--accent-gold)]">
              <Trophy size={15} aria-hidden="true" />
              #{summary.modeRank} in {MODE_META[summary.settings.mode].label}
            </span>
          )}
          {!summary.isNewBest && summary.previousBestScore > 0 && (
            <span className="text-xs text-[var(--text-muted)] tabular-nums mt-1.5">
              Personal best: {summary.previousBestScore}
            </span>
          )}
        </div>

        {/* Three clean core mastery metrics */}
        <div className="w-full grid grid-cols-3 gap-2 border-y border-[var(--border-divider)] py-3.5">
          <div className="flex flex-col items-center">
            <span className="text-[11px] font-semibold text-[var(--text-muted)]">
              {isSequence ? 'Highest #' : 'Accuracy'}
            </span>
            <span
              data-testid="results-accuracy"
              className="font-arcade text-2xl font-black text-[var(--accent-secondary)] tabular-nums mt-0.5"
            >
              {isSequence ? (summary.sequenceMaxNum ?? 0) : `${summary.accuracy}%`}
            </span>
          </div>
          <div className="flex flex-col items-center border-x border-[var(--border-divider-soft)]">
            <span className="text-[11px] font-semibold text-[var(--text-muted)]">
              {isCross ? 'Solved' : isSequence ? 'Perfects' : isTrail ? 'Tiles' : 'Correct'}
            </span>
            <span
              data-testid="results-correct"
              className="font-arcade text-2xl font-black text-[var(--text-primary)] tabular-nums mt-0.5"
            >
              {isCross || isTrail
                ? summary.correct
                : isSequence
                  ? (summary.sequencePerfect ?? 0)
                  : `${summary.correct}/${summary.totalQuestions}`}
            </span>
          </div>
          <div className="flex flex-col items-center">
            <span className="text-[11px] font-semibold text-[var(--text-muted)]">
              {isCross || isTrail ? 'Best chain' : 'Best streak'}
            </span>
            <span
              data-testid="results-streak"
              className="font-arcade text-2xl font-black text-[var(--accent-streak)] tabular-nums mt-0.5"
            >
              {summary.bestStreak}
            </span>
          </div>
        </div>

        {/* Actions */}
        <div className="w-full flex flex-col gap-2.5">
          <button
            type="button"
            data-start="true"
            onClick={onReplay}
            className="hive-cta w-full h-14 rounded-xl font-arcade text-xl font-black inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <RotateCcw className="w-5 h-5" aria-hidden="true" />
            Replay
          </button>
          <button
            type="button"
            onClick={onReturnTitle}
            className="hive-btn-secondary w-full h-11 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <Home className="w-4 h-4" aria-hidden="true" />
            Change setup
          </button>
        </div>
      </div>
    </div>
  );
};
