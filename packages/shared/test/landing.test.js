import { beforeAll, describe, expect, it } from 'vitest';
import { Match, initPhysics, PHYSICS } from '../src/index.js';
beforeAll(async () => { await initPhysics(); });
const cfg = (seats = 1) => ({
    seed: 42, seats: Array.from({ length: seats }, () => ({ character: null })),
    mode: 'SURVIVAL', difficulty: 'PLENO', episode: 2, theme: 'datacenter',
});
/** Roda ate a vaga ter pousado `n` pecas (ou estourar o limite de ticks). */
const runUntilLanded = (m, n, eachTick) => {
    const s = m.seats[0];
    for (let t = 0; t < PHYSICS.tickHz * 600 && s.landed.length + s.lostBlocks < n; t++) {
        eachTick?.(t);
        m.step();
    }
    m.run(PHYSICS.tickHz * 2); // deixa assentar
};
describe('pouso (review P0 #1)', () => {
    it('sem input: as 4 primeiras pecas pousam e ficam (torre > 3 m)', () => {
        // Fisica honesta: sem input todas caem no centro; a 5a (J, seed 42) pousa em balanco
        // sobre 1 cubo e tomba. Por isso o teste sem input para antes do primeiro balanco.
        const m = new Match(cfg());
        runUntilLanded(m, 4);
        const s = m.seats[0];
        expect(s.lostBlocks).toBe(0);
        expect(s.landed.length).toBe(4);
        expect(m.towerHeight(s)).toBeGreaterThan(3);
        m.free();
    });
    it('20 pecas com hard drop: no maximo 1 perdida', () => {
        const m = new Match(cfg());
        runUntilLanded(m, 20, (t) => { if (t % 30 === 0)
            m.push(0, { t: 'hard' }); });
        const s = m.seats[0];
        expect(s.lostBlocks).toBeLessThanOrEqual(1);
        expect(m.towerHeight(s)).toBeGreaterThan(3);
        m.free();
    });
    it('7 vagas com hard, soft e movimentos na borda: mesma seed + inputs = mesmo estado', () => {
        const play = () => {
            const m = new Match(cfg(7));
            for (let t = 0; t < PHYSICS.tickHz * 20; t++) {
                for (let i = 0; i < 7; i++) {
                    if (i % 3 === 0 && t % 40 === 0)
                        m.push(i, { t: 'hard' });
                    if (i % 3 === 1 && t % 90 === 0)
                        m.push(i, { t: 'soft', on: (t / 90) % 2 === 0 });
                    if (i % 3 === 2 && t % 25 === 0)
                        m.push(i, { t: 'move', dx: t % 300 < 150 ? 1 : -1, dz: 0 });
                }
                m.step();
            }
            const out = { f: m.fingerprint(), snap: JSON.stringify(m.snapshot()), seats: m.seats.map((s) => s.lands) }; // pousos: corpo de vaga fora que cai no abismo sai (r6 C1)
            m.free();
            return out;
        };
        const a = play();
        expect(a.seats.every((n) => n > 0)).toBe(true);
        expect(play()).toEqual(a);
    });
});
