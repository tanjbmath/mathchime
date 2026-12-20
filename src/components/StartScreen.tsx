import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Flame,
  MoonStar,
  Play,
  Shuffle,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  Waves,
  Settings2,
  X,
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
import { computeTotalPhrases, phraseDurationSec } from '../game/rules';
import { generateQuestion } from '../game/questions';
import { getTheme } from '../game/themes';
import {
  getLevelBpmRange,
  getTrack,
  getTracksForLevel,
  isRandomTrack,
} from '../game/tracks';
import {
  CROSS_BOARD_SIZES,
  GAME_MODES,
  RANDOM_TRACK_ID,
  SEQUENCE_RULES,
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
import { SequenceArena, type SequenceArenaHandle } from './SequenceArena';
import { RoboBee } from './RoboBee';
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

const MATH_LEVELS: readonly { id: MathLevel; label: string }[] = [
  { id: 'beginner', label: 'Basic' },
  { id: 'standard', label: 'Mid' },
  { id: 'challenge', label: 'Hard' },
];

const CELL_COUNTS: readonly CellCount[] = [3, 5, 7];

const MODE_META: Record<GameMode, { label: string; tagline: string }> = {
  rhythm: {
    label: 'Beat Tap',
    tagline: 'Tap the answer on beat 4 or 5',
  },
  cross: {
    label: 'Cross Link',
    tagline: 'Link 3 touching tiles to make an equation',
  },
  sequence: {
    label: 'Pulse Count',
    tagline: 'Tap numbers in order on the beat',
  },
};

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
  const carouselRef = useRef<HTMLDivElement | null>(null);
  const prevThemeRef = useRef<ThemeId>(theme);
  const didMountCarouselRef = useRef(false);
  const programmaticUntilRef = useRef(0);
  const scrollTimerRef = useRef<number | null>(null);
  const swipeDragRef = useRef<{ id: number; x: number; y: number; dragging: boolean } | null>(null);

  const themeDef = getTheme(theme);
  const ThemeIcon = theme === 'ember' ? Flame : theme === 'aurora' ? MoonStar : Waves;
  const isCross = settings.mode === 'cross';
  const isSequence = settings.mode === 'sequence';
  const isRhythm = settings.mode === 'rhythm';
  const modeIndex = GAME_MODES.indexOf(settings.mode);
  const prevMode = GAME_MODES[(modeIndex - 1 + GAME_MODES.length) % GAME_MODES.length];
  const nextMode = GAME_MODES[(modeIndex + 1) % GAME_MODES.length];
  const activeModeMeta = MODE_META[settings.mode];

  useEffect(() => {
    if (prevThemeRef.current !== theme) {
      prevThemeRef.current = theme;
      hiveRef.current?.triggerThemePulse();
      crossShowcaseRef.current?.triggerThemePulse();
      sequenceShowcaseRef.current?.triggerThemePulse();
    }
  }, [theme]);

  // Keep the horizontal scroll-snap track synced when settings.mode changes externally
  const scrollToMode = useCallback((mode: GameMode, behavior: ScrollBehavior) => {
    const el = carouselRef.current;
    if (!el || el.clientWidth <= 0) return;
    const targetLeft = GAME_MODES.indexOf(mode) * el.clientWidth;
    if (Math.abs(el.scrollLeft - targetLeft) < 2) return;
    programmaticUntilRef.current = performance.now() + (behavior === 'smooth' ? 420 : 80);
    el.scrollTo({ left: targetLeft, behavior });
  }, []);

  useEffect(() => {
    const behavior: ScrollBehavior =
      !didMountCarouselRef.current || reducedMotion ? 'auto' : 'smooth';
    didMountCarouselRef.current = true;
    scrollToMode(settings.mode, behavior);
  }, [settings.mode, reducedMotion, scrollToMode]);

  // Keep active slide snapped cleanly when the viewport resizes
  useEffect(() => {
    const el = carouselRef.current;
    if (!el) return;
    const onResize = () => scrollToMode(settings.mode, 'auto');
    const ro = new ResizeObserver(onResize);
    ro.observe(el);
    return () => {
      ro.disconnect();
      if (scrollTimerRef.current !== null) window.clearTimeout(scrollTimerRef.current);
    };
  }, [settings.mode, scrollToMode]);

  const handleCarouselScroll = () => {
    const el = carouselRef.current;
    if (!el || el.clientWidth <= 0) return;
    if (swipeDragRef.current?.dragging || performance.now() < programmaticUntilRef.current) return;
    if (scrollTimerRef.current !== null) window.clearTimeout(scrollTimerRef.current);
    scrollTimerRef.current = window.setTimeout(() => {
      const node = carouselRef.current;
      if (!node || node.clientWidth <= 0) return;
      const idx = Math.max(
        0,
        Math.min(GAME_MODES.length - 1, Math.round(node.scrollLeft / node.clientWidth))
      );
      const nextMode = GAME_MODES[idx];
      if (nextMode !== settings.mode) {
        onSelectMode(nextMode);
      }
    }, 90);
  };

  // Capture only horizontal drags so taps still reach the preview buttons.
  // A single gesture advances one mode, including across the ends of the list.
  const handleCarouselPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!e.isPrimary || e.button !== 0) return;
    swipeDragRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY, dragging: false };
  };

  const handleCarouselPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = swipeDragRef.current;
    if (!drag || drag.id !== e.pointerId) return;
    const el = e.currentTarget;
    const dx = e.clientX - drag.x;
    if (!drag.dragging) {
      if (Math.abs(dx) < 9 || Math.abs(dx) < Math.abs(e.clientY - drag.y) * 1.25) return;
      drag.dragging = true;
      if (scrollTimerRef.current !== null) window.clearTimeout(scrollTimerRef.current);
      el.setPointerCapture(e.pointerId);
      el.style.scrollSnapType = 'none';
    }
    el.scrollLeft = modeIndex * el.clientWidth - dx;
  };

  const finishSwipe = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.type === 'lostpointercapture' && e.target !== e.currentTarget) return;
    const drag = swipeDragRef.current;
    if (!drag || drag.id !== e.pointerId) return;
    swipeDragRef.current = null;
    if (!drag.dragging) return;
    e.currentTarget.style.scrollSnapType = '';
    const dx = e.clientX - drag.x;
    if (e.type === 'pointerup' && Math.abs(dx) >= 40) {
      onSelectMode(dx < 0 ? nextMode : prevMode);
    } else {
      scrollToMode(settings.mode, reducedMotion ? 'auto' : 'smooth');
    }
  };

  const showcaseCross = useMemo(
    () => getShowcaseCrossData(settings.operation),
    [settings.operation]
  );
  const showcaseSequence = useMemo(
    () => getShowcaseSequenceWave(settings.sequenceRule),
    [settings.sequenceRule]
  );
  const showcaseCrossLines = useMemo(
    () => [
      { indices: showcaseCross.primaryLine, op: showcaseCross.primaryOp },
      { indices: showcaseCross.secondaryLine, op: showcaseCross.secondaryOp },
    ],
    [showcaseCross]
  );
  const emptySolved = useMemo(() => [], []);

  const levelTracks = getTracksForLevel(settings.mathLevel);
  const selectedTrack = isRandomTrack(settings.trackId)
    ? null
    : (levelTracks.find((t) => t.id === settings.trackId) ?? null);
  const isRandom = selectedTrack === null;
  const selectValue: TrackSelection = selectedTrack ? selectedTrack.id : RANDOM_TRACK_ID;
  const bpmRange = getLevelBpmRange(settings.mathLevel);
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
  const sheet = useRef<HTMLDialogElement>(null);
  const [expanded, setExpanded] = useState(false);
  const dragOrigin = useRef<number | null>(null);
  const dragged = useRef(false);

  useEffect(() => {
    const resize = () => {
      setDesktop(desktopMedia.matches);
      setExpanded(false);
    };
    desktopMedia.addEventListener('change', resize);
    return () => desktopMedia.removeEventListener('change', resize);
  }, [desktopMedia]);

  // Keep the rest of the page interactive until the player commits to opening the sheet.
  const gripEvents = {
    onPointerDown(e: React.PointerEvent<HTMLButtonElement>) {
      if (!e.isPrimary || e.button !== 0) return;
      dragOrigin.current = e.clientY;
      dragged.current = false;
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove(e: React.PointerEvent<HTMLButtonElement>) {
      const dialog = sheet.current;
      if (!dialog || dragOrigin.current === null || !e.isPrimary) return;
      const dy = e.clientY - dragOrigin.current;
      if (Math.abs(dy) < 5 && !dragged.current) return;
      dragged.current = true;
      dialog.dataset.dragging = 'true';
      dialog.style.transform = expanded
        ? `translateY(${Math.max(0, dy)}px)`
        : `translateY(max(0px, calc(100% - ${Math.max(0, -dy) + e.currentTarget.offsetHeight}px)))`;
    },
    onLostPointerCapture() {
      const dialog = sheet.current;
      dragOrigin.current = null;
      if (!dialog) return;
      delete dialog.dataset.dragging;
      dialog.style.transform = '';
    },
    onPointerUp(e: React.PointerEvent<HTMLButtonElement>) {
      if (dragOrigin.current === null || !e.isPrimary || !dragged.current) return;
      const dy = e.clientY - dragOrigin.current;
      if (expanded && dy > 35) sheet.current?.close();
      if (!expanded && dy < -24) sheet.current?.showModal();
      setExpanded(!!sheet.current?.open);
    },
    onClick(e: React.MouseEvent<HTMLButtonElement>) {
      if (dragged.current && e.detail) return;
      if (expanded) sheet.current?.close();
      else sheet.current?.showModal();
      setExpanded(!!sheet.current?.open);
    },
  };

  const controls = (
    <section aria-label="Game setup" className="home-controls">
      <div role="group" aria-label="Game mode" className="grid grid-cols-3">
        {GAME_MODES.map((mode) => (
          <button
            key={mode}
            type="button"
            data-testid={`mode-tab-${mode}`}
            aria-pressed={mode === settings.mode}
            onClick={() => onSelectMode(mode)}
            className="h-11 font-arcade font-bold text-xs sm:text-[13px]"
          >
            {MODE_META[mode].label}
          </button>
        ))}
      </div>

      {/* Row 1: Operation (Beat Tap & Cross Link) OR Sequence Rule (Pulse Count) */}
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

        {isCross ? (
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
              {levelTracks.map((track) => (
                <option key={track.id} value={track.id}>
                  {track.name} · {track.defaultBpm} BPM
                </option>
              ))}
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
                : `Best ${personalBest.score} · ${personalBest.accuracy}% · Streak ${personalBest.bestStreak}`}
          </span>
        ) : (
          <span data-testid="round-hint" className="truncate">
            {isCross
              ? `e.g. ${showcaseCross.exampleText} · Solve all ${crossTargetCount}`
              : isSequence
                ? `${SEQUENCE_RULE_META[settings.sequenceRule].sample} · Keys 1–7 or tap`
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
        <div className="home-stage">
          <div aria-hidden="true" className="home-orbit" />
          <div
            ref={carouselRef}
            data-testid="mode-carousel"
            data-mode={settings.mode}
            onScroll={handleCarouselScroll}
            onPointerDown={handleCarouselPointerDown}
            onPointerMove={handleCarouselPointerMove}
            onPointerUp={finishSwipe}
            onPointerCancel={finishSwipe}
            onLostPointerCapture={finishSwipe}
            aria-roledescription="carousel"
            aria-label="Swipe sideways to choose a game mode"
            className="w-full h-full overflow-x-auto touch-pan-y overscroll-x-contain snap-x snap-mandatory no-scrollbar flex items-stretch select-none"
          >
            {/* Slide 1: Beat Tap (rhythm mode) */}
            <div
              aria-hidden={!isRhythm}
              inert={!isRhythm}
              data-testid="mode-slide-rhythm"
              className="w-full shrink-0 snap-center snap-always flex items-center justify-center"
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
              className="w-full shrink-0 snap-center snap-always flex items-center justify-center"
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
              className="w-full shrink-0 snap-center snap-always flex items-center justify-center"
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
        <div className="home-mode">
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
            <p data-testid="mode-tagline">{activeModeMeta.tagline}</p>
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
      </section>
      {desktop ? (
        <aside className="home-settings">
          <h2 className="font-arcade"><Settings2 aria-hidden="true" /> Settings</h2>
          {controls}
        </aside>
      ) : (
        <>
          <button
            type="button"
            className="home-grip home-opener"
            data-testid="settings-toggle"
            aria-expanded={expanded}
            aria-controls="game-settings"
            aria-haspopup="dialog"
            {...gripEvents}
          >
            <span className="home-handle" />
            <span><Settings2 size={16} aria-hidden="true" /> Settings</span>
          </button>
          <dialog
            ref={sheet}
            id="game-settings"
            className="home-settings"
            aria-labelledby="game-settings-title"
            onClose={() => setExpanded(false)}
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              if (e.target === e.currentTarget && (e.clientY < rect.top || e.clientX < rect.left || e.clientX > rect.right)) {
                e.currentTarget.close();
              }
            }}
          >
            <header>
              <button type="button" className="home-grip" aria-label="Collapse settings" {...gripEvents}>
                <span className="home-handle" />
                <span className="font-arcade" id="game-settings-title">Settings</span>
              </button>
              <button type="button" className="home-close" aria-label="Close settings" onClick={() => sheet.current?.close()}>
                <X size={18} strokeWidth={3} aria-hidden="true" />
              </button>
            </header>
            {controls}
          </dialog>
        </>
      )}
    </main>
  );
};
