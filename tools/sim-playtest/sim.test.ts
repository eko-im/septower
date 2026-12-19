// Smoke do playtest simulado: corrida curta (meta 3 m) com 3 "pessoas" no servidor real.
// Falha se o harness quebrar (lobby, TV, planejador, latencia, KPIs). A rodada completa fica fora do CI.
import { describe, expect, it } from 'vitest';
import { gameJson, runKpis } from './kpi.js';
import { Person, runSim, SimClock, towerShift, type SimResult } from './sim.js';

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

  it('#162: troca de corpo (Lia light) nao conta peca nascida na saida do playtest', async () => {
    // seed 8: dimas, lia, gilda. Medido: a Lia lanca 1 vez e a TV ve 6 corpos para 5 pecas nascidas.
    const r = await runSim({ mode: 'RACE', difficulty: 'INTERN', episode: 2, seats: 3, seed: 8, devGoalHeight: 6, maxSeconds: 60 });
    const lia = r.seats.find((s) => s.character === 'lia')!;
    expect(lia.casts).toBeGreaterThan(0);
    expect(lia.bodiesSeen, 'a troca gera um corpo novo na TV').toBeGreaterThan(lia.spawned);
    for (const s of r.seats) expect(s.spawned, `${s.character}`).toBeLessThanOrEqual(s.bodiesSeen);
  }, 90_000);

  it('mesma seed e mesma config, duas vezes: saida identica (#91)', async () => {
    // So o custo do tick no servidor e de parede (consultivo); todo o resto sai do relogio do jogo.
    const o = { mode: 'RACE', difficulty: 'INTERN', episode: 2, seats: 3, seed: 11, devGoalHeight: 6, maxSeconds: 60 } as const;
    // Mesmo serializador do run.ts (sim-playtest.game.json): compara bytes, KPIs inclusos.
    const game = (r: SimResult) => gameJson({ ...r, kpis: runKpis(r) });
    const a = await runSim(o);
    const b = await runSim(o);
    expect(a.seats.reduce((n, s) => n + s.taps, 0)).toBeGreaterThan(20);
    expect(game(b)).toBe(game(a));
  }, 90_000);

  it('gameJson tira so os campos de parede (#91)', () => {
    const j = JSON.parse(gameJson({ wallSeconds: 9, runs: [{ matchSeconds: 12.3, tickP99Ms: 6, tick: { p50: 1 }, kpis: [{ id: 'tickP99Ms', value: 6 }, { id: 'lossPct', value: 15 }] }] }));
    expect(j).toEqual({ runs: [{ matchSeconds: 12.3, kpis: [{ id: 'lossPct', value: 15 }] }] });
  });

  it('quebra de proposito: ninguem lanca, casts vai a 0 e o KPI reprova', async () => {
    const r = await runSim({ mode: 'RACE', difficulty: 'INTERN', episode: 2, seats: 3, seed: 7, devGoalHeight: 3, maxSeconds: 45, noCast: true });
    expect(r.seats.every((s) => s.casts === 0)).toBe(true);
    expect(verdict(r, 'castsPerPlayer')).toBe('fail');
    expect(verdict(r, 'zeroCastPct')).toBe('fail');
  }, 90_000);

  it('R11: na RACE a pessoa espera a torre parar antes de soltar; na SURVIVAL nao', async () => {
    const o = { difficulty: 'INTERN', episode: 1, seats: 3, seed: 7, devGoalHeight: 6, maxSeconds: 60 } as const;
    const race = await runSim({ ...o, mode: 'RACE' });
    const surv = await runSim({ ...o, mode: 'SURVIVAL', maxSeconds: 20 });
    expect(race.seats.reduce((n, s) => n + s.settles, 0)).toBeGreaterThan(0);
    expect(surv.seats.map((s) => s.settles)).toEqual([0, 0, 0]);
    // R12: so na RACE a peca sem pensar olha a torre.
    expect(race.seats.reduce((n, s) => n + s.looks, 0)).toBeGreaterThan(0);
    expect(surv.seats.map((s) => s.looks)).toEqual([0, 0, 0]);
  }, 90_000);

  it('R11: towerShift mede o maior passo da torre e ignora a peca ativa', () => {
    const b = (id: number, x: number, y: number, z = 0) => ({ id, pos: { x, y, z } }) as never;
    expect(towerShift([b(1, 0, 1), b(2, 1, 2)], [b(1, 0, 1), b(2, 1, 2)], 9)).toBe(0);
    expect(towerShift([b(1, 0, 1), b(2, 1, 2)], [b(1, 0.03, 1), b(2, 1, 1.9)], 9)).toBeCloseTo(0.1);
    expect(towerShift([b(1, 0, 1), b(9, 0, 5)], [b(1, 0, 1), b(9, 0, 4)], 9)).toBe(0);
    // 3D (STAFF, Sexta): a torre tambem anda em z (Codex, PR #96).
    expect(towerShift([b(1, 0, 1, 0)], [b(1, 0, 1, 0.1)], 9)).toBeCloseTo(0.1);
  });

  it('R11: waitStill espera de verdade ate a torre parar (revisao PR #96)', async () => {
    const clock = new SimClock();
    // A torre sobe 0,1 m a cada 100 ms ate 300 ms, depois fica parada.
    let activeId = 99;
    const tv = {
      get snap() { return { seats: [{ bodies: [{ id: 1, pos: { x: 0, y: 1 + Math.min(clock.ms, 300) / 1000, z: 0 } }] }] }; },
      active: () => ({ id: activeId }),
    };
    const p = new Person(null as never, tv as never, null as never, null as never, 'INTERN', 6, true, () => {}, clock, true);
    let done = false;
    void p.waitStill(0, 99).then(() => { done = true; });
    await clock.advanceTo(250);
    expect(done).toBe(false);
    await clock.advanceTo(1000);
    expect(done).toBe(true);
    expect(p.settles).toBe(1);
    // A peca pousou sozinha e veio outra (id 100): a espera acaba logo, mesmo com a torre mexendo (Codex, PR #96).
    clock.ms = 0; done = false; activeId = 99;
    void p.waitStill(0, 99).then(() => { done = true; });
    await clock.advanceTo(100);
    activeId = 100;
    await clock.advanceTo(250);
    expect(done).toBe(true);
  });
  it('R12: na RACE a peca sem pensar olha o topo da torre e nao gira; fora da RACE segue a coluna sorteada', () => {
    // INTERN (2.5D): 4 colunas em x (-1,5..1,5). Cubos pousados em -0,5, 0,5 e 1,5; a coluna -1,5 esta vazia.
    const id = { x: 0, y: 0, z: 0, w: 1 };
    const cube = (n: number, x: number) => ({ id: n, kind: 'O', pos: { x, y: 0.5, z: 0 }, rot: id });
    const tv = {
      snap: { seats: [{ bodies: [cube(1, -0.5), cube(2, 0.5), cube(3, 1.5), { id: 9, kind: 'I', pos: { x: 0, y: 8, z: 0 }, rot: id }, { id: 8, kind: 'O', pos: { x: 0, y: 8, z: 0 }, rot: id }] }] },
      shapes: new Map<number, [number, number, number][]>([[1, [[0, 0, 0]]], [2, [[0, 0, 0]]], [3, [[0, 0, 0]]], [8, [[0, 0, 0]]], [9, [[0, -1, 0], [0, 0, 0], [0, 1, 0]]]]),
    };
    const person = (race: boolean) => new Person(null as never, tv as never, null as never, null as never, 'INTERN', 12, true, () => {}, new SimClock(), race, race);
    const at = (n: number) => tv.snap.seats[0]!.bodies.find((b) => b.id === n)! as never;
    // Cubo: vai para a coluna vazia, como gente que olha a torre.
    const c = person(true).aimSloppy(0, at(8))!;
    expect(c.x).toBe(-1.5);
    expect(c.path).toEqual([]);
    // Barra em pe no pedestal vazio: o planejador inteiro deita a barra; sem pensar a pessoa nao gira.
    tv.snap.seats[0]!.bodies = tv.snap.seats[0]!.bodies.filter((b) => b.id === 9);
    expect(person(true).aimSloppy(0, at(9))!.path).toEqual([]);
    // SURVIVAL/PUZZLE: sem plano, a coluna sorteada de antes.
    expect(person(false).aimSloppy(0, at(8))).toBeNull();
  });

  it('R12: magia que teleporta a peca na espera do polegar nao vira base velha do passo', async () => {
    // Medido em PUZZLE/INTERN/ep3/7p/s2188: o deficit do Zeno empurra a peca +0,5 m enquanto o bot
    // espera a vez do toque; o passo levava a peca de volta ao x lido antes e o medidor via "nao andou".
    const clock = new SimClock();
    const piece = { id: 5, kind: 'O', pos: { x: 0, y: 8, z: 0 }, rot: { x: 0, y: 0, z: 0, w: 1 } };
    const tv = { snap: { seats: [{ height: 0, bodies: [piece] }] }, shapes: new Map([[5, [[0, 0, 0]]]]), active: () => ({ ...piece, pos: { ...piece.pos } }) }; // como a TV: cada snapshot traz objetos novos
    const rng = { next: () => 0.5, int: () => 0 };
    const prof = { reactMs: [0, 0], idle: 0, idleMs: [0, 0], sloppy: 1, misplay: 0, tapsPerSec: 4 };
    const sent: number[] = [];
    const c = { send: () => { sent.push(clock.ms); } };
    const bases: number[] = [];
    const p = new Person(c as never, tv as never, rng as never, prof as never, 'INTERN', 12, true, (_s, _id, x0) => { bases.push(x0); }, clock);
    p.self = { index: 0, finished: false, eliminated: false } as never;
    void p.play();
    await clock.advanceTo(100);
    expect(sent).toEqual([]); // ainda na espera do polegar (250 ms)
    piece.pos.x = 0.5; // magia teleporta a peca
    await clock.advanceTo(260);
    p.stop = true;
    expect(sent).toHaveLength(1);
    expect(bases).toEqual([0.5]);
    await clock.drain();
  });
});
