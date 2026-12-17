// R35 (#100, #79): curva de dificuldade da SURVIVAL e da PUZZLE pelo tempo ate a 1a eliminacao do novato.
// Sim-playtest 3 vagas, 24 seeds x ep. 1-4 (96 partidas por celula), novato = 1 de 3 vagas, pareado com a main:
//   SURVIVAL  vidas 6/5/2/1 -> 16,5 / 14,9 / 13,3 / 10,3 s (main 3/3/3/3: 12,6 / 12,0 / 16,1 / 16,1 s), --seed-base=0
//   PUZZLE    vidas 5/4/2/1 -> 15,3 / 13,8 / 12,9 / 10,8 s (main 3/2/2/2: 12,3 / 10,4 / 12,9 / 13,7 s), --seed-base=0
// (INTERN / PLENO / STAFF / Sexta 18h). O 3D dura mais por vida que o 2.5D, entao a ordem so sai com vidas
// estritamente decrescentes: SURVIVAL 5/4/2/1 deu PLENO 13,4 s contra STAFF 13,3 s (PLENO na frente em 11 de 24 seeds).
// SURVIVAL com 7 vagas fica fora: a INTERN tem 5 vidas ali (portao de perda <= 25% com 7 bots), como a PLENO.
// R36: a Sexta 7p passa de 2 para 1 vida (STAFF 2 > Sexta 1); com 6 vagas STAFF 3 e Sexta 2 (roster da Sexta 6p).
// O sim e lento demais para CI; o teste guarda a ordem medida. Ver reports/septower-100-79-balance.md.
import { describe, expect, it } from 'vitest';
import { matchRules } from '../src/index.js';
const ORDER = ['INTERN', 'PLENO', 'STAFF', 'FRIDAY_18H'];
const SEATS = { SURVIVAL: [3, 4, 5, 6], PUZZLE: [3, 4, 5, 6, 7] };
describe('SURVIVAL e PUZZLE: mais dificil = menos vidas (R35, #100)', () => {
    for (const mode of ['SURVIVAL', 'PUZZLE']) {
        for (const seats of SEATS[mode]) {
            it(`${mode} ${seats} vagas: vidas estritamente decrescentes INTERN > PLENO > STAFF > Sexta`, () => {
                const lives = ORDER.map((d) => matchRules(mode, d, seats).lives);
                for (let i = 1; i < lives.length; i++)
                    expect(lives[i], `${mode} ${ORDER[i]} < ${ORDER[i - 1]}`).toBeLessThan(lives[i - 1]);
            });
        }
    }
    it('valores medidos', () => {
        expect(ORDER.map((d) => matchRules('SURVIVAL', d, 3).lives)).toEqual([6, 5, 2, 1]);
        expect(ORDER.map((d) => matchRules('PUZZLE', d, 3).lives)).toEqual([5, 4, 2, 1]);
        expect(ORDER.map((d) => matchRules('SURVIVAL', d, 6).lives)).toEqual([6, 5, 3, 2]);
        expect(ORDER.map((d) => matchRules('SURVIVAL', d, 7).lives)).toEqual([5, 5, 2, 1]);
    });
});
