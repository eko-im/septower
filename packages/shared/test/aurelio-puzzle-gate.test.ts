// R19 (issue #33): Aurelio na PUZZLE. Com 2-3 vidas, os 3 blocos perdoados do Quality Gate valiam vida extra:
// 1,65x (INTERN), 1,90x (PLENO) e 1,97x (STAFF) a media (1920 partidas, 7 bots do servidor, seeds 5000-6919).
// Sem o gate 0,74x; com 1 bloco 1,14x. Na PUZZLE dessas dificuldades o gate perdoa 1 bloco; o resto segue com 3.
// Ver reports/septower-r19-puzzle-roster.md.
// R36 (#100): na Sexta 18h (SURVIVAL e PUZZLE com 1 vida) os 3 blocos eram 3 vidas extras: Aurelio 1,98x na SURVIVAL
// Sexta 6p (120 partidas, 6 bots). Com 1 bloco: 1,21x. Agora a Sexta tambem perdoa 1 bloco nos dois modos.
import { beforeAll, describe, expect, it } from 'vitest';
import {
  DIFFICULTIES, MODES, Match, ROSTER, SUPREME, initPhysics,
  type CharacterId, type DifficultyId, type ModeId,
} from '../src/index.js';

beforeAll(async () => { await initPhysics(); });

const PUZZLE_GATED: readonly DifficultyId[] = ['INTERN', 'PLENO', 'STAFF'];

/** gateLeft logo depois da magia light (a partida comeca com 1 carga). */
const gateAfterLight = (mode: ModeId, difficulty: DifficultyId, character: CharacterId = 'aurelio') => {
  const m = new Match({ seed: 42, seats: [{ character }, { character: null }], mode, difficulty, episode: 1, theme: 'vek' });
  m.push(0, { t: 'magic', side: 'light' });
  m.step();
  const v = m.seats[0]!.gateLeft;
  m.free();
  return v;
};

describe('Aurelio: Quality Gate na PUZZLE (R19)', () => {
  it('PUZZLE e SURVIVAL Sexta: perdoa 1 bloco; todo outro modo e dificuldade: o do roster', () => {
    expect(SUPREME.aurelio.qualityGateBlocks).toBe(3);
    for (const d of Object.keys(DIFFICULTIES) as DifficultyId[]) {
      for (const mode of Object.keys(MODES) as ModeId[]) {
        const gated = (mode === 'PUZZLE' && PUZZLE_GATED.includes(d)) || (mode !== 'RACE' && d === 'FRIDAY_18H');
        const want = gated ? 1 : SUPREME.aurelio.qualityGateBlocks;
        expect(gateAfterLight(mode, d), `${mode}/${d}`).toBe(want);
      }
    }
  });

  it('PUZZLE: os outros personagens nao ganham Quality Gate', () => {
    for (const c of ROSTER) {
      if (c.id === 'aurelio') continue;
      for (const d of PUZZLE_GATED) expect(gateAfterLight('PUZZLE', d, c.id), `${c.id}/${d}`).toBe(0);
    }
  });
});
