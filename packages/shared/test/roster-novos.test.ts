// Elenco novo (a partir do Nilo): cada efeito tem teste que falha sem ele (prova de mutacao no PR).
import { beforeAll, describe, expect, it } from 'vitest';
import {
  Match, initPhysics, PHYSICS, SUPREME, resolveModifiers,
  type CharacterId, type Command, type MatchConfig,
} from '../src/index.js';

beforeAll(async () => { await initPhysics(); });

const S = PHYSICS.tickHz;
const make = (cast: (CharacterId | null)[], over: Partial<MatchConfig> = {}) => new Match({
  seed: 42, seats: cast.map((character) => ({ character })), mode: 'SURVIVAL', difficulty: 'PLENO', episode: 2, theme: 'datacenter', ...over,
});
const charged = (m: Match, i: number) => { m.seats[i]!.charge = 1; };
const send = (m: Match, i: number, cmd: Command) => { m.push(i, cmd); m.step(); };
const until = (m: Match, ok: () => boolean, max = 60 * S, each?: () => void) => {
  for (let i = 0; i < max; i++) { if (ok()) return; each?.(); m.step(); }
  throw new Error('condicao nao chegou');
};
/** Hard drop ate a peca ativa da vaga trocar (pousou ou caiu). */
const nextPiece = (m: Match, i: number) => {
  const before = m.seats[i]!.active;
  until(m, () => m.seats[i]!.active !== before, 60 * S, () => m.push(i, { t: 'hard' }));
};
/** Espera (ticks) depois de um mover, na vaga 0. */
const moveWait = (c: CharacterId | null, over: Partial<MatchConfig> = {}) => {
  const m = make([c], over);
  send(m, 0, { t: 'move', dx: 1, dz: 0 });
  const w = m.seats[0]!.cooldown;
  m.free();
  return w;
};

describe('Nilo (SA)', () => {
  const mods = resolveModifiers('nilo');

  it('Desenho de Solucao: ve 2 pecas na fila; sem Nilo, 1', () => {
    const a = make(['nilo']), b = make([null]);
    expect(mods.previewCount).toBe(2);
    expect(a.seats[0]!.queue).toHaveLength(2);
    expect(b.seats[0]!.queue).toHaveLength(1);
    a.free(); b.free();
  });

  it('Prova de Conceito (light): a proxima peca vira O, no lugar da peca da fila', () => {
    const m = make(['nilo']);
    const s = m.seats[0]!;
    s.queue[0] = 'T'; // a peca natural seria T: so a magia traz o O
    charged(m, 0);
    send(m, 0, { t: 'magic', side: 'light' });
    expect(s.charge).toBe(0);
    nextPiece(m, 0);
    expect(s.active!.kind).toBe(SUPREME.nilo.lightPiece);
    m.free();
  });

  it('Refatoracao (dark): a peca ativa do alvo sobe 3 m e sai com snap', () => {
    const lift = (cast: boolean) => {
      const m = make(['nilo', null]);
      const t = m.seats[1]!;
      m.run(S / 2);
      const y0 = t.active!.body.translation().y;
      if (cast) {
        charged(m, 0);
        send(m, 0, { t: 'magic', side: 'dark', target: 1 });
      } else m.step();
      const dy = t.active!.body.translation().y - y0;
      const snap = m.snapshot().seats[1]!.bodies.at(-1)!.snap === true;
      m.free();
      return { dy, snap };
    };
    const hit = lift(true), calm = lift(false);
    expect(hit.dy - calm.dy).toBeCloseTo(SUPREME.nilo.liftMeters, 5);
    expect(hit.snap).toBe(true);
    expect(calm.snap).toBe(false);
  });

  it('Comite de Arquitetura: espera entre movimentos 15% maior (9 ticks, nao 8)', () => {
    expect(moveWait('nilo')).toBe(Math.round(PHYSICS.inputCooldownTicks * mods.inputCooldownMul));
    expect(moveWait(null)).toBe(PHYSICS.inputCooldownTicks);
    expect(moveWait('nilo')).toBeGreaterThan(moveWait(null));
  });
});
