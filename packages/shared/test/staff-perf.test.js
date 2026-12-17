// R4-P: custo do tick no STAFF (3D) com 7 torres de pe. Antes (main 7c40509): p99 24 ms, com
// 330 de 330 corpos acordados. Orcamento a 120 Hz: 8,3 ms por tick.
// Rodar sozinho para ler o numero local: npx vitest run packages/shared/test/staff-perf.test.ts
import { beforeAll, describe, expect, it } from 'vitest';
import { Match, PHYSICS, initPhysics, placerCommand } from '../src/index.js';
beforeAll(async () => { await initPhysics(); });
const S = PHYSICS.tickHz;
const BUDGET_MS = 1000 / S; // 8,3 ms
// shortcut: o CI divide a maquina com outros testes em paralelo; la o teto e 2x. Local e 1x.
const FACTOR = Number(process.env.STAFF_BENCH_FACTOR ?? (process.env.CI ? 2 : 1));
describe('STAFF 7 vagas, torres de pe (r4 perf)', () => {
    it(`p99 do tick < ${BUDGET_MS.toFixed(1)} ms x ${FACTOR}; torres de pe; nem todo corpo acordado`, () => {
        const m = new Match({
            seed: 99, seats: Array.from({ length: 7 }, () => ({ character: null })),
            mode: 'RACE', difficulty: 'STAFF', episode: 1, theme: 'arcane',
        });
        // Meta alta: ninguem vence e as 7 torres seguem crescendo os 45 s inteiros.
        m.mode = { ...m.mode, goalHeight: 1000 };
        const bots = m.seats.map((_, i) => ({ matchIndex: i, paceTicks: 90 }));
        const times = [];
        let awake = 0;
        let dynamic = 0;
        for (let t = 0; t < 45 * S; t++) {
            for (const b of bots) {
                const c = placerCommand(m, b);
                if (c)
                    m.push(b.matchIndex, c);
            }
            const t0 = performance.now();
            m.step();
            const ms = performance.now() - t0;
            if (t >= S)
                times.push(ms); // 1o segundo fora: aquecimento do WASM (pico unico de ~70 ms)
            for (const s of m.seats)
                for (const b of s.landed) {
                    dynamic++;
                    if (!b.isSleeping())
                        awake++;
                }
            if (m.tick % 4 === 0)
                m.snapshot(); // como o servidor
        }
        times.sort((a, b) => a - b);
        const p99 = times[Math.floor(times.length * 0.99)];
        const landed = m.seats.map((s) => s.landed.length);
        const heights = m.seats.map((s) => m.towerHeight(s));
        const awakeShare = awake / Math.max(1, dynamic);
        const bodies = m.seats.reduce((n, s) => n + s.landed.length, 0);
        const colliders = m.seats.reduce((n, s) => n + s.landed.reduce((k, b) => k + b.numColliders(), 0), 0);
        console.log(`STAFF 7 vagas 45 s: p50=${times[times.length >> 1].toFixed(3)}ms p99=${p99.toFixed(3)}ms`
            + ` colisores/corpo=${(colliders / bodies).toFixed(2)} pousados=${landed.join(',')} alturas=${heights.map((h) => h.toFixed(1)).join(',')} acordados=${(awakeShare * 100).toFixed(0)}%`);
        // As torres estao de pe (o custo so aparece com elas): >= 8 m e >= 30 corpos por vaga.
        for (const h of heights)
            expect(h).toBeGreaterThanOrEqual(8);
        for (const n of landed)
            expect(n).toBeGreaterThanOrEqual(30);
        // Deterministicos (nao dependem da maquina). A torre parada dorme: antes 100% acordados.
        expect(awakeShare).toBeLessThan(0.95);
        // Celulas juntadas em caixas (cellBoxes): antes 4 colisores por peca de 4 cubos.
        expect(colliders / bodies).toBeLessThan(2.5);
        expect(p99).toBeLessThan(BUDGET_MS * FACTOR);
        m.free();
    }, 180_000);
});
