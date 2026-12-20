import { blossom, petal } from './stageScenery';
import type { ThemeId } from '../game/types';

type ImpactTheme = Exclude<ThemeId, 'reef'>;

const tau = Math.PI * 2;

// Draw in local units with the flame pointing up. The outer lick bends while
// the hotter core stays anchored, so even the small cinders flicker in flight.
function flame(ctx: CanvasRenderingContext2D, bend: number) {
  ctx.fillStyle = '#ff431b';
  ctx.beginPath();
  ctx.moveTo(0, .65);
  ctx.bezierCurveTo(-1.25, .35, -.75, -.85, -.86, -1.12);
  ctx.quadraticCurveTo(-.6, -.98, -.48, -.58);
  ctx.bezierCurveTo(-.58, -1.48, bend, -1.6, bend - .24, -2.55);
  ctx.bezierCurveTo(bend + .65, -2, .24, -1.26, .55, -.95);
  ctx.lineTo(.8, -1.33);
  ctx.quadraticCurveTo(1.24, .3, 0, .65);
  ctx.fill();
  ctx.fillStyle = '#ffb526';
  ctx.beginPath();
  ctx.moveTo(0, .56);
  ctx.bezierCurveTo(-1, .22, -.23, -.71, bend * .5, -1.52);
  ctx.bezierCurveTo(.22, -.56, 1.05, .05, 0, .56);
  ctx.fill();
  ctx.fillStyle = '#fffbd8';
  ctx.beginPath();
  ctx.ellipse(0, .12, .26, .45, 0, 0, tau);
  ctx.fill();
}

function musicNote(ctx: CanvasRenderingContext2D, angle: number) {
  ctx.rotate(.23 + .32 * Math.sin(angle));
  ctx.translate(0, .56);
  ctx.fillStyle = Math.cos(angle) > 0 ? '#fff66a' : '#40ffff';
  ctx.beginPath();
  ctx.ellipse(-.31, .08, .72, .51, -.35, 0, tau);
  ctx.fill();
  ctx.fillRect(.05, -1.97, .32, 2.04);
  ctx.beginPath();
  ctx.moveTo(.05, -1.97);
  ctx.quadraticCurveTo(1.47, -1.76, 1, -.63);
  ctx.quadraticCurveTo(.92, -1.25, .05, -1.34);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-.69, -.13, .38, .18);
}

// The bars chase around the beat, with white peak markers that break away.
function speakerBurst(ctx: CanvasRenderingContext2D, t: number, fade: number) {
  ctx.rotate(-t * .67);
  const colors = ['#17faff', '#3882ff', '#ff2fc1', '#ffe94e'];
  for (let i = 0; i < 40; i++) {
    ctx.rotate(tau / 40);
    const wave = .5 + .5 * Math.sin(i * tau / 8 - t * 24);
    const len = (.09 + wave * .27 + (i % 5 === 0 ? .17 : 0)) * (1 - t);
    ctx.fillStyle = colors[Math.floor(i / 5) % 4];
    ctx.globalAlpha = .29 * fade;
    ctx.fillRect(-.085, -1.05 - len, .17, len + .15);
    ctx.globalAlpha = Math.min(1, fade * 1.6);
    ctx.fillRect(-.047, -1 - len, .094, len);
    ctx.fillStyle = '#fff';
    ctx.fillRect(-.044, -1.04 - len - t * (.12 + wave * .45), .088, .029);
  }
  ctx.lineWidth = .037;
  for (let j = 0; j < 4; j++) {
    ctx.rotate(tau / 4);
    ctx.strokeStyle = colors[j];
    ctx.beginPath();
    ctx.arc(0, 0, .96, 0, 1.44);
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.fillRect(.92, -.045, .08, .09);
  }
}

// A spiral of opening petals followed by small, fully formed cherry flowers.
function flowerBurst(ctx: CanvasRenderingContext2D, t: number, fade: number) {
  ctx.rotate(t * 1.06);
  for (let i = 0; i < 15; i++) {
    ctx.rotate(tau / 15);
    ctx.save();
    ctx.translate(0, -.79);
    ctx.rotate(.48 - t);
    const size = .44 + .14 * Math.cos(12 * t + i * tau / 3);
    ctx.scale(size * .79, size);
    ctx.globalAlpha = fade * .84;
    petal(ctx, i % 3 === 0 ? '#fff8cf' : '#ff689a');
    ctx.scale(.62, .74);
    petal(ctx, '#ffdfdc');
    ctx.restore();
    ctx.fillStyle = '#fff9a3';
    ctx.globalAlpha = fade;
    ctx.fillRect(-.016, -1 - size - .12 * t, .032, .12);
  }
  ctx.rotate(-t * 2);
  for (let i = 0; i < 5; i++) {
    ctx.rotate(tau / 5);
    ctx.strokeStyle = '#fff0a5';
    ctx.lineWidth = .02;
    ctx.beginPath();
    ctx.arc(0, 0, 1.04, .1, 1.15);
    ctx.stroke();
    ctx.save();
    ctx.translate(1.04, 0);
    blossom(ctx, .18 + .05 * Math.sin(t * 12), t * 3, '#fff2f4');
    ctx.restore();
  }
}

export function traceStageRing(
  ctx: CanvasRenderingContext2D, flower: boolean, x: number, y: number, radius: number, offset: number,
) {
  ctx.beginPath();
  if (flower) {
    for (let i = 0; i <= 100; i++) {
      const a = i * tau / 100;
      const r = (.95 + .1 * Math.cos(a * 5)) * radius;
      ctx.lineTo(x + r * Math.cos(a + offset), y + r * Math.sin(a + offset));
    }
    ctx.closePath();
  } else {
    for (let i = 0; i < 24; i++) {
      const a = offset + i * tau / 24;
      const r = radius * (i % 3 === 0 ? .82 : .92);
      ctx.moveTo(x + r * Math.cos(a), y + r * Math.sin(a));
      ctx.lineTo(x + radius * Math.cos(a), y + radius * Math.sin(a));
    }
  }
}

// The caller supplies position and opacity from its existing particle pool.
export function drawThemeMote(ctx: CanvasRenderingContext2D, theme: ImpactTheme, size: number, angle: number) {
  ctx.save();
  ctx.scale(size, size);
  if (theme === 'disco') {
    musicNote(ctx, angle);
  } else if (theme === 'bloom') {
    if (size > 6.8) blossom(ctx, 1.32, angle * .56, '#ffbbd3');
    else {
      ctx.rotate(angle);
      ctx.scale(1.6, 2.1);
      petal(ctx, '#ffb9cb');
    }
  } else if (theme === 'ember') {
    ctx.rotate(.22 * Math.cos(angle));
    flame(ctx, .55 * Math.sin(angle));
  } else {
    ctx.rotate(angle);
    ctx.fillStyle = '#b18aff';
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      ctx.moveTo(0, -1.6);
      ctx.quadraticCurveTo(.17, -.18, 1.6, 0);
      ctx.lineTo(0, 0);
      ctx.rotate(tau / 4);
    }
    ctx.fill();
    ctx.fillStyle = '#7dffea';
    ctx.beginPath();
    ctx.moveTo(0, -1.9);
    ctx.lineTo(.43, 0);
    ctx.lineTo(0, 1.9);
    ctx.lineTo(-.43, 0);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(0, 0, .37, 0, tau);
    ctx.fill();
  }
  ctx.restore();
}

// Trace the travelling edge of a hit. Each mode uses its arena's existing
// radius and normalized lifetime, without additional timers or emitters.
export function drawImpactCrest(
  ctx: CanvasRenderingContext2D,
  theme: ImpactTheme,
  radius: number,
  t: number,
) {
  const fade = (1 - t) ** 1.45;
  ctx.save();
  ctx.scale(radius, radius);
  ctx.lineCap = 'round';
  if (theme === 'disco') {
    speakerBurst(ctx, t, fade);
  } else if (theme === 'bloom') {
    flowerBurst(ctx, t, fade);
  } else if (theme === 'ember') {
    ctx.rotate(-t * .55);
    for (let i = 0; i < 12; i++) {
      ctx.rotate(tau / 12);
      const flicker = Math.sin(i * 2.4 + t * 18);
      ctx.save();
      ctx.translate(0, -1);
      ctx.scale(.12, (.12 + .032 * flicker) * (i % 2 ? .68 : 1));
      ctx.globalAlpha = fade * .92;
      flame(ctx, .64 + .46 * flicker);
      ctx.restore();
    }
  } else {
    // Counter-rotating curtains of light, with a fine luminous lower edge.
    for (let layer = 0; layer < 2; layer++) {
      ctx.save();
      ctx.rotate(layer ? .65 - t * 1.3 : t * 1.3);
      ctx.strokeStyle = layer ? '#70ffe5' : '#ff83ef';
      ctx.fillStyle = layer ? '#21eab8' : '#a474ff';
      ctx.lineWidth = .026;
      for (let i = 0; i < 6; i++) {
        ctx.rotate(tau / 6);
        ctx.beginPath();
        ctx.moveTo(-.5, -.866);
        ctx.bezierCurveTo(-.13, -.75, .13, -1.25, .5, -.866);
        ctx.globalAlpha = fade;
        ctx.stroke();
        ctx.bezierCurveTo(.09, -1.62, -.14, -.88, -.5, -.866);
        ctx.globalAlpha = fade * .45;
        ctx.fill();
      }
      ctx.restore();
    }
  }
  ctx.restore();
}

// Keep the numbers visible even when neighbouring tiles fire at the same time.
export function protectDigits(
  ctx: CanvasRenderingContext2D,
  board: { width: number; height: number; hexRadius: number },
  cells: readonly { cx: number; cy: number }[],
) {
  ctx.beginPath();
  ctx.rect(0, 0, board.width, board.height);
  const rx = board.hexRadius * .61;
  for (const { cx, cy } of cells) {
    ctx.moveTo(cx + rx, cy);
    ctx.ellipse(cx, cy, rx, rx * .74, 0, 0, tau);
  }
  ctx.clip('evenodd');
}
