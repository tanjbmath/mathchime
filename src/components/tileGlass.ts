/**
 * Reuse unit-radius shapes across the entire board. The light stays under the
 * labels, even when the glass catches a strong reflection on a correct hit.
 */
export function createTileGlass(ctx: CanvasRenderingContext2D) {
  const face = new Path2D('M0 -.79 L.684 -.395 V.395 L0 .79 L-.684 .395 V-.395 Z');
  const reflection = new Path2D(
    'M-.684 -.395 L0 -.79 L.684 -.395 V-.2 Q.05 -.41 -.684 .07 Z'
  );
  const rim = new Path2D('M-.735 -.42 L0 -.845 L.735 -.42');
  const gloss = new Path2D('M-.56 -.33 L-.32 -.47 M-.21 -.53 L-.19 -.54');
  const lowerEdge = new Path2D('M-.58 .35 Q0 .8 .58 .35 L0 .72 Z');
  const star = new Path2D('M0 -1 Q.08 -.09 .88 0 Q.08 .09 0 1 Q-.08 .09 -.88 0 Q-.08 -.09 0 -1 Z');

  return (
    x: number, y: number, radius: number, tint: string,
    progress: number, strength: number
  ) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(radius, radius);
    ctx.fillStyle = tint;
    ctx.fill(reflection);
    ctx.fill(lowerEdge);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 0.022;
    ctx.strokeStyle = 'rgba(255,255,255,.45)';
    ctx.stroke(rim);
    ctx.lineWidth = 0.055;
    ctx.strokeStyle = 'rgba(255,255,255,.62)';
    ctx.stroke(gloss);

    if (progress > 0 && progress < 1) {
      const pulse = Math.sin(Math.PI * progress);
      ctx.fillStyle = '#fff';
      ctx.save();
      ctx.clip(face);
      ctx.translate(2.4 * progress - 1.2, 0);
      ctx.rotate(0.45);
      ctx.globalAlpha *= strength * pulse * 0.2;
      ctx.fillRect(-0.22, -1, 0.26, 2);
      ctx.fillRect(0.12, -1, 0.06, 2);
      ctx.restore();

      // Catch the moving light on the raised edge with a four-point glint.
      const u = (progress - 0.18) / 0.72;
      if (u > 0 && u < 1) {
        const flare = Math.sin(u * Math.PI);
        const sx = (u - 0.5) * 1.46;
        ctx.translate(sx, -0.85 + Math.abs(sx) * 0.577);
        ctx.rotate((u - 0.5) * 1.2);
        const size = (0.12 + 0.14 * strength) * flare;
        ctx.scale(size, size);
        ctx.globalAlpha *= flare * 0.95;
        ctx.fill(star);
      }
    }
    ctx.restore();
  };
}

// Stagger idle reflections from upper left to lower right, then let the board rest.
export function showcaseGleam(time: number, x: number, y: number): number {
  return (time % 4.8 - 0.78 * x - 0.42 * y) / 0.8;
}

/** Six short comets spiral out from the bevel, leaving the number clear. */
export function drawHitFlare(
  ctx: CanvasRenderingContext2D, x: number, y: number,
  radius: number, progress: number, color: string
) {
  const ease = 1 - (1 - progress) ** 3;
  const distance = (0.69 + 0.49 * ease) * radius;
  const pulse = Math.sin(Math.PI * progress ** 0.7);
  const size = radius * 0.17 * pulse;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(1.36 * ease);
  ctx.lineCap = 'round';
  ctx.strokeStyle = color;
  ctx.fillStyle = '#fff';
  for (let i = 0; i < 6; i++) {
    ctx.rotate(Math.PI / 3);
    ctx.beginPath();
    ctx.arc(0, 0, distance, -0.64 * pulse, 0);
    ctx.globalAlpha = pulse * 0.65;
    ctx.lineWidth = 0.085 * radius;
    ctx.stroke();
    ctx.globalAlpha = pulse;
    ctx.beginPath();
    ctx.moveTo(distance - size, 0);
    ctx.lineTo(distance, -size * 0.52);
    ctx.lineTo(distance + size, 0);
    ctx.lineTo(distance, size * 0.52);
    ctx.fill();
  }
  ctx.restore();
}
