import { STEPS_PER_PHRASE } from './rules';
import type { GameMode, MathLevel, TrackDefinition, TrackId, TrackStep } from './types';

interface DrumPattern {
  kicks: Record<number, number>;
  claps: Record<number, number>;
  hats: Record<number, number>;
  cueLevel: number;
}

interface ScaleDef {
  label: string;
  rootMidi: number; // melody octave root (e.g. 60 = C4)
  intervals: readonly number[]; // 7 diatonic scale semitones
  chords: readonly (readonly [number, number, number, number])[]; // 4-phrase progression in scale degrees (0-based)
}

const MAJOR: readonly number[] = [0, 2, 4, 5, 7, 9, 11];
const MINOR: readonly number[] = [0, 2, 3, 5, 7, 8, 10];
const MAJOR_CHORDS = [
  [0, 2, 4, 6],
  [5, 7, 9, 11],
  [3, 5, 7, 9],
  [4, 6, 8, 10],
] as const;
const MAJOR_ALT_CHORDS = [
  [0, 2, 4, 6],
  [4, 6, 8, 10],
  [5, 7, 9, 11],
  [3, 5, 7, 9],
] as const;
const MINOR_CHORDS = [
  [0, 2, 4, 6],
  [5, 7, 9, 11],
  [3, 5, 7, 9],
  [4, 6, 8, 10],
] as const;
const MINOR_ALT_CHORDS = [
  [0, 2, 4, 6],
  [2, 4, 6, 8],
  [5, 7, 9, 11],
  [4, 6, 8, 10],
] as const;

function degreeToMidi(rootMidi: number, intervals: readonly number[], degree: number): number {
  const oct = Math.floor(degree / 7);
  const idx = ((degree % 7) + 7) % 7;
  return rootMidi + oct * 12 + intervals[idx];
}

function buildPhrase(
  notes: Partial<Record<number, number>>,
  melodyDur: number,
  bass: Partial<Record<number, number>>,
  bassDur: number,
  chord: number[],
  drums: DrumPattern
): TrackStep[] {
  const steps: TrackStep[] = Array.from({ length: STEPS_PER_PHRASE }, () => ({}));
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

interface TrackSpec {
  id: TrackId;
  name: string;
  tagline: string;
  mode: GameMode;
  level: MathLevel;
  bpm: number;
  keyLabel: string;
  rootMidi: number;
  quality: 'maj' | 'min';
  altProgression?: boolean;
  accentHex: string;
  swing: number;
  leadWave: OscillatorType;
  leadFilterHz: number;
  bassWave: OscillatorType;
  bassFilterHz: number;
  padWave: OscillatorType;
  padGain: number;
  delayTimeBeats: number;
  delayFeedback: number;
  melodyPattern: readonly (readonly [number, number])[]; // [step, degreeOffset]
  melodyDur: number;
  bassPattern: readonly (readonly [number, number])[]; // [step, bassDegreeOffset]
  bassDur: number;
  drumSeed: number;
}

function makeDrumPattern(spec: TrackSpec): DrumPattern {
  const s = spec.drumSeed;
  const isEasy = spec.level === 'beginner';
  const isHard = spec.level === 'challenge';

  const kicks: Record<number, number> = {
    0: isHard ? 1.0 : isEasy ? 0.88 : 0.96,
    8: isHard ? 0.98 : isEasy ? 0.82 : 0.92,
    12: isHard ? 0.84 : isEasy ? 0.54 : 0.72,
    16: isHard ? 0.84 : isEasy ? 0.54 : 0.72,
  };
  // Unique accent kick inside beats 1-3 so every track has a distinct groove
  const extraKickSteps = [
    [6],
    [7],
    [3],
    [5],
    [10],
    [2, 10],
    [6, 10],
    [3, 7],
    [5, 11],
    [2, 6],
    [3, 10],
    [4, 10],
    [1, 6],
    [2, 7],
    [3, 6],
  ];
  const extras = extraKickSteps[s % extraKickSteps.length];
  for (const step of extras) {
    if (step !== 0 && step !== 8 && step !== 12 && step !== 16) {
      kicks[step] = isHard ? 0.42 + (s % 3) * 0.04 : 0.28 + (s % 4) * 0.04;
    }
  }

  const claps: Record<number, number> = {
    4: isHard ? 1.0 : isEasy ? 0.74 : 0.9,
  };
  if (s % 3 === 1) claps[10] = isEasy ? 0.22 : 0.3;
  else if (s % 3 === 2) {
    claps[14] = isEasy ? 0.2 : 0.28;
    if (isHard) claps[18] = 0.28;
  } else if (spec.mode === 'sequence' || isHard) {
    claps[12] = isHard ? 0.36 : 0.24;
    claps[16] = isHard ? 0.36 : 0.24;
  }
  if (spec.mode === 'rhythm' && s % 2 === 1 && !claps[11]) claps[11] = 0.22;

  const hats: Record<number, number> = {};
  const hatBase = isHard ? 0.44 : isEasy ? 0.22 : 0.3;
  const hatOff = isHard ? 0.58 : isEasy ? 0.36 : 0.48;
  for (let i = 0; i < STEPS_PER_PHRASE; i++) {
    const modeDense =
      spec.mode === 'sequence' ? i % 2 === 0 || (isHard && i < 12) : i % 2 === 0;
    if (modeDense) {
      hats[i] = i % 4 === 2 ? hatOff : hatBase;
    } else if ((i + s) % 5 === 0 || (isHard && (i + s) % 3 === 0)) {
      hats[i] = isHard ? 0.26 + (s % 3) * 0.03 : 0.18 + (s % 3) * 0.03;
    }
  }
  // Keep beats 4-5 cleanly supportive for answer cues
  hats[12] = isHard ? 0.58 : isEasy ? 0.38 : 0.48;
  hats[16] = hats[12];

  const cueLevel = isHard ? 0.86 : isEasy ? 0.68 : 0.78;
  return { kicks, claps, hats, cueLevel };
}

function buildTrack(spec: TrackSpec): TrackDefinition {
  const scale: ScaleDef = {
    label: spec.keyLabel,
    rootMidi: spec.rootMidi,
    intervals: spec.quality === 'maj' ? MAJOR : MINOR,
    chords:
      spec.quality === 'maj'
        ? spec.altProgression
          ? MAJOR_ALT_CHORDS
          : MAJOR_CHORDS
        : spec.altProgression
          ? MINOR_ALT_CHORDS
          : MINOR_CHORDS,
  };

  const drums = makeDrumPattern(spec);
  const scaleMidi = [0, 1, 2, 4, 5, 7, 8, 9, 11].map((d) =>
    degreeToMidi(scale.rootMidi, scale.intervals, d)
  );
  const fanfareMidi = [0, 2, 4, 7, 9, 11].map((d) =>
    degreeToMidi(scale.rootMidi, scale.intervals, d)
  );

  const phrases: TrackStep[][] = scale.chords.map((chordDegs, pIdx) => {
    const chordRootDeg = chordDegs[0];
    const chordMidi = chordDegs.map((d) => degreeToMidi(scale.rootMidi - 12, scale.intervals, d));
    const melody: Partial<Record<number, number>> = {};
    for (const [step, degOff] of spec.melodyPattern) {
      // Subtle melodic variation on phrase 2 and phrase 4 so loops feel musical, not robotic
      const varOff = pIdx === 3 && step >= 8 ? 1 : pIdx === 1 && step === 4 ? 2 : 0;
      melody[step] = degreeToMidi(scale.rootMidi, scale.intervals, chordRootDeg + degOff + varOff);
    }
    const bass: Partial<Record<number, number>> = {};
    for (const [step, bOff] of spec.bassPattern) {
      bass[step] = degreeToMidi(scale.rootMidi - 24, scale.intervals, chordRootDeg + bOff);
    }
    return buildPhrase(melody, spec.melodyDur, bass, spec.bassDur, chordMidi, drums);
  });

  return {
    id: spec.id,
    name: spec.name,
    tagline: spec.tagline,
    level: spec.level,
    mode: spec.mode,
    defaultBpm: spec.bpm,
    keyLabel: spec.keyLabel,
    accentHex: spec.accentHex,
    scaleMidi,
    fanfareMidi,
    swing: spec.swing,
    voice: {
      leadWave: spec.leadWave,
      leadFilterHz: spec.leadFilterHz,
      bassWave: spec.bassWave,
      bassFilterHz: spec.bassFilterHz,
      padWave: spec.padWave,
      padGain: spec.padGain,
      delayTimeBeats: spec.delayTimeBeats,
      delayFeedback: spec.delayFeedback,
    },
    phrases,
  };
}

const MODE_TRACK_SPECS: readonly TrackSpec[] = [
  // ==========================================================================
  // BEAT TAP (rhythm) — 15 new tracks (5 Basic, 5 Mid, 5 Hard)
  // ==========================================================================
  {
    id: 'shell-waltz', name: 'Shell Waltz', tagline: 'Bright pluck · Lilt groove',
    mode: 'rhythm', level: 'beginner', bpm: 71, keyLabel: 'F Major', rootMidi: 65, quality: 'maj',
    accentHex: '#7ef2dc', swing: 0.09,
    leadWave: 'triangle', leadFilterHz: 2250, bassWave: 'sine', bassFilterHz: 430, padWave: 'sine', padGain: 0.055, delayTimeBeats: 0.5, delayFeedback: 0.2,
    melodyPattern: [[0, 2], [3, 4], [4, 7], [8, 6], [12, 4], [16, 2]], melodyDur: 1.7,
    bassPattern: [[0, 0], [5, 4], [8, 0], [12, 2], [16, 4]], bassDur: 2.3,
    drumSeed: 0,
  },
  {
    id: 'tidepool-skip', name: 'Tidepool Skip', tagline: 'Sunny bells · Hop beat',
    mode: 'rhythm', level: 'beginner', bpm: 73, keyLabel: 'G Major', rootMidi: 67, quality: 'maj', altProgression: true,
    accentHex: '#92f8e4', swing: 0.07,
    leadWave: 'sine', leadFilterHz: 2400, bassWave: 'triangle', bassFilterHz: 460, padWave: 'sine', padGain: 0.05, delayTimeBeats: 0.75, delayFeedback: 0.18,
    melodyPattern: [[0, 0], [2, 2], [4, 4], [7, 2], [10, 5], [12, 4], [16, 0]], melodyDur: 1.5,
    bassPattern: [[0, 0], [4, 4], [7, 2], [8, 0], [12, 4], [16, 2]], bassDur: 2.1,
    drumSeed: 1,
  },
  {
    id: 'sandbar-glow', name: 'Sandbar Glow', tagline: 'Warm keys · Easy bounce',
    mode: 'rhythm', level: 'beginner', bpm: 76, keyLabel: 'E Major', rootMidi: 64, quality: 'maj',
    accentHex: '#a4ffdd', swing: 0.1,
    leadWave: 'triangle', leadFilterHz: 2150, bassWave: 'sine', bassFilterHz: 410, padWave: 'triangle', padGain: 0.045, delayTimeBeats: 0.5, delayFeedback: 0.22,
    melodyPattern: [[0, 4], [2, 2], [6, 5], [8, 4], [10, 2], [12, 0], [16, 2]], melodyDur: 1.6,
    bassPattern: [[0, 0], [3, 4], [8, 0], [11, 2], [12, 4], [16, 0]], bassDur: 2.2,
    drumSeed: 2,
  },
  {
    id: 'harbor-breeze', name: 'Harbor Breeze', tagline: 'Soft lead · Harbor sway',
    mode: 'rhythm', level: 'beginner', bpm: 79, keyLabel: 'Bb Major', rootMidi: 70, quality: 'maj', altProgression: true,
    accentHex: '#6ce8d6', swing: 0.08,
    leadWave: 'sine', leadFilterHz: 2500, bassWave: 'triangle', bassFilterHz: 470, padWave: 'sine', padGain: 0.055, delayTimeBeats: 0.5, delayFeedback: 0.21,
    melodyPattern: [[0, 7], [3, 5], [4, 4], [8, 2], [10, 4], [12, 5], [16, 4]], melodyDur: 1.5,
    bassPattern: [[0, 0], [6, 4], [8, 2], [12, 0], [16, 4]], bassDur: 2.0,
    drumSeed: 3,
  },
  {
    id: 'coral-chime', name: 'Coral Chime', tagline: 'Crisp marimba · Bright tap',
    mode: 'rhythm', level: 'beginner', bpm: 81, keyLabel: 'Ab Major', rootMidi: 68, quality: 'maj',
    accentHex: '#7dffca', swing: 0.06,
    leadWave: 'triangle', leadFilterHz: 2600, bassWave: 'triangle', bassFilterHz: 490, padWave: 'sine', padGain: 0.05, delayTimeBeats: 0.75, delayFeedback: 0.19,
    melodyPattern: [[0, 2], [2, 4], [5, 7], [8, 5], [10, 4], [12, 2], [16, 4]], melodyDur: 1.45,
    bassPattern: [[0, 0], [2, 2], [6, 4], [8, 0], [12, 4], [16, 2]], bassDur: 1.9,
    drumSeed: 4,
  },
  // Beat Tap — Mid (90–101 BPM)
  {
    id: 'reef-runner', name: 'Reef Runner', tagline: 'Punchy pop · Upbeat tap',
    mode: 'rhythm', level: 'standard', bpm: 91, keyLabel: 'D Major', rootMidi: 62, quality: 'maj',
    accentHex: '#ffd76a', swing: 0.04,
    leadWave: 'square', leadFilterHz: 2700, bassWave: 'sawtooth', bassFilterHz: 690, padWave: 'triangle', padGain: 0.042, delayTimeBeats: 0.5, delayFeedback: 0.17,
    melodyPattern: [[0, 4], [2, 7], [4, 6], [6, 4], [8, 2], [10, 4], [12, 7], [16, 4]], melodyDur: 1.25,
    bassPattern: [[0, 0], [3, 0], [6, 4], [8, 0], [10, 2], [12, 4], [16, 0]], bassDur: 1.2,
    drumSeed: 5,
  },
  {
    id: 'pelican-pop', name: 'Pelican Pop', tagline: 'Snappy hook · Sunny groove',
    mode: 'rhythm', level: 'standard', bpm: 94, keyLabel: 'A Major', rootMidi: 69, quality: 'maj', altProgression: true,
    accentHex: '#ffbe6b', swing: 0.05,
    leadWave: 'triangle', leadFilterHz: 3100, bassWave: 'sawtooth', bassFilterHz: 740, padWave: 'sine', padGain: 0.045, delayTimeBeats: 0.5, delayFeedback: 0.19,
    melodyPattern: [[0, 0], [2, 4], [4, 5], [6, 7], [8, 5], [10, 4], [12, 2], [16, 5]], melodyDur: 1.2,
    bassPattern: [[0, 0], [2, 4], [5, 2], [8, 0], [11, 4], [12, 2], [16, 4]], bassDur: 1.25,
    drumSeed: 6,
  },
  {
    id: 'amber-surf', name: 'Amber Surf', tagline: 'Bright funk · Crisp clap',
    mode: 'rhythm', level: 'standard', bpm: 97, keyLabel: 'Eb Major', rootMidi: 63, quality: 'maj',
    accentHex: '#ffb067', swing: 0.06,
    leadWave: 'square', leadFilterHz: 2550, bassWave: 'triangle', bassFilterHz: 710, padWave: 'triangle', padGain: 0.04, delayTimeBeats: 0.375, delayFeedback: 0.18,
    melodyPattern: [[0, 7], [2, 5], [4, 4], [7, 7], [8, 9], [10, 7], [12, 5], [16, 4]], melodyDur: 1.15,
    bassPattern: [[0, 0], [2, 0], [5, 4], [8, 2], [10, 4], [12, 0], [16, 4]], bassDur: 1.2,
    drumSeed: 7,
  },
  {
    id: 'wave-snap', name: 'Wave Snap', tagline: 'Tight groove · Pop bass',
    mode: 'rhythm', level: 'standard', bpm: 99, keyLabel: 'E Minor', rootMidi: 64, quality: 'min',
    accentHex: '#7be0ff', swing: 0.05,
    leadWave: 'triangle', leadFilterHz: 3000, bassWave: 'sawtooth', bassFilterHz: 780, padWave: 'sine', padGain: 0.045, delayTimeBeats: 0.5, delayFeedback: 0.2,
    melodyPattern: [[0, 4], [3, 6], [4, 7], [6, 6], [8, 4], [10, 2], [12, 4], [16, 7]], melodyDur: 1.15,
    bassPattern: [[0, 0], [3, 2], [6, 4], [8, 0], [10, 4], [12, 2], [16, 0]], bassDur: 1.15,
    drumSeed: 8,
  },
  {
    id: 'foam-skipper', name: 'Foam Skipper', tagline: 'Zippy synth · Fast clap',
    mode: 'rhythm', level: 'standard', bpm: 101, keyLabel: 'G Minor', rootMidi: 67, quality: 'min', altProgression: true,
    accentHex: '#d1a4ff', swing: 0.04,
    leadWave: 'square', leadFilterHz: 2800, bassWave: 'sawtooth', bassFilterHz: 800, padWave: 'triangle', padGain: 0.04, delayTimeBeats: 0.375, delayFeedback: 0.17,
    melodyPattern: [[0, 2], [2, 4], [4, 7], [7, 4], [9, 5], [10, 7], [12, 4], [16, 2]], melodyDur: 1.1,
    bassPattern: [[0, 0], [2, 4], [4, 0], [7, 2], [8, 4], [12, 0], [16, 2]], bassDur: 1.1,
    drumSeed: 9,
  },
  // Beat Tap — Hard (110–124 BPM)
  {
    id: 'surf-spark', name: 'Surf Spark', tagline: 'Turbo lead · Crisp kick',
    mode: 'rhythm', level: 'challenge', bpm: 111, keyLabel: 'C# Minor', rootMidi: 61, quality: 'min',
    accentHex: '#ff9666', swing: 0,
    leadWave: 'sawtooth', leadFilterHz: 3450, bassWave: 'sawtooth', bassFilterHz: 940, padWave: 'triangle', padGain: 0.05, delayTimeBeats: 0.5, delayFeedback: 0.24,
    melodyPattern: [[0, 4], [2, 7], [4, 9], [6, 7], [8, 6], [9, 4], [10, 7], [12, 4], [16, 7]], melodyDur: 1.05,
    bassPattern: [[0, 0], [2, 0], [4, 4], [6, 2], [8, 0], [10, 4], [12, 0], [16, 4]], bassDur: 0.9,
    drumSeed: 10,
  },
  {
    id: 'storm-kite', name: 'Storm Kite', tagline: 'Driving synth · High rush',
    mode: 'rhythm', level: 'challenge', bpm: 115, keyLabel: 'F# Minor', rootMidi: 66, quality: 'min', altProgression: true,
    accentHex: '#ff7d6b', swing: 0,
    leadWave: 'square', leadFilterHz: 3550, bassWave: 'sawtooth', bassFilterHz: 980, padWave: 'triangle', padGain: 0.05, delayTimeBeats: 0.375, delayFeedback: 0.24,
    melodyPattern: [[0, 7], [1, 4], [2, 7], [4, 9], [6, 11], [8, 9], [10, 7], [12, 4], [16, 7]], melodyDur: 0.95,
    bassPattern: [[0, 0], [2, 4], [4, 0], [6, 4], [8, 2], [10, 0], [12, 4], [16, 2]], bassDur: 0.85,
    drumSeed: 11,
  },
  {
    id: 'gale-sprint', name: 'Gale Sprint', tagline: 'Rapid arp · Punchy drums',
    mode: 'rhythm', level: 'challenge', bpm: 119, keyLabel: 'C Minor', rootMidi: 60, quality: 'min',
    accentHex: '#ff6e84', swing: 0,
    leadWave: 'sawtooth', leadFilterHz: 3700, bassWave: 'square', bassFilterHz: 890, padWave: 'sine', padGain: 0.05, delayTimeBeats: 0.5, delayFeedback: 0.25,
    melodyPattern: [[0, 0], [2, 4], [3, 6], [4, 7], [6, 4], [8, 7], [10, 9], [12, 7], [16, 4]], melodyDur: 0.95,
    bassPattern: [[0, 0], [1, 0], [4, 2], [6, 4], [8, 0], [10, 2], [12, 4], [16, 0]], bassDur: 0.85,
    drumSeed: 12,
  },
  {
    id: 'crest-drive', name: 'Crest Drive', tagline: 'Soaring hook · Fast pulse',
    mode: 'rhythm', level: 'challenge', bpm: 122, keyLabel: 'A Minor', rootMidi: 69, quality: 'min', altProgression: true,
    accentHex: '#ff6577', swing: 0,
    leadWave: 'sawtooth', leadFilterHz: 3800, bassWave: 'sawtooth', bassFilterHz: 1050, padWave: 'triangle', padGain: 0.052, delayTimeBeats: 0.5, delayFeedback: 0.22,
    melodyPattern: [[0, 4], [2, 5], [4, 7], [5, 9], [6, 7], [8, 5], [10, 4], [12, 7], [16, 9]], melodyDur: 0.9,
    bassPattern: [[0, 0], [2, 2], [4, 4], [6, 0], [8, 4], [10, 2], [12, 0], [16, 4]], bassDur: 0.8,
    drumSeed: 13,
  },
  {
    id: 'vortex-beat', name: 'Vortex Beat', tagline: 'Peak surge · Arcade fire',
    mode: 'rhythm', level: 'challenge', bpm: 124, keyLabel: 'D Minor', rootMidi: 62, quality: 'min',
    accentHex: '#ff5874', swing: 0,
    leadWave: 'square', leadFilterHz: 3900, bassWave: 'sawtooth', bassFilterHz: 1120, padWave: 'triangle', padGain: 0.055, delayTimeBeats: 0.375, delayFeedback: 0.24,
    melodyPattern: [[0, 7], [1, 9], [2, 11], [4, 9], [6, 7], [8, 11], [10, 9], [12, 7], [16, 4]], melodyDur: 0.88,
    bassPattern: [[0, 0], [2, 0], [3, 4], [4, 2], [6, 4], [8, 0], [10, 4], [12, 2], [16, 0]], bassDur: 0.78,
    drumSeed: 14,
  },

  // ==========================================================================
  // CROSS LINK (cross) — 15 new tracks (5 Basic, 5 Mid, 5 Hard)
  // ==========================================================================
  {
    id: 'glass-bridge', name: 'Glass Bridge', tagline: 'Calm glass · Steady link',
    mode: 'cross', level: 'beginner', bpm: 72, keyLabel: 'C Major', rootMidi: 60, quality: 'maj', altProgression: true,
    accentHex: '#8ef2ff', swing: 0.07,
    leadWave: 'sine', leadFilterHz: 2050, bassWave: 'sine', bassFilterHz: 380, padWave: 'sine', padGain: 0.06, delayTimeBeats: 0.75, delayFeedback: 0.25,
    melodyPattern: [[0, 4], [4, 2], [6, 4], [8, 7], [12, 4], [16, 2]], melodyDur: 1.9,
    bassPattern: [[0, 0], [4, 2], [8, 4], [12, 0], [16, 2]], bassDur: 2.5,
    drumSeed: 15,
  },
  {
    id: 'mosaic-calm', name: 'Mosaic Calm', tagline: 'Warm chimes · Soft focus',
    mode: 'cross', level: 'beginner', bpm: 74, keyLabel: 'F Major', rootMidi: 65, quality: 'maj',
    accentHex: '#a1f0da', swing: 0.08,
    leadWave: 'triangle', leadFilterHz: 2000, bassWave: 'sine', bassFilterHz: 390, padWave: 'triangle', padGain: 0.052, delayTimeBeats: 0.5, delayFeedback: 0.24,
    melodyPattern: [[0, 2], [3, 4], [6, 2], [8, 5], [10, 4], [12, 2], [16, 0]], melodyDur: 1.85,
    bassPattern: [[0, 0], [5, 2], [8, 4], [12, 2], [16, 0]], bassDur: 2.4,
    drumSeed: 16,
  },
  {
    id: 'knot-garden', name: 'Knot Garden', tagline: 'Woven pluck · Zen flow',
    mode: 'cross', level: 'beginner', bpm: 77, keyLabel: 'D Major', rootMidi: 62, quality: 'maj', altProgression: true,
    accentHex: '#84f7cf', swing: 0.09,
    leadWave: 'sine', leadFilterHz: 2250, bassWave: 'triangle', bassFilterHz: 420, padWave: 'sine', padGain: 0.058, delayTimeBeats: 0.75, delayFeedback: 0.26,
    melodyPattern: [[0, 0], [2, 4], [4, 2], [8, 4], [10, 7], [12, 4], [16, 2]], melodyDur: 1.75,
    bassPattern: [[0, 0], [3, 2], [6, 4], [8, 0], [12, 2], [16, 4]], bassDur: 2.3,
    drumSeed: 17,
  },
  {
    id: 'pebble-path', name: 'Pebble Path', tagline: 'Gentle steps · Clear pad',
    mode: 'cross', level: 'beginner', bpm: 79, keyLabel: 'Eb Major', rootMidi: 63, quality: 'maj',
    accentHex: '#b4ecff', swing: 0.06,
    leadWave: 'triangle', leadFilterHz: 2100, bassWave: 'sine', bassFilterHz: 400, padWave: 'sine', padGain: 0.056, delayTimeBeats: 0.5, delayFeedback: 0.22,
    melodyPattern: [[0, 7], [2, 4], [4, 5], [8, 4], [12, 2], [16, 4]], melodyDur: 1.7,
    bassPattern: [[0, 0], [4, 4], [8, 2], [12, 4], [16, 0]], bassDur: 2.2,
    drumSeed: 18,
  },
  {
    id: 'still-cove', name: 'Still Cove', tagline: 'Mellow harp · Deep calm',
    mode: 'cross', level: 'beginner', bpm: 82, keyLabel: 'G Major', rootMidi: 67, quality: 'maj', altProgression: true,
    accentHex: '#76e8c8', swing: 0.07,
    leadWave: 'sine', leadFilterHz: 2300, bassWave: 'triangle', bassFilterHz: 440, padWave: 'triangle', padGain: 0.05, delayTimeBeats: 0.75, delayFeedback: 0.23,
    melodyPattern: [[0, 2], [2, 5], [4, 4], [6, 2], [8, 0], [12, 2], [16, 4]], melodyDur: 1.65,
    bassPattern: [[0, 0], [2, 4], [6, 2], [8, 0], [12, 2], [16, 4]], bassDur: 2.1,
    drumSeed: 19,
  },
  // Cross Link — Mid (90–101 BPM)
  {
    id: 'lattice-flow', name: 'Lattice Flow', tagline: 'Interlocking arp · Focus',
    mode: 'cross', level: 'standard', bpm: 91, keyLabel: 'A Minor', rootMidi: 69, quality: 'min',
    accentHex: '#a9bfff', swing: 0.05,
    leadWave: 'triangle', leadFilterHz: 2650, bassWave: 'triangle', bassFilterHz: 620, padWave: 'sine', padGain: 0.052, delayTimeBeats: 0.75, delayFeedback: 0.24,
    melodyPattern: [[0, 0], [2, 2], [4, 4], [6, 2], [8, 5], [10, 4], [12, 2], [16, 4]], melodyDur: 1.4,
    bassPattern: [[0, 0], [4, 2], [6, 4], [8, 0], [12, 4], [16, 2]], bassDur: 1.6,
    drumSeed: 20,
  },
  {
    id: 'lantern-walk', name: 'Lantern Walk', tagline: 'Warm strings · Puzzle pace',
    mode: 'cross', level: 'standard', bpm: 94, keyLabel: 'D Minor', rootMidi: 62, quality: 'min', altProgression: true,
    accentHex: '#ffcf87', swing: 0.07,
    leadWave: 'sine', leadFilterHz: 2800, bassWave: 'triangle', bassFilterHz: 640, padWave: 'triangle', padGain: 0.05, delayTimeBeats: 0.5, delayFeedback: 0.23,
    melodyPattern: [[0, 4], [2, 7], [5, 5], [8, 4], [10, 2], [12, 4], [16, 0]], melodyDur: 1.35,
    bassPattern: [[0, 0], [3, 4], [6, 2], [8, 0], [12, 2], [16, 4]], bassDur: 1.5,
    drumSeed: 21,
  },
  {
    id: 'arch-puzzle', name: 'Arch Puzzle', tagline: 'Swung keys · Clever flow',
    mode: 'cross', level: 'standard', bpm: 96, keyLabel: 'Bb Major', rootMidi: 70, quality: 'maj',
    accentHex: '#93f2d7', swing: 0.09,
    leadWave: 'triangle', leadFilterHz: 2900, bassWave: 'sine', bassFilterHz: 600, padWave: 'sine', padGain: 0.055, delayTimeBeats: 0.75, delayFeedback: 0.22,
    melodyPattern: [[0, 2], [2, 4], [4, 6], [6, 4], [8, 7], [10, 4], [12, 2], [16, 6]], melodyDur: 1.3,
    bassPattern: [[0, 0], [2, 2], [6, 4], [8, 2], [12, 0], [16, 4]], bassDur: 1.45,
    drumSeed: 22,
  },
  {
    id: 'thread-weave', name: 'Thread Weave', tagline: 'Woven bell · Smooth link',
    mode: 'cross', level: 'standard', bpm: 99, keyLabel: 'F Major', rootMidi: 65, quality: 'maj', altProgression: true,
    accentHex: '#ffc085', swing: 0.06,
    leadWave: 'triangle', leadFilterHz: 2950, bassWave: 'triangle', bassFilterHz: 660, padWave: 'sine', padGain: 0.048, delayTimeBeats: 0.5, delayFeedback: 0.21,
    melodyPattern: [[0, 7], [2, 4], [4, 2], [6, 4], [8, 5], [10, 7], [12, 4], [16, 2]], melodyDur: 1.25,
    bassPattern: [[0, 0], [3, 2], [5, 4], [8, 0], [12, 4], [16, 2]], bassDur: 1.35,
    drumSeed: 23,
  },
  {
    id: 'prism-map', name: 'Prism Map', tagline: 'Crisp pulse · Deep synth',
    mode: 'cross', level: 'standard', bpm: 100, keyLabel: 'E Minor', rootMidi: 64, quality: 'min',
    accentHex: '#87cfff', swing: 0.05,
    leadWave: 'square', leadFilterHz: 2350, bassWave: 'sawtooth', bassFilterHz: 710, padWave: 'triangle', padGain: 0.042, delayTimeBeats: 0.375, delayFeedback: 0.22,
    melodyPattern: [[0, 4], [2, 2], [4, 7], [6, 5], [8, 4], [10, 7], [12, 5], [16, 4]], melodyDur: 1.2,
    bassPattern: [[0, 0], [2, 4], [6, 2], [8, 0], [10, 4], [12, 2], [16, 0]], bassDur: 1.3,
    drumSeed: 24,
  },
  // Cross Link — Hard (110–124 BPM)
  {
    id: 'cipher-run', name: 'Cipher Run', tagline: 'Clockwork arp · Sharp mind',
    mode: 'cross', level: 'challenge', bpm: 112, keyLabel: 'G Minor', rootMidi: 67, quality: 'min', altProgression: true,
    accentHex: '#ffaa72', swing: 0,
    leadWave: 'triangle', leadFilterHz: 3250, bassWave: 'sawtooth', bassFilterHz: 850, padWave: 'triangle', padGain: 0.05, delayTimeBeats: 0.5, delayFeedback: 0.24,
    melodyPattern: [[0, 0], [2, 4], [4, 2], [6, 7], [8, 5], [10, 4], [12, 2], [16, 4]], melodyDur: 1.05,
    bassPattern: [[0, 0], [2, 2], [4, 4], [8, 0], [10, 2], [12, 4], [16, 2]], bassDur: 1.0,
    drumSeed: 25,
  },
  {
    id: 'circuit-lock', name: 'Circuit Lock', tagline: 'Locked groove · Fast grid',
    mode: 'cross', level: 'challenge', bpm: 116, keyLabel: 'B Minor', rootMidi: 71, quality: 'min',
    accentHex: '#ff96a8', swing: 0,
    leadWave: 'square', leadFilterHz: 3100, bassWave: 'square', bassFilterHz: 820, padWave: 'sine', padGain: 0.052, delayTimeBeats: 0.375, delayFeedback: 0.23,
    melodyPattern: [[0, 7], [2, 5], [4, 4], [6, 7], [8, 9], [10, 7], [12, 5], [16, 4]], melodyDur: 1.0,
    bassPattern: [[0, 0], [2, 4], [5, 2], [8, 0], [10, 4], [12, 0], [16, 2]], bassDur: 0.95,
    drumSeed: 26,
  },
  {
    id: 'vector-grid', name: 'Vector Grid', tagline: 'Geometric pulse · Crisp',
    mode: 'cross', level: 'challenge', bpm: 118, keyLabel: 'F# Minor', rootMidi: 66, quality: 'min', altProgression: true,
    accentHex: '#ff8a96', swing: 0,
    leadWave: 'sawtooth', leadFilterHz: 3300, bassWave: 'sawtooth', bassFilterHz: 900, padWave: 'triangle', padGain: 0.048, delayTimeBeats: 0.5, delayFeedback: 0.24,
    melodyPattern: [[0, 4], [1, 7], [2, 4], [4, 9], [6, 7], [8, 4], [10, 5], [12, 7], [16, 4]], melodyDur: 0.95,
    bassPattern: [[0, 0], [3, 4], [4, 0], [6, 2], [8, 4], [10, 0], [12, 2], [16, 4]], bassDur: 0.9,
    drumSeed: 27,
  },
  {
    id: 'nexus-rush', name: 'Nexus Rush', tagline: 'Braided synth · Swift link',
    mode: 'cross', level: 'challenge', bpm: 121, keyLabel: 'E Minor', rootMidi: 64, quality: 'min',
    accentHex: '#ff7b8a', swing: 0,
    leadWave: 'square', leadFilterHz: 3500, bassWave: 'sawtooth', bassFilterHz: 960, padWave: 'triangle', padGain: 0.05, delayTimeBeats: 0.375, delayFeedback: 0.25,
    melodyPattern: [[0, 2], [2, 4], [4, 7], [6, 9], [8, 7], [10, 4], [12, 5], [16, 7]], melodyDur: 0.9,
    bassPattern: [[0, 0], [2, 0], [4, 4], [6, 2], [8, 4], [10, 0], [12, 2], [16, 0]], bassDur: 0.85,
    drumSeed: 28,
  },
  {
    id: 'chrono-weave', name: 'Chrono Weave', tagline: 'Ticking clock · Final push',
    mode: 'cross', level: 'challenge', bpm: 123, keyLabel: 'A Minor', rootMidi: 69, quality: 'min', altProgression: true,
    accentHex: '#ff6990', swing: 0,
    leadWave: 'sawtooth', leadFilterHz: 3650, bassWave: 'square', bassFilterHz: 990, padWave: 'sine', padGain: 0.052, delayTimeBeats: 0.5, delayFeedback: 0.23,
    melodyPattern: [[0, 7], [2, 9], [4, 7], [6, 4], [8, 9], [10, 11], [12, 9], [16, 7]], melodyDur: 0.88,
    bassPattern: [[0, 0], [2, 4], [4, 2], [6, 0], [8, 4], [10, 2], [12, 4], [16, 0]], bassDur: 0.82,
    drumSeed: 29,
  },

  // ==========================================================================
  // PULSE COUNT (sequence) — 15 new tracks (5 Basic, 5 Mid, 5 Hard)
  // ==========================================================================
  {
    id: 'prism-tick', name: 'Prism Tick', tagline: 'Clean tick · Crystal glow',
    mode: 'sequence', level: 'beginner', bpm: 71, keyLabel: 'E Minor', rootMidi: 64, quality: 'min',
    accentHex: '#59f0ff', swing: 0.02,
    leadWave: 'triangle', leadFilterHz: 2550, bassWave: 'sine', bassFilterHz: 420, padWave: 'sine', padGain: 0.055, delayTimeBeats: 0.5, delayFeedback: 0.24,
    melodyPattern: [[0, 0], [2, 4], [4, 7], [8, 4], [12, 2], [16, 0]], melodyDur: 1.5,
    bassPattern: [[0, 0], [4, 0], [8, 4], [12, 0], [16, 4]], bassDur: 2.0,
    drumSeed: 30,
  },
  {
    id: 'crystal-step', name: 'Crystal Step', tagline: 'Measured step · Clear bell',
    mode: 'sequence', level: 'beginner', bpm: 75, keyLabel: 'G Major', rootMidi: 67, quality: 'maj', altProgression: true,
    accentHex: '#7ef7d4', swing: 0.02,
    leadWave: 'sine', leadFilterHz: 2650, bassWave: 'triangle', bassFilterHz: 450, padWave: 'sine', padGain: 0.052, delayTimeBeats: 0.5, delayFeedback: 0.22,
    melodyPattern: [[0, 4], [2, 5], [4, 7], [8, 5], [10, 4], [12, 2], [16, 4]], melodyDur: 1.45,
    bassPattern: [[0, 0], [3, 4], [8, 2], [12, 4], [16, 0]], bassDur: 1.9,
    drumSeed: 31,
  },
  {
    id: 'sonar-bloom', name: 'Sonar Bloom', tagline: 'Radar ping · Soft pulse',
    mode: 'sequence', level: 'beginner', bpm: 76, keyLabel: 'A Major', rootMidi: 69, quality: 'maj',
    accentHex: '#63e6ff', swing: 0,
    leadWave: 'sine', leadFilterHz: 2700, bassWave: 'sine', bassFilterHz: 430, padWave: 'triangle', padGain: 0.05, delayTimeBeats: 0.75, delayFeedback: 0.25,
    melodyPattern: [[0, 7], [4, 4], [8, 7], [10, 5], [12, 4], [16, 2]], melodyDur: 1.5,
    bassPattern: [[0, 0], [2, 4], [8, 0], [12, 2], [16, 4]], bassDur: 2.0,
    drumSeed: 32,
  },
  {
    id: 'quartz-pulse', name: 'Quartz Pulse', tagline: 'Steady chime · Neon hum',
    mode: 'sequence', level: 'beginner', bpm: 80, keyLabel: 'C Major', rootMidi: 60, quality: 'maj', altProgression: true,
    accentHex: '#8dffe3', swing: 0.02,
    leadWave: 'triangle', leadFilterHz: 2800, bassWave: 'triangle', bassFilterHz: 470, padWave: 'sine', padGain: 0.05, delayTimeBeats: 0.5, delayFeedback: 0.21,
    melodyPattern: [[0, 2], [2, 4], [4, 5], [6, 7], [8, 4], [12, 5], [16, 7]], melodyDur: 1.4,
    bassPattern: [[0, 0], [4, 2], [8, 4], [12, 0], [16, 4]], bassDur: 1.85,
    drumSeed: 33,
  },
  {
    id: 'beam-count', name: 'Beam Count', tagline: 'Laser ping · Even tempo',
    mode: 'sequence', level: 'beginner', bpm: 82, keyLabel: 'D Major', rootMidi: 62, quality: 'maj',
    accentHex: '#5eeeff', swing: 0,
    leadWave: 'triangle', leadFilterHz: 2900, bassWave: 'triangle', bassFilterHz: 490, padWave: 'sine', padGain: 0.048, delayTimeBeats: 0.5, delayFeedback: 0.2,
    melodyPattern: [[0, 0], [2, 2], [4, 4], [6, 7], [8, 9], [12, 7], [16, 4]], melodyDur: 1.35,
    bassPattern: [[0, 0], [2, 4], [6, 2], [8, 0], [12, 4], [16, 2]], bassDur: 1.8,
    drumSeed: 34,
  },
  // Pulse Count — Mid (90–101 BPM)
  {
    id: 'laser-ladder', name: 'Laser Ladder', tagline: 'Rising arp · Sharp pulse',
    mode: 'sequence', level: 'standard', bpm: 92, keyLabel: 'C Minor', rootMidi: 60, quality: 'min',
    accentHex: '#4ef8ff', swing: 0,
    leadWave: 'square', leadFilterHz: 2950, bassWave: 'sawtooth', bassFilterHz: 740, padWave: 'triangle', padGain: 0.044, delayTimeBeats: 0.5, delayFeedback: 0.22,
    melodyPattern: [[0, 0], [2, 2], [4, 4], [6, 6], [8, 7], [10, 4], [12, 2], [16, 4]], melodyDur: 1.15,
    bassPattern: [[0, 0], [2, 0], [4, 4], [8, 0], [10, 2], [12, 4], [16, 0]], bassDur: 1.15,
    drumSeed: 35,
  },
  {
    id: 'neon-steps', name: 'Neon Steps', tagline: 'Crisp synth · Beat grid',
    mode: 'sequence', level: 'standard', bpm: 95, keyLabel: 'G Minor', rootMidi: 67, quality: 'min', altProgression: true,
    accentHex: '#b48cff', swing: 0,
    leadWave: 'triangle', leadFilterHz: 3250, bassWave: 'square', bassFilterHz: 720, padWave: 'sine', padGain: 0.046, delayTimeBeats: 0.375, delayFeedback: 0.23,
    melodyPattern: [[0, 4], [2, 5], [4, 7], [6, 5], [8, 4], [10, 7], [12, 9], [16, 7]], melodyDur: 1.1,
    bassPattern: [[0, 0], [3, 4], [4, 2], [8, 0], [11, 4], [12, 2], [16, 0]], bassDur: 1.1,
    drumSeed: 36,
  },
  {
    id: 'orbit-clock', name: 'Orbit Clock', tagline: 'Tight tick · Orbital hum',
    mode: 'sequence', level: 'standard', bpm: 97, keyLabel: 'F Minor', rootMidi: 65, quality: 'min',
    accentHex: '#7dffc9', swing: 0.02,
    leadWave: 'square', leadFilterHz: 2750, bassWave: 'sawtooth', bassFilterHz: 780, padWave: 'triangle', padGain: 0.042, delayTimeBeats: 0.5, delayFeedback: 0.21,
    melodyPattern: [[0, 7], [2, 4], [4, 7], [6, 9], [8, 7], [10, 4], [12, 2], [16, 4]], melodyDur: 1.08,
    bassPattern: [[0, 0], [2, 2], [6, 4], [8, 0], [10, 4], [12, 0], [16, 2]], bassDur: 1.08,
    drumSeed: 37,
  },
  {
    id: 'nova-march', name: 'Nova March', tagline: 'Bright pulse · Star march',
    mode: 'sequence', level: 'standard', bpm: 99, keyLabel: 'D Minor', rootMidi: 62, quality: 'min', altProgression: true,
    accentHex: '#ff7be2', swing: 0,
    leadWave: 'sawtooth', leadFilterHz: 3000, bassWave: 'sawtooth', bassFilterHz: 820, padWave: 'sine', padGain: 0.044, delayTimeBeats: 0.5, delayFeedback: 0.22,
    melodyPattern: [[0, 2], [2, 4], [4, 7], [6, 4], [8, 9], [10, 7], [12, 4], [16, 7]], melodyDur: 1.05,
    bassPattern: [[0, 0], [2, 4], [4, 0], [6, 2], [8, 4], [10, 0], [12, 2], [16, 4]], bassDur: 1.05,
    drumSeed: 38,
  },
  {
    id: 'chrome-beat', name: 'Chrome Beat', tagline: 'Glassy snap · Reactor hum',
    mode: 'sequence', level: 'standard', bpm: 101, keyLabel: 'B Minor', rootMidi: 71, quality: 'min',
    accentHex: '#6feaff', swing: 0,
    leadWave: 'triangle', leadFilterHz: 3400, bassWave: 'square', bassFilterHz: 840, padWave: 'triangle', padGain: 0.044, delayTimeBeats: 0.375, delayFeedback: 0.2,
    melodyPattern: [[0, 0], [2, 4], [4, 2], [6, 4], [8, 7], [10, 5], [12, 4], [16, 2]], melodyDur: 1.02,
    bassPattern: [[0, 0], [2, 0], [5, 4], [8, 2], [10, 4], [12, 0], [16, 4]], bassDur: 1.02,
    drumSeed: 39,
  },
  // Pulse Count — Hard (110–124 BPM)
  {
    id: 'photon-rush', name: 'Photon Rush', tagline: 'Speed laser · Hyper tick',
    mode: 'sequence', level: 'challenge', bpm: 111, keyLabel: 'E Minor', rootMidi: 64, quality: 'min', altProgression: true,
    accentHex: '#4effc7', swing: 0,
    leadWave: 'sawtooth', leadFilterHz: 3600, bassWave: 'sawtooth', bassFilterHz: 960, padWave: 'triangle', padGain: 0.05, delayTimeBeats: 0.5, delayFeedback: 0.25,
    melodyPattern: [[0, 0], [1, 2], [2, 4], [4, 7], [6, 4], [8, 9], [10, 7], [12, 4], [16, 7]], melodyDur: 0.92,
    bassPattern: [[0, 0], [2, 4], [4, 0], [6, 4], [8, 2], [10, 4], [12, 0], [16, 4]], bassDur: 0.85,
    drumSeed: 40,
  },
  {
    id: 'hyper-count', name: 'Hyper Count', tagline: 'Rapid pulse · Neon rush',
    mode: 'sequence', level: 'challenge', bpm: 115, keyLabel: 'A Minor', rootMidi: 69, quality: 'min',
    accentHex: '#ff6ae6', swing: 0,
    leadWave: 'square', leadFilterHz: 3750, bassWave: 'square', bassFilterHz: 940, padWave: 'sine', padGain: 0.05, delayTimeBeats: 0.375, delayFeedback: 0.24,
    melodyPattern: [[0, 4], [1, 7], [2, 9], [4, 7], [6, 4], [8, 11], [10, 9], [12, 7], [16, 4]], melodyDur: 0.88,
    bassPattern: [[0, 0], [2, 0], [3, 4], [4, 2], [6, 4], [8, 0], [10, 2], [12, 4], [16, 2]], bassDur: 0.82,
    drumSeed: 41,
  },
  {
    id: 'zenith-tick', name: 'Zenith Tick', tagline: 'Razor beat · Bright synth',
    mode: 'sequence', level: 'challenge', bpm: 119, keyLabel: 'D Minor', rootMidi: 62, quality: 'min', altProgression: true,
    accentHex: '#5ef6ff', swing: 0,
    leadWave: 'sawtooth', leadFilterHz: 3850, bassWave: 'sawtooth', bassFilterHz: 1020, padWave: 'triangle', padGain: 0.052, delayTimeBeats: 0.5, delayFeedback: 0.24,
    melodyPattern: [[0, 7], [2, 4], [3, 7], [4, 9], [6, 11], [8, 9], [10, 7], [12, 5], [16, 4]], melodyDur: 0.86,
    bassPattern: [[0, 0], [2, 2], [4, 4], [6, 2], [8, 0], [10, 4], [12, 2], [16, 0]], bassDur: 0.8,
    drumSeed: 42,
  },
  {
    id: 'tachyon-hop', name: 'Tachyon Hop', tagline: 'Turbo prism · Star surge',
    mode: 'sequence', level: 'challenge', bpm: 122, keyLabel: 'C Minor', rootMidi: 60, quality: 'min',
    accentHex: '#be7aff', swing: 0,
    leadWave: 'square', leadFilterHz: 3950, bassWave: 'sawtooth', bassFilterHz: 1080, padWave: 'triangle', padGain: 0.052, delayTimeBeats: 0.375, delayFeedback: 0.23,
    melodyPattern: [[0, 2], [1, 4], [2, 7], [4, 9], [6, 7], [8, 4], [10, 7], [12, 9], [16, 11]], melodyDur: 0.84,
    bassPattern: [[0, 0], [1, 0], [4, 4], [6, 2], [8, 0], [10, 4], [12, 0], [16, 4]], bassDur: 0.78,
    drumSeed: 43,
  },
  {
    id: 'pulsar-core', name: 'Pulsar Core', tagline: 'Max energy · Core glow',
    mode: 'sequence', level: 'challenge', bpm: 124, keyLabel: 'F# Minor', rootMidi: 66, quality: 'min', altProgression: true,
    accentHex: '#ffe169', swing: 0,
    leadWave: 'sawtooth', leadFilterHz: 4000, bassWave: 'sawtooth', bassFilterHz: 1140, padWave: 'triangle', padGain: 0.055, delayTimeBeats: 0.5, delayFeedback: 0.25,
    melodyPattern: [[0, 0], [1, 4], [2, 7], [3, 9], [4, 11], [6, 9], [8, 7], [10, 4], [12, 7], [16, 9]], melodyDur: 0.82,
    bassPattern: [[0, 0], [2, 4], [4, 0], [5, 2], [6, 4], [8, 0], [10, 2], [12, 4], [16, 0]], bassDur: 0.76,
    drumSeed: 44,
  },

  // ==========================================================================
  // ORDER TRAIL (trail) — 15 new tracks (5 Basic, 5 Mid, 5 Hard)
  // ==========================================================================
  {
    id: 'winding-tide', name: 'Winding Tide', tagline: 'Flowing pluck · Easy trace',
    mode: 'trail', level: 'beginner', bpm: 71, keyLabel: 'G Major', rootMidi: 67, quality: 'maj',
    accentHex: '#6df5e1', swing: 0.07,
    leadWave: 'sine', leadFilterHz: 2300, bassWave: 'sine', bassFilterHz: 400, padWave: 'sine', padGain: 0.056, delayTimeBeats: 0.75, delayFeedback: 0.24,
    melodyPattern: [[0, 0], [2, 2], [4, 4], [6, 5], [8, 7], [12, 5], [16, 2]], melodyDur: 1.75,
    bassPattern: [[0, 0], [3, 2], [8, 4], [12, 0], [16, 4]], bassDur: 2.35,
    drumSeed: 45,
  },
  {
    id: 'step-pebble', name: 'Step Pebble', tagline: 'Soft chime · Clear path',
    mode: 'trail', level: 'beginner', bpm: 74, keyLabel: 'D Major', rootMidi: 62, quality: 'maj', altProgression: true,
    accentHex: '#8ef9ce', swing: 0.08,
    leadWave: 'triangle', leadFilterHz: 2150, bassWave: 'triangle', bassFilterHz: 430, padWave: 'sine', padGain: 0.052, delayTimeBeats: 0.5, delayFeedback: 0.22,
    melodyPattern: [[0, 2], [2, 0], [4, 4], [6, 7], [8, 4], [12, 2], [16, 0]], melodyDur: 1.7,
    bassPattern: [[0, 0], [5, 4], [8, 2], [12, 4], [16, 2]], bassDur: 2.25,
    drumSeed: 46,
  },
  {
    id: 'coral-ladder', name: 'Coral Ladder', tagline: 'Rising bell · Calm step',
    mode: 'trail', level: 'beginner', bpm: 77, keyLabel: 'F Major', rootMidi: 65, quality: 'maj',
    accentHex: '#7ef2ff', swing: 0.06,
    leadWave: 'sine', leadFilterHz: 2450, bassWave: 'sine', bassFilterHz: 440, padWave: 'triangle', padGain: 0.05, delayTimeBeats: 0.75, delayFeedback: 0.23,
    melodyPattern: [[0, 0], [3, 4], [5, 5], [8, 7], [10, 4], [12, 5], [16, 7]], melodyDur: 1.6,
    bassPattern: [[0, 0], [4, 4], [7, 2], [8, 4], [12, 0], [16, 2]], bassDur: 2.15,
    drumSeed: 47,
  },
  {
    id: 'ribbon-drift', name: 'Ribbon Drift', tagline: 'Silky harp · Smooth glide',
    mode: 'trail', level: 'beginner', bpm: 79, keyLabel: 'C Major', rootMidi: 60, quality: 'maj', altProgression: true,
    accentHex: '#9af8f0', swing: 0.08,
    leadWave: 'triangle', leadFilterHz: 2350, bassWave: 'triangle', bassFilterHz: 460, padWave: 'sine', padGain: 0.054, delayTimeBeats: 0.5, delayFeedback: 0.24,
    melodyPattern: [[0, 4], [2, 5], [4, 7], [6, 9], [8, 7], [12, 4], [16, 5]], melodyDur: 1.55,
    bassPattern: [[0, 0], [2, 4], [6, 0], [8, 2], [12, 4], [16, 0]], bassDur: 2.05,
    drumSeed: 48,
  },
  {
    id: 'amber-climb', name: 'Amber Climb', tagline: 'Warm marimba · Upward',
    mode: 'trail', level: 'beginner', bpm: 81, keyLabel: 'A Major', rootMidi: 69, quality: 'maj',
    accentHex: '#ffd889', swing: 0.06,
    leadWave: 'triangle', leadFilterHz: 2550, bassWave: 'sine', bassFilterHz: 480, padWave: 'sine', padGain: 0.05, delayTimeBeats: 0.5, delayFeedback: 0.21,
    melodyPattern: [[0, 0], [2, 4], [4, 2], [6, 5], [8, 7], [11, 5], [12, 4], [16, 7]], melodyDur: 1.48,
    bassPattern: [[0, 0], [3, 4], [6, 2], [8, 4], [12, 2], [16, 4]], bassDur: 1.95,
    drumSeed: 49,
  },
  // Order Trail — Mid (90–101 BPM)
  {
    id: 'trail-bounce', name: 'Trail Bounce', tagline: 'Sprightly lead · Winding',
    mode: 'trail', level: 'standard', bpm: 91, keyLabel: 'E Minor', rootMidi: 64, quality: 'min',
    accentHex: '#7ef7d4', swing: 0.05,
    leadWave: 'triangle', leadFilterHz: 2800, bassWave: 'triangle', bassFilterHz: 660, padWave: 'sine', padGain: 0.048, delayTimeBeats: 0.5, delayFeedback: 0.22,
    melodyPattern: [[0, 0], [2, 2], [4, 4], [6, 7], [8, 5], [10, 4], [12, 2], [16, 5]], melodyDur: 1.3,
    bassPattern: [[0, 0], [3, 2], [5, 4], [8, 2], [10, 0], [12, 4], [16, 2]], bassDur: 1.4,
    drumSeed: 50,
  },
  {
    id: 'hex-cascade', name: 'Hex Cascade', tagline: 'Tumbling keys · Steady',
    mode: 'trail', level: 'standard', bpm: 94, keyLabel: 'G Major', rootMidi: 67, quality: 'maj', altProgression: true,
    accentHex: '#84dbff', swing: 0.04,
    leadWave: 'square', leadFilterHz: 2450, bassWave: 'sawtooth', bassFilterHz: 700, padWave: 'triangle', padGain: 0.044, delayTimeBeats: 0.375, delayFeedback: 0.22,
    melodyPattern: [[0, 7], [2, 5], [4, 4], [6, 2], [8, 4], [10, 5], [12, 7], [16, 9]], melodyDur: 1.25,
    bassPattern: [[0, 0], [2, 2], [4, 4], [6, 0], [8, 4], [10, 2], [12, 0], [16, 2]], bassDur: 1.3,
    drumSeed: 51,
  },
  {
    id: 'spiral-step', name: 'Spiral Step', tagline: 'Coiled synth · Crisp groove',
    mode: 'trail', level: 'standard', bpm: 96, keyLabel: 'D Minor', rootMidi: 62, quality: 'min',
    accentHex: '#c69bff', swing: 0.06,
    leadWave: 'triangle', leadFilterHz: 3000, bassWave: 'sawtooth', bassFilterHz: 730, padWave: 'sine', padGain: 0.046, delayTimeBeats: 0.5, delayFeedback: 0.21,
    melodyPattern: [[0, 0], [2, 4], [3, 5], [6, 7], [8, 9], [10, 7], [12, 5], [16, 4]], melodyDur: 1.2,
    bassPattern: [[0, 0], [2, 4], [5, 0], [8, 2], [10, 4], [12, 2], [16, 0]], bassDur: 1.25,
    drumSeed: 52,
  },
  {
    id: 'creek-run', name: 'Creek Run', tagline: 'Skimming bells · Fluid',
    mode: 'trail', level: 'standard', bpm: 99, keyLabel: 'Eb Major', rootMidi: 63, quality: 'maj', altProgression: true,
    accentHex: '#6fffe2', swing: 0.04,
    leadWave: 'square', leadFilterHz: 2650, bassWave: 'triangle', bassFilterHz: 710, padWave: 'sine', padGain: 0.045, delayTimeBeats: 0.375, delayFeedback: 0.2,
    melodyPattern: [[0, 2], [2, 5], [4, 7], [6, 9], [8, 7], [10, 5], [12, 4], [16, 2]], melodyDur: 1.15,
    bassPattern: [[0, 0], [3, 4], [6, 2], [8, 0], [11, 2], [12, 4], [16, 2]], bassDur: 1.2,
    drumSeed: 53,
  },
  {
    id: 'ridge-walk', name: 'Ridge Walk', tagline: 'Bright climb · Punchy',
    mode: 'trail', level: 'standard', bpm: 101, keyLabel: 'A Minor', rootMidi: 69, quality: 'min',
    accentHex: '#ffb975', swing: 0.03,
    leadWave: 'sawtooth', leadFilterHz: 2950, bassWave: 'sawtooth', bassFilterHz: 790, padWave: 'triangle', padGain: 0.042, delayTimeBeats: 0.5, delayFeedback: 0.21,
    melodyPattern: [[0, 4], [2, 7], [4, 9], [6, 7], [8, 5], [10, 4], [12, 7], [16, 9]], melodyDur: 1.12,
    bassPattern: [[0, 0], [2, 2], [5, 4], [7, 2], [8, 0], [12, 4], [16, 2]], bassDur: 1.15,
    drumSeed: 54,
  },
  // Order Trail — Hard (110–124 BPM)
  {
    id: 'apex-trace', name: 'Apex Trace', tagline: 'Swift climb · Sharp focus',
    mode: 'trail', level: 'challenge', bpm: 111, keyLabel: 'C Minor', rootMidi: 60, quality: 'min', altProgression: true,
    accentHex: '#ff966a', swing: 0,
    leadWave: 'sawtooth', leadFilterHz: 3500, bassWave: 'sawtooth', bassFilterHz: 940, padWave: 'triangle', padGain: 0.05, delayTimeBeats: 0.5, delayFeedback: 0.24,
    melodyPattern: [[0, 0], [1, 2], [2, 4], [4, 5], [6, 7], [8, 9], [10, 7], [12, 5], [16, 4]], melodyDur: 0.94,
    bassPattern: [[0, 0], [2, 2], [4, 0], [6, 4], [8, 2], [10, 4], [12, 0], [16, 4]], bassDur: 0.88,
    drumSeed: 55,
  },
  {
    id: 'serpent-dash', name: 'Serpent Dash', tagline: 'Zippy turns · Fast kick',
    mode: 'trail', level: 'challenge', bpm: 115, keyLabel: 'F Minor', rootMidi: 65, quality: 'min',
    accentHex: '#ff7d8e', swing: 0,
    leadWave: 'square', leadFilterHz: 3650, bassWave: 'square', bassFilterHz: 910, padWave: 'sine', padGain: 0.05, delayTimeBeats: 0.375, delayFeedback: 0.23,
    melodyPattern: [[0, 7], [1, 5], [2, 4], [4, 2], [6, 4], [8, 7], [10, 9], [12, 7], [16, 5]], melodyDur: 0.9,
    bassPattern: [[0, 0], [2, 4], [4, 2], [6, 4], [8, 0], [10, 2], [12, 4], [16, 0]], bassDur: 0.85,
    drumSeed: 56,
  },
  {
    id: 'ladder-rush', name: 'Ladder Rush', tagline: 'Stepping turbo · Bright',
    mode: 'trail', level: 'challenge', bpm: 118, keyLabel: 'B Minor', rootMidi: 71, quality: 'min', altProgression: true,
    accentHex: '#ffaa60', swing: 0,
    leadWave: 'sawtooth', leadFilterHz: 3750, bassWave: 'sawtooth', bassFilterHz: 1000, padWave: 'triangle', padGain: 0.052, delayTimeBeats: 0.5, delayFeedback: 0.24,
    melodyPattern: [[0, 2], [1, 4], [2, 7], [4, 9], [6, 11], [8, 9], [10, 7], [12, 4], [16, 7]], melodyDur: 0.88,
    bassPattern: [[0, 0], [1, 2], [4, 4], [6, 2], [8, 0], [10, 4], [12, 2], [16, 4]], bassDur: 0.82,
    drumSeed: 57,
  },
  {
    id: 'crest-climb', name: 'Crest Climb', tagline: 'High surge · Crisp snap',
    mode: 'trail', level: 'challenge', bpm: 121, keyLabel: 'G Minor', rootMidi: 67, quality: 'min',
    accentHex: '#ff6ca8', swing: 0,
    leadWave: 'square', leadFilterHz: 3850, bassWave: 'sawtooth', bassFilterHz: 1060, padWave: 'triangle', padGain: 0.052, delayTimeBeats: 0.375, delayFeedback: 0.24,
    melodyPattern: [[0, 4], [1, 5], [2, 7], [4, 9], [6, 7], [8, 11], [10, 9], [12, 7], [16, 9]], melodyDur: 0.85,
    bassPattern: [[0, 0], [2, 2], [3, 4], [4, 0], [6, 4], [8, 2], [10, 0], [12, 4], [16, 2]], bassDur: 0.8,
    drumSeed: 58,
  },
  {
    id: 'summit-trail', name: 'Summit Trail', tagline: 'Peak climb · Max rush',
    mode: 'trail', level: 'challenge', bpm: 124, keyLabel: 'E Minor', rootMidi: 64, quality: 'min', altProgression: true,
    accentHex: '#ffe169', swing: 0,
    leadWave: 'sawtooth', leadFilterHz: 4000, bassWave: 'sawtooth', bassFilterHz: 1120, padWave: 'triangle', padGain: 0.055, delayTimeBeats: 0.5, delayFeedback: 0.25,
    melodyPattern: [[0, 0], [1, 2], [2, 5], [3, 7], [4, 9], [6, 11], [8, 9], [10, 7], [12, 5], [16, 9]], melodyDur: 0.82,
    bassPattern: [[0, 0], [2, 4], [4, 2], [5, 0], [6, 4], [8, 2], [10, 4], [12, 0], [16, 4]], bassDur: 0.76,
    drumSeed: 59,
  },
];

export const MODE_TRACKS: readonly TrackDefinition[] = MODE_TRACK_SPECS.map(buildTrack);
