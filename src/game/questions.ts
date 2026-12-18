import type {
  CellCount,
  ConcreteOperation,
  MathLevel,
  Operation,
  Question,
} from './types';

export type Rng = () => number;

const CONCRETE_OPS: readonly ConcreteOperation[] = ['add', 'sub', 'mul', 'div'];

const cryptoBuf = typeof Uint32Array !== 'undefined' ? new Uint32Array(1) : null;

/**
 * Cryptographically-backed uniform float in [0, 1) when Web Crypto is available,
 * guaranteeing fresh random entropy on every round with zero fixed seed or bank.
 */
export function defaultRandom(): number {
  if (cryptoBuf && typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(cryptoBuf);
    return cryptoBuf[0] / 4294967296;
  }
  return Math.random();
}

/**
 * Canonical identity for a question so commutative pairs (e.g. 4 + 7 and 7 + 4,
 * or 3 × 6 and 6 × 3) are recognized when preventing repeats in a round.
 */
export function canonicalQuestionKey(a: number, op: ConcreteOperation, b: number): string {
  if (op === 'add' || op === 'mul') {
    return a <= b ? `${a}:${op}:${b}` : `${b}:${op}:${a}`;
  }
  return `${a}:${op}:${b}`;
}

export function operationSymbol(op: ConcreteOperation): '+' | '−' | '×' | '÷' {
  switch (op) {
    case 'add':
      return '+';
    case 'sub':
      return '−';
    case 'mul':
      return '×';
    case 'div':
      return '÷';
  }
}

export function operationLabel(op: Operation): string {
  switch (op) {
    case 'add':
      return 'Add';
    case 'sub':
      return 'Subtract';
    case 'mul':
      return 'Multiply';
    case 'div':
      return 'Divide';
    case 'mixed':
      return 'Mixed';
  }
}

function randInt(rng: Rng, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

export function shuffleInPlace<T>(items: T[], rng: Rng): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = items[i];
    items[i] = items[j];
    items[j] = tmp;
  }
  return items;
}

function pickConcreteOperation(
  op: Operation,
  rng: Rng,
  previousOp?: ConcreteOperation
): ConcreteOperation {
  if (op !== 'mixed') return op;
  // Slightly reduce repeating the same op in Mixed mode while staying balanced
  const chosen = CONCRETE_OPS[Math.floor(rng() * CONCRETE_OPS.length)];
  if (previousOp && chosen === previousOp && rng() < 0.6) {
    const others = CONCRETE_OPS.filter((o) => o !== previousOp);
    return others[Math.floor(rng() * others.length)];
  }
  return chosen;
}

function generateOperands(
  op: ConcreteOperation,
  level: MathLevel,
  rng: Rng
): { a: number; b: number; answer: number } {
  if (op === 'add') {
    if (level === 'beginner') {
      // Uniform random addition pairs strictly within 20 (a >= 1, b >= 1, a + b <= 20)
      for (let i = 0; i < 24; i++) {
        const a = randInt(rng, 1, 19);
        const b = randInt(rng, 1, 19);
        if (a + b >= 3 && a + b <= 20) return { a, b, answer: a + b };
      }
      const a = randInt(rng, 2, 10);
      const b = randInt(rng, 1, 20 - a);
      return { a, b, answer: a + b };
    }
    if (level === 'standard') {
      for (let i = 0; i < 24; i++) {
        const a = randInt(rng, 6, 46);
        const b = randInt(rng, 4, 42);
        if (a + b <= 65) return { a, b, answer: a + b };
      }
      const a = randInt(rng, 8, 32);
      const b = randInt(rng, 4, 60 - a);
      return { a, b, answer: a + b };
    }
    for (let i = 0; i < 24; i++) {
      const a = randInt(rng, 14, 78);
      const b = randInt(rng, 11, 72);
      if (a + b <= 120) return { a, b, answer: a + b };
    }
    const a = randInt(rng, 18, 60);
    const b = randInt(rng, 12, 120 - a);
    return { a, b, answer: a + b };
  }

  if (op === 'sub') {
    if (level === 'beginner') {
      // Uniform random non-negative subtraction within 20
      for (let i = 0; i < 24; i++) {
        const a = randInt(rng, 3, 20);
        const b = randInt(rng, 1, 19);
        if (b <= a) return { a, b, answer: a - b };
      }
      const a = randInt(rng, 4, 20);
      const b = randInt(rng, 1, a);
      return { a, b, answer: a - b };
    }
    if (level === 'standard') {
      for (let i = 0; i < 24; i++) {
        const a = randInt(rng, 16, 65);
        const b = randInt(rng, 5, 58);
        if (b < a) return { a, b, answer: a - b };
      }
      const a = randInt(rng, 18, 60);
      const b = randInt(rng, 5, a - 1);
      return { a, b, answer: a - b };
    }
    for (let i = 0; i < 24; i++) {
      const a = randInt(rng, 28, 99);
      const b = randInt(rng, 9, 88);
      if (b < a) return { a, b, answer: a - b };
    }
    const a = randInt(rng, 30, 99);
    const b = randInt(rng, 9, a - 1);
    return { a, b, answer: a - b };
  }

  if (op === 'mul') {
    if (level === 'beginner') {
      const a = randInt(rng, 2, 5);
      const b = randInt(rng, 1, 10);
      return rng() < 0.5 ? { a, b, answer: a * b } : { a: b, b: a, answer: a * b };
    }
    if (level === 'standard') {
      const a = randInt(rng, 2, 9);
      const b = randInt(rng, 2, 10);
      return { a, b, answer: a * b };
    }
    const a = randInt(rng, 3, 12);
    const b = randInt(rng, 3, 12);
    return { a, b, answer: a * b };
  }

  // Exact division — always integer quotient, zero remainder
  if (level === 'beginner') {
    const b = randInt(rng, 2, 5);
    const answer = randInt(rng, 1, 10);
    return { a: b * answer, b, answer };
  }
  if (level === 'standard') {
    const b = randInt(rng, 2, 9);
    const answer = randInt(rng, 2, 10);
    return { a: b * answer, b, answer };
  }
  const b = randInt(rng, 3, 12);
  const answer = randInt(rng, 2, 12);
  return { a: b * answer, b, answer };
}

/**
 * Generates plausible wrong answers modeled on common children's arithmetic mistakes:
 * nearby off-by-1/2/3 counts, off-by-10 carry slips, adjacent times-table products,
 * and wrong-operation slips. Always non-negative and strictly distinct from answer.
 */
function buildDistractors(
  a: number,
  b: number,
  op: ConcreteOperation,
  answer: number,
  needed: number,
  level: MathLevel,
  rng: Rng
): number[] {
  const candidates = new Set<number>();
  const maxReasonable =
    level === 'beginner' && (op === 'add' || op === 'sub')
      ? 24
      : Math.max(answer + 24, answer * 2);

  const push = (val: number) => {
    if (!Number.isInteger(val)) return;
    if (val === answer) return;
    if (val < 0) return;
    if (val > maxReasonable) return;
    candidates.add(val);
  };

  if (op === 'add' || op === 'sub') {
    // Nearby counting slips
    push(answer - 1);
    push(answer + 1);
    push(answer - 2);
    push(answer + 2);
    push(answer - 3);
    push(answer + 3);
    push(answer - 4);
    push(answer + 4);
    // Carry / borrow off-by-10 slip
    if (level !== 'beginner' || answer >= 10) {
      push(answer + 10);
      push(answer - 10);
    }
    // Wrong-operation slip if plausible
    const alt = op === 'add' ? Math.abs(a - b) : a + b;
    if (Math.abs(alt - answer) <= 12) push(alt);
  } else if (op === 'mul') {
    // Adjacent times-table results
    push((a + 1) * b);
    push((a - 1) * b);
    push(a * (b + 1));
    push(a * (b - 1));
    // Added instead of multiplied
    if (Math.abs(a + b - answer) <= 15) push(a + b);
    // Near slips & off-by-10
    push(answer + 1);
    push(answer - 1);
    push(answer + 2);
    push(answer - 2);
    push(answer + 10);
    push(answer - 10);
    push((a + 2) * b);
    push(a * (b + 2));
  } else {
    // Exact division: nearby quotients & divisor confusion
    push(answer - 1);
    push(answer + 1);
    push(answer - 2);
    push(answer + 2);
    push(answer - 3);
    push(answer + 3);
    if (b !== answer && Math.abs(b - answer) <= 6) push(b);
    push(answer + 4);
    push(answer - 4);
    push(answer * 2);
  }

  // Prioritize closer plausible distractors while keeping variety
  const pool = Array.from(candidates);
  pool.sort((x, y) => {
    const dx = Math.abs(x - answer) + rng() * 3.5;
    const dy = Math.abs(y - answer) + rng() * 3.5;
    return dx - dy;
  });

  const chosen: number[] = [];
  const used = new Set<number>([answer]);
  for (const val of pool) {
    if (chosen.length >= needed) break;
    if (!used.has(val)) {
      used.add(val);
      chosen.push(val);
    }
  }

  // Guaranteed deterministic fallback outward scan if still short
  let offset = 1;
  while (chosen.length < needed && offset < 200) {
    const hi = answer + offset;
    if (!used.has(hi)) {
      used.add(hi);
      chosen.push(hi);
      if (chosen.length >= needed) break;
    }
    const lo = answer - offset;
    if (lo >= 0 && !used.has(lo)) {
      used.add(lo);
      chosen.push(lo);
    }
    offset++;
  }

  return chosen;
}

export function generateQuestion(options: {
  id: number;
  operation: Operation;
  mathLevel: MathLevel;
  cellCount: CellCount;
  previousKey?: string;
  previousOp?: ConcreteOperation;
  /** Canonical keys to avoid repeating within the same round or recent replays. */
  excludeKeys?: ReadonlySet<string>;
  rng?: Rng;
}): Question {
  const {
    id,
    operation,
    mathLevel,
    cellCount,
    previousKey,
    previousOp,
    excludeKeys,
    rng = defaultRandom,
  } = options;

  let op: ConcreteOperation = 'add';
  let a = 1;
  let b = 1;
  let answer = 2;
  let key = '';

  // Try to find a fresh question avoiding both the previous question and any recently used canonical key
  let fallback: { op: ConcreteOperation; a: number; b: number; answer: number; key: string } | null =
    null;
  for (let attempt = 0; attempt < 48; attempt++) {
    op = pickConcreteOperation(operation, rng, previousOp);
    const pair = generateOperands(op, mathLevel, rng);
    a = pair.a;
    b = pair.b;
    answer = pair.answer;
    key = `${a}:${op}:${b}`;
    const canon = canonicalQuestionKey(a, op, b);
    const matchesPrev = Boolean(previousKey && key === previousKey);
    const matchesExcluded = Boolean(excludeKeys && (excludeKeys.has(canon) || excludeKeys.has(key)));
    if (!matchesPrev && !fallback) {
      fallback = { op, a, b, answer, key };
    }
    if (!matchesPrev && !matchesExcluded) {
      fallback = null;
      break;
    }
  }
  if (fallback) {
    op = fallback.op;
    a = fallback.a;
    b = fallback.b;
    answer = fallback.answer;
    key = fallback.key;
  }

  const distractors = buildDistractors(a, b, op, answer, cellCount - 1, mathLevel, rng);
  const choices = shuffleInPlace([answer, ...distractors], rng);
  const correctIndex = choices.indexOf(answer);

  return {
    id,
    key,
    a,
    b,
    op,
    symbol: operationSymbol(op),
    answer,
    choices,
    correctIndex,
  };
}
