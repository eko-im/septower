// R20b (issue #33): Nelcael na PUZZLE 3D. A viga (light) derrubava a propria torre: ele vencia 0,09x (STAFF)
// e 0,04x (Sexta 18h) a media (1920 partidas, 7 bots do servidor, seeds 5000-6919); sem lancar magia 0,80x/0,56x.
// Na PUZZLE STAFF e Sexta 18h a viga dura 0 s; o resto segue com SUPREME.nelcael.bridgeSeconds.
// Ver reports/septower-r20b-puzzle-nelcael.md.
import { beforeAll, describe, expect, it } from 'vitest';
import {
  DIFFICULTIES, MODES, Match, PHYSICS, SUPREME, initPhysics,
  type CharacterId, type DifficultyId, type ModeId,
} from '../src/index.js';

beforeAll(async () => { await initPhysics(); });

const NO_BRIDGE: readonly DifficultyId[] = ['STAFF', 'FRIDAY_18H'];

/** Ticks de efeito `fx` depois de 1 magia light e 1 passo (a partida comeca com 1 carga). */
const fxAfterLight = (mode: ModeId, difficulty: DifficultyId, character: CharacterId, fx: string) => {
  const m = new Match({ seed: 42, seats: [{ character }, { character: null }], mode, difficulty, episode: 1, theme: 'vek' });
  m.push(0, { t: 'magic', side: 'light' });
  m.step();
  const v = (m.seats[0] as unknown as { fx: Map<string, number> }).fx.get(fx) ?? 0;
  m.free();
  return v;
};

describe('Nelcael: viga na PUZZLE 3D (R20b)', () => {
  it('PUZZLE STAFF/Sexta 18h: viga some; todo outro modo e dificuldade: a do roster', () => {
    const full = Math.round(SUPREME.nelcael.bridgeSeconds * PHYSICS.tickHz);
    expect(SUPREME.nelcael.bridgeSeconds).toBe(4);
    for (const d of Object.keys(DIFFICULTIES) as DifficultyId[]) {
      for (const mode of Object.keys(MODES) as ModeId[]) {
        if (mode === 'SURVIVAL' && d === 'FRIDAY_18H') continue; // R22: ver survival-sexta-swarm-bridge.test.ts
        const v = fxAfterLight(mode, d, 'nelcael', 'bridge');
        if (mode === 'PUZZLE' && NO_BRIDGE.includes(d)) expect(v, `${mode}/${d}`).toBe(0);
        else expect(v, `${mode}/${d}`).toBeGreaterThan(full - 3);
      }
    }
  });

  it('PUZZLE STAFF/Sexta 18h: a light dos outros segue igual (laser do Rogerio)', () => {
    const laser = Math.round(SUPREME.rogerio.laserSeconds * PHYSICS.tickHz);
    for (const d of NO_BRIDGE) expect(fxAfterLight('PUZZLE', d, 'rogerio', 'laser'), d).toBeGreaterThan(laser - 3);
  });
});
