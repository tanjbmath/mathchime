import { useId } from 'react';
import { getTheme } from '../game/themes';
import type { ThemeId } from '../game/types';

// Draw the lettering as paths so the offline game needs no font downloads.
const letters = {
  T: 'M0 0H44V14H30V53H14V14H0Z',
  I: 'M0 0H17V53H0Z',
  D: 'M0 0H19Q46 0 46 26Q46 53 19 53H0ZM16 14V39H19Q30 39 30 26Q30 14 19 14Z',
  E: 'M0 0H40V13H16V20H36V32H16V40H40V53H0Z',
  C: 'M44 9L34 19Q29 14 24 14C12 14 12 39 24 39Q30 39 35 33L45 43C31 62 0 55 0 27C0 -1 28 -8 44 9Z',
  H: 'M0 0H16V19H30V0H46V53H30V33H16V53H0Z',
  M: 'M0 0H17L28 20L39 0H56V53H41V25L30 43H26L15 25V53H0Z',
};

interface Props {
  theme: ThemeId;
  className?: string;
}

export function TitleEmblem({ theme, className }: Props) {
  const id = useId();
  const { tide, chime, star, outline } = getTheme(theme).emblem;

  return (
    <svg viewBox="0 0 480 96" className={className} role="img" aria-label="Tide Chime"
      strokeLinejoin="round" strokeLinecap="round">
      <defs>
        {[tide, chime].map(([top, shine, mid, bottom], i) => (
          <linearGradient key={i} id={id + i} x2="0" y2="1">
            <stop stopColor={top} />
            <stop offset=".42" stopColor={shine} />
            <stop offset=".44" stopColor={mid} />
            <stop offset="1" stopColor={bottom} />
          </linearGradient>
        ))}
        <g id={id + 'tide'}>
          <path d={letters.T} transform="translate(32 18) rotate(-5)" />
          <path d={letters.I} transform="translate(83 14) rotate(-3)" />
          <path d={letters.D} transform="translate(108 12) rotate(-2)" fillRule="evenodd" />
          <path d={letters.E} transform="translate(161 10)" />
        </g>
        <g id={id + 'chime'}>
          <path d={letters.C} transform="translate(219 9)" />
          <path d={letters.H} transform="translate(270 9) rotate(1)" />
          <path d={letters.I} transform="translate(324 10) rotate(2)" />
          <path d={letters.M} transform="translate(349 11) rotate(3)" />
          <path d={letters.E} transform="translate(413 15) rotate(5)" />
        </g>
        <path id={id + 'star'} d="M0 -14Q1 -1 10 0Q1 1 0 14Q-1 1 -10 0Q-1 -1 0 -14" />
      </defs>
      {['tide', 'chime'].map((word, i) => (
        <g key={word} transform="skewX(-5) translate(4 0)">
          <use href={'#' + id + word} stroke={outline} strokeWidth="15" transform="translate(0 6)" />
          <use href={'#' + id + word} stroke={outline} strokeWidth="14" />
          <use href={'#' + id + word} stroke={i ? chime[3] : tide[3]} strokeWidth="4" transform="translate(0 4)" />
          <use href={'#' + id + word} stroke={i ? chime[0] : tide[0]} strokeWidth="3" fill={`url(#${id}${i})`} />
        </g>
      ))}
      <use href={'#' + id + 'star'} x="14" y="46" fill={star} />
      <use href={'#' + id + 'star'} x="468" y="32" fill={tide[2]} />
      <use href={'#' + id + 'star'} transform="translate(397 16) scale(.78)" fill="white" />
      <use href={'#' + id + 'star'} transform="translate(66 19) scale(.7)" fill="white" />
      <path d="M134 87Q186 70 249 81T353 80Q305 97 242 87T134 87" fill={tide[2]} />
    </svg>
  );
}
