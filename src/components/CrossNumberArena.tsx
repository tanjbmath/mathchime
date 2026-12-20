import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  areCrossNeighbors,
  buildCrossHexLayout,
  crossLinkColor,
  isValidCrossStep,
  type CrossHexLayout,
  type CrossSolvedLine,
} from '../game/cross';
import { POINTY_HEX_CLIP_PATH } from '../game/hex';
import { operationSymbol } from '../game/questions';
import { drawImpactCrest, drawThemeMote, protectDigits, traceStageRing } from './themeImpact';
import { createTileGlass, drawHitFlare, showcaseGleam } from './tileGlass';
import { getComboTier } from '../game/rules';
import { getTheme, type ThemeDefinition, type TileFacetPalette } from '../game/themes';
import {
  DEFAULT_THEME_ID,
  type ConcreteOperation,
  type CrossBoardSize,
  type HexPoint,
  type Operation,
  type ThemeId,
} from '../game/types';

export interface CrossCompleteEffectOptions {
  indices: readonly [number, number, number];
  values: readonly [number, number, number];
  op: ConcreteOperation;
  points: number;
  streak: number;
  sharedIndices: number[];
  isBoardClear?: boolean;
  isAllLinksFound?: boolean;
  boardClearBonus?: number;
  tierUp?: boolean;
}

export interface CrossNumberArenaHandle {
  triggerCrossComplete: (opts: CrossCompleteEffectOptions) => void;
  triggerCrossWrong: (indices: readonly [number, number, number]) => void;
  triggerCrossDuplicate: (indices: readonly [number, number, number]) => void;
  triggerBoardDeal: () => void;
  triggerThemePulse: () => void;
  clearSelection: () => void;
}

interface CrossNumberArenaProps {
  boardId?: number;
  size: CrossBoardSize;
  values: number[];
  operation: Operation;
  solvedLines: readonly CrossSolvedLine[];
  targetCount: number;
  streak?: number;
  hintPath?: readonly [number, number, number] | null;
  theme?: ThemeId;
  disabled?: boolean;
  paused?: boolean;
  interactiveMode: 'play' | 'showcase';
  /** Optional demo equation lines for the StartScreen showcase animation. */
  showcaseLines?: ReadonlyArray<{
    indices: readonly [number, number, number];
    op: ConcreteOperation;
  }>;
  reducedMotion: boolean;
  getBeatPulse: () => number;
  onSelectionChange?: (path: number[]) => void;
  onStepSound?: (stepIndex: number) => void;
  onCommitLine?: (indices: readonly [number, number, number]) => void;
  className?: string;
}

interface CrossBeam {
  active: boolean;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  opSym: string;
  age: number;
  duration: number;
  primary: string;
  secondary: string;
  primaryRgb: string;
  isCrossing: boolean;
}

interface WaveGate {
  active: boolean;
  mx: number;
  my: number;
  /** Unit vector along equation axis. */
  ax: number;
  ay: number;
  /** Unit vector perpendicular to equation axis. */
  nx: number;
  ny: number;
  halfSpan: number;
  maxDist: number;
  side: -1 | 1;
  age: number;
  delay: number;
  duration: number;
  color: string;
  coreColor: string;
}

interface AxialLance {
  active: boolean;
  x: number;
  y: number;
  dx: number;
  dy: number;
  length: number;
  travel: number;
  age: number;
  delay: number;
  duration: number;
  color: string;
  coreColor: string;
}

interface NodeBloom {
  active: boolean;
  x: number;
  y: number;
  startR: number;
  endR: number;
  age: number;
  delay: number;
  duration: number;
  color: string;
  secondary: string;
  isIntersection: boolean;
}

interface CrossShard {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  drag: number;
  rot: number;
  vrot: number;
  wobble: number;
  size: number;
  age: number;
  life: number;
  color: string;
  kind: 'bubble' | 'droplet' | 'anvil' | 'ember' | 'chip' | 'prism' | 'star4' | 'disco' | 'bloom';
}

interface CrossPopup {
  active: boolean;
  x: number;
  y: number;
  age: number;
  delay: number;
  duration: number;
  primary: string;
  secondary: string;
  primaryColor: string;
  secondaryColor: string;
  fontSize: number;
  risePx: number;
  isBanner: boolean;
}

interface BoardSweep {
  active: boolean;
  age: number;
  duration: number;
  color: string;
  secondary: string;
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

function scaleVertices(pts: HexPoint[], cx: number, cy: number, factor: number): HexPoint[] {
  return pts.map((p) => ({
    x: cx + (p.x - cx) * factor,
    y: cy + (p.y - cy) * factor,
  }));
}

function drawFourPointStar(ctx: CanvasRenderingContext2D, r: number): void {
  const inner = r * 0.34;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const rad = i % 2 === 0 ? r : inner;
    const a = (i * Math.PI) / 4;
    const px = Math.cos(a) * rad;
    const py = Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawFrostPrism(ctx: CanvasRenderingContext2D, r: number): void {
  ctx.beginPath();
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI) / 3;
    const cx = Math.cos(a) * r;
    const cy = Math.sin(a) * r;
    ctx.moveTo(-cx, -cy);
    ctx.lineTo(cx, cy);
  }
  ctx.stroke();
}

function traceOffsetPolyline(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  offset: number
): void {
  const d1x = x1 - x0;
  const d1y = y1 - y0;
  const l1 = Math.hypot(d1x, d1y);
  const d2x = x2 - x1;
  const d2y = y2 - y1;
  const l2 = Math.hypot(d2x, d2y);
  if (l1 < 0.001 && l2 < 0.001) return;
  if (l2 < 0.001) {
    const nx = -d1y / l1;
    const ny = d1x / l1;
    ctx.beginPath();
    ctx.moveTo(x0 + nx * offset, y0 + ny * offset);
    ctx.lineTo(x1 + nx * offset, y1 + ny * offset);
    return;
  }
  if (l1 < 0.001) {
    const nx = -d2y / l2;
    const ny = d2x / l2;
    ctx.beginPath();
    ctx.moveTo(x1 + nx * offset, y1 + ny * offset);
    ctx.lineTo(x2 + nx * offset, y2 + ny * offset);
    return;
  }
  const n1x = -d1y / l1;
  const n1y = d1x / l1;
  const n2x = -d2y / l2;
  const n2y = d2x / l2;
  const bx = n1x + n2x;
  const by = n1y + n2y;
  const bl = Math.hypot(bx, by);
  let mx = x1 + n1x * offset;
  let my = y1 + n1y * offset;
  if (bl > 0.05) {
    const ux = bx / bl;
    const uy = by / bl;
    const dot = ux * n1x + uy * n1y;
    const scale = Math.min(1.25, dot > 0.2 ? 1 / dot : 1.25);
    mx = x1 + ux * offset * scale;
    my = y1 + uy * offset * scale;
  }
  ctx.beginPath();
  ctx.moveTo(x0 + n1x * offset, y0 + n1y * offset);
  ctx.lineTo(mx, my);
  ctx.lineTo(x2 + n2x * offset, y2 + n2y * offset);
}

function drawSigilBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  symbol: string,
  fill: string,
  stroke: string,
  textColor: string,
  alpha: number
): void {
  if (alpha <= 0.02) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = stroke;
  ctx.stroke();

  ctx.font = `900 ${Math.round(radius * 1.28)}px ${FONT_STACK}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = textColor;
  ctx.fillText(symbol, x, y + 0.5);
  ctx.restore();
}

/**
 * Interactive drag-to-link cross-number honeycomb arena rendered in Canvas2D.
 * Shares Tide Chime's beveled hex material craft across all 3 themes while firing
 * a completely distinct "Prismatic Lattice Sweep" effect on cross completion:
 * twin-rail axial beam, midpoint operator & equals sigils, perpendicular directional
 * wavefront gates (tidal crests / forged brackets / prism vanes), axial lance flares,
 * sequential domino blooms, and rotating cross-hair intersection super-blooms.
 */
export const CrossNumberArena = forwardRef<CrossNumberArenaHandle, CrossNumberArenaProps>(
  (
    {
      boardId = 1,
      size,
      values,
      operation,
      solvedLines,
      targetCount,
      streak = 0,
      hintPath = null,
      theme = DEFAULT_THEME_ID,
      disabled = false,
      paused = false,
      interactiveMode,
      showcaseLines,
      reducedMotion,
      getBeatPulse,
      onSelectionChange,
      onStepSound,
      onCommitLine,
      className = '',
    },
    ref
  ) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const [box, setBox] = useState({ width: 340, height: 320 });
    const [selectedPath, setSelectedPath] = useState<number[]>([]);
    const [focusedIndex, setFocusedIndex] = useState<number | null>(null);

    const selectedPathRef = useRef<number[]>([]);
    const draggingRef = useRef<{
      active: boolean;
      pointerId: number | null;
      startX: number;
      startY: number;
      moved: boolean;
      tappedExistingLast: boolean;
      extendedFromTap: boolean;
      pos: HexPoint | null;
    }>({
      active: false,
      pointerId: null,
      startX: 0,
      startY: 0,
      moved: false,
      tappedExistingLast: false,
      extendedFromTap: false,
      pos: null,
    });

    // ResizeObserver for crisp responsive scaling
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

    const solvedCellSet = useMemo(() => {
      const s = new Set<number>();
      for (const line of solvedLines) {
        s.add(line.indices[0]);
        s.add(line.indices[1]);
        s.add(line.indices[2]);
      }
      return s;
    }, [solvedLines]);

    const cellLinkIndices = useMemo(() => {
      const result: number[][] = Array.from({ length: size }, () => []);
      const lines = interactiveMode === 'showcase' ? (showcaseLines ?? []) : solvedLines;
      lines.forEach((line, colorIndex) => {
        for (const index of line.indices) result[index]?.push(colorIndex);
      });
      return result;
    }, [size, interactiveMode, showcaseLines, solvedLines]);
    const solvedFacets = useMemo(() => {
      const palettes = (interactiveMode === 'showcase' ? (showcaseLines ?? []) : solvedLines).map(
        (_, index): TileFacetPalette => ({
          bevelTop: crossLinkColor(index, 74),
          bevelMid: crossLinkColor(index, 51),
          bevelBot: crossLinkColor(index, 26),
          faceTop: crossLinkColor(index, 47),
          faceMid: crossLinkColor(index, 34),
          faceBot: crossLinkColor(index, 23),
        })
      );
      return palettes;
    }, [interactiveMode, showcaseLines, solvedLines]);

    // Per-cell transient motion arrays (max 24 cells)
    const liftRef = useRef<Float32Array>(new Float32Array(32));
    const flashRef = useRef<Float32Array>(new Float32Array(32));
    const wrongRef = useRef<Float32Array>(new Float32Array(32));
    const dupRef = useRef<Float32Array>(new Float32Array(32));
    const dealProgressRef = useRef<number>(1);
    const wakeRef = useRef<() => void>(() => {});

    // Zero-GC pooled FX buffers
    const beamsRef = useRef<CrossBeam[]>(
      Array.from({ length: 10 }, () => ({
        active: false,
        x0: 0,
        y0: 0,
        x1: 0,
        y1: 0,
        x2: 0,
        y2: 0,
        opSym: '+',
        age: 0,
        duration: 0.9,
        primary: '#6fffe9',
        secondary: '#ffd86b',
        primaryRgb: '111, 255, 233',
        isCrossing: false,
      }))
    );
    const gatesRef = useRef<WaveGate[]>(
      Array.from({ length: 40 }, () => ({
        active: false,
        mx: 0,
        my: 0,
        ax: 1,
        ay: 0,
        nx: 0,
        ny: 1,
        halfSpan: 60,
        maxDist: 100,
        side: 1,
        age: 0,
        delay: 0,
        duration: 0.72,
        color: '#6fffe9',
        coreColor: '#ffffff',
      }))
    );
    const lancesRef = useRef<AxialLance[]>(
      Array.from({ length: 16 }, () => ({
        active: false,
        x: 0,
        y: 0,
        dx: 1,
        dy: 0,
        length: 48,
        travel: 110,
        age: 0,
        delay: 0,
        duration: 0.48,
        color: '#ffd86b',
        coreColor: '#ffffff',
      }))
    );
    const bloomsRef = useRef<NodeBloom[]>(
      Array.from({ length: 24 }, () => ({
        active: false,
        x: 0,
        y: 0,
        startR: 12,
        endR: 60,
        age: 0,
        delay: 0,
        duration: 0.56,
        color: '#6fffe9',
        secondary: '#ffd86b',
        isIntersection: false,
      }))
    );
    const shardsRef = useRef<CrossShard[]>(
      Array.from({ length: 140 }, () => ({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        gravity: 0,
        drag: 0.96,
        rot: 0,
        vrot: 0,
        wobble: 0,
        size: 5,
        age: 0,
        life: 0.7,
        color: '#6fffe9',
        kind: 'bubble',
      }))
    );
    const popupsRef = useRef<CrossPopup[]>(
      Array.from({ length: 10 }, () => ({
        active: false,
        x: 0,
        y: 0,
        age: 0,
        delay: 0,
        duration: 1.05,
        primary: '',
        secondary: '',
        primaryColor: '#ffffff',
        secondaryColor: '#ffd86b',
        fontSize: 22,
        risePx: 42,
        isBanner: false,
      }))
    );
    const sweepRef = useRef<BoardSweep>({
      active: false,
      age: 0,
      duration: 0.72,
      color: '#6fffe9',
      secondary: '#ffd86b',
    });
    const scheduledTimeoutsRef = useRef<number[]>([]);

    const stateRef = useRef({
      layout,
      values,
      operation,
      solvedLines,
      solvedCellSet,
      cellLinkIndices,
      solvedFacets,
      streak,
      hintPath,
      theme,
      disabled,
      paused,
      interactiveMode,
      showcaseLines,
      reducedMotion,
      focusedIndex,
      getBeatPulse,
    });
    stateRef.current = {
      layout,
      values,
      operation,
      solvedLines,
      solvedCellSet,
      cellLinkIndices,
      solvedFacets,
      streak,
      hintPath,
      theme,
      disabled,
      paused,
      interactiveMode,
      showcaseLines,
      reducedMotion,
      focusedIndex,
      getBeatPulse,
    };

    const setPath = useCallback(
      (next: number[]) => {
        selectedPathRef.current = next;
        setSelectedPath(next);
        onSelectionChange?.(next);
        wakeRef.current();
      },
      [onSelectionChange]
    );

    // Clear selection when board changes or becomes disabled
    useEffect(() => {
      selectedPathRef.current = [];
      draggingRef.current.active = false;
      draggingRef.current.pos = null;
      setSelectedPath([]);
      onSelectionChange?.([]);
    }, [boardId, size, onSelectionChange]);

    useEffect(() => {
      if (disabled) {
        draggingRef.current.active = false;
        draggingRef.current.pos = null;
      }
    }, [disabled]);

    useEffect(() => {
      return () => {
        for (const id of scheduledTimeoutsRef.current) {
          window.clearTimeout(id);
        }
        scheduledTimeoutsRef.current = [];
      };
    }, []);

    const spawnShard = (cfg: Omit<CrossShard, 'active' | 'age'>) => {
      const pool = shardsRef.current;
      let slot = pool.find((s) => !s.active);
      if (!slot) {
        slot = pool.reduce((oldest, cur) => (cur.age / cur.life > oldest.age / oldest.life ? cur : oldest));
      }
      slot.active = true;
      slot.age = 0;
      slot.x = cfg.x;
      slot.y = cfg.y;
      slot.vx = cfg.vx;
      slot.vy = cfg.vy;
      slot.gravity = cfg.gravity;
      slot.drag = cfg.drag;
      slot.rot = cfg.rot;
      slot.vrot = cfg.vrot;
      slot.wobble = cfg.wobble;
      slot.size = cfg.size;
      slot.life = cfg.life;
      slot.color = cfg.color;
      slot.kind = cfg.kind;
    };

    const spawnGate = (cfg: Omit<WaveGate, 'active' | 'age'>) => {
      const pool = gatesRef.current;
      const slot = pool.find((g) => !g.active) ?? pool[0];
      Object.assign(slot, cfg, { active: true, age: 0 });
    };

    const spawnLance = (cfg: Omit<AxialLance, 'active' | 'age'>) => {
      const pool = lancesRef.current;
      const slot = pool.find((l) => !l.active) ?? pool[0];
      Object.assign(slot, cfg, { active: true, age: 0 });
    };

    const spawnBloom = (cfg: Omit<NodeBloom, 'active' | 'age'>) => {
      const pool = bloomsRef.current;
      const slot = pool.find((b) => !b.active) ?? pool[0];
      Object.assign(slot, cfg, { active: true, age: 0 });
    };

    const spawnBeam = (cfg: Omit<CrossBeam, 'active' | 'age'>) => {
      const pool = beamsRef.current;
      const slot = pool.find((b) => !b.active) ?? pool[0];
      Object.assign(slot, cfg, { active: true, age: 0 });
    };

    const spawnPopup = (cfg: Omit<CrossPopup, 'active' | 'age'>) => {
      const pool = popupsRef.current;
      const slot = pool.find((p) => !p.active) ?? pool[0];
      Object.assign(slot, cfg, { active: true, age: 0 });
    };

    const fireLineFx = useCallback(
      (
        indices: readonly [number, number, number],
        op: ConcreteOperation,
        opts: {
          themeId: ThemeId;
          streak: number;
          sharedIndices: number[];
          reduced: boolean;
          isShowcase?: boolean;
          values?: readonly [number, number, number];
          points?: number;
          isBoardClear?: boolean;
          isAllLinksFound?: boolean;
          boardClearBonus?: number;
        }
      ) => {
        const lay = stateRef.current.layout;
        const c0 = lay.cells[indices[0]];
        const c1 = lay.cells[indices[1]];
        const c2 = lay.cells[indices[2]];
        if (!c0 || !c1 || !c2) return;

        const th = getTheme(opts.themeId);
        const combo = getComboTier(Math.max(1, opts.streak), th.id);
        const tierBoost = Math.min(4, combo.tier);
        const isCrossing = opts.sharedIndices.length > 0;
        const primary = combo.tier >= 1 ? combo.primary : th.arena.rippleDefault;
        const secondary = combo.tier >= 1 ? combo.secondary : th.arena.tier0PopupColor;
        const primaryRgb = combo.primaryRgb;

        const s1dx = c1.cx - c0.cx;
        const s1dy = c1.cy - c0.cy;
        const s1Len = Math.hypot(s1dx, s1dy) || 1;
        const a1x = s1dx / s1Len;
        const a1y = s1dy / s1Len;
        const n1x = -a1y;
        const n1y = a1x;

        const s2dx = c2.cx - c1.cx;
        const s2dy = c2.cy - c1.cy;
        const s2Len = Math.hypot(s2dx, s2dy) || 1;
        const a2x = s2dx / s2Len;
        const a2y = s2dy / s2Len;
        const n2x = -a2y;
        const n2y = a2x;

        const isStraight = a1x * a2x + a1y * a2y > 0.96;
        const halfSpan = (s1Len + s2Len) * 0.56 + lay.hexRadius * 0.25;

        // 1. Twin-rail directional beam + midpoint sigil stamps
        spawnBeam({
          x0: c0.cx,
          y0: c0.cy,
          x1: c1.cx,
          y1: c1.cy,
          x2: c2.cx,
          y2: c2.cy,
          opSym: operationSymbol(op),
          duration: opts.isShowcase ? 1.15 : 0.95 + tierBoost * 0.08,
          primary,
          secondary,
          primaryRgb,
          isCrossing,
        });

        // 2. Sequential domino tile lift & flash (0ms, 65ms, 130ms)
        const stepDelayMs = opts.reduced ? 0 : 65;
        indices.forEach((cellIdx, k) => {
          const run = () => {
            liftRef.current[cellIdx] = 1;
            flashRef.current[cellIdx] = 1;
            wakeRef.current();
          };
          if (stepDelayMs === 0 || k === 0) run();
          else {
            const tid = window.setTimeout(run, k * stepDelayMs);
            scheduledTimeoutsRef.current.push(tid);
          }

          // Sequential axis-locked node blooms
          if (opts.reduced) return;
          const cc = lay.cells[cellIdx];
          spawnBloom({
            x: cc.cx,
            y: cc.cy,
            startR: lay.hexRadius * 0.42,
            endR: lay.hexRadius * (opts.isShowcase ? 1.25 : 1.42 + (k === 2 ? 0.26 : 0) + tierBoost * 0.06),
            delay: (k * stepDelayMs) / 1000,
            duration: opts.isShowcase ? 0.58 : 0.62,
            color: k === 2 ? secondary : primary,
            secondary: k === 2 ? primary : secondary,
            isIntersection: false,
          });
        });

        if (!opts.reduced) {
          // 3. Intersection node super-bloom when crossing an earlier solved line
          for (const sharedIdx of opts.sharedIndices) {
            const sc = lay.cells[sharedIdx];
            if (!sc) continue;
            spawnBloom({
              x: sc.cx,
              y: sc.cy,
              startR: lay.hexRadius * 0.36,
              endR: lay.hexRadius * 2.1,
              delay: 0.08,
              duration: 0.82,
              color: th.arena.tier0PopupColor,
              secondary: primary,
              isIntersection: true,
            });
          }

          // 4. Perpendicular directional wavefront gates (full-span when straight, paired per segment when turning)
          const gatePairs = opts.isShowcase ? 1 : tierBoost >= 2 || isCrossing ? 2 : 1;
          for (let g = 0; g < gatePairs; g++) {
            const maxDist = lay.hexRadius * ((opts.isShowcase ? 1.7 : 2.25) + g * 0.65 + tierBoost * 0.14);
            const spanScale = g === 0 ? 1 : 0.82;
            const gateColor = g === 0 ? primary : secondary;
            const gateDur = 0.68 + g * 0.12;
            if (isStraight) {
              for (const side of [-1, 1] as const) {
                spawnGate({
                  mx: c1.cx,
                  my: c1.cy,
                  ax: a1x,
                  ay: a1y,
                  nx: n1x,
                  ny: n1y,
                  halfSpan: halfSpan * spanScale,
                  maxDist,
                  side,
                  delay: 0.08 + g * 0.11,
                  duration: gateDur,
                  color: gateColor,
                  coreColor: '#ffffff',
                });
              }
            } else {
              const segSpan1 = (s1Len * 0.56 + lay.hexRadius * 0.16) * spanScale;
              const segSpan2 = (s2Len * 0.56 + lay.hexRadius * 0.16) * spanScale;
              const m1x = (c0.cx + c1.cx) * 0.5;
              const m1y = (c0.cy + c1.cy) * 0.5;
              const m2x = (c1.cx + c2.cx) * 0.5;
              const m2y = (c1.cy + c2.cy) * 0.5;
              for (const side of [-1, 1] as const) {
                spawnGate({
                  mx: m1x,
                  my: m1y,
                  ax: a1x,
                  ay: a1y,
                  nx: n1x,
                  ny: n1y,
                  halfSpan: segSpan1,
                  maxDist: maxDist * 0.86,
                  side,
                  delay: 0.05 + g * 0.11,
                  duration: gateDur,
                  color: gateColor,
                  coreColor: '#ffffff',
                });
                spawnGate({
                  mx: m2x,
                  my: m2y,
                  ax: a2x,
                  ay: a2y,
                  nx: n2x,
                  ny: n2y,
                  halfSpan: segSpan2,
                  maxDist: maxDist * 0.86,
                  side,
                  delay: 0.13 + g * 0.11,
                  duration: gateDur,
                  color: gateColor,
                  coreColor: '#ffffff',
                });
              }
            }
          }

          // 5. Two sharp axial lance darts shooting off the true entry (-a1) and exit (+a2) ends
          const lanceLen = lay.hexRadius * (opts.isShowcase ? 1.0 : 1.35 + tierBoost * 0.12);
          const lanceTravel = lay.hexRadius * (opts.isShowcase ? 1.5 : 2.4 + tierBoost * 0.25);
          spawnLance({
            x: c2.cx + a2x * lay.hexRadius * 0.35,
            y: c2.cy + a2y * lay.hexRadius * 0.35,
            dx: a2x,
            dy: a2y,
            length: lanceLen,
            travel: lanceTravel,
            delay: 0.12,
            duration: 0.46,
            color: secondary,
            coreColor: '#ffffff',
          });
          spawnLance({
            x: c0.cx - a1x * lay.hexRadius * 0.35,
            y: c0.cy - a1y * lay.hexRadius * 0.35,
            dx: -a1x,
            dy: -a1y,
            length: lanceLen * 0.85,
            travel: lanceTravel * 0.85,
            delay: 0.04,
            duration: 0.44,
            color: primary,
            coreColor: '#ffffff',
          });

          // 6. Orthogonal theme-matched particle shower using each origin's segment normal
          const origins: Array<{ x: number; y: number; seg: 0 | 1 | 2 }> = [
            { x: (c0.cx + c1.cx) * 0.5, y: (c0.cy + c1.cy) * 0.5, seg: 1 },
            { x: (c1.cx + c2.cx) * 0.5, y: (c1.cy + c2.cy) * 0.5, seg: 2 },
            { x: c0.cx, y: c0.cy, seg: 1 },
            { x: c1.cx, y: c1.cy, seg: 0 },
            { x: c2.cx, y: c2.cy, seg: 2 },
          ];
          const shardCount = opts.isShowcase ? 16 : 28 + tierBoost * 7 + (isCrossing ? 12 : 0);
          const palette = [primary, secondary, '#ffffff', th.arena.tier0PopupColor];
          for (let i = 0; i < shardCount; i++) {
            const o = origins[i % origins.length];
            const useSeg2 = o.seg === 2 || (o.seg === 0 && i % 2 === 1);
            const sax = useSeg2 ? a2x : a1x;
            const say = useSeg2 ? a2y : a1y;
            const snx = useSeg2 ? n2x : n1x;
            const sny = useSeg2 ? n2y : n1y;
            const side = i % 2 === 0 ? 1 : -1;
            const spread = (Math.random() - 0.5) * 0.9;
            const speed = (opts.isShowcase ? 70 : 105) + Math.random() * (opts.isShowcase ? 90 : 175 + tierBoost * 24);
            const vx = (snx * side + sax * spread) * speed;
            const vy = (sny * side + say * spread) * speed;
            const color = palette[i % palette.length];
            if (opts.themeId === 'ember') {
              spawnShard({
                x: o.x,
                y: o.y,
                vx: vx * 1.15,
                vy: vy - 35,
                gravity: i % 3 === 0 ? -125 : 260,
                drag: 0.96,
                rot: Math.atan2(vy, vx),
                vrot: (Math.random() - 0.5) * 9,
                wobble: 0,
                size: i % 3 === 0 ? 6.5 : 4.5 + Math.random() * 4,
                life: 0.55 + Math.random() * 0.35,
                color,
                kind: i % 3 === 0 ? 'ember' : i % 2 === 0 ? 'anvil' : 'chip',
              });
            } else if (opts.themeId === 'disco' || opts.themeId === 'bloom') {
              const music = opts.themeId === 'disco';
              spawnShard({
                x: o.x, y: o.y, vx: vx * 1.12, vy: vy - 55,
                gravity: music ? 135 : 72, drag: .955,
                rot: Math.random() * Math.PI, vrot: (Math.random() - .5) * 6,
                wobble: 0, size: 6 + Math.random() * 4,
                life: .7 + Math.random() * .26, color,
                kind: i % 3 ? opts.themeId : 'prism',
              });
            } else if (opts.themeId === 'aurora') {
              spawnShard({
                x: o.x,
                y: o.y,
                vx: vx * 0.8,
                vy: vy * 0.8 - 18,
                gravity: -28,
                drag: 0.94,
                rot: Math.random() * Math.PI,
                vrot: (Math.random() - 0.5) * 4.5,
                wobble: Math.random() * Math.PI * 2,
                size: 5 + Math.random() * 4.5,
                life: 0.72 + Math.random() * 0.38,
                color,
                kind: i % 2 === 0 ? 'prism' : 'star4',
              });
            } else {
              // reef: buoyant twin pearl bubbles & droplets
              spawnShard({
                x: o.x,
                y: o.y,
                vx: vx * 0.85,
                vy: vy * 0.72 - 42,
                gravity: -75,
                drag: 0.94,
                rot: Math.atan2(vy, vx),
                vrot: (Math.random() - 0.5) * 3,
                wobble: Math.random() * Math.PI * 2,
                size: 4 + Math.random() * 4.5,
                life: 0.68 + Math.random() * 0.38,
                color,
                kind: i % 3 === 0 ? 'droplet' : 'bubble',
              });
            }
          }
        }

        // Only the latest equation or win banner stays on the board.
        if (!opts.isShowcase) {
          for (const pop of popupsRef.current) pop.active = false;
        }
        if (!opts.isShowcase && !opts.isBoardClear && opts.values && opts.points !== undefined) {
          const eqLabel = `${opts.values[0]} ${operationSymbol(op)} ${opts.values[1]} = ${opts.values[2]}`;
          const subParts = [`+${opts.points}`];
          if (opts.streak >= 2) subParts.push(`${opts.streak}×`);
          if (isCrossing) subParts.push('CROSS!');
          const centroidX = (c0.cx + c1.cx + c2.cx) / 3;
          const topY = Math.min(c0.cy, c1.cy, c2.cy);
          spawnPopup({
            x: Math.max(82, Math.min(lay.width - 82, centroidX)),
            y: Math.max(42, topY - lay.hexRadius * 1.15),
            delay: 0,
            duration: 1.08,
            primary: eqLabel,
            secondary: subParts.join(' · '),
            primaryColor: '#ffffff',
            secondaryColor: th.arena.tier0PopupColor,
            fontSize: Math.round(Math.max(19, Math.min(26, lay.hexRadius * 0.5))),
            risePx: 42,
            isBanner: false,
          });
        }

        // 8. Board clear diagonal lattice sweep
        if (opts.isBoardClear) {
          sweepRef.current = {
            active: !opts.reduced,
            age: 0,
            duration: 0.7,
            color: primary,
            secondary,
          };
          spawnPopup({
            x: lay.centerX,
            y: lay.centerY - lay.hexRadius * 0.2,
            delay: 0.14,
            duration: 1.18,
            primary: opts.isAllLinksFound ? 'ALL LINKS FOUND!' : 'ALL TILES LIT!',
            secondary:
              (opts.boardClearBonus ?? 0) > 0
                ? `+${opts.boardClearBonus} BONUS`
                : 'NO MORE LINKS',
            primaryColor: th.arena.tier0PopupColor,
            secondaryColor: '#ffffff',
            fontSize: Math.round(Math.max(24, Math.min(34, lay.width * 0.07))),
            risePx: 26,
            isBanner: true,
          });
        }

        wakeRef.current();
      },
      []
    );

    useImperativeHandle(
      ref,
      () => ({
        triggerCrossComplete: (opts) => {
          fireLineFx(opts.indices, opts.op, {
            themeId: stateRef.current.theme,
            streak: opts.streak,
            sharedIndices: opts.sharedIndices,
            reduced: stateRef.current.reducedMotion,
            values: opts.values,
            points: opts.points,
            isBoardClear: opts.isBoardClear,
            isAllLinksFound: opts.isAllLinksFound,
            boardClearBonus: opts.boardClearBonus,
          });
        },
        triggerCrossWrong: (indices) => {
          for (const idx of indices) {
            wrongRef.current[idx] = 1;
          }
          wakeRef.current();
        },
        triggerCrossDuplicate: (indices) => {
          for (const idx of indices) {
            dupRef.current[idx] = 1;
          }
          wakeRef.current();
        },
        triggerBoardDeal: () => {
          dealProgressRef.current = stateRef.current.reducedMotion ? 1 : 0;
          wakeRef.current();
        },
        triggerThemePulse: () => {
          const lay = stateRef.current.layout;
          const th = getTheme(stateRef.current.theme);
          sweepRef.current = {
            active: !stateRef.current.reducedMotion,
            age: 0,
            duration: 0.62,
            color: th.arena.rippleDefault,
            secondary: th.arena.tier0PopupColor,
          };
          const mid = lay.cells[Math.floor(lay.cells.length / 2)];
          if (mid && !stateRef.current.reducedMotion) {
            spawnBloom({
              x: lay.centerX,
              y: lay.centerY,
              startR: lay.hexRadius * 0.65,
              endR: Math.min(lay.width, lay.height) * 0.44,
              delay: 0,
              duration: 0.68,
              color: th.arena.rippleDefault,
              secondary: th.arena.tier0PopupColor,
              isIntersection: true,
            });
          }
          wakeRef.current();
        },
        clearSelection: () => {
          draggingRef.current.active = false;
          draggingRef.current.pos = null;
          setPath([]);
        },
      }),
      [fireLineFx, setPath]
    );

    // Hit-test pointer position (in container CSS pixels) to nearest hex cell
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
      if (hit === null) {
        if (selectedPathRef.current.length > 0) setPath([]);
        return;
      }

      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore synthetic events
      }

      const prev = selectedPathRef.current;
      let next: number[];
      let tappedExistingLast = false;
      let extendedFromTap = false;

      if (prev.length === 1 && prev[0] === hit) {
        next = prev;
        tappedExistingLast = true;
      } else if (prev.length === 1 && areCrossNeighbors(size, prev[0], hit)) {
        next = [prev[0], hit];
        extendedFromTap = true;
      } else if (prev.length === 2 && isValidCrossStep(size, prev, hit)) {
        next = [prev[0], prev[1], hit];
        extendedFromTap = true;
      } else if (prev.length === 2 && prev[1] === hit) {
        next = prev;
        tappedExistingLast = true;
      } else {
        next = [hit];
      }

      draggingRef.current = {
        active: true,
        pointerId: e.pointerId,
        startX: pos.x,
        startY: pos.y,
        moved: false,
        tappedExistingLast,
        extendedFromTap,
        pos,
      };
      liftRef.current[hit] = Math.max(liftRef.current[hit], 0.45);
      setPath(next);
      onStepSound?.(next.length - 1);
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      const drag = draggingRef.current;
      if (!drag.active || interactiveMode !== 'play' || disabled || paused) return;
      if (drag.pointerId !== null && e.pointerId !== drag.pointerId) return;

      const pos = getLocalPos(e);
      drag.pos = pos;
      if (Math.hypot(pos.x - drag.startX, pos.y - drag.startY) > 10) {
        drag.moved = true;
      }

      // Inner circle of pointy-top hex is sqrt(3)/2 * R = 0.866R; 0.78R avoids accidental corner clips when turning
      const hit = hitTestCell(pos.x, pos.y, 0.78);
      const cur = selectedPathRef.current;

      if (hit !== null && cur.length > 0) {
        const last = cur[cur.length - 1];
        if (hit !== last) {
          if (cur.length >= 2 && hit === cur[cur.length - 2]) {
            // Smooth backtrack
            const next = cur.slice(0, cur.length - 1);
            drag.moved = true;
            setPath(next);
            onStepSound?.(next.length - 1);
          } else if (cur.length === 1 && areCrossNeighbors(size, cur[0], hit)) {
            const next = [cur[0], hit];
            drag.moved = true;
            liftRef.current[hit] = Math.max(liftRef.current[hit], 0.45);
            setPath(next);
            onStepSound?.(1);
          } else if (cur.length === 2 && hit !== cur[0]) {
            if (isValidCrossStep(size, cur, hit)) {
              // Extend to any touching 3rd tile (straight, 120° bend, or 60° turn)
              const next = [cur[0], cur[1], hit];
              drag.moved = true;
              liftRef.current[hit] = Math.max(liftRef.current[hit], 0.55);
              setPath(next);
              onStepSound?.(2);
            } else if (areCrossNeighbors(size, cur[0], hit)) {
              // Pivot cleanly around anchor tile 0 when swiping to a non-adjacent-to-tile-1 neighbor
              const next = [cur[0], hit];
              drag.moved = true;
              liftRef.current[hit] = Math.max(liftRef.current[hit], 0.4);
              setPath(next);
              onStepSound?.(1);
            }
          }
        }
      }
      wakeRef.current();
    };

    const finishPointer = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
      const drag = draggingRef.current;
      if (!drag.active) return;
      if (drag.pointerId !== null && e.pointerId !== drag.pointerId) return;

      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }

      const cur = selectedPathRef.current;
      const wasMoved = drag.moved;
      const tappedLast = drag.tappedExistingLast;
      drag.active = false;
      drag.pointerId = null;
      drag.pos = null;

      if (cancelled) {
        setPath([]);
        return;
      }

      if (cur.length === 3) {
        const line: [number, number, number] = [cur[0], cur[1], cur[2]];
        setPath([]);
        onCommitLine?.(line);
        return;
      }

      if (wasMoved) {
        setPath([]);
      } else if (tappedLast) {
        // Clicking the already-selected last tile deselects
        setPath([]);
      } else {
        // Keep 1 or 2 selected tiles for accessible tap-tap-tap linking
        wakeRef.current();
      }
    };

    // Keyboard activation for individual hex buttons
    const handleKeyboardSelect = (idx: number) => {
      if (interactiveMode !== 'play' || disabled || paused) return;
      const cur = selectedPathRef.current;
      if (cur.length === 0) {
        setPath([idx]);
        onStepSound?.(0);
      } else if (cur.length === 1) {
        if (cur[0] === idx) {
          setPath([]);
        } else if (areCrossNeighbors(size, cur[0], idx)) {
          setPath([cur[0], idx]);
          onStepSound?.(1);
        } else {
          setPath([idx]);
          onStepSound?.(0);
        }
      } else if (cur.length === 2) {
        if (cur[1] === idx || cur[0] === idx) {
          setPath([]);
        } else if (isValidCrossStep(size, cur, idx)) {
          const line: [number, number, number] = [cur[0], cur[1], idx];
          setPath([]);
          onStepSound?.(2);
          onCommitLine?.(line);
        } else {
          setPath([idx]);
          onStepSound?.(0);
        }
      }
    };

    // Periodic calm demo sweep on StartScreen showcase
    useEffect(() => {
      if (interactiveMode !== 'showcase' || !showcaseLines || showcaseLines.length === 0) return;
      if (reducedMotion || paused) return;
      let step = 0;
      const initial = window.setTimeout(() => {
        const demo = showcaseLines[0];
        fireLineFx(demo.indices, demo.op, {
          themeId: stateRef.current.theme,
          streak: 2,
          sharedIndices: [],
          reduced: false,
          isShowcase: true,
        });
      }, 650);
      const timer = window.setInterval(() => {
        if (document.hidden || stateRef.current.paused || stateRef.current.reducedMotion) return;
        step = (step + 1) % showcaseLines.length;
        const demo = showcaseLines[step];
        const prev = showcaseLines[(step + showcaseLines.length - 1) % showcaseLines.length];
        const shared = demo.indices.filter((i) => prev.indices.includes(i));
        fireLineFx(demo.indices, demo.op, {
          themeId: stateRef.current.theme,
          streak: step === 1 ? 4 : 2,
          sharedIndices: step === 1 ? shared : [],
          reduced: false,
          isShowcase: true,
        });
      }, 3100);
      return () => {
        window.clearTimeout(initial);
        window.clearInterval(timer);
      };
    }, [interactiveMode, showcaseLines, reducedMotion, paused, fireLineFx]);

    // Wake canvas when visual props change
    useEffect(() => {
      wakeRef.current();
    }, [layout, values, solvedLines, hintPath, theme, reducedMotion, paused, focusedIndex]);

    // Main Canvas2D rendering loop (cached chassis base layer + zero-GC FX pools)
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const drawGlass = createTileGlass(ctx);

      const baseCanvas = document.createElement('canvas');
      const baseCtx = baseCanvas.getContext('2d');
      let cachedBaseKey = '';
      let cachedSizeKey = '';
      const faceGradCache = new Map<string, CanvasGradient>();
      let cachedGradKey = '';

      const edgeFade = (x: number, y: number, w: number, h: number): number => {
        const dx = (x - w * 0.5) / Math.max(1, w * 0.52);
        const dy = (y - h * 0.5) / Math.max(1, h * 0.52);
        const d = Math.hypot(dx, dy);
        return Math.max(0, Math.min(1, 1 - Math.max(0, d - 0.62) / 0.48));
      };

      const rebuildBaseLayer = (lay: CrossHexLayout, dpr: number, th: ThemeDefinition) => {
        if (!baseCtx) return;
        baseCanvas.width = Math.max(1, Math.floor(lay.width * dpr));
        baseCanvas.height = Math.max(1, Math.floor(lay.height * dpr));
        baseCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        baseCtx.clearRect(0, 0, lay.width, lay.height);

        const ar = th.arena;

        // Dormant surrounding ring-1 sockets with soft edge fade
        for (let i = 0; i < lay.dormant.length; i++) {
          const dc = lay.dormant[i];
          const fade = edgeFade(dc.cx, dc.cy, lay.width, lay.height);
          if (fade <= 0.04) continue;
          baseCtx.save();
          baseCtx.globalAlpha = fade * 0.72;
          tracePoly(baseCtx, dc.vertices, 0.96, dc.cx, dc.cy);
          baseCtx.fillStyle = ar.dormantRing1Fill;
          baseCtx.fill();
          baseCtx.lineWidth = 1.1;
          baseCtx.strokeStyle = ar.dormantRing1Stroke;
          baseCtx.stroke();
          tracePoly(baseCtx, dc.vertices, 0.8, dc.cx, dc.cy);
          baseCtx.fillStyle = ar.dormantRing1Inner;
          baseCtx.fill();
          baseCtx.restore();
        }

        // Drop depth extrusion behind unified chassis
        baseCtx.save();
        baseCtx.translate(0, 6);
        baseCtx.fillStyle = ar.chassisShadow;
        for (let i = 0; i < lay.cells.length; i++) {
          const c = lay.cells[i];
          tracePoly(baseCtx, c.vertices, 1.08, c.cx, c.cy);
          baseCtx.fill();
        }
        baseCtx.restore();

        // Outer metallic rim weld spanning entire cluster
        baseCtx.save();
        baseCtx.fillStyle = ar.chassisRimFill;
        baseCtx.strokeStyle = ar.chassisRimStroke;
        baseCtx.lineWidth = 1.8;
        for (let i = 0; i < lay.cells.length; i++) {
          const c = lay.cells[i];
          tracePoly(baseCtx, c.vertices, 1.07, c.cx, c.cy);
          baseCtx.fill();
          baseCtx.stroke();
        }
        baseCtx.fillStyle = ar.chassisChannelFill;
        for (let i = 0; i < lay.cells.length; i++) {
          const c = lay.cells[i];
          tracePoly(baseCtx, c.vertices, 1.01, c.cx, c.cy);
          baseCtx.fill();
        }
        baseCtx.restore();
      };

      const drawBeveledTile = (
        cx: number,
        cy: number,
        radius: number,
        vertices: HexPoint[],
        fac: TileFacetPalette,
        gradId: string
      ) => {
        const outerVerts = scaleVertices(vertices, cx, cy, 0.945);
        const innerVerts = scaleVertices(vertices, cx, cy, 0.79);
        for (let e = 0; e < 6; e++) {
          const next = (e + 1) % 6;
          ctx.beginPath();
          ctx.moveTo(outerVerts[e].x, outerVerts[e].y);
          ctx.lineTo(outerVerts[next].x, outerVerts[next].y);
          ctx.lineTo(innerVerts[next].x, innerVerts[next].y);
          ctx.lineTo(innerVerts[e].x, innerVerts[e].y);
          ctx.closePath();
          if (e === 4 || e === 5) ctx.fillStyle = fac.bevelTop;
          else if (e === 0 || e === 3) ctx.fillStyle = fac.bevelMid;
          else ctx.fillStyle = fac.bevelBot;
          ctx.fill();
        }

        const key = `${gradId}:${fac.faceTop}:${fac.faceMid}:${fac.faceBot}`;
        let grad = faceGradCache.get(key);
        if (!grad) {
          grad = ctx.createRadialGradient(
            cx - radius * 0.14,
            cy - radius * 0.22,
            radius * 0.06,
            cx,
            cy + radius * 0.1,
            radius * 0.9
          );
          grad.addColorStop(0, fac.faceTop);
          grad.addColorStop(0.58, fac.faceMid);
          grad.addColorStop(1, fac.faceBot);
          faceGradCache.set(key, grad);
        }
        tracePoly(ctx, innerVerts);
        ctx.fillStyle = grad;
        ctx.fill();

        return innerVerts;
      };

      let rafId = 0;
      let lastTs = performance.now();
      let lastPaintTs = 0;
      let animTime = 0;

      const schedule = () => {
        if (!rafId) rafId = window.requestAnimationFrame(draw);
      };
      wakeRef.current = () => {
        lastTs = performance.now();
        lastPaintTs = 0;
        schedule();
      };

      const labelBuf: Array<{
        text: string;
        scale: number;
        shakeX: number;
        alpha: number;
        stroke: string;
      }> = [];

      const draw = (ts: number) => {
        rafId = 0;
        const st = stateRef.current;
        if (document.hidden) {
          if (!st.paused) schedule();
          return;
        }

        const rawDt = (ts - lastTs) / 1000;
        lastTs = ts;
        const dt = Math.min(Math.max(rawDt, 0), 0.05);
        const lay = st.layout;
        const reduced = st.reducedMotion;
        const th = getTheme(st.theme);
        const ar = th.arena;
        const combo = st.interactiveMode === 'showcase' ? getComboTier(2, th.id) : getComboTier(st.streak, th.id);

        const hasFx =
          draggingRef.current.active ||
          dealProgressRef.current < 1 ||
          sweepRef.current.active ||
          (!reduced && st.hintPath !== null) ||
          beamsRef.current.some((b) => b.active) ||
          gatesRef.current.some((g) => g.active) ||
          lancesRef.current.some((l) => l.active) ||
          bloomsRef.current.some((b) => b.active) ||
          shardsRef.current.some((s) => s.active) ||
          popupsRef.current.some((p) => p.active);

        // Throttle calm showcase frames to ~28fps to save CPU/battery
        if (st.interactiveMode === 'showcase' && !hasFx && !reduced && lastPaintTs > 0 && ts - lastPaintTs < 34) {
          if (!st.paused) animTime += dt;
          schedule();
          return;
        }
        lastPaintTs = ts;
        if (!reduced && !st.paused) animTime += dt;

        // Resize backing store if needed
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const sizeKey = `${lay.width}:${lay.height}:${dpr}`;
        if (cachedSizeKey !== sizeKey) {
          cachedSizeKey = sizeKey;
          canvas.width = Math.max(1, Math.floor(lay.width * dpr));
          canvas.height = Math.max(1, Math.floor(lay.height * dpr));
        }
        const gradKey = `${th.id}:${lay.size}:${lay.width}:${lay.height}`;
        if (cachedGradKey !== gradKey) {
          cachedGradKey = gradKey;
          faceGradCache.clear();
        }

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, lay.width, lay.height);

        // Advance per-cell timers
        if (!st.paused) {
          for (let i = 0; i < lay.cells.length; i++) {
            if (liftRef.current[i] > 0) liftRef.current[i] = Math.max(0, liftRef.current[i] - dt * 3.4);
            if (flashRef.current[i] > 0) flashRef.current[i] = Math.max(0, flashRef.current[i] - dt * 2.8);
            if (wrongRef.current[i] > 0) wrongRef.current[i] = Math.max(0, wrongRef.current[i] - dt * 2.9);
            if (dupRef.current[i] > 0) dupRef.current[i] = Math.max(0, dupRef.current[i] - dt * 3.0);
          }
          if (dealProgressRef.current < 1) {
            dealProgressRef.current = Math.min(1, dealProgressRef.current + dt * (reduced ? 10 : 2.3));
          }
        }

        const beatPulse = st.getBeatPulse();

        // 1. Cached dormant sockets + unified chassis rim
        const baseKey = `${th.id}:${lay.size}:${lay.width}:${lay.height}:${dpr}`;
        if (cachedBaseKey !== baseKey) {
          cachedBaseKey = baseKey;
          rebuildBaseLayer(lay, dpr, th);
        }
        ctx.drawImage(baseCanvas, 0, 0, lay.width, lay.height);

        // 2. Subtle combo-tier outer halo (when streak >= 2)
        if (st.interactiveMode === 'play' && combo.tier >= 1) {
          const auraR = Math.max(lay.width, lay.height) * 0.48;
          const auraKey = `caura:${th.id}:${combo.tier}`;
          let auraGrad = faceGradCache.get(auraKey);
          if (!auraGrad) {
            auraGrad = ctx.createRadialGradient(
              lay.centerX,
              lay.centerY,
              auraR * 0.2,
              lay.centerX,
              lay.centerY,
              auraR
            );
            auraGrad.addColorStop(0, `rgba(${combo.primaryRgb}, 0.16)`);
            auraGrad.addColorStop(0.6, `rgba(${combo.secondaryRgb}, 0.08)`);
            auraGrad.addColorStop(1, `rgba(${combo.secondaryRgb}, 0)`);
            faceGradCache.set(auraKey, auraGrad);
          }
          ctx.save();
          ctx.globalAlpha = reduced ? 0.65 : 0.65 + beatPulse * 0.22;
          ctx.fillStyle = auraGrad;
          ctx.beginPath();
          ctx.arc(lay.centerX, lay.centerY, auraR, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // 3. Permanent soft seam conduits glowing along the beat
        ctx.save();
        ctx.lineCap = 'round';
        for (let i = 0; i < lay.edges.length; i++) {
          const e = lay.edges[i];
          const isOuter = e.kind === 'outer';
          ctx.lineWidth = isOuter ? 1.8 : 1.1;
          const alpha = (isOuter ? 0.34 : 0.22) + (reduced ? 0 : beatPulse * 0.16);
          ctx.strokeStyle = `rgba(${ar.seamIdleRgb}, ${alpha.toFixed(2)})`;
          ctx.beginPath();
          ctx.moveTo(e.x1, e.y1);
          ctx.lineTo(e.x2, e.y2);
          ctx.stroke();
        }
        ctx.restore();

        // Determine active selection (at length 2, any unvisited neighbor of sel[1] can complete a turning path)
        const sel = selectedPathRef.current;

        // 4. Beveled hex tiles + bold crisp numerals
        for (let i = 0; i < lay.cells.length; i++) {
          const cell = lay.cells[i];
          const val = st.values[i];
          const selPos = sel.indexOf(i);
          const isSelected = selPos >= 0;
          const memberships = st.cellLinkIndices[i];
          const isSolved = memberships.length > 0;
          const isIntersection = memberships.length > 1;
          const isAim =
            st.interactiveMode === 'play' &&
            sel.length === 2 &&
            i !== sel[0] &&
            areCrossNeighbors(lay.size, sel[1], i);
          const isHint = st.hintPath?.[0] === i;
          const isFocused = st.focusedIndex === i;
          const lift = liftRef.current[i];
          const flash = flashRef.current[i];
          const wrong = wrongRef.current[i];
          const linkFaceVisible = isSolved && !isSelected && wrong <= 0.15;
          const dup = dupRef.current[i];

          // Staggered diagonal wave entrance when a fresh board is dealt
          let dealScale = 1;
          let dealAlpha = 1;
          if (dealProgressRef.current < 1 && !reduced) {
            const norm = (cell.cx / lay.width + cell.cy / lay.height) * 0.5;
            const localT = Math.max(0, Math.min(1, (dealProgressRef.current * 1.45 - norm * 0.45) * 1.6));
            dealScale = 0.62 + 0.38 * Math.sin((localT * Math.PI) / 2);
            dealAlpha = Math.max(0.15, localT);
          }

          const shakeX = wrong > 0 && !reduced ? Math.sin(wrong * Math.PI * 5) * 4.5 * wrong : 0;
          const scale =
            dealScale *
            (1 + (isSelected ? 0.035 : 0) + (reduced ? 0 : Math.sin(lift * Math.PI) * 0.065));

          // Choose distinct beveled palette from the active theme
          let fac: TileFacetPalette = ar.answer.base;
          let meniscus = ar.answer.meniscus;
          let textStroke = ar.answer.textStrokeIdle;
          if (wrong > 0.15) {
            fac = ar.answer.wrong;
            textStroke = ar.answer.textStrokeWrong;
          } else if (isSelected) {
            fac = ar.question.active;
            meniscus = ar.question.meniscus;
            textStroke = ar.question.textStroke;
          } else if (isSolved) {
            fac = st.solvedFacets[memberships[0]];
            meniscus = 'rgba(242, 249, 255, 0.13)';
            textStroke = '#071925';
          } else if (st.interactiveMode === 'showcase') {
            fac = i % 2 === 0 ? ar.answer.showcaseA : ar.answer.showcaseB;
          } else if (isAim) {
            fac = ar.answer.answerLow;
          }

          ctx.save();
          ctx.globalAlpha = dealAlpha;
          if (scale !== 1 || shakeX !== 0) {
            ctx.translate(cell.cx + shakeX, cell.cy);
            ctx.scale(scale, scale);
            ctx.translate(-cell.cx, -cell.cy);
          }

          const innerVerts = drawBeveledTile(
            cell.cx,
            cell.cy,
            cell.radius,
            cell.vertices,
            fac,
            `c${i}:${isSelected ? 's' : isSolved ? 'k' : wrong > 0.15 ? 'w' : isAim ? 'a' : 'b'}`
          );

          if (linkFaceVisible && isIntersection) {
            // Use hard colour boundaries, not blended hues, so every link
            // is still visible when the tile belongs to several equations.
            const key = `multi:${i}:${memberships.join(',')}`;
            let split = faceGradCache.get(key);
            if (!split) {
              const reach = cell.radius * 0.8;
              split = ctx.createLinearGradient(cell.cx - reach, cell.cy - reach * 0.32,
                cell.cx + reach, cell.cy + reach * 0.32);
              memberships.forEach((index, sector) => {
                const color = crossLinkColor(index, 35);
                split!.addColorStop(sector / memberships.length, color);
                split!.addColorStop((sector + 1) / memberships.length, color);
              });
              faceGradCache.set(key, split);
            }
            tracePoly(ctx, innerVerts);
            ctx.fillStyle = split;
            ctx.fill();
          }

          // A brief color wash travels along the newly completed equation.
          if (flash > 0.04) {
            tracePoly(ctx, innerVerts);
            ctx.fillStyle = '#ffffff';
            ctx.globalAlpha = dealAlpha * flash * 0.26;
            ctx.fill();
            ctx.globalAlpha = dealAlpha;
          }
          if (dup > 0.04) {
            tracePoly(ctx, innerVerts);
            ctx.fillStyle = ar.rippleDefault;
            ctx.globalAlpha = dealAlpha * dup * 0.25;
            ctx.fill();
            ctx.globalAlpha = dealAlpha;
          }

          const gleam = flash > 0 ? 1 - flash
            : st.interactiveMode === 'showcase'
              ? showcaseGleam(animTime, cell.cx / lay.width, cell.cy / lay.height)
              : 0;
          drawGlass(cell.cx, cell.cy, cell.radius, meniscus, reduced ? 0 : gleam, 0.9 + combo.tier * 0.15);

          // Inner facet border highlight
          tracePoly(ctx, innerVerts);
          if (isSelected) {
            ctx.lineWidth = 2.4;
            ctx.strokeStyle = ar.question.strokeActive;
          } else if (isSolved) {
            ctx.lineWidth = isIntersection ? 2.6 : 1.9;
            ctx.strokeStyle = isIntersection ? '#d9e7ef' : crossLinkColor(memberships[0], 70);
          } else if (isAim) {
            ctx.lineWidth = 1.9;
            ctx.setLineDash([5, 4]);
            ctx.strokeStyle = `rgba(${ar.answer.strokeAnswerRgb}, 0.58)`;
          } else if (isHint) {
            const hp = reduced ? 0.88 : 0.48 + 0.52 * Math.sin(animTime * 6.5);
            ctx.lineWidth = 2.8;
            ctx.strokeStyle = `rgba(${ar.answer.strokeAnswerRgb}, ${hp.toFixed(2)})`;
          } else if (isFocused) {
            ctx.lineWidth = 2.4;
            ctx.strokeStyle = ar.answer.focusRing;
          } else {
            ctx.lineWidth = 1.1;
            ctx.strokeStyle = ar.answer.strokeIdle;
          }
          ctx.stroke();
          ctx.setLineDash([]);

          // Tiny non-hue gem indicator near bottom apex for solved / intersecting tiles
          if (isSolved && !isSelected) {
            const gy = cell.cy + cell.radius * 0.56;
            const gr = isIntersection ? 4.2 : 2.8;
            ctx.save();
            ctx.translate(cell.cx, gy);
            ctx.rotate(Math.PI / 4);
            ctx.fillStyle = isIntersection ? '#ffffff' : crossLinkColor(memberships[0], 78);
            ctx.fillRect(-gr, -gr, gr * 2, gr * 2);
            ctx.restore();
          }

          // Record numeral transform so bold digits paint cleanly above etched rails, beams, and blooms
          let slot = labelBuf[i];
          if (!slot) {
            slot = { text: '', scale: 1, shakeX: 0, alpha: 1, stroke: textStroke };
            labelBuf[i] = slot;
          }
          slot.text = val !== undefined ? String(val) : '';
          slot.scale = scale;
          slot.shakeX = shakeX;
          slot.alpha = dealAlpha;
          slot.stroke = textStroke;

          ctx.restore();
        }

        // 5. Subtle permanent etched constellation bands across every solved cross on this board
        const drawEtchedBand = (
          i0: number,
          i1: number,
          i2: number,
          op: ConcreteOperation,
          bandAlpha: number
        ) => {
          const a = lay.cells[i0];
          const b = lay.cells[i1];
          const c = lay.cells[i2];
          if (!a || !b || !c) return;
          const railOffset = Math.max(8, lay.hexRadius * 0.34);

          ctx.save();
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          // Twin slim translucent mitered rails framing straight or turning solved chains
          for (const side of [-1, 1]) {
            traceOffsetPolyline(ctx, a.cx, a.cy, b.cx, b.cy, c.cx, c.cy, railOffset * side);
            ctx.lineWidth = 2.2;
            ctx.strokeStyle = ar.answer.checkStroke;
            ctx.globalAlpha = bandAlpha;
            ctx.stroke();
          }
          ctx.restore();

          // Compact etched midpoint sigils (+ and =) sitting right on the shared seams (away from numbers!)
          const badgeR = Math.max(8, Math.min(11.5, lay.hexRadius * 0.24));
          drawSigilBadge(
            ctx,
            (a.cx + b.cx) * 0.5,
            (a.cy + b.cy) * 0.5,
            badgeR,
            operationSymbol(op),
            ar.chassisChannelFill,
            ar.answer.checkStroke,
            ar.answer.checkStroke,
            Math.min(0.92, bandAlpha + 0.42)
          );
          drawSigilBadge(
            ctx,
            (b.cx + c.cx) * 0.5,
            (b.cy + c.cy) * 0.5,
            badgeR,
            '=',
            ar.chassisChannelFill,
            ar.answer.checkStroke,
            ar.answer.checkStroke,
            Math.min(0.92, bandAlpha + 0.42)
          );
        };

        if (st.interactiveMode === 'showcase' && st.showcaseLines) {
          for (const sl of st.showcaseLines) {
            drawEtchedBand(sl.indices[0], sl.indices[1], sl.indices[2], sl.op, 0.34);
          }
        } else {
          for (let i = 0; i < st.solvedLines.length; i++) {
            const sl = st.solvedLines[i];
            drawEtchedBand(sl.indices[0], sl.indices[1], sl.indices[2], sl.op, 0.32);
          }
        }

        // 5.5 Pulsing first-step hint guide (hintPath[0] -> hintPath[1], visible even over already-solved tiles)
        if (st.interactiveMode === 'play' && st.hintPath && sel.length === 0) {
          const h0 = lay.cells[st.hintPath[0]];
          const h1 = lay.cells[st.hintPath[1]];
          if (h0 && h1) {
            const pulse = reduced ? 0.88 : 0.52 + 0.48 * Math.sin(animTime * 6.2);
            ctx.save();
            ctx.lineCap = 'round';
            ctx.setLineDash([6, 6]);
            ctx.lineDashOffset = reduced ? 0 : -animTime * 28;
            ctx.lineWidth = 3.2;
            ctx.strokeStyle = `rgba(${ar.seamQuestionRgb}, ${(0.45 + pulse * 0.45).toFixed(2)})`;
            ctx.beginPath();
            ctx.moveTo(h0.cx, h0.cy);
            ctx.lineTo(h1.cx, h1.cy);
            ctx.stroke();
            ctx.setLineDash([]);

            // Bright pulsing ring on starting tile (h0)
            tracePoly(ctx, h0.vertices, 0.84 + (reduced ? 0 : (pulse - 0.5) * 0.04), h0.cx, h0.cy);
            ctx.lineWidth = 3.4;
            ctx.strokeStyle = `rgba(255, 255, 255, ${(0.55 + pulse * 0.42).toFixed(2)})`;
            ctx.stroke();

            // Soft dashed ring on next step tile (h1)
            ctx.setLineDash([5, 4]);
            tracePoly(ctx, h1.vertices, 0.82, h1.cx, h1.cy);
            ctx.lineWidth = 2.4;
            ctx.strokeStyle = `rgba(${ar.seamQuestionRgb}, ${(0.4 + pulse * 0.38).toFixed(2)})`;
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.restore();
          }
        }

        // 6. Active live drag link tether + midpoint badges
        if (st.interactiveMode === 'play' && sel.length > 0) {
          const pts = sel.map((idx) => lay.cells[idx]).filter(Boolean);
          if (pts.length > 0) {
            ctx.save();
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            // Outer soft halo stroke (no shadowBlur!)
            ctx.beginPath();
            ctx.moveTo(pts[0].cx, pts[0].cy);
            for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k].cx, pts[k].cy);
            if (draggingRef.current.active && draggingRef.current.pos && pts.length < 3) {
              ctx.lineTo(draggingRef.current.pos.x, draggingRef.current.pos.y);
            }
            ctx.lineWidth = Math.max(9, lay.hexRadius * 0.24);
            ctx.strokeStyle = `rgba(${ar.seamQuestionRgb}, 0.36)`;
            ctx.stroke();

            ctx.lineWidth = Math.max(4, lay.hexRadius * 0.1);
            ctx.strokeStyle = '#ffffff';
            ctx.stroke();
            ctx.restore();

            // Live midpoint operator badge between tile 0 & 1, and '=' between tile 1 & 2
            const liveOpSym = st.operation === 'mixed' ? '?' : operationSymbol(st.operation);
            const liveR = Math.max(10, Math.min(13.5, lay.hexRadius * 0.29));
            if (pts.length >= 2) {
              drawSigilBadge(
                ctx,
                (pts[0].cx + pts[1].cx) * 0.5,
                (pts[0].cy + pts[1].cy) * 0.5,
                liveR,
                liveOpSym,
                ar.question.active.faceMid,
                '#ffffff',
                '#ffffff',
                0.98
              );
            }
            if (pts.length === 3) {
              drawSigilBadge(
                ctx,
                (pts[1].cx + pts[2].cx) * 0.5,
                (pts[1].cy + pts[2].cy) * 0.5,
                liveR,
                '=',
                ar.question.active.faceMid,
                '#ffffff',
                '#ffffff',
                0.98
              );
            }
          }
        }

        // 7. Distinct Cross-Completion FX: Board Sweep (feathered diagonal prism gleam clipped strictly to the hive)
        const sw = sweepRef.current;
        if (sw.active) {
          if (!st.paused) sw.age += dt;
          const p = sw.age / sw.duration;
          if (p >= 1) {
            sw.active = false;
          } else {
            const ease = 1 - Math.pow(1 - p, 2);
            const slope = lay.height * 0.58;
            const bandW = lay.hexRadius * 2.4;
            const pos = -bandW + ease * (lay.width + slope + bandW);
            const pLen = Math.hypot(lay.height, slope) || 1;
            const gx = lay.height / pLen;
            const gy = slope / pLen;
            const scx = pos + bandW * 0.5 - slope * 0.5;
            const scy = lay.height * 0.5;
            const halfProj = bandW * 0.5 * gx;

            ctx.save();
            // Clip exclusively to the active hex tiles so the sweep never shows a hard box edge
            ctx.beginPath();
            for (let ci = 0; ci < lay.cells.length; ci++) {
              const vs = lay.cells[ci].vertices;
              ctx.moveTo(vs[0].x, vs[0].y);
              for (let vi = 1; vi < 6; vi++) ctx.lineTo(vs[vi].x, vs[vi].y);
              ctx.closePath();
            }
            ctx.clip();

            const grad = ctx.createLinearGradient(
              scx - gx * halfProj,
              scy - gy * halfProj,
              scx + gx * halfProj,
              scy + gy * halfProj
            );
            grad.addColorStop(0, 'rgba(255,255,255,0)');
            grad.addColorStop(0.28, sw.color);
            grad.addColorStop(0.5, '#ffffff');
            grad.addColorStop(0.72, sw.secondary);
            grad.addColorStop(1, 'rgba(255,255,255,0)');

            ctx.globalAlpha = Math.sin(p * Math.PI) * 0.42;
            ctx.beginPath();
            ctx.moveTo(pos, 0);
            ctx.lineTo(pos + bandW, 0);
            ctx.lineTo(pos + bandW - slope, lay.height);
            ctx.lineTo(pos - slope, lay.height);
            ctx.closePath();
            ctx.fillStyle = grad;
            ctx.fill();

            ctx.globalAlpha = Math.sin(p * Math.PI) * 0.52;
            ctx.lineWidth = 2;
            ctx.strokeStyle = '#ffffff';
            ctx.beginPath();
            ctx.moveTo(pos + bandW * 0.5, 0);
            ctx.lineTo(pos + bandW * 0.5 - slope, lay.height);
            ctx.stroke();
            ctx.restore();
          }
        }

        // 8. Perpendicular Directional Wavefront Gates (distinct per theme!)
        const gates = gatesRef.current;
        for (let i = 0; i < gates.length; i++) {
          const g = gates[i];
          if (!g.active) continue;
          if (!st.paused) g.age += dt;
          const t = g.age - g.delay;
          if (t < 0) continue;
          const p = t / g.duration;
          if (p >= 1) {
            g.active = false;
            continue;
          }
          const ease = 1 - Math.pow(1 - p, 2.6);
          const distNow = lay.hexRadius * 0.4 + ease * g.maxDist;
          const span = g.halfSpan * (0.86 + ease * 0.28);
          const alpha = Math.pow(1 - p, 1.35) * 0.92;
          const angle = Math.atan2(g.ay, g.ax);
          const cx = g.mx + g.nx * g.side * distNow;
          const cy = g.my + g.ny * g.side * distNow;

          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(angle);
          // Flip so local +Y always points outward along wave direction
          ctx.scale(1, g.side);
          ctx.globalAlpha = alpha;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';

          if (th.id === 'reef') {
            // Scalloped double tidal crest wave with bright foam lip
            const crestH = 12 + ease * 10;
            ctx.beginPath();
            ctx.moveTo(-span, 0);
            ctx.quadraticCurveTo(-span * 0.55, crestH, -span * 0.2, crestH * 0.42);
            ctx.quadraticCurveTo(0, crestH * 1.28, span * 0.2, crestH * 0.42);
            ctx.quadraticCurveTo(span * 0.55, crestH, span, 0);
            ctx.lineWidth = 6.5 * (1 - p * 0.45);
            ctx.strokeStyle = g.color;
            ctx.stroke();

            ctx.lineWidth = 2.4 * (1 - p * 0.35);
            ctx.strokeStyle = g.coreColor;
            ctx.stroke();
          } else if (th.id === 'ember') {
            // Heavy forged-brass bracket chevron slamming outward
            const tip = 14 + ease * 9;
            const wing = span * 0.88;
            ctx.beginPath();
            ctx.moveTo(-span, -6);
            ctx.lineTo(-wing, 2);
            ctx.lineTo(0, tip);
            ctx.lineTo(wing, 2);
            ctx.lineTo(span, -6);
            ctx.lineWidth = 7 * (1 - p * 0.45);
            ctx.strokeStyle = g.color;
            ctx.stroke();

            ctx.lineWidth = 2.5 * (1 - p * 0.35);
            ctx.strokeStyle = g.coreColor;
            ctx.stroke();

            // Corner forge ticks
            for (const sx of [-wing * 0.52, wing * 0.52]) {
              ctx.beginPath();
              ctx.moveTo(sx, 8);
              ctx.lineTo(sx, 16);
              ctx.lineWidth = 2;
              ctx.strokeStyle = g.color;
              ctx.stroke();
            }
          } else if (th.id === 'disco' || th.id === 'bloom') {
            const music = th.id === 'disco';
            ctx.beginPath();
            for (let i = -24; i <= 24; i++) {
              const x = span * i / 24;
              const y = Math.cos(i * .064) * (13 + Math.sin(i * (music ? .95 : .24) - p * 6) * 9);
              ctx.lineTo(x, y);
            }
            ctx.lineWidth = 6 * (1 - p * .4);
            ctx.strokeStyle = g.color;
            ctx.stroke();
            ctx.lineWidth = 2;
            ctx.strokeStyle = g.coreColor;
            ctx.stroke();
          } else {
            // Aurora: faceted crystalline diamond-chevron prism vane + dashed meridian
            const peak = 16 + ease * 10;
            ctx.beginPath();
            ctx.moveTo(-span, 0);
            ctx.lineTo(0, peak);
            ctx.lineTo(span, 0);
            ctx.lineTo(0, peak * 0.38);
            ctx.closePath();
            ctx.fillStyle = g.color;
            ctx.globalAlpha = alpha * 0.28;
            ctx.fill();
            ctx.globalAlpha = alpha;
            ctx.lineWidth = 3.2 * (1 - p * 0.4);
            ctx.strokeStyle = g.color;
            ctx.stroke();

            ctx.beginPath();
            ctx.setLineDash([5, 6]);
            ctx.moveTo(-span * 0.72, -8);
            ctx.lineTo(span * 0.72, -8);
            ctx.lineWidth = 1.6;
            ctx.strokeStyle = g.coreColor;
            ctx.stroke();
            ctx.setLineDash([]);
          }

          ctx.restore();
        }

        // 9. Twin-rail directional axial beam + bright midpoint sigil stamps
        const beams = beamsRef.current;
        for (let i = 0; i < beams.length; i++) {
          const b = beams[i];
          if (!b.active) continue;
          if (!st.paused) b.age += dt;
          const p = b.age / b.duration;
          if (p >= 1) {
            b.active = false;
            continue;
          }
          const headT = reduced ? 1 : Math.min(1, p / 0.26);
          const fade = p < 0.26 ? 1 : Math.pow(1 - (p - 0.26) / 0.74, 1.45);
          const inSeg2 = headT > 0.5;
          const t1 = Math.min(1, headT * 2);
          const t2 = Math.max(0, (headT - 0.5) * 2);
          const ex = inSeg2 ? b.x1 + (b.x2 - b.x1) * t2 : b.x0 + (b.x1 - b.x0) * t1;
          const ey = inSeg2 ? b.y1 + (b.y2 - b.y1) * t2 : b.y0 + (b.y1 - b.y0) * t1;
          const segDx = inSeg2 ? b.x2 - b.x1 : b.x1 - b.x0;
          const segDy = inSeg2 ? b.y2 - b.y1 : b.y1 - b.y0;
          const railGap = lay.hexRadius * (reduced ? 0.36 : 0.36 + (1 - fade) * 0.14);

          ctx.save();
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          // Broad translucent core wash along the 2-segment equation path
          ctx.globalAlpha = fade * 0.14;
          ctx.lineWidth = railGap * 2.0;
          ctx.strokeStyle = b.primary;
          ctx.beginPath();
          ctx.moveTo(b.x0, b.y0);
          if (inSeg2) ctx.lineTo(b.x1, b.y1);
          ctx.lineTo(ex, ey);
          ctx.stroke();

          // Parallel mitered twin rails framing the shoulders of the numerals around corners
          for (const side of [-1, 1]) {
            ctx.globalAlpha = fade * 0.92;
            ctx.lineWidth = 4.6 * fade + 1.4;
            ctx.strokeStyle = side === 1 ? b.primary : b.secondary;
            if (inSeg2) {
              traceOffsetPolyline(ctx, b.x0, b.y0, b.x1, b.y1, ex, ey, railGap * side);
            } else {
              const l1 = Math.hypot(segDx, segDy) || 1;
              const nx = -segDy / l1;
              const ny = segDx / l1;
              ctx.beginPath();
              ctx.moveTo(b.x0 + nx * railGap * side, b.y0 + ny * railGap * side);
              ctx.lineTo(ex + nx * railGap * side, ey + ny * railGap * side);
            }
            ctx.stroke();

            ctx.lineWidth = 1.6 * fade + 0.5;
            ctx.strokeStyle = '#ffffff';
            ctx.stroke();
          }

          // Bright leading diamond dart angled along the active segment while racing across
          if (headT < 0.99) {
            ctx.translate(ex, ey);
            ctx.rotate(Math.atan2(segDy, segDx));
            ctx.globalAlpha = 0.82;
            ctx.fillStyle = '#ffffff';
            drawFourPointStar(ctx, lay.hexRadius * 0.24);
            ctx.fill();
          }
          ctx.restore();

          // Pop-in midpoint sigils (+ / =) as the beam passes each seam
          const sigR = Math.max(12, Math.min(16, lay.hexRadius * 0.33));
          if (headT >= 0.25) {
            const pop1 = Math.min(1, (headT - 0.25) / 0.2);
            const scale1 = 0.7 + 0.42 * Math.sin((pop1 * Math.PI) / 2);
            drawSigilBadge(
              ctx,
              (b.x0 + b.x1) * 0.5,
              (b.y0 + b.y1) * 0.5,
              sigR * scale1,
              b.opSym,
              b.primary,
              '#ffffff',
              '#07121b',
              fade
            );
          }
          if (headT >= 0.7) {
            const pop2 = Math.min(1, (headT - 0.7) / 0.2);
            const scale2 = 0.7 + 0.42 * Math.sin((pop2 * Math.PI) / 2);
            drawSigilBadge(
              ctx,
              (b.x1 + b.x2) * 0.5,
              (b.y1 + b.y2) * 0.5,
              sigR * scale2,
              '=',
              b.secondary,
              '#ffffff',
              '#07121b',
              fade
            );
          }
        }

        // 10. Sharp Axial Lance Flares shooting off both ends
        const lances = lancesRef.current;
        for (let i = 0; i < lances.length; i++) {
          const l = lances[i];
          if (!l.active) continue;
          if (!st.paused) l.age += dt;
          const t = l.age - l.delay;
          if (t < 0) continue;
          const p = t / l.duration;
          if (p >= 1) {
            l.active = false;
            continue;
          }
          const ease = 1 - Math.pow(1 - p, 2.2);
          const alpha = Math.pow(1 - p, 1.3);
          const tipX = l.x + l.dx * (ease * l.travel);
          const tipY = l.y + l.dy * (ease * l.travel);
          const curLen = l.length * (1 - p * 0.55);
          const tailX = tipX - l.dx * curLen;
          const tailY = tipY - l.dy * curLen;

          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.lineCap = 'round';
          ctx.lineWidth = 6 * (1 - p * 0.6);
          ctx.strokeStyle = l.color;
          ctx.beginPath();
          ctx.moveTo(tailX, tailY);
          ctx.lineTo(tipX, tipY);
          ctx.stroke();

          ctx.lineWidth = 2.4 * (1 - p * 0.5);
          ctx.strokeStyle = l.coreColor;
          ctx.stroke();
          ctx.restore();
        }

        // 11. Sequential Axis-Locked Node Blooms & Intersection Super-Blooms
        const blooms = bloomsRef.current;
        for (let i = 0; i < blooms.length; i++) {
          const b = blooms[i];
          if (!b.active) continue;
          if (!st.paused) b.age += dt;
          const t = b.age - b.delay;
          if (t < 0) continue;
          const p = t / b.duration;
          if (p >= 1) {
            b.active = false;
            continue;
          }
          const ease = 1 - Math.pow(1 - p, 2.6);
          const r = b.startR + (b.endR - b.startR) * ease;
          const alpha = Math.pow(1 - p, 1.45);
          const rot = reduced ? 0 : ease * (b.isIntersection ? Math.PI * 0.75 : Math.PI * 0.45);
          if (b.isIntersection && !reduced) {
            drawHitFlare(ctx, b.x, b.y, lay.hexRadius, p, b.color);
          }

          ctx.save();
          ctx.translate(b.x, b.y);
          if (!reduced && th.id !== 'reef' && (b.isIntersection || b.delay === 0)) {
            drawImpactCrest(ctx, th.id, r, p);
          }
          ctx.rotate(rot);
          ctx.globalAlpha = alpha;
          ctx.lineCap = 'round';

          if (b.isIntersection) {
            // Bold 4-bar cross-hair lattice super-bloom
            const arm = r * 1.1;
            const inner = r * 0.48;
            ctx.lineWidth = 5 * (1 - p * 0.55);
            ctx.strokeStyle = b.color;
            for (let k = 0; k < 4; k++) {
              const a = (k * Math.PI) / 2;
              ctx.beginPath();
              ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
              ctx.lineTo(Math.cos(a) * arm, Math.sin(a) * arm);
              ctx.stroke();
            }
            ctx.lineWidth = 2.2;
            ctx.strokeStyle = '#ffffff';
            for (let k = 0; k < 4; k++) {
              const a = (k * Math.PI) / 2 + Math.PI / 4;
              ctx.beginPath();
              ctx.moveTo(Math.cos(a) * inner * 0.8, Math.sin(a) * inner * 0.8);
              ctx.lineTo(Math.cos(a) * arm * 0.72, Math.sin(a) * arm * 0.72);
              ctx.stroke();
            }
          } else if (th.id === 'reef') {
            // 3-petal nautilus arcs
            ctx.lineWidth = 3.2 * (1 - p * 0.45);
            ctx.strokeStyle = b.color;
            for (let k = 0; k < 3; k++) {
              const a0 = (k * Math.PI * 2) / 3;
              ctx.beginPath();
              ctx.arc(0, 0, r, a0, a0 + Math.PI * 0.42);
              ctx.stroke();
            }
          } else if (th.id === 'ember') {
            // Interlocking 4-bar forge stamp
            ctx.lineWidth = 3.4 * (1 - p * 0.45);
            ctx.strokeStyle = b.color;
            for (let k = 0; k < 4; k++) {
              const a = (k * Math.PI) / 2 + Math.PI / 4;
              ctx.beginPath();
              ctx.moveTo(Math.cos(a) * r * 0.55, Math.sin(a) * r * 0.55);
              ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
              ctx.stroke();
            }
          } else if (th.id === 'disco' || th.id === 'bloom') {
            traceStageRing(ctx, th.id === 'bloom', 0, 0, r, rot);
            ctx.strokeStyle = b.color;
            ctx.lineWidth = 3;
            ctx.stroke();
          } else {
            // Aurora: 6-point rotating constellation star-compass
            ctx.lineWidth = 2.6 * (1 - p * 0.45);
            ctx.strokeStyle = b.color;
            for (let k = 0; k < 6; k++) {
              const a = (k * Math.PI) / 3;
              ctx.beginPath();
              ctx.moveTo(Math.cos(a) * r * 0.58, Math.sin(a) * r * 0.58);
              ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
              ctx.stroke();
            }
          }

          ctx.restore();
        }

        // 11.5 Bold crisp tile numerals rendered cleanly above etched rails, sweep, beams, and blooms
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        for (let i = 0; i < lay.cells.length; i++) {
          const slot = labelBuf[i];
          if (!slot || !slot.text) continue;
          const cell = lay.cells[i];
          const digits = slot.text.length;
          const fontSize = Math.round(
            cell.radius * (digits >= 3 ? 0.5 : digits === 2 ? 0.64 : 0.76)
          );
          ctx.save();
          ctx.globalAlpha = slot.alpha;
          if (slot.scale !== 1 || slot.shakeX !== 0) {
            ctx.translate(cell.cx + slot.shakeX, cell.cy);
            ctx.scale(slot.scale, slot.scale);
            ctx.translate(-cell.cx, -cell.cy);
          }
          ctx.font = `900 ${fontSize}px ${FONT_STACK}`;
          ctx.lineWidth = Math.max(3.6, fontSize * 0.18);
          ctx.strokeStyle = slot.stroke;
          ctx.strokeText(slot.text, cell.cx, cell.cy + 1);
          ctx.fillStyle = '#ffffff';
          ctx.fillText(slot.text, cell.cx, cell.cy + 1);
          ctx.restore();
        }

        // 12. Orthogonal Pooled Shards
        const shards = shardsRef.current;
        const mask = (th.id === 'disco' || th.id === 'bloom') && shards.some(s => s.active);
        if (mask) {
          ctx.save();
          protectDigits(ctx, lay, lay.cells);
        }
        for (let i = 0; i < shards.length; i++) {
          const s = shards[i];
          if (!s.active) continue;
          if (!st.paused) {
            s.age += dt;
            s.vy += s.gravity * dt;
            const d = Math.pow(s.drag, dt * 60);
            s.vx *= d;
            s.vy *= d;
            s.x += s.vx * dt;
            s.y += s.vy * dt;
            if (s.wobble !== 0) {
              s.x += Math.sin(s.age * 7 + s.wobble) * 18 * dt;
            }
            s.rot += s.vrot * dt;
          }
          const p = s.age / s.life;
          if (p >= 1) {
            s.active = false;
            continue;
          }
          const alpha = p < 0.14 ? p / 0.14 : Math.pow(1 - (p - 0.14) / 0.86, 1.4);
          const sz = s.size * (1 - p * 0.35);

          ctx.save();
          ctx.translate(s.x, s.y);
          ctx.globalAlpha = alpha;
          if (s.kind === 'disco' || s.kind === 'bloom') {
            drawThemeMote(ctx, s.kind, sz, s.rot + s.age * 6);
            ctx.restore();
            continue;
          }
          if (s.kind === 'ember' || s.kind === 'star4') {
            drawThemeMote(ctx, s.kind === 'ember' ? 'ember' : 'aurora', sz, s.rot + s.age * 9);
            ctx.restore();
            continue;
          }
          ctx.rotate(s.rot);
          if (s.kind === 'bubble') {
            ctx.beginPath();
            ctx.arc(0, 0, sz, 0, Math.PI * 2);
            ctx.lineWidth = 1.6;
            ctx.strokeStyle = s.color;
            ctx.stroke();
            ctx.fillStyle = '#ffffff';
            ctx.globalAlpha = alpha * 0.65;
            ctx.beginPath();
            ctx.arc(-sz * 0.32, -sz * 0.32, sz * 0.28, 0, Math.PI * 2);
            ctx.fill();
          } else if (s.kind === 'droplet') {
            ctx.beginPath();
            ctx.moveTo(sz * 1.4, 0);
            ctx.quadraticCurveTo(0, sz * 0.85, -sz, 0);
            ctx.quadraticCurveTo(0, -sz * 0.85, sz * 1.4, 0);
            ctx.fillStyle = s.color;
            ctx.fill();
          } else if (s.kind === 'anvil') {
            ctx.lineCap = 'round';
            ctx.lineWidth = 2.6;
            ctx.strokeStyle = s.color;
            ctx.beginPath();
            ctx.moveTo(-sz * 1.7, 0);
            ctx.lineTo(sz * 1.7, 0);
            ctx.stroke();
          } else if (s.kind === 'chip') {
            ctx.beginPath();
            ctx.moveTo(0, -sz);
            ctx.lineTo(sz * 0.72, 0);
            ctx.lineTo(0, sz);
            ctx.lineTo(-sz * 0.72, 0);
            ctx.closePath();
            ctx.fillStyle = s.color;
            ctx.fill();
          } else if (s.kind === 'prism') {
            ctx.lineWidth = 1.8;
            ctx.lineCap = 'round';
            ctx.strokeStyle = s.color;
            drawFrostPrism(ctx, sz * 1.15);
          }
          ctx.restore();
        }

        if (mask) ctx.restore();

        // 13. Equation Stamp & Board Clear Popups
        const popups = popupsRef.current;
        for (let i = 0; i < popups.length; i++) {
          const pop = popups[i];
          if (!pop.active) continue;
          if (!st.paused) pop.age += dt;
          const t = pop.age - pop.delay;
          if (t < 0) continue;
          const p = t / pop.duration;
          if (p >= 1) {
            pop.active = false;
            continue;
          }
          const enter = Math.min(1, p / 0.1);
          const scale = reduced ? 1 : 0.8 + 0.28 * Math.sin((enter * Math.PI) / 2);
          const alpha = p < 0.08 ? 0.58 + 0.42 * (p / 0.08) : p > 0.72 ? 1 - (p - 0.72) / 0.28 : 1;
          const y = Math.max(pop.fontSize * 0.75, pop.y - (reduced ? 8 : Math.pow(p, 0.75) * pop.risePx));

          ctx.save();
          ctx.translate(pop.x, y);
          ctx.scale(scale, scale);
          ctx.globalAlpha = Math.max(0, alpha);
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.lineJoin = 'round';

          ctx.font = `900 ${pop.fontSize}px ${FONT_STACK}`;
          ctx.lineWidth = pop.isBanner ? 7.5 : 6.5;
          ctx.strokeStyle = ar.popupStroke;
          ctx.strokeText(pop.primary, 0, 0);
          ctx.fillStyle = pop.primaryColor;
          ctx.fillText(pop.primary, 0, 0);

          if (pop.secondary) {
            const subSize = Math.round(pop.fontSize * (pop.isBanner ? 0.48 : 0.56));
            ctx.font = `900 ${subSize}px ${FONT_STACK}`;
            ctx.lineWidth = 4;
            ctx.strokeStyle = ar.popupSubStroke;
            ctx.strokeText(pop.secondary, 0, pop.fontSize * 0.68);
            ctx.fillStyle = pop.secondaryColor;
            ctx.fillText(pop.secondary, 0, pop.fontSize * 0.68);
          }
          ctx.restore();
        }

        // Continue animation loop when active or animated
        let hasCellAnim = false;
        for (let i = 0; i < lay.cells.length; i++) {
          if (
            liftRef.current[i] > 0 ||
            flashRef.current[i] > 0 ||
            wrongRef.current[i] > 0 ||
            dupRef.current[i] > 0
          ) {
            hasCellAnim = true;
            break;
          }
        }
        const stillRunning = !st.paused && (!reduced || hasFx || hasCellAnim);
        if (stillRunning) {
          schedule();
        }
      };

      schedule();
      return () => {
        if (rafId) window.cancelAnimationFrame(rafId);
      };
    }, []);

    return (
      <div
        ref={containerRef}
        data-testid={interactiveMode === 'play' ? 'cross-arena' : 'cross-showcase-arena'}
        data-board-id={boardId}
        data-size={size}
        data-theme={theme}
        data-solved-count={solvedLines.length}
        data-solved-tiles={solvedCellSet.size}
        data-target-count={targetCount}
        data-selection={selectedPath.join(',')}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => finishPointer(e, false)}
        onPointerCancel={(e) => finishPointer(e, true)}
        className={`relative select-none ${
          interactiveMode === 'play' ? 'touch-none cursor-grab active:cursor-grabbing' : 'pointer-events-none'
        } ${className}`}
        role={interactiveMode === 'play' ? 'application' : undefined}
        aria-label={
          interactiveMode === 'play'
            ? 'Cross Link honeycomb board. Drag across three touching tiles to make an equation. Turns allowed.'
            : undefined
        }
      >
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="absolute inset-0 w-full h-full pointer-events-none"
        />

        {/* Keyboard-accessible hex tile controls matching exact Canvas2D geometry */}
        {interactiveMode === 'play' &&
          layout.cells.map((cell) => {
            const val = values[cell.index];
            const isSelected = selectedPath.includes(cell.index);
            const isSolved = solvedCellSet.has(cell.index);
            const left = cell.cx - layout.hexWidth / 2;
            const top = cell.cy - layout.hexHeight / 2;
            return (
              <button
                key={cell.index}
                type="button"
                data-cross-cell={cell.index}
                data-value={val}
                data-q={cell.q}
                data-r={cell.r}
                data-solved={isSolved ? 'true' : 'false'}
                data-selected={isSelected ? 'true' : 'false'}
                disabled={disabled}
                onFocus={() => setFocusedIndex(cell.index)}
                onBlur={() => setFocusedIndex((prev) => (prev === cell.index ? null : prev))}
                onClick={() => handleKeyboardSelect(cell.index)}
                aria-label={`Tile ${val}${isSelected ? ', selected' : ''}${isSolved ? ', solved' : ''}`}
                aria-pressed={isSelected}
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

CrossNumberArena.displayName = 'CrossNumberArena';
