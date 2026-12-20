import React, { useEffect, useImperativeHandle, useRef } from 'react';
import {
  buildPrismHexLayout,
  flatHexVertices,
  getShowcaseSequenceWave,
  type PrismClusterLayout,
  type SequenceTimingTier,
} from '../game/sequence';
import { DEFAULT_THEME_ID, type SequenceRule, type ThemeId } from '../game/types';
import { drawThemeMote } from './themeImpact';
import { drawDialSweep, drawPulseImpact, impactDuration, pulseColors, type DialSweep } from './pulseImpact';

export interface SequenceHitFxPayload {
  tileIndex: number;
  prevTileIndex: number | null;
  value: number;
  stepInWave: number; // 0..6
  tier: SequenceTimingTier;
  points: number;
  streak: number;
  isWaveClear: boolean;
  waveNumber: number;
  waveBonus?: number;
  chainLevelUp?: boolean;
}

export interface SequenceArenaHandle {
  triggerHit: (payload: SequenceHitFxPayload) => void;
  triggerWrong: (tileIndex: number, expectedTileIndex: number | null) => void;
  triggerWaveDeal: (waveNumber: number) => void;
  triggerThemePulse: () => void;
  resetChain: () => void;
}

interface SequenceArenaProps {
  waveNumber: number;
  rule: SequenceRule;
  tiles: number[]; // length 7
  litOrder: number[]; // ordered tile indices already hit in current wave
  hintTileIndex?: number | null;
  streak?: number;
  theme?: ThemeId;
  disabled?: boolean;
  paused?: boolean;
  interactiveMode?: 'play' | 'showcase';
  reducedMotion?: boolean;
  getBeatPulse?: () => number;
  getBeatFloat?: () => number;
  onTileTap?: (tileIndex: number) => void;
  className?: string;
}

interface ReactorPalette {
  core: string;
  coreRgb: string;
  secondary: string;
  secondaryRgb: string;
  prism: string;
  prismRgb: string;
  gold: string;
  tileTop: string;
  tileMid: string;
  tileBot: string;
  tileLitTop: string;
  tileLitBot: string;
  bezelIdle: string;
  ringTrack: string;
  numeral: string;
  numeralLit: string;
  wrong: string;
  wrongRgb: string;
  keyBadge: string;
}

const REACTOR_PALETTES: Record<ThemeId, ReactorPalette> = {
  reef: {
    core: '#3ef6ff',
    coreRgb: '62, 246, 255',
    secondary: '#7dffab',
    secondaryRgb: '125, 255, 171',
    prism: '#ff6ae6',
    prismRgb: '255, 106, 230',
    gold: '#ffe169',
    tileTop: '#0e283b',
    tileMid: '#071929',
    tileBot: '#040e19',
    tileLitTop: '#164d63',
    tileLitBot: '#092538',
    bezelIdle: 'rgba(84, 214, 232, 0.34)',
    ringTrack: 'rgba(62, 246, 255, 0.16)',
    numeral: '#f2fcff',
    numeralLit: '#ffffff',
    wrong: '#ff6b8b',
    wrongRgb: '255, 107, 139',
    keyBadge: 'rgba(182, 238, 250, 0.82)',
  },
  ember: {
    core: '#ffd84d',
    coreRgb: '255, 216, 77',
    secondary: '#ff7048',
    secondaryRgb: '255, 112, 72',
    prism: '#66ecff',
    prismRgb: '102, 236, 255',
    gold: '#fff08a',
    tileTop: '#2e1318',
    tileMid: '#1d0a0f',
    tileBot: '#110509',
    tileLitTop: '#592519',
    tileLitBot: '#2e1010',
    bezelIdle: 'rgba(255, 186, 98, 0.36)',
    ringTrack: 'rgba(255, 188, 92, 0.18)',
    numeral: '#fff7eb',
    numeralLit: '#ffffff',
    wrong: '#ff527e',
    wrongRgb: '255, 82, 126',
    keyBadge: 'rgba(255, 226, 186, 0.82)',
  },
  aurora: {
    core: '#4effc7',
    coreRgb: '78, 255, 199',
    secondary: '#be7aff',
    secondaryRgb: '190, 122, 255',
    prism: '#ff74bc',
    prismRgb: '255, 116, 188',
    gold: '#ffe985',
    tileTop: '#1d1244',
    tileMid: '#120a2c',
    tileBot: '#090418',
    tileLitTop: '#2a3e62',
    tileLitBot: '#1c184e',
    bezelIdle: 'rgba(166, 146, 255, 0.38)',
    ringTrack: 'rgba(128, 255, 224, 0.18)',
    numeral: '#f5f1ff',
    numeralLit: '#ffffff',
    wrong: '#ff6e9c',
    wrongRgb: '255, 110, 156',
    keyBadge: 'rgba(226, 214, 255, 0.82)',
  },
  disco: {
    core: '#39faff', coreRgb: '57, 250, 255',
    secondary: '#ff61cf', secondaryRgb: '255, 97, 207',
    prism: '#ff388c', prismRgb: '255, 56, 140', gold: '#fff35b',
    tileTop: '#281a73', tileMid: '#140936', tileBot: '#08051f',
    tileLitTop: '#0d397b', tileLitBot: '#150c52',
    bezelIdle: '#44deff98', ringTrack: '#ff43dc64',
    numeral: '#fefaff', numeralLit: '#ffffff', keyBadge: '#dfe3ff',
    wrong: '#ff6177', wrongRgb: '255, 97, 119',
  },
  bloom: {
    core: '#ffabc1', coreRgb: '255, 171, 193',
    secondary: '#78ffd0', secondaryRgb: '120, 255, 208',
    prism: '#ff698c', prismRgb: '255, 105, 140', gold: '#ffe29a',
    tileTop: '#14564b', tileMid: '#0b3435', tileBot: '#03191d',
    tileLitTop: '#734153', tileLitBot: '#3f1633',
    bezelIdle: '#ffe29a93', ringTrack: '#ffabd570',
    numeral: '#fff7ec', numeralLit: '#ffffff', keyBadge: '#fff0d5',
    wrong: '#ff5779', wrongRgb: '255, 87, 121',
  },
};

interface Shockwave {
  x: number;
  y: number;
  age: number;
  duration: number;
  startR: number;
  endR: number;
  color: string;
  rgb: string;
  chromatic: boolean;
  hex: boolean;
  width: number;
}

interface PrismParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  duration: number;
  size: number;
  rot: number;
  vRot: number;
  color: string;
  kind: 'shard' | 'diamond' | 'spark';
}

interface TileAnim {
  press: number; // 0..1 downward spring
  vel: number;
  flash: number; // 0..1 hit glow
  flashColor: string;
  shake: number; // 0..1 error wobble
  dealDelay: number; // seconds before flip reveal starts
  dealProgress: number; // 0..1 flip reveal (1 = settled)
  ripple: number; // 0..1 neighbor rim pulse
  rippleColor: string;
  grade: SequenceTimingTier | null;
  gradeLife: number;
}

function makeTileAnims(): TileAnim[] {
  return Array.from({ length: 7 }, () => ({
    press: 0,
    vel: 0,
    flash: 0,
    flashColor: '#3ef6ff',
    shake: 0,
    dealDelay: 0,
    dealProgress: 1,
    ripple: 0,
    rippleColor: '#3ef6ff',
    grade: null,
    gradeLife: 0,
  }));
}

function tracePoly(ctx: CanvasRenderingContext2D, pts: { x: number; y: number }[]): void {
  if (pts.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
}

function colorForStep(step: number, pal: ReactorPalette): { hex: string; rgb: string } {
  const cycle = [
    { hex: pal.core, rgb: pal.coreRgb },
    { hex: pal.secondary, rgb: pal.secondaryRgb },
    { hex: pal.prism, rgb: pal.prismRgb },
  ];
  return cycle[Math.abs(step) % cycle.length];
}

function hitTestPrism(layout: PrismClusterLayout, x: number, y: number): number | null {
  let bestIdx: number | null = null;
  let bestDist = Infinity;
  const maxHitR = layout.hexRadius * 1.04;
  for (const cell of layout.cells) {
    const dx = x - cell.cx;
    const dy = y - cell.cy;
    const dist = Math.hypot(dx, dy);
    if (dist <= maxHitR && dist < bestDist) {
      bestDist = dist;
      bestIdx = cell.index;
    }
  }
  return bestIdx;
}

export const SequenceArena = React.forwardRef<SequenceArenaHandle, SequenceArenaProps>(
  (
    {
      waveNumber,
      rule,
      tiles,
      litOrder,
      hintTileIndex = null,
      streak = 0,
      theme = DEFAULT_THEME_ID,
      disabled = false,
      paused = false,
      interactiveMode = 'play',
      reducedMotion = false,
      getBeatPulse,
      getBeatFloat,
      onTileTap,
      className = '',
    },
    ref
  ) => {
    const wrapperRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const layoutRef = useRef<PrismClusterLayout | null>(null);
    const hoveredRef = useRef<number | null>(null);

    const propsRef = useRef({
      waveNumber,
      rule,
      tiles,
      litOrder,
      hintTileIndex,
      streak,
      theme,
      disabled,
      paused,
      interactiveMode,
      reducedMotion,
      getBeatPulse,
      getBeatFloat,
      onTileTap,
    });
    propsRef.current = {
      waveNumber,
      rule,
      tiles,
      litOrder,
      hintTileIndex,
      streak,
      theme,
      disabled,
      paused,
      interactiveMode,
      reducedMotion,
      getBeatPulse,
      getBeatFloat,
      onTileTap,
    };

    const showcaseCacheRef = useRef<{ rule: SequenceRule; wave: ReturnType<typeof getShowcaseSequenceWave> } | null>(null);
    const getShowcase = (r: SequenceRule) => {
      if (!showcaseCacheRef.current || showcaseCacheRef.current.rule !== r) {
        showcaseCacheRef.current = { rule: r, wave: getShowcaseSequenceWave(r) };
      }
      return showcaseCacheRef.current.wave;
    };

    const animRef = useRef<{
      time: number;
      sweep: DialSweep | null;
      ringBurst: number;
      themeFlash: number;
      tiles: TileAnim[];
      waves: Shockwave[];
      particles: PrismParticle[];
      // Showcase autonomous demo state
      scRule: SequenceRule;
      scTimer: number;
      scLit: number[];
      scStep: number;
      lastRenderedPausedKey: string;
    }>({
      time: 0,
      sweep: null,
      ringBurst: 0,
      themeFlash: 0,
      tiles: makeTileAnims(),
      waves: [],
      particles: [],
      scRule: rule,
      scTimer: 0.25,
      scLit: [],
      scStep: 0,
      lastRenderedPausedKey: '',
    });

    const spawnBurst = (
      cx: number,
      cy: number,
      color: string,
      secondary: string,
      count: number,
      radius: number
    ) => {
      const st = animRef.current;
      if (propsRef.current.reducedMotion) return;
      for (let i = 0; i < count; i++) {
        const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
        const speed = radius * (2.5 + Math.random() * 6);
        const kindRoll = Math.random();
        st.particles.push({
          x: cx + Math.cos(ang) * radius * 0.8,
          y: cy + Math.sin(ang) * radius * 0.8,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed,
          age: 0,
          duration: 0.4 + Math.random() * 0.29,
          size: radius * (0.055 + kindRoll * 0.095),
          rot: ang,
          vRot: (Math.random() - 0.5) * 9,
          color: i % 3 === 0 ? '#ffffff' : i % 2 === 0 ? color : secondary,
          kind: kindRoll > 0.62 ? 'shard' : kindRoll > 0.28 ? 'diamond' : 'spark',
        });
      }
      if (st.particles.length > 220) {
        st.particles.splice(0, st.particles.length - 220);
      }
    };

    const triggerHitInternal = (payload: SequenceHitFxPayload) => {
      const lay = layoutRef.current;
      const st = animRef.current;
      const pal = REACTOR_PALETTES[propsRef.current.theme];
      const reduced = propsRef.current.reducedMotion;
      const stepColor = colorForStep(payload.stepInWave, pal);
      const inPlay = propsRef.current.interactiveMode === 'play';
      const ta = st.tiles[payload.tileIndex];
      const cell = lay?.cells[payload.tileIndex];
      if (!ta || !lay || !cell) return;
      const perfect = payload.tier === 'perfect';
      const timed = payload.tier !== 'good';
      const colors = pulseColors[propsRef.current.theme];
      const color = perfect ? pal.gold : timed ? colors.great : stepColor.hex;
      ta.press = reduced ? 0 : perfect ? .95 : timed ? .7 : .4;
      ta.vel = 0;
      ta.flash = perfect ? 1 : timed ? .72 : .25;
      ta.flashColor = color;
      ta.grade = payload.tier;
      ta.gradeLife = impactDuration[payload.tier];
      if (reduced) return;

      if (timed) {
        spawnBurst(cell.cx, cell.cy, color, perfect ? colors.sparks : pal.core,
          inPlay ? (perfect ? 34 : 19) : 8, cell.radius);

        // Light the adjacent seams without pointing out the next answer.
        for (const neighbor of lay.cells) {
          if (neighbor === cell || Math.hypot(neighbor.cx - cell.cx, neighbor.cy - cell.cy) > cell.radius * 2.1) continue;
          const edge = st.tiles[neighbor.index];
          edge.ripple = perfect ? .92 : .5;
          edge.rippleColor = color;
        }
      }
      if (!inPlay) {
        if (payload.isWaveClear) st.ringBurst = .55;
        return;
      }

      if (perfect || payload.isWaveClear) {
        st.sweep = {
          age: 0,
          angle: cell.isCenter ? -Math.PI / 2 : Math.atan2(cell.cy - lay.centerY, cell.cx - lay.centerX),
          color: payload.isWaveClear ? pal.core : color,
          accent: payload.isWaveClear ? pal.prism : colors.sweep,
          clear: payload.isWaveClear,
        };
      }
      if (payload.chainLevelUp) {
        st.ringBurst = Math.max(st.ringBurst, 0.86);
      }
      if (payload.isWaveClear) {
        st.ringBurst = 1.2;
        st.waves.push({
          x: lay.centerX, y: lay.centerY, age: 0, duration: 0.56,
          startR: lay.ringRadius * 0.88, endR: lay.ringRadius * 1.10,
          color: pal.gold, rgb: pal.prismRgb, chromatic: false, hex: true, width: 3.4,
        });
        // Fire from the entire dial so the finale surrounds the freshly dealt tiles.
        for (let i = 0; i < 12; i++) {
          const a = i * Math.PI / 6;
          spawnBurst(lay.centerX + Math.cos(a) * lay.ringRadius,
            lay.centerY + Math.sin(a) * lay.ringRadius, pal.gold, i % 2 ? pal.core : pal.prism,
            6, lay.hexRadius * .85);
        }
      }

    };

    useImperativeHandle(ref, () => ({
      triggerHit: triggerHitInternal,
      triggerWrong: (tileIndex, expectedTileIndex) => {
        const st = animRef.current;
        const pal = REACTOR_PALETTES[propsRef.current.theme];
        const ta = st.tiles[tileIndex];
        if (ta) {
          ta.shake = 1;
          ta.flash = 0.85;
          ta.flashColor = pal.wrong;
          ta.grade = null;
          ta.gradeLife = 0;
        }
        if (expectedTileIndex !== null && st.tiles[expectedTileIndex]) {
          st.tiles[expectedTileIndex].ripple = 0.95;
          st.tiles[expectedTileIndex].rippleColor = pal.gold;
        }
        if (layoutRef.current && !propsRef.current.reducedMotion) {
          const cell = layoutRef.current.cells[tileIndex];
          if (cell) {
            st.waves.push({
              x: cell.cx,
              y: cell.cy,
              age: 0,
              duration: 0.34,
              startR: cell.radius * 0.65,
              endR: cell.radius * 1.45,
              color: pal.wrong,
              rgb: pal.wrongRgb,
              chromatic: false,
              hex: true,
              width: 3,
            });
          }
        }
      },
      triggerWaveDeal: () => {
        const st = animRef.current;
        const reduced = propsRef.current.reducedMotion;
        st.tiles.forEach((ta, i) => {
          ta.dealDelay = reduced ? 0 : i * 0.036;
          ta.dealProgress = reduced ? 1 : 0;
          ta.flash = reduced ? 0 : 0.20;
          ta.grade = null;
          ta.gradeLife = 0;
        });
      },
      triggerThemePulse: () => {
        const st = animRef.current;
        st.themeFlash = 1;
        st.ringBurst = Math.max(st.ringBurst, 0.85);
      },
      resetChain: () => {
        const st = animRef.current;
        st.sweep = null;
        st.waves = [];
        st.particles = [];
        st.ringBurst = 0;
        st.tiles = makeTileAnims();
      },
    }));

    useEffect(() => {
      const wrapper = wrapperRef.current;
      const canvas = canvasRef.current;
      if (!wrapper || !canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      let width = 360;
      let height = 360;
      let dpr = Math.min(window.devicePixelRatio || 1, 2);

      const resize = () => {
        const rect = wrapper.getBoundingClientRect();
        width = Math.max(200, Math.floor(rect.width));
        height = Math.max(200, Math.floor(rect.height));
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
        canvas.style.width = `${width}px`;
        canvas.style.height = `${height}px`;
        const isShowcase = propsRef.current.interactiveMode === 'showcase';
        layoutRef.current = buildPrismHexLayout(width, height, isShowcase ? 10 : 14, isShowcase);
      };

      resize();
      const ro = new ResizeObserver(resize);
      ro.observe(wrapper);

      let rafId = 0;
      let lastTs = performance.now();
      let cachedGradKey = '';
      let cachedOuterGradIdle: CanvasGradient | null = null;
      let cachedOuterGradHint: CanvasGradient | null = null;
      let cachedFaceIdle: CanvasGradient | null = null;
      let cachedFaceLit: CanvasGradient | null = null;
      let cachedSheenIdle: CanvasGradient | null = null;
      let cachedSheenLit: CanvasGradient | null = null;
      let cachedVertsR = -1;
      let cachedOuterVerts: { x: number; y: number }[] = [];
      let cachedInnerVerts: { x: number; y: number }[] = [];
      let cachedShadowVerts: { x: number; y: number }[] = [];

      const draw = (ts: number) => {
        const dt = Math.min(Math.max((ts - lastTs) / 1000, 0), 0.05);
        lastTs = ts;

        const p = propsRef.current;
        const pal = REACTOR_PALETTES[p.theme];
        const st = animRef.current;
        const lay = layoutRef.current;
        const reduced = p.reducedMotion;

        if (!lay) {
          rafId = window.requestAnimationFrame(draw);
          return;
        }

        // Skip redundant GPU/CPU redraws while paused (re-render only if theme/layout/tiles changed)
        const pausedKey = `${p.theme}|${p.rule}|${p.waveNumber}|${p.tiles.join(',')}|${p.litOrder.join(',')}|${width}x${height}`;
        if (p.paused) {
          if (st.lastRenderedPausedKey === pausedKey) {
            rafId = window.requestAnimationFrame(draw);
            return;
          }
          st.lastRenderedPausedKey = pausedKey;
        } else {
          st.lastRenderedPausedKey = '';
        }

        if (!p.paused) {
          st.time += dt;
          if (st.sweep) {
            st.sweep.age += dt / (st.sweep.clear ? .88 : .62);
            if (st.sweep.age >= 1 || reduced) st.sweep = null;
          }
          st.ringBurst = Math.max(0, st.ringBurst - dt * 2.2);
          st.themeFlash = Math.max(0, st.themeFlash - dt * 2.1);

          // Update showcase autonomous path animation
          if (p.interactiveMode === 'showcase' && !reduced) {
            if (st.scRule !== p.rule) {
              st.scRule = p.rule;
              st.scLit = [];
              st.scStep = 0;
              st.scTimer = 0.25;
            }
            st.scTimer -= dt;
            if (st.scTimer <= 0) {
              const scWave = getShowcase(p.rule);
              if (st.scStep >= scWave.orderedValues.length) {
                st.scLit = [];
                st.scStep = 0;
                st.scTimer = 0.72;
                st.tiles.forEach((ta, i) => {
                  ta.dealDelay = reduced ? 0 : i * 0.035;
                  ta.dealProgress = reduced ? 1 : 0;
                });
              } else {
                const targetVal = scWave.orderedValues[st.scStep];
                const tIdx = scWave.tiles.indexOf(targetVal);
                const prevIdx = st.scLit.length > 0 ? st.scLit[st.scLit.length - 1] : null;
                st.scLit = [...st.scLit, tIdx];
                const isLast = st.scStep === scWave.orderedValues.length - 1;
                triggerHitInternal({
                  tileIndex: tIdx,
                  prevTileIndex: prevIdx,
                  value: targetVal,
                  stepInWave: st.scStep,
                  tier: isLast || st.scStep % 2 === 0 ? 'perfect' : 'great',
                  points: isLast ? 370 : 120,
                  streak: st.scStep + 1,
                  isWaveClear: isLast,
                  waveNumber: 1,
                });
                st.scStep++;
                st.scTimer = isLast ? 1.05 : 0.62;
              }
            }
          }

          // Update per-tile springs & timers
          for (const ta of st.tiles) {
            if (ta.dealDelay > 0) {
              ta.dealDelay = Math.max(0, ta.dealDelay - dt);
            } else if (ta.dealProgress < 1) {
              ta.dealProgress = Math.min(1, ta.dealProgress + dt * 4.4);
            }
            // Spring rebound on press
            if (Math.abs(ta.press) > 0.001 || Math.abs(ta.vel) > 0.001) {
              const force = -310 * ta.press - 12 * ta.vel;
              ta.vel += force * dt;
              ta.press += ta.vel * dt;
              if (Math.abs(ta.press) < 0.002 && Math.abs(ta.vel) < 0.01) {
                ta.press = 0;
                ta.vel = 0;
              }
            }
            ta.flash = Math.max(0, ta.flash - dt * 2.4);
            ta.shake = Math.max(0, ta.shake - dt * 3.1);
            ta.ripple = Math.max(0, ta.ripple - dt * 2.4);
            ta.gradeLife = Math.max(0, ta.gradeLife - dt);
          }

          // Update shockwaves and particles
          for (let i = st.waves.length - 1; i >= 0; i--) {
            st.waves[i].age += dt;
            if (st.waves[i].age >= st.waves[i].duration) st.waves.splice(i, 1);
          }
          for (let i = st.particles.length - 1; i >= 0; i--) {
            const pt = st.particles[i];
            pt.age += dt;
            if (pt.age >= pt.duration) {
              st.particles.splice(i, 1);
              continue;
            }
            pt.x += pt.vx * dt;
            pt.y += pt.vy * dt;
            pt.vx *= Math.pow(0.08, dt);
            pt.vy *= Math.pow(0.08, dt);
            if (pt.kind === 'diamond' && p.theme !== 'reef') {
              const fire = p.theme === 'ember';
              pt.vy -= (fire ? 150 : 30) * dt;
              pt.x += Math.sin(pt.rot + pt.age * (fire ? 15 : 7)) * 26 * dt;
            } else {
              pt.vy += 45 * dt;
            }
            pt.rot += pt.vRot * dt;
          }
        }

        if (!lay) {
          rafId = window.requestAnimationFrame(draw);
          return;
        }

        const isShowcase = p.interactiveMode === 'showcase';
        const activeTiles = isShowcase ? getShowcase(p.rule).tiles : p.tiles;
        const activeLit = isShowcase ? (reduced ? [] : st.scLit) : p.litOrder;
        const beatPulse = reduced ? 0 : p.getBeatPulse ? p.getBeatPulse() : 0.5 + 0.5 * Math.sin(st.time * 4);
        const beatPhase = p.getBeatFloat ? ((p.getBeatFloat() % 1) + 1) % 1 : (st.time * 1.4) % 1;

        // Precompute reusable hex vertices and gradients only when theme or radius changes
        const tileR = lay.cells[0]?.radius ?? lay.hexRadius * 0.94;
        if (Math.abs(tileR - cachedVertsR) > 0.1) {
          cachedVertsR = tileR;
          cachedOuterVerts = flatHexVertices(0, 0, tileR);
          cachedInnerVerts = flatHexVertices(0, 0, tileR * 0.87);
          cachedShadowVerts = flatHexVertices(0, tileR * 0.09, tileR * 1.01);
          cachedGradKey = '';
        }
        const gradKey = `${p.theme}|${tileR.toFixed(1)}`;
        if (gradKey !== cachedGradKey) {
          cachedGradKey = gradKey;
          const rIn = tileR * 0.87;
          cachedOuterGradIdle = ctx.createLinearGradient(-tileR, -tileR, tileR, tileR);
          cachedOuterGradIdle.addColorStop(0, pal.bezelIdle);
          cachedOuterGradIdle.addColorStop(0.5, 'rgba(255,255,255,0.12)');
          cachedOuterGradIdle.addColorStop(1, pal.ringTrack);

          cachedOuterGradHint = ctx.createLinearGradient(-tileR, -tileR, tileR, tileR);
          cachedOuterGradHint.addColorStop(0, pal.gold);
          cachedOuterGradHint.addColorStop(1, pal.secondary);

          cachedFaceIdle = ctx.createRadialGradient(-rIn * 0.22, -rIn * 0.28, rIn * 0.08, 0, 0, rIn * 1.08);
          cachedFaceIdle.addColorStop(0, pal.tileTop);
          cachedFaceIdle.addColorStop(0.55, pal.tileMid);
          cachedFaceIdle.addColorStop(1, pal.tileBot);

          cachedFaceLit = ctx.createRadialGradient(-rIn * 0.22, -rIn * 0.28, rIn * 0.08, 0, 0, rIn * 1.08);
          cachedFaceLit.addColorStop(0, pal.tileLitTop);
          cachedFaceLit.addColorStop(0.65, pal.tileLitBot);
          cachedFaceLit.addColorStop(1, '#040a14');

          cachedSheenIdle = ctx.createLinearGradient(0, -rIn, 0, 0);
          cachedSheenIdle.addColorStop(0, 'rgba(255,255,255,0.1)');
          cachedSheenIdle.addColorStop(1, 'rgba(255,255,255,0)');

          cachedSheenLit = ctx.createLinearGradient(0, -rIn, 0, 0);
          cachedSheenLit.addColorStop(0, 'rgba(255,255,255,0.22)');
          cachedSheenLit.addColorStop(1, 'rgba(255,255,255,0)');
        }

        ctx.save();
        ctx.scale(dpr, dpr);
        ctx.clearRect(0, 0, width, height);

        const cx = lay.centerX;
        const cy = lay.centerY;
        const ringR = lay.ringRadius;

        // 1. Ambient reactor core halo behind the flower
        const comboGlow = Math.min(1, p.streak * 0.1 + activeLit.length * 0.08);
        const halo = ctx.createRadialGradient(cx, cy, lay.hexRadius * 0.4, cx, cy, ringR * 1.15);
        halo.addColorStop(0, `rgba(${pal.coreRgb}, ${(0.18 + beatPulse * 0.1 + comboGlow * 0.1).toFixed(3)})`);
        halo.addColorStop(0.55, `rgba(${pal.secondaryRgb}, ${(0.08 + beatPulse * 0.05).toFixed(3)})`);
        halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(cx, cy, ringR * 1.15, 0, Math.PI * 2);
        ctx.fill();

        // 2. Counter-rotating precision rhythm radar rings + beat equalizer ticks
        ctx.save();
        ctx.translate(cx, cy);

        // Outer track ring
        ctx.strokeStyle = pal.ringTrack;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, ringR, 0, Math.PI * 2);
        ctx.stroke();

        if (st.sweep && !reduced) drawDialSweep(ctx, ringR, st.sweep, p.theme);

        // Live contracting beat-radar ring (converges onto ringR right on beat 0!)
        if (!reduced) {
          const shrink = 1 - beatPhase; // 1 -> 0 across beat
          const radarR = ringR * (0.94 + shrink * 0.22);
          ctx.strokeStyle = `rgba(${pal.coreRgb}, ${(0.12 + (1 - shrink) * 0.46).toFixed(3)})`;
          ctx.lineWidth = 1.6 + (1 - shrink) * 1.4;
          ctx.beginPath();
          ctx.arc(0, 0, radarR, 0, Math.PI * 2);
          ctx.stroke();
        }

        // Segmented counter-rotating arcs
        const spinA = reduced ? 0.4 : st.time * 0.28;
        ctx.strokeStyle = `rgba(${pal.coreRgb}, ${(0.45 + st.ringBurst * 0.35 + beatPulse * 0.25).toFixed(3)})`;
        ctx.lineWidth = 2.6 + st.ringBurst * 1.5;
        for (let i = 0; i < 3; i++) {
          const a0 = spinA + (i * Math.PI * 2) / 3;
          ctx.beginPath();
          ctx.arc(0, 0, ringR + 5, a0, a0 + Math.PI * 0.42);
          ctx.stroke();
        }

        const spinB = reduced ? -0.2 : -st.time * 0.38;
        ctx.strokeStyle = `rgba(${pal.prismRgb}, ${(0.35 + st.ringBurst * 0.38).toFixed(3)})`;
        ctx.lineWidth = 1.8;
        for (let i = 0; i < 6; i++) {
          const a0 = spinB + (i * Math.PI * 2) / 6;
          ctx.beginPath();
          ctx.arc(0, 0, ringR - 6, a0, a0 + 0.32);
          ctx.stroke();
        }

        // 12 radial beat tick bars around perimeter
        const tickCount = 12;
        for (let i = 0; i < tickCount; i++) {
          const ang = (i * Math.PI * 2) / tickCount - Math.PI / 2;
          const isMajor = i % 3 === 0;
          const pulseLen = isMajor ? beatPulse * 9 + st.ringBurst * 7 : beatPulse * 4.5 + st.ringBurst * 3;
          const r0 = ringR + 10;
          const r1 = r0 + (isMajor ? 7 : 4) + pulseLen;
          ctx.strokeStyle = isMajor
            ? `rgba(${pal.coreRgb}, ${(0.52 + beatPulse * 0.45).toFixed(3)})`
            : `rgba(${pal.secondaryRgb}, ${(0.28 + beatPulse * 0.32).toFixed(3)})`;
          ctx.lineWidth = isMajor ? 2.6 : 1.6;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(Math.cos(ang) * r0, Math.sin(ang) * r0);
          ctx.lineTo(Math.cos(ang) * r1, Math.sin(ang) * r1);
          ctx.stroke();
        }

        // Theme swap flare ring
        if (st.themeFlash > 0.01) {
          ctx.strokeStyle = `rgba(${pal.prismRgb}, ${(st.themeFlash * 0.7).toFixed(3)})`;
          ctx.lineWidth = 5 * st.themeFlash;
          ctx.beginPath();
          ctx.arc(0, 0, ringR + (1 - st.themeFlash) * 34, 0, Math.PI * 2);
          ctx.stroke();
        }

        ctx.restore();

        // 3. Expanding energy shockwaves underneath the tile faces
        for (const sw of reduced ? [] : st.waves) {
          if (sw.age < 0) continue;
          const t = sw.age / sw.duration;
          const ease = 1 - Math.pow(1 - t, 3);
          const rad = sw.startR + (sw.endR - sw.startR) * ease;
          const alpha = Math.pow(1 - t, 1.8) * 0.85;
          ctx.save();
          ctx.lineWidth = Math.max(1, sw.width * (1 - t * 0.65));
          if (sw.chromatic && !reduced) {
            const off = (1 - t) * 4.5;
            ctx.globalAlpha = alpha * 0.52;
            ctx.strokeStyle = pal.core;
            if (sw.hex) tracePoly(ctx, flatHexVertices(sw.x - off, sw.y, rad));
            else { ctx.beginPath(); ctx.arc(sw.x - off, sw.y, rad, 0, Math.PI * 2); }
            ctx.stroke();

            ctx.strokeStyle = pal.prism;
            if (sw.hex) tracePoly(ctx, flatHexVertices(sw.x + off, sw.y, rad));
            else { ctx.beginPath(); ctx.arc(sw.x + off, sw.y, rad, 0, Math.PI * 2); }
            ctx.stroke();
          }
          ctx.globalAlpha = alpha;
          ctx.strokeStyle = sw.color;
          if (sw.hex) tracePoly(ctx, flatHexVertices(sw.x, sw.y, rad));
          else { ctx.beginPath(); ctx.arc(sw.x, sw.y, rad, 0, Math.PI * 2); }
          ctx.stroke();
          ctx.restore();
        }

        // 4. Luminous Constellation Energy Tethers (routed beneath tile faces for crisp numeral legibility & 3D depth)
        if (activeLit.length >= 2) {
          ctx.save();
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          for (let s = 1; s < activeLit.length; s++) {
            const fromCell = lay.cells[activeLit[s - 1]];
            const toCell = lay.cells[activeLit[s]];
            if (!fromCell || !toCell) continue;
            const c = colorForStep(s, pal);
            const mx = (fromCell.cx + toCell.cx) / 2;
            const my = (fromCell.cy + toCell.cy) / 2;
            const dx = toCell.cx - fromCell.cx;
            const dy = toCell.cy - fromCell.cy;
            const dist = Math.hypot(dx, dy) || 1;
            const curve = 16 * (s % 2 === 0 ? 1 : -1);
            const cpx = mx + (-dy / dist) * curve;
            const cpy = my + (dx / dist) * curve;

            // Wide soft bloom ribbon gleaming between hex gaps
            ctx.strokeStyle = `rgba(${c.rgb}, 0.52)`;
            ctx.lineWidth = 12;
            ctx.beginPath();
            ctx.moveTo(fromCell.cx, fromCell.cy);
            ctx.quadraticCurveTo(cpx, cpy, toCell.cx, toCell.cy);
            ctx.stroke();

            // Crisp white-hot core energy filament
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 3;
            ctx.globalAlpha = 0.9;
            ctx.beginPath();
            ctx.moveTo(fromCell.cx, fromCell.cy);
            ctx.quadraticCurveTo(cpx, cpy, toCell.cx, toCell.cy);
            ctx.stroke();
            ctx.globalAlpha = 1;

            // Traveling energy pearl gliding smoothly through the gaps
            if (!reduced) {
              const u = ((st.time * 1.45 + s * 0.27) % 1 + 1) % 1;
              const inv = 1 - u;
              const px = inv * inv * fromCell.cx + 2 * inv * u * cpx + u * u * toCell.cx;
              const py = inv * inv * fromCell.cy + 2 * inv * u * cpy + u * u * toCell.cy;
              ctx.fillStyle = c.hex;
              ctx.beginPath();
              ctx.arc(px, py, 6, 0, Math.PI * 2);
              ctx.fill();
              ctx.fillStyle = '#ffffff';
              ctx.beginPath();
              ctx.arc(px, py, 2.7, 0, Math.PI * 2);
              ctx.fill();
            }
          }
          ctx.restore();
        }

        // 5. Flat-top Prism Hex Tiles
        const litIndexMap = new Map<number, number>();
        activeLit.forEach((tileIdx, step) => litIndexMap.set(tileIdx, step));

        for (let i = 0; i < lay.cells.length; i++) {
          const cell = lay.cells[i];
          const ta = st.tiles[i];
          const val = activeTiles[i] ?? '';
          const litStep = litIndexMap.get(i);
          const isLit = litStep !== undefined;
          const isLatest = isLit && litStep === activeLit.length - 1;
          const isHint = !isShowcase && p.hintTileIndex === i && !isLit;
          const isHovered = !isShowcase && !p.disabled && hoveredRef.current === i;

          // Deal flip animation (scaleY around 0 -> 1)
          const dealE = ta.dealProgress < 1 ? 1 - Math.pow(1 - ta.dealProgress, 3) : 1;
          const flipY = ta.dealProgress < 1 ? Math.max(0.06, Math.abs(Math.cos((1 - dealE) * Math.PI * 0.5))) : 1;

          // Spring bounce on tap
          const springScale = reduced ? 1 : 1 - ta.press * 0.23;
          const hoverScale = isHovered && !reduced ? 1.045 : 1;
          const shakeX =
            ta.shake > 0.01 && !reduced
              ? Math.sin(st.time * 52) * ta.shake * 7
              : 0;

          const stepColor = isLit ? colorForStep(litStep!, pal) : null;

          ctx.save();
          ctx.translate(cell.cx + shakeX, cell.cy);
          ctx.scale(springScale * hoverScale, springScale * hoverScale * flipY);

          const rOuter = cell.radius;
          const rInner = rOuter * 0.87;

          // Grounded soft drop shadow
          ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
          tracePoly(ctx, cachedShadowVerts);
          ctx.fill();

          // Outer dark armored bezel
          tracePoly(ctx, cachedOuterVerts);
          if (ta.gradeLife > 0) {
            ctx.fillStyle = ta.flashColor;
          } else if (isLit && stepColor) {
            ctx.fillStyle = stepColor.hex;
          } else if (isHint && cachedOuterGradHint) {
            ctx.fillStyle = cachedOuterGradHint;
          } else if (cachedOuterGradIdle) {
            ctx.fillStyle = cachedOuterGradIdle;
          } else {
            ctx.fillStyle = pal.bezelIdle;
          }
          ctx.fill();

          // Inner dark obsidian prism glass face
          tracePoly(ctx, cachedInnerVerts);
          ctx.fillStyle = (isLit ? cachedFaceLit : cachedFaceIdle) ?? pal.tileMid;
          ctx.fill();

          // Inner subtle rotating prism ring (distinct reactor signature!)
          ctx.save();
          if (isLit && stepColor) {
            ctx.strokeStyle = `rgba(${stepColor.rgb}, ${(0.42 + beatPulse * 0.35).toFixed(3)})`;
            ctx.lineWidth = isLatest ? 2.4 : 1.7;
            ctx.setLineDash(isLatest ? [8, 5] : [12, 8]);
            ctx.rotate(reduced ? 0 : st.time * (isLatest ? 1.4 : 0.65) * (i % 2 === 0 ? 1 : -1));
            ctx.beginPath();
            ctx.arc(0, 0, rInner * 0.72, 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);
          } else {
            // Subtle beat breathing inner ring on unlit tiles
            ctx.strokeStyle = `rgba(${pal.coreRgb}, ${(0.1 + beatPulse * 0.16 + ta.ripple * 0.45).toFixed(3)})`;
            ctx.lineWidth = 1.2 + ta.ripple * 1.8;
            ctx.beginPath();
            ctx.arc(0, 0, rInner * (0.68 + beatPulse * 0.05), 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.restore();

          // Upper crystalline facet sheen (upper 3 facets highlighted subtly)
          ctx.save();
          tracePoly(ctx, cachedInnerVerts);
          ctx.clip();
          ctx.fillStyle = (isLit ? cachedSheenLit : cachedSheenIdle) ?? 'rgba(255,255,255,0.08)';
          ctx.beginPath();
          ctx.moveTo(-rInner, -rInner);
          ctx.lineTo(rInner, -rInner);
          ctx.lineTo(rInner * 0.7, rInner * 0.08);
          ctx.lineTo(-rInner * 0.7, -rInner * 0.12);
          ctx.closePath();
          ctx.fill();

          // A fast specular sweep across the glass, behind the number.
          if (!reduced && ta.gradeLife > 0 && ta.grade && ta.grade !== 'good') {
            const t = 1 - ta.gradeLife / impactDuration[ta.grade];
            ctx.save();
            ctx.rotate(.4);
            ctx.globalAlpha = (1 - t) * .65;
            ctx.fillStyle = '#fff';
            const x = (t * 3.7 - 1.35) * rInner;
            ctx.fillRect(x, -rInner, rInner * .32, 2 * rInner);
            ctx.fillRect(x + .42 * rInner, -rInner, rInner * .07, 2 * rInner);
            ctx.restore();
          }

          // Impact color wash
          if (ta.flash > 0.02) {
            ctx.fillStyle = ta.flashColor;
            ctx.globalAlpha = ta.flash * 0.46;
            ctx.fillRect(-rInner, -rInner, rInner * 2, rInner * 2);
            ctx.globalAlpha = 1;
          }
          ctx.restore();

          // Sharp ripple / hint border
          if (ta.ripple > 0.04 || isHint) {
            tracePoly(ctx, cachedOuterVerts);
            ctx.strokeStyle = isHint ? pal.gold : ta.rippleColor;
            ctx.globalAlpha = isHint ? 0.55 + beatPulse * 0.4 : ta.ripple * 0.75;
            ctx.lineWidth = isHint ? 3.2 : 2.2;
            ctx.stroke();
            ctx.globalAlpha = 1;
          }

          // Grade cues live on the struck tile's rim. A Perfect has two nested
          // hexes and four-point sparks, so it reads apart from Great without hue.
          if (ta.gradeLife > 0 && (ta.grade === 'great' || ta.grade === 'perfect')) {
            const perfect = ta.grade === 'perfect';
            const duration = impactDuration[ta.grade];
            const elapsed = 1 - ta.gradeLife / duration;
            ctx.save();
            ctx.globalAlpha = reduced ? 1 : Math.min(1, ta.gradeLife * 4);
            ctx.strokeStyle = perfect ? '#fff1b0' : ta.flashColor;
            ctx.lineWidth = rOuter * (perfect ? .073 : .058);
            tracePoly(ctx, flatHexVertices(0, 0, rOuter * (perfect ? 0.95 : 0.92)));
            if (!perfect && !reduced) {
              ctx.setLineDash([rOuter * 1.7, rOuter * 4.3]);
              ctx.lineDashOffset = -elapsed * rOuter * 3;
            }
            ctx.stroke();
            if (perfect) {
              ctx.lineWidth = 1.3;
              tracePoly(ctx, flatHexVertices(0, 0, rOuter * (reduced ? 0.79 : 0.78 + elapsed * 0.06)));
              ctx.stroke();
              ctx.fillStyle = '#fff1b0';
              const sparkle = Math.max(3, rOuter * (reduced ? 0.09 : 0.12 - elapsed * 0.045));
              for (const dir of [-1, 1]) {
                const x = dir * rOuter * (reduced ? 0.84 : 0.81 + elapsed * 0.12);
                tracePoly(ctx, [
                  {x: x-sparkle, y:0}, {x:x-sparkle*.24,y:-sparkle*.24},
                  {x, y:-sparkle*1.30}, {x:x+sparkle*.24,y:-sparkle*.24},
                  {x: x+sparkle, y:0}, {x:x+sparkle*.24,y:sparkle*.24},
                  {x, y:sparkle*1.30}, {x:x-sparkle*.24,y:sparkle*.24},
                ]);
                ctx.fill();
              }
            }
            ctx.restore();
          }

          // Number numeral (crisp oversized tabular Arcade typography)
          const label = String(val);
          const fontSize = Math.round(
            rOuter * (label.length >= 3 ? 0.56 : label.length === 2 ? 0.72 : 0.84)
          );
          ctx.font = `900 ${fontSize}px "Avenir Next Rounded", "Avenir Next", "Nunito", "Trebuchet MS", system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';

          // Subtle outer glow on lit numbers
          if (isLit && stepColor) {
            ctx.fillStyle = ta.gradeLife > 0 ? ta.flashColor : stepColor.hex;
            ctx.globalAlpha = 0.42;
            ctx.fillText(label, 0, 2);
            ctx.globalAlpha = 1;
          }
          ctx.lineWidth = Math.max(3, fontSize * 0.12);
          ctx.strokeStyle = 'rgba(3, 8, 16, 0.88)';
          ctx.strokeText(label, 0, 1);
          ctx.fillStyle = isLit ? pal.numeralLit : pal.numeral;
          ctx.fillText(label, 0, 1);

          // Tiny step-order dot pip on hit tiles OR desktop key hint badge on unlit tiles
          if (isLit) {
            ctx.fillStyle = stepColor?.hex ?? pal.gold;
            ctx.font = `800 ${Math.max(10, Math.round(rOuter * 0.21))}px "Avenir Next", system-ui, sans-serif`;
            ctx.fillText(`#${litStep! + 1}`, 0, rInner * 0.62);
          } else if (!isShowcase) {
            const keyFont = Math.max(11, Math.round(rOuter * 0.22));
            ctx.font = `800 ${keyFont}px "Avenir Next", system-ui, sans-serif`;
            ctx.lineWidth = 2.6;
            ctx.strokeStyle = 'rgba(2, 6, 14, 0.72)';
            ctx.strokeText(cell.keyLabel, 0, -rInner * 0.62);
            ctx.fillStyle = pal.keyBadge;
            ctx.fillText(cell.keyLabel, 0, -rInner * 0.62);
          }

          ctx.restore();
        }

        // Layer the burst over the glass, masking numbers and key hints so
        // even a centre hit or a fast series of taps leaves the board readable.
        if (!reduced && (st.particles.length || st.tiles.some(ta => ta.gradeLife > 0))) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(0, 0, width, height);
          for (const cell of lay.cells) {
            ctx.moveTo(cell.cx + tileR * .71, cell.cy);
            ctx.arc(cell.cx, cell.cy, tileR * .71, 0, Math.PI * 2);
          }
          ctx.clip('evenodd');
          for (const cell of lay.cells) {
            const ta = st.tiles[cell.index];
            if (!ta.gradeLife || !ta.grade || ta.grade === 'good') continue;
            ctx.save();
            ctx.translate(cell.cx, cell.cy);
            drawPulseImpact(ctx, cell.radius, ta.grade, 1 - ta.gradeLife / impactDuration[ta.grade], ta.flashColor, p.theme);
            ctx.restore();
          }

          for (const pt of st.particles) {
            const t = pt.age / pt.duration;
            const alpha = Math.pow(1 - t, 1.15);
            ctx.save();
            ctx.translate(pt.x, pt.y);
            if (pt.kind === 'diamond' && p.theme !== 'reef') {
              ctx.globalAlpha = alpha;
              drawThemeMote(ctx, p.theme, pt.size * 1.24, pt.rot + pt.age * 10);
              ctx.restore();
              continue;
            }
            // Stretch the moving highlights into velocity-aligned comet trails.
            if (pt.kind === 'spark') {
              ctx.globalAlpha = alpha * .76;
              ctx.lineWidth = pt.size * .57;
              ctx.strokeStyle = pt.color;
              ctx.beginPath();
              ctx.moveTo(0, 0);
              ctx.lineTo(-pt.vx * .072, -pt.vy * .072);
              ctx.stroke();
            }
            ctx.rotate(pt.rot);
            ctx.globalAlpha = alpha;
            ctx.fillStyle = pt.color;
            if (pt.kind === 'shard') {
              ctx.beginPath();
              ctx.moveTo(pt.size * 1.4, 0);
              ctx.lineTo(-pt.size * 0.6, -pt.size * 0.45);
              ctx.lineTo(-pt.size * 0.9, 0);
              ctx.lineTo(-pt.size * 0.6, pt.size * 0.45);
              ctx.closePath();
              ctx.fill();
            } else if (pt.kind === 'diamond') {
              ctx.beginPath();
              ctx.moveTo(0, -pt.size);
              ctx.lineTo(pt.size * 0.68, 0);
              ctx.lineTo(0, pt.size);
              ctx.lineTo(-pt.size * 0.68, 0);
              ctx.closePath();
              ctx.fill();
            } else {
              ctx.beginPath();
              ctx.arc(0, 0, Math.max(1.2, pt.size * (1 - t * 0.5)), 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.restore();
          }
          ctx.restore();
        }

        ctx.restore();
        rafId = window.requestAnimationFrame(draw);
      };

      rafId = window.requestAnimationFrame(draw);
      return () => {
        window.cancelAnimationFrame(rafId);
        ro.disconnect();
      };
    }, []);

    const getPointerCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (interactiveMode !== 'play' || disabled || !onTileTap || !layoutRef.current) return;
      const { x, y } = getPointerCoords(e);
      const hit = hitTestPrism(layoutRef.current, x, y);
      if (hit !== null) {
        onTileTap(hit);
      }
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (interactiveMode !== 'play' || !layoutRef.current) return;
      const { x, y } = getPointerCoords(e);
      hoveredRef.current = hitTestPrism(layoutRef.current, x, y);
    };

    const handlePointerLeave = () => {
      hoveredRef.current = null;
    };

    return (
      <div
        ref={wrapperRef}
        data-testid={interactiveMode === 'showcase' ? 'sequence-showcase' : 'sequence-arena'}
        data-theme={theme}
        data-rule={rule}
        data-wave={waveNumber}
        data-lit-count={litOrder.length}
        data-tiles={tiles.join(',')}
        className={`relative w-full h-full select-none ${interactiveMode === 'play' ? 'touch-none' : 'pointer-events-none'} ${className}`}
      >
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerLeave={handlePointerLeave}
          aria-label="Pulse Count prism honeycomb"
          className={`block w-full h-full ${
            interactiveMode === 'play' && !disabled ? 'cursor-pointer' : ''
          }`}
        />
      </div>
    );
  }
);

SequenceArena.displayName = 'SequenceArena';
