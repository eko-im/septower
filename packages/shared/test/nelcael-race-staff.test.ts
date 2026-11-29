// R18 (issue #33): Nelcael na RACE STAFF. Com a MEGA6 a cada 12 pecas ele vencia 1,61x a media
// (1920 partidas, 7 bots do servidor, seeds 5000-6919); sem a MEGA6, 0,95x. Na RACE STAFF a MEGA6
// dele vem a cada 18 pecas. So ali: os outros modos e dificuldades seguem com 12.
// Ver reports/septower-r18-3d-roster.md.
import { beforeAll, describe, expect, it } from 'vitest';
import {
  DIFFICULTIES, MODES, Match, ROSTER, initPhysics, resolveModifiers,
  type CharacterId, type DifficultyId, type ModeId,
} from '../src/index.js';

beforeAll(async () => { await initPhysics(); });

const megaEvery = (mode: ModeId, difficulty: DifficultyId, character: CharacterId = 'nelcael') => {
  const m = new Match({ seed: 42, seats: [{ character }], mode, difficulty, episode: 1, theme: 'vek' });
  const v = m.seats[0]!.mods.megaPieceEvery;
  m.free();
  return v;
};

describe('Nelcael: MEGA6 na RACE STAFF (R18)', () => {
  it('RACE STAFF: a cada 18 pecas; todo outro modo e dificuldade: a cada 12', () => {
    expect(megaEvery('RACE', 'STAFF')).toBe(18);
    for (const d of Object.keys(DIFFICULTIES) as DifficultyId[]) {
      for (const mode of Object.keys(MODES) as ModeId[]) {
        if (mode === 'RACE' && d === 'STAFF') continue;
        expect(megaEvery(mode, d), `${mode}/${d}`).toBe(12);
      }
    }
  });

  it('RACE STAFF: os outros personagens seguem com a MEGA6 do roster', () => {
    for (const c of ROSTER) {
      if (c.id === 'nelcael') continue;
      expect(megaEvery('RACE', 'STAFF', c.id), c.id).toBe(resolveModifiers(c.id).megaPieceEvery);
    }
  });
});
