import { beforeAll, describe, expect, it } from 'vitest';
import { Match, initPhysics, parseCommand, rotateCells, cellBoxes, PIECE_CELLS, ROSTER, PHYSICS, resolveModifiers, } from '../src/index.js';
beforeAll(async () => { await initPhysics(); });
const base = (over = {}) => ({
    seed: 42, seats: [{ character: null }], mode: 'SURVIVAL', difficulty: 'PLENO', episode: 2, theme: 'datacenter', ...over,
});
const solo = (c, over = {}) => new Match(base({ seats: [{ character: c }], ...over }));
describe('nucleo fisico', () => {
    it('peca cai e pousa no pedestal virando corpo dinamico', () => {
        const m = solo(null);
        m.run(PHYSICS.tickHz * 5);
        const s = m.seats[0];
        expect(s.landed.length).toBeGreaterThanOrEqual(1);
        const y = s.landed[0].translation().y;
        expect(y).toBeGreaterThan(0);
        expect(y).toBeLessThan(2.5);
        m.free();
    });
    // STAFF ep. 1: 3D (solver com 2 iteracoes), vento gravado na pousada e corpos dormindo (r4 perf).
    it.each([{ difficulty: 'PLENO', episode: 2 }, { difficulty: 'STAFF', episode: 1 }])('e deterministico: mesma seed + mesmos inputs = mesmo estado bit a bit ($difficulty, ep. $episode)', (over) => {
        const play = () => {
            const m = solo(null, over);
            for (let i = 0; i < 600; i++) {
                if (i % 50 === 0)
                    m.push(0, { t: 'move', dx: i % 100 === 0 ? 1 : -1, dz: 0 });
                if (i % 70 === 0)
                    m.push(0, { t: 'rotate', axis: 'z', dir: 1 });
                m.step();
            }
            const f = m.fingerprint();
            m.free();
            return f;
        };
        const a = play();
        expect(a.length).toBeGreaterThan(0);
        expect(play()).toBe(a);
    });
    it('todas as vagas recebem a mesma sequencia de pecas (justica)', () => {
        const m = new Match(base({ seats: [{ character: null }, { character: null }, { character: null }] }));
        const kinds = m.seats.map((s) => s.active.kind + s.queue.join(''));
        expect(new Set(kinds).size).toBe(1);
        m.free();
    });
    it('peca empurrada para fora do pedestal cai no abismo e conta bloco perdido', () => {
        const m = solo(null);
        for (let i = 0; i < 40; i++) {
            m.push(0, { t: 'move', dx: 1, dz: 0 });
            m.run(PHYSICS.inputCooldownTicks);
        }
        m.run(PHYSICS.tickHz * 10);
        expect(m.seats[0].lostBlocks).toBeGreaterThanOrEqual(1);
        expect(m.seats[0].lives).toBeLessThan(m.mode.lives);
        m.free();
    });
    it('vento do episodio 1 empurra a torre para +x (vs. episodio sem vento)', () => {
        const drift = (episode) => {
            const m = solo(null, { episode, difficulty: 'FRIDAY_18H' });
            m.run(PHYSICS.tickHz * 6);
            const b = m.seats[0].landed[0];
            const x = b.translation().x;
            m.free();
            return x;
        };
        expect(drift(1)).toBeGreaterThan(drift(2) + 0.05);
    });
    it('2.5D trava z; rotacao em x so existe no 3D', () => {
        const m = solo(null, { difficulty: 'PLENO' });
        const before = [...m.seats[0].active.cells];
        m.push(0, { t: 'rotate', axis: 'x', dir: 1 });
        m.push(0, { t: 'move', dx: 0, dz: 1 });
        m.step();
        expect(m.seats[0].active.cells).toEqual(before);
        expect(m.seats[0].active.body.translation().z).toBe(0);
        m.free();
    });
    it('rotateCells: 4 giros voltam ao original em cada eixo', () => {
        for (const axis of ['x', 'y', 'z']) {
            let c = [...PIECE_CELLS.L];
            for (let i = 0; i < 4; i++)
                c = rotateCells(c, axis, 1);
            expect(c).toEqual(PIECE_CELLS.L);
        }
    });
    it('cellBoxes cobre exatamente as celulas de toda peca, em todo giro', () => {
        for (const kind of Object.keys(PIECE_CELLS)) {
            for (const axis of ['x', 'y', 'z']) {
                let cells = [...PIECE_CELLS[kind]];
                for (let i = 0; i < 4; i++, cells = rotateCells(cells, axis, 1)) {
                    const covered = [];
                    for (const { center: [cx, cy, cz], half: [hx, hy, hz] } of cellBoxes(cells)) {
                        for (let x = cx - hx + 0.5; x < cx + hx; x++)
                            for (let y = cy - hy + 0.5; y < cy + hy; y++)
                                for (let z = cz - hz + 0.5; z < cz + hz; z++)
                                    covered.push(`${x},${y},${z}`);
                    }
                    expect(covered.sort()).toEqual(cells.map((c) => c.join(',')).sort());
                }
            }
        }
    });
    it('cellCenters segue a rotacao do corpo (altura da torre com peca deitada)', () => {
        const m = solo(null);
        m.run(PHYSICS.tickHz * 5);
        const b = m.seats[0].landed[0];
        const local = () => {
            const t = b.translation();
            return m.cellCenters(b).map((p) => [p.x - t.x, p.y - t.y, p.z - t.z].map((v) => Math.round(v * 1e6) / 1e6 + 0).join(','));
        };
        b.setRotation({ x: 0, y: 0, z: 0, w: 1 }, false);
        const flat = local();
        const s = Math.SQRT1_2;
        b.setRotation({ x: 0, y: 0, z: s, w: s }, false); // 90 graus em z: (x, y, z) -> (-y, x, z)
        const want = flat.map((c) => { const [x, y, z] = c.split(',').map(Number); return [-y + 0, x, z].join(','); });
        expect(local().sort()).toEqual(want.sort());
        expect(want.sort()).not.toEqual(flat.sort()); // a peca muda com o giro: o teste morde
        m.free();
    });
});
describe('protocolo', () => {
    it('rejeita comandos malformados na fronteira', () => {
        expect(parseCommand({ t: 'move', dx: 5, dz: 0 })).toBeNull();
        expect(parseCommand({ t: 'rotate', axis: 'w', dir: 1 })).toBeNull();
        expect(parseCommand({ t: 'hold', slot: 99 })).toBeNull();
        expect(parseCommand('x')).toBeNull();
        expect(parseCommand({ t: 'hard' })).toEqual({ t: 'hard' });
    });
});
describe('elenco Datacenter (so efeitos marcados implemented)', () => {
    it('Dorval: ve 3 pecas e cai 15% mais rapido', () => {
        const s = solo('dorval'), n = solo(null);
        expect(s.seats[0].queue.length).toBe(3);
        expect(n.seats[0].queue.length).toBe(1);
        expect(s.fallSpeed(s.seats[0]) / n.fallSpeed(n.seats[0])).toBeCloseTo(1.15, 6);
        s.free();
        n.free();
    });
    it('Dorval e Bento: blocos baixos pesam mais que o padrao', () => {
        const mass = (c) => {
            const m = solo(c, { mode: 'RACE' });
            m.run(PHYSICS.tickHz * 5);
            const v = m.seats[0].landed[0].mass();
            m.free();
            return v;
        };
        const ref = mass(null);
        expect(mass('dorval') / ref).toBeCloseTo(1.15, 3);
        expect(mass('bento') / ref).toBeCloseTo(1.35, 3);
    });
    it('Hugo: 2 slots de hold independentes', () => {
        const m = solo('hugo');
        const s = m.seats[0];
        const first = s.active.kind;
        m.push(0, { t: 'hold', slot: 0 });
        m.step();
        expect(s.holds[0]).toBe(first);
        m.run(PHYSICS.tickHz * 6); // pousa a peca atual, libera hold
        const second = s.active.kind;
        m.push(0, { t: 'hold', slot: 1 });
        m.step();
        expect(s.holds).toEqual([first, second]);
        const n = solo(null);
        expect(n.seats[0].holds.length).toBe(1);
        m.free();
        n.free();
    });
    it('Zeno: move ~30% mais vezes no mesmo tempo', () => {
        const moved = (c) => {
            const m = solo(c);
            const x0 = m.seats[0].active.body.translation().x;
            for (let i = 0; i < 48; i++) {
                m.push(0, { t: 'move', dx: -1, dz: 0 });
                m.step();
            }
            const dx = x0 - m.seats[0].active.body.translation().x;
            m.free();
            return dx;
        };
        expect(moved('zeno')).toBeGreaterThan(moved(null));
    });
    it('Tavio: o 8o giro na mesma peca dispara HTTP 429 e trava inputs 1,2 s', () => {
        const m = solo('tavio', { difficulty: 'STAFF' });
        const s = m.seats[0];
        for (let i = 0; i < 8; i++) {
            m.push(0, { t: 'rotate', axis: 'y', dir: 1 });
            m.run(PHYSICS.inputCooldownTicks);
        }
        expect(s.lockedTicks).toBeGreaterThan(0);
        const x0 = s.active.body.translation().x;
        m.push(0, { t: 'move', dx: 1, dz: 0 });
        m.step();
        expect(s.active.body.translation().x).toBe(x0);
        m.free();
    });
    it('Otto: a peca megaPieceEvery e o mega-bloco de 6 cubos', () => {
        const every = resolveModifiers('otto').megaPieceEvery;
        const m = solo('otto');
        const kinds = [m.seats[0].active.kind];
        while (m.seats[0].piecesSpawned < every) {
            const n = m.seats[0].piecesSpawned;
            m.push(0, { t: 'hard' });
            m.step();
            if (m.seats[0].piecesSpawned !== n)
                kinds.push(m.seats[0].active.kind);
        }
        expect(kinds.indexOf('MEGA6')).toBe(every - 1);
        m.free();
    });
    it('Dimas: perdeu bloco, as 2 proximas pecas caem 25% mais rapido', () => {
        const m = solo('dimas');
        const s = m.seats[0];
        const normal = m.fallSpeed(s);
        for (let i = 0; i < 40; i++) {
            m.push(0, { t: 'move', dx: 1, dz: 0 });
            m.run(PHYSICS.inputCooldownTicks);
        }
        while (s.lostBlocks === 0)
            m.step();
        expect(m.fallSpeed(s) / normal).toBeCloseTo(1.25, 6);
        m.free();
    });
    it('Ciro: precisa de +0,25 s de estabilidade para cruzar a chegada', () => {
        const need = (c) => {
            const m = solo(c, { mode: 'RACE' });
            const s = m.seats[0];
            const v = (m.mode.finishHoldSeconds + s.mods.finishHoldExtraSeconds) * PHYSICS.tickHz;
            m.free();
            return v;
        };
        expect(need('ciro') - need(null)).toBe(0.25 * PHYSICS.tickHz);
    });
    it('honestidade: todo efeito implemented.sim tem teste; ui so com sim', () => {
        const covered = new Set([
            'dorval.passive', 'dorval.deficiency', 'bento.passive', 'hugo.passive', 'zeno.passive',
            'tavio.deficiency', 'otto.deficiency', 'dimas.deficiency', 'ciro.deficiency',
            // roster-mechanics.test.ts (round 2)
            'brisa.passive', 'ivo.passive', 'ivo.deficiency', 'otto.passive', 'hugo.deficiency',
            'bento.deficiency', 'ciro.passive',
            'tavio.passive', // snapshot.test.ts: geometria do encaixe, troca no Hold e fisica inalterada
            // magic.test.ts (round 3): os 10 supremos, magia dark recebida e o escudo do Dimas
            ...['dorval', 'brisa', 'tavio', 'hugo', 'ivo', 'zeno', 'bento', 'otto', 'dimas', 'ciro']
                .map((id) => `${id}.supreme`),
            'brisa.deficiency', 'zeno.deficiency', 'dimas.passive',
            // roster-jonas-yara.test.ts
            ...['jonas', 'yara'].flatMap((id) => ['passive', 'supreme', 'deficiency'].map((k) => `${id}.${k}`)),
            // roster-novos.test.ts
            ...['nilo', 'lia', 'rita', 'ari', 'vera'].flatMap((id) => ['passive', 'supreme', 'deficiency'].map((k) => `${id}.${k}`)),
        ]);
        const claimed = (field) => new Set(ROSTER.flatMap((c) => ['passive', 'supreme', 'deficiency'].filter((k) => c[k].implemented[field]).map((k) => `${c.id}.${k}`)));
        expect(claimed('sim')).toEqual(covered);
        // ui: prova por efeito em apps/arena/test/roster-ui.test.ts. ui sem sim nao existe.
        for (const k of claimed('ui'))
            expect(claimed('sim').has(k), k).toBe(true);
    });
});
