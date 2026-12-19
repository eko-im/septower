// #159: a recusa bad_target leva o estado do alvo NA recusa. Alvo rival que ja saiu = corrida (gone);
// qualquer outro (o proprio celular, indice fora da partida) = erro de protocolo de verdade.
import { beforeAll, expect, it } from 'vitest';
import { initPhysics } from '@septower/shared';
import { Room, type BadTargetEvent, type Peer } from '../src/room.js';

beforeAll(async () => { await initPhysics(); });

const peer = (): Peer => ({ send: () => undefined, sendRaw: () => undefined, close: () => undefined });

it('onBadTarget: alvo eliminado antes do comando e corrida; o proprio indice e erro', () => {
  const seen: BadTargetEvent[] = [];
  const room = new Room('ABCD', { joinUrl: 'http://x/play/', botEveryTicks: 90, matchSeed: 42, onBadTarget: (e) => seen.push(e) });
  const arena = peer();
  const phone = peer();
  room.addArena(arena);
  expect(typeof room.join(phone, 'humano 1', 'T'.repeat(24))).toBe('object');
  expect(room.handle(phone, { t: 'pick', character: 'dimas' })).toBeNull();
  expect(room.handle(phone, { t: 'ready', on: true })).toBeNull();
  room.config = { ...room.config, bots: 2 };
  expect(room.handle(arena, { t: 'start' })).toBeNull();
  const match = room.match!;
  const me = match.seats.findIndex((s) => s.character === 'dimas');
  const rival = match.seats.findIndex((s, i) => i !== me);
  match.seats[rival]!.eliminated = true; // saiu entre o self do celular e o comando chegar
  expect(room.handle(phone, { t: 'cmd', cmd: { t: 'magic', side: 'dark', target: rival } })).toBe('bad_target');
  expect(room.handle(phone, { t: 'cmd', cmd: { t: 'magic', side: 'dark', target: me } })).toBe('bad_target');
  expect(room.handle(phone, { t: 'cmd', cmd: { t: 'magic', side: 'dark', target: 6 } })).toBe('bad_target');
  expect(seen).toEqual([
    { seat: 'humano 1', target: rival, gone: true },
    { seat: 'humano 1', target: me, gone: false },
    { seat: 'humano 1', target: 6, gone: false },
  ]);
  match.free();
});
