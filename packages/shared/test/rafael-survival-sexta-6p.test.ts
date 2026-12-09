// R33 (issue #33): Rafael na SURVIVAL Sexta 18h com 6 vagas vencia 1,83x a media (1920 partidas, 6 bots do servidor,
// seeds 5000-6919). Causa: a dark (laco) que leva a peca ativa do rival para o meio do pedestal. Ali a dark nao move nada
// (gasta a carga e conta como magia recebida). So ali: outras vagas, modos e dificuldades seguem com o laco.
// Ver reports/septower-r33-survival-sexta-6p-balance.md.
import { beforeAll, describe, expect, it } from 'vitest';
import {
  DIFFICULTIES, MODES, Match, PHYSICS, ROSTER, initPhysics, resolveModifiers,
  type CharacterId, type DifficultyId, type ModeId,
} from '../src/index.js';

beforeAll(async () => { await initPhysics(); });

const mods = (mode: ModeId, difficulty: DifficultyId, seats: number, character: CharacterId = 'rafael') => {
  const cast = [character, ...ROSTER.filter((r) => r.id !== character).map((r) => r.id)].slice(0, seats);
  const m = new Match({ seed: 42, seats: cast.map((c) => ({ character: c })), mode, difficulty, episode: 1, theme: 'vek' });
  const v = m.seats[0]!.mods;
  m.free();
  return v;
};

/** Rafael (vaga 0) lanca a dark na vaga 1, com a peca dela 2 passos fora do meio. Devolve o x final menos o meio. */
const lassoOffset = (mode: ModeId, seats: number) => {
  const m = new Match({
    seed: 42, seats: ['rafael', ...Array(seats - 1).fill(null)].map((character) => ({ character })),
    mode, difficulty: 'FRIDAY_18H', episode: 2, theme: 'vek',
  });
  const t = m.seats[1]!;
  m.step();
  for (let i = 0; i < 2; i++) { m.push(1, { t: 'move', dx: 1, dz: 0 }); m.step(); m.run(PHYSICS.inputCooldownTicks); }
  const p = t.active!;
  m.seats[0]!.charge = 1;
  m.push(0, { t: 'magic', side: 'dark', target: 1 });
  m.step();
  expect(t.active).toBe(p);
  expect(m.seats[0]!.charge).toBe(0);
  const dx = p.body.translation().x - t.originX;
  m.free();
  return dx;
};

describe('Rafael: dark (laco) na SURVIVAL Sexta 6 vagas (R33)', () => {
  it('SURVIVAL Sexta 6 vagas: dark nao move a peca, resto igual ao roster', () => {
    const v = mods('SURVIVAL', 'FRIDAY_18H', 6);
    expect(v.rivalLasso).toBe(false);
    expect({ ...v, rivalLasso: true }).toEqual(resolveModifiers('rafael'));
    expect(lassoOffset('SURVIVAL', 6)).toBeCloseTo(2 * PHYSICS.gridStep, 6);
  });

  it('outras vagas e modos na Sexta: a dark leva a peca ao meio', () => {
    expect(lassoOffset('SURVIVAL', 5)).toBe(0);
    expect(lassoOffset('SURVIVAL', 7)).toBe(0);
    expect(lassoOffset('RACE', 6)).toBe(0);
  });

  it('outras vagas, modos e dificuldades: laco do roster', () => {
    for (const d of Object.keys(DIFFICULTIES) as DifficultyId[]) {
      for (const mode of Object.keys(MODES) as ModeId[]) {
        for (const seats of [1, 3, 5, 6, 7]) {
          if (mode === 'SURVIVAL' && d === 'FRIDAY_18H' && seats === 6) continue;
          expect(mods(mode, d, seats).rivalLasso, `${mode}/${d}/${seats}`).toBe(true);
        }
      }
    }
  });

  it('SURVIVAL Sexta 6 vagas: so Pablo, Fernando, Rafael e Rose mudam', () => {
    for (const c of ROSTER) {
      if (c.id === 'rafael' || c.id === 'fernando' || c.id === 'pablo' || c.id === 'rose') continue; // Rose: R34
      expect(mods('SURVIVAL', 'FRIDAY_18H', 6, c.id), c.id).toEqual(resolveModifiers(c.id));
    }
  });
});
