import React, { useEffect, useRef } from 'react';
import { getTheme } from '../game/themes';
import type { PlayPhase, ThemeId } from '../game/types';

interface BeatRailProps {
  phase: PlayPhase;
  currentBeat: number; // 1..5 during phrase, 0 otherwise
  countInBeat: number; // 0..3 during countin
  getPhraseProgress: () => number; // 0..1 continuously within active 5-beat phrase
  comboTier?: number;
  theme?: ThemeId;
  reducedMotion: boolean;
}

const BEAT_LABELS = ['1', '2', '3', 'TAP', 'TAP'] as const;

/**
 * Clear visual 5-beat rhythm rail so the game plays effortlessly without sound.
 * - Beats 1–3: warm amber hex pips marking the three expression reveals.
 * - Beats 4–5: equally sized, equally bright cyan-gold hex pips marking the two
 *   equal-credit answer beats.
 * - Smooth sweeping playhead bar driven directly via rAF ref (zero React re-renders).
 */
export const BeatRail: React.FC<BeatRailProps> = ({
  phase,
  currentBeat,
  countInBeat,
  getPhraseProgress,
  comboTier = 0,
  theme = 'reef',
  reducedMotion,
}) => {
  const fillRef = useRef<HTMLDivElement | null>(null);
  const needleRef = useRef<HTMLDivElement | null>(null);
  const progressFnRef = useRef(getPhraseProgress);

  useEffect(() => {
    progressFnRef.current = getPhraseProgress;
  }, [getPhraseProgress]);

  useEffect(() => {
    let rafId = 0;
    const tick = () => {
      const p = phase === 'phrase' ? Math.max(0, Math.min(1, progressFnRef.current())) : 0;
      if (fillRef.current) {
        fillRef.current.style.transform = `scaleX(${p.toFixed(4)})`;
      }
      if (needleRef.current) {
        needleRef.current.style.transform = `translateX(${(p * 100).toFixed(2)}%)`;
        needleRef.current.style.opacity = phase === 'phrase' ? '1' : '0';
      }
      if (phase === 'phrase') {
        rafId = window.requestAnimationFrame(tick);
      }
    };
    tick();
    return () => window.cancelAnimationFrame(rafId);
  }, [phase]);

  const themeDef = getTheme(theme);
  const br = themeDef.beatRail;
  const clampedTier = Math.max(0, Math.min(4, Math.floor(comboTier)));
  const activeTierSpec = themeDef.comboTiers[clampedTier];

  return (
    <div
      className="w-full max-w-[360px] mx-auto select-none pointer-events-none"
      aria-hidden="true"
    >
      {/* Five hexagonal beat pips */}
      <div className="grid grid-cols-5 items-center gap-1.5 sm:gap-2 mb-1.5">
        {BEAT_LABELS.map((label, idx) => {
          const beatNum = idx + 1;
          const isAnswerBeat = beatNum >= 4;
          const isCountInActive = phase === 'countin' && idx === countInBeat;
          const isActive = phase === 'phrase' && currentBeat === beatNum;
          const isPassed = phase === 'phrase' && currentBeat > beatNum;

          const fill = isActive
            ? isAnswerBeat
              ? br.answerActiveFill
              : br.revealActiveFill
            : isCountInActive
              ? br.countinFill
              : isPassed
                ? isAnswerBeat
                  ? br.answerPassedFill
                  : br.revealPassedFill
                : isAnswerBeat
                  ? br.answerIdleFill
                  : br.revealIdleFill;

          const stroke = isActive
            ? isAnswerBeat
              ? br.answerActiveStroke
              : br.revealActiveStroke
            : isAnswerBeat
              ? br.answerIdleStroke
              : br.revealIdleStroke;

          const textColor = isActive
            ? br.activeText
            : isAnswerBeat
              ? br.answerText
              : isPassed
                ? br.passedText
                : br.idleText;

          return (
            <div
              key={beatNum}
              className="flex flex-col items-center justify-center transition-transform duration-100"
              style={{
                transform:
                  isActive && !reducedMotion
                    ? isAnswerBeat
                      ? 'scale(1.14)'
                      : 'scale(1.1)'
                    : 'scale(1)',
              }}
            >
              <svg
                viewBox="0 0 48 34"
                className={isAnswerBeat ? 'w-12 h-8' : 'w-11 h-7'}
              >
                <polygon
                  points="10,2 38,2 46,17 38,32 10,32 2,17"
                  fill={fill}
                  stroke={stroke}
                  strokeWidth={isActive ? '2.4' : '1.5'}
                  strokeLinejoin="round"
                />
                <text
                  x="24"
                  y="21.5"
                  textAnchor="middle"
                  fontFamily="var(--font-arcade)"
                  fontWeight="800"
                  fontSize={isAnswerBeat ? '11.5' : '13.5'}
                  fill={textColor}
                >
                  {phase === 'countin' && idx < 4 ? (idx === 0 ? '•' : String(4 - idx)) : label}
                </text>
              </svg>
            </div>
          );
        })}
      </div>

      {/* Continuous sweeping beat timeline bar */}
      <div
        className="relative h-2 w-full rounded-sm overflow-hidden border transition-colors"
        style={{
          backgroundColor: br.trackBg,
          borderColor:
            clampedTier >= 2
              ? `rgba(${activeTierSpec.primaryRgb}, ${clampedTier >= 4 ? '0.9' : clampedTier >= 3 ? '0.85' : '0.8'})`
              : br.trackBorderIdle,
        }}
      >
        {/* Subtle zone tint showing the equal Beat 4–5 answer window (60%..100%) */}
        <div
          className="absolute top-0 bottom-0 right-0 border-l"
          style={{ width: '40%', backgroundColor: br.zoneBg, borderColor: br.zoneBorder }}
        />
        {/* 5 equal beat divider ticks */}
        {[20, 40, 80].map((pct) => (
          <div
            key={pct}
            className="absolute top-0 bottom-0 w-px"
            style={{ left: `${pct}%`, backgroundColor: br.tickBg }}
          />
        ))}
        {/* Live fill */}
        <div
          ref={fillRef}
          className="absolute inset-0 origin-left"
          style={{
            transform: 'scaleX(0)',
            backgroundColor:
              currentBeat >= 4
                ? br.fillAnswer
                : clampedTier >= 2
                  ? activeTierSpec.primary
                  : br.fillIdle,
          }}
        />
        {/* Bright playhead marker */}
        <div
          ref={needleRef}
          className="absolute inset-0 pointer-events-none"
          style={{ opacity: 0, transform: 'translateX(0%)' }}
        >
          <div className="w-1 h-full" style={{ backgroundColor: br.needle }} />
        </div>
      </div>
    </div>
  );
};
