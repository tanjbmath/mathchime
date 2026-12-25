import { getTheme, type ComboTierLevel } from './themes';
import type {
  GameSettings,
  MathLevel,
  PersonalBestRecord,
  ResolvedRoundSettings,
  RoundStats,
  RoundSummary,
  ThemeId,
} from './types';

export type { ComboTierLevel };

export const BEATS_PER_PHRASE = 5;
export const STEPS_PER_BEAT = 4;
export const STEPS_PER_PHRASE = BEATS_PER_PHRASE * STEPS_PER_BEAT; // 20
export const COUNTIN_BEATS = 4;
export const TARGET_ROUND_SECONDS = 60;

export const BASE_POINTS = 100;
export const STREAK_STEP_POINTS = 10;
export const MAX_STREAK_BONUS_STEPS = 10;

export function beatDurationSec(bpm: number): number {
  return 60 / Math.max(30, bpm);
}

export function phraseDurationSec(bpm: number): number {
  return beatDurationSec(bpm) * BEATS_PER_PHRASE;
}

/**
 * Ends the round after a full five-beat phrase as close as possible to 60 seconds.
 */
export function computeTotalPhrases(
  bpm: number,
  targetSeconds: number = TARGET_ROUND_SECONDS
): number {
  const pDur = phraseDurationSec(bpm);
  return Math.max(1, Math.round(targetSeconds / pDur));
}

export function createInitialStats(): RoundStats {
  return {
    score: 0,
    streak: 0,
    bestStreak: 0,
    correct: 0,
    wrong: 0,
    missed: 0,
    totalAnswered: 0,
    beat4Hits: 0,
    beat5Hits: 0,
  };
}

export type TapTimingEvaluation =
  | { status: 'early' }
  | { status: 'late' }
  | { status: 'valid'; beatSlot: 4 | 5 };

/**
 * Evaluates a tap against the active five-beat phrase clock.
 * - Beats 1–3: [0, 3 * beatDur) -> strictly 'early' (never accepted, no penalty).
 * - Beats 4–5: [3 * beatDur, 5 * beatDur - endMargin] -> forgiving continuous window
 *   covering both answer beats until right before the next phrase starts.
 * - Both beatSlot 4 and beatSlot 5 earn strictly identical points and streak credit.
 */
export function evaluateTapTiming(
  elapsedInPhraseSec: number,
  bpm: number
): TapTimingEvaluation {
  const bDur = beatDurationSec(bpm);
  const beat4Start = bDur * 3;
  const phraseEnd = bDur * BEATS_PER_PHRASE;
  // Tiny safety margin right before beat 1 of the next phrase so boundary taps never bleed over
  const endMargin = Math.min(0.03, bDur * 0.045);

  if (elapsedInPhraseSec < beat4Start) {
    return { status: 'early' };
  }
  if (elapsedInPhraseSec > phraseEnd - endMargin) {
    return { status: 'late' };
  }

  const beatSlot: 4 | 5 = elapsedInPhraseSec < bDur * 4 ? 4 : 5;
  return { status: 'valid', beatSlot };
}

/**
 * Computes points awarded for a correct answer. Intentionally independent of whether
 * the player tapped on beat 4 or beat 5 so both beats earn strictly equal credit.
 */
export function computePointsForCorrect(streakBeforeTap: number): number {
  const bonusSteps = Math.min(Math.max(0, streakBeforeTap), MAX_STREAK_BONUS_STEPS);
  return BASE_POINTS + bonusSteps * STREAK_STEP_POINTS;
}

export interface TapOutcome {
  accepted: boolean;
  isCorrect: boolean;
  pointsAwarded: number;
  beatSlot?: 4 | 5;
  nextStats: RoundStats;
}

/**
 * Applies a player's tap for the current phrase.
 * Commits only the first valid tap per phrase.
 */
export function applyTap(params: {
  stats: RoundStats;
  alreadyCommitted: boolean;
  elapsedInPhraseSec: number;
  bpm: number;
  tappedIndex: number;
  correctIndex: number;
}): { timing: TapTimingEvaluation; outcome: TapOutcome } {
  const {
    stats,
    alreadyCommitted,
    elapsedInPhraseSec,
    bpm,
    tappedIndex,
    correctIndex,
  } = params;

  const timing = evaluateTapTiming(elapsedInPhraseSec, bpm);

  if (alreadyCommitted || timing.status !== 'valid') {
    return {
      timing,
      outcome: {
        accepted: false,
        isCorrect: false,
        pointsAwarded: 0,
        nextStats: stats,
      },
    };
  }

  const isCorrect = tappedIndex === correctIndex;
  if (isCorrect) {
    const pointsAwarded = computePointsForCorrect(stats.streak);
    const nextStreak = stats.streak + 1;
    return {
      timing,
      outcome: {
        accepted: true,
        isCorrect: true,
        pointsAwarded,
        beatSlot: timing.beatSlot,
        nextStats: {
          ...stats,
          score: stats.score + pointsAwarded,
          streak: nextStreak,
          bestStreak: Math.max(stats.bestStreak, nextStreak),
          correct: stats.correct + 1,
          totalAnswered: stats.totalAnswered + 1,
          beat4Hits: stats.beat4Hits + (timing.beatSlot === 4 ? 1 : 0),
          beat5Hits: stats.beat5Hits + (timing.beatSlot === 5 ? 1 : 0),
        },
      },
    };
  }

  return {
    timing,
    outcome: {
      accepted: true,
      isCorrect: false,
      pointsAwarded: 0,
      beatSlot: timing.beatSlot,
      nextStats: {
        ...stats,
        streak: 0,
        wrong: stats.wrong + 1,
        totalAnswered: stats.totalAnswered + 1,
      },
    },
  };
}

export function applyMiss(stats: RoundStats): RoundStats {
  return {
    ...stats,
    streak: 0,
    missed: stats.missed + 1,
  };
}

export function computeAccuracy(correct: number, totalQuestions: number): number {
  if (totalQuestions <= 0) return 0;
  return Math.round((correct / totalQuestions) * 100);
}

const DIFFICULTY_SCORE_PERCENT: Readonly<Record<MathLevel, number>> = {
  beginner: 100,
  standard: 115,
  challenge: 130,
};

export function summarizeRound(
  stats: RoundStats,
  totalQuestions: number,
  settings: ResolvedRoundSettings,
  previousBest?: PersonalBestRecord | null
): RoundSummary {
  const accuracy = computeAccuracy(stats.correct, totalQuestions);
  const previousBestScore = previousBest?.score ?? 0;
  // Apply once to the full round (including existing bonuses). Keep the
  // in-game HUD and timing feedback on the original, unboosted scoring rules.
  const scorePercent = settings.mode === 'sequence' ? 100 : DIFFICULTY_SCORE_PERCENT[settings.mathLevel];
  const score = Math.round(stats.score * scorePercent / 100);
  const isNewBest = score > 0 && score > previousBestScore;
  return {
    ...stats,
    score,
    ...(settings.mode === 'sequence'
      ? {}
      : { difficultyScore: { base: stats.score, multiplier: scorePercent / 100 } }),
    totalQuestions,
    accuracy,
    isNewBest,
    previousBestScore,
    settings,
  };
}

export function settingsBestKey(
  settings: Pick<GameSettings, 'operation' | 'mathLevel' | 'cellCount'> &
    Partial<Pick<GameSettings, 'mode' | 'crossSize' | 'sequenceRule' | 'trailOrder'>>
): string {
  if (settings.mode === 'cross') {
    return `cross:${settings.operation}:${settings.mathLevel}:${settings.crossSize ?? 19}`;
  }
  if (settings.mode === 'sequence') {
    return `seq:${settings.sequenceRule ?? 'count'}:${settings.mathLevel}`;
  }
  if (settings.mode === 'trail') {
    return `trail:${settings.trailOrder ?? 'asc'}:${settings.mathLevel}:${settings.crossSize ?? 19}`;
  }
  return `${settings.operation}:${settings.mathLevel}:${settings.cellCount}`;
}

/**
 * Returns the 1-based beat index within the active phrase (1..5), or 1 if clamped.
 */
export function beatIndexFromElapsed(elapsedInPhraseSec: number, bpm: number): number {
  const raw = Math.floor(elapsedInPhraseSec / beatDurationSec(bpm)) + 1;
  return Math.max(1, Math.min(BEATS_PER_PHRASE, raw));
}

export function countInLabel(beatIndex: number): string {
  // beatIndex 0..3 -> 4-beat count-in
  switch (beatIndex) {
    case 0:
      return 'Ready';
    case 1:
      return '3';
    case 2:
      return '2';
    case 3:
      return '1';
    default:
      return '1';
  }
}

export function praiseForStreak(streak: number, themeId?: ThemeId): string {
  const info = getComboTier(streak, themeId);
  return info.label ? `${info.label}!` : 'Nice!';
}

export interface ComboTierInfo {
  tier: ComboTierLevel;
  label: string;
  primary: string;
  secondary: string;
  tertiary: string;
  primaryRgb: string;
  secondaryRgb: string;
  minStreak: number;
  nextThreshold: number | null;
  hudText: string;
  hudLabel: string;
  hudBar: string;
  hudBarGradient?: string;
  /** 0..1 progress within the current tier toward nextThreshold (1 at max tier). */
  progress: number;
}

/**
 * Returns the visual/audio combo chain tier and progress toward the next tier.
 * Pure & deterministic — used identically by the HUD, companion, and canvas renderer.
 */
export function getComboTier(streak: number, themeId?: ThemeId): ComboTierInfo {
  const specs = getTheme(themeId).comboTiers;
  const s = Math.max(0, Math.floor(Number.isFinite(streak) ? streak : 0));
  let spec = specs[0];
  for (let i = specs.length - 1; i >= 0; i--) {
    if (s >= specs[i].minStreak) {
      spec = specs[i];
      break;
    }
  }
  const progress =
    spec.nextThreshold === null
      ? 1
      : Math.max(0, Math.min(1, (s - spec.minStreak) / (spec.nextThreshold - spec.minStreak)));
  return { ...spec, progress };
}

export function isComboMilestone(streak: number): boolean {
  const s = Math.floor(streak);
  if (s === 2 || s === 4 || s === 7 || s === 10) return true;
  return s > 10 && s % 5 === 0;
}
