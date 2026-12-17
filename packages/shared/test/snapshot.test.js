import { beforeAll, describe, expect, it, vi } from 'vitest';
import { Match, initPhysics, PHYSICS, PIECE_CELLS, bestPlacement, placerCommand, rotateCells } from '../src/index.js';
vi.mock('../src/bot.js', { spy: true }); // conta as chamadas sem substituir a busca real
beforeAll(async () => { await initPhysics(); });
const cfg = (over = {}) => ({
    seed: 42, seats: [{ character: null }], mode: 'SURVIVAL', difficulty: 'PLENO', episode: 2, theme: 'datacenter', ...over,
});
describe('snapshot (review #2, #15, #25, #26)', () => {
    it('traz tick, vencedor e o estado de cada vaga', () => {
        const m = new Match(cfg({ seats: [{ character: 'dorval' }, { character: null }] }));
        m.run(PHYSICS.tickHz * 5);
        const snap = m.snapshot();
        expect(snap.tick).toBe(PHYSICS.tickHz * 5);
        expect(snap.winner).toBeNull();
        expect(snap.seats).toHaveLength(2);
        const s0 = snap.seats[0];
        expect(s0).toMatchObject({ index: 0, character: 'dorval', lives: m.mode.lives, lostBlocks: 0, finished: false, eliminated: false, lockedTicks: 0, effects: [] });
        expect(s0.queue).toHaveLength(3);
        expect(s0.holds).toEqual([null]);
        expect(s0.height).toBeCloseTo(m.towerHeight(m.seats[0]), 9);
        expect(s0.bodies.length).toBe(m.seats[0].landed.length + 1);
        m.free();
    });
    it('posicao e local a vaga: o mesmo jogo da o mesmo x em todas as vagas', () => {
        const m = new Match(cfg({ seats: [{ character: null }, { character: null }, { character: null }] }));
        m.run(PHYSICS.tickHz * 3);
        const [a, ...rest] = m.snapshot().seats.map((s) => s.bodies.map((b) => b.pos.x));
        // Igual a menos de arredondamento: cada vaga roda com x absoluto diferente.
        // Medido ate 0,004 m de diferenca: o pouso agora assenta pela fisica e o x absoluto muda o arredondamento.
        for (const xs of rest)
            xs.forEach((x, i) => expect(x).toBeCloseTo(a[i], 2));
        expect(a.every((x) => Math.abs(x) < PHYSICS.pedestalHalfWidth + 1)).toBe(true);
        expect(m.seats[2].originX).toBe(2 * PHYSICS.seatSpacing);
        m.free();
    });
    it('RACE manda lives = null (JSON nao tem Infinity) e o snapshot sobrevive a JSON', () => {
        const m = new Match(cfg({ mode: 'RACE' }));
        m.run(10);
        const snap = m.snapshot();
        expect(snap.seats[0].lives).toBeNull();
        expect(JSON.parse(JSON.stringify(snap))).toEqual(snap);
        m.free();
    });
    it('shapes(): forma uma vez por corpo e de novo so quando gira', () => {
        const m = new Match(cfg());
        const first = m.shapes();
        expect(first).toHaveLength(1);
        expect(m.shapes()).toEqual([]);
        m.push(0, { t: 'rotate', axis: 'z', dir: 1 });
        m.step();
        const rotated = m.shapes();
        expect(rotated).toHaveLength(1);
        expect(rotated[0].id).toBe(first[0].id);
        expect(rotated[0].cells).not.toEqual(first[0].cells);
        const ids = new Set(m.snapshot().seats[0].bodies.map((b) => b.id));
        expect(m.allShapes().every((s) => ids.has(s.id))).toBe(true);
        m.free();
    });
});
describe('Tavio: Copiloto Heuristico', () => {
    it('3D: mostra o O deitado no pedestal local, sem girar a peca nem enviar o plano privado', () => {
        const searches = vi.mocked(bestPlacement);
        searches.mockClear();
        const m = new Match(cfg({ difficulty: 'STAFF', seats: [{ character: null }, { character: 'tavio' }] }));
        const s = m.seats[1];
        const bot = { matchIndex: 1, paceTicks: 90 };
        const first = m.snapshot(false).seats[1].placementHint;
        expect(first).toBeDefined();
        m.run(PHYSICS.inputCooldownTicks);
        m.snapshot(false);
        placerCommand(m, bot);
        expect(bot.plan).toBe(first);
        expect(searches).toHaveBeenCalledTimes(1);
        s.holds[0] = 'O';
        m.push(1, { t: 'hold', slot: 0 });
        m.step();
        const [other, tavio] = m.snapshot().seats;
        expect(other).not.toHaveProperty('placementHint');
        const hint = tavio.placementHint;
        expect(searches).toHaveBeenCalledTimes(2);
        const plan = bestPlacement(m, s);
        let cells = [...PIECE_CELLS.O];
        for (const cmd of plan.path) {
            if (cmd.t !== 'rotate')
                throw new Error('o caminho de orientacao deve conter apenas giros');
            cells = rotateCells(cells, cmd.axis, cmd.dir);
        }
        expect(plan.path.length).toBeGreaterThan(0);
        expect(hint).toStrictEqual({ x: plan.x, y: plan.y, z: plan.z, cells });
        for (const [x, y, z] of hint.cells) {
            expect(Math.abs(hint.x + x) + 0.5).toBeLessThanOrEqual(PHYSICS.pedestalHalfWidth);
            expect(Math.abs(hint.z + z) + 0.5).toBeLessThanOrEqual(PHYSICS.pedestalHalfDepth3D);
            expect(hint.y + y).toBe(0.5);
        }
        expect(s.active.cells).toEqual(PIECE_CELLS.O);
        placerCommand(m, bot);
        expect(bot.plan).toBe(hint);
        expect(hint).not.toBe(first);
        m.free();
    });
    it('2,5D: recalcula no Hold sobre a torre, nao nos ticks ou snapshots da mesma peca', () => {
        const m = new Match(cfg({ seats: [{ character: 'tavio' }] }));
        const s = m.seats[0];
        const original = s.active.kind;
        s.forcedNext = 'I';
        m.push(0, { t: 'hold', slot: 0 });
        m.step();
        expect(s.holds[0]).toBe(original);
        expect(m.snapshot().seats[0].placementHint).toStrictEqual({ x: -0.5, y: 0.5, z: 0, cells: PIECE_CELLS.I });
        // O I cobre as quatro colunas: qualquer encaixe da proxima peca precisa toca-lo.
        m.push(0, { t: 'move', dx: -1, dz: 0 });
        m.push(0, { t: 'hard' });
        for (let t = 0; t < PHYSICS.tickHz && !s.landed.length; t++)
            m.step();
        expect(s.landed).toHaveLength(1);
        const cached = m.snapshot().seats[0].placementHint;
        const bottom = (h) => h.y + Math.min(...h.cells.map((c) => c[1])) - 0.5;
        expect(bottom(cached)).toBeCloseTo(m.towerHeight(s), 1);
        const plate = s.landed[0];
        const pos = plate.translation();
        plate.setTranslation({ x: pos.x, y: pos.y + 2, z: pos.z }, true);
        m.step();
        // #82: a placa erguida fica no ar, sem apoio, e towerHeight nao a conta mais. O que o teste
        // mede e o topo da placa, onde a dica nova tem de encostar.
        const top = Math.max(...m.cellCenters(plate).map((c) => c.y)) + 0.5;
        expect(top - bottom(cached)).toBeGreaterThan(1);
        expect(m.snapshot(false).seats[0].placementHint).toBe(cached);
        m.push(0, { t: 'hold', slot: 0 });
        m.step();
        const swapped = m.snapshot().seats[0].placementHint;
        expect(s.active.kind).toBe(original);
        expect(swapped).not.toBe(cached);
        expect(bottom(swapped)).toBeCloseTo(top, 3);
        m.free();
    });
    it('omite a dica sem encaixe, em vaga eliminada/finalizada ou com vencedor', () => {
        const m = new Match(cfg({ seats: [{ character: 'tavio' }] }));
        const s = m.seats[0];
        const view = () => m.snapshot(false).seats[0];
        expect(view().placementHint).toBeDefined();
        s.finished = true;
        expect(view()).not.toHaveProperty('placementHint');
        s.finished = false;
        s.eliminated = true;
        expect(view()).not.toHaveProperty('placementHint');
        s.eliminated = false;
        m.winner = 0;
        expect(view()).not.toHaveProperty('placementHint');
        m.winner = null;
        s.holds[0] = 'NFR8'; // duas colunas em z nao cabem no pedestal 2,5D
        m.push(0, { t: 'hold', slot: 0 });
        m.step();
        expect(s.active.kind).toBe('NFR8');
        expect(view()).not.toHaveProperty('placementHint');
        m.free();
    });
    it('mesma seed e inputs: poses, formas, colisores e pouso identicos ao controle sem Copiloto', () => {
        const play = (character) => {
            const m = new Match(cfg({ seats: [{ character }] }));
            const frame = () => ({ pose: m.fingerprint(), colliders: m.world.colliders.len(), shapes: m.shapes() });
            const frames = [frame()];
            m.push(0, { t: 'move', dx: 1, dz: 0 });
            m.run(PHYSICS.inputCooldownTicks);
            frames.push(frame());
            m.push(0, { t: 'rotate', axis: 'z', dir: 1 });
            m.step();
            frames.push(frame());
            m.push(0, { t: 'hold', slot: 0 });
            m.push(0, { t: 'hard' });
            m.run(40);
            frames.push(frame());
            expect(m.seats[0].landed).toHaveLength(1);
            const events = m.snapshot().events;
            m.free();
            return { frames, events };
        };
        expect(play('tavio')).toEqual(play(null));
    });
});
describe('mapa de formas (review #20)', () => {
    it('apaga a forma quando o corpo cai no abismo ou vai para o hold', () => {
        const m = new Match(cfg({ mode: 'RACE' }));
        const s = m.seats[0];
        m.push(0, { t: 'hold', slot: 0 });
        m.step();
        expect(m.trackedBodies).toBe(1);
        for (let i = 0; i < 40; i++) {
            m.push(0, { t: 'move', dx: 1, dz: 0 });
            m.run(PHYSICS.inputCooldownTicks);
        }
        // Teto de ticks: um loop sincrono sem limite trava a suite (o timeout do Vitest nao o interrompe).
        for (let t = 0; t < PHYSICS.tickHz * 300 && s.lostBlocks === 0; t++)
            m.step();
        expect(s.lostBlocks).toBeGreaterThan(0);
        expect(m.trackedBodies).toBe(s.landed.length + (s.active ? 1 : 0));
        const ids = m.snapshot().seats[0].bodies.map((b) => b.id);
        expect(new Set(ids).size).toBe(ids.length);
        m.free();
    });
    it('sem forma registrada: snapshot falha alto, sem cair em "O"', () => {
        const m = new Match(cfg());
        m.meta.clear();
        expect(() => m.snapshot()).toThrow(/sem forma registrada/);
        m.free();
    });
});
