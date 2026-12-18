import React, { useEffect, useRef } from 'react';
import {
  ChevronDown,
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
} from 'lucide-react';
import { computeTotalPhrases, phraseDurationSec } from '../game/rules';
import { getTheme } from '../game/themes';
import {
  getLevelBpmRange,
  getTrack,
  getTracksForLevel,
  isRandomTrack,
} from '../game/tracks';
import {
  RANDOM_TRACK_ID,
  type CellCount,
  type GameSettings,
  type MathLevel,
  type Operation,
  type PersonalBestRecord,
  type ThemeId,
  type TrackId,
  type TrackSelection,
} from '../game/types';
import { HoneycombArena, type HoneycombArenaHandle } from './HoneycombArena';
import { RoboBee } from './RoboBee';
import { TitleEmblem } from './TitleEmblem';

interface StartScreenProps {
  settings: GameSettings;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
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

export const StartScreen: React.FC<StartScreenProps> = ({
  settings,
  onUpdateSettings,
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
  const prevThemeRef = useRef<ThemeId>(theme);
  const themeDef = getTheme(theme);
  const ThemeIcon = theme === 'ember' ? Flame : theme === 'aurora' ? MoonStar : Waves;

  useEffect(() => {
    if (prevThemeRef.current !== theme) {
      prevThemeRef.current = theme;
      hiveRef.current?.triggerThemePulse();
    }
  }, [theme]);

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
  const roundSec = selectedTrack
    ? Math.round(totalPhrases * phraseDurationSec(selectedTrack.defaultBpm))
    : 60;
  const questionsLabel = selectedTrack
    ? `${totalPhrases} questions`
    : minPhrases === maxPhrases
      ? `${minPhrases} questions`
      : `${minPhrases}–${maxPhrases} questions`;
  const showcaseOp =
    settings.operation === 'add'
      ? '+'
      : settings.operation === 'sub'
        ? '−'
        : settings.operation === 'mul'
          ? '×'
          : settings.operation === 'div'
            ? '÷'
            : '✦';

  const handleCellTap = (idx: number) => {
    hiveRef.current?.triggerTap(idx, 'idle');
    onShowcaseTap(idx);
  };

  return (
    <main className="relative z-10 w-full min-h-[100dvh] lg:h-[100dvh] flex flex-col justify-between px-4 sm:px-6 lg:px-12 safe-pt safe-pb overflow-y-auto lg:overflow-hidden">
      {/* Compact top-right utility row (theme, reduced motion, mute) */}
      <div className="w-full max-w-[1260px] mx-auto flex items-center justify-between lg:justify-end gap-2 pt-1 pb-1">
        <div className="lg:hidden shrink-0">
          <TitleEmblem compact theme={theme} />
        </div>
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            data-testid="theme-toggle-btn"
            data-theme={theme}
            onClick={(e) => {
              e.currentTarget.blur();
              onCycleTheme();
            }}
            aria-label={`Change theme (current: ${themeDef.name})`}
            title={`Theme: ${themeDef.name} (T)`}
            className="h-10 w-10 sm:w-auto sm:px-3 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--border-btn-hover)]"
          >
            <ThemeIcon
              className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-[var(--accent-secondary)]"
              aria-hidden="true"
            />
            <span className="hidden sm:inline">{themeDef.name}</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleReducedMotion();
            }}
            aria-label={reducedMotion ? 'Turn animations on' : 'Reduce motion'}
            aria-pressed={reducedMotion}
            title={reducedMotion ? 'Reduced motion: on' : 'Reduce motion'}
            className={`h-10 w-10 sm:w-auto sm:px-3 rounded-lg border text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              reducedMotion
                ? 'bg-[var(--bg-util-active)] border-[var(--border-active)] text-[var(--text-on-active)]'
                : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:border-[var(--border-btn-hover)]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">{reducedMotion ? 'Calm on' : 'Calm'}</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            aria-pressed={muted}
            title={muted ? 'Unmute (M)' : 'Mute (M)'}
            className={`w-10 h-10 rounded-lg border inline-flex items-center justify-center transition-colors shrink-0 ${
              muted
                ? 'bg-[var(--bad-bg)] border-[var(--bad-border)] text-[var(--bad-text)]'
                : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--border-btn-hover)]'
            }`}
          >
            {muted ? (
              <VolumeX className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Volume2 className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Main asymmetric desktop split / compact portrait mobile stack */}
      <div className="w-full max-w-[1220px] mx-auto flex-1 flex flex-col lg:flex-row items-center justify-center gap-4 sm:gap-5 lg:gap-12 py-2">
        {/* Left: Live interactive hex pad + companion */}
        <section
          aria-label="Live tile preview"
          className="relative w-full lg:w-[52%] flex flex-col items-center justify-center"
        >
          <div className="relative w-full max-w-[300px] h-[238px] sm:max-w-[360px] sm:h-[290px] lg:max-w-[500px] lg:h-[520px] flex items-center justify-center">
            <HoneycombArena
              ref={hiveRef}
              cellCount={settings.cellCount}
              choices={null}
              includeQuestionSlots
              questionSlots={['?', showcaseOp, '?']}
              questionMode="showcase"
              isAnswerWindow={false}
              outcome="pending"
              tappedIndex={null}
              revealCorrectIndex={null}
              theme={theme}
              interactiveMode="showcase"
              reducedMotion={reducedMotion}
              getBeatPulse={getBeatPulse}
              getBeatFloat={getBeatFloat}
              onCellTap={handleCellTap}
              className="w-full h-full"
            />
            <div className="absolute -top-2 -right-1 sm:right-0 lg:top-2 lg:right-2 pointer-events-none">
              <RoboBee
                mood={previewTrackId ? 'happy' : 'idle'}
                streak={previewTrackId ? 3 : 0}
                size={54}
                theme={theme}
                className="lg:scale-120 origin-center"
              />
            </div>
          </div>
        </section>

        {/* Right: Streamlined 3-row setup console & Play CTA */}
        <section
          aria-label="Game setup"
          className="w-full max-w-[420px] lg:w-[44%] flex flex-col gap-3.5 sm:gap-4"
        >
          <div className="hidden lg:flex flex-col gap-1.5 pb-1">
            <TitleEmblem theme={theme} />
            <p className="text-[15px] text-[var(--text-muted)] pl-0.5">
              Tap the answer on beat 4 or 5
            </p>
          </div>

          {/* Row 1: Operation */}
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-[var(--text-muted)]">Operation</span>
            <div
              role="group"
              aria-label="Operation"
              className="grid grid-cols-5 gap-1.5 p-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]"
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
                    className={`h-10 sm:h-11 rounded-lg font-arcade font-extrabold transition-colors whitespace-nowrap shrink-0 ${
                      op.id === 'mixed' ? 'text-xs sm:text-sm' : 'text-xl'
                    } ${
                      active
                        ? 'bg-[var(--accent-primary)] text-[var(--text-on-cta)] shadow-[inset_0_2px_0_var(--accent-primary-inset)]'
                        : 'text-[var(--text-soft)] hover:bg-[var(--bg-surface-hover)]'
                    }`}
                  >
                    {op.short}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Row 2: Level & Tiles side-by-side */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-[var(--text-muted)]">Level</span>
              <div
                role="group"
                aria-label="Level"
                className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]"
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
                      className={`h-10 rounded-lg text-xs font-bold transition-colors whitespace-nowrap px-1 ${
                        active
                          ? 'bg-[var(--bg-surface-active)] text-[var(--text-on-active)] border border-[var(--border-active)]'
                          : 'text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] border border-transparent'
                      }`}
                    >
                      {lvl.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-semibold text-[var(--text-muted)]">Tiles</span>
              <div
                role="group"
                aria-label="Tiles"
                className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)]"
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
                      className={`h-10 rounded-lg font-arcade text-sm font-extrabold transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[var(--bg-surface-active)] text-[var(--text-on-active)] border border-[var(--border-active)]'
                          : 'text-[var(--text-muted)] hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)] border border-transparent'
                      }`}
                    >
                      {count}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Row 3: Level-matched Track dropdown (defaults to Random) + Preview toggle */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="track-select" className="text-xs font-semibold text-[var(--text-muted)]">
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
                className={`w-11 h-11 rounded-xl border inline-flex items-center justify-center shrink-0 transition-colors ${
                  isPreviewing
                    ? 'bg-[var(--accent-secondary)] text-[var(--text-on-secondary)] border-[var(--accent-secondary-border)]'
                    : 'bg-[var(--bg-btn)] text-[var(--text-preview-idle)] border-[var(--border-select)] hover:border-[var(--border-btn-hover)] hover:bg-[var(--bg-btn-hover)]'
                }`}
              >
                {isPreviewing ? (
                  <Square className="w-4 h-4 fill-current" aria-hidden="true" />
                ) : (
                  <Play className="w-4 h-4 fill-current ml-0.5" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {/* Primary Play CTA + single quiet bottom line */}
          <div className="flex flex-col gap-2.5 pt-1">
            <button
              type="button"
              data-start="true"
              onClick={(e) => {
                e.currentTarget.blur();
                onStart();
              }}
              className="hive-cta w-full h-13 sm:h-14 rounded-xl font-arcade text-xl font-black tracking-wide inline-flex items-center justify-center gap-2.5 whitespace-nowrap"
            >
              <Play className="w-5 h-5 fill-current" aria-hidden="true" />
              Play {roundSec}s Round
            </button>

            <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs text-[var(--text-muted)] px-0.5">
              {personalBest ? (
                <span data-testid="personal-best" className="tabular-nums truncate">
                  Best {personalBest.score} · {personalBest.accuracy}% · Streak{' '}
                  {personalBest.bestStreak}
                </span>
              ) : (
                <span data-testid="round-hint" className="truncate">
                  {settings.mathLevel === 'beginner' && settings.operation === 'add'
                    ? `Sums to 20 · ${questionsLabel}`
                    : questionsLabel}
                </span>
              )}

              {!isStandalone && (
                <button
                  type="button"
                  onClick={onDownloadOffline}
                  disabled={downloadStatus === 'saving'}
                  className="inline-flex items-center gap-1.5 font-semibold text-[var(--accent-secondary)] hover:text-[var(--accent-secondary-hover)] transition-colors whitespace-nowrap shrink-0"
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
          </div>
        </section>
      </div>

      {/* Single flat bottom control hint */}
      <p className="hidden lg:block w-full text-center text-xs text-[var(--text-subtle)] pb-1">
        Enter Play · Keys 1–7 Answer · T Theme · M Mute · P Pause
      </p>
    </main>
  );
};
