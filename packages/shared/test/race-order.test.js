// R37 (#79, #100): RACE por dificuldade. Sim-playtest 3 vagas, 24 seeds x ep. 1-4 (96 partidas por celula), novato
// = 1 de 3 vagas, perda = blocos perdidos / pecas do novato, pareado com a main (b343517) na mesma --seed-base:
//   main      INTERN 24,8 / PLENO 35,7 / STAFF 20,4 / Sexta 36,8%  (STAFF > PLENO em 6/24 seeds)
//   R37       INTERN 11,6 / PLENO 22,6 / STAFF 31,2 / Sexta 42,3%  (--seed-base=0; pares 16, 16 e 18 de 24 seeds)
//             INTERN 14,9 / PLENO 21,5 / STAFF 34,4 / Sexta 40,7%  (--seed-base=1; pares 16, 20 e 16 de 24 seeds)
// Knobs, so na RACE: meta INTERN 12 -> 7 m e PLENO 12 -> 9 m; queda STAFF 1,1 -> 1,6 e Sexta 1,3 -> 1,56 (R38: campo
// raceFallSpeedMul da dificuldade, lido por sim.ts so na RACE; SURVIVAL e PUZZLE seguem com a queda da dificuldade).
// R38: magia da RACE INTERN 4/8 de carga por pouso (race-magic.test: 1,88 -> 2,18 magias por jogador) e, so na RACE
// INTERN, Ciro sem o +0,25 s na chegada e Zeno sem o pulo ao levar magia (winrate.test). Ver reports/septower-race-r6.md. #79 (novato INTERN RACE perda <= 25%
// em >= 80% de 108 partidas, 3/5/7 vagas x ep. 1-4 x 9 seeds): main 59/108; meta 9 m 82/108 (76%), 8 m 92/108, 7 m 98/108 (--seed-base=1: 91/108).
// Com 8 m o INTERN empatava com o PLENO na --seed-base=1 (13/24 seeds).
// A queda mais lenta no INTERN nao ajuda (0,6: 60/108; 0,4: 61/108): o erro do novato (25% das pecas) cai da torre
// em qualquer velocidade; torre mais baixa cai menos. O sim e lento demais para CI; o teste guarda os valores medidos.
// Ver reports/septower-race-r6.md.
import { beforeAll, describe, expect, it } from 'vitest';
import { DIFFICULTIES, MODES, Match, ROSTER, initPhysics, matchRules, resolveModifiers, } from '../src/index.js';
beforeAll(async () => { await initPhysics(); });
const ORDER = ['INTERN', 'PLENO', 'STAFF', 'FRIDAY_18H'];
const fall = (mode, difficulty, character) => {
    const m = new Match({ seed: 42, seats: [{ character }], mode, difficulty, episode: 1, theme: 'datacenter' });
    const v = m.fallSpeed(m.seats[0]);
    m.free();
    return v;
};
describe('RACE: INTERN < PLENO < STAFF < Sexta 18h (R37, #100)', () => {
    it('meta da RACE: INTERN 7 m, PLENO 9 m, STAFF 8 m, Sexta 10 m', () => {
        expect(ORDER.map((d) => matchRules('RACE', d).goalHeight)).toEqual([7, 9, 8, 10]);
        // 2.5D: torre do INTERN mais baixa que a do PLENO.
        expect(matchRules('RACE', 'INTERN').goalHeight).toBeLessThan(matchRules('RACE', 'PLENO').goalHeight);
        expect(MODES.RACE.goalHeight).toBe(12);
    });
    it('queda da RACE por dificuldade (personagem sem deficit de queda): 0,8 / 1 / 1,6 / 1,56', () => {
        const base = fall('RACE', 'INTERN', 'zeno') / 0.8;
        const rel = ORDER.map((d) => +(fall('RACE', d, 'zeno') / base).toFixed(3));
        expect(rel).toEqual([0.8, 1, 1.6, 1.56]);
        // 2.5D: PLENO mais rapido que INTERN; 3D: STAFF e Sexta acima dos dois.
        expect(rel[1]).toBeGreaterThan(rel[0]);
        expect(Math.min(rel[2], rel[3])).toBeGreaterThan(rel[1]);
    });
    it('o deficit de queda do personagem continua valendo na RACE', () => {
        for (const d of ORDER) {
            for (const c of ROSTER) {
                const want = fall('RACE', d, 'zeno') * resolveModifiers(c.id).fallSpeedMul;
                expect(fall('RACE', d, c.id), `${d}/${c.id}`).toBeCloseTo(want, 9);
            }
        }
    });
    it('SURVIVAL e PUZZLE seguem com a queda da dificuldade', () => {
        const base = fall('RACE', 'INTERN', 'zeno') / 0.8;
        for (const mode of ['SURVIVAL', 'PUZZLE']) {
            for (const d of ORDER)
                expect(fall(mode, d, 'zeno') / base, `${mode}/${d}`).toBeCloseTo(DIFFICULTIES[d].fallSpeedMul, 9);
        }
        expect(ORDER.map((d) => DIFFICULTIES[d].fallSpeedMul)).toEqual([0.8, 1, 1.1, 1.3]);
    });
});
describe('RACE INTERN: magia e personagens (R38, #33)', () => {
    it('1 pouso = 4/8 de carga na RACE INTERN; PLENO segue com MODES.RACE (3)', () => {
        expect(matchRules('RACE', 'INTERN').chargePerLand).toBe(4);
        expect(matchRules('RACE', 'PLENO').chargePerLand).toBe(MODES.RACE.chargePerLand);
        expect(MODES.RACE.chargePerLand).toBe(3);
    });
    it('Ciro sem +0,25 s na chegada e Zeno sem pulo, so na RACE INTERN', () => {
        expect(DIFFICULTIES.INTERN.raceCharacterMods).toEqual({ ciro: { finishHoldExtraSeconds: 0 }, zeno: { layoutShift: 0 } });
        expect(resolveModifiers('ciro').finishHoldExtraSeconds).toBe(0.25);
        expect(resolveModifiers('zeno').layoutShift).toBe(0.5);
    });
});
describe('#79: novato INTERN RACE perde <= 25% em >= 80% das partidas (R37)', () => {
    it('meta da RACE INTERN no maximo 8 m (12 m: 59/108; 9 m: 82/108 = 76%; 8 m: 92/108; 7 m: 98/108)', () => {
        expect(matchRules('RACE', 'INTERN').goalHeight).toBeLessThanOrEqual(8);
        expect(DIFFICULTIES.INTERN.raceGoalHeight).toBe(7);
    });
});
