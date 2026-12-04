import { describe, expect, it } from 'vitest';
import { chiefInDanger, chooseMove } from '../src/ai.ts';
import { BOARDS } from '../src/board.ts';
import { applyMove, chiefStarts, createGame, endChain } from '../src/rules.ts';
import type { AiLevel, BoardId, GameState, Seat } from '../src/types.ts';

const quick = (pieces: GameState['pieces'], chiefs: GameState['chiefs']): GameState => ({
  board: 'quick',
  seats: [0, 2],
  pieces,
  turn: 0,
  chainFrom: null,
  quietRounds: 0,
  winner: null,
  chiefs,
});

describe('chief mode', () => {
  it('gives every seat one chief on its own start point, and none without the option', () => {
    for (const [board, seats] of [
      ['four', [0, 1, 2, 3]],
      ['three', [0, 1, 2]],
      ['classic', [0, 2]],
      ['cross', [0, 1, 2, 3]],
      ['lau', [0, 2]],
    ] as [BoardId, Seat[]][]) {
      const s = createGame(seats, board, { chief: true });
      for (const seat of seats) {
        const chief = s.chiefs?.[seat];
        expect(chief).toBeDefined();
        expect(s.pieces[chief!]).toBe(seat);
      }
      expect(createGame(seats, board).chiefs).toBeUndefined();
    }
    expect(createGame([0, 2], 'bagh', { chief: true }).chiefs).toBeUndefined();
  });

  it('places the chiefs symmetrically on the four-colour board', () => {
    const chiefs = chiefStarts(BOARDS.four, [0, 1, 2, 3]);
    expect(chiefs[0]).toBe('t-n-b-1');
    expect(chiefs[2]).toBe('t-s-b-1');
  });

  it('moves the chief with its piece', () => {
    const s = quick({ 'g-0-0': 0, 'g-4-4': 2 }, { 0: 'g-0-0', 2: 'g-4-4' });
    const next = applyMove(s, { from: 'g-0-0', to: 'g-0-1' });
    expect(next.chiefs?.[0]).toBe('g-0-1');
    expect(next.chiefs?.[2]).toBe('g-4-4');
  });

  it('takes the whole army when the chief falls, and ends a two-player game', () => {
    const s = quick({ 'g-2-0': 0, 'g-2-1': 2, 'g-4-4': 2, 'g-4-3': 2 }, { 0: 'g-2-0', 2: 'g-2-1' });
    const next = applyMove(s, { from: 'g-2-0', to: 'g-2-2' });
    expect(Object.values(next.pieces)).toEqual([0]);
    expect(next.winner).toBe(0);
    expect(next.chiefs?.[2]).toBeUndefined();
  });

  it('an ordinary capture leaves the rest of the army', () => {
    const s = quick({ 'g-2-0': 0, 'g-2-1': 2, 'g-4-4': 2 }, { 0: 'g-2-0', 2: 'g-4-4' });
    const next = applyMove(s, { from: 'g-2-0', to: 'g-2-2' });
    expect(next.pieces['g-4-4']).toBe(2);
    expect(next.winner).toBeNull();
  });

  it('the AI takes an open chief and sees its own chief in danger', () => {
    const s = quick(
      { 'g-2-0': 0, 'g-2-1': 2, 'g-0-4': 0, 'g-1-4': 2, 'g-4-0': 2 },
      { 0: 'g-0-4', 2: 'g-2-1' },
    );
    for (const level of ['easy', 'medium', 'hard'] as AiLevel[]) {
      expect(chooseMove(s, level)).toEqual({ from: 'g-2-0', to: 'g-2-2' });
    }
    expect(chiefInDanger({ ...s, turn: 2 }, 0)).toBe(false);
    expect(chiefInDanger(quick({ 'g-0-4': 0, 'g-1-4': 2 }, { 0: 'g-0-4' }), 0)).toBe(false);
    expect(chiefInDanger(quick({ 'g-1-4': 0, 'g-2-4': 2 }, { 0: 'g-1-4' }), 0)).toBe(true);
  });

  it.each(['four', 'classic', 'cross'] as BoardId[])('plays a full medium AI game on %s', (b) => {
    let s = createGame(BOARDS[b].seats, b, { chief: true });
    for (let ply = 0; s.winner === null; ply++) {
      if (ply > 20_000) throw new Error('game did not finish');
      const c = chooseMove(s, 'medium');
      s = c === 'end-chain' ? endChain(s) : applyMove(s, c);
    }
    expect(s.winner).not.toBeNull();
  });
});
