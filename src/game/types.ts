export type Operation = 'add' | 'sub' | 'mul' | 'div' | 'mixed';
export type ConcreteOperation = 'add' | 'sub' | 'mul' | 'div';
export type MathLevel = 'beginner' | 'standard' | 'challenge';
export type CellCount = 3 | 5 | 7;
export type TrackId =
  | 'driftwood-lullaby'
  | 'pearl-tide'
  | 'kelp-sway'
  | 'mango-reef'
  | 'lagoon-drift'
  | 'sunlit-current'
  | 'monsoon-lanterns'
  | 'dolphin-hop'
  | 'coral-bounce'
  | 'jetty-shuffle'
  | 'starfish-groove'
  | 'riptide-rush'
  | 'manta-glide'
  | 'abyssal-sprint'
  | 'breaker-line'
  | 'tsunami-pulse'
  // Beat Tap (rhythm) tracks
  | 'shell-waltz'
  | 'tidepool-skip'
  | 'sandbar-glow'
  | 'harbor-breeze'
  | 'coral-chime'
  | 'reef-runner'
  | 'pelican-pop'
  | 'amber-surf'
  | 'wave-snap'
  | 'foam-skipper'
  | 'surf-spark'
  | 'storm-kite'
  | 'gale-sprint'
  | 'crest-drive'
  | 'vortex-beat'
  // Cross Link (cross) tracks
  | 'glass-bridge'
  | 'mosaic-calm'
  | 'knot-garden'
  | 'pebble-path'
  | 'still-cove'
  | 'lattice-flow'
  | 'lantern-walk'
  | 'arch-puzzle'
  | 'thread-weave'
  | 'prism-map'
  | 'cipher-run'
  | 'circuit-lock'
  | 'vector-grid'
  | 'nexus-rush'
  | 'chrono-weave'
  // Pulse Count (sequence) tracks
  | 'prism-tick'
  | 'crystal-step'
  | 'sonar-bloom'
  | 'quartz-pulse'
  | 'beam-count'
  | 'laser-ladder'
  | 'neon-steps'
  | 'orbit-clock'
  | 'nova-march'
  | 'chrome-beat'
  | 'photon-rush'
  | 'hyper-count'
  | 'zenith-tick'
  | 'tachyon-hop'
  | 'pulsar-core'
  // Order Trail (trail) tracks
  | 'winding-tide'
  | 'step-pebble'
  | 'coral-ladder'
  | 'ribbon-drift'
  | 'amber-climb'
  | 'trail-bounce'
  | 'hex-cascade'
  | 'spiral-step'
  | 'creek-run'
  | 'ridge-walk'
  | 'apex-trace'
  | 'serpent-dash'
  | 'ladder-rush'
  | 'crest-climb'
  | 'summit-trail';

export const RANDOM_TRACK_ID = 'random' as const;
export type TrackSelection = TrackId | typeof RANDOM_TRACK_ID;

export const THEME_IDS = ['reef', 'ember', 'aurora', 'disco', 'bloom'] as const;
export type ThemeId = (typeof THEME_IDS)[number];
export const DEFAULT_THEME_ID: ThemeId = 'reef';

export const GAME_MODES = ['rhythm', 'cross', 'sequence', 'trail'] as const;
export type GameMode = (typeof GAME_MODES)[number];
export const DEFAULT_GAME_MODE: GameMode = 'rhythm';

export const SEQUENCE_RULES = ['count', 'odd', 'even', 'prime'] as const;
export type SequenceRule = (typeof SEQUENCE_RULES)[number];
export const DEFAULT_SEQUENCE_RULE: SequenceRule = 'count';

export const TRAIL_ORDERS = ['asc', 'desc'] as const;
export type TrailOrder = (typeof TRAIL_ORDERS)[number];
export const DEFAULT_TRAIL_ORDER: TrailOrder = 'asc';

export const CROSS_BOARD_SIZES = [10, 19, 24] as const;
export type CrossBoardSize = (typeof CROSS_BOARD_SIZES)[number];
export const DEFAULT_CROSS_SIZE: CrossBoardSize = 19;

export type GameState = 'title' | 'playing' | 'paused' | 'gameover';
export type PlayPhase = 'idle' | 'countin' | 'phrase';

export type BeeMood = 'idle' | 'happy' | 'streak' | 'super' | 'oops' | 'celebrate';

export interface GameSettings {
  mode: GameMode;
  operation: Operation;
  mathLevel: MathLevel;
  cellCount: CellCount;
  crossSize: CrossBoardSize;
  sequenceRule: SequenceRule;
  trailOrder: TrailOrder;
  trackId: TrackSelection;
  bpm: number;
}

export interface ResolvedRoundSettings extends Omit<GameSettings, 'trackId'> {
  trackId: TrackId;
}

export interface Question {
  id: number;
  key: string;
  a: number;
  b: number;
  op: ConcreteOperation;
  symbol: '+' | '−' | '×' | '÷';
  answer: number;
  choices: number[];
  correctIndex: number;
}

export type PhraseOutcome = 'pending' | 'correct' | 'wrong' | 'missed';

export interface RoundStats {
  score: number;
  streak: number;
  bestStreak: number;
  correct: number;
  wrong: number;
  missed: number;
  totalAnswered: number;
  beat4Hits: number;
  beat5Hits: number;
}

export interface RoundSummary extends RoundStats {
  totalQuestions: number;
  accuracy: number;
  isNewBest: boolean;
  modeRank?: number;
  previousBestScore: number;
  difficultyScore?: { base: number; multiplier: number };
  boardsCleared?: number;
  endedNoMoves?: boolean;
  bonusLinks?: number;
  sequencePerfect?: number;
  sequenceWaves?: number;
  sequenceMaxNum?: number;
  settings: ResolvedRoundSettings;
}

export interface PersonalBestRecord {
  score: number;
  accuracy: number;
  bestStreak: number;
  correct: number;
  updatedAt: number;
}

export interface StoredPreferences {
  muted: boolean;
  reducedMotion: boolean;
  theme: ThemeId;
  settings: GameSettings;
}

export interface AxialCoord {
  q: number;
  r: number;
}

export interface HexPoint {
  x: number;
  y: number;
}

export interface HexCellLayout {
  index: number;
  keyLabel: string;
  q: number;
  r: number;
  cx: number;
  cy: number;
  radius: number;
  vertices: HexPoint[];
  neighbors: number[];
  isCenter: boolean;
}

export interface DormantHexLayout {
  id: string;
  q: number;
  r: number;
  cx: number;
  cy: number;
  radius: number;
  vertices: HexPoint[];
  ring: number; // 1 = directly touching active cluster, 2 = outer decorative shell
  nearestActiveIndex: number;
}

export interface HexSeamEdge {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  cellA: number;
  cellB: number; // -1 if border to dormant/outer chassis
  kind: 'inner' | 'outer' | 'question-inner' | 'question-outer';
}

export interface HexClusterLayout {
  cellCount: CellCount;
  width: number;
  height: number;
  hexRadius: number;
  hexWidth: number;
  hexHeight: number;
  cells: HexCellLayout[];
  questionCells: HexCellLayout[];
  dormant: DormantHexLayout[];
  edges: HexSeamEdge[];
}

export interface TapFeedback {
  id: number;
  kind: 'correct' | 'wrong' | 'early' | 'missed' | 'info';
  text: string;
  points?: number;
  streak?: number;
  tierUp?: boolean;
  beatSlot?: 4 | 5;
  sequence?: { tier: 'perfect' | 'great' | 'good'; waveClear: boolean; chainLevelUp: boolean };
  tappedIndex?: number;
  correctIndex?: number;
  createdAt: number;
}

export interface TrackStep {
  melody?: number;
  melodyDur?: number; // in 16th steps
  bass?: number;
  bassDur?: number;
  chord?: number[];
  kick?: number;
  clap?: number;
  hat?: number;
  cue?: number; // equally clear answer-beat cue on beats 4 & 5
}

export interface TrackDefinition {
  id: TrackId;
  name: string;
  tagline: string;
  level: MathLevel;
  mode?: GameMode;
  defaultBpm: number;
  keyLabel: string;
  accentHex: string;
  scaleMidi: number[]; // pentatonic / bright scale for correct-tap notes
  fanfareMidi: number[];
  swing: number; // subtle 16th-note swing (0..0.18)
  voice: {
    leadWave: OscillatorType;
    leadFilterHz: number;
    bassWave: OscillatorType;
    bassFilterHz: number;
    padWave: OscillatorType;
    padGain: number;
    delayTimeBeats: number;
    delayFeedback: number;
  };
  phrases: TrackStep[][]; // 4 phrases x 20 sixteenth-note steps (5 beats * 4)
}

export const DEFAULT_SETTINGS: GameSettings = {
  mode: DEFAULT_GAME_MODE,
  operation: 'add',
  mathLevel: 'beginner',
  cellCount: 5,
  crossSize: DEFAULT_CROSS_SIZE,
  sequenceRule: DEFAULT_SEQUENCE_RULE,
  trailOrder: DEFAULT_TRAIL_ORDER,
  trackId: RANDOM_TRACK_ID,
  bpm: 70,
};
