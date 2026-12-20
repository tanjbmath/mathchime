// The landscape is painted once on resize. Moving layers use CSS pixel units.
type Brush = CanvasRenderingContext2D;
const tau = 2 * Math.PI;

function disc(ctx: Brush, x: number, y: number, r: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, tau);
  ctx.fill();
}

function halo(ctx: Brush, x: number, y: number, r: number, color: string) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, color.slice(0, 7) + '00');
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

// A notched petal, pointing outward from the local origin.
export function petal(ctx: Brush, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(-.62, -.39, -.44, -1.1, -.1, -1);
  ctx.lineTo(0, -.85);
  ctx.lineTo(.1, -1);
  ctx.bezierCurveTo(.44, -1.1, .62, -.39, 0, 0);
  ctx.fill();
}

export function blossom(ctx: Brush, size: number, angle: number, color: string) {
  ctx.save();
  ctx.rotate(angle);
  ctx.scale(size, size);
  for (let k = 0; k < 5; k++) {
    ctx.rotate(tau / 5);
    petal(ctx, color);
    ctx.fillStyle = '#ff5187';
    ctx.fillRect(-.03, -.52, .06, .47);
    disc(ctx, 0, -.47, .075, '#fffac5');
  }
  disc(ctx, 0, 0, .23, '#ffbd52');
  disc(ctx, 0, 0, .12, '#fffee6');
  ctx.restore();
}

// Keep the moon and its reflection in the gap beside the desktop settings.
const moonX = (w: number, h: number, home: boolean) =>
  home && w >= 960 && h >= 560 ? w * .57 : w * .79;

export function paintPond(ctx: Brush, w: number, h: number, home: boolean) {
  const unit = Math.min(w, h);
  const mx = moonX(w, h, home), my = h * .34;
  halo(ctx, mx, my, unit * .49, '#fff4a95c');
  disc(ctx, mx, my, unit * .118, '#ffdf9860');
  disc(ctx, mx, my, unit * .108, '#fff2c6d9');
  disc(ctx, mx, my, unit * .099, '#fff4d7');
  // Layered ink hills frame the board. Leave the upper HUD in shadow.
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = ['#468583', '#256466', '#10474d', '#093139', '#031e27'][i];
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let x = 0; x <= w + 2; x += 2) {
      const a = x / unit;
      const ridge = Math.abs(Math.sin(a * 6 + i * 1.4)) * .1
        + Math.sin(a * 23 - i) * .014 + Math.sin(a * 64) * .005 + Math.cos(a * 247) * .003;
      ctx.lineTo(x, h * (.47 + i * .084 - ridge) + Math.sin(x / w * Math.PI) * unit * .24);
    }
    ctx.lineTo(w, h);
    ctx.fill();
  }
  const water = ctx.createLinearGradient(0, .79 * h, 0, h);
  water.addColorStop(0, '#146264');
  water.addColorStop(.55, '#082e38');
  water.addColorStop(1, '#021620');
  ctx.fillStyle = water;
  ctx.fillRect(0, .79 * h, w, .21 * h);
  for (let i = 0; i < 110; i++) {
    ctx.fillStyle = i % 3 ? '#63f9ca2a' : '#fff2b643';
    ctx.fillRect(w * ((i * .618) % 1), h * (.79 + ((i * .414) % 1) * .18), 4 + (i * 17) % 45, 1);
  }
  // Branches follow the edges even on a very narrow screen.
  function branch(x: number, y: number, len: number, angle: number, depth: number) {
    const dx = Math.cos(angle) * len, dy = Math.sin(angle) * len;
    ctx.lineCap = 'round';
    ctx.lineWidth = len * .135;
    ctx.strokeStyle = '#150e24';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + dx * .65, y + dy * .25, x + dx, y + dy);
    ctx.stroke();
    if (depth > 0) {
      branch(x + dx, y + dy, len * .78, angle - .42, depth - 1);
      branch(x + dx * .85, y + dy * .76, len * .7, angle + .68, depth - 1);
    }
    if (depth < 3) {
      for (let j = 0; j < 4; j++) {
        ctx.save();
        ctx.translate(x + dx + Math.sin(angle * 9 + j * 4) * len * .46, y + dy + Math.cos(j * 4) * len * .42);
        blossom(ctx, len * (.48 - j * .054), j + angle, ['#a5325c', '#ec7394', '#ffb1bb', '#ffe1da'][j]);
        ctx.restore();
      }
    }
  }
  ctx.save();
  branch(-unit * .06, h * .47, unit * .15, -.9, 4);
  ctx.translate(w, h * .86);
  ctx.scale(-.78, .78);
  branch(-unit * .04, 0, unit * .14, -.73, 4);
  ctx.restore();
}

export function animatePond(ctx: Brush, w: number, h: number, time: number, beat: number, hit: number, home: boolean) {
  const unit = Math.min(w, h);
  const mx = moonX(w, h, home);
  ctx.save();
  ctx.globalAlpha = .27 + .4 * beat + .25 * hit;
  halo(ctx, mx, .34 * h, unit * (.22 + beat * .06), '#ffdf97a6');
  for (let i = 0; i < 32; i++) {
    const len = (32 - i) * (.46 + .31 * Math.sin(i * 25 + time * 3));
    ctx.fillStyle = '#fff7b6';
    ctx.fillRect(mx - len + Math.sin(i * 2 + time * 2) * 9, h * (.79 + i * .0048), len * 2, 1.4);
  }
  for (let i = 0; i < 5; i++) {
    const progress = (time * .47 + i * .33) % 1;
    ctx.globalAlpha = (1 - progress) * (.48 + beat * .22);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = '#96ffde';
    ctx.beginPath();
    ctx.ellipse(w * ((.17 + i * .41) % 1), h * (.84 + .078 * (i % 3) / 2), unit * progress * .19, unit * progress * .026, 0, 0, tau);
    ctx.stroke();
  }
  // Ripples flash outward from the moon's reflection on each successful tap.
  if (hit > 0) {
    for (let i = 0; i < 3; i++) {
      const r = unit * (.06 + .48 * (1 - hit) + i * .07);
      ctx.globalAlpha = hit * .94;
      ctx.strokeStyle = i === 1 ? '#ffbed7' : '#fff9bd';
      ctx.lineWidth = (i === 1 ? 4 : 2) * hit;
      ctx.beginPath();
      ctx.ellipse(mx, .858 * h, r, r * .16, 0, 0, tau);
      ctx.stroke();
    }
  }
  for (let i = 0; i < 36; i++) {
    const a = time * (1.2 + i % 3 * .32) + i * 1.7;
    const x = (i * .618 + time * .033) % 1 * w + 13 * Math.sin(a);
    const y = ((i * .23 + time * (.039 + (i % 4) * .01)) % 1) * h + Math.cos(a) * 9;
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = Math.min(1, (.44 + hit * .56) * Math.min(1, y / h * 4));
    ctx.rotate(a * .68);
    const size = 5 + i % 5 + beat * 1.8;
    ctx.scale(size * Math.cos(a), size);
    petal(ctx, i % 2 ? '#ff97b4' : '#ffedd6');
    ctx.restore();
  }
  ctx.restore();
}

export function paintDisco(ctx: Brush, w: number, h: number) {
  const unit = Math.min(w, h), x = w * .5, y = h * .53, r = Math.min(unit * .39, h * .25);
  halo(ctx, x, y, unit * .82, '#ff188b95');
  for (let i = 0; i < 140; i++) {
    const a = i * .618 % 1 * w, b = i * .379 % 1 * h * .74;
    ctx.fillStyle = i % 4 ? '#68eaff70' : '#ff8cddbd';
    ctx.fillRect(a, b, 1.6, 1.6);
    if (i % 7 === 0) {
      ctx.fillRect(a - 3, b, 7, 1);
      ctx.fillRect(a, b - 3, 1, 7);
    }
  }
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, tau);
  ctx.clip();
  const sun = ctx.createLinearGradient(0, y - r, 0, y + r);
  sun.addColorStop(0, '#ffd95eac');
  sun.addColorStop(.4, '#ff4086cc');
  sun.addColorStop(1, '#bd00ff55');
  ctx.fillStyle = sun;
  for (let i = 0; i < 18; i++) ctx.fillRect(x - r, y - r + r * i / 9, r * 2, r / 9 * (1 - i * .046));
  ctx.restore();
  const ground = ctx.createLinearGradient(0, h * .78, 0, h);
  ground.addColorStop(0, '#320f63');
  ground.addColorStop(.54, '#18093e');
  ground.addColorStop(1, '#080519');
  ctx.fillStyle = ground;
  ctx.fillRect(0, h * .78, w, h * .22);
  ctx.strokeStyle = '#9e4cff99';
  ctx.beginPath();
  for (let i = -30; i <= 30; i++) {
    ctx.moveTo(x + i * w * .019, h * .78);
    ctx.lineTo(x + i * w * .15, h);
  }
  ctx.stroke();
}

export function animateDisco(ctx: Brush, w: number, h: number, time: number, beat: number, hit: number) {
  const floor = .78 * h;
  const count = Math.min(96, Math.ceil(w / 10));
  const space = w / count;
  ctx.save();
  ctx.fillStyle = '#cc6bff';
  for (let i = 0; i < 12; i++) {
    const depth = ((time * 2.8 + i) % 12 / 12) ** 2;
    ctx.globalAlpha = (.27 + hit * .42) * (1 - depth);
    ctx.fillRect(0, floor + depth * h * .22, w, 1 + depth);
  }
  const bar = ctx.createLinearGradient(0, floor, 0, floor - h * .28);
  bar.addColorStop(0, '#25eaff');
  bar.addColorStop(.27, '#354aff');
  bar.addColorStop(.6, '#ff25c5');
  bar.addColorStop(1, '#fff649');
  const step = Math.max(4, h / 128);
  for (let i = 0; i < count; i++) {
    const x = i * space, frequency = Math.abs(i - count / 2);
    const level = .49 + .23 * Math.sin(time * 4 + frequency * .48) + .25 * Math.sin(time * 6 + frequency * 2.4);
    const size = (3 + level * (14 + beat * 16 + hit * 24)) * step;
    ctx.globalAlpha = .51 + .23 * beat + .24 * hit;
    ctx.fillStyle = bar;
    for (let k = 0; k < size; k += step) ctx.fillRect(x, floor - k - step, space * .76, step - 1.3);
    ctx.fillStyle = i % 2 ? '#fff975' : '#ff93eb';
    ctx.fillRect(x, floor - size - 5, space * .76, 2.4);
    ctx.fillStyle = i % 2 ? '#fe2bed' : '#01caff';
    ctx.globalAlpha = .16 + .19 * hit;
    ctx.fillRect(x, floor, space * .76, size * .31);
  }
  ctx.globalAlpha = .7 + .3 * beat;
  ctx.fillStyle = '#7cfbff';
  ctx.fillRect(0, floor, w, 1 + hit * 2);
  ctx.restore();
}
