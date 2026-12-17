import { beforeAll, expect, it, vi } from 'vitest';
import { initPhysics, PHYSICS } from '@septower/shared';
import { Room } from '../src/room.js';
import { TickScheduler, TICK_WINDOW } from '../src/server.js';
beforeAll(initPhysics);
const room = (code) => new Room(code, { joinUrl: '/play/', botEveryTicks: 90, matchSeed: 0 });
it('mede as duas salas no mesmo passo, ate os envios de snapshot e results; so conta backlog ativo', () => {
    const scheduler = new TickScheduler();
    const rooms = new Map(['AAAA', 'BBBB'].map((code) => [code, room(code)]));
    let clock = 0;
    const arena = {
        send() { }, close() { },
        sendRaw(data) {
            const msg = JSON.parse(data);
            if (msg.t === 'snapshot')
                clock += 10;
            if (msg.t === 'results')
                clock += 100;
        },
    };
    vi.stubGlobal('performance', { now: () => clock++ });
    try {
        scheduler.advance(8.5 * PHYSICS.dt, rooms); // lobby, inclusive no descarte de backlog
        expect(scheduler.stats()).toMatchObject({ ticks: 0, tickSamples: 0, droppedTicks: 0, tickMaxMs: 0 });
        for (const r of rooms.values()) {
            r.addArena(arena);
            r.config = { ...r.config, bots: 2 };
            expect(r.handle(arena, { t: 'start' })).toBeNull();
            expect(r.match.config.seed).toBe(0);
        }
        expect(rooms.get('AAAA').state().seats).toEqual(rooms.get('BBBB').state().seats);
        scheduler.advance(6.5 * PHYSICS.dt, rooms); // 4 passos, 2 descartados e meia fracao zerada
        scheduler.advance(0.75 * PHYSICS.dt, rooms);
        const live = scheduler.stats();
        expect(live).toMatchObject({ ticks: 4, tickSamples: 4, droppedTicks: 2 });
        expect(live.tickBotP99Ms).toBeGreaterThanOrEqual(2);
        expect(live.tickPhysicsP99Ms).toBeGreaterThanOrEqual(2);
        expect(live.tickP99Ms).toBeGreaterThanOrEqual(20); // dois snapshots no quarto passo
        for (const r of rooms.values())
            r.match.winner = 0;
        scheduler.advance(8.5 * PHYSICS.dt, rooms);
        const final = scheduler.stats();
        expect(final).toMatchObject({ ticks: 5, tickSamples: 5, droppedTicks: 2, tickMaxMs: scheduler.tickMaxMs() });
        expect(final.tickP99Ms).toBeGreaterThanOrEqual(220); // dois snapshots e dois results no passo final
    }
    finally {
        vi.unstubAllGlobals();
        for (const r of rooms.values())
            r.dispose();
    }
});
it('expira o pico exatamente ao sobrescrever sua amostra, sem acumular o pico de toda a vida', () => {
    const scheduler = new TickScheduler();
    const r = room('AAAA');
    const rooms = new Map([[r.code, r]]);
    let clock = 0, cost = 10;
    vi.stubGlobal('performance', { now: () => clock });
    try {
        r.step = () => { clock += cost; return true; }; // carga sintetica: nao roda 16.384 passos de fisica
        scheduler.advance(PHYSICS.dt, rooms);
        cost = 1;
        for (let i = 1; i < TICK_WINDOW; i++)
            scheduler.advance(PHYSICS.dt, rooms);
        expect(scheduler.tickMaxMs()).toBe(10);
        scheduler.advance(PHYSICS.dt, rooms);
        expect(scheduler.tickMaxMs()).toBe(1);
        expect(scheduler.stats()).toMatchObject({ ticks: TICK_WINDOW + 1, tickSamples: TICK_WINDOW, tickMaxMs: 1 });
    }
    finally {
        vi.unstubAllGlobals();
    }
});
