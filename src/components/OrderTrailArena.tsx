import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { areCrossNeighbors, buildCrossHexLayout, type CrossHexLayout } from '../game/cross';
import { POINTY_HEX_CLIP_PATH } from '../game/hex';
import { getComboTier } from '../game/rules';
import { getTheme } from '../game/themes';
import {
  DEFAULT_THEME_ID,
  type CrossBoardSize,
  type HexPoint,
  type ThemeId,
  type TrailOrder,
} from '../game/types';
import { drawThemeMote, protectDigits } from './themeImpact';
import { createTileGlass, drawHitFlare, showcaseGleam } from './tileGlass';

export interface OrderTrailArenaHandle {
  triggerStep: (opts: {
    cellIndex: number;
    stepIndex: number;
    totalSteps: number;
    points: number;
    streak: number;
    isBoardClear: boolean;
    clearBonus?: number;
  }) => void;
  triggerWrong: (cellIndex: number, expectedCellIndex: number | null) => void;
  triggerBoardDeal: () => void;
  triggerThemePulse: () => void;
}

interface OrderTrailArenaProps {
  boardId?: number;
  size: CrossBoardSize;
  order: TrailOrder;
  values: number[];
  lockedPath: readonly number[];
  startCellIndex?: number | null;
  hintCellIndex?: number | null;
  streak?: number;
  theme?: ThemeId;
  disabled?: boolean;
  paused?: boolean;
  interactiveMode: 'play' | 'showcase';
  showcasePath?: readonly number[];
  reducedMotion: boolean;
  getBeatPulse: () => number;
  onAttemptCell?: (cellIndex: number, source: 'drag' | 'tap' | 'key') => void;
  className?: string;
}

interface TrailRingFx {
  active: boolean;
  x: number;
  y: number;
  startR: number;
  endR: number;
  age: number;
  duration: number;
  color: string;
}

interface TrailSpark {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  rot: number;
  vrot: number;
  color: string;
}

interface TrailPopup {
  active: boolean;
  x: number;
  y: number;
  age: number;
  duration: number;
  primary: string;
  secondary: string;
  color: string;
  fontSize: number;
  risePx: number;
  isBanner: boolean;
}

const FONT_STACK =
  '"Avenir Next Rounded", "Avenir Next", "Nunito", "Trebuchet MS", "Segoe UI", ui-rounded, system-ui, sans-serif';

function tracePoly(ctx: CanvasRenderingContext2D, pts: HexPoint[], scale = 1, cx = 0, cy = 0): void {
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    const x = scale === 1 ? pts[i].x : cx + (pts[i].x - cx) * scale;
    const y = scale === 1 ? pts[i].y : cy + (pts[i].y - cy) * scale;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/** Smoothly shifts trail color from start to finish so direction feels unmistakable. */
function trailStepColor(t: number, order: TrailOrder, lightness = 58): string {
  const clamped = Math.max(0, Math.min(1, t));
  // Ascending: cool ocean cyan (192°) → emerald (152°) → sunny gold (46°)
  // Descending: warm amber-coral (28°) → rose-gold (345°) → ocean cyan (196°)
  const hue =
    order === 'asc'
      ? 192 - clamped * 144
      : (28 + (1 - clamped) * 0 + clamped * 168) % 360;
  return `hsl(${hue.toFixed(1)} 90% ${lightness}%)`;
}

export const OrderTrailArena = forwardRef<OrderTrailArenaHandle, OrderTrailArenaProps>(
  (
    {
      boardId = 1,
      size,
      order,
      values,
      lockedPath,
      startCellIndex = null,
      hintCellIndex = null,
      streak = 0,
      theme = DEFAULT_THEME_ID,
      disabled = false,
      paused = false,
      interactiveMode,
      showcasePath,
      reducedMotion,
      getBeatPulse,
      onAttemptCell,
      className = '',
    },
    ref
  ) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const [box, setBox] = useState({ width: 340, height: 320 });
    const [focusedIndex, setFocusedIndex] = useState<number | null>(null);

    const dragRef = useRef<{
      active: boolean;
      pointerId: number | null;
      lastCell: number | null;
      pos: HexPoint | null;
    }>({
      active: false,
      pointerId: null,
      lastCell: null,
      pos: null,
    });

    const flashRef = useRef<Float32Array>(new Float32Array(32));
    const wrongRef = useRef<Float32Array>(new Float32Array(32));
    const hintPulseRef = useRef<Float32Array>(new Float32Array(32));
    const dealProgressRef = useRef<number>(1);
    const themeWaveRef = useRef<{ active: boolean; age: number; duration: number }>({
      active: false,
      age: 0,
      duration: 0.6,
    });
    const ringsRef = useRef<TrailRingFx[]>(
      Array.from({ length: 16 }, () => ({
        active: false,
        x: 0,
        y: 0,
        startR: 0,
        endR: 0,
        age: 0,
        duration: 0.45,
        color: '#fff',
      }))
    );
    const sparksRef = useRef<TrailSpark[]>(
      Array.from({ length: 64 }, () => ({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        age: 0,
        life: 0.5,
        size: 4,
        rot: 0,
        vrot: 0,
        color: '#fff',
      }))
    );
    const popupsRef = useRef<TrailPopup[]>(
      Array.from({ length: 8 }, () => ({
        active: false,
        x: 0,
        y: 0,
        age: 0,
        duration: 0.8,
        primary: '',
        secondary: '',
        color: '#fff',
        fontSize: 18,
        risePx: 28,
        isBanner: false,
      }))
    );
    const wakeRef = useRef<() => void>(() => {});

    useEffect(() => {
      const el = containerRef.current;
      if (!el) return;
      const update = () => {
        const rect = el.getBoundingClientRect();
        const w = Math.max(180, Math.floor(rect.width));
        const h = Math.max(160, Math.floor(rect.height));
        setBox((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
      };
      update();
      const ro = new ResizeObserver(update);
      ro.observe(el);
      return () => ro.disconnect();
    }, []);

    const layout: CrossHexLayout = useMemo(
      () =>
        buildCrossHexLayout(
          size,
          box.width,
          box.height,
          interactiveMode === 'showcase' ? 8 : box.width < 360 ? 6 : 10,
          interactiveMode === 'showcase'
        ),
      [size, box.width, box.height, interactiveMode]
    );

    const stateRef = useRef({
      layout,
      order,
      values,
      lockedPath,
      startCellIndex,
      hintCellIndex,
      focusedIndex,
      streak,
      theme,
      paused,
      interactiveMode,
      showcasePath,
      reducedMotion,
      getBeatPulse,
    });
    stateRef.current = {
      layout,
      order,
      values,
      lockedPath,
      startCellIndex,
      hintCellIndex,
      focusedIndex,
      streak,
      theme,
      paused,
      interactiveMode,
      showcasePath,
      reducedMotion,
      getBeatPulse,
    };

    const spawnRing = useCallback((x: number, y: number, startR: number, endR: number, duration: number, color: string) => {
      const pool = ringsRef.current;
      const slot = pool.find((r) => !r.active) ?? pool[0];
      slot.active = true;
      slot.x = x;
      slot.y = y;
      slot.startR = startR;
      slot.endR = endR;
      slot.age = 0;
      slot.duration = duration;
      slot.color = color;
    }, []);

    const spawnBurst = useCallback((x: number, y: number, count: number, color: string, speed: number) => {
      const pool = sparksRef.current;
      let spawned = 0;
      for (let i = 0; i < pool.length && spawned < count; i++) {
        const s = pool[i];
        if (s.active) continue;
        const a = Math.random() * Math.PI * 2;
        const v = speed * (0.45 + Math.random() * 0.75);
        s.active = true;
        s.x = x;
        s.y = y;
        s.vx = Math.cos(a) * v;
        s.vy = Math.sin(a) * v;
        s.age = 0;
        s.life = 0.36 + Math.random() * 0.28;
        s.size = 3.2 + Math.random() * 3.4;
        s.rot = Math.random() * Math.PI * 2;
        s.vrot = (Math.random() - 0.5) * 6;
        s.color = color;
        spawned++;
      }
    }, []);

    const spawnPopup = useCallback((opts: Omit<TrailPopup, 'active' | 'age'>) => {
      const pool = popupsRef.current;
      const slot = pool.find((p) => !p.active) ?? pool[0];
      slot.active = true;
      slot.age = 0;
      slot.duration = opts.duration;
      slot.x = opts.x;
      slot.y = opts.y;
      slot.primary = opts.primary;
      slot.secondary = opts.secondary;
      slot.color = opts.color;
      slot.fontSize = opts.fontSize;
      slot.risePx = opts.risePx;
      slot.isBanner = opts.isBanner;
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        triggerStep: ({ cellIndex, stepIndex, totalSteps, points, isBoardClear, clearBonus }) => {
          const st = stateRef.current;
          const cell = st.layout.cells[cellIndex];
          if (!cell) return;
          flashRef.current[cellIndex] = 1;
          const t = totalSteps > 1 ? stepIndex / (totalSteps - 1) : 1;
          const col = trailStepColor(t, st.order, 66);

          if (!st.reducedMotion) {
            spawnRing(
              cell.cx,
              cell.cy,
              cell.radius * 0.42,
              cell.radius * (isBoardClear ? 2.4 : 1.38),
              isBoardClear ? 0.65 : 0.38,
              col
            );
            spawnBurst(cell.cx, cell.cy, isBoardClear ? 26 : 8, col, isBoardClear ? 210 : 120);
          }

          if (isBoardClear) {
            spawnPopup({
              x: st.layout.centerX,
              y: st.layout.centerY - st.layout.hexRadius * 0.12,
              duration: 1.05,
              primary: 'HIVE COMPLETE!',
              secondary: clearBonus ? `+${clearBonus} CLEAR BONUS` : `+${points}`,
              color: getTheme(st.theme).arena.tier0PopupColor,
              fontSize: Math.round(Math.max(22, Math.min(32, st.layout.width * 0.068))),
              risePx: 22,
              isBanner: true,
            });
          } else if (points > 0) {
            spawnPopup({
              x: cell.cx,
              y: cell.cy - cell.radius * 0.5,
              duration: 0.58,
              primary: `+${points}`,
              secondary: '',
              color: col,
              fontSize: Math.round(Math.max(15, cell.radius * 0.38)),
              risePx: 22,
              isBanner: false,
            });
          }
          wakeRef.current();
        },
        triggerWrong: (cellIndex, expectedCellIndex) => {
          wrongRef.current[cellIndex] = 1;
          if (expectedCellIndex !== null && expectedCellIndex >= 0) {
            hintPulseRef.current[expectedCellIndex] = 1;
          }
          wakeRef.current();
        },
        triggerBoardDeal: () => {
          dealProgressRef.current = stateRef.current.reducedMotion ? 1 : 0;
          wakeRef.current();
        },
        triggerThemePulse: () => {
          themeWaveRef.current = {
            active: !stateRef.current.reducedMotion,
            age: 0,
            duration: 0.58,
          };
          wakeRef.current();
        },
      }),
      [spawnBurst, spawnPopup, spawnRing]
    );

    const hitTestCell = (localX: number, localY: number, radiusFactor: number): number | null => {
      const cells = stateRef.current.layout.cells;
      const maxDist = stateRef.current.layout.hexRadius * radiusFactor;
      const maxDistSq = maxDist * maxDist;
      let bestIdx: number | null = null;
      let bestSq = maxDistSq;
      for (let i = 0; i < cells.length; i++) {
        const dx = localX - cells[i].cx;
        const dy = localY - cells[i].cy;
        const sq = dx * dx + dy * dy;
        if (sq <= bestSq) {
          bestSq = sq;
          bestIdx = i;
        }
      }
      return bestIdx;
    };

    const getLocalPos = (e: React.PointerEvent<HTMLDivElement>): HexPoint => {
      const rect = e.currentTarget.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      if (interactiveMode !== 'play' || disabled || paused) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      const pos = getLocalPos(e);
      const hit = hitTestCell(pos.x, pos.y, 0.96);
      if (hit === null) return;

      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore synthetic events
      }

      dragRef.current = {
        active: true,
        pointerId: e.pointerId,
        lastCell: hit,
        pos,
      };

      // Allow pressing down on the current head to resume dragging seamlessly without penalty
      const curPath = stateRef.current.lockedPath;
      if (curPath.length > 0 && curPath[curPath.length - 1] === hit) {
        wakeRef.current();
        return;
      }
      onAttemptCell?.(hit, 'tap');
      wakeRef.current();
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      const drag = dragRef.current;
      if (!drag.active || interactiveMode !== 'play' || disabled || paused) return;
      if (drag.pointerId !== null && e.pointerId !== drag.pointerId) return;

      const pos = getLocalPos(e);
      drag.pos = pos;
      // 0.78R inner radius matches CrossNumberArena to avoid stray corner clips during diagonal drags
      const hit = hitTestCell(pos.x, pos.y, 0.78);
      if (hit !== null && hit !== drag.lastCell) {
        drag.lastCell = hit;
        const curPath = stateRef.current.lockedPath;
        if (curPath.length === 0 || curPath[curPath.length - 1] !== hit) {
          onAttemptCell?.(hit, 'drag');
        }
      }
      wakeRef.current();
    };

    const finishPointer = (e: React.PointerEvent<HTMLDivElement>) => {
      const drag = dragRef.current;
      if (!drag.active) return;
      if (drag.pointerId !== null && e.pointerId !== drag.pointerId) return;
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }
      drag.active = false;
      drag.pointerId = null;
      drag.lastCell = null;
      drag.pos = null;
      wakeRef.current();
    };

    // Core 60fps Canvas2D render loop
    useEffect(() => {
      let rafId = 0;
      let lastTime = performance.now();
      let animTime = 0;
      let mounted = true;

      const schedule = () => {
        if (!mounted || rafId) return;
        rafId = window.requestAnimationFrame(draw);
      };
      wakeRef.current = schedule;

      const draw = (nowMs: number) => {
        rafId = 0;
        if (!mounted) return;
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        const st = stateRef.current;
        const lay = st.layout;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const targetW = Math.max(1, Math.round(lay.width * dpr));
        const targetH = Math.max(1, Math.round(lay.height * dpr));
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, lay.width, lay.height);

        const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastTime) / 1000));
        lastTime = nowMs;
        if (!st.paused) {
          animTime += dt;
        }

        const th = getTheme(st.theme);
        const ar = th.arena;
        const ans = ar.answer;
        const combo = getComboTier(st.streak, st.theme);
        const beat = st.reducedMotion ? 0 : st.getBeatPulse();
        const reduced = st.reducedMotion;
        const glass = createTileGlass(ctx);

        if (!st.paused && dealProgressRef.current < 1) {
          dealProgressRef.current = Math.min(1, dealProgressRef.current + dt * 3.1);
        }

        // Determine active path (showcase auto-sweeps across the hive)
        let activePath: readonly number[] = st.lockedPath;
        let showDemoCount = activePath.length;
        if (st.interactiveMode === 'showcase' && st.showcasePath && st.showcasePath.length > 0) {
          activePath = st.showcasePath;
          const total = st.showcasePath.length;
          if (reduced) {
            showDemoCount = Math.min(total, 6);
          } else {
            const cycle = (animTime * 0.34) % 1;
            if (cycle < 0.72) {
              showDemoCount = Math.max(1, Math.min(total, Math.floor((cycle / 0.72) * (total + 0.5))));
            } else {
              showDemoCount = total;
            }
          }
          activePath = st.showcasePath.slice(0, showDemoCount);
        }

        const pathPosMap = new Map<number, number>();
        for (let i = 0; i < activePath.length; i++) {
          pathPosMap.set(activePath[i], i);
        }

        // 1. Subtle outer dormant ring frame for grounded honeycomb chassis
        for (const d of lay.dormant) {
          tracePoly(ctx, d.vertices, 0.94, d.cx, d.cy);
          ctx.fillStyle = d.ring === 1 ? ar.dormantRing1Fill : ar.dormantRing2Fill;
          ctx.fill();
          ctx.lineWidth = 1;
          ctx.strokeStyle = d.ring === 1 ? ar.dormantRing1Stroke : ar.dormantRing2Stroke;
          ctx.stroke();
        }

        // 2. Render each hex tile
        const totalSteps = Math.max(1, st.values.length);
        const startIdx =
          st.interactiveMode === 'showcase' && st.showcasePath
            ? st.showcasePath[0]
            : st.startCellIndex;
        const headIdx = activePath.length > 0 ? activePath[activePath.length - 1] : null;

        for (let i = 0; i < lay.cells.length; i++) {
          const cell = lay.cells[i];
          const pathPos = pathPosMap.get(i);
          const isLit = pathPos !== undefined;
          const isHead = headIdx === i && activePath.length > 0;
          const isStartHint = activePath.length === 0 && startIdx === i;
          const isHintTarget = st.hintCellIndex === i && st.interactiveMode === 'play';
          const isFocused = st.focusedIndex === i && st.interactiveMode === 'play';

          if (!st.paused) {
            flashRef.current[i] = Math.max(0, flashRef.current[i] - dt * 2.8);
            wrongRef.current[i] = Math.max(0, wrongRef.current[i] - dt * 2.6);
            hintPulseRef.current[i] = Math.max(0, hintPulseRef.current[i] - dt * 1.15);
          }

          const dealDelay = (i / totalSteps) * 0.28;
          const dealLocal = Math.max(0, Math.min(1, (dealProgressRef.current - dealDelay) / 0.55));
          const dealScale = dealLocal < 1 ? 0.72 + 0.28 * (1 - Math.pow(1 - dealLocal, 3)) : 1;
          const wrongShake =
            wrongRef.current[i] > 0 && !reduced
              ? Math.sin(wrongRef.current[i] * Math.PI * 6) * 4.5 * wrongRef.current[i]
              : 0;
          const beatScale = isLit && isHead ? 1 + beat * 0.035 : 1;
          const tileScale = dealScale * beatScale;

          const cx = cell.cx + wrongShake;
          const cy = cell.cy;

          ctx.save();
          ctx.globalAlpha = dealLocal;
          if (tileScale !== 1) {
            ctx.translate(cx, cy);
            ctx.scale(tileScale, tileScale);
            ctx.translate(-cx, -cy);
          }

          // Bevel body
          const verts = cell.vertices.map((p) => ({ x: p.x + wrongShake, y: p.y }));
          tracePoly(ctx, verts, 0.96, cx, cy);
          const bevelGrad = ctx.createLinearGradient(cx, cy - cell.radius, cx, cy + cell.radius);
          if (wrongRef.current[i] > 0.08) {
            bevelGrad.addColorStop(0, ans.wrong.bevelTop);
            bevelGrad.addColorStop(0.55, ans.wrong.bevelMid);
            bevelGrad.addColorStop(1, ans.wrong.bevelBot);
          } else if (isLit) {
            const t = totalSteps > 1 ? pathPos / (totalSteps - 1) : 1;
            bevelGrad.addColorStop(0, trailStepColor(t, st.order, 74));
            bevelGrad.addColorStop(0.55, trailStepColor(t, st.order, 52));
            bevelGrad.addColorStop(1, trailStepColor(t, st.order, 26));
          } else {
            bevelGrad.addColorStop(0, ans.base.bevelTop);
            bevelGrad.addColorStop(0.55, ans.base.bevelMid);
            bevelGrad.addColorStop(1, ans.base.bevelBot);
          }
          ctx.fillStyle = bevelGrad;
          ctx.fill();

          // Inner face
          tracePoly(ctx, verts, 0.84, cx, cy);
          const faceGrad = ctx.createLinearGradient(cx, cy - cell.radius * 0.84, cx, cy + cell.radius * 0.84);
          if (wrongRef.current[i] > 0.08) {
            faceGrad.addColorStop(0, ans.wrong.faceTop);
            faceGrad.addColorStop(0.5, ans.wrong.faceMid);
            faceGrad.addColorStop(1, ans.wrong.faceBot);
          } else if (isLit) {
            const t = totalSteps > 1 ? pathPos / (totalSteps - 1) : 1;
            faceGrad.addColorStop(0, trailStepColor(t, st.order, 48));
            faceGrad.addColorStop(0.52, trailStepColor(t, st.order, 35));
            faceGrad.addColorStop(1, trailStepColor(t, st.order, 23));
          } else {
            faceGrad.addColorStop(0, ans.base.faceTop);
            faceGrad.addColorStop(0.55, ans.base.faceMid);
            faceGrad.addColorStop(1, ans.base.faceBot);
          }
          ctx.fillStyle = faceGrad;
          ctx.fill();

          // Translucent glass sheen
          const gleam =
            st.interactiveMode === 'showcase' && !reduced
              ? showcaseGleam(animTime, cx / Math.max(1, lay.width), cy / Math.max(1, lay.height))
              : 0;
          glass(cx, cy, cell.radius, ans.meniscus, gleam, isLit ? 1.1 : 0.72);

          // Rim stroke
          tracePoly(ctx, verts, 0.96, cx, cy);
          if (wrongRef.current[i] > 0.08) {
            ctx.strokeStyle = ans.strokeWrong;
            ctx.lineWidth = 2.6;
          } else if (isLit) {
            const t = totalSteps > 1 ? pathPos / (totalSteps - 1) : 1;
            ctx.strokeStyle = isHead ? '#ffffff' : trailStepColor(t, st.order, 78);
            ctx.lineWidth = isHead ? 2.8 : 2;
          } else if (isStartHint || isHintTarget || hintPulseRef.current[i] > 0.05) {
            const pulse = reduced ? 1 : 0.55 + 0.45 * Math.sin(animTime * 6.4);
            ctx.strokeStyle = isStartHint ? trailStepColor(0, st.order, 74) : ans.revealRing;
            ctx.lineWidth = 2.4 + pulse * 1.4;
          } else if (isFocused) {
            ctx.strokeStyle = ans.focusRing;
            ctx.lineWidth = 2.8;
          } else {
            ctx.strokeStyle = ans.strokeIdle;
            ctx.lineWidth = 1.4;
          }
          ctx.stroke();

          // Brief hit flare
          if (flashRef.current[i] > 0.02 && !reduced) {
            drawHitFlare(
              ctx,
              cx,
              cy,
              cell.radius * 0.9,
              1 - flashRef.current[i],
              isLit ? '#ffffff' : ar.rippleDefault
            );
          }

          ctx.restore();
        }

        // 3. Flowing glowing trail ribbon connecting locked tiles in order
        if (activePath.length >= 2) {
          ctx.save();
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';

          for (let k = 0; k < activePath.length - 1; k++) {
            const a = lay.cells[activePath[k]];
            const b = lay.cells[activePath[k + 1]];
            if (!a || !b) continue;
            const t0 = totalSteps > 1 ? k / (totalSteps - 1) : 0;
            const t1 = totalSteps > 1 ? (k + 1) / (totalSteps - 1) : 1;
            const segGrad = ctx.createLinearGradient(a.cx, a.cy, b.cx, b.cy);
            segGrad.addColorStop(0, trailStepColor(t0, st.order, 72));
            segGrad.addColorStop(1, trailStepColor(t1, st.order, 72));

            // Soft outer halo
            ctx.globalAlpha = 0.28 + beat * 0.14;
            ctx.strokeStyle = segGrad;
            ctx.lineWidth = Math.max(10, lay.hexRadius * 0.34);
            ctx.beginPath();
            ctx.moveTo(a.cx, a.cy);
            ctx.lineTo(b.cx, b.cy);
            ctx.stroke();

            // Crisp luminous core rail
            ctx.globalAlpha = 0.85;
            ctx.strokeStyle = segGrad;
            ctx.lineWidth = Math.max(4, lay.hexRadius * 0.13);
            ctx.beginPath();
            ctx.moveTo(a.cx, a.cy);
            ctx.lineTo(b.cx, b.cy);
            ctx.stroke();

            // Tiny directional chevron flowing along the segment
            const prog = reduced ? 0.5 : (animTime * 1.15 - k * 0.18) % 1;
            const u = prog < 0 ? prog + 1 : prog;
            const px = a.cx + (b.cx - a.cx) * u;
            const py = a.cy + (b.cy - a.cy) * u;
            const ang = Math.atan2(b.cy - a.cy, b.cx - a.cx);
            const chev = Math.max(4, lay.hexRadius * 0.12);
            ctx.save();
            ctx.translate(px, py);
            ctx.rotate(ang);
            ctx.globalAlpha = 0.92;
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(-chev * 0.7, -chev * 0.75);
            ctx.lineTo(chev * 0.55, 0);
            ctx.lineTo(-chev * 0.7, chev * 0.75);
            ctx.stroke();
            ctx.restore();
          }
          ctx.restore();
        }

        // 4. Optional soft hint guide beam from current head to next valid tile
        if (st.interactiveMode === 'play' && st.hintCellIndex !== null && headIdx !== null) {
          const fromCell = lay.cells[headIdx];
          const toCell = lay.cells[st.hintCellIndex];
          if (fromCell && toCell && areCrossNeighbors(st.layout.size, headIdx, st.hintCellIndex)) {
            ctx.save();
            ctx.setLineDash([6, 6]);
            ctx.lineDashOffset = reduced ? 0 : -animTime * 28;
            ctx.strokeStyle = ans.revealRing;
            ctx.lineWidth = 3;
            ctx.globalAlpha = 0.85;
            ctx.beginPath();
            ctx.moveTo(fromCell.cx, fromCell.cy);
            ctx.lineTo(toCell.cx, toCell.cy);
            ctx.stroke();
            ctx.restore();
          }
        }

        // 5. Live rubber-band preview line from head tile to active pointer while dragging
        const drag = dragRef.current;
        if (st.interactiveMode === 'play' && drag.active && drag.pos && headIdx !== null) {
          const head = lay.cells[headIdx];
          if (head) {
            const t = totalSteps > 1 ? (activePath.length - 1) / (totalSteps - 1) : 1;
            ctx.save();
            ctx.globalAlpha = 0.58;
            ctx.strokeStyle = trailStepColor(t, st.order, 78);
            ctx.lineWidth = Math.max(4, lay.hexRadius * 0.11);
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(head.cx, head.cy);
            ctx.lineTo(drag.pos.x, drag.pos.y);
            ctx.stroke();
            ctx.restore();
          }
        }

        // 6. Start beacon ring when board hasn't started yet
        if (activePath.length === 0 && startIdx !== null && lay.cells[startIdx]) {
          const sc = lay.cells[startIdx];
          const pulse = reduced ? 0.5 : (animTime * 1.15) % 1;
          ctx.save();
          tracePoly(ctx, sc.vertices, 0.96 + pulse * 0.16, sc.cx, sc.cy);
          ctx.globalAlpha = (1 - pulse) * 0.72;
          ctx.strokeStyle = trailStepColor(0, st.order, 76);
          ctx.lineWidth = 2.6;
          ctx.stroke();
          ctx.restore();
        }

        // 7. Bold crisp tile numerals above trail rails so numbers always stay ultra-readable
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        for (let i = 0; i < lay.cells.length; i++) {
          const cell = lay.cells[i];
          const val = st.values[i];
          if (val === undefined) continue;
          const text = String(val);
          const digits = text.length;
          const fontSize = Math.round(
            cell.radius * (digits >= 3 ? 0.5 : digits === 2 ? 0.64 : 0.76)
          );
          const isLit = pathPosMap.has(i);
          const isStartHint = activePath.length === 0 && startIdx === i;
          const wrongShake =
            wrongRef.current[i] > 0 && !reduced
              ? Math.sin(wrongRef.current[i] * Math.PI * 6) * 4.5 * wrongRef.current[i]
              : 0;
          const cx = cell.cx + wrongShake;
          const cy = cell.cy;

          ctx.save();
          ctx.font = `900 ${fontSize}px ${FONT_STACK}`;
          ctx.lineWidth = Math.max(3.6, fontSize * 0.18);
          ctx.strokeStyle =
            wrongRef.current[i] > 0.08
              ? ans.textStrokeWrong
              : isLit
                ? ans.textStrokeCorrect
                : ans.textStrokeIdle;
          ctx.strokeText(text, cx, cy + 1);
          ctx.fillStyle = '#ffffff';
          ctx.fillText(text, cx, cy + 1);

          // Tiny "START" pill dot indicator on the first tile before dragging starts
          if (isStartHint) {
            ctx.font = `800 ${Math.max(8, Math.round(cell.radius * 0.22))}px ${FONT_STACK}`;
            ctx.lineWidth = 2.6;
            ctx.strokeStyle = ans.textStrokeIdle;
            const badgeY = cy + cell.radius * 0.56;
            const badgeText = st.order === 'asc' ? 'MIN ↑' : 'MAX ↓';
            ctx.strokeText(badgeText, cx, badgeY);
            ctx.fillStyle = trailStepColor(0, st.order, 82);
            ctx.fillText(badgeText, cx, badgeY);
          }
          ctx.restore();
        }

        // 8. Theme switch pulse wave
        let hasFx = false;
        if (themeWaveRef.current.active) {
          hasFx = true;
          if (!st.paused) themeWaveRef.current.age += dt;
          const p = themeWaveRef.current.age / themeWaveRef.current.duration;
          if (p >= 1) {
            themeWaveRef.current.active = false;
          } else {
            ctx.save();
            ctx.globalAlpha = (1 - p) * 0.55;
            ctx.strokeStyle = combo.primary;
            ctx.lineWidth = 4 * (1 - p * 0.6);
            ctx.beginPath();
            ctx.arc(
              lay.centerX,
              lay.centerY,
              lay.hexRadius * 0.6 + Math.min(lay.width, lay.height) * 0.45 * p,
              0,
              Math.PI * 2
            );
            ctx.stroke();
            ctx.restore();
          }
        }

        // 9. Expanding step/clear rings
        for (const r of ringsRef.current) {
          if (!r.active) continue;
          hasFx = true;
          if (!st.paused) r.age += dt;
          const p = r.age / r.duration;
          if (p >= 1) {
            r.active = false;
            continue;
          }
          const ease = 1 - Math.pow(1 - p, 2.5);
          ctx.save();
          ctx.globalAlpha = (1 - p) * 0.8;
          ctx.strokeStyle = r.color;
          ctx.lineWidth = Math.max(1.5, 4.2 * (1 - p));
          ctx.beginPath();
          ctx.arc(r.x, r.y, r.startR + (r.endR - r.startR) * ease, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // 10. Pooled spark motes
        const activeSparks = sparksRef.current.some((s) => s.active);
        if (activeSparks) {
          hasFx = true;
          const mask = th.id === 'disco' || th.id === 'bloom';
          if (mask) {
            ctx.save();
            protectDigits(ctx, lay, lay.cells);
          }
          const moteKind =
            th.id === 'disco' || th.id === 'bloom' || th.id === 'ember' || th.id === 'aurora'
              ? th.id
              : null;
          for (const s of sparksRef.current) {
            if (!s.active) continue;
            if (!st.paused) {
              s.age += dt;
              s.x += s.vx * dt;
              s.y += s.vy * dt;
              const damp = Math.pow(0.92, dt * 60);
              s.vx *= damp;
              s.vy *= damp;
              s.rot += s.vrot * dt;
            }
            const p = s.age / s.life;
            if (p >= 1) {
              s.active = false;
              continue;
            }
            const alpha = Math.pow(1 - p, 1.3);
            ctx.save();
            ctx.translate(s.x, s.y);
            ctx.globalAlpha = alpha;
            if (moteKind) {
              drawThemeMote(ctx, moteKind, s.size * (1 - p * 0.35), s.rot);
            } else {
              ctx.fillStyle = s.color;
              ctx.beginPath();
              ctx.arc(0, 0, s.size * (1 - p * 0.4), 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.restore();
          }
          if (mask) ctx.restore();
        }

        // 11. Popups (+points / HIVE COMPLETE!)
        for (const pop of popupsRef.current) {
          if (!pop.active) continue;
          hasFx = true;
          if (!st.paused) pop.age += dt;
          const p = pop.age / pop.duration;
          if (p >= 1) {
            pop.active = false;
            continue;
          }
          const enter = Math.min(1, p / 0.12);
          const scale = reduced ? 1 : 0.82 + 0.24 * Math.sin((enter * Math.PI) / 2);
          const alpha = p > 0.72 ? 1 - (p - 0.72) / 0.28 : 1;
          const y = pop.y - (reduced ? 6 : Math.pow(p, 0.75) * pop.risePx);
          ctx.save();
          ctx.translate(pop.x, y);
          ctx.scale(scale, scale);
          ctx.globalAlpha = Math.max(0, alpha);
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.lineJoin = 'round';
          ctx.font = `900 ${pop.fontSize}px ${FONT_STACK}`;
          ctx.lineWidth = pop.isBanner ? 7 : 5.5;
          ctx.strokeStyle = ar.popupStroke;
          ctx.strokeText(pop.primary, 0, 0);
          ctx.fillStyle = pop.color;
          ctx.fillText(pop.primary, 0, 0);
          if (pop.secondary) {
            const subSize = Math.round(pop.fontSize * 0.5);
            ctx.font = `900 ${subSize}px ${FONT_STACK}`;
            ctx.lineWidth = 4;
            ctx.strokeStyle = ar.popupSubStroke;
            ctx.strokeText(pop.secondary, 0, pop.fontSize * 0.72);
            ctx.fillStyle = '#ffffff';
            ctx.fillText(pop.secondary, 0, pop.fontSize * 0.72);
          }
          ctx.restore();
        }

        // Schedule next frame when needed
        let hasCellAnim = dealProgressRef.current < 1;
        if (!hasCellAnim) {
          for (let i = 0; i < lay.cells.length; i++) {
            if (flashRef.current[i] > 0 || wrongRef.current[i] > 0 || hintPulseRef.current[i] > 0) {
              hasCellAnim = true;
              break;
            }
          }
        }
        if (!st.paused && (!reduced || hasFx || hasCellAnim)) {
          schedule();
        }
      };

      schedule();
      return () => {
        mounted = false;
        if (rafId) window.cancelAnimationFrame(rafId);
      };
    }, []);

    return (
      <div
        ref={containerRef}
        data-testid={interactiveMode === 'play' ? 'trail-arena' : 'trail-showcase-arena'}
        data-board-id={boardId}
        data-size={size}
        data-order={order}
        data-theme={theme}
        data-locked={lockedPath.length}
        data-target-count={size}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishPointer}
        onPointerCancel={finishPointer}
        className={`relative select-none ${
          interactiveMode === 'play' ? 'touch-none cursor-grab active:cursor-grabbing' : 'pointer-events-none'
        } ${className}`}
        role={interactiveMode === 'play' ? 'application' : undefined}
        aria-label={
          interactiveMode === 'play'
            ? `Order Trail honeycomb board. Drag across touching tiles in ${
                order === 'asc' ? 'ascending' : 'descending'
              } order.`
            : undefined
        }
      >
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="absolute inset-0 w-full h-full pointer-events-none"
        />

        {interactiveMode === 'play' &&
          layout.cells.map((cell) => {
            const val = values[cell.index];
            const isLit = lockedPath.includes(cell.index);
            const left = cell.cx - layout.hexWidth / 2;
            const top = cell.cy - layout.hexHeight / 2;
            return (
              <button
                key={cell.index}
                type="button"
                data-trail-cell={cell.index}
                data-value={val}
                data-lit={isLit ? 'true' : 'false'}
                disabled={disabled}
                onFocus={() => setFocusedIndex(cell.index)}
                onBlur={() => setFocusedIndex((prev) => (prev === cell.index ? null : prev))}
                onClick={() => onAttemptCell?.(cell.index, 'key')}
                aria-label={`Tile ${val}${isLit ? ', connected' : ''}`}
                aria-pressed={isLit}
                className="absolute p-0 m-0 bg-transparent border-0 opacity-0 pointer-events-none focus-visible:opacity-100 focus-visible:outline-none"
                style={{
                  left: `${left}px`,
                  top: `${top}px`,
                  width: `${layout.hexWidth}px`,
                  height: `${layout.hexHeight}px`,
                  clipPath: POINTY_HEX_CLIP_PATH,
                }}
              />
            );
          })}
      </div>
    );
  }
);

OrderTrailArena.displayName = 'OrderTrailArena';
