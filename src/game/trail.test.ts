import assert from 'node:assert/strict';
import test from 'node:test';
import { areCrossNeighbors } from './cross';
import { settingsBestKey, summarizeRound, createInitialStats } from './rules';
import { sanitizeSettings } from './storage';
import {
  TRAIL_BOARD_CLEAR_BASE,
  TRAIL_STEP_POINTS,
  computeTrailStepPoints,
  evaluateTrailStep,
  findNextTrailCell,
  generateTrailBoard,
  getShowcaseTrailData,
} from './trail';
import { CROSS_BOARD_SIZES, DEFAULT_TRAIL_ORDER, DEFAULT_SETTINGS, TRAIL_ORDERS } from './types';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('Order Trail generates 100% solvable Hamiltonian hives across all sizes, levels, and orders', () => {
  const rng = mulberry32(4242);
  assert.deepEqual([...TRAIL_ORDERS], ['asc', 'desc']);
  assert.equal(DEFAULT_SETTINGS.trailOrder, DEFAULT_TRAIL_ORDER);

  for (const size of CROSS_BOARD_SIZES) {
    for (const mathLevel of ['beginner', 'standard', 'challenge'] as const) {
      for (const order of TRAIL_ORDERS) {
        for (let boardId = 1; boardId <= 3; boardId++) {
          const board = generateTrailBoard({ id: boardId, size, order, mathLevel, rng });
          assert.equal(board.values.length, size);
          assert.equal(board.orderedValues.length, size);
          assert.equal(board.solutionPath.length, size);
          assert.equal(new Set(board.solutionPath).size, size, 'solution path must visit every cell once');
          assert.equal(new Set(board.values).size, size, 'all hive numbers must be distinct');

          for (let i = 0; i < size; i++) {
            const cellIdx = board.solutionPath[i];
            assert.equal(board.values[cellIdx], board.orderedValues[i]);
            if (i > 0) {
              assert.ok(
                areCrossNeighbors(size, board.solutionPath[i - 1], cellIdx),
                `step ${i - 1} -> ${i} must be adjacent on size ${size}`
              );
              if (order === 'asc') {
                assert.ok(
                  board.orderedValues[i] > board.orderedValues[i - 1],
                  'ascending order must strictly increase'
                );
              } else {
                assert.ok(
                  board.orderedValues[i] < board.orderedValues[i - 1],
                  'descending order must strictly decrease'
                );
              }
            }
          }
        }
      }
    }
  }
});

test('Order Trail evaluates starts, ordered steps, backtracking, wrong neighbors, and clears', () => {
  const board = getShowcaseTrailData('asc');
  assert.deepEqual(board.orderedValues, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

  const startCell = findNextTrailCell(board, []);
  assert.equal(startCell, board.solutionPath[0]);

  // Wrong start
  const wrongStart = evaluateTrailStep(board, [], board.solutionPath[1]);
  assert.equal(wrongStart.status, 'wrong');
  if (wrongStart.status === 'wrong') {
    assert.equal(wrongStart.reason, 'start');
    assert.equal(wrongStart.expectedValue, 1);
  }

  // Valid full drag along solution path
  const locked: number[] = [];
  for (let i = 0; i < board.solutionPath.length; i++) {
    const cell = board.solutionPath[i];
    const check = evaluateTrailStep(board, locked, cell);
    assert.equal(check.status, 'correct');
    if (check.status === 'correct') {
      assert.equal(check.isBoardClear, i === board.size - 1);
    }
    locked.push(cell);
    // Test backtrack once mid-trail
    if (i === 2) {
      const bt = evaluateTrailStep(board, locked, locked[i - 1]);
      assert.equal(bt.status, 'backtrack');
    }
  }
  assert.equal(findNextTrailCell(board, locked), null);

  // Descending showcase flips exact direction
  const desc = getShowcaseTrailData('desc');
  assert.deepEqual(desc.orderedValues, [10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
  assert.equal(desc.values[desc.solutionPath[0]], 10);
  assert.equal(desc.values[desc.solutionPath[9]], 1);

  // Ignore non-adjacent jump mid-trail
  const mid = [desc.solutionPath[0]];
  assert.equal(evaluateTrailStep(desc, mid, desc.solutionPath[5]).status, 'ignore');

  // Scoring includes base, capped streak bonus, and hive clear bonus
  const s1 = computeTrailStepPoints({ streakBefore: 0, isBoardClear: false, boardSize: 19 });
  assert.equal(s1.total, TRAIL_STEP_POINTS);
  const clear = computeTrailStepPoints({ streakBefore: 5, isBoardClear: true, boardSize: 19 });
  assert.equal(clear.clearBonus, TRAIL_BOARD_CLEAR_BASE + 190);
  assert.equal(clear.total, TRAIL_STEP_POINTS + 50 + TRAIL_BOARD_CLEAR_BASE + 190);
});

test('Order Trail settings sanitize cleanly, build distinct keys, and apply difficulty multipliers', () => {
  const missing = sanitizeSettings({ mode: 'trail' });
  assert.equal(missing.mode, 'trail');
  assert.equal(missing.trailOrder, 'asc');

  const desc = sanitizeSettings({ mode: 'trail', trailOrder: 'desc', crossSize: 24 });
  assert.equal(desc.trailOrder, 'desc');
  assert.equal(desc.crossSize, 24);

  const invalid = sanitizeSettings({ mode: 'trail', trailOrder: 'zigzag' });
  assert.equal(invalid.trailOrder, 'asc');

  assert.notEqual(
    settingsBestKey({ ...DEFAULT_SETTINGS, mode: 'trail', trailOrder: 'asc' }),
    settingsBestKey({ ...DEFAULT_SETTINGS, mode: 'trail', trailOrder: 'desc' })
  );

  const stats = { ...createInitialStats(), score: 1000, correct: 10, wrong: 0 };
  const summary = summarizeRound(stats, 10, {
    ...DEFAULT_SETTINGS,
    mode: 'trail',
    mathLevel: 'challenge',
    trackId: 'summit-trail',
    bpm: 124,
  });
  assert.equal(summary.score, 1300);
  assert.deepEqual(summary.difficultyScore, { base: 1000, multiplier: 1.3 });
});
