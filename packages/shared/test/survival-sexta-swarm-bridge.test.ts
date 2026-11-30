// R22 (issue #33): SURVIVAL Sexta 18h. A light do Emilson (leva o bloco mais torto para z=0) e a viga do Nelcael
// derrubavam a propria torre 3D: Emilson 0,09x e Nelcael 0,02x a media (1920 partidas, 7 bots do servidor,
// seeds 5000-6919). Na SURVIVAL Sexta 18h a light do Emilson nao faz nada e a viga dura 0 s; o resto segue igual.
// A PUZZLE fica com emilson-puzzle-swarm.test.ts e nelcael-puzzle-bridge.test.ts.
// Ver reports/septower-r22-survival-emilson.md.
import { beforeAll, describe, expect, it } from 'vitest';
import {
  DIFFICULTIES, Match, PHYSICS, SUPREME, initPhysics,
  type CharacterId, type DifficultyId, type ModeId,
} from '../src/index.js';

beforeAll(async () => { await initPhysics(); });

const MODES_HERE: readonly ModeId[] = ['RACE', 'SURVIVAL'];
const off = (mode: ModeId, d: DifficultyId) => mode === 'SURVIVAL' && d === 'FRIDAY_18H';

/** Pousa 1 peca, inclina o bloco pousado, lanca a light do Emilson e diz se o bloco voltou a ficar reto. */
const swarmFixes = (mode: ModeId, difficulty: DifficultyId) => {
  const m = new Match({ seed: 42, seats: [{ character: 'emilson' }, { character: null }], mode, difficulty, episode: 2, theme: 'vek' });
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

/** Ticks de efeito `fx` depois de 1 magia light e 1 passo (a partida comeca com 1 carga). */
const fxAfterLight = (mode: ModeId, difficulty: DifficultyId, character: CharacterId, fx: string) => {
  const m = new Match({ seed: 42, seats: [{ character }, { character: null }], mode, difficulty, episode: 1, theme: 'vek' });
  m.push(0, { t: 'magic', side: 'light' });
  m.step();
  const v = (m.seats[0] as unknown as { fx: Map<string, number> }).fx.get(fx) ?? 0;
  m.free();
  return v;
};

describe('SURVIVAL Sexta 18h: light do Emilson e viga do Nelcael (R22)', () => {
  it('Emilson: a light nao mexe so na SURVIVAL Sexta 18h; RACE e SURVIVAL nos outros niveis endireitam', () => {
    for (const d of Object.keys(DIFFICULTIES) as DifficultyId[]) {
      for (const mode of MODES_HERE) expect(swarmFixes(mode, d), `${mode}/${d}`).toBe(!off(mode, d));
    }
  });

  it('Nelcael: viga de 0 s so na SURVIVAL Sexta 18h; RACE e SURVIVAL nos outros niveis: a do roster', () => {
    const full = Math.round(SUPREME.nelcael.bridgeSeconds * PHYSICS.tickHz);
    for (const d of Object.keys(DIFFICULTIES) as DifficultyId[]) {
      for (const mode of MODES_HERE) {
        const v = fxAfterLight(mode, d, 'nelcael', 'bridge');
        if (off(mode, d)) expect(v, `${mode}/${d}`).toBe(0);
        else expect(v, `${mode}/${d}`).toBeGreaterThan(full - 3);
      }
    }
  });

  it('SURVIVAL Sexta 18h: a light dos outros segue igual (laser do Rogerio)', () => {
    const laser = Math.round(SUPREME.rogerio.laserSeconds * PHYSICS.tickHz);
    expect(fxAfterLight('SURVIVAL', 'FRIDAY_18H', 'rogerio', 'laser')).toBeGreaterThan(laser - 3);
  });
});
