import assert from 'node:assert/strict';
import test from 'node:test';
import { getLeaderboard, getOverallBest, getPersonalBest, recordRoundBest } from './storage';
import { DEFAULT_SETTINGS, GAME_MODES } from './types';

function score(points: number, accuracy = 90, updatedAt = 1000) {
  return { score: points, accuracy, bestStreak: 5, correct: 6, updatedAt };
}

function withStore(run: (storage: Map<string, string>) => void) {
  const values = new Map<string, string>();
  const localStorage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  };
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { localStorage } });
  try {
    run(values);
  } finally {
    Reflect.deleteProperty(globalThis, 'window');
  }
}

test('existing configuration bests seed the right modes once, before a new record replaces one', () => {
  withStore(storage => {
    storage.set('tide-chime-bests-v1', JSON.stringify({
      overall: score(800),
      byConfig: {
        'add:beginner:5': score(350),
        'cross:sub:challenge:19': score(800),
        'seq:prime:standard': score(520),
      },
    }));
    assert.deepEqual(getLeaderboard().map(r => [r.mode, r.mathLevel, r.score]), [
      ['cross', 'challenge', 800], ['sequence', 'standard', 520], ['rhythm', 'beginner', 350],
    ]);
    assert.equal(recordRoundBest(DEFAULT_SETTINGS, score(500)).modeRank, 1);
    assert.equal(recordRoundBest(DEFAULT_SETTINGS, score(400)).modeRank, 2);
    assert.deepEqual(getLeaderboard().map(r => r.score), [800, 520, 500, 400, 350]);
    assert.equal(getPersonalBest(DEFAULT_SETTINGS)?.score, 500);
    assert.equal(getOverallBest()?.score, 800);
  });
});

test('top ten per mode survive larger scores in other modes and repeat rounds in the same setup', () => {
  withStore(() => {
    GAME_MODES.forEach((mode, i) => {
      for (let n = 12; n > 0; n--) {
        const result = recordRoundBest({ ...DEFAULT_SETTINGS, mode }, score(i * 100 + n));
        assert.equal(result.modeRank, n > 2 ? 13 - n : undefined);
      }
    });
    const scores = getLeaderboard();
    assert.equal(scores.length, 30);
    assert.deepEqual(scores.slice(0, 10).map(r => r.score), [212,211,210,209,208,207,206,205,204,203]);
    for (const mode of GAME_MODES) assert.equal(scores.filter(r => r.mode === mode).length, 10);
  });
});

test('tied scores rank by accuracy then earliest finish, excluding empty rounds and bad saves', () => {
  withStore(storage => {
    storage.set('tide-chime-bests-v1', JSON.stringify({ leaders: [null, {}, { score: -1 }] }));
    assert.equal(recordRoundBest(DEFAULT_SETTINGS, score(0)).modeRank, undefined);
    assert.deepEqual(getLeaderboard(), []);
    recordRoundBest(DEFAULT_SETTINGS, score(100, 80, 10));
    recordRoundBest(DEFAULT_SETTINGS, score(100, 100, 30));
    recordRoundBest(DEFAULT_SETTINGS, score(100, 100, 20));
    assert.deepEqual(getLeaderboard().map(r => r.updatedAt), [20, 30, 10]);
  });
});
