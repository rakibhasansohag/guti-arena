import { describe, expect, it } from 'vitest';
import { chooseMove } from '../src/ai.ts';
import { BOARDS } from '../src/board.ts';
import { applyMove, createGame, endChain, legalMoves } from '../src/rules.ts';
import type { AiLevel, BoardId, GameState, Seat } from '../src/types.ts';

function playGame(board: BoardId, seats: Seat[], level: AiLevel): GameState {
  let s = createGame(seats, board);
  for (let ply = 0; s.winner === null; ply++) {
    if (ply > 20_000) throw new Error('game did not finish');
    const choice = chooseMove(s, level, { nodeBudget: 1500 });
    s = choice === 'end-chain' ? endChain(s) : applyMove(s, choice);
  }
  return s;
}

describe.each([
  ['cross', 45, [0, 1, 2, 3], 9, 9],
  ['field', 49, [0, 2], 21, 7],
] as const)('%s board', (id, points, seats, perSeat, empty) => {
  const board = BOARDS[id];
  const xy = Object.fromEntries(board.points.map((p) => [p.id, p]));

  it(`has ${points} unique points on straight lines with short, symmetric links`, () => {
    expect(new Set(board.points.map((p) => p.id)).size).toBe(points);
    for (const line of board.lines) {
      const [p, q] = [xy[line[0]!]!, xy[line[1]!]!];
      for (const pid of line) {
        const r = xy[pid]!;
        expect(Math.abs((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x))).toBe(0);
      }
    }
    for (const [a, list] of Object.entries(board.neighbours)) {
      expect(new Set(list).size).toBe(list.length);
      for (const b of list) {
        expect(board.neighbours[b]).toContain(a);
        expect(Math.hypot(xy[a]!.x - xy[b]!.x, xy[a]!.y - xy[b]!.y)).toBeLessThanOrEqual(
          Math.SQRT2,
        );
      }
    }
    expect(board.centre in xy).toBe(true);
  });

  it(`seats ${seats.join(', ')} with ${perSeat} pieces each and ${empty} empty points`, () => {
    expect(board.seats).toEqual(seats);
    const s = createGame([...seats], id);
    for (const seat of seats) expect(board.start[seat]).toHaveLength(perSeat);
    expect(board.points.length - Object.keys(s.pieces).length).toBe(empty);
    expect(s.pieces[board.centre]).toBeUndefined();
    expect(legalMoves(s).length).toBeGreaterThan(0);
  });

  it('turns each seat onto the next by a quarter turn', () => {
    if (seats.length !== 4) return;
    for (const p of board.start[0]) {
      const { x, y } = xy[p]!;
      const turned = board.points.find((q) => q.x === board.size - 1 - y && q.y === x)!;
      expect(board.start[1]).toContain(turned.id);
    }
  });

  it.each(['easy', 'medium'] as const)('plays a full %s AI game to the end', (level) => {
    expect(playGame(id, [...seats], level).winner).not.toBeNull();
  });
});
