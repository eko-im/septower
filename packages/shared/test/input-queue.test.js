// Auditoria r5 (reports/septower-council-audit-r5.md) A1, A2, A3 e B2: toque na espera de input nao some.
import { beforeAll, describe, expect, it } from 'vitest';
import { Match, initPhysics, PHYSICS } from '../src/index.js';
beforeAll(async () => { await initPhysics(); });
const make = (c = null, over = {}) => new Match({
    seed: 1, seats: [{ character: c }], mode: 'RACE', difficulty: 'PLENO', episode: 2, theme: 'arcane', ...over,
});
const x = (m) => m.seats[0].active.body.translation().x;
/** Passos de grade andados em x desde x0. */
const steps = (m, x0) => Math.round((x(m) - x0) / PHYSICS.gridStep);
const msToTick = (ms) => Math.floor((ms * PHYSICS.tickHz) / 1000);
/** PRNG fixo (mulberry32): o jitter do teste e o mesmo em toda maquina. */
const rng = (seed) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
describe('fila de input (A1-A3)', () => {
    it('A1: dois moves no mesmo tick andam 2 passos', () => {
        const m = make();
        const x0 = x(m);
        m.push(0, { t: 'move', dx: 1, dz: 0 });
        m.push(0, { t: 'move', dx: 1, dz: 0 });
        m.step();
        expect(steps(m, x0)).toBe(1);
        m.run(PHYSICS.inputCooldownTicks);
        expect(steps(m, x0)).toBe(2);
        m.free();
    });
    it('A2: girar e mover 25 ms depois: o move acontece', () => {
        const m = make();
        const x0 = x(m);
        m.push(0, { t: 'rotate', axis: 'z', dir: 1 });
        m.step();
        m.run(msToTick(25) - 1);
        m.push(0, { t: 'move', dx: 1, dz: 0 });
        m.run(PHYSICS.inputCooldownTicks + 1);
        expect(steps(m, x0)).toBe(1);
        m.free();
    });
    it('A3: segurar direcao com jitter de +-5 ms anda 6 de 6 (20 seeds)', () => {
        const repeatMs = (PHYSICS.inputCooldownTicks / PHYSICS.tickHz) * 1000; // controller: mesmo ritmo do sim
        for (let seed = 1; seed <= 20; seed++) {
            const r = rng(seed);
            const arrivals = Array.from({ length: 6 }, (_, k) => msToTick(k * repeatMs + (r() * 2 - 1) * 5 + 5));
            const m = make();
            const x0 = x(m);
            const last = arrivals[arrivals.length - 1] + PHYSICS.inputCooldownTicks * 4;
            for (let t = 0; t <= last; t++) {
                for (const a of arrivals)
                    if (a === t)
                        m.push(0, { t: 'move', dx: 1, dz: 0 });
                m.step();
            }
            expect(steps(m, x0), `seed ${seed}`).toBe(6);
            m.free();
        }
    });
    it('a fila guarda no maximo 3: o 5o toque do mesmo tick cai fora', () => {
        const m = make();
        const x0 = x(m);
        for (let i = 0; i < 5; i++)
            m.push(0, { t: 'move', dx: 1, dz: 0 });
        m.run(PHYSICS.inputCooldownTicks * 6);
        expect(steps(m, x0)).toBe(4);
        m.free();
    });
    it('peca nova nao herda a fila da peca anterior', () => {
        const m = make();
        for (let i = 0; i < 4; i++)
            m.push(0, { t: 'move', dx: 1, dz: 0 });
        m.push(0, { t: 'hard' });
        const s = m.seats[0];
        const first = s.active.body;
        while (s.active?.body === first)
            m.step();
        expect(s.active.deferred).toEqual([]);
        m.free();
    });
    it('deterministico com fila: mesma seed + mesmos inputs = mesmo estado', () => {
        const play = () => {
            const m = make();
            for (let i = 0; i < 600; i++) {
                if (i % 3 === 0)
                    m.push(0, { t: 'move', dx: i % 6 === 0 ? 1 : -1, dz: 0 });
                if (i % 5 === 0)
                    m.push(0, { t: 'rotate', axis: 'z', dir: 1 });
                m.step();
            }
            const f = m.fingerprint();
            m.free();
            return f;
        };
        expect(play()).toEqual(play());
    });
});
describe('B2: Hugo, hard drop na ADR espera e solta no fim da trava', () => {
    it('hard pedido durante a trava vira hard drop quando a trava acaba', () => {
        const m = make('hugo');
        const s = m.seats[0];
        const every = s.mods.hardDropLock.every;
        while (s.piecesSpawned < every) {
            m.push(0, { t: 'hard' });
            m.step();
        }
        const lock = s.active.hardLockTicks;
        expect(lock).toBeGreaterThan(0);
        m.push(0, { t: 'hard' });
        m.run(lock - 1);
        expect(m.fallSpeed(s)).toBeLessThan(PHYSICS.hardDropSpeed);
        m.step();
        expect(m.fallSpeed(s)).toBe(PHYSICS.hardDropSpeed * s.mods.hardDropMul);
        m.free();
    });
});
