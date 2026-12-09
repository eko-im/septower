// R10: serie opt-in no lobby. Padrao segue 1 episodio; com `series` os ep. 1..4 seguem sozinhos na mesma sala.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { initPhysics, PHYSICS, SERIES_BREAK_SECONDS, type ResultRow, type RoomState, type ServerMsg } from '@septower/shared';
import { LIVE_GRACE_MS, Room, SERIES_MAX_SECONDS, type Peer } from '../src/room.js';

beforeAll(async () => { await initPhysics(); });

const TICKS = 120 * 120; // teto por partida: 120 s de jogo
const BREAK = SERIES_BREAK_SECONDS * PHYSICS.tickHz;

interface Tv { peer: Peer; results: { winner: number | null; rows: ResultRow[] }[]; states: RoomState[] }
const tv = (): Tv => {
  const t: Tv = { results: [], states: [], peer: null as unknown as Peer };
  const on = (m: ServerMsg) => { if (m.t === 'results') t.results.push(m); if (m.t === 'room') t.states.push(m.state); };
  t.peer = { send: on, sendRaw: (d) => on(JSON.parse(d) as ServerMsg), close: () => undefined };
  return t;
};

/** Sala so de bots, RACE com meta baixa (dev): cada episodio acaba em poucos segundos de jogo. */
function room(series: boolean, devGoalHeight = 2): { r: Room; t: Tv } {
  const r = new Room('ABCD', { joinUrl: 'http://x/play/', botEveryTicks: 30, matchSeed: 7, devGoalHeight });
  const t = tv();
  r.addArena(t.peer);
  r.config = { ...r.config, mode: 'RACE', difficulty: 'INTERN', bots: 3, ...(series ? { series: true } : {}) };
  expect(r.handle(t.peer, { t: 'start' })).toBeNull();
  return { r, t };
}

const parts = () => ({ botMs: 0, physicsMs: 0 });
/** Passa ticks ate a fase mudar (ou o teto). Devolve quantos passos deu. */
function until(r: Room, phase: RoomState['phase'], max = TICKS): number {
  for (let k = 1; k <= max; k++) { r.step(parts()); if (r.phase === phase) return k; }
  throw new Error(`fase ${phase} nao chegou em ${max} ticks (esta em ${r.phase})`);
}

describe('serie de episodios (R10)', () => {
  it('padrao: 1 episodio, nada recomeca sozinho, again volta ao lobby', () => {
    const { r, t } = room(false);
    until(r, 'results');
    expect(r.state().series).toBeUndefined();
    for (let k = 0; k < BREAK * 2; k++) r.step(parts());
    expect(r.phase).toBe('results');
    expect(r.match).toBeNull();
    expect(t.results).toHaveLength(1);
    expect(r.handle(t.peer, { t: 'again' })).toBeNull();
    expect(r.phase).toBe('lobby');
  });

  it('serie: ep. 1..4 seguem sozinhos, com intervalo, e para no fim', () => {
    const { r, t } = room(true);
    const episodes: number[] = [];
    for (let i = 0; i < 4; i++) {
      expect(r.phase).toBe('playing');
      episodes.push(r.state().series!.episode);
      until(r, 'results');
      const sr = r.state().series!;
      expect(sr.index).toBe(i + 1);
      if (i < 3) {
        expect(sr.done).toBe(false);
        expect(sr.nextInSeconds).toBe(SERIES_BREAK_SECONDS);
        // O intervalo dura exatamente SERIES_BREAK_SECONDS.
        expect(until(r, 'playing', BREAK)).toBe(BREAK);
      } else {
        expect(sr.done).toBe(true);
        expect(sr.nextInSeconds).toBeNull();
      }
    }
    expect(episodes).toEqual([1, 2, 3, 4]);
    for (let k = 0; k < BREAK * 2; k++) r.step(parts());
    expect(r.phase).toBe('results');
    expect(t.results).toHaveLength(4);
    expect(r.handle(t.peer, { t: 'again' })).toBeNull();
    expect(r.phase).toBe('lobby');
    expect(r.state().series).toBeUndefined();
  });

  it('placar da serie = soma dos 4 resultados', () => {
    const { r, t } = room(true);
    for (let i = 0; i < 4; i++) { until(r, 'results'); if (i < 3) until(r, 'playing', BREAK); }
    const want = new Map<number, { wins: number; height: number; lostBlocks: number }>();
    for (const res of t.results) {
      for (const row of res.rows) {
        const w = want.get(row.matchIndex) ?? { wins: 0, height: 0, lostBlocks: 0 };
        w.wins += res.winner === row.matchIndex ? 1 : 0;
        w.height += row.height;
        w.lostBlocks += row.lostBlocks;
        want.set(row.matchIndex, w);
      }
    }
    const got = r.state().series!.totals;
    expect(got).toHaveLength(want.size);
    for (const g of got) {
      const w = want.get(g.matchIndex)!;
      expect(g.wins).toBe(w.wins);
      expect(g.lostBlocks).toBe(w.lostBlocks);
      expect(g.height).toBeCloseTo(w.height, 1);
    }
    expect(got.reduce((s, g) => s + g.wins, 0)).toBe(t.results.filter((x) => x.winner !== null).length);
    // Ordem do placar: mais vitorias primeiro.
    for (let i = 1; i < got.length; i++) expect(got[i - 1]!.wins).toBeGreaterThanOrEqual(got[i]!.wins);
  });

  it('sair no meio (again no intervalo) volta ao lobby e nada recomeca', () => {
    const { r, t } = room(true);
    until(r, 'results');
    expect(r.state().series!.done).toBe(false);
    expect(r.handle(t.peer, { t: 'again' })).toBeNull();
    expect(r.phase).toBe('lobby');
    expect(r.state().series).toBeUndefined();
    for (let k = 0; k < BREAK * 2; k++) r.step(parts());
    expect(r.phase).toBe('lobby');
    expect(r.match).toBeNull();
    // A sala nao travou: um start novo (sem serie) joga 1 episodio normal.
    r.config = { ...r.config, series: false };
    expect(r.handle(t.peer, { t: 'start' })).toBeNull();
    expect(r.phase).toBe('playing');
    until(r, 'results');
    expect(r.state().series).toBeUndefined();
  });

  it('Encerrar no meio da serie fecha so o episodio; o intervalo segue', () => {
    const { r, t } = room(true);
    r.step(parts());
    expect(r.handle(t.peer, { t: 'end' })).toBeNull();
    expect(r.phase).toBe('results');
    expect(r.state().series!.index).toBe(1);
    until(r, 'playing', BREAK);
    expect(r.state().series!.episode).toBe(2);
  });

  it('R11: serie para antes de passar do teto quando os episodios sao longos', () => {
    // Meta inalcancavel: cada episodio so acaba no Encerrar, aos 80 s de jogo (RACE Sexta 18h tem 40-60 s).
    const { r, t } = room(true, 1000);
    const ep = 80 * PHYSICS.tickHz;
    const play = () => { for (let k = 0; k < ep; k++) r.step(parts()); expect(r.phase).toBe('playing'); expect(r.handle(t.peer, { t: 'end' })).toBeNull(); };
    play();
    // 80 + 8 + 80 = 168 s cabe no teto: segue.
    expect(r.state().series!.done).toBe(false);
    until(r, 'playing', BREAK);
    play();
    // 168 + 8 + 80 = 256 s passaria do teto: o ep. 2 e o ultimo.
    const sr = r.state().series!;
    expect(SERIES_MAX_SECONDS).toBe(180);
    expect(sr).toMatchObject({ index: 2, of: 2, done: true, nextInSeconds: null });
    for (let k = 0; k < BREAK * 2; k++) r.step(parts());
    expect(r.phase).toBe('results');
    expect(t.results).toHaveLength(2);
  }, 60_000);

  it('R13: episodio longo depois do 1o fecha no teto da serie, nao no tempo-limite da RACE', () => {
    // Meta inalcancavel: o ep. 1 acaba no Encerrar aos 40 s; a media (40 s) deixa o ep. 2 comecar.
    // Sem o corte o ep. 2 ia ate os 180 s da RACE: 40 + 8 + 180 = 228 s (R12: Sexta 3p s2 deu 242 s).
    const { r, t } = room(true, 1000);
    for (let k = 0; k < 40 * PHYSICS.tickHz; k++) r.step(parts());
    expect(r.handle(t.peer, { t: 'end' })).toBeNull();
    until(r, 'playing', BREAK);
    const ep2 = until(r, 'results', 200 * PHYSICS.tickHz);
    expect(40 * PHYSICS.tickHz + BREAK + ep2).toBe(SERIES_MAX_SECONDS * PHYSICS.tickHz);
    expect(r.state().series).toMatchObject({ index: 2, of: 2, done: true });
    expect(t.results).toHaveLength(2);
    expect(t.results[1]!.winner).not.toBeNull();
  }, 60_000);

  it('R13: o teto da serie nunca corta o ep. 1 (a serie nunca fica sem episodio)', () => {
    // SURVIVAL/PUZZLE nao tem tempo-limite: um ep. 1 pode passar dos 180 s. Aqui a RACE sem tempo-limite faz esse papel.
    const { r } = room(true, 1000);
    const m = r.match! as { mode: { timeLimitSeconds: number } };
    m.mode = { ...m.mode, timeLimitSeconds: Infinity };
    for (let k = 0; k < (SERIES_MAX_SECONDS + 20) * PHYSICS.tickHz; k++) r.step(parts());
    expect(r.phase).toBe('playing');
    expect(r.state().series).toMatchObject({ index: 1 });
  }, 60_000);

  it('#77: live conta a partida e o intervalo da serie, nao o placar final nem sala sem ninguem', () => {
    const { r, t } = room(true);
    expect(r.live).toBe(true);
    until(r, 'results');
    expect(r.state().series!.done).toBe(false);
    expect(r.live).toBe(true); // intervalo: o proximo episodio comeca sozinho
    const single = room(false);
    expect(single.r.live).toBe(true);
    until(single.r, 'results');
    expect(single.r.live).toBe(false);
    const now = Date.now();
    vi.useFakeTimers({ now, toFake: ['Date'] });
    try {
      r.drop(t.peer); // ninguem conectado: queda de Wi-Fi ainda conta por LIVE_GRACE_MS
      expect(r.connected).toBe(0);
      expect(r.live).toBe(true);
      vi.setSystemTime(now + LIVE_GRACE_MS + 1); // sala abandonada: nao segura o deploy
      expect(r.live).toBe(false);
    } finally { vi.useRealTimers(); }
  });

  it('#77: em dreno o host nao comeca partida nova', () => {
    let draining = false;
    const r = new Room('ABCE', { joinUrl: 'http://x/play/', botEveryTicks: 30, matchSeed: 7, devGoalHeight: 2, draining: () => draining });
    const t = tv();
    r.addArena(t.peer);
    r.config = { ...r.config, mode: 'RACE', difficulty: 'INTERN', bots: 3 };
    draining = true;
    expect(r.handle(t.peer, { t: 'start' })).toBe('server_full');
    expect(r.phase).toBe('lobby');
    draining = false;
    expect(r.handle(t.peer, { t: 'start' })).toBeNull();
    expect(r.phase).toBe('playing');
  });
});
