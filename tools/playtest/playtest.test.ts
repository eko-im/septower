// Guarda do playtest: uma partida inteira no servidor real (1 arena + 2 humanos de script + 5 bots) tem que chegar em results.
import { describe, expect, it } from 'vitest';
import { runPlaytest } from './playtest.js';

describe('playtest headless no servidor real', () => {
  it('SURVIVAL com 7 vagas chega em results sem erro, NaN, queda ou excecao', async () => {
    const r = await runPlaytest({ mode: 'SURVIVAL', difficulty: 'INTERN', theme: 'arcane', seed: 42, humans: ['samuel', 'rogerio'], maxSeconds: 60 });
    expect(r.reachedResults).toBe(true);
    expect(r.seats).toHaveLength(7);
    expect(r.seats.filter((s) => !s.bot)).toHaveLength(2);
    expect(r.seats.every((s) => s.landed > 0)).toBe(true);
    expect(r.errors).toEqual({});
    expect(r.disconnects).toEqual([]);
    expect(r.nanFields).toBe(0);
    expect(r.exceptions).toEqual([]);
    expect(r.arena.snapshots).toBeGreaterThan(0);
  }, 90_000);
});
