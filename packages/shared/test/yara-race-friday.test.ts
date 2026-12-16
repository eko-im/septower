// R17 (issue #33): Yara na RACE Sexta 18h. Com o hard drop 30% mais lento ela vencia 0,42x a media
// (1920 partidas, 7 bots do servidor, seeds 5000-6919); sem a deficiencia, 1,39x. Na RACE Sexta o hard drop
// dela fica 15% mais lento. So ali: os outros modos e dificuldades seguem com 0,7.
// Ver reports/septower-r17-yara-race-sexta.md.
import { beforeAll, describe, expect, it } from 'vitest';
import {
  DIFFICULTIES, MODES, Match, PHYSICS, ROSTER, initPhysics, resolveModifiers,
  type CharacterId, type DifficultyId, type ModeId,
} from '../src/index.js';

beforeAll(async () => { await initPhysics(); });

const hardSpeed = (mode: ModeId, difficulty: DifficultyId, character: CharacterId = 'yara') => {
  const m = new Match({ seed: 42, seats: [{ character }], mode, difficulty, episode: 1, theme: 'datacenter' });
  const s = m.seats[0]!;
  const v = m.fallSpeed({ ...s, hard: true });
  m.free();
  return v;
};

describe('Yara: hard drop na RACE Sexta 18h (R17)', () => {
  it('RACE Sexta: 15% mais lento; todo outro modo e dificuldade: 30%', () => {
    expect(hardSpeed('RACE', 'FRIDAY_18H')).toBeCloseTo(PHYSICS.hardDropSpeed * 0.85, 6);
    for (const d of Object.keys(DIFFICULTIES) as DifficultyId[]) {
      for (const mode of Object.keys(MODES) as ModeId[]) {
        if (mode === 'RACE' && d === 'FRIDAY_18H') continue;
        expect(hardSpeed(mode, d), `${mode}/${d}`).toBeCloseTo(PHYSICS.hardDropSpeed * 0.7, 6);
      }
    }
  });

  it('RACE Sexta: os outros personagens seguem com o hard drop do roster', () => {
    for (const c of ROSTER) {
      if (c.id === 'yara') continue;
      expect(hardSpeed('RACE', 'FRIDAY_18H', c.id), c.id)
        .toBeCloseTo(PHYSICS.hardDropSpeed * resolveModifiers(c.id).hardDropMul, 6);
    }
  });
});
