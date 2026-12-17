// Auditoria 2 G1: ficar parado quase empatava com o bot. Parada, a peca cai reto no meio e a torre
// sobe sozinha; na SURVIVAL quem nao solta perde menos blocos e sobrevive ao bot.
// Regra: pessoa que deixa AFK_PIECES pecas seguidas cair sem nenhum toque sai da partida.
import { beforeAll, describe, expect, it } from 'vitest';
import { initPhysics, MODES, PHYSICS } from '@septower/shared';
import { AFK_PIECES, Room } from '../src/room.js';
beforeAll(async () => { await initPhysics(); });
const peer = () => ({ send: () => undefined, sendRaw: () => undefined, close: () => undefined });
const CAP = 180 * PHYSICS.tickHz;
/** 1 pessoa + 1 bot no ritmo de gente. `touch`: a pessoa manda 1 comando por peca. `goal`: meta fixa (devGoalHeight). */
function play(mode, seed, touch, bots = 1, goal) {
    const room = new Room('ABCD', { joinUrl: 'http://x/play/', botEveryTicks: 90, humanBotEveryTicks: 330, matchSeed: seed, devGoalHeight: goal });
    const arena = peer();
    room.addArena(arena);
    const phone = peer();
    expect(typeof room.join(phone, 'gente', 'T'.repeat(24))).toBe('object');
    expect(room.handle(phone, { t: 'pick', character: 'dimas' })).toBeNull();
    expect(room.handle(phone, { t: 'ready', on: true })).toBeNull();
    room.config = { ...room.config, mode, difficulty: 'INTERN', episode: 1, bots };
    expect(room.handle(arena, { t: 'start' })).toBeNull();
    const match = room.match;
    const human = room.seats.find((s) => s && !s.bot).matchIndex;
    let seen = 0;
    const parts = { botMs: 0, physicsMs: 0 };
    while (match.winner === null && match.tick < CAP) {
        const sp = match.seats[human].piecesSpawned;
        if (touch && sp !== seen) {
            seen = sp;
            room.handle(phone, { t: 'cmd', cmd: { t: 'soft', on: false } });
        }
        if (!room.step(parts))
            break;
    }
    const out = { humanWon: match.winner === human, over: room.phase === 'results', out: match.seats[human].eliminated, spawned: match.seats[human].piecesSpawned, lives: match.seats[human].lives };
    room.dispose();
    return out;
}
describe('auditoria 2 G1: AFK nao empata com o bot', () => {
    it.each(['SURVIVAL', 'RACE'])('%s INTERN: parada, a pessoa sai e nunca vence (6 seeds)', (mode) => {
        const runs = [1, 2, 3, 4, 5, 6].map((seed) => play(mode, seed, false));
        console.log(`${mode} parada:`, JSON.stringify(runs));
        expect(runs.filter((r) => r.humanWon)).toHaveLength(0);
        for (const r of runs)
            if (r.spawned > AFK_PIECES)
                expect(r.out).toBe(true);
    }, 120_000);
    it('um toque por peca basta: a pessoa nao sai por AFK', () => {
        const r = play('SURVIVAL', 1, true);
        expect(r.spawned).toBeGreaterThan(AFK_PIECES + 1);
        expect(!r.out || r.lives <= 0).toBe(true); // fora so por perder as vidas, nunca por AFK
    }, 120_000);
    // R36 (auditoria A1): com uma vaga so o dropAfk voltava cedo e a pessoa parada vencia a RACE no tempo-limite.
    it.each(['RACE', 'SURVIVAL', 'PUZZLE'])('%s INTERN sozinha (1 vaga): parada, sai, a partida acaba e nunca vence (6 seeds)', (mode) => {
        const runs = [1, 2, 3, 4, 5, 6].map((seed) => play(mode, seed, false, 0));
        console.log(`${mode} sozinha parada:`, JSON.stringify(runs));
        expect(runs.filter((r) => r.humanWon)).toHaveLength(0);
        for (const r of runs) {
            expect(r.out).toBe(true);
            expect(r.over).toBe(true);
            expect(r.spawned).toBe(AFK_PIECES + 1);
        }
    }, 120_000);
    // Meta fixa em 12 m (base da RACE): com a meta da RACE INTERN (7 m, #142) a pessoa chega antes de AFK_PIECES+2 pecas
    // e o teste deixa de provar o AFK. O que se prova e o AFK, nao a altura da meta.
    it('sozinha, um toque por peca basta: nao sai por AFK', () => {
        const r = play('RACE', 1, true, 0, MODES.RACE.goalHeight);
        expect(r.spawned).toBeGreaterThan(AFK_PIECES + 1);
        expect(r.out).toBe(false);
    }, 120_000);
});
