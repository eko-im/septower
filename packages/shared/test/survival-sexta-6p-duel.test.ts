// R28 (issue #33): SURVIVAL Sexta 18h com 6 vagas tinha 3 vidas e nenhum duelo final. A sessao (ep. 1-4) passava
// de 180 s em 14 de 60 seeds (sim playtest, main 15c3574); 3/5/7p: 0 de 26. Agora o duelo final de 7p (R26) vale
// tambem com 6 vagas: quando sobram 2 torres, no maximo 1 vida e queda 1,5x. As vidas de 6 vagas NAO mudam (3).
// Ver reports/septower-r28-survival-sexta-6p-duel.md.
import { beforeAll, describe, expect, it } from 'vitest';
import { Match, initPhysics, matchRules } from '../src/index.js';

beforeAll(async () => { await initPhysics(); });

function match(seats: number): Match {
  return new Match({ seed: 7, seats: Array.from({ length: seats }, () => ({ character: null })), mode: 'SURVIVAL', difficulty: 'FRIDAY_18H', episode: 3, theme: 'vek' });
}

describe('SURVIVAL Sexta 18h com 6 vagas: duelo final (R28)', () => {
  it('vidas: 6 vagas segue com as vidas do modo; so 7 vagas tem 2', () => {
    // R35 (#100): a SURVIVAL Sexta tem 1 vida (modeLives); so 7 vagas tem 2 (R25).
    expect(matchRules('SURVIVAL', 'FRIDAY_18H', 5).lives).toBe(1);
    expect(matchRules('SURVIVAL', 'FRIDAY_18H', 6).lives).toBe(1);
    expect(matchRules('SURVIVAL', 'FRIDAY_18H', 7).lives).toBe(2);
  });

  for (const [seats, lives, duel] of [[5, 1, false], [6, 1, true], [7, 2, true]] as const) {
    it(`${seats} vagas: ${lives} vidas, duelo ${duel ? 'sim' : 'nao'}`, () => {
      const m = match(seats);
      expect(m.seats[0]!.lives).toBe(lives);
      const fall = m.fallSpeed(m.seats[0]!);
      for (let i = seats - 1; i >= 3; i--) m.forfeit(i);
      expect(m.seats[0]!.lives).toBe(lives);
      m.forfeit(2);
      expect(m.seats[0]!.lives).toBe(duel ? 1 : lives);
      expect(m.fallSpeed(m.seats[0]!)).toBeCloseTo(duel ? fall * 1.5 : fall, 9);
      m.forfeit(1);
      m.step();
      expect(m.winner).toBe(0);
      m.free();
    });
  }
});
