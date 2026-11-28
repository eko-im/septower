// HTTP (arena e controle) + WebSocket /ws no mesmo porto. Unico lugar onde a fisica roda.
import { randomBytes, randomInt } from 'node:crypto';
import { createReadStream, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { networkInterfaces } from 'node:os';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  initPhysics, parseClientMsg, PHYSICS, MAX_MESSAGE_BYTES, ROOM_CODE_LENGTH, ROOM_CODE_LETTERS,
  type ClientMsg, type ServerMsg,
} from '@septower/shared';
import { Room, type Peer } from './room.js';

export interface ServerOptions {
  port: number;
  host?: string;
  /** Base do QR/join (ex. https://sala.exemplo). Sem isso: primeiro IPv4 da LAN. */
  publicUrl?: string;
  /** Pastas de build do Vite servidas em /arena/ e /play/. */
  staticDirs: { arena: string; play: string };
  /** Sala sem nenhum socket por este tempo some. */
  roomIdleMs?: number;
  /** Balde de mensagens por socket: capacidade e recarga por segundo. */
  rateBurst?: number;
  ratePerSec?: number;
  botEveryTicks?: number;
  /** So dev/E2E: meta de altura baixa para a partida acabar rapido. */
  devGoalHeight?: number;
  /** Teto de salas vivas: cada sala em jogo custa CPU no mesmo loop de 120 Hz. */
  maxRooms?: number;
}

export interface Stats {
  rooms: number;
  ticks: number;
  /** Duracao de Match.step(), ms, nas ultimas TICK_WINDOW medidas. */
  tickP50Ms: number;
  tickP99Ms: number;
  tickMaxMs: number;
  dropped: { bad: number; rate: number };
}

export interface SeptowerServer {
  port: number;
  url: string;
  stats(): Stats;
  close(): Promise<void>;
}

const TICK_WINDOW = 1 << 14;
const MAX_CATCHUP_STEPS = 4;
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.wasm': 'application/wasm', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json',
};

export function lanUrl(port: number): string {
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list ?? []) if (a.family === 'IPv4' && !a.internal) return `http://${a.address}:${port}`;
  }
  return `http://localhost:${port}`;
}

function newRoomCode(taken: (c: string) => boolean): string {
  for (;;) {
    let c = '';
    for (let i = 0; i < ROOM_CODE_LENGTH; i++) c += ROOM_CODE_LETTERS[randomInt(ROOM_CODE_LETTERS.length)];
    if (!taken(c)) return c;
  }
}

function serveStatic(root: string, rel: string, res: ServerResponse): void {
  let file = normalize(join(root, rel));
  if (file !== root && !file.startsWith(root + sep)) {
    res.writeHead(404).end();
    return;
  }
  try {
    if (statSync(file).isDirectory()) file = join(file, 'index.html');
    const st = statSync(file);
    const stream = createReadStream(file);
    // Sem isto um EACCES/EISDIR depois do stat vira excecao nao tratada e derruba o servidor.
    stream.on('error', () => { if (res.headersSent) res.destroy(); else res.writeHead(404).end(); });
    stream.once('open', () => {
      res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream', 'content-length': st.size });
      stream.pipe(res);
    });
  } catch {
    const msg = rel === '/' || rel === '' ? 'build ausente: rode npm run build\n' : 'not found\n';
    res.writeHead(rel === '/' ? 503 : 404, { 'content-type': 'text/plain; charset=utf-8' }).end(msg);
  }
}

interface Conn {
  ws: WebSocket;
  peer: Peer;
  room: Room | null;
  tokens: number;
  last: number;
}

export async function startServer(o: ServerOptions): Promise<SeptowerServer> {
  if (o.devGoalHeight !== undefined && !(Number.isFinite(o.devGoalHeight) && o.devGoalHeight > 0)) {
    throw new Error(`devGoalHeight invalido: ${o.devGoalHeight} (precisa ser numero > 0)`);
  }
  await initPhysics();
  const maxRooms = o.maxRooms ?? 8;
  const roomIdleMs = o.roomIdleMs ?? 10 * 60_000;
  const burst = o.rateBurst ?? 60;
  const perSec = o.ratePerSec ?? 40;
  const dirs = { arena: resolve(o.staticDirs.arena), play: resolve(o.staticDirs.play) };

  const rooms = new Map<string, Room>();
  /** seatToken -> sala + vaga. O token so existe aqui e no celular dono dele. */
  const seatTokens = new Map<string, { room: Room; seat: number }>();
  const ticks = new Float64Array(TICK_WINDOW);
  let tickCount = 0;
  const dropped = { bad: 0, rate: 0 };
  const publicBase = o.publicUrl?.replace(/\/+$/, '');

  const http = createServer((req: IncomingMessage, res: ServerResponse) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405).end();
      return;
    }
    const path = decodeURIComponentSafe((req.url ?? '/').split('?')[0]!);
    if (path === null) { res.writeHead(400).end(); return; }
    if (path === '/' || path === '/arena') { res.writeHead(302, { location: '/arena/' }).end(); return; }
    if (path === '/play') { res.writeHead(302, { location: '/play/' + (req.url?.includes('?') ? req.url.slice(req.url.indexOf('?')) : '') }).end(); return; }
    if (path.startsWith('/arena/')) return serveStatic(dirs.arena, path.slice('/arena'.length), res);
    if (path.startsWith('/play/')) return serveStatic(dirs.play, path.slice('/play'.length), res);
    res.writeHead(404).end();
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES });
  http.on('upgrade', (req, socket, head) => {
    if ((req.url ?? '').split('?')[0] !== '/ws') { socket.destroy(); return; }
    wss.handleUpgrade(req, socket, head, (ws) => onConnection(ws));
  });

  function onConnection(ws: WebSocket): void {
    const peer: Peer = {
      send: (m: ServerMsg) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m)); },
      sendRaw: (d: string) => { if (ws.readyState === ws.OPEN) ws.send(d); },
      close: (code, reason) => ws.close(code, reason),
    };
    const conn: Conn = { ws, peer, room: null, tokens: burst, last: performance.now() };
    ws.on('message', (data, isBinary) => {
      const now = performance.now();
      conn.tokens = Math.min(burst, conn.tokens + ((now - conn.last) / 1000) * perSec);
      conn.last = now;
      if (conn.tokens < 1) { dropped.rate++; return; }
      conn.tokens--;
      const msg = isBinary ? null : parseClientMsg(data.toString());
      if (!msg) { dropped.bad++; peer.send({ t: 'error', code: 'bad_message' }); return; }
      const err = route(conn, msg);
      if (err) peer.send({ t: 'error', code: err });
    });
    ws.on('close', () => conn.room?.drop(peer));
    ws.on('error', () => ws.terminate());
  }

  function route(conn: Conn, msg: ClientMsg): ReturnType<Room['handle']> {
    const { peer } = conn;
    switch (msg.t) {
      case 'create': {
        if (conn.room) return 'wrong_phase';
        if (rooms.size >= maxRooms) return 'server_full';
        const base = publicBase ?? lanUrl(port);
        const room = new Room(newRoomCode((c) => rooms.has(c)), {
          joinUrl: `${base}/play/`,
          botEveryTicks: o.botEveryTicks ?? 90,
          ...(o.devGoalHeight !== undefined ? { devGoalHeight: o.devGoalHeight } : {}),
          onTick: (ms) => { ticks[tickCount++ % TICK_WINDOW] = ms; },
        });
        rooms.set(room.code, room);
        conn.room = room;
        room.addArena(peer);
        return null;
      }
      case 'watch': {
        if (conn.room) return 'wrong_phase';
        const room = rooms.get(msg.room);
        if (!room) return 'no_room';
        conn.room = room;
        room.addArena(peer);
        return null;
      }
      case 'join': {
        if (conn.room) return 'wrong_phase';
        const room = rooms.get(msg.room);
        if (!room) return 'no_room';
        const token = randomBytes(18).toString('base64url');
        const seat = room.join(peer, msg.name, token);
        if (typeof seat === 'string') return seat;
        seatTokens.set(token, { room, seat: seat.index });
        conn.room = room;
        peer.send({ t: 'seat', index: seat.index, seatToken: token });
        room.broadcastState();
        return null;
      }
      case 'resume': {
        if (conn.room) return 'wrong_phase';
        const hit = seatTokens.get(msg.seatToken);
        if (!hit || !rooms.has(hit.room.code)) return 'bad_token';
        const seat = hit.room.resume(peer, hit.seat);
        if (!seat) return 'bad_token';
        conn.room = hit.room;
        peer.send({ t: 'seat', index: seat.index, seatToken: msg.seatToken });
        hit.room.broadcastState();
        hit.room.replayResults(peer);
        return null;
      }
      default:
        if (!conn.room) return 'no_room';
        return conn.room.handle(peer, msg);
    }
  }

  // Passo fixo de 120 Hz com acumulador; no maximo 4 passos por volta (o resto do atraso e descartado).
  let acc = 0;
  let prev = performance.now();
  const loop = setInterval(() => {
    const now = performance.now();
    acc += (now - prev) / 1000;
    prev = now;
    let steps = 0;
    while (acc >= PHYSICS.dt && steps < MAX_CATCHUP_STEPS) {
      for (const room of rooms.values()) room.step();
      acc -= PHYSICS.dt;
      steps++;
    }
    if (acc >= PHYSICS.dt) acc = 0;
  }, 4);

  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [code, room] of rooms) {
      if (room.connected > 0) { room.lastActive = now; continue; }
      if (now - room.lastActive < roomIdleMs) continue;
      for (const t of room.tokens()) seatTokens.delete(t);
      room.dispose();
      rooms.delete(code);
    }
  }, Math.min(30_000, Math.max(50, roomIdleMs / 4)));

  await new Promise<void>((ok) => http.listen(o.port, o.host ?? '0.0.0.0', ok));
  const port = (http.address() as AddressInfo).port;

  return {
    port,
    url: `http://localhost:${port}`,
    stats(): Stats {
      const n = Math.min(tickCount, TICK_WINDOW);
      const sorted = Array.from(ticks.subarray(0, n)).sort((a, b) => a - b);
      const q = (p: number) => (n ? sorted[Math.min(n - 1, Math.floor(p * n))]! : 0);
      return { rooms: rooms.size, ticks: tickCount, tickP50Ms: q(0.5), tickP99Ms: q(0.99), tickMaxMs: n ? sorted[n - 1]! : 0, dropped: { ...dropped } };
    },
    async close() {
      clearInterval(loop);
      clearInterval(sweep);
      for (const room of rooms.values()) room.dispose();
      rooms.clear();
      for (const c of wss.clients) c.terminate();
      await new Promise<void>((ok) => wss.close(() => ok()));
      await new Promise<void>((ok) => http.close(() => ok()));
    },
  };
}

function decodeURIComponentSafe(s: string): string | null {
  try { return decodeURIComponent(s); } catch { return null; }
}
