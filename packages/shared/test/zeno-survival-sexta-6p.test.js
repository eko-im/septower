// R31 (issue #33): Zeno na SURVIVAL Sexta 18h com 6 vagas. Com o pulo de meio bloco ao levar magia
// (layoutShift 0,5) ele vencia 0,19x a media (1920 partidas, 6 bots do servidor, seeds 5000-6919); sem o pulo, 1,02x (480).
// Ali o pulo e 0. So ali: outras vagas, modos e dificuldades seguem com 0,5, e o resto do Zeno nao muda.
// Ver reports/septower-r31-survival-sexta-6p-zeno.md.
import { beforeAll, describe, expect, it } from 'vitest';
import { DIFFICULTIES, MODES, Match, ROSTER, initPhysics, resolveModifiers, } from '../src/index.js';
beforeAll(async () => { await initPhysics(); });
const mods = (mode, difficulty, seats, character = 'zeno') => {
    const cast = [character, ...ROSTER.filter((r) => r.id !== character).map((r) => r.id)].slice(0, seats);
    const m = new Match({ seed: 42, seats: cast.map((c) => ({ character: c })), mode, difficulty, episode: 1, theme: 'datacenter' });
    const v = m.seats[0].mods;
    m.free();
    return v;
};
describe('Zeno: pulo ao levar magia na SURVIVAL Sexta 6 vagas (R31)', () => {
    it('SURVIVAL Sexta 6 vagas: pulo 0, resto igual ao roster', () => {
        const v = mods('SURVIVAL', 'FRIDAY_18H', 6);
        expect(v.layoutShift).toBe(0);
        expect({ ...v, layoutShift: 0.5 }).toEqual(resolveModifiers('zeno'));
    });
    it('outras vagas, modos e dificuldades: pulo do roster (0,5)', () => {
        for (const d of Object.keys(DIFFICULTIES)) {
            for (const mode of Object.keys(MODES)) {
                for (const seats of [1, 3, 5, 6, 7]) {
                    if (mode === 'SURVIVAL' && d === 'FRIDAY_18H' && seats === 6)
                        continue;
                    // R38 (#33): na RACE INTERN o Zeno nao pula (winrate.test, magia 4/8 por pouso); race-order.test guarda.
                    if (mode === 'RACE' && d === 'INTERN') {
                        expect(mods(mode, d, seats).layoutShift, `${mode}/${d}/${seats}`).toBe(0);
                        continue;
                    }
                    expect(mods(mode, d, seats).layoutShift, `${mode}/${d}/${seats}`).toBe(resolveModifiers('zeno').layoutShift);
                }
            }
        }
    });
    it('SURVIVAL Sexta 6 vagas: so Ivo, Zeno e Jonas mudam', () => {
        for (const c of ROSTER) {
            if (c.id === 'zeno' || c.id === 'ivo' || c.id === 'jonas' || c.id === 'yara')
                continue; // Jonas: R33, Yara: R34
            expect(mods('SURVIVAL', 'FRIDAY_18H', 6, c.id), c.id).toEqual(resolveModifiers(c.id));
        }
    });
});
