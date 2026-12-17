// Auditorias r5 (B1, C1) e chat-90 (N1): vaga eliminada e faixa da peca ativa.
import { beforeAll, describe, expect, it } from 'vitest';
import { Match, initPhysics, PHYSICS } from '../src/index.js';
beforeAll(async () => { await initPhysics(); });
const make = (seats, over = {}) => new Match({
    seed: 1, seats: Array.from({ length: seats }, () => ({ character: null })),
    mode: 'SURVIVAL', difficulty: 'PLENO', episode: 2, theme: 'arcane', ...over,
});
/** Leva a peca ativa da vaga 0 para fora do pedestal e solta: cai no abismo, perde 1 vida. */
const dropIntoAbyss = (m) => {
    for (let i = 0; i < 8; i++) {
        m.push(0, { t: 'move', dx: 1, dz: 0 });
        m.run(PHYSICS.inputCooldownTicks);
    }
    m.push(0, { t: 'hard' });
    // Para no bloco perdido, nao na vida: no RACE a vida e infinita e o loop seguia 10 s,
    // a peca nova pousava e o pouso zerava o hard, escondendo o CA-07 (review #76).
    const lost = m.seats[0].lostBlocks;
    for (let i = 0; i < 10 * PHYSICS.tickHz && m.seats[0].lostBlocks === lost; i++)
        m.step();
};
const eliminateSeat0 = (m) => {
    for (let k = 0; k < m.mode.lives && !m.seats[0].eliminated; k++)
        dropIntoAbyss(m);
    expect(m.seats[0].eliminated).toBe(true);
};
/** Borda da celula mais distante da origem da vaga, em x. */
const reach = (m, seat) => {
    const p = m.seats[seat].active;
    if (!p)
        return 0; // sem peca ativa (pousou ou caiu) nada passa da faixa
    const t = p.body.translation();
    return Math.max(...p.cells.map(([cx]) => Math.abs(t.x + cx - m.seats[seat].originX) + 0.5));
};
describe('vaga eliminada (B1, C1)', () => {
    it('B1: sem peca nova e sem peca congelada no ar; snapshot sem peca ativa', () => {
        const m = make(2);
        eliminateSeat0(m);
        expect(m.seats[0].active).toBeNull();
        m.run(5 * PHYSICS.tickHz);
        expect(m.seats[0].active).toBeNull();
        const snap = m.snapshot().seats[0];
        expect(snap.eliminated).toBe(true);
        expect(snap.bodies.length).toBe(m.seats[0].landed.length);
        m.free();
    });
    it('B1: ultima vida perdida por bloco pousado com peca ativa: a peca sai do mundo', () => {
        const m = make(2);
        const s0 = m.seats[0];
        m.push(0, { t: 'hard' });
        for (let i = 0; i < 5 * PHYSICS.tickHz && s0.landed.length === 0; i++)
            m.step();
        expect(s0.landed.length).toBeGreaterThan(0);
        expect(s0.active).not.toBeNull();
        s0.lives = 1;
        s0.landed[0].setTranslation({ x: s0.originX, y: PHYSICS.killPlaneY - 1, z: 0 }, true);
        m.step();
        expect(s0.eliminated).toBe(true);
        expect(s0.active).toBeNull();
        m.free();
    });
    it('B1: input de vaga eliminada nao fica guardado', () => {
        const m = make(2);
        eliminateSeat0(m);
        for (let i = 0; i < 50; i++)
            m.push(0, { t: 'move', dx: 1, dz: 0 });
        m.step();
        expect(m.pending[0].length).toBe(0);
        m.free();
    });
    it('C1: bloco de vaga eliminada fora da faixa sai (nao apoia a torre vizinha)', () => {
        const m = make(2);
        // Um bloco pousado na vaga 0 antes de eliminar.
        m.push(0, { t: 'hard' });
        for (let i = 0; i < 5 * PHYSICS.tickHz && m.seats[0].landed.length === 0; i++)
            m.step();
        expect(m.seats[0].landed.length).toBeGreaterThan(0);
        eliminateSeat0(m);
        const s0 = m.seats[0];
        const stray = s0.landed[0];
        // Arremessado para cima do pedestal vizinho (o caso do #59).
        stray.setTranslation({ x: m.seats[1].originX, y: 1.5, z: 0 }, true);
        m.step();
        expect(s0.landed.includes(stray)).toBe(false);
        m.free();
    });
});
describe('hard drop nao passa para a peca seguinte (CA-07)', () => {
    it('peca que cai no abismo com hard: a nova nasce na queda normal', () => {
        const m = make(1, { mode: 'RACE' });
        const s = m.seats[0];
        const normal = m.fallSpeed(s);
        dropIntoAbyss(m);
        expect(s.lostBlocks).toBe(1);
        expect(s.active).not.toBeNull();
        expect(m.fallSpeed(s)).toBe(normal);
        const y0 = s.active.body.translation().y;
        m.run(PHYSICS.tickHz / 2);
        expect(y0 - s.active.body.translation().y).toBeLessThan(normal); // meio segundo: < 1 s de queda normal
        m.free();
    });
});
describe('faixa da peca ativa (N1)', () => {
    it('30 moves para a direita nao passam da faixa', () => {
        const m = make(2, { mode: 'RACE' });
        let far = 0;
        for (let i = 0; i < 30; i++) {
            m.push(0, { t: 'move', dx: 1, dz: 0 });
            m.run(PHYSICS.inputCooldownTicks);
            far = Math.max(far, reach(m, 0));
        }
        expect(far).toBeGreaterThan(PHYSICS.seatSpacing / 2 - 1); // chegou na borda
        expect(far).toBeLessThanOrEqual(PHYSICS.seatSpacing / 2);
        m.free();
    });
    it('30 moves para a esquerda nao passam da faixa', () => {
        const m = make(2, { mode: 'RACE' });
        let far = 0;
        for (let i = 0; i < 30; i++) {
            m.push(1, { t: 'move', dx: -1, dz: 0 });
            m.run(PHYSICS.inputCooldownTicks);
            far = Math.max(far, reach(m, 1));
        }
        expect(far).toBeGreaterThan(PHYSICS.seatSpacing / 2 - 1);
        expect(far).toBeLessThanOrEqual(PHYSICS.seatSpacing / 2);
        m.free();
    });
});
