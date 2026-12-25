import { settingsBestKey } from './rules';
import { sanitizeThemeId } from './themes';
import { getDefaultTrackForLevel, getTracksForLevel } from './tracks';
import {
  CROSS_BOARD_SIZES,
  DEFAULT_CROSS_SIZE,
  DEFAULT_GAME_MODE,
  DEFAULT_SEQUENCE_RULE,
  DEFAULT_SETTINGS,
  DEFAULT_THEME_ID,
  DEFAULT_TRAIL_ORDER,
  GAME_MODES,
  RANDOM_TRACK_ID,
  SEQUENCE_RULES,
  TRAIL_ORDERS,
  type CellCount,
  type CrossBoardSize,
  type GameMode,
  type GameSettings,
  type MathLevel,
  type Operation,
  type PersonalBestRecord,
  type ResolvedRoundSettings,
  type SequenceRule,
  type StoredPreferences,
  type TrackId,
  type TrailOrder,
} from './types';

const PREFS_KEY = 'tide-chime-prefs-v2';
const LEGACY_PREFS_KEY = 'tide-chime-prefs-v1';
const BESTS_KEY = 'tide-chime-bests-v1';

export const LEADERBOARD_LIMIT = 10;

export interface LeaderboardEntry extends PersonalBestRecord {
  mode: GameMode;
  mathLevel: MathLevel;
}

interface BestsStore {
  leaders?: LeaderboardEntry[];
  overall: PersonalBestRecord | null;
  byConfig: Record<string, PersonalBestRecord>;
}

function safeGetItem(key: string): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSetItem(key: string, value: string): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function prefersReducedMotionSystem(): boolean {
  try {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export function sanitizeSettings(
  raw: unknown,
  options?: { allowExplicitTrack?: boolean }
): GameSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_SETTINGS };
  const obj = raw as Record<string, unknown>;
  const validOps: Operation[] = ['add', 'sub', 'mul', 'div', 'mixed'];
  const validLevels: MathLevel[] = ['beginner', 'standard', 'challenge'];
  const validCells: CellCount[] = [3, 5, 7];

  const mode: GameMode = (GAME_MODES as readonly string[]).includes(obj.mode as string)
    ? (obj.mode as GameMode)
    : DEFAULT_GAME_MODE;
  const operation = validOps.includes(obj.operation as Operation)
    ? (obj.operation as Operation)
    : DEFAULT_SETTINGS.operation;
  const mathLevel = validLevels.includes(obj.mathLevel as MathLevel)
    ? (obj.mathLevel as MathLevel)
    : DEFAULT_SETTINGS.mathLevel;
  const cellCount = validCells.includes(obj.cellCount as CellCount)
    ? (obj.cellCount as CellCount)
    : DEFAULT_SETTINGS.cellCount;
  const crossSize: CrossBoardSize = (CROSS_BOARD_SIZES as readonly number[]).includes(
    obj.crossSize as number
  )
    ? (obj.crossSize as CrossBoardSize)
    : DEFAULT_CROSS_SIZE;
  const sequenceRule: SequenceRule = (SEQUENCE_RULES as readonly string[]).includes(
    obj.sequenceRule as string
  )
    ? (obj.sequenceRule as SequenceRule)
    : DEFAULT_SEQUENCE_RULE;
  const trailOrder: TrailOrder = (TRAIL_ORDERS as readonly string[]).includes(
    obj.trailOrder as string
  )
    ? (obj.trailOrder as TrailOrder)
    : DEFAULT_TRAIL_ORDER;

  const allowExplicitTrack = options?.allowExplicitTrack !== false;
  const fallbackBpm = getDefaultTrackForLevel(mathLevel, mode).defaultBpm;
  if (!allowExplicitTrack || obj.trackId === RANDOM_TRACK_ID || typeof obj.trackId !== 'string') {
    return {
      mode,
      operation,
      mathLevel,
      cellCount,
      crossSize,
      sequenceRule,
      trailOrder,
      trackId: RANDOM_TRACK_ID,
      bpm: fallbackBpm,
    };
  }

  const allowedTracks = getTracksForLevel(mathLevel, mode);
  const matched = allowedTracks.find((t) => t.id === (obj.trackId as TrackId));
  if (!matched) {
    return {
      mode,
      operation,
      mathLevel,
      cellCount,
      crossSize,
      sequenceRule,
      trailOrder,
      trackId: RANDOM_TRACK_ID,
      bpm: fallbackBpm,
    };
  }

  return {
    mode,
    operation,
    mathLevel,
    cellCount,
    crossSize,
    sequenceRule,
    trailOrder,
    trackId: matched.id,
    bpm: matched.defaultBpm,
  };
}

export function loadPreferences(): StoredPreferences {
  const raw = safeGetItem(PREFS_KEY);
  const isLegacy = raw === null;
  const source = raw ?? safeGetItem(LEGACY_PREFS_KEY);
  if (!source) {
    return {
      muted: false,
      reducedMotion: prefersReducedMotionSystem(),
      theme: DEFAULT_THEME_ID,
      settings: { ...DEFAULT_SETTINGS },
    };
  }
  try {
    const parsed = JSON.parse(source) as Record<string, unknown>;
    return {
      muted: Boolean(parsed.muted),
      reducedMotion:
        typeof parsed.reducedMotion === 'boolean'
          ? parsed.reducedMotion
          : prefersReducedMotionSystem(),
      theme: sanitizeThemeId(parsed.theme),
      // Legacy v1 always auto-saved a concrete default track; start v2 on Random while keeping all other preferences.
      settings: sanitizeSettings(parsed.settings, { allowExplicitTrack: !isLegacy }),
    };
  } catch {
    return {
      muted: false,
      reducedMotion: prefersReducedMotionSystem(),
      theme: DEFAULT_THEME_ID,
      settings: { ...DEFAULT_SETTINGS },
    };
  }
}

export function savePreferences(prefs: StoredPreferences): void {
  safeSetItem(PREFS_KEY, JSON.stringify(prefs));
}

// Keep scores for this session even if a private browser blocks writes.
let sessionBests: BestsStore | null = null;

function loadBestsStore(): BestsStore {
  if (sessionBests) return sessionBests;
  const raw = safeGetItem(BESTS_KEY);
  if (!raw) return { overall: null, byConfig: {} };
  try {
    const parsed = JSON.parse(raw) as Partial<BestsStore>;
    return {
      leaders: Array.isArray(parsed.leaders) ? parsed.leaders : undefined,
      overall: parsed.overall && typeof parsed.overall.score === 'number' ? parsed.overall : null,
      byConfig: parsed.byConfig && typeof parsed.byConfig === 'object' ? parsed.byConfig : {},
    };
  } catch {
    return { overall: null, byConfig: {} };
  }
}

// Older saves have one best per settingsBestKey, with no separate round history.
function previousScores(store: BestsStore): LeaderboardEntry[] {
  if (store.leaders) return store.leaders;
  return Object.entries(store.byConfig).map(([key, record]) => {
    const parts = key.split(':');
    const mode =
      parts[0] === 'seq'
        ? 'sequence'
        : parts[0] === 'cross'
          ? 'cross'
          : parts[0] === 'trail'
            ? 'trail'
            : 'rhythm';
    return { ...record, mode, mathLevel: parts[mode === 'rhythm' ? 1 : 2] as MathLevel };
  });
}

// Retain each mode's top ten independently so higher-scoring modes cannot
// displace the others. The first ten of the sorted result are the overall top.
function rankScores(entries: LeaderboardEntry[]): LeaderboardEntry[] {
  const counts = { rhythm: 0, cross: 0, sequence: 0, trail: 0 };
  return entries
    .filter(entry => entry && GAME_MODES.includes(entry.mode) &&
      ['beginner', 'standard', 'challenge'].includes(entry.mathLevel) &&
      Number.isSafeInteger(entry.score) && entry.score > 0 &&
      Number.isFinite(entry.accuracy) && entry.accuracy >= 0 && entry.accuracy <= 100 &&
      Number.isFinite(entry.updatedAt) && Math.abs(entry.updatedAt) <= 8.64e15)
    .sort((a, b) => b.score - a.score || b.accuracy - a.accuracy || a.updatedAt - b.updatedAt)
    .filter(entry => ++counts[entry.mode] <= LEADERBOARD_LIMIT);
}

export function getLeaderboard(): LeaderboardEntry[] {
  return rankScores(previousScores(loadBestsStore()));
}

export function getPersonalBest(
  settings: GameSettings | ResolvedRoundSettings
): PersonalBestRecord | null {
  const store = loadBestsStore();
  return store.byConfig[settingsBestKey(settings)] ?? null;
}

export function getOverallBest(): PersonalBestRecord | null {
  return loadBestsStore().overall;
}

export function recordRoundBest(
  settings: GameSettings | ResolvedRoundSettings,
  record: PersonalBestRecord
): {
  configBest: PersonalBestRecord;
  overallBest: PersonalBestRecord;
  isNewConfigBest: boolean;
  modeRank?: number;
} {
  const store = loadBestsStore();
  const entry = { ...record, mode: settings.mode, mathLevel: settings.mathLevel };
  store.leaders = rankScores([...previousScores(store), entry]);
  const modeRank = store.leaders.filter(item => item.mode === settings.mode).indexOf(entry) + 1;
  const key = settingsBestKey(settings);
  const existing = store.byConfig[key];

  const isBetter = (a: PersonalBestRecord, b?: PersonalBestRecord | null) => {
    if (!b) return a.score > 0;
    if (a.score !== b.score) return a.score > b.score;
    return a.accuracy > b.accuracy;
  };

  let isNewConfigBest = false;
  if (isBetter(record, existing)) {
    store.byConfig[key] = record;
    isNewConfigBest = true;
  }

  if (isBetter(record, store.overall)) {
    store.overall = record;
  }

  sessionBests = safeSetItem(BESTS_KEY, JSON.stringify(store)) ? null : store;
  return {
    configBest: store.byConfig[key] ?? record,
    overallBest: store.overall ?? record,
    isNewConfigBest,
    modeRank: modeRank || undefined,
  };
}
