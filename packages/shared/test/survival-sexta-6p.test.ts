// R27 (issue #33): SURVIVAL Sexta 18h com 6 vagas seguia com 3 vidas e sem duelo final. A sessao (ep. 1-4) passava
// de 180 s em 14 de 60 seeds (sim playtest, main 15c3574); 3/5/7p: 0 de 26. Agora 6 vagas usa as regras de 7p:
// 2 vidas e, quando sobram 2 torres, no maximo 1 vida e queda 1,5x. 5 vagas ou menos: nada muda.
// Ver reports/septower-r27-survival-sexta-6p.md.
import { beforeAll, describe, expect, it } from 'vitest';
import { MODES, Match, SURVIVAL_LONG_ROOM_SEATS, initPhysics, matchRules } from '../src/index.js';

beforeAll(async () => { await initPhysics(); });

function match(seats: number): Match {
  return new Match({ seed: 7, seats: Array.from({ length: seats }, () => ({ character: null })), mode: 'SURVIVAL', difficulty: 'FRIDAY_18H', episode: 3, theme: 'vek' });
}

describe('SURVIVAL Sexta 18h com 6 vagas (R27)', () => {
  it('a regra comeca em 6 vagas', () => {
    expect(SURVIVAL_LONG_ROOM_SEATS).toBe(6);
    expect(matchRules('SURVIVAL', 'FRIDAY_18H', 5).lives).toBe(MODES.SURVIVAL.lives);
    expect(matchRules('SURVIVAL', 'FRIDAY_18H', 6).lives).toBe(2);
    expect(matchRules('SURVIVAL', 'FRIDAY_18H', 7).lives).toBe(2);
  });

  for (const [seats, lives, duel] of [[5, 3, false], [6, 2, true], [7, 2, true]] as const) {
    it(`${seats} vagas: ${lives} vidas, duelo ${duel ? 'sim' : 'nao'}`, () => {
      const m = match(seats);
      expect(m.seats[0]!.lives).toBe(lives);
      const fall = m.fallSpeed(m.seats[0]!);
      for (let i = seats - 1; i >= 2; i--) m.forfeit(i);
      expect(m.seats[0]!.lives).toBe(duel ? 1 : lives);
      expect(m.fallSpeed(m.seats[0]!)).toBeCloseTo(duel ? fall * 1.5 : fall, 9);
      m.forfeit(1);
      m.step();
      expect(m.winner).toBe(0);
      m.free();
    });
  }
});
