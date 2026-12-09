// R14 (issue #33): meta da RACE STAFF. Com 9 m e a recarga de 3 s (R13) a sessao RACE STAFF 3p (ep. 1-4, seed 2)
// do sim playtest dava 203 s, acima dos 60-180 s. Com 8 m: 6/6 sessoes na faixa nas seeds da R13 e magia >= 2/jogador.
// Ver reports/septower-r14-race-tuning.md. O sim (bots que erram) e lento demais para CI; o teste guarda o valor medido.
import { describe, expect, it } from 'vitest';
import { DIFFICULTIES, MODES, matchRules, type DifficultyId } from '../src/index.js';

describe('RACE STAFF: meta 8 m (R14)', () => {
  it('meta da RACE STAFF e 8 m; a magia do STAFF e as outras dificuldades nao mudam', () => {
    const r = matchRules('RACE', 'STAFF');
    expect(r.goalHeight).toBe(8);
    expect([r.startCharges, r.chargePerLand, r.magicCooldownSeconds]).toEqual([1, 1, 3]);
    const want: Record<DifficultyId, number> = { INTERN: 7, PLENO: 9, STAFF: 8, FRIDAY_18H: 10 } // R37 (#79): INTERN 7 m, PLENO 9 m;
    for (const d of Object.keys(DIFFICULTIES) as DifficultyId[]) expect(matchRules('RACE', d).goalHeight, d).toBe(want[d]);
    expect(MODES.RACE.goalHeight).toBe(12);
    expect(matchRules('SURVIVAL', 'STAFF')).toEqual({ ...MODES.SURVIVAL, lives: 2 }); // R35 (#100)
    expect(matchRules('PUZZLE', 'STAFF')).toBe(MODES.PUZZLE);
  });
});
