// R4: empate no mesmo tick na RACE nao pode ir para a vaga de menor indice.
import { beforeAll, describe, expect, it } from 'vitest';
import { Match, PHYSICS, initPhysics, placerCommand, type PlacerBot } from '../src/index.js';

beforeAll(async () => { await initPhysics(); });

/** Duas vagas iguais (mesma seed, mesmo bot): as torres crescem igual e cruzam no mesmo tick. */
function race(seed: number, lostOn: number | null): { winner: number | null; finished: number[] } {
  const m = new Match({ seed, seats: [{ character: null }, { character: null }], mode: 'RACE', difficulty: 'INTERN', episode: 1, theme: 'arcane' });
  if (lostOn !== null) m.seats[lostOn]!.lostBlocks = 5;
  const bots: PlacerBot[] = [0, 1].map((i) => ({ matchIndex: i, paceTicks: 90 }));
  while (m.winner === null && m.tick < 40 * PHYSICS.tickHz) {
    for (const b of bots) {
      const c = placerCommand(m, b);
      if (c) m.push(b.matchIndex, c);
    }
    m.step();
  }
  const out = { winner: m.winner, finished: m.seats.filter((s) => s.finished).map((s) => s.index) };
  m.free();
  return out;
}

/** Seeds em que as duas vagas cruzam no mesmo tick (sem mexer em nada). */
let ties: number[] = [];

describe('RACE: desempate no mesmo tick (r4)', () => {
  it('o caso existe: em parte das seeds as duas vagas cruzam no mesmo tick', () => {
    ties = Array.from({ length: 12 }, (_, i) => i + 1).filter((seed) => race(seed, null).finished.length === 2);
    expect(ties.length).toBeGreaterThanOrEqual(3);
  }, 240_000);

  it('quem perdeu menos blocos vence; troque o indice e o vencedor acompanha', () => {
    const seed = ties[0]!;
    expect(race(seed, 0).winner).toBe(1);
    expect(race(seed, 1).winner).toBe(0);
  }, 60_000);

  it('empate total: sorteio pela seed, deterministico, e a vaga 1 tambem vence', () => {
    const winners = ties.map((seed) => race(seed, null).winner);
    expect(winners).toContain(1);
    expect(race(ties[0]!, null).winner).toBe(winners[0]);
  }, 240_000);
});
