import assert from 'node:assert/strict';
import test from 'node:test';
import { getShowcaseTrailData } from '../game/trail';
import { THEME_IDS } from '../game/types';
import { addTrailHit, trailColor, trailDemoFrame, type TrailHit } from './trailImpact';

test('Order Trail preview lands on every tile, holds for the clear and loops', () => {
  const { solutionPath } = getShowcaseTrailData('asc');
  const steps: number[] = [];
  let lastTravel = 0;
  let clearFrames = 0;
  for (let frame = 0; frame < 360; frame++) {
    const { step, travel } = trailDemoFrame(frame / 60, solutionPath.length);
    assert.ok(travel >= 0 && travel <= 1);
    if (step !== steps.at(-1)) {
      steps.push(step);
      if (steps.length > 1 && step === 0) break;
    } else {
      assert.ok(travel >= lastTravel);
    }
    if (step === solutionPath.length - 1) clearFrames++;
    lastTravel = travel;
  }
  assert.deepEqual(steps, [...solutionPath.keys(), 0]);
  assert.ok(clearFrames >= 30);
});

test('Fast drags bound active bursts and give the clear its own effect', () => {
  const hits: TrailHit[] = [];
  for (let i = 0; i < 10; i++) {
    addTrailHit(hits, {
      cellIndex: i, stepIndex: i, totalSteps: 10, streak: i + 1, points: 50, isBoardClear: i === 9,
    });
    assert.ok(hits.length <= 3);
    assert.equal(hits.at(-1)?.stepIndex, i);
    if (i === 3) assert.equal(hits.at(-1)?.powered, true);
  }
  assert.equal(hits.length, 1);
  assert.ok(hits[0].powered && hits[0].isBoardClear);
});

test('Trail colour runs in reverse for descending order across all themes', () => {
  for (const theme of THEME_IDS) {
    for (const t of [0, .25, .5, .75, 1]) {
      assert.equal(trailColor(theme, 'asc', t, 75), trailColor(theme, 'desc', 1 - t, 75));
    }
  }
});
