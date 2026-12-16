import { describe, expect, it } from 'vitest';
import { matchRules } from '@septower/shared';
import { makePlan, playtestFailures, STAFF_TICK_BUDGET_MS } from './acceptance.js';

const GOAL = matchRules('RACE', 'STAFF').goalHeight;

type Evidence = Parameters<typeof playtestFailures>[0];
const good: Evidence = {
  options: { mode: 'RACE', difficulty: 'STAFF' }, reachedResults: true, winner: 0,
  seats: Array.from({ length: 7 }, (_, i) => ({ matchIndex: i, height: i === 0 ? GOAL : 1, finished: i === 0, eliminated: false })),
  load: { arenas: 1, bots: 5, humans: 2, minActiveSeats: 7, peakActiveSeats: 7 },
  tick: { count: 20000, window: 16384, p50: 1, max: 12, botP99Ms: 3, physicsP99Ms: 2, p99: STAFF_TICK_BUDGET_MS, droppedTicks: 19 },
  errors: {}, nanFields: 0, exceptions: [], disconnects: [], badTarget: 0,
};
const winner = good.seats[0]!;

describe('aceite da matriz de playtest (sem rede)', () => {
  it('--race seleciona somente os quatro cenários reais, sem alterar seeds, humanos ou teto', () => {
    const full = makePlan(33, false);
    const races = makePlan(33, true);
    expect(full).toHaveLength(10);
    expect(new Set(full.map((o) => o.seed)).size).toBe(full.length);
    expect(full.every(({ humans }) => humans[0] !== humans[1])).toBe(true);
    expect(races).toEqual(full.filter((o) => o.mode === 'RACE' && o.devGoalHeight === undefined));
    expect(races.map((o) => [o.theme, o.difficulty, o.seed, o.maxSeconds])).toEqual([
      ['arcane', 'INTERN', 1004, 33], ['arcane', 'STAFF', 1005, 33], ['datacenter', 'INTERN', 1006, 33], ['datacenter', 'STAFF', 1007, 33],
    ]);
  });

  it('aceita vencedor zero na meta, exatamente no orçamento; drops positivos são evidência, não um limite', () => {
    expect(playtestFailures(good)).toEqual([]);
  });

  it('rejeita timeout, vencedor nulo ou vencedor sem a sua linha em results', () => {
    expect(playtestFailures({ ...good, reachedResults: false }).join()).toMatch(/sem results/);
    expect(playtestFailures({ ...good, winner: null }).join()).toMatch(/sem vencedor/);
    expect(playtestFailures({ ...good, winner: 7 }).join()).toMatch(/sem linha final/);
  });

  it('reprova erro de protocolo mesmo com bad_target zero, identificando cliente, código e contagem', () => {
    expect(playtestFailures({ ...good, errors: { 'arena:wrong_phase': 1, 'human0:bad_message': 2 } })).toEqual([
      'erro de protocolo arena:wrong_phase=1', 'erro de protocolo human0:bad_message=2',
    ]);
  });

  it.each([{ finished: false }, { eliminated: true }, { height: GOAL - 0.00001 }, { height: NaN }, { height: Infinity }])(
    'confere estado e altura não arredondada da linha vencedora: %o', (invalid) => {
      expect(playtestFailures({ ...good, seats: [{ ...winner, ...invalid }, ...good.seats.slice(1)] }).join()).toMatch(/altura final/);
    },
  );

  it('honra a meta explícita dev e permite empate com results em modos que não são RACE', () => {
    const low = { ...good, seats: [{ ...winner, height: 3 }, ...good.seats.slice(1)] };
    expect(playtestFailures({ ...low, options: { ...good.options, devGoalHeight: 3 } })).toEqual([]);
    for (const mode of ['SURVIVAL', 'PUZZLE'] as const) {
      const draw = { ...good, options: { ...good.options, mode }, winner: null,
        seats: good.seats.map((s) => ({ ...s, finished: false, eliminated: true })) };
      expect(playtestFailures(draw)).toEqual([]);
      expect(playtestFailures({ ...draw, reachedResults: false }).join()).toMatch(/sem results/);
    }
  });

  it('cobra carga observada, amostras reais, três p99 e total bruto apenas no orçamento STAFF real', () => {
    const over = { ...good, tick: { ...good.tick, p99: 8.3334 } };
    expect(playtestFailures(over).join()).toMatch(/p99 completo 8\.3334/);
    const intern = [{ ...winner, height: matchRules('RACE', 'INTERN').goalHeight }, ...good.seats.slice(1)];
    expect(playtestFailures({ ...over, options: { ...good.options, difficulty: 'INTERN' }, seats: intern })).toEqual([]);
    expect(playtestFailures({ ...good, load: { ...good.load, minActiveSeats: 6 } }).join()).toMatch(/carga STAFF/);
    expect(playtestFailures({ ...good, tick: { ...good.tick, count: 0, window: 0, p99: 0 } }).join()).toMatch(/amostras/);
    for (const key of ['botP99Ms', 'physicsP99Ms', 'p99'] as const) {
      expect(playtestFailures({ ...good, tick: { ...good.tick, [key]: NaN } }).join()).toMatch(/p99 ausente/);
    }
    expect(playtestFailures({ ...good, tick: { ...good.tick, droppedTicks: -1 } }).join()).toMatch(/droppedTicks/);
  });
});
