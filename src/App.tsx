import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HoneycombArena, type HoneycombArenaHandle } from './components/HoneycombArena';
import { PauseModal, ResultsModal } from './components/Overlays';
import { PlayHud } from './components/PlayHud';
import { SpaceBackdrop } from './components/SpaceBackdrop';
import { StartScreen } from './components/StartScreen';
import { BeatHiveAudioEngine, type ScheduledRoundTiming } from './game/audio';
import { canonicalQuestionKey, generateQuestion } from './game/questions';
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
  RANDOM_TRACK_ID,
  type BeeMood,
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

const RECENT_HISTORY_LIMIT = 14;

export default function App() {
  const initialPrefs = useMemo(() => loadPreferences(), []);
  const isStandalone = useMemo(
    () =>
      typeof window !== 'undefined' &&
      (Boolean(window.__TIDE_CHIME_STANDALONE__) || window.location.protocol === 'file:'),
    []
  );

  const [gameState, setGameState] = useState<GameState>('title');
  const [settings, setSettings] = useState<GameSettings>(initialPrefs.settings);
  const [muted, setMuted] = useState<boolean>(initialPrefs.muted);
  const [reducedMotion, setReducedMotion] = useState<boolean>(initialPrefs.reducedMotion);
  const [theme, setTheme] = useState<ThemeId>(initialPrefs.theme);
  const [previewTrackId, setPreviewTrackId] = useState<TrackId | null>(null);
  const [personalBest, setPersonalBest] = useState<PersonalBestRecord | null>(() =>
    getPersonalBest(initialPrefs.settings)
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
  const gameStateRef = useRef<GameState>(gameState);
  gameStateRef.current = gameState;
  const settingsRef = useRef<GameSettings>(settings);
  settingsRef.current = settings;
  const themeRef = useRef<ThemeId>(theme);
  themeRef.current = theme;
  const previewTrackRef = useRef<TrackId | null>(previewTrackId);
  previewTrackRef.current = previewTrackId;

  const recentCanonHistoryRef = useRef<string[]>([]);
  const lastRandomTrackRef = useRef<TrackId | null>(null);
  const lastPreviewTrackRef = useRef<TrackId | null>(null);

  const initialResolvedTrack = isRandomTrack(initialPrefs.settings.trackId)
    ? getDefaultTrackForLevel(initialPrefs.settings.mathLevel)
    : getTrack(initialPrefs.settings.trackId);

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
      operation: initialPrefs.settings.operation,
      mathLevel: initialPrefs.settings.mathLevel,
      cellCount: initialPrefs.settings.cellCount,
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
  }, [theme]);

  // Persist user preferences & refresh personal best for current configuration
  useEffect(() => {
    savePreferences({ muted, reducedMotion, theme, settings });
    setPersonalBest(getPersonalBest(settings));
  }, [muted, reducedMotion, theme, settings]);

  // Cleanup audio on unmount
  useEffect(() => {
    return () => {
      audioRef.current?.stop();
    };
  }, []);

  const updateSettings = useCallback((patch: Partial<GameSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleSelectLevel = useCallback((mathLevel: MathLevel) => {
    if (settingsRef.current.mathLevel === mathLevel) return;
    const fallback = getDefaultTrackForLevel(mathLevel);
    setSettings((prev) => ({
      ...prev,
      mathLevel,
      trackId: RANDOM_TRACK_ID,
      bpm: fallback.defaultBpm,
    }));
    if (previewTrackRef.current) {
      const picked = pickRandomTrack(mathLevel, { excludeTrackId: lastPreviewTrackRef.current });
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
        bpm: getDefaultTrackForLevel(prev.mathLevel).defaultBpm,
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

  const finishRound = useCallback(() => {
    const rd = roundRef.current;
    const audio = audioRef.current!;
    audio.stop();
    audio.playFanfare();

    const prevBest = getPersonalBest(rd.roundSettings);
    const computed = summarizeRound(rd.stats, rd.totalPhrases, rd.roundSettings, prevBest);
    const { isNewConfigBest } = recordRoundBest(rd.roundSettings, {
      score: computed.score,
      accuracy: computed.accuracy,
      bestStreak: computed.bestStreak,
      correct: computed.correct,
      updatedAt: Date.now(),
    });
    computed.isNewBest = isNewConfigBest;

    setPersonalBest(getPersonalBest(rd.roundSettings));
    setSummary(computed);
    setPhase('idle');
    setCurrentBeat(0);
    setGameState('gameover');
    document.body.dataset.state = 'gameover';
  }, []);

  const launchRound = useCallback((options?: { startPhraseIndex?: number; unlockAudio?: boolean; resume?: boolean }) => {
    const audio = audioRef.current!;
    const rd = roundRef.current;
    const isResume = Boolean(options?.resume);
    let activeSettings: ResolvedRoundSettings;
    if (isResume) {
      activeSettings = rd.roundSettings;
    } else {
      const cur = settingsRef.current;
      const { track, wasRandom } = resolveTrackForRound(cur.mathLevel, cur.trackId, {
        excludeTrackId: isRandomTrack(cur.trackId) ? lastRandomTrackRef.current : null,
      });
      if (wasRandom) {
        lastRandomTrackRef.current = track.id;
      }
      activeSettings = {
        operation: cur.operation,
        mathLevel: cur.mathLevel,
        cellCount: cur.cellCount,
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
    const override = readOptionalPhraseOverride();
    const total = isResume
      ? rd.totalPhrases
      : override ?? computeTotalPhrases(activeSettings.bpm, 60);
    const startIdx = isResume ? Math.max(0, options?.startPhraseIndex ?? rd.resumePhraseIndex) : 0;

    if (isResume && startIdx >= total) {
      finishRound();
      return;
    }

    setPreviewTrackId(null);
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
  }, [finishRound]);

  const pauseGame = useCallback(() => {
    if (gameStateRef.current !== 'playing') return;
    const rd = roundRef.current;
    // Save where to resume: if current phrase is already answered, resume on next phrase
    if (rd.inCountIn || rd.activePhraseIndex < 0) {
      rd.resumePhraseIndex = Math.max(0, rd.timing?.startPhraseIndex ?? 0);
    } else if (rd.committed.has(rd.activePhraseIndex)) {
      rd.resumePhraseIndex = rd.activePhraseIndex + 1;
    } else {
      rd.resumePhraseIndex = rd.activePhraseIndex;
    }

    audioRef.current?.suspend();
    document.body.dataset.state = 'paused';
    setGameState('paused');
  }, []);

  const resumeGame = useCallback(() => {
    if (gameStateRef.current !== 'paused') return;
    launchRound({ resume: true, unlockAudio: true });
  }, [launchRound]);

  const returnToTitle = useCallback(() => {
    audioRef.current?.stop();
    setPreviewTrackId(null);
    setPhase('idle');
    setCurrentBeat(0);
    setSummary(null);
    setFeedback(null);
    playHiveRef.current?.resetChain();
    document.body.dataset.state = 'title';
    setGameState('title');
  }, []);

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

  // Global keyboard bindings: 1–7 answer, Enter/Space start/replay, P/Esc pause, M mute
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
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

      if (state === 'playing' && !e.repeat && key >= '1' && key <= '7') {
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
  }, [cycleTheme, handlePlayCellTap, launchRound, pauseGame, resumeGame, toggleMute]);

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
        theme={theme}
        reducedMotion={reducedMotion}
        paused={gameState === 'paused' || gameState === 'gameover'}
      />

      {gameState === 'title' ? (
        <StartScreen
          settings={settings}
          onUpdateSettings={updateSettings}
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
