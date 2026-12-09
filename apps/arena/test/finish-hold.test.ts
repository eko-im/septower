// Review #142 (P2): a contagem de chegada da arena usa os mesmos modificadores da vaga que o sim. Na RACE INTERN o
// raceCharacterMods tira o +0,25 s do Aurélio: a contagem começa em 3 e o HUD não mostra "Regressão".
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { initPhysics, Match, matchRules, type DifficultyId } from '@septower/shared';
import { finishHoldFor } from '../src/cues.js';

beforeAll(() => initPhysics());

/** Espera de chegada que o sim aplica à vaga 0 (sim.ts: finishHoldSeconds + mods.finishHoldExtraSeconds). */
function simHold(difficulty: DifficultyId): number {
  const m = new Match({ seed: 1, seats: [{ character: 'aurelio' }, { character: null }, { character: null }], mode: 'RACE', difficulty, episode: 1, theme: 'arcane' });
  try { return m.mode.finishHoldSeconds + m.seats[0]!.mods.finishHoldExtraSeconds; } finally { m.free(); }
}

describe('contagem de chegada do Aurélio (review #142)', () => {
  it('RACE INTERN: 3 s, igual ao sim, sem extra', () => {
    const rules = { mode: 'RACE', difficulty: 'INTERN' } as const;
    expect(simHold('INTERN')).toBe(3);
    expect(finishHoldFor('aurelio', matchRules('RACE', 'INTERN').finishHoldSeconds, rules, 3)).toBe(simHold('INTERN'));
    expect(finishHoldFor('aurelio', 0, rules, 3)).toBe(0);
  });

  it('RACE PLENO: o extra de 0,25 s continua, igual ao sim', () => {
    const rules = { mode: 'RACE', difficulty: 'PLENO' } as const;
    expect(simHold('PLENO')).toBe(3.25);
    expect(finishHoldFor('aurelio', matchRules('RACE', 'PLENO').finishHoldSeconds, rules, 3)).toBe(simHold('PLENO'));
  });

  it('o HUD passa as regras da sala para finishHoldFor (contagem e texto "Regressão")', () => {
    const hud = readFileSync(new URL('../src/ui.ts', import.meta.url), 'utf8');
    expect(hud).toMatch(/const rules = room \? \{ mode: room\.config\.mode, difficulty: room\.config\.difficulty \} : null;/);
    expect(hud).toMatch(/finishHoldFor\(s\.character, holdSeconds, rules, n\)/);
    expect(hud).toMatch(/const extra = finishHoldFor\(s\.character, 0, rules, n\);/);
  });
});
