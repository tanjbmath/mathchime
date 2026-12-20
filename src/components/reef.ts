/**
 * Self-contained underwater reef backdrop for the Reef theme.
 * Zero external assets or network requests.
 */
export function paintReef(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number
): void {
  const maxDim = Math.max(width, height);

  // Deep ocean vertical gradient
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, '#0a3a58');
  bg.addColorStop(0.28, '#082d47');
  bg.addColorStop(0.65, '#051e32');
  bg.addColorStop(1, '#03121e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Warm sunlit surface glow
  const sun = ctx.createRadialGradient(
    width * 0.5,
    -height * 0.08,
    maxDim * 0.02,
    width * 0.5,
    height * 0.06,
    maxDim * 0.65
  );
  sun.addColorStop(0, 'rgba(130, 245, 236, 0.34)');
  sun.addColorStop(0.32, 'rgba(56, 189, 212, 0.16)');
  sun.addColorStop(0.68, 'rgba(18, 92, 132, 0.05)');
  sun.addColorStop(1, 'rgba(5, 24, 40, 0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, width, height);

  // Soft angled caustic light shafts
  ctx.save();
  const shafts = [
    { x: 0.14, spread: 0.065, alpha: 0.08, tilt: 0.12 },
    { x: 0.31, spread: 0.085, alpha: 0.11, tilt: 0.07 },
    { x: 0.5, spread: 0.105, alpha: 0.13, tilt: 0.0 },
    { x: 0.69, spread: 0.08, alpha: 0.1, tilt: -0.07 },
    { x: 0.87, spread: 0.065, alpha: 0.075, tilt: -0.12 },
  ];
  for (const s of shafts) {
    const topX = width * s.x;
    const botX = topX + width * s.tilt;
    const topHalf = width * s.spread * 0.45;
    const botHalf = width * s.spread * 1.45;
    const rg = ctx.createLinearGradient(topX, 0, botX, height * 0.86);
    rg.addColorStop(0, `rgba(148, 255, 240, ${s.alpha})`);
    rg.addColorStop(0.45, `rgba(74, 214, 224, ${(s.alpha * 0.42).toFixed(3)})`);
    rg.addColorStop(1, 'rgba(10, 48, 72, 0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.moveTo(topX - topHalf, 0);
    ctx.lineTo(topX + topHalf, 0);
    ctx.lineTo(botX + botHalf, height * 0.88);
    ctx.lineTo(botX - botHalf, height * 0.88);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Distant undulating reef hills
  const drawRidge = (
    baseY: number,
    amp: number,
    freq: number,
    phase: number,
    color: string
  ) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, height);
    const steps = 28;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = t * width;
      const y =
        baseY +
        Math.sin(t * Math.PI * freq + phase) * amp +
        Math.cos(t * Math.PI * (freq * 0.55) - phase * 0.7) * (amp * 0.45);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(width, height);
    ctx.closePath();
    ctx.fill();
  };

  drawRidge(height * 0.84, height * 0.032, 3.2, 0.4, 'rgba(6, 36, 56, 0.58)');
  drawRidge(height * 0.89, height * 0.026, 4.1, 1.9, 'rgba(4, 25, 42, 0.78)');
  drawRidge(height * 0.94, height * 0.018, 2.7, 3.1, 'rgba(3, 16, 28, 0.9)');

  // Subtle corner kelp blades
  const drawKelp = (baseX: number, swayDir: number, bladeHeight: number, color: string) => {
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(baseX - 9, height);
    ctx.quadraticCurveTo(
      baseX + swayDir * 22,
      height - bladeHeight * 0.45,
      baseX - swayDir * 10,
      height - bladeHeight
    );
    ctx.quadraticCurveTo(
      baseX + swayDir * 36,
      height - bladeHeight * 0.52,
      baseX + 9,
      height
    );
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  drawKelp(width * 0.05, 1, height * 0.24, 'rgba(8, 56, 74, 0.42)');
  drawKelp(width * 0.09, -0.8, height * 0.17, 'rgba(12, 74, 90, 0.34)');
  drawKelp(width * 0.95, -1, height * 0.22, 'rgba(8, 56, 74, 0.4)');
  drawKelp(width * 0.91, 0.7, height * 0.15, 'rgba(12, 74, 90, 0.32)');
}
