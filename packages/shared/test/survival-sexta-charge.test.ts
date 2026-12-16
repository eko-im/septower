// R24 (issue #33): SURVIVAL Sexta 18h. Sem a light do Tavio e a viga do Otto (R22, #113) os bots lancavam
// 3,15 magias/jogador (sim playtest, ep. 1-4, seeds 1-12), acima da meta 2-3. A recarga (R23, #114) baixava a magia
// mas tirava vitoria do Ivo. Aqui cada pouso soma 1,5 (carga a cada 6 pousos, nao 4), so na SURVIVAL Sexta 18h.
// Ver reports/septower-r24-survival-charge.md.
import { beforeAll, describe, expect, it } from 'vitest';
import { DIFFICULTIES, MAGIC, MODES, Match, ROSTER, initPhysics, matchRules, type DifficultyId, type ModeId } from '../src/index.js';

beforeAll(async () => { await initPhysics(); });

const MODE_IDS: readonly ModeId[] = ['RACE', 'SURVIVAL', 'PUZZLE'];

/** chargePerLand da main antes da R24 (5b4c991), fixo aqui para pegar mudanca em MODES. */
const BEFORE: Readonly<Record<ModeId, Readonly<Record<DifficultyId, number>>>> = {
  RACE: { INTERN: 3, PLENO: 3, STAFF: 1, FRIDAY_18H: 1 },
  SURVIVAL: { INTERN: 2, PLENO: 2, STAFF: 2, FRIDAY_18H: 2 },
  PUZZLE: { INTERN: 2, PLENO: 4, STAFF: 2, FRIDAY_18H: 2 },
};
// R38 (#33): a RACE INTERN passa a 4 (race-magic.test: 3 dava 1,88 magias por jogador, abaixo de 2).
const R38: Readonly<Partial<Record<ModeId, Readonly<Partial<Record<DifficultyId, number>>>>>> = { RACE: { INTERN: 4 } };
const base = (mode: ModeId, d: DifficultyId) => R38[mode]?.[d] ?? BEFORE[mode][d];

describe('SURVIVAL Sexta 18h: carga a cada 6 pousos (R24)', () => {
  it('1,5 so na SURVIVAL Sexta 18h; os outros modos e niveis seguem os seus, para todo personagem', () => {
    for (const d of Object.keys(DIFFICULTIES) as DifficultyId[]) {
      for (const mode of MODE_IDS) {
        const want = mode === 'SURVIVAL' && d === 'FRIDAY_18H' ? 1.5 : base(mode, d);
        expect(matchRules(mode, d).chargePerLand, `${mode}/${d}`).toBe(want);
        for (const c of ROSTER) {
          const m = new Match({ seed: 42, seats: [{ character: c.id }, { character: null }], mode, difficulty: d, episode: 1, theme: 'datacenter' });
          expect(m.mode.chargePerLand, `${mode}/${d}/${c.id}`).toBe(want);
          m.free();
        }
      }
    }
  });

  it('SURVIVAL Sexta 18h: carga inicial, recarga e vidas seguem os da SURVIVAL; 6 pousos por carga', () => {
    const r = matchRules('SURVIVAL', 'FRIDAY_18H');
    expect(r.startCharges).toBe(MODES.SURVIVAL.startCharges);
    expect(r.magicCooldownSeconds).toBe(MODES.SURVIVAL.magicCooldownSeconds);
    expect(r.lives).toBe(1); // R35 (#100): vidas por dificuldade
    expect(Math.ceil(MAGIC.piecesPerCharge / r.chargePerLand)).toBe(6);
  });
});
