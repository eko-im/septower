// R33 (issue #33): Jonas na SURVIVAL Sexta 18h com 6 vagas vencia 1,83x a media (1920 partidas, 6 bots do servidor,
// seeds 5000-6919). Causa: a dark (cabo) que leva a peca ativa do rival para o meio do pedestal. Ali a dark nao move nada
// (gasta a carga e conta como magia recebida). So ali: outras vagas, modos e dificuldades seguem com o cabo.
// Ver reports/septower-r33-survival-sexta-6p-balance.md.
import { beforeAll, describe, expect, it } from 'vitest';
import { DIFFICULTIES, MODES, Match, PHYSICS, ROSTER, initPhysics, resolveModifiers, } from '../src/index.js';
beforeAll(async () => { await initPhysics(); });
const mods = (mode, difficulty, seats, character = 'jonas') => {
    const cast = [character, ...ROSTER.filter((r) => r.id !== character).map((r) => r.id)].slice(0, seats);
    const m = new Match({ seed: 42, seats: cast.map((c) => ({ character: c })), mode, difficulty, episode: 1, theme: 'datacenter' });
    const v = m.seats[0].mods;
    m.free();
    return v;
};
/** Jonas (vaga 0) lanca a dark na vaga 1, com a peca dela 2 passos fora do meio. Devolve o x final menos o meio. */
const pullOffset = (mode, seats) => {
    const m = new Match({
        seed: 42, seats: ['jonas', ...Array(seats - 1).fill(null)].map((character) => ({ character })),
        mode, difficulty: 'FRIDAY_18H', episode: 2, theme: 'datacenter',
    });
    const t = m.seats[1];
    m.step();
    for (let i = 0; i < 2; i++) {
        m.push(1, { t: 'move', dx: 1, dz: 0 });
        m.step();
        m.run(PHYSICS.inputCooldownTicks);
    }
    const p = t.active;
    m.seats[0].charge = 1;
    m.push(0, { t: 'magic', side: 'dark', target: 1 });
    m.step();
    expect(t.active).toBe(p);
    expect(m.seats[0].charge).toBe(0);
    const dx = p.body.translation().x - t.originX;
    m.free();
    return dx;
};
describe('Jonas: dark (cabo) na SURVIVAL Sexta 6 vagas (R33)', () => {
    it('SURVIVAL Sexta 6 vagas: dark nao move a peca, resto igual ao roster', () => {
        const v = mods('SURVIVAL', 'FRIDAY_18H', 6);
        expect(v.rivalPull).toBe(false);
        expect({ ...v, rivalPull: true }).toEqual(resolveModifiers('jonas'));
        expect(pullOffset('SURVIVAL', 6)).toBeCloseTo(2 * PHYSICS.gridStep, 6);
    });
    it('outras vagas e modos na Sexta: a dark leva a peca ao meio', () => {
        expect(pullOffset('SURVIVAL', 5)).toBe(0);
        expect(pullOffset('SURVIVAL', 7)).toBe(0);
        expect(pullOffset('RACE', 6)).toBe(0);
    });
    it('outras vagas, modos e dificuldades: cabo do roster', () => {
        for (const d of Object.keys(DIFFICULTIES)) {
            for (const mode of Object.keys(MODES)) {
                for (const seats of [1, 3, 5, 6, 7]) {
                    if (mode === 'SURVIVAL' && d === 'FRIDAY_18H' && seats === 6)
                        continue;
                    expect(mods(mode, d, seats).rivalPull, `${mode}/${d}/${seats}`).toBe(true);
                }
            }
        }
    });
    it('SURVIVAL Sexta 6 vagas: so Ivo, Zeno, Jonas e Yara mudam', () => {
        for (const c of ROSTER) {
            if (c.id === 'jonas' || c.id === 'zeno' || c.id === 'ivo' || c.id === 'yara')
                continue; // Yara: R34
            expect(mods('SURVIVAL', 'FRIDAY_18H', 6, c.id), c.id).toEqual(resolveModifiers(c.id));
        }
    });
});
