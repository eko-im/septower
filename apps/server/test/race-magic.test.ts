// Auditoria r4: a corrida dura ~13 s e cada jogador lancava ~1 magia (recarga de 20 s).
// Guarda: com a economia de MODES.RACE, os bots do servidor lancam >= 2 magias por jogador por corrida.
import { describe, expect, it } from 'vitest';
import { Match, Rng, ROSTER, PHYSICS, initPhysics, type CharacterId, type DifficultyId, type EpisodeId } from '@septower/shared';
import { botTurn, type Bot } from '../src/room.js';

const ids = ROSTER.map((r) => r.id) as CharacterId[];
const SEEDS = 12; // rodizio: os 12 personagens aparecem por igual

describe('RACE: magia conta na corrida', () => {
  it.each([['INTERN', 1], ['PLENO', 2]] as [DifficultyId, EpisodeId][])('%s ep. %s, 7 bots, %#: >= 2 magias por jogador; ninguem sem magia', async (difficulty, episode) => {
    await initPhysics();
    let casts = 0;
    let seats = 0;
    let zero = 0;
    for (let k = 0; k < SEEDS; k++) {
      const seed = 5000 + k;
      const cast = Array.from({ length: 7 }, (_, i) => ids[(k * 7 + i) % ids.length]!);
      const m = new Match({ seed, seats: cast.map((character) => ({ character })), mode: 'RACE', difficulty, episode, theme: 'vek' });
      const bots: Bot[] = cast.map((_, i) => ({ matchIndex: i, paceTicks: 90, rng: new Rng(seed * 31 + i) }));
      while (m.winner === null && m.tick < 180 * PHYSICS.tickHz) {
        for (const b of bots) for (const c of botTurn(m, b)) m.push(b.matchIndex, c);
        m.step();
        if (m.tick % 4 === 0) m.snapshot();
      }
      expect(m.winner).not.toBeNull();
      for (const s of m.seats) { casts += s.casts; seats++; if (s.casts === 0) zero++; }
      m.free();
    }
    console.log(`${difficulty} ep${episode}: magias por jogador ${(casts / seats).toFixed(2)}, sem magia ${zero}/${seats}`);
    expect(casts / seats).toBeGreaterThanOrEqual(2);
    expect(zero).toBe(0);
  }, 180_000);
});
