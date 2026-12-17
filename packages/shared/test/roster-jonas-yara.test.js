// Jonas e Yara: os 6 efeitos. Cada teste falha se o efeito sair do sim (prova de mutacao no PR).
import { beforeAll, describe, expect, it } from 'vitest';
import { Match, initPhysics, PHYSICS, ROSTER, SUPREME, } from '../src/index.js';
beforeAll(async () => { await initPhysics(); });
const S = PHYSICS.tickHz;
const make = (cast, over = {}) => new Match({
    seed: 42, seats: cast.map((character) => ({ character })), mode: 'SURVIVAL', difficulty: 'PLENO', episode: 2, theme: 'datacenter', ...over,
});
const mods = (id) => ROSTER.find((c) => c.id === id).modifiers;
const charged = (m, i) => { m.seats[i].charge = 1; };
const send = (m, i, cmd) => { m.push(i, cmd); m.step(); };
const until = (m, ok, max = 60 * S, each) => {
    for (let i = 0; i < max; i++) {
        if (ok())
            return;
        each?.();
        m.step();
    }
    throw new Error('condicao nao chegou');
};
/** Hard drop ate a vaga somar `n` pousos. */
const landTo = (m, i, n) => until(m, () => m.seats[i].lands >= n, 120 * S, () => m.push(i, { t: 'hard' }));
const damping = (m, i) => m.seats[i].landed.map((b) => [b.linearDamping(), b.angularDamping()]);
describe('Jonas: Abracadeira Certeira (a cada 4 pousos)', () => {
    const g = mods('jonas').cableTie;
    it('o 4o pouso fica amortecido 1,5 s e so ele; depois volta a 0', () => {
        const m = make(['jonas']);
        const s = m.seats[0];
        landTo(m, 0, g.every - 1);
        m.step();
        expect(damping(m, 0).flat().every((x) => x === 0)).toBe(true);
        landTo(m, 0, g.every);
        const tiedNow = s.landed[s.landed.length - 1];
        expect([tiedNow.linearDamping(), tiedNow.angularDamping()]).toEqual([g.linearDamping, g.angularDamping]);
        for (const b of s.landed)
            if (b !== tiedNow)
                expect(b.linearDamping()).toBe(0);
        m.run(g.seconds * S);
        expect([tiedNow.linearDamping(), tiedNow.angularDamping()]).toEqual([0, 0]);
        m.free();
    });
    it('duas abracadeiras seguidas: o primeiro bloco segue amortecido ate o proprio prazo', () => {
        const m = make(['jonas']);
        const s = m.seats[0];
        landTo(m, 0, g.every);
        const first = s.landed[s.landed.length - 1];
        s.lands = 2 * g.every - 1; // o proximo pouso laca de novo dentro do 1,5 s do primeiro
        landTo(m, 0, 2 * g.every);
        const second = s.landed[s.landed.length - 1];
        expect(second).not.toBe(first);
        expect(s.landed).toContain(first);
        expect(first.linearDamping()).toBe(g.linearDamping);
        expect(second.linearDamping()).toBe(g.linearDamping);
        m.free();
    });
    it('sem Jonas o 4o pouso nao amortece', () => {
        const m = make([null]);
        landTo(m, 0, g.every);
        expect(damping(m, 0).flat().every((x) => x === 0)).toBe(true);
        m.free();
    });
});
describe('Jonas: Chamado Urgente (a cada 10 pousos)', () => {
    const d = mods('jonas').maintAlert;
    it('no 10o pouso os comandos travam 0,8 s; no 9o nao', () => {
        const m = make(['jonas']);
        const s = m.seats[0];
        landTo(m, 0, d.every - 1);
        expect(s.lockedTicks).toBe(0);
        landTo(m, 0, d.every);
        expect(s.lockedTicks).toBe(Math.round(d.seconds * S));
        const x = s.active.body.translation().x;
        send(m, 0, { t: 'move', dx: 1, dz: 0 });
        expect(s.active.body.translation().x).toBe(x);
        m.run(Math.round(d.seconds * S));
        expect(s.lockedTicks).toBe(0);
        m.free();
    });
    it('sem Jonas o 10o pouso nao trava', () => {
        const m = make([null]);
        landTo(m, 0, d.every);
        expect(m.seats[0].lockedTicks).toBe(0);
        m.free();
    });
});
describe('Jonas: Organizacao de Cabos', () => {
    it('light: a torre inteira amortece por 3 s e o giro perde mais velocidade', () => {
        const g = mods('jonas').cableTie;
        const spin = (cast) => {
            const m = make(['jonas']);
            landTo(m, 0, 2);
            m.run(S);
            if (cast) {
                charged(m, 0);
                send(m, 0, { t: 'magic', side: 'light' });
                expect(damping(m, 0)).toEqual(m.seats[0].landed.map(() => [g.linearDamping, g.angularDamping]));
            }
            else
                m.step();
            const b = m.seats[0].landed[0];
            b.setAngvel({ x: 0, y: 3, z: 0 }, true);
            m.run(S / 4);
            const w = Math.abs(b.angvel().y);
            if (cast) {
                m.run(SUPREME.jonas.organizeSeconds * S);
                expect(damping(m, 0).flat().every((x) => x === 0)).toBe(true);
            }
            m.free();
            return w;
        };
        expect(spin(true)).toBeLessThan(spin(false) * 0.8);
    });
    it('dark: a peca ativa do alvo vai para o meio do pedestal e sai com snap', () => {
        const m = make(['jonas', null]);
        const t = m.seats[1];
        m.step();
        for (let i = 0; i < 2; i++) {
            send(m, 1, { t: 'move', dx: 1, dz: 0 });
            m.run(PHYSICS.inputCooldownTicks);
        }
        const p = t.active;
        expect(p.body.translation().x - t.originX).toBeCloseTo(2 * PHYSICS.gridStep, 6);
        charged(m, 0);
        send(m, 0, { t: 'magic', side: 'dark', target: 1 });
        expect(t.active).toBe(p);
        expect(p.body.translation().x).toBe(t.originX);
        const snap = m.snapshot().seats[1].bodies.find((b) => b.pos.x === 0 && b.snap);
        expect(snap).toBeDefined();
        m.free();
    });
});
describe('Yara', () => {
    it('Calculo Estrutural: o bloco pousado tem +25% de atrito', () => {
        const friction = (c) => {
            const m = make([c]);
            landTo(m, 0, 1);
            const f = m.seats[0].landed[0].collider(0).friction();
            m.free();
            return f;
        };
        expect(friction('yara') / friction(null)).toBeCloseTo(mods('yara').landFrictionMul, 6);
    });
    it('Acabamento Impecavel: hard drop 30% mais lento (a mesma queda leva mais ticks)', () => {
        const ticks = (c) => {
            const m = make([c]);
            m.step();
            const s = m.seats[0];
            let n = 0;
            until(m, () => s.lands >= 1, 60 * S, () => { m.push(0, { t: 'hard' }); n++; });
            expect(m.fallSpeed({ ...s, hard: true })).toBeCloseTo(PHYSICS.hardDropSpeed * (c ? mods(c).hardDropMul ?? 1 : 1), 6);
            m.free();
            return n;
        };
        expect(ticks('yara')).toBeGreaterThan(ticks(null));
    });
    it('Planta Aprovada light: ganha 1 escudo (maximo 1) e o escudo anula a magia dark seguinte', () => {
        const m = make(['yara', 'brisa']);
        expect(m.seats[0].shields).toBe(0);
        charged(m, 0);
        send(m, 0, { t: 'magic', side: 'light' });
        expect(m.seats[0].shields).toBe(SUPREME.yara.maxShields);
        expect(m.snapshot().seats[0].magic.shield).toBe(true);
        m.seats[0].magicCooldown = 0;
        charged(m, 0);
        send(m, 0, { t: 'magic', side: 'light' });
        expect(m.seats[0].shields).toBe(SUPREME.yara.maxShields);
        charged(m, 1);
        send(m, 1, { t: 'magic', side: 'dark', target: 0 });
        expect(m.snapshot().events.map((e) => e.type)).toContain('blocked');
        expect(m.seats[0].fx.has('rotation-lock')).toBe(false);
        m.free();
    });
    it('Planta Aprovada dark: a proxima peca do alvo vira S', () => {
        const nextKind = (cast) => {
            const m = make(['yara', null]);
            m.step();
            if (cast) {
                charged(m, 0);
                send(m, 0, { t: 'magic', side: 'dark', target: 1 });
            }
            const t = m.seats[1];
            const before = t.piecesSpawned;
            until(m, () => t.piecesSpawned !== before, 60 * S, () => m.push(1, { t: 'hard' }));
            const k = t.active.kind;
            m.free();
            return k;
        };
        expect(nextKind(false)).not.toBe(SUPREME.yara.darkPiece);
        expect(nextKind(true)).toBe(SUPREME.yara.darkPiece);
    });
});
describe('Jonas: prazo exato em passos de fisica', () => {
    const g = mods('jonas').cableTie;
    /** Conta os world.step em que `held()` e verdade (lido logo antes do passo). */
    const countHeld = (m, held) => {
        const box = { n: 0 };
        const orig = m.world.step.bind(m.world);
        m.world.step = (...a) => { if (held())
            box.n++; return orig(...a); };
        return box;
    };
    it('abracadeira: o bloco fica amortecido em exatamente 180 passos', () => {
        const m = make(['jonas']);
        const s = m.seats[0];
        landTo(m, 0, g.every - 1);
        m.step();
        const box = countHeld(m, () => s.landed.some((b) => b.linearDamping() === g.linearDamping));
        landTo(m, 0, g.every);
        m.run(g.seconds * S + 10);
        expect(Math.round(g.seconds * S)).toBe(180);
        expect(box.n).toBe(180);
        m.free();
    });
    it('organizacao: a torre fica amortecida em exatamente 360 passos', () => {
        const m = make(['jonas']);
        landTo(m, 0, 2);
        m.run(S);
        const b = m.seats[0].landed[0];
        const box = countHeld(m, () => b.linearDamping() === g.linearDamping);
        charged(m, 0);
        send(m, 0, { t: 'magic', side: 'light' });
        m.run(SUPREME.jonas.organizeSeconds * S + 10);
        expect(Math.round(SUPREME.jonas.organizeSeconds * S)).toBe(360);
        expect(box.n).toBe(360);
        m.free();
    });
});
