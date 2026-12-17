// R30 (issue #33): Ivo na SURVIVAL Sexta 18h com 6 vagas. Com o tremor de 2 s do encaixe torto ele vencia 0,17x a
// media (1920 partidas, 6 bots do servidor, seeds 5000-6919); sem o tremor, 0,74x (480). Ali o tremor e 0 s.
// So ali: outras vagas, modos e dificuldades seguem com 2 s, e os outros personagens nao mudam.
// Ver reports/septower-r30-survival-sexta-6p-spread.md.
import { beforeAll, describe, expect, it } from 'vitest';
import { DIFFICULTIES, MODES, Match, ROSTER, initPhysics, resolveModifiers, } from '../src/index.js';
beforeAll(async () => { await initPhysics(); });
const mods = (mode, difficulty, seats, character = 'ivo') => {
    const cast = [character, ...ROSTER.filter((r) => r.id !== character).map((r) => r.id)].slice(0, seats);
    const m = new Match({ seed: 42, seats: cast.map((c) => ({ character: c })), mode, difficulty, episode: 1, theme: 'datacenter' });
    const v = m.seats[0].mods;
    m.free();
    return v;
};
describe('Ivo: tremor na SURVIVAL Sexta 6 vagas (R30)', () => {
    // R32: ali a folga do encaixe e 0,1 m (roster 0,05); 0,44x -> 0,60x (480 partidas).
    it('SURVIVAL Sexta 6 vagas: tremor 0 s, folga 0,1 m, resto do snap igual ao roster', () => {
        const g = mods('SURVIVAL', 'FRIDAY_18H', 6).gridSnap;
        expect(g.tremorSeconds).toBe(0);
        expect(g.tolerance).toBe(0.1);
        expect({ ...g, tremorSeconds: 2, tolerance: 0.05 }).toEqual(resolveModifiers('ivo').gridSnap);
    });
    it('outras vagas, modos e dificuldades: tremor do roster (2 s)', () => {
        for (const d of Object.keys(DIFFICULTIES)) {
            for (const mode of Object.keys(MODES)) {
                for (const seats of [1, 3, 5, 6, 7]) {
                    if (mode === 'SURVIVAL' && d === 'FRIDAY_18H' && seats === 6)
                        continue;
                    expect(mods(mode, d, seats).gridSnap, `${mode}/${d}/${seats}`).toEqual(resolveModifiers('ivo').gridSnap);
                }
            }
        }
    });
    it('SURVIVAL Sexta 6 vagas: os outros personagens seguem com o roster', () => {
        for (const c of ROSTER) {
            if (c.id === 'ivo' || c.id === 'zeno' || c.id === 'jonas' || c.id === 'yara')
                continue; // R31/R33/R34: ver zeno-/jonas-survival-sexta-6p.test.ts
            expect(mods('SURVIVAL', 'FRIDAY_18H', 6, c.id), c.id).toEqual(resolveModifiers(c.id));
        }
    });
});
