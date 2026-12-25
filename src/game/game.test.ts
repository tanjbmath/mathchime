import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CROSS_BASE_POINTS,
  CROSS_BOARD_CONFIG,
  CROSS_COORDS,
  CROSS_INTERSECTION_BONUS,
  CROSS_MAX_STREAK_STEPS,
  CROSS_STREAK_STEP,
  buildCrossHexLayout,
  canonicalCrossLineKey,
  computeCrossPoints,
  countRemainingCrossLinks,
  countSolvedCrossTiles,
  enumerateConnectedTriples,
  enumerateStraightTriples,
  evaluateCrossEquation,
  findSharedCrossTiles,
  generateCrossBoard,
  getCollinearThirdIndex,
  getShowcaseCrossData,
  hasRemainingCrossLink,
  isStraightCrossTriple,
  isValidCrossStep,
  pickHintLine,
  type CrossSolvedLine,
} from './cross';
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
  settingsBestKey,
  summarizeRound,
} from './rules';
import { sanitizeSettings } from './storage';
import {
  TRACKS,
  getDefaultTrackForLevel,
  getLevelBpmRange,
  getModeSpecificTracks,
  getSharedTracksForLevel,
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
  CROSS_BOARD_SIZES,
  DEFAULT_CROSS_SIZE,
  DEFAULT_GAME_MODE,
  DEFAULT_SEQUENCE_RULE,
  DEFAULT_SETTINGS,
  DEFAULT_THEME_ID,
  GAME_MODES,
  RANDOM_TRACK_ID,
  SEQUENCE_RULES,
  THEME_IDS,
  type CellCount,
  type CrossBoardSize,
  type MathLevel,
  type Operation,
  type SequenceRule,
} from './types';
import {
  SEQUENCE_WAVE_CLEAR_BONUS,
  SEQUENCE_WAVE_SIZE,
  buildPrismHexLayout,
  buildSequenceSlice,
  buildSequenceWave,
  computeSequenceHitPoints,
  evaluateSequenceBeatTiming,
  getShowcaseSequenceWave,
  isPrime,
  nthSequenceValue,
} from './sequence';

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

test('seventy-six tracks include 16 classic shared tracks and 5 new tracks per difficulty in each mode', () => {
  assert.equal(TRACKS.length, 76);
  assert.equal(new Set(TRACKS.map((track) => track.id)).size, TRACKS.length);

  const monsoon = TRACKS.find((track) => track.id === 'monsoon-lanterns');
  assert.equal(monsoon?.defaultBpm, 90);
  assert.equal(monsoon?.level, 'standard');
  assert.equal(monsoon?.mode, undefined);

  // Verify the three earlier Beat Tap tracks remain intact and shared inside existing tier BPM ranges
  const mango = TRACKS.find((track) => track.id === 'mango-reef');
  assert.equal(mango?.level, 'beginner');
  assert.equal(mango?.defaultBpm, 80);
  assert.equal(mango?.keyLabel, 'A Major');
  assert.equal(mango?.mode, undefined);

  const jetty = TRACKS.find((track) => track.id === 'jetty-shuffle');
  assert.equal(jetty?.level, 'standard');
  assert.equal(jetty?.defaultBpm, 98);
  assert.equal(jetty?.keyLabel, 'F Minor');
  assert.equal(jetty?.mode, undefined);

  const breaker = TRACKS.find((track) => track.id === 'breaker-line');
  assert.equal(breaker?.level, 'challenge');
  assert.equal(breaker?.defaultBpm, 120);
  assert.equal(breaker?.keyLabel, 'B Minor');
  assert.equal(breaker?.mode, undefined);

  const sharedBasic = getSharedTracksForLevel('beginner');
  const sharedMid = getSharedTracksForLevel('standard');
  const sharedHard = getSharedTracksForLevel('challenge');
  assert.equal(sharedBasic.length, 5);
  assert.equal(sharedMid.length, 6);
  assert.equal(sharedHard.length, 5);
  assert.equal(getDefaultTrackForLevel('beginner').id, 'driftwood-lullaby');
  assert.equal(getDefaultTrackForLevel('standard').id, 'sunlit-current');
  assert.equal(getDefaultTrackForLevel('challenge').id, 'riptide-rush');

  // Shared tracks stay ordered Basic < Mid < Hard tempo
  for (const group of [sharedBasic, sharedMid, sharedHard]) {
    for (let i = 1; i < group.length; i++) {
      assert.ok(
        group[i - 1].defaultBpm <= group[i].defaultBpm,
        `${group[i - 1].id} (${group[i - 1].defaultBpm}) must be slower than ${group[i].id} (${group[i].defaultBpm})`
      );
    }
  }

  const tierBounds: Record<MathLevel, [number, number]> = {
    beginner: [70, 82],
    standard: [90, 101],
    challenge: [110, 124],
  };

  for (const mode of GAME_MODES) {
    const modeBasic = getModeSpecificTracks(mode, 'beginner');
    const modeMid = getModeSpecificTracks(mode, 'standard');
    const modeHard = getModeSpecificTracks(mode, 'challenge');
    assert.equal(modeBasic.length, 5, `${mode} beginner must have 5 dedicated tracks`);
    assert.equal(modeMid.length, 5, `${mode} standard must have 5 dedicated tracks`);
    assert.equal(modeHard.length, 5, `${mode} challenge must have 5 dedicated tracks`);

    for (const [level, group] of [
      ['beginner', modeBasic],
      ['standard', modeMid],
      ['challenge', modeHard],
    ] as const) {
      const [lo, hi] = tierBounds[level];
      assert.equal(
        getTracksForLevel(level, mode).length,
        getSharedTracksForLevel(level).length + 5,
        `${mode}/${level} pool must equal shared + 5 mode-specific tracks`
      );
      for (let i = 0; i < group.length; i++) {
        assert.ok(
          group[i].defaultBpm >= lo && group[i].defaultBpm <= hi,
          `${group[i].id} BPM ${group[i].defaultBpm} out of ${level} range [${lo}, ${hi}]`
        );
        if (i > 0) {
          assert.ok(
            group[i - 1].defaultBpm < group[i].defaultBpm,
            `${group[i - 1].id} (${group[i - 1].defaultBpm}) must be strictly slower than ${group[i].id} (${group[i].defaultBpm})`
          );
        }
      }
    }

    const allBasic = getTracksForLevel('beginner', mode);
    const allMid = getTracksForLevel('standard', mode);
    const allHard = getTracksForLevel('challenge', mode);
    assert.ok(Math.max(...allBasic.map((t) => t.defaultBpm)) < Math.min(...allMid.map((t) => t.defaultBpm)));
    assert.ok(Math.max(...allMid.map((t) => t.defaultBpm)) < Math.min(...allHard.map((t) => t.defaultBpm)));
  }

  const keyLabels = new Set<string>();
  const melodySignatures = new Set<string>();
  const bassSignatures = new Set<string>();
  const drumSignatures = new Set<string>();

  for (const track of TRACKS) {
    assert.equal(track.phrases.length, 4);
    assert.ok(track.scaleMidi.length >= 5);
    if (track.id !== 'monsoon-lanterns') keyLabels.add(track.keyLabel);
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
    if (track.id !== 'monsoon-lanterns') {
      melodySignatures.add(JSON.stringify(track.phrases.map((p) => p.map((s) => s.melody ?? null))));
      bassSignatures.add(JSON.stringify(track.phrases.map((p) => p.map((s) => s.bass ?? null))));
      drumSignatures.add(
        JSON.stringify(track.phrases[0].map((s) => [s.kick ?? 0, s.clap ?? 0, s.hat ?? 0]))
      );
    }
  }

  assert.ok(keyLabels.size >= 15, `expected >= 15 distinct keys, got ${keyLabels.size}`);
  assert.equal(melodySignatures.size, 75, 'all 75 synthesized tracks must have distinct melodies');
  assert.equal(bassSignatures.size, 75, 'all 75 synthesized tracks must have distinct basslines');
  assert.ok(drumSignatures.size >= 15, `expected >= 15 distinct drum patterns, got ${drumSignatures.size}`);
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

test('random track selection stays within level and mode, avoids immediate repeats, and honors explicit picks', () => {
  const rng = mulberry32(2026);
  for (const mode of GAME_MODES) {
    for (const level of ['beginner', 'standard', 'challenge'] as MathLevel[]) {
      const allowed = new Set(getTracksForLevel(level, mode).map((t) => t.id));
      const seen = new Set<string>();
      let prev = null as ReturnType<typeof pickRandomTrack>['id'] | null;
      for (let i = 0; i < 80; i++) {
        const picked = pickRandomTrack(level, { mode, excludeTrackId: prev, rng });
        assert.ok(allowed.has(picked.id), `${picked.id} must belong to ${mode}/${level}`);
        if (prev) {
          assert.notEqual(picked.id, prev, 'must not repeat excluded previous track when pool >= 2');
        }
        seen.add(picked.id);
        prev = picked.id;
      }
      assert.equal(seen.size, allowed.size, `all ${mode}/${level} tracks should be reachable by random pick`);
    }
  }

  // Edge RNG values (0, 1, NaN, negative) never produce out-of-bounds undefined
  for (const bad of [-1, 0, 0.9999999, 1, 2, Number.NaN]) {
    const t = pickRandomTrack('beginner', { mode: 'rhythm', rng: () => bad });
    assert.equal(t.level, 'beginner');
  }

  // resolveTrackForRound: random vs explicit vs mismatched level vs mismatched mode
  const rRandom = resolveTrackForRound('standard', RANDOM_TRACK_ID, { mode: 'cross', rng: () => 0.5 });
  assert.equal(rRandom.wasRandom, true);
  assert.equal(rRandom.track.level, 'standard');

  const rExplicit = resolveTrackForRound('challenge', 'tsunami-pulse', { mode: 'rhythm' });
  assert.equal(rExplicit.wasRandom, false);
  assert.equal(rExplicit.track.id, 'tsunami-pulse');

  const rModeExplicit = resolveTrackForRound('beginner', 'shell-waltz', { mode: 'rhythm' });
  assert.equal(rModeExplicit.wasRandom, false);
  assert.equal(rModeExplicit.track.id, 'shell-waltz');

  const rModeMismatch = resolveTrackForRound('beginner', 'shell-waltz', {
    mode: 'cross',
    rng: () => 0,
  });
  assert.equal(rModeMismatch.wasRandom, true);
  assert.equal(rModeMismatch.track.level, 'beginner');
  assert.ok(!rModeMismatch.track.mode || rModeMismatch.track.mode === 'cross');

  const rMismatch = resolveTrackForRound('beginner', 'tsunami-pulse', { rng: () => 0 });
  assert.equal(rMismatch.wasRandom, true);
  assert.equal(rMismatch.track.level, 'beginner');

  // Level BPM ranges match slowest..fastest across every mode
  for (const mode of GAME_MODES) {
    assert.deepEqual(getLevelBpmRange('beginner', mode), { min: 70, max: 82 });
    assert.deepEqual(getLevelBpmRange('standard', mode), { min: 90, max: 101 });
    assert.deepEqual(getLevelBpmRange('challenge', mode), { min: 110, max: 124 });
  }
  assert.deepEqual(getLevelBpmRange('beginner'), { min: 70, max: 82 });
  assert.deepEqual(getLevelBpmRange('standard'), { min: 90, max: 101 });
  assert.deepEqual(getLevelBpmRange('challenge'), { min: 110, max: 124 });

  // sanitizeSettings: defaults missing/invalid/random to random, preserves explicit same-level+mode, strips cross-mode picks
  assert.equal(sanitizeSettings({ mathLevel: 'standard' }).trackId, RANDOM_TRACK_ID);
  assert.equal(
    sanitizeSettings({ mathLevel: 'challenge', trackId: 'driftwood-lullaby' }).trackId,
    RANDOM_TRACK_ID
  );
  assert.equal(
    sanitizeSettings({ mathLevel: 'challenge', trackId: 'tsunami-pulse' }).trackId,
    'tsunami-pulse'
  );
  assert.equal(
    sanitizeSettings({ mode: 'rhythm', mathLevel: 'beginner', trackId: 'shell-waltz' }).trackId,
    'shell-waltz'
  );
  assert.equal(
    sanitizeSettings({ mode: 'cross', mathLevel: 'beginner', trackId: 'shell-waltz' }).trackId,
    RANDOM_TRACK_ID
  );
  assert.equal(
    sanitizeSettings({ mode: 'sequence', mathLevel: 'challenge', trackId: 'pulsar-core' }).trackId,
    'pulsar-core'
  );
  assert.equal(
    sanitizeSettings({ mode: 'rhythm', mathLevel: 'challenge', trackId: 'pulsar-core' }).trackId,
    RANDOM_TRACK_ID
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

test('five themes cycle cleanly, sanitize invalid ids, and define distinct visual & combo FX profiles', () => {
  assert.deepEqual([...THEME_IDS], ['reef', 'ember', 'aurora', 'disco', 'bloom']);
  assert.equal(THEME_LIST.length, 5);
  assert.equal(DEFAULT_THEME_ID, 'reef');

  assert.equal(getNextThemeId('reef'), 'ember');
  assert.equal(getNextThemeId('ember'), 'aurora');
  assert.equal(getNextThemeId('aurora'), 'disco');
  assert.equal(getNextThemeId('disco'), 'bloom');
  assert.equal(getNextThemeId('bloom'), 'reef');

  assert.equal(isThemeId('reef'), true);
  assert.equal(isThemeId('ember'), true);
  assert.equal(isThemeId('aurora'), true);
  assert.equal(isThemeId('disco'), true);
  assert.equal(isThemeId('bloom'), true);
  assert.equal(isThemeId('neon'), false);
  assert.equal(isThemeId(null), false);
  assert.equal(sanitizeThemeId('ember'), 'ember');
  assert.equal(sanitizeThemeId('unknown'), 'reef');
  assert.equal(sanitizeThemeId(undefined), 'reef');

  // Every theme must have distinct FX geometry, ambient style, mote style, and combo tier names
  assert.equal(new Set(THEME_LIST.map((t) => t.fx.shockwaveShape)).size, THEME_IDS.length);
  assert.equal(new Set(THEME_LIST.map((t) => t.fx.arcStyle)).size, THEME_IDS.length);
  assert.equal(new Set(THEME_LIST.map((t) => t.fx.orbStyle)).size, THEME_IDS.length);
  assert.equal(new Set(THEME_LIST.map((t) => t.fx.auraShape)).size, THEME_IDS.length);
  assert.equal(new Set(THEME_LIST.map((t) => t.backdrop.ambient)).size, THEME_IDS.length);
  assert.equal(new Set(THEME_LIST.map((t) => t.backdrop.motes)).size, THEME_IDS.length);

  const labelSets = THEME_LIST.map((t) => t.comboTiers.slice(1).map((c) => c.label).join('|'));
  assert.equal(new Set(labelSets).size, THEME_IDS.length, 'each theme should have distinct combo tier labels');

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

test('both title previews can grow past the play size while staying inside the stage', () => {
  const beat = buildHexClusterLayout(5, 700, 600, 12, true, true);
  const cross = buildCrossHexLayout(10, 700, 600, 12, true);
  assert.ok(beat.hexRadius > buildHexClusterLayout(5, 700, 600, 12, true).hexRadius);
  assert.ok(cross.hexRadius > buildCrossHexLayout(10, 700, 600, 12).hexRadius);

  for (const cell of [...beat.questionCells, ...beat.cells, ...cross.cells]) {
    for (const { x, y } of cell.vertices) {
      assert.ok(x >= 12 && x <= 688);
      assert.ok(y >= 12 && y <= 588);
    }
  }
});

test('cross-number hex layouts are connected, centered, in-bounds, and comfortably sized on mobile', () => {
  for (const size of CROSS_BOARD_SIZES) {
    const layout = buildCrossHexLayout(size, 350, 360, 12);
    assert.equal(layout.cells.length, size);
    assert.equal(layout.size, size);
    assert.ok(layout.hexWidth >= 50, `size=${size} hexWidth=${layout.hexWidth.toFixed(1)} should be >= 50`);

    // Connectivity via BFS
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
    assert.equal(visited.size, size, `cross layout size=${size} must be connected`);

    // Zero out-of-bounds vertices and symmetric horizontal center
    let minX = Infinity;
    let maxX = -Infinity;
    for (const cell of layout.cells) {
      for (const v of cell.vertices) {
        assert.ok(v.x >= -1 && v.x <= 351, `size=${size} vertex x out of bounds: ${v.x}`);
        assert.ok(v.y >= -1 && v.y <= 361, `size=${size} vertex y out of bounds: ${v.y}`);
        if (v.x < minX) minX = v.x;
        if (v.x > maxX) maxX = v.x;
      }
    }
    assert.ok(
      Math.abs((minX + maxX) / 2 - layout.centerX) < 0.01,
      `size=${size} should be horizontally centered`
    );
  }
});

test('cross-number straight triple enumeration and collinear lookup match exact hex lines', () => {
  const expectedCounts: Record<CrossBoardSize, { directed: number; undirected: number }> = {
    10: { directed: 16, undirected: 8 },
    19: { directed: 54, undirected: 27 },
    24: { directed: 76, undirected: 38 },
  };

  for (const size of CROSS_BOARD_SIZES) {
    const triples = enumerateStraightTriples(size);
    const undirected = new Set(triples.map((t) => t.undirectedKey));
    assert.equal(triples.length, expectedCounts[size].directed, `size=${size} directed count`);
    assert.equal(undirected.size, expectedCounts[size].undirected, `size=${size} undirected count`);

    const coords = CROSS_COORDS[size];
    for (const t of triples) {
      const [i0, i1, i2] = t.indices;
      const a = coords[i0];
      const b = coords[i1];
      const c = coords[i2];
      assert.equal(hexDistance(a, b), 1);
      assert.equal(hexDistance(b, c), 1);
      assert.equal(c.q - b.q, b.q - a.q, 'axial dq must be collinear');
      assert.equal(c.r - b.r, b.r - a.r, 'axial dr must be collinear');
      assert.equal(getCollinearThirdIndex(size, i0, i1), i2);
    }
  }
});

test('cross-number connected triples include turning paths and isValidCrossStep validates straight/120°/60° steps', () => {
  for (const size of CROSS_BOARD_SIZES) {
    const straight = enumerateStraightTriples(size);
    const connected = enumerateConnectedTriples(size);
    assert.ok(
      connected.length > straight.length * 3,
      `size=${size}: connected (${connected.length}) should vastly exceed straight (${straight.length})`
    );
    const coords = CROSS_COORDS[size];
    let straightCount = 0;
    let turnCount = 0;
    for (const t of connected) {
      const [i0, i1, i2] = t.indices;
      assert.notEqual(i0, i1);
      assert.notEqual(i1, i2);
      assert.notEqual(i0, i2);
      assert.equal(hexDistance(coords[i0], coords[i1]), 1);
      assert.equal(hexDistance(coords[i1], coords[i2]), 1);
      assert.equal(isStraightCrossTriple(size, i0, i1, i2), t.isStraight);
      assert.equal(isValidCrossStep(size, [i0], i1), true);
      assert.equal(isValidCrossStep(size, [i0, i1], i2), true);
      if (t.isStraight) straightCount++;
      else turnCount++;
    }
    assert.equal(straightCount, straight.length);
    assert.ok(turnCount > 0);
  }

  // On 10-tile board: 3=(-1,0), 4=(0,0), 5=(1,0), 0=(0,-1), 1=(1,-1), 8=(0,1), 6=(2,0)
  assert.equal(isValidCrossStep(10, [3, 4], 5), true, 'straight continuation');
  assert.equal(isValidCrossStep(10, [1, 4], 8), true, '120-degree interior bend');
  assert.equal(isValidCrossStep(10, [3, 4], 0), true, '60-degree tight interior turn');
  assert.equal(isStraightCrossTriple(10, 3, 4, 5), true);
  assert.equal(isStraightCrossTriple(10, 1, 4, 8), false);
  assert.equal(isStraightCrossTriple(10, 3, 4, 0), false);
  assert.equal(isValidCrossStep(10, [3, 4], 3), false, 'backtrack to start rejected');
  assert.equal(isValidCrossStep(10, [3, 4], 4), false, 'duplicate current tile rejected');
  assert.equal(isValidCrossStep(10, [3, 4], 6), false, 'non-neighbor rejected');
  assert.equal(isValidCrossStep(10, [3, 4, 5], 6), false, 'length 3 cannot extend');
  assert.equal(isValidCrossStep(10, [], -1), false, 'negative index rejected');
  assert.equal(isValidCrossStep(10, [], 10), false, 'out-of-range index rejected');
});

test('evaluateCrossEquation validates all operations and rejects zero/inexact division', () => {
  assert.deepEqual(evaluateCrossEquation(3, 4, 7, 'add'), { valid: true, op: 'add', symbol: '+' });
  assert.equal(evaluateCrossEquation(3, 4, 8, 'add').valid, false);
  assert.deepEqual(evaluateCrossEquation(9, 4, 5, 'sub'), { valid: true, op: 'sub', symbol: '−' });
  assert.equal(evaluateCrossEquation(4, 9, 5, 'sub').valid, false);
  assert.deepEqual(evaluateCrossEquation(3, 4, 12, 'mul'), { valid: true, op: 'mul', symbol: '×' });
  assert.equal(evaluateCrossEquation(3, 4, 11, 'mul').valid, false);
  assert.deepEqual(evaluateCrossEquation(12, 4, 3, 'div'), { valid: true, op: 'div', symbol: '÷' });
  assert.equal(evaluateCrossEquation(10, 0, 0, 'div').valid, false);
  assert.equal(evaluateCrossEquation(10, 3, 3, 'div').valid, false);
  assert.deepEqual(evaluateCrossEquation(2, 5, 10, 'mixed'), { valid: true, op: 'mul', symbol: '×' });
  assert.equal(evaluateCrossEquation(2, 5, 11, 'mixed').valid, false);

  // Showcase datasets are genuinely valid intersecting equations for every operation
  for (const op of ['add', 'sub', 'mul', 'div', 'mixed'] as Operation[]) {
    const sc = getShowcaseCrossData(op);
    assert.equal(sc.values.length, 10);
    const [p0, p1, p2] = sc.primaryLine;
    const [s0, s1, s2] = sc.secondaryLine;
    assert.equal(evaluateCrossEquation(sc.values[p0], sc.values[p1], sc.values[p2], sc.primaryOp).valid, true);
    assert.equal(evaluateCrossEquation(sc.values[s0], sc.values[s1], sc.values[s2], sc.secondaryOp).valid, true);
    assert.equal(sc.primaryLine.some((idx) => sc.secondaryLine.includes(idx)), true);
    assert.equal(isValidCrossStep(10, [p0, p1], p2), true);
    assert.equal(isValidCrossStep(10, [s0, s1], s2), true);
    assert.equal(isStraightCrossTriple(10, p0, p1, p2), true, `${op} showcase primary is straight`);
    assert.equal(isStraightCrossTriple(10, s0, s1, s2), false, `${op} showcase secondary turns a corner`);
  }
});

test('generateCrossBoard guarantees 100% tile solvability (zero dead ends) across all 5 ops × 3 levels × 3 sizes', () => {
  const rng = mulberry32(777);
  const ops: Operation[] = ['add', 'sub', 'mul', 'div', 'mixed'];
  const levels: MathLevel[] = ['beginner', 'standard', 'challenge'];
  let id = 0;

  for (const operation of ops) {
    for (const mathLevel of levels) {
      for (const size of CROSS_BOARD_SIZES) {
        assert.equal(CROSS_BOARD_CONFIG[size].targetCount, size);
        for (let seed = 0; seed < 5; seed++) {
          const board = generateCrossBoard({ id: ++id, size, operation, mathLevel, rng });
          assert.equal(board.values.length, size);
          assert.equal(board.targetCount, size);
          assert.equal(
            board.coveredCount,
            size,
            `${operation}/${mathLevel}/${size} seed=${seed}: coveredCount=${board.coveredCount} !== ${size}`
          );
          for (const v of board.values) {
            assert.ok(Number.isInteger(v) && v >= 1, `${operation}/${mathLevel}/${size}: expected positive int, got ${v}`);
          }

          // Re-verify every reported validLine is genuinely valid and connected
          const coveredCheck = new Set<number>();
          for (const l of board.validLines) {
            const [a, b, c] = l.indices;
            assert.equal(isValidCrossStep(size, [a, b], c), true);
            assert.equal(
              evaluateCrossEquation(board.values[a], board.values[b], board.values[c], operation).valid,
              true
            );
            coveredCheck.add(a);
            coveredCheck.add(b);
            coveredCheck.add(c);
          }
          assert.equal(coveredCheck.size, size);

          // Simulate solving random valid paths first, then finishing via pickHintLine -> must reach size/size
          const solvedLines: CrossSolvedLine[] = [];
          const solvedKeys = new Set<string>();
          const randomStarts = Math.min(3, board.validLines.length);
          for (let r = 0; r < randomStarts && countSolvedCrossTiles(solvedLines) < size; r++) {
            const pick = board.validLines[Math.floor(rng() * board.validLines.length)];
            if (solvedKeys.has(pick.undirectedKey)) continue;
            solvedKeys.add(pick.undirectedKey);
            solvedLines.push({
              id: solvedLines.length + 1,
              indices: pick.indices,
              values: pick.values,
              op: pick.op,
              symbol: pick.symbol,
              undirectedKey: pick.undirectedKey,
              sharedIndices: findSharedCrossTiles(pick.indices, solvedLines),
              solvedAt: 0,
            });
          }

          let guard = size * 2;
          while (countSolvedCrossTiles(solvedLines) < size && guard-- > 0) {
            const hint = pickHintLine(board, solvedLines);
            assert.ok(
              hint !== null,
              `${operation}/${mathLevel}/${size} seed=${seed}: pickHintLine returned null with ${countSolvedCrossTiles(solvedLines)}/${size} solved`
            );
            assert.equal(solvedKeys.has(hint.undirectedKey), false);
            const shared = findSharedCrossTiles(hint.indices, solvedLines);
            assert.ok(
              3 - shared.length >= 1,
              `${operation}/${mathLevel}/${size}: hint must cover >= 1 unsolved tile while unsolved tiles remain`
            );
            solvedKeys.add(hint.undirectedKey);
            solvedLines.push({
              id: solvedLines.length + 1,
              indices: hint.indices,
              values: hint.values,
              op: hint.op,
              symbol: hint.symbol,
              undirectedKey: hint.undirectedKey,
              sharedIndices: shared,
              solvedAt: 0,
            });
          }
          assert.equal(
            countSolvedCrossTiles(solvedLines),
            size,
            `${operation}/${mathLevel}/${size} seed=${seed}: solver did not clear full hive`
          );
        }
      }
    }
  }

  // Two default (Web Crypto-backed) runs produce distinct random boards
  const a = generateCrossBoard({ id: 1, size: 19, operation: 'add', mathLevel: 'beginner' });
  const b = generateCrossBoard({ id: 2, size: 19, operation: 'add', mathLevel: 'beginner' });
  assert.notDeepEqual(a.values, b.values, 'unseeded cross boards should vary across rounds');
});

test('cross-number keys, intersections, scoring, hints, and mode/crossSize persistence behave cleanly', () => {
  assert.equal(canonicalCrossLineKey(3, 4, 5), canonicalCrossLineKey(5, 4, 3));
  assert.notEqual(canonicalCrossLineKey(3, 4, 5), canonicalCrossLineKey(0, 4, 8));

  assert.deepEqual(findSharedCrossTiles([0, 4, 8], [{ indices: [3, 4, 5] }]), [4]);
  assert.deepEqual(findSharedCrossTiles([0, 1, 2], [{ indices: [7, 8, 9] }]), []);
  assert.equal(countSolvedCrossTiles([]), 0);
  assert.equal(countSolvedCrossTiles([{ indices: [3, 4, 5] }]), 3);
  assert.equal(countSolvedCrossTiles([{ indices: [3, 4, 5] }, { indices: [1, 4, 8] }]), 5);

  assert.deepEqual(computeCrossPoints({ streakBefore: 0, sharedCount: 0 }), {
    total: CROSS_BASE_POINTS,
    base: CROSS_BASE_POINTS,
    streakBonus: 0,
    crossBonus: 0,
  });
  assert.deepEqual(computeCrossPoints({ streakBefore: 3, sharedCount: 1 }), {
    total: CROSS_BASE_POINTS + 3 * CROSS_STREAK_STEP + CROSS_INTERSECTION_BONUS,
    base: CROSS_BASE_POINTS,
    streakBonus: 3 * CROSS_STREAK_STEP,
    crossBonus: CROSS_INTERSECTION_BONUS,
  });
  assert.equal(
    computeCrossPoints({ streakBefore: 99, sharedCount: 0 }).streakBonus,
    CROSS_MAX_STREAK_STEPS * CROSS_STREAK_STEP
  );

  // pickHintLine skips already-solved segments
  const board = generateCrossBoard({ id: 1, size: 19, operation: 'add', mathLevel: 'beginner', rng: mulberry32(99) });
  const firstHint = pickHintLine(board, []);
  assert.ok(firstHint !== null);
  const secondHint = pickHintLine(board, [
    {
      id: 1,
      indices: firstHint.indices,
      values: firstHint.values,
      op: firstHint.op,
      symbol: firstHint.symbol,
      undirectedKey: firstHint.undirectedKey,
      sharedIndices: [],
      solvedAt: 0,
    },
  ]);
  assert.ok(secondHint === null || secondHint.undirectedKey !== firstHint.undirectedKey);

  // Exhausting all valid links via pickHintLine reaches remainingLinks === 0 and pickHintLine === null
  const exhaustBoard = generateCrossBoard({ id: 5, size: 10, operation: 'mixed', mathLevel: 'beginner', rng: mulberry32(314) });
  const totalUnique = new Set(exhaustBoard.validLines.map((l) => l.undirectedKey)).size;
  const solvedKeys = new Set<string>();
  const solvedList: CrossSolvedLine[] = [];
  assert.equal(countRemainingCrossLinks(exhaustBoard, solvedKeys), totalUnique);
  assert.equal(hasRemainingCrossLink(exhaustBoard, solvedKeys), true);
  while (hasRemainingCrossLink(exhaustBoard, solvedKeys)) {
    const before = countRemainingCrossLinks(exhaustBoard, solvedKeys);
    const next = pickHintLine(exhaustBoard, solvedList);
    assert.ok(next !== null, `expected hint while ${before} links remain`);
    solvedKeys.add(next.undirectedKey);
    solvedList.push({
      id: solvedList.length + 1,
      indices: next.indices,
      values: next.values,
      op: next.op,
      symbol: next.symbol,
      undirectedKey: next.undirectedKey,
      sharedIndices: findSharedCrossTiles(next.indices, solvedList),
      solvedAt: 0,
    });
    assert.equal(countRemainingCrossLinks(exhaustBoard, solvedKeys), before - 1);
  }
  assert.equal(countRemainingCrossLinks(exhaustBoard, solvedKeys), 0);
  assert.equal(hasRemainingCrossLink(exhaustBoard, solvedKeys), false);
  assert.equal(pickHintLine(exhaustBoard, solvedList), null);
  assert.equal(solvedList.length, totalUnique);
  assert.equal(DEFAULT_SETTINGS.mode, DEFAULT_GAME_MODE);
  assert.equal(DEFAULT_SETTINGS.crossSize, DEFAULT_CROSS_SIZE);
  assert.equal(sanitizeSettings({}).mode, 'rhythm');
  assert.equal(sanitizeSettings({}).crossSize, 19);
  assert.equal(sanitizeSettings({ mode: 'cross', crossSize: 24 }).mode, 'cross');
  assert.equal(sanitizeSettings({ mode: 'cross', crossSize: 24 }).crossSize, 24);
  assert.equal(
    sanitizeSettings({ mode: 'bogus' as never, crossSize: 99 as never }).mode,
    'rhythm'
  );
  assert.equal(
    sanitizeSettings({ mode: 'bogus' as never, crossSize: 99 as never }).crossSize,
    19
  );
  assert.equal(
    settingsBestKey({ mode: 'rhythm', operation: 'add', mathLevel: 'beginner', cellCount: 5, crossSize: 19 }),
    'add:beginner:5'
  );
  assert.equal(
    settingsBestKey({ mode: 'cross', operation: 'add', mathLevel: 'beginner', cellCount: 5, crossSize: 24 }),
    'cross:add:beginner:24'
  );
});


test('a completed hive enters one ten-second bonus only when links remain', async () => {
  const { CROSS_BONUS_SECONDS, getCrossClearAction, crossLinkColor } = await import('./cross');
  assert.equal(CROSS_BONUS_SECONDS, 10);
  assert.equal(getCrossClearAction(false, 6), 'continue');
  assert.equal(getCrossClearAction(true, 6), 'bonus');
  assert.equal(getCrossClearAction(false, 4), 'continue');
  assert.equal(getCrossClearAction(true, 0), 'finish');
  assert.equal(getCrossClearAction(false, 0), 'finish');
  const colors = Array.from({ length: 200 }, (_, i) => crossLinkColor(i));
  assert.equal(new Set(colors).size, colors.length);
  assert.equal(crossLinkColor(3), crossLinkColor(3));
});

test('Pulse Count sequence rules generate exact counting, odd, even, and prime series', () => {
  assert.deepEqual([...GAME_MODES], ['rhythm', 'cross', 'sequence', 'trail']);
  assert.deepEqual([...SEQUENCE_RULES], ['count', 'odd', 'even', 'prime']);
  assert.equal(DEFAULT_SETTINGS.sequenceRule, DEFAULT_SEQUENCE_RULE);

  assert.equal(isPrime(0), false);
  assert.equal(isPrime(1), false);
  assert.equal(isPrime(2), true);
  assert.equal(isPrime(3), true);
  assert.equal(isPrime(4), false);
  assert.equal(isPrime(17), true);
  assert.equal(isPrime(19), true);
  assert.equal(isPrime(21), false);
  assert.equal(isPrime(97), true);

  assert.deepEqual(buildSequenceSlice('count', 0, 7), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(buildSequenceSlice('count', 7, 4), [8, 9, 10, 11]);
  assert.deepEqual(buildSequenceSlice('odd', 0, 7), [1, 3, 5, 7, 9, 11, 13]);
  assert.deepEqual(buildSequenceSlice('even', 0, 7), [2, 4, 6, 8, 10, 12, 14]);
  assert.deepEqual(buildSequenceSlice('prime', 0, 7), [2, 3, 5, 7, 11, 13, 17]);
  assert.deepEqual(buildSequenceSlice('prime', 7, 4), [19, 23, 29, 31]);

  for (let i = 0; i < 30; i++) {
    assert.equal(isPrime(nthSequenceValue('prime', i)), true);
    assert.equal(nthSequenceValue('odd', i) % 2, 1);
    assert.equal(nthSequenceValue('even', i) % 2, 0);
  }
});

test('Pulse Count waves are distinct, shuffled, contain all 7 targets, and evaluate beat timing cleanly', () => {
  const rng = mulberry32(2027);
  for (const rule of SEQUENCE_RULES as readonly SequenceRule[]) {
    for (let waveNum = 1; waveNum <= 4; waveNum++) {
      const wave = buildSequenceWave(rule, waveNum, rng);
      assert.equal(wave.orderedValues.length, SEQUENCE_WAVE_SIZE);
      assert.equal(wave.tiles.length, SEQUENCE_WAVE_SIZE);
      assert.equal(new Set(wave.tiles).size, SEQUENCE_WAVE_SIZE);
      assert.deepEqual([...wave.tiles].sort((a, b) => a - b), wave.orderedValues);
      assert.notDeepEqual(wave.tiles, wave.orderedValues, 'wave tiles should not stay strictly sorted');
    }

    const showcase = getShowcaseSequenceWave(rule);
    assert.equal(showcase.tiles.length, SEQUENCE_WAVE_SIZE);
    assert.deepEqual([...showcase.tiles].sort((a, b) => a - b), showcase.orderedValues);
  }

  // Timing windows near beat 0/1 -> perfect, slightly off -> great, halfway -> good
  assert.equal(evaluateSequenceBeatTiming(0.0).tier, 'perfect');
  assert.equal(evaluateSequenceBeatTiming(0.92).tier, 'perfect');
  assert.equal(evaluateSequenceBeatTiming(0.18).tier, 'perfect');
  assert.equal(evaluateSequenceBeatTiming(0.30).tier, 'great');
  assert.equal(evaluateSequenceBeatTiming(0.70).tier, 'great');
  assert.equal(evaluateSequenceBeatTiming(0.50).tier, 'good');
  assert.equal(evaluateSequenceBeatTiming(0.50).advancesStreak, false);

  const hit = computeSequenceHitPoints({ tier: 'perfect', streakBefore: 4, isWaveClear: true });
  assert.equal(hit.base, 120);
  assert.equal(hit.streakBonus, 60);
  assert.equal(hit.waveBonus, SEQUENCE_WAVE_CLEAR_BONUS);
  assert.equal(hit.total, 120 + 60 + SEQUENCE_WAVE_CLEAR_BONUS);

  // Flat-top prism layout fits cleanly inside both mobile and desktop containers
  for (const [w, h] of [[340, 380], [540, 560]] as const) {
    const lay = buildPrismHexLayout(w, h, 14);
    assert.equal(lay.cells.length, 7);
    assert.equal(lay.cells.filter((c) => c.isCenter).length, 1);
    for (const c of lay.cells) {
      for (const v of c.vertices) {
        assert.ok(v.x >= 0 && v.x <= w, `prism x out of bounds: ${v.x} in ${w}`);
        assert.ok(v.y >= 0 && v.y <= h, `prism y out of bounds: ${v.y} in ${h}`);
      }
    }
  }

  // Persistence & best key isolation for sequence mode
  assert.equal(sanitizeSettings({ mode: 'sequence', sequenceRule: 'prime' }).mode, 'sequence');
  assert.equal(sanitizeSettings({ mode: 'sequence', sequenceRule: 'prime' }).sequenceRule, 'prime');
  assert.equal(sanitizeSettings({ mode: 'sequence', sequenceRule: 'bogus' as never }).sequenceRule, 'count');
  assert.equal(
    settingsBestKey({ mode: 'sequence', sequenceRule: 'prime', operation: 'add', mathLevel: 'challenge', cellCount: 5 }),
    'seq:prime:challenge'
  );
  assert.notEqual(
    settingsBestKey({ mode: 'sequence', sequenceRule: 'odd', operation: 'add', mathLevel: 'beginner', cellCount: 5 }),
    settingsBestKey({ mode: 'sequence', sequenceRule: 'even', operation: 'add', mathLevel: 'beginner', cellCount: 5 })
  );
});

test('Beat Tap and Cross Link apply the level multiplier once at round end', () => {
  const raw = { ...createInitialStats(), score: 375, correct: 3 };
  for (const mode of ['rhythm', 'cross'] as const) {
    for (const [mathLevel, multiplier, score] of [
      ['beginner', 1, 375],
      ['standard', 1.15, 431],
      ['challenge', 1.30, 488],
    ] as const) {
      const settings = { ...DEFAULT_SETTINGS, mode, mathLevel, trackId: 'driftwood-lullaby' as const };
      const summary = summarizeRound(raw, 4, settings, {
        score: 400, accuracy: 75, bestStreak: 2, correct: 3, updatedAt: 0,
      });
      assert.equal(summary.score, score);
      assert.deepEqual(summary.difficultyScore, { base: 375, multiplier });
      assert.equal(summary.previousBestScore, 400);
      assert.equal(summary.isNewBest, score > 400);
      assert.equal(summary.accuracy, 75);
      assert.equal(raw.score, 375);
      const empty = summarizeRound(createInitialStats(), 4, settings);
      assert.equal(empty.score, 0);
      assert.equal(empty.isNewBest, false);
    }
  }
});

test('Pulse Count scores do not change at any beat speed', () => {
  for (const mathLevel of ['beginner', 'standard', 'challenge'] as const) {
    const summary = summarizeRound(
      { ...createInitialStats(), score: 375, correct: 3 },
      3,
      { ...DEFAULT_SETTINGS, mode: 'sequence', mathLevel, trackId: 'driftwood-lullaby' },
    );
    assert.equal(summary.score, 375);
    assert.equal(summary.difficultyScore, undefined);
  }
});
