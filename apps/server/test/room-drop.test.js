// Review PR #5 (Codex): soft drop segurado quando o socket cai nao pode ficar ligado ate o resume.
import { beforeAll, expect, it } from 'vitest';
import { initPhysics } from '@septower/shared';
import { Room } from '../src/room.js';
beforeAll(async () => { await initPhysics(); });
const peer = () => ({ send: () => undefined, sendRaw: () => undefined, close: () => undefined });
it('socket do celular cai com soft drop apertado: a vaga solta o soft', () => {
    const room = new Room('ABCD', { joinUrl: 'http://x/play/', botEveryTicks: 90, matchSeed: 42 });
    const arena = peer();
    const phone = peer();
    room.addArena(arena);
    const seat = room.join(phone, 'p0', 'T'.repeat(24));
    expect(typeof seat).toBe('object');
    expect(room.handle(phone, { t: 'pick', character: 'dimas' })).toBeNull();
    expect(room.handle(phone, { t: 'ready', on: true })).toBeNull();
    room.config = { ...room.config, bots: 0 };
    expect(room.handle(arena, { t: 'start' })).toBeNull();
    const match = room.match;
    expect(room.handle(phone, { t: 'cmd', cmd: { t: 'soft', on: true } })).toBeNull();
    match.step();
    expect(match.seats[0].soft).toBe(true);
    room.drop(phone);
    match.step();
    expect(match.seats[0].soft).toBe(false);
    match.free();
});
