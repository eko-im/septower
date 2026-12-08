// #78: codigo de sala por forca bruta e host herdado por `watch`.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import type { ServerMsg } from '@septower/shared';
import { startServer, type SeptowerServer, type ServerOptions } from '../src/server.js';
import { Room, type Peer } from '../src/room.js';

const dist = mkdtempSync(join(tmpdir(), 'septower-guess-'));
writeFileSync(join(dist, 'index.html'), 'ok');
const servers: SeptowerServer[] = [];
afterAll(async () => { for (const s of servers) await s.close(); });
async function boot(extra: Partial<ServerOptions> = {}) {
  const s = await startServer({ port: 0, host: '127.0.0.1', publicUrl: 'https://sala.example', staticDirs: { arena: dist, play: dist }, ...extra });
  servers.push(s);
  return s;
}

class C {
  readonly ws: WebSocket;
  readonly inbox: ServerMsg[] = [];
  closed: number | null = null;
  upgradeStatus: number | null = null;
  constructor(port: number) {
    this.ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    this.ws.on('message', (d) => this.inbox.push(JSON.parse(String(d))));
    this.ws.on('close', (code) => { this.closed = code; });
    this.ws.on('unexpected-response', (_req, res) => { this.upgradeStatus = res.statusCode ?? 0; this.ws.terminate(); });
    this.ws.on('error', () => undefined);
  }
  open() { return new Promise<void>((ok, ko) => { this.ws.once('open', () => ok()); this.ws.once('close', () => ko(new Error(`fechou ${this.upgradeStatus}`))); }); }
  send(m: unknown) { this.ws.send(JSON.stringify(m)); }
  async until(pred: () => boolean, ms = 3000) {
    const end = Date.now() + ms;
    while (!pred()) { if (Date.now() > end) throw new Error(`timeout; ${JSON.stringify(this.inbox.slice(-3))}`); await new Promise((r) => setTimeout(r, 10)); }
  }
  errors() { return this.inbox.filter((m) => m.t === 'error').map((m) => (m as { code: string }).code); }
}
async function client(s: SeptowerServer) { const c = new C(s.port); await c.open(); return c; }
async function createRoom(s: SeptowerServer) {
  const tv = await client(s);
  tv.send({ t: 'create' });
  await tv.until(() => tv.inbox.some((m) => m.t === 'room'));
  const room = tv.inbox.find((m) => m.t === 'room') as Extract<ServerMsg, { t: 'room' }>;
  return { tv, code: room.state.code };
}
const wrong = (code: string) => (code === 'ZZZZ' ? 'YYYY' : 'ZZZZ');

describe('#78 palpite de codigo de sala', () => {
  it('socket que erra 5 watch/join e fechado (4029); os palpites seguintes nao sao atendidos', async () => {
    const s = await boot({ guessFailsPerIp: 1000 });
    const { code } = await createRoom(s);
    const g = await client(s);
    for (let i = 0; i < 5; i++) g.send(i % 2 ? { t: 'join', room: wrong(code), name: 'x' } : { t: 'watch', room: wrong(code) });
    g.send({ t: 'watch', room: code }); // o 6o acertaria: socket ja cortado
    await g.until(() => g.closed !== null);
    expect(g.closed).toBe(4029);
    expect(g.errors()).toEqual(['no_room', 'no_room', 'no_room', 'no_room', 'no_room']);
    expect(g.inbox.some((m) => m.t === 'role')).toBe(false);
  });

  it('IP que passa do teto fica bloqueado: ate o codigo certo responde no_room; outro socket nao escapa', async () => {
    const s = await boot({ guessFailsPerIp: 3, guessWindowMs: 60_000 });
    const { code } = await createRoom(s);
    const a = await client(s);
    for (let i = 0; i < 3; i++) a.send({ t: 'watch', room: wrong(code) });
    await a.until(() => a.errors().length === 3);
    const b = await client(s);
    b.send({ t: 'watch', room: code });
    b.send({ t: 'join', room: code, name: 'p' });
    await b.until(() => b.errors().length === 2);
    expect(b.errors()).toEqual(['no_room', 'no_room']);
    expect(b.inbox.some((m) => m.t === 'role' || m.t === 'seat')).toBe(false);
  });

  it('bloqueio acaba depois da janela e o fluxo normal (QR: join; TV: watch) volta', async () => {
    const s = await boot({ guessFailsPerIp: 2, guessWindowMs: 150 });
    const { code } = await createRoom(s);
    const a = await client(s);
    a.send({ t: 'watch', room: wrong(code) });
    a.send({ t: 'watch', room: wrong(code) });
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
    a.send({ t: 'watch', room: wrong(code) });
    a.send({ t: 'watch', room: wrong(code) });
    await a.until(() => a.errors().length === 2);
    await new Promise((r) => setTimeout(r, 250));
    const b = await client(s);
    b.send({ t: 'watch', room: wrong(code) });
    b.send({ t: 'watch', room: wrong(code) });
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
    expect(await probe()).toBe('locked'); // palpite durante o bloqueio tambem conta: bloqueio 3, 1.200 ms
    await new Promise((r) => setTimeout(r, 1400));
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
    expect(c.errors()).toEqual(['no_room']);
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
  const peer = (log: ServerMsg[]): Peer => ({ send: (m) => log.push(m), sendRaw: () => undefined, close: () => undefined });

  it('Room: so a primeira arena e host; quando ela sai, ninguem herda', () => {
    const room = new Room('ABCD', { joinUrl: 'https://x/play/', botEveryTicks: 90, humanBotEveryTicks: 330 });
    const a: ServerMsg[] = []; const b: ServerMsg[] = []; const c: ServerMsg[] = [];
    const pa = peer(a); const pb = peer(b); const pc = peer(c);
    room.addArena(pa);
    room.addArena(pb);
    expect(room.host).toBe(pa);
    room.drop(pa);
    expect(room.host).toBeNull();
    room.addArena(pc); // watch depois que a TV caiu
    expect(room.host).toBeNull();
    expect([...b, ...c].filter((m) => m.t === 'role').map((m) => (m as { role: string }).role)).toEqual(['spectator', 'spectator']);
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
    expect(w.inbox.filter((m) => m.t === 'role').map((m) => (m as { role: string }).role)).toEqual(['spectator']);
    expect(w.errors()).toEqual(['not_host']);
  });
});
