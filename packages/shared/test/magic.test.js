// Round 3 (docs/0002 secoes 3-6): economia de magia, os 10 supremos e a magia dark recebida.
// Cada supremo tem 1 teste numerico por metade; cada um falha se o efeito sair do sim.
import { beforeAll, describe, expect, it } from 'vitest';
import { Match, initPhysics, matchRules, MAGIC, MODES, PHYSICS, SUPREME, } from '../src/index.js';
beforeAll(async () => { await initPhysics(); });
const S = PHYSICS.tickHz;
const make = (cast, over = {}) => new Match({
    seed: 42, seats: cast.map((character) => ({ character })), mode: 'SURVIVAL', difficulty: 'PLENO', episode: 2, theme: 'datacenter', ...over,
});
const flag = (m, seat, id) => m.snapshot().seats[seat].effects.find((e) => e.id === id);
const charged = (m, i) => { m.seats[i].charge = 1; };
const send = (m, i, cmd) => { m.push(i, cmd); m.step(); };
const dark = (m, from, to) => send(m, from, { t: 'magic', side: 'dark', target: to });
const light = (m, i) => send(m, i, { t: 'magic', side: 'light' });
/** Ate a vaga ter `n` corpos pousados (sem input). */
const landN = (m, i, n) => { until(m, () => m.seats[i].landed.length >= n); m.run(S / 2); };
/** Hard drop ate a proxima peca nascer; devolve a peca nova. */
const nextPiece = (m, i) => {
    const s = m.seats[i];
    const before = s.piecesSpawned;
    until(m, () => s.piecesSpawned !== before, 60 * S, () => m.push(i, { t: 'hard' }));
    return s.active;
};
/** Passo ate `ok()`; falha em vez de travar o teste. */
const until = (m, ok, max = 60 * S, each) => {
    for (let i = 0; i < max; i++) {
        if (ok())
            return;
        each?.();
        m.step();
    }
    throw new Error('condicao nao chegou');
};
const tiltZ = (deg) => {
    const h = (deg * Math.PI) / 360;
    return { x: 0, y: 0, z: Math.sin(h), w: Math.cos(h) };
};
describe('economia de magia (docs/0002 secao 3)', () => {
    it('1 carga a cada 8 pousos, maximo 1, recarga de 20 s sem contar pousos', () => {
        const m = make(['dimas'], { mode: 'RACE' });
        // Meta alta: a torre agora fica de pe e chegaria aos 12 m antes de a recarga acabar.
        // Economia base (docs/0002 secao 3): os modos tem a propria, testada abaixo.
        const startCharges = 0, chargePerLand = 1, magicCooldownSeconds = MAGIC.cooldownSeconds;
        m.mode = { ...m.mode, goalHeight: 1000, startCharges, chargePerLand, magicCooldownSeconds };
        const s = m.seats[0];
        s.charge = startCharges;
        const events = [];
        const drop = () => { nextPiece(m, 0); events.push(...m.snapshot().events.map((e) => e.type)); };
        for (let i = 0; i < MAGIC.piecesPerCharge - 1; i++)
            drop();
        expect(m.snapshot().seats[0].magic).toMatchObject({ charge: 0, progress: 7 });
        drop();
        expect(s.charge).toBe(1);
        expect(events.filter((e) => e === 'charge')).toHaveLength(1);
        drop(); // cheia: nao acumula
        expect([s.charge, s.chargeProgress]).toEqual([1, 0]);
        light(m, 0);
        expect(m.snapshot().seats[0].magic).toEqual({ charge: 0, progress: 0, cooldownTicks: MAGIC.cooldownSeconds * S, shield: true });
        drop();
        expect(s.chargeProgress).toBe(0); // na recarga, pouso nao conta
        until(m, () => s.magicCooldown === 0);
        drop();
        expect(s.chargeProgress).toBe(1);
        m.free();
    });
    it('RACE, SURVIVAL e PUZZLE: comecam com 1 carga, recarga de 1 s; RACE enche em 3 pousos (R13), as outras em 4 (auditoria r4, R10), PUZZLE PLENO em 2 (R15)', () => {
        const R = MODES.RACE;
        const m = make(['dimas'], { mode: 'RACE' });
        m.mode = { ...m.mode, goalHeight: 1000 };
        const s = m.seats[0];
        expect(s.charge).toBe(R.startCharges);
        light(m, 0);
        expect(m.snapshot().seats[0].magic).toMatchObject({ charge: 0, cooldownTicks: R.magicCooldownSeconds * S });
        until(m, () => s.magicCooldown === 0);
        const perCharge = Math.ceil(MAGIC.piecesPerCharge / R.chargePerLand);
        for (let i = 0; i < perCharge - 1; i++)
            nextPiece(m, 0);
        expect(s.charge).toBe(0);
        nextPiece(m, 0);
        expect(s.charge).toBe(1);
        expect(R).toMatchObject({ startCharges: 1, chargePerLand: 3, magicCooldownSeconds: 1 });
        expect(perCharge).toBe(3);
        // R13 (#33): STAFF recarga 3 s (1,88 -> 2,47 magia/jogador); Sexta 18h segue com 10 s (2,45).
        expect(matchRules('RACE', 'STAFF')).toMatchObject({ startCharges: 1, chargePerLand: 1, magicCooldownSeconds: 3 });
        expect(matchRules('RACE', 'FRIDAY_18H')).toMatchObject({ startCharges: 1, chargePerLand: 1, magicCooldownSeconds: 10 });
        expect(MODES.SURVIVAL).toMatchObject({ startCharges: 1, chargePerLand: 2, magicCooldownSeconds: 1 });
        // R10 (#33): a PUZZLE tambem dura ~15 s; com a economia base dava 0,52 magia/jogador.
        for (const d of ['INTERN', 'STAFF', 'FRIDAY_18H']) {
            expect(matchRules('PUZZLE', d), d).toMatchObject({ startCharges: 1, chargePerLand: 2, magicCooldownSeconds: 1 });
        }
        // R15 (#33): PUZZLE PLENO enche em 2 pousos (1,74 -> 2,36 magia/jogador). Vidas por dificuldade: R35 (difficulty-order.test.ts).
        expect(matchRules('PUZZLE', 'PLENO')).toMatchObject({ startCharges: 1, chargePerLand: 4, magicCooldownSeconds: 1, lives: 4 });
        expect(matchRules('PUZZLE', 'INTERN').lives).toBe(5);
        expect(matchRules('SURVIVAL', 'PLENO')).toEqual({ ...MODES.SURVIVAL, lives: 5 });
        m.free();
    });
    it('PUZZLE PLENO: a carga enche em 2 pousos (R15, #33)', () => {
        const m = make(['dimas'], { mode: 'PUZZLE', difficulty: 'PLENO' });
        const s = m.seats[0];
        expect(s.charge).toBe(1);
        light(m, 0);
        until(m, () => s.magicCooldown === 0);
        nextPiece(m, 0);
        expect(s.charge).toBe(0);
        nextPiece(m, 0);
        expect(s.charge).toBe(1);
        m.free();
    });
    it('vizinhos: sem carga, travado, alvo eliminado/finalizado/proprio/fora, 2x seguidas, Dorval light', () => {
        const m = make(['dorval', 'bento', 'brisa']);
        const [a] = m.seats;
        const hits = () => m.snapshot().events.filter((e) => e.type === 'hit').length;
        // sem carga (SURVIVAL comeca com MODES.SURVIVAL.startCharges)
        a.charge = 0;
        dark(m, 0, 1);
        expect(m.seats[1].forcedNext).toBeNull();
        // travado (429 / congelado): descarta e guarda a carga
        charged(m, 0);
        a.lockedTicks = 10;
        dark(m, 0, 1);
        expect([a.charge, m.seats[1].forcedNext]).toEqual([1, null]);
        a.lockedTicks = 0;
        // alvo proprio, fora da partida (6 com 3 vagas), eliminado, finalizado
        m.seats[1].eliminated = true;
        m.seats[2].finished = true;
        for (const t of [0, 6, 1, 2])
            dark(m, 0, t);
        expect(a.charge).toBe(1);
        m.seats[1].eliminated = false;
        // Dorval nao tem light
        light(m, 0);
        expect(a.charge).toBe(1);
        // 2x seguidas: so a 1a passa
        m.snapshot();
        m.push(0, { t: 'magic', side: 'dark', target: 1 });
        m.push(0, { t: 'magic', side: 'dark', target: 1 });
        m.step();
        expect([a.charge, hits()]).toEqual([0, 1]);
        m.free();
    });
    it('eventos cast + hit com lancador, alvo, metade e personagem', () => {
        const m = make(['ivo', null]);
        charged(m, 0);
        m.snapshot();
        dark(m, 0, 1);
        const ev = m.snapshot().events.filter((e) => e.type === 'cast' || e.type === 'hit');
        expect(ev).toEqual([
            { tick: 0, type: 'cast', from: 0, to: 1, side: 'dark', character: 'ivo' },
            { tick: 0, type: 'hit', from: 0, to: 1, side: 'dark', character: 'ivo' },
        ]);
        m.free();
    });
});
describe('supremos: light e dark', () => {
    it('Dorval dark: a proxima peca do alvo vira MEGA6', () => {
        const m = make(['dorval', null]);
        charged(m, 0);
        dark(m, 0, 1);
        expect(nextPiece(m, 1).kind).toBe('MEGA6');
        expect(nextPiece(m, 1).kind).not.toBe('MEGA6');
        m.free();
    });
    it('Brisa light: solda os ultimos blocos (distancia entre eles nao muda com empurrao)', () => {
        const gap = (cast) => {
            const m = make(['brisa']);
            landN(m, 0, 2);
            const a = m.seats[0].landed[0];
            const b = m.seats[0].landed[1];
            if (cast) {
                charged(m, 0);
                light(m, 0);
            }
            const d = () => Math.hypot(a.translation().x - b.translation().x, a.translation().y - b.translation().y);
            const d0 = d();
            // Puxa o de cima para cima: soldado, o de baixo sobe junto.
            b.setLinvel({ x: 0, y: 3, z: 0 }, true);
            m.run(S / 6);
            const out = Math.abs(d() - d0);
            m.free();
            return out;
        };
        expect(gap(true)).toBeLessThan(0.02);
        expect(gap(false)).toBeGreaterThan(0.2);
    });
    it('Brisa light em 2,5D: par soldado tombando na borda do pedestal por 10 s nao explode o solver', () => {
        // Regressao: com os eixos travados nos dois corpos da junta, a velocidade passava de 600 m/s.
        for (const dir of [1, -1]) {
            const m = make(['brisa']);
            const s = m.seats[0];
            landN(m, 0, 3);
            charged(m, 0);
            light(m, 0);
            for (const b of s.landed) {
                b.setLinvel({ x: dir * 4, y: 1, z: 0 }, true);
                b.setAngvel({ x: 0, y: 0, z: -dir * 3 }, true);
            }
            let maxSpeed = 0;
            let maxZ = 0;
            for (let i = 0; i < 10 * S; i++) {
                m.step();
                for (const b of s.landed) {
                    const t = b.translation();
                    const v = b.linvel();
                    expect(Number.isFinite(t.x + t.y + t.z + v.x + v.y + v.z)).toBe(true);
                    maxSpeed = Math.max(maxSpeed, Math.hypot(v.x, v.y, v.z));
                    maxZ = Math.max(maxZ, Math.abs(t.z));
                }
            }
            // Queda livre de 10 s fica perto de 100 m/s; explosao do solver passa de 300.
            expect(maxSpeed).toBeLessThan(150);
            // O giro em x ficou livre no 2,5D (com os 3 eixos travados o Rapier zera o atrito):
            // medido 0,067 m (dir 1) e 0,106 m (dir -1) em 10 s. Antes: 0,05. Segue perto do plano.
            expect(maxZ).toBeLessThan(0.15);
            m.free();
        }
    });
    it('Brisa dark: alvo nao gira por 4 s', () => {
        const m = make(['brisa', null]);
        charged(m, 0);
        dark(m, 0, 1);
        const cells = [...m.seats[1].active.cells];
        send(m, 1, { t: 'rotate', axis: 'z', dir: 1 });
        expect(m.seats[1].active.cells).toEqual(cells);
        expect(flag(m, 1, 'rotation-lock')?.ticksLeft).toBe(SUPREME.brisa.rotationLockSeconds * S - 1);
        m.run(SUPREME.brisa.rotationLockSeconds * S);
        send(m, 1, { t: 'rotate', axis: 'z', dir: 1 });
        expect(m.seats[1].active.cells).not.toEqual(cells);
        m.free();
    });
    it('Tavio light: o bloco mais inclinado volta a 0 graus e sai com snap', () => {
        const m = make(['tavio']);
        landN(m, 0, 1);
        const b = m.seats[0].landed[0];
        b.setRotation(tiltZ(30), true);
        expect(m.towerTilt(m.seats[0])).toBeCloseTo(30, 3);
        charged(m, 0);
        m.snapshot();
        light(m, 0);
        expect(m.towerTilt(m.seats[0])).toBeLessThan(0.5);
        expect(m.snapshot().seats[0].bodies[0].snap).toBe(true);
        expect(m.snapshot().seats[0].bodies[0].snap).toBeUndefined();
        m.free();
    });
    it('Tavio dark: flag fake-preview de 6 s no alvo', () => {
        const m = make(['tavio', null]);
        charged(m, 0);
        dark(m, 0, 1);
        expect(flag(m, 1, 'fake-preview')?.ticksLeft).toBe(SUPREME.tavio.fakePreviewSeconds * S);
        m.run(SUPREME.tavio.fakePreviewSeconds * S);
        expect(flag(m, 1, 'fake-preview')).toBeUndefined();
        m.free();
    });
    it('Hugo light: propria proxima peca vira I; dark: a do alvo vira NFR8', () => {
        const m = make(['hugo', null]);
        charged(m, 0);
        light(m, 0);
        expect(nextPiece(m, 0).kind).toBe('I');
        charged(m, 0);
        dark(m, 0, 1);
        const p = nextPiece(m, 1);
        expect(p.kind).toBe('NFR8');
        expect(p.cells).toHaveLength(8);
        expect(p.colliders).toHaveLength(1); // cubo 2x2x2 = 1 caixa (cellBoxes)
        m.free();
    });
    it('Ivo light: realinha x dos 2 blocos do topo a grade do apoio', () => {
        const m = make(['ivo']);
        landN(m, 0, 1);
        const b = m.seats[0].landed[0];
        const t = b.translation();
        // 0,2 m fora da grade a partir da celula exata (o pouso real deixa alguns mm de folga).
        const ox = m.seats[0].originX;
        const grid = ox + Math.round((t.x - ox) / PHYSICS.gridStep) * PHYSICS.gridStep;
        b.setTranslation({ x: grid + 0.2, y: t.y, z: t.z }, true);
        const off = () => {
            const d = b.translation().x - m.seats[0].originX;
            return Math.abs(d - Math.round(d / PHYSICS.gridStep) * PHYSICS.gridStep);
        };
        expect(off()).toBeCloseTo(0.2, 3);
        charged(m, 0);
        light(m, 0);
        expect(off()).toBeLessThan(0.01);
        m.free();
    });
    it('Ivo dark: flag low-contrast de 6 s no alvo', () => {
        const m = make(['ivo', null]);
        charged(m, 0);
        dark(m, 0, 1);
        expect(flag(m, 1, 'low-contrast')?.ticksLeft).toBe(SUPREME.ivo.lowContrastSeconds * S);
        m.free();
    });
    it('Zeno light: a peca para no ar por 2 s e atravessa bloco de lado', () => {
        const m = make(['zeno']);
        landN(m, 0, 1);
        const s = m.seats[0];
        const p = s.active;
        charged(m, 0);
        light(m, 0);
        expect(flag(m, 0, 'z-index')).toBeDefined();
        const y0 = p.body.translation().y;
        m.run(S / 2);
        expect(p.body.translation().y).toBe(y0);
        // Bloco pousado posto colado a direita da peca: sem z-index o passo seria recusado.
        const wall = s.landed[0];
        const t = p.body.translation();
        wall.setTranslation({ x: t.x + 3, y: t.y, z: 0 }, true);
        wall.setLinvel({ x: 0, y: 0, z: 0 }, true);
        wall.setGravityScale(0, true);
        for (let i = 0; i < 3; i++)
            send(m, 0, { t: 'move', dx: 1, dz: 0 }), m.run(PHYSICS.inputCooldownTicks);
        expect(p.body.translation().x).toBeCloseTo(t.x + 3 * PHYSICS.gridStep, 6);
        m.run(2 * S);
        expect(flag(m, 0, 'z-index')).toBeUndefined();
        expect(p.body.translation().y).toBeLessThan(y0);
        m.free();
    });
    it.each([false, true])('Zeno light: atravessa sem empurrar a torre (Hold: %s)', (hold) => {
        const m = make(['zeno']);
        landN(m, 0, 1);
        const s = m.seats[0];
        const original = s.active;
        charged(m, 0);
        light(m, 0);
        if (hold)
            send(m, 0, { t: 'hold', slot: 0 });
        const p = s.active;
        if (hold)
            expect(p).not.toBe(original);
        const wall = s.landed[0];
        const t = p.body.translation();
        wall.setTranslation({ x: t.x + 1, y: t.y, z: 0 }, true);
        wall.setLinvel({ x: 0, y: 0, z: 0 }, true);
        wall.setGravityScale(0, true);
        const x0 = wall.translation().x;
        for (let i = 0; i < 3; i++)
            send(m, 0, { t: 'move', dx: 1, dz: 0 }), m.run(PHYSICS.inputCooldownTicks);
        expect(Math.abs(wall.translation().x - x0)).toBeLessThan(0.01);
        m.free();
    });
    it('Zeno light + Hold: ao expirar dentro de um bloco, a peca nova volta ao proprio ponto livre', () => {
        const m = make(['zeno']);
        landN(m, 0, 1);
        const s = m.seats[0];
        charged(m, 0);
        light(m, 0);
        // A peca guardada anda 1 passo para a esquerda: o ponto livre dela fica em originX - 0,5.
        send(m, 0, { t: 'move', dx: -1, dz: 0 });
        m.run(PHYSICS.inputCooldownTicks);
        send(m, 0, { t: 'hold', slot: 0 });
        const p = s.active;
        const spawnX = p.body.translation().x;
        expect(spawnX).toBeCloseTo(s.originX, 6);
        // Obstaculo fixo onde a peca nova vai entrar em fase.
        const wall = s.landed[0];
        const t = p.body.translation();
        wall.setTranslation({ x: t.x + PHYSICS.gridStep, y: t.y, z: 0 }, true);
        wall.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
        wall.setLinvel({ x: 0, y: 0, z: 0 }, true);
        wall.setGravityScale(0, true);
        m.run(PHYSICS.inputCooldownTicks);
        send(m, 0, { t: 'move', dx: 1, dz: 0 });
        expect(p.body.translation().x).toBeCloseTo(spawnX + PHYSICS.gridStep, 6);
        until(m, () => flag(m, 0, 'z-index') === undefined);
        // Antes do #15 voltava ao ponto da peca guardada (originX - 0,5). Folga de 0,05 m: depois
        // de voltar a peca segue caindo e assenta pela fisica (medido 0,012 m).
        expect(Math.abs(p.body.translation().x - spawnX)).toBeLessThan(0.05);
        m.free();
    });
    it('snapshot(false) nao esvazia os eventos do proximo broadcast', () => {
        const m = make(['dimas']);
        charged(m, 0);
        light(m, 0);
        expect(m.snapshot(false).events).toEqual([]);
        expect(m.snapshot().events.map((e) => e.type)).toContain('cast');
        m.free();
    });
    it('Zeno dark: o bloco do topo do alvo ganha 2 m/s em x', () => {
        const m = make(['zeno', null]);
        landN(m, 1, 1);
        charged(m, 0);
        const b = m.seats[1].landed[0];
        m.push(0, { t: 'magic', side: 'dark', target: 1 });
        m.step();
        expect(b.linvel().x).toBeGreaterThan(SUPREME.zeno.pushSpeed * 0.8);
        m.free();
    });
    it('Bento light: ROLLBACK leva o bloco para a pose de 3 s atras', () => {
        const m = make(['bento']);
        landN(m, 0, 1);
        m.run(SUPREME.bento.rollbackSeconds * S);
        const b = m.seats[0].landed[0];
        const x0 = b.translation().x;
        b.setTranslation({ ...b.translation(), x: x0 + 1 }, true);
        m.run(10);
        charged(m, 0);
        light(m, 0);
        expect(b.translation().x).toBeCloseTo(x0, 2);
        expect(m.seats[0].history.length).toBeLessThanOrEqual(SUPREME.bento.rollbackSeconds * S);
        m.free();
    });
    it('Bento dark: congela os inputs do alvo por 1,5 s', () => {
        const m = make(['bento', null]);
        charged(m, 0);
        dark(m, 0, 1);
        // A vaga 1 roda depois da 0 no mesmo tick: ja contou 1 tick.
        expect(m.seats[1].lockedTicks).toBe(SUPREME.bento.freezeSeconds * S - 1);
        const x = m.seats[1].active.body.translation().x;
        send(m, 1, { t: 'move', dx: 1, dz: 0 });
        expect(m.seats[1].active.body.translation().x).toBe(x);
        m.free();
    });
    it('Bento dark no 3D (N3): na Sexta 18h sobra >= 1 s da peca depois do freeze', () => {
        // Pior caso: o freeze cai no tick em que a peca nasce, no nivel mais rapido (vida ~2,1 s).
        // Com o freeze de 1,5 s sobravam ~0,63 s para agir.
        const m = make(['bento', null], { difficulty: 'FRIDAY_18H' });
        const s = m.seats[1];
        const before = s.piecesSpawned;
        until(m, () => s.piecesSpawned !== before);
        const p = s.active;
        charged(m, 0);
        dark(m, 0, 1);
        expect(s.lockedTicks).toBe(SUPREME.bento.freezeSeconds3D * S - 1);
        until(m, () => s.lockedTicks === 0);
        let free = 0;
        while (s.active === p) {
            m.step();
            free++;
        }
        expect(free / S).toBeGreaterThanOrEqual(1);
        m.free();
    });
    it('Otto light (#59): viga sem nada da torre embaixo sai; com a torre de pe, fica', () => {
        const m = make(['otto']);
        landN(m, 0, 2);
        charged(m, 0);
        light(m, 0);
        const s = m.seats[0];
        m.run(S); // 1 s com a torre embaixo: a viga segue
        expect(s.bridge).not.toBeNull();
        // A torre cai para o abismo (como no seed 99 do height.test): a viga ficava fixa no ar.
        for (const b of s.landed)
            b.setTranslation({ x: s.originX, y: PHYSICS.killPlaneY - 5, z: 0 }, true);
        m.step();
        expect(s.landed.length).toBe(0);
        expect(s.bridge).toBeNull();
        expect(flag(m, 0, 'bridge')).toBeUndefined();
        m.free();
    });
    it('Otto light 2x com a viga viva (R13): troca a viga, sem ler a viga removida', () => {
        const m = make(['otto']);
        landN(m, 0, 2);
        charged(m, 0);
        light(m, 0);
        const s = m.seats[0];
        const first = s.bridge;
        expect(first).not.toBeNull();
        m.run(S); // a viga dura bridgeSeconds: segue viva
        const extra = () => m.world.bodies.len() - s.landed.length - (s.active ? 1 : 0); // pedestal + viga(s)
        const before = extra();
        charged(m, 0);
        light(m, 0); // antes: RuntimeError unreachable no towerHeight
        expect(extra()).toBe(before); // a viga velha sai do mundo, nao so do seat
        expect(s.bridge).not.toBeNull();
        expect(s.bridge).not.toBe(first);
        m.run(S);
        expect(m.snapshot().seats[0].bodies.length).toBe(s.landed.length + (s.active ? 1 : 0) + 1); // 1 viga so
        m.free();
    });
    it('Otto light: viga fixa sobre o topo por 6 s; a peca pousa nela', () => {
        const landY = (cast) => {
            const m = make(['otto']);
            landN(m, 0, 1);
            if (cast) {
                charged(m, 0);
                light(m, 0);
            }
            const s = m.seats[0];
            const n = s.landed.length;
            until(m, () => s.landed.length !== n, 60 * S, () => m.push(0, { t: 'hard' }));
            const y = s.landed[n].translation().y;
            const bodies = m.snapshot().seats[0].bodies.length;
            if (cast) {
                expect(flag(m, 0, 'bridge')).toBeDefined();
                const beam = m.snapshot().seats[0].bodies.at(-1).id;
                m.run(SUPREME.otto.bridgeSeconds * S);
                expect(s.bridge).toBeNull();
                expect(m.allShapes().some((x) => x.id === beam)).toBe(false);
            }
            m.free();
            return { y, bodies };
        };
        const a = landY(true);
        const b = landY(false);
        expect(a.y - b.y).toBeGreaterThan(0.5);
        expect(a.bodies).toBe(b.bodies + 1);
    });
    it('Otto dark: CORS descarta input nos ticks pares e toda magia por corsSeconds', () => {
        const m = make(['otto', 'ivo']);
        charged(m, 0);
        dark(m, 0, 1);
        const p = m.seats[1].active;
        const x = p.body.translation().x;
        expect(m.tick % 2).toBe(1);
        send(m, 1, { t: 'move', dx: 1, dz: 0 }); // tick impar: passa
        expect(p.body.translation().x).toBeCloseTo(x + PHYSICS.gridStep, 6);
        m.run(PHYSICS.inputCooldownTicks + (m.tick % 2 === 0 ? 0 : 1));
        expect(m.tick % 2).toBe(0);
        send(m, 1, { t: 'move', dx: 1, dz: 0 }); // tick par: descartado
        expect(p.body.translation().x).toBeCloseTo(x + PHYSICS.gridStep, 6);
        charged(m, 1);
        light(m, 1);
        m.step();
        light(m, 1);
        expect(m.seats[1].charge).toBe(1);
        m.free();
    });
    it('Dimas dark (CA-05): na Sexta 18h a trava acaba antes de a peca recem-nascida pousar', () => {
        // Pior caso: a trava cai no tick em que a peca nasce, no nivel mais rapido.
        // Com a trava antiga de 3 s a peca (vida ~2,1 s) pousava travada: 0 s de jogo.
        const m = make(['dimas', null], { difficulty: 'FRIDAY_18H' });
        const s = m.seats[1];
        const before = s.piecesSpawned;
        until(m, () => s.piecesSpawned !== before);
        const p = s.active;
        charged(m, 0);
        dark(m, 0, 1);
        expect(flag(m, 1, 'status-modal')).toBeDefined();
        until(m, () => !s.fx.has('status-modal') || s.active !== p);
        expect(s.active).toBe(p);
        const x = p.body.translation().x;
        send(m, 1, { t: 'move', dx: 1, dz: 0 });
        expect(p.body.translation().x).toBeCloseTo(x + PHYSICS.gridStep, 6);
        m.free();
    });
    it(`Dimas light: flag laser de 8 s; dark: status-modal descarta inputs por ${SUPREME.dimas.statusModalSeconds} s`, () => {
        const m = make(['dimas', null]);
        send(m, 1, { t: 'soft', on: true });
        expect(m.seats[1].soft).toBe(true);
        charged(m, 0);
        light(m, 0);
        expect(flag(m, 0, 'laser')?.ticksLeft).toBe(SUPREME.dimas.laserSeconds * S);
        charged(m, 0);
        dark(m, 0, 1);
        send(m, 1, { t: 'soft', on: false });
        expect(m.seats[1].soft).toBe(false);
        send(m, 1, { t: 'soft', on: true });
        expect(m.seats[1].soft).toBe(false);
        const p = m.seats[1].active;
        const x = p.body.translation().x;
        send(m, 1, { t: 'move', dx: 1, dz: 0 });
        expect(p.body.translation().x).toBe(x);
        m.run(SUPREME.dimas.statusModalSeconds * S);
        const q = m.seats[1].active;
        const qx = q.body.translation().x;
        send(m, 1, { t: 'move', dx: 1, dz: 0 });
        expect(q.body.translation().x).toBeCloseTo(qx + PHYSICS.gridStep, 6);
        m.free();
    });
    it('Ciro light: os 3 proximos blocos perdidos nao contam (o 4o conta)', () => {
        const m = make(['ciro']);
        const s = m.seats[0];
        charged(m, 0);
        light(m, 0);
        const drop = () => {
            const p = s.active;
            p.body.setTranslation({ ...p.body.translation(), y: PHYSICS.killPlaneY + 0.001 }, true);
            until(m, () => s.active !== p);
        };
        for (let i = 0; i < SUPREME.ciro.qualityGateBlocks; i++)
            drop();
        expect([s.lostBlocks, s.lives]).toEqual([0, m.mode.lives]);
        drop();
        expect([s.lostBlocks, s.lives]).toEqual([1, m.mode.lives - 1]);
        m.free();
    });
    it('Ciro dark: a proxima peca do alvo pousa com atrito 0,1', () => {
        const m = make(['ciro', null]);
        charged(m, 0);
        dark(m, 0, 1);
        const s = m.seats[1];
        expect(flag(m, 1, 'jelly')).toBeDefined();
        nextPiece(m, 1); // a peca que ja caia pousa normal
        nextPiece(m, 1);
        const [a, b] = s.landed;
        expect(a.collider(0).friction()).toBeCloseTo(PHYSICS.baseFriction, 6);
        expect(b.collider(0).friction()).toBeCloseTo(SUPREME.ciro.jellyFriction, 6);
        m.free();
    });
    it('Ciro dark: hold nao apaga a gelatina (a peca que entra no lugar herda)', () => {
        const m = make(['ciro', null]);
        charged(m, 0);
        dark(m, 0, 1);
        const s = m.seats[1];
        nextPiece(m, 1); // a peca gelatina nasce
        expect(s.active.jelly).toBe(true);
        send(m, 1, { t: 'hold', slot: 0 });
        expect(s.active.jelly).toBe(true);
        expect(flag(m, 1, 'jelly')).toBeDefined();
        m.free();
    });
});
describe('magia dark recebida (docs/0002 secao 6)', () => {
    it('Dimas: o escudo anula a 1a dark (evento blocked); a 2a acerta', () => {
        const m = make(['bento', 'dimas']);
        expect(m.snapshot().seats[1].magic.shield).toBe(true);
        charged(m, 0);
        dark(m, 0, 1);
        expect(m.seats[1].lockedTicks).toBe(0);
        const ev = m.snapshot();
        expect(ev.events.map((e) => e.type)).toContain('blocked');
        expect(ev.seats[1].magic.shield).toBe(false);
        charged(m, 0);
        dark(m, 0, 1);
        expect(m.seats[1].lockedTicks).toBeGreaterThan(0);
        m.free();
    });
    it('Brisa: 2 dark com < 8 s invertem esquerda/direita por 2 s; com > 8 s nao', () => {
        const run = (gapTicks) => {
            const m = make(['ivo', 'brisa']);
            charged(m, 0);
            dark(m, 0, 1);
            m.run(gapTicks - 1);
            charged(m, 0);
            dark(m, 0, 1);
            const on = flag(m, 1, 'context-switch');
            const p = m.seats[1].active;
            const x = p.body.translation().x;
            send(m, 1, { t: 'move', dx: -1, dz: 0 });
            const dx = p.body.translation().x - x;
            m.free();
            return { on, dx };
        };
        const near = run(8 * S - 1);
        expect(near.on?.ticksLeft).toBe(2 * S);
        expect(near.dx).toBeCloseTo(PHYSICS.gridStep, 6);
        const far = run(8 * S + 1);
        expect(far.on).toBeUndefined();
        expect(far.dx).toBeCloseTo(-PHYSICS.gridStep, 6);
    });
    it('Zeno: ao levar dark, a peca ativa pula 0,5 m em +x (com snap)', () => {
        const m = make(['ivo', 'zeno']);
        const p = m.seats[1].active;
        const x = p.body.translation().x;
        charged(m, 0);
        m.snapshot();
        dark(m, 0, 1);
        expect(p.body.translation().x).toBeCloseTo(x + 0.5, 6);
        const id = m.snapshot().seats[1].bodies.at(-1);
        expect(id.snap).toBe(true);
        m.free();
    });
    it('light nunca conta como magia recebida', () => {
        const m = make(['zeno']);
        const p = m.seats[0].active;
        const x = p.body.translation().x;
        charged(m, 0);
        light(m, 0);
        expect(p.body.translation().x).toBe(x);
        m.free();
    });
});
describe('determinismo com magia', () => {
    it('7 vagas, todos lancando, mesmos inputs = mesmo estado', () => {
        const cast = ['dorval', 'brisa', 'tavio', 'hugo', 'ivo', 'zeno', 'bento'];
        const play = () => {
            const m = make(cast, { seed: 7, mode: 'RACE', difficulty: 'FRIDAY_18H', episode: 1 });
            for (let i = 0; i < 1200; i++) {
                m.seats.forEach((_, k) => {
                    if ((i + k) % 40 === 0)
                        m.push(k, { t: 'move', dx: (i + k) % 80 === 0 ? 1 : -1, dz: 1 });
                    if ((i + k) % 90 === 0)
                        m.push(k, { t: 'hard' });
                    if ((i + k) % 300 === 0) {
                        m.seats[k].charge = 1;
                        m.push(k, { t: 'magic', side: i % 600 === 0 ? 'light' : 'dark', target: (k + 1) % 7 });
                    }
                });
                m.step();
            }
            const f = m.fingerprint() + JSON.stringify(m.snapshot().seats.map((s) => [s.effects, s.magic]));
            m.free();
            return f;
        };
        expect(play()).toBe(play());
    });
});
