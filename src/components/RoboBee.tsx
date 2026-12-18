import React, { useId } from 'react';
import { getTheme } from '../game/themes';
import type { BeeMood, ThemeId } from '../game/types';

interface RoboBeeProps {
  mood: BeeMood;
  streak: number;
  theme?: ThemeId;
  size?: number;
  className?: string;
}

/**
 * Tiny bioluminescent jellyfish companion floating beside the chime pad
 * that reacts expressively to the player's streak, hits, misses, and active theme.
 */
export const RoboBee: React.FC<RoboBeeProps> = ({
  mood,
  streak,
  theme = 'reef',
  size = 64,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const bellGradId = `jelly-bell-${uid}`;
  const rimGradId = `jelly-rim-${uid}`;
  const themeDef = getTheme(theme);
  const cp = themeDef.companion;
  const t2 = themeDef.comboTiers[2];
  const t3 = themeDef.comboTiers[3];
  const t4 = themeDef.comboTiers[4];

  const animClass =
    mood === 'oops'
      ? 'animate-bee-oops'
      : mood === 'super' || mood === 'celebrate' || streak >= 5
        ? 'animate-bee-hover-fast'
        : 'animate-bee-hover';

  const eyeColor =
    mood === 'oops'
      ? cp.eyeOops
      : mood === 'super' || mood === 'celebrate'
        ? cp.eyeSuper
        : cp.eyeIdle;

  const showHalo = streak >= 6 || mood === 'super' || mood === 'celebrate';
  const showSparks = streak >= 3 || mood === 'happy' || mood === 'celebrate';
  const ringStroke = streak >= 10 ? t4.secondary : streak >= 7 ? t3.primary : t2.primary;

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 pointer-events-none ${animClass} ${className}`}
      style={{ width: size, height: size }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 80 84" width={size} height={size} className="overflow-visible">
        <defs>
          <radialGradient id={bellGradId} cx="36%" cy="28%" r="72%">
            <stop offset="0%" stopColor={cp.bellStops[0]} />
            <stop offset="52%" stopColor={cp.bellStops[1]} />
            <stop offset="100%" stopColor={cp.bellStops[2]} />
          </radialGradient>
          <linearGradient id={rimGradId} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={cp.rimStops[0]} stopOpacity="0.88" />
            <stop offset="50%" stopColor={cp.rimStops[1]} stopOpacity="0.96" />
            <stop offset="100%" stopColor={cp.rimStops[2]} stopOpacity="0.88" />
          </linearGradient>
        </defs>

        {/* Escalating rotating themed aura ring behind bell on streak >= 4 */}
        {streak >= 4 && (
          <g className="animate-combo-ring-spin" opacity={streak >= 10 ? 0.92 : streak >= 7 ? 0.78 : 0.62}>
            {themeDef.fx.auraShape === 'diamond' ? (
              <polygon
                points="40,2 72,36 40,70 8,36"
                fill="none"
                stroke={ringStroke}
                strokeWidth={streak >= 7 ? '2.2' : '1.6'}
                strokeDasharray={streak >= 10 ? '14 5' : '10 7'}
                strokeLinejoin="round"
              />
            ) : themeDef.fx.auraShape === 'circle' ? (
              <circle
                cx="40"
                cy="36"
                r="32"
                fill="none"
                stroke={ringStroke}
                strokeWidth={streak >= 7 ? '2.2' : '1.6'}
                strokeDasharray={streak >= 10 ? '10 6' : '7 8'}
              />
            ) : (
              <polygon
                points="40,4 68,20 68,52 40,68 12,52 12,20"
                fill="none"
                stroke={ringStroke}
                strokeWidth={streak >= 7 ? '2.2' : '1.6'}
                strokeDasharray={streak >= 10 ? '14 6' : '10 8'}
                strokeLinejoin="round"
              />
            )}
            {streak >= 7 && (
              <>
                <circle cx="40" cy="4" r="3" fill={t4.primary} />
                <circle cx="40" cy="68" r="2.6" fill={t2.primary} />
              </>
            )}
          </g>
        )}

        {/* High-streak luminous crown halo */}
        {showHalo && (
          <polygon
            points="40,2 50,8 50,18 40,24 30,18 30,8"
            fill="none"
            stroke={streak >= 10 ? t4.primary : t2.primary}
            strokeWidth="2"
            strokeOpacity="0.92"
            transform="translate(0,-3)"
          />
        )}

        {/* Top-tier crown star on streak >= 10 */}
        {streak >= 10 && (
          <polygon
            points="40,-6 42,-1 47,1 42,3 40,8 38,3 33,1 38,-1"
            fill={t4.primary}
            stroke={cp.outlineStroke}
            strokeWidth="1"
          />
        )}

        {/* Happy streak sparkles */}
        {showSparks && (
          <g fill={streak >= 7 ? t3.primary : mood === 'super' ? t2.primary : cp.eyeSuper}>
            <polygon points="6,34 10,32 12,28 14,32 18,34 14,36 12,40 10,36" opacity="0.94" />
            <polygon points="62,22 65,21 66,18 67,21 70,22 67,23 66,26 65,23" opacity="0.9" />
            {streak >= 7 && (
              <polygon
                points="62,54 65,52.5 66.5,49 68,52.5 71,54 68,55.5 66.5,59 65,55.5"
                fill={t2.primary}
                opacity="0.92"
              />
            )}
          </g>
        )}

        {/* Tiny floating theme motes on streak >= 2 */}
        {streak >= 2 && (
          themeDef.fx.orbStyle === 'diamond' ? (
            <g fill={cp.moteA} opacity="0.86">
              <polygon points="15,16 18,20 15,24 12,20" />
              <polygon points="65,37 67.5,40 65,43 62.5,40" fill={cp.moteB} />
              {streak >= 4 && <polygon points="14,50 16.5,54 14,58 11.5,54" fill={t4.primary} />}
            </g>
          ) : themeDef.fx.orbStyle === 'star' ? (
            <g stroke={cp.moteA} strokeWidth="1.3" opacity="0.86">
              <path d="M12 20 H18 M15 17 V23" />
              <path d="M62.5 40 H67.5 M65 37.5 V42.5" stroke={cp.moteB} />
              {streak >= 4 && <path d="M11.5 54 H16.5 M14 51.5 V56.5" stroke={t4.primary} />}
            </g>
          ) : (
            <g fill="none" stroke={cp.moteA} strokeWidth="1.4" opacity="0.82">
              <circle cx="15" cy="20" r="3" />
              <circle cx="65" cy="40" r="2.2" />
              {streak >= 4 && <circle cx="14" cy="54" r="2.4" stroke={cp.moteB} />}
            </g>
          )
        )}

        {/* Gently swaying ribbon tentacles */}
        <g className="animate-bee-wing" fill="none" strokeLinecap="round">
          <path d="M27 54 Q23 64 28 73" stroke={cp.tentacleA} strokeWidth="3.2" strokeOpacity="0.88" />
          <path d="M35.5 55 Q33 67 37 77" stroke={cp.tentacleB} strokeWidth="3" strokeOpacity="0.92" />
          <path d="M44.5 55 Q47 67 43 77" stroke={cp.tentacleA} strokeWidth="3" strokeOpacity="0.92" />
          <path d="M53 54 Q57 64 52 73" stroke={cp.tentacleB} strokeWidth="3.2" strokeOpacity="0.88" />
        </g>

        {/* Little chime antenna */}
        <path d="M40 20 L40 13" stroke={cp.antennaStroke} strokeWidth="2.4" strokeLinecap="round" />
        <circle cx="40" cy="11.5" r="3" fill={eyeColor} stroke={cp.outlineStroke} strokeWidth="1.2" />

        {/* Main rounded jellyfish bell dome */}
        <path
          d="M17 45 C17 26 27 18 40 18 C53 18 63 26 63 45 C63 51.5 58 55 51 55 L29 55 C22 55 17 51.5 17 45 Z"
          fill={`url(#${bellGradId})`}
          stroke={cp.outlineStroke}
          strokeWidth="2.8"
          strokeLinejoin="round"
        />

        {/* Luminous scalloped trim along lower bell rim */}
        <path
          d="M21 51.5 Q27 55.5 33.5 51.8 Q40 55.5 46.5 51.8 Q53 55.5 59 51.5"
          fill="none"
          stroke={`url(#${rimGradId})`}
          strokeWidth="2.8"
          strokeLinecap="round"
        />

        {/* Glass faceplate visor */}
        <rect
          x="26"
          y="29"
          width="28"
          height="19"
          rx="9.5"
          fill={cp.visorFill}
          stroke={cp.visorStroke}
          strokeWidth="1.6"
        />

        {/* Expressive glowing visor eyes */}
        {mood === 'oops' ? (
          <g stroke={eyeColor} strokeWidth="2.3" strokeLinecap="round">
            <line x1="32.5" y1="35" x2="36.5" y2="39" />
            <line x1="36.5" y1="35" x2="32.5" y2="39" />
            <line x1="43.5" y1="35" x2="47.5" y2="39" />
            <line x1="47.5" y1="35" x2="43.5" y2="39" />
          </g>
        ) : mood === 'happy' || mood === 'streak' || mood === 'super' || mood === 'celebrate' ? (
          <g fill="none" stroke={eyeColor} strokeWidth="2.5" strokeLinecap="round">
            <path d="M32 38.2 Q34.5 33.8 37 38.2" />
            <path d="M43 38.2 Q45.5 33.8 48 38.2" />
            <path d="M36.5 43 Q40 46 43.5 43" strokeWidth="2" />
          </g>
        ) : (
          <g fill={eyeColor}>
            <circle cx="34.8" cy="37.2" r="2.4" />
            <circle cx="45.2" cy="37.2" r="2.4" />
            <path
              d="M37.4 42.6 Q40 44.5 42.6 42.6"
              fill="none"
              stroke={eyeColor}
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </g>
        )}

        {/* Glossy sunlit bell highlight */}
        <path
          d="M27 25.5 Q35 21.5 45 23.5"
          fill="none"
          stroke={cp.highlight}
          strokeWidth="2.4"
          strokeLinecap="round"
          opacity="0.72"
        />
      </svg>
    </div>
  );
};
