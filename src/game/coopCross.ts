import { countSolvedCrossTiles, findSharedCrossTiles, generateCrossBoard, type CrossBoard, type CrossSolvedLine } from './cross';
import { CROSS_BOARD_SIZES, type CrossBoardSize, type MathLevel, type Operation } from './types';

export type Peer = 'host' | 'guest';
export type CoopSetup = { seed: number; size: CrossBoardSize; operation: Operation; mathLevel: MathLevel };
export type TilePath = readonly [number, number, number];
export type CoopMove = { turn: number; path: TilePath | null };
export type CoopMatch = { board: CrossBoard; turn: number; lines: CrossSolvedLine[]; lit: number; won: boolean };

const sizes: readonly number[] = CROSS_BOARD_SIZES;
const operations = ['add', 'sub', 'mul', 'div', 'mixed'];
const levels = ['beginner', 'standard', 'challenge'];
export const PROTOCOL = 1;
const MAX_WIRE = 2048;

export function validSetup(x: unknown): x is CoopSetup {
  if (!x || typeof x !== 'object') return false;
  const o = x as CoopSetup;
  return Number.isInteger(o.seed) && o.seed >= 0 && o.seed <= 0xffffffff &&
    sizes.includes(o.size) && operations.includes(o.operation) && levels.includes(o.mathLevel);
}

export function createCoopMatch(setup: CoopSetup): CoopMatch {
  if (!validSetup(setup)) throw new Error('Unsupported hive setup.');
  let x = setup.seed | 0;
  const rng = () => {
    x = (x + 0x6d2b79f5) | 0;
    let t = Math.imul(x ^ (x >>> 15), 1 | x);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {board: generateCrossBoard({...setup, id: 1, rng}), turn: 0, lines: [], lit: 0, won: false};
}

export function whoseTurn(turn: number): Peer {
  return turn % 2 === 0 ? 'host' : 'guest';
}

export function validMove(x: unknown): x is CoopMove {
  if (!x || typeof x !== 'object') return false;
  const o = x as CoopMove;
  return Number.isSafeInteger(o.turn) && o.turn >= 0 &&
    (o.path === null || (Array.isArray(o.path) && o.path.length === 3 &&
      o.path.every(i => Number.isSafeInteger(i) && i >= 0)));
}

export function applyCoopMove(match: CoopMatch, peer: Peer, move: CoopMove): CoopMatch | string {
  if (match.won || !validMove(move) || move.turn !== match.turn || peer !== whoseTurn(match.turn)) {
    return 'That turn has already passed.';
  }
  if (!move.path) return {...match, turn: match.turn + 1};
  const path = move.path;
  const linked = match.board.validLines.find(line => line.indices.every((n, i) => n === path[i]));
  if (!linked) return 'That’s not a valid equation. Try again.';
  if (match.lines.some(line => line.undirectedKey === linked.undirectedKey)) {
    return 'You’ve already found that link. Try a different one.';
  }
  const lines = [...match.lines, {
    ...linked, id: match.lines.length, solvedAt: 0,
    sharedIndices: findSharedCrossTiles(linked.indices, match.lines),
  }];
  const lit = countSolvedCrossTiles(lines);
  return {...match, turn: match.turn + 1, lines, lit, won: lit === match.board.targetCount};
}

export type RoomMessage =
  | {v: typeof PROTOCOL; kind: 'start'; setup: CoopSetup}
  | {v: typeof PROTOCOL; kind: 'try' | 'accepted'; move: CoopMove}
  | {v: typeof PROTOCOL; kind: 'reject'; turn: number; reason: 'stale' | 'invalid' | 'duplicate'};

export function readRoomMessage(raw: unknown): RoomMessage | null {
  if (typeof raw !== 'string' || raw.length > MAX_WIRE) return null;
  try {
    const x = JSON.parse(raw) as RoomMessage;
    if (!x || x.v !== PROTOCOL) return null;
    if (x.kind === 'start' && validSetup(x.setup)) return x;
    if ((x.kind === 'try' || x.kind === 'accepted') && validMove(x.move)) return x;
    if (x.kind === 'reject' && Number.isSafeInteger(x.turn) && x.turn >= 0 &&
      ['stale', 'invalid', 'duplicate'].includes(x.reason)) return x;
  } catch { /* Ignore malformed peer messages. */ }
  return null;
}
