// Smoke do playtest simulado: corrida curta (meta 3 m) com 3 "pessoas" no servidor real.
// Falha se o harness quebrar (lobby, TV, planejador, latencia, KPIs). A rodada completa fica fora do CI.
import { describe, expect, it } from 'vitest';
import { runKpis } from './kpi.js';
import { runSim, type SimResult } from './sim.js';

const verdict = (r: SimResult, id: string) => runKpis(r).find((k) => k.id === id)!.verdict;

describe('playtest simulado (bots com jeito de gente)', () => {
  it('3 vagas chegam em results, cada uma joga, e a TV mede latencia', async () => {
    const r = await runSim({ mode: 'RACE', difficulty: 'INTERN', episode: 2, seats: 3, seed: 7, devGoalHeight: 3, maxSeconds: 45 });
    expect(r.reachedResults).toBe(true);
    expect(r.seats).toHaveLength(3);
    expect(r.seats.map((s) => s.skill).sort()).toEqual(['average', 'novice', 'strong']);
    expect(r.seats.every((s) => s.taps > 0 && s.spawned > 0)).toBe(true);
    expect(r.latencyMs.n).toBeGreaterThan(0);
    expect(r.snapshots).toBeGreaterThan(0);
    expect(r.errors).toEqual({});
    expect(r.exceptions).toEqual([]);
    expect(runKpis(r).map((k) => k.id)).toContain('castsPerPlayer');
    // p99 do tick e consultivo: host carregado nao pode deixar o CI vermelho.
    expect(verdict(r, 'tickP99Ms')).not.toBe('fail');
  }, 90_000);

  it('quebra de proposito: ninguem lanca, casts vai a 0 e o KPI reprova', async () => {
    const r = await runSim({ mode: 'RACE', difficulty: 'INTERN', episode: 2, seats: 3, seed: 7, devGoalHeight: 3, maxSeconds: 45, noCast: true });
    expect(r.seats.every((s) => s.casts === 0)).toBe(true);
    expect(verdict(r, 'castsPerPlayer')).toBe('fail');
    expect(verdict(r, 'zeroCastPct')).toBe('fail');
  }, 90_000);
});
