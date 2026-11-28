import { beforeAll, describe, expect, it } from 'vitest';
import {
  Match, initPhysics, parseCommand, rotateCells, PIECE_CELLS, ROSTER, PHYSICS,
  type MatchConfig, type CharacterId,
} from '../src/index.js';

beforeAll(async () => { await initPhysics(); });

const base = (over: Partial<MatchConfig> = {}): MatchConfig => ({
  seed: 42, seats: [{ character: null }], mode: 'SURVIVAL', difficulty: 'PLENO', episode: 2, theme: 'vek', ...over,
});
const solo = (c: CharacterId | null, over: Partial<MatchConfig> = {}) => new Match(base({ seats: [{ character: c }], ...over }));

describe('nucleo fisico', () => {
  it('peca cai e pousa no pedestal virando corpo dinamico', () => {
    const m = solo(null);
    m.run(PHYSICS.tickHz * 5);
    const s = m.seats[0]!;
    expect(s.landed.length).toBeGreaterThanOrEqual(1);
    const y = s.landed[0]!.translation().y;
    expect(y).toBeGreaterThan(0);
    expect(y).toBeLessThan(2.5);
    m.free();
  });

  it('e deterministico: mesma seed + mesmos inputs = mesmo estado bit a bit', () => {
    const play = () => {
      const m = solo(null);
      for (let i = 0; i < 600; i++) {
        if (i % 50 === 0) m.push(0, { t: 'move', dx: i % 100 === 0 ? 1 : -1, dz: 0 });
        if (i % 70 === 0) m.push(0, { t: 'rotate', axis: 'z', dir: 1 });
        m.step();
      }
      const f = m.fingerprint();
      m.free();
      return f;
    };
    const a = play();
    expect(a.length).toBeGreaterThan(0);
    expect(play()).toBe(a);
  });

  it('todas as vagas recebem a mesma sequencia de pecas (justica)', () => {
    const m = new Match(base({ seats: [{ character: null }, { character: null }, { character: null }] }));
    const kinds = m.seats.map((s) => s.active!.kind + s.queue.join(''));
    expect(new Set(kinds).size).toBe(1);
    m.free();
  });

  it('peca empurrada para fora do pedestal cai no abismo e conta bloco perdido', () => {
    const m = solo(null);
    for (let i = 0; i < 40; i++) { m.push(0, { t: 'move', dx: 1, dz: 0 }); m.run(PHYSICS.inputCooldownTicks); }
    m.run(PHYSICS.tickHz * 10);
    expect(m.seats[0]!.lostBlocks).toBeGreaterThanOrEqual(1);
    expect(m.seats[0]!.lives).toBeLessThan(3);
    m.free();
  });

  it('vento do episodio 1 empurra a torre para +x (vs. episodio sem vento)', () => {
    const drift = (episode: 1 | 2) => {
      const m = solo(null, { episode, difficulty: 'FRIDAY_18H' });
      m.run(PHYSICS.tickHz * 6);
      const b = m.seats[0]!.landed[0]!;
      const x = b.translation().x;
      m.free();
      return x;
    };
    expect(drift(1)).toBeGreaterThan(drift(2) + 0.05);
  });

  it('2.5D trava z; rotacao em x so existe no 3D', () => {
    const m = solo(null, { difficulty: 'PLENO' });
    const before = [...m.seats[0]!.active!.cells];
    m.push(0, { t: 'rotate', axis: 'x', dir: 1 });
    m.push(0, { t: 'move', dx: 0, dz: 1 });
    m.step();
    expect(m.seats[0]!.active!.cells).toEqual(before);
    expect(m.seats[0]!.active!.body.translation().z).toBe(0);
    m.free();
  });

  it('rotateCells: 4 giros voltam ao original em cada eixo', () => {
    for (const axis of ['x', 'y', 'z'] as const) {
      let c = [...PIECE_CELLS.L];
      for (let i = 0; i < 4; i++) c = rotateCells(c, axis, 1);
      expect(c).toEqual(PIECE_CELLS.L);
    }
  });
});

describe('protocolo', () => {
  it('rejeita comandos malformados na fronteira', () => {
    expect(parseCommand({ t: 'move', dx: 5, dz: 0 })).toBeNull();
    expect(parseCommand({ t: 'rotate', axis: 'w', dir: 1 })).toBeNull();
    expect(parseCommand({ t: 'hold', slot: 99 })).toBeNull();
    expect(parseCommand('x')).toBeNull();
    expect(parseCommand({ t: 'hard' })).toEqual({ t: 'hard' });
  });
});

describe('elenco Vek (so efeitos marcados implemented)', () => {
  it('Suleiman: ve 3 pecas e cai 15% mais rapido', () => {
    const s = solo('suleiman'), n = solo(null);
    expect(s.seats[0]!.queue.length).toBe(3);
    expect(n.seats[0]!.queue.length).toBe(1);
    expect(s.fallSpeed(s.seats[0]!) / n.fallSpeed(n.seats[0]!)).toBeCloseTo(1.15, 6);
    s.free(); n.free();
  });

  it('Suleiman e Samuel: blocos baixos pesam mais que o padrao', () => {
    const mass = (c: CharacterId | null) => {
      const m = solo(c, { mode: 'RACE' });
      m.run(PHYSICS.tickHz * 5);
      const v = m.seats[0]!.landed[0]!.mass();
      m.free();
      return v;
    };
    const ref = mass(null);
    expect(mass('suleiman') / ref).toBeCloseTo(1.15, 3);
    expect(mass('samuel') / ref).toBeCloseTo(1.35, 3);
  });

  it('Frederico: 2 slots de hold independentes', () => {
    const m = solo('frederico');
    const s = m.seats[0]!;
    const first = s.active!.kind;
    m.push(0, { t: 'hold', slot: 0 });
    m.step();
    expect(s.holds[0]).toBe(first);
    m.run(PHYSICS.tickHz * 6); // pousa a peca atual, libera hold
    const second = s.active!.kind;
    m.push(0, { t: 'hold', slot: 1 });
    m.step();
    expect(s.holds).toEqual([first, second]);
    const n = solo(null);
    expect(n.seats[0]!.holds.length).toBe(1);
    m.free(); n.free();
  });

  it('Fernando: move ~30% mais vezes no mesmo tempo', () => {
    const moved = (c: CharacterId | null) => {
      const m = solo(c);
      const x0 = m.seats[0]!.active!.body.translation().x;
      for (let i = 0; i < 48; i++) { m.push(0, { t: 'move', dx: -1, dz: 0 }); m.step(); }
      const dx = x0 - m.seats[0]!.active!.body.translation().x;
      m.free();
      return dx;
    };
    expect(moved('fernando')).toBeGreaterThan(moved(null));
  });

  it('Emilson: o 8o giro na mesma peca dispara HTTP 429 e trava inputs 1,2 s', () => {
    const m = solo('emilson', { difficulty: 'STAFF' });
    const s = m.seats[0]!;
    for (let i = 0; i < 8; i++) { m.push(0, { t: 'rotate', axis: 'y', dir: 1 }); m.run(PHYSICS.inputCooldownTicks); }
    expect(s.lockedTicks).toBeGreaterThan(0);
    const x0 = s.active!.body.translation().x;
    m.push(0, { t: 'move', dx: 1, dz: 0 });
    m.step();
    expect(s.active!.body.translation().x).toBe(x0);
    m.free();
  });

  it('Nelcael: a 6a peca e o mega-bloco de 6 cubos', () => {
    const m = solo('nelcael');
    const kinds: string[] = [m.seats[0]!.active!.kind];
    while (m.seats[0]!.piecesSpawned < 6) {
      const n = m.seats[0]!.piecesSpawned;
      m.push(0, { t: 'hard' });
      m.step();
      if (m.seats[0]!.piecesSpawned !== n) kinds.push(m.seats[0]!.active!.kind);
    }
    expect(kinds[5]).toBe('MEGA6');
    m.free();
  });

  it('Rogerio: perdeu bloco, as 2 proximas pecas caem 25% mais rapido', () => {
    const m = solo('rogerio');
    const s = m.seats[0]!;
    const normal = m.fallSpeed(s);
    for (let i = 0; i < 40; i++) { m.push(0, { t: 'move', dx: 1, dz: 0 }); m.run(PHYSICS.inputCooldownTicks); }
    while (s.lostBlocks === 0) m.step();
    expect(m.fallSpeed(s) / normal).toBeCloseTo(1.25, 6);
    m.free();
  });

  it('Aurelio: precisa de +1,5 s de estabilidade para cruzar a chegada', () => {
    const need = (c: CharacterId | null) => {
      const m = solo(c, { mode: 'RACE' });
      const s = m.seats[0]!;
      const v = (m.mode.finishHoldSeconds + s.mods.finishHoldExtraSeconds) * PHYSICS.tickHz;
      m.free();
      return v;
    };
    expect(need('aurelio') - need(null)).toBe(1.5 * PHYSICS.tickHz);
  });

  it('honestidade: todo efeito implemented.sim tem teste (aqui ou em roster-mechanics); ui so com sim', () => {
    const covered = new Set([
      'suleiman.passive', 'suleiman.deficiency', 'samuel.passive', 'frederico.passive', 'fernando.passive',
      'emilson.deficiency', 'nelcael.deficiency', 'rogerio.deficiency', 'aurelio.deficiency',
      // roster-mechanics.test.ts (round 2)
      'lauma.passive', 'pablo.passive', 'pablo.deficiency', 'nelcael.passive', 'frederico.deficiency',
      'samuel.deficiency', 'aurelio.passive',
      // magic.test.ts (round 3): os 10 supremos, magia dark recebida e o escudo do Rogerio
      ...(['suleiman', 'lauma', 'emilson', 'frederico', 'pablo', 'fernando', 'samuel', 'nelcael', 'rogerio', 'aurelio'] as const)
        .map((id) => `${id}.supreme`),
      'lauma.deficiency', 'fernando.deficiency', 'rogerio.passive',
    ]);
    const claimed = (field: 'sim' | 'ui') => new Set(ROSTER.flatMap((c) =>
      (['passive', 'supreme', 'deficiency'] as const).filter((k) => c[k].implemented[field]).map((k) => `${c.id}.${k}`),
    ));
    expect(claimed('sim')).toEqual(covered);
    // ui: prova por efeito em apps/arena/test/roster-ui.test.ts. ui sem sim nao existe.
    for (const k of claimed('ui')) expect(claimed('sim').has(k), k).toBe(true);
  });
});
