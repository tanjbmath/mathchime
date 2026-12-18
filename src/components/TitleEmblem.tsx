import React, { useId } from 'react';
import { getTheme } from '../game/themes';
import type { ThemeId } from '../game/types';

interface TitleEmblemProps {
  theme?: ThemeId;
  compact?: boolean;
  className?: string;
}

/**
 * Bespoke inline SVG emblem and wordmark for Tide Chime.
 * Uses zero external fonts so it looks crisp and identical offline and online.
 */
export const TitleEmblem: React.FC<TitleEmblemProps> = ({
  theme = 'reef',
  compact = false,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const ringGrad = `tc-ring-${uid}`;
  const innerGrad = `tc-inner-${uid}`;
  const em = getTheme(theme).emblem;

  return (
    <div className={`flex items-center ${compact ? 'gap-2' : 'gap-3'} ${className}`}>
      <svg
        viewBox="0 0 64 64"
        width={compact ? 34 : 56}
        height={compact ? 34 : 56}
        aria-hidden="true"
        className="shrink-0"
      >
        <defs>
          <linearGradient id={ringGrad} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={em.ringStops[0]} />
            <stop offset="52%" stopColor={em.ringStops[1]} />
            <stop offset="100%" stopColor={em.ringStops[2]} />
          </linearGradient>
          <linearGradient id={innerGrad} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={em.innerStops[0]} />
            <stop offset="100%" stopColor={em.innerStops[1]} />
          </linearGradient>
        </defs>
        <polygon
          points="32,2 58,17 58,47 32,62 6,47 6,17"
          fill={em.frameFill}
          stroke={em.frameStroke}
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <polygon
          points="32,8 52.5,20 52.5,44 32,56 11.5,44 11.5,20"
          fill={`url(#${ringGrad})`}
          stroke={em.ringStroke}
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <polygon
          points="32,14 47.5,23 47.5,41 32,50 16.5,41 16.5,23"
          fill={`url(#${innerGrad})`}
          stroke={em.innerStroke}
          strokeWidth="1.2"
          strokeOpacity="0.6"
        />
        <rect x="20.5" y="30" width="3.4" height="10" rx="1.6" fill={em.bars[0]} />
        <rect x="25.4" y="25" width="3.4" height="15" rx="1.6" fill={em.bars[1]} />
        <rect x="30.3" y="21" width="3.4" height="19" rx="1.6" fill={em.bars[2]} />
        <rect x="35.2" y="25.5" width="3.4" height="14.5" rx="1.6" fill={em.bars[3]} />
        <rect x="40.1" y="25.5" width="3.4" height="14.5" rx="1.6" fill={em.bars[4]} />
        <path
          d="M19.5 43.2 Q25.5 40.5 32 43.2 T44.5 43.2"
          fill="none"
          stroke={em.waveStroke}
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeOpacity="0.72"
        />
      </svg>

      <div className="flex flex-col leading-none">
        <svg
          viewBox="0 0 286 52"
          width={compact ? 158 : 268}
          height={compact ? 29 : 49}
          role="img"
          aria-label="Tide Chime"
          className="overflow-visible"
        >
          <text
            x="0"
            y="41"
            fontFamily="var(--font-arcade)"
            fontWeight="900"
            fontSize="43"
            letterSpacing="2"
            fill={em.tideFill}
            stroke={em.wordStroke}
            strokeWidth="7"
            strokeLinejoin="round"
            style={{ paintOrder: 'stroke fill' }}
          >
            TIDE
          </text>
          <text
            x="118"
            y="41"
            fontFamily="var(--font-arcade)"
            fontWeight="900"
            fontSize="43"
            letterSpacing="2"
            fill={em.chimeFill}
            stroke={em.wordStroke}
            strokeWidth="7"
            strokeLinejoin="round"
            style={{ paintOrder: 'stroke fill' }}
          >
            CHIME
          </text>
          <path
            d="M120 48 Q154 44.5 188 48 T268 48"
            fill="none"
            stroke={em.underlineStroke}
            strokeWidth="3"
            strokeLinecap="round"
          />
          <circle cx="275" cy="48" r="2.2" fill={em.dotFill} />
        </svg>
      </div>
    </div>
  );
};
