import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Play,
  Shuffle,
  Sparkles,
  Square,
  Users,
  Volume2,
  VolumeX,
  Settings2,
  Music,
  Music2,
} from 'lucide-react';
import {
  CROSS_BOARD_CONFIG,
  CROSS_ROUND_SECONDS,
  getShowcaseCrossData,
} from '../game/cross';
import {
  SEQUENCE_ROUND_SECONDS,
  SEQUENCE_RULE_META,
  getShowcaseSequenceWave,
} from '../game/sequence';
import {
  TRAIL_ORDER_META,
  TRAIL_ROUND_SECONDS,
  getShowcaseTrailData,
} from '../game/trail';
import { computeTotalPhrases, phraseDurationSec } from '../game/rules';
import { generateQuestion } from '../game/questions';
import { themeIcons } from './themeIcons';
import { getTheme } from '../game/themes';
import {
  getLevelBpmRange,
  getModeSpecificTracks,
  getSharedTracksForLevel,
  getTrack,
  getTracksForLevel,
  isRandomTrack,
} from '../game/tracks';
import {
  CROSS_BOARD_SIZES,
  GAME_MODES,
  RANDOM_TRACK_ID,
  SEQUENCE_RULES,
  TRAIL_ORDERS,
  type CellCount,
  type GameMode,
  type GameSettings,
  type MathLevel,
  type Operation,
  type PersonalBestRecord,
  type ThemeId,
  type TrackId,
  type TrackSelection,
} from '../game/types';
import { CrossNumberArena, type CrossNumberArenaHandle } from './CrossNumberArena';
import { HoneycombArena, type HoneycombArenaHandle } from './HoneycombArena';
import { OrderTrailArena, type OrderTrailArenaHandle } from './OrderTrailArena';
import { SequenceArena, type SequenceArenaHandle } from './SequenceArena';
import { RoboBee } from './RoboBee';
import { useModeCarousel } from './useModeCarousel';
import { SettingsDrawer } from './SettingsDrawer';
import { Leaderboard } from './Leaderboard';
import { MATH_LEVELS, MODE_META } from './homeOptions';
import { TitleEmblem } from './TitleEmblem';

interface StartScreenProps {
  settings: GameSettings;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
  onSelectMode: (mode: GameMode) => void;
  onSelectLevel: (level: MathLevel) => void;
  onSelectTrack: (trackId: TrackSelection) => void;
  onStart: () => void;
  previewTrackId: TrackId | null;
  onTogglePreview: (trackId: TrackSelection) => void;
  muted: boolean;
  onToggleMute: () => void;
  reducedMotion: boolean;
  onToggleReducedMotion: () => void;
  theme: ThemeId;
  onCycleTheme: () => void;
  personalBest: PersonalBestRecord | null;
  onShowcaseTap: (cellIndex: number) => void;
  getBeatPulse: () => number;
  getBeatFloat: () => number;
  isStandalone: boolean;
  onDownloadOffline: () => void;
  downloadStatus: 'idle' | 'saving' | 'error';
}

const OPERATIONS: readonly { id: Operation; short: string; name: string }[] = [
  { id: 'add', short: '+', name: 'Add' },
  { id: 'sub', short: '−', name: 'Subtract' },
  { id: 'mul', short: '×', name: 'Multiply' },
  { id: 'div', short: '÷', name: 'Divide' },
  { id: 'mixed', short: 'Mix', name: 'Mixed' },
];

const CELL_COUNTS: readonly CellCount[] = [3, 5, 7];

export const StartScreen: React.FC<StartScreenProps> = ({
  settings,
  onUpdateSettings,
  onSelectMode,
  onSelectLevel,
  onSelectTrack,
  onStart,
  previewTrackId,
  onTogglePreview,
  muted,
  onToggleMute,
  reducedMotion,
  onToggleReducedMotion,
  theme,
  onCycleTheme,
  personalBest,
  onShowcaseTap,
  getBeatPulse,
  getBeatFloat,
  isStandalone,
  onDownloadOffline,
  downloadStatus,
}) => {
  const hiveRef = useRef<HoneycombArenaHandle | null>(null);
  const crossShowcaseRef = useRef<CrossNumberArenaHandle | null>(null);
  const sequenceShowcaseRef = useRef<SequenceArenaHandle | null>(null);
  const trailShowcaseRef = useRef<OrderTrailArenaHandle | null>(null);
  const prevThemeRef = useRef<ThemeId>(theme);
  const { track, slideStyle, prevMode, nextMode, events } = useModeCarousel(
    settings.mode, onSelectMode, reducedMotion
  );

  const themeDef = getTheme(theme);
  const ThemeIcon = themeIcons[theme];
  const isCross = settings.mode === 'cross';
  const isSequence = settings.mode === 'sequence';
  const isTrail = settings.mode === 'trail';
  const isRhythm = settings.mode === 'rhythm';
  const activeModeMeta = MODE_META[settings.mode];
  const activeTagline = isTrail
    ? TRAIL_ORDER_META[settings.trailOrder].tagline
    : activeModeMeta.tagline;

  useEffect(() => {
    if (prevThemeRef.current !== theme) {
      prevThemeRef.current = theme;
      hiveRef.current?.triggerThemePulse();
      crossShowcaseRef.current?.triggerThemePulse();
      sequenceShowcaseRef.current?.triggerThemePulse();
      trailShowcaseRef.current?.triggerThemePulse();
    }
  }, [theme]);

  const showcaseCross = useMemo(
    () => getShowcaseCrossData(settings.operation),
    [settings.operation]
  );
  const showcaseSequence = useMemo(
    () => getShowcaseSequenceWave(settings.sequenceRule),
    [settings.sequenceRule]
  );
  const showcaseTrail = useMemo(
    () => getShowcaseTrailData(settings.trailOrder),
    [settings.trailOrder]
  );
  const showcaseCrossLines = useMemo(
    () => [
      { indices: showcaseCross.primaryLine, op: showcaseCross.primaryOp },
      { indices: showcaseCross.secondaryLine, op: showcaseCross.secondaryOp },
    ],
    [showcaseCross]
  );
  const emptySolved = useMemo(() => [], []);

  const modeTracks = getModeSpecificTracks(settings.mode, settings.mathLevel);
  const sharedTracks = getSharedTracksForLevel(settings.mathLevel);
  const levelTracks = getTracksForLevel(settings.mathLevel, settings.mode);
  const selectedTrack = isRandomTrack(settings.trackId)
    ? null
    : (levelTracks.find((t) => t.id === settings.trackId) ?? null);
  const isRandom = selectedTrack === null;
  const selectValue: TrackSelection = selectedTrack ? selectedTrack.id : RANDOM_TRACK_ID;
  const bpmRange = getLevelBpmRange(settings.mathLevel, settings.mode);
  const previewTrack = previewTrackId ? getTrack(previewTrackId) : null;
  const isPreviewing = isRandom
    ? previewTrackId !== null
    : previewTrackId === selectedTrack.id;
  const minPhrases = computeTotalPhrases(bpmRange.min, 60);
  const maxPhrases = computeTotalPhrases(bpmRange.max, 60);
  const totalPhrases = selectedTrack
    ? computeTotalPhrases(selectedTrack.defaultBpm, 60)
    : maxPhrases;
  const roundSec = isCross
    ? CROSS_ROUND_SECONDS
    : isSequence
      ? SEQUENCE_ROUND_SECONDS
      : isTrail
        ? TRAIL_ROUND_SECONDS
        : selectedTrack
          ? Math.round(totalPhrases * phraseDurationSec(selectedTrack.defaultBpm))
          : 60;
  const questionsLabel = selectedTrack
    ? `${totalPhrases} questions`
    : minPhrases === maxPhrases
      ? `${minPhrases} questions`
      : `${minPhrases}–${maxPhrases} questions`;
  const crossTargetCount = CROSS_BOARD_CONFIG[settings.crossSize].targetCount;
  const [example, setExample] = useState(0);
  const [tap, setTap] = useState<number | null>(null);
  const { operation, cellCount, mathLevel } = settings;
  const sample = useMemo(
    () => generateQuestion({ id: example, operation, cellCount, mathLevel }),
    [example, operation, cellCount, mathLevel]
  );
  // A setting change creates a fresh question, so retire the previous answer immediately.
  useEffect(() => setTap(null), [sample]);

  useEffect(() => {
    if (tap === null) return;
    const timer = window.setTimeout(() => {
      if (tap === sample.correctIndex) setExample((n) => n + 1);
      setTap(null);
    }, 600);
    return () => window.clearTimeout(timer);
  }, [tap, sample]);

  const handleCellTap = (idx: number) => {
    if (tap !== null) return;
    hiveRef.current?.triggerTap(idx, idx === sample.correctIndex ? 'correct' : 'wrong');
    setTap(idx);
    onShowcaseTap(idx);
  };

  const desktopMedia = useMemo(
    () => window.matchMedia('(min-width: 960px) and (min-height: 560px)'),
    []
  );
  const [desktop, setDesktop] = useState(desktopMedia.matches);
  useEffect(() => {
    const resize = () => {
      setDesktop(desktopMedia.matches);
    };
    desktopMedia.addEventListener('change', resize);
    return () => desktopMedia.removeEventListener('change', resize);
  }, [desktopMedia]);

  const controls = (
    <section aria-label="Game setup" className="home-controls">
      <div role="group" aria-label="Game mode" className="grid grid-cols-2">
        {GAME_MODES.map((mode) => (
          <button
            key={mode}
            type="button"
            data-testid={`mode-tab-${mode}`}
            aria-pressed={mode === settings.mode}
            onClick={() => onSelectMode(mode)}
            className="h-10 font-arcade font-bold text-xs sm:text-[13px]"
          >
            {MODE_META[mode].label}
          </button>
        ))}
      </div>

      {/* Row 1: Operation (Beat Tap & Cross Link) OR Sequence Rule (Pulse Count) OR Order (Order Trail) */}
      {isSequence ? (
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold">Number rule</span>
          <div
            role="group"
            aria-label="Number rule"
            className="grid grid-cols-4"
          >
            {SEQUENCE_RULES.map((rule) => {
              const active = settings.sequenceRule === rule;
              return (
                <button
                  key={rule}
                  type="button"
                  data-testid={`rule-btn-${rule}`}
                  aria-label={`${SEQUENCE_RULE_META[rule].label} numbers`}
                  aria-pressed={active}
                  onClick={() => onUpdateSettings({ sequenceRule: rule })}
                  className="text-xs sm:text-sm font-arcade"
                >
                  {SEQUENCE_RULE_META[rule].short}
                </button>
              );
            })}
          </div>
        </div>
      ) : isTrail ? (
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold">Order</span>
          <div
            role="group"
            aria-label="Number order"
            className="grid grid-cols-2"
          >
            {TRAIL_ORDERS.map((ord) => {
              const active = settings.trailOrder === ord;
              return (
                <button
                  key={ord}
                  type="button"
                  data-testid={`trail-order-btn-${ord}`}
                  aria-label={`${TRAIL_ORDER_META[ord].label} order`}
                  aria-pressed={active}
                  onClick={() => onUpdateSettings({ trailOrder: ord })}
                  className="text-xs sm:text-sm font-arcade"
                >
                  {TRAIL_ORDER_META[ord].short}
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold">Operation</span>
          <div
            role="group"
            aria-label="Operation"
            className="grid grid-cols-5"
          >
            {OPERATIONS.map((op) => {
              const active = settings.operation === op.id;
              return (
                <button
                  key={op.id}
                  type="button"
                  aria-label={op.name}
                  aria-pressed={active}
                  onClick={() => onUpdateSettings({ operation: op.id })}
                  className={op.id === 'mixed' ? 'text-sm' : 'text-xl'}
                >
                  {op.short}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Row 2: Level & Tiles/Board */}
      <div className={isSequence ? 'grid grid-cols-1 gap-2.5' : 'grid grid-cols-2 gap-2.5'}>
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold">{isSequence ? 'Beat speed' : 'Level'}</span>
          <div
            role="group"
            aria-label="Level"
            className="grid grid-cols-3"
          >
            {MATH_LEVELS.map((lvl) => {
              const active = settings.mathLevel === lvl.id;
              return (
                <button
                  key={lvl.id}
                  type="button"
                  aria-label={`${lvl.label} level`}
                  aria-pressed={active}
                  onClick={() => onSelectLevel(lvl.id)}
                  className="text-xs"
                >
                  {lvl.label}
                </button>
              );
            })}
          </div>
        </div>

        {isCross || isTrail ? (
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold">Board</span>
            <div
              role="group"
              aria-label="Board size"
              className="grid grid-cols-3"
            >
              {CROSS_BOARD_SIZES.map((sz) => {
                const active = settings.crossSize === sz;
                return (
                  <button
                    key={sz}
                    type="button"
                    aria-label={`${sz} tile board`}
                    aria-pressed={active}
                    onClick={() => onUpdateSettings({ crossSize: sz })}
                    className="font-arcade text-sm"
                  >
                    {sz}
                  </button>
                );
              })}
            </div>
          </div>
        ) : isRhythm ? (
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold">Tiles</span>
            <div
              role="group"
              aria-label="Tiles"
              className="grid grid-cols-3"
            >
              {CELL_COUNTS.map((count) => {
                const active = settings.cellCount === count;
                return (
                  <button
                    key={count}
                    type="button"
                    aria-label={`${count} tiles`}
                    aria-pressed={active}
                    onClick={() => onUpdateSettings({ cellCount: count })}
                    className="font-arcade text-sm"
                  >
                    {count}
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>

      {/* Row 3: Level-matched Track dropdown (defaults to Random) + Preview toggle */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="track-select" className="text-xs font-semibold">
            Track
          </label>
          {isRandom && previewTrack && (
            <span
              data-testid="preview-track-name"
              className="text-xs font-semibold text-[var(--accent-secondary)] truncate"
            >
              Playing {previewTrack.name}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            {isRandom && (
              <Shuffle
                className="w-4 h-4 text-[var(--accent-secondary)] pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
            )}
            <select
              id="track-select"
              data-testid="track-select"
              data-random={isRandom ? 'true' : 'false'}
              data-bpm={
                selectedTrack
                  ? selectedTrack.defaultBpm
                  : `${bpmRange.min}-${bpmRange.max}`
              }
              aria-label="Music track"
              value={selectValue}
              onChange={(e) => onSelectTrack(e.target.value as TrackSelection)}
              className={`reef-select w-full h-11 rounded-xl ${
                isRandom ? 'pl-9' : 'pl-3.5'
              } pr-9 text-sm font-bold truncate tabular-nums`}
            >
              <option value={RANDOM_TRACK_ID}>
                Random track · {bpmRange.min}–{bpmRange.max} BPM
              </option>
              {modeTracks.length > 0 && (
                <optgroup label={`${activeModeMeta.label} tracks`}>
                  {modeTracks.map((track) => (
                    <option key={track.id} value={track.id}>
                      {track.name} · {track.defaultBpm} BPM
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="Classic tracks">
                {sharedTracks.map((track) => (
                  <option key={track.id} value={track.id}>
                    {track.name} · {track.defaultBpm} BPM
                  </option>
                ))}
              </optgroup>
            </select>
            <ChevronDown
              className="w-4 h-4 text-[var(--accent-secondary)] pointer-events-none absolute right-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
          </div>

          <button
            type="button"
            data-testid="track-preview-btn"
            onClick={() => onTogglePreview(selectValue)}
            aria-label={
              isPreviewing
                ? `Stop preview of ${previewTrack?.name ?? 'track'}`
                : isRandom
                  ? 'Preview a random track'
                  : `Preview ${selectedTrack.name}`
            }
            aria-pressed={isPreviewing}
            className="w-11 h-11 inline-flex items-center justify-center shrink-0"
          >
            {isPreviewing ? (
              <Square className="w-4 h-4 fill-current" aria-hidden="true" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 text-xs">
        <button
          type="button"
          data-testid="theme-toggle-btn"
          data-theme={theme}
          onClick={onCycleTheme}
          aria-label={`Change theme (current: ${themeDef.name})`}
          title={`Theme: ${themeDef.name} (T)`}
          className="home-util"
        >
          <ThemeIcon
            className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[var(--accent-secondary)]"
            aria-hidden="true"
          />
          <span className="truncate">{themeDef.name}</span>
        </button>
        <button
          type="button"
          onClick={onToggleReducedMotion}
          aria-label={reducedMotion ? 'Turn animations on' : 'Reduce motion'}
          aria-pressed={reducedMotion}
          title={reducedMotion ? 'Reduced motion: on' : 'Reduce motion'}
          className="home-util"
        >
          <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="truncate">{reducedMotion ? 'Calm on' : 'Calm'}</span>
        </button>
        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? 'Unmute sound' : 'Mute sound'}
          aria-pressed={muted}
          title={muted ? 'Unmute (M)' : 'Mute (M)'}
          className="home-util"
        >
          {muted ? (
            <VolumeX className="w-4 h-4" aria-hidden="true" />
          ) : (
            <Volume2 className="w-4 h-4" aria-hidden="true" />
          )}
          {muted ? 'Muted' : 'Sound'}
        </button>
      </div>
      <div className="home-details text-xs text-[var(--text-muted)]">
        <span>{roundSec}s · {activeModeMeta.label}</span>
        {personalBest ? (
          <span data-testid="personal-best" className="tabular-nums truncate">
            {isCross
              ? `Best ${personalBest.score} · ${personalBest.correct} solved · Chain ${personalBest.bestStreak}`
              : isSequence
                ? `Best ${personalBest.score} · ${personalBest.correct} hit · Streak ${personalBest.bestStreak}`
                : isTrail
                  ? `Best ${personalBest.score} · ${personalBest.correct} tiles · Chain ${personalBest.bestStreak}`
                  : `Best ${personalBest.score} · ${personalBest.accuracy}% · Streak ${personalBest.bestStreak}`}
          </span>
        ) : (
          <span data-testid="round-hint" className="truncate">
            {isCross
              ? `e.g. ${showcaseCross.exampleText} · Solve all ${crossTargetCount}`
              : isSequence
                ? `${SEQUENCE_RULE_META[settings.sequenceRule].sample} · Keys 1–7 or tap`
                : isTrail
                  ? `${TRAIL_ORDER_META[settings.trailOrder].sample} · ${crossTargetCount} tiles per hive`
                  : settings.mathLevel === 'beginner' && settings.operation === 'add'
                    ? `Sums to 20 · ${questionsLabel}`
                    : questionsLabel}
          </span>
        )}

        {!isStandalone && (
          <button
            type="button"
            onClick={onDownloadOffline}
            disabled={downloadStatus === 'saving'}
            className="home-download inline-flex items-center gap-1.5 font-semibold"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            {downloadStatus === 'saving'
              ? 'Saving…'
              : downloadStatus === 'error'
                ? 'Retry download'
                : 'Download offline game'}
          </button>
        )}
      </div>
    </section>
  );

  return (
    <main className="home" data-desktop={desktop}>
      <section aria-label="Game mode preview" className="home-preview">
        <TitleEmblem theme={theme} className="home-title" />
        <Leaderboard />
        <div className="home-stage" {...events}>
          <div aria-hidden="true" className="home-orbit" />
          <div
            ref={track}
            data-testid="mode-carousel"
            data-mode={settings.mode}
            aria-roledescription="carousel"
            aria-label="Swipe sideways to choose a game mode"
            className="relative w-full h-full select-none"
          >
            {/* Slide 1: Beat Tap (rhythm mode) */}
            <div
              aria-hidden={!isRhythm}
              inert={!isRhythm}
              data-testid="mode-slide-rhythm"
              style={slideStyle('rhythm')}
              className="absolute inset-0 flex items-center justify-center"
            >
              <HoneycombArena
                ref={hiveRef}
                cellCount={settings.cellCount}
                choices={sample.choices}
                includeQuestionSlots
                questionSlots={[String(sample.a), sample.symbol, String(sample.b)]}
                questionMode="showcase"
                isAnswerWindow={false}
                outcome={tap === null ? 'pending' : tap === sample.correctIndex ? 'correct' : 'wrong'}
                tappedIndex={tap}
                revealCorrectIndex={null}
                theme={theme}
                interactiveMode="showcase"
                paused={!isRhythm}
                reducedMotion={reducedMotion}
                getBeatPulse={getBeatPulse}
                getBeatFloat={getBeatFloat}
                onCellTap={handleCellTap}
                className="w-full h-full"
              />
            </div>

            {/* Slide 2: Cross Link (drag cross-number puzzle mode) */}
            <div
              aria-hidden={!isCross}
              inert={!isCross}
              data-testid="mode-slide-cross"
              style={slideStyle('cross')}
              className="absolute inset-0 flex items-center justify-center"
            >
              <CrossNumberArena
                ref={crossShowcaseRef}
                boardId={0}
                size={10}
                values={showcaseCross.values}
                operation={settings.operation}
                solvedLines={emptySolved}
                targetCount={2}
                streak={2}
                theme={theme}
                interactiveMode="showcase"
                showcaseLines={showcaseCrossLines}
                paused={!isCross}
                reducedMotion={reducedMotion}
                getBeatPulse={getBeatPulse}
                className="w-full h-full"
              />
            </div>

            {/* Slide 3: Pulse Count (beat-following number order prism hive) */}
            <div
              aria-hidden={!isSequence}
              inert={!isSequence}
              data-testid="mode-slide-sequence"
              style={slideStyle('sequence')}
              className="absolute inset-0 flex items-center justify-center"
            >
              <SequenceArena
                ref={sequenceShowcaseRef}
                waveNumber={1}
                rule={settings.sequenceRule}
                tiles={showcaseSequence.tiles}
                litOrder={emptySolved}
                streak={3}
                theme={theme}
                interactiveMode="showcase"
                paused={!isSequence}
                reducedMotion={reducedMotion}
                getBeatPulse={getBeatPulse}
                getBeatFloat={getBeatFloat}
                className="w-full h-full"
              />
            </div>

            {/* Slide 4: Order Trail (drag numbers in ascending/descending order across hive) */}
            <div
              aria-hidden={!isTrail}
              inert={!isTrail}
              data-testid="mode-slide-trail"
              style={slideStyle('trail')}
              className="absolute inset-0 flex items-center justify-center"
            >
              <OrderTrailArena
                ref={trailShowcaseRef}
                boardId={0}
                size={10}
                order={settings.trailOrder}
                values={showcaseTrail.values}
                lockedPath={emptySolved}
                showcasePath={showcaseTrail.solutionPath}
                streak={2}
                theme={theme}
                interactiveMode="showcase"
                paused={!isTrail}
                reducedMotion={reducedMotion}
                getBeatPulse={getBeatPulse}
                className="w-full h-full"
              />
            </div>
          </div>

          <Music className="home-note" aria-hidden="true" />
          <Music2 className="home-note" aria-hidden="true" />
          <div className="home-mascot" aria-hidden="true">
            <RoboBee
              mood={previewTrackId || tap === sample.correctIndex ? 'happy' : 'idle'}
              streak={previewTrackId ? 3 : 0}
              size={72}
              theme={theme}
            />
          </div>
        </div>
        <div className="home-mode" {...events}>
          <button
            type="button"
            data-testid="mode-prev-btn"
            onClick={() => onSelectMode(prevMode)}
            aria-label={`Previous game mode: ${MODE_META[prevMode].label}`}
            className="home-mode-arrow"
          >
            <ChevronLeft size={26} strokeWidth={3} aria-hidden="true" />
          </button>
          <div aria-live="polite">
            <h1 className="font-arcade">{activeModeMeta.label}</h1>
            <p data-testid="mode-tagline">{activeTagline}</p>
            <div className="home-dots" role="tablist" aria-label="Game modes">
              {GAME_MODES.map((m) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={m === settings.mode}
                  aria-current={m === settings.mode ? 'true' : undefined}
                  aria-label={MODE_META[m].label}
                  onClick={() => onSelectMode(m)}
                  className="home-dot"
                />
              ))}
            </div>
          </div>
          <button
            type="button"
            data-testid="mode-next-btn"
            onClick={() => onSelectMode(nextMode)}
            aria-label={`Next game mode: ${MODE_META[nextMode].label}`}
            className="home-mode-arrow"
          >
            <ChevronRight size={26} strokeWidth={3} aria-hidden="true" />
          </button>
        </div>
        <div className="home-start-row" data-coop={isCross ? 'true' : undefined}>
          <button
            type="button"
            data-start="true"
            onClick={onStart}
            className="home-start hive-cta font-arcade"
            aria-keyshortcuts="Enter Space"
          >
            <Play className="fill-current" aria-hidden="true" />
            Start
          </button>
          {isCross && (
            <a
              className="home-coop hive-btn-secondary"
              href={`?mode=cross&coop=1&size=${settings.crossSize}&op=${settings.operation}&level=${settings.mathLevel}`}
              title="Play with a friend"
              aria-label="Play with a friend"
              onKeyDown={event => {
                // The global Start shortcut must not intercept this link.
                if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
              }}
            >
              <Users size={21} strokeWidth={2.3} aria-hidden="true" focusable="false" />
            </a>
          )}
        </div>
      </section>
      {desktop ? (
        <aside className="home-settings">
          <h2 className="font-arcade"><Settings2 aria-hidden="true" /> Settings</h2>
          {controls}
        </aside>
      ) : (
        <SettingsDrawer reducedMotion={reducedMotion}>{controls}</SettingsDrawer>
      )}
    </main>
  );
};
