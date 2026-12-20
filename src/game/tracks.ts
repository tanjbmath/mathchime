import { MODE_TRACKS } from './modeTracks';
import { defaultRandom } from './questions';
import { STEPS_PER_PHRASE } from './rules';
import {
  RANDOM_TRACK_ID,
  type GameMode,
  type MathLevel,
  type TrackDefinition,
  type TrackId,
  type TrackSelection,
  type TrackStep,
} from './types';

function emptyPhrase(): TrackStep[] {
  return Array.from({ length: STEPS_PER_PHRASE }, () => ({}));
}

function buildPhrase(
  notes: Partial<Record<number, number>>,
  melodyDur: number,
  bass: Partial<Record<number, number>>,
  bassDur: number,
  chord: number[],
  drums: {
    kicks: Record<number, number>;
    claps: Record<number, number>;
    hats: Record<number, number>;
    cueLevel: number;
  }
): TrackStep[] {
  const steps = emptyPhrase();
  steps[0].chord = chord;

  for (const [k, v] of Object.entries(notes)) {
    const i = Number(k);
    if (v !== undefined && steps[i]) {
      steps[i].melody = v;
      steps[i].melodyDur = melodyDur;
    }
  }
  for (const [k, v] of Object.entries(bass)) {
    const i = Number(k);
    if (v !== undefined && steps[i]) {
      steps[i].bass = v;
      steps[i].bassDur = bassDur;
    }
  }
  for (const [k, v] of Object.entries(drums.kicks)) {
    const i = Number(k);
    if (steps[i]) steps[i].kick = v;
  }
  for (const [k, v] of Object.entries(drums.claps)) {
    const i = Number(k);
    if (steps[i]) steps[i].clap = v;
  }
  for (const [k, v] of Object.entries(drums.hats)) {
    const i = Number(k);
    if (steps[i]) steps[i].hat = v;
  }

  // Equally clear, matching cues on Beat 4 (step 12) and Beat 5 (step 16)
  steps[12].cue = drums.cueLevel;
  steps[16].cue = drums.cueLevel;

  return steps;
}

// ============================================================================
// BASIC LEVEL TRACKS (slower, relaxed practice tempos)
// ============================================================================

const driftwoodDrums = {
  kicks: { 0: 0.92, 6: 0.28, 8: 0.85, 12: 0.52, 16: 0.52 },
  claps: { 4: 0.78 },
  hats: { 0: 0.22, 2: 0.36, 4: 0.22, 6: 0.34, 8: 0.22, 10: 0.34, 12: 0.42, 14: 0.28, 16: 0.42, 18: 0.28 },
  cueLevel: 0.68,
};

/**
 * Basic 1: Driftwood Lullaby — D Major warm synth plucks and gentle groove (70 BPM).
 */
const DRIFTWOOD_LULLABY: TrackDefinition = {
  id: 'driftwood-lullaby',
  name: 'Driftwood Lullaby',
  tagline: 'Warm plucks · Calm groove',
  level: 'beginner',
  defaultBpm: 70,
  keyLabel: 'D Major',
  accentHex: '#7be8dc',
  scaleMidi: [62, 64, 66, 69, 71, 74, 76, 78, 81],
  fanfareMidi: [62, 66, 69, 74, 78, 81],
  swing: 0.08,
  voice: {
    leadWave: 'triangle',
    leadFilterHz: 2100,
    bassWave: 'sine',
    bassFilterHz: 420,
    padWave: 'sine',
    padGain: 0.06,
    delayTimeBeats: 0.5,
    delayFeedback: 0.22,
  },
  phrases: [
    buildPhrase(
      { 0: 66, 3: 69, 4: 74, 8: 73, 10: 69, 12: 66, 16: 69 },
      1.8,
      { 0: 38, 6: 45, 8: 38, 12: 45, 16: 42 },
      2.6,
      [50, 54, 57, 61],
      driftwoodDrums
    ),
    buildPhrase(
      { 0: 71, 3: 69, 4: 66, 8: 69, 10: 71, 12: 69, 16: 66 },
      1.8,
      { 0: 35, 6: 42, 8: 35, 12: 42, 16: 38 },
      2.6,
      [47, 50, 54, 57],
      driftwoodDrums
    ),
    buildPhrase(
      { 0: 67, 2: 71, 4: 74, 8: 78, 10: 74, 12: 71, 16: 74 },
      1.8,
      { 0: 43, 6: 50, 8: 43, 12: 50, 16: 47 },
      2.6,
      [43, 47, 50, 54],
      driftwoodDrums
    ),
    buildPhrase(
      { 0: 69, 3: 73, 4: 76, 8: 74, 10: 73, 12: 71, 16: 69 },
      1.8,
      { 0: 45, 6: 52, 8: 45, 12: 52, 16: 45 },
      2.6,
      [45, 49, 52, 54],
      driftwoodDrums
    ),
  ],
};

const pearlDrums = {
  kicks: { 0: 0.86, 7: 0.25, 8: 0.8, 12: 0.48, 16: 0.48 },
  claps: { 4: 0.68, 14: 0.18 },
  hats: { 0: 0.18, 2: 0.28, 4: 0.2, 6: 0.32, 8: 0.22, 10: 0.28, 12: 0.36, 16: 0.36, 18: 0.24 },
  cueLevel: 0.66,
};

/**
 * Basic 2: Pearl Tide — Eb Major glassy sine bells and mellow walking bass (74 BPM).
 * Progression: Ebmaj7 -> Cm7 -> Abmaj7 -> Bb6.
 */
const PEARL_TIDE: TrackDefinition = {
  id: 'pearl-tide',
  name: 'Pearl Tide',
  tagline: 'Glassy bells · Gentle drift',
  level: 'beginner',
  defaultBpm: 74,
  keyLabel: 'Eb Major',
  accentHex: '#b8f2ff',
  scaleMidi: [63, 65, 67, 70, 72, 75, 77, 79, 82],
  fanfareMidi: [63, 67, 70, 75, 79, 82],
  swing: 0.06,
  voice: {
    leadWave: 'sine',
    leadFilterHz: 2200,
    bassWave: 'sine',
    bassFilterHz: 390,
    padWave: 'triangle',
    padGain: 0.05,
    delayTimeBeats: 0.5,
    delayFeedback: 0.24,
  },
  phrases: [
    buildPhrase(
      { 0: 70, 2: 75, 4: 74, 8: 72, 10: 70, 12: 75, 16: 72 },
      2.0,
      { 0: 39, 4: 43, 8: 46, 12: 43, 16: 39 },
      2.5,
      [51, 55, 58, 62],
      pearlDrums
    ),
    buildPhrase(
      { 0: 72, 2: 75, 4: 79, 8: 75, 10: 72, 12: 70, 16: 72 },
      2.0,
      { 0: 36, 4: 39, 8: 43, 12: 46, 16: 43 },
      2.5,
      [48, 51, 55, 58],
      pearlDrums
    ),
    buildPhrase(
      { 0: 72, 3: 75, 4: 77, 8: 75, 10: 72, 12: 70, 16: 75 },
      2.0,
      { 0: 44, 4: 48, 8: 44, 12: 48, 16: 46 },
      2.5,
      [44, 48, 51, 55],
      pearlDrums
    ),
    buildPhrase(
      { 0: 74, 2: 77, 4: 79, 8: 77, 10: 74, 12: 72, 16: 70 },
      2.0,
      { 0: 46, 4: 41, 8: 46, 12: 41, 16: 43 },
      2.5,
      [46, 50, 53, 55],
      pearlDrums
    ),
  ],
};

const kelpDrums = {
  kicks: { 0: 0.88, 8: 0.82, 12: 0.56, 16: 0.56 },
  claps: { 4: 0.72, 10: 0.24 },
  hats: { 0: 0.2, 4: 0.28, 6: 0.3, 8: 0.24, 12: 0.38, 14: 0.22, 16: 0.38, 18: 0.22 },
  cueLevel: 0.7,
};

/**
 * Basic 2: Kelp Sway — C Major soft marimba-like chimes with swaying pulse (78 BPM).
 * Progression: Cmaj7 -> Am7 -> Fmaj7 -> G6.
 */
const KELP_SWAY: TrackDefinition = {
  id: 'kelp-sway',
  name: 'Kelp Sway',
  tagline: 'Soft chimes · Easy sway',
  level: 'beginner',
  defaultBpm: 78,
  keyLabel: 'C Major',
  accentHex: '#6fffe9',
  scaleMidi: [60, 62, 64, 67, 69, 72, 74, 76, 79],
  fanfareMidi: [60, 64, 67, 72, 76, 79],
  swing: 0.1,
  voice: {
    leadWave: 'sine',
    leadFilterHz: 2400,
    bassWave: 'triangle',
    bassFilterHz: 460,
    padWave: 'sine',
    padGain: 0.055,
    delayTimeBeats: 0.75,
    delayFeedback: 0.2,
  },
  phrases: [
    buildPhrase(
      { 0: 72, 2: 76, 4: 79, 8: 76, 10: 72, 12: 74, 16: 72 },
      1.6,
      { 0: 36, 4: 43, 8: 36, 12: 40, 16: 43 },
      2.2,
      [48, 52, 55, 59],
      kelpDrums
    ),
    buildPhrase(
      { 0: 69, 2: 72, 4: 76, 8: 72, 10: 69, 12: 72, 16: 69 },
      1.6,
      { 0: 33, 4: 40, 8: 33, 12: 36, 16: 40 },
      2.2,
      [45, 48, 52, 55],
      kelpDrums
    ),
    buildPhrase(
      { 0: 69, 2: 74, 4: 76, 8: 72, 10: 69, 12: 67, 16: 69 },
      1.6,
      { 0: 41, 4: 48, 8: 41, 12: 45, 16: 48 },
      2.2,
      [41, 45, 48, 52],
      kelpDrums
    ),
    buildPhrase(
      { 0: 71, 2: 74, 4: 79, 8: 76, 10: 74, 12: 72, 16: 74 },
      1.6,
      { 0: 43, 4: 50, 8: 43, 12: 47, 16: 50 },
      2.2,
      [43, 47, 50, 52],
      kelpDrums
    ),
  ],
};

const mangoDrums = {
  kicks: { 0: 0.94, 6: 0.34, 8: 0.88, 12: 0.58, 16: 0.58 },
  claps: { 4: 0.76, 10: 0.28 },
  hats: { 0: 0.24, 2: 0.42, 4: 0.26, 6: 0.4, 7: 0.22, 8: 0.26, 10: 0.42, 12: 0.36, 14: 0.28, 16: 0.36, 18: 0.28 },
  cueLevel: 0.7,
};

/**
 * Basic 5: Mango Reef — A Major bright tropical pop with springy bass & hand percussion (80 BPM).
 * Recorded MP3 loop provides produced audio; these 5-beat phrases act as fallback.
 * Progression: Amaj9 -> F#m9 -> Dmaj9 -> E9sus4.
 */
const MANGO_REEF: TrackDefinition = {
  id: 'mango-reef',
  name: 'Mango Reef',
  tagline: 'Tropical pop · Hand drums',
  level: 'beginner',
  defaultBpm: 80,
  keyLabel: 'A Major',
  accentHex: '#5bf0b8',
  scaleMidi: [69, 71, 73, 76, 78, 81, 83, 85, 88],
  fanfareMidi: [69, 73, 76, 81, 85, 88],
  swing: 0.1,
  voice: {
    leadWave: 'triangle',
    leadFilterHz: 2650,
    bassWave: 'triangle',
    bassFilterHz: 520,
    padWave: 'sine',
    padGain: 0.055,
    delayTimeBeats: 0.5,
    delayFeedback: 0.22,
  },
  phrases: [
    buildPhrase(
      { 0: 76, 2: 73, 4: 76, 6: 80, 8: 78, 10: 76 },
      1.4,
      { 0: 45, 3: 52, 6: 52, 8: 45, 12: 49, 16: 52 },
      2.1,
      [57, 61, 64, 68],
      mangoDrums
    ),
    buildPhrase(
      { 0: 73, 2: 69, 4: 73, 6: 76, 8: 73, 10: 71 },
      1.4,
      { 0: 42, 3: 49, 6: 49, 8: 42, 12: 45, 16: 49 },
      2.1,
      [54, 57, 61, 64],
      mangoDrums
    ),
    buildPhrase(
      { 0: 74, 2: 76, 4: 81, 6: 78, 8: 76, 10: 73 },
      1.4,
      { 0: 38, 3: 45, 6: 45, 8: 38, 12: 42, 16: 45 },
      2.1,
      [50, 54, 57, 61],
      mangoDrums
    ),
    buildPhrase(
      { 0: 74, 2: 73, 4: 71, 6: 73, 8: 76, 10: 73 },
      1.4,
      { 0: 40, 3: 47, 6: 47, 8: 40, 12: 44, 16: 47 },
      2.1,
      [52, 57, 59, 62],
      mangoDrums
    ),
  ],
};

const lagoonDrums = {
  kicks: { 0: 0.9, 5: 0.22, 8: 0.88, 12: 0.6, 16: 0.6 },
  claps: { 4: 0.8, 11: 0.22 },
  hats: { 2: 0.34, 4: 0.22, 6: 0.38, 10: 0.36, 12: 0.4, 14: 0.3, 16: 0.4, 18: 0.3 },
  cueLevel: 0.72,
};

/**
 * Basic 4: Lagoon Drift — Bb Major warm kalimba-style triangle bounce (82 BPM).
 * Progression: Bbmaj7 -> Gm7 -> Ebmaj7 -> F6.
 */
const LAGOON_DRIFT: TrackDefinition = {
  id: 'lagoon-drift',
  name: 'Lagoon Drift',
  tagline: 'Warm kalimba · Breezy bounce',
  level: 'beginner',
  defaultBpm: 82,
  keyLabel: 'Bb Major',
  accentHex: '#8ef5d4',
  scaleMidi: [58, 60, 62, 65, 67, 70, 72, 74, 77],
  fanfareMidi: [58, 62, 65, 70, 74, 77],
  swing: 0.07,
  voice: {
    leadWave: 'triangle',
    leadFilterHz: 2550,
    bassWave: 'triangle',
    bassFilterHz: 490,
    padWave: 'sine',
    padGain: 0.055,
    delayTimeBeats: 0.5,
    delayFeedback: 0.19,
  },
  phrases: [
    buildPhrase(
      { 0: 74, 2: 70, 4: 72, 6: 74, 8: 77, 10: 74, 12: 72, 16: 70 },
      1.45,
      { 0: 46, 6: 41, 8: 46, 12: 43, 16: 41 },
      1.9,
      [46, 50, 53, 57],
      lagoonDrums
    ),
    buildPhrase(
      { 0: 70, 2: 74, 4: 77, 6: 74, 8: 72, 10: 70, 12: 67, 16: 70 },
      1.45,
      { 0: 43, 6: 50, 8: 43, 12: 46, 16: 50 },
      1.9,
      [43, 46, 50, 53],
      lagoonDrums
    ),
    buildPhrase(
      { 0: 70, 2: 72, 4: 75, 6: 74, 8: 72, 10: 70, 12: 74, 16: 72 },
      1.45,
      { 0: 39, 6: 46, 8: 39, 12: 43, 16: 46 },
      1.9,
      [51, 55, 58, 62],
      lagoonDrums
    ),
    buildPhrase(
      { 0: 69, 2: 72, 4: 74, 6: 77, 8: 74, 10: 72, 12: 70, 16: 72 },
      1.45,
      { 0: 41, 6: 48, 8: 41, 12: 45, 16: 48 },
      1.9,
      [41, 45, 48, 50],
      lagoonDrums
    ),
  ],
};

// ============================================================================
// MID LEVEL TRACKS (steady, upbeat arcade tempos)
// ============================================================================

const sunlitDrums = {
  kicks: { 0: 1.0, 3: 0.42, 8: 0.96, 12: 0.72, 16: 0.72 },
  claps: { 4: 0.98, 12: 0.34, 16: 0.34 },
  hats: { 0: 0.25, 2: 0.55, 4: 0.25, 6: 0.52, 8: 0.28, 10: 0.55, 12: 0.48, 14: 0.5, 16: 0.48, 18: 0.5, 19: 0.26 },
  cueLevel: 0.78,
};

/**
 * Mid 1: Sunlit Current — F Major bouncy bass, crisp claps, bright arcade lead (90 BPM).
 */
const SUNLIT_CURRENT: TrackDefinition = {
  id: 'sunlit-current',
  name: 'Sunlit Current',
  tagline: 'Bouncy bass · Bright arcade',
  level: 'standard',
  defaultBpm: 90,
  keyLabel: 'F Major',
  accentHex: '#ffd166',
  scaleMidi: [65, 67, 69, 72, 74, 77, 79, 81, 84],
  fanfareMidi: [65, 69, 72, 77, 81, 84],
  swing: 0.03,
  voice: {
    leadWave: 'square',
    leadFilterHz: 2600,
    bassWave: 'sawtooth',
    bassFilterHz: 680,
    padWave: 'triangle',
    padGain: 0.045,
    delayTimeBeats: 0.75,
    delayFeedback: 0.16,
  },
  phrases: [
    buildPhrase(
      { 0: 77, 2: 72, 4: 74, 6: 72, 8: 69, 10: 72, 12: 77, 16: 77 },
      1.3,
      { 0: 41, 2: 53, 4: 41, 6: 48, 8: 41, 10: 53, 12: 45, 14: 48, 16: 45, 18: 48 },
      1.2,
      [53, 57, 60],
      sunlitDrums
    ),
    buildPhrase(
      { 0: 79, 2: 76, 4: 72, 6: 74, 8: 76, 10: 79, 12: 76, 16: 76 },
      1.3,
      { 0: 48, 2: 60, 4: 48, 6: 55, 8: 48, 10: 60, 12: 52, 14: 55, 16: 52, 18: 55 },
      1.2,
      [48, 52, 55],
      sunlitDrums
    ),
    buildPhrase(
      { 0: 81, 2: 77, 4: 74, 6: 77, 8: 79, 10: 77, 12: 74, 16: 74 },
      1.3,
      { 0: 38, 2: 50, 4: 38, 6: 45, 8: 38, 10: 50, 12: 41, 14: 45, 16: 41, 18: 45 },
      1.2,
      [50, 53, 57],
      sunlitDrums
    ),
    buildPhrase(
      { 0: 74, 2: 77, 4: 81, 6: 79, 8: 77, 10: 74, 12: 72, 16: 72 },
      1.3,
      { 0: 46, 2: 58, 4: 46, 6: 53, 8: 46, 10: 58, 12: 48, 14: 53, 16: 48, 18: 53 },
      1.2,
      [46, 50, 53],
      sunlitDrums
    ),
  ],
};

const dolphinDrums = {
  kicks: { 0: 0.96, 2: 0.32, 6: 0.38, 8: 0.95, 12: 0.7, 16: 0.7 },
  claps: { 4: 0.94, 10: 0.28 },
  hats: { 0: 0.28, 2: 0.5, 4: 0.28, 6: 0.46, 7: 0.2, 8: 0.3, 10: 0.5, 12: 0.5, 14: 0.42, 16: 0.5, 18: 0.42 },
  cueLevel: 0.78,
};

/**
 * Mid 2: Dolphin Hop — E Major sparkling synth-pop melody and skipping bass (93 BPM).
 * Progression: E -> B -> C#m -> A.
 */
const DOLPHIN_HOP: TrackDefinition = {
  id: 'dolphin-hop',
  name: 'Dolphin Hop',
  tagline: 'Sparkling synth · Skipping pop',
  level: 'standard',
  defaultBpm: 93,
  keyLabel: 'E Major',
  accentHex: '#6fe3ff',
  scaleMidi: [64, 66, 68, 71, 73, 76, 78, 80, 83],
  fanfareMidi: [64, 68, 71, 76, 80, 83],
  swing: 0.04,
  voice: {
    leadWave: 'triangle',
    leadFilterHz: 3200,
    bassWave: 'triangle',
    bassFilterHz: 690,
    padWave: 'sine',
    padGain: 0.045,
    delayTimeBeats: 0.5,
    delayFeedback: 0.2,
  },
  phrases: [
    buildPhrase(
      { 0: 76, 2: 80, 4: 83, 6: 80, 8: 78, 10: 76, 12: 80, 16: 76 },
      1.2,
      { 0: 40, 3: 47, 6: 44, 8: 40, 10: 47, 12: 44, 16: 47 },
      1.25,
      [52, 56, 59],
      dolphinDrums
    ),
    buildPhrase(
      { 0: 75, 2: 78, 4: 83, 6: 78, 8: 75, 10: 78, 12: 78, 16: 75 },
      1.2,
      { 0: 47, 3: 42, 6: 47, 8: 42, 10: 47, 12: 42, 16: 44 },
      1.25,
      [47, 51, 54],
      dolphinDrums
    ),
    buildPhrase(
      { 0: 73, 2: 76, 4: 80, 6: 76, 8: 78, 10: 80, 12: 76, 16: 73 },
      1.2,
      { 0: 37, 3: 44, 6: 40, 8: 37, 10: 44, 12: 40, 16: 44 },
      1.25,
      [49, 52, 56],
      dolphinDrums
    ),
    buildPhrase(
      { 0: 73, 2: 76, 4: 81, 6: 80, 8: 76, 10: 73, 12: 75, 16: 78 },
      1.2,
      { 0: 45, 3: 40, 6: 45, 8: 40, 10: 45, 12: 47, 16: 42 },
      1.25,
      [45, 49, 52],
      dolphinDrums
    ),
  ],
};

const coralDrums = {
  kicks: { 0: 0.98, 5: 0.35, 8: 0.94, 12: 0.76, 16: 0.76 },
  claps: { 4: 0.92, 12: 0.25, 16: 0.25 },
  hats: { 0: 0.32, 2: 0.44, 3: 0.22, 4: 0.3, 6: 0.48, 8: 0.32, 10: 0.48, 12: 0.52, 14: 0.38, 16: 0.52, 18: 0.38 },
  cueLevel: 0.8,
};

/**
 * Mid 2: Coral Bounce — G Major crisp syncopated bells and funky bass (96 BPM).
 * Progression: G -> D -> Em -> C.
 */
const CORAL_BOUNCE: TrackDefinition = {
  id: 'coral-bounce',
  name: 'Coral Bounce',
  tagline: 'Crisp bells · Playful funk',
  level: 'standard',
  defaultBpm: 96,
  keyLabel: 'G Major',
  accentHex: '#ffb347',
  scaleMidi: [67, 69, 71, 74, 76, 79, 81, 83, 86],
  fanfareMidi: [67, 71, 74, 79, 83, 86],
  swing: 0.05,
  voice: {
    leadWave: 'triangle',
    leadFilterHz: 3000,
    bassWave: 'sawtooth',
    bassFilterHz: 740,
    padWave: 'triangle',
    padGain: 0.04,
    delayTimeBeats: 0.5,
    delayFeedback: 0.18,
  },
  phrases: [
    buildPhrase(
      { 0: 79, 3: 74, 4: 76, 7: 79, 8: 83, 10: 79, 12: 74, 16: 79 },
      1.25,
      { 0: 43, 3: 43, 6: 50, 8: 43, 10: 47, 12: 50, 16: 47 },
      1.4,
      [43, 47, 50, 55],
      coralDrums
    ),
    buildPhrase(
      { 0: 78, 3: 74, 4: 78, 7: 81, 8: 86, 10: 81, 12: 78, 16: 74 },
      1.25,
      { 0: 38, 3: 38, 6: 45, 8: 38, 10: 42, 12: 45, 16: 42 },
      1.4,
      [50, 54, 57],
      coralDrums
    ),
    buildPhrase(
      { 0: 76, 3: 71, 4: 76, 7: 79, 8: 83, 10: 79, 12: 76, 16: 71 },
      1.25,
      { 0: 40, 3: 40, 6: 47, 8: 40, 10: 43, 12: 47, 16: 43 },
      1.4,
      [40, 47, 52, 55],
      coralDrums
    ),
    buildPhrase(
      { 0: 79, 2: 76, 4: 72, 6: 76, 8: 79, 10: 81, 12: 79, 16: 76 },
      1.25,
      { 0: 48, 3: 48, 6: 43, 8: 48, 10: 45, 12: 43, 16: 45 },
      1.4,
      [48, 52, 55],
      coralDrums
    ),
  ],
};

const jettyDrums = {
  kicks: { 0: 1.0, 7: 0.36, 8: 0.94, 12: 0.68, 16: 0.68 },
  claps: { 4: 0.92, 7: 0.2, 11: 0.32, 14: 0.22 },
  hats: { 0: 0.28, 1: 0.22, 2: 0.56, 3: 0.3, 4: 0.28, 6: 0.54, 8: 0.28, 10: 0.56, 11: 0.32, 12: 0.44, 14: 0.4, 16: 0.44, 18: 0.4 },
  cueLevel: 0.8,
};

/**
 * Mid 6: Jetty Shuffle — F Minor bouncy UK garage with warm chords & syncopated drums (98 BPM).
 * Recorded MP3 loop provides produced audio; these 5-beat phrases act as fallback.
 * Progression: Fm9 -> Dbmaj9 -> Bbm9 -> C7sus4.
 */
const JETTY_SHUFFLE: TrackDefinition = {
  id: 'jetty-shuffle',
  name: 'Jetty Shuffle',
  tagline: 'UK garage · Warm chords',
  level: 'standard',
  defaultBpm: 98,
  keyLabel: 'F Minor',
  accentHex: '#7ad7ff',
  scaleMidi: [65, 68, 70, 72, 75, 77, 80, 82, 84],
  fanfareMidi: [65, 68, 72, 77, 80, 84],
  swing: 0.18,
  voice: {
    leadWave: 'triangle',
    leadFilterHz: 2900,
    bassWave: 'sawtooth',
    bassFilterHz: 760,
    padWave: 'sine',
    padGain: 0.05,
    delayTimeBeats: 0.375,
    delayFeedback: 0.22,
  },
  phrases: [
    buildPhrase(
      { 0: 72, 3: 75, 6: 77, 8: 75, 10: 72 },
      1.2,
      { 0: 41, 3: 48, 6: 53, 8: 41, 11: 44, 12: 44, 16: 48 },
      1.3,
      [53, 56, 60, 63],
      jettyDrums
    ),
    buildPhrase(
      { 0: 72, 3: 70, 6: 68, 8: 72, 10: 75 },
      1.2,
      { 0: 37, 3: 44, 6: 49, 8: 37, 11: 41, 12: 41, 16: 44 },
      1.3,
      [49, 53, 56, 60],
      jettyDrums
    ),
    buildPhrase(
      { 0: 70, 3: 72, 6: 75, 8: 73, 10: 70 },
      1.2,
      { 0: 34, 3: 41, 6: 46, 8: 34, 11: 37, 12: 37, 16: 41 },
      1.3,
      [46, 49, 53, 56],
      jettyDrums
    ),
    buildPhrase(
      { 0: 70, 3: 68, 6: 70, 8: 72, 10: 67 },
      1.2,
      { 0: 36, 3: 43, 6: 48, 8: 36, 11: 41, 12: 41, 16: 43 },
      1.3,
      [48, 53, 55, 58],
      jettyDrums
    ),
  ],
};

const starfishDrums = {
  kicks: { 0: 1.0, 3: 0.5, 8: 0.96, 11: 0.4, 12: 0.78, 16: 0.78 },
  claps: { 4: 0.96, 12: 0.32, 16: 0.32 },
  hats: { 0: 0.35, 1: 0.2, 2: 0.48, 4: 0.32, 5: 0.2, 6: 0.52, 8: 0.35, 10: 0.52, 12: 0.54, 14: 0.45, 16: 0.54, 18: 0.45 },
  cueLevel: 0.82,
};

/**
 * Mid 4: Starfish Groove — C Minor retro square funk with snappy syncopation (101 BPM).
 * Progression: Cm7 -> Abmaj7 -> Fm7 -> G7sus4.
 */
const STARFISH_GROOVE: TrackDefinition = {
  id: 'starfish-groove',
  name: 'Starfish Groove',
  tagline: 'Retro funk · Snappy bass',
  level: 'standard',
  defaultBpm: 101,
  keyLabel: 'C Minor',
  accentHex: '#c69bff',
  scaleMidi: [60, 63, 65, 67, 70, 72, 75, 77, 79],
  fanfareMidi: [60, 63, 67, 72, 75, 79],
  swing: 0.04,
  voice: {
    leadWave: 'square',
    leadFilterHz: 2350,
    bassWave: 'sawtooth',
    bassFilterHz: 820,
    padWave: 'triangle',
    padGain: 0.04,
    delayTimeBeats: 0.375,
    delayFeedback: 0.18,
  },
  phrases: [
    buildPhrase(
      { 0: 72, 2: 75, 4: 79, 6: 77, 8: 75, 10: 72, 12: 70, 16: 75 },
      1.15,
      { 0: 36, 2: 36, 5: 39, 8: 43, 10: 46, 12: 36, 16: 43 },
      1.1,
      [48, 51, 55, 58],
      starfishDrums
    ),
    buildPhrase(
      { 0: 75, 2: 72, 4: 75, 6: 79, 8: 77, 10: 75, 12: 72, 16: 75 },
      1.15,
      { 0: 44, 2: 44, 5: 48, 8: 44, 10: 39, 12: 44, 16: 48 },
      1.1,
      [44, 48, 51, 55],
      starfishDrums
    ),
    buildPhrase(
      { 0: 77, 2: 75, 4: 72, 6: 75, 8: 77, 10: 79, 12: 77, 16: 75 },
      1.15,
      { 0: 41, 2: 41, 5: 44, 8: 41, 10: 48, 12: 41, 16: 44 },
      1.1,
      [41, 44, 48, 51],
      starfishDrums
    ),
    buildPhrase(
      { 0: 74, 2: 77, 4: 79, 6: 77, 8: 74, 10: 72, 12: 74, 16: 79 },
      1.15,
      { 0: 43, 2: 43, 5: 46, 8: 43, 10: 38, 12: 43, 16: 38 },
      1.1,
      [43, 48, 50, 53],
      starfishDrums
    ),
  ],
};

// ============================================================================
// HARD LEVEL TRACKS (fast, energetic tempos)
// ============================================================================

const riptideDrums = {
  kicks: { 0: 1.0, 2: 0.36, 8: 1.0, 10: 0.5, 12: 0.86, 16: 0.86 },
  claps: { 4: 1.0, 14: 0.24, 18: 0.24 },
  hats: {
    0: 0.4, 1: 0.2, 2: 0.52, 3: 0.25,
    4: 0.35, 5: 0.22, 6: 0.55, 7: 0.28,
    8: 0.42, 9: 0.2, 10: 0.55, 11: 0.3,
    12: 0.58, 13: 0.22, 14: 0.42, 15: 0.24,
    16: 0.58, 17: 0.22, 18: 0.42, 19: 0.28,
  },
  cueLevel: 0.85,
};

/**
 * Hard 1: Riptide Rush — A Minor punchy drums and soaring synth hook (110 BPM).
 */
const RIPTIDE_RUSH: TrackDefinition = {
  id: 'riptide-rush',
  name: 'Riptide Rush',
  tagline: 'Punchy drums · Fast synth',
  level: 'challenge',
  defaultBpm: 110,
  keyLabel: 'A Minor',
  accentHex: '#ff8a5b',
  scaleMidi: [69, 72, 74, 76, 79, 81, 84, 86, 88],
  fanfareMidi: [69, 72, 76, 81, 84, 88],
  swing: 0,
  voice: {
    leadWave: 'sawtooth',
    leadFilterHz: 3400,
    bassWave: 'sawtooth',
    bassFilterHz: 920,
    padWave: 'triangle',
    padGain: 0.055,
    delayTimeBeats: 0.5,
    delayFeedback: 0.25,
  },
  phrases: [
    buildPhrase(
      { 0: 76, 2: 81, 4: 84, 6: 83, 8: 81, 9: 79, 10: 76, 12: 81, 16: 84 },
      1.15,
      { 0: 45, 2: 45, 4: 57, 6: 45, 8: 45, 10: 57, 12: 45, 14: 52, 16: 45, 18: 52 },
      0.95,
      [45, 52, 57, 60],
      riptideDrums
    ),
    buildPhrase(
      { 0: 77, 2: 81, 4: 84, 6: 81, 8: 86, 9: 84, 10: 81, 12: 77, 16: 81 },
      1.15,
      { 0: 41, 2: 41, 4: 53, 6: 41, 8: 41, 10: 53, 12: 41, 14: 48, 16: 41, 18: 48 },
      0.95,
      [41, 48, 53, 57],
      riptideDrums
    ),
    buildPhrase(
      { 0: 79, 2: 84, 4: 88, 6: 86, 8: 84, 9: 81, 10: 79, 12: 84, 16: 88 },
      1.15,
      { 0: 48, 2: 48, 4: 60, 6: 48, 8: 48, 10: 60, 12: 48, 14: 55, 16: 48, 18: 55 },
      0.95,
      [48, 55, 60, 64],
      riptideDrums
    ),
    buildPhrase(
      { 0: 79, 2: 83, 4: 86, 6: 83, 8: 84, 9: 83, 10: 79, 12: 79, 16: 83 },
      1.15,
      { 0: 43, 2: 43, 4: 55, 6: 43, 8: 43, 10: 55, 12: 43, 14: 50, 16: 43, 18: 50 },
      0.95,
      [43, 50, 55, 59],
      riptideDrums
    ),
  ],
};

const mantaDrums = {
  kicks: { 0: 1.0, 4: 0.38, 6: 0.44, 8: 1.0, 10: 0.42, 12: 0.88, 16: 0.88 },
  claps: { 4: 0.98, 10: 0.22, 14: 0.28, 18: 0.28 },
  hats: { 0: 0.42, 2: 0.56, 4: 0.38, 6: 0.58, 8: 0.44, 9: 0.24, 10: 0.56, 12: 0.6, 14: 0.46, 16: 0.6, 18: 0.46 },
  cueLevel: 0.86,
};

/**
 * Hard 2: Manta Glide — D Minor sweeping square bass and shimmering high synth (114 BPM).
 * Progression: Dm -> Bb -> C -> A7.
 */
const MANTA_GLIDE: TrackDefinition = {
  id: 'manta-glide',
  name: 'Manta Glide',
  tagline: 'Sweeping synth · Swift glide',
  level: 'challenge',
  defaultBpm: 114,
  keyLabel: 'D Minor',
  accentHex: '#ff9e6d',
  scaleMidi: [62, 65, 67, 69, 72, 74, 77, 79, 81],
  fanfareMidi: [62, 65, 69, 74, 77, 81],
  swing: 0,
  voice: {
    leadWave: 'sawtooth',
    leadFilterHz: 2950,
    bassWave: 'square',
    bassFilterHz: 760,
    padWave: 'sine',
    padGain: 0.055,
    delayTimeBeats: 0.75,
    delayFeedback: 0.26,
  },
  phrases: [
    buildPhrase(
      { 0: 74, 2: 77, 4: 81, 6: 77, 8: 79, 10: 77, 12: 74, 16: 81 },
      1.1,
      { 0: 38, 3: 45, 6: 50, 8: 38, 10: 45, 12: 38, 14: 41, 16: 45 },
      0.95,
      [50, 53, 57],
      mantaDrums
    ),
    buildPhrase(
      { 0: 74, 2: 77, 4: 82, 6: 81, 8: 77, 10: 74, 12: 77, 16: 82 },
      1.1,
      { 0: 46, 3: 41, 6: 46, 8: 41, 10: 46, 12: 46, 14: 41, 16: 46 },
      0.95,
      [46, 50, 53],
      mantaDrums
    ),
    buildPhrase(
      { 0: 76, 2: 79, 4: 84, 6: 79, 8: 76, 10: 79, 12: 81, 16: 79 },
      1.1,
      { 0: 36, 3: 43, 6: 48, 8: 36, 10: 43, 12: 36, 14: 40, 16: 43 },
      0.95,
      [48, 52, 55],
      mantaDrums
    ),
    buildPhrase(
      { 0: 76, 2: 79, 4: 81, 6: 79, 8: 76, 10: 73, 12: 76, 16: 73 },
      1.1,
      { 0: 45, 3: 40, 6: 45, 8: 40, 10: 45, 12: 45, 14: 40, 16: 43 },
      0.95,
      [45, 49, 52, 55],
      mantaDrums
    ),
  ],
};

const abyssalDrums = {
  kicks: { 0: 1.0, 3: 0.45, 6: 0.35, 8: 1.0, 12: 0.9, 16: 0.9 },
  claps: { 4: 1.0, 12: 0.4, 16: 0.4 },
  hats: {
    0: 0.45, 2: 0.58, 3: 0.3, 4: 0.4, 6: 0.58, 7: 0.3,
    8: 0.45, 10: 0.58, 11: 0.32, 12: 0.62, 14: 0.48, 15: 0.28,
    16: 0.62, 18: 0.48, 19: 0.28,
  },
  cueLevel: 0.88,
};

/**
 * Hard 2: Abyssal Sprint — E Minor driving arcade arpeggio (118 BPM).
 * Progression: Em -> C -> G -> D.
 */
const ABYSSAL_SPRINT: TrackDefinition = {
  id: 'abyssal-sprint',
  name: 'Abyssal Sprint',
  tagline: 'Driving arp · High energy',
  level: 'challenge',
  defaultBpm: 118,
  keyLabel: 'E Minor',
  accentHex: '#ff6b7a',
  scaleMidi: [64, 67, 69, 71, 74, 76, 79, 81, 83],
  fanfareMidi: [64, 67, 71, 76, 79, 83],
  swing: 0,
  voice: {
    leadWave: 'square',
    leadFilterHz: 3600,
    bassWave: 'sawtooth',
    bassFilterHz: 980,
    padWave: 'triangle',
    padGain: 0.05,
    delayTimeBeats: 0.375,
    delayFeedback: 0.24,
  },
  phrases: [
    buildPhrase(
      { 0: 76, 1: 79, 2: 83, 4: 79, 6: 76, 8: 83, 10: 81, 12: 79, 16: 76 },
      1.0,
      { 0: 40, 2: 52, 4: 40, 6: 47, 8: 40, 10: 52, 12: 40, 16: 43 },
      0.9,
      [40, 47, 52, 55],
      abyssalDrums
    ),
    buildPhrase(
      { 0: 72, 1: 76, 2: 79, 4: 76, 6: 72, 8: 79, 10: 76, 12: 79, 16: 83 },
      1.0,
      { 0: 36, 2: 48, 4: 36, 6: 43, 8: 36, 10: 48, 12: 36, 16: 40 },
      0.9,
      [48, 52, 55],
      abyssalDrums
    ),
    buildPhrase(
      { 0: 74, 1: 79, 2: 83, 4: 79, 6: 74, 8: 86, 10: 83, 12: 81, 16: 79 },
      1.0,
      { 0: 43, 2: 55, 4: 43, 6: 50, 8: 43, 10: 55, 12: 43, 16: 47 },
      0.9,
      [43, 47, 50, 55],
      abyssalDrums
    ),
    buildPhrase(
      { 0: 74, 1: 78, 2: 81, 4: 78, 6: 74, 8: 81, 10: 78, 12: 76, 16: 74 },
      1.0,
      { 0: 38, 2: 50, 4: 38, 6: 45, 8: 38, 10: 50, 12: 38, 16: 42 },
      0.9,
      [50, 54, 57],
      abyssalDrums
    ),
  ],
};

const breakerDrums = {
  kicks: { 0: 1.0, 6: 0.36, 8: 0.96, 12: 0.72, 16: 0.72 },
  claps: { 4: 1.0, 7: 0.24, 10: 0.34, 14: 0.24, 18: 0.28 },
  hats: {
    0: 0.46, 1: 0.24, 2: 0.62, 3: 0.28,
    4: 0.46, 5: 0.24, 6: 0.62, 7: 0.28,
    8: 0.46, 9: 0.24, 10: 0.62, 11: 0.28,
    12: 0.56, 13: 0.22, 14: 0.44, 15: 0.22,
    16: 0.56, 17: 0.22, 18: 0.44, 19: 0.24,
  },
  cueLevel: 0.88,
};

/**
 * Hard 5: Breaker Line — B Minor drum-and-bass energy with fast breakbeat over a clear pulse (120 BPM).
 * Recorded MP3 loop provides produced audio; these 5-beat phrases act as fallback.
 * Progression: Bm9 -> Gmaj9 -> Dmaj9 -> F#m7.
 */
const BREAKER_LINE: TrackDefinition = {
  id: 'breaker-line',
  name: 'Breaker Line',
  tagline: 'DnB breakbeat · Clear pulse',
  level: 'challenge',
  defaultBpm: 120,
  keyLabel: 'B Minor',
  accentHex: '#ff7a9e',
  scaleMidi: [71, 74, 76, 78, 81, 83, 86, 88, 90],
  fanfareMidi: [71, 74, 78, 83, 86, 90],
  swing: 0,
  voice: {
    leadWave: 'sawtooth',
    leadFilterHz: 3750,
    bassWave: 'sawtooth',
    bassFilterHz: 1080,
    padWave: 'triangle',
    padGain: 0.055,
    delayTimeBeats: 0.5,
    delayFeedback: 0.26,
  },
  phrases: [
    buildPhrase(
      { 0: 74, 2: 78, 4: 81, 6: 78, 8: 83, 10: 81 },
      1.05,
      { 0: 35, 3: 35, 4: 38, 8: 42, 12: 35, 16: 35 },
      1.1,
      [59, 62, 66, 69],
      breakerDrums
    ),
    buildPhrase(
      { 0: 78, 2: 74, 4: 79, 6: 78, 8: 81, 10: 78 },
      1.05,
      { 0: 31, 3: 31, 4: 38, 8: 35, 12: 31, 16: 31 },
      1.1,
      [55, 59, 62, 66],
      breakerDrums
    ),
    buildPhrase(
      { 0: 81, 2: 78, 4: 83, 6: 81, 8: 78, 10: 76 },
      1.05,
      { 0: 38, 3: 38, 4: 33, 8: 38, 12: 38, 16: 38 },
      1.1,
      [50, 54, 57, 61],
      breakerDrums
    ),
    buildPhrase(
      { 0: 76, 2: 78, 4: 81, 6: 78, 8: 76, 10: 73 },
      1.05,
      { 0: 42, 3: 42, 4: 37, 8: 40, 12: 42, 16: 42 },
      1.1,
      [54, 57, 61, 64],
      breakerDrums
    ),
  ],
};

const tsunamiDrums = {
  kicks: { 0: 1.0, 2: 0.42, 4: 0.5, 8: 1.0, 10: 0.55, 12: 0.94, 16: 0.94 },
  claps: { 4: 1.0, 12: 0.44, 16: 0.44 },
  hats: {
    0: 0.48, 1: 0.26, 2: 0.6, 3: 0.3,
    4: 0.48, 5: 0.28, 6: 0.62, 7: 0.34,
    8: 0.5, 9: 0.28, 10: 0.62, 11: 0.36,
    12: 0.64, 13: 0.3, 14: 0.54, 15: 0.3,
    16: 0.64, 17: 0.3, 18: 0.54, 19: 0.34,
  },
  cueLevel: 0.9,
};

/**
 * Hard 4: Tsunami Pulse — G Minor turbo synthwave sprint (124 BPM).
 * Progression: Gm -> Eb -> F -> D.
 */
const TSUNAMI_PULSE: TrackDefinition = {
  id: 'tsunami-pulse',
  name: 'Tsunami Pulse',
  tagline: 'Turbo synthwave · Peak rush',
  level: 'challenge',
  defaultBpm: 124,
  keyLabel: 'G Minor',
  accentHex: '#ff5c7c',
  scaleMidi: [67, 70, 72, 74, 77, 79, 82, 84, 86],
  fanfareMidi: [67, 70, 74, 79, 82, 86],
  swing: 0,
  voice: {
    leadWave: 'sawtooth',
    leadFilterHz: 3900,
    bassWave: 'sawtooth',
    bassFilterHz: 1120,
    padWave: 'triangle',
    padGain: 0.055,
    delayTimeBeats: 0.5,
    delayFeedback: 0.22,
  },
  phrases: [
    buildPhrase(
      { 0: 79, 2: 82, 4: 86, 5: 84, 6: 82, 8: 79, 10: 82, 12: 86, 16: 79 },
      0.95,
      { 0: 43, 1: 43, 2: 55, 4: 43, 6: 50, 8: 43, 10: 55, 12: 43, 16: 46 },
      0.8,
      [43, 50, 55, 58],
      tsunamiDrums
    ),
    buildPhrase(
      { 0: 79, 2: 82, 4: 87, 5: 86, 6: 82, 8: 79, 10: 82, 12: 84, 16: 82 },
      0.95,
      { 0: 39, 1: 39, 2: 51, 4: 39, 6: 46, 8: 39, 10: 51, 12: 39, 16: 43 },
      0.8,
      [51, 55, 58],
      tsunamiDrums
    ),
    buildPhrase(
      { 0: 77, 2: 81, 4: 84, 5: 82, 6: 81, 8: 77, 10: 81, 12: 84, 16: 81 },
      0.95,
      { 0: 41, 1: 41, 2: 53, 4: 41, 6: 48, 8: 41, 10: 53, 12: 41, 16: 45 },
      0.8,
      [41, 45, 48, 53],
      tsunamiDrums
    ),
    buildPhrase(
      { 0: 74, 2: 78, 4: 81, 5: 84, 6: 81, 8: 78, 10: 81, 12: 86, 16: 81 },
      0.95,
      { 0: 38, 1: 38, 2: 50, 4: 38, 6: 45, 8: 38, 10: 50, 12: 38, 16: 42 },
      0.8,
      [50, 54, 57],
      tsunamiDrums
    ),
  ],
};

// The sequenced phrases provide a fallback on browsers that cannot decode the recording.
const MONSOON_LANTERNS: TrackDefinition = {
  ...SUNLIT_CURRENT,
  id: 'monsoon-lanterns',
  name: 'Monsoon Lanterns',
  tagline: 'Plucked strings · Hand drums',
  accentHex: '#ffad72',
};

export const TRACKS: readonly TrackDefinition[] = [
  DRIFTWOOD_LULLABY,
  PEARL_TIDE,
  KELP_SWAY,
  MANGO_REEF,
  LAGOON_DRIFT,
  SUNLIT_CURRENT,
  MONSOON_LANTERNS,
  DOLPHIN_HOP,
  CORAL_BOUNCE,
  JETTY_SHUFFLE,
  STARFISH_GROOVE,
  RIPTIDE_RUSH,
  MANTA_GLIDE,
  ABYSSAL_SPRINT,
  BREAKER_LINE,
  TSUNAMI_PULSE,
  ...MODE_TRACKS,
];

export function getTrack(id: TrackId): TrackDefinition {
  return TRACKS.find((t) => t.id === id) ?? DRIFTWOOD_LULLABY;
}

export function getSharedTracksForLevel(level: MathLevel): readonly TrackDefinition[] {
  return TRACKS.filter((t) => t.level === level && !t.mode);
}

export function getModeSpecificTracks(
  mode: GameMode,
  level: MathLevel
): readonly TrackDefinition[] {
  return TRACKS.filter((t) => t.level === level && t.mode === mode);
}

export function getTracksForLevel(
  level: MathLevel,
  mode?: GameMode
): readonly TrackDefinition[] {
  if (!mode) {
    return TRACKS.filter((t) => t.level === level);
  }
  return TRACKS.filter((t) => t.level === level && (!t.mode || t.mode === mode));
}

export function getDefaultTrackForLevel(level: MathLevel, mode?: GameMode): TrackDefinition {
  return getTracksForLevel(level, mode)[0] ?? DRIFTWOOD_LULLABY;
}

export function isRandomTrack(selection: TrackSelection): selection is typeof RANDOM_TRACK_ID {
  return selection === RANDOM_TRACK_ID;
}

export function getLevelBpmRange(
  level: MathLevel,
  mode?: GameMode
): { min: number; max: number } {
  const tracks = getTracksForLevel(level, mode);
  if (tracks.length === 0) {
    return { min: DRIFTWOOD_LULLABY.defaultBpm, max: DRIFTWOOD_LULLABY.defaultBpm };
  }
  let min = tracks[0].defaultBpm;
  let max = tracks[0].defaultBpm;
  for (let i = 1; i < tracks.length; i++) {
    const bpm = tracks[i].defaultBpm;
    if (bpm < min) min = bpm;
    if (bpm > max) max = bpm;
  }
  return { min, max };
}

/**
 * Picks a random track from the given math level (and optional game mode),
 * avoiding repeating `excludeTrackId` when at least two tracks exist in that pool.
 */
export function pickRandomTrack(
  level: MathLevel,
  options?: { mode?: GameMode; excludeTrackId?: TrackId | null; rng?: () => number }
): TrackDefinition {
  const candidates = getTracksForLevel(level, options?.mode);
  if (candidates.length === 0) return DRIFTWOOD_LULLABY;
  const exclude = options?.excludeTrackId ?? null;
  const filtered =
    exclude && candidates.length > 1 ? candidates.filter((t) => t.id !== exclude) : candidates;
  const pool = filtered.length > 0 ? filtered : candidates;
  const rng = options?.rng ?? defaultRandom;
  const raw = rng();
  const clamped = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 0.9999999999999999) : 0;
  return pool[Math.floor(clamped * pool.length)];
}

/**
 * Resolves a player's track selection into a concrete track for a round.
 * Falls back to a random pick from the level & mode when no track is selected ('random')
 * or when the selection does not belong to the chosen level & mode.
 */
export function resolveTrackForRound(
  level: MathLevel,
  selection: TrackSelection,
  options?: { mode?: GameMode; excludeTrackId?: TrackId | null; rng?: () => number }
): { track: TrackDefinition; wasRandom: boolean } {
  if (isRandomTrack(selection)) {
    return { track: pickRandomTrack(level, options), wasRandom: true };
  }
  const matched = getTracksForLevel(level, options?.mode).find((t) => t.id === selection);
  if (matched) {
    return { track: matched, wasRandom: false };
  }
  return { track: pickRandomTrack(level, options), wasRandom: true };
}

export function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}
