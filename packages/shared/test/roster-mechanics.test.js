// Round 2 (review #16-#19): efeitos mecanicos do elenco. Cada teste falha se o efeito sair do sim.
import RAPIER from '@dimforge/rapier3d-deterministic-compat';
import { beforeAll, describe, expect, it } from 'vitest';
import { Match, initPhysics, PHYSICS, ROSTER } from '../src/index.js';
beforeAll(async () => { await initPhysics(); });
const solo = (c, over = {}) => new Match({
    seed: 42, seats: [{ character: c }], mode: 'SURVIVAL', difficulty: 'PLENO', episode: 2, theme: 'datacenter', ...over,
});
const S = PHYSICS.tickHz;
const tiltZ = (deg) => {
    const h = (deg * Math.PI) / 360;
    return { x: 0, y: 0, z: Math.sin(h), w: Math.cos(h) };
};
const flag = (m, seat, id) => m.snapshot().seats[seat].effects.find((e) => e.id === id);
const mods = (id) => ROSTER.find((c) => c.id === id).modifiers;
/** Pousa a 1a peca e deixa assentar. */
const settle = (m) => { while (m.seats[0].landed.length === 0)
    m.step(); m.run(S / 2); };
describe('Brisa: Gestao de Crise (torre > 12 graus)', () => {
    const g = mods('brisa').tiltGuard;
    it('inclinacao = media ponderada pela massa do angulo do eixo y de cada corpo pousado', () => {
        const m = solo('brisa');
        settle(m);
        m.seats[0].landed[0].setRotation(tiltZ(20), true);
        expect(m.towerTilt(m.seats[0])).toBeCloseTo(20, 4);
        m.free();
    });
    it('acima de 12 graus: amortecimento real por 2 s, depois volta a 0; recarga de 12 s', () => {
        const m = solo('brisa');
        const s = m.seats[0];
        settle(m);
        // Corpos podem cair e sumir em 12 s: sempre inclina e le os pousados de agora.
        const tilt = () => { for (const b of s.landed)
            b.setRotation(tiltZ(20), true); };
        const damping = () => s.landed.map((b) => [b.linearDamping(), b.angularDamping()]);
        tilt();
        m.step();
        expect(damping()).toEqual(s.landed.map(() => [g.linearDamping, g.angularDamping]));
        expect(flag(m, 0, 'crisis')?.ticksLeft).toBe(g.seconds * S - 1);
        m.run(g.seconds * S);
        expect(damping()).toEqual(s.landed.map(() => [0, 0]));
        expect(flag(m, 0, 'crisis')).toBeUndefined();
        // Ainda na recarga: inclinar de novo nao liga.
        tilt();
        m.step();
        expect(flag(m, 0, 'crisis')).toBeUndefined();
        // Passada a recarga (12 s desde a ativacao): liga de novo.
        m.run((g.cooldownSeconds - g.seconds) * S - 2);
        tilt();
        m.step();
        expect(flag(m, 0, 'crisis')?.ticksLeft).toBe(g.seconds * S - 1);
        expect(s.landed[0].angularDamping()).toBe(g.angularDamping);
        m.free();
    });
    it('amortece de verdade: o mesmo giro perde mais velocidade que sem Brisa', () => {
        const spin = (c) => {
            const m = solo(c);
            settle(m);
            const b = m.seats[0].landed[0];
            b.setRotation(tiltZ(20), true);
            m.step();
            b.setAngvel({ x: 0, y: 3, z: 0 }, true);
            m.run(S / 4);
            const w = Math.abs(b.angvel().y);
            m.free();
            return w;
        };
        expect(spin('brisa')).toBeLessThan(spin(null) * 0.8);
    });
    it('abaixo de 12 graus nao liga (vizinho 11 graus)', () => {
        const m = solo('brisa');
        settle(m);
        const b = m.seats[0].landed[0];
        b.setRotation(tiltZ(11), true);
        m.step();
        expect(b.angularDamping()).toBe(0);
        m.free();
    });
});
describe('Ivo: Snap to Grid / Fora da Grade', () => {
    const g = mods('ivo').gridSnap;
    it('pouso alinhado (no pedestal) ganha +40% de atrito', () => {
        const fric = (c) => {
            const m = solo(c);
            settle(m);
            const f = m.seats[0].landed[0].collider(0).friction();
            m.free();
            return f;
        };
        expect(fric('ivo') / fric(null)).toBeCloseTo(1.4, 6);
    });
    /** Desloca a 1a peca pousada em x antes da 2a pousar sobre ela. */
    const misalign = (c, shift) => {
        const m = solo(c);
        const s = m.seats[0];
        settle(m);
        const b = s.landed[0];
        const t = b.translation();
        b.setTranslation({ x: t.x + shift, y: t.y, z: t.z }, true);
        while (s.landed.length < 2)
            m.step();
        return m;
    };
    it('pouso torto (0,2 fora da grade do apoio): sem bonus e tremor de 2 s', () => {
        const m = misalign('ivo', 0.2);
        const top = m.seats[0].landed[1];
        expect(top.collider(0).friction()).toBeCloseTo(PHYSICS.baseFriction, 6);
        // O 1o pulso sai no proprio tick do pouso.
        expect(flag(m, 0, 'pixel-tremor')?.ticksLeft).toBe(g.tremorSeconds * S - 1);
        m.run(g.tremorSeconds * S);
        expect(flag(m, 0, 'pixel-tremor')).toBeUndefined();
        m.free();
    });
    it('vizinhos: 0,04 fora conta alinhado; 0,06 fora conta torto', () => {
        const a = misalign('ivo', 0.04);
        expect(flag(a, 0, 'pixel-tremor')).toBeUndefined();
        expect(a.seats[0].landed[1].collider(0).friction()).toBeCloseTo(PHYSICS.baseFriction * 1.4, 6);
        a.free();
        const b = misalign('ivo', 0.06);
        expect(flag(b, 0, 'pixel-tremor')).toBeDefined();
        b.free();
    });
    it('o tremor empurra de verdade: a peca de cima ganha velocidade lateral', () => {
        const vx = (c) => {
            const m = misalign(c, 0.2);
            const top = m.seats[0].landed[1];
            let max = 0;
            for (let i = 0; i < g.tremorSeconds * S; i++) {
                m.step();
                max = Math.max(max, Math.abs(top.linvel().x));
            }
            m.free();
            return max;
        };
        expect(vx('ivo')).toBeGreaterThan(vx(null) + g.tremorImpulse / 2);
    });
});
describe('Otto: Versatilidade', () => {
    it('abaixo da metade da meta: +20% de massa', () => {
        const mass = (c) => {
            const m = solo(c, { mode: 'RACE' });
            settle(m);
            const v = m.seats[0].landed[0].mass();
            m.free();
            return v;
        };
        expect(mass('otto') / mass(null)).toBeCloseTo(1.2, 3);
    });
    it('com a torre acima da metade da meta: move/gira 20% mais rapido', () => {
        const m = solo('otto', { mode: 'RACE' });
        const s = m.seats[0];
        const low = m.cooldownTicks(s);
        expect(low).toBe(PHYSICS.inputCooldownTicks);
        while (m.towerHeight(s) < m.mode.goalHeight / 2) {
            m.push(0, { t: 'hard' });
            m.step();
        }
        expect(m.cooldownTicks(s)).toBe(Math.round(PHYSICS.inputCooldownTicks / 1.2));
        // Controle real: mais passos de 0,5 m no mesmo tempo que sem o efeito.
        const x0 = s.active.body.translation().x;
        for (let i = 0; i < 56; i++) {
            m.push(0, { t: 'move', dx: -1, dz: 0 });
            m.step();
        }
        expect(x0 - s.active.body.translation().x).toBeCloseTo(8 * PHYSICS.gridStep, 6);
        m.free();
    });
    it('sem Otto a torre alta nao muda a espera', () => {
        const m = solo(null, { mode: 'RACE' });
        const s = m.seats[0];
        while (m.towerHeight(s) < m.mode.goalHeight / 2) {
            m.push(0, { t: 'hard' });
            m.step();
        }
        expect(m.cooldownTicks(s)).toBe(PHYSICS.inputCooldownTicks);
        m.free();
    });
});
describe('Hugo: Revisao de ADR', () => {
    const g = mods('hugo').hardDropLock;
    /** Hard drop em cada peca ate a N-esima nascer. */
    const reach = (m, n) => {
        const s = m.seats[0];
        while (s.piecesSpawned < n) {
            m.push(0, { t: 'hard' });
            m.step();
        }
    };
    it('a peca hardDropLock.every segura o hard drop nos primeiros segundos de queda', () => {
        const m = solo('hugo');
        const s = m.seats[0];
        reach(m, g.every);
        const body = s.active.body;
        expect(flag(m, 0, 'adr-review')?.ticksLeft).toBe(g.seconds * S);
        m.push(0, { t: 'hard' });
        const half = (g.seconds * S) / 2;
        m.run(half);
        expect(s.active.body).toBe(body);
        expect(m.fallSpeed(s)).toBeLessThan(PHYSICS.hardDropSpeed);
        m.run(g.seconds * S - half);
        expect(flag(m, 0, 'adr-review')).toBeUndefined();
        m.push(0, { t: 'hard' });
        m.step();
        expect(m.fallSpeed(s)).toBe(PHYSICS.hardDropSpeed);
        m.free();
    });
    it('vizinhos: as pecas antes e depois aceitam hard drop na hora', () => {
        for (const n of [g.every - 1, g.every + 1]) {
            const m = solo('hugo');
            reach(m, n);
            m.push(0, { t: 'hard' });
            m.step();
            expect(m.fallSpeed(m.seats[0])).toBe(PHYSICS.hardDropSpeed);
            m.free();
        }
    });
});
describe('flags so do sim (desenho no round 3)', () => {
    it('Bento: json-terminal sempre ligado (ticksLeft -1 = permanente), so na vaga dele', () => {
        const m = new Match({
            seed: 42, seats: [{ character: 'bento' }, { character: null }], mode: 'SURVIVAL', difficulty: 'PLENO', episode: 2, theme: 'datacenter',
        });
        m.run(S);
        expect(flag(m, 0, 'json-terminal')).toEqual({ id: 'json-terminal', ticksLeft: -1 });
        expect(flag(m, 1, 'json-terminal')).toBeUndefined();
        m.free();
    });
    it('Ciro: marca corpos de todas as torres com giro acima do limiar, por 0,5 s', () => {
        const g = mods('ciro').stressVision;
        const m = new Match({
            seed: 42, seats: [{ character: 'ciro' }, { character: null }], mode: 'SURVIVAL', difficulty: 'PLENO', episode: 2, theme: 'datacenter',
        });
        while (m.seats[1].landed.length === 0)
            m.step();
        m.run(S / 2);
        const rival = m.seats[1].landed[0];
        const id = m.snapshot().seats[1].bodies[0].id;
        const stress = () => m.snapshot().seats[0].effects.find((e) => e.id === `stress:${id}`);
        expect(stress()).toBeUndefined();
        // Logo abaixo do limiar: nada.
        rival.setAngvel({ x: 0, y: g.angularSpeed * 0.9, z: 0 }, true);
        m.step();
        expect(stress()).toBeUndefined();
        rival.setAngvel({ x: 0, y: g.angularSpeed * 2, z: 0 }, true);
        m.step();
        expect(stress()?.ticksLeft).toBe(g.holdSeconds * S);
        // Para o giro de vez: a marca dura exatamente holdSeconds.
        rival.setAngvel({ x: 0, y: 0, z: 0 }, true);
        rival.setBodyType(RAPIER.RigidBodyType.Fixed, true);
        m.run(g.holdSeconds * S - 1);
        expect(stress()?.ticksLeft).toBe(1);
        m.step();
        expect(stress()).toBeUndefined();
        // A vaga sem Ciro nao ve nada.
        expect(m.snapshot().seats[1].effects).toEqual([]);
        m.free();
    });
});
describe('determinismo com o elenco inteiro', () => {
    it('7 vagas, 7 personagens com efeitos novos, mesmos inputs = mesmo estado', () => {
        const cast = ['brisa', 'ivo', 'otto', 'hugo', 'bento', 'ciro', 'tavio'];
        const play = () => {
            const m = new Match({
                seed: 7, seats: cast.map((character) => ({ character })), mode: 'RACE', difficulty: 'FRIDAY_18H', episode: 1, theme: 'datacenter',
            });
            for (let i = 0; i < 900; i++) {
                m.seats.forEach((_, k) => {
                    if ((i + k) % 40 === 0)
                        m.push(k, { t: 'move', dx: (i + k) % 80 === 0 ? 1 : -1, dz: 1 });
                    if ((i + k) % 90 === 0)
                        m.push(k, { t: 'hard' });
                });
                m.step();
            }
            const f = m.fingerprint() + JSON.stringify(m.snapshot().seats.map((s) => s.effects));
            m.free();
            return f;
        };
        expect(play()).toBe(play());
    });
});
