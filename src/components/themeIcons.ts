import { AudioLines, Flame, Flower2, MoonStar, Waves, type LucideIcon } from 'lucide-react';
import type { ThemeId } from '../game/types';

export const themeIcons: Record<ThemeId, LucideIcon> = {
  reef: Waves, ember: Flame, aurora: MoonStar, disco: AudioLines, bloom: Flower2,
};
