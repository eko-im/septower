// R25 (issue #33): SURVIVAL Sexta 18h com 7 vagas. A sessao (ep. 1-4) passava de 180 s em 12 de 44 seeds
// (sim playtest, main 09dee64); com 3 e 5 vagas, 0 de 44. Aqui a SURVIVAL Sexta com 7 vagas tem 2 vidas, nao 3.
// Ver reports/septower-r25-survival-sexta-length.md.
import { beforeAll, describe, expect, it } from 'vitest';
import { DIFFICULTIES, MODES, Match, initPhysics, matchRules, type DifficultyId, type ModeId } from '../src/index.js';

beforeAll(async () => { await initPhysics(); });

const MODE_IDS: readonly ModeId[] = ['RACE', 'SURVIVAL', 'PUZZLE'];

/** Vidas fora da SURVIVAL Sexta 7p (R35, #100: vidas por dificuldade), fixas aqui para pegar mudanca em MODES ou modeLives. */
const BEFORE: Readonly<Record<ModeId, Readonly<Record<DifficultyId, number>>>> = {
  RACE: { INTERN: Infinity, PLENO: Infinity, STAFF: Infinity, FRIDAY_18H: Infinity },
  SURVIVAL: { INTERN: 6, PLENO: 5, STAFF: 2, FRIDAY_18H: 1 },
  PUZZLE: { INTERN: 5, PLENO: 4, STAFF: 2, FRIDAY_18H: 1 },
};

/** SURVIVAL com 7 vagas: Sexta 2 (R25); INTERN 5 (R35, #100: portao de perda <= 25% com 7 bots). */
const SEVEN: Readonly<Partial<Record<DifficultyId, number>>> = { INTERN: 5, FRIDAY_18H: 2 };

describe('SURVIVAL Sexta 18h com 7 vagas: 2 vidas (R25)', () => {
  it('7 vagas: 2 vidas na SURVIVAL Sexta 18h e 5 na INTERN; o resto segue as vidas por dificuldade', () => {
    for (const d of Object.keys(DIFFICULTIES) as DifficultyId[]) {
      for (const mode of MODE_IDS) {
        for (let seats = 1; seats <= 7; seats++) {
          const want = mode === 'SURVIVAL' && seats === 7 ? (SEVEN[d] ?? BEFORE[mode][d]) : BEFORE[mode][d];
          expect(matchRules(mode, d, seats).lives, `${mode}/${d}/${seats}p`).toBe(want);
          const m = new Match({ seed: 42, seats: Array.from({ length: seats }, () => ({ character: null })), mode, difficulty: d, episode: 1, theme: 'vek' });
          expect(m.mode.lives, `Match ${mode}/${d}/${seats}p`).toBe(want);
          expect(m.snapshot().seats[0]!.lives ?? Infinity, `vaga ${mode}/${d}/${seats}p`).toBe(want);
          m.free();
        }
      }
    }
  });

  it('SURVIVAL Sexta 18h com 7 vagas: so as vidas mudam', () => {
    const { lives: a, ...seven } = matchRules('SURVIVAL', 'FRIDAY_18H', 7);
    const { lives: b, ...five } = matchRules('SURVIVAL', 'FRIDAY_18H', 5);
    expect([a, b]).toEqual([2, 1]);
    expect(seven).toEqual(five);
  });
});
