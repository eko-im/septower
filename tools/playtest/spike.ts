// Sonda do pico de ~64 ms: roda Match.step() direto, tick a tick, e anota o que aconteceu no tick lento.
// Mesmo laco do servidor (bots via botTurn, snapshot a cada 4 ticks), mas com o tempo de CADA tick.
import { PerformanceObserver } from 'node:perf_hooks';
import { Match, Rng, initPhysics, type CharacterId, type DifficultyId, type ThemeId } from '@septower/shared';
import { botTurn, type Bot } from '../../apps/server/src/room.js';

export interface SlowTick { tick: number; ms: number; castThisTick: boolean; firstCast: boolean; gcOverlapMs: number; landsThisTick: number }
export interface SpikeProbe {
  label: string;
  initPhysicsMs: number;
  constructMs: number;
  firstStepMs: number;
  p50: number; p99: number; max: number;
  firstCastTick: number | null;
  slow: SlowTick[];
}

const CAST: CharacterId[] = ['samuel', 'rogerio', 'nelcael', 'suleiman', 'lauma', 'fernando', 'aurelio'];

export async function probeSpike(label: string, difficulty: DifficultyId, theme: ThemeId, seconds: number, thresholdMs = 10): Promise<SpikeProbe> {
  const gcs: { start: number; end: number }[] = [];
  const obs = new PerformanceObserver((l) => { for (const e of l.getEntries()) gcs.push({ start: e.startTime, end: e.startTime + e.duration }); });
  obs.observe({ entryTypes: ['gc'] });
  const i0 = performance.now();
  await initPhysics();
  const initPhysicsMs = performance.now() - i0;
  const c0 = performance.now();
  const m = new Match({ seed: 7, seats: CAST.map((character) => ({ character })), mode: 'RACE', difficulty, episode: 1, theme });
  (m as { mode: Match['mode'] }).mode = { ...m.mode, goalHeight: 1000 };
  const constructMs = performance.now() - c0;
  const bots: Bot[] = CAST.map((_, i) => ({ matchIndex: i, rng: new Rng(500 + i) }));
  const times: number[] = [];
  const spans: { tick: number; a: number; b: number; cast: boolean; lands: number }[] = [];
  let firstCastTick: number | null = null;
  for (let k = 0; k < seconds * 120; k++) {
    for (const b of bots) if (m.tick % 90 === b.matchIndex % 90) for (const c of botTurn(m, b)) m.push(b.matchIndex, c);
    const casts0 = m.seats.reduce((a, s) => a + s.casts, 0);
    const lands0 = m.seats.reduce((a, s) => a + s.landed.length, 0);
    const tick = m.tick;
    const a = performance.now();
    m.step();
    const b = performance.now();
    times.push(b - a);
    const cast = m.seats.reduce((x, s) => x + s.casts, 0) > casts0;
    if (cast && firstCastTick === null) firstCastTick = tick;
    spans.push({ tick, a, b, cast, lands: m.seats.reduce((x, s) => x + s.landed.length, 0) - lands0 });
    if (m.tick % 4 === 0) m.snapshot();
  }
  m.free();
  await new Promise((ok) => setTimeout(ok, 50)); // deixa o observer entregar as ultimas entradas de GC
  obs.disconnect();
  const sorted = [...times].sort((x, y) => x - y);
  const q = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))]!;
  const slow = spans.filter((s) => s.b - s.a >= thresholdMs).map((s) => ({
    tick: s.tick, ms: +(s.b - s.a).toFixed(2), castThisTick: s.cast, firstCast: s.tick === firstCastTick,
    gcOverlapMs: +gcs.reduce((acc, g) => acc + Math.max(0, Math.min(g.end, s.b) - Math.max(g.start, s.a)), 0).toFixed(2),
    landsThisTick: s.lands,
  }));
  return {
    label, initPhysicsMs: +initPhysicsMs.toFixed(1), constructMs: +constructMs.toFixed(2), firstStepMs: +times[0]!.toFixed(2),
    p50: +q(0.5).toFixed(3), p99: +q(0.99).toFixed(3), max: +sorted.at(-1)!.toFixed(2), firstCastTick, slow,
  };
}
