import { animateDisco, animatePond, paintDisco, paintPond } from './stageScenery';
import { paintReef } from './reef';
import React, { useEffect, useRef } from 'react';
import { getTheme } from '../game/themes';
import type { ThemeId } from '../game/types';

interface SpaceBackdropProps {
  theme?: ThemeId;
  reducedMotion: boolean;
  paused?: boolean;
  home?: boolean;
  hits?: number;
  streak?: number;
  getBeatPulse?: () => number;
}

interface AmbientMote {
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
  variant: 0 | 1;
  phase: number;
}

function drawPolygonOutline(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  sides: number,
  rotDeg = -90
): void {
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = (Math.PI / 180) * ((360 / sides) * i + rotDeg);
    const px = cx + r * Math.cos(a);
    const py = cy + r * Math.sin(a);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.stroke();
}

function drawFourPointStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  const inner = r * 0.28;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const rad = i % 2 === 0 ? r : inner;
    const a = (Math.PI / 4) * i;
    const px = x + Math.cos(a) * rad;
    const py = y + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

function drawCrystal(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rot: number): void {
  ctx.beginPath();
  for (let i = 0; i < 3; i++) {
    const a = rot + (Math.PI / 3) * i;
    const dx = Math.cos(a) * r;
    const dy = Math.sin(a) * r;
    ctx.moveTo(x - dx, y - dy);
    ctx.lineTo(x + dx, y + dy);
  }
  ctx.stroke();
}

/**
 * Lightweight themed ambient observatory backdrop.
 * Pre-renders each theme's layered depth gradient, atmospheric light features
 * (ocean caustic shafts, sunset sunbeams, or northern aurora wave curtains),
 * and subtle geometric rings once on resize/theme change, then updates only
 * tiny dirty rectangles around animated ambient motes (bubbles, embers, or stars).
 */
export const SpaceBackdrop: React.FC<SpaceBackdropProps> = ({
  theme = 'reef',
  reducedMotion,
  paused = false,
  home = false,
  hits = 0,
  streak = 0,
  getBeatPulse,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const feedback = useRef({ hits, streak });
  useEffect(() => {
    feedback.current = { hits, streak };
  }, [hits, streak]);
  const reducedRef = useRef(reducedMotion);
  const pausedRef = useRef(paused);

  useEffect(() => {
    reducedRef.current = reducedMotion;
  }, [reducedMotion]);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    const themeDef = getTheme(theme);
    const bd = themeDef.backdrop;
    const staticCanvas = document.createElement('canvas');
    const sCtx = staticCanvas.getContext('2d', { alpha: false });

    let width = Math.max(1, window.innerWidth);
    let height = Math.max(1, window.innerHeight);

    const stage = bd.ambient === 'spectrum' ? animateDisco : bd.ambient === 'pond' ? animatePond : null;
    let lastHits = feedback.current.hits;
    let hit = 0;
    const MOTE_COUNT = stage ? 0 : home ? 48 : 34;
    const motes: AmbientMote[] = Array.from({ length: MOTE_COUNT }, (_, i) => {
      const x = Math.random() * width;
      const y = Math.random() * height;
      const variant: 0 | 1 = i % 3 === 0 ? 0 : 1;
      const isEmber = bd.motes === 'embers';
      const isStar = bd.motes === 'stars';
      return {
        x,
        y,
        prevX: x,
        prevY: y,
        vx: (Math.random() - 0.5) * (isEmber ? 7 : isStar ? 5 : 4),
        vy: isStar
          ? variant === 0
            ? 3.2 + Math.random() * 5.2
            : -0.9 + Math.random() * 1.8
          : isEmber
            ? variant === 0
              ? -10 - Math.random() * 14
              : -5 - Math.random() * 8
            : variant === 0
              ? -6 - Math.random() * 10
              : -2.5 - Math.random() * 6,
        r:
          variant === 0
            ? isStar
              ? 2.8 + (i % 4) * 0.8
              : (home ? 3 : 2.2) + (i % 4) * (home ? 1.8 : 0.85)
            : isStar
              ? 1.9 + (i % 3) * 0.7
              : 1.3 + (i % 3) * 0.45,
        alpha: variant === 0 ? 0.24 + (i % 3) * 0.08 : 0.28 + (i % 4) * 0.09,
        variant,
        phase: i * 0.81,
      };
    });

    const paintStatic = () => {
      if (!sCtx) return;
      staticCanvas.width = width;
      staticCanvas.height = height;
      if (home && theme === 'reef') {
        paintReef(sCtx, width, height);
        return;
      }

      const cx = width * 0.5;
      const cy = height * 0.48;
      const maxDim = Math.max(width, height);
      const minDim = Math.min(width, height);

      const focalY = bd.ambient === 'sunbeams' ? height * 0.34 : height * 0.24;
      const bg = sCtx.createRadialGradient(cx, focalY, maxDim * 0.04, cx, height * 0.62, maxDim * 0.88);
      bg.addColorStop(0, bd.bgStops[0]);
      bg.addColorStop(0.36, bd.bgStops[1]);
      bg.addColorStop(0.75, bd.bgStops[2]);
      bg.addColorStop(1, bd.bgStops[3]);
      sCtx.fillStyle = bg;
      sCtx.fillRect(0, 0, width, height);

      if (bd.ambient === 'spectrum') return paintDisco(sCtx, width, height);
      if (bd.ambient === 'pond') return paintPond(sCtx, width, height, home);

      // Theme-specific atmospheric light layer
      sCtx.save();
      if (bd.ambient === 'caustics') {
        // Pull the same scene into deeper water during play for legible HUD text.
        paintReef(sCtx, width, height);
        const shade = sCtx.createLinearGradient(0, 0, 0, height);
        shade.addColorStop(0, 'rgba(3,16,36,.84)');
        shade.addColorStop(.5, 'rgba(3,16,36,.54)');
        shade.addColorStop(1, 'rgba(3,16,36,.38)');
        sCtx.fillStyle = shade;
        sCtx.fillRect(0, 0, width, height);
      } else if (bd.ambient === 'sunbeams') {
        // Warm dusk sunburst rays fanning gently from upper hearth + soft ember horizon glow
        const originX = cx;
        const originY = -height * 0.08;
        const angles = [-0.52, -0.26, 0, 0.26, 0.52];
        for (let i = 0; i < angles.length; i++) {
          const ang = angles[i] + Math.PI * 0.5;
          const halfSpread = i === 2 ? 0.095 : 0.068;
          const len = maxDim * 1.08;
          const alpha = i === 2 ? 0.065 : i % 2 === 1 ? 0.045 : 0.032;
          const rg = sCtx.createLinearGradient(
            originX,
            originY,
            originX + Math.cos(ang) * len * 0.85,
            originY + Math.sin(ang) * len * 0.85
          );
          rg.addColorStop(0, `rgba(${bd.rayColors[0]}, ${alpha})`);
          rg.addColorStop(0.55, `rgba(${bd.rayColors[1]}, ${(alpha * 0.35).toFixed(3)})`);
          rg.addColorStop(1, `rgba(${bd.rayColors[2]}, 0)`);
          sCtx.fillStyle = rg;
          sCtx.beginPath();
          sCtx.moveTo(originX, originY);
          sCtx.lineTo(
            originX + Math.cos(ang - halfSpread) * len,
            originY + Math.sin(ang - halfSpread) * len
          );
          sCtx.lineTo(
            originX + Math.cos(ang + halfSpread) * len,
            originY + Math.sin(ang + halfSpread) * len
          );
          sCtx.closePath();
          sCtx.fill();
        }
        const horizon = sCtx.createRadialGradient(cx, height * 0.96, minDim * 0.04, cx, height * 0.96, maxDim * 0.62);
        horizon.addColorStop(0, 'rgba(255, 118, 48, 0.14)');
        horizon.addColorStop(0.5, 'rgba(204, 52, 68, 0.055)');
        horizon.addColorStop(1, 'rgba(18, 5, 9, 0)');
        sCtx.fillStyle = horizon;
        sCtx.fillRect(0, 0, width, height);
      } else {
        // Sweeping layered northern aurora borealis ribbons + faint distant micro-stars
        const bands = [
          { y0: height * 0.18, amp: height * 0.075, thick: height * 0.22, rgb: bd.rayColors[0], a: 0.11, phase: 0 },
          { y0: height * 0.27, amp: height * 0.065, thick: height * 0.24, rgb: bd.rayColors[1], a: 0.1, phase: 1.7 },
          { y0: height * 0.12, amp: height * 0.05, thick: height * 0.17, rgb: bd.rayColors[2], a: 0.065, phase: 3.2 },
        ];
        for (const band of bands) {
          const ag = sCtx.createLinearGradient(0, band.y0 - band.thick * 0.5, 0, band.y0 + band.thick * 1.15);
          ag.addColorStop(0, `rgba(${band.rgb}, 0)`);
          ag.addColorStop(0.38, `rgba(${band.rgb}, ${band.a})`);
          ag.addColorStop(0.72, `rgba(${band.rgb}, ${(band.a * 0.36).toFixed(3)})`);
          ag.addColorStop(1, `rgba(${band.rgb}, 0)`);
          sCtx.fillStyle = ag;
          sCtx.beginPath();
          const steps = 10;
          for (let s = 0; s <= steps; s++) {
            const t = s / steps;
            const px = t * width;
            const py =
              band.y0 +
              Math.sin(t * Math.PI * 2.1 + band.phase) * band.amp +
              Math.cos(t * Math.PI * 1.3 - band.phase) * band.amp * 0.35;
            if (s === 0) sCtx.moveTo(px, py - band.thick * 0.4);
            else sCtx.lineTo(px, py - band.thick * 0.4);
          }
          for (let s = steps; s >= 0; s--) {
            const t = s / steps;
            const px = t * width;
            const py =
              band.y0 +
              Math.sin(t * Math.PI * 2.1 + band.phase) * band.amp +
              Math.cos(t * Math.PI * 1.3 - band.phase) * band.amp * 0.35;
            sCtx.lineTo(px, py + band.thick * 0.9);
          }
          sCtx.closePath();
          sCtx.fill();
        }
        // Deterministic static faint pinpoints for starry depth
        for (let i = 0; i < 64; i++) {
          const sx = ((i * 197 + 53) % 997) / 997 * width;
          const sy = ((i * 313 + 89) % 991) / 991 * height;
          const sr = i % 5 === 0 ? 1.4 : 0.9;
          const sa = (0.14 + (i % 4) * 0.06).toFixed(2);
          sCtx.fillStyle = i % 3 === 0 ? `rgba(196, 255, 236, ${sa})` : `rgba(240, 236, 255, ${sa})`;
          sCtx.fillRect(sx, sy, sr, sr);
        }
      }
      sCtx.restore();

      // Subtle central ambient glow behind arena
      const glow = sCtx.createRadialGradient(cx, cy, 12, cx, cy, maxDim * 0.42);
      glow.addColorStop(0, bd.glowStops[0]);
      glow.addColorStop(0.5, bd.glowStops[1]);
      glow.addColorStop(1, bd.glowStops[2]);
      sCtx.fillStyle = glow;
      sCtx.fillRect(0, 0, width, height);

      if (home) return;

      // Delicate thematic architectural rings & framing geometry
      sCtx.save();
      sCtx.translate(cx, cy);
      sCtx.strokeStyle = bd.ringStroke;
      sCtx.lineWidth = 1.2;
      for (const r of [maxDim * 0.23, maxDim * 0.36, maxDim * 0.49]) {
        sCtx.beginPath();
        sCtx.arc(0, 0, r, 0, Math.PI * 2);
        sCtx.stroke();
      }

      if (bd.ambient === 'caustics') {
        sCtx.strokeStyle = bd.ornamentPrimary;
        sCtx.lineWidth = 1.3;
        drawPolygonOutline(sCtx, 0, 0, minDim * 0.44, 6, -90);
        sCtx.strokeStyle = bd.ornamentSecondary;
        drawPolygonOutline(sCtx, 0, 0, minDim * 0.58, 6, -90);
      } else if (bd.ambient === 'sunbeams') {
        // Rotating twin diamond astrolabe (8-point sunburst)
        sCtx.strokeStyle = bd.ornamentPrimary;
        sCtx.lineWidth = 1.35;
        drawPolygonOutline(sCtx, 0, 0, minDim * 0.46, 4, -45);
        drawPolygonOutline(sCtx, 0, 0, minDim * 0.46, 4, 0);
        sCtx.setLineDash([10, 14]);
        sCtx.strokeStyle = bd.ornamentSecondary;
        sCtx.beginPath();
        sCtx.arc(0, 0, minDim * 0.57, 0, Math.PI * 2);
        sCtx.stroke();
      } else {
        // Celestial dashed halo & 8 tiny cardinal compass ticks
        sCtx.setLineDash([6, 12]);
        sCtx.strokeStyle = bd.ornamentPrimary;
        sCtx.lineWidth = 1.4;
        sCtx.beginPath();
        sCtx.arc(0, 0, minDim * 0.44, 0, Math.PI * 2);
        sCtx.stroke();
        sCtx.setLineDash([]);
        sCtx.fillStyle = bd.ornamentSecondary;
        for (let i = 0; i < 8; i++) {
          const a = (Math.PI / 4) * i;
          const tr = minDim * 0.44;
          drawFourPointStar(sCtx, Math.cos(a) * tr, Math.sin(a) * tr, i % 2 === 0 ? 5.5 : 3.2);
        }
      }
      sCtx.restore();
    };

    const drawMotes = (dt: number, elapsed: number, fullRedraw: boolean) => {
      const reduced = reducedRef.current;
      if (stage) {
        ctx.drawImage(staticCanvas, 0, 0);
        const { hits, streak } = feedback.current;
        if (hits > lastHits) hit = .68 + Math.min(10, streak) * .032;
        lastHits = hits;
        const beat = getBeatPulse?.() ?? 0;
        const pulse = home && !beat ? .25 * (1 + Math.sin(elapsed * 5)) : beat;
        stage(ctx, width, height, elapsed, reduced ? 0 : pulse, reduced ? 0 : hit, home);
        hit = Math.max(0, hit - dt * 1.5);
        return;
      }
      if (fullRedraw) {
        ctx.drawImage(staticCanvas, 0, 0);
      } else {
        for (let i = 0; i < MOTE_COUNT; i++) {
          const m = motes[i];
          const pad = Math.ceil(m.r * 2.1) + 4;
          const sx = Math.max(0, Math.floor(m.prevX - pad));
          const sy = Math.max(0, Math.floor(m.prevY - pad));
          const sw = Math.min(width - sx, pad * 2 + 2);
          const sh = Math.min(height - sy, pad * 2 + 2);
          if (sw > 0 && sh > 0) {
            ctx.drawImage(staticCanvas, sx, sy, sw, sh, sx, sy, sw, sh);
          }
        }
      }

      const swayAmp = bd.motes === 'embers' ? 8.5 : bd.motes === 'stars' ? 3.2 : 4.5;
      const swayFreq = bd.motes === 'embers' ? 1.8 : 0.9;

      for (let i = 0; i < MOTE_COUNT; i++) {
        const m = motes[i];
        if (!reduced && dt > 0) {
          m.x += (m.vx + Math.sin(elapsed * swayFreq + m.phase) * swayAmp) * dt;
          m.y += m.vy * dt;
          if (m.y < -12) {
            m.y = height + 12;
            m.x = Math.random() * width;
          } else if (m.y > height + 12) {
            m.y = -12;
            m.x = Math.random() * width;
          }
          if (m.x < -12) m.x = width + 12;
          if (m.x > width + 12) m.x = -12;
        }
        m.prevX = m.x;
        m.prevY = m.y;

        const twinkle = reduced
          ? 1
          : bd.motes === 'stars'
            ? 0.45 + 0.55 * Math.sin(elapsed * 2.4 + m.phase)
            : 0.72 + 0.28 * Math.sin(elapsed * 1.9 + m.phase);
        const a = (m.alpha * twinkle).toFixed(2);

        if (bd.motes === 'bubbles') {
          if (m.variant === 0) {
            ctx.beginPath();
            ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(${bd.moteOutlineRgb}, ${a})`;
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.fillStyle = `rgba(${bd.motePrimaryRgb}, ${m.alpha * twinkle * .16})`;
            ctx.fill();
            ctx.beginPath();
            ctx.arc(m.x, m.y, m.r * .69, 3.6, 4.65);
            ctx.strokeStyle = `rgba(255,255,255,${m.alpha * twinkle * 1.7})`;
            ctx.lineWidth = m.r * .23;
            ctx.stroke();
          } else {
            ctx.fillStyle =
              i % 2 === 0 ? `rgba(${bd.motePrimaryRgb}, ${a})` : `rgba(${bd.moteSecondaryRgb}, ${a})`;
            drawFourPointStar(ctx, m.x, m.y, m.r * 1.25);
          }
        } else if (bd.motes === 'embers') {
          if (m.variant === 0) {
            // Tiny glowing rising ember teardrop
            ctx.fillStyle = `rgba(${bd.moteSecondaryRgb}, ${a})`;
            ctx.beginPath();
            ctx.moveTo(m.x, m.y - m.r * 1.45);
            ctx.quadraticCurveTo(m.x + m.r * 0.9, m.y, m.x, m.y + m.r);
            ctx.quadraticCurveTo(m.x - m.r * 0.9, m.y, m.x, m.y - m.r * 1.45);
            ctx.fill();
            ctx.fillStyle = `rgba(${bd.moteOutlineRgb}, ${a})`;
            ctx.fillRect(m.x - 0.7, m.y - 0.7, 1.4, 1.4);
          } else {
            // Floating diamond lantern spark
            const sz = m.r * 1.5;
            ctx.fillStyle =
              i % 2 === 0 ? `rgba(${bd.motePrimaryRgb}, ${a})` : `rgba(${bd.moteSecondaryRgb}, ${a})`;
            ctx.beginPath();
            ctx.moveTo(m.x, m.y - sz);
            ctx.lineTo(m.x + sz * 0.75, m.y);
            ctx.lineTo(m.x, m.y + sz);
            ctx.lineTo(m.x - sz * 0.75, m.y);
            ctx.closePath();
            ctx.fill();
          }
        } else {
          // Aurora: drifting 6-spoke frost crystals + twinkling 4-point starlets
          if (m.variant === 0) {
            ctx.strokeStyle = `rgba(${bd.moteOutlineRgb}, ${a})`;
            ctx.lineWidth = 1;
            drawCrystal(ctx, m.x, m.y, m.r * 1.15, reduced ? m.phase : elapsed * 0.45 + m.phase);
          } else {
            ctx.fillStyle =
              i % 2 === 0 ? `rgba(${bd.motePrimaryRgb}, ${a})` : `rgba(${bd.moteSecondaryRgb}, ${a})`;
            drawFourPointStar(ctx, m.x, m.y, m.r * 1.5);
          }
        }
      }
    };

    const resize = () => {
      width = Math.max(1, window.innerWidth);
      height = Math.max(1, window.innerHeight);
      canvas.width = width;
      canvas.height = height;
      paintStatic();
      drawMotes(0, 0, true);
    };
    resize();
    window.addEventListener('resize', resize);

    let rafId = 0;
    let lastTs = performance.now();
    let elapsed = 0;
    let acc = 0;
    const FRAME_INTERVAL = stage ? 1 / 30 : 1 / 18;

    const render = (ts: number) => {
      if (reducedRef.current || pausedRef.current) return;
      const rawDt = Math.min(Math.max((ts - lastTs) / 1000, 0), 0.1);
      lastTs = ts;
      if (!document.hidden) {
        acc += rawDt;
        if (acc >= FRAME_INTERVAL) {
          elapsed += acc;
          drawMotes(acc, elapsed, false);
          acc = 0;
        }
      }
      rafId = window.requestAnimationFrame(render);
    };

    if (!reducedRef.current && !pausedRef.current) {
      rafId = window.requestAnimationFrame(render);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [theme, reducedMotion, paused, home, getBeatPulse]);

  return (
    <canvas
      ref={canvasRef}
      data-testid="backdrop-canvas"
      data-theme={theme}
      aria-hidden="true"
      className="fixed inset-0 w-full h-full z-0 pointer-events-none"
    />
  );
};
