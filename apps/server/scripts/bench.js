// Mede o p99 de Match.step() com 7 vagas (bots) no loop real do servidor.
// Uso: npm run bench -w @septower/server   (BENCH_SECONDS=30 por padrao)
import WebSocket from 'ws';
import { startServer } from '../src/server.js';
const seconds = Number(process.env.BENCH_SECONDS ?? 30);
const server = await startServer({ port: 0, host: '127.0.0.1', staticDirs: { arena: '.', play: '.' } });
const ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws`);
await new Promise((ok) => ws.once('open', ok));
ws.send(JSON.stringify({ t: 'create' }));
ws.send(JSON.stringify({ t: 'config', config: { mode: 'RACE', difficulty: 'PLENO', episode: 1, theme: 'arcane', bots: 7 } }));
ws.send(JSON.stringify({ t: 'start' }));
let height = 0;
let matches = 1;
ws.on('message', (d) => {
    const m = JSON.parse(d.toString());
    if (m.t === 'snapshot')
        height = Math.max(height, ...m.snap.seats.map((s) => s.height));
    // Partida acabou antes do tempo: joga de novo para manter 7 vagas rodando.
    if (m.t === 'results') {
        matches++;
        ws.send(JSON.stringify({ t: 'again' }));
        ws.send(JSON.stringify({ t: 'start' }));
    }
});
await new Promise((ok) => setTimeout(ok, seconds * 1000));
const s = server.stats();
console.log(JSON.stringify({ seconds, seats: 7, ticks: s.ticks, matches, p50: s.tickP50Ms.toFixed(3), p99: s.tickP99Ms.toFixed(3), max: s.tickMaxMs.toFixed(3), maxHeight: height.toFixed(2) }));
ws.close();
await server.close();
