// R25 (issue #33): SURVIVAL Sexta 18h com 7 vagas. A sessao (ep. 1-4) passava de 180 s em 12 de 44 seeds
// (sim playtest, main 09dee64); com 3 e 5 vagas, 0 de 44. Aqui a SURVIVAL Sexta com 7 vagas tem 2 vidas, nao 3.
// Ver reports/septower-r25-survival-sexta-length.md.
// R36 (#100): a Sexta 7p volta a 1 vida, como nas outras salas (STAFF 7p tem 2: ordem STAFF > Sexta). A cauda
// de 180 s da R25 era com 3 vidas; com 1 vida e o duelo de 1 vida (R26) a sessao encurta.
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

/** SURVIVAL com 7 vagas: INTERN 5 (R35, #100: portao de perda <= 25% com 7 bots). Sexta 1 (R36; era 2, R25). */
const SEVEN: Readonly<Partial<Record<DifficultyId, number>>> = { INTERN: 5 };
/** SURVIVAL com 6 vagas: STAFF 3, Sexta 2 (R36, #100: com 1 vida o roster da Sexta 6p piorava). */
const SIX: Readonly<Partial<Record<DifficultyId, number>>> = { STAFF: 3, FRIDAY_18H: 2 };

describe('SURVIVAL com 7 vagas: vidas (R25, R35, R36)', () => {
  it('7 vagas: 5 vidas na INTERN; o resto segue as vidas por dificuldade', () => {
    for (const d of Object.keys(DIFFICULTIES) as DifficultyId[]) {
      for (const mode of MODE_IDS) {
        for (let seats = 1; seats <= 7; seats++) {
          const seat = mode === 'SURVIVAL' && seats === 7 ? SEVEN[d] : mode === 'SURVIVAL' && seats === 6 ? SIX[d] : undefined;
          const want = seat ?? BEFORE[mode][d];
          expect(matchRules(mode, d, seats).lives, `${mode}/${d}/${seats}p`).toBe(want);
          const m = new Match({ seed: 42, seats: Array.from({ length: seats }, () => ({ character: null })), mode, difficulty: d, episode: 1, theme: 'datacenter' });
          expect(m.mode.lives, `Match ${mode}/${d}/${seats}p`).toBe(want);
          expect(m.snapshot().seats[0]!.lives ?? Infinity, `vaga ${mode}/${d}/${seats}p`).toBe(want);
          m.free();
        }
      }
    }
  });

  it('SURVIVAL Sexta 18h com 7 vagas: mesmas regras de 5 vagas', () => {
    const { lives: a, ...seven } = matchRules('SURVIVAL', 'FRIDAY_18H', 7);
    const { lives: b, ...five } = matchRules('SURVIVAL', 'FRIDAY_18H', 5);
    expect([a, b]).toEqual([1, 1]);
    expect(seven).toEqual(five);
  });
});
