// R36: quando as ultimas vagas de pe saem no mesmo tick, checkSurvival nao achava 1 de pe e a partida
// seguia sem vencedor ate o teto (300 s no gate). Regra: vence uma das que sairam juntas, pela torre mais
// alta, depois menos blocos perdidos, depois sorteio pela seed (o mesmo desempate do Encerrar).
// Quem saiu por AFK (forfeit) nunca vence assim.
import { beforeAll, describe, expect, it } from 'vitest';
import { Match, initPhysics, PHYSICS } from '../src/index.js';
beforeAll(async () => { await initPhysics(); });
const MODES = ['SURVIVAL', 'PUZZLE'];
const DIFFS = ['INTERN', 'PLENO', 'STAFF', 'FRIDAY_18H'];
describe('R36: as ultimas de pe saem no mesmo tick', () => {
    for (const mode of MODES)
        for (const difficulty of DIFFS) {
            it(`${mode} ${difficulty}: a partida acaba no tick da saida, com vencedor entre as duas`, () => {
                const m = new Match({ seed: 3, seats: [{ character: null }, { character: null }], mode, difficulty, episode: 1, theme: 'datacenter' });
                for (const s of m.seats)
                    s.lives = 1;
                // Mesma peca, mesmos comandos nas duas vagas: as duas pecas saem do pedestal e caem juntas.
                for (let i = 0; i < 8; i++) {
                    m.push(0, { t: 'move', dx: 1, dz: 0 });
                    m.push(1, { t: 'move', dx: 1, dz: 0 });
                    m.run(PHYSICS.inputCooldownTicks);
                }
                let out = -1;
                for (let i = 0; i < 20 * PHYSICS.tickHz && m.winner === null; i++) {
                    m.step();
                    if (out < 0 && m.seats.some((s) => s.eliminated))
                        out = m.tick;
                }
                expect(m.seats.every((s) => s.eliminated)).toBe(true);
                expect(out, 'as duas saem no mesmo tick').toBe(m.tick);
                expect([0, 1]).toContain(m.winner);
                m.free();
            });
        }
    it('SURVIVAL: mesma seed, mesmo vencedor (sorteio pela seed, nao pelo indice)', () => {
        const winners = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => {
            const run = () => {
                const m = new Match({ seed, seats: [{ character: null }, { character: null }], mode: 'SURVIVAL', difficulty: 'PLENO', episode: 1, theme: 'datacenter' });
                for (const s of m.seats)
                    s.lives = 1;
                for (let i = 0; i < 8; i++) {
                    m.push(0, { t: 'move', dx: 1, dz: 0 });
                    m.push(1, { t: 'move', dx: 1, dz: 0 });
                    m.run(PHYSICS.inputCooldownTicks);
                }
                for (let i = 0; i < 20 * PHYSICS.tickHz && m.winner === null; i++)
                    m.step();
                const w = m.winner;
                m.free();
                return w;
            };
            const w = run();
            expect(run()).toBe(w);
            return w;
        });
        // Torres iguais (vazias): nem sempre a vaga 0.
        expect(new Set(winners).size).toBe(2);
    });
    it('SURVIVAL: torre alta que ja tinha saido antes nao vence; so concorre quem saiu no ultimo tick', () => {
        const m = new Match({ seed: 3, seats: [{ character: null }, { character: null }, { character: null }], mode: 'SURVIVAL', difficulty: 'PLENO', episode: 1, theme: 'datacenter' });
        const [a, b, c] = m.seats;
        // Vaga 2 empilha rapido (hard drop) enquanto 0 e 1 esperam iguais.
        for (let k = 0; k < 3; k++) {
            const p = c.active;
            m.push(2, { t: 'hard' });
            for (let i = 0; i < 10 * PHYSICS.tickHz && c.active === p; i++)
                m.step();
        }
        c.lives = 1;
        for (let i = 0; i < 8; i++) {
            m.push(2, { t: 'move', dx: 1, dz: 0 });
            m.run(PHYSICS.inputCooldownTicks);
        }
        for (let i = 0; i < 20 * PHYSICS.tickHz && !c.eliminated; i++)
            m.step();
        expect(c.eliminated).toBe(true);
        expect(m.winner).toBe(null);
        a.lives = 1;
        b.lives = 1;
        for (let i = 0; i < 8; i++) {
            m.push(0, { t: 'move', dx: 1, dz: 0 });
            m.push(1, { t: 'move', dx: 1, dz: 0 });
            m.run(PHYSICS.inputCooldownTicks);
        }
        for (let i = 0; i < 20 * PHYSICS.tickHz && m.winner === null; i++)
            m.step();
        const h = m.snapshot().seats.map((s) => s.height);
        expect(h[2]).toBeGreaterThan(Math.max(h[0], h[1]));
        expect([0, 1]).toContain(m.winner);
        m.free();
    });
    it('SURVIVAL: so AFK no fim, sem vencedor (parado nunca vence)', () => {
        const m = new Match({ seed: 3, seats: [{ character: null }, { character: null }, { character: null }], mode: 'SURVIVAL', difficulty: 'PLENO', episode: 1, theme: 'datacenter' });
        m.forfeit(2);
        m.step();
        m.forfeit(0);
        m.forfeit(1);
        m.run(10);
        expect(m.winner).toBe(null);
        m.free();
    });
});
