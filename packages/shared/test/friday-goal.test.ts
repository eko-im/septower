// R13 (issue #33): meta da RACE Sexta 18h. Com 12 m as torres subiam a 9-11 m e desabavam; no sim playtest
// (3/5/7p, ep. 1-4, seeds 1-6) a perda era 28,8% e 1 de 72 partidas ia ao teto de 180 s.
// Com 10 m: 72/72 fecham, perda 21,8%, magia 2,14/jogador. Ver reports/septower-r13-race-sexta-goal.md.
// O bot do servidor (botTurn) fecha 12 m nas 12 corridas de teste; so os bots do sim (gente) mostram a cauda,
// por isso o teste guarda o valor medido, nao uma corrida.
import { describe, expect, it } from 'vitest';
import { DIFFICULTIES, MODES, matchRules, type DifficultyId, type ModeId } from '../src/index.js';

describe('RACE Sexta 18h: meta 10 m (R13)', () => {
  it('meta da Sexta e 10 m; os outros modos e dificuldades nao mudam', () => {
    expect(matchRules('RACE', 'FRIDAY_18H').goalHeight).toBe(10);
    expect(MODES.RACE.goalHeight).toBe(12);
    for (const d of Object.keys(DIFFICULTIES) as DifficultyId[]) {
      for (const mode of Object.keys(MODES) as ModeId[]) {
        if (mode === 'RACE' && d === 'FRIDAY_18H') continue;
        const want = mode === 'RACE' ? ({ INTERN: 7, PLENO: 9, STAFF: 8 } as Record<string, number>)[d]! : Infinity; // R37 (#79)
        expect(matchRules(mode, d).goalHeight, `${mode}/${d}`).toBe(want);
      }
    }
  });
});
