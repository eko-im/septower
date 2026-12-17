// #78: codigo de sala por forca bruta e host herdado por `watch`.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { guessKey, startServer } from '../src/server.js';
import { Room } from '../src/room.js';
const dist = mkdtempSync(join(tmpdir(), 'septower-guess-'));
writeFileSync(join(dist, 'index.html'), 'ok');
const servers = [];
afterAll(async () => { for (const s of servers)
    await s.close(); });
async function boot(extra = {}) {
    const s = await startServer({ port: 0, host: '127.0.0.1', publicUrl: 'https://sala.example', staticDirs: { arena: dist, play: dist }, ...extra });
    servers.push(s);
    return s;
}
class C {
    ws;
    inbox = [];
    closed = null;
    upgradeStatus = null;
    constructor(port, ip) {
        this.ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, ip ? { headers: { 'x-ip': ip } } : {});
        this.ws.on('message', (d) => this.inbox.push(JSON.parse(String(d))));
        this.ws.on('close', (code) => { this.closed = code; });
        this.ws.on('unexpected-response', (_req, res) => { this.upgradeStatus = res.statusCode ?? 0; this.ws.terminate(); });
        this.ws.on('error', () => undefined);
    }
    open() { return new Promise((ok, ko) => { this.ws.once('open', () => ok()); this.ws.once('close', () => ko(new Error(`fechou ${this.upgradeStatus}`))); }); }
    send(m) { this.ws.send(JSON.stringify(m)); }
    async until(pred, ms = 3000) {
        const end = Date.now() + ms;
        while (!pred()) {
            if (Date.now() > end)
                throw new Error(`timeout; ${JSON.stringify(this.inbox.slice(-3))}`);
            await new Promise((r) => setTimeout(r, 10));
        }
    }
    errors() { return this.inbox.filter((m) => m.t === 'error').map((m) => m.code); }
}
async function client(s, ip) { const c = new C(s.port, ip); await c.open(); return c; }
async function createRoom(s) {
    const tv = await client(s);
    tv.send({ t: 'create' });
    await tv.until(() => tv.inbox.some((m) => m.t === 'room'));
    const room = tv.inbox.find((m) => m.t === 'room');
    return { tv, code: room.state.code };
}
const wrong = (code) => (code === 'ZZZZ' ? 'YYYY' : 'ZZZZ');
/** #78: so codigos errados DISTINTOS contam; `n` codigos diferentes do da sala. */
const POOL = ['ZZZZ', 'YYYY', 'XXXX', 'WWWW', 'VVVV', 'UUUU', 'TTTT', 'SSSS', 'RRRR', 'QQQQ', 'PPPP', 'NNNN', 'MMMM'];
let poolAt = 0;
const wrongs = (code, n) => {
    const out = [];
    while (out.length < n) {
        const c = POOL[poolAt++ % POOL.length];
        if (c !== code && !out.includes(c))
            out.push(c);
    }
    return out;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
describe('#78 palpite de codigo de sala', () => {
    it('socket que erra 5 watch/join e fechado (4029); os palpites seguintes nao sao atendidos', async () => {
        const s = await boot({ guessFailsPerIp: 1000 });
        const { code } = await createRoom(s);
        const g = await client(s);
        const w = wrongs(code, 5);
        for (let i = 0; i < 5; i++)
            g.send(i % 2 ? { t: 'join', room: w[i], name: 'x' } : { t: 'watch', room: w[i] });
        g.send({ t: 'watch', room: code }); // o 6o acertaria: socket ja cortado
        await g.until(() => g.closed !== null);
        expect(g.closed).toBe(4029);
        expect(g.errors()).toEqual(['no_room', 'no_room', 'no_room', 'no_room', 'no_room']);
        expect(g.inbox.some((m) => m.t === 'role')).toBe(false);
    });
    it('IP que passa do teto fica bloqueado: codigo certo e errado recebem server_full; outro socket nao escapa', async () => {
        const s = await boot({ guessFailsPerIp: 3, guessWindowMs: 60_000 });
        const { code } = await createRoom(s);
        const a = await client(s);
        for (const w of wrongs(code, 3))
            a.send({ t: 'watch', room: w });
        await a.until(() => a.errors().length === 3);
        const b = await client(s);
        b.send({ t: 'watch', room: code });
        b.send({ t: 'join', room: code, name: 'p' });
        b.send({ t: 'join', room: wrong(code), name: 'p' });
        await b.until(() => b.errors().length === 3);
        // Resposta igual para certo e errado (nao vaza), e diz "tente daqui a pouco", nao "sala nao existe".
        expect(b.errors()).toEqual(['server_full', 'server_full', 'server_full']);
        expect(b.inbox.some((m) => m.t === 'role' || m.t === 'seat')).toBe(false);
    });
    it('bloqueio acaba depois da janela e o fluxo normal (QR: join; TV: watch) volta', async () => {
        const s = await boot({ guessFailsPerIp: 2, guessWindowMs: 150 });
        const { code } = await createRoom(s);
        const a = await client(s);
        for (const w of wrongs(code, 2))
            a.send({ t: 'watch', room: w });
        await a.until(() => a.errors().length === 2);
        await new Promise((r) => setTimeout(r, 250));
        const phone = await client(s);
        phone.send({ t: 'join', room: code, name: 'p' });
        await phone.until(() => phone.inbox.some((m) => m.t === 'seat'));
        const tv2 = await client(s);
        tv2.send({ t: 'watch', room: code });
        await tv2.until(() => tv2.inbox.some((m) => m.t === 'role'));
    });
    it('erros contam por janela: abaixo do teto em cada janela nao bloqueia', async () => {
        const s = await boot({ guessFailsPerIp: 3, guessWindowMs: 150 });
        const { code } = await createRoom(s);
        const a = await client(s);
        for (const w of wrongs(code, 2))
            a.send({ t: 'watch', room: w });
        await a.until(() => a.errors().length === 2);
        await new Promise((r) => setTimeout(r, 250));
        const b = await client(s);
        for (const w of wrongs(code, 2))
            b.send({ t: 'watch', room: w });
        await b.until(() => b.errors().length === 2);
        const tv2 = await client(s);
        tv2.send({ t: 'watch', room: code });
        await tv2.until(() => tv2.inbox.some((m) => m.t === 'role' || m.t === 'error'));
        expect(tv2.errors()).toEqual([]);
    });
    it('reincidencia dobra o bloqueio (backoff)', { timeout: 15_000 }, async () => {
        const s = await boot({ guessFailsPerIp: 1, guessWindowMs: 300 });
        const { code } = await createRoom(s);
        const probe = async () => {
            const c = await client(s);
            c.send({ t: 'watch', room: code });
            await c.until(() => c.inbox.some((m) => m.t === 'role' || m.t === 'error'));
            c.ws.close();
            return c.errors().length === 0 ? 'open' : 'locked';
        };
        const fail = async () => { const c = await client(s); c.send({ t: 'watch', room: wrong(code) }); await c.until(() => c.errors().length === 1); c.ws.close(); };
        await fail(); // bloqueio 1: 300 ms
        await new Promise((r) => setTimeout(r, 400));
        expect(await probe()).toBe('open');
        await fail(); // bloqueio 2: 600 ms (sem dobrar seriam 300)
        await new Promise((r) => setTimeout(r, 400));
        expect(await probe()).toBe('locked'); // tentativa durante o bloqueio NAO conta: nao estende
        await new Promise((r) => setTimeout(r, 350)); // 750 ms > 600; contando, seria bloqueio 3 de 1.200 ms
        expect(await probe()).toBe('open');
    });
    it('a varredura nao apaga a reincidencia antes de 2 janelas apos o fim do bloqueio', { timeout: 15_000 }, async () => {
        // roomIdleMs 200: varredura a cada 50 ms. O celular segura a sala viva no lobby.
        const s = await boot({ guessFailsPerIp: 1, guessWindowMs: 150, roomIdleMs: 200 });
        const { code } = await createRoom(s);
        const phone = await client(s);
        phone.send({ t: 'join', room: code, name: 'p' });
        await phone.until(() => phone.inbox.some((m) => m.t === 'seat'));
        const fail = async () => { const c = await client(s); c.send({ t: 'watch', room: wrong(code) }); await c.until(() => c.errors().length === 1); c.ws.close(); };
        await fail(); // bloqueio 1: 150 ms
        await new Promise((r) => setTimeout(r, 200));
        await fail(); // bloqueio 2: 300 ms
        await new Promise((r) => setTimeout(r, 400)); // passou do fim; varreduras rodaram
        await fail(); // bloqueio 3: 600 ms (com o historico apagado seriam 150)
        await new Promise((r) => setTimeout(r, 300));
        const c = await client(s);
        c.send({ t: 'watch', room: code });
        await c.until(() => c.inbox.some((m) => m.t === 'role' || m.t === 'error'));
        expect(c.errors()).toEqual(['server_full']);
    });
    it('acerto nao conta como erro: 7 celulares entram do mesmo IP com teto 2', async () => {
        const s = await boot({ guessFailsPerIp: 2 });
        const { code } = await createRoom(s);
        for (let i = 0; i < 7; i++) {
            const p = await client(s);
            p.send({ t: 'join', room: code, name: `p${i}` });
            await p.until(() => p.inbox.some((m) => m.t === 'seat'));
        }
    });
    it('revisor #134: 10 joins do mesmo QR velho nao travam o IP; o celular certo entra', async () => {
        const s = await boot({ guessWindowMs: 300 }); // teto padrao: 10 por IP, 5 por socket
        const { code } = await createRoom(s);
        const stale = wrong(code);
        for (let i = 0; i < 10; i++) {
            const p = await client(s);
            p.send({ t: 'join', room: stale, name: `p${i}` });
            p.send({ t: 'join', room: stale, name: `p${i}` }); // e insiste: continua 1 codigo
            await p.until(() => p.errors().length === 2);
            expect(p.errors()).toEqual(['no_room', 'no_room']);
            expect(p.closed).toBeNull();
        }
        const ok = await client(s);
        ok.send({ t: 'join', room: code, name: 'certo' });
        await ok.until(() => ok.inbox.some((m) => m.t === 'seat' || m.t === 'error'));
        expect(ok.errors()).toEqual([]);
    });
    it('revisor #134: joins certos durante o bloqueio nao estendem; depois do bloqueio base o join certo entra', async () => {
        const s = await boot({ guessWindowMs: 300 });
        const { code } = await createRoom(s);
        const w = wrongs(code, 10);
        for (let i = 0; i < 10; i += 2) {
            const a = await client(s);
            a.send({ t: 'watch', room: w[i] });
            a.send({ t: 'watch', room: w[i + 1] });
            await a.until(() => a.errors().length === 2);
            a.ws.close();
        }
        const t0 = Date.now();
        for (let i = 0; i < 10; i++) {
            const p = await client(s);
            p.send({ t: 'join', room: code, name: `p${i}` });
            await p.until(() => p.errors().length === 1);
            expect(p.errors()).toEqual(['server_full']);
            p.ws.close();
        }
        await sleep(Math.max(0, 450 - (Date.now() - t0)));
        const ok = await client(s);
        ok.send({ t: 'join', room: code, name: 'certo' });
        await ok.until(() => ok.inbox.some((m) => m.t === 'seat' || m.t === 'error'));
        expect(ok.errors()).toEqual([]);
    });
    it('socket: o mesmo codigo errado repetido nao fecha o socket; 5 distintos fecham', async () => {
        const s = await boot({ guessFailsPerIp: 1000 });
        const { code } = await createRoom(s);
        const g = await client(s);
        for (let i = 0; i < 8; i++)
            g.send({ t: 'join', room: wrong(code), name: 'x' });
        await g.until(() => g.errors().length === 8);
        g.send({ t: 'join', room: code, name: 'x' });
        await g.until(() => g.inbox.some((m) => m.t === 'seat'));
        expect(g.closed).toBeNull();
    });
    it('mapa de palpites tem teto: passou de guessMaxIps, a entrada mais velha sai', async () => {
        const s = await boot({ clientIpHeader: 'x-ip', guessFailsPerIp: 1, guessMaxIps: 2 });
        const { code } = await createRoom(s);
        const lock = async (ip) => { const c = await client(s, ip); c.send({ t: 'watch', room: wrong(code) }); await c.until(() => c.errors().length === 1); c.ws.close(); };
        const try_ = async (ip) => {
            const c = await client(s, ip);
            c.send({ t: 'watch', room: code });
            await c.until(() => c.inbox.some((m) => m.t === 'role' || m.t === 'error'));
            c.ws.close();
            return c.errors().length ? 'locked' : 'open';
        };
        await lock('10.0.0.1');
        await lock('10.0.0.2');
        expect(await try_('10.0.0.1')).toBe('locked');
        await lock('10.0.0.3'); // 3a entrada: descarta 10.0.0.1
        expect(await try_('10.0.0.1')).toBe('open');
        expect(await try_('10.0.0.3')).toBe('locked');
    });
    it('IPv6 conta pelo /64: trocar de endereco dentro do /64 nao escapa do bloqueio', async () => {
        const s = await boot({ clientIpHeader: 'x-ip', guessFailsPerIp: 1 });
        const { code } = await createRoom(s);
        const a = await client(s, '2001:db8:1:2::a');
        a.send({ t: 'watch', room: wrong(code) });
        await a.until(() => a.errors().length === 1);
        const b = await client(s, '2001:db8:1:2:ffff::b');
        b.send({ t: 'watch', room: code });
        await b.until(() => b.errors().length === 1);
        expect(b.errors()).toEqual(['server_full']);
        const other = await client(s, '2001:db8:1:3::a');
        other.send({ t: 'watch', room: code });
        await other.until(() => other.inbox.some((m) => m.t === 'role' || m.t === 'error'));
        expect(other.errors()).toEqual([]);
    });
    it('guessKey: IPv4 e mapeado iguais; IPv6 vira o /64', () => {
        expect(guessKey('203.0.113.9')).toBe('203.0.113.9');
        expect(guessKey('::ffff:203.0.113.9')).toBe('203.0.113.9');
        expect(guessKey('2001:0db8:0001:0002:aaaa::1')).toBe('2001:db8:1:2::/64');
        expect(guessKey('2001:db8::1')).toBe('2001:db8:0:0::/64');
        expect(guessKey('::1')).toBe('0:0:0:0::/64');
        expect(guessKey('fe80::1%eth0')).toBe('fe80:0:0:0::/64');
    });
    it('sockets por IP tem teto: o excedente recebe 429 no upgrade', async () => {
        const s = await boot({ maxSocketsPerIp: 2 });
        await client(s);
        const second = await client(s);
        const third = new C(s.port);
        await expect(third.open()).rejects.toThrow('429');
        second.ws.close();
        await second.until(() => second.closed !== null);
        await new Promise((r) => setTimeout(r, 50));
        await client(s); // a vaga do socket fechado volta
    });
});
describe('#78 host nao e herdado', () => {
    const peer = (log) => ({ send: (m) => log.push(m), sendRaw: () => undefined, close: () => undefined });
    it('Room: so a primeira arena e host; quando ela sai, ninguem herda', () => {
        const room = new Room('ABCD', { joinUrl: 'https://x/play/', botEveryTicks: 90, humanBotEveryTicks: 330 });
        const a = [];
        const b = [];
        const c = [];
        const pa = peer(a);
        const pb = peer(b);
        const pc = peer(c);
        room.addArena(pa);
        room.addArena(pb);
        expect(room.host).toBe(pa);
        room.drop(pa);
        expect(room.host).toBeNull();
        room.addArena(pc); // watch depois que a TV caiu
        expect(room.host).toBeNull();
        expect([...b, ...c].filter((m) => m.t === 'role').map((m) => m.role)).toEqual(['spectator', 'spectator']);
        expect(room.handle(pb, { t: 'start' })).toBe('not_host');
    });
    it('servidor: watch depois que a TV cai recebe spectator e nao inicia', async () => {
        const s = await boot();
        const { tv, code } = await createRoom(s);
        tv.ws.close();
        await tv.until(() => tv.closed !== null);
        await new Promise((r) => setTimeout(r, 50));
        const w = await client(s);
        w.send({ t: 'watch', room: code });
        await w.until(() => w.inbox.some((m) => m.t === 'role'));
        w.send({ t: 'start' });
        await w.until(() => w.errors().length > 0);
        expect(w.inbox.filter((m) => m.t === 'role').map((m) => m.role)).toEqual(['spectator']);
        expect(w.errors()).toEqual(['not_host']);
    });
});
