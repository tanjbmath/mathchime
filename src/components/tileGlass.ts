/**
 * Shared translucent glass sheen and impact flare helpers for honeycomb canvases.
 */

export function showcaseGleam(animTime: number, nx: number, ny: number): number {
  const wave = (animTime * 0.26 - (nx * 0.65 + ny * 0.35)) % 1;
  return wave < 0 ? wave + 1 : wave;
}

export function createTileGlass(ctx: CanvasRenderingContext2D) {
  return (
    cx: number,
    cy: number,
    radius: number,
    meniscus: string,
    gleam: number,
    intensity: number
  ): void => {
    const r = radius * 0.84;
    if (r <= 2) return;

    ctx.save();
    // Clip softly to a pointy-top inner hexagon
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI / 180) * (60 * i - 90);
      const vx = cx + r * Math.cos(a);
      const vy = cy + r * Math.sin(a);
      if (i === 0) ctx.moveTo(vx, vy);
      else ctx.lineTo(vx, vy);
    }
    ctx.closePath();
    ctx.clip();

    // Subtle upper specular meniscus crescent
    const topGrad = ctx.createLinearGradient(cx, cy - r, cx, cy + r * 0.1);
    topGrad.addColorStop(0, meniscus);
    topGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0.04)');
    topGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.globalAlpha = Math.max(0.2, Math.min(1, 0.52 * intensity));
    ctx.fillStyle = topGrad;
    ctx.beginPath();
    ctx.ellipse(cx, cy - r * 0.44, r * 0.88, r * 0.46, 0, 0, Math.PI * 2);
    ctx.fill();

    // Optional sweeping diagonal gleam ribbon
    if (gleam > 0.01 && gleam < 0.99) {
      const bandX = cx - r * 1.6 + gleam * r * 3.2;
      const g = ctx.createLinearGradient(bandX - r * 0.45, cy - r, bandX + r * 0.45, cy + r);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.5, 'rgba(255,255,255,0.22)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.globalAlpha = Math.min(1, 0.55 * intensity);
      ctx.fillStyle = g;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    }

    ctx.restore();
  };
}

export function drawHitFlare(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  t: number,
  color: string
): void {
  if (t <= 0 || t >= 1) return;
  const alpha = Math.pow(1 - t, 1.8) * 0.72;
  const len = radius * (0.48 + t * 0.72);
  const thick = Math.max(1.2, (1 - t) * radius * 0.14);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineWidth = thick;

  for (let i = 0; i < 4; i++) {
    const a = (Math.PI / 4) + (Math.PI / 2) * i;
    const inner = radius * (0.14 + t * 0.24);
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
    ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
    ctx.stroke();
  }

  // Soft white-hot center star
  ctx.fillStyle = '#ffffff';
  ctx.globalAlpha = Math.pow(1 - t, 2.2) * 0.55;
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(1, radius * 0.16 * (1 - t)), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
