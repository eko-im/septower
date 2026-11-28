// Duracao vale por SESSAO (todos os episodios), nao por rodada. Sem servidor: SimResult sintetico.
import { describe, expect, it } from 'vitest';
import { SESSION_DURATION, runKpis, sessionKpis } from './kpi.js';
import type { EpisodeId } from '@septower/shared';
import type { SimResult } from './sim.js';

const round = (episode: EpisodeId, matchSeconds: number, reachedResults = true): SimResult => ({
  label: `RACE/PLENO/ep${episode}/3p`,
  options: { mode: 'RACE', difficulty: 'PLENO', episode, seats: 3, seed: episode, session: 'RACE/PLENO/3p/s1' },
  reachedResults, matchSeconds, raceFinishS: matchSeconds, winner: 0, winnerCharacter: null, seats: [],
  leadChanges: 0, comebacks: 0, leadChangingHits: 0,
  latencyMs: { n: 1, expired: 0, locked: 0, p50: 10, p99: 10 }, tickP99Ms: 1,
  tick: { p50: 1, max: 1, samples: 1 }, errors: {}, exceptions: [], snapshots: 1,
});

const verdict = (r: SimResult, id: string) => runKpis(r).find((k) => k.id === id)!.verdict;

describe('duracao por sessao', () => {
  it('faixa num lugar so, com fonte', () => {
    expect(SESSION_DURATION.seconds).toEqual([60, 180]);
    expect(SESSION_DURATION.source).toMatch(/auditoria/);
  });

  it('4 rodadas de 20 s: nenhuma rodada reprova; a sessao (80 s) passa', () => {
    const rs = ([1, 2, 3, 4] as const).map((e) => round(e, 20));
    // A checagem antiga, por rodada, reprovava cada uma (20 s < 60 s).
    for (const r of rs) for (const id of ['matchSeconds', 'raceFinishS']) expect(verdict(r, id)).not.toBe('fail');
    const [s] = sessionKpis(rs);
    expect(s).toMatchObject({ rounds: 4, episodes: [1, 2, 3, 4], seconds: 80, verdict: 'pass' });
  });

  it('sessao longa (4 x 50 s = 200 s) reprova: a faixa nao afrouxou', () => {
    const [s] = sessionKpis(([1, 2, 3, 4] as const).map((e) => round(e, 50)));
    expect(s).toMatchObject({ seconds: 200, verdict: 'fail' });
  });

  it('sessao com rodada sem results reprova, mesmo com soma na faixa', () => {
    const [s] = sessionKpis([round(1, 40), round(2, 40, false)]);
    expect(s).toMatchObject({ seconds: 80, ended: false, verdict: 'fail' });
  });

  it('sessoes distintas nao se misturam', () => {
    const a = round(1, 70);
    const b = { ...round(1, 70), options: { ...round(1, 70).options, session: 'outra' } } as SimResult;
    expect(sessionKpis([a, b]).map((x) => x.seconds)).toEqual([70, 70]);
  });
});
