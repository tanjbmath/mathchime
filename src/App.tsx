import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CrossHud } from './components/CrossHud';
import { CrossNumberArena, type CrossNumberArenaHandle } from './components/CrossNumberArena';
import { HoneycombArena, type HoneycombArenaHandle } from './components/HoneycombArena';
import { OrderTrailArena, type OrderTrailArenaHandle } from './components/OrderTrailArena';
import { OrderTrailHud } from './components/OrderTrailHud';
import { PauseModal, ResultsModal } from './components/Overlays';
import { PlayHud } from './components/PlayHud';
import { SequenceArena, type SequenceArenaHandle } from './components/SequenceArena';
import { SequenceHud } from './components/SequenceHud';
import { SpaceBackdrop } from './components/SpaceBackdrop';
import { StartScreen } from './components/StartScreen';
import { BeatHiveAudioEngine, type ScheduledRoundTiming } from './game/audio';
import {
  CROSS_BOARD_CLEAR_BONUS,
  CROSS_BONUS_SECONDS,
  getCrossClearAction,
  CROSS_ROUND_SECONDS,
  canonicalCrossLineKey,
  computeCrossPoints,
  countRemainingCrossLinks,
  evaluateCrossEquation,
  findSharedCrossTiles,
  generateCrossBoard,
  getShowcaseCrossData,
  pickHintLine,
  type CrossBoard,
  type CrossSolvedLine,
} from './game/cross';
import {
  SEQUENCE_ROUND_SECONDS,
  SEQUENCE_WAVE_SIZE,
  buildSequenceWave,
  computeSequenceHitPoints,
  evaluateSequenceBeatTiming,
  type SequenceWave,
} from './game/sequence';
import {
  TRAIL_ROUND_SECONDS,
  computeTrailStepPoints,
  evaluateTrailStep,
  findNextTrailCell,
  generateTrailBoard,
  type TrailBoard,
} from './game/trail';
import { canonicalQuestionKey, generateQuestion, operationSymbol } from './game/questions';
import {
  BEATS_PER_PHRASE,
  COUNTIN_BEATS,
  applyMiss,
  applyTap,
  beatDurationSec,
  beatIndexFromElapsed,
  computeTotalPhrases,
  createInitialStats,
  getComboTier,
  isComboMilestone,
  praiseForStreak,
  summarizeRound,
} from './game/rules';
import {
  getPersonalBest,
  loadPreferences,
  recordRoundBest,
  savePreferences,
} from './game/storage';
import { getNextThemeId } from './game/themes';
import {
  getDefaultTrackForLevel,
  getTrack,
  isRandomTrack,
  pickRandomTrack,
  resolveTrackForRound,
} from './game/tracks';
import {
  GAME_MODES,
  RANDOM_TRACK_ID,
  type BeeMood,
  type GameMode,
  type GameSettings,
  type GameState,
  type MathLevel,
  type PersonalBestRecord,
  type PhraseOutcome,
  type PlayPhase,
  type Question,
  type ResolvedRoundSettings,
  type RoundStats,
  type RoundSummary,
  type TapFeedback,
  type ThemeId,
  type TrackId,
  type TrackSelection,
} from './game/types';

declare global {
  interface Window {
    __TIDE_CHIME_STANDALONE__?: boolean;
  }
}

function readOptionalPhraseOverride(): number | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('phrases');
    if (!raw) return null;
    const n = Number(raw);
    if (Number.isInteger(n) && n >= 1 && n <= 40) return n;
    return null;
  } catch {
    return null;
  }
}

function readAutoStartFlag(): boolean {
  try {
    return new URLSearchParams(window.location.search).get('autostart') === '1';
  } catch {
    return false;
  }
}

function readOptionalModeOverride(): GameMode | null {
  try {
    const raw = new URLSearchParams(window.location.search).get('mode');
    if (raw && (GAME_MODES as readonly string[]).includes(raw)) {
      return raw as GameMode;
    }
    return null;
  } catch {
    return null;
  }
}

function readOptionalSecondsOverride(): number | null {
  try {
    const raw = new URLSearchParams(window.location.search).get('seconds');
    if (!raw) return null;
    const n = Number(raw);
    if (Number.isFinite(n) && n >= 3 && n <= 300) return n;
    return null;
  } catch {
    return null;
  }
}

const RECENT_HISTORY_LIMIT = 14;

export default function App() {
  const initialPrefs = useMemo(() => loadPreferences(), []);
  const initialSettings = useMemo<GameSettings>(() => {
    const modeOverride = readOptionalModeOverride();
    return modeOverride ? { ...initialPrefs.settings, mode: modeOverride } : initialPrefs.settings;
  }, [initialPrefs]);
  const isStandalone = useMemo(
    () =>
      typeof window !== 'undefined' &&
      (Boolean(window.__TIDE_CHIME_STANDALONE__) || window.location.protocol === 'file:'),
    []
  );

  const [gameState, setGameState] = useState<GameState>('title');
  const [settings, setSettings] = useState<GameSettings>(initialSettings);
  const [activeMode, setActiveMode] = useState<GameMode>(initialSettings.mode);
  const [muted, setMuted] = useState<boolean>(initialPrefs.muted);
  const [reducedMotion, setReducedMotion] = useState<boolean>(initialPrefs.reducedMotion);
  const [theme, setTheme] = useState<ThemeId>(initialPrefs.theme);
  const [previewTrackId, setPreviewTrackId] = useState<TrackId | null>(null);
  const [personalBest, setPersonalBest] = useState<PersonalBestRecord | null>(() =>
    getPersonalBest(initialSettings)
  );
  const [downloadStatus, setDownloadStatus] = useState<'idle' | 'saving' | 'error'>('idle');

  // Active play UI state (updated only on discrete beat / tap / integer-second edges)
  const [phase, setPhase] = useState<PlayPhase>('idle');
  const [countInBeat, setCountInBeat] = useState<number>(0);
  const [currentBeat, setCurrentBeat] = useState<number>(0);
  const [phraseIndex, setPhraseIndex] = useState<number>(0);
  const [totalPhrases, setTotalPhrases] = useState<number>(() =>
    computeTotalPhrases(initialPrefs.settings.bpm, 60)
  );
  const [question, setQuestion] = useState<Question | null>(null);
  const [stats, setStats] = useState<RoundStats>(() => createInitialStats());
  const [secondsLeft, setSecondsLeft] = useState<number>(60);
  const [phraseOutcome, setPhraseOutcome] = useState<PhraseOutcome>('pending');
  const [tappedIndex, setTappedIndex] = useState<number | null>(null);
  const [revealCorrectIndex, setRevealCorrectIndex] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<TapFeedback | null>(null);
  const [beeMood, setBeeMood] = useState<BeeMood>('idle');
  const [summary, setSummary] = useState<RoundSummary | null>(null);

  // Cross Link puzzle UI state (updated only on discrete drag/commit/board edges)
  const [crossBonusActive, setCrossBonusActive] = useState(false);
  const [crossBoard, setCrossBoard] = useState<CrossBoard | null>(null);
  const [crossBoardNumber, setCrossBoardNumber] = useState<number>(1);
  const [crossBoardsCleared, setCrossBoardsCleared] = useState<number>(0);
  const [crossSolvedLines, setCrossSolvedLines] = useState<CrossSolvedLine[]>([]);
  const [crossSolvedTiles, setCrossSolvedTiles] = useState<number>(0);
  const [crossRemainingLinks, setCrossRemainingLinks] = useState<number>(0);
  const [crossSelection, setCrossSelection] = useState<number[]>([]);
  const [crossHintPath, setCrossHintPath] = useState<readonly [number, number, number] | null>(null);
  const [crossTransitioning, setCrossTransitioning] = useState<boolean>(false);

  // Pulse Count (sequence) mode UI state
  const [seqWave, setSeqWave] = useState<SequenceWave | null>(null);
  const [seqStepInWave, setSeqStepInWave] = useState<number>(0);
  const [seqLitOrder, setSeqLitOrder] = useState<number[]>([]);
  const [seqLastHit, setSeqLastHit] = useState<number | null>(null);
  const [seqHintTile, setSeqHintTile] = useState<number | null>(null);
  const [seqTransitioning, setSeqTransitioning] = useState<boolean>(false);

  // Order Trail mode UI state
  const [trailBoard, setTrailBoard] = useState<TrailBoard | null>(null);
  const [trailLockedPath, setTrailLockedPath] = useState<number[]>([]);
  const [trailHintCell, setTrailHintCell] = useState<number | null>(null);
  const [trailTransitioning, setTrailTransitioning] = useState<boolean>(false);
  const [trailBoardsCleared, setTrailBoardsCleared] = useState<number>(0);

  const [activeTrackInfo, setActiveTrackInfo] = useState<{
    id: TrackId;
    name: string;
    bpm: number;
    wasRandom: boolean;
  }>(() => {
    const initial = isRandomTrack(initialPrefs.settings.trackId)
      ? getDefaultTrackForLevel(initialPrefs.settings.mathLevel)
      : getTrack(initialPrefs.settings.trackId);
    return {
      id: initial.id,
      name: initial.name,
      bpm: initial.defaultBpm,
      wasRandom: isRandomTrack(initialPrefs.settings.trackId),
    };
  });

  // Refs for low-latency audio/clock loop without React reconciliation overhead
  const audioRef = useRef<BeatHiveAudioEngine | null>(null);
  if (!audioRef.current) {
    audioRef.current = new BeatHiveAudioEngine();
    audioRef.current.setMuted(initialPrefs.muted);
  }
  const playHiveRef = useRef<HoneycombArenaHandle | null>(null);
  const crossHiveRef = useRef<CrossNumberArenaHandle | null>(null);
  const seqHiveRef = useRef<SequenceArenaHandle | null>(null);
  const trailHiveRef = useRef<OrderTrailArenaHandle | null>(null);
  const gameStateRef = useRef<GameState>(gameState);
  gameStateRef.current = gameState;
  const settingsRef = useRef<GameSettings>(settings);
  settingsRef.current = settings;
  const themeRef = useRef<ThemeId>(theme);
  themeRef.current = theme;
  const reducedMotionRef = useRef<boolean>(reducedMotion);
  reducedMotionRef.current = reducedMotion;
  const previewTrackRef = useRef<TrackId | null>(previewTrackId);
  previewTrackRef.current = previewTrackId;
  const didMountThemeRef = useRef<boolean>(false);

  const recentCanonHistoryRef = useRef<string[]>([]);
  const lastRandomTrackRef = useRef<TrackId | null>(null);
  const lastPreviewTrackRef = useRef<TrackId | null>(null);

  const crossRef = useRef<{
    remainingSec: number;
    endAudioSec: number;
    board: CrossBoard | null;
    solvedLines: CrossSolvedLine[];
    solvedKeys: Set<string>;
    solvedCells: Set<number>;
    hiveLit: boolean;
    bonusActive: boolean;
    bonusLinks: number;
    boardNumber: number;
    boardsCleared: number;
    solveSeq: number;
    dealTimerId: number | null;
    pendingGameEnd: boolean;
    lastBoardSig: string | undefined;
  }>({
    remainingSec: CROSS_ROUND_SECONDS,
    endAudioSec: 0,
    board: null,
    solvedLines: [],
    solvedKeys: new Set(),
    solvedCells: new Set(),
    hiveLit: false,
    bonusActive: false,
    bonusLinks: 0,
    boardNumber: 1,
    boardsCleared: 0,
    solveSeq: 0,
    dealTimerId: null,
    pendingGameEnd: false,
    lastBoardSig: undefined,
  });

  const seqRef = useRef<{
    remainingSec: number;
    endAudioSec: number;
    wave: SequenceWave | null;
    stepInWave: number;
    litOrder: number[];
    perfectCount: number;
    wavesCleared: number;
    maxNumberHit: number;
    lastHitValue: number | null;
    dealTimerId: number | null;
    transitioning: boolean;
  }>({
    remainingSec: SEQUENCE_ROUND_SECONDS,
    endAudioSec: 0,
    wave: null,
    stepInWave: 0,
    litOrder: [],
    perfectCount: 0,
    wavesCleared: 0,
    maxNumberHit: 0,
    lastHitValue: null,
    dealTimerId: null,
    transitioning: false,
  });

  const trailRef = useRef<{
    remainingSec: number;
    endAudioSec: number;
    board: TrailBoard | null;
    lockedPath: number[];
    boardNumber: number;
    boardsCleared: number;
    dealTimerId: number | null;
    transitioning: boolean;
    lastBoardSig: string | undefined;
  }>({
    remainingSec: TRAIL_ROUND_SECONDS,
    endAudioSec: 0,
    board: null,
    lockedPath: [],
    boardNumber: 1,
    boardsCleared: 0,
    dealTimerId: null,
    transitioning: false,
    lastBoardSig: undefined,
  });

  const initialResolvedTrack = isRandomTrack(initialSettings.trackId)
    ? getDefaultTrackForLevel(initialSettings.mathLevel)
    : getTrack(initialSettings.trackId);

  const roundRef = useRef<{
    timing: ScheduledRoundTiming | null;
    deck: (Question | undefined)[];
    usedCanonKeys: Set<string>;
    lastQuestionKey: string | undefined;
    lastQuestionOp: Question['op'] | undefined;
    totalPhrases: number;
    activePhraseIndex: number;
    lastBeat: number;
    lastCountInBeat: number;
    lastCeilSec: number;
    committed: Set<number>;
    stats: RoundStats;
    resumePhraseIndex: number;
    feedbackSeq: number;
    bpm: number;
    roundSettings: ResolvedRoundSettings;
    inCountIn: boolean;
  }>({
    timing: null,
    deck: [],
    usedCanonKeys: new Set(),
    lastQuestionKey: undefined,
    lastQuestionOp: undefined,
    totalPhrases: 14,
    activePhraseIndex: -1,
    lastBeat: -1,
    lastCountInBeat: -1,
    lastCeilSec: 60,
    committed: new Set(),
    stats: createInitialStats(),
    resumePhraseIndex: 0,
    feedbackSeq: 0,
    bpm: initialResolvedTrack.defaultBpm,
    roundSettings: {
      mode: initialSettings.mode,
      operation: initialSettings.operation,
      mathLevel: initialSettings.mathLevel,
      cellCount: initialSettings.cellCount,
      crossSize: initialSettings.crossSize,
      sequenceRule: initialSettings.sequenceRule,
      trailOrder: initialSettings.trailOrder,
      trackId: initialResolvedTrack.id,
      bpm: initialResolvedTrack.defaultBpm,
    },
    inCountIn: true,
  });

  // Generates each question freshly at random when its phrase begins (no fixed bank),
  // avoiding duplicates within the round and across recent replays while preserving the
  // exact active question if the player pauses and resumes mid-phrase.
  const ensurePhraseQuestion = useCallback((phraseIdx: number): Question => {
    const rd = roundRef.current;
    const existing = rd.deck[phraseIdx];
    if (existing) return existing;

    const exclude = new Set<string>(rd.usedCanonKeys);
    for (const hk of recentCanonHistoryRef.current) exclude.add(hk);

    const q = generateQuestion({
      id: phraseIdx + 1,
      operation: rd.roundSettings.operation,
      mathLevel: rd.roundSettings.mathLevel,
      cellCount: rd.roundSettings.cellCount,
      previousKey: rd.lastQuestionKey,
      previousOp: rd.lastQuestionOp,
      excludeKeys: exclude,
    });
    const canon = canonicalQuestionKey(q.a, q.op, q.b);
    rd.deck[phraseIdx] = q;
    rd.usedCanonKeys.add(canon);
    rd.lastQuestionKey = q.key;
    rd.lastQuestionOp = q.op;
    recentCanonHistoryRef.current = [...recentCanonHistoryRef.current, canon].slice(
      -RECENT_HISTORY_LIMIT
    );
    return q;
  }, []);

  // Sync body state attribute and reduced-motion class
  useEffect(() => {
    document.body.dataset.state = gameState;
  }, [gameState]);

  useEffect(() => {
    document.documentElement.classList.toggle('reduced-motion', reducedMotion);
  }, [reducedMotion]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    if (didMountThemeRef.current) {
      crossHiveRef.current?.triggerThemePulse();
      seqHiveRef.current?.triggerThemePulse();
      trailHiveRef.current?.triggerThemePulse();
    } else {
      didMountThemeRef.current = true;
    }
  }, [theme]);

  // Persist user preferences & refresh personal best for current configuration
  useEffect(() => {
    savePreferences({ muted, reducedMotion, theme, settings });
    setPersonalBest(getPersonalBest(settings));
  }, [muted, reducedMotion, theme, settings]);

  const clearCrossDealTimer = useCallback(() => {
    const cr = crossRef.current;
    if (cr.dealTimerId !== null) {
      window.clearTimeout(cr.dealTimerId);
      cr.dealTimerId = null;
    }
  }, []);

  const clearSeqDealTimer = useCallback(() => {
    const sr = seqRef.current;
    if (sr.dealTimerId !== null) {
      window.clearTimeout(sr.dealTimerId);
      sr.dealTimerId = null;
    }
  }, []);

  const clearTrailDealTimer = useCallback(() => {
    const tr = trailRef.current;
    if (tr.dealTimerId !== null) {
      window.clearTimeout(tr.dealTimerId);
      tr.dealTimerId = null;
    }
  }, []);

  // Cleanup audio and pending timers on unmount
  useEffect(() => {
    return () => {
      clearCrossDealTimer();
      clearSeqDealTimer();
      clearTrailDealTimer();
      audioRef.current?.stop();
    };
  }, [clearCrossDealTimer, clearSeqDealTimer, clearTrailDealTimer]);

  const updateSettings = useCallback((patch: Partial<GameSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleSelectMode = useCallback((mode: GameMode) => {
    const prev = settingsRef.current;
    if (prev.mode === mode) return;
    const keepTrack =
      isRandomTrack(prev.trackId) ||
      !getTrack(prev.trackId).mode ||
      getTrack(prev.trackId).mode === mode;
    const nextTrackId = keepTrack ? prev.trackId : RANDOM_TRACK_ID;
    const nextBpm = keepTrack
      ? prev.bpm
      : getDefaultTrackForLevel(prev.mathLevel, mode).defaultBpm;
    setSettings((cur) =>
      cur.mode === mode ? cur : { ...cur, mode, trackId: nextTrackId, bpm: nextBpm }
    );
    if (previewTrackRef.current && getTrack(previewTrackRef.current).mode && getTrack(previewTrackRef.current).mode !== mode) {
      const picked = pickRandomTrack(prev.mathLevel, {
        mode,
        excludeTrackId: lastPreviewTrackRef.current,
      });
      lastPreviewTrackRef.current = picked.id;
      setPreviewTrackId(picked.id);
      audioRef.current?.startPreview(picked.id, picked.defaultBpm);
    }
  }, []);

  const handleSelectLevel = useCallback((mathLevel: MathLevel) => {
    if (settingsRef.current.mathLevel === mathLevel) return;
    const mode = settingsRef.current.mode;
    const fallback = getDefaultTrackForLevel(mathLevel, mode);
    setSettings((prev) => ({
      ...prev,
      mathLevel,
      trackId: RANDOM_TRACK_ID,
      bpm: fallback.defaultBpm,
    }));
    if (previewTrackRef.current) {
      const picked = pickRandomTrack(mathLevel, {
        mode,
        excludeTrackId: lastPreviewTrackRef.current,
      });
      lastPreviewTrackRef.current = picked.id;
      setPreviewTrackId(picked.id);
      audioRef.current?.startPreview(picked.id, picked.defaultBpm);
    }
  }, []);

  const handleSelectTrack = useCallback((trackId: TrackSelection) => {
    if (isRandomTrack(trackId)) {
      setSettings((prev) => ({
        ...prev,
        trackId: RANDOM_TRACK_ID,
        bpm: getDefaultTrackForLevel(prev.mathLevel, prev.mode).defaultBpm,
      }));
      if (previewTrackRef.current) {
        audioRef.current?.stop();
        setPreviewTrackId(null);
      }
      return;
    }
    const track = getTrack(trackId);
    setSettings((prev) => ({ ...prev, trackId, bpm: track.defaultBpm }));
    if (previewTrackRef.current) {
      lastPreviewTrackRef.current = trackId;
      setPreviewTrackId(trackId);
      audioRef.current?.startPreview(trackId, track.defaultBpm);
    }
  }, []);

  const handleTogglePreview = useCallback((selection: TrackSelection) => {
    const audio = audioRef.current!;
    if (previewTrackRef.current !== null && (isRandomTrack(selection) || previewTrackRef.current === selection)) {
      audio.stop();
      setPreviewTrackId(null);
      return;
    }
    if (isRandomTrack(selection)) {
      const picked = pickRandomTrack(settingsRef.current.mathLevel, {
        mode: settingsRef.current.mode,
        excludeTrackId: lastPreviewTrackRef.current,
      });
      lastPreviewTrackRef.current = picked.id;
      setPreviewTrackId(picked.id);
      audio.startPreview(picked.id, picked.defaultBpm);
      return;
    }
    const track = getTrack(selection);
    if (settingsRef.current.trackId !== selection) {
      setSettings((prev) => ({ ...prev, trackId: selection, bpm: track.defaultBpm }));
    }
    lastPreviewTrackRef.current = selection;
    setPreviewTrackId(selection);
    audio.startPreview(selection, track.defaultBpm);
  }, []);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      audioRef.current?.setMuted(next);
      return next;
    });
  }, []);

  const toggleReducedMotion = useCallback(() => {
    setReducedMotion((prev) => !prev);
  }, []);

  const cycleTheme = useCallback(() => {
    setTheme((prev) => getNextThemeId(prev));
  }, []);

  const dealFreshCrossBoard = useCallback(
    (boardNumber: number, activeSettings: ResolvedRoundSettings) => {
      const cr = crossRef.current;
      const nextBoard = generateCrossBoard({
        id: boardNumber,
        size: activeSettings.crossSize,
        operation: activeSettings.operation,
        mathLevel: activeSettings.mathLevel,
        previousSignature: cr.lastBoardSig,
      });
      cr.board = nextBoard;
      cr.lastBoardSig = nextBoard.values.join(',');
      cr.boardNumber = boardNumber;
      cr.solvedLines = [];
      cr.solvedKeys = new Set();
      cr.solvedCells = new Set();
      cr.hiveLit = false;
      cr.bonusActive = false;
      cr.bonusLinks = 0;
      setCrossBonusActive(false);
      cr.pendingGameEnd = false;
      setCrossBoard(nextBoard);
      setCrossBoardNumber(boardNumber);
      setCrossSolvedLines([]);
      setCrossSolvedTiles(0);
      setCrossRemainingLinks(countRemainingCrossLinks(nextBoard, cr.solvedKeys));
      setCrossSelection([]);
      setCrossHintPath(null);
      setCrossTransitioning(false);
      crossHiveRef.current?.clearSelection();
      window.requestAnimationFrame(() => {
        crossHiveRef.current?.triggerBoardDeal();
      });
    },
    []
  );

  const dealFreshTrailBoard = useCallback(
    (boardNumber: number, activeSettings: ResolvedRoundSettings) => {
      const tr = trailRef.current;
      const nextBoard = generateTrailBoard({
        id: boardNumber,
        size: activeSettings.crossSize,
        order: activeSettings.trailOrder,
        mathLevel: activeSettings.mathLevel,
        previousSignature: tr.lastBoardSig,
      });
      tr.board = nextBoard;
      tr.lastBoardSig = nextBoard.values.join(',');
      tr.boardNumber = boardNumber;
      tr.lockedPath = [];
      tr.transitioning = false;
      setTrailBoard(nextBoard);
      setTrailLockedPath([]);
      setTrailHintCell(null);
      setTrailTransitioning(false);
      window.requestAnimationFrame(() => {
        trailHiveRef.current?.triggerBoardDeal();
      });
    },
    []
  );

  const finishRound = useCallback(
    (reason: 'time' | 'no-moves' = 'time') => {
      const rd = roundRef.current;
      const audio = audioRef.current!;
      clearCrossDealTimer();
      clearSeqDealTimer();
      clearTrailDealTimer();
      crossRef.current.pendingGameEnd = false;
      seqRef.current.transitioning = false;
      trailRef.current.transitioning = false;
      setCrossTransitioning(false);
      setSeqTransitioning(false);
      setTrailTransitioning(false);
      setCrossSelection([]);
      setCrossHintPath(null);
      setSeqHintTile(null);
      setTrailHintCell(null);
      crossHiveRef.current?.clearSelection();
      audio.stop();
      audio.playFanfare();

      const isCross = rd.roundSettings.mode === 'cross';
      const isSequence = rd.roundSettings.mode === 'sequence';
      const isTrail = rd.roundSettings.mode === 'trail';
      const prevBest = getPersonalBest(rd.roundSettings);
      const totalCount =
        isCross || isSequence || isTrail ? rd.stats.correct + rd.stats.wrong : rd.totalPhrases;
      const computed = summarizeRound(rd.stats, totalCount, rd.roundSettings, prevBest);
      if (isCross) {
        computed.boardsCleared = crossRef.current.boardsCleared;
        computed.endedNoMoves = reason === 'no-moves';
        computed.bonusLinks = crossRef.current.bonusActive ? crossRef.current.bonusLinks : undefined;
      } else if (isSequence) {
        computed.sequencePerfect = seqRef.current.perfectCount;
        computed.sequenceWaves = seqRef.current.wavesCleared;
        computed.sequenceMaxNum = seqRef.current.maxNumberHit;
      } else if (isTrail) {
        computed.boardsCleared = trailRef.current.boardsCleared;
      }
      const { isNewConfigBest, modeRank } = recordRoundBest(rd.roundSettings, {
        score: computed.score,
        accuracy: computed.accuracy,
        bestStreak: computed.bestStreak,
        correct: computed.correct,
        updatedAt: Date.now(),
      });
      computed.isNewBest = isNewConfigBest;
      computed.modeRank = modeRank;

      setPersonalBest(getPersonalBest(rd.roundSettings));
      setSummary(computed);
      setPhase('idle');
      setCurrentBeat(0);
      setGameState('gameover');
      document.body.dataset.state = 'gameover';
    },
    [clearCrossDealTimer, clearSeqDealTimer, clearTrailDealTimer]
  );

  const launchRound = useCallback(
    (options?: { startPhraseIndex?: number; unlockAudio?: boolean; resume?: boolean }) => {
      const audio = audioRef.current!;
      const rd = roundRef.current;
      const isResume = Boolean(options?.resume);
      let activeSettings: ResolvedRoundSettings;
      if (isResume) {
        activeSettings = rd.roundSettings;
      } else {
        const cur = settingsRef.current;
        const { track, wasRandom } = resolveTrackForRound(cur.mathLevel, cur.trackId, {
          mode: cur.mode,
          excludeTrackId: isRandomTrack(cur.trackId) ? lastRandomTrackRef.current : null,
        });
        if (wasRandom) {
          lastRandomTrackRef.current = track.id;
        }
        activeSettings = {
          mode: cur.mode,
          operation: cur.operation,
          mathLevel: cur.mathLevel,
          cellCount: cur.cellCount,
          crossSize: cur.crossSize,
          sequenceRule: cur.sequenceRule,
          trailOrder: cur.trailOrder,
          trackId: track.id,
          bpm: track.defaultBpm,
        };
        setActiveTrackInfo({
          id: track.id,
          name: track.name,
          bpm: track.defaultBpm,
          wasRandom,
        });
      }

      clearCrossDealTimer();
      clearSeqDealTimer();
      clearTrailDealTimer();
      setPreviewTrackId(null);

      if (activeSettings.mode === 'trail') {
        const tr = trailRef.current;
        setActiveMode('trail');
        if (!isResume) {
          rd.stats = createInitialStats();
          rd.roundSettings = activeSettings;
          rd.bpm = activeSettings.bpm;
          tr.boardsCleared = 0;
          tr.remainingSec = readOptionalSecondsOverride() ?? TRAIL_ROUND_SECONDS;
          setStats(rd.stats);
          setTrailBoardsCleared(0);
          setSummary(null);
          dealFreshTrailBoard(1, activeSettings);
        } else if (!tr.board) {
          dealFreshTrailBoard(tr.boardNumber, activeSettings);
        } else {
          tr.transitioning = false;
          setTrailTransitioning(false);
        }

        const timing = audio.startRound({
          trackId: activeSettings.trackId,
          bpm: activeSettings.bpm,
          totalPhrases: 99999,
          unlockAudio: options?.unlockAudio !== false,
          skipCountIn: true,
        });
        rd.timing = timing;
        rd.inCountIn = false;
        tr.endAudioSec = audio.getNowSec() + tr.remainingSec;
        rd.lastCeilSec = Math.ceil(tr.remainingSec);

        setPhase('phrase');
        setFeedback(null);
        setSecondsLeft(rd.lastCeilSec);
        setBeeMood(rd.stats.streak >= 6 ? 'super' : rd.stats.streak >= 3 ? 'streak' : 'idle');

        document.body.dataset.state = 'playing';
        setGameState('playing');
        return;
      }

      if (activeSettings.mode === 'sequence') {
        const sr = seqRef.current;
        setActiveMode('sequence');
        if (!isResume) {
          rd.stats = createInitialStats();
          rd.roundSettings = activeSettings;
          rd.bpm = activeSettings.bpm;
          sr.remainingSec = readOptionalSecondsOverride() ?? SEQUENCE_ROUND_SECONDS;
          const firstWave = buildSequenceWave(activeSettings.sequenceRule, 1);
          sr.wave = firstWave;
          sr.stepInWave = 0;
          sr.litOrder = [];
          sr.perfectCount = 0;
          sr.wavesCleared = 0;
          sr.maxNumberHit = 0;
          sr.lastHitValue = null;
          sr.transitioning = false;
          setStats(rd.stats);
          setSeqWave(firstWave);
          setSeqStepInWave(0);
          setSeqLitOrder([]);
          setSeqLastHit(null);
          setSeqHintTile(null);
          setSeqTransitioning(false);
          setSummary(null);
          seqHiveRef.current?.resetChain();
          window.requestAnimationFrame(() => {
            seqHiveRef.current?.triggerWaveDeal(1);
          });
        } else if (!sr.wave) {
          const w = buildSequenceWave(activeSettings.sequenceRule, 1);
          sr.wave = w;
          setSeqWave(w);
        } else {
          sr.transitioning = false;
          setSeqTransitioning(false);
        }

        const timing = audio.startRound({
          trackId: activeSettings.trackId,
          bpm: activeSettings.bpm,
          totalPhrases: 99999,
          unlockAudio: options?.unlockAudio !== false,
          skipCountIn: true,
        });
        rd.timing = timing;
        rd.inCountIn = false;
        sr.endAudioSec = audio.getNowSec() + sr.remainingSec;
        rd.lastCeilSec = Math.ceil(sr.remainingSec);

        setPhase('phrase');
        setFeedback(null);
        setSecondsLeft(rd.lastCeilSec);
        setBeeMood(rd.stats.streak >= 6 ? 'super' : rd.stats.streak >= 3 ? 'streak' : 'idle');

        document.body.dataset.state = 'playing';
        setGameState('playing');
        return;
      }

      if (activeSettings.mode === 'cross') {
        const cr = crossRef.current;
        setActiveMode('cross');
        if (!isResume) {
          rd.stats = createInitialStats();
          rd.roundSettings = activeSettings;
          rd.bpm = activeSettings.bpm;
          cr.boardsCleared = 0;
          cr.solveSeq = 0;
          cr.remainingSec = readOptionalSecondsOverride() ?? CROSS_ROUND_SECONDS;
          setStats(rd.stats);
          setCrossBoardsCleared(0);
          setSummary(null);
          dealFreshCrossBoard(1, activeSettings);
        } else if (cr.pendingGameEnd) {
          finishRound('no-moves');
          return;
        } else if (!cr.board) {
          dealFreshCrossBoard(cr.boardNumber, activeSettings);
        } else {
          setCrossSelection([]);
          setCrossTransitioning(false);
          crossHiveRef.current?.clearSelection();
        }

        const timing = audio.startRound({
          trackId: activeSettings.trackId,
          bpm: activeSettings.bpm,
          totalPhrases: 99999,
          unlockAudio: options?.unlockAudio !== false,
          skipCountIn: true,
        });
        rd.timing = timing;
        rd.inCountIn = false;
        cr.endAudioSec = audio.getNowSec() + cr.remainingSec;
        rd.lastCeilSec = Math.ceil(cr.remainingSec);

        setPhase('phrase');
        setFeedback(null);
        setSecondsLeft(rd.lastCeilSec);
        setBeeMood(rd.stats.streak >= 6 ? 'super' : rd.stats.streak >= 3 ? 'streak' : 'idle');

        document.body.dataset.state = 'playing';
        setGameState('playing');
        return;
      }

      setActiveMode('rhythm');
      const override = readOptionalPhraseOverride();
      const total = isResume
        ? rd.totalPhrases
        : override ?? computeTotalPhrases(activeSettings.bpm, 60);
      const startIdx = isResume ? Math.max(0, options?.startPhraseIndex ?? rd.resumePhraseIndex) : 0;

      if (isResume && startIdx >= total) {
        finishRound();
        return;
      }

      if (!isResume) {
        rd.deck = new Array(total);
        rd.usedCanonKeys = new Set();
        rd.lastQuestionKey = undefined;
        rd.lastQuestionOp = undefined;
        rd.totalPhrases = total;
        rd.stats = createInitialStats();
        rd.committed = new Set();
        rd.roundSettings = activeSettings;
        rd.bpm = activeSettings.bpm;
        setStats(rd.stats);
        setTotalPhrases(total);
        setSummary(null);
        playHiveRef.current?.resetChain();
      }

      const timing = audio.startRound({
        trackId: activeSettings.trackId,
        bpm: activeSettings.bpm,
        totalPhrases: total,
        startPhraseIndex: startIdx,
        unlockAudio: options?.unlockAudio !== false,
      });

      rd.timing = timing;
      rd.activePhraseIndex = -1;
      rd.lastBeat = -1;
      rd.lastCountInBeat = 0;
      rd.inCountIn = true;
      const remainingSec = (total - startIdx) * BEATS_PER_PHRASE * beatDurationSec(activeSettings.bpm);
      rd.lastCeilSec = Math.ceil(remainingSec);

      setPhraseIndex(startIdx);
      setQuestion(isResume ? (rd.deck[startIdx] ?? null) : null);
      setPhase('countin');
      setCountInBeat(0);
      setCurrentBeat(0);
      setPhraseOutcome('pending');
      setTappedIndex(null);
      setRevealCorrectIndex(null);
      setFeedback(null);
      setSecondsLeft(rd.lastCeilSec);
      setBeeMood(rd.stats.streak >= 6 ? 'super' : rd.stats.streak >= 3 ? 'streak' : 'idle');

      // Immediate state transition (t = 0ms)
      document.body.dataset.state = 'playing';
      setGameState('playing');
    },
    [clearCrossDealTimer, clearSeqDealTimer, clearTrailDealTimer, dealFreshCrossBoard, dealFreshTrailBoard, finishRound]
  );

  const pauseGame = useCallback(() => {
    if (gameStateRef.current !== 'playing') return;
    const rd = roundRef.current;
    if (rd.roundSettings.mode === 'trail') {
      const tr = trailRef.current;
      tr.remainingSec = Math.max(0, tr.endAudioSec - audioRef.current!.getNowSec());
      if (tr.remainingSec <= 0) {
        finishRound('time');
        return;
      }
      clearTrailDealTimer();
      tr.transitioning = false;
      setTrailTransitioning(false);
    } else if (rd.roundSettings.mode === 'sequence') {
      const sr = seqRef.current;
      sr.remainingSec = Math.max(0, sr.endAudioSec - audioRef.current!.getNowSec());
      if (sr.remainingSec <= 0) {
        finishRound('time');
        return;
      }
      clearSeqDealTimer();
      sr.transitioning = false;
      setSeqTransitioning(false);
    } else if (rd.roundSettings.mode === 'cross') {
      const cr = crossRef.current;
      if (cr.pendingGameEnd) {
        finishRound('no-moves');
        return;
      }
      cr.remainingSec = Math.max(0, cr.endAudioSec - audioRef.current!.getNowSec());
      if (cr.remainingSec <= 0) {
        finishRound('time');
        return;
      }
      clearCrossDealTimer();
      setCrossSelection([]);
      crossHiveRef.current?.clearSelection();
    } else if (rd.inCountIn || rd.activePhraseIndex < 0) {
      // Save where to resume: if current phrase is already answered, resume on next phrase
      rd.resumePhraseIndex = Math.max(0, rd.timing?.startPhraseIndex ?? 0);
    } else if (rd.committed.has(rd.activePhraseIndex)) {
      rd.resumePhraseIndex = rd.activePhraseIndex + 1;
    } else {
      rd.resumePhraseIndex = rd.activePhraseIndex;
    }

    audioRef.current?.suspend();
    document.body.dataset.state = 'paused';
    setGameState('paused');
  }, [clearCrossDealTimer, clearSeqDealTimer, clearTrailDealTimer, finishRound]);

  const resumeGame = useCallback(() => {
    if (gameStateRef.current !== 'paused') return;
    launchRound({ resume: true, unlockAudio: true });
  }, [launchRound]);

  const returnToTitle = useCallback(() => {
    clearCrossDealTimer();
    clearSeqDealTimer();
    clearTrailDealTimer();
    crossRef.current.pendingGameEnd = false;
    seqRef.current.transitioning = false;
    trailRef.current.transitioning = false;
    setCrossTransitioning(false);
    setSeqTransitioning(false);
    setTrailTransitioning(false);
    setCrossSelection([]);
    setCrossHintPath(null);
    setSeqHintTile(null);
    setTrailHintCell(null);
    setTrailLockedPath([]);
    crossHiveRef.current?.clearSelection();
    seqHiveRef.current?.resetChain();
    audioRef.current?.stop();
    setPreviewTrackId(null);
    setPhase('idle');
    setCurrentBeat(0);
    setSummary(null);
    setFeedback(null);
    playHiveRef.current?.resetChain();
    document.body.dataset.state = 'title';
    setGameState('title');
  }, [clearCrossDealTimer, clearSeqDealTimer, clearTrailDealTimer]);

  // Optional ?autostart=1 support for direct verification (no audio unlock before gesture)
  useEffect(() => {
    if (readAutoStartFlag()) {
      launchRound({ unlockAudio: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Pause automatically when browser tab is hidden
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) {
        if (gameStateRef.current === 'playing') {
          pauseGame();
        } else if (previewTrackRef.current) {
          audioRef.current?.stop();
          setPreviewTrackId(null);
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [pauseGame]);

  // Core clock-driven play loop (runs only during 'playing')
  useEffect(() => {
    if (gameState !== 'playing') return;
    const audio = audioRef.current!;
    let rafId = 0;

    const tick = () => {
      if (gameStateRef.current !== 'playing') return;
      const rd = roundRef.current;

      if (rd.roundSettings.mode === 'trail') {
        const tr = trailRef.current;
        const now = audio.getNowSec();
        const rem = Math.max(0, tr.endAudioSec - now);
        const ceilSec = Math.ceil(rem);
        if (ceilSec !== rd.lastCeilSec) {
          rd.lastCeilSec = ceilSec;
          setSecondsLeft(ceilSec);
        }
        if (rem <= 0) {
          finishRound('time');
          return;
        }
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      if (rd.roundSettings.mode === 'sequence') {
        const sr = seqRef.current;
        const now = audio.getNowSec();
        const rem = Math.max(0, sr.endAudioSec - now);
        const ceilSec = Math.ceil(rem);
        if (ceilSec !== rd.lastCeilSec) {
          rd.lastCeilSec = ceilSec;
          setSecondsLeft(ceilSec);
        }
        if (rem <= 0) {
          finishRound('time');
          return;
        }
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      if (rd.roundSettings.mode === 'cross') {
        const cr = crossRef.current;
        if (cr.pendingGameEnd) {
          return;
        }
        const now = audio.getNowSec();
        const rem = Math.max(0, cr.endAudioSec - now);
        const ceilSec = Math.ceil(rem);
        if (ceilSec !== rd.lastCeilSec) {
          rd.lastCeilSec = ceilSec;
          setSecondsLeft(ceilSec);
        }
        if (rem <= 0) {
          finishRound('time');
          return;
        }
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      const timing = rd.timing;
      if (!timing) return;

      const now = audio.getNowSec();
      const beatDur = timing.beatDur;
      const pDur = beatDur * BEATS_PER_PHRASE;

      if (now < timing.phraseStartSec) {
        // 4-beat audible & visual count-in
        const elapsedCi = Math.max(0, now - timing.countInStartSec);
        const ciBeat = Math.min(COUNTIN_BEATS - 1, Math.floor(elapsedCi / beatDur));
        if (ciBeat !== rd.lastCountInBeat) {
          rd.lastCountInBeat = ciBeat;
          setCountInBeat(ciBeat);
          playHiveRef.current?.triggerBeatPulse(1);
        }
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      if (rd.inCountIn) {
        rd.inCountIn = false;
        setPhase('phrase');
      }

      const elapsed = now - timing.phraseStartSec;
      const relPhrase = Math.floor(elapsed / pDur);
      const absPhrase = timing.startPhraseIndex + relPhrase;

      // Advance past any completed phrase(s)
      if (absPhrase > rd.activePhraseIndex) {
        const startCheck = rd.activePhraseIndex < 0 ? absPhrase : rd.activePhraseIndex;
        const prevStreakBeforeMiss = rd.stats.streak;
        let missedAny = false;
        for (let p = startCheck; p < Math.min(absPhrase, rd.totalPhrases); p++) {
          if (!rd.committed.has(p)) {
            rd.committed.add(p);
            rd.stats = applyMiss(rd.stats);
            missedAny = true;
          }
        }
        if (missedAny) {
          setStats(rd.stats);
          setBeeMood('oops');
          playHiveRef.current?.triggerComboBreak(prevStreakBeforeMiss);
        }

        if (absPhrase >= rd.totalPhrases) {
          finishRound();
          return;
        }

        rd.activePhraseIndex = absPhrase;
        rd.lastBeat = -1;
        const freshQuestion = ensurePhraseQuestion(absPhrase);
        setPhraseIndex(absPhrase);
        setQuestion(freshQuestion);
        setPhraseOutcome('pending');
        setTappedIndex(null);
        setRevealCorrectIndex(null);
        if (missedAny) {
          rd.feedbackSeq++;
          setFeedback({
            id: rd.feedbackSeq,
            kind: 'missed',
            text: 'Missed a beat — keep going!',
            createdAt: now,
          });
        } else {
          setFeedback(null);
          setBeeMood(rd.stats.streak >= 6 ? 'super' : rd.stats.streak >= 3 ? 'streak' : 'idle');
        }
      }

      const elapsedInPhrase = elapsed - relPhrase * pDur;
      const beatNum = beatIndexFromElapsed(elapsedInPhrase, rd.bpm);
      if (beatNum !== rd.lastBeat) {
        rd.lastBeat = beatNum;
        setCurrentBeat(beatNum);
        playHiveRef.current?.triggerBeatPulse(beatNum);
        if (beatNum === 3) {
          playHiveRef.current?.triggerRevealWave();
        }
      }

      // Integer remaining seconds for the full round (counting down to final phrase end)
      const remainingPhrasesSec = (rd.totalPhrases - timing.startPhraseIndex) * pDur;
      const ceilSec = Math.max(0, Math.ceil(remainingPhrasesSec - elapsed));
      if (ceilSec !== rd.lastCeilSec) {
        rd.lastCeilSec = ceilSec;
        setSecondsLeft(ceilSec);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [gameState, finishRound, ensurePhraseQuestion]);

  // Instant cell tap evaluation strictly locked to the same Web Audio clock
  const handlePlayCellTap = useCallback((cellIndex: number) => {
    if (gameStateRef.current !== 'playing') return;
    const rd = roundRef.current;
    const timing = rd.timing;
    if (!timing) return;
    if (cellIndex < 0 || cellIndex >= rd.roundSettings.cellCount) return;

    const audio = audioRef.current!;
    audio.unlock();
    const now = audio.getNowSec();
    if (now < timing.phraseStartSec) return; // Ignore taps during count-in

    const pDur = timing.beatDur * BEATS_PER_PHRASE;
    const elapsed = now - timing.phraseStartSec;
    const relPhrase = Math.floor(elapsed / pDur);
    const absPhrase = timing.startPhraseIndex + relPhrase;
    if (absPhrase >= rd.totalPhrases) return;

    const q = rd.deck[absPhrase];
    if (!q) return;

    const elapsedInPhrase = elapsed - relPhrase * pDur;
    const alreadyCommitted = rd.committed.has(absPhrase);
    const { timing: evalTiming, outcome } = applyTap({
      stats: rd.stats,
      alreadyCommitted,
      elapsedInPhraseSec: elapsedInPhrase,
      bpm: rd.bpm,
      tappedIndex: cellIndex,
      correctIndex: q.correctIndex,
    });

    if (evalTiming.status === 'early') {
      // Strictly reject early taps before beat 4 with gentle feedback and zero penalty
      const beatNum = beatIndexFromElapsed(elapsedInPhrase, rd.bpm);
      playHiveRef.current?.triggerTap(cellIndex, 'early');
      if (beatNum >= 3) {
        audio.playEarlyTick();
        rd.feedbackSeq++;
        setFeedback({
          id: rd.feedbackSeq,
          kind: 'early',
          text: 'Wait for beat 4',
          createdAt: now,
        });
      }
      return;
    }

    if (!outcome.accepted) return;

    const prevStreak = rd.stats.streak;
    rd.committed.add(absPhrase);
    rd.stats = outcome.nextStats;
    setStats(outcome.nextStats);
    setTappedIndex(cellIndex);

    if (outcome.isCorrect) {
      const nextStreak = outcome.nextStats.streak;
      const activeTheme = themeRef.current;
      const tierUp =
        getComboTier(nextStreak, activeTheme).tier > getComboTier(prevStreak, activeTheme).tier;
      const milestone = isComboMilestone(nextStreak);
      audio.playCorrectNote(nextStreak);
      playHiveRef.current?.triggerTap(cellIndex, 'correct', {
        streak: nextStreak,
        prevStreak,
        points: outcome.pointsAwarded,
        tierUp,
        milestone,
      });
      setPhraseOutcome('correct');
      setRevealCorrectIndex(null);
      rd.feedbackSeq++;
      const feedbackText =
        tierUp || milestone
          ? `${praiseForStreak(nextStreak, activeTheme)} ${nextStreak}× · +${outcome.pointsAwarded}`
          : nextStreak >= 2
            ? `${nextStreak}× Chain · +${outcome.pointsAwarded}`
            : `${praiseForStreak(nextStreak, activeTheme)} +${outcome.pointsAwarded}`;
      setFeedback({
        id: rd.feedbackSeq,
        kind: 'correct',
        text: feedbackText,
        points: outcome.pointsAwarded,
        streak: nextStreak,
        tierUp,
        beatSlot: outcome.beatSlot,
        tappedIndex: cellIndex,
        correctIndex: q.correctIndex,
        createdAt: now,
      });
      setBeeMood(nextStreak >= 6 ? 'super' : nextStreak >= 3 ? 'streak' : 'happy');
    } else {
      audio.playWrongNote();
      playHiveRef.current?.triggerTap(cellIndex, 'wrong', { prevStreak });
      setPhraseOutcome('wrong');
      setRevealCorrectIndex(q.correctIndex);
      rd.feedbackSeq++;
      setFeedback({
        id: rd.feedbackSeq,
        kind: 'wrong',
        text: `Answer was ${q.answer}`,
        beatSlot: outcome.beatSlot,
        tappedIndex: cellIndex,
        correctIndex: q.correctIndex,
        createdAt: now,
      });
      setBeeMood('oops');
    }
  }, []);

  const handleCrossSelectionChange = useCallback((path: number[]) => {
    setCrossSelection(path);
  }, []);

  const handleCrossStepSound = useCallback((stepIndex: number) => {
    audioRef.current?.unlock();
    audioRef.current?.playCrossStep(stepIndex);
  }, []);

  const handleCrossRequestHint = useCallback(() => {
    if (gameStateRef.current !== 'playing') return;
    const cr = crossRef.current;
    if (cr.pendingGameEnd || !cr.board) return;
    setCrossHintPath((prev) => {
      if (prev !== null) return null;
      const line = pickHintLine(cr.board!, cr.solvedLines);
      return line ? line.indices : null;
    });
  }, []);

  const handleCrossCommitLine = useCallback(
    (indices: readonly [number, number, number]) => {
      if (gameStateRef.current !== 'playing') return;
      const rd = roundRef.current;
      if (rd.roundSettings.mode !== 'cross') return;
      const cr = crossRef.current;
      const board = cr.board;
      if (!board || cr.pendingGameEnd) return;

      const audio = audioRef.current!;
      audio.unlock();
      const now = audio.getNowSec();
      if (now >= cr.endAudioSec) return;
      const [i0, i1, i2] = indices;
      const key = canonicalCrossLineKey(i0, i1, i2);

      if (cr.solvedKeys.has(key)) {
        audio.playCrossDuplicate();
        crossHiveRef.current?.triggerCrossDuplicate(indices);
        rd.feedbackSeq++;
        setFeedback({
          id: rd.feedbackSeq,
          kind: 'info',
          text: 'Already linked',
          createdAt: now,
        });
        return;
      }

      const v0 = board.values[i0];
      const v1 = board.values[i1];
      const v2 = board.values[i2];
      const evalRes = evaluateCrossEquation(v0, v1, v2, board.operation);

      if (!evalRes.valid || !evalRes.op || !evalRes.symbol) {
        audio.playWrongNote();
        crossHiveRef.current?.triggerCrossWrong(indices);
        const nextStats: RoundStats = {
          ...rd.stats,
          streak: 0,
          wrong: rd.stats.wrong + 1,
          totalAnswered: rd.stats.totalAnswered + 1,
        };
        rd.stats = nextStats;
        setStats(nextStats);
        rd.feedbackSeq++;
        setFeedback({
          id: rd.feedbackSeq,
          kind: 'wrong',
          text:
            board.operation === 'mixed'
              ? `${v0}, ${v1}, ${v2} — not a match`
              : `${v0} ${operationSymbol(board.operation)} ${v1} ≠ ${v2}`,
          createdAt: now,
        });
        setBeeMood('oops');
        return;
      }

      const prevStreak = rd.stats.streak;
      const nextStreak = prevStreak + 1;
      const sharedIndices = findSharedCrossTiles(indices, cr.solvedLines);
      const pts = computeCrossPoints({ streakBefore: prevStreak, sharedCount: sharedIndices.length });

      const newTileCount = 3 - sharedIndices.length;
      cr.solvedCells.add(i0);
      cr.solvedCells.add(i1);
      cr.solvedCells.add(i2);
      cr.solvedKeys.add(key);
      const nextSolvedTiles = cr.solvedCells.size;
      const remainingLinks = countRemainingCrossLinks(board, cr.solvedKeys);
      const justLitHive = !cr.hiveLit && nextSolvedTiles >= board.size;
      if (justLitHive) {
        cr.hiveLit = true;
        cr.boardsCleared++;
        setCrossBoardsCleared(cr.boardsCleared);
      }
      // Reset the clock once, on the exact solve that finishes tile coverage.
      const clearAction = getCrossClearAction(justLitHive, remainingLinks);
      const isNoMovesLeft = clearAction === 'finish';
      if (cr.bonusActive) cr.bonusLinks++;
      if (clearAction === 'bonus') {
        cr.bonusActive = true;
        cr.remainingSec = CROSS_BONUS_SECONDS;
        cr.endAudioSec = now + CROSS_BONUS_SECONDS;
        rd.lastCeilSec = CROSS_BONUS_SECONDS;
        setSecondsLeft(CROSS_BONUS_SECONDS);
        setCrossBonusActive(true);
      }
      const isMilestoneSweep = isNoMovesLeft || justLitHive;
      const boardBonus = justLitHive ? CROSS_BOARD_CLEAR_BONUS : 0;
      const awarded = pts.total + boardBonus;

      cr.solveSeq++;
      const entry: CrossSolvedLine = {
        id: cr.solveSeq,
        indices,
        values: [v0, v1, v2],
        op: evalRes.op,
        symbol: evalRes.symbol,
        undirectedKey: key,
        sharedIndices,
        solvedAt: now,
      };
      const nextSolved = [...cr.solvedLines, entry];
      cr.solvedLines = nextSolved;

      const nextStats: RoundStats = {
        ...rd.stats,
        score: rd.stats.score + awarded,
        streak: nextStreak,
        bestStreak: Math.max(rd.stats.bestStreak, nextStreak),
        correct: rd.stats.correct + 1,
        totalAnswered: rd.stats.totalAnswered + 1,
      };
      rd.stats = nextStats;
      setStats(nextStats);
      setCrossSolvedLines(nextSolved);
      setCrossSolvedTiles(nextSolvedTiles);
      setCrossRemainingLinks(remainingLinks);
      setCrossHintPath(null);

      const activeTheme = themeRef.current;
      const tierUp =
        getComboTier(nextStreak, activeTheme).tier > getComboTier(prevStreak, activeTheme).tier;

      audio.playCrossComplete(nextStreak, sharedIndices.length > 0, isMilestoneSweep);
      crossHiveRef.current?.triggerCrossComplete({
        indices,
        values: [v0, v1, v2],
        op: evalRes.op,
        points: awarded,
        streak: nextStreak,
        sharedIndices,
        isBoardClear: isMilestoneSweep,
        isAllLinksFound: isNoMovesLeft,
        boardClearBonus: boardBonus,
        tierUp,
      });

      const eqStr = `${v0} ${evalRes.symbol} ${v1} = ${v2}`;
      const feedbackText = isNoMovesLeft
        ? `No more links · +${awarded}`
        : justLitHive
          ? `Hive lit! +${awarded} · Bonus round`
          : newTileCount === 0
            ? `${eqStr} · +${awarded} · ${remainingLinks} left`
            : sharedIndices.length > 0
              ? `${eqStr} · +${awarded} · Cross!`
              : `${eqStr} · +${awarded}`;
      rd.feedbackSeq++;
      setFeedback({
        id: rd.feedbackSeq,
        kind: 'correct',
        text: feedbackText,
        points: awarded,
        streak: nextStreak,
        tierUp,
        createdAt: now,
      });
      setBeeMood(
        isMilestoneSweep
          ? 'celebrate'
          : nextStreak >= 6
            ? 'super'
            : nextStreak >= 3
              ? 'streak'
              : 'happy'
      );

      if (isNoMovesLeft) {
        cr.pendingGameEnd = true;
        setCrossTransitioning(true);
        clearCrossDealTimer();
        cr.dealTimerId = window.setTimeout(() => {
          cr.dealTimerId = null;
          if (gameStateRef.current !== 'playing') return;
          finishRound('no-moves');
        }, reducedMotionRef.current ? 260 : 780);
      }
    },
    [clearCrossDealTimer, finishRound]
  );

  // Pulse Count (sequence) mode tile tap handler locked to the Web Audio beat phase
  const handleSequenceTileTap = useCallback(
    (tileIndex: number) => {
      if (gameStateRef.current !== 'playing') return;
      const rd = roundRef.current;
      if (rd.roundSettings.mode !== 'sequence') return;
      const sr = seqRef.current;
      const wave = sr.wave;
      if (!wave || sr.transitioning) return;
      if (tileIndex < 0 || tileIndex >= wave.tiles.length) return;
      if (sr.litOrder.includes(tileIndex)) return;

      const audio = audioRef.current!;
      audio.unlock();
      const now = audio.getNowSec();
      if (now >= sr.endAudioSec) return;

      const tappedValue = wave.tiles[tileIndex];
      const expectedValue = wave.orderedValues[sr.stepInWave];
      const expectedTileIndex = wave.tiles.indexOf(expectedValue);

      if (tappedValue !== expectedValue) {
        audio.playWrongNote();
        seqHiveRef.current?.triggerWrong(tileIndex, expectedTileIndex);
        setSeqHintTile(expectedTileIndex);
        const nextStats: RoundStats = {
          ...rd.stats,
          streak: 0,
          wrong: rd.stats.wrong + 1,
          totalAnswered: rd.stats.totalAnswered + 1,
        };
        rd.stats = nextStats;
        setStats(nextStats);
        rd.feedbackSeq++;
        setFeedback({
          id: rd.feedbackSeq,
          kind: 'wrong',
          text: `Find ${expectedValue} next`,
          createdAt: now,
        });
        setBeeMood('oops');
        return;
      }

      // Compute beat phase relative to the active round clock
      const timing = rd.timing;
      const beatPhase = timing
        ? (((now - timing.phraseStartSec) / timing.beatDur) % 1 + 1) % 1
        : 0;
      const evalTiming = evaluateSequenceBeatTiming(beatPhase);
      const isWaveClear = sr.stepInWave + 1 >= SEQUENCE_WAVE_SIZE;
      const prevStreak = rd.stats.streak;
      const pts = computeSequenceHitPoints({
        tier: evalTiming.tier,
        streakBefore: prevStreak,
        isWaveClear,
      });

      const nextStreak = evalTiming.advancesStreak ? prevStreak + 1 : prevStreak;
      const chainLevelUp = nextStreak > prevStreak && getComboTier(nextStreak).tier > getComboTier(prevStreak).tier;
      const prevTileIdx = sr.litOrder.length > 0 ? sr.litOrder[sr.litOrder.length - 1] : null;
      const nextLit = [...sr.litOrder, tileIndex];

      sr.litOrder = nextLit;
      sr.stepInWave++;
      sr.lastHitValue = tappedValue;
      sr.maxNumberHit = Math.max(sr.maxNumberHit, tappedValue);
      if (evalTiming.tier === 'perfect') sr.perfectCount++;
      if (isWaveClear) sr.wavesCleared++;

      const nextStats: RoundStats = {
        ...rd.stats,
        score: rd.stats.score + pts.total,
        streak: nextStreak,
        bestStreak: Math.max(rd.stats.bestStreak, nextStreak),
        correct: rd.stats.correct + 1,
        totalAnswered: rd.stats.totalAnswered + 1,
      };
      rd.stats = nextStats;
      setStats(nextStats);
      setSeqLitOrder(nextLit);
      setSeqStepInWave(sr.stepInWave);
      setSeqLastHit(tappedValue);
      setSeqHintTile(null);

      audio.playSequenceHit(sr.stepInWave - 1, nextStreak, evalTiming.tier);
      if (isWaveClear) {
        audio.playSequenceWaveClear(wave.waveNumber);
      }
      seqHiveRef.current?.triggerHit({
        tileIndex,
        prevTileIndex: prevTileIdx,
        value: tappedValue,
        stepInWave: sr.stepInWave - 1,
        tier: evalTiming.tier,
        points: pts.total,
        streak: nextStreak,
        isWaveClear,
        waveNumber: wave.waveNumber,
        waveBonus: pts.waveBonus,
        chainLevelUp,
      });

      rd.feedbackSeq++;
      setFeedback({
        id: rd.feedbackSeq,
        kind: 'correct',
        text: isWaveClear
          ? `Wave ${wave.waveNumber} clear! +${pts.total}`
          : `${evalTiming.label} · ${tappedValue} · +${pts.total}`,
        points: pts.total,
        streak: nextStreak,
        sequence: { tier: evalTiming.tier, waveClear: isWaveClear, chainLevelUp },
        createdAt: now,
      });
      setBeeMood(
        isWaveClear
          ? 'celebrate'
          : nextStreak >= 6
            ? 'super'
            : nextStreak >= 3
              ? 'streak'
              : 'happy'
      );

      if (isWaveClear) {
        sr.transitioning = true;
        setSeqTransitioning(true);
        clearSeqDealTimer();
        const nextWaveNumber = wave.waveNumber + 1;
        sr.dealTimerId = window.setTimeout(() => {
          sr.dealTimerId = null;
          if (gameStateRef.current !== 'playing') return;
          const nextWave = buildSequenceWave(rd.roundSettings.sequenceRule, nextWaveNumber);
          sr.wave = nextWave;
          sr.stepInWave = 0;
          sr.litOrder = [];
          sr.transitioning = false;
          setSeqWave(nextWave);
          setSeqStepInWave(0);
          setSeqLitOrder([]);
          setSeqHintTile(null);
          setSeqTransitioning(false);
          seqHiveRef.current?.triggerWaveDeal(nextWaveNumber);
        }, reducedMotionRef.current ? 180 : 420);
      }
    },
    [clearSeqDealTimer]
  );

  const handleTrailRequestHint = useCallback(() => {
    if (gameStateRef.current !== 'playing') return;
    const tr = trailRef.current;
    if (!tr.board || tr.transitioning) return;
    setTrailHintCell((prev) =>
      prev !== null ? null : findNextTrailCell(tr.board!, tr.lockedPath)
    );
  }, []);

  const handleTrailAttemptCell = useCallback(
    (cellIndex: number, _source: 'drag' | 'tap' | 'key') => {
      if (gameStateRef.current !== 'playing') return;
      const rd = roundRef.current;
      if (rd.roundSettings.mode !== 'trail') return;
      const tr = trailRef.current;
      const board = tr.board;
      if (!board || tr.transitioning) return;

      const audio = audioRef.current!;
      audio.unlock();
      const now = audio.getNowSec();
      if (now >= tr.endAudioSec) return;

      const res = evaluateTrailStep(board, tr.lockedPath, cellIndex);
      if (res.status === 'ignore') return;

      if (res.status === 'backtrack') {
        const nextPath = tr.lockedPath.slice(0, -1);
        tr.lockedPath = nextPath;
        setTrailLockedPath(nextPath);
        setTrailHintCell(null);
        audio.playTrailStep(Math.max(0, nextPath.length - 1), board.size, board.order);
        return;
      }

      if (res.status === 'wrong') {
        audio.playWrongNote();
        trailHiveRef.current?.triggerWrong(cellIndex, res.expectedCell);
        const nextStats: RoundStats = {
          ...rd.stats,
          streak: 0,
          wrong: rd.stats.wrong + 1,
          totalAnswered: rd.stats.totalAnswered + 1,
        };
        rd.stats = nextStats;
        setStats(nextStats);
        rd.feedbackSeq++;
        setFeedback({
          id: rd.feedbackSeq,
          kind: 'wrong',
          text:
            res.reason === 'start'
              ? `Start at ${res.expectedValue}`
              : `Find ${res.expectedValue} next`,
          createdAt: now,
        });
        setBeeMood('oops');
        return;
      }

      const prevStreak = rd.stats.streak;
      const nextStreak = prevStreak + 1;
      const stepIndex = tr.lockedPath.length;
      const nextPath = [...tr.lockedPath, cellIndex];
      const pts = computeTrailStepPoints({
        streakBefore: prevStreak,
        isBoardClear: res.isBoardClear,
        boardSize: board.size,
      });

      tr.lockedPath = nextPath;
      if (res.isBoardClear) {
        tr.boardsCleared++;
        setTrailBoardsCleared(tr.boardsCleared);
      }

      const nextStats: RoundStats = {
        ...rd.stats,
        score: rd.stats.score + pts.total,
        streak: nextStreak,
        bestStreak: Math.max(rd.stats.bestStreak, nextStreak),
        correct: rd.stats.correct + 1,
        totalAnswered: rd.stats.totalAnswered + 1,
      };
      rd.stats = nextStats;
      setStats(nextStats);
      setTrailLockedPath(nextPath);
      setTrailHintCell(null);

      audio.playTrailStep(stepIndex, board.size, board.order);
      if (res.isBoardClear) {
        audio.playTrailClear(tr.boardsCleared, board.order);
      }
      trailHiveRef.current?.triggerStep({
        cellIndex,
        stepIndex,
        totalSteps: board.size,
        points: pts.total,
        streak: nextStreak,
        isBoardClear: res.isBoardClear,
        clearBonus: pts.clearBonus,
      });

      rd.feedbackSeq++;
      setFeedback({
        id: rd.feedbackSeq,
        kind: 'correct',
        text: res.isBoardClear
          ? `Hive ${board.id} complete! +${pts.total}`
          : `${res.expectedValue} · +${pts.total}`,
        points: pts.total,
        streak: nextStreak,
        createdAt: now,
      });
      setBeeMood(
        res.isBoardClear
          ? 'celebrate'
          : nextStreak >= 6
            ? 'super'
            : nextStreak >= 3
              ? 'streak'
              : 'happy'
      );

      if (res.isBoardClear) {
        tr.transitioning = true;
        setTrailTransitioning(true);
        clearTrailDealTimer();
        const nextBoardNumber = board.id + 1;
        tr.dealTimerId = window.setTimeout(() => {
          tr.dealTimerId = null;
          if (gameStateRef.current !== 'playing') return;
          dealFreshTrailBoard(nextBoardNumber, rd.roundSettings);
        }, reducedMotionRef.current ? 180 : 480);
      }
    },
    [clearTrailDealTimer, dealFreshTrailBoard]
  );

  // Global keyboard bindings: 1–7 answer, arrows mode switch, H hint, Enter/Space start/replay, P/Esc pause, M mute, T theme
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return;
      const key = e.key;
      const state = gameStateRef.current;

      if (key === 'm' || key === 'M') {
        e.preventDefault();
        toggleMute();
        return;
      }

      if ((key === 't' || key === 'T') && !e.repeat) {
        const tag = (document.activeElement?.tagName ?? '').toLowerCase();
        if (tag !== 'input' && tag !== 'textarea' && tag !== 'select') {
          e.preventDefault();
          cycleTheme();
          return;
        }
      }

      if (state === 'title' && (key === 'ArrowLeft' || key === 'ArrowRight') && !e.repeat) {
        const tag = (document.activeElement?.tagName ?? '').toLowerCase();
        if (tag !== 'input' && tag !== 'textarea' && tag !== 'select') {
          e.preventDefault();
          const idx = GAME_MODES.indexOf(settingsRef.current.mode);
          const nextIdx =
            key === 'ArrowRight'
              ? (idx + 1) % GAME_MODES.length
              : (idx - 1 + GAME_MODES.length) % GAME_MODES.length;
          handleSelectMode(GAME_MODES[nextIdx]);
          return;
        }
      }

      if (key === 'Escape' || key === 'p' || key === 'P') {
        if (state === 'playing') {
          e.preventDefault();
          pauseGame();
          return;
        }
        if (state === 'paused') {
          e.preventDefault();
          resumeGame();
          return;
        }
      }

      if (state === 'playing' && roundRef.current.roundSettings.mode === 'trail') {
        if ((key === 'h' || key === 'H') && !e.repeat) {
          e.preventDefault();
          handleTrailRequestHint();
          return;
        }
        if (key === 'Backspace' && !e.repeat && trailRef.current.lockedPath.length > 0 && !trailRef.current.transitioning) {
          e.preventDefault();
          const nextPath = trailRef.current.lockedPath.slice(0, -1);
          trailRef.current.lockedPath = nextPath;
          setTrailLockedPath(nextPath);
          setTrailHintCell(null);
          return;
        }
      } else if (state === 'playing' && roundRef.current.roundSettings.mode === 'cross') {
        if ((key === 'h' || key === 'H') && !e.repeat) {
          e.preventDefault();
          handleCrossRequestHint();
          return;
        }
        if (key === 'Backspace' && !e.repeat) {
          e.preventDefault();
          crossHiveRef.current?.clearSelection();
          setCrossSelection([]);
          return;
        }
      } else if (
        state === 'playing' &&
        roundRef.current.roundSettings.mode === 'sequence' &&
        !e.repeat &&
        key >= '1' &&
        key <= '7'
      ) {
        e.preventDefault();
        handleSequenceTileTap(Number(key) - 1);
        return;
      } else if (state === 'playing' && !e.repeat && key >= '1' && key <= '7') {
        const idx = Number(key) - 1;
        if (idx < roundRef.current.roundSettings.cellCount) {
          e.preventDefault();
          handlePlayCellTap(idx);
        }
        return;
      }

      if ((key === 'Enter' || key === ' ') && !e.repeat) {
        const tag = (document.activeElement?.tagName ?? '').toLowerCase();
        const isInteractiveFocused = tag === 'button' || tag === 'input' || tag === 'select';
        if (isInteractiveFocused) return;
        if (state === 'title') {
          e.preventDefault();
          launchRound({ unlockAudio: true });
        } else if (state === 'gameover') {
          e.preventDefault();
          launchRound({ unlockAudio: true });
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    cycleTheme,
    handleCrossRequestHint,
    handlePlayCellTap,
    handleSelectMode,
    handleSequenceTileTap,
    handleTrailRequestHint,
    launchRound,
    pauseGame,
    resumeGame,
    toggleMute,
  ]);

  // Continuous clock accessors for 60fps Canvas2D components (zero React re-renders)
  const getBeatFloat = useCallback((): number => {
    const audio = audioRef.current!;
    if (gameStateRef.current === 'playing') {
      const rd = roundRef.current;
      const timing = rd.timing;
      if (!timing) return 0;
      const now = audio.getNowSec();
      if (now < timing.phraseStartSec) {
        return Math.max(0, (now - timing.countInStartSec) / timing.beatDur);
      }
      const pDur = timing.beatDur * BEATS_PER_PHRASE;
      const elapsedInPhrase = (now - timing.phraseStartSec) % pDur;
      return elapsedInPhrase / timing.beatDur;
    }
    if (audio.getMode() === 'preview') {
      return audio.getPreviewBeatPhase();
    }
    return 0;
  }, []);

  const getBeatPulse = useCallback((): number => {
    const audio = audioRef.current!;
    if (gameStateRef.current === 'playing') {
      const timing = roundRef.current.timing;
      if (!timing) return 0;
      const now = audio.getNowSec();
      const base = now < timing.phraseStartSec ? timing.countInStartSec : timing.phraseStartSec;
      const frac = (((now - base) / timing.beatDur) % 1 + 1) % 1;
      return Math.pow(1 - frac, 2.2);
    }
    if (audio.getMode() === 'preview') {
      const frac = audio.getPreviewBeatPhase() % 1;
      return Math.pow(1 - frac, 2.2);
    }
    return 0;
  }, []);

  const getPhraseProgress = useCallback((): number => {
    if (gameStateRef.current !== 'playing') return 0;
    const timing = roundRef.current.timing;
    if (!timing) return 0;
    const now = audioRef.current!.getNowSec();
    if (now < timing.phraseStartSec) return 0;
    const pDur = timing.beatDur * BEATS_PER_PHRASE;
    return ((now - timing.phraseStartSec) % pDur) / pDur;
  }, []);

  const handleShowcaseTap = useCallback((cellIndex: number) => {
    // Only chime if the player already unlocked audio via Preview (never auto-start audio before Play)
    if (audioRef.current?.isAudioReady()) {
      audioRef.current.playIdleTap(cellIndex);
    }
  }, []);

  const handleDownloadOffline = useCallback(async () => {
    setDownloadStatus('saving');
    try {
      const res = await fetch('./tide-chime.html', { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const html = await res.text();
      if (!html.includes('__TIDE_CHIME_STANDALONE__')) {
        throw new Error('Standalone bundle not ready');
      }
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'tide-chime.html';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      setDownloadStatus('idle');
    } catch {
      setDownloadStatus('error');
    }
  }, []);

  const showPlayChoices = phase === 'phrase' && currentBeat >= 3 && question !== null;
  const isAnswerWindow = phase === 'phrase' && currentBeat >= 4 && phraseOutcome === 'pending';

  const playQuestionMode: 'question' | 'countin' =
    phase === 'countin' ? 'countin' : 'question';
  const playQuestionSlots: readonly [string | null, string | null, string | null] =
    phase === 'countin'
      ? countInBeat === 1
        ? ['3', null, null]
        : countInBeat === 2
          ? [null, '2', null]
          : countInBeat === 3
            ? [null, null, '1']
            : [null, null, null]
      : phase === 'phrase' && question
        ? [
            currentBeat >= 1 ? String(question.a) : null,
            currentBeat >= 2 ? question.symbol : null,
            currentBeat >= 3 ? String(question.b) : null,
          ]
        : [null, null, null];
  const playQuestionActiveSlot: number | null =
    phase === 'countin'
      ? countInBeat >= 1 && countInBeat <= 3
        ? countInBeat - 1
        : null
      : phase === 'phrase' && currentBeat >= 1 && currentBeat <= 3
        ? currentBeat - 1
        : null;

  return (
    <div className="relative w-full min-h-[100dvh] bg-[var(--bg-void)] text-[var(--text-primary)] overflow-x-hidden">
      <SpaceBackdrop
        home={gameState === 'title'}
        getBeatPulse={getBeatPulse}
        hits={stats.correct}
        streak={stats.streak}
        theme={theme}
        reducedMotion={reducedMotion}
        paused={gameState === 'paused' || gameState === 'gameover'}
      />

      {gameState === 'title' ? (
        <StartScreen
          settings={settings}
          onUpdateSettings={updateSettings}
          onSelectMode={handleSelectMode}
          onSelectLevel={handleSelectLevel}
          onSelectTrack={handleSelectTrack}
          onStart={() => launchRound({ unlockAudio: true })}
          previewTrackId={previewTrackId}
          onTogglePreview={handleTogglePreview}
          muted={muted}
          onToggleMute={toggleMute}
          reducedMotion={reducedMotion}
          onToggleReducedMotion={toggleReducedMotion}
          theme={theme}
          onCycleTheme={cycleTheme}
          personalBest={personalBest}
          onShowcaseTap={handleShowcaseTap}
          getBeatPulse={getBeatPulse}
          getBeatFloat={getBeatFloat}
          isStandalone={isStandalone}
          onDownloadOffline={handleDownloadOffline}
          downloadStatus={downloadStatus}
        />
      ) : activeMode === 'trail' && trailBoard ? (
        <main className="relative z-10 w-full h-[100dvh] flex flex-col justify-between overflow-hidden safe-pb">
          <OrderTrailHud
            order={trailBoard.order}
            boardNumber={trailBoard.id}
            boardsCleared={trailBoardsCleared}
            connectedCount={trailLockedPath.length}
            targetCount={trailBoard.size}
            nextValue={
              trailLockedPath.length < trailBoard.orderedValues.length
                ? trailBoard.orderedValues[trailLockedPath.length]
                : null
            }
            lastValue={
              trailLockedPath.length > 0
                ? trailBoard.values[trailLockedPath[trailLockedPath.length - 1]]
                : null
            }
            stats={stats}
            secondsLeft={secondsLeft}
            beeMood={beeMood}
            feedback={feedback}
            hintActive={trailHintCell !== null}
            onRequestHint={handleTrailRequestHint}
            theme={theme}
            onCycleTheme={cycleTheme}
            muted={muted}
            reducedMotion={reducedMotion}
            onToggleMute={toggleMute}
            onToggleReducedMotion={toggleReducedMotion}
            onPause={pauseGame}
          />

          <div className="flex-1 min-h-0 w-full flex items-center justify-center px-2 sm:px-6 pb-1">
            <div className="w-full max-w-[560px] h-full max-h-[600px] min-h-[280px] flex items-center justify-center">
              <OrderTrailArena
                ref={trailHiveRef}
                boardId={trailBoard.id}
                size={trailBoard.size}
                order={trailBoard.order}
                values={trailBoard.values}
                lockedPath={trailLockedPath}
                startCellIndex={findNextTrailCell(trailBoard, trailLockedPath)}
                hintCellIndex={trailHintCell}
                streak={stats.streak}
                theme={theme}
                disabled={gameState !== 'playing' || trailTransitioning}
                paused={gameState === 'paused' || gameState === 'gameover'}
                interactiveMode="play"
                reducedMotion={reducedMotion}
                getBeatPulse={getBeatPulse}
                onAttemptCell={handleTrailAttemptCell}
                className="w-full h-full"
              />
            </div>
          </div>

          <p className="w-full text-center text-[11px] sm:text-xs text-[var(--text-subtle)] pb-1 px-4 select-none">
            <span className="hidden sm:inline">
              Drag touching numbers in {trailBoard.order === 'asc' ? 'ascending' : 'descending'} order · H hint · Backspace undo · P pause
            </span>
            <span className="sm:hidden">
              Drag numbers in {trailBoard.order === 'asc' ? 'ascending ↑' : 'descending ↓'} order
            </span>
          </p>
        </main>
      ) : activeMode === 'sequence' && seqWave ? (
        <main className="relative z-10 w-full h-[100dvh] flex flex-col justify-between overflow-hidden safe-pb">
          <SequenceHud
            rule={seqWave.rule}
            waveNumber={seqWave.waveNumber}
            stepInWave={seqStepInWave}
            lastHitValue={seqLastHit}
            nextValue={
              seqWave.orderedValues[Math.min(seqStepInWave, seqWave.orderedValues.length - 1)]
            }
            bpm={activeTrackInfo.bpm}
            stats={stats}
            secondsLeft={secondsLeft}
            beeMood={beeMood}
            feedback={feedback}
            theme={theme}
            onCycleTheme={cycleTheme}
            muted={muted}
            reducedMotion={reducedMotion}
            onToggleMute={toggleMute}
            onToggleReducedMotion={toggleReducedMotion}
            onPause={pauseGame}
          />

          <div className="flex-1 min-h-0 w-full flex items-center justify-center px-2 sm:px-6 pb-1">
            <div className="w-full max-w-[540px] h-full max-h-[580px] min-h-[280px] flex items-center justify-center">
              <SequenceArena
                ref={seqHiveRef}
                waveNumber={seqWave.waveNumber}
                rule={seqWave.rule}
                tiles={seqWave.tiles}
                litOrder={seqLitOrder}
                hintTileIndex={seqHintTile}
                streak={stats.streak}
                theme={theme}
                disabled={gameState !== 'playing' || seqTransitioning}
                paused={gameState === 'paused' || gameState === 'gameover'}
                interactiveMode="play"
                reducedMotion={reducedMotion}
                getBeatPulse={getBeatPulse}
                getBeatFloat={getBeatFloat}
                onTileTap={handleSequenceTileTap}
                className="w-full h-full"
              />
            </div>
          </div>

          <p className="w-full text-center text-[11px] sm:text-xs text-[var(--text-subtle)] pb-1 px-4 select-none">
            <span className="hidden sm:inline">
              Keys 1–7 or tap in order on the beat · T theme · P pause
            </span>
            <span className="sm:hidden">Tap numbers in order on the beat</span>
          </p>
        </main>
      ) : activeMode === 'cross' && crossBoard ? (
        <main className="relative z-10 w-full h-[100dvh] flex flex-col justify-between overflow-hidden safe-pb">
          <CrossHud
            bonusActive={crossBonusActive}
            boardNumber={crossBoardNumber}
            boardsCleared={crossBoardsCleared}
            solvedCount={crossSolvedTiles}
            targetCount={crossBoard.size}
            remainingLinks={crossRemainingLinks}
            operation={crossBoard.operation}
            selectedValues={crossSelection
              .map((i) => crossBoard.values[i])
              .filter((v) => v !== undefined)}
            stats={stats}
            secondsLeft={secondsLeft}
            beeMood={beeMood}
            feedback={feedback}
            exampleText={getShowcaseCrossData(crossBoard.operation).exampleText}
            hintActive={crossHintPath !== null}
            onRequestHint={handleCrossRequestHint}
            theme={theme}
            onCycleTheme={cycleTheme}
            muted={muted}
            reducedMotion={reducedMotion}
            onToggleMute={toggleMute}
            onToggleReducedMotion={toggleReducedMotion}
            onPause={pauseGame}
          />

          <div className="flex-1 min-h-0 w-full flex items-center justify-center px-2 sm:px-6 pb-1">
            <div className="w-full max-w-[560px] h-full max-h-[600px] min-h-[280px] flex items-center justify-center">
              <CrossNumberArena
                ref={crossHiveRef}
                boardId={crossBoard.id}
                size={crossBoard.size}
                values={crossBoard.values}
                operation={crossBoard.operation}
                solvedLines={crossSolvedLines}
                targetCount={crossBoard.size}
                streak={stats.streak}
                hintPath={crossHintPath}
                theme={theme}
                disabled={gameState !== 'playing' || crossTransitioning}
                paused={gameState === 'paused' || gameState === 'gameover'}
                interactiveMode="play"
                reducedMotion={reducedMotion}
                getBeatPulse={getBeatPulse}
                onSelectionChange={handleCrossSelectionChange}
                onStepSound={handleCrossStepSound}
                onCommitLine={handleCrossCommitLine}
                className="w-full h-full"
              />
            </div>
          </div>

          <p className="w-full text-center text-[11px] sm:text-xs text-[var(--text-subtle)] pb-1 px-4 select-none">
            <span className="hidden sm:inline">
              Drag 3 touching tiles · Light the hive for a bonus round · H hint · P pause
            </span>
            <span className="sm:hidden">Drag 3 touching tiles · light the hive</span>
          </p>
        </main>
      ) : (
        <main className="relative z-10 w-full h-[100dvh] flex flex-col justify-between overflow-hidden safe-pb">
          <PlayHud
            phase={phase}
            currentBeat={currentBeat}
            countInBeat={countInBeat}
            question={question}
            stats={stats}
            secondsLeft={secondsLeft}
            phraseIndex={phraseIndex}
            totalPhrases={totalPhrases}
            activeTrackId={activeTrackInfo.id}
            activeTrackName={activeTrackInfo.name}
            activeBpm={activeTrackInfo.bpm}
            wasRandomTrack={activeTrackInfo.wasRandom}
            beeMood={beeMood}
            feedback={feedback}
            theme={theme}
            onCycleTheme={cycleTheme}
            muted={muted}
            reducedMotion={reducedMotion}
            onToggleMute={toggleMute}
            onToggleReducedMotion={toggleReducedMotion}
            onPause={pauseGame}
            getPhraseProgress={getPhraseProgress}
          />

          {/* Unified connected hex arena: 3 question tiles welded above 3/5/7 answer tiles */}
          <div className="flex-1 min-h-0 w-full flex items-center justify-center px-2 sm:px-6 pb-1">
            <div className="w-full max-w-[520px] h-full max-h-[610px] min-h-[280px] flex items-center justify-center">
              <HoneycombArena
                ref={playHiveRef}
                cellCount={roundRef.current.roundSettings.cellCount}
                choices={showPlayChoices ? question.choices : null}
                includeQuestionSlots
                questionSlots={playQuestionSlots}
                questionActiveSlot={playQuestionActiveSlot}
                questionMode={playQuestionMode}
                questionKey={
                  phase === 'countin'
                    ? `ci-${countInBeat}`
                    : question
                      ? `${phraseIndex}-${question.key}`
                      : 'idle'
                }
                isAnswerWindow={isAnswerWindow}
                outcome={phraseOutcome}
                tappedIndex={tappedIndex}
                revealCorrectIndex={revealCorrectIndex}
                streak={stats.streak}
                theme={theme}
                disabled={gameState !== 'playing' || phase !== 'phrase'}
                paused={gameState === 'paused' || gameState === 'gameover'}
                interactiveMode="play"
                reducedMotion={reducedMotion}
                getBeatPulse={getBeatPulse}
                getBeatFloat={getBeatFloat}
                onCellTap={handlePlayCellTap}
                className="w-full h-full"
              />
            </div>
          </div>

          <p className="w-full text-center text-[11px] sm:text-xs text-[var(--text-subtle)] pb-1 px-4 select-none">
            <span className="hidden sm:inline">
              Keys 1–{roundRef.current.roundSettings.cellCount} or tap · Equal credit on beat 4 &amp; 5 · T theme · P pause
            </span>
            <span className="sm:hidden">Equal credit on beat 4 &amp; 5</span>
          </p>
        </main>
      )}

      {gameState === 'paused' && (
        <PauseModal
          theme={theme}
          mode={activeMode}
          onResume={resumeGame}
          onRestart={() => launchRound({ unlockAudio: true })}
          onReturnTitle={returnToTitle}
        />
      )}

      {gameState === 'gameover' && summary && (
        <ResultsModal
          theme={theme}
          summary={summary}
          onReplay={() => launchRound({ unlockAudio: true })}
          onReturnTitle={returnToTitle}
        />
      )}
    </div>
  );
}
