import type { CrossHexLayout } from '../game/cross';
import { isComboMilestone } from '../game/rules';
import type { HexCellLayout, ThemeId, TrailOrder } from '../game/types';
import { drawDialSweep, drawPulseImpact, pulseColors } from './pulseImpact';
import { drawThemeMote } from './themeImpact';

type Context = CanvasRenderingContext2D;
const tau = 2 * Math.PI;

// Follow the theme through the trail. Descending runs the palette in reverse.
const hues = {
  reef: [192, 161, 46],
  ember: [-5, 22, 50],
  aurora: [170, 247, 310],
  disco: [182, 244, 322],
  bloom: [328, 357, 398],
} satisfies Record<ThemeId, number[]>;

export function trailColor(theme: ThemeId, order: TrailOrder, t: number, lightness: number) {
  const [a, b, c] = hues[theme];
  const u = (order === 'asc' ? t : 1 - t) * 2;
  const hue = u < 1 ? a + (b - a) * u : b + (c - b) * (u - 1);
  return `hsl(${hue.toFixed(1)} 95% ${lightness}%)`;
}

export interface TrailStep {
  cellIndex: number;
  stepIndex: number;
  totalSteps: number;
  streak: number;
  points: number;
  isBoardClear: boolean;
  clearBonus?: number;
}

export interface TrailHit extends TrailStep {
  age: number;
  duration: number;
  powered: boolean;
}

// Only the three most recent hits can emit particles, even on a very fast drag.
export function addTrailHit(hits: TrailHit[], step: TrailStep) {
  const powered = step.isBoardClear || isComboMilestone(step.streak);
  if (step.isBoardClear) hits.length = 0;
  if (hits.length >= 3) hits.shift();
  hits.push({ ...step, age: 0, powered, duration: step.isBoardClear ? .48 : powered ? .6 : .44 });
}

export function trailDemoFrame(time: number, total: number) {
  const interval = .37;
  const end = (total - 1) * interval;
  const elapsed = time % (end + 1.02);
  const step = Math.min(total - 1, Math.floor(elapsed / interval));
  const progress = Math.min(1, (elapsed - step * interval) / interval);
  // Hold on each landing, then accelerate toward the next tile.
  const t = Math.max(0, (progress - .27) / .73);
  return { step, travel: t * t * (3 - 2 * t) };
}

function glint(ctx: Context, r: number) {
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.quadraticCurveTo(r * .13, -r * .12, r * .8, 0);
  ctx.quadraticCurveTo(r * .13, r * .12, 0, r);
  ctx.quadraticCurveTo(-r * .13, r * .12, -r * .8, 0);
  ctx.quadraticCurveTo(-r * .13, -r * .12, 0, -r);
  ctx.fill();
}

// Two racing lights mark the current head, even when the player stops dragging.
export function drawTrailHead(ctx: Context, cell: HexCellLayout, time: number, color: string) {
  ctx.save();
  ctx.translate(cell.cx, cell.cy);
  ctx.scale(cell.radius, cell.radius);
  ctx.rotate(time * 3.7);
  ctx.lineCap = 'round';
  for (let i = 0; i < 2; i++) {
    ctx.rotate(Math.PI);
    for (let j = 0; j < 3; j++) {
      ctx.strokeStyle = j === 2 ? '#fff' : color;
      ctx.globalAlpha = j === 0 ? .35 : 1;
      ctx.lineWidth = j === 0 ? .18 : j === 1 ? .078 : .03;
      ctx.beginPath();
      ctx.arc(0, 0, .74, -1.85 + j * .45, 0);
      ctx.stroke();
    }
    ctx.save();
    ctx.translate(.74, 0);
    ctx.fillStyle = '#fff';
    glint(ctx, .21);
    ctx.restore();
  }
  ctx.restore();
}

// Trace the actual demonstration or fingertip position, never a future move in play.
export function drawTrailComet(ctx: Context, head: HexCellLayout, x: number, y: number, color: string) {
  const r = head.radius;
  const distance = Math.hypot(y - head.cy, x - head.cx);
  if (distance < r * .22) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.atan2(y - head.cy, x - head.cx));
  for (let i = 0; i < 3; i++) {
    const w = r * [.24, .13, .055][i];
    ctx.globalAlpha = [.32, .95, 1][i];
    ctx.fillStyle = i === 2 ? '#fff' : color;
    ctx.beginPath();
    ctx.moveTo(-distance, 0);
    ctx.lineTo(0, -w);
    ctx.arc(0, 0, w, -Math.PI / 2, Math.PI / 2);
    ctx.fill();
  }
  glint(ctx, r * .34);
  ctx.restore();
}

// Analytic trajectories keep sparks outside the tile, rather than losing them
// behind the number. Streak hits spiral farther and fling larger theme motifs.
export function drawTrailHit(ctx: Context, lay: CrossHexLayout, hit: TrailHit, theme: ThemeId) {
  const cell = lay.cells[hit.cellIndex];
  const t = hit.age / hit.duration;
  const clear = hit.isBoardClear;
  const powered = hit.powered;
  const palette = pulseColors[theme];
  const color = powered ? '#fff49b' : palette.great;
  const radius = cell.radius * (.83 + Math.min(hit.streak, 10) * .018);
  ctx.save();
  ctx.translate(cell.cx, cell.cy);
  ctx.rotate(hit.stepIndex * .47);
  drawPulseImpact(ctx, radius, powered ? 'perfect' : 'great', t, color, theme);
  ctx.restore();

  if (clear) {
    ctx.save();
    ctx.translate(lay.centerX, lay.centerY);
    drawDialSweep(ctx, Math.min(lay.width, lay.height) * (.27 + .22 * (1 - (1 - t) ** 3)), {
      age: t, clear, color, accent: palette.sweep,
      angle: Math.atan2(cell.cy - lay.centerY, cell.cx - lay.centerX),
    }, theme);
    ctx.restore();
  }

  const count = clear ? 32 : powered ? 14 : 8;
  const travel = 1 - (1 - t) ** 2.5;
  const reach = clear ? Math.hypot(lay.width, lay.height) * .51 : radius * (powered ? 3.3 : 2.35);
  for (let i = 0; i < count; i++) {
    const angle = i * tau / count + hit.stepIndex * .71 + travel * (i % 2 ? .42 : -.23);
    const distance = radius * .65 + travel * reach * (.68 + .32 * Math.cos(i * 2.4));
    const size = radius * (i % 3 === 0 ? .21 : .12) * (1 - t * .48);
    ctx.save();
    ctx.translate((clear ? lay.centerX : cell.cx) + Math.cos(angle) * distance,
      (clear ? lay.centerY : cell.cy) + Math.sin(angle) * distance);
    ctx.globalAlpha = Math.min(1, (1 - t) * 2.3);
    if (theme !== 'reef' && i % 3 !== 1) {
      drawThemeMote(ctx, theme, size, angle + t * 5);
    } else if (theme !== 'reef' || i % 2) {
      ctx.fillStyle = i % 3 ? '#fff' : color;
      ctx.rotate(angle + t * 4);
      glint(ctx, size * 1.6);
    } else {
      ctx.strokeStyle = color;
      ctx.lineWidth = size * .19;
      ctx.beginPath();
      ctx.arc(0, 0, size, 0, tau);
      ctx.stroke();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = size * .28;
      ctx.beginPath();
      ctx.arc(0, 0, size * .66, 3.5, 4.65);
      ctx.stroke();
    }
    ctx.restore();
  }
}
