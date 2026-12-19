// Review r3 #19 e #23: custo do tick com magia e balanceamento das travas, com os bots do servidor.
import { describe, expect, it } from 'vitest';
import { Match, Rng, SUPREME, PHYSICS, initPhysics, type CharacterId } from '@septower/shared';
import { botTurn, type Bot } from '../src/room.js';

const S = PHYSICS.tickHz;
// #159: tempo de parede num runner compartilhado; no CI o teto e 2x (como staff-perf). Local e 1x.
const FACTOR = Number(process.env.BALANCE_BENCH_FACTOR ?? (process.env.CI ? 2 : 1));
const CASTS: CharacterId[][] = [
  ['bento', 'dimas', 'otto', 'dorval', 'brisa', 'zeno', 'ciro'],
  // Jonas (abracadeira, alerta de manutencao) e Yara (escudo extra) na mesa com os mais caros do tick.
  ['bento', 'jonas', 'otto', 'yara', 'brisa', 'zeno', 'ciro'],
];

describe('7 bots com magia por 120 s', () => {
  it.each(CASTS.map((cast) => ({ cast, names: cast.join(',') })))('p99 do tick < ${4 * FACTOR} ms; nenhuma vaga > 25% do tempo com input travado; historico limitado ($names)', async ({ cast: CAST }) => {
    await initPhysics();
    const m = new Match({ seed: 99, seats: CAST.map((character) => ({ character })), mode: 'RACE', difficulty: 'PLENO', episode: 1, theme: 'datacenter' });
    // Meta alta: ninguem termina e a partida roda os 120 s inteiros.
    (m as { mode: Match['mode'] }).mode = { ...m.mode, goalHeight: 1000 };
    const bots: Bot[] = CAST.map((_, i) => ({ matchIndex: i, paceTicks: 90, rng: new Rng(1000 + i) })); // 90 = botEveryTicks padrao
    const locked = CAST.map(() => 0);
    const alive = CAST.map(() => 0);
    const times: number[] = [];
    let maxHistory = 0;
    for (let tick = 0; tick < 120 * S; tick++) {
      for (const b of bots) for (const c of botTurn(m, b)) m.push(b.matchIndex, c);
      const t0 = performance.now();
      m.step();
      times.push(performance.now() - t0);
      m.seats.forEach((s, i) => {
        if (s.eliminated || s.finished) return;
        alive[i]!++;
        if (s.lockedTicks > 0 || s.fx.has('status-modal')) locked[i]!++;
        else if (s.fx.has('cors')) locked[i]! += 0.5; // metade dos ticks
      });
      maxHistory = Math.max(maxHistory, m.seats[0]!.history.length);
      if (m.tick % 4 === 0) m.snapshot(); // como o servidor: esvazia eventos
    }
    times.sort((a, b) => a - b);
    const p99 = times[Math.floor(times.length * 0.99)]!;
    const casts = m.seats.map((s) => s.casts);
    const share = locked.map((l, i) => l / Math.max(1, alive[i]!));
    console.log(`magia 7 vagas 120 s: p50=${times[times.length >> 1]!.toFixed(3)}ms p99=${p99.toFixed(3)}ms max=${times.at(-1)!.toFixed(3)}ms`
      + ` casts=${casts.join(',')} travado=${share.map((x) => (x * 100).toFixed(1) + '%').join(',')}`);
    expect(casts.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(14); // magia de fato acontece
    expect(p99).toBeLessThan(4 * FACTOR);
    for (const x of share) expect(x).toBeLessThanOrEqual(0.25);
    expect(maxHistory).toBeLessThanOrEqual(SUPREME.bento.rollbackSeconds * S);
    m.free();
  }, 180_000);
});
