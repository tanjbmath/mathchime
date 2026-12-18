import test from 'node:test';
import assert from 'node:assert/strict';
import { buildHexClusterLayout, hexDistance } from './hex';
import { canonicalQuestionKey, generateQuestion } from './questions';
import {
  BEATS_PER_PHRASE,
  STEPS_PER_PHRASE,
  applyMiss,
  applyTap,
  beatDurationSec,
  beatIndexFromElapsed,
  computeAccuracy,
  computePointsForCorrect,
  computeTotalPhrases,
  createInitialStats,
  evaluateTapTiming,
  getComboTier,
  isComboMilestone,
  phraseDurationSec,
  praiseForStreak,
  summarizeRound,
} from './rules';
import { sanitizeSettings } from './storage';
import {
  TRACKS,
  getDefaultTrackForLevel,
  getLevelBpmRange,
  getTracksForLevel,
  midiToFreq,
  pickRandomTrack,
  resolveTrackForRound,
} from './tracks';
import {
  THEME_LIST,
  getNextThemeId,
  getTheme,
  isThemeId,
  sanitizeThemeId,
} from './themes';
import {
  DEFAULT_SETTINGS,
  DEFAULT_THEME_ID,
  RANDOM_TRACK_ID,
  THEME_IDS,
  type CellCount,
  type MathLevel,
  type Operation,
} from './types';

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

test('default settings use addition within 20 (beginner), slower Basic tempo, and random track', () => {
  assert.equal(DEFAULT_SETTINGS.operation, 'add');
  assert.equal(DEFAULT_SETTINGS.mathLevel, 'beginner');
  assert.equal(DEFAULT_SETTINGS.bpm, 70);
  assert.equal(DEFAULT_SETTINGS.trackId, RANDOM_TRACK_ID);
});

test('question generation satisfies bounds, distinctness, exact division, and no negatives', () => {
  const rng = mulberry32(42);
  const ops: Operation[] = ['add', 'sub', 'mul', 'div', 'mixed'];
  const levels: MathLevel[] = ['beginner', 'standard', 'challenge'];
  const counts: CellCount[] = [3, 5, 7];

  let prevKey: string | undefined;
  let id = 0;
  for (const operation of ops) {
    for (const mathLevel of levels) {
      for (const cellCount of counts) {
        for (let i = 0; i < 40; i++) {
          const q = generateQuestion({
            id: ++id,
            operation,
            mathLevel,
            cellCount,
            previousKey: prevKey,
            rng,
          });
          assert.notEqual(q.key, prevKey, 'should avoid repeating the immediately preceding question');
          prevKey = q.key;

          assert.equal(q.choices.length, cellCount);
          assert.equal(new Set(q.choices).size, cellCount, 'all choices must be distinct');
          assert.equal(q.choices[q.correctIndex], q.answer);
          assert.ok(q.answer >= 0, 'answer must be non-negative');
          for (const c of q.choices) {
            assert.ok(Number.isInteger(c) && c >= 0, 'every choice must be a non-negative integer');
          }

          if (q.op === 'add') {
            assert.equal(q.a + q.b, q.answer);
            if (mathLevel === 'beginner') assert.ok(q.answer <= 20, 'beginner addition within 20');
          } else if (q.op === 'sub') {
            assert.equal(q.a - q.b, q.answer);
            if (mathLevel === 'beginner') assert.ok(q.a <= 20 && q.answer >= 0);
          } else if (q.op === 'mul') {
            assert.equal(q.a * q.b, q.answer);
          } else if (q.op === 'div') {
            assert.ok(q.b > 0);
            assert.equal(q.a % q.b, 0, 'division must be exact');
            assert.equal(q.a / q.b, q.answer);
          }
        }
      }
    }
  }
});

test('correct answer is uniformly distributed across all 7 honeycomb cells', () => {
  const rng = mulberry32(1337);
  const trials = 14000;
  const counts = new Array<number>(7).fill(0);
  for (let i = 0; i < trials; i++) {
    const q = generateQuestion({
      id: i,
      operation: 'mixed',
      mathLevel: 'standard',
      cellCount: 7,
      rng,
    });
    counts[q.correctIndex]++;
  }
  const expected = trials / 7;
  // Chi-squared check (df = 6, critical value at p=0.001 is 22.46)
  const chiSq = counts.reduce((acc, c) => acc + Math.pow(c - expected, 2) / expected, 0);
  assert.ok(chiSq < 22.46, `distribution skewed: counts=${JSON.stringify(counts)}, chiSq=${chiSq.toFixed(2)}`);
});

test('five-beat tap timing rejects early taps before beat 4 and accepts forgivingly across beats 4 & 5', () => {
  const bpm = 90;
  const b = beatDurationSec(bpm);

  // Beats 1, 2, 3 are strictly early
  assert.equal(evaluateTapTiming(0, bpm).status, 'early');
  assert.equal(evaluateTapTiming(b * 1.5, bpm).status, 'early');
  assert.equal(evaluateTapTiming(b * 2.5, bpm).status, 'early');
  assert.equal(evaluateTapTiming(b * 2.99, bpm).status, 'early');

  // Beat 4 window
  const atBeat4 = evaluateTapTiming(b * 3.0, bpm);
  assert.deepEqual(atBeat4, { status: 'valid', beatSlot: 4 });
  assert.deepEqual(evaluateTapTiming(b * 3.5, bpm), { status: 'valid', beatSlot: 4 });
  assert.deepEqual(evaluateTapTiming(b * 3.95, bpm), { status: 'valid', beatSlot: 4 });

  // Beat 5 window extends right up to just before the next phrase
  assert.deepEqual(evaluateTapTiming(b * 4.0, bpm), { status: 'valid', beatSlot: 5 });
  assert.deepEqual(evaluateTapTiming(b * 4.5, bpm), { status: 'valid', beatSlot: 5 });
  assert.deepEqual(evaluateTapTiming(b * 4.92, bpm), { status: 'valid', beatSlot: 5 });

  // Right at the boundary to the next phrase is late
  assert.equal(evaluateTapTiming(b * 4.995, bpm).status, 'late');
  assert.equal(evaluateTapTiming(b * 5.0, bpm).status, 'late');
});

test('tapping on beat 4 and beat 5 earns strictly equal points and streak credit', () => {
  const bpm = 90;
  const b = beatDurationSec(bpm);

  for (let streak = 0; streak <= 12; streak++) {
    const base = { ...createInitialStats(), streak, bestStreak: streak };
    const r4 = applyTap({
      stats: base,
      alreadyCommitted: false,
      elapsedInPhraseSec: b * 3.05,
      bpm,
      tappedIndex: 2,
      correctIndex: 2,
    });
    const r5 = applyTap({
      stats: base,
      alreadyCommitted: false,
      elapsedInPhraseSec: b * 4.45,
      bpm,
      tappedIndex: 2,
      correctIndex: 2,
    });

    assert.equal(r4.outcome.accepted, true);
    assert.equal(r5.outcome.accepted, true);
    assert.equal(r4.outcome.beatSlot, 4);
    assert.equal(r5.outcome.beatSlot, 5);
    assert.equal(r4.outcome.pointsAwarded, computePointsForCorrect(streak));
    assert.equal(r4.outcome.pointsAwarded, r5.outcome.pointsAwarded);
    assert.equal(r4.outcome.nextStats.score, r5.outcome.nextStats.score);
    assert.equal(r4.outcome.nextStats.streak, r5.outcome.nextStats.streak);
    assert.equal(r4.outcome.nextStats.bestStreak, r5.outcome.nextStats.bestStreak);
  }
});

test('early taps do not break streak and only first valid tap per phrase is committed', () => {
  const bpm = 100;
  const b = beatDurationSec(bpm);
  const start = { ...createInitialStats(), score: 210, streak: 2, bestStreak: 2, correct: 2 };

  const early = applyTap({
    stats: start,
    alreadyCommitted: false,
    elapsedInPhraseSec: b * 2.2,
    bpm,
    tappedIndex: 0,
    correctIndex: 1,
  });
  assert.equal(early.timing.status, 'early');
  assert.equal(early.outcome.accepted, false);
  assert.equal(early.outcome.nextStats.streak, 2);

  // First valid tap (wrong) commits and breaks streak
  const wrong = applyTap({
    stats: start,
    alreadyCommitted: false,
    elapsedInPhraseSec: b * 3.2,
    bpm,
    tappedIndex: 0,
    correctIndex: 1,
  });
  assert.equal(wrong.outcome.accepted, true);
  assert.equal(wrong.outcome.isCorrect, false);
  assert.equal(wrong.outcome.nextStats.streak, 0);
  assert.equal(wrong.outcome.nextStats.bestStreak, 2);
  assert.equal(wrong.outcome.nextStats.wrong, 1);

  // Second tap (even if right) is ignored because alreadyCommitted = true
  const second = applyTap({
    stats: wrong.outcome.nextStats,
    alreadyCommitted: true,
    elapsedInPhraseSec: b * 4.1,
    bpm,
    tappedIndex: 1,
    correctIndex: 1,
  });
  assert.equal(second.outcome.accepted, false);
  assert.equal(second.outcome.nextStats.score, 210);
  assert.equal(second.outcome.nextStats.streak, 0);

  // Miss breaks streak
  const missed = applyMiss(start);
  assert.equal(missed.streak, 0);
  assert.equal(missed.missed, 1);
});

test('beat index progression and 60-second round phrase count', () => {
  assert.equal(BEATS_PER_PHRASE, 5);
  const b = beatDurationSec(90);
  assert.equal(beatIndexFromElapsed(0.01, 90), 1);
  assert.equal(beatIndexFromElapsed(b * 1.05, 90), 2);
  assert.equal(beatIndexFromElapsed(b * 2.05, 90), 3);
  assert.equal(beatIndexFromElapsed(b * 3.05, 90), 4);
  assert.equal(beatIndexFromElapsed(b * 4.05, 90), 5);

  for (const bpm of [60, 75, 80, 90, 100, 110, 120, 140]) {
    const phrases = computeTotalPhrases(bpm, 60);
    const totalSec = phrases * phraseDurationSec(bpm);
    assert.ok(
      Math.abs(totalSec - 60) <= phraseDurationSec(bpm) / 2 + 0.01,
      `bpm=${bpm} phrases=${phrases} totalSec=${totalSec.toFixed(2)}`
    );
  }
  assert.equal(computeTotalPhrases(75), 15);
  assert.equal(computeTotalPhrases(90), 18);
  assert.equal(computeTotalPhrases(110), 22);

  assert.equal(computeAccuracy(9, 10), 90);
  assert.equal(computeAccuracy(0, 0), 0);
  const summary = summarizeRound(
    { ...createInitialStats(), score: 500, correct: 4, wrong: 1, bestStreak: 3 },
    5,
    { ...DEFAULT_SETTINGS, trackId: 'driftwood-lullaby' },
    null
  );
  assert.equal(summary.accuracy, 80);
  assert.equal(summary.isNewBest, true);
});

test('hex cluster geometry is connected, has center+6 for 7 cells, and fits narrow 320px phone', () => {
  for (const count of [3, 5, 7] as CellCount[]) {
    const layout = buildHexClusterLayout(count, 300, 320, 8);
    assert.equal(layout.cells.length, count);
    assert.ok(layout.hexWidth >= 70, `count=${count} hexWidth=${layout.hexWidth} should be comfortably tappable`);
    assert.ok(layout.hexHeight >= 80, `count=${count} hexHeight=${layout.hexHeight} should be comfortably tappable`);

    // Check connectivity via BFS
    const visited = new Set<number>([0]);
    const queue = [0];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      for (const n of layout.cells[cur].neighbors) {
        if (!visited.has(n)) {
          visited.add(n);
          queue.push(n);
        }
      }
    }
    assert.equal(visited.size, count, `cluster of ${count} must be fully connected`);

    // Verify all active cells lie within the container bounds
    for (const cell of layout.cells) {
      for (const v of cell.vertices) {
        assert.ok(v.x >= -1 && v.x <= 301, `vertex x out of bounds: ${v.x}`);
        assert.ok(v.y >= -1 && v.y <= 321, `vertex y out of bounds: ${v.y}`);
      }
    }
  }

  // 7-cell layout specifically has 1 center cell surrounded by 6 neighbors
  const seven = buildHexClusterLayout(7, 360, 380);
  const centers = seven.cells.filter((c) => c.neighbors.length === 6);
  assert.equal(centers.length, 1);
  assert.equal(centers[0].isCenter, true);
  for (const other of seven.cells) {
    if (other.index !== centers[0].index) {
      assert.equal(hexDistance(centers[0], other), 1);
    }
  }
  const innerSeams = seven.edges.filter((e) => e.kind === 'inner');
  assert.equal(innerSeams.length, 12);

  // Welded 3-tile question row above every answer cluster size
  for (const count of [3, 5, 7] as CellCount[]) {
    const withQ = buildHexClusterLayout(count, 374, 560, 8, true);
    assert.equal(withQ.questionCells.length, 3);
    assert.equal(withQ.cells.length, count);
    assert.ok(withQ.hexWidth >= 70, `count=${count} with question tiles hexWidth=${withQ.hexWidth} should stay tappable`);

    const [q0, q1, q2] = withQ.questionCells;
    assert.equal(q0.r, -2);
    assert.equal(q1.r, -2);
    assert.equal(q2.r, -2);
    assert.ok(Math.abs(q0.cy - q1.cy) < 0.01 && Math.abs(q1.cy - q2.cy) < 0.01, 'question tiles share one horizontal row');
    assert.ok(q0.cx < q1.cx && q1.cx < q2.cx, 'question tiles increase strictly left-to-right');
    assert.equal(hexDistance(q0, q1), 1);
    assert.equal(hexDistance(q1, q2), 1);

    // Every question tile touches the top row of answer tiles
    for (const qc of withQ.questionCells) {
      const touchesAnswer = withQ.cells.some((ac) => hexDistance(qc, ac) === 1);
      assert.equal(touchesAnswer, true, `question tile (${qc.q},${qc.r}) must weld directly onto answer cluster`);
    }

    // Zero coordinate overlap between question, answer, and dormant tiles
    const seen = new Set<string>();
    for (const t of [...withQ.questionCells, ...withQ.cells, ...withQ.dormant]) {
      const k = `${t.q},${t.r}`;
      assert.equal(seen.has(k), false, `duplicate axial coordinate ${k} in count=${count}`);
      seen.add(k);
    }

    // All vertices inside container bounds
    for (const tile of [...withQ.questionCells, ...withQ.cells]) {
      for (const v of tile.vertices) {
        assert.ok(v.x >= -1 && v.x <= 375, `vertex x out of bounds: ${v.x}`);
        assert.ok(v.y >= -1 && v.y <= 561, `vertex y out of bounds: ${v.y}`);
      }
    }
  }
});

test('random question generation avoids canonical repeats across a round and varies across unseeded runs', () => {
  assert.equal(canonicalQuestionKey(4, 'add', 7), canonicalQuestionKey(7, 'add', 4));
  assert.equal(canonicalQuestionKey(3, 'mul', 6), canonicalQuestionKey(6, 'mul', 3));
  assert.notEqual(canonicalQuestionKey(7, 'sub', 4), canonicalQuestionKey(4, 'sub', 7));
  assert.notEqual(canonicalQuestionKey(12, 'div', 3), canonicalQuestionKey(3, 'div', 12));

  const ops: Operation[] = ['add', 'sub', 'mul', 'div', 'mixed'];
  for (const operation of ops) {
    const rng = mulberry32(9001 + operation.charCodeAt(0));
    const exclude = new Set<string>();
    let prevKey: string | undefined;
    for (let i = 0; i < 20; i++) {
      const q = generateQuestion({
        id: i,
        operation,
        mathLevel: 'beginner',
        cellCount: 5,
        previousKey: prevKey,
        excludeKeys: exclude,
        rng,
      });
      const canon = canonicalQuestionKey(q.a, q.op, q.b);
      assert.equal(exclude.has(canon), false, `duplicate canonical question ${canon} in ${operation}`);
      exclude.add(canon);
      prevKey = q.key;
    }
  }

  // Two default (Web Crypto-backed) runs produce distinct sequences
  const runA = Array.from({ length: 10 }, (_, i) =>
    generateQuestion({ id: i, operation: 'mixed', mathLevel: 'standard', cellCount: 5 }).key
  );
  const runB = Array.from({ length: 10 }, (_, i) =>
    generateQuestion({ id: i, operation: 'mixed', mathLevel: 'standard', cellCount: 5 }).key
  );
  assert.notDeepEqual(runA, runB, 'unseeded runs should generate fresh sequences');
});

test('all twelve tracks are distinct, level-matched, and ordered Basic < Mid < Hard tempo', () => {
  assert.equal(TRACKS.length, 12);
  const basic = getTracksForLevel('beginner');
  const mid = getTracksForLevel('standard');
  const hard = getTracksForLevel('challenge');
  assert.equal(basic.length, 4);
  assert.equal(mid.length, 4);
  assert.equal(hard.length, 4);
  assert.equal(getDefaultTrackForLevel('beginner').id, 'driftwood-lullaby');
  assert.equal(getDefaultTrackForLevel('standard').id, 'sunlit-current');
  assert.equal(getDefaultTrackForLevel('challenge').id, 'riptide-rush');

  // Strictly ascending BPM within each tier and across tiers
  for (const group of [basic, mid, hard]) {
    for (let i = 1; i < group.length; i++) {
      assert.ok(
        group[i - 1].defaultBpm < group[i].defaultBpm,
        `${group[i - 1].id} (${group[i - 1].defaultBpm}) must be slower than ${group[i].id} (${group[i].defaultBpm})`
      );
    }
  }
  assert.ok(Math.max(...basic.map((t) => t.defaultBpm)) < Math.min(...mid.map((t) => t.defaultBpm)));
  assert.ok(Math.max(...mid.map((t) => t.defaultBpm)) < Math.min(...hard.map((t) => t.defaultBpm)));

  const keyLabels = new Set<string>();
  const melodySignatures = new Set<string>();
  const bassSignatures = new Set<string>();
  const drumSignatures = new Set<string>();

  for (const track of TRACKS) {
    assert.equal(track.phrases.length, 4);
    assert.ok(track.scaleMidi.length >= 5);
    keyLabels.add(track.keyLabel);
    for (const m of track.scaleMidi) {
      assert.ok(midiToFreq(m) > 100 && midiToFreq(m) < 4000);
    }
    for (const phrase of track.phrases) {
      assert.equal(phrase.length, STEPS_PER_PHRASE);
      assert.ok((phrase[0].kick ?? 0) > 0, `${track.id} beat 1 needs kick`);
      assert.ok((phrase[4].clap ?? 0) > 0, `${track.id} beat 2 needs clap`);
      assert.ok((phrase[8].kick ?? 0) > 0, `${track.id} beat 3 needs kick`);
      assert.ok((phrase[12].cue ?? 0) > 0, `${track.id} beat 4 needs cue`);
      assert.equal(phrase[12].cue, phrase[16].cue, `${track.id} beat 4 & 5 cues must match`);
      assert.equal(phrase[12].kick, phrase[16].kick, `${track.id} beat 4 & 5 kick must match`);
    }
    melodySignatures.add(JSON.stringify(track.phrases.map((p) => p.map((s) => s.melody ?? null))));
    bassSignatures.add(JSON.stringify(track.phrases.map((p) => p.map((s) => s.bass ?? null))));
    drumSignatures.add(
      JSON.stringify(track.phrases[0].map((s) => [s.kick ?? 0, s.clap ?? 0, s.hat ?? 0]))
    );
  }

  assert.equal(keyLabels.size, 12, 'tracks must cover 12 distinct musical keys');
  assert.equal(melodySignatures.size, 12, 'tracks must have 12 distinct melodies');
  assert.equal(bassSignatures.size, 12, 'tracks must have 12 distinct basslines');
  assert.equal(drumSignatures.size, 12, 'tracks must have 12 distinct drum patterns');
});

test('combo tiers escalate monotonically with valid progress and milestones', () => {
  const expected: Array<[number, number, string]> = [
    [-2, 0, ''],
    [0, 0, ''],
    [1, 0, ''],
    [2, 1, 'Ripple'],
    [3, 1, 'Ripple'],
    [4, 2, 'Current'],
    [6, 2, 'Current'],
    [7, 3, 'Radiant'],
    [9, 3, 'Radiant'],
    [10, 4, 'Tidal Wave'],
    [18, 4, 'Tidal Wave'],
  ];
  let prevTier = 0;
  for (const [streak, tier, label] of expected) {
    const info = getComboTier(streak);
    assert.equal(info.tier, tier, `streak=${streak} expected tier ${tier}`);
    assert.equal(info.label, label, `streak=${streak} expected label ${label}`);
    assert.ok(info.progress >= 0 && info.progress <= 1, `streak=${streak} progress out of bounds`);
    assert.ok(info.tier >= prevTier, 'tiers must be monotonic');
    prevTier = info.tier;
  }
  assert.equal(getComboTier(1).progress, 0.5);
  assert.equal(getComboTier(3).progress, 0.5);
  assert.equal(getComboTier(10).progress, 1);
  assert.equal(getComboTier(10).nextThreshold, null);

  for (const m of [2, 4, 7, 10, 15, 20]) {
    assert.equal(isComboMilestone(m), true, `${m} should be a combo milestone`);
  }
  for (const n of [0, 1, 3, 5, 6, 8, 9, 11, 14]) {
    assert.equal(isComboMilestone(n), false, `${n} should not be a combo milestone`);
  }
});

test('random track selection stays within level, avoids immediate repeats, and honors explicit picks', () => {
  const rng = mulberry32(2026);
  for (const level of ['beginner', 'standard', 'challenge'] as MathLevel[]) {
    const allowed = new Set(getTracksForLevel(level).map((t) => t.id));
    const seen = new Set<string>();
    let prev = null as ReturnType<typeof pickRandomTrack>['id'] | null;
    for (let i = 0; i < 60; i++) {
      const picked = pickRandomTrack(level, { excludeTrackId: prev, rng });
      assert.ok(allowed.has(picked.id), `${picked.id} must belong to ${level}`);
      if (prev) {
        assert.notEqual(picked.id, prev, 'must not repeat excluded previous track when pool >= 2');
      }
      seen.add(picked.id);
      prev = picked.id;
    }
    assert.equal(seen.size, allowed.size, `all ${level} tracks should be reachable by random pick`);
  }

  // Edge RNG values (0, 1, NaN, negative) never produce out-of-bounds undefined
  for (const bad of [-1, 0, 0.9999999, 1, 2, Number.NaN]) {
    const t = pickRandomTrack('beginner', { rng: () => bad });
    assert.equal(t.level, 'beginner');
  }

  // resolveTrackForRound: random vs explicit vs mismatched level
  const rRandom = resolveTrackForRound('standard', RANDOM_TRACK_ID, { rng: () => 0.5 });
  assert.equal(rRandom.wasRandom, true);
  assert.equal(rRandom.track.level, 'standard');

  const rExplicit = resolveTrackForRound('challenge', 'tsunami-pulse');
  assert.equal(rExplicit.wasRandom, false);
  assert.equal(rExplicit.track.id, 'tsunami-pulse');

  const rMismatch = resolveTrackForRound('beginner', 'tsunami-pulse', { rng: () => 0 });
  assert.equal(rMismatch.wasRandom, true);
  assert.equal(rMismatch.track.level, 'beginner');

  // Level BPM ranges match slowest..fastest
  assert.deepEqual(getLevelBpmRange('beginner'), { min: 70, max: 82 });
  assert.deepEqual(getLevelBpmRange('standard'), { min: 90, max: 101 });
  assert.deepEqual(getLevelBpmRange('challenge'), { min: 110, max: 124 });

  // sanitizeSettings: defaults missing/invalid/random to random, preserves explicit same-level, strips on legacy migration
  assert.equal(sanitizeSettings({ mathLevel: 'standard' }).trackId, RANDOM_TRACK_ID);
  assert.equal(
    sanitizeSettings({ mathLevel: 'challenge', trackId: 'driftwood-lullaby' }).trackId,
    RANDOM_TRACK_ID
  );
  assert.equal(
    sanitizeSettings({ mathLevel: 'challenge', trackId: 'tsunami-pulse' }).trackId,
    'tsunami-pulse'
  );
  const migrated = sanitizeSettings(
    { operation: 'mul', mathLevel: 'standard', cellCount: 7, trackId: 'sunlit-current' },
    { allowExplicitTrack: false }
  );
  assert.equal(migrated.operation, 'mul');
  assert.equal(migrated.mathLevel, 'standard');
  assert.equal(migrated.cellCount, 7);
  assert.equal(migrated.trackId, RANDOM_TRACK_ID);
});

test('three themes cycle cleanly, sanitize invalid ids, and define distinct visual & combo FX profiles', () => {
  assert.deepEqual([...THEME_IDS], ['reef', 'ember', 'aurora']);
  assert.equal(THEME_LIST.length, 3);
  assert.equal(DEFAULT_THEME_ID, 'reef');

  assert.equal(getNextThemeId('reef'), 'ember');
  assert.equal(getNextThemeId('ember'), 'aurora');
  assert.equal(getNextThemeId('aurora'), 'reef');

  assert.equal(isThemeId('reef'), true);
  assert.equal(isThemeId('ember'), true);
  assert.equal(isThemeId('aurora'), true);
  assert.equal(isThemeId('neon'), false);
  assert.equal(isThemeId(null), false);
  assert.equal(sanitizeThemeId('ember'), 'ember');
  assert.equal(sanitizeThemeId('unknown'), 'reef');
  assert.equal(sanitizeThemeId(undefined), 'reef');

  // Every theme must have distinct FX geometry, ambient style, mote style, and combo tier names
  assert.equal(new Set(THEME_LIST.map((t) => t.fx.shockwaveShape)).size, 3);
  assert.equal(new Set(THEME_LIST.map((t) => t.fx.arcStyle)).size, 3);
  assert.equal(new Set(THEME_LIST.map((t) => t.fx.orbStyle)).size, 3);
  assert.equal(new Set(THEME_LIST.map((t) => t.fx.auraShape)).size, 3);
  assert.equal(new Set(THEME_LIST.map((t) => t.backdrop.ambient)).size, 3);
  assert.equal(new Set(THEME_LIST.map((t) => t.backdrop.motes)).size, 3);

  const labelSets = THEME_LIST.map((t) => t.comboTiers.slice(1).map((c) => c.label).join('|'));
  assert.equal(new Set(labelSets).size, 3, 'each theme should have distinct combo tier labels');

  for (const id of THEME_IDS) {
    const th = getTheme(id);
    assert.equal(th.id, id);
    assert.equal(th.comboTiers.length, 5);
    let prevTier = 0;
    for (const streak of [-1, 0, 1, 2, 3, 4, 6, 7, 9, 10, 15]) {
      const info = getComboTier(streak, id);
      assert.ok(info.tier >= prevTier, `${id} streak=${streak} must be monotonic`);
      assert.ok(info.progress >= 0 && info.progress <= 1, `${id} streak=${streak} progress 0..1`);
      assert.ok(info.hudText.length > 0 && info.hudLabel.length > 0 && info.hudBar.length > 0);
      prevTier = info.tier;
    }
    assert.equal(praiseForStreak(2, id), `${th.comboTiers[1].label}!`);
    assert.equal(praiseForStreak(4, id), `${th.comboTiers[2].label}!`);
    assert.equal(praiseForStreak(7, id), `${th.comboTiers[3].label}!`);
    assert.equal(praiseForStreak(10, id), `${th.comboTiers[4].label}!`);
  }

  // Default theme remains Reef
  assert.equal(getComboTier(4).label, 'Current');
  assert.equal(getComboTier(4, 'ember').label, 'Blaze');
  assert.equal(getComboTier(4, 'aurora').label, 'Shimmer');
});
