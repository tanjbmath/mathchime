import { hexDistance, pointyHexVertices } from './hex';
import { defaultRandom, operationSymbol, shuffleInPlace, type Rng } from './questions';
import type {
  AxialCoord,
  ConcreteOperation,
  CrossBoardSize,
  DormantHexLayout,
  HexCellLayout,
  HexPoint,
  HexSeamEdge,
  MathLevel,
  Operation,
} from './types';

const SQRT3 = Math.sqrt(3);

export const CROSS_ROUND_SECONDS = 90;
export const CROSS_BONUS_SECONDS = 10;

export function getCrossClearAction(justLitHive: boolean, remainingLinks: number) {
  if (remainingLinks === 0) return 'finish';
  return justLitHive ? 'bonus' : 'continue';
}

const CROSS_LINK_HUES = [193, 322, 140, 265, 22, 168, 290, 222, 52, 350];
/** A stable hue per solved link, independent of operator, theme, and frame. */
export function crossLinkColor(index: number, lightness?: number): string {
  const hue = CROSS_LINK_HUES[index] ?? (((index - CROSS_LINK_HUES.length) * 137.508 + 87) % 360).toFixed(3);
  const featured = index < CROSS_LINK_HUES.length;
  return `hsl(${hue} ${featured ? 92 : 81}% ${lightness ?? (featured ? 69 : 76)}%)`;
}
export const CROSS_BASE_POINTS = 100;
export const CROSS_STREAK_STEP = 15;
export const CROSS_MAX_STREAK_STEPS = 8;
export const CROSS_INTERSECTION_BONUS = 25;
export const CROSS_BOARD_CLEAR_BONUS = 250;

export const CROSS_AXIAL_DIRS: readonly AxialCoord[] = [
  { q: 1, r: 0 },
  { q: 1, r: -1 },
  { q: 0, r: -1 },
  { q: -1, r: 0 },
  { q: -1, r: 1 },
  { q: 0, r: 1 },
];

export const CROSS_BOARD_CONFIG: Record<
  CrossBoardSize,
  { size: CrossBoardSize; label: string; targetCount: number; maxRadius: number }
> = {
  10: { size: 10, label: 'Small', targetCount: 10, maxRadius: 68 },
  19: { size: 19, label: 'Classic', targetCount: 19, maxRadius: 56 },
  24: { size: 24, label: 'Wide', targetCount: 24, maxRadius: 50 },
};

function buildCoordsForSize(size: CrossBoardSize): AxialCoord[] {
  if (size === 10) {
    // Symmetric 3-4-3 elongated mini honeycomb
    return [
      { q: 0, r: -1 },
      { q: 1, r: -1 },
      { q: 2, r: -1 },
      { q: -1, r: 0 },
      { q: 0, r: 0 },
      { q: 1, r: 0 },
      { q: 2, r: 0 },
      { q: -1, r: 1 },
      { q: 0, r: 1 },
      { q: 1, r: 1 },
    ];
  }
  if (size === 19) {
    // Iconic symmetric 3-4-5-4-3 radius-2 honeycomb flower (center at 0,0)
    const out: AxialCoord[] = [];
    for (let r = -2; r <= 2; r++) {
      const qMin = Math.max(-2, -2 - r);
      const qMax = Math.min(2, 2 - r);
      for (let q = qMin; q <= qMax; q++) {
        out.push({ q, r });
      }
    }
    return out;
  }
  // Symmetric 4-5-6-5-4 wide honeycomb (24 cells)
  const rows: Array<{ r: number; qMin: number; qMax: number }> = [
    { r: -2, qMin: 0, qMax: 3 },
    { r: -1, qMin: -1, qMax: 3 },
    { r: 0, qMin: -2, qMax: 3 },
    { r: 1, qMin: -2, qMax: 2 },
    { r: 2, qMin: -2, qMax: 1 },
  ];
  const out: AxialCoord[] = [];
  for (const row of rows) {
    for (let q = row.qMin; q <= row.qMax; q++) {
      out.push({ q, r: row.r });
    }
  }
  return out;
}

export const CROSS_COORDS: Record<CrossBoardSize, readonly AxialCoord[]> = {
  10: buildCoordsForSize(10),
  19: buildCoordsForSize(19),
  24: buildCoordsForSize(24),
};

function coordKey(q: number, r: number): string {
  return `${q},${r}`;
}

function axialToUnitPixel(q: number, r: number): HexPoint {
  return {
    x: SQRT3 * (q + r / 2),
    y: 1.5 * r,
  };
}

export interface CrossTriple {
  /** Ordered 3 distinct adjacent cell indices [a, b, c] forming a connected path of length 3 (straight or turning). */
  indices: readonly [number, number, number];
  /** Canonical undirected key (so the exact same 3-tile path is never double-scored). */
  undirectedKey: string;
  /** Direction index 0..5 of the first step (a -> b) in CROSS_AXIAL_DIRS. */
  dirIndex: number;
  /** Direction index 0..5 of the second step (b -> c) in CROSS_AXIAL_DIRS. */
  dirIndex2: number;
  /** True when all 3 tiles are collinear; false when the path turns (60° or 120°). */
  isStraight: boolean;
}

export interface CrossEquationMatch {
  indices: readonly [number, number, number];
  values: readonly [number, number, number];
  op: ConcreteOperation;
  symbol: '+' | '−' | '×' | '÷';
  undirectedKey: string;
  /** True when collinear; false when turning. */
  isStraight: boolean;
  /** Whether this equation was explicitly planted by the generator (any valid path is still accepted). */
  planted: boolean;
}

export interface CrossBoard {
  id: number;
  size: CrossBoardSize;
  operation: Operation;
  mathLevel: MathLevel;
  /** Total tiles required to solve the entire hive (equals `size`). */
  targetCount: number;
  values: number[];
  /** Every valid directed connected 3-tile equation (straight or turning) currently present on the board. */
  validLines: CrossEquationMatch[];
  /** Planted path keys covering 100% of tiles (used for crisp hint prioritization). */
  plantedKeys: string[];
  /** Number of planted paths that turn (non-collinear). */
  plantedTurns: number;
  /** Number of shared intersection cells among planted equations. */
  plantedIntersections: number;
  /** Number of distinct tiles covered by at least one valid equation (always equals `size`). */
  coveredCount: number;
}

export interface CrossSolvedLine {
  id: number;
  indices: readonly [number, number, number];
  values: readonly [number, number, number];
  op: ConcreteOperation;
  symbol: '+' | '−' | '×' | '÷';
  undirectedKey: string;
  /** Shared tile indices where this line crossed previously solved lines. */
  sharedIndices: number[];
  solvedAt: number;
}

export interface CrossHexLayout {
  size: CrossBoardSize;
  width: number;
  height: number;
  hexRadius: number;
  hexWidth: number;
  hexHeight: number;
  cells: HexCellLayout[];
  dormant: DormantHexLayout[];
  edges: HexSeamEdge[];
  /** Center of the whole hex cluster in CSS pixels. */
  centerX: number;
  centerY: number;
}

export function canonicalCrossLineKey(i0: number, i1: number, i2: number): string {
  return i0 <= i2 ? `${i0}-${i1}-${i2}` : `${i2}-${i1}-${i0}`;
}

function buildNeighborTable(size: CrossBoardSize): number[][] {
  const coords = CROSS_COORDS[size];
  const map = new Map<string, number>();
  coords.forEach((c, idx) => map.set(coordKey(c.q, c.r), idx));
  return coords.map((c) => {
    const out: number[] = [];
    for (const d of CROSS_AXIAL_DIRS) {
      const nIdx = map.get(coordKey(c.q + d.q, c.r + d.r));
      if (nIdx !== undefined) out.push(nIdx);
    }
    return out;
  });
}

const NEIGHBOR_CACHE: Record<CrossBoardSize, number[][]> = {
  10: buildNeighborTable(10),
  19: buildNeighborTable(19),
  24: buildNeighborTable(24),
};

export function getCrossNeighbors(size: CrossBoardSize, idx: number): readonly number[] {
  return NEIGHBOR_CACHE[size][idx] ?? [];
}

/**
 * Enumerates all directed straight (collinear) 3-cell lines on a given CrossBoardSize.
 */
export function enumerateStraightTriples(size: CrossBoardSize): CrossTriple[] {
  const coords = CROSS_COORDS[size];
  const map = new Map<string, number>();
  coords.forEach((c, idx) => map.set(coordKey(c.q, c.r), idx));

  const triples: CrossTriple[] = [];
  for (let i = 0; i < coords.length; i++) {
    const c = coords[i];
    for (let d = 0; d < CROSS_AXIAL_DIRS.length; d++) {
      const dir = CROSS_AXIAL_DIRS[d];
      const mid = map.get(coordKey(c.q + dir.q, c.r + dir.r));
      if (mid === undefined) continue;
      const end = map.get(coordKey(c.q + dir.q * 2, c.r + dir.r * 2));
      if (end === undefined) continue;
      triples.push({
        indices: [i, mid, end],
        undirectedKey: canonicalCrossLineKey(i, mid, end),
        dirIndex: d,
        dirIndex2: d,
        isStraight: true,
      });
    }
  }
  return triples;
}

/**
 * Enumerates all directed connected simple 3-cell paths [a, b, c] on a given CrossBoardSize
 * (straight OR turning, with a !== c and both (a,b) and (b,c) adjacent).
 */
export function enumerateConnectedTriples(size: CrossBoardSize): CrossTriple[] {
  const coords = CROSS_COORDS[size];
  const map = new Map<string, number>();
  coords.forEach((c, idx) => map.set(coordKey(c.q, c.r), idx));

  const triples: CrossTriple[] = [];
  for (let i = 0; i < coords.length; i++) {
    const a = coords[i];
    for (let d1 = 0; d1 < CROSS_AXIAL_DIRS.length; d1++) {
      const dir1 = CROSS_AXIAL_DIRS[d1];
      const mid = map.get(coordKey(a.q + dir1.q, a.r + dir1.r));
      if (mid === undefined) continue;
      const b = coords[mid];
      for (let d2 = 0; d2 < CROSS_AXIAL_DIRS.length; d2++) {
        const dir2 = CROSS_AXIAL_DIRS[d2];
        const end = map.get(coordKey(b.q + dir2.q, b.r + dir2.r));
        if (end === undefined || end === i) continue;
        triples.push({
          indices: [i, mid, end],
          undirectedKey: canonicalCrossLineKey(i, mid, end),
          dirIndex: d1,
          dirIndex2: d2,
          isStraight: d1 === d2,
        });
      }
    }
  }
  return triples;
}

const STRAIGHT_TRIPLE_CACHE: Record<CrossBoardSize, CrossTriple[]> = {
  10: enumerateStraightTriples(10),
  19: enumerateStraightTriples(19),
  24: enumerateStraightTriples(24),
};

const CONNECTED_TRIPLE_CACHE: Record<CrossBoardSize, CrossTriple[]> = {
  10: enumerateConnectedTriples(10),
  19: enumerateConnectedTriples(19),
  24: enumerateConnectedTriples(24),
};

export function getStraightTriples(size: CrossBoardSize): readonly CrossTriple[] {
  return STRAIGHT_TRIPLE_CACHE[size];
}

export function getConnectedTriples(size: CrossBoardSize): readonly CrossTriple[] {
  return CONNECTED_TRIPLE_CACHE[size];
}

/**
 * Returns the unique 3rd cell index continuing a straight line from `first` through `second`,
 * or `null` if they are not adjacent or the 3rd cell lies outside the board.
 */
export function getCollinearThirdIndex(
  size: CrossBoardSize,
  first: number,
  second: number
): number | null {
  const coords = CROSS_COORDS[size];
  const a = coords[first];
  const b = coords[second];
  if (!a || !b) return null;
  if (hexDistance(a, b) !== 1) return null;
  const dq = b.q - a.q;
  const dr = b.r - a.r;
  const targetQ = b.q + dq;
  const targetR = b.r + dr;
  const found = coords.findIndex((c) => c.q === targetQ && c.r === targetR);
  return found >= 0 ? found : null;
}

export function areCrossNeighbors(size: CrossBoardSize, aIdx: number, bIdx: number): boolean {
  const coords = CROSS_COORDS[size];
  const a = coords[aIdx];
  const b = coords[bIdx];
  if (!a || !b) return false;
  return hexDistance(a, b) === 1;
}

/**
 * Returns true if `nextIdx` can validly extend `path` (length 0..2) into a connected
 * simple 3-tile hex path (straight or turning, never reusing a tile).
 */
export function isValidCrossStep(
  size: CrossBoardSize,
  path: readonly number[],
  nextIdx: number
): boolean {
  if (nextIdx < 0 || nextIdx >= size) return false;
  if (path.length === 0) return true;
  if (path.length === 1) return areCrossNeighbors(size, path[0], nextIdx);
  if (path.length === 2) return nextIdx !== path[0] && areCrossNeighbors(size, path[1], nextIdx);
  return false;
}

export function isStraightCrossTriple(
  size: CrossBoardSize,
  i0: number,
  i1: number,
  i2: number
): boolean {
  const coords = CROSS_COORDS[size];
  const a = coords[i0];
  const b = coords[i1];
  const c = coords[i2];
  if (!a || !b || !c) return false;
  return c.q - b.q === b.q - a.q && c.r - b.r === b.r - a.r;
}

/**
 * Evaluates whether ordered numbers (a, b, c) satisfy `a [op] b === c` for the
 * selected Operation. For 'mixed', returns the first matching concrete operation
 * (preferring +, −, ×, ÷).
 */
export function evaluateCrossEquation(
  a: number,
  b: number,
  c: number,
  operation: Operation
): { valid: boolean; op: ConcreteOperation | null; symbol: '+' | '−' | '×' | '÷' | null } {
  if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(c)) {
    return { valid: false, op: null, symbol: null };
  }
  const check = (op: ConcreteOperation): boolean => {
    switch (op) {
      case 'add':
        return a + b === c;
      case 'sub':
        return a - b === c;
      case 'mul':
        return a * b === c;
      case 'div':
        return b > 0 && a % b === 0 && a / b === c;
    }
  };
  if (operation !== 'mixed') {
    return check(operation)
      ? { valid: true, op: operation, symbol: operationSymbol(operation) }
      : { valid: false, op: null, symbol: null };
  }
  const order: readonly ConcreteOperation[] = ['add', 'sub', 'mul', 'div'];
  for (const op of order) {
    if (check(op)) {
      return { valid: true, op, symbol: operationSymbol(op) };
    }
  }
  return { valid: false, op: null, symbol: null };
}

function randInt(rng: Rng, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

function sampleConcreteEquation(
  op: ConcreteOperation,
  level: MathLevel,
  rng: Rng
): [number, number, number] {
  if (op === 'add') {
    if (level === 'beginner') {
      const a = randInt(rng, 2, 11);
      const b = randInt(rng, 2, Math.max(2, 18 - a));
      return [a, b, a + b];
    }
    if (level === 'standard') {
      const a = randInt(rng, 5, 29);
      const b = randInt(rng, 4, Math.max(4, 52 - a));
      return [a, b, a + b];
    }
    const a = randInt(rng, 12, 58);
    const b = randInt(rng, 11, Math.max(11, 99 - a));
    return [a, b, a + b];
  }
  if (op === 'sub') {
    if (level === 'beginner') {
      const c = randInt(rng, 2, 10);
      const b = randInt(rng, 2, Math.max(2, 19 - c));
      return [b + c, b, c];
    }
    if (level === 'standard') {
      const c = randInt(rng, 4, 28);
      const b = randInt(rng, 4, Math.max(4, 54 - c));
      return [b + c, b, c];
    }
    const c = randInt(rng, 11, 48);
    const b = randInt(rng, 11, Math.max(11, 96 - c));
    return [b + c, b, c];
  }
  if (op === 'mul') {
    if (level === 'beginner') {
      const a = randInt(rng, 2, 5);
      const b = randInt(rng, 2, 8);
      return rng() < 0.5 ? [a, b, a * b] : [b, a, a * b];
    }
    if (level === 'standard') {
      const a = randInt(rng, 2, 8);
      const b = randInt(rng, 2, 9);
      return [a, b, a * b];
    }
    const a = randInt(rng, 3, 12);
    const b = randInt(rng, 3, 11);
    return [a, b, a * b];
  }
  // Exact division (zero remainder, divisor >= 2)
  if (level === 'beginner') {
    const b = randInt(rng, 2, 5);
    const c = randInt(rng, 2, 8);
    return [b * c, b, c];
  }
  if (level === 'standard') {
    const b = randInt(rng, 2, 8);
    const c = randInt(rng, 2, 9);
    return [b * c, b, c];
  }
  const b = randInt(rng, 3, 12);
  const c = randInt(rng, 2, 11);
  return [b * c, b, c];
}

/**
 * Given a single fixed value `anchor` at slot 0, 1, or 2, generates a fresh random
 * equation `[a, b, c]` matching `op` and `level` bounds that passes through `anchor`.
 * Returns `null` if no clean equation fits the level bounds.
 */
function sampleAnchoredEquation(
  op: ConcreteOperation,
  level: MathLevel,
  slot: 0 | 1 | 2,
  anchor: number,
  rng: Rng
): [number, number, number] | null {
  if (op === 'add') {
    const maxSum = level === 'beginner' ? 20 : level === 'standard' ? 60 : 108;
    const minTerm = level === 'beginner' ? 1 : level === 'standard' ? 3 : 8;
    if (slot === 2) {
      if (anchor < minTerm * 2 || anchor > maxSum) return null;
      const a = randInt(rng, minTerm, anchor - minTerm);
      return [a, anchor - a, anchor];
    }
    if (anchor < minTerm || anchor > maxSum - minTerm) return null;
    const other = randInt(rng, minTerm, maxSum - anchor);
    return slot === 0 ? [anchor, other, anchor + other] : [other, anchor, anchor + other];
  }
  if (op === 'sub') {
    const maxA = level === 'beginner' ? 20 : level === 'standard' ? 60 : 99;
    const minVal = level === 'beginner' ? 1 : level === 'standard' ? 3 : 7;
    if (slot === 0) {
      if (anchor < minVal * 2 || anchor > maxA) return null;
      const b = randInt(rng, minVal, anchor - minVal);
      return [anchor, b, anchor - b];
    }
    if (anchor < minVal || anchor > maxA - minVal) return null;
    const other = randInt(rng, minVal, maxA - anchor);
    return slot === 1 ? [anchor + other, anchor, other] : [anchor + other, other, anchor];
  }
  if (op === 'mul') {
    const minF = 2;
    const maxF = level === 'beginner' ? 8 : level === 'standard' ? 9 : 12;
    const maxProd = level === 'beginner' ? 40 : level === 'standard' ? 72 : 132;
    if (slot === 2) {
      const pairs: Array<[number, number]> = [];
      for (let f = minF; f <= maxF; f++) {
        if (anchor % f === 0) {
          const g = anchor / f;
          if (g >= minF && g <= maxF) pairs.push([f, g]);
        }
      }
      if (pairs.length === 0) return null;
      const [a, b] = pairs[Math.floor(rng() * pairs.length)];
      return [a, b, anchor];
    }
    if (anchor < minF || anchor > maxF) return null;
    const cap = Math.min(maxF, Math.floor(maxProd / anchor));
    if (cap < minF) return null;
    const other = randInt(rng, minF, cap);
    return slot === 0 ? [anchor, other, anchor * other] : [other, anchor, anchor * other];
  }
  // Exact division: a / b = c -> a = b * c
  const minF = 2;
  const maxF = level === 'beginner' ? 8 : level === 'standard' ? 9 : 12;
  const maxDiv = level === 'beginner' ? 40 : level === 'standard' ? 72 : 132;
  if (slot === 0) {
    const pairs: Array<[number, number]> = [];
    for (let f = minF; f <= maxF; f++) {
      if (anchor % f === 0) {
        const g = anchor / f;
        if (g >= minF && g <= maxF) pairs.push([f, g]);
      }
    }
    if (pairs.length === 0) return null;
    const [b, c] = pairs[Math.floor(rng() * pairs.length)];
    return [anchor, b, c];
  }
  if (anchor < minF || anchor > maxF) return null;
  const cap = Math.min(maxF, Math.floor(maxDiv / anchor));
  if (cap < minF) return null;
  const other = randInt(rng, minF, cap);
  return slot === 1 ? [anchor * other, anchor, other] : [anchor * other, other, anchor];
}

function levelValueBounds(op: ConcreteOperation, level: MathLevel): [number, number] {
  if (op === 'add' || op === 'sub') {
    if (level === 'beginner') return [1, 20];
    if (level === 'standard') return [2, 60];
    return [4, 108];
  }
  // mul / div: keep factors >= 2 and products inside level ceiling
  if (level === 'beginner') return [2, 48];
  if (level === 'standard') return [2, 81];
  return [2, 144];
}

function solveSingleOpenSlot(
  op: ConcreteOperation,
  a: number | null,
  b: number | null,
  c: number | null,
  openSlot: 0 | 1 | 2
): number | null {
  if (op === 'add') {
    if (openSlot === 2 && a !== null && b !== null) return a + b;
    if (openSlot === 0 && b !== null && c !== null) return c - b;
    if (openSlot === 1 && a !== null && c !== null) return c - a;
    return null;
  }
  if (op === 'sub') {
    if (openSlot === 2 && a !== null && b !== null) return a - b;
    if (openSlot === 0 && b !== null && c !== null) return b + c;
    if (openSlot === 1 && a !== null && c !== null) return a - c;
    return null;
  }
  if (op === 'mul') {
    if (openSlot === 2 && a !== null && b !== null) return a * b;
    if (openSlot === 0 && b !== null && b > 0 && c !== null && c % b === 0) return c / b;
    if (openSlot === 1 && a !== null && a > 0 && c !== null && c % a === 0) return c / a;
    return null;
  }
  // Exact division: a / b = c
  if (openSlot === 2 && a !== null && b !== null && b > 0 && a % b === 0) return a / b;
  if (openSlot === 0 && b !== null && b > 0 && c !== null) return b * c;
  if (openSlot === 1 && a !== null && c !== null && c > 0 && a % c === 0) return a / c;
  return null;
}

function countValidLines(
  size: CrossBoardSize,
  values: number[],
  operation: Operation,
  plantedKeySet: ReadonlySet<string>
): CrossEquationMatch[] {
  const triples = getConnectedTriples(size);
  const matches: CrossEquationMatch[] = [];
  for (const t of triples) {
    const [i0, i1, i2] = t.indices;
    const a = values[i0];
    const b = values[i1];
    const c = values[i2];
    const res = evaluateCrossEquation(a, b, c, operation);
    if (res.valid && res.op && res.symbol) {
      matches.push({
        indices: t.indices,
        values: [a, b, c],
        op: res.op,
        symbol: res.symbol,
        undirectedKey: t.undirectedKey,
        isStraight: t.isStraight,
        planted: plantedKeySet.has(t.undirectedKey),
      });
    }
  }
  return matches;
}

function countCoveredTiles(lines: readonly Pick<CrossEquationMatch, 'indices'>[]): number {
  const covered = new Set<number>();
  for (const l of lines) {
    covered.add(l.indices[0]);
    covered.add(l.indices[1]);
    covered.add(l.indices[2]);
  }
  return covered.size;
}

const ALL_CONCRETE_OPS: readonly ConcreteOperation[] = ['add', 'sub', 'mul', 'div'];

function opsForStep(operation: Operation, stepIdx: number, rng: Rng): ConcreteOperation[] {
  if (operation !== 'mixed') return [operation];
  const offset = (stepIdx + Math.floor(rng() * ALL_CONCRETE_OPS.length)) % ALL_CONCRETE_OPS.length;
  return [
    ALL_CONCRETE_OPS[offset],
    ALL_CONCRETE_OPS[(offset + 1) % 4],
    ALL_CONCRETE_OPS[(offset + 2) % 4],
    ALL_CONCRETE_OPS[(offset + 3) % 4],
  ];
}

/**
 * Guarantees every remaining `null` cell in `grid` receives the smallest clean positive integer
 * that completes a valid connected 3-tile equation `[u, n1, n2]`, `[n1, u, n2]`, or `[n2, n1, u]`
 * using two already-filled adjacent tiles `n1` and `n2`.
 */
function fillRemainingCellsGuarantee(
  size: CrossBoardSize,
  grid: Array<number | null>,
  operation: Operation,
  plantedUndirected: Set<string>,
  rng: Rng
): void {
  const neighbors = NEIGHBOR_CACHE[size];
  let safety = size * 3;
  while (safety-- > 0) {
    const emptyIdx = grid.findIndex((v) => v === null);
    if (emptyIdx < 0) return;

    // Pick an empty tile that already touches a filled tile (always exists once >= 1 tile is filled)
    const emptyWithFilledNeighbor: number[] = [];
    for (let u = 0; u < size; u++) {
      if (grid[u] === null && neighbors[u].some((n) => grid[n] !== null)) {
        emptyWithFilledNeighbor.push(u);
      }
    }
    const u =
      emptyWithFilledNeighbor.length > 0
        ? emptyWithFilledNeighbor[Math.floor(rng() * emptyWithFilledNeighbor.length)]
        : emptyIdx;

    const ops = opsForStep(operation, safety, rng);
    const minVal = operation === 'mul' || operation === 'div' ? 2 : 1;
    let bestChoice: { val: number; key: string; penalty: number } | null = null;

    const consider = (
      i0: number,
      i1: number,
      i2: number,
      openSlot: 0 | 1 | 2,
      op: ConcreteOperation
    ) => {
      const a = openSlot === 0 ? null : grid[i0];
      const b = openSlot === 1 ? null : grid[i1];
      const c = openSlot === 2 ? null : grid[i2];
      const solved = solveSingleOpenSlot(op, a, b, c, openSlot);
      if (solved === null || !Number.isInteger(solved) || solved < minVal) return;
      const key = canonicalCrossLineKey(i0, i1, i2);
      if (plantedUndirected.has(key)) return;
      // Prefer compact values that aren't identical to immediate neighbors
      const dupNeighbor = neighbors[u].some((n) => grid[n] === solved) ? 25 : 0;
      const penalty = solved + dupNeighbor + rng() * 0.5;
      if (!bestChoice || penalty < bestChoice.penalty) {
        bestChoice = { val: solved, key, penalty };
      }
    };

    for (const n1 of neighbors[u]) {
      if (grid[n1] === null) continue;
      for (const n2 of neighbors[n1]) {
        if (n2 === u || grid[n2] === null) continue;
        for (const op of ops) {
          consider(u, n1, n2, 0, op);
          consider(n2, n1, u, 2, op);
        }
      }
      for (const n2 of neighbors[u]) {
        if (n2 <= n1 || grid[n2] === null) continue;
        for (const op of ops) {
          consider(n1, u, n2, 1, op);
          consider(n2, u, n1, 1, op);
        }
      }
    }

    if (bestChoice) {
      grid[u] = (bestChoice as { val: number; key: string }).val;
      plantedUndirected.add((bestChoice as { val: number; key: string }).key);
    } else {
      // Only reachable if grid was completely empty; seed one random tile
      grid[u] = 2 + Math.floor(rng() * 6);
    }
  }
}

/**
 * Procedurally generates a fresh, randomized cross-number honeycomb board (zero fixed bank).
 * Supports both straight and turning 3-tile connected paths and builds a randomized spanning
 * cover so **every single tile** (`coveredCount === size`) participates in at least one valid
 * equation matching the active operation. Because solved tiles can always be crossed, players
 * can never get stuck regardless of solve order.
 */
export function generateCrossBoard(options: {
  id: number;
  size: CrossBoardSize;
  operation: Operation;
  mathLevel: MathLevel;
  previousSignature?: string;
  rng?: Rng;
}): CrossBoard {
  const { id, size, operation, mathLevel, previousSignature } = options;
  let rng: Rng;
  if (options.rng) {
    rng = options.rng;
  } else {
    // Seed once from Web Crypto-backed defaultRandom so every board is cryptographically fresh without per-step syscall latency
    let state = ((Math.floor(defaultRandom() * 0xffffffff) ^ Math.imul(id | 0, 2654435761)) >>> 0) || 1;
    rng = () => {
      state |= 0;
      state = (state + 0x6d2b79f5) | 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const allTriples = getConnectedTriples(size);
  const neighbors = NEIGHBOR_CACHE[size];

  let bestComplete: CrossBoard | null = null;
  let bestCompleteScore = -Infinity;
  let completeFound = 0;

  let bestPartial: {
    grid: Array<number | null>;
    remaining: number;
    plantedUndirected: Set<string>;
    plantedTurns: number;
    intersections: number;
  } | null = null;

  for (let attempt = 0; attempt < 80; attempt++) {
    const grid = new Array<number | null>(size).fill(null);
    const freq = new Map<number, number>();
    const plantedUndirected = new Set<string>();
    const plantedEqStrings = new Set<string>();
    let plantedCount = 0;
    let plantedTurns = 0;
    let intersections = 0;
    let remaining: number = size;

    const shuffled = shuffleInPlace([...allTriples], rng);

    while (remaining > 0) {
      // Compute uncovered degree for Warnsdorff-style pocket avoidance
      let minDeg = 7;
      for (let u = 0; u < size; u++) {
        if (grid[u] !== null) continue;
        let deg = 0;
        for (const n of neighbors[u]) {
          if (grid[n] === null) deg++;
        }
        if (deg < minDeg) minDeg = deg;
      }

      const candidates: Array<{
        triple: CrossTriple;
        emptyCount: number;
        filledSlots: Array<0 | 1 | 2>;
        openSlot: 0 | 1 | 2;
        priority: number;
      }> = [];

      const wantTurn = plantedTurns < Math.ceil((plantedCount + 1) * 0.62);

      for (let ti = 0; ti < shuffled.length; ti++) {
        const t = shuffled[ti];
        if (plantedUndirected.has(t.undirectedKey)) continue;
        const [i0, i1, i2] = t.indices;
        const filledSlots: Array<0 | 1 | 2> = [];
        let openSlot: 0 | 1 | 2 = 0;
        if (grid[i0] !== null) filledSlots.push(0);
        else openSlot = 0;
        if (grid[i1] !== null) filledSlots.push(1);
        else openSlot = 1;
        if (grid[i2] !== null) filledSlots.push(2);
        else openSlot = 2;

        const emptyCount = 3 - filledSlots.length;
        if (emptyCount === 0) continue;

        let touchesMinDeg = false;
        if (remaining < size && minDeg <= 1) {
          for (const idx of t.indices) {
            if (grid[idx] !== null) continue;
            let deg = 0;
            for (const n of neighbors[idx]) {
              if (grid[n] === null) deg++;
            }
            if (deg === minDeg) {
              touchesMinDeg = true;
              break;
            }
          }
        }

        let priority = rng() * 6.5;
        if (plantedCount === 0) {
          priority += emptyCount === 3 ? 20 : 0;
        } else if (minDeg === 0 && touchesMinDeg) {
          priority += 48; // Close isolated pocket immediately while options are abundant
        } else if (emptyCount === 2) {
          priority += 19 + (touchesMinDeg ? 10 : 0); // 1 crossing anchor + 2 fresh tiles
        } else if (emptyCount === 3) {
          priority += 13 + (touchesMinDeg ? 8 : 0);
        } else {
          // emptyCount === 1 (2 filled anchors)
          priority += 5 + (touchesMinDeg ? 18 : 0);
        }

        if (!t.isStraight && wantTurn) priority += 5.5;
        if (t.isStraight && !wantTurn) priority += 2.5;

        candidates.push({ triple: t, emptyCount, filledSlots, openSlot, priority });
      }

      if (candidates.length === 0) break;
      candidates.sort((a, b) => b.priority - a.priority);

      const stepOps = opsForStep(operation, plantedCount, rng);
      let placed = false;

      for (let ci = 0; ci < candidates.length && !placed; ci++) {
        const cand = candidates[ci];
        const { triple, emptyCount, filledSlots, openSlot } = cand;
        const [i0, i1, i2] = triple.indices;

        for (const op of stepOps) {
          let eq: [number, number, number] | null = null;

          if (emptyCount === 3) {
            let bestPenalty = Infinity;
            for (let tries = 0; tries < 10; tries++) {
              const sample = sampleConcreteEquation(op, mathLevel, rng);
              const sig = `${sample[0]}:${op}:${sample[1]}=${sample[2]}`;
              if (plantedEqStrings.has(sig)) continue;
              const pen =
                (freq.get(sample[0]) ?? 0) +
                (freq.get(sample[1]) ?? 0) +
                (freq.get(sample[2]) ?? 0) +
                (sample[0] === sample[1] ? 2 : 0);
              if (pen < bestPenalty) {
                bestPenalty = pen;
                eq = sample;
                if (pen === 0) break;
              }
            }
          } else if (emptyCount === 2) {
            const slot = filledSlots[0];
            const anchor = grid[triple.indices[slot]]!;
            let bestPenalty = Infinity;
            for (let tries = 0; tries < 14; tries++) {
              const sample = sampleAnchoredEquation(op, mathLevel, slot, anchor, rng);
              if (!sample) break;
              const sig = `${sample[0]}:${op}:${sample[1]}=${sample[2]}`;
              if (plantedEqStrings.has(sig)) continue;
              const pen =
                (freq.get(sample[0]) ?? 0) +
                (freq.get(sample[1]) ?? 0) +
                (freq.get(sample[2]) ?? 0);
              if (pen < bestPenalty) {
                bestPenalty = pen;
                eq = sample;
                if (pen <= 1) break;
              }
            }
          } else {
            // emptyCount === 1
            const solved = solveSingleOpenSlot(op, grid[i0], grid[i1], grid[i2], openSlot);
            const [minV, maxV] = levelValueBounds(op, mathLevel);
            if (solved !== null && Number.isInteger(solved) && solved >= minV && solved <= maxV) {
              const candidateEq: [number, number, number] = [
                openSlot === 0 ? solved : grid[i0]!,
                openSlot === 1 ? solved : grid[i1]!,
                openSlot === 2 ? solved : grid[i2]!,
              ];
              const sig = `${candidateEq[0]}:${op}:${candidateEq[1]}=${candidateEq[2]}`;
              if (
                !plantedEqStrings.has(sig) &&
                evaluateCrossEquation(candidateEq[0], candidateEq[1], candidateEq[2], op).valid
              ) {
                eq = candidateEq;
              }
            }
          }

          if (eq) {
            for (let k = 0; k < 3; k++) {
              const idx = triple.indices[k];
              if (grid[idx] === null) {
                grid[idx] = eq[k];
                freq.set(eq[k], (freq.get(eq[k]) ?? 0) + 1);
                remaining--;
              }
            }
            plantedUndirected.add(triple.undirectedKey);
            plantedEqStrings.add(`${eq[0]}:${op}:${eq[1]}=${eq[2]}`);
            plantedCount++;
            if (!triple.isStraight) plantedTurns++;
            if (filledSlots.length >= 1) intersections += filledSlots.length;
            placed = true;
            break;
          }
        }
      }

      if (!placed) break;
    }

    if (remaining === 0) {
      const values = grid as number[];
      const sig = values.join(',');
      const validLines = countValidLines(size, values, operation, plantedUndirected);
      const coveredCount = countCoveredTiles(validLines);
      if (coveredCount === size) {
        const distinctValues = new Set(values).size;
        let maxFreq = 0;
        freq.forEach((c) => {
          if (c > maxFreq) maxFreq = c;
        });
        const uniqueUndirectedValid = new Set(validLines.map((l) => l.undirectedKey)).size;
        const turnBonus = Math.min(plantedTurns, Math.ceil(size * 0.45)) * 4;
        const sameAsPrevPenalty = previousSignature && sig === previousSignature ? -1000 : 0;
        const dupSpamPenalty = maxFreq > 4 ? (maxFreq - 4) * 14 : 0;
        const idealDensity = size * 1.1;
        const densityPenalty = Math.abs(uniqueUndirectedValid - idealDensity) * 0.45;
        const score =
          distinctValues * 4.5 +
          turnBonus +
          Math.min(intersections, size) * 1.5 -
          dupSpamPenalty -
          densityPenalty +
          sameAsPrevPenalty;

        const board: CrossBoard = {
          id,
          size,
          operation,
          mathLevel,
          targetCount: size,
          values,
          validLines,
          plantedKeys: Array.from(plantedUndirected),
          plantedTurns,
          plantedIntersections: intersections,
          coveredCount,
        };

        completeFound++;
        if (score > bestCompleteScore) {
          bestCompleteScore = score;
          bestComplete = board;
        }
        if (completeFound >= 8 && sig !== previousSignature) {
          return bestComplete!;
        }
      }
    } else if (!bestPartial || remaining < bestPartial.remaining) {
      bestPartial = {
        grid: [...grid],
        remaining,
        plantedUndirected: new Set(plantedUndirected),
        plantedTurns,
        intersections,
      };
    }
  }

  if (bestComplete) return bestComplete;

  // Guaranteed fallback: close any remaining uncovered tiles with the smallest valid exact integers
  const fallback = bestPartial ?? {
    grid: new Array<number | null>(size).fill(null),
    remaining: size,
    plantedUndirected: new Set<string>(),
    plantedTurns: 0,
    intersections: 0,
  };
  fillRemainingCellsGuarantee(size, fallback.grid, operation, fallback.plantedUndirected, rng);
  const values = fallback.grid.map((v) => v ?? 2);
  const validLines = countValidLines(size, values, operation, fallback.plantedUndirected);
  return {
    id,
    size,
    operation,
    mathLevel,
    targetCount: size,
    values,
    validLines,
    plantedKeys: Array.from(fallback.plantedUndirected),
    plantedTurns: fallback.plantedTurns,
    plantedIntersections: fallback.intersections,
    coveredCount: countCoveredTiles(validLines),
  };
}

/**
 * Finds all cell indices where the newly solved path overlaps any previously solved path.
 */
export function findSharedCrossTiles(
  indices: readonly [number, number, number],
  solvedLines: readonly Pick<CrossSolvedLine, 'indices'>[]
): number[] {
  const solvedCells = new Set<number>();
  for (const line of solvedLines) {
    solvedCells.add(line.indices[0]);
    solvedCells.add(line.indices[1]);
    solvedCells.add(line.indices[2]);
  }
  const shared: number[] = [];
  for (const idx of indices) {
    if (solvedCells.has(idx)) shared.push(idx);
  }
  return shared;
}

/**
 * Returns the number of unique tiles covered across all solved paths so far.
 */
export function countSolvedCrossTiles(
  solvedLines: readonly Pick<CrossSolvedLine, 'indices'>[]
): number {
  const solvedCells = new Set<number>();
  for (const line of solvedLines) {
    solvedCells.add(line.indices[0]);
    solvedCells.add(line.indices[1]);
    solvedCells.add(line.indices[2]);
  }
  return solvedCells.size;
}

/**
 * Counts distinct (undirected) valid 3-tile connected equations still unfound on the board.
 */
export function countRemainingCrossLinks(
  board: Pick<CrossBoard, 'validLines'>,
  solvedKeys: ReadonlySet<string>
): number {
  const remaining = new Set<string>();
  for (const line of board.validLines) {
    if (!solvedKeys.has(line.undirectedKey)) {
      remaining.add(line.undirectedKey);
    }
  }
  return remaining.size;
}

/**
 * Returns true if at least one unfound valid 3-tile connected equation can still be linked.
 */
export function hasRemainingCrossLink(
  board: Pick<CrossBoard, 'validLines'>,
  solvedKeys: ReadonlySet<string>
): boolean {
  for (const line of board.validLines) {
    if (!solvedKeys.has(line.undirectedKey)) return true;
  }
  return false;
}

/**
 * Computes points earned for completing a cross equation (base + chain streak + intersection bonus).
 */
export function computeCrossPoints(params: {
  streakBefore: number;
  sharedCount: number;
}): { total: number; base: number; streakBonus: number; crossBonus: number } {
  const steps = Math.min(Math.max(0, params.streakBefore), CROSS_MAX_STREAK_STEPS);
  const base = CROSS_BASE_POINTS;
  const streakBonus = steps * CROSS_STREAK_STEP;
  const crossBonus = Math.max(0, params.sharedCount) * CROSS_INTERSECTION_BONUS;
  return { total: base + streakBonus + crossBonus, base, streakBonus, crossBonus };
}

/**
 * Picks a helpful unfound valid path for the optional Hint button,
 * strongly prioritizing paths that cover the most currently unsolved tiles
 * (so the player can always finish the entire hive), breaking ties by planted & intersecting paths.
 */
export function pickHintLine(
  board: CrossBoard,
  solvedLines: readonly CrossSolvedLine[]
): CrossEquationMatch | null {
  const solvedKeys = new Set(solvedLines.map((l) => l.undirectedKey));
  const remaining = board.validLines.filter((l) => !solvedKeys.has(l.undirectedKey));
  if (remaining.length === 0) return null;

  const solvedCells = new Set<number>();
  for (const s of solvedLines) {
    solvedCells.add(s.indices[0]);
    solvedCells.add(s.indices[1]);
    solvedCells.add(s.indices[2]);
  }

  let best = remaining[0];
  let bestRank = -1;
  for (const line of remaining) {
    let overlap = 0;
    let fresh = 0;
    for (const idx of line.indices) {
      if (solvedCells.has(idx)) overlap++;
      else fresh++;
    }
    // Never waste a hint on a 0-fresh-tile bonus path while unsolved tiles remain
    const rank = fresh * 16 + (line.planted ? 6 : 0) + (overlap > 0 && fresh > 0 ? 4 : 0);
    if (rank > bestRank) {
      bestRank = rank;
      best = line;
    }
  }
  return best;
}

/**
 * Builds the connected honeycomb layout (active tiles, surrounding dormant sockets,
 * and unique seam edges) scaled cleanly inside (width x height).
 */
export function buildCrossHexLayout(
  size: CrossBoardSize,
  width: number,
  height: number,
  padding = 12,
  fitToBounds = false
): CrossHexLayout {
  const coords = CROSS_COORDS[size];
  const cfg = CROSS_BOARD_CONFIG[size];
  const unitPts = coords.map((c) => axialToUnitPixel(c.q, c.r));

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const halfW = SQRT3 / 2;
  const halfH = 1;

  for (const p of unitPts) {
    if (p.x - halfW < minX) minX = p.x - halfW;
    if (p.x + halfW > maxX) maxX = p.x + halfW;
    if (p.y - halfH < minY) minY = p.y - halfH;
    if (p.y + halfH > maxY) maxY = p.y + halfH;
  }

  const unitSpanX = maxX - minX;
  const unitSpanY = maxY - minY;
  const unitCenterX = (minX + maxX) / 2;
  const unitCenterY = (minY + maxY) / 2;

  const chassisPad = 0.16;
  const availW = Math.max(120, width - padding * 2);
  const availH = Math.max(120, height - padding * 2);
  const radiusByW = availW / (unitSpanX + chassisPad * 2);
  const radiusByH = availH / (unitSpanY + chassisPad * 2);
  const hexRadius = Math.max(18, Math.min(radiusByW, radiusByH, fitToBounds ? Infinity : cfg.maxRadius));

  const centerX = width / 2;
  const centerY = height / 2;

  const coordToIndex = new Map<string, number>();
  coords.forEach((c, idx) => coordToIndex.set(coordKey(c.q, c.r), idx));

  const cells: HexCellLayout[] = coords.map((c, idx) => {
    const up = unitPts[idx];
    const cx = centerX + (up.x - unitCenterX) * hexRadius;
    const cy = centerY + (up.y - unitCenterY) * hexRadius;
    const neighbors: number[] = [];
    for (const d of CROSS_AXIAL_DIRS) {
      const nIdx = coordToIndex.get(coordKey(c.q + d.q, c.r + d.r));
      if (nIdx !== undefined) neighbors.push(nIdx);
    }
    return {
      index: idx,
      keyLabel: '',
      q: c.q,
      r: c.r,
      cx,
      cy,
      radius: hexRadius,
      vertices: pointyHexVertices(cx, cy, hexRadius),
      neighbors,
      isCenter: c.q === 0 && c.r === 0,
    };
  });

  // Ring-1 dormant structural sockets around the active cluster
  const dormantMap = new Map<string, { q: number; r: number }>();
  for (const c of coords) {
    for (const d of CROSS_AXIAL_DIRS) {
      const nq = c.q + d.q;
      const nr = c.r + d.r;
      const k = coordKey(nq, nr);
      if (!coordToIndex.has(k) && !dormantMap.has(k)) {
        dormantMap.set(k, { q: nq, r: nr });
      }
    }
  }

  const dormant: DormantHexLayout[] = Array.from(dormantMap.entries()).map(([id, dc]) => {
    const up = axialToUnitPixel(dc.q, dc.r);
    const cx = centerX + (up.x - unitCenterX) * hexRadius;
    const cy = centerY + (up.y - unitCenterY) * hexRadius;
    let nearestActiveIndex = 0;
    let bestDist = Infinity;
    for (let i = 0; i < coords.length; i++) {
      const dist = hexDistance(dc, coords[i]);
      if (dist < bestDist) {
        bestDist = dist;
        nearestActiveIndex = i;
      }
    }
    return {
      id,
      q: dc.q,
      r: dc.r,
      cx,
      cy,
      radius: hexRadius,
      vertices: pointyHexVertices(cx, cy, hexRadius),
      ring: 1,
      nearestActiveIndex,
    };
  });

  const edgeDirs: readonly AxialCoord[] = [
    { q: 1, r: -1 },
    { q: 1, r: 0 },
    { q: 0, r: 1 },
    { q: -1, r: 1 },
    { q: -1, r: 0 },
    { q: 0, r: -1 },
  ];
  const edgeMap = new Map<string, HexSeamEdge>();
  const edgeCoordKey = (aq: number, ar: number, bq: number, br: number): string => {
    const ka = `${aq},${ar}`;
    const kb = `${bq},${br}`;
    return ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
  };

  for (const cell of cells) {
    for (let i = 0; i < 6; i++) {
      const dir = edgeDirs[i];
      const nq = cell.q + dir.q;
      const nr = cell.r + dir.r;
      const ek = edgeCoordKey(cell.q, cell.r, nq, nr);
      if (edgeMap.has(ek)) continue;
      const nIdx = coordToIndex.get(coordKey(nq, nr));
      const v1 = cell.vertices[i];
      const v2 = cell.vertices[(i + 1) % 6];
      edgeMap.set(ek, {
        id: nIdx !== undefined ? `in:${Math.min(cell.index, nIdx)}-${Math.max(cell.index, nIdx)}` : `out:${cell.index}-${i}`,
        x1: v1.x,
        y1: v1.y,
        x2: v2.x,
        y2: v2.y,
        cellA: nIdx !== undefined ? Math.min(cell.index, nIdx) : cell.index,
        cellB: nIdx !== undefined ? Math.max(cell.index, nIdx) : -1,
        kind: nIdx !== undefined ? 'inner' : 'outer',
      });
    }
  }

  return {
    size,
    width,
    height,
    hexRadius,
    hexWidth: SQRT3 * hexRadius,
    hexHeight: 2 * hexRadius,
    cells,
    dormant,
    edges: Array.from(edgeMap.values()),
    centerX,
    centerY,
  };
}

/**
 * Clean illustrative showcase board for the StartScreen Cross Link carousel slide.
 * Shows two crisp intersecting equations matching the player's currently chosen operation.
 */
export function getShowcaseCrossData(operation: Operation): {
  values: number[];
  primaryLine: readonly [number, number, number];
  secondaryLine: readonly [number, number, number];
  primaryOp: ConcreteOperation;
  secondaryOp: ConcreteOperation;
  exampleText: string;
} {
  // 10-tile 3-4-3 indices:
  // row -1: 0:(0,-1), 1:(1,-1), 2:(2,-1)
  // row  0: 3:(-1,0), 4:(0,0),  5:(1,0), 6:(2,0)
  // row  1: 7:(-1,1), 8:(0,1),  9:(1,1)
  // Straight horizontal line: [3, 4, 5]
  // Turning 120° chevron crossing 4: [1, 4, 8] (1:(1,-1) -> 4:(0,0) -> 8:(0,1))
  if (operation === 'sub') {
    return {
      values: [2, 11, 8, 9, 4, 5, 13, 6, 7, 3],
      primaryLine: [3, 4, 5],
      secondaryLine: [1, 4, 8],
      primaryOp: 'sub',
      secondaryOp: 'sub',
      exampleText: '9 − 4 = 5',
    };
  }
  if (operation === 'mul') {
    return {
      values: [9, 2, 5, 3, 4, 12, 7, 6, 8, 15],
      primaryLine: [3, 4, 5],
      secondaryLine: [1, 4, 8],
      primaryOp: 'mul',
      secondaryOp: 'mul',
      exampleText: '3 × 4 = 12',
    };
  }
  if (operation === 'div') {
    return {
      values: [5, 8, 9, 12, 4, 3, 6, 7, 2, 10],
      primaryLine: [3, 4, 5],
      secondaryLine: [1, 4, 8],
      primaryOp: 'div',
      secondaryOp: 'div',
      exampleText: '12 ÷ 4 = 3',
    };
  }
  if (operation === 'mixed') {
    return {
      values: [6, 2, 9, 3, 4, 7, 11, 5, 8, 1],
      primaryLine: [3, 4, 5],
      secondaryLine: [1, 4, 8],
      primaryOp: 'add',
      secondaryOp: 'mul',
      exampleText: '3 + 4 = 7',
    };
  }
  // default: add — [3,4,5]: 3 + 4 = 7 (straight); [1,4,8]: 2 + 4 = 6 (turns at 4!)
  return {
    values: [9, 2, 5, 3, 4, 7, 11, 8, 6, 1],
    primaryLine: [3, 4, 5],
    secondaryLine: [1, 4, 8],
    primaryOp: 'add',
    secondaryOp: 'add',
    exampleText: '3 + 4 = 7',
  };
}
