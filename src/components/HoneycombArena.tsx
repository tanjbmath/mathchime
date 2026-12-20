import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { POINTY_HEX_CLIP_PATH, buildHexClusterLayout } from '../game/hex';
import { drawImpactCrest, drawThemeMote, protectDigits, traceStageRing } from './themeImpact';
import { createTileGlass, drawHitFlare, showcaseGleam } from './tileGlass';
import { getComboTier } from '../game/rules';
import { getTheme, type SparkShape, type ThemeDefinition } from '../game/themes';
import {
  DEFAULT_THEME_ID,
  type CellCount,
  type HexPoint,
  type PhraseOutcome,
  type ThemeId,
} from '../game/types';

export interface TapEffectOptions {
  streak?: number;
  prevStreak?: number;
  points?: number;
  tierUp?: boolean;
  milestone?: boolean;
}

export interface HoneycombArenaHandle {
  triggerTap: (
    cellIndex: number,
    kind: 'correct' | 'wrong' | 'early' | 'idle',
    opts?: TapEffectOptions
  ) => void;
  triggerComboBreak: (prevStreak: number) => void;
  resetChain: () => void;
  triggerRevealWave: () => void;
  triggerBeatPulse: (beatNum: number) => void;
  triggerThemePulse: () => void;
}

interface HoneycombArenaProps {
  cellCount: CellCount;
  choices: number[] | null; // null when hidden (beats 1-2, count-in, or title showcase)
  decorativeLabels?: string[]; // optional subtle symbols on title screen
  includeQuestionSlots?: boolean;
  questionSlots?: readonly [string | null, string | null, string | null];
  questionActiveSlot?: number | null; // 0, 1, or 2 highlighted right on its reveal beat
  questionMode?: 'question' | 'countin' | 'showcase';
  questionKey?: string | number;
  isAnswerWindow: boolean; // true during beats 4 and 5 (when awaiting tap)
  outcome: PhraseOutcome;
  tappedIndex: number | null;
  revealCorrectIndex: number | null; // only populated AFTER wrong tap or miss
  streak?: number;
  theme?: ThemeId;
  disabled?: boolean;
  paused?: boolean;
  interactiveMode: 'play' | 'showcase';
  reducedMotion: boolean;
  /** Returns 0..1 continuous beat decay pulse (1 right on beat, 0 at end). */
  getBeatPulse: () => number;
  /** Returns current phrase beat float 0..5 for equal beat 4/5 pulsing & seam flow. */
  getBeatFloat: () => number;
  onCellTap: (cellIndex: number) => void;
  className?: string;
}

interface Ripple {
  active: boolean;
  cx: number;
  cy: number;
  age: number;
  duration: number;
  maxRadius: number;
  color: string;
}

interface Spark {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  drag: number;
  wobblePhase: number;
  rot: number;
  vrot: number;
  age: number;
  life: number;
  size: number;
  color: string;
  shape: SparkShape;
}

interface HexShockwave {
  hit: boolean;
  active: boolean;
  cx: number;
  cy: number;
  startR: number;
  endR: number;
  age: number;
  delay: number;
  duration: number;
  lineWidth: number;
  color: string;
  coreColor: string;
  rotation: number;
}

interface ChainArc {
  active: boolean;
  x0: number;
  y0: number;
  cx: number;
  cy: number;
  x1: number;
  y1: number;
  age: number;
  duration: number;
  color: string;
  coreColor: string;
  width: number;
  seed: number;
}

interface FloatingPopup {
  active: boolean;
  x: number;
  y: number;
  age: number;
  duration: number;
  primaryText: string;
  secondaryText: string;
  primaryColor: string;
  secondaryColor: string;
  fontSize: number;
  risePx: number;
  isBanner: boolean;
}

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

/**
 * Connected bioluminescent sea-glass hex cluster rendered in Canvas2D with
 * beveled aquamarine tiles, recessed dormant outer sockets, animated seafoam
 * and warm pearl-gold seam conduits, tactile spring squash, traveling neighbor
 * ripples, and zero-GC sparks. Overlaid with hex-clipped native <button>
 * elements for exact hit testing, zero-delay touch input, and accessibility.
 */
export const HoneycombArena = forwardRef<HoneycombArenaHandle, HoneycombArenaProps>(
  (
    {
      cellCount,
      choices,
      includeQuestionSlots = false,
      questionSlots = [null, null, null],
      questionActiveSlot = null,
      questionMode = 'question',
      questionKey = '',
      isAnswerWindow,
      outcome,
      tappedIndex,
      revealCorrectIndex,
      streak = 0,
      theme = DEFAULT_THEME_ID,
      disabled = false,
      paused = false,
      interactiveMode,
      reducedMotion,
      getBeatPulse,
      getBeatFloat,
      onCellTap,
      className = '',
    },
    ref
  ) => {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const [size, setSize] = useState({ width: 340, height: 340 });
    const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
    const [focusedIndex, setFocusedIndex] = useState<number | null>(null);
    const [showKeyHints, setShowKeyHints] = useState(false);

    // Detect fine pointer (desktop) so tiny keyboard hints 1–7 don't clutter phone touchscreens
    useEffect(() => {
      try {
        const mq = window.matchMedia('(hover: hover) and (pointer: fine)');
        const update = () => setShowKeyHints(mq.matches);
        update();
        mq.addEventListener?.('change', update);
        return () => mq.removeEventListener?.('change', update);
      } catch {
        return undefined;
      }
    }, []);

    // Live container measurement via ResizeObserver
    useEffect(() => {
      const el = containerRef.current;
      if (!el) return;
      const update = () => {
        const rect = el.getBoundingClientRect();
        const w = Math.max(200, Math.floor(rect.width));
        const h = Math.max(200, Math.floor(rect.height));
        setSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
      };
      update();
      const ro = new ResizeObserver(update);
      ro.observe(el);
      return () => ro.disconnect();
    }, []);

    const layout = useMemo(
      () =>
        buildHexClusterLayout(
          cellCount,
          size.width,
          size.height,
          size.width < 340 ? 6 : 12,
          includeQuestionSlots,
          interactiveMode === 'showcase'
        ),
      [cellCount, size.width, size.height, includeQuestionSlots, interactiveMode]
    );

    // Mutable animation refs so 60fps loop never triggers React re-renders
    const stateRef = useRef({
      layout,
      choices,
      questionSlots,
      questionActiveSlot,
      questionMode,
      isAnswerWindow,
      outcome,
      tappedIndex,
      revealCorrectIndex,
      streak,
      theme,
      interactiveMode,
      reducedMotion,
      paused,
      hoveredIndex,
      focusedIndex,
      showKeyHints,
      getBeatPulse,
      getBeatFloat,
    });
    stateRef.current = {
      layout,
      choices,
      questionSlots,
      questionActiveSlot,
      questionMode,
      isAnswerWindow,
      outcome,
      tappedIndex,
      revealCorrectIndex,
      streak,
      theme,
      interactiveMode,
      reducedMotion,
      paused,
      hoveredIndex,
      focusedIndex,
      showKeyHints,
      getBeatPulse,
      getBeatFloat,
    };

    const squashRef = useRef<Float32Array>(new Float32Array(7));
    const squashVelRef = useRef<Float32Array>(new Float32Array(7));
    const shakeRef = useRef<Float32Array>(new Float32Array(7));
    const qPopRef = useRef<Float32Array>(new Float32Array([1, 1, 1]));
    const prevQSlotsRef = useRef<[string | null, string | null, string | null]>([null, null, null]);
    const prevQKeyRef = useRef<string | number>(questionKey);
    const popInRef = useRef<number>(1);
    const beatBumpRef = useRef<number>(0);
    const boardKickRef = useRef<number>(0);
    const lastCorrectCellRef = useRef<{ index: number; cx: number; cy: number } | null>(null);

    // Fixed-capacity ripple, spark, shockwave, arc, and popup pools (zero GC during play)
    const ripplesRef = useRef<Ripple[]>(
      Array.from({ length: 10 }, () => ({
        active: false,
        cx: 0,
        cy: 0,
        age: 0,
        duration: 0.55,
        maxRadius: 260,
        color: '#6fffe9',
      }))
    );
    const rippleCursorRef = useRef(0);

    const sparksRef = useRef<Spark[]>(
      Array.from({ length: 96 }, () => ({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        gravity: 0,
        drag: 3.8,
        wobblePhase: 0,
        rot: 0,
        vrot: 0,
        age: 0,
        life: 0.45,
        size: 3,
        color: '#ffd86b',
        shape: 'diamond' as SparkShape,
      }))
    );
    const sparkCursorRef = useRef(0);

    const shockwavesRef = useRef<HexShockwave[]>(
      Array.from({ length: 12 }, () => ({
        active: false,
        cx: 0,
        cy: 0,
        startR: 30,
        hit: false,
        endR: 120,
        age: 0,
        delay: 0,
        duration: 0.52,
        lineWidth: 3.5,
        color: '#ffd86b',
        coreColor: '#ffffff',
        rotation: 0,
      }))
    );
    const shockwaveCursorRef = useRef(0);

    const arcsRef = useRef<ChainArc[]>(
      Array.from({ length: 8 }, () => ({
        active: false,
        x0: 0,
        y0: 0,
        cx: 0,
        cy: 0,
        x1: 0,
        y1: 0,
        age: 0,
        duration: 0.58,
        color: '#ffd86b',
        coreColor: '#ffffff',
        width: 4,
        seed: 0,
      }))
    );
    const arcCursorRef = useRef(0);

    const popupsRef = useRef<FloatingPopup[]>(
      Array.from({ length: 6 }, () => ({
        active: false,
        x: 0,
        y: 0,
        age: 0,
        duration: 0.88,
        primaryText: '',
        secondaryText: '',
        primaryColor: '#ffd86b',
        secondaryColor: '#ffffff',
        fontSize: 22,
        risePx: 42,
        isBanner: false,
      }))
    );
    const popupCursorRef = useRef(0);

    const spawnRipple = (cx: number, cy: number, color: string, duration = 0.58) => {
      if (stateRef.current.reducedMotion) return;
      const pool = ripplesRef.current;
      const r = pool[rippleCursorRef.current % pool.length];
      rippleCursorRef.current++;
      r.active = true;
      r.cx = cx;
      r.cy = cy;
      r.age = 0;
      r.duration = duration;
      r.maxRadius = Math.max(stateRef.current.layout.width, stateRef.current.layout.height) * 0.96;
      r.color = color;
    };

    const spawnShockwave = (
      cx: number,
      cy: number,
      startR: number,
      endR: number,
      color: string,
      opts?: { duration?: number; delay?: number; lineWidth?: number; rotation?: number; hit?: boolean }
    ) => {
      if (stateRef.current.reducedMotion) return;
      const pool = shockwavesRef.current;
      const sw = pool[shockwaveCursorRef.current % pool.length];
      shockwaveCursorRef.current++;
      sw.active = true;
      sw.cx = cx;
      sw.cy = cy;
      sw.hit = opts?.hit ?? false;
      sw.startR = startR;
      sw.endR = endR;
      sw.age = 0;
      sw.delay = opts?.delay ?? 0;
      sw.duration = opts?.duration ?? 0.52;
      sw.lineWidth = opts?.lineWidth ?? 3.6;
      sw.color = color;
      sw.coreColor = '#fffdf6';
      sw.rotation = opts?.rotation ?? 0;
    };

    const spawnArc = (
      x0: number,
      y0: number,
      x1: number,
      y1: number,
      color: string,
      opts?: { bend?: number; duration?: number; width?: number }
    ) => {
      const pool = arcsRef.current;
      const arc = pool[arcCursorRef.current % pool.length];
      arcCursorRef.current++;
      const mx = (x0 + x1) * 0.5;
      const my = (y0 + y1) * 0.5;
      const dx = x1 - x0;
      const dy = y1 - y0;
      const dist = Math.hypot(dx, dy) || 1;
      const nx = -dy / dist;
      const ny = dx / dist;
      const bend = opts?.bend ?? Math.min(54, Math.max(20, dist * 0.28)) * (Math.random() < 0.5 ? 1 : -1);
      arc.active = true;
      arc.x0 = x0;
      arc.y0 = y0;
      arc.cx = mx + nx * bend;
      arc.cy = my + ny * bend;
      arc.x1 = x1;
      arc.y1 = y1;
      arc.age = 0;
      arc.duration = stateRef.current.reducedMotion ? 0.42 : (opts?.duration ?? 0.62);
      arc.color = color;
      arc.coreColor = '#ffffff';
      arc.width = opts?.width ?? 4.0;
      arc.seed = arcCursorRef.current * 13.7;
    };

    const spawnPopup = (params: Omit<FloatingPopup, 'active' | 'age'>) => {
      const lay = stateRef.current.layout;
      const pool = popupsRef.current;
      const p = pool[popupCursorRef.current % pool.length];
      popupCursorRef.current++;
      const marginX = params.isBanner ? 104 : 56;
      const marginTop = params.isBanner ? 20 : 24;
      const effectiveRise = stateRef.current.reducedMotion ? 0 : params.risePx;
      p.active = true;
      p.age = 0;
      p.x = Math.max(marginX, Math.min(lay.width - marginX, params.x));
      p.y = Math.max(marginTop + effectiveRise, Math.min(lay.height - 34, params.y));
      p.duration = stateRef.current.reducedMotion ? Math.min(0.75, params.duration) : params.duration;
      p.primaryText = params.primaryText;
      p.secondaryText = params.secondaryText;
      p.primaryColor = params.primaryColor;
      p.secondaryColor = params.secondaryColor;
      p.fontSize = params.fontSize;
      p.risePx = effectiveRise;
      p.isBanner = params.isBanner;
    };

    const spawnSparks = (
      cx: number,
      cy: number,
      count: number,
      palette: readonly string[],
      opts?: {
        speedMin?: number;
        speedMax?: number;
        shapes?: readonly SparkShape[];
        gravity?: number;
        sizeScale?: number;
        spawnRadius?: number;
        lifeScale?: number;
      }
    ) => {
      if (stateRef.current.reducedMotion) return;
      const pool = sparksRef.current;
      const shapes = opts?.shapes ?? (['diamond', 'bubble'] as const);
      const speedMin = opts?.speedMin ?? 75;
      const speedMax = opts?.speedMax ?? 195;
      const sizeScale = opts?.sizeScale ?? 1;
      const lifeScale = opts?.lifeScale ?? 1;
      for (let i = 0; i < count; i++) {
        const s = pool[sparkCursorRef.current % pool.length];
        sparkCursorRef.current++;
        const shape = shapes[i % shapes.length];
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.42;
        const speed =
          shape === 'streak'
            ? speedMax * (0.95 + Math.random() * 0.45)
            : shape === 'bubble'
              ? speedMin * (0.45 + Math.random() * 0.65)
              : shape === 'ember'
                ? speedMin * (0.42 + Math.random() * 0.68)
                : shape === 'petal'
                  ? speedMin * (0.55 + Math.random() * 0.65)
                  : speedMin + Math.random() * (speedMax - speedMin);
        s.active = true;
        const spawnRadius = (opts?.spawnRadius ?? 10) + Math.random() * 8;
        s.x = cx + Math.cos(angle) * spawnRadius;
        s.y = cy + Math.sin(angle) * spawnRadius;
        s.vx = Math.cos(angle) * speed;
        s.vy =
          Math.sin(angle) * speed +
          (shape === 'bubble' ? -35 : shape === 'ember' ? -42 : 0);
        s.gravity =
          opts?.gravity ??
          (shape === 'bubble'
            ? -92
            : shape === 'ember'
              ? -125
              : shape === 'petal'
                ? 20
                : 18);
        s.drag =
          shape === 'bubble'
            ? 2.4
            : shape === 'ember'
              ? 2.2
              : shape === 'petal'
                ? 4.6
                : shape === 'streak'
                  ? 2.8
                  : 3.9;
        s.wobblePhase = Math.random() * Math.PI * 2;
        s.rot = angle;
        s.vrot = (Math.random() - 0.5) * (shape === 'petal' ? 4.2 : 7);
        s.age = 0;
        s.life =
          (shape === 'bubble'
            ? 0.48 + Math.random() * 0.34
            : shape === 'ember'
              ? 0.42 + Math.random() * 0.3
              : shape === 'petal'
                ? 0.55 + Math.random() * 0.37
                : shape === 'star'
                  ? 0.38 + Math.random() * 0.28
                  : 0.28 + Math.random() * 0.24) * lifeScale;
        s.size =
          (shape === 'bubble'
            ? 3.2 + Math.random() * 3.0
            : shape === 'ember'
              ? 3.4 + Math.random() * 2.8
              : shape === 'petal'
                ? 4.0 + Math.random() * 3.0
                : shape === 'star'
                  ? 4.0 + Math.random() * 3.2
                  : shape === 'streak'
                    ? 5.5 + Math.random() * 4.5
                    : 2.5 + Math.random() * 2.6) * sizeScale;
        s.color = palette[i % palette.length];
        s.shape = shape;
      }
    };

    const spawnComboBreakBurst = (cx: number, cy: number, prevStreak: number) => {
      if (prevStreak < 2) return;
      const th = getTheme(stateRef.current.theme);
      spawnRipple(cx, cy, th.arena.breakColor, 0.48);
      spawnShockwave(cx, cy, stateRef.current.layout.hexRadius * 1.45, stateRef.current.layout.hexRadius * 0.55, th.arena.breakColor, {
        duration: 0.42,
        lineWidth: 2.8,
      });
      spawnSparks(cx, cy, Math.min(20, 10 + prevStreak), th.arena.breakSparkPalette, {
        speedMin: 40,
        speedMax: 120,
        shapes: th.fx.breakShapes,
        gravity: 120,
        lifeScale: 1.05,
      });
    };

    useImperativeHandle(ref, () => ({
      triggerTap(cellIndex, kind, opts) {
        const lay = stateRef.current.layout;
        const th = getTheme(stateRef.current.theme);
        const cell = lay.cells[cellIndex];
        if (!cell) return;

        if (kind === 'correct') {
          const nextStreak = opts?.streak ?? Math.max(1, stateRef.current.streak);
          const tierInfo = getComboTier(nextStreak, th.id);
          const tier = tierInfo.tier;
          const isTierUp = Boolean(opts?.tierUp);
          const isMilestone = Boolean(opts?.milestone);
          const points = opts?.points;

          squashRef.current[cellIndex] = 1.0 + tier * 0.08;
          squashVelRef.current[cellIndex] = -4.6 - tier * 0.4;
          if (!stateRef.current.reducedMotion && tier >= 1) {
            boardKickRef.current = Math.max(
              boardKickRef.current,
              isTierUp ? 1.0 : 0.45 + tier * 0.14
            );
          }

          // Primary + cascading combo ripples
          spawnRipple(cell.cx, cell.cy, tierInfo.primary, 0.62 + tier * 0.04);
          if (tier >= 2) {
            spawnRipple(cell.cx, cell.cy, tierInfo.secondary, 0.78);
          }

          // Crisp expanding hex shockwave(s) centered on tapped tile
          const r0 = cell.radius * 0.92;
          spawnShockwave(cell.cx, cell.cy, r0, cell.radius * (2.2 + tier * 0.32), tierInfo.primary, {
            hit: true,
            duration: 0.48 + tier * 0.04,
            lineWidth: 3.4 + tier * 0.55,
          });
          if (tier >= 1) {
            spawnShockwave(cell.cx, cell.cy, r0 * 0.96, cell.radius * (2.7 + tier * 0.35), tierInfo.secondary, {
              delay: 0.085,
              duration: 0.54 + tier * 0.04,
              lineWidth: 2.6 + tier * 0.4,
            });
          }
          if (isTierUp || tier >= 3) {
            spawnShockwave(
              lay.width * 0.5,
              lay.height * 0.52,
              lay.hexRadius * 1.4,
              Math.max(lay.width, lay.height) * 0.56,
              tier >= 4 ? tierInfo.tertiary : tierInfo.primary,
              {
                delay: 0.05,
                duration: 0.68,
                lineWidth: isTierUp ? 4.2 : 2.8,
              }
            );
          }

          // Luminous chain-link energy arcs on streak >= 2
          const prevCell = lastCorrectCellRef.current;
          const qCenter = lay.questionCells[1] ?? null;
          if (nextStreak >= 2) {
            if (prevCell && prevCell.index !== cellIndex) {
              // Ensure previous point still tracks current cell center if viewport resized
              const livePrev = lay.cells[prevCell.index] ?? prevCell;
              spawnArc(livePrev.cx, livePrev.cy, cell.cx, cell.cy, tierInfo.primary, {
                width: 3.8 + tier * 0.65,
                duration: 0.64,
              });
            } else if (qCenter) {
              // Same tile tapped twice in a row: sweep arc down from center question tile
              spawnArc(qCenter.cx, qCenter.cy, cell.cx, cell.cy, tierInfo.primary, {
                bend: 48,
                width: 3.8 + tier * 0.6,
                duration: 0.64,
              });
            }
            // Paired resonance arc from question crown on Current (4+) & above
            if (nextStreak >= 4 && qCenter && (!prevCell || prevCell.index !== cellIndex)) {
              spawnArc(qCenter.cx, qCenter.cy, cell.cx, cell.cy, tierInfo.secondary, {
                bend: (cell.cx >= qCenter.cx ? -1 : 1) * 38,
                width: 3.2 + tier * 0.45,
                duration: 0.58,
              });
            }
          }
          lastCorrectCellRef.current = { index: cellIndex, cx: cell.cx, cy: cell.cy };

          // Escalating multi-shape particles tailored to the active theme
          const palette: readonly string[] =
            tier === 0
              ? th.arena.tier0SparkPalette
              : [tierInfo.primary, tierInfo.secondary, tierInfo.tertiary, '#ffffff'];
          const count = isTierUp ? 42 + tier * 4 : 16 + tier * 8;
          const shapes: readonly SparkShape[] =
            tier === 0
              ? th.fx.shapesTier0
              : tier === 1
                ? th.fx.shapesTier1
                : th.fx.shapesTier2;
          spawnSparks(cell.cx, cell.cy, count, palette, {
            spawnRadius: cell.radius * 0.6,
            speedMin: 80 + tier * 14,
            speedMax: 195 + tier * 36,
            shapes,
            sizeScale: isTierUp ? 1.18 : 1 + tier * 0.06,
            lifeScale: 1 + tier * 0.08,
          });

          // Crisp floating on-canvas combo + points popup positioned above the tile numeral
          const reducedNow = stateRef.current.reducedMotion;
          if (points !== undefined) {
            if (nextStreak >= 2) {
              spawnPopup({
                x: cell.cx,
                y: cell.cy - cell.radius * (reducedNow ? 0.96 : 0.78),
                duration: 0.92,
                primaryText: `${nextStreak}×`,
                secondaryText: `+${points}`,
                primaryColor: tierInfo.primary,
                secondaryColor: th.arena.popupSubDefault,
                fontSize: Math.min(34, 23 + tier * 2.5),
                risePx: 44,
                isBanner: false,
              });
            } else {
              spawnPopup({
                x: cell.cx,
                y: cell.cy - cell.radius * (reducedNow ? 0.9 : 0.72),
                duration: 0.72,
                primaryText: `+${points}`,
                secondaryText: '',
                primaryColor: th.arena.tier0PopupColor,
                secondaryColor: '#ffffff',
                fontSize: 20,
                risePx: 34,
                isBanner: false,
              });
            }
          }

          // Tier-up / milestone banner floating cleanly above the purple question crown
          if ((isTierUp || isMilestone) && tierInfo.label) {
            const topY =
              lay.questionCells.length > 0
                ? Math.min(...lay.questionCells.map((q) => q.cy - q.radius)) - 30
                : lay.height * 0.18;
            spawnPopup({
              x: lay.width * 0.5,
              y: Math.max(24, topY),
              duration: 1.08,
              primaryText: `${tierInfo.label.toUpperCase()}!`,
              secondaryText: `${nextStreak}× CHAIN`,
              primaryColor: tierInfo.primary,
              secondaryColor: tierInfo.secondary,
              fontSize: Math.min(30, 22 + tier * 2),
              risePx: 22,
              isBanner: true,
            });
          }
        } else if (kind === 'wrong') {
          squashRef.current[cellIndex] = 0.65;
          shakeRef.current[cellIndex] = 1.0;
          spawnRipple(cell.cx, cell.cy, th.arena.wrongColor, 0.42);
          if ((opts?.prevStreak ?? 0) >= 2) {
            spawnComboBreakBurst(cell.cx, cell.cy, opts?.prevStreak ?? 0);
          }
          lastCorrectCellRef.current = null;
        } else if (kind === 'early') {
          squashRef.current[cellIndex] = 0.32;
          shakeRef.current[cellIndex] = 0.42;
        } else {
          squashRef.current[cellIndex] = 0.85;
          squashVelRef.current[cellIndex] = -3.8;
          spawnRipple(cell.cx, cell.cy, th.arena.rippleDefault, 0.64);
          spawnSparks(cell.cx, cell.cy, 10, th.arena.showcaseSparkPalette, {
            shapes: th.fx.showcaseShapes,
          });
        }
        wakeRef.current?.();
      },
      triggerComboBreak(prevStreak) {
        lastCorrectCellRef.current = null;
        if (prevStreak >= 2) {
          const lay = stateRef.current.layout;
          spawnComboBreakBurst(lay.width * 0.5, lay.height * 0.54, prevStreak);
          wakeRef.current?.();
        }
      },
      resetChain() {
        lastCorrectCellRef.current = null;
        boardKickRef.current = 0;
        for (const sw of shockwavesRef.current) sw.active = false;
        for (const arc of arcsRef.current) arc.active = false;
        for (const p of popupsRef.current) p.active = false;
        for (const sp of sparksRef.current) sp.active = false;
        wakeRef.current?.();
      },
      triggerRevealWave() {
        popInRef.current = 0;
        const lay = stateRef.current.layout;
        const th = getTheme(stateRef.current.theme);
        const tierInfo = getComboTier(stateRef.current.streak, th.id);
        spawnRipple(
          lay.width / 2,
          lay.height / 2,
          tierInfo.tier >= 2 ? tierInfo.primary : th.arena.rippleDefault,
          0.5
        );
        wakeRef.current?.();
      },
      triggerBeatPulse(beatNum) {
        beatBumpRef.current = beatNum >= 4 ? 1.0 : 0.45;
        wakeRef.current?.();
      },
      triggerThemePulse() {
        const lay = stateRef.current.layout;
        const th = getTheme(stateRef.current.theme);
        const cx = lay.width * 0.5;
        const cy = lay.height * 0.54;
        spawnRipple(cx, cy, th.arena.rippleDefault, 0.72);
        if (!stateRef.current.reducedMotion) {
          spawnShockwave(
            cx,
            cy,
            lay.hexRadius * 0.9,
            Math.min(lay.width, lay.height) * 0.46,
            th.comboTiers[1].primary,
            {
              duration: 0.62,
              lineWidth: 3.0,
            }
          );
          spawnSparks(cx, cy, 16, th.arena.showcaseSparkPalette, {
            speedMin: 65,
            speedMax: 165,
            shapes: th.fx.showcaseShapes,
            sizeScale: 1.08,
            lifeScale: 1.15,
          });
        }
        wakeRef.current?.();
      },
    }));

    // Track last pointerdown to prevent duplicate onClick after pointer tap
    const lastPointerDownRef = useRef(0);

    // Main Canvas2D renderer (cached static base + elliptical dormant fade + pause gating)
    const wakeRef = useRef<(() => void) | null>(null);

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const drawGlass = createTileGlass(ctx);

      const baseCanvas = document.createElement('canvas');
      const baseCtx = baseCanvas.getContext('2d');
      const dormantCanvas = document.createElement('canvas');
      const dormantCtx = dormantCanvas.getContext('2d');
      let cachedBaseKey = '';
      const faceGradCache = new Map<string, CanvasGradient>();

      const edgeFade = (x: number, y: number, w: number, h: number): number => {
        const nx = (x - w * 0.5) / Math.max(1, w * 0.49);
        const ny = (y - h * 0.5) / Math.max(1, h * 0.49);
        const d = Math.hypot(nx, ny);
        if (d <= 0.56) return 1;
        if (d >= 0.96) return 0;
        const t = (d - 0.56) / (0.96 - 0.56);
        return 1 - t * t * (3 - 2 * t);
      };

      const rebuildBaseLayer = (
        lay: typeof stateRef.current.layout,
        dpr: number,
        th: ThemeDefinition
      ) => {
        if (!baseCtx || !dormantCtx) return;
        const ar = th.arena;
        const pw = Math.max(1, Math.floor(lay.width * dpr));
        const ph = Math.max(1, Math.floor(lay.height * dpr));
        dormantCanvas.width = pw;
        dormantCanvas.height = ph;
        baseCanvas.width = pw;
        baseCanvas.height = ph;
        faceGradCache.clear();

        // 1. Render surrounding dormant recessed sockets into offscreen layer
        dormantCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        dormantCtx.clearRect(0, 0, lay.width, lay.height);
        for (let i = 0; i < lay.dormant.length; i++) {
          const dc = lay.dormant[i];
          const baseAlpha = dc.ring === 1 ? 0.84 : 0.36;
          dormantCtx.save();
          dormantCtx.globalAlpha = baseAlpha;
          tracePoly(dormantCtx, dc.vertices, 0.945, dc.cx, dc.cy);
          dormantCtx.fillStyle = dc.ring === 1 ? ar.dormantRing1Fill : ar.dormantRing2Fill;
          dormantCtx.fill();
          dormantCtx.lineWidth = 1.4;
          dormantCtx.strokeStyle =
            dc.ring === 1 ? ar.dormantRing1Stroke : ar.dormantRing2Stroke;
          dormantCtx.stroke();
          if (dc.ring === 1) {
            tracePoly(dormantCtx, dc.vertices, 0.8, dc.cx, dc.cy);
            dormantCtx.fillStyle = ar.dormantRing1Inner;
            dormantCtx.fill();
          }
          dormantCtx.restore();
        }

        // Smooth elliptical radial mask so dormant outer sockets dissolve cleanly (zero square clip)
        dormantCtx.save();
        dormantCtx.globalCompositeOperation = 'destination-in';
        dormantCtx.translate(lay.width * 0.5, lay.height * 0.5);
        dormantCtx.scale(Math.max(1, lay.width * 0.49), Math.max(1, lay.height * 0.49));
        const mask = dormantCtx.createRadialGradient(0, 0, 0.56, 0, 0, 0.98);
        mask.addColorStop(0, 'rgba(0, 0, 0, 1)');
        mask.addColorStop(0.65, 'rgba(0, 0, 0, 0.55)');
        mask.addColorStop(1, 'rgba(0, 0, 0, 0)');
        dormantCtx.fillStyle = mask;
        dormantCtx.fillRect(-1.2, -1.2, 2.4, 2.4);
        dormantCtx.restore();

        // 2. Composite masked dormant sockets + crisp unmasked extruded chassis
        baseCtx.setTransform(1, 0, 0, 1, 0, 0);
        baseCtx.clearRect(0, 0, pw, ph);
        baseCtx.drawImage(dormantCanvas, 0, 0);

        baseCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const chassisCells =
          lay.questionCells.length > 0 ? [...lay.questionCells, ...lay.cells] : lay.cells;

        // Drop depth extrusion
        baseCtx.save();
        baseCtx.translate(0, 7);
        baseCtx.fillStyle = ar.chassisShadow;
        for (let i = 0; i < chassisCells.length; i++) {
          const c = chassisCells[i];
          tracePoly(baseCtx, c.vertices, 1.075, c.cx, c.cy);
          baseCtx.fill();
        }
        baseCtx.restore();

        // Outer rim weld spanning question crown and answer tiles
        baseCtx.save();
        baseCtx.fillStyle = ar.chassisRimFill;
        baseCtx.strokeStyle = ar.chassisRimStroke;
        baseCtx.lineWidth = 2;
        for (let i = 0; i < chassisCells.length; i++) {
          const c = chassisCells[i];
          tracePoly(baseCtx, c.vertices, 1.07, c.cx, c.cy);
          baseCtx.fill();
          baseCtx.stroke();
        }
        // Dark interior recessed channel slab welding all occupied tiles together
        baseCtx.fillStyle = ar.chassisChannelFill;
        for (let i = 0; i < chassisCells.length; i++) {
          const c = chassisCells[i];
          tracePoly(baseCtx, c.vertices, 1.01, c.cx, c.cy);
          baseCtx.fill();
        }
        baseCtx.restore();
      };

      let rafId = 0;
      let lastTs = performance.now();
      let lastPaintTs = 0;
      let animTime = 0;

      const schedule = () => {
        if (!rafId) {
          rafId = window.requestAnimationFrame(draw);
        }
      };

      wakeRef.current = () => {
        lastTs = performance.now();
        lastPaintTs = 0;
        schedule();
      };

      const draw = (ts: number) => {
        rafId = 0;
        const st = stateRef.current;
        if (document.hidden) {
          if (!st.paused) schedule();
          return;
        }

        const rawDt = (ts - lastTs) / 1000;
        lastTs = ts;
        const dt = st.paused ? 0 : Math.min(Math.max(rawDt, 0), 0.05);
        const lay = st.layout;
        const reduced = st.reducedMotion;

        // Check if any transient animation (ripple, spark, shockwave, arc, popup, squash, shake, pop-in) is running
        const qPop = qPopRef.current;
        let hasTransient =
          popInRef.current < 1 ||
          beatBumpRef.current > 0.01 ||
          boardKickRef.current > 0.005 ||
          qPop[0] < 1 ||
          qPop[1] < 1 ||
          qPop[2] < 1;
        if (!hasTransient) {
          const sqArr = squashRef.current;
          const shArr = shakeRef.current;
          for (let i = 0; i < 7; i++) {
            if (sqArr[i] !== 0 || shArr[i] !== 0) {
              hasTransient = true;
              break;
            }
          }
        }
        if (!hasTransient) {
          for (let i = 0; i < ripplesRef.current.length; i++) {
            if (ripplesRef.current[i].active) {
              hasTransient = true;
              break;
            }
          }
        }
        if (!hasTransient) {
          for (let i = 0; i < sparksRef.current.length; i++) {
            if (sparksRef.current[i].active) {
              hasTransient = true;
              break;
            }
          }
        }
        if (!hasTransient) {
          for (let i = 0; i < shockwavesRef.current.length; i++) {
            if (shockwavesRef.current[i].active) {
              hasTransient = true;
              break;
            }
          }
        }
        if (!hasTransient) {
          for (let i = 0; i < arcsRef.current.length; i++) {
            if (arcsRef.current[i].active) {
              hasTransient = true;
              break;
            }
          }
        }
        if (!hasTransient) {
          for (let i = 0; i < popupsRef.current.length; i++) {
            if (popupsRef.current[i].active) {
              hasTransient = true;
              break;
            }
          }
        }

        // Throttle calm showcase frames to ~28fps to save CPU/battery; full 60fps during active play/FX
        const minIntervalMs =
          st.interactiveMode === 'showcase' && !hasTransient && !reduced && lastPaintTs > 0
            ? 34
            : 0;
        if (minIntervalMs > 0 && ts - lastPaintTs < minIntervalMs && !st.paused) {
          if (!reduced) animTime += dt;
          schedule();
          return;
        }
        lastPaintTs = ts;

        if (!reduced && !st.paused) animTime += dt;

        const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
        const targetW = Math.max(1, Math.floor(lay.width * dpr));
        const targetH = Math.max(1, Math.floor(lay.height * dpr));
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, lay.width, lay.height);

        // Update spring squash, shake, popIn, beat bump
        const squash = squashRef.current;
        const squashVel = squashVelRef.current;
        const shake = shakeRef.current;
        for (let i = 0; i < 7; i++) {
          // Damped spring back to 0
          const force = -220 * squash[i] - 20 * squashVel[i];
          squashVel[i] += force * dt;
          squash[i] += squashVel[i] * dt;
          if (Math.abs(squash[i]) < 0.002 && Math.abs(squashVel[i]) < 0.02) {
            squash[i] = 0;
            squashVel[i] = 0;
          }
          shake[i] = Math.max(0, shake[i] - dt * 4.4);
        }
        popInRef.current = Math.min(1, popInRef.current + dt * (reduced ? 12 : 5.4));
        const qPopStep = dt * (reduced ? 14 : 6.2);
        for (let s = 0; s < 3; s++) {
          if (qPop[s] < 1) qPop[s] = Math.min(1, qPop[s] + qPopStep);
        }
        beatBumpRef.current = Math.max(0, beatBumpRef.current - dt * 4.2);
        boardKickRef.current = reduced ? 0 : Math.max(0, boardKickRef.current - dt * 5.2);

        // Advance ripples
        const ripples = ripplesRef.current;
        for (let i = 0; i < ripples.length; i++) {
          const rp = ripples[i];
          if (!rp.active) continue;
          rp.age += dt;
          if (rp.age >= rp.duration) rp.active = false;
        }

        const th = getTheme(st.theme);
        const ar = th.arena;
        const fx = th.fx;
        const beatPulse = Math.max(beatBumpRef.current, st.getBeatPulse());
        const beatFloat = st.getBeatFloat();
        const isAnswer = st.isAnswerWindow && st.outcome === 'pending';
        const isShowcase = st.interactiveMode === 'showcase';
        const hasChoices = st.choices !== null;
        const combo = isShowcase ? getComboTier(0, th.id) : getComboTier(st.streak, th.id);

        // Equal answer-beat pulse (strictly identical across every cell)
        const equalAnswerPulse = isAnswer
          ? reduced
            ? 0.5
            : 0.25 + 0.75 * Math.pow(beatPulse, 0.85)
          : 0;

        // Helper: measure ripple intensity (0..1) at point (x, y)
        const sampleRipple = (x: number, y: number): { energy: number; color: string } => {
          let best = 0;
          let color = ar.rippleDefault;
          const band = lay.hexRadius * 1.15;
          for (let i = 0; i < ripples.length; i++) {
            const rp = ripples[i];
            if (!rp.active) continue;
            const prog = rp.age / rp.duration;
            const radiusNow = prog * rp.maxRadius;
            const dist = Math.hypot(x - rp.cx, y - rp.cy);
            const diff = Math.abs(dist - radiusNow);
            if (diff < band) {
              const e = (1 - diff / band) * (1 - prog * 0.72);
              if (e > best) {
                best = e;
                color = rp.color;
              }
            }
          }
          return { energy: best, color };
        };

        // Subtle elastic whole-hive micro-impulse on combo hits (never flashes or shakes)
        const kickScale =
          !reduced && boardKickRef.current > 0.005
            ? 1 + Math.sin(boardKickRef.current * Math.PI) * 0.022
            : 1;
        if (kickScale !== 1) {
          ctx.save();
          ctx.translate(lay.width * 0.5, lay.height * 0.5);
          ctx.scale(kickScale, kickScale);
          ctx.translate(-lay.width * 0.5, -lay.height * 0.5);
        }

        // ------------------------------------------------------------------
        // LAYERS 1 & 2: Cached radial-faded dormant ring + metallic chassis
        // ------------------------------------------------------------------
        const baseKey = `${th.id}:${lay.cells.length}:${lay.questionCells.length}:${lay.width}:${lay.height}:${dpr}`;
        if (cachedBaseKey !== baseKey) {
          cachedBaseKey = baseKey;
          rebuildBaseLayer(lay, dpr, th);
        }
        ctx.drawImage(baseCanvas, 0, 0, lay.width, lay.height);

        // ------------------------------------------------------------------
        // LAYER 1.5: Symmetrical combo-tier aura halo behind entire cluster
        // (Strictly uniform around whole hive — never hints at any single cell)
        // ------------------------------------------------------------------
        if (combo.tier >= 1) {
          const allOccupied =
            lay.questionCells.length > 0 ? [...lay.questionCells, ...lay.cells] : lay.cells;
          let sumX = 0;
          let sumY = 0;
          for (let i = 0; i < allOccupied.length; i++) {
            sumX += allOccupied[i].cx;
            sumY += allOccupied[i].cy;
          }
          const hcx = sumX / Math.max(1, allOccupied.length);
          const hcy = sumY / Math.max(1, allOccupied.length);
          const auraR = Math.min(lay.width, lay.height) * 0.49;
          const auraKey = `aura:${th.id}:${combo.tier}:${Math.round(hcx)}:${Math.round(hcy)}:${Math.round(auraR)}`;
          let auraGrad = faceGradCache.get(auraKey);
          if (!auraGrad) {
            auraGrad = ctx.createRadialGradient(hcx, hcy, auraR * 0.16, hcx, hcy, auraR);
            auraGrad.addColorStop(0, `rgba(${combo.primaryRgb}, 0.24)`);
            auraGrad.addColorStop(0.56, `rgba(${combo.secondaryRgb}, 0.12)`);
            auraGrad.addColorStop(1, `rgba(${combo.secondaryRgb}, 0)`);
            faceGradCache.set(auraKey, auraGrad);
          }
          const pulseFactor = reduced ? 0.85 : 0.72 + beatPulse * 0.28 + Math.sin(animTime * 2.6) * 0.08;
          ctx.save();
          ctx.globalAlpha = Math.min(1, (0.38 + combo.tier * 0.15) * pulseFactor);
          ctx.fillStyle = auraGrad;
          ctx.beginPath();
          ctx.arc(hcx, hcy, auraR, 0, Math.PI * 2);
          ctx.fill();

          // Concentric harmonic aura rings orbiting the cluster exterior (shape varies per theme)
          const ringCount = combo.tier >= 3 ? 2 : 1;
          for (let rIdx = 0; rIdx < ringCount; rIdx++) {
            const rr = auraR * (rIdx === 0 ? 0.82 : 0.94) + (reduced ? 0 : beatPulse * 5 * (rIdx + 1));
            const rot = reduced ? 0 : animTime * (rIdx === 0 ? 0.16 : -0.11) * (1 + combo.tier * 0.15);
            ctx.lineWidth = rIdx === 0 ? 1.8 : 1.2;
            ctx.strokeStyle =
              rIdx === 0
                ? `rgba(${combo.primaryRgb}, ${(0.22 + combo.tier * 0.08).toFixed(2)})`
                : `rgba(${combo.secondaryRgb}, ${(0.18 + combo.tier * 0.06).toFixed(2)})`;
            if (fx.auraShape === 'meter' || fx.auraShape === 'rosette') {
              traceStageRing(ctx, fx.auraShape === 'rosette', hcx, hcy, rr, rot);
              ctx.stroke();
            } else if (fx.auraShape === 'diamond') {
              ctx.setLineDash([]);
              for (let d = 0; d < 2; d++) {
                ctx.beginPath();
                const offset = rot + (d * Math.PI) / 4;
                for (let v = 0; v < 4; v++) {
                  const a = offset + (v * Math.PI) / 2;
                  const px = hcx + rr * Math.cos(a);
                  const py = hcy + rr * Math.sin(a);
                  if (v === 0) ctx.moveTo(px, py);
                  else ctx.lineTo(px, py);
                }
                ctx.closePath();
                ctx.stroke();
              }
            } else if (fx.auraShape === 'circle') {
              ctx.setLineDash(rIdx === 0 ? [12, 8] : [6, 10]);
              ctx.lineDashOffset = reduced ? 0 : animTime * (rIdx === 0 ? -18 : 14);
              ctx.beginPath();
              ctx.arc(hcx, hcy, rr, 0, Math.PI * 2);
              ctx.stroke();
            } else {
              ctx.setLineDash([]);
              ctx.beginPath();
              for (let v = 0; v < 6; v++) {
                const a = rot + (Math.PI / 180) * (60 * v - 90);
                const px = hcx + rr * Math.cos(a);
                const py = hcy + rr * Math.sin(a);
                if (v === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
              }
              ctx.closePath();
              ctx.stroke();
            }
          }
          ctx.restore();
        }

        // Optional traveling ripple glow + gentle combo beat breath over ring-1 dormant sockets
        for (let i = 0; i < lay.dormant.length; i++) {
          const dc = lay.dormant[i];
          if (dc.ring !== 1) continue;
          const rp = sampleRipple(dc.cx, dc.cy);
          const comboBreath = combo.tier >= 2 && !reduced ? beatPulse * (0.08 + combo.tier * 0.03) : 0;
          if (rp.energy <= 0.08 && comboBreath <= 0.04) continue;
          const fade = edgeFade(dc.cx, dc.cy, lay.width, lay.height);
          if (fade <= 0.05) continue;
          ctx.save();
          tracePoly(ctx, dc.vertices, 0.945, dc.cx, dc.cy);
          ctx.lineWidth = 1.6;
          const strokeRgb = combo.tier >= 2 ? combo.secondaryRgb : ar.seamIdleRgb;
          ctx.strokeStyle = `rgba(${strokeRgb}, ${((rp.energy * 0.55 + comboBreath * 1.6) * fade).toFixed(2)})`;
          ctx.stroke();
          if (rp.energy > 0.08) {
            tracePoly(ctx, dc.vertices, 0.8, dc.cx, dc.cy);
            ctx.fillStyle = rp.color;
            ctx.globalAlpha = rp.energy * 0.16 * fade;
            ctx.fill();
          }
          ctx.restore();
        }

        // ------------------------------------------------------------------
        // LAYER 3A: 3 reserved consecutive amethyst-violet question tiles
        // ------------------------------------------------------------------
        for (let s = 0; s < lay.questionCells.length; s++) {
          const qCell = lay.questionCells[s];
          const val = st.questionSlots[s];
          const hasVal = val !== null && val !== '';
          const isQShowcase = st.questionMode === 'showcase' || isShowcase;
          const isQCountIn = st.questionMode === 'countin';
          const isActiveSlot = st.questionActiveSlot === s;
          const pop = qPop[s];
          const popBoost =
            pop >= 1 || reduced ? 0 : Math.sin(pop * Math.PI) * 0.045;
          const pulseBoost =
            isActiveSlot && !reduced ? beatPulse * 0.025 : 0;
          const qScale = 1 + popBoost + pulseBoost;

          const outerVerts = scaleVertices(qCell.vertices, qCell.cx, qCell.cy, 0.945);
          const innerVerts = scaleVertices(qCell.vertices, qCell.cx, qCell.cy, 0.8);

          // Distinct theme-matched question crown palette (separated from answer/correct/wrong tiles)
          const qp = ar.question;
          const qFac =
            isQCountIn && hasVal
              ? qp.countin
              : isActiveSlot && hasVal
                ? qp.active
                : hasVal || isQShowcase
                  ? qp.lit
                  : qp.idle;
          const qBevelTop = qFac.bevelTop;
          const qBevelMid = qFac.bevelMid;
          const qBevelBot = qFac.bevelBot;
          const qFaceTop = qFac.faceTop;
          const qFaceMid = qFac.faceMid;
          const qFaceBot = qFac.faceBot;

          ctx.save();
          ctx.translate(qCell.cx, qCell.cy);
          ctx.scale(qScale, qScale);
          ctx.translate(-qCell.cx, -qCell.cy);

          for (let e = 0; e < 6; e++) {
            const next = (e + 1) % 6;
            ctx.beginPath();
            ctx.moveTo(outerVerts[e].x, outerVerts[e].y);
            ctx.lineTo(outerVerts[next].x, outerVerts[next].y);
            ctx.lineTo(innerVerts[next].x, innerVerts[next].y);
            ctx.lineTo(innerVerts[e].x, innerVerts[e].y);
            ctx.closePath();
            if (e === 4 || e === 5) ctx.fillStyle = qBevelTop;
            else if (e === 0 || e === 3) ctx.fillStyle = qBevelMid;
            else ctx.fillStyle = qBevelBot;
            ctx.fill();
          }

          const qGradKey = `q${s}:${qFaceTop}:${qFaceMid}:${qFaceBot}`;
          let qGrad = faceGradCache.get(qGradKey);
          if (!qGrad) {
            qGrad = ctx.createRadialGradient(
              qCell.cx - qCell.radius * 0.14,
              qCell.cy - qCell.radius * 0.22,
              qCell.radius * 0.06,
              qCell.cx,
              qCell.cy + qCell.radius * 0.1,
              qCell.radius * 0.9
            );
            qGrad.addColorStop(0, qFaceTop);
            qGrad.addColorStop(0.58, qFaceMid);
            qGrad.addColorStop(1, qFaceBot);
            faceGradCache.set(qGradKey, qGrad);
          }
          tracePoly(ctx, innerVerts);
          ctx.fillStyle = qGrad;
          ctx.fill();

          const qGleam = isShowcase
            ? showcaseGleam(animTime, qCell.cx / lay.width, qCell.cy / lay.height)
            : isActiveSlot && hasVal ? beatFloat % 1 : 0;
          drawGlass(qCell.cx, qCell.cy, qCell.radius, qp.meniscus, reduced ? 0 : qGleam, 1);

          // Inner facet seam trim
          tracePoly(ctx, innerVerts);
          ctx.lineWidth = isActiveSlot ? 2.2 : 1.3;
          ctx.strokeStyle = isQCountIn && hasVal
            ? qp.strokeCountin
            : isActiveSlot
              ? qp.strokeActive
              : hasVal
                ? qp.strokeLit
                : qp.strokeIdle;
          ctx.stroke();

          if (hasVal) {
            const isOpSlot = s === 1 && !isQCountIn;
            const digits = val.length;
            const fontSize = Math.round(
              qCell.radius *
                (isQCountIn
                  ? digits >= 2
                    ? 0.56
                    : 0.84
                  : isOpSlot
                    ? 0.84
                    : digits >= 3
                      ? 0.56
                      : digits === 2
                        ? 0.68
                        : 0.78)
            );
            const textPop =
              pop >= 1 || reduced ? 1 : 0.72 + 0.28 * Math.sin((pop * Math.PI) / 2);

            ctx.save();
            ctx.translate(qCell.cx, qCell.cy + 1);
            ctx.scale(textPop, textPop);
            ctx.globalAlpha = pop >= 1 || reduced ? 1 : Math.min(1, 0.35 + pop * 1.1);
            ctx.font = `900 ${fontSize}px "Avenir Next Rounded", "Avenir Next", "Nunito", "Trebuchet MS", "Segoe UI", ui-rounded, system-ui, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.lineJoin = 'round';
            ctx.lineWidth = Math.max(4, fontSize * 0.16);
            ctx.strokeStyle = qp.textStroke;
            ctx.strokeText(val, 0, 0);
            ctx.fillStyle = isQCountIn
              ? qp.countinText
              : isQShowcase
                ? isOpSlot
                  ? qp.showcaseOp
                  : qp.showcaseText
                : isOpSlot
                  ? isAnswer
                    ? qp.answerOp
                    : qp.revealOp
                  : '#ffffff';
            ctx.fillText(val, 0, 0);
            ctx.restore();
          } else {
            // Quiet reserved-slot dot so waiting beats clearly show 3 consecutive question tiles
            ctx.save();
            ctx.globalAlpha = isQCountIn ? 0.45 + 0.2 * beatPulse : 0.28;
            ctx.fillStyle = isQCountIn ? qp.dotCountin : qp.dotIdle;
            ctx.beginPath();
            ctx.arc(qCell.cx, qCell.cy, Math.max(3, qCell.radius * 0.08), 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }

          ctx.restore();
        }

        // ------------------------------------------------------------------
        // LAYER 3B: Beveled translucent sea-glass answer tiles
        // ------------------------------------------------------------------
        for (let i = 0; i < lay.cells.length; i++) {
          const cell = lay.cells[i];
          const rp = sampleRipple(cell.cx, cell.cy);
          const isHovered = st.hoveredIndex === i && (isAnswer || isShowcase);
          const isFocused = st.focusedIndex === i;
          const isTappedCorrect = st.outcome === 'correct' && st.tappedIndex === i;
          const isTappedWrong = st.outcome === 'wrong' && st.tappedIndex === i;
          const isRevealRight =
            (st.outcome === 'wrong' || st.outcome === 'missed') && st.revealCorrectIndex === i;

          const sq = reduced ? 0 : squash[i];
          const sh = reduced ? 0 : Math.sin(shake[i] * Math.PI * 5) * shake[i] * 4.5;

          // Subtle scale: equal pulse on beats 4 & 5, gentle ripple swell, crisp inward squash on tap
          const rippleScale = reduced ? 0 : rp.energy * 0.022;
          const answerScale = reduced ? 0 : equalAnswerPulse * 0.026;
          const hoverScale = isHovered && !reduced ? 0.02 : 0;
          const cellScale = 1 - sq * 0.1 + answerScale + rippleScale + hoverScale;

          // Tight shared-wall inset so cells clearly belong to one connected honeycomb
          const outerFactor = 0.945;
          const innerFactor = 0.8;

          ctx.save();
          ctx.translate(cell.cx + sh, cell.cy + sq * 2.5);
          ctx.scale(cellScale, cellScale);
          ctx.translate(-cell.cx, -cell.cy);

          const outerVerts = scaleVertices(cell.vertices, cell.cx, cell.cy, outerFactor);
          const innerVerts = scaleVertices(cell.vertices, cell.cx, cell.cy, innerFactor);

          // Determine facet palette — strictly identical for all tiles while answering!
          const ap = ar.answer;
          const idleGlow = isShowcase ? 0.5 + 0.5 * Math.sin(animTime * 1.4 + i * 0.7) : 0;
          const aFac = isTappedCorrect
            ? ap.correct
            : isTappedWrong
              ? ap.wrong
              : isShowcase
                ? idleGlow > 0.5 ? ap.showcaseA : ap.showcaseB
                : isAnswer
                  ? equalAnswerPulse > 0.55 ? ap.answerHigh : ap.answerLow
                  : hasChoices ? ap.preview : ap.waiting;
          let bevelTop = aFac.bevelTop;
          const bevelMid = aFac.bevelMid;
          let bevelBot = aFac.bevelBot;
          const faceTop = aFac.faceTop;
          const faceMid = aFac.faceMid;
          const faceBot = aFac.faceBot;

          // Subtle bevel inversion when squashed inward
          if (sq > 0.22) {
            const tmp = bevelTop;
            bevelTop = bevelMid;
            bevelBot = tmp;
          }

          // Draw 6 beveled trapezoid facets around the hex perimeter
          for (let e = 0; e < 6; e++) {
            const next = (e + 1) % 6;
            ctx.beginPath();
            ctx.moveTo(outerVerts[e].x, outerVerts[e].y);
            ctx.lineTo(outerVerts[next].x, outerVerts[next].y);
            ctx.lineTo(innerVerts[next].x, innerVerts[next].y);
            ctx.lineTo(innerVerts[e].x, innerVerts[e].y);
            ctx.closePath();

            // Light from top-left: facets 4, 5 brightest; 0, 3 mid; 1, 2 shadow
            if (e === 4 || e === 5) ctx.fillStyle = bevelTop;
            else if (e === 0 || e === 3) ctx.fillStyle = bevelMid;
            else ctx.fillStyle = bevelBot;
            ctx.fill();
          }

          // Translucent amber recessed interior face (cached radial gradient)
          const gradKey = `${i}:${faceTop}:${faceMid}:${faceBot}`;
          let grad = faceGradCache.get(gradKey);
          if (!grad) {
            grad = ctx.createRadialGradient(
              cell.cx - cell.radius * 0.14,
              cell.cy - cell.radius * 0.22,
              cell.radius * 0.06,
              cell.cx,
              cell.cy + cell.radius * 0.1,
              cell.radius * 0.9
            );
            grad.addColorStop(0, faceTop);
            grad.addColorStop(0.58, faceMid);
            grad.addColorStop(1, faceBot);
            faceGradCache.set(gradKey, grad);
          }
          tracePoly(ctx, innerVerts);
          ctx.fillStyle = grad;
          ctx.fill();

          // Traveling ripple wash inside the translucent tile
          if (rp.energy > 0.04) {
            tracePoly(ctx, innerVerts);
            ctx.fillStyle = rp.color;
            ctx.globalAlpha = rp.energy * 0.34;
            ctx.fill();
            ctx.globalAlpha = 1;
          }

          // A single sweep clock for every choice avoids suggesting an answer.
          const gleam = isShowcase
            ? showcaseGleam(animTime, cell.cx / lay.width, cell.cy / lay.height)
            : isAnswer ? beatFloat % 1 : 0;
          drawGlass(cell.cx, cell.cy, cell.radius, ap.meniscus, reduced ? 0 : gleam, 0.7 + combo.tier * 0.12);

          // Subtle hover lift
          if (isHovered) {
            tracePoly(ctx, innerVerts);
            ctx.fillStyle = ap.hoverFill;
            ctx.fill();
          }

          // Crisp inner facet seam highlight (strictly uniform across all tiles on beats 4 & 5)
          tracePoly(ctx, innerVerts);
          ctx.lineWidth = isAnswer ? 2.1 : 1.1;
          ctx.strokeStyle = isTappedCorrect
            ? ap.strokeCorrect
            : isTappedWrong
              ? ap.strokeWrong
              : isAnswer
                ? `rgba(${ap.strokeAnswerRgb}, ${(0.42 + equalAnswerPulse * 0.54).toFixed(2)})`
                : ap.strokeIdle;
          ctx.stroke();

          // Calm highlight ring revealing the right answer ONLY after wrong tap or miss
          if (isRevealRight) {
            tracePoly(ctx, outerVerts);
            ctx.lineWidth = 3.2;
            ctx.strokeStyle = ap.revealRing;
            ctx.stroke();
          }

          // Keyboard focus ring
          if (isFocused) {
            tracePoly(ctx, outerVerts);
            ctx.lineWidth = 3.4;
            ctx.strokeStyle = ap.focusRing;
            ctx.stroke();
          }

          // Center decorative micro-node on idle/showcase tiles
          if (isShowcase && !hasChoices) {
            ctx.save();
            ctx.globalAlpha = 0.28 + 0.16 * Math.sin(animTime * 2 + i);
            tracePoly(ctx, cell.vertices, 0.24, cell.cx, cell.cy);
            ctx.strokeStyle = ap.showcaseNode;
            ctx.lineWidth = 1.4;
            ctx.stroke();
            ctx.restore();
          }

          // Big, crisp, easy-to-read answer number
          if (st.choices !== null && st.choices[i] !== undefined) {
            const label = String(st.choices[i]);
            const pop = reduced ? 1 : popInRef.current;
            const popScale =
              pop >= 1
                ? 1
                : 0.72 + 0.28 * Math.sin((pop * Math.PI) / 2) + (1 - pop) * 0.08 * Math.sin(pop * Math.PI);
            const digits = label.length;
            const fontSize = Math.round(
              cell.radius * (digits >= 3 ? 0.56 : digits === 2 ? 0.68 : 0.76)
            );

            ctx.save();
            ctx.translate(cell.cx, cell.cy + (st.showKeyHints ? -cell.radius * 0.05 : 1));
            ctx.scale(popScale, popScale);
            ctx.globalAlpha = Math.min(1, pop * 1.4);
            ctx.font = `900 ${fontSize}px "Avenir Next Rounded", "Avenir Next", "Nunito", "Trebuchet MS", "Segoe UI", ui-rounded, system-ui, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.lineJoin = 'round';
            ctx.lineWidth = Math.max(4, fontSize * 0.16);
            ctx.strokeStyle = isTappedCorrect
              ? ap.textStrokeCorrect
              : isTappedWrong
                ? ap.textStrokeWrong
                : ap.textStrokeIdle;
            ctx.strokeText(label, 0, 0);
            ctx.fillStyle = isAnswer || isTappedCorrect || isRevealRight ? '#ffffff' : ap.textIdle;
            ctx.fillText(label, 0, 0);
            ctx.restore();
          }

          // Quiet non-hue state icon (checkmark / X) tucked cleanly in upper bevel notch
          if (isTappedCorrect || isTappedWrong) {
            const iy = cell.cy - cell.radius * 0.62;
            ctx.save();
            ctx.strokeStyle = isTappedCorrect ? ap.checkStroke : ap.crossStroke;
            ctx.lineWidth = 2.4;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.beginPath();
            if (isTappedCorrect) {
              ctx.moveTo(cell.cx - 4.2, iy);
              ctx.lineTo(cell.cx - 1.2, iy + 3.0);
              ctx.lineTo(cell.cx + 4.6, iy - 3.4);
            } else {
              ctx.moveTo(cell.cx - 3.5, iy - 3.5);
              ctx.lineTo(cell.cx + 3.5, iy + 3.5);
              ctx.moveTo(cell.cx + 3.5, iy - 3.5);
              ctx.lineTo(cell.cx - 3.5, iy + 3.5);
            }
            ctx.stroke();
            ctx.restore();
          }

          // Subtle desktop keyboard key hint (1–7) tucked at bottom vertex (hidden on touch)
          if (st.showKeyHints && !isShowcase) {
            ctx.save();
            const ky = cell.cy + cell.radius * 0.62;
            ctx.font = `700 ${Math.max(10, Math.round(cell.radius * 0.17))}px "Avenir Next", "Segoe UI", system-ui, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillStyle = ap.keyHint;
            ctx.fillText(cell.keyLabel, cell.cx, ky);
            ctx.restore();
          }

          ctx.restore();
        }

        // ------------------------------------------------------------------
        // LAYER 4: Bioluminescent seam light (seafoam → pearl-gold on 4 & 5,
        //          plus escalating combo-tier harmonic outer shimmer & twin packets)
        // ------------------------------------------------------------------
        ctx.save();
        ctx.lineCap = 'round';
        const seamSpeed = (isAnswer ? 1.05 : isShowcase ? 0.52 : 0.68) * (1 + combo.tier * 0.24);
        const seamBoost = isAnswer
          ? 0.32 + equalAnswerPulse * 0.45
          : beatPulse * (0.18 + combo.tier * 0.07);

        for (let i = 0; i < lay.edges.length; i++) {
          const edge = lay.edges[i];
          const mx = (edge.x1 + edge.x2) * 0.5;
          const my = (edge.y1 + edge.y2) * 0.5;
          const rp = sampleRipple(mx, my);

          const isQuestionEdge = edge.kind === 'question-inner' || edge.kind === 'question-outer';
          const isOuterPerimeter = edge.kind === 'outer' || edge.kind === 'question-outer';

          // Soft harmonic outer-seam combo aura double-stroke on tier >= 1 (zero shadowBlur)
          if (combo.tier >= 1 && isOuterPerimeter) {
            ctx.beginPath();
            ctx.moveTo(edge.x1, edge.y1);
            ctx.lineTo(edge.x2, edge.y2);
            ctx.lineWidth = 4.6 + combo.tier * 1.1;
            const haloA = (0.14 + combo.tier * 0.055) * (reduced ? 0.9 : 0.78 + beatPulse * 0.28);
            ctx.strokeStyle = `rgba(${combo.primaryRgb}, ${Math.min(0.45, haloA).toFixed(2)})`;
            ctx.stroke();
          }

          // Base luminous filament along recessed seam
          ctx.beginPath();
          ctx.moveTo(edge.x1, edge.y1);
          ctx.lineTo(edge.x2, edge.y2);
          ctx.lineWidth =
            edge.kind === 'inner' || edge.kind === 'question-inner' ? 2.4 : 2.1 + (combo.tier >= 2 ? 0.4 : 0);
          if (isQuestionEdge) {
            const qA =
              (edge.kind === 'question-inner' ? 0.48 : 0.62) +
              (st.questionActiveSlot !== null ? beatPulse * 0.22 : 0) +
              (combo.tier >= 2 ? beatPulse * 0.14 : 0);
            ctx.strokeStyle =
              combo.tier >= 3 && edge.kind === 'question-outer'
                ? `rgba(${combo.primaryRgb}, ${Math.min(0.95, qA).toFixed(2)})`
                : `rgba(${ar.seamQuestionRgb}, ${Math.min(0.94, qA).toFixed(2)})`;
            ctx.stroke();
          } else {
            const baseA =
              (edge.kind === 'inner' ? 0.32 : 0.44) + seamBoost * 0.45 + rp.energy * 0.55;
            if (rp.energy > 0.25 && rp.color !== ar.rippleDefault) {
              ctx.strokeStyle = rp.color;
              ctx.globalAlpha = Math.min(1, 0.5 + rp.energy * 0.5);
              ctx.stroke();
              ctx.globalAlpha = 1;
            } else {
              const seamRgb = isAnswer
                ? ar.seamAnswerRgb
                : combo.tier >= 2
                  ? combo.primaryRgb
                  : ar.seamIdleRgb;
              ctx.strokeStyle = `rgba(${seamRgb}, ${Math.min(0.96, baseA).toFixed(2)})`;
              ctx.stroke();
            }
          }

          // Traveling bright current packet(s) gliding through the seam (zero gradient allocation)
          if (!reduced) {
            const packetCount = combo.tier >= 2 ? 2 : 1;
            const dx = edge.x2 - edge.x1;
            const dy = edge.y2 - edge.y1;
            for (let pkt = 0; pkt < packetCount; pkt++) {
              const dir = pkt === 0 ? 1 : -1;
              const rawPhase = animTime * seamSpeed * dir + i * 0.29 + beatFloat * 0.08 + pkt * 0.5;
              const phase = ((rawPhase % 1) + 1) % 1;
              const tail = Math.max(0, phase - (0.24 + combo.tier * 0.025));
              const head = Math.min(1, phase + 0.04);
              const coreStart = Math.max(0, phase - 0.075);

              ctx.beginPath();
              ctx.moveTo(edge.x1 + dx * tail, edge.y1 + dy * tail);
              ctx.lineTo(edge.x1 + dx * head, edge.y1 + dy * head);
              ctx.lineWidth =
                edge.kind === 'inner' || edge.kind === 'question-inner' ? 4.0 : 3.5;
              ctx.strokeStyle =
                pkt === 1
                  ? `rgba(${combo.secondaryRgb}, 0.52)`
                  : isQuestionEdge
                    ? ar.packetQuestionRgba
                    : isAnswer
                      ? ar.packetAnswerRgba
                      : combo.tier >= 2
                        ? `rgba(${combo.primaryRgb}, 0.56)`
                        : ar.packetIdleRgba;
              ctx.stroke();

              ctx.beginPath();
              ctx.moveTo(edge.x1 + dx * coreStart, edge.y1 + dy * coreStart);
              ctx.lineTo(edge.x1 + dx * head, edge.y1 + dy * head);
              ctx.lineWidth =
                edge.kind === 'inner' || edge.kind === 'question-inner' ? 2.1 : 1.9;
              ctx.strokeStyle = isQuestionEdge
                ? ar.packetCoreQuestion
                : isAnswer
                  ? ar.packetCoreAnswer
                  : ar.packetCoreIdle;
              ctx.stroke();
            }
          }
        }

        // Tiny glowing junction pearls at hex vertices (question crown first, then answer cluster)
        if (lay.questionCells.length > 0) {
          ctx.fillStyle = ar.rivetQuestion;
          for (let i = 0; i < lay.questionCells.length; i++) {
            const verts = lay.questionCells[i].vertices;
            for (let v = 0; v < 6; v++) {
              ctx.beginPath();
              ctx.arc(verts[v].x, verts[v].y, 2.0, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
        ctx.fillStyle = isAnswer ? ar.rivetAnswer : ar.rivetIdle;
        const rivetR = isAnswer ? 2.4 : 1.9;
        for (let i = 0; i < lay.cells.length; i++) {
          const verts = lay.cells[i].vertices;
          for (let v = 0; v < 6; v++) {
            ctx.beginPath();
            ctx.arc(verts[v].x, verts[v].y, rivetR, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();

        if (kickScale !== 1) {
          ctx.restore();
        }

        // ------------------------------------------------------------------
        // LAYER 4.5: Orbiting bioluminescent pearls around hive (tier >= 2)
        // ------------------------------------------------------------------
        if (combo.tier >= 2 && !reduced) {
          const allOccupied =
            lay.questionCells.length > 0 ? [...lay.questionCells, ...lay.cells] : lay.cells;
          let sumX = 0;
          let sumY = 0;
          for (let i = 0; i < allOccupied.length; i++) {
            sumX += allOccupied[i].cx;
            sumY += allOccupied[i].cy;
          }
          const ocx = sumX / Math.max(1, allOccupied.length);
          const ocy = sumY / Math.max(1, allOccupied.length);
          const rx = Math.min(lay.width * 0.45, lay.hexWidth * 1.82);
          const ry = Math.min(lay.height * 0.46, lay.hexHeight * (lay.questionCells.length > 0 ? 1.95 : 1.55));
          const orbCount = combo.tier === 2 ? 3 : combo.tier === 3 ? 5 : 6;
          const speed = 0.85 + combo.tier * 0.24;

          ctx.save();
          ctx.lineCap = 'round';
          for (let k = 0; k < orbCount; k++) {
            const baseA = animTime * speed + (Math.PI * 2 * k) / orbCount;
            const colRgb = k % 2 === 0 ? combo.primaryRgb : combo.secondaryRgb;
            // Short silky comet tail behind each pearl
            ctx.beginPath();
            for (let t = 0; t <= 5; t++) {
              const a = baseA - t * 0.085;
              const px = ocx + Math.cos(a) * rx;
              const py = ocy + Math.sin(a) * ry;
              if (t === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.lineWidth = 3.0;
            ctx.strokeStyle = `rgba(${colRgb}, 0.28)`;
            ctx.stroke();

            const px = ocx + Math.cos(baseA) * rx;
            const py = ocy + Math.sin(baseA) * ry;
            const pr = 3.0 + (k % 2 === 0 ? 0.9 : 0) + beatPulse * 1.1;
            const colHex = k % 2 === 0 ? combo.primary : combo.secondary;
            if (fx.orbStyle === 'note' || fx.orbStyle === 'blossom') {
              ctx.save();
              ctx.translate(px, py);
              drawThemeMote(ctx, fx.orbStyle === 'note' ? 'disco' : 'bloom', pr * 2.2, animTime + k);
              ctx.restore();
            } else if (fx.orbStyle === 'diamond') {
              const tangent = Math.atan2(Math.cos(baseA) * ry, -Math.sin(baseA) * rx);
              ctx.save();
              ctx.translate(px, py);
              ctx.rotate(tangent);
              ctx.fillStyle = `rgba(${colRgb}, 0.42)`;
              ctx.beginPath();
              ctx.moveTo(pr * 2.7, 0);
              ctx.lineTo(0, pr * 1.45);
              ctx.lineTo(-pr * 2.7, 0);
              ctx.lineTo(0, -pr * 1.45);
              ctx.closePath();
              ctx.fill();
              ctx.fillStyle = '#fffdf2';
              ctx.beginPath();
              ctx.moveTo(pr * 1.55, 0);
              ctx.lineTo(0, pr * 0.72);
              ctx.lineTo(-pr * 1.55, 0);
              ctx.lineTo(0, -pr * 0.72);
              ctx.closePath();
              ctx.fill();
              ctx.restore();
            } else if (fx.orbStyle === 'star') {
              ctx.save();
              ctx.translate(px, py);
              ctx.rotate(animTime * 2.8 + k);
              ctx.fillStyle = colHex;
              ctx.beginPath();
              const outer = pr * 2.25;
              const inner = pr * 0.58;
              for (let p = 0; p < 8; p++) {
                const rr = p % 2 === 0 ? outer : inner;
                const aa = (Math.PI / 4) * p;
                if (p === 0) ctx.moveTo(Math.cos(aa) * rr, Math.sin(aa) * rr);
                else ctx.lineTo(Math.cos(aa) * rr, Math.sin(aa) * rr);
              }
              ctx.closePath();
              ctx.fill();
              ctx.fillStyle = '#ffffff';
              ctx.beginPath();
              ctx.arc(0, 0, pr * 0.75, 0, Math.PI * 2);
              ctx.fill();
              ctx.restore();
            } else {
              ctx.fillStyle = `rgba(${colRgb}, 0.34)`;
              ctx.beginPath();
              ctx.arc(px, py, pr * 2.1, 0, Math.PI * 2);
              ctx.fill();
              ctx.fillStyle = '#fffdf8';
              ctx.beginPath();
              ctx.arc(px, py, pr * 0.85, 0, Math.PI * 2);
              ctx.fill();
            }
          }
          ctx.restore();
        }

        // ------------------------------------------------------------------
        // LAYER 5A: Expanding shockwave rings (hex / starburst / circle+ticks)
        // ------------------------------------------------------------------
        const shockwaves = shockwavesRef.current;
        const mask = (th.id === 'disco' || th.id === 'bloom') &&
          (shockwaves.some(sw => sw.active) || sparksRef.current.some(sp => sp.active) || arcsRef.current.some(arc => arc.active));
        if (mask) {
          ctx.save();
          protectDigits(ctx, lay, [...lay.cells, ...lay.questionCells]);
        }
        for (let i = 0; i < shockwaves.length; i++) {
          const sw = shockwaves[i];
          if (!sw.active) continue;
          sw.age += dt;
          if (sw.age < sw.delay) continue;
          const t = (sw.age - sw.delay) / sw.duration;
          if (t >= 1) {
            sw.active = false;
            continue;
          }
          const eased = 1 - Math.pow(1 - t, 3);
          if (sw.hit && !reduced) drawHitFlare(ctx, sw.cx, sw.cy, lay.hexRadius, t, sw.color);
          const rNow = sw.startR + (sw.endR - sw.startR) * eased;
          const alpha = (1 - t) * (1 - t * 0.35);

          ctx.save();
          if (sw.hit && !reduced && th.id !== 'reef') {
            ctx.save();
            ctx.translate(sw.cx, sw.cy);
            drawImpactCrest(ctx, th.id, rNow, t);
            ctx.restore();
          }
          const traceShockwave = () => {
            ctx.beginPath();
            if (fx.shockwaveShape === 'record' || fx.shockwaveShape === 'flower') {
              traceStageRing(ctx, fx.shockwaveShape === 'flower', sw.cx, sw.cy, rNow, sw.rotation + t);
            } else if (fx.shockwaveShape === 'starburst') {
              const baseRot = sw.rotation + t * 0.35;
              for (let d = 0; d < 2; d++) {
                const rot = baseRot + (d * Math.PI) / 4;
                for (let v = 0; v < 4; v++) {
                  const a = rot + (v * Math.PI) / 2;
                  const px = sw.cx + rNow * Math.cos(a);
                  const py = sw.cy + rNow * Math.sin(a);
                  if (v === 0) ctx.moveTo(px, py);
                  else ctx.lineTo(px, py);
                }
                ctx.closePath();
              }
            } else if (fx.shockwaveShape === 'circle') {
              ctx.arc(sw.cx, sw.cy, rNow, 0, Math.PI * 2);
            } else {
              for (let v = 0; v < 6; v++) {
                const a = sw.rotation + (Math.PI / 180) * (60 * v - 90);
                const px = sw.cx + rNow * Math.cos(a);
                const py = sw.cy + rNow * Math.sin(a);
                if (v === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
              }
              ctx.closePath();
            }
          };

          traceShockwave();
          ctx.globalAlpha = alpha * 0.32;
          ctx.strokeStyle = sw.color;
          ctx.lineWidth = sw.lineWidth * (2.6 - t * 1.1);
          ctx.stroke();

          traceShockwave();
          ctx.globalAlpha = alpha * 0.92;
          ctx.strokeStyle = sw.color;
          ctx.lineWidth = Math.max(1.2, sw.lineWidth * (1 - t * 0.55));
          ctx.stroke();

          if (fx.shockwaveShape === 'circle') {
            ctx.beginPath();
            const tickRot = sw.rotation + t * 0.48;
            for (let k = 0; k < 6; k++) {
              const a = tickRot + (Math.PI / 3) * k;
              const ca = Math.cos(a);
              const sa = Math.sin(a);
              ctx.moveTo(sw.cx + ca * rNow * 0.88, sw.cy + sa * rNow * 0.88);
              ctx.lineTo(sw.cx + ca * rNow * 1.14, sw.cy + sa * rNow * 1.14);
            }
            ctx.lineCap = 'round';
            ctx.stroke();
          }

          traceShockwave();
          ctx.globalAlpha = alpha * 0.8;
          ctx.strokeStyle = sw.coreColor;
          ctx.lineWidth = Math.max(0.8, sw.lineWidth * 0.35 * (1 - t * 0.5));
          ctx.stroke();
          ctx.restore();
        }

        // ------------------------------------------------------------------
        // LAYER 5B: Luminous chain-link arcs (ribbon / crackling bolt / braid)
        // ------------------------------------------------------------------
        const arcs = arcsRef.current;
        const drawStarFlare = (sx: number, sy: number, r: number, rot = 0) => {
          ctx.save();
          ctx.translate(sx, sy);
          ctx.rotate(rot);
          ctx.beginPath();
          for (let p = 0; p < 8; p++) {
            const rr = p % 2 === 0 ? r : r * 0.28;
            const aa = (Math.PI / 4) * p;
            if (p === 0) ctx.moveTo(Math.cos(aa) * rr, Math.sin(aa) * rr);
            else ctx.lineTo(Math.cos(aa) * rr, Math.sin(aa) * rr);
          }
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        };
        for (let i = 0; i < arcs.length; i++) {
          const arc = arcs[i];
          if (!arc.active) continue;
          arc.age += dt;
          const p = arc.age / arc.duration;
          if (p >= 1) {
            arc.active = false;
            continue;
          }
          const tHead = reduced ? 1 : Math.min(1, p * 2.4);
          const tTail = reduced ? 0 : Math.max(0, (p - 0.34) * 1.55);
          if (tHead <= tTail + 0.01) continue;
          const fade = reduced ? 1 - p : p < 0.65 ? 1 : (1 - p) / 0.35;

          const sampleBez = (t: number) => {
            const inv = 1 - t;
            const x = inv * inv * arc.x0 + 2 * inv * t * arc.cx + t * t * arc.x1;
            const y = inv * inv * arc.y0 + 2 * inv * t * arc.cy + t * t * arc.y1;
            const tx = 2 * inv * (arc.cx - arc.x0) + 2 * t * (arc.x1 - arc.cx);
            const ty = 2 * inv * (arc.cy - arc.y0) + 2 * t * (arc.y1 - arc.cy);
            const len = Math.hypot(tx, ty) || 1;
            return { x, y, nx: -ty / len, ny: tx / len };
          };

          ctx.save();
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';

          if (fx.arcStyle === 'waveform' || fx.arcStyle === 'vine') {
            const music = fx.arcStyle === 'waveform';
            ctx.globalAlpha = fade;
            ctx.strokeStyle = arc.color;
            ctx.lineWidth = arc.width;
            ctx.beginPath();
            for (let j = 0; j <= 32; j++) {
              const u = j / 32;
              const pt = sampleBez(tTail + (tHead - tTail) * u);
              const offset = Math.sin(u * Math.PI) * Math.sin(u * Math.PI * 2 * (music ? 7 : 1.5) - animTime * 7) * 10;
              ctx.lineTo(pt.x + pt.nx * offset, pt.y + pt.ny * offset);
            }
            ctx.stroke();
            ctx.lineWidth *= .34;
            ctx.strokeStyle = '#fff';
            ctx.stroke();
            if (!reduced) {
              const head = sampleBez(tHead);
              ctx.translate(head.x, head.y);
              drawThemeMote(ctx, music ? 'disco' : 'bloom', 8, animTime);
            }
          } else if (fx.arcStyle === 'bolt') {
            const steps = 12;
            const stepTick = Math.floor(animTime * 18);
            const traceBolt = () => {
              ctx.beginPath();
              for (let s = 0; s <= steps; s++) {
                const frac = s / steps;
                const t = tTail + (tHead - tTail) * frac;
                const pt = sampleBez(t);
                const taper = Math.sin(frac * Math.PI);
                const jitter =
                  reduced
                    ? 0
                    : Math.sin(arc.seed + s * 2.9 + stepTick * 1.7) *
                      (8 + (s % 3) * 3) *
                      taper;
                const px = pt.x + pt.nx * jitter;
                const py = pt.y + pt.ny * jitter;
                if (s === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
              }
            };
            ctx.lineJoin = 'miter';
            traceBolt();
            ctx.globalAlpha = fade * 0.28;
            ctx.strokeStyle = arc.color;
            ctx.lineWidth = arc.width * 2.8;
            ctx.stroke();

            traceBolt();
            ctx.globalAlpha = fade * 0.94;
            ctx.strokeStyle = arc.color;
            ctx.lineWidth = arc.width * 0.95;
            ctx.stroke();

            traceBolt();
            ctx.globalAlpha = fade;
            ctx.strokeStyle = '#fffdf2';
            ctx.lineWidth = Math.max(1.3, arc.width * 0.42);
            ctx.stroke();

            if (!reduced && tHead < 0.98) {
              const hd = sampleBez(tHead);
              ctx.globalAlpha = fade * 0.55;
              ctx.fillStyle = arc.color;
              drawStarFlare(hd.x, hd.y, arc.width * 3.1, animTime * 6);
              ctx.globalAlpha = fade;
              ctx.fillStyle = '#ffffff';
              drawStarFlare(hd.x, hd.y, arc.width * 1.55, animTime * 6 + Math.PI / 4);
            }
          } else {
            const steps = 16;
            const traceSmooth = () => {
              ctx.beginPath();
              for (let s = 0; s <= steps; s++) {
                const t = tTail + ((tHead - tTail) * s) / steps;
                const pt = sampleBez(t);
                if (s === 0) ctx.moveTo(pt.x, pt.y);
                else ctx.lineTo(pt.x, pt.y);
              }
            };
            traceSmooth();
            ctx.globalAlpha = fade * (fx.arcStyle === 'braid' ? 0.24 : 0.26);
            ctx.strokeStyle = arc.color;
            ctx.lineWidth = arc.width * (fx.arcStyle === 'braid' ? 2.2 : 2.6);
            ctx.stroke();

            traceSmooth();
            ctx.globalAlpha = fade * 0.88;
            ctx.strokeStyle = arc.color;
            ctx.lineWidth = arc.width * (fx.arcStyle === 'braid' ? 0.82 : 1);
            ctx.stroke();

            traceSmooth();
            ctx.globalAlpha = fade * 0.96;
            ctx.strokeStyle = arc.coreColor;
            ctx.lineWidth = Math.max(1.2, arc.width * 0.36);
            ctx.stroke();

            if (fx.arcStyle === 'braid') {
              // Counter-wound sinusoidal stardust filament + twinkling sparkles
              const braidSteps = 20;
              ctx.beginPath();
              for (let s = 0; s <= braidSteps; s++) {
                const frac = s / braidSteps;
                const t = tTail + (tHead - tTail) * frac;
                const pt = sampleBez(t);
                const wave = reduced ? 0 : Math.sin(t * Math.PI * 5 - animTime * 7.5) * 6.5 * Math.sin(frac * Math.PI);
                const px = pt.x + pt.nx * wave;
                const py = pt.y + pt.ny * wave;
                if (s === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
              }
              ctx.globalAlpha = fade * 0.78;
              ctx.strokeStyle = arc.coreColor;
              ctx.lineWidth = Math.max(1.4, arc.width * 0.42);
              ctx.stroke();

              if (!reduced) {
                for (let k = 1; k <= 4; k++) {
                  const tk = tTail + ((tHead - tTail) * k) / 4.3;
                  const pt = sampleBez(tk);
                  const twinkle = 0.55 + 0.45 * Math.sin(animTime * 14 + k * 2.1 + arc.seed);
                  const waveOff = Math.sin(tk * Math.PI * 5 - animTime * 7.5) * 5.2;
                  ctx.globalAlpha = fade * twinkle * 0.92;
                  ctx.fillStyle = k % 2 === 0 ? '#ffffff' : arc.color;
                  drawStarFlare(
                    pt.x + pt.nx * waveOff,
                    pt.y + pt.ny * waveOff,
                    arc.width * (1.2 + twinkle * 0.65),
                    k * 0.6
                  );
                }
              }
            } else if (!reduced && tHead < 0.98) {
              // Bright leading pearl bead traveling along the ribbon chain arc
              const hd = sampleBez(tHead);
              ctx.globalAlpha = fade * 0.45;
              ctx.fillStyle = arc.color;
              ctx.beginPath();
              ctx.arc(hd.x, hd.y, arc.width * 2.1, 0, Math.PI * 2);
              ctx.fill();
              ctx.globalAlpha = fade;
              ctx.fillStyle = '#ffffff';
              ctx.beginPath();
              ctx.arc(hd.x, hd.y, arc.width * 0.9, 0, Math.PI * 2);
              ctx.fill();
            }
          }
          ctx.restore();
        }

        // ------------------------------------------------------------------
        // LAYER 5C: Pooled multi-shape particles (diamond, star, bubble, streak, ember, petal)
        // ------------------------------------------------------------------
        const sparks = sparksRef.current;
        for (let i = 0; i < sparks.length; i++) {
          const sp = sparks[i];
          if (!sp.active) continue;
          sp.age += dt;
          if (sp.age >= sp.life) {
            sp.active = false;
            continue;
          }
          const dragMul = Math.max(0.2, 1 - dt * sp.drag);
          sp.vx *= dragMul;
          sp.vy = sp.vy * dragMul + sp.gravity * dt;
          const wobble =
            sp.shape === 'bubble'
              ? Math.sin(animTime * 8 + sp.wobblePhase) * 24 * dt
              : sp.shape === 'ember'
                ? Math.sin(animTime * 11 + sp.wobblePhase) * 34 * dt
                : sp.shape === 'petal'
                  ? Math.sin(animTime * 5.5 + sp.wobblePhase) * 28 * dt
                  : 0;
          sp.x += sp.vx * dt + wobble;
          sp.y += sp.vy * dt;
          sp.rot += sp.vrot * dt;

          const alpha = 1 - sp.age / sp.life;
          const sz = sp.size * (sp.shape === 'bubble' ? 0.72 + 0.35 * (1 - alpha) : 0.45 + 0.55 * alpha);

          ctx.save();
          ctx.globalAlpha = sp.shape === 'bubble' ? alpha * 0.85 : alpha;
          ctx.translate(sp.x, sp.y);
          if (sp.shape === 'bubble') {
            ctx.beginPath();
            ctx.arc(0, 0, sz, 0, Math.PI * 2);
            ctx.strokeStyle = sp.color;
            ctx.lineWidth = 1.6;
            ctx.stroke();
            ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
            ctx.beginPath();
            ctx.arc(-sz * 0.32, -sz * 0.32, Math.max(0.9, sz * 0.26), 0, Math.PI * 2);
            ctx.fill();
          } else if (sp.shape === 'note' || sp.shape === 'blossom') {
            drawThemeMote(ctx, sp.shape === 'note' ? 'disco' : 'bloom', sz * 1.35, sp.rot + sp.age * 6);
          } else if (sp.shape === 'ember' || sp.shape === 'petal') {
            drawThemeMote(ctx, sp.shape === 'ember' ? 'ember' : 'aurora', sz, sp.rot + sp.age * 10);
          } else if (sp.shape === 'star') {
            ctx.rotate(sp.rot);
            ctx.fillStyle = sp.color;
            const inner = sz * 0.32;
            ctx.beginPath();
            for (let p = 0; p < 8; p++) {
              const r = p % 2 === 0 ? sz * 1.45 : inner;
              const a = (Math.PI / 4) * p;
              if (p === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
              else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
            }
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.arc(0, 0, inner * 0.9, 0, Math.PI * 2);
            ctx.fill();
          } else if (sp.shape === 'streak') {
            ctx.rotate(Math.atan2(sp.vy, sp.vx));
            ctx.fillStyle = sp.color;
            ctx.beginPath();
            ctx.ellipse(0, 0, sz * 1.85, Math.max(1.2, sz * 0.32), 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.ellipse(sz * 0.45, 0, sz * 0.75, Math.max(0.8, sz * 0.18), 0, 0, Math.PI * 2);
            ctx.fill();
          } else {
            ctx.rotate(Math.PI / 4 + sp.rot * 0.35);
            ctx.fillStyle = sp.color;
            ctx.fillRect(-sz, -sz, sz * 2, sz * 2);
          }
          ctx.restore();
        }

        if (mask) ctx.restore();

        // ------------------------------------------------------------------
        // LAYER 5D: Floating on-canvas combo & milestone callouts
        // ------------------------------------------------------------------
        const popups = popupsRef.current;
        for (let i = 0; i < popups.length; i++) {
          const pp = popups[i];
          if (!pp.active) continue;
          pp.age += dt;
          const t = pp.age / pp.duration;
          if (t >= 1) {
            pp.active = false;
            continue;
          }
          const riseEase = 1 - Math.pow(1 - t, 2.4);
          const py = pp.y - pp.risePx * riseEase;
          const popScale = reduced
            ? 1
            : t < 0.18
              ? 0.62 + (t / 0.18) * 0.54
              : t < 0.32
                ? 1.16 - ((t - 0.18) / 0.14) * 0.16
                : 1;
          const alpha = t < 0.1 ? t / 0.1 : t < 0.68 ? 1 : (1 - t) / 0.32;

          ctx.save();
          ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
          ctx.translate(pp.x, py);
          ctx.scale(popScale, popScale);
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.lineJoin = 'round';

          ctx.font = `900 ${Math.round(pp.fontSize)}px "Avenir Next Rounded", "Avenir Next", "Nunito", "Trebuchet MS", "Segoe UI", ui-rounded, system-ui, sans-serif`;
          ctx.lineWidth = Math.max(5, pp.fontSize * 0.24);
          ctx.strokeStyle = ar.popupStroke;
          ctx.strokeText(pp.primaryText, 0, 0);
          ctx.fillStyle = pp.primaryColor;
          ctx.fillText(pp.primaryText, 0, 0);

          if (pp.secondaryText) {
            const subSize = Math.round(pp.isBanner ? pp.fontSize * 0.5 : pp.fontSize * 0.58);
            const subY = pp.fontSize * 0.72;
            ctx.font = `800 ${subSize}px "Avenir Next Rounded", "Avenir Next", "Nunito", "Trebuchet MS", "Segoe UI", ui-rounded, system-ui, sans-serif`;
            ctx.lineWidth = Math.max(3.5, subSize * 0.24);
            ctx.strokeStyle = ar.popupSubStroke;
            ctx.strokeText(pp.secondaryText, 0, subY);
            ctx.fillStyle = pp.secondaryColor;
            ctx.fillText(pp.secondaryText, 0, subY);
          }
          ctx.restore();
        }

        // Keep animating only when active (stop loop cleanly when paused or static reduced-motion)
        if (!st.paused && (!reduced || hasTransient)) {
          schedule();
        }
      };

      schedule();
      return () => {
        wakeRef.current = null;
        if (rafId) window.cancelAnimationFrame(rafId);
      };
    }, []);

    // Trigger crisp per-slot pop-in whenever a reserved question tile reveals a new piece
    useEffect(() => {
      const prev = prevQSlotsRef.current;
      const keyChanged = prevQKeyRef.current !== questionKey;
      prevQKeyRef.current = questionKey;
      let changed = false;
      for (let s = 0; s < 3; s++) {
        const nextVal = questionSlots[s];
        if (nextVal !== null && nextVal !== '' && (nextVal !== prev[s] || keyChanged)) {
          if (questionMode !== 'showcase' && interactiveMode === 'play') {
            qPopRef.current[s] = 0;
            changed = true;
          }
        }
        prev[s] = nextVal;
      }
      if (changed) wakeRef.current?.();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [questionSlots[0], questionSlots[1], questionSlots[2], questionKey, questionMode, interactiveMode]);

    // Wake renderer immediately on any state/layout change (for paused & reduced-motion frames)
    useEffect(() => {
      wakeRef.current?.();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [
      layout,
      choices,
      questionSlots[0],
      questionSlots[1],
      questionSlots[2],
      questionActiveSlot,
      questionMode,
      isAnswerWindow,
      outcome,
      tappedIndex,
      revealCorrectIndex,
      streak,
      theme,
      hoveredIndex,
      focusedIndex,
      paused,
      reducedMotion,
    ]);

    const questionSlotTestIds = ['expr-a', 'expr-op', 'expr-b'] as const;
    const activeComboTier = interactiveMode === 'play' ? getComboTier(streak, theme).tier : 0;

    return (
      <div
        ref={containerRef}
        data-testid="honeycomb-arena"
        role={interactiveMode === 'showcase' ? 'group' : undefined}
        aria-label={interactiveMode === 'showcase' ? `Try ${questionSlots.join(' ')}` : undefined}
        data-theme={theme}
        data-cell-count={cellCount}
        data-has-question-slots={layout.questionCells.length === 3 ? 'true' : 'false'}
        data-answer-window={isAnswerWindow ? 'true' : 'false'}
        data-combo-tier={activeComboTier}
        className={`relative select-none touch-manipulation ${className}`}
      >
        <canvas
          ref={canvasRef}
          className="absolute inset-0 w-full h-full pointer-events-none"
          aria-hidden="true"
        />

        {interactiveMode === 'showcase' && (
          <span role="status" className="sr-only">
            {outcome === 'correct' ? 'Correct!' : outcome === 'wrong' ? 'Try again' : ''}
          </span>
        )}

        {/* Non-interactive DOM anchors over the 3 reserved question tiles (never focusable buttons) */}
        {layout.questionCells.map((qCell) => {
          const val = questionSlots[qCell.index] ?? '';
          const isRevealed = val !== '';
          return (
            <div
              key={`q-${cellCount}-${qCell.index}`}
              data-testid={`question-cell-${qCell.index}`}
              data-slot-value={val}
              aria-hidden="true"
              className="absolute pointer-events-none"
              style={{
                left: `${qCell.cx - layout.hexWidth / 2}px`,
                top: `${qCell.cy - layout.hexHeight / 2}px`,
                width: `${layout.hexWidth}px`,
                height: `${layout.hexHeight}px`,
              }}
            >
              {interactiveMode === 'play' && questionMode === 'question' && (
                <span data-testid={questionSlotTestIds[qCell.index]} className="sr-only">
                  {isRevealed ? val : ''}
                </span>
              )}
            </div>
          );
        })}

        {/* Exact hex-clipped native buttons for answer tiles only (crisp accessibility & touch) */}
        {layout.cells.map((cell) => {
          const val = choices !== null ? choices[cell.index] : undefined;
          const label = val === undefined
            ? `Tile ${cell.index + 1}`
            : `Answer ${val}, tile ${cell.index + 1}`;
          const btnW = layout.hexWidth;
          const btnH = layout.hexHeight;

          return (
            <button
              key={`${cellCount}-${cell.index}`}
              type="button"
              disabled={disabled}
              data-testid={`hex-cell-${cell.index}`}
              data-cell-index={cell.index}
              data-choice={val !== undefined ? String(val) : ''}
              aria-label={label}
              tabIndex={interactiveMode === 'play' || (!paused && val !== undefined) ? 0 : -1}
              onPointerEnter={() => setHoveredIndex(cell.index)}
              onPointerLeave={() =>
                setHoveredIndex((prev) => (prev === cell.index ? null : prev))
              }
              onFocus={() => setFocusedIndex(cell.index)}
              onBlur={() => setFocusedIndex((prev) => (prev === cell.index ? null : prev))}
              onPointerDown={(e) => {
                // Let a swipe cancel the browser click on the mode carousel.
                // Keep latency-sensitive in-game taps on pointerdown.
                if (disabled || interactiveMode === 'showcase') return;
                if (e.button !== 0 && e.pointerType === 'mouse') return;
                lastPointerDownRef.current = performance.now();
                onCellTap(cell.index);
              }}
              onClick={() => {
                if (disabled) return;
                // Avoid double-triggering after pointerdown; still handles keyboard Enter/Space & synthetic clicks
                if (interactiveMode === 'play' && performance.now() - lastPointerDownRef.current < 320) return;
                onCellTap(cell.index);
              }}
              className="absolute border-0 p-0 bg-transparent focus-visible:outline-none disabled:cursor-default"
              style={{
                left: `${cell.cx - btnW / 2}px`,
                top: `${cell.cy - btnH / 2}px`,
                width: `${btnW}px`,
                height: `${btnH}px`,
                clipPath: POINTY_HEX_CLIP_PATH,
                WebkitClipPath: POINTY_HEX_CLIP_PATH,
              }}
            >
              <span className="sr-only">{val !== undefined ? val : label}</span>
            </button>
          );
        })}
      </div>
    );
  }
);

HoneycombArena.displayName = 'HoneycombArena';
