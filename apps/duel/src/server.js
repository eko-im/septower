import { randomInt } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { once } from 'node:events';
import { WebSocket, WebSocketServer } from 'ws';
import { initPhysics, Match, MODES, parseCommand, PHYSICS } from '@septower/shared';
/** Meta do duelo de dois celulares: 12 m (MODES.RACE), fixa. A RACE INTERN da arena tem meta propria (7 m desde o #142);
 * arena.js, controller/index.html e o README mostram 12 m, entao o duelo nao herda a meta da dificuldade. */
export const DUEL_GOAL_HEIGHT = MODES.RACE.goalHeight;
export function newDuelMatch(seed) {
    const match = new Match({ seed, seats: [{ character: null }, { character: null }], mode: 'RACE', difficulty: 'INTERN', episode: 2, theme: 'arcane' });
    match.mode = { ...match.mode, goalHeight: DUEL_GOAL_HEIGHT };
    return match;
}
// Explicit routes: never map an arbitrary request path onto the filesystem.
const routes = [
    ['/', '../arena/index.html', 'text/html'], ['/arena/arena.css', '../arena/arena.css', 'text/css'],
    ['/arena/arena.js', '../arena/arena.js', 'text/javascript'], ['/play', '../controller/index.html', 'text/html'],
    ['/play/play.js', '../controller/play.js', 'text/javascript'], ['/play/play.css', '../controller/play.css', 'text/css'],
    ['/arena/qr-generator.mjs', import.meta.resolve('qrcode-generator'), 'text/javascript'],
];
export async function startServer(port, host = '0.0.0.0') {
    await initPhysics();
    const files = new Map();
    await Promise.all(routes.map(async ([url, file, mime]) => {
        files.set(url, { data: await readFile(new URL(file, import.meta.url)), mime });
    }));
    const http = createServer((req, res) => {
        const path = req.url?.split('?')[0];
        const file = files.get(path === '/play/' ? '/play' : path ?? '');
        if (req.method !== 'GET' || !file) {
            res.writeHead(404).end();
            return;
        }
        res.writeHead(200, { 'Content-Type': `${file.mime}; charset=utf-8`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }).end(file.data);
    });
    const ws = new WebSocketServer({ noServer: true, maxPayload: 512, perMessageDeflate: false });
    const players = [null, null];
    const arenas = new Set();
    let match = null;
    let last = performance.now();
    let remainder = 0;
    let closing = false;
    const ips = Object.values(networkInterfaces()).flatMap(addrs => (addrs ?? []).filter(a => !a.internal && a.family === 'IPv4').map(a => a.address));
    let urls = [];
    const origins = new Set();
    function phase() {
        if (!match)
            return 'waiting';
        if (match.winner !== null)
            return 'won';
        return players.every(Boolean) ? 'playing' : 'paused';
    }
    function state() {
        const data = JSON.stringify({ type: 'state', players: players.map(Boolean), phase: phase(), winner: match?.winner ?? null, urls });
        for (const client of ws.clients)
            if (client.readyState === WebSocket.OPEN)
                client.send(data);
    }
    function newRace() {
        match?.free();
        match = newDuelMatch(randomInt(0x7fffffff));
    }
    function frame(recipients) {
        if (!match)
            return;
        // Full shapes per frame let a slow/new arena skip any frame independently.
        match.shapes();
        let data;
        for (const client of recipients)
            if (client.readyState === WebSocket.OPEN && client.bufferedAmount < 65536) {
                data ??= JSON.stringify({ type: 'frame', snapshot: match.snapshot(), shapes: match.allShapes() });
                client.send(data);
            }
    }
    const awaitingPong = new Set();
    ws.on('connection', (client, req) => {
        client.on('error', () => client.terminate());
        client.on('pong', () => awaitingPong.delete(client));
        client.on('close', () => awaitingPong.delete(client));
        const arena = req.url === '/ws/arena';
        const index = arena ? -1 : players.indexOf(null);
        if (!arena && index < 0) {
            client.send('{"type":"full"}');
            client.close(1008, 'Sala cheia');
            return;
        }
        if (arena)
            arenas.add(client);
        else {
            players[index] = client;
            client.send(JSON.stringify({ type: 'seat', index }));
            if (players.every(Boolean)) {
                if (!match)
                    newRace();
                last = performance.now();
                remainder = 0;
            }
        }
        state();
        if (arena)
            frame([client]);
        let windowStart = performance.now(), count = 0;
        client.on('message', (raw, binary) => {
            if (binary || closing)
                return;
            const now = performance.now();
            if (now - windowStart >= 1000) {
                count = 0;
                windowStart = now;
            }
            if (++count > 60)
                return;
            let msg;
            try {
                msg = JSON.parse(raw.toString());
            }
            catch {
                return;
            }
            if (arena) {
                if (msg?.t === 'restart' && phase() === 'won' && players.every(Boolean)) {
                    newRace();
                    last = now;
                    remainder = 0;
                    state();
                    frame(arenas);
                }
            }
            else if (match && phase() === 'playing') {
                const cmd = parseCommand(msg);
                if (cmd)
                    match.push(index, cmd);
            }
        });
        client.on('close', () => {
            if (arena) {
                arenas.delete(client);
                return;
            }
            players[index] = null;
            if (closing)
                return;
            if (players.every(p => !p)) {
                match?.free();
                match = null;
            }
            else
                match?.push(index, { t: 'soft', on: false });
            state();
        });
    });
    http.on('upgrade', (req, socket, head) => {
        // Reject cross-site browser sockets, including DNS aliases not advertised by this server.
        if (closing || !origins.has(`http://${req.headers.host}`) || req.headers.origin !== `http://${req.headers.host}` || !['/ws/arena', '/ws/play'].includes(req.url ?? '')) {
            socket.on('error', () => socket.destroy());
            socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
            return;
        }
        ws.handleUpgrade(req, socket, head, client => ws.emit('connection', client, req));
    });
    http.listen(port, host);
    await once(http, 'listening');
    const address = http.address();
    if (!address || typeof address === 'string')
        throw new Error('Porta TCP indisponível');
    const originFor = (ip) => new URL(`http://${ip}:${address.port}`).origin;
    for (const ip of ['localhost', '127.0.0.1', ...ips])
        origins.add(originFor(ip));
    urls = ips.map(ip => `${originFor(ip)}/play`);
    const timer = setInterval(() => {
        const now = performance.now();
        if (match && phase() === 'playing') {
            remainder += Math.min(100, now - last) * PHYSICS.tickHz / 1000;
            if (remainder >= 1) {
                while (remainder >= 1 && match.winner === null) {
                    match.step();
                    remainder--;
                }
                frame(arenas);
                if (match.winner !== null)
                    state();
            }
        }
        last = now;
    }, 1000 / 30);
    const heartbeat = setInterval(() => {
        for (const client of ws.clients) {
            if (awaitingPong.has(client))
                client.terminate();
            else if (client.readyState === WebSocket.OPEN) {
                awaitingPong.add(client);
                client.ping();
            }
        }
    }, 5000);
    return { port: address.port, urls, async close() {
            closing = true;
            clearInterval(timer);
            clearInterval(heartbeat);
            for (const client of ws.clients)
                client.terminate();
            ws.close();
            match?.free();
            match = null;
            const closed = once(http, 'close');
            http.close();
            // close() so fecha conexoes ociosas; um socket do navegador sem request terminado segura o close para sempre.
            http.closeAllConnections();
            await closed;
        } };
}
