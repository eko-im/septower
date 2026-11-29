// R7 (#33): ritmo da sessao (SESSION_DURATION, todos os episodios) na RACE STAFF e na PUZZLE.
// Medicao e escolha dos valores: reports/septower-r7-pacing.md.
import { beforeAll, describe, expect, it } from 'vitest';
import { EPISODES, Match, PHYSICS, initPhysics, placerCommand, type EpisodeId, type PlacerBot } from '@septower/shared';
import { SESSION_DURATION } from './kpi.js';

beforeAll(async () => { await initPhysics(); });

const S = PHYSICS.tickHz;

describe('ritmo da sessao (R7)', () => {
  /**
   * Bot de encaixe (perfeito, hard drop 0,75 s) e o piso da sessao: os bots com jeito de gente do
   * playtest:sim levaram ~1,06-1,1x mais nas rodadas sem teto. Com 12 m o piso ja era 175-185 s,
   * no topo da faixa; a sessao tem de caber com folga de 1,1x abaixo de 180 s.
   */
  it('RACE STAFF, 7 vagas, ep. 1-4: sessao do bot de encaixe <= 180 / 1,1 s', () => {
    const limit = SESSION_DURATION.seconds[1] / 1.1;
    let total = 0;
    for (const episode of Object.keys(EPISODES).map(Number) as EpisodeId[]) {
      const m = new Match({
        seed: 7, seats: Array.from({ length: 7 }, () => ({ character: null })),
        mode: 'RACE', difficulty: 'STAFF', episode, theme: 'arcane',
      });
      const bots: PlacerBot[] = m.seats.map((_, i) => ({ matchIndex: i, paceTicks: 90 }));
      while (m.winner === null && m.tick < limit * S) {
        for (const b of bots) {
          const c = placerCommand(m, b);
          if (c) m.push(b.matchIndex, c);
        }
        m.step();
      }
      expect(m.winner, `ep. ${episode} sem vencedor`).not.toBeNull();
      total += m.tick / S;
      m.free();
    }
    console.log(`RACE STAFF 7p, sessao do bot de encaixe: ${total.toFixed(1)} s (limite ${limit.toFixed(1)} s)`);
    expect(total).toBeLessThanOrEqual(limit);
  }, 240_000);

  // Com 1 vida a rodada PUZZLE acabava em ~6-10 s (a torre cai em bloco depois de ~8-10 pecas) e a
  // sessao de 4 episodios ficava em 30-55 s. A primeira perda nao elimina mais; a segunda sim.
  it('PUZZLE: a primeira perda nao elimina, a segunda elimina', () => {
    const m = new Match({
      seed: 1, seats: [{ character: null }, { character: null }],
      mode: 'PUZZLE', difficulty: 'INTERN', episode: 2, theme: 'arcane',
    });
    const s0 = m.seats[0]!;
    const drop = () => {
      for (let i = 0; i < 8; i++) {
        m.push(0, { t: 'move', dx: 1, dz: 0 });
        m.run(PHYSICS.inputCooldownTicks);
      }
      m.push(0, { t: 'hard' });
      const lost = s0.lostBlocks;
      for (let i = 0; i < 10 * S && s0.lostBlocks === lost; i++) m.step();
    };
    drop();
    expect([s0.lostBlocks, s0.eliminated, m.winner]).toEqual([1, false, null]);
    drop();
    expect([s0.lostBlocks, s0.eliminated, m.winner]).toEqual([2, true, 1]);
    m.free();
  });
});
