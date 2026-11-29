// Auditoria 2 G1: ficar parado quase empatava com o bot. Parada, a peca cai reto no meio e a torre
// sobe sozinha; na SURVIVAL quem nao solta perde menos blocos e sobrevive ao bot.
// Regra: pessoa que deixa AFK_PIECES pecas seguidas cair sem nenhum toque sai da partida.
import { beforeAll, describe, expect, it } from 'vitest';
import { initPhysics, PHYSICS, type ModeId } from '@septower/shared';
import { AFK_PIECES, Room, type Peer } from '../src/room.js';

beforeAll(async () => { await initPhysics(); });

const peer = (): Peer => ({ send: () => undefined, sendRaw: () => undefined, close: () => undefined });
const CAP = 180 * PHYSICS.tickHz;

/** 1 pessoa + 1 bot no ritmo de gente. `touch`: a pessoa manda 1 comando por peca. */
function play(mode: ModeId, seed: number, touch: boolean) {
  const room = new Room('ABCD', { joinUrl: 'http://x/play/', botEveryTicks: 90, humanBotEveryTicks: 330, matchSeed: seed });
  const arena = peer();
  room.addArena(arena);
  const phone = peer();
  expect(typeof room.join(phone, 'gente', 'T'.repeat(24))).toBe('object');
  expect(room.handle(phone, { t: 'pick', character: 'rogerio' })).toBeNull();
  expect(room.handle(phone, { t: 'ready', on: true })).toBeNull();
  room.config = { ...room.config, mode, difficulty: 'INTERN', episode: 1, bots: 1 };
  expect(room.handle(arena, { t: 'start' })).toBeNull();
  const match = room.match!;
  const human = room.seats.find((s) => s && !s.bot)!.matchIndex!;
  let seen = 0;
  const parts = { botMs: 0, physicsMs: 0 };
  while (match.winner === null && match.tick < CAP) {
    const sp = match.seats[human]!.piecesSpawned;
    if (touch && sp !== seen) { seen = sp; room.handle(phone, { t: 'cmd', cmd: { t: 'soft', on: false } }); }
    if (!room.step(parts)) break;
  }
  const out = { humanWon: match.winner === human, out: match.seats[human]!.eliminated, spawned: match.seats[human]!.piecesSpawned, lives: match.seats[human]!.lives };
  room.dispose();
  return out;
}

describe('auditoria 2 G1: AFK nao empata com o bot', () => {
  it.each(['SURVIVAL', 'RACE'] as ModeId[])('%s INTERN: parada, a pessoa sai e nunca vence (6 seeds)', (mode) => {
    const runs = [1, 2, 3, 4, 5, 6].map((seed) => play(mode, seed, false));
    console.log(`${mode} parada:`, JSON.stringify(runs));
    expect(runs.filter((r) => r.humanWon)).toHaveLength(0);
    for (const r of runs) if (r.spawned > AFK_PIECES) expect(r.out).toBe(true);
  }, 120_000);

  it('um toque por peca basta: a pessoa nao sai por AFK', () => {
    const r = play('SURVIVAL', 1, true);
    expect(r.spawned).toBeGreaterThan(AFK_PIECES + 1);
    expect(!r.out || r.lives <= 0).toBe(true); // fora so por perder as vidas, nunca por AFK
  }, 120_000);
});
