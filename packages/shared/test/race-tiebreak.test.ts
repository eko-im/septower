// R4: empate no mesmo tick na RACE nao pode ir para a vaga de menor indice.
import { beforeAll, describe, expect, it } from 'vitest';
import { Match, PHYSICS, initPhysics, placerCommand, type PlacerBot, type SeatState } from '../src/index.js';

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

/** Seeds (1..12) em que as duas vagas cruzam no mesmo tick sem mexer em nada; preparado antes de cada teste. */
let ties: number[] = [];
beforeAll(() => {
  ties = Array.from({ length: 12 }, (_, i) => i + 1).filter((seed) => race(seed, null).finished.length === 2);
}, 240_000);

type TieBreak = { raceTieBreak(finishing: SeatState[]): SeatState };

describe('RACE: desempate no mesmo tick (r4)', () => {
  it('o caso existe: em parte das seeds as duas vagas cruzam no mesmo tick', () => {
    expect(ties.length).toBeGreaterThanOrEqual(3);
  });

  it('altura manda primeiro, mesmo quando o mais alto perdeu mais blocos; troque o indice e acompanha', () => {
    for (const tall of [0, 1]) {
      const m = new Match({ seed: 1, seats: [{ character: null }, { character: null }], mode: 'RACE', difficulty: 'INTERN', episode: 1, theme: 'arcane' });
      m.seats[tall]!.lostBlocks = 5;
      m.towerHeight = (s) => (s.index === tall ? 12.5 : 12);
      expect((m as unknown as TieBreak).raceTieBreak([...m.seats]).index).toBe(tall);
      m.free();
    }
  });

  it('mesma altura: quem perdeu menos blocos vence; troque o indice e o vencedor acompanha', () => {
    expect(ties.length).toBeGreaterThan(0);
    const seed = ties[0]!;
    expect(race(seed, 0).winner).toBe(1);
    expect(race(seed, 1).winner).toBe(0);
  }, 60_000);

  it('empate total: sorteio pela seed, deterministico, e a vaga 1 tambem vence', () => {
    expect(ties.length).toBeGreaterThan(0);
    const winners = ties.map((seed) => race(seed, null).winner);
    expect(winners).toContain(1);
    expect(race(ties[0]!, null).winner).toBe(winners[0]);
  }, 240_000);
});
