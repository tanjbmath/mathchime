// Layered underwater art. Painted into the static backdrop cache only on resize/theme change.
export function paintReef(ctx: CanvasRenderingContext2D, width: number, height: number) {
  const sea = ctx.createLinearGradient(0, 0, 0, height);
  sea.addColorStop(0, '#117da3');
  sea.addColorStop(.28, '#074c75');
  sea.addColorStop(.7, '#09294f');
  sea.addColorStop(1, '#080f32');
  ctx.fillStyle = sea;
  ctx.fillRect(0, 0, width, height);

  const light = ctx.createRadialGradient(width * .44, 0, 0, width * .44, 0, width * .66);
  light.addColorStop(0, '#61ffefb0');
  light.addColorStop(.48, '#05dce42e');
  light.addColorStop(1, '#02143533');
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, width, height);

  // Fan out light through the broken surface.
  ctx.save();
  ctx.scale(width, height);
  const beam = ctx.createLinearGradient(0, 0, 0, .73);
  beam.addColorStop(0, '#aafff822');
  beam.addColorStop(1, '#46fffe00');
  ctx.fillStyle = beam;
  for (const [x, w] of [[.1, .04], [.26, .1], [.372, .02], [.51, .07], [.62, .014], [.67, .12], [.84, .025]]) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + w, 0);
    ctx.lineTo((x + w) * 1.95 - .44, .75);
    ctx.lineTo(x * 1.95 - .44, .75);
    ctx.fill();
  }
  for (let i = 0; i < 95; i++) {
    const x = ((i * 73) % 97) / 97;
    const y = ((i * 43) % 89) / 89;
    ctx.fillStyle = `rgba(153,255,249,${.18 * (1 - y)})`;
    ctx.beginPath();
    ctx.ellipse(x, y * .094, .015 + .042 * (i % 4) / 3, .003 + .002 * Math.sin(i), .04 * Math.sin(i), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Compose the corners independently so narrow screens keep an open centre.
  const scale = Math.min(width / 830, height / 720);
  for (const right of [false, true]) {
    ctx.save();
    ctx.translate(right ? width : 0, height);
    ctx.scale(right ? -scale : scale, scale);
    const paint = (d: string, fill: string | CanvasGradient) => {
      ctx.fillStyle = fill;
      ctx.fill(new Path2D(d));
    };
    const gradient = (top: string, base: string, y: number) => {
      const g = ctx.createLinearGradient(0, y, 0, 0);
      g.addColorStop(0, top);
      g.addColorStop(1, base);
      return g;
    };
    const kelp = (x: number, y: number, size: number, color: string) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(size, size);
      for (let i = -2; i <= 2; i++) {
        ctx.save();
        ctx.rotate(i * .37);
        ctx.scale(i % 2 ? .84 : 1, 1 - Math.abs(i) * .17);
        paint('M0 0 C-47 -63 18 -91 -10 -151 C57 -95 -20 -78 0 0', gradient(color, '#061637', -150));
        ctx.restore();
      }
      ctx.restore();
    };
    ctx.save();
    // Small schools recede toward the shafts of light on either side.
    ctx.translate(0, -height * (right ? .88 : .7) / scale);
    for (const [x, y, size] of [[34, 7, .6], [58, -14, .9], [89, 14, .66], [128, -9, 1], [138, 24, .48]]) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(size, size);
      ctx.rotate(-.21);
      paint('M-9 0 L-20 -8 Q-17 0 -20 8Z M-10 0 Q0 -10 14 0 Q0 10 -10 0', '#032c5366');
      ctx.restore();
    }
    ctx.restore();
    ctx.save();
    ctx.translate(0, right ? -45 : 0);
    kelp(18, -128, 1.55, '#0a5772');
    kelp(146, -42, .8, '#0c4864');
    paint('M0 -200 Q38 -206 53 -144 L84 -137 124 -71 Q182 -84 213 -41 L290 -28 370 55 H0Z', '#0b3054');
    ctx.restore();

    // Glowing staghorn coral on the middle ledge.
    ctx.save();
    ctx.translate(right ? 42 : 74, right ? -76 : -40);
    ctx.scale(right ? 1.15 : .88, right ? 1.15 : .88);
    ctx.strokeStyle = gradient(right ? '#ff917d' : '#d994ff', '#392172', -160);
    ctx.lineCap = 'round';
    for (const [i, branch] of [
      'M0 5 Q-15 -27 4 -53 T12 -118',
      'M0 -31 Q53 -44 53 -72 T79 -111',
      'M5 -56 Q-33 -69 -28 -108 M16 -88 Q40 -100 36 -142',
      'M-26 -89 Q-52 -92 -48 -124 M-28 -102 Q-12 -110 -14 -139 M12 -116 L5 -148',
      'M54 -70 Q86 -74 91 -90 M60 -96 Q50 -119 61 -134 M36 -119 L49 -155',
    ].entries()) {
      ctx.lineWidth = [19, 13, 11, 9, 7][i];
      ctx.stroke(new Path2D(branch));
    }
    ctx.restore();
    kelp(right ? 140 : 7, -18, right ? .87 : 1.4, '#13b8bc');
    paint('M0 -96 Q38 -103 65 -58 Q104 -74 144 -25 L206 -13 238 0 H0Z', gradient('#122f5e', '#050e29', -96));
    kelp(right ? 0 : 124, 14, .57, '#405ed6');
    for (let i = 0; i < 16; i++) {
      const x = 9 + (i * 29) % 154;
      const y = -80 + x * .4 + 15 * Math.sin(i * 23);
      const r = 1 + i % 3;
      const glow = ctx.createRadialGradient(x, y, r, x, y, r * 5);
      glow.addColorStop(0, '#5afae7');
      glow.addColorStop(.23, '#1ceede44');
      glow.addColorStop(1, '#24ffee00');
      ctx.fillStyle = glow;
      ctx.fillRect(x - r * 5, y - r * 5, r * 10, r * 10);
    }
    ctx.restore();
  }
}
