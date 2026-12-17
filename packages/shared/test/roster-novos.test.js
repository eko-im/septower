// Elenco novo (a partir do Nilo): cada efeito tem teste que falha sem ele (prova de mutacao no PR).
import { beforeAll, describe, expect, it } from 'vitest';
import { Match, PIECE_CELLS, bestPlacement, initPhysics, PHYSICS, SUPREME, resolveModifiers, rotateCells, } from '../src/index.js';
beforeAll(async () => { await initPhysics(); });
const S = PHYSICS.tickHz;
const make = (cast, over = {}) => new Match({
    seed: 42, seats: cast.map((character) => ({ character })), mode: 'SURVIVAL', difficulty: 'PLENO', episode: 2, theme: 'datacenter', ...over,
});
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
/** Hard drop ate a peca ativa da vaga trocar (pousou ou caiu). */
const nextPiece = (m, i) => {
    const before = m.seats[i].active;
    until(m, () => m.seats[i].active !== before, 60 * S, () => m.push(i, { t: 'hard' }));
};
/** Espera (ticks) depois de um mover, na vaga 0. */
const moveWait = (c, over = {}) => {
    const m = make([c], over);
    send(m, 0, { t: 'move', dx: 1, dz: 0 });
    const w = m.seats[0].cooldown;
    m.free();
    return w;
};
describe('Nilo (SA)', () => {
    const mods = resolveModifiers('nilo');
    it('Desenho de Solucao: ve 2 pecas na fila; sem Nilo, 1', () => {
        const a = make(['nilo']), b = make([null]);
        expect(mods.previewCount).toBe(2);
        expect(a.seats[0].queue).toHaveLength(2);
        expect(b.seats[0].queue).toHaveLength(1);
        a.free();
        b.free();
    });
    it('Prova de Conceito (light): a proxima peca vira O, no lugar da peca da fila', () => {
        const m = make(['nilo']);
        const s = m.seats[0];
        s.queue[0] = 'T'; // a peca natural seria T: so a magia traz o O
        charged(m, 0);
        send(m, 0, { t: 'magic', side: 'light' });
        expect(s.charge).toBe(0);
        nextPiece(m, 0);
        expect(s.active.kind).toBe(SUPREME.nilo.lightPiece);
        m.free();
    });
    it('Refatoracao (dark): a peca ativa do alvo sobe 3 m e sai com snap', () => {
        const lift = (cast) => {
            const m = make(['nilo', null]);
            const t = m.seats[1];
            m.run(S / 2);
            const y0 = t.active.body.translation().y;
            if (cast) {
                charged(m, 0);
                send(m, 0, { t: 'magic', side: 'dark', target: 1 });
            }
            else
                m.step();
            const dy = t.active.body.translation().y - y0;
            const snap = m.snapshot().seats[1].bodies.at(-1).snap === true;
            m.free();
            return { dy, snap };
        };
        const hit = lift(true), calm = lift(false);
        expect(hit.dy - calm.dy).toBeCloseTo(SUPREME.nilo.liftMeters, 5);
        expect(hit.snap).toBe(true);
        expect(calm.snap).toBe(false);
    });
    it('Comite de Arquitetura: espera entre movimentos 15% maior (9 ticks, nao 8)', () => {
        expect(moveWait('nilo')).toBe(Math.round(PHYSICS.inputCooldownTicks * mods.inputCooldownMul));
        expect(moveWait(null)).toBe(PHYSICS.inputCooldownTicks);
        expect(moveWait('nilo')).toBeGreaterThan(moveWait(null));
    });
});
describe('Lia (BA)', () => {
    const mods = resolveModifiers('lia');
    it('Requisito Bem Escrito: cada pouso conta +25% para a carga', () => {
        const progress = (c) => {
            const m = make([c]);
            const s = m.seats[0];
            s.charge = 0; // com carga cheia o pouso nao conta
            until(m, () => s.lands >= 1, 60 * S, () => m.push(0, { t: 'hard' }));
            const p = s.chargeProgress / m.mode.chargePerLand;
            m.free();
            return p;
        };
        expect(progress('lia')).toBeCloseTo(mods.chargeMul, 6);
        expect(progress(null)).toBeCloseTo(1, 6);
    });
    it('Mudanca de Requisito (light): a peca da vez troca com a 1a da fila, sem contar peca nova', () => {
        const m = make(['lia']);
        const s = m.seats[0];
        const now = s.active.kind;
        const swap = now === 'T' ? 'L' : 'T';
        s.queue[0] = swap;
        const spawned = s.piecesSpawned;
        charged(m, 0);
        send(m, 0, { t: 'magic', side: 'light' });
        expect(s.charge).toBe(0);
        expect(s.active.kind).toBe(swap);
        expect(s.queue[0]).toBe(now);
        expect(s.piecesSpawned).toBe(spawned);
        m.free();
    });
    it('Requisito Mudou (dark): a peca ativa do alvo gira 90 graus (z)', () => {
        const turn = (cast) => {
            const m = make(['lia', null]);
            const t = m.seats[1];
            m.run(S / 2);
            const piece = t.active;
            const before = piece.cells.map((c) => [...c]);
            if (cast) {
                charged(m, 0);
                send(m, 0, { t: 'magic', side: 'dark', target: 1 });
            }
            else
                m.step();
            expect(t.active).toBe(piece);
            const out = { before, after: piece.cells.map((c) => [...c]) };
            m.free();
            return out;
        };
        const key = (cells) => cells.map((c) => c.join(',')).sort().join(';');
        const hit = turn(true), calm = turn(false);
        let want = hit.before;
        for (let i = 0; i < SUPREME.lia.darkTurns; i++)
            want = rotateCells(want, 'z', 1);
        expect(key(hit.after)).toBe(key(want.map((c) => [...c])));
        expect(key(hit.after)).not.toBe(key(hit.before));
        expect(key(calm.after)).toBe(key(calm.before));
    });
    it('So Mais um Detalhe: soft drop 25% mais lento; queda normal igual', () => {
        const fall = (c, soft) => {
            const m = make([c]);
            m.seats[0].soft = soft;
            const v = m.fallSpeed(m.seats[0]);
            m.free();
            return v;
        };
        expect(fall('lia', true) / fall(null, true)).toBeCloseTo(mods.softDropMul, 6);
        expect(fall('lia', false)).toBe(fall(null, false));
    });
});
describe('Rita (suporte)', () => {
    const mods = resolveModifiers('rita');
    const key = (cells) => cells.map((c) => c.join(',')).sort().join(';');
    /** Espera (ticks) depois de um comando, na vaga 0. */
    const wait = (c, cmd) => {
        const m = make([c]);
        send(m, 0, cmd);
        const w = m.seats[0].cooldown;
        m.free();
        return w;
    };
    it('Script Pronto: girar espera 40% menos; mover espera igual', () => {
        const rot = { t: 'rotate', axis: 'z', dir: 1 };
        expect(wait('rita', rot)).toBe(Math.round(PHYSICS.inputCooldownTicks * mods.rotateCooldownMul));
        expect(wait(null, rot)).toBe(PHYSICS.inputCooldownTicks);
        expect(moveWait('rita')).toBe(moveWait(null));
    });
    it('Acesso Remoto (light): a peca da vez vai para o melhor encaixe (giro e coluna), com snap', () => {
        const place = (cast) => {
            const m = make(['rita']);
            const s = m.seats[0];
            m.run(S / 2);
            const p = s.active;
            const plan = bestPlacement(m, s);
            // O jogador levou a peca 2 m para longe do encaixe.
            const t = p.body.translation();
            p.body.setTranslation({ x: s.originX + (plan.x > 0 ? -2 : 2), y: t.y, z: t.z }, true);
            if (cast) {
                charged(m, 0);
                send(m, 0, { t: 'magic', side: 'light' });
                expect(s.charge).toBe(0);
            }
            else
                m.step();
            expect(s.active).toBe(p);
            const out = {
                x: p.body.translation().x - s.originX, cells: key(p.cells), planX: plan.x, planCells: key(plan.cells),
                snap: m.snapshot().seats[0].bodies.at(-1).snap === true,
            };
            m.free();
            return out;
        };
        const hit = place(true), calm = place(false);
        expect(hit.x).toBeCloseTo(hit.planX, 6);
        expect(hit.cells).toBe(hit.planCells);
        expect(hit.snap).toBe(true);
        expect(Math.abs(calm.x - calm.planX)).toBeGreaterThanOrEqual(2);
        expect(calm.snap).toBe(false);
    });
    it('Chamado Transferido (dark): a peca ativa do alvo vai para o hold dele', () => {
        const hold = (cast) => {
            const m = make(['rita', null]);
            const t = m.seats[1];
            m.run(S / 2);
            const piece = t.active;
            if (cast) {
                charged(m, 0);
                send(m, 0, { t: 'magic', side: 'dark', target: 1 });
            }
            else
                m.step();
            const out = { kind: piece.kind, held: t.holds[0], same: t.active === piece, spent: t.active.holdUsed };
            m.free();
            return out;
        };
        const hit = hold(true), calm = hold(false);
        expect(hit.held).toBe(hit.kind);
        expect(hit.same).toBe(false);
        expect(hit.spent).toBe(true);
        expect(calm.held).toBeNull();
        expect(calm.same).toBe(true);
    });
    it('Plantao Lotado: a peca nasce 1 m mais perto da torre', () => {
        const born = (c) => {
            const m = make([c]);
            const y = m.seats[0].active.body.translation().y;
            m.free();
            return y;
        };
        expect(mods.spawnLowerMeters).toBeGreaterThan(0);
        expect(born(null) - born('rita')).toBeCloseTo(mods.spawnLowerMeters, 6);
    });
});
describe('Ari (IA)', () => {
    const mods = resolveModifiers('ari');
    const key = (cells) => cells.map((c) => c.join(',')).sort().join(';');
    it('Autocompletar: a peca nasce no giro do melhor encaixe, na coluna em que nasce', () => {
        let turned = 0;
        for (const seed of [1, 2, 3]) {
            for (const kind of ['T', 'L', 'J', 'S', 'Z']) {
                for (const c of ['ari', null]) {
                    const m = make([c], { seed });
                    const s = m.seats[0];
                    s.queue[0] = kind;
                    // Queda normal ate pousar (sem hard drop: o bloco pousa assentado e a torre nao muda depois).
                    const first = s.active;
                    until(m, () => s.active !== first);
                    const p = s.active;
                    expect(p.kind).toBe(kind);
                    expect(p.body.translation().x).toBe(s.originX);
                    const born = key(p.cells);
                    p.cells = [...PIECE_CELLS[kind]];
                    const best = key(bestPlacement(m, s).cells);
                    if (c === null)
                        expect(born).toBe(key(PIECE_CELLS[kind]));
                    else {
                        expect(born).toBe(best);
                        if (born !== key(PIECE_CELLS[kind]))
                            turned++;
                    }
                    m.free();
                }
            }
        }
        expect(turned).toBeGreaterThan(0); // o teste morde: ao menos uma peca nasceu girada
    });
    it('Piloto Automatico (light): a peca da vez e a seguinte vao ao melhor encaixe e caem em hard drop; a terceira nao', () => {
        const m = make(['ari']);
        const s = m.seats[0];
        m.run(S / 2);
        const first = s.active;
        const plan = bestPlacement(m, s);
        expect(s.hard).toBe(false);
        charged(m, 0);
        send(m, 0, { t: 'magic', side: 'light' });
        expect(s.charge).toBe(0);
        expect(s.active).toBe(first);
        expect(s.hard).toBe(true);
        expect(first.body.translation().x - s.originX).toBeCloseTo(plan.x, 6);
        expect(key(first.cells)).toBe(key(plan.cells));
        expect(m.snapshot().seats[0].bodies.at(-1).snap).toBe(true);
        until(m, () => s.active !== first);
        const second = s.active;
        expect(s.hard).toBe(true);
        until(m, () => s.active !== second);
        expect(s.hard).toBe(false);
        m.free();
    });
    it('Prompt Injection (dark): esquerda e direita do alvo trocadas por 3 s', () => {
        const dx = (cast) => {
            const m = make(['ari', null]);
            const t = m.seats[1];
            m.run(S / 2);
            if (cast) {
                charged(m, 0);
                send(m, 0, { t: 'magic', side: 'dark', target: 1 });
            }
            else
                m.step();
            const left = t.fx.get('context-switch') ?? 0;
            until(m, () => t.cooldown === 0);
            const x0 = t.active.body.translation().x;
            send(m, 1, { t: 'move', dx: 1, dz: 0 });
            const out = { moved: t.active.body.translation().x - x0, left };
            m.free();
            return out;
        };
        const hit = dx(true), calm = dx(false);
        expect(hit.left).toBe(Math.round(SUPREME.ari.injectionSeconds * S));
        expect(hit.moved).toBeCloseTo(-PHYSICS.gridStep, 6);
        expect(calm.left).toBe(0);
        expect(calm.moved).toBeCloseTo(PHYSICS.gridStep, 6);
    });
    it('Janela de Contexto: sem hold; o comando hold nao troca a peca', () => {
        const a = make(['ari']), b = make([null]);
        expect(mods.holdSlots).toBe(0);
        expect(a.seats[0].holds).toHaveLength(0);
        const pa = a.seats[0].active, pb = b.seats[0].active;
        send(a, 0, { t: 'hold', slot: 0 });
        send(b, 0, { t: 'hold', slot: 0 });
        expect(a.seats[0].active).toBe(pa);
        expect(b.seats[0].active).not.toBe(pb);
        a.free();
        b.free();
    });
});
describe('Vera (administrativo)', () => {
    const mods = resolveModifiers('vera');
    it('Arquivo Organizado: comeca com O no hold e o hold traz o O; sem Vera, hold vazio', () => {
        const a = make(['vera']), b = make([null]);
        expect(mods.startHold).toBe('O');
        expect(a.seats[0].holds).toEqual(['O']);
        expect(b.seats[0].holds).toEqual([null]);
        const before = a.seats[0].active.kind;
        send(a, 0, { t: 'hold', slot: 0 });
        expect(a.seats[0].active.kind).toBe('O');
        expect(a.seats[0].holds).toEqual([before]);
        a.free();
        b.free();
    });
    it('Despacho (light): arquiva giro travado, previa falsa, contraste, esquerda/direita trocadas, gelatina, peca forcada e assinatura pendente', () => {
        const dirty = (cast) => {
            const m = make(['vera']);
            const s = m.seats[0];
            m.run(S / 2);
            for (const id of ['rotation-lock', 'fake-preview', 'low-contrast', 'context-switch'])
                s.fx.set(id, 5 * S);
            s.jellyNext = true;
            s.forcedNext = 'MEGA6';
            s.active.hardLockTicks = 2 * S;
            if (cast) {
                charged(m, 0);
                send(m, 0, { t: 'magic', side: 'light' });
                expect(s.charge).toBe(0);
            }
            else
                m.step();
            const out = { fx: [...s.fx.keys()].sort(), jelly: s.jellyNext, forced: s.forcedNext, lock: s.active.hardLockTicks };
            m.free();
            return out;
        };
        expect(dirty(true)).toEqual({ fx: [], jelly: false, forced: null, lock: 0 });
        expect(dirty(false)).toEqual({ fx: ['context-switch', 'fake-preview', 'low-contrast', 'rotation-lock'], jelly: true, forced: 'MEGA6', lock: 2 * S - 1 });
    });
    it('Falta Assinatura (dark): o alvo nao faz hard drop por 2 s e a queda rapida em curso para', () => {
        const drop = (cast) => {
            const m = make(['vera', null]);
            const t = m.seats[1];
            m.run(S / 2);
            send(m, 1, { t: 'hard' });
            expect(t.hard).toBe(true);
            if (cast) {
                charged(m, 0);
                send(m, 0, { t: 'magic', side: 'dark', target: 1 });
            }
            else
                m.step();
            const out = { hard: t.hard, lock: t.active.hardLockTicks, flag: m.snapshot().seats[1].effects.some((e) => e.id === 'adr-review') };
            m.free();
            return out;
        };
        expect(drop(true)).toEqual({ hard: false, lock: Math.round(SUPREME.vera.signatureSeconds * S) - 1, flag: true });
        expect(drop(false)).toEqual({ hard: true, lock: 0, flag: false });
    });
    it('Aguardando Protocolo: nao ve a fila; sem Vera, 1 peca; as pecas seguem chegando', () => {
        const a = make(['vera']), b = make([null]);
        expect(mods.previewCount).toBe(0);
        expect(a.seats[0].queue).toHaveLength(0);
        expect(a.snapshot().seats[0].queue).toEqual([]);
        expect(b.seats[0].queue).toHaveLength(1);
        nextPiece(a, 0);
        expect(a.seats[0].active).not.toBeNull();
        expect(a.seats[0].queue).toHaveLength(0);
        a.free();
        b.free();
    });
});
