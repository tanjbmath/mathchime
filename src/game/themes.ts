import { DEFAULT_THEME_ID, THEME_IDS, type ThemeId } from './types';

export type ThemeAmbientKind = 'spectrum' | 'pond' | 'caustics' | 'sunbeams' | 'aurora';
export type ThemeMoteKind = 'pixels' | 'petals' | 'bubbles' | 'embers' | 'stars';
export type ComboShockwaveShape = 'record' | 'flower' | 'hex' | 'starburst' | 'circle';
export type ComboArcStyle = 'waveform' | 'vine' | 'ribbon' | 'bolt' | 'braid';
export type ComboOrbStyle = 'note' | 'blossom' | 'pearl' | 'diamond' | 'star';
export type ComboAuraShape = 'meter' | 'rosette' | 'hex' | 'diamond' | 'circle';
export type SparkShape = 'note' | 'blossom' | 'diamond' | 'star' | 'bubble' | 'streak' | 'ember' | 'petal';

export type ComboTierLevel = 0 | 1 | 2 | 3 | 4;

export interface ThemeComboTierSpec {
  tier: ComboTierLevel;
  label: string;
  primary: string;
  secondary: string;
  tertiary: string;
  primaryRgb: string;
  secondaryRgb: string;
  minStreak: number;
  nextThreshold: number | null;
  hudText: string;
  hudLabel: string;
  hudBar: string;
  hudBarGradient?: string;
}

export interface TileFacetPalette {
  bevelTop: string;
  bevelMid: string;
  bevelBot: string;
  faceTop: string;
  faceMid: string;
  faceBot: string;
}

export interface ThemeDefinition {
  id: ThemeId;
  name: string;
  fxStyle: ThemeId;
  backdrop: {
    bgStops: readonly [string, string, string, string];
    ambient: ThemeAmbientKind;
    rayColors: readonly [string, string, string]; // top, mid, bottom-fade
    glowStops: readonly [string, string, string];
    ringStroke: string;
    ornamentPrimary: string;
    ornamentSecondary: string;
    motes: ThemeMoteKind;
    motePrimaryRgb: string;
    moteSecondaryRgb: string;
    moteOutlineRgb: string;
  };
  arena: {
    dormantRing1Fill: string;
    dormantRing2Fill: string;
    dormantRing1Stroke: string;
    dormantRing2Stroke: string;
    dormantRing1Inner: string;
    chassisShadow: string;
    chassisRimFill: string;
    chassisRimStroke: string;
    chassisChannelFill: string;
    question: {
      idle: TileFacetPalette;
      countin: TileFacetPalette;
      active: TileFacetPalette;
      lit: TileFacetPalette;
      meniscus: string;
      strokeCountin: string;
      strokeActive: string;
      strokeLit: string;
      strokeIdle: string;
      textStroke: string;
      countinText: string;
      showcaseOp: string;
      showcaseText: string;
      answerOp: string;
      revealOp: string;
      dotCountin: string;
      dotIdle: string;
    };
    answer: {
      base: TileFacetPalette;
      showcaseA: TileFacetPalette;
      showcaseB: TileFacetPalette;
      correct: TileFacetPalette;
      wrong: TileFacetPalette;
      answerHigh: TileFacetPalette;
      answerLow: TileFacetPalette;
      preview: TileFacetPalette;
      waiting: TileFacetPalette;
      meniscus: string;
      hoverFill: string;
      strokeCorrect: string;
      strokeWrong: string;
      strokeAnswerRgb: string;
      strokeIdle: string;
      revealRing: string;
      focusRing: string;
      showcaseNode: string;
      textStrokeCorrect: string;
      textStrokeWrong: string;
      textStrokeIdle: string;
      textIdle: string;
      checkStroke: string;
      crossStroke: string;
      keyHint: string;
    };
    rippleDefault: string;
    wrongColor: string;
    popupStroke: string;
    popupSubStroke: string;
    popupSubDefault: string;
    seamQuestionRgb: string;
    seamAnswerRgb: string;
    seamIdleRgb: string;
    packetQuestionRgba: string;
    packetAnswerRgba: string;
    packetIdleRgba: string;
    packetCoreQuestion: string;
    packetCoreAnswer: string;
    packetCoreIdle: string;
    rivetQuestion: string;
    rivetAnswer: string;
    rivetIdle: string;
    tier0SparkPalette: readonly [string, string, string, string];
    showcaseSparkPalette: readonly [string, string, string];
    breakSparkPalette: readonly [string, string, string];
    breakColor: string;
    tier0PopupColor: string;
  };
  fx: {
    shockwaveShape: ComboShockwaveShape;
    arcStyle: ComboArcStyle;
    orbStyle: ComboOrbStyle;
    auraShape: ComboAuraShape;
    shapesTier0: readonly SparkShape[];
    shapesTier1: readonly SparkShape[];
    shapesTier2: readonly SparkShape[];
    showcaseShapes: readonly SparkShape[];
    breakShapes: readonly SparkShape[];
  };
  comboTiers: readonly ThemeComboTierSpec[];
  beatRail: {
    answerActiveFill: string;
    revealActiveFill: string;
    countinFill: string;
    answerPassedFill: string;
    revealPassedFill: string;
    answerIdleFill: string;
    revealIdleFill: string;
    answerActiveStroke: string;
    revealActiveStroke: string;
    answerIdleStroke: string;
    revealIdleStroke: string;
    activeText: string;
    answerText: string;
    passedText: string;
    idleText: string;
    trackBg: string;
    trackBorderIdle: string;
    zoneBg: string;
    zoneBorder: string;
    tickBg: string;
    fillAnswer: string;
    fillIdle: string;
    needle: string;
  };
  emblem: {
    tide: readonly [string, string, string, string];
    chime: readonly [string, string, string, string];
    outline: string;
    star: string;
  };
  companion: {
    bellStops: readonly [string, string, string];
    rimStops: readonly [string, string, string];
    tentacleA: string;
    tentacleB: string;
    antennaStroke: string;
    outlineStroke: string;
    visorFill: string;
    visorStroke: string;
    eyeIdle: string;
    eyeSuper: string;
    eyeOops: string;
    highlight: string;
    moteA: string;
    moteB: string;
  };
}

export const REEF_THEME: ThemeDefinition = {
  id: 'reef',
  name: 'Reef',
  fxStyle: 'reef',
  backdrop: {
    bgStops: ['#0f4459', '#092c3e', '#051926', '#030f18'],
    ambient: 'caustics',
    rayColors: ['148, 250, 238', '111, 255, 233', '6, 28, 40'],
    glowStops: ['rgba(111, 255, 233, 0.085)', 'rgba(255, 166, 94, 0.03)', 'rgba(5, 22, 34, 0)'],
    ringStroke: 'rgba(104, 206, 214, 0.12)',
    ornamentPrimary: 'rgba(111, 255, 233, 0.075)',
    ornamentSecondary: 'rgba(255, 198, 120, 0.055)',
    motes: 'bubbles',
    motePrimaryRgb: '255, 218, 128',
    moteSecondaryRgb: '142, 248, 236',
    moteOutlineRgb: '176, 250, 244',
  },
  arena: {
    dormantRing1Fill: '#072432',
    dormantRing2Fill: '#051a26',
    dormantRing1Stroke: 'rgba(68, 168, 184, 0.28)',
    dormantRing2Stroke: 'rgba(46, 128, 148, 0.16)',
    dormantRing1Inner: '#041722',
    chassisShadow: 'rgba(2, 10, 16, 0.88)',
    chassisRimFill: '#0f3a4a',
    chassisRimStroke: 'rgba(110, 212, 216, 0.45)',
    chassisChannelFill: '#04151e',
    question: {
      idle: { bevelTop: '#6d4ea8', bevelMid: '#432b73', bevelBot: '#1f113b', faceTop: '#231445', faceMid: '#160c2e', faceBot: '#0c061c' },
      countin: { bevelTop: '#fff0b8', bevelMid: '#b882ff', bevelBot: '#42207a', faceTop: '#683bb8', faceMid: '#3d2073', faceBot: '#1c0d3a' },
      active: { bevelTop: '#efe3ff', bevelMid: '#a174f2', bevelBot: '#462685', faceTop: '#643db3', faceMid: '#3d2275', faceBot: '#1f0f40' },
      lit: { bevelTop: '#d8c2ff', bevelMid: '#8558d6', bevelBot: '#351d66', faceTop: '#4c2d8a', faceMid: '#2f1a5c', faceBot: '#180c33' },
      meniscus: 'rgba(240, 228, 255, 0.18)',
      strokeCountin: 'rgba(255, 228, 138, 0.95)',
      strokeActive: 'rgba(244, 234, 255, 0.96)',
      strokeLit: 'rgba(216, 194, 255, 0.62)',
      strokeIdle: 'rgba(150, 120, 214, 0.3)',
      textStroke: 'rgba(16, 6, 38, 0.94)',
      countinText: '#ffd86b',
      showcaseOp: '#6fffe9',
      showcaseText: 'rgba(240, 232, 255, 0.78)',
      answerOp: '#ffd86b',
      revealOp: '#6fffe9',
      dotCountin: '#ffd86b',
      dotIdle: '#c7b0f5',
    },
    answer: {
      base: { bevelTop: '#9ef7ea', bevelMid: '#1b9aa3', bevelBot: '#093e47', faceTop: '#0f6e78', faceMid: '#0a4a54', faceBot: '#04252c' },
      showcaseA: { bevelTop: '#b2fff2', bevelMid: '#26b0b8', bevelBot: '#0a4650', faceTop: '#157f8a', faceMid: '#0c545f', faceBot: '#052a32' },
      showcaseB: { bevelTop: '#b2fff2', bevelMid: '#1b9aa3', bevelBot: '#0a4650', faceTop: '#157f8a', faceMid: '#0c545f', faceBot: '#052a32' },
      correct: { bevelTop: '#fff2b8', bevelMid: '#f5a623', bevelBot: '#7a4104', faceTop: '#d98314', faceMid: '#945208', faceBot: '#4a2502' },
      wrong: { bevelTop: '#ffc4ce', bevelMid: '#e0435b', bevelBot: '#6b1122', faceTop: '#a8243a', faceMid: '#6e1424', faceBot: '#380811' },
      answerHigh: { bevelTop: '#d4fff8', bevelMid: '#35c9cc', bevelBot: '#0b4e59', faceTop: '#1c96a1', faceMid: '#0e5c68', faceBot: '#062f38' },
      answerLow: { bevelTop: '#a8faf0', bevelMid: '#22aeb5', bevelBot: '#0b4e59', faceTop: '#147f8a', faceMid: '#0e5c68', faceBot: '#062f38' },
      preview: { bevelTop: '#8be8dc', bevelMid: '#188891', bevelBot: '#083a42', faceTop: '#0f6872', faceMid: '#0a454f', faceBot: '#042229' },
      waiting: { bevelTop: '#428c96', bevelMid: '#19545e', bevelBot: '#08262e', faceTop: '#0d3f4a', faceMid: '#082a33', faceBot: '#04161c' },
      meniscus: 'rgba(218, 255, 249, 0.16)',
      hoverFill: 'rgba(220, 255, 250, 0.12)',
      strokeCorrect: 'rgba(255, 242, 184, 0.96)',
      strokeWrong: 'rgba(255, 196, 206, 0.92)',
      strokeAnswerRgb: '255, 216, 107',
      strokeIdle: 'rgba(158, 247, 234, 0.3)',
      revealRing: '#ffd86b',
      focusRing: '#6fffe9',
      showcaseNode: '#b2fff2',
      textStrokeCorrect: 'rgba(42, 18, 2, 0.92)',
      textStrokeWrong: 'rgba(42, 6, 12, 0.92)',
      textStrokeIdle: 'rgba(3, 22, 30, 0.92)',
      textIdle: '#e8fbfb',
      checkStroke: '#fff4c2',
      crossStroke: '#ffd6dc',
      keyHint: 'rgba(186, 245, 238, 0.56)',
    },
    rippleDefault: '#6fffe9',
    wrongColor: '#ff6b7a',
    popupStroke: 'rgba(3, 16, 26, 0.94)',
    popupSubStroke: 'rgba(3, 16, 26, 0.92)',
    popupSubDefault: '#fff6d6',
    seamQuestionRgb: '206, 178, 255',
    seamAnswerRgb: '255, 216, 107',
    seamIdleRgb: '111, 255, 233',
    packetQuestionRgba: 'rgba(208, 182, 255, 0.45)',
    packetAnswerRgba: 'rgba(255, 186, 74, 0.58)',
    packetIdleRgba: 'rgba(111, 255, 233, 0.5)',
    packetCoreQuestion: 'rgba(248, 242, 255, 0.92)',
    packetCoreAnswer: 'rgba(255, 246, 212, 0.96)',
    packetCoreIdle: 'rgba(228, 255, 251, 0.96)',
    rivetQuestion: 'rgba(218, 196, 255, 0.78)',
    rivetAnswer: '#ffe699',
    rivetIdle: 'rgba(148, 250, 236, 0.72)',
    tier0SparkPalette: ['#ffe07d', '#6fffe9', '#ffffff', '#ff9f43'],
    showcaseSparkPalette: ['#6fffe9', '#ffd86b', '#ffffff'],
    breakSparkPalette: ['#ff8f9e', '#9ef7ea', '#c7b0f5'],
    breakColor: '#ff7a8a',
    tier0PopupColor: '#ffe07d',
  },
  fx: {
    shockwaveShape: 'hex',
    arcStyle: 'ribbon',
    orbStyle: 'pearl',
    auraShape: 'hex',
    shapesTier0: ['diamond', 'bubble'],
    shapesTier1: ['diamond', 'star', 'bubble', 'streak'],
    shapesTier2: ['star', 'streak', 'bubble', 'diamond', 'star'],
    showcaseShapes: ['diamond', 'bubble', 'star'],
    breakShapes: ['bubble', 'diamond'],
  },
  comboTiers: [
    { tier: 0, label: '', primary: '#6fffe9', secondary: '#ffd86b', tertiary: '#ffffff', primaryRgb: '111, 255, 233', secondaryRgb: '255, 216, 107', minStreak: 0, nextThreshold: 2, hudText: '#d8f1f5', hudLabel: '#9bc4cf', hudBar: 'rgba(111, 255, 233, 0.8)' },
    { tier: 1, label: 'Ripple', primary: '#ffd86b', secondary: '#6fffe9', tertiary: '#fff4c2', primaryRgb: '255, 216, 107', secondaryRgb: '111, 255, 233', minStreak: 2, nextThreshold: 4, hudText: '#ffd86b', hudLabel: '#ffd86b', hudBar: '#ffd86b' },
    { tier: 2, label: 'Current', primary: '#6fffe9', secondary: '#ffaa4c', tertiary: '#e0fffb', primaryRgb: '111, 255, 233', secondaryRgb: '255, 170, 76', minStreak: 4, nextThreshold: 7, hudText: '#6fffe9', hudLabel: '#6fffe9', hudBar: '#6fffe9' },
    { tier: 3, label: 'Radiant', primary: '#ff9f43', secondary: '#d8c2ff', tertiary: '#ffe4a8', primaryRgb: '255, 159, 67', secondaryRgb: '216, 194, 255', minStreak: 7, nextThreshold: 10, hudText: '#ff9f43', hudLabel: '#ffb366', hudBar: '#ff9f43' },
    { tier: 4, label: 'Tidal Wave', primary: '#ffe066', secondary: '#ff85c0', tertiary: '#6fffe9', primaryRgb: '255, 224, 102', secondaryRgb: '255, 133, 192', minStreak: 10, nextThreshold: null, hudText: '#ffe066', hudLabel: '#ff9ed0', hudBar: '#ffe066', hudBarGradient: 'linear-gradient(90deg, #ffe066, #ff85c0, #6fffe9)' },
  ],
  beatRail: {
    answerActiveFill: '#ff9f4a',
    revealActiveFill: '#6fffe9',
    countinFill: '#ffd86b',
    answerPassedFill: 'rgba(255, 159, 74, 0.36)',
    revealPassedFill: 'rgba(111, 255, 233, 0.32)',
    answerIdleFill: 'rgba(56, 36, 22, 0.82)',
    revealIdleFill: 'rgba(10, 42, 56, 0.86)',
    answerActiveStroke: '#ffe4c4',
    revealActiveStroke: '#e0fffb',
    answerIdleStroke: 'rgba(255, 186, 108, 0.65)',
    revealIdleStroke: 'rgba(111, 255, 233, 0.42)',
    activeText: '#051622',
    answerText: '#ffd4a3',
    passedText: '#c4fff6',
    idleText: '#8cbac6',
    trackBg: '#072130',
    trackBorderIdle: 'rgba(34, 98, 120, 0.75)',
    zoneBg: 'rgba(255, 159, 74, 0.22)',
    zoneBorder: 'rgba(255, 186, 108, 0.6)',
    tickBg: 'rgba(140, 232, 220, 0.25)',
    fillAnswer: '#ff9f4a',
    fillIdle: '#4adbc8',
    needle: '#fffaf2',
  },
  emblem: {
    tide: ['#fff', '#efffff', '#6fffe9', '#1096a4'],
    chime: ['#fff6ac', '#ffe450', '#ff944d', '#f56625'],
    outline: '#041520',
    star: '#ffd86b',
  },
  companion: {
    bellStops: ['#ffd7b0', '#ff8c42', '#b03e0c'],
    rimStops: ['#6fffe9', '#ffd86b', '#6fffe9'],
    tentacleA: '#6fffe9',
    tentacleB: '#ffd86b',
    antennaStroke: '#ffd86b',
    outlineStroke: '#051824',
    visorFill: '#062030',
    visorStroke: '#1e5e73',
    eyeIdle: '#6fffe9',
    eyeSuper: '#ffd86b',
    eyeOops: '#ff8594',
    highlight: '#fff6ea',
    moteA: '#9ef7ea',
    moteB: '#ffd86b',
  },
};

export const EMBER_THEME: ThemeDefinition = {
  id: 'ember',
  name: 'Ember',
  fxStyle: 'ember',
  backdrop: {
    bgStops: ['#47191f', '#290e15', '#17070c', '#0b0306'],
    ambient: 'sunbeams',
    rayColors: ['255, 206, 118', '255, 134, 62', '32, 8, 12'],
    glowStops: ['rgba(255, 168, 76, 0.11)', 'rgba(255, 88, 66, 0.045)', 'rgba(18, 5, 9, 0)'],
    ringStroke: 'rgba(255, 178, 108, 0.12)',
    ornamentPrimary: 'rgba(255, 198, 92, 0.085)',
    ornamentSecondary: 'rgba(122, 208, 255, 0.055)',
    motes: 'embers',
    motePrimaryRgb: '255, 214, 102',
    moteSecondaryRgb: '255, 116, 58',
    moteOutlineRgb: '255, 232, 166',
  },
  arena: {
    dormantRing1Fill: '#240c11',
    dormantRing2Fill: '#18070b',
    dormantRing1Stroke: 'rgba(224, 134, 82, 0.28)',
    dormantRing2Stroke: 'rgba(168, 86, 58, 0.16)',
    dormantRing1Inner: '#140609',
    chassisShadow: 'rgba(10, 2, 5, 0.9)',
    chassisRimFill: '#451c16',
    chassisRimStroke: 'rgba(255, 184, 112, 0.45)',
    chassisChannelFill: '#170609',
    question: {
      idle: { bevelTop: '#4e7ec2', bevelMid: '#264d85', bevelBot: '#0f2140', faceTop: '#132d54', faceMid: '#0c1e3a', faceBot: '#061021' },
      countin: { bevelTop: '#fff1b8', bevelMid: '#58b4ff', bevelBot: '#164680', faceTop: '#2468b8', faceMid: '#153f75', faceBot: '#0a1f3d' },
      active: { bevelTop: '#e0f4ff', bevelMid: '#4ca6f0', bevelBot: '#194985', faceTop: '#2669b8', faceMid: '#174278', faceBot: '#0a2140' },
      lit: { bevelTop: '#b8e2ff', bevelMid: '#3782c7', bevelBot: '#133766', faceTop: '#1c518f', faceMid: '#11335e', faceBot: '#081a33' },
      meniscus: 'rgba(214, 240, 255, 0.2)',
      strokeCountin: 'rgba(255, 228, 138, 0.96)',
      strokeActive: 'rgba(232, 246, 255, 0.96)',
      strokeLit: 'rgba(176, 222, 255, 0.64)',
      strokeIdle: 'rgba(104, 160, 220, 0.32)',
      textStroke: 'rgba(4, 14, 34, 0.94)',
      countinText: '#ffe066',
      showcaseOp: '#ffd166',
      showcaseText: 'rgba(224, 242, 255, 0.8)',
      answerOp: '#ffe066',
      revealOp: '#9ce0ff',
      dotCountin: '#ffe066',
      dotIdle: '#9ecdf5',
    },
    answer: {
      base: { bevelTop: '#ffd699', bevelMid: '#c46a1d', bevelBot: '#522205', faceTop: '#8f4610', faceMid: '#612b08', faceBot: '#301202' },
      showcaseA: { bevelTop: '#ffe0ad', bevelMid: '#d97a26', bevelBot: '#592506', faceTop: '#a35114', faceMid: '#6e3209', faceBot: '#361503' },
      showcaseB: { bevelTop: '#ffd699', bevelMid: '#c46a1d', bevelBot: '#522205', faceTop: '#964911', faceMid: '#662d08', faceBot: '#321302' },
      correct: { bevelTop: '#c4ffec', bevelMid: '#1cb884', bevelBot: '#074d36', faceTop: '#148f66', faceMid: '#0b5e42', faceBot: '#042e20' },
      wrong: { bevelTop: '#ffc2d6', bevelMid: '#d92b63', bevelBot: '#5e0a26', faceTop: '#9e1945', faceMid: '#630d2a', faceBot: '#300413' },
      answerHigh: { bevelTop: '#fff0c4', bevelMid: '#eb912d', bevelBot: '#612a06', faceTop: '#b86214', faceMid: '#7d3d0a', faceBot: '#3d1a03' },
      answerLow: { bevelTop: '#ffe0a8', bevelMid: '#d47920', bevelBot: '#572405', faceTop: '#9e5011', faceMid: '#6b3208', faceBot: '#361603' },
      preview: { bevelTop: '#f5c787', bevelMid: '#b56019', bevelBot: '#4a1e04', faceTop: '#823f0e', faceMid: '#572607', faceBot: '#2b1002' },
      waiting: { bevelTop: '#995f3c', bevelMid: '#592c17', bevelBot: '#290f07', faceTop: '#471e10', faceMid: '#2e1209', faceBot: '#170704' },
      meniscus: 'rgba(255, 240, 212, 0.17)',
      hoverFill: 'rgba(255, 236, 198, 0.13)',
      strokeCorrect: 'rgba(196, 255, 236, 0.96)',
      strokeWrong: 'rgba(255, 194, 214, 0.92)',
      strokeAnswerRgb: '255, 224, 102',
      strokeIdle: 'rgba(255, 206, 138, 0.34)',
      revealRing: '#5ef2c2',
      focusRing: '#8cd9ff',
      showcaseNode: '#ffe0a8',
      textStrokeCorrect: 'rgba(3, 28, 19, 0.94)',
      textStrokeWrong: 'rgba(42, 4, 18, 0.94)',
      textStrokeIdle: 'rgba(32, 10, 2, 0.94)',
      textIdle: '#fff6eb',
      checkStroke: '#d6fff2',
      crossStroke: '#ffd6e4',
      keyHint: 'rgba(255, 224, 178, 0.6)',
    },
    rippleDefault: '#ffb703',
    wrongColor: '#ff4d84',
    popupStroke: 'rgba(26, 6, 4, 0.95)',
    popupSubStroke: 'rgba(26, 6, 4, 0.92)',
    popupSubDefault: '#fff4cc',
    seamQuestionRgb: '140, 217, 255',
    seamAnswerRgb: '255, 224, 102',
    seamIdleRgb: '255, 166, 77',
    packetQuestionRgba: 'rgba(140, 217, 255, 0.48)',
    packetAnswerRgba: 'rgba(255, 224, 102, 0.62)',
    packetIdleRgba: 'rgba(255, 166, 77, 0.54)',
    packetCoreQuestion: 'rgba(236, 249, 255, 0.95)',
    packetCoreAnswer: 'rgba(255, 250, 224, 0.98)',
    packetCoreIdle: 'rgba(255, 244, 214, 0.96)',
    rivetQuestion: 'rgba(176, 228, 255, 0.8)',
    rivetAnswer: '#fff0a6',
    rivetIdle: 'rgba(255, 206, 138, 0.75)',
    tier0SparkPalette: ['#ffe066', '#ff8c38', '#ffffff', '#7ae5ff'],
    showcaseSparkPalette: ['#ffd166', '#ff7b29', '#fff4d6'],
    breakSparkPalette: ['#ff6b98', '#ffb88c', '#9ecdf5'],
    breakColor: '#ff5c8a',
    tier0PopupColor: '#ffe066',
  },
  fx: {
    shockwaveShape: 'starburst',
    arcStyle: 'bolt',
    orbStyle: 'diamond',
    auraShape: 'diamond',
    shapesTier0: ['ember', 'diamond'],
    shapesTier1: ['ember', 'streak', 'diamond', 'star'],
    shapesTier2: ['ember', 'streak', 'star', 'ember', 'diamond'],
    showcaseShapes: ['ember', 'diamond', 'star'],
    breakShapes: ['ember', 'diamond'],
  },
  comboTiers: [
    { tier: 0, label: '', primary: '#ffb703', secondary: '#ff7b29', tertiary: '#fff6d6', primaryRgb: '255, 183, 3', secondaryRgb: '255, 123, 41', minStreak: 0, nextThreshold: 2, hudText: '#fff0dc', hudLabel: '#d9a896', hudBar: 'rgba(255, 183, 3, 0.82)' },
    { tier: 1, label: 'Spark', primary: '#ffe066', secondary: '#ff7b29', tertiary: '#fff8d6', primaryRgb: '255, 224, 102', secondaryRgb: '255, 123, 41', minStreak: 2, nextThreshold: 4, hudText: '#ffe066', hudLabel: '#ffe066', hudBar: '#ffe066' },
    { tier: 2, label: 'Blaze', primary: '#ff8c38', secondary: '#fff07c', tertiary: '#ffe5cc', primaryRgb: '255, 140, 56', secondaryRgb: '255, 240, 124', minStreak: 4, nextThreshold: 7, hudText: '#ff9f4d', hudLabel: '#ff9f4d', hudBar: '#ff8c38' },
    { tier: 3, label: 'Solar', primary: '#ff5c8a', secondary: '#ffd166', tertiary: '#fff0f5', primaryRgb: '255, 92, 138', secondaryRgb: '255, 209, 102', minStreak: 7, nextThreshold: 10, hudText: '#ff7aa0', hudLabel: '#ff8fb0', hudBar: '#ff5c8a' },
    { tier: 4, label: 'Supernova', primary: '#fff3a1', secondary: '#ff6b4a', tertiary: '#7ae5ff', primaryRgb: '255, 243, 161', secondaryRgb: '255, 107, 74', minStreak: 10, nextThreshold: null, hudText: '#fff3a1', hudLabel: '#8ce0ff', hudBar: '#fff3a1', hudBarGradient: 'linear-gradient(90deg, #fff3a1, #ff6b4a, #7ae5ff)' },
  ],
  beatRail: {
    answerActiveFill: '#ffb703',
    revealActiveFill: '#7ae5ff',
    countinFill: '#ffe066',
    answerPassedFill: 'rgba(255, 183, 3, 0.36)',
    revealPassedFill: 'rgba(122, 229, 255, 0.3)',
    answerIdleFill: 'rgba(66, 36, 14, 0.86)',
    revealIdleFill: 'rgba(42, 18, 22, 0.88)',
    answerActiveStroke: '#fff2bd',
    revealActiveStroke: '#e0f7ff',
    answerIdleStroke: 'rgba(255, 204, 92, 0.65)',
    revealIdleStroke: 'rgba(255, 158, 102, 0.44)',
    activeText: '#1c0a02',
    answerText: '#ffe099',
    passedText: '#d6f4ff',
    idleText: '#d4a392',
    trackBg: '#210a0f',
    trackBorderIdle: 'rgba(148, 76, 52, 0.78)',
    zoneBg: 'rgba(255, 183, 3, 0.2)',
    zoneBorder: 'rgba(255, 204, 92, 0.6)',
    tickBg: 'rgba(255, 198, 138, 0.26)',
    fillAnswer: '#ffb703',
    fillIdle: '#ff8533',
    needle: '#fffaf0',
  },
  emblem: {
    tide: ['#fff', '#efffff', '#8fefff', '#318fce'],
    chime: ['#fff6ac', '#ffe450', '#ffb703', '#f56625'],
    outline: '#1a0508',
    star: '#7ae5ff',
  },
  companion: {
    bellStops: ['#fff0a6', '#ffb703', '#c2410c'],
    rimStops: ['#7ae5ff', '#fff3a1', '#ff7b29'],
    tentacleA: '#ffe066',
    tentacleB: '#ff7b29',
    antennaStroke: '#7ae5ff',
    outlineStroke: '#1c0609',
    visorFill: '#122442',
    visorStroke: '#4c82c4',
    eyeIdle: '#ffe066',
    eyeSuper: '#7ae5ff',
    eyeOops: '#ff7aa0',
    highlight: '#fffdf2',
    moteA: '#ffe066',
    moteB: '#ff944d',
  },
};

export const AURORA_THEME: ThemeDefinition = {
  id: 'aurora',
  name: 'Aurora',
  fxStyle: 'aurora',
  backdrop: {
    bgStops: ['#20144a', '#130c30', '#0b071e', '#050311'],
    ambient: 'aurora',
    rayColors: ['94, 242, 200', '168, 138, 255', '255, 148, 206'],
    glowStops: ['rgba(156, 126, 255, 0.1)', 'rgba(94, 242, 200, 0.045)', 'rgba(10, 6, 28, 0)'],
    ringStroke: 'rgba(176, 158, 240, 0.13)',
    ornamentPrimary: 'rgba(94, 242, 200, 0.08)',
    ornamentSecondary: 'rgba(255, 224, 130, 0.06)',
    motes: 'stars',
    motePrimaryRgb: '255, 232, 156',
    moteSecondaryRgb: '154, 250, 224',
    moteOutlineRgb: '220, 208, 255',
  },
  arena: {
    dormantRing1Fill: '#160e33',
    dormantRing2Fill: '#0f0924',
    dormantRing1Stroke: 'rgba(146, 126, 224, 0.28)',
    dormantRing2Stroke: 'rgba(110, 92, 184, 0.16)',
    dormantRing1Inner: '#0c071f',
    chassisShadow: 'rgba(4, 2, 14, 0.9)',
    chassisRimFill: '#2a1d57',
    chassisRimStroke: 'rgba(182, 166, 255, 0.45)',
    chassisChannelFill: '#0d0821',
    question: {
      idle: { bevelTop: '#3e9c82', bevelMid: '#1f6150', bevelBot: '#0b2922', faceTop: '#103b30', faceMid: '#0a261f', faceBot: '#051410' },
      countin: { bevelTop: '#fff1b8', bevelMid: '#4ee6b8', bevelBot: '#105944', faceTop: '#1e8f6d', faceMid: '#115742', faceBot: '#07291f' },
      active: { bevelTop: '#dbfff3', bevelMid: '#4adcb0', bevelBot: '#125e48', faceTop: '#1f916f', faceMid: '#125944', faceBot: '#082b21' },
      lit: { bevelTop: '#adffe5', bevelMid: '#2fa884', bevelBot: '#0e4736', faceTop: '#177056', faceMid: '#0e4736', faceBot: '#062119' },
      meniscus: 'rgba(214, 255, 242, 0.19)',
      strokeCountin: 'rgba(255, 228, 138, 0.96)',
      strokeActive: 'rgba(224, 255, 245, 0.96)',
      strokeLit: 'rgba(166, 255, 228, 0.64)',
      strokeIdle: 'rgba(92, 184, 156, 0.32)',
      textStroke: 'rgba(3, 24, 18, 0.94)',
      countinText: '#ffe680',
      showcaseOp: '#ffe680',
      showcaseText: 'rgba(224, 255, 244, 0.8)',
      answerOp: '#ffe680',
      revealOp: '#f5c7ff',
      dotCountin: '#ffe680',
      dotIdle: '#96f0d4',
    },
    answer: {
      base: { bevelTop: '#d9ccff', bevelMid: '#7254c7', bevelBot: '#29175e', faceTop: '#4e3594', faceMid: '#322063', faceBot: '#180e33' },
      showcaseA: { bevelTop: '#e6dcff', bevelMid: '#8566de', bevelBot: '#2f1a6b', faceTop: '#5b3eab', faceMid: '#3a2573', faceBot: '#1c103b' },
      showcaseB: { bevelTop: '#d9ccff', bevelMid: '#7254c7', bevelBot: '#29175e', faceTop: '#52389c', faceMid: '#352269', faceBot: '#190f36' },
      correct: { bevelTop: '#fff5bd', bevelMid: '#f0b024', bevelBot: '#6e4304', faceTop: '#c98712', faceMid: '#875407', faceBot: '#422602' },
      wrong: { bevelTop: '#ffc4d0', bevelMid: '#e03e62', bevelBot: '#630e24', faceTop: '#a32040', faceMid: '#691026', faceBot: '#330612' },
      answerHigh: { bevelTop: '#ede6ff', bevelMid: '#9174eb', bevelBot: '#331d73', faceTop: '#6648bd', faceMid: '#432c82', faceBot: '#1f1242' },
      answerLow: { bevelTop: '#dfd4ff', bevelMid: '#7c5ed4', bevelBot: '#2c1963', faceTop: '#573ca6', faceMid: '#382470', faceBot: '#1a0f38' },
      preview: { bevelTop: '#cbbaff', bevelMid: '#674ab8', bevelBot: '#251454', faceTop: '#462f87', faceMid: '#2d1c59', faceBot: '#150c2e' },
      waiting: { bevelTop: '#6f5ca8', bevelMid: '#3d2f6b', bevelBot: '#1a1236', faceTop: '#2c2052', faceMid: '#1c1338', faceBot: '#0d081c' },
      meniscus: 'rgba(238, 232, 255, 0.17)',
      hoverFill: 'rgba(232, 224, 255, 0.13)',
      strokeCorrect: 'rgba(255, 245, 189, 0.96)',
      strokeWrong: 'rgba(255, 196, 208, 0.92)',
      strokeAnswerRgb: '94, 242, 200',
      strokeIdle: 'rgba(206, 192, 255, 0.34)',
      revealRing: '#ffe680',
      focusRing: '#5ef2c8',
      showcaseNode: '#e0d6ff',
      textStrokeCorrect: 'rgba(40, 20, 2, 0.94)',
      textStrokeWrong: 'rgba(40, 5, 14, 0.94)',
      textStrokeIdle: 'rgba(14, 8, 36, 0.94)',
      textIdle: '#f4f0ff',
      checkStroke: '#fff6c7',
      crossStroke: '#ffd6df',
      keyHint: 'rgba(218, 208, 255, 0.58)',
    },
    rippleDefault: '#5ef2c8',
    wrongColor: '#ff5c7c',
    popupStroke: 'rgba(10, 6, 28, 0.95)',
    popupSubStroke: 'rgba(10, 6, 28, 0.92)',
    popupSubDefault: '#f4eeff',
    seamQuestionRgb: '122, 245, 208',
    seamAnswerRgb: '94, 242, 200',
    seamIdleRgb: '188, 168, 255',
    packetQuestionRgba: 'rgba(122, 245, 208, 0.48)',
    packetAnswerRgba: 'rgba(94, 242, 200, 0.6)',
    packetIdleRgba: 'rgba(188, 168, 255, 0.52)',
    packetCoreQuestion: 'rgba(232, 255, 247, 0.94)',
    packetCoreAnswer: 'rgba(236, 255, 248, 0.98)',
    packetCoreIdle: 'rgba(246, 240, 255, 0.96)',
    rivetQuestion: 'rgba(166, 255, 228, 0.8)',
    rivetAnswer: '#9effe2',
    rivetIdle: 'rgba(212, 198, 255, 0.76)',
    tier0SparkPalette: ['#5ef2c8', '#ffe680', '#ffffff', '#c7b0ff'],
    showcaseSparkPalette: ['#5ef2c8', '#d4bfff', '#ffe680'],
    breakSparkPalette: ['#ff7a96', '#c7b0ff', '#94f5d8'],
    breakColor: '#ff6688',
    tier0PopupColor: '#ffe680',
  },
  fx: {
    shockwaveShape: 'circle',
    arcStyle: 'braid',
    orbStyle: 'star',
    auraShape: 'circle',
    shapesTier0: ['petal', 'star'],
    shapesTier1: ['petal', 'star', 'diamond', 'streak'],
    shapesTier2: ['star', 'petal', 'star', 'streak', 'petal'],
    showcaseShapes: ['petal', 'star', 'diamond'],
    breakShapes: ['petal', 'diamond'],
  },
  comboTiers: [
    { tier: 0, label: '', primary: '#5ef2c8', secondary: '#c7b0ff', tertiary: '#ffffff', primaryRgb: '94, 242, 200', secondaryRgb: '199, 176, 255', minStreak: 0, nextThreshold: 2, hudText: '#ece6ff', hudLabel: '#b5a9d9', hudBar: 'rgba(94, 242, 200, 0.82)' },
    { tier: 1, label: 'Glimmer', primary: '#5ef2c8', secondary: '#ffe680', tertiary: '#e0fff5', primaryRgb: '94, 242, 200', secondaryRgb: '255, 230, 128', minStreak: 2, nextThreshold: 4, hudText: '#5ef2c8', hudLabel: '#5ef2c8', hudBar: '#5ef2c8' },
    { tier: 2, label: 'Shimmer', primary: '#c7b0ff', secondary: '#5ef2c8', tertiary: '#f2ebff', primaryRgb: '199, 176, 255', secondaryRgb: '94, 242, 200', minStreak: 4, nextThreshold: 7, hudText: '#d4c2ff', hudLabel: '#d4c2ff', hudBar: '#c7b0ff' },
    { tier: 3, label: 'Starlight', primary: '#ffe680', secondary: '#ff9ed0', tertiary: '#fff8db', primaryRgb: '255, 230, 128', secondaryRgb: '255, 158, 208', minStreak: 7, nextThreshold: 10, hudText: '#ffe680', hudLabel: '#ffe680', hudBar: '#ffe680' },
    { tier: 4, label: 'Aurora', primary: '#ff9ed0', secondary: '#5ef2c8', tertiary: '#ffe680', primaryRgb: '255, 158, 208', secondaryRgb: '94, 242, 200', minStreak: 10, nextThreshold: null, hudText: '#ffadd8', hudLabel: '#5ef2c8', hudBar: '#ff9ed0', hudBarGradient: 'linear-gradient(90deg, #5ef2c8, #c7b0ff, #ff9ed0, #ffe680)' },
  ],
  beatRail: {
    answerActiveFill: '#5ef2c8',
    revealActiveFill: '#c7b0ff',
    countinFill: '#ffe680',
    answerPassedFill: 'rgba(94, 242, 200, 0.36)',
    revealPassedFill: 'rgba(199, 176, 255, 0.34)',
    answerIdleFill: 'rgba(18, 54, 48, 0.86)',
    revealIdleFill: 'rgba(28, 19, 61, 0.88)',
    answerActiveStroke: '#dbfff3',
    revealActiveStroke: '#f2ebff',
    answerIdleStroke: 'rgba(116, 245, 208, 0.65)',
    revealIdleStroke: 'rgba(199, 176, 255, 0.44)',
    activeText: '#081f1a',
    answerText: '#b5ffe8',
    passedText: '#e8deff',
    idleText: '#b5a9d9',
    trackBg: '#120b2e',
    trackBorderIdle: 'rgba(98, 82, 168, 0.78)',
    zoneBg: 'rgba(94, 242, 200, 0.2)',
    zoneBorder: 'rgba(116, 245, 208, 0.6)',
    tickBg: 'rgba(206, 192, 255, 0.26)',
    fillAnswer: '#5ef2c8',
    fillIdle: '#a98eff',
    needle: '#fffdf8',
  },
  emblem: {
    tide: ['#fff', '#f4f0ff', '#d1b8ff', '#7d5ce0'],
    chime: ['#f1fffc', '#b4fff7', '#5ef2c8', '#11a9b9'],
    outline: '#0a061c',
    star: '#ffe680',
  },
  companion: {
    bellStops: ['#f2ebff', '#9b7ef2', '#42288a'],
    rimStops: ['#5ef2c8', '#ffe680', '#ff9ed0'],
    tentacleA: '#5ef2c8',
    tentacleB: '#ff9ed0',
    antennaStroke: '#ffe680',
    outlineStroke: '#0b061f',
    visorFill: '#0e2924',
    visorStroke: '#38997e',
    eyeIdle: '#5ef2c8',
    eyeSuper: '#ffe680',
    eyeOops: '#ff7a96',
    highlight: '#ffffff',
    moteA: '#c7b0ff',
    moteB: '#5ef2c8',
  },
};

// A single set of stage colours drives tiles, the mascot, beat rail and combo tiers.
function stageTheme(id: 'disco' | 'bloom'): ThemeDefinition {
  const disco = id === 'disco';
  const name = disco ? 'Disco' : 'Bloom';
  const ink = disco ? '#0a0524' : '#031d20';
  const primary = disco ? '#39faff' : '#ffabc1';
  const secondary = disco ? '#ff61cf' : '#78ffd0';
  const gold = disco ? '#fff35b' : '#ffe29a';
  const deep = disco ? '#345aff' : '#169c84';
  const warm = disco ? '#ff169c' : '#eb537d';
  const stage = disco ? '#241064' : '#084338';
  const base = AURORA_THEME;
  const rgb = (hex: string, scale = 1) => [1, 3, 5]
    .map(i => Math.round(parseInt(hex.slice(i, i + 2), 16) * scale)).join(', ');
  const facets = (edge: string, hue: string, light: number): TileFacetPalette => ({
    bevelTop: edge, bevelMid: hue, bevelBot: 'rgb(' + rgb(hue, .33) + ')',
    faceTop: 'rgb(' + rgb(hue, light) + ')', faceMid: 'rgb(' + rgb(hue, light * .62) + ')',
    faceBot: 'rgb(' + rgb(hue, light * .29) + ')',
  });
  const labels = disco ? ['', 'Bass', 'Groove', 'Drop', 'Disco'] : ['', 'Bud', 'Petal', 'Spring', 'Bloom'];
  const colors = [primary, primary, secondary, gold, primary, gold];
  const spark = disco ? 'note' : 'blossom';
  return {
    id, name, fxStyle: id,
    backdrop: {
      ...base.backdrop,
      ambient: disco ? 'spectrum' : 'pond', motes: disco ? 'pixels' : 'petals',
      bgStops: disco ? ['#390959', '#1c093b', '#0d0626', '#04031a']
        : ['#376163', '#103f46', '#04232c', '#01141b'],
    },
    arena: {
      ...base.arena,
      dormantRing1Fill: stage, dormantRing2Fill: ink, dormantRing1Inner: ink,
      dormantRing1Stroke: primary + '40', dormantRing2Stroke: secondary + '27',
      chassisRimFill: stage, chassisChannelFill: ink, chassisRimStroke: primary + '80',
      question: {
        ...base.arena.question,
        idle: facets(primary, warm, .33), countin: facets(gold, warm, .72),
        active: facets('#fffafa', warm, .78), lit: facets('#ffdded', warm, .6),
        strokeActive: '#fff0fa', strokeIdle: warm, strokeLit: '#ffd8e4',
        textStroke: '#2a041c', dotIdle: '#ffacca', revealOp: gold, answerOp: gold,
      },
      answer: {
        ...base.arena.answer,
        base: facets(secondary, deep, .75), showcaseA: facets(primary, deep, .78),
        showcaseB: facets(secondary, deep, .64), answerHigh: facets('#edffff', deep, .95),
        answerLow: facets(primary, deep, .81), preview: facets(primary, deep, .58),
        waiting: facets(deep, stage, .83), correct: facets('#ffffec', gold, .73),
        focusRing: gold, showcaseNode: primary, strokeAnswerRgb: rgb(primary),
        strokeIdle: secondary + '77', textStrokeIdle: ink, textIdle: '#ffffff',
      },
      seamQuestionRgb: rgb(warm), seamAnswerRgb: rgb(primary), seamIdleRgb: rgb(secondary),
      packetQuestionRgba: warm + '90', packetAnswerRgba: primary + '99', packetIdleRgba: secondary + '75',
      rivetQuestion: gold, rivetAnswer: primary, rivetIdle: secondary,
      rippleDefault: primary, tier0PopupColor: gold, tier0SparkPalette: [primary, secondary, gold, '#ffffff'],
      showcaseSparkPalette: [primary, secondary, gold],
    },
    fx: {
      shockwaveShape: disco ? 'record' : 'flower', arcStyle: disco ? 'waveform' : 'vine',
      orbStyle: spark, auraShape: disco ? 'meter' : 'rosette',
      shapesTier0: [spark, 'streak'], shapesTier1: [spark, 'diamond', spark, 'streak'],
      shapesTier2: [spark, 'star', 'streak', spark, 'diamond'],
      showcaseShapes: [spark, 'diamond'], breakShapes: ['diamond', 'streak'],
    },
    comboTiers: base.comboTiers.map(({tier, minStreak, nextThreshold}) => {
      const color = colors[tier], next = colors[tier + 1];
      return {
        tier, minStreak, nextThreshold, label: labels[tier],
        primary: color, secondary: next, tertiary: '#fffcef',
        primaryRgb: rgb(color), secondaryRgb: rgb(next),
        hudText: tier ? color : '#ffffff', hudLabel: color, hudBar: color,
        hudBarGradient: tier === 4 ? `linear-gradient(90deg, ${primary}, ${secondary}, ${gold})` : undefined,
      };
    }),
    beatRail: {
      ...base.beatRail, answerActiveFill: primary, revealActiveFill: secondary, countinFill: gold,
      answerPassedFill: primary + '60', revealPassedFill: secondary + '66',
      answerIdleFill: stage, revealIdleFill: ink, answerIdleStroke: primary, revealIdleStroke: secondary,
      answerText: primary, idleText: '#fff3ed', trackBg: ink, trackBorderIdle: secondary + '66',
      zoneBg: primary + '33', zoneBorder: primary + 'aa', fillAnswer: primary, fillIdle: secondary,
    },
    emblem: {
      tide: ['#fff', '#fffbf6', primary, deep], chime: ['#fff', gold, secondary, warm],
      star: gold, outline: ink,
    },
    companion: {
      ...base.companion, bellStops: ['#fff', primary, deep], rimStops: [primary, gold, secondary],
      tentacleA: secondary, tentacleB: primary, antennaStroke: gold, outlineStroke: ink,
      visorFill: ink, visorStroke: deep, eyeIdle: primary, eyeSuper: gold, moteA: secondary, moteB: primary,
    },
  };
}

export const THEMES: Record<ThemeId, ThemeDefinition> = {
  reef: REEF_THEME,
  ember: EMBER_THEME,
  aurora: AURORA_THEME,
  disco: stageTheme('disco'),
  bloom: stageTheme('bloom'),
};

export const THEME_LIST: readonly ThemeDefinition[] = THEME_IDS.map((id) => THEMES[id]);

export function isThemeId(value: unknown): value is ThemeId {
  return typeof value === 'string' && (THEME_IDS as readonly string[]).includes(value);
}

export function sanitizeThemeId(value: unknown): ThemeId {
  return isThemeId(value) ? value : DEFAULT_THEME_ID;
}

export function getTheme(id: ThemeId | undefined): ThemeDefinition {
  return id && isThemeId(id) ? THEMES[id] : REEF_THEME;
}

export function getNextThemeId(current: ThemeId): ThemeId {
  const idx = THEME_IDS.indexOf(current);
  return THEME_IDS[(idx + 1) % THEME_IDS.length];
}
