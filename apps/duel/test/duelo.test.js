import { on } from 'node:events';
import { WebSocket } from 'ws';
import { expect, it } from 'vitest';
import { startServer } from '../src/server.js';
it('reserva duas torres, aplica o toque só na torre dona e retoma sem zerar a partida', async () => {
    const room = await startServer(0, '127.0.0.1');
    const origin = `http://127.0.0.1:${room.port}`;
    const sockets = [];
    function connect(role) {
        const socket = new WebSocket(`${origin.replace('http:', 'ws:')}/ws/${role}`, { origin });
        sockets.push(socket);
        const queue = on(socket, 'message', { signal: AbortSignal.timeout(4000) });
        return { socket, async next(type, phase) {
                for (;;) {
                    const msg = JSON.parse((await queue.next()).value[0].toString());
                    if (msg.type === type && (!phase || msg.phase === phase))
                        return msg;
                }
            } };
    }
    try {
        const arena = connect('arena');
        expect((await arena.next('state', 'waiting')).players).toEqual([false, false]);
        const first = connect('play');
        expect((await first.next('seat')).index).toBe(0);
        expect((await arena.next('state', 'waiting')).players).toEqual([true, false]);
        const second = connect('play');
        expect((await second.next('seat')).index).toBe(1);
        await arena.next('state', 'playing');
        const excess = connect('play');
        await excess.next('full');
        const before = await arena.next('frame');
        expect(before.shapes.map((s) => s.id)).toContain(before.snapshot.seats[1].bodies[0].id);
        second.socket.send(JSON.stringify({ t: 'move', dx: 1, dz: 0, seat: 0 }));
        let snap;
        do {
            snap = (await arena.next('frame')).snapshot;
        } while (snap.seats[1].bodies[0].pos.x === 0);
        expect(snap.seats.map(s => s.bodies[0].pos.x)).toEqual([0, 0.5]);
        second.socket.close();
        expect((await arena.next('state', 'paused')).players).toEqual([true, false]);
        const replacement = connect('play');
        expect((await replacement.next('seat')).index).toBe(1);
        await arena.next('state', 'playing');
        const resumed = (await arena.next('frame')).snapshot;
        expect(resumed.tick).toBeGreaterThan(snap.tick);
        expect(resumed.seats[1].bodies[0].pos.x).toBe(0.5);
    }
    finally {
        for (const socket of sockets)
            socket.close();
        await room.close();
    }
});
