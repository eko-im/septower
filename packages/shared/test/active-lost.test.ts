// Auditoria A4: peca ativa que sai do pedestal caia ate o killPlaneY (-10 m): ~6 s sem nada para fazer.
import { beforeAll, describe, expect, it } from 'vitest';
import { Match, initPhysics, PHYSICS, type DifficultyId, type ModeId } from '../src/index.js';

beforeAll(async () => { await initPhysics(); });

const MODES: ModeId[] = ['RACE', 'SURVIVAL', 'PUZZLE'];
const DIFFS: DifficultyId[] = ['INTERN', 'PLENO', 'STAFF', 'FRIDAY_18H'];

describe('A4: peca ativa perdida sai logo', () => {
  for (const mode of MODES) for (const difficulty of DIFFS) {
    it(`${mode} ${difficulty}: da base do pedestal ate a peca nova < 2 s, e a perda ainda custa`, () => {
      const m = new Match({ seed: 1, seats: [{ character: null }, { character: null }], mode, difficulty, episode: 1, theme: 'vek' });
      const s = m.seats[0]!;
      const p = s.active!;
      // Sem hard drop: e o caso de quem ve a peca escapar e solta o celular.
      for (let i = 0; i < 8; i++) { m.push(0, { t: 'move', dx: 1, dz: 0 }); m.run(PHYSICS.inputCooldownTicks); }
      const bottom = () => p.body.translation().y + Math.min(...p.cells.map((c) => c[1])) - 0.5;
      // Abaixo do topo do pedestal (y 0) sem pousar: nada mais pega a peca.
      for (let i = 0; i < 20 * PHYSICS.tickHz && s.active === p && bottom() >= 0; i++) m.step();
      expect(s.active).toBe(p);
      const lost = s.lostBlocks, lives = s.lives, doom = m.tick;
      for (let i = 0; i < 20 * PHYSICS.tickHz && s.active === p; i++) m.step();
      expect(s.active).not.toBe(p);
      expect((m.tick - doom) / PHYSICS.tickHz).toBeLessThan(2);
      // Sem vantagem: perder a peca segue custando o bloco (e a vida, onde ha vidas).
      expect(s.lostBlocks).toBe(lost + 1);
      if (Number.isFinite(lives)) expect(s.lives).toBe(lives - 1);
      m.free();
    });
  }
});
