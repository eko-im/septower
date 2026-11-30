// R20 (issue #33): Rafael na PUZZLE 3D. O laco dark (peca ativa do rival para o meio do pedestal) dava
// 2,32x (STAFF) e 2,49x (Sexta 18h) a media (1920 partidas, 7 bots do servidor, seeds 5000-6919).
// Sem a dark 0,84x na Sexta; no 2D ela pesa pouco e fica. Ver reports/septower-r20-puzzle-roster.md.
import { beforeAll, describe, expect, it } from 'vitest';
import {
  DIFFICULTIES, MODES, Match, PHYSICS, initPhysics,
  type CharacterId, type DifficultyId, type ModeId,
} from '../src/index.js';

beforeAll(async () => { await initPhysics(); });

const PUZZLE_NO_DARK: readonly DifficultyId[] = ['STAFF', 'FRIDAY_18H'];

/** Rafael (vaga 0) lanca a dark na vaga 1, com a peca dela 2 casas a direita. Devolve o x relativo ao pedestal. */
const afterDark = (mode: ModeId, difficulty: DifficultyId) => {
  const m = new Match({ seed: 42, seats: [{ character: 'rafael' }, { character: null }], mode, difficulty, episode: 1, theme: 'vek' });
  const t = m.seats[1]!;
  m.step();
  for (let i = 0; i < 2; i++) { m.push(1, { t: 'move', dx: 1, dz: 0 }); m.step(); m.run(PHYSICS.inputCooldownTicks); }
  const p = t.active!;
  const before = p.body.translation().x - t.originX;
  m.seats[0]!.charge = 1;
  m.push(0, { t: 'magic', side: 'dark', target: 1 });
  m.step();
  const after = p.body.translation().x - t.originX;
  m.free();
  return { before, after };
};

/** Dark de outro personagem na vaga 1: a proxima peca forcada (Suleiman: MEGA6). */
const forcedAfterDark = (character: CharacterId, difficulty: DifficultyId) => {
  const m = new Match({ seed: 42, seats: [{ character }, { character: null }], mode: 'PUZZLE', difficulty, episode: 1, theme: 'vek' });
  m.step();
  m.seats[0]!.charge = 1;
  m.push(0, { t: 'magic', side: 'dark', target: 1 });
  m.step();
  const v = m.seats[1]!.forcedNext;
  m.free();
  return v;
};

describe('Rafael: laco dark na PUZZLE 3D (R20)', () => {
  it('PUZZLE STAFF/Sexta 18h: a peca fica; todo outro modo e dificuldade: vai para o meio', () => {
    for (const d of Object.keys(DIFFICULTIES) as DifficultyId[]) {
      for (const mode of Object.keys(MODES) as ModeId[]) {
        const { before, after } = afterDark(mode, d);
        expect(before, `${mode}/${d}`).toBeCloseTo(2 * PHYSICS.gridStep, 6);
        const off = mode === 'PUZZLE' && PUZZLE_NO_DARK.includes(d);
        expect(after, `${mode}/${d}`).toBeCloseTo(off ? before : 0, 6);
      }
    }
  });

  it('PUZZLE 3D: a dark dos outros personagens segue valendo', () => {
    for (const d of PUZZLE_NO_DARK) expect(forcedAfterDark('suleiman', d), d).toBe('MEGA6');
  });
});
