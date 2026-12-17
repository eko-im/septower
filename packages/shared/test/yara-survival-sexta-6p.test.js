// R34 (issue #33): com o cabo do Jonas desligado (R33), a Yara na SURVIVAL Sexta 18h com 6 vagas vencia 1,77x a media
// (1920 partidas, 6 bots do servidor, seeds 5000-6919). Causa: a light (1 escudo). Ali a light nao da escudo
// (gasta a carga). So ali: outras vagas, modos e dificuldades seguem com o escudo.
// Ver reports/septower-r34-survival-sexta-6p-yara-jonas.md.
import { beforeAll, describe, expect, it } from 'vitest';
import { DIFFICULTIES, MODES, Match, ROSTER, initPhysics, resolveModifiers, } from '../src/index.js';
beforeAll(async () => { await initPhysics(); });
const mods = (mode, difficulty, seats, character = 'yara') => {
    const cast = [character, ...ROSTER.filter((r) => r.id !== character).map((r) => r.id)].slice(0, seats);
    const m = new Match({ seed: 42, seats: cast.map((c) => ({ character: c })), mode, difficulty, episode: 1, theme: 'datacenter' });
    const v = m.seats[0].mods;
    m.free();
    return v;
};
/** Yara (vaga 0) lanca a light. Devolve os escudos dela depois. */
const shieldsAfterLight = (mode, seats) => {
    const m = new Match({
        seed: 42, seats: ['yara', ...Array(seats - 1).fill(null)].map((character) => ({ character })),
        mode, difficulty: 'FRIDAY_18H', episode: 2, theme: 'datacenter',
    });
    const s = m.seats[0];
    m.step();
    expect(s.shields).toBe(0);
    s.charge = 1;
    m.push(0, { t: 'magic', side: 'light' });
    m.step();
    expect(s.charge).toBe(0);
    const n = s.shields;
    m.free();
    return n;
};
describe('Yara: light (escudo) na SURVIVAL Sexta 6 vagas (R34)', () => {
    it('SURVIVAL Sexta 6 vagas: light nao da escudo, resto igual ao roster', () => {
        const v = mods('SURVIVAL', 'FRIDAY_18H', 6);
        expect(v.selfShield).toBe(false);
        expect({ ...v, selfShield: true }).toEqual(resolveModifiers('yara'));
        expect(shieldsAfterLight('SURVIVAL', 6)).toBe(0);
    });
    it('outras vagas e modos na Sexta: a light da 1 escudo', () => {
        expect(shieldsAfterLight('SURVIVAL', 5)).toBe(1);
        expect(shieldsAfterLight('SURVIVAL', 7)).toBe(1);
        expect(shieldsAfterLight('RACE', 6)).toBe(1);
    });
    it('outras vagas, modos e dificuldades: escudo do roster', () => {
        for (const d of Object.keys(DIFFICULTIES)) {
            for (const mode of Object.keys(MODES)) {
                for (const seats of [1, 3, 5, 6, 7]) {
                    if (mode === 'SURVIVAL' && d === 'FRIDAY_18H' && seats === 6)
                        continue;
                    expect(mods(mode, d, seats).selfShield, `${mode}/${d}/${seats}`).toBe(true);
                }
            }
        }
    });
});
