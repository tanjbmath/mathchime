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
  GAME_MODES,
  RANDOM_TRACK_ID,
  SEQUENCE_RULES,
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
} from './types';

const PREFS_KEY = 'tide-chime-prefs-v2';
const LEGACY_PREFS_KEY = 'tide-chime-prefs-v1';
const BESTS_KEY = 'tide-chime-bests-v1';

interface BestsStore {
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

function safeSetItem(key: string, value: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage errors (e.g. private mode or strict file:// origins)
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

  const allowExplicitTrack = options?.allowExplicitTrack !== false;
  const fallbackBpm = getDefaultTrackForLevel(mathLevel).defaultBpm;
  if (!allowExplicitTrack || obj.trackId === RANDOM_TRACK_ID || typeof obj.trackId !== 'string') {
    return {
      mode,
      operation,
      mathLevel,
      cellCount,
      crossSize,
      sequenceRule,
      trackId: RANDOM_TRACK_ID,
      bpm: fallbackBpm,
    };
  }

  const allowedTracks = getTracksForLevel(mathLevel);
  const matched = allowedTracks.find((t) => t.id === (obj.trackId as TrackId));
  if (!matched) {
    return {
      mode,
      operation,
      mathLevel,
      cellCount,
      crossSize,
      sequenceRule,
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

function loadBestsStore(): BestsStore {
  const raw = safeGetItem(BESTS_KEY);
  if (!raw) return { overall: null, byConfig: {} };
  try {
    const parsed = JSON.parse(raw) as Partial<BestsStore>;
    return {
      overall: parsed.overall && typeof parsed.overall.score === 'number' ? parsed.overall : null,
      byConfig: parsed.byConfig && typeof parsed.byConfig === 'object' ? parsed.byConfig : {},
    };
  } catch {
    return { overall: null, byConfig: {} };
  }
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
): { configBest: PersonalBestRecord; overallBest: PersonalBestRecord; isNewConfigBest: boolean } {
  const store = loadBestsStore();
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

  safeSetItem(BESTS_KEY, JSON.stringify(store));
  return {
    configBest: store.byConfig[key] ?? record,
    overallBest: store.overall ?? record,
    isNewConfigBest,
  };
}
