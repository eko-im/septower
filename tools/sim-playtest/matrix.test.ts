// #100: a seed de uma celula nao depende de quais celulas estao na rodada nem da ordem delas.
import { describe, expect, it } from 'vitest';
import { gameJson, runKpis, seriesReport } from './kpi.js';
import { matchSeed, parseSeedBase, planRuns, type MatrixOptions } from './matrix.js';
import { runSim, type SimOptions, type SimResult } from './sim.js';

const full: MatrixOptions = {
  seeds: [1, 2, 3],
  modes: ['RACE', 'SURVIVAL', 'PUZZLE'],
  difficulties: ['INTERN', 'PLENO', 'STAFF', 'FRIDAY_18H'],
  episodes: [1, 2, 3, 4],
  seats: [3, 5, 7],
  maxSeconds: 240,
};
const cell = (o: SimOptions) => `${o.mode}/${o.difficulty}/ep${o.episode}/${o.seats}p/${o.session}`;
const byCell = (runs: SimOptions[]) => new Map(runs.map((o) => [cell(o), JSON.stringify(o)]));

describe('seed por celula da matriz (#100)', () => {
  it('varredura parcial de uma celula = a mesma celula na matriz completa', () => {
    const all = byCell(planRuns(full));
    const part = planRuns({ ...full, seeds: [2], modes: ['RACE'], difficulties: ['STAFF'], episodes: [3], seats: [5] });
    expect(part).toHaveLength(1);
    expect(all.get(cell(part[0]!))).toBe(JSON.stringify(part[0]));
  });

  it('recortes e ordens diferentes nao mudam nenhuma seed', () => {
    const all = byCell(planRuns(full));
    const rev = <T>(xs: T[]) => [...xs].reverse();
    const shuffled = planRuns({ ...full, seeds: rev(full.seeds), modes: rev(full.modes), difficulties: rev(full.difficulties), episodes: rev(full.episodes), seats: rev(full.seats) });
    expect(byCell(shuffled)).toEqual(all);
    const slice = planRuns({ ...full, modes: ['PUZZLE'], difficulties: ['FRIDAY_18H', 'INTERN'], seats: [7] });
    for (const o of slice) expect(all.get(cell(o))).toBe(JSON.stringify(o));
  });

  it('seeds distintas por celula; --seed-base troca o conjunto', () => {
    const runs = planRuns(full);
    expect(new Set(runs.map((o) => o.seed)).size).toBe(runs.length);
    const k = { mode: 'RACE', difficulty: 'INTERN', episode: 1, seats: 3, s: 1 } as const;
    expect(matchSeed({ ...k, base: 1 })).not.toBe(matchSeed(k));
    expect(matchSeed(k)).toBe(matchSeed({ ...k, base: 0 }));
    expect(runs.every((o) => Number.isInteger(o.seed) && o.seed >= 0 && o.seed < 2 ** 32)).toBe(true);
  });

  it('bases distintas nunca repetem a matriz (par que colidia com FNV-1a da base no prefixo)', () => {
    const seeds = (base: number) => planRuns({ ...full, seedBase: base }).map((o) => o.seed);
    const a = seeds(40189); const b = seeds(797186);
    expect(a.some((x, i) => x === b[i])).toBe(false);
    expect(parseSeedBase('0')).toBe(0);
    expect(parseSeedBase('4294967295')).toBe(4294967295);
    for (const bad of ['-1', '1.5', '4294967296', 'x']) expect(() => parseSeedBase(bad)).toThrow();
  });

  it('sim-series.json grava seedBase e a seed de cada linha', () => {
    const [o] = planRuns({ ...full, seeds: [1], modes: ['RACE'], difficulties: ['INTERN'], seats: [3], seedBase: 41, series: { breakSeconds: 10 } });
    const rep = seriesReport([{ options: o!, seriesSeconds: 200, seriesEpisodes: 4, seriesEpisodeSeconds: [50, 50, 50, 50] } as unknown as SimResult], { concurrency: 1, wallSeconds: 1, breakSeconds: 10, seedBase: 41 });
    expect(rep.seedBase).toBe(41);
    expect(rep.rows[0]!.seed).toBe(matchSeed({ mode: 'RACE', difficulty: 'INTERN', episode: 1, seats: 3, s: 1, base: 41 }));
  });

  it('partida real: celula da varredura parcial e da matriz completa dao os mesmos bytes', async () => {
    const short = (o: SimOptions): SimOptions => ({ ...o, devGoalHeight: 3, maxSeconds: 45 });
    const game = (r: SimResult) => gameJson({ ...r, kpis: runKpis(r) });
    const fromFull = planRuns({ ...full, seeds: [1, 2], modes: ['SURVIVAL', 'RACE'], difficulties: ['PLENO', 'INTERN'] })
      .find((o) => o.mode === 'RACE' && o.difficulty === 'INTERN' && o.episode === 2 && o.seats === 3 && o.session?.endsWith('/s2'));
    expect(fromFull, 'celula RACE/INTERN/ep2/3p/s2 nao achada na matriz').toBeDefined();
    const fromPart = planRuns({ ...full, seeds: [2], modes: ['RACE'], difficulties: ['INTERN'], episodes: [2], seats: [3] })[0]!;
    const [a, b] = await Promise.all([runSim(short(fromFull!)), runSim(short(fromPart))]);
    expect(a.reachedResults).toBe(true);
    expect(game(b)).toBe(game(a));
  }, 120_000);
});
