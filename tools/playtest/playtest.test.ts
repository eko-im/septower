// Guarda do playtest: uma partida inteira no servidor real (1 arena + 2 humanos de script + 5 bots) tem que chegar em results.
import { describe, expect, it } from 'vitest';
import { matchRules } from '@septower/shared';
import { runPlaytest } from './playtest.js';

describe('playtest headless no servidor real', () => {
  it('SURVIVAL com 7 vagas chega em results sem erro, NaN, queda ou excecao', async () => {
    const r = await runPlaytest({ mode: 'SURVIVAL', difficulty: 'INTERN', theme: 'arcane', seed: 42, humans: ['samuel', 'rogerio'], maxSeconds: 150 });
    expect(r.reachedResults).toBe(true);
    expect(r.seats).toHaveLength(7);
    expect(r.seats.filter((s) => !s.bot)).toHaveLength(2);
    expect(r.seats.every((s) => s.landed > 0)).toBe(true);
    // SURVIVAL INTERN 7 vagas tem `lives` vidas (R35, #100): quem caiu fora perdeu `lives` blocos, quem ficou perdeu menos.
    // Prova que perdidos vem do servidor.
    expect(r.seats.filter((s) => s.eliminated).length).toBeGreaterThan(0);
    // So campos do results (lives vem do ultimo snapshot, que pode estar 1 frame atras).
    const lives = matchRules('SURVIVAL', 'INTERN', 7).lives;
    expect(r.seats.filter((s) => s.eliminated !== s.lostBlocks >= lives)).toEqual([]);
    expect(r.errors).toEqual({});
    expect(r.disconnects).toEqual([]);
    expect(r.nanFields).toBe(0);
    expect(r.exceptions).toEqual([]);
    expect(r.arena.snapshots).toBeGreaterThan(0);
    // CA-04: com humano na sala os bots soltam a cada ~2,75 s. Medido seed 42: 18,6 s antes, 65,4 s depois.
  }, 200_000);

  it('lobby que falha (2 humanos no mesmo personagem) rejeita e nao deixa listener nem servidor pendurado', async () => {
    const before = [process.listenerCount('uncaughtException'), process.listenerCount('unhandledRejection')];
    await expect(runPlaytest({ mode: 'SURVIVAL', difficulty: 'INTERN', theme: 'arcane', seed: 1, humans: ['samuel', 'samuel'], maxSeconds: 5 }))
      .rejects.toThrow(/timeout esperando room/);
    expect([process.listenerCount('uncaughtException'), process.listenerCount('unhandledRejection')]).toEqual(before);
  }, 20_000);
});
