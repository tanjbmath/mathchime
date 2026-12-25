import React, {
  forwardRef,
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
import { protectDigits } from './themeImpact';
import {
  addTrailHit, drawTrailComet, drawTrailHead, drawTrailHit, trailColor, trailDemoFrame,
  type TrailHit, type TrailStep,
} from './trailImpact';
import { createTileGlass, drawHitFlare, showcaseGleam } from './tileGlass';

export interface OrderTrailArenaHandle {
  triggerStep: (opts: TrailStep) => void;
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
    const hitsRef = useRef<TrailHit[]>([]);
    const demoRef = useRef({ elapsed: 0, step: -1 });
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

    // Hidden slides, paused games and reduced-motion boards sleep between changes.
    // Restart the existing frame loop when the carousel or controls wake them.
    useEffect(() => {
      wakeRef.current();
    }, [paused, reducedMotion, layout, focusedIndex, lockedPath, hintCellIndex, theme, order, values]);

    useEffect(() => {
      if (reducedMotion) {
        themeWaveRef.current.active = false;
        dealProgressRef.current = 1;
      }
      if (interactiveMode === 'showcase') {
        demoRef.current = { elapsed: 0, step: -1 };
      }
      hitsRef.current.length = 0;
      flashRef.current.fill(0);
      wrongRef.current.fill(0);
      hintPulseRef.current.fill(0);
      wakeRef.current();
    }, [boardId, order, reducedMotion, interactiveMode]);

    // Backtracking or using Undo cancels awards on the withdrawn tiles.
    useEffect(() => {
      if (interactiveMode !== 'play') return;
      const hits = hitsRef.current;
      while (hits.length && hits[hits.length - 1].stepIndex >= lockedPath.length) {
        flashRef.current[hits.pop()!.cellIndex] = 0;
      }
    }, [interactiveMode, lockedPath]);

    useImperativeHandle(
      ref,
      () => ({
        triggerStep: (step) => {
          if (!stateRef.current.layout.cells[step.cellIndex]) return;
          flashRef.current[step.cellIndex] = 1;
          addTrailHit(hitsRef.current, step);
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
      []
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
        const beat = st.reducedMotion || st.paused ? 0 : st.getBeatPulse();
        const reduced = st.reducedMotion;
        const glass = createTileGlass(ctx);

        if (!st.paused && dealProgressRef.current < 1) {
          dealProgressRef.current = Math.min(1, dealProgressRef.current + dt * 3.1);
        }

        const hits = hitsRef.current;
        if (!st.paused) {
          for (let i = hits.length - 1; i >= 0; i--) {
            hits[i].age += dt;
            if (hits[i].age >= hits[i].duration) hits.splice(i, 1);
          }
        }

        // The preview drives the same impact renderer as real inputs, without
        // calling any game, audio or score handlers.
        let activePath = st.lockedPath;
        let demoTravel = 0;
        const demoPath = st.interactiveMode === 'showcase' ? st.showcasePath : undefined;
        if (demoPath?.length) {
          if (reduced) {
            activePath = demoPath.slice(0, 6);
          } else {
            const demo = demoRef.current;
            if (!st.paused) demo.elapsed += dt;
            const { step, travel } = trailDemoFrame(demo.elapsed, demoPath.length);
            activePath = demoPath.slice(0, step + 1);
            demoTravel = travel;
            if (demo.step !== step && !st.paused) {
              demo.step = step;
              const cellIndex = demoPath[step];
              flashRef.current[cellIndex] = 1;
              addTrailHit(hits, {
                cellIndex, stepIndex: step, totalSteps: demoPath.length, points: 0,
                streak: step + 1, isBoardClear: step === demoPath.length - 1,
              });
            }
          }
        }
        const latest = hits[hits.length - 1];
        const clear = latest?.isBoardClear && !reduced ? latest : null;
        const stepColor = (t: number, lightness: number) => trailColor(st.theme, st.order, t, lightness);
        const pathPosMap = new Map<number, number>();
        for (let i = 0; i < activePath.length; i++) {
          pathPosMap.set(activePath[i], i);
        }

        // Light up the empty honeycomb around each landing. Travel is measured
        // in hex radii so the wave crosses the frame on all three board sizes.
        const source = latest && lay.cells[latest.cellIndex];
        const wave = latest ? latest.age / latest.duration : 0;
        const rimColor = latest && stepColor(latest.stepIndex / (latest.totalSteps - 1), 68);
        ctx.save();
        for (const d of lay.dormant) {
          tracePoly(ctx, d.vertices, 0.94, d.cx, d.cy);
          ctx.fillStyle = d.ring === 1 ? ar.dormantRing1Fill : ar.dormantRing2Fill;
          ctx.fill();
          ctx.lineWidth = 1;
          ctx.strokeStyle = d.ring === 1 ? ar.dormantRing1Stroke : ar.dormantRing2Stroke;
          ctx.stroke();
          if (source && !reduced) {
            const distance = Math.hypot(d.cx - source.cx, d.cy - source.cy) / lay.hexRadius;
            const front = wave * (latest.powered ? 9 : 5);
            const strength = Math.max(0, 1 - Math.abs(distance - front) / 1.8) * (1 - wave);
            if (strength > 0) {
              ctx.globalAlpha = strength * .32;
              ctx.fillStyle = rimColor;
              ctx.fill();
              ctx.globalAlpha = strength;
              ctx.strokeStyle = rimColor;
              ctx.lineWidth = 2.3;
              ctx.stroke();
              tracePoly(ctx, d.vertices, .48 + strength * .32, d.cx, d.cy);
              ctx.lineWidth = 1;
              ctx.stroke();
              ctx.globalAlpha = 1;
            }
          }
        }
        ctx.restore();

        // Render each hex tile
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
          const pop = reduced ? 0 : flashRef.current[i];
          // A pulse runs back down the finished path as the clear wave opens.
          const lag = clear && pathPos !== undefined
            ? clear.age / clear.duration - .55 * (1 - pathPos / (totalSteps - 1)) : 0;
          const cascade = lag > 0 && lag < .45 ? Math.sin(lag * Math.PI / .45) : 0;
          const tileScale = dealScale * beatScale * (1 + .1 * Math.sin(pop * Math.PI) * pop + .095 * cascade);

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
          const verts = wrongShake ? cell.vertices.map((p) => ({ x: p.x + wrongShake, y: p.y })) : cell.vertices;
          tracePoly(ctx, verts, 0.96, cx, cy);
          const bevelGrad = ctx.createLinearGradient(cx, cy - cell.radius, cx, cy + cell.radius);
          if (wrongRef.current[i] > 0.08) {
            bevelGrad.addColorStop(0, ans.wrong.bevelTop);
            bevelGrad.addColorStop(0.55, ans.wrong.bevelMid);
            bevelGrad.addColorStop(1, ans.wrong.bevelBot);
          } else if (isLit) {
            const t = totalSteps > 1 ? pathPos / (totalSteps - 1) : 1;
            bevelGrad.addColorStop(0, stepColor(t, 74));
            bevelGrad.addColorStop(0.55, stepColor(t, 52));
            bevelGrad.addColorStop(1, stepColor(t, 26));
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
            faceGrad.addColorStop(0, stepColor(t, 48));
            faceGrad.addColorStop(0.52, stepColor(t, 35));
            faceGrad.addColorStop(1, stepColor(t, 23));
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
            ctx.strokeStyle = isHead || cascade > .2 ? '#ffffff' : stepColor(t, 78);
            ctx.lineWidth = isHead ? 2.8 : 2 + cascade * 3;
          } else if (isStartHint || isHintTarget || hintPulseRef.current[i] > 0.05) {
            const pulse = reduced ? 1 : 0.55 + 0.45 * Math.sin(animTime * 6.4);
            ctx.strokeStyle = isStartHint ? stepColor(0, 74) : ans.revealRing;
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

        // Connect locked tiles in order.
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
            segGrad.addColorStop(0, stepColor(t0, 72));
            segGrad.addColorStop(1, stepColor(t1, 72));

            // Soft outer halo
            ctx.globalAlpha = 0.38 + beat * 0.2;
            ctx.strokeStyle = segGrad;
            ctx.lineWidth = Math.max(10, lay.hexRadius * 0.34);
            ctx.beginPath();
            ctx.moveTo(a.cx, a.cy);
            ctx.lineTo(b.cx, b.cy);
            ctx.stroke();

            // Crisp luminous core rail
            ctx.globalAlpha = 1;
            ctx.strokeStyle = segGrad;
            ctx.lineWidth = Math.max(4, lay.hexRadius * 0.13);
            ctx.beginPath();
            ctx.moveTo(a.cx, a.cy);
            ctx.lineTo(b.cx, b.cy);
            ctx.stroke();

            ctx.strokeStyle = '#fff';
            ctx.lineWidth = Math.max(1.5, lay.hexRadius * .044);
            ctx.stroke();

            // Directional lights travel along the connected rail.
            const prog = reduced ? 0.5 : (animTime * 1.15 - k * 0.18) % 1;
            const u = .28 + .44 * (prog < 0 ? prog + 1 : prog);
            const px = a.cx + (b.cx - a.cx) * u;
            const py = a.cy + (b.cy - a.cy) * u;
            const ang = Math.atan2(b.cy - a.cy, b.cx - a.cx);
            const chev = Math.max(4, lay.hexRadius * 0.15);
            ctx.save();
            ctx.translate(px, py);
            ctx.rotate(ang);
            ctx.globalAlpha = 1;
            ctx.strokeStyle = '#072544';
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.moveTo(-chev * 0.7, -chev * 0.75);
            ctx.lineTo(chev * 0.55, 0);
            ctx.lineTo(-chev * 0.7, chev * 0.75);
            ctx.stroke();
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.restore();
          }
          ctx.restore();
        }

        // Optional hint beam from the head to the next valid tile.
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

        const head = headIdx === null ? null : lay.cells[headIdx];
        const headColor = stepColor(Math.max(0, activePath.length - 1) / (totalSteps - 1), 75);
        const drag = dragRef.current;
        if (head && drag.active && drag.pos && !demoPath && !clear) {
          drawTrailComet(ctx, head, drag.pos.x, drag.pos.y, headColor);
        }

        // Start beacon before the first move.
        if (activePath.length === 0 && startIdx !== null && lay.cells[startIdx]) {
          const sc = lay.cells[startIdx];
          const pulse = reduced ? 0.5 : (animTime * 1.15) % 1;
          ctx.save();
          tracePoly(ctx, sc.vertices, 0.96 + pulse * .37, sc.cx, sc.cy);
          ctx.globalAlpha = (1 - pulse) * 0.72;
          ctx.strokeStyle = stepColor(0, 76);
          ctx.lineWidth = 3.2;
          ctx.stroke();
          tracePoly(ctx, sc.vertices, 0.79, sc.cx, sc.cy);
          ctx.setLineDash([sc.radius * .52, sc.radius * .27]);
          ctx.lineDashOffset = reduced ? 0 : -animTime * sc.radius * 1.5;
          ctx.globalAlpha = .9;
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.restore();
        }

        // Keep bursts off every digit, including unsolved neighbours.
        if (!reduced && hits.length) {
          ctx.save();
          protectDigits(ctx, lay, lay.cells);
          for (const hit of hits) drawTrailHit(ctx, lay, hit, st.theme);
          ctx.restore();
        }
        if (!reduced) {
          if (head) drawTrailHead(ctx, head, animTime, headColor);
          const next = demoPath && lay.cells[demoPath[activePath.length]];
          if (head && next && demoTravel > 0) {
            drawTrailComet(ctx, head, head.cx + (next.cx - head.cx) * demoTravel,
              head.cy + (next.cy - head.cy) * demoTravel, headColor);
          }
        }

        // Keep every number above the rails and particles.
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
          if (isLit) {
            const rx = cell.radius * (digits >= 3 ? .64 : digits === 2 ? .56 : .45);
            ctx.beginPath();
            ctx.ellipse(cx, cy, rx, cell.radius * .46, 0, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(4, 13, 38, .84)';
            ctx.fill();
            ctx.strokeStyle = headIdx === i ? '#fff' : 'rgba(255,255,255,.5)';
            ctx.lineWidth = headIdx === i ? 2 : 1;
            ctx.stroke();
          }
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

          // Mark the starting tile even in reduced motion.
          if (isStartHint) {
            ctx.font = `800 ${Math.max(8, Math.round(cell.radius * 0.22))}px ${FONT_STACK}`;
            ctx.lineWidth = 2.6;
            ctx.strokeStyle = ans.textStrokeIdle;
            const badgeY = cy + cell.radius * 0.56;
            const badgeText = st.order === 'asc' ? 'MIN ↑' : 'MAX ↓';
            ctx.strokeText(badgeText, cx, badgeY);
            ctx.fillStyle = stepColor(0, 82);
            ctx.fillText(badgeText, cx, badgeY);
          }
          ctx.restore();
        }

        // Theme switch pulse wave
        let hasFx = hits.length > 0;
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

        // Show only the newest award. Keep the centre free for the next deal.
        if (latest && latest.points > 0) {
          const cell = lay.cells[latest.cellIndex];
          const p = latest.age / latest.duration;
          const banner = latest.isBoardClear;
          const fontSize = banner ? Math.min(32, lay.width * .068) : Math.max(13, cell.radius * .37);
          const y = banner ? lay.centerY : Math.max(fontSize, cell.cy - cell.radius * (.77 + (reduced ? 0 : p * .28)));
          const accent = latest.powered ? '#fff292' : headColor;
          ctx.save();
          ctx.translate(banner ? lay.centerX : cell.cx, y);
          const scale = reduced ? 1 : 1 + .18 * Math.sin(Math.min(1, p * 3) * Math.PI);
          ctx.scale(scale, scale);
          ctx.globalAlpha = Math.min(1, (1 - p) * 4);
          ctx.font = `900 ${fontSize}px ${FONT_STACK}`;

          if (banner) {
            const w = ctx.measureText('HIVE COMPLETE!').width * .5 + 12;
            ctx.fillStyle = '#081429ef';
            ctx.strokeStyle = accent;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.roundRect(-w, -fontSize, w * 2, fontSize * 2, 14);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = accent;
            ctx.fillText('HIVE COMPLETE!', 0, -fontSize * .25);
            ctx.font = `900 ${fontSize * .52}px ${FONT_STACK}`;
            ctx.fillStyle = '#fff';
            ctx.fillText(latest.clearBonus ? `+${latest.clearBonus} CLEAR BONUS` : `+${latest.points}`, 0, fontSize * .55);
          } else {
            ctx.lineWidth = 4;
            ctx.strokeStyle = '#071328';
            ctx.strokeText(`+${latest.points}`, 0, 0);
            ctx.fillStyle = accent;
            ctx.fillText(`+${latest.points}`, 0, 0);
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
