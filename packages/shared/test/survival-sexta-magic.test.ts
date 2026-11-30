// R23 (issue #33): SURVIVAL Sexta 18h. Sem a light do Emilson e a viga do Nelcael (R22, #113) os bots lancavam mais
// as outras magias: 3,15 magias/jogador (sim playtest, ep. 1-4, seeds 1-12), acima da meta 2-3. Recarga de 2 s
// (era 1 s) so na SURVIVAL Sexta 18h: 2,67, perda igual (15,7%). Ver reports/septower-r23-survival-magic.md.
import { beforeAll, describe, expect, it } from 'vitest';
import { DIFFICULTIES, MODES, Match, PHYSICS, initPhysics, matchRules, type DifficultyId, type ModeId } from '../src/index.js';

beforeAll(async () => { await initPhysics(); });

/** Ticks de recarga depois de 1 magia (a partida comeca com 1 carga). */
const cooldownAfterCast = (mode: ModeId, difficulty: DifficultyId) => {
  const m = new Match({ seed: 42, seats: [{ character: 'rogerio' }, { character: null }], mode, difficulty, episode: 1, theme: 'vek' });
  m.push(0, { t: 'magic', side: 'light' });
  m.step();
  const v = (m.seats[0] as unknown as { magicCooldown: number }).magicCooldown;
  m.free();
  return v;
};

describe('SURVIVAL Sexta 18h: recarga de magia de 2 s (R23)', () => {
  it('2 s so na SURVIVAL Sexta 18h; SURVIVAL nos outros niveis e PUZZLE em todos: 1 s', () => {
    for (const d of Object.keys(DIFFICULTIES) as DifficultyId[]) {
      for (const mode of ['SURVIVAL', 'PUZZLE'] as const) {
        const s = mode === 'SURVIVAL' && d === 'FRIDAY_18H' ? 2 : 1;
        expect(cooldownAfterCast(mode, d), `${mode}/${d}`).toBeGreaterThan(Math.round(s * PHYSICS.tickHz) - 3);
        expect(cooldownAfterCast(mode, d), `${mode}/${d}`).toBeLessThanOrEqual(Math.round(s * PHYSICS.tickHz));
      }
    }
  });

  it('SURVIVAL Sexta 18h: carga inicial, pousos por carga e vidas seguem os da SURVIVAL', () => {
    const r = matchRules('SURVIVAL', 'FRIDAY_18H');
    expect(r.startCharges).toBe(MODES.SURVIVAL.startCharges);
    expect(r.chargePerLand).toBe(MODES.SURVIVAL.chargePerLand);
    expect(r.lives).toBe(MODES.SURVIVAL.lives);
  });
});
