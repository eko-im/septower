import { beforeAll, describe, expect, it } from 'vitest';
import { Match, initPhysics, PHYSICS, type MatchConfig } from '../src/index.js';

beforeAll(async () => { await initPhysics(); });

const cfg = (over: Partial<MatchConfig> = {}): MatchConfig => ({
  seed: 42, seats: [{ character: null }], mode: 'SURVIVAL', difficulty: 'PLENO', episode: 2, theme: 'vek', ...over,
});

describe('snapshot (review #2, #15, #25, #26)', () => {
  it('traz tick, vencedor e o estado de cada vaga', () => {
    const m = new Match(cfg({ seats: [{ character: 'suleiman' }, { character: null }] }));
    m.run(PHYSICS.tickHz * 5);
    const snap = m.snapshot();
    expect(snap.tick).toBe(PHYSICS.tickHz * 5);
    expect(snap.winner).toBeNull();
    expect(snap.seats).toHaveLength(2);
    const s0 = snap.seats[0]!;
    expect(s0).toMatchObject({ index: 0, character: 'suleiman', lives: 3, lostBlocks: 0, finished: false, eliminated: false, lockedTicks: 0, effects: [] });
    expect(s0.queue).toHaveLength(3);
    expect(s0.holds).toEqual([null]);
    expect(s0.height).toBeCloseTo(m.towerHeight(m.seats[0]!), 9);
    expect(s0.bodies.length).toBe(m.seats[0]!.landed.length + 1);
    m.free();
  });

  it('posicao e local a vaga: o mesmo jogo da o mesmo x em todas as vagas', () => {
    const m = new Match(cfg({ seats: [{ character: null }, { character: null }, { character: null }] }));
    m.run(PHYSICS.tickHz * 3);
    const [a, ...rest] = m.snapshot().seats.map((s) => s.bodies.map((b) => b.pos.x));
    // Igual a menos de arredondamento: cada vaga roda com x absoluto diferente.
    // Medido ate 0,004 m de diferenca: o pouso agora assenta pela fisica e o x absoluto muda o arredondamento.
    for (const xs of rest) xs.forEach((x, i) => expect(x).toBeCloseTo(a![i]!, 2));
    expect(a!.every((x) => Math.abs(x) < PHYSICS.pedestalHalfWidth + 1)).toBe(true);
    expect(m.seats[2]!.originX).toBe(2 * PHYSICS.seatSpacing);
    m.free();
  });

  it('RACE manda lives = null (JSON nao tem Infinity) e o snapshot sobrevive a JSON', () => {
    const m = new Match(cfg({ mode: 'RACE' }));
    m.run(10);
    const snap = m.snapshot();
    expect(snap.seats[0]!.lives).toBeNull();
    expect(JSON.parse(JSON.stringify(snap))).toEqual(snap);
    m.free();
  });

  it('shapes(): forma uma vez por corpo e de novo so quando gira', () => {
    const m = new Match(cfg());
    const first = m.shapes();
    expect(first).toHaveLength(1);
    expect(m.shapes()).toEqual([]);
    m.push(0, { t: 'rotate', axis: 'z', dir: 1 });
    m.step();
    const rotated = m.shapes();
    expect(rotated).toHaveLength(1);
    expect(rotated[0]!.id).toBe(first[0]!.id);
    expect(rotated[0]!.cells).not.toEqual(first[0]!.cells);
    const ids = new Set(m.snapshot().seats[0]!.bodies.map((b) => b.id));
    expect(m.allShapes().every((s) => ids.has(s.id))).toBe(true);
    m.free();
  });
});

describe('mapa de formas (review #20)', () => {
  it('apaga a forma quando o corpo cai no abismo ou vai para o hold', () => {
    const m = new Match(cfg({ mode: 'RACE' }));
    const s = m.seats[0]!;
    m.push(0, { t: 'hold', slot: 0 });
    m.step();
    expect(m.trackedBodies).toBe(1);
    for (let i = 0; i < 40; i++) { m.push(0, { t: 'move', dx: 1, dz: 0 }); m.run(PHYSICS.inputCooldownTicks); }
    // Teto de ticks: um laco sincrono sem limite trava a suite (o timeout do Vitest nao o interrompe).
    for (let t = 0; t < PHYSICS.tickHz * 300 && s.lostBlocks === 0; t++) m.step();
    expect(s.lostBlocks).toBeGreaterThan(0);
    expect(m.trackedBodies).toBe(s.landed.length + (s.active ? 1 : 0));
    const ids = m.snapshot().seats[0]!.bodies.map((b) => b.id);
    expect(new Set(ids).size).toBe(ids.length);
    m.free();
  });

  it('sem forma registrada: snapshot falha alto, sem cair em "O"', () => {
    const m = new Match(cfg());
    (m as unknown as { meta: Map<number, unknown> }).meta.clear();
    expect(() => m.snapshot()).toThrow(/sem forma registrada/);
    m.free();
  });
});
