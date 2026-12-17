// CA-04 (auditoria do conselho): bot soltava 1 peca a cada 0,75 s, inumano numa sala com gente.
// Com humano na sala o bot vai no ritmo de gente (humanBotEveryTicks) e ainda lanca magia.
// So bots (playtests de CI) mantem botEveryTicks: o significado deles nao muda.
import { beforeAll, describe, expect, it } from 'vitest';
import { initPhysics, PHYSICS } from '@septower/shared';
import { Room } from '../src/room.js';
beforeAll(async () => { await initPhysics(); });
const peer = () => ({ send: () => undefined, sendRaw: () => undefined, close: () => undefined });
const SECONDS = 30;
function race(withHuman) {
    const room = new Room('ABCD', { joinUrl: 'http://x/play/', botEveryTicks: 90, humanBotEveryTicks: 330, matchSeed: 7 });
    const arena = peer();
    room.addArena(arena);
    if (withHuman) {
        const phone = peer();
        expect(typeof room.join(phone, 'gente', 'T'.repeat(24))).toBe('object');
        expect(room.handle(phone, { t: 'pick', character: 'dimas' })).toBeNull();
        expect(room.handle(phone, { t: 'ready', on: true })).toBeNull();
    }
    room.config = { ...room.config, mode: 'RACE', difficulty: 'PLENO', episode: 2, bots: 3 };
    expect(room.handle(arena, { t: 'start' })).toBeNull();
    const match = room.match;
    const parts = { botMs: 0, physicsMs: 0 };
    // Meta fora de alcance: medimos o ritmo, nao quem ganha.
    match.mode = { ...match.mode, goalHeight: 1e9 };
    while (match.tick < SECONDS * PHYSICS.tickHz && room.step(parts))
        ;
    const bots = room.seats.filter((s) => s?.bot).map((s) => match.seats[s.matchIndex]);
    const perPiece = bots.map((b) => SECONDS / b.piecesSpawned);
    const casts = bots.reduce((n, b) => n + b.casts, 0);
    room.dispose();
    return { perPiece: Math.min(...perPiece), casts };
}
describe('CA-04: ritmo do bot', () => {
    it('sala com humano: cada bot gasta >= 2 s por peca e ainda lanca magia', () => {
        const r = race(true);
        console.log(`com humano: s/peca do bot mais rapido ${r.perPiece.toFixed(2)}, magias dos bots ${r.casts}`);
        expect(r.perPiece).toBeGreaterThanOrEqual(2);
        // Seed fixa, deterministico: medido 9 magias com castAfterTicks e 6 sem (bot lento quase nao chega ao hard).
        expect(r.casts).toBeGreaterThanOrEqual(8);
    }, 60_000);
    it('so bots: ritmo de playtest (botEveryTicks) fica igual', () => {
        const r = race(false);
        console.log(`so bots: s/peca do bot mais rapido ${r.perPiece.toFixed(2)}, magias ${r.casts}`);
        expect(r.perPiece).toBeLessThan(1.5);
    }, 60_000);
});
