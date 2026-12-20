import type { ThemeId } from '../game/types';
import { drawImpactCrest } from './themeImpact';
import type { SequenceTimingTier } from '../game/sequence';

export const impactDuration = { perfect: .72, great: .53, good: 0 } satisfies Record<SequenceTimingTier, number>;
const tau = Math.PI * 2;

// Reef retains its original Great and Perfect accents.
export const pulseColors = {
  reef:   { great: '#52ffe0', greatEdge: '#009dff', perfectEdge: '#ff7628', sparks: '#ff9235', sweep: '#ff742d' },
  ember:  { great: '#ffab54', greatEdge: '#ff3215', perfectEdge: '#ff531b', sparks: '#ff5821', sweep: '#ff4114' },
  aurora: { great: '#94ffe1', greatEdge: '#9862ff', perfectEdge: '#ff71db', sparks: '#76ffde', sweep: '#b37aff' },
  disco:  { great: '#39faff', greatEdge: '#3852ff', perfectEdge: '#ff219d', sparks: '#ff3db6', sweep: '#ff15b7' },
  bloom:  { great: '#ffbccc', greatEdge: '#ff4880', perfectEdge: '#fa587d', sparks: '#ffc2e1', sweep: '#ee527b' },
} satisfies Record<ThemeId, Record<string, string>>;

// Coordinates in these effects are fractions of the struck key or dial radius.
function flare(ctx: CanvasRenderingContext2D, x: number, radius: number) {
  ctx.beginPath();
  ctx.moveTo(x - radius, 0);
  ctx.quadraticCurveTo(x, 0, x, -radius * 1.5);
  ctx.quadraticCurveTo(x, 0, x + radius, 0);
  ctx.quadraticCurveTo(x, 0, x, radius * 1.5);
  ctx.quadraticCurveTo(x, 0, x - radius, 0);
  ctx.fill();
}

// Light races out in both directions from the strike. Only one sweep is
// active at a time, so fast alternating hits never stack full-board glows.
export interface DialSweep {
  angle: number;
  age: number;
  clear: boolean;
  color: string;
  accent: string;
}

export function drawDialSweep(ctx: CanvasRenderingContext2D, radius: number, sweep: DialSweep, theme: ThemeId) {
  const { age: t, clear, color, accent } = sweep;
  const travel = 1 - (1 - t) ** 3;
  const fade = (1 - t) ** 1.5;
  ctx.save();
  ctx.scale(radius, radius);
  ctx.rotate(sweep.angle);
  const halo = ctx.createRadialGradient(0, 0, .65, 0, 0, 1.35);
  halo.addColorStop(0, accent + '00');
  halo.addColorStop(.43, accent + '99');
  halo.addColorStop(.5, color);
  halo.addColorStop(.64, accent + '65');
  halo.addColorStop(1, accent + '00');
  ctx.fillStyle = halo;
  ctx.globalAlpha = fade * (clear ? 1 : .74);
  ctx.fillRect(-1.35, -1.35, 2.7, 2.7);

  if (theme !== 'reef') drawImpactCrest(ctx, theme, 1.03, t);

  // Equalizer spikes fire in sequence as the two comets pass.
  ctx.lineCap = 'round';
  for (let i = 0; i < 72; i++) {
    const lag = travel - Math.min(i, 72 - i) / 36;
    const power = Math.max(0, 1 - Math.abs(lag) * 3);
    const len = (.04 + power * (clear ? .36 : .21)) * (i % 3 === 0 ? 1 : .52);
    ctx.strokeStyle = i % 3 === 0 ? '#fff' : i % 2 ? color : accent;
    ctx.globalAlpha = Math.min(1, (.28 + power) * fade * 2);
    ctx.lineWidth = i % 3 === 0 ? .023 : .013;
    ctx.beginPath();
    ctx.moveTo(1.06, 0);
    ctx.lineTo(1.06 + len, 0);
    ctx.stroke();
    ctx.rotate(tau / 72);
  }
  for (const direction of [-1, 1]) {
    ctx.save();
    ctx.scale(1, direction);
    ctx.rotate(Math.PI * travel);
    ctx.globalAlpha = Math.min(1, fade * 3);
    for (let i = 0; i < 3; i++) {
      ctx.strokeStyle = [accent, color, '#fff'][i];
      ctx.lineWidth = [.08, .045, .018][i];
      ctx.beginPath();
      ctx.arc(0, 0, 1, -Math.min(travel * Math.PI, 1.6 - i * .38), 0);
      ctx.stroke();
    }
    ctx.fillStyle = '#fff';
    flare(ctx, 1, .15 * (1 - t));
    ctx.restore();
  }
  ctx.restore();
}

export function drawPulseImpact(
  ctx: CanvasRenderingContext2D,
  radius: number,
  tier: 'great' | 'perfect',
  t: number,
  color: string,
  theme: ThemeId,
) {
  const perfect = tier === 'perfect';
  const travel = 1 - (1 - t) ** 4;
  const fade = (1 - t) ** 1.6;
  const reach = .8 + travel * (perfect ? 2.18 : 1.37);
  const accent = perfect ? pulseColors[theme].perfectEdge : pulseColors[theme].greatEdge;
  ctx.save();
  ctx.scale(radius, radius);
  ctx.lineCap = 'round';
  const bloom = ctx.createRadialGradient(0, 0, .63, 0, 0, reach + .65);
  bloom.addColorStop(0, '#fff');
  bloom.addColorStop(.14, color);
  bloom.addColorStop(.43, accent + '66');
  bloom.addColorStop(1, accent + '00');
  ctx.fillStyle = bloom;
  ctx.globalAlpha = fade * .87;
  ctx.fillRect(-4, -4, 8, 8);

  if (theme !== 'reef') drawImpactCrest(ctx, theme, reach, t);

  // Long tapered rays shoot past the leading ring and break into sparks.
  const rays = perfect ? 18 : 12;
  for (let i = 0; i < rays; i++) {
    ctx.rotate(tau / rays);
    const tip = reach * (i % 3 === 0 ? 1.48 : i % 2 ? 1.1 : .89);
    const tail = .74 + (tip - .74) * t;
    const width = (i % 3 === 0 ? .14 : .065) * fade;
    ctx.fillStyle = i % 3 === 0 ? '#fff' : i % 2 ? color : accent;
    ctx.globalAlpha = fade;
    ctx.beginPath();
    ctx.moveTo(tail, 0);
    ctx.lineTo(tail + .22, width);
    ctx.lineTo(tip, 0);
    ctx.lineTo(tail + .22, -width);
    ctx.fill();
  }

  ctx.globalAlpha = fade * .9;
  ctx.lineWidth = .085 * (1 - t);
  ctx.strokeStyle = color;
  ctx.beginPath();
  ctx.arc(0, 0, reach, 0, tau);
  ctx.stroke();
  if (perfect) {
    ctx.strokeStyle = '#fff8d5';
    ctx.lineWidth = .04;
    ctx.beginPath();
    ctx.arc(0, 0, .8 + travel * 1.25, 0, tau);
    ctx.stroke();
  }

  // Spiral six white-hot stars off the prism corners.
  ctx.rotate((perfect ? 1 : -1) * travel * 1.65);
  for (let i = 0; i < 6; i++) {
    ctx.rotate(tau / 6);
    const r = .91 + travel * (perfect ? .74 : .48);
    ctx.strokeStyle = color;
    ctx.globalAlpha = fade;
    ctx.lineWidth = .13 * (1 - t);
    ctx.beginPath();
    ctx.arc(0, 0, r, -.8 * (1 - t), 0);
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.globalAlpha = Math.min(1, fade * 2.5);
    flare(ctx, r, (perfect ? .29 : .19) * (1 - t));
  }
  ctx.restore();
}
