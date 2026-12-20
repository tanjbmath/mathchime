import { defaultRandom, shuffleInPlace, type Rng } from './questions';
import type { AxialCoord, HexPoint, SequenceRule } from './types';

export const SEQUENCE_ROUND_SECONDS = 60;
export const SEQUENCE_WAVE_SIZE = 7;
export const SEQUENCE_WAVE_CLEAR_BONUS = 250;
export const SEQUENCE_MAX_STREAK_STEPS = 12;
export const SEQUENCE_STREAK_STEP = 15;

export const SEQUENCE_RULE_META: Record<
  SequenceRule,
  { short: string; label: string; sample: string; badge: string }
> = {
  count: {
    short: '1·2·3',
    label: 'Count',
    sample: '1, 2, 3, 4…',
    badge: '1, 2, 3…',
  },
  odd: {
    short: 'Odd',
    label: 'Odd',
    sample: '1, 3, 5, 7…',
    badge: 'Odd only',
  },
  even: {
    short: 'Even',
    label: 'Even',
    sample: '2, 4, 6, 8…',
    badge: 'Even only',
  },
  prime: {
    short: 'Prime',
    label: 'Prime',
    sample: '2, 3, 5, 7, 11…',
    badge: 'Primes only',
  },
};

export function isPrime(n: number): boolean {
  if (!Number.isInteger(n) || n < 2) return false;
  if (n === 2) return true;
  if (n % 2 === 0) return false;
  const limit = Math.floor(Math.sqrt(n));
  for (let d = 3; d <= limit; d += 2) {
    if (n % d === 0) return false;
  }
  return true;
}

const PRIME_CACHE: number[] = [2, 3, 5, 7, 11, 13, 17];

function getNthPrime(index: number): number {
  const idx = Math.max(0, Math.floor(index));
  while (PRIME_CACHE.length <= idx) {
    let candidate = PRIME_CACHE[PRIME_CACHE.length - 1] + 2;
    while (!isPrime(candidate)) {
      candidate += 2;
    }
    PRIME_CACHE.push(candidate);
  }
  return PRIME_CACHE[idx];
}

/**
 * Returns the 0-based sequence term for the active rule.
 * - count: 1, 2, 3, 4, ...
 * - odd:   1, 3, 5, 7, ...
 * - even:  2, 4, 6, 8, ...
 * - prime: 2, 3, 5, 7, 11, ...
 */
export function nthSequenceValue(rule: SequenceRule, index: number): number {
  const i = Math.max(0, Math.floor(index));
  switch (rule) {
    case 'odd':
      return i * 2 + 1;
    case 'even':
      return (i + 1) * 2;
    case 'prime':
      return getNthPrime(i);
    case 'count':
    default:
      return i + 1;
  }
}

export function buildSequenceSlice(
  rule: SequenceRule,
  startIndex: number,
  count: number
): number[] {
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    out.push(nthSequenceValue(rule, startIndex + i));
  }
  return out;
}

export interface SequenceWave {
  waveNumber: number; // 1-based
  rule: SequenceRule;
  startIndex: number; // 0-based global sequence index
  orderedValues: number[]; // exact 7 targets in ascending order
  tiles: number[]; // shuffled placement across the 7 flat-top hive cells
}

/**
 * Builds a 7-tile wave of consecutive sequence terms shuffled across the hive.
 * Never deals tiles strictly in sorted reading order so scanning stays engaging.
 */
export function buildSequenceWave(
  rule: SequenceRule,
  waveNumber: number,
  rng: Rng = defaultRandom
): SequenceWave {
  const wn = Math.max(1, Math.floor(waveNumber));
  const startIndex = (wn - 1) * SEQUENCE_WAVE_SIZE;
  const orderedValues = buildSequenceSlice(rule, startIndex, SEQUENCE_WAVE_SIZE);
  const tiles = [...orderedValues];

  for (let attempt = 0; attempt < 6; attempt++) {
    shuffleInPlace(tiles, rng);
    const isSorted = tiles.every((v, idx) => v === orderedValues[idx]);
    if (!isSorted) break;
  }
  if (tiles.every((v, idx) => v === orderedValues[idx])) {
    const tmp = tiles[0];
    tiles[0] = tiles[tiles.length - 1];
    tiles[tiles.length - 1] = tmp;
  }

  return {
    waveNumber: wn,
    rule,
    startIndex,
    orderedValues,
    tiles,
  };
}

export type SequenceTimingTier = 'perfect' | 'great' | 'good';

export interface SequenceTimingResult {
  tier: SequenceTimingTier;
  distance: number; // 0 = dead on beat, 0.5 = mid off-beat
  basePoints: number;
  label: string;
  advancesStreak: boolean;
}

/**
 * Evaluates a tap's proximity to the nearest beat pulse (0..1 phase within beat).
 * Right numbers ALWAYS advance smoothly; hitting closer to the beat yields bigger
 * points, combo growth, and stronger visual bursts.
 */
export function evaluateSequenceBeatTiming(beatPhase: number): SequenceTimingResult {
  const wrapped = ((beatPhase % 1) + 1) % 1;
  const dist = Math.min(wrapped, 1 - wrapped);
  if (dist <= 0.22) {
    return {
      tier: 'perfect',
      distance: dist,
      basePoints: 120,
      label: 'PERFECT',
      advancesStreak: true,
    };
  }
  if (dist <= 0.36) {
    return {
      tier: 'great',
      distance: dist,
      basePoints: 90,
      label: 'GREAT',
      advancesStreak: true,
    };
  }
  return {
    tier: 'good',
    distance: dist,
    basePoints: 60,
    label: 'GOOD',
    advancesStreak: false,
  };
}

export function computeSequenceHitPoints(params: {
  tier: SequenceTimingTier;
  streakBefore: number;
  isWaveClear: boolean;
}): { total: number; base: number; streakBonus: number; waveBonus: number } {
  const base = params.tier === 'perfect' ? 120 : params.tier === 'great' ? 90 : 60;
  const steps = Math.min(Math.max(0, params.streakBefore), SEQUENCE_MAX_STREAK_STEPS);
  const streakBonus = steps * SEQUENCE_STREAK_STEP;
  const waveBonus = params.isWaveClear ? SEQUENCE_WAVE_CLEAR_BONUS : 0;
  return {
    total: base + streakBonus + waveBonus,
    base,
    streakBonus,
    waveBonus,
  };
}

/**
 * Flat-top axial coordinates for the 7-tile Pulse Count reactor flower.
 * Reading order: top -> upper-left, upper-right -> center -> lower-left, lower-right -> bottom.
 * Gives keys 1–7 a super natural spatial mapping and a visually distinct silhouette
 * from the pointy-top Beat Tap and Cross Link honeycombs.
 */
export const PRISM_AXIAL_COORDS: readonly AxialCoord[] = [
  { q: 0, r: -1 },  // 0: top (key 1)
  { q: -1, r: 0 },  // 1: upper-left (key 2)
  { q: 1, r: -1 },  // 2: upper-right (key 3)
  { q: 0, r: 0 },   // 3: center (key 4)
  { q: -1, r: 1 },  // 4: lower-left (key 5)
  { q: 1, r: 0 },   // 5: lower-right (key 6)
  { q: 0, r: 1 },   // 6: bottom (key 7)
];

const SQRT3 = Math.sqrt(3);

export function flatHexVertices(cx: number, cy: number, radius: number): HexPoint[] {
  const verts: HexPoint[] = [];
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 180) * (60 * i);
    verts.push({
      x: cx + radius * Math.cos(angle),
      y: cy + radius * Math.sin(angle),
    });
  }
  return verts;
}

function flatAxialToUnitPixel(q: number, r: number): HexPoint {
  return {
    x: 1.5 * q,
    y: SQRT3 * (r + q / 2),
  };
}

export interface PrismCellLayout {
  index: number;
  keyLabel: string;
  q: number;
  r: number;
  cx: number;
  cy: number;
  radius: number;
  vertices: HexPoint[];
  isCenter: boolean;
}

export interface PrismClusterLayout {
  width: number;
  height: number;
  centerX: number;
  centerY: number;
  hexRadius: number;
  ringRadius: number;
  cells: PrismCellLayout[];
}

/**
 * Builds the flat-top 7-cell Prism Reactor flower layout, keeping clean room
 * around the perimeter for the counter-rotating radar ring and beat markers.
 */
export function buildPrismHexLayout(
  width: number,
  height: number,
  padding = 20,
  fitToBounds = false
): PrismClusterLayout {
  const availW = Math.max(120, width - padding * 2);
  const availH = Math.max(120, height - padding * 2);
  // Outer radar ring radius is roughly 3.12 * hexRadius (flat-top flower spans ~5.0 wide x ~5.2 tall)
  const minDim = Math.min(availW, availH);
  const radiusByBounds = minDim / 6.18;
  const maxComfortable = fitToBounds ? Infinity : 82;
  const hexRadius = Math.max(24, Math.min(radiusByBounds, maxComfortable));

  const centerX = width / 2;
  const centerY = height / 2;
  const ringRadius = hexRadius * 2.86;

  // Slightly spaced gap (1.07x) so each crystal prism reads as an independent glowing key
  const spacing = 1.07;

  const cells: PrismCellLayout[] = PRISM_AXIAL_COORDS.map((c, idx) => {
    const up = flatAxialToUnitPixel(c.q, c.r);
    const cx = centerX + up.x * hexRadius * spacing;
    const cy = centerY + up.y * hexRadius * spacing;
    return {
      index: idx,
      keyLabel: String(idx + 1),
      q: c.q,
      r: c.r,
      cx,
      cy,
      radius: hexRadius * 0.94,
      vertices: flatHexVertices(cx, cy, hexRadius * 0.94),
      isCenter: c.q === 0 && c.r === 0,
    };
  });

  return {
    width,
    height,
    centerX,
    centerY,
    hexRadius,
    ringRadius,
    cells,
  };
}

/**
 * Deterministic showcase layout whose star-like numerical path sweeps across the flower
 * so the Start Screen carousel preview looks dramatic immediately.
 */
const SHOWCASE_ORDER_MAP = [0, 5, 4, 2, 1, 6, 3]; // maps sorted step -> tile index

export function getShowcaseSequenceWave(rule: SequenceRule): SequenceWave {
  const orderedValues = buildSequenceSlice(rule, 0, SEQUENCE_WAVE_SIZE);
  const tiles = new Array<number>(SEQUENCE_WAVE_SIZE).fill(0);
  orderedValues.forEach((val, stepIdx) => {
    tiles[SHOWCASE_ORDER_MAP[stepIdx]] = val;
  });
  return {
    waveNumber: 1,
    rule,
    startIndex: 0,
    orderedValues,
    tiles,
  };
}
