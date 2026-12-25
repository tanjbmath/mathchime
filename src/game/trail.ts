import { areCrossNeighbors, getCrossNeighbors } from './cross';
import { defaultRandom, shuffleInPlace, type Rng } from './questions';
import type { CrossBoardSize, MathLevel, TrailOrder } from './types';

export const TRAIL_ROUND_SECONDS = 60;
export const TRAIL_STEP_POINTS = 50;
export const TRAIL_STREAK_STEP = 10;
export const TRAIL_MAX_STREAK_STEPS = 12;
export const TRAIL_BOARD_CLEAR_BASE = 200;

export const TRAIL_ORDER_META: Record<
  TrailOrder,
  { short: string; label: string; arrow: string; sample: string; tagline: string }
> = {
  asc: {
    short: 'Ascending ↑',
    label: 'Ascending',
    arrow: '↑',
    sample: 'Low → High',
    tagline: 'Drag numbers low to high',
  },
  desc: {
    short: 'Descending ↓',
    label: 'Descending',
    arrow: '↓',
    sample: 'High → Low',
    tagline: 'Drag numbers high to low',
  },
};

export interface TrailBoard {
  id: number;
  size: CrossBoardSize;
  order: TrailOrder;
  mathLevel: MathLevel;
  /** Number displayed inside each cell index `0..size-1`. */
  values: number[];
  /** Exact target sequence the player must trace in order (length === `size`). */
  orderedValues: number[];
  /** Guaranteed connected Hamiltonian cell-index path visiting every tile once. */
  solutionPath: number[];
}

function randInt(rng: Rng, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

function makeSeededRng(seed: number): Rng {
  let state = seed >>> 0 || 1;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Guaranteed boustrophedon (snake) Hamiltonian paths over CROSS_COORDS
 * used solely as a deterministic safety net if randomized DFS hits its step budget.
 */
const FALLBACK_PATHS: Record<CrossBoardSize, readonly number[]> = {
  // 3-4-3 rows: [0,1,2], [3,4,5,6], [7,8,9]
  10: [0, 1, 2, 6, 5, 4, 3, 7, 8, 9],
  // 3-4-5-4-3 rows: [0..2], [3..6], [7..11], [12..15], [16..18]
  19: [0, 1, 2, 6, 5, 4, 3, 7, 8, 9, 10, 11, 15, 14, 13, 12, 16, 17, 18],
  // 4-5-6-5-4 rows: [0..3], [4..8], [9..14], [15..19], [20..23]
  24: [0, 1, 2, 3, 8, 7, 6, 5, 4, 9, 10, 11, 12, 13, 14, 19, 18, 17, 16, 15, 20, 21, 22, 23],
};

/**
 * Generates a randomized Hamiltonian path covering every cell in the honeycomb
 * using Warnsdorff-ordered backtracking DFS (resolves almost instantaneously on 10/19/24).
 */
export function generateHamiltonianPath(size: CrossBoardSize, rng: Rng = defaultRandom): number[] {
  const startCandidates = shuffleInPlace(
    Array.from({ length: size }, (_, i) => i),
    rng
  );

  for (let attempt = 0; attempt < Math.min(startCandidates.length, 8); attempt++) {
    const start = startCandidates[attempt];
    const visited = new Uint8Array(size);
    const path: number[] = [start];
    visited[start] = 1;
    let steps = 0;
    const maxSteps = size * 180;

    const dfs = (curr: number): boolean => {
      if (path.length === size) return true;
      if (++steps > maxSteps) return false;

      const neighbors = getCrossNeighbors(size, curr);
      const nexts: Array<{ idx: number; deg: number; tie: number }> = [];
      for (const n of neighbors) {
        if (visited[n]) continue;
        let deg = 0;
        for (const nn of getCrossNeighbors(size, n)) {
          if (!visited[nn]) deg++;
        }
        nexts.push({ idx: n, deg, tie: rng() });
      }
      // Prefer lower onward degree (Warnsdorff) with randomized tie-breaking
      nexts.sort((a, b) => a.deg - b.deg || a.tie - b.tie);

      for (const cand of nexts) {
        visited[cand.idx] = 1;
        path.push(cand.idx);
        if (dfs(cand.idx)) return true;
        path.pop();
        visited[cand.idx] = 0;
      }
      return false;
    };

    if (dfs(start)) return path;
  }

  // Deterministic fallback (optionally reversed) guarantees 100% solvability always
  const fallback = [...FALLBACK_PATHS[size]];
  return rng() < 0.5 ? fallback : fallback.reverse();
}

/**
 * Generates strictly monotonic distinct numbers for a hive of `size` cells.
 * - beginner: consecutive integers (starts at 1 on board 1, 1..6 afterwards)
 * - standard: small random gaps (step 1..4) for active comparison
 * - challenge: wider varied gaps (step 1..9) starting higher (10..60)
 */
export function generateTrailSequence(
  size: CrossBoardSize,
  mathLevel: MathLevel,
  order: TrailOrder,
  boardNumber = 1,
  rng: Rng = defaultRandom
): number[] {
  const asc: number[] = [];
  if (mathLevel === 'beginner') {
    const start = boardNumber <= 1 ? 1 : randInt(rng, 1, 6);
    for (let i = 0; i < size; i++) {
      asc.push(start + i);
    }
  } else if (mathLevel === 'standard') {
    let cur = randInt(rng, 2, 15);
    for (let i = 0; i < size; i++) {
      asc.push(cur);
      cur += randInt(rng, 1, 4);
    }
  } else {
    let cur = randInt(rng, 10, 60);
    for (let i = 0; i < size; i++) {
      asc.push(cur);
      cur += randInt(rng, 1, 9);
    }
  }
  return order === 'desc' ? asc.reverse() : asc;
}

export function generateTrailBoard(options: {
  id: number;
  size: CrossBoardSize;
  order: TrailOrder;
  mathLevel: MathLevel;
  previousSignature?: string;
  rng?: Rng;
}): TrailBoard {
  const { id, size, order, mathLevel, previousSignature } = options;
  const rng =
    options.rng ??
    makeSeededRng((Math.floor(defaultRandom() * 0xffffffff) ^ Math.imul(id | 0, 2654435761)) >>> 0);

  let bestBoard: TrailBoard | null = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    const solutionPath = generateHamiltonianPath(size, rng);
    const orderedValues = generateTrailSequence(size, mathLevel, order, id, rng);
    const values = new Array<number>(size).fill(0);
    for (let i = 0; i < size; i++) {
      values[solutionPath[i]] = orderedValues[i];
    }
    const board: TrailBoard = {
      id,
      size,
      order,
      mathLevel,
      values,
      orderedValues,
      solutionPath,
    };
    bestBoard = board;
    if (!previousSignature || values.join(',') !== previousSignature) {
      return board;
    }
  }
  return bestBoard!;
}

/**
 * Returns the unique cell index that must be visited next, or null when the hive is complete.
 */
export function findNextTrailCell(
  board: Pick<TrailBoard, 'values' | 'orderedValues'>,
  lockedPath: readonly number[]
): number | null {
  const step = lockedPath.length;
  if (step >= board.orderedValues.length) return null;
  const target = board.orderedValues[step];
  const idx = board.values.indexOf(target);
  return idx >= 0 ? idx : null;
}

export type TrailStepCheck =
  | { status: 'correct'; expectedValue: number; isBoardClear: boolean }
  | { status: 'backtrack' }
  | { status: 'ignore' }
  | { status: 'wrong'; expectedValue: number; expectedCell: number; reason: 'start' | 'order' };

/**
 * Evaluates stepping/dragging onto `nextIdx` from `lockedPath`.
 * - Non-adjacent jumps while mid-trail are safely ignored (so fast finger drags never unfairly penalize).
 * - Dragging back onto the previous tile cleanly triggers `'backtrack'`.
 * - Picking the wrong start tile or wrong adjacent unvisited value yields `'wrong'` with hint info.
 */
export function evaluateTrailStep(
  board: Pick<TrailBoard, 'size' | 'values' | 'orderedValues'>,
  lockedPath: readonly number[],
  nextIdx: number
): TrailStepCheck {
  if (nextIdx < 0 || nextIdx >= board.size) return { status: 'ignore' };
  const step = lockedPath.length;
  if (step >= board.orderedValues.length) return { status: 'ignore' };

  if (step >= 2 && nextIdx === lockedPath[step - 2]) {
    return { status: 'backtrack' };
  }
  if (lockedPath.includes(nextIdx)) {
    return { status: 'ignore' };
  }

  const expectedValue = board.orderedValues[step];
  const expectedCell = board.values.indexOf(expectedValue);

  if (step === 0) {
    if (board.values[nextIdx] === expectedValue) {
      return { status: 'correct', expectedValue, isBoardClear: step + 1 >= board.size };
    }
    return { status: 'wrong', expectedValue, expectedCell, reason: 'start' };
  }

  const head = lockedPath[step - 1];
  if (!areCrossNeighbors(board.size, head, nextIdx)) {
    return { status: 'ignore' };
  }

  if (board.values[nextIdx] === expectedValue) {
    return { status: 'correct', expectedValue, isBoardClear: step + 1 >= board.size };
  }
  return { status: 'wrong', expectedValue, expectedCell, reason: 'order' };
}

export function computeTrailStepPoints(params: {
  streakBefore: number;
  isBoardClear: boolean;
  boardSize: CrossBoardSize;
}): { total: number; base: number; streakBonus: number; clearBonus: number } {
  const base = TRAIL_STEP_POINTS;
  const steps = Math.min(Math.max(0, params.streakBefore), TRAIL_MAX_STREAK_STEPS);
  const streakBonus = steps * TRAIL_STREAK_STEP;
  const clearBonus = params.isBoardClear ? TRAIL_BOARD_CLEAR_BASE + params.boardSize * 10 : 0;
  return {
    total: base + streakBonus + clearBonus,
    base,
    streakBonus,
    clearBonus,
  };
}

/**
 * Curated winding 10-tile showcase hive for the Start Screen carousel preview.
 * Flips direction immediately when the player toggles Ascending ↔ Descending.
 */
const SHOWCASE_PATH: readonly number[] = [0, 3, 4, 1, 2, 6, 5, 9, 8, 7];

export function getShowcaseTrailData(order: TrailOrder): TrailBoard {
  const orderedValues =
    order === 'desc' ? [10, 9, 8, 7, 6, 5, 4, 3, 2, 1] : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const values = new Array<number>(10).fill(0);
  SHOWCASE_PATH.forEach((cellIdx, stepIdx) => {
    values[cellIdx] = orderedValues[stepIdx];
  });
  return {
    id: 0,
    size: 10,
    order,
    mathLevel: 'beginner',
    values,
    orderedValues,
    solutionPath: [...SHOWCASE_PATH],
  };
}
