// R21 (issue #33): Tavio na PUZZLE Sexta 18h. A light (Orquestracao Swarm) leva o bloco mais torto para z=0 e o
// endireita dentro da torre 3D: ele vencia 0,09x a media (1920 partidas, 7 bots do servidor, seeds 5000-6919).
// Na PUZZLE Sexta 18h a light nao faz nada; o resto (STAFF incluso) segue igual.
// Ver reports/septower-r21-puzzle-roster.md.
import { beforeAll, describe, expect, it } from 'vitest';
import {
  DIFFICULTIES, MODES, Match, initPhysics,
  type CharacterId, type DifficultyId, type ModeId,
} from '../src/index.js';

beforeAll(async () => { await initPhysics(); });

const NO_SWARM: readonly DifficultyId[] = ['FRIDAY_18H'];

/** Pousa 1 peca, inclina o bloco pousado, lanca a light e diz se o bloco voltou a ficar reto. */
const lightFixes = (mode: ModeId, difficulty: DifficultyId, character: CharacterId) => {
  const m = new Match({ seed: 42, seats: [{ character }, { character: null }], mode, difficulty, episode: 2, theme: 'datacenter' });
  type Body = { setRotation(q: object, w: boolean): void; rotation(): { x: number; y: number; z: number; w: number } };
  const seat = m.seats[0] as unknown as { landed: Body[]; charge: number };
  m.push(0, { t: 'hard' });
  for (let i = 0; i < 600 && seat.landed.length === 0; i++) m.step();
  const b = seat.landed[0]!;
  b.setRotation({ x: 0.2588, y: 0, z: 0, w: 0.9659 }, true); // 30 graus em x
  seat.charge = 1;
  m.push(0, { t: 'magic', side: 'light' });
  m.step();
  const r = b.rotation();
  m.free();
  return Math.abs(r.x) < 1e-3 && Math.abs(r.z) < 1e-3;
};

describe('Tavio: light na PUZZLE Sexta 18h (R21)', () => {
  it('PUZZLE Sexta 18h: a light nao mexe; todo outro modo e dificuldade: endireita o bloco', () => {
    for (const d of Object.keys(DIFFICULTIES) as DifficultyId[]) {
      for (const mode of Object.keys(MODES) as ModeId[]) {
        if (mode === 'SURVIVAL' && d === 'FRIDAY_18H') continue; // R22: ver survival-sexta-swarm-bridge.test.ts
        const fixed = lightFixes(mode, d, 'tavio');
        expect(fixed, `${mode}/${d}`).toBe(!(mode === 'PUZZLE' && NO_SWARM.includes(d)));
      }
    }
  });

  it('PUZZLE Sexta 18h: a light dos outros segue igual (laser do Dimas)', () => {
    for (const d of NO_SWARM) {
      const m = new Match({ seed: 42, seats: [{ character: 'dimas' }, { character: null }], mode: 'PUZZLE', difficulty: d, episode: 1, theme: 'datacenter' });
      m.push(0, { t: 'magic', side: 'light' });
      m.step();
      expect((m.seats[0] as unknown as { fx: Map<string, number> }).fx.get('laser') ?? 0, d).toBeGreaterThan(0);
      m.free();
    }
  });
});
