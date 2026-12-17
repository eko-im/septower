import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { get } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { MODES, ROSTER } from '@septower/shared';
import { startServer } from '../src/server.js';
/** Cliente de teste: guarda tudo que chega e espera por predicado. */
class Client {
    ws;
    inbox = [];
    closed = null;
    waiters = [];
    constructor(port, headers) {
        this.ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, headers ? { headers } : undefined);
        this.ws.on('message', (d) => { this.inbox.push(JSON.parse(d.toString())); this.wake(); });
        this.ws.on('close', (code) => { this.closed = { code }; this.wake(); });
    }
    wake() { for (const w of this.waiters.splice(0))
        w(); }
    open() { return new Promise((ok, ko) => { this.ws.once('open', () => ok()); this.ws.once('error', ko); }); }
    send(m) { this.ws.send(typeof m === 'string' ? m : JSON.stringify(m)); }
    /** Espera uma mensagem nova (a partir de `from`) que passe no predicado. */
    async next(t, pred = () => true, ms = 5000, from = 0) {
        const deadline = Date.now() + ms;
        for (;;) {
            const hit = this.inbox.slice(from).find((m) => m.t === t && pred(m));
            if (hit)
                return hit;
            if (Date.now() > deadline)
                throw new Error(`timeout esperando ${t}; ultimas: ${JSON.stringify(this.inbox.slice(-3)).slice(0, 400)}`);
            await new Promise((ok) => { this.waiters.push(ok); setTimeout(ok, 50); });
        }
    }
    async closedWith(ms = 3000) {
        const deadline = Date.now() + ms;
        while (!this.closed && Date.now() < deadline)
            await new Promise((ok) => setTimeout(ok, 20));
        if (!this.closed)
            throw new Error('socket nao fechou');
        return this.closed.code;
    }
    mark() { return this.inbox.length; }
}
const dist = mkdtempSync(join(tmpdir(), 'septower-dist-'));
const site = mkdtempSync(join(tmpdir(), 'septower-site-'));
writeFileSync(join(dist, 'index.html'), '<!doctype html><title>ok</title>');
writeFileSync(join(site, 'index.html'), '<!doctype html><title>landing</title>');
const base = (extra = {}) => ({ port: 0, host: '127.0.0.1', publicUrl: 'https://sala.example', staticDirs: { arena: dist, play: dist, site }, matchSeed: 42, ...extra });
const servers = [];
async function boot(extra = {}) {
    const s = await startServer(base(extra));
    servers.push(s);
    return s;
}
async function client(s, headers) {
    const c = new Client(s.port, headers);
    await c.open();
    return c;
}
afterAll(async () => { for (const s of servers)
    await s.close(); });
const httpGet = (port, path) => new Promise((ok, ko) => {
    get({ host: '127.0.0.1', port, path }, (res) => {
        let body = '';
        res.on('data', (d) => { body += d; });
        res.on('end', () => ok({ status: res.statusCode ?? 0, body, robots: res.headers['x-robots-tag'] }));
    }).on('error', ko);
});
describe('servidor: sala com 1 arena + 7 controles', () => {
    let s;
    let arena;
    let code;
    const phones = [];
    const tokens = [];
    beforeAll(async () => {
        s = await boot();
        arena = await client(s);
        arena.send({ t: 'create' });
        code = (await arena.next('room')).state.code;
    });
    it('cria sala com codigo de 4 letras e joinUrl do PUBLIC_URL', async () => {
        expect(code).toMatch(/^[A-Z]{4}$/);
        expect((await arena.next('role')).role).toBe('host');
        expect((await arena.next('room')).state.joinUrl).toBe(`https://sala.example/play/?room=${code}`);
    });
    it('7 controles entram com vagas 0..6 e tokens distintos; o 8o recebe room_full', async () => {
        for (let i = 0; i < 7; i++) {
            const c = await client(s);
            c.send({ t: 'join', room: code, name: `p${i}` });
            const seat = await c.next('seat');
            phones.push(c);
            tokens.push(seat.seatToken);
            expect(seat.index).toBe(i);
        }
        expect(new Set(tokens).size).toBe(7);
        const extra = await client(s);
        extra.send({ t: 'join', room: code, name: 'oitavo' });
        expect((await extra.next('error')).code).toBe('room_full');
        const ghost = await client(s);
        ghost.send({ t: 'join', room: 'ZZZZ', name: 'x' });
        expect((await ghost.next('error')).code).toBe('no_room');
    });
    it('escolhe 7 personagens distintos; repetido e recusado; ready exige personagem', async () => {
        const m = phones[0].mark();
        phones[0].send({ t: 'ready', on: true });
        expect((await phones[0].next('error', undefined, 5000, m)).code).toBe('not_ready');
        for (const [i, c] of phones.entries())
            c.send({ t: 'pick', character: ROSTER[i].id });
        const m1 = phones[1].mark();
        phones[1].send({ t: 'pick', character: ROSTER[0].id });
        expect((await phones[1].next('error', undefined, 5000, m1)).code).toBe('character_taken');
        const st = await arena.next('room', (r) => r.state.seats.filter((x) => x.character).length === 7);
        expect(new Set(st.state.seats.map((x) => x.character)).size).toBe(7);
    });
    it('start: so o host; precisa de todos prontos', async () => {
        const m = phones[0].mark();
        phones[0].send({ t: 'start' });
        expect((await phones[0].next('error', undefined, 5000, m)).code).toBe('not_host');
        const a = arena.mark();
        arena.send({ t: 'start' });
        expect((await arena.next('error', undefined, 5000, a)).code).toBe('not_ready');
        for (const c of phones)
            c.send({ t: 'ready', on: true });
        await arena.next('room', (r) => r.state.seats.every((x) => x.ready));
        arena.send({ t: 'start' });
        const st = await arena.next('room', (r) => r.state.phase === 'playing');
        expect(st.state.seats.map((x) => x.matchIndex)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    });
    it('comandos entram e snapshots chegam com tick crescente; celular so ve a propria vaga', async () => {
        for (const c of phones)
            c.send({ t: 'cmd', cmd: { t: 'hard' } });
        const m = arena.mark();
        const snaps = [];
        for (let i = 0; i < 3; i++) {
            const sn = await arena.next('snapshot', (x) => x.snap.tick > (snaps.at(-1) ?? 0), 5000, m);
            expect(sn.snap.seats).toHaveLength(7);
            snaps.push(sn.snap.tick);
        }
        expect(snaps[0] < snaps[1] && snaps[1] < snaps[2]).toBe(true);
        expect(arena.inbox.some((x) => x.t === 'shapes' && x.shapes.length >= 7)).toBe(true);
        const self = await phones[2].next('self');
        expect(self.seat.index).toBe(2);
        expect('bodies' in self.seat).toBe(false);
        expect(phones[2].inbox.some((x) => x.t === 'snapshot' || x.t === 'shapes')).toBe(false);
    });
    it('self traz os alvos validos; magia dark fora deles volta bad_target (review r3 #6)', async () => {
        const self = await phones[2].next('self', undefined, 5000, phones[2].mark());
        expect(self.seat.targets).toEqual([0, 1, 3, 4, 5, 6]);
        expect(self.seat.magic).toEqual({ charge: MODES.RACE.startCharges, progress: 0, cooldownTicks: 0, shield: false });
        const m = phones[2].mark();
        phones[2].send({ t: 'cmd', cmd: { t: 'magic', side: 'dark', target: 2 } });
        expect((await phones[2].next('error', undefined, 5000, m)).code).toBe('bad_target');
        // Alvo valido e light nao geram erro: o proximo self chega sem erro no meio.
        const ok = phones[2].mark();
        phones[2].send({ t: 'cmd', cmd: { t: 'magic', side: 'dark', target: 6 } });
        phones[2].send({ t: 'cmd', cmd: { t: 'magic', side: 'light' } });
        await phones[2].next('self', undefined, 5000, ok);
        await phones[2].next('self', undefined, 5000, phones[2].mark());
        expect(phones[2].inbox.slice(ok).some((x) => x.t === 'error')).toBe(false);
    });
    it('join durante a partida e recusado (vaga fixa ao iniciar)', async () => {
        const late = await client(s);
        late.send({ t: 'join', room: code, name: 'tarde' });
        expect((await late.next('error')).code).toBe('wrong_phase');
    });
    it('reconnect com seatToken devolve a mesma vaga; token errado nao', async () => {
        phones[3].ws.close();
        await arena.next('room', (r) => r.state.seats[3]?.connected === false);
        const back = await client(s);
        back.send({ t: 'resume', seatToken: tokens[3] });
        expect((await back.next('seat')).index).toBe(3);
        expect((await back.next('self')).seat.index).toBe(3);
        const fake = await client(s);
        fake.send({ t: 'resume', seatToken: 'A'.repeat(24) });
        expect((await fake.next('error')).code).toBe('bad_token');
        // Mesmo token com o dono ainda ligado: o socket velho cai, a vaga continua 3.
        const twin = await client(s);
        twin.send({ t: 'resume', seatToken: tokens[3] });
        expect((await twin.next('seat')).index).toBe(3);
        expect(await back.closedWith()).toBe(4001);
        phones[3] = twin;
    });
    it('mensagem ruim e descartada com erro e o socket segue vivo', async () => {
        const before = s.stats().dropped.bad;
        const m = phones[4].mark();
        phones[4].send('isto nao e json');
        phones[4].send({ t: 'cmd', cmd: { t: 'move', dx: 9, dz: 0 } });
        phones[4].ws.send(Buffer.from([1, 2, 3]), { binary: true });
        await phones[4].next('error', (e) => e.code === 'bad_message', 5000, m);
        await phones[4].next('self', undefined, 5000, phones[4].mark());
        expect(s.stats().dropped.bad - before).toBe(3);
    });
    it('mensagem acima de 1 KB fecha o socket (1009) e o servidor segue', async () => {
        const c = phones[5];
        c.send({ t: 'cmd', pad: 'x'.repeat(2048) });
        expect(await c.closedWith()).toBe(1009);
        const st = await arena.next('room', (r) => r.state.seats[5]?.connected === false);
        expect(st.state.phase).toBe('playing');
    });
    it('p99 do tick com 7 vagas fica medido (3 s de partida)', async () => {
        await arena.next('snapshot', (x) => x.snap.tick >= 360, 10000, arena.mark());
        const st = s.stats();
        expect(st.ticks).toBeGreaterThanOrEqual(360);
        console.log(`tick 7 vagas: n=${st.ticks} p50=${st.tickP50Ms.toFixed(3)}ms p99=${st.tickP99Ms.toFixed(3)}ms max=${st.tickMaxMs.toFixed(3)}ms`);
    });
});
describe('servidor: limites e ciclo de vida', () => {
    it('limite de mensagens por socket', async () => {
        const s = await boot({ rateBurst: 5, ratePerSec: 1 });
        const c = await client(s);
        c.send({ t: 'create' });
        for (let i = 0; i < 20; i++)
            c.send({ t: 'config', config: { mode: 'RACE', difficulty: 'PLENO', episode: 1, theme: 'arcane', bots: 1 } });
        await new Promise((ok) => setTimeout(ok, 300));
        expect(s.stats().dropped.rate).toBeGreaterThanOrEqual(15);
        // create + 4 configs passaram: 1 room do create + 4 do config.
        expect(c.inbox.filter((m) => m.t === 'room')).toHaveLength(5);
    });
    it('lobby -> playing -> results -> lobby com meta de teste e bots', async () => {
        const s = await boot({ devGoalHeight: 0.5, botEveryTicks: 30 });
        const arena = await client(s);
        arena.send({ t: 'create' });
        const code = (await arena.next('room')).state.code;
        arena.send({ t: 'config', config: { mode: 'RACE', difficulty: 'INTERN', episode: 2, theme: 'datacenter', bots: 2 } });
        const p = await client(s);
        p.send({ t: 'join', room: code, name: 'solo' });
        const { seatToken } = await p.next('seat');
        p.send({ t: 'pick', character: 'dorval' });
        p.send({ t: 'ready', on: true });
        await arena.next('room', (r) => r.state.seats[0]?.ready === true);
        arena.send({ t: 'start' });
        const playing = await arena.next('room', (r) => r.state.phase === 'playing');
        const bots = playing.state.seats.filter((x) => x.bot);
        expect(bots).toHaveLength(2);
        expect(new Set(playing.state.seats.map((x) => x.character)).size).toBe(3);
        const res = await arena.next('results', undefined, 15000);
        expect(res.rows).toHaveLength(3);
        expect(res.winner).not.toBeNull();
        expect((await p.next('results')).winner).toBe(res.winner);
        p.send({ t: 'cmd', cmd: { t: 'hard' } }); // fora da partida: ignorado sem erro
        const resumed = await client(s);
        resumed.send({ t: 'resume', seatToken });
        expect((await resumed.next('room')).state.phase).toBe('results');
        expect(await resumed.next('results')).toEqual(res);
        const before = arena.mark();
        arena.send({ t: 'again' });
        const lobby = await arena.next('room', (r) => r.state.phase === 'lobby', 5000, before);
        expect(lobby.state.seats).toHaveLength(1);
        expect(lobby.state.seats[0]).toMatchObject({ ready: false, matchIndex: null, character: 'dorval' });
    }, 20000);
    it('Encerrar (auditoria 2 Q1): so a anfitria encerra a partida; sai results com vencedor', async () => {
        const s = await boot();
        const arena = await client(s);
        arena.send({ t: 'create' });
        const code = (await arena.next('room')).state.code;
        const p = await client(s);
        p.send({ t: 'join', room: code, name: 'solo' });
        await p.next('seat');
        p.send({ t: 'pick', character: 'dorval' });
        p.send({ t: 'ready', on: true });
        await arena.next('room', (r) => r.state.seats[0]?.ready === true);
        arena.send({ t: 'end' });
        expect((await arena.next('error')).code).toBe('wrong_phase'); // no lobby nao ha partida
        arena.send({ t: 'start' });
        await arena.next('room', (r) => r.state.phase === 'playing');
        const mark = p.mark();
        p.send({ t: 'end' });
        expect((await p.next('error', undefined, 5000, mark)).code).toBe('not_host');
        arena.send({ t: 'end' });
        const res = await arena.next('results');
        expect(res.winner).toBe(0);
        expect(res.rows[0].finished).toBe(false);
        expect((await arena.next('room', (r) => r.state.phase === 'results')).state.phase).toBe('results');
    }, 20000);
    it('PUZZLE: o Copiloto chega ao controle; a primeira perda tira 1 vida, a segunda elimina e encerra a rodada', async () => {
        const server = await boot(), arena = await client(server), phone = await client(server);
        arena.send({ t: 'create' });
        const { code } = (await arena.next('room')).state;
        // STAFF: PUZZLE com 2 vidas (R35, #100: vidas por dificuldade, INTERN 5 / PLENO 4 / STAFF 2 / Sexta 1).
        arena.send({ t: 'config', config: { mode: 'PUZZLE', difficulty: 'STAFF', episode: 2, theme: 'arcane', bots: 1 } });
        phone.send({ t: 'join', room: code, name: 'Copiloto' });
        await phone.next('seat');
        phone.send({ t: 'pick', character: 'tavio' });
        phone.send({ t: 'ready', on: true });
        await arena.next('room', ({ state }) => state.seats[0]?.ready === true);
        arena.send({ t: 'start' });
        const { seat } = await phone.next('self');
        expect(seat.lives).toBe(2);
        expect(seat.placementHint?.cells.length).toBeGreaterThan(0);
        // O jogador pode ignorar a sugestão: comandos normais levam a peça para fora do pedestal.
        // Desde o R10 a PUZZLE começa com 1 carga: o bot pode lançar magia dark (ex.: cors, 4 s sem mover)
        // no meio do caminho, então há passos de sobra para esperar o efeito passar.
        const dropOff = async () => {
            const from = arena.mark();
            let tick = 0, x = 0, lives = -1;
            for (let step = 0; step < 64; step++) {
                const { snap } = await arena.next('snapshot', ({ snap }) => snap.tick >= tick, 5000, from);
                const s0 = snap.seats[0];
                if (lives < 0)
                    lives = s0.lives ?? 0;
                // A4 (#140): fora do pedestal e abaixo da base a peca sai na hora. No STAFF o cors do bot (tick ~90, seed 42)
                // trava a peca em x 3,5 e ela cai antes do hard: essa ja e a perda desta descida.
                if ((s0.lives ?? 0) < lives || s0.eliminated)
                    return;
                x = s0.bodies.at(-1).pos.x;
                if (x >= 5)
                    break;
                phone.send({ t: 'cmd', cmd: { t: 'move', dx: 1, dz: 0 } });
                tick = snap.tick + 12;
            }
            expect(x).toBeGreaterThanOrEqual(5);
            // cors descarta comando em tick par: repete o hard ate a vida cair.
            for (let k = 0; k < 20; k++) {
                const mark = phone.mark();
                phone.send({ t: 'cmd', cmd: { t: 'hard' } });
                try {
                    await phone.next('self', ({ seat }) => (seat.lives ?? 0) < lives || seat.eliminated, 500, mark);
                    return;
                }
                catch { /* outra vez */ }
            }
            throw new Error('a vida nao caiu depois de 20 hard');
        };
        await dropOff();
        const after1 = (await phone.next('self', ({ seat }) => seat.lives === 1)).seat;
        expect(after1.eliminated).toBe(false);
        // Peça nova nasce no pedestal: espera ela aparecer antes de levar para fora de novo.
        await arena.next('snapshot', ({ snap }) => (snap.seats[0].bodies.at(-1)?.pos.x ?? 9) < 2, 5000, arena.mark());
        await dropOff();
        const { winner, rows } = await phone.next('results');
        expect(winner).toBe(1);
        expect(rows.find((r) => r.matchIndex === 0)).toMatchObject({ eliminated: true, lostBlocks: 2 });
        expect((await arena.next('results')).winner).toBe(winner);
    }, 40_000);
    it('arena espectadora recebe formas e snapshots; nunca vira host, nem se o host sai (#78)', async () => {
        const s = await boot();
        const host = await client(s);
        host.send({ t: 'create' });
        const code = (await host.next('room')).state.code;
        host.send({ t: 'config', config: { mode: 'SURVIVAL', difficulty: 'PLENO', episode: 1, theme: 'arcane', bots: 7 } });
        host.send({ t: 'start' });
        await host.next('room', (r) => r.state.phase === 'playing');
        const tv = await client(s);
        tv.send({ t: 'watch', room: code });
        expect((await tv.next('role')).role).toBe('spectator');
        expect((await tv.next('shapes')).shapes.length).toBeGreaterThanOrEqual(7);
        expect((await tv.next('snapshot')).snap.seats).toHaveLength(7);
        const mark = tv.mark();
        host.ws.close();
        await host.closedWith();
        tv.send({ t: 'start' });
        expect((await tv.next('error', undefined, 5000, mark)).code).toBe('not_host');
        expect(tv.inbox.filter((m) => m.t === 'role').map((m) => m.role)).toEqual(['spectator']);
    });
    it('sala sem ninguem expira; o token morre junto', async () => {
        const s = await boot({ roomIdleMs: 100 });
        const arena = await client(s);
        arena.send({ t: 'create' });
        const code = (await arena.next('room')).state.code;
        const p = await client(s);
        p.send({ t: 'join', room: code, name: 'x' });
        const token = (await p.next('seat')).seatToken;
        arena.ws.close();
        p.ws.close();
        await new Promise((ok) => setTimeout(ok, 500));
        expect(s.stats().rooms).toBe(0);
        const again = await client(s);
        again.send({ t: 'resume', seatToken: token });
        expect((await again.next('error')).code).toBe('bad_token');
    });
    it('HTTP: /, /arena/ e /play/ servem o build; path traversal nao sai da pasta', async () => {
        const s = await boot();
        expect((await httpGet(s.port, '/')).body).toContain('<title>landing</title>');
        expect((await httpGet(s.port, '/arena/')).body).toContain('<title>ok</title>');
        expect((await httpGet(s.port, '/play/')).status).toBe(200);
        expect((await httpGet(s.port, '/site-assets/%2e%2e/%2e%2e/package.json')).status).toBe(404);
        expect((await httpGet(s.port, '/arena/%2e%2e/%2e%2e/package.json')).status).toBe(404);
        expect((await httpGet(s.port, '/arena/..%2f..%2fpackage.json')).status).toBe(404);
        expect((await httpGet(s.port, '/outra')).status).toBe(404);
        // Sem a pasta da landing, a raiz segue redirecionando para a arena (dev antigo).
        const old = await boot({ staticDirs: { arena: dist, play: dist } });
        expect((await httpGet(old.port, '/')).status).toBe(302);
    });
    it('HTTP: /healthz responde 200 ok (checagem do host em producao)', async () => {
        const s = await boot();
        expect(await httpGet(s.port, '/healthz')).toMatchObject({ status: 200, body: 'ok\n' });
        expect((await httpGet(s.port, '/healthz?x=1')).status).toBe(200);
    });
    it('#77: /healthz/matches conta partidas em curso; drain recusa sala nova e espera a partida acabar; close manda 1012', async () => {
        const s = await boot({ devGoalHeight: 0.5, botEveryTicks: 30 });
        expect(JSON.parse((await httpGet(s.port, '/healthz/matches')).body)).toEqual({ live: 0, draining: false });
        const arena = await client(s);
        arena.send({ t: 'create' });
        const code = (await arena.next('room')).state.code;
        arena.send({ t: 'config', config: { mode: 'RACE', difficulty: 'INTERN', episode: 2, theme: 'datacenter', bots: 2 } });
        const p = await client(s);
        p.send({ t: 'join', room: code, name: 'solo' });
        await p.next('seat');
        p.send({ t: 'pick', character: 'dorval' });
        p.send({ t: 'ready', on: true });
        await arena.next('room', (r) => r.state.seats[0]?.ready === true);
        arena.send({ t: 'start' });
        await arena.next('room', (r) => r.state.phase === 'playing');
        expect(s.liveMatches()).toBe(1);
        expect(JSON.parse((await httpGet(s.port, '/healthz/matches')).body)).toEqual({ live: 1, draining: false });
        const drained = s.drain(15000);
        const other = await client(s);
        other.send({ t: 'create' });
        expect((await other.next('error')).code).toBe('server_full');
        expect(JSON.parse((await httpGet(s.port, '/healthz/matches')).body)).toMatchObject({ draining: true });
        expect(await drained).toBe(0);
        expect((await arena.next('results', undefined, 1000)).rows).toHaveLength(3);
        await s.close();
        expect(await arena.closedWith()).toBe(1012);
        expect(await p.closedWith()).toBe(1012);
    }, 25000);
    it('#77: drain sem partida em curso volta na hora com 0; no limite devolve quantas seguem', async () => {
        const s = await boot();
        expect(await s.drain(0)).toBe(0);
        const s2 = await boot({ botEveryTicks: 30 });
        const arena = await client(s2);
        arena.send({ t: 'create' });
        await arena.next('room');
        arena.send({ t: 'config', config: { mode: 'RACE', difficulty: 'INTERN', episode: 1, theme: 'datacenter', bots: 3 } });
        arena.send({ t: 'start' });
        await arena.next('room', (r) => r.state.phase === 'playing');
        const t0 = Date.now();
        expect(await s2.drain(300)).toBe(1);
        expect(Date.now() - t0).toBeLessThan(2000);
    });
    it('HTTP: robots.txt bloqueia tudo e toda resposta leva X-Robots-Tag noindex (audit r5 P1)', async () => {
        const s = await boot();
        expect(await httpGet(s.port, '/robots.txt')).toEqual({ status: 200, body: 'User-agent: *\nDisallow: /\n', robots: 'noindex, nofollow' });
        for (const p of ['/arena/', '/play/', '/', '/healthz', '/outra', '/arena/nada.js']) {
            expect((await httpGet(s.port, p)).robots, p).toBe('noindex, nofollow');
        }
    });
    it('HTML de arena e controle carrega <meta name="robots" content="noindex,nofollow">', () => {
        for (const app of ['arena', 'controller']) {
            const html = readFileSync(new URL(`../../${app}/index.html`, import.meta.url), 'utf8');
            expect(html, app).toMatch(/<head>[\s\S]*<meta name="robots" content="noindex,nofollow" \/>[\s\S]*<\/head>/);
        }
    });
    it('teto de salas: create alem de maxRooms recebe server_full (review #3: DoS de CPU)', async () => {
        const s = await boot({ maxRooms: 2 });
        for (let i = 0; i < 2; i++) {
            const c = await client(s);
            c.send({ t: 'create' });
            await c.next('room');
        }
        const over = await client(s);
        over.send({ t: 'create' });
        expect((await over.next('error')).code).toBe('server_full');
        expect(s.stats().rooms).toBe(2);
    });
    it('devGoalHeight invalido e recusado no boot (NaN de env nao vira partida sem fim)', async () => {
        await expect(startServer(base({ devGoalHeight: Number.NaN }))).rejects.toThrow(/devGoalHeight/);
        await expect(startServer(base({ devGoalHeight: -1 }))).rejects.toThrow(/devGoalHeight/);
    });
    it('HTTP: arquivo ilegivel no build nao derruba o servidor', async () => {
        if (process.getuid?.() === 0)
            return; // root le tudo: sem como provocar o EACCES
        const dir = mkdtempSync(join(tmpdir(), 'septower-eacces-'));
        writeFileSync(join(dir, 'index.html'), 'ok');
        writeFileSync(join(dir, 'secret.js'), 'x');
        chmodSync(join(dir, 'secret.js'), 0o000);
        const s = await boot({ staticDirs: { arena: dir, play: dir } });
        expect((await httpGet(s.port, '/arena/secret.js')).status).toBe(404);
        expect((await httpGet(s.port, '/arena/')).status).toBe(200);
    });
});
describe('CA-02: salas nao travam o servidor (auditoria do conselho)', () => {
    const create = async (s, headers) => {
        const c = await client(s, headers);
        c.send({ t: 'create' });
        return { c, m: await Promise.race([c.next('room').then((r) => r.state.code), c.next('error').then((e) => e.code)]) };
    };
    it('teto por IP: a 3a sala do mesmo IP recebe server_full; outro IP ainda cria', async () => {
        const s = await boot({ maxRoomsPerIp: 2, clientIpHeader: 'x-test-ip' });
        const a = { 'x-test-ip': '203.0.113.1' };
        expect((await create(s, a)).m).toMatch(/^[A-Z]{4}$/);
        expect((await create(s, a)).m).toMatch(/^[A-Z]{4}$/);
        expect((await create(s, a)).m).toBe('server_full');
        expect((await create(s, { 'x-test-ip': '203.0.113.2' })).m).toMatch(/^[A-Z]{4}$/);
        expect(s.stats().rooms).toBe(3);
    });
    it('sem clientIpHeader o cabecalho e ignorado (nao da para burlar o teto trocando o cabecalho)', async () => {
        const s = await boot({ maxRoomsPerIp: 1 });
        expect((await create(s, { 'fly-client-ip': '1.1.1.1' })).m).toMatch(/^[A-Z]{4}$/);
        expect((await create(s, { 'fly-client-ip': '2.2.2.2' })).m).toBe('server_full');
    });
    it('lobby sem celular expira mesmo com a TV aberta; a vaga do IP volta', async () => {
        const s = await boot({ roomIdleMs: 100, maxRoomsPerIp: 1 });
        const { c: tv } = await create(s);
        expect(await tv.closedWith(3000)).toBe(4000);
        expect(s.stats().rooms).toBe(0);
        expect((await create(s)).m).toMatch(/^[A-Z]{4}$/);
    });
    it('lobby com celular ligado nao expira', async () => {
        const s = await boot({ roomIdleMs: 100 });
        const { m: code } = await create(s);
        const p = await client(s);
        p.send({ t: 'join', room: code, name: 'x' });
        await p.next('seat');
        await new Promise((ok) => setTimeout(ok, 500));
        expect(s.stats().rooms).toBe(1);
    });
});
