import type { GameMode, MathLevel } from '../game/types';

export const MATH_LEVELS: readonly { id: MathLevel; label: string }[] = [
  { id: 'beginner', label: 'Basic' },
  { id: 'standard', label: 'Mid' },
  { id: 'challenge', label: 'Hard' },
];

export const MODE_META: Record<GameMode, { label: string; tagline: string }> = {
  rhythm: {
    label: 'Beat Tap',
    tagline: 'Tap the answer on beat 4 or 5',
  },
  cross: {
    label: 'Cross Link',
    tagline: 'Link 3 touching tiles to make an equation',
  },
  sequence: {
    label: 'Pulse Count',
    tagline: 'Tap numbers in order on the beat',
  },
  trail: {
    label: 'Order Trail',
    tagline: 'Drag touching numbers in order',
  },
};
